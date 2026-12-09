import { latToWorldY, lngToWorldX, worldXToLng, worldYToLat } from "./geoMath";

/**
 * Safe operational bounds & interaction constants for the MoryonGo Canvas Map Engine.
 * Zero DOM dependencies so every math/gesture function is deterministically unit-testable.
 */
export const MAP_CAMERA_LIMITS = {
  minLat: 12.95,
  maxLat: 13.85,
  minLng: 121.45,
  maxLng: 122.45,
  globalMinLat: -85.0511,
  globalMaxLat: 85.0511,
  globalMinLng: -180,
  globalMaxLng: 180,
  minZoom: 9.5,
  maxZoom: 18.2,
  minTiltDeg: 0,
  maxTiltDeg: 42,
  touchDragSlopPx: 4.5,
  mouseDragSlopPx: 4,
  rotateActivateDeg: 9,
  rotateSnapNorthDeg: 5,
  tiltActivatePx: 14,
  doubleTapMaxDelayMs: 280,
  doubleTapMaxDistPx: 34,
  maxFlingSpeedPxPerMs: 3.2,
  minFlingSpeedPxPerMs: 0.14,
  stopFlingSpeedPxPerMs: 0.032,
  velocityWindowMs: 110,
  velocityStaleGapMs: 65,
  inertiaFrictionPerFrame: 0.92,
  fallbackLat: 13.395,
  fallbackLng: 121.955,
  fallbackZoom: 10.6
} as const;

export interface MapCameraPose {
  lat: number;
  lng: number;
  zoom: number;
  bearing: number; // Degrees (-180, 180], clockwise from North (0 = North-up)
  tilt: number; // Degrees [0, 42] (0 = flat top-down)
}

export interface VelocitySample {
  x: number;
  y: number;
  ts: number;
}

export function normalizeBearing(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let wrapped = ((deg % 360) + 360) % 360;
  if (wrapped > 180) wrapped -= 360;
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

/** Shortest signed angular delta in (-180, 180] from `fromDeg` to `toDeg`. */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  return normalizeBearing(toDeg - fromDeg);
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MAP_CAMERA_LIMITS.fallbackZoom;
  return Math.max(MAP_CAMERA_LIMITS.minZoom, Math.min(MAP_CAMERA_LIMITS.maxZoom, zoom));
}

export function clampTilt(tiltDeg: number): number {
  if (!Number.isFinite(tiltDeg)) return 0;
  return Math.max(MAP_CAMERA_LIMITS.minTiltDeg, Math.min(MAP_CAMERA_LIMITS.maxTiltDeg, tiltDeg));
}

export function clampLat(lat: number, allowGlobal = false): number {
  if (!Number.isFinite(lat)) return MAP_CAMERA_LIMITS.fallbackLat;
  const lo = allowGlobal ? MAP_CAMERA_LIMITS.globalMinLat : MAP_CAMERA_LIMITS.minLat;
  const hi = allowGlobal ? MAP_CAMERA_LIMITS.globalMaxLat : MAP_CAMERA_LIMITS.maxLat;
  return Math.max(lo, Math.min(hi, lat));
}

export function clampLng(lng: number, allowGlobal = false): number {
  if (!Number.isFinite(lng)) return MAP_CAMERA_LIMITS.fallbackLng;
  const lo = allowGlobal ? MAP_CAMERA_LIMITS.globalMinLng : MAP_CAMERA_LIMITS.minLng;
  const hi = allowGlobal ? MAP_CAMERA_LIMITS.globalMaxLng : MAP_CAMERA_LIMITS.maxLng;
  return Math.max(lo, Math.min(hi, lng));
}

export function clampCameraPose(pose: MapCameraPose, allowGlobal = false): MapCameraPose {
  return {
    lat: clampLat(pose.lat, allowGlobal),
    lng: clampLng(pose.lng, allowGlobal),
    zoom: clampZoom(pose.zoom),
    bearing: normalizeBearing(pose.bearing),
    tilt: clampTilt(pose.tilt)
  };
}

