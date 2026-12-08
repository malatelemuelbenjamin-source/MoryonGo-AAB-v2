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
  | "lamp_glint";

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

function buildSpriteBank(): Partial<Record<SpriteTone, HTMLCanvasElement>> {
  const bank: Partial<Record<SpriteTone, HTMLCanvasElement>> = {};
  const specs: [SpriteTone, string, number, number][] = [
    ["cloud_day", "255, 255, 255", 0.86, 0.44],
    ["cloud_morning", "255, 224, 178", 0.84, 0.42],
    ["cloud_sunset", "253, 178, 124", 0.82, 0.40],
    ["cloud_night", "184, 208, 234", 0.68, 0.30],
    ["cloud_storm", "58, 74, 102", 0.86, 0.46],
    ["cloud_shadow", "15, 23, 42", 0.44, 0.18],
    ["mist", "241, 245, 249", 0.78, 0.38],
    ["lamp_glint", "255, 232, 168", 0.72, 0.22]
  ];
  for (const [key, rgb, coreA, midA] of specs) {
    const sp = createRadialSprite(rgb, coreA, midA);
    if (sp) bank[key] = sp;
  }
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
    return { isMobile: true, isLowEnd: true, dprCap: 1.0, targetFps: 20, particleScale: 0.48 };
  }
  if (isMobile) {
    return { isMobile: true, isLowEnd: false, dprCap: 1.0, targetFps: 28, particleScale: 0.68 };
  }
  return {
    isMobile: false,
    isLowEnd: false,
    dprCap: Math.min(window.devicePixelRatio || 1, 1.35),
    targetFps: 36,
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
  sunsetActive: boolean
): void {
  const { ctx, width, height, tSec, cam, isInteracting, isNight, reducedMotion, batterySaver, isLowEnd, qualityScale, toScreen } = rc;
  if (cam.zoom > 15.2 || (isInteracting && isLowEnd)) return;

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
  let waveIntensity = 0.18;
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
    ? "166, 214, 248"
    : sunsetActive
      ? "254, 214, 168"
      : morning?.isActive
        ? "254, 234, 196"
        : "255, 255, 255";
  const baseAlpha = hasMarine
    ? Math.min(0.40, 0.20 + waveIntensity * 0.22)
    : isNight
      ? 0.22
      : 0.28;

  const swellCount = Math.max(
    18,
    Math.round(SEEDS.swells.length * Math.min(1, qualityScale + 0.18))
  );
  const zoomLenBoost = Math.max(0.82, Math.min(1.55, 0.88 + (cam.zoom - 10) * 0.15));
  ctx.lineCap = "round";
  ctx.lineWidth = hasMarine ? 1.55 : 1.25;

  for (let i = 0; i < swellCount; i++) {
    const sw = SEEDS.swells[i];
    const [bx, by] = toScreen(sw.lng, sw.lat);
    if (bx < -42 || bx > width + 42 || by < -42 || by > height + 42) continue;
    const drift = reducedMotion
      ? 0
      : Math.sin(tSec * (waveCadence * 4.6) * sw.speedScale + sw.phase) * 8.5;
    const pulse = reducedMotion
      ? 0.72
      : 0.34 + 0.66 * (0.5 + 0.5 * Math.sin(tSec * (waveCadence * 5.0) + sw.phase * 1.7));
    const sx = bx + tx * drift;
    const sy = by + ty * drift;
    const halfLen = sw.lenPx * zoomLenBoost * (0.86 + waveIntensity * 0.32) * 0.5;
    const ctrlBow = 2.6 + waveIntensity * 2.4;

    ctx.strokeStyle = `rgba(${waveRgb}, ${(baseAlpha * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(sx - perpX * halfLen, sy - perpY * halfLen);
    ctx.quadraticCurveTo(
      sx + tx * ctrlBow,
      sy + ty * ctrlBow,
      sx + perpX * halfLen,
      sy + perpY * halfLen
    );
    ctx.stroke();
  }

  // Smooth pulsing shoreline surf echo along MARINDUQUE_COASTLINE
  if (cam.zoom >= 9.8 && cam.zoom <= 14.2 && !batterySaver) {
    for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
      const surfPhase = reducedMotion
        ? 0.35 + ringIdx * 0.35
        : (tSec * (waveCadence * 1.8) + ringIdx * 0.5) % 1;
      const surfAlpha = (hasMarine ? 0.25 : 0.17) * Math.sin(surfPhase * Math.PI);
      if (surfAlpha <= 0.015) continue;
      ctx.strokeStyle = `rgba(${waveRgb}, ${surfAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.6 + surfPhase * 4.8;
      ctx.setLineDash([12, 12]);
      ctx.beginPath();
      for (let i = 0; i < MARINDUQUE_COASTLINE.length; i++) {
        const [cxp, cyp] = toScreen(MARINDUQUE_COASTLINE[i][0], MARINDUQUE_COASTLINE[i][1]);
        if (i === 0) ctx.moveTo(cxp, cyp);
        else ctx.lineTo(cxp, cyp);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/** Type H: Night Sky, Moonlight & Twinkling Stars (cleanly below top map bar). */
function renderNightSky(
  rc: FrameRenderContext,
  smMoon: number,
  smStars: number
): void {
  if (smMoon <= 0.015 && smStars <= 0.015) return;
  const { ctx, width, height, tSec, reducedMotion, qualityScale } = rc;

  if (smMoon > 0.02) {
    const mx = width * 0.87;
    const my = Math.max(102, Math.min(140, height * 0.18));
    const mRad = Math.min(width, height) * 0.28;
    const breathe = reducedMotion ? 1 : 0.93 + 0.07 * Math.sin(tSec * 0.42);
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, mRad);
    mg.addColorStop(0, `rgba(219, 238, 255, ${(Math.min(0.26, smMoon * 0.28) * breathe).toFixed(3)})`);
    mg.addColorStop(0.4, `rgba(148, 197, 252, ${(Math.min(0.11, smMoon * 0.12) * breathe).toFixed(3)})`);
    mg.addColorStop(1, "rgba(148, 197, 252, 0)");
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, width, height * 0.54);

    if (smMoon > 0.16) {
      const discA = Math.min(0.42, smMoon * 0.46) * breathe;
      const dg = ctx.createRadialGradient(mx, my, 1, mx, my, 12);
      dg.addColorStop(0, `rgba(244, 249, 255, ${discA.toFixed(3)})`);
      dg.addColorStop(0.55, `rgba(206, 232, 255, ${(discA * 0.36).toFixed(3)})`);
      dg.addColorStop(1, "rgba(206, 232, 255, 0)");
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(mx, my, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (smStars > 0.025) {
    const starCount = Math.max(12, Math.round(SEEDS.stars.length * Math.min(1, qualityScale + 0.2)));
    for (let i = 0; i < starCount; i++) {
      const st = SEEDS.stars[i];
      const tw = reducedMotion
        ? 0.6
        : 0.30 + 0.70 * (0.5 + 0.5 * Math.sin(tSec * 1.45 + st.phase));
      const a = Math.min(0.76, tw * smStars);
      if (a <= 0.025) continue;
      const sx = st.xFrac * width;
      const sy = st.yFrac * height;
      ctx.fillStyle = `rgba(232, 245, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
      ctx.fill();
      if (i % 6 === 0 && a > 0.42) {
        ctx.strokeStyle = `rgba(224, 242, 254, ${(a * 0.48).toFixed(3)})`;
        ctx.lineWidth = 0.65;
        const gl = st.r * 2.8;
        ctx.beginPath();
        ctx.moveTo(sx - gl, sy);
        ctx.lineTo(sx + gl, sy);
        ctx.moveTo(sx, sy - gl);
        ctx.lineTo(sx, sy + gl);
        ctx.stroke();
      }
    }
  }
}

/** Type A: Sunrise & Morning Atmosphere (eastern horizon, bearing-compensated). */
function renderSunriseAtmosphere(
  rc: FrameRenderContext,
  morning: MorningAtmosphereState | null,
  smSunrise: number
): void {
  if (!morning?.isActive || smSunrise <= 0.015) return;
  const { ctx, width, height, tSec, cam, reducedMotion, isLowEnd, isInteracting } = rc;
  const eastRad = (-cam.bearing * Math.PI) / 180;
  const elev = morning.sunElevationProgress;
  const sx = width * (0.5 + Math.cos(eastRad) * (0.43 - elev * 0.08));
  const sy = Math.max(92, height * (0.36 + Math.sin(eastRad) * 0.16 - elev * 0.16));
  const rad = Math.min(width, height) * 0.46;
  const peak = Math.min(0.32, smSunrise * 0.36);

  const g = ctx.createRadialGradient(sx, sy, 6, sx, sy, rad);
  g.addColorStop(0, `rgba(255, 232, 168, ${peak.toFixed(3)})`);
  g.addColorStop(0.42, `rgba(253, 186, 116, ${(peak * 0.48).toFixed(3)})`);
  g.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height * 0.78);

  if (morning.stage !== "pre_sunrise" && !isLowEnd && !isInteracting) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(eastRad + Math.PI + (reducedMotion ? -0.18 : Math.sin(tSec * 0.16) * 0.06));
    ctx.fillStyle = `rgba(254, 224, 152, ${Math.min(0.095, smSunrise * 0.11).toFixed(3)})`;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad * 0.94, -0.07, 0.07);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(Math.PI / 6.0);
    }
    ctx.restore();
  }
}

/** Type G: Sunset & Golden Hour (western horizon, bearing-compensated). */
function renderSunsetAtmosphere(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  morningActive: boolean,
  smSunset: number
): void {
  const sunset = env?.sunset;
  if (!sunset?.isActive || morningActive || smSunset <= 0.015) return;
  const { ctx, width, height, tSec, cam, reducedMotion, isLowEnd, isInteracting } = rc;
  const westRad = ((180 - cam.bearing) * Math.PI) / 180;
  const desc = sunset.stage === "golden_hour" ? 0.25 : sunset.stage === "sunset" ? 0.48 : 0.62;
  const sx = width * (0.5 + Math.cos(westRad) * 0.42);
  const sy = Math.max(96, height * (0.24 + desc * 0.22 + Math.sin(westRad) * 0.12));
  const rad = Math.min(width, height) * 0.48;
  const peak = Math.min(0.34, smSunset * 0.38);

  const g = ctx.createRadialGradient(sx, sy, 6, sx, sy, rad);
  g.addColorStop(0, `rgba(253, 178, 92, ${peak.toFixed(3)})`);
  g.addColorStop(0.42, `rgba(234, 118, 68, ${(peak * 0.50).toFixed(3)})`);
  g.addColorStop(0.75, `rgba(154, 68, 108, ${(peak * 0.20).toFixed(3)})`);
  g.addColorStop(1, "rgba(154, 68, 108, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height * 0.82);

  if (sunset.stage !== "dusk" && !isLowEnd && !isInteracting) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(westRad + Math.PI + (reducedMotion ? 0.08 : Math.sin(tSec * 0.14) * 0.05));
    ctx.fillStyle = `rgba(253, 192, 120, ${Math.min(0.09, smSunset * 0.105).toFixed(3)})`;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad * 0.92, -0.068, 0.068);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(Math.PI / 6.2);
    }
    ctx.restore();
  }
}

/** Type B (Global beams): Sunny Daytime Solar Rays (suppressed during rain/dawn/dusk/night). */
function renderSunnyBeams(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  morningActive: boolean
): void {
  if (
    !env ||
    env.sunnyMunicipalities.length === 0 ||
    env.effectiveIsNight ||
    morningActive ||
    env.sunset.isActive
  ) {
    return;
  }
  const { ctx, width, height, tSec, reducedMotion, isLowEnd, isInteracting } = rc;
  const avgSun =
    env.sunnyMunicipalities.reduce(
      (acc, nm) => acc + (env.municipalities[nm]?.sunStrength ?? 0),
      0
    ) / Math.max(1, env.sunnyMunicipalities.length);
  const sunFrac = env.sunnyMunicipalities.length / 6;
  const beamAlpha = Math.min(0.24, avgSun * (0.13 + sunFrac * 0.11));
  if (beamAlpha <= 0.015) return;

  const sx = width * 0.87;
  const sy = Math.max(98, Math.min(132, height * 0.17));
  const rad = Math.min(width, height) * 0.40;
  const g = ctx.createRadialGradient(sx, sy, 5, sx, sy, rad);
  g.addColorStop(0, `rgba(255, 232, 146, ${beamAlpha.toFixed(3)})`);
  g.addColorStop(0.45, `rgba(255, 214, 108, ${(beamAlpha * 0.44).toFixed(3)})`);
  g.addColorStop(1, "rgba(255, 214, 108, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height * 0.62);

  if (!isLowEnd && !isInteracting) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(reducedMotion ? 0.22 : tSec * 0.045);
    ctx.fillStyle = `rgba(255, 238, 178, ${(beamAlpha * 0.36).toFixed(3)})`;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad * 0.94, -0.07, 0.07);
      ctx.closePath();
      ctx.fill();
      ctx.rotate((Math.PI * 2) / 5);
    }
    ctx.restore();
  }
}

/** Type L: Smart Night Lights delicate twinkle accent on real nodes (paired with base map glow). */
function renderSmartNightLightGlints(
  rc: FrameRenderContext,
  env: CoordinatedEnvironmentState | null,
  nodes: AmbientLightNode[],
  nightLightsEnabled: boolean
): void {
  if (
    !nightLightsEnabled ||
    !env ||
    env.effectiveNightFactor < 0.25 ||
    rc.isInteracting ||
    rc.isLowEnd ||
    nodes.length === 0
  ) {
    return;
  }
  const glint = rc.sprites.lamp_glint;
  if (!glint) return;

  const { ctx, width, height, tSec, reducedMotion, cam, toScreen } = rc;
  const maxNodes = cam.zoom >= 13 ? 28 : cam.zoom >= 11.5 ? 18 : 12;
  const nf = Math.min(1, (env.effectiveNightFactor - 0.2) / 0.8);
  let drawn = 0;

  for (let i = 0; i < nodes.length && drawn < maxNodes; i++) {
    const n = nodes[i];
    if (cam.zoom < n.minZoom) continue;
    // Keep accent focused on verified lamps & major hubs so the map stays clean and uncluttered
    const isVerified = n.classification === "verified";
    if (!isVerified && n.category !== "urban_center" && n.category !== "coastal_port") {
      continue;
    }
    const [sx, sy] = toScreen(n.lng, n.lat);
    if (sx < -24 || sx > width + 24 || sy < -24 || sy > height + 24) continue;
    const isWet = env.rainyMunicipalities.includes(n.municipality);
    const pulse = reducedMotion
      ? 0.72
      : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 1.35 + i * 1.97));
    const baseR = isVerified ? 11 : 17;
    const r = baseR * (isWet ? 1.24 : 1.0);
    const alpha = Math.min(0.22, (isWet ? 0.18 : 0.11) * nf * pulse);
    if (alpha <= 0.015) continue;

    ctx.globalAlpha = alpha;
    ctx.drawImage(glint, sx - r, sy - r, r * 2, r * 2);
    drawn++;
  }
  ctx.globalAlpha = 1;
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
  shadowDirY: number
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
  // so multiple layers blend cleanly instead of looking crowded.
  const activeRainOrStorm = sm.rain > 0.08 || sm.storm > 0.08;
  const cloudHarmony = activeRainOrStorm ? 0.72 : 1.0;
  const windHarmony = activeRainOrStorm && !showWindFlow ? 0.62 : 1.0;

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

  // B (localized). Warm sunlit wash + gentle rising heat-haze shimmer
  if (sm.sun > 0.04 && !isNight && !morning?.isActive && !env?.sunset.isActive) {
    ctx.fillStyle = `rgba(254, 238, 168, ${(sm.sun * 0.065).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  }
  if (sm.heat > 0.04 && !reducedMotion && !isLowEnd && !isInteracting && !batterySaver) {
    const hazeCount = Math.min(6, Math.max(2, Math.round((boxH / 48) * qualityScale)));
    ctx.strokeStyle = `rgba(255, 240, 188, ${Math.min(0.24, sm.heat * 0.22).toFixed(3)})`;
    ctx.lineWidth = 1.35;
    for (let i = 0; i < hazeCount; i++) {
      const hy = boxY + ((i + 0.5) / hazeCount) * boxH + Math.sin(tSec * 1.6 + i * 1.9) * 3;
      ctx.beginPath();
      const segs = 7;
      for (let s = 0; s <= segs; s++) {
        const hx = boxX + (s / segs) * boxW;
        const dy = Math.sin(tSec * 3.2 + s * 1.3 + i * 2.1) * 2.0;
        if (s === 0) ctx.moveTo(hx, hy + dy);
        else ctx.lineTo(hx, hy + dy);
      }
      ctx.stroke();
    }
  }

  // C/D atmospheric veil (subtle cool overcast tone inside raining/storm towns)
  if (sm.storm > 0.02) {
    ctx.fillStyle = `rgba(15, 23, 42, ${(sm.storm * 0.19).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  } else if (sm.rain > 0.02) {
    const dampA = Math.min(0.11, sm.rain * (isNight ? 0.10 : 0.11));
    ctx.fillStyle = `rgba(28, 48, 76, ${dampA.toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  }

  // E. Moving Clouds + Subtle Offset Daytime Ground Shadows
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
      2,
      Math.min(SEEDS.clouds.length, Math.round((2.5 + sm.cloud * 3.2) * (isLowEnd ? 0.65 : 1)))
    );
    const driftSpeed = 0.022 + Math.min(windSpd, 48) * 0.0012;

    for (let i = 0; i < cCount; i++) {
      const cs = SEEDS.clouds[i];
      const u = wrapUnit(cs.u + wUx * tSec * driftSpeed * cs.speedScale);
      const v = wrapUnit(cs.v + wUy * tSec * driftSpeed * cs.speedScale * 0.65);
      const cxp = boxX + (u * 1.24 - 0.12) * boxW;
      const cyp = boxY + (v * 1.16 - 0.08) * boxH;
      const rx = Math.max(32, Math.min(138, boxW * cs.rxScale));
      const ry = rx * cs.ryRatio;

      if (shadowSprite && !isInteracting && !isLowEnd) {
        ctx.globalAlpha = Math.min(0.16, m.cloudShadowStrength * cs.alphaScale * 0.26);
        ctx.drawImage(
          shadowSprite,
          cxp - rx * 0.9 + shadowDirX,
          cyp - ry * 0.84 + shadowDirY,
          rx * 1.8,
          ry * 1.68
        );
      }
      if (cloudSprite) {
        const toneScale =
          cloudTone === "cloud_storm" ? 0.30 : cloudTone === "cloud_night" ? 0.20 : 0.26;
        const cAlpha = Math.min(0.28, sm.cloud * cs.alphaScale * toneScale * cloudHarmony);
        ctx.globalAlpha = cAlpha;
        ctx.drawImage(cloudSprite, cxp - rx, cyp - ry, rx * 2, ry * 2);
        ctx.globalAlpha = cAlpha * 0.65;
        ctx.drawImage(cloudSprite, cxp - rx * 0.42, cyp - ry * 0.88, rx * 1.24, ry * 1.3);
      }
    }
    ctx.globalAlpha = 1;
  }

  // F. Localized Fog & Mist (strictly WMO fog or visibility <= 5,000 m)
  if (sm.fog > 0.025) {
    ctx.fillStyle = `rgba(226, 232, 240, ${(sm.fog * 0.19).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    const mistSprite = sprites.mist;
    if (mistSprite) {
      const mCount = isLowEnd ? 2 : 4;
      for (let i = 0; i < mCount; i++) {
        const u = wrapUnit(0.24 * i + tSec * 0.018 * (i % 2 === 0 ? 1 : -0.6));
        const mxp = boxX + (u * 1.2 - 0.1) * boxW;
        const myp = boxY + ((i + 0.5) / mCount) * boxH;
        const rx = Math.max(48, boxW * 0.46);
        const ry = Math.max(18, rx * 0.28);
        ctx.globalAlpha = Math.min(0.34, sm.fog * 0.36);
        ctx.drawImage(mistSprite, mxp - rx, myp - ry, rx * 2, ry * 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  // J. Localized Wind Flow Streamlines (synced with cloud direction)
  if (sm.wind > 0.03) {
    const wCount = Math.max(4, Math.round((4 + sm.wind * 7) * Math.max(0.6, qualityScale)));
    const areaScale = Math.min(1.15, Math.max(0.58, Math.hypot(boxW, boxH) / 235));
    const finalWCount = Math.max(3, Math.round(wCount * areaScale));
    const pxSpeed = Math.max(24, windSpd * 2.7);
    const windRgb = isNight ? "186, 230, 253" : "12, 118, 168";
    ctx.lineCap = "round";
    ctx.lineWidth = showWindFlow ? 1.35 : 1.05;

    for (let i = 0; i < finalWCount; i++) {
      const ws = SEEDS.winds[i % SEEDS.winds.length];
      const u = wrapUnit(ws.u + (wUx * pxSpeed * ws.speedScale * tSec) / Math.max(90, boxW));
      const v = wrapUnit(ws.v + (wUy * pxSpeed * ws.speedScale * tSec) / Math.max(90, boxH));
      const sx = boxX + u * boxW;
      const sy = boxY + v * boxH;
      const len = ws.len * (0.76 + sm.wind * 0.48);
      const ex = sx + wUx * len;
      const ey = sy + wUy * len;
      const pulse = reducedMotion
        ? 0.72
        : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * 2.1 + ws.phase));
      const alpha =
        Math.min(
          showWindFlow ? 0.44 : 0.26,
          Math.max(0.16, sm.wind) * pulse * (showWindFlow ? 0.48 : 0.34)
        ) * windHarmony;
      if (alpha <= 0.02) continue;

      ctx.strokeStyle = `rgba(${windRgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      if ((showWindFlow || windSpd >= 11) && !isInteracting && i % 2 === 0) {
        const head = 3.6;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - head * Math.cos(blowRad - 0.55), ey - head * Math.sin(blowRad - 0.55));
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - head * Math.cos(blowRad + 0.55), ey - head * Math.sin(blowRad + 0.55));
        ctx.stroke();
      }
    }
  }

  // C. Localized Rainfall (crisp diagonal drops + subtle wet-surface micro-ripples)
  if (sm.rain > 0.025) {
    const areaFrac = Math.min(1.3, Math.max(0.42, (boxW * boxH) / (210 * 210)));
    const tierMul = m.rainTier === "heavy" ? 1.0 : m.rainTier === "moderate" ? 0.68 : 0.42;
    const dropCount = Math.max(
      16,
      Math.min(
        SEEDS.rain.length,
        Math.round(SEEDS.rain.length * tierMul * areaFrac * Math.max(0.58, qualityScale))
      )
    );
    const baseSlant = wUx * Math.max(6, Math.min(windSpd, 40)) * 0.011;
    const slantX = Math.max(-0.38, Math.min(0.38, Math.abs(baseSlant) < 0.11 ? -0.15 : baseSlant));
    const speedPx = m.rainTier === "heavy" ? 395 : m.rainTier === "moderate" ? 295 : 205;
    const lenPx = m.rainTier === "heavy" ? 18 : m.rainTier === "moderate" ? 13.5 : 10.0;
    const dropRgb = isNight ? "210, 238, 255" : "54, 126, 192";
    const fadeFactor = Math.min(1, sm.rain / Math.max(0.28, m.rainStrength || 0.38));
    const peakA =
      (m.rainTier === "heavy" ? 0.72 : m.rainTier === "moderate" ? 0.58 : 0.46) * fadeFactor;

    ctx.lineCap = "round";
    const stride = isInteracting && isMobile ? 2 : 1;
    for (let i = 0; i < dropCount; i += stride) {
      const rs = SEEDS.rain[i];
      const fallT = tSec * speedPx * rs.speedBase;
      const dy = wrapUnit(rs.v + fallT / Math.max(95, boxH));
      const dx = wrapUnit(rs.u + (fallT * slantX) / Math.max(95, boxW));
      const px = boxX + dx * boxW;
      const py = boxY + dy * boxH;
      const l = lenPx * rs.lenBase;
      ctx.strokeStyle = `rgba(${dropRgb}, ${(peakA * rs.alphaBase).toFixed(3)})`;
      ctx.lineWidth =
        (m.rainTier === "heavy" ? 1.55 : m.rainTier === "moderate" ? 1.25 : 1.05) * rs.widthBase;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + l * slantX, py + l);
      ctx.stroke();
    }

    if (cam.zoom >= 10.4 && !reducedMotion && !isLowEnd && !isInteracting && !batterySaver) {
      const ripCount = Math.min(
        SEEDS.ripples.length,
        Math.max(
          3,
          Math.round(
            (m.rainTier === "heavy" ? 10 : m.rainTier === "moderate" ? 6 : 4) *
              Math.max(0.6, qualityScale)
          )
        )
      );
      ctx.lineWidth = 0.85;
      for (let i = 0; i < ripCount; i++) {
        const rp = SEEDS.ripples[i];
        const life = wrapUnit(rp.phase + tSec / rp.period);
        const r = 1.6 + life * (m.rainTier === "heavy" ? 7.5 : 5.4);
        const a = (1 - life) * peakA * 0.40;
        if (a <= 0.02) continue;
        ctx.strokeStyle = `rgba(${dropRgb}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(boxX + rp.u * boxW, boxY + rp.v * boxH, r, r * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // D. Controlled, Non-Strobing Localized Lightning (strictly >= 5.0s cooldown, peak <= 0.22)
  if (m.thunderstormActive && sm.storm > 0.25 && !reducedMotion) {
    if (nowMs >= sm.nextBoltMs) {
      sm.boltAlpha = 0.22;
      sm.boltSeed += 1;
      sm.boltU = 0.28 + seededUnit(sm.boltSeed * 23) * 0.44;
      sm.boltV = 0.20 + seededUnit(sm.boltSeed * 41) * 0.32;
      sm.nextBoltMs = nowMs + 5000 + seededUnit(sm.boltSeed * 59) * 4400;
    }
    if (sm.boltAlpha > 0.006) {
      const bx = boxX + sm.boltU * boxW;
      const by = boxY + sm.boltV * boxH;
      const brad = Math.max(62, Math.min(boxW, boxH) * 0.78);
      const lg = ctx.createRadialGradient(bx, by, 4, bx, by, brad);
      lg.addColorStop(0, `rgba(224, 242, 254, ${sm.boltAlpha.toFixed(3)})`);
      lg.addColorStop(1, "rgba(224, 242, 254, 0)");
      ctx.fillStyle = lg;
      ctx.fillRect(boxX, boxY, boxW, boxH);

      if (sm.boltAlpha > 0.09) {
        ctx.strokeStyle = `rgba(254, 249, 195, ${Math.min(0.82, sm.boltAlpha * 3.1).toFixed(3)})`;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(bx, Math.max(boxY + 4, by - 34));
        ctx.lineTo(bx - 6, by - 14);
        ctx.lineTo(bx + 4, by - 2);
        ctx.lineTo(bx - 5, by + 18);
        ctx.stroke();
      }
      sm.boltAlpha *= Math.pow(0.06, dtSec);
    }
  } else {
    sm.boltAlpha = 0;
  }

  // K. Post-Rain Rainbow (delicate translucent pastel arc strictly after confirmed rain + clearing)
  if (sm.rainbow > 0.03 && !isNight) {
    const [mcx, mcy] = toScreen(m.lng, m.lat);
    const arcR = Math.max(30, Math.min(114, Math.min(boxW, boxH) * 0.42));
    const bands: [string, number][] = [
      ["239, 108, 102", 0],
      ["249, 168, 88", 2.5],
      ["250, 218, 104", 5.0],
      ["106, 206, 144", 7.5],
      ["98, 186, 242", 10.0],
      ["158, 134, 236", 12.5]
    ];
    const shimmer = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(tSec * 0.75);
    const baseA = Math.min(0.24, sm.rainbow * 0.28 * shimmer);
    ctx.fillStyle = `rgba(255, 249, 226, ${(baseA * 0.22).toFixed(3)})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    ctx.lineCap = "round";
    ctx.lineWidth = 2.5;
    for (const [rgb, inset] of bands) {
      const r = arcR - inset;
      if (r <= 10) continue;
      ctx.strokeStyle = `rgba(${rgb}, ${baseA.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mcx, mcy + arcR * 0.18, r, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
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
    fallbackCamera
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

    const drawStaticRef = useRef<(() => void) | null>(null);

    // Index validated closed OSM municipality rings for O(1) per-frame lookup
    const boundaryMapRef = useRef<Partial<Record<MunicipalityName, [number, number][][]>>>({});
    useEffect(() => {
      const next: Partial<Record<MunicipalityName, [number, number][][]>> = {};
      for (const mb of municipalityBoundaries) {
        if (!mb || !Array.isArray(mb.rings) || !mb.rings.length) continue;
        const norm = normalizeMuniKey(mb.name || "");
        const matched = MARINDUQUE_MUNICIPALITY_COORDS.find(
          (c) => normalizeMuniKey(c.name) === norm || norm.includes(normalizeMuniKey(c.name))
        );
        if (matched) {
          const closedRings = mb.rings.filter(isUsableClosedRing);
          if (closedRings.length) next[matched.name] = closedRings;
        }
      }
      boundaryMapRef.current = next;
    }, [municipalityBoundaries]);

    const shouldRender =
      enabled &&
      visible &&
      (environment
        ? environment.hasAnyOverlayEffect
        : Boolean(current && current.category !== "unavailable"));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      if (!shouldRender) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      const perf = detectOverlayPerf();
      const reducedMotion =
        typeof reducedMotionOverride === "boolean"
          ? reducedMotionOverride
          : prefersReducedMotion();
      const sprites = buildSpriteBank();

      // Passive battery-saver adaptation (unplugged & <= 20% caps FPS to 16)
      let batterySaver = false;
      let batteryObj: NavigatorBatteryLike | null = null;
      const onBatteryChange = () => {
        if (!batteryObj) return;
        batterySaver = !batteryObj.charging && batteryObj.level <= 0.2;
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
      };

      resize();
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

      const getCamera = (): LiveMapCameraSnapshot => {
        const live = liveCameraRef?.current;
        if (
          live &&
          Number.isFinite(live.lat) &&
          Number.isFinite(live.lng) &&
          Number.isFinite(live.zoom)
        ) {
          return live;
        }
        const fb = fallbackCamRef.current;
        return {
          lat: fb?.lat ?? MAP_CAMERA_LIMITS.fallbackLat,
          lng: fb?.lng ?? MAP_CAMERA_LIMITS.fallbackLng,
          zoom: fb?.zoom ?? MAP_CAMERA_LIMITS.fallbackZoom,
          bearing: fb?.bearing ?? 0,
          tilt: fb?.tilt ?? 0,
          interacting: false
        };
      };

      const projectTown = (
        muni: MunicipalityName,
        toScreen: (lo: number, la: number) => [number, number],
        decimateStepSq: number
      ): ProjectedTownBounds | null => {
        const osmRings = boundaryMapRef.current[muni];
        const sourceRings =
          osmRings && osmRings.length > 0 ? osmRings : [FALLBACK_MUNI_POLYGONS[muni]];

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

        if (
          projected.length === 0 ||
          maxX < -24 ||
          minX > width + 24 ||
          maxY < -24 ||
          minY > height + 24
        ) {
          return null;
        }
        const boxX = Math.max(-24, minX);
        const boxY = Math.max(-24, minY);
        const boxW = Math.min(width + 24, maxX) - boxX;
        const boxH = Math.min(height + 24, maxY) - boxY;
        if (boxW < 8 || boxH < 8) return null;
        return { rings: projected, boxX, boxY, boxW, boxH };
      };

      const drawFrame = (nowMs: number, dtSec: number) => {
        if (width <= 0 || height <= 0) {
          resize();
          if (width <= 0 || height <= 0) return;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const env = envRef.current;
        const tSec = reducedMotion ? 12.0 : nowMs * 0.001;
        const cam = getCamera();
        const isInteracting = cam.interacting;
        const qualityScale =
          perf.particleScale *
          (batterySaver ? 0.55 : 1.0) *
          (isInteracting && perf.isMobile ? 0.52 : 1.0);
        const decimateStepSq = isInteracting ? 25 : perf.isMobile ? 9 : 4;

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

        // Smooth global atmospheric alphas
        smSunrise = expLerp(smSunrise, morning?.isActive ? morning.sunGlowAlpha : 0, dtSec, 2.0);
        smSunset = expLerp(smSunset, sunsetActive ? env?.sunset.sunGlowAlpha ?? 0 : 0, dtSec, 2.0);
        smStars = expLerp(smStars, env?.nightSky.starAlpha ?? 0, dtSec, 1.8);
        smMoon = expLerp(smMoon, env?.nightSky.moonAlpha ?? 0, dtSec, 1.8);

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
          showWindFlow: showWindRef.current,
          toScreen,
          sprites
        };

        // 1. Coastal ocean waves (outside island coastline)
        renderOceanWaves(rc, env, morning, sunsetActive);

        // 2. Night sky, moonlight & twinkling stars
        renderNightSky(rc, smMoon, smStars);

        // 3. Sunrise & morning horizon rays
        renderSunriseAtmosphere(rc, morning, smSunrise);

        // 4. Sunset & golden hour horizon rays
        renderSunsetAtmosphere(rc, env, Boolean(morning?.isActive), smSunset);

        // 5. Sunny daytime solar beams
        renderSunnyBeams(rc, env, Boolean(morning?.isActive));

        // 6. Per-municipality geographically clipped effects (B, C, D, E, F, J, K)
        const shadowDirX =
          env?.diurnalStage === "early_morning" || env?.diurnalStage === "sunrise" ? -13 : 11;
        const shadowDirY = 9;
        const towns = env ? env.municipalityList : [];

        for (const m of towns) {
          const sm = smoothed[m.municipality];
          sm.rain = expLerp(sm.rain, m.rainActive ? m.rainStrength : 0, dtSec, 2.2);
          sm.storm = expLerp(sm.storm, m.thunderstormActive ? m.stormStrength : 0, dtSec, 2.0);
          sm.fog = expLerp(sm.fog, m.fogActive ? m.fogStrength : 0, dtSec, 1.8);
          sm.cloud = expLerp(sm.cloud, m.cloudsActive ? m.cloudDensity : 0, dtSec, 1.6);
          sm.sun = expLerp(sm.sun, m.sunnyActive ? m.sunStrength : 0, dtSec, 1.8);
          sm.heat = expLerp(sm.heat, m.heatHazeActive ? m.heatHazeStrength : 0, dtSec, 1.8);
          sm.wind = expLerp(
            sm.wind,
            m.windActive || (showWindRef.current && m.hasLiveSupportedWeather)
              ? Math.max(m.windStrength, showWindRef.current ? 0.30 : 0)
              : 0,
            dtSec,
            2.2
          );
          sm.rainbow = expLerp(sm.rainbow, m.rainbowActive ? m.rainbowStrength : 0, dtSec, 1.5);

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

          const geom = projectTown(m.municipality, toScreen, decimateStepSq);
          if (!geom) continue;
          renderLocalizedTownEffects(rc, m, sm, geom, env, morning, shadowDirX, shadowDirY);
        }

        // 7. Smart Night Lights delicate twinkle accent (verified/hub nodes only)
        renderSmartNightLightGlints(rc, env, lightNodesRef.current, nightLightsEnabledRef.current);
      };

      // Calm single static frame when reduced motion is preferred
      if (reducedMotion) {
        const redrawStatic = () => drawFrame(performance.now(), 0);
        drawStaticRef.current = redrawStatic;
        redrawStatic();
        window.addEventListener("moryongo:pose", redrawStatic);
        return () => {
          drawStaticRef.current = null;
          window.removeEventListener("moryongo:pose", redrawStatic);
          ro?.disconnect();
          batteryObj?.removeEventListener?.("chargingchange", onBatteryChange);
          batteryObj?.removeEventListener?.("levelchange", onBatteryChange);
        };
      }

      // Single centralized requestAnimationFrame loop
      let rafId: number | null = null;
      let lastDrawMs = performance.now();

      const tick = (nowMs: number) => {
        rafId = null;
        if (typeof document !== "undefined" && document.hidden) return;
        const effectiveFps = batterySaver ? Math.min(16, perf.targetFps) : perf.targetFps;
        const intervalMs = 1000 / effectiveFps;
        const elapsed = nowMs - lastDrawMs;
        if (elapsed >= intervalMs) {
          const dtSec = Math.min(0.1, elapsed * 0.001);
          lastDrawMs = nowMs;
          drawFrame(nowMs, dtSec);
        }
        rafId = window.requestAnimationFrame(tick);
      };

      const startLoop = () => {
        if (rafId !== null) return;
        if (typeof document !== "undefined" && document.hidden) return;
        resize();
        lastDrawMs = performance.now();
        drawFrame(lastDrawMs, 0);
        rafId = window.requestAnimationFrame(tick);
      };

      const stopLoop = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const onVisibility = () => {
        if (document.hidden) stopLoop();
        else startLoop();
      };
      document.addEventListener("visibilitychange", onVisibility);
      startLoop();

      return () => {
        stopLoop();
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
