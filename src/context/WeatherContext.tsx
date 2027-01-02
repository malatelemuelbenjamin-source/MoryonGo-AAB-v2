import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { STORAGE_KEYS } from "../constants/marinduque";
import { useAuth } from "./AuthContext";
import {
  deleteAdminAnnouncementRecord,
  loadAdminAnnouncementsData,
  saveAdminAnnouncementRecord
} from "../services/adminDataService";
import { mergeLoadedRecords } from "../utils/adminDataStore";
import {
  ENV_ANIMATION_CATALOG,
  type EnvironmentalAnimationId
} from "../services/environmentalAnimationEngine";
import {
  OPEN_METEO_ENDPOINT,
  RAINVIEWER_ENDPOINT,
  fetchAllSixMunicipalitiesWeather,
  fetchPagasaOfficialAlerts,
  fetchPointWeather,
  fetchRainViewerRadarMetadata
} from "../services/weatherService";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  WEATHER_CACHE_POLICY,
  buildRouteWeatherReport,
  computeWeatherFreshness,
  evaluateWeatherNotifications,
  findNearestMunicipalityDef,
  haversineKm,
  pickForecastForTimestamp,
  validateWeatherCoord
} from "../services/weatherValidation";
import {
  GIBS_HIMAWARI_LAYER,
  GIBS_HIMAWARI_MAX_ZOOM,
  buildRecentSatelliteDates,
  isInQuietHours
} from "../services/weatherAnalytics";
import {
  NASA_EONET_STORMS_ENDPOINT,
  NASA_GIBS_SATELLITE_ENDPOINT,
  OPEN_METEO_AIR_QUALITY_ENDPOINT,
  OPEN_METEO_ARCHIVE_ENDPOINT,
  OPEN_METEO_MARINE_ENDPOINT,
  fetchActiveTropicalCyclones,
  fetchAllSixMarineWeather,
  fetchMunicipalityHistoricalClimate,
  fetchPointAirQuality
} from "../services/weatherExtendedService";
import type {
  AirQualityBundle,
  AlertHistoryEntry,
  CycloneFeedState,
  HistoricalClimateBundle,
  LocationWeatherBundle,
  MarineWeatherBundle,
  MunicipalityName,
  PagasaFeedState,
  RainViewerRadarFrame,
  RainViewerRadarState,
  RouteWeatherReport,
  RouteWeatherSample,
  SatelliteImageryState,
  WeatherAdminAnnouncement,
  WeatherApiLogEntry,
  WeatherFreshness,
  WeatherLayerState,
  WeatherNotificationItem,
  WeatherNotificationPrefs,
  WeatherSelectionTarget
} from "../types/weather";
import {
  DEFAULT_SOLAR_VISION_PREFS,
  type SolarMunicipalityBundle,
  type SolarResolvedSample,
  type SolarVisionPrefs
} from "../types/solarVision";
import {
  OPEN_METEO_SOLAR_BASE,
  fetchAllSixMunicipalitiesSolar,
  fetchPointSolar
} from "../services/solarVisionService";
import { resolveSolarSample } from "../services/solarVisionValidation";
import { resolvePermissionSafeSolarCoords } from "../services/solarPositionEngine";
import {
  DEFAULT_HEAT_VISION_PREFS,
  type HeatVisionMeasurementMode,
  type HeatVisionPrefs,
  type HeatVisionResolvedSample,
  type HeatVisionTappedPoint,
  type HeatVisionThresholdsConfig
} from "../types/heatVision";
import {
  getHeatVisionThresholdsForMode,
  interpolateHeatVisionAtCoordinate,
  resolveHeatVisionSample
} from "../services/heatVisionEngine";
import { readJson, writeJson } from "../utils/storage";
import { useMoryon } from "./MoryonContext";

const DEFAULT_WEATHER_LAYERS: WeatherLayerState = {
  animatedEffects: true,
  rainfallRadar: false,
  satelliteCloud: false,
  precipitationIntensity: false,
  cloudCoverage: false,
  temperature: false,
  windDirection: false,
  windSpeed: false,
  weatherAlerts: true
};

export type EnvAnimationIntensity = "gentle" | "balanced" | "vivid";
export type EnvTourSpeed = "brisk" | "normal" | "relaxed";
const ENV_PREVIEW_TOUR_INTERVAL_MS = 4800;
const ENV_INTENSITY_STORAGE_KEY = "moryongo.envIntensity.v1";
const ENV_TOUR_SPEED_STORAGE_KEY = "moryongo.envTourSpeed.v1";

function resolveEnvIntensityScale(level: EnvAnimationIntensity): number {
  if (level === "gentle") return 0.72;
  if (level === "vivid") return 1.22;
  return 1.0;
}

function resolveEnvTourDurationMs(speed: EnvTourSpeed): number {
  if (speed === "brisk") return 3200;
  if (speed === "relaxed") return 7000;
  return ENV_PREVIEW_TOUR_INTERVAL_MS;
}

const DEFAULT_WEATHER_NOTIF_PREFS: WeatherNotificationPrefs = {
  enabled: true,
  monitoredMunicipalities: ["Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz"],
  rainAlert: true,
  heavyRainAlert: true,
  thunderstormAlert: true,
  cycloneAlert: true,
  strongWindAlert: true,
  significantChangeAlert: true,
  quietHoursEnabled: false,
  quietStartHour: 22,
  quietEndHour: 6
};

interface PersistedWeatherCache {
  savedAtMs: number;
  municipalities: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  pagasa?: {
    fetchedAtMs: number;
    alerts: PagasaFeedState["alerts"];
  };
}

function isValidMuniName(val: unknown): val is MunicipalityName {
  return (
    typeof val === "string" &&
    MARINDUQUE_MUNICIPALITY_COORDS.some((m) => m.name === val)
  );
}

interface WeatherContextValue {
  municipalityWeather: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  selectedTarget: WeatherSelectionTarget;
  selectMunicipality: (muni: MunicipalityName) => void;
  selectGpsWeather: () => void;
  inspectWeatherAtPoint: (lat: number, lng: number, label: string, openDashboard?: boolean) => Promise<void>;
  inspectBarangayWeather: (barangayName: string, municipality: MunicipalityName, lat: number, lng: number) => Promise<void>;
  activeBundle: LocationWeatherBundle | null;
  activeFreshness: WeatherFreshness;
  gpsPointWeather: LocationWeatherBundle | null;
  customPointWeather: LocationWeatherBundle | null;
  isLoadingMunicipalities: boolean;
  isLoadingPoint: boolean;
  lastMunicipalSyncMs: number | null;
  municipalError: string | null;
  radar: RainViewerRadarState;
  activeRadarFrame: RainViewerRadarFrame | null;
  setRadarFrameIndex: (idx: number) => void;
  toggleRadarPlayback: () => void;
  refreshRadarNow: () => Promise<void>;
  satellite: SatelliteImageryState;
  setSatelliteDate: (dateIso: string) => void;
  pagasa: PagasaFeedState;
  alertHistory: AlertHistoryEntry[];
  clearExpiredAlertHistory: () => void;
  cyclones: CycloneFeedState;
  loadCyclones: (force?: boolean) => Promise<void>;
  marineWeather: Partial<Record<MunicipalityName, MarineWeatherBundle>>;
  marineLoading: boolean;
  marineError: string | null;
  marineFetchedAtMs: number | null;
  loadMarineWeather: (force?: boolean) => Promise<void>;
  airQuality: AirQualityBundle | null;
  airQualityLoading: boolean;
  airQualityError: string | null;
  loadAirQualityForTarget: (force?: boolean) => Promise<void>;
  historicalClimate: Partial<Record<MunicipalityName, HistoricalClimateBundle>>;
  historicalLoading: boolean;
  historicalError: string | null;
  loadHistoricalClimate: (muni: MunicipalityName, force?: boolean) => Promise<void>;
  weatherLayers: WeatherLayerState;
  setWeatherLayer: (key: keyof WeatherLayerState, enabled: boolean) => void;
  clearOptionalWeatherLayers: () => void;
  activeWeatherLayerCount: number;
  envPreviewId: EnvironmentalAnimationId | null;
  setEnvPreviewId: (id: EnvironmentalAnimationId | null) => void;
  envPreviewTour: boolean;
  setEnvPreviewTour: (running: boolean) => void;
  stopEnvPreview: () => void;
  envIntensity: EnvAnimationIntensity;
  setEnvIntensity: (level: EnvAnimationIntensity) => void;
  envIntensityScale: number;
  envTourSpeed: EnvTourSpeed;
  setEnvTourSpeed: (speed: EnvTourSpeed) => void;
  envTourDurationMs: number;
  routeWeather: RouteWeatherReport | null;
  refreshAllWeather: (manual?: boolean) => Promise<void>;
  notifPrefs: WeatherNotificationPrefs;
  updateNotifPrefs: (patch: Partial<WeatherNotificationPrefs>) => void;
  notifications: WeatherNotificationItem[];
  unreadNotificationCount: number;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  adminAnnouncements: WeatherAdminAnnouncement[];
  addAdminAnnouncement: (title: string, message: string, municipality: MunicipalityName | "All") => void;
  deleteAdminAnnouncement: (id: string) => void;
  apiLogs: WeatherApiLogEntry[];
  clearApiLogs: () => void;
  solarBundles: Partial<Record<MunicipalityName, SolarMunicipalityBundle>>;
  solarGpsBundle: SolarMunicipalityBundle | null;
  solarPrefs: SolarVisionPrefs;
  solarLoading: boolean;
  solarError: string | null;
  solarLastSyncMs: number | null;
  solarMunicipalSamples: Partial<Record<MunicipalityName, SolarResolvedSample>>;
  activeSolarSample: SolarResolvedSample;
  solarUsingDeviceGps: boolean;
  setSolarVisionEnabled: (enabled: boolean) => void;
  setSolarVisionOpacity: (opacity: number) => void;
  setSolarVisionTimeIso: (timeIso: string | null) => void;
  setSolarVisionAutoHideAtNight: (autoHide: boolean) => void;
  setSolarVisionFocusTarget: (target: MunicipalityName | "gps") => void;
  refreshSolarVision: (force?: boolean) => Promise<void>;
  clearSolarVisionCache: () => void;
  heatVisionPrefs: HeatVisionPrefs;
  heatVisionThresholds: HeatVisionThresholdsConfig;
  heatVisionMunicipalSamples: Partial<Record<MunicipalityName, HeatVisionResolvedSample>>;
  activeHeatVisionSample: HeatVisionResolvedSample;
  heatVisionTappedPoint: HeatVisionTappedPoint | null;
  heatVisionUsingDeviceGps: boolean;
  heatVisionLoading: boolean;
  heatVisionError: string | null;
  heatVisionLastSyncMs: number | null;
  setHeatVisionEnabled: (enabled: boolean) => void;
  setHeatVisionOpacity: (opacity: number) => void;
  setHeatVisionTimeIso: (timeIso: string | null) => void;
  setHeatVisionMeasurementMode: (mode: HeatVisionMeasurementMode) => void;
  setHeatVisionFocusTarget: (target: MunicipalityName | "gps" | "tapped") => void;
  inspectHeatVisionAtPoint: (
    lat: number,
    lng: number,
    label: string,
    municipality?: MunicipalityName
  ) => void;
  clearHeatVisionTappedPoint: () => void;
  refreshHeatVision: (force?: boolean) => Promise<void>;
  providerEndpoints: {
    openMeteo: string;
    openMeteoSolar: string;
    rainViewer: string;
    pagasaCap: string;
    marine: string;
    airQuality: string;
    archive: string;
    gibsSatellite: string;
    nasaEonet: string;
  };
}

