import type { GpsTrackingMode } from "../types/moryon";
import { validateCoordinate } from "./gpsEngine";

/**
 * Presentation-only 2D Constant-Velocity Kalman Filter operating in a local
 * East-North-Up (ENU) tangent plane in meters.
 *
 * Design guarantees:
 * - Strictly for map marker & HUD display smoothing — NEVER mutates raw WGS84 inputs
 *   and must NEVER overwrite persisted or synced raw session records.
 * - Uses anisotropic latitude/longitude scaling (`cos(lat)`) and automatic anchor
 *   rebasing so metric error stays sub-decimeter across long inter-municipality routes.
 * - Uses Joseph-form 2×2 covariance updates so variances stay strictly positive-definite.
 * - Uses Mahalanobis (NIS) outlier variance inflation to damp single-fix multipath spikes
 *   without freezing genuine movement.
 */

const METERS_PER_DEG_LAT = 111_132.92;
const METERS_PER_DEG_LNG_EQ = 111_412.84;
const ANCHOR_REBASE_METERS = 20_000;
const MIN_DT_SEC = 0.05;
const MAX_DT_SEC = 60;
const MIN_VARIANCE_M2 = 0.25;
const MIN_VEL_VARIANCE = 1e-4;
const OUTLIER_NIS_THRESHOLD = 6.25; // ~2.5 sigma radial innovation gate

export interface KalmanFilterConfig {
  /** Nominal acceleration process noise standard deviation (m/s^2) while moving. */
  processAccelMovingMps2: number;
  /** Tighter acceleration process noise (m/s^2) when device reports stationary/near-zero speed. */
  processAccelStationaryMps2: number;
  /** Per-second exponential velocity decay factor (0..1] to avoid stop overshoot. */
  velocityDecayPerSec: number;
  /** Minimum measurement accuracy floor (meters) to prevent over-trusting optimistic fixes. */
  minAccuracyM: number;
  /** Default measurement accuracy (meters) when OS omits accuracy metadata. */
  defaultAccuracyM: number;
  /** Hard speed clamp on internal velocity state (m/s). */
  maxSpeedMps: number;
  /** Maximum radial distance below which stationary fixes hold marker position (meters). */
  stationaryDeadbandM: number;
  /** Time gap (seconds) after which the filter cleanly re-initializes to the new raw fix. */
  resetGapSec: number;
  /** Large confirmed relocation distance (meters) that forces filter re-initialization. */
  resetJumpMeters: number;
  /** Initial velocity uncertainty std dev (m/s) when seeding the filter. */
  initialVelStdMps: number;
}

export const KALMAN_MODE_PRESETS: Record<GpsTrackingMode, KalmanFilterConfig> = {
  walking: {
    processAccelMovingMps2: 0.55,
    processAccelStationaryMps2: 0.07,
    velocityDecayPerSec: 0.95,
    minAccuracyM: 4,
    defaultAccuracyM: 22,
    maxSpeedMps: 7.5,
    stationaryDeadbandM: 2.2,
    resetGapSec: 45,
    resetJumpMeters: 450,
    initialVelStdMps: 0.8
  },
  tricycle: {
    processAccelMovingMps2: 1.15,
    processAccelStationaryMps2: 0.1,
    velocityDecayPerSec: 0.96,
    minAccuracyM: 4,
    defaultAccuracyM: 25,
    maxSpeedMps: 22,
    stationaryDeadbandM: 2.8,
    resetGapSec: 45,
    resetJumpMeters: 900,
    initialVelStdMps: 1.5
  },
  jeepney: {
    processAccelMovingMps2: 1.55,
    processAccelStationaryMps2: 0.12,
    velocityDecayPerSec: 0.97,
    minAccuracyM: 4,
    defaultAccuracyM: 25,
    maxSpeedMps: 34,
    stationaryDeadbandM: 3.0,
    resetGapSec: 45,
    resetJumpMeters: 1200,
    initialVelStdMps: 2.2
  },
  ferry: {
    processAccelMovingMps2: 0.35,
    processAccelStationaryMps2: 0.08,
    velocityDecayPerSec: 0.98,
    minAccuracyM: 6,
    defaultAccuracyM: 35,
    maxSpeedMps: 20,
    stationaryDeadbandM: 4.0,
    resetGapSec: 75,
    resetJumpMeters: 1500,
    initialVelStdMps: 1.8
  }
};

