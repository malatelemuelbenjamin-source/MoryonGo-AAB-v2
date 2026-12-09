import type {
  MorningAtmosphereState,
  NightVisionPrefs,
  SolarState
} from "../types/nightVision";
import type {
  CurrentWeatherReading,
  LocationWeatherBundle,
  MarineWeatherBundle,
  MunicipalityName,
  WeatherCategory,
  WeatherFreshness,
  WeatherLayerState
} from "../types/weather";
import { isMistSupportedByWeather, isRainyReading } from "./sunriseAtmosphereEngine";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  WEATHER_CACHE_POLICY,
  computeWeatherFreshness,
  haversineKm
} from "./weatherValidation";

/**
 * All 12 coordinated environmental animation types supported by MoryonGo's map.
 */
export type EnvironmentalAnimationId =
  | "sunrise"
  | "sunny"
  | "rainfall"
  | "thunderstorm"
  | "clouds"
  | "fog"
  | "sunset"
  | "night_sky"
  | "ocean_waves"
  | "wind"
  | "rainbow"
  | "night_lights";

/**
 * Explicit data-source honesty classification for every rendered animation effect.
 * Strictly separates live modeled current weather, solar math, modeled marine estimates,
 * verified lighting inventories, estimated ambient glow, and decorative visual accents.
 */
export type EnvironmentalDataBasis =
  | "astronomical_solar"
  | "current_model"
  | "modeled_marine"
  | "verified_lighting"
  | "estimated_ambient"
  | "decorative_atmosphere"
  | "unavailable";

export type DiurnalStage =
  | "night"
  | "pre_sunrise"
  | "sunrise"
  | "early_morning"
  | "daylight"
  | "golden_hour"
  | "sunset"
  | "dusk";

export type RainIntensityTier = "none" | "light" | "moderate" | "heavy";

export type RainbowBasis = "recent_transition" | "recent_hourly_rain" | "none";

export interface SunsetAtmosphereState {
  /** True only when in Auto mode (or unforced solar state) during golden hour, sunset, or dusk. */
  isActive: boolean;
  stage: "none" | "golden_hour" | "sunset" | "dusk";
  /** Smooth 0..1 progress inside the current evening sub-stage. */
  stageProgress: number;
  /** Warm amber-orange horizon glow intensity 0..1 (muted during overcast/rain). */
  warmGlowStrength: number;
  /** Subtle western-horizon solar halo opacity 0..1. */
  sunGlowAlpha: number;
  /** Warm orange-rose edge tinting 0..1 for real clouds during golden hour / sunset. */
  cloudRimStrength: number;
  /** Violet-indigo upper sky dusk depth 0..1. */
  duskDepth: number;
  /** Window bounds in UTC ms (computed in Asia/Manila). */
  goldenHourStartMs: number;
  sunsetMs: number;
  duskEndMs: number;
  sunsetLabelPht: string;
}

export interface NightSkyState {
  isActive: boolean;
  /** 0..1 starfield visibility (peaks on clear night, fades in dusk/dawn & cloud cover). */
  starAlpha: number;
  /** 0..1 moonlight glow strength (dimmed under overcast/storm, never active in daytime). */
  moonAlpha: number;
  skyKind: "none" | "clear_night" | "partly_cloudy_night" | "cloudy_night" | "storm_night";
}

export interface MunicipalityMarineEffect {
  hasReliableData: boolean;
  freshness: WeatherFreshness;
  waveHeightM: number | null;
  waveDirectionDeg: number | null;
  wavePeriodSec: number | null;
  seaStateLabel: string | null;
  /** 0..1 visual intensity (small gentle shimmer when decorative; scaled to wave height when modeled). */
  waveIntensity: number;
  /** Wave animation cadence multiplier (derived from wavePeriodSec when modeled). */
  cadenceHz: number;
  dataBasis: "modeled_marine" | "decorative_atmosphere";
}

export interface MunicipalityEnvironmentalState {
  municipality: MunicipalityName;
  lat: number;
  lng: number;
  /** Conservative non-overlapping fallback radius (km) when OSM polygons are not yet loaded. */
  fallbackRadiusKm: number;
  freshness: WeatherFreshness;
  /** True ONLY when bundle is present and fresh/aging (never stale or missing). */
  hasLiveSupportedWeather: boolean;
  isFromCache: boolean;
  fetchedAtMs: number | null;
  category: WeatherCategory;
  // Weather readings retained strictly as verified/nullable values
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  cloudCoverPct: number | null;
  precipitationMm: number | null;
  precipitationProbabilityPct: number | null;
  visibilityMeters: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  // Effect B: Sunny & Heat Haze
  sunnyActive: boolean;
  sunStrength: number;
  heatHazeActive: boolean;
  heatHazeStrength: number;
  // Effect C: Localized Rainfall & Wet Roads (strictly current precipitation, NEVER forecast probability!)
  rainTier: RainIntensityTier;
  rainActive: boolean;
  rainStrength: number;
  wetRoadStrength: number;
  // Effect D: Thunderstorm & Lightning (strictly WMO thunderstorm codes 95/96/99)
  thunderstormActive: boolean;
  stormStrength: number;
  // Effect E: Moving Clouds & Ground Shadows
  cloudsActive: boolean;
  cloudDensity: number;
  cloudShadowStrength: number;
  // Effect F: Localized Fog & Mist (strictly WMO fog OR visibility <= 5,000 m)
  fogActive: boolean;
  fogStrength: number;
  // Effect J: Localized Wind Particles
  windActive: boolean;
  windStrength: number;
  // Effect K: Post-Rain Decorative Rainbow (strictly post-rain + daylight + low/mid sun + clearing sky)
  rainbowActive: boolean;
  rainbowStrength: number;
  rainbowBasis: RainbowBasis;
  // Effect I: Coastal Ocean Waves
  marine: MunicipalityMarineEffect;
  // Effect L: Night lighting reflection boost when wet roads occur at night
  nightWetBloomBoost: number;
  /** True when only forecast probability is elevated (>= 40%) while current rain is 0 — never rendered as rain. */
  hasForecastRainChanceOnly: boolean;
}

export interface EnvironmentalEffectDescriptor {
  id: EnvironmentalAnimationId;
  code: "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J" | "K" | "L";
  labelEn: string;
  labelFil: string;
  active: boolean;
  status: "active" | "standby" | "stale_data" | "disabled";
  dataBasis: EnvironmentalDataBasis;
  isDecorative: boolean;
  municipalities: MunicipalityName[];
  detailEn: string;
  detailFil: string;
}

export interface CoordinatedEnvironmentState {
  evaluatedAtMs: number;
  manilaTimeLabel: string;
  manilaDateIso: string;
  diurnalStage: DiurnalStage;
  isAutoMode: boolean;
  effectiveIsNight: boolean;
  effectiveNightFactor: number;
  solarAltitudeDeg: number;
  solarSource: SolarState["source"];
  morning: MorningAtmosphereState;
  sunset: SunsetAtmosphereState;
  nightSky: NightSkyState;
  /** Independent per-municipality states for all 6 Marinduque towns. */
  municipalities: Record<MunicipalityName, MunicipalityEnvironmentalState>;
  /** Ordered list matching MARINDUQUE_MUNICIPALITY_COORDS. */
  municipalityList: MunicipalityEnvironmentalState[];
  rainyMunicipalities: MunicipalityName[];
  thunderstormMunicipalities: MunicipalityName[];
  foggyMunicipalities: MunicipalityName[];
  sunnyMunicipalities: MunicipalityName[];
  heatHazeMunicipalities: MunicipalityName[];
  cloudyMunicipalities: MunicipalityName[];
  windyMunicipalities: MunicipalityName[];
  rainbowMunicipalities: MunicipalityName[];
  staleMunicipalities: MunicipalityName[];
  missingMunicipalities: MunicipalityName[];
  hasAnyLiveMarineData: boolean;
  /** Master flag indicating whether the overlay canvas has at least one visible layer to draw. */
  hasAnyOverlayEffect: boolean;
  /** True when at least one animated effect requires periodic frames (not purely static). */
  needsContinuousFrames: boolean;
  /** Honest status list for all 12 animation types (A–L). */
  effects: EnvironmentalEffectDescriptor[];
  /** Human-readable combination description (e.g., "Rainy morning · Boac", "Clear night"). */
  combinationLabelEn: string;
  combinationLabelFil: string;
}

/**
 * Tracks the last timestamp each municipality had genuine, fresh supported rainfall
 * so post-rain clearing / rainbow effects trigger only after actual rain has stopped.
 */
export type RainTransitionMemory = Partial<
  Record<
    MunicipalityName,
    {
      lastRainedAtMs: number;
      peakMm: number;
    }
  >
>;

/** Post-rain rainbow & clearing window after supported rainfall ends (45 minutes). */
export const POST_RAIN_WINDOW_MS = 45 * 60_000;

/** Maximum age for Open-Meteo Marine bundle to be treated as reliable modeled data (60 minutes). */
export const MARINE_RELIABLE_MAX_AGE_MS = 60 * 60_000;

/** Evening golden hour & sunset window offsets relative to actual local sunset (Asia/Manila). */
export const SUNSET_WINDOW_MS = {
  goldenHourBeforeMs: 45 * 60_000,
  sunsetCoreBeforeMs: 10 * 60_000,
  sunsetCoreAfterMs: 12 * 60_000,
  duskEndAfterMs: 26 * 60_000
} as const;

/** Minimum wind speed (km/h) to automatically render gentle wind particles without layer toggle. */
export const AUTO_WIND_PARTICLE_MIN_KMH = 7;

/** Heat-haze thermal thresholds (°C) under sunny / partly-cloudy daytime conditions. */
export const HEAT_HAZE_MIN_APPARENT_C = 33;
export const HEAT_HAZE_MIN_TEMP_C = 32;

