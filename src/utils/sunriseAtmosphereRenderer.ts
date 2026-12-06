import type { MorningAtmosphereState } from "../types/nightVision";

/**
 * Lightweight, cached offscreen radial glow sprite for the restrained eastern-horizon
 * sunrise halo. Avoids recreating gradients or allocating canvases on every frame so
 * Android WebView memory and GPU usage remain minimal.
 */
const SUN_SPRITE_SIZE = 128;
let sunriseHaloSprite: HTMLCanvasElement | null = null;
let dawnCoreSprite: HTMLCanvasElement | null = null;

function getSunriseHaloSprite(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (sunriseHaloSprite) return sunriseHaloSprite;
  const off = document.createElement("canvas");
  off.width = SUN_SPRITE_SIZE;
  off.height = SUN_SPRITE_SIZE;
  const octx = off.getContext("2d");
  if (!octx) return null;
  const half = SUN_SPRITE_SIZE / 2;
  const grad = octx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, "rgba(255, 232, 168, 0.90)");
  grad.addColorStop(0.28, "rgba(253, 186, 116, 0.42)");
  grad.addColorStop(0.62, "rgba(251, 146, 60, 0.14)");
  grad.addColorStop(1, "rgba(251, 146, 60, 0)");
  octx.fillStyle = grad;
  octx.fillRect(0, 0, SUN_SPRITE_SIZE, SUN_SPRITE_SIZE);
  sunriseHaloSprite = off;
  return off;
}

function getDawnCoreSprite(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (dawnCoreSprite) return dawnCoreSprite;
  const off = document.createElement("canvas");
  off.width = SUN_SPRITE_SIZE;
  off.height = SUN_SPRITE_SIZE;
  const octx = off.getContext("2d");
  if (!octx) return null;
  const half = SUN_SPRITE_SIZE / 2;
  const grad = octx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, "rgba(255, 248, 220, 0.92)");
  grad.addColorStop(0.35, "rgba(254, 215, 130, 0.34)");
  grad.addColorStop(1, "rgba(254, 215, 130, 0)");
  octx.fillStyle = grad;
  octx.fillRect(0, 0, SUN_SPRITE_SIZE, SUN_SPRITE_SIZE);
  dawnCoreSprite = off;
  return off;
}

export function disposeSunriseSprites(): void {
  sunriseHaloSprite = null;
  dawnCoreSprite = null;
}

/**
 * Renders subtle, navigation-safe sunrise illumination & soft morning light directly above
 * the basemap tiles (BELOW roads, routes, stops, markers, GPS dot, and place labels).
 *
 * Strictly restrained alpha caps preserve high contrast on road names, barangay labels,
 * establishment markers, and active navigation lines across clear, cloudy, rainy, and foggy mornings.
 */
