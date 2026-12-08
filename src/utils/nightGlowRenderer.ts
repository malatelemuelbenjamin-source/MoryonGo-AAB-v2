import type {
  AmbientLightNode,
  LightGlowColorKey,
  NightAnimationIntensity
} from "../types/nightVision";
import type { SunsetAtmosphereState } from "../services/environmentalAnimationEngine";
import { selectVisibleLightsForZoom } from "../services/nightVisionEngine";

const SPRITE_SIZE = 64;

const GLOW_PALETTES: Record<
  LightGlowColorKey,
  { core: string; mid: string; outer: string }
> = {
  // Classic warm sodium vapor town/highway halo
  warm_sodium: {
    core: "rgba(255, 224, 140, 0.92)",
    mid: "rgba(251, 176, 59, 0.36)",
    outer: "rgba(245, 130, 32, 0)"
  },
  // Soft community / barangay / residential ambient glow
  warm_amber: {
    core: "rgba(255, 214, 138, 0.84)",
    mid: "rgba(245, 158, 11, 0.30)",
    outer: "rgba(217, 119, 6, 0)"
  },
  // Public halls, schools, civic plazas
  civic_gold: {
    core: "rgba(254, 240, 178, 0.88)",
    mid: "rgba(250, 204, 21, 0.32)",
    outer: "rgba(202, 138, 4, 0)"
  },
  // Coastal ports, wharves, Balanacan/Buyabod/Cawit harbor lights
  coastal_cyan: {
    core: "rgba(186, 243, 255, 0.86)",
    mid: "rgba(56, 189, 248, 0.30)",
    outer: "rgba(14, 116, 144, 0)"
  },
  // Verified modern LED streetlight / hospital bright warm-white core
  street_led: {
    core: "rgba(255, 251, 235, 0.96)",
    mid: "rgba(253, 224, 132, 0.38)",
    outer: "rgba(245, 158, 11, 0)"
  }
};

let spriteCache: Partial<Record<LightGlowColorKey, HTMLCanvasElement>> | null = null;

function getGlowSprite(colorKey: LightGlowColorKey): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (!spriteCache) spriteCache = {};
  const existing = spriteCache[colorKey];
  if (existing) return existing;

  const off = document.createElement("canvas");
  off.width = SPRITE_SIZE;
  off.height = SPRITE_SIZE;
  const octx = off.getContext("2d");
  if (!octx) return null;

  const pal = GLOW_PALETTES[colorKey];
  const half = SPRITE_SIZE / 2;
  const grad = octx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, pal.core);
  grad.addColorStop(0.28, pal.mid);
  grad.addColorStop(0.68, pal.mid.replace(/0\.\d+\)/, "0.08)"));
  grad.addColorStop(1, pal.outer);

  octx.fillStyle = grad;
  octx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  spriteCache[colorKey] = off;
  return off;
}

export interface DrawNightLightingParams {
  w: number;
  h: number;
  zoom: number;
  nightFactor: number;
  nightBrightness: number;
  allNodes: AmbientLightNode[];
  toScreen: (lng: number, lat: number) => [number, number];
  viewportBounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  isMobile: boolean;
  isLowEnd: boolean;
  isGestureActive: boolean;
  animationsEnabled: boolean;
  animationIntensity: NightAnimationIntensity;
  reducedMotion: boolean;
  nowMs: number;
  /** Subtle atmosphere modulation when cloudy/rainy/foggy night weather is active. */
  weatherCategory?: string | null;
  /** Municipalities currently observing fresh supported rainfall (localizes wet-road light bloom). */
  wetMunicipalities?: ReadonlySet<string> | null;
}

/**
 * Draws the subtle golden-hour / sunset / dusk twilight wash & nighttime brightness adjustment
 * directly over the map tiles without recreating or reloading the map canvas.
 */
