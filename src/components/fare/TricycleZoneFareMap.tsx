import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MANIWAYA_ISLAND,
  MARINDUQUE_COASTLINE,
  MUNI_CENTERS,
  OSM_CELL_SIZE,
  TRES_REYES,
  getPlaceCategoryDef
} from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import {
  collectNearbyCachedCellData,
  fetchBuildingCell,
  getCachedBuildingTile
} from "../../services/osmService";
import {
  LOCATION_PENDING_LABEL,
  OFFICIAL_MAX_CAPACITY_LABEL,
  computeZoneMapViewport,
  formatMatrixPeso,
  formatPublicRecordCoordLabel,
  formatRecordCoordLabel,
  getDirectionalRouteInfo,
  getZoneCorridorSegments,
  getZoneMapMarkers,
  getZoneOriginRoutePath,
  hasRecordCoordinates,
  isRecordLocationPending,
  roundCoord,
  stripOriginPrefix
} from "../../services/tricycleFareMatrixService";
import type {
  IslandSettlement,
  MapStreetLabel,
  MapStyleId,
  MarinduquePlace,
  OsmBuilding
} from "../../types/moryon";
import type { TricycleFareRecord, TricycleFareZoneOrigin } from "../../types/tricycleFareMatrix";
import {
  latToWorldY,
  lngToWorldX,
  pointInScreenPoly,
  sanitizeBuildingPrivacy,
  worldXToLng,
  worldYToLat
} from "../../utils/geoMath";
import {
  MAP_CAMERA_LIMITS,
  clampCameraPose,
  clampZoom,
  panCameraByScreenDelta,
  transformCameraAroundAnchor
} from "../../utils/mapCameraMath";
import type { MapCameraPose } from "../../utils/mapCameraMath";
import {
  computeMarkerLabelLayouts,
  formatMapDestinationLabel,
  tryPlaceCanvasRect
} from "../../utils/mapLabelLayout";
import type { LabelRect } from "../../utils/mapLabelLayout";
import {
  drawCartoHaloText,
  getMapSurfaceTheme,
  getOceanBackdropColor
} from "../../utils/mapTheme";

interface TileImgEntry {
  img: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
  fallbackStep: number;
}

