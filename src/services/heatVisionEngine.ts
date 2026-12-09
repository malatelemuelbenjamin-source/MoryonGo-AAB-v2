import {
  DEFAULT_HEAT_VISION_THRESHOLDS,
  HEAT_INDEX_THRESHOLDS,
  type HeatVisionDataKind,
  type HeatVisionMeasurementMode,
  type HeatVisionResolvedSample,
  type HeatVisionThresholdLevel,
  type HeatVisionThresholdsConfig
} from "../types/heatVision";
import type {
  DailyForecastPoint,
  HourlyForecastPoint,
  LocationWeatherBundle,
  MunicipalityName
} from "../types/weather";
import { computeHeatIndexC } from "./weatherAnalytics";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  WEATHER_CACHE_POLICY,
  findNearestMunicipalityDef,
  haversineKm,
  validateWeatherCoord
} from "./weatherValidation";

export function isValidTemperatureC(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= -10 && val <= 60;
}

export function getHeatVisionThresholdsForMode(
  mode: HeatVisionMeasurementMode,
  customAirThresholds?: HeatVisionThresholdsConfig
): HeatVisionThresholdsConfig {
  if (mode === "heat_index") {
    return HEAT_INDEX_THRESHOLDS;
  }
  return customAirThresholds ?? DEFAULT_HEAT_VISION_THRESHOLDS;
}

/**
 * Classifies a temperature or heat index value (°C) into one of the five
 * configurable HeatVision tiers. Returns null if the input is unavailable.
 */
export function classifyHeatVisionLevel(
  valueC: number | null | undefined,
  thresholds: HeatVisionThresholdsConfig = DEFAULT_HEAT_VISION_THRESHOLDS
): HeatVisionThresholdLevel | null {
  if (!isValidTemperatureC(valueC)) return null;
  for (const level of thresholds.levels) {
    const geMin = level.minC === null || valueC >= level.minC;
    const ltMax = level.maxExclusiveC === null || valueC < level.maxExclusiveC;
    if (geMin && ltMax) {
      return level;
    }
  }
  return thresholds.levels[thresholds.levels.length - 1];
}

function getLevelAnchorTempC(
  level: HeatVisionThresholdLevel,
  allLevels: readonly HeatVisionThresholdLevel[]
): number {
  if (level.minC === null && level.maxExclusiveC !== null) {
    // Lower edge anchor (e.g., < 28 -> 25.0°C)
    return level.maxExclusiveC - 3.0;
  }
  if (level.minC !== null && level.maxExclusiveC === null) {
    // Upper edge anchor (e.g., >= 35 -> 37.0°C)
    return level.minC + 2.0;
  }
  if (level.minC !== null && level.maxExclusiveC !== null) {
    return (level.minC + level.maxExclusiveC) * 0.5;
  }
  const idx = allLevels.indexOf(level);
  return 26 + idx * 2.5;
}

/**
 * Produces smooth RGB interpolation across the 5 HeatVision threshold levels.
 * Returns null if the temperature value is missing or invalid (never invents colors).
 */
export function interpolateHeatVisionRgb(
  valueC: number | null | undefined,
  thresholds: HeatVisionThresholdsConfig = DEFAULT_HEAT_VISION_THRESHOLDS
): [number, number, number] | null {
  if (!isValidTemperatureC(valueC)) return null;
  const levels = thresholds.levels;
  const anchors = levels.map((lvl) => ({
    tempC: getLevelAnchorTempC(lvl, levels),
    rgb: lvl.rgb
  }));

  if (valueC <= anchors[0].tempC) {
    return [anchors[0].rgb[0], anchors[0].rgb[1], anchors[0].rgb[2]];
  }
  const last = anchors[anchors.length - 1];
  if (valueC >= last.tempC) {
    return [last.rgb[0], last.rgb[1], last.rgb[2]];
  }

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (valueC >= a.tempC && valueC <= b.tempC) {
      const span = Math.max(0.001, b.tempC - a.tempC);
      const t = (valueC - a.tempC) / span;
      return [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t)
      ];
    }
  }
  return [last.rgb[0], last.rgb[1], last.rgb[2]];
}

