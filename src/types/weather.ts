export type MunicipalityName =
  | "Boac"
  | "Mogpog"
  | "Gasan"
  | "Buenavista"
  | "Torrijos"
  | "Santa Cruz";

export type WeatherDataKind =
  | "current_model"
  | "forecast"
  | "radar_observation"
  | "satellite_imagery"
  | "official_advisory"
  | "modeled_estimate"
  | "historical_reanalysis";

export type WeatherCategory =
  | "sunny"
  | "partly_cloudy"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "heavy_rain"
  | "thunderstorm"
  | "unavailable";

export type WeatherFreshness = "fresh" | "aging" | "stale" | "unavailable";

export type DetailedFreshnessLabel = "Current" | "Updated" | "Delayed" | "Stale" | "Unavailable";

export type WeatherSeverity = "none" | "info" | "advisory" | "watch" | "warning" | "emergency";

export type WeatherPortalSectionId =
  | "overview"
  | "radar_satellite"
  | "forecast"
  | "rain"
  | "municipalities"
  | "typhoon"
  | "alerts"
  | "navigation"
  | "marine"
  | "uv_heat"
  | "history"
  | "notifications"
  | "transparency";

export interface WmoWeatherInfo {
  code: number;
  category: WeatherCategory;
  labelEn: string;
  labelFil: string;
  shortLabel: string;
  icon: string;
  isDay: boolean;
  severity: WeatherSeverity;
}

export interface CurrentWeatherReading {
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  showersMm: number | null;
  cloudCoverPct: number | null;
  pressureMslHpa: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  windCompass: string | null;
  windGustsKmh: number | null;
  visibilityMeters: number | null;
  precipitationProbabilityPct: number | null;
  weatherCode: number | null;
  isDay: boolean;
  category: WeatherCategory;
  conditionEn: string;
  conditionFil: string;
  icon: string;
  severity: WeatherSeverity;
  observationTimeIso: string | null;
  observationTimeMs: number | null;
  dataKind: "current_model";
}

export interface HourlyForecastPoint {
  timeIso: string;
  timeMs: number;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  humidityPct: number | null;
  precipitationProbabilityPct: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  cloudCoverPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  windCompass: string | null;
  visibilityMeters: number | null;
  weatherCode: number | null;
  isDay: boolean;
  category: WeatherCategory;
  conditionEn: string;
  conditionFil: string;
  icon: string;
  dataKind: "forecast";
}

export interface DailyForecastPoint {
  dateIso: string;
  weatherCode: number | null;
  category: WeatherCategory;
  conditionEn: string;
  conditionFil: string;
  icon: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  precipitationSumMm: number | null;
  precipitationProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number | null;
  windDirectionDominantDeg: number | null;
  windCompass: string | null;
  uvIndexMax: number | null;
  sunriseIso: string | null;
  sunsetIso: string | null;
  dataKind: "forecast";
}

export interface LocationWeatherBundle {
  id: string;
  label: string;
  municipality: MunicipalityName | null;
  lat: number;
  lng: number;
  source: string;
  providerEndpoint: string;
  fetchedAtMs: number;
  modelTimezone: string;
  current: CurrentWeatherReading | null;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  todaySunriseIso: string | null;
  todaySunsetIso: string | null;
  isFromCache: boolean;
  error: string | null;
}

export interface RainViewerRadarFrame {
  timeSec: number;
  path: string;
  dataKind: "radar_observation";
}

export interface RainViewerRadarState {
  host: string | null;
  generatedSec: number | null;
  fetchedAtMs: number | null;
  pastFrames: RainViewerRadarFrame[];
  activeFrameIndex: number;
  playing: boolean;
  maxZoom: number;
  colorScheme: number;
  status: "idle" | "loading" | "ok" | "error" | "offline" | "unavailable";
  error: string | null;
}

export interface SatelliteImageryState {
  provider: string;
  layerId: string;
  selectedDateIso: string; // "default" (latest available) or "YYYY-MM-DD"
  availableDates: string[];
  maxZoom: number;
  opacity: number;
}

export type OfficialAlertType =
  | "tropical_cyclone"
  | "heavy_rainfall"
  | "thunderstorm"
  | "gale_wind"
  | "flood"
  | "weather_advisory";

export interface OfficialWeatherAlert {
  id: string;
  source: "DOST-PAGASA";
  authority: string;
  type: OfficialAlertType;
  severity: WeatherSeverity;
  headline: string;
  description: string;
  affectedAreas: string[];
  affectsMarinduque: boolean;
  issuedAtIso: string | null;
  issuedAtMs: number | null;
  expiresAtIso: string | null;
  link: string;
  dataKind: "official_advisory";
}