export interface KalmanMeasurementInput {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy?: number | null;
  readonly timestampMs: number;
  /** Optional device Doppler speed in m/s (used purely to adapt process noise/damping). */
  readonly speedMps?: number | null;
  /** Optional hint that upstream drift logic classified this fix as stationary. */
  readonly stationaryHint?: boolean;
  /** Force clean re-initialization (e.g. after a tracking gap, pause/resume, or confirmed jump). */
  readonly forceReset?: boolean;
}

export interface KalmanSmoothedFix {
  /** Smoothed WGS84 latitude for display only. */
  readonly lat: number;
  /** Smoothed WGS84 longitude for display only. */
  readonly lng: number;
  /** Untouched raw WGS84 latitude echoed back for transparency & raw-record preservation. */
  readonly rawLat: number;
  /** Untouched raw WGS84 longitude echoed back for transparency & raw-record preservation. */
  readonly rawLng: number;
  /** Posterior 1-sigma positional uncertainty estimate in meters. */
  readonly estimatedAccuracyM: number;
  /** Original reported measurement accuracy in meters (or null if unavailable). */
  readonly rawAccuracyM: number | null;
  /** Scalar position Kalman gain in [0, 1] applied on this update. */
  readonly kalmanGain: number;
  /** Distance in meters between raw input and smoothed display position. */
  readonly jitterOffsetM: number;
  /** Internal estimated horizontal speed in m/s. */
  readonly estimatedSpeedMps: number;
  /** True when the estimate reflects Kalman blending across >= 2 fixes. */
  readonly smoothed: boolean;
  /** True when Mahalanobis innovation gating inflated measurement variance on a noisy spike. */
  readonly outlierDamped: boolean;
  /** True when stationary deadband held the marker position steady while tightening variance. */
  readonly deadbandHeld: boolean;
  /** Source device timestamp (ms) of the last processed raw fix. */
  readonly timestampMs: number;
  /** Number of raw fixes integrated since the last reset. */
  readonly sampleCount: number;
}

interface AxisState {
  pos: number; // meters from ENU origin
  vel: number; // m/s
  p00: number; // position variance (m^2)
  p01: number; // pos-vel covariance (m^2/s)
  p11: number; // velocity variance (m^2/s^2)
}

function metersPerDegLngAt(latDeg: number): number {
  const cosLat = Math.cos((latDeg * Math.PI) / 180);
  return Math.max(1_000, METERS_PER_DEG_LNG_EQ * Math.abs(cosLat));
}

function stepAxisPredict(
  axis: AxisState,
  dt: number,
  velDecay: number,
  qVar: number
): AxisState {
  const dt2 = dt * dt;
  const dt3 = dt2 * dt;
  const dt4 = dt2 * dt2;

  const q00 = qVar * 0.25 * dt4;
  const q01 = qVar * 0.5 * dt3;
  const q11 = qVar * dt2;

  const pos = axis.pos + axis.vel * dt;
  const vel = axis.vel * velDecay;
  const p00 = Math.max(MIN_VARIANCE_M2, axis.p00 + 2 * dt * axis.p01 + dt2 * axis.p11 + q00);
  const p01 = velDecay * (axis.p01 + dt * axis.p11) + q01;
  const p11 = Math.max(MIN_VEL_VARIANCE, velDecay * velDecay * axis.p11 + q11);

  return { pos, vel, p00, p01, p11 };
}

