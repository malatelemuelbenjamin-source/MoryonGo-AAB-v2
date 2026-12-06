import type { MunicipalityName } from "./weather";

export type NightVisionMode = "auto" | "night" | "day";

export type SolarPhase =
  | "day"
  | "sunset_transition"
  | "night"
  | "sunrise_transition";

export type SolarDataSource = "open_meteo_daily" | "noaa_astronomical";

export type LightingClassification =
  | "verified"
  | "estimated_ambient"
  | "unavailable";

export type LightingCategory =
  | "urban_center"
  | "barangay_center"
  | "road_streetlight"
  | "coastal_port"
  | "public_facility"
  | "commercial"
  | "rural_ambient";

export type LightingFacilityType =
  | "streetlight"
  | "barangay_hall"
  | "municipal_hall"
  | "public_market"
  | "school"
  | "church"
  | "hospital_health"
  | "terminal"
  | "port_coastal"
  | "commercial"
  | "community_plaza"
  | "lit_road_segment";

export type LightingVerificationStatus =
  | "pending_review"
  | "verified"
  | "needs_recheck"
  | "rejected"
  | "retired";

export type NightAnimationIntensity = "off" | "subtle" | "standard";

export type SunriseAnimationIntensity = "low" | "normal" | "high";

export type SunriseTimingPreset = "compact" | "standard" | "extended";

export type MorningStage =
  | "night"
  | "pre_sunrise"
  | "sunrise"
  | "early_morning"
  | "daylight"
  | "sunset";

export type MorningWeatherProfile =
  | "clear"
  | "partly_cloudy"
  | "overcast"
  | "rainy"
  | "foggy"
  | "unavailable";

export interface SunriseTransitionConfig {
  /** Minutes before actual sunrise when subtle early-dawn softening begins. */
  preSunriseMinutes: number;
  /** Minutes after actual sunrise when the active sunrise transition completes. */
  sunriseCoreMinutes: number;
  /** Minutes after sunrise core where soft golden early-morning light lingers before full daylight. */
  earlyMorningMinutes: number;
}

export interface MunicipalitySunriseInfo {
  municipality: MunicipalityName;
  lat: number;
  lng: number;
  manilaDateIso: string;
  sunriseMs: number;
  sunsetMs: number;
  sunriseLabelPht: string;
  sunsetLabelPht: string;
  solarAltitudeDeg: number;
  source: SolarDataSource;
  /** True if live weather indicates localized rain in this specific municipality. */
  hasLocalizedRain: boolean;
  /** True if live weather indicates verified fog/low visibility (<= 5 km) in this municipality. */
  hasVerifiedMist: boolean;
  cloudCoverPct: number | null;
  visibilityMeters: number | null;
  temperatureC: number | null;
}

export interface MorningAtmosphereState {
  /** True only when Automatic Mode is active, autoSunriseEnabled is ON, and solar clock is in a morning stage. */
  isActive: boolean;
  /** Current stage across the full diurnal cycle (night -> pre_sunrise -> sunrise -> early_morning -> daylight -> sunset). */
  stage: MorningStage;
  /** Progress 0..1 within the current morning stage (0 outside morning). */
  stageProgress: number;
  /** Overall 0..1 progress from deep pre-dawn (0) to full daylight (1). */
  morningProgress: number;
  /** Coordinated map-wide night factor adjusted by the configurable sunrise curve (0..1). */
  coordinatedNightFactor: number;
  /** Smooth 0..1 multiplier for gradually dimming nighttime streetlights without touching saved records. */
  streetlightFadeFactor: number;
  /** Warmth / golden-hour intensity 0..1 adapted to stage, weather profile, and user intensity. */
  warmGlowStrength: number;
  /** Subtle ambient morning illumination lift 0..1 (capped so labels & roads remain crisp). */
  softLightStrength: number;
  /** Restrained rising eastern-horizon sun glow progress (0 = below horizon, 1 = morning peak). */
  sunElevationProgress: number;
  /** Opacity 0..1 for subtle eastern-horizon glow (0 when overcast/unavailable/disabled). */
  sunGlowAlpha: number;
  /** Warm edge tinting 0..1 applied to real drifting clouds when cloud cover is present. */
  cloudIlluminationStrength: number;
  /** Subtle localized mist opacity 0..1 — strictly > 0 ONLY when real weather shows fog or visibility <= 5 km. */
  mistStrength: number;
  /** True ONLY when real weather observation justifies morning mist/fog. */
  mistSupportedByWeather: boolean;
  /** Weather-driven morning profile derived strictly from real Weather Portal observations. */
  weatherProfile: MorningWeatherProfile;
  /** Municipalities currently observing real rainfall (kept strictly localized). */
  rainyMunicipalities: MunicipalityName[];
  /** Reference municipality context used for sunrise clock readout. */
  activeMunicipality: MunicipalityName;
  /** Reference sunrise timestamp (ms UTC) for activeMunicipality. */
  activeSunriseMs: number;
  activeSunriseLabelPht: string;
  /** Island-wide coordinated reference sunrise (Boac central coordinate) to avoid border mismatches. */
  islandSunriseMs: number;
  islandSunriseLabelPht: string;
  /** Time window timestamps (ms UTC) for the configured morning sequence. */
  preSunriseStartMs: number;
  sunriseCoreEndMs: number;
  earlyMorningEndMs: number;
  /** Source of the active sunrise calculation (`open_meteo_daily` or `noaa_astronomical`). */
  sunriseSource: SolarDataSource;
  /** Timestamp of the real weather observation used to modulate morning visuals, if available. */
  weatherObservationMs: number | null;
  /** Human-readable explanation when mist/cloud/weather data is active or unavailable. */
  statusSummaryEn: string;
  statusSummaryFil: string;
}

