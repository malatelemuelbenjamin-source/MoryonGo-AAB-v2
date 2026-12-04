import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_PREFS,
  OSM_CELL_SIZE,
  STORAGE_KEYS,
  audienceLabel,
  defaultMapLayersState,
  isAllowedMode
} from "../constants/marinduque";
import { answerSaniQuery } from "../engines/saniAssistant";
import { computeMultiStopJourney, computeTripOptions } from "../engines/tripPlanner";
import {
  abortOfflineRegionDownload,
  clearOfflineTileCache,
  downloadOfflineRegion,
  removeOfflineRegionTiles
} from "../services/offlineService";
import { buildMergedIslandSettlements } from "../data/marinduqueSettlements";
import {
  collectNearbyCachedBuildings,
  collectNearbyCachedCellData,
  collectVerifiedHubs,
  fetchBuildingCell,
  fetchIslandSettlements,
  fetchMunicipalityBoundaries,
  fetchOsmEnvLayer,
  fetchOsmPlaces,
  getCachedBuildingTile,
  getMergedPlaces
} from "../services/osmService";
import type { VerifiedHub } from "../services/osmService";
import { fetchMarinduqueWeather } from "../services/weatherService";
import type {
  AdminTerminal,
  AllowedAudience,
  AuditLogEntry,
  BarangayData,
  BuildingFilter,
  CommunityPost,
  DriverProfile,
  EnvFeature,
  FareReport,
  GeoPoint,
  InfoTopic,
  IslandSettlement,
  LiveMeterState,
  LiveMonitorSession,
  LiveSessionCheckpoint,
  MainTab,
  MapStreetLabel,
  MarinduquePlace,
  MonitorRole,
  MultiStopPlan,
  MunicipalityBoundary,
  MunicipalityData,
  OfflineDirectoryMeta,
  OfflineRegionStatus,
  OsmBuilding,
  PlaceCorrection,
  RecentDestination,
  RecordedGpsTrip,
  RideReport,
  RouteData,
  RouteIssue,
  SaniMessage,
  SavedPlace,
  SavedTrip,
  StopData,
  SubScreen,
  TileHealthState,
  TrackingHistoryRecord,
  TrackingPrefs,
  TransportMode,
  TripOption,
  TripPlan,
  UserLiveTelemetry,
  UserPrefs,
  VerificationStatus,
  WeatherState
} from "../types/moryon";
import {
  applyFareType,
  bearingDeg,
  computeLiveMeterFare,
  formatPeso,
  guessMunicipality,
  haversineKm,
  nearestMunicipalityName,
  sanitizeBuildingPrivacy
} from "../utils/geoMath";
import { readJson, writeJson } from "../utils/storage";

export type ActiveModal =
  | null
  | { type: "trip_planner" }
  | { type: "route_compare" }
  | { type: "multistop" }
  | { type: "nearby" }
  | { type: "weather" }
  | { type: "map_layers" }
  | { type: "building_3d"; building: OsmBuilding }
  | { type: "place_details"; place: MarinduquePlace }
  | { type: "places_directory" }
  | { type: "place_correction"; place: MarinduquePlace }
  | { type: "live_meter_setup" }
  | { type: "trip_arrival" }
  | { type: "route_details"; routeId: string }
  | { type: "new_post" }
  | { type: "add_place"; initialLabel?: string; initialName?: string; initialLat?: number; initialLng?: number }
  | { type: "rename_route"; routeId: string; currentAlias: string }
  | { type: "rename_trip"; tripId: string; currentTitle: string }
  | { type: "confirm_clear_offline" }
  | { type: "fare_publish"; kind: "route" | "barangay" }
  | { type: "admin_add_route" }
  | { type: "admin_add_terminal" }
  | { type: "admin_add_place" };

export interface CameraState {
  lat: number;
  lng: number;
  zoom: number;
}

const INITIAL_METER: LiveMeterState = {
  sessionId: "",
  tripCode: "",
  status: "idle",
  mode: "jeepney",
  originLabel: "Current GPS",
  destinationLabel: "",
  baseFare: 13,
  baseKm: 4,
  perKmRate: 1.8,
  fareType: "regular",
  distanceMeters: 0,
  farePhp: 13,
  speedKmh: null,
  heading: null,
  accuracyM: null,
  elapsedSec: 0,
  points: [],
  shareBeacon: false,
  allowedAudience: "private_only",
  recordJourneyPath: true,
  retentionDays: 30,
  lastFixMs: 0,
  startedAtMs: 0,
  lastCloudSyncMs: 0,
  syncWritesCount: 0,
  queuedOfflineUpdates: 0,
  error: null
};

const INITIAL_USER_TELEMETRY: UserLiveTelemetry = {
  watching: false,
  accuracyM: null,
  speedKmh: null,
  heading: null,
  distanceMeters: 0,
  lastFixMs: 0,
  trail: [],
  error: null
};

const WELCOME_SANI_MESSAGES: SaniMessage[] = [
  {
    id: "welcome",
    fromUser: false,
    text:
      'Hi! I\'m SANI, your Marinduque commute assistant. Ask me about jeepney, tricycle & ferry routes, driver-published fares, nearby stops, or directions — for example "How do I get to Balanacan Port from Boac?"',
    suggestions: [
      "How do I get from Boac to Balanacan Port?",
      "Magkano ang pamasahe papuntang Gasan?",
      "Saan ang pinakamalapit na sakayan?"
    ]
  }
];

function loadInitialPrefs(): UserPrefs {
  const loaded = { ...DEFAULT_PREFS, ...readJson<Partial<UserPrefs>>(STORAGE_KEYS.prefs, {}) };
  if (!["all", "jeepney", "tricycle", "ferry"].includes(loaded.preferredMode)) {
    loaded.preferredMode = "all";
  }
  if (!Array.isArray(loaded.favoriteMunicipalities)) {
    loaded.favoriteMunicipalities = [];
  }
  return loaded;
}

function parseUrlLocation(): { tab: MainTab; subScreen: SubScreen } {
  const p = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (p === "routes") return { tab: "routes", subScreen: null };
  if (p === "community") return { tab: "community", subScreen: null };
  if (p === "saved") return { tab: "saved", subScreen: null };
  if (p === "more") return { tab: "more", subScreen: null };
  if (p === "fare") return { tab: "more", subScreen: "fare_guide" };
  if (p === "driver" || p === "driver-portal") return { tab: "more", subScreen: "driver_portal" };
  if (p === "dashboard" || p === "live-dashboard") return { tab: "more", subScreen: "live_dashboard" };
  if (p === "offline" || p === "offline-maps") return { tab: "more", subScreen: "offline_maps" };
  if (p === "more/sani" || p === "sani") return { tab: "more", subScreen: "sani" };
  return { tab: "map", subScreen: null };
}

interface MoryonContextValue {
  // Navigation
  tab: MainTab;
  subScreen: SubScreen;
  infoTopic: InfoTopic;
  navigateTab: (next: MainTab) => void;
  openSubScreen: (sub: SubScreen, topic?: InfoTopic) => void;
  goBackFromSub: () => void;

  // Modals & Toast
  activeModal: ActiveModal;
  setActiveModal: (modal: ActiveModal) => void;
  closeModal: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Dataset & Weather
  stops: StopData[];
  routes: RouteData[];
  municipalities: MunicipalityData[];
  allBarangays: BarangayData[];
  weather: WeatherState;
  isOffline: boolean;
  mergedRoutes: RouteData[];
  terminalsAndPorts: AdminTerminal[];
  mergedPlaces: MarinduquePlace[];
  verifiedHubs: VerifiedHub[];

  // Preferences & UI settings
  prefs: UserPrefs;
  updatePrefs: (patch: Partial<UserPrefs>) => void;

  // Map Camera & Controls
  camera: CameraState;
  setCamera: React.Dispatch<React.SetStateAction<CameraState>>;
  userLocation: GeoPoint;
  setUserLocation: React.Dispatch<React.SetStateAction<GeoPoint>>;
  mapSearch: string;
  setMapSearch: (v: string) => void;
  selectedStop: StopData | null;
  setSelectedStop: (s: StopData | null) => void;
  highlightedRouteId: string | null;
  setHighlightedRouteId: (id: string | null) => void;
  isMapFullscreen: boolean;
  setIsMapFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  isPickingOnMap: boolean;
  pinPickTarget: null | "destination" | "Home" | "Work";
  startMapPinPicker: (target: "destination" | "Home" | "Work") => void;
  cancelMapPinPicker: () => void;
  confirmMapPinPick: () => void;

  // Map Layers & Geography
  mapLayers: Record<string, boolean>;
  setMapLayerEnabled: (layerId: string, enabled: boolean) => void;
  clearOptionalMapLayers: () => void;
  restoreDefaultMapSettings: () => void;
  satelliteLabelsEnabled: boolean;
  setSatelliteLabelsEnabled: (v: boolean) => void;
  municipalityBoundaries: MunicipalityBoundary[];
  isLoadingMunicipalityBoundaries: boolean;
  tileHealth: TileHealthState;
  setTileHealth: React.Dispatch<React.SetStateAction<TileHealthState>>;
  tileCacheClearTick: number;
  retryNetworkTiles: () => void;

  // 3D Buildings
  is3DMode: boolean;
  toggle3DMode: () => void;
  buildings: OsmBuilding[];
  filteredBuildings: OsmBuilding[];
  isLoadingBuildings: boolean;
  buildingError: string | null;
  buildingFilter: BuildingFilter;
  setBuildingFilter: (f: BuildingFilter) => void;
  selectedBuilding: OsmBuilding | null;
  setSelectedBuilding: (b: OsmBuilding | null) => void;
  scheduleFetchBuildings: (immediate?: boolean, overrideCam?: CameraState, override3D?: boolean) => void;

  // Places Directory & Env Layers
  osmPlaces: MarinduquePlace[];
  adminPlaces: MarinduquePlace[];
  placeCorrections: PlaceCorrection[];
  selectedPlace: MarinduquePlace | null;
  setSelectedPlace: (p: MarinduquePlace | null) => void;
  isLoadingPlaces: boolean;
  placesError: string | null;
  placesLoadedOnce: boolean;
  loadOsmPlaces: (centerLat: number, centerLng: number, fullIsland?: boolean) => Promise<void>;
  envFeatures: Record<string, EnvFeature[]>;
  envLoading: Record<string, boolean>;
  settlements: IslandSettlement[];
  cellStreets: MapStreetLabel[];
  isLoadingSettlements: boolean;

  // Trip Planning & Active Navigation
  originPoint: GeoPoint;
  setOriginPoint: (pt: GeoPoint) => void;
  destinationPoint: GeoPoint | null;
  setDestinationPoint: (pt: GeoPoint | null) => void;
  activePlan: TripPlan | null;
  tripOptions: TripOption[];
  selectedOptionIndex: number;
  selectTripOption: (idx: number) => void;
  planAndFocusTrip: (fromPt: GeoPoint, toPt: GeoPoint) => TripPlan | null;
  clearTripPlan: () => void;
  isNavigatingTrip: boolean;
  setIsNavigatingTrip: (v: boolean) => void;
  navStepIndex: number;
  setNavStepIndex: React.Dispatch<React.SetStateAction<number>>;
  startTurnByTurnNavigation: () => void;
  multiStopPlan: MultiStopPlan | null;
  runMultiStopJourney: (waypoints: GeoPoint[]) => MultiStopPlan | null;
  clearMultiStopPlan: () => void;
  recordDestinationVisit: (pt: GeoPoint) => void;

  // Live GPS Meter & Monitoring
  liveMeter: LiveMeterState;
  followUserLocation: boolean;
  setFollowUserLocation: (v: boolean) => void;
  pendingSessionCheckpoint: LiveSessionCheckpoint | null;
  trackingPrefs: TrackingPrefs;
  trackingHistory: TrackingHistoryRecord[];
  recordedGpsTrips: RecordedGpsTrip[];
  replayedTripId: string | null;
  setReplayedTripId: (id: string | null) => void;
  monitorRole: MonitorRole;
  setMonitorRole: (role: MonitorRole) => void;
  liveMonitorSessions: LiveMonitorSession[];
  startLiveMeter: (
    cfg: {
      mode: TransportMode;
      originLabel: string;
      destinationLabel: string;
      baseFare: number;
      baseKm: number;
      perKmRate: number;
      fareType: "regular" | "discounted";
      shareBeacon: boolean;
      allowedAudience: AllowedAudience;
      recordJourneyPath: boolean;
    },
    restored?: LiveSessionCheckpoint | null
  ) => void;
  restoreInterruptedSession: () => void;
  discardInterruptedSession: () => void;
  pauseLiveMeter: () => void;
  resumeLiveMeter: () => void;
  toggleLiveSharing: (enabled: boolean) => void;
  stopLiveMeter: (saveTrip?: boolean) => void;
  purgeExpiredTrackingHistory: () => void;
  deleteTrackingHistoryRecord: (sessionId: string) => void;
  deleteRecordedGpsTrip: (tripId: string) => void;
  userLiveTelemetry: UserLiveTelemetry;
  locateUserOnMap: () => void;
  stopLocateWatch: () => void;