const WeatherContext = createContext<WeatherContextValue | null>(null);

export const WeatherProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    isOffline,
    userLiveTelemetry,
    gpsPermissionState,
    liveMeter,
    activePlan,
    originPoint,
    destinationPoint,
    driverProfile,
    monitorRole,
    openSubScreen,
    showToast
  } = useMoryon();

  const [envPreviewId, setEnvPreviewIdState] = useState<EnvironmentalAnimationId | null>(null);
  const [envPreviewTour, setEnvPreviewTour] = useState(false);
  const [envIntensity, setEnvIntensityState] = useState<EnvAnimationIntensity>(() => {
    const saved = readJson<string | null>(ENV_INTENSITY_STORAGE_KEY, null);
    return saved === "gentle" || saved === "vivid" ? saved : "balanced";
  });
  const [envTourSpeed, setEnvTourSpeedState] = useState<EnvTourSpeed>(() => {
    const saved = readJson<string | null>(ENV_TOUR_SPEED_STORAGE_KEY, null);
    return saved === "brisk" || saved === "relaxed" ? saved : "normal";
  });

  const setEnvIntensity = useCallback((level: EnvAnimationIntensity) => {
    setEnvIntensityState(level);
    writeJson(ENV_INTENSITY_STORAGE_KEY, level);
  }, []);

  const setEnvTourSpeed = useCallback((speed: EnvTourSpeed) => {
    setEnvTourSpeedState(speed);
    writeJson(ENV_TOUR_SPEED_STORAGE_KEY, speed);
  }, []);

  const envIntensityScale = useMemo(() => resolveEnvIntensityScale(envIntensity), [envIntensity]);
  const envTourDurationMs = useMemo(() => resolveEnvTourDurationMs(envTourSpeed), [envTourSpeed]);

  const setEnvPreviewId = useCallback((id: EnvironmentalAnimationId | null) => {
    setEnvPreviewIdState(id);
    if (id === null) {
      setEnvPreviewTour(false);
    }
  }, []);

  const stopEnvPreview = useCallback(() => {
    setEnvPreviewTour(false);
    setEnvPreviewIdState(null);
  }, []);

  // Single authoritative Auto-Tour interval (avoids double-stepping when MapScreen stays mounted)
  useEffect(() => {
    if (!envPreviewTour || !envPreviewId) return;
    const id = window.setInterval(() => {
      setEnvPreviewIdState((prev) => {
        if (!prev) return prev;
        const idx = ENV_ANIMATION_CATALOG.findIndex((item) => item.id === prev);
        const nextIdx = (Math.max(0, idx) + 1) % ENV_ANIMATION_CATALOG.length;
        return ENV_ANIMATION_CATALOG[nextIdx].id;
      });
    }, envTourDurationMs);
    return () => window.clearInterval(id);
  }, [envPreviewTour, envPreviewId, envTourDurationMs]);

  // Hydrate validated persisted cache immediately (honestly flagged `isFromCache: true`)
  const initialCache = useMemo(() => {
    const raw = readJson<PersistedWeatherCache | null>(STORAGE_KEYS.weatherCache, null);
    if (!raw || typeof raw !== "object" || !raw.municipalities) return null;
    const marked: Partial<Record<MunicipalityName, LocationWeatherBundle>> = {};
    for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
      const b = raw.municipalities[def.name];
      if (b && typeof b.fetchedAtMs === "number" && b.fetchedAtMs > 0) {
        marked[def.name] = { ...b, isFromCache: true };
      }
    }
    return {
      savedAtMs: typeof raw.savedAtMs === "number" ? raw.savedAtMs : 0,
      municipalities: marked,
      pagasa: raw.pagasa
    };
  }, []);

  const [municipalityWeather, setMunicipalityWeather] = useState<
    Partial<Record<MunicipalityName, LocationWeatherBundle>>
  >(() => initialCache?.municipalities ?? {});
  const municipalityWeatherRef = useRef(municipalityWeather);
  useEffect(() => {
    municipalityWeatherRef.current = municipalityWeather;
  }, [municipalityWeather]);

  const [lastMunicipalSyncMs, setLastMunicipalSyncMs] = useState<number | null>(() => {
    if (!initialCache) return null;
    const times = Object.values(initialCache.municipalities)
      .map((b) => b?.fetchedAtMs ?? 0)
      .filter((t) => t > 0);
    return times.length ? Math.max(...times) : null;
  });
  const [isLoadingMunicipalities, setIsLoadingMunicipalities] = useState(false);
  const [municipalError, setMunicipalError] = useState<string | null>(null);

  const [selectedTarget, setSelectedTarget] = useState<WeatherSelectionTarget>(() => {
    const saved = readJson<string>(STORAGE_KEYS.weatherSelectedMuni, "Boac");
    const muni: MunicipalityName = isValidMuniName(saved) ? saved : "Boac";
    const def = MARINDUQUE_MUNICIPALITY_COORDS.find((m) => m.name === muni) ?? MARINDUQUE_MUNICIPALITY_COORDS[0];
    return {
      kind: "municipality",
      municipality: def.name,
      label: `${def.name}, Marinduque`,
      lat: def.lat,
      lng: def.lng
    };
  });

  const [gpsPointWeather, setGpsPointWeather] = useState<LocationWeatherBundle | null>(null);
  const [customPointWeather, setCustomPointWeather] = useState<LocationWeatherBundle | null>(null);
  const [isLoadingPoint, setIsLoadingPoint] = useState(false);

  const [weatherLayers, setWeatherLayersState] = useState<WeatherLayerState>(() => {
    const stored = readJson<Partial<WeatherLayerState> | null>(STORAGE_KEYS.weatherLayers, null);
    return { ...DEFAULT_WEATHER_LAYERS, ...(stored || {}) };
  });

  const [radar, setRadar] = useState<RainViewerRadarState>({
    host: null,
    generatedSec: null,
    fetchedAtMs: null,
    pastFrames: [],
    activeFrameIndex: 0,
    playing: false,
    maxZoom: WEATHER_CACHE_POLICY.rainViewerMaxZoom,
    colorScheme: WEATHER_CACHE_POLICY.rainViewerColorScheme,
    status: "idle",
    error: null
  });

  const [pagasa, setPagasa] = useState<PagasaFeedState>(() => ({
    status: initialCache?.pagasa?.alerts?.length ? "ok" : "idle",
    fetchedAtMs: initialCache?.pagasa?.fetchedAtMs ?? null,
    endpoint: PAGASA_OFFICIAL_URLS.capFeed,
    alerts: initialCache?.pagasa?.alerts ?? [],
    message: null,
    transport: initialCache?.pagasa?.alerts?.length ? "cache" : "none"
  }));
  const pagasaRef = useRef(pagasa);
  useEffect(() => {
    pagasaRef.current = pagasa;
  }, [pagasa]);

  const [notifPrefs, setNotifPrefs] = useState<WeatherNotificationPrefs>(() => {
    const saved = readJson<Partial<WeatherNotificationPrefs> | null>(STORAGE_KEYS.weatherNotifPrefs, null);
    return {
      ...DEFAULT_WEATHER_NOTIF_PREFS,
      ...(saved || {}),
      monitoredMunicipalities: Array.isArray(saved?.monitoredMunicipalities)
        ? saved.monitoredMunicipalities.filter(isValidMuniName)
        : DEFAULT_WEATHER_NOTIF_PREFS.monitoredMunicipalities
    };
  });
  const notifPrefsRef = useRef(notifPrefs);
  useEffect(() => {
    notifPrefsRef.current = notifPrefs;
  }, [notifPrefs]);

  const [notifications, setNotifications] = useState<WeatherNotificationItem[]>(() => {
    const saved = readJson<WeatherNotificationItem[]>(STORAGE_KEYS.weatherNotifications, []);
    return Array.isArray(saved) ? saved.slice(0, 60) : [];
  });
  const notificationsRef = useRef(notifications);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const { user: authUser, isAdmin } = useAuth();
  const authUid = authUser?.uid ?? null;
  const authVerified = Boolean(authUser?.emailVerified);
  const [adminAnnouncements, setAdminAnnouncements] = useState<WeatherAdminAnnouncement[]>([]);

  // Admin announcements sync through Firestore (adminAnnouncements) so they
  // appear on every device. Legacy on-device notices migrate once for admins.
  useEffect(() => {
    if (!authUid) {
      setAdminAnnouncements([]);
      return;
    }
    if (!authVerified) return;
    let active = true;
    void loadAdminAnnouncementsData(isAdmin)
      .then((items) => {
        if (!active) return;
        setAdminAnnouncements((prev) => mergeLoadedRecords(prev, items).slice(0, 40));
      })
      .catch(() => {
        // Keep the current list; data loads again on the next sign-in.
      });
    return () => {
      active = false;
    };
  }, [authUid, authVerified, isAdmin]);

  const [satellite, setSatellite] = useState<SatelliteImageryState>(() => ({
    provider: "NASA GIBS / JMA Himawari-9",
    layerId: GIBS_HIMAWARI_LAYER,
    selectedDateIso: "default",
    availableDates: buildRecentSatelliteDates(Date.now(), 5),
    maxZoom: GIBS_HIMAWARI_MAX_ZOOM,
    opacity: 0.48
  }));

  const [alertHistory, setAlertHistory] = useState<AlertHistoryEntry[]>(() => {
    const saved = readJson<AlertHistoryEntry[]>(STORAGE_KEYS.weatherAlertHistory, []);
    return Array.isArray(saved) ? saved.slice(0, 60) : [];
  });

  const [cyclones, setCyclones] = useState<CycloneFeedState>({
    status: "idle",
    fetchedAtMs: null,
    endpoint: NASA_EONET_STORMS_ENDPOINT,
    storms: [],
    message: null
  });

  const [marineWeather, setMarineWeather] = useState<
    Partial<Record<MunicipalityName, MarineWeatherBundle>>
  >({});
  const [marineLoading, setMarineLoading] = useState(false);
  const [marineError, setMarineError] = useState<string | null>(null);
  const [marineFetchedAtMs, setMarineFetchedAtMs] = useState<number | null>(null);

  const [airQuality, setAirQuality] = useState<AirQualityBundle | null>(null);
  const [airQualityLoading, setAirQualityLoading] = useState(false);
  const [airQualityError, setAirQualityError] = useState<string | null>(null);

  const [historicalClimate, setHistoricalClimate] = useState<
    Partial<Record<MunicipalityName, HistoricalClimateBundle>>
  >({});
  const [historicalLoading, setHistoricalLoading] = useState(false);
  const [historicalError, setHistoricalError] = useState<string | null>(null);

  const initialSolarCache = useMemo(() => {
    const raw = readJson<{
      savedAtMs?: number;
      municipalities?: Partial<Record<MunicipalityName, SolarMunicipalityBundle>>;
    } | null>(STORAGE_KEYS.solarVisionCache, null);
    if (!raw || typeof raw !== "object" || !raw.municipalities) return null;
    const marked: Partial<Record<MunicipalityName, SolarMunicipalityBundle>> = {};
    for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
      const b = raw.municipalities[def.name];
      if (b && typeof b.fetchedAtMs === "number" && b.fetchedAtMs > 0) {
        marked[def.name] = { ...b, isFromCache: true };
      }
    }
    return marked;
  }, []);

  const [solarBundles, setSolarBundles] = useState<
    Partial<Record<MunicipalityName, SolarMunicipalityBundle>>
  >(() => initialSolarCache ?? {});
  const solarBundlesRef = useRef(solarBundles);
  useEffect(() => {
    solarBundlesRef.current = solarBundles;
  }, [solarBundles]);

  const [solarGpsBundle, setSolarGpsBundle] = useState<SolarMunicipalityBundle | null>(null);
  const [solarLoading, setSolarLoading] = useState(false);
  const [solarError, setSolarError] = useState<string | null>(null);
  const [solarLastSyncMs, setSolarLastSyncMs] = useState<number | null>(() => {
    if (!initialSolarCache) return null;
    const times = Object.values(initialSolarCache)
      .map((b) => b?.fetchedAtMs ?? 0)
      .filter((t) => t > 0);
    return times.length ? Math.max(...times) : null;
  });
  const [solarPrefs, setSolarPrefs] = useState<SolarVisionPrefs>(() => {
    const saved = readJson<Partial<SolarVisionPrefs> | null>(STORAGE_KEYS.solarVisionPrefs, null);
    return {
      ...DEFAULT_SOLAR_VISION_PREFS,
      ...(saved || {}),
      opacity:
        typeof saved?.opacity === "number" && Number.isFinite(saved.opacity)
          ? Math.max(0.15, Math.min(0.85, saved.opacity))
          : DEFAULT_SOLAR_VISION_PREFS.opacity,
      focusTarget:
        saved?.focusTarget === "gps" || isValidMuniName(saved?.focusTarget)
          ? saved.focusTarget
          : DEFAULT_SOLAR_VISION_PREFS.focusTarget
    };
  });
  const lastSolarGpsFetchRef = useRef<{ lat: number; lng: number; atMs: number } | null>(null);

  const [heatVisionPrefs, setHeatVisionPrefs] = useState<HeatVisionPrefs>(() => {
    const saved = readJson<Partial<HeatVisionPrefs> | null>(STORAGE_KEYS.heatVisionPrefs, null);
    return {
      ...DEFAULT_HEAT_VISION_PREFS,
      ...(saved || {}),
      // Never restore an expired scrubbed timestamp across cold sessions
      selectedTimeIso: null,
      opacity:
        typeof saved?.opacity === "number" && Number.isFinite(saved.opacity)
          ? Math.max(0.15, Math.min(0.85, saved.opacity))
          : DEFAULT_HEAT_VISION_PREFS.opacity,
      measurementMode:
        saved?.measurementMode === "heat_index" ? "heat_index" : "air_temperature",
      focusTarget:
        saved?.focusTarget === "gps" || isValidMuniName(saved?.focusTarget)
          ? saved.focusTarget
          : DEFAULT_HEAT_VISION_PREFS.focusTarget
    };
  });
  const [heatVisionTappedPoint, setHeatVisionTappedPoint] =
    useState<HeatVisionTappedPoint | null>(null);

  const [apiLogs, setApiLogs] = useState<WeatherApiLogEntry[]>([]);
  const [routeWeather, setRouteWeather] = useState<RouteWeatherReport | null>(null);
  const lastManualRefreshRef = useRef<number>(0);
  const lastGpsFetchCoordRef = useRef<{ lat: number; lng: number; atMs: number } | null>(null);
  const isOfflineRef = useRef(isOffline);
  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  const appendLog = useCallback((entry: WeatherApiLogEntry | null) => {
    if (!entry) return;
    setApiLogs((prev) => [entry, ...prev].slice(0, 80));
  }, []);

  const persistCache = useCallback(
    (
      nextMunis: Partial<Record<MunicipalityName, LocationWeatherBundle>>,
      nextPagasa?: { fetchedAtMs: number; alerts: PagasaFeedState["alerts"] }
    ) => {
      const payload: PersistedWeatherCache = {
        savedAtMs: Date.now(),
        municipalities: nextMunis,
        pagasa:
          nextPagasa ??
          (pagasaRef.current.fetchedAtMs
            ? { fetchedAtMs: pagasaRef.current.fetchedAtMs, alerts: pagasaRef.current.alerts }
            : undefined)
      };
      writeJson(STORAGE_KEYS.weatherCache, payload);
    },
    []
  );

  const runNotificationCheck = useCallback(
    (
      prevBundles: Partial<Record<MunicipalityName, LocationWeatherBundle>>,
      nextBundles: Partial<Record<MunicipalityName, LocationWeatherBundle>>,
      alerts: PagasaFeedState["alerts"]
    ) => {
      const existingKeys = new Set(notificationsRef.current.map((n) => n.dedupeKey));
      const created = evaluateWeatherNotifications({
        prevBundles,
        nextBundles,
        officialAlerts: alerts,
        prefs: notifPrefsRef.current,
        existingDedupeKeys: existingKeys
      });
      if (!created.length) return;
      const nowMs = Date.now();
      const quiet = isInQuietHours(notifPrefsRef.current, nowMs);
      const allowed = quiet
        ? created.filter((n) => n.severity === "emergency" || n.kind === "tropical_cyclone")
        : created;
      if (!allowed.length) return;
      const merged = [...allowed, ...notificationsRef.current].slice(0, 60);
      notificationsRef.current = merged;
      setNotifications(merged);
      writeJson(STORAGE_KEYS.weatherNotifications, merged);
      const urgent = allowed.find(
        (n) => n.severity === "emergency" || n.severity === "warning"
      );
      if (urgent && (!quiet || urgent.severity === "emergency")) {
        showToast(`⚠️ ${urgent.title}`);
      }
    },
    [showToast]
  );

  const syncAlertHistory = useCallback((activeAlerts: PagasaFeedState["alerts"], nowMs: number) => {
    setAlertHistory((prev) => {
      const activeIds = new Set(activeAlerts.map((a) => a.id));
      const map = new Map<string, AlertHistoryEntry>();
      for (const old of prev) {
        const expMs = old.expiresAtIso ? Date.parse(old.expiresAtIso) : NaN;
        const expired = !activeIds.has(old.id) || (Number.isFinite(expMs) && expMs < nowMs);
        map.set(old.id, { ...old, status: expired ? "expired" : "active" });
      }
      for (const a of activeAlerts) {
        const existing = map.get(a.id);
        map.set(a.id, {
          ...a,
          firstSeenAtMs: existing?.firstSeenAtMs ?? nowMs,
          lastSeenAtMs: nowMs,
          status: "active"
        });
      }
      const next = Array.from(map.values())
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === "active" ? -1 : 1;
          return (b.issuedAtMs ?? b.lastSeenAtMs) - (a.issuedAtMs ?? a.lastSeenAtMs);
        })
        .slice(0, 60);
      writeJson(STORAGE_KEYS.weatherAlertHistory, next);
      return next;
    });
  }, []);

  const clearExpiredAlertHistory = useCallback(() => {
    setAlertHistory((prev) => {
      const next = prev.filter((a) => a.status === "active");
      writeJson(STORAGE_KEYS.weatherAlertHistory, next);
      return next;
    });
    showToast("Cleared expired alert history");
  }, [showToast]);

  const setSatelliteDate = useCallback((dateIso: string) => {
    const clean = dateIso.trim();
    if (clean !== "default" && !/^\d{4}-\d{2}-\d{2}$/.test(clean)) return;
    setSatellite((prev) => ({ ...prev, selectedDateIso: clean }));
  }, []);

  const loadMarineWeather = useCallback(
    async (force = false) => {
      if (isOfflineRef.current) {
        setMarineError("Offline — marine wave forecasts require internet connection");
        return;
      }
      setMarineLoading(true);
      setMarineError(null);
      const res = await fetchAllSixMarineWeather(force);
      appendLog(res.log);
      if (res.ok) {
        setMarineWeather((prev) => ({ ...prev, ...res.bundles }));
        setMarineFetchedAtMs(res.fetchedAtMs);
        setMarineError(null);
      } else {
        setMarineError(res.error || "Marine wave data unavailable");
      }
      setMarineLoading(false);
    },
    [appendLog]
  );

  const selectedTargetRef = useRef(selectedTarget);
  useEffect(() => {
    selectedTargetRef.current = selectedTarget;
  }, [selectedTarget]);

  const loadAirQualityForTarget = useCallback(
    async (force = false) => {
      if (isOfflineRef.current) {
        setAirQualityError("Offline — air quality & live UV index require internet");
        return;
      }
      const tgt = selectedTargetRef.current;
      setAirQualityLoading(true);
      setAirQualityError(null);
      const res = await fetchPointAirQuality(tgt.lat, tgt.lng, tgt.label, force);
      appendLog(res.log);
      if (res.bundle) {
        setAirQuality(res.bundle);
      }
      if (!res.ok) {
        setAirQualityError(res.error || "Air quality data unavailable");
      }
      setAirQualityLoading(false);
    },
    [appendLog]
  );

  const loadHistoricalClimate = useCallback(
    async (muni: MunicipalityName, force = false) => {
      if (isOfflineRef.current) {
        setHistoricalError("Offline — ERA5 historical reanalysis requires internet");
        return;
      }
      setHistoricalLoading(true);
      setHistoricalError(null);
      const res = await fetchMunicipalityHistoricalClimate(muni, force);
      appendLog(res.log);
      if (res.bundle) {
        setHistoricalClimate((prev) => ({ ...prev, [muni]: res.bundle! }));
      }
      if (!res.ok) {
        setHistoricalError(res.error || "Historical climate data unavailable");
      }
      setHistoricalLoading(false);
    },
    [appendLog]
  );

  const loadCyclones = useCallback(
    async (force = false) => {
      if (isOfflineRef.current) {
        setCyclones((prev) => ({
          ...prev,
          status: prev.storms.length ? "ok" : "offline",
          message: "Offline — unable to refresh NASA EONET severe storm tracks."
        }));
        return;
      }
      setCyclones((prev) => ({ ...prev, status: "loading", message: null }));
      const res = await fetchActiveTropicalCyclones(force);
      appendLog(res.log);
      if (res.ok) {
        const parCount = res.storms.filter((s) => s.inPar).length;
        setCyclones({
          status: "ok",
          fetchedAtMs: res.fetchedAtMs,
          endpoint: NASA_EONET_STORMS_ENDPOINT,
          storms: res.storms,
          message:
            parCount > 0
              ? `${parCount} active cyclone(s) tracked inside the Philippine Area of Responsibility (PAR). Verify official PAGASA bulletins.`
              : "No active tropical cyclone currently tracked inside the Philippine Area of Responsibility (PAR)."
        });
      } else {
        setCyclones((prev) => ({
          ...prev,
          status: "error",
          message: res.error || "Unable to load NASA EONET severe storm feed."
        }));
      }
    },
    [appendLog]
  );

  const refreshRadarNow = useCallback(async () => {
    if (isOfflineRef.current) {
      setRadar((prev) => ({
        ...prev,
        status: prev.pastFrames.length ? "ok" : "offline",
        error: "Offline — radar tiles require internet connection"
      }));
      return;
    }
    setRadar((prev) => ({ ...prev, status: "loading", error: null }));
    const res = await fetchRainViewerRadarMetadata();
    appendLog(res.log);
    if (res.ok && res.host && res.pastFrames.length) {
      setRadar((prev) => ({
        ...prev,
        host: res.host,
        generatedSec: res.generatedSec,
        fetchedAtMs: res.fetchedAtMs,
        pastFrames: res.pastFrames,
        activeFrameIndex: res.pastFrames.length - 1, // Latest real observed frame
        status: "ok",
        error: null
      }));
    } else {
      setRadar((prev) => ({
        ...prev,
        status: prev.pastFrames.length ? "ok" : "error",
        error: res.error || "RainViewer radar unavailable"
      }));
    }
  }, [appendLog]);

  const refreshAllWeather = useCallback(
    async (manual = false) => {
      const nowMs = Date.now();
      if (manual) {
        const elapsed = nowMs - lastManualRefreshRef.current;
        if (elapsed < WEATHER_CACHE_POLICY.manualRefreshCooldownMs) {
          const waitSec = Math.ceil((WEATHER_CACHE_POLICY.manualRefreshCooldownMs - elapsed) / 1000);
          showToast(`Weather refreshed recently — retry in ${waitSec}s`);
          return;
        }
        lastManualRefreshRef.current = nowMs;
      }

      if (isOfflineRef.current) {
        setMunicipalError("Offline — showing last cached weather data where available");
        setPagasa((prev) => ({
          ...prev,
          status: prev.alerts.length ? "ok" : "offline",
          message: "Offline — unable to refresh official DOST-PAGASA feed."
        }));
        if (manual) showToast("Offline — displaying cached weather");
        return;
      }

      setIsLoadingMunicipalities(true);
      setMunicipalError(null);
      setPagasa((prev) => ({ ...prev, status: "loading" }));

      const [sixRes, pagasaRes] = await Promise.all([
        fetchAllSixMunicipalitiesWeather(),
        fetchPagasaOfficialAlerts()
      ]);
      appendLog(sixRes.log);
      appendLog(pagasaRes.log);

      const prevMunis = municipalityWeatherRef.current;
      let mergedMunis = prevMunis;
      if (sixRes.ok) {
        mergedMunis = { ...prevMunis, ...sixRes.bundles };
        municipalityWeatherRef.current = mergedMunis;
        setMunicipalityWeather(mergedMunis);
        setLastMunicipalSyncMs(sixRes.fetchedAtMs);
        setMunicipalError(null);
      } else {
        setMunicipalError(sixRes.error || "Weather provider unavailable");
      }

      const nextPagasa: PagasaFeedState =
        pagasaRes.status === "ok"
          ? {
              status: "ok",
              fetchedAtMs: pagasaRes.fetchedAtMs,
              endpoint: PAGASA_OFFICIAL_URLS.capFeed,
              alerts: pagasaRes.alerts,
              message: pagasaRes.message,
              transport: pagasaRes.transport
            }
          : {
              ...pagasaRef.current,
              status: pagasaRes.status,
              endpoint: PAGASA_OFFICIAL_URLS.capFeed,
              message: pagasaRes.message,
              transport: pagasaRes.transport
            };
      pagasaRef.current = nextPagasa;
      setPagasa(nextPagasa);

      if (pagasaRes.status === "ok") {
        syncAlertHistory(pagasaRes.alerts, pagasaRes.fetchedAtMs);
      }

      if (sixRes.ok || pagasaRes.status === "ok") {
        persistCache(
          mergedMunis,
          pagasaRes.status === "ok"
            ? { fetchedAtMs: pagasaRes.fetchedAtMs, alerts: pagasaRes.alerts }
            : undefined
        );
        runNotificationCheck(prevMunis, mergedMunis, nextPagasa.alerts);
      }

      if (weatherLayers.rainfallRadar) {
        await refreshRadarNow();
      }

      setIsLoadingMunicipalities(false);
      if (manual) {
        showToast(
          sixRes.ok
            ? "Updated weather for all 6 Marinduque municipalities"
            : "Weather refresh failed — showing cached data"
        );
      }
    },
    [appendLog, persistCache, refreshRadarNow, runNotificationCheck, showToast, syncAlertHistory, weatherLayers.rainfallRadar]
  );

  // Initial fetch (uses fresh cache if < 10 min old) + 10-minute auto-refresh only while visible & online
  useEffect(() => {
    const cacheAge = lastMunicipalSyncMs ? Date.now() - lastMunicipalSyncMs : Infinity;
    const hasAllSix = MARINDUQUE_MUNICIPALITY_COORDS.every((m) => Boolean(municipalityWeatherRef.current[m.name]));
    if (!hasAllSix || cacheAge >= WEATHER_CACHE_POLICY.openMeteoTtlMs) {
      const defer = window.setTimeout(() => {
        void refreshAllWeather(false);
      }, 350);
      return () => window.clearTimeout(defer);
    }
    return undefined;
    // Run only once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (isOfflineRef.current) return;
      void refreshAllWeather(false);
    }, WEATHER_CACHE_POLICY.openMeteoTtlMs);

    const onOnline = () => {
      void refreshAllWeather(false);
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
    };
  }, [refreshAllWeather]);

  // Load RainViewer radar metadata lazily when the user enables the Rainfall Radar layer + 5-min auto-refresh
  useEffect(() => {
    if (!weatherLayers.rainfallRadar) {
      setRadar((prev) => (prev.playing ? { ...prev, playing: false } : prev));
      return;
    }
    const age = radar.fetchedAtMs ? Date.now() - radar.fetchedAtMs : Infinity;
    if (radar.pastFrames.length === 0 || age >= WEATHER_CACHE_POLICY.rainViewerTtlMs) {
      void refreshRadarNow();
    }
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (isOfflineRef.current) return;
      void refreshRadarNow();
    }, WEATHER_CACHE_POLICY.rainViewerTtlMs);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weatherLayers.rainfallRadar]);

  // Lightweight radar frame playback loop (only when layer on, playing, and page visible)
  useEffect(() => {
    if (!weatherLayers.rainfallRadar || !radar.playing || radar.pastFrames.length < 2) return;
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setRadar((prev) => {
        if (prev.pastFrames.length < 2) return prev;
        return {
          ...prev,
          activeFrameIndex: (prev.activeFrameIndex + 1) % prev.pastFrames.length
        };
      });
    }, 950);
    return () => window.clearInterval(id);
  }, [weatherLayers.rainfallRadar, radar.playing, radar.pastFrames.length]);

  // Track real live device GPS coordinates for location-specific weather (debounced by 1.2 km / 10 min)
  const activeGpsLat =
    liveMeter.status !== "idle" && liveMeter.lastFixMs > 0
      ? liveMeter.rawLocation?.latitude ?? liveMeter.displayLocation?.lat ?? null
      : userLiveTelemetry.watching && userLiveTelemetry.hasRealFix
        ? userLiveTelemetry.rawLocation?.latitude ?? userLiveTelemetry.displayLocation?.lat ?? null
        : null;
  const activeGpsLng =
    liveMeter.status !== "idle" && liveMeter.lastFixMs > 0
      ? liveMeter.rawLocation?.longitude ?? liveMeter.displayLocation?.lng ?? null
      : userLiveTelemetry.watching && userLiveTelemetry.hasRealFix
        ? userLiveTelemetry.rawLocation?.longitude ?? userLiveTelemetry.displayLocation?.lng ?? null
        : null;
  const activeGpsAreaLabel =
    liveMeter.status !== "idle" && liveMeter.lastFixMs > 0
      ? liveMeter.areaContext?.label || "My GPS Location"
      : userLiveTelemetry.watching && userLiveTelemetry.hasRealFix
        ? userLiveTelemetry.areaContext?.label || "My GPS Location"
        : null;

  useEffect(() => {
    if (activeGpsLat === null || activeGpsLng === null) return;
    if (!validateWeatherCoord(activeGpsLat, activeGpsLng).valid) return;
    if (isOfflineRef.current) return;
    const prev = lastGpsFetchCoordRef.current;
    const nowMs = Date.now();
    if (
      prev &&
      haversineKm(prev.lat, prev.lng, activeGpsLat, activeGpsLng) < 1.2 &&
      nowMs - prev.atMs < WEATHER_CACHE_POLICY.pointTtlMs
    ) {
      return;
    }
    lastGpsFetchCoordRef.current = { lat: activeGpsLat, lng: activeGpsLng, atMs: nowMs };
    const nearMuni = findNearestMunicipalityDef(activeGpsLat, activeGpsLng);
    let cancelled = false;
    void fetchPointWeather(
      activeGpsLat,
      activeGpsLng,
      activeGpsAreaLabel || `Near ${nearMuni.name}`,
      nearMuni.name
    ).then((res) => {
      if (cancelled) return;
      appendLog(res.log);
      if (res.bundle) setGpsPointWeather(res.bundle);
    });
    return () => {
      cancelled = true;
    };
  }, [activeGpsLat, activeGpsLng, activeGpsAreaLabel, appendLog]);

  const refreshSolarVision = useCallback(
    async (force = false) => {
      if (isOfflineRef.current) {
        setSolarError(
          Object.keys(solarBundlesRef.current).length > 0
            ? "Offline — displaying previously cached solar radiation data"
            : "Offline — solar radiation data unavailable"
        );
        return;
      }
      const existingTimes = Object.values(solarBundlesRef.current)
        .map((b) => b?.fetchedAtMs ?? 0)
        .filter((t) => t > 0);
      const newestMs = existingTimes.length ? Math.max(...existingTimes) : 0;
      if (!force && newestMs > 0 && Date.now() - newestMs < WEATHER_CACHE_POLICY.openMeteoTtlMs) {
        return;
      }
      setSolarLoading(true);
      setSolarError(null);
      const res = await fetchAllSixMunicipalitiesSolar(appendLog);
      if (Object.keys(res.bundles).length > 0) {
        setSolarBundles((prev) => {
          const next = { ...prev, ...res.bundles };
          writeJson(STORAGE_KEYS.solarVisionCache, {
            savedAtMs: Date.now(),
            municipalities: next
          });
          return next;
        });
        setSolarLastSyncMs(Date.now());
        setSolarError(res.error);
      } else {
        setSolarError(res.error || "Solar irradiance data unavailable");
      }
      setSolarLoading(false);
    },
    [appendLog]
  );

  // Lazy load + 10-min auto-refresh while SolarVision layer is enabled and visible
  useEffect(() => {
    if (!solarPrefs.enabled) return;
    void refreshSolarVision(false);
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (isOfflineRef.current) return;
      void refreshSolarVision(false);
    }, WEATHER_CACHE_POLICY.openMeteoTtlMs);
    return () => window.clearInterval(id);
  }, [solarPrefs.enabled, refreshSolarVision]);

  // Permission-safe GPS point solar lookup ONLY when permission granted + real fix + enabled
  const solarGpsCoords = useMemo(
    () =>
      resolvePermissionSafeSolarCoords({
        gpsPermissionState,
        userLat: activeGpsLat,
        userLng: activeGpsLng,
        fallbackLat: MARINDUQUE_MUNICIPALITY_COORDS[0].lat,
        fallbackLng: MARINDUQUE_MUNICIPALITY_COORDS[0].lng
      }),
    [gpsPermissionState, activeGpsLat, activeGpsLng]
  );

  useEffect(() => {
    if (!solarPrefs.enabled || !solarGpsCoords.usingDeviceGps) return;
    if (isOfflineRef.current) return;
    const prev = lastSolarGpsFetchRef.current;
    const nowMs = Date.now();
    if (
      prev &&
      haversineKm(prev.lat, prev.lng, solarGpsCoords.lat, solarGpsCoords.lng) < 1.2 &&
      nowMs - prev.atMs < WEATHER_CACHE_POLICY.pointTtlMs
    ) {
      return;
    }
    lastSolarGpsFetchRef.current = { lat: solarGpsCoords.lat, lng: solarGpsCoords.lng, atMs: nowMs };
    let cancelled = false;
    void fetchPointSolar(
      solarGpsCoords.lat,
      solarGpsCoords.lng,
      activeGpsAreaLabel || "My GPS Location",
      appendLog
    )
      .then((bundle) => {
        if (!cancelled) setSolarGpsBundle(bundle);
      })
      .catch(() => {
        // Non-fatal: activeSolarSample cleanly falls back to nearest municipality NWP cell or unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [
    solarPrefs.enabled,
    solarGpsCoords.usingDeviceGps,
    solarGpsCoords.lat,
    solarGpsCoords.lng,
    activeGpsAreaLabel,
    appendLog
  ]);

  const updateSolarPrefs = useCallback((patch: Partial<SolarVisionPrefs>) => {
    setSolarPrefs((prev) => {
      const next: SolarVisionPrefs = {
        ...prev,
        ...patch,
        opacity:
          typeof patch.opacity === "number"
            ? Math.max(0.15, Math.min(0.85, patch.opacity))
            : prev.opacity
      };
      writeJson(STORAGE_KEYS.solarVisionPrefs, next);
      return next;
    });
  }, []);

  const setSolarVisionEnabled = useCallback(
    (enabled: boolean) => {
      updateSolarPrefs({ enabled });
    },
    [updateSolarPrefs]
  );

  const setSolarVisionOpacity = useCallback(
    (opacity: number) => {
      updateSolarPrefs({ opacity });
    },
    [updateSolarPrefs]
  );

  const setSolarVisionTimeIso = useCallback(
    (selectedTimeIso: string | null) => {
      updateSolarPrefs({ selectedTimeIso });
    },
    [updateSolarPrefs]
  );

  const setSolarVisionAutoHideAtNight = useCallback(
    (autoHideAtNight: boolean) => {
      updateSolarPrefs({ autoHideAtNight });
    },
    [updateSolarPrefs]
  );

  const setSolarVisionFocusTarget = useCallback(
    (focusTarget: MunicipalityName | "gps") => {
      if (focusTarget === "gps" && !solarGpsCoords.usingDeviceGps) {
        showToast("Grant location permission & start Live GPS to view device-position solar data");
        return;
      }
      updateSolarPrefs({ focusTarget });
    },
    [solarGpsCoords.usingDeviceGps, updateSolarPrefs, showToast]
  );

  const clearSolarVisionCache = useCallback(() => {
    setSolarBundles({});
    setSolarGpsBundle(null);
    setSolarLastSyncMs(null);
    setSolarError(null);
    lastSolarGpsFetchRef.current = null;
    writeJson(STORAGE_KEYS.solarVisionCache, null);
    showToast("Cleared cached SolarVision radiation data");
  }, [showToast]);

  const [solarNowBucket, setSolarNowBucket] = useState<number>(() => Math.floor(Date.now() / 60_000));

  useEffect(() => {
    const id = window.setInterval(() => {
      setSolarNowBucket(Math.floor(Date.now() / 60_000));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const solarMunicipalSamples = useMemo(() => {
    const nowMs = solarNowBucket * 60_000;
    const out: Partial<Record<MunicipalityName, SolarResolvedSample>> = {};
    for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
      out[def.name] = resolveSolarSample({
        bundle: solarBundles[def.name],
        weatherBundle: municipalityWeather[def.name],
        selectedTimeIso: solarPrefs.selectedTimeIso,
        nowMs,
        fallbackCoord: { municipality: def.name, lat: def.lat, lng: def.lng }
      });
    }
    return out;
  }, [solarBundles, municipalityWeather, solarPrefs.selectedTimeIso, solarNowBucket]);

  const activeSolarSample = useMemo<SolarResolvedSample>(() => {
    const nowMs = solarNowBucket * 60_000;
    if (solarPrefs.focusTarget === "gps" && solarGpsCoords.usingDeviceGps) {
      const nearest = findNearestMunicipalityDef(solarGpsCoords.lat, solarGpsCoords.lng);
      const bundle = solarGpsBundle ?? solarBundles[nearest.name];
      return resolveSolarSample({
        bundle,
        weatherBundle: gpsPointWeather ?? municipalityWeather[nearest.name],
        selectedTimeIso: solarPrefs.selectedTimeIso,
        nowMs,
        fallbackCoord: {
          municipality: nearest.name,
          lat: solarGpsCoords.lat,
          lng: solarGpsCoords.lng
        }
      });
    }
    const targetMuni: MunicipalityName =
      solarPrefs.focusTarget !== "gps" ? solarPrefs.focusTarget : selectedTarget.municipality;
    return (
      solarMunicipalSamples[targetMuni] ??
      resolveSolarSample({
        bundle: solarBundles.Boac,
        weatherBundle: municipalityWeather.Boac,
        selectedTimeIso: solarPrefs.selectedTimeIso,
        nowMs,
        fallbackCoord: { municipality: "Boac", lat: 13.4483, lng: 121.8418 }
      })
    );
  }, [
    solarNowBucket,
    solarPrefs.focusTarget,
    solarPrefs.selectedTimeIso,
    solarGpsCoords.usingDeviceGps,
    solarGpsCoords.lat,
    solarGpsCoords.lng,
    solarGpsBundle,
    solarBundles,
    gpsPointWeather,
    municipalityWeather,
    selectedTarget.municipality,
    solarMunicipalSamples
  ]);

  // Share existing Open-Meteo 6-municipality dataset when HeatVision is turned on (zero duplicate calls)
  useEffect(() => {
    if (!heatVisionPrefs.enabled) return;
    const hasAllSix = MARINDUQUE_MUNICIPALITY_COORDS.every((m) =>
      Boolean(municipalityWeatherRef.current[m.name])
    );
    const cacheAge = lastMunicipalSyncMs ? Date.now() - lastMunicipalSyncMs : Infinity;
    if (!hasAllSix || cacheAge >= WEATHER_CACHE_POLICY.openMeteoTtlMs) {
      void refreshAllWeather(false);
    }
  }, [heatVisionPrefs.enabled, lastMunicipalSyncMs, refreshAllWeather]);

  const updateHeatVisionPrefs = useCallback((patch: Partial<HeatVisionPrefs>) => {
    setHeatVisionPrefs((prev) => {
      const next: HeatVisionPrefs = {
        ...prev,
        ...patch,
        opacity:
          typeof patch.opacity === "number"
            ? Math.max(0.15, Math.min(0.85, patch.opacity))
            : prev.opacity
      };
      // Never persist transient "tapped" focus or scrubbed timestamp across cold sessions
      const toPersist: HeatVisionPrefs = {
        ...next,
        selectedTimeIso: null,
        focusTarget:
          next.focusTarget === "tapped"
            ? DEFAULT_HEAT_VISION_PREFS.focusTarget
            : next.focusTarget
      };
      writeJson(STORAGE_KEYS.heatVisionPrefs, toPersist);
      return next;
    });
  }, []);

  const setHeatVisionEnabled = useCallback(
    (enabled: boolean) => {
      updateHeatVisionPrefs({ enabled });
    },
    [updateHeatVisionPrefs]
  );

  const setHeatVisionOpacity = useCallback(
    (opacity: number) => {
      updateHeatVisionPrefs({ opacity });
    },
    [updateHeatVisionPrefs]
  );

  const setHeatVisionTimeIso = useCallback(
    (selectedTimeIso: string | null) => {
      updateHeatVisionPrefs({ selectedTimeIso });
    },
    [updateHeatVisionPrefs]
  );

  const setHeatVisionMeasurementMode = useCallback(
    (measurementMode: HeatVisionMeasurementMode) => {
      updateHeatVisionPrefs({ measurementMode });
    },
    [updateHeatVisionPrefs]
  );

  const setHeatVisionFocusTarget = useCallback(
    (focusTarget: MunicipalityName | "gps" | "tapped") => {
      if (focusTarget === "gps" && !solarGpsCoords.usingDeviceGps) {
        showToast("Grant location permission & start Live GPS to view device-position temperature");
        return;
      }
      if (focusTarget === "tapped" && !heatVisionTappedPoint) {
        showToast("Tap anywhere on Marinduque map while HeatVision is active to inspect a location");
        return;
      }
      updateHeatVisionPrefs({ focusTarget });
    },
    [solarGpsCoords.usingDeviceGps, heatVisionTappedPoint, updateHeatVisionPrefs, showToast]
  );

  const inspectHeatVisionAtPoint = useCallback(
    (lat: number, lng: number, label: string, municipality?: MunicipalityName) => {
      const check = validateWeatherCoord(lat, lng);
      if (!check.valid || check.lat === null || check.lng === null) return;
      const resolvedMuni = municipality ?? findNearestMunicipalityDef(check.lat, check.lng).name;
      setHeatVisionTappedPoint({
        lat: check.lat,
        lng: check.lng,
        label: label || `${resolvedMuni}, Marinduque`,
        municipality: resolvedMuni,
        tappedAtMs: Date.now()
      });
      updateHeatVisionPrefs({ focusTarget: "tapped" });
    },
    [updateHeatVisionPrefs]
  );

  const clearHeatVisionTappedPoint = useCallback(() => {
    setHeatVisionTappedPoint(null);
    setHeatVisionPrefs((prev) => {
      if (prev.focusTarget !== "tapped") return prev;
      const fallback = selectedTarget.municipality;
      const next: HeatVisionPrefs = { ...prev, focusTarget: fallback };
      writeJson(STORAGE_KEYS.heatVisionPrefs, next);
      return next;
    });
  }, [selectedTarget.municipality]);

  const refreshHeatVision = useCallback(
    async (force = false) => {
      await refreshAllWeather(force);
    },
    [refreshAllWeather]
  );

  const heatVisionThresholds = useMemo(
    () => getHeatVisionThresholdsForMode(heatVisionPrefs.measurementMode),
    [heatVisionPrefs.measurementMode]
  );

  const heatVisionMunicipalSamples = useMemo(() => {
    const nowMs = Date.now();
    const out: Partial<Record<MunicipalityName, HeatVisionResolvedSample>> = {};
    for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
      out[def.name] = resolveHeatVisionSample({
        bundle: municipalityWeather[def.name],
        selectedTimeIso: heatVisionPrefs.selectedTimeIso,
        nowMs,
        thresholds: heatVisionThresholds,
        measurementMode: heatVisionPrefs.measurementMode,
        fallbackCoord: { municipality: def.name, lat: def.lat, lng: def.lng }
      });
    }
    return out;
  }, [
    municipalityWeather,
    heatVisionPrefs.selectedTimeIso,
    heatVisionPrefs.measurementMode,
    heatVisionThresholds
  ]);

  const activeHeatVisionSample = useMemo<HeatVisionResolvedSample>(() => {
    const nowMs = Date.now();
    if (heatVisionPrefs.focusTarget === "tapped" && heatVisionTappedPoint) {
      return interpolateHeatVisionAtCoordinate({
        lat: heatVisionTappedPoint.lat,
        lng: heatVisionTappedPoint.lng,
        municipalSamples: heatVisionMunicipalSamples,
        nowMs,
        thresholds: heatVisionThresholds,
        measurementMode: heatVisionPrefs.measurementMode,
        locationLabel: heatVisionTappedPoint.label,
        municipality: heatVisionTappedPoint.municipality
      });
    }
    if (heatVisionPrefs.focusTarget === "gps" && solarGpsCoords.usingDeviceGps) {
      const nearest = findNearestMunicipalityDef(solarGpsCoords.lat, solarGpsCoords.lng);
      const gpsBundle = gpsPointWeather ?? municipalityWeather[nearest.name];
      return resolveHeatVisionSample({
        bundle: gpsBundle,
        selectedTimeIso: heatVisionPrefs.selectedTimeIso,
        nowMs,
        thresholds: heatVisionThresholds,
        measurementMode: heatVisionPrefs.measurementMode,
        fallbackCoord: {
          municipality: nearest.name,
          label: activeGpsAreaLabel || `Near ${nearest.name}`,
          lat: solarGpsCoords.lat,
          lng: solarGpsCoords.lng
        }
      });
    }
    const targetMuni: MunicipalityName = isValidMuniName(heatVisionPrefs.focusTarget)
      ? heatVisionPrefs.focusTarget
      : selectedTarget.municipality;
    return (
      heatVisionMunicipalSamples[targetMuni] ??
      resolveHeatVisionSample({
        bundle: municipalityWeather.Boac,
        selectedTimeIso: heatVisionPrefs.selectedTimeIso,
        nowMs,
        thresholds: heatVisionThresholds,
        measurementMode: heatVisionPrefs.measurementMode,
        fallbackCoord: { municipality: "Boac", lat: 13.4483, lng: 121.8418 }
      })
    );
  }, [
    heatVisionPrefs.focusTarget,
    heatVisionPrefs.selectedTimeIso,
    heatVisionPrefs.measurementMode,
    heatVisionTappedPoint,
    heatVisionMunicipalSamples,
    heatVisionThresholds,
    solarGpsCoords.usingDeviceGps,
    solarGpsCoords.lat,
    solarGpsCoords.lng,
    gpsPointWeather,
    municipalityWeather,
    activeGpsAreaLabel,
    selectedTarget.municipality
  ]);

  // Weather-Aware Navigation: automatically compute route weather whenever activePlan changes
  useEffect(() => {
    if (!activePlan) {
      setRouteWeather(null);
      return;
    }
    const geom = activePlan.geometry || [];
    const origLat = originPoint?.lat ?? (geom[0]?.[1] ?? null);
    const origLng = originPoint?.lng ?? (geom[0]?.[0] ?? null);
    const destLat = destinationPoint?.lat ?? (geom[geom.length - 1]?.[1] ?? null);
    const destLng = destinationPoint?.lng ?? (geom[geom.length - 1]?.[0] ?? null);
    if (origLat === null || origLng === null || destLat === null || destLng === null) {
      setRouteWeather(null);
      return;
    }

    const etaMin = Math.max(1, Math.round(activePlan.totalMinutes || 0));
    const routeKey = `${origLat.toFixed(3)},${origLng.toFixed(3)}->${destLat.toFixed(3)},${destLng.toFixed(3)}:${etaMin}`;

    // Pick 1–2 intermediate points for longer inter-municipality journeys
    const midSpecs: { lat: number; lng: number; fraction: number; label: string }[] = [];
    if (geom.length >= 6 && activePlan.totalDistanceKm >= 8) {
      const fractions = activePlan.totalDistanceKm >= 24 ? [0.35, 0.7] : [0.5];
      for (const frac of fractions) {
        const pt = geom[Math.min(geom.length - 1, Math.max(1, Math.floor(geom.length * frac)))];
        if (pt && Number.isFinite(pt[1]) && Number.isFinite(pt[0])) {
          const near = findNearestMunicipalityDef(pt[1], pt[0]);
          midSpecs.push({ lat: pt[1], lng: pt[0], fraction: frac, label: `Along ${near.name}` });
        }
      }
    }

    let cancelled = false;
    const resolveBundleForCoord = async (
      lat: number,
      lng: number,
      label: string
    ): Promise<LocationWeatherBundle | null> => {
      const near = findNearestMunicipalityDef(lat, lng);
      const cachedMuni = municipalityWeatherRef.current[near.name];
      // Reuse fresh verified municipality bundle if within 3.5 km (avoids extra API calls & instant display!)
      if (
        cachedMuni &&
        haversineKm(lat, lng, near.lat, near.lng) <= 3.5 &&
        Date.now() - cachedMuni.fetchedAtMs < WEATHER_CACHE_POLICY.openMeteoTtlMs
      ) {
        return cachedMuni;
      }
      if (isOfflineRef.current) {
        return cachedMuni ?? null;
      }
      const res = await fetchPointWeather(lat, lng, label, near.name);
      if (res.log) appendLog(res.log);
      return res.bundle ?? cachedMuni ?? null;
    };

    const run = async () => {
      const nowMs = Date.now();
      setRouteWeather((prev) =>
        prev && prev.routeKey === routeKey
          ? prev
          : buildRouteWeatherReport({
              routeKey,
              etaMinutes: etaMin,
              origin: null,
              intermediates: [],
              destination: null,
              officialAlerts: pagasaRef.current.alerts,
              nowMs,
              isLoading: true
            })
      );

      const [origBundle, destBundle, ...midBundles] = await Promise.all([
        resolveBundleForCoord(origLat, origLng, activePlan.fromName || "Start"),
        resolveBundleForCoord(destLat, destLng, activePlan.toName || "Destination"),
        ...midSpecs.map((ms) => resolveBundleForCoord(ms.lat, ms.lng, ms.label))
      ]);
      if (cancelled) return;

      const toSample = (
        role: RouteWeatherSample["role"],
        label: string,
        lat: number,
        lng: number,
        etaOffsetMin: number,
        b: LocationWeatherBundle | null
      ): RouteWeatherSample => ({
        role,
        label,
        municipality: b?.municipality ?? findNearestMunicipalityDef(lat, lng).name,
        lat,
        lng,
        current: b?.current ?? null,
        etaForecast: b ? pickForecastForTimestamp(b.hourly, nowMs + etaOffsetMin * 60_000) : null,
        etaOffsetMin,
        fetchedAtMs: b?.fetchedAtMs ?? null,
        source: b?.source ?? "Open-Meteo"
      });

      const originSample = toSample("origin", activePlan.fromName || "Starting location", origLat, origLng, 0, origBundle);
      const destSample = toSample("destination", activePlan.toName || "Destination", destLat, destLng, etaMin, destBundle);
      const interSamples = midSpecs.map((ms, i) =>
        toSample(
          "intermediate",
          ms.label,
          ms.lat,
          ms.lng,
          Math.round(etaMin * ms.fraction),
          midBundles[i] ?? null
        )
      );

      const report = buildRouteWeatherReport({
        routeKey,
        etaMinutes: etaMin,
        origin: originSample,
        intermediates: interSamples,
        destination: destSample,
        officialAlerts: pagasaRef.current.alerts,
        nowMs: Date.now(),
        isLoading: false,
        error:
          !origBundle && !destBundle
            ? "Weather data unavailable for this route (check connection)."
            : null
      });
      setRouteWeather(report);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [activePlan, originPoint, destinationPoint, lastMunicipalSyncMs, pagasa.alerts, appendLog]);

  const selectMunicipality = useCallback((muni: MunicipalityName) => {
    const def =
      MARINDUQUE_MUNICIPALITY_COORDS.find((m) => m.name === muni) ??
      MARINDUQUE_MUNICIPALITY_COORDS[0];
    setSelectedTarget({
      kind: "municipality",
      municipality: def.name,
      label: `${def.name}, Marinduque`,
      lat: def.lat,
      lng: def.lng
    });
    writeJson(STORAGE_KEYS.weatherSelectedMuni, def.name);
  }, []);

  const selectGpsWeather = useCallback(() => {
    if (activeGpsLat === null || activeGpsLng === null) {
      showToast("Start Live GPS on the map to monitor exact device weather");
      return;
    }
    const near = findNearestMunicipalityDef(activeGpsLat, activeGpsLng);
    setSelectedTarget({
      kind: "gps",
      municipality: near.name,
      label: activeGpsAreaLabel || `My GPS (${near.name})`,
      lat: activeGpsLat,
      lng: activeGpsLng
    });
  }, [activeGpsLat, activeGpsLng, activeGpsAreaLabel, showToast]);

  const inspectWeatherAtPoint = useCallback(
    async (lat: number, lng: number, label: string, openDashboard = true) => {
      if (!validateWeatherCoord(lat, lng).valid) {
        showToast("Invalid coordinates for weather lookup");
        return;
      }
      const near = findNearestMunicipalityDef(lat, lng);
      setSelectedTarget({
        kind: "point",
        municipality: near.name,
        label,
        lat,
        lng
      });
      if (openDashboard) openSubScreen("weather_dashboard");
      setIsLoadingPoint(true);
      const res = await fetchPointWeather(lat, lng, label, near.name);
      appendLog(res.log);
      setIsLoadingPoint(false);
      if (res.bundle) {
        setCustomPointWeather(res.bundle);
      } else if (municipalityWeatherRef.current[near.name]) {
        setCustomPointWeather({
          ...municipalityWeatherRef.current[near.name]!,
          label: `${label} (nearest: ${near.name})`,
          isFromCache: true
        });
      } else {
        showToast("Weather unavailable for this location right now");
      }
    },
    [appendLog, openSubScreen, showToast]
  );

  const inspectBarangayWeather = useCallback(
    async (barangayName: string, municipality: MunicipalityName, lat: number, lng: number) => {
      if (!validateWeatherCoord(lat, lng).valid) {
        showToast("Invalid barangay coordinates");
        return;
      }
      const label = `Brgy. ${barangayName}, ${municipality}`;
      setSelectedTarget({
        kind: "point",
        municipality,
        label,
        lat,
        lng,
        barangayName
      });
      setIsLoadingPoint(true);
      const res = await fetchPointWeather(lat, lng, label, municipality);
      appendLog(res.log);
      setIsLoadingPoint(false);
      if (res.bundle) {
        setCustomPointWeather(res.bundle);
      } else if (municipalityWeatherRef.current[municipality]) {
        setCustomPointWeather({
          ...municipalityWeatherRef.current[municipality]!,
          label: `${label} (municipal grid: ${municipality})`,
          isFromCache: true
        });
      } else {
        showToast("Weather unavailable for this barangay right now");
      }
    },
    [appendLog, showToast]
  );

  const activeBundle = useMemo<LocationWeatherBundle | null>(() => {
    if (selectedTarget.kind === "gps") {
      return gpsPointWeather ?? municipalityWeather[selectedTarget.municipality] ?? null;
    }
    if (selectedTarget.kind === "point") {
      return customPointWeather ?? municipalityWeather[selectedTarget.municipality] ?? null;
    }
    return municipalityWeather[selectedTarget.municipality] ?? municipalityWeather.Boac ?? null;
  }, [selectedTarget, gpsPointWeather, customPointWeather, municipalityWeather]);

  const activeFreshness = useMemo<WeatherFreshness>(
    () => computeWeatherFreshness(activeBundle?.fetchedAtMs ?? null),
    [activeBundle?.fetchedAtMs]
  );

  const setWeatherLayer = useCallback((key: keyof WeatherLayerState, enabled: boolean) => {
    setWeatherLayersState((prev) => {
      if (prev[key] === enabled) return prev;
      const next = { ...prev, [key]: enabled };
      writeJson(STORAGE_KEYS.weatherLayers, next);
      return next;
    });
  }, []);

  const clearOptionalWeatherLayers = useCallback(() => {
    const next: WeatherLayerState = {
      animatedEffects: false,
      rainfallRadar: false,
      satelliteCloud: false,
      precipitationIntensity: false,
      cloudCoverage: false,
      temperature: false,
      windDirection: false,
      windSpeed: false,
      weatherAlerts: false
    };
    setWeatherLayersState(next);
    writeJson(STORAGE_KEYS.weatherLayers, next);
    setRadar((prev) => ({ ...prev, playing: false }));
    updateSolarPrefs({ enabled: false });
  }, [updateSolarPrefs]);

  const activeWeatherLayerCount = useMemo(
    () => Object.values(weatherLayers).filter(Boolean).length,
    [weatherLayers]
  );

  const activeRadarFrame = useMemo<RainViewerRadarFrame | null>(() => {
    if (!radar.pastFrames.length) return null;
    const idx = Math.max(0, Math.min(radar.pastFrames.length - 1, radar.activeFrameIndex));
    return radar.pastFrames[idx] ?? null;
  }, [radar.pastFrames, radar.activeFrameIndex]);

  const setRadarFrameIndex = useCallback((idx: number) => {
    setRadar((prev) => {
      if (!prev.pastFrames.length) return prev;
      const clamped = Math.max(0, Math.min(prev.pastFrames.length - 1, idx));
      return { ...prev, activeFrameIndex: clamped, playing: false };
    });
  }, []);

  const toggleRadarPlayback = useCallback(() => {
    setRadar((prev) => {
      if (prev.pastFrames.length < 2) return prev;
      return { ...prev, playing: !prev.playing };
    });
  }, []);

  const updateNotifPrefs = useCallback((patch: Partial<WeatherNotificationPrefs>) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, ...patch };
      notifPrefsRef.current = next;
      writeJson(STORAGE_KEYS.weatherNotifPrefs, next);
      return next;
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.read ? n : { ...n, read: true }));
      notificationsRef.current = next;
      writeJson(STORAGE_KEYS.weatherNotifications, next);
      return next;
    });
  }, []);

  const clearNotifications = useCallback(() => {
    notificationsRef.current = [];
    setNotifications([]);
    writeJson(STORAGE_KEYS.weatherNotifications, []);
    showToast("Cleared weather notifications");
  }, [showToast]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const addAdminAnnouncement = useCallback(
    (title: string, message: string, municipality: MunicipalityName | "All") => {
      if (monitorRole !== "authorized_monitor") {
        showToast("Switch to Authorized Monitor mode to post admin announcements");
        return;
      }
      if (!isAdmin) {
        showToast("Only admins can post announcements that sync for everyone.");
        return;
      }
      const cleanTitle = title.trim().slice(0, 120);
      const cleanMsg = message.trim().slice(0, 360);
      if (!cleanTitle || !cleanMsg) {
        showToast("Enter both a title and announcement message");
        return;
      }
      const entry: WeatherAdminAnnouncement = {
        id: `wadm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        message: cleanMsg,
        municipality,
        createdAtMs: Date.now(),
        author: driverProfile?.driverName || "Authorized Monitor",
        isOfficialWeather: false
      };
      setAdminAnnouncements((prev) => [entry, ...prev].slice(0, 40));
      void saveAdminAnnouncementRecord(entry)
        .then(() => showToast("Posted admin notice (separate from official weather data)"))
        .catch(() => {
          setAdminAnnouncements((prev) => prev.filter((a) => a.id !== entry.id));
          showToast("Announcement was not saved. Check your connection and Firestore rules.");
        });
    },
    [driverProfile?.driverName, monitorRole, isAdmin, showToast]
  );

  const deleteAdminAnnouncement = useCallback(
    (id: string) => {
      if (!isAdmin) {
        showToast("Only admins can remove announcements.");
        return;
      }
      const removed = adminAnnouncements.find((a) => a.id === id) || null;
      setAdminAnnouncements((prev) => prev.filter((a) => a.id !== id));
      void deleteAdminAnnouncementRecord(id)
        .then(() => showToast("Removed admin announcement"))
        .catch(() => {
          if (removed) {
            setAdminAnnouncements((prev) =>
              prev.some((a) => a.id === id) ? prev : [removed, ...prev]
            );
          }
          showToast("Announcement was not removed. Check your connection and Firestore rules.");
        });
    },
    [adminAnnouncements, isAdmin, showToast]
  );

  const clearApiLogs = useCallback(() => {
    setApiLogs([]);
  }, []);

  const value = useMemo<WeatherContextValue>(
    () => ({
      municipalityWeather,
      selectedTarget,
      selectMunicipality,
      selectGpsWeather,
      inspectWeatherAtPoint,
      inspectBarangayWeather,
      activeBundle,
      activeFreshness,
      gpsPointWeather,
      customPointWeather,
      isLoadingMunicipalities,
      isLoadingPoint,
      lastMunicipalSyncMs,
      municipalError,
      radar,
      activeRadarFrame,
      setRadarFrameIndex,
      toggleRadarPlayback,
      refreshRadarNow,
      satellite,
      setSatelliteDate,
      pagasa,
      alertHistory,
      clearExpiredAlertHistory,
      cyclones,
      loadCyclones,
      marineWeather,
      marineLoading,
      marineError,
      marineFetchedAtMs,
      loadMarineWeather,
      airQuality,
      airQualityLoading,
      airQualityError,
      loadAirQualityForTarget,
      historicalClimate,
      historicalLoading,
      historicalError,
      loadHistoricalClimate,
      weatherLayers,
      setWeatherLayer,
      clearOptionalWeatherLayers,
      activeWeatherLayerCount,
      envPreviewId,
      setEnvPreviewId,
      envPreviewTour,
      setEnvPreviewTour,
      stopEnvPreview,
      envIntensity,
      setEnvIntensity,
      envIntensityScale,
      envTourSpeed,
      setEnvTourSpeed,
      envTourDurationMs,
      routeWeather,
      refreshAllWeather,
      notifPrefs,
      updateNotifPrefs,
      notifications,
      unreadNotificationCount,
      markAllNotificationsRead,
      clearNotifications,
      adminAnnouncements,
      addAdminAnnouncement,
      deleteAdminAnnouncement,
      apiLogs,
      clearApiLogs,
      solarBundles,
      solarGpsBundle,
      solarPrefs,
      solarLoading,
      solarError,
      solarLastSyncMs,
      solarMunicipalSamples,
      activeSolarSample,
      solarUsingDeviceGps: solarGpsCoords.usingDeviceGps,
      setSolarVisionEnabled,
      setSolarVisionOpacity,
      setSolarVisionTimeIso,
      setSolarVisionAutoHideAtNight,
      setSolarVisionFocusTarget,
      refreshSolarVision,
      clearSolarVisionCache,
      heatVisionPrefs,
      heatVisionThresholds,
      heatVisionMunicipalSamples,
      activeHeatVisionSample,
      heatVisionTappedPoint,
      heatVisionUsingDeviceGps: solarGpsCoords.usingDeviceGps,
      heatVisionLoading: isLoadingMunicipalities,
      heatVisionError: municipalError,
      heatVisionLastSyncMs: lastMunicipalSyncMs,
      setHeatVisionEnabled,
      setHeatVisionOpacity,
      setHeatVisionTimeIso,
      setHeatVisionMeasurementMode,
      setHeatVisionFocusTarget,
      inspectHeatVisionAtPoint,
      clearHeatVisionTappedPoint,
      refreshHeatVision,
      providerEndpoints: {
        openMeteo: OPEN_METEO_ENDPOINT,
        openMeteoSolar: OPEN_METEO_SOLAR_BASE,
        rainViewer: RAINVIEWER_ENDPOINT,
        pagasaCap: PAGASA_OFFICIAL_URLS.capFeed,
        marine: OPEN_METEO_MARINE_ENDPOINT,
        airQuality: OPEN_METEO_AIR_QUALITY_ENDPOINT,
        archive: OPEN_METEO_ARCHIVE_ENDPOINT,
        gibsSatellite: NASA_GIBS_SATELLITE_ENDPOINT,
        nasaEonet: NASA_EONET_STORMS_ENDPOINT
      }
    }),
    [
      municipalityWeather,
      selectedTarget,
      selectMunicipality,
      selectGpsWeather,
      inspectWeatherAtPoint,
      inspectBarangayWeather,
      activeBundle,
      activeFreshness,
      gpsPointWeather,
      customPointWeather,
      isLoadingMunicipalities,
      isLoadingPoint,
      lastMunicipalSyncMs,
      municipalError,
      radar,
      activeRadarFrame,
      setRadarFrameIndex,
      toggleRadarPlayback,
      refreshRadarNow,
      satellite,
      setSatelliteDate,
      pagasa,
      alertHistory,
      clearExpiredAlertHistory,
      cyclones,
      loadCyclones,
      marineWeather,
      marineLoading,
      marineError,
      marineFetchedAtMs,
      loadMarineWeather,
      airQuality,
      airQualityLoading,
      airQualityError,
      loadAirQualityForTarget,
      historicalClimate,
      historicalLoading,
      historicalError,
      loadHistoricalClimate,
      weatherLayers,
      setWeatherLayer,
      clearOptionalWeatherLayers,
      activeWeatherLayerCount,
      envPreviewId,
      setEnvPreviewId,
      envPreviewTour,
      setEnvPreviewTour,
      stopEnvPreview,
      envIntensity,
      setEnvIntensity,
      envIntensityScale,
      envTourSpeed,
      setEnvTourSpeed,
      envTourDurationMs,
      routeWeather,
      refreshAllWeather,
      notifPrefs,
      updateNotifPrefs,
      notifications,
      unreadNotificationCount,
      markAllNotificationsRead,
      clearNotifications,
      adminAnnouncements,
      addAdminAnnouncement,
      deleteAdminAnnouncement,
      apiLogs,
      clearApiLogs,
      solarBundles,
      solarGpsBundle,
      solarPrefs,
      solarLoading,
      solarError,
      solarLastSyncMs,
      solarMunicipalSamples,
      activeSolarSample,
      solarGpsCoords.usingDeviceGps,
      setSolarVisionEnabled,
      setSolarVisionOpacity,
      setSolarVisionTimeIso,
      setSolarVisionAutoHideAtNight,
      setSolarVisionFocusTarget,
      refreshSolarVision,
      clearSolarVisionCache,
      heatVisionPrefs,
      heatVisionThresholds,
      heatVisionMunicipalSamples,
      activeHeatVisionSample,
      heatVisionTappedPoint,
      setHeatVisionEnabled,
      setHeatVisionOpacity,
      setHeatVisionTimeIso,
      setHeatVisionMeasurementMode,
      setHeatVisionFocusTarget,
      inspectHeatVisionAtPoint,
      clearHeatVisionTappedPoint,
      refreshHeatVision
    ]
  );

  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useWeather(): WeatherContextValue {
  const ctx = useContext(WeatherContext);
  if (!ctx) throw new Error("useWeather must be used inside WeatherProvider");
  return ctx;
}
