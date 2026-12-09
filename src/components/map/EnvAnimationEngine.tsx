import React, { useEffect, useRef } from "react";
import { MANIWAYA_ISLAND, MARINDUQUE_COASTLINE } from "../../constants/marinduque";
import type {
  CoordinatedEnvironmentState,
  MunicipalityEnvironmentalState
} from "../../services/environmentalAnimationEngine";
import { MARINDUQUE_MUNICIPALITY_COORDS } from "../../services/weatherValidation";
import type { MunicipalityBoundary } from "../../types/moryon";
import type { AmbientLightNode, MorningAtmosphereState } from "../../types/nightVision";
import type { CurrentWeatherReading, MunicipalityName } from "../../types/weather";
import { latToWorldY, lngToWorldX } from "../../utils/geoMath";
import { MAP_CAMERA_LIMITS, worldDeltaToScreen } from "../../utils/mapCameraMath";

/**
 * Shared mutable camera snapshot written directly by MarinduqueMapCanvas during its draw pass
 * so EnvAnimationEngine remains 1:1 pixel-locked on pan/zoom/rotate/tilt with zero React re-renders.
 */
export interface LiveMapCameraSnapshot {
  lat: number;
  lng: number;
  zoom: number;
  bearing: number;
  tilt: number;
  interacting: boolean;
}

export interface EnvAnimationEngineProps {
  /** Unified 12-type coordinated environmental state across all 6 Marinduque municipalities. */
  environment?: CoordinatedEnvironmentState | null;
  /** Optional fallback weather reading when `environment` is omitted. */
  current?: CurrentWeatherReading | null;
  /** Master toggle for ambient animated environmental effects on the map. */
  enabled: boolean;
  /** Emphasize directional wind-flow streamlines when the user activates a wind map layer. */
  showWindFlow?: boolean;
  /** Pause the centralized RAF loop completely when the map tab is hidden or inactive. */
  visible?: boolean;
  /** Optional Night Vision override to synchronize sky atmosphere & night-light accents. */
  effectiveIsNight?: boolean;
  /** Optional Sunrise & Morning Atmosphere state for weather-aware dawn lighting. */
  morningAtmosphere?: MorningAtmosphereState | null;
  /** Explicit reduced-motion flag combining app preference and OS accessibility setting. */
  reducedMotionOverride?: boolean;
  /** Real OpenStreetMap administrative municipality boundary polygons when loaded. */
  municipalityBoundaries?: MunicipalityBoundary[];
  /** Optional real verified/estimated ambient light nodes for subtle wet-night specular twinkle. */
  lightNodes?: AmbientLightNode[];
  /** Toggle whether Smart Night Lights subtle twinkle accent is enabled. */
  nightLightsEnabled?: boolean;
  /** Mutable live camera ref shared with MarinduqueMapCanvas (0 re-renders during gestures). */
  liveCameraRef?: React.RefObject<LiveMapCameraSnapshot | null>;
  /** Fallback camera pose used before liveCameraRef receives its first snapshot. */
  fallbackCamera?: { lat: number; lng: number; zoom: number; bearing?: number; tilt?: number };
  /** Optional visual comfort multiplier (0.55 gentle .. 1.28 vivid, default 1.0). */
  intensityScale?: number;
}

interface NavigatorBatteryLike {
  charging: boolean;
  level: number;
  addEventListener?: (type: string, fn: () => void) => void;
  removeEventListener?: (type: string, fn: () => void) => void;
}

interface RainSeed {
  u: number;
  v: number;
  lenBase: number;
  speedBase: number;
  widthBase: number;
  alphaBase: number;
}

interface RippleSeed {
  u: number;
  v: number;
  period: number;
  phase: number;
}

interface CloudSeed {
  u: number;
  v: number;
  rxScale: number;
  ryRatio: number;
  speedScale: number;
  alphaScale: number;
}

interface WindSeed {
  u: number;
  v: number;
  len: number;
  speedScale: number;
  phase: number;
}

interface StarDot {
  xFrac: number;
  yFrac: number;
  r: number;
  phase: number;
}

interface SwellSeed {
  lat: number;
  lng: number;
  lenPx: number;
  phase: number;
  speedScale: number;
}

interface SmoothedTownState {
  rain: number;
  storm: number;
  fog: number;
  cloud: number;
  sun: number;
  heat: number;
  wind: number;
  rainbow: number;
  nextBoltMs: number;
  boltAlpha: number;
  boltSeed: number;
  boltU: number;
  boltV: number;
}

interface ProjectedTownBounds {
  rings: [number, number][][];
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
}

interface FrameRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  nowMs: number;
  dtSec: number;
  tSec: number;
  cam: LiveMapCameraSnapshot;
  isInteracting: boolean;
  isNight: boolean;
  reducedMotion: boolean;
  batterySaver: boolean;
  isLowEnd: boolean;
  isMobile: boolean;
  qualityScale: number;
  intensityScale: number;
  showWindFlow: boolean;
  toScreen: (lng: number, lat: number) => [number, number];
  sprites: Partial<Record<SpriteTone, HTMLCanvasElement>>;
}

type SpriteTone =
  | "cloud_day"
  | "cloud_morning"
  | "cloud_sunset"
  | "cloud_night"
  | "cloud_storm"
  | "cloud_shadow"
  | "mist"
  | "lamp_glint"
  | "sun_halo"
  | "moon_halo";

type AnimDiagKey =
  | "A_sunrise"
  | "B_sunny"
  | "C_rainfall"
  | "D_thunderstorm"
  | "E_clouds"
  | "F_fog"
  | "G_sunset"
  | "H_night_sky"
  | "I_ocean_waves"
  | "J_wind"
  | "K_rainbow"
  | "L_night_lights";

interface AnimTypeDiag {
  code: "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J" | "K" | "L";
  coordinatorActive: boolean;
  rendered: boolean;
  drawCount: number;
  municipalities: MunicipalityName[];
  blocker: string | null;
  subBlockers?: string[];
  metrics?: Record<string, number | string | boolean | null>;
}

interface FrameRenderReport {
  timestampIso: string;
  frameMode: "raf" | "static_reduced_motion";
  canvasSize: string;
  dpr: number;
  diurnalStage: string;
  manilaTimeLabel: string;
  isNight: boolean;
  cameraSource: "liveCameraRef" | "fallbackCamera";
  camera: {
    lat: number;
    lng: number;
    zoom: number;
    bearing: number;
    tilt: number;
    interacting: boolean;
  };
  qualityScale: number;
  batterySaver: boolean;
  reducedMotion: boolean;
  isLowEnd: boolean;
  isMobile: boolean;
  showWindFlow: boolean;
  nightLightsEnabled: boolean;
  lightNodeCount: number;
  renderedTypes: AnimDiagKey[];
  coordinatorActiveTypes: AnimDiagKey[];
  coordinatorActiveButNotRendered: AnimDiagKey[];
  blockers: string[];
  boundarySource: Partial<Record<MunicipalityName, "osm_closed" | "voronoi_fallback">>;
  offscreenOrTinyTowns: MunicipalityName[];
  staleMunicipalities: MunicipalityName[];
  missingMunicipalities: MunicipalityName[];
  forecastOnlyRainTowns: MunicipalityName[];
  types: Record<AnimDiagKey, AnimTypeDiag>;
}

interface EnvAnimDebugWindow extends Window {
  __ENV_ANIM_VERBOSE__?: boolean;
  __ENV_ANIM_LAST_REPORT__?: FrameRenderReport;
}

const LOG_PREFIX = "[EnvAnimationEngine]";
const LOG_HEARTBEAT_MS = 3000;

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function isVerboseLoggingEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as EnvAnimDebugWindow).__ENV_ANIM_VERBOSE__);
}

function pushUnique<T>(arr: T[], item: T): void {
  if (!arr.includes(item)) arr.push(item);
}

const ALL_ANIM_KEYS: AnimDiagKey[] = [
  "A_sunrise",
  "B_sunny",
  "C_rainfall",
  "D_thunderstorm",
  "E_clouds",
  "F_fog",
  "G_sunset",
  "H_night_sky",
  "I_ocean_waves",
  "J_wind",
  "K_rainbow",
  "L_night_lights"
];

const SPRITE_DIM = 96;

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function wrapUnit(v: number): number {
  const m = v % 1;
  return m < 0 ? m + 1 : m;
}

function expLerp(cur: number, target: number, dtSec: number, rate = 2.2): number {
  if (dtSec <= 0 || Math.abs(target - cur) < 0.002) return target;
  const k = 1 - Math.exp(-dtSec * rate);
  return cur + (target - cur) * k;
}

function createRadialSprite(
  rgb: string,
  coreAlpha: number,
  midAlpha: number
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const off = document.createElement("canvas");
  off.width = SPRITE_DIM;
  off.height = SPRITE_DIM;
  const octx = off.getContext("2d");
  if (!octx) return null;
  const half = SPRITE_DIM / 2;
  const g = octx.createRadialGradient(half, half, half * 0.06, half, half, half);
  g.addColorStop(0, `rgba(${rgb}, ${coreAlpha})`);
  g.addColorStop(0.54, `rgba(${rgb}, ${midAlpha})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  octx.fillStyle = g;
  octx.fillRect(0, 0, SPRITE_DIM, SPRITE_DIM);
  return off;
}

function createCumulusSprite(
  rgb: string,
  highlightRgb: string,
  coreAlpha: number,
  midAlpha: number
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const w = 176;
  const h = 104;
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const octx = off.getContext("2d");
  if (!octx) return null;

  const lobes: Array<[number, number, number, boolean]> = [
    [w * 0.24, h * 0.62, h * 0.28, false],
    [w * 0.36, h * 0.50, h * 0.34, true],
    [w * 0.52, h * 0.40, h * 0.42, true],
    [w * 0.67, h * 0.50, h * 0.33, true],
    [w * 0.77, h * 0.62, h * 0.26, false],
    [w * 0.42, h * 0.64, h * 0.31, false],
    [w * 0.60, h * 0.64, h * 0.30, false]
  ];
  for (const [lx, ly, r, useHighlight] of lobes) {
    const tone = useHighlight ? highlightRgb : rgb;
    const g = octx.createRadialGradient(lx, ly - r * 0.18, r * 0.06, lx, ly, r);
    g.addColorStop(0, `rgba(${tone}, ${coreAlpha})`);
    g.addColorStop(0.55, `rgba(${rgb}, ${midAlpha})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    octx.fillStyle = g;
    octx.beginPath();
    octx.arc(lx, ly, r, 0, Math.PI * 2);
    octx.fill();
  }
  return off;
}

function createMistBankSprite(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const w = 192;
  const h = 80;
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const octx = off.getContext("2d");
  if (!octx) return null;
  const bands: Array<[number, number, number]> = [
    [w * 0.28, h * 0.54, h * 0.40],
    [w * 0.48, h * 0.46, h * 0.46],
    [w * 0.64, h * 0.52, h * 0.42],
    [w * 0.76, h * 0.58, h * 0.34]
  ];
  for (const [bx, by, r] of bands) {
    const g = octx.createRadialGradient(bx, by, r * 0.06, bx, by, r);
    g.addColorStop(0, "rgba(241, 245, 249, 0.72)");
    g.addColorStop(0.54, "rgba(226, 232, 240, 0.34)");
    g.addColorStop(1, "rgba(226, 232, 240, 0)");
    octx.fillStyle = g;
    octx.beginPath();
    octx.arc(bx, by, r, 0, Math.PI * 2);
    octx.fill();
  }
  return off;
}

function buildSpriteBank(): Partial<Record<SpriteTone, HTMLCanvasElement>> {
  const bank: Partial<Record<SpriteTone, HTMLCanvasElement>> = {};
  const cloudSpecs: [SpriteTone, string, string, number, number][] = [
    ["cloud_day", "244, 248, 253", "255, 255, 255", 0.86, 0.42],
    ["cloud_morning", "253, 208, 162", "255, 242, 218", 0.84, 0.40],
    ["cloud_sunset", "244, 152, 114", "254, 214, 168", 0.82, 0.40],
    ["cloud_night", "152, 184, 222", "198, 222, 248", 0.66, 0.30],
    ["cloud_storm", "44, 58, 86", "78, 98, 132", 0.88, 0.46]
  ];
  for (const [key, rgb, hi, coreA, midA] of cloudSpecs) {
    const sp = createCumulusSprite(rgb, hi, coreA, midA);
    if (sp) bank[key] = sp;
  }
  const shadow = createRadialSprite("15, 23, 42", 0.42, 0.16);
  if (shadow) bank.cloud_shadow = shadow;
  const mist = createMistBankSprite();
  if (mist) bank.mist = mist;
  const glint = createRadialSprite("255, 226, 148", 0.84, 0.30);
  if (glint) bank.lamp_glint = glint;
  const sunHalo = createRadialSprite("255, 234, 162", 0.72, 0.24);
  if (sunHalo) bank.sun_halo = sunHalo;
  const moonHalo = createRadialSprite("214, 235, 255", 0.68, 0.22);
  if (moonHalo) bank.moon_halo = moonHalo;
  return bank;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function detectOverlayPerf(): {
  isMobile: boolean;
  isLowEnd: boolean;
  dprCap: number;
  targetFps: number;
  particleScale: number;
} {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { isMobile: false, isLowEnd: false, dprCap: 1.25, targetFps: 36, particleScale: 1 };
  }
  const coarse =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  const isMobile = coarse || uaMobile || window.innerWidth < 768;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  const isLowEnd = isMobile && (cores <= 4 || mem <= 4);

  if (isLowEnd) {
    return { isMobile: true, isLowEnd: true, dprCap: 1.0, targetFps: 24, particleScale: 0.52 };
  }
  if (isMobile) {
    return { isMobile: true, isLowEnd: false, dprCap: 1.15, targetFps: 38, particleScale: 0.74 };
  }
  return {
    isMobile: false,
    isLowEnd: false,
    dprCap: Math.min(window.devicePixelRatio || 1, 1.5),
    targetFps: 60,
    particleScale: 1.0
  };
}

function normalizeMuniKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bmunicipality of\b/g, "")
    .replace(/\bsta\.?\b/g, "santa")
    .replace(/[^a-z]/g, "");
}

/**
 * Validates that an OSM boundary ring is genuinely closed and encloses meaningful municipality area
 * (~9+ km²), so unstitched open border segments never collapse `ctx.clip()` into thin slivers.
 */
function isUsableClosedRing(ring: [number, number][]): boolean {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 0.008) return false;
  let area2 = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area2 += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(area2) * 0.5 >= 0.0008;
}

/**
 * Clips a convex polygon against half-plane `a*x + b*y <= c` (Sutherland-Hodgman)
 * to produce strictly non-overlapping Voronoi-safe fallback polygons for the 6 towns.
 */
function clipPolyHalfPlane(
  poly: [number, number][],
  a: number,
  b: number,
  c: number
): [number, number][] {
  if (poly.length < 3) return [];
  const out: [number, number][] = [];
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const d1 = a * p1[0] + b * p1[1] - c;
    const d2 = a * p2[0] + b * p2[1] - c;
    const in1 = d1 <= 0;
    const in2 = d2 <= 0;
    if (in1 && in2) {
      out.push(p2);
    } else if (in1 && !in2) {
      const t = d1 / (d1 - d2);
      out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
    } else if (!in1 && in2) {
      const t = d1 / (d1 - d2);
      out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
      out.push(p2);
    }
  }
  return out;
}