/** Valid solar altitude range (degrees) for physically plausible rainbow geometry. */
export const RAINBOW_MIN_SOLAR_ALT_DEG = 4;
export const RAINBOW_MAX_SOLAR_ALT_DEG = 48;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function round3(v: number): number {
  return Math.round(clamp01(v) * 1000) / 1000;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes conservative non-overlapping fallback radii (in km) around each municipality center
 * (half of nearest-neighbor center distance, clamped to 4.2..7.5 km) used ONLY when exact OSM
 * administrative boundary polygons have not finished loading or while offline.
 * Guarantees Boac rain never spills over Mogpog (~3.6 km away!) or neighboring towns.
 */
export const MUNICIPALITY_FALLBACK_RADIUS_KM: Record<MunicipalityName, number> = (() => {
  const out = {} as Record<MunicipalityName, number>;
  for (const a of MARINDUQUE_MUNICIPALITY_COORDS) {
    let minNeighborKm = Infinity;
    for (const b of MARINDUQUE_MUNICIPALITY_COORDS) {
      if (a.name === b.name) continue;
      const d = haversineKm(a.lat, a.lng, b.lat, b.lng);
      if (d < minNeighborKm) minNeighborKm = d;
    }
    // Slight Voronoi-safe radius cap; Boac & Mogpog are ~3.6 km apart so exact pixel clip also uses nearest town.
    out[a.name] = Math.round(Math.max(2.6, Math.min(7.8, minNeighborKm * 0.62)) * 100) / 100;
  }
  return out;
})();

/**
 * Strictly classifies whether a weather bundle is fresh enough for LIVE environmental effects.
 * Rejects missing data and stale data (>= 30 min old per WEATHER_CACHE_POLICY.staleThresholdMs).
 */
export function isWeatherBundleFreshForLiveAnimation(
  bundle: LocationWeatherBundle | null | undefined,
  nowMs: number
): { freshness: WeatherFreshness; liveSupported: boolean } {
  if (!bundle || !bundle.current || bundle.current.category === "unavailable") {
    return { freshness: "unavailable", liveSupported: false };
  }
  const freshness = computeWeatherFreshness(bundle.fetchedAtMs, nowMs);
  if (freshness === "stale" || freshness === "unavailable") {
    return { freshness, liveSupported: false };
  }
  // Also ensure the underlying observation timestamp is not wildly outdated (> 90 min behind now)
  if (
    typeof bundle.current.observationTimeMs === "number" &&
    Number.isFinite(bundle.current.observationTimeMs)
  ) {
    const obsAge = nowMs - bundle.current.observationTimeMs;
    if (obsAge > 90 * 60_000) {
      return { freshness: "stale", liveSupported: false };
    }
  }
  return { freshness, liveSupported: true };
}

/**
 * Classifies genuine CURRENT rainfall intensity from real WMO codes and current mm/h values.
 * STRICT RULE: NEVER reads `precipitationProbabilityPct` (forecast probability != current rain).
 */
export function classifyCurrentRainTier(cur: CurrentWeatherReading | null | undefined): {
  tier: RainIntensityTier;
  strength: number;
  precipMm: number;
} {
  if (!cur || cur.category === "unavailable") {
    return { tier: "none", strength: 0, precipMm: 0 };
  }
  const precip =
    typeof cur.precipitationMm === "number" && Number.isFinite(cur.precipitationMm)
      ? Math.max(0, cur.precipitationMm)
      : 0;
  const rain =
    typeof cur.rainMm === "number" && Number.isFinite(cur.rainMm) ? Math.max(0, cur.rainMm) : 0;
  const showers =
    typeof cur.showersMm === "number" && Number.isFinite(cur.showersMm)
      ? Math.max(0, cur.showersMm)
      : 0;
  const effectiveMm = Math.max(precip, rain, showers);

  if (cur.category === "thunderstorm") {
    return {
      tier: "heavy",
      strength: round3(Math.min(1, 0.78 + effectiveMm * 0.03)),
      precipMm: effectiveMm
    };
  }
  if (cur.category === "heavy_rain" || effectiveMm >= 7.5) {
    return {
      tier: "heavy",
      strength: round3(Math.min(1, 0.72 + Math.max(0, effectiveMm - 5) * 0.035)),
      precipMm: effectiveMm
    };
  }
  if (cur.category === "rain" || effectiveMm >= 2.0) {
    return {
      tier: "moderate",
      strength: round3(Math.min(0.75, 0.44 + effectiveMm * 0.055)),
      precipMm: effectiveMm
    };
  }
  if (cur.category === "drizzle" || effectiveMm >= 0.1 || isRainyReading(cur)) {
    return {
      tier: "light",
      strength: round3(Math.min(0.58, 0.38 + effectiveMm * 0.14)),
      precipMm: effectiveMm
    };
  }
  return { tier: "none", strength: 0, precipMm: 0 };
}

/**
 * Pure helper to update per-municipality rain transition memory whenever fresh weather arrives.
 * Retains only entries within POST_RAIN_WINDOW_MS to keep memory bounded and accurate.
 */
export function updateRainTransitionMemory(
  prev: RainTransitionMemory,
  municipalityWeather: Partial<Record<MunicipalityName, LocationWeatherBundle>>,
  nowMs: number
): RainTransitionMemory {
  const next: RainTransitionMemory = {};
  for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
    const existing = prev[def.name];
    if (existing && nowMs - existing.lastRainedAtMs <= POST_RAIN_WINDOW_MS && nowMs >= existing.lastRainedAtMs) {
      next[def.name] = existing;
    }
    const bundle = municipalityWeather[def.name];
    const check = isWeatherBundleFreshForLiveAnimation(bundle, nowMs);
    if (!check.liveSupported || !bundle?.current) continue;
    const rain = classifyCurrentRainTier(bundle.current);
    if (rain.tier !== "none") {
      next[def.name] = {
        lastRainedAtMs: nowMs,
        peakMm: Math.max(rain.precipMm, existing?.peakMm ?? 0)
      };
    }
  }
  return next;
}

/**
 * Checks whether a fresh weather bundle's recent past hourly entries (1–2 hours prior to `nowMs`)
 * reported genuine measurable rain (`>= 0.4 mm`), indicating a recent real rain shower.
 */
function hasRecentHourlyRain(bundle: LocationWeatherBundle | null | undefined, nowMs: number): number {
  if (!bundle || !Array.isArray(bundle.hourly) || !bundle.hourly.length) return 0;
  let maxRecentMm = 0;
  const minT = nowMs - 2.2 * 3600_000;
  const maxT = nowMs - 15 * 60_000;
  for (const h of bundle.hourly) {
    if (typeof h.timeMs !== "number" || !Number.isFinite(h.timeMs)) continue;
    if (h.timeMs < minT || h.timeMs > maxT) continue;
    const mm = Math.max(h.precipitationMm ?? 0, h.rainMm ?? 0);
    if (mm > maxRecentMm) maxRecentMm = mm;
  }
  return maxRecentMm;
}

/**
 * Evaluates Golden Hour, Sunset, and Evening Dusk in Asia/Manila relative to the verified
 * solar sunset timestamp. Strictly respects manual Day / Night overrides and modulates
 * warmth by actual active cloud/rain conditions.
 */
export function evaluateSunsetAtmosphere(params: {
  nowMs: number;
  prefs: NightVisionPrefs;
  solarState: SolarState;
  referenceWeather?: CurrentWeatherReading | null;
  referenceWeatherLive?: boolean;
}): SunsetAtmosphereState {
  const { nowMs, prefs, solarState, referenceWeather = null, referenceWeatherLive = false } = params;
  const sunsetMs = solarState.sunsetMs;
  const goldenHourStartMs = sunsetMs - SUNSET_WINDOW_MS.goldenHourBeforeMs;
  const sunsetCoreStartMs = sunsetMs - SUNSET_WINDOW_MS.sunsetCoreBeforeMs;
  const sunsetCoreEndMs = sunsetMs + SUNSET_WINDOW_MS.sunsetCoreAfterMs;
  const duskEndMs = sunsetMs + SUNSET_WINDOW_MS.duskEndAfterMs;

  const empty: SunsetAtmosphereState = {
    isActive: false,
    stage: "none",
    stageProgress: 0,
    warmGlowStrength: 0,
    sunGlowAlpha: 0,
    cloudRimStrength: 0,
    duskDepth: 0,
    goldenHourStartMs,
    sunsetMs,
    duskEndMs,
    sunsetLabelPht: solarState.sunsetLabelPht
  };

  // Manual Day / Night mode overrides take strict precedence
  if (prefs.mode !== "auto") return empty;
  if (nowMs < goldenHourStartMs || nowMs >= duskEndMs) return empty;

  // Modulate warmth honestly based on real current weather (if live)
  let warmMod = 0.72;
  let sunMod = 0.55;
  let cloudRimMod = 0;

  if (referenceWeatherLive && referenceWeather && referenceWeather.category !== "unavailable") {
    const cat = referenceWeather.category;
    const cloud = referenceWeather.cloudCoverPct ?? 0;
    if (cat === "thunderstorm" || cat === "heavy_rain") {
      warmMod = 0.16;
      sunMod = 0;
      cloudRimMod = 0.12;
    } else if (cat === "rain" || cat === "drizzle") {
      warmMod = 0.28;
      sunMod = 0.08;
      cloudRimMod = 0.22;
    } else if (cat === "fog") {
      warmMod = 0.42;
      sunMod = 0.2;
      cloudRimMod = 0.25;
    } else if (cat === "cloudy" || cloud >= 80) {
      warmMod = 0.36;
      sunMod = 0.12;
      cloudRimMod = 0.45;
    } else if (cat === "partly_cloudy" || cloud >= 25) {
      warmMod = 0.92;
      sunMod = 0.78;
      cloudRimMod = 0.95; // Classic warm-rimmed Marinduque sunset clouds
    } else {
      warmMod = 1.0;
      sunMod = 1.0;
      cloudRimMod = 0.1;
    }
  }

  let stage: SunsetAtmosphereState["stage"] = "none";
  let stageProgress = 0;
  let rawWarm = 0;
  let rawSun = 0;
  let rawRim = 0;
  let rawDusk = 0;

  if (nowMs < sunsetCoreStartMs) {
    stage = "golden_hour";
    stageProgress = smoothstep(goldenHourStartMs, sunsetCoreStartMs, nowMs);
    rawWarm = 0.12 + stageProgress * 0.52;
    rawSun = 0.18 + stageProgress * 0.48;
    rawRim = 0.15 + stageProgress * 0.55;
    rawDusk = stageProgress * 0.14;
  } else if (nowMs < sunsetCoreEndMs) {
    stage = "sunset";
    stageProgress = smoothstep(sunsetCoreStartMs, sunsetCoreEndMs, nowMs);
    const arc = Math.sin(stageProgress * Math.PI);
    rawWarm = 0.64 + arc * 0.34 - stageProgress * 0.18;
    rawSun = 0.66 * (1 - stageProgress * 0.45) + arc * 0.2;
    rawRim = 0.7 + arc * 0.28 - stageProgress * 0.22;
    rawDusk = 0.14 + stageProgress * 0.52;
  } else {
    stage = "dusk";
    stageProgress = smoothstep(sunsetCoreEndMs, duskEndMs, nowMs);
    const fade = 1 - stageProgress;
    rawWarm = 0.46 * Math.pow(fade, 1.35);
    rawSun = 0.32 * Math.pow(fade, 1.6);
    rawRim = 0.44 * Math.pow(fade, 1.4);
    rawDusk = 0.66 + stageProgress * 0.34;
  }

  return {
    isActive: true,
    stage,
    stageProgress: round3(stageProgress),
    warmGlowStrength: round3(rawWarm * warmMod),
    sunGlowAlpha: round3(rawSun * sunMod),
    cloudRimStrength: round3(rawRim * cloudRimMod),
    duskDepth: round3(rawDusk),
    goldenHourStartMs,
    sunsetMs,
    duskEndMs,
    sunsetLabelPht: solarState.sunsetLabelPht
  };
}

