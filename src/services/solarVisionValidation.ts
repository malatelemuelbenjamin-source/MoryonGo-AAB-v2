import type {
  SolarConditionState,
  SolarCurrentReading,
  SolarDailySunInfo,
  SolarDataKind,
  SolarHourlyPoint,
  SolarIntensityTier,
  SolarMunicipalityBundle,
  SolarResolvedSample
} from "../types/solarVision";
import type { LocationWeatherBundle, MunicipalityName } from "../types/weather";
import { computeSolarPosition } from "./solarPositionEngine";
import { getManilaDateParts } from "./nightVisionEngine";
import {
  decodeWmoWeatherCode,
  finiteInRange,
  findNearestMunicipalityDef,
  parseIsoTimeMs
} from "./weatherValidation";

/** Upper physically possible terrestrial solar irradiance at sea level (~1361 W/m² solar constant + margin). */
const MAX_SOLAR_IRRADIANCE_WM2 = 1450;

/**
 * Classifies Global Horizontal Irradiance (`shortwave_radiation`, W/m²) into scientifically
 * meaningful tiers distinct from cloud cover or direct radiation.
 * Night returns `"night"` only when nighttime state is confirmed or GHI is 0 during dark hours.
 */
export function classifySolarIntensityTier(
  ghiWm2: number | null | undefined,
  isNightContext: boolean
): SolarIntensityTier {
  if (ghiWm2 === null || ghiWm2 === undefined || !Number.isFinite(ghiWm2)) {
    return isNightContext ? "night" : "unavailable";
  }
  if (ghiWm2 < 0) return "unavailable";
  if (isNightContext && ghiWm2 <= 2) return "night";
  if (ghiWm2 < 1) return isNightContext ? "night" : "very_low";
  if (ghiWm2 < 200) return "very_low";
  if (ghiWm2 < 400) return "low";
  if (ghiWm2 < 600) return "moderate";
  if (ghiWm2 < 800) return "high";
  return "very_high";
}

export interface SolarOverlayRgba {
  tier: SolarIntensityTier;
  r: number;
  g: number;
  b: number;
  alpha: number;
  cssRgba: string;
}

/**
 * Maps actual GHI (`shortwave_radiation` in W/m²) and solar elevation to the transparent
 * yellow -> golden-yellow -> orange -> deep-orange palette.
 * Returns alpha = 0 for NIGHT and DATA UNAVAILABLE so daytime colors never appear at night
 * or on missing data.
 */
export function getSolarIntensityOverlayColor(params: {
  ghiWm2: number | null;
  solarElevationDeg: number;
  condition: SolarConditionState;
  opacity: number;
  autoHideAtNight?: boolean;
}): SolarOverlayRgba {
  const { ghiWm2, solarElevationDeg, condition, opacity, autoHideAtNight = true } = params;
  const clampedOpacity = Math.max(0.1, Math.min(0.9, Number.isFinite(opacity) ? opacity : 0.58));

  if (condition === "unavailable" || ghiWm2 === null || !Number.isFinite(ghiWm2)) {
    return { tier: "unavailable", r: 0, g: 0, b: 0, alpha: 0, cssRgba: "rgba(0,0,0,0)" };
  }

  if (
    condition === "night" ||
    (autoHideAtNight && solarElevationDeg <= -0.5 && ghiWm2 <= 2) ||
    ghiWm2 <= 0.5
  ) {
    return { tier: "night", r: 0, g: 0, b: 0, alpha: 0, cssRgba: "rgba(0,0,0,0)" };
  }

  const tier = classifySolarIntensityTier(ghiWm2, false);

  // Smooth RGB & base alpha curve anchored at scientific W/m² ranges
  let r = 254;
  let g = 240;
  let b = 138;
  let baseAlpha = 0.24;

  if (ghiWm2 < 200) {
    // Very low: Pale yellow (#FEF08A -> #FDE047)
    const t = Math.max(0, Math.min(1, ghiWm2 / 200));
    r = Math.round(254 - t * 1);
    g = Math.round(245 - t * 16);
    b = Math.round(165 - t * 65);
    baseAlpha = 0.16 + t * 0.16;
  } else if (ghiWm2 < 400) {
    // Low: Light yellow (#FDE047 -> #FACC15)
    const t = (ghiWm2 - 200) / 200;
    r = Math.round(253 - t * 3);
    g = Math.round(224 - t * 20);
    b = Math.round(71 - t * 50);
    baseAlpha = 0.32 + t * 0.12;
  } else if (ghiWm2 < 600) {
    // Moderate: Golden yellow (#FACC15 -> #F59E0B)
    const t = (ghiWm2 - 400) / 200;
    r = Math.round(250 - t * 5);
    g = Math.round(204 - t * 46);
    b = Math.round(21 - t * 10);
    baseAlpha = 0.44 + t * 0.1;
  } else if (ghiWm2 < 800) {
    // High: Orange (#F59E0B -> #F97316)
    const t = (ghiWm2 - 600) / 200;
    r = Math.round(245 + t * 4);
    g = Math.round(158 - t * 43);
    b = Math.round(11 + t * 11);
    baseAlpha = 0.54 + t * 0.08;
  } else {
    // Very high: Deep orange (#F97316 -> #EA580C)
    const t = Math.max(0, Math.min(1, (ghiWm2 - 800) / 350));
    r = Math.round(249 - t * 15);
    g = Math.round(115 - t * 27);
    b = Math.round(22 - t * 10);
    baseAlpha = 0.62 + t * 0.12;
  }

  // Gradual sunset/low-elevation attenuation when sun is near horizon [0..10°]
  let elevationAttenuation = 1.0;
  if (solarElevationDeg < 10) {
    elevationAttenuation = Math.max(0.28, Math.min(1, (solarElevationDeg + 1) / 11));
  }

  // Subtle rainy tint dampening without wiping real GHI if measurable
  if (condition === "rainy") {
    baseAlpha *= 0.78;
  }

  const finalAlpha = Math.max(0.06, Math.min(0.78, baseAlpha * clampedOpacity * 1.45 * elevationAttenuation));
  return {
    tier,
    r,
    g,
    b,
    alpha: Math.round(finalAlpha * 1000) / 1000,
    cssRgba: `rgba(${r}, ${g}, ${b}, ${finalAlpha.toFixed(3)})`
  };
}