export type LightGlowColorKey =
  | "warm_sodium"
  | "warm_amber"
  | "civic_gold"
  | "coastal_cyan"
  | "street_led";

export interface SolarState {
  nowMs: number;
  manilaDateIso: string;
  manilaTimeLabel: string;
  phase: SolarPhase;
  /** Smooth 0 (full daylight) -> 1 (full night) factor during sunset/sunrise transitions. */
  nightFactor: number;
  sunriseMs: number;
  sunsetMs: number;
  sunriseLabelPht: string;
  sunsetLabelPht: string;
  /** Approximate solar elevation angle in degrees (negative = below horizon). */
  solarAltitudeDeg: number;
  source: SolarDataSource;
  nextTransitionKind: "sunset" | "sunrise" | "night_full" | "day_full";
  nextTransitionMs: number;
  nextTransitionLabelPht: string;
}

export interface NightVisionPrefs {
  mode: NightVisionMode;
  useLiveSunriseSunset: boolean;
  lightingEnabled: boolean;
  showBarangayLighting: boolean;
  showFacilityLighting: boolean;
  showStreetlights: boolean;
  showEstimatedAmbient: boolean;
  animationsEnabled: boolean;
  animationIntensity: NightAnimationIntensity;
  respectReducedMotion: boolean;
  /** Multiplier 0.75..1.30 controlling nighttime basemap & lighting brightness balance. */
  nightBrightness: number;
  /** Automatic Sunrise & Morning Atmosphere controls (all additive, default ON in Auto mode). */
  autoSunriseEnabled: boolean;
  morningAtmosphereEnabled: boolean;
  sunriseAnimationEnabled: boolean;
  softMorningLightEnabled: boolean;
  morningMistEnabled: boolean;
  sunriseIntensity: SunriseAnimationIntensity;
  sunriseTimingPreset: SunriseTimingPreset;
}

export interface LightingLocationRecord {
  id: string;
  name: string;
  municipality: MunicipalityName;
  barangay: string;
  lat: number;
  lng: number;
  lightingType: LightingFacilityType;
  category: LightingCategory;
  /** Strict rule: only `"verified"` after explicit administrator verification or verified dataset. */
  classification: LightingClassification;
  verificationStatus: LightingVerificationStatus;
  source: string;
  sourceUrl?: string;
  lampCount?: number;
  notes?: string;
  createdAtMs: number;
  updatedAtMs: number;
  verifiedAtMs?: number | null;
  verifiedBy?: string | null;
  submittedBy?: string;
}

export interface OsmStreetLampNode {
  id: string;
  lat: number;
  lng: number;
  municipality: MunicipalityName;
  barangay: string;
  kind: "street_lamp" | "lit_road_midpoint";
  sourceTag: string;
  fetchedAtMs: number;
}

export interface OsmStreetLampCache {
  fetchedAtMs: number;
  endpointUsed: string;
  lampNodes: OsmStreetLampNode[];
  litWayCount: number;
  status: "ok" | "empty" | "error";
  errorMessage?: string | null;
}

export interface LightingVerificationLogEntry {
  id: string;
  recordId: string;
  recordName: string;
  municipality: MunicipalityName | "Province-wide";
  action:
    | "submitted"
    | "verified"
    | "marked_recheck"
    | "rejected"
    | "updated"
    | "deleted"
    | "osm_sync";
  actor: string;
  note: string;
  timestampMs: number;
}

export interface LightingDataSourceInfo {
  id: string;
  name: string;
  classification: LightingClassification;
  provider: string;
  status: "active" | "on_demand" | "unavailable";
  recordCount: number;
  lastUpdatedMs: number | null;
  description: string;
}

export interface AmbientLightNode {
  id: string;
  lat: number;
  lng: number;
  municipality: MunicipalityName;
  barangay?: string;
  label: string;
  category: LightingCategory;
  classification: LightingClassification;
  colorKey: LightGlowColorKey;
  /** Base visual radius in CSS pixels before zoom scaling. */
  baseRadiusPx: number;
  /** Relative peak opacity weight (0.12..1.0). */
  intensity: number;
  /** Minimum map zoom at which this light appears. */
  minZoom: number;
  /** Optional count if clustered together for mobile performance. */
  clusterCount?: number;
  /** Deterministic phase offset (0..2pi) for gentle breathing animation. */
  phaseOffset: number;
}

export interface MunicipalityLightingCoverage {
  municipality: MunicipalityName;
  totalBarangays: number;
  verifiedRecords: number;
  pendingReview: number;
  needsRecheck: number;
  osmStreetLamps: number;
  mappedFacilities: number;
  barangaysWithVerifiedData: number;
  barangaysWithEstimatedAmbient: number;
  barangaysUnavailableVerified: number;
  coverageStatus: "verified_partial" | "estimated_only" | "unavailable";
}

export interface RouteNightLightingReport {
  routeId: string;
  verifiedLightingPoints: number;
  osmStreetLampsNearby: number;
  mappedFacilitiesNearby: number;
  sampledCheckpoints: number;
  checkpointsWithVerifiedData: number;
  checkpointsUnavailable: number;
  totalDistanceKm: number;
  summaryEn: string;
  summaryFil: string;
  caveatEn: string;
  caveatFil: string;
}

export interface NewLightingRecordInput {
  name: string;
  municipality: MunicipalityName;
  barangay: string;
  lat: number;
  lng: number;
  lightingType: LightingFacilityType;
  source: string;
  sourceUrl?: string;
  lampCount?: number;
  notes?: string;
  submittedBy?: string;
}
