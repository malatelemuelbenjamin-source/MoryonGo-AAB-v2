import { MARINDUQUE_BOUNDS } from "../constants/marinduque";
import type {
  DisplayGpsPosition,
  GpsAccuracyTier,
  GpsBatteryProfile,
  GpsPointSample,
  GpsQualityStatus,
  GpsSpeedSource,
  GpsTrackingMode,
  IslandSettlement,
  LiveMonitorSession,
  LogicalLocationRecord,
  MunicipalityBoundary,
  RawGpsReading,
  SpatialAreaContext
} from "../types/moryon";

/**
 * Canonical Geographic Coordinate Reference System for MoryonGo.
 * Internal objects use { latitude, longitude } (or { lat, lng }) in decimal degrees.
 * GeoJSON tuples strictly use [longitude, latitude].
 */
export const CRS_WGS84 = "EPSG:4326" as const;

/** IUGG / WGS84 mean spherical Earth radius in meters */
export const WGS84_MEAN_RADIUS_M = 6_371_008.8;

export interface AccuracyThresholds {
  excellentMaxM: number;
  goodMaxM: number;
  moderateMaxM: number;
  weakMaxM: number;
}

export const DEFAULT_ACCURACY_THRESHOLDS: AccuracyThresholds = {
  excellentMaxM: 10,
  goodMaxM: 25,
  moderateMaxM: 50,
  weakMaxM: 100
};

export interface AccuracyAssessment {
  tier: GpsAccuracyTier;
  label: string;
  statusLabel: string;
  meters: number | null;
  formattedMeters: string;
  isLowConfidence: boolean;
  color: string;
}

export interface NormalizedCoordinate {
  latitude: number;
  longitude: number;
  crs: typeof CRS_WGS84;
}

export interface CoordinateValidationResult {
  valid: boolean;
  reason:
    | "ok"
    | "missing_value"
    | "wrong_type"
    | "non_finite"
    | "latitude_out_of_range"
    | "longitude_out_of_range"
    | "null_island"
    | "suspected_lat_lng_reversal";
  suspectedReversal: boolean;
  normalized: NormalizedCoordinate | null;
  message: string;
}

export interface TrackingPolicy {
  mode: GpsTrackingMode;
  maxPlausibleSpeedMps: number;
  maxHardRejectAccuracyM: number;
  lowConfidenceAccuracyM: number;
  minMovementMeters: number;
  driftAccuracyFactor: number;
  gapTimeSeconds: number;
  gapDistanceMeters: number;
  maxOutdatedAgeMs: number;
  jumpRecoveryConfirmRadiusM: number;
  jumpRecoveryWindowMs: number;
  boundaryToleranceDeg: number;
}

export const DEFAULT_TRACKING_POLICIES: Record<GpsTrackingMode, TrackingPolicy> = {
  walking: {
    mode: "walking",
    maxPlausibleSpeedMps: 7.5, // ~27 km/h burst tolerance for walking/running
    maxHardRejectAccuracyM: 250,
    lowConfidenceAccuracyM: 50,
    minMovementMeters: 2.0,
    driftAccuracyFactor: 0.45,
    gapTimeSeconds: 60,
    gapDistanceMeters: 350,
    maxOutdatedAgeMs: 45_000,
    jumpRecoveryConfirmRadiusM: 45,
    jumpRecoveryWindowMs: 20_000,
    boundaryToleranceDeg: 0.03
  },
  tricycle: {
    mode: "tricycle",
    maxPlausibleSpeedMps: 22.0, // ~79 km/h
    maxHardRejectAccuracyM: 200,
    lowConfidenceAccuracyM: 50,
    minMovementMeters: 3.0,
    driftAccuracyFactor: 0.45,
    gapTimeSeconds: 60,
    gapDistanceMeters: 650,
    maxOutdatedAgeMs: 45_000,
    jumpRecoveryConfirmRadiusM: 85,
    jumpRecoveryWindowMs: 20_000,
    boundaryToleranceDeg: 0.04
  },
  jeepney: {
    mode: "jeepney",
    maxPlausibleSpeedMps: 34.0, // ~122 km/h
    maxHardRejectAccuracyM: 200,
    lowConfidenceAccuracyM: 50,
    minMovementMeters: 3.5,
    driftAccuracyFactor: 0.45,
    gapTimeSeconds: 60,
    gapDistanceMeters: 1000,
    maxOutdatedAgeMs: 45_000,
    jumpRecoveryConfirmRadiusM: 120,
    jumpRecoveryWindowMs: 20_000,
    boundaryToleranceDeg: 0.05
  },
  ferry: {
    mode: "ferry",
    maxPlausibleSpeedMps: 20.0, // ~72 km/h (~39 knots)
    maxHardRejectAccuracyM: 300,
    lowConfidenceAccuracyM: 75,
    minMovementMeters: 5.0,
    driftAccuracyFactor: 0.5,
    gapTimeSeconds: 90,
    gapDistanceMeters: 1200,
    maxOutdatedAgeMs: 60_000,
    jumpRecoveryConfirmRadiusM: 160,
    jumpRecoveryWindowMs: 30_000,
    boundaryToleranceDeg: 0.25 // Inter-island sea approaches near Lucena/Dalahican
  }
};

export interface SessionStateThresholds {
  staleMs: number;
  disconnectedMs: number;
}

export const CANONICAL_SESSION_THRESHOLDS: SessionStateThresholds = {
  staleMs: 35_000,
  disconnectedMs: 120_000
};

export type CanonicalSessionState = "active" | "paused" | "ended" | "stale" | "disconnected";

// ---------------------------------------------------------------------------
// PART 2: CENTRALIZED WGS84 COORDINATE UTILITIES
// ---------------------------------------------------------------------------

export function validateLatitude(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= -90 && value <= 90;
}

export function validateLongitude(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= -180 && value <= 180;
}

/**
 * Flags coordinates that look like a swapped [longitude, latitude] pair around
 * the Philippines / Marinduque region (e.g. lat=121.84, lng=13.44).
 * Never silently swaps or modifies the caller's values.
 */
export function detectLikelyLatLngReversal(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const latLooksLikePhLng = lat >= 115 && lat <= 130;
  const lngLooksLikePhLat = lng >= 4 && lng <= 22;
  return latLooksLikePhLng && lngLooksLikePhLat;
}

export function validateCoordinate(
  lat: unknown,
  lng: unknown,
  options: { rejectNullIsland?: boolean } = {}
): CoordinateValidationResult {
  const rejectNullIsland = options.rejectNullIsland !== false;

  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return {
      valid: false,
      reason: "missing_value",
      suspectedReversal: false,
      normalized: null,
      message: "Coordinate latitude or longitude is missing."
    };
  }
  if (typeof lat !== "number" || typeof lng !== "number") {
    return {
      valid: false,
      reason: "wrong_type",
      suspectedReversal: false,
      normalized: null,
      message: "Coordinates must be numeric decimal degrees."
    };
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      valid: false,
      reason: "non_finite",
      suspectedReversal: false,
      normalized: null,
      message: "Coordinates must be finite numbers (NaN/Infinity rejected)."
    };
  }
  if (detectLikelyLatLngReversal(lat, lng)) {
    return {
      valid: false,
      reason: "suspected_lat_lng_reversal",
      suspectedReversal: true,
      normalized: null,
      message: "Coordinate appears to have longitude and latitude reversed (rejected without silent swap)."
    };
  }
  if (!validateLatitude(lat)) {
    return {
      valid: false,
      reason: "latitude_out_of_range",
      suspectedReversal: false,
      normalized: null,
      message: `Latitude ${lat} is outside valid WGS84 range [-90, 90].`
    };
  }
  if (!validateLongitude(lng)) {
    return {
      valid: false,
      reason: "longitude_out_of_range",
      suspectedReversal: false,
      normalized: null,
      message: `Longitude ${lng} is outside valid WGS84 range [-180, 180].`
    };
  }
  if (rejectNullIsland && Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) {
    return {
      valid: false,
      reason: "null_island",
      suspectedReversal: false,
      normalized: null,
      message: "Zero coordinate (0, 0) rejected as uninitialized GPS reading."
    };
  }
  return {
    valid: true,
    reason: "ok",
    suspectedReversal: false,
    normalized: { latitude: lat, longitude: lng, crs: CRS_WGS84 },
    message: "Valid WGS84 coordinate."
  };
}