export interface AlertHistoryEntry extends OfficialWeatherAlert {
  firstSeenAtMs: number;
  lastSeenAtMs: number;
  status: "active" | "expired";
}

export interface PagasaFeedState {
  status: "idle" | "loading" | "ok" | "cors_blocked" | "error" | "offline";
  fetchedAtMs: number | null;
  endpoint: string;
  alerts: OfficialWeatherAlert[];
  message: string | null;
  transport: "native_android" | "browser_direct" | "cache" | "none";
}

export interface WeatherLayerState {
  animatedEffects: boolean;
  rainfallRadar: boolean;
  satelliteCloud: boolean;
  precipitationIntensity: boolean;
  cloudCoverage: boolean;
  temperature: boolean;
  windDirection: boolean;
  windSpeed: boolean;
  weatherAlerts: boolean;
}

export interface WeatherNotificationPrefs {
  enabled: boolean;
  monitoredMunicipalities: MunicipalityName[];
  rainAlert: boolean;
  heavyRainAlert: boolean;
  thunderstormAlert: boolean;
  cycloneAlert: boolean;
  strongWindAlert: boolean;
  significantChangeAlert: boolean;
  quietHoursEnabled?: boolean;
  quietStartHour?: number; // 0..23 Asia/Manila
  quietEndHour?: number; // 0..23 Asia/Manila
}

export type WeatherNotificationKind =
  | "rain_expected"
  | "heavy_rain"
  | "thunderstorm"
  | "tropical_cyclone"
  | "strong_wind"
  | "significant_change";

export interface WeatherNotificationItem {
  id: string;
  dedupeKey: string;
  createdAtMs: number;
  kind: WeatherNotificationKind;
  severity: WeatherSeverity;
  municipality: MunicipalityName | "Marinduque";
  title: string;
  message: string;
  authority: string;
  issuedAtIso: string | null;
  read: boolean;
}

export interface WeatherAdminAnnouncement {
  id: string;
  title: string;
  message: string;
  municipality: MunicipalityName | "All";
  createdAtMs: number;
  author: string;
  isOfficialWeather: false;
}

export type WeatherProviderName =
  | "Open-Meteo"
  | "Open-Meteo Solar"
  | "Open-Meteo Marine"
  | "Open-Meteo Air Quality"
  | "Open-Meteo Archive"
  | "RainViewer"
  | "NASA GIBS"
  | "NASA EONET"
  | "DOST-PAGASA";

export interface WeatherApiLogEntry {
  id: string;
  timestampMs: number;
  provider: WeatherProviderName;
  endpoint: string;
  ok: boolean;
  statusCode: number | null;
  durationMs: number;
  message: string;
  cached?: boolean;
}

export interface RouteWeatherSample {
  role: "origin" | "intermediate" | "destination";
  label: string;
  municipality: MunicipalityName | null;
  lat: number;
  lng: number;
  current: CurrentWeatherReading | null;
  etaForecast: HourlyForecastPoint | null;
  etaOffsetMin: number;
  fetchedAtMs: number | null;
  source: string;
}

export interface RouteWeatherAdvisory {
  id: string;
  severity: WeatherSeverity;
  titleEn: string;
  titleFil: string;
  detailEn: string;
  detailFil: string;
  basis: "current_model" | "forecast" | "official_advisory";
}

export interface RouteWeatherReport {
  routeKey: string;
  computedAtMs: number;
  etaMinutes: number;
  origin: RouteWeatherSample | null;
  intermediates: RouteWeatherSample[];
  destination: RouteWeatherSample | null;
  maxRainProbPct: number | null;
  maxPrecipMm: number | null;
  maxWindKmh: number | null;
  minVisibilityM: number | null;
  hasThunderstorm: boolean;
  matchingOfficialAlerts: OfficialWeatherAlert[];
  advisories: RouteWeatherAdvisory[];
  safetyTipsEn: string[];
  safetyTipsFil: string[];
  uncertaintyNoteEn: string;
  uncertaintyNoteFil: string;
  lastDataUpdateMs: number | null;
  isLoading: boolean;
  error: string | null;
}

export interface WeatherSelectionTarget {
  kind: "municipality" | "gps" | "point";
  municipality: MunicipalityName;
  label: string;
  lat: number;
  lng: number;
  barangayName?: string;
}