/**
 * Classifies automatic sunlight condition from real solar irradiance (W/m²),
 * solar position, and coordinated WeatherContext conditions without ever confusing
 * cloud cover % with solar radiation or inventing cloud shadows.
 */
export function classifySolarConditionState(params: {
  ghiWm2: number | null;
  solarElevationDeg: number;
  isDayModel: boolean;
  isSunsetWindow: boolean;
  weatherCode: number | null;
  cloudCoverPct: number | null;
  precipitationMm: number | null;
}): SolarConditionState {
  const {
    ghiWm2,
    solarElevationDeg,
    isDayModel,
    isSunsetWindow,
    weatherCode,
    cloudCoverPct,
    precipitationMm
  } = params;

  if (ghiWm2 === null || !Number.isFinite(ghiWm2)) {
    return "unavailable";
  }

  // Nighttime check: astronomical elevation below horizon AND model agrees near zero solar flux
  if ((!isDayModel && solarElevationDeg <= 0.2 && ghiWm2 <= 2) || (solarElevationDeg < -1 && ghiWm2 <= 2)) {
    return "night";
  }

  // Rainy check using WMO weather codes + observed/modeled precipitation from WeatherContext / Open-Meteo
  const wmo = weatherCode !== null ? decodeWmoWeatherCode(weatherCode, isDayModel) : null;
  const isRainCategory =
    wmo?.category === "rain" ||
    wmo?.category === "heavy_rain" ||
    wmo?.category === "drizzle" ||
    wmo?.category === "thunderstorm";
  if (isRainCategory || (precipitationMm !== null && precipitationMm >= 0.4)) {
    return "rainy";
  }

  // Sunset transition when solar elevation is low (< 12°) in the afternoon/dusk window
  if (isSunsetWindow && solarElevationDeg >= -1.5 && solarElevationDeg <= 12) {
    return "sunset";
  }

  // Cloudy / Partly Cloudy / Sunny driven primarily by measured/modeled irradiance & corroborated by WMO/cloud cover
  if (wmo?.category === "cloudy" || wmo?.category === "fog" || (cloudCoverPct !== null && cloudCoverPct >= 80 && ghiWm2 < 380)) {
    return "cloudy";
  }
  if (
    wmo?.category === "partly_cloudy" ||
    (cloudCoverPct !== null && cloudCoverPct >= 30 && cloudCoverPct < 80 && ghiWm2 < 700) ||
    (solarElevationDeg > 20 && ghiWm2 < 450)
  ) {
    return "partly_cloudy";
  }
  if (ghiWm2 >= 180 || (solarElevationDeg > 0 && wmo?.category === "sunny")) {
    return "sunny";
  }
  return "partly_cloudy";
}