export function drawTwilightAtmosphereWash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nightFactor: number,
  nightBrightness: number,
  isSatelliteBase: boolean,
  weatherCategory?: string | null,
  skipTwilightTint = false,
  sunsetState?: SunsetAtmosphereState | null,
  bearingDeg = 0
): void {
  const hasActiveSunset = Boolean(!skipTwilightTint && sunsetState?.isActive);
  if (nightFactor <= 0.005 && !hasActiveSunset) return;

  ctx.save();

  // Golden-hour / sunset / dusk directional wash from the western horizon (left on north-up map)
  if (hasActiveSunset && sunsetState) {
    const satScale = isSatelliteBase ? 0.78 : 1.0;
    const warm = sunsetState.warmGlowStrength;
    const dusk = sunsetState.duskDepth;
    // Rotate west vector (-1, 0) by -bearing so western horizon stays geographically accurate
    const rad = ((-bearingDeg) * Math.PI) / 180;
    const wx = -Math.cos(rad);
    const wy = -Math.sin(rad);
    const x0 = w * 0.5 + wx * w * 0.55;
    const y0 = h * 0.5 + wy * h * 0.55;
    const x1 = w * 0.5 - wx * w * 0.55;
    const y1 = h * 0.5 - wy * h * 0.55;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);

    if (sunsetState.stage === "golden_hour") {
      const a0 = Math.min(0.16, warm * 0.19 * satScale);
      const a1 = Math.min(0.07, warm * 0.08 * satScale);
      grad.addColorStop(0, `rgba(245, 168, 72, ${a0.toFixed(3)})`);
      grad.addColorStop(0.52, `rgba(253, 211, 138, ${a1.toFixed(3)})`);
      grad.addColorStop(1, "rgba(254, 243, 199, 0)");
    } else if (sunsetState.stage === "sunset") {
      const a0 = Math.min(0.21, warm * 0.22 * satScale);
      const a1 = Math.min(0.11, (warm * 0.10 + dusk * 0.05) * satScale);
      const a2 = Math.min(0.18, dusk * 0.20 * satScale);
      grad.addColorStop(0, `rgba(234, 122, 54, ${a0.toFixed(3)})`);
      grad.addColorStop(0.48, `rgba(154, 68, 98, ${a1.toFixed(3)})`);
      grad.addColorStop(1, `rgba(30, 41, 82, ${a2.toFixed(3)})`);
    } else {
      // Civil dusk smoothly settling into Night Vision
      const a0 = Math.min(0.14, warm * 0.18 * satScale);
      const a1 = Math.min(0.12, dusk * 0.13 * satScale);
      const a2 = Math.min(0.20, dusk * 0.22 * satScale);
      grad.addColorStop(0, `rgba(196, 102, 74, ${a0.toFixed(3)})`);
      grad.addColorStop(0.42, `rgba(88, 56, 98, ${a1.toFixed(3)})`);
      grad.addColorStop(1, `rgba(15, 23, 52, ${a2.toFixed(3)})`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Fallback golden-violet twilight wash during transitions when sunsetState is absent
    const twilightStrength = skipTwilightTint ? 0 : Math.sin(nightFactor * Math.PI);
    if (twilightStrength > 0.03) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgba(30, 41, 82, ${(twilightStrength * 0.20).toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(124, 58, 86, ${(twilightStrength * 0.10).toFixed(3)})`);
      grad.addColorStop(1, `rgba(217, 119, 44, ${(twilightStrength * 0.13).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Deep navy nocturnal tint for satellite imagery or lower user brightness settings
  const baseShade = isSatelliteBase ? 0.44 : 0.12;
  const brightDelta = 1.0 - nightBrightness; // positive = darker, negative = brighter
  const navyAlpha = Math.max(0, Math.min(0.62, nightFactor * (baseShade + brightDelta * 0.55)));
  if (navyAlpha > 0.01) {
    ctx.fillStyle = `rgba(8, 17, 32, ${navyAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (brightDelta < -0.02 && nightFactor > 0.25) {
    // Gentle lift when user turns night brightness > 1.0 (keeps map readable, never washed out)
    ctx.fillStyle = `rgba(148, 184, 224, ${(nightFactor * Math.abs(brightDelta) * 0.24).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Real-weather nocturnal atmosphere sync (cloudy/foggy night deepens ambient sky softness)
  if (nightFactor > 0.35 && weatherCategory === "fog") {
    ctx.fillStyle = `rgba(148, 163, 184, ${(nightFactor * 0.12).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (
    nightFactor > 0.35 &&
    (weatherCategory === "cloudy" || weatherCategory === "rain" || weatherCategory === "heavy_rain")
  ) {
    ctx.fillStyle = `rgba(12, 20, 36, ${(nightFactor * 0.10).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

/**
 * Renders pre-cached radial-gradient lighting halos across Marinduque.
 * Drawn ABOVE basemap tiles & building footprints, BELOW active navigation routes, GPS dot,
 * and place labels so nighttime lighting enhances spatial realism without obscuring navigation.
 */
export function drawNightLightingLayer(
  ctx: CanvasRenderingContext2D,
  params: DrawNightLightingParams
): number {
  const {
    w,
    h,
    zoom,
    nightFactor,
    nightBrightness,
    allNodes,
    toScreen,
    viewportBounds,
    isMobile,
    isLowEnd,
    isGestureActive,
    animationsEnabled,
    animationIntensity,
    reducedMotion,
    nowMs,
    weatherCategory,
    wetMunicipalities = null
  } = params;

  if (nightFactor <= 0.04 || !allNodes.length) return 0;

  const visible = selectVisibleLightsForZoom(allNodes, zoom, viewportBounds, {
    isMobile,
    isLowEnd
  });
  if (!visible.length) return 0;

  const zoomScale =
    zoom < 10.5
      ? 0.85
      : zoom < 12.5
        ? 0.95 + (zoom - 10.5) * 0.14
        : zoom < 14.5
          ? 1.23 + (zoom - 12.5) * 0.12
          : Math.min(1.85, 1.47 + (zoom - 14.5) * 0.1);

  const globalFogBoost = weatherCategory === "fog" ? 1.14 : 1.0;

  const canPulse =
    animationsEnabled &&
    animationIntensity !== "off" &&
    !reducedMotion &&
    !isGestureActive;
  const pulseAmp =
    !canPulse ? 0 : animationIntensity === "standard" ? 0.085 : 0.042;
  const tSec = nowMs / 1000;

  // Smooth opacity ramp so lights turn on organically around sunset
  const ramp = Math.pow(Math.min(1, nightFactor), 0.85);
  const brightGain = Math.max(0.7, Math.min(1.25, nightBrightness));

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  let drawn = 0;
  for (const node of visible) {
    const [sx, sy] = toScreen(node.lng, node.lat);
    const isWetMuni = Boolean(wetMunicipalities && wetMunicipalities.has(node.municipality));
    const localBloom = isWetMuni ? 1.14 : globalFogBoost;
    const r = node.baseRadiusPx * zoomScale * localBloom;
    if (sx + r < -8 || sx - r > w + 8 || sy + r < -8 || sy - r > h + 8) continue;

    const sprite = getGlowSprite(node.colorKey);
    if (!sprite) continue;

    // Gentle non-blinking atmospheric breathing (period ~6.5s, calm & realistic)
    const pulse =
      pulseAmp > 0 ? 1 + Math.sin(tSec * 0.96 + node.phaseOffset) * pulseAmp : 1;

    // Keep estimated ambient glows softer than explicitly verified streetlights/facilities
    const baseCap = node.classification === "verified" ? 0.72 : 0.42;
    const wetGain = isWetMuni ? 1.08 : 1.0;
    const alpha = Math.max(
      0.04,
      Math.min(baseCap, node.intensity * ramp * brightGain * pulse * wetGain)
    );

    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, sx - r, sy - r, r * 2, r * 2);
    drawn += 1;
  }

  // Crisp subtle warm-white pinpoint cores for VERIFIED lighting at barangay/street zoom
  if (zoom >= 13.0 && !isGestureActive) {
    ctx.globalCompositeOperation = "source-over";
    for (const node of visible) {
      if (node.classification !== "verified") continue;
      const [sx, sy] = toScreen(node.lng, node.lat);
      if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) continue;

      const coreR = node.clusterCount && node.clusterCount > 1 ? 3.2 : zoom >= 15 ? 2.8 : 2.1;
      ctx.globalAlpha = Math.min(0.95, ramp * 0.92);
      ctx.fillStyle = node.colorKey === "coastal_cyan" ? "#E0F2FE" : "#FFFBEB";
      ctx.beginPath();
      ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle =
        node.colorKey === "coastal_cyan"
          ? "rgba(56,189,248,0.8)"
          : "rgba(245,158,11,0.78)";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }

  ctx.restore();
  return drawn;
}
