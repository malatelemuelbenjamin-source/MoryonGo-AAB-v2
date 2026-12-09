import {
  MANIWAYA_ISLAND,
  MARINDUQUE_COASTLINE,
  TRES_REYES
} from "../constants/marinduque";
import type {
  HeatVisionPrefs,
  HeatVisionResolvedSample,
  HeatVisionTappedPoint,
  HeatVisionThresholdsConfig
} from "../types/heatVision";
import type { MunicipalityName } from "../types/weather";
import {
  computeIdwScalar,
  interpolateHeatVisionRgb,
  isValidTemperatureC
} from "../services/heatVisionEngine";
import { MARINDUQUE_MUNICIPALITY_COORDS } from "../services/weatherValidation";
import { latToWorldY, lngToWorldX, worldYToLat } from "./geoMath";
import {
  getTiltScale,
  precomputeMercatorPolyline,
  worldDeltaToScreen
} from "./mapCameraMath";

const MAIN_CLIP_POLY = precomputeMercatorPolyline(MARINDUQUE_COASTLINE, "lng_lat");
const MANIWAYA_CLIP_POLY = precomputeMercatorPolyline(MANIWAYA_ISLAND, "lng_lat");

const GRID_MIN_MX = Math.min(MAIN_CLIP_POLY.minMx, MANIWAYA_CLIP_POLY.minMx) - 0.00004;
const GRID_MAX_MX = Math.max(MAIN_CLIP_POLY.maxMx, MANIWAYA_CLIP_POLY.maxMx) + 0.00004;
const GRID_MIN_MY = Math.min(MAIN_CLIP_POLY.minMy, MANIWAYA_CLIP_POLY.minMy) - 0.00004;
const GRID_MAX_MY = Math.max(MAIN_CLIP_POLY.maxMy, MANIWAYA_CLIP_POLY.maxMy) + 0.00004;

const HEAT_GRID_COLS = 64;
const HEAT_GRID_ROWS = 64;

interface CachedHeatGrid {
  signature: string;
  canvas: HTMLCanvasElement;
}

let cachedGrid: CachedHeatGrid | null = null;

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function disposeHeatVisionCache(): void {
  if (cachedGrid) {
    cachedGrid.canvas.width = 0;
    cachedGrid.canvas.height = 0;
    cachedGrid = null;
  }
}

function getOrBuildHeatGridCanvas(
  activeCells: Array<{
    name: MunicipalityName;
    lat: number;
    lng: number;
    value: number;
  }>,
  thresholds: HeatVisionThresholdsConfig
): HTMLCanvasElement | null {
  if (typeof document === "undefined" || activeCells.length === 0) return null;

  const sig = `${thresholds.configId}|${HEAT_GRID_COLS}x${HEAT_GRID_ROWS}|${activeCells
    .map((c) => `${c.name}:${c.value.toFixed(2)}`)
    .join(",")}`;

  if (cachedGrid && cachedGrid.signature === sig) {
    return cachedGrid.canvas;
  }

  const canvas = cachedGrid?.canvas ?? document.createElement("canvas");
  canvas.width = HEAT_GRID_COLS;
  canvas.height = HEAT_GRID_ROWS;
  const gCtx = canvas.getContext("2d");
  if (!gCtx) return null;

  const imgData = gCtx.createImageData(HEAT_GRID_COLS, HEAT_GRID_ROWS);
  const data = imgData.data;

  const idwPoints = activeCells.map((c) => ({
    lat: c.lat,
    lng: c.lng,
    value: c.value
  }));

  const spanMx = GRID_MAX_MX - GRID_MIN_MX;
  const spanMy = GRID_MAX_MY - GRID_MIN_MY;

  for (let row = 0; row < HEAT_GRID_ROWS; row++) {
    const myNorm = GRID_MIN_MY + ((row + 0.5) / HEAT_GRID_ROWS) * spanMy;
    const lat = worldYToLat(myNorm * 256, 0);
    for (let col = 0; col < HEAT_GRID_COLS; col++) {
      const mxNorm = GRID_MIN_MX + ((col + 0.5) / HEAT_GRID_COLS) * spanMx;
      const lng = mxNorm * 360 - 180;

      const tempC = computeIdwScalar(lat, lng, idwPoints, 2);
      const rgb = interpolateHeatVisionRgb(tempC, thresholds);
      const idx = (row * HEAT_GRID_COLS + col) * 4;
      if (rgb) {
        data[idx] = rgb[0];
        data[idx + 1] = rgb[1];
        data[idx + 2] = rgb[2];
        data[idx + 3] = 255;
      } else {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
      }
    }
  }

  gCtx.putImageData(imgData, 0, 0);
  cachedGrid = { signature: sig, canvas };
  return canvas;
}

export interface DrawHeatVisionParams {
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
  heatVisionPrefs: HeatVisionPrefs;
  heatVisionSamples: Partial<Record<MunicipalityName, HeatVisionResolvedSample>>;
  heatVisionThresholds: HeatVisionThresholdsConfig;
  /** Optional subtle thermal halo rings on municipal centers (used cleanly in Portal/low-clutter views). */
  showMunicipalHalos?: boolean;
}

/**
 * Renders the MoryonGo HeatVision geographic temperature intensity heatmap
 * clipped strictly to Marinduque's coastline boundaries (main island, Maniwaya, Tres Reyes).
 *
 * Uses cached IDW grid projection in Web Mercator space (0 per-frame IDW loops during pan/zoom)
 * and renders strictly BELOW roads, boundaries, labels, routes, and pins.
 */
