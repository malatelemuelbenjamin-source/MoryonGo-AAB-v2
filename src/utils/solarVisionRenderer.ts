import {
  MANIWAYA_ISLAND,
  MARINDUQUE_COASTLINE,
  TRES_REYES
} from "../constants/marinduque";
import type { SolarResolvedSample, SolarVisionPrefs } from "../types/solarVision";
import type { MunicipalityName } from "../types/weather";
import { MARINDUQUE_MUNICIPALITY_COORDS } from "../services/weatherValidation";
import { getSolarIntensityOverlayColor } from "../services/solarVisionValidation";
import {
  latToWorldY,
  lngToWorldX
} from "./geoMath";
import {
  precomputeMercatorPolyline,
  worldDeltaToScreen
} from "./mapCameraMath";

const MAIN_CLIP_POLY = precomputeMercatorPolyline(MARINDUQUE_COASTLINE, "lng_lat");
const MANIWAYA_CLIP_POLY = precomputeMercatorPolyline(MANIWAYA_ISLAND, "lng_lat");

export interface DrawSolarVisionParams {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  cx: number;
  cy: number;
  zoom: number;
  bearing: number;
  tilt: number;
  worldSize: number;
  isDarkSurface: boolean;
  isMobileGesture: boolean;
  solarPrefs: SolarVisionPrefs;
  solarSamples: Partial<Record<MunicipalityName, SolarResolvedSample>>;
}

/**
 * Renders the MoryonGo SolarVision transparent orange-yellow solar irradiance heatmap
 * clipped strictly to Marinduque's coastline boundaries.
 *
 * Drawn strictly BELOW roads, municipal boundaries, street names, landmarks, routes,
 * fare pins, and GPS markers so map readability is preserved at all zoom levels.
 */
export function drawSolarVisionOverlay(params: DrawSolarVisionParams): void {
  const {
    ctx,
    w,
    h,
    cx,
    cy,
    zoom,
    bearing,
    tilt,
    worldSize,
    isDarkSurface,
    isMobileGesture,
    solarPrefs,
    solarSamples
  } = params;

  if (!solarPrefs.enabled) return;

  const activeCells: Array<{
    name: MunicipalityName;
    lat: number;
    lng: number;
    ghiWm2: number;
    r: number;
    g: number;
    b: number;
    alpha: number;
  }> = [];

  for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
    const sample = solarSamples[def.name];
    if (!sample || !sample.isAvailable || sample.ghiWm2 === null) continue;
    const color = getSolarIntensityOverlayColor({
      ghiWm2: sample.ghiWm2,
      solarElevationDeg: sample.position.solarElevationDeg,
      condition: sample.condition,
      opacity: solarPrefs.opacity,
      autoHideAtNight: solarPrefs.autoHideAtNight
    });
    if (color.alpha <= 0.005) continue;
    activeCells.push({
      name: def.name,
      lat: def.lat,
      lng: def.lng,
      ghiWm2: sample.ghiWm2,
      r: color.r,
      g: color.g,
      b: color.b,
      alpha: color.alpha
    });
  }

  // Strictly suppress daytime yellow/orange wash at night or when solar data is unavailable
  if (activeCells.length === 0) return;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumA = 0;
  for (const c of activeCells) {
    sumR += c.r;
    sumG += c.g;
    sumB += c.b;
    sumA += c.alpha;
  }
  const n = activeCells.length;
  const meanR = Math.round(sumR / n);
  const meanG = Math.round(sumG / n);
  const meanB = Math.round(sumB / n);
  const meanA = sumA / n;

  // Slightly soften alpha on dark/satellite basemaps so contrast stays balanced
  const darkMult = isDarkSurface ? 0.86 : 1.0;

  ctx.save();
  ctx.beginPath();

  const tracePrecomputed = (poly: typeof MAIN_CLIP_POLY) => {
    for (let i = 0; i < poly.count; i++) {
      const dx = poly.xy[i * 2] * worldSize - cx;
      const dy = poly.xy[i * 2 + 1] * worldSize - cy;
      const [sx, sy] = worldDeltaToScreen(dx, dy, w, h, bearing, tilt);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
  };

  tracePrecomputed(MAIN_CLIP_POLY);
  tracePrecomputed(MANIWAYA_CLIP_POLY);

  const tresR = Math.max(3.5, Math.min(18, Math.pow(2, zoom - 10) * 2.2));
  for (const [lo, la] of TRES_REYES) {
    const dx = lngToWorldX(lo, zoom) - cx;
    const dy = latToWorldY(la, zoom) - cy;
    const [sx, sy] = worldDeltaToScreen(dx, dy, w, h, bearing, tilt);
    ctx.moveTo(sx + tresR, sy);
    ctx.arc(sx, sy, tresR, 0, Math.PI * 2);
  }

  ctx.clip();

  // 1. Continuous province-wide baseline irradiance tint within valid island boundaries
  ctx.fillStyle = `rgba(${meanR}, ${meanG}, ${meanB}, ${(meanA * 0.52 * darkMult).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);

  // 2. Smooth regional intensity variation across the 6 NWP municipality coordinates
  //    Using radial gradients (~11 km influence radius in pixels) without fabricating street precision
  if (!isMobileGesture || zoom <= 13.5) {
    const pxPerDegLng = (worldSize / 360) * 0.145; // ~15.5 km radius at Marinduque latitude (~13.45°N)
    const radiusPx = Math.max(48, Math.min(Math.max(w, h) * 0.72, pxPerDegLng));
    ctx.globalCompositeOperation = isDarkSurface ? "screen" : "source-over";

    for (const cell of activeCells) {
      const dx = lngToWorldX(cell.lng, zoom) - cx;
      const dy = latToWorldY(cell.lat, zoom) - cy;
      const [sx, sy] = worldDeltaToScreen(dx, dy, w, h, bearing, tilt);

      if (sx < -radiusPx || sx > w + radiusPx || sy < -radiusPx || sy > h + radiusPx) {
        continue;
      }

      const peakA = Math.min(0.46, cell.alpha * 0.56 * darkMult);
      const grad = ctx.createRadialGradient(sx, sy, radiusPx * 0.08, sx, sy, radiusPx);
      grad.addColorStop(0, `rgba(${cell.r}, ${cell.g}, ${cell.b}, ${peakA.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(${cell.r}, ${cell.g}, ${cell.b}, ${(peakA * 0.52).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${cell.r}, ${cell.g}, ${cell.b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