export function findClosestHourlyPoint(
  hourly: HourlyForecastPoint[],
  targetTimeIso: string | null
): HourlyForecastPoint | null {
  if (!targetTimeIso || !hourly.length) return null;
  const exact = hourly.find((h) => h.timeIso === targetTimeIso);
  if (exact) return exact;
  const targetMs = Date.parse(
    /(?:Z|[+-]\d{2}:?\d{2})$/i.test(targetTimeIso) ? targetTimeIso : `${targetTimeIso}+08:00`
  );
  if (!Number.isFinite(targetMs)) return null;
  let best: HourlyForecastPoint | null = null;
  let bestDiff = Infinity;
  for (const h of hourly) {
    const d = Math.abs(h.timeMs - targetMs);
    if (d < bestDiff) {
      bestDiff = d;
      best = h;
    }
  }
  return bestDiff <= 60 * 60_000 ? best : null;
}

function getTodayDailySummary(
  daily: DailyForecastPoint[],
  refMs: number
): { dailyMaxC: number | null; dailyMinC: number | null } {
  if (!daily.length) return { dailyMaxC: null, dailyMinC: null };
  // Format reference timestamp into Asia/Manila YYYY-MM-DD when possible
  let refDateIso: string | null = null;
  try {
    refDateIso = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date(refMs));
  } catch {
    refDateIso = null;
  }
  const match = (refDateIso ? daily.find((d) => d.dateIso === refDateIso) : null) ?? daily[0];
  return {
    dailyMaxC: isValidTemperatureC(match?.tempMaxC) ? match.tempMaxC : null,
    dailyMinC: isValidTemperatureC(match?.tempMinC) ? match.tempMinC : null
  };
}

export function describeHeatVisionDataKind(kind: HeatVisionDataKind, fil = false): string {
  switch (kind) {
    case "modeled_current_estimate":
      return fil ? "Kasalukuyang Tantiya ng Modelo" : "Modeled Current Estimate";
    case "forecast":
      return fil ? "Oras-oras na Forecast" : "Hourly Forecast Model";
    case "historical_model":
      return fil ? "Nakaraang Datos ng Modelo" : "Past Modeled Hour";
    case "unavailable":
    default:
      return fil ? "Walang Datos" : "Unavailable";
  }
}

export interface ResolveHeatVisionSampleParams {
  bundle: LocationWeatherBundle | null | undefined;
  selectedTimeIso: string | null;
  nowMs?: number;
  thresholds?: HeatVisionThresholdsConfig;
  measurementMode?: HeatVisionMeasurementMode;
  fallbackCoord: {
    municipality: MunicipalityName | "Marinduque";
    label?: string;
    lat: number;
    lng: number;
  };
  isInterpolated?: boolean;
  spatialResolutionNote?: string;
}

/**
 * Resolves a single Open-Meteo location weather bundle into a strictly validated
 * HeatVision sample for either live current modeled conditions or a scrubbed hourly slot.
 * Never invents missing temperatures or hides valid nighttime warmth/coolness.
 */
