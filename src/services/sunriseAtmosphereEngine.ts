import type {
  MorningAtmosphereState,
  MorningStage,
  MorningWeatherProfile,
  MunicipalitySunriseInfo,
  NightVisionPrefs,
  SolarState,
  SunriseAnimationIntensity,
  SunriseTimingPreset,
  SunriseTransitionConfig
} from "../types/nightVision";
import type {
  CurrentWeatherReading,
  LocationWeatherBundle,
  MunicipalityName
} from "../types/weather";
import {
  MARINDUQUE_SOLAR_LAT,
  MARINDUQUE_SOLAR_LNG,
  computeNoaaSolarTimes,
  evaluateSolarState,
  formatPhtClock
} from "./nightVisionEngine";
import { MARINDUQUE_MUNICIPALITY_COORDS } from "./weatherValidation";

/**
 * Visibility threshold (meters) below which verified morning mist/fog rendering is permitted.
 * Mist is NEVER rendered solely because it is morning.
 */
export const VERIFIED_MIST_VISIBILITY_M = 5000;

/**
 * Configurable sunrise transition duration presets (in minutes relative to actual local sunrise).
 * - compact: 20m pre-dawn + 15m sunrise core + 25m early morning (60m total)
 * - standard: 30m pre-dawn + 22m sunrise core + 45m early morning (97m total)
 * - extended: 40m pre-dawn + 30m sunrise core + 60m early morning (130m total)
 */
export const SUNRISE_TIMING_PRESETS: Record<SunriseTimingPreset, SunriseTransitionConfig> = {
  compact: {
    preSunriseMinutes: 20,
    sunriseCoreMinutes: 15,
    earlyMorningMinutes: 25
  },
  standard: {
    preSunriseMinutes: 30,
    sunriseCoreMinutes: 22,
    earlyMorningMinutes: 45
  },
  extended: {
    preSunriseMinutes: 40,
    sunriseCoreMinutes: 30,
    earlyMorningMinutes: 60
  }
};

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