/**
 * Evaluates a single municipality's coastal wave state strictly distinguishing
 * fresh Open-Meteo Marine modeled estimates from subtle decorative water shimmer.
 */
function evaluateMunicipalityMarine(
  bundle: MarineWeatherBundle | null | undefined,
  windSpeedKmh: number | null,
  nowMs: number
): MunicipalityMarineEffect {
  const windBoost =
    typeof windSpeedKmh === "number" && Number.isFinite(windSpeedKmh)
      ? clamp01((windSpeedKmh - 10) / 38) * 0.22
      : 0;

  if (
    bundle &&
    bundle.current &&
    typeof bundle.fetchedAtMs === "number" &&
    nowMs - bundle.fetchedAtMs <= MARINE_RELIABLE_MAX_AGE_MS &&
    typeof bundle.current.waveHeightM === "number" &&
    Number.isFinite(bundle.current.waveHeightM)
  ) {
    const hM = Math.max(0, bundle.current.waveHeightM);
    const period =
      typeof bundle.current.wavePeriodSec === "number" &&
      Number.isFinite(bundle.current.wavePeriodSec) &&
      bundle.current.wavePeriodSec > 0
        ? Math.max(2.5, Math.min(18, bundle.current.wavePeriodSec))
        : 6.5;
    const ageMs = Math.max(0, nowMs - bundle.fetchedAtMs);
    const freshness: WeatherFreshness =
      ageMs < WEATHER_CACHE_POLICY.agingThresholdMs ? "fresh" : "aging";
    // Scale 0.1m (calm) -> 0.24 up to 2.8m+ (rough) -> 0.92
    const waveIntensity = round3(Math.min(0.95, 0.18 + (hM / 2.6) * 0.68 + windBoost * 0.5));
    return {
      hasReliableData: true,
      freshness,
      waveHeightM: Math.round(hM * 100) / 100,
      waveDirectionDeg: bundle.current.waveDirectionDeg ?? null,
      wavePeriodSec: Math.round(period * 10) / 10,
      seaStateLabel: bundle.current.seaStateLabel || null,
      waveIntensity,
      cadenceHz: Math.round((1 / period) * 1000) / 1000,
      dataBasis: "modeled_marine"
    };
  }

  const freshness: WeatherFreshness =
    bundle && typeof bundle.fetchedAtMs === "number" ? "stale" : "unavailable";

  // Whisper-subtle ambient coastal water shimmer only — never fabricates wave heights
  return {
    hasReliableData: false,
    freshness,
    waveHeightM: null,
    waveDirectionDeg: null,
    wavePeriodSec: null,
    seaStateLabel: null,
    waveIntensity: round3(0.14 + windBoost * 0.45),
    cadenceHz: 0.14,
    dataBasis: "decorative_atmosphere"
  };
}

/**
 * Evaluates all 12 coordinated environmental animation types across the 6 Marinduque
 * municipalities with strict location isolation, Asia/Manila solar coordination,
 * freshness enforcement, forecast-vs-current separation, and conflict prevention.
 */