export function isOutsideIslandViewBounds(lat: number, lng: number): boolean {
  return (
    lat < MAP_CAMERA_LIMITS.minLat ||
    lat > MAP_CAMERA_LIMITS.maxLat ||
    lng < MAP_CAMERA_LIMITS.minLng ||
    lng > MAP_CAMERA_LIMITS.maxLng
  );
}

export function getTiltScale(tiltDeg: number): number {
  const clamped = clampTilt(tiltDeg);
  return Math.cos((clamped * Math.PI) / 180);
}

/**
 * Forward projection from world pixel offset `(dxWorld, dyWorld)` relative to camera center
 * into screen coordinates `[sx, sy]` accounting for clockwise map bearing and vertical tilt.
 */
export function worldDeltaToScreen(
  dxWorld: number,
  dyWorld: number,
  w: number,
  h: number,
  bearingDeg: number,
  tiltDeg: number
): [number, number] {
  if (bearingDeg === 0 && tiltDeg === 0) {
    return [w / 2 + dxWorld, h / 2 + dyWorld];
  }
  const rad = (bearingDeg * Math.PI) / 180;
  const cosB = Math.cos(rad);
  const sinB = Math.sin(rad);
  // Rotate by -bearing so camera facing +90° (East) places East points UP (-Y on screen)
  const rx = dxWorld * cosB + dyWorld * sinB;
  const ry = -dxWorld * sinB + dyWorld * cosB;
  const tiltScale = getTiltScale(tiltDeg);
  return [w / 2 + rx, h / 2 + ry * tiltScale];
}

/**
 * Exact analytical inverse of `worldDeltaToScreen`.
 * Converts a screen offset `(screenDx, screenDy)` relative to viewport center (or a screen drag delta)
 * into the corresponding Web Mercator world pixel delta `[dxWorld, dyWorld]`.
 */
export function screenOffsetToWorldDelta(
  screenDx: number,
  screenDy: number,
  bearingDeg: number,
  tiltDeg: number
): [number, number] {
  if (bearingDeg === 0 && tiltDeg === 0) {
    return [screenDx, screenDy];
  }
  const tiltScale = Math.max(0.5, getTiltScale(tiltDeg));
  const rx = screenDx;
  const ry = screenDy / tiltScale;
  const rad = (bearingDeg * Math.PI) / 180;
  const cosB = Math.cos(rad);
  const sinB = Math.sin(rad);
  return [rx * cosB - ry * sinB, rx * sinB + ry * cosB];
}

/**
 * Pans the camera by a raw screen finger/mouse drag delta `(dxScreen, dyScreen)` so the exact
 * geographic coordinate under the finger stays pinned 1:1 even when rotated or tilted.
 */
export function panCameraByScreenDelta(
  pose: MapCameraPose,
  dxScreen: number,
  dyScreen: number,
  allowGlobal = false
): MapCameraPose {
  if (!Number.isFinite(dxScreen) || !Number.isFinite(dyScreen)) return pose;
  const [dwX, dwY] = screenOffsetToWorldDelta(-dxScreen, -dyScreen, pose.bearing, pose.tilt);
  const nextWx = lngToWorldX(pose.lng, pose.zoom) + dwX;
  const nextWy = latToWorldY(pose.lat, pose.zoom) + dwY;
  return {
    ...pose,
    lng: clampLng(worldXToLng(nextWx, pose.zoom), allowGlobal),
    lat: clampLat(worldYToLat(nextWy, pose.zoom), allowGlobal)
  };
}

/**
 * Simultaneously applies zoom, bearing, and tilt while keeping the exact geographic point
 * currently beneath `(anchorX, anchorY)` pinned right beneath `(anchorX, anchorY)`.
 */
