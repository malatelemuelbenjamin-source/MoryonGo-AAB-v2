import type {
  AmbientLightNode,
  LightGlowColorKey,
  NightAnimationIntensity
} from "../types/nightVision";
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
}

/**
 * Draws the subtle dusk/dawn twilight wash & nighttime brightness adjustment directly over
 * the map tiles without recreating or reloading the map canvas.
 */
export function drawTwilightAtmosphereWash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nightFactor: number,
  nightBrightness: number,
  isSatelliteBase: boolean,
  weatherCategory?: string | null,
  skipTwilightTint = false
): void {
  if (nightFactor <= 0.005) return;

  ctx.save();

  // Golden-violet sunset transition wash (skipped during sunrise when Sunrise Atmosphere drives the palette)
  const twilightStrength = skipTwilightTint ? 0 : Math.sin(nightFactor * Math.PI);
  if (twilightStrength > 0.03) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgba(30, 41, 82, ${(twilightStrength * 0.24).toFixed(3)})`);
    grad.addColorStop(0.6, `rgba(124, 58, 86, ${(twilightStrength * 0.12).toFixed(3)})`);
    grad.addColorStop(1, `rgba(217, 119, 44, ${(twilightStrength * 0.16).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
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
    weatherCategory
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

  const weatherHaloBoost =
    weatherCategory === "fog"
      ? 1.18
      : weatherCategory === "rain" || weatherCategory === "heavy_rain"
        ? 1.1
        : 1.0;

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
    const r = node.baseRadiusPx * zoomScale * weatherHaloBoost;
    if (sx + r < -8 || sx - r > w + 8 || sy + r < -8 || sy - r > h + 8) continue;

    const sprite = getGlowSprite(node.colorKey);
    if (!sprite) continue;

    // Gentle non-blinking atmospheric breathing (period ~6.5s, calm & realistic)
    const pulse =
      pulseAmp > 0 ? 1 + Math.sin(tSec * 0.96 + node.phaseOffset) * pulseAmp : 1;

    // Keep estimated ambient glows softer than explicitly verified streetlights/facilities
    const baseCap = node.classification === "verified" ? 0.72 : 0.42;
    const alpha = Math.max(
      0.04,
      Math.min(baseCap, node.intensity * ramp * brightGain * pulse)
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
