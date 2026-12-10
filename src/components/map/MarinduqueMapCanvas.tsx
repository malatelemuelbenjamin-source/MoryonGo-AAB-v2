import React, { useCallback, useEffect, useMemo, useRef } from "react";
import type { LiveMapCameraSnapshot } from "./EnvAnimationEngine";
import {
  MANIWAYA_ISLAND,
  MAP_LAYER_DEFS,
  MARINDUQUE_COASTLINE,
  MUNI_CENTERS,
  TRES_REYES,
  audienceLabel,
  defaultMapLayersState,
  getMapBaseStyleDef,
  getPlaceCategoryDef
} from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { useNightVision } from "../../context/NightVisionContext";
import { useWeather } from "../../context/WeatherContext";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  buildRainViewerTileUrl
} from "../../services/weatherValidation";
import { buildGibsHimawariTileUrl } from "../../services/weatherAnalytics";
import {
  drawNightLightingLayer,
  drawTwilightAtmosphereWash
} from "../../utils/nightGlowRenderer";
import {
  disposeSunriseSprites,
  drawSunriseBaseAtmosphere
} from "../../utils/sunriseAtmosphereRenderer";
import { drawSolarVisionOverlay } from "../../utils/solarVisionRenderer";
import {
  disposeHeatVisionCache,
  drawHeatVisionOverlay,
  drawHeatVisionTappedMarker
} from "../../utils/heatVisionRenderer";
import type { MunicipalityName } from "../../types/weather";
import type {
  MarinduquePlace,
  OsmBuilding,
  RouteData,
  SavedPlace,
  StopData
} from "../../types/moryon";
import {
  clusterPlacesForZoom,
  clusterStopsForZoom,
  deriveLiveSessionState,
  distPointToSegPx,
  isWithinMarinduqueBounds,
  latToWorldY,
  lngToWorldX,
  pointInScreenPoly,
  sanitizeBuildingPrivacy,
  worldXToLng,
  worldYToLat
} from "../../utils/geoMath";
import type { PlaceCluster, StopCluster } from "../../utils/geoMath";
import {
  calculateDistance,
  calculateLocationAccuracy,
  formatCompassDirection,
  resolveMarinduqueAreaContext,
  segmentJourneyPath,
  validateCoordinate
} from "../../utils/gpsEngine";
import { SessionKalmanRegistry } from "../../utils/kalmanLocationFilter";
import {
  MAP_CAMERA_LIMITS,
  clampCameraPose,
  clampLat,
  clampLng,
  clampTilt,
  clampZoom,
  computeReleaseVelocity,
  computeViewportBoundsDegrees,
  getTiltScale,
  isOutsideIslandViewBounds,
  normalizeBearing,
  panCameraByScreenDelta,
  precomputeMercatorPolyline,
  projectDecimatedPolyline,
  pruneLruCache,
  recordVelocitySample,
  resolveMapPerfProfile,
  screenOffsetToWorldDelta,
  shortestAngleDelta,
  shouldRetryFailedTile,
  stepInertiaVelocity,
  touchLruEntry,
  transformCameraAroundAnchor,
  worldDeltaToScreen
} from "../../utils/mapCameraMath";
import type {
  MapCameraPose,
  MapPerfProfile,
  PrecomputedMercatorPolyline,
  VelocitySample
} from "../../utils/mapCameraMath";
import {
  findMatchingFareRecordForPoint,
  formatMatrixPeso,
  getActivePlottableFareRecords
} from "../../services/tricycleFareMatrixService";
import type { ActivePlottableFarePin } from "../../services/tricycleFareMatrixService";
import {
  formatMapDestinationLabel,
  tryPlaceCanvasRect
} from "../../utils/mapLabelLayout";
import type { LabelRect } from "../../utils/mapLabelLayout";
import {
  MAP_ACCENTS,
  MAP_FONT_FAMILY,
  MUNI_BOUNDARY_PALETTE,
  drawCartoHaloText,
  getMapSurfaceTheme,
  getOceanBackdropColor
} from "../../utils/mapTheme";

const PRECOMPUTED_MAIN_COASTLINE = precomputeMercatorPolyline(MARINDUQUE_COASTLINE, "lng_lat");
const PRECOMPUTED_MANIWAYA_COASTLINE = precomputeMercatorPolyline(MANIWAYA_ISLAND, "lng_lat");