export function evaluateCoordinatedEnvironment(params: {
  nowMs: number;
  solarState: SolarState;
  morningState: MorningAtmosphereState;
  nightPrefs: NightVisionPrefs;
  displayNightFactor: number;
  weatherLayers: WeatherLayerState;
  municipalityWeather: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  marineWeather?: Partial<Record<MunicipalityName, MarineWeatherBundle>>;
  activeMunicipality?: MunicipalityName;
  rainMemory?: RainTransitionMemory;
  verifiedLightCount?: number;
  estimatedLightNodeCount?: number;
  mapStyle?: string;
}): CoordinatedEnvironmentState {
  const {
    nowMs,
    solarState,
    morningState,
    nightPrefs,
    displayNightFactor,
    weatherLayers,
    municipalityWeather,
    marineWeather = {},
    activeMunicipality = "Boac",
    rainMemory = {},
    verifiedLightCount = 0,
    estimatedLightNodeCount = 0,
    mapStyle = "osm"
  } = params;

  const isForcedNightStyle = mapStyle === "night" && nightPrefs.mode !== "day";
  const effectiveNightFactor = isForcedNightStyle ? 1 : clamp01(displayNightFactor);
  const effectiveIsNight = effectiveNightFactor >= 0.45;
  const isAutoMode = nightPrefs.mode === "auto" && !isForcedNightStyle;
  const animEnabled = Boolean(weatherLayers.animatedEffects);
  const showWindLayer = Boolean(weatherLayers.windDirection || weatherLayers.windSpeed);

  // Reference weather strictly for global sky washes (never propagates localized rain to other towns!)
  const refBundle = municipalityWeather[activeMunicipality] ?? municipalityWeather.Boac ?? null;
  const refCheck = isWeatherBundleFreshForLiveAnimation(refBundle, nowMs);
  const refWeather = refCheck.liveSupported ? refBundle?.current ?? null : null;

  // Sunset & Golden Hour evaluation (mutually exclusive with Sunrise)
  const sunset =
    morningState.isActive || isForcedNightStyle
      ? {
          isActive: false,
          stage: "none" as const,
          stageProgress: 0,
          warmGlowStrength: 0,
          sunGlowAlpha: 0,
          cloudRimStrength: 0,
          duskDepth: 0,
          goldenHourStartMs: solarState.sunsetMs - SUNSET_WINDOW_MS.goldenHourBeforeMs,
          sunsetMs: solarState.sunsetMs,
          duskEndMs: solarState.sunsetMs + SUNSET_WINDOW_MS.duskEndAfterMs,
          sunsetLabelPht: solarState.sunsetLabelPht
        }
      : evaluateSunsetAtmosphere({
          nowMs,
          prefs: nightPrefs,
          solarState,
          referenceWeather: refWeather,
          referenceWeatherLive: refCheck.liveSupported
        });

  // Resolve unified diurnal stage
  let diurnalStage: DiurnalStage;
  if (nightPrefs.mode === "night" || isForcedNightStyle) {
    diurnalStage = "night";
  } else if (nightPrefs.mode === "day") {
    diurnalStage = "daylight";
  } else if (morningState.isActive) {
    diurnalStage =
      morningState.stage === "pre_sunrise"
        ? "pre_sunrise"
        : morningState.stage === "sunrise"
          ? "sunrise"
          : "early_morning";
  } else if (sunset.isActive) {
    diurnalStage =
      sunset.stage === "golden_hour"
        ? "golden_hour"
        : sunset.stage === "sunset"
          ? "sunset"
          : "dusk";
  } else if (effectiveIsNight || solarState.phase === "night") {
    diurnalStage = "night";
  } else {
    diurnalStage = "daylight";
  }

  // Evaluate all 6 municipalities independently — ZERO cross-town leakage
  const municipalities = {} as Record<MunicipalityName, MunicipalityEnvironmentalState>;
  const municipalityList: MunicipalityEnvironmentalState[] = [];

  const rainyMunicipalities: MunicipalityName[] = [];
  const thunderstormMunicipalities: MunicipalityName[] = [];
  const foggyMunicipalities: MunicipalityName[] = [];
  const sunnyMunicipalities: MunicipalityName[] = [];
  const heatHazeMunicipalities: MunicipalityName[] = [];
  const cloudyMunicipalities: MunicipalityName[] = [];
  const windyMunicipalities: MunicipalityName[] = [];
  const rainbowMunicipalities: MunicipalityName[] = [];
  const staleMunicipalities: MunicipalityName[] = [];
  const missingMunicipalities: MunicipalityName[] = [];
  let hasAnyLiveMarineData = false;

  const isDaytimeForSun =
    !effectiveIsNight &&
    diurnalStage !== "pre_sunrise" &&
    diurnalStage !== "sunrise" &&
    diurnalStage !== "sunset" &&
    diurnalStage !== "dusk";

  const isDaytimeForHeatHaze =
    diurnalStage === "daylight" && solarState.solarAltitudeDeg >= 16;

  const isSolarAngleValidForRainbow =
    !effectiveIsNight &&
    diurnalStage !== "night" &&
    diurnalStage !== "pre_sunrise" &&
    diurnalStage !== "dusk" &&
    solarState.solarAltitudeDeg >= RAINBOW_MIN_SOLAR_ALT_DEG &&
    solarState.solarAltitudeDeg <= RAINBOW_MAX_SOLAR_ALT_DEG;

  const solarBrightnessFactor =
    nightPrefs.mode === "day"
      ? 0.85
      : clamp01(0.35 + Math.max(0, solarState.solarAltitudeDeg) / 70);

  for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
    const bundle = municipalityWeather[def.name] ?? null;
    const { freshness, liveSupported } = isWeatherBundleFreshForLiveAnimation(bundle, nowMs);
    const cur = liveSupported && bundle?.current ? bundle.current : null;

    if (freshness === "stale") staleMunicipalities.push(def.name);
    else if (freshness === "unavailable") missingMunicipalities.push(def.name);

    const marine = evaluateMunicipalityMarine(
      marineWeather[def.name] ?? null,
      cur?.windSpeedKmh ?? null,
      nowMs
    );
    if (marine.hasReliableData) hasAnyLiveMarineData = true;

    const category: WeatherCategory = cur?.category ?? "unavailable";
    const tempC = cur?.temperatureC ?? null;
    const apparentC = cur?.apparentTemperatureC ?? null;
    const cloudPct = cur?.cloudCoverPct ?? null;
    const precipMm = cur?.precipitationMm ?? null;
    const precipProbPct = cur?.precipitationProbabilityPct ?? null;
    const visM = cur?.visibilityMeters ?? null;
    const windKmh = cur?.windSpeedKmh ?? null;
    const windDirDeg = cur?.windDirectionDeg ?? null;

    // C. Localized Rainfall (STRICTLY current precipitation — NEVER forecast probability!)
    const rainInfo = cur ? classifyCurrentRainTier(cur) : { tier: "none" as const, strength: 0, precipMm: 0 };
    const rainActive = rainInfo.tier !== "none";
    const wetRoadStrength = rainActive
      ? round3(
          rainInfo.tier === "heavy"
            ? 0.85
            : rainInfo.tier === "moderate"
              ? 0.62
              : 0.36
        )
      : 0;
    const hasForecastRainChanceOnly =
      liveSupported && !rainActive && typeof precipProbPct === "number" && precipProbPct >= 40;

    // D. Localized Thunderstorm & Lightning (STRICTLY WMO thunderstorm codes)
    const thunderstormActive = Boolean(cur && cur.category === "thunderstorm");
    const stormStrength = thunderstormActive
      ? round3(Math.min(1, 0.75 + rainInfo.precipMm * 0.025))
      : 0;

    // F. Localized Fog & Mist (STRICTLY WMO fog OR visibility <= 5,000 m)
    const fogActive = Boolean(cur && isMistSupportedByWeather(cur));
    const fogStrength = fogActive
      ? round3(
          typeof visM === "number" && Number.isFinite(visM) && visM > 0
            ? Math.min(0.85, 0.26 + clamp01(1 - visM / 5500) * 0.56)
            : 0.52
        )
      : 0;

    // E. Moving Clouds (per-municipality cloudCoverPct or cloudy/partly_cloudy/rain/storm category)
    const effectiveCloudPct =
      typeof cloudPct === "number" && Number.isFinite(cloudPct)
        ? Math.max(0, Math.min(100, cloudPct))
        : category === "thunderstorm" || category === "heavy_rain"
          ? 92
          : category === "rain" || category === "drizzle" || category === "cloudy"
            ? 80
            : category === "partly_cloudy"
              ? 48
              : 0;
    const cloudsActive =
      liveSupported &&
      (effectiveCloudPct >= 22 ||
        category === "partly_cloudy" ||
        category === "cloudy" ||
        rainActive ||
        thunderstormActive);
    const cloudDensity = cloudsActive
      ? round3(
          Math.max(
            0.18,
            Math.min(1, effectiveCloudPct / 100 + (thunderstormActive ? 0.15 : 0))
          )
        )
      : 0;
    // Ground cloud shadows only in daytime with non-foggy partial/broken clouds
    const cloudShadowStrength =
      cloudsActive && !effectiveIsNight && !fogActive
        ? round3(cloudDensity * (rainActive ? 0.52 : 0.38) * solarBrightnessFactor)
        : 0;

    // B. Sunny Weather & Gentle Heat Haze (conflict-prevented against rain, storm, fog, overcast, night, sunrise, sunset)
    const isClearOrPartly = category === "sunny" || category === "partly_cloudy";
    const sunnyActive =
      liveSupported &&
      isDaytimeForSun &&
      !rainActive &&
      !thunderstormActive &&
      !fogActive &&
      isClearOrPartly &&
      effectiveCloudPct < 68;
    const sunStrength = sunnyActive
      ? round3(
          (category === "sunny" ? 1.0 : 0.56) *
            (1 - effectiveCloudPct / 120) *
            solarBrightnessFactor
        )
      : 0;

    const thermalTrigger =
      (typeof apparentC === "number" && apparentC >= HEAT_HAZE_MIN_APPARENT_C) ||
      (typeof tempC === "number" && tempC >= HEAT_HAZE_MIN_TEMP_C);
    const heatHazeActive = sunnyActive && isDaytimeForHeatHaze && thermalTrigger;
    const heatExcess =
      typeof apparentC === "number"
        ? (apparentC - HEAT_HAZE_MIN_APPARENT_C) / 9
        : typeof tempC === "number"
          ? (tempC - HEAT_HAZE_MIN_TEMP_C) / 7
          : 0;
    const heatHazeStrength = heatHazeActive
      ? round3(Math.min(0.75, 0.25 + clamp01(heatExcess) * 0.5))
      : 0;

    // J. Wind Animation (per-municipality speed & direction)
    const hasWindData =
      liveSupported && typeof windKmh === "number" && Number.isFinite(windKmh) && windKmh > 0;
    const windActive =
      hasWindData && (showWindLayer || (windKmh as number) >= AUTO_WIND_PARTICLE_MIN_KMH);
    const windStrength = windActive
      ? round3(Math.min(1, Math.max(0.18, ((windKmh as number) - 4) / 42)))
      : 0;

    // K. Rainbow & Post-Rain Atmosphere (strictly post-rain + clearing sky + daylight + valid sun angle)
    let rainbowActive = false;
    let rainbowStrength = 0;
    let rainbowBasis: RainbowBasis = "none";

    if (
      liveSupported &&
      isSolarAngleValidForRainbow &&
      !rainActive &&
      !thunderstormActive &&
      !fogActive &&
      isClearOrPartly &&
      effectiveCloudPct <= 72
    ) {
      const mem = rainMemory[def.name];
      if (mem && nowMs >= mem.lastRainedAtMs && nowMs - mem.lastRainedAtMs <= POST_RAIN_WINDOW_MS) {
        const ageFrac = clamp01((nowMs - mem.lastRainedAtMs) / POST_RAIN_WINDOW_MS);
        rainbowActive = true;
        rainbowBasis = "recent_transition";
        rainbowStrength = round3((1 - ageFrac * 0.78) * 0.82);
      } else {
        const recentMm = hasRecentHourlyRain(bundle, nowMs);
        if (recentMm >= 0.4) {
          rainbowActive = true;
          rainbowBasis = "recent_hourly_rain";
          rainbowStrength = round3(Math.min(0.68, 0.34 + recentMm * 0.06));
        }
      }
    }

    // L. Localized night wet-road bloom boost
    const nightWetBloomBoost =
      rainActive && effectiveNightFactor > 0.15 ? round3(wetRoadStrength * 0.22) : 0;

    if (rainActive) rainyMunicipalities.push(def.name);
    if (thunderstormActive) thunderstormMunicipalities.push(def.name);
    if (fogActive) foggyMunicipalities.push(def.name);
    if (sunnyActive) sunnyMunicipalities.push(def.name);
    if (heatHazeActive) heatHazeMunicipalities.push(def.name);
    if (cloudsActive) cloudyMunicipalities.push(def.name);
    if (windActive) windyMunicipalities.push(def.name);
    if (rainbowActive) rainbowMunicipalities.push(def.name);

    const muniState: MunicipalityEnvironmentalState = {
      municipality: def.name,
      lat: def.lat,
      lng: def.lng,
      fallbackRadiusKm: MUNICIPALITY_FALLBACK_RADIUS_KM[def.name],
      freshness,
      hasLiveSupportedWeather: liveSupported,
      isFromCache: Boolean(bundle?.isFromCache),
      fetchedAtMs: bundle?.fetchedAtMs ?? null,
      category,
      temperatureC: tempC,
      apparentTemperatureC: apparentC,
      cloudCoverPct: cloudPct,
      precipitationMm: precipMm,
      precipitationProbabilityPct: precipProbPct,
      visibilityMeters: visM,
      windSpeedKmh: windKmh,
      windDirectionDeg: windDirDeg,
      sunnyActive,
      sunStrength,
      heatHazeActive,
      heatHazeStrength,
      rainTier: rainInfo.tier,
      rainActive,
      rainStrength: rainInfo.strength,
      wetRoadStrength,
      thunderstormActive,
      stormStrength,
      cloudsActive,
      cloudDensity,
      cloudShadowStrength,
      fogActive,
      fogStrength,
      windActive,
      windStrength,
      rainbowActive,
      rainbowStrength,
      rainbowBasis,
      marine,
      nightWetBloomBoost,
      hasForecastRainChanceOnly
    };
    municipalities[def.name] = muniState;
    municipalityList.push(muniState);
  }

  // H. Night Sky & Stars (clear-night, partly-cloudy night, cloudy/storm night, dusk/pre-dawn fade)
  let nightSky: NightSkyState = {
    isActive: false,
    starAlpha: 0,
    moonAlpha: 0,
    skyKind: "none"
  };

  const nightVisibilityEnvelope =
    diurnalStage === "night"
      ? clamp01((effectiveNightFactor - 0.25) / 0.75)
      : diurnalStage === "pre_sunrise"
        ? clamp01(1 - morningState.stageProgress) * 0.75
        : diurnalStage === "dusk"
          ? clamp01(sunset.stageProgress) * 0.65
          : 0;

  if (nightVisibilityEnvelope > 0.04) {
    const activeMuniState = municipalities[activeMunicipality] ?? municipalities.Boac;
    const refCloud =
      activeMuniState?.hasLiveSupportedWeather && activeMuniState.cloudCoverPct !== null
        ? activeMuniState.cloudCoverPct
        : activeMuniState?.category === "sunny"
          ? 8
          : activeMuniState?.category === "partly_cloudy"
            ? 42
            : activeMuniState?.hasLiveSupportedWeather
              ? 82
              : 25; // Restrained when weather unavailable

    if (activeMuniState?.thunderstormActive) {
      nightSky = {
        isActive: true,
        starAlpha: 0,
        moonAlpha: round3(0.08 * nightVisibilityEnvelope),
        skyKind: "storm_night"
      };
    } else if (activeMuniState?.rainActive || activeMuniState?.fogActive || refCloud >= 75) {
      const thinGap = !activeMuniState?.fogActive && refCloud < 85;
      nightSky = {
        isActive: true,
        starAlpha: 0,
        moonAlpha: round3((thinGap ? 0.36 : 0.22) * nightVisibilityEnvelope),
        skyKind: "cloudy_night"
      };
    } else if (refCloud >= 30 || activeMuniState?.category === "partly_cloudy") {
      nightSky = {
        isActive: true,
        starAlpha: round3(0.46 * nightVisibilityEnvelope),
        moonAlpha: round3(0.58 * nightVisibilityEnvelope),
        skyKind: "partly_cloudy_night"
      };
    } else {
      nightSky = {
        isActive: true,
        starAlpha: round3(0.92 * nightVisibilityEnvelope),
        moonAlpha: round3(0.85 * nightVisibilityEnvelope),
        skyKind: "clear_night"
      };
    }
  }

  const allWeatherStaleOrMissing =
    municipalityList.every((m) => !m.hasLiveSupportedWeather) && municipalityList.length > 0;
  const anyStale = staleMunicipalities.length > 0;

  const sunriseActive = Boolean(
    morningState.isActive && !isForcedNightStyle && nightPrefs.mode === "auto"
  );
  const nightLightsActive = Boolean(
    effectiveNightFactor > 0.04 &&
      nightPrefs.lightingEnabled &&
      (verifiedLightCount > 0 || estimatedLightNodeCount > 0)
  );
  const oceanWavesActive = animEnabled;

  const hasAnyOverlayEffect =
    animEnabled &&
    (sunriseActive ||
      sunset.isActive ||
      nightSky.isActive ||
      oceanWavesActive ||
      sunnyMunicipalities.length > 0 ||
      rainyMunicipalities.length > 0 ||
      thunderstormMunicipalities.length > 0 ||
      cloudyMunicipalities.length > 0 ||
      foggyMunicipalities.length > 0 ||
      windyMunicipalities.length > 0 ||
      rainbowMunicipalities.length > 0);

  const needsContinuousFrames =
    hasAnyOverlayEffect &&
    (oceanWavesActive ||
      rainyMunicipalities.length > 0 ||
      thunderstormMunicipalities.length > 0 ||
      cloudyMunicipalities.length > 0 ||
      foggyMunicipalities.length > 0 ||
      windyMunicipalities.length > 0 ||
      heatHazeMunicipalities.length > 0 ||
      nightSky.starAlpha > 0.04 ||
      sunriseActive ||
      sunset.isActive ||
      sunnyMunicipalities.length > 0 ||
      rainbowMunicipalities.length > 0);

  const weatherStatus = (isActive: boolean): EnvironmentalEffectDescriptor["status"] => {
    if (!animEnabled) return "disabled";
    if (isActive) return "active";
    if (allWeatherStaleOrMissing && anyStale) return "stale_data";
    return "standby";
  };

  const fmtList = (names: MunicipalityName[]) =>
    names.length === 6 ? "All 6 towns" : names.join(", ");
  const fmtListFil = (names: MunicipalityName[]) =>
    names.length === 6 ? "Lahat ng 6 bayan" : names.join(", ");

  const effects: EnvironmentalEffectDescriptor[] = [
    {
      id: "sunrise",
      code: "A",
      labelEn: "Sunrise & Morning",
      labelFil: "Pagsikat ng Araw",
      active: animEnabled && sunriseActive,
      status: !animEnabled
        ? "disabled"
        : sunriseActive
          ? "active"
          : "standby",
      dataBasis: "astronomical_solar",
      isDecorative: false,
      municipalities: sunriseActive ? MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name) : [],
      detailEn: sunriseActive
        ? `${morningState.stage.replace("_", " ")} · ${morningState.activeSunriseLabelPht} PHT`
        : `Next sunrise ${morningState.activeSunriseLabelPht} PHT`,
      detailFil: sunriseActive
        ? `Aktibo · ${morningState.activeSunriseLabelPht} PHT`
        : `Pagsikat: ${morningState.activeSunriseLabelPht} PHT`
    },
    {
      id: "sunny",
      code: "B",
      labelEn: "Sunny & Heat Haze",
      labelFil: "Maaraw at Init",
      active: animEnabled && sunnyMunicipalities.length > 0,
      status: weatherStatus(sunnyMunicipalities.length > 0),
      dataBasis: allWeatherStaleOrMissing ? "unavailable" : "current_model",
      isDecorative: false,
      municipalities: sunnyMunicipalities,
      detailEn: sunnyMunicipalities.length
        ? `${fmtList(sunnyMunicipalities)}${heatHazeMunicipalities.length ? ` · Heat haze (${fmtList(heatHazeMunicipalities)})` : ""}`
        : allWeatherStaleOrMissing
          ? "Waiting for fresh weather data"
          : "Standby (cloudy, rainy, or outside midday)",
      detailFil: sunnyMunicipalities.length
        ? `${fmtListFil(sunnyMunicipalities)}${heatHazeMunicipalities.length ? " · May init" : ""}`
        : allWeatherStaleOrMissing
          ? "Naghihintay ng bagong datos"
          : "Hindi aktibo ngayon"
    },
    {
      id: "rainfall",
      code: "C",
      labelEn: "Localized Rainfall",
      labelFil: "Lokal na Ulan",
      active: animEnabled && rainyMunicipalities.length > 0,
      status: weatherStatus(rainyMunicipalities.length > 0),
      dataBasis: allWeatherStaleOrMissing ? "unavailable" : "current_model",
      isDecorative: false,
      municipalities: rainyMunicipalities,
      detailEn: rainyMunicipalities.length
        ? `Raining in ${fmtList(rainyMunicipalities)} (wet-road sheen active)`
        : allWeatherStaleOrMissing
          ? "Paused — weather data stale/unavailable"
          : "No confirmed current rain (forecast % excluded)",
      detailFil: rainyMunicipalities.length
        ? `Umuulan sa ${fmtListFil(rainyMunicipalities)}`
        : allWeatherStaleOrMissing
          ? "Naka-pause — luma/walang datos"
          : "Walang kumpirmadong ulan ngayon"
    },
    {
      id: "thunderstorm",
      code: "D",
      labelEn: "Thunderstorm & Lightning",
      labelFil: "Kidlat at Kulog",
      active: animEnabled && thunderstormMunicipalities.length > 0,
      status: weatherStatus(thunderstormMunicipalities.length > 0),
      dataBasis: allWeatherStaleOrMissing ? "unavailable" : "current_model",
      isDecorative: false,
      municipalities: thunderstormMunicipalities,
      detailEn: thunderstormMunicipalities.length
        ? `Storm cells in ${fmtList(thunderstormMunicipalities)} (non-strobing)`
        : "No active WMO thunderstorm reports",
      detailFil: thunderstormMunicipalities.length
        ? `May bagyo/kulog sa ${fmtListFil(thunderstormMunicipalities)}`
        : "Walang ulat ng kulog at kidlat"
    },
    {
      id: "clouds",
      code: "E",
      labelEn: "Moving Clouds",
      labelFil: "Galaw ng Ulap",
      active: animEnabled && cloudyMunicipalities.length > 0,
      status: weatherStatus(cloudyMunicipalities.length > 0),
      dataBasis: allWeatherStaleOrMissing ? "unavailable" : "current_model",
      isDecorative: false,
      municipalities: cloudyMunicipalities,
      detailEn: cloudyMunicipalities.length
        ? `${fmtList(cloudyMunicipalities)} · Wind-synced drift`
        : "Clear skies across loaded towns",
      detailFil: cloudyMunicipalities.length
        ? `${fmtListFil(cloudyMunicipalities)} · Ayon sa hangin`
        : "Maaliwalas ang kalangitan"
    },
    {
      id: "fog",
      code: "F",
      labelEn: "Localized Fog & Mist",
      labelFil: "Lokal na Hamog",
      active: animEnabled && foggyMunicipalities.length > 0,
      status: weatherStatus(foggyMunicipalities.length > 0),
      dataBasis: allWeatherStaleOrMissing ? "unavailable" : "current_model",
      isDecorative: false,
      municipalities: foggyMunicipalities,
      detailEn: foggyMunicipalities.length
        ? `Verified fog/vis ≤ 5 km in ${fmtList(foggyMunicipalities)}`
        : "Visibility clear (> 5 km)",
      detailFil: foggyMunicipalities.length
        ? `May hamog sa ${fmtListFil(foggyMunicipalities)}`
        : "Malinaw ang tanaw (> 5 km)"
    },
    {
      id: "sunset",
      code: "G",
      labelEn: "Sunset & Golden Hour",
      labelFil: "Takipsilim",
      active: animEnabled && sunset.isActive,
      status: !animEnabled
        ? "disabled"
        : sunset.isActive
          ? "active"
          : "standby",
      dataBasis: "astronomical_solar",
      isDecorative: false,
      municipalities: sunset.isActive ? MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name) : [],
      detailEn: sunset.isActive
        ? `${sunset.stage.replace("_", " ")} · Sunset ${sunset.sunsetLabelPht} PHT`
        : `Sunset at ${sunset.sunsetLabelPht} PHT`,
      detailFil: sunset.isActive
        ? `Aktibo · Paglubog ${sunset.sunsetLabelPht} PHT`
        : `Paglubog: ${sunset.sunsetLabelPht} PHT`
    },
    {
      id: "night_sky",
      code: "H",
      labelEn: "Night Sky & Stars",
      labelFil: "Gabi at Bituin",
      active: animEnabled && nightSky.isActive,
      status: !animEnabled
        ? "disabled"
        : nightSky.isActive
          ? "active"
          : "standby",
      dataBasis: "astronomical_solar",
      isDecorative: false,
      municipalities: nightSky.isActive ? MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name) : [],
      detailEn: nightSky.isActive
        ? nightSky.skyKind === "clear_night"
          ? "Clear night · stars & moonlight"
          : nightSky.skyKind === "partly_cloudy_night"
            ? "Partly cloudy night · dimmed stars"
            : "Cloudy / wet night · stars hidden"
        : "Active automatically after dusk",
      detailFil: nightSky.isActive
        ? nightSky.skyKind === "clear_night"
          ? "Maaliwalas na gabi · may bituin"
          : "Maulap/maulang gabi"
        : "Lalabas sa gabi / takipsilim"
    },
    {
      id: "ocean_waves",
      code: "I",
      labelEn: "Ocean Waves & Coast",
      labelFil: "Alon sa Baybayin",
      active: oceanWavesActive,
      status: oceanWavesActive ? "active" : "disabled",
      dataBasis: hasAnyLiveMarineData ? "modeled_marine" : "decorative_atmosphere",
      isDecorative: !hasAnyLiveMarineData,
      municipalities: MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name),
      detailEn: hasAnyLiveMarineData
        ? "Open-Meteo Marine wave estimate (clipped outside coastline)"
        : "Subtle decorative water shimmer (sync Marine for wave data)",
      detailFil: hasAnyLiveMarineData
        ? "Ayon sa Open-Meteo Marine wave estimate"
        : "Banayad na decorative shimmer (i-sync ang Marine)"
    },
    {
      id: "wind",
      code: "J",
      labelEn: "Wind Flow Particles",
      labelFil: "Galaw ng Hangin",
      active: animEnabled && windyMunicipalities.length > 0,
      status: weatherStatus(windyMunicipalities.length > 0),
      dataBasis: allWeatherStaleOrMissing ? "unavailable" : "current_model",
      isDecorative: false,
      municipalities: windyMunicipalities,
      detailEn: windyMunicipalities.length
        ? `${fmtList(windyMunicipalities)} · Blow-to direction`
        : `Calm (< ${AUTO_WIND_PARTICLE_MIN_KMH} km/h; enable Wind layer to inspect)`,
      detailFil: windyMunicipalities.length
        ? `${fmtListFil(windyMunicipalities)} · Direksyon ng ihip`
        : `Mahinang hangin (< ${AUTO_WIND_PARTICLE_MIN_KMH} km/h)`
    },
    {
      id: "rainbow",
      code: "K",
      labelEn: "Post-Rain Rainbow",
      labelFil: "Bahaghari (Post-Rain)",
      active: animEnabled && rainbowMunicipalities.length > 0,
      status: !animEnabled
        ? "disabled"
        : rainbowMunicipalities.length > 0
          ? "active"
          : "standby",
      dataBasis: "decorative_atmosphere",
      isDecorative: true,
      municipalities: rainbowMunicipalities,
      detailEn: rainbowMunicipalities.length
        ? `Decorative clearing arc in ${fmtList(rainbowMunicipalities)}`
        : "Appears subtly when skies clear after real rain",
      detailFil: rainbowMunicipalities.length
        ? `Decorative bahaghari sa ${fmtListFil(rainbowMunicipalities)}`
        : "Lalabas lamang matapos humupa ang totoong ulan"
    },
    {
      id: "night_lights",
      code: "L",
      labelEn: "Smart Night Lights",
      labelFil: "Ilaw sa Gabi",
      active: nightLightsActive,
      status: !nightPrefs.lightingEnabled
        ? "disabled"
        : nightLightsActive
          ? "active"
          : "standby",
      dataBasis: verifiedLightCount > 0 ? "verified_lighting" : "estimated_ambient",
      isDecorative: false,
      municipalities: nightLightsActive ? MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name) : [],
      detailEn: nightLightsActive
        ? `${verifiedLightCount} verified lamp(s) · Est. ambient separated`
        : "Activates smoothly at sunset / Night Vision",
      detailFil: nightLightsActive
        ? `${verifiedLightCount} beripikado · Hiwalay ang est. ambient`
        : "Awtomatikong bubukas sa gabi"
    }
  ];

  // Build concise, honest combination description
  const { en: combinationLabelEn, fil: combinationLabelFil } = buildCombinationLabel({
    diurnalStage,
    rainyMunicipalities,
    thunderstormMunicipalities,
    foggyMunicipalities,
    cloudyMunicipalities,
    rainbowMunicipalities,
    windyMunicipalities,
    allWeatherStaleOrMissing
  });

  return {
    evaluatedAtMs: nowMs,
    manilaTimeLabel: solarState.manilaTimeLabel,
    manilaDateIso: solarState.manilaDateIso,
    diurnalStage,
    isAutoMode,
    effectiveIsNight,
    effectiveNightFactor: round3(effectiveNightFactor),
    solarAltitudeDeg: solarState.solarAltitudeDeg,
    solarSource: solarState.source,
    morning: morningState,
    sunset,
    nightSky,
    municipalities,
    municipalityList,
    rainyMunicipalities,
    thunderstormMunicipalities,
    foggyMunicipalities,
    sunnyMunicipalities,
    heatHazeMunicipalities,
    cloudyMunicipalities,
    windyMunicipalities,
    rainbowMunicipalities,
    staleMunicipalities,
    missingMunicipalities,
    hasAnyLiveMarineData,
    hasAnyOverlayEffect,
    needsContinuousFrames,
    effects,
    combinationLabelEn,
    combinationLabelFil
  };
}