export function resolveHeatVisionSample(
  params: ResolveHeatVisionSampleParams
): HeatVisionResolvedSample {
  const {
    bundle,
    selectedTimeIso,
    nowMs = Date.now(),
    measurementMode = "air_temperature",
    fallbackCoord,
    isInterpolated = false,
    spatialResolutionNote
  } = params;

  const thresholds = params.thresholds ?? getHeatVisionThresholdsForMode(measurementMode);
  const label = bundle?.label || fallbackCoord.label || `${fallbackCoord.municipality}, Marinduque`;
  const municipality = bundle?.municipality ?? fallbackCoord.municipality;
  const lat = bundle?.lat ?? fallbackCoord.lat;
  const lng = bundle?.lng ?? fallbackCoord.lng;

  if (!bundle) {
    return {
      id: `hv_${String(municipality).toLowerCase().replace(/\s+/g, "_")}`,
      municipality,
      label,
      lat,
      lng,
      timestampIso: null,
      timestampMs: nowMs,
      fetchedAtMs: null,
      dataKind: "unavailable",
      measurementMode,
      airTempC: null,
      apparentTempC: null,
      humidityPct: null,
      heatIndexC: null,
      heatIndexCategory: null,
      dailyMaxC: null,
      dailyMinC: null,
      activeMetricC: null,
      levelId: "unavailable",
      levelDef: null,
      isInterpolated,
      spatialResolutionNote:
        spatialResolutionNote ||
        "Open-Meteo ~9–11 km regional NWP weather model grid (not an in-situ thermometer).",
      source: "Open-Meteo NWP Forecast Model",
      isStale: true,
      isFromCache: false,
      isAvailable: false
    };
  }

  const fetchedAtMs = bundle.fetchedAtMs;
  const isStale =
    !Number.isFinite(fetchedAtMs) || nowMs - fetchedAtMs > WEATHER_CACHE_POLICY.staleThresholdMs;
  const currentObsMs = bundle.current?.observationTimeMs ?? fetchedAtMs ?? nowMs;

  let airTempC: number | null = null;
  let apparentTempC: number | null = null;
  let humidityPct: number | null = null;
  let timestampIso: string | null = null;
  let timestampMs = nowMs;
  let dataKind: HeatVisionDataKind = "unavailable";

  if (selectedTimeIso) {
    const hp = findClosestHourlyPoint(bundle.hourly || [], selectedTimeIso);
    if (hp) {
      airTempC = isValidTemperatureC(hp.temperatureC) ? hp.temperatureC : null;
      apparentTempC = isValidTemperatureC(hp.apparentTemperatureC) ? hp.apparentTemperatureC : null;
      humidityPct =
        typeof hp.humidityPct === "number" &&
        Number.isFinite(hp.humidityPct) &&
        hp.humidityPct >= 0 &&
        hp.humidityPct <= 100
          ? hp.humidityPct
          : null;
      timestampIso = hp.timeIso;
      timestampMs = hp.timeMs;
      if (airTempC !== null) {
        if (hp.timeMs < currentObsMs - 30 * 60_000) {
          dataKind = "historical_model";
        } else if (Math.abs(hp.timeMs - currentObsMs) <= 30 * 60_000) {
          dataKind = "modeled_current_estimate";
        } else {
          dataKind = "forecast";
        }
      }
    }
  } else if (bundle.current) {
    airTempC = isValidTemperatureC(bundle.current.temperatureC) ? bundle.current.temperatureC : null;
    apparentTempC = isValidTemperatureC(bundle.current.apparentTemperatureC)
      ? bundle.current.apparentTemperatureC
      : null;
    humidityPct =
      typeof bundle.current.humidityPct === "number" &&
      Number.isFinite(bundle.current.humidityPct) &&
      bundle.current.humidityPct >= 0 &&
      bundle.current.humidityPct <= 100
        ? bundle.current.humidityPct
        : null;
    timestampIso = bundle.current.observationTimeIso;
    timestampMs = bundle.current.observationTimeMs ?? fetchedAtMs;
    if (airTempC !== null) {
      dataKind = "modeled_current_estimate";
    }
  }

  const hi = computeHeatIndexC(airTempC, humidityPct);
  const heatIndexC = hi ? hi.valueC : null;
  const heatIndexCategory = hi ? hi.category : null;

  const { dailyMaxC, dailyMinC } = getTodayDailySummary(bundle.daily || [], timestampMs);

  const activeMetricC =
    measurementMode === "heat_index"
      ? heatIndexC
      : airTempC;

  const levelDef = classifyHeatVisionLevel(activeMetricC, thresholds);
  const isAvailable = activeMetricC !== null && levelDef !== null;

  return {
    id: bundle.id || `hv_${String(municipality).toLowerCase().replace(/\s+/g, "_")}`,
    municipality,
    label,
    lat,
    lng,
    timestampIso,
    timestampMs,
    fetchedAtMs,
    dataKind: isAvailable ? dataKind : "unavailable",
    measurementMode,
    airTempC,
    apparentTempC,
    humidityPct,
    heatIndexC,
    heatIndexCategory,
    dailyMaxC,
    dailyMinC,
    activeMetricC,
    levelId: levelDef ? levelDef.id : "unavailable",
    levelDef,
    isInterpolated,
    spatialResolutionNote:
      spatialResolutionNote ||
      "Open-Meteo ~9–11 km regional NWP weather model grid (not an in-situ thermometer).",
    source: bundle.source || "Open-Meteo NWP Forecast Model",
    isStale,
    isFromCache: bundle.isFromCache,
    isAvailable
  };
}