export function transformCameraAroundAnchor(
  pose: MapCameraPose,
  nextZoomRaw: number,
  nextBearingRaw: number,
  nextTiltRaw: number,
  anchorX: number,
  anchorY: number,
  w: number,
  h: number,
  allowGlobal = false
): MapCameraPose {
  const nextZoom = clampZoom(nextZoomRaw);
  const nextBearing = normalizeBearing(nextBearingRaw);
  const nextTilt = clampTilt(nextTiltRaw);

  const offX = anchorX - w / 2;
  const offY = anchorY - h / 2;

  // World coordinate under anchor BEFORE transform (at old zoom)
  const [oldDwX, oldDwY] = screenOffsetToWorldDelta(offX, offY, pose.bearing, pose.tilt);
  const anchorWxOld = lngToWorldX(pose.lng, pose.zoom) + oldDwX;
  const anchorWyOld = latToWorldY(pose.lat, pose.zoom) + oldDwY;

  // Scale anchor world coordinate to new zoom
  const scale = Math.pow(2, nextZoom - pose.zoom);
  const anchorWxNew = anchorWxOld * scale;
  const anchorWyNew = anchorWyOld * scale;

  // World offset from NEW center to anchor AFTER transform
  const [newDwX, newDwY] = screenOffsetToWorldDelta(offX, offY, nextBearing, nextTilt);
  const nextCenterWx = anchorWxNew - newDwX;
  const nextCenterWy = anchorWyNew - newDwY;

  return {
    lat: clampLat(worldYToLat(nextCenterWy, nextZoom), allowGlobal),
    lng: clampLng(worldXToLng(nextCenterWx, nextZoom), allowGlobal),
    zoom: nextZoom,
    bearing: nextBearing,
    tilt: nextTilt
  };
}

/** Appends a pointer position sample and prunes entries older than the velocity smoothing window. */
export function recordVelocitySample(
  samples: VelocitySample[],
  x: number,
  y: number,
  ts: number
): void {
  samples.push({ x, y, ts });
  const cutoff = ts - MAP_CAMERA_LIMITS.velocityWindowMs;
  while (samples.length > 2 && samples[0].ts < cutoff) {
    samples.shift();
  }
  if (samples.length > 12) {
    samples.splice(0, samples.length - 12);
  }
}

/**
 * Computes damped release velocity (px/ms) for natural 1-finger flick inertia.
 * Returns `{ vx: 0, vy: 0 }` if the finger paused before release or moved too slowly.
 */
export function computeReleaseVelocity(
  samples: VelocitySample[],
  releaseTs: number
): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const last = samples[samples.length - 1];
  if (releaseTs - last.ts > MAP_CAMERA_LIMITS.velocityStaleGapMs) {
    return { vx: 0, vy: 0 };
  }
  const cutoff = last.ts - MAP_CAMERA_LIMITS.velocityWindowMs;
  let first = samples[0];
  for (let i = 0; i < samples.length - 1; i++) {
    if (samples[i].ts >= cutoff) {
      first = samples[i];
      break;
    }
  }
  const dt = last.ts - first.ts;
  if (dt < 8) return { vx: 0, vy: 0 };

  let vx = (last.x - first.x) / dt;
  let vy = (last.y - first.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (!Number.isFinite(speed) || speed < MAP_CAMERA_LIMITS.minFlingSpeedPxPerMs) {
    return { vx: 0, vy: 0 };
  }
  if (speed > MAP_CAMERA_LIMITS.maxFlingSpeedPxPerMs) {
    const k = MAP_CAMERA_LIMITS.maxFlingSpeedPxPerMs / speed;
    vx *= k;
    vy *= k;
  }
  return { vx, vy };
}

