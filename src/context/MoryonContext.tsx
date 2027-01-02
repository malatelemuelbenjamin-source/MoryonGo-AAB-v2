import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, onIdTokenChanged } from "firebase/auth";
import { auth } from "../firebase";
import { isAdminEmail } from "../constants/admin";
import {
  appendAdminAuditRecord,
  deleteAdminPlaceRecord,
  deleteCommunityPostRecord,
  deleteFareReportRecord,
  deleteRideReportRecord,
  deleteRouteIssueRecord,
  loadSharedAdminData,
  saveAdminPlaceRecord,
  saveCommunityPostRecord,
  saveFareReportRecord,
  savePlaceCorrectionRecord,
  saveRideReportRecord,
  saveRouteIssueRecord
} from "../services/adminDataService";
import { mergeLoadedRecords } from "../utils/adminDataStore";
import {
  DEFAULT_PREFS,
  OSM_CELL_SIZE,
  STORAGE_KEYS,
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
import { BASELINE_ENV_FEATURES } from "../data/marinduqueLegendData";
import { DEFAULT_NEUTRAL_ORIGIN, readStoredHomeOrigin } from "../utils/homeOrigin";
import { getAccountScopedStorageKeys } from "../utils/accountStorageScope";
import {
  markAllRideLogsCleared,
  queuePlaceDelete,
  queueRideLogDelete,
  queueRideLogUpdate,
  removePlaceDelete,
  removeRideLogDelete
} from "../utils/accountDeletionQueue";
import { findDuplicateSavedPlace } from "../utils/savedDataSync";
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
  getMergedPlaces,
  mergeEnvFeatureLists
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
  computeLiveMeterFare,
  formatPeso,
  guessMunicipality,
  nearestMunicipalityName,
  sanitizeBuildingPrivacy
} from "../utils/geoMath";
import {
  CANONICAL_SESSION_THRESHOLDS,
  buildLogicalLocationRecord,
  calculateDistance,
  computeAdaptiveSyncIntervalMs,
  computeJourneyStats,
  createInitialGpsFilterState,
  evaluateGpsFix,
  resolveMarinduqueAreaContext,
  thinJourneyPointsPreservingGaps
} from "../utils/gpsEngine";
import type { GpsFilterState } from "../utils/gpsEngine";
import {
  clearAllLiveSyncStorage,
  enqueueOfflineLocationRecord,
  flushOfflineLocationQueue,
  readOfflineSyncQueue,
  removeLiveSessionUpdate
} from "../services/liveSyncService";
import type { GpsPermissionState } from "../types/moryon";
import { readJson, writeJson } from "../utils/storage";
import { resolveMapPerfProfile } from "../utils/mapCameraMath";
import { isBundledAndroidWebView } from "../utils/platform";
import type {
  TricycleFareAuditEntry,
  TricycleFareMutationResult,
  TricycleFareRecord,
  TricycleFareRecordInput,
  TricycleFareRecordPatch,
  TricycleFareZone,
  TricycleFareZoneMutationResult,
  TricycleFareZonePatch
} from "../types/tricycleFareMatrix";
import {
  ILAYA_I_ZONE_ID,
  ILAYA_II_ZONE_ID,
  POBLACION_ZONE_ID,
  RIVERSIDE_ZONE_ID,
  SEASIDE_ZONE_ID,
  SPECIAL_ZONE_I_ID,
  SPECIAL_ZONE_II_ID,
  createTricycleFareRecord as createMatrixRecord,
  deleteTricycleFareRecord as deleteMatrixRecord,
  findMatchingFareRecordForPoint,
  getActiveFareZones,
  migrateFareRecordsWithZoneSeeds,
  normalizeZonesNonDestructive,
  updateTricycleFareRecord as updateMatrixRecord,
  updateTricycleFareZone as updateMatrixZone
} from "../services/tricycleFareMatrixService";
import type {
  FareCalculationAuditEntry,
  SmartFareRule,
  SmartRideCheckpoint,
  SmartRideConfigAuditEntry,
  SmartRideDestination,
  SmartRideHistoryRecord,
  SmartRidePassengerType,
  SmartRideSession,
  SmartRideTerminalStatus,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../types/smartRide";
import {
  formatManilaTimestamp,
  validateSmartFareRuleInput
} from "../services/smartFareEngine";
import {
  SMART_RIDE_THRESHOLDS,
  applySmartRideGpsFix,
  canStartNewSmartRideSession,
  createSmartRideSession,
  finalizeSmartRideSession,
  isSessionActiveStatus,
  validateAndBuildDestination
} from "../services/smartRideEngine";
import type { RideLogEntry, RideLogInput } from "../types/rideLog";
import {
  buildRideLogFromInput,
  buildRideLogFromRecordedGpsTrip,
  buildRideLogFromSmartRide,
  buildRideLogFromTripPlan,
  mergeAndSyncLegacyRideLogs,
  readRideLogsFromStorage,
  writeRideLogsToStorage
} from "../services/rideLogService";

function readContextPerfProfile() {
  const hasWindow = typeof window !== "undefined";
  const hasNav = typeof navigator !== "undefined";
  return resolveMapPerfProfile({
    userAgent: hasNav ? navigator.userAgent : undefined,
    coarsePointer:
      hasWindow && typeof window.matchMedia === "function"
        ? window.matchMedia("(pointer: coarse)").matches
        : false,
    viewportWidth: hasWindow ? window.innerWidth : 1280,
    maxTouchPoints: hasNav ? navigator.maxTouchPoints : 0,
    hasNativeAndroidBridge: hasWindow
      ? Boolean((window as Window & { MoryonNativeGps?: unknown }).MoryonNativeGps)
      : false,
    hardwareConcurrency: hasNav ? navigator.hardwareConcurrency : undefined,
    deviceMemoryGb: hasNav
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined
  });
}

interface NativeGpsStatus {
  isNativeAndroid: boolean;
  fineGranted: boolean;
  coarseGranted: boolean;
  gpsProviderEnabled: boolean;
  networkProviderEnabled: boolean;
  locationEnabled: boolean;
}

interface NativeGpsFixPayload {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  speed: number | null;
  heading: number | null;
  deviceTimestamp: number;
  provider: string;
  isMock?: boolean;
}

interface NativeGpsBridge {
  getStatus?: () => string;
  startForegroundWatch?: (minTimeMs: number, minDistanceM: number) => void;
  stopForegroundWatch?: () => void;
  openLocationSettings?: () => void;
}

function getNativeGpsBridge(): NativeGpsBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { MoryonNativeGps?: NativeGpsBridge };
  return w.MoryonNativeGps || null;
}

function readNativeGpsStatus(): NativeGpsStatus | null {
  const bridge = getNativeGpsBridge();
  if (!bridge?.getStatus) return null;
  try {
    const raw = bridge.getStatus();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeGpsStatus>;
    return {
      isNativeAndroid: parsed.isNativeAndroid === true,
      fineGranted: parsed.fineGranted === true,
      coarseGranted: parsed.coarseGranted === true,
      gpsProviderEnabled: parsed.gpsProviderEnabled === true,
      networkProviderEnabled: parsed.networkProviderEnabled === true,
      locationEnabled: parsed.locationEnabled !== false
    };
  } catch {
    return null;
  }
}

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
  | { type: "admin_add_place" }
  | {
      type: "smart_ride_wizard";
      initialDestination?: SmartRideDestination | null;
      initialRouteId?: string | null;
      initialVehicleType?: SmartRideVehicleType;
    }
  | { type: "smart_ride_completion"; record: SmartRideHistoryRecord }
  | { type: "fare_calculator"; initialRouteId?: string | null }
  | { type: "auth" }
  | { type: "welcome_guide" };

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
  avgSpeedKmh: null,
  speedSource: "unavailable",
  heading: null,
  accuracyM: null,
  accuracyTier: "unavailable",
  altitudeM: null,
  provider: null,
  elapsedSec: 0,
  points: [],
  rawPoints: [],
  rawLocation: null,
  displayLocation: null,
  qualityStatus: "accepted",
  qualityWarning: null,
  outsideOperatingArea: false,
  areaContext: null,
  sequenceNumber: 0,
  acceptedCount: 0,
  rejectedJumpCount: 0,
  driftSuppressedCount: 0,
  gapCount: 0,
  lastDeviceFixMs: 0,
  permissionState: "unknown",
  gpsProviderEnabled: null,
  batteryLevelPct: null,
  lowBatteryMode: false,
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
  hasRealFix: false,
  accuracyM: null,
  accuracyTier: "unavailable",
  speedKmh: null,
  speedSource: "unavailable",
  heading: null,
  altitudeM: null,
  provider: null,
  distanceMeters: 0,
  lastFixMs: 0,
  lastDeviceFixMs: 0,
  rawLocation: null,
  displayLocation: null,
  qualityStatus: "accepted",
  qualityWarning: null,
  outsideOperatingArea: false,
  areaContext: null,
  permissionState: "unknown",
  gpsProviderEnabled: null,
  stale: false,
  rejectedJumpCount: 0,
  driftSuppressedCount: 0,
  gapCount: 0,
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

function loadInitialPrefs(storageKey: string = STORAGE_KEYS.prefs): UserPrefs {
  const loaded = { ...DEFAULT_PREFS, ...readJson<Partial<UserPrefs>>(storageKey, {}) };
  if (!["all", "jeepney", "tricycle", "ferry"].includes(loaded.preferredMode)) {
    loaded.preferredMode = "all";
  }
  if (!Array.isArray(loaded.favoriteMunicipalities)) {
    loaded.favoriteMunicipalities = [];
  }
  return loaded;
}