function readDevicePerfProfile(): MapPerfProfile {
  const hasWindow = typeof window !== "undefined";
  const hasNav = typeof navigator !== "undefined";
  return resolveMapPerfProfile({
    userAgent: hasNav ? navigator.userAgent : undefined,
    coarsePointer: hasWindow && typeof window.matchMedia === "function"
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

interface CachedTileImg extends HTMLImageElement {
  _fallbackStep: number;
  _failed: boolean;
  _failedAtMs?: number;
  _retryCount?: number;
  _inFlight?: boolean;
}

interface HitStop {
  stop: StopData;
  x: number;
  y: number;
}

interface HitCluster {
  cluster: StopCluster;
  x: number;
  y: number;
}

interface HitPlace {
  place: MarinduquePlace;
  x: number;
  y: number;
}

interface HitPlaceCluster {
  cluster: PlaceCluster;
  x: number;
  y: number;
}

interface HitSaved {
  place: SavedPlace;
  x: number;
  y: number;
}

interface HitMuni {
  name: string;
  lat: number;
  lng: number;
  x: number;
  y: number;
}

interface HitRoute {
  route: RouteData;
  pts: [number, number][];
}

interface HitBuilding {
  b: OsmBuilding;
  basePts: [number, number][];
  roofPts: [number, number][];
  cxB: number;
  cyB: number;
  extrudePx: number;
}

interface HitFarePin {
  pin: ActivePlottableFarePin;
  x: number;
  y: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
}

export interface MarinduqueMapCanvasProps {
  /** Presentation-only Kalman-smoothed user position from MapScreen (never mutates raw records). */
  userDisplayOverride?: {
    lat: number;
    lng: number;
    rawLat: number;
    rawLng: number;
    smoothed: boolean;
    kalmanGain: number;
    jitterOffsetM: number;
    estimatedAccuracyM: number;
  } | null;
  /** When true, plots the unfiltered raw WGS84 marker with a dashed Kalman reference dot. */
  showRawUserMarker?: boolean;
  /** Optional Boac tricycle fare zone ID to isolate on the main map without mixing zones. */
  focusedFareZoneId?: string | null;
  /** Shared mutable live camera snapshot written every draw frame for EnvAnimationEngine pixel-lock. */
  liveCameraRef?: React.MutableRefObject<LiveMapCameraSnapshot | null>;
  /** Optional temporary night-factor override used exclusively during night/night-lights animation preview. */
  nightFactorOverride?: number | null;
}

const MarinduqueMapCanvasInner: React.FC<MarinduqueMapCanvasProps> = ({
  userDisplayOverride = null,
  showRawUserMarker = false,
  focusedFareZoneId = null,
  liveCameraRef,
  nightFactorOverride = null
}) => {
  const {
    camera,
    setCamera,
    prefs,
    satelliteLabelsEnabled,
    mapLayers,
    mergedRoutes,
    stops,
    mergedPlaces,
    verifiedHubs,
    filteredBuildings,
    buildings,
    municipalityBoundaries,
    municipalities,
    settlements,
    cellStreets,
    envFeatures,
    activePlan,
    originPoint,
    destinationPoint,
    highlightedRouteId,
    setHighlightedRouteId,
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
    savedPlaces,
    liveMeter,
    smartRideSession,
    liveMonitorSessions,
    replayedTripId,
    recordedGpsTrips,
    trackingHistory,
    smartRideHistory,
    rideLogs,
    userLiveTelemetry,
    is3DMode,
    isMapFullscreen,
    followUserLocation,
    setFollowUserLocation,
    setActiveModal,
    setTileHealth,
    tileCacheClearTick,
    showToast
  } = useMoryon();
  const {
    municipalityWeather,
    weatherLayers,
    radar,
    satellite,
    activeRadarFrame,
    pagasa,
    activeBundle,
    solarPrefs,
    solarMunicipalSamples,
    heatVisionPrefs,
    heatVisionThresholds,
    heatVisionMunicipalSamples,
    activeHeatVisionSample,
    heatVisionTappedPoint,
    inspectHeatVisionAtPoint
  } = useWeather();
  const {
    nightPrefs,
    displayNightFactor,
    effectiveReducedMotion,
    ambientLightNodes,
    morningState
  } = useNightVision();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const isCanvasVisibleRef = useRef<boolean>(true);
  const textWidthCacheRef = useRef<Map<string, number>>(new Map());
  const followUserLocationRef = useRef<boolean>(followUserLocation);
  followUserLocationRef.current = followUserLocation;

  const tileCacheRef = useRef<Map<string, CachedTileImg>>(new Map());
  const radarTileCacheRef = useRef<Map<string, HTMLImageElement & { _failed?: boolean }>>(new Map());
  const inFlightTilesRef = useRef<number>(0);
  const lastHealthSigRef = useRef<string>("");
  const lastPoseEmitRef = useRef<{ bearing: number; tilt: number }>({ bearing: 0, tilt: 0 });
  const perfProfileRef = useRef<MapPerfProfile>(readDevicePerfProfile());
  const routeScratchBufRef = useRef<Float32Array>(new Float32Array(4096));
  const sizeRef = useRef<{ w: number; h: number; dpr: number; rectLeft: number; rectTop: number }>({
    w: 360,
    h: 580,
    dpr: 1.5,
    rectLeft: 0,
    rectTop: 0
  });
  const tileCacheLimitRef = useRef<number>(perfProfileRef.current.tileCacheLimit);

  // Precompute normalized Web Mercator geometry ONCE when datasets change (zero Math.log/tan during 60fps pans)
  const precomputedRoutes = useMemo(() => {
    const map = new Map<string, PrecomputedMercatorPolyline>();
    for (const r of mergedRoutes) {
      if (r.coords && r.coords.length >= 2) {
        map.set(r.id, precomputeMercatorPolyline(r.coords));
      }
    }
    return map;
  }, [mergedRoutes]);

  const precomputedMuniBoundaries = useMemo(
    () =>
      municipalityBoundaries.map((mb, idx) => ({
        color: MUNI_BOUNDARY_PALETTE[idx % MUNI_BOUNDARY_PALETTE.length],
        rings: (mb.rings || [])
          .filter((ring) => ring.length >= 3)
          .map((ring) => precomputeMercatorPolyline(ring, "lng_lat"))
      })),
    [municipalityBoundaries]
  );

  const muniBrgyCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of municipalities) {
      map.set(m.name, m.barangays?.length || 0);
    }
    return map;
  }, [municipalities]);

  const precomputedEnvByLayer = useMemo(() => {
    const result: Record<
      string,
      Array<{
        feature: (typeof envFeatures)[string][number];
        poly: PrecomputedMercatorPolyline | null;
      }>
    > = {};
    for (const [layerKey, list] of Object.entries(envFeatures)) {
      if (!list || !list.length) continue;
      result[layerKey] = list.map((feature) => ({
        feature,
        poly:
          !feature.isPoint && feature.coords && feature.coords.length >= 2
            ? precomputeMercatorPolyline(feature.coords, "lng_lat")
            : null
      }));
    }
    return result;
  }, [envFeatures]);

  const precomputedStreets = useMemo(
    () =>
      cellStreets
        .filter((str) => str.coords && str.coords.length >= 2)
        .map((str) => ({
          str,
          poly: precomputeMercatorPolyline(str.coords, "lat_lng")
        })),
    [cellStreets]
  );

  const selectedPlaceSettlement = useMemo(() => {
    if (!selectedPlace) return null;
    const strippedId = selectedPlace.id.replace(/^set_/, "");
    return (
      settlements.find(
        (st) =>
          st.polygon &&
          st.polygon.length >= 3 &&
          (st.id === strippedId ||
            (Math.abs(st.lat - selectedPlace.lat) < 0.00025 &&
              Math.abs(st.lng - selectedPlace.lng) < 0.00025))
      ) || null
    );
  }, [selectedPlace, settlements]);

  // Memoize sanitized 2D building footprints & segmented GPS trails (avoid per-frame allocations)
  const sanitizedBuildings = useMemo(
    () => buildings.map(sanitizeBuildingPrivacy),
    [buildings]
  );

  const {
    status: meterStatus,
    lastFixMs: meterLastFixMs,
    points: meterPoints,
    displayLocation: meterDisplayLocation,
    accuracyM: meterAccuracyM,
    heading: meterHeading,
    speedKmh: meterSpeedKmh,
    outsideOperatingArea: meterOutsideOperatingArea,
    shareBeacon: meterShareBeacon,
    allowedAudience: meterAllowedAudience
  } = liveMeter;

  const activeTrailSegmented = useMemo(() => {
    if (smartRideSession && smartRideSession.points.length >= 2) {
      return segmentJourneyPath(smartRideSession.points);
    }
    if (meterPoints.length >= 2) {
      return segmentJourneyPath(meterPoints);
    }
    if (!replayedTripId) return null;
    const replayedRec = recordedGpsTrips.find((t) => t.id === replayedTripId);
    const replayedHist = !replayedRec
      ? trackingHistory.find((h) => h.sessionId === replayedTripId)
      : undefined;
    const replayedSmart =
      !replayedRec && !replayedHist
        ? smartRideHistory.find(
            (h) => h.sessionId === replayedTripId || h.id === replayedTripId
          )
        : undefined;
    const replayedLog =
      !replayedRec && !replayedHist && !replayedSmart
        ? rideLogs.find(
            (l) => l.id === replayedTripId || l.sourceRecordId === replayedTripId
          )
        : undefined;
    const replayPts =
      replayedRec?.points ||
      replayedHist?.sampledPath ||
      replayedSmart?.sampledPath ||
      replayedLog?.sampledPath ||
      [];
    if (replayPts.length < 2) return null;
    return segmentJourneyPath(replayPts);
  }, [smartRideSession, meterPoints, replayedTripId, recordedGpsTrips, trackingHistory, smartRideHistory, rideLogs]);

  const walkTrailSegmented = useMemo(() => {
    if (meterStatus !== "idle" || !userLiveTelemetry.watching || userLiveTelemetry.trail.length < 2) return null;
    return segmentJourneyPath(userLiveTelemetry.trail, {
      gapTimeSeconds: 60,
      gapDistanceMeters: 350
    });
  }, [meterStatus, userLiveTelemetry.watching, userLiveTelemetry.trail]);

  const precomputedActiveTrailPolys = useMemo(() => {
    if (!activeTrailSegmented) return null;
    return activeTrailSegmented.segments
      .filter((seg) => seg.length >= 2)
      .map((seg) => precomputeMercatorPolyline(seg.map((pt) => [pt.lng, pt.lat]), "lng_lat"));
  }, [activeTrailSegmented]);

  const precomputedWalkTrailPolys = useMemo(() => {
    if (!walkTrailSegmented) return null;
    return walkTrailSegmented.segments
      .filter((seg) => seg.length >= 2)
      .map((seg) => precomputeMercatorPolyline(seg.map((pt) => [pt.lng, pt.lat]), "lng_lat"));
  }, [walkTrailSegmented]);
  const smoothUserRef = useRef<{ lat: number | null; lng: number | null; rafId: number | null }>({
    lat: null,
    lng: null,
    rafId: null
  });
  const remoteKalmanRef = useRef<SessionKalmanRegistry>(new SessionKalmanRegistry());

  // Memoized cluster caches so 1-finger panning never re-clusters stops/places at 60fps
  const stopClusterCacheRef = useRef<{
    key: string;
    stopsRef: StopData[] | null;
    singles: StopData[];
    clusters: StopCluster[];
  }>({ key: "", stopsRef: null, singles: [], clusters: [] });

  const placeClusterCacheRef = useRef<{
    key: string;
    placesRef: MarinduquePlace[] | null;
    singles: MarinduquePlace[];
    clusters: PlaceCluster[];
  }>({ key: "", placesRef: null, singles: [], clusters: [] });

  // Render camera decoupled from React state during gestures/animations for stutter-free 60fps
  const camRef = useRef<MapCameraPose>({
    lat: camera.lat,
    lng: camera.lng,
    zoom: camera.zoom,
    bearing: 0,
    tilt: 0
  });
  const lastPropCamRef = useRef(camera);
  const lastCommittedCamRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const drawRafRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const allowGlobalViewRef = useRef<boolean>(false);

  const animRef = useRef<{
    active: boolean;
    targetZoom: number;
    anchorX: number | null;
    anchorY: number | null;
    speed: number;
    rafId: number | null;
    lastTs: number;
  }>({
    active: false,
    targetZoom: camera.zoom,
    anchorX: null,
    anchorY: null,
    speed: 0.24,
    rafId: null,
    lastTs: 0
  });

  const inertiaRef = useRef<{
    active: boolean;
    vx: number;
    vy: number;
    lastTs: number;
    rafId: number | null;
  }>({
    active: false,
    vx: 0,
    vy: 0,
    lastTs: 0,
    rafId: null
  });

  const orientRef = useRef<{
    active: boolean;
    startBearing: number;
    targetBearing: number;
    startTilt: number;
    targetTilt: number;
    startTs: number;
    durationMs: number;
    rafId: number | null;
  }>({
    active: false,
    startBearing: 0,
    targetBearing: 0,
    startTilt: 0,
    targetTilt: 0,
    startTs: 0,
    durationMs: 260,
    rafId: null
  });

  const flyRef = useRef<{
    active: boolean;
    startLat: number;
    startLng: number;
    startZoom: number;
    targetLat: number;
    targetLng: number;
    targetZoom: number;
    startTs: number;
    durationMs: number;
    isGpsFollow: boolean;
    rafId: number | null;
  }>({
    active: false,
    startLat: camera.lat,
    startLng: camera.lng,
    startZoom: camera.zoom,
    targetLat: camera.lat,
    targetLng: camera.lng,
    targetZoom: camera.zoom,
    startTs: 0,
    durationMs: 320,
    isGpsFollow: false,
    rafId: null
  });

  // Hit-test refs
  const stopHitsRef = useRef<HitStop[]>([]);
  const clusterHitsRef = useRef<HitCluster[]>([]);
  const placeHitsRef = useRef<HitPlace[]>([]);
  const placeClusterHitsRef = useRef<HitPlaceCluster[]>([]);
  const savedHitsRef = useRef<HitSaved[]>([]);
  const muniHitsRef = useRef<HitMuni[]>([]);
  const routeHitsRef = useRef<HitRoute[]>([]);
  const buildingHitsRef = useRef<HitBuilding[]>([]);
  const fareHitsRef = useRef<HitFarePin[]>([]);

  const activeFarePins = useMemo(() => {
    const zonesToPlot = focusedFareZoneId
      ? activeTricycleFareZones.filter((z) => z.id === focusedFareZoneId)
      : activeTricycleFareZones;
    return getActivePlottableFareRecords(tricycleFareRecords, zonesToPlot);
  }, [tricycleFareRecords, activeTricycleFareZones, focusedFareZoneId]);

  const precomputedFarePins = useMemo(
    () =>
      activeFarePins
        .slice()
        .sort((a, b) => (a.record.sortOrder ?? 0) - (b.record.sortOrder ?? 0))
        .map((pin) => {
          const rec = pin.record;
          const latVal = pin.latitude ?? (rec.latitude as number);
          const lngVal = pin.longitude ?? (rec.longitude as number);
          const regPeso = formatMatrixPeso(rec.regularFare);
          const discPeso = formatMatrixPeso(rec.discountedFare);
          const cleanCompact = formatMapDestinationLabel(pin.label || rec.destination, {
            full: false,
            maxLen: 15
          });
          const cleanDetailed = formatMapDestinationLabel(pin.label || rec.destination, {
            full: false,
            maxLen: 21
          });
          const cleanFull = formatMapDestinationLabel(pin.label || rec.destination, {
            full: true,
            maxLen: 21
          });
          return {
            pin,
            lat: latVal,
            lng: lngVal,
            cleanCompact,
            cleanDetailed,
            cleanFull,
            regPeso,
            discPeso,
            regLine: `REGULAR: ${regPeso}`,
            discLine: `DISCOUNTED: ${discPeso}`,
            compactTopShort: `${cleanCompact} · ₱${Math.round(rec.regularFare)}`,
            compactTopDetailed: `${cleanDetailed} · ${regPeso}`,
            compactSub: `SC/PWD ${discPeso}`,
            miniTxt: `₱${Math.round(rec.regularFare)}`
          };
        }),
    [activeFarePins]
  );

  // Touch multi-finger & Mouse drag refs (kept separate so touch capture quirks never break 2-finger pinch/rotate/tilt)
  const touchRef = useRef<{
    panning: boolean;
    dragActivated: boolean;
    shouldReleaseFollowOnEnd: boolean;
    pinching: boolean;
    wasMultiTouch: boolean;
    moved: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startDist: number;
    lastDist: number;
    startAngleDeg: number;
    lastAngleDeg: number;
    rotateLocked: boolean;
    tiltLocked: boolean;
    tiltAccumY: number;
    lastMidX: number;
    lastMidY: number;
    lastY1: number;
    lastY2: number;
    velSamples: VelocitySample[];
    lastTapTs: number;
    lastTapX: number;
    lastTapY: number;
  }>({
    panning: false,
    dragActivated: false,
    shouldReleaseFollowOnEnd: false,
    pinching: false,
    wasMultiTouch: false,
    moved: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startDist: 100,
    lastDist: 100,
    startAngleDeg: 0,
    lastAngleDeg: 0,
    rotateLocked: false,
    tiltLocked: false,
    tiltAccumY: 0,
    lastMidX: 0,
    lastMidY: 0,
    lastY1: 0,
    lastY2: 0,
    velSamples: [],
    lastTapTs: 0,
    lastTapX: 0,
    lastTapY: 0
  });

  const mouseDragRef = useRef<{
    active: boolean;
    mode: "pan" | "orient";
    dragActivated: boolean;
    didReleaseFollow: boolean;
    pointerId: number | null;
    moved: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    velSamples: VelocitySample[];
  }>({
    active: false,
    mode: "pan",
    dragActivated: false,
    didReleaseFollow: false,
    pointerId: null,
    moved: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    velSamples: []
  });

  const isUserInteracting = useCallback(() => {
    const t = touchRef.current;
    const m = mouseDragRef.current;
    return t.panning || t.pinching || m.active || inertiaRef.current.active;
  }, []);

  const emitPoseIfChanged = useCallback((bearing: number, tilt: number) => {
    const rb = Math.round(bearing * 2) / 2;
    const rt = Math.round(tilt * 2) / 2;
    const prev = lastPoseEmitRef.current;
    if (prev.bearing !== rb || prev.tilt !== rt) {
      lastPoseEmitRef.current = { bearing: rb, tilt: rt };
      window.dispatchEvent(new CustomEvent("moryongo:pose", { detail: { bearing: rb, tilt: rt } }));
    }
  }, []);

  const disposeTileImage = useCallback((img: CachedTileImg) => {
    if (img._inFlight) {
      img._inFlight = false;
      inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
    }
    img.onload = null;
    img.onerror = null;
    try {
      img.src = "";
    } catch {
      // Ignore abort errors
    }
  }, []);

  const measureCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      isCanvasVisibleRef.current = false;
      return sizeRef.current;
    }
    // Skip measurement while kept alive in a hidden background tab so cached geometry stays intact
    if (canvas.offsetParent === null) {
      isCanvasVisibleRef.current = false;
      return sizeRef.current;
    }
    const parent = canvas.parentElement;
    const parentRect = parent ? parent.getBoundingClientRect() : null;
    const canvasRect = parentRect && parentRect.width > 10 ? null : canvas.getBoundingClientRect();
    const activeRect = parentRect && parentRect.width > 10 ? parentRect : canvasRect;
    const vpW = (window.visualViewport && window.visualViewport.width) || window.innerWidth || 360;
    const vpH = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 640;
    const fallbackH = Math.max(240, vpH - (isMapFullscreen ? 0 : 72));
    const w = Math.max(
      1,
      Math.round(
        parentRect && parentRect.width > 10
          ? parentRect.width
          : canvasRect && canvasRect.width > 10
            ? canvasRect.width
            : vpW
      )
    );
    const h = Math.max(
      1,
      Math.round(
        parentRect && parentRect.height > 10
          ? parentRect.height
          : canvasRect && canvasRect.height > 10
            ? canvasRect.height
            : fallbackH
      )
    );
    const rawDpr = window.devicePixelRatio || 1;
    const safeDpr = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
    const dpr = Math.max(1, Math.min(perfProfileRef.current.maxDpr, safeDpr));
    isCanvasVisibleRef.current = w > 1 && h > 1;
    sizeRef.current = {
      w,
      h,
      dpr,
      rectLeft: activeRect ? activeRect.left : 0,
      rectTop: activeRect ? activeRect.top : 0
    };
    return sizeRef.current;
  }, [isMapFullscreen]);

  useEffect(() => {
    if (tileCacheClearTick > 0) {
      tileCacheRef.current.forEach((img) => disposeTileImage(img));
      tileCacheRef.current.clear();
      inFlightTilesRef.current = 0;
    }
  }, [tileCacheClearTick, disposeTileImage]);

  // Clear failed tile markers automatically when connectivity returns
  useEffect(() => {
    const onOnline = () => {
      let cleared = 0;
      tileCacheRef.current.forEach((img, key) => {
        if (img._failed) {
          disposeTileImage(img);
          tileCacheRef.current.delete(key);
          cleared += 1;
        }
      });
      if (cleared > 0 && !drawRafRef.current) {
        drawRafRef.current = requestAnimationFrame(() => {
          drawRafRef.current = null;
          drawCanvasRef.current();
        });
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [disposeTileImage]);

  // Sync external camera updates (search, quick pill, Locate GPS) WITHOUT ever interrupting active user drag/pinch/inertia
  useEffect(() => {
    const prevProp = lastPropCamRef.current;
    const changed =
      prevProp.lat !== camera.lat || prevProp.lng !== camera.lng || prevProp.zoom !== camera.zoom;
    lastPropCamRef.current = camera;
    if (!changed) return;

    if (!Number.isFinite(camera.lat) || !Number.isFinite(camera.lng) || !Number.isFinite(camera.zoom)) {
      return;
    }

    const committed = lastCommittedCamRef.current;
    if (
      committed &&
      Math.abs(committed.lat - camera.lat) < 1e-7 &&
      Math.abs(committed.lng - camera.lng) < 1e-7 &&
      Math.abs(committed.zoom - camera.zoom) < 1e-4
    ) {
      return;
    }

    // Never hijack camera while user fingers are touching/dragging/pinching or flick inertia is gliding
    if (isUserInteracting()) {
      return;
    }

    const fly = flyRef.current;
    if (
      fly.active &&
      Math.abs(fly.targetLat - camera.lat) < 1e-5 &&
      Math.abs(fly.targetLng - camera.lng) < 1e-5 &&
      Math.abs(fly.targetZoom - camera.zoom) < 1e-2
    ) {
      return;
    }

    if (fly.rafId) {
      cancelAnimationFrame(fly.rafId);
      fly.rafId = null;
    }
    fly.active = false;

    if (animRef.current.rafId) {
      cancelAnimationFrame(animRef.current.rafId);
      animRef.current.rafId = null;
    }
    animRef.current.active = false;
    animRef.current.targetZoom = clampZoom(camera.zoom);
    allowGlobalViewRef.current = isOutsideIslandViewBounds(camera.lat, camera.lng);
    camRef.current = clampCameraPose(
      {
        lat: camera.lat,
        lng: camera.lng,
        zoom: camera.zoom,
        bearing: camRef.current.bearing,
        tilt: camRef.current.tilt
      },
      allowGlobalViewRef.current
    );
  }, [camera, isUserInteracting]);

  const drawCanvas = useCallback(() => {
    if (drawRafRef.current) {
      cancelAnimationFrame(drawRafRef.current);
      drawRafRef.current = null;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof document !== "undefined" && document.hidden) return;
    if (!isCanvasVisibleRef.current) return;
    let { w, h, dpr } = sizeRef.current;
    if (w < 10 || h < 10) {
      ({ w, h, dpr } = measureCanvasSize());
      if (!isCanvasVisibleRef.current) return;
    }
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = (ctxRef.current ??= canvas.getContext("2d", { alpha: false }));
    if (!ctx) return;

    const perf = perfProfileRef.current;
    const isGestureActive =
      (touchRef.current.panning && touchRef.current.dragActivated) ||
      touchRef.current.pinching ||
      inertiaRef.current.active;
    const isMobileGesture = perf.isMobile && isGestureActive;
    const textCache = textWidthCacheRef.current;
    const measureTextCached = (font: string, text: string): number => {
      const key = `${font}\0${text}`;
      const hit = textCache.get(key);
      if (hit !== undefined) return hit;
      if (ctx.font !== font) ctx.font = font;
      const measured = ctx.measureText(text).width;
      if (textCache.size >= 800) {
        const oldestKey = textCache.keys().next().value;
        if (oldestKey !== undefined) textCache.delete(oldestKey);
      }
      textCache.set(key, measured);
      return measured;
    };
    const getScratch = (pointCount: number): Float32Array => {
      const needed = pointCount * 2;
      if (routeScratchBufRef.current.length < needed) {
        routeScratchBufRef.current = new Float32Array(Math.max(4096, needed));
      }
      return routeScratchBufRef.current;
    };

    try {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (perf.isMobile) {
      ctx.imageSmoothingQuality = isMobileGesture ? "low" : "medium";
    }

    const { lat, lng, zoom, bearing, tilt } = camRef.current;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) {
      camRef.current = {
        lat: MAP_CAMERA_LIMITS.fallbackLat,
        lng: MAP_CAMERA_LIMITS.fallbackLng,
        zoom: MAP_CAMERA_LIMITS.fallbackZoom,
        bearing: 0,
        tilt: 0
      };
      return;
    }
    if (liveCameraRef) {
      liveCameraRef.current = {
        lat,
        lng,
        zoom,
        bearing,
        tilt,
        interacting: isGestureActive
      };
    }
    const frameNowMs = Date.now();
    const viewBounds = computeViewportBoundsDegrees(lat, lng, zoom, w, h, bearing, tilt, 140);
    const isInsideViewBounds = (la: number, lo: number): boolean =>
      la >= viewBounds.minLat &&
      la <= viewBounds.maxLat &&
      lo >= viewBounds.minLng &&
      lo <= viewBounds.maxLng;

    const style = prefs.mapStyle || "osm";
    const baseNightFactor =
      style === "night"
        ? nightPrefs.mode === "day"
          ? 0
          : 1
        : displayNightFactor;
    const effectiveNightFactor =
      typeof nightFactorOverride === "number" && Number.isFinite(nightFactorOverride)
        ? Math.max(0, Math.min(1, nightFactorOverride))
        : baseNightFactor;
    const isSunriseOn = morningState.isActive && style !== "night" && nightFactorOverride === null;
    const effectiveStreetlightFactor =
      typeof nightFactorOverride === "number" && Number.isFinite(nightFactorOverride)
        ? Math.max(0, Math.min(1, nightFactorOverride))
        : style === "night"
          ? nightPrefs.mode === "day"
            ? 0
            : 1
          : isSunriseOn
            ? Math.min(effectiveNightFactor, morningState.streetlightFadeFactor)
            : effectiveNightFactor;
    const isNight = effectiveNightFactor >= 0.45;
    const isIsland = style === "parchment";
    const isDarkSurface = isNight || style === "satellite";
    const mapTheme = getMapSurfaceTheme(isDarkSurface);
    const canvasLabelBoxes: LabelRect[] = [];
    const nightWeatherCat = activeBundle?.current?.category ?? null;
    const tiltScale = getTiltScale(tilt);
    const isFastMoving =
      inertiaRef.current.active &&
      Math.hypot(inertiaRef.current.vx, inertiaRef.current.vy) > 0.75;

    const worldSize = 256 * Math.pow(2, zoom);
    const cx = lngToWorldX(lng, zoom);
    const cy = latToWorldY(lat, zoom);
    const toScreen = (lo: number, la: number): [number, number] =>
      worldDeltaToScreen(
        lngToWorldX(lo, zoom) - cx,
        latToWorldY(la, zoom) - cy,
        w,
        h,
        bearing,
        tilt
      );

    // Backdrop ocean (harmonized across Street, Vector, Satellite, Night)
    ctx.fillStyle = getOceanBackdropColor(style, isNight);
    ctx.fillRect(0, 0, w, h);

    const drawIslandVectorBase = (darkMode: boolean) => {
      const baseTheme = getMapSurfaceTheme(darkMode);
      const coastStepPx = isMobileGesture ? 5 : 0;
      const drawPrecomputedPoly = (
        poly: PrecomputedMercatorPolyline,
        fill: string,
        stroke: string,
        lw = 2.0
      ) => {
        const scratch = getScratch(poly.count);
        const vertCount = projectDecimatedPolyline(
          poly,
          worldSize,
          cx,
          cy,
          w,
          h,
          bearing,
          tilt,
          coastStepPx,
          scratch,
          60
        );
        if (vertCount < 3) return;
        ctx.beginPath();
        ctx.moveTo(scratch[0], scratch[1]);
        for (let i = 1; i < vertCount; i++) {
          ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      drawPrecomputedPoly(
        PRECOMPUTED_MAIN_COASTLINE,
        baseTheme.land,
        baseTheme.shoreline,
        darkMode ? 1.8 : 2.2
      );
      drawPrecomputedPoly(PRECOMPUTED_MANIWAYA_COASTLINE, baseTheme.land, baseTheme.shoreline, 1.6);
      TRES_REYES.forEach(([lo, la]) => {
        if (!isInsideViewBounds(la, lo)) return;
        const [x, y] = toScreen(lo, la);
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = baseTheme.land;
        ctx.fill();
        ctx.strokeStyle = baseTheme.shoreline;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
    };

    if (isNight || isIsland) {
      drawIslandVectorBase(isNight);
    }

    const reportTileHealth = (
      status: "idle" | "loading" | "ready" | "error",
      loaded: number,
      failed: number,
      pending: number
    ) => {
      // Only emit on actual style/status transitions and never during active touch/mouse/inertia gestures
      // (MapScreen only reads tileHealth.status === "error", preventing 15-40 provider re-renders per drag)
      if (isUserInteracting()) return;
      const sig = `${style}:${status}`;
      if (sig !== lastHealthSigRef.current) {
        lastHealthSigRef.current = sig;
        setTileHealth({ status, loaded, failed, pending, style });
      }
    };

    if (style === "osm" || style === "satellite" || style === "night") {
      const maxTz =
        style === "satellite"
          ? 18
          : style === "night" || effectiveNightFactor > 0.01
            ? 16
            : 17;
      const tz = Math.max(9, Math.min(maxTz, Math.round(zoom)));
      const scale = Math.pow(2, zoom - tz);
      const tileSize = 256 * scale;
      const n = Math.pow(2, tz);
      const centerTileX = lngToWorldX(lng, tz) / 256;
      const centerTileY = latToWorldY(lat, tz) / 256;

      // Expand tile grid coverage cleanly when rotated or tilted so corners never show blank gaps
      const effHalfH = h / (2 * Math.max(0.55, tiltScale));
      const halfSpanX = bearing === 0 ? w / 2 : Math.hypot(w / 2, effHalfH);
      const halfSpanY = bearing === 0 ? effHalfH : halfSpanX;
      const padTiles =
        bearing === 0
          ? isGestureActive
            ? perf.tilePadInteracting
            : perf.tilePadIdle
          : perf.isMobile
            ? 0.25
            : 0.6;
      const startX = Math.floor(centerTileX - halfSpanX / tileSize - padTiles);
      const endX = Math.ceil(centerTileX + halfSpanX / tileSize + padTiles);
      const startY = Math.floor(centerTileY - halfSpanY / tileSize - padTiles);
      const endY = Math.ceil(centerTileY + halfSpanY / tileSize + padTiles);

      let loadedCount = 0;
      let failedCount = 0;
      let pendingCount = 0;
      const nowMs = frameNowMs;
      const cache = tileCacheRef.current;
      // Avoid flooding weak networks with throwaway intermediate zoom/fast-fling tiles
      const deferNewFetches =
        (touchRef.current.pinching && Math.abs(zoom - tz) > 0.32) ||
        (perf.deferTileFetchesDuringFastPan && (touchRef.current.pinching || isFastMoving));
      const maxConcurrentFetches = perf.maxConcurrentTileFetches;

      const scheduleTileRedraw = () => {
        if (
          inertiaRef.current.active ||
          animRef.current.active ||
          flyRef.current.active ||
          orientRef.current.active
        ) {
          return;
        }
        if (!drawRafRef.current) {
          drawRafRef.current = requestAnimationFrame(() => {
            drawRafRef.current = null;
            drawCanvasRef.current();
          });
        }
      };

      const drawParentTileFallback = (layerPrefix: string, sx: number, sy: number, tx: number, ty: number) => {
        for (let dz = 1; dz <= 3; dz++) {
          const pz = tz - dz;
          if (pz < 9) break;
          const factor = 1 << dz;
          const ptx = Math.floor(tx / factor);
          const pty = Math.floor(ty / factor);
          const pKey = `${layerPrefix}/${pz}/${ptx}/${pty}`;
          const pCached = cache.get(pKey);
          if (pCached && pCached.complete && pCached.naturalWidth > 0 && !pCached._failed) {
            touchLruEntry(cache, pKey, pCached);
            const subW = pCached.naturalWidth / factor;
            const subH = pCached.naturalHeight / factor;
            const sxIdx = ((tx % factor) + factor) % factor;
            const syIdx = ((ty % factor) + factor) % factor;
            ctx.drawImage(
              pCached,
              sxIdx * subW,
              syIdx * subH,
              subW,
              subH,
              sx,
              sy,
              tileSize + 0.8,
              tileSize + 0.8
            );
            return true;
          }
        }
        return false;
      };

      const drawChildTileFallback = (layerPrefix: string, sx: number, sy: number, tx: number, ty: number) => {
        const cz = tz + 1;
        if (cz > maxTz) return false;
        let drewAny = false;
        const half = tileSize * 0.5;
        for (let ox = 0; ox < 2; ox++) {
          for (let oy = 0; oy < 2; oy++) {
            const cKey = `${layerPrefix}/${cz}/${tx * 2 + ox}/${ty * 2 + oy}`;
            const cImg = cache.get(cKey);
            if (cImg && cImg.complete && cImg.naturalWidth > 0 && !cImg._failed) {
              touchLruEntry(cache, cKey, cImg);
              ctx.drawImage(cImg, sx + ox * half, sy + oy * half, half + 0.6, half + 0.6);
              drewAny = true;
            }
          }
        }
        return drewAny;
      };

      const drawTileLayer = (
        layerPrefix: string,
        urlBuilder: (z: number, x: number, y: number, step: number) => string | null,
        trackHealth: boolean
      ) => {
        for (let tx = startX; tx <= endX; tx++) {
          for (let ty = startY; ty <= endY; ty++) {
            if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
            const key = `${layerPrefix}/${tz}/${tx}/${ty}`;
            const sx = (tx - centerTileX) * tileSize;
            const sy = (ty - centerTileY) * tileSize;
            let cached = cache.get(key);

            // Allow exponential backoff retry for previously failed tiles (weak network recovery)
            if (
              cached &&
              cached._failed &&
              !deferNewFetches &&
              inFlightTilesRef.current < maxConcurrentFetches &&
              shouldRetryFailedTile(cached._failedAtMs ?? 0, cached._retryCount ?? 0, nowMs)
            ) {
              const nextRetry = (cached._retryCount ?? 0) + 1;
              disposeTileImage(cached);
              cache.delete(key);
              cached = undefined;
              const retryImg = new Image() as CachedTileImg;
              retryImg.decoding = "async";
              retryImg._fallbackStep = 0;
              retryImg._failed = false;
              retryImg._retryCount = nextRetry;
              retryImg._inFlight = true;
              inFlightTilesRef.current += 1;
              retryImg.onload = () => {
                if (retryImg._inFlight) {
                  retryImg._inFlight = false;
                  inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
                }
                scheduleTileRedraw();
              };
              retryImg.onerror = () => {
                retryImg._fallbackStep += 1;
                const nextUrl = urlBuilder(tz, tx, ty, retryImg._fallbackStep);
                if (nextUrl) {
                  retryImg.src = nextUrl;
                } else {
                  if (retryImg._inFlight) {
                    retryImg._inFlight = false;
                    inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
                  }
                  retryImg._failed = true;
                  retryImg._failedAtMs = Date.now();
                  scheduleTileRedraw();
                }
              };
              const initialUrl = urlBuilder(tz, tx, ty, 0);
              if (initialUrl) {
                retryImg.src = initialUrl;
                cache.set(key, retryImg);
                cached = retryImg;
              } else {
                retryImg._inFlight = false;
                inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
              }
            }

            if (cached && cached._failed) {
              if (!drawParentTileFallback(layerPrefix, sx, sy, tx, ty)) {
                drawChildTileFallback(layerPrefix, sx, sy, tx, ty);
              }
              if (trackHealth) failedCount += 1;
              continue;
            }
            if (cached && cached.complete && cached.naturalWidth > 0) {
              touchLruEntry(cache, key, cached);
              ctx.drawImage(cached, sx, sy, tileSize + 0.8, tileSize + 0.8);
              if (trackHealth) loadedCount += 1;
            } else {
              const drewParent = drawParentTileFallback(layerPrefix, sx, sy, tx, ty);
              if (!drewParent) {
                drawChildTileFallback(layerPrefix, sx, sy, tx, ty);
              }
              if (!cached) {
                if (deferNewFetches || inFlightTilesRef.current >= maxConcurrentFetches) {
                  if (trackHealth) pendingCount += 1;
                  continue;
                }
                if (trackHealth) pendingCount += 1;
                const img = new Image() as CachedTileImg;
                img.decoding = "async";
                img._fallbackStep = 0;
                img._failed = false;
                img._retryCount = 0;
                img._inFlight = true;
                inFlightTilesRef.current += 1;
                img.onload = () => {
                  if (img._inFlight) {
                    img._inFlight = false;
                    inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
                  }
                  scheduleTileRedraw();
                };
                img.onerror = () => {
                  img._fallbackStep += 1;
                  const nextUrl = urlBuilder(tz, tx, ty, img._fallbackStep);
                  if (nextUrl) {
                    img.src = nextUrl;
                  } else {
                    if (img._inFlight) {
                      img._inFlight = false;
                      inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
                    }
                    img._failed = true;
                    img._failedAtMs = Date.now();
                    scheduleTileRedraw();
                  }
                };
                const initialUrl = urlBuilder(tz, tx, ty, 0);
                if (initialUrl) img.src = initialUrl;
                else {
                  img._inFlight = false;
                  inFlightTilesRef.current = Math.max(0, inFlightTilesRef.current - 1);
                  img._failed = true;
                  img._failedAtMs = nowMs;
                }
                cache.set(key, img);
              } else {
                if (trackHealth) pendingCount += 1;
              }
            }
          }
        }
      };

      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (tilt > 0) ctx.scale(1, tiltScale);
      if (bearing !== 0) ctx.rotate((-bearing * Math.PI) / 180);

      const nightTileUrlBuilder = (z: number, x: number, y: number, step: number) => {
        if (step === 0)
          return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
        if (step === 1)
          return `https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
        return null;
      };
      const nightLabelsUrlBuilder = (z: number, x: number, y: number, step: number) => {
        if (step === 0)
          return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`;
        if (step === 1)
          return `https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`;
        return null;
      };
      const dayStreetUrlBuilder = (z: number, x: number, y: number, step: number) => {
        if (step === 0)
          return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
        if (step === 1)
          return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
        if (step === 2)
          return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
        return null;
      };

      if (style === "satellite") {
        drawTileLayer(
          "satellite",
          (z, x, y, step) => {
            if (step === 0)
              return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
            if (step === 1)
              return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
            return null;
          },
          true
        );
      } else if (effectiveNightFactor >= 0.99) {
        // Full Night Vision: keyless Esri Dark Gray Base + Reference labels
        drawTileLayer("night", nightTileUrlBuilder, true);
        drawTileLayer("night_labels", nightLabelsUrlBuilder, false);
      } else if (effectiveNightFactor <= 0.01) {
        // Full Daytime: keyless Esri World Street Map tiles
        drawTileLayer("osm", dayStreetUrlBuilder, true);
      } else {
        // Smooth zero-reload day <-> night transition cross-fade (preserves cached tiles)
        drawTileLayer("osm", dayStreetUrlBuilder, effectiveNightFactor < 0.5);
        ctx.save();
        ctx.globalAlpha = effectiveNightFactor;
        drawTileLayer("night", nightTileUrlBuilder, effectiveNightFactor >= 0.5);
        drawTileLayer("night_labels", nightLabelsUrlBuilder, false);
        ctx.restore();
      }

      if (style === "satellite" && satelliteLabelsEnabled) {
        drawTileLayer(
          "satellite_labels",
          (z, x, y, step) => {
            if (step === 0)
              return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
            if (step === 1)
              return `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
            return null;
          },
          false
        );
      }

      ctx.restore();

      // Subtle sunset twilight wash, satellite night shading & user brightness balance
      if (effectiveNightFactor > 0.005) {
        drawTwilightAtmosphereWash(
          ctx,
          w,
          h,
          effectiveNightFactor,
          nightPrefs.nightBrightness,
          style === "satellite",
          nightWeatherCat,
          isSunriseOn
        );
      }
      // Automatic Sunrise & Soft Morning Atmosphere (drawn BELOW roads, routes, GPS, and labels)
      if (isSunriseOn) {
        drawSunriseBaseAtmosphere(ctx, w, h, morningState, {
          isSatelliteBase: style === "satellite",
          isLowEnd: perf.tier === "mobile_low_end",
          nowMs: frameNowMs,
          reducedMotion: effectiveReducedMotion,
          animationsEnabled: nightPrefs.animationsEnabled && nightPrefs.sunriseAnimationEnabled
        });
      }

      // Strict LRU eviction to keep decoded WebView bitmap memory bounded on lower-end Android phones
      if (cache.size > tileCacheLimitRef.current) {
        pruneLruCache(cache, tileCacheLimitRef.current, disposeTileImage);
      }

      const nextStatus =
        failedCount >= 2 && loadedCount === 0
          ? "error"
          : pendingCount > 0 && loadedCount === 0
            ? "loading"
            : "ready";
      reportTileHealth(nextStatus, loadedCount, failedCount, pendingCount);
    } else {
      reportTileHealth("ready", 0, 0, 0);
      if (effectiveNightFactor > 0.005) {
        drawTwilightAtmosphereWash(
          ctx,
          w,
          h,
          effectiveNightFactor,
          nightPrefs.nightBrightness,
          false,
          nightWeatherCat,
          isSunriseOn
        );
      }
      if (isSunriseOn) {
        drawSunriseBaseAtmosphere(ctx, w, h, morningState, {
          isSatelliteBase: false,
          isLowEnd: perf.tier === "mobile_low_end",
          nowMs: frameNowMs,
          reducedMotion: effectiveReducedMotion,
          animationsEnabled: nightPrefs.animationsEnabled && nightPrefs.sunriseAnimationEnabled
        });
      }
      ctx.save();
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        if (!isInsideViewBounds(mLat, mLng)) continue;
        const [mx, my] = toScreen(mLng, mLat);
        drawCartoHaloText(ctx, mName, mx, my - 10, mapTheme.muniTitle, "center");
      }
      ctx.restore();
    }

    // Real NASA GIBS WMTS JMA Himawari-9 Band 13 Clean Infrared satellite cloud overlay (max zoom z6)
    // Uses exact Mercator sub-tile cropping & gesture-gated fetch so mobile panning stays 60fps.
    if (weatherLayers.satelliteCloud) {
      const sz = Math.max(1, Math.min(satellite.maxZoom || 6, Math.floor(zoom)));
      const sScale = Math.pow(2, zoom - sz);
      const sTileDrawSize = 256 * sScale;
      const sN = Math.pow(2, sz);
      const sCenterX = lngToWorldX(lng, sz) / 256;
      const sCenterY = latToWorldY(lat, sz) / 256;
      const effHalfHS = h / (2 * Math.max(0.55, tiltScale));
      const halfSpanXS = bearing === 0 ? w / 2 : Math.hypot(w / 2, effHalfHS);
      const halfSpanYS = bearing === 0 ? effHalfHS : halfSpanXS;
      const sStartX = Math.floor(sCenterX - halfSpanXS / sTileDrawSize);
      const sEndX = Math.ceil(sCenterX + halfSpanXS / sTileDrawSize);
      const sStartY = Math.floor(sCenterY - halfSpanYS / sTileDrawSize);
      const sEndY = Math.ceil(sCenterY + halfSpanYS / sTileDrawSize);
      const rCache = radarTileCacheRef.current;
      const dateIso = satellite.selectedDateIso || "default";

      const scheduleSatRedraw = () => {
        if (
          inertiaRef.current.active ||
          animRef.current.active ||
          flyRef.current.active ||
          orientRef.current.active
        ) {
          return;
        }
        if (!drawRafRef.current) {
          drawRafRef.current = requestAnimationFrame(() => {
            drawRafRef.current = null;
            drawCanvasRef.current();
          });
        }
      };

      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (tilt > 0) ctx.scale(1, tiltScale);
      if (bearing !== 0) ctx.rotate((-bearing * Math.PI) / 180);
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = Math.max(0.15, Math.min(0.85, satellite.opacity || 0.48));
      ctx.imageSmoothingEnabled = true;

      for (let sx = sStartX; sx <= sEndX; sx++) {
        for (let sy = sStartY; sy <= sEndY; sy++) {
          if (sx < 0 || sy < 0 || sx >= sN || sy >= sN) continue;
          const sKey = `gibs:${dateIso}/${sz}/${sx}/${sy}`;
          let sImg = rCache.get(sKey);
          if (!sImg && !isGestureActive) {
            const sUrl = buildGibsHimawariTileUrl(dateIso, sz, sx, sy);
            if (sUrl) {
              const img = new Image() as HTMLImageElement & { _failed?: boolean };
              img.crossOrigin = "anonymous";
              img.decoding = "async";
              img._failed = false;
              img.onload = scheduleSatRedraw;
              img.onerror = () => {
                img._failed = true;
              };
              img.src = sUrl;
              rCache.set(sKey, img);
              sImg = img;
            }
          }
          if (sImg && sImg.complete && sImg.naturalWidth > 0 && !sImg._failed) {
            rCache.delete(sKey);
            rCache.set(sKey, sImg);

            const tileLeft = (sx - sCenterX) * sTileDrawSize;
            const tileTop = (sy - sCenterY) * sTileDrawSize;
            const clipLeft = Math.max(tileLeft, -halfSpanXS - 2);
            const clipTop = Math.max(tileTop, -halfSpanYS - 2);
            const clipRight = Math.min(tileLeft + sTileDrawSize, halfSpanXS + 2);
            const clipBottom = Math.min(tileTop + sTileDrawSize, halfSpanYS + 2);
            if (clipRight <= clipLeft || clipBottom <= clipTop) continue;

            const srcX = ((clipLeft - tileLeft) / sTileDrawSize) * sImg.naturalWidth;
            const srcY = ((clipTop - tileTop) / sTileDrawSize) * sImg.naturalHeight;
            const srcW = ((clipRight - clipLeft) / sTileDrawSize) * sImg.naturalWidth;
            const srcH = ((clipBottom - clipTop) / sTileDrawSize) * sImg.naturalHeight;
            ctx.drawImage(
              sImg,
              srcX,
              srcY,
              Math.max(1, srcW),
              Math.max(1, srcH),
              clipLeft,
              clipTop,
              clipRight - clipLeft + 0.5,
              clipBottom - clipTop + 0.5
            );
          }
        }
      }
      ctx.restore();
    }

    // Real RainViewer v2 observed radar tile overlay (past frames only; max zoom z7 on 2026 free tier)
    // Uses exact Mercator sub-tile cropping so Android WebView GPUs stay fast even at street zoom z15+.
    if (weatherLayers.rainfallRadar && radar.host && activeRadarFrame) {
      const rz = Math.max(1, Math.min(radar.maxZoom || 7, Math.floor(zoom)));
      const rScale = Math.pow(2, zoom - rz);
      const rTileDrawSize = 256 * rScale;
      const rN = Math.pow(2, rz);
      const rCenterX = lngToWorldX(lng, rz) / 256;
      const rCenterY = latToWorldY(lat, rz) / 256;
      const effHalfHR = h / (2 * Math.max(0.55, tiltScale));
      const halfSpanXR = bearing === 0 ? w / 2 : Math.hypot(w / 2, effHalfHR);
      const halfSpanYR = bearing === 0 ? effHalfHR : halfSpanXR;
      const rStartX = Math.floor(rCenterX - halfSpanXR / rTileDrawSize);
      const rEndX = Math.ceil(rCenterX + halfSpanXR / rTileDrawSize);
      const rStartY = Math.floor(rCenterY - halfSpanYR / rTileDrawSize);
      const rEndY = Math.ceil(rCenterY + halfSpanYR / rTileDrawSize);
      const rCache = radarTileCacheRef.current;

      const scheduleRadarRedraw = () => {
        if (
          inertiaRef.current.active ||
          animRef.current.active ||
          flyRef.current.active ||
          orientRef.current.active
        ) {
          return;
        }
        if (!drawRafRef.current) {
          drawRafRef.current = requestAnimationFrame(() => {
            drawRafRef.current = null;
            drawCanvasRef.current();
          });
        }
      };

      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (tilt > 0) ctx.scale(1, tiltScale);
      if (bearing !== 0) ctx.rotate((-bearing * Math.PI) / 180);
      ctx.globalAlpha = 0.56;
      ctx.imageSmoothingEnabled = true;

      for (let rx = rStartX; rx <= rEndX; rx++) {
        for (let ry = rStartY; ry <= rEndY; ry++) {
          if (rx < 0 || ry < 0 || rx >= rN || ry >= rN) continue;
          const rKey = `${activeRadarFrame.path}/${rz}/${rx}/${ry}`;
          let rImg = rCache.get(rKey);
          if (!rImg && !isGestureActive) {
            const rUrl = buildRainViewerTileUrl(radar.host, activeRadarFrame.path, rz, rx, ry);
            if (rUrl) {
              const img = new Image() as HTMLImageElement & { _failed?: boolean };
              img.crossOrigin = "anonymous";
              img.decoding = "async";
              img._failed = false;
              img.onload = scheduleRadarRedraw;
              img.onerror = () => {
                img._failed = true;
              };
              img.src = rUrl;
              rCache.set(rKey, img);
              rImg = img;
            }
          }
          if (rImg && rImg.complete && rImg.naturalWidth > 0 && !rImg._failed) {
            // LRU touch
            rCache.delete(rKey);
            rCache.set(rKey, rImg);

            const tileLeft = (rx - rCenterX) * rTileDrawSize;
            const tileTop = (ry - rCenterY) * rTileDrawSize;
            const clipLeft = Math.max(tileLeft, -halfSpanXR - 2);
            const clipTop = Math.max(tileTop, -halfSpanYR - 2);
            const clipRight = Math.min(tileLeft + rTileDrawSize, halfSpanXR + 2);
            const clipBottom = Math.min(tileTop + rTileDrawSize, halfSpanYR + 2);
            if (clipRight <= clipLeft || clipBottom <= clipTop) continue;

            const srcX = ((clipLeft - tileLeft) / rTileDrawSize) * rImg.naturalWidth;
            const srcY = ((clipTop - tileTop) / rTileDrawSize) * rImg.naturalHeight;
            const srcW = ((clipRight - clipLeft) / rTileDrawSize) * rImg.naturalWidth;
            const srcH = ((clipBottom - clipTop) / rTileDrawSize) * rImg.naturalHeight;
            ctx.drawImage(
              rImg,
              srcX,
              srcY,
              Math.max(1, srcW),
              Math.max(1, srcH),
              clipLeft,
              clipTop,
              clipRight - clipLeft + 0.5,
              clipBottom - clipTop + 0.5
            );
          }
        }
      }
      ctx.restore();
    }

    // Strict LRU cap on shared weather overlay bitmaps so playback/satellite never leaks mobile RAM
    if (weatherLayers.rainfallRadar || weatherLayers.satelliteCloud) {
      const rCache = radarTileCacheRef.current;
      const cap = weatherLayers.rainfallRadar && weatherLayers.satelliteCloud ? 32 : 24;
      while (rCache.size > cap) {
        const oldestKey = rCache.keys().next().value;
        if (!oldestKey) break;
        const oldImg = rCache.get(oldestKey);
        if (oldImg) {
          oldImg.onload = null;
          oldImg.onerror = null;
          oldImg.src = "";
        }
        rCache.delete(oldestKey);
      }
    }

    drawSolarVisionOverlay({
      ctx,
      w,
      h,
      cx,
      cy,
      zoom,
      bearing,
      tilt,
      worldSize,
      isDarkSurface,
      isMobileGesture,
      solarPrefs,
      solarSamples: solarMunicipalSamples
    });

    drawHeatVisionOverlay({
      ctx,
      w,
      h,
      cx,
      cy,
      zoom,
      bearing,
      tilt,
      worldSize,
      isDarkSurface,
      heatVisionPrefs,
      heatVisionSamples: heatVisionMunicipalSamples,
      heatVisionThresholds
    });

    const layers = mapLayers || defaultMapLayersState();
    const showRoutesLayer = !!layers.jeepney_routes;
    const showStopsLayer = !!layers.all_stops;
    const showMuniBoundaries = !!layers.municipality_boundaries;
    const showBrgyInfo = !!layers.barangay_info;
    const showTricycleFares = layers.tricycle_fare_pins !== false;
    const showPortsTerminals = !!layers.ports_terminals;
    const showActiveJourney = !!layers.active_journey;
    const showSavedPlaces = !!layers.saved_places;
    const showLiveShared = !!layers.live_shared_locations;
    const showParksNatural = !!layers.parks_natural;
    const showCoastBeaches = !!layers.coastlines_beaches;
    const showRivers = !!layers.rivers_waterways;
    const showBrgyBoundaries = !!layers.barangay_boundaries;
    const showRoadsLayer = !!layers.roads_streets;
    const showSubdivisionsSitios = layers.subdivisions_sitios !== false;
    const showResBuildings = !!layers.residential_buildings;
    const showComBuildings = !!layers.commercial_buildings;

    const drawEnvFeatureList = (
      list: (typeof precomputedEnvByLayer)[string] | undefined,
      strokeCol: string,
      fillCol: string,
      lineW: number,
      dash?: number[]
    ) => {
      if (!list || !list.length) return;
      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.fillStyle = fillCol;
      ctx.lineWidth = lineW;
      if (dash) ctx.setLineDash(dash);
      const envMinStepPx = isMobileGesture ? 3 : 0;
      const pointStroke = isDarkSurface ? "rgba(15,23,42,0.9)" : "rgba(255,255,255,0.92)";
      for (const item of list) {
        const f = item.feature;
        if (!f.coords || !f.coords.length) continue;
        if (f.isPoint) {
          if (zoom < 11.8) continue;
          if (!isInsideViewBounds(f.coords[0][1], f.coords[0][0])) continue;
          const [px, py] = toScreen(f.coords[0][0], f.coords[0][1]);
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = strokeCol;
          ctx.fill();
          ctx.save();
          ctx.strokeStyle = pointStroke;
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        } else if (item.poly && item.poly.count >= 2) {
          const scratch = getScratch(item.poly.count);
          const vertCount = projectDecimatedPolyline(
            item.poly,
            worldSize,
            cx,
            cy,
            w,
            h,
            bearing,
            tilt,
            envMinStepPx,
            scratch,
            30
          );
          if (vertCount < 2) continue;
          ctx.beginPath();
          ctx.moveTo(scratch[0], scratch[1]);
          for (let i = 1; i < vertCount; i++) {
            ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
          }
          if (f.isPolygon) {
            ctx.closePath();
            ctx.fill();
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    // GEOGRAPHY LAYERS (zOrder 4-6)
    if (showParksNatural) {
      drawEnvFeatureList(precomputedEnvByLayer.parks_natural, mapTheme.parksStroke, mapTheme.parksFill, 1.3);
    }
    if (showCoastBeaches) {
      const coastScratch = getScratch(PRECOMPUTED_MAIN_COASTLINE.count);
      const coastVerts = projectDecimatedPolyline(
        PRECOMPUTED_MAIN_COASTLINE,
        worldSize,
        cx,
        cy,
        w,
        h,
        bearing,
        tilt,
        isMobileGesture ? 3 : 0,
        coastScratch,
        30
      );
      if (coastVerts >= 2) {
        ctx.save();
        ctx.strokeStyle = mapTheme.coastStroke;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(coastScratch[0], coastScratch[1]);
        for (let i = 1; i < coastVerts; i++) {
          ctx.lineTo(coastScratch[i * 2], coastScratch[i * 2 + 1]);
        }
        ctx.stroke();
        ctx.restore();
      }
      drawEnvFeatureList(
        precomputedEnvByLayer.coastlines_beaches,
        mapTheme.beachStroke,
        mapTheme.beachFill,
        1.5
      );
    }
    if (showRivers) {
      drawEnvFeatureList(
        precomputedEnvByLayer.rivers_waterways,
        mapTheme.riverStroke,
        mapTheme.riverFill,
        1.5
      );
    }

    // Municipality Boundaries (zOrder 10)
    const muniHits: HitMuni[] = [];
    if (showMuniBoundaries) {
      const ringMinStepPx = isMobileGesture ? 3 : 0;
      for (const mb of precomputedMuniBoundaries) {
        if (!mb.rings.length) continue;
        ctx.save();
        ctx.strokeStyle = mb.color;
        ctx.fillStyle = mb.color;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([6, 4]);
        for (const ringPoly of mb.rings) {
          const scratch = getScratch(ringPoly.count);
          const vertCount = projectDecimatedPolyline(
            ringPoly,
            worldSize,
            cx,
            cy,
            w,
            h,
            bearing,
            tilt,
            ringMinStepPx,
            scratch,
            30
          );
          if (vertCount < 3) continue;
          ctx.beginPath();
          ctx.moveTo(scratch[0], scratch[1]);
          for (let i = 1; i < vertCount; i++) {
            ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
          }
          ctx.closePath();
          ctx.globalAlpha = 0.055;
          ctx.fill();
          ctx.globalAlpha = 0.62;
          ctx.stroke();
        }
        ctx.restore();
      }

      const muniFont = `600 10.5px ${MAP_FONT_FAMILY}`;
      MUNI_CENTERS.forEach(([mName, mLat, mLng], idx) => {
        if (!isInsideViewBounds(mLat, mLng)) return;
        const [mx, my] = toScreen(mLng, mLat);
        if (mx < -40 || mx > w + 40 || my < -40 || my > h + 40) return;
        const col = MUNI_BOUNDARY_PALETTE[idx % MUNI_BOUNDARY_PALETTE.length];
        const brgyCount = muniBrgyCountMap.get(mName) || 0;
        const badgeTxt = brgyCount ? `${mName} · ${brgyCount}` : mName;
        ctx.save();
        ctx.font = muniFont;
        const tw = measureTextCached(muniFont, badgeTxt) + 22;
        const boxLeft = mx - tw / 2;
        const boxTop = my - 22;
        canvasLabelBoxes.push({ left: boxLeft, top: boxTop, right: boxLeft + tw, bottom: boxTop + 20 });
        ctx.fillStyle = mapTheme.cardBg;
        ctx.strokeStyle = mapTheme.cardBorder;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(boxLeft, boxTop, tw, 20, 7);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(boxLeft + 9, boxTop + 10, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.fillStyle = mapTheme.cardTitle;
        ctx.textAlign = "left";
        ctx.fillText(badgeTxt, boxLeft + 15, boxTop + 13.5);
        ctx.restore();
        muniHits.push({ name: mName, lat: mLat, lng: mLng, x: mx, y: my - 12 });
      });
    }

    // Barangay Boundaries, OSM Roads & Street Names, 2D Footprints
    if (showBrgyBoundaries) {
      drawEnvFeatureList(
        precomputedEnvByLayer.barangay_boundaries,
        mapTheme.brgyBoundaryStroke,
        mapTheme.brgyBoundaryFill,
        1.35,
        [4, 4]
      );
      if (settlements.length > 0 && zoom >= 11.4) {
        ctx.save();
        ctx.strokeStyle = mapTheme.brgyBoundaryStroke;
        ctx.fillStyle = mapTheme.brgyBoundaryFill;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 4]);
        for (const st of settlements) {
          if (st.kind !== "barangay" || !st.polygon || st.polygon.length < 3) continue;
          ctx.beginPath();
          let minX = Number.POSITIVE_INFINITY;
          let maxX = Number.NEGATIVE_INFINITY;
          let minY = Number.POSITIVE_INFINITY;
          let maxY = Number.NEGATIVE_INFINITY;
          st.polygon.forEach(([la, lo], i) => {
            const [px, py] = toScreen(lo, la);
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          if (maxX < -20 || minX > w + 20 || maxY < -20 || minY > h + 20) continue;
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // Only draw vector roads & street names in Vector (parchment) mode so raster tiles don't get double street labels
    if (showRoadsLayer && style === "parchment") {
      drawEnvFeatureList(
        precomputedEnvByLayer.roads_streets,
        mapTheme.roadLocal,
        "transparent",
        1.4
      );

      if (precomputedStreets.length > 0 && zoom >= 12.2) {
        ctx.save();
        ctx.lineCap = isMobileGesture ? "butt" : "round";
        ctx.lineJoin = isMobileGesture ? "bevel" : "round";
        const majorHw = new Set(["trunk", "trunk_link", "primary", "primary_link"]);
        const secondaryHw = new Set(["secondary", "secondary_link", "tertiary", "tertiary_link"]);
        const minorHw = new Set(["service", "track", "path", "footway", "cycleway", "bridleway", "steps"]);
        const detailScale = zoom >= 15.2 ? 1.25 : zoom >= 13.8 ? 1.0 : 0.85;
        const streetMinStepPx = isMobileGesture ? 2.5 : 0;

        for (const { str, poly } of precomputedStreets) {
          const hw = (str.highway || "").toLowerCase();
          const isMinor = minorHw.has(hw);
          if (isMinor && zoom < 13.8) continue;

          const scratch = getScratch(poly.count);
          const vertCount = projectDecimatedPolyline(
            poly,
            worldSize,
            cx,
            cy,
            w,
            h,
            bearing,
            tilt,
            streetMinStepPx,
            scratch,
            25
          );
          if (vertCount < 2) continue;

          ctx.beginPath();
          ctx.moveTo(scratch[0], scratch[1]);
          for (let i = 1; i < vertCount; i++) {
            ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
          }

          if (majorHw.has(hw)) {
            ctx.setLineDash([]);
            ctx.strokeStyle = mapTheme.roadMajor;
            ctx.lineWidth = 2.6 * detailScale;
          } else if (secondaryHw.has(hw)) {
            ctx.setLineDash([]);
            ctx.strokeStyle = mapTheme.roadSecondary;
            ctx.lineWidth = 1.9 * detailScale;
          } else if (isMinor) {
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = mapTheme.roadMinor;
            ctx.lineWidth = 1.0 * detailScale;
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = mapTheme.roadLocal;
            ctx.lineWidth = 1.45 * detailScale;
          }
          ctx.stroke();
        }
        ctx.setLineDash([]);

        if (zoom >= 14.0 && !isFastMoving && !(perf.deferSecondaryLabelsDuringGesture && isGestureActive)) {
          ctx.font = mapTheme.tier3Secondary.font;
          const placedStr: [number, number, string][] = [];
          const minStrDist = zoom >= 15.2 ? 96 : 134;
          for (const { str } of precomputedStreets) {
            const rawName = (str.name || "").trim();
            if (!rawName || !isInsideViewBounds(str.midLat, str.midLng)) continue;
            const [sx, sy] = toScreen(str.midLng, str.midLat);
            if (sx < 14 || sx > w - 14 || sy < 14 || sy > h - 14) continue;
            const normName = rawName.toLowerCase();
            if (
              placedStr.some(([px, py, pn]) => {
                const dist = Math.hypot(px - sx, py - sy);
                return pn === normName ? dist < minStrDist * 1.5 : dist < minStrDist;
              })
            ) {
              continue;
            }
            const lbl = rawName.slice(0, 24);
            const tw = measureTextCached(mapTheme.tier3Secondary.font, lbl);
            if (
              !tryPlaceCanvasRect(
                canvasLabelBoxes,
                { left: sx - tw / 2 - 4, top: sy - 14, right: sx + tw / 2 + 4, bottom: sy },
                w,
                h,
                6
              )
            ) {
              continue;
            }
            placedStr.push([sx, sy, normName]);
            drawCartoHaloText(ctx, lbl, sx, sy - 4, mapTheme.tier3Secondary, "center");
          }
        }
        ctx.restore();
      }
    }
    if ((showResBuildings || showComBuildings) && !is3DMode && zoom >= 14.3) {
      ctx.save();
      for (const b of sanitizedBuildings) {
        const isRes = b.category === "house";
        if (isRes && !showResBuildings) continue;
        if (!isRes && !showComBuildings) continue;
        if (!b.polygon || b.polygon.length < 3) continue;
        if (!isInsideViewBounds(b.centerLat, b.centerLng)) continue;
        const [cxB, cyB] = toScreen(b.centerLng, b.centerLat);
        if (cxB < -80 || cxB > w + 80 || cyB < -80 || cyB > h + 80) continue;
        ctx.beginPath();
        b.polygon.forEach(([bLa, bLo], i) => {
          const [px, py] = toScreen(bLo, bLa);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = isRes
          ? mapTheme.buildingResFill
          : b.category === "civic"
            ? mapTheme.buildingCivicFill
            : mapTheme.buildingBizFill;
        ctx.strokeStyle = isRes
          ? mapTheme.buildingResStroke
          : b.category === "civic"
            ? mapTheme.buildingCivicStroke
            : mapTheme.buildingBizStroke;
        ctx.lineWidth = isRes ? 0.8 : 1.05;
        ctx.fill();
        ctx.stroke();
        // Privacy guard: never label private residential houses
        if (!isRes && b.hasOfficialName && zoom >= 15.8) {
          const bLbl = b.name.slice(0, 18);
          const tw = measureTextCached(mapTheme.tier2.font, bLbl);
          if (
            tryPlaceCanvasRect(
              canvasLabelBoxes,
              { left: cxB - tw / 2 - 4, top: cyB - 10, right: cxB + tw / 2 + 4, bottom: cyB + 4 },
              w,
              h,
              5
            )
          ) {
            drawCartoHaloText(ctx, bLbl, cxB, cyB, mapTheme.tier2, "center");
          }
        }
      }
      ctx.restore();
    }

    // Smart Night Vision Lighting Layer (drawn BELOW routes, GPS dot, and place labels; fades gently at sunrise)
    if (effectiveStreetlightFactor > 0.04 && nightPrefs.lightingEnabled && ambientLightNodes.length > 0) {
      drawNightLightingLayer(ctx, {
        w,
        h,
        zoom,
        nightFactor: effectiveStreetlightFactor,
        nightBrightness: nightPrefs.nightBrightness,
        allNodes: ambientLightNodes,
        toScreen,
        viewportBounds: viewBounds,
        isMobile: perf.isMobile,
        isLowEnd: perf.tier === "mobile_low_end",
        isGestureActive,
        animationsEnabled: nightPrefs.animationsEnabled,
        animationIntensity: nightPrefs.animationIntensity,
        reducedMotion: effectiveReducedMotion,
        nowMs: frameNowMs,
        weatherCategory: nightWeatherCat
      });
    }

    // Jeepney / Ferry Routes (zOrder 20) — precomputed Mercator + mobile-only screen-space decimation
    const activeIds =
      showActiveJourney && activePlan
        ? new Set(activePlan.legs.filter((l) => l.routeId).map((l) => l.routeId as string))
        : null;
    const routeHits: HitRoute[] = [];
    const routeMinStepPx = isGestureActive
      ? perf.routeMinStepPxInteracting
      : perf.routeMinStepPxIdle;
    const routeBadgeFont = `700 8.5px ${MAP_FONT_FAMILY}`;
    for (const r of mergedRoutes) {
      const isFocusedActive = activeIds ? activeIds.has(r.id) : false;
      if (!showRoutesLayer && r.id !== highlightedRouteId && !isFocusedActive) continue;
      const poly = precomputedRoutes.get(r.id);
      if (!poly || poly.count < 2) continue;
      const scratch = getScratch(poly.count);
      const vertCount = projectDecimatedPolyline(
        poly,
        worldSize,
        cx,
        cy,
        w,
        h,
        bearing,
        tilt,
        routeMinStepPx,
        scratch
      );
      if (vertCount < 2) continue;
      const focused = (highlightedRouteId && highlightedRouteId === r.id) || isFocusedActive;
      const dimmed =
        (highlightedRouteId && highlightedRouteId !== r.id) || (activeIds && !activeIds.has(r.id));

      ctx.save();
      ctx.lineCap = isMobileGesture ? "butt" : "round";
      ctx.lineJoin = isMobileGesture ? "bevel" : "round";
      ctx.beginPath();
      ctx.moveTo(scratch[0], scratch[1]);
      for (let i = 1; i < vertCount; i++) {
        ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
      }
      // Subtle luminous outer glow for active navigation route at night so guidance stands out cleanly
      if (isNight && focused && !isMobileGesture) {
        ctx.strokeStyle = r.color || "#38BDF8";
        ctx.globalAlpha = 0.28 * Math.min(1, effectiveNightFactor);
        ctx.lineWidth = 14.0;
        ctx.stroke();
      }
      ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.88)" : "rgba(255,255,255,0.88)";
      ctx.globalAlpha = dimmed ? 0.16 : focused ? 0.96 : 0.72;
      ctx.lineWidth = focused ? 7.0 : 4.1;
      ctx.stroke();

      ctx.strokeStyle = r.color || MAP_ACCENTS.routeFallback;
      ctx.globalAlpha = dimmed ? 0.22 : focused ? 1.0 : 0.88;
      ctx.lineWidth = focused ? 4.2 : 2.3;
      ctx.stroke();

      if (!dimmed && !isMobileGesture && (focused || zoom >= 10.9)) {
        const mid = worldDeltaToScreen(
          poly.midMx * worldSize - cx,
          poly.midMy * worldSize - cy,
          w,
          h,
          bearing,
          tilt
        );
        if (mid[0] > 16 && mid[0] < w - 16 && mid[1] > 16 && mid[1] < h - 16) {
          const code = r.code || r.id;
          ctx.globalAlpha = 1;
          ctx.font = routeBadgeFont;
          const pw = measureTextCached(routeBadgeFont, code) + 8;
          const badgeLeft = mid[0] - pw / 2;
          const badgeTop = mid[1] - 7;
          if (
            focused ||
            tryPlaceCanvasRect(
              canvasLabelBoxes,
              { left: badgeLeft, top: badgeTop, right: badgeLeft + pw, bottom: badgeTop + 14 },
              w,
              h,
              6
            )
          ) {
            if (focused) {
              canvasLabelBoxes.push({
                left: badgeLeft,
                top: badgeTop,
                right: badgeLeft + pw,
                bottom: badgeTop + 14
              });
            }
            ctx.fillStyle = r.color || MAP_ACCENTS.routeFallback;
            ctx.beginPath();
            ctx.roundRect(badgeLeft, badgeTop, pw, 14, 4);
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.92)";
            ctx.lineWidth = 1.0;
            ctx.stroke();
            ctx.fillStyle = "#FFFFFF";
            ctx.textAlign = "center";
            ctx.fillText(code, mid[0], mid[1] + 2.8);
          }
        }
      }
      ctx.restore();
      if (!isMobileGesture) {
        const hitPts: [number, number][] = new Array(vertCount);
        for (let i = 0; i < vertCount; i++) {
          hitPts[i] = [scratch[i * 2], scratch[i * 2 + 1]];
        }
        routeHits.push({ route: r, pts: hitPts });
      }
    }
    ctx.globalAlpha = 1;

    // Subdivision/Sitio boundary polygons (zOrder 16) — labels render later with unified collision detection
    if (
      showSubdivisionsSitios &&
      settlements.length > 0 &&
      zoom >= 12.8 &&
      !isFastMoving &&
      !(perf.deferSecondaryLabelsDuringGesture && isGestureActive)
    ) {
      ctx.save();
      ctx.strokeStyle = mapTheme.sitioBoundaryStroke;
      ctx.fillStyle = mapTheme.sitioBoundaryFill;
      ctx.lineWidth = 1.0;
      ctx.setLineDash([3, 3]);
      for (const st of settlements) {
        if (st.kind === "barangay" || st.kind === "town" || !st.polygon || st.polygon.length < 3) continue;
        let minX = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        ctx.beginPath();
        st.polygon.forEach(([la, lo], i) => {
          const [px, py] = toScreen(lo, la);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        if (maxX < -20 || minX > w + 20 || maxY < -20 || minY > h + 20) continue;
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3D Extruded OSM Buildings
    const buildingHits: HitBuilding[] = [];
    if (is3DMode && getMapBaseStyleDef(style).supports3D && zoom >= 14.8) {
      const metersPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
      const pxPerMeter = 1 / metersPerPx;
      const projected: {
        b: OsmBuilding;
        basePts: [number, number][];
        cxB: number;
        cyB: number;
        extrudePx: number;
      }[] = [];

      const tiltExtrudeBoost = 1 + (tilt / MAP_CAMERA_LIMITS.maxTiltDeg) * 0.45;
      const maxBuildings = perf.max3DBuildings;
      for (const b of filteredBuildings) {
        if (projected.length >= maxBuildings) break;
        if (!b.polygon || b.polygon.length < 3) continue;
        if (!isInsideViewBounds(b.centerLat, b.centerLng)) continue;
        const [cxB, cyB] = toScreen(b.centerLng, b.centerLat);
        if (cxB < -120 || cxB > w + 120 || cyB < -120 || cyB > h + 120) continue;
        const basePts = b.polygon.map(([bLa, bLo]) => toScreen(bLo, bLa));
        const extrudePx = Math.max(6, Math.min(110, b.heightMeters * pxPerMeter * 0.62 * tiltExtrudeBoost));
        projected.push({ b, basePts, cxB, cyB, extrudePx });
      }
      projected.sort((a, b2) => a.cyB - b2.cyB);

      for (const item of projected) {
        const { b, basePts, cxB, cyB, extrudePx } = item;
        const isSel = selectedBuilding && selectedBuilding.id === b.id;
        const roofPts: [number, number][] = basePts.map(([x, y]) => [x, y - extrudePx]);

        const roofColor = isSel
          ? MAP_ACCENTS.selected
          : b.category === "business"
            ? mapTheme.building3DRoofBiz
            : b.category === "civic"
              ? mapTheme.building3DRoofCivic
              : b.category === "house"
                ? mapTheme.building3DRoofRes
                : mapTheme.building3DRoofOther;
        const wallLight = mapTheme.building3DWallLight;
        const wallDark = mapTheme.building3DWallDark;

        const sh = Math.max(3, Math.min(20, extrudePx * 0.36));
        ctx.beginPath();
        basePts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x + sh, y + sh * 0.55);
          else ctx.lineTo(x + sh, y + sh * 0.55);
        });
        ctx.closePath();
        ctx.fillStyle = isNight ? "rgba(0,0,0,0.36)" : "rgba(15,23,42,0.14)";
        ctx.fill();

        for (let i = 0; i < basePts.length; i++) {
          const p1 = basePts[i];
          const p2 = basePts[(i + 1) % basePts.length];
          const r1 = roofPts[i];
          const r2 = roofPts[(i + 1) % roofPts.length];
          ctx.beginPath();
          ctx.moveTo(p1[0], p1[1]);
          ctx.lineTo(p2[0], p2[1]);
          ctx.lineTo(r2[0], r2[1]);
          ctx.lineTo(r1[0], r1[1]);
          ctx.closePath();
          const dx = p2[0] - p1[0];
          ctx.fillStyle = isSel ? (dx >= 0 ? "#F2B6BE" : "#D98792") : dx >= 0 ? wallLight : wallDark;
          ctx.fill();
          if (!isMobileGesture) {
            ctx.strokeStyle = isNight ? "rgba(0,0,0,0.42)" : "rgba(15,23,42,0.14)";
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        roofPts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = roofColor;
        ctx.fill();
        ctx.strokeStyle = isSel ? "#FFFFFF" : "rgba(15,23,42,0.24)";
        ctx.lineWidth = isSel ? 2.4 : 1.0;
        ctx.stroke();

        if (!isMobileGesture && b.roofStyle === "gabled" && roofPts.length >= 3) {
          const rx = cxB;
          const ry = cyB - extrudePx - Math.max(2, Math.min(8, extrudePx * 0.16));
          ctx.beginPath();
          ctx.moveTo(roofPts[0][0], roofPts[0][1]);
          ctx.lineTo(rx, ry);
          ctx.lineTo(roofPts[Math.floor(roofPts.length / 2)][0], roofPts[Math.floor(roofPts.length / 2)][1]);
          ctx.strokeStyle = "rgba(255,255,255,0.28)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if ((!isMobileGesture && b.hasOfficialName && zoom >= 16.2) || isSel) {
          const lbl = b.name.slice(0, 22);
          drawCartoHaloText(
            ctx,
            lbl,
            cxB,
            cyB - extrudePx - 6,
            isSel ? mapTheme.tier1 : mapTheme.tier2,
            "center"
          );
          ctx.textAlign = "left";
        }

        buildingHits.push({ b, basePts, roofPts, cxB, cyB, extrudePx });
      }
    }

    // Stops & Clusters (zOrder 40) — memoized by quantized zoom to keep 1-finger pan O(visible)
    const stopHits: HitStop[] = [];
    const clusterHits: HitCluster[] = [];
    const zoomBucket = Math.round(zoom * 4);
    const stopCacheKey = `${zoomBucket}|${showStopsLayer ? 1 : 0}|${showRoutesLayer ? 1 : 0}|${showPortsTerminals ? 1 : 0}|${selectedStop?.id || ""}`;
    let singles: StopData[];
    let clusters: StopCluster[];
    if (
      stopClusterCacheRef.current.stopsRef === stops &&
      stopClusterCacheRef.current.key === stopCacheKey
    ) {
      singles = stopClusterCacheRef.current.singles;
      clusters = stopClusterCacheRef.current.clusters;
    } else {
      const visibleStops = stops.filter((s) => {
        const isSel = selectedStop && selectedStop.id === s.id;
        const isMajor =
          s.kind === "terminal" ||
          s.kind === "port" ||
          ["boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id);
        if (isSel) return true;
        // Avoid stacking redundant teal stop circles directly under P/J/T hub badges
        if (
          showPortsTerminals &&
          verifiedHubs.some(
            (hub) =>
              Math.abs(hub.lat - s.lat) < 0.0012 && Math.abs(hub.lng - s.lng) < 0.0012
          )
        ) {
          return false;
        }
        if (zoom < 11.6) {
          return isMajor && (showStopsLayer || showRoutesLayer);
        }
        return showStopsLayer || (isMajor && showRoutesLayer);
      });
      const res = showStopsLayer
        ? clusterStopsForZoom(visibleStops, zoom, selectedStop?.id)
        : { singles: visibleStops, clusters: [] };
      singles = res.singles;
      clusters = res.clusters;
      stopClusterCacheRef.current = { key: stopCacheKey, stopsRef: stops, singles, clusters };
    }

    for (const cl of clusters) {
      if (!isInsideViewBounds(cl.lat, cl.lng)) continue;
      const [x, y] = toScreen(cl.lng, cl.lat);
      if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 7.6, 0, Math.PI * 2);
      ctx.fillStyle = MAP_ACCENTS.transitPrimary;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `700 8px ${MAP_FONT_FAMILY}`;
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.fillText(String(cl.count), x, y + 2.8);
      ctx.restore();
      canvasLabelBoxes.push({ left: x - 10, top: y - 10, right: x + 10, bottom: y + 10 });
      clusterHits.push({ cluster: cl, x, y });
    }

    for (const s of singles) {
      if (!isInsideViewBounds(s.lat, s.lng)) continue;
      const isSel = selectedStop && selectedStop.id === s.id;
      const isMajor =
        s.kind === "terminal" ||
        s.kind === "port" ||
        ["boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id);
      const [x, y] = toScreen(s.lng, s.lat);
      if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
      const rad = isSel ? 6.2 : isMajor ? 4.2 : 3.0;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = isSel
        ? MAP_ACCENTS.selected
        : isMajor
          ? MAP_ACCENTS.transitTerminal
          : MAP_ACCENTS.transitPrimary;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.3;
      ctx.stroke();

      if (isSel || isMajor || zoom >= 12.1) {
        const lbl = s.name.replace(" Town Center", "");
        const labelStyle = isSel ? mapTheme.tier1 : mapTheme.tier1Muted;
        const tw = measureTextCached(labelStyle.font, lbl);
        const canDraw =
          isSel ||
          tryPlaceCanvasRect(
            canvasLabelBoxes,
            { left: x + 6, top: y - 8, right: x + 10 + tw, bottom: y + 6 },
            w,
            h,
            8
          );
        if (canDraw) {
          if (isSel) {
            canvasLabelBoxes.push({ left: x + 6, top: y - 8, right: x + 10 + tw, bottom: y + 6 });
          }
          drawCartoHaloText(ctx, lbl, x + 7.5, y + 3.2, labelStyle, "left");
        }
      }
      stopHits.push({ stop: s, x, y });
    }

    // Official Tricycle Zone Fare Pins & Non-Overlapping Price Cards (zOrder 35)
    // Always rendered directly on the map (no zoom hide gate) so passengers immediately see fares.
    const fareHits: HitFarePin[] = [];
    if (showTricycleFares && precomputedFarePins.length > 0) {
      ctx.save();
      const isDesktopCanvas = w >= 640;
      const isZoneFocused = Boolean(focusedFareZoneId);
      const showStackedCard = isZoneFocused
        ? (isDesktopCanvas && zoom >= 12.2) || zoom >= 13.8
        : (isDesktopCanvas && zoom >= 13.0) || zoom >= 14.4;
      const detailed = isZoneFocused ? zoom >= 12.0 : zoom >= 12.8;

      const fareTitleFont = `700 10px ${MAP_FONT_FAMILY}`;
      const fareRegFont = `700 8.5px ${MAP_FONT_FAMILY}`;
      const fareDiscFont = `600 8.5px ${MAP_FONT_FAMILY}`;
      const fareCompactFont = `600 9.5px ${MAP_FONT_FAMILY}`;
      const fareSubFont = `600 8px ${MAP_FONT_FAMILY}`;
      const fareOriginFont = `700 9px ${MAP_FONT_FAMILY}`;

      // Draw optional origin hub star badge when focusing an origin-based zone (e.g. Special Zone I)
      if (isZoneFocused) {
        const focusedZone = activeTricycleFareZones.find((z) => z.id === focusedFareZoneId);
        if (
          focusedZone?.origin &&
          typeof focusedZone.origin.latitude === "number" &&
          typeof focusedZone.origin.longitude === "number" &&
          isInsideViewBounds(focusedZone.origin.latitude, focusedZone.origin.longitude)
        ) {
          const [ox, oy] = toScreen(focusedZone.origin.longitude, focusedZone.origin.latitude);
          if (ox >= -80 && ox <= w + 80 && oy >= -50 && oy <= h + 50) {
            ctx.beginPath();
            ctx.arc(ox, oy, 8.5, 0, Math.PI * 2);
            ctx.fillStyle = "#1D4ED8";
            ctx.fill();
            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.font = fareOriginFont;
            ctx.fillStyle = "#FFFFFF";
            ctx.textAlign = "center";
            ctx.fillText("★", ox, oy + 3);
            const oLabel = `ORIGIN · ${focusedZone.origin.name.toUpperCase()}`;
            const oW = Math.round(measureTextCached(fareOriginFont, oLabel) + 12);
            const oH = 18;
            const oBox: LabelRect = {
              left: Math.max(6, Math.min(w - oW - 6, ox - oW / 2)),
              top: Math.max(6, oy - oH - 12),
              right: Math.max(6, Math.min(w - oW - 6, ox - oW / 2)) + oW,
              bottom: Math.max(6, oy - oH - 12) + oH
            };
            canvasLabelBoxes.push(oBox);
            ctx.fillStyle = "#1D4ED8";
            ctx.beginPath();
            ctx.roundRect(oBox.left, oBox.top, oW, oH, 6);
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.9)";
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(oLabel, oBox.left + oW / 2, oBox.top + 12);
            ctx.textAlign = "left";
          }
        }
      }

      const isOverviewCrowdedMode = !isZoneFocused && zoom < 12.1;
      const overviewDotSpacingSq = 22 * 22;
      const drawnOverviewFarePts: Array<[number, number]> = [];

      const drawSingleFarePin = (item: (typeof precomputedFarePins)[number], isSel: boolean) => {
        const pLat = item.lat;
        const pLng = item.lng;
        if (!isInsideViewBounds(pLat, pLng)) return;

        // Avoid doubling pin/label if selectedPlace is already pinned at the exact same coordinate
        if (
          selectedPlace &&
          Math.abs(selectedPlace.lat - pLat) < 0.00035 &&
          Math.abs(selectedPlace.lng - pLng) < 0.00035
        ) {
          return;
        }

        const [fx, fy] = toScreen(pLng, pLat);
        if (fx < -110 || fx > w + 110 || fy < -70 || fy > h + 70) return;

        if (!isSel && isOverviewCrowdedMode) {
          for (let k = 0; k < drawnOverviewFarePts.length; k++) {
            const dx = fx - drawnOverviewFarePts[k][0];
            const dy = fy - drawnOverviewFarePts[k][1];
            if (dx * dx + dy * dy < overviewDotSpacingSq) {
              return;
            }
          }
          drawnOverviewFarePts.push([fx, fy]);
        }

        if (isSel) {
          ctx.beginPath();
          ctx.arc(fx, fy, 15, 0, Math.PI * 2);
          ctx.fillStyle = MAP_ACCENTS.selectedSoft;
          ctx.fill();
          ctx.strokeStyle = MAP_ACCENTS.selectedRing;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        const pinRadius = isSel ? 7.2 : isZoneFocused || zoom >= 12.0 ? 5.0 : 3.8;
        ctx.beginPath();
        ctx.arc(fx, fy, pinRadius, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? MAP_ACCENTS.selected : MAP_ACCENTS.transitPrimary;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = zoom >= 11.4 || isZoneFocused || isSel ? 1.7 : 1.2;
        ctx.stroke();

        const cleanName = isSel
          ? item.cleanFull
          : detailed
            ? item.cleanDetailed
            : item.cleanCompact;
        const useThreeLine = isSel || showStackedCard;

        let boxW = 0;
        let boxH = 0;
        const compactTop = detailed ? item.compactTopDetailed : item.compactTopShort;
        const compactSub = isZoneFocused || zoom >= 11.8 ? item.compactSub : "";

        if (useThreeLine) {
          const nameW = measureTextCached(fareTitleFont, cleanName);
          const regW = measureTextCached(fareRegFont, item.regLine);
          const discW = measureTextCached(fareRegFont, item.discLine);
          boxW = Math.round(Math.max(nameW, regW, discW) + 14);
          boxH = 40;
        } else {
          const topW = measureTextCached(fareCompactFont, compactTop);
          const subW = compactSub ? measureTextCached(fareSubFont, compactSub) : 0;
          boxW = Math.round(Math.max(topW, subW) + 12);
          boxH = compactSub ? 28 : 19;
        }

        // Try 4 directions around the pin dot so fare cards never overlap each other
        const candidatePositions: Array<[number, number]> = [
          [fx - boxW / 2, fy - boxH - 10],
          [fx + 10, fy - boxH / 2],
          [fx - boxW - 10, fy - boxH / 2],
          [fx - boxW / 2, fy + 10]
        ];
        let chosenBox: LabelRect | null = null;
        for (const [cx0, cy0] of candidatePositions) {
          const cand: LabelRect = {
            left: cx0,
            top: cy0,
            right: cx0 + boxW,
            bottom: cy0 + boxH
          };
          if (isSel) {
            const clampedL = Math.max(6, Math.min(w - boxW - 6, cand.left));
            const clampedT = Math.max(6, Math.min(h - boxH - 6, cand.top));
            chosenBox = {
              left: clampedL,
              top: clampedT,
              right: clampedL + boxW,
              bottom: clampedT + boxH
            };
            canvasLabelBoxes.push(chosenBox);
            break;
          }
          if (tryPlaceCanvasRect(canvasLabelBoxes, cand, w, h, isOverviewCrowdedMode ? 9 : 6)) {
            chosenBox = cand;
            break;
          }
        }

        if (chosenBox) {
          const boxX = chosenBox.left;
          const boxY = chosenBox.top;
          ctx.fillStyle = isSel ? MAP_ACCENTS.selected : mapTheme.cardBg;
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 7);
          ctx.fill();
          ctx.strokeStyle = isSel ? "rgba(255,255,255,0.9)" : mapTheme.cardBorder;
          ctx.lineWidth = isSel ? 1.5 : 1;
          ctx.stroke();

          ctx.textAlign = "left";
          if (useThreeLine) {
            ctx.font = fareTitleFont;
            ctx.fillStyle = isSel ? "#FFFFFF" : mapTheme.cardTitle;
            ctx.fillText(cleanName, boxX + 7, boxY + 12.5);

            ctx.font = fareRegFont;
            ctx.fillStyle = isSel ? "#FFFFFF" : isDarkSurface ? "#FDA4AF" : "#B3122C";
            ctx.fillText(item.regLine, boxX + 7, boxY + 24);

            ctx.font = fareDiscFont;
            ctx.fillStyle = isSel ? "#CCFBF1" : mapTheme.cardAccent;
            ctx.fillText(item.discLine, boxX + 7, boxY + 34.5);
          } else {
            ctx.font = fareCompactFont;
            ctx.fillStyle = mapTheme.cardTitle;
            ctx.fillText(compactTop, boxX + 6, boxY + (compactSub ? 12 : 13));

            if (compactSub) {
              ctx.font = fareSubFont;
              ctx.fillStyle = mapTheme.cardAccent;
              ctx.fillText(compactSub, boxX + 6, boxY + 22.5);
            }
          }

          fareHits.push({ pin: item.pin, x: fx, y: fy, boxX, boxY, boxW, boxH });
        } else if (!isOverviewCrowdedMode) {
          // Fallback compact price chip (e.g., ₱32) shown once zoomed into town or focused on a zone
          ctx.font = fareRegFont;
          const miniW = Math.round(measureTextCached(fareRegFont, item.miniTxt) + 9);
          const miniH = 16;
          const miniCands: Array<[number, number]> = [
            [fx - miniW / 2, fy - miniH - 7],
            [fx + 7, fy - miniH / 2],
            [fx - miniW - 7, fy - miniH / 2],
            [fx - miniW / 2, fy + 7]
          ];
          let miniBox: LabelRect | null = null;
          for (const [mx0, my0] of miniCands) {
            const mc: LabelRect = { left: mx0, top: my0, right: mx0 + miniW, bottom: my0 + miniH };
            if (tryPlaceCanvasRect(canvasLabelBoxes, mc, w, h, 4)) {
              miniBox = mc;
              break;
            }
          }
          if (miniBox) {
            ctx.fillStyle = mapTheme.cardBg;
            ctx.beginPath();
            ctx.roundRect(miniBox.left, miniBox.top, miniW, miniH, 5);
            ctx.fill();
            ctx.strokeStyle = isDarkSurface ? "rgba(253,164,175,0.48)" : "rgba(179,18,44,0.34)";
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.textAlign = "center";
            ctx.fillStyle = isDarkSurface ? "#FDA4AF" : "#B3122C";
            ctx.fillText(item.miniTxt, miniBox.left + miniW / 2, miniBox.top + 11);
            ctx.textAlign = "left";
            fareHits.push({
              pin: item.pin,
              x: fx,
              y: fy,
              boxX: miniBox.left,
              boxY: miniBox.top,
              boxW: miniW,
              boxH: miniH
            });
          } else {
            fareHits.push({ pin: item.pin, x: fx, y: fy, boxX: fx - 10, boxY: fy - 10, boxW: 20, boxH: 20 });
          }
        } else {
          fareHits.push({ pin: item.pin, x: fx, y: fy, boxX: fx - 10, boxY: fy - 10, boxW: 20, boxH: 20 });
        }
      };

      const selectedIdx = selectedFareRecordId
        ? precomputedFarePins.findIndex((p) => p.pin.record.id === selectedFareRecordId)
        : -1;
      if (selectedIdx >= 0) {
        drawSingleFarePin(precomputedFarePins[selectedIdx], true);
      }
      for (let i = 0; i < precomputedFarePins.length; i++) {
        if (i === selectedIdx) continue;
        drawSingleFarePin(precomputedFarePins[i], false);
      }
      ctx.restore();
    }

    // Places & Establishments (zOrder 42-52) — progressive zoom disclosure keeps overview calm & readable
    const placeHits: HitPlace[] = [];
    const placeClusterHits: HitPlaceCluster[] = [];
    const activeCatList = MAP_LAYER_DEFS.filter((d) => d.categoryKey && layers[d.id]).map(
      (d) => d.categoryKey as string
    );
    if ((activeCatList.length > 0 && zoom >= 12.0) || selectedPlace) {
      const placeCacheKey = `${zoomBucket}|${zoom >= 12.0 ? activeCatList.join(",") : "sel_only"}|${selectedPlace?.id || ""}`;
      let pSingles: MarinduquePlace[];
      let pClusters: PlaceCluster[];
      if (
        placeClusterCacheRef.current.placesRef === mergedPlaces &&
        placeClusterCacheRef.current.key === placeCacheKey
      ) {
        pSingles = placeClusterCacheRef.current.singles;
        pClusters = placeClusterCacheRef.current.clusters;
      } else {
        const activePlaceCats = new Set(activeCatList);
        const visiblePlaces = mergedPlaces.filter((p) => {
          if (selectedPlace && selectedPlace.id === p.id) return true;
          if (zoom < 12.0) return false;
          return activePlaceCats.has(p.category);
        });
        const res = clusterPlacesForZoom(visiblePlaces, zoom, selectedPlace?.id);
        pSingles = res.singles;
        pClusters = res.clusters;
        placeClusterCacheRef.current = {
          key: placeCacheKey,
          placesRef: mergedPlaces,
          singles: pSingles,
          clusters: pClusters
        };
      }
      for (const cl of pClusters) {
        if (!isInsideViewBounds(cl.lat, cl.lng)) continue;
        const [x, y] = toScreen(cl.lng, cl.lat);
        if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 7.4, 0, Math.PI * 2);
        ctx.fillStyle = cl.color || MAP_ACCENTS.transitActive;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.font = `700 8px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(String(cl.count), x, y + 2.8);
        ctx.restore();
        canvasLabelBoxes.push({ left: x - 10, top: y - 10, right: x + 10, bottom: y + 10 });
        placeClusterHits.push({ cluster: cl, x, y });
      }
      for (const pl of pSingles) {
        if (!isInsideViewBounds(pl.lat, pl.lng)) continue;
        const [x, y] = toScreen(pl.lng, pl.lat);
        if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
        const cat = getPlaceCategoryDef(pl.category);
        const isSel = selectedPlace && selectedPlace.id === pl.id;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, isSel ? 7.6 : 5.2, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? MAP_ACCENTS.selected : cat.color;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = isSel ? 1.8 : 1.2;
        ctx.stroke();
        ctx.font = `700 6.8px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(cat.badge, x, y + 2.4);
        if (!isSel && zoom >= 13.6 && !(perf.deferSecondaryLabelsDuringGesture && isGestureActive)) {
          const lbl = pl.name.slice(0, 22);
          const tw = measureTextCached(mapTheme.tier2.font, lbl);
          if (
            tryPlaceCanvasRect(
              canvasLabelBoxes,
              { left: x + 7, top: y - 7, right: x + 11 + tw, bottom: y + 6 },
              w,
              h,
              8
            )
          ) {
            drawCartoHaloText(ctx, lbl, x + 8, y + 3.2, mapTheme.tier2, "left");
          }
        }
        ctx.restore();
        placeHits.push({ place: pl, x, y });
      }
    }

    // Barangay, Subdivision & Sitio text labels rendered after priority markers so labels never collide
    if (
      (showBrgyInfo || showSubdivisionsSitios) &&
      !isFastMoving &&
      !(perf.deferSecondaryLabelsDuringGesture && isGestureActive)
    ) {
      ctx.save();
      if (settlements.length > 0 && zoom >= 11.4) {
        for (const pass of ["primary", "secondary"] as const) {
          for (const st of settlements) {
            const isBrgy = st.kind === "barangay";
            const isTown = st.kind === "town";
            const isPrimary = isBrgy || isTown;
            if (pass === "primary" && !isPrimary) continue;
            if (pass === "secondary" && isPrimary) continue;
            if (isPrimary && !showBrgyInfo) continue;
            if (!isPrimary && (!showSubdivisionsSitios || zoom < 13.0)) continue;
            if (!isInsideViewBounds(st.lat, st.lng)) continue;

            if (
              isBrgy &&
              showTricycleFares &&
              zoom >= 11.4 &&
              precomputedFarePins.length > 0 &&
              findMatchingFareRecordForPoint(
                tricycleFareRecords,
                activeTricycleFareZones,
                st.lat,
                st.lng,
                0.45
              )
            ) {
              continue;
            }
            const [bx, by] = toScreen(st.lng, st.lat);
            const lbl =
              isBrgy && !/^(?:brgy\.?|barangay)\s/i.test(st.name)
                ? `Brgy. ${st.name}`
                : st.kind === "sitio" && !/^sitio\s/i.test(st.name)
                  ? `Sitio ${st.name}`
                  : st.name;
            const stStyle = isPrimary ? mapTheme.tier3Primary : mapTheme.tier3Secondary;
            const tw = measureTextCached(stStyle.font, lbl);
            if (
              !tryPlaceCanvasRect(
                canvasLabelBoxes,
                { left: bx + 4, top: by - 14, right: bx + 8 + tw, bottom: by },
                w,
                h,
                10
              )
            ) {
              continue;
            }
            drawCartoHaloText(ctx, lbl, bx + 6, by - 4, stStyle, "left");
          }
        }
      } else if (showBrgyInfo) {
        for (const s of stops) {
          if (!s.barangay || !isInsideViewBounds(s.lat, s.lng)) continue;
          const [bx, by] = toScreen(s.lng, s.lat);
          const lbl = `Brgy. ${s.barangay}`;
          const tw = measureTextCached(mapTheme.tier3Primary.font, lbl);
          if (
            !tryPlaceCanvasRect(
              canvasLabelBoxes,
              { left: bx + 6, top: by - 15, right: bx + 11 + tw, bottom: by - 1 },
              w,
              h,
              10
            )
          ) {
            continue;
          }
          drawCartoHaloText(ctx, lbl, bx + 9, by - 7, mapTheme.tier3Primary, "left");
        }
      }
      ctx.restore();
    }

    // Verified Ports & Terminals (zOrder 50)
    if (showPortsTerminals) {
      for (const hub of verifiedHubs) {
        if (!isInsideViewBounds(hub.lat, hub.lng)) continue;
        const [hx, hy] = toScreen(hub.lng, hub.lat);
        if (hx < -30 || hx > w + 30 || hy < -30 || hy > h + 30) continue;
        const bg =
          hub.category === "seaport"
            ? MAP_ACCENTS.seaport
            : hub.category === "tricycle"
              ? MAP_ACCENTS.transitTerminal
              : MAP_ACCENTS.transitPrimary;
        const glyph = hub.category === "seaport" ? "P" : hub.category === "tricycle" ? "T" : "J";
        ctx.save();
        ctx.fillStyle = bg;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(hx - 7, hy - 7, 14, 14, 4);
        ctx.fill();
        ctx.stroke();
        ctx.font = `700 8px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(glyph, hx, hy + 2.8);
        canvasLabelBoxes.push({ left: hx - 8, top: hy - 8, right: hx + 8, bottom: hy + 8 });

        if (
          !isFastMoving &&
          !(perf.deferSecondaryLabelsDuringGesture && isGestureActive) &&
          ((hub.category === "seaport" && zoom >= 11.4) || zoom >= 13.0)
        ) {
          const lbl = hub.name.slice(0, 22);
          const tw = measureTextCached(mapTheme.tier2.font, lbl);
          if (
            tryPlaceCanvasRect(
              canvasLabelBoxes,
              { left: hx + 9, top: hy - 7, right: hx + 13 + tw, bottom: hy + 6 },
              w,
              h,
              6
            )
          ) {
            drawCartoHaloText(ctx, lbl, hx + 10, hy + 3, mapTheme.tier2, "left");
          }
        }
        ctx.restore();
        if (hub.stop) stopHits.push({ stop: hub.stop, x: hx, y: hy });
      }
    }

    // Geographic Feature Labels (Parks, Coastlines/Beaches, Rivers) — crisp & collision-free
    if (!isFastMoving && !(perf.deferSecondaryLabelsDuringGesture && isGestureActive)) {
      const labelFeatures = (
        list: (typeof precomputedEnvByLayer)[string] | undefined,
        minZoom: number,
        fillOverride?: string
      ) => {
        if (!list || !list.length || zoom < minZoom) return;
        for (const item of list) {
          const f = item.feature;
          const nm = (f.name || "").trim();
          if (!nm || !f.coords || !f.coords.length) continue;
          const midPt = f.isPoint ? f.coords[0] : f.coords[Math.floor(f.coords.length / 2)];
          if (!isInsideViewBounds(midPt[1], midPt[0])) continue;
          const [fx, fy] = toScreen(midPt[0], midPt[1]);
          if (fx < 12 || fx > w - 12 || fy < 12 || fy > h - 12) continue;
          const lbl = nm.slice(0, 24);
          const tw = measureTextCached(mapTheme.tier3Primary.font, lbl);
          if (
            tryPlaceCanvasRect(
              canvasLabelBoxes,
              { left: fx + 5, top: fy - 11, right: fx + 9 + tw, bottom: fy + 3 },
              w,
              h,
              8
            )
          ) {
            drawCartoHaloText(ctx, lbl, fx + 6, fy - 2, mapTheme.tier3Primary, "left", fillOverride);
          }
        }
      };

      if (showParksNatural) {
        labelFeatures(
          precomputedEnvByLayer.parks_natural,
          11.6,
          isDarkSurface ? "#86EFAC" : "#166534"
        );
      }
      if (showCoastBeaches) {
        labelFeatures(
          precomputedEnvByLayer.coastlines_beaches,
          12.0,
          isDarkSurface ? "#FCD34D" : "#9A3412"
        );
      }
      if (showRivers) {
        labelFeatures(
          precomputedEnvByLayer.rivers_waterways,
          11.8,
          isDarkSurface ? "#7DD3FC" : "#0E7490"
        );
      }
    }

    // Active Journey Pins + Trail (zOrder 60)
    if (showActiveJourney) {
      if (activePlan && destinationPoint) {
        const drawPinBadge = (pt: { lat: number; lng: number }, glyph: string, bg: string) => {
          const [px, py] = toScreen(pt.lng, pt.lat);
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 8, 0, Math.PI * 2);
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.font = `700 8.8px ${MAP_FONT_FAMILY}`;
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.fillText(glyph, px, py + 3);
          ctx.restore();
        };
        drawPinBadge(originPoint, "A", MAP_ACCENTS.transitPrimary);
        drawPinBadge(destinationPoint, "B", MAP_ACCENTS.selected);
      }

      if (activeTrailSegmented) {
        const { segments, gaps } = activeTrailSegmented;
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Draw explicit dashed gap connectors so signal losses/pauses never look like continuous travel
        if (gaps.length > 0) {
          ctx.setLineDash([5, 6]);
          ctx.strokeStyle = isDarkSurface ? "rgba(251,191,36,0.78)" : "rgba(180,83,9,0.72)";
          ctx.lineWidth = 2.6;
          for (const gap of gaps) {
            const [gx1, gy1] = toScreen(gap.from.lng, gap.from.lat);
            const [gx2, gy2] = toScreen(gap.to.lng, gap.to.lat);
            ctx.beginPath();
            ctx.moveTo(gx1, gy1);
            ctx.lineTo(gx2, gy2);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }

        // Draw each valid continuous segment
        if (precomputedActiveTrailPolys) {
          const trailMinStepPx = isMobileGesture ? 2.5 : 0;
          for (const poly of precomputedActiveTrailPolys) {
            const scratch = getScratch(poly.count);
            const vertCount = projectDecimatedPolyline(
              poly,
              worldSize,
              cx,
              cy,
              w,
              h,
              bearing,
              tilt,
              trailMinStepPx,
              scratch,
              30
            );
            if (vertCount < 2) continue;
            ctx.beginPath();
            ctx.moveTo(scratch[0], scratch[1]);
            for (let i = 1; i < vertCount; i++) {
              ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
            }
            ctx.strokeStyle = isDarkSurface ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)";
            ctx.lineWidth = 7.5;
            ctx.stroke();
            ctx.strokeStyle = "#0D9488";
            ctx.lineWidth = 4.5;
            ctx.stroke();
          }
        }

        // Hollow rings at gap boundary endpoints
        for (const gap of gaps) {
          for (const ep of [gap.from, gap.to]) {
            const [ex, ey] = toScreen(ep.lng, ep.lat);
            ctx.beginPath();
            ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
            ctx.fillStyle = isDarkSurface ? "#0F172A" : "#FFFFFF";
            ctx.fill();
            ctx.strokeStyle = "#D97706";
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }

        // Highlight low-confidence points when zoomed in closely
        if (zoom >= 14) {
          for (const seg of segments) {
            for (const pt of seg) {
              if (!pt.lowConfidence) continue;
              const [lx, ly] = toScreen(pt.lng, pt.lat);
              ctx.beginPath();
              ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
              ctx.fillStyle = "rgba(217,119,6,0.28)";
              ctx.fill();
              ctx.strokeStyle = "#D97706";
              ctx.lineWidth = 1.3;
              ctx.stroke();
            }
          }
        }

        const firstSeg = segments[0];
        const lastSeg = segments[segments.length - 1];
        const first = firstSeg?.[0];
        const last = lastSeg?.[lastSeg.length - 1];
        if (first) {
          const [sx, sy] = toScreen(first.lng, first.lat);
          ctx.beginPath();
          ctx.arc(sx, sy, 6, 0, Math.PI * 2);
          ctx.fillStyle = "#0F766E";
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        if (last) {
          const [ex, ey] = toScreen(last.lng, last.lat);
          ctx.beginPath();
          ctx.arc(ex, ey, 7.5, 0, Math.PI * 2);
          ctx.fillStyle = "#14B8A6";
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Smart Ride Destination Geofence + Marker (shown when Smart Ride is active)
      if (smartRideSession && smartRideSession.destination) {
        const dest = smartRideSession.destination;
        const [dx, dy] = toScreen(dest.lng, dest.lat);
        const destMetersPerPx = Math.max(
          0.05,
          (156543.03392 * Math.cos((dest.lat * Math.PI) / 180)) / Math.pow(2, zoom)
        );
        const geoRadiusPx = Math.max(12, Math.min(260, dest.geofenceRadiusM / destMetersPerPx));
        const inside = smartRideSession.arrival.insideGeofence;

        ctx.save();
        ctx.beginPath();
        ctx.arc(dx, dy, geoRadiusPx, 0, Math.PI * 2);
        ctx.fillStyle = inside ? "rgba(16, 185, 129, 0.14)" : "rgba(179, 18, 44, 0.08)";
        ctx.fill();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = inside ? "rgba(16, 185, 129, 0.88)" : "rgba(179, 18, 44, 0.72)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);

        // Line + directional chevron cues from latest GPS position to destination when active
        const srOriginLat =
          userDisplayOverride && validateCoordinate(userDisplayOverride.lat, userDisplayOverride.lng).valid
            ? userDisplayOverride.lat
            : smartRideSession.displayLocation?.lat ?? null;
        const srOriginLng =
          userDisplayOverride && validateCoordinate(userDisplayOverride.lat, userDisplayOverride.lng).valid
            ? userDisplayOverride.lng
            : smartRideSession.displayLocation?.lng ?? null;
        if (srOriginLat !== null && srOriginLng !== null) {
          const [ux, uy] = toScreen(srOriginLng, srOriginLat);
          ctx.beginPath();
          ctx.setLineDash([5, 5]);
          ctx.moveTo(ux, uy);
          ctx.lineTo(dx, dy);
          ctx.strokeStyle = inside
            ? "rgba(16,185,129,0.72)"
            : isDarkSurface
              ? "rgba(255,255,255,0.58)"
              : "rgba(179,18,44,0.52)";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);

          // Draw subtle directional chevrons pointing toward destination pin B
          const segDx = dx - ux;
          const segDy = dy - uy;
          const segLen = Math.hypot(segDx, segDy);
          if (segLen >= 52) {
            const ang = Math.atan2(segDy, segDx);
            const steps = Math.min(5, Math.max(1, Math.floor(segLen / 72)));
            ctx.strokeStyle = inside
              ? "rgba(5,150,105,0.9)"
              : isDarkSurface
                ? "rgba(255,255,255,0.82)"
                : "rgba(179,18,44,0.78)";
            ctx.lineWidth = 1.8;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            for (let i = 1; i <= steps; i++) {
              const t = i / (steps + 1);
              const cx = ux + segDx * t;
              const cy = uy + segDy * t;
              ctx.save();
              ctx.translate(cx, cy);
              ctx.rotate(ang);
              ctx.beginPath();
              ctx.moveTo(-4.2, -3.6);
              ctx.lineTo(2.4, 0);
              ctx.lineTo(-4.2, 3.6);
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // Destination pin badge
        ctx.beginPath();
        ctx.arc(dx, dy, 10.5, 0, Math.PI * 2);
        ctx.fillStyle = inside ? "#059669" : "#B3122C";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.font = `700 9.5px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText("B", dx, dy + 3.2);

        const shortLabel =
          dest.name.length > 26 ? `${dest.name.slice(0, 24)}…` : dest.name;
        const destFont = `700 10.5px ${MAP_FONT_FAMILY}`;
        ctx.font = destFont;
        const tw = measureTextCached(destFont, shortLabel);
        const bx = dx - tw / 2 - 7;
        const by = dy - 28;
        ctx.fillStyle = isDarkSurface ? "rgba(15,23,42,0.9)" : "rgba(255,255,255,0.95)";
        ctx.strokeStyle = inside ? "#059669" : "#B3122C";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 14, 17, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDarkSurface ? "#F8FAFC" : "#111827";
        ctx.fillText(shortLabel, dx, by + 11.8);
        ctx.restore();
      }
    }

    // Saved Places (zOrder 70)
    const savedHits: HitSaved[] = [];
    if (showSavedPlaces && savedPlaces.length) {
      for (const pl of savedPlaces) {
        if (typeof pl.lat !== "number" || typeof pl.lng !== "number") continue;
        if (!isInsideViewBounds(pl.lat, pl.lng)) continue;
        const [px, py] = toScreen(pl.lng, pl.lat);
        if (px < -30 || px > w + 30 || py < -30 || py > h + 30) continue;
        const low = (pl.label || "").toLowerCase();
        const glyph = low === "home" ? "H" : low === "work" ? "W" : "★";
        const bg =
          low === "home"
            ? MAP_ACCENTS.home
            : low === "work"
              ? MAP_ACCENTS.work
              : MAP_ACCENTS.favorite;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.font = `700 8.8px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(glyph, px, py + 3);
        ctx.restore();
        savedHits.push({ place: pl, x: px, y: py });
      }
    }

    // Live GPS Shared Locations (zOrder 80) — display-only Kalman smoothing (raw records stay untouched)
    if (showLiveShared) {
      const liveSessions = liveMonitorSessions.filter((s) => !s.isOwnSession && s.status !== "ended");
      const activeRemoteIds = new Set<string>();
      const nowMs = frameNowMs;
      const metersPerPx = Math.max(0.05, (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom));
      for (const s of liveSessions) {
        const rawLat = typeof s.rawLatitude === "number" ? s.rawLatitude : s.latitude;
        const rawLng = typeof s.rawLongitude === "number" ? s.rawLongitude : s.longitude;
        if (!validateCoordinate(rawLat, rawLng).valid) continue;
        activeRemoteIds.add(s.sessionId);
        const st = deriveLiveSessionState(s, nowMs);
        const sessionTs = s.deviceTimestampMs ?? s.lastUpdatedAtMs ?? s.startedAtMs ?? 0;
        const smoothedRemote =
          sessionTs > 0
            ? remoteKalmanRef.current.updateSession(s.sessionId, s.mode || "jeepney", {
                latitude: rawLat,
                longitude: rawLng,
                accuracy: s.accuracy,
                timestampMs: sessionTs,
                speedMps: typeof s.speed === "number" ? s.speed / 3.6 : null,
                stationaryHint: st === "paused" || s.qualityStatus === "stationary_drift"
              })
            : null;
        const plotLat = showRawUserMarker
          ? rawLat
          : smoothedRemote?.lat ?? s.latitude;
        const plotLng = showRawUserMarker
          ? rawLng
          : smoothedRemote?.lng ?? s.longitude;
        if (!isInsideViewBounds(plotLat, plotLng)) continue;
        const [bx, by] = toScreen(plotLng, plotLat);
        if (bx < -40 || bx > w + 40 || by < -40 || by > h + 40) continue;
        const accInfo = calculateLocationAccuracy(s.accuracy);
        const col =
          st === "paused"
            ? MAP_ACCENTS.caution
            : st === "stale" || st === "disconnected"
              ? "#64748B"
              : s.outsideOperatingArea
                ? MAP_ACCENTS.danger
                : accInfo.color;
        ctx.save();
        if (typeof s.accuracy === "number" && s.accuracy > 0) {
          const accR = Math.max(12, Math.min(72, s.accuracy / metersPerPx));
          ctx.beginPath();
          ctx.arc(bx, by, accR, 0, Math.PI * 2);
          ctx.globalAlpha = 0.14;
          ctx.fillStyle = col;
          ctx.fill();
          ctx.globalAlpha = st === "active" ? 0.52 : 0.4;
          if (st !== "active" || accInfo.isLowConfidence) ctx.setLineDash([4, 3]);
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        const ageSec = Math.max(0, Math.round((nowMs - (s.lastUpdatedAtMs || nowMs)) / 1000));
        const tag =
          st === "active"
            ? `${s.displayName} (${ageSec}s${accInfo.meters !== null ? ` · ${accInfo.formattedMeters}` : ""})`
            : `${s.displayName} (${st.toUpperCase()})`;
        drawCartoHaloText(
          ctx,
          tag,
          bx + 11,
          by + 4,
          { ...mapTheme.tier1Muted, font: `600 10px ${MAP_FONT_FAMILY}` },
          "left",
          isDarkSurface && (st === "stale" || st === "disconnected") ? "#CBD5E1" : col
        );
        ctx.restore();
      }
      remoteKalmanRef.current.pruneExcept(activeRemoteIds);
    }

    // Walking Live GPS Trail (gap-aware when walking watch is active outside metered ride)
    if (walkTrailSegmented) {
      const { segments: walkSegments, gaps: walkGaps } = walkTrailSegmented;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (walkGaps.length > 0) {
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = isDarkSurface ? "rgba(251,191,36,0.78)" : "rgba(180,83,9,0.72)";
        ctx.lineWidth = 2.2;
        for (const gap of walkGaps) {
          const [gx1, gy1] = toScreen(gap.from.lng, gap.from.lat);
          const [gx2, gy2] = toScreen(gap.to.lng, gap.to.lat);
          ctx.beginPath();
          ctx.moveTo(gx1, gy1);
          ctx.lineTo(gx2, gy2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      if (precomputedWalkTrailPolys) {
        const walkMinStepPx = isMobileGesture ? 2.5 : 0;
        for (const poly of precomputedWalkTrailPolys) {
          const scratch = getScratch(poly.count);
          const vertCount = projectDecimatedPolyline(
            poly,
            worldSize,
            cx,
            cy,
            w,
            h,
            bearing,
            tilt,
            walkMinStepPx,
            scratch,
            30
          );
          if (vertCount < 2) continue;
          ctx.beginPath();
          ctx.moveTo(scratch[0], scratch[1]);
          for (let i = 1; i < vertCount; i++) {
            ctx.lineTo(scratch[i * 2], scratch[i * 2 + 1]);
          }
          ctx.strokeStyle = isDarkSurface ? "rgba(15,23,42,0.86)" : "rgba(255,255,255,0.9)";
          ctx.lineWidth = 6;
          ctx.setLineDash([]);
          ctx.stroke();
          ctx.strokeStyle = "#0D9488";
          ctx.lineWidth = 3.4;
          ctx.setLineDash([7, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      const startPt = walkSegments[0]?.[0];
      if (startPt) {
        const [sx, sy] = toScreen(startPt.lng, startPt.lat);
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#0F766E";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Focused Selected Place / Searched Barangay / Direct Coordinate Target Pin (always visible on top)
    if (
      selectedPlace &&
      typeof selectedPlace.lat === "number" &&
      typeof selectedPlace.lng === "number" &&
      isFinite(selectedPlace.lat) &&
      isFinite(selectedPlace.lng)
    ) {
      // Softly outline matching settlement polygon if available
      if (selectedPlaceSettlement && selectedPlaceSettlement.polygon && selectedPlaceSettlement.polygon.length >= 3) {
        ctx.save();
        ctx.beginPath();
        selectedPlaceSettlement.polygon.forEach(([pLa, pLo], idx) => {
          const [sxP, syP] = toScreen(pLo, pLa);
          if (idx === 0) ctx.moveTo(sxP, syP);
          else ctx.lineTo(sxP, syP);
        });
        ctx.closePath();
        ctx.fillStyle = "rgba(179,18,44,0.10)";
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "rgba(179,18,44,0.62)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const [px, py] = toScreen(selectedPlace.lng, selectedPlace.lat);
      if (px >= -80 && px <= w + 80 && py >= -80 && py <= h + 80) {
        ctx.save();
        // Outer soft crimson target halo
        ctx.beginPath();
        ctx.arc(px, py, 20, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(179,18,44,0.16)";
        ctx.fill();
        ctx.strokeStyle = "rgba(179,18,44,0.48)";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Exact coordinate anchor dot at (px, py)
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = "#B3122C";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Teardrop map pin whose tip lands squarely on (px, py)
        if (perf.disableCanvasShadows) {
          ctx.beginPath();
          ctx.moveTo(px + 1.5, py + 0.5);
          ctx.bezierCurveTo(px - 10.5, py - 11.5, px - 11.5, py - 25.5, px + 1.5, py - 29.5);
          ctx.bezierCurveTo(px + 14.5, py - 25.5, px + 13.5, py - 11.5, px + 1.5, py + 0.5);
          ctx.closePath();
          ctx.fillStyle = "rgba(0,0,0,0.20)";
          ctx.fill();
        } else {
          ctx.shadowColor = "rgba(0,0,0,0.32)";
          ctx.shadowBlur = 7;
          ctx.shadowOffsetY = 3;
        }
        ctx.beginPath();
        ctx.moveTo(px, py - 2);
        ctx.bezierCurveTo(px - 12, py - 14, px - 13, py - 28, px, py - 32);
        ctx.bezierCurveTo(px + 13, py - 28, px + 12, py - 14, px, py - 2);
        ctx.closePath();
        ctx.fillStyle = "#B3122C";
        ctx.fill();
        if (!perf.disableCanvasShadows) {
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Inner white dot
        ctx.beginPath();
        ctx.arc(px, py - 21, 4.4, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();

        // Label card above pin with name + crisp tabular coordinate readout
        const rawTitle = (selectedPlace.name || "Pinned Location").trim();
        const titleLbl = rawTitle.length > 28 ? `${rawTitle.slice(0, 27)}…` : rawTitle;
        const coordLbl = `${selectedPlace.lat.toFixed(4)}° N, ${selectedPlace.lng.toFixed(4)}° E`;
        const selTitleFont = `700 11px ${MAP_FONT_FAMILY}`;
        const selCoordFont = `600 9.2px ${MAP_FONT_FAMILY}`;
        const tw = measureTextCached(selTitleFont, titleLbl);
        const cw = measureTextCached(selCoordFont, coordLbl);
        const boxW = Math.max(tw, cw) + 18;
        const boxH = 31;
        const boxX = Math.max(8, Math.min(w - boxW - 8, px - boxW / 2));
        const boxY = Math.max(8, py - 37 - boxH);

        if (perf.disableCanvasShadows) {
          ctx.fillStyle = "rgba(15,23,42,0.16)";
          ctx.beginPath();
          ctx.roundRect(boxX + 1, boxY + 2.5, boxW, boxH, 9);
          ctx.fill();
        } else {
          ctx.shadowColor = "rgba(15,23,42,0.20)";
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
        }
        ctx.fillStyle = mapTheme.cardBg;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 9);
        ctx.fill();
        if (!perf.disableCanvasShadows) {
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }
        ctx.strokeStyle = MAP_ACCENTS.selected;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.font = `700 11px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = mapTheme.cardTitle;
        ctx.fillText(titleLbl, boxX + boxW / 2, boxY + 13);

        ctx.font = `600 9.2px ${MAP_FONT_FAMILY}`;
        ctx.fillStyle = isDarkSurface ? "#FDA4AF" : "#9F1239";
        ctx.fillText(coordLbl, boxX + boxW / 2, boxY + 25);
        ctx.restore();

        if (!placeHits.some((h) => h.place.id === selectedPlace.id)) {
          placeHits.push({ place: selectedPlace, x: px, y: py });
        }
      }
    }

    // Six-municipality real-data geographic weather overlays (non-blocking, drawn under live GPS marker)
    const anyGeoWeatherLayer =
      weatherLayers.cloudCoverage ||
      weatherLayers.precipitationIntensity ||
      weatherLayers.temperature ||
      weatherLayers.windDirection ||
      weatherLayers.windSpeed ||
      weatherLayers.weatherAlerts;

    if (anyGeoWeatherLayer) {
      const hasIslandPagasaAlert = pagasa.alerts.some((a) => a.affectsMarinduque);
      const baseHaloR = Math.max(24, Math.min(68, 22 + (zoom - 9.5) * 9));

      ctx.save();
      for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
        if (!isInsideViewBounds(def.lat, def.lng)) continue;
        const bundle = municipalityWeather[def.name];
        const cur = bundle?.current ?? null;
        if (!cur && !hasIslandPagasaAlert) continue;

        const [wx, wy] = toScreen(def.lng, def.lat);
        if (wx < -110 || wx > w + 110 || wy < -110 || wy > h + 110) continue;

        // 1. Cloud coverage translucent disk (scales strictly with real cloudCoverPct)
        if (weatherLayers.cloudCoverage && cur && typeof cur.cloudCoverPct === "number" && cur.cloudCoverPct >= 10) {
          const frac = Math.min(1, Math.max(0, cur.cloudCoverPct / 100));
          const cr = baseHaloR * (0.75 + frac * 0.65);
          const cg = ctx.createRadialGradient(wx, wy, 4, wx, wy, cr);
          const col = isDarkSurface ? "203,213,225" : "100,116,139";
          cg.addColorStop(0, `rgba(${col},${(0.1 + frac * 0.24).toFixed(3)})`);
          cg.addColorStop(0.7, `rgba(${col},${(0.04 + frac * 0.1).toFixed(3)})`);
          cg.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(wx, wy, cr, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Precipitation intensity concentric halo (only when real rain > 0 or prob >= 35%)
        if (weatherLayers.precipitationIntensity && cur) {
          const mm = cur.precipitationMm ?? 0;
          const prob = cur.precipitationProbabilityPct ?? 0;
          if (mm > 0 || prob >= 35) {
            const pr = baseHaloR * (mm >= 7.5 ? 1.15 : mm >= 2.5 ? 0.95 : 0.78);
            const pRgb =
              mm >= 7.5 || cur.category === "thunderstorm"
                ? "124,58,237"
                : mm >= 2.5
                  ? "29,78,216"
                  : mm > 0
                    ? "2,132,199"
                    : "56,189,248";
            const pg = ctx.createRadialGradient(wx, wy, 4, wx, wy, pr);
            pg.addColorStop(0, `rgba(${pRgb},${mm > 0 ? 0.34 : 0.18})`);
            pg.addColorStop(1, `rgba(${pRgb},0)`);
            ctx.fillStyle = pg;
            ctx.beginPath();
            ctx.arc(wx, wy, pr, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = `rgba(${pRgb},0.55)`;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        }

        // 3. Weather alerts ring (strictly active PAGASA alerts or severe WMO warning/watch codes)
        if (weatherLayers.weatherAlerts) {
          const muniAlert = pagasa.alerts.find(
            (a) =>
              a.affectsMarinduque &&
              (a.affectedAreas.length === 0 ||
                a.affectedAreas.some((ar) => {
                  const low = ar.toLowerCase();
                  return low.includes(def.name.toLowerCase()) || low.includes("marinduque");
                }))
          );
          const severeWmo =
            cur &&
            (cur.severity === "emergency" ||
              cur.severity === "warning" ||
              cur.category === "thunderstorm" ||
              cur.category === "heavy_rain");
          if (muniAlert || severeWmo) {
            const isCrit =
              muniAlert?.severity === "emergency" ||
              muniAlert?.severity === "warning" ||
              cur?.category === "thunderstorm";
            const aCol = isCrit ? "#DC2626" : "#D97706";
            ctx.beginPath();
            ctx.arc(wx, wy, Math.max(22, baseHaloR * 0.58), 0, Math.PI * 2);
            ctx.fillStyle = isCrit ? "rgba(220,38,38,0.12)" : "rgba(217,119,6,0.12)";
            ctx.fill();
            ctx.setLineDash([5, 3]);
            ctx.strokeStyle = aCol;
            ctx.lineWidth = 1.9;
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        // 4. Wind direction arrow (rotated to blow-to bearing with map rotation compensation)
        if (
          weatherLayers.windDirection &&
          cur &&
          typeof cur.windDirectionDeg === "number"
        ) {
          const blowRad = (((cur.windDirectionDeg + 180 - bearing) % 360) - 90) * (Math.PI / 180);
          const spd = cur.windSpeedKmh ?? 8;
          const arrowLen = Math.max(15, Math.min(30, 13 + spd * 0.35));
          const ax0 = wx - Math.cos(blowRad) * (arrowLen * 0.45);
          const ay0 = wy - Math.sin(blowRad) * (arrowLen * 0.45) - 18;
          const ax1 = wx + Math.cos(blowRad) * (arrowLen * 0.55);
          const ay1 = wy + Math.sin(blowRad) * (arrowLen * 0.55) - 18;
          ctx.strokeStyle = isDarkSurface ? "#38BDF8" : "#0369A1";
          ctx.fillStyle = isDarkSurface ? "#38BDF8" : "#0369A1";
          ctx.lineWidth = 2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(ax0, ay0);
          ctx.lineTo(ax1, ay1);
          ctx.stroke();
          // Arrowhead
          const head = 5.5;
          ctx.beginPath();
          ctx.moveTo(ax1, ay1);
          ctx.lineTo(ax1 - head * Math.cos(blowRad - 0.52), ay1 - head * Math.sin(blowRad - 0.52));
          ctx.lineTo(ax1 - head * Math.cos(blowRad + 0.52), ay1 - head * Math.sin(blowRad + 0.52));
          ctx.closePath();
          ctx.fill();
        }

        // 5. Compact stacked telemetry badge (temperature / rain mm / wind km/h / cloud %)
        const parts: string[] = [];
        let badgeBg = isDarkSurface ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)";
        let badgeBorder = isDarkSurface ? "rgba(148,163,184,0.45)" : "rgba(15,23,42,0.18)";
        let badgeFg = isDarkSurface ? "#F8FAFC" : "#0F172A";

        if (weatherLayers.temperature && cur && typeof cur.temperatureC === "number") {
          const tc = Math.round(cur.temperatureC);
          parts.push(`${cur.icon} ${tc}°C`);
          if (tc >= 33) {
            badgeBg = "rgba(185,28,28,0.9)";
            badgeBorder = "#FCA5A5";
            badgeFg = "#FFFFFF";
          } else if (tc >= 29) {
            badgeBg = "rgba(180,83,9,0.9)";
            badgeBorder = "#FDE68A";
            badgeFg = "#FFFFFF";
          } else if (tc >= 24) {
            badgeBg = "rgba(4,120,87,0.88)";
            badgeBorder = "#A7F3D0";
            badgeFg = "#FFFFFF";
          } else {
            badgeBg = "rgba(3,105,161,0.9)";
            badgeBorder = "#BAE6FD";
            badgeFg = "#FFFFFF";
          }
        }
        if (weatherLayers.precipitationIntensity && cur) {
          if (typeof cur.precipitationMm === "number" && cur.precipitationMm > 0) {
            parts.push(`${cur.precipitationMm.toFixed(1)}mm`);
          } else if (typeof cur.precipitationProbabilityPct === "number") {
            parts.push(`${Math.round(cur.precipitationProbabilityPct)}%`);
          }
        }
        if (weatherLayers.windSpeed && cur && typeof cur.windSpeedKmh === "number") {
          parts.push(`${Math.round(cur.windSpeedKmh)}km/h${cur.windCompass ? ` ${cur.windCompass}` : ""}`);
        }
        if (
          weatherLayers.cloudCoverage &&
          !weatherLayers.temperature &&
          cur &&
          typeof cur.cloudCoverPct === "number"
        ) {
          parts.push(`☁ ${Math.round(cur.cloudCoverPct)}%`);
        }

        if (parts.length > 0 && !isGestureActive) {
          const pillText = `${def.name} · ${parts.join(" · ")}`;
          const wxPillFont = "700 10px 'Plus Jakarta Sans', -apple-system, sans-serif";
          ctx.font = wxPillFont;
          const tw = measureTextCached(wxPillFont, pillText);
          const pw = tw + 12;
          const ph = 19;
          const px = wx - pw / 2;
          const py = wy + 12;
          ctx.fillStyle = badgeBg;
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 8);
          ctx.fill();
          ctx.strokeStyle = badgeBorder;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = badgeFg;
          ctx.textAlign = "center";
          ctx.fillText(pillText, wx, py + 12.8);
        }
      }
      ctx.restore();
    }

    // Real-Fix-Only Smooth Live User GPS Marker (never renders default Boac fallback as a live GPS fix)
    const isMeterLive = meterStatus !== "idle";
    const isSmartRideLive = !!smartRideSession;
    const smartRideHasFix =
      isSmartRideLive &&
      smartRideSession.lastFixMs > 0 &&
      smartRideSession.displayLocation !== null;
    const hasRealUserFix =
      smartRideHasFix ||
      (isMeterLive && meterLastFixMs > 0) ||
      (userLiveTelemetry.watching && userLiveTelemetry.hasRealFix);
    const hasValidOverride =
      userDisplayOverride !== null &&
      validateCoordinate(
        showRawUserMarker ? userDisplayOverride.rawLat : userDisplayOverride.lat,
        showRawUserMarker ? userDisplayOverride.rawLng : userDisplayOverride.lng
      ).valid;
    const markerTarget = hasValidOverride
      ? showRawUserMarker
        ? { lat: userDisplayOverride.rawLat, lng: userDisplayOverride.rawLng }
        : { lat: userDisplayOverride.lat, lng: userDisplayOverride.lng }
      : smartRideHasFix && smartRideSession.displayLocation
        ? { lat: smartRideSession.displayLocation.lat, lng: smartRideSession.displayLocation.lng }
        : isMeterLive && meterDisplayLocation
          ? { lat: meterDisplayLocation.lat, lng: meterDisplayLocation.lng }
          : !isMeterLive && userLiveTelemetry.displayLocation
            ? { lat: userLiveTelemetry.displayLocation.lat, lng: userLiveTelemetry.displayLocation.lng }
            : null;

    if (!hasRealUserFix) {
      smoothUserRef.current.lat = null;
      smoothUserRef.current.lng = null;
    } else if (markerTarget && validateCoordinate(markerTarget.lat, markerTarget.lng).valid) {
      const su = smoothUserRef.current;
      if (showRawUserMarker || su.lat === null || su.lng === null) {
        // Snap immediately when inspecting raw GPS fixes or on first fix
        su.lat = markerTarget.lat;
        su.lng = markerTarget.lng;
      } else {
        const stepMeters = calculateDistance(su.lat, su.lng, markerTarget.lat, markerTarget.lng) ?? 0;
        if (stepMeters > 0.35 && stepMeters < 200) {
          // Light frame interpolation on top of Kalman-filtered display position (no heavy lag)
          su.lat += (markerTarget.lat - su.lat) * 0.45;
          su.lng += (markerTarget.lng - su.lng) * 0.45;
          if (!su.rafId && !isGestureActive) {
            su.rafId = requestAnimationFrame(() => {
              su.rafId = null;
              if (!drawRafRef.current) {
                drawCanvasRef.current();
              }
            });
          }
        } else {
          su.lat = markerTarget.lat;
          su.lng = markerTarget.lng;
        }
      }
      const [ux, uy] = toScreen(su.lng, su.lat);
      const isWalkWatch = userLiveTelemetry.watching;
      const isPaused = !smartRideHasFix && isMeterLive && meterStatus === "paused";
      const isStale = smartRideHasFix
        ? smartRideSession.status === "gps_interrupted" || smartRideSession.status === "gps_unavailable"
        : isMeterLive
          ? meterStatus === "stale" || meterStatus === "disconnected"
          : userLiveTelemetry.stale;
      const isOutside = smartRideHasFix
        ? smartRideSession.outsideOperatingArea
        : isMeterLive
          ? meterOutsideOperatingArea
          : userLiveTelemetry.outsideOperatingArea;
      const effectiveAcc = smartRideHasFix
        ? smartRideSession.accuracyM
        : isMeterLive
          ? meterAccuracyM
          : userLiveTelemetry.accuracyM;
      const effectiveHeading = smartRideHasFix
        ? smartRideSession.heading
        : isMeterLive
          ? meterHeading
          : userLiveTelemetry.heading;
      const effectiveSpeedKmh = smartRideHasFix
        ? smartRideSession.speedKmh
        : isMeterLive
          ? meterSpeedKmh
          : userLiveTelemetry.speedKmh;
      const effectiveLastFixMs = smartRideHasFix
        ? smartRideSession.lastFixMs
        : isMeterLive
          ? meterLastFixMs
          : userLiveTelemetry.lastFixMs;
      const accInfo = calculateLocationAccuracy(effectiveAcc);
      const userColor = isPaused
        ? "#D97706"
        : isStale
          ? "#6B7280"
          : isOutside
            ? "#DC2626"
            : smartRideHasFix && smartRideSession.arrival.insideGeofence
              ? "#059669"
              : accInfo.color;
      const metersPerPx = Math.max(
        0.05,
        (156543.03392 * Math.cos((su.lat * Math.PI) / 180)) / Math.pow(2, zoom)
      );

      ctx.save();
      // Accuracy ring (colored by quality tier; dashed when stale, paused, or low confidence)
      if (typeof effectiveAcc === "number" && effectiveAcc > 0) {
        const accR = Math.max(15, Math.min(96, effectiveAcc / metersPerPx));
        ctx.beginPath();
        ctx.arc(ux, uy, accR, 0, Math.PI * 2);
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = userColor;
        ctx.fill();
        ctx.globalAlpha = isStale ? 0.55 : 0.62;
        if (isStale || isPaused || accInfo.isLowConfidence) {
          ctx.setLineDash([5, 4]);
        }
        ctx.strokeStyle = userColor;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      // Subtle dashed teal reference dot at the Kalman-smoothed coordinate when viewing raw GPS
      if (
        showRawUserMarker &&
        userDisplayOverride?.smoothed &&
        validateCoordinate(userDisplayOverride.lat, userDisplayOverride.lng).valid
      ) {
        const [kx, ky] = toScreen(userDisplayOverride.lng, userDisplayOverride.lat);
        if (Math.hypot(ux - kx, uy - ky) > 0.5) {
          ctx.beginPath();
          ctx.setLineDash([2.5, 2.5]);
          ctx.moveTo(kx, ky);
          ctx.lineTo(ux, uy);
          ctx.strokeStyle = "rgba(13,148,136,0.72)";
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(kx, ky, 6, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(13,148,136,0.16)";
          ctx.fill();
          ctx.strokeStyle = "#0D9488";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Heading cone: render when Smart Ride, Live Meter, or Live Walk watch is active with a valid moving bearing
      const showHeadingCone =
        (smartRideHasFix ||
          (isMeterLive && meterStatus === "tracking") ||
          (!isMeterLive && isWalkWatch)) &&
        !isStale &&
        !isPaused &&
        typeof effectiveHeading === "number" &&
        Number.isFinite(effectiveHeading) &&
        (effectiveSpeedKmh === null || effectiveSpeedKmh >= 0.8);

      if (showHeadingCone && typeof effectiveHeading === "number") {
        // Rotate heading cone by -bearing so compass direction remains geographically accurate when map rotates
        const rad = ((effectiveHeading - bearing - 90) * Math.PI) / 180;
        const grad = ctx.createRadialGradient(ux, uy, 6, ux, uy, 34);
        grad.addColorStop(0, userColor);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.arc(ux, uy, 34, rad - 0.44, rad + 0.44);
        ctx.closePath();
        ctx.globalAlpha = 0.44;
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Soft outer halo
      ctx.beginPath();
      ctx.arc(ux, uy, 14, 0, Math.PI * 2);
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = userColor;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (isStale || isPaused) {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = userColor;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Crisp inner GPS dot (high contrast across Street, Satellite, Night, Island styles)
      ctx.beginPath();
      ctx.arc(ux, uy, showHeadingCone ? 9.2 : 7.8, 0, Math.PI * 2);
      ctx.fillStyle = userColor;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Rotated directional chevron inside the dot pointing toward real user heading
      if (showHeadingCone && typeof effectiveHeading === "number") {
        const headingRad = ((effectiveHeading - bearing) * Math.PI) / 180;
        ctx.save();
        ctx.translate(ux, uy);
        ctx.rotate(headingRad);
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(3.8, 3.6);
        ctx.lineTo(0, 1.6);
        ctx.lineTo(-3.8, 3.6);
        ctx.closePath();
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.restore();
      }

      // Contextual status label
      const ageSec = effectiveLastFixMs > 0 ? Math.max(0, Math.round((frameNowMs - effectiveLastFixMs) / 1000)) : 0;
      const compass = showHeadingCone ? formatCompassDirection(effectiveHeading) : null;
      let markerLabel = "";
      if (isPaused) {
        markerLabel = "Paused";
      } else if (isStale) {
        markerLabel = `Location Stale (${ageSec}s)`;
      } else if (isOutside) {
        markerLabel = "Outside Marinduque";
      } else if (smartRideHasFix) {
        const spdTxt =
          typeof effectiveSpeedKmh === "number" && effectiveSpeedKmh >= 0.4
            ? `${effectiveSpeedKmh.toFixed(1)} km/h`
            : smartRideSession.status === "waiting_for_movement"
              ? "Waiting"
              : accInfo.statusLabel;
        markerLabel = compass ? `Smart Ride · ${spdTxt} ${compass}` : `Smart Ride · ${spdTxt}`;
      } else if (isMeterLive && meterShareBeacon && showLiveShared) {
        const spdTxt = typeof effectiveSpeedKmh === "number" ? ` · ${effectiveSpeedKmh.toFixed(1)} km/h` : "";
        markerLabel = `Sharing · ${audienceLabel(meterAllowedAudience)}${spdTxt}`;
      } else if (isMeterLive) {
        if (accInfo.isLowConfidence && accInfo.meters !== null) {
          markerLabel = `Low Acc ${accInfo.formattedMeters}`;
        } else {
          const spdTxt = typeof effectiveSpeedKmh === "number" ? ` · ${effectiveSpeedKmh.toFixed(1)} km/h` : "";
          markerLabel = compass ? `${accInfo.statusLabel}${spdTxt} ${compass}` : `${accInfo.statusLabel}${spdTxt}`;
        }
      } else if (isWalkWatch) {
        const spdTxt =
          typeof effectiveSpeedKmh === "number" && effectiveSpeedKmh >= 0.4
            ? `${effectiveSpeedKmh.toFixed(1)} km/h`
            : accInfo.statusLabel;
        markerLabel = compass ? `${spdTxt} ${compass}` : spdTxt;
      }

      if (markerLabel) {
        drawCartoHaloText(
          ctx,
          markerLabel,
          ux + 12,
          uy + 4,
          { ...mapTheme.tier1Muted, font: `700 10px ${MAP_FONT_FAMILY}` },
          "left",
          isDarkSurface && isStale ? "#CBD5E1" : userColor
        );
      }
      ctx.restore();
    }

    drawHeatVisionTappedMarker({
      ctx,
      w,
      h,
      cx,
      cy,
      zoom,
      bearing,
      tilt,
      heatVisionPrefs,
      tappedPoint: heatVisionTappedPoint,
      activeSample: activeHeatVisionSample
    });

    stopHitsRef.current = stopHits;
    clusterHitsRef.current = clusterHits;
    placeHitsRef.current = placeHits;
    placeClusterHitsRef.current = placeClusterHits;
    savedHitsRef.current = savedHits;
    muniHitsRef.current = muniHits;
    routeHitsRef.current = routeHits;
    buildingHitsRef.current = buildingHits;
    fareHitsRef.current = fareHits;
    } catch (err) {
      console.error("[MoryonGo MapCanvas draw error]", err);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#F4EFE4";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#334155";
      ctx.font = `700 13px ${MAP_FONT_FAMILY}`;
      ctx.textAlign = "center";
      ctx.fillText("Map recovering… drag or tap to refresh", w / 2, h / 2);
    }
  }, [
    prefs.mapStyle,
    activeBundle,
    satelliteLabelsEnabled,
    mapLayers,
    mergedRoutes,
    precomputedRoutes,
    precomputedMuniBoundaries,
    muniBrgyCountMap,
    precomputedEnvByLayer,
    precomputedStreets,
    selectedPlaceSettlement,
    precomputedActiveTrailPolys,
    precomputedWalkTrailPolys,
    precomputedFarePins,
    stops,
    mergedPlaces,
    verifiedHubs,
    filteredBuildings,
    sanitizedBuildings,
    settlements,
    activePlan,
    originPoint,
    destinationPoint,
    highlightedRouteId,
    selectedStop,
    selectedPlace,
    selectedFareRecordId,
    focusedFareZoneId,
    tricycleFareRecords,
    activeTricycleFareZones,
    selectedBuilding,
    savedPlaces,
    meterStatus,
    meterLastFixMs,
    meterDisplayLocation,
    meterAccuracyM,
    meterHeading,
    meterSpeedKmh,
    meterOutsideOperatingArea,
    meterShareBeacon,
    meterAllowedAudience,
    activeTrailSegmented,
    walkTrailSegmented,
    smartRideSession,
    liveMonitorSessions,
    userLiveTelemetry,
    userDisplayOverride,
    showRawUserMarker,
    is3DMode,
    isUserInteracting,
    setTileHealth,
    measureCanvasSize,
    disposeTileImage,
    municipalityWeather,
    weatherLayers,
    radar.host,
    radar.maxZoom,
    satellite.selectedDateIso,
    satellite.maxZoom,
    satellite.opacity,
    activeRadarFrame,
    pagasa.alerts,
    nightPrefs.mode,
    nightPrefs.lightingEnabled,
    nightPrefs.nightBrightness,
    nightPrefs.animationsEnabled,
    nightPrefs.animationIntensity,
    nightPrefs.sunriseAnimationEnabled,
    displayNightFactor,
    liveCameraRef,
    nightFactorOverride,
    effectiveReducedMotion,
    ambientLightNodes,
    morningState,
    solarPrefs,
    solarMunicipalSamples,
    heatVisionPrefs,
    heatVisionMunicipalSamples,
    heatVisionThresholds,
    heatVisionTappedPoint,
    activeHeatVisionSample
  ]);

  // Gentle, visibility- & gesture-paused ambient night glow breathing timer (zero GPU churn on mobile)
  useEffect(() => {
    const activeFactor =
      (prefs.mapStyle || "osm") === "night"
        ? nightPrefs.mode === "day"
          ? 0
          : 1
        : displayNightFactor;
    const hasNightPulse =
      activeFactor > 0.08 &&
      nightPrefs.lightingEnabled &&
      nightPrefs.animationIntensity !== "off" &&
      ambientLightNodes.length > 0;
    const hasSunriseShimmer =
      morningState.isActive &&
      (prefs.mapStyle || "osm") !== "night" &&
      nightPrefs.sunriseAnimationEnabled &&
      morningState.sunGlowAlpha > 0.02;
    if (
      !nightPrefs.animationsEnabled ||
      effectiveReducedMotion ||
      (!hasNightPulse && !hasSunriseShimmer)
    ) {
      return;
    }
    const perf = perfProfileRef.current;
    // On low-end phones, skip purely decorative sunrise shimmer ticks unless night lights are pulsing
    if (perf.tier === "mobile_low_end" && !hasNightPulse) {
      return;
    }
    const intervalMs = perf.tier === "mobile_low_end" ? 280 : perf.isMobile ? 180 : 120;
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (isUserInteracting() || inertiaRef.current.active) return;
      if (!isCanvasVisibleRef.current) return;
      if (!drawRafRef.current) {
        drawRafRef.current = requestAnimationFrame(() => {
          drawRafRef.current = null;
          drawCanvasRef.current();
        });
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    prefs.mapStyle,
    nightPrefs.mode,
    nightPrefs.lightingEnabled,
    nightPrefs.animationsEnabled,
    nightPrefs.animationIntensity,
    nightPrefs.sunriseAnimationEnabled,
    displayNightFactor,
    effectiveReducedMotion,
    ambientLightNodes.length,
    morningState.isActive,
    morningState.sunGlowAlpha,
    isUserInteracting
  ]);

  const drawCanvasRef = useRef(drawCanvas);
  drawCanvasRef.current = drawCanvas;
  const prevDrawCanvasRef = useRef(drawCanvas);

  // Draw on state updates (coalesced through drawRafRef and skipping redundant post-commit camera echoes)
  useEffect(() => {
    const drawFnChanged = prevDrawCanvasRef.current !== drawCanvas;
    prevDrawCanvasRef.current = drawCanvas;
    const committed = lastCommittedCamRef.current;
    const camMatchesCommitted =
      committed !== null &&
      Math.abs(committed.lat - camera.lat) < 1e-7 &&
      Math.abs(committed.lng - camera.lng) < 1e-7 &&
      Math.abs(committed.zoom - camera.zoom) < 1e-4;
    if (!drawFnChanged && camMatchesCommitted) {
      return;
    }
    if (!drawRafRef.current) {
      drawRafRef.current = requestAnimationFrame(() => {
        drawRafRef.current = null;
        drawCanvasRef.current();
      });
    }
  }, [drawCanvas, camera]);

  // Measure once + listen via ResizeObserver without causing per-frame layout reflow
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    const scheduleMeasureAndDraw = () => {
      if (resizeRafRef.current) cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = requestAnimationFrame(() => {
        resizeRafRef.current = null;
        measureCanvasSize();
        drawCanvasRef.current();
      });
    };
    scheduleMeasureAndDraw();

    let ro: ResizeObserver | null = null;
    if (parent && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(scheduleMeasureAndDraw);
      ro.observe(parent);
    }
    window.addEventListener("resize", scheduleMeasureAndDraw, { passive: true });
    window.addEventListener("orientationchange", scheduleMeasureAndDraw, { passive: true });
    window.addEventListener("moryongo:map-visible", scheduleMeasureAndDraw);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", scheduleMeasureAndDraw);
      window.removeEventListener("orientationchange", scheduleMeasureAndDraw);
      window.removeEventListener("moryongo:map-visible", scheduleMeasureAndDraw);
      if (resizeRafRef.current) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
    };
  }, [measureCanvasSize]);

  // Release every RAF handle and decoded tile listener on unmount (zero leaks)
  useEffect(() => {
    const su = smoothUserRef.current;
    const anim = animRef.current;
    const inertia = inertiaRef.current;
    const orient = orientRef.current;
    const fly = flyRef.current;
    const tiles = tileCacheRef.current;
    const remoteKalman = remoteKalmanRef.current;
    const textCache = textWidthCacheRef.current;
    return () => {
      if (su.rafId) cancelAnimationFrame(su.rafId);
      if (anim.rafId) cancelAnimationFrame(anim.rafId);
      if (inertia.rafId) cancelAnimationFrame(inertia.rafId);
      if (orient.rafId) cancelAnimationFrame(orient.rafId);
      if (fly.rafId) cancelAnimationFrame(fly.rafId);
      if (drawRafRef.current) cancelAnimationFrame(drawRafRef.current);
      if (resizeRafRef.current) cancelAnimationFrame(resizeRafRef.current);
      tiles.forEach((img) => disposeTileImage(img));
      tiles.clear();
      remoteKalman.clear();
      textCache.clear();
      ctxRef.current = null;
      disposeSunriseSprites();
      disposeHeatVisionCache();
      inFlightTilesRef.current = 0;
    };
  }, [disposeTileImage]);

  const handleTap = useCallback(
    (tx: number, ty: number) => {
      // 1. Saved Place pin tap
      for (const sh of savedHitsRef.current) {
        if (Math.hypot(sh.x - tx, sh.y - ty) < 18) {
          setFollowUserLocation(false);
          setCamera((c) => ({ ...c, lat: sh.place.lat, lng: sh.place.lng, zoom: Math.max(c.zoom, 13.5) }));
          showToast(sh.place.label || sh.place.name);
          return;
        }
      }

      // 1b. Direct tap on a visible Tricycle Fare price card / chip always wins
      for (const fh of fareHitsRef.current) {
        const hitLabelBox =
          fh.boxW > 20 &&
          tx >= fh.boxX - 3 &&
          tx <= fh.boxX + fh.boxW + 3 &&
          ty >= fh.boxY - 3 &&
          ty <= fh.boxY + fh.boxH + 3;
        if (hitLabelBox) {
          setSelectedBuilding(null);
          setSelectedStop(null);
          setSelectedPlace(null);
          setHighlightedRouteId(null);
          setSelectedFareRecordId(fh.pin.record.id);
          return;
        }
      }

      // 2. Stop Cluster tap
      for (const ch of clusterHitsRef.current) {
        if (Math.hypot(ch.x - tx, ch.y - ty) < 20) {
          setFollowUserLocation(false);
          setCamera((c) => ({
            lat: ch.cluster.lat,
            lng: ch.cluster.lng,
            zoom: Math.min(14.5, Math.max(c.zoom + 1.8, 12.6))
          }));
          return;
        }
      }

      // 2b. Place Cluster tap
      for (const pch of placeClusterHitsRef.current) {
        if (Math.hypot(pch.x - tx, pch.y - ty) < 20) {
          setFollowUserLocation(false);
          setCamera((c) => ({
            lat: pch.cluster.lat,
            lng: pch.cluster.lng,
            zoom: Math.min(15.2, Math.max(c.zoom + 1.8, 13.6))
          }));
          return;
        }
      }

      // 2c. Individual Place tap
      let placeHit: MarinduquePlace | null = null;
      let bestPlaceD = 22;
      for (const item of placeHitsRef.current) {
        const d = Math.hypot(item.x - tx, item.y - ty);
        if (d < bestPlaceD) {
          bestPlaceD = d;
          placeHit = item.place;
        }
      }
      if (placeHit) {
        setSelectedBuilding(null);
        setSelectedStop(null);
        setSelectedFareRecordId(null);
        setHighlightedRouteId(null);
        setSelectedPlace(placeHit);
        return;
      }

      // 2d. Tricycle Zone Fare Marker dot / mini chip tap (pick nearest pin)
      let bestFareHit: HitFarePin | null = null;
      let bestFareD = 22;
      for (const fh of fareHitsRef.current) {
        const d = Math.hypot(fh.x - tx, fh.y - ty);
        if (d < bestFareD) {
          bestFareD = d;
          bestFareHit = fh;
        }
      }
      if (bestFareHit) {
        setSelectedBuilding(null);
        setSelectedStop(null);
        setSelectedPlace(null);
        setHighlightedRouteId(null);
        setSelectedFareRecordId(bestFareHit.pin.record.id);
        return;
      }

      // 3. Individual stop / port / terminal tap
      let hitStop: StopData | null = null;
      let bestStopD = 24;
      for (const item of stopHitsRef.current) {
        const d = Math.hypot(item.x - tx, item.y - ty);
        if (d < bestStopD) {
          bestStopD = d;
          hitStop = item.stop;
        }
      }
      if (hitStop) {
        setSelectedBuilding(null);
        setSelectedPlace(null);
        setSelectedFareRecordId(null);
        setSelectedStop(hitStop);
        setHighlightedRouteId(null);
        return;
      }

      // 4. Municipality boundary label tap
      for (const mh of muniHitsRef.current) {
        if (Math.hypot(mh.x - tx, mh.y - ty) < 34) {
          setFollowUserLocation(false);
          setCamera((c) => ({ lat: mh.lat, lng: mh.lng, zoom: Math.max(c.zoom, 12.4) }));
          showToast(`Centered on ${mh.name}, Marinduque`);
          return;
        }
      }

      // 5. 3D buildings tap
      if (is3DMode && camRef.current.zoom >= 14.8 && buildingHitsRef.current.length) {
        const bHits = buildingHitsRef.current;
        for (let i = bHits.length - 1; i >= 0; i--) {
          const bh = bHits[i];
          if (pointInScreenPoly(tx, ty, bh.roofPts) || pointInScreenPoly(tx, ty, bh.basePts)) {
            setSelectedStop(null);
            setSelectedPlace(null);
            setSelectedFareRecordId(null);
            setHighlightedRouteId(null);
            setSelectedBuilding(bh.b);
            setActiveModal({ type: "building_3d", building: bh.b });
            return;
          }
        }
        let nearB: OsmBuilding | null = null;
        let nearD = 22;
        for (let i = bHits.length - 1; i >= 0; i--) {
          const bh = bHits[i];
          const d = Math.hypot(tx - bh.cxB, ty - (bh.cyB - bh.extrudePx * 0.5));
          if (d < nearD) {
            nearD = d;
            nearB = bh.b;
          }
        }
        if (nearB) {
          setSelectedStop(null);
          setSelectedPlace(null);
          setSelectedFareRecordId(null);
          setHighlightedRouteId(null);
          setSelectedBuilding(nearB);
          setActiveModal({ type: "building_3d", building: nearB });
          return;
        }
      }

      // 6. Jeepney route polyline tap
      let bestRoute: RouteData | null = null;
      let bestRouteDist = 14;
      for (const rh of routeHitsRef.current) {
        const pts = rh.pts;
        for (let i = 0; i < pts.length - 1; i++) {
          const d = distPointToSegPx(tx, ty, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
          if (d < bestRouteDist) {
            bestRouteDist = d;
            bestRoute = rh.route;
          }
        }
      }
      if (bestRoute) {
        setSelectedStop(null);
        setSelectedPlace(null);
        setSelectedFareRecordId(null);
        setSelectedBuilding(null);
        setHighlightedRouteId(bestRoute.id);
        return;
      }

      // 7. HeatVision tap-to-inspect anywhere inside Marinduque when HeatVision layer is active
      if (heatVisionPrefs.enabled) {
        const c = camRef.current;
        const { w, h } = sizeRef.current;
        const [dwX, dwY] = screenOffsetToWorldDelta(tx - w * 0.5, ty - h * 0.5, c.bearing, c.tilt);
        const tapLng = worldXToLng(lngToWorldX(c.lng, c.zoom) + dwX, c.zoom);
        const tapLat = worldYToLat(latToWorldY(c.lat, c.zoom) + dwY, c.zoom);
        if (isWithinMarinduqueBounds(tapLat, tapLng)) {
          const area = resolveMarinduqueAreaContext({
            lat: tapLat,
            lng: tapLng,
            accuracyMeters: null,
            municipalityBoundaries,
            settlements
          });
          if (!area.outsideOperatingArea) {
            const muniName = (area.municipality || "Boac") as MunicipalityName;
            const resolvedLabel = area.barangay
              ? `Brgy. ${area.barangay}, ${muniName}`
              : area.municipality
                ? `${muniName}, Marinduque`
                : area.label;
            inspectHeatVisionAtPoint(tapLat, tapLng, resolvedLabel, muniName);
          }
        }
      }
    },
    [
      heatVisionPrefs.enabled,
      inspectHeatVisionAtPoint,
      is3DMode,
      municipalityBoundaries,
      setActiveModal,
      setCamera,
      setFollowUserLocation,
      setHighlightedRouteId,
      setSelectedBuilding,
      setSelectedFareRecordId,
      setSelectedPlace,
      setSelectedStop,
      settlements,
      showToast
    ]
  );

  const commitCamera = useCallback(
    (next: { lat: number; lng: number; zoom: number }) => {
      if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng) || !Number.isFinite(next.zoom)) {
        return;
      }
      const snapped = { lat: next.lat, lng: next.lng, zoom: next.zoom };
      lastCommittedCamRef.current = snapped;
      setCamera(snapped);
    },
    [setCamera]
  );

  // Stable refs so native touch/wheel/window listeners mount ONCE with zero re-attach churn
  const handleTapRef = useRef(handleTap);
  handleTapRef.current = handleTap;
  const commitCameraRef = useRef(commitCamera);
  commitCameraRef.current = commitCamera;
  const setFollowRef = useRef(setFollowUserLocation);
  setFollowRef.current = setFollowUserLocation;
  const emitPoseRef = useRef(emitPoseIfChanged);
  emitPoseRef.current = emitPoseIfChanged;

  const scheduleDirectDraw = useCallback(() => {
    if (!drawRafRef.current) {
      drawRafRef.current = requestAnimationFrame(() => {
        drawRafRef.current = null;
        drawCanvasRef.current();
      });
    }
  }, []);

  const stopAllCameraMotion = useCallback(() => {
    const f = flyRef.current;
    if (f.rafId) cancelAnimationFrame(f.rafId);
    f.rafId = null;
    f.active = false;

    const a = animRef.current;
    if (a.rafId) cancelAnimationFrame(a.rafId);
    a.rafId = null;
    a.active = false;
    a.targetZoom = camRef.current.zoom;

    const inh = inertiaRef.current;
    if (inh.rafId) cancelAnimationFrame(inh.rafId);
    inh.rafId = null;
    inh.active = false;
    inh.vx = 0;
    inh.vy = 0;

    const o = orientRef.current;
    if (o.rafId) cancelAnimationFrame(o.rafId);
    o.rafId = null;
    o.active = false;
  }, []);

  const startInertiaGlide = useCallback((vx: number, vy: number) => {
    if (Math.hypot(vx, vy) < MAP_CAMERA_LIMITS.minFlingSpeedPxPerMs) {
      commitCameraRef.current(camRef.current);
      return;
    }
    const inh = inertiaRef.current;
    if (inh.rafId) cancelAnimationFrame(inh.rafId);
    inh.vx = vx;
    inh.vy = vy;
    inh.active = true;
    inh.lastTs = performance.now();

    const step = (now: number) => {
      if (!inh.active) {
        inh.rafId = null;
        return;
      }
      const dtMs = inh.lastTs > 0 ? now - inh.lastTs : 16.67;
      inh.lastTs = now;
      const res = stepInertiaVelocity(inh.vx, inh.vy, dtMs);
      inh.vx = res.vx;
      inh.vy = res.vy;

      const prev = camRef.current;
      const next = panCameraByScreenDelta(prev, res.dx, res.dy, allowGlobalViewRef.current);
      const hitEdge = Math.abs(next.lat - prev.lat) < 1e-10 && Math.abs(next.lng - prev.lng) < 1e-10;
      camRef.current = next;

      if (res.done || hitEdge) {
        inh.active = false;
        inh.rafId = null;
        inh.vx = 0;
        inh.vy = 0;
        // Single crisp settled paint with inertia marked inactive so labels/hit-targets rebuild cleanly
        drawCanvasRef.current();
        commitCameraRef.current(camRef.current);
        return;
      }
      drawCanvasRef.current();
      inh.rafId = requestAnimationFrame(step);
    };
    inh.rafId = requestAnimationFrame(step);
  }, []);

  const animateOrientationTo = useCallback((targetBearing: number, targetTilt: number, durationMs = 240) => {
    const o = orientRef.current;
    if (o.rafId) cancelAnimationFrame(o.rafId);
    o.startBearing = camRef.current.bearing;
    o.targetBearing = normalizeBearing(targetBearing);
    o.startTilt = camRef.current.tilt;
    o.targetTilt = clampTilt(targetTilt);
    o.startTs = performance.now();
    o.durationMs = Math.max(100, durationMs);
    o.active = true;

    const bearingDelta = shortestAngleDelta(o.startBearing, o.targetBearing);
    const tiltDelta = o.targetTilt - o.startTilt;
    if (Math.abs(bearingDelta) < 0.05 && Math.abs(tiltDelta) < 0.05) {
      camRef.current = { ...camRef.current, bearing: o.targetBearing, tilt: o.targetTilt };
      o.active = false;
      emitPoseRef.current(o.targetBearing, o.targetTilt);
      drawCanvasRef.current();
      return;
    }

    const step = (now: number) => {
      if (!o.active) {
        o.rafId = null;
        return;
      }
      const t = Math.min(1, Math.max(0, now - o.startTs) / o.durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextB = t >= 1 ? o.targetBearing : normalizeBearing(o.startBearing + bearingDelta * eased);
      const nextT = t >= 1 ? o.targetTilt : clampTilt(o.startTilt + tiltDelta * eased);
      camRef.current = { ...camRef.current, bearing: nextB, tilt: nextT };
      emitPoseRef.current(nextB, nextT);
      drawCanvasRef.current();
      if (t >= 1) {
        o.active = false;
        o.rafId = null;
        return;
      }
      o.rafId = requestAnimationFrame(step);
    };
    o.rafId = requestAnimationFrame(step);
  }, []);

  // Unified 60fps touch/wheel/gesture engine mounted ONCE for zero listener churn
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cancelInertia = () => {
      const inh = inertiaRef.current;
      if (inh.rafId) cancelAnimationFrame(inh.rafId);
      inh.rafId = null;
      inh.active = false;
      inh.vx = 0;
      inh.vy = 0;
    };

    const cancelFlyTo = () => {
      const f = flyRef.current;
      if (f.rafId) cancelAnimationFrame(f.rafId);
      f.rafId = null;
      f.active = false;
    };

    const cancelZoomAnim = () => {
      const a = animRef.current;
      if (a.rafId) cancelAnimationFrame(a.rafId);
      a.rafId = null;
      a.active = false;
      a.targetZoom = camRef.current.zoom;
    };

    const cancelOrientAnim = () => {
      const o = orientRef.current;
      if (o.rafId) cancelAnimationFrame(o.rafId);
      o.rafId = null;
      o.active = false;
    };

    const stepZoomAnim = (now: number) => {
      const a = animRef.current;
      if (!a.active) {
        a.rafId = null;
        return;
      }
      const { w, h } = sizeRef.current;
      const ax = a.anchorX !== null ? a.anchorX : w / 2;
      const ay = a.anchorY !== null ? a.anchorY : h / 2;

      const dtMs = a.lastTs > 0 ? now - a.lastTs : 16.67;
      a.lastTs = now;
      const dtFrames = Math.max(0.4, Math.min(2.8, dtMs / 16.67));
      const alpha = 1 - Math.pow(1 - a.speed, dtFrames);

      const cur = camRef.current;
      const diff = a.targetZoom - cur.zoom;
      if (Math.abs(diff) < 0.004) {
        camRef.current = transformCameraAroundAnchor(
          cur,
          a.targetZoom,
          cur.bearing,
          cur.tilt,
          ax,
          ay,
          w,
          h,
          allowGlobalViewRef.current
        );
        a.active = false;
        a.rafId = null;
        drawCanvasRef.current();
        commitCameraRef.current(camRef.current);
        return;
      }

      camRef.current = transformCameraAroundAnchor(
        cur,
        cur.zoom + diff * alpha,
        cur.bearing,
        cur.tilt,
        ax,
        ay,
        w,
        h,
        allowGlobalViewRef.current
      );
      drawCanvasRef.current();
      a.rafId = requestAnimationFrame(stepZoomAnim);
    };

    const startZoomAnim = (targetZ: number, anchorX: number | null, anchorY: number | null, speed = 0.24) => {
      cancelFlyTo();
      cancelInertia();
      const a = animRef.current;
      a.targetZoom = clampZoom(targetZ);
      a.anchorX = anchorX;
      a.anchorY = anchorY;
      a.speed = speed;
      a.active = true;
      if (!a.rafId) {
        a.lastTs = performance.now();
        a.rafId = requestAnimationFrame(stepZoomAnim);
      }
    };

    const stepFlyTo = (now: number) => {
      const f = flyRef.current;
      if (!f.active) {
        f.rafId = null;
        return;
      }
      const elapsed = Math.max(0, now - f.startTs);
      const t = Math.min(1, elapsed / Math.max(100, f.durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = camRef.current;
      if (t >= 1) {
        camRef.current = {
          ...cur,
          lat: f.targetLat,
          lng: f.targetLng,
          zoom: f.targetZoom
        };
        f.active = false;
        f.rafId = null;
        drawCanvasRef.current();
        commitCameraRef.current(camRef.current);
        return;
      }
      camRef.current = {
        ...cur,
        lat: f.startLat + (f.targetLat - f.startLat) * eased,
        lng: f.startLng + (f.targetLng - f.startLng) * eased,
        zoom: f.startZoom + (f.targetZoom - f.startZoom) * eased
      };
      drawCanvasRef.current();
      f.rafId = requestAnimationFrame(stepFlyTo);
    };

    const launchFly = (
      lat: number,
      lng: number,
      zoom: number | undefined,
      durationMs: number,
      isGpsFollow: boolean
    ) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (isGpsFollow && isUserInteracting()) return;
      cancelZoomAnim();
      cancelInertia();

      const cur = camRef.current;
      const allowGlobal = isOutsideIslandViewBounds(lat, lng);
      allowGlobalViewRef.current = allowGlobal;
      const targetLat = clampLat(lat, allowGlobal);
      const targetLng = clampLng(lng, allowGlobal);
      const targetZoom = clampZoom(typeof zoom === "number" && Number.isFinite(zoom) ? zoom : cur.zoom);

      const f = flyRef.current;
      if (f.rafId) cancelAnimationFrame(f.rafId);
      f.startLat = cur.lat;
      f.startLng = cur.lng;
      f.startZoom = cur.zoom;
      f.targetLat = targetLat;
      f.targetLng = targetLng;
      f.targetZoom = targetZoom;
      f.startTs = performance.now();
      f.durationMs = durationMs;
      f.isGpsFollow = isGpsFollow;
      f.active = true;
      animRef.current.targetZoom = targetZoom;
      f.rafId = requestAnimationFrame(stepFlyTo);
    };

    const onFlyTo = (evt: Event) => {
      const detail = (evt as CustomEvent<{ lat?: number; lng?: number; zoom?: number; durationMs?: number }>).detail;
      if (!detail || typeof detail.lat !== "number" || typeof detail.lng !== "number") return;
      launchFly(
        detail.lat,
        detail.lng,
        detail.zoom,
        typeof detail.durationMs === "number" ? detail.durationMs : 320,
        false
      );
    };

    const onFollowGps = (evt: Event) => {
      const detail = (evt as CustomEvent<{ lat?: number; lng?: number; minZoom?: number }>).detail;
      if (!detail || typeof detail.lat !== "number" || typeof detail.lng !== "number") return;
      // Preserve user's chosen zoom level during live GPS follow unless an initial lock requests minZoom
      const curZoom = camRef.current.zoom;
      const nextZoom =
        typeof detail.minZoom === "number" && curZoom < detail.minZoom ? detail.minZoom : curZoom;
      launchFly(detail.lat, detail.lng, nextZoom, 260, true);
    };

    const onResetOrientation = () => {
      animateOrientationTo(0, 0, 260);
    };

    const onSetTilt = (evt: Event) => {
      const detail = (evt as CustomEvent<{ tilt?: number }>).detail;
      if (!detail || typeof detail.tilt !== "number") return;
      animateOrientationTo(camRef.current.bearing, detail.tilt, 240);
    };

    // 1. Wheel / Trackpad pinch zoom (Shift+Wheel rotates smoothly)
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const ax = e.clientX - rect.left;
      const ay = e.clientY - rect.top;
      if (e.shiftKey && !e.ctrlKey) {
        cancelOrientAnim();
        const cur = camRef.current;
        const nextB = normalizeBearing(cur.bearing + (e.deltaY > 0 ? 10 : -10));
        camRef.current = transformCameraAroundAnchor(
          cur,
          cur.zoom,
          nextB,
          cur.tilt,
          ax,
          ay,
          sizeRef.current.w,
          sizeRef.current.h,
          allowGlobalViewRef.current
        );
        emitPoseRef.current(camRef.current.bearing, camRef.current.tilt);
        scheduleDirectDraw();
        return;
      }
      const a = animRef.current;
      const baseZ = a.active ? a.targetZoom : camRef.current.zoom;
      const delta = e.ctrlKey ? -e.deltaY * 0.015 : e.deltaY < 0 ? 0.52 : -0.52;
      startZoomAnim(baseZ + delta, ax, ay, e.ctrlKey ? 0.36 : 0.24);
    };

    // 2. Unified + / - button smooth zoom event
    const onButtonZoom = (evt: Event) => {
      const detail = (evt as CustomEvent<{ delta?: number; continuous?: boolean }>).detail;
      if (!detail || typeof detail.delta !== "number") return;
      const a = animRef.current;
      const baseZ = a.active ? a.targetZoom : camRef.current.zoom;
      startZoomAnim(baseZ + detail.delta, null, null, detail.continuous ? 0.36 : 0.24);
    };

    // 3. Native Touch Events (non-passive): 1:1 1-finger pan + slop + flick inertia + double-tap + 2-finger pinch/rotate/tilt
    const getTouchAngleDeg = (t1: Touch, t2: Touch) =>
      (Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180) / Math.PI;

    const beginPinch = (t1: Touch, t2: Touch, rectLeft: number, rectTop: number) => {
      const ts = touchRef.current;
      cancelFlyTo();
      cancelInertia();
      cancelZoomAnim();
      cancelOrientAnim();
      const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const midX = (t1.clientX + t2.clientX) / 2 - rectLeft;
      const midY = (t1.clientY + t2.clientY) / 2 - rectTop;
      const ang = getTouchAngleDeg(t1, t2);
      ts.pinching = true;
      ts.panning = false;
      ts.dragActivated = false;
      ts.wasMultiTouch = true;
      ts.startDist = dist;
      ts.lastDist = dist;
      ts.startAngleDeg = ang;
      ts.lastAngleDeg = ang;
      ts.rotateLocked = false;
      ts.tiltLocked = false;
      ts.tiltAccumY = 0;
      ts.lastMidX = midX;
      ts.lastMidY = midY;
      ts.lastY1 = t1.clientY;
      ts.lastY2 = t2.clientY;
      ts.velSamples = [];
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      cancelFlyTo();
      cancelInertia();
      const ts = touchRef.current;
      const rect = canvas.getBoundingClientRect();
      sizeRef.current.rectLeft = rect.left;
      sizeRef.current.rectTop = rect.top;

      if (e.touches.length >= 2) {
        beginPinch(e.touches[0], e.touches[1], rect.left, rect.top);
        return;
      }

      if (e.touches.length === 1) {
        cancelZoomAnim();
        const t = e.touches[0];
        const now = performance.now();
        ts.panning = true;
        ts.dragActivated = false;
        ts.shouldReleaseFollowOnEnd = false;
        ts.pinching = false;
        ts.wasMultiTouch = false;
        ts.moved = 0;
        ts.startX = t.clientX;
        ts.startY = t.clientY;
        ts.lastX = t.clientX;
        ts.lastY = t.clientY;
        ts.velSamples = [{ x: t.clientX, y: t.clientY, ts: now }];
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      const ts = touchRef.current;
      // Use cached rect offsets (measured in ResizeObserver + onTouchStart) to prevent synchronous layout reflows at 90-120Hz
      const rectLeft = sizeRef.current.rectLeft;
      const rectTop = sizeRef.current.rectTop;

      if (e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        if (!ts.pinching) {
          beginPinch(t1, t2, rectLeft, rectTop);
          return;
        }

        const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const midX = (t1.clientX + t2.clientX) / 2 - rectLeft;
        const midY = (t1.clientY + t2.clientY) / 2 - rectTop;
        const ang = getTouchAngleDeg(t1, t2);

        const dxMid = midX - ts.lastMidX;
        const dyMid = midY - ts.lastMidY;
        const dy1 = t1.clientY - ts.lastY1;
        const dy2 = t2.clientY - ts.lastY2;
        const stepDistRatio = dist / Math.max(12, ts.lastDist);
        const totalDistDelta = Math.abs(dist - ts.startDist);
        const totalTwist = Math.abs(shortestAngleDelta(ts.startAngleDeg, ang));
        const stepAngleDelta = shortestAngleDelta(ts.lastAngleDeg, ang);

        ts.lastMidX = midX;
        ts.lastMidY = midY;
        ts.lastY1 = t1.clientY;
        ts.lastY2 = t2.clientY;
        ts.lastDist = dist;
        ts.lastAngleDeg = ang;

        if (
          !ts.shouldReleaseFollowOnEnd &&
          followUserLocationRef.current &&
          (Math.hypot(dxMid, dyMid) > 2 || totalDistDelta > 6 || totalTwist > 4)
        ) {
          ts.shouldReleaseFollowOnEnd = true;
        }

        // Detect two-finger parallel vertical tilt vs two-finger rotation
        const bothVerticalSameDir = dy1 * dy2 > 0 && Math.abs(dyMid) > Math.abs(dxMid) * 1.15;
        if (!ts.rotateLocked && !ts.tiltLocked) {
          if (bothVerticalSameDir && totalDistDelta < 22 && totalTwist < 7) {
            ts.tiltAccumY += Math.abs(dyMid);
            if (ts.tiltAccumY >= MAP_CAMERA_LIMITS.tiltActivatePx) {
              ts.tiltLocked = true;
            }
          } else if (totalTwist >= MAP_CAMERA_LIMITS.rotateActivateDeg) {
            ts.rotateLocked = true;
          }
        }

        let nextPose = camRef.current;
        if (ts.tiltLocked) {
          // Two-finger vertical slide tilts map smoothly (drag up = tilt more 2.5D, drag down = flatten)
          const nextTilt = clampTilt(nextPose.tilt - dyMid * 0.34);
          nextPose = { ...nextPose, tilt: nextTilt };
          emitPoseRef.current(nextPose.bearing, nextPose.tilt);
        } else {
          // 1:1 midpoint pan + direct geometric zoom + optional rotation anchored strictly under fingers
          nextPose = panCameraByScreenDelta(nextPose, dxMid, dyMid, allowGlobalViewRef.current);
          const zoomDelta = Math.log2(Math.max(0.5, Math.min(2.0, stepDistRatio)));
          const nextBearing = ts.rotateLocked
            ? normalizeBearing(nextPose.bearing - stepAngleDelta)
            : nextPose.bearing;
          nextPose = transformCameraAroundAnchor(
            nextPose,
            nextPose.zoom + zoomDelta,
            nextBearing,
            nextPose.tilt,
            midX,
            midY,
            sizeRef.current.w,
            sizeRef.current.h,
            allowGlobalViewRef.current
          );
          if (ts.rotateLocked) {
            emitPoseRef.current(nextPose.bearing, nextPose.tilt);
          }
        }

        camRef.current = nextPose;
        animRef.current.targetZoom = nextPose.zoom;
        scheduleDirectDraw();
        return;
      }

      if (e.touches.length === 1 && ts.panning) {
        const t = e.touches[0];
        const now = performance.now();
        const totalFromStart = Math.hypot(t.clientX - ts.startX, t.clientY - ts.startY);

        // Hold camera perfectly still inside tap dead-zone slop so tapping markers never shifts the map;
        // once crossed, immediately apply displacement past dead-zone so drag starts without a dropped frame
        if (!ts.dragActivated) {
          if (totalFromStart < MAP_CAMERA_LIMITS.touchDragSlopPx) {
            ts.moved = Math.max(ts.moved, totalFromStart);
            return;
          }
          ts.dragActivated = true;
          const excessScale =
            totalFromStart > 0
              ? (totalFromStart - MAP_CAMERA_LIMITS.touchDragSlopPx) / totalFromStart
              : 0;
          const initDx = (t.clientX - ts.startX) * excessScale;
          const initDy = (t.clientY - ts.startY) * excessScale;
          ts.moved = Math.max(ts.moved, totalFromStart);
          ts.lastX = t.clientX;
          ts.lastY = t.clientY;
          ts.velSamples = [{ x: t.clientX, y: t.clientY, ts: now }];
          if (!ts.shouldReleaseFollowOnEnd && followUserLocationRef.current) {
            ts.shouldReleaseFollowOnEnd = true;
          }
          if (initDx !== 0 || initDy !== 0) {
            camRef.current = panCameraByScreenDelta(
              camRef.current,
              initDx,
              initDy,
              allowGlobalViewRef.current
            );
          }
          scheduleDirectDraw();
          return;
        }

        const dx = t.clientX - ts.lastX;
        const dy = t.clientY - ts.lastY;
        ts.moved += Math.hypot(dx, dy);
        ts.lastX = t.clientX;
        ts.lastY = t.clientY;
        recordVelocitySample(ts.velSamples, t.clientX, t.clientY, now);

        camRef.current = panCameraByScreenDelta(
          camRef.current,
          dx,
          dy,
          allowGlobalViewRef.current
        );
        scheduleDirectDraw();
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const ts = touchRef.current;
      const now = performance.now();

      if (e.touches.length === 1) {
        // Seamless transition from 2 fingers down to 1 finger without camera jump or spurious tap
        const t = e.touches[0];
        const shouldSnapNorth =
          ts.rotateLocked && Math.abs(camRef.current.bearing) <= MAP_CAMERA_LIMITS.rotateSnapNorthDeg;
        ts.pinching = false;
        ts.rotateLocked = false;
        ts.tiltLocked = false;
        ts.panning = true;
        ts.dragActivated = true;
        ts.wasMultiTouch = true;
        ts.lastX = t.clientX;
        ts.lastY = t.clientY;
        ts.velSamples = [{ x: t.clientX, y: t.clientY, ts: now }];
        if (shouldSnapNorth) animateOrientationTo(0, camRef.current.tilt, 160);
        scheduleDirectDraw();
        return;
      }

      if (e.touches.length === 0) {
        const wasPinch = ts.pinching;
        const wasRotate = ts.rotateLocked;
        const wasDragging = ts.dragActivated;
        const shouldTap =
          e.type === "touchend" && ts.panning && !ts.wasMultiTouch && !ts.dragActivated;
        const tapX = ts.startX;
        const tapY = ts.startY;
        const releaseVel =
          e.type === "touchend" && wasDragging && !wasPinch
            ? computeReleaseVelocity(ts.velSamples, now)
            : { vx: 0, vy: 0 };

        const shouldReleaseFollow = ts.shouldReleaseFollowOnEnd;
        ts.panning = false;
        ts.dragActivated = false;
        ts.shouldReleaseFollowOnEnd = false;
        ts.pinching = false;
        ts.rotateLocked = false;
        ts.tiltLocked = false;
        ts.wasMultiTouch = false;
        ts.moved = 0;
        ts.velSamples = [];

        if (shouldReleaseFollow) {
          setFollowRef.current(false);
        }

        if (wasRotate && Math.abs(camRef.current.bearing) <= MAP_CAMERA_LIMITS.rotateSnapNorthDeg) {
          animateOrientationTo(0, camRef.current.tilt, 180);
        }

        if (wasPinch) {
          // Trigger crisp final tile fetch at settled zoom level & commit camera once
          scheduleDirectDraw();
          commitCameraRef.current(camRef.current);
          return;
        }

        if (shouldTap) {
          const rect = canvas.getBoundingClientRect();
          const localX = tapX - rect.left;
          const localY = tapY - rect.top;
          const isDoubleTap =
            ts.lastTapTs > 0 &&
            now - ts.lastTapTs <= MAP_CAMERA_LIMITS.doubleTapMaxDelayMs &&
            Math.hypot(tapX - ts.lastTapX, tapY - ts.lastTapY) <= MAP_CAMERA_LIMITS.doubleTapMaxDistPx;

          if (isDoubleTap) {
            ts.lastTapTs = 0;
            startZoomAnim(camRef.current.zoom + 1.25, localX, localY, 0.25);
          } else {
            ts.lastTapTs = now;
            ts.lastTapX = tapX;
            ts.lastTapY = tapY;
            handleTapRef.current(localX, localY);
          }
          return;
        }

        if (wasDragging && (releaseVel.vx !== 0 || releaseVel.vy !== 0)) {
          startInertiaGlide(releaseVel.vx, releaseVel.vy);
        } else {
          // Repaint settled frame so mobile gesture-deferred labels & route hit-targets restore immediately
          if (wasDragging) scheduleDirectDraw();
          commitCameraRef.current(camRef.current);
        }
      }
    };

    const clearRadarCache = () => {
      const rCache = radarTileCacheRef.current;
      rCache.forEach((img) => {
        img.onload = null;
        img.onerror = null;
        img.src = "";
      });
      rCache.clear();
    };

    const onTrimMemory = () => {
      pruneLruCache(
        tileCacheRef.current,
        perfProfileRef.current.trimMemoryTileLimit,
        disposeTileImage
      );
      clearRadarCache();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopAllCameraMotion();
        if (perfProfileRef.current.isMobile) {
          pruneLruCache(
            tileCacheRef.current,
            perfProfileRef.current.trimMemoryTileLimit,
            disposeTileImage
          );
          clearRadarCache();
        }
      } else {
        scheduleDirectDraw();
      }
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEndOrCancel, { passive: true });
    canvas.addEventListener("touchcancel", onTouchEndOrCancel, { passive: true });
    window.addEventListener("moryongo:zoom", onButtonZoom);
    window.addEventListener("moryongo:flyto", onFlyTo);
    window.addEventListener("moryongo:follow-gps", onFollowGps);
    window.addEventListener("moryongo:reset-orientation", onResetOrientation);
    window.addEventListener("moryongo:set-tilt", onSetTilt);
    window.addEventListener("moryongo:trim-memory", onTrimMemory);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopAllCameraMotion();
      clearRadarCache();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEndOrCancel);
      canvas.removeEventListener("touchcancel", onTouchEndOrCancel);
      window.removeEventListener("moryongo:zoom", onButtonZoom);
      window.removeEventListener("moryongo:flyto", onFlyTo);
      window.removeEventListener("moryongo:follow-gps", onFollowGps);
      window.removeEventListener("moryongo:reset-orientation", onResetOrientation);
      window.removeEventListener("moryongo:set-tilt", onSetTilt);
      window.removeEventListener("moryongo:trim-memory", onTrimMemory);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    animateOrientationTo,
    disposeTileImage,
    isUserInteracting,
    scheduleDirectDraw,
    startInertiaGlide,
    stopAllCameraMotion
  ]);

  const finishMousePointer = (e: React.PointerEvent<HTMLCanvasElement>, allowTap: boolean) => {
    if (e.pointerType === "touch") return;
    const md = mouseDragRef.current;
    if (!md.active || md.pointerId !== e.pointerId) return;
    const wasMode = md.mode;
    const wasDragging = md.dragActivated;
    const releaseVel =
      allowTap && wasMode === "pan" && wasDragging
        ? computeReleaseVelocity(md.velSamples, performance.now())
        : { vx: 0, vy: 0 };

    md.active = false;
    md.dragActivated = false;
    md.didReleaseFollow = false;
    md.pointerId = null;
    md.velSamples = [];

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (wasMode === "orient") {
      if (Math.abs(camRef.current.bearing) <= MAP_CAMERA_LIMITS.rotateSnapNorthDeg) {
        animateOrientationTo(0, camRef.current.tilt, 180);
      }
      return;
    }

    if (allowTap && !wasDragging) {
      const r = e.currentTarget.getBoundingClientRect();
      handleTapRef.current(e.clientX - r.left, e.clientY - r.top);
      return;
    }

    if (releaseVel.vx !== 0 || releaseVel.vy !== 0) {
      startInertiaGlide(releaseVel.vx, releaseVel.vy);
    } else if (!animRef.current.active) {
      commitCameraRef.current(camRef.current);
    }
  };

  return (
    <canvas
      id="marinduqueCanvas"
      ref={canvasRef}
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const ax = e.clientX - r.left;
        const ay = e.clientY - r.top;
        stopAllCameraMotion();
        const a = animRef.current;
        a.targetZoom = clampZoom(camRef.current.zoom + 1.25);
        a.anchorX = ax;
        a.anchorY = ay;
        a.speed = 0.26;
        a.active = true;
        a.lastTs = performance.now();
        const step = (now: number) => {
          if (!a.active) {
            a.rafId = null;
            return;
          }
          const dtFrames = Math.max(0.4, Math.min(2.8, (now - a.lastTs) / 16.67));
          a.lastTs = now;
          const alpha = 1 - Math.pow(1 - a.speed, dtFrames);
          const cur = camRef.current;
          const diff = a.targetZoom - cur.zoom;
          const { w, h } = sizeRef.current;
          if (Math.abs(diff) < 0.004) {
            camRef.current = transformCameraAroundAnchor(
              cur,
              a.targetZoom,
              cur.bearing,
              cur.tilt,
              ax,
              ay,
              w,
              h,
              allowGlobalViewRef.current
            );
            a.active = false;
            a.rafId = null;
            drawCanvasRef.current();
            commitCameraRef.current(camRef.current);
            return;
          }
          camRef.current = transformCameraAroundAnchor(
            cur,
            cur.zoom + diff * alpha,
            cur.bearing,
            cur.tilt,
            ax,
            ay,
            w,
            h,
            allowGlobalViewRef.current
          );
          drawCanvasRef.current();
          a.rafId = requestAnimationFrame(step);
        };
        a.rafId = requestAnimationFrame(step);
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "touch") return;
        stopAllCameraMotion();
        const isOrientDrag = e.button === 2 || (e.button === 0 && e.shiftKey);
        const now = performance.now();
        mouseDragRef.current = {
          active: true,
          mode: isOrientDrag ? "orient" : "pan",
          dragActivated: false,
          didReleaseFollow: false,
          pointerId: e.pointerId,
          moved: 0,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          velSamples: [{ x: e.clientX, y: e.clientY, ts: now }]
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors
        }
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "touch") return;
        const md = mouseDragRef.current;
        if (!md.active || md.pointerId !== e.pointerId) return;
        const now = performance.now();
        const totalFromStart = Math.hypot(e.clientX - md.startX, e.clientY - md.startY);
        if (!md.dragActivated) {
          if (totalFromStart < MAP_CAMERA_LIMITS.mouseDragSlopPx) {
            md.moved = Math.max(md.moved, totalFromStart);
            return;
          }
          md.dragActivated = true;
          md.lastX = e.clientX;
          md.lastY = e.clientY;
          md.velSamples = [{ x: e.clientX, y: e.clientY, ts: now }];
          if (md.mode === "pan" && !md.didReleaseFollow) {
            md.didReleaseFollow = true;
            setFollowRef.current(false);
          }
          return;
        }

        const dx = e.clientX - md.lastX;
        const dy = e.clientY - md.lastY;
        md.moved += Math.hypot(dx, dy);
        md.lastX = e.clientX;
        md.lastY = e.clientY;

        if (md.mode === "orient") {
          const cur = camRef.current;
          const nextBearing = normalizeBearing(cur.bearing + dx * 0.38);
          const nextTilt = clampTilt(cur.tilt - dy * 0.28);
          camRef.current = { ...cur, bearing: nextBearing, tilt: nextTilt };
          emitPoseRef.current(nextBearing, nextTilt);
          scheduleDirectDraw();
          return;
        }

        recordVelocitySample(md.velSamples, e.clientX, e.clientY, now);
        camRef.current = panCameraByScreenDelta(
          camRef.current,
          dx,
          dy,
          allowGlobalViewRef.current
        );
        scheduleDirectDraw();
      }}
      onPointerUp={(e) => finishMousePointer(e, true)}
      onPointerCancel={(e) => finishMousePointer(e, false)}
    />
  );
};

export const MarinduqueMapCanvas: React.FC<MarinduqueMapCanvasProps> = React.memo(MarinduqueMapCanvasInner);