export function resolveSunriseConfig(
  preset: SunriseTimingPreset,
  customOverride?: Partial<SunriseTransitionConfig>
): SunriseTransitionConfig {
  const base = SUNRISE_TIMING_PRESETS[preset] ?? SUNRISE_TIMING_PRESETS.standard;
  if (!customOverride) return base;
  const clampMin = (v: number | undefined, fallback: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;
  return {
    preSunriseMinutes: clampMin(customOverride.preSunriseMinutes, base.preSunriseMinutes, 5, 75),
    sunriseCoreMinutes: clampMin(customOverride.sunriseCoreMinutes, base.sunriseCoreMinutes, 5, 60),
    earlyMorningMinutes: clampMin(customOverride.earlyMorningMinutes, base.earlyMorningMinutes, 10, 120)
  };
}

export function isRainyReading(cur: CurrentWeatherReading | null | undefined): boolean {
  if (!cur) return false;
  if (
    cur.category === "drizzle" ||
    cur.category === "rain" ||
    cur.category === "heavy_rain" ||
    cur.category === "thunderstorm"
  ) {
    return true;
  }
  const precip = typeof cur.precipitationMm === "number" ? cur.precipitationMm : 0;
  const rain = typeof cur.rainMm === "number" ? cur.rainMm : 0;
  return precip >= 0.2 || rain >= 0.2;
}

/**
 * Returns true strictly when real weather observations support fog or mist
 * (WMO fog code OR reliable visibility <= 5,000 m). Never triggers from time of day alone.
 */
export function isMistSupportedByWeather(cur: CurrentWeatherReading | null | undefined): boolean {
  if (!cur || cur.category === "unavailable") return false;
  if (cur.category === "fog") return true;
  if (
    typeof cur.visibilityMeters === "number" &&
    Number.isFinite(cur.visibilityMeters) &&
    cur.visibilityMeters > 0 &&
    cur.visibilityMeters <= VERIFIED_MIST_VISIBILITY_M
  ) {
    return true;
  }
  return false;
}

/**
 * Classifies actual Weather Portal current telemetry into a restrained morning lighting profile.
 * Never uses sunrise animation to falsely imply sunny/clear weather during overcast or rainy mornings.
 */
export function classifyMorningWeatherProfile(
  cur: CurrentWeatherReading | null | undefined
): MorningWeatherProfile {
  if (!cur || cur.category === "unavailable") return "unavailable";
  if (isRainyReading(cur)) return "rainy";
  if (isMistSupportedByWeather(cur)) return "foggy";

  const cloud = typeof cur.cloudCoverPct === "number" && Number.isFinite(cur.cloudCoverPct)
    ? cur.cloudCoverPct
    : null;

  if (cur.category === "cloudy" || (cloud !== null && cloud >= 78)) {
    return "overcast";
  }
  if (cur.category === "partly_cloudy" || (cloud !== null && cloud >= 28)) {
    return "partly_cloudy";
  }
  return "clear";
}

function intensityGain(intensity: SunriseAnimationIntensity): number {
  if (intensity === "low") return 0.62;
  if (intensity === "high") return 1.24;
  return 1.0;
}

/**
 * Computes accurate per-municipality sunrise and sunset times across all 6 municipalities
 * of Marinduque (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz) in Asia/Manila (UTC+8).
 * Prefers live Open-Meteo daily sunrise/sunset when matching today's PHT date and within ±35m of NOAA;
 * falls back automatically to the exact NOAA astronomical solar calculation for each town's WGS84 coord.
 */
export function computeSixMunicipalitySunrises(params: {
  nowMs: number;
  municipalityWeather: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  useLiveProvider?: boolean;
}): MunicipalitySunriseInfo[] {
  const { nowMs, municipalityWeather, useLiveProvider = true } = params;

  return MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
    const bundle = municipalityWeather[def.name] ?? null;
    const daily0 = bundle?.daily?.[0] ?? null;
    const cur = bundle?.current ?? null;

    const townSolar = evaluateSolarState(nowMs, {
      lat: def.lat,
      lng: def.lng,
      openMeteoSunriseIso: daily0?.sunriseIso ?? null,
      openMeteoSunsetIso: daily0?.sunsetIso ?? null,
      useLiveProvider
    });

    return {
      municipality: def.name,
      lat: def.lat,
      lng: def.lng,
      manilaDateIso: townSolar.manilaDateIso,
      sunriseMs: townSolar.sunriseMs,
      sunsetMs: townSolar.sunsetMs,
      sunriseLabelPht: townSolar.sunriseLabelPht,
      sunsetLabelPht: townSolar.sunsetLabelPht,
      solarAltitudeDeg: townSolar.solarAltitudeDeg,
      source: townSolar.source,
      hasLocalizedRain: isRainyReading(cur),
      hasVerifiedMist: isMistSupportedByWeather(cur),
      cloudCoverPct: cur?.cloudCoverPct ?? null,
      visibilityMeters: cur?.visibilityMeters ?? null,
      temperatureC: cur?.temperatureC ?? null
    };
  });
}

/**
 * Evaluates the full Automatic Sunrise & Morning Atmosphere state.
 *
 * Strategy for island-wide coherence vs municipality accuracy:
 * - Uses the selected municipality's exact sunrise/weather context for accurate local labels and
 *   weather profile, while coordinating the map-wide transition against Marinduque's verified
 *   central solar curve (Boac ~13.45°N, 121.84°E; easternmost Torrijos differs by only ~58 seconds)
 *   so adjacent towns never show jarring seam mismatches or competing animations.
 * - Localized rainfall flags are preserved strictly per municipality.
 * - Manual Day / Night mode overrides are strictly respected: automatic sunrise ONLY drives map
 *   styling when `prefs.mode === "auto"` and `prefs.autoSunriseEnabled === true`.
 */