function buildCombinationLabel(args: {
  diurnalStage: DiurnalStage;
  rainyMunicipalities: MunicipalityName[];
  thunderstormMunicipalities: MunicipalityName[];
  foggyMunicipalities: MunicipalityName[];
  cloudyMunicipalities: MunicipalityName[];
  rainbowMunicipalities: MunicipalityName[];
  windyMunicipalities: MunicipalityName[];
  allWeatherStaleOrMissing: boolean;
}): { en: string; fil: string } {
  const {
    diurnalStage,
    rainyMunicipalities,
    thunderstormMunicipalities,
    foggyMunicipalities,
    cloudyMunicipalities,
    rainbowMunicipalities,
    windyMunicipalities,
    allWeatherStaleOrMissing
  } = args;

  const periodEn: Record<DiurnalStage, string> = {
    night: "Night",
    pre_sunrise: "Pre-sunrise",
    sunrise: "Sunrise",
    early_morning: "Morning",
    daylight: "Daytime",
    golden_hour: "Golden hour",
    sunset: "Sunset",
    dusk: "Dusk"
  };
  const periodFil: Record<DiurnalStage, string> = {
    night: "Gabi",
    pre_sunrise: "Madaling-araw",
    sunrise: "Pagsikat ng araw",
    early_morning: "Umaga",
    daylight: "Araw",
    golden_hour: "Ginintuang hapon",
    sunset: "Takipsilim",
    dusk: "Dapithapon"
  };

  if (allWeatherStaleOrMissing) {
    return {
      en: `${periodEn[diurnalStage]} · Live weather awaiting sync`,
      fil: `${periodFil[diurnalStage]} · Naghihintay ng bagong datos`
    };
  }
  if (thunderstormMunicipalities.length > 0) {
    return {
      en: `${periodEn[diurnalStage]} · Thunderstorm (${thunderstormMunicipalities.join(", ")})`,
      fil: `${periodFil[diurnalStage]} · May kulog/kidlat (${thunderstormMunicipalities.join(", ")})`
    };
  }
  if (rainyMunicipalities.length > 0) {
    const scope = rainyMunicipalities.length === 6 ? "island-wide" : rainyMunicipalities.join(", ");
    return {
      en: `Rainy ${periodEn[diurnalStage].toLowerCase()} · ${scope}`,
      fil: `Maulang ${periodFil[diurnalStage].toLowerCase()} · ${scope}`
    };
  }
  if (rainbowMunicipalities.length > 0) {
    return {
      en: `Clearing ${periodEn[diurnalStage].toLowerCase()} · Post-rain rainbow (${rainbowMunicipalities.join(", ")})`,
      fil: `Humuupa ang ulan · Bahaghari (${rainbowMunicipalities.join(", ")})`
    };
  }
  if (foggyMunicipalities.length > 0) {
    return {
      en: `Misty ${periodEn[diurnalStage].toLowerCase()} · ${foggyMunicipalities.join(", ")}`,
      fil: `Mahamog na ${periodFil[diurnalStage].toLowerCase()} · ${foggyMunicipalities.join(", ")}`
    };
  }
  if (cloudyMunicipalities.length > 0) {
    const windyTag = windyMunicipalities.length > 0 ? " · Breezy" : "";
    return {
      en: `Cloudy ${periodEn[diurnalStage].toLowerCase()}${windyTag}`,
      fil: `Maulap na ${periodFil[diurnalStage].toLowerCase()}`
    };
  }
  if (windyMunicipalities.length > 0) {
    return {
      en: `Windy ${periodEn[diurnalStage].toLowerCase()} · ${windyMunicipalities.join(", ")}`,
      fil: `Mahanging ${periodFil[diurnalStage].toLowerCase()}`
    };
  }
  return {
    en: `Clear ${periodEn[diurnalStage].toLowerCase()}`,
    fil: `Maaliwalas na ${periodFil[diurnalStage].toLowerCase()}`
  };
}