export function normalizeCoordinate(
  lat: unknown,
  lng: unknown,
  options?: { rejectNullIsland?: boolean }
): NormalizedCoordinate | null {
  const res = validateCoordinate(lat, lng, options);
  return res.valid ? res.normalized : null;
}

/**
 * Converts application-order (latitude, longitude) into strict GeoJSON [longitude, latitude].
 * Returns null if the coordinate fails WGS84 validation.
 */
export function toGeoJSONCoordinate(lat: unknown, lng: unknown): [number, number] | null {
  const norm = normalizeCoordinate(lat, lng);
  if (!norm) return null;
  return [norm.longitude, norm.latitude];
}

/**
 * Geodesic Haversine distance in METERS using WGS84 mean radius.
 * Returns null when either coordinate is invalid.
 */
export function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number | null {
  if (
    !validateLatitude(lat1) ||
    !validateLongitude(lng1) ||
    !validateLatitude(lat2) ||
    !validateLongitude(lng2)
  ) {
    return null;
  }
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const phi1 = lat1 * toRad;
  const phi2 = lat2 * toRad;
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const a = sinHalfLat * sinHalfLat + Math.cos(phi1) * Math.cos(phi2) * sinHalfLng * sinHalfLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return WGS84_MEAN_RADIUS_M * c;
}

/**
 * Initial forward azimuth (bearing) in degrees [0, 360).
 * Returns null when coordinates are invalid or effectively identical (< 0.1 m).
 */