export function evaluateMorningAtmosphere(params: {
  nowMs: number;
  prefs: NightVisionPrefs;
  solarState: SolarState;
  activeMunicipality?: MunicipalityName;
  activeWeather?: CurrentWeatherReading | null;
  municipalitySunrises?: MunicipalitySunriseInfo[];
  reducedMotion?: boolean;
  customTiming?: Partial<SunriseTransitionConfig>;
}): MorningAtmosphereState {
  const {
    nowMs,
    prefs,
    solarState,
    activeMunicipality = "Boac",
    activeWeather = null,
    municipalitySunrises = [],
    reducedMotion = false,
    customTiming
  } = params;

  const cfg = resolveSunriseConfig(prefs.sunriseTimingPreset, customTiming);
  const preMs = cfg.preSunriseMinutes * 60_000;
  const coreMs = cfg.sunriseCoreMinutes * 60_000;
  const earlyMs = cfg.earlyMorningMinutes * 60_000;

  const townInfo =
    municipalitySunrises.find((m) => m.municipality === activeMunicipality) ?? null;
  const islandSolar = solarState;
  const islandSunriseMs = islandSolar.sunriseMs;

  const activeSunriseMs = townInfo
    ? townInfo.sunriseMs
    : computeNoaaSolarTimes(nowMs, MARINDUQUE_SOLAR_LAT, MARINDUQUE_SOLAR_LNG).sunriseMs;
  const activeSunriseLabelPht = townInfo ? townInfo.sunriseLabelPht : formatPhtClock(activeSunriseMs);
  const sunriseSource = townInfo ? townInfo.source : islandSolar.source;

  const preSunriseStartMs = islandSunriseMs - preMs;
  const sunriseCoreEndMs = islandSunriseMs + coreMs;
  const earlyMorningEndMs = sunriseCoreEndMs + earlyMs;

  const weatherProfile = classifyMorningWeatherProfile(activeWeather);
  const mistSupportedByWeather = isMistSupportedByWeather(activeWeather);
  const rainyMunicipalities = municipalitySunrises
    .filter((m) => m.hasLocalizedRain)
    .map((m) => m.municipality);

  // Determine the true astronomical diurnal stage (regardless of manual override)
  let stage: MorningStage;
  let stageProgress = 0;
  let morningProgress = 0;
  const totalMorningSpanMs = preMs + coreMs + earlyMs;

  if (islandSolar.phase === "sunset_transition") {
    stage = "sunset";
    stageProgress = islandSolar.nightFactor;
    morningProgress = 0;
  } else if (nowMs < preSunriseStartMs) {
    stage = "night";
    stageProgress = 0;
    morningProgress = 0;
  } else if (nowMs < islandSunriseMs) {
    stage = "pre_sunrise";
    stageProgress = smoothstep(preSunriseStartMs, islandSunriseMs, nowMs);
    morningProgress = clamp01((nowMs - preSunriseStartMs) / totalMorningSpanMs);
  } else if (nowMs < sunriseCoreEndMs) {
    stage = "sunrise";
    stageProgress = smoothstep(islandSunriseMs, sunriseCoreEndMs, nowMs);
    morningProgress = clamp01((nowMs - preSunriseStartMs) / totalMorningSpanMs);
  } else if (nowMs < earlyMorningEndMs) {
    stage = "early_morning";
    stageProgress = smoothstep(sunriseCoreEndMs, earlyMorningEndMs, nowMs);
    morningProgress = clamp01((nowMs - preSunriseStartMs) / totalMorningSpanMs);
  } else if (islandSolar.phase === "day") {
    stage = "daylight";
    stageProgress = 1;
    morningProgress = 1;
  } else {
    stage = "night";
    stageProgress = 0;
    morningProgress = 0;
  }

  // Respect manual map modes & automatic sunrise master toggle
  const inMorningWindow =
    stage === "pre_sunrise" || stage === "sunrise" || stage === "early_morning";
  const autoControlsMap = prefs.mode === "auto" && prefs.autoSunriseEnabled;
  const isActive = autoControlsMap && inMorningWindow;

  // Coordinated map-wide night factor:
  // - Manual Day -> 0, Manual Night -> 1
  // - Auto with autoSunriseEnabled OFF -> preserve exact NightVision solarState.nightFactor
  // - Auto with autoSunriseEnabled ON -> gentle 2-part easing from night (1.0) -> pre-sunrise (0.72) -> sunrise (0.0)
  let coordinatedNightFactor: number;
  let streetlightFadeFactor: number;

  if (prefs.mode === "day") {
    coordinatedNightFactor = 0;
    streetlightFadeFactor = 0;
  } else if (prefs.mode === "night") {
    coordinatedNightFactor = 1;
    streetlightFadeFactor = 1;
  } else if (!prefs.autoSunriseEnabled) {
    coordinatedNightFactor = islandSolar.nightFactor;
    streetlightFadeFactor = islandSolar.nightFactor;
  } else if (stage === "pre_sunrise") {
    // Soften night gradually from 1.0 down to 0.68 before sunrise moment
    coordinatedNightFactor = 1 - stageProgress * 0.32;
    // Streetlights remain largely visible during early dawn, easing 1.0 -> 0.82
    streetlightFadeFactor = 1 - stageProgress * 0.18;
  } else if (stage === "sunrise") {
    // Smoothly brighten from 0.68 down to 0.0 over the sunrise core period
    coordinatedNightFactor = 0.68 * (1 - stageProgress);
    // Gradually dim streetlights slightly faster than sky brightness so lamps turn off naturally as sun rises
    streetlightFadeFactor = 0.82 * Math.pow(1 - stageProgress, 1.35);
  } else if (stage === "early_morning" || stage === "daylight") {
    coordinatedNightFactor = 0;
    streetlightFadeFactor = 0;
  } else {
    coordinatedNightFactor = islandSolar.nightFactor;
    streetlightFadeFactor = islandSolar.nightFactor;
  }

  // Weather modulation multipliers (capped to preserve label contrast & meteorological honesty)
  const weatherMods: Record<
    MorningWeatherProfile,
    { warm: number; light: number; sun: number; cloudTint: number }
  > = {
    clear: { warm: 1.0, light: 1.0, sun: 1.0, cloudTint: 0.0 },
    partly_cloudy: { warm: 0.82, light: 0.88, sun: 0.68, cloudTint: 0.85 },
    overcast: { warm: 0.24, light: 0.42, sun: 0.0, cloudTint: 0.32 },
    rainy: { warm: 0.22, light: 0.38, sun: 0.0, cloudTint: 0.25 },
    foggy: { warm: 0.48, light: 0.58, sun: 0.28, cloudTint: 0.45 },
    // When weather data is unavailable, stay restrained and never overclaim bright sun
    unavailable: { warm: 0.58, light: 0.65, sun: 0.45, cloudTint: 0.0 }
  };
  const wm = weatherMods[weatherProfile];
  const gain = intensityGain(prefs.sunriseIntensity) * (reducedMotion ? 0.82 : 1.0);

  let rawWarm = 0;
  let rawLight = 0;
  let rawSunElev = 0;
  let rawSunAlpha = 0;
  let rawMistEnvelope = 0;

  if (isActive && prefs.morningAtmosphereEnabled) {
    if (stage === "pre_sunrise") {
      // Subtle early-dawn indigo-to-peach lift near eastern horizon
      rawWarm = stageProgress * 0.46;
      rawLight = stageProgress * 0.18;
      rawSunElev = stageProgress * 0.16;
      rawSunAlpha = stageProgress * 0.28;
      rawMistEnvelope = 0.45 + stageProgress * 0.45;
    } else if (stage === "sunrise") {
      // Peak warm sunrise illumination, smoothly easing toward golden morning
      const arc = Math.sin(stageProgress * Math.PI); // peaks mid-sunrise
      rawWarm = 0.46 + arc * 0.44 + stageProgress * 0.18;
      rawLight = 0.18 + stageProgress * 0.72;
      rawSunElev = 0.16 + stageProgress * 0.58;
      rawSunAlpha = 0.28 + (0.62 - stageProgress * 0.12) * (0.65 + arc * 0.35);
      rawMistEnvelope = 0.92;
    } else if (stage === "early_morning") {
      // Soft golden morning light tapering smoothly into normal daylight
      const fadeOut = 1 - stageProgress;
      rawWarm = 0.64 * Math.pow(fadeOut, 1.15);
      rawLight = 0.9 * Math.pow(fadeOut, 1.05);
      rawSunElev = 0.74 + stageProgress * 0.26;
      rawSunAlpha = 0.5 * Math.pow(fadeOut, 1.25);
      rawMistEnvelope = 0.85 * Math.pow(fadeOut, 0.9);
    }
  }

  const warmGlowStrength = round3(
    Math.min(1, rawWarm * wm.warm * gain * (prefs.morningAtmosphereEnabled ? 1 : 0))
  );
  const softLightStrength = round3(
    Math.min(1, rawLight * wm.light * gain * (prefs.softMorningLightEnabled ? 1 : 0))
  );
  const sunElevationProgress = round3(rawSunElev);
  const sunGlowAlpha = round3(
    Math.min(
      0.85,
      rawSunAlpha *
        wm.sun *
        gain *
        (prefs.sunriseAnimationEnabled && prefs.animationsEnabled ? 1 : 0)
    )
  );
  const hasClouds =
    activeWeather != null &&
    ((typeof activeWeather.cloudCoverPct === "number" && activeWeather.cloudCoverPct >= 15) ||
      activeWeather.category === "partly_cloudy" ||
      activeWeather.category === "cloudy");
  const cloudIlluminationStrength = round3(
    isActive && prefs.morningAtmosphereEnabled && hasClouds
      ? rawWarm * wm.cloudTint * gain
      : 0
  );

  // Strict weather gate for morning mist: NEVER show mist solely because it is morning!
  let mistStrength = 0;
  if (isActive && prefs.morningAtmosphereEnabled && prefs.morningMistEnabled && mistSupportedByWeather) {
    const vis = activeWeather?.visibilityMeters;
    const visSeverity =
      typeof vis === "number" && Number.isFinite(vis) && vis > 0
        ? clamp01(1 - vis / (VERIFIED_MIST_VISIBILITY_M + 1000))
        : activeWeather?.category === "fog"
          ? 0.65
          : 0;
    mistStrength = round3(Math.min(0.62, rawMistEnvelope * (0.28 + visSeverity * 0.45) * gain));
  }

  const { en: statusSummaryEn, fil: statusSummaryFil } = buildStatusSummary({
    mode: prefs.mode,
    autoSunriseEnabled: prefs.autoSunriseEnabled,
    stage,
    weatherProfile,
    activeMunicipality,
    activeSunriseLabelPht,
    mistSupportedByWeather,
    rainyMunicipalities
  });

  return {
    isActive,
    stage,
    stageProgress: round3(stageProgress),
    morningProgress: round3(morningProgress),
    coordinatedNightFactor: round3(coordinatedNightFactor),
    streetlightFadeFactor: round3(streetlightFadeFactor),
    warmGlowStrength,
    softLightStrength,
    sunElevationProgress,
    sunGlowAlpha,
    cloudIlluminationStrength,
    mistStrength,
    mistSupportedByWeather,
    weatherProfile,
    rainyMunicipalities,
    activeMunicipality,
    activeSunriseMs,
    activeSunriseLabelPht,
    islandSunriseMs,
    islandSunriseLabelPht: islandSolar.sunriseLabelPht,
    preSunriseStartMs,
    sunriseCoreEndMs,
    earlyMorningEndMs,
    sunriseSource,
    weatherObservationMs: activeWeather?.observationTimeMs ?? null,
    statusSummaryEn,
    statusSummaryFil
  };
}

