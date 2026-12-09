import type { MunicipalityName } from "./weather";

export type SolarIntensityTier =
  | "night"
  | "very_low"
  | "low"
  | "moderate"
  | "high"
  | "very_high"
  | "unavailable";

export type SolarConditionState =
  | "sunny"
  | "partly_cloudy"
  | "cloudy"
  | "rainy"
  | "sunset"
  | "night"
  | "unavailable";

export type SolarDataKind =
  | "modeled_current_estimate"
  | "forecast"
  | "historical_model";

export interface SolarPositionSnapshot {
  lat: number;
  lng: number;
  timestampMs: number;
  dateIso: string;
  localTimeLabelPht: string;
  timezone: "Asia/Manila";
  /** Solar altitude/elevation angle above horizon in degrees (-90..+90). */
  solarElevationDeg: number;
  /** Solar azimuth angle in degrees clockwise from True North (0..360). */
  solarAzimuthDeg: number;
  solarAzimuthCompass: string;
  sunriseMs: number;
  sunsetMs: number;
  solarNoonMs: number;
  sunriseLabelPht: string;
  sunsetLabelPht: string;
  solarNoonLabelPht: string;
  daylightDurationSec: number;
  daylightDurationLabel: string;
  remainingDaylightSec: number;
  remainingDaylightLabel: string;
  isDayAstronomical: boolean;
  isSunsetWindow: boolean;
  isSunriseWindow: boolean;
  source: "noaa_astronomical" | "open_meteo_daily";
}

export interface SolarHourlyPoint {
  timeIso: string;
  timeMs: number;
  dataKind: SolarDataKind;
  /** Global Horizontal Irradiance (W/m²) mapped from Open-Meteo `shortwave_radiation`. */
  ghiWm2: number | null;
  /** Direct solar radiation on horizontal plane (W/m²). */
  directWm2: number | null;
  /** Diffuse solar radiation on horizontal plane (W/m²). */
  diffuseWm2: number | null;
  /** Direct Normal Irradiance (W/m²). */
  dniWm2: number | null;
  /** Global Tilted Irradiance (W/m², default tilt=0 if not requested with slope). */
  gtiWm2: number | null;
  /** Top-of-atmosphere terrestrial solar radiation (W/m²). */
  terrestrialWm2: number | null;
  cloudCoverPct: number | null;
  weatherCode: number | null;
  isDay: boolean;
}

export interface SolarCurrentReading {
  observationTimeIso: string | null;
  observationTimeMs: number | null;
  dataKind: "modeled_current_estimate";
  ghiWm2: number | null;
  directWm2: number | null;
  diffuseWm2: number | null;
  dniWm2: number | null;
  gtiWm2: number | null;
  terrestrialWm2: number | null;
  cloudCoverPct: number | null;
  weatherCode: number | null;
  isDay: boolean;
}

export interface SolarDailySunInfo {
  dateIso: string;
  sunriseIso: string | null;
  sunsetIso: string | null;
  daylightDurationSec: number | null;
}

export interface SolarMunicipalityBundle {
  id: string;
  municipality: MunicipalityName | "Custom Point";
  label: string;
  requestedLat: number;
  requestedLng: number;
  /** Actual Open-Meteo NWP grid-cell coordinates returned by the API (~9-11 km grid). */
  gridLat: number;
  gridLng: number;
  fetchedAtMs: number;
  source: string;
  providerEndpoint: string;
  spatialResolutionNote: string;
  modelTimezone: string;
  current: SolarCurrentReading | null;
  hourly: SolarHourlyPoint[];
  daily: SolarDailySunInfo[];
  todaySunriseIso: string | null;
  todaySunsetIso: string | null;
  todayDaylightDurationSec: number | null;
  isFromCache: boolean;
  error: string | null;
}

export interface SolarVisionPrefs {
  enabled: boolean;
  /** Overlay opacity multiplier in [0.15, 0.85]. */
  opacity: number;
  /** Selected hourly ISO string for timeline scrubbing; null = Live/Current model estimate. */
  selectedTimeIso: string | null;
  /** Automatically suppresses daytime orange-yellow tint when sun is down at night. */
  autoHideAtNight: boolean;
  /** Selected focus municipality ("Boac" default) or "gps" when location permission granted. */
  focusTarget: MunicipalityName | "gps";
}

export interface SolarResolvedSample {
  municipality: MunicipalityName | "Custom Point";
  label: string;
  lat: number;
  lng: number;
  gridLat: number;
  gridLng: number;
  timestampIso: string | null;
  timestampMs: number;
  dataKind: SolarDataKind | "unavailable";
  ghiWm2: number | null;
  directWm2: number | null;
  diffuseWm2: number | null;
  dniWm2: number | null;
  gtiWm2: number | null;
  terrestrialWm2: number | null;
  cloudCoverPct: number | null;
  weatherCode: number | null;
  precipitationMm: number | null;
  isDayModel: boolean;
  tier: SolarIntensityTier;
  condition: SolarConditionState;
  position: SolarPositionSnapshot;
  isStale: boolean;
  isAvailable: boolean;
}

export interface SolarLegendStop {
  tier: Exclude<SolarIntensityTier, "night" | "unavailable">;
  minWm2: number;
  maxWm2: number | null;
  labelEn: string;
  labelFil: string;
  rangeLabel: string;
  hexColor: string;
  rgbaSample: string;
}

export const SOLAR_INTENSITY_LEGEND: readonly SolarLegendStop[] = [
  {
    tier: "very_low",
    minWm2: 1,
    maxWm2: 199,
    labelEn: "Very Low",
    labelFil: "Napakahina",
    rangeLabel: "1–199 W/m²",
    hexColor: "#FEF08A",
    rgbaSample: "rgba(254, 240, 138, 0.36)"
  },
  {
    tier: "low",
    minWm2: 200,
    maxWm2: 399,
    labelEn: "Low",
    labelFil: "Mahina",
    rangeLabel: "200–399 W/m²",
    hexColor: "#FDE047",
    rgbaSample: "rgba(253, 224, 71, 0.48)"
  },
  {
    tier: "moderate",
    minWm2: 400,
    maxWm2: 599,
    labelEn: "Moderate",
    labelFil: "Katamtaman",
    rangeLabel: "400–599 W/m²",
    hexColor: "#FACC15",
    rgbaSample: "rgba(250, 204, 21, 0.58)"
  },
  {
    tier: "high",
    minWm2: 600,
    maxWm2: 799,
    labelEn: "High",
    labelFil: "Malakas",
    rangeLabel: "600–799 W/m²",
    hexColor: "#F97316",
    rgbaSample: "rgba(249, 115, 22, 0.66)"
  },
  {
    tier: "very_high",
    minWm2: 800,
    maxWm2: null,
    labelEn: "Very High",
    labelFil: "Napakalakas",
    rangeLabel: "≥800 W/m²",
    hexColor: "#EA580C",
    rgbaSample: "rgba(234, 88, 12, 0.74)"
  }
] as const;

export const DEFAULT_SOLAR_VISION_PREFS: SolarVisionPrefs = {
  enabled: false,
  opacity: 0.58,
  selectedTimeIso: null,
  autoHideAtNight: true,
  focusTarget: "Boac"
};