export function describeSolarCondition(
  condition: SolarConditionState,
  fil = false
): { label: string; icon: string; badgeColor: string } {
  switch (condition) {
    case "sunny":
      return { label: fil ? "Maaraw" : "Sunny", icon: "☀️", badgeColor: "#EA580C" };
    case "partly_cloudy":
      return { label: fil ? "Bahagyang Maulap" : "Partly Cloudy", icon: "⛅", badgeColor: "#D97706" };
    case "cloudy":
      return { label: fil ? "Maulap" : "Cloudy", icon: "☁️", badgeColor: "#64748B" };
    case "rainy":
      return { label: fil ? "Maulan" : "Rainy", icon: "🌧️", badgeColor: "#0284C7" };
    case "sunset":
      return { label: fil ? "Takipsilim" : "Sunset", icon: "🌇", badgeColor: "#C2410C" };
    case "night":
      return { label: fil ? "Gabi" : "Night", icon: "🌙", badgeColor: "#475569" };
    default:
      return { label: fil ? "Walang Data" : "Data Unavailable", icon: "⚠️", badgeColor: "#DC2626" };
  }
}

export function describeSolarDataKind(
  kind: SolarDataKind | "unavailable",
  fil = false
): string {
  if (kind === "modeled_current_estimate") {
    return fil ? "Kasalukuyang Modelong Taya" : "Modeled Current Estimate";
  }
  if (kind === "forecast") {
    return fil ? "Oras-oras na Taya (Forecast)" : "Hourly Forecast";
  }
  if (kind === "historical_model") {
    return fil ? "Nakaraang Oras ng Modelo" : "Past Model Hour";
  }
  return fil ? "Walang Data" : "Unavailable";
}

/**
 * Parses a single Open-Meteo Forecast API JSON element into a validated SolarMunicipalityBundle.
 * Never invents missing values; records exact NWP grid coordinates returned by Open-Meteo.
 */