function stepAxisUpdate(
  pred: AxisState,
  measurementM: number,
  rEff: number,
  holdPosition: boolean
): { next: AxisState; kPos: number } {
  const s = pred.p00 + rEff;
  const k0 = Math.max(0, Math.min(1, pred.p00 / s));
  const k1 = pred.p01 / s;
  const innovation = measurementM - pred.pos;

  const pos = holdPosition ? pred.pos : pred.pos + k0 * innovation;
  const vel = holdPosition ? 0 : pred.vel + k1 * innovation;

  // Joseph-form covariance update preserves symmetry & positive-definiteness
  const oneMinusK0 = 1 - k0;
  const p00 = Math.max(MIN_VARIANCE_M2, oneMinusK0 * oneMinusK0 * pred.p00 + k0 * k0 * rEff);
  const p01 = holdPosition
    ? 0
    : oneMinusK0 * (pred.p01 - k1 * pred.p00) + k0 * k1 * rEff;
  const p11 = Math.max(
    MIN_VEL_VARIANCE,
    k1 * k1 * (pred.p00 + rEff) - 2 * k1 * pred.p01 + pred.p11
  );

  return { next: { pos, vel, p00, p01, p11 }, kPos: k0 };
}

export class KalmanLocationFilter {
  private config: KalmanFilterConfig;
  private mode: GpsTrackingMode;
  private originLat: number | null = null;
  private originLng: number | null = null;
  private east: AxisState | null = null;
  private north: AxisState | null = null;
  private lastTimestampMs = 0;
  private sampleCount = 0;
  private lastOutput: KalmanSmoothedFix | null = null;

  constructor(mode: GpsTrackingMode = "jeepney", overrides?: Partial<KalmanFilterConfig>) {
    this.mode = mode;
    this.config = { ...KALMAN_MODE_PRESETS[mode], ...overrides };
  }

  public getMode(): GpsTrackingMode {
    return this.mode;
  }

  public setMode(mode: GpsTrackingMode, overrides?: Partial<KalmanFilterConfig>): void {
    this.mode = mode;
    this.config = { ...KALMAN_MODE_PRESETS[mode], ...overrides };
  }

  public getLastOutput(): KalmanSmoothedFix | null {
    return this.lastOutput;
  }

  public reset(): void {
    this.originLat = null;
    this.originLng = null;
    this.east = null;
    this.north = null;
    this.lastTimestampMs = 0;
    this.sampleCount = 0;
    this.lastOutput = null;
  }

  private toEnu(lat: number, lng: number): { e: number; n: number } {
    const oLat = this.originLat!;
    const oLng = this.originLng!;
    return {
      e: (lng - oLng) * metersPerDegLngAt(oLat),
      n: (lat - oLat) * METERS_PER_DEG_LAT
    };
  }

  private toWgs84(e: number, n: number): { lat: number; lng: number } {
    const oLat = this.originLat!;
    const oLng = this.originLng!;
    const lat = Math.max(-90, Math.min(90, oLat + n / METERS_PER_DEG_LAT));
    const lng = Math.max(-180, Math.min(180, oLng + e / metersPerDegLngAt(oLat)));
    return { lat, lng };
  }

  private seed(
    rawLat: number,
    rawLng: number,
    rawAccM: number | null,
    effAccM: number,
    timestampMs: number
  ): KalmanSmoothedFix {
    const posVar = effAccM * effAccM;
    const velVar = this.config.initialVelStdMps * this.config.initialVelStdMps;

    this.originLat = rawLat;
    this.originLng = rawLng;
    this.east = { pos: 0, vel: 0, p00: posVar, p01: 0, p11: velVar };
    this.north = { pos: 0, vel: 0, p00: posVar, p01: 0, p11: velVar };
    this.lastTimestampMs = timestampMs;
    this.sampleCount = 1;

    const out: KalmanSmoothedFix = {
      lat: rawLat,
      lng: rawLng,
      rawLat,
      rawLng,
      estimatedAccuracyM: Math.round(effAccM * 10) / 10,
      rawAccuracyM: rawAccM,
      kalmanGain: 1,
      jitterOffsetM: 0,
      estimatedSpeedMps: 0,
      smoothed: false,
      outlierDamped: false,
      deadbandHeld: false,
      timestampMs,
      sampleCount: 1
    };
    this.lastOutput = out;
    return out;
  }