function buildZoneTileUrl(
  layer: "street" | "satellite" | "satellite_labels" | "night" | "night_labels",
  z: number,
  x: number,
  y: number,
  step: number
): string | null {
  if (layer === "night") {
    if (step === 0)
      return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
    if (step === 1)
      return `https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
    return null;
  }
  if (layer === "night_labels") {
    if (step === 0)
      return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`;
    if (step === 1)
      return `https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`;
    return null;
  }
  if (layer === "satellite") {
    if (step === 0)
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    if (step === 1)
      return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    return null;
  }
  if (layer === "satellite_labels") {
    if (step === 0)
      return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
    if (step === 1)
      return `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
    return null;
  }
  // Street mode: keyless Esri World Street Map & Topo fallback (CORS & WebView-safe)
  if (step === 0)
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  if (step === 1)
    return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  if (step === 2)
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
  return null;
}

export interface PreviewDraftMarker {
  destination: string;
  regularFare: number;
  discountedFare: number;
  latitude: number | null;
  longitude: number | null;
  locationVerified: boolean;
  mapVisibility: boolean;
  coordinateSource?: string | null;
}

interface HitLandmark {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  x: number;
  y: number;
  sourceLabel: string;
}

interface HitBuildingPoly {
  building: OsmBuilding;
  pts: [number, number][];
}

interface TricycleZoneFareMapProps {
  zoneId: string;
  zoneName: string;
  zoneOrigin?: TricycleFareZoneOrigin | null;
  zoneCapacityNotice?: string | null;
  records: TricycleFareRecord[];
  selectedRecordId: string | null;
  selectedSublocationId?: string | null;
  onSelectRecord: (recordId: string | null, sublocationId?: string | null) => void;
  defaultStyle?: MapStyleId;
  previewDraft?: PreviewDraftMarker | null;
  focusNonce?: number;
  compactHeight?: number;
  isAdminMode?: boolean;
  onPickCoordinate?: (lat: number, lng: number, suggestedSource?: string) => void;
}

export const TricycleZoneFareMap: React.FC<TricycleZoneFareMapProps> = ({
  zoneId,
  zoneName,
  zoneOrigin = null,
  zoneCapacityNotice = null,
  records,
  selectedRecordId,
  selectedSublocationId,
  onSelectRecord,
  defaultStyle = "osm",
  previewDraft = null,
  focusNonce = 0,
  compactHeight,
  isAdminMode,
  onPickCoordinate
}) => {
  const effectiveAdminMode = isAdminMode ?? Boolean(onPickCoordinate || previewDraft);
  const {
    buildings: contextBuildings,
    mergedPlaces,
    settlements: contextSettlements
  } = useMoryon();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileCacheRef = useRef<Map<string, TileImgEntry>>(new Map());
  const animRef = useRef<number | null>(null);
  const buildingHitsRef = useRef<HitBuildingPoly[]>([]);
  const landmarkHitsRef = useRef<HitLandmark[]>([]);

  const [tileTick, setTileTick] = useState(0);
  const [showPendingDrawer, setShowPendingDrawer] = useState(false);
  const [showOriginPopup, setShowOriginPopup] = useState(false);
  const [showBuildingsLayer, setShowBuildingsLayer] = useState(true);
  const [inspectedLandmark, setInspectedLandmark] = useState<{
    name: string;
    subtitle: string;
    lat: number;
    lng: number;
  } | null>(null);

  const [zoneCellBuildings, setZoneCellBuildings] = useState<OsmBuilding[]>([]);
  const [zoneCellStreets, setZoneCellStreets] = useState<MapStreetLabel[]>([]);
  const [zoneCellSettlements, setZoneCellSettlements] = useState<IslandSettlement[]>([]);
  const [zoneCellPlaces, setZoneCellPlaces] = useState<MarinduquePlace[]>([]);
  const [loadingBuildings, setLoadingBuildings] = useState(false);

  const [mapStyle, setMapStyle] = useState<MapStyleId>(defaultStyle);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 640, h: compactHeight || 360 });

  const initialViewport = useMemo(
    () => computeZoneMapViewport(records, zoneId, zoneOrigin),
    // Only recompute initial viewport reference when zoneId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zoneId]
  );

  const [camera, setCamera] = useState<MapCameraPose>(() =>
    clampCameraPose({
      lat: initialViewport.lat,
      lng: initialViewport.lng,
      zoom: initialViewport.zoom,
      bearing: 0,
      tilt: 0
    })
  );
  const cameraRef = useRef<MapCameraPose>(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  const plottableMarkers = useMemo(
    () => getZoneMapMarkers(records, zoneId),
    [records, zoneId]
  );

  const pendingRecords = useMemo(
    () =>
      records
        .filter((r) => r.zoneId === zoneId && isRecordLocationPending(r))
        .slice()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs),
    [records, zoneId]
  );

  const selectedRecord = useMemo(() => {
    if (!selectedRecordId) return null;
    return records.find((r) => r.id === selectedRecordId && r.zoneId === zoneId) || null;
  }, [records, selectedRecordId, zoneId]);

  const activeSublocation = useMemo(() => {
    if (!selectedRecord || !selectedRecord.sublocations?.length || !selectedSublocationId) {
      return null;
    }
    return selectedRecord.sublocations.find((s) => s.id === selectedSublocationId) || null;
  }, [selectedRecord, selectedSublocationId]);

  const corridorSegments = useMemo(() => getZoneCorridorSegments(zoneId), [zoneId]);

  const directionalRouteInfo = useMemo(() => {
    if (zoneOrigin) return null;
    if (
      previewDraft &&
      typeof previewDraft.latitude === "number" &&
      typeof previewDraft.longitude === "number"
    ) {
      return getDirectionalRouteInfo(
        zoneId,
        {
          id: selectedRecord?.id || "__preview__",
          destination: previewDraft.destination || selectedRecord?.destination || "",
          latitude: previewDraft.latitude,
          longitude: previewDraft.longitude
        },
        records
      );
    }
    if (
      selectedRecord &&
      selectedRecord.locationVerified &&
      hasRecordCoordinates(selectedRecord)
    ) {
      return getDirectionalRouteInfo(
        zoneId,
        {
          id: selectedRecord.id,
          destination: selectedRecord.destination,
          latitude: activeSublocation ? activeSublocation.latitude : selectedRecord.latitude,
          longitude: activeSublocation ? activeSublocation.longitude : selectedRecord.longitude
        },
        records
      );
    }
    return null;
  }, [zoneId, zoneOrigin, previewDraft, selectedRecord, activeSublocation, records]);

  const activeRoutePath = useMemo(() => {
    if (!zoneOrigin) return directionalRouteInfo?.path ?? null;
    if (
      previewDraft &&
      typeof previewDraft.latitude === "number" &&
      typeof previewDraft.longitude === "number"
    ) {
      return getZoneOriginRoutePath(
        zoneId,
        {
          id: selectedRecord?.id || "__preview__",
          latitude: previewDraft.latitude,
          longitude: previewDraft.longitude
        },
        zoneOrigin
      );
    }
    if (
      selectedRecord &&
      selectedRecord.locationVerified &&
      hasRecordCoordinates(selectedRecord)
    ) {
      return getZoneOriginRoutePath(
        zoneId,
        {
          id: selectedRecord.id,
          latitude: activeSublocation ? activeSublocation.latitude : selectedRecord.latitude,
          longitude: activeSublocation ? activeSublocation.longitude : selectedRecord.longitude
        },
        zoneOrigin
      );
    }
    return null;
  }, [zoneId, zoneOrigin, previewDraft, selectedRecord, activeSublocation, directionalRouteInfo]);

  const mergedBuildings = useMemo(() => {
    const byId = new Map<string, OsmBuilding>();
    for (const b of contextBuildings) {
      byId.set(b.id, sanitizeBuildingPrivacy(b));
    }
    for (const b of zoneCellBuildings) {
      byId.set(b.id, sanitizeBuildingPrivacy(b));
    }
    return Array.from(byId.values());
  }, [contextBuildings, zoneCellBuildings]);

  const mergedSettlements = useMemo(() => {
    const byId = new Map<string, IslandSettlement>();
    for (const s of contextSettlements) byId.set(s.id, s);
    for (const s of zoneCellSettlements) byId.set(s.id, s);
    return Array.from(byId.values());
  }, [contextSettlements, zoneCellSettlements]);

  const mergedZonePlaces = useMemo(() => {
    const byId = new Map<string, MarinduquePlace>();
    for (const p of mergedPlaces) byId.set(p.id, p);
    for (const p of zoneCellPlaces) {
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
    return Array.from(byId.values());
  }, [mergedPlaces, zoneCellPlaces]);

  // Fetch live OSM buildings, streets & local places around the Zone Map viewport
  const buildingFetchSeqRef = useRef(0);
  useEffect(() => {
    if (!showBuildingsLayer || camera.zoom < 12.5) {
      setLoadingBuildings(false);
      return;
    }
    const cLat = Math.max(13.15, Math.min(13.59, camera.lat));
    const cLng = Math.max(121.79, Math.min(122.21, camera.lng));
    const cellLat = Math.floor(cLat / OSM_CELL_SIZE);
    const cellLng = Math.floor(cLng / OSM_CELL_SIZE);

    if (getCachedBuildingTile(cellLat, cellLng)) {
      const cached = collectNearbyCachedCellData(cellLat, cellLng);
      setZoneCellBuildings(cached.buildings);
      setZoneCellStreets(cached.streets);
      if (cached.settlements.length) setZoneCellSettlements(cached.settlements);
      if (cached.places?.length) setZoneCellPlaces(cached.places);
      setLoadingBuildings(false);
      return;
    }

    const seq = ++buildingFetchSeqRef.current;
    const tid = window.setTimeout(async () => {
      setLoadingBuildings(true);
      const res = await fetchBuildingCell(cellLat, cellLng);
      if (seq !== buildingFetchSeqRef.current) return;
      setZoneCellBuildings(res.buildings);
      setZoneCellStreets(res.streets);
      if (res.settlements.length) setZoneCellSettlements(res.settlements);
      if (res.places?.length) setZoneCellPlaces(res.places);
      setLoadingBuildings(false);
    }, 180);

    return () => window.clearTimeout(tid);
  }, [camera.lat, camera.lng, camera.zoom, showBuildingsLayer]);

  const animateCameraTo = useCallback(
    (targetLat: number, targetLng: number, targetZoom: number) => {
      if (animRef.current !== null) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
      const start = cameraRef.current;
      const goal = clampCameraPose({
        lat: targetLat,
        lng: targetLng,
        zoom: clampZoom(targetZoom),
        bearing: 0,
        tilt: 0
      });
      const startTs = performance.now();
      const durationMs = 340;

      const step = (now: number) => {
        const t = Math.min(1, (now - startTs) / durationMs);
        const ease = 1 - Math.pow(1 - t, 3);
        const nextPose = clampCameraPose({
          lat: start.lat + (goal.lat - start.lat) * ease,
          lng: start.lng + (goal.lng - start.lng) * ease,
          zoom: start.zoom + (goal.zoom - start.zoom) * ease,
          bearing: 0,
          tilt: 0
        });
        cameraRef.current = nextPose;
        setCamera(nextPose);
        if (t < 1) {
          animRef.current = requestAnimationFrame(step);
        } else {
          animRef.current = null;
        }
      };
      animRef.current = requestAnimationFrame(step);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  // Re-center and collapse pending/origin drawers when switching zones
  useEffect(() => {
    setShowPendingDrawer(false);
    setShowOriginPopup(false);
    setInspectedLandmark(null);
    const vp = computeZoneMapViewport(records, zoneId, zoneOrigin);
    animateCameraTo(vp.lat, vp.lng, vp.zoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneId]);

  // Center map smoothly whenever a verified destination is selected or admin focuses a preview
  useEffect(() => {
    if (
      previewDraft &&
      typeof previewDraft.latitude === "number" &&
      typeof previewDraft.longitude === "number"
    ) {
      animateCameraTo(
        previewDraft.latitude,
        previewDraft.longitude,
        Math.max(cameraRef.current.zoom, 15.5)
      );
      return;
    }
    if (activeSublocation) {
      animateCameraTo(
        activeSublocation.latitude,
        activeSublocation.longitude,
        Math.max(cameraRef.current.zoom, 15.4)
      );
      return;
    }
    if (
      selectedRecord &&
      selectedRecord.locationVerified &&
      hasRecordCoordinates(selectedRecord)
    ) {
      setShowOriginPopup(false);
      animateCameraTo(
        selectedRecord.latitude as number,
        selectedRecord.longitude as number,
        Math.max(cameraRef.current.zoom, 15.1)
      );
    }
  }, [selectedRecord, activeSublocation, previewDraft, focusNonce, animateCameraTo]);

  // Measure viewport container responsively
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Drag / pan gesture refs
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({ active: false, pointerId: null, lastX: 0, lastY: 0, moved: false });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("[data-tfm-interactive='true']")) return;
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) < 3) return;
    dragRef.current.moved = true;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    const next = panCameraByScreenDelta(cameraRef.current, dx, dy);
    cameraRef.current = next;
    setCamera(next);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId !== e.pointerId) return;
    const wasTap = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.pointerId = null;

    if (
      !wasTap ||
      e.type !== "pointerup" ||
      !viewportRef.current ||
      (e.target as HTMLElement).closest("[data-tfm-interactive='true']")
    ) {
      return;
    }

    const rect = viewportRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // 1. Check if tap hit a rendered Public Landmark / OSM Place
    for (let i = landmarkHitsRef.current.length - 1; i >= 0; i--) {
      const lm = landmarkHitsRef.current[i];
      if (Math.hypot(sx - lm.x, sy - lm.y) <= 15) {
        if (onPickCoordinate) {
          onPickCoordinate(roundCoord(lm.lat), roundCoord(lm.lng), lm.sourceLabel);
        } else {
          setInspectedLandmark({
            name: lm.name,
            subtitle: lm.subtitle,
            lat: lm.lat,
            lng: lm.lng
          });
        }
        return;
      }
    }

    // 2. Check if tap hit an OSM Building polygon
    for (let i = buildingHitsRef.current.length - 1; i >= 0; i--) {
      const bh = buildingHitsRef.current[i];
      if (pointInScreenPoly(sx, sy, bh.pts)) {
        const b = bh.building;
        const label =
          b.category === "house"
            ? "Residential Building · OpenStreetMap"
            : `${b.name}${b.address ? ` · ${b.address}` : ""}`;
        if (onPickCoordinate) {
          onPickCoordinate(
            roundCoord(b.centerLat),
            roundCoord(b.centerLng),
            b.category === "house"
              ? "OpenStreetMap Building Footprint"
              : `OpenStreetMap · ${b.name}`
          );
        } else {
          setInspectedLandmark({
            name: b.category === "house" ? b.subType : b.name,
            subtitle: label,
            lat: b.centerLat,
            lng: b.centerLng
          });
        }
        return;
      }
    }

    // 3. Otherwise pick exact map coordinate (for Admin) or clear landmark preview
    if (onPickCoordinate) {
      const cam = cameraRef.current;
      const camWx = lngToWorldX(cam.lng, cam.zoom);
      const camWy = latToWorldY(cam.lat, cam.zoom);
      const clickWx = camWx + (sx - size.w / 2);
      const clickWy = camWy + (sy - size.h / 2);
      const lat = roundCoord(worldYToLat(clickWy, cam.zoom));
      const lng = roundCoord(worldXToLng(clickWx, cam.zoom));
      onPickCoordinate(lat, lng);
    } else {
      setInspectedLandmark(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = viewportRef.current;
    if (!el) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const ax = e.clientX - rect.left;
    const ay = e.clientY - rect.top;
    const delta = e.deltaY < 0 ? 0.55 : -0.55;
    const next = transformCameraAroundAnchor(
      cameraRef.current,
      cameraRef.current.zoom + delta,
      0,
      0,
      ax,
      ay,
      rect.width,
      rect.height
    );
    cameraRef.current = next;
    setCamera(next);
  };

  const zoomBy = (delta: number) => {
    const next = clampCameraPose({
      ...cameraRef.current,
      zoom: clampZoom(cameraRef.current.zoom + delta)
    });
    animateCameraTo(next.lat, next.lng, next.zoom);
  };

  const handleRecenter = () => {
    const vp = computeZoneMapViewport(records, zoneId, zoneOrigin);
    animateCameraTo(vp.lat, vp.lng, vp.zoom);
  };

  const handleFitTwoPoints = (latA: number, lngA: number, latB: number, lngB: number) => {
    const minLat = Math.min(latA, latB);
    const maxLat = Math.max(latA, latB);
    const minLng = Math.min(lngA, lngB);
    const maxLng = Math.max(lngA, lngB);
    const span = Math.max(maxLat - minLat, maxLng - minLng);
    let zoom = 14.4;
    if (span > 0.08) zoom = 12.1;
    else if (span > 0.04) zoom = 12.9;
    else if (span > 0.02) zoom = 13.7;
    else if (span < 0.008) zoom = 15.0;
    animateCameraTo((minLat + maxLat) / 2, (minLng + maxLng) / 2, zoom);
  };

  const handleFitOriginRoute = (destLat: number, destLng: number) => {
    if (!zoneOrigin) return;
    handleFitTwoPoints(zoneOrigin.latitude, zoneOrigin.longitude, destLat, destLng);
  };

  // Draw Web Mercator basemap canvas (real OSM/CARTO/Satellite tiles + OSM buildings + roads + landmarks + settlements)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const targetW = Math.max(1, Math.round(size.w * dpr));
    const targetH = Math.max(1, Math.round(size.h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isNight = mapStyle === "night";
    const isSat = mapStyle === "satellite";
    const isDarkSurface = isNight || isSat;
    const mapTheme = getMapSurfaceTheme(isDarkSurface);
    ctx.fillStyle = getOceanBackdropColor(mapStyle, isNight);
    ctx.fillRect(0, 0, size.w, size.h);

    const camWx = lngToWorldX(camera.lng, camera.zoom);
    const camWy = latToWorldY(camera.lat, camera.zoom);

    const toScreen = (lng: number, lat: number): [number, number] => [
      size.w / 2 + (lngToWorldX(lng, camera.zoom) - camWx),
      size.h / 2 + (latToWorldY(lat, camera.zoom) - camWy)
    ];

    const drawRing = (pts: [number, number][], fillStyle: string, strokeStyle: string) => {
      if (pts.length < 3) return;
      ctx.beginPath();
      pts.forEach(([lo, la], idx) => {
        const [sx, sy] = toScreen(lo, la);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };

    // Draw Marinduque vector base underneath tiles (instant offline & loading safety)
    const vectorLandFill = isSat ? "#193A32" : mapTheme.land;
    const vectorShoreStroke = isSat ? "#2D5B50" : mapTheme.shoreline;
    drawRing(MARINDUQUE_COASTLINE, vectorLandFill, vectorShoreStroke);
    drawRing(MANIWAYA_ISLAND, vectorLandFill, vectorShoreStroke);
    drawRing(TRES_REYES, vectorLandFill, vectorShoreStroke);

    const drawTileLayer = (
      layer: "street" | "satellite" | "satellite_labels" | "night" | "night_labels",
      maxLayerZoom: number
    ) => {
      const z = Math.max(9, Math.min(maxLayerZoom, Math.floor(camera.zoom)));
      const scale = Math.pow(2, camera.zoom - z);
      const tileScreenPx = 256 * scale;
      const camWxZ = lngToWorldX(camera.lng, z);
      const camWyZ = latToWorldY(camera.lat, z);
      const halfTilesX = size.w / (2 * tileScreenPx);
      const halfTilesY = size.h / (2 * tileScreenPx);
      const minTx = Math.floor(camWxZ / 256 - halfTilesX);
      const maxTx = Math.floor(camWxZ / 256 + halfTilesX);
      const minTy = Math.floor(camWyZ / 256 - halfTilesY);
      const maxTy = Math.floor(camWyZ / 256 + halfTilesY);
      const maxIndex = (1 << z) - 1;

      for (let tx = minTx; tx <= maxTx; tx++) {
        for (let ty = minTy; ty <= maxTy; ty++) {
          if (ty < 0 || ty > maxIndex || tx < 0 || tx > maxIndex) continue;
          const key = `${layer}:${z}:${tx}:${ty}`;
          let entry = tileCacheRef.current.get(key);
          if (!entry) {
            const img = new Image();
            img.decoding = "async";
            const newEntry: TileImgEntry = { img, loaded: false, failed: false, fallbackStep: 0 };
            entry = newEntry;
            tileCacheRef.current.set(key, newEntry);
            if (tileCacheRef.current.size > 120) {
              const firstKey = tileCacheRef.current.keys().next().value;
              if (firstKey) tileCacheRef.current.delete(firstKey);
            }
            img.onload = () => {
              newEntry.loaded = true;
              setTileTick((t) => (t + 1) % 10000);
            };
            img.onerror = () => {
              newEntry.fallbackStep += 1;
              const nextUrl = buildZoneTileUrl(layer, z, tx, ty, newEntry.fallbackStep);
              if (nextUrl) {
                img.src = nextUrl;
              } else {
                newEntry.failed = true;
              }
            };
            const firstUrl = buildZoneTileUrl(layer, z, tx, ty, 0);
            if (firstUrl) img.src = firstUrl;
            else newEntry.failed = true;
          }

          if (entry.loaded && !entry.failed && entry.img.complete && entry.img.naturalWidth > 0) {
            const sx = size.w / 2 + (tx * 256 - camWxZ) * scale;
            const sy = size.h / 2 + (ty * 256 - camWyZ) * scale;
            ctx.drawImage(entry.img, sx, sy, tileScreenPx + 0.6, tileScreenPx + 0.6);
          }
        }
      }
    };

    if (mapStyle !== "parchment") {
      if (isSat) {
        drawTileLayer("satellite", 18);
        drawTileLayer("satellite_labels", 18);
      } else if (isNight) {
        drawTileLayer("night", 16);
        drawTileLayer("night_labels", 16);
      } else {
        drawTileLayer("street", 17);
      }
    } else {
      ctx.save();
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        const [sx, sy] = toScreen(mLng, mLat);
        if (sx >= -40 && sx <= size.w + 40 && sy >= -20 && sy <= size.h + 20) {
          drawCartoHaloText(ctx, mName, sx, sy, mapTheme.muniTitle, "center");
        }
      }
      ctx.restore();
    }

    // Track occupied label boxes so canvas labels never collide with fare markers or each other
    const occupiedLabelBoxes: LabelRect[] = [];
    for (const marker of plottableMarkers) {
      const [mx, my] = toScreen(marker.longitude, marker.latitude);
      if (mx >= -40 && mx <= size.w + 40 && my >= -40 && my <= size.h + 40) {
        occupiedLabelBoxes.push({
          left: mx - 18,
          top: my - 18,
          right: mx + 18,
          bottom: my + 12
        });
      }
    }

    // Draw vector roads & street names only in Vector (parchment) mode so raster tiles aren't double-labeled
    if (mapStyle === "parchment" && showBuildingsLayer && zoneCellStreets.length > 0 && camera.zoom >= 12.5) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const majorHw = new Set(["trunk", "trunk_link", "primary", "primary_link"]);
      const secondaryHw = new Set(["secondary", "secondary_link", "tertiary", "tertiary_link"]);
      const minorHw = new Set(["service", "track", "path", "footway", "cycleway", "bridleway", "steps"]);
      const scale = camera.zoom >= 15.2 ? 1.2 : 0.9;

      for (const str of zoneCellStreets) {
        if (!str.coords || str.coords.length < 2) continue;
        const hw = (str.highway || "").toLowerCase();
        const isMinor = minorHw.has(hw);
        if (isMinor && camera.zoom < 13.8) continue;
        ctx.beginPath();
        str.coords.forEach(([la, lo], i) => {
          const [sx, sy] = toScreen(lo, la);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        if (majorHw.has(hw)) {
          ctx.setLineDash([]);
          ctx.strokeStyle = mapTheme.roadMajor;
          ctx.lineWidth = 2.6 * scale;
        } else if (secondaryHw.has(hw)) {
          ctx.setLineDash([]);
          ctx.strokeStyle = mapTheme.roadSecondary;
          ctx.lineWidth = 1.9 * scale;
        } else if (isMinor) {
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = mapTheme.roadMinor;
          ctx.lineWidth = 1.0 * scale;
        } else {
          ctx.setLineDash([]);
          ctx.strokeStyle = mapTheme.roadLocal;
          ctx.lineWidth = 1.4 * scale;
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (camera.zoom >= 14.0) {
        ctx.font = mapTheme.tier3Secondary.font;
        for (const str of zoneCellStreets) {
          const rawName = (str.name || "").trim();
          if (!rawName) continue;
          const [sx, sy] = toScreen(str.midLng, str.midLat);
          const lbl = rawName.slice(0, 22);
          const tw = ctx.measureText(lbl).width;
          if (
            !tryPlaceCanvasRect(
              occupiedLabelBoxes,
              { left: sx - tw / 2 - 4, top: sy - 14, right: sx + tw / 2 + 4, bottom: sy },
              size.w,
              size.h,
              8
            )
          ) {
            continue;
          }
          drawCartoHaloText(ctx, lbl, sx, sy - 4, mapTheme.tier3Secondary, "center");
        }
      }
      ctx.restore();
    }

    // Draw subtle 2D OSM Building Footprints only when zoomed in (>= 14.3)
    const nextBuildingHits: HitBuildingPoly[] = [];
    if (showBuildingsLayer && mergedBuildings.length > 0 && camera.zoom >= 14.3) {
      ctx.save();
      for (const b of mergedBuildings) {
        if (!b.polygon || b.polygon.length < 3) continue;
        const [cxB, cyB] = toScreen(b.centerLng, b.centerLat);
        if (cxB < -60 || cxB > size.w + 60 || cyB < -60 || cyB > size.h + 60) continue;

        const pts: [number, number][] = b.polygon.map(([bLa, bLo]) => toScreen(bLo, bLa));
        ctx.beginPath();
        pts.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();

        const isRes = b.category === "house";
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

        nextBuildingHits.push({ building: b, pts });

        if (!isRes && b.hasOfficialName && camera.zoom >= 15.6) {
          const lbl = b.name.slice(0, 20);
          ctx.font = mapTheme.tier2.font;
          const tw = ctx.measureText(lbl).width;
          if (
            tryPlaceCanvasRect(
              occupiedLabelBoxes,
              { left: cxB - tw / 2 - 4, top: cyB - 14, right: cxB + tw / 2 + 4, bottom: cyB },
              size.w,
              size.h,
              6
            )
          ) {
            drawCartoHaloText(ctx, lbl, cxB, cyB - 4, mapTheme.tier2, "center");
          }
        }
      }
      ctx.restore();
    }
    buildingHitsRef.current = nextBuildingHits;

    // Draw Barangay & Sitio Reference Labels (only in Vector mode or zoomed-in without colliding with markers)
    if (mergedSettlements.length > 0 && (mapStyle === "parchment" ? camera.zoom >= 12.2 : camera.zoom >= 13.8)) {
      ctx.save();
      for (const pass of ["primary", "secondary"] as const) {
        for (const st of mergedSettlements) {
          const isPrimary = st.kind === "barangay" || st.kind === "town";
          if (pass === "primary" && !isPrimary) continue;
          if (pass === "secondary" && (isPrimary || camera.zoom < 14.3)) continue;
          const [bx, by] = toScreen(st.lng, st.lat);
          const lbl =
            st.kind === "barangay" && !/^(?:brgy\.?|barangay)\s/i.test(st.name)
              ? `Brgy. ${st.name}`
              : st.kind === "sitio" && !/^sitio\s/i.test(st.name)
                ? `Sitio ${st.name}`
                : st.name;
          const stStyle = isPrimary ? mapTheme.tier3Primary : mapTheme.tier3Secondary;
          ctx.font = stStyle.font;
          const tw = ctx.measureText(lbl).width;
          if (
            !tryPlaceCanvasRect(
              occupiedLabelBoxes,
              { left: bx + 4, top: by - 14, right: bx + 8 + tw, bottom: by },
              size.w,
              size.h,
              10
            )
          ) {
            continue;
          }
          drawCartoHaloText(ctx, lbl, bx + 6, by - 4, stStyle, "left");
        }
      }
      ctx.restore();
    }

    // Draw Public Landmarks & Verified Places cleanly without colliding with fare pins
    const nextLandmarkHits: HitLandmark[] = [];
    if (showBuildingsLayer && mergedZonePlaces.length > 0 && camera.zoom >= 13.4) {
      ctx.save();
      for (const p of mergedZonePlaces) {
        const [px, py] = toScreen(p.lng, p.lat);
        if (px < 10 || px > size.w - 10 || py < 10 || py > size.h - 10) continue;
        const cat = getPlaceCategoryDef(p.category);
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = cat.color;
        ctx.globalAlpha = 0.88;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        nextLandmarkHits.push({
          id: p.id,
          name: p.name,
          subtitle: `${cat.titleEn}${p.address ? ` · ${p.address}` : ""}`,
          lat: p.lat,
          lng: p.lng,
          x: px,
          y: py,
          sourceLabel: `${p.source || "OpenStreetMap"} · ${p.name}`
        });

        if (camera.zoom >= 14.8) {
          const lbl = p.name.slice(0, 22);
          ctx.font = mapTheme.tier2.font;
          const tw = ctx.measureText(lbl).width;
          if (
            tryPlaceCanvasRect(
              occupiedLabelBoxes,
              { left: px + 6, top: py - 7, right: px + 10 + tw, bottom: py + 6 },
              size.w,
              size.h,
              8
            )
          ) {
            drawCartoHaloText(ctx, lbl, px + 8, py + 3, mapTheme.tier2, "left");
          }
        }
      }
      ctx.restore();
    }
    landmarkHitsRef.current = nextLandmarkHits;

    // Draw ambient OSM road corridor lines for origin-based zones (e.g., Special Zone I)
    if (corridorSegments.length > 0) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = isDarkSurface
        ? "rgba(94, 234, 212, 0.38)"
        : "rgba(15, 118, 110, 0.34)";
      ctx.lineWidth = 2.6;
      for (const seg of corridorSegments) {
        if (seg.length < 2) continue;
        ctx.beginPath();
        seg.forEach(([lat, lng], idx) => {
          const [sx, sy] = toScreen(lng, lat);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw highlighted route polyline from origin or directional start to selected destination
    if (activeRoutePath && activeRoutePath.length >= 2) {
      const routeColor = previewDraft
        ? "#d97706"
        : directionalRouteInfo?.isReturn
          ? "#0f766e"
          : "#b3122c";
      const screenPts = activeRoutePath.map(([lat, lng]) => toScreen(lng, lat));
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const tracePath = () => {
        ctx.beginPath();
        screenPts.forEach(([sx, sy], idx) => {
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
      };
      // Outer high-contrast halo casing
      tracePath();
      ctx.strokeStyle = isDarkSurface
        ? "rgba(15, 23, 42, 0.88)"
        : "rgba(255, 255, 255, 0.94)";
      ctx.lineWidth = 7.5;
      ctx.stroke();
      // Inner primary route stroke
      tracePath();
      ctx.strokeStyle = routeColor;
      ctx.lineWidth = 4.0;
      ctx.stroke();
      // Subtle directional dash glint for route legibility
      ctx.setLineDash([8, 12]);
      tracePath();
      ctx.strokeStyle = previewDraft
        ? "rgba(254, 243, 199, 0.78)"
        : directionalRouteInfo?.isReturn
          ? "rgba(204, 251, 241, 0.78)"
          : "rgba(255, 228, 230, 0.72)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);

      // Directional chevron arrowheads & ringed departure dot for bidirectional corridors
      if (directionalRouteInfo) {
        let totalLen = 0;
        for (let i = 1; i < screenPts.length; i++) {
          totalLen += Math.hypot(
            screenPts[i][0] - screenPts[i - 1][0],
            screenPts[i][1] - screenPts[i - 1][1]
          );
        }
        const spacing = 68;
        let nextArrowDist = Math.min(38, totalLen * 0.35);
        let walked = 0;
        for (let i = 1; i < screenPts.length && totalLen >= 42; i++) {
          const [x0, y0] = screenPts[i - 1];
          const [x1, y1] = screenPts[i];
          const segLen = Math.hypot(x1 - x0, y1 - y0);
          if (segLen < 0.5) continue;
          const angle = Math.atan2(y1 - y0, x1 - x0);
          while (walked + segLen >= nextArrowDist && nextArrowDist <= totalLen - 26) {
            const frac = (nextArrowDist - walked) / segLen;
            const ax = x0 + (x1 - x0) * frac;
            const ay = y0 + (y1 - y0) * frac;
            ctx.save();
            ctx.translate(ax, ay);
            ctx.rotate(angle);
            ctx.beginPath();
            ctx.moveTo(-5.5, -5.2);
            ctx.lineTo(4.2, 0);
            ctx.lineTo(-5.5, 5.2);
            ctx.strokeStyle = isDarkSurface
              ? "rgba(15, 23, 42, 0.92)"
              : "rgba(255, 255, 255, 0.96)";
            ctx.lineWidth = 4.6;
            ctx.stroke();
            ctx.strokeStyle = routeColor;
            ctx.lineWidth = 2.4;
            ctx.stroke();
            ctx.restore();
            nextArrowDist += spacing;
          }
          walked += segLen;
        }

        const [fromLat, fromLng] = directionalRouteInfo.fromCoord;
        const [fx, fy] = toScreen(fromLng, fromLat);
        ctx.beginPath();
        ctx.arc(fx, fy, 7.2, 0, Math.PI * 2);
        ctx.fillStyle = isDarkSurface ? "#0f172a" : "#ffffff";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = routeColor;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(fx, fy, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = routeColor;
        ctx.fill();
      }
      ctx.restore();
    }
  }, [
    camera,
    mapStyle,
    size,
    tileTick,
    showBuildingsLayer,
    mergedBuildings,
    zoneCellStreets,
    mergedSettlements,
    mergedZonePlaces,
    plottableMarkers,
    corridorSegments,
    activeRoutePath,
    directionalRouteInfo,
    previewDraft
  ]);

  // Project marker coordinates to screen space
  const projectPoint = useCallback(
    (lat: number, lng: number) => {
      const camWx = lngToWorldX(camera.lng, camera.zoom);
      const camWy = latToWorldY(camera.lat, camera.zoom);
      const x = size.w / 2 + (lngToWorldX(lng, camera.zoom) - camWx);
      const y = size.h / 2 + (latToWorldY(lat, camera.zoom) - camWy);
      return { x, y };
    },
    [camera, size]
  );

  const isDesktopMap = size.w >= 560;

  // Compute non-overlapping label placements so pins & fares stay legible at every zoom level
  const markerLayouts = useMemo(() => {
    const inputs = plottableMarkers
      .map((marker, idx) => {
        const { x, y } = projectPoint(marker.latitude, marker.longitude);
        if (x < -90 || x > size.w + 90 || y < -70 || y > size.h + 70) {
          return null;
        }
        const isGroupMatch = selectedRecordId === marker.record.id;
        const isMarkerSelected =
          !previewDraft &&
          isGroupMatch &&
          (!marker.sublocationId ||
            !selectedSublocationId ||
            selectedSublocationId === marker.sublocationId);
        const conciseLabel = zoneOrigin
          ? stripOriginPrefix(marker.label, zoneOrigin.name)
          : marker.label;
        return {
          id: marker.markerKey,
          x,
          y,
          destination: conciseLabel,
          fareText: formatMatrixPeso(marker.record.regularFare),
          discountedFareText: formatMatrixPeso(marker.record.discountedFare),
          stacked: isDesktopMap,
          isSelected: isMarkerSelected,
          priority: (marker.record.sortOrder ?? idx + 1) * 10 + (idx % 10)
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    return computeMarkerLabelLayouts(inputs, size.w, size.h, camera.zoom);
  }, [
    plottableMarkers,
    projectPoint,
    size.w,
    size.h,
    isDesktopMap,
    previewDraft,
    selectedRecordId,
    selectedSublocationId,
    camera.zoom,
    zoneOrigin
  ]);

  const cycleMapStyle = () => {
    const order: MapStyleId[] = ["osm", "satellite", "night", "parchment"];
    const idx = order.indexOf(mapStyle);
    setMapStyle(order[(idx + 1) % order.length]);
  };

  const styleLabel =
    mapStyle === "satellite"
      ? "Satellite"
      : mapStyle === "night"
        ? "Night"
        : mapStyle === "parchment"
          ? "Vector"
          : "Street Map";

  const activePopupData: {
    destination: string;
    regularFare: number;
    discountedFare: number;
    latitude: number | null;
    longitude: number | null;
    locationVerified: boolean;
    mapVisibility: boolean;
    coordinateSource?: string | null;
    sublocationName?: string | null;
    sublocations?: TricycleFareRecord["sublocations"];
    recordId?: string;
    isPreview?: boolean;
  } | null = previewDraft
    ? { ...previewDraft, isPreview: true }
    : selectedRecord
      ? {
          destination: selectedRecord.destination,
          regularFare: selectedRecord.regularFare,
          discountedFare: selectedRecord.discountedFare,
          latitude: activeSublocation ? activeSublocation.latitude : selectedRecord.latitude,
          longitude: activeSublocation ? activeSublocation.longitude : selectedRecord.longitude,
          locationVerified: selectedRecord.locationVerified,
          mapVisibility: selectedRecord.mapVisibility,
          coordinateSource: activeSublocation
            ? activeSublocation.coordinateSource || selectedRecord.coordinateSource
            : selectedRecord.coordinateSource,
          sublocationName: activeSublocation?.name || null,
          sublocations: selectedRecord.sublocations,
          recordId: selectedRecord.id,
          isPreview: false
        }
      : null;

  return (
    <div className="tfm-map-shell" data-testid="tfm_interactive_map">
      <div className="tfm-map-topbar">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="status-pill verified">{zoneName} MAP</span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {plottableMarkers.length} fare marker{plottableMarkers.length === 1 ? "" : "s"}
          </span>
          {effectiveAdminMode && pendingRecords.length > 0 ? (
            <button
              type="button"
              className={`tfm-map-pending-toggle${showPendingDrawer ? " is-active" : ""}`}
              data-testid="tfm_map_pending_toggle"
              onClick={() => setShowPendingDrawer((v) => !v)}
              title="View destinations without saved GPS coordinates in this zone"
            >
              ⏳ {pendingRecords.length} Pending Verification
            </button>
          ) : null}
        </div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="tfm-map-mini-btn"
            data-testid="tfm_map_buildings_toggle"
            onClick={() => setShowBuildingsLayer((v) => !v)}
            title="Toggle real OpenStreetMap buildings, streets & landmarks"
          >
            🏢 {showBuildingsLayer ? (loadingBuildings ? "Loading…" : `Buildings (${mergedBuildings.length})`) : "Buildings Off"}
          </button>
          <button
            type="button"
            className="tfm-map-mini-btn"
            onClick={cycleMapStyle}
            title="Switch basemap style"
          >
            🗺️ {styleLabel}
          </button>
          <button
            type="button"
            className="tfm-map-mini-btn"
            onClick={handleRecenter}
            data-testid="tfm_map_recenter_btn"
            title="Recenter map to zone destinations"
          >
            ⌖ Fit Zone
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="tfm-map-viewport"
        style={{
          ...(compactHeight ? { height: compactHeight } : {}),
          ...(onPickCoordinate ? { cursor: "crosshair" } : {})
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onWheel={handleWheel}
      >
        <canvas ref={canvasRef} className="tfm-map-canvas" />

        {/* Individual clickable markers with screen-space non-overlapping label placement */}
        <div className="tfm-map-markers-layer">
          {zoneOrigin
            ? (() => {
                const { x, y } = projectPoint(zoneOrigin.latitude, zoneOrigin.longitude);
                if (x < -110 || x > size.w + 110 || y < -60 || y > size.h + 60) {
                  return null;
                }
                return (
                  <button
                    key="tfm_zone_origin"
                    type="button"
                    data-tfm-interactive="true"
                    data-testid="tfm_map_origin_marker"
                    aria-label={`Origin: ${zoneOrigin.name} — All ${zoneName} fares start here`}
                    title={`ORIGIN: ${zoneOrigin.name} (${zoneOrigin.latitude.toFixed(5)}, ${zoneOrigin.longitude.toFixed(5)})`}
                    className={`tfm-map-origin-marker${showOriginPopup ? " is-selected" : ""}`}
                    style={{ left: `${x}px`, top: `${y}px` }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedLandmark(null);
                      setShowPendingDrawer(false);
                      onSelectRecord(null, null);
                      setShowOriginPopup((v) => !v);
                    }}
                  >
                    <span className="tfm-map-origin-pin" aria-hidden="true">
                      ★
                    </span>
                    <span className="tfm-map-origin-label">
                      ORIGIN · {zoneOrigin.name}
                    </span>
                  </button>
                );
              })()
            : null}

          {plottableMarkers.map((marker) => {
            const { record: rec } = marker;
            const { x, y } = projectPoint(marker.latitude, marker.longitude);
            if (x < -90 || x > size.w + 90 || y < -70 || y > size.h + 70) {
              return null;
            }
            const isSelected =
              !previewDraft &&
              selectedRecordId === rec.id &&
              (!marker.sublocationId ||
                !selectedSublocationId ||
                selectedSublocationId === marker.sublocationId);
            const layout = markerLayouts.get(marker.markerKey);
            const placement = layout?.placement || "top";
            const labelMode = isSelected ? "full" : layout?.mode || "full";
            const isCompact = labelMode === "dot";
            const isMini = labelMode === "mini";
            const baseLabel = zoneOrigin
              ? stripOriginPrefix(marker.label, zoneOrigin.name)
              : marker.label;
            const displayName =
              layout?.displayName || formatMapDestinationLabel(baseLabel, { full: isSelected });
            const regText = formatMatrixPeso(rec.regularFare);
            const discText = formatMatrixPeso(rec.discountedFare);
            const useStackedCard = isDesktopMap || isSelected;

            return (
              <button
                key={marker.markerKey}
                type="button"
                data-tfm-interactive="true"
                data-testid={`tfm_map_marker_${marker.markerKey}`}
                aria-label={`${marker.sublocationName ? `${marker.sublocationName} (${rec.destination})` : rec.destination} — Regular ${regText}, Discounted ${discText}`}
                aria-pressed={isSelected}
                title={`${marker.sublocationName ? `${marker.sublocationName} · ` : ""}${rec.destination} · REGULAR: ${regText} · DISCOUNTED: ${discText}`}
                className={`tfm-map-marker pos-${placement}${isSelected ? " is-selected" : ""}${isCompact ? " is-compact" : ""}${isMini ? " is-mini" : ""}${useStackedCard ? " is-stacked" : " is-mobile"}`}
                style={{ left: `${x}px`, top: `${y}px` }}
                onClick={(e) => {
                  e.stopPropagation();
                  setInspectedLandmark(null);
                  setShowOriginPopup(false);
                  onSelectRecord(rec.id, marker.sublocationId);
                }}
              >
                <span className="tfm-map-marker-pin" aria-hidden="true">
                  <span className="tfm-map-marker-dot" />
                </span>
                {isMini ? (
                  <span className="tfm-map-marker-mini-chip" aria-hidden="true">
                    {regText}
                  </span>
                ) : null}
                <span className="tfm-map-marker-label">
                  <span className="tfm-map-marker-name">{displayName}</span>
                  {useStackedCard ? (
                    <span className="tfm-map-marker-fares">
                      <span className="tfm-map-marker-fare-row reg">REGULAR: {regText}</span>
                      <span className="tfm-map-marker-fare-row disc">DISCOUNTED: {discText}</span>
                    </span>
                  ) : (
                    <span className="tfm-map-marker-fares-inline">
                      <span className="tfm-map-marker-fare">{regText}</span>
                      <span className="tfm-map-marker-sep" aria-hidden="true">·</span>
                      <span className="tfm-map-marker-fare-disc">SC/PWD {discText}</span>
                    </span>
                  )}
                </span>
              </button>
            );
          })}

          {previewDraft &&
          typeof previewDraft.latitude === "number" &&
          typeof previewDraft.longitude === "number"
            ? (() => {
                const { x, y } = projectPoint(previewDraft.latitude, previewDraft.longitude);
                if (x < -90 || x > size.w + 90 || y < -70 || y > size.h + 70) {
                  return null;
                }
                return (
                  <div
                    className="tfm-map-marker pos-top is-selected is-preview is-stacked"
                    data-testid="tfm_map_preview_marker"
                    style={{ left: `${x}px`, top: `${y}px` }}
                  >
                    <span className="tfm-map-marker-pin" aria-hidden="true">
                      <span className="tfm-map-marker-dot" />
                    </span>
                    <span className="tfm-map-marker-label">
                      <span className="tfm-map-marker-name">
                        Preview: {formatMapDestinationLabel(previewDraft.destination || "Destination", { full: true })}
                      </span>
                      <span className="tfm-map-marker-fares">
                        <span className="tfm-map-marker-fare-row reg">
                          REGULAR: {formatMatrixPeso(previewDraft.regularFare)}
                        </span>
                        <span className="tfm-map-marker-fare-row disc">
                          DISCOUNTED: {formatMatrixPeso(previewDraft.discountedFare)}
                        </span>
                      </span>
                    </span>
                  </div>
                );
              })()
            : null}
        </div>

        {/* Zoom controls */}
        <div className="tfm-map-zoom-controls" data-tfm-interactive="true">
          <button
            type="button"
            className="tfm-map-zoom-btn"
            aria-label="Zoom in"
            data-testid="tfm_map_zoom_in"
            disabled={camera.zoom >= MAP_CAMERA_LIMITS.maxZoom - 0.1}
            onClick={() => zoomBy(0.8)}
          >
            +
          </button>
          <button
            type="button"
            className="tfm-map-zoom-btn"
            aria-label="Zoom out"
            data-testid="tfm_map_zoom_out"
            disabled={camera.zoom <= MAP_CAMERA_LIMITS.minZoom + 0.1}
            onClick={() => zoomBy(-0.8)}
          >
            −
          </button>
        </div>

        {/* Admin-only unpositioned destinations drawer (never shown on public portal) */}
        {effectiveAdminMode && showPendingDrawer && pendingRecords.length > 0 ? (
          <div
            className="tfm-map-pending-drawer"
            role="region"
            aria-label={`Pending location verification destinations in ${zoneName}`}
            data-tfm-interactive="true"
            data-testid="tfm_map_pending_drawer"
          >
            <div className="tfm-map-pending-drawer-head">
              <div>
                <div className="tfm-map-popup-kicker" style={{ color: "#b45309" }}>
                  {zoneName} · {LOCATION_PENDING_LABEL}
                </div>
                <div className="title-sm" style={{ marginTop: 2 }}>
                  {pendingRecords.length} Destination{pendingRecords.length === 1 ? "" : "s"} Pending Verification
                </div>
              </div>
              <button
                type="button"
                className="tfm-map-popup-close"
                aria-label="Close pending verification list"
                data-testid="tfm_map_pending_close"
                onClick={() => setShowPendingDrawer(false)}
              >
                ✕
              </button>
            </div>
            <div className="body-sm" style={{ fontSize: "0.72rem" }}>
              No pin is placed on the map until coordinates are verified. Tap any destination below to view its official fare.
            </div>
            <div className="tfm-map-pending-drawer-list">
              {pendingRecords.map((rec) => {
                const isSelected = selectedRecordId === rec.id;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    data-testid={`tfm_map_pending_item_${rec.id}`}
                    className={`tfm-map-pending-row${isSelected ? " is-selected" : ""}`}
                    onClick={() => {
                      onSelectRecord(rec.id);
                      setShowPendingDrawer(false);
                    }}
                  >
                    <div className="row-between" style={{ gap: 8 }}>
                      <strong style={{ fontSize: "0.78rem", color: "var(--ink)" }}>
                        {rec.destination}
                      </strong>
                      <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--primary)" }}>
                        {formatMatrixPeso(rec.regularFare)}
                      </span>
                    </div>
                    <div className="row-between" style={{ gap: 8, fontSize: "0.68rem" }}>
                      <span style={{ color: "var(--leaf)", fontWeight: 700 }}>
                        SC/PWD/Student: {formatMatrixPeso(rec.discountedFare)}
                      </span>
                      <span style={{ color: "#b45309", fontWeight: 700 }}>
                        ⏳ {LOCATION_PENDING_LABEL}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 30, padding: "0 12px", fontSize: "0.72rem" }}
                onClick={() => setShowPendingDrawer(false)}
              >
                Close
              </button>
            </div>
          </div>
        ) : null}

        {/* Official Fare Information Popup */}
        {activePopupData && !showPendingDrawer ? (
          <div
            className="tfm-map-popup"
            role="dialog"
            aria-label={`Fare details for ${activePopupData.destination}`}
            data-tfm-interactive="true"
            data-testid="tfm_map_popup"
          >
            <div className="tfm-map-popup-head">
              <div>
                <div className="tfm-map-popup-kicker">
                  {activePopupData.isPreview
                    ? "ADMIN COORDINATE PREVIEW"
                    : activePopupData.sublocationName
                      ? `${zoneName} · ${activePopupData.sublocationName.toUpperCase()}`
                      : zoneOrigin
                        ? zoneName
                        : directionalRouteInfo
                          ? `${zoneName} · ${directionalRouteInfo.fromLabel} → ${directionalRouteInfo.toLabel}`
                          : `${zoneName} · DESTINATION`}
                </div>
                {zoneOrigin ? (
                  <div className="tfm-map-popup-origin" data-testid="tfm_popup_origin">
                    ORIGIN: {zoneOrigin.name.toUpperCase()}
                  </div>
                ) : directionalRouteInfo ? (
                  <div
                    className="tfm-map-popup-origin"
                    data-testid="tfm_popup_direction"
                    style={{
                      color: directionalRouteInfo.isReturn ? "#0f766e" : "#b3122c"
                    }}
                  >
                    ⇄ DIRECTION: {directionalRouteInfo.directionTag}
                  </div>
                ) : null}
                <div className="tfm-map-popup-title" data-testid="tfm_popup_destination">
                  DESTINATION:{" "}
                  {zoneOrigin
                    ? stripOriginPrefix(activePopupData.destination, zoneOrigin.name).toUpperCase()
                    : activePopupData.destination}
                </div>
                {zoneOrigin &&
                stripOriginPrefix(activePopupData.destination, zoneOrigin.name) !==
                  activePopupData.destination ? (
                  <div className="tfm-map-popup-route-sub">
                    {activePopupData.destination}
                  </div>
                ) : null}
              </div>
              {!activePopupData.isPreview ? (
                <button
                  type="button"
                  className="tfm-map-popup-close"
                  aria-label="Close fare popup"
                  data-testid="tfm_popup_close_btn"
                  onClick={() => onSelectRecord(null, null)}
                >
                  ✕
                </button>
              ) : null}
            </div>

            {activePopupData.sublocations &&
            activePopupData.sublocations.length > 0 &&
            activePopupData.recordId ? (
              <div className="chip-scroll" style={{ marginTop: 4 }} data-testid="tfm_popup_sublocations">
                {activePopupData.sublocations.map((sub) => {
                  const isSubActive = selectedSublocationId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      className={`filter-chip${isSubActive ? " active" : ""}`}
                      style={{ minHeight: 24, padding: "2px 8px", fontSize: "0.7rem" }}
                      data-testid={`tfm_popup_subloc_${sub.id}`}
                      onClick={() => onSelectRecord(activePopupData.recordId!, sub.id)}
                    >
                      📍 {sub.name}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="tfm-map-popup-fares">
              <div className="tfm-map-fare-box">
                <span className="tfm-map-fare-lbl">REGULAR FARE:</span>
                <strong className="tfm-map-fare-val reg" data-testid="tfm_popup_regular_fare">
                  {formatMatrixPeso(activePopupData.regularFare)}
                </strong>
              </div>
              <div className="tfm-map-fare-box">
                <span className="tfm-map-fare-lbl">SENIOR CITIZEN/PWD STUDENT FARE:</span>
                <strong className="tfm-map-fare-val disc" data-testid="tfm_popup_discounted_fare">
                  {formatMatrixPeso(activePopupData.discountedFare)}
                </strong>
              </div>
            </div>

            <div className="tfm-map-popup-foot">
              <span className="tfm-map-noid-badge">NO I.D NO DISCOUNT</span>
              <span
                className={`tfm-map-coord-status ${
                  activePopupData.locationVerified && hasRecordCoordinates(activePopupData)
                    ? "is-verified"
                    : effectiveAdminMode
                      ? "is-pending"
                      : "is-verified"
                }`}
                data-testid="tfm_popup_coord_status"
              >
                {activePopupData.locationVerified && hasRecordCoordinates(activePopupData)
                  ? `📍 ${formatPublicRecordCoordLabel(activePopupData)}`
                  : effectiveAdminMode
                    ? `⏳ ${formatRecordCoordLabel(activePopupData)}`
                    : "✓ Official MTRB Fare"}
              </span>
            </div>

            <div className="tfm-map-popup-capacity" data-testid="tfm_popup_capacity">
              <span aria-hidden="true">👥</span>
              <span>{zoneCapacityNotice || OFFICIAL_MAX_CAPACITY_LABEL}</span>
            </div>

            {zoneOrigin &&
            typeof activePopupData.latitude === "number" &&
            typeof activePopupData.longitude === "number" ? (
              <button
                type="button"
                className="tfm-map-mini-btn"
                data-testid="tfm_popup_fit_route_btn"
                style={{ alignSelf: "flex-start" }}
                onClick={() =>
                  handleFitOriginRoute(
                    activePopupData.latitude as number,
                    activePopupData.longitude as number
                  )
                }
              >
                ↔ Show Full Route from {zoneOrigin.name}
              </button>
            ) : directionalRouteInfo ? (
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="tfm-map-mini-btn"
                  data-testid="tfm_popup_fit_route_btn"
                  onClick={() =>
                    handleFitTwoPoints(
                      directionalRouteInfo.fromCoord[0],
                      directionalRouteInfo.fromCoord[1],
                      directionalRouteInfo.toCoord[0],
                      directionalRouteInfo.toCoord[1]
                    )
                  }
                >
                  ↔ Show Full Route ({directionalRouteInfo.fromLabel} → {directionalRouteInfo.toLabel})
                </button>
                {!activePopupData.isPreview && directionalRouteInfo.reverseRecord ? (
                  <button
                    type="button"
                    className="tfm-map-mini-btn"
                    data-testid="tfm_popup_switch_direction_btn"
                    onClick={() => onSelectRecord(directionalRouteInfo.reverseRecord!.id, null)}
                  >
                    ⇄ Switch to {directionalRouteInfo.reverseRecord.destination} (
                    {formatMatrixPeso(directionalRouteInfo.reverseRecord.regularFare)})
                  </button>
                ) : null}
              </div>
            ) : null}

            {activePopupData.locationVerified && activePopupData.coordinateSource ? (
              <div className="tfm-map-popup-source">{activePopupData.coordinateSource}</div>
            ) : !activePopupData.locationVerified ? (
              <div className="tfm-map-popup-source">
                {effectiveAdminMode
                  ? "Exact GPS coordinates are not yet positioned; use the admin map picker to save a confirmed location."
                  : "Official MTRB fare rate applies immediately. Destination is listed in the official zone fare matrix."}
              </div>
            ) : null}
          </div>
        ) : showOriginPopup && zoneOrigin && !showPendingDrawer ? (
          <div
            className="tfm-map-popup"
            role="dialog"
            aria-label={`Origin point ${zoneOrigin.name}`}
            data-tfm-interactive="true"
            data-testid="tfm_origin_popup"
          >
            <div className="tfm-map-popup-head">
              <div>
                <div className="tfm-map-popup-kicker">{zoneName} · OFFICIAL ORIGIN POINT</div>
                <div className="tfm-map-popup-title">ORIGIN: {zoneOrigin.name.toUpperCase()}</div>
              </div>
              <button
                type="button"
                className="tfm-map-popup-close"
                aria-label="Close origin popup"
                onClick={() => setShowOriginPopup(false)}
              >
                ✕
              </button>
            </div>
            <div className="body-sm" style={{ fontSize: "0.75rem" }}>
              Every official destination fare in <strong>{zoneName}</strong> is measured from{" "}
              <strong>{zoneOrigin.name}</strong>. Select any destination marker to view its fare and route.
            </div>
            <div className="tfm-map-popup-foot">
              <span className="status-pill verified">★ ORIGIN JUNCTION</span>
              <span className="tfm-map-coord-status is-verified">
                📍 {zoneOrigin.latitude.toFixed(6)}, {zoneOrigin.longitude.toFixed(6)}
              </span>
            </div>
            {zoneOrigin.coordinateSource ? (
              <div className="tfm-map-popup-source">{zoneOrigin.coordinateSource}</div>
            ) : null}
          </div>
        ) : !showPendingDrawer ? (
          <div className="tfm-map-hint" data-testid="tfm_map_idle_hint">
            {inspectedLandmark
              ? `${inspectedLandmark.name} (${inspectedLandmark.lat.toFixed(5)}, ${inspectedLandmark.lng.toFixed(5)}) — ${inspectedLandmark.subtitle}`
              : onPickCoordinate
                ? "Tap any landmark, building, or spot on the map to set GPS coordinates."
                : zoneOrigin
                  ? `Origin: ${zoneOrigin.name}. Tap any destination marker to view its official fare and route.`
                  : corridorSegments.length > 0
                    ? "Tap BAYAN - MANSIWAT (₱33.00) or MANSIWAT - BAYAN (₱23.00) to view the directional route & official fare."
                    : "Tap any marker to view official fares, or zoom in to reveal all stop labels."}
          </div>
        ) : null}
      </div>

      <div className="tfm-map-caption">
        <span>Drag to pan · Scroll or +/− to zoom · {plottableMarkers.length} zone stops</span>
        <span>
          {mapStyle === "parchment"
            ? "MoryonGo Vector"
            : mapStyle === "night"
              ? "© Esri Dark Gray · OSM"
              : mapStyle === "satellite"
                ? "© Esri · OSM"
                : "© Esri · OpenStreetMap"}
        </span>
      </div>
    </div>
  );
};