/** Advances flick inertia by `dtMs` using frame-rate-independent exponential friction. */
export function stepInertiaVelocity(
  vx: number,
  vy: number,
  dtMs: number,
  frictionPerFrame: number = MAP_CAMERA_LIMITS.inertiaFrictionPerFrame
): { vx: number; vy: number; dx: number; dy: number; done: boolean } {
  const safeDt = Math.max(1, Math.min(48, dtMs));
  const frames = safeDt / 16.6667;
  const decay = Math.pow(frictionPerFrame, frames);
  const dx = vx * safeDt;
  const dy = vy * safeDt;
  const nextVx = vx * decay;
  const nextVy = vy * decay;
  const nextSpeed = Math.hypot(nextVx, nextVy);
  if (!Number.isFinite(nextSpeed) || nextSpeed < MAP_CAMERA_LIMITS.stopFlingSpeedPxPerMs) {
    return { vx: 0, vy: 0, dx, dy, done: true };
  }
  return { vx: nextVx, vy: nextVy, dx, dy, done: false };
}

export type MapPerfTier = "desktop" | "mobile_standard" | "mobile_low_end";

export interface DevicePerfEnv {
  userAgent?: string;
  coarsePointer?: boolean;
  viewportWidth?: number;
  maxTouchPoints?: number;
  hasNativeAndroidBridge?: boolean;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
}

export interface MapPerfProfile {
  tier: MapPerfTier;
  isMobile: boolean;
  maxDpr: number;
  tileCacheLimit: number;
  trimMemoryTileLimit: number;
  maxConcurrentTileFetches: number;
  tilePadIdle: number;
  tilePadInteracting: number;
  routeMinStepPxIdle: number;
  routeMinStepPxInteracting: number;
  disableCanvasShadows: boolean;
  deferSecondaryLabelsDuringGesture: boolean;
  deferTileFetchesDuringFastPan: boolean;
  max3DBuildings: number;
  buildingFetchDebounceMs: number;
  bootOverpassDelayMs: number;
}

const MOBILE_UA_RE = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;

/**
 * Distinguishes mobile touch devices / Android WebView from desktop/laptop browsers so
 * aggressive mobile performance budgets never alter working desktop rendering or controls.
 */
export function detectIsMobileTouchDevice(env: DevicePerfEnv): boolean {
  if (env.hasNativeAndroidBridge) return true;
  if (env.userAgent && MOBILE_UA_RE.test(env.userAgent)) return true;
  const width = typeof env.viewportWidth === "number" && env.viewportWidth > 0 ? env.viewportWidth : 1280;
  if (env.coarsePointer && width <= 1024) return true;
  if (typeof env.maxTouchPoints === "number" && env.maxTouchPoints > 1 && width <= 768) return true;
  return false;
}

/**
 * Resolves device-adaptive rendering and memory budgets.
 * Desktop laptops/PCs keep full fidelity (DPR <= 2, 220 tiles, 12 fetches, full route vertices).
 * Mobile phones — especially 4 GB / budget 8-core Android handsets — receive tuned pixel/RAM caps.
 */