export function drawSunriseBaseAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  morning: MorningAtmosphereState,
  options: {
    isSatelliteBase: boolean;
    isLowEnd?: boolean;
    nowMs?: number;
    reducedMotion?: boolean;
    animationsEnabled?: boolean;
  }
): void {
  if (!morning.isActive || w <= 0 || h <= 0) return;

  const {
    stage,
    stageProgress,
    warmGlowStrength,
    softLightStrength,
    sunElevationProgress,
    sunGlowAlpha,
    mistStrength,
    mistSupportedByWeather,
    weatherProfile
  } = morning;

  if (
    warmGlowStrength <= 0.005 &&
    softLightStrength <= 0.005 &&
    sunGlowAlpha <= 0.005 &&
    mistStrength <= 0.005
  ) {
    return;
  }

  const isMutedWx = weatherProfile === "overcast" || weatherProfile === "rainy";
  const satScale = options.isSatelliteBase ? 0.78 : 1.0;
  const lowEndScale = options.isLowEnd ? 0.85 : 1.0;
  const canShimmer =
    Boolean(options.animationsEnabled) && !options.reducedMotion && !options.isLowEnd;
  const shimmer = canShimmer
    ? 1 + Math.sin(((options.nowMs ?? 0) * 0.00055)) * 0.045
    : 1.0;

  ctx.save();

  // 1. Directional east-to-west dawn / sunrise atmosphere wash (east = right edge of north-up map)
  if (warmGlowStrength > 0.01) {
    const wash = ctx.createLinearGradient(w, h * 0.18, 0, h * 0.88);
    if (stage === "pre_sunrise") {
      // Soft indigo-rose early dawn awakening on the eastern horizon (Torrijos / Santa Cruz side)
      const eastA = Math.min(0.22, warmGlowStrength * (isMutedWx ? 0.14 : 0.28) * satScale);
      const midA = Math.min(0.11, warmGlowStrength * 0.14 * satScale);
      const westA = Math.min(0.14, (1 - stageProgress * 0.5) * 0.12 * satScale);
      wash.addColorStop(0, isMutedWx ? `rgba(148, 163, 184, ${eastA.toFixed(3)})` : `rgba(244, 152, 108, ${eastA.toFixed(3)})`);
      wash.addColorStop(0.48, isMutedWx ? `rgba(71, 85, 105, ${midA.toFixed(3)})` : `rgba(139, 92, 126, ${midA.toFixed(3)})`);
      wash.addColorStop(1, `rgba(20, 33, 61, ${westA.toFixed(3)})`);
    } else if (stage === "sunrise") {
      // Warm amber-peach eastern rise softening across the island
      const eastA = Math.min(0.24, warmGlowStrength * (isMutedWx ? 0.10 : 0.25) * satScale * shimmer);
      const midA = Math.min(0.12, warmGlowStrength * (isMutedWx ? 0.06 : 0.12) * satScale);
      const westA = Math.min(0.06, warmGlowStrength * 0.06 * satScale);
      wash.addColorStop(0, isMutedWx ? `rgba(203, 213, 225, ${eastA.toFixed(3)})` : `rgba(253, 186, 116, ${eastA.toFixed(3)})`);
      wash.addColorStop(0.55, isMutedWx ? `rgba(148, 163, 184, ${midA.toFixed(3)})` : `rgba(254, 215, 170, ${midA.toFixed(3)})`);
      wash.addColorStop(1, `rgba(51, 65, 85, ${westA.toFixed(3)})`);
    } else {
      // Early morning: gentle golden tint that never washes out street text
      const eastA = Math.min(0.14, warmGlowStrength * (isMutedWx ? 0.06 : 0.15) * satScale);
      const midA = Math.min(0.07, warmGlowStrength * (isMutedWx ? 0.03 : 0.07) * satScale);
      wash.addColorStop(0, isMutedWx ? `rgba(226, 232, 240, ${eastA.toFixed(3)})` : `rgba(254, 240, 178, ${eastA.toFixed(3)})`);
      wash.addColorStop(0.6, isMutedWx ? `rgba(203, 213, 225, ${midA.toFixed(3)})` : `rgba(255, 247, 214, ${midA.toFixed(3)})`);
      wash.addColorStop(1, "rgba(255, 251, 235, 0)");
    }
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Soft morning light lift (natural low-glare golden illumination, strictly capped)
  if (softLightStrength > 0.01) {
    const liftAlpha = Math.min(
      0.11,
      softLightStrength * (isMutedWx ? 0.045 : 0.095) * satScale * lowEndScale
    );
    ctx.fillStyle = isMutedWx
      ? `rgba(226, 232, 240, ${liftAlpha.toFixed(3)})`
      : `rgba(255, 244, 204, ${liftAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Restrained rising eastern-horizon ambient glow (NEVER a giant decorative sun over the map)
  if (sunGlowAlpha > 0.015 && !isMutedWx) {
    const halo = getSunriseHaloSprite();
    if (halo) {
      // Rises gently along the upper-right (east) edge of the canvas
      const sunX = w * (0.96 - sunElevationProgress * 0.08);
      const sunY = h * (0.42 - sunElevationProgress * 0.28);
      const radius = Math.min(w, h) * (0.34 + sunElevationProgress * 0.14);

      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = Math.min(0.32, sunGlowAlpha * 0.34 * satScale * shimmer);
      ctx.drawImage(halo, sunX - radius, sunY - radius, radius * 2, radius * 2);

      const core = getDawnCoreSprite();
      if (core && !options.isLowEnd && stage !== "pre_sunrise") {
        const coreR = radius * 0.42;
        ctx.globalAlpha = Math.min(0.24, sunGlowAlpha * 0.22 * satScale * shimmer);
        ctx.drawImage(core, sunX - coreR, sunY - coreR, coreR * 2, coreR * 2);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
  }

  // 4. Subtle morning mist — strictly gated on REAL weather fog / low visibility (<= 5 km)
  if (mistSupportedByWeather && mistStrength > 0.015) {
    const mistGrad = ctx.createLinearGradient(0, 0, 0, h);
    const topA = Math.min(0.18, mistStrength * 0.26 * lowEndScale);
    const midA = Math.min(0.12, mistStrength * 0.18 * lowEndScale);
    const botA = Math.min(0.06, mistStrength * 0.09 * lowEndScale);
    mistGrad.addColorStop(0, `rgba(226, 232, 240, ${topA.toFixed(3)})`);
    mistGrad.addColorStop(0.55, `rgba(241, 245, 249, ${midA.toFixed(3)})`);
    mistGrad.addColorStop(1, `rgba(248, 250, 252, ${botA.toFixed(3)})`);
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}