export function calculateBearing(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number | null {
  const dist = calculateDistance(lat1, lng1, lat2, lng2);
  if (dist === null || dist < 0.1) return null;
  const toRad = Math.PI / 180;
  const phi1 = lat1 * toRad;
  const phi2 = lat2 * toRad;
  const dLambda = (lng2 - lng1) * toRad;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function formatCompassDirection(bearing: number | null | undefined): string | null {
  if (typeof bearing !== "number" || !Number.isFinite(bearing)) return null;
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const idx = Math.round((((bearing % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

// ---------------------------------------------------------------------------
// PART 3: CONFIGURABLE GPS ACCURACY CLASSIFICATION
// ---------------------------------------------------------------------------

export function calculateLocationAccuracy(
  accuracyMeters: unknown,
  thresholds: AccuracyThresholds = DEFAULT_ACCURACY_THRESHOLDS
): AccuracyAssessment {
  if (
    typeof accuracyMeters !== "number" ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters <= 0
  ) {
    return {
      tier: "unavailable",
      label: "Unavailable",
      statusLabel: "Accuracy unavailable",
      meters: null,
      formattedMeters: "Accuracy unavailable",
      isLowConfidence: true,
      color: "#6B7280"
    };
  }
  const rounded = Math.round(accuracyMeters * 10) / 10;
  const disp = rounded < 10 ? `±${rounded.toFixed(1)} m` : `±${Math.round(rounded)} m`;

  if (accuracyMeters <= thresholds.excellentMaxM) {
    return {
      tier: "excellent",
      label: "Excellent",
      statusLabel: "GPS Excellent",
      meters: rounded,
      formattedMeters: disp,
      isLowConfidence: false,
      color: "#0D9488"
    };
  }
  if (accuracyMeters <= thresholds.goodMaxM) {
    return {
      tier: "good",
      label: "Good",
      statusLabel: "GPS Good",
      meters: rounded,
      formattedMeters: disp,
      isLowConfidence: false,
      color: "#15803D"
    };
  }
  if (accuracyMeters <= thresholds.moderateMaxM) {
    return {
      tier: "moderate",
      label: "Moderate",
      statusLabel: "GPS Moderate",
      meters: rounded,
      formattedMeters: disp,
      isLowConfidence: false,
      color: "#D97706"
    };
  }
  if (accuracyMeters <= thresholds.weakMaxM) {
    return {
      tier: "weak",
      label: "Weak",
      statusLabel: "GPS Weak",
      meters: rounded,
      formattedMeters: disp,
      isLowConfidence: true,
      color: "#EA580C"
    };
  }
  return {
    tier: "poor",
    label: "Poor",
    statusLabel: "GPS Weak",
    meters: rounded,
    formattedMeters: disp,
    isLowConfidence: true,
    color: "#DC2626"
  };
}

// ---------------------------------------------------------------------------
// PART 11: MARINDUQUE OPERATING AREA & SPATIAL POINT-IN-POLYGON VALIDATION
// ---------------------------------------------------------------------------

export function checkMarinduqueOperatingArea(
  lat: number,
  lng: number,
  accuracyMeters: number | null = null,
  toleranceDeg = 0.03
): { inside: boolean; bufferedMarginDeg: number } {
  if (!validateLatitude(lat) || !validateLongitude(lng)) {
    return { inside: false, bufferedMarginDeg: toleranceDeg };
  }
  const accDeg =
    typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? Math.min(0.05, accuracyMeters / 111_320)
      : 0;
  const margin = Math.max(0, toleranceDeg) + accDeg;
  const inside =
    lat >= MARINDUQUE_BOUNDS.minLat - margin &&
    lat <= MARINDUQUE_BOUNDS.maxLat + margin &&
    lng >= MARINDUQUE_BOUNDS.minLng - margin &&
    lng <= MARINDUQUE_BOUNDS.maxLng + margin;
  return { inside, bufferedMarginDeg: margin };
}

/** Ray-casting point-in-polygon for GeoJSON [lng, lat][] rings. */
export function pointInGeoJsonRing(lng: number, lat: number, ring: [number, number][]): boolean {
  if (!ring || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Ray-casting point-in-polygon for application [lat, lng][] settlement polygons. */
export function pointInLatLngPolygon(lat: number, lng: number, polygon: [number, number][]): boolean {
  if (!polygon || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const yi = polygon[i][0];
    const xi = polygon[i][1];
    const yj = polygon[j][0];
    const xj = polygon[j][1];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Approximate planar distance in meters from (lat, lng) to nearest edge of a GeoJSON [lng, lat][] ring. */
export function distanceToGeoJsonRingMeters(
  lat: number,
  lng: number,
  ring: [number, number][]
): number {
  if (!ring || ring.length < 2) return Infinity;
  const mPerDegLat = 111_132;
  const mPerDegLng = 111_320 * Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const ax = (a[0] - lng) * mPerDegLng;
    const ay = (a[1] - lat) * mPerDegLat;
    const bx = (b[0] - lng) * mPerDegLng;
    const by = (b[1] - lat) * mPerDegLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d = Math.hypot(px, py);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Spatial point-in-polygon lookup for Marinduque municipalities and barangays.
 * Never fabricates barangay assignments when polygon data is missing or uncertain.
 */
export function resolveMarinduqueAreaContext(params: {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  municipalityBoundaries: MunicipalityBoundary[];
  settlements: IslandSettlement[];
  toleranceDeg?: number;
}): SpatialAreaContext {
  const { lat, lng, accuracyMeters, municipalityBoundaries, settlements, toleranceDeg = 0.03 } = params;
  const areaCheck = checkMarinduqueOperatingArea(lat, lng, accuracyMeters, toleranceDeg);
  if (!areaCheck.inside) {
    return {
      municipality: null,
      barangay: null,
      confidence: "unavailable",
      boundaryDistanceMeters: null,
      outsideOperatingArea: true,
      label: "Outside Marinduque operating area"
    };
  }

  let matchedMuni: string | null = null;
  let minBoundaryDist: number | null = null;
  for (const mb of municipalityBoundaries || []) {
    for (const ring of mb.rings || []) {
      if (ring.length < 3) continue;
      if (pointInGeoJsonRing(lng, lat, ring)) {
        matchedMuni = mb.name;
        const edgeDist = Math.round(distanceToGeoJsonRingMeters(lat, lng, ring));
        minBoundaryDist = minBoundaryDist === null ? edgeDist : Math.min(minBoundaryDist, edgeDist);
        break;
      }
    }
    if (matchedMuni) break;
  }

  let matchedBrgy: string | null = null;
  for (const st of settlements || []) {
    if (st.kind !== "barangay" || !st.polygon || st.polygon.length < 3) continue;
    if (pointInLatLngPolygon(lat, lng, st.polygon)) {
      matchedBrgy = st.name;
      if (!matchedMuni && st.municipality) matchedMuni = st.municipality;
      break;
    }
  }

  const accUnc = typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters) ? accuracyMeters : 0;
  const isNearBoundary =
    minBoundaryDist !== null && accUnc > 0 && minBoundaryDist < Math.max(25, accUnc);

  if (matchedBrgy && matchedMuni) {
    return {
      municipality: matchedMuni,
      barangay: isNearBoundary ? null : matchedBrgy,
      confidence: isNearBoundary ? "near_boundary" : "polygon_verified",
      boundaryDistanceMeters: minBoundaryDist,
      outsideOperatingArea: false,
      label: isNearBoundary
        ? `Near ${matchedMuni} boundary (±${Math.round(accUnc)} m)`
        : `Brgy. ${matchedBrgy}, ${matchedMuni}`
    };
  }

  // Keep honest boundary uncertainty when standing near a polygon edge
  if (matchedMuni && isNearBoundary) {
    return {
      municipality: matchedMuni,
      barangay: null,
      confidence: "near_boundary",
      boundaryDistanceMeters: minBoundaryDist,
      outsideOperatingArea: false,
      label: `Near ${matchedMuni} boundary (±${Math.round(accUnc)} m)`
    };
  }

  // Verified PSGC/PhilAtlas barangay centroid fallback when barangay polygons are not loaded (offline/initial load)
  const MAX_CENTROID_RADIUS_M = 8_000;
  let bestSameMuni: { st: IslandSettlement; distM: number } | null = null;
  let bestAnyMuni: { st: IslandSettlement; distM: number } | null = null;
  for (const st of settlements || []) {
    if (st.kind !== "barangay") continue;
    // Skip barangays whose polygon was already loaded and rejected this coordinate
    if (st.polygon && st.polygon.length >= 3) continue;
    if (typeof st.lat !== "number" || typeof st.lng !== "number" || !Number.isFinite(st.lat) || !Number.isFinite(st.lng)) {
      continue;
    }
    const distM = calculateDistance(lat, lng, st.lat, st.lng);
    if (distM === null || !Number.isFinite(distM) || distM > MAX_CENTROID_RADIUS_M) continue;
    if (matchedMuni && st.municipality === matchedMuni) {
      if (!bestSameMuni || distM < bestSameMuni.distM) {
        bestSameMuni = { st, distM };
      }
    }
    if (!bestAnyMuni || distM < bestAnyMuni.distM) {
      bestAnyMuni = { st, distM };
    }
  }

  const chosen = bestSameMuni || (!matchedMuni ? bestAnyMuni : null);
  if (chosen) {
    const resolvedMuni = matchedMuni || chosen.st.municipality || null;
    if (accUnc > 250 && resolvedMuni) {
      return {
        municipality: resolvedMuni,
        barangay: null,
        confidence: "centroid_nearest",
        boundaryDistanceMeters: minBoundaryDist,
        outsideOperatingArea: false,
        label: `Near ${resolvedMuni}, Marinduque (±${Math.round(accUnc)} m)`
      };
    }
    const isCloseAccurate = chosen.distM <= 450 && accUnc > 0 && accUnc <= 35;
    const label = resolvedMuni
      ? isCloseAccurate
        ? `Brgy. ${chosen.st.name}, ${resolvedMuni}`
        : `Near Brgy. ${chosen.st.name}, ${resolvedMuni}`
      : isCloseAccurate
        ? `Brgy. ${chosen.st.name}`
        : `Near Brgy. ${chosen.st.name}`;
    return {
      municipality: resolvedMuni,
      barangay: chosen.st.name,
      confidence: "centroid_nearest",
      boundaryDistanceMeters: minBoundaryDist,
      outsideOperatingArea: false,
      label
    };
  }

  if (matchedMuni) {
    return {
      municipality: matchedMuni,
      barangay: null,
      confidence: "polygon_verified",
      boundaryDistanceMeters: minBoundaryDist,
      outsideOperatingArea: false,
      label: `${matchedMuni}, Marinduque`
    };
  }

  return {
    municipality: null,
    barangay: null,
    confidence: "unavailable",
    boundaryDistanceMeters: null,
    outsideOperatingArea: false,
    label: "Location area unavailable"
  };
}

// ---------------------------------------------------------------------------
// PARTS 4 & 5: DRIFT / JUMP DETECTION & RAW vs DISPLAY SMOOTHING ENGINE
// ---------------------------------------------------------------------------

export interface GpsFilterState {
  lastAcceptedRaw: RawGpsReading | null;
  lastAcceptedPoint: GpsPointSample | null;
  lastDisplay: DisplayGpsPosition | null;
  lastSeenDeviceTimestamp: number;
  pendingJumpCandidate: RawGpsReading | null;
  sequenceNumber: number;
  varianceM2: number; // Simple 1D scalar positional variance for accuracy-weighted Kalman gain
  forceGapOnNext: boolean;
}

export function createInitialGpsFilterState(seedPoint?: GpsPointSample | null): GpsFilterState {
  if (seedPoint && validateCoordinate(seedPoint.lat, seedPoint.lng).valid) {
    const acc = typeof seedPoint.acc === "number" && seedPoint.acc > 0 ? seedPoint.acc : 20;
    return {
      lastAcceptedRaw: {
        latitude: seedPoint.rawLat ?? seedPoint.lat,
        longitude: seedPoint.rawLng ?? seedPoint.lng,
        accuracy: seedPoint.acc,
        altitude: seedPoint.altitude ?? null,
        altitudeAccuracy: seedPoint.altAcc ?? null,
        speed: null,
        heading: seedPoint.heading ?? null,
        deviceTimestamp: seedPoint.deviceTs ?? seedPoint.ts,
        receivedTimestamp: seedPoint.ts,
        provider: seedPoint.provider || "checkpoint"
      },
      lastAcceptedPoint: seedPoint,
      lastDisplay: {
        lat: seedPoint.lat,
        lng: seedPoint.lng,
        smoothed: false,
        filterAlpha: null,
        basedOnRawTimestamp: seedPoint.deviceTs ?? seedPoint.ts
      },
      lastSeenDeviceTimestamp: seedPoint.deviceTs ?? seedPoint.ts,
      pendingJumpCandidate: null,
      sequenceNumber: seedPoint.seq ?? 0,
      varianceM2: acc * acc,
      forceGapOnNext: true
    };
  }
  return {
    lastAcceptedRaw: null,
    lastAcceptedPoint: null,
    lastDisplay: null,
    lastSeenDeviceTimestamp: 0,
    pendingJumpCandidate: null,
    sequenceNumber: 0,
    varianceM2: 0,
    forceGapOnNext: false
  };
}

export interface GpsFixEvaluation {
  accepted: boolean;
  appendToPath: boolean;
  updateMarker: boolean;
  updateLastFixTimestamp: boolean;
  status: GpsQualityStatus;
  warning: string | null;
  accuracy: AccuracyAssessment;
  outsideOperatingArea: boolean;
  raw: RawGpsReading | null;
  display: DisplayGpsPosition | null;
  pointSample: GpsPointSample | null;
  distanceDeltaMeters: number;
  speedKmh: number | null;
  speedSource: GpsSpeedSource;
  heading: number | null;
  isGap: boolean;
  gapSeconds: number;
  impliedSpeedMps: number | null;
  refinedInitialFix?: boolean;
  nextState: GpsFilterState;
}

/**
 * Evaluates a single raw GPS reading against the current filter state and transport policy.
 * - Never fabricates coordinates.
 * - Never overwrites raw readings with smoothed display values.
 * - Flags jumps, drift, duplicates, outdated timestamps, out-of-order fixes, and out-of-bounds readings.
 * - Uses accuracy-weighted Kalman smoothing solely for presentation-level `display`.
 */
export function evaluateGpsFix(
  input: {
    latitude: unknown;
    longitude: unknown;
    accuracy?: unknown;
    altitude?: unknown;
    altitudeAccuracy?: unknown;
    speed?: unknown; // m/s
    heading?: unknown; // degrees
    deviceTimestamp?: unknown;
    receivedTimestamp?: number;
    provider?: string;
    isMock?: boolean;
  },
  prevState: GpsFilterState,
  policyOverride?: Partial<TrackingPolicy> & { mode?: GpsTrackingMode }
): GpsFixEvaluation {
  const mode: GpsTrackingMode = policyOverride?.mode || "jeepney";
  const policy: TrackingPolicy = {
    ...DEFAULT_TRACKING_POLICIES[mode],
    ...policyOverride
  };

  const receivedTs =
    typeof input.receivedTimestamp === "number" && Number.isFinite(input.receivedTimestamp)
      ? input.receivedTimestamp
      : Date.now();

  const coordCheck = validateCoordinate(input.latitude, input.longitude);
  const accInfo = calculateLocationAccuracy(input.accuracy);

  if (!coordCheck.valid || !coordCheck.normalized) {
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: false,
      status: "invalid",
      warning: coordCheck.message,
      accuracy: accInfo,
      outsideOperatingArea: false,
      raw: null,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh: null,
      speedSource: "unavailable",
      heading: prevState.lastAcceptedPoint?.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      nextState: prevState
    };
  }

  if (input.isMock === true) {
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: false,
      status: "invalid",
      warning: "Mock/simulated GPS location rejected — real device GPS required.",
      accuracy: accInfo,
      outsideOperatingArea: false,
      raw: null,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh: null,
      speedSource: "unavailable",
      heading: prevState.lastAcceptedPoint?.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      nextState: prevState
    };
  }

  const deviceTs =
    typeof input.deviceTimestamp === "number" &&
    Number.isFinite(input.deviceTimestamp) &&
    input.deviceTimestamp > 0
      ? input.deviceTimestamp
      : receivedTs;

  const raw: RawGpsReading = {
    latitude: coordCheck.normalized.latitude,
    longitude: coordCheck.normalized.longitude,
    accuracy: accInfo.meters,
    altitude:
      typeof input.altitude === "number" && Number.isFinite(input.altitude)
        ? Math.round(input.altitude * 10) / 10
        : null,
    altitudeAccuracy:
      typeof input.altitudeAccuracy === "number" &&
      Number.isFinite(input.altitudeAccuracy) &&
      input.altitudeAccuracy > 0
        ? Math.round(input.altitudeAccuracy * 10) / 10
        : null,
    speed:
      typeof input.speed === "number" && Number.isFinite(input.speed) && input.speed >= 0
        ? input.speed
        : null,
    heading:
      typeof input.heading === "number" &&
      Number.isFinite(input.heading) &&
      input.heading >= 0 &&
      input.heading <= 360
        ? input.heading % 360
        : null,
    deviceTimestamp: deviceTs,
    receivedTimestamp: receivedTs,
    provider: (input.provider || "browser_geolocation").trim(),
    isMock: undefined
  };

  const areaCheck = checkMarinduqueOperatingArea(
    raw.latitude,
    raw.longitude,
    raw.accuracy,
    policy.boundaryToleranceDeg
  );
  const outsideOperatingArea = !areaCheck.inside;
  const outsideNote = outsideOperatingArea
    ? "Location is outside the Marinduque operating area (raw coordinate preserved)."
    : null;

  // Reject outdated cached OS readings even on the very first fix
  const ageMs = receivedTs - raw.deviceTimestamp;
  if (ageMs > policy.maxOutdatedAgeMs) {
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: false,
      status: "stale_timestamp",
      warning: `Ignored outdated GPS reading (${Math.round(ageMs / 1000)}s old).`,
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh: null,
      speedSource: "unavailable",
      heading: prevState.lastAcceptedPoint?.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      nextState: prevState
    };
  }

  // Reject out-of-order timestamps strictly older than last seen reading
  if (prevState.lastSeenDeviceTimestamp > 0 && raw.deviceTimestamp < prevState.lastSeenDeviceTimestamp) {
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: false,
      status: "out_of_order",
      warning: "Ignored out-of-order GPS update older than the latest fix.",
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh: null,
      speedSource: "unavailable",
      heading: prevState.lastAcceptedPoint?.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      nextState: prevState
    };
  }

  // Reject repeated identical timestamp
  if (prevState.lastSeenDeviceTimestamp > 0 && raw.deviceTimestamp === prevState.lastSeenDeviceTimestamp) {
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: false,
      status: "duplicate",
      warning: null,
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh: null,
      speedSource: "unavailable",
      heading: prevState.lastAcceptedPoint?.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      nextState: prevState
    };
  }

  // Severe low-accuracy rejection when we already have a reliable fix or accuracy exceeds hard ceiling
  if (raw.accuracy !== null && raw.accuracy > policy.maxHardRejectAccuracyM) {
    const warning = `Low-confidence GPS fix (${accInfo.formattedMeters}) — retaining last reliable position.`;
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: false,
      status: "low_confidence",
      warning: outsideNote ? `${warning} ${outsideNote}` : warning,
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh: null,
      speedSource: "unavailable",
      heading: raw.heading ?? prevState.lastAcceptedPoint?.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      // Do NOT advance lastSeenDeviceTimestamp on hard-rejected coarse fixes so an ahead-of-GNSS network clock never blocks the next accurate GPS fix as out_of_order
      nextState: prevState
    };
  }

  const isLowConf =
    raw.accuracy === null || raw.accuracy > policy.lowConfidenceAccuracyM;
  const effAccM = raw.accuracy ?? 40;
  const seq = prevState.sequenceNumber + 1;

  // First valid fix in session
  if (!prevState.lastAcceptedRaw || !prevState.lastAcceptedPoint) {
    const display: DisplayGpsPosition = {
      lat: raw.latitude,
      lng: raw.longitude,
      smoothed: false,
      filterAlpha: 1,
      basedOnRawTimestamp: raw.deviceTimestamp
    };
    const normalizedInitialHeading =
      typeof raw.heading === "number" && Number.isFinite(raw.heading)
        ? Math.round((((raw.heading % 360) + 360) % 360) * 10) / 10
        : null;
    const initialHeading =
      normalizedInitialHeading === 0 && (raw.speed === null || raw.speed < 0.4)
        ? null
        : normalizedInitialHeading;
    const speedKmh = raw.speed !== null ? Math.round(raw.speed * 3.6 * 10) / 10 : null;
    const speedSource: GpsSpeedSource = raw.speed !== null ? "gps" : "unavailable";
    const status: GpsQualityStatus = outsideOperatingArea
      ? "out_of_bounds"
      : isLowConf
        ? "low_confidence"
        : "accepted";
    const warning = outsideNote
      ? outsideNote
      : raw.accuracy === null
        ? "GPS accuracy metadata unavailable — position shown with low confidence."
        : isLowConf
          ? `Weak GPS accuracy (${accInfo.formattedMeters}) — waiting for clearer satellite lock.`
          : null;
    const point: GpsPointSample = {
      lat: raw.latitude,
      lng: raw.longitude,
      rawLat: raw.latitude,
      rawLng: raw.longitude,
      ts: raw.receivedTimestamp,
      deviceTs: raw.deviceTimestamp,
      acc: raw.accuracy,
      speedKmh,
      heading: initialHeading,
      altitude: raw.altitude,
      altAcc: raw.altitudeAccuracy,
      provider: raw.provider,
      seq,
      quality: status,
      lowConfidence: isLowConf || undefined,
      outsideArea: outsideOperatingArea || undefined
    };
    return {
      accepted: true,
      appendToPath: true,
      updateMarker: true,
      updateLastFixTimestamp: true,
      status,
      warning,
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display,
      pointSample: point,
      distanceDeltaMeters: 0,
      speedKmh,
      speedSource,
      heading: initialHeading,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: null,
      nextState: {
        lastAcceptedRaw: raw,
        lastAcceptedPoint: point,
        lastDisplay: display,
        lastSeenDeviceTimestamp: raw.deviceTimestamp,
        pendingJumpCandidate: null,
        sequenceNumber: seq,
        varianceM2: effAccM * effAccM,
        forceGapOnNext: false
      }
    };
  }

  // Compare against previous accepted raw fix
  const prevRaw = prevState.lastAcceptedRaw;
  const distM = calculateDistance(
    prevRaw.latitude,
    prevRaw.longitude,
    raw.latitude,
    raw.longitude
  )!;
  const dtMs = Math.max(1, raw.deviceTimestamp - prevRaw.deviceTimestamp);
  const dtSec = dtMs / 1000;
  const impliedMps = distM / Math.max(0.5, dtSec);

  // Exact duplicate coordinates
  if (distM < 0.05) {
    const speedKmh = raw.speed !== null ? Math.round(raw.speed * 3.6 * 10) / 10 : null;
    const speedSource: GpsSpeedSource = raw.speed !== null ? "gps" : "unavailable";
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false,
      updateLastFixTimestamp: true,
      status: "duplicate",
      warning: outsideNote,
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh,
      speedSource,
      heading:
        raw.heading !== null && !(raw.heading === 0 && (raw.speed === null || raw.speed < 0.4))
          ? Math.round((((raw.heading % 360) + 360) % 360) * 10) / 10
          : prevState.lastAcceptedPoint.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: 0,
      nextState: {
        ...prevState,
        lastSeenDeviceTimestamp: raw.deviceTimestamp,
        pendingJumpCandidate: null
      }
    };
  }

  // Evaluate sudden GPS jump using both elapsed time AND reported accuracy uncertainty
  const prevAccM = prevRaw.accuracy ?? 25;
  const combinedAccAllowanceM = Math.min(180, (prevAccM + effAccM) * 0.75);
  const maxAllowedDistM = policy.maxPlausibleSpeedMps * Math.max(1, dtSec) + combinedAccAllowanceM;
  const isSuddenJump = !prevState.forceGapOnNext && distM > maxAllowedDistM && distM > 35;

  if (isSuddenJump) {
    // Recovery check: if a previous jump candidate was close to THIS reading within window, user really relocated!
    const cand = prevState.pendingJumpCandidate;
    const candDist = cand
      ? calculateDistance(cand.latitude, cand.longitude, raw.latitude, raw.longitude)
      : null;
    const candAgeMs = cand ? raw.deviceTimestamp - cand.deviceTimestamp : Infinity;
    const confirmedRelocation =
      cand !== null &&
      candDist !== null &&
      candDist <= Math.max(policy.jumpRecoveryConfirmRadiusM, effAccM * 1.2) &&
      candAgeMs > 0 &&
      candAgeMs <= policy.jumpRecoveryWindowMs;

    if (!confirmedRelocation) {
      return {
        accepted: false,
        appendToPath: false,
        updateMarker: false,
        updateLastFixTimestamp: false,
        status: "jump_rejected",
        warning: `Rejected sudden GPS jump (${Math.round(distM)} m in ${dtSec.toFixed(1)}s, ~${Math.round(impliedMps * 3.6)} km/h). Keeping last reliable fix.`,
        accuracy: accInfo,
        outsideOperatingArea,
        raw,
        display: prevState.lastDisplay,
        pointSample: null,
        distanceDeltaMeters: 0,
        speedKmh: null,
        speedSource: "unavailable",
        heading: prevState.lastAcceptedPoint.heading ?? null,
        isGap: false,
        gapSeconds: 0,
        impliedSpeedMps: impliedMps,
        nextState: {
          ...prevState,
          lastSeenDeviceTimestamp: raw.deviceTimestamp,
          pendingJumpCandidate: raw
        }
      };
    }

    // Confirmed relocation: recover with an explicit tracking gap (do NOT add teleported distance!)
    const recoveredDisplay: DisplayGpsPosition = {
      lat: raw.latitude,
      lng: raw.longitude,
      smoothed: false,
      filterAlpha: 1,
      basedOnRawTimestamp: raw.deviceTimestamp
    };
    const recSpeedKmh = raw.speed !== null ? Math.round(raw.speed * 3.6 * 10) / 10 : null;
    const recSpeedSource: GpsSpeedSource = raw.speed !== null ? "gps" : "unavailable";
    const status: GpsQualityStatus = outsideOperatingArea
      ? "out_of_bounds"
      : isLowConf
        ? "low_confidence"
        : "accepted";
    const recPoint: GpsPointSample = {
      lat: raw.latitude,
      lng: raw.longitude,
      rawLat: raw.latitude,
      rawLng: raw.longitude,
      ts: raw.receivedTimestamp,
      deviceTs: raw.deviceTimestamp,
      acc: raw.accuracy,
      speedKmh: recSpeedKmh,
      heading: raw.heading,
      altitude: raw.altitude,
      altAcc: raw.altitudeAccuracy,
      provider: raw.provider,
      seq,
      quality: status,
      gapBefore: true,
      gapSeconds: Math.round(dtSec),
      lowConfidence: isLowConf || undefined,
      outsideArea: outsideOperatingArea || undefined
    };
    return {
      accepted: true,
      appendToPath: true,
      updateMarker: true,
      updateLastFixTimestamp: true,
      status,
      warning: outsideNote || "GPS signal recovered at a new position (gap marked on trail; jump distance excluded).",
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: recoveredDisplay,
      pointSample: recPoint,
      distanceDeltaMeters: 0,
      speedKmh: recSpeedKmh,
      speedSource: recSpeedSource,
      heading: raw.heading,
      isGap: true,
      gapSeconds: Math.round(dtSec),
      impliedSpeedMps: impliedMps,
      nextState: {
        lastAcceptedRaw: raw,
        lastAcceptedPoint: recPoint,
        lastDisplay: recoveredDisplay,
        lastSeenDeviceTimestamp: raw.deviceTimestamp,
        pendingJumpCandidate: null,
        sequenceNumber: seq,
        varianceM2: effAccM * effAccM,
        forceGapOnNext: false
      }
    };
  }

  // Check for tracking gap (time gap, resume after pause, or large distance discontinuity)
  const isGap =
    prevState.forceGapOnNext ||
    dtSec >= policy.gapTimeSeconds ||
    distM >= policy.gapDistanceMeters;

  // Coarse-to-GNSS initial starting point refinement:
  // If fix #1 was a coarse network/indoor lock (>35m) and an accurate GNSS lock (<=25m) arrives
  // within the combined accuracy circle while stationary, upgrade the anchor directly without adding phantom distance.
  const isRefinedInitialFix =
    !prevState.forceGapOnNext &&
    prevState.sequenceNumber <= 2 &&
    prevAccM > 35 &&
    effAccM <= 25 &&
    effAccM <= prevAccM * 0.65 &&
    distM <= prevAccM + effAccM &&
    (raw.speed === null || raw.speed < 0.8);

  const effectiveGap = isGap && !isRefinedInitialFix;

  // Stationary GPS drift suppression:
  // If displacement is smaller than movement floor AND well inside reported accuracy jitter while device speed is absent/tiny
  const dynamicDriftFloorM = Math.max(
    policy.minMovementMeters,
    Math.min(18, effAccM * policy.driftAccuracyFactor)
  );
  const deviceReportsStationary = raw.speed === null || raw.speed < 0.35;
  const dopplerStationaryInsideUncertainty =
    raw.speed !== null &&
    raw.speed < 0.35 &&
    distM <= Math.min(14, Math.max(4, (prevAccM + effAccM) * 0.32));
  const isStationaryDrift =
    !effectiveGap &&
    !isRefinedInitialFix &&
    ((distM < dynamicDriftFloorM && (deviceReportsStationary || distM < policy.minMovementMeters)) ||
      dopplerStationaryInsideUncertainty);

  if (isStationaryDrift) {
    const speedKmh = raw.speed !== null ? Math.round(raw.speed * 3.6 * 10) / 10 : null;
    const speedSource: GpsSpeedSource = raw.speed !== null ? "gps" : "unavailable";
    return {
      accepted: false,
      appendToPath: false,
      updateMarker: false, // Do NOT move a stationary marker artificially
      updateLastFixTimestamp: true,
      status: "stationary_drift",
      warning: outsideNote,
      accuracy: accInfo,
      outsideOperatingArea,
      raw,
      display: prevState.lastDisplay,
      pointSample: null,
      distanceDeltaMeters: 0,
      speedKmh,
      speedSource,
      heading:
        raw.heading !== null && !(raw.heading === 0 && (raw.speed === null || raw.speed < 0.4))
          ? Math.round((((raw.heading % 360) + 360) % 360) * 10) / 10
          : prevState.lastAcceptedPoint.heading ?? null,
      isGap: false,
      gapSeconds: 0,
      impliedSpeedMps: impliedMps,
      nextState: {
        ...prevState,
        lastSeenDeviceTimestamp: raw.deviceTimestamp,
        pendingJumpCandidate: null
      }
    };
  }

  // Presentation-only accuracy-weighted 1D Kalman smoothing (never mutates raw!)
  let display: DisplayGpsPosition;
  let nextVarianceM2 = effAccM * effAccM;
  if (effectiveGap || isRefinedInitialFix || !prevState.lastDisplay) {
    display = {
      lat: raw.latitude,
      lng: raw.longitude,
      smoothed: false,
      filterAlpha: 1,
      basedOnRawTimestamp: raw.deviceTimestamp
    };
  } else {
    // Process noise grows quadratically with expected speed during dtSec
    const processSpeedMps =
      raw.speed !== null ? Math.max(1.2, raw.speed) : Math.min(policy.maxPlausibleSpeedMps * 0.5, Math.max(1.4, impliedMps));
    const predictedVar = prevState.varianceM2 + Math.pow(processSpeedMps * dtSec, 2);
    const measurementVar = Math.max(9, effAccM * effAccM);
    const kalmanGain = Math.max(0.22, Math.min(0.92, predictedVar / (predictedVar + measurementVar)));
    nextVarianceM2 = (1 - kalmanGain) * predictedVar;
    const smoothLat = prevState.lastDisplay.lat + kalmanGain * (raw.latitude - prevState.lastDisplay.lat);
    const smoothLng = prevState.lastDisplay.lng + kalmanGain * (raw.longitude - prevState.lastDisplay.lng);
    display = {
      lat: smoothLat,
      lng: smoothLng,
      smoothed: kalmanGain < 0.9,
      filterAlpha: Math.round(kalmanGain * 100) / 100,
      basedOnRawTimestamp: raw.deviceTimestamp
    };
  }

  // Heading: prefer valid device bearing; guard against Android's 0° default when Doppler speed is low/missing
  const rawDerivedBearing =
    !effectiveGap && !isRefinedInitialFix && distM >= Math.max(2.0, effAccM * 0.25)
      ? calculateBearing(prevRaw.latitude, prevRaw.longitude, raw.latitude, raw.longitude)
      : null;
  const derivedBearing =
    rawDerivedBearing !== null
      ? Math.round((((rawDerivedBearing % 360) + 360) % 360) * 10) / 10
      : null;
  const normHardwareHeading =
    typeof raw.heading === "number" && Number.isFinite(raw.heading)
      ? Math.round((((raw.heading % 360) + 360) % 360) * 10) / 10
      : null;
  const suspiciousZeroHardwareHeading =
    normHardwareHeading === 0 &&
    (raw.speed === null || raw.speed < 0.5) &&
    derivedBearing !== null &&
    Math.min(derivedBearing, 360 - derivedBearing) > 15;
  const usableHardwareHeading =
    normHardwareHeading !== null && !suspiciousZeroHardwareHeading ? normHardwareHeading : null;
  const heading = usableHardwareHeading ?? derivedBearing ?? prevState.lastAcceptedPoint.heading ?? null;

  // Speed: prefer device GPS Doppler speed; else estimate only when reliable & not across a gap or initial refinement
  let speedKmh: number | null = null;
  let speedSource: GpsSpeedSource = "unavailable";
  if (raw.speed !== null) {
    speedKmh = Math.round(raw.speed * 3.6 * 10) / 10;
    speedSource = "gps";
  } else if (!effectiveGap && !isRefinedInitialFix && dtSec >= 1.0 && distM >= Math.max(2.5, effAccM * 0.35) && !isLowConf) {
    speedKmh = Math.round(impliedMps * 3.6 * 10) / 10;
    speedSource = "calculated";
  }

  // Trusted distance increment: exclude unbridged tracking gaps and coarse-to-GNSS initial lock refinements
  const distanceDeltaMeters = effectiveGap || isRefinedInitialFix ? 0 : distM;

  const status: GpsQualityStatus = outsideOperatingArea
    ? "out_of_bounds"
    : isLowConf
      ? "low_confidence"
      : "accepted";

  const warning = outsideNote
    ? outsideNote
    : isLowConf
      ? raw.accuracy === null
        ? "GPS accuracy unavailable — sample marked low confidence."
        : `Low-confidence GPS fix (${accInfo.formattedMeters}) — distance/position may vary.`
      : effectiveGap
        ? `Tracking gap detected (${Math.round(dtSec)}s) — trail segmented without joining gap distance.`
        : null;

  const pointSample: GpsPointSample = {
    lat: raw.latitude,
    lng: raw.longitude,
    rawLat: raw.latitude,
    rawLng: raw.longitude,
    ts: raw.receivedTimestamp,
    deviceTs: raw.deviceTimestamp,
    acc: raw.accuracy,
    speedKmh,
    heading,
    altitude: raw.altitude,
    altAcc: raw.altitudeAccuracy,
    provider: raw.provider,
    seq,
    quality: status,
    gapBefore: effectiveGap || undefined,
    gapSeconds: effectiveGap ? Math.round(dtSec) : undefined,
    lowConfidence: isLowConf || undefined,
    outsideArea: outsideOperatingArea || undefined
  };

  return {
    accepted: true,
    appendToPath: true,
    updateMarker: true,
    updateLastFixTimestamp: true,
    status,
    warning,
    accuracy: accInfo,
    outsideOperatingArea,
    raw,
    display,
    pointSample,
    distanceDeltaMeters,
    speedKmh,
    speedSource,
    heading,
    isGap: effectiveGap,
    gapSeconds: effectiveGap ? Math.round(dtSec) : 0,
    impliedSpeedMps: impliedMps,
    refinedInitialFix: isRefinedInitialFix || undefined,
    nextState: {
      lastAcceptedRaw: raw,
      lastAcceptedPoint: pointSample,
      lastDisplay: display,
      lastSeenDeviceTimestamp: raw.deviceTimestamp,
      pendingJumpCandidate: null,
      sequenceNumber: seq,
      varianceM2: nextVarianceM2,
      forceGapOnNext: false
    }
  };
}

// ---------------------------------------------------------------------------
// PARTS 7 & 8: GAP-AWARE PATH SEGMENTATION & JOURNEY CALCULATIONS
// ---------------------------------------------------------------------------

export interface JourneyPathSegmentation {
  segments: GpsPointSample[][];
  gaps: { from: GpsPointSample; to: GpsPointSample; gapSeconds: number; distanceMeters: number }[];
}

export function segmentJourneyPath(
  points: GpsPointSample[],
  options: { gapTimeSeconds?: number; gapDistanceMeters?: number } = {}
): JourneyPathSegmentation {
  const maxGapSec = options.gapTimeSeconds ?? 90;
  const maxGapM = options.gapDistanceMeters ?? 850;
  const segments: GpsPointSample[][] = [];
  const gaps: JourneyPathSegmentation["gaps"] = [];
  let current: GpsPointSample[] = [];

  for (const pt of points || []) {
    if (!pt || !validateCoordinate(pt.lat, pt.lng).valid) continue;
    if (current.length === 0) {
      current.push(pt);
      continue;
    }
    const prev = current[current.length - 1];
    const dist = calculateDistance(prev.lat, prev.lng, pt.lat, pt.lng) ?? 0;
    const prevT = prev.deviceTs ?? prev.ts ?? 0;
    const curT = pt.deviceTs ?? pt.ts ?? 0;
    const dtSec = prevT > 0 && curT > prevT ? (curT - prevT) / 1000 : 0;
    const isGap = Boolean(pt.gapBefore) || dtSec >= maxGapSec || dist >= maxGapM;

    if (isGap) {
      segments.push(current);
      gaps.push({
        from: prev,
        to: pt,
        gapSeconds: pt.gapSeconds ?? Math.round(dtSec),
        distanceMeters: Math.round(dist)
      });
      current = [pt];
    } else {
      current.push(pt);
    }
  }

  if (current.length > 0) segments.push(current);
  return { segments, gaps };
}

export interface JourneyStats {
  validPointCount: number;
  invalidSkippedCount: number;
  duplicateSkippedCount: number;
  gapCount: number;
  lowConfidenceCount: number;
  totalDistanceMeters: number;
  totalDistanceKm: number;
  durationSeconds: number;
  averageSpeedKmh: number | null;
  medianAccuracyM: number | null;
  maxAccuracyM: number | null;
  distanceReliable: boolean;
}

export function computeJourneyStats(
  points: GpsPointSample[],
  options: { gapTimeSeconds?: number; gapDistanceMeters?: number; maxSegmentSpeedMps?: number } = {}
): JourneyStats {
  const maxGapSec = options.gapTimeSeconds ?? 90;
  const maxGapM = options.gapDistanceMeters ?? 850;
  const maxSegSpeed = options.maxSegmentSpeedMps ?? 42;

  let validPointCount = 0;
  let invalidSkippedCount = 0;
  let duplicateSkippedCount = 0;
  let gapCount = 0;
  let lowConfidenceCount = 0;
  let totalDistanceMeters = 0;
  let activeDurationSec = 0;
  const accValues: number[] = [];

  let prev: GpsPointSample | null = null;
  let firstTs: number | null = null;
  let lastTs: number | null = null;

  for (const pt of points || []) {
    if (!pt || !validateCoordinate(pt.lat, pt.lng).valid || pt.quality === "jump_rejected") {
      invalidSkippedCount++;
      continue;
    }
    const ts = pt.deviceTs ?? pt.ts;
    const hasValidTs = typeof ts === "number" && Number.isFinite(ts) && ts > 0;

    if (prev) {
      const dist = calculateDistance(prev.lat, prev.lng, pt.lat, pt.lng) ?? 0;
      const prevTs = prev.deviceTs ?? prev.ts;
      const dtSec =
        hasValidTs && typeof prevTs === "number" && prevTs > 0 && ts > prevTs
          ? (ts - prevTs) / 1000
          : null;

      if (dist < 0.05 && (dtSec === null || dtSec === 0)) {
        duplicateSkippedCount++;
        continue;
      }

      const isGap =
        Boolean(pt.gapBefore) ||
        (dtSec !== null && dtSec >= maxGapSec) ||
        dist >= maxGapM;

      if (isGap) {
        gapCount++;
      } else if (dtSec === null || dtSec < 0.25 || dist / dtSec <= maxSegSpeed) {
        totalDistanceMeters += dist;
        if (dtSec !== null && dtSec > 0) activeDurationSec += dtSec;
      } else {
        invalidSkippedCount++;
        continue;
      }
    }

    validPointCount++;
    if (pt.lowConfidence || (typeof pt.acc === "number" && pt.acc > 50) || pt.acc === null) {
      lowConfidenceCount++;
    }
    if (typeof pt.acc === "number" && Number.isFinite(pt.acc) && pt.acc > 0) {
      accValues.push(pt.acc);
    }
    if (hasValidTs) {
      if (firstTs === null || ts < firstTs) firstTs = ts;
      if (lastTs === null || ts > lastTs) lastTs = ts;
    }
    prev = pt;
  }

  const wallDurationSec =
    firstTs !== null && lastTs !== null && lastTs >= firstTs ? Math.round((lastTs - firstTs) / 1000) : 0;
  const durationSeconds = wallDurationSec > 0 ? wallDurationSec : Math.round(activeDurationSec);

  accValues.sort((a, b) => a - b);
  const medianAccuracyM =
    accValues.length > 0 ? Math.round(accValues[Math.floor(accValues.length / 2)] * 10) / 10 : null;
  const maxAccuracyM = accValues.length > 0 ? Math.round(accValues[accValues.length - 1] * 10) / 10 : null;

  const averageSpeedKmh =
    activeDurationSec >= 5 && totalDistanceMeters >= 10
      ? Math.round((totalDistanceMeters / activeDurationSec) * 3.6 * 10) / 10
      : null;

  const totalDistanceKm = Math.round((totalDistanceMeters / 1000) * 1000) / 1000;
  const highConfRatio = validPointCount > 0 ? (validPointCount - lowConfidenceCount) / validPointCount : 0;
  const distanceReliable = validPointCount >= 2 && totalDistanceMeters >= 15 && highConfRatio >= 0.4;

  return {
    validPointCount,
    invalidSkippedCount,
    duplicateSkippedCount,
    gapCount,
    lowConfidenceCount,
    totalDistanceMeters: Math.round(totalDistanceMeters * 10) / 10,
    totalDistanceKm,
    durationSeconds,
    averageSpeedKmh,
    medianAccuracyM,
    maxAccuracyM,
    distanceReliable
  };
}

/**
 * Thins long trails while preserving first/last points, explicit gap boundary endpoints,
 * and significant heading changes (never blindly drops gap markers!).
 */
export function thinJourneyPointsPreservingGaps(
  points: GpsPointSample[],
  maxPoints = 600
): GpsPointSample[] {
  if (points.length <= maxPoints) return points;
  const out: GpsPointSample[] = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const next = points[i + 1];
    const mustKeep =
      i === 0 ||
      i === points.length - 1 ||
      Boolean(pt.gapBefore) ||
      Boolean(next?.gapBefore);
    if (mustKeep || i % 2 === 0) {
      out.push(pt);
    }
  }
  return out.length > maxPoints ? out.slice(out.length - maxPoints) : out;
}

// ---------------------------------------------------------------------------
// PARTS 9, 13 & 15: CANONICAL SESSION STATE, SYNC RECORDS & ADAPTIVE THROTTLE
// ---------------------------------------------------------------------------

export function deriveCanonicalSessionState(
  sess: Pick<LiveMonitorSession, "status" | "lastUpdatedAtMs" | "startTimeMs"> | null,
  nowMs = Date.now(),
  thresholds: SessionStateThresholds = CANONICAL_SESSION_THRESHOLDS
): CanonicalSessionState {
  if (!sess) return "ended";
  if (sess.status === "ended") return "ended";
  if (sess.status === "paused") return "paused";
  if (sess.status === "disconnected") return "disconnected";
  const refTs = sess.lastUpdatedAtMs || sess.startTimeMs || 0;
  if (!refTs) return "stale";
  const age = Math.max(0, nowMs - refTs);
  if (age > thresholds.disconnectedMs) return "disconnected";
  if (sess.status === "stale" || age > thresholds.staleMs) return "stale";
  return "active";
}

export function computeAdaptiveSyncIntervalMs(params: {
  moving: boolean;
  batteryProfile: GpsBatteryProfile;
  lowBattery: boolean;
}): number {
  const { moving, batteryProfile, lowBattery } = params;
  if (lowBattery) return moving ? 12_000 : 25_000;
  if (batteryProfile === "high_accuracy") return moving ? 2_000 : 10_000;
  if (batteryProfile === "battery_saver") return moving ? 8_000 : 20_000;
  return moving ? 3_000 : 12_000; // balanced
}

export function buildLogicalLocationRecord(params: {
  sessionId: string;
  sequenceNumber: number;
  raw: RawGpsReading;
  display?: DisplayGpsPosition | null;
  speedKmh: number | null;
  heading: number | null;
  qualityStatus: GpsQualityStatus;
  outsideOperatingArea: boolean;
}): LogicalLocationRecord | null {
  if (!validateCoordinate(params.raw.latitude, params.raw.longitude).valid) return null;
  return {
    latitude: params.raw.latitude,
    longitude: params.raw.longitude,
    accuracy: params.raw.accuracy,
    heading: params.heading,
    speed: params.speedKmh,
    altitude: params.raw.altitude,
    device_timestamp: params.raw.deviceTimestamp,
    received_timestamp: params.raw.receivedTimestamp,
    session_id: params.sessionId,
    sequence_number: params.sequenceNumber,
    quality_status: params.qualityStatus,
    display_latitude: params.display?.lat,
    display_longitude: params.display?.lng,
    provider: params.raw.provider,
    out_of_operating_area: params.outsideOperatingArea || undefined
  };
}

/**
 * Guards real-time sync storage & listeners against invalid coordinates,
 * stale updates, or out-of-order sequence numbers overwriting newer positions.
 */
export function shouldAcceptIncomingSyncRecord(
  existing: Pick<LogicalLocationRecord, "sequence_number" | "device_timestamp"> | null,
  incoming: LogicalLocationRecord
): boolean {
  if (!incoming || !incoming.session_id) return false;
  if (!validateCoordinate(incoming.latitude, incoming.longitude).valid) return false;
  if (!Number.isFinite(incoming.device_timestamp) || incoming.device_timestamp <= 0) return false;
  if (!existing) return true;
  if (incoming.device_timestamp < existing.device_timestamp) return false;
  if (
    incoming.device_timestamp === existing.device_timestamp &&
    incoming.sequence_number <= existing.sequence_number
  ) {
    return false;
  }
  return true;
}

export function formatGpsStatusHeadline(params: {
  status: "idle" | "acquiring" | "tracking" | "paused" | "stale" | "disconnected" | "error";
  hasRealFix: boolean;
  accuracyTier: GpsAccuracyTier;
  permissionState: string;
  gpsProviderEnabled: boolean | null;
}): string {
  if (params.permissionState === "denied") return "GPS Unavailable";
  if (params.gpsProviderEnabled === false) return "GPS Unavailable";
  if (params.status === "idle") return "Tracking Stopped";
  if (params.status === "paused") return "Tracking Paused";
  if (params.status === "error") return "GPS Unavailable";
  if (!params.hasRealFix || params.status === "acquiring") return "Acquiring GPS";
  if (params.status === "stale") return "Location Stale";
  if (params.status === "disconnected") return "Offline · Queued";
  if (params.accuracyTier === "excellent") return "GPS Excellent";
  if (params.accuracyTier === "good") return "GPS Good";
  if (params.accuracyTier === "moderate") return "GPS Moderate";
  if (params.accuracyTier === "weak" || params.accuracyTier === "poor") return "GPS Weak";
  return "Tracking Active";
}