export function resolveMapPerfProfile(env: DevicePerfEnv): MapPerfProfile {
  const isMobile = detectIsMobileTouchDevice(env);
  const cores = env.hardwareConcurrency;
  const mem = env.deviceMemoryGb;

  if (!isMobile) {
    const isConstrainedDesktop =
      (typeof cores === "number" && cores > 0 && cores <= 4) ||
      (typeof mem === "number" && mem > 0 && mem <= 3);
    return {
      tier: "desktop",
      isMobile: false,
      maxDpr: isConstrainedDesktop ? 1.5 : 2,
      tileCacheLimit: isConstrainedDesktop ? 130 : 220,
      trimMemoryTileLimit: 96,
      maxConcurrentTileFetches: 12,
      tilePadIdle: 1,
      tilePadInteracting: 1,
      routeMinStepPxIdle: 0,
      routeMinStepPxInteracting: 0,
      disableCanvasShadows: false,
      deferSecondaryLabelsDuringGesture: false,
      deferTileFetchesDuringFastPan: false,
      max3DBuildings: Number.POSITIVE_INFINITY,
      buildingFetchDebounceMs: 200,
      bootOverpassDelayMs: 0
    };
  }

  // Note: many budget Android phones ship with 8 low-power ARM cores and 4 GB RAM.
  const isLowEndMobile =
    (typeof cores === "number" && cores > 0 && cores <= 4) ||
    (typeof mem === "number" && mem > 0 && mem <= 4);

  if (isLowEndMobile) {
    return {
      tier: "mobile_low_end",
      isMobile: true,
      maxDpr: 1.25,
      tileCacheLimit: 72,
      trimMemoryTileLimit: 24,
      maxConcurrentTileFetches: 4,
      tilePadIdle: 0.15,
      tilePadInteracting: 0.0,
      routeMinStepPxIdle: 2.0,
      routeMinStepPxInteracting: 4.5,
      disableCanvasShadows: true,
      deferSecondaryLabelsDuringGesture: true,
      deferTileFetchesDuringFastPan: true,
      max3DBuildings: 75,
      buildingFetchDebounceMs: 600,
      bootOverpassDelayMs: 3500
    };
  }

  return {
    tier: "mobile_standard",
    isMobile: true,
    maxDpr: 1.5,
    tileCacheLimit: 104,
    trimMemoryTileLimit: 36,
    maxConcurrentTileFetches: 6,
    tilePadIdle: 0.25,
    tilePadInteracting: 0.1,
    routeMinStepPxIdle: 1.5,
    routeMinStepPxInteracting: 3.5,
    disableCanvasShadows: true,
    deferSecondaryLabelsDuringGesture: true,
    deferTileFetchesDuringFastPan: true,
    max3DBuildings: 140,
    buildingFetchDebounceMs: 500,
    bootOverpassDelayMs: 2800
  };
}

/**
 * Adaptive DPR cap to protect frame rate and GPU memory on lower-end Android WebViews.
 * Desktop keeps up to 2.0x (1.5x when <= 4 cores or <= 3 GB RAM).
 * Mobile phones cap at 1.25x (low-end / <= 4 GB RAM) or 1.5x (standard mobile).
 */
export function getAdaptiveCanvasDpr(
  rawDpr: number,
  hardwareConcurrency?: number,
  deviceMemoryGb?: number,
  isMobile = false
): number {
  const base = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  const profile = resolveMapPerfProfile({
    coarsePointer: isMobile,
    viewportWidth: isMobile ? 390 : 1280,
    hardwareConcurrency,
    deviceMemoryGb
  });
  return Math.max(1, Math.min(profile.maxDpr, base));
}

/** Recommended LRU decoded tile cache size based on device form factor and memory/CPU tier. */
export function getAdaptiveTileCacheLimit(
  hardwareConcurrency?: number,
  deviceMemoryGb?: number,
  isMobile = false
): number {
  const profile = resolveMapPerfProfile({
    coarsePointer: isMobile,
    viewportWidth: isMobile ? 390 : 1280,
    hardwareConcurrency,
    deviceMemoryGb
  });
  return profile.tileCacheLimit;
}

export interface PrecomputedMercatorPolyline {
  /** Interleaved normalized [0..1] Web Mercator coordinates: [mx0, my0, mx1, my1, ...] */
  xy: Float64Array;
  count: number;
  minMx: number;
  maxMx: number;
  minMy: number;
  maxMy: number;
  midMx: number;
  midMy: number;
}

/**
 * Precomputes normalized Web Mercator [0..1] positions ONCE when geometry loads,
 * eliminating thousands of per-frame Math.log(Math.tan(...)) transcendental calls.
 * Supports `[lng, lat]` (default GeoJSON order) and `[lat, lng]` coordinate tuples.
 */