  // Driver Portal & Fares
  driverProfile: DriverProfile | null;
  saveDriverProfile: (profile: DriverProfile) => void;
  leaveDriverPortal: () => void;
  fareReports: FareReport[];
  publishFareReport: (report: Omit<FareReport, "id" | "createdAt">) => void;
  deleteFareReport: (id: string) => void;

  // Community
  posts: CommunityPost[];
  addCommunityPost: (data: { kind: CommunityPost["kind"]; title: string; body: string; authorName: string }) => void;
  upvotePost: (id: string) => void;
  addPostComment: (postId: string, text: string) => void;

  // Saved Items & Recents
  savedPlaces: SavedPlace[];
  addSavedPlace: (place: Omit<SavedPlace, "id">) => void;
  deleteSavedPlace: (id: string) => void;
  savedRouteIds: string[];
  toggleSaveRoute: (routeId: string) => void;
  savedRouteAliases: Record<string, string>;
  renameSavedRouteAlias: (routeId: string, alias: string) => void;
  savedTrips: SavedTrip[];
  saveActiveTrip: () => void;
  renameSavedTrip: (tripId: string, title: string) => void;
  deleteSavedTrip: (tripId: string) => void;
  recentDestinations: RecentDestination[];
  clearRecentDestinations: () => void;

  // Offline Maps & Directory
  offlineDirectoryMeta: OfflineDirectoryMeta | null;
  offlineRegionState: Record<string, OfflineRegionStatus>;
  syncPublicOfflineDirectory: () => void;
  startOfflineDownload: (regionId: string) => Promise<void>;
  pauseOfflineDownload: (regionId: string) => void;
  deleteOfflineRegion: (regionId: string) => Promise<void>;
  clearAllOfflineData: () => Promise<void>;

  // Admin & Moderation
  adminRoutes: RouteData[];
  adminTerminals: AdminTerminal[];
  auditLogs: AuditLogEntry[];
  addAdminRoute: (route: Omit<RouteData, "id">) => void;
  updateRouteVerification: (routeId: string, status: VerificationStatus) => void;
  deleteAdminRoute: (routeId: string) => void;
  addAdminTerminal: (terminal: Omit<AdminTerminal, "id">) => void;
  deleteAdminTerminal: (id: string) => void;
  addAdminPlace: (place: Omit<MarinduquePlace, "id" | "source" | "lastVerifiedDate">) => void;
  deleteAdminPlace: (placeId: string) => void;
  deduplicateAdminPlaces: () => void;
  verifyOsmPlace: (placeId: string, status: MarinduquePlace["verificationStatus"]) => void;
  submitPlaceCorrection: (place: MarinduquePlace, issueType: string, notes: string) => void;
  resolvePlaceCorrection: (corrId: string, decision: "approved" | "rejected") => void;

  // Reports & SANI
  rideReports: RideReport[];
  addRideReport: (rep: Omit<RideReport, "id" | "createdAtMs">) => void;
  routeIssues: RouteIssue[];
  addRouteIssue: (issue: Omit<RouteIssue, "id" | "createdAtMs">) => void;
  saniMessages: SaniMessage[];
  sendSaniMessage: (text: string) => void;
  shareTextOrCopy: (text: string, title?: string) => void;
  focusGeoPointOnMap: (lat: number, lng: number, zoom?: number) => void;
}

const MoryonContext = createContext<MoryonContextValue | null>(null);