function buildStatusSummary(args: {
  mode: NightVisionPrefs["mode"];
  autoSunriseEnabled: boolean;
  stage: MorningStage;
  weatherProfile: MorningWeatherProfile;
  activeMunicipality: MunicipalityName;
  activeSunriseLabelPht: string;
  mistSupportedByWeather: boolean;
  rainyMunicipalities: MunicipalityName[];
}): { en: string; fil: string } {
  const {
    mode,
    autoSunriseEnabled,
    stage,
    weatherProfile,
    activeMunicipality,
    activeSunriseLabelPht,
    mistSupportedByWeather,
    rainyMunicipalities
  } = args;

  if (mode === "night") {
    return {
      en: `Manual Night Mode active · Auto sunrise paused (${activeMunicipality} sunrise ${activeSunriseLabelPht} PHT).`,
      fil: `Manual Night Mode aktibo · Naka-pause ang auto sunrise (${activeMunicipality}: ${activeSunriseLabelPht} PHT).`
    };
  }
  if (mode === "day") {
    return {
      en: `Manual Day Mode active · Auto sunrise paused (${activeMunicipality} sunrise ${activeSunriseLabelPht} PHT).`,
      fil: `Manual Day Mode aktibo · Naka-pause ang auto sunrise (${activeMunicipality}: ${activeSunriseLabelPht} PHT).`
    };
  }
  if (!autoSunriseEnabled) {
    return {
      en: `Automatic Sunrise disabled · Next sunrise in ${activeMunicipality}: ${activeSunriseLabelPht} PHT.`,
      fil: `Naka-off ang Automatic Sunrise · Pagsikat ng araw sa ${activeMunicipality}: ${activeSunriseLabelPht} PHT.`
    };
  }

  const rainNoteEn =
    rainyMunicipalities.length > 0
      ? ` Localized rain in ${rainyMunicipalities.join(", ")}.`
      : "";
  const rainNoteFil =
    rainyMunicipalities.length > 0
      ? ` Lokal na ulan sa ${rainyMunicipalities.join(", ")}.`
      : "";

  const wxEn = describeMorningWeatherProfile(weatherProfile, false);
  const wxFil = describeMorningWeatherProfile(weatherProfile, true);

  switch (stage) {
    case "pre_sunrise":
      return {
        en: `Pre-sunrise early dawn (${activeMunicipality} sunrise ${activeSunriseLabelPht} PHT) · ${wxEn}.${mistSupportedByWeather ? " Verified mist active." : ""}${rainNoteEn}`,
        fil: `Madaling-araw bago sumikat ang araw (${activeMunicipality}: ${activeSunriseLabelPht} PHT) · ${wxFil}.${mistSupportedByWeather ? " May napatunayang hamog." : ""}${rainNoteFil}`
      };
    case "sunrise":
      return {
        en: `Sunrise transition active · ${wxEn} · Streetlights dimming naturally.${mistSupportedByWeather ? " Verified mist active." : ""}${rainNoteEn}`,
        fil: `Kasalukuyang sumisikat ang araw · ${wxFil} · Dahan-dahang humihina ang ilaw sa kalsada.${mistSupportedByWeather ? " May napatunayang hamog." : ""}${rainNoteFil}`
      };
    case "early_morning":
      return {
        en: `Early morning atmosphere · ${wxEn} · Easing into full daylight.${rainNoteEn}`,
        fil: `Maagang umaga · ${wxFil} · Papunta sa normal na liwanag ng araw.${rainNoteFil}`
      };
    case "daylight":
      return {
        en: `Full daylight active · ${activeMunicipality} sunrise was ${activeSunriseLabelPht} PHT.`,
        fil: `Buong liwanag ng araw · Sumikat ang araw sa ${activeMunicipality} ng ${activeSunriseLabelPht} PHT.`
      };
    case "sunset":
      return {
        en: `Sunset transition active · Next ${activeMunicipality} sunrise: ${activeSunriseLabelPht} PHT.`,
        fil: `Takipsilim · Susunod na pagsikat sa ${activeMunicipality}: ${activeSunriseLabelPht} PHT.`
      };
    case "night":
    default:
      return {
        en: `Night Vision active · Auto sunrise ready for ${activeMunicipality} at ${activeSunriseLabelPht} PHT.`,
        fil: `Night Vision aktibo · Handa ang auto sunrise sa ${activeMunicipality} (${activeSunriseLabelPht} PHT).`
      };
  }
}