export function precomputeMercatorPolyline(
  coords: [number, number][],
  coordOrder: "lng_lat" | "lat_lng" = "lng_lat"
): PrecomputedMercatorPolyline {
  const count = coords.length;
  const xy = new Float64Array(count * 2);
  let minMx = Number.POSITIVE_INFINITY;
  let maxMx = Number.NEGATIVE_INFINITY;
  let minMy = Number.POSITIVE_INFINITY;
  let maxMy = Number.NEGATIVE_INFINITY;
  const latFirst = coordOrder === "lat_lng";

  for (let i = 0; i < count; i++) {
    const lo = latFirst ? coords[i][1] : coords[i][0];
    const laRaw = latFirst ? coords[i][0] : coords[i][1];
    const la = Math.max(-85.0511, Math.min(85.0511, laRaw));
    const mx = (lo + 180) / 360;
    const rad = (la * Math.PI) / 180;
    const my = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) * 0.5;
    xy[i * 2] = mx;
    xy[i * 2 + 1] = my;
    if (mx < minMx) minMx = mx;
    if (mx > maxMx) maxMx = mx;
    if (my < minMy) minMy = my;
    if (my > maxMy) maxMy = my;
  }

  const midIdx = Math.floor(count / 2);
  return {
    xy,
    count,
    minMx,
    maxMx,
    minMy,
    maxMy,
    midMx: count > 0 ? xy[midIdx * 2] : 0,
    midMy: count > 0 ? xy[midIdx * 2 + 1] : 0
  };
}

export interface ViewportDegreeBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * Computes a conservative WGS84 bounding box covering the visible canvas (even when rotated or tilted)
 * so off-screen markers, buildings, and features can be rejected in 4 float comparisons per frame.
 */
export function computeViewportBoundsDegrees(
  lat: number,
  lng: number,
  zoom: number,
  w: number,
  h: number,
  bearingDeg: number,
  tiltDeg: number,
  padPx = 110
): ViewportDegreeBounds {
  const worldSize = 256 * Math.pow(2, zoom);
  const tiltScale = tiltDeg > 0 ? Math.max(0.5, getTiltScale(tiltDeg)) : 1;
  const effHalfH = (h * 0.5) / tiltScale + padPx;
  const effHalfW = w * 0.5 + padPx;
  const spanX = bearingDeg === 0 ? effHalfW : Math.hypot(effHalfW, effHalfH);
  const spanY = bearingDeg === 0 ? effHalfH : spanX;
  const degPerPxLng = 360 / worldSize;
  const degPerPxLat = degPerPxLng * Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const halfLng = spanX * degPerPxLng;
  const halfLat = spanY * degPerPxLat;
  return {
    minLat: lat - halfLat,
    maxLat: lat + halfLat,
    minLng: lng - halfLng,
    maxLng: lng + halfLng
  };
}

/**
 * Projects a precomputed Web Mercator polyline into screen coordinates with optional
 * screen-space vertex decimation (`minStepPx`). Always preserves the exact first & last vertices.
 * Writes interleaved `[sx0, sy0, sx1, sy1, ...]` into `outBuf` and returns vertex count written.
 */
