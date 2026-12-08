import React, { useEffect, useRef } from "react";
import type { MorningAtmosphereState } from "../../types/nightVision";
import type { CurrentWeatherReading, WeatherCategory } from "../../types/weather";

export interface WeatherAnimationOverlayProps {
  /** Live validated current weather reading (null or unavailable disables animation). */
  current: CurrentWeatherReading | null;
  /** Master toggle for ambient animated weather effects on the map. */
  enabled: boolean;
  /** Draw subtle directional wind-flow streamlines even in calm winds when wind layers are on. */
  showWindFlow?: boolean;
  /** Pause loop completely when the map tab is hidden or unmounted. */
  visible?: boolean;
  /** Optional Night Vision override to keep clear/cloudy/rainy night sky atmosphere in sync. */
  effectiveIsNight?: boolean;
  /** Optional Automatic Sunrise & Morning Atmosphere state for weather-aware dawn lighting. */
  morningAtmosphere?: MorningAtmosphereState | null;
  /** Optional explicit reduced-motion override combining user settings & OS preference. */
  reducedMotionOverride?: boolean;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  width: number;
  alpha: number;
}

interface CloudPuff {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  alpha: number;
}

interface WindStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  phase: number;
  alpha: number;
}

interface StarDot {
  xFrac: number;
  yFrac: number;
  r: number;
  phase: number;
}

function detectOverlayPerf(): {
  isMobile: boolean;
  isLowEnd: boolean;
  dprCap: number;
  targetFps: number;
  particleScale: number;
} {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { isMobile: false, isLowEnd: false, dprCap: 1.25, targetFps: 45, particleScale: 1 };
  }
  const coarse =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  const isMobile = coarse || uaMobile || window.innerWidth < 768;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  const isLowEnd = isMobile && (cores <= 4 || mem <= 4);

  if (isLowEnd) {
    return { isMobile: true, isLowEnd: true, dprCap: 1.0, targetFps: 22, particleScale: 0.48 };
  }
  if (isMobile) {
    return { isMobile: true, isLowEnd: false, dprCap: 1.0, targetFps: 30, particleScale: 0.65 };
  }
  return {
    isMobile: false,
    isLowEnd: false,
    dprCap: Math.min(window.devicePixelRatio || 1, 1.5),
    targetFps: 48,
    particleScale: 1.0
  };
}

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isRainyCategory(cat: WeatherCategory): boolean {
  return cat === "drizzle" || cat === "rain" || cat === "heavy_rain" || cat === "thunderstorm";
}

function hasCloudDeck(cat: WeatherCategory): boolean {
  return (
    cat === "partly_cloudy" ||
    cat === "cloudy" ||
    cat === "fog" ||
    cat === "drizzle" ||
    cat === "rain" ||
    cat === "heavy_rain" ||
    cat === "thunderstorm"
  );
}

/**
 * Isolated, GPU-friendly pointer-events-none weather overlay canvas rendered above the basemap
 * without forcing the expensive map tile/vector canvas to redraw every frame.
 * Every visual effect maps strictly to real validated Open-Meteo WMO conditions.
 */