export function describeMorningStage(stage: MorningStage, fil: boolean): string {
  switch (stage) {
    case "pre_sunrise":
      return fil ? "Madaling-araw (Pre-Sunrise)" : "Pre-Sunrise Dawn";
    case "sunrise":
      return fil ? "Pagsikat ng Araw (Sunrise)" : "Sunrise Transition";
    case "early_morning":
      return fil ? "Maagang Umaga (Early Morning)" : "Early Morning";
    case "daylight":
      return fil ? "Buong Araw (Full Daylight)" : "Full Daylight";
    case "sunset":
      return fil ? "Takipsilim (Sunset)" : "Sunset Transition";
    case "night":
    default:
      return fil ? "Gabi (Night Vision)" : "Nighttime";
  }
}

export function describeMorningWeatherProfile(
  profile: MorningWeatherProfile,
  fil: boolean
): string {
  switch (profile) {
    case "clear":
      return fil ? "Maaliwalas na umaga" : "Clear morning";
    case "partly_cloudy":
      return fil ? "Bahagyang maulap" : "Partly cloudy";
    case "overcast":
      return fil ? "Maulap (muted light)" : "Overcast (muted light)";
    case "rainy":
      return fil ? "Maulan na umaga" : "Rainy morning";
    case "foggy":
      return fil ? "Mahamog (verified visibility)" : "Foggy / misty (verified)";
    case "unavailable":
    default:
      return fil ? "Walang live weather (banayad)" : "Weather unavailable (subtle)";
  }
}