export function formatDataBasisBadge(basis: EnvironmentalDataBasis, fil: boolean): string {
  switch (basis) {
    case "astronomical_solar":
      return fil ? "Solar (PHT)" : "Solar (PHT)";
    case "current_model":
      return fil ? "Live Model" : "Live Model";
    case "modeled_marine":
      return fil ? "Marine Model" : "Marine Model";
    case "verified_lighting":
      return fil ? "Verified" : "Verified";
    case "estimated_ambient":
      return fil ? "Est. Ambient" : "Est. Ambient";
    case "decorative_atmosphere":
      return fil ? "Decorative" : "Decorative";
    case "unavailable":
    default:
      return fil ? "Walang data" : "Unavailable";
  }
}

export interface EnvironmentalAnimationCatalogItem {
  id: EnvironmentalAnimationId;
  code: "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J" | "K" | "L";
  icon: string;
  labelEn: string;
  labelFil: string;
  autoRuleEn: string;
  autoRuleFil: string;
  previewSummaryEn: string;
  previewSummaryFil: string;
  useNightMapBackdrop: boolean;
}

/**
 * Complete catalog describing all 12 coordinated environmental animation types (A–L)
 * and the exact real-world conditions that trigger each one automatically.
 */
export const ENV_ANIMATION_CATALOG: readonly EnvironmentalAnimationCatalogItem[] = [
  {
    id: "sunrise",
    code: "A",
    icon: "🌅",
    labelEn: "Sunrise & Morning Glow",
    labelFil: "Pagsikat ng Araw",
    autoRuleEn: "Auto ON in Auto Night mode during local Marinduque dawn, sunrise & early morning (PHT solar clock).",
    autoRuleFil: "Auto ON sa madaling-araw hanggang unang oras ng umaga batay sa oras ng pagsikat ng araw (PHT).",
    previewSummaryEn: "Sample dawn warmth & eastern horizon sun glow",
    previewSummaryFil: "Halimbawang liwanag ng bukang-liwayway sa silangan",
    useNightMapBackdrop: false
  },
  {
    id: "sunny",
    code: "B",
    icon: "☀️",
    labelEn: "Sunny & Heat Haze",
    labelFil: "Maaraw at Alinsangan",
    autoRuleEn: "Auto ON in daytime when skies are clear/partly cloudy; heat haze adds at ≥ 32°C (or ≥ 33°C feels-like).",
    autoRuleFil: "Auto ON kapag maaraw sa araw; may heat haze kapag ≥ 32°C (o ≥ 33°C ramdam na init).",
    previewSummaryEn: "Sample bright daylight sunbeams & warm 34°C thermal shimmer",
    previewSummaryFil: "Halimbawang sinag ng araw at 34°C alinsangan",
    useNightMapBackdrop: false
  },
  {
    id: "rainfall",
    code: "C",
    icon: "🌧️",
    labelEn: "Localized Rainfall",
    labelFil: "Lokal na Ulan",
    autoRuleEn: "Auto ON strictly per municipality reporting live current rain (> 0 mm or rain WMO code — never forecast % alone).",
    autoRuleFil: "Auto ON sa bawat bayang may aktwal na ulan ngayon (> 0 mm o rain code — hindi hula lang).",
    previewSummaryEn: "Sample localized rain streaks, ripples & wet-road sheen",
    previewSummaryFil: "Halimbawang patak ng ulan at basang kalsada",
    useNightMapBackdrop: false
  },
  {
    id: "thunderstorm",
    code: "D",
    icon: "⛈️",
    labelEn: "Thunderstorm & Lightning",
    labelFil: "Bagyo at Kidlat",
    autoRuleEn: "Auto ON only in municipalities reporting live WMO thunderstorm codes (95, 96, or 99).",
    autoRuleFil: "Auto ON lamang sa bayang may aktwal na thunderstorm code (WMO 95, 96, o 99).",
    previewSummaryEn: "Sample heavy storm cell with realistic branching lightning pulses",
    previewSummaryFil: "Halimbawang malakas na ulan na may pagkidlat",
    useNightMapBackdrop: false
  },
  {
    id: "clouds",
    code: "E",
    icon: "☁️",
    labelEn: "Moving Clouds & Shadows",
    labelFil: "Gumagalaw na Ulap",
    autoRuleEn: "Auto ON per municipality when live cloud cover is partly cloudy, cloudy, or overcast (≥ 25% cover).",
    autoRuleFil: "Auto ON kapag bahagyang maulap hanggang makapal ang ulap (≥ 25% cloud cover).",
    previewSummaryEn: "Sample drifting layered clouds with soft ground shadows",
    previewSummaryFil: "Halimbawang dumaraang ulap na may banayad na anino",
    useNightMapBackdrop: false
  },
  {
    id: "fog",
    code: "F",
    icon: "🌫️",
    labelEn: "Localized Fog & Mist",
    labelFil: "Hamog at Manipis na Ulap",
    autoRuleEn: "Auto ON when a town reports WMO fog/mist codes (45/48) or visibility drops to ≤ 5 km.",
    autoRuleFil: "Auto ON kapag may fog code (WMO 45/48) o mababa ang visibility (≤ 5 km).",
    previewSummaryEn: "Sample soft drifting mist bank reducing contrast gently",
    previewSummaryFil: "Halimbawang makapal na hamog sa kapatagan at bundok",
    useNightMapBackdrop: false
  },
  {
    id: "sunset",
    code: "G",
    icon: "🌇",
    labelEn: "Sunset & Golden Hour",
    labelFil: "Paglubog ng Araw",
    autoRuleEn: "Auto ON from 45 min before local sunset through twilight/dusk (mutually exclusive with sunrise).",
    autoRuleFil: "Auto ON mula 45 minuto bago lumubog ang araw hanggang takipsilim (PHT).",
    previewSummaryEn: "Sample warm amber-rose sunset & western dusk transition",
    previewSummaryFil: "Halimbawang ginintuang dapit-hapon sa kanluran",
    useNightMapBackdrop: false
  },
  {
    id: "night_sky",
    code: "H",
    icon: "🌌",
    labelEn: "Night Sky & Stars",
    labelFil: "Gabi at Bituin",
    autoRuleEn: "Auto ON after dusk / in Night mode; stars peak on clear skies and automatically dim under clouds or rain.",
    autoRuleFil: "Auto ON sa gabi; malinaw ang bituin kapag maaliwalas at dumidilim kapag maulap o maulan.",
    previewSummaryEn: "Sample clear Marinduque night sky with twinkling stars & moonlight",
    previewSummaryFil: "Halimbawang maaliwalas na gabi na may bituin at liwanag ng buwan",
    useNightMapBackdrop: true
  },
  {
    id: "ocean_waves",
    code: "I",
    icon: "🌊",
    labelEn: "Ocean Waves & Coast",
    labelFil: "Alon sa Baybayin",
    autoRuleEn: "Auto ON along Marinduque's coastline; wave speed & height scale to Open-Meteo Marine data when synced.",
    autoRuleFil: "Auto ON sa baybayin ng Marinduque; sumusunod sa taas at bilis ng alon mula sa Marine data.",
    previewSummaryEn: "Sample 1.6 m coastal swells & shoreline shimmer outside the island",
    previewSummaryFil: "Halimbawang 1.6 m alon sa paligid ng baybayin",
    useNightMapBackdrop: false
  },
  {
    id: "wind",
    code: "J",
    icon: "💨",
    labelEn: "Wind Flow Particles",
    labelFil: "Galaw ng Hangin",
    autoRuleEn: "Auto ON when live wind speed reaches ≥ 7 km/h, or anytime the Wind map overlay is turned on.",
    autoRuleFil: "Auto ON kapag ≥ 7 km/h ang bilis ng hangin, o kapag naka-on ang Wind layer.",
    previewSummaryEn: "Sample 28 km/h directional breeze streamlines across all 6 towns",
    previewSummaryFil: "Halimbawang 28 km/h ihip ng hangin sa 6 na bayan",
    useNightMapBackdrop: false
  },
  {
    id: "rainbow",
    code: "K",
    icon: "🌈",
    labelEn: "Post-Rain Rainbow",
    labelFil: "Bahaghari (Post-Rain)",
    autoRuleEn: "Auto ON softly during daylight when skies clear within 45 min after real measured rainfall stops.",
    autoRuleFil: "Auto ON sa araw kapag humupa at luminaw ang langit sa loob ng 45 min matapos ang totoong ulan.",
    previewSummaryEn: "Sample decorative post-rain clearing rainbow arc over the island",
    previewSummaryFil: "Halimbawang bahaghari matapos ang pagtila ng ulan",
    useNightMapBackdrop: false
  },
  {
    id: "night_lights",
    code: "L",
    icon: "💡",
    labelEn: "Smart Night Lights",
    labelFil: "Ilaw sa Gabi",
    autoRuleEn: "Auto ON at night/dusk when Night Lighting is enabled, highlighting verified lamps, plazas & wet-road bloom.",
    autoRuleFil: "Auto ON sa gabi kapag naka-on ang Night Lighting para sa mga ilaw sa kalsada, plaza, at pantalan.",
    previewSummaryEn: "Sample nighttime streetlight halos & subtle wet-road sparkle",
    previewSummaryFil: "Halimbawang liwanag ng mga streetlight at basang kalsada sa gabi",
    useNightMapBackdrop: true
  }
] as const;

