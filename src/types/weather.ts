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
  | "official_advisory";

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

export type WeatherSeverity = "none" | "info" | "advisory" | "watch" | "warning" | "emergency";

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

export interface WeatherApiLogEntry {
  id: string;
  timestampMs: number;
  provider: "Open-Meteo" | "RainViewer" | "DOST-PAGASA";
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
}