export function projectDecimatedPolyline(
  poly: PrecomputedMercatorPolyline,
  worldSize: number,
  camWx: number,
  camWy: number,
  w: number,
  h: number,
  bearingDeg: number,
  tiltDeg: number,
  minStepPx: number,
  outBuf: Float32Array,
  cullPadPx = 40
): number {
  const count = poly.count;
  if (count < 2) return 0;

  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const xy = poly.xy;
  const isFlatNorth = bearingDeg === 0 && tiltDeg === 0;

  // Fast AABB reject when North-up & flat (skip completely off-screen routes in O(1))
  if (isFlatNorth) {
    const pad = cullPadPx;
    const boxLeft = halfW + (poly.minMx * worldSize - camWx);
    const boxRight = halfW + (poly.maxMx * worldSize - camWx);
    const boxTop = halfH + (poly.minMy * worldSize - camWy);
    const boxBottom = halfH + (poly.maxMy * worldSize - camWy);
    if (boxRight < -pad || boxLeft > w + pad || boxBottom < -pad || boxTop > h + pad) {
      return 0;
    }
  } else {
    const tiltScaleSafe = tiltDeg > 0 ? Math.max(0.5, getTiltScale(tiltDeg)) : 1;
    const maxRadius = Math.hypot(halfW, halfH / tiltScaleSafe) + cullPadPx;
    const midDx = (poly.minMx + poly.maxMx) * 0.5 * worldSize - camWx;
    const midDy = (poly.minMy + poly.maxMy) * 0.5 * worldSize - camWy;
    const halfBoxDiag =
      Math.hypot(poly.maxMx - poly.minMx, poly.maxMy - poly.minMy) * 0.5 * worldSize;
    if (Math.hypot(midDx, midDy) > maxRadius + halfBoxDiag) {
      return 0;
    }
  }

  const minStepSq = minStepPx > 0 ? minStepPx * minStepPx : 0;
  const rad = isFlatNorth ? 0 : (bearingDeg * Math.PI) / 180;
  const cosB = isFlatNorth ? 1 : Math.cos(rad);
  const sinB = isFlatNorth ? 0 : Math.sin(rad);
  const tiltScale = tiltDeg === 0 ? 1 : getTiltScale(tiltDeg);

  let outCount = 0;
  let lastSx = 0;
  let lastSy = 0;
  const maxVerts = outBuf.length >> 1;

  for (let i = 0; i < count && outCount < maxVerts; i++) {
    const dxW = xy[i * 2] * worldSize - camWx;
    const dyW = xy[i * 2 + 1] * worldSize - camWy;
    let sx: number;
    let sy: number;
    if (isFlatNorth) {
      sx = halfW + dxW;
      sy = halfH + dyW;
    } else {
      sx = halfW + (dxW * cosB + dyW * sinB);
      sy = halfH + (-dxW * sinB + dyW * cosB) * tiltScale;
    }

    if (i === 0 || i === count - 1 || minStepSq === 0) {
      outBuf[outCount * 2] = sx;
      outBuf[outCount * 2 + 1] = sy;
      lastSx = sx;
      lastSy = sy;
      outCount += 1;
    } else {
      const ddx = sx - lastSx;
      const ddy = sy - lastSy;
      if (ddx * ddx + ddy * ddy >= minStepSq) {
        outBuf[outCount * 2] = sx;
        outBuf[outCount * 2 + 1] = sy;
        lastSx = sx;
        lastSy = sy;
        outCount += 1;
      }
    }
  }
  return outCount;
}

/** Moves an existing Map entry to most-recently-used position (tail of insertion order). */
export function touchLruEntry<K, V>(cache: Map<K, V>, key: K, value: V): void {
  cache.delete(key);
  cache.set(key, value);
}

/** Evicts oldest entries from an insertion-ordered Map until size <= maxEntries. */
export function pruneLruCache<K, V>(
  cache: Map<K, V>,
  maxEntries: number,
  onEvict?: (value: V, key: K) => void
): number {
  const limit = Math.max(16, Math.floor(maxEntries));
  let evicted = 0;
  while (cache.size > limit) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    const key = oldest.value;
    const val = cache.get(key);
    cache.delete(key);
    if (val !== undefined && onEvict) {
      onEvict(val, key);
    }
    evicted += 1;
  }
  return evicted;
}

const FAILED_TILE_BACKOFF_MS = [8_000, 20_000, 45_000] as const;

/** Exponential backoff decision for retrying a previously failed basemap tile. */
export function shouldRetryFailedTile(
  failedAtMs: number,
  retryCount: number,
  nowMs: number
): boolean {
  if (retryCount >= FAILED_TILE_BACKOFF_MS.length) return false;
  if (!Number.isFinite(failedAtMs) || failedAtMs <= 0) return false;
  const waitMs = FAILED_TILE_BACKOFF_MS[Math.max(0, retryCount)];
  return nowMs - failedAtMs >= waitMs;
}
