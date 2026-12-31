import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EnvAnimationEngine, type LiveMapCameraSnapshot } from "../components/map/EnvAnimationEngine";
import { MarinduqueMapCanvas } from "../components/map/MarinduqueMapCanvas";
import { MapErrorBoundary } from "../components/map/MapErrorBoundary";
import { RouteNightLightingBadge } from "../components/night/RouteNightLightingBadge";
import { SmartRideLiveHud } from "../components/smart-ride/SmartRideLiveHud";
import { RouteWeatherCard } from "../components/weather/RouteWeatherCard";
import { SolarVisionPanel } from "../components/weather/SolarVisionPanel";
import { HeatVisionPanel } from "../components/weather/HeatVisionPanel";
import {
  MAP_LAYER_DEFS,
  MUNI_CENTERS,
  getMapBaseStyleDef,
  getPlaceCategoryDef,
  modeLabel,
  placeStatusLabel
} from "../constants/marinduque";
import { useAuth } from "../context/AuthContext";
import { useMoryon } from "../context/MoryonContext";
import { useNightVision } from "../context/NightVisionContext";
import { useWeather, type EnvAnimationIntensity } from "../context/WeatherContext";
import { buildBilingualNavStep, formatShareableTripSteps, latestDriverFare } from "../engines/tripPlanner";
import {
  ENV_ANIMATION_CATALOG,
  type RainTransitionMemory,
  buildEnvironmentalPreviewState,
  evaluateCoordinatedEnvironment,
  getEnvAnimationCatalogItem,
  updateRainTransitionMemory
} from "../services/environmentalAnimationEngine";
import { searchMarinduqueOnline } from "../services/osmService";
import { validateAndBuildDestination } from "../services/smartRideEngine";
import { describeMorningStage } from "../services/sunriseAtmosphereEngine";
import {
  OFFICIAL_MAX_CAPACITY_LABEL,
  computeZoneMapViewport,
  findMatchingFareRecordForPoint,
  formatMatrixPeso,
  formatPublicRecordCoordLabel,
  getDirectionalRouteInfo,
  hasRecordCoordinates,
  searchActiveFareRecords
} from "../services/tricycleFareMatrixService";
import { formatManilaTime } from "../services/weatherValidation";
import type { MarinduquePlace, SearchHit } from "../types/moryon";
import {
  applyFareType,
  formatCoordPair,
  formatDurationClock,
  formatPeso,
  getGreeting,
  haversineKm,
  isWithinMarinduqueBounds,
  nearestMunicipalityName,
  normalizeSearchToken,
  parseCoordinateQuery,
  searchAllMarinduque
} from "../utils/geoMath";
import {
  calculateLocationAccuracy,
  formatCompassDirection,
  formatGpsStatusHeadline,
  resolveMarinduqueAreaContext
} from "../utils/gpsEngine";
import { KalmanLocationFilter, type KalmanSmoothedFix } from "../utils/kalmanLocationFilter";

type SearchFilterTab = "all" | "fare" | "barangay" | "place" | "stop" | "online";

interface RecentSearchEntry {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  lat: number;
  lng: number;
  kind: SearchHit["kind"];
  municipality?: string;
  barangay?: string;
  sourceLabel?: string;
  fareRecordId?: string;
  fareZoneId?: string;
}

const RECENT_SEARCH_KEY = "moryongo.recentSearches.v1";

function loadRecentSearches(): RecentSearchEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentSearchEntry =>
          x &&
          typeof x.id === "string" &&
          typeof x.title === "string" &&
          typeof x.lat === "number" &&
          typeof x.lng === "number" &&
          isFinite(x.lat) &&
          isFinite(x.lng)
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

function saveRecentSearches(items: RecentSearchEntry[]): void {
  try {
    window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(items.slice(0, 6)));
  } catch {
    // ignore storage quota errors
  }
}