function parseUrlLocation(): { tab: MainTab; subScreen: SubScreen; fareZoneId?: string } {
  const p = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (p === "routes") return { tab: "routes", subScreen: null };
  if (p === "community") return { tab: "community", subScreen: null };
  if (p === "saved") return { tab: "saved", subScreen: null };
  if (p === "more") return { tab: "more", subScreen: null };
  if (p === "fare") return { tab: "more", subScreen: "fare_guide" };
  if (p === "special-zone-ii" || p === "bayan-mansiwat" || p === "mansiwat") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: SPECIAL_ZONE_II_ID };
  }
  if (p === "special-zone-i" || p === "cawit-crossing") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: SPECIAL_ZONE_I_ID };
  }
  if (p === "poblacion-zone") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: POBLACION_ZONE_ID };
  }
  if (p === "riverside-zone") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: RIVERSIDE_ZONE_ID };
  }
  if (p === "ilaya-i-zone") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: ILAYA_I_ZONE_ID };
  }
  if (p === "seaside-zone") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: SEASIDE_ZONE_ID };
  }
  if (p === "tricycle-fare-matrix" || p === "ilaya-ii-zone") {
    return { tab: "more", subScreen: "tricycle_fare_matrix", fareZoneId: ILAYA_II_ZONE_ID };
  }
  if (p === "driver" || p === "driver-portal") return { tab: "more", subScreen: "driver_portal" };
  if (p === "admin" || p === "admin-dashboard") return { tab: "more", subScreen: "admin_dashboard" };
  if (p === "dashboard" || p === "live-dashboard") return { tab: "more", subScreen: "live_dashboard" };
  if (p === "weather" || p === "weather-dashboard") return { tab: "more", subScreen: "weather_dashboard" };
  if (p === "heat-effects" || p === "heatvision") return { tab: "more", subScreen: "heat_effects_portal" };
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
  openTricycleZonePortal: (zoneId: string) => void;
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
  accountScopeUid: string | null;
  applyAccountScope: (uid: string | null) => void;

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
  pinPickTarget: null | "destination" | "Home" | "Work" | "smart_ride_destination";
  startMapPinPicker: (target: "destination" | "Home" | "Work" | "smart_ride_destination", draftSmartDest?: SmartRideDestination | null) => void;
  cancelMapPinPicker: () => void;
  confirmMapPinPick: (overrideCoords?: { lat: number; lng: number }) => void;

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
  gpsPermissionState: GpsPermissionState;
  isNativeAndroidGps: boolean;
  gpsProviderEnabled: boolean | null;
  openDeviceLocationSettings: () => void;
  locateUserOnMap: (options?: { openSmartRide?: boolean }) => void;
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
  deleteCommunityPost: (id: string) => void;
  upvotePost: (id: string) => void;
  addPostComment: (postId: string, text: string) => void;

  // Saved Items & Recents
  savedPlaces: SavedPlace[];
  addSavedPlace: (place: Omit<SavedPlace, "id">, options?: { id?: string; silent?: boolean }) => void;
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

  // Tricycle Fare Matrix Portal (Multi-Zone)
  tricycleFareZones: TricycleFareZone[];
  activeTricycleFareZones: TricycleFareZone[];
  tricycleFareRecords: TricycleFareRecord[];
  tricycleFareAuditLogs: TricycleFareAuditEntry[];
  selectedFareZoneId: string;
  setSelectedFareZoneId: (zoneId: string) => void;
  selectedFareRecordId: string | null;
  setSelectedFareRecordId: (id: string | null) => void;
  addTricycleFareRecord: (input: TricycleFareRecordInput) => TricycleFareMutationResult;
  updateTricycleFareRecord: (
    recordId: string,
    patch: TricycleFareRecordPatch
  ) => TricycleFareMutationResult;
  deleteTricycleFareRecord: (recordId: string) => TricycleFareMutationResult;
  updateTricycleFareZone: (
    zoneId: string,
    patch: TricycleFareZonePatch
  ) => TricycleFareZoneMutationResult;

  // Smart Ride GPS Tracking & Approved Fare Engine
  smartRideSession: SmartRideSession | null;
  pendingSmartRideCheckpoint: SmartRideCheckpoint | null;
  smartRideHistory: SmartRideHistoryRecord[];
  smartFareRules: SmartFareRule[];
  smartRideConfigAuditLogs: SmartRideConfigAuditEntry[];
  smartRideCalcAuditLogs: FareCalculationAuditEntry[];
  openSmartRideWizard: (
    initialDestination?: SmartRideDestination | null,
    options?: { routeId?: string | null; vehicleType?: SmartRideVehicleType }
  ) => void;
  startSmartRideSession: (cfg: {
    destination: SmartRideDestination;
    vehicleType: SmartRideVehicleType;
    passengerType: SmartRidePassengerType;
    tricycleTripType?: SmartRideTricycleTripType;
    passengerCount?: number;
    selectedRouteId?: string | null;
    selectedRouteName?: string | null;
    selectedStageId?: string | null;
    originLabel?: string;
    originLat?: number | null;
    originLng?: number | null;
    estimatedRouteDistanceKm?: number | null;
  }) => { ok: boolean; error?: string };
  resumeInterruptedSmartRide: () => void;
  discardInterruptedSmartRide: () => void;
  confirmSmartRideArrivalManually: () => void;
  dismissSmartRideArrivalPrompt: () => void;
  endSmartRideManually: () => void;
  cancelSmartRide: () => void;
  deleteSmartRideHistory: (id: string) => void;
  createSmartFareRule: (input: Omit<SmartFareRule, "id" | "version" | "createdAtMs" | "updatedAtMs">) => { ok: boolean; error?: string };
  updateSmartFareRule: (ruleId: string, patch: Partial<SmartFareRule>) => { ok: boolean; error?: string };
  approveSmartFareRule: (ruleId: string) => { ok: boolean; error?: string };
  toggleSmartFareRuleActive: (ruleId: string, active: boolean) => { ok: boolean; error?: string };
  deleteSmartFareRule: (ruleId: string) => { ok: boolean; error?: string };

  // Ride Logs (Local Storage Trip, Route & Historical Fare Persistence)
  rideLogs: RideLogEntry[];
  addRideLog: (input: RideLogInput, options?: { silent?: boolean }) => RideLogEntry;
  logPlannedTrip: (plan: TripPlan, opts?: { notes?: string; farePaidPhp?: number | null }) => RideLogEntry;
  updateRideLogNotes: (id: string, notes: string, fareOverridePhp?: number | null) => void;
  deleteRideLog: (id: string) => void;
  clearRideLogs: () => void;

  // Reports & SANI
  rideReports: RideReport[];
  addRideReport: (rep: Omit<RideReport, "id" | "createdAtMs">) => void;
  deleteRideReport: (id: string) => void;
  routeIssues: RouteIssue[];
  addRouteIssue: (issue: Omit<RouteIssue, "id" | "createdAtMs">) => void;
  deleteRouteIssue: (id: string) => void;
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
  // Account data scope: signed-in accounts use UID-suffixed storage keys; guest keeps legacy keys.
  const scopeKeysRef = useRef(getAccountScopedStorageKeys(null));
  const [accountScopeUid, setAccountScopeUid] = useState<string | null>(null);

  // Map Camera & Controls
  const [camera, setCamera] = useState<CameraState>({ lat: 13.395, lng: 121.955, zoom: 10.6 });
  const cameraRef = useRef<CameraState>(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);
  const [userLocation, setUserLocation] = useState<GeoPoint>({ name: "Boac Town Center", lat: 13.44661, lng: 121.84173 });
  const [mapSearch, setMapSearch] = useState("");
  const [selectedStop, setSelectedStop] = useState<StopData | null>(null);
  const [highlightedRouteId, setHighlightedRouteId] = useState<string | null>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  const [pinPickTarget, setPinPickTarget] = useState<
    null | "destination" | "Home" | "Work" | "smart_ride_destination"
  >(null);
  const smartRideDraftDestRef = useRef<SmartRideDestination | null>(null);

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
  const [adminPlaces, setAdminPlaces] = useState<MarinduquePlace[]>([]);
  const [placeCorrections, setPlaceCorrections] = useState<PlaceCorrection[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<MarinduquePlace | null>(null);
  const [selectedFareZoneId, setSelectedFareZoneId] = useState<string>(
    () => initialLoc.fareZoneId || ILAYA_II_ZONE_ID
  );
  const [selectedFareRecordId, setSelectedFareRecordId] = useState<string | null>(null);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [placesLoadedOnce, setPlacesLoadedOnce] = useState(false);
  const [envFeatures, setEnvFeatures] = useState<Record<string, EnvFeature[]>>(() => ({ ...BASELINE_ENV_FEATURES }));
  const [envLoading, setEnvLoading] = useState<Record<string, boolean>>({});
  const envLoadingRef = useRef<Record<string, boolean>>({});
  const envHydratedOsmRef = useRef<Record<string, boolean>>({});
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
  const [fareReports, setFareReports] = useState<FareReport[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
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
  const [rideReports, setRideReports] = useState<RideReport[]>([]);
  const [routeIssues, setRouteIssues] = useState<RouteIssue[]>([]);
  const [adminRoutes, setAdminRoutes] = useState<RouteData[]>(() =>
    (readJson<RouteData[]>(STORAGE_KEYS.adminRoutes, []) || []).filter((r) => r && isAllowedMode(r.mode || "jeepney"))
  );
  const [adminTerminals, setAdminTerminals] = useState<AdminTerminal[]>(() =>
    (readJson<AdminTerminal[]>(STORAGE_KEYS.adminTerminals, []) || []).filter(
      (t) => t && isAllowedMode(t.mode || "jeepney")
    )
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [tricycleFareZones, setTricycleFareZones] = useState<TricycleFareZone[]>(() => {
    const raw = readJson<TricycleFareZone[] | null>(STORAGE_KEYS.tricycleFareZones, null);
    const normalized = normalizeZonesNonDestructive(raw);
    if (!raw || JSON.stringify(raw) !== JSON.stringify(normalized)) {
      writeJson(STORAGE_KEYS.tricycleFareZones, normalized);
    }
    return normalized;
  });
  const [tricycleFareRecords, setTricycleFareRecords] = useState<TricycleFareRecord[]>(() => {
    const raw = readJson<Array<Partial<TricycleFareRecord>> | null>(
      STORAGE_KEYS.tricycleFareRecords,
      null
    );
    const seededZoneIds = readJson<string[] | null>(STORAGE_KEYS.tricycleFareSeededZones, null);
    const migrated = migrateFareRecordsWithZoneSeeds(raw, seededZoneIds);
    if (migrated.changed) {
      writeJson(STORAGE_KEYS.tricycleFareRecords, migrated.records);
      writeJson(STORAGE_KEYS.tricycleFareSeededZones, migrated.seededZoneIds);
    } else if (!seededZoneIds) {
      writeJson(STORAGE_KEYS.tricycleFareSeededZones, migrated.seededZoneIds);
    }
    return migrated.records;
  });
  const [tricycleFareAuditLogs, setTricycleFareAuditLogs] = useState<TricycleFareAuditEntry[]>(() =>
    readJson<TricycleFareAuditEntry[]>(STORAGE_KEYS.tricycleFareAudit, []) || []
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
  const [originPoint, setOriginPoint] = useState<GeoPoint>(() => {
    const stored = readStoredHomeOrigin(null);
    return stored
      ? { name: stored.name, lat: stored.lat, lng: stored.lng }
      : { ...DEFAULT_NEUTRAL_ORIGIN };
  });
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

  const [followUserLocation, setFollowUserLocationState] = useState(true);
  const followUserRef = useRef(true);
  const setFollowUserLocation = useCallback<React.Dispatch<React.SetStateAction<boolean>>>((value) => {
    const next = typeof value === "function" ? value(followUserRef.current) : value;
    if (next === followUserRef.current) return;
    followUserRef.current = next;
    setFollowUserLocationState(next);
  }, []);
  useEffect(() => {
    followUserRef.current = followUserLocation;
  }, [followUserLocation]);

  const bootPerfProfileRef = useRef(readContextPerfProfile());

  const isOfflineRef = useRef(isOffline);
  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  const [pendingSessionCheckpoint, setPendingSessionCheckpoint] = useState<LiveSessionCheckpoint | null>(() => {
    const uid = auth.currentUser?.uid ?? (isBundledAndroidWebView() ? "android_device_owner" : null);
    const ckpt = readJson<LiveSessionCheckpoint | null>(STORAGE_KEYS.liveSessionCheckpoint, null);
    if (
      uid &&
      ckpt &&
      ckpt.sessionId &&
      ckpt.ownerUid === uid &&
      Date.now() - (ckpt.savedAtMs || 0) < 6 * 3600 * 1000
    ) {
      return { ...ckpt, shareBeacon: false, allowedAudience: "private_only" };
    }
    if (ckpt && (!ckpt.ownerUid || Date.now() - (ckpt.savedAtMs || 0) >= 6 * 3600 * 1000)) {
      writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
    }
    return null;
  });
  const [trackingPrefs, setTrackingPrefs] = useState<TrackingPrefs>(() => ({
    ...(readJson<Partial<TrackingPrefs>>(STORAGE_KEYS.trackingPrefs, {}) || {}),
    allowedAudience: "private_only",
    recordJourneyPath: true,
    retentionDays: 30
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
  const locateTickTimerRef = useRef<number | null>(null);
  const locateNotifiedRef = useRef<boolean>(false);
  const walkWatchActiveRef = useRef<boolean>(false);
  const walkWatchTokenRef = useRef<number>(0);
  const meterWatchActiveRef = useRef<boolean>(false);
  const meterWatchTokenRef = useRef<number>(0);
  const meterFilterRef = useRef<GpsFilterState>(createInitialGpsFilterState());
  const walkFilterRef = useRef<GpsFilterState>(createInitialGpsFilterState());
  const smartRideFilterRef = useRef<GpsFilterState>(createInitialGpsFilterState());
  const smartRideWatchActiveRef = useRef<boolean>(false);
  const smartRideWatchTokenRef = useRef<number>(0);
  const smartRideWatchIdRef = useRef<number | null>(null);
  const smartRideTickTimerRef = useRef<number | null>(null);
  const smartRidePollInFlightRef = useRef<boolean>(false);
  const walkPollInFlightRef = useRef<boolean>(false);
  const meterPollInFlightRef = useRef<boolean>(false);
  const lastMeterTickAtRef = useRef<number>(Date.now());
  const pendingPostAuthActionRef = useRef<
    | null
    | { type: "live_gps_only" }
    | { type: "live_gps_smart_ride" }
    | {
        type: "smart_ride_wizard";
        initialDestination: SmartRideDestination | null;
        options?: { routeId?: string | null; vehicleType?: SmartRideVehicleType };
      }
  >(null);
  const nativeWatchModeRef = useRef<"none" | "meter" | "walk" | "smart_ride">("none");
  const lastNativeFixAtRef = useRef<number>(0);

  // Smart Ride State & Persistence
  const [smartFareRules, setSmartFareRules] = useState<SmartFareRule[]>(() =>
    readJson<SmartFareRule[]>(STORAGE_KEYS.smartRideFareRules, []) || []
  );
  const smartFareRulesRef = useRef<SmartFareRule[]>(smartFareRules);
  useEffect(() => {
    smartFareRulesRef.current = smartFareRules;
  }, [smartFareRules]);

  const [smartRideConfigAuditLogs, setSmartRideConfigAuditLogs] = useState<SmartRideConfigAuditEntry[]>(() =>
    readJson<SmartRideConfigAuditEntry[]>(STORAGE_KEYS.smartRideFareConfigAudit, []) || []
  );
  const [smartRideCalcAuditLogs, setSmartRideCalcAuditLogs] = useState<FareCalculationAuditEntry[]>(() =>
    readJson<FareCalculationAuditEntry[]>(STORAGE_KEYS.smartRideCalcAudit, []) || []
  );
  const [smartRideHistory, setSmartRideHistory] = useState<SmartRideHistoryRecord[]>(() =>
    readJson<SmartRideHistoryRecord[]>(STORAGE_KEYS.smartRideHistory, []) || []
  );
  const [rideLogs, setRideLogs] = useState<RideLogEntry[]>(() => {
    const stored = readRideLogsFromStorage(STORAGE_KEYS.rideLogs);
    const initialSmart = readJson<SmartRideHistoryRecord[]>(STORAGE_KEYS.smartRideHistory, []) || [];
    const initialGps = (readJson<RecordedGpsTrip[]>(STORAGE_KEYS.gpsTrips, []) || []).filter(
      (t) => t && isAllowedMode(t.mode || "jeepney")
    );
    const synced = mergeAndSyncLegacyRideLogs(stored, initialSmart, initialGps);
    if (synced.changed) {
      return writeRideLogsToStorage(synced.logs, STORAGE_KEYS.rideLogs);
    }
    return stored;
  });

  const applyAccountScope = useCallback((uid: string | null) => {
    const keys = getAccountScopedStorageKeys(uid);
    scopeKeysRef.current = keys;
    // Reload every account-owned slice from that account's own keys (or guest keys).
    // Legacy shared guest data is never copied or uploaded to an account.
    setPrefs(loadInitialPrefs(keys.prefs));
    setSavedPlaces(readJson<SavedPlace[]>(keys.savedPlaces, []) || []);
    setRideLogs(readRideLogsFromStorage(keys.rideLogs));
    setRecentDestinations(readJson<RecentDestination[]>(keys.recentDestinations, []) || []);
    setSavedRouteIds(readJson<string[]>(keys.savedRoutes, []) || []);
    setSavedRouteAliases(readJson<Record<string, string>>(keys.savedRouteAliases, {}) || {});
    setSavedTrips(readJson<SavedTrip[]>(keys.savedTrips, []) || []);
    setAccountScopeUid(keys.scope);
  }, []);

  const [smartRideSession, setSmartRideSession] = useState<SmartRideSession | null>(null);
  const smartRideSessionRef = useRef<SmartRideSession | null>(null);
  useEffect(() => {
    smartRideSessionRef.current = smartRideSession;
  }, [smartRideSession]);

  const [pendingSmartRideCheckpoint, setPendingSmartRideCheckpoint] = useState<SmartRideCheckpoint | null>(() => {
    const ckpt = readJson<SmartRideCheckpoint | null>(STORAGE_KEYS.smartRideCheckpoint, null);
    if (
      ckpt &&
      ckpt.session &&
      ckpt.session.sessionId &&
      isSessionActiveStatus(ckpt.session.status) &&
      Date.now() - (ckpt.savedAtMs || 0) < 6 * 3600 * 1000
    ) {
      const currentUid = auth.currentUser?.uid ?? (isBundledAndroidWebView() ? "android_device_owner" : null);
      if (currentUid && ckpt.ownerUid === currentUid) {
        return ckpt;
      }
      // Keep valid owned checkpoint in storage until its owner signs back in; discard legacy unowned checkpoints.
      if (!ckpt.ownerUid) {
        writeJson(STORAGE_KEYS.smartRideCheckpoint, null);
      }
      return null;
    }
    if (ckpt) writeJson(STORAGE_KEYS.smartRideCheckpoint, null);
    return null;
  });

  const tricycleFareZonesRef = useRef<TricycleFareZone[]>(tricycleFareZones);
  useEffect(() => {
    tricycleFareZonesRef.current = tricycleFareZones;
  }, [tricycleFareZones]);
  const tricycleFareRecordsRef = useRef<TricycleFareRecord[]>(tricycleFareRecords);
  useEffect(() => {
    tricycleFareRecordsRef.current = tricycleFareRecords;
  }, [tricycleFareRecords]);
  const batteryInfoRef = useRef<{ levelPct: number | null; lowBattery: boolean }>({
    levelPct: null,
    lowBattery: false
  });
  const [gpsPermissionState, setGpsPermissionState] = useState<GpsPermissionState>("unknown");
  const gpsPermissionRef = useRef<GpsPermissionState>("unknown");
  const [gpsProviderEnabled, setGpsProviderEnabled] = useState<boolean | null>(null);
  const gpsProviderEnabledRef = useRef<boolean | null>(null);
  const [isNativeAndroidGps, setIsNativeAndroidGps] = useState<boolean>(false);
  const [userLiveTelemetry, setUserLiveTelemetry] = useState<UserLiveTelemetry>(INITIAL_USER_TELEMETRY);
  const userLiveTelemetryRef = useRef<UserLiveTelemetry>(INITIAL_USER_TELEMETRY);
  useEffect(() => {
    userLiveTelemetryRef.current = userLiveTelemetry;
  }, [userLiveTelemetry]);
  const muniBoundariesRef = useRef<MunicipalityBoundary[]>([]);
  useEffect(() => {
    muniBoundariesRef.current = municipalityBoundaries;
  }, [municipalityBoundaries]);
  const batteryProfileRef = useRef(prefs.gpsBatteryProfile);
  useEffect(() => {
    batteryProfileRef.current = prefs.gpsBatteryProfile;
  }, [prefs.gpsBatteryProfile]);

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
  const mergedRoutesRef = useRef<RouteData[]>(mergedRoutes);
  useEffect(() => {
    mergedRoutesRef.current = mergedRoutes;
  }, [mergedRoutes]);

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
        mode: s.kind === "port" || s.id === "balanacan" || s.id === "buyabod" || s.name.toLowerCase().includes("port") ? "ferry" : "jeepney",
        terminalType: s.kind === "port" || s.id === "balanacan" || s.id === "buyabod" || s.name.toLowerCase().includes("port") ? "ferry_port" : "jeepney_terminal",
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

  const settlementsRef = useRef<IslandSettlement[]>([]);
  useEffect(() => {
    settlementsRef.current = settlements;
  }, [settlements]);

  // Enforce strict single-user privacy: purge any legacy shared location records on startup
  useEffect(() => {
    clearAllLiveSyncStorage();
  }, []);

  // Track geolocation permission state (Permissions API + Native Android bridge) and battery level
  useEffect(() => {
    const syncNativeStatus = () => {
      const st = readNativeGpsStatus();
      if (!st) return;
      setIsNativeAndroidGps(st.isNativeAndroid);
      const granted = st.fineGranted || st.coarseGranted;
      const enabled = st.locationEnabled && (st.gpsProviderEnabled || st.networkProviderEnabled);
      setGpsProviderEnabled(enabled);
      gpsProviderEnabledRef.current = enabled;
      if (granted) {
        setGpsPermissionState("granted");
        gpsPermissionRef.current = "granted";
      }
      setLiveMeter((prev) =>
        prev.status === "idle"
          ? prev
          : {
              ...prev,
              gpsProviderEnabled: enabled,
              permissionState: granted ? "granted" : prev.permissionState
            }
      );
      setUserLiveTelemetry((prev) =>
        !prev.watching
          ? prev
          : {
              ...prev,
              gpsProviderEnabled: enabled,
              permissionState: granted ? "granted" : prev.permissionState
            }
      );
    };

    syncNativeStatus();
    const onNativeStatusEvt = () => syncNativeStatus();
    window.addEventListener("moryongo:native-gps-status", onNativeStatusEvt);
    window.addEventListener("focus", syncNativeStatus);

    let permStatusObj: PermissionStatus | null = null;
    const onPermChange = () => {
      if (!permStatusObj) return;
      const mapped: GpsPermissionState =
        permStatusObj.state === "granted"
          ? "granted"
          : permStatusObj.state === "denied"
            ? "denied"
            : "prompt";
      setGpsPermissionState(mapped);
      gpsPermissionRef.current = mapped;
    };
    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((ps) => {
          permStatusObj = ps;
          onPermChange();
          ps.addEventListener?.("change", onPermChange);
        })
        .catch(() => {
          // Permissions API unavailable in some WebViews
        });
    } else if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsPermissionState("unavailable");
      gpsPermissionRef.current = "unavailable";
    }

    type BatteryManagerLike = {
      level: number;
      charging: boolean;
      addEventListener?: (type: string, fn: () => void) => void;
      removeEventListener?: (type: string, fn: () => void) => void;
    };
    let battObj: BatteryManagerLike | null = null;
    const onBattChange = () => {
      if (!battObj) return;
      const pct = Math.round(battObj.level * 100);
      const low = !battObj.charging && pct <= 20;
      batteryInfoRef.current = { levelPct: pct, lowBattery: low };
      setLiveMeter((prev) =>
        prev.status === "idle" ? prev : { ...prev, batteryLevelPct: pct, lowBatteryMode: low }
      );
    };
    const navWithBatt = navigator as unknown as { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof navWithBatt.getBattery === "function") {
      navWithBatt
        .getBattery()
        .then((b) => {
          battObj = b;
          onBattChange();
          b.addEventListener?.("levelchange", onBattChange);
          b.addEventListener?.("chargingchange", onBattChange);
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener("moryongo:native-gps-status", onNativeStatusEvt);
      window.removeEventListener("focus", syncNativeStatus);
      permStatusObj?.removeEventListener?.("change", onPermChange);
      battObj?.removeEventListener?.("levelchange", onBattChange);
      battObj?.removeEventListener?.("chargingchange", onBattChange);
    };
  }, []);

  const openDeviceLocationSettings = useCallback(() => {
    const bridge = getNativeGpsBridge();
    if (bridge?.openLocationSettings) {
      try {
        bridge.openLocationSettings();
        return;
      } catch {
        // fallback toast below
      }
    }
    showToast("Open your device Settings → Location and enable High Accuracy GPS.");
  }, [showToast]);

  // Flush queued offline GPS location records when connectivity returns (kept strictly private to signed-in owner)
  useEffect(() => {
    if (isOffline) return;
    const lm = liveMeterRef.current;
    if (lm.status === "idle") return;
    const queued = flushOfflineLocationQueue();
    if (queued.length > 0) {
      if (lm.sessionId) removeLiveSessionUpdate(lm.sessionId);
      setLiveMeter((prev) => ({
        ...prev,
        status: prev.status === "disconnected" ? "tracking" : prev.status,
        shareBeacon: false,
        allowedAudience: "private_only",
        syncWritesCount: prev.syncWritesCount + 1,
        lastCloudSyncMs: Date.now(),
        queuedOfflineUpdates: 0
      }));
    }
  }, [isOffline]);

  const liveMonitorSessions = useMemo<LiveMonitorSession[]>(() => {
    if (!auth.currentUser && !isBundledAndroidWebView()) {
      return [];
    }
    const nowMs = Date.now();
    const list: LiveMonitorSession[] = [];
    const seenIds = new Set<string>();
    const ownerId = auth.currentUser?.uid ?? "private_session_owner";
    const lm = liveMeter;
    if (lm.status !== "idle" && lm.points.length > 0) {
      const lastPt = lm.points[lm.points.length - 1];
      const sid = lm.sessionId || "local_active_session";
      seenIds.add(sid);
      list.push({
        sessionId: sid,
        userId: ownerId,
        displayName: driverProfile
          ? `${driverProfile.driverName} (#${driverProfile.bodyNumber || "MRQ"})`
          : "My Live GPS Device",
        tripCode: lm.tripCode || "MRQ-LIVE",
        mode: lm.mode,
        vehicleType: lm.mode,
        municipality:
          lm.areaContext?.municipality ||
          driverProfile?.municipality ||
          nearestMunicipalityName(lastPt.lat, lastPt.lng),
        areaLabel: lm.areaContext?.label || "Location area unavailable",
        originName: lm.originLabel || "Current GPS",
        destinationName: lm.destinationLabel || activePlan?.toName || "In transit",
        latitude: lm.displayLocation?.lat ?? lastPt.lat,
        longitude: lm.displayLocation?.lng ?? lastPt.lng,
        rawLatitude: lastPt.rawLat ?? lastPt.lat,
        rawLongitude: lastPt.rawLng ?? lastPt.lng,
        accuracy: typeof lm.accuracyM === "number" ? lm.accuracyM : null,
        accuracyTier: lm.accuracyTier,
        qualityStatus: lm.qualityStatus,
        speed: typeof lm.speedKmh === "number" ? lm.speedKmh : null,
        avgSpeed: lm.avgSpeedKmh,
        speedSource: lm.speedSource,
        heading: typeof lm.heading === "number" ? lm.heading : null,
        altitude: lm.altitudeM,
        provider: lm.provider,
        sequenceNumber: lm.sequenceNumber,
        outsideOperatingArea: lm.outsideOperatingArea,
        gapCount: lm.gapCount,
        rejectedJumpCount: lm.rejectedJumpCount,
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
        sharingEnabled: false,
        allowedAudience: "private_only",
        startTimeMs: lm.startedAtMs || nowMs,
        startedAtMs: lm.startedAtMs || nowMs,
        lastUpdatedAtMs: lm.lastFixMs || nowMs,
        deviceTimestampMs: lm.lastDeviceFixMs || lm.lastFixMs || nowMs,
        elapsedSec: lm.elapsedSec,
        isOwnSession: true
      });
    }
    if (smartRideSession && smartRideSession.finalizedAtMs === null) {
      const sr = smartRideSession;
      const lastPt = sr.points.length > 0 ? sr.points[sr.points.length - 1] : null;
      const lat = sr.displayLocation?.lat ?? lastPt?.lat ?? sr.originLat;
      const lng = sr.displayLocation?.lng ?? lastPt?.lng ?? sr.originLng;
      const sid = sr.sessionId || "smart_ride_active_session";
      if (!seenIds.has(sid) && typeof lat === "number" && typeof lng === "number") {
        seenIds.add(sid);
        list.push({
          sessionId: sid,
          userId: ownerId,
          displayName: `Smart Ride (${sr.vehicleType === "jeepney" ? "Jeepney" : "Tricycle"})`,
          tripCode: sr.tripCode || "SR-LIVE",
          mode: sr.vehicleType,
          vehicleType: sr.vehicleType,
          municipality:
            sr.areaContext?.municipality ||
            sr.destination.municipality ||
            nearestMunicipalityName(lat, lng),
          areaLabel: sr.areaContext?.label || nearestMunicipalityName(lat, lng),
          originName: sr.originLabel || "Current GPS",
          destinationName: sr.destination.name || "In transit",
          latitude: lat,
          longitude: lng,
          rawLatitude: lastPt?.rawLat ?? sr.rawLocation?.latitude ?? lat,
          rawLongitude: lastPt?.rawLng ?? sr.rawLocation?.longitude ?? lng,
          accuracy: typeof sr.accuracyM === "number" ? sr.accuracyM : null,
          accuracyTier: sr.accuracyTier,
          qualityStatus: sr.qualityStatus,
          speed: typeof sr.speedKmh === "number" ? sr.speedKmh : null,
          avgSpeed: sr.avgSpeedKmh,
          speedSource: sr.speedSource,
          heading: typeof sr.heading === "number" ? sr.heading : null,
          altitude: sr.rawLocation?.altitude ?? null,
          provider: sr.rawLocation?.provider ?? "unknown",
          sequenceNumber: sr.sequenceNumber,
          outsideOperatingArea: sr.outsideOperatingArea,
          gapCount: sr.gapCount,
          rejectedJumpCount: sr.rejectedJumpCount,
          distanceKm: sr.distanceMeters / 1000,
          farePhp:
            sr.estimatedFareResult.available &&
            typeof sr.estimatedFareResult.finalFarePhp === "number"
              ? sr.estimatedFareResult.finalFarePhp
              : 0,
          pointCount: sr.points.length,
          status:
            sr.status === "gps_interrupted"
              ? "stale"
              : sr.status === "gps_unavailable"
                ? "disconnected"
                : isOffline
                  ? "disconnected"
                  : "active",
          sharingEnabled: false,
          allowedAudience: "private_only",
          startTimeMs: sr.startedAtMs || nowMs,
          startedAtMs: sr.startedAtMs || nowMs,
          lastUpdatedAtMs: sr.lastFixMs || nowMs,
          deviceTimestampMs: sr.lastDeviceFixMs || sr.lastFixMs || nowMs,
          elapsedSec: sr.elapsedSec,
          isOwnSession: true
        });
      }
    }
    if (
      lm.status === "idle" &&
      !smartRideSession &&
      userLiveTelemetry.watching &&
      userLiveTelemetry.hasRealFix &&
      userLiveTelemetry.displayLocation
    ) {
      const dl = userLiveTelemetry.displayLocation;
      const walkSid = "walk_live_gps_session";
      if (!seenIds.has(walkSid)) {
        seenIds.add(walkSid);
        list.push({
          sessionId: walkSid,
          userId: ownerId,
          displayName: "My Live GPS Tracker",
          tripCode: "GPS-LIVE",
          mode: "jeepney",
          vehicleType: "jeepney",
          municipality:
            userLiveTelemetry.areaContext?.municipality ||
            nearestMunicipalityName(dl.lat, dl.lng),
          areaLabel:
            userLiveTelemetry.areaContext?.label || nearestMunicipalityName(dl.lat, dl.lng),
          originName: "Current GPS",
          destinationName: activePlan?.toName || "Live Location Monitor",
          latitude: dl.lat,
          longitude: dl.lng,
          rawLatitude: userLiveTelemetry.rawLocation?.latitude ?? dl.lat,
          rawLongitude: userLiveTelemetry.rawLocation?.longitude ?? dl.lng,
          accuracy:
            typeof userLiveTelemetry.accuracyM === "number"
              ? userLiveTelemetry.accuracyM
              : null,
          accuracyTier: userLiveTelemetry.accuracyTier,
          qualityStatus: userLiveTelemetry.qualityStatus,
          speed:
            typeof userLiveTelemetry.speedKmh === "number"
              ? userLiveTelemetry.speedKmh
              : null,
          avgSpeed: null,
          speedSource: userLiveTelemetry.speedSource,
          heading:
            typeof userLiveTelemetry.heading === "number"
              ? userLiveTelemetry.heading
              : null,
          altitude: userLiveTelemetry.altitudeM,
          provider: userLiveTelemetry.provider,
          sequenceNumber: userLiveTelemetry.trail.length,
          outsideOperatingArea: userLiveTelemetry.outsideOperatingArea,
          gapCount: userLiveTelemetry.gapCount,
          rejectedJumpCount: userLiveTelemetry.rejectedJumpCount,
          distanceKm: userLiveTelemetry.distanceMeters / 1000,
          farePhp: 0,
          pointCount: userLiveTelemetry.trail.length,
          status: isOffline
            ? "disconnected"
            : userLiveTelemetry.stale
              ? "stale"
              : "active",
          sharingEnabled: false,
          allowedAudience: "private_only",
          startTimeMs:
            userLiveTelemetry.trail[0]?.ts || userLiveTelemetry.lastFixMs || nowMs,
          startedAtMs:
            userLiveTelemetry.trail[0]?.ts || userLiveTelemetry.lastFixMs || nowMs,
          lastUpdatedAtMs: userLiveTelemetry.lastFixMs || nowMs,
          deviceTimestampMs:
            userLiveTelemetry.lastDeviceFixMs || userLiveTelemetry.lastFixMs || nowMs,
          elapsedSec:
            userLiveTelemetry.trail.length > 0 && userLiveTelemetry.lastFixMs > 0
              ? Math.max(
                  0,
                  Math.round(
                    (userLiveTelemetry.lastFixMs - userLiveTelemetry.trail[0].ts) / 1000
                  )
                )
              : 0,
          isOwnSession: true
        });
      }
    }
    for (const h of (trackingHistory || []).slice(0, 8)) {
      if (seenIds.has(h.sessionId)) continue;
      if (nowMs - (h.endTimeMs || 0) > 6 * 3600 * 1000) continue;
      const lastPt = h.sampledPath?.length ? h.sampledPath[h.sampledPath.length - 1] : null;
      if (!lastPt) continue;
      seenIds.add(h.sessionId);
      list.push({
        sessionId: h.sessionId,
        userId: ownerId,
        displayName: h.displayName || "My Completed Journey",
        tripCode: h.tripCode || "MRQ-END",
        mode: h.mode || "jeepney",
        vehicleType: h.vehicleType || h.mode || "jeepney",
        municipality: h.municipality || "Boac",
        originName: h.originName || "GPS Start",
        destinationName: h.destinationName || "GPS End",
        latitude: lastPt.lat,
        longitude: lastPt.lng,
        rawLatitude: lastPt.rawLat ?? lastPt.lat,
        rawLongitude: lastPt.rawLng ?? lastPt.lng,
        accuracy: typeof lastPt.acc === "number" ? lastPt.acc : null,
        speed: null,
        avgSpeed: h.avgSpeedKmh ?? null,
        speedSource: "unavailable",
        heading: null,
        gapCount: h.gapCount ?? 0,
        rejectedJumpCount: h.rejectedJumpCount ?? 0,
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
    return list.filter((s) => s.isOwnSession === true);
  }, [liveMeter, smartRideSession, userLiveTelemetry, driverProfile, activePlan, isOffline, trackingHistory]);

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
    let overpassDelayTimer: number | null = null;
    const countBrgys = (list: MunicipalityData[]) =>
      list.reduce((acc, m) => acc + (m.barangays?.length || 0), 0);

    const hydrateFromOffline = () => {
      const snap = readJson<{
        syncedAtMs?: number;
        stops?: StopData[];
        routes?: RouteData[];
        municipalities?: MunicipalityData[];
      } | null>(STORAGE_KEYS.offlineDirectory, null);
      if (!snap) return null;
      const snapStops = snap.stops || [];
      const snapRoutes = snap.routes || [];
      const snapMunis = snap.municipalities || [];
      setStops(snapStops);
      setRoutes(snapRoutes);
      setMunicipalities(snapMunis);
      return {
        syncedAtMs: typeof snap.syncedAtMs === "number" ? snap.syncedAtMs : 0,
        stopsLen: snapStops.length,
        routesLen: snapRoutes.length,
        brgyLen: countBrgys(snapMunis)
      };
    };
    const cachedOfflineMeta = hydrateFromOffline();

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
        const nowMs = Date.now();
        const snapshotFresh =
          cachedOfflineMeta !== null &&
          nowMs - cachedOfflineMeta.syncedAtMs < 12 * 3600 * 1000 &&
          cachedOfflineMeta.stopsLen === sList.length &&
          cachedOfflineMeta.routesLen === rList.length &&
          cachedOfflineMeta.brgyLen === countBrgys(mList);
        if (!snapshotFresh) {
          savePublicOfflineSnapshot(sList, rList, mList);
        }
      } catch {
        if (!hydrateFromOffline()) {
          showToast("Could not load Marinduque data");
        }
      }
      const w = await fetchMarinduqueWeather();
      if (active && w) setWeather(w);

      // Background hydrate live island-wide OSM barangays, subdivisions, sitios, puroks & places.
      // On desktop delay is 0ms (immediate, unchanged); on mobile defer briefly so initial map tiles load first.
      const runOverpassHydration = () => {
        if (!active) return;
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

        if (mapLayers.roads_streets && !envLoadingRef.current.roads_streets) {
          envLoadingRef.current.roads_streets = true;
          fetchOsmEnvLayer("roads_streets")
            .then((list) => {
              if (!active || !list.length) return;
              setEnvFeatures((prev) => ({ ...prev, roads_streets: list }));
            })
            .finally(() => {
              envLoadingRef.current.roads_streets = false;
            });
        }
      };

      if (active) {
        const delayMs = bootPerfProfileRef.current.bootOverpassDelayMs;
        if (delayMs > 0) {
          overpassDelayTimer = window.setTimeout(runOverpassHydration, delayMs);
        } else {
          runOverpassHydration();
        }
      }
    })();

    return () => {
      active = false;
      if (overpassDelayTimer !== null) {
        window.clearTimeout(overpassDelayTimer);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // History popstate + Online/Offline listeners + Escape shortcut
  useEffect(() => {
    const onPop = () => {
      const parsed = parseUrlLocation();
      setTab(parsed.tab);
      setSubScreen(parsed.subScreen);
      if (parsed.fareZoneId) {
        setSelectedFareZoneId(parsed.fareZoneId);
      }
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
      tricycle_fare_matrix: "/tricycle-fare-matrix",
      driver_portal: "/driver",
      admin_dashboard: "/admin",
      live_dashboard: "/dashboard",
      weather_dashboard: "/weather",
      heat_effects_portal: "/heat-effects",
      offline_maps: "/offline",
      sani: "/more/sani"
    };
    const nextUrl = sub && slugMap[sub] ? slugMap[sub] : "/more";
    if (window.location.pathname !== nextUrl) window.history.pushState({}, "", nextUrl);
  }, []);

  const openTricycleZonePortal = useCallback((zoneId: string) => {
    setSelectedFareZoneId(zoneId);
    setTab("more");
    setSubScreen("tricycle_fare_matrix");
    const nextUrl =
      zoneId === SEASIDE_ZONE_ID
        ? "/seaside-zone"
        : zoneId === ILAYA_I_ZONE_ID
          ? "/ilaya-i-zone"
          : zoneId === RIVERSIDE_ZONE_ID
            ? "/riverside-zone"
            : zoneId === POBLACION_ZONE_ID
              ? "/poblacion-zone"
              : zoneId === SPECIAL_ZONE_I_ID
                ? "/special-zone-i"
                : zoneId === SPECIAL_ZONE_II_ID
                  ? "/special-zone-ii"
                  : "/ilaya-ii-zone";
    if (window.location.pathname !== nextUrl) window.history.pushState({}, "", nextUrl);
  }, []);

  const goBackFromSub = useCallback(() => {
    setSubScreen(null);
    setTab("more");
    if (window.location.pathname !== "/more") window.history.pushState({}, "", "/more");
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal((cur) => {
      if (cur?.type === "auth") {
        pendingPostAuthActionRef.current = null;
      }
      return null;
    });
  }, []);

  // Preferences
  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    const prefsStorageKey = scopeKeysRef.current.prefs;
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeJson(prefsStorageKey, next);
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
      const minZoom = mode3d ? 14.0 : 12.5;
      if ((!mode3d && !wantsDetailed) || cam.zoom < minZoom) {
        setIsLoadingBuildings(false);
        return;
      }
      const cLat = Math.max(13.15, Math.min(13.59, cam.lat));
      const cLng = Math.max(121.79, Math.min(122.21, cam.lng));
      const cellLat = Math.floor(cLat / OSM_CELL_SIZE);
      const cellLng = Math.floor(cLng / OSM_CELL_SIZE);
      const mergeCellOutputs = (cellData: {
        settlements: IslandSettlement[];
        streets: MapStreetLabel[];
        places?: MarinduquePlace[];
      }) => {
        if (cellData.settlements.length) {
          setCellSettlements((prev) => {
            const m = new Map(prev.map((s) => [s.id, s]));
            for (const s of cellData.settlements) m.set(s.id, s);
            return Array.from(m.values()).slice(-600);
          });
        }
        if (cellData.streets.length) {
          setCellStreets((prev) => {
            const m = new Map(prev.map((sr) => [sr.id, sr]));
            for (const sr of cellData.streets) m.set(sr.id, sr);
            const arr = Array.from(m.values());
            return arr.length > 3000 ? arr.slice(arr.length - 3000) : arr;
          });
        }
        if (cellData.places && cellData.places.length) {
          setOsmPlaces((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            let changed = false;
            for (const p of cellData.places!) {
              if (!byId.has(p.id)) {
                byId.set(p.id, p);
                changed = true;
              }
            }
            return changed ? Array.from(byId.values()) : prev;
          });
        }
      };

      if (getCachedBuildingTile(cellLat, cellLng)) {
        const cached = collectNearbyCachedCellData(cellLat, cellLng);
        setBuildings(cached.buildings.length ? cached.buildings : collectNearbyCachedBuildings(cellLat, cellLng));
        mergeCellOutputs(cached);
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
          mergeCellOutputs(result);
          setBuildingError(result.error);
          setIsLoadingBuildings(false);
        },
        immediate ? 40 : bootPerfProfileRef.current.buildingFetchDebounceMs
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
      if (envLayerIds.includes(layerId) && !envHydratedOsmRef.current[layerId] && !envLoadingRef.current[layerId]) {
        envLoadingRef.current[layerId] = true;
        setEnvLoading((prev) => ({ ...prev, [layerId]: true }));
        fetchOsmEnvLayer(layerId).then((list) => {
          envHydratedOsmRef.current[layerId] = true;
          setEnvFeatures((prev) => ({
            ...prev,
            [layerId]: mergeEnvFeatureLists(prev[layerId] || BASELINE_ENV_FEATURES[layerId] || [], list)
          }));
          envLoadingRef.current[layerId] = false;
          setEnvLoading((prev) => ({ ...prev, [layerId]: false }));
        });
      }
    },
    [persistLayers, satelliteLabelsEnabled, placesLoadedOnce, isLoadingPlaces, loadOsmPlaces, camera.lat, camera.lng]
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
        writeJson(scopeKeysRef.current.recentDestinations, trimmed);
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
        setFollowUserLocation(false);
        recordDestinationVisit(toPt);
        setCamera({ lat: (fromPt.lat + toPt.lat) / 2, lng: (fromPt.lng + toPt.lng) / 2, zoom: 11.4 });
      }
      return best;
    },
    [stops, mergedRoutes, fareReports, prefs.fareType, prefs.preferredMode, prefs.routePreference, recordDestinationVisit, setFollowUserLocation]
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
    (
      target: "destination" | "Home" | "Work" | "smart_ride_destination",
      draftSmartDest: SmartRideDestination | null = null
    ) => {
      smartRideDraftDestRef.current = target === "smart_ride_destination" ? draftSmartDest : null;
      setIsPickingOnMap(true);
      setPinPickTarget(target);
      setActiveModal(null);
      setTab("map");
      setSubScreen(null);
      if (
        target === "smart_ride_destination" &&
        draftSmartDest &&
        Number.isFinite(draftSmartDest.lat) &&
        Number.isFinite(draftSmartDest.lng) &&
        Math.abs(draftSmartDest.lat) > 0.1 &&
        Math.abs(draftSmartDest.lng) > 0.1
      ) {
        window.dispatchEvent(
          new CustomEvent("moryongo:flyto", {
            detail: { lat: draftSmartDest.lat, lng: draftSmartDest.lng, zoom: Math.max(cameraRef.current.zoom, 15.2) }
          })
        );
        setCamera((c) => ({ lat: draftSmartDest.lat, lng: draftSmartDest.lng, zoom: Math.max(c.zoom, 15.2) }));
      }
      showToast(
        prefs.language === "fil"
          ? "Igalaw ang mapa para itapat ang pin at pindutin ang Confirm Pin"
          : "Pan the map under the crosshair and tap Confirm Pin"
      );
    },
    [prefs.language, showToast]
  );

  const cancelMapPinPicker = useCallback(() => {
    const wasSmart = pinPickTarget === "smart_ride_destination";
    const draft = smartRideDraftDestRef.current;
    smartRideDraftDestRef.current = null;
    setIsPickingOnMap(false);
    setPinPickTarget(null);
    if (wasSmart) {
      const hasValidDraft =
        draft &&
        Number.isFinite(draft.lat) &&
        Number.isFinite(draft.lng) &&
        Math.abs(draft.lat) > 0.1 &&
        Math.abs(draft.lng) > 0.1;
      setActiveModal({ type: "smart_ride_wizard", initialDestination: hasValidDraft ? draft : null });
    }
  }, [pinPickTarget]);

  const confirmMapPinPick = useCallback(
    (overrideCoords?: { lat: number; lng: number }) => {
      const pickedLat =
        overrideCoords && Number.isFinite(overrideCoords.lat)
          ? overrideCoords.lat
          : cameraRef.current.lat;
      const pickedLng =
        overrideCoords && Number.isFinite(overrideCoords.lng)
          ? overrideCoords.lng
          : cameraRef.current.lng;
      const target = pinPickTarget;
      const draft = smartRideDraftDestRef.current;
      smartRideDraftDestRef.current = null;
      setIsPickingOnMap(false);
      setPinPickTarget(null);
      if (target === "smart_ride_destination") {
        // Resolve exact municipality & barangay via polygon boundaries first (never blindly guess nearest town center)
        const area = resolveMarinduqueAreaContext({
          lat: pickedLat,
          lng: pickedLng,
          accuracyMeters: 5,
          municipalityBoundaries: muniBoundariesRef.current,
          settlements: settlementsRef.current
        });
        const resolvedMuni = area.municipality || nearestMunicipalityName(pickedLat, pickedLng);

        // Determine whether the user refined a draft pin nearby (<= 250 m) or dragged to a totally different spot.
        const draftHadVerifiedCoord = Boolean(
          draft &&
            draft.coordinateVerified !== false &&
            Math.abs(draft.lat) > 0.1 &&
            Math.abs(draft.lng) > 0.1
        );
        const movedMeters =
          draftHadVerifiedCoord && draft
            ? calculateDistance(draft.lat, draft.lng, pickedLat, pickedLng)
            : null;
        const relocatedFar = movedMeters !== null && movedMeters > 250;

        // If moved > 250 m away from original draft, strip stale fareRecordId/placeId/stopId so wrong tariff NEVER applies.
        const activeZones = getActiveFareZones(tricycleFareZonesRef.current);
        const freshMatrixMatch = relocatedFar || !draft?.fareRecordId
          ? findMatchingFareRecordForPoint(
              tricycleFareRecordsRef.current,
              activeZones,
              pickedLat,
              pickedLng,
              0.25
            )
          : null;

        const keptFareRecordId = relocatedFar
          ? freshMatrixMatch?.record.id
          : draft?.fareRecordId || freshMatrixMatch?.record.id;
        const keptFareZoneId = relocatedFar
          ? freshMatrixMatch?.zone.id
          : draft?.fareZoneId || freshMatrixMatch?.zone.id;

        const pinLabel =
          !relocatedFar && draft?.name
            ? draft.name
            : freshMatrixMatch
              ? `${freshMatrixMatch.record.destination} (Pinned)`
              : area.barangay
                ? `Brgy. ${area.barangay}, ${resolvedMuni} (Pinned)`
                : `Pinned Destination (${pickedLat.toFixed(5)}, ${pickedLng.toFixed(5)})`;

        const built = validateAndBuildDestination({
          id: relocatedFar ? undefined : draft?.id,
          name: pinLabel,
          municipality: resolvedMuni,
          barangay: relocatedFar ? area.barangay || undefined : draft?.barangay || area.barangay || undefined,
          lat: pickedLat,
          lng: pickedLng,
          sourceKind: "map_pin",
          sourceLabel:
            !relocatedFar && draft
              ? "Refined Map Pin (WGS84)"
              : area.confidence === "polygon_verified"
                ? "Map Pin · Boundary Verified"
                : "Map Pin (WGS84)",
          placeId: relocatedFar ? undefined : draft?.placeId,
          stopId: relocatedFar ? undefined : draft?.stopId,
          fareRecordId: keptFareRecordId,
          fareZoneId: keptFareZoneId,
          adjustedByUser: true,
          coordinateVerified: true,
          coordinatePrecisionLabel:
            area.confidence === "polygon_verified"
              ? "Exact Map Pin · Boundary Verified"
              : "Exact Map Pin (WGS84)"
        });
        if (!built.valid) {
          showToast(built.error);
          setActiveModal({
            type: "smart_ride_wizard",
            initialDestination: draftHadVerifiedCoord ? draft : null
          });
          return;
        }
        setActiveModal({ type: "smart_ride_wizard", initialDestination: built.destination });
        showToast(
          relocatedFar
            ? `Pin relocated to ${resolvedMuni} — coordinates & fare lookup updated`
            : `Exact destination pin confirmed (${pickedLat.toFixed(5)}, ${pickedLng.toFixed(5)})`
        );
        return;
      }
    const pt: GeoPoint = {
      name:
        target === "Home" || target === "Work"
          ? target
          : `Pinned (${pickedLat.toFixed(4)}, ${pickedLng.toFixed(4)})`,
      lat: pickedLat,
      lng: pickedLng
    };
    if (target === "Home" || target === "Work") {
      const placesStorageKey = scopeKeysRef.current.savedPlaces;
      setSavedPlaces((prev) => {
        const filtered = prev.filter((p) => p.label.toLowerCase() !== target.toLowerCase());
        const next = [
          ...filtered,
          { id: "sp_" + Date.now(), label: target, name: `${target} (${nearestMunicipalityName(pickedLat, pickedLng)})`, lat: pickedLat, lng: pickedLng }
        ];
        writeJson(placesStorageKey, next);
        return next;
      });
      showToast(`${target} location pinned`);
    } else {
      const plan = planAndFocusTrip(originPoint, pt);
      if (!plan) showToast("No direct route found near that pin");
      else showToast("Route planned to pinned location");
    }
  }, [pinPickTarget, originPoint, planAndFocusTrip, showToast]);

  // Shared Admin Dashboard data lives in Firestore so admin edits sync across
  // devices. Legacy on-device copies are migrated once after sign-in.
  useEffect(() => {
    let active = true;
    let loadedUid: string | null = null;
    const resetSharedData = () => {
      setAdminPlaces([]);
      setPlaceCorrections([]);
      setPosts([]);
      setFareReports([]);
      setRideReports([]);
      setRouteIssues([]);
      setAuditLogs([]);
    };
    const unsub = onIdTokenChanged(auth, (fbUser) => {
      const nextUid = fbUser?.uid ?? null;
      if (!fbUser || !fbUser.emailVerified) {
        if (loadedUid !== null) {
          loadedUid = null;
          resetSharedData();
        }
        return;
      }
      if (loadedUid === nextUid) return;
      const admin = isAdminEmail(fbUser.email);
      loadedUid = nextUid;
      const uid = fbUser.uid;
      void loadSharedAdminData(uid, admin)
        .then((data) => {
          if (!active || loadedUid !== uid) return;
          setAdminPlaces((prev) => mergeLoadedRecords(prev, data.adminPlaces));
          setPlaceCorrections((prev) => mergeLoadedRecords(prev, data.placeCorrections));
          setPosts((prev) => mergeLoadedRecords(prev, data.posts));
          setFareReports((prev) =>
            mergeLoadedRecords(prev, data.fareReports).filter(
              (f) => f && f.fareRegular > 0 && isAllowedMode(f.vehicleType)
            )
          );
          setRideReports((prev) => mergeLoadedRecords(prev, data.rideReports));
          setRouteIssues((prev) => mergeLoadedRecords(prev, data.routeIssues));
          setAuditLogs((prev) => mergeLoadedRecords(prev, data.auditLogs));
        })
        .catch(() => {
          // Keep the current state; data loads again on the next sign-in.
        });
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Audit Log helper
  const appendAuditLog = useCallback(
    (action: string, entityType: string, entityId: string, summary: string) => {
      const uid = auth.currentUser?.uid;
      const entry: AuditLogEntry = {
        id: "aud_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        action,
        entityType,
        entityId,
        summary,
        actor: driverProfile ? driverProfile.driverName : "Web Admin",
        createdAtMs: Date.now(),
        ...(uid ? { actorUid: uid } : {})
      };
      setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
      void appendAdminAuditRecord(entry).catch(() => {
        // The action itself reports its own save error; a missed log entry is skipped.
      });
    },
    [driverProfile]
  );

  // Live GPS Meter Engine (WGS84 EPSG:4326 validated + drift/jump filtered + native Android bridge aware)
  const stopNativeWatchIfMode = useCallback((mode: "meter" | "walk" | "smart_ride" | "all") => {
    if (mode === "all" || nativeWatchModeRef.current === mode) {
      nativeWatchModeRef.current = "none";
      try {
        getNativeGpsBridge()?.stopForegroundWatch?.();
      } catch {
        // ignore bridge cleanup errors
      }
    }
  }, []);

  const stopLocateWatch = useCallback(() => {
    const wasActive =
      walkWatchActiveRef.current ||
      userLiveTelemetryRef.current.watching ||
      locateWatchIdRef.current !== null ||
      nativeWatchModeRef.current === "walk";
    walkWatchActiveRef.current = false;
    walkWatchTokenRef.current += 1;
    if (locateWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locateWatchIdRef.current);
      locateWatchIdRef.current = null;
    }
    if (locateTickTimerRef.current !== null) {
      window.clearInterval(locateTickTimerRef.current);
      locateTickTimerRef.current = null;
    }
    stopNativeWatchIfMode("walk");
    walkFilterRef.current = createInitialGpsFilterState();
    locateNotifiedRef.current = false;
    setFollowUserLocation(false);
    const cleared: UserLiveTelemetry = {
      ...INITIAL_USER_TELEMETRY,
      permissionState: gpsPermissionRef.current,
      gpsProviderEnabled: gpsProviderEnabledRef.current
    };
    userLiveTelemetryRef.current = cleared;
    setUserLiveTelemetry(cleared);
    if (wasActive) {
      showToast("Live GPS tracking stopped");
    }
  }, [setFollowUserLocation, stopNativeWatchIfMode, showToast]);

  const stopGpsTimers = useCallback(() => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    if (gpsTickTimerRef.current !== null) {
      window.clearInterval(gpsTickTimerRef.current);
      gpsTickTimerRef.current = null;
    }
    meterPollInFlightRef.current = false;
    stopNativeWatchIfMode("meter");
  }, [stopNativeWatchIfMode]);

  const stopSmartRideTimers = useCallback(() => {
    if (smartRideWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(smartRideWatchIdRef.current);
      smartRideWatchIdRef.current = null;
    }
    if (smartRideTickTimerRef.current !== null) {
      window.clearInterval(smartRideTickTimerRef.current);
      smartRideTickTimerRef.current = null;
    }
    smartRidePollInFlightRef.current = false;
    stopNativeWatchIfMode("smart_ride");
  }, [stopNativeWatchIfMode]);

  const requireSignedInForTracking = useCallback(
    (
      featureLabel: string,
      pendingAction?:
        | { type: "live_gps_only" }
        | { type: "live_gps_smart_ride" }
        | {
            type: "smart_ride_wizard";
            initialDestination: SmartRideDestination | null;
            options?: { routeId?: string | null; vehicleType?: SmartRideVehicleType };
          }
    ): boolean => {
      if (auth.currentUser || isBundledAndroidWebView()) return true;
      pendingPostAuthActionRef.current = pendingAction ?? null;
      const msg =
        prefs.language === "fil"
          ? `Mag-sign in muna gamit ang Google para magamit ang ${featureLabel}.`
          : `Please sign in with Google first to use ${featureLabel}.`;
      showToast(msg);
      setActiveModal({ type: "auth" });
      return false;
    },
    [prefs.language, showToast]
  );

  // Enforce strict per-user isolation: stop active GPS/Live Meter/Smart Ride and reset telemetry on sign-out or account switch
  const prevAuthUidRef = useRef<string | null>(auth.currentUser?.uid ?? null);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      const nextUid = fbUser?.uid ?? null;
      const prevUid = prevAuthUidRef.current;
      prevAuthUidRef.current = nextUid;

      if (!nextUid || (prevUid && prevUid !== nextUid)) {
        walkWatchActiveRef.current = false;
        walkWatchTokenRef.current += 1;
        meterWatchActiveRef.current = false;
        meterWatchTokenRef.current += 1;
        smartRideWatchActiveRef.current = false;
        smartRideWatchTokenRef.current += 1;
        stopGpsTimers();
        stopSmartRideTimers();
        if (locateWatchIdRef.current !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(locateWatchIdRef.current);
          locateWatchIdRef.current = null;
        }
        if (locateTickTimerRef.current !== null) {
          window.clearInterval(locateTickTimerRef.current);
          locateTickTimerRef.current = null;
        }
        stopNativeWatchIfMode("walk");
        walkFilterRef.current = createInitialGpsFilterState();
        meterFilterRef.current = createInitialGpsFilterState();
        smartRideFilterRef.current = createInitialGpsFilterState();
        locateNotifiedRef.current = false;
        setFollowUserLocation(false);
        clearAllLiveSyncStorage();

        smartRideSessionRef.current = null;
        setSmartRideSession(null);

        liveMeterRef.current = INITIAL_METER;
        setLiveMeter(INITIAL_METER);
        setPendingSessionCheckpoint(null);

        const clearedTel: UserLiveTelemetry = {
          ...INITIAL_USER_TELEMETRY,
          permissionState: gpsPermissionRef.current,
          gpsProviderEnabled: gpsProviderEnabledRef.current
        };
        userLiveTelemetryRef.current = clearedTel;
        setUserLiveTelemetry(clearedTel);

        if (!nextUid) {
          setPendingSmartRideCheckpoint(null);
          writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
          setActiveModal((cur) =>
            cur?.type === "smart_ride_wizard" || cur?.type === "live_meter_setup" ? null : cur
          );
        }
      }

      // Restore interrupted Smart Ride & Live Meter checkpoints ONLY if they belong to this exact signed-in user
      if (nextUid) {
        const stored = readJson<SmartRideCheckpoint | null>(STORAGE_KEYS.smartRideCheckpoint, null);
        if (
          stored &&
          stored.ownerUid === nextUid &&
          stored.session &&
          stored.session.sessionId &&
          isSessionActiveStatus(stored.session.status) &&
          Date.now() - (stored.savedAtMs || 0) < 6 * 3600 * 1000
        ) {
          setPendingSmartRideCheckpoint(stored);
        } else {
          setPendingSmartRideCheckpoint(null);
        }
        const storedMeterCkpt = readJson<LiveSessionCheckpoint | null>(STORAGE_KEYS.liveSessionCheckpoint, null);
        if (
          storedMeterCkpt &&
          storedMeterCkpt.ownerUid === nextUid &&
          storedMeterCkpt.sessionId &&
          Date.now() - (storedMeterCkpt.savedAtMs || 0) < 6 * 3600 * 1000
        ) {
          setPendingSessionCheckpoint({
            ...storedMeterCkpt,
            shareBeacon: false,
            allowedAudience: "private_only"
          });
        } else {
          setPendingSessionCheckpoint(null);
          if (storedMeterCkpt && storedMeterCkpt.ownerUid !== nextUid) {
            writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
          }
        }
      }
    });
    return () => unsub();
  }, [setFollowUserLocation, stopGpsTimers, stopNativeWatchIfMode, stopSmartRideTimers]);

  useEffect(() => {
    return () => {
      walkWatchActiveRef.current = false;
      walkWatchTokenRef.current += 1;
      meterWatchActiveRef.current = false;
      meterWatchTokenRef.current += 1;
      smartRideWatchActiveRef.current = false;
      smartRideWatchTokenRef.current += 1;
      stopGpsTimers();
      stopSmartRideTimers();
      if (locateWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locateWatchIdRef.current);
        locateWatchIdRef.current = null;
      }
      if (locateTickTimerRef.current !== null) {
        window.clearInterval(locateTickTimerRef.current);
        locateTickTimerRef.current = null;
      }
      stopNativeWatchIfMode("all");
    };
  }, [stopGpsTimers, stopSmartRideTimers, stopNativeWatchIfMode]);

  const saveCheckpointToStorage = useCallback((m: LiveMeterState) => {
    const ownerUid = auth.currentUser?.uid ?? (isBundledAndroidWebView() ? "android_device_owner" : null);
    if (!m || m.status === "idle" || !m.sessionId || !ownerUid) {
      writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
      return;
    }
    const ckpt: LiveSessionCheckpoint = {
      ownerUid,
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
      shareBeacon: false,
      allowedAudience: "private_only",
      recordJourneyPath: m.recordJourneyPath,
      retentionDays: m.retentionDays,
      startedAtMs: m.startedAtMs,
      lastFixMs: m.lastFixMs,
      points: m.points.slice(-160),
      sequenceNumber: m.sequenceNumber,
      rejectedJumpCount: m.rejectedJumpCount,
      driftSuppressedCount: m.driftSuppressedCount,
      gapCount: m.gapCount,
      savedAtMs: Date.now()
    };
    writeJson(STORAGE_KEYS.liveSessionCheckpoint, ckpt);
  }, []);

  // Shared validated fix processor for active Live Meter journeys (used by both Browser Geolocation & Native Android Bridge)
  const processMeterGpsInput = useCallback(
    (payload: NativeGpsFixPayload) => {
      const cur = liveMeterRef.current;
      if (!meterWatchActiveRef.current || cur.status === "paused" || cur.status === "idle") return;

      const evalRes = evaluateGpsFix(
        {
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracy: payload.accuracy,
          altitude: payload.altitude,
          altitudeAccuracy: payload.altitudeAccuracy,
          speed: payload.speed,
          heading: payload.heading,
          deviceTimestamp: payload.deviceTimestamp,
          receivedTimestamp: Date.now(),
          provider: payload.provider,
          isMock: payload.isMock
        },
        meterFilterRef.current,
        { mode: cur.mode }
      );
      meterFilterRef.current = evalRes.nextState;

      // Mark permission granted once a valid reading arrives
      if (gpsPermissionRef.current !== "granted") {
        gpsPermissionRef.current = "granted";
        setGpsPermissionState("granted");
      }

      const now = Date.now();
      const nextRawPoints = evalRes.raw
        ? [...cur.rawPoints, evalRes.raw].slice(-400)
        : cur.rawPoints;

      // Rejected jumps, invalid coords, outdated/out-of-order fixes: NEVER overwrite trusted marker, HUD accuracy, or falsely refresh stale timer!
      if (!evalRes.accepted) {
        const incJump = evalRes.status === "jump_rejected" ? 1 : 0;
        const incDrift = evalRes.status === "stationary_drift" ? 1 : 0;
        const preserveTrustedReadout =
          cur.points.length > 0 && evalRes.status !== "stationary_drift";
        const hasFreshTrustedFix =
          cur.points.length > 0 && cur.lastFixMs > 0 && now - cur.lastFixMs < 15_000;
        const suppressTransientWarning =
          hasFreshTrustedFix &&
          (evalRes.status === "low_confidence" ||
            evalRes.status === "out_of_order" ||
            evalRes.status === "stale_timestamp");
        const nextFixMs = evalRes.updateLastFixTimestamp ? now : cur.lastFixMs;
        const nextDeviceMs =
          evalRes.updateLastFixTimestamp && evalRes.raw
            ? evalRes.raw.deviceTimestamp
            : cur.lastDeviceFixMs;
        const nextStatus: LiveMeterState["status"] =
          cur.points.length === 0
            ? "acquiring"
            : evalRes.updateLastFixTimestamp
              ? isOfflineRef.current
                ? "disconnected"
                : "tracking"
              : cur.status;
        const updated: LiveMeterState = {
          ...cur,
          status: nextStatus,
          accuracyM: preserveTrustedReadout ? cur.accuracyM : (evalRes.accuracy.meters ?? cur.accuracyM),
          accuracyTier: preserveTrustedReadout
            ? cur.accuracyTier
            : evalRes.accuracy.meters !== null
              ? evalRes.accuracy.tier
              : cur.accuracyTier,
          speedKmh:
            preserveTrustedReadout
              ? cur.speedKmh
              : evalRes.speedSource === "gps"
                ? evalRes.speedKmh
                : evalRes.status === "stationary_drift"
                  ? 0
                  : cur.speedKmh,
          speedSource: preserveTrustedReadout
            ? cur.speedSource
            : evalRes.speedSource === "gps"
              ? "gps"
              : cur.speedSource,
          rawLocation: preserveTrustedReadout ? cur.rawLocation : (evalRes.raw ?? cur.rawLocation),
          rawPoints: nextRawPoints,
          qualityStatus: suppressTransientWarning ? cur.qualityStatus : evalRes.status,
          qualityWarning: suppressTransientWarning ? cur.qualityWarning : evalRes.warning,
          outsideOperatingArea: preserveTrustedReadout
            ? cur.outsideOperatingArea
            : evalRes.outsideOperatingArea || cur.outsideOperatingArea,
          rejectedJumpCount: cur.rejectedJumpCount + incJump,
          driftSuppressedCount: cur.driftSuppressedCount + incDrift,
          lastFixMs: nextFixMs,
          lastDeviceFixMs: nextDeviceMs,
          permissionState: "granted",
          gpsProviderEnabled: gpsProviderEnabledRef.current,
          batteryLevelPct: batteryInfoRef.current.levelPct,
          lowBatteryMode: batteryInfoRef.current.lowBattery
        };
        liveMeterRef.current = updated;
        setLiveMeter(updated);
        return;
      }

      const pt = evalRes.pointSample!;
      const raw = evalRes.raw!;
      const display = evalRes.display!;
      let nextPoints = [...cur.points, pt];
      if (nextPoints.length > 600) {
        nextPoints = thinJourneyPointsPreservingGaps(nextPoints, 600);
      }
      const nextDist = cur.distanceMeters + evalRes.distanceDeltaMeters;
      const nextGapCount = cur.gapCount + (evalRes.isGap ? 1 : 0);
      const avgSpeedKmh =
        cur.elapsedSec >= 5 && nextDist >= 10
          ? Math.round((nextDist / cur.elapsedSec) * 3.6 * 10) / 10
          : null;

      const areaContext = resolveMarinduqueAreaContext({
        lat: raw.latitude,
        lng: raw.longitude,
        accuracyMeters: raw.accuracy,
        municipalityBoundaries: muniBoundariesRef.current,
        settlements: settlementsRef.current
      });

      const moving = evalRes.distanceDeltaMeters >= 3.5 || (evalRes.speedKmh !== null && evalRes.speedKmh >= 1.5);
      const syncIntervalMs = computeAdaptiveSyncIntervalMs({
        moving,
        batteryProfile: batteryProfileRef.current,
        lowBattery: batteryInfoRef.current.lowBattery
      });

      const lastCloudSyncMs = cur.lastCloudSyncMs;
      const syncWritesCount = cur.syncWritesCount;
      const queuedOfflineUpdates = cur.queuedOfflineUpdates;
      const shouldSync = cur.lastCloudSyncMs === 0 || now - cur.lastCloudSyncMs >= syncIntervalMs || evalRes.isGap;

      const logicalRec = buildLogicalLocationRecord({
        sessionId: cur.sessionId,
        sequenceNumber: evalRes.nextState.sequenceNumber,
        raw,
        display,
        speedKmh: evalRes.speedKmh,
        heading: evalRes.heading,
        qualityStatus: evalRes.status,
        outsideOperatingArea: evalRes.outsideOperatingArea
      });

      const nextFare = computeLiveMeterFare(nextDist, cur.baseFare, cur.baseKm, cur.perKmRate, cur.fareType);
      const nextState: LiveMeterState = {
        ...cur,
        accuracyM: evalRes.accuracy.meters,
        accuracyTier: evalRes.accuracy.tier,
        altitudeM: raw.altitude,
        provider: raw.provider,
        heading: evalRes.heading,
        speedKmh: evalRes.speedKmh,
        avgSpeedKmh,
        speedSource: evalRes.speedSource,
        distanceMeters: nextDist,
        points: nextPoints,
        rawPoints: nextRawPoints,
        rawLocation: raw,
        displayLocation: display,
        qualityStatus: evalRes.status,
        qualityWarning: evalRes.warning,
        outsideOperatingArea: evalRes.outsideOperatingArea,
        areaContext,
        sequenceNumber: evalRes.nextState.sequenceNumber,
        acceptedCount: cur.acceptedCount + 1,
        gapCount: nextGapCount,
        lastFixMs: now,
        lastDeviceFixMs: raw.deviceTimestamp,
        permissionState: "granted",
        gpsProviderEnabled: gpsProviderEnabledRef.current,
        batteryLevelPct: batteryInfoRef.current.levelPct,
        lowBatteryMode: batteryInfoRef.current.lowBattery,
        status: isOfflineRef.current ? "disconnected" : "tracking",
        error: null,
        farePhp: nextFare,
        lastCloudSyncMs,
        syncWritesCount,
        queuedOfflineUpdates
      };

      if (shouldSync && logicalRec) {
        if (isOfflineRef.current) {
          nextState.queuedOfflineUpdates = enqueueOfflineLocationRecord(logicalRec);
        } else {
          // Strict single-user privacy: never broadcast live coordinates or direction externally
          removeLiveSessionUpdate(cur.sessionId);
          nextState.lastCloudSyncMs = now;
          nextState.syncWritesCount = cur.syncWritesCount + 1;
          nextState.queuedOfflineUpdates = readOfflineSyncQueue().length;
        }
        saveCheckpointToStorage(nextState);
      }

      liveMeterRef.current = nextState;
      setLiveMeter(nextState);

      // Update presentation marker with display location (raw location preserved inside state!)
      setUserLocation({ name: "Live GPS", lat: display.lat, lng: display.lng });
      const mirroredTel: UserLiveTelemetry = {
        ...userLiveTelemetryRef.current,
        watching: true,
        hasRealFix: true,
        accuracyM: evalRes.accuracy.meters,
        accuracyTier: evalRes.accuracy.tier,
        speedKmh: evalRes.speedKmh,
        speedSource: evalRes.speedSource,
        heading: evalRes.heading,
        altitudeM: raw.altitude,
        provider: raw.provider,
        lastFixMs: now,
        lastDeviceFixMs: raw.deviceTimestamp,
        rawLocation: raw,
        displayLocation: display,
        qualityStatus: evalRes.status,
        qualityWarning: evalRes.warning,
        outsideOperatingArea: evalRes.outsideOperatingArea,
        areaContext,
        permissionState: "granted",
        gpsProviderEnabled: gpsProviderEnabledRef.current,
        stale: false,
        error: null
      };
      userLiveTelemetryRef.current = mirroredTel;
      setUserLiveTelemetry(mirroredTel);

      if (followUserRef.current && !evalRes.outsideOperatingArea) {
        window.dispatchEvent(
          new CustomEvent("moryongo:follow-gps", {
            detail: {
              lat: display.lat,
              lng: display.lng,
              minZoom: cur.acceptedCount === 0 ? 15.2 : undefined
            }
          })
        );
      }
    },
    [saveCheckpointToStorage]
  );

  // Shared validated fix processor for passive Live Walking GPS watch
  const processWalkGpsInput = useCallback(
    (payload: NativeGpsFixPayload, isInitialSnap: boolean) => {
      if (!walkWatchActiveRef.current) return;
      const prevTel = userLiveTelemetryRef.current;
      const evalRes = evaluateGpsFix(
        {
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracy: payload.accuracy,
          altitude: payload.altitude,
          altitudeAccuracy: payload.altitudeAccuracy,
          speed: payload.speed,
          heading: payload.heading,
          deviceTimestamp: payload.deviceTimestamp,
          receivedTimestamp: Date.now(),
          provider: payload.provider,
          isMock: payload.isMock
        },
        walkFilterRef.current,
        { mode: "walking" }
      );
      walkFilterRef.current = evalRes.nextState;

      if (gpsPermissionRef.current !== "granted") {
        gpsPermissionRef.current = "granted";
        setGpsPermissionState("granted");
      }

      const now = Date.now();
      if (!evalRes.accepted) {
        if (!walkWatchActiveRef.current) return;
        const preserveTrustedReadout =
          prevTel.hasRealFix && evalRes.status !== "stationary_drift";
        const hasFreshTrustedFix =
          prevTel.hasRealFix && prevTel.lastFixMs > 0 && now - prevTel.lastFixMs < 15_000;
        const suppressTransientWarning =
          hasFreshTrustedFix &&
          (evalRes.status === "low_confidence" ||
            evalRes.status === "out_of_order" ||
            evalRes.status === "stale_timestamp");
        const nextRejectedTel: UserLiveTelemetry = {
          ...prevTel,
          watching: true,
          accuracyM: preserveTrustedReadout
            ? prevTel.accuracyM
            : (evalRes.accuracy.meters ?? prevTel.accuracyM),
          accuracyTier: preserveTrustedReadout
            ? prevTel.accuracyTier
            : evalRes.accuracy.meters !== null
              ? evalRes.accuracy.tier
              : prevTel.accuracyTier,
          rawLocation: preserveTrustedReadout ? prevTel.rawLocation : (evalRes.raw ?? prevTel.rawLocation),
          qualityStatus: suppressTransientWarning ? prevTel.qualityStatus : evalRes.status,
          qualityWarning: suppressTransientWarning ? prevTel.qualityWarning : evalRes.warning,
          outsideOperatingArea: preserveTrustedReadout
            ? prevTel.outsideOperatingArea
            : evalRes.outsideOperatingArea || prevTel.outsideOperatingArea,
          rejectedJumpCount: prevTel.rejectedJumpCount + (evalRes.status === "jump_rejected" ? 1 : 0),
          driftSuppressedCount: prevTel.driftSuppressedCount + (evalRes.status === "stationary_drift" ? 1 : 0),
          lastFixMs: evalRes.updateLastFixTimestamp ? now : prevTel.lastFixMs,
          lastDeviceFixMs:
            evalRes.updateLastFixTimestamp && evalRes.raw
              ? evalRes.raw.deviceTimestamp
              : prevTel.lastDeviceFixMs,
          stale: evalRes.updateLastFixTimestamp ? false : prevTel.stale,
          speedKmh: preserveTrustedReadout
            ? prevTel.speedKmh
            : evalRes.speedSource === "gps"
              ? evalRes.speedKmh
              : evalRes.status === "stationary_drift"
                ? 0
                : prevTel.speedKmh,
          speedSource: preserveTrustedReadout
            ? prevTel.speedSource
            : evalRes.speedSource === "gps"
              ? "gps"
              : prevTel.speedSource,
          permissionState: "granted",
          gpsProviderEnabled: gpsProviderEnabledRef.current
        };
        userLiveTelemetryRef.current = nextRejectedTel;
        setUserLiveTelemetry(nextRejectedTel);
        return;
      }

      const raw = evalRes.raw!;
      const display = evalRes.display!;
      const ptSample = evalRes.pointSample!;
      const replaceInitialTrail = Boolean(
        evalRes.refinedInitialFix && prevTel.distanceMeters === 0 && prevTel.trail.length <= 2
      );
      const nextTrail = replaceInitialTrail
        ? [ptSample]
        : thinJourneyPointsPreservingGaps([...prevTel.trail, ptSample], 220);
      const nextDist = prevTel.distanceMeters + evalRes.distanceDeltaMeters;
      const areaContext = resolveMarinduqueAreaContext({
        lat: raw.latitude,
        lng: raw.longitude,
        accuracyMeters: raw.accuracy,
        municipalityBoundaries: muniBoundariesRef.current,
        settlements: settlementsRef.current
      });

      const geoPt: GeoPoint = { name: "Live Walking GPS", lat: display.lat, lng: display.lng };
      setUserLocation(geoPt);
      setOriginPoint(geoPt);
      const nextAcceptedTel: UserLiveTelemetry = {
        watching: true,
        hasRealFix: true,
        accuracyM: evalRes.accuracy.meters,
        accuracyTier: evalRes.accuracy.tier,
        speedKmh: evalRes.speedKmh,
        speedSource: evalRes.speedSource,
        heading: evalRes.heading,
        altitudeM: raw.altitude,
        provider: raw.provider,
        distanceMeters: nextDist,
        lastFixMs: now,
        lastDeviceFixMs: raw.deviceTimestamp,
        rawLocation: raw,
        displayLocation: display,
        qualityStatus: evalRes.status,
        qualityWarning: evalRes.warning,
        outsideOperatingArea: evalRes.outsideOperatingArea,
        areaContext,
        permissionState: "granted",
        gpsProviderEnabled: gpsProviderEnabledRef.current,
        stale: false,
        rejectedJumpCount: prevTel.rejectedJumpCount,
        driftSuppressedCount: prevTel.driftSuppressedCount,
        gapCount: prevTel.gapCount + (evalRes.isGap ? 1 : 0),
        trail: nextTrail,
        error: null
      };
      userLiveTelemetryRef.current = nextAcceptedTel;
      setUserLiveTelemetry(nextAcceptedTel);

      if (followUserRef.current && !evalRes.outsideOperatingArea) {
        window.dispatchEvent(
          new CustomEvent("moryongo:follow-gps", {
            detail: {
              lat: display.lat,
              lng: display.lng,
              minZoom: isInitialSnap ? 15.6 : undefined
            }
          })
        );
      }

      if (!locateNotifiedRef.current) {
        locateNotifiedRef.current = true;
        showToast(
          evalRes.outsideOperatingArea
            ? "GPS fix received outside Marinduque operating area (raw coordinate preserved)"
            : `Live GPS active (${evalRes.accuracy.formattedMeters})`
        );
      }
    },
    [showToast]
  );

  const saveSmartRideCheckpoint = useCallback((sess: SmartRideSession | null) => {
    const ownerUid = auth.currentUser?.uid ?? (isBundledAndroidWebView() ? "android_device_owner" : null);
    if (!ownerUid || !sess || sess.finalizedAtMs !== null || !isSessionActiveStatus(sess.status)) {
      writeJson(STORAGE_KEYS.smartRideCheckpoint, null);
      return;
    }
    const ckpt: SmartRideCheckpoint = {
      ownerUid,
      session: {
        ...sess,
        points: sess.points.slice(-180)
      },
      savedAtMs: Date.now()
    };
    writeJson(STORAGE_KEYS.smartRideCheckpoint, ckpt);
  }, []);

  const executeSmartRideFinalization = useCallback(
    (
      completionStatus: SmartRideTerminalStatus,
      completionReason: string,
      overrideSession?: SmartRideSession | null
    ): SmartRideHistoryRecord | null => {
      const target = overrideSession ?? smartRideSessionRef.current;
      if (!target) return null;
      const outcome = finalizeSmartRideSession({
        session: target,
        completionStatus,
        completionReason,
        rules: smartFareRulesRef.current,
        tricycleFareZones: tricycleFareZonesRef.current,
        tricycleFareRecords: tricycleFareRecordsRef.current
      });
      if (!outcome) return null;

      smartRideWatchActiveRef.current = false;
      smartRideWatchTokenRef.current += 1;
      stopSmartRideTimers();
      smartRideFilterRef.current = createInitialGpsFilterState();
      setFollowUserLocation(false);

      smartRideSessionRef.current = outcome.finalSession;
      setSmartRideSession(null);
      setPendingSmartRideCheckpoint(null);
      writeJson(STORAGE_KEYS.smartRideCheckpoint, null);

      setSmartRideHistory((prev) => {
        const next = [outcome.historyRecord, ...prev].slice(0, 150);
        writeJson(STORAGE_KEYS.smartRideHistory, next);
        return next;
      });

      if (completionStatus !== "cancelled") {
        const rideLogEntry = buildRideLogFromSmartRide(
          outcome.historyRecord,
          mergedRoutesRef.current
        );
        const rideLogsKey = scopeKeysRef.current.rideLogs;
        setRideLogs((prev) =>
          writeRideLogsToStorage(
            [rideLogEntry, ...prev.filter((l) => l.id !== rideLogEntry.id)],
            rideLogsKey
          )
        );
      }

      setSmartRideCalcAuditLogs((prev) => {
        const next = [outcome.calcAuditEntry, ...prev].slice(0, 300);
        writeJson(STORAGE_KEYS.smartRideCalcAudit, next);
        return next;
      });

      const clearedTelemetry: UserLiveTelemetry = {
        ...INITIAL_USER_TELEMETRY,
        permissionState: gpsPermissionRef.current,
        gpsProviderEnabled: gpsProviderEnabledRef.current
      };
      userLiveTelemetryRef.current = clearedTelemetry;
      setUserLiveTelemetry(clearedTelemetry);

      if (completionStatus === "completed" || completionStatus === "manually_ended") {
        setActiveModal({ type: "smart_ride_completion", record: outcome.historyRecord });
        const finalFare = outcome.historyRecord.fareCalculation;
        if (finalFare.available && finalFare.finalFarePhp !== null) {
          showToast(
            `You are now arrived at ${outcome.historyRecord.destinationName}. Your fare is ₱${finalFare.finalFarePhp.toFixed(2)}. Bilangin mo ang iyong sukli bago ka umalis, ingat!`
          );
        } else {
          showToast(
            `You are now arrived at ${outcome.historyRecord.destinationName}. Approved fare unavailable — bilangin mo ang iyong sukli bago ka umalis, ingat!`
          );
        }
      } else {
        showToast(
          completionStatus === "cancelled"
            ? "Smart Ride tracking cancelled"
            : "Interrupted Smart Ride session saved"
        );
      }

      return outcome.historyRecord;
    },
    [setFollowUserLocation, stopSmartRideTimers, showToast]
  );

  const processSmartRideGpsInput = useCallback(
    (payload: NativeGpsFixPayload) => {
      const cur = smartRideSessionRef.current;
      if (!smartRideWatchActiveRef.current || !cur || cur.finalizedAtMs !== null) return;

      if (gpsPermissionRef.current !== "granted") {
        gpsPermissionRef.current = "granted";
        setGpsPermissionState("granted");
      }

      const applied = applySmartRideGpsFix({
        session: cur,
        filterState: smartRideFilterRef.current,
        rawReading: {
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracy: payload.accuracy,
          altitude: payload.altitude,
          altitudeAccuracy: payload.altitudeAccuracy,
          speed: payload.speed,
          heading: payload.heading,
          deviceTimestamp: payload.deviceTimestamp,
          receivedTimestamp: Date.now(),
          provider: payload.provider,
          isMock: payload.isMock
        },
        rules: smartFareRulesRef.current,
        tricycleFareZones: tricycleFareZonesRef.current,
        tricycleFareRecords: tricycleFareRecordsRef.current,
        municipalityBoundaries: muniBoundariesRef.current,
        settlements: settlementsRef.current,
        gpsProviderEnabled: gpsProviderEnabledRef.current
      });

      smartRideFilterRef.current = applied.nextFilterState;
      smartRideSessionRef.current = applied.session;
      setSmartRideSession(applied.session);
      saveSmartRideCheckpoint(applied.session);

      if (applied.movementJustConfirmed) {
        showToast("Vehicle movement detected — Smart Ride Tracking Active");
      }

      if (applied.session.displayLocation) {
        const dl = applied.session.displayLocation;
        setUserLocation({ name: "Smart Ride GPS", lat: dl.lat, lng: dl.lng });
        const mirrored: UserLiveTelemetry = {
          ...userLiveTelemetryRef.current,
          watching: true,
          hasRealFix: applied.session.lastFixMs > 0,
          accuracyM: applied.session.accuracyM,
          accuracyTier: applied.session.accuracyTier,
          speedKmh: applied.session.speedKmh,
          speedSource: applied.session.speedSource,
          heading: applied.session.heading,
          altitudeM: applied.session.rawLocation?.altitude ?? null,
          provider: applied.session.rawLocation?.provider ?? null,
          distanceMeters: applied.session.distanceMeters,
          lastFixMs: applied.session.lastFixMs,
          lastDeviceFixMs: applied.session.lastDeviceFixMs,
          rawLocation: applied.session.rawLocation,
          displayLocation: dl,
          qualityStatus: applied.session.qualityStatus,
          qualityWarning: applied.session.qualityWarning,
          outsideOperatingArea: applied.session.outsideOperatingArea,
          areaContext: applied.session.areaContext,
          permissionState: "granted",
          gpsProviderEnabled: gpsProviderEnabledRef.current,
          stale: false,
          rejectedJumpCount: applied.session.rejectedJumpCount,
          driftSuppressedCount: applied.session.driftSuppressedCount,
          gapCount: applied.session.gapCount,
          trail: applied.session.points,
          error: null
        };
        userLiveTelemetryRef.current = mirrored;
        setUserLiveTelemetry(mirrored);

        if (followUserRef.current && !applied.session.outsideOperatingArea) {
          window.dispatchEvent(
            new CustomEvent("moryongo:follow-gps", {
              detail: {
                lat: dl.lat,
                lng: dl.lng,
                minZoom: applied.session.acceptedCount <= 1 ? 15.2 : undefined
              }
            })
          );
        }
      }

      if (applied.shouldAutoComplete) {
        executeSmartRideFinalization(
          "completed",
          "Automatic geofence arrival confirmed",
          applied.session
        );
      }
    },
    [executeSmartRideFinalization, saveSmartRideCheckpoint, showToast]
  );

  // Listen to native Android foreground LocationManager bridge fixes when running inside the APK
  useEffect(() => {
    const onNativeFix = (evt: Event) => {
      const detail = (evt as CustomEvent<NativeGpsFixPayload>).detail;
      if (!detail || typeof detail.latitude !== "number" || typeof detail.longitude !== "number") return;
      if (nativeWatchModeRef.current === "smart_ride" && smartRideWatchActiveRef.current) {
        lastNativeFixAtRef.current = Date.now();
        processSmartRideGpsInput(detail);
      } else if (nativeWatchModeRef.current === "meter" && meterWatchActiveRef.current) {
        lastNativeFixAtRef.current = Date.now();
        processMeterGpsInput(detail);
      } else if (nativeWatchModeRef.current === "walk" && walkWatchActiveRef.current) {
        lastNativeFixAtRef.current = Date.now();
        const isInitial = !userLiveTelemetryRef.current.hasRealFix;
        processWalkGpsInput(detail, isInitial);
      }
    };
    window.addEventListener("moryongo:native-gps", onNativeFix);
    return () => window.removeEventListener("moryongo:native-gps", onNativeFix);
  }, [processMeterGpsInput, processSmartRideGpsInput, processWalkGpsInput]);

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
      if (!requireSignedInForTracking("Live Tracking")) return;
      if (!canStartNewSmartRideSession(smartRideSessionRef.current)) {
        showToast("Please finish or cancel the active Smart Ride Tracking session first.");
        return;
      }
      const nativeBridge = getNativeGpsBridge();
      if (!navigator.geolocation && !nativeBridge?.startForegroundWatch) {
        showToast("Device GPS is not supported on this device");
        return;
      }
      stopGpsTimers();
      stopSmartRideTimers();
      meterWatchActiveRef.current = false;
      meterWatchTokenRef.current += 1;
      walkWatchActiveRef.current = false;
      walkWatchTokenRef.current += 1;
      walkFilterRef.current = createInitialGpsFilterState();
      locateNotifiedRef.current = false;
      if (locateWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locateWatchIdRef.current);
        locateWatchIdRef.current = null;
      }
      if (locateTickTimerRef.current !== null) {
        window.clearInterval(locateTickTimerRef.current);
        locateTickTimerRef.current = null;
      }
      meterWatchActiveRef.current = true;
      const myMeterToken = ++meterWatchTokenRef.current;
      const mode: TransportMode = isAllowedMode(cfg.mode) ? cfg.mode : "jeepney";
      const baseFare = Math.max(0, Number(cfg.baseFare) || 13);
      const baseKm = Math.max(0, Number(cfg.baseKm) || 4);
      const perKmRate = Math.max(0, Number(cfg.perKmRate) || 1.8);
      const fareType: "regular" | "discounted" = cfg.fareType === "discounted" ? "discounted" : "regular";
      // Enforce strict single-user privacy: never broadcast live location/direction to other users
      const shareBeacon = false;
      const allowedAudience: AllowedAudience = "private_only";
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
      const seedLastPt = initialPoints.length ? initialPoints[initialPoints.length - 1] : null;
      meterFilterRef.current = createInitialGpsFilterState(seedLastPt);
      if (restoredCheckpoint?.sequenceNumber) {
        meterFilterRef.current.sequenceNumber = restoredCheckpoint.sequenceNumber;
      }

      const initialState: LiveMeterState = {
        ...INITIAL_METER,
        sessionId,
        tripCode,
        status: "acquiring", // Always stay in acquiring until a fresh real GPS fix arrives
        mode,
        originLabel: (cfg.originLabel || "Current GPS").trim(),
        destinationLabel: (cfg.destinationLabel || activePlan?.toName || "").trim(),
        baseFare,
        baseKm,
        perKmRate,
        fareType,
        distanceMeters: initialDistM,
        farePhp: computeLiveMeterFare(initialDistM, baseFare, baseKm, perKmRate, fareType),
        elapsedSec: restoredCheckpoint?.elapsedSec || 0,
        points: initialPoints,
        sequenceNumber: restoredCheckpoint?.sequenceNumber || 0,
        acceptedCount: initialPoints.length,
        rejectedJumpCount: restoredCheckpoint?.rejectedJumpCount || 0,
        driftSuppressedCount: restoredCheckpoint?.driftSuppressedCount || 0,
        gapCount: restoredCheckpoint?.gapCount || 0,
        permissionState: gpsPermissionRef.current,
        gpsProviderEnabled: gpsProviderEnabledRef.current,
        batteryLevelPct: batteryInfoRef.current.levelPct,
        lowBatteryMode: batteryInfoRef.current.lowBattery,
        shareBeacon,
        allowedAudience,
        recordJourneyPath,
        retentionDays,
        lastFixMs: restoredCheckpoint?.lastFixMs || 0,
        startedAtMs: restoredCheckpoint?.startedAtMs || nowMs,
        queuedOfflineUpdates: readOfflineSyncQueue().length,
        error: null
      };
      liveMeterRef.current = initialState;
      setLiveMeter(initialState);
      saveCheckpointToStorage(initialState);

      // Start foreground native Android LocationManager stream when inside the APK
      const prof = batteryProfileRef.current;
      const minTimeMs = prof === "high_accuracy" ? 1000 : prof === "battery_saver" ? 4000 : 1500;
      const minDistM = prof === "battery_saver" ? 2 : 0;
      if (nativeBridge?.startForegroundWatch) {
        try {
          nativeWatchModeRef.current = "meter";
          nativeBridge.startForegroundWatch(minTimeMs, minDistM);
        } catch {
          nativeWatchModeRef.current = "none";
        }
      }

      // Always keep browser geolocation active as primary (on web/desktop) or fallback (if native GPS hasn't emitted recently)
      if (navigator.geolocation) {
        gpsWatchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            if (!meterWatchActiveRef.current || meterWatchTokenRef.current !== myMeterToken) return;
            // Avoid double-feeding duplicate fixes when native Android LocationManager emitted within 2.5s
            if (nativeWatchModeRef.current === "meter" && Date.now() - lastNativeFixAtRef.current < 2500) {
              return;
            }
            const c = pos.coords;
            processMeterGpsInput({
              latitude: c.latitude,
              longitude: c.longitude,
              accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
              altitude: typeof c.altitude === "number" ? c.altitude : null,
              altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
              speed: typeof c.speed === "number" ? c.speed : null,
              heading: typeof c.heading === "number" ? c.heading : null,
              deviceTimestamp: typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
              provider: "browser_geolocation"
            });
          },
          (err) => {
            if (!meterWatchActiveRef.current || meterWatchTokenRef.current !== myMeterToken) return;
            if (err?.code === 1) {
              gpsPermissionRef.current = "denied";
              setGpsPermissionState("denied");
            }
            // Don't clobber active native GPS stream on transient WebView timeout
            if (nativeWatchModeRef.current === "meter" && Date.now() - lastNativeFixAtRef.current < 10_000 && err?.code !== 1) {
              return;
            }
            const errMsg =
              err?.code === 1
                ? "Location permission denied. Allow location access in settings to use Live GPS Tracking."
                : err?.code === 2
                  ? "GPS position unavailable. Check that device Location/GPS is enabled outdoors."
                  : "Waiting for GPS satellite lock — step toward open sky for better accuracy.";
            setLiveMeter((prev) => {
              if (!meterWatchActiveRef.current || prev.status === "idle") return prev;
              const next: LiveMeterState = {
                ...prev,
                status: err?.code === 1 ? "error" : prev.points.length > 0 ? prev.status : "acquiring",
                permissionState: err?.code === 1 ? "denied" : prev.permissionState,
                error: errMsg
              };
              liveMeterRef.current = next;
              return next;
            });
            if (err?.code === 1) showToast(errMsg);
          },
          {
            enableHighAccuracy: prof !== "battery_saver",
            maximumAge: 0,
            timeout: 25000
          }
        );
      }

      lastMeterTickAtRef.current = Date.now();
      gpsTickTimerRef.current = window.setInterval(() => {
        if (!meterWatchActiveRef.current || meterWatchTokenRef.current !== myMeterToken) return;
        const nowT = Date.now();
        const dtSec = Math.max(1, Math.round((nowT - lastMeterTickAtRef.current) / 1000));
        lastMeterTickAtRef.current = nowT;
        const curSnap = liveMeterRef.current;
        if (
          navigator.geolocation &&
          ["tracking", "acquiring"].includes(curSnap.status) &&
          curSnap.permissionState !== "denied" &&
          nativeWatchModeRef.current !== "meter" &&
          !meterPollInFlightRef.current &&
          (curSnap.lastFixMs === 0 || nowT - curSnap.lastFixMs >= 2500)
        ) {
          meterPollInFlightRef.current = true;
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              meterPollInFlightRef.current = false;
              if (!meterWatchActiveRef.current || meterWatchTokenRef.current !== myMeterToken) return;
              const c = pos.coords;
              processMeterGpsInput({
                latitude: c.latitude,
                longitude: c.longitude,
                accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
                altitude: typeof c.altitude === "number" ? c.altitude : null,
                altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
                speed: typeof c.speed === "number" ? c.speed : null,
                heading: typeof c.heading === "number" ? c.heading : null,
                deviceTimestamp:
                  typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
                provider: "browser_geolocation"
              });
            },
            () => {
              meterPollInFlightRef.current = false;
            },
            {
              enableHighAccuracy: prof !== "battery_saver",
              maximumAge: 0,
              timeout: 4000
            }
          );
        }

        setLiveMeter((prev) => {
          if (!["tracking", "acquiring", "stale", "disconnected"].includes(prev.status)) return prev;
          let nextStatus = prev.status;
          if (isOfflineRef.current) {
            nextStatus = "disconnected";
          } else if (prev.lastFixMs > 0 && nowT - prev.lastFixMs > CANONICAL_SESSION_THRESHOLDS.staleMs) {
            nextStatus = "stale";
          }
          const nextElapsed = prev.elapsedSec + dtSec;
          const nextAvg =
            nextElapsed >= 5 && prev.distanceMeters >= 10
              ? Math.round((prev.distanceMeters / nextElapsed) * 3.6 * 10) / 10
              : prev.avgSpeedKmh;
          const next: LiveMeterState = { ...prev, elapsedSec: nextElapsed, avgSpeedKmh: nextAvg, status: nextStatus };
          liveMeterRef.current = next;
          return next;
        });
      }, 1000);

      showToast(restoredCheckpoint ? `Resumed Live GPS session ${tripCode}` : "Acquiring live GPS fix…");
    },
    [activePlan, processMeterGpsInput, requireSignedInForTracking, setFollowUserLocation, stopGpsTimers, stopSmartRideTimers, saveCheckpointToStorage, showToast]
  );

  const restoreInterruptedSession = useCallback(() => {
    if (!pendingSessionCheckpoint) return;
    startLiveMeter(pendingSessionCheckpoint, pendingSessionCheckpoint);
  }, [pendingSessionCheckpoint, startLiveMeter]);

  const discardInterruptedSession = useCallback(() => {
    if (pendingSessionCheckpoint?.sessionId) {
      removeLiveSessionUpdate(pendingSessionCheckpoint.sessionId);
    }
    setPendingSessionCheckpoint(null);
    writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
    showToast("Previous interrupted session ended");
  }, [pendingSessionCheckpoint, showToast]);

  const pauseLiveMeter = useCallback(() => {
    meterFilterRef.current.forceGapOnNext = true;
    setLiveMeter((prev) => {
      if (!["tracking", "stale", "acquiring", "disconnected"].includes(prev.status)) return prev;
      const next: LiveMeterState = { ...prev, status: "paused" };
      liveMeterRef.current = next;
      saveCheckpointToStorage(next);
      return next;
    });
    showToast("Live tracking paused");
  }, [saveCheckpointToStorage, showToast]);

  const resumeLiveMeter = useCallback(() => {
    meterFilterRef.current.forceGapOnNext = true;
    lastMeterTickAtRef.current = Date.now();
    setLiveMeter((prev) => {
      if (prev.status !== "paused") return prev;
      // Do NOT fake lastFixMs on resume — wait for the next real device GPS fix!
      const next: LiveMeterState = {
        ...prev,
        status: isOfflineRef.current ? "disconnected" : "acquiring",
        qualityWarning: "Resumed — acquiring fresh GPS fix (gap will be marked cleanly)."
      };
      liveMeterRef.current = next;
      saveCheckpointToStorage(next);
      return next;
    });
    showToast("Live tracking resumed — acquiring GPS fix");
  }, [saveCheckpointToStorage, showToast]);

  const toggleLiveSharing = useCallback(
    (_enabled: boolean) => {
      void _enabled;
      setLiveMeter((prev) => {
        if (prev.status === "idle") return prev;
        if (prev.sessionId) {
          removeLiveSessionUpdate(prev.sessionId);
        }
        clearAllLiveSyncStorage();
        const next: LiveMeterState = { ...prev, shareBeacon: false, allowedAudience: "private_only" };
        saveCheckpointToStorage(next);
        showToast("Live GPS location and direction remain private to your signed-in account.");
        return next;
      });
    },
    [saveCheckpointToStorage, showToast]
  );

  const stopLiveMeter = useCallback(
    (saveTrip = true) => {
      meterWatchActiveRef.current = false;
      meterWatchTokenRef.current += 1;
      walkWatchActiveRef.current = false;
      walkWatchTokenRef.current += 1;
      stopGpsTimers();
      if (locateWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locateWatchIdRef.current);
        locateWatchIdRef.current = null;
      }
      if (locateTickTimerRef.current !== null) {
        window.clearInterval(locateTickTimerRef.current);
        locateTickTimerRef.current = null;
      }
      stopNativeWatchIfMode("all");
      setFollowUserLocation(false);
      walkFilterRef.current = createInitialGpsFilterState();
      locateNotifiedRef.current = false;
      const m = liveMeterRef.current;
      if (m.sessionId) removeLiveSessionUpdate(m.sessionId);
      flushOfflineLocationQueue();
      meterFilterRef.current = createInitialGpsFilterState();
      const endMs = Date.now();
      if (saveTrip && (m.distanceMeters > 0 || m.points.length > 0)) {
        const stats = computeJourneyStats(m.points);
        const trustedDistM = Math.max(0, m.distanceMeters);
        const distKm = Number((trustedDistM / 1000).toFixed(3));
        const distanceReliable = stats.distanceReliable;
        const firstPt = m.points[0];
        const muni =
          m.areaContext?.municipality ||
          (firstPt ? nearestMunicipalityName(firstPt.lat, firstPt.lng) : "Boac");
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
          endedAtMs: endMs,
          avgSpeedKmh: m.avgSpeedKmh ?? stats.averageSpeedKmh,
          gapCount: Math.max(m.gapCount, stats.gapCount),
          rejectedJumpCount: m.rejectedJumpCount
        };
        setRecordedGpsTrips((prev) => {
          const next = [trip, ...prev];
          writeJson(STORAGE_KEYS.gpsTrips, next);
          return next;
        });

        const gpsRideLog = buildRideLogFromRecordedGpsTrip(trip);
        const gpsRideLogsKey = scopeKeysRef.current.rideLogs;
        setRideLogs((prev) =>
          writeRideLogsToStorage(
            [gpsRideLog, ...prev.filter((l) => l.id !== gpsRideLog.id)],
            gpsRideLogsKey
          )
        );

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
          avgSpeedKmh: m.avgSpeedKmh ?? stats.averageSpeedKmh,
          gapCount: Math.max(m.gapCount, stats.gapCount),
          rejectedJumpCount: m.rejectedJumpCount,
          rawPointCount: m.rawPoints.length,
          medianAccuracyM: stats.medianAccuracyM,
          farePhp: m.farePhp,
          pointCount: m.points.length,
          sampledPath: m.recordJourneyPath ? thinJourneyPointsPreservingGaps(m.points, 200) : [],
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
        farePhp: applyFareType(m.baseFare, m.fareType) || m.baseFare,
        permissionState: gpsPermissionRef.current,
        gpsProviderEnabled: gpsProviderEnabledRef.current
      };
      liveMeterRef.current = resetState;
      setLiveMeter(resetState);
      const clearedTelemetry: UserLiveTelemetry = {
        ...INITIAL_USER_TELEMETRY,
        permissionState: gpsPermissionRef.current,
        gpsProviderEnabled: gpsProviderEnabledRef.current
      };
      userLiveTelemetryRef.current = clearedTelemetry;
      setUserLiveTelemetry(clearedTelemetry);
      setPendingSessionCheckpoint(null);
      writeJson(STORAGE_KEYS.liveSessionCheckpoint, null);
    },
    [driverProfile, setFollowUserLocation, stopGpsTimers, stopNativeWatchIfMode, showToast]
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

  const startWalkGpsWatchInternal = useCallback(() => {
    const nativeBridge = getNativeGpsBridge();
    if (!navigator.geolocation && !nativeBridge?.startForegroundWatch) {
      showToast("Device GPS is unavailable on this device");
      return;
    }

    if (
      walkWatchActiveRef.current &&
      (locateWatchIdRef.current !== null || nativeWatchModeRef.current === "walk")
    ) {
      if (userLiveTelemetryRef.current.hasRealFix && userLiveTelemetryRef.current.displayLocation) {
        const liveLoc = userLiveTelemetryRef.current.displayLocation;
        const targetZoom = Math.max(cameraRef.current.zoom, 15.8);
        window.dispatchEvent(
          new CustomEvent("moryongo:flyto", { detail: { lat: liveLoc.lat, lng: liveLoc.lng, zoom: targetZoom } })
        );
        setCamera({ lat: liveLoc.lat, lng: liveLoc.lng, zoom: targetZoom });
      }
      return;
    }

    if (locateWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locateWatchIdRef.current);
      locateWatchIdRef.current = null;
    }
    if (locateTickTimerRef.current !== null) {
      window.clearInterval(locateTickTimerRef.current);
      locateTickTimerRef.current = null;
    }
    walkPollInFlightRef.current = false;
    walkWatchActiveRef.current = true;
    const myToken = ++walkWatchTokenRef.current;
    walkFilterRef.current = createInitialGpsFilterState();
    locateNotifiedRef.current = false;

    const startingTel: UserLiveTelemetry = {
      ...INITIAL_USER_TELEMETRY,
      watching: true,
      stale: false,
      permissionState: gpsPermissionRef.current,
      gpsProviderEnabled: gpsProviderEnabledRef.current,
      error: null
    };
    userLiveTelemetryRef.current = startingTel;
    setUserLiveTelemetry(startingTel);

    if (nativeBridge?.startForegroundWatch) {
      try {
        nativeWatchModeRef.current = "walk";
        nativeBridge.startForegroundWatch(600, 0);
      } catch {
        nativeWatchModeRef.current = "none";
      }
    }

    if (navigator.geolocation) {
      const handleBrowserWalk = (pos: GeolocationPosition, isInitialSnap: boolean) => {
        if (!walkWatchActiveRef.current || walkWatchTokenRef.current !== myToken) return;
        if (nativeWatchModeRef.current === "walk" && Date.now() - lastNativeFixAtRef.current < 2500) {
          return;
        }
        const c = pos.coords;
        processWalkGpsInput(
          {
            latitude: c.latitude,
            longitude: c.longitude,
            accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
            altitude: typeof c.altitude === "number" ? c.altitude : null,
            altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
            speed: typeof c.speed === "number" ? c.speed : null,
            heading: typeof c.heading === "number" ? c.heading : null,
            deviceTimestamp: typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
            provider: "browser_geolocation"
          },
          isInitialSnap
        );
      };

      // Strict high-accuracy initial real GPS fix (never accept stale low-accuracy cell-tower cache as origin)
      navigator.geolocation.getCurrentPosition(
        (pos) => handleBrowserWalk(pos, true),
        () => {
          // watchPosition + active 2.5s high-accuracy poll fallback below continue acquiring GNSS fix
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );

      locateWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => handleBrowserWalk(pos, !userLiveTelemetryRef.current.hasRealFix),
        (err) => {
          if (!walkWatchActiveRef.current || walkWatchTokenRef.current !== myToken) return;
          if (err?.code === 1) {
            gpsPermissionRef.current = "denied";
            setGpsPermissionState("denied");
          }
          if (nativeWatchModeRef.current === "walk" && Date.now() - lastNativeFixAtRef.current < 10_000 && err?.code !== 1) {
            return;
          }
          const msg =
            err?.code === 1
              ? "Location permission denied. Enable GPS access in settings to track your walk."
              : err?.code === 2
                ? "GPS signal unavailable. Check that Location/GPS is enabled on your device."
                : "Waiting for real GPS satellite lock… step toward open sky for accurate coordinates.";
          if (err?.code === 1) {
            walkWatchActiveRef.current = false;
            walkWatchTokenRef.current += 1;
            walkPollInFlightRef.current = false;
            setFollowUserLocation(false);
            if (locateWatchIdRef.current !== null) {
              navigator.geolocation.clearWatch(locateWatchIdRef.current);
              locateWatchIdRef.current = null;
            }
            if (locateTickTimerRef.current !== null) {
              window.clearInterval(locateTickTimerRef.current);
              locateTickTimerRef.current = null;
            }
            stopNativeWatchIfMode("walk");
            const deniedTel: UserLiveTelemetry = {
              ...INITIAL_USER_TELEMETRY,
              watching: false,
              permissionState: "denied",
              gpsProviderEnabled: gpsProviderEnabledRef.current,
              error: msg
            };
            userLiveTelemetryRef.current = deniedTel;
            setUserLiveTelemetry(deniedTel);
            showToast(msg);
            return;
          }
          const updatedErrTel: UserLiveTelemetry = {
            ...userLiveTelemetryRef.current,
            watching: true,
            error: msg
          };
          userLiveTelemetryRef.current = updatedErrTel;
          setUserLiveTelemetry(updatedErrTel);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 }
      );
    }

    locateTickTimerRef.current = window.setInterval(() => {
      if (!walkWatchActiveRef.current || walkWatchTokenRef.current !== myToken) return;
      const curTel = userLiveTelemetryRef.current;
      const nowT = Date.now();
      if (
        navigator.geolocation &&
        curTel.watching &&
        curTel.permissionState !== "denied" &&
        nativeWatchModeRef.current !== "walk" &&
        !walkPollInFlightRef.current &&
        (curTel.lastFixMs === 0 || nowT - curTel.lastFixMs >= 1500)
      ) {
        walkPollInFlightRef.current = true;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            walkPollInFlightRef.current = false;
            if (!walkWatchActiveRef.current || walkWatchTokenRef.current !== myToken) return;
            const c = pos.coords;
            processWalkGpsInput(
              {
                latitude: c.latitude,
                longitude: c.longitude,
                accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
                altitude: typeof c.altitude === "number" ? c.altitude : null,
                altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
                speed: typeof c.speed === "number" ? c.speed : null,
                heading: typeof c.heading === "number" ? c.heading : null,
                deviceTimestamp:
                  typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
                provider: "browser_geolocation"
              },
              !userLiveTelemetryRef.current.hasRealFix
            );
          },
          () => {
            walkPollInFlightRef.current = false;
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 4000 }
        );
      }

      setUserLiveTelemetry((prev) => {
        if (!walkWatchActiveRef.current || !prev.watching || !prev.hasRealFix || prev.lastFixMs <= 0) return prev;
        const isStale = Date.now() - prev.lastFixMs > CANONICAL_SESSION_THRESHOLDS.staleMs;
        if (isStale === prev.stale) return prev;
        const next = { ...prev, stale: isStale };
        userLiveTelemetryRef.current = next;
        return next;
      });
    }, 1500);
  }, [processWalkGpsInput, setFollowUserLocation, stopNativeWatchIfMode, showToast]);

  const locateUserOnMap = useCallback(
    (options?: { openSmartRide?: boolean }) => {
      const wantSmartRide = options?.openSmartRide === true;
      if (
        !requireSignedInForTracking(
          wantSmartRide ? "Live GPS & Smart Ride" : "Live GPS Tracking",
          wantSmartRide ? { type: "live_gps_smart_ride" } : { type: "live_gps_only" }
        )
      ) {
        return;
      }

      setFollowUserLocation(true);

      // If live meter is already running, re-center strictly on its last REAL GPS fix
      if (
        meterWatchActiveRef.current &&
        (gpsWatchIdRef.current !== null || nativeWatchModeRef.current === "meter")
      ) {
        const meterLoc = liveMeterRef.current.displayLocation;
        if (liveMeterRef.current.lastFixMs > 0 && meterLoc) {
          const targetZoom = Math.max(cameraRef.current.zoom, 15.6);
          window.dispatchEvent(
            new CustomEvent("moryongo:flyto", { detail: { lat: meterLoc.lat, lng: meterLoc.lng, zoom: targetZoom } })
          );
          setCamera({ lat: meterLoc.lat, lng: meterLoc.lng, zoom: targetZoom });
        } else {
          showToast("Still acquiring real GPS satellite fix…");
        }
        return;
      }

      // If Smart Ride is already active, focus the live map & Smart Ride HUD cleanly without restarting
      const activeSr = smartRideSessionRef.current;
      if (activeSr && !canStartNewSmartRideSession(activeSr)) {
        if (wantSmartRide) {
          setTab("map");
          setSubScreen(null);
        }
        const srLoc = activeSr.displayLocation;
        if (activeSr.lastFixMs > 0 && srLoc) {
          const targetZoom = Math.max(cameraRef.current.zoom, 15.6);
          window.dispatchEvent(
            new CustomEvent("moryongo:flyto", { detail: { lat: srLoc.lat, lng: srLoc.lng, zoom: targetZoom } })
          );
          setCamera({ lat: srLoc.lat, lng: srLoc.lng, zoom: targetZoom });
        } else {
          showToast("Smart Ride active — acquiring real phone GPS fix…");
        }
        return;
      }

      startWalkGpsWatchInternal();

      // Unified Live GPS + Smart Ride trigger: automatically open Smart Ride alongside Live GPS
      if (wantSmartRide && !isPickingOnMap) {
        setActiveModal((cur) => {
          if (cur?.type === "smart_ride_wizard") return cur;
          return {
            type: "smart_ride_wizard",
            initialDestination: null,
            initialRouteId: null
          };
        });
      }
    },
    [isPickingOnMap, requireSignedInForTracking, setFollowUserLocation, showToast, startWalkGpsWatchInternal]
  );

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
      setFareReports((prev) => [nextRec, ...prev]);
      void saveFareReportRecord(nextRec)
        .then(() => showToast(`Published ${formatPeso(nextRec.fareRegular)} for ${nextRec.routeName}`))
        .catch(() => {
          setFareReports((prev) => prev.filter((f) => f.id !== nextRec.id));
          showToast("Fare report was not saved. Check your connection and Firestore rules.");
        });
    },
    [showToast]
  );

  const deleteFareReport = useCallback(
    (id: string) => {
      const removed = fareReports.find((f) => f.id === id) || null;
      setFareReports((prev) => prev.filter((f) => f.id !== id));
      void deleteFareReportRecord(id)
        .then(() => showToast("Fare report removed"))
        .catch(() => {
          if (removed) {
            setFareReports((prev) => (prev.some((f) => f.id === id) ? prev : [removed, ...prev]));
          }
          showToast("Fare report was not removed. Check your connection and Firestore rules.");
        });
    },
    [fareReports, showToast]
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
      setPosts((prev) => [post, ...prev]);
      void saveCommunityPostRecord(post)
        .then(() => showToast("Community post published"))
        .catch(() => {
          setPosts((prev) => prev.filter((p) => p.id !== post.id));
          showToast("Community post was not saved. Check your connection and Firestore rules.");
        });
    },
    [showToast]
  );

  const deleteCommunityPost = useCallback(
    (id: string) => {
      const removed = posts.find((p) => p.id === id) || null;
      setPosts((prev) => prev.filter((p) => p.id !== id));
      void deleteCommunityPostRecord(id)
        .then(() => showToast("Community post removed"))
        .catch(() => {
          if (removed) {
            setPosts((prev) => (prev.some((p) => p.id === id) ? prev : [removed, ...prev]));
          }
          showToast("Community post was not removed. Check your connection and Firestore rules.");
        });
    },
    [posts, showToast]
  );

  const upvotePost = useCallback(
    (id: string) => {
      const target = posts.find((p) => p.id === id);
      if (!target) return;
      const updated: CommunityPost = { ...target, score: (target.score || 0) + 1 };
      setPosts((prev) => prev.map((p) => (p.id === id ? updated : p)));
      void saveCommunityPostRecord(updated).catch(() => {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === id && p.score === updated.score ? { ...p, score: target.score } : p
          )
        );
        showToast("Vote was not saved. Check your connection and Firestore rules.");
      });
    },
    [posts, showToast]
  );

  const addPostComment = useCallback(
    (postId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const target = posts.find((p) => p.id === postId);
      if (!target) return;
      const comment = {
        id: "c_" + Date.now(),
        authorName: "Commuter",
        text: clean,
        createdAt: new Date().toISOString()
      };
      const updated: CommunityPost = {
        ...target,
        comments: [...(target.comments || []), comment]
      };
      setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      void saveCommunityPostRecord(updated).catch(() => {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, comments: (p.comments || []).filter((c) => c.id !== comment.id) }
              : p
          )
        );
        showToast("Comment was not saved. Check your connection and Firestore rules.");
      });
    },
    [posts, showToast]
  );

  // Saved Places / Routes / Trips
  const addSavedPlace = useCallback(
    (place: Omit<SavedPlace, "id">, options?: { id?: string; silent?: boolean }) => {
      const placesStorageKey = scopeKeysRef.current.savedPlaces;
      const scopeUid = scopeKeysRef.current.scope;
      const nextId =
        options?.id && options.id.trim().length > 0
          ? options.id.trim()
          : `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setSavedPlaces((prev) => {
        // Cloud restore / explicit ID: never add the same record twice.
        if (options?.id && prev.some((p) => p.id === nextId)) {
          return prev;
        }
        // Prevent duplicate real locations (same real place saved again).
        const duplicate = findDuplicateSavedPlace(prev, { id: nextId, ...place });
        const filtered =
          place.label === "Home" || place.label === "Work"
            ? prev.filter((p) => p.label.toLowerCase() !== place.label.toLowerCase())
            : prev;
        if (duplicate) {
          // Update the existing card in place; keeps its original ID for cloud sync.
          const updated: SavedPlace = {
            ...duplicate,
            label: place.label,
            name: place.name,
            lat: place.lat,
            lng: place.lng
          };
          const next = [updated, ...filtered.filter((p) => p.id !== duplicate.id)];
          writeJson(placesStorageKey, next);
          return next;
        }
        const next = [{ ...place, id: nextId }, ...filtered];
        writeJson(placesStorageKey, next);
        return next;
      });
      if (scopeUid) removePlaceDelete(scopeUid, nextId);
      if (!options?.silent) {
        showToast(`Saved ${place.label}`);
      }
    },
    [showToast]
  );

  const deleteSavedPlace = useCallback(
    (id: string) => {
      const placesStorageKey = scopeKeysRef.current.savedPlaces;
      const scopeUid = scopeKeysRef.current.scope;
      setSavedPlaces((prev) => {
        const next = prev.filter((p) => p.id !== id);
        writeJson(placesStorageKey, next);
        return next;
      });
      // Signed-in accounts queue the cloud removal so it stays deleted on every device.
      if (scopeUid) queuePlaceDelete(scopeUid, id);
      showToast("Removed saved place");
    },
    [showToast]
  );

  const toggleSaveRoute = useCallback(
    (routeId: string) => {
      setSavedRouteIds((prev) => {
        const exists = prev.includes(routeId);
        const next = exists ? prev.filter((x) => x !== routeId) : [routeId, ...prev];
        writeJson(scopeKeysRef.current.savedRoutes, next);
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
        writeJson(scopeKeysRef.current.savedRouteAliases, next);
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
      writeJson(scopeKeysRef.current.savedTrips, next);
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
        writeJson(scopeKeysRef.current.savedTrips, next);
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
        writeJson(scopeKeysRef.current.savedTrips, next);
        return next;
      });
      showToast("Saved trip deleted");
    },
    [showToast]
  );

  const clearRecentDestinations = useCallback(() => {
    setRecentDestinations([]);
    writeJson(scopeKeysRef.current.recentDestinations, []);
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
    writeJson(scopeKeysRef.current.recentDestinations, []);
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
      setAdminPlaces((prev) => [created, ...prev]);
      appendAuditLog("CREATE_PLACE", "place", created.id, `Added curated place ${created.name}`);
      void saveAdminPlaceRecord(created)
        .then(() => showToast("Curated place saved"))
        .catch(() => {
          setAdminPlaces((prev) => prev.filter((p) => p.id !== created.id));
          showToast("Curated place was not saved. Check your connection and Firestore rules.");
        });
    },
    [appendAuditLog, showToast]
  );

  const deleteAdminPlace = useCallback(
    (placeId: string) => {
      const removed = adminPlaces.find((p) => p.id === placeId) || null;
      setAdminPlaces((prev) => prev.filter((p) => p.id !== placeId));
      void deleteAdminPlaceRecord(placeId)
        .then(() => showToast("Removed curated place"))
        .catch(() => {
          if (removed) {
            setAdminPlaces((prev) =>
              prev.some((p) => p.id === placeId) ? prev : [removed, ...prev]
            );
          }
          showToast("Curated place was not removed. Check your connection and Firestore rules.");
        });
      appendAuditLog("DELETE_PLACE", "place", placeId, `Removed curated place ${placeId}`);
    },
    [adminPlaces, appendAuditLog, showToast]
  );

  const deduplicateAdminPlaces = useCallback(() => {
    const seen = new Set<string>();
    const kept: MarinduquePlace[] = [];
    const removedIds: string[] = [];
    for (const p of adminPlaces) {
      const key = `${p.name.trim().toLowerCase()}_${p.lat.toFixed(4)}_${p.lng.toFixed(4)}`;
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(p);
      } else {
        removedIds.push(p.id);
      }
    }
    if (removedIds.length === 0) {
      showToast("No duplicate places found");
      return;
    }
    setAdminPlaces(kept);
    showToast(`Removed ${removedIds.length} duplicate curated place(s)`);
    void Promise.allSettled(removedIds.map((id) => deleteAdminPlaceRecord(id))).then((results) => {
      if (results.some((result) => result.status === "rejected")) {
        showToast("Some duplicates were not removed. Check your connection and Firestore rules.");
      }
    });
  }, [adminPlaces, showToast]);

  const verifyOsmPlace = useCallback(
    (placeId: string, status: MarinduquePlace["verificationStatus"]) => {
      const found = mergedPlaces.find((p) => p.id === placeId);
      if (!found) return;
      const promoted: MarinduquePlace = {
        ...found,
        verificationStatus: status,
        lastVerifiedDate: new Date().toLocaleDateString()
      };
      const previous = adminPlaces;
      setAdminPlaces((prev) => [promoted, ...prev.filter((p) => p.id !== placeId)]);
      appendAuditLog("VERIFY_PLACE", "place", placeId, `Marked "${found.name}" as ${status}`);
      void saveAdminPlaceRecord(promoted)
        .then(() => showToast(`Place marked ${status}`))
        .catch(() => {
          setAdminPlaces(previous);
          showToast("Place verification was not saved. Check your connection and Firestore rules.");
        });
    },
    [mergedPlaces, adminPlaces, appendAuditLog, showToast]
  );

  const submitPlaceCorrection = useCallback(
    (place: MarinduquePlace, issueType: string, notes: string) => {
      const uid = auth.currentUser?.uid;
      const corr: PlaceCorrection = {
        id: "corr_" + Date.now(),
        placeId: place.id,
        placeName: place.name,
        municipality: place.municipality,
        issueType,
        notes,
        status: "pending",
        createdAtMs: Date.now(),
        ...(uid ? { createdByUid: uid } : {})
      };
      setPlaceCorrections((prev) => [corr, ...prev]);
      void savePlaceCorrectionRecord(corr)
        .then(() => showToast("Place correction submitted for review"))
        .catch(() => {
          setPlaceCorrections((prev) => prev.filter((c) => c.id !== corr.id));
          showToast("Correction was not submitted. Sign in and check your connection.");
        });
    },
    [showToast]
  );

  const resolvePlaceCorrection = useCallback(
    (corrId: string, decision: "approved" | "rejected") => {
      const target = placeCorrections.find((c) => c.id === corrId);
      if (!target) return;
      const updated: PlaceCorrection = { ...target, status: decision };
      setPlaceCorrections((prev) => prev.map((c) => (c.id === corrId ? updated : c)));
      appendAuditLog("RESOLVE_CORRECTION", "place_correction", corrId, `Correction ${decision}`);
      void savePlaceCorrectionRecord(updated)
        .then(() => showToast(`Correction ${decision}`))
        .catch(() => {
          setPlaceCorrections((prev) =>
            prev.map((c) => (c.id === corrId && c.status === decision ? target : c))
          );
          showToast("Correction was not saved. Check your connection and Firestore rules.");
        });
    },
    [placeCorrections, appendAuditLog, showToast]
  );

  // Tricycle Fare Matrix Portal CRUD (Authorized Monitor only)
  const activeTricycleFareZones = useMemo(
    () => getActiveFareZones(tricycleFareZones),
    [tricycleFareZones]
  );

  const addTricycleFareRecord = useCallback(
    (input: TricycleFareRecordInput): TricycleFareMutationResult => {
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const res = createMatrixRecord({
        role: monitorRole,
        actor,
        input,
        zones: tricycleFareZones,
        records: tricycleFareRecords
      });
      if (!res.ok || !res.nextRecords || !res.auditEntry) {
        showToast(res.error || "Unable to add fare record");
        return res;
      }
      setTricycleFareRecords(res.nextRecords);
      writeJson(STORAGE_KEYS.tricycleFareRecords, res.nextRecords);
      setTricycleFareAuditLogs((prev) => {
        const next = [res.auditEntry!, ...prev].slice(0, 200);
        writeJson(STORAGE_KEYS.tricycleFareAudit, next);
        return next;
      });
      appendAuditLog("CREATE_FARE_MATRIX", "tricycle_fare", res.record!.id, res.auditEntry.summary);
      showToast(`Added ${res.record!.destination}`);
      return res;
    },
    [driverProfile, monitorRole, tricycleFareZones, tricycleFareRecords, appendAuditLog, showToast]
  );

  const updateTricycleFareRecord = useCallback(
    (
      recordId: string,
      patch: TricycleFareRecordPatch
    ): TricycleFareMutationResult => {
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const res = updateMatrixRecord({
        role: monitorRole,
        actor,
        recordId,
        patch,
        zones: tricycleFareZones,
        records: tricycleFareRecords
      });
      if (!res.ok || !res.nextRecords || !res.auditEntry) {
        showToast(res.error || "Unable to update fare record");
        return res;
      }
      setTricycleFareRecords(res.nextRecords);
      writeJson(STORAGE_KEYS.tricycleFareRecords, res.nextRecords);
      setTricycleFareAuditLogs((prev) => {
        const next = [res.auditEntry!, ...prev].slice(0, 200);
        writeJson(STORAGE_KEYS.tricycleFareAudit, next);
        return next;
      });
      appendAuditLog("UPDATE_FARE_MATRIX", "tricycle_fare", res.record!.id, res.auditEntry.summary);
      showToast(`Updated ${res.record!.destination}`);
      return res;
    },
    [driverProfile, monitorRole, tricycleFareZones, tricycleFareRecords, appendAuditLog, showToast]
  );

  const deleteTricycleFareRecord = useCallback(
    (recordId: string): TricycleFareMutationResult => {
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const res = deleteMatrixRecord({
        role: monitorRole,
        actor,
        recordId,
        zones: tricycleFareZones,
        records: tricycleFareRecords
      });
      if (!res.ok || !res.nextRecords || !res.auditEntry) {
        showToast(res.error || "Unable to delete fare record");
        return res;
      }
      setTricycleFareRecords(res.nextRecords);
      writeJson(STORAGE_KEYS.tricycleFareRecords, res.nextRecords);
      setSelectedFareRecordId((cur) => (cur === recordId ? null : cur));
      setTricycleFareAuditLogs((prev) => {
        const next = [res.auditEntry!, ...prev].slice(0, 200);
        writeJson(STORAGE_KEYS.tricycleFareAudit, next);
        return next;
      });
      appendAuditLog("DELETE_FARE_MATRIX", "tricycle_fare", recordId, res.auditEntry.summary);
      showToast(`Deleted ${res.record!.destination}`);
      return res;
    },
    [driverProfile, monitorRole, tricycleFareZones, tricycleFareRecords, appendAuditLog, showToast]
  );

  const updateTricycleFareZone = useCallback(
    (zoneId: string, patch: TricycleFareZonePatch): TricycleFareZoneMutationResult => {
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const res = updateMatrixZone({
        role: monitorRole,
        actor,
        zoneId,
        patch,
        zones: tricycleFareZones
      });
      if (!res.ok || !res.nextZones || !res.auditEntry || !res.zone) {
        showToast(res.error || "Unable to update fare zone settings");
        return res;
      }
      setTricycleFareZones(res.nextZones);
      writeJson(STORAGE_KEYS.tricycleFareZones, res.nextZones);
      setTricycleFareAuditLogs((prev) => {
        const next = [res.auditEntry!, ...prev].slice(0, 200);
        writeJson(STORAGE_KEYS.tricycleFareAudit, next);
        return next;
      });
      appendAuditLog("UPDATE_FARE_ZONE", "tricycle_fare_zone", zoneId, res.auditEntry.summary);
      showToast(`Updated ${res.zone.name} settings`);
      return res;
    },
    [driverProfile, monitorRole, tricycleFareZones, appendAuditLog, showToast]
  );

  // Smart Ride Watch Lifecycle, Controls & Admin Fare Management
  const beginSmartRideGpsStream = useCallback(
    (session: SmartRideSession, isResume: boolean) => {
      const nativeBridge = getNativeGpsBridge();
      if (!navigator.geolocation && !nativeBridge?.startForegroundWatch) {
        const noGpsSession: SmartRideSession = {
          ...session,
          status: "gps_unavailable",
          error: "Device GPS is not supported on this device."
        };
        smartRideSessionRef.current = noGpsSession;
        setSmartRideSession(noGpsSession);
        showToast("Device GPS is not supported on this device");
        return;
      }

      stopGpsTimers();
      stopSmartRideTimers();
      walkWatchActiveRef.current = false;
      walkWatchTokenRef.current += 1;
      if (locateWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locateWatchIdRef.current);
        locateWatchIdRef.current = null;
      }
      if (locateTickTimerRef.current !== null) {
        window.clearInterval(locateTickTimerRef.current);
        locateTickTimerRef.current = null;
      }

      smartRideWatchActiveRef.current = true;
      const myToken = ++smartRideWatchTokenRef.current;
      const lastPt = session.points.length ? session.points[session.points.length - 1] : null;
      smartRideFilterRef.current = createInitialGpsFilterState(lastPt);
      smartRideFilterRef.current.sequenceNumber = session.sequenceNumber || 0;
      if (!isResume) {
        // Continuous handoff from Walk GPS lock: keep 1st vehicle movement segment connected with zero synthetic gap
        smartRideFilterRef.current.forceGapOnNext = false;
        if (session.rawLocation) {
          smartRideFilterRef.current.lastAcceptedRaw = session.rawLocation;
        }
      } else if (session.points.length > 0) {
        smartRideFilterRef.current.forceGapOnNext = true;
      }

      smartRideSessionRef.current = session;
      setSmartRideSession(session);
      saveSmartRideCheckpoint(session);
      setFollowUserLocation(true);
      setTab("map");
      setSubScreen(null);

      const prof = batteryProfileRef.current;
      const minTimeMs = prof === "battery_saver" ? 1500 : 800;
      const minDistM = 0;
      if (nativeBridge?.startForegroundWatch) {
        try {
          nativeWatchModeRef.current = "smart_ride";
          nativeBridge.startForegroundWatch(minTimeMs, minDistM);
        } catch {
          nativeWatchModeRef.current = "none";
        }
      }

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!smartRideWatchActiveRef.current || smartRideWatchTokenRef.current !== myToken) return;
            if (nativeWatchModeRef.current === "smart_ride" && Date.now() - lastNativeFixAtRef.current < 2500) {
              return;
            }
            const c = pos.coords;
            processSmartRideGpsInput({
              latitude: c.latitude,
              longitude: c.longitude,
              accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
              altitude: typeof c.altitude === "number" ? c.altitude : null,
              altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
              speed: typeof c.speed === "number" ? c.speed : null,
              heading: typeof c.heading === "number" ? c.heading : null,
              deviceTimestamp: typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
              provider: "browser_geolocation"
            });
          },
          () => {
            // watchPosition + 2.5s high-accuracy poll continue acquiring real GPS lock
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
        );
        smartRideWatchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            if (!smartRideWatchActiveRef.current || smartRideWatchTokenRef.current !== myToken) return;
            if (nativeWatchModeRef.current === "smart_ride" && Date.now() - lastNativeFixAtRef.current < 2500) {
              return;
            }
            const c = pos.coords;
            processSmartRideGpsInput({
              latitude: c.latitude,
              longitude: c.longitude,
              accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
              altitude: typeof c.altitude === "number" ? c.altitude : null,
              altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
              speed: typeof c.speed === "number" ? c.speed : null,
              heading: typeof c.heading === "number" ? c.heading : null,
              deviceTimestamp: typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
              provider: "browser_geolocation"
            });
          },
          (err) => {
            if (!smartRideWatchActiveRef.current || smartRideWatchTokenRef.current !== myToken) return;
            if (err?.code === 1) {
              gpsPermissionRef.current = "denied";
              setGpsPermissionState("denied");
            }
            if (nativeWatchModeRef.current === "smart_ride" && Date.now() - lastNativeFixAtRef.current < 10_000 && err?.code !== 1) {
              return;
            }
            const msg =
              err?.code === 1
                ? "GPS permission denied. Allow location access in browser/device settings to continue Smart Ride Tracking."
                : err?.code === 2
                  ? "GPS signal unavailable. Check that device Location/GPS is enabled."
                  : "Waiting for GPS lock — step outdoors or check signal.";
            setSmartRideSession((prev) => {
              if (!prev || !smartRideWatchActiveRef.current) return prev;
              const nextStatus =
                err?.code === 1
                  ? "gps_unavailable"
                  : prev.points.length > 0
                    ? "gps_interrupted"
                    : prev.status;
              const next: SmartRideSession = {
                ...prev,
                status: nextStatus,
                permissionState: err?.code === 1 ? "denied" : prev.permissionState,
                error: msg
              };
              smartRideSessionRef.current = next;
              saveSmartRideCheckpoint(next);
              return next;
            });
            if (err?.code === 1) showToast(msg);
          },
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 20000
          }
        );
      }

      smartRideTickTimerRef.current = window.setInterval(() => {
        if (!smartRideWatchActiveRef.current || smartRideWatchTokenRef.current !== myToken) return;
        const curSnap = smartRideSessionRef.current;
        const nowTickMs = Date.now();
        if (
          navigator.geolocation &&
          curSnap &&
          curSnap.finalizedAtMs === null &&
          isSessionActiveStatus(curSnap.status) &&
          curSnap.permissionState !== "denied" &&
          nativeWatchModeRef.current !== "smart_ride" &&
          !smartRidePollInFlightRef.current &&
          (curSnap.lastFixMs === 0 || nowTickMs - curSnap.lastFixMs >= 2500)
        ) {
          smartRidePollInFlightRef.current = true;
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              smartRidePollInFlightRef.current = false;
              if (!smartRideWatchActiveRef.current || smartRideWatchTokenRef.current !== myToken) return;
              const c = pos.coords;
              processSmartRideGpsInput({
                latitude: c.latitude,
                longitude: c.longitude,
                accuracy: typeof c.accuracy === "number" ? c.accuracy : null,
                altitude: typeof c.altitude === "number" ? c.altitude : null,
                altitudeAccuracy: typeof c.altitudeAccuracy === "number" ? c.altitudeAccuracy : null,
                speed: typeof c.speed === "number" ? c.speed : null,
                heading: typeof c.heading === "number" ? c.heading : null,
                deviceTimestamp:
                  typeof pos.timestamp === "number" && pos.timestamp > 0 ? pos.timestamp : Date.now(),
                provider: "browser_geolocation"
              });
            },
            () => {
              smartRidePollInFlightRef.current = false;
            },
            {
              enableHighAccuracy: true,
              maximumAge: 0,
              timeout: 3500
            }
          );
        }

        setSmartRideSession((prev) => {
          if (!prev || prev.finalizedAtMs !== null || !isSessionActiveStatus(prev.status)) return prev;
          const nowT = Date.now();
          let nextStatus = prev.status;
          let nextError = prev.error;
          if (
            prev.lastFixMs > 0 &&
            nowT - prev.lastFixMs > SMART_RIDE_THRESHOLDS.gpsStaleMs &&
            prev.status !== "gps_unavailable"
          ) {
            nextStatus = "gps_interrupted";
            nextError = "Your ride tracking was interrupted. Reconnecting to GPS...";
          }
          const nextElapsed = Math.max(prev.elapsedSec + 1, Math.round((nowT - prev.startedAtMs) / 1000));
          const nextAvg =
            nextElapsed >= 5 && prev.distanceMeters >= 10
              ? Math.round((prev.distanceMeters / nextElapsed) * 3.6 * 10) / 10
              : prev.avgSpeedKmh;
          const next: SmartRideSession = {
            ...prev,
            elapsedSec: nextElapsed,
            avgSpeedKmh: nextAvg,
            status: nextStatus,
            error: nextError
          };
          smartRideSessionRef.current = next;
          return next;
        });
      }, 1000);
    },
    [processSmartRideGpsInput, saveSmartRideCheckpoint, setFollowUserLocation, stopGpsTimers, stopSmartRideTimers, showToast]
  );

  const openSmartRideWizard = useCallback(
    (
      initialDestination: SmartRideDestination | null = null,
      options?: { routeId?: string | null; vehicleType?: SmartRideVehicleType }
    ) => {
      if (
        !requireSignedInForTracking("Smart Ride", {
          type: "smart_ride_wizard",
          initialDestination,
          options
        })
      ) {
        return;
      }
      const currentSession = smartRideSessionRef.current;
      if (!canStartNewSmartRideSession(currentSession)) {
        showToast("Smart Ride Tracking is already active.");
        setTab("map");
        setSubScreen(null);
        if (currentSession?.displayLocation) {
          setFollowUserLocation(true);
          window.dispatchEvent(
            new CustomEvent("moryongo:flyto", {
              detail: {
                lat: currentSession.displayLocation.lat,
                lng: currentSession.displayLocation.lng,
                zoom: 15.6
              }
            })
          );
        }
        return;
      }
      if (liveMeterRef.current.status !== "idle") {
        showToast("End the current Live Fare Meter session before starting Smart Ride Tracking.");
        return;
      }
      // Automatically start real phone Live GPS watch alongside Smart Ride so starting point locks cleanly
      setFollowUserLocation(true);
      startWalkGpsWatchInternal();
      setActiveModal({
        type: "smart_ride_wizard",
        initialDestination,
        initialRouteId: options?.routeId ?? null,
        initialVehicleType: options?.vehicleType
      });
    },
    [requireSignedInForTracking, setFollowUserLocation, showToast, startWalkGpsWatchInternal]
  );

  // Resume pending Live GPS + Smart Ride trigger (or close auth modal cleanly) right after Sign-In completes
  const wasSignedInForModalRef = useRef<boolean>(Boolean(auth.currentUser));
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      const wasSignedIn = wasSignedInForModalRef.current;
      wasSignedInForModalRef.current = Boolean(fbUser);
      if (!fbUser) return;
      const pending = pendingPostAuthActionRef.current;
      if (pending) {
        pendingPostAuthActionRef.current = null;
        setActiveModal((cur) => (cur?.type === "auth" ? null : cur));
        window.setTimeout(() => {
          if (!auth.currentUser) return;
          if (pending.type === "live_gps_only") {
            locateUserOnMap({ openSmartRide: false });
          } else if (pending.type === "live_gps_smart_ride") {
            locateUserOnMap({ openSmartRide: true });
          } else if (pending.type === "smart_ride_wizard") {
            openSmartRideWizard(pending.initialDestination, pending.options);
          }
        }, 60);
        return;
      }
      if (!wasSignedIn) {
        setActiveModal((cur) => (cur?.type === "auth" ? null : cur));
      }
    });
    return () => unsub();
  }, [locateUserOnMap, openSmartRideWizard]);

  const startSmartRideSession = useCallback(
    (cfg: {
      destination: SmartRideDestination;
      vehicleType: SmartRideVehicleType;
      passengerType: SmartRidePassengerType;
      tricycleTripType?: SmartRideTricycleTripType;
      passengerCount?: number;
      selectedRouteId?: string | null;
      selectedRouteName?: string | null;
      selectedStageId?: string | null;
      originLabel?: string;
      originLat?: number | null;
      originLng?: number | null;
      estimatedRouteDistanceKm?: number | null;
    }): { ok: boolean; error?: string } => {
      if (!requireSignedInForTracking("Smart Ride")) {
        return { ok: false, error: "Please sign in with Google to use Smart Ride." };
      }
      if (!canStartNewSmartRideSession(smartRideSessionRef.current)) {
        const msg = "Another Smart Ride Tracking session is already running.";
        showToast(msg);
        return { ok: false, error: msg };
      }
      if (liveMeterRef.current.status !== "idle") {
        const msg = "Please end the active Live Fare Meter session first.";
        showToast(msg);
        return { ok: false, error: msg };
      }

      const origLat =
        typeof cfg.originLat === "number"
          ? cfg.originLat
          : userLiveTelemetryRef.current.hasRealFix
            ? userLiveTelemetryRef.current.rawLocation?.latitude ??
              userLiveTelemetryRef.current.displayLocation?.lat ??
              null
            : null;
      const origLng =
        typeof cfg.originLng === "number"
          ? cfg.originLng
          : userLiveTelemetryRef.current.hasRealFix
            ? userLiveTelemetryRef.current.rawLocation?.longitude ??
              userLiveTelemetryRef.current.displayLocation?.lng ??
              null
            : null;

      let initialSession = createSmartRideSession({
        vehicleType: cfg.vehicleType,
        passengerType: cfg.passengerType,
        tricycleTripType: cfg.tricycleTripType,
        passengerCount: cfg.passengerCount,
        selectedRouteId: cfg.selectedRouteId,
        selectedRouteName: cfg.selectedRouteName,
        selectedStageId: cfg.selectedStageId,
        originLabel:
          origLat !== null && origLng !== null
            ? cfg.originLabel ||
              userLiveTelemetryRef.current.areaContext?.label ||
              `${origLat.toFixed(4)}, ${origLng.toFixed(4)}`
            : "Awaiting Real Phone GPS",
        originLat: origLat,
        originLng: origLng,
        destination: cfg.destination,
        estimatedRouteDistanceKm: cfg.estimatedRouteDistanceKm,
        rules: smartFareRulesRef.current,
        tricycleFareZones: tricycleFareZonesRef.current,
        tricycleFareRecords: tricycleFareRecordsRef.current
      });

      const liveTel = userLiveTelemetryRef.current;
      const seedNowMs = Date.now();
      if (
        liveTel.hasRealFix &&
        liveTel.rawLocation &&
        !liveTel.rawLocation.isMock &&
        seedNowMs - liveTel.lastFixMs <= 25_000 &&
        seedNowMs - liveTel.rawLocation.deviceTimestamp <= 25_000
      ) {
        const seeded = applySmartRideGpsFix({
          session: initialSession,
          filterState: createInitialGpsFilterState(),
          rawReading: {
            ...liveTel.rawLocation,
            receivedTimestamp: seedNowMs
          },
          rules: smartFareRulesRef.current,
          tricycleFareZones: tricycleFareZonesRef.current,
          tricycleFareRecords: tricycleFareRecordsRef.current,
          municipalityBoundaries: muniBoundariesRef.current,
          settlements: settlementsRef.current,
          nowMs: seedNowMs,
          gpsProviderEnabled: gpsProviderEnabledRef.current
        });
        initialSession = seeded.session;
      }

      setPendingSmartRideCheckpoint(null);
      setActiveModal(null);
      beginSmartRideGpsStream(initialSession, false);
      showToast(`Waiting for ${cfg.vehicleType === "jeepney" ? "Jeepney" : "Tricycle"} movement…`);
      return { ok: true };
    },
    [beginSmartRideGpsStream, requireSignedInForTracking, showToast]
  );

  const resumeInterruptedSmartRide = useCallback(() => {
    if (!requireSignedInForTracking("Smart Ride")) return;
    if (!pendingSmartRideCheckpoint?.session) return;
    const currentUid = auth.currentUser?.uid ?? (isBundledAndroidWebView() ? "android_device_owner" : null);
    if (!currentUid || pendingSmartRideCheckpoint.ownerUid !== currentUid) {
      setPendingSmartRideCheckpoint(null);
      showToast("Interrupted ride belongs to a different account.");
      return;
    }
    if (!canStartNewSmartRideSession(smartRideSessionRef.current)) {
      showToast("A Smart Ride session is already active.");
      return;
    }
    const resumedSession: SmartRideSession = {
      ...pendingSmartRideCheckpoint.session,
      status: pendingSmartRideCheckpoint.session.movementConfirmed
        ? "gps_interrupted"
        : "waiting_for_movement",
      error: "Reconnecting to GPS…"
    };
    setPendingSmartRideCheckpoint(null);
    beginSmartRideGpsStream(resumedSession, true);
    showToast(`Reconnecting Smart Ride ${resumedSession.tripCode}…`);
  }, [pendingSmartRideCheckpoint, beginSmartRideGpsStream, requireSignedInForTracking, showToast]);

  const discardInterruptedSmartRide = useCallback(() => {
    if (!pendingSmartRideCheckpoint?.session) {
      setPendingSmartRideCheckpoint(null);
      writeJson(STORAGE_KEYS.smartRideCheckpoint, null);
      return;
    }
    executeSmartRideFinalization(
      "interrupted",
      "Interrupted session closed by passenger",
      pendingSmartRideCheckpoint.session
    );
  }, [pendingSmartRideCheckpoint, executeSmartRideFinalization]);

  const confirmSmartRideArrivalManually = useCallback(() => {
    executeSmartRideFinalization(
      "completed",
      "Passenger confirmed arrival at destination"
    );
  }, [executeSmartRideFinalization]);

  const dismissSmartRideArrivalPrompt = useCallback(() => {
    setSmartRideSession((prev) => {
      if (!prev || prev.finalizedAtMs !== null) return prev;
      const nowMs = Date.now();
      const next: SmartRideSession = {
        ...prev,
        status: prev.movementConfirmed ? "tracking_active" : "waiting_for_movement",
        arrival: {
          ...prev.arrival,
          needsManualConfirmation: false,
          manualPromptDismissedAtMs: nowMs
        }
      };
      smartRideSessionRef.current = next;
      saveSmartRideCheckpoint(next);
      return next;
    });
    showToast("Continuing Smart Ride Tracking");
  }, [saveSmartRideCheckpoint, showToast]);

  const endSmartRideManually = useCallback(() => {
    executeSmartRideFinalization(
      "manually_ended",
      "Passenger ended ride manually"
    );
  }, [executeSmartRideFinalization]);

  const cancelSmartRide = useCallback(() => {
    executeSmartRideFinalization(
      "cancelled",
      "Passenger cancelled Smart Ride Tracking"
    );
  }, [executeSmartRideFinalization]);

  const deleteSmartRideHistory = useCallback(
    (id: string) => {
      setSmartRideHistory((prev) => {
        const next = prev.filter((r) => r.id !== id);
        writeJson(STORAGE_KEYS.smartRideHistory, next);
        return next;
      });
      showToast("Smart Ride history record removed");
    },
    [showToast]
  );

  const addRideLog = useCallback(
    (input: RideLogInput, options?: { silent?: boolean }): RideLogEntry => {
      const rideLogsKey = scopeKeysRef.current.rideLogs;
      const scopeUid = scopeKeysRef.current.scope;
      const entry = buildRideLogFromInput(input);
      setRideLogs((prev) => {
        if (prev.some((item) => item.id === entry.id)) return prev;
        return writeRideLogsToStorage([entry, ...prev], rideLogsKey);
      });
      // Re-adding the same ID cancels a queued cloud deletion.
      if (scopeUid) removeRideLogDelete(scopeUid, entry.id);
      if (!options?.silent) {
        showToast("Saved to Ride Logs");
      }
      return entry;
    },
    [showToast]
  );

  const logPlannedTrip = useCallback(
    (
      plan: TripPlan,
      opts: { notes?: string; farePaidPhp?: number | null } = {}
    ): RideLogEntry => {
      const rideLogsKey = scopeKeysRef.current.rideLogs;
      const entry = buildRideLogFromTripPlan(plan, mergedRoutesRef.current, opts);
      setRideLogs((prev) => writeRideLogsToStorage([entry, ...prev], rideLogsKey));
      showToast("Trip logged to Ride Logs");
      return entry;
    },
    [showToast]
  );

  const updateRideLogNotes = useCallback(
    (id: string, notes: string, fareOverridePhp?: number | null) => {
      const rideLogsKey = scopeKeysRef.current.rideLogs;
      setRideLogs((prev) => {
        const updated = prev.map((item) => {
          if (item.id !== id) return item;
          const hasFare =
            typeof fareOverridePhp === "number" &&
            Number.isFinite(fareOverridePhp) &&
            fareOverridePhp >= 0;
          return {
            ...item,
            notes: notes.trim() || undefined,
            ...(fareOverridePhp !== undefined
              ? {
                  farePhp: hasFare ? Math.round(fareOverridePhp * 100) / 100 : item.farePhp,
                  fareStatus: hasFare ? ("user_paid" as const) : item.fareStatus
                }
              : {})
          };
        });
        return writeRideLogsToStorage(updated, rideLogsKey);
      });
      // Signed-in accounts queue the note / fare update so it reaches other devices.
      if (scopeKeysRef.current.scope) queueRideLogUpdate(scopeKeysRef.current.scope, id);
      showToast("Ride log updated");
    },
    [showToast]
  );

  const deleteRideLog = useCallback(
    (id: string) => {
      const rideLogsKey = scopeKeysRef.current.rideLogs;
      const scopeUid = scopeKeysRef.current.scope;
      setRideLogs((prev) => {
        const next = prev.filter((r) => r.id !== id);
        return writeRideLogsToStorage(next, rideLogsKey);
      });
      if (scopeUid) queueRideLogDelete(scopeUid, id);
      setReplayedTripId((cur) => (cur === id ? null : cur));
      showToast("Ride log deleted");
    },
    [showToast]
  );

  const clearRideLogs = useCallback(() => {
    const scopeUid = scopeKeysRef.current.scope;
    setRideLogs(writeRideLogsToStorage([], scopeKeysRef.current.rideLogs));
    // Only logs at or before this moment are removed from the cloud; later logs from
    // other devices are kept. Guest mode stays local.
    if (scopeUid) markAllRideLogsCleared(scopeUid, Date.now());
    showToast("All ride logs cleared");
  }, [showToast]);

  const appendSmartRideConfigAudit = useCallback(
    (entry: Omit<SmartRideConfigAuditEntry, "id" | "manilaTimestamp" | "createdAtMs">) => {
      const nowMs = Date.now();
      const full: SmartRideConfigAuditEntry = {
        ...entry,
        id: `srcfg_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        manilaTimestamp: formatManilaTimestamp(nowMs),
        createdAtMs: nowMs
      };
      setSmartRideConfigAuditLogs((prev) => {
        const next = [full, ...prev].slice(0, 250);
        writeJson(STORAGE_KEYS.smartRideFareConfigAudit, next);
        return next;
      });
    },
    []
  );

  const createSmartFareRule = useCallback(
    (
      input: Omit<SmartFareRule, "id" | "version" | "createdAtMs" | "updatedAtMs">
    ): { ok: boolean; error?: string } => {
      if (monitorRole !== "authorized_monitor") {
        const err = "Authorized Monitor role required to manage Smart Ride fare rules.";
        showToast(err);
        return { ok: false, error: err };
      }
      const val = validateSmartFareRuleInput(input, input.status);
      if (!val.valid) {
        showToast(val.error || "Invalid fare rule");
        return { ok: false, error: val.error };
      }
      const nowMs = Date.now();
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const safeStatus = input.status === "approved" ? "approved" : input.status;
      const rule: SmartFareRule = {
        ...input,
        id: `sfrule_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        version: 1,
        status: safeStatus,
        isActive: safeStatus === "approved" ? Boolean(input.isActive) : false,
        approvedBy: safeStatus === "approved" ? actor : null,
        approvedAtMs: safeStatus === "approved" ? nowMs : null,
        createdBy: actor,
        createdAtMs: nowMs,
        updatedAtMs: nowMs
      };
      setSmartFareRules((prev) => {
        const next = [rule, ...prev];
        writeJson(STORAGE_KEYS.smartRideFareRules, next);
        return next;
      });
      appendSmartRideConfigAudit({
        action: safeStatus === "approved" ? "APPROVE" : "CREATE",
        ruleId: rule.id,
        ruleTitle: rule.title,
        vehicleType: rule.vehicleType,
        version: rule.version,
        summary: `${safeStatus === "approved" ? "Created & approved" : "Created draft"} ${rule.vehicleType} fare rule "${rule.title}" (${rule.municipality})`,
        actor
      });
      appendAuditLog("CREATE_SMART_FARE_RULE", "smart_fare_rule", rule.id, rule.title);
      showToast(`Saved fare rule "${rule.title}"`);
      return { ok: true };
    },
    [monitorRole, driverProfile, appendSmartRideConfigAudit, appendAuditLog, showToast]
  );

  const updateSmartFareRule = useCallback(
    (ruleId: string, patch: Partial<SmartFareRule>): { ok: boolean; error?: string } => {
      if (monitorRole !== "authorized_monitor") {
        const err = "Authorized Monitor role required to update Smart Ride fare rules.";
        showToast(err);
        return { ok: false, error: err };
      }
      const cur = smartFareRulesRef.current.find((r) => r.id === ruleId);
      if (!cur) return { ok: false, error: "Fare rule not found." };
      const merged: SmartFareRule = {
        ...cur,
        ...patch,
        id: cur.id,
        version: cur.version + 1,
        updatedAtMs: Date.now()
      };
      const val = validateSmartFareRuleInput(merged, merged.status);
      if (!val.valid) {
        showToast(val.error || "Invalid fare rule");
        return { ok: false, error: val.error };
      }
      if (merged.status !== "approved") {
        merged.isActive = false;
      }
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      setSmartFareRules((prev) => {
        const next = prev.map((r) => (r.id === ruleId ? merged : r));
        writeJson(STORAGE_KEYS.smartRideFareRules, next);
        return next;
      });
      appendSmartRideConfigAudit({
        action: "UPDATE",
        ruleId: merged.id,
        ruleTitle: merged.title,
        vehicleType: merged.vehicleType,
        version: merged.version,
        summary: `Updated "${merged.title}" to v${merged.version} (${merged.status})`,
        actor
      });
      appendAuditLog("UPDATE_SMART_FARE_RULE", "smart_fare_rule", merged.id, `${merged.title} v${merged.version}`);
      showToast(`Updated "${merged.title}" (v${merged.version})`);
      return { ok: true };
    },
    [monitorRole, driverProfile, appendSmartRideConfigAudit, appendAuditLog, showToast]
  );

  const approveSmartFareRule = useCallback(
    (ruleId: string): { ok: boolean; error?: string } => {
      if (monitorRole !== "authorized_monitor") {
        const err = "Authorized Monitor role required to approve fare rules.";
        showToast(err);
        return { ok: false, error: err };
      }
      const cur = smartFareRulesRef.current.find((r) => r.id === ruleId);
      if (!cur) return { ok: false, error: "Fare rule not found." };
      const val = validateSmartFareRuleInput(cur, "approved");
      if (!val.valid) {
        showToast(val.error || "Cannot approve rule");
        return { ok: false, error: val.error };
      }
      const nowMs = Date.now();
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const approved: SmartFareRule = {
        ...cur,
        status: "approved",
        isActive: true,
        approvedBy: actor,
        approvedAtMs: nowMs,
        updatedAtMs: nowMs
      };
      setSmartFareRules((prev) => {
        const next = prev.map((r) => (r.id === ruleId ? approved : r));
        writeJson(STORAGE_KEYS.smartRideFareRules, next);
        return next;
      });
      appendSmartRideConfigAudit({
        action: "APPROVE",
        ruleId: approved.id,
        ruleTitle: approved.title,
        vehicleType: approved.vehicleType,
        version: approved.version,
        summary: `Approved & activated "${approved.title}" v${approved.version} (Ref: ${approved.sourceReference})`,
        actor
      });
      appendAuditLog("APPROVE_SMART_FARE_RULE", "smart_fare_rule", approved.id, approved.title);
      showToast(`Approved & activated "${approved.title}"`);
      return { ok: true };
    },
    [monitorRole, driverProfile, appendSmartRideConfigAudit, appendAuditLog, showToast]
  );

  const toggleSmartFareRuleActive = useCallback(
    (ruleId: string, active: boolean): { ok: boolean; error?: string } => {
      if (monitorRole !== "authorized_monitor") {
        const err = "Authorized Monitor role required to change rule status.";
        showToast(err);
        return { ok: false, error: err };
      }
      const cur = smartFareRulesRef.current.find((r) => r.id === ruleId);
      if (!cur) return { ok: false, error: "Fare rule not found." };
      if (active && cur.status !== "approved") {
        const err = "Only approved fare rules may be activated.";
        showToast(err);
        return { ok: false, error: err };
      }
      const nowMs = Date.now();
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      const updated: SmartFareRule = {
        ...cur,
        isActive: active,
        status: active ? "approved" : cur.status,
        updatedAtMs: nowMs
      };
      setSmartFareRules((prev) => {
        const next = prev.map((r) => (r.id === ruleId ? updated : r));
        writeJson(STORAGE_KEYS.smartRideFareRules, next);
        return next;
      });
      appendSmartRideConfigAudit({
        action: active ? "ACTIVATE" : "DEACTIVATE",
        ruleId: updated.id,
        ruleTitle: updated.title,
        vehicleType: updated.vehicleType,
        version: updated.version,
        summary: `${active ? "Activated" : "Deactivated"} "${updated.title}" v${updated.version}`,
        actor
      });
      showToast(`${active ? "Activated" : "Deactivated"} "${updated.title}"`);
      return { ok: true };
    },
    [monitorRole, driverProfile, appendSmartRideConfigAudit, showToast]
  );

  const deleteSmartFareRule = useCallback(
    (ruleId: string): { ok: boolean; error?: string } => {
      if (monitorRole !== "authorized_monitor") {
        const err = "Authorized Monitor role required to delete fare rules.";
        showToast(err);
        return { ok: false, error: err };
      }
      const cur = smartFareRulesRef.current.find((r) => r.id === ruleId);
      if (!cur) return { ok: false, error: "Fare rule not found." };
      const actor = driverProfile ? driverProfile.driverName : "Authorized Monitor";
      setSmartFareRules((prev) => {
        const next = prev.filter((r) => r.id !== ruleId);
        writeJson(STORAGE_KEYS.smartRideFareRules, next);
        return next;
      });
      appendSmartRideConfigAudit({
        action: "DELETE",
        ruleId: cur.id,
        ruleTitle: cur.title,
        vehicleType: cur.vehicleType,
        version: cur.version,
        summary: `Deleted fare rule "${cur.title}" v${cur.version}`,
        actor
      });
      showToast(`Deleted "${cur.title}"`);
      return { ok: true };
    },
    [monitorRole, driverProfile, appendSmartRideConfigAudit, showToast]
  );

  // Reports & SANI
  const addRideReport = useCallback(
    (rep: Omit<RideReport, "id" | "createdAtMs">) => {
      const created: RideReport = { ...rep, id: "rr_" + Date.now(), createdAtMs: Date.now() };
      setRideReports((prev) => [created, ...prev]);
      void saveRideReportRecord(created)
        .then(() => showToast("Ride report saved"))
        .catch(() => {
          setRideReports((prev) => prev.filter((r) => r.id !== created.id));
          showToast("Ride report was not saved. Check your connection and Firestore rules.");
        });
    },
    [showToast]
  );

  const deleteRideReport = useCallback(
    (id: string) => {
      const removed = rideReports.find((r) => r.id === id) || null;
      setRideReports((prev) => prev.filter((r) => r.id !== id));
      void deleteRideReportRecord(id)
        .then(() => showToast("Ride report removed"))
        .catch(() => {
          if (removed) {
            setRideReports((prev) => (prev.some((r) => r.id === id) ? prev : [removed, ...prev]));
          }
          showToast("Ride report was not removed. Check your connection and Firestore rules.");
        });
    },
    [rideReports, showToast]
  );

  const addRouteIssue = useCallback(
    (issue: Omit<RouteIssue, "id" | "createdAtMs">) => {
      const created: RouteIssue = { ...issue, id: "ri_" + Date.now(), createdAtMs: Date.now() };
      setRouteIssues((prev) => [created, ...prev]);
      void saveRouteIssueRecord(created)
        .then(() => showToast("Route issue report submitted"))
        .catch(() => {
          setRouteIssues((prev) => prev.filter((r) => r.id !== created.id));
          showToast("Route issue was not saved. Check your connection and Firestore rules.");
        });
    },
    [showToast]
  );

  const deleteRouteIssue = useCallback(
    (id: string) => {
      const removed = routeIssues.find((r) => r.id === id) || null;
      setRouteIssues((prev) => prev.filter((r) => r.id !== id));
      void deleteRouteIssueRecord(id)
        .then(() => showToast("Route issue removed"))
        .catch(() => {
          if (removed) {
            setRouteIssues((prev) => (prev.some((r) => r.id === id) ? prev : [removed, ...prev]));
          }
          showToast("Route issue was not removed. Check your connection and Firestore rules.");
        });
    },
    [routeIssues, showToast]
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

  const focusGeoPointOnMap = useCallback(
    (lat: number, lng: number, zoom = 15.2) => {
      setFollowUserLocation(false);
      setTab("map");
      setSubScreen(null);
      setCamera({ lat, lng, zoom });
      if (window.location.pathname !== "/") window.history.pushState({}, "", "/");
    },
    [setFollowUserLocation]
  );

  const value: MoryonContextValue = {
    accountScopeUid,
    applyAccountScope,
    tab,
    subScreen,
    infoTopic,
    navigateTab,
    openSubScreen,
    openTricycleZonePortal,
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
    gpsPermissionState,
    isNativeAndroidGps,
    gpsProviderEnabled,
    openDeviceLocationSettings,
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
    deleteCommunityPost,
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
    tricycleFareZones,
    activeTricycleFareZones,
    tricycleFareRecords,
    tricycleFareAuditLogs,
    selectedFareZoneId,
    setSelectedFareZoneId,
    selectedFareRecordId,
    setSelectedFareRecordId,
    addTricycleFareRecord,
    updateTricycleFareRecord,
    deleteTricycleFareRecord,
    updateTricycleFareZone,
    smartRideSession,
    pendingSmartRideCheckpoint,
    smartRideHistory,
    smartFareRules,
    smartRideConfigAuditLogs,
    smartRideCalcAuditLogs,
    openSmartRideWizard,
    startSmartRideSession,
    resumeInterruptedSmartRide,
    discardInterruptedSmartRide,
    confirmSmartRideArrivalManually,
    dismissSmartRideArrivalPrompt,
    endSmartRideManually,
    cancelSmartRide,
    deleteSmartRideHistory,
    createSmartFareRule,
    updateSmartFareRule,
    approveSmartFareRule,
    toggleSmartFareRuleActive,
    deleteSmartFareRule,
    rideLogs,
    addRideLog,
    logPlannedTrip,
    updateRideLogNotes,
    deleteRideLog,
    clearRideLogs,
    rideReports,
    addRideReport,
    deleteRideReport,
    routeIssues,
    addRouteIssue,
    deleteRouteIssue,
    saniMessages,
    sendSaniMessage,
    shareTextOrCopy,
    focusGeoPointOnMap
  };

  return <MoryonContext.Provider value={value}>{children}</MoryonContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useMoryon(): MoryonContextValue {
  const ctx = useContext(MoryonContext);
  if (!ctx) throw new Error("useMoryon must be used inside MoryonProvider");
  return ctx;
}