export interface IdwScalarPoint {
  lat: number;
  lng: number;
  value: number;
}

/**
 * Inverse-distance weighted interpolation (power = 2) across validated geographic points.
 * Uses latitude cosine correction for Marinduque (~13.45°N). Returns null if no valid points.
 */
export function computeIdwScalar(
  lat: number,
  lng: number,
  points: readonly IdwScalarPoint[],
  power = 2
): number | null {
  if (!points.length || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let num = 0;
  let den = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.value)) continue;
    const dLat = lat - p.lat;
    const dLng = (lng - p.lng) * cosLat;
    const dSq = dLat * dLat + dLng * dLng;
    if (dSq < 1e-8) {
      return p.value;
    }
    const dist = power === 2 ? dSq : Math.pow(dSq, power * 0.5);
    const w = 1 / dist;
    num += w * p.value;
    den += w;
  }
  if (den <= 0) return null;
  return num / den;
}

export interface InterpolateHeatVisionPointParams {
  lat: number;
  lng: number;
  municipalSamples: Partial<Record<MunicipalityName, HeatVisionResolvedSample>>;
  nowMs?: number;
  thresholds?: HeatVisionThresholdsConfig;
  measurementMode?: HeatVisionMeasurementMode;
  locationLabel?: string;
  municipality?: MunicipalityName;
}

/**
 * Computes a spatially interpolated HeatVision inspection readout at an arbitrary
 * Marinduque map coordinate from the 6 municipal Open-Meteo model grid points.
 * Honestly discloses spatial interpolation and grid resolution.
 */