export const MapScreen: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    weather,
    camera,
    setCamera,
    stops,
    mergedRoutes,
    municipalities,
    municipalityBoundaries,
    settlements,
    cellStreets,
    mergedPlaces,
    buildings,
    filteredBuildings,
    envFeatures,
    fareReports,
    savedPlaces,
    driverProfile,
    mapLayers,
    setMapLayerEnabled,
    satelliteLabelsEnabled,
    tileHealth,
    isOffline,
    retryNetworkTiles,
    mapSearch,
    setMapSearch,
    selectedStop,
    setSelectedStop,
    selectedPlace,
    setSelectedPlace,
    selectedFareRecordId,
    setSelectedFareRecordId,
    activeTricycleFareZones,
    tricycleFareRecords,
    selectedBuilding,
    setSelectedBuilding,
    highlightedRouteId,
    setHighlightedRouteId,
    isMapFullscreen,
    setIsMapFullscreen,
    is3DMode,
    toggle3DMode,
    isLoadingBuildings,
    buildingError,
    buildingFilter,
    setBuildingFilter,
    scheduleFetchBuildings,
    isLoadingPlaces,
    loadOsmPlaces,
    isPickingOnMap,
    pinPickTarget,
    startMapPinPicker,
    cancelMapPinPicker,
    confirmMapPinPick,
    originPoint,
    destinationPoint,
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
    saveActiveTrip,
    liveMeter,
    pendingSessionCheckpoint,
    restoreInterruptedSession,
    discardInterruptedSession,
    pauseLiveMeter,
    resumeLiveMeter,
    stopLiveMeter,
    smartRideSession,
    pendingSmartRideCheckpoint,
    smartRideHistory,
    openSmartRideWizard,
    followUserLocation,
    setFollowUserLocation,
    replayedTripId,
    setReplayedTripId,
    recordedGpsTrips,
    trackingHistory,
    rideLogs,
    userLocation,
    userLiveTelemetry,
    gpsPermissionState,
    gpsProviderEnabled,
    openDeviceLocationSettings,
    locateUserOnMap,
    stopLocateWatch,
    tab,
    subScreen,
    setActiveModal,
    openSubScreen,
    openTricycleZonePortal,
    addSavedPlace,
    shareTextOrCopy,
    showToast
  } = useMoryon();

  const { user: authUser, profile: authProfile } = useAuth();

  const {
    activeBundle: wxActiveBundle,
    activeFreshness: wxFreshness,
    selectedTarget: wxTarget,
    municipalityWeather,
    marineWeather,
    weatherLayers,
    setWeatherLayer,
    envPreviewId,
    setEnvPreviewId,
    envPreviewTour,
    setEnvPreviewTour,
    stopEnvPreview,
    envIntensity,
    setEnvIntensity,
    envIntensityScale,
    envTourSpeed,
    radar,
    activeRadarFrame,
    setRadarFrameIndex,
    toggleRadarPlayback,
    pagasa,
    unreadNotificationCount,
    solarPrefs,
    solarLoading,
    activeSolarSample,
    setSolarVisionEnabled,
    heatVisionPrefs,
    heatVisionLoading,
    activeHeatVisionSample,
    setHeatVisionEnabled
  } = useWeather();

  const {
    nightPrefs,
    solarState,
    morningState,
    displayNightFactor,
    ambientLightNodes,
    lightingRecords,
    osmLampsCache,
    isNightActive,
    isTransitioning: isNightTransitioning,
    effectiveReducedMotion,
    cycleNightMode
  } = useNightVision();

  const liveCameraRef = useRef<LiveMapCameraSnapshot | null>(null);
  const rainMemoryRef = useRef<RainTransitionMemory>({});
  const [envClockMs, setEnvClockMs] = useState<number>(() => Date.now());
  const activeMapAvatarSrc = authProfile?.avatarDataUrl || authProfile?.photoURL || "";
  const [mapAvatarFailed, setMapAvatarFailed] = useState(false);

  useEffect(() => {
    setMapAvatarFailed(false);
  }, [activeMapAvatarSrc]);

  // Advance solar/weather evaluation clock every 60s so sunrise, sunset & night sky trigger automatically
  useEffect(() => {
    const id = window.setInterval(() => setEnvClockMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Track real rainfall transitions so post-rain rainbow activates strictly after live rain stops
  useEffect(() => {
    rainMemoryRef.current = updateRainTransitionMemory(
      rainMemoryRef.current,
      municipalityWeather,
      Date.now()
    );
  }, [municipalityWeather]);

  // Auto-Tour timer lives centrally in WeatherContext to prevent duplicate intervals.

  // Allow Escape key to exit any active environmental animation preview cleanly
  useEffect(() => {
    if (!envPreviewId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopEnvPreview();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [envPreviewId, stopEnvPreview]);

  const verifiedLightNodeCount = useMemo(
    () =>
      lightingRecords.filter((r) => r.verificationStatus === "verified").length +
      (osmLampsCache?.lampNodes.length ?? 0),
    [lightingRecords, osmLampsCache]
  );

  const liveCoordinatedEnv = useMemo(
    () =>
      evaluateCoordinatedEnvironment({
        nowMs: envClockMs,
        solarState,
        morningState,
        nightPrefs,
        displayNightFactor,
        weatherLayers,
        municipalityWeather,
        marineWeather,
        activeMunicipality: wxTarget.municipality ?? "Boac",
        rainMemory: rainMemoryRef.current,
        verifiedLightCount: verifiedLightNodeCount,
        estimatedLightNodeCount: ambientLightNodes.length,
        mapStyle: prefs.mapStyle
      }),
    [
      envClockMs,
      solarState,
      morningState,
      nightPrefs,
      displayNightFactor,
      weatherLayers,
      municipalityWeather,
      marineWeather,
      wxTarget.municipality,
      verifiedLightNodeCount,
      ambientLightNodes.length,
      prefs.mapStyle
    ]
  );

  const activeEnvPreviewItem = useMemo(
    () => (envPreviewId ? getEnvAnimationCatalogItem(envPreviewId) : null),
    [envPreviewId]
  );

  const effectiveCoordinatedEnv = useMemo(
    () =>
      envPreviewId
        ? buildEnvironmentalPreviewState(envPreviewId, liveCoordinatedEnv)
        : liveCoordinatedEnv,
    [envPreviewId, liveCoordinatedEnv]
  );

  const previewNightFactorOverride = activeEnvPreviewItem?.useNightMapBackdrop ? 0.96 : null;

  const stepEnvPreview = useCallback(
    (delta: 1 | -1) => {
      const currentIdx = envPreviewId
        ? ENV_ANIMATION_CATALOG.findIndex((item) => item.id === envPreviewId)
        : 0;
      const safeIdx = currentIdx < 0 ? 0 : currentIdx;
      const nextIdx = (safeIdx + delta + ENV_ANIMATION_CATALOG.length) % ENV_ANIMATION_CATALOG.length;
      setEnvPreviewId(ENV_ANIMATION_CATALOG[nextIdx].id);
    },
    [envPreviewId, setEnvPreviewId]
  );

  const [showRawCoords, setShowRawCoords] = useState(false);
  const [focusedFareZoneId, setFocusedFareZoneId] = useState<string | null>(null);
  const [mapPose, setMapPose] = useState<{ bearing: number; tilt: number }>({ bearing: 0, tilt: 0 });
  const [smoothedLiveFix, setSmoothedLiveFix] = useState<KalmanSmoothedFix | null>(null);
  const [meterHudMinimized, setMeterHudMinimized] = useState(false);
  const [gpsHudMinimized, setGpsHudMinimized] = useState(false);
  const [showMeterDetails, setShowMeterDetails] = useState(false);
  const [showWalkGpsDetails, setShowWalkGpsDetails] = useState(false);

  // Presentation-only 2D ENU Kalman filter — smooths marker & HUD coordinates without ever
  // mutating raw WGS84 readings persisted in live session records / checkpoints / trip logs.
  const kalmanFilterRef = useRef<KalmanLocationFilter>(new KalmanLocationFilter("jeepney"));
  const kalmanSessionKeyRef = useRef<string>("");
  const kalmanLastGapCountRef = useRef<number>(0);

  const isMeterActiveForKalman = liveMeter.status !== "idle";
  const isSmartRideActiveForKalman = !!smartRideSession;
  const isMeterPausedForKalman = liveMeter.status === "paused";
  const isWalkActiveForKalman =
    !isMeterActiveForKalman && !isSmartRideActiveForKalman && userLiveTelemetry.watching;
  const activeRawFix = isMeterActiveForKalman
    ? liveMeter.rawLocation
    : isSmartRideActiveForKalman
      ? smartRideSession.rawLocation
      : isWalkActiveForKalman
        ? userLiveTelemetry.rawLocation
        : null;
  const activeQualityStatus = isMeterActiveForKalman
    ? liveMeter.qualityStatus
    : isSmartRideActiveForKalman
      ? smartRideSession.qualityStatus
      : userLiveTelemetry.qualityStatus;
  const activeGapCount = isMeterActiveForKalman
    ? liveMeter.gapCount
    : isSmartRideActiveForKalman
      ? smartRideSession.gapCount
      : userLiveTelemetry.gapCount;
  const activeHasRealFix = isMeterActiveForKalman
    ? liveMeter.lastFixMs > 0
    : isSmartRideActiveForKalman
      ? smartRideSession.lastFixMs > 0
      : isWalkActiveForKalman && userLiveTelemetry.hasRealFix;
  const activeKalmanMode = isMeterActiveForKalman
    ? liveMeter.mode
    : isSmartRideActiveForKalman
      ? smartRideSession.vehicleType
      : "walking";
  const activeSessionKey = isMeterActiveForKalman
    ? `meter:${liveMeter.sessionId}:${liveMeter.mode}`
    : isSmartRideActiveForKalman
      ? `smart:${smartRideSession.sessionId}:${smartRideSession.vehicleType}`
      : isWalkActiveForKalman
        ? "walk:walking"
        : "";

  useEffect(() => {
    const filter = kalmanFilterRef.current;

    if (!activeSessionKey || isMeterPausedForKalman || !activeHasRealFix || !activeRawFix) {
      if (kalmanSessionKeyRef.current !== activeSessionKey || filter.getLastOutput() !== null) {
        filter.reset();
        kalmanSessionKeyRef.current = activeSessionKey;
        kalmanLastGapCountRef.current = activeGapCount;
        setSmoothedLiveFix(null);
      }
      return;
    }

    if (kalmanSessionKeyRef.current !== activeSessionKey) {
      filter.setMode(activeKalmanMode);
      filter.reset();
      kalmanSessionKeyRef.current = activeSessionKey;
      kalmanLastGapCountRef.current = activeGapCount;
    } else if (filter.getMode() !== activeKalmanMode) {
      filter.setMode(activeKalmanMode);
    }

    // Never feed rejected or severely uncalibrated readings into the display smoother
    if (
      activeQualityStatus === "jump_rejected" ||
      activeQualityStatus === "invalid" ||
      activeQualityStatus === "out_of_order" ||
      activeQualityStatus === "stale_timestamp"
    ) {
      return;
    }
    if (activeRawFix.accuracy !== null && activeRawFix.accuracy > 250) {
      return;
    }

    const gapIncreased = activeGapCount > kalmanLastGapCountRef.current;
    kalmanLastGapCountRef.current = activeGapCount;

    const next = filter.update({
      latitude: activeRawFix.latitude,
      longitude: activeRawFix.longitude,
      accuracy: activeRawFix.accuracy,
      timestampMs: activeRawFix.deviceTimestamp || activeRawFix.receivedTimestamp,
      speedMps: activeRawFix.speed,
      stationaryHint: activeQualityStatus === "stationary_drift",
      forceReset: gapIncreased
    });

    if (next) {
      setSmoothedLiveFix((prev) => (prev === next ? prev : next));
    }
  }, [
    activeSessionKey,
    activeKalmanMode,
    isMeterPausedForKalman,
    activeHasRealFix,
    activeRawFix,
    activeQualityStatus,
    activeGapCount
  ]);

  const kalmanUserOverride = useMemo(() => {
    if (!smoothedLiveFix) return null;
    return {
      lat: smoothedLiveFix.lat,
      lng: smoothedLiveFix.lng,
      rawLat: smoothedLiveFix.rawLat,
      rawLng: smoothedLiveFix.rawLng,
      smoothed: smoothedLiveFix.smoothed,
      kalmanGain: smoothedLiveFix.kalmanGain,
      jitterOffsetM: smoothedLiveFix.jitterOffsetM,
      estimatedAccuracyM: smoothedLiveFix.estimatedAccuracyM
    };
  }, [smoothedLiveFix]);

  const envFallbackCamera = useMemo(
    () => ({
      lat: camera.lat,
      lng: camera.lng,
      zoom: camera.zoom,
      bearing: mapPose.bearing,
      tilt: mapPose.tilt
    }),
    [camera.lat, camera.lng, camera.zoom, mapPose.bearing, mapPose.tilt]
  );

  useEffect(() => {
    const onPose = (ev: Event) => {
      const detail = (ev as CustomEvent<{ bearing?: number; tilt?: number }>).detail;
      if (!detail) return;
      const bearing = typeof detail.bearing === "number" && Number.isFinite(detail.bearing) ? detail.bearing : 0;
      const tilt = typeof detail.tilt === "number" && Number.isFinite(detail.tilt) ? detail.tilt : 0;
      setMapPose((prev) =>
        Math.abs(prev.bearing - bearing) < 0.25 && Math.abs(prev.tilt - tilt) < 0.25
          ? prev
          : { bearing, tilt }
      );
    };
    window.addEventListener("moryongo:pose", onPose as EventListener);
    return () => window.removeEventListener("moryongo:pose", onPose as EventListener);
  }, []);

  const showCompassReset = Math.abs(mapPose.bearing) >= 0.5 || mapPose.tilt >= 0.5;
  const showRecenterPill =
    !followUserLocation &&
    ((liveMeter.status !== "idle" && liveMeter.lastFixMs > 0) ||
      (!!smartRideSession && smartRideSession.lastFixMs > 0) ||
      (userLiveTelemetry.watching && userLiveTelemetry.hasRealFix));

  const resetMapOrientation = useCallback(() => {
    window.dispatchEvent(new CustomEvent("moryongo:reset-orientation"));
  }, []);

  const fil = prefs.language === "fil";
  const holdDelayRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const didHoldZoomRef = useRef(false);

  const clearZoomHold = useCallback(() => {
    if (holdDelayRef.current !== null) {
      window.clearTimeout(holdDelayRef.current);
      holdDelayRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  useEffect(() => clearZoomHold, [clearZoomHold]);

  const dispatchSmoothZoom = useCallback((delta: number, continuous = false) => {
    window.dispatchEvent(new CustomEvent("moryongo:zoom", { detail: { delta, continuous } }));
  }, []);

  const startZoomHold = useCallback(
    (dir: 1 | -1) => {
      clearZoomHold();
      didHoldZoomRef.current = false;
      holdDelayRef.current = window.setTimeout(() => {
        didHoldZoomRef.current = true;
        dispatchSmoothZoom(dir * 0.28, true);
        holdIntervalRef.current = window.setInterval(() => {
          dispatchSmoothZoom(dir * 0.28, true);
        }, 85);
      }, 240);
    },
    [clearZoomHold, dispatchSmoothZoom]
  );

  const handleZoomClick = useCallback(
    (dir: 1 | -1) => {
      clearZoomHold();
      if (didHoldZoomRef.current) {
        didHoldZoomRef.current = false;
        return;
      }
      dispatchSmoothZoom(dir * 0.75, false);
    },
    [clearZoomHold, dispatchSmoothZoom]
  );

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchFilter, setSearchFilter] = useState<SearchFilterTab>("all");
  const [activeHitIndex, setActiveHitIndex] = useState(0);
  const [onlineHits, setOnlineHits] = useState<SearchHit[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [onlineSearchError, setOnlineSearchError] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(loadRecentSearches);

  const flyToExact = useCallback(
    (lat: number, lng: number, zoom: number) => {
      setFollowUserLocation(false);
      window.dispatchEvent(new CustomEvent("moryongo:flyto", { detail: { lat, lng, zoom } }));
      setCamera({ lat, lng, zoom });
    },
    [setCamera, setFollowUserLocation]
  );

  // Close search dropdown on outside tap/click
  useEffect(() => {
    if (!isSearchFocused) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (searchBoxRef.current && target && !searchBoxRef.current.contains(target)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
    };
  }, [isSearchFocused]);

  const fareSearchHits = useMemo<SearchHit[]>(() => {
    const q = mapSearch.trim();
    if (!q) return [];
    const matches = searchActiveFareRecords(tricycleFareRecords, activeTricycleFareZones, q, 14);
    return matches.map(({ record, zone, matchedSublocation, score }) => {
      const targetLat = matchedSublocation
        ? matchedSublocation.latitude
        : record.locationVerified && typeof record.latitude === "number"
          ? record.latitude
          : undefined;
      const targetLng = matchedSublocation
        ? matchedSublocation.longitude
        : record.locationVerified && typeof record.longitude === "number"
          ? record.longitude
          : undefined;
      const hasPin = typeof targetLat === "number" && typeof targetLng === "number";
      const regText = formatMatrixPeso(record.regularFare);
      const discText = formatMatrixPeso(record.discountedFare);
      return {
        kind: "fare" as const,
        id: `fare_${record.id}${matchedSublocation ? `_${matchedSublocation.id}` : ""}`,
        title: matchedSublocation
          ? `${matchedSublocation.name} · ${record.destination}`
          : record.destination,
        subtitle: `${zone.name} · REG ${regText} · DISC ${discText}`,
        icon: "🛺",
        lat: targetLat,
        lng: targetLng,
        fareRecordId: record.id,
        fareZoneId: zone.id,
        fareZoneName: zone.name,
        regularFare: record.regularFare,
        discountedFare: record.discountedFare,
        municipality: zone.municipality || "Boac",
        sourceLabel: regText,
        isVerifiedCoord: hasPin,
        score
      };
    });
  }, [mapSearch, tricycleFareRecords, activeTricycleFareZones]);

  const localHits = useMemo(() => {
    if (!mapSearch.trim()) return [];
    const baseHits = searchAllMarinduque({
      query: mapSearch,
      mergedPlaces,
      stops,
      municipalities,
      buildings,
      envFeatures,
      settlements,
      streets: cellStreets,
      savedPlaces
    });
    if (fareSearchHits.length === 0) return baseHits;
    return [...fareSearchHits, ...baseHits].sort((a, b) => b.score - a.score);
  }, [mapSearch, fareSearchHits, mergedPlaces, stops, municipalities, buildings, envFeatures, settlements, cellStreets, savedPlaces]);

  const triggerOnlineSearch = useCallback(
    async (rawQuery: string, signal?: AbortSignal) => {
      const trimmed = rawQuery.trim();
      if (isOffline || trimmed.length < 3 || parseCoordinateQuery(trimmed)) {
        setOnlineHits([]);
        setIsSearchingOnline(false);
        setOnlineSearchError(false);
        return;
      }
      setIsSearchingOnline(true);
      setOnlineSearchError(false);
      try {
        const res = await searchMarinduqueOnline(trimmed, signal);
        if (signal?.aborted) return;
        setOnlineHits(res.hits);
        setOnlineSearchError(!res.ok);
      } catch {
        if (signal?.aborted) return;
        setOnlineHits([]);
        setOnlineSearchError(true);
      } finally {
        if (!signal?.aborted) setIsSearchingOnline(false);
      }
    },
    [isOffline]
  );

  // Debounced live online geocoding (Nominatim + Photon bounded strictly to Marinduque)
  useEffect(() => {
    const trimmed = mapSearch.trim();
    if (!trimmed || trimmed.length < 3 || isOffline || parseCoordinateQuery(trimmed)) {
      setOnlineHits([]);
      setIsSearchingOnline(false);
      setOnlineSearchError(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void triggerOnlineSearch(trimmed, ctrl.signal);
    }, 380);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [mapSearch, isOffline, triggerOnlineSearch]);

  // Merge local verified hits with deduplicated live online OSM hits
  const dedupedOnlineHits = useMemo(() => {
    if (!onlineHits.length) return [];
    return onlineHits.filter((oh) => {
      if (typeof oh.lat !== "number" || typeof oh.lng !== "number") return false;
      const oNorm = normalizeSearchToken(oh.title).replace(/^barangay\s+/, "");
      return !localHits.some((lh) => {
        if (typeof lh.lat !== "number" || typeof lh.lng !== "number") return false;
        const lNorm = normalizeSearchToken(lh.title).replace(/^barangay\s+/, "");
        const dist = haversineKm(oh.lat!, oh.lng!, lh.lat, lh.lng);
        if (dist < 0.35 && (oNorm === lNorm || lNorm.includes(oNorm) || oNorm.includes(lNorm))) {
          return true;
        }
        // Keep verified PhilAtlas barangay over duplicate OSM barangay hit in the same municipality
        if (
          lh.kind === "barangay" &&
          oNorm === lNorm &&
          lh.municipality &&
          oh.municipality &&
          lh.municipality.toLowerCase() === oh.municipality.toLowerCase()
        ) {
          return true;
        }
        return false;
      });
    });
  }, [onlineHits, localHits]);

  const allCombinedHits = useMemo(() => [...localHits, ...dedupedOnlineHits], [localHits, dedupedOnlineHits]);

  const filterCounts = useMemo(() => {
    let fare = 0;
    let barangay = 0;
    let place = 0;
    let stop = 0;
    for (const h of localHits) {
      if (h.kind === "fare") fare++;
      else if (h.kind === "barangay" || h.kind === "subdivision" || h.kind === "municipality") barangay++;
      else if (h.kind === "stop") stop++;
      else if (h.kind === "place" || h.kind === "building" || h.kind === "street" || h.kind === "feature" || h.kind === "saved") {
        place++;
      }
    }
    return {
      all: allCombinedHits.length,
      fare,
      barangay,
      place,
      stop,
      online: dedupedOnlineHits.length
    };
  }, [allCombinedHits.length, localHits, dedupedOnlineHits.length]);

  const visibleHits = useMemo(() => {
    if (searchFilter === "all") return allCombinedHits;
    if (searchFilter === "fare") return localHits.filter((h) => h.kind === "fare");
    if (searchFilter === "barangay") {
      return localHits.filter((h) => h.kind === "barangay" || h.kind === "subdivision" || h.kind === "municipality");
    }
    if (searchFilter === "stop") return localHits.filter((h) => h.kind === "stop");
    if (searchFilter === "online") return dedupedOnlineHits;
    return localHits.filter(
      (h) =>
        h.kind === "place" ||
        h.kind === "building" ||
        h.kind === "street" ||
        h.kind === "feature" ||
        h.kind === "saved"
    );
  }, [searchFilter, allCombinedHits, localHits, dedupedOnlineHits]);

  useEffect(() => {
    setActiveHitIndex(0);
  }, [mapSearch, searchFilter]);

  const pushRecentSearch = useCallback((entry: RecentSearchEntry) => {
    setRecentSearches((prev) => {
      const next = [entry, ...prev.filter((p) => p.id !== entry.id && p.title !== entry.title)].slice(0, 6);
      saveRecentSearches(next);
      return next;
    });
  }, []);

  const selectSearchHit = useCallback(
    (h: SearchHit) => {
      if (h.kind === "category" && h.categoryKey) {
        const layerDef = MAP_LAYER_DEFS.find((d) => d.categoryKey === h.categoryKey);
        setIsSearchFocused(false);
        setMapSearch("");
        setActiveModal({ type: "places_directory" });
        if (layerDef) showToast(`Showing ${h.title}`);
        return;
      }

      if (h.kind === "fare" && h.fareRecordId) {
        setFollowUserLocation(false);
        setIsSearchFocused(false);
        setMapSearch("");
        setSearchFilter("all");
        setHighlightedRouteId(null);
        searchInputRef.current?.blur();
        if (mapLayers.tricycle_fare_pins === false) {
          setMapLayerEnabled("tricycle_fare_pins", true);
        }
        if (focusedFareZoneId && h.fareZoneId && focusedFareZoneId !== h.fareZoneId) {
          setFocusedFareZoneId(h.fareZoneId);
        }
        setSelectedPlace(null);
        setSelectedStop(null);
        setSelectedBuilding(null);
        setSelectedFareRecordId(h.fareRecordId);
        if (typeof h.lat === "number" && typeof h.lng === "number" && isFinite(h.lat) && isFinite(h.lng)) {
          flyToExact(h.lat, h.lng, Math.max(camera.zoom, 15.2));
          pushRecentSearch({
            id: h.id,
            title: h.title,
            subtitle: h.subtitle,
            icon: h.icon || "🛺",
            lat: h.lat,
            lng: h.lng,
            kind: "fare",
            municipality: h.municipality || "Boac",
            sourceLabel: h.sourceLabel,
            fareRecordId: h.fareRecordId,
            fareZoneId: h.fareZoneId
          });
        }
        return;
      }

      if (typeof h.lat !== "number" || typeof h.lng !== "number" || !isFinite(h.lat) || !isFinite(h.lng)) {
        return;
      }

      if (h.kind === "coordinate" && !isWithinMarinduqueBounds(h.lat, h.lng, 0.08)) {
        showToast(
          fil
            ? "Nasa labas ng Marinduque ang GPS coordinate na iyan."
            : "Those coordinates are outside Marinduque province."
        );
        return;
      }

      setFollowUserLocation(false);
      setIsSearchFocused(false);
      setMapSearch("");
      setSearchFilter("all");
      setHighlightedRouteId(null);
      searchInputRef.current?.blur();

      const targetZoom =
        h.kind === "coordinate" || h.kind === "building"
          ? 16.6
          : h.kind === "place" || h.kind === "online" || h.kind === "street"
            ? 15.8
            : h.kind === "saved"
              ? 15.6
              : h.kind === "subdivision"
                ? 15.4
                : h.kind === "barangay"
                  ? 15.0
                  : h.kind === "stop"
                    ? 14.8
                    : h.kind === "feature"
                      ? 14.4
                      : h.kind === "municipality"
                        ? 13.2
                        : 15.0;

      if ((h.kind === "place" || h.kind === "online") && h.place) {
        setSelectedPlace(h.place);
        setSelectedFareRecordId(null);
        setSelectedStop(null);
        setSelectedBuilding(null);
        flyToExact(h.place.lat, h.place.lng, Math.max(camera.zoom, targetZoom));
      } else if (h.kind === "building" && h.building) {
        setSelectedBuilding(h.building);
        setSelectedFareRecordId(null);
        setSelectedStop(null);
        setSelectedPlace(null);
        flyToExact(h.building.centerLat, h.building.centerLng, Math.max(camera.zoom, targetZoom));
      } else if (h.kind === "stop" && h.stop) {
        setSelectedStop(h.stop);
        setSelectedFareRecordId(null);
        setSelectedPlace(null);
        setSelectedBuilding(null);
        flyToExact(h.stop.lat, h.stop.lng, Math.max(camera.zoom, targetZoom));
      } else {
        const muniName = h.municipality || "Marinduque";
        const subCat =
          h.kind === "barangay"
            ? "Barangay"
            : h.kind === "municipality"
              ? "Municipality Center"
              : h.kind === "subdivision"
                ? "Neighborhood / Sitio"
                : h.kind === "street"
                  ? "Road / Street"
                  : h.kind === "feature"
                    ? "Geographic Feature"
                    : h.kind === "coordinate"
                      ? "Exact GPS Coordinate"
                      : h.kind === "saved"
                        ? "Saved Place"
                        : "Location";
        const synthesized: MarinduquePlace = {
          id: h.settlement ? `set_${h.settlement.id}` : h.id,
          name: h.title,
          category: "other_public_services",
          subCategory: subCat,
          municipality: muniName,
          barangay: h.barangay || "",
          address:
            h.kind === "municipality"
              ? `${muniName}, Marinduque, Philippines`
              : h.kind === "coordinate"
                ? `Near ${muniName}, Marinduque`
                : `${h.barangay && !h.title.toLowerCase().includes(h.barangay.toLowerCase()) ? `Brgy. ${h.barangay}, ` : ""}${muniName}, Marinduque`,
          lat: h.lat,
          lng: h.lng,
          verificationStatus: h.isVerifiedCoord ? "verified" : "imported_unverified",
          source: h.settlement?.source || h.sourceLabel || "Verified PSGC · PhilAtlas",
          lastVerifiedDate: h.kind === "coordinate" ? "Direct GPS Input" : "Verified Coordinate"
        };
        setSelectedPlace(synthesized);
        setSelectedFareRecordId(null);
        setSelectedStop(null);
        setSelectedBuilding(null);
        flyToExact(h.lat, h.lng, targetZoom);
      }

      pushRecentSearch({
        id: h.id,
        title: h.title,
        subtitle: h.subtitle,
        icon: h.icon || "📍",
        lat: h.lat,
        lng: h.lng,
        kind: h.kind,
        municipality: h.municipality,
        barangay: h.barangay,
        sourceLabel: h.sourceLabel
      });
    },
    [
      camera.zoom,
      fil,
      flyToExact,
      focusedFareZoneId,
      mapLayers.tricycle_fare_pins,
      pushRecentSearch,
      setActiveModal,
      setFollowUserLocation,
      setHighlightedRouteId,
      setMapLayerEnabled,
      setMapSearch,
      setSelectedBuilding,
      setSelectedFareRecordId,
      setSelectedPlace,
      setSelectedStop,
      showToast
    ]
  );

  const showSearchDropdown = isSearchFocused || mapSearch.trim() !== "";

  const savedShortcuts = useMemo(
    () =>
      savedPlaces
        .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
        .slice(0, 3),
    [savedPlaces]
  );

  const quickStops = useMemo(() => {
    const ids = ["boac", "mogpog", "gasan", "santacruz", "balanacan", "torrijos", "buenavista"];
    return ids.map((id) => stops.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s);
  }, [stops]);

  const highlighted = useMemo(
    () =>
      highlightedRouteId
        ? mergedRoutes.find((r) => r.id === highlightedRouteId) || null
        : null,
    [highlightedRouteId, mergedRoutes]
  );

  const launchSmartRideFromMapContext = useCallback(() => {
    if (smartRideSession) {
      openSmartRideWizard();
      return;
    }

    let initialDest = null;
    let routeId: string | null = null;
    let vehicleType: "jeepney" | "tricycle" | undefined = undefined;

    if (activePlan) {
      const rideLeg = activePlan.legs.find((l) => l.type === "ride");
      routeId = rideLeg?.routeId || null;
      if (activePlan.primaryMode === "tricycle" || rideLeg?.mode === "tricycle") {
        vehicleType = "tricycle";
      } else if (activePlan.primaryMode === "jeepney" || rideLeg?.mode === "jeepney") {
        vehicleType = "jeepney";
      }

      const lastGeo =
        activePlan.geometry && activePlan.geometry.length > 0
          ? activePlan.geometry[activePlan.geometry.length - 1]
          : null;
      const targetLat = destinationPoint?.lat ?? (lastGeo ? lastGeo[1] : null);
      const targetLng = destinationPoint?.lng ?? (lastGeo ? lastGeo[0] : null);
      const targetName = destinationPoint?.name || activePlan.toName;
      if (typeof targetLat === "number" && typeof targetLng === "number" && targetName) {
        const built = validateAndBuildDestination({
          name: targetName,
          municipality: nearestMunicipalityName(targetLat, targetLng),
          lat: targetLat,
          lng: targetLng,
          sourceKind: "search",
          sourceLabel: activePlan.toName || "Planned Route Destination"
        });
        if (built.valid) initialDest = built.destination;
      }
    } else if (highlighted) {
      routeId = highlighted.id;
      vehicleType = highlighted.mode === "tricycle" ? "tricycle" : "jeepney";
      const lastCoord =
        highlighted.coords && highlighted.coords.length > 0
          ? highlighted.coords[highlighted.coords.length - 1]
          : null;
      if (lastCoord) {
        const [lng, lat] = lastCoord;
        const built = validateAndBuildDestination({
          id: `route_${highlighted.id}`,
          name: highlighted.destination || highlighted.name,
          municipality: highlighted.municipality || nearestMunicipalityName(lat, lng),
          lat,
          lng,
          sourceKind: "place",
          sourceLabel: `${highlighted.code} · ${highlighted.name}`
        });
        if (built.valid) initialDest = built.destination;
      }
    } else if (destinationPoint) {
      const built = validateAndBuildDestination({
        name: destinationPoint.name,
        municipality: nearestMunicipalityName(destinationPoint.lat, destinationPoint.lng),
        lat: destinationPoint.lat,
        lng: destinationPoint.lng,
        sourceKind: "search",
        sourceLabel: "Selected Destination"
      });
      if (built.valid) initialDest = built.destination;
    }

    openSmartRideWizard(initialDest, { routeId, vehicleType });
  }, [activePlan, destinationPoint, highlighted, openSmartRideWizard, smartRideSession]);

  const wxCur = wxActiveBundle?.current ?? null;
  const wxAlertCount = useMemo(
    () => pagasa.alerts.filter((a) => a.affectsMarinduque).length,
    [pagasa.alerts]
  );
  const weatherStr = useMemo(() => {
    const alertPrefix = wxAlertCount > 0 ? "⚠️ " : unreadNotificationCount > 0 ? "● " : "";
    const staleTag = wxFreshness === "stale" ? " (stale)" : "";
    if (wxCur && wxCur.temperatureC !== null) {
      const cond = fil ? wxCur.conditionFil : wxCur.conditionEn;
      return `${alertPrefix}${wxCur.icon} ${Math.round(wxCur.temperatureC)}°C · ${cond} · ${wxTarget.municipality}${staleTag}`;
    }
    if (weather.tempC !== null) {
      return `${alertPrefix}${Math.round(weather.tempC)}°C · ${weather.condition || "Clear"}`;
    }
    return "Marinduque commute";
  }, [wxAlertCount, unreadNotificationCount, wxFreshness, wxCur, fil, wxTarget.municipality, weather.tempC, weather.condition]);
  const layerTag = getMapBaseStyleDef(prefs.mapStyle).tag;
  const styleDef = getMapBaseStyleDef(prefs.mapStyle);
  const attrText =
    prefs.mapStyle === "satellite" && satelliteLabelsEnabled
      ? `${styleDef.attribution} · Labels © Esri`
      : styleDef.attribution;
  const activeOptionalCount = useMemo(
    () =>
      MAP_LAYER_DEFS.filter((d) => d.optional && mapLayers[d.id]).length +
      (solarPrefs.enabled ? 1 : 0) +
      (heatVisionPrefs.enabled ? 1 : 0),
    [mapLayers, solarPrefs.enabled, heatVisionPrefs.enabled]
  );

  const replayedTrip = useMemo(
    () =>
      replayedTripId
        ? recordedGpsTrips.find((t) => t.id === replayedTripId) ||
          trackingHistory.find((h) => h.sessionId === replayedTripId) ||
          smartRideHistory.find((h) => h.sessionId === replayedTripId || h.id === replayedTripId) ||
          rideLogs.find((l) => l.id === replayedTripId || l.sourceRecordId === replayedTripId) ||
          null
        : null,
    [replayedTripId, recordedGpsTrips, trackingHistory, smartRideHistory, rideLogs]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
      if (showSearchDropdown) {
        setIsSearchFocused(false);
        setMapSearch("");
        setOnlineHits([]);
        searchInputRef.current?.blur();
        return;
      }
      if (isPickingOnMap) {
        cancelMapPinPicker();
        return;
      }
      if (isNavigatingTrip) {
        setIsNavigatingTrip(false);
        return;
      }
      if (selectedFareRecordId) {
        setSelectedFareRecordId(null);
        return;
      }
      if (selectedPlace) {
        setSelectedPlace(null);
        return;
      }
      if (selectedStop) {
        setSelectedStop(null);
        return;
      }
      if (selectedBuilding) {
        setSelectedBuilding(null);
        return;
      }
      if (highlightedRouteId) {
        setHighlightedRouteId(null);
        return;
      }
      if (activePlan) {
        clearTripPlan();
        return;
      }
      if (replayedTripId) {
        setReplayedTripId(null);
        return;
      }
      if (is3DMode) {
        toggle3DMode();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    showSearchDropdown,
    setMapSearch,
    isPickingOnMap,
    cancelMapPinPicker,
    isNavigatingTrip,
    setIsNavigatingTrip,
    selectedFareRecordId,
    setSelectedFareRecordId,
    selectedPlace,
    setSelectedPlace,
    selectedStop,
    setSelectedStop,
    selectedBuilding,
    setSelectedBuilding,
    highlightedRouteId,
    setHighlightedRouteId,
    activePlan,
    clearTripPlan,
    replayedTripId,
    setReplayedTripId,
    is3DMode,
    toggle3DMode
  ]);

  const renderBottomCard = () => {
    if (isPickingOnMap) {
      const pinLat = liveCameraRef.current?.lat ?? camera.lat;
      const pinLng = liveCameraRef.current?.lng ?? camera.lng;
      const insideProvince = isWithinMarinduqueBounds(pinLat, pinLng);
      const pinArea = resolveMarinduqueAreaContext({
        lat: pinLat,
        lng: pinLng,
        accuracyMeters: 5,
        municipalityBoundaries,
        settlements
      });
      const pinDistKm =
        userLiveTelemetry.hasRealFix && userLiveTelemetry.displayLocation
          ? haversineKm(
              userLiveTelemetry.displayLocation.lat,
              userLiveTelemetry.displayLocation.lng,
              pinLat,
              pinLng
            )
          : null;
      const pinFareMatch =
        pinPickTarget === "smart_ride_destination" && insideProvince
          ? findMatchingFareRecordForPoint(
              tricycleFareRecords,
              activeTricycleFareZones,
              pinLat,
              pinLng,
              0.25
            )
          : null;

      return (
        <div className="moryon-card pad-12 stack-6" data-map-dismissible="true">
          <div className="row-between" style={{ gap: 6 }}>
            <div className="title-sm grow">
              {pinPickTarget === "smart_ride_destination"
                ? "Align crosshair on exact destination"
                : fil
                  ? "Itapat ang pin sa lokasyon"
                  : "Move map to pick destination"}
            </div>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close pin picker"
              onClick={cancelMapPinPicker}
            >
              ✕
            </button>
          </div>
          <div className="body-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
            <strong>{pinLat.toFixed(6)}° N, {pinLng.toFixed(6)}° E</strong>
            {pinDistKm !== null ? ` · ${pinDistKm.toFixed(2)} km from your GPS` : ""}
          </div>
          <div className="label-xs" style={{ color: insideProvince ? "var(--ink-soft)" : "#b91c1c" }}>
            {insideProvince
              ? `${pinArea.barangay ? `Brgy. ${pinArea.barangay}, ` : ""}${pinArea.municipality || nearestMunicipalityName(pinLat, pinLng)}, Marinduque${pinArea.confidence === "polygon_verified" ? " · ✓ Boundary verified" : ""}`
              : "⚠ Outside Marinduque operating bounds — pan inside the island"}
          </div>
          {pinFareMatch && (
            <div className="label-xs" style={{ color: "#0d9488", fontWeight: 700 }}>
              🛺 Official MTRB match: {pinFareMatch.record.destination} ({pinFareMatch.zone.name} ·{" "}
              {formatMatrixPeso(pinFareMatch.record.regularFare)})
            </div>
          )}
          <div className="row" style={{ gap: 6 }}>
            <button className="outline-btn" type="button" style={{ minHeight: 36 }} onClick={cancelMapPinPicker}>
              Cancel
            </button>
            <button
              className="crimson-btn grow"
              type="button"
              style={{ minHeight: 36 }}
              disabled={pinPickTarget === "smart_ride_destination" && !insideProvince}
              onClick={() => {
                const exact = liveCameraRef.current;
                confirmMapPinPick(
                  exact && Number.isFinite(exact.lat) && Number.isFinite(exact.lng)
                    ? { lat: exact.lat, lng: exact.lng }
                    : undefined
                );
              }}
            >
              Confirm Exact Pin
            </button>
          </div>
        </div>
      );
    }

    if (activePlan && isNavigatingTrip) {
      const idx = Math.max(0, Math.min(activePlan.legs.length - 1, navStepIndex));
      const leg = activePlan.legs[idx];
      const pct = activePlan.legs.length ? Math.round(((idx + 1) / activePlan.legs.length) * 100) : 100;
      const isLast = idx >= activePlan.legs.length - 1;
      const fareLabel = activePlan.totalFare ? formatPeso(activePlan.totalFare) : "Fare unlisted";
      const hasNextRide = activePlan.legs.slice(idx + 1).some((l) => l.type !== "walk");
      const nav = buildBilingualNavStep(leg, hasNextRide);

      return (
        <div className="moryon-card pad-12 stack-8" data-map-dismissible="true">
          <div className="card-sticky-head row-between">
            <span className="mode-badge tricycle">
              {fil ? `HAKBANG ${idx + 1} SA ${activePlan.legs.length}` : `STEP ${idx + 1} OF ${activePlan.legs.length}`}
            </span>
            <span className="body-sm">
              {Math.round(activePlan.totalMinutes)} min · {fareLabel}
            </span>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close trip guidance"
              title="Close"
              onClick={() => setIsNavigatingTrip(false)}
            >
              ✕
            </button>
          </div>
          <div className="journey-progress-track">
            <div className="journey-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          {leg && (
            <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
              {leg.type === "walk" ? (
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "50%",
                    background: "var(--surface-2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "1.1rem",
                    flexShrink: 0
                  }}
                >
                  🚶
                </div>
              ) : (
                <span className="route-pill" style={{ background: leg.color || "#B3122C", flexShrink: 0 }}>
                  {leg.routeCode || "PUJ"}
                </span>
              )}
              <div className="grow stack-4">
                <span
                  className="label-xs"
                  style={{ color: leg.type === "walk" ? "var(--ink-soft)" : "var(--primary)" }}
                >
                  {fil ? nav.badgeFil : nav.badgeEn}
                </span>
                <div className="title-sm">{fil ? nav.titleFil : nav.titleEn}</div>
                <div className="body-sm">{fil ? nav.detailFil : nav.detailEn}</div>
                <div className="label-xs" style={{ color: "var(--ink-soft)", opacity: 0.8 }}>
                  {fil
                    ? "Visual step guidance (hindi voice turn-by-turn)"
                    : "Visual step guidance (not spoken turn-by-turn voice nav)"}
                </div>
              </div>
            </div>
          )}
          <RouteWeatherCard compact />
          <RouteNightLightingBadge compact />
          <div className="row">
            <button
              className="outline-btn"
              type="button"
              disabled={idx <= 0}
              style={{ width: "auto", minHeight: 44, padding: "0 14px" }}
              onClick={() => setNavStepIndex((n) => Math.max(0, n - 1))}
            >
              ←
            </button>
            {isLast ? (
              <button
                className="crimson-btn"
                type="button"
                style={{ minHeight: 44 }}
                onClick={() => setActiveModal({ type: "trip_arrival" })}
              >
                {fil ? "Nakarating na ako!" : "I've Arrived"}
              </button>
            ) : (
              <button
                className="crimson-btn"
                type="button"
                style={{ minHeight: 44 }}
                onClick={() => setNavStepIndex((n) => Math.min(activePlan.legs.length - 1, n + 1))}
              >
                {fil ? "Susunod na hakbang" : "Next Step"}
              </button>
            )}
          </div>
        </div>
      );
    }

    if (activePlan) {
      const fareLabel = activePlan.totalFare ? formatPeso(activePlan.totalFare) : "Fare unlisted";
      return (
        <div className="moryon-card pad-12 stack-8" data-map-dismissible="true">
          <div className="card-sticky-head row-between" style={{ gap: 6, alignItems: "flex-start" }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title-sm" style={{ lineHeight: 1.2 }}>
                {activePlan.fromName} → {activePlan.toName}
              </div>
              <div className="body-sm">
                {Math.round(activePlan.totalMinutes)} min · {activePlan.totalDistanceKm.toFixed(1)} km ·{" "}
                {activePlan.transfers} transfer{activePlan.transfers === 1 ? "" : "s"}
              </div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontWeight: 800, color: "var(--primary)", fontSize: "0.9rem" }}>{fareLabel}</div>
              <div className="label-xs">
                {activePlan.fareType === "discounted" ? "Discounted" : modeLabel(activePlan.primaryMode)}
              </div>
            </div>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close trip preview"
              title="Cancel route preview"
              onClick={clearTripPlan}
            >
              ✕
            </button>
          </div>

          {tripOptions.length > 0 && (
            <div className="chip-scroll">
              {tripOptions.map((opt, idx) => (
                <button
                  key={`${opt.tag}-${idx}`}
                  type="button"
                  className={`filter-chip${idx === selectedOptionIndex ? " active" : ""}`}
                  onClick={() => selectTripOption(idx)}
                >
                  {fil ? opt.filTag : opt.tag} · {Math.round(opt.plan.totalMinutes)} min
                </button>
              ))}
              <button
                type="button"
                className="filter-chip secondary"
                onClick={() => setActiveModal({ type: "route_compare" })}
              >
                {fil ? `Ihambing (${tripOptions.length})` : `Compare (${tripOptions.length})`}
              </button>
            </div>
          )}

          <div className="h-divider" />
          <div className="stack-8">
            {activePlan.legs.map((l, idx) =>
              l.type === "walk" ? (
                <div key={`walk-${idx}`} className="body-sm">
                  🚶 Walk {l.km.toFixed(1)} km · {l.fromName} → {l.toName}
                </div>
              ) : (
                <div key={`ride-${idx}`} className="row-between">
                  <div className="row">
                    <span className="route-pill" style={{ background: l.color || "#B3122C" }}>
                      {l.routeCode}
                    </span>
                    <span className="body-sm" style={{ color: "var(--ink)" }}>
                      {l.fromName} → {l.toName}
                    </span>
                  </div>
                  <strong style={{ fontSize: "0.82rem", color: "var(--primary)" }}>
                    {l.fare ? formatPeso(l.fare) : "Fare unlisted"}
                  </strong>
                </div>
              )
            )}
          </div>

          <RouteWeatherCard compact />
          <RouteNightLightingBadge compact />

          <div className="row" style={{ gap: 5 }}>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 34, padding: "0 8px", fontSize: "0.76rem" }}
              onClick={() =>
                shareTextOrCopy(
                  formatShareableTripSteps(activePlan, prefs.language),
                  `MoryonGo: ${activePlan.fromName} to ${activePlan.toName}`
                )
              }
            >
              ↗ Share
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 34, padding: "0 8px", fontSize: "0.76rem" }}
              onClick={() => {
                if (destinationPoint) planAndFocusTrip(destinationPoint, originPoint);
              }}
            >
              ⇅ Swap
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 34, padding: "0 8px", fontSize: "0.76rem" }}
              onClick={saveActiveTrip}
            >
              ★ Save
            </button>
            <button
              className="outline-btn danger"
              type="button"
              aria-label="Cancel trip plan"
              style={{ minHeight: 34, padding: "0 9px", fontSize: "0.76rem" }}
              onClick={clearTripPlan}
            >
              ✕ {fil ? "Kansela" : "Cancel"}
            </button>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              className="crimson-btn grow"
              type="button"
              style={{ minHeight: 38 }}
              onClick={startTurnByTurnNavigation}
            >
              {fil ? "Simulan" : "Start Trip"}
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ width: "auto", minHeight: 38, padding: "0 10px" }}
              data-testid="map_route_fare_calc_btn"
              onClick={() => setActiveModal({ type: "fare_calculator" })}
            >
              🧮 Fare
            </button>
            <button
              className="outline-btn"
              type="button"
              data-testid="map_route_live_tracking_btn"
              style={{ width: "auto", minHeight: 38, padding: "0 10px", borderColor: "var(--primary)", color: "var(--primary)" }}
              onClick={launchSmartRideFromMapContext}
            >
              🧭 Live
            </button>
          </div>
        </div>
      );
    }

    if (highlighted) {
      const f = latestDriverFare(fareReports, highlighted.id, highlighted.mode);
      const amt = f ? applyFareType(f.fareRegular, prefs.fareType) : null;
      return (
        <div className="moryon-card pad-12 stack-6" data-map-dismissible="true">
          <div className="card-sticky-head row-between">
            <div className="row" style={{ gap: 6 }}>
              <span className="route-pill" style={{ background: highlighted.color }}>
                {highlighted.code}
              </span>
              <span className={`mode-badge ${highlighted.mode}`}>{modeLabel(highlighted.mode)}</span>
            </div>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close route preview"
              onClick={() => setHighlightedRouteId(null)}
            >
              ✕
            </button>
          </div>
          <div className="title-md">{highlighted.name}</div>
          <div className="row-between">
            <span className="body-sm">
              {highlighted.distanceKm.toFixed(1)} km · {highlighted.stopIds.length} stops
            </span>
            {amt ? (
              <strong style={{ color: "var(--primary)" }}>{formatPeso(amt)}</strong>
            ) : (
              <span className="status-pill verified" style={{ fontSize: "0.66rem" }}>
                Fare Matrix
              </span>
            )}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              className="outline-btn"
              type="button"
              style={{ width: "auto", minHeight: 40, padding: "0 12px" }}
              onClick={() => setActiveModal({ type: "fare_calculator", initialRouteId: highlighted.id })}
            >
              🧮 Fare
            </button>
            <button
              className="crimson-btn grow"
              type="button"
              data-testid="highlighted_route_live_tracking_btn"
              style={{ minHeight: 40 }}
              onClick={launchSmartRideFromMapContext}
            >
              🧭 Live Tracking
            </button>
          </div>
        </div>
      );
    }

    if (selectedBuilding) {
      const b = selectedBuilding;
      const catLabel =
        b.category === "business"
          ? fil
            ? "NEGOSYO"
            : "BUSINESS"
          : b.category === "house"
            ? fil
              ? "BAHAY"
              : "HOUSE"
            : b.category === "civic"
              ? fil
                ? "PAMPUBLIKO"
                : "CIVIC & LANDMARK"
              : fil
                ? "GUSALI"
                : "BUILDING";
      return (
        <div className="moryon-card pad-12 stack-8" data-map-dismissible="true">
          <div className="card-sticky-head row-between" style={{ gap: 6, alignItems: "flex-start" }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="label-xs" style={{ color: "var(--primary)" }}>
                {catLabel} · 3D MODEL
              </div>
              <div className="title-md">{b.name}</div>
              <div className="body-sm">
                {b.subType} · {b.levels} fl · {Math.max(1, Math.round(b.areaSqM))} m²
              </div>
            </div>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close building preview"
              onClick={() => setSelectedBuilding(null)}
            >
              ✕
            </button>
          </div>
          <div className="row">
            <button
              className="crimson-btn"
              type="button"
              style={{ minHeight: 44 }}
              onClick={() => setActiveModal({ type: "building_3d", building: b })}
            >
              {fil ? "Buksan ang 3D Model" : "Inspect 3D Model"}
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 44, width: "auto", padding: "0 14px" }}
              onClick={() => planAndFocusTrip(originPoint, { name: b.name, lat: b.centerLat, lng: b.centerLng })}
            >
              {fil ? "Ruta" : "Directions"}
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 44, width: "auto", padding: "0 12px", borderColor: "var(--primary)", color: "var(--primary)" }}
              onClick={() => {
                const built = validateAndBuildDestination({
                  id: b.id,
                  name: b.name,
                  municipality: "Boac",
                  lat: b.centerLat,
                  lng: b.centerLng,
                  sourceKind: "place",
                  sourceLabel: `${b.subType} Building`
                });
                openSmartRideWizard(built.valid ? built.destination : null);
              }}
            >
              🧭 Smart Ride
            </button>
          </div>
        </div>
      );
    }

    if (selectedFareRecordId) {
      const fRec = tricycleFareRecords.find((r) => r.id === selectedFareRecordId) || null;
      const fZone = fRec
        ? activeTricycleFareZones.find((z) => z.id === fRec.zoneId) || null
        : null;
      if (fRec && fZone) {
        const hasPinCoords = fRec.locationVerified && hasRecordCoordinates(fRec);
        const fLat = hasPinCoords ? (fRec.latitude as number) : null;
        const fLng = hasPinCoords ? (fRec.longitude as number) : null;
        const dirInfo = hasPinCoords
          ? getDirectionalRouteInfo(
              fZone.id,
              fRec,
              tricycleFareRecords.filter((r) => r.zoneId === fZone.id)
            )
          : null;
        return (
          <div className="moryon-card pad-12 stack-8" data-testid="map_selected_fare_card" data-map-dismissible="true">
            <div className="card-sticky-head row-between" style={{ gap: 6, alignItems: "flex-start" }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 5, flexWrap: "wrap", marginBottom: 3 }}>
                  <span className="mode-badge tricycle">🛺 {fZone.name}</span>
                  <span className="status-pill verified">
                    {hasPinCoords ? "OFFICIAL FARE · MAP PIN" : "OFFICIAL MTRB FARE"}
                  </span>
                  {fZone.origin ? (
                    <span className="status-pill" style={{ background: "rgba(29,78,216,0.14)", color: "#1d4ed8" }}>
                      ★ ORIGIN: {fZone.origin.name.toUpperCase()}
                    </span>
                  ) : dirInfo ? (
                    <span
                      className="status-pill"
                      style={{
                        background: dirInfo.isReturn
                          ? "rgba(15,118,110,0.14)"
                          : "rgba(179,18,44,0.14)",
                        color: dirInfo.isReturn ? "#0f766e" : "#b3122c"
                      }}
                    >
                      ⇄ {dirInfo.directionTag}
                    </span>
                  ) : null}
                </div>
                <div className="title-md" style={{ fontSize: "0.92rem" }}>DESTINATION: {fRec.destination}</div>
                <div className="body-sm">
                  {formatPublicRecordCoordLabel(fRec)}
                  {hasPinCoords && fRec.coordinateSource ? ` · ${fRec.coordinateSource}` : ""}
                </div>
              </div>
              <button
                type="button"
                className="card-close-btn"
                aria-label="Close fare card"
                onClick={() => setSelectedFareRecordId(null)}
              >
                ✕
              </button>
            </div>

            <div className="tfm-map-popup-fares">
              <div className="tfm-map-fare-box">
                <span className="tfm-map-fare-lbl">REGULAR FARE:</span>
                <strong className="tfm-map-fare-val reg">{formatMatrixPeso(fRec.regularFare)}</strong>
              </div>
              <div className="tfm-map-fare-box">
                <span className="tfm-map-fare-lbl">SENIOR CITIZEN/PWD STUDENT FARE:</span>
                <strong className="tfm-map-fare-val disc">{formatMatrixPeso(fRec.discountedFare)}</strong>
              </div>
            </div>

            <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="tfm-map-noid-badge">NO I.D NO DISCOUNT</span>
              <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Official Zone Matrix
              </span>
            </div>

            <div className="tfm-map-popup-capacity" data-testid="map_selected_fare_capacity">
              <span aria-hidden="true">👥</span>
              <span>{fZone.passengerCapacityNotice || OFFICIAL_MAX_CAPACITY_LABEL}</span>
            </div>

            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {fLat !== null && fLng !== null ? (
                <>
                  <button
                    className="crimson-btn"
                    type="button"
                    style={{ minHeight: 40, flex: 1 }}
                    onClick={() =>
                      planAndFocusTrip(originPoint, {
                        name: fRec.destination,
                        lat: fLat,
                        lng: fLng
                      })
                    }
                  >
                    {fil ? "Ruta Papunta" : "Navigate Here"}
                  </button>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ minHeight: 40, width: "auto", padding: "0 12px", borderColor: "var(--primary)", color: "var(--primary)" }}
                    onClick={() => {
                      const built = validateAndBuildDestination({
                        id: fRec.id,
                        name: fRec.destination,
                        municipality: fZone.municipality || "Boac",
                        lat: fLat,
                        lng: fLng,
                        sourceKind: "fare_record",
                        fareRecordId: fRec.id,
                        fareZoneId: fZone.id,
                        sourceLabel: fZone.name
                      });
                      openSmartRideWizard(built.valid ? built.destination : null);
                    }}
                  >
                    🧭 Smart Ride
                  </button>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ minHeight: 40, width: "auto", padding: "0 12px" }}
                    onClick={() => flyToExact(fLat, fLng, Math.max(camera.zoom, 15.2))}
                  >
                    {fil ? "I-zoom" : "View"}
                  </button>
                </>
              ) : null}
              <button
                className="outline-btn"
                type="button"
                style={{ minHeight: 40, width: fLat === null ? "100%" : "auto", padding: "0 12px" }}
                onClick={() => openTricycleZonePortal(fZone.id)}
              >
                {fZone.name} Matrix
              </button>
              {dirInfo?.reverseRecord && hasRecordCoordinates(dirInfo.reverseRecord) ? (
                <button
                  className="outline-btn"
                  type="button"
                  data-testid="map_selected_fare_reverse_btn"
                  style={{ minHeight: 40, width: "100%", padding: "0 12px" }}
                  onClick={() => {
                    const rev = dirInfo.reverseRecord!;
                    setSelectedFareRecordId(rev.id);
                    flyToExact(
                      rev.latitude as number,
                      rev.longitude as number,
                      Math.max(camera.zoom, 14.8)
                    );
                  }}
                >
                  ⇄ {dirInfo.reverseRecord.destination} ({formatMatrixPeso(dirInfo.reverseRecord.regularFare)})
                </button>
              ) : null}
            </div>
          </div>
        );
      }
    }

    if (selectedPlace) {
      const pl = selectedPlace;
      const cat = getPlaceCategoryDef(pl.category);
      const isVerified = pl.verificationStatus === "verified";
      const matchedFare = findMatchingFareRecordForPoint(
        tricycleFareRecords,
        activeTricycleFareZones,
        pl.lat,
        pl.lng,
        0.45
      );
      return (
        <div className="moryon-card pad-12 stack-8" data-map-dismissible="true">
          <div className="card-sticky-head row-between" style={{ gap: 6, alignItems: "flex-start" }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 5, flexWrap: "wrap", marginBottom: 3 }}>
                <span className="label-xs" style={{ color: cat.color }}>
                  {cat.icon} {fil ? cat.titleFil : cat.titleEn}
                </span>
                <span className={`status-pill ${isVerified ? "verified" : "draft"}`}>
                  {placeStatusLabel(pl.verificationStatus)}
                </span>
              </div>
              <div className="title-md" style={{ fontSize: "0.94rem" }}>{pl.name}</div>
              <div className="body-sm">{pl.address || `${pl.municipality || "Marinduque"}, Marinduque`}</div>
            </div>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close place preview"
              onClick={() => setSelectedPlace(null)}
            >
              ✕
            </button>
          </div>
          {matchedFare ? (
            <div
              className="stack-6"
              data-testid="map_place_matched_fare"
              style={{
                borderRadius: 10,
                background: "var(--surface-2)",
                border: "1px solid var(--line)",
                padding: "8px 10px"
              }}
            >
              <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="label-xs" style={{ color: "var(--primary)" }}>
                  🛺 {matchedFare.zone.name}
                  {matchedFare.zone.origin ? ` (From ${matchedFare.zone.origin.name})` : ""} ·{" "}
                  {matchedFare.record.destination}
                </span>
                <span className="tfm-map-noid-badge">NO I.D NO DISCOUNT</span>
              </div>
              <div className="tfm-map-popup-fares">
                <div className="tfm-map-fare-box" style={{ background: "var(--surface)" }}>
                  <span className="tfm-map-fare-lbl">REGULAR FARE:</span>
                  <strong className="tfm-map-fare-val reg">
                    {formatMatrixPeso(matchedFare.record.regularFare)}
                  </strong>
                </div>
                <div className="tfm-map-fare-box" style={{ background: "var(--surface)" }}>
                  <span className="tfm-map-fare-lbl">SENIOR CITIZEN/PWD STUDENT FARE:</span>
                  <strong className="tfm-map-fare-val disc">
                    {formatMatrixPeso(matchedFare.record.discountedFare)}
                  </strong>
                </div>
              </div>
              <div className="tfm-map-popup-capacity" style={{ fontSize: "0.66rem", padding: "3px 8px" }}>
                <span aria-hidden="true">👥</span>
                <span>{matchedFare.zone.passengerCapacityNotice || OFFICIAL_MAX_CAPACITY_LABEL}</span>
              </div>
              <button
                type="button"
                className="outline-btn"
                style={{ minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                onClick={() => openTricycleZonePortal(matchedFare.zone.id)}
              >
                Open {matchedFare.zone.name} Fare Matrix
              </button>
            </div>
          ) : null}
          <div className="body-sm" style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {pl.subCategory ? <span>• {pl.subCategory}</span> : null}
            <span>
              • {pl.lat.toFixed(5)}° N, {pl.lng.toFixed(5)}° E
            </span>
            {pl.openingHours ? <span>• 🕒 {pl.openingHours}</span> : null}
            {pl.contactPhone ? <span>• ☎ {pl.contactPhone}</span> : null}
          </div>
          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Source: {pl.source || "OpenStreetMap"} · {pl.lastVerifiedDate || "Not Yet Verified"}
          </div>
          <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
            <button
              className="crimson-btn"
              type="button"
              style={{ minHeight: 40, flex: 1 }}
              onClick={() => planAndFocusTrip(originPoint, { name: pl.name, lat: pl.lat, lng: pl.lng })}
            >
              {fil ? "Ruta Papunta" : "Navigate Here"}
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40, width: "auto", padding: "0 11px", borderColor: "var(--primary)", color: "var(--primary)" }}
              onClick={() => {
                const built = validateAndBuildDestination({
                  id: pl.id,
                  name: pl.name,
                  municipality: pl.municipality || "Boac",
                  barangay: pl.barangay,
                  lat: pl.lat,
                  lng: pl.lng,
                  sourceKind: "place",
                  placeId: pl.id,
                  sourceLabel: pl.subCategory || "Map Place"
                });
                openSmartRideWizard(built.valid ? built.destination : null);
              }}
            >
              🧭 Smart Ride
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40, width: "auto", padding: "0 11px" }}
              onClick={() => flyToExact(pl.lat, pl.lng, Math.max(camera.zoom, 15.8))}
            >
              {fil ? "I-zoom" : "View"}
            </button>
            <button
              className="outline-btn"
              type="button"
              title={fil ? "Kopyahin ang GPS coordinate" : "Copy GPS coordinates"}
              aria-label="Copy GPS coordinates"
              style={{ minHeight: 40, width: "auto", padding: "0 10px" }}
              onClick={() => shareTextOrCopy(`${pl.lat.toFixed(6)}, ${pl.lng.toFixed(6)}`, pl.name)}
            >
              📋
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40, width: "auto", padding: "0 11px" }}
              onClick={() =>
                addSavedPlace({
                  label: pl.name,
                  name: pl.address || `${pl.municipality}, Marinduque`,
                  lat: pl.lat,
                  lng: pl.lng
                })
              }
            >
              ★ Save
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40, width: "auto", padding: "0 11px" }}
              onClick={() =>
                shareTextOrCopy(
                  `${pl.name} (${pl.municipality || "Marinduque"}) · ${pl.lat.toFixed(5)}, ${pl.lng.toFixed(5)}`,
                  pl.name
                )
              }
            >
              ↗
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40, width: "auto", padding: "0 11px" }}
              onClick={() => setActiveModal({ type: "place_correction", place: pl })}
            >
              ⚑ {fil ? "I-report" : "Report"}
            </button>
          </div>
        </div>
      );
    }

    if (selectedStop) {
      const serving = mergedRoutes.filter((r) => (r.stopIds || []).includes(selectedStop.id));
      return (
        <div className="moryon-card pad-12 stack-8" data-map-dismissible="true">
          <div className="card-sticky-head row-between" style={{ gap: 6, alignItems: "flex-start" }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="title-md">{selectedStop.name}</div>
              <div className="body-sm">
                {selectedStop.barangay || "Marinduque"} · {serving.length} Jeepney route
                {serving.length === 1 ? "" : "s"}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                {formatCoordPair(selectedStop.lat, selectedStop.lng, 5)}
              </div>
            </div>
            <button
              type="button"
              className="card-close-btn"
              aria-label="Close stop preview"
              onClick={() => setSelectedStop(null)}
            >
              ✕
            </button>
          </div>
          {serving.length > 0 && (
            <div className="chip-wrap">
              {serving.map((r) => (
                <span key={r.id} className="route-pill" style={{ background: r.color }}>
                  {r.code}
                </span>
              ))}
            </div>
          )}
          <div className="row">
            <button
              className="crimson-btn"
              type="button"
              style={{ minHeight: 42 }}
              onClick={() =>
                planAndFocusTrip(originPoint, {
                  name: selectedStop.name,
                  lat: selectedStop.lat,
                  lng: selectedStop.lng
                })
              }
            >
              Directions here
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 42, width: "auto", padding: "0 12px", borderColor: "var(--primary)", color: "var(--primary)" }}
              onClick={() => {
                const built = validateAndBuildDestination({
                  id: selectedStop.id,
                  name: selectedStop.name,
                  municipality: selectedStop.barangay || "Boac",
                  lat: selectedStop.lat,
                  lng: selectedStop.lng,
                  sourceKind: "stop",
                  stopId: selectedStop.id,
                  sourceLabel: "Transport Stop"
                });
                openSmartRideWizard(built.valid ? built.destination : null);
              }}
            >
              🧭 Smart Ride
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 42, width: "auto", padding: "0 12px" }}
              onClick={() =>
                shareTextOrCopy(
                  `${selectedStop.name} (${selectedStop.barangay || "Marinduque"}) · ${selectedStop.lat.toFixed(5)}, ${selectedStop.lng.toFixed(5)}`,
                  selectedStop.name
                )
              }
            >
              ↗ Share
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 42, width: "auto", padding: "0 12px" }}
              onClick={() =>
                addSavedPlace({
                  label: selectedStop.name,
                  name: selectedStop.barangay || selectedStop.name,
                  lat: selectedStop.lat,
                  lng: selectedStop.lng
                })
              }
            >
              Save
            </button>
          </div>
        </div>
      );
    }

    if (!isMapFullscreen && !smartRideSession && !pendingSmartRideCheckpoint) {
      return (
        <div
          className="moryon-card row-between"
          style={{ padding: "8px 10px", cursor: "pointer", gap: 10 }}
          onClick={() => setActiveModal({ type: "trip_planner" })}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "linear-gradient(135deg,var(--primary-bright),var(--primary))",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              fontSize: "0.95rem"
            }}
          >
            📍
          </div>
          <div
            className="grow title-sm"
            style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            {fil ? "Magplano ng biyahe" : "Where are you headed?"}
          </div>
          <span
            style={{
              background: "var(--primary-soft)",
              color: "var(--primary)",
              borderRadius: 10,
              padding: "6px 11px",
              fontSize: "0.78rem",
              fontWeight: 800,
              whiteSpace: "nowrap"
            }}
          >
            {fil ? "Hanapin" : "Plan"}
          </span>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="map-container">
      <MapErrorBoundary onReset={retryNetworkTiles}>
        <MarinduqueMapCanvas
          userDisplayOverride={kalmanUserOverride}
          showRawUserMarker={showRawCoords}
          focusedFareZoneId={focusedFareZoneId}
          liveCameraRef={liveCameraRef}
          nightFactorOverride={previewNightFactorOverride}
        />
      </MapErrorBoundary>

      <EnvAnimationEngine
        environment={effectiveCoordinatedEnv}
        current={wxCur}
        enabled={Boolean(envPreviewId) || weatherLayers.animatedEffects}
        showWindFlow={
          envPreviewId === "wind" ||
          envPreviewId === "thunderstorm" ||
          weatherLayers.windDirection ||
          weatherLayers.windSpeed
        }
        visible={!subScreen && tab === "map"}
        effectiveIsNight={activeEnvPreviewItem?.useNightMapBackdrop ? true : isNightActive}
        morningAtmosphere={effectiveCoordinatedEnv.morning}
        reducedMotionOverride={envPreviewId ? false : effectiveReducedMotion}
        municipalityBoundaries={municipalityBoundaries}
        lightNodes={ambientLightNodes}
        nightLightsEnabled={
          envPreviewId === "night_lights" ? true : nightPrefs.lightingEnabled
        }
        liveCameraRef={liveCameraRef}
        fallbackCamera={envFallbackCamera}
        intensityScale={envIntensityScale}
      />

      {activeEnvPreviewItem && (
        <div
          data-testid="env_preview_floating_bar"
          data-map-dismissible="true"
          className="env-map-preview-bar"
          style={{ bottom: isMapFullscreen ? 14 : 74 }}
        >
          {envPreviewTour && (
            <div className="effects-tour-track" aria-hidden="true">
              <div
                key={`${activeEnvPreviewItem.id}-${envTourSpeed}`}
                className={`effects-tour-fill tour-${envTourSpeed}`}
              />
            </div>
          )}
          <div className="row-between" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 7, minWidth: 0 }}>
              <span style={{ fontSize: "1.05rem", flexShrink: 0 }} aria-hidden="true">
                {activeEnvPreviewItem.icon}
              </span>
              <div style={{ minWidth: 0 }}>
                <div
                  className="title-sm"
                  style={{
                    fontSize: "0.82rem",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  {activeEnvPreviewItem.code}.{" "}
                  {fil ? activeEnvPreviewItem.labelFil : activeEnvPreviewItem.labelEn}
                </div>
                <div
                  className="label-xs"
                  style={{
                    color: "var(--ink-soft)",
                    fontVariantNumeric: "tabular-nums"
                  }}
                >
                  {fil ? "Preview" : "Sample Preview"} ·{" "}
                  {String(
                    Math.max(
                      1,
                      ENV_ANIMATION_CATALOG.findIndex((c) => c.id === activeEnvPreviewItem.id) + 1
                    )
                  ).padStart(2, "0")}
                  /12
                </div>
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
              <div className="effects-comfort-group" role="group" aria-label="Effect comfort level">
                {(
                  [
                    ["gentle", fil ? "Banayad" : "Soft"],
                    ["balanced", fil ? "Sakto" : "Mid"],
                    ["vivid", fil ? "Linaw" : "Vivid"]
                  ] as readonly [EnvAnimationIntensity, string][]
                ).map(([lvl, label]) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`effects-comfort-btn${envIntensity === lvl ? " active" : ""}`}
                    style={{ minHeight: 24, padding: "0 7px", fontSize: "0.66rem" }}
                    onClick={() => setEnvIntensity(lvl)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="card-close-btn"
                data-testid="env_preview_exit_btn"
                aria-label="Exit animation preview"
                title={fil ? "Isara ang preview (Balik sa Auto)" : "Exit preview (Return to Auto)"}
                onClick={stopEnvPreview}
              >
                ✕
              </button>
            </div>
          </div>
          <div className="body-sm" style={{ fontSize: "0.71rem", lineHeight: 1.32, color: "var(--ink-soft)" }}>
            {fil ? activeEnvPreviewItem.autoRuleFil : activeEnvPreviewItem.autoRuleEn}
          </div>
          <div className="row" style={{ gap: 5 }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={() => stepEnvPreview(-1)}
            >
              ‹ {fil ? "Bago" : "Prev"}
            </button>
            <button
              type="button"
              className={envPreviewTour ? "crimson-btn grow" : "outline-btn grow"}
              style={{ minHeight: 32, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={() => setEnvPreviewTour(!envPreviewTour)}
            >
              {envPreviewTour ? "⏸ Pause Tour" : "▶ Auto Tour"}
            </button>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={() => stepEnvPreview(1)}
            >
              {fil ? "Sunod" : "Next"} ›
            </button>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 9px", fontSize: "0.72rem" }}
              onClick={() => openSubScreen("heat_effects_portal")}
            >
              🎛️ {fil ? "Studio" : "Studio"}
            </button>
            <button
              type="button"
              className="outline-btn danger"
              style={{ width: "auto", minHeight: 32, padding: "0 9px", fontSize: "0.72rem" }}
              onClick={stopEnvPreview}
            >
              {fil ? "Auto" : "Exit"}
            </button>
          </div>
        </div>
      )}

      {isPickingOnMap && (
        <div className="pin-crosshair-wrap">
          <span className="pin-crosshair-pill">{fil ? "Igalaw ang mapa" : "Move map to pick"}</span>
          <span style={{ fontSize: "2rem", filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.35))" }}>📍</span>
        </div>
      )}

      {isMapFullscreen ? (
        <div className="map-fullscreen-bar">
          <button
            className="exit-fs-pill"
            type="button"
            aria-label="Exit full screen map"
            onClick={() => setIsMapFullscreen(false)}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
            </svg>
            <span>{fil ? "Ibalik" : "Exit Fullscreen"}</span>
          </button>
          {is3DMode && (
            <span className="fs-3d-badge">
              {camera.zoom < 14.8
                ? "3D · Zoom in"
                : isLoadingBuildings
                  ? "3D · Loading..."
                  : `3D · ${filteredBuildings.length}`}
            </span>
          )}
        </div>
      ) : (
        <div className="map-top-chrome">
          <div className="map-header-row">
            <img className="brand-badge" src="/moryongo_badge.jpg" alt="MoryonGo" style={{ width: 28, height: 28 }} />
            <div className="wordmark" style={{ fontSize: "0.92rem" }}>
              <span>MORYON</span>
              <span className="go">GO</span>
            </div>
            <div className="v-divider" />
            <div
              className="greeting-col"
              style={{ cursor: "pointer" }}
              title="View Marinduque weather & commute advisory"
              onClick={() => setActiveModal({ type: "weather" })}
            >
              <div className="greeting-title">{getGreeting(prefs.language)}</div>
              <div className="greeting-sub">{weatherStr}</div>
            </div>
            <button
              className={`circle-btn nv-toggle-btn${isNightActive ? " is-night" : ""}${
                nightPrefs.mode === "auto" && morningState.isActive
                  ? " is-sunrise"
                  : isNightTransitioning
                    ? " is-twilight"
                    : ""
              }`}
              type="button"
              data-testid="map_night_vision_toggle"
              title={
                nightPrefs.mode === "auto" && morningState.isActive
                  ? fil
                    ? `${describeMorningStage(morningState.stage, true)} · Pagsikat ${morningState.activeSunriseLabelPht} PHT (${morningState.activeMunicipality}) · Pindutin para palitan`
                    : `${describeMorningStage(morningState.stage, false)} · Sunrise ${morningState.activeSunriseLabelPht} PHT (${morningState.activeMunicipality}) · Tap to switch Auto / Night / Day`
                  : fil
                    ? `Night Vision: ${nightPrefs.mode.toUpperCase()} · Pagsikat ${solarState.sunriseLabelPht} · Paglubog ${solarState.sunsetLabelPht} PHT (Pindutin para palitan)`
                    : `Night Vision: ${nightPrefs.mode.toUpperCase()} · Sunrise ${solarState.sunriseLabelPht} · Sunset ${solarState.sunsetLabelPht} PHT (Tap to switch Auto / Night / Day)`
              }
              aria-label={
                fil
                  ? `Palitan ang Night Vision mode (kasalukuyan: ${nightPrefs.mode})`
                  : `Switch Night Vision mode (current: ${nightPrefs.mode})`
              }
              onClick={cycleNightMode}
            >
              <span className="nv-toggle-glyph" aria-hidden="true">
                {nightPrefs.mode === "day"
                  ? "☀️"
                  : nightPrefs.mode === "night"
                    ? "🌙"
                    : morningState.isActive
                      ? "🌅"
                      : isNightTransitioning
                        ? "🌇"
                        : isNightActive
                          ? "🌙"
                          : "🌤️"}
              </span>
              <span className="nv-toggle-tag">
                {nightPrefs.mode === "auto" ? "A" : nightPrefs.mode === "night" ? "N" : "D"}
              </span>
            </button>
            <button
              className="circle-btn"
              type="button"
              title="Map type & layers"
              aria-label="Map type and layers"
              onClick={() => setActiveModal({ type: "map_layers" })}
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                <path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z" />
              </svg>
            </button>
            <button
              className="circle-btn avatar"
              type="button"
              data-testid="map_account_avatar_btn"
              title={
                authUser
                  ? `${authProfile?.displayName || authUser.email} · Account`
                  : fil
                    ? "Mag-sign in (Google)"
                    : "Sign in (Google)"
              }
              aria-label={authUser ? "Account settings" : "Sign in"}
              style={{
                position: "relative",
                padding: activeMapAvatarSrc && !mapAvatarFailed ? 0 : undefined,
                overflow: "visible",
                border: authUser ? "2px solid #10b981" : undefined
              }}
              onClick={() => setActiveModal({ type: "auth" })}
            >
              {activeMapAvatarSrc && !mapAvatarFailed ? (
                <img
                  src={activeMapAvatarSrc}
                  alt={authProfile?.displayName || "Account avatar"}
                  referrerPolicy={authProfile?.avatarDataUrl ? undefined : "no-referrer"}
                  onError={() => setMapAvatarFailed(true)}
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: "50%",
                    objectFit: "cover",
                    display: "block"
                  }}
                />
              ) : authUser ? (
                (authProfile?.displayName || authUser.email || "M").slice(0, 1).toUpperCase()
              ) : driverProfile ? (
                driverProfile.driverName.slice(0, 1).toUpperCase()
              ) : (
                "M"
              )}
              {authUser && (
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    right: -1,
                    bottom: -1,
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    background: "#10b981",
                    border: "1.5px solid #ffffff"
                  }}
                />
              )}
            </button>
          </div>

          <div ref={searchBoxRef} className="search-wrap">
            <div className={`map-search-bar${isSearchFocused ? " focused" : ""}`}>
              <span style={{ color: "var(--ink-soft)", flexShrink: 0 }} aria-hidden="true">
                🔍
              </span>
              <input
                ref={searchInputRef}
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                aria-label={
                  fil
                    ? "Maghanap ng pamasahe, destinasyon, barangay, o GPS coordinate"
                    : "Search fare destination, barangay, place, or GPS coordinate"
                }
                placeholder={
                  fil
                    ? "Maghanap ng pamasahe, barangay, lugar, o GPS"
                    : "Search destination, fare, barangay, or lat, lng"
                }
                value={mapSearch}
                onFocus={() => setIsSearchFocused(true)}
                onChange={(e) => {
                  setMapSearch(e.target.value);
                  setIsSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setIsSearchFocused(false);
                    searchInputRef.current?.blur();
                  } else if (e.key === "ArrowDown" && visibleHits.length > 0) {
                    e.preventDefault();
                    setActiveHitIndex((i) => (i + 1) % visibleHits.length);
                  } else if (e.key === "ArrowUp" && visibleHits.length > 0) {
                    e.preventDefault();
                    setActiveHitIndex((i) => (i - 1 + visibleHits.length) % visibleHits.length);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const picked = visibleHits[activeHitIndex] || visibleHits[0];
                    if (picked) {
                      selectSearchHit(picked);
                    } else if (mapSearch.trim().length >= 3 && !isOffline) {
                      void triggerOnlineSearch(mapSearch);
                    }
                  }
                }}
              />
              {isSearchingOnline && <span className="search-spinner" aria-label="Searching online" />}
              {mapSearch ? (
                <button
                  type="button"
                  className="card-close-btn"
                  aria-label={fil ? "Burahin ang hinahanap" : "Clear search"}
                  style={{ width: 28, height: 28, minWidth: 28, minHeight: 28, fontSize: "0.78rem" }}
                  onClick={() => {
                    setMapSearch("");
                    setOnlineHits([]);
                    setSearchFilter("all");
                    searchInputRef.current?.focus();
                  }}
                >
                  ✕
                </button>
              ) : (
                <span className="layer-tag">{layerTag}</span>
              )}
            </div>

            {showSearchDropdown && (
              <div className="search-dropdown" role="listbox" data-map-dismissible="true">
                <div className="search-dropdown-head">
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {mapSearch.trim() === ""
                      ? fil
                        ? "MAGHANAP SA MARINDUQUE"
                        : "SEARCH MARINDUQUE"
                      : fil
                        ? "RESULTA NG PAGHAHANAP"
                        : "SEARCH RESULTS"}
                  </span>
                  <button
                    type="button"
                    className="search-close-pill"
                    aria-label="Close search"
                    onClick={() => {
                      setIsSearchFocused(false);
                      setMapSearch("");
                      setOnlineHits([]);
                      setSearchFilter("all");
                      searchInputRef.current?.blur();
                    }}
                  >
                    ✕ {fil ? "Isara" : "Cancel"}
                  </button>
                </div>
                {mapSearch.trim() === "" ? (
                  <div className="search-empty-section">
                    {recentSearches.length > 0 && (
                      <div className="stack-4">
                        <div className="row-between" style={{ padding: "2px 2px 4px" }}>
                          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                            {fil ? "HULING HINANAP" : "RECENT SEARCHES"}
                          </span>
                          <button
                            type="button"
                            className="search-clear-link"
                            onClick={() => {
                              setRecentSearches([]);
                              saveRecentSearches([]);
                            }}
                          >
                            {fil ? "Burahin" : "Clear"}
                          </button>
                        </div>
                        {recentSearches.map((rs) => (
                          <button
                            key={rs.id}
                            className="search-hit compact"
                            type="button"
                            onClick={() =>
                              selectSearchHit({
                                kind: rs.kind,
                                id: rs.id,
                                title: rs.title,
                                subtitle: rs.subtitle,
                                icon: rs.icon,
                                lat: rs.lat,
                                lng: rs.lng,
                                municipality: rs.municipality,
                                barangay: rs.barangay,
                                sourceLabel: rs.sourceLabel || "Verified",
                                fareRecordId: rs.fareRecordId,
                                fareZoneId: rs.fareZoneId,
                                isVerifiedCoord: true,
                                score: 100
                              })
                            }
                          >
                            <span className="search-hit-icon">{rs.icon}</span>
                            <div className="grow" style={{ minWidth: 0 }}>
                              <div className="title-sm" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {rs.title}
                              </div>
                              <div className="search-hit-meta">
                                <span className="body-sm">{rs.municipality || "Marinduque"}</span>
                                <span className="search-coord-tag">{formatCoordPair(rs.lat, rs.lng, 4)}</span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="stack-4" style={{ marginTop: recentSearches.length > 0 ? 10 : 0 }}>
                      <span className="label-xs" style={{ color: "var(--ink-soft)", paddingLeft: 2 }}>
                        {fil ? "6 BAYAN NG MARINDUQUE (218 BARANGAY)" : "6 MUNICIPALITIES (218 VERIFIED BARANGAYS)"}
                      </span>
                      <div className="search-muni-grid">
                        {MUNI_CENTERS.map(([mName, mLat, mLng]) => (
                          <button
                            key={mName}
                            type="button"
                            className="search-muni-chip"
                            onClick={() =>
                              selectSearchHit({
                                kind: "municipality",
                                id: `muni_${mName.toLowerCase()}`,
                                title: mName,
                                subtitle: "Municipality · Marinduque",
                                icon: "🏛️",
                                lat: mLat,
                                lng: mLng,
                                municipality: mName,
                                sourceLabel: "Verified",
                                isVerifiedCoord: true,
                                score: 120
                              })
                            }
                          >
                            <span>🏛️</span>
                            <span>{mName}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeTricycleFareZones.length > 0 && (
                      <div className="stack-4" style={{ marginTop: 10 }}>
                        <span className="label-xs" style={{ color: "var(--ink-soft)", paddingLeft: 2 }}>
                          {fil
                            ? "BOAC TRICYCLE FARE ZONES (DIREKTA SA MAPA)"
                            : "BOAC TRICYCLE FARE ZONES (VIEW DIRECTLY ON MAP)"}
                        </span>
                        <div className="search-muni-grid">
                          {activeTricycleFareZones.map((zone) => {
                            const isZoneActive = focusedFareZoneId === zone.id;
                            const shortName = zone.name.replace(/\s+ZONE$/i, "");
                            return (
                              <button
                                key={zone.id}
                                type="button"
                                className="search-muni-chip"
                                style={
                                  isZoneActive
                                    ? {
                                        borderColor: "var(--primary)",
                                        background: "var(--primary-soft)",
                                        color: "var(--primary)",
                                        fontWeight: 700
                                      }
                                    : undefined
                                }
                                onClick={() => {
                                  setFollowUserLocation(false);
                                  setIsSearchFocused(false);
                                  searchInputRef.current?.blur();
                                  if (mapLayers.tricycle_fare_pins === false) {
                                    setMapLayerEnabled("tricycle_fare_pins", true);
                                  }
                                  setSelectedPlace(null);
                                  setSelectedStop(null);
                                  setSelectedBuilding(null);
                                  setSelectedFareRecordId(null);
                                  setFocusedFareZoneId(zone.id);
                                  const vp = computeZoneMapViewport(
                                    tricycleFareRecords,
                                    zone.id,
                                    zone.origin
                                  );
                                  flyToExact(vp.lat, vp.lng, Math.max(vp.zoom, 13.0));
                                }}
                              >
                                <span>🛺</span>
                                <span>{shortName}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="search-tip-line">
                      {fil
                        ? 'Tip: I-type ang kahit anong destinasyon sa Boac (hal. "Maybo", "Malbog", "Cawit", "Mansiwat") o GPS "13.4483, 121.8418".'
                        : 'Tip: Type any Boac fare destination (e.g., "Maybo", "Malbog", "Cawit", "Mansiwat"), landmark, or "13.4483, 121.8418".'}
                    </div>
                  </div>
                ) : (
                  <>
                    {!parseCoordinateQuery(mapSearch.trim()) && (
                      <div className="search-filter-row">
                        {(
                          [
                            ["all", fil ? "Lahat" : "All", filterCounts.all],
                            ["fare", fil ? "Pamasahe" : "Fares", filterCounts.fare],
                            ["barangay", fil ? "Barangay" : "Barangays", filterCounts.barangay],
                            ["place", fil ? "Lugar" : "Places", filterCounts.place],
                            ["stop", fil ? "Himpilan" : "Stops", filterCounts.stop],
                            ["online", "OSM", filterCounts.online]
                          ] as const
                        ).map(([key, label, count]) => (
                          <button
                            key={key}
                            type="button"
                            className={`search-filter-chip${searchFilter === key ? " active" : ""}`}
                            onClick={() => setSearchFilter(key)}
                          >
                            <span>{label}</span>
                            {count > 0 && <span className="search-filter-count">{count}</span>}
                          </button>
                        ))}
                      </div>
                    )}

                    {visibleHits.length > 0 ? (
                      visibleHits.map((h, idx) => {
                        const badgeClass =
                          h.kind === "coordinate"
                            ? "gps"
                            : h.kind === "online"
                              ? "online"
                              : h.isVerifiedCoord
                                ? "verified"
                                : "osm";
                        const badgeText =
                          h.kind === "coordinate"
                            ? "Exact GPS"
                            : h.kind === "online"
                              ? "OSM Live"
                              : h.sourceLabel || (h.isVerifiedCoord ? "Verified" : "Directory");
                        return (
                          <button
                            key={h.id}
                            className={`search-hit${idx === activeHitIndex ? " active" : ""}`}
                            type="button"
                            role="option"
                            aria-selected={idx === activeHitIndex}
                            onMouseEnter={() => setActiveHitIndex(idx)}
                            onClick={() => selectSearchHit(h)}
                          >
                            <span className="search-hit-icon">{h.icon || "📍"}</span>
                            <div className="grow" style={{ minWidth: 0 }}>
                              <div className="row-between" style={{ gap: 6 }}>
                                <span
                                  className="title-sm"
                                  style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                                >
                                  {h.title}
                                </span>
                                {h.kind !== "category" && (
                                  <span className={`search-source-badge ${badgeClass}`}>{badgeText}</span>
                                )}
                              </div>
                              <div className="search-hit-meta">
                                <span
                                  className="body-sm"
                                  style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                                >
                                  {h.subtitle}
                                </span>
                                {typeof h.lat === "number" && typeof h.lng === "number" && h.kind !== "coordinate" ? (
                                  <span className="search-coord-tag">{formatCoordPair(h.lat, h.lng, 4)}</span>
                                ) : h.kind === "fare" ? (
                                  <span className="search-coord-tag">Official Fare List</span>
                                ) : null}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    ) : isSearchingOnline ? (
                      <div className="pad-12 row" style={{ gap: 10 }}>
                        <span className="search-spinner" />
                        <span className="body-sm">
                          {fil ? "Naghahanap sa live OpenStreetMap Marinduque…" : "Searching live OpenStreetMap across Marinduque…"}
                        </span>
                      </div>
                    ) : (
                      <div className="pad-12 stack-8">
                        <div className="title-sm">
                          {fil ? "Walang nahanap na lugar" : "No matching Marinduque locations"}
                        </div>
                        <div className="body-sm">
                          {onlineSearchError && !isOffline
                            ? fil
                              ? "Mabagal o abala ang live OSM search. Subukan ulit o i-type ang barangay / GPS coordinate (13.4483, 121.8418)."
                              : "Live OSM search is temporarily busy. Retry or try a barangay name or GPS coordinate (13.4483, 121.8418)."
                            : isOffline
                              ? fil
                                ? "Offline mode: lahat ng 218 barangay at stops ay searchable. Mag-online para sa dagdag na establishments."
                                : "Offline mode: all 218 barangays and stops are searchable locally. Go online for live OSM places."
                              : fil
                                ? "Subukan ang pangalan ng barangay o bayan, kategorya (hospital, beach, school), o GPS coordinate."
                                : "Try a barangay or town name, category (hospital, beach, school), or paste GPS coordinates."}
                        </div>
                        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                          {!isOffline && mapSearch.trim().length >= 3 && (
                            <button
                              className="outline-btn"
                              type="button"
                              style={{ minHeight: 36, width: "auto", padding: "0 12px" }}
                              onClick={() => void triggerOnlineSearch(mapSearch)}
                            >
                              🌐 {fil ? "Hanapin sa OSM" : "Search online (OSM)"}
                            </button>
                          )}
                          <button
                            className="outline-btn"
                            type="button"
                            style={{ minHeight: 36, width: "auto", padding: "0 12px" }}
                            onClick={() => loadOsmPlaces(camera.lat, camera.lng, true)}
                          >
                            {isLoadingPlaces ? "Loading…" : "Load Area POIs"}
                          </button>
                          <button
                            className="crimson-btn"
                            type="button"
                            style={{ minHeight: 36, flex: 1 }}
                            onClick={() => {
                              setIsSearchFocused(false);
                              setMapSearch("");
                              setActiveModal({ type: "places_directory" });
                            }}
                          >
                            Places Directory
                          </button>
                        </div>
                      </div>
                    )}

                    {!isOffline &&
                      mapSearch.trim().length >= 3 &&
                      !parseCoordinateQuery(mapSearch.trim()) &&
                      visibleHits.length > 0 &&
                      !isSearchingOnline &&
                      dedupedOnlineHits.length === 0 && (
                        <button
                          type="button"
                          className="search-online-footer"
                          onClick={() => void triggerOnlineSearch(mapSearch)}
                        >
                          🌐 {fil ? `Hanapin pa ang "${mapSearch.trim()}" online (OSM)` : `Search more results for "${mapSearch.trim()}" online (OSM)`}
                        </button>
                      )}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="quick-pills-row">
            <button
              className={`quick-pill${smartRideSession ? " selected" : ""}`}
              type="button"
              data-testid="map_smart_ride_quick_pill"
              style={{
                borderColor: "var(--primary)",
                background: smartRideSession ? "var(--primary)" : "var(--primary-soft)",
                color: smartRideSession ? "#ffffff" : "var(--primary)",
                fontWeight: 700
              }}
              onClick={launchSmartRideFromMapContext}
            >
              <span>🧭</span>
              <span>{smartRideSession ? "Smart Ride Active" : "Smart Ride"}</span>
            </button>
            <button
              className="quick-pill"
              type="button"
              data-testid="map_fare_calc_quick_pill"
              style={{
                borderColor: "rgba(13,148,136,0.45)",
                background: "rgba(13,148,136,0.1)",
                color: "#0f766e",
                fontWeight: 700
              }}
              onClick={() => setActiveModal({ type: "fare_calculator" })}
            >
              <span>🧮</span>
              <span>Fare Calc</span>
            </button>
            <button
              className={`quick-pill${envPreviewId ? " selected" : ""}`}
              type="button"
              data-testid="map_env_effects_quick_pill"
              style={{
                borderColor: envPreviewId ? "var(--primary)" : "rgba(124,58,237,0.4)",
                background: envPreviewId ? "var(--primary)" : "rgba(124,58,237,0.09)",
                color: envPreviewId ? "#ffffff" : "#6d28d9",
                fontWeight: 700
              }}
              onClick={() => {
                if (envPreviewId) {
                  stopEnvPreview();
                  showToast(fil ? "Bumalik sa Auto animations" : "Returned to Auto animations");
                } else {
                  setActiveModal({ type: "map_layers" });
                }
              }}
            >
              <span>{activeEnvPreviewItem ? activeEnvPreviewItem.icon : "✨"}</span>
              <span>
                {activeEnvPreviewItem
                  ? `${activeEnvPreviewItem.code} ✕`
                  : fil
                    ? "12 Effects"
                    : "Effects"}
              </span>
            </button>
            <button
              className={`quick-pill${solarPrefs.enabled ? " selected" : ""}`}
              type="button"
              data-testid="map_solar_vision_quick_pill"
              style={{
                borderColor: solarPrefs.enabled ? "#ea580c" : "rgba(245,158,11,0.48)",
                background: solarPrefs.enabled ? "#ea580c" : "rgba(254,243,199,0.55)",
                color: solarPrefs.enabled ? "#ffffff" : "#b45309",
                fontWeight: 700
              }}
              onClick={() => setSolarVisionEnabled(!solarPrefs.enabled)}
            >
              <span>☀️</span>
              <span>
                {solarPrefs.enabled
                  ? solarLoading && activeSolarSample.ghiWm2 === null
                    ? "SolarVision…"
                    : activeSolarSample.ghiWm2 !== null
                      ? `Solar ${Math.round(activeSolarSample.ghiWm2)} W/m²`
                      : activeSolarSample.condition === "night"
                        ? "Solar · Night"
                        : "SolarVision On"
                  : "SolarVision"}
              </span>
            </button>
            <button
              className={`quick-pill${heatVisionPrefs.enabled ? " selected" : ""}`}
              type="button"
              data-testid="map_heat_vision_quick_pill"
              style={{
                borderColor: heatVisionPrefs.enabled
                  ? activeHeatVisionSample.levelDef?.hexColor || "#F4511E"
                  : "rgba(244,81,30,0.45)",
                background: heatVisionPrefs.enabled
                  ? activeHeatVisionSample.levelDef?.hexColor || "#F4511E"
                  : "rgba(255,237,213,0.65)",
                color: heatVisionPrefs.enabled
                  ? activeHeatVisionSample.levelDef && activeHeatVisionSample.levelDef.level <= 2
                    ? "#0F172A"
                    : "#FFFFFF"
                  : "#B91C1C",
                fontWeight: 700
              }}
              onClick={() => setHeatVisionEnabled(!heatVisionPrefs.enabled)}
            >
              <span>🌡️</span>
              <span>
                {heatVisionPrefs.enabled
                  ? heatVisionLoading && !activeHeatVisionSample.isAvailable
                    ? "HeatVision…"
                    : activeHeatVisionSample.isAvailable && activeHeatVisionSample.activeMetricC !== null
                      ? `Heat ${activeHeatVisionSample.activeMetricC.toFixed(1)}°C`
                      : "HeatVision On"
                  : "HeatVision"}
              </span>
            </button>
            {savedShortcuts.map((pl) => (
              <button
                key={pl.id}
                className="quick-pill"
                type="button"
                style={{
                  background: "var(--leaf-soft)",
                  borderColor: "rgba(47,111,78,0.45)",
                  color: "var(--leaf)"
                }}
                onClick={() => {
                  planAndFocusTrip(originPoint, { name: pl.label || pl.name, lat: pl.lat, lng: pl.lng });
                }}
              >
                <span>
                  {pl.label.toLowerCase() === "home" ? "🏠" : pl.label.toLowerCase() === "work" ? "💼" : "📍"}
                </span>
                <span>{pl.label || pl.name}</span>
              </button>
            ))}

            {!savedPlaces.some((p) => (p.label || "").toLowerCase() === "home") && (
              <button
                className="quick-pill"
                type="button"
                style={{ borderColor: "rgba(47,111,78,0.45)", color: "var(--leaf)" }}
                onClick={() => startMapPinPicker("Home")}
              >
                🏠 {fil ? "+ Bahay" : "+ Set Home"}
              </button>
            )}

            {!savedPlaces.some((p) => (p.label || "").toLowerCase() === "work") && (
              <button className="quick-pill" type="button" onClick={() => startMapPinPicker("Work")}>
                💼 {fil ? "+ Trabaho" : "+ Set Work"}
              </button>
            )}

            {focusedFareZoneId && (
              <button
                className="quick-pill"
                type="button"
                data-testid="map_fare_zone_clear"
                style={{
                  borderColor: "var(--primary)",
                  color: "var(--primary)",
                  fontWeight: 700
                }}
                onClick={() => setFocusedFareZoneId(null)}
              >
                ✕ {fil ? "Lahat ng Zone" : "All Zones"}
              </button>
            )}

            {activeTricycleFareZones.map((zone) => {
              const isZoneActive = focusedFareZoneId === zone.id;
              const shortLabel = zone.name.replace(/\s+ZONE$/i, "");
              return (
                <button
                  key={zone.id}
                  type="button"
                  data-testid={`map_fare_zone_pill_${zone.id}`}
                  className={`quick-pill${isZoneActive ? " selected" : ""}`}
                  style={
                    isZoneActive
                      ? {
                          background: "var(--primary)",
                          borderColor: "var(--primary)",
                          color: "#ffffff",
                          fontWeight: 700
                        }
                      : {
                          borderColor: "rgba(179,18,44,0.34)",
                          color: "var(--ink)"
                        }
                  }
                  onClick={() => {
                    if (isZoneActive) {
                      setFocusedFareZoneId(null);
                      return;
                    }
                    setFollowUserLocation(false);
                    if (mapLayers.tricycle_fare_pins === false) {
                      setMapLayerEnabled("tricycle_fare_pins", true);
                    }
                    setSelectedBuilding(null);
                    setSelectedPlace(null);
                    setSelectedStop(null);
                    setSelectedFareRecordId(null);
                    setHighlightedRouteId(null);
                    setFocusedFareZoneId(zone.id);
                    const vp = computeZoneMapViewport(tricycleFareRecords, zone.id, zone.origin);
                    flyToExact(vp.lat, vp.lng, Math.max(vp.zoom, 13.0));
                  }}
                >
                  <span aria-hidden="true">🛺</span>
                  <span>{shortLabel}</span>
                </button>
              );
            })}

            {quickStops.map((s) => (
              <button
                key={s.id}
                className={`quick-pill${selectedStop?.id === s.id ? " selected" : ""}`}
                type="button"
                onClick={() => {
                  setSelectedBuilding(null);
                  setSelectedPlace(null);
                  setHighlightedRouteId(null);
                  setSelectedStop(s);
                  flyToExact(s.lat, s.lng, Math.max(camera.zoom, 14.0));
                }}
              >
                <span className="grad-dot" />
                <span>{s.name.replace(" Town Center", "")}</span>
              </button>
            ))}

            <button className="quick-pill" type="button" onClick={() => startMapPinPicker("destination")}>
              {fil ? "Pin sa Mapa" : "Pick on map"}
            </button>
            <button
              className="quick-pill"
              type="button"
              style={{ borderColor: "rgba(179,18,44,0.4)", color: "var(--primary)" }}
              onClick={() => setActiveModal({ type: "multistop" })}
            >
              Multi-Stop
            </button>
            <button
              className="quick-pill nearby"
              type="button"
              onClick={() => setActiveModal({ type: "nearby" })}
            >
              {fil ? "Malapit" : "Nearby"}
            </button>
          </div>

          {is3DMode && (
            <>
              <div className="bar-3d-status">
                {camera.zoom < 14.8 ? (
                  <>
                    <span className="grow">
                      {fil ? "Mag-zoom in para makita ang 3D buildings" : "Zoom in closer to load 3D OSM buildings"}
                    </span>
                    <button
                      type="button"
                      className="bar-3d-action"
                      onClick={() => {
                        const updated = { ...camera, zoom: 16.6 };
                        setCamera(updated);
                        scheduleFetchBuildings(true, updated, true);
                      }}
                    >
                      {fil ? "I-zoom In" : "Zoom In"}
                    </button>
                  </>
                ) : isLoadingBuildings ? (
                  <>
                    <span className="spinner-3d" />
                    <span className="grow">
                      {fil ? "Kinukuha ang OpenStreetMap 3D buildings…" : "Loading OpenStreetMap 3D buildings…"}
                    </span>
                  </>
                ) : buildingError ? (
                  <>
                    <span className="grow" style={{ color: "var(--primary)" }}>
                      {buildingError}
                    </span>
                    <button
                      type="button"
                      className="bar-3d-action"
                      onClick={() => scheduleFetchBuildings(true)}
                    >
                      Retry
                    </button>
                  </>
                ) : (
                  <span className="grow">
                    🏢 {filteredBuildings.length} OSM 3D buildings · Tap to inspect
                  </span>
                )}
                <button
                  type="button"
                  className="card-close-btn"
                  style={{ width: 24, height: 24, fontSize: "0.72rem" }}
                  aria-label="Close 3D buildings mode"
                  title="Exit 3D"
                  onClick={toggle3DMode}
                >
                  ✕
                </button>
              </div>

              <div className="bar-3d-filters">
                {(
                  [
                    ["all", fil ? "Lahat" : "All 3D"],
                    ["business", fil ? "Negosyo" : "Business"],
                    ["house", fil ? "Bahay" : "Houses"],
                    ["civic", fil ? "Pampubliko" : "Civic"]
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    className={`filter-3d-chip${buildingFilter === k ? " active" : ""}`}
                    type="button"
                    onClick={() => setBuildingFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="map-right-controls">
        {showCompassReset && (
          <button
            className="compass-fab"
            type="button"
            title={
              fil
                ? "I-reset ang hilaga at anggulo ng mapa"
                : `Reset North & tilt (${Math.round(((mapPose.bearing % 360) + 360) % 360)}°)`
            }
            aria-label={fil ? "I-reset ang kompas sa hilaga" : "Reset map orientation to North"}
            onClick={resetMapOrientation}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              aria-hidden="true"
              style={{ transform: `rotate(${-mapPose.bearing}deg)`, transition: "transform 60ms linear" }}
            >
              <polygon points="12,3 15.4,12 12,10.5 8.6,12" fill="#dc2626" />
              <polygon points="12,21 15.4,12 12,13.5 8.6,12" fill="currentColor" opacity="0.52" />
              <circle cx="12" cy="12" r="1.4" fill="currentColor" />
            </svg>
            {mapPose.tilt >= 1 && (
              <span className="compass-tilt-tag">{Math.round(mapPose.tilt)}°</span>
            )}
          </button>
        )}

        <button
          className={`meter-fab${liveMeter.status !== "idle" || !!smartRideSession ? " active" : ""}`}
          type="button"
          data-testid="map_live_tracking_fab"
          title="Live Smart Ride Tracking"
          aria-label="Live Smart Ride Tracking"
          onClick={() => {
            if (smartRideSession) {
              if (smartRideSession.displayLocation) {
                flyToExact(
                  smartRideSession.displayLocation.lat,
                  smartRideSession.displayLocation.lng,
                  Math.max(camera.zoom, 15.6)
                );
                setFollowUserLocation(true);
              } else {
                locateUserOnMap({ openSmartRide: false });
              }
              return;
            }
            if (liveMeter.status === "idle") {
              launchSmartRideFromMapContext();
            } else {
              locateUserOnMap({ openSmartRide: false });
            }
          }}
        >
          ⏱
        </button>

        <button
          className={`gps-fab${isMapFullscreen ? " active" : ""}`}
          type="button"
          title={isMapFullscreen ? "Exit full screen" : "Expand full screen map"}
          aria-label={isMapFullscreen ? "Exit full screen map" : "Expand full screen map"}
          style={
            isMapFullscreen
              ? { background: "var(--primary)", color: "var(--on-primary)", borderColor: "var(--primary)" }
              : undefined
          }
          onClick={() => setIsMapFullscreen((f) => !f)}
        >
          {isMapFullscreen ? (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
            </svg>
          ) : (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
            </svg>
          )}
        </button>

        <button
          className={`toggle-3d-fab${is3DMode ? " active" : ""}`}
          type="button"
          aria-label="Toggle 3D buildings"
          onClick={toggle3DMode}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.18L18.6 7.8 12 11.42 5.4 7.8 12 4.18zM5 9.65l6 3.3v6.87l-6-3.33V9.65zm8 10.17v-6.87l6-3.3v6.84l-6 3.33z" />
          </svg>
          <span>3D</span>
        </button>

        <div className="zoom-capsule">
          <button
            className="zoom-btn"
            type="button"
            aria-label="Zoom in"
            title={fil ? "Mag-zoom in" : "Zoom in"}
            onPointerDown={(e) => {
              if (e.pointerType !== "mouse" || e.button === 0) startZoomHold(1);
            }}
            onPointerUp={clearZoomHold}
            onPointerCancel={clearZoomHold}
            onPointerLeave={clearZoomHold}
            onClick={() => handleZoomClick(1)}
          >
            +
          </button>
          <div className="zoom-div" />
          <button
            className="zoom-btn"
            type="button"
            aria-label="Zoom out"
            title={fil ? "Mag-zoom out" : "Zoom out"}
            onPointerDown={(e) => {
              if (e.pointerType !== "mouse" || e.button === 0) startZoomHold(-1);
            }}
            onPointerUp={clearZoomHold}
            onPointerCancel={clearZoomHold}
            onPointerLeave={clearZoomHold}
            onClick={() => handleZoomClick(-1)}
          >
            −
          </button>
        </div>

        <button
          className="gps-fab"
          type="button"
          title={
            userLiveTelemetry.watching
              ? "Live Walking GPS active (tap to center)"
              : "Track my live GPS"
          }
          aria-label="My location"
          style={
            userLiveTelemetry.watching
              ? followUserLocation
                ? { background: "#0d9488", color: "#ffffff", borderColor: "#0d9488" }
                : { borderColor: "#0d9488", color: "#0d9488" }
              : undefined
          }
          onClick={() => locateUserOnMap({ openSmartRide: false })}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z" />
          </svg>
        </button>

        <button
          className="sani-fab"
          type="button"
          aria-label="Ask SANI assistant"
          onClick={() => openSubScreen("sani")}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20 9V7c0-1.1-.9-2-2-2h-3c0-1.66-1.34-3-3-3S9 3.34 9 5H6c-1.1 0-2 .9-2 2v2c-1.66 0-3 1.34-3 3s1.34 3 3 3v4c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2v-4c1.66 0 3-1.34 3-3s-1.34-3-3-3zM7.5 11.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5S9.83 13 9 13s-1.5-.67-1.5-1.5zM16 17H8v-2h8v2zm-1-4c-.83 0-1.5-.67-1.5-1.5S14.17 10 15 10s1.5.67 1.5 1.5S15.83 13 15 13z" />
          </svg>
        </button>
      </div>

      <div className="map-bottom-dock">
        {showRecenterPill && (
          <div className="recenter-pill-wrap">
            <button
              className="recenter-pill-btn"
              type="button"
              aria-label={fil ? "Ibalik ang mapa sa GPS ko" : "Recenter map on my live GPS location"}
              onClick={() => {
                if (smoothedLiveFix) {
                  flyToExact(
                    showRawCoords ? smoothedLiveFix.rawLat : smoothedLiveFix.lat,
                    showRawCoords ? smoothedLiveFix.rawLng : smoothedLiveFix.lng,
                    Math.max(camera.zoom, 15.2)
                  );
                  setFollowUserLocation(true);
                  return;
                }
                locateUserOnMap({ openSmartRide: false });
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z" />
              </svg>
              <span>{fil ? "I-recenter sa GPS" : "Recenter GPS"}</span>
            </button>
          </div>
        )}
        <SmartRideLiveHud />
        {pendingSessionCheckpoint && liveMeter.status === "idle" && !smartRideSession && (
          <div className="meter-hud-card row-between" data-map-dismissible="true" style={{ marginBottom: 6, borderColor: "#d97706", gap: 6 }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="label-xs" style={{ color: "#d97706" }}>
                INTERRUPTED GPS SESSION ({pendingSessionCheckpoint.tripCode || "MRQ"})
              </div>
              <div className="body-sm">
                {((pendingSessionCheckpoint.distanceMeters || 0) / 1000).toFixed(2)} km ·{" "}
                {formatDurationClock(pendingSessionCheckpoint.elapsedSec || 0)}
              </div>
            </div>
            <div className="row" style={{ gap: 5, flexShrink: 0 }}>
              <button
                className="crimson-btn"
                type="button"
                style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.75rem", background: "#0d9488" }}
                onClick={restoreInterruptedSession}
              >
                Resume
              </button>
              <button
                className="card-close-btn"
                type="button"
                aria-label="Close interrupted GPS session"
                title="Dismiss"
                onClick={discardInterruptedSession}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {liveMeter.status !== "idle" &&
          (() => {
            const hasMeterFix = liveMeter.lastFixMs > 0;
            const accInfo = calculateLocationAccuracy(liveMeter.accuracyM);
            const headline = formatGpsStatusHeadline({
              status: liveMeter.status,
              hasRealFix: hasMeterFix,
              accuracyTier: liveMeter.accuracyTier,
              permissionState: liveMeter.permissionState || gpsPermissionState,
              gpsProviderEnabled: liveMeter.gpsProviderEnabled ?? gpsProviderEnabled
            });
            const compass = formatCompassDirection(liveMeter.heading);
            const activeLat = showRawCoords
              ? smoothedLiveFix?.rawLat ?? liveMeter.rawLocation?.latitude ?? liveMeter.displayLocation?.lat ?? null
              : smoothedLiveFix?.lat ?? liveMeter.displayLocation?.lat ?? liveMeter.rawLocation?.latitude ?? null;
            const activeLng = showRawCoords
              ? smoothedLiveFix?.rawLng ?? liveMeter.rawLocation?.longitude ?? liveMeter.displayLocation?.lng ?? null
              : smoothedLiveFix?.lng ?? liveMeter.displayLocation?.lng ?? liveMeter.rawLocation?.longitude ?? null;
            const hasSmoothedDiff = Boolean(
              smoothedLiveFix?.smoothed || (liveMeter.rawLocation && liveMeter.displayLocation?.smoothed)
            );
            const permLabel =
              (liveMeter.permissionState || gpsPermissionState) === "granted"
                ? "Granted"
                : (liveMeter.permissionState || gpsPermissionState) === "denied"
                  ? "Denied"
                  : (liveMeter.permissionState || gpsPermissionState) === "prompt"
                    ? "Prompt"
                    : "Unknown";
            const providerOff = (liveMeter.gpsProviderEnabled ?? gpsProviderEnabled) === false;
            const speedSrcTag =
              liveMeter.speedSource === "gps"
                ? "GPS"
                : liveMeter.speedSource === "calculated"
                  ? "Est."
                  : null;
            const filterNotes: string[] = [];
            if (liveMeter.rejectedJumpCount > 0) {
              filterNotes.push(
                `${liveMeter.rejectedJumpCount} jump${liveMeter.rejectedJumpCount === 1 ? "" : "s"} blocked`
              );
            }
            if (liveMeter.driftSuppressedCount > 0) {
              filterNotes.push(`${liveMeter.driftSuppressedCount} drift filtered`);
            }
            if (liveMeter.gapCount > 0) {
              filterNotes.push(`${liveMeter.gapCount} gap${liveMeter.gapCount === 1 ? "" : "s"}`);
            }

            if (meterHudMinimized) {
              return (
                <div className="meter-hud-card row-between" style={{ marginBottom: 6, padding: "7px 10px", gap: 6 }}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <span className="title-sm" style={{ fontSize: "0.78rem" }}>
                      📡 {(liveMeter.distanceMeters / 1000).toFixed(2)} km · {formatPeso(liveMeter.farePhp)} ·{" "}
                      {formatDurationClock(liveMeter.elapsedSec)}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Expand live meter"
                      title="Expand"
                      onClick={() => setMeterHudMinimized(false)}
                    >
                      ▴
                    </button>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Close live meter"
                      title="End journey"
                      onClick={() => stopLiveMeter(true)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="meter-hud-card stack-6" style={{ marginBottom: 6 }}>
                <div className="card-sticky-head row-between" style={{ gap: 4 }}>
                  <div className="row" style={{ gap: 4, flexWrap: "wrap", minWidth: 0 }}>
                    <span
                      className={`status-pill ${
                        liveMeter.status === "tracking" && hasMeterFix && !liveMeter.outsideOperatingArea
                          ? "active"
                          : liveMeter.outsideOperatingArea || liveMeter.status === "error" || providerOff
                            ? "rejected"
                            : liveMeter.status === "stale" ||
                                liveMeter.status === "disconnected" ||
                                liveMeter.status === "paused"
                              ? "stale"
                              : "draft"
                      }`}
                    >
                      {headline}
                    </span>
                    <span className={`gps-quality-badge ${accInfo.tier}`}>
                      {accInfo.meters !== null ? `${accInfo.formattedMeters}` : "No GPS"}
                    </span>
                    <span className={`mode-badge ${liveMeter.mode}`}>{modeLabel(liveMeter.mode)}</span>
                  </div>
                  <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                    <span className="body-sm" style={{ fontWeight: 700, fontSize: "0.74rem" }}>
                      {formatDurationClock(liveMeter.elapsedSec)}
                    </span>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Minimize live meter"
                      title="Minimize"
                      onClick={() => setMeterHudMinimized(true)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Close live meter"
                      title="End journey"
                      onClick={() => stopLiveMeter(true)}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                  <div className="body-sm" style={{ fontSize: "0.74rem" }}>
                    <span style={{ fontWeight: 700 }}>WGS84:</span>{" "}
                    {hasMeterFix && activeLat !== null && activeLng !== null
                      ? formatCoordPair(activeLat, activeLng)
                      : "Waiting for real GPS fix…"}
                    {hasMeterFix && (
                      <span style={{ color: "var(--ink-soft)" }}>
                        {" "}
                        · {liveMeter.areaContext?.label || "Location area unavailable"}
                      </span>
                    )}
                  </div>
                  {hasSmoothedDiff && (
                    <button
                      type="button"
                      data-testid="toggle_raw_coords_btn"
                      className="gps-meta-pill hud-chip-btn"
                      onClick={() => setShowRawCoords((v) => !v)}
                    >
                      {showRawCoords ? "Raw GPS · Smooth" : "Kalman · Show Raw"}
                    </button>
                  )}
                </div>

                <div className="meter-hud-metrics">
                  <div className="meter-metric-box">
                    <div className="label-xs">DISTANCE</div>
                    <div className="meter-metric-val">{(liveMeter.distanceMeters / 1000).toFixed(2)} km</div>
                  </div>
                  <div className="meter-metric-box">
                    <div className="label-xs">LIVE FARE</div>
                    <div className="meter-metric-val teal">{formatPeso(liveMeter.farePhp)}</div>
                  </div>
                  <div className="meter-metric-box">
                    <div className="label-xs">
                      SPEED{speedSrcTag ? ` (${speedSrcTag})` : ""}
                    </div>
                    <div className="meter-metric-val">
                      {typeof liveMeter.speedKmh === "number"
                        ? `${liveMeter.speedKmh.toFixed(1)} km/h`
                        : "Unavailable"}
                    </div>
                  </div>
                </div>

                <div className="gps-meta-grid">
                  <span className="gps-meta-pill">
                    {fil ? "🔒 Pribado · Account Mo Lang" : "🔒 Private · Signed-in Only"}
                  </span>
                  <span className="gps-meta-pill">
                    {typeof liveMeter.heading === "number"
                      ? `🧭 ${compass ? `${compass} ` : ""}${Math.round(liveMeter.heading)}°`
                      : "Heading unavailable"}
                  </span>
                  <span className="gps-meta-pill">
                    Fix{" "}
                    {hasMeterFix
                      ? new Date(liveMeter.lastFixMs).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit"
                        })
                      : "Acquiring…"}
                  </span>
                  {smoothedLiveFix?.smoothed && (
                    <span className="gps-meta-pill" data-testid="meter_kalman_pill">
                      Kalman K={smoothedLiveFix.kalmanGain.toFixed(2)} · Δ{smoothedLiveFix.jitterOffsetM.toFixed(1)} m
                      {smoothedLiveFix.outlierDamped ? " · spike damped" : ""}
                    </span>
                  )}
                  <button
                    type="button"
                    className="gps-meta-pill hud-chip-btn"
                    onClick={() => setShowMeterDetails((v) => !v)}
                  >
                    {showMeterDetails ? "Hide Tech ▴" : "Tech Info ▾"}
                  </button>
                </div>

                {showMeterDetails && (
                  <div className="gps-meta-grid">
                    {typeof liveMeter.avgSpeedKmh === "number" && (
                      <span className="gps-meta-pill">Avg {liveMeter.avgSpeedKmh.toFixed(1)} km/h</span>
                    )}
                    {typeof liveMeter.altitudeM === "number" && (
                      <span className="gps-meta-pill">Alt {Math.round(liveMeter.altitudeM)} m</span>
                    )}
                    <span className="gps-meta-pill">Net: {isOffline ? "Offline" : "Online"}</span>
                    <span className="gps-meta-pill">Perm: {permLabel}</span>
                    <span className="gps-meta-pill">
                      {liveMeter.syncWritesCount} sync{liveMeter.syncWritesCount === 1 ? "" : "s"}
                      {liveMeter.queuedOfflineUpdates > 0 ? ` · ${liveMeter.queuedOfflineUpdates} queued` : ""}
                    </span>
                    {filterNotes.length > 0 && (
                      <span className="gps-meta-pill">{filterNotes.join(" · ")}</span>
                    )}
                  </div>
                )}

                {(providerOff || liveMeter.outsideOperatingArea || liveMeter.qualityWarning || liveMeter.error) && (
                  <div
                    className={`gps-warning-box${
                      providerOff || liveMeter.outsideOperatingArea || liveMeter.error ? " danger" : ""
                    }`}
                  >
                    <div className="grow">
                      {providerOff
                        ? "Device location services appear to be turned off."
                        : liveMeter.error || liveMeter.qualityWarning || "Reported GPS fix is outside Marinduque operating bounds."}
                    </div>
                    {providerOff && (
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 38, padding: "0 12px", fontSize: "0.74rem" }}
                        onClick={openDeviceLocationSettings}
                      >
                        Enable GPS
                      </button>
                    )}
                  </div>
                )}

                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  {liveMeter.status === "paused" ? (
                    <button className="outline-btn grow" type="button" style={{ minHeight: 42 }} onClick={resumeLiveMeter}>
                      ▶ Resume
                    </button>
                  ) : (
                    <button className="outline-btn grow" type="button" style={{ minHeight: 42 }} onClick={pauseLiveMeter}>
                      ⏸ Pause
                    </button>
                  )}
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 42, padding: "0 12px" }}
                    onClick={() => {
                      if (!hasMeterFix) {
                        showToast(fil ? "Hinihintay pa ang tunay na GPS fix…" : "Waiting for a verified GPS fix…");
                        return;
                      }
                      const targetLat = activeLat ?? liveMeter.displayLocation?.lat ?? userLocation.lat;
                      const targetLng = activeLng ?? liveMeter.displayLocation?.lng ?? userLocation.lng;
                      flyToExact(targetLat, targetLng, Math.max(camera.zoom, 15.2));
                      setFollowUserLocation(true);
                    }}
                  >
                    {followUserLocation ? "◎ Following" : "◎ Center"}
                  </button>
                  <button
                    className="crimson-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 42, padding: "0 14px" }}
                    onClick={() => stopLiveMeter(true)}
                  >
                    ■ End Journey
                  </button>
                </div>
              </div>
            );
          })()}

        {liveMeter.status === "idle" &&
          !smartRideSession &&
          userLiveTelemetry.watching &&
          (() => {
            const accInfo = calculateLocationAccuracy(userLiveTelemetry.accuracyM);
            const walkHeadline = formatGpsStatusHeadline({
              status: userLiveTelemetry.error
                ? "error"
                : !userLiveTelemetry.hasRealFix
                  ? "acquiring"
                  : userLiveTelemetry.stale
                    ? "stale"
                    : "tracking",
              hasRealFix: userLiveTelemetry.hasRealFix,
              accuracyTier: userLiveTelemetry.accuracyTier,
              permissionState: userLiveTelemetry.permissionState || gpsPermissionState,
              gpsProviderEnabled: userLiveTelemetry.gpsProviderEnabled ?? gpsProviderEnabled
            });
            const walkCompass = formatCompassDirection(userLiveTelemetry.heading);
            const walkLat = showRawCoords
              ? smoothedLiveFix?.rawLat ?? userLiveTelemetry.rawLocation?.latitude ?? userLiveTelemetry.displayLocation?.lat ?? null
              : smoothedLiveFix?.lat ?? userLiveTelemetry.displayLocation?.lat ?? userLiveTelemetry.rawLocation?.latitude ?? null;
            const walkLng = showRawCoords
              ? smoothedLiveFix?.rawLng ?? userLiveTelemetry.rawLocation?.longitude ?? userLiveTelemetry.displayLocation?.lng ?? null
              : smoothedLiveFix?.lng ?? userLiveTelemetry.displayLocation?.lng ?? userLiveTelemetry.rawLocation?.longitude ?? null;
            const walkHasSmoothedDiff = Boolean(
              smoothedLiveFix?.smoothed ||
                (userLiveTelemetry.rawLocation && userLiveTelemetry.displayLocation?.smoothed)
            );
            const walkProviderOff = (userLiveTelemetry.gpsProviderEnabled ?? gpsProviderEnabled) === false;
            const walkFilterCount = userLiveTelemetry.rejectedJumpCount + userLiveTelemetry.driftSuppressedCount;

            if (gpsHudMinimized) {
              return (
                <div className="meter-hud-card row-between" style={{ marginBottom: 6, padding: "7px 10px", gap: 6 }}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <span className="title-sm" style={{ fontSize: "0.78rem" }}>
                      📡 {(userLiveTelemetry.distanceMeters / 1000).toFixed(2)} km ·{" "}
                      {accInfo.meters !== null ? accInfo.formattedMeters : "Acquiring"}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="crimson-btn"
                      data-testid="walk_hud_min_smart_ride_btn"
                      style={{ width: "auto", minHeight: 28, padding: "0 9px", fontSize: "0.7rem" }}
                      onClick={launchSmartRideFromMapContext}
                    >
                      🧭 Smart Ride
                    </button>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Expand GPS status"
                      title="Expand"
                      onClick={() => setGpsHudMinimized(false)}
                    >
                      ▴
                    </button>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Close GPS tracker"
                      title="Stop GPS"
                      onClick={stopLocateWatch}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="meter-hud-card stack-6" style={{ marginBottom: 6 }}>
                <div className="card-sticky-head row-between" style={{ gap: 4 }}>
                  <div className="row" style={{ gap: 4, flexWrap: "wrap", minWidth: 0 }}>
                    <span
                      className={`status-pill ${
                        userLiveTelemetry.hasRealFix &&
                        !userLiveTelemetry.stale &&
                        !userLiveTelemetry.outsideOperatingArea &&
                        !walkProviderOff &&
                        !userLiveTelemetry.error
                          ? "active"
                          : userLiveTelemetry.outsideOperatingArea || walkProviderOff || userLiveTelemetry.error
                            ? "rejected"
                            : userLiveTelemetry.stale
                              ? "stale"
                              : "draft"
                      }`}
                    >
                      {walkHeadline}
                    </span>
                    <span className={`gps-quality-badge ${accInfo.tier}`}>
                      {accInfo.meters !== null ? `${accInfo.formattedMeters}` : "No GPS"}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                    <span className="title-sm" style={{ color: "#0d9488", fontSize: "0.8rem" }}>
                      {userLiveTelemetry.distanceMeters >= 1000
                        ? `${(userLiveTelemetry.distanceMeters / 1000).toFixed(2)} km`
                        : `${Math.round(userLiveTelemetry.distanceMeters)} m`}
                    </span>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Minimize GPS status"
                      title="Minimize"
                      onClick={() => setGpsHudMinimized(true)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="card-close-btn"
                      aria-label="Close GPS tracker"
                      title="Stop GPS"
                      onClick={stopLocateWatch}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                  <div className="body-sm" style={{ fontSize: "0.74rem" }}>
                    <span style={{ fontWeight: 700 }}>WGS84:</span>{" "}
                    {userLiveTelemetry.hasRealFix && walkLat !== null && walkLng !== null
                      ? formatCoordPair(walkLat, walkLng)
                      : fil
                        ? "Kinukuha ang tunay na GPS fix…"
                        : "Acquiring real GPS fix…"}
                    {userLiveTelemetry.hasRealFix && (
                      <span style={{ color: "var(--ink-soft)" }}>
                        {" "}
                        · {userLiveTelemetry.areaContext?.label || "Location area unavailable"}
                      </span>
                    )}
                  </div>
                  {walkHasSmoothedDiff && (
                    <button
                      type="button"
                      data-testid="toggle_walk_raw_coords_btn"
                      className="gps-meta-pill hud-chip-btn"
                      onClick={() => setShowRawCoords((v) => !v)}
                    >
                      {showRawCoords ? "Raw GPS · Smooth" : "Kalman · Show Raw"}
                    </button>
                  )}
                </div>

                <div className="meter-hud-metrics">
                  <div className="meter-metric-box">
                    <div className="label-xs">{fil ? "LAYO" : "DISTANCE"}</div>
                    <div className="meter-metric-val teal">
                      {userLiveTelemetry.distanceMeters >= 1000
                        ? `${(userLiveTelemetry.distanceMeters / 1000).toFixed(2)} km`
                        : `${Math.round(userLiveTelemetry.distanceMeters)} m`}
                    </div>
                  </div>
                  <div className="meter-metric-box">
                    <div className="label-xs">{fil ? "DIREKSYON" : "DIRECTION"}</div>
                    <div className="meter-metric-val">
                      {typeof userLiveTelemetry.heading === "number"
                        ? `${walkCompass ? `${walkCompass} ` : ""}${Math.round(userLiveTelemetry.heading)}°`
                        : "Stationary"}
                    </div>
                  </div>
                  <div className="meter-metric-box">
                    <div className="label-xs">{fil ? "BILIS" : "SPEED"}</div>
                    <div className="meter-metric-val">
                      {typeof userLiveTelemetry.speedKmh === "number"
                        ? `${userLiveTelemetry.speedKmh.toFixed(1)} km/h`
                        : "0.0 km/h"}
                    </div>
                  </div>
                </div>

                <div className="gps-meta-grid">
                  <span className="gps-meta-pill">
                    {fil ? "🔒 Pribado · Ikaw Lang" : "🔒 Private · Only You"}
                  </span>
                  <span className="gps-meta-pill">
                    Fix{" "}
                    {userLiveTelemetry.lastFixMs > 0
                      ? new Date(userLiveTelemetry.lastFixMs).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit"
                        })
                      : "—"}
                  </span>
                  {smoothedLiveFix?.smoothed && (
                    <span className="gps-meta-pill" data-testid="walk_kalman_pill">
                      Kalman K={smoothedLiveFix.kalmanGain.toFixed(2)} · Δ{smoothedLiveFix.jitterOffsetM.toFixed(1)} m
                      {smoothedLiveFix.outlierDamped ? " · spike damped" : ""}
                    </span>
                  )}
                  {(walkFilterCount > 0 || userLiveTelemetry.speedSource !== "unavailable") && (
                    <button
                      type="button"
                      className="gps-meta-pill hud-chip-btn"
                      onClick={() => setShowWalkGpsDetails((v) => !v)}
                    >
                      {showWalkGpsDetails ? "Hide Tech ▴" : "Tech Info ▾"}
                    </button>
                  )}
                </div>

                {showWalkGpsDetails && (
                  <div className="gps-meta-grid">
                    {typeof userLiveTelemetry.speedKmh === "number" && (
                      <span className="gps-meta-pill">
                        Speed src:{" "}
                        {userLiveTelemetry.speedSource === "gps"
                          ? "GPS Doppler"
                          : userLiveTelemetry.speedSource === "calculated"
                            ? "Path Est."
                            : "Unavailable"}
                      </span>
                    )}
                    {typeof userLiveTelemetry.altitudeM === "number" && (
                      <span className="gps-meta-pill">Alt {Math.round(userLiveTelemetry.altitudeM)} m</span>
                    )}
                    {walkFilterCount > 0 && (
                      <span className="gps-meta-pill">
                        {userLiveTelemetry.rejectedJumpCount > 0
                          ? `${userLiveTelemetry.rejectedJumpCount} jump${userLiveTelemetry.rejectedJumpCount === 1 ? "" : "s"}`
                          : ""}
                        {userLiveTelemetry.rejectedJumpCount > 0 && userLiveTelemetry.driftSuppressedCount > 0 ? " · " : ""}
                        {userLiveTelemetry.driftSuppressedCount > 0
                          ? `${userLiveTelemetry.driftSuppressedCount} drift filtered`
                          : ""}
                      </span>
                    )}
                  </div>
                )}

                <div
                  className="row-between"
                  data-testid="live_tracking_integrated_smart_ride_bar"
                  style={{
                    borderRadius: 10,
                    padding: "6px 9px",
                    background: "var(--surface-2)",
                    border: "1px solid var(--line)",
                    gap: 8
                  }}
                >
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="label-xs" style={{ color: "var(--primary)" }}>
                      {fil ? "SMART RIDE SA LOOB NG LIVE TRACKING" : "SMART RIDE INTEGRATED"}
                    </div>
                    <div
                      className="body-sm"
                      style={{
                        fontSize: "0.72rem",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {destinationPoint
                        ? fil
                          ? `Destinasyon: ${destinationPoint.name} · I-start ang auto km & fare`
                          : `Destination: ${destinationPoint.name} · Start auto km & fare`
                        : activePlan
                          ? fil
                            ? `Ruta: ${activePlan.toName} · I-start ang Smart Ride`
                            : `Route: ${activePlan.toName} · Launch Smart Ride`
                          : fil
                            ? "Pumili ng destinasyon at sasakyan para sa auto km, direksyon & pamasahe"
                            : "Set destination & ride mode for live km, direction & approved fare"}
                    </div>
                  </div>
                </div>

                {(walkProviderOff ||
                  userLiveTelemetry.outsideOperatingArea ||
                  userLiveTelemetry.qualityWarning ||
                  userLiveTelemetry.error) && (
                  <div
                    className={`gps-warning-box${
                      walkProviderOff || userLiveTelemetry.outsideOperatingArea || userLiveTelemetry.error
                        ? " danger"
                        : ""
                    }`}
                  >
                    <div className="grow">
                      {walkProviderOff
                        ? "Device location services appear to be turned off."
                        : userLiveTelemetry.error ||
                          userLiveTelemetry.qualityWarning ||
                          "GPS coordinates are outside Marinduque operating bounds."}
                    </div>
                    {walkProviderOff && (
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 38, padding: "0 12px", fontSize: "0.74rem" }}
                        onClick={openDeviceLocationSettings}
                      >
                        Enable GPS
                      </button>
                    )}
                  </div>
                )}

                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <button
                    className="crimson-btn grow"
                    type="button"
                    data-testid="walk_hud_smart_ride_btn"
                    style={{ minHeight: 42, padding: "0 12px", fontSize: "0.8rem" }}
                    onClick={launchSmartRideFromMapContext}
                  >
                    {destinationPoint || activePlan
                      ? fil
                        ? "🧭 Ituloy sa Smart Ride"
                        : "🧭 Start Smart Ride"
                      : fil
                        ? "🧭 Buksan ang Smart Ride"
                        : "🧭 Smart Ride"}
                  </button>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 42, padding: "0 12px" }}
                    onClick={() => {
                      if (smoothedLiveFix) {
                        flyToExact(
                          showRawCoords ? smoothedLiveFix.rawLat : smoothedLiveFix.lat,
                          showRawCoords ? smoothedLiveFix.rawLng : smoothedLiveFix.lng,
                          Math.max(camera.zoom, 15.8)
                        );
                        setFollowUserLocation(true);
                        return;
                      }
                      locateUserOnMap({ openSmartRide: false });
                    }}
                  >
                    {followUserLocation ? "◎ Following" : "◎ Center"}
                  </button>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 42, padding: "0 12px" }}
                    onClick={stopLocateWatch}
                  >
                    {fil ? "Itigil" : "Stop GPS"}
                  </button>
                </div>
              </div>
            );
          })()}

        {liveMeter.status === "idle" && !smartRideSession && replayedTrip && (
          <div className="meter-hud-card row-between" data-map-dismissible="true" style={{ marginBottom: 6, gap: 6 }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="label-xs" style={{ color: "#0d9488" }}>
                {"fareCalculation" in replayedTrip
                  ? `SMART RIDE TRAIL REPLAY (${replayedTrip.tripCode})`
                  : "fareStatus" in replayedTrip
                    ? `RIDE LOG TRAIL REPLAY (${replayedTrip.tripCode || "LOG"})`
                    : "RECORDED GPS TRAIL REPLAY"}
              </div>
              <div className="title-sm">
                {"originLabel" in replayedTrip ? replayedTrip.originLabel : replayedTrip.originName} →{" "}
                {"destinationLabel" in replayedTrip ? replayedTrip.destinationLabel : replayedTrip.destinationName}
              </div>
              <div className="body-sm">
                {Number(replayedTrip.distanceKm || 0).toFixed(2)} km ·{" "}
                {"fareCalculation" in replayedTrip
                  ? replayedTrip.fareCalculation.available &&
                    replayedTrip.fareCalculation.finalFarePhp !== null
                    ? formatPeso(replayedTrip.fareCalculation.finalFarePhp)
                    : "Fare Unavailable"
                  : replayedTrip.farePhp !== null && replayedTrip.farePhp !== undefined
                    ? formatPeso(replayedTrip.farePhp)
                    : "Fare Unavailable"}{" "}
                · {"points" in replayedTrip ? replayedTrip.points.length : replayedTrip.sampledPath.length} GPS pts
              </div>
            </div>
            <button
              className="card-close-btn"
              type="button"
              aria-label="Close trail replay"
              title="Close replay"
              onClick={() => setReplayedTripId(null)}
            >
              ✕
            </button>
          </div>
        )}

        {styleDef.usesNetworkTiles && tileHealth.status === "error" && (
          <div style={{ marginBottom: 6 }}>
            <div className="tile-status-pill error">
              <span>Basemap tiles blocked or offline</span>
              <button className="tile-status-btn primary" type="button" onClick={retryNetworkTiles}>
                Retry
              </button>
              <button
                className="tile-status-btn"
                type="button"
                onClick={() => updatePrefs({ mapStyle: "parchment" })}
              >
                Use Island Map
              </button>
            </div>
          </div>
        )}

        <SolarVisionPanel />
        <HeatVisionPanel />

        {weatherLayers.rainfallRadar && (
          <div className="wx-radar-bar" data-testid="map_radar_scrubber">
            <button
              type="button"
              className="tile-status-btn primary"
              aria-label={radar.playing ? "Pause radar playback" : "Play radar playback"}
              disabled={radar.pastFrames.length < 2}
              onClick={toggleRadarPlayback}
            >
              {radar.playing ? "⏸" : "▶"}
            </button>
            <span className="wx-kind-chip radar">
              {activeRadarFrame
                ? `RADAR · ${formatManilaTime(activeRadarFrame.timeSec * 1000)}`
                : radar.status === "loading"
                  ? "RADAR · Loading…"
                  : "RADAR · N/A"}
            </span>
            {radar.pastFrames.length > 1 ? (
              <input
                type="range"
                aria-label="Radar observation frame"
                min={0}
                max={radar.pastFrames.length - 1}
                value={Math.min(radar.activeFrameIndex, radar.pastFrames.length - 1)}
                onChange={(e) => setRadarFrameIndex(Number(e.target.value))}
              />
            ) : (
              <span className="grow body-sm" style={{ fontSize: "0.7rem" }}>
                {radar.error || "RainViewer past 2h (max z7)"}
              </span>
            )}
            <button
              type="button"
              className="tile-status-btn"
              aria-label="Close rainfall radar layer"
              onClick={() => setWeatherLayer("rainfallRadar", false)}
            >
              ✕
            </button>
          </div>
        )}

        <div className="row" style={{ marginBottom: 6, gap: 6, flexWrap: "wrap" }}>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className="map-attr-pill"
          >
            {attrText}
          </a>
          {activeOptionalCount > 0 && (
            <button
              type="button"
              className="map-attr-pill active"
              onClick={() => setActiveModal({ type: "map_layers" })}
            >
              +{activeOptionalCount} layer{activeOptionalCount === 1 ? "" : "s"}
            </button>
          )}
        </div>

        {renderBottomCard()}
      </div>
    </div>
  );
};