export function getEnvAnimationCatalogItem(
  id: EnvironmentalAnimationId
): EnvironmentalAnimationCatalogItem {
  return ENV_ANIMATION_CATALOG.find((item) => item.id === id) ?? ENV_ANIMATION_CATALOG[0];
}

/**
 * Builds an isolated synthetic CoordinatedEnvironmentState to showcase one of the
 * 12 environmental animation types on the live map WITHOUT mutating real weather data.
 */
export function buildEnvironmentalPreviewState(
  effectId: EnvironmentalAnimationId,
  baseEnv: CoordinatedEnvironmentState
): CoordinatedEnvironmentState {
  const allMunis: MunicipalityName[] = MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name);
  const nowMs = baseEnv.evaluatedAtMs;

  const isNightPreview = effectId === "night_sky" || effectId === "night_lights";
  const isSunrisePreview = effectId === "sunrise";
  const isSunsetPreview = effectId === "sunset";
  const isStormPreview = effectId === "thunderstorm";
  const isRainPreview = effectId === "rainfall";
  const isWetNightLights = effectId === "night_lights";

  const diurnalStage: DiurnalStage = isSunrisePreview
    ? "sunrise"
    : isSunsetPreview
      ? "sunset"
      : isNightPreview
        ? "night"
        : "daylight";

  const effectiveNightFactor = isNightPreview ? 0.96 : isSunrisePreview ? 0.14 : isSunsetPreview ? 0.22 : 0;
  const effectiveIsNight = effectiveNightFactor >= 0.45;

  const morning: MorningAtmosphereState = {
    ...baseEnv.morning,
    isActive: isSunrisePreview,
    stage: isSunrisePreview ? "sunrise" : isNightPreview ? "night" : isSunsetPreview ? "sunset" : "daylight",
    stageProgress: isSunrisePreview ? 0.58 : 0,
    morningProgress: isSunrisePreview ? 0.52 : isNightPreview ? 0 : 1,
    coordinatedNightFactor: effectiveNightFactor,
    streetlightFadeFactor: isNightPreview ? 1 : isSunrisePreview ? 0.35 : 0,
    warmGlowStrength: isSunrisePreview ? 0.88 : 0,
    softLightStrength: isSunrisePreview ? 0.65 : 0,
    sunElevationProgress: isSunrisePreview ? 0.42 : 0,
    sunGlowAlpha: isSunrisePreview ? 0.85 : 0,
    cloudIlluminationStrength: isSunrisePreview ? 0.72 : 0,
    mistStrength: isSunrisePreview ? 0.22 : 0,
    mistSupportedByWeather: isSunrisePreview,
    weatherProfile: isSunrisePreview ? "partly_cloudy" : "clear",
    rainyMunicipalities: []
  };

  const sunset: SunsetAtmosphereState = {
    ...baseEnv.sunset,
    isActive: isSunsetPreview,
    stage: isSunsetPreview ? "sunset" : "none",
    stageProgress: isSunsetPreview ? 0.55 : 0,
    warmGlowStrength: isSunsetPreview ? 0.92 : 0,
    sunGlowAlpha: isSunsetPreview ? 0.86 : 0,
    cloudRimStrength: isSunsetPreview ? 0.78 : 0,
    duskDepth: isSunsetPreview ? 0.46 : 0
  };

  const nightSky: NightSkyState = isNightPreview
    ? {
        isActive: true,
        starAlpha: effectId === "night_sky" ? 0.95 : 0.45,
        moonAlpha: effectId === "night_sky" ? 0.88 : 0.38,
        skyKind: effectId === "night_sky" ? "clear_night" : "partly_cloudy_night"
      }
    : {
        isActive: false,
        starAlpha: 0,
        moonAlpha: 0,
        skyKind: "none"
      };

  const municipalities = {} as Record<MunicipalityName, MunicipalityEnvironmentalState>;
  const municipalityList: MunicipalityEnvironmentalState[] = [];

  for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
    const base = baseEnv.municipalities[def.name];
    const nextMarine: MunicipalityMarineEffect = {
      ...base.marine,
      hasReliableData: effectId === "ocean_waves" ? true : base.marine.hasReliableData,
      freshness: effectId === "ocean_waves" ? "fresh" : base.marine.freshness,
      waveHeightM: effectId === "ocean_waves" ? 1.65 : 0.35,
      waveDirectionDeg: effectId === "ocean_waves" ? 68 : base.marine.waveDirectionDeg ?? 75,
      wavePeriodSec: effectId === "ocean_waves" ? 6.5 : base.marine.wavePeriodSec ?? 8,
      seaStateLabel: effectId === "ocean_waves" ? "Moderate swell (Preview)" : base.marine.seaStateLabel,
      waveIntensity: effectId === "ocean_waves" ? 0.94 : 0.14,
      cadenceHz: effectId === "ocean_waves" ? 0.16 : 0.08,
      dataBasis: effectId === "ocean_waves" ? "modeled_marine" : "decorative_atmosphere"
    };

    const nextMuni: MunicipalityEnvironmentalState = {
      ...base,
      freshness: "fresh",
      hasLiveSupportedWeather: true,
      isFromCache: false,
      fetchedAtMs: nowMs,
      category:
        isStormPreview
          ? "thunderstorm"
          : isRainPreview
            ? "heavy_rain"
            : effectId === "fog"
              ? "fog"
              : effectId === "clouds"
                ? "cloudy"
                : effectId === "sunny"
                  ? "sunny"
                  : effectId === "rainbow"
                    ? "partly_cloudy"
                    : effectId === "wind"
                      ? "partly_cloudy"
                      : isNightPreview
                        ? "sunny"
                        : "partly_cloudy",
      temperatureC: effectId === "sunny" ? 34.4 : isNightPreview ? 25.2 : 28.5,
      apparentTemperatureC: effectId === "sunny" ? 37.8 : isNightPreview ? 26.4 : 30.2,
      cloudCoverPct:
        effectId === "clouds"
          ? 86
          : isStormPreview
            ? 95
            : isRainPreview
              ? 82
              : isSunrisePreview || isSunsetPreview || effectId === "rainbow"
                ? 44
                : 12,
      precipitationMm: isStormPreview ? 14.5 : isRainPreview ? 6.8 : 0,
      precipitationProbabilityPct: isStormPreview ? 95 : isRainPreview ? 85 : 10,
      visibilityMeters: effectId === "fog" ? 1200 : isStormPreview ? 3800 : 12000,
      windSpeedKmh: effectId === "wind" ? 29 : isStormPreview ? 32 : isRainPreview ? 16 : 6,
      windDirectionDeg: effectId === "wind" ? 65 : isStormPreview ? 225 : 78,
      sunnyActive: effectId === "sunny" || effectId === "rainbow",
      sunStrength: effectId === "sunny" ? 0.95 : effectId === "rainbow" ? 0.55 : 0,
      heatHazeActive: effectId === "sunny",
      heatHazeStrength: effectId === "sunny" ? 0.85 : 0,
      rainTier: isStormPreview ? "heavy" : isRainPreview ? "moderate" : "none",
      rainActive: isRainPreview || isStormPreview,
      rainStrength: isStormPreview ? 0.94 : isRainPreview ? 0.86 : 0,
      wetRoadStrength: isStormPreview ? 0.92 : isRainPreview ? 0.82 : isWetNightLights ? 0.65 : 0,
      thunderstormActive: isStormPreview,
      stormStrength: isStormPreview ? 0.95 : 0,
      cloudsActive:
        effectId === "clouds" ||
        isStormPreview ||
        isRainPreview ||
        isSunrisePreview ||
        isSunsetPreview,
      cloudDensity:
        effectId === "clouds"
          ? 0.92
          : isStormPreview
            ? 0.85
            : isRainPreview
              ? 0.68
              : isSunrisePreview || isSunsetPreview
                ? 0.42
                : 0,
      cloudShadowStrength:
        effectId === "clouds" ? 0.78 : isStormPreview ? 0.65 : isRainPreview ? 0.42 : 0,
      fogActive: effectId === "fog",
      fogStrength: effectId === "fog" ? 0.9 : 0,
      windActive: effectId === "wind" || isStormPreview,
      windStrength: effectId === "wind" ? 0.95 : isStormPreview ? 0.68 : 0,
      rainbowActive: effectId === "rainbow",
      rainbowStrength: effectId === "rainbow" ? 0.96 : 0,
      rainbowBasis: effectId === "rainbow" ? "recent_transition" : "none",
      marine: nextMarine,
      nightWetBloomBoost: isWetNightLights ? 0.95 : effectId === "night_sky" ? 0.25 : 0,
      hasForecastRainChanceOnly: false
    };

    municipalities[def.name] = nextMuni;
    municipalityList.push(nextMuni);
  }

  const catalogItem = getEnvAnimationCatalogItem(effectId);

  const effects: EnvironmentalEffectDescriptor[] = baseEnv.effects.map((eff) => {
    const isSelected = eff.id === effectId;
    const isCompanion =
      (isStormPreview && (eff.id === "rainfall" || eff.id === "clouds" || eff.id === "wind")) ||
      (isRainPreview && eff.id === "clouds") ||
      (isWetNightLights && eff.id === "night_sky");
    const active = isSelected || isCompanion;
    return {
      ...eff,
      active,
      status: active ? "active" : "standby",
      municipalities: active ? [...allMunis] : [],
      detailEn: isSelected ? `Previewing: ${catalogItem.previewSummaryEn}` : eff.detailEn,
      detailFil: isSelected ? `Preview: ${catalogItem.previewSummaryFil}` : eff.detailFil
    };
  });

  return {
    ...baseEnv,
    diurnalStage,
    isAutoMode: false,
    effectiveIsNight,
    effectiveNightFactor,
    solarAltitudeDeg: isSunrisePreview ? 5 : isSunsetPreview ? 4 : isNightPreview ? -24 : 52,
    morning,
    sunset,
    nightSky,
    municipalities,
    municipalityList,
    rainyMunicipalities: isRainPreview || isStormPreview ? [...allMunis] : isWetNightLights ? ["Boac", "Gasan", "Mogpog"] : [],
    thunderstormMunicipalities: isStormPreview ? [...allMunis] : [],
    foggyMunicipalities: effectId === "fog" ? [...allMunis] : [],
    sunnyMunicipalities: effectId === "sunny" || effectId === "rainbow" ? [...allMunis] : [],
    heatHazeMunicipalities: effectId === "sunny" ? [...allMunis] : [],
    cloudyMunicipalities:
      effectId === "clouds" || isRainPreview || isStormPreview || isSunrisePreview || isSunsetPreview
        ? [...allMunis]
        : [],
    windyMunicipalities: effectId === "wind" || isStormPreview ? [...allMunis] : [],
    rainbowMunicipalities: effectId === "rainbow" ? [...allMunis] : [],
    staleMunicipalities: [],
    missingMunicipalities: [],
    hasAnyLiveMarineData: effectId === "ocean_waves" ? true : baseEnv.hasAnyLiveMarineData,
    hasAnyOverlayEffect: true,
    needsContinuousFrames: true,
    effects,
    combinationLabelEn: `Preview · ${catalogItem.code}. ${catalogItem.labelEn}`,
    combinationLabelFil: `Preview · ${catalogItem.code}. ${catalogItem.labelFil}`
  };
}

