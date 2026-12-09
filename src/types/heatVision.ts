import type { MunicipalityName } from "./weather";

export type HeatVisionLevelId =
  | "mild_warmth"
  | "warm"
  | "hot"
  | "very_hot"
  | "extreme_hot"
  | "unavailable";

export type HeatVisionDataKind =
  | "modeled_current_estimate"
  | "forecast"
  | "historical_model"
  | "unavailable";

export type HeatVisionMeasurementMode = "air_temperature" | "heat_index";

export interface HeatVisionThresholdLevel {
  id: Exclude<HeatVisionLevelId, "unavailable">;
  level: 1 | 2 | 3 | 4 | 5;
  labelEn: string;
  labelFil: string;
  /** Inclusive lower bound in °C (null for lowest open-ended band). */
  minC: number | null;
  /** Exclusive upper bound in °C (null for highest open-ended band). */
  maxExclusiveC: number | null;
  rangeLabel: string;
  hexColor: string;
  rgb: readonly [number, number, number];
  meaningEn: string;
  meaningFil: string;
}

export interface HeatVisionThresholdsConfig {
  /** Version tag for auditability; NOT an official DOST-PAGASA warning scale. */
  configId: string;
  basisNoteEn: string;
  basisNoteFil: string;
  levels: readonly [
    HeatVisionThresholdLevel,
    HeatVisionThresholdLevel,
    HeatVisionThresholdLevel,
    HeatVisionThresholdLevel,
    HeatVisionThresholdLevel
  ];
}

/**
 * Configurable, scientifically defensible 2-meter air temperature classification
 * tailored to tropical island climatology in Marinduque (Open-Meteo ~9-11 km NWP grid).
 *
 * Distinct from DOST-PAGASA Heat Index caution/danger tiers (which use air temp + RH).
 */
export const DEFAULT_HEAT_VISION_THRESHOLDS: HeatVisionThresholdsConfig = {
  configId: "moryongo-airtemp-2m-v1",
  basisNoteEn:
    "2m air temperature visual tiers (°C) for tropical island conditions. Separate from DOST-PAGASA Heat Index advisories.",
  basisNoteFil:
    "Antas ng temperatura ng hangin (2m °C) para sa tropikal na klima. Hiwalay ito sa opisyal na DOST-PAGASA Heat Index advisories.",
  levels: [
    {
      id: "mild_warmth",
      level: 1,
      labelEn: "Mild Warmth",
      labelFil: "Banayad na Init",
      minC: null,
      maxExclusiveC: 28.0,
      rangeLabel: "< 28.0°C",
      hexColor: "#FFF176",
      rgb: [255, 241, 118],
      meaningEn: "Relatively mild tropical air temperature; light subtle overlay.",
      meaningFil: "Medyo malamig o banayad na temperatura ng hangin."
    },
    {
      id: "warm",
      level: 2,
      labelEn: "Warm",
      labelFil: "Maaliwalas / Mainit",
      minC: 28.0,
      maxExclusiveC: 31.0,
      rangeLabel: "28.0–30.9°C",
      hexColor: "#FFCA28",
      rgb: [255, 202, 40],
      meaningEn: "Typical warm tropical conditions across coastal & lowland towns.",
      meaningFil: "Karaniwang mainit na panahon sa mga baybayin at kapatagan."
    },
    {
      id: "hot",
      level: 3,
      labelEn: "Hot",
      labelFil: "Mainit",
      minC: 31.0,
      maxExclusiveC: 33.0,
      rangeLabel: "31.0–32.9°C",
      hexColor: "#FF9800",
      rgb: [255, 152, 0],
      meaningEn: "Hot ambient air temperature; stay hydrated during outdoor travel.",
      meaningFil: "Mainit na kapaligiran; ugaliing uminom ng tubig sa biyahe."
    },
    {
      id: "very_hot",
      level: 4,
      labelEn: "Very Hot",
      labelFil: "Napakainit",
      minC: 33.0,
      maxExclusiveC: 35.0,
      rangeLabel: "33.0–34.9°C",
      hexColor: "#F4511E",
      rgb: [244, 81, 30],
      meaningEn: "Very hot air temperature; seek shade at terminals & midday stops.",
      meaningFil: "Napakainit na temperatura; maghanap ng lilim sa paghihintay."
    },
    {
      id: "extreme_hot",
      level: 5,
      labelEn: "Extreme Hot",
      labelFil: "Matinding Init",
      minC: 35.0,
      maxExclusiveC: null,
      rangeLabel: "≥ 35.0°C",
      hexColor: "#D32F2F",
      rgb: [211, 47, 47],
      meaningEn: "Extremely high 2m air temperature; limit strenuous midday exposure.",
      meaningFil: "Matinding init ng hangin; iwasan ang matagal na pagbilad sa araw."
    }
  ]
} as const;

/**
 * Separate thresholds when the optional Heat Index (apparent temp from air temp + RH)
 * mode is selected, mapped to official PAGASA Heat Index breakpoints (°C).
 */