const FALLBACK_MUNI_POLYGONS: Record<MunicipalityName, [number, number][]> = (() => {
  const result = {} as Record<MunicipalityName, [number, number][]>;
  const cosLat = Math.cos((13.4 * Math.PI) / 180);
  const sides = 18;
  const maxRadiusDegLat = 0.086;

  for (const a of MARINDUQUE_MUNICIPALITY_COORDS) {
    let poly: [number, number][] = [];
    for (let i = 0; i < sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      poly.push([
        a.lng + (Math.cos(ang) * maxRadiusDegLat) / cosLat,
        a.lat + Math.sin(ang) * maxRadiusDegLat
      ]);
    }
    for (const b of MARINDUQUE_MUNICIPALITY_COORDS) {
      if (a.name === b.name) continue;
      const dx = (b.lng - a.lng) * cosLat;
      const dy = b.lat - a.lat;
      const mx = a.lng + (b.lng - a.lng) * 0.49;
      const my = a.lat + (b.lat - a.lat) * 0.49;
      const coeffX = dx * cosLat;
      const coeffY = dy;
      const rhs = coeffX * mx + coeffY * my;
      poly = clipPolyHalfPlane(poly, coeffX, coeffY, rhs);
    }
    result[a.name] = poly;
  }
  return result;
})();

const SEEDS = (() => {
  const rain: RainSeed[] = [];
  for (let i = 0; i < 96; i++) {
    rain.push({
      u: seededUnit(i + 17),
      v: seededUnit(i + 131),
      lenBase: 0.78 + seededUnit(i + 257) * 0.56,
      speedBase: 0.84 + seededUnit(i + 389) * 0.42,
      widthBase: 0.88 + seededUnit(i + 521) * 0.30,
      alphaBase: 0.68 + seededUnit(i + 647) * 0.32
    });
  }
  const ripples: RippleSeed[] = [];
  for (let i = 0; i < 16; i++) {
    ripples.push({
      u: 0.1 + seededUnit(i + 881) * 0.8,
      v: 0.1 + seededUnit(i + 947) * 0.8,
      period: 1.0 + seededUnit(i + 1019) * 0.9,
      phase: seededUnit(i + 1117)
    });
  }
  const clouds: CloudSeed[] = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      u: seededUnit(i + 1213),
      v: 0.12 + seededUnit(i + 1307) * 0.76,
      rxScale: 0.28 + seededUnit(i + 1423) * 0.22,
      ryRatio: 0.46 + seededUnit(i + 1511) * 0.13,
      speedScale: 0.74 + seededUnit(i + 1609) * 0.52,
      alphaScale: 0.76 + seededUnit(i + 1721) * 0.26
    });
  }
  const winds: WindSeed[] = [];
  for (let i = 0; i < 14; i++) {
    winds.push({
      u: seededUnit(i + 1831),
      v: seededUnit(i + 1933),
      len: 22 + seededUnit(i + 2027) * 24,
      speedScale: 0.78 + seededUnit(i + 2131) * 0.46,
      phase: seededUnit(i + 2243) * Math.PI * 2
    });
  }
  const stars: StarDot[] = [];
  for (let i = 0; i < 42; i++) {
    stars.push({
      xFrac: 0.04 + seededUnit(i + 2351) * 0.92,
      yFrac: 0.10 + seededUnit(i + 2459) * 0.42,
      r: 0.85 + seededUnit(i + 2557) * 1.15,
      phase: seededUnit(i + 2671) * Math.PI * 2
    });
  }
  const swells: SwellSeed[] = [];
  for (let i = 0; i < 60; i++) {
    swells.push({
      lat: 13.06 + seededUnit(i + 2801) * 0.64,
      lng: 121.62 + seededUnit(i + 2917) * 0.72,
      lenPx: 17 + seededUnit(i + 3037) * 21,
      phase: seededUnit(i + 3163) * Math.PI * 2,
      speedScale: 0.76 + seededUnit(i + 3299) * 0.48
    });
  }
  return { rain, ripples, clouds, winds, stars, swells };
})();

// ============================================================================
// INDIVIDUAL CLEAN LAYER RENDERERS (CALLED BY THE CENTRALIZED RAF LOOP)
// ============================================================================