  /**
   * Integrates one raw WGS84 GPS reading and returns the presentation-only
   * Kalman-smoothed estimate. Invalid or out-of-order fixes return the previous
   * estimate without corrupting state (or `null` if uninitialized).
   */
  public update(input: KalmanMeasurementInput): KalmanSmoothedFix | null {
    const check = validateCoordinate(input.latitude, input.longitude);
    if (!check.valid || !check.normalized) {
      return this.lastOutput;
    }

    const rawLat = check.normalized.latitude;
    const rawLng = check.normalized.longitude;
    const ts =
      typeof input.timestampMs === "number" && Number.isFinite(input.timestampMs) && input.timestampMs > 0
        ? input.timestampMs
        : Date.now();

    const rawAccM =
      typeof input.accuracy === "number" && Number.isFinite(input.accuracy) && input.accuracy > 0
        ? input.accuracy
        : null;
    const effAccM = Math.max(
      this.config.minAccuracyM,
      rawAccM ?? this.config.defaultAccuracyM
    );

    // First fix or explicit reset (session restart, pause/resume, confirmed jump gap)
    if (
      input.forceReset ||
      this.originLat === null ||
      this.originLng === null ||
      !this.east ||
      !this.north
    ) {
      return this.seed(rawLat, rawLng, rawAccM, effAccM, ts);
    }

    const dtMs = ts - this.lastTimestampMs;
    // Ignore duplicate or out-of-order timestamps strictly <= last processed timestamp
    if (dtMs <= 0) {
      return this.lastOutput;
    }

    const rawDtSec = dtMs / 1000;
    if (rawDtSec > this.config.resetGapSec) {
      return this.seed(rawLat, rawLng, rawAccM, effAccM, ts);
    }

    const { e: zE, n: zN } = this.toEnu(rawLat, rawLng);
    const distFromCurrentM = Math.hypot(zE - this.east.pos, zN - this.north.pos);
    if (distFromCurrentM > this.config.resetJumpMeters) {
      return this.seed(rawLat, rawLng, rawAccM, effAccM, ts);
    }

    const dt = Math.max(MIN_DT_SEC, Math.min(MAX_DT_SEC, rawDtSec));
    const hasDopplerSpeed =
      typeof input.speedMps === "number" && Number.isFinite(input.speedMps) && input.speedMps >= 0;
    const isStationary = Boolean(input.stationaryHint) || (hasDopplerSpeed && input.speedMps! < 0.35);

    // Adapt process acceleration & velocity damping to stationary vs moving state
    const sigmaA = isStationary
      ? this.config.processAccelStationaryMps2
      : this.config.processAccelMovingMps2;
    const qVar = sigmaA * sigmaA;
    const baseDecay = isStationary ? 0.25 : this.config.velocityDecayPerSec;
    const velDecay = Math.pow(baseDecay, dt);

    const predE = stepAxisPredict(this.east, dt, velDecay, qVar);
    const predN = stepAxisPredict(this.north, dt, velDecay, qVar);

    const baseR = effAccM * effAccM;
    const innovE = zE - predE.pos;
    const innovN = zN - predN.pos;
    const innovDistM = Math.hypot(innovE, innovN);

    // Normalized Innovation Squared (Mahalanobis gating) damps single-fix jitter spikes
    const avgS = Math.max(1, (predE.p00 + predN.p00) * 0.5 + baseR);
    const nis = (innovE * innovE + innovN * innovN) / (2 * avgS);
    const outlierDamped = nis > OUTLIER_NIS_THRESHOLD && this.sampleCount >= 2;
    const rEff = outlierDamped ? baseR * Math.min(25, nis / OUTLIER_NIS_THRESHOLD) : baseR;

    const deadbandHeld =
      isStationary &&
      (Boolean(input.stationaryHint) || innovDistM <= this.config.stationaryDeadbandM);

    // When deadband holds a stationary marker, keep the anchor position exact and zero residual velocity
    const basePredE = deadbandHeld ? { ...predE, pos: this.east.pos, vel: 0 } : predE;
    const basePredN = deadbandHeld ? { ...predN, pos: this.north.pos, vel: 0 } : predN;

    const updE = stepAxisUpdate(basePredE, zE, rEff, deadbandHeld);
    const updN = stepAxisUpdate(basePredN, zN, rEff, deadbandHeld);

    // Clamp estimated horizontal velocity vector to mode's physical maximum
    const estSpeed = Math.hypot(updE.next.vel, updN.next.vel);
    if (estSpeed > this.config.maxSpeedMps && estSpeed > 0) {
      const scale = this.config.maxSpeedMps / estSpeed;
      updE.next.vel *= scale;
      updN.next.vel *= scale;
    }

    this.east = updE.next;
    this.north = updN.next;
    this.lastTimestampMs = ts;
    this.sampleCount += 1;

    const wgs = this.toWgs84(this.east.pos, this.north.pos);
    const jitterOffsetM = Math.hypot(zE - this.east.pos, zN - this.north.pos);

    // Periodically rebase ENU tangent anchor after long travel to keep metric precision high
    if (Math.hypot(this.east.pos, this.north.pos) > ANCHOR_REBASE_METERS) {
      this.originLat = wgs.lat;
      this.originLng = wgs.lng;
      this.east.pos = 0;
      this.north.pos = 0;
    }

    const avgGain = (updE.kPos + updN.kPos) * 0.5;
    const estAccM = Math.sqrt((this.east.p00 + this.north.p00) * 0.5);
    const finalSpeed = Math.hypot(this.east.vel, this.north.vel);

    const out: KalmanSmoothedFix = {
      lat: wgs.lat,
      lng: wgs.lng,
      rawLat,
      rawLng,
      estimatedAccuracyM: Math.round(estAccM * 10) / 10,
      rawAccuracyM: rawAccM,
      kalmanGain: Math.round(avgGain * 1000) / 1000,
      jitterOffsetM: Math.round(jitterOffsetM * 10) / 10,
      estimatedSpeedMps: Math.round(finalSpeed * 100) / 100,
      smoothed: this.sampleCount >= 2 && (deadbandHeld || avgGain < 0.96 || jitterOffsetM >= 0.05),
      outlierDamped,
      deadbandHeld,
      timestampMs: ts,
      sampleCount: this.sampleCount
    };
    this.lastOutput = out;
    return out;
  }
}

/**
 * Lightweight per-session Kalman filter registry for smoothing remote shared
 * live session markers in the UI layer without mutating stored session records.
 */
export class SessionKalmanRegistry {
  private filters = new Map<string, KalmanLocationFilter>();

  public updateSession(
    sessionId: string,
    mode: GpsTrackingMode,
    input: KalmanMeasurementInput
  ): KalmanSmoothedFix | null {
    if (!sessionId) return null;
    let filter = this.filters.get(sessionId);
    if (!filter) {
      filter = new KalmanLocationFilter(mode);
      this.filters.set(sessionId, filter);
    } else if (filter.getMode() !== mode) {
      filter.setMode(mode);
    }
    return filter.update(input);
  }

  public pruneExcept(activeSessionIds: Set<string>): void {
    for (const id of this.filters.keys()) {
      if (!activeSessionIds.has(id)) {
        this.filters.delete(id);
      }
    }
  }

  public clear(): void {
    this.filters.clear();
  }

  public size(): number {
    return this.filters.size;
  }
}