export const MoryonProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoc = useMemo(() => parseUrlLocation(), []);
  const [tab, setTab] = useState<MainTab>(initialLoc.tab);
  const [subScreen, setSubScreen] = useState<SubScreen>(initialLoc.subScreen);
  const [infoTopic, setInfoTopic] = useState<InfoTopic>("about");
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  // Core data
  const [stops, setStops] = useState<StopData[]>([]);
  const [routes, setRoutes] = useState<RouteData[]>([]);
  const [municipalities, setMunicipalities] = useState<MunicipalityData[]>([]);
  const allBarangays = useMemo(() => municipalities.flatMap((m) => m.barangays || []), [municipalities]);
  const [weather, setWeather] = useState<WeatherState>({ tempC: null, condition: null, humidity: null, windKmh: null });
  const [isOffline, setIsOffline] = useState<boolean>(typeof navigator !== "undefined" ? !navigator.onLine : false);

  // Preferences
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadInitialPrefs());

  // Map Camera & Controls
  const [camera, setCamera] = useState<CameraState>({ lat: 13.395, lng: 121.955, zoom: 10.6 });
  const [userLocation, setUserLocation] = useState<GeoPoint>({ name: "Boac Town Center", lat: 13.44661, lng: 121.84173 });
  const [mapSearch, setMapSearch] = useState("");
  const [selectedStop, setSelectedStop] = useState<StopData | null>(null);
  const [highlightedRouteId, setHighlightedRouteId] = useState<string | null>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  const [pinPickTarget, setPinPickTarget] = useState<null | "destination" | "Home" | "Work">(null);

  // Map Layers
  const [mapLayers, setMapLayers] = useState<Record<string, boolean>>(() => {
    const saved = readJson<{ layers?: Record<string, boolean> } | null>(STORAGE_KEYS.mapLayers, null);
    return { ...defaultMapLayersState(), ...(saved?.layers || {}) };
  });
  const [satelliteLabelsEnabled, setSatelliteLabelsEnabledState] = useState<boolean>(() => {
    const saved = readJson<{ satelliteLabelsEnabled?: boolean } | null>(STORAGE_KEYS.mapLayers, null);
    return typeof saved?.satelliteLabelsEnabled === "boolean" ? saved.satelliteLabelsEnabled : true;
  });
  const [municipalityBoundaries, setMunicipalityBoundaries] = useState<MunicipalityBoundary[]>([]);
  const [isLoadingMunicipalityBoundaries, setIsLoadingMunicipalityBoundaries] = useState(false);
  const muniBoundariesAttemptedRef = useRef(false);
  const [tileHealth, setTileHealth] = useState<TileHealthState>({
    status: "idle",
    loaded: 0,
    failed: 0,
    pending: 0,
    style: prefs.mapStyle
  });
  const [tileCacheClearTick, setTileCacheClearTick] = useState(0);

  // 3D Buildings
  const [is3DMode, setIs3DMode] = useState(false);
  const [buildings, setBuildings] = useState<OsmBuilding[]>([]);
  const [isLoadingBuildings, setIsLoadingBuildings] = useState(false);
  const [buildingError, setBuildingError] = useState<string | null>(null);
  const [buildingFilter, setBuildingFilter] = useState<BuildingFilter>("all");
  const [selectedBuilding, setSelectedBuilding] = useState<OsmBuilding | null>(null);
  const buildingFetchTimerRef = useRef<number | null>(null);
  const buildingFetchSeqRef = useRef(0);

  // Places & Env Layers
  const [osmPlaces, setOsmPlaces] = useState<MarinduquePlace[]>([]);
  const [adminPlaces, setAdminPlaces] = useState<MarinduquePlace[]>(() =>
    readJson<MarinduquePlace[]>(STORAGE_KEYS.adminPlaces, [])
  );
  const [placeCorrections, setPlaceCorrections] = useState<PlaceCorrection[]>(() =>
    readJson<PlaceCorrection[]>(STORAGE_KEYS.placeCorrections, [])
  );
  const [selectedPlace, setSelectedPlace] = useState<MarinduquePlace | null>(null);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [placesLoadedOnce, setPlacesLoadedOnce] = useState(false);
  const [envFeatures, setEnvFeatures] = useState<Record<string, EnvFeature[]>>({});
  const [envLoading, setEnvLoading] = useState<Record<string, boolean>>({});
  const envLoadingRef = useRef<Record<string, boolean>>({});
  const [osmSettlements, setOsmSettlements] = useState<IslandSettlement[]>(() =>
    readJson<IslandSettlement[]>(STORAGE_KEYS.osmSettlements, []) || []
  );
  const [cellSettlements, setCellSettlements] = useState<IslandSettlement[]>([]);
  const [cellStreets, setCellStreets] = useState<MapStreetLabel[]>([]);
  const [isLoadingSettlements, setIsLoadingSettlements] = useState(false);

  // Persisted Transit / Social / Tracking state
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(() => {
    const d = readJson<DriverProfile | null>(STORAGE_KEYS.driver, null);
    return d && isAllowedMode(d.vehicleType) ? d : null;
  });
  const [fareReports, setFareReports] = useState<FareReport[]>(() =>
    (readJson<FareReport[]>(STORAGE_KEYS.fares, []) || []).filter(
      (f) => f && f.fareRegular > 0 && isAllowedMode(f.vehicleType)
    )
  );
  const [posts, setPosts] = useState<CommunityPost[]>(() => readJson<CommunityPost[]>(STORAGE_KEYS.posts, []));
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() =>
    readJson<SavedPlace[]>(STORAGE_KEYS.savedPlaces, [])
  );
  const [savedRouteIds, setSavedRouteIds] = useState<string[]>(() =>
    readJson<string[]>(STORAGE_KEYS.savedRoutes, [])
  );
  const [savedRouteAliases, setSavedRouteAliases] = useState<Record<string, string>>(() =>
    readJson<Record<string, string>>(STORAGE_KEYS.savedRouteAliases, {}) || {}
  );
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>(() =>
    readJson<SavedTrip[]>(STORAGE_KEYS.savedTrips, [])
  );
  const [recentDestinations, setRecentDestinations] = useState<RecentDestination[]>(() =>
    readJson<RecentDestination[]>(STORAGE_KEYS.recentDestinations, []) || []
  );
  const [rideReports, setRideReports] = useState<RideReport[]>(() =>
    readJson<RideReport[]>(STORAGE_KEYS.rideReports, [])
  );
  const [routeIssues, setRouteIssues] = useState<RouteIssue[]>(() =>
    readJson<RouteIssue[]>(STORAGE_KEYS.routeIssues, [])
  );
  const [adminRoutes, setAdminRoutes] = useState<RouteData[]>(() =>
    (readJson<RouteData[]>(STORAGE_KEYS.adminRoutes, []) || []).filter((r) => r && isAllowedMode(r.mode || "jeepney"))
  );
  const [adminTerminals, setAdminTerminals] = useState<AdminTerminal[]>(() =>
    (readJson<AdminTerminal[]>(STORAGE_KEYS.adminTerminals, []) || []).filter(
      (t) => t && isAllowedMode(t.mode || "jeepney")
    )
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    readJson<AuditLogEntry[]>(STORAGE_KEYS.auditLogs, [])
  );
  const [offlineDirectoryMeta, setOfflineDirectoryMeta] = useState<OfflineDirectoryMeta | null>(() => {
    const snap = readJson<{ syncedAtMs?: number; routes?: RouteData[]; stops?: StopData[]; municipalities?: MunicipalityData[] } | null>(
      STORAGE_KEYS.offlineDirectory,
      null
    );
    if (!snap?.syncedAtMs) return null;
    const brgyCount = (snap.municipalities || []).flatMap((m) => m.barangays || []).length;
    return {
      syncedAtMs: snap.syncedAtMs,
      routesCount: snap.routes?.length || 0,
      stopsCount: snap.stops?.length || 0,
      barangaysCount: brgyCount
    };
  });
  const [offlineRegionState, setOfflineRegionState] = useState<Record<string, OfflineRegionStatus>>(() =>
    readJson<Record<string, OfflineRegionStatus>>(STORAGE_KEYS.offlineRegions, {}) || {}
  );

  // Trip Planning & Active Navigation
  const [originPoint, setOriginPoint] = useState<GeoPoint>({ name: "Boac Town Center", lat: 13.44661, lng: 121.84173 });
  const [destinationPoint, setDestinationPoint] = useState<GeoPoint | null>(null);
  const [activePlan, setActivePlan] = useState<TripPlan | null>(null);
  const [tripOptions, setTripOptions] = useState<TripOption[]>([]);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(0);
  const [isNavigatingTrip, setIsNavigatingTrip] = useState(false);
  const [navStepIndex, setNavStepIndex] = useState(0);
  const [multiStopPlan, setMultiStopPlan] = useState<MultiStopPlan | null>(null);

  // Live GPS Tracking & Monitoring
  const [liveMeter, setLiveMeter] = useState<LiveMeterState>(INITIAL_METER);
  const liveMeterRef = useRef<LiveMeterState>(INITIAL_METER);
  useEffect(() => {
    liveMeterRef.current = liveMeter;
  }, [liveMeter]);

  const [followUserLocation, setFollowUserLocation] = useState(true);
  const followUserRef = useRef(true);
  useEffect(() => {
    followUserRef.current = followUserLocation;
  }, [followUserLocation]);

  const isOfflineRef = useRef(isOffline);
  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  const [pendingSessionCheckpoint, setPendingSessionCheckpoint] = useState<LiveSessionCheckpoint | null>(() => {
    const ckpt = readJson<LiveSessionCheckpoint | null>(STORAGE_KEYS.liveSessionCheckpoint, null);
    if (ckpt && ckpt.sessionId && Date.now() - (ckpt.savedAtMs || 0) < 6 * 3600 * 1000) {
      return ckpt;
    }
    if (ckpt) writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
    return null;
  });
  const [trackingPrefs, setTrackingPrefs] = useState<TrackingPrefs>(() => ({
    allowedAudience: "private_only",
    recordJourneyPath: true,
    retentionDays: 30,
    ...(readJson<Partial<TrackingPrefs>>(STORAGE_KEYS.trackingPrefs, {}) || {})
  }));
  const [trackingHistory, setTrackingHistory] = useState<TrackingHistoryRecord[]>(() => {
    const nowMs = Date.now();
    return (readJson<TrackingHistoryRecord[]>(STORAGE_KEYS.trackingHistory, []) || []).filter(
      (h) => h && isAllowedMode(h.mode || "jeepney") && (!h.expiresAtMs || h.expiresAtMs > nowMs)
    );
  });
  const [recordedGpsTrips, setRecordedGpsTrips] = useState<RecordedGpsTrip[]>(() =>
    (readJson<RecordedGpsTrip[]>(STORAGE_KEYS.gpsTrips, []) || []).filter((t) => t && isAllowedMode(t.mode || "jeepney"))
  );
  const [replayedTripId, setReplayedTripId] = useState<string | null>(null);
  const [monitorRole, setMonitorRoleState] = useState<MonitorRole>(() =>
    readJson<string>(STORAGE_KEYS.monitorRole, "commuter") === "authorized_monitor"
      ? "authorized_monitor"
      : "commuter"
  );
  const gpsWatchIdRef = useRef<number | null>(null);
  const gpsTickTimerRef = useRef<number | null>(null);
  const locateWatchIdRef = useRef<number | null>(null);
  const locateNotifiedRef = useRef<boolean>(false);
  const [userLiveTelemetry, setUserLiveTelemetry] = useState<UserLiveTelemetry>(INITIAL_USER_TELEMETRY);
  const userLiveTelemetryRef = useRef<UserLiveTelemetry>(INITIAL_USER_TELEMETRY);
  useEffect(() => {
    userLiveTelemetryRef.current = userLiveTelemetry;
  }, [userLiveTelemetry]);

  const [saniMessages, setSaniMessages] = useState<SaniMessage[]>(WELCOME_SANI_MESSAGES);

  // Derived Datasets
  const mergedRoutes = useMemo<RouteData[]>(() => {
    const base = (routes || []).map((r) => ({
      ...r,
      mode: isAllowedMode(r.mode) ? r.mode : ("jeepney" as const),
      verificationStatus: r.verificationStatus || ("verified" as const),
      scheduleNote: r.scheduleNote || "",
      municipality: r.municipality || guessMunicipality(r.origin || r.name)
    }));
    const custom = (adminRoutes || []).map((r) => ({
      ...r,
      mode: isAllowedMode(r.mode) ? r.mode : ("jeepney" as const),
      color: r.color || (r.mode === "ferry" ? "#0369A1" : r.mode === "tricycle" ? "#2F6F4E" : "#B3122C"),
      stopIds: r.stopIds || [],
      coords: r.coords || [],
      distanceKm: Number(r.distanceKm) || 0,
      isCustomAdmin: true
    }));
    return [...base, ...custom];
  }, [routes, adminRoutes]);

  const terminalsAndPorts = useMemo<AdminTerminal[]>(() => {
    const base: AdminTerminal[] = (stops || [])
      .filter(
        (s) =>
          s.kind === "terminal" ||
          s.kind === "port" ||
          s.kind === "hub" ||
          ["balanacan", "boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id)
      )
      .map((s) => ({
        id: s.id,
        name: s.name,
        municipality: s.municipality || guessMunicipality(s.barangay || s.name),
        barangay: s.barangay || "",
        mode: s.kind === "port" || s.id === "balanacan" ? "ferry" : "jeepney",
        terminalType: s.kind === "port" || s.id === "balanacan" ? "ferry_port" : "jeepney_terminal",
        lat: s.lat,
        lng: s.lng,
        operatingHours: "",
        verificationStatus: "verified",
        isCustomAdmin: false
      }));
    const custom = (adminTerminals || []).map((t) => ({ ...t, isCustomAdmin: true }));
    return [...base, ...custom];
  }, [stops, adminTerminals]);

  const mergedPlaces = useMemo(
    () => getMergedPlaces(adminPlaces, stops, osmPlaces),
    [adminPlaces, stops, osmPlaces]
  );

  const verifiedHubs = useMemo(
    () => collectVerifiedHubs(stops, adminTerminals),
    [stops, adminTerminals]
  );

  const settlements = useMemo<IslandSettlement[]>(
    () =>
      buildMergedIslandSettlements({
        osmSettlements,
        cellSettlements,
        municipalities,
        stops
      }),
    [osmSettlements, cellSettlements, municipalities, stops]
  );

  const filteredBuildings = useMemo(() => {
    const safeList = (buildings || []).map(sanitizeBuildingPrivacy);
    if (buildingFilter === "business") return safeList.filter((b) => b.category === "business");
    if (buildingFilter === "house") return safeList.filter((b) => b.category === "house");
    if (buildingFilter === "civic") return safeList.filter((b) => b.category === "civic");
    return safeList;
  }, [buildings, buildingFilter]);

  const liveMonitorSessions = useMemo<LiveMonitorSession[]>(() => {
    const nowMs = Date.now();
    const list: LiveMonitorSession[] = [];
    const lm = liveMeter;
    if (lm.status !== "idle" && lm.points.length > 0) {
      const lastPt = lm.points[lm.points.length - 1];
      list.push({
        sessionId: lm.sessionId || "local_active_session",
        userId: "current_browser_user",
        displayName: driverProfile
          ? `${driverProfile.driverName} (#${driverProfile.bodyNumber || "MRQ"})`
          : "My Live GPS Device",
        tripCode: lm.tripCode || "MRQ-LIVE",
        mode: lm.mode,
        vehicleType: lm.mode,
        municipality: driverProfile?.municipality || nearestMunicipalityName(lastPt.lat, lastPt.lng),
        originName: lm.originLabel || "Current GPS",
        destinationName: lm.destinationLabel || activePlan?.toName || "In transit",
        latitude: lastPt.lat,
        longitude: lastPt.lng,
        accuracy: typeof lm.accuracyM === "number" ? lm.accuracyM : null,
        speed: typeof lm.speedKmh === "number" ? lm.speedKmh : null,
        heading: typeof lm.heading === "number" ? lm.heading : null,
        distanceKm: lm.distanceMeters / 1000,
        farePhp: lm.farePhp,
        pointCount: lm.points.length,
        status:
          lm.status === "paused"
            ? "paused"
            : isOffline
              ? "disconnected"
              : lm.status === "stale"
                ? "stale"
                : "active",
        sharingEnabled: !!lm.shareBeacon,
        allowedAudience: lm.shareBeacon ? lm.allowedAudience || "authorized_monitors" : "private_only",
        startTimeMs: lm.startedAtMs || nowMs,
        startedAtMs: lm.startedAtMs || nowMs,
        lastUpdatedAtMs: lm.lastFixMs || nowMs,
        elapsedSec: lm.elapsedSec,
        isOwnSession: true
      });
    }
    for (const h of (trackingHistory || []).slice(0, 8)) {
      if (nowMs - (h.endTimeMs || 0) > 6 * 3600 * 1000) continue;
      const lastPt = h.sampledPath?.length ? h.sampledPath[h.sampledPath.length - 1] : null;
      if (!lastPt) continue;
      list.push({
        sessionId: h.sessionId,
        userId: "current_browser_user",
        displayName: h.displayName || "My Completed Journey",
        tripCode: h.tripCode || "MRQ-END",
        mode: h.mode || "jeepney",
        vehicleType: h.vehicleType || h.mode || "jeepney",
        municipality: h.municipality || "Boac",
        originName: h.originName || "GPS Start",
        destinationName: h.destinationName || "GPS End",
        latitude: lastPt.lat,
        longitude: lastPt.lng,
        accuracy: typeof lastPt.acc === "number" ? lastPt.acc : null,
        speed: null,
        heading: null,
        distanceKm: Number(h.distanceKm || 0),
        farePhp: Number(h.farePhp || 0),
        pointCount: h.pointCount || h.sampledPath.length,
        status: "ended",
        sharingEnabled: false,
        allowedAudience: "private_only",
        startTimeMs: h.startTimeMs || nowMs,
        startedAtMs: h.startTimeMs || nowMs,
        lastUpdatedAtMs: h.endTimeMs || nowMs,
        elapsedSec: h.durationSeconds || 0,
        isOwnSession: true
      });
    }
    const isMonitor = monitorRole === "authorized_monitor";
    return list.filter((s) => {
      if (s.isOwnSession) return true;
      if (!s.sharingEnabled) return false;
      if (s.allowedAudience === "community_live") return true;
      if (s.allowedAudience === "authorized_monitors" && isMonitor) return true;
      return false;
    });
  }, [liveMeter, driverProfile, activePlan, isOffline, trackingHistory, monitorRole]);

  // Apply Theme, High Contrast, Text Size
  useEffect(() => {
    const apply = () => {
      const sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark = prefs.themeMode === "dark" || (prefs.themeMode === "system" && sysDark);
      document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
      document.documentElement.setAttribute("data-contrast", prefs.highContrast ? "high" : "normal");
      document.documentElement.setAttribute("data-text-size", prefs.textSize || "normal");
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", isDark ? "#120D0A" : "#F6EFE1");
    };
    apply();
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    if (mq && mq.addEventListener) {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [prefs.themeMode, prefs.highContrast, prefs.textSize]);

  // Sync offline directory snapshot helper
  const savePublicOfflineSnapshot = useCallback(
    (sList: StopData[], rList: RouteData[], mList: MunicipalityData[]) => {
      const brgyCount = mList.flatMap((m) => m.barangays || []).length;
      const snap = {
        syncedAtMs: Date.now(),
        stops: sList,
        routes: rList.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          mode: r.mode,
          color: r.color,
          distanceKm: r.distanceKm,
          stopIds: r.stopIds,
          coords: r.coords
        })),
        municipalities: mList,
        publicFareCount: fareReports.length
      };
      writeJson(STORAGE_KEYS.offlineDirectory, snap);
      setOfflineDirectoryMeta({
        syncedAtMs: snap.syncedAtMs,
        routesCount: snap.routes.length,
        stopsCount: snap.stops.length,
        barangaysCount: brgyCount
      });
    },
    [fareReports.length]
  );

  // Boot load JSON + weather
  useEffect(() => {
    let active = true;
    const hydrateFromOffline = () => {
      const snap = readJson<{
        syncedAtMs?: number;
        stops?: StopData[];
        routes?: RouteData[];
        municipalities?: MunicipalityData[];
      } | null>(STORAGE_KEYS.offlineDirectory, null);
      if (!snap) return false;
      setStops(snap.stops || []);
      setRoutes(snap.routes || []);
      setMunicipalities(snap.municipalities || []);
      return true;
    };
    hydrateFromOffline();

    (async () => {
      try {
        const [tRes, bRes] = await Promise.all([fetch("/data/moryongo_data.json"), fetch("/data/barangays.json")]);
        const transit = await tRes.json();
        const brgy = await bRes.json();
        if (!active) return;
        const sList: StopData[] = transit.stops || [];
        const rList: RouteData[] = (transit.routes || []).map((r: RouteData) => ({
          ...r,
          mode: isAllowedMode(r.mode) ? r.mode : "jeepney",
          fareRegular: null
        }));
        const mList: MunicipalityData[] = brgy.municipalities || [];
        setStops(sList);
        setRoutes(rList);
        setMunicipalities(mList);
        savePublicOfflineSnapshot(sList, rList, mList);
      } catch {
        if (!hydrateFromOffline()) {
          showToast("Could not load Marinduque data");
        }
      }
      const w = await fetchMarinduqueWeather();
      if (active && w) setWeather(w);

      // Background hydrate live island-wide OSM barangays, subdivisions, sitios, puroks & places
      if (active) {
        setIsLoadingSettlements(true);
        fetchIslandSettlements()
          .then((list) => {
            if (!active || !list.length) return;
            setOsmSettlements(list);
            writeJson(STORAGE_KEYS.osmSettlements, list);
          })
          .finally(() => {
            if (active) setIsLoadingSettlements(false);
          });

        fetchOsmPlaces(13.395, 121.955, true).then((res) => {
          if (!active || !res.ok || !res.places.length) return;
          setOsmPlaces((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            for (const p of res.places) byId.set(p.id, p);
            return Array.from(byId.values());
          });
          setPlacesLoadedOnce(true);
        });
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // History popstate + Online/Offline listeners + Escape shortcut
  useEffect(() => {
    const onPop = () => {
      const parsed = parseUrlLocation();
      setTab(parsed.tab);
      setSubScreen(parsed.subScreen);
    };
    const onOnline = () => {
      setIsOffline(false);
      setLiveMeter((prev) => {
        if (prev.status === "disconnected") {
          const next: LiveMeterState = {
            ...prev,
            status: "tracking",
            queuedOfflineUpdates: 0,
            syncWritesCount: prev.syncWritesCount + 1
          };
          return next;
        }
        return prev;
      });
    };
    const onOffline = () => {
      setIsOffline(true);
      setLiveMeter((prev) => (prev.status === "tracking" ? { ...prev, status: "disconnected" } : prev));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeModal) {
          setActiveModal(null);
        } else if (isPickingOnMap) {
          setIsPickingOnMap(false);
        } else if (isMapFullscreen) {
          setIsMapFullscreen(false);
        }
      }
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeModal, isPickingOnMap, isMapFullscreen]);

  // Navigation helpers
  const navigateTab = useCallback((next: MainTab) => {
    setTab(next);
    setSubScreen(null);
    const nextUrl = next === "map" ? "/" : `/${next}`;
    if (window.location.pathname !== nextUrl) window.history.pushState({}, "", nextUrl);
  }, []);

  const openSubScreen = useCallback((sub: SubScreen, topic: InfoTopic = "about") => {
    setTab("more");
    setSubScreen(sub);
    if (topic) setInfoTopic(topic);
    const slugMap: Record<string, string> = {
      fare_guide: "/fare",
      driver_portal: "/driver",
      live_dashboard: "/dashboard",
      offline_maps: "/offline",
      sani: "/more/sani"
    };
    const nextUrl = sub && slugMap[sub] ? slugMap[sub] : "/more";
    if (window.location.pathname !== nextUrl) window.history.pushState({}, "", nextUrl);
  }, []);

  const goBackFromSub = useCallback(() => {
    setSubScreen(null);
    setTab("more");
    if (window.location.pathname !== "/more") window.history.pushState({}, "", "/more");
  }, []);

  const closeModal = useCallback(() => setActiveModal(null), []);

  // Preferences
  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeJson(STORAGE_KEYS.prefs, next);
      return next;
    });
  }, []);

  // OSM Places Loader
  const loadOsmPlaces = useCallback(async (centerLat: number, centerLng: number, fullIsland = false) => {
    setIsLoadingPlaces(true);
    setPlacesError(null);
    const res = await fetchOsmPlaces(centerLat, centerLng, fullIsland);
    if (res.ok) {
      setOsmPlaces((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        for (const p of res.places) byId.set(p.id, p);
        return Array.from(byId.values());
      });
      setPlacesLoadedOnce(true);
    } else {
      setPlacesError("OpenStreetMap Overpass is busy right now. Showing verified MoryonGo places.");
    }
    setIsLoadingPlaces(false);
  }, []);

  // Houses, Buildings, Subdivisions & Street Labels Loader
  const scheduleFetchBuildings = useCallback(
    (immediate = false, overrideCam?: CameraState, override3D?: boolean) => {
      if (buildingFetchTimerRef.current) window.clearTimeout(buildingFetchTimerRef.current);
      const cam = overrideCam || camera;
      const mode3d = override3D !== undefined ? override3D : is3DMode;
      const wantsDetailed = !!(
        mapLayers.residential_buildings ||
        mapLayers.commercial_buildings ||
        mapLayers.subdivisions_sitios ||
        mapLayers.roads_streets
      );
      const minZoom = mode3d ? 14.2 : 13.8;
      if ((!mode3d && !wantsDetailed) || cam.zoom < minZoom) {
        setIsLoadingBuildings(false);
        return;
      }
      const cLat = Math.max(13.15, Math.min(13.59, cam.lat));
      const cLng = Math.max(121.79, Math.min(122.21, cam.lng));
      const cellLat = Math.floor(cLat / OSM_CELL_SIZE);
      const cellLng = Math.floor(cLng / OSM_CELL_SIZE);
      if (getCachedBuildingTile(cellLat, cellLng)) {
        const cached = collectNearbyCachedCellData(cellLat, cellLng);
        setBuildings(cached.buildings.length ? cached.buildings : collectNearbyCachedBuildings(cellLat, cellLng));
        if (cached.settlements.length) {
          setCellSettlements((prev) => {
            const m = new Map(prev.map((s) => [s.id, s]));
            for (const s of cached.settlements) m.set(s.id, s);
            return Array.from(m.values()).slice(-600);
          });
        }
        setCellStreets(cached.streets);
        setIsLoadingBuildings(false);
        setBuildingError(null);
        return;
      }
      buildingFetchTimerRef.current = window.setTimeout(
        async () => {
          const seq = ++buildingFetchSeqRef.current;
          setIsLoadingBuildings(true);
          setBuildingError(null);
          const result = await fetchBuildingCell(cellLat, cellLng);
          if (seq !== buildingFetchSeqRef.current) return;
          setBuildings(result.buildings);
          if (result.settlements.length) {
            setCellSettlements((prev) => {
              const m = new Map(prev.map((s) => [s.id, s]));
              for (const s of result.settlements) m.set(s.id, s);
              return Array.from(m.values()).slice(-600);
            });
          }
          setCellStreets(result.streets);
          setBuildingError(result.error);
          setIsLoadingBuildings(false);
        },
        immediate ? 40 : 200
      );
    },
    [
      camera,
      is3DMode,
      mapLayers.residential_buildings,
      mapLayers.commercial_buildings,
      mapLayers.subdivisions_sitios,
      mapLayers.roads_streets
    ]
  );

  // Trigger building/house/street fetch automatically when camera pans/zooms
  useEffect(() => {
    scheduleFetchBuildings(false);
  }, [
    camera.lat,
    camera.lng,
    camera.zoom,
    is3DMode,
    mapLayers.residential_buildings,
    mapLayers.commercial_buildings,
    mapLayers.subdivisions_sitios,
    mapLayers.roads_streets,
    scheduleFetchBuildings
  ]);

  const toggle3DMode = useCallback(() => {
    setIs3DMode((prev) => {
      const next = !prev;
      if (next) {
        if (prefs.mapStyle === "parchment") {
          updatePrefs({ mapStyle: "osm" });
          showToast("Switched to Street Map for 3D Buildings");
        }
        setCamera((c) => {
          const updated = c.zoom < 16 ? { ...c, zoom: 16.6 } : c;
          scheduleFetchBuildings(true, updated, true);
          return updated;
        });
      } else {
        setSelectedBuilding(null);
      }
      return next;
    });
  }, [prefs.mapStyle, updatePrefs, showToast, scheduleFetchBuildings]);

  // Layer Controls
  const persistLayers = useCallback((nextLayers: Record<string, boolean>, nextSatLabels: boolean) => {
    writeJson(STORAGE_KEYS.mapLayers, {
      layers: nextLayers,
      satelliteLabelsEnabled: nextSatLabels
    });
  }, []);

  const setSatelliteLabelsEnabled = useCallback(
    (v: boolean) => {
      setSatelliteLabelsEnabledState(v);
      persistLayers(mapLayers, v);
    },
    [mapLayers, persistLayers]
  );

  const setMapLayerEnabled = useCallback(
    (layerId: string, enabled: boolean) => {
      setMapLayers((prev) => {
        const next = { ...prev, [layerId]: !!enabled };
        persistLayers(next, satelliteLabelsEnabled);
        return next;
      });
      if (!enabled) return;

      if (layerId === "municipality_boundaries" && !muniBoundariesAttemptedRef.current) {
        muniBoundariesAttemptedRef.current = true;
        setIsLoadingMunicipalityBoundaries(true);
        fetchMunicipalityBoundaries().then((res) => {
          if (res.length) setMunicipalityBoundaries(res);
          setIsLoadingMunicipalityBoundaries(false);
        });
      }

      if (layerId.startsWith("places_") && !placesLoadedOnce && !isLoadingPlaces) {
        loadOsmPlaces(camera.lat, camera.lng, true);
      }

      const envLayerIds = ["parks_natural", "coastlines_beaches", "rivers_waterways", "barangay_boundaries", "roads_streets"];
      if (envLayerIds.includes(layerId) && !envFeatures[layerId] && !envLoadingRef.current[layerId]) {
        envLoadingRef.current[layerId] = true;
        setEnvLoading((prev) => ({ ...prev, [layerId]: true }));
        fetchOsmEnvLayer(layerId).then((list) => {
          setEnvFeatures((prev) => ({ ...prev, [layerId]: list }));
          envLoadingRef.current[layerId] = false;
          setEnvLoading((prev) => ({ ...prev, [layerId]: false }));
        });
      }
    },
    [persistLayers, satelliteLabelsEnabled, placesLoadedOnce, isLoadingPlaces, loadOsmPlaces, camera.lat, camera.lng, envFeatures]
  );

  const clearOptionalMapLayers = useCallback(() => {
    const def = defaultMapLayersState();
    // Optional layers become false; non-optional remain true
    setMapLayers((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(def)) {
        next[k] = k === "jeepney_routes" || k === "all_stops" || k === "active_journey";
      }
      persistLayers(next, satelliteLabelsEnabled);
      return next;
    });
  }, [persistLayers, satelliteLabelsEnabled]);

  const restoreDefaultMapSettings = useCallback(() => {
    const def = defaultMapLayersState();
    updatePrefs({ mapStyle: "osm" });
    setSatelliteLabelsEnabledState(true);
    setMapLayers(def);
    persistLayers(def, true);
  }, [updatePrefs, persistLayers]);

  const retryNetworkTiles = useCallback(() => {
    setTileCacheClearTick((t) => t + 1);
    setTileHealth({ status: "loading", loaded: 0, failed: 0, pending: 0, style: prefs.mapStyle });
  }, [prefs.mapStyle]);

  // Recent destination recorder
  const recordDestinationVisit = useCallback(
    (pt: GeoPoint) => {
      if (!prefs.recordRecentDestinations || !pt?.name) return;
      const cleanName = pt.name.trim();
      if (!cleanName || cleanName === "Pinned location") return;
      const now = Date.now();
      const muni = nearestMunicipalityName(pt.lat, pt.lng);
      setRecentDestinations((prev) => {
        const list = [...prev];
        const idx = list.findIndex((r) => r.name.toLowerCase() === cleanName.toLowerCase());
        if (idx >= 0) {
          const item = { ...list[idx], lastUsedAtMs: now, searchCount: (list[idx].searchCount || 1) + 1 };
          list.splice(idx, 1);
          list.unshift(item);
        } else {
          list.unshift({
            id: "rec_" + now,
            name: cleanName,
            municipality: muni,
            lat: pt.lat,
            lng: pt.lng,
            searchCount: 1,
            lastUsedAtMs: now
          });
        }
        const trimmed = list.slice(0, 12);
        writeJson(STORAGE_KEYS.recentDestinations, trimmed);
        return trimmed;
      });
    },
    [prefs.recordRecentDestinations]
  );

  // Trip planning
  const planAndFocusTrip = useCallback(
    (fromPt: GeoPoint, toPt: GeoPoint): TripPlan | null => {
      setOriginPoint(fromPt);
      setDestinationPoint(toPt);
      const { activePlan: best, options } = computeTripOptions({
        fromPt,
        toPt,
        stops,
        routes: mergedRoutes,
        fareReports,
        fareType: prefs.fareType,
        preferredMode: prefs.preferredMode,
        routePreference: prefs.routePreference
      });
      setTripOptions(options);
      setSelectedOptionIndex(0);
      setActivePlan(best);
      setIsNavigatingTrip(false);
      setNavStepIndex(0);
      setSelectedStop(null);
      setSelectedPlace(null);
      setSelectedBuilding(null);
      if (best) {
        recordDestinationVisit(toPt);
        setCamera({ lat: (fromPt.lat + toPt.lat) / 2, lng: (fromPt.lng + toPt.lng) / 2, zoom: 11.4 });
      }
      return best;
    },
    [stops, mergedRoutes, fareReports, prefs.fareType, prefs.preferredMode, prefs.routePreference, recordDestinationVisit]
  );

  const selectTripOption = useCallback(
    (idx: number) => {
      const opt = tripOptions[idx];
      if (!opt) return;
      setSelectedOptionIndex(idx);
      setActivePlan(opt.plan);
      setNavStepIndex(0);
    },
    [tripOptions]
  );

  const clearTripPlan = useCallback(() => {
    setActivePlan(null);
    setTripOptions([]);
    setDestinationPoint(null);
    setIsNavigatingTrip(false);
    setNavStepIndex(0);
    setMultiStopPlan(null);
  }, []);

  const startTurnByTurnNavigation = useCallback(() => {
    if (!activePlan) return;
    setIsNavigatingTrip(true);
    setNavStepIndex(0);
    setCamera((c) => ({ ...c, lat: originPoint.lat, lng: originPoint.lng, zoom: Math.max(c.zoom, 13.8) }));
    showToast("Turn-by-turn navigation started");
  }, [activePlan, originPoint.lat, originPoint.lng, showToast]);

  const runMultiStopJourney = useCallback(
    (waypoints: GeoPoint[]) => {
      const res = computeMultiStopJourney({
        waypoints,
        stops,
        routes: mergedRoutes,
        fareReports,
        fareType: prefs.fareType,
        preferredMode: prefs.preferredMode,
        routePreference: prefs.routePreference
      });
      if (res) {
        setMultiStopPlan(res);
        const firstConn = res.segments.find((s) => s.connected)?.plan || null;
        setActivePlan(firstConn);
        setIsNavigatingTrip(false);
        setNavStepIndex(0);
        for (const w of waypoints.slice(1)) recordDestinationVisit(w);
      }
      return res;
    },
    [stops, mergedRoutes, fareReports, prefs.fareType, prefs.preferredMode, prefs.routePreference, recordDestinationVisit]
  );

  const clearMultiStopPlan = useCallback(() => {
    setMultiStopPlan(null);
  }, []);

  // Map Pin Picker
  const startMapPinPicker = useCallback(
    (target: "destination" | "Home" | "Work") => {
      setIsPickingOnMap(true);
      setPinPickTarget(target);
      setActiveModal(null);
      setTab("map");
      setSubScreen(null);
      showToast(
        prefs.language === "fil"
          ? "Igalaw ang mapa para itapat ang pin at pindutin ang Confirm Pin"
          : "Pan the map under the crosshair and tap Confirm Pin"
      );
    },
    [prefs.language, showToast]
  );

  const cancelMapPinPicker = useCallback(() => {
    setIsPickingOnMap(false);
    setPinPickTarget(null);
  }, []);

  const confirmMapPinPick = useCallback(() => {
    const pickedLat = camera.lat;
    const pickedLng = camera.lng;
    const target = pinPickTarget;
    setIsPickingOnMap(false);
    setPinPickTarget(null);
    const pt: GeoPoint = {
      name:
        target === "Home" || target === "Work"
          ? target
          : `Pinned (${pickedLat.toFixed(4)}, ${pickedLng.toFixed(4)})`,
      lat: pickedLat,
      lng: pickedLng
    };
    if (target === "Home" || target === "Work") {
      setSavedPlaces((prev) => {
        const filtered = prev.filter((p) => p.label.toLowerCase() !== target.toLowerCase());
        const next = [
          ...filtered,
          { id: "sp_" + Date.now(), label: target, name: `${target} (${nearestMunicipalityName(pickedLat, pickedLng)})`, lat: pickedLat, lng: pickedLng }
        ];
        writeJson(STORAGE_KEYS.savedPlaces, next);
        return next;
      });
      showToast(`${target} location pinned`);
    } else {
      const plan = planAndFocusTrip(originPoint, pt);
      if (!plan) showToast("No direct route found near that pin");
      else showToast("Route planned to pinned location");
    }
  }, [camera.lat, camera.lng, pinPickTarget, originPoint, planAndFocusTrip, showToast]);

  // Audit Log helper
  const appendAuditLog = useCallback(
    (action: string, entityType: string, entityId: string, summary: string) => {
      const entry: AuditLogEntry = {
        id: "aud_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        action,
        entityType,
        entityId,
        summary,
        actor: driverProfile ? driverProfile.driverName : "Web Admin",
        createdAtMs: Date.now()
      };
      setAuditLogs((prev) => {
        const next = [entry, ...prev].slice(0, 200);
        writeJson(STORAGE_KEYS.auditLogs, next);
        return next;
      });
    },
    [driverProfile]
  );

  // Live GPS Meter Engine
  const stopLocateWatch = useCallback(() => {
    if (locateWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locateWatchIdRef.current);
      locateWatchIdRef.current = null;
    }
    locateNotifiedRef.current = false;
    setUserLiveTelemetry((prev) => ({
      ...prev,
      watching: false,
      trail: [],
      distanceMeters: 0,
      speedKmh: null,
      error: null
    }));
  }, []);

  const stopGpsTimers = useCallback(() => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    if (gpsTickTimerRef.current !== null) {
      window.clearInterval(gpsTickTimerRef.current);
      gpsTickTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopGpsTimers();
      if (locateWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locateWatchIdRef.current);
        locateWatchIdRef.current = null;
      }
    };
  }, [stopGpsTimers]);

  const saveCheckpointToStorage = useCallback((m: LiveMeterState) => {
    if (!m || m.status === "idle" || !m.sessionId) {
      writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
      return;
    }
    const ckpt: LiveSessionCheckpoint = {
      sessionId: m.sessionId,
      tripCode: m.tripCode,
      mode: m.mode,
      originLabel: m.originLabel,
      destinationLabel: m.destinationLabel,
      baseFare: m.baseFare,
      baseKm: m.baseKm,
      perKmRate: m.perKmRate,
      fareType: m.fareType,
      distanceMeters: m.distanceMeters,
      elapsedSec: m.elapsedSec,
      shareBeacon: m.shareBeacon,
      allowedAudience: m.allowedAudience,
      recordJourneyPath: m.recordJourneyPath,
      retentionDays: m.retentionDays,
      startedAtMs: m.startedAtMs,
      lastFixMs: m.lastFixMs,
      points: m.points.slice(-120),
      savedAtMs: Date.now()
    };
    writeJson(STORAGE_KEYS.liveSessionCheckpoint, ckpt);
  }, []);

  const startLiveMeter = useCallback(
    (
      cfg: {
        mode: TransportMode;
        originLabel: string;
        destinationLabel: string;
        baseFare: number;
        baseKm: number;
        perKmRate: number;
        fareType: "regular" | "discounted";
        shareBeacon: boolean;
        allowedAudience: AllowedAudience;
        recordJourneyPath: boolean;
      },
      restoredCheckpoint: LiveSessionCheckpoint | null = null
    ) => {
      if (!navigator.geolocation) {
        showToast("Browser Geolocation is not supported on this device");
        return;
      }
      stopGpsTimers();
      if (locateWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locateWatchIdRef.current);
        locateWatchIdRef.current = null;
      }
      const mode: TransportMode = isAllowedMode(cfg.mode) ? cfg.mode : "jeepney";
      const baseFare = Math.max(0, Number(cfg.baseFare) || 13);
      const baseKm = Math.max(0, Number(cfg.baseKm) || 4);
      const perKmRate = Math.max(0, Number(cfg.perKmRate) || 1.8);
      const fareType: "regular" | "discounted" = cfg.fareType === "discounted" ? "discounted" : "regular";
      const shareBeacon = !!cfg.shareBeacon;
      const allowedAudience: AllowedAudience = shareBeacon
        ? cfg.allowedAudience === "community_live" || cfg.allowedAudience === "authorized_monitors"
          ? cfg.allowedAudience
          : "authorized_monitors"
        : "private_only";
      const recordJourneyPath = cfg.recordJourneyPath !== false;
      const retentionDays = 30;
      const nextTrackingPrefs: TrackingPrefs = { allowedAudience, recordJourneyPath, retentionDays };
      setTrackingPrefs(nextTrackingPrefs);
      writeJson(STORAGE_KEYS.trackingPrefs, nextTrackingPrefs);
      setReplayedTripId(null);
      setPendingSessionCheckpoint(null);
      setFollowUserLocation(true);

      const nowMs = Date.now();
      const sessionId =
        restoredCheckpoint?.sessionId || `sess_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const tripCode = restoredCheckpoint?.tripCode || `MRQ-${String(nowMs).slice(-4)}`;
      const initialPoints = restoredCheckpoint?.points ? restoredCheckpoint.points.slice() : [];
      const initialDistM = restoredCheckpoint?.distanceMeters || 0;

      const initialState: LiveMeterState = {
        sessionId,
        tripCode,
        status: initialPoints.length ? "tracking" : "acquiring",
        mode,
        originLabel: (cfg.originLabel || "Current GPS").trim(),
        destinationLabel: (cfg.destinationLabel || activePlan?.toName || "").trim(),
        baseFare,
        baseKm,
        perKmRate,
        fareType,
        distanceMeters: initialDistM,
        farePhp: computeLiveMeterFare(initialDistM, baseFare, baseKm, perKmRate, fareType),
        speedKmh: null,
        heading: null,
        accuracyM: null,
        elapsedSec: restoredCheckpoint?.elapsedSec || 0,
        points: initialPoints,
        shareBeacon,
        allowedAudience,
        recordJourneyPath,
        retentionDays,
        lastFixMs: restoredCheckpoint?.lastFixMs || 0,
        startedAtMs: restoredCheckpoint?.startedAtMs || nowMs,
        lastCloudSyncMs: 0,
        syncWritesCount: 0,
        queuedOfflineUpdates: 0,
        error: null
      };
      liveMeterRef.current = initialState;
      setLiveMeter(initialState);
      saveCheckpointToStorage(initialState);

      gpsWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const cur = liveMeterRef.current;
          if (cur.status === "paused" || cur.status === "idle") return;
          const { latitude, longitude, accuracy, speed, heading } = pos.coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
          const now = Date.now();
          const accRounded =
            typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 ? Math.round(accuracy) : null;
          let hdg = typeof heading === "number" && Number.isFinite(heading) && heading >= 0 ? heading : cur.heading;

          // Reject only severe GPS accuracy outliers (> 150m) so real walking & transit tracks smoothly
          if (typeof accuracy === "number" && accuracy > 150) {
            setLiveMeter((prev) => ({
              ...prev,
              accuracyM: accRounded,
              heading: hdg,
              status: cur.points.length > 0 ? prev.status : "acquiring"
            }));
            return;
          }

          let nextPoints = cur.points;
          let nextDist = cur.distanceMeters;
          let movedMeters = 0;
          let nextSpeed = cur.speedKmh;
          const prevPt = cur.points[cur.points.length - 1];

          if (prevPt) {
            const dMeters = haversineKm(prevPt.lat, prevPt.lng, latitude, longitude) * 1000;
            const dtSec = Math.max(0.5, (now - prevPt.ts) / 1000);
            const impliedMps = dMeters / dtSec;
            if (impliedMps > 42) {
              setLiveMeter((prev) => ({
                ...prev,
                accuracyM: accRounded,
                heading: hdg,
                lastFixMs: now,
                status: isOfflineRef.current ? "disconnected" : "tracking"
              }));
              return;
            }
            if (hdg === null && dMeters >= 1.2) {
              hdg = bearingDeg(prevPt.lat, prevPt.lng, latitude, longitude);
            } else if (typeof heading !== "number" || !Number.isFinite(heading) || heading < 0) {
              if (dMeters >= 1.2) {
                hdg = bearingDeg(prevPt.lat, prevPt.lng, latitude, longitude);
              }
            }
            const walkThresholdOk =
              dMeters >= 1.5 && (dMeters >= 2.6 || !accRounded || dMeters >= accRounded * 0.25 || dtSec >= 2.2);
            if (walkThresholdOk) {
              movedMeters = dMeters;
              nextDist += dMeters;
              nextPoints = [...cur.points, { lat: latitude, lng: longitude, ts: now, acc: accRounded }];
              if (nextPoints.length > 600) {
                nextPoints = nextPoints.filter((_, idx) => idx % 2 === 0 || idx === nextPoints.length - 1);
              }
            }
            nextSpeed =
              typeof speed === "number" && Number.isFinite(speed) && speed >= 0
                ? Number((speed * 3.6).toFixed(1))
                : dMeters >= 1.2
                  ? Number((impliedMps * 3.6).toFixed(1))
                  : 0;
          } else {
            nextPoints = [{ lat: latitude, lng: longitude, ts: now, acc: accRounded }];
            nextSpeed =
              typeof speed === "number" && Number.isFinite(speed) && speed >= 0 ? Number((speed * 3.6).toFixed(1)) : 0;
          }

          const syncIntervalMs = movedMeters >= 4 ? 3000 : 15000;
          let lastCloudSyncMs = cur.lastCloudSyncMs;
          let syncWritesCount = cur.syncWritesCount;
          let queuedOfflineUpdates = cur.queuedOfflineUpdates;
          const shouldSync = now - cur.lastCloudSyncMs >= syncIntervalMs;
          if (shouldSync) {
            if (isOfflineRef.current) {
              queuedOfflineUpdates += 1;
            } else {
              lastCloudSyncMs = now;
              syncWritesCount += 1;
              queuedOfflineUpdates = 0;
            }
          }

          const nextState: LiveMeterState = {
            ...cur,
            accuracyM: accRounded,
            heading: hdg,
            speedKmh: nextSpeed,
            distanceMeters: nextDist,
            points: nextPoints,
            lastFixMs: now,
            status: isOfflineRef.current ? "disconnected" : "tracking",
            error: null,
            farePhp: computeLiveMeterFare(nextDist, cur.baseFare, cur.baseKm, cur.perKmRate, cur.fareType),
            lastCloudSyncMs,
            syncWritesCount,
            queuedOfflineUpdates
          };
          liveMeterRef.current = nextState;
          setLiveMeter(nextState);
          if (shouldSync) saveCheckpointToStorage(nextState);

          setUserLocation({ name: "Live GPS", lat: latitude, lng: longitude });
          setUserLiveTelemetry((prev) => ({
            ...prev,
            watching: true,
            accuracyM: accRounded,
            speedKmh: nextSpeed,
            heading: hdg,
            lastFixMs: now,
            error: null
          }));
          if (followUserRef.current) {
            setCamera((c) => ({ ...c, lat: latitude, lng: longitude, zoom: Math.max(c.zoom, 15.2) }));
          }
        },
        (err) => {
          const errMsg =
            err?.code === 1
              ? "Location permission denied. Allow location access in your browser settings to use Live GPS Tracking."
              : err?.message || "GPS signal unavailable";
          setLiveMeter((prev) => ({ ...prev, status: "error", error: errMsg }));
          showToast(errMsg);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );

      gpsTickTimerRef.current = window.setInterval(() => {
        setLiveMeter((prev) => {
          if (!["tracking", "acquiring", "stale", "disconnected"].includes(prev.status)) return prev;
          let nextStatus = prev.status;
          if (isOfflineRef.current) nextStatus = "disconnected";
          else if (prev.lastFixMs > 0 && Date.now() - prev.lastFixMs > 35000) nextStatus = "stale";
          return { ...prev, elapsedSec: prev.elapsedSec + 1, status: nextStatus };
        });
      }, 1000);

      showToast(restoredCheckpoint ? `Resumed Live GPS session ${tripCode}` : "Live GPS tracking started");
    },
    [activePlan, stopGpsTimers, saveCheckpointToStorage, showToast]
  );

  const restoreInterruptedSession = useCallback(() => {
    if (!pendingSessionCheckpoint) return;
    startLiveMeter(pendingSessionCheckpoint, pendingSessionCheckpoint);
  }, [pendingSessionCheckpoint, startLiveMeter]);

  const discardInterruptedSession = useCallback(() => {
    setPendingSessionCheckpoint(null);
    writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
    showToast("Previous interrupted session ended");
  }, [showToast]);

  const pauseLiveMeter = useCallback(() => {
    setLiveMeter((prev) => {
      if (!["tracking", "stale", "acquiring", "disconnected"].includes(prev.status)) return prev;
      const next: LiveMeterState = { ...prev, status: "paused" };
      saveCheckpointToStorage(next);
      return next;
    });
    showToast("Live tracking paused");
  }, [saveCheckpointToStorage, showToast]);

  const resumeLiveMeter = useCallback(() => {
    setLiveMeter((prev) => {
      if (prev.status !== "paused") return prev;
      const next: LiveMeterState = {
        ...prev,
        status: isOfflineRef.current ? "disconnected" : "tracking",
        lastFixMs: Date.now()
      };
      saveCheckpointToStorage(next);
      return next;
    });
    showToast("Live tracking resumed");
  }, [saveCheckpointToStorage, showToast]);

  const toggleLiveSharing = useCallback(
    (enabled: boolean) => {
      setLiveMeter((prev) => {
        if (prev.status === "idle") return prev;
        const nextAudience: AllowedAudience = enabled
          ? prev.allowedAudience === "private_only"
            ? "authorized_monitors"
            : prev.allowedAudience
          : "private_only";
        const next: LiveMeterState = { ...prev, shareBeacon: !!enabled, allowedAudience: nextAudience };
        saveCheckpointToStorage(next);
        showToast(
          enabled
            ? `Sharing live location (${audienceLabel(nextAudience)})`
            : "Stopped sharing live location — session is now Private"
        );
        return next;
      });
    },
    [saveCheckpointToStorage, showToast]
  );

  const stopLiveMeter = useCallback(
    (saveTrip = true) => {
      stopGpsTimers();
      const m = liveMeterRef.current;
      const endMs = Date.now();
      if (saveTrip && (m.distanceMeters > 0 || m.points.length > 0)) {
        const distKm = Number((m.distanceMeters / 1000).toFixed(3));
        const distanceReliable = m.points.length >= 2 && m.distanceMeters >= 15;
        const firstPt = m.points[0];
        const muni = firstPt ? nearestMunicipalityName(firstPt.lat, firstPt.lng) : "Boac";
        const trip: RecordedGpsTrip = {
          id: "gpstrip_" + endMs,
          mode: m.mode,
          originLabel: m.originLabel || "Recorded GPS Start",
          destinationLabel: m.destinationLabel || "Recorded GPS End",
          distanceKm: distKm,
          farePhp: m.farePhp,
          fareType: m.fareType,
          elapsedSec: m.elapsedSec,
          points: m.recordJourneyPath ? m.points.slice(0, 600) : [],
          startedAtMs: m.startedAtMs || endMs,
          endedAtMs: endMs
        };
        setRecordedGpsTrips((prev) => {
          const next = [trip, ...prev];
          writeJson(STORAGE_KEYS.gpsTrips, next);
          return next;
        });

        const historyRec: TrackingHistoryRecord = {
          sessionId: m.sessionId || `sess_${endMs}`,
          tripCode: m.tripCode || `MRQ-${String(endMs).slice(-4)}`,
          displayName: driverProfile ? driverProfile.driverName : "Commuter",
          mode: m.mode,
          vehicleType: m.mode,
          municipality: muni,
          originName: trip.originLabel,
          destinationName: trip.destinationLabel,
          startTimeMs: m.startedAtMs || endMs,
          startedAtMs: m.startedAtMs || endMs,
          endTimeMs: endMs,
          endedAtMs: endMs,
          durationSeconds: m.elapsedSec,
          distanceKm: distKm,
          distanceReliable,
          farePhp: m.farePhp,
          pointCount: m.points.length,
          sampledPath: m.recordJourneyPath ? m.points.slice(0, 200) : [],
          expiresAtMs: endMs + (m.retentionDays || 30) * 24 * 3600 * 1000,
          retentionExpiresAtMs: endMs + (m.retentionDays || 30) * 24 * 3600 * 1000
        };
        setTrackingHistory((prev) => {
          const next = [historyRec, ...prev];
          writeJson(STORAGE_KEYS.trackingHistory, next);
          return next;
        });
        showToast(`Journey ended & saved · ${distKm.toFixed(2)} km · ${formatPeso(m.farePhp)}`);
      } else {
        showToast("Live GPS tracking ended");
      }
      const resetState: LiveMeterState = {
        ...INITIAL_METER,
        mode: m.mode,
        originLabel: m.originLabel,
        destinationLabel: m.destinationLabel,
        baseFare: m.baseFare,
        baseKm: m.baseKm,
        perKmRate: m.perKmRate,
        fareType: m.fareType,
        farePhp: applyFareType(m.baseFare, m.fareType) || m.baseFare
      };
      liveMeterRef.current = resetState;
      setLiveMeter(resetState);
      setPendingSessionCheckpoint(null);
      writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
    },
    [driverProfile, stopGpsTimers, showToast]
  );

  const purgeExpiredTrackingHistory = useCallback(() => {
    const nowMs = Date.now();
    setTrackingHistory((prev) => {
      const next = prev.filter((h) => !h.expiresAtMs || h.expiresAtMs > nowMs);
      const removed = prev.length - next.length;
      writeJson(STORAGE_KEYS.trackingHistory, next);
      showToast(removed > 0 ? `Purged ${removed} expired journey record(s)` : "No expired history records found");
      return next;
    });
  }, [showToast]);

  const deleteTrackingHistoryRecord = useCallback(
    (sessionId: string) => {
      setTrackingHistory((prev) => {
        const next = prev.filter((h) => h.sessionId !== sessionId);
        writeJson(STORAGE_KEYS.trackingHistory, next);
        return next;
      });
      showToast("Deleted journey record");
    },
    [showToast]
  );

  const deleteRecordedGpsTrip = useCallback(
    (tripId: string) => {
      setRecordedGpsTrips((prev) => {
        const next = prev.filter((t) => t.id !== tripId);
        writeJson(STORAGE_KEYS.gpsTrips, next);
        return next;
      });
      setReplayedTripId((cur) => (cur === tripId ? null : cur));
      showToast("Deleted recorded GPS trip");
    },
    [showToast]
  );

  const setMonitorRole = useCallback((role: MonitorRole) => {
    setMonitorRoleState(role);
    writeJson(STORAGE_KEYS.monitorRole, role);
  }, []);

  const locateUserOnMap = useCallback(() => {
    setFollowUserLocation(true);
    if (!navigator.geolocation) {
      showToast("Browser GPS is unavailable on this device");
      return;
    }

    // If live meter is already running, re-center immediately on live GPS fix
    if (gpsWatchIdRef.current !== null) {
      setCamera((c) => ({ ...c, lat: userLocation.lat, lng: userLocation.lng, zoom: Math.max(c.zoom, 15.2) }));
      return;
    }

    // If passive walking GPS watch is already running, re-center smoothly without restarting watcher
    if (locateWatchIdRef.current !== null && userLiveTelemetryRef.current.lastFixMs > 0) {
      setCamera((c) => ({ ...c, lat: userLocation.lat, lng: userLocation.lng, zoom: Math.max(c.zoom, 15.4) }));
      return;
    }

    if (locateWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(locateWatchIdRef.current);
      locateWatchIdRef.current = null;
    }
    locateNotifiedRef.current = false;

    setUserLiveTelemetry((prev) => ({ ...prev, watching: true, error: null }));

    const handleWalkFix = (pos: GeolocationPosition, isInitialSnap: boolean) => {
      const { latitude, longitude, accuracy, speed, heading } = pos.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      const now = Date.now();
      const accRounded =
        typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 ? Math.round(accuracy) : null;

      // Ignore severe outliers (> 220m) during continuous walking tracking
      if (typeof accuracy === "number" && accuracy > 220) {
        setUserLiveTelemetry((prev) => ({ ...prev, watching: true, accuracyM: accRounded }));
        return;
      }

      const prevTel = userLiveTelemetryRef.current;
      const prevPt = prevTel.trail[prevTel.trail.length - 1];
      let nextTrail = prevTel.trail;
      let nextDist = prevTel.distanceMeters;
      let nextSpeed: number | null =
        typeof speed === "number" && Number.isFinite(speed) && speed >= 0 ? Number((speed * 3.6).toFixed(1)) : null;
      let nextHeading: number | null =
        typeof heading === "number" && Number.isFinite(heading) && heading >= 0 ? heading : prevTel.heading;

      if (prevPt) {
        const dMeters = haversineKm(prevPt.lat, prevPt.lng, latitude, longitude) * 1000;
        const dtSec = Math.max(0.4, (now - prevPt.ts) / 1000);
        const impliedMps = dMeters / dtSec;
        if (impliedMps > 42) return;

        if ((typeof heading !== "number" || !Number.isFinite(heading) || heading < 0) && dMeters >= 1.2) {
          nextHeading = bearingDeg(prevPt.lat, prevPt.lng, latitude, longitude);
        }
        if (nextSpeed === null) {
          nextSpeed = dMeters >= 1.2 ? Number((impliedMps * 3.6).toFixed(1)) : 0;
        }
        if (dMeters >= 1.5 && (dMeters >= 2.5 || !accRounded || dMeters >= accRounded * 0.25 || dtSec >= 2.2)) {
          nextDist += dMeters;
          nextTrail = [...prevTel.trail, { lat: latitude, lng: longitude, ts: now, acc: accRounded }].slice(-180);
        }
      } else {
        nextTrail = [{ lat: latitude, lng: longitude, ts: now, acc: accRounded }];
        if (nextSpeed === null) nextSpeed = 0;
      }

      const pt: GeoPoint = { name: "Live Walking GPS", lat: latitude, lng: longitude };
      setUserLocation(pt);
      setOriginPoint(pt);
      setUserLiveTelemetry({
        watching: true,
        accuracyM: accRounded,
        speedKmh: nextSpeed,
        heading: nextHeading,
        distanceMeters: nextDist,
        lastFixMs: now,
        trail: nextTrail,
        error: null
      });

      if (followUserRef.current) {
        setCamera((c) => ({
          ...c,
          lat: latitude,
          lng: longitude,
          zoom: isInitialSnap ? Math.max(c.zoom, 15.6) : Math.max(c.zoom, 14.5)
        }));
      }

      if (!locateNotifiedRef.current) {
        locateNotifiedRef.current = true;
        showToast("Live GPS active — tracking your walking movement");
      }
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => handleWalkFix(pos, true),
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
    );

    locateWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => handleWalkFix(pos, false),
      (err) => {
        const msg =
          err?.code === 1
            ? "Location permission denied. Enable GPS access in browser settings to track your walk."
            : "Waiting for GPS signal… step outdoors for accurate tracking.";
        setUserLiveTelemetry((prev) => ({
          ...prev,
          watching: err?.code !== 1,
          error: msg
        }));
        if (err?.code === 1) {
          if (locateWatchIdRef.current !== null) {
            navigator.geolocation.clearWatch(locateWatchIdRef.current);
            locateWatchIdRef.current = null;
          }
          showToast(msg);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [userLocation.lat, userLocation.lng, showToast]);

  // Driver Portal & Fares
  const saveDriverProfile = useCallback(
    (profile: DriverProfile) => {
      setDriverProfile(profile);
      writeJson(STORAGE_KEYS.driver, profile);
      showToast("Driver profile saved");
    },
    [showToast]
  );

  const leaveDriverPortal = useCallback(() => {
    setDriverProfile(null);
    writeJson(STORAGE_KEYS.driver, null);
    showToast("Driver mode deactivated");
  }, [showToast]);

  const publishFareReport = useCallback(
    (report: Omit<FareReport, "id" | "createdAt">) => {
      const nextRec: FareReport = {
        ...report,
        id: "fare_" + Date.now(),
        createdAt: new Date().toISOString()
      };
      setFareReports((prev) => {
        const next = [nextRec, ...prev];
        writeJson(STORAGE_KEYS.fares, next);
        return next;
      });
      showToast(`Published ${formatPeso(nextRec.fareRegular)} for ${nextRec.routeName}`);
    },
    [showToast]
  );

  const deleteFareReport = useCallback(
    (id: string) => {
      setFareReports((prev) => {
        const next = prev.filter((f) => f.id !== id);
        writeJson(STORAGE_KEYS.fares, next);
        return next;
      });
      showToast("Fare report removed");
    },
    [showToast]
  );

  // Community
  const addCommunityPost = useCallback(
    (data: { kind: CommunityPost["kind"]; title: string; body: string; authorName: string }) => {
      const post: CommunityPost = {
        id: "post_" + Date.now(),
        kind: data.kind,
        title: data.title,
        body: data.body,
        authorName: data.authorName || "Marinduque Commuter",
        score: 1,
        comments: [],
        createdAt: new Date().toISOString()
      };
      setPosts((prev) => {
        const next = [post, ...prev];
        writeJson(STORAGE_KEYS.posts, next);
        return next;
      });
      showToast("Community post published");
    },
    [showToast]
  );

  const upvotePost = useCallback((id: string) => {
    setPosts((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, score: (p.score || 0) + 1 } : p));
      writeJson(STORAGE_KEYS.posts, next);
      return next;
    });
  }, []);

  const addPostComment = useCallback((postId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              comments: [
                ...(p.comments || []),
                {
                  id: "c_" + Date.now(),
                  authorName: "Commuter",
                  text: clean,
                  createdAt: new Date().toISOString()
                }
              ]
            }
          : p
      );
      writeJson(STORAGE_KEYS.posts, next);
      return next;
    });
  }, []);

  // Saved Places / Routes / Trips
  const addSavedPlace = useCallback(
    (place: Omit<SavedPlace, "id">) => {
      setSavedPlaces((prev) => {
        const filtered =
          place.label === "Home" || place.label === "Work"
            ? prev.filter((p) => p.label.toLowerCase() !== place.label.toLowerCase())
            : prev;
        const next = [{ ...place, id: "sp_" + Date.now() }, ...filtered];
        writeJson(STORAGE_KEYS.savedPlaces, next);
        return next;
      });
      showToast(`Saved ${place.label}`);
    },
    [showToast]
  );

  const deleteSavedPlace = useCallback(
    (id: string) => {
      setSavedPlaces((prev) => {
        const next = prev.filter((p) => p.id !== id);
        writeJson(STORAGE_KEYS.savedPlaces, next);
        return next;
      });
      showToast("Removed saved place");
    },
    [showToast]
  );

  const toggleSaveRoute = useCallback(
    (routeId: string) => {
      setSavedRouteIds((prev) => {
        const exists = prev.includes(routeId);
        const next = exists ? prev.filter((x) => x !== routeId) : [routeId, ...prev];
        writeJson(STORAGE_KEYS.savedRoutes, next);
        showToast(exists ? "Removed from Saved routes" : "Saved route");
        return next;
      });
    },
    [showToast]
  );

  const renameSavedRouteAlias = useCallback(
    (routeId: string, alias: string) => {
      setSavedRouteAliases((prev) => {
        const next = { ...prev };
        if (alias.trim()) next[routeId] = alias.trim();
        else delete next[routeId];
        writeJson(STORAGE_KEYS.savedRouteAliases, next);
        return next;
      });
      showToast(alias.trim() ? "Route alias updated" : "Restored default route name");
    },
    [showToast]
  );

  const saveActiveTrip = useCallback(() => {
    if (!activePlan || !destinationPoint) return;
    const item: SavedTrip = {
      id: "st_" + Date.now(),
      title: `${originPoint.name} → ${destinationPoint.name}`,
      from: originPoint,
      to: destinationPoint,
      totalMinutes: activePlan.totalMinutes,
      observedFare: activePlan.totalFare
    };
    setSavedTrips((prev) => {
      const next = [item, ...prev];
      writeJson(STORAGE_KEYS.savedTrips, next);
      return next;
    });
    showToast("Trip saved");
  }, [activePlan, destinationPoint, originPoint, showToast]);

  const renameSavedTrip = useCallback(
    (tripId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      setSavedTrips((prev) => {
        const next = prev.map((t) => (t.id === tripId ? { ...t, title: clean } : t));
        writeJson(STORAGE_KEYS.savedTrips, next);
        return next;
      });
      showToast("Saved trip renamed");
    },
    [showToast]
  );

  const deleteSavedTrip = useCallback(
    (tripId: string) => {
      setSavedTrips((prev) => {
        const next = prev.filter((t) => t.id !== tripId);
        writeJson(STORAGE_KEYS.savedTrips, next);
        return next;
      });
      showToast("Saved trip deleted");
    },
    [showToast]
  );

  const clearRecentDestinations = useCallback(() => {
    setRecentDestinations([]);
    writeJson(STORAGE_KEYS.recentDestinations, []);
    showToast("Recent destinations cleared");
  }, [showToast]);

  // Offline Maps
  const syncPublicOfflineDirectory = useCallback(() => {
    savePublicOfflineSnapshot(stops, routes, municipalities);
    showToast("Public directory synced to offline storage");
  }, [stops, routes, municipalities, savePublicOfflineSnapshot, showToast]);

  const startOfflineDownload = useCallback(
    async (regionId: string) => {
      if (isOffline) {
        showToast("Connect to internet to download map tiles");
        return;
      }
      await downloadOfflineRegion({
        regionId,
        prevStatus: offlineRegionState[regionId],
        onProgress: (next) => {
          setOfflineRegionState((prev) => {
            const updated = { ...prev, [regionId]: next };
            writeJson(STORAGE_KEYS.offlineRegions, updated);
            return updated;
          });
        },
        onComplete: (nameEn) => showToast(`Downloaded ${nameEn} for offline use`)
      });
    },
    [isOffline, offlineRegionState, showToast]
  );

  const pauseOfflineDownload = useCallback((regionId: string) => {
    abortOfflineRegionDownload(regionId);
    setOfflineRegionState((prev) => {
      const cur = prev[regionId];
      if (!cur) return prev;
      const updated = { ...prev, [regionId]: { ...cur, status: "paused" as const } };
      writeJson(STORAGE_KEYS.offlineRegions, updated);
      return updated;
    });
  }, []);

  const deleteOfflineRegion = useCallback(
    async (regionId: string) => {
      await removeOfflineRegionTiles(regionId);
      setOfflineRegionState((prev) => {
        const updated = { ...prev };
        delete updated[regionId];
        writeJson(STORAGE_KEYS.offlineRegions, updated);
        return updated;
      });
      showToast("Removed offline region tiles");
    },
    [showToast]
  );

  const clearAllOfflineData = useCallback(async () => {
    await clearOfflineTileCache();
    setOfflineRegionState({});
    setOfflineDirectoryMeta(null);
    setRecentDestinations([]);
    writeJson(STORAGE_KEYS.offlineRegions, {});
    writeJson(STORAGE_KEYS.offlineDirectory, null);
    writeJson(STORAGE_KEYS.recentDestinations, []);
    showToast("Cleared offline maps, directory cache & recent destinations");
  }, [showToast]);

  // Admin & Places QA
  const addAdminRoute = useCallback(
    (route: Omit<RouteData, "id">) => {
      const created: RouteData = { ...route, id: "admr_" + Date.now(), isCustomAdmin: true };
      setAdminRoutes((prev) => {
        const next = [created, ...prev];
        writeJson(STORAGE_KEYS.adminRoutes, next);
        return next;
      });
      appendAuditLog("CREATE_ROUTE", "route", created.id, `Added ${created.mode} route ${created.code} (${created.name})`);
      showToast("Admin route created");
    },
    [appendAuditLog, showToast]
  );

  const updateRouteVerification = useCallback(
    (routeId: string, status: VerificationStatus) => {
      setAdminRoutes((prev) => {
        const idx = prev.findIndex((r) => r.id === routeId);
        if (idx >= 0) {
          const next = prev.map((r) => (r.id === routeId ? { ...r, verificationStatus: status } : r));
          writeJson(STORAGE_KEYS.adminRoutes, next);
          return next;
        }
        return prev;
      });
      setRoutes((prev) => prev.map((r) => (r.id === routeId ? { ...r, verificationStatus: status } : r)));
      appendAuditLog("UPDATE_STATUS", "route", routeId, `Set status → ${status}`);
      showToast(`Route status: ${status}`);
    },
    [appendAuditLog, showToast]
  );

  const deleteAdminRoute = useCallback(
    (routeId: string) => {
      setAdminRoutes((prev) => {
        const next = prev.filter((r) => r.id !== routeId);
        writeJson(STORAGE_KEYS.adminRoutes, next);
        return next;
      });
      appendAuditLog("DELETE_ROUTE", "route", routeId, `Removed custom route ${routeId}`);
      showToast("Custom route deleted");
    },
    [appendAuditLog, showToast]
  );

  const addAdminTerminal = useCallback(
    (terminal: Omit<AdminTerminal, "id">) => {
      const created: AdminTerminal = { ...terminal, id: "admt_" + Date.now(), isCustomAdmin: true };
      setAdminTerminals((prev) => {
        const next = [created, ...prev];
        writeJson(STORAGE_KEYS.adminTerminals, next);
        return next;
      });
      appendAuditLog("CREATE_TERMINAL", "terminal", created.id, `Added ${created.mode} terminal ${created.name}`);
      showToast("Terminal added");
    },
    [appendAuditLog, showToast]
  );

  const deleteAdminTerminal = useCallback(
    (id: string) => {
      setAdminTerminals((prev) => {
        const next = prev.filter((t) => t.id !== id);
        writeJson(STORAGE_KEYS.adminTerminals, next);
        return next;
      });
      appendAuditLog("DELETE_TERMINAL", "terminal", id, `Deleted terminal ${id}`);
      showToast("Terminal deleted");
    },
    [appendAuditLog, showToast]
  );

  const addAdminPlace = useCallback(
    (place: Omit<MarinduquePlace, "id" | "source" | "lastVerifiedDate">) => {
      const created: MarinduquePlace = {
        ...place,
        id: "adm_pl_" + Date.now(),
        source: "MoryonGo Admin Directory",
        lastVerifiedDate: new Date().toLocaleDateString()
      };
      setAdminPlaces((prev) => {
        const next = [created, ...prev];
        writeJson(STORAGE_KEYS.adminPlaces, next);
        return next;
      });
      appendAuditLog("CREATE_PLACE", "place", created.id, `Added curated place ${created.name}`);
      showToast("Curated place saved");
    },
    [appendAuditLog, showToast]
  );

  const deleteAdminPlace = useCallback(
    (placeId: string) => {
      setAdminPlaces((prev) => {
        const next = prev.filter((p) => p.id !== placeId);
        writeJson(STORAGE_KEYS.adminPlaces, next);
        return next;
      });
      appendAuditLog("DELETE_PLACE", "place", placeId, `Removed curated place ${placeId}`);
      showToast("Removed curated place");
    },
    [appendAuditLog, showToast]
  );

  const deduplicateAdminPlaces = useCallback(() => {
    setAdminPlaces((prev) => {
      const seen = new Set<string>();
      const deduped: MarinduquePlace[] = [];
      for (const p of prev) {
        const key = `${p.name.trim().toLowerCase()}_${p.lat.toFixed(4)}_${p.lng.toFixed(4)}`;
        if (!seen.has(key)) {
          seen.add(key);
          deduped.push(p);
        }
      }
      const removed = prev.length - deduped.length;
      writeJson(STORAGE_KEYS.adminPlaces, deduped);
      showToast(removed > 0 ? `Removed ${removed} duplicate curated place(s)` : "No duplicate places found");
      return deduped;
    });
  }, [showToast]);

  const verifyOsmPlace = useCallback(
    (placeId: string, status: MarinduquePlace["verificationStatus"]) => {
      const found = mergedPlaces.find((p) => p.id === placeId);
      if (!found) return;
      const promoted: MarinduquePlace = {
        ...found,
        verificationStatus: status,
        lastVerifiedDate: new Date().toLocaleDateString()
      };
      setAdminPlaces((prev) => {
        const next = [promoted, ...prev.filter((p) => p.id !== placeId)];
        writeJson(STORAGE_KEYS.adminPlaces, next);
        return next;
      });
      appendAuditLog("VERIFY_PLACE", "place", placeId, `Marked "${found.name}" as ${status}`);
      showToast(`Place marked ${status}`);
    },
    [mergedPlaces, appendAuditLog, showToast]
  );

  const submitPlaceCorrection = useCallback(
    (place: MarinduquePlace, issueType: string, notes: string) => {
      const corr: PlaceCorrection = {
        id: "corr_" + Date.now(),
        placeId: place.id,
        placeName: place.name,
        municipality: place.municipality,
        issueType,
        notes,
        status: "pending",
        createdAtMs: Date.now()
      };
      setPlaceCorrections((prev) => {
        const next = [corr, ...prev];
        writeJson(STORAGE_KEYS.placeCorrections, next);
        return next;
      });
      showToast("Place correction submitted for review");
    },
    [showToast]
  );

  const resolvePlaceCorrection = useCallback(
    (corrId: string, decision: "approved" | "rejected") => {
      setPlaceCorrections((prev) => {
        const next = prev.map((c) => (c.id === corrId ? { ...c, status: decision } : c));
        writeJson(STORAGE_KEYS.placeCorrections, next);
        return next;
      });
      appendAuditLog("RESOLVE_CORRECTION", "place_correction", corrId, `Correction ${decision}`);
      showToast(`Correction ${decision}`);
    },
    [appendAuditLog, showToast]
  );

  // Reports & SANI
  const addRideReport = useCallback(
    (rep: Omit<RideReport, "id" | "createdAtMs">) => {
      const created: RideReport = { ...rep, id: "rr_" + Date.now(), createdAtMs: Date.now() };
      setRideReports((prev) => {
        const next = [created, ...prev];
        writeJson(STORAGE_KEYS.rideReports, next);
        return next;
      });
      showToast("Ride report saved");
    },
    [showToast]
  );

  const addRouteIssue = useCallback(
    (issue: Omit<RouteIssue, "id" | "createdAtMs">) => {
      const created: RouteIssue = { ...issue, id: "ri_" + Date.now(), createdAtMs: Date.now() };
      setRouteIssues((prev) => {
        const next = [created, ...prev];
        writeJson(STORAGE_KEYS.routeIssues, next);
        return next;
      });
      showToast("Route issue report submitted");
    },
    [showToast]
  );

  const sendSaniMessage = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const userMsg: SaniMessage = { id: "u_" + Date.now(), fromUser: true, text: clean };
      const reply = answerSaniQuery({
        query: clean,
        stops,
        routes: mergedRoutes,
        fareReports,
        userLocation,
        fareType: prefs.fareType,
        preferredMode: prefs.preferredMode,
        routePreference: prefs.routePreference
      });
      const botMsg: SaniMessage = {
        id: "b_" + (Date.now() + 1),
        fromUser: false,
        text: reply.text,
        plan: reply.plan,
        suggestions: reply.suggestions
      };
      setSaniMessages((prev) => [...prev, userMsg, botMsg]);
    },
    [stops, mergedRoutes, fareReports, userLocation, prefs.fareType, prefs.preferredMode, prefs.routePreference]
  );

  const shareTextOrCopy = useCallback(
    (text: string, title = "MoryonGo") => {
      if (navigator.share) {
        navigator.share({ title, text }).catch(() => {});
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => showToast("Copied to clipboard"))
          .catch(() => showToast("Ready to share"));
      } else {
        showToast("Ready to share");
      }
    },
    [showToast]
  );

  const focusGeoPointOnMap = useCallback((lat: number, lng: number, zoom = 15.2) => {
    setTab("map");
    setSubScreen(null);
    setCamera({ lat, lng, zoom });
    if (window.location.pathname !== "/") window.history.pushState({}, "", "/");
  }, []);

  const value: MoryonContextValue = {
    tab,
    subScreen,
    infoTopic,
    navigateTab,
    openSubScreen,
    goBackFromSub,
    activeModal,
    setActiveModal,
    closeModal,
    toastMessage,
    showToast,
    stops,
    routes,
    municipalities,
    allBarangays,
    weather,
    isOffline,
    mergedRoutes,
    terminalsAndPorts,
    mergedPlaces,
    verifiedHubs,
    prefs,
    updatePrefs,
    camera,
    setCamera,
    userLocation,
    setUserLocation,
    mapSearch,
    setMapSearch,
    selectedStop,
    setSelectedStop,
    highlightedRouteId,
    setHighlightedRouteId,
    isMapFullscreen,
    setIsMapFullscreen,
    isPickingOnMap,
    pinPickTarget,
    startMapPinPicker,
    cancelMapPinPicker,
    confirmMapPinPick,
    mapLayers,
    setMapLayerEnabled,
    clearOptionalMapLayers,
    restoreDefaultMapSettings,
    satelliteLabelsEnabled,
    setSatelliteLabelsEnabled,
    municipalityBoundaries,
    isLoadingMunicipalityBoundaries,
    tileHealth,
    setTileHealth,
    tileCacheClearTick,
    retryNetworkTiles,
    is3DMode,
    toggle3DMode,
    buildings,
    filteredBuildings,
    isLoadingBuildings,
    buildingError,
    buildingFilter,
    setBuildingFilter,
    selectedBuilding,
    setSelectedBuilding,
    scheduleFetchBuildings,
    osmPlaces,
    adminPlaces,
    placeCorrections,
    selectedPlace,
    setSelectedPlace,
    isLoadingPlaces,
    placesError,
    placesLoadedOnce,
    loadOsmPlaces,
    envFeatures,
    envLoading,
    settlements,
    cellStreets,
    isLoadingSettlements,
    originPoint,
    setOriginPoint,
    destinationPoint,
    setDestinationPoint,
    activePlan,
    tripOptions,
    selectedOptionIndex,
    selectTripOption,
    planAndFocusTrip,
    clearTripPlan,
    isNavigatingTrip,
    setIsNavigatingTrip,
    navStepIndex,
    setNavStepIndex,
    startTurnByTurnNavigation,
    multiStopPlan,
    runMultiStopJourney,
    clearMultiStopPlan,
    recordDestinationVisit,
    liveMeter,
    followUserLocation,
    setFollowUserLocation,
    pendingSessionCheckpoint,
    trackingPrefs,
    trackingHistory,
    recordedGpsTrips,
    replayedTripId,
    setReplayedTripId,
    monitorRole,
    setMonitorRole,
    liveMonitorSessions,
    startLiveMeter,
    restoreInterruptedSession,
    discardInterruptedSession,
    pauseLiveMeter,
    resumeLiveMeter,
    toggleLiveSharing,
    stopLiveMeter,
    purgeExpiredTrackingHistory,
    deleteTrackingHistoryRecord,
    deleteRecordedGpsTrip,
    userLiveTelemetry,
    locateUserOnMap,
    stopLocateWatch,
    driverProfile,
    saveDriverProfile,
    leaveDriverPortal,
    fareReports,
    publishFareReport,
    deleteFareReport,
    posts,
    addCommunityPost,
    upvotePost,
    addPostComment,
    savedPlaces,
    addSavedPlace,
    deleteSavedPlace,
    savedRouteIds,
    toggleSaveRoute,
    savedRouteAliases,
    renameSavedRouteAlias,
    savedTrips,
    saveActiveTrip,
    renameSavedTrip,
    deleteSavedTrip,
    recentDestinations,
    clearRecentDestinations,
    offlineDirectoryMeta,
    offlineRegionState,
    syncPublicOfflineDirectory,
    startOfflineDownload,
    pauseOfflineDownload,
    deleteOfflineRegion,
    clearAllOfflineData,
    adminRoutes,
    adminTerminals,
    auditLogs,
    addAdminRoute,
    updateRouteVerification,
    deleteAdminRoute,
    addAdminTerminal,
    deleteAdminTerminal,
    addAdminPlace,
    deleteAdminPlace,
    deduplicateAdminPlaces,
    verifyOsmPlace,
    submitPlaceCorrection,
    resolvePlaceCorrection,
    rideReports,
    addRideReport,
    routeIssues,
    addRouteIssue,
    saniMessages,
    sendSaniMessage,
    shareTextOrCopy,
    focusGeoPointOnMap
  };

  return <MoryonContext.Provider value={value}>{children}</MoryonContext.Provider>;
};

export function useMoryon(): MoryonContextValue {
  const ctx = useContext(MoryonContext);
  if (!ctx) throw new Error("useMoryon must be used inside MoryonProvider");
  return ctx;
}