export function parseOpenMeteoSolarResponse(
  raw: unknown,
  meta: {
    id: string;
    municipality: MunicipalityName | "Custom Point";
    label: string;
    requestedLat: number;
    requestedLng: number;
    endpoint: string;
    fetchedAtMs: number;
  }
): SolarMunicipalityBundle {
  const emptyError = (msg: string): SolarMunicipalityBundle => ({
    id: meta.id,
    municipality: meta.municipality,
    label: meta.label,
    requestedLat: meta.requestedLat,
    requestedLng: meta.requestedLng,
    gridLat: meta.requestedLat,
    gridLng: meta.requestedLng,
    fetchedAtMs: meta.fetchedAtMs,
    source: "Open-Meteo Solar Radiation API (IFS/ICON NWP Model)",
    providerEndpoint: meta.endpoint,
    spatialResolutionNote:
      "~9–11 km regional NWP model grid (modeled horizontal/tilted irradiance, not a local street pyranometer).",
    modelTimezone: "Asia/Manila",
    current: null,
    hourly: [],
    daily: [],
    todaySunriseIso: null,
    todaySunsetIso: null,
    todayDaylightDurationSec: null,
    isFromCache: false,
    error: msg
  });

  if (!raw || typeof raw !== "object") {
    return emptyError("Malformed Open-Meteo Solar payload");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.error === true) {
    return emptyError(
      typeof obj.reason === "string" ? obj.reason : "Open-Meteo Solar returned API error"
    );
  }

  const gridLat = finiteInRange(obj.latitude, -90, 90, 6) ?? meta.requestedLat;
  const gridLng = finiteInRange(obj.longitude, -180, 180, 6) ?? meta.requestedLng;
  const modelTimezone = typeof obj.timezone === "string" ? obj.timezone : "Asia/Manila";

  const curRaw =
    obj.current && typeof obj.current === "object"
      ? (obj.current as Record<string, unknown>)
      : null;

  let current: SolarCurrentReading | null = null;
  if (curRaw) {
    const obsIso = typeof curRaw.time === "string" ? curRaw.time : null;
    const obsMs = parseIsoTimeMs(obsIso, true);
    const ghi = finiteInRange(curRaw.shortwave_radiation, 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
    const direct = finiteInRange(curRaw.direct_radiation, 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
    const diffuse = finiteInRange(curRaw.diffuse_radiation, 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
    const dni = finiteInRange(curRaw.direct_normal_irradiance, 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
    const gti = finiteInRange(curRaw.global_tilted_irradiance, 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
    const terrestrial = finiteInRange(curRaw.terrestrial_radiation, 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
    const cloudCover = finiteInRange(curRaw.cloud_cover, 0, 100, 0);
    const weatherCode = finiteInRange(curRaw.weather_code, 0, 99, 0);
    const isDay =
      typeof curRaw.is_day === "number"
        ? curRaw.is_day === 1
        : ghi !== null && ghi > 2;

    if (ghi !== null || direct !== null || diffuse !== null) {
      current = {
        observationTimeIso: obsIso,
        observationTimeMs: obsMs,
        dataKind: "modeled_current_estimate",
        ghiWm2: ghi,
        directWm2: direct,
        diffuseWm2: diffuse,
        dniWm2: dni,
        gtiWm2: gti,
        terrestrialWm2: terrestrial,
        cloudCoverPct: cloudCover,
        weatherCode,
        isDay
      };
    }
  }

  const refHourMs = current?.observationTimeMs ?? meta.fetchedAtMs;

  const hourlyRaw =
    obj.hourly && typeof obj.hourly === "object"
      ? (obj.hourly as Record<string, unknown>)
      : null;
  const hourly: SolarHourlyPoint[] = [];
  if (hourlyRaw && Array.isArray(hourlyRaw.time)) {
    const times = hourlyRaw.time;
    const ghiArr = Array.isArray(hourlyRaw.shortwave_radiation) ? hourlyRaw.shortwave_radiation : [];
    const dirArr = Array.isArray(hourlyRaw.direct_radiation) ? hourlyRaw.direct_radiation : [];
    const difArr = Array.isArray(hourlyRaw.diffuse_radiation) ? hourlyRaw.diffuse_radiation : [];
    const dniArr = Array.isArray(hourlyRaw.direct_normal_irradiance) ? hourlyRaw.direct_normal_irradiance : [];
    const gtiArr = Array.isArray(hourlyRaw.global_tilted_irradiance) ? hourlyRaw.global_tilted_irradiance : [];
    const terArr = Array.isArray(hourlyRaw.terrestrial_radiation) ? hourlyRaw.terrestrial_radiation : [];
    const ccArr = Array.isArray(hourlyRaw.cloud_cover) ? hourlyRaw.cloud_cover : [];
    const wcArr = Array.isArray(hourlyRaw.weather_code) ? hourlyRaw.weather_code : [];
    const dayArr = Array.isArray(hourlyRaw.is_day) ? hourlyRaw.is_day : [];

    for (let i = 0; i < times.length; i++) {
      const tIso = typeof times[i] === "string" ? (times[i] as string) : null;
      const tMs = parseIsoTimeMs(tIso, true);
      if (!tIso || tMs === null) continue;
      const ghi = finiteInRange(ghiArr[i], 0, MAX_SOLAR_IRRADIANCE_WM2, 1);
      const dataKind: SolarDataKind =
        tMs < refHourMs - 30 * 60_000
          ? "historical_model"
          : tMs <= refHourMs + 30 * 60_000
            ? "modeled_current_estimate"
            : "forecast";

      hourly.push({
        timeIso: tIso,
        timeMs: tMs,
        dataKind,
        ghiWm2: ghi,
        directWm2: finiteInRange(dirArr[i], 0, MAX_SOLAR_IRRADIANCE_WM2, 1),
        diffuseWm2: finiteInRange(difArr[i], 0, MAX_SOLAR_IRRADIANCE_WM2, 1),
        dniWm2: finiteInRange(dniArr[i], 0, MAX_SOLAR_IRRADIANCE_WM2, 1),
        gtiWm2: finiteInRange(gtiArr[i], 0, MAX_SOLAR_IRRADIANCE_WM2, 1),
        terrestrialWm2: finiteInRange(terArr[i], 0, MAX_SOLAR_IRRADIANCE_WM2, 1),
        cloudCoverPct: finiteInRange(ccArr[i], 0, 100, 0),
        weatherCode: finiteInRange(wcArr[i], 0, 99, 0),
        isDay: typeof dayArr[i] === "number" ? dayArr[i] === 1 : (ghi ?? 0) > 2
      });
    }
  }

  const dailyRaw =
    obj.daily && typeof obj.daily === "object"
      ? (obj.daily as Record<string, unknown>)
      : null;
  const daily: SolarDailySunInfo[] = [];
  const todayDateIso = getManilaDateParts(meta.fetchedAtMs).dateIso;
  let todaySunriseIso: string | null = null;
  let todaySunsetIso: string | null = null;
  let todayDaylightDurationSec: number | null = null;

  if (dailyRaw && Array.isArray(dailyRaw.time)) {
    const dTimes = dailyRaw.time;
    const srArr = Array.isArray(dailyRaw.sunrise) ? dailyRaw.sunrise : [];
    const ssArr = Array.isArray(dailyRaw.sunset) ? dailyRaw.sunset : [];
    const dlArr = Array.isArray(dailyRaw.daylight_duration) ? dailyRaw.daylight_duration : [];
    for (let i = 0; i < dTimes.length; i++) {
      const dateIso = typeof dTimes[i] === "string" ? (dTimes[i] as string) : null;
      if (!dateIso) continue;
      const sunriseIso = typeof srArr[i] === "string" ? (srArr[i] as string) : null;
      const sunsetIso = typeof ssArr[i] === "string" ? (ssArr[i] as string) : null;
      const daylightDurationSec = finiteInRange(dlArr[i], 0, 86400, 0);
      daily.push({ dateIso, sunriseIso, sunsetIso, daylightDurationSec });
      if (dateIso === todayDateIso) {
        todaySunriseIso = sunriseIso;
        todaySunsetIso = sunsetIso;
        todayDaylightDurationSec = daylightDurationSec;
      }
    }
  }

  if (!current && hourly.length === 0) {
    return emptyError("No irradiance measurements returned by Open-Meteo");
  }

  return {
    id: meta.id,
    municipality: meta.municipality,
    label: meta.label,
    requestedLat: meta.requestedLat,
    requestedLng: meta.requestedLng,
    gridLat,
    gridLng,
    fetchedAtMs: meta.fetchedAtMs,
    source: "Open-Meteo Solar Radiation API (IFS/ICON NWP Model)",
    providerEndpoint: meta.endpoint,
    spatialResolutionNote:
      `NWP grid (${gridLat.toFixed(3)}°, ${gridLng.toFixed(3)}° · ~9–11 km cell). Modeled regional solar irradiance, not a street pyranometer.`,
    modelTimezone,
    current,
    hourly,
    daily,
    todaySunriseIso,
    todaySunsetIso,
    todayDaylightDurationSec,
    isFromCache: false,
    error: null
  };
}

/**
 * Resolves either Live Current solar reading or a Timeline-scrubbed hourly point for one municipality,
 * coordinating weather condition/precipitation from existing WeatherContext without duplicating API calls.
 */
export function resolveSolarSample(params: {
  bundle: SolarMunicipalityBundle | undefined;
  weatherBundle?: LocationWeatherBundle;
  selectedTimeIso: string | null;
  nowMs?: number;
  fallbackCoord?: { municipality: MunicipalityName; lat: number; lng: number };
}): SolarResolvedSample {
  const nowMs = params.nowMs ?? Date.now();
  const b = params.bundle;
  const lat = b?.requestedLat ?? params.fallbackCoord?.lat ?? 13.4483;
  const lng = b?.requestedLng ?? params.fallbackCoord?.lng ?? 121.8418;
  const municipality: MunicipalityName | "Custom Point" =
    b?.municipality ?? params.fallbackCoord?.municipality ?? findNearestMunicipalityDef(lat, lng).name;
  const label = b?.label ?? municipality;

  const findDailyForDate = (targetMs: number) => {
    const dIso = getManilaDateParts(targetMs).dateIso;
    const match = b?.daily.find((d) => d.dateIso === dIso);
    return {
      openMeteoSunriseIso: match?.sunriseIso ?? b?.todaySunriseIso ?? null,
      openMeteoSunsetIso: match?.sunsetIso ?? b?.todaySunsetIso ?? null,
      openMeteoDaylightSec: match?.daylightDurationSec ?? b?.todayDaylightDurationSec ?? null
    };
  };

  if (!b || (b.error && !b.current && b.hourly.length === 0)) {
    const pos = computeSolarPosition(nowMs, lat, lng);
    return {
      municipality,
      label,
      lat,
      lng,
      gridLat: lat,
      gridLng: lng,
      timestampIso: null,
      timestampMs: nowMs,
      dataKind: "unavailable",
      ghiWm2: null,
      directWm2: null,
      diffuseWm2: null,
      dniWm2: null,
      gtiWm2: null,
      terrestrialWm2: null,
      cloudCoverPct: null,
      weatherCode: null,
      precipitationMm: null,
      isDayModel: pos.isDayAstronomical,
      tier: "unavailable",
      condition: "unavailable",
      position: pos,
      isStale: true,
      isAvailable: false
    };
  }

  // Timeline mode when selectedTimeIso is set
  let chosenHourly: SolarHourlyPoint | null = null;
  if (params.selectedTimeIso) {
    chosenHourly = b.hourly.find((h) => h.timeIso === params.selectedTimeIso) ?? null;
    if (!chosenHourly && b.hourly.length > 0) {
      const targetMs = parseIsoTimeMs(params.selectedTimeIso, true);
      if (targetMs !== null) {
        let bestDiff = Infinity;
        for (const h of b.hourly) {
          const diff = Math.abs(h.timeMs - targetMs);
          if (diff < bestDiff) {
            bestDiff = diff;
            chosenHourly = h;
          }
        }
      }
    }
  }

  const isTimeline = Boolean(params.selectedTimeIso && chosenHourly);
  const sampleMs = isTimeline
    ? chosenHourly!.timeMs
    : b.current?.observationTimeMs ?? nowMs;
  const dailySun = findDailyForDate(sampleMs);
  const pos = computeSolarPosition(sampleMs, lat, lng, dailySun);

  const ghiWm2 = isTimeline ? chosenHourly!.ghiWm2 : b.current?.ghiWm2 ?? null;
  const directWm2 = isTimeline ? chosenHourly!.directWm2 : b.current?.directWm2 ?? null;
  const diffuseWm2 = isTimeline ? chosenHourly!.diffuseWm2 : b.current?.diffuseWm2 ?? null;
  const dniWm2 = isTimeline ? chosenHourly!.dniWm2 : b.current?.dniWm2 ?? null;
  const gtiWm2 = isTimeline ? chosenHourly!.gtiWm2 : b.current?.gtiWm2 ?? null;
  const terrestrialWm2 = isTimeline ? chosenHourly!.terrestrialWm2 : b.current?.terrestrialWm2 ?? null;

  // Coordinate cloud cover & weather code / precip with existing WeatherContext when in Current mode
  const wxCurrent = !isTimeline ? params.weatherBundle?.current ?? null : null;
  const wxHourly =
    isTimeline && params.weatherBundle
      ? params.weatherBundle.hourly.find((wh) => wh.timeIso === chosenHourly!.timeIso) ?? null
      : null;

  const cloudCoverPct = isTimeline
    ? chosenHourly!.cloudCoverPct ?? wxHourly?.cloudCoverPct ?? null
    : b.current?.cloudCoverPct ?? wxCurrent?.cloudCoverPct ?? null;

  const weatherCode = isTimeline
    ? chosenHourly!.weatherCode ?? wxHourly?.weatherCode ?? null
    : b.current?.weatherCode ?? wxCurrent?.weatherCode ?? null;

  const precipitationMm = isTimeline
    ? wxHourly?.precipitationMm ?? null
    : wxCurrent?.precipitationMm ?? null;

  const isDayModel = isTimeline
    ? chosenHourly!.isDay
    : b.current?.isDay ?? pos.isDayAstronomical;

  const dataKind: SolarDataKind = isTimeline
    ? chosenHourly!.dataKind
    : b.current?.dataKind ?? "modeled_current_estimate";

  const condition = classifySolarConditionState({
    ghiWm2,
    solarElevationDeg: pos.solarElevationDeg,
    isDayModel,
    isSunsetWindow: pos.isSunsetWindow,
    weatherCode,
    cloudCoverPct,
    precipitationMm
  });

  const tier = classifySolarIntensityTier(ghiWm2, condition === "night");
  const isStale = !isTimeline && nowMs - b.fetchedAtMs > 30 * 60_000;

  return {
    municipality,
    label,
    lat,
    lng,
    gridLat: b.gridLat,
    gridLng: b.gridLng,
    timestampIso: isTimeline
      ? chosenHourly!.timeIso
      : b.current?.observationTimeIso ?? null,
    timestampMs: sampleMs,
    dataKind,
    ghiWm2,
    directWm2,
    diffuseWm2,
    dniWm2,
    gtiWm2,
    terrestrialWm2,
    cloudCoverPct,
    weatherCode,
    precipitationMm,
    isDayModel,
    tier,
    condition,
    position: pos,
    isStale,
    isAvailable: ghiWm2 !== null
  };
}