export function drawHeatVisionOverlay(params: DrawHeatVisionParams): void {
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
    heatVisionPrefs,
    heatVisionSamples,
    heatVisionThresholds,
    showMunicipalHalos = true
  } = params;

  if (!heatVisionPrefs.enabled) return;

  const activeCells: Array<{
    name: MunicipalityName;
    lat: number;
    lng: number;
    value: number;
    hexColor: string;
  }> = [];

  for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
    const sample = heatVisionSamples[def.name];
    if (!sample || !sample.isAvailable || !isValidTemperatureC(sample.activeMetricC)) continue;
    activeCells.push({
      name: def.name,
      lat: def.lat,
      lng: def.lng,
      value: sample.activeMetricC,
      hexColor: sample.levelDef?.hexColor ?? "#FF9800"
    });
  }

  // Strictly suppress overlay when no validated temperature values exist
  if (activeCells.length === 0) return;

  const gridCanvas = getOrBuildHeatGridCanvas(activeCells, heatVisionThresholds);
  if (!gridCanvas) return;

  const darkMult = isDarkSurface ? 0.86 : 1.0;
  const alpha = Math.max(0.12, Math.min(0.86, heatVisionPrefs.opacity * darkMult));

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

  const dx0 = GRID_MIN_MX * worldSize - cx;
  const dy0 = GRID_MIN_MY * worldSize - cy;
  const boxW = (GRID_MAX_MX - GRID_MIN_MX) * worldSize;
  const boxH = (GRID_MAX_MY - GRID_MIN_MY) * worldSize;

  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.save();
  if (bearing === 0 && tilt === 0) {
    ctx.drawImage(gridCanvas, w * 0.5 + dx0, h * 0.5 + dy0, boxW, boxH);
  } else {
    const tiltScale = getTiltScale(tilt);
    ctx.translate(w * 0.5, h * 0.5);
    if (tiltScale !== 1) ctx.scale(1, tiltScale);
    if (bearing !== 0) ctx.rotate((-bearing * Math.PI) / 180);
    ctx.drawImage(gridCanvas, dx0, dy0, boxW, boxH);
  }
  ctx.restore();

  // Soft thermal anchor halos around the 6 municipalities inside the island clip (screen space)
  if (showMunicipalHalos) {
    for (const cell of activeCells) {
      const dx = lngToWorldX(cell.lng, zoom) - cx;
      const dy = latToWorldY(cell.lat, zoom) - cy;
      const [sx, sy] = worldDeltaToScreen(dx, dy, w, h, bearing, tilt);
      const rad = Math.max(18, Math.min(48, Math.pow(2, zoom - 9.5) * 20));
      const rg = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
      rg.addColorStop(0, `${cell.hexColor}55`);
      rg.addColorStop(0.65, `${cell.hexColor}1F`);
      rg.addColorStop(1, `${cell.hexColor}00`);
      ctx.globalAlpha = Math.min(0.85, alpha * 0.92);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  // Subtle warm contour edge along coastline so thermal layer reads crisply against ocean
  ctx.save();
  ctx.beginPath();
  tracePrecomputed(MAIN_CLIP_POLY);
  tracePrecomputed(MANIWAYA_CLIP_POLY);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = isDarkSurface
    ? `rgba(255, 214, 153, ${(alpha * 0.42).toFixed(3)})`
    : `rgba(180, 64, 14, ${(alpha * 0.34).toFixed(3)})`;
  ctx.stroke();
  ctx.restore();
}

export function drawHeatVisionTappedMarker(params: {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  cx: number;
  cy: number;
  zoom: number;
  bearing: number;
  tilt: number;
  heatVisionPrefs: HeatVisionPrefs;
  tappedPoint: HeatVisionTappedPoint | null;
  activeSample: HeatVisionResolvedSample | null;
}): void {
  const {
    ctx,
    w,
    h,
    cx,
    cy,
    zoom,
    bearing,
    tilt,
    heatVisionPrefs,
    tappedPoint,
    activeSample
  } = params;

  if (!heatVisionPrefs.enabled || heatVisionPrefs.focusTarget !== "tapped" || !tappedPoint) {
    return;
  }

  const dx = lngToWorldX(tappedPoint.lng, zoom) - cx;
  const dy = latToWorldY(tappedPoint.lat, zoom) - cy;
  const [sx, sy] = worldDeltaToScreen(dx, dy, w, h, bearing, tilt);
  if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) return;

  const badgeColor = activeSample?.levelDef?.hexColor ?? "#FF9800";
  const tempText =
    activeSample?.isAvailable && activeSample.activeMetricC !== null
      ? `${activeSample.activeMetricC.toFixed(1)}°C`
      : "—";

  ctx.save();
  // Outer ring + dot
  ctx.beginPath();
  ctx.arc(sx, sy, 10, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = badgeColor;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();

  // Compact readout pill above pin (WebView-safe rounded rect path)
  ctx.font = "700 11px system-ui, -apple-system, sans-serif";
  const tw = ctx.measureText(tempText).width;
  const pw = tw + 14;
  const ph = 20;
  const px = sx - pw * 0.5;
  const py = sy - 34;

  traceRoundedRect(ctx, px, py, pw, ph, 6);
  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = badgeColor;
  ctx.stroke();

  ctx.fillStyle = "#F8FAFC";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tempText, sx, py + ph * 0.5 + 0.5);
  ctx.restore();
}