export const HEAT_INDEX_THRESHOLDS: HeatVisionThresholdsConfig = {
  configId: "noaa-pagasa-heat-index-v1",
  basisNoteEn:
    "Calculated NOAA Rothfusz Heat Index (°C from air temp + relative humidity) mapped to PAGASA Heat Index tier breakpoints.",
  basisNoteFil:
    "Kinalkulang Heat Index (°C mula sa temperatura at humidity) batay sa mga antas ng PAGASA Heat Index.",
  levels: [
    {
      id: "mild_warmth",
      level: 1,
      labelEn: "Normal",
      labelFil: "Normal",
      minC: null,
      maxExclusiveC: 27.0,
      rangeLabel: "< 27.0°C HI",
      hexColor: "#FFF176",
      rgb: [255, 241, 118],
      meaningEn: "Normal heat index range.",
      meaningFil: "Normal na antas ng heat index."
    },
    {
      id: "warm",
      level: 2,
      labelEn: "Caution",
      labelFil: "Pag-iingat",
      minC: 27.0,
      maxExclusiveC: 33.0,
      rangeLabel: "27.0–32.9°C HI",
      hexColor: "#FFCA28",
      rgb: [255, 202, 40],
      meaningEn: "PAGASA Caution tier — fatigue possible with prolonged exposure.",
      meaningFil: "PAGASA Caution — maaaring makaramdam ng pagod sa matagal na init."
    },
    {
      id: "hot",
      level: 3,
      labelEn: "Extreme Caution",
      labelFil: "Matinding Pag-iingat",
      minC: 33.0,
      maxExclusiveC: 42.0,
      rangeLabel: "33.0–41.9°C HI",
      hexColor: "#FF9800",
      rgb: [255, 152, 0],
      meaningEn: "PAGASA Extreme Caution tier — heat cramps/exhaustion possible.",
      meaningFil: "PAGASA Extreme Caution — posibleng magkaroon ng heat exhaustion."
    },
    {
      id: "very_hot",
      level: 4,
      labelEn: "Danger",
      labelFil: "Panganib",
      minC: 42.0,
      maxExclusiveC: 52.0,
      rangeLabel: "42.0–51.9°C HI",
      hexColor: "#F4511E",
      rgb: [244, 81, 30],
      meaningEn: "PAGASA Danger tier — heat cramps/exhaustion likely; heat stroke probable.",
      meaningFil: "PAGASA Danger — mataas ang panganib ng heat exhaustion o heat stroke."
    },
    {
      id: "extreme_hot",
      level: 5,
      labelEn: "Extreme Danger",
      labelFil: "Matinding Panganib",
      minC: 52.0,
      maxExclusiveC: null,
      rangeLabel: "≥ 52.0°C HI",
      hexColor: "#D32F2F",
      rgb: [211, 47, 47],
      meaningEn: "PAGASA Extreme Danger tier — heat stroke imminent.",
      meaningFil: "PAGASA Extreme Danger — napakataas ng banta ng heat stroke."
    }
  ]
} as const;

export interface HeatVisionPrefs {
  enabled: boolean;
  /** Overlay opacity multiplier in [0.15, 0.85]. */
  opacity: number;
  /** Selected hourly ISO string for timeline scrubbing; null = Live/Current modeled estimate. */
  selectedTimeIso: string | null;
  /** Air temperature (°C) vs separate calculated Heat Index (°C). */
  measurementMode: HeatVisionMeasurementMode;
  /** Focus target: 6 municipalities, device GPS, or user-tapped coordinate on map. */
  focusTarget: MunicipalityName | "gps" | "tapped";
}

export const DEFAULT_HEAT_VISION_PREFS: HeatVisionPrefs = {
  enabled: false,
  opacity: 0.58,
  selectedTimeIso: null,
  measurementMode: "air_temperature",
  focusTarget: "Boac"
};

export interface HeatVisionResolvedSample {
  id: string;
  municipality: MunicipalityName | "Marinduque";
  label: string;
  lat: number;
  lng: number;
  timestampIso: string | null;
  timestampMs: number;
  fetchedAtMs: number | null;
  dataKind: HeatVisionDataKind;
  measurementMode: HeatVisionMeasurementMode;
  /** Measured/modeled 2m air temperature (°C), always distinct from Heat Index. */
  airTempC: number | null;
  /** Modeled apparent temperature (°C) returned by Open-Meteo, if available. */
  apparentTempC: number | null;
  /** Relative humidity (%) at 2m, if available. */
  humidityPct: number | null;
  /** Calculated NOAA Rothfusz Heat Index (°C) from air temp + RH, if available. */
  heatIndexC: number | null;
  heatIndexCategory: "Normal" | "Caution" | "Extreme Caution" | "Danger" | "Extreme Danger" | null;
  /** Daily max/min air temp (°C) for current date, if available. */
  dailyMaxC: number | null;
  dailyMinC: number | null;
  /** Primary scalar driving the active HeatVision color (airTempC or heatIndexC). */
  activeMetricC: number | null;
  levelId: HeatVisionLevelId;
  levelDef: HeatVisionThresholdLevel | null;
  /** True when spatially interpolated across multiple NWP grid points (e.g., tapped point). */
  isInterpolated: boolean;
  /** Honest spatial resolution disclosure. */
  spatialResolutionNote: string;
  source: string;
  isStale: boolean;
  isFromCache: boolean;
  isAvailable: boolean;
}

export interface HeatVisionTappedPoint {
  lat: number;
  lng: number;
  label: string;
  municipality: MunicipalityName;
  tappedAtMs: number;
}