export function interpolateHeatVisionAtCoordinate(
  params: InterpolateHeatVisionPointParams
): HeatVisionResolvedSample {
  const {
    lat,
    lng,
    municipalSamples,
    nowMs = Date.now(),
    measurementMode = "air_temperature",
    locationLabel,
    municipality
  } = params;

  const thresholds = params.thresholds ?? getHeatVisionThresholdsForMode(measurementMode);
  const coordCheck = validateWeatherCoord(lat, lng);
  const nearestMuni = municipality ?? findNearestMunicipalityDef(lat, lng).name;
  const resolvedLabel = locationLabel || `${nearestMuni}, Marinduque`;

  const availableSamples: HeatVisionResolvedSample[] = [];
  for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
    const s = municipalSamples[def.name];
    if (s && s.isAvailable) {
      availableSamples.push(s);
    }
  }

  if (!coordCheck.valid || coordCheck.lat === null || coordCheck.lng === null || availableSamples.length === 0) {
    return {
      id: `hv_tap_${lat.toFixed(4)}_${lng.toFixed(4)}`,
      municipality: nearestMuni,
      label: resolvedLabel,
      lat,
      lng,
      timestampIso: null,
      timestampMs: nowMs,
      fetchedAtMs: null,
      dataKind: "unavailable",
      measurementMode,
      airTempC: null,
      apparentTempC: null,
      humidityPct: null,
      heatIndexC: null,
      heatIndexCategory: null,
      dailyMaxC: null,
      dailyMinC: null,
      activeMetricC: null,
      levelId: "unavailable",
      levelDef: null,
      isInterpolated: true,
      spatialResolutionNote:
        "No valid municipal temperature data available for spatial interpolation.",
      source: "Open-Meteo NWP Forecast Model",
      isStale: true,
      isFromCache: false,
      isAvailable: false
    };
  }

  const airPts: IdwScalarPoint[] = [];
  const appPts: IdwScalarPoint[] = [];
  const humPts: IdwScalarPoint[] = [];
  const maxPts: IdwScalarPoint[] = [];
  const minPts: IdwScalarPoint[] = [];

  for (const s of availableSamples) {
    if (isValidTemperatureC(s.airTempC)) airPts.push({ lat: s.lat, lng: s.lng, value: s.airTempC });
    if (isValidTemperatureC(s.apparentTempC)) appPts.push({ lat: s.lat, lng: s.lng, value: s.apparentTempC });
    if (typeof s.humidityPct === "number" && Number.isFinite(s.humidityPct)) {
      humPts.push({ lat: s.lat, lng: s.lng, value: s.humidityPct });
    }
    if (isValidTemperatureC(s.dailyMaxC)) maxPts.push({ lat: s.lat, lng: s.lng, value: s.dailyMaxC });
    if (isValidTemperatureC(s.dailyMinC)) minPts.push({ lat: s.lat, lng: s.lng, value: s.dailyMinC });
  }

  const rawAir = computeIdwScalar(coordCheck.lat, coordCheck.lng, airPts, 2);
  const rawApp = computeIdwScalar(coordCheck.lat, coordCheck.lng, appPts, 2);
  const rawHum = computeIdwScalar(coordCheck.lat, coordCheck.lng, humPts, 2);
  const rawMax = computeIdwScalar(coordCheck.lat, coordCheck.lng, maxPts, 2);
  const rawMin = computeIdwScalar(coordCheck.lat, coordCheck.lng, minPts, 2);

  const airTempC = rawAir !== null ? Math.round(rawAir * 10) / 10 : null;
  const apparentTempC = rawApp !== null ? Math.round(rawApp * 10) / 10 : null;
  const humidityPct = rawHum !== null ? Math.round(rawHum) : null;
  const dailyMaxC = rawMax !== null ? Math.round(rawMax * 10) / 10 : null;
  const dailyMinC = rawMin !== null ? Math.round(rawMin * 10) / 10 : null;

  const hi = computeHeatIndexC(airTempC, humidityPct);
  const heatIndexC = hi ? hi.valueC : null;
  const heatIndexCategory = hi ? hi.category : null;

  const activeMetricC = measurementMode === "heat_index" ? heatIndexC : airTempC;
  const levelDef = classifyHeatVisionLevel(activeMetricC, thresholds);

  const nearestSample = municipalSamples[nearestMuni] ?? availableSamples[0];
  const distNearestKm = haversineKm(
    coordCheck.lat,
    coordCheck.lng,
    nearestSample.lat,
    nearestSample.lng
  );
  const isNearExactGrid = distNearestKm < 0.35;

  const oldestFetch = availableSamples
    .map((s) => s.fetchedAtMs ?? 0)
    .filter((t) => t > 0)
    .sort((a, b) => a - b)[0] ?? null;

  return {
    id: `hv_tap_${coordCheck.lat.toFixed(4)}_${coordCheck.lng.toFixed(4)}`,
    municipality: nearestMuni,
    label: resolvedLabel,
    lat: coordCheck.lat,
    lng: coordCheck.lng,
    timestampIso: nearestSample.timestampIso,
    timestampMs: nearestSample.timestampMs,
    fetchedAtMs: oldestFetch,
    dataKind: levelDef ? nearestSample.dataKind : "unavailable",
    measurementMode,
    airTempC,
    apparentTempC,
    humidityPct,
    heatIndexC,
    heatIndexCategory,
    dailyMaxC,
    dailyMinC,
    activeMetricC,
    levelId: levelDef ? levelDef.id : "unavailable",
    levelDef,
    isInterpolated: !isNearExactGrid,
    spatialResolutionNote: isNearExactGrid
      ? `Near ${nearestMuni} Open-Meteo ~9–11 km NWP reference coordinate (not a street thermometer).`
      : `Spatially interpolated (IDW across ${availableSamples.length}/6 Open-Meteo ~9–11 km municipal points) — not street-level telemetry.`,
    source: nearestSample.source,
    isStale: availableSamples.some((s) => s.isStale),
    isFromCache: availableSamples.some((s) => s.isFromCache),
    isAvailable: activeMetricC !== null && levelDef !== null
  };
}