/** Type I: Ocean Waves & Coastal Atmosphere (strictly clipped outside landmass). */
function renderOceanWaves(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  morning: MorningAtmosphereState | null,
  sunsetActive: boolean,
  diag: AnimTypeDiag
): void {
  const {
    ctx,
    width,
    height,
    tSec,
    cam,
    isInteracting,
    isNight,
    reducedMotion,
    batterySaver,
    isLowEnd,
    qualityScale,
    intensityScale,
    toScreen
  } = rc;
  if (cam.zoom > 17.5) {
    diag.blocker = `zoom_above_17.5 (${round3(cam.zoom)})`;
    return;
  }
  if (isInteracting && isLowEnd) {
    diag.blocker = "interacting_low_end";
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  const traceHole = (pts: [number, number][]) => {
    if (pts.length < 3) return;
    const [fx, fy] = toScreen(pts[0][0], pts[0][1]);
    ctx.moveTo(fx, fy);
    for (let i = 1; i < pts.length; i++) {
      const [px, py] = toScreen(pts[i][0], pts[i][1]);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  traceHole(MARINDUQUE_COASTLINE);
  traceHole(MANIWAYA_ISLAND);
  ctx.clip("evenodd");

  let waveDirDeg = 55;
  let waveIntensity = 0.2;
  let waveCadence = 0.14;
  let hasMarine = false;

  if (env) {
    const liveMarines = env.municipalityList.filter((m) => m.marine.hasReliableData);
    if (liveMarines.length > 0) {
      hasMarine = true;
      waveIntensity =
        liveMarines.reduce((sum, m) => sum + m.marine.waveIntensity, 0) / liveMarines.length;
      waveCadence =
        liveMarines.reduce((sum, m) => sum + m.marine.cadenceHz, 0) / liveMarines.length;
      const withDir = liveMarines.find((m) => typeof m.marine.waveDirectionDeg === "number");
      if (withDir && withDir.marine.waveDirectionDeg !== null) {
        waveDirDeg = withDir.marine.waveDirectionDeg;
      }
    } else {
      const windy = env.municipalityList.find((m) => typeof m.windSpeedKmh === "number");
      if (windy) {
        waveIntensity = windy.marine.waveIntensity;
        if (typeof windy.windDirectionDeg === "number") waveDirDeg = windy.windDirectionDeg;
      }
    }
  }

  const travelRad = (((waveDirDeg + 180 - cam.bearing) % 360) - 90) * (Math.PI / 180);
  const tx = Math.cos(travelRad);
  const ty = Math.sin(travelRad);
  const perpX = -ty;
  const perpY = tx;

  const waveRgb = isNight
    ? "186, 226, 255"
    : sunsetActive
      ? "254, 214, 172"
      : morning?.isActive
        ? "254, 238, 200"
        : "255, 255, 255";
  const troughRgb = isNight ? "10, 28, 56" : "14, 116, 144";
  const baseAlpha = Math.min(
    0.52,
    (hasMarine ? 0.26 + waveIntensity * 0.24 : isNight ? 0.26 : 0.32) * intensityScale
  );

  const swellCount = Math.max(
    24,
    Math.round(SEEDS.swells.length * Math.min(1, qualityScale + 0.24))
  );
  const zoomLenBoost = Math.max(0.86, Math.min(1.65, 0.92 + (cam.zoom - 10) * 0.16));
  ctx.lineCap = "round";

  let swellsDrawn = 0;
  for (let i = 0; i < swellCount; i++) {
    const sw = SEEDS.swells[i];
    const [bx, by] = toScreen(sw.lng, sw.lat);
    if (bx < -44 || bx > width + 44 || by < -44 || by > height + 44) continue;
    const drift = reducedMotion
      ? 0
      : Math.sin(tSec * (waveCadence * 4.4) * sw.speedScale + sw.phase) * 10.5;
    const pulse = reducedMotion
      ? 0.74
      : 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(tSec * (waveCadence * 4.8) + sw.phase * 1.7));
    const sx = bx + tx * drift;
    const sy = by + ty * drift;
    const halfLen = sw.lenPx * zoomLenBoost * (0.9 + waveIntensity * 0.38) * 0.5;
    const ctrlBow = 3.0 + waveIntensity * 3.0;
    const lx = sx - perpX * halfLen;
    const ly = sy - perpY * halfLen;
    const rx = sx + perpX * halfLen;
    const ry = sy + perpY * halfLen;

    // Subtle trailing water trough shadow
    ctx.strokeStyle = `rgba(${troughRgb}, ${(baseAlpha * pulse * 0.36).toFixed(3)})`;
    ctx.lineWidth = hasMarine ? 2.2 : 1.7;
    ctx.beginPath();
    ctx.moveTo(sx - tx * 2.6 - perpX * halfLen * 0.88, sy - ty * 2.6 - perpY * halfLen * 0.88);
    ctx.quadraticCurveTo(
      sx - tx * 2.6 + tx * ctrlBow * 0.85,
      sy - ty * 2.6 + ty * ctrlBow * 0.85,
      sx - tx * 2.6 + perpX * halfLen * 0.88,
      sy - ty * 2.6 + perpY * halfLen * 0.88
    );
    ctx.stroke();

    // Silky tapered seafoam crest arc (fades smoothly at both ends)
    const crestGrad = ctx.createLinearGradient(lx, ly, rx, ry);
    const crestPeak = Math.min(0.65, baseAlpha * pulse);
    crestGrad.addColorStop(0, `rgba(${waveRgb}, 0)`);
    crestGrad.addColorStop(0.28, `rgba(${waveRgb}, ${(crestPeak * 0.82).toFixed(3)})`);
    crestGrad.addColorStop(0.5, `rgba(${waveRgb}, ${crestPeak.toFixed(3)})`);
    crestGrad.addColorStop(0.72, `rgba(${waveRgb}, ${(crestPeak * 0.82).toFixed(3)})`);
    crestGrad.addColorStop(1, `rgba(${waveRgb}, 0)`);
    ctx.strokeStyle = crestGrad;
    ctx.lineWidth = hasMarine ? 1.8 : 1.4;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.quadraticCurveTo(sx + tx * ctrlBow, sy + ty * ctrlBow, rx, ry);
    ctx.stroke();
    swellsDrawn++;

    // Gentle sunlit/moonlit water specular glint on alternating crests
    if (!reducedMotion && !isLowEnd && i % 3 === 0 && pulse > 0.72) {
      const glintA = Math.min(0.52, (pulse - 0.66) * 1.45 * intensityScale);
      ctx.fillStyle = `rgba(${waveRgb}, ${glintA.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx + tx * ctrlBow * 0.52, sy + ty * ctrlBow * 0.52, 1.5, 0, Math.PI * 2);
      ctx.fill();
      swellsDrawn++;
    }
  }

  // Smooth rolling shoreline surf rings along MARINDUQUE_COASTLINE (visible at Portal & Map overview zooms)
  let surfRingsDrawn = 0;
  const subBlockers: string[] = [];
  if (cam.zoom >= 9.0 && cam.zoom <= 14.8 && !batterySaver) {
    for (let ringIdx = 0; ringIdx < 3; ringIdx++) {
      const surfPhase = reducedMotion
        ? 0.25 + ringIdx * 0.3
        : (tSec * (waveCadence * 1.75) + ringIdx * 0.333) % 1;
      const surfAlpha =
        (hasMarine ? 0.30 : 0.20) *
        Math.sin(surfPhase * Math.PI) *
        Math.min(1.18, intensityScale);
      if (surfAlpha <= 0.015) continue;
      ctx.strokeStyle = `rgba(${waveRgb}, ${surfAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.4 + surfPhase * 6.5;
      ctx.setLineDash([16, 9]);
      ctx.lineDashOffset = reducedMotion ? 0 : -tSec * 11 * (ringIdx % 2 === 0 ? 1 : -0.65);
      ctx.beginPath();
      for (let i = 0; i < MARINDUQUE_COASTLINE.length; i++) {
        const [cxp, cyp] = toScreen(MARINDUQUE_COASTLINE[i][0], MARINDUQUE_COASTLINE[i][1]);
        if (i === 0) ctx.moveTo(cxp, cyp);
        else ctx.lineTo(cxp, cyp);
      }
      ctx.closePath();
      ctx.stroke();
      surfRingsDrawn++;
    }
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  } else if (batterySaver) {
    subBlockers.push("surf_echo_skipped_battery_saver");
  } else {
    subBlockers.push(`surf_echo_zoom_out_of_range (${round3(cam.zoom)})`);
  }

  ctx.restore();

  diag.drawCount = swellsDrawn + surfRingsDrawn;
  diag.rendered = diag.drawCount > 0;
  diag.blocker = diag.rendered ? null : "all_swell_seeds_offscreen";
  if (subBlockers.length > 0) diag.subBlockers = subBlockers;
  diag.metrics = {
    source: hasMarine ? "modeled_marine" : "decorative_atmosphere",
    swellsDrawn,
    swellBudget: swellCount,
    surfRingsDrawn,
    waveIntensity: round3(waveIntensity),
    baseAlpha: round3(baseAlpha),
    waveDirDeg: Math.round(waveDirDeg)
  };
}

/** Type H: Night Sky, Crescent Moon, Tri-Tone Starfield, Celestial Band & Peaceful Shooting Star. */
function renderNightSky(
  rc: FrameRenderContext,
  smMoon: number,
  smStars: number,
  env: CoordinatedEnvironmentState | null,
  diag: AnimTypeDiag
): void {
  diag.metrics = {
    smMoon: round3(smMoon),
    smStars: round3(smStars),
    skyKind: env?.nightSky.skyKind ?? "none",
    effectiveIsNight: rc.isNight
  };
  if (smMoon <= 0.015 && smStars <= 0.015) {
    diag.blocker = !env
      ? "missing_environment_prop"
      : !env.effectiveIsNight
        ? `daytime_or_twilight (${env.diurnalStage})`
        : !env.nightSky.isActive
          ? `night_sky_inactive (${env.nightSky.skyKind})`
          : `alpha_below_threshold (moon=${round3(smMoon)}, stars=${round3(smStars)})`;
    return;
  }
  const { ctx, width, height, tSec, reducedMotion, qualityScale, intensityScale, isLowEnd, sprites } = rc;
  let moonDraws = 0;
  let starDraws = 0;

  // Delicate celestial night sky wash across upper sky
  if (smStars > 0.22) {
    const band = ctx.createLinearGradient(0, 0, width * 0.85, height * 0.48);
    const bandA = Math.min(0.11, smStars * 0.10 * intensityScale);
    band.addColorStop(0, "rgba(56, 102, 168, 0)");
    band.addColorStop(0.5, `rgba(96, 148, 218, ${bandA.toFixed(3)})`);
    band.addColorStop(1, "rgba(56, 102, 168, 0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, width, height * 0.52);
  }

  if (smMoon > 0.02) {
    const mx = width * 0.86;
    const my = Math.max(72, Math.min(138, height * 0.19));
    const mRad = Math.min(width, height) * 0.32;
    const breathe = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(tSec * 0.55);
    const haloSprite = sprites.moon_halo;
    if (haloSprite) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.46, smMoon * 0.48 * breathe * intensityScale);
      ctx.drawImage(haloSprite, mx - mRad, my - mRad, mRad * 2, mRad * 2);
      ctx.restore();
      moonDraws++;
    } else {
      const mg = ctx.createRadialGradient(mx, my, 4, mx, my, mRad);
      mg.addColorStop(0, `rgba(219, 238, 255, ${(Math.min(0.30, smMoon * 0.32) * breathe).toFixed(3)})`);
      mg.addColorStop(0.42, `rgba(148, 197, 252, ${(Math.min(0.14, smMoon * 0.14) * breathe).toFixed(3)})`);
      mg.addColorStop(1, "rgba(148, 197, 252, 0)");
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, width, height * 0.56);
      moonDraws++;
    }

    if (smMoon > 0.15) {
      const discA = Math.min(0.80, smMoon * 0.76 * breathe * Math.min(1.15, intensityScale));
      const moonR = Math.max(10, Math.min(15, Math.min(width, height) * 0.034));
      const dg = ctx.createRadialGradient(mx - moonR * 0.22, my - moonR * 0.22, 1, mx, my, moonR * 1.55);
      dg.addColorStop(0, `rgba(248, 252, 255, ${discA.toFixed(3)})`);
      dg.addColorStop(0.62, `rgba(210, 234, 255, ${(discA * 0.72).toFixed(3)})`);
      dg.addColorStop(1, "rgba(210, 234, 255, 0)");
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(mx, my, moonR * 1.55, 0, Math.PI * 2);
      ctx.fill();

      // Luminous crescent moon body with soft earthshine shadow limb
      ctx.fillStyle = `rgba(246, 250, 255, ${Math.min(0.90, discA * 1.15).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, moonR * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(14, 28, 52, ${(Math.min(0.56, discA * 0.68)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx + moonR * 0.34, my - moonR * 0.20, moonR * 0.65, 0, Math.PI * 2);
      ctx.fill();
      moonDraws += 2;
    }
  }

  if (smStars > 0.025) {
    const starCount = Math.max(20, Math.round(SEEDS.stars.length * Math.min(1.2, qualityScale + 0.24)));
    const starTones = ["240, 248, 255", "190, 224, 255", "254, 240, 210"];
    for (let i = 0; i < starCount; i++) {
      const st = SEEDS.stars[i % SEEDS.stars.length];
      const tw = reducedMotion
        ? 0.68
        : 0.22 + 0.78 * (0.5 + 0.5 * Math.sin(tSec * (1.15 + (i % 5) * 0.24) + st.phase));
      const a = Math.min(0.88, tw * smStars * Math.min(1.2, intensityScale));
      if (a <= 0.025) continue;
      const sx = st.xFrac * width;
      const sy = st.yFrac * height;
      const tone = starTones[i % starTones.length];
      ctx.fillStyle = `rgba(${tone}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
      ctx.fill();
      starDraws++;
      if (i % 4 === 0 && a > 0.36) {
        ctx.strokeStyle = `rgba(${tone}, ${(a * 0.56).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        const gl = st.r * (2.8 + tw * 1.6);
        ctx.beginPath();
        ctx.moveTo(sx - gl, sy);
        ctx.lineTo(sx + gl, sy);
        ctx.moveTo(sx, sy - gl);
        ctx.lineTo(sx, sy + gl);
        ctx.stroke();
        starDraws++;
      }
    }

    // Peaceful shooting star gliding softly across clear/partly-cloudy sky
    if (!reducedMotion && !isLowEnd && smStars > 0.42) {
      const cycleSec = 8.4;
      const slot = Math.floor(tSec / cycleSec);
      const localT = tSec - slot * cycleSec;
      const streakDur = 1.05;
      if (localT >= 0.35 && localT <= 0.35 + streakDur) {
        const p = (localT - 0.35) / streakDur;
        const fade = Math.sin(p * Math.PI);
        const startX = width * (0.20 + seededUnit(slot * 19) * 0.48);
        const startY = height * (0.08 + seededUnit(slot * 31) * 0.16);
        const travel = Math.min(width, height) * 0.24;
        const hx = startX + travel * p * 1.15;
        const hy = startY + travel * p * 0.52;
        const tailLen = 42;
        const tx = hx - tailLen * 0.9;
        const ty = hy - tailLen * 0.41;
        const sg = ctx.createLinearGradient(tx, ty, hx, hy);
        sg.addColorStop(0, "rgba(226, 242, 255, 0)");
        sg.addColorStop(0.65, `rgba(186, 230, 253, ${(fade * 0.42 * smStars).toFixed(3)})`);
        sg.addColorStop(1, `rgba(255, 252, 240, ${(fade * 0.82 * smStars).toFixed(3)})`);
        ctx.strokeStyle = sg;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        starDraws++;
      }
    }
  }

  diag.drawCount = moonDraws + starDraws;
  diag.rendered = diag.drawCount > 0;
  diag.blocker = diag.rendered ? null : "twinkle_and_moon_below_draw_cutoff";
  diag.metrics = { ...diag.metrics, moonDraws, starDraws };
}

/** Type A: Sunrise & Morning Atmosphere (eastern horizon, breathing rays + luminous dawn motes). */
function renderSunriseAtmosphere(
  rc: FrameRenderContext,
  morning: MorningAtmosphereState | null,
  smSunrise: number,
  diag: AnimTypeDiag
): void {
  diag.metrics = {
    stage: morning?.stage ?? "none",
    morningActive: Boolean(morning?.isActive),
    smSunrise: round3(smSunrise)
  };
  if (!morning?.isActive) {
    diag.blocker = morning ? `morning_inactive (stage=${morning.stage})` : "missing_morning_state";
    return;
  }
  if (smSunrise <= 0.015) {
    diag.blocker = `alpha_below_threshold (${round3(smSunrise)})`;
    return;
  }
  const { ctx, width, height, tSec, cam, reducedMotion, isLowEnd, isInteracting, intensityScale } = rc;
  const eastRad = (-cam.bearing * Math.PI) / 180;
  const elev = morning.sunElevationProgress;
  const sx = width * (0.5 + Math.cos(eastRad) * (0.42 - elev * 0.08));
  const sy = Math.max(78, height * (0.35 + Math.sin(eastRad) * 0.14 - elev * 0.14));
  const rad = Math.min(width, height) * 0.56;
  const peak = Math.min(0.38, smSunrise * 0.38 * intensityScale);

  // Soft 4-stop dawn warmth wash
  const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, rad);
  g.addColorStop(0, `rgba(255, 242, 192, ${peak.toFixed(3)})`);
  g.addColorStop(0.28, `rgba(254, 206, 138, ${(peak * 0.72).toFixed(3)})`);
  g.addColorStop(0.62, `rgba(251, 162, 130, ${(peak * 0.32).toFixed(3)})`);
  g.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height * 0.86);

  // Warm breathing solar core disc
  const pulse = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(tSec * 0.9);
  const coreG = ctx.createRadialGradient(sx, sy, 1, sx, sy, 24 * pulse);
  coreG.addColorStop(0, `rgba(255, 250, 224, ${Math.min(0.60, peak * 1.5).toFixed(3)})`);
  coreG.addColorStop(0.55, `rgba(254, 226, 152, ${(peak * 0.65).toFixed(3)})`);
  coreG.addColorStop(1, "rgba(255, 232, 168, 0)");
  ctx.fillStyle = coreG;
  ctx.beginPath();
  ctx.arc(sx, sy, 24 * pulse, 0, Math.PI * 2);
  ctx.fill();

  let raysDrawn = 0;
  const subBlockers: string[] = [];
  if (morning.stage !== "pre_sunrise" && !isLowEnd && !isInteracting) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(eastRad + Math.PI + (reducedMotion ? -0.18 : Math.sin(tSec * 0.22) * 0.08));
    const baseRayAlpha = Math.min(0.15, smSunrise * 0.14 * intensityScale);
    const rayLen = rad * 1.02;
    for (let i = 0; i < 6; i++) {
      const rayPulse = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(tSec * 0.8 + i * 1.3);
      const ra = baseRayAlpha * rayPulse;
      const rg = ctx.createLinearGradient(0, 0, rayLen, 0);
      rg.addColorStop(0, `rgba(255, 236, 174, ${ra.toFixed(3)})`);
      rg.addColorStop(0.55, `rgba(254, 215, 140, ${(ra * 0.42).toFixed(3)})`);
      rg.addColorStop(1, "rgba(254, 215, 140, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rayLen, -0.058, 0.058);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(Math.PI / 8.2);
      raysDrawn++;
    }
    ctx.restore();

    // Floating sunlit morning dust motes with gentle halos
    if (!reducedMotion) {
      for (let m = 0; m < 14; m++) {
        const mxp = sx - rad * 0.72 * seededUnit(m * 17 + 3) + Math.sin(tSec * 0.5 + m * 1.1) * 16;
        const myp = wrapUnit(seededUnit(m * 29 + 7) - tSec * 0.026) * height * 0.76;
        const ma = Math.min(0.50, smSunrise * 0.42 * (0.45 + 0.55 * Math.sin(tSec * 1.35 + m * 2.1)) * intensityScale);
        if (mxp < 0 || mxp > width || ma <= 0.03) continue;
        ctx.fillStyle = `rgba(255, 246, 204, ${(ma * 0.34).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mxp, myp, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 250, 224, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mxp, myp, 1.35, 0, Math.PI * 2);
        ctx.fill();
        raysDrawn++;
      }
    }
  } else if (morning.stage === "pre_sunrise") {
    subBlockers.push("rays_disabled_in_pre_sunrise");
  } else if (isLowEnd) {
    subBlockers.push("rays_skipped_low_end");
  } else if (isInteracting) {
    subBlockers.push("rays_skipped_interacting");
  }

  diag.rendered = true;
  diag.drawCount = 2 + raysDrawn;
  diag.blocker = null;
  if (subBlockers.length > 0) diag.subBlockers = subBlockers;
  diag.metrics = { ...diag.metrics, peak: round3(peak), raysDrawn };
}

/** Type G: Sunset & Golden Hour (western horizon, rich twilight wash, water shimmer & crepuscular rays). */
function renderSunsetAtmosphere(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  morningActive: boolean,
  smSunset: number,
  diag: AnimTypeDiag
): void {
  const sunset = env?.sunset;
  diag.metrics = {
    stage: sunset?.stage ?? "none",
    sunsetActive: Boolean(sunset?.isActive),
    smSunset: round3(smSunset)
  };
  if (!sunset?.isActive) {
    diag.blocker = env ? `sunset_inactive (diurnal=${env.diurnalStage})` : "missing_environment_prop";
    return;
  }
  if (morningActive) {
    diag.blocker = "suppressed_by_active_sunrise";
    return;
  }
  if (smSunset <= 0.015) {
    diag.blocker = `alpha_below_threshold (${round3(smSunset)})`;
    return;
  }
  const { ctx, width, height, tSec, cam, reducedMotion, isLowEnd, isInteracting, intensityScale } = rc;
  const westRad = ((180 - cam.bearing) * Math.PI) / 180;
  const desc = sunset.stage === "golden_hour" ? 0.25 : sunset.stage === "sunset" ? 0.48 : 0.62;
  const sx = width * (0.5 + Math.cos(westRad) * 0.42);
  const sy = Math.max(82, height * (0.24 + desc * 0.2 + Math.sin(westRad) * 0.1));
  const rad = Math.min(width, height) * 0.56;
  const peak = Math.min(0.40, smSunset * 0.40 * intensityScale);

  // Serene twilight overhead wash
  const skyWash = ctx.createLinearGradient(0, 0, 0, height * 0.68);
  skyWash.addColorStop(0, `rgba(104, 62, 134, ${Math.min(0.18, smSunset * 0.16 * intensityScale).toFixed(3)})`);
  skyWash.addColorStop(1, "rgba(104, 62, 134, 0)");
  ctx.fillStyle = skyWash;
  ctx.fillRect(0, 0, width, height * 0.68);

  const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, rad);
  g.addColorStop(0, `rgba(255, 208, 124, ${peak.toFixed(3)})`);
  g.addColorStop(0.32, `rgba(244, 134, 86, ${(peak * 0.66).toFixed(3)})`);
  g.addColorStop(0.66, `rgba(190, 84, 120, ${(peak * 0.32).toFixed(3)})`);
  g.addColorStop(1, "rgba(154, 68, 108, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height * 0.88);

  // Warm sinking sun corona
  const orbPulse = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(tSec * 0.8);
  const orbG = ctx.createRadialGradient(sx, sy, 1, sx, sy, 22 * orbPulse);
  orbG.addColorStop(0, `rgba(255, 232, 168, ${Math.min(0.58, peak * 1.45).toFixed(3)})`);
  orbG.addColorStop(1, "rgba(253, 178, 92, 0)");
  ctx.fillStyle = orbG;
  ctx.beginPath();
  ctx.arc(sx, sy, 22 * orbPulse, 0, Math.PI * 2);
  ctx.fill();

  let raysDrawn = 0;
  const subBlockers: string[] = [];
  if (sunset.stage !== "dusk" && !isLowEnd && !isInteracting) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(westRad + Math.PI + (reducedMotion ? 0.08 : Math.sin(tSec * 0.18) * 0.07));
    const baseRayAlpha = Math.min(0.14, smSunset * 0.13 * intensityScale);
    const rayLen = rad * 1.0;
    for (let i = 0; i < 6; i++) {
      const rayPulse = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(tSec * 0.75 + i * 1.4);
      const ra = baseRayAlpha * rayPulse;
      const rg = ctx.createLinearGradient(0, 0, rayLen, 0);
      rg.addColorStop(0, `rgba(254, 206, 132, ${ra.toFixed(3)})`);
      rg.addColorStop(0.55, `rgba(244, 146, 104, ${(ra * 0.40).toFixed(3)})`);
      rg.addColorStop(1, "rgba(244, 146, 104, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rayLen, -0.056, 0.056);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(Math.PI / 8.5);
      raysDrawn++;
    }
    ctx.restore();

    // Subtle golden sea-surface reflection ribbons west of the island
    if (!reducedMotion) {
      for (let r = 0; r < 6; r++) {
        const rx = sx + 14 + r * 14 + Math.sin(tSec * 1.4 + r * 1.8) * 6;
        const ry = sy + 26 + r * 16;
        if (rx > width * 0.42 || ry > height * 0.84) continue;
        const shimA = Math.min(0.32, peak * (0.4 + 0.45 * Math.sin(tSec * 2.1 + r * 1.3)));
        ctx.strokeStyle = `rgba(254, 214, 146, ${shimA.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(rx - 9, ry);
        ctx.lineTo(rx + 9, ry);
        ctx.stroke();
        raysDrawn++;
      }
    }
  } else if (sunset.stage === "dusk") {
    subBlockers.push("rays_disabled_in_dusk");
  } else if (isLowEnd) {
    subBlockers.push("rays_skipped_low_end");
  } else if (isInteracting) {
    subBlockers.push("rays_skipped_interacting");
  }

  diag.rendered = true;
  diag.drawCount = 3 + raysDrawn;
  diag.blocker = null;
  if (subBlockers.length > 0) diag.subBlockers = subBlockers;
  diag.metrics = { ...diag.metrics, peak: round3(peak), raysDrawn };
}

/** Type B (Global beams): Sunny Daytime Solar Rays (feathered gradient rays + warm sunlit motes). */
function renderSunnyBeams(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  morningActive: boolean,
  diag: AnimTypeDiag
): void {
  if (!env) {
    diag.blocker = "missing_environment_prop";
    return;
  }
  if (env.effectiveIsNight) {
    diag.blocker = `night_time (${env.diurnalStage})`;
    return;
  }
  if (morningActive) {
    diag.blocker = "suppressed_by_active_sunrise";
    return;
  }
  if (env.sunset.isActive) {
    diag.blocker = "suppressed_by_active_sunset";
    return;
  }
  if (env.sunnyMunicipalities.length === 0) {
    diag.blocker = "no_sunny_municipalities";
    return;
  }
  const { ctx, width, height, tSec, reducedMotion, isLowEnd, isInteracting, intensityScale, sprites } = rc;
  const avgSun =
    env.sunnyMunicipalities.reduce(
      (acc, nm) => acc + (env.municipalities[nm]?.sunStrength ?? 0),
      0
    ) / Math.max(1, env.sunnyMunicipalities.length);
  const sunFrac = env.sunnyMunicipalities.length / 6;
  const beamAlpha = Math.min(0.30, avgSun * (0.15 + sunFrac * 0.13) * intensityScale);
  if (beamAlpha <= 0.015) {
    diag.blocker = `beam_alpha_below_threshold (${round3(beamAlpha)})`;
    return;
  }

  const sx = width * 0.87;
  const sy = Math.max(76, Math.min(130, height * 0.17));
  const rad = Math.min(width, height) * 0.46;
  const sunSprite = sprites.sun_halo;
  const pulse = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(tSec * 0.8);
  if (sunSprite) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.46, beamAlpha * 1.6 * pulse);
    ctx.drawImage(sunSprite, sx - rad, sy - rad, rad * 2, rad * 2);
    ctx.restore();
  } else {
    const g = ctx.createRadialGradient(sx, sy, 5, sx, sy, rad);
    g.addColorStop(0, `rgba(255, 236, 156, ${beamAlpha.toFixed(3)})`);
    g.addColorStop(0.45, `rgba(255, 214, 108, ${(beamAlpha * 0.46).toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 214, 108, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height * 0.64);
  }

  let raysDrawn = 0;
  if (!isLowEnd && !isInteracting) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(reducedMotion ? 0.22 : tSec * 0.055);
    const rayLen = rad * 1.02;
    for (let i = 0; i < 7; i++) {
      const rp = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(tSec * 0.9 + i * 1.1);
      const ra = beamAlpha * 0.58 * rp;
      const rg = ctx.createLinearGradient(0, 0, rayLen, 0);
      rg.addColorStop(0, `rgba(255, 242, 184, ${ra.toFixed(3)})`);
      rg.addColorStop(0.55, `rgba(255, 224, 134, ${(ra * 0.42).toFixed(3)})`);
      rg.addColorStop(1, "rgba(255, 224, 134, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rayLen, -0.055, 0.055);
      ctx.closePath();
      ctx.fill();
      ctx.rotate((Math.PI * 2) / 7);
      raysDrawn++;
    }
    ctx.restore();
  } else {
    diag.subBlockers = diag.subBlockers ?? [];
    pushUnique(diag.subBlockers, isLowEnd ? "solar_rays_skipped_low_end" : "solar_rays_skipped_interacting");
  }

  diag.rendered = true;
  diag.drawCount += 1 + raysDrawn;
  diag.blocker = null;
  diag.metrics = {
    ...(diag.metrics ?? {}),
    beamAlpha: round3(beamAlpha),
    beamRaysDrawn: raysDrawn,
    sunnyTownCount: env.sunnyMunicipalities.length
  };
}

/** Type L: Smart Night Lights warm streetlamp halos, wet-road golden reflections & port beacons. */
function renderSmartNightLightGlints(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  nodes: AmbientLightNode[],
  nightLightsEnabled: boolean,
  diag: AnimTypeDiag
): void {
  diag.metrics = {
    nightLightsEnabled,
    nightFactor: env ? round3(env.effectiveNightFactor) : 0,
    totalNodes: nodes.length,
    zoom: round3(rc.cam.zoom)
  };
  if (!nightLightsEnabled) {
    diag.blocker = "night_lights_disabled_by_pref";
    return;
  }
  if (!env) {
    diag.blocker = "missing_environment_prop";
    return;
  }
  if (env.effectiveNightFactor < 0.04) {
    diag.blocker = `night_factor_below_0.04 (${round3(env.effectiveNightFactor)})`;
    return;
  }
  if (nodes.length === 0) {
    diag.blocker = "no_light_nodes_loaded";
    return;
  }
  const glint = rc.sprites.lamp_glint;
  if (!glint) {
    diag.blocker = "missing_lamp_glint_sprite";
    return;
  }

  const { ctx, width, height, tSec, reducedMotion, cam, toScreen, isInteracting, isLowEnd, intensityScale } = rc;
  const maxNodes = isLowEnd || isInteracting ? 12 : cam.zoom >= 13 ? 38 : cam.zoom >= 11.5 ? 26 : 20;
  const nf = Math.min(1, Math.max(0.18, env.effectiveNightFactor));
  let drawn = 0;
  let skippedZoom = 0;
  let skippedCategory = 0;
  let skippedOffscreen = 0;
  let skippedAlpha = 0;

  for (let i = 0; i < nodes.length && drawn < maxNodes; i++) {
    const n = nodes[i];
    const isVerified = n.classification === "verified";
    const isPort = n.category === "coastal_port";
    const isMajorHub = n.category === "urban_center" || isPort;
    if (!isVerified && !isMajorHub) {
      skippedCategory++;
      continue;
    }
    if (!isMajorHub && cam.zoom < Math.min(n.minZoom, 10.6)) {
      skippedZoom++;
      continue;
    }
    const [sx, sy] = toScreen(n.lng, n.lat);
    if (sx < -24 || sx > width + 24 || sy < -24 || sy > height + 24) {
      skippedOffscreen++;
      continue;
    }
    const isWet = env.rainyMunicipalities.includes(n.municipality);
    const pulse = reducedMotion
      ? 0.78
      : 0.56 + 0.44 * (0.5 + 0.5 * Math.sin(tSec * (isPort ? 2.1 : 1.55) + i * 1.97));
    const baseR = isVerified ? 14 : 21;
    const r = baseR * (isWet ? 1.32 : 1.0);
    const alpha = Math.min(0.42, (isWet ? 0.32 : 0.22) * nf * pulse * intensityScale);
    if (alpha <= 0.012) {
      skippedAlpha++;
      continue;
    }

    ctx.globalAlpha = alpha;
    ctx.drawImage(glint, sx - r, sy - r, r * 2, r * 2);

    // Warm filament core dot
    ctx.globalAlpha = Math.min(0.80, alpha * 1.95);
    ctx.fillStyle = isPort ? "rgb(224, 244, 255)" : "rgb(255, 240, 186)";
    ctx.beginPath();
    ctx.arc(sx, sy, isVerified ? 1.9 : 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Gentle expanding coastal port beacon ring
    if (isPort && !reducedMotion && !isLowEnd) {
      const ringPhase = wrapUnit(tSec * 0.45 + i * 0.25);
      ctx.globalAlpha = Math.min(0.32, (1 - ringPhase) * 0.35 * nf * intensityScale);
      ctx.strokeStyle = "rgb(186, 230, 253)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, 4 + ringPhase * 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Wet-road golden reflection puddle oval beneath streetlamp during rain/wet nights
    if (isWet && !isLowEnd) {
      const shimmer = reducedMotion ? 1 : 0.76 + 0.24 * Math.sin(tSec * 2.8 + i * 1.3);
      ctx.globalAlpha = Math.min(0.30, alpha * 0.76 * shimmer);
      ctx.fillStyle = "rgb(253, 212, 122)";
      ctx.beginPath();
      ctx.ellipse(sx, sy + 5.4, r * 0.48, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    pushUnique(diag.municipalities, n.municipality);
    drawn++;
  }
  ctx.globalAlpha = 1;

  diag.drawCount = drawn;
  diag.rendered = drawn > 0;
  diag.blocker =
    drawn > 0
      ? null
      : `no_eligible_nodes_drawn (zoom=${skippedZoom}, cat=${skippedCategory}, offscreen=${skippedOffscreen}, alpha=${skippedAlpha})`;
  diag.metrics = {
    ...diag.metrics,
    drawn,
    maxNodes,
    skippedZoom,
    skippedCategory,
    skippedOffscreen,
    skippedAlpha
  };
}

/**
 * Renders localized per-municipality effects (Types B, C, D, E, F, J, K) strictly clipped
 * inside each town's polygon with automatic coexistence damping so simultaneous layers stay clean.
 */
function renderLocalizedTownEffects(
  rc: FrameRenderContext,
  m: MunicipalityEnvironmentalState,
  sm: SmoothedTownState,
  geom: ProjectedTownBounds,
  env: CoordinatedEnvironmentState | null,
  morning: MorningAtmosphereState | null,
  shadowDirX: number,
  shadowDirY: number,
  typeDiags: Record<AnimDiagKey, AnimTypeDiag>
): void {
  const {
    ctx,
    nowMs,
    dtSec,
    tSec,
    cam,
    isInteracting,
    isNight,
    reducedMotion,
    batterySaver,
    isLowEnd,
    isMobile,
    qualityScale,
    intensityScale,
    showWindFlow,
    toScreen,
    sprites
  } = rc;
  const { boxX, boxY, boxW, boxH } = geom;

  const windDir = m.windDirectionDeg ?? 65;
  const windSpd = m.windSpeedKmh ?? 10;
  const blowRad = (((windDir + 180 - cam.bearing) % 360) - 90) * (Math.PI / 180);
  const wUx = Math.cos(blowRad);
  const wUy = Math.sin(blowRad);

  // Coexistence harmony: softly trim overlapping cloud/wind opacity during active rain/storm
  const activeRainOrStorm = sm.rain > 0.08 || sm.storm > 0.08;
  const cloudHarmony = activeRainOrStorm ? 0.74 : 1.0;
  const windHarmony = activeRainOrStorm && !showWindFlow ? 0.65 : 1.0;

  ctx.save();
  ctx.beginPath();
  for (const pts of geom.rings) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
  }
  ctx.clip();

  // B (localized). Warm sunlit wash + gentle feathered thermal shimmer ribbons & rising warm motes
  if (sm.sun > 0.04 && !isNight && !morning?.isActive && !env?.sunset.isActive) {
    ctx.fillStyle = `rgba(254, 238, 168, ${Math.min(0.11, sm.sun * 0.075 * intensityScale).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    typeDiags.B_sunny.rendered = true;
    typeDiags.B_sunny.drawCount += 1;
    typeDiags.B_sunny.blocker = null;
    pushUnique(typeDiags.B_sunny.municipalities, m.municipality);
  }
  if (sm.heat > 0.04) {
    if (!reducedMotion && !isLowEnd && !isInteracting && !batterySaver) {
      const hazeCount = Math.min(7, Math.max(3, Math.round((boxH / 42) * qualityScale)));
      const hazeA = Math.min(0.28, sm.heat * 0.24 * intensityScale);
      const grad = ctx.createLinearGradient(boxX, 0, boxX + boxW, 0);
      grad.addColorStop(0, "rgba(255, 240, 186, 0)");
      grad.addColorStop(0.22, `rgba(255, 236, 174, ${hazeA.toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(254, 215, 136, ${(hazeA * 1.15).toFixed(3)})`);
      grad.addColorStop(0.78, `rgba(255, 236, 174, ${hazeA.toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 240, 186, 0)");
      ctx.strokeStyle = grad;
      ctx.lineCap = "round";
      ctx.lineWidth = 2.0;
      for (let i = 0; i < hazeCount; i++) {
        const lift = wrapUnit(tSec * 0.06 + i * 0.19);
        const hy = boxY + (0.14 + lift * 0.72) * boxH;
        const fadeEnv = Math.sin(lift * Math.PI);
        ctx.globalAlpha = fadeEnv;
        ctx.beginPath();
        const segs = 10;
        for (let s = 0; s <= segs; s++) {
          const hx = boxX + (s / segs) * boxW;
          const dy = Math.sin(tSec * 3.0 + s * 1.15 + i * 1.8) * 2.2;
          if (s === 0) ctx.moveTo(hx, hy + dy);
          else ctx.lineTo(hx, hy + dy);
        }
        ctx.stroke();
        typeDiags.B_sunny.drawCount += 1;
      }
      ctx.globalAlpha = 1;
      // Subtle rising warm air glints
      for (let k = 0; k < 4; k++) {
        const kx = boxX + (0.18 + seededUnit(k * 23 + m.lat) * 0.64) * boxW;
        const kyFrac = wrapUnit(seededUnit(k * 41) - tSec * 0.08);
        const ky = boxY + kyFrac * boxH;
        ctx.fillStyle = `rgba(255, 245, 204, ${(Math.sin(kyFrac * Math.PI) * hazeA * 1.3).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(kx, ky, 1.5, 0, Math.PI * 2);
        ctx.fill();
        typeDiags.B_sunny.drawCount += 1;
      }
      typeDiags.B_sunny.rendered = true;
      typeDiags.B_sunny.blocker = null;
      pushUnique(typeDiags.B_sunny.municipalities, m.municipality);
    } else {
      typeDiags.B_sunny.subBlockers = typeDiags.B_sunny.subBlockers ?? [];
      pushUnique(
        typeDiags.B_sunny.subBlockers,
        reducedMotion
          ? "heat_haze_skipped_reduced_motion"
          : isLowEnd
            ? "heat_haze_skipped_low_end"
            : isInteracting
              ? "heat_haze_skipped_interacting"
              : "heat_haze_skipped_battery_saver"
      );
    }
  }

  // C/D atmospheric veil (soft cool overcast tone inside raining/storm towns)
  if (sm.storm > 0.02) {
    ctx.fillStyle = `rgba(15, 23, 42, ${Math.min(0.24, sm.storm * 0.20 * intensityScale).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    typeDiags.D_thunderstorm.rendered = true;
    typeDiags.D_thunderstorm.drawCount += 1;
    typeDiags.D_thunderstorm.blocker = null;
    pushUnique(typeDiags.D_thunderstorm.municipalities, m.municipality);
  } else if (sm.rain > 0.02) {
    const dampA = Math.min(0.14, sm.rain * (isNight ? 0.11 : 0.12) * intensityScale);
    ctx.fillStyle = `rgba(28, 52, 84, ${dampA.toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    typeDiags.C_rainfall.rendered = true;
    typeDiags.C_rainfall.drawCount += 1;
    typeDiags.C_rainfall.blocker = null;
    pushUnique(typeDiags.C_rainfall.municipalities, m.municipality);
  }

  // E. Multi-Layer Moving Clouds + Soft Ground Shadows
  if (sm.cloud > 0.03) {
    const cloudTone: SpriteTone =
      sm.storm > 0.25 || m.rainTier === "heavy"
        ? "cloud_storm"
        : morning?.isActive && morning.cloudIlluminationStrength > 0.08
          ? "cloud_morning"
          : env?.sunset.isActive && env.sunset.cloudRimStrength > 0.08
            ? "cloud_sunset"
            : isNight
              ? "cloud_night"
              : "cloud_day";
    const cloudSprite = sprites[cloudTone];
    const shadowSprite = m.cloudShadowStrength > 0.03 ? sprites.cloud_shadow : undefined;
    const cCount = Math.max(
      3,
      Math.min(SEEDS.clouds.length, Math.round((3 + sm.cloud * 3.0) * (isLowEnd ? 0.65 : 1)))
    );
    const driftSpeed = 0.024 + Math.min(windSpd, 48) * 0.0012;
    let townCloudDraws = 0;

    for (let i = 0; i < cCount; i++) {
      const cs = SEEDS.clouds[i];
      const u = wrapUnit(cs.u + wUx * tSec * driftSpeed * cs.speedScale);
      const v = wrapUnit(cs.v + wUy * tSec * driftSpeed * cs.speedScale * 0.65);
      const cxp = boxX + (u * 1.24 - 0.12) * boxW;
      const cyp = boxY + (v * 1.16 - 0.08) * boxH;
      const rx = Math.max(36, Math.min(148, boxW * cs.rxScale));
      const ry = rx * cs.ryRatio;

      if (shadowSprite && !isInteracting && !isLowEnd) {
        ctx.globalAlpha = Math.min(0.20, m.cloudShadowStrength * cs.alphaScale * 0.28 * intensityScale);
        ctx.drawImage(
          shadowSprite,
          cxp - rx * 0.92 + shadowDirX,
          cyp - ry * 0.86 + shadowDirY,
          rx * 1.84,
          ry * 1.72
        );
        townCloudDraws++;
      }
      if (cloudSprite) {
        const toneScale =
          cloudTone === "cloud_storm" ? 0.34 : cloudTone === "cloud_night" ? 0.24 : 0.30;
        const cAlpha = Math.min(0.36, sm.cloud * cs.alphaScale * toneScale * cloudHarmony * intensityScale);
        ctx.globalAlpha = cAlpha;
        ctx.drawImage(cloudSprite, cxp - rx, cyp - ry, rx * 2, ry * 2);
        // Secondary sunlit/high cumulus turret offset for parallax depth
        ctx.globalAlpha = cAlpha * 0.68;
        ctx.drawImage(cloudSprite, cxp - rx * 0.44, cyp - ry * 0.92, rx * 1.32, ry * 1.36);
        townCloudDraws += 2;
      }
    }
    ctx.globalAlpha = 1;
    if (townCloudDraws > 0) {
      typeDiags.E_clouds.rendered = true;
      typeDiags.E_clouds.drawCount += townCloudDraws;
      typeDiags.E_clouds.blocker = null;
      pushUnique(typeDiags.E_clouds.municipalities, m.municipality);
      typeDiags.E_clouds.metrics = {
        ...(typeDiags.E_clouds.metrics ?? {}),
        lastTone: cloudTone,
        harmony: cloudHarmony
      };
    } else if (!cloudSprite) {
      typeDiags.E_clouds.subBlockers = typeDiags.E_clouds.subBlockers ?? [];
      pushUnique(typeDiags.E_clouds.subBlockers, `missing_sprite_${cloudTone}`);
    }
  }

  // F. Localized Fog & Mist (breathing dual-current highland & valley mist banks)
  if (sm.fog > 0.025) {
    ctx.fillStyle = `rgba(226, 232, 240, ${Math.min(0.24, sm.fog * 0.21 * intensityScale).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    let townFogDraws = 1;
    const mistSprite = sprites.mist;
    if (mistSprite) {
      const mCount = isLowEnd ? 3 : 5;
      for (let i = 0; i < mCount; i++) {
        const dir = i % 2 === 0 ? 1 : -0.68;
        const u = wrapUnit(0.21 * i + tSec * 0.017 * dir);
        const mxp = boxX + (u * 1.24 - 0.12) * boxW;
        const myp =
          boxY + ((i + 0.5) / mCount) * boxH + (reducedMotion ? 0 : Math.sin(tSec * 0.6 + i * 1.4) * 4);
        const rx = Math.max(52, boxW * 0.50);
        const ry = Math.max(20, rx * 0.30);
        const swell = reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(tSec * 0.85 + i * 2.1);
        ctx.globalAlpha = Math.min(0.42, sm.fog * 0.40 * swell * intensityScale);
        ctx.drawImage(mistSprite, mxp - rx, myp - ry, rx * 2, ry * 2);
        townFogDraws++;
      }
      ctx.globalAlpha = 1;
    } else {
      typeDiags.F_fog.subBlockers = typeDiags.F_fog.subBlockers ?? [];
      pushUnique(typeDiags.F_fog.subBlockers, "missing_sprite_mist");
    }
    typeDiags.F_fog.rendered = true;
    typeDiags.F_fog.drawCount += townFogDraws;
    typeDiags.F_fog.blocker = null;
    pushUnique(typeDiags.F_fog.municipalities, m.municipality);
  }

  // J. Localized Wind Flow Ribbons (tapered aerodynamic S-curves + breeze motes)
  if (sm.wind > 0.03) {
    const wCount = Math.max(5, Math.round((5 + sm.wind * 8) * Math.max(0.65, qualityScale)));
    const areaScale = Math.min(1.2, Math.max(0.6, Math.hypot(boxW, boxH) / 225));
    const finalWCount = Math.max(4, Math.round(wCount * areaScale));
    const pxSpeed = Math.max(26, windSpd * 2.9);
    const windRgb = isNight ? "186, 230, 253" : "14, 116, 168";
    ctx.lineCap = "round";
    let townWindDraws = 0;

    for (let i = 0; i < finalWCount; i++) {
      const ws = SEEDS.winds[i % SEEDS.winds.length];
      const u = wrapUnit(ws.u + (wUx * pxSpeed * ws.speedScale * tSec) / Math.max(90, boxW));
      const v = wrapUnit(ws.v + (wUy * pxSpeed * ws.speedScale * tSec) / Math.max(90, boxH));
      const sx = boxX + u * boxW;
      const sy = boxY + v * boxH;
      const len = ws.len * (0.95 + sm.wind * 0.62);
      const ex = sx + wUx * len;
      const ey = sy + wUy * len;
      const perpX = -wUy;
      const perpY = wUx;
      const waveAmp = reducedMotion ? 3.2 : 4.8 * Math.sin(tSec * 2.5 + ws.phase);
      const c1x = sx + wUx * len * 0.34 + perpX * waveAmp;
      const c1y = sy + wUy * len * 0.34 + perpY * waveAmp;
      const c2x = sx + wUx * len * 0.68 - perpX * waveAmp * 0.72;
      const c2y = sy + wUy * len * 0.68 - perpY * waveAmp * 0.72;
      const pulse = reducedMotion
        ? 0.74
        : 0.34 + 0.66 * (0.5 + 0.5 * Math.sin(tSec * 2.2 + ws.phase));
      const alpha = Math.min(
        showWindFlow ? 0.54 : 0.36,
        Math.max(0.20, sm.wind) * pulse * (showWindFlow ? 0.56 : 0.42) * windHarmony * intensityScale
      );
      if (alpha <= 0.02) continue;

      const wg = ctx.createLinearGradient(sx, sy, ex, ey);
      wg.addColorStop(0, `rgba(${windRgb}, 0)`);
      wg.addColorStop(0.45, `rgba(${windRgb}, ${(alpha * 0.80).toFixed(3)})`);
      wg.addColorStop(1, `rgba(${windRgb}, ${alpha.toFixed(3)})`);
      ctx.strokeStyle = wg;
      ctx.lineWidth = showWindFlow ? 1.65 : 1.25;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey);
      ctx.stroke();
      townWindDraws++;

      // Flowing breeze pollen/leaf mote riding smoothly along the exact cubic Bezier curve
      if (!reducedMotion && !isLowEnd) {
        const bt = wrapUnit(tSec * 0.52 * ws.speedScale + ws.phase);
        const omt = 1 - bt;
        const bx =
          omt * omt * omt * sx +
          3 * omt * omt * bt * c1x +
          3 * omt * bt * bt * c2x +
          bt * bt * bt * ex;
        const by =
          omt * omt * omt * sy +
          3 * omt * omt * bt * c1y +
          3 * omt * bt * bt * c2y +
          bt * bt * bt * ey;
        ctx.fillStyle = `rgba(${windRgb}, ${(Math.sin(bt * Math.PI) * alpha * 1.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(bx, by, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }

      if ((showWindFlow || windSpd >= 12) && !isInteracting && i % 2 === 0) {
        const head = 4.4;
        ctx.strokeStyle = `rgba(${windRgb}, ${(alpha * 0.92).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - head * Math.cos(blowRad - 0.55), ey - head * Math.sin(blowRad - 0.55));
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - head * Math.cos(blowRad + 0.55), ey - head * Math.sin(blowRad + 0.55));
        ctx.stroke();
        townWindDraws++;
      }
    }
    if (townWindDraws > 0) {
      typeDiags.J_wind.rendered = true;
      typeDiags.J_wind.drawCount += townWindDraws;
      typeDiags.J_wind.blocker = null;
      pushUnique(typeDiags.J_wind.municipalities, m.municipality);
      typeDiags.J_wind.metrics = {
        ...(typeDiags.J_wind.metrics ?? {}),
        showWindFlow,
        harmony: windHarmony,
        maxWindKmh: Math.max(
          Number(typeDiags.J_wind.metrics?.maxWindKmh ?? 0),
          Math.round(windSpd)
        )
      };
    }
  }

  // C. Localized Rainfall (tapered silky gradient drops + double-ring splash echoes)
  if (sm.rain > 0.025) {
    const areaFrac = Math.min(1.35, Math.max(0.45, (boxW * boxH) / (200 * 200)));
    const tierMul = m.rainTier === "heavy" ? 1.0 : m.rainTier === "moderate" ? 0.74 : 0.48;
    const dropCount = Math.max(
      20,
      Math.min(
        SEEDS.rain.length,
        Math.round(SEEDS.rain.length * tierMul * areaFrac * Math.max(0.65, qualityScale))
      )
    );
    const baseSlant = wUx * Math.max(6, Math.min(windSpd, 40)) * 0.011;
    const slantX = Math.max(-0.38, Math.min(0.38, Math.abs(baseSlant) < 0.11 ? -0.15 : baseSlant));
    const speedPx = m.rainTier === "heavy" ? 415 : m.rainTier === "moderate" ? 310 : 220;
    const lenPx = m.rainTier === "heavy" ? 20 : m.rainTier === "moderate" ? 15 : 11;
    const dropRgb = isNight ? "214, 240, 255" : "42, 118, 192";
    const fadeFactor = Math.min(1, sm.rain / Math.max(0.28, m.rainStrength || 0.38));
    const peakA = Math.min(
      0.84,
      (m.rainTier === "heavy" ? 0.76 : m.rainTier === "moderate" ? 0.62 : 0.50) * fadeFactor * intensityScale
    );

    ctx.lineCap = "round";
    const stride = isInteracting && isMobile ? 2 : 1;
    let townRainDrops = 0;
    for (let i = 0; i < dropCount; i += stride) {
      const rs = SEEDS.rain[i];
      const stratum = i % 3;
      const stratumSpeed = stratum === 0 ? 0.7 : stratum === 1 ? 0.88 : 1.04;
      const fallT = tSec * speedPx * rs.speedBase * stratumSpeed;
      const dy = wrapUnit(rs.v + fallT / Math.max(95, boxH));
      const dx = wrapUnit(rs.u + (fallT * slantX) / Math.max(95, boxW));
      const px = boxX + dx * boxW;
      const py = boxY + dy * boxH;
      const l = lenPx * rs.lenBase * (stratum === 0 ? 0.74 : 1.0);
      const ex = px + l * slantX;
      const ey = py + l;
      const dropA = peakA * rs.alphaBase * (stratum === 0 ? 0.45 : stratum === 1 ? 0.76 : 1.0);
      const dg = ctx.createLinearGradient(px, py, ex, ey);
      dg.addColorStop(0, `rgba(${dropRgb}, 0)`);
      dg.addColorStop(1, `rgba(${dropRgb}, ${dropA.toFixed(3)})`);
      ctx.strokeStyle = dg;
      ctx.lineWidth =
        (m.rainTier === "heavy" ? 1.6 : m.rainTier === "moderate" ? 1.3 : 1.08) *
        rs.widthBase *
        (stratum === 0 ? 0.78 : 1.0);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      townRainDrops++;
    }

    let townRipples = 0;
    if (cam.zoom >= 9.2 && !reducedMotion && !isLowEnd && !isInteracting && !batterySaver) {
      const ripCount = Math.min(
        SEEDS.ripples.length,
        Math.max(
          5,
          Math.round(
            (m.rainTier === "heavy" ? 14 : m.rainTier === "moderate" ? 9 : 6) *
              Math.max(0.68, qualityScale)
          )
        )
      );
      ctx.lineWidth = 0.95;
      for (let i = 0; i < ripCount; i++) {
        const rp = SEEDS.ripples[i];
        const life = wrapUnit(rp.phase + tSec / rp.period);
        const rxp = boxX + rp.u * boxW;
        const ryp = boxY + rp.v * boxH;
        const r = 1.8 + life * (m.rainTier === "heavy" ? 8.6 : 6.2);
        const a = (1 - life) * peakA * 0.46;
        if (a <= 0.02) continue;
        ctx.strokeStyle = `rgba(${dropRgb}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rxp, ryp, r, r * 0.58, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (life > 0.25) {
          const r2 = r * 0.56;
          ctx.strokeStyle = `rgba(${dropRgb}, ${(a * 0.50).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(rxp, ryp, r2, r2 * 0.58, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        townRipples++;
      }
    } else if (cam.zoom < 9.2) {
      typeDiags.C_rainfall.subBlockers = typeDiags.C_rainfall.subBlockers ?? [];
      pushUnique(typeDiags.C_rainfall.subBlockers, `ripples_zoom_below_9.2 (${round3(cam.zoom)})`);
    }

    typeDiags.C_rainfall.rendered = true;
    typeDiags.C_rainfall.drawCount += townRainDrops + townRipples;
    typeDiags.C_rainfall.blocker = null;
    pushUnique(typeDiags.C_rainfall.municipalities, m.municipality);
    typeDiags.C_rainfall.metrics = {
      ...(typeDiags.C_rainfall.metrics ?? {}),
      drops: Number(typeDiags.C_rainfall.metrics?.drops ?? 0) + townRainDrops,
      ripples: Number(typeDiags.C_rainfall.metrics?.ripples ?? 0) + townRipples
    };
  }

  // D. Controlled, Non-Strobing Localized Lightning (soft intra-cloud glow + organic forked channel, >= 4.8s cooldown)
  if (m.thunderstormActive && sm.storm > 0.25 && !reducedMotion) {
    // Gentle atmospheric distant intra-cloud luminescence wave (zero harsh strobe)
    const sheetPulse = Math.max(0, Math.sin(tSec * 1.15 + m.lat * 7.3) - 0.45) * 0.11 * sm.storm * intensityScale;
    if (sheetPulse > 0.01 && !isLowEnd) {
      const shg = ctx.createRadialGradient(
        boxX + boxW * 0.46,
        boxY + boxH * 0.34,
        4,
        boxX + boxW * 0.46,
        boxY + boxH * 0.34,
        Math.max(50, boxW * 0.6)
      );
      shg.addColorStop(0, `rgba(186, 206, 255, ${sheetPulse.toFixed(3)})`);
      shg.addColorStop(1, "rgba(186, 206, 255, 0)");
      ctx.fillStyle = shg;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      typeDiags.D_thunderstorm.drawCount += 1;
    }

    if (nowMs >= sm.nextBoltMs) {
      sm.boltAlpha = Math.min(0.24, 0.22 * intensityScale);
      sm.boltSeed += 1;
      sm.boltU = 0.26 + seededUnit(sm.boltSeed * 23) * 0.48;
      sm.boltV = 0.18 + seededUnit(sm.boltSeed * 41) * 0.34;
      sm.nextBoltMs = nowMs + 4800 + seededUnit(sm.boltSeed * 59) * 4000;
    }
    if (sm.boltAlpha > 0.006) {
      const bx = boxX + sm.boltU * boxW;
      const by = boxY + sm.boltV * boxH;
      const brad = Math.max(72, Math.min(boxW, boxH) * 0.88);
      const lg = ctx.createRadialGradient(bx, by, 4, bx, by, brad);
      lg.addColorStop(0, `rgba(224, 238, 255, ${sm.boltAlpha.toFixed(3)})`);
      lg.addColorStop(0.45, `rgba(165, 180, 252, ${(sm.boltAlpha * 0.42).toFixed(3)})`);
      lg.addColorStop(1, "rgba(165, 180, 252, 0)");
      ctx.fillStyle = lg;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      typeDiags.D_thunderstorm.drawCount += 1;

      if (sm.boltAlpha > 0.068) {
        const j1 = (seededUnit(sm.boltSeed * 13) - 0.5) * 18;
        const j2 = (seededUnit(sm.boltSeed * 29) - 0.5) * 16;
        const j3 = (seededUnit(sm.boltSeed * 47) - 0.5) * 20;
        const topY = Math.max(boxY + 4, by - 44);
        const p1x = bx + j1 * 0.7;
        const p1y = by - 22;
        const p2x = bx + j2;
        const p2y = by - 4;
        const p3x = bx + j3 * 0.8;
        const p3y = by + 24;

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = `rgba(165, 212, 255, ${Math.min(0.48, sm.boltAlpha * 2.0).toFixed(3)})`;
        ctx.lineWidth = 5.0;
        ctx.beginPath();
        ctx.moveTo(bx, topY);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(p3x, p3y);
        ctx.stroke();

        ctx.strokeStyle = `rgba(254, 250, 216, ${Math.min(0.90, sm.boltAlpha * 3.5).toFixed(3)})`;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(bx, topY);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(p3x, p3y);
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x - 13, p1y + 13);
        ctx.moveTo(p2x, p2y);
        ctx.lineTo(p2x + 14, p2y + 14);
        ctx.lineTo(p2x + 19, p2y + 22);
        ctx.stroke();
        ctx.restore();
        typeDiags.D_thunderstorm.drawCount += 2;
      }
      typeDiags.D_thunderstorm.rendered = true;
      typeDiags.D_thunderstorm.blocker = null;
      pushUnique(typeDiags.D_thunderstorm.municipalities, m.municipality);
      typeDiags.D_thunderstorm.metrics = {
        ...(typeDiags.D_thunderstorm.metrics ?? {}),
        boltFlashing: true,
        boltAlpha: round3(sm.boltAlpha)
      };
      sm.boltAlpha *= Math.pow(0.06, dtSec);
    } else {
      typeDiags.D_thunderstorm.subBlockers = typeDiags.D_thunderstorm.subBlockers ?? [];
      pushUnique(
        typeDiags.D_thunderstorm.subBlockers,
        `lightning_cooldown_waiting (${Math.max(0, Math.round(sm.nextBoltMs - nowMs))}ms)`
      );
    }
  } else {
    if (m.thunderstormActive && reducedMotion) {
      typeDiags.D_thunderstorm.subBlockers = typeDiags.D_thunderstorm.subBlockers ?? [];
      pushUnique(typeDiags.D_thunderstorm.subBlockers, "lightning_disabled_reduced_motion");
    }
    sm.boltAlpha = 0;
  }

  // K. Post-Rain Rainbow (continuous radial spectral gradient bow + outer Alexander's bow + mist glints)
  if (sm.rainbow > 0.03 && !isNight) {
    const [mcx, mcy] = toScreen(m.lng, m.lat);
    const arcR = Math.max(38, Math.min(132, Math.min(boxW, boxH) * 0.48));
    const bowCy = mcy + arcR * 0.16;
    const shimmer = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(tSec * 0.85);
    const baseA = Math.min(0.36, sm.rainbow * 0.34 * shimmer * intensityScale);
    ctx.fillStyle = `rgba(255, 249, 226, ${(baseA * 0.24).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Smooth radial spectral band arc instead of hard stepped stripes
    const innerR = Math.max(12, arcR - 16);
    const outerR = arcR + 2;
    const rGrad = ctx.createRadialGradient(mcx, bowCy, innerR, mcx, bowCy, outerR);
    rGrad.addColorStop(0.0, "rgba(174, 128, 232, 0)");
    rGrad.addColorStop(0.16, `rgba(174, 128, 232, ${(baseA * 0.76).toFixed(3)})`);
    rGrad.addColorStop(0.30, `rgba(112, 146, 238, ${(baseA * 0.86).toFixed(3)})`);
    rGrad.addColorStop(0.45, `rgba(88, 192, 244, ${(baseA * 0.90).toFixed(3)})`);
    rGrad.addColorStop(0.58, `rgba(102, 212, 144, ${(baseA * 0.92).toFixed(3)})`);
    rGrad.addColorStop(0.72, `rgba(250, 214, 98, ${(baseA * 0.95).toFixed(3)})`);
    rGrad.addColorStop(0.84, `rgba(249, 162, 82, ${(baseA * 0.92).toFixed(3)})`);
    rGrad.addColorStop(0.94, `rgba(239, 108, 102, ${(baseA * 0.88).toFixed(3)})`);
    rGrad.addColorStop(1.0, "rgba(239, 108, 102, 0)");

    ctx.lineCap = "round";
    ctx.strokeStyle = rGrad;
    ctx.lineWidth = Math.max(10, outerR - innerR);
    ctx.beginPath();
    ctx.arc(mcx, bowCy, (innerR + outerR) * 0.5, Math.PI * 1.11, Math.PI * 1.89);
    ctx.stroke();

    let bandsDrawn = 2;
    // Delicate outer secondary Alexander's bow
    if (arcR > 42) {
      const secIn = arcR + 7;
      const secOut = arcR + 17;
      const sGrad = ctx.createRadialGradient(mcx, bowCy, secIn, mcx, bowCy, secOut);
      sGrad.addColorStop(0, "rgba(239, 108, 102, 0)");
      sGrad.addColorStop(0.25, `rgba(249, 162, 82, ${(baseA * 0.30).toFixed(3)})`);
      sGrad.addColorStop(0.55, `rgba(102, 206, 142, ${(baseA * 0.28).toFixed(3)})`);
      sGrad.addColorStop(0.82, `rgba(142, 148, 236, ${(baseA * 0.26).toFixed(3)})`);
      sGrad.addColorStop(1, "rgba(174, 128, 232, 0)");
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = secOut - secIn;
      ctx.beginPath();
      ctx.arc(mcx, bowCy, (secIn + secOut) * 0.5, Math.PI * 1.14, Math.PI * 1.86);
      ctx.stroke();
      bandsDrawn++;
    }

    // Gentle sunlit post-rain mist diamond sparkles
    if (!reducedMotion && !isLowEnd) {
      for (let sp = 0; sp < 7; sp++) {
        const ang = Math.PI * (1.16 + seededUnit(sp * 37) * 0.68);
        const rr = arcR * (0.64 + seededUnit(sp * 53) * 0.42);
        const sx = mcx + Math.cos(ang) * rr;
        const sy = bowCy + Math.sin(ang) * rr;
        const sa = baseA * (0.55 + 0.65 * Math.sin(tSec * 2.2 + sp * 1.7));
        ctx.fillStyle = `rgba(255, 250, 224, ${Math.min(0.65, sa).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.45, 0, Math.PI * 2);
        ctx.fill();
        bandsDrawn++;
      }
    }
    typeDiags.K_rainbow.rendered = true;
    typeDiags.K_rainbow.drawCount += bandsDrawn;
    typeDiags.K_rainbow.blocker = null;
    pushUnique(typeDiags.K_rainbow.municipalities, m.municipality);
  } else if (sm.rainbow > 0.03 && isNight) {
    typeDiags.K_rainbow.subBlockers = typeDiags.K_rainbow.subBlockers ?? [];
    pushUnique(typeDiags.K_rainbow.subBlockers, "rainbow_suppressed_at_night");
  }

  ctx.restore();
}

// ============================================================================
// MAIN CENTRALIZED COMPONENT
// ============================================================================

/**
 * Centralized 12-type Smart Environmental Animation Engine.
 *
 * Runs a single GPU-friendly, pointer-events-none `requestAnimationFrame` loop over
 * `MarinduqueMapCanvas` without triggering React re-renders during gestures or blocking
 * clicks on fare markers, routes, or map controls.
 *
 * Coordinated layer order (clean visual hierarchy):
 *   1. I. Ocean Waves & Coastal Atmosphere (clipped strictly outside coastline)
 *   2. H. Night Sky, Moonlight & Stars
 *   3. A. Sunrise & Morning Atmosphere
 *   4. G. Sunset & Golden Hour
 *   5. B. Sunny Weather & Solar Beams
 *   6. Localized per-municipality clipped layers (B, C, D, E, F, J, K)
 *   7. L. Smart Night Lights subtle wet-night glint accent
 */
export const EnvAnimationEngine: React.FC<EnvAnimationEngineProps> = React.memo(
  ({
    environment = null,
    current = null,
    enabled,
    showWindFlow = false,
    visible = true,
    effectiveIsNight,
    morningAtmosphere = null,
    reducedMotionOverride,
    municipalityBoundaries = [],
    lightNodes = [],
    nightLightsEnabled = true,
    liveCameraRef,
    fallbackCamera,
    intensityScale = 1.0
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const envRef = useRef<CoordinatedEnvironmentState | null>(environment);
    envRef.current = environment;

    const legacyCurrentRef = useRef<CurrentWeatherReading | null>(current);
    legacyCurrentRef.current = current;

    const morningRef = useRef<MorningAtmosphereState | null>(morningAtmosphere);
    morningRef.current = morningAtmosphere;

    const showWindRef = useRef<boolean>(showWindFlow);
    showWindRef.current = showWindFlow;

    const isNightOverrideRef = useRef<boolean | undefined>(effectiveIsNight);
    isNightOverrideRef.current = effectiveIsNight;

    const lightNodesRef = useRef<AmbientLightNode[]>(lightNodes);
    lightNodesRef.current = lightNodes;

    const nightLightsEnabledRef = useRef<boolean>(nightLightsEnabled);
    nightLightsEnabledRef.current = nightLightsEnabled;

    const fallbackCamRef = useRef(fallbackCamera);
    fallbackCamRef.current = fallbackCamera;

    const intensityScaleRef = useRef<number>(Math.max(0.55, Math.min(1.28, intensityScale)));
    intensityScaleRef.current = Math.max(0.55, Math.min(1.28, intensityScale));

    const drawStaticRef = useRef<(() => void) | null>(null);

    // Index validated closed OSM municipality rings for O(1) per-frame lookup
    const boundaryMapRef = useRef<Partial<Record<MunicipalityName, [number, number][][]>>>({});
    useEffect(() => {
      const next: Partial<Record<MunicipalityName, [number, number][][]>> = {};
      const rejectedTowns: { name: string; totalRings: number }[] = [];
      for (const mb of municipalityBoundaries) {
        if (!mb || !Array.isArray(mb.rings) || !mb.rings.length) continue;
        const norm = normalizeMuniKey(mb.name || "");
        const matched = MARINDUQUE_MUNICIPALITY_COORDS.find(
          (c) => normalizeMuniKey(c.name) === norm || norm.includes(normalizeMuniKey(c.name))
        );
        if (matched) {
          const closedRings = mb.rings.filter(isUsableClosedRing);
          if (closedRings.length) {
            next[matched.name] = closedRings;
          } else {
            rejectedTowns.push({ name: matched.name, totalRings: mb.rings.length });
          }
        }
      }
      boundaryMapRef.current = next;
      const accepted = Object.keys(next) as MunicipalityName[];
      const voronoiFallback = MARINDUQUE_MUNICIPALITY_COORDS.map((c) => c.name).filter(
        (nm) => !next[nm]
      );
      if (rejectedTowns.length > 0) {
        console.warn(`${LOG_PREFIX} OSM boundary rings rejected (open/tiny), falling back to Voronoi:`, {
          inputCount: municipalityBoundaries.length,
          acceptedOsmClosed: accepted,
          rejectedTowns,
          voronoiFallback
        });
      } else {
        console.info(`${LOG_PREFIX} Boundary index updated:`, {
          inputCount: municipalityBoundaries.length,
          acceptedOsmClosed: accepted,
          voronoiFallback
        });
      }
    }, [municipalityBoundaries]);

    const shouldRender =
      enabled &&
      visible &&
      (environment
        ? environment.hasAnyOverlayEffect
        : Boolean(current && current.category !== "unavailable"));

    const hasEnvironment = Boolean(environment);
    const hasAnyOverlayEffect = environment?.hasAnyOverlayEffect ?? null;
    const envDiurnalStage = environment?.diurnalStage ?? null;
    const legacyCategory = current?.category ?? null;

    // Track render-gate state transitions via console.debug (avoids console warning spam on normal tab navigation)
    useEffect(() => {
      if (shouldRender) {
        console.debug(`${LOG_PREFIX} Render gate OPEN`, {
          enabled,
          visible,
          hasEnvironment,
          hasAnyOverlayEffect,
          diurnalStage: envDiurnalStage,
          legacyCategory
        });
        return;
      }
      const gateBlockers: string[] = [];
      if (!enabled) gateBlockers.push("enabled=false (animatedEffects disabled)");
      if (!visible) gateBlockers.push("visible=false (map tab inactive or subscreen open)");
      if (hasEnvironment && hasAnyOverlayEffect === false) {
        gateBlockers.push("environment.hasAnyOverlayEffect=false");
      }
      if (!hasEnvironment && (!legacyCategory || legacyCategory === "unavailable")) {
        gateBlockers.push("missing_environment_and_legacy_weather_unavailable");
      }
      console.debug(`${LOG_PREFIX} Render gate standby`, {
        gateBlockers,
        enabled,
        visible,
        hasEnvironment,
        hasAnyOverlayEffect,
        legacyCategory
      });
    }, [shouldRender, enabled, visible, hasEnvironment, hasAnyOverlayEffect, envDiurnalStage, legacyCategory]);

    useEffect(() => {
      if (!shouldRender) {
        const existingCanvas = canvasRef.current;
        const existingCtx = existingCanvas?.getContext("2d");
        if (existingCanvas && existingCtx) {
          existingCtx.clearRect(0, 0, existingCanvas.width, existingCanvas.height);
        }
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) {
        console.warn(`${LOG_PREFIX} Blocker: canvasRef.current is null even though shouldRender=true`);
        return;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        console.error(`${LOG_PREFIX} Blocker: failed to acquire 2D canvas context`);
        return;
      }

      const perf = detectOverlayPerf();
      const reducedMotion =
        typeof reducedMotionOverride === "boolean"
          ? reducedMotionOverride
          : prefersReducedMotion();
      const sprites = buildSpriteBank();
      const loadedSprites = Object.keys(sprites);
      if (loadedSprites.length < 8) {
        console.warn(`${LOG_PREFIX} Partial sprite bank built:`, {
          loadedCount: loadedSprites.length,
          expectedCount: 8,
          loadedSprites
        });
      }

      console.info(`${LOG_PREFIX} Engine initialized`, {
        perf,
        reducedMotion,
        reducedMotionOverride: reducedMotionOverride ?? "os_default",
        loadedSpriteCount: loadedSprites.length,
        hasLiveCameraRef: Boolean(liveCameraRef),
        documentHidden: typeof document !== "undefined" ? document.hidden : false,
        tip: "Set window.__ENV_ANIM_VERBOSE__ = true for per-frame logs; inspect window.__ENV_ANIM_LAST_REPORT__ anytime."
      });

      // Passive battery-saver adaptation (unplugged & <= 20% caps FPS to 16)
      let batterySaver = false;
      let batteryObj: NavigatorBatteryLike | null = null;
      const onBatteryChange = () => {
        if (!batteryObj) return;
        const nextSaver = !batteryObj.charging && batteryObj.level <= 0.2;
        if (nextSaver !== batterySaver) {
          batterySaver = nextSaver;
          console.info(`${LOG_PREFIX} Battery saver state changed:`, {
            batterySaver,
            charging: batteryObj.charging,
            levelPct: Math.round(batteryObj.level * 100)
          });
        }
      };
      const navBat = navigator as Navigator & {
        getBattery?: () => Promise<NavigatorBatteryLike>;
      };
      if (typeof navBat.getBattery === "function") {
        void navBat
          .getBattery()
          .then((b) => {
            batteryObj = b;
            onBatteryChange();
            b.addEventListener?.("chargingchange", onBatteryChange);
            b.addEventListener?.("levelchange", onBatteryChange);
          })
          .catch(() => {
            /* Battery API unsupported — ignore safely */
          });
      }

      // Per-municipality smoothed animation strengths + independent lightning cooldowns
      const smoothed = {} as Record<MunicipalityName, SmoothedTownState>;
      const initNow = performance.now();
      MARINDUQUE_MUNICIPALITY_COORDS.forEach((def, idx) => {
        const initM = envRef.current?.municipalities[def.name];
        smoothed[def.name] = {
          rain: initM?.rainActive ? initM.rainStrength : 0,
          storm: initM?.thunderstormActive ? initM.stormStrength : 0,
          fog: initM?.fogActive ? initM.fogStrength : 0,
          cloud: initM?.cloudsActive ? initM.cloudDensity : 0,
          sun: initM?.sunnyActive ? initM.sunStrength : 0,
          heat: initM?.heatHazeActive ? initM.heatHazeStrength : 0,
          wind: initM?.windActive ? initM.windStrength : 0,
          rainbow: initM?.rainbowActive ? initM.rainbowStrength : 0,
          nextBoltMs: initNow + 2600 + idx * 1500,
          boltAlpha: 0,
          boltSeed: idx + 1,
          boltU: 0.46,
          boltV: 0.34
        };
      });

      let smSunrise = envRef.current?.morning.isActive ? envRef.current.morning.sunGlowAlpha : 0;
      let smSunset = envRef.current?.sunset.isActive ? envRef.current.sunset.sunGlowAlpha : 0;
      let smStars = envRef.current?.nightSky.starAlpha ?? 0;
      let smMoon = envRef.current?.nightSky.moonAlpha ?? 0;

      let width = 0;
      let height = 0;
      let dpr = 1;

      const resize = () => {
        const parent = canvas.parentElement;
        const rect = (parent || canvas).getBoundingClientRect();
        const nextW = Math.max(0, Math.round(rect.width));
        const nextH = Math.max(0, Math.round(rect.height));
        const nextDpr = Math.min(window.devicePixelRatio || 1, perf.dprCap);
        if (nextW === width && nextH === height && nextDpr === dpr) return;
        width = nextW;
        height = nextH;
        dpr = nextDpr;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (width <= 0 || height <= 0) {
          console.warn(`${LOG_PREFIX} Blocker: canvas resized to zero dimensions`, {
            width,
            height,
            dpr,
            hasParent: Boolean(parent)
          });
        } else {
          console.debug(`${LOG_PREFIX} Canvas resized`, {
            cssSize: `${width}x${height}`,
            backingSize: `${canvas.width}x${canvas.height}`,
            dpr: round3(dpr)
          });
        }
      };

      resize();
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

      const getCamera = (): {
        cam: LiveMapCameraSnapshot;
        source: "liveCameraRef" | "fallbackCamera";
      } => {
        const live = liveCameraRef?.current;
        if (
          live &&
          Number.isFinite(live.lat) &&
          Number.isFinite(live.lng) &&
          Number.isFinite(live.zoom)
        ) {
          return { cam: live, source: "liveCameraRef" };
        }
        const fb = fallbackCamRef.current;
        return {
          cam: {
            lat: fb?.lat ?? MAP_CAMERA_LIMITS.fallbackLat,
            lng: fb?.lng ?? MAP_CAMERA_LIMITS.fallbackLng,
            zoom: fb?.zoom ?? MAP_CAMERA_LIMITS.fallbackZoom,
            bearing: fb?.bearing ?? 0,
            tilt: fb?.tilt ?? 0,
            interacting: false
          },
          source: "fallbackCamera"
        };
      };

      let cachedBoundaryRef = boundaryMapRef.current;
      let cachedProjKey = "";
      const cachedTownProj = new Map<
        MunicipalityName,
        { geom: ProjectedTownBounds | null; source: "osm_closed" | "voronoi_fallback" }
      >();

      const projectTown = (
        muni: MunicipalityName,
        toScreen: (lo: number, la: number) => [number, number],
        decimateStepSq: number
      ): { geom: ProjectedTownBounds | null; source: "osm_closed" | "voronoi_fallback" } => {
        const hit = cachedTownProj.get(muni);
        if (hit) return hit;

        const osmRings = boundaryMapRef.current[muni];
        const usesOsm = Boolean(osmRings && osmRings.length > 0);
        const sourceRings = usesOsm ? osmRings! : [FALLBACK_MUNI_POLYGONS[muni]];

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        const projected: [number, number][][] = [];

        for (const ring of sourceRings) {
          if (ring.length < 3) continue;
          const pts: [number, number][] = [];
          let lastX = 0;
          let lastY = 0;
          for (let i = 0; i < ring.length; i++) {
            const [sx, sy] = toScreen(ring[i][0], ring[i][1]);
            if (sx < minX) minX = sx;
            if (sx > maxX) maxX = sx;
            if (sy < minY) minY = sy;
            if (sy > maxY) maxY = sy;
            if (i === 0 || i === ring.length - 1 || decimateStepSq <= 0) {
              pts.push([sx, sy]);
              lastX = sx;
              lastY = sy;
            } else {
              const dx = sx - lastX;
              const dy = sy - lastY;
              if (dx * dx + dy * dy >= decimateStepSq) {
                pts.push([sx, sy]);
                lastX = sx;
                lastY = sy;
              }
            }
          }
          if (pts.length >= 3) projected.push(pts);
        }

        const source = usesOsm ? "osm_closed" : "voronoi_fallback";
        if (
          projected.length === 0 ||
          maxX < -24 ||
          minX > width + 24 ||
          maxY < -24 ||
          minY > height + 24
        ) {
          const empty = { geom: null, source } as const;
          cachedTownProj.set(muni, empty);
          return empty;
        }
        const boxX = Math.max(-24, minX);
        const boxY = Math.max(-24, minY);
        const boxW = Math.min(width + 24, maxX) - boxX;
        const boxH = Math.min(height + 24, maxY) - boxY;
        if (boxW < 8 || boxH < 8) {
          const empty = { geom: null, source } as const;
          cachedTownProj.set(muni, empty);
          return empty;
        }
        const res = { geom: { rings: projected, boxX, boxY, boxW, boxH }, source } as const;
        cachedTownProj.set(muni, res);
        return res;
      };

      const drawFrame = (
        nowMs: number,
        dtSec: number,
        frameMode: "raf" | "static_reduced_motion"
      ): FrameRenderReport | null => {
        if (width <= 0 || height <= 0) {
          resize();
          if (width <= 0 || height <= 0) return null;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const env = envRef.current;
        const tSec = reducedMotion ? 12.0 : nowMs * 0.001;
        const { cam, source: cameraSource } = getCamera();
        const isInteracting = cam.interacting;
        const qualityScale =
          perf.particleScale *
          (batterySaver ? 0.55 : 1.0) *
          (isInteracting && perf.isMobile ? 0.52 : 1.0);
        const decimateStepSq = isInteracting ? 25 : perf.isMobile ? 9 : 4;

        const projKey = `${cam.lat.toFixed(6)}|${cam.lng.toFixed(6)}|${cam.zoom.toFixed(4)}|${cam.bearing.toFixed(2)}|${cam.tilt.toFixed(2)}|${width}x${height}|${decimateStepSq}`;
        if (cachedBoundaryRef !== boundaryMapRef.current || cachedProjKey !== projKey) {
          cachedBoundaryRef = boundaryMapRef.current;
          cachedProjKey = projKey;
          cachedTownProj.clear();
        }

        const cx = lngToWorldX(cam.lng, cam.zoom);
        const cy = latToWorldY(cam.lat, cam.zoom);
        const toScreen = (lo: number, la: number): [number, number] =>
          worldDeltaToScreen(
            lngToWorldX(lo, cam.zoom) - cx,
            latToWorldY(la, cam.zoom) - cy,
            width,
            height,
            cam.bearing,
            cam.tilt
          );

        const isNight = env
          ? env.effectiveIsNight
          : typeof isNightOverrideRef.current === "boolean"
            ? isNightOverrideRef.current
            : !(legacyCurrentRef.current?.isDay ?? true);

        const morning = env?.morning ?? morningRef.current;
        const sunsetActive = Boolean(env?.sunset.isActive && !morning?.isActive);

        const isCoordActive = (id: string): boolean =>
          Boolean(env?.effects.find((e) => e.id === id)?.active);

        const typeDiags: Record<AnimDiagKey, AnimTypeDiag> = {
          A_sunrise: { code: "A", coordinatorActive: isCoordActive("sunrise"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          B_sunny: { code: "B", coordinatorActive: isCoordActive("sunny"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          C_rainfall: { code: "C", coordinatorActive: isCoordActive("rainfall"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          D_thunderstorm: { code: "D", coordinatorActive: isCoordActive("thunderstorm"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          E_clouds: { code: "E", coordinatorActive: isCoordActive("clouds"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          F_fog: { code: "F", coordinatorActive: isCoordActive("fog"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          G_sunset: { code: "G", coordinatorActive: isCoordActive("sunset"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          H_night_sky: { code: "H", coordinatorActive: isCoordActive("night_sky"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          I_ocean_waves: { code: "I", coordinatorActive: isCoordActive("ocean_waves"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          J_wind: { code: "J", coordinatorActive: isCoordActive("wind"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          K_rainbow: { code: "K", coordinatorActive: isCoordActive("rainbow"), rendered: false, drawCount: 0, municipalities: [], blocker: null },
          L_night_lights: { code: "L", coordinatorActive: isCoordActive("night_lights"), rendered: false, drawCount: 0, municipalities: [], blocker: null }
        };

        // Smooth global atmospheric alphas (silky ~400ms transition without abrupt pops)
        const effDt = frameMode === "static_reduced_motion" ? 1.0 : Math.min(0.1, Math.max(dtSec, 0.024));
        smSunrise = expLerp(smSunrise, morning?.isActive ? morning.sunGlowAlpha : 0, effDt, 4.2);
        smSunset = expLerp(smSunset, sunsetActive ? env?.sunset.sunGlowAlpha ?? 0 : 0, effDt, 4.2);
        smStars = expLerp(smStars, env?.nightSky.starAlpha ?? 0, effDt, 3.8);
        smMoon = expLerp(smMoon, env?.nightSky.moonAlpha ?? 0, effDt, 3.8);

        const rc: FrameRenderContext = {
          ctx,
          width,
          height,
          nowMs,
          dtSec,
          tSec,
          cam,
          isInteracting,
          isNight,
          reducedMotion,
          batterySaver,
          isLowEnd: perf.isLowEnd,
          isMobile: perf.isMobile,
          qualityScale,
          intensityScale: intensityScaleRef.current,
          showWindFlow: showWindRef.current,
          toScreen,
          sprites
        };

        // 1. Coastal ocean waves (outside island coastline)
        renderOceanWaves(rc, env, morning, sunsetActive, typeDiags.I_ocean_waves);

        // 2. Night sky, moonlight & twinkling stars
        renderNightSky(rc, smMoon, smStars, env, typeDiags.H_night_sky);

        // 3. Sunrise & morning horizon rays
        renderSunriseAtmosphere(rc, morning, smSunrise, typeDiags.A_sunrise);

        // 4. Sunset & golden hour horizon rays
        renderSunsetAtmosphere(rc, env, Boolean(morning?.isActive), smSunset, typeDiags.G_sunset);

        // 5. Sunny daytime solar beams
        renderSunnyBeams(rc, env, Boolean(morning?.isActive), typeDiags.B_sunny);

        // 6. Per-municipality geographically clipped effects (B, C, D, E, F, J, K)
        const shadowDirX =
          env?.diurnalStage === "early_morning" || env?.diurnalStage === "sunrise" ? -13 : 11;
        const shadowDirY = 9;
        const towns = env ? env.municipalityList : [];
        const boundarySource: Partial<Record<MunicipalityName, "osm_closed" | "voronoi_fallback">> = {};
        const offscreenOrTinyTowns: MunicipalityName[] = [];
        const forecastOnlyRainTowns: MunicipalityName[] = [];

        for (const m of towns) {
          if (m.hasForecastRainChanceOnly) {
            forecastOnlyRainTowns.push(m.municipality);
          }
          const sm = smoothed[m.municipality];
          sm.rain = expLerp(sm.rain, m.rainActive ? m.rainStrength : 0, effDt, 2.6);
          sm.storm = expLerp(sm.storm, m.thunderstormActive ? m.stormStrength : 0, effDt, 2.6);
          sm.fog = expLerp(sm.fog, m.fogActive ? m.fogStrength : 0, effDt, 2.2);
          sm.cloud = expLerp(sm.cloud, m.cloudsActive ? m.cloudDensity : 0, effDt, 2.2);
          sm.sun = expLerp(sm.sun, m.sunnyActive ? m.sunStrength : 0, effDt, 2.4);
          sm.heat = expLerp(sm.heat, m.heatHazeActive ? m.heatHazeStrength : 0, effDt, 2.2);
          sm.wind = expLerp(
            sm.wind,
            m.windActive || (showWindRef.current && m.hasLiveSupportedWeather)
              ? Math.max(m.windStrength, showWindRef.current ? 0.30 : 0)
              : 0,
            effDt,
            2.6
          );
          sm.rainbow = expLerp(sm.rainbow, m.rainbowActive ? m.rainbowStrength : 0, effDt, 2.2);

          const hasOsm = Boolean(boundaryMapRef.current[m.municipality]?.length);
          boundarySource[m.municipality] = hasOsm ? "osm_closed" : "voronoi_fallback";

          if (
            sm.rain <= 0.01 &&
            sm.storm <= 0.01 &&
            sm.fog <= 0.01 &&
            sm.cloud <= 0.01 &&
            sm.sun <= 0.01 &&
            sm.heat <= 0.01 &&
            sm.wind <= 0.01 &&
            sm.rainbow <= 0.01
          ) {
            continue;
          }

          const { geom, source } = projectTown(m.municipality, toScreen, decimateStepSq);
          boundarySource[m.municipality] = source;
          if (!geom) {
            offscreenOrTinyTowns.push(m.municipality);
            continue;
          }
          renderLocalizedTownEffects(
            rc,
            m,
            sm,
            geom,
            env,
            morning,
            shadowDirX,
            shadowDirY,
            typeDiags
          );
        }

        // Populate explicit blocker reasons for localized types that did not draw this frame
        const setLocalizedBlocker = (
          key: AnimDiagKey,
          activeList: MunicipalityName[],
          idleReason: string
        ) => {
          const d = typeDiags[key];
          if (d.rendered) return;
          if (!env) {
            d.blocker = "missing_environment_prop";
          } else if (activeList.length === 0) {
            d.blocker = idleReason;
          } else if (activeList.every((nm) => offscreenOrTinyTowns.includes(nm))) {
            d.blocker = `active_towns_offscreen_or_tiny (${activeList.join(",")})`;
          } else {
            d.blocker = d.subBlockers?.length
              ? d.subBlockers.join("; ")
              : `smoothed_alpha_below_threshold (${activeList.join(",")})`;
          }
        };

        setLocalizedBlocker(
          "C_rainfall",
          env?.rainyMunicipalities ?? [],
          forecastOnlyRainTowns.length > 0
            ? `no_active_current_rain (forecast_only: ${forecastOnlyRainTowns.join(",")})`
            : "no_rainy_municipalities"
        );
        setLocalizedBlocker(
          "D_thunderstorm",
          env?.thunderstormMunicipalities ?? [],
          "no_thunderstorm_wmo_codes"
        );
        setLocalizedBlocker(
          "E_clouds",
          env?.cloudyMunicipalities ?? [],
          "no_cloudy_municipalities"
        );
        setLocalizedBlocker(
          "F_fog",
          env?.foggyMunicipalities ?? [],
          "no_fog_or_low_visibility"
        );
        setLocalizedBlocker(
          "J_wind",
          showWindRef.current
            ? towns.filter((t) => t.hasLiveSupportedWeather).map((t) => t.municipality)
            : env?.windyMunicipalities ?? [],
          "wind_below_threshold_all_towns"
        );
        setLocalizedBlocker(
          "K_rainbow",
          env?.rainbowMunicipalities ?? [],
          isNight ? "suppressed_at_night" : "no_post_rain_clearing_window"
        );
        if (!typeDiags.B_sunny.rendered && !typeDiags.B_sunny.blocker) {
          setLocalizedBlocker(
            "B_sunny",
            env?.sunnyMunicipalities ?? [],
            "no_sunny_municipalities"
          );
        }

        // 7. Smart Night Lights delicate twinkle accent (verified/hub nodes only)
        renderSmartNightLightGlints(
          rc,
          env,
          lightNodesRef.current,
          nightLightsEnabledRef.current,
          typeDiags.L_night_lights
        );

        const renderedTypes = ALL_ANIM_KEYS.filter((k) => typeDiags[k].rendered);
        const coordinatorActiveTypes = ALL_ANIM_KEYS.filter((k) => typeDiags[k].coordinatorActive);
        const coordinatorActiveButNotRendered = coordinatorActiveTypes.filter(
          (k) => !typeDiags[k].rendered
        );

        const blockers: string[] = [];
        if (!env) blockers.push("missing_environment_prop");
        if (cameraSource === "fallbackCamera") blockers.push("using_fallback_camera");
        if (reducedMotion) blockers.push("reduced_motion_static_mode");
        if (batterySaver) blockers.push("battery_saver_active");
        if (perf.isLowEnd) blockers.push("low_end_device_throttling");
        if (isInteracting) blockers.push("camera_interacting_culling");
        if (env && env.staleMunicipalities.length > 0) {
          blockers.push(`stale_weather:${env.staleMunicipalities.join(",")}`);
        }
        if (env && env.missingMunicipalities.length > 0) {
          blockers.push(`missing_weather:${env.missingMunicipalities.join(",")}`);
        }
        if (offscreenOrTinyTowns.length > 0) {
          blockers.push(`offscreen_towns:${offscreenOrTinyTowns.join(",")}`);
        }
        if (renderedTypes.length === 0) {
          blockers.push("zero_animation_types_rendered");
        }
        if (coordinatorActiveButNotRendered.length > 0) {
          blockers.push(`coord_active_not_drawn:${coordinatorActiveButNotRendered.join(",")}`);
        }

        const report: FrameRenderReport = {
          timestampIso: new Date().toISOString(),
          frameMode,
          canvasSize: `${width}x${height}`,
          dpr: round3(dpr),
          diurnalStage: env?.diurnalStage ?? "unknown",
          manilaTimeLabel: env?.manilaTimeLabel ?? "unknown",
          isNight,
          cameraSource,
          camera: {
            lat: round3(cam.lat),
            lng: round3(cam.lng),
            zoom: round3(cam.zoom),
            bearing: round3(cam.bearing),
            tilt: round3(cam.tilt),
            interacting: cam.interacting
          },
          qualityScale: round3(qualityScale),
          batterySaver,
          reducedMotion,
          isLowEnd: perf.isLowEnd,
          isMobile: perf.isMobile,
          showWindFlow: showWindRef.current,
          nightLightsEnabled: nightLightsEnabledRef.current,
          lightNodeCount: lightNodesRef.current.length,
          renderedTypes,
          coordinatorActiveTypes,
          coordinatorActiveButNotRendered,
          blockers,
          boundarySource,
          offscreenOrTinyTowns,
          staleMunicipalities: env?.staleMunicipalities ?? [],
          missingMunicipalities: env?.missingMunicipalities ?? [],
          forecastOnlyRainTowns,
          types: typeDiags
        };

        if (typeof window !== "undefined") {
          (window as EnvAnimDebugWindow).__ENV_ANIM_LAST_REPORT__ = report;
        }
        return report;
      };

      const logReport = (
        reason: "first_frame" | "state_change" | "heartbeat" | "verbose_frame" | "static_frame",
        report: FrameRenderReport,
        loopStats?: {
          rafTickCount: number;
          renderedFrameCount: number;
          throttledTickCount: number;
          zeroSizeBlockedCount: number;
          errorCount: number;
          measuredFps: number;
          targetFps: number;
        }
      ) => {
        const typeSummary: Record<string, string> = {};
        for (const key of ALL_ANIM_KEYS) {
          const d = report.types[key];
          if (d.rendered) {
            const townsPart = d.municipalities.length ? ` [${d.municipalities.join(", ")}]` : "";
            const subPart = d.subBlockers?.length ? ` (note: ${d.subBlockers.join("; ")})` : "";
            typeSummary[key] = `RENDERED draws=${d.drawCount}${townsPart}${subPart}`;
          } else {
            const tag = d.coordinatorActive ? "BLOCKED(coord=ACTIVE)" : "IDLE";
            typeSummary[key] = `${tag} reason=${d.blocker ?? "inactive"}`;
          }
        }

        const header = `${LOG_PREFIX} [${reason}] rendered=${report.renderedTypes.length}/12 (${report.renderedTypes.join(", ") || "NONE"}) | stage=${report.diurnalStage} | cam=${report.cameraSource} z=${report.camera.zoom}${
          report.coordinatorActiveButNotRendered.length > 0
            ? ` | MISMATCH=${report.coordinatorActiveButNotRendered.join(",")}`
            : ""
        }`;

        const payload = {
          canvas: `${report.canvasSize}@${report.dpr}x`,
          manilaTime: report.manilaTimeLabel,
          isNight: report.isNight,
          camera: report.camera,
          loop: loopStats ?? { mode: "static_reduced_motion" },
          blockers: report.blockers,
          coordinatorActiveButNotRendered: report.coordinatorActiveButNotRendered,
          boundarySource: report.boundarySource,
          typeSummary,
          typeDetails: report.types
        };

        if (isVerboseLoggingEnabled()) {
          if (report.coordinatorActiveButNotRendered.length > 0 || report.renderedTypes.length === 0) {
            console.warn(header, payload);
          } else {
            console.debug(header, payload);
          }
        } else {
          console.debug(header, payload);
        }
      };

      // Calm single static frame when reduced motion is preferred
      if (reducedMotion) {
        let staticCount = 0;
        const redrawStatic = () => {
          try {
            const report = drawFrame(performance.now(), 0, "static_reduced_motion");
            staticCount++;
            if (!report) {
              console.warn(`${LOG_PREFIX} Static frame #${staticCount} blocked: zero_canvas_size (${width}x${height})`);
              return;
            }
            logReport("static_frame", report);
          } catch (err) {
            console.error(`${LOG_PREFIX} Static drawFrame threw:`, err);
          }
        };
        console.info(`${LOG_PREFIX} Running in reduced-motion static mode (RAF loop intentionally disabled)`);
        drawStaticRef.current = redrawStatic;
        redrawStatic();
        window.addEventListener("moryongo:pose", redrawStatic);
        return () => {
          drawStaticRef.current = null;
          window.removeEventListener("moryongo:pose", redrawStatic);
          ro?.disconnect();
          batteryObj?.removeEventListener?.("chargingchange", onBatteryChange);
          batteryObj?.removeEventListener?.("levelchange", onBatteryChange);
          console.debug(`${LOG_PREFIX} Cleaned up reduced-motion static listener`);
        };
      }

      // Single centralized requestAnimationFrame loop + throttled diagnostic tracking
      let rafId: number | null = null;
      let lastDrawMs = performance.now();
      let rafTickCount = 0;
      let renderedFrameCount = 0;
      let throttledTickCount = 0;
      let zeroSizeBlockedCount = 0;
      let errorCount = 0;
      let lastLogMs = 0;
      let lastLogFrames = 0;
      let lastZeroWarnMs = 0;
      let lastSignature = "";

      const computeSignature = (r: FrameRenderReport): string =>
        [
          r.renderedTypes.join(","),
          r.coordinatorActiveButNotRendered.join(","),
          r.blockers.join("|"),
          r.diurnalStage,
          r.cameraSource,
          r.canvasSize
        ].join("::");

      const runLoggedDraw = (nowMs: number, dtSec: number, effectiveFps: number) => {
        try {
          const report = drawFrame(nowMs, dtSec, "raf");
          if (!report) {
            zeroSizeBlockedCount++;
            if (nowMs - lastZeroWarnMs >= LOG_HEARTBEAT_MS || zeroSizeBlockedCount === 1) {
              lastZeroWarnMs = nowMs;
              console.warn(`${LOG_PREFIX} RAF drawFrame blocked: zero_canvas_size`, {
                width,
                height,
                zeroSizeBlockedCount,
                rafTickCount
              });
            }
            return;
          }

          renderedFrameCount++;
          const sig = computeSignature(report);
          const verbose = isVerboseLoggingEnabled();
          const isFirst = renderedFrameCount === 1;
          const changed = sig !== lastSignature;
          const heartbeatDue = nowMs - lastLogMs >= LOG_HEARTBEAT_MS;

          if (verbose || isFirst || changed || heartbeatDue) {
            const elapsedSec = lastLogMs > 0 ? Math.max(0.001, (nowMs - lastLogMs) / 1000) : 0;
            const measuredFps =
              elapsedSec > 0 ? Math.round(((renderedFrameCount - lastLogFrames) / elapsedSec) * 10) / 10 : 0;
            const reason = isFirst
              ? "first_frame"
              : changed
                ? "state_change"
                : verbose
                  ? "verbose_frame"
                  : "heartbeat";
            logReport(reason, report, {
              rafTickCount,
              renderedFrameCount,
              throttledTickCount,
              zeroSizeBlockedCount,
              errorCount,
              measuredFps,
              targetFps: effectiveFps
            });
            lastSignature = sig;
            lastLogMs = nowMs;
            lastLogFrames = renderedFrameCount;
          }
        } catch (err) {
          errorCount++;
          console.error(`${LOG_PREFIX} RAF drawFrame threw (error #${errorCount}):`, err);
        }
      };

      const tick = (nowMs: number) => {
        rafId = null;
        rafTickCount++;
        if (typeof document !== "undefined" && document.hidden) {
          console.info(`${LOG_PREFIX} RAF tick paused: document.hidden=true`, {
            rafTickCount,
            renderedFrameCount
          });
          return;
        }
        const { cam } = getCamera();
        let effectiveFps = batterySaver ? Math.min(16, perf.targetFps) : perf.targetFps;
        if (cam.interacting && perf.isMobile) {
          effectiveFps = Math.min(16, effectiveFps);
        }
        const intervalMs = 1000 / effectiveFps;
        const jitterTol = effectiveFps >= 55 ? 2.5 : 0.8;
        const elapsed = nowMs - lastDrawMs;
        if (elapsed >= intervalMs - jitterTol) {
          const dtSec = Math.min(0.1, elapsed * 0.001);
          lastDrawMs = nowMs;
          runLoggedDraw(nowMs, dtSec, effectiveFps);
        } else {
          throttledTickCount++;
        }
        rafId = window.requestAnimationFrame(tick);
      };

      const startLoop = (trigger: string) => {
        if (rafId !== null) return;
        if (typeof document !== "undefined" && document.hidden) {
          console.info(`${LOG_PREFIX} startLoop deferred (${trigger}): document.hidden=true`);
          return;
        }
        resize();
        lastDrawMs = performance.now();
        const effectiveFps = batterySaver ? Math.min(16, perf.targetFps) : perf.targetFps;
        console.info(`${LOG_PREFIX} RAF loop STARTED (${trigger})`, {
          canvasSize: `${width}x${height}`,
          effectiveFps,
          batterySaver
        });
        runLoggedDraw(lastDrawMs, 0, effectiveFps);
        rafId = window.requestAnimationFrame(tick);
      };

      const stopLoop = (trigger: string) => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
          console.info(`${LOG_PREFIX} RAF loop STOPPED (${trigger})`, {
            rafTickCount,
            renderedFrameCount,
            throttledTickCount,
            zeroSizeBlockedCount,
            errorCount
          });
        }
      };

      const onVisibility = () => {
        if (document.hidden) stopLoop("visibility_hidden");
        else startLoop("visibility_visible");
      };
      document.addEventListener("visibilitychange", onVisibility);
      startLoop("effect_mount");

      return () => {
        stopLoop("effect_cleanup");
        document.removeEventListener("visibilitychange", onVisibility);
        ro?.disconnect();
        batteryObj?.removeEventListener?.("chargingchange", onBatteryChange);
        batteryObj?.removeEventListener?.("levelchange", onBatteryChange);
      };
    }, [shouldRender, reducedMotionOverride, liveCameraRef]);

    useEffect(() => {
      if (drawStaticRef.current) {
        drawStaticRef.current();
      }
    }, [
      environment,
      municipalityBoundaries,
      lightNodes,
      nightLightsEnabled,
      intensityScale,
      fallbackCamera?.lat,
      fallbackCamera?.lng,
      fallbackCamera?.zoom,
      fallbackCamera?.bearing,
      fallbackCamera?.tilt
    ]);

    if (!shouldRender) return null;

    return (
      <canvas
        ref={canvasRef}
        className="wx-map-anim-canvas"
        aria-hidden="true"
        data-testid="env_animation_engine"
      />
    );
  }
);

EnvAnimationEngine.displayName = "EnvAnimationEngine";