export const WeatherAnimationOverlay: React.FC<WeatherAnimationOverlayProps> = React.memo(
  ({
    current,
    enabled,
    showWindFlow = false,
    visible = true,
    effectiveIsNight,
    morningAtmosphere = null,
    reducedMotionOverride
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const category: WeatherCategory = current?.category ?? "unavailable";
    const isDay =
      typeof effectiveIsNight === "boolean" ? !effectiveIsNight : (current?.isDay ?? true);
    const precipMm = typeof current?.precipitationMm === "number" ? current.precipitationMm : 0;
    const cloudPct = typeof current?.cloudCoverPct === "number" ? current.cloudCoverPct : 0;
    const windSpeedKmh = typeof current?.windSpeedKmh === "number" ? current.windSpeedKmh : 0;
    const windDirDeg = typeof current?.windDirectionDeg === "number" ? current.windDirectionDeg : 70;

    const mActive = Boolean(morningAtmosphere?.isActive);
    const mSunElev = morningAtmosphere?.sunElevationProgress ?? 0;
    const mSunAlpha = morningAtmosphere?.sunGlowAlpha ?? 0;
    const mCloudGlow = morningAtmosphere?.cloudIlluminationStrength ?? 0;
    const mMist =
      morningAtmosphere?.mistSupportedByWeather && morningAtmosphere.mistStrength > 0
        ? morningAtmosphere.mistStrength
        : 0;
    const mStage = morningAtmosphere?.stage ?? "daylight";
    const mStageProgress = morningAtmosphere?.stageProgress ?? 0;

    const shouldRender = enabled && visible && current !== null && category !== "unavailable";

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
      let width = 0;
      let height = 0;
      let dpr = 1;

      const drops: RainDrop[] = [];
      const clouds: CloudPuff[] = [];
      const streaks: WindStreak[] = [];
      const stars: StarDot[] = [];

      const rebuildParticles = (w: number, h: number) => {
        drops.length = 0;
        clouds.length = 0;
        streaks.length = 0;
        stars.length = 0;
        if (w <= 0 || h <= 0) return;

        // Deterministic starfield only for clear night sky (top 36% of canvas)
        if (category === "sunny" && !isDay) {
          const count = Math.round(28 * perf.particleScale);
          for (let i = 0; i < count; i++) {
            stars.push({
              xFrac: 0.04 + seededUnit(i + 1) * 0.92,
              yFrac: 0.04 + seededUnit(i + 101) * 0.32,
              r: 0.9 + seededUnit(i + 211) * 1.1,
              phase: seededUnit(i + 307) * Math.PI * 2
            });
          }
        }

        // Cloud puffs scaled strictly by WMO category & real cloud cover %
        if (hasCloudDeck(category)) {
          const baseCount =
            category === "partly_cloudy"
              ? 4
              : category === "fog"
                ? 5
                : category === "cloudy"
                  ? 6
                  : category === "thunderstorm"
                    ? 8
                    : 6;
          const count = Math.max(2, Math.round(baseCount * (perf.isLowEnd ? 0.7 : 1)));
          const coverBoost = 0.75 + Math.min(100, Math.max(0, cloudPct)) / 400;
          for (let i = 0; i < count; i++) {
            const rx = (95 + seededUnit(i + 13) * 115) * (w < 460 ? 0.78 : 1);
            const ry = rx * (category === "fog" ? 0.24 : 0.36);
            const bandH = category === "fog" ? h * 0.78 : h * 0.44;
            clouds.push({
              x: seededUnit(i + 41) * (w + rx * 2) - rx,
              y: 18 + seededUnit(i + 71) * bandH,
              rx,
              ry,
              speed: (8 + seededUnit(i + 97) * 12) * (1 + Math.min(windSpeedKmh, 50) / 50),
              alpha:
                (category === "thunderstorm"
                  ? 0.2
                  : category === "heavy_rain"
                    ? 0.17
                    : category === "fog"
                      ? 0.14
                      : category === "partly_cloudy"
                        ? 0.11
                        : 0.14) * coverBoost
            });
          }
        }

        // Raindrops strictly for genuine precipitation WMO codes
        if (isRainyCategory(category)) {
          const mmScale = Math.min(1.4, 0.75 + precipMm / 12);
          const baseDrops =
            category === "drizzle"
              ? 42
              : category === "rain"
                ? 86
                : category === "heavy_rain"
                  ? 130
                  : 142;
          const count = Math.max(16, Math.round(baseDrops * perf.particleScale * mmScale));
          for (let i = 0; i < count; i++) {
            const heavy = category === "heavy_rain" || category === "thunderstorm";
            const drizzle = category === "drizzle";
            drops.push({
              x: seededUnit(i + 401) * (w + 120) - 60,
              y: seededUnit(i + 503) * h,
              len: drizzle
                ? 8 + seededUnit(i + 601) * 6
                : heavy
                  ? 18 + seededUnit(i + 601) * 14
                  : 12 + seededUnit(i + 601) * 10,
              speed: drizzle
                ? 240 + seededUnit(i + 701) * 90
                : heavy
                  ? 520 + seededUnit(i + 701) * 180
                  : 380 + seededUnit(i + 701) * 140,
              width: drizzle ? 0.9 : heavy ? 1.55 : 1.2,
              alpha: drizzle
                ? 0.26 + seededUnit(i + 809) * 0.14
                : heavy
                  ? 0.34 + seededUnit(i + 809) * 0.2
                  : 0.28 + seededUnit(i + 809) * 0.18
            });
          }
        }

        // Subtle wind streamlines when user activates wind layers or actual wind >= 18 km/h
        const wantWind = showWindFlow || windSpeedKmh >= 18;
        if (wantWind) {
          const baseWind = showWindFlow ? 22 : 14;
          const count = Math.max(6, Math.round(baseWind * perf.particleScale));
          for (let i = 0; i < count; i++) {
            streaks.push({
              x: seededUnit(i + 911) * w,
              y: seededUnit(i + 977) * h,
              len: 28 + seededUnit(i + 1013) * 44,
              speed: Math.max(24, windSpeedKmh * 3.4) * (0.75 + seededUnit(i + 1061) * 0.5),
              phase: seededUnit(i + 1103) * Math.PI * 2,
              alpha: showWindFlow ? 0.28 : Math.min(0.22, 0.08 + (windSpeedKmh - 18) * 0.004)
            });
          }
        }
      };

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
        rebuildParticles(width, height);
      };

      resize();
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

      // Meteorological wind direction is where wind blows FROM -> add 180 deg for blow-TO vector
      const blowToRad = (((windDirDeg + 180) % 360) - 90) * (Math.PI / 180);
      const windUx = Math.cos(blowToRad);
      const windUy = Math.sin(blowToRad);
      // Rain horizontal slant component proportional to real wind speed
      const rainSlantX = Math.max(-0.42, Math.min(0.42, windUx * Math.min(windSpeedKmh, 45) * 0.01));

      // Non-strobing thunderstorm lightning state (strict >= 4.5s cooldown, peak alpha <= 0.16)
      let nextBoltMs = performance.now() + 2600;
      let boltAlpha = 0;
      let boltXFrac = 0.62;
      let boltSeed = 1;

      const drawFrame = (nowMs: number, dtSec: number) => {
        if (width <= 0 || height <= 0) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const tSec = nowMs * 0.001;

        // 1. Subtle atmospheric tint (never obscures streets, labels, or markers)
        if (category === "sunny" && mActive && mSunAlpha > 0.02) {
          // Gently fade out remaining pre-dawn stars as eastern dawn emerges
          if (mStage === "pre_sunrise" && stars.length > 0) {
            const starFade = Math.max(0, 1 - mStageProgress);
            if (starFade > 0.04) {
              for (const st of stars) {
                const twinkle = reducedMotion
                  ? 0.42
                  : 0.22 + 0.34 * (0.5 + 0.5 * Math.sin(tSec * 1.4 + st.phase));
                ctx.fillStyle = `rgba(224, 242, 254, ${(twinkle * starFade).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(st.xFrac * width, st.yFrac * height, st.r, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
          // Restrained warm rising eastern-horizon ambient glow (replaces midday burst during sunrise)
          const sx = width * (0.94 - mSunElev * 0.08);
          const sy = height * (0.36 - mSunElev * 0.22);
          const rad = Math.min(width, height) * 0.44;
          const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, rad);
          const peak = Math.min(0.24, mSunAlpha * 0.28);
          grad.addColorStop(0, `rgba(255, 224, 150, ${peak.toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(253, 186, 116, ${(peak * 0.48).toFixed(3)})`);
          grad.addColorStop(1, "rgba(251, 146, 60, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height * 0.72);

          if (mStage !== "pre_sunrise") {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(reducedMotion ? -0.35 : -0.35 + Math.sin(tSec * 0.14) * 0.06);
            ctx.fillStyle = `rgba(254, 215, 140, ${Math.min(0.055, mSunAlpha * 0.065).toFixed(3)})`;
            for (let i = 0; i < 4; i++) {
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.arc(0, 0, rad * 0.92, -0.075, 0.075);
              ctx.closePath();
              ctx.fill();
              ctx.rotate(Math.PI / 5);
            }
            ctx.restore();
          }
        } else if (category === "partly_cloudy" && mActive && mSunAlpha > 0.02) {
          // Softer warm rising eastern-horizon glow when real partial clouds are present
          const sx = width * (0.94 - mSunElev * 0.07);
          const sy = height * (0.38 - mSunElev * 0.20);
          const rad = Math.min(width, height) * 0.36;
          const peak = Math.min(0.16, mSunAlpha * 0.20);
          const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, rad);
          grad.addColorStop(0, `rgba(254, 215, 148, ${peak.toFixed(3)})`);
          grad.addColorStop(0.52, `rgba(253, 186, 116, ${(peak * 0.42).toFixed(3)})`);
          grad.addColorStop(1, "rgba(253, 186, 116, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height * 0.62);
        } else if (category === "sunny" && isDay) {
          const sx = width * 0.86;
          const sy = Math.min(96, height * 0.16);
          const rad = Math.min(width, height) * 0.42;
          const grad = ctx.createRadialGradient(sx, sy, 6, sx, sy, rad);
          grad.addColorStop(0, "rgba(255, 224, 130, 0.20)");
          grad.addColorStop(0.45, "rgba(255, 210, 96, 0.08)");
          grad.addColorStop(1, "rgba(255, 210, 96, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height * 0.65);

          // Gentle rotating sun rays (6 soft beams)
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(reducedMotion ? 0.2 : tSec * 0.045);
          ctx.fillStyle = "rgba(255, 232, 160, 0.065)";
          for (let i = 0; i < 6; i++) {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, rad * 0.95, -0.09, 0.09);
            ctx.closePath();
            ctx.fill();
            ctx.rotate(Math.PI / 3);
          }
          ctx.restore();
        } else if (category === "sunny" && !isDay) {
          const mx = width * 0.85;
          const my = Math.min(84, height * 0.14);
          const grad = ctx.createRadialGradient(mx, my, 4, mx, my, Math.min(width, height) * 0.28);
          grad.addColorStop(0, "rgba(186, 230, 253, 0.14)");
          grad.addColorStop(1, "rgba(186, 230, 253, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height * 0.45);

          for (const st of stars) {
            const twinkle = reducedMotion ? 0.45 : 0.22 + 0.34 * (0.5 + 0.5 * Math.sin(tSec * 1.4 + st.phase));
            ctx.fillStyle = `rgba(224, 242, 254, ${twinkle.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(st.xFrac * width, st.yFrac * height, st.r, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (category === "partly_cloudy" && isDay) {
          const sx = width * 0.86;
          const sy = Math.min(90, height * 0.15);
          const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, Math.min(width, height) * 0.32);
          grad.addColorStop(0, "rgba(255, 224, 130, 0.13)");
          grad.addColorStop(1, "rgba(255, 224, 130, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height * 0.5);
        } else if (category === "cloudy") {
          ctx.fillStyle = isDay ? "rgba(148, 163, 184, 0.05)" : "rgba(15, 23, 42, 0.08)";
          ctx.fillRect(0, 0, width, height);
        } else if (category === "fog") {
          const fg = ctx.createLinearGradient(0, 0, 0, height);
          fg.addColorStop(0, "rgba(226, 232, 240, 0.18)");
          fg.addColorStop(0.55, "rgba(203, 213, 225, 0.10)");
          fg.addColorStop(1, "rgba(203, 213, 225, 0.04)");
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, width, height);
        } else if (category === "heavy_rain" || category === "thunderstorm") {
          const sg = ctx.createLinearGradient(0, 0, 0, height * 0.72);
          sg.addColorStop(
            0,
            category === "thunderstorm" ? "rgba(15, 23, 42, 0.24)" : "rgba(30, 41, 59, 0.16)"
          );
          sg.addColorStop(1, "rgba(30, 41, 59, 0.03)");
          ctx.fillStyle = sg;
          ctx.fillRect(0, 0, width, height);
        } else if (category === "rain" || category === "drizzle") {
          const rg = ctx.createLinearGradient(0, 0, 0, height * 0.55);
          rg.addColorStop(0, "rgba(51, 65, 85, 0.11)");
          rg.addColorStop(1, "rgba(51, 65, 85, 0.01)");
          ctx.fillStyle = rg;
          ctx.fillRect(0, 0, width, height);
        }

        // Optional verified morning mist veil (ONLY when real weather observation reports fog or visibility <= 5 km)
        if (mActive && mMist > 0.02 && category !== "fog") {
          const mfg = ctx.createLinearGradient(0, 0, 0, height);
          mfg.addColorStop(0, `rgba(226, 232, 240, ${Math.min(0.14, mMist * 0.22).toFixed(3)})`);
          mfg.addColorStop(0.6, `rgba(226, 232, 240, ${Math.min(0.07, mMist * 0.11).toFixed(3)})`);
          mfg.addColorStop(1, "rgba(226, 232, 240, 0)");
          ctx.fillStyle = mfg;
          ctx.fillRect(0, 0, width, height);
        }

        // 2. Drifting translucent clouds / mist bands (warm golden illumination when sunrise meets real cloud cover)
        if (clouds.length > 0) {
          const isStormCloud = category === "thunderstorm" || category === "heavy_rain";
          const isDarkCloud = !isDay || isStormCloud;
          const isWarmMorningCloud =
            mActive && !isStormCloud && mCloudGlow > 0.08 && category !== "fog";
          const rgb = isStormCloud
            ? "51, 65, 85"
            : isWarmMorningCloud
              ? mStage === "pre_sunrise"
                ? "244, 198, 178"
                : "254, 226, 186"
              : isDarkCloud
                ? "100, 116, 139"
                : category === "fog"
                  ? "226, 232, 240"
                  : "248, 250, 252";
          const dirSign = windUx < -0.15 ? -1 : 1;

          for (const c of clouds) {
            if (!reducedMotion) {
              c.x += dirSign * c.speed * dtSec;
              if (dirSign > 0 && c.x - c.rx > width + 20) c.x = -c.rx - 20;
              if (dirSign < 0 && c.x + c.rx < -20) c.x = width + c.rx + 20;
            }
            const cg = ctx.createRadialGradient(c.x, c.y, c.rx * 0.12, c.x, c.y, c.rx);
            cg.addColorStop(0, `rgba(${rgb}, ${c.alpha.toFixed(3)})`);
            cg.addColorStop(0.65, `rgba(${rgb}, ${(c.alpha * 0.45).toFixed(3)})`);
            cg.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.scale(1, c.ry / c.rx);
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // 3. Subtle wind streamlines (blow-to direction)
        if (streaks.length > 0) {
          ctx.save();
          ctx.lineCap = "round";
          ctx.lineWidth = showWindFlow ? 1.4 : 1.1;
          for (const s of streaks) {
            if (!reducedMotion) {
              s.x += windUx * s.speed * dtSec;
              s.y += windUy * s.speed * dtSec;
              if (s.x < -80) s.x = width + 60;
              else if (s.x > width + 80) s.x = -60;
              if (s.y < -80) s.y = height + 60;
              else if (s.y > height + 80) s.y = -60;
            }
            const pulse = reducedMotion ? 1 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 2.1 + s.phase));
            const a = s.alpha * pulse;
            const ex = s.x + windUx * s.len;
            const ey = s.y + windUy * s.len;
            const lg = ctx.createLinearGradient(s.x, s.y, ex, ey);
            lg.addColorStop(0, "rgba(14, 165, 233, 0)");
            lg.addColorStop(0.55, `rgba(14, 165, 233, ${a.toFixed(3)})`);
            lg.addColorStop(1, `rgba(224, 242, 254, ${(a * 0.85).toFixed(3)})`);
            ctx.strokeStyle = lg;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 4. Wind-angled rain streaks (strictly for real precipitation WMO categories)
        if (drops.length > 0) {
          ctx.save();
          ctx.lineCap = "round";
          const dropRgb = isDay ? "186, 230, 253" : "224, 242, 254";
          for (const d of drops) {
            if (!reducedMotion) {
              d.y += d.speed * dtSec;
              d.x += d.speed * rainSlantX * dtSec;
              if (d.y - d.len > height) {
                d.y = -d.len - seededUnit(d.x + nowMs * 0.01) * 32;
                d.x = ((d.x + width + 120) % (width + 120)) - 60;
              }
              if (d.x < -80) d.x = width + 60;
              else if (d.x > width + 80) d.x = -60;
            }
            ctx.strokeStyle = `rgba(${dropRgb}, ${d.alpha.toFixed(3)})`;
            ctx.lineWidth = d.width;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + d.len * rainSlantX, d.y + d.len);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 5. Controlled, non-strobing distant lightning (thunderstorm only, >= 4.5s cooldown, alpha <= 0.16)
        if (category === "thunderstorm" && !reducedMotion) {
          if (nowMs >= nextBoltMs) {
            boltAlpha = 0.15;
            boltSeed += 1;
            boltXFrac = 0.22 + seededUnit(boltSeed * 19) * 0.58;
            nextBoltMs = nowMs + 4800 + seededUnit(boltSeed * 37) * 4200;
          }
          if (boltAlpha > 0.004) {
            const bx = width * boltXFrac;
            const by = Math.min(110, height * 0.18);
            const lg = ctx.createRadialGradient(bx, by, 8, bx, by, Math.max(width, height) * 0.45);
            lg.addColorStop(0, `rgba(224, 242, 254, ${boltAlpha.toFixed(3)})`);
            lg.addColorStop(1, "rgba(224, 242, 254, 0)");
            ctx.fillStyle = lg;
            ctx.fillRect(0, 0, width, height * 0.65);

            // Subtle upper-sky bolt filament only at peak brightness
            if (boltAlpha > 0.075) {
              ctx.save();
              ctx.strokeStyle = `rgba(254, 249, 195, ${(boltAlpha * 2.4).toFixed(3)})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(bx, 6);
              ctx.lineTo(bx - 10, by * 0.42);
              ctx.lineTo(bx + 6, by * 0.65);
              ctx.lineTo(bx - 8, by * 1.05);
              ctx.stroke();
              ctx.restore();
            }
            boltAlpha *= Math.pow(0.06, dtSec);
          }
        }
      };

      // Render one calm static frame if user prefers reduced motion
      if (reducedMotion) {
        drawFrame(performance.now(), 0);
        return () => {
          ro?.disconnect();
        };
      }

      const frameIntervalMs = 1000 / perf.targetFps;
      let rafId: number | null = null;
      let lastDrawMs = performance.now();

      const tick = (nowMs: number) => {
        rafId = null;
        if (typeof document !== "undefined" && document.hidden) return;
        const elapsed = nowMs - lastDrawMs;
        if (elapsed >= frameIntervalMs) {
          const dtSec = Math.min(0.1, elapsed * 0.001);
          lastDrawMs = nowMs;
          drawFrame(nowMs, dtSec);
        }
        rafId = window.requestAnimationFrame(tick);
      };

      const startLoop = () => {
        if (rafId !== null) return;
        if (typeof document !== "undefined" && document.hidden) return;
        lastDrawMs = performance.now();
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
      };
    }, [
      shouldRender,
      category,
      isDay,
      precipMm,
      cloudPct,
      windSpeedKmh,
      windDirDeg,
      showWindFlow,
      mActive,
      mSunElev,
      mSunAlpha,
      mCloudGlow,
      mMist,
      mStage,
      mStageProgress,
      reducedMotionOverride
    ]);

    if (!shouldRender) return null;

    return (
      <canvas
        ref={canvasRef}
        className="wx-map-anim-canvas"
        aria-hidden="true"
        data-testid="weather_animation_overlay"
      />
    );
  }
);

WeatherAnimationOverlay.displayName = "WeatherAnimationOverlay";