export interface MarineHourlyPoint {
  timeIso: string;
  timeMs: number;
  waveHeightM: number | null;
  wavePeriodSec: number | null;
  waveDirectionDeg: number | null;
  waveCompass: string | null;
}

export interface MarineDailyPoint {
  dateIso: string;
  waveHeightMaxM: number | null;
  wavePeriodMaxSec: number | null;
  waveDirectionDeg: number | null;
  waveCompass: string | null;
}

export interface MarineWeatherBundle {
  municipality: MunicipalityName;
  coastalZone: string;
  requestedLat: number;
  requestedLng: number;
  gridLat: number;
  gridLng: number;
  fetchedAtMs: number;
  observationTimeIso: string | null;
  source: "Open-Meteo Marine";
  dataKind: "modeled_estimate";
  current: {
    waveHeightM: number | null;
    waveDirectionDeg: number | null;
    waveCompass: string | null;
    wavePeriodSec: number | null;
    windWaveHeightM: number | null;
    swellWaveHeightM: number | null;
    seaSurfaceTempC: number | null;
    seaStateLabel: string;
    seaStateCode: number | null;
  } | null;
  hourly: MarineHourlyPoint[];
  daily: MarineDailyPoint[];
}

export interface AirQualityHourlyPoint {
  timeIso: string;
  timeMs: number;
  uvIndex: number | null;
  usAqi: number | null;
}

export interface AirQualityBundle {
  label: string;
  lat: number;
  lng: number;
  gridLat: number;
  gridLng: number;
  fetchedAtMs: number;
  observationTimeIso: string | null;
  source: "Open-Meteo Air Quality";
  dataKind: "modeled_estimate";
  usAqi: number | null;
  pm25UgM3: number | null;
  pm10UgM3: number | null;
  uvIndex: number | null;
  uvIndexClearSky: number | null;
  hourly: AirQualityHourlyPoint[];
}

export interface MonthlyClimateSummary {
  monthKey: string; // YYYY-MM
  year: number;
  month: number; // 1..12
  label: string; // e.g. "Jan"
  avgMaxC: number | null;
  avgMinC: number | null;
  avgMeanC: number | null;
  totalPrecipMm: number;
  rainyDays: number;
  sampleDays: number;
}

export interface HistoricalClimateBundle {
  municipality: MunicipalityName;
  lat: number;
  lng: number;
  gridLat: number;
  gridLng: number;
  startDate: string;
  endDate: string;
  fetchedAtMs: number;
  source: "Open-Meteo ERA5 Reanalysis";
  dataKind: "historical_reanalysis";
  monthly: MonthlyClimateSummary[];
  recent12TotalRainMm: number;
  prior12TotalRainMm: number | null;
  recent12AvgMeanC: number | null;
  prior12AvgMeanC: number | null;
  hottestDay: { date: string; maxC: number } | null;
  wettestDay: { date: string; precipMm: number } | null;
}

export interface CycloneTrackPoint {
  dateIso: string;
  timeMs: number;
  lat: number;
  lng: number;
  windKts: number | null;
  windKmh: number | null;
}

export interface TropicalCycloneItem {
  id: string;
  title: string;
  sourceAgency: string;
  sourceUrl: string;
  eonetUrl: string;
  categoryLabel: string;
  latestLat: number;
  latestLng: number;
  latestTimeIso: string;
  latestTimeMs: number;
  maxWindKts: number | null;
  maxWindKmh: number | null;
  movementCompass: string | null;
  movementKmh: number | null;
  distanceFromMarinduqueKm: number;
  inPar: boolean;
  inWestPac: boolean;
  track: CycloneTrackPoint[];
  dataKind: "official_advisory";
}

export interface CycloneFeedState {
  status: "idle" | "loading" | "ok" | "error" | "offline";
  fetchedAtMs: number | null;
  endpoint: string;
  storms: TropicalCycloneItem[];
  message: string | null;
}

export interface RainIntelligenceSummary {
  headlineEn: string;
  headlineFil: string;
  detailEn: string;
  detailFil: string;
  currentIntensityLabel: string;
  currentMm: number | null;
  currentProbPct: number | null;
  next6hAccumMm: number;
  next12hAccumMm: number;
  next24hAccumMm: number;
  peakWindowLabel: string | null;
  peakProbPct: number | null;
  peakHourlyMm: number | null;
  expectedPeriodLabelEn: string;
  expectedPeriodLabelFil: string;
  hasSufficientData: boolean;
}
