import React, { useCallback, useEffect, useRef } from "react";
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
  latToWorldY,
  lngToWorldX,
  pointInScreenPoly,
  sanitizeBuildingPrivacy,
  worldXToLng,
  worldYToLat
} from "../../utils/geoMath";
import type { PlaceCluster, StopCluster } from "../../utils/geoMath";

interface CachedTileImg extends HTMLImageElement {
  _fallbackStep: number;
  _failed: boolean;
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

export const MarinduqueMapCanvas: React.FC = () => {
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
    selectedBuilding,
    setSelectedBuilding,
    savedPlaces,
    liveMeter,
    liveMonitorSessions,
    replayedTripId,
    recordedGpsTrips,
    trackingHistory,
    userLocation,
    userLiveTelemetry,
    is3DMode,
    isMapFullscreen,
    setFollowUserLocation,
    setActiveModal,
    setTileHealth,
    tileCacheClearTick,
    showToast
  } = useMoryon();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileCacheRef = useRef<Map<string, CachedTileImg>>(new Map());
  const lastHealthSigRef = useRef<string>("");
  const smoothUserRef = useRef<{ lat: number | null; lng: number | null; rafId: number | null }>({
    lat: null,
    lng: null,
    rafId: null
  });

  // Render camera decoupled from React state during gestures/animations so zoom runs at 60fps without stutter
  const camRef = useRef(camera);
  const lastPropCamRef = useRef(camera);
  const lastCommittedCamRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const drawRafRef = useRef<number | null>(null);

  const animRef = useRef<{
    active: boolean;
    targetZoom: number;
    anchorX: number | null;
    anchorY: number | null;
    speed: number;
    rafId: number | null;
    lastTs: number;
    lastSyncTs: number;
  }>({
    active: false,
    targetZoom: camera.zoom,
    anchorX: null,
    anchorY: null,
    speed: 0.22,
    rafId: null,
    lastTs: 0,
    lastSyncTs: 0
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
    durationMs: 360,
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

  // Touch multi-finger & Mouse drag refs (kept separate so touch capture quirks never break 2-finger pinch)
  const touchRef = useRef<{
    panning: boolean;
    pinching: boolean;
    wasMultiTouch: boolean;
    moved: number;
    lastX: number;
    lastY: number;
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  }>({
    panning: false,
    pinching: false,
    wasMultiTouch: false,
    moved: 0,
    lastX: 0,
    lastY: 0,
    startDist: 100,
    startZoom: camera.zoom,
    lastMidX: 0,
    lastMidY: 0
  });

  const mouseDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    moved: number;
    lastX: number;
    lastY: number;
  }>({
    active: false,
    pointerId: null,
    moved: 0,
    lastX: 0,
    lastY: 0
  });

  useEffect(() => {
    if (tileCacheClearTick > 0) {
      tileCacheRef.current.clear();
    }
  }, [tileCacheClearTick]);

  // Sync external camera updates (e.g. search, quick pill, Locate GPS) when they didn't originate from our throttled commit
  useEffect(() => {
    const prevProp = lastPropCamRef.current;
    const changed =
      prevProp.lat !== camera.lat || prevProp.lng !== camera.lng || prevProp.zoom !== camera.zoom;
    lastPropCamRef.current = camera;
    if (!changed) return;

    const committed = lastCommittedCamRef.current;
    if (
      committed &&
      Math.abs(committed.lat - camera.lat) < 1e-9 &&
      Math.abs(committed.lng - camera.lng) < 1e-9 &&
      Math.abs(committed.zoom - camera.zoom) < 1e-9
    ) {
      return;
    }

    const fly = flyRef.current;
    if (
      fly.active &&
      Math.abs(fly.targetLat - camera.lat) < 1e-6 &&
      Math.abs(fly.targetLng - camera.lng) < 1e-6 &&
      Math.abs(fly.targetZoom - camera.zoom) < 1e-3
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
    animRef.current.targetZoom = camera.zoom;
    camRef.current = { ...camera };
  }, [camera]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const parentRect = parent ? parent.getBoundingClientRect() : null;
    const canvasRect = canvas.getBoundingClientRect();
    const vpW = (window.visualViewport && window.visualViewport.width) || window.innerWidth || 360;
    const vpH = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 640;
    const fallbackH = Math.max(240, vpH - (isMapFullscreen ? 0 : 72));
    const w = Math.max(
      1,
      Math.round(parentRect && parentRect.width > 10 ? parentRect.width : canvasRect.width > 10 ? canvasRect.width : vpW)
    );
    const h = Math.max(
      1,
      Math.round(
        parentRect && parentRect.height > 10 ? parentRect.height : canvasRect.height > 10 ? canvasRect.height : fallbackH
      )
    );
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { lat, lng, zoom } = camRef.current;
    const style = prefs.mapStyle || "osm";
    const isNight = style === "night";
    const isIsland = style === "parchment";
    const isDarkSurface = style === "night" || style === "satellite";

    const cx = lngToWorldX(lng, zoom);
    const cy = latToWorldY(lat, zoom);
    const toScreen = (lo: number, la: number): [number, number] => [
      w / 2 + (lngToWorldX(lo, zoom) - cx),
      h / 2 + (latToWorldY(la, zoom) - cy)
    ];

    // Backdrop ocean
    ctx.fillStyle =
      style === "satellite"
        ? "#0B2336"
        : style === "osm"
          ? "#AAD3DF"
          : style === "night"
            ? "#0C1520"
            : "#C9E0DC";
    ctx.fillRect(0, 0, w, h);

    const drawIslandVectorBase = (darkMode: boolean) => {
      const drawPoly = (pts: [number, number][], fill: string, stroke: string, lw = 2.2) => {
        ctx.beginPath();
        pts.forEach(([lo, la], i) => {
          const [x, y] = toScreen(lo, la);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      const landFill = darkMode ? "#17202A" : "#EFE6D1";
      const landStroke = darkMode ? "#2E4052" : "#B8A27A";
      drawPoly(MARINDUQUE_COASTLINE, landFill, landStroke, darkMode ? 1.8 : 2.6);
      drawPoly(MANIWAYA_ISLAND, landFill, landStroke, 1.8);
      TRES_REYES.forEach(([lo, la]) => {
        const [x, y] = toScreen(lo, la);
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = landFill;
        ctx.fill();
        ctx.strokeStyle = landStroke;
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
      const sig = `${style}:${status}:${loaded}:${failed}:${pending}`;
      if (sig !== lastHealthSigRef.current) {
        lastHealthSigRef.current = sig;
        setTileHealth({ status, loaded, failed, pending, style });
      }
    };

    if (style === "osm" || style === "satellite" || style === "night") {
      const maxTz = style === "satellite" ? 18 : 17;
      const tz = Math.max(9, Math.min(maxTz, Math.round(zoom)));
      const scale = Math.pow(2, zoom - tz);
      const tileSize = 256 * scale;
      const n = Math.pow(2, tz);
      const centerTileX = lngToWorldX(lng, tz) / 256;
      const centerTileY = latToWorldY(lat, tz) / 256;
      const startX = Math.floor(centerTileX - w / (2 * tileSize) - 1);
      const endX = Math.ceil(centerTileX + w / (2 * tileSize) + 1);
      const startY = Math.floor(centerTileY - h / (2 * tileSize) - 1);
      const endY = Math.ceil(centerTileY + h / (2 * tileSize) + 1);

      let loadedCount = 0;
      let failedCount = 0;
      let pendingCount = 0;

      const scheduleTileRedraw = () => {
        if (!drawRafRef.current) {
          drawRafRef.current = requestAnimationFrame(() => {
            drawRafRef.current = null;
            drawCanvas();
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
          const pCached = tileCacheRef.current.get(pKey);
          if (pCached && pCached.complete && pCached.naturalWidth > 0 && !pCached._failed) {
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
              tileSize + 0.6,
              tileSize + 0.6
            );
            return true;
          }
        }
        return false;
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
            const sx = w / 2 + (tx - centerTileX) * tileSize;
            const sy = h / 2 + (ty - centerTileY) * tileSize;
            const cached = tileCacheRef.current.get(key);
            if (cached && cached._failed) {
              drawParentTileFallback(layerPrefix, sx, sy, tx, ty);
              if (trackHealth) failedCount += 1;
              continue;
            }
            if (cached && cached.complete && cached.naturalWidth > 0) {
              ctx.drawImage(cached, sx, sy, tileSize + 0.6, tileSize + 0.6);
              if (trackHealth) loadedCount += 1;
            } else {
              drawParentTileFallback(layerPrefix, sx, sy, tx, ty);
              if (!cached) {
                if (trackHealth) pendingCount += 1;
                const img = new Image() as CachedTileImg;
                img._fallbackStep = 0;
                img._failed = false;
                img.onload = scheduleTileRedraw;
                img.onerror = () => {
                  img._fallbackStep += 1;
                  const nextUrl = urlBuilder(tz, tx, ty, img._fallbackStep);
                  if (nextUrl) {
                    img.src = nextUrl;
                  } else {
                    img._failed = true;
                    scheduleTileRedraw();
                  }
                };
                const initialUrl = urlBuilder(tz, tx, ty, 0);
                if (initialUrl) img.src = initialUrl;
                else img._failed = true;
                tileCacheRef.current.set(key, img);
              } else {
                if (trackHealth) pendingCount += 1;
              }
            }
          }
        }
      };

      drawTileLayer(
        style,
        (z, x, y, step) => {
          if (style === "satellite") {
            if (step === 0)
              return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
            if (step === 1)
              return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
            return null;
          }
          if (style === "night") {
            if (step === 0) return `https://a.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
            if (step === 1) return `https://b.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
            if (step === 2)
              return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
            return null;
          }
          if (step === 0)
            return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
          if (step === 1)
            return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
          if (step === 2)
            return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
          return null;
        },
        true
      );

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

      const nextStatus =
        failedCount >= 2 && loadedCount === 0
          ? "error"
          : pendingCount > 0 && loadedCount === 0
            ? "loading"
            : "ready";
      reportTileHealth(nextStatus, loadedCount, failedCount, pendingCount);
    } else {
      reportTileHealth("ready", 0, 0, 0);
      ctx.save();
      ctx.font = "700 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
      ctx.textAlign = "center";
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        const [mx, my] = toScreen(mLng, mLat);
        ctx.strokeStyle = "rgba(246,239,225,0.92)";
        ctx.lineWidth = 3;
        ctx.strokeText(mName.toUpperCase(), mx, my - 10);
        ctx.fillStyle = "#5F4A32";
        ctx.fillText(mName.toUpperCase(), mx, my - 10);
      }
      ctx.restore();
    }

    const layers = mapLayers || defaultMapLayersState();
    const showRoutesLayer = !!layers.jeepney_routes;
    const showStopsLayer = !!layers.all_stops;
    const showMuniBoundaries = !!layers.municipality_boundaries;
    const showBrgyInfo = !!layers.barangay_info;
    const showPortsTerminals = !!layers.ports_terminals;
    const showActiveJourney = !!layers.active_journey;
    const showSavedPlaces = !!layers.saved_places;
    const showLiveShared = !!layers.live_shared_locations;
    const showParksNatural = !!layers.parks_natural;
    const showCoastBeaches = !!layers.coastlines_beaches;
    const showRivers = !!layers.rivers_waterways;
    const showBrgyBoundaries = !!layers.barangay_boundaries;
    const showRoadsLayer = !!layers.roads_streets;
    const showResBuildings = !!layers.residential_buildings;
    const showComBuildings = !!layers.commercial_buildings;

    const drawEnvFeatureList = (
      list: typeof envFeatures[string] | undefined,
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
      for (const f of list) {
        if (!f.coords || !f.coords.length) continue;
        if (f.isPoint) {
          const [px, py] = toScreen(f.coords[0][0], f.coords[0][1]);
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          f.coords.forEach(([lo, la], i) => {
            const [x, y] = toScreen(lo, la);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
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
      drawEnvFeatureList(envFeatures.parks_natural, "rgba(22,163,74,0.85)", "rgba(34,197,94,0.22)", 1.6);
    }
    if (showCoastBeaches) {
      ctx.save();
      ctx.strokeStyle = "#0284C7";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      MARINDUQUE_COASTLINE.forEach(([lo, la], i) => {
        const [x, y] = toScreen(lo, la);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
      drawEnvFeatureList(envFeatures.coastlines_beaches, "rgba(217,119,6,0.9)", "rgba(251,191,36,0.32)", 2.2);
    }
    if (showRivers) {
      drawEnvFeatureList(envFeatures.rivers_waterways, "rgba(14,165,233,0.85)", "rgba(14,165,233,0.18)", 2.0);
    }

    // Municipality Boundaries (zOrder 10)
    const muniHits: HitMuni[] = [];
    if (showMuniBoundaries) {
      const palette = ["#B3122C", "#1E6B52", "#2563EB", "#B45309", "#7C3AED", "#0F766E"];
      municipalityBoundaries.forEach((mb, idx) => {
        const col = palette[idx % palette.length];
        ctx.save();
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        for (const ring of mb.rings || []) {
          if (ring.length < 3) continue;
          ctx.beginPath();
          ring.forEach(([lo, la], i) => {
            const [x, y] = toScreen(lo, la);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.globalAlpha = 0.09;
          ctx.fill();
          ctx.globalAlpha = 0.85;
          ctx.stroke();
        }
        ctx.restore();
      });

      MUNI_CENTERS.forEach(([mName, mLat, mLng], idx) => {
        const [mx, my] = toScreen(mLng, mLat);
        if (mx < -40 || mx > w + 40 || my < -40 || my > h + 40) return;
        const col = palette[idx % palette.length];
        const mRec = municipalities.find((m) => m.name === mName);
        const brgyCount = mRec?.barangays?.length || 0;
        const badgeTxt = brgyCount ? `${mName} (${brgyCount})` : mName;
        ctx.save();
        ctx.font = "700 10.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
        const tw = ctx.measureText(badgeTxt).width + 14;
        ctx.fillStyle = isDarkSurface ? "rgba(15,23,34,0.88)" : "rgba(255,250,240,0.92)";
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(mx - tw / 2, my - 22, tw, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDarkSurface ? "#F4EDE0" : col;
        ctx.textAlign = "center";
        ctx.fillText(badgeTxt, mx, my - 8);
        ctx.restore();
        muniHits.push({ name: mName, lat: mLat, lng: mLng, x: mx, y: my - 12 });
      });
    }

    // Barangay Boundaries, Roads, 2D Footprints
    if (showBrgyBoundaries) {
      drawEnvFeatureList(envFeatures.barangay_boundaries, "rgba(124,58,237,0.72)", "rgba(124,58,237,0.06)", 1.5, [4, 4]);
    }
    if (showRoadsLayer) {
      drawEnvFeatureList(
        envFeatures.roads_streets,
        isDarkSurface ? "rgba(248,250,252,0.52)" : "rgba(71,85,105,0.58)",
        "transparent",
        1.8
      );
    }
    if ((showResBuildings || showComBuildings) && !is3DMode && zoom >= 14.5) {
      const bAll = buildings.map(sanitizeBuildingPrivacy);
      ctx.save();
      for (const b of bAll) {
        const isRes = b.category === "house";
        if (isRes && !showResBuildings) continue;
        if (!isRes && !showComBuildings) continue;
        if (!b.polygon || b.polygon.length < 3) continue;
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
          ? "rgba(186,132,84,0.34)"
          : b.category === "civic"
            ? "rgba(47,111,78,0.40)"
            : "rgba(200,74,66,0.40)";
        ctx.strokeStyle = isRes
          ? "rgba(120,82,48,0.65)"
          : b.category === "civic"
            ? "#1E563B"
            : "#9E2A2B";
        ctx.lineWidth = 1.2;
        ctx.fill();
        ctx.stroke();
        // Privacy guard: never label private residential houses
        if (!isRes && b.hasOfficialName && zoom >= 16.0) {
          ctx.font = "600 9.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
          ctx.fillText(b.name.slice(0, 18), cxB, cyB);
          ctx.textAlign = "left";
        }
      }
      ctx.restore();
    }

    // Jeepney / Ferry Routes (zOrder 20)
    const activeIds =
      showActiveJourney && activePlan
        ? new Set(activePlan.legs.filter((l) => l.routeId).map((l) => l.routeId as string))
        : null;
    const routeHits: HitRoute[] = [];
    for (const r of mergedRoutes) {
      const isFocusedActive = activeIds ? activeIds.has(r.id) : false;
      if (!showRoutesLayer && r.id !== highlightedRouteId && !isFocusedActive) continue;
      if (!r.coords || r.coords.length < 2) continue;
      const focused = (highlightedRouteId && highlightedRouteId === r.id) || isFocusedActive;
      const dimmed =
        (highlightedRouteId && highlightedRouteId !== r.id) || (activeIds && !activeIds.has(r.id));
      const pts = r.coords.map(([lo, la]) => toScreen(lo, la));

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.85)" : "rgba(255,255,255,0.88)";
      ctx.globalAlpha = dimmed ? 0.16 : focused ? 0.96 : 0.72;
      ctx.lineWidth = focused ? 8.2 : 5.2;
      ctx.stroke();

      ctx.strokeStyle = r.color || "#B3122C";
      ctx.globalAlpha = dimmed ? 0.22 : focused ? 1.0 : 0.9;
      ctx.lineWidth = focused ? 4.8 : 2.8;
      ctx.stroke();

      if (!dimmed && (focused || zoom >= 10.9)) {
        const mid = pts[Math.floor(pts.length / 2)];
        if (mid && mid[0] > 16 && mid[0] < w - 16 && mid[1] > 16 && mid[1] < h - 16) {
          const code = r.code || r.id;
          ctx.globalAlpha = 1;
          ctx.font = "800 9.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
          const pw = ctx.measureText(code).width + 10;
          ctx.fillStyle = r.color || "#B3122C";
          ctx.beginPath();
          ctx.roundRect(mid[0] - pw / 2, mid[1] - 9, pw, 17, 6);
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.fillText(code, mid[0], mid[1] + 3);
        }
      }
      ctx.restore();
      routeHits.push({ route: r, pts });
    }
    ctx.globalAlpha = 1;

    // Barangay Labels (zOrder 30) — uses all 218 verified PSGC settlements with collision avoidance
    if (showBrgyInfo) {
      ctx.save();
      const placed: [number, number][] = [];
      ctx.textAlign = "left";
      if (settlements.length > 0 && zoom >= 11.4) {
        const minDist = zoom >= 15.0 ? 44 : zoom >= 13.4 ? 54 : 68;
        for (const st of settlements) {
          const isBrgy = st.kind === "barangay";
          if (!isBrgy && zoom < 14.4) continue;
          const [bx, by] = toScreen(st.lng, st.lat);
          if (bx < 10 || bx > w - 10 || by < 10 || by > h - 10) continue;
          if (placed.some(([px, py]) => Math.hypot(px - bx, py - by) < minDist)) continue;
          placed.push([bx, by]);
          const lbl =
            isBrgy && !/^(?:brgy\.?|barangay)\s/i.test(st.name) ? `Brgy. ${st.name}` : st.name;
          ctx.font = isBrgy
            ? "600 10px 'Plus Jakarta Sans', -apple-system, sans-serif"
            : "500 9.2px 'Plus Jakarta Sans', -apple-system, sans-serif";
          ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
          ctx.lineWidth = 3;
          ctx.strokeText(lbl, bx + 6, by - 5);
          ctx.fillStyle = isDarkSurface
            ? isBrgy
              ? "#BFE3D2"
              : "#D7DFEA"
            : isBrgy
              ? "#1F573D"
              : "#4B5563";
          ctx.fillText(lbl, bx + 6, by - 5);
        }
      } else {
        ctx.font = "600 10px 'Plus Jakarta Sans', -apple-system, sans-serif";
        for (const s of stops) {
          if (!s.barangay) continue;
          const [bx, by] = toScreen(s.lng, s.lat);
          if (bx < 10 || bx > w - 10 || by < 10 || by > h - 10) continue;
          if (placed.some(([px, py]) => Math.hypot(px - bx, py - by) < 62)) continue;
          placed.push([bx, by]);
          const lbl = `Brgy. ${s.barangay}`;
          ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
          ctx.lineWidth = 3;
          ctx.strokeText(lbl, bx + 9, by - 7);
          ctx.fillStyle = isDarkSurface ? "#BFE3D2" : "#1F573D";
          ctx.fillText(lbl, bx + 9, by - 7);
        }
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

      for (const b of filteredBuildings) {
        if (!b.polygon || b.polygon.length < 3) continue;
        const [cxB, cyB] = toScreen(b.centerLng, b.centerLat);
        if (cxB < -120 || cxB > w + 120 || cyB < -120 || cyB > h + 120) continue;
        const basePts = b.polygon.map(([bLa, bLo]) => toScreen(bLo, bLa));
        const extrudePx = Math.max(6, Math.min(92, b.heightMeters * pxPerMeter * 0.62));
        projected.push({ b, basePts, cxB, cyB, extrudePx });
      }
      projected.sort((a, b2) => a.cyB - b2.cyB);

      for (const item of projected) {
        const { b, basePts, cxB, cyB, extrudePx } = item;
        const isSel = selectedBuilding && selectedBuilding.id === b.id;
        const roofPts: [number, number][] = basePts.map(([x, y]) => [x, y - extrudePx]);

        const roofColor = isSel
          ? "#D6223C"
          : isNight
            ? b.category === "business"
              ? "#9C3A38"
              : b.category === "civic"
                ? "#2B6B4D"
                : b.category === "house"
                  ? "#6B533E"
                  : "#56483C"
            : b.category === "business"
              ? "#C84A42"
              : b.category === "civic"
                ? "#2F6F4E"
                : b.category === "house"
                  ? "#BA8454"
                  : "#9A8066";
        const wallLight = isNight ? "#3E352D" : "#F3E9D8";
        const wallDark = isNight ? "#27201B" : "#D2C0A4";

        const sh = Math.max(3, Math.min(20, extrudePx * 0.36));
        ctx.beginPath();
        basePts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x + sh, y + sh * 0.55);
          else ctx.lineTo(x + sh, y + sh * 0.55);
        });
        ctx.closePath();
        ctx.fillStyle = isNight ? "rgba(0,0,0,0.36)" : "rgba(0,0,0,0.18)";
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
          ctx.strokeStyle = isNight ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.16)";
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        ctx.beginPath();
        roofPts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = roofColor;
        ctx.fill();
        ctx.strokeStyle = isSel ? "#FFFFFF" : "rgba(0,0,0,0.28)";
        ctx.lineWidth = isSel ? 2.4 : 1.0;
        ctx.stroke();

        if (b.roofStyle === "gabled" && roofPts.length >= 3) {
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

        if ((b.hasOfficialName && zoom >= 16.2) || isSel) {
          const lbl = b.name.slice(0, 22);
          ctx.font = "700 10.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.strokeStyle = isDarkSurface ? "rgba(18,13,10,0.88)" : "rgba(255,252,244,0.92)";
          ctx.lineWidth = 3;
          ctx.strokeText(lbl, cxB, cyB - extrudePx - 6);
          ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
          ctx.fillText(lbl, cxB, cyB - extrudePx - 6);
          ctx.textAlign = "left";
        }

        buildingHits.push({ b, basePts, roofPts, cxB, cyB, extrudePx });
      }
    }

    // Stops & Clusters (zOrder 40)
    const stopHits: HitStop[] = [];
    const clusterHits: HitCluster[] = [];
    const visibleStops = stops.filter((s) => {
      const isSel = selectedStop && selectedStop.id === s.id;
      const isMajor =
        s.kind === "terminal" ||
        s.kind === "port" ||
        ["boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id);
      return showStopsLayer || isSel || (isMajor && showRoutesLayer);
    });
    const { singles, clusters } = showStopsLayer
      ? clusterStopsForZoom(visibleStops, zoom, selectedStop?.id)
      : { singles: visibleStops, clusters: [] };

    for (const cl of clusters) {
      const [x, y] = toScreen(cl.lng, cl.lat);
      if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(179,18,44,0.22)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = "#B3122C";
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = "800 10px 'Plus Jakarta Sans', -apple-system, sans-serif";
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.fillText(String(cl.count), x, y + 3.5);
      ctx.restore();
      clusterHits.push({ cluster: cl, x, y });
    }

    for (const s of singles) {
      const isSel = selectedStop && selectedStop.id === s.id;
      const isMajor =
        s.kind === "terminal" ||
        s.kind === "port" ||
        ["boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id);
      const [x, y] = toScreen(s.lng, s.lat);
      if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
      const rad = isSel ? 7.8 : isMajor ? 5.4 : 4.0;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#B3122C" : isMajor ? "#C9962E" : "#2F6F4E";
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.9;
      ctx.stroke();

      if (isSel || isMajor || zoom >= 11.7) {
        const lbl = s.name.replace(" Town Center", "");
        ctx.font = isSel
          ? "700 12px 'Plus Jakarta Sans', -apple-system, sans-serif"
          : "600 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
        ctx.lineWidth = 3;
        ctx.strokeText(lbl, x + 9, y + 4);
        ctx.fillText(lbl, x + 9, y + 4);
      }
      stopHits.push({ stop: s, x, y });
    }

    // Places & Establishments (zOrder 42-52)
    const placeHits: HitPlace[] = [];
    const placeClusterHits: HitPlaceCluster[] = [];
    const activePlaceCats = new Set(
      MAP_LAYER_DEFS.filter((d) => d.categoryKey && layers[d.id]).map((d) => d.categoryKey as string)
    );
    if (activePlaceCats.size > 0 || selectedPlace) {
      const visiblePlaces = mergedPlaces.filter((p) => {
        if (selectedPlace && selectedPlace.id === p.id) return true;
        return activePlaceCats.has(p.category);
      });
      const { singles: pSingles, clusters: pClusters } = clusterPlacesForZoom(
        visiblePlaces,
        zoom,
        selectedPlace?.id
      );
      for (const cl of pClusters) {
        const [x, y] = toScreen(cl.lng, cl.lat);
        if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 12.5, 0, Math.PI * 2);
        ctx.fillStyle = cl.color || "#0D9488";
        ctx.globalAlpha = 0.24;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x, y, 9.2, 0, Math.PI * 2);
        ctx.fillStyle = cl.color || "#0D9488";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = "800 9.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(String(cl.count), x, y + 3.4);
        ctx.restore();
        placeClusterHits.push({ cluster: cl, x, y });
      }
      for (const pl of pSingles) {
        const [x, y] = toScreen(pl.lng, pl.lat);
        if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
        const cat = getPlaceCategoryDef(pl.category);
        const isSel = selectedPlace && selectedPlace.id === pl.id;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, isSel ? 11.5 : 8.5, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? "#B3122C" : cat.color;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = isSel ? 2.4 : 1.8;
        ctx.stroke();
        ctx.font = "800 9.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(cat.badge, x, y + 3.4);
        if (!isSel && zoom >= 13.6) {
          ctx.textAlign = "left";
          ctx.font = isSel
            ? "700 11.5px 'Plus Jakarta Sans', -apple-system, sans-serif"
            : "600 10.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
          ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
          ctx.lineWidth = 3;
          const lbl = pl.name.slice(0, 24);
          ctx.strokeText(lbl, x + 11, y + 3.5);
          ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
          ctx.fillText(lbl, x + 11, y + 3.5);
        }
        ctx.restore();
        placeHits.push({ place: pl, x, y });
      }
    }

    // Verified Ports & Terminals (zOrder 50)
    if (showPortsTerminals) {
      for (const hub of verifiedHubs) {
        const [hx, hy] = toScreen(hub.lng, hub.lat);
        if (hx < -30 || hx > w + 30 || hy < -30 || hy > h + 30) continue;
        const bg =
          hub.category === "seaport" ? "#0369A1" : hub.category === "tricycle" ? "#B45309" : "#2F6F4E";
        const glyph = hub.category === "seaport" ? "P" : hub.category === "tricycle" ? "T" : "J";
        ctx.save();
        ctx.fillStyle = bg;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(hx - 10, hy - 10, 20, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.font = "800 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(glyph, hx, hy + 4);
        ctx.restore();
        if (hub.stop) stopHits.push({ stop: hub.stop, x: hx, y: hy });
      }
    }

    // Active Journey Pins + Trail (zOrder 60)
    if (showActiveJourney) {
      if (activePlan && destinationPoint) {
        const drawPinBadge = (pt: { lat: number; lng: number }, glyph: string, bg: string) => {
          const [px, py] = toScreen(pt.lng, pt.lat);
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 10.5, 0, Math.PI * 2);
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.font = "800 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.fillText(glyph, px, py + 4);
          ctx.restore();
        };
        drawPinBadge(originPoint, "A", "#2F6F4E");
        drawPinBadge(destinationPoint, "B", "#B3122C");
      }

      const replayedRec = replayedTripId
        ? recordedGpsTrips.find((t) => t.id === replayedTripId)
        : undefined;
      const replayedHist =
        !replayedRec && replayedTripId
          ? trackingHistory.find((h) => h.sessionId === replayedTripId)
          : undefined;
      const replayPts = replayedRec?.points || replayedHist?.sampledPath || [];
      const trailPts =
        liveMeter.points.length >= 2
          ? liveMeter.points
          : replayPts.length >= 2
            ? replayPts
            : [];

      if (trailPts.length >= 2) {
        ctx.save();
        ctx.beginPath();
        trailPts.forEach((pt, idx) => {
          const [tx, ty] = toScreen(pt.lng, pt.lat);
          if (idx === 0) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        });
        ctx.strokeStyle = "rgba(255,255,255,0.92)";
        ctx.lineWidth = 7.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.strokeStyle = "#0D9488";
        ctx.lineWidth = 4.5;
        ctx.stroke();

        const first = trailPts[0];
        const last = trailPts[trailPts.length - 1];
        const [sx, sy] = toScreen(first.lng, first.lat);
        const [ex, ey] = toScreen(last.lng, last.lat);
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#0F766E";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ex, ey, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = "#14B8A6";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Saved Places (zOrder 70)
    const savedHits: HitSaved[] = [];
    if (showSavedPlaces && savedPlaces.length) {
      for (const pl of savedPlaces) {
        if (typeof pl.lat !== "number" || typeof pl.lng !== "number") continue;
        const [px, py] = toScreen(pl.lng, pl.lat);
        if (px < -30 || px > w + 30 || py < -30 || py > h + 30) continue;
        const low = (pl.label || "").toLowerCase();
        const glyph = low === "home" ? "H" : low === "work" ? "W" : "★";
        const bg = low === "home" ? "#2F6F4E" : low === "work" ? "#1D4ED8" : "#C9962E";
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = "800 10.5px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(glyph, px, py + 3.8);
        ctx.restore();
        savedHits.push({ place: pl, x: px, y: py });
      }
    }

    // Live GPS Shared Locations (zOrder 80)
    if (showLiveShared) {
      const liveSessions = liveMonitorSessions.filter((s) => !s.isOwnSession && s.status !== "ended");
      const nowMs = Date.now();
      const metersPerPx = Math.max(0.05, (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom));
      for (const s of liveSessions) {
        const [bx, by] = toScreen(s.longitude, s.latitude);
        if (bx < -40 || bx > w + 40 || by < -40 || by > h + 40) continue;
        const st = deriveLiveSessionState(s, nowMs);
        const col = st === "active" ? "#0D9488" : st === "paused" ? "#D97706" : "#6B7280";
        ctx.save();
        if (typeof s.accuracy === "number" && s.accuracy > 0) {
          const accR = Math.max(12, Math.min(72, s.accuracy / metersPerPx));
          ctx.beginPath();
          ctx.arc(bx, by, accR, 0, Math.PI * 2);
          ctx.fillStyle = st === "active" ? "rgba(13,148,136,0.14)" : "rgba(107,114,128,0.14)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        const ageSec = Math.max(0, Math.round((nowMs - (s.lastUpdatedAtMs || nowMs)) / 1000));
        const tag = st === "active" ? `${s.displayName} (${ageSec}s)` : `${s.displayName} (${st.toUpperCase()})`;
        ctx.font = "700 10px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,255,255,0.94)";
        ctx.lineWidth = 3;
        ctx.strokeText(tag, bx + 11, by + 4);
        ctx.fillStyle = col;
        ctx.fillText(tag, bx + 11, by + 4);
        ctx.restore();
      }
    }

    // Walking Live GPS Trail (when walking watch is active outside metered ride)
    if (liveMeter.status === "idle" && userLiveTelemetry.trail.length >= 2) {
      const walkPts = userLiveTelemetry.trail;
      ctx.save();
      ctx.beginPath();
      walkPts.forEach((pt, idx) => {
        const [tx, ty] = toScreen(pt.lng, pt.lat);
        if (idx === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.strokeStyle = "#0D9488";
      ctx.lineWidth = 3.4;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      const startPt = walkPts[0];
      const [sx, sy] = toScreen(startPt.lng, startPt.lat);
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#0F766E";
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.8;
      ctx.stroke();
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
      const matchedSettlement = settlements.find(
        (st) =>
          st.polygon &&
          st.polygon.length >= 3 &&
          (st.id === selectedPlace.id.replace(/^set_/, "") ||
            (Math.abs(st.lat - selectedPlace.lat) < 0.00025 &&
              Math.abs(st.lng - selectedPlace.lng) < 0.00025))
      );
      if (matchedSettlement && matchedSettlement.polygon && matchedSettlement.polygon.length >= 3) {
        ctx.save();
        ctx.beginPath();
        matchedSettlement.polygon.forEach(([pLa, pLo], idx) => {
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
        ctx.shadowColor = "rgba(0,0,0,0.32)";
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        ctx.moveTo(px, py - 2);
        ctx.bezierCurveTo(px - 12, py - 14, px - 13, py - 28, px, py - 32);
        ctx.bezierCurveTo(px + 13, py - 28, px + 12, py - 14, px, py - 2);
        ctx.closePath();
        ctx.fillStyle = "#B3122C";
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Inner white dot
        ctx.beginPath();
        ctx.arc(px, py - 21, 4.4, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();

        // Label pill above pin with name + subtle coordinate readout
        const rawTitle = (selectedPlace.name || "Pinned Location").trim();
        const titleLbl = rawTitle.length > 28 ? `${rawTitle.slice(0, 27)}…` : rawTitle;
        const coordLbl = `${selectedPlace.lat.toFixed(4)}° N, ${selectedPlace.lng.toFixed(4)}° E`;
        ctx.font = "700 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
        const tw = ctx.measureText(titleLbl).width;
        ctx.font = "600 9.2px 'Plus Jakarta Sans', -apple-system, sans-serif";
        const cw = ctx.measureText(coordLbl).width;
        const boxW = Math.max(tw, cw) + 18;
        const boxH = 31;
        const boxX = Math.max(8, Math.min(w - boxW - 8, px - boxW / 2));
        const boxY = Math.max(8, py - 37 - boxH);

        ctx.shadowColor = "rgba(0,0,0,0.22)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = isDarkSurface ? "rgba(22,20,24,0.94)" : "rgba(255,253,249,0.96)";
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 9);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = "#B3122C";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.font = "700 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = isDarkSurface ? "#FAF3E8" : "#1D1611";
        ctx.fillText(titleLbl, boxX + boxW / 2, boxY + 13);

        ctx.font = "600 9.2px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.fillStyle = isDarkSurface ? "#F4A6B4" : "#8F0E23";
        ctx.fillText(coordLbl, boxX + boxW / 2, boxY + 25);
        ctx.restore();

        if (!placeHits.some((h) => h.place.id === selectedPlace.id)) {
          placeHits.push({ place: selectedPlace, x: px, y: py });
        }
      }
    }

    // Smooth Live User GPS Marker
    if (userLocation && typeof userLocation.lat === "number" && typeof userLocation.lng === "number") {
      const su = smoothUserRef.current;
      if (su.lat === null || su.lng === null) {
        su.lat = userLocation.lat;
        su.lng = userLocation.lng;
      } else {
        const dLat = userLocation.lat - su.lat;
        const dLng = userLocation.lng - su.lng;
        if (Math.hypot(dLat, dLng) > 0.000003 && Math.hypot(dLat, dLng) < 0.05) {
          su.lat += dLat * 0.35;
          su.lng += dLng * 0.35;
          if (!su.rafId) {
            su.rafId = requestAnimationFrame(() => {
              su.rafId = null;
              drawCanvas();
            });
          }
        } else {
          su.lat = userLocation.lat;
          su.lng = userLocation.lng;
        }
      }
      const [ux, uy] = toScreen(su.lng, su.lat);
      const isMeterLive = liveMeter.status !== "idle";
      const isWalkWatch = userLiveTelemetry.watching;
      const isLive = isMeterLive || isWalkWatch;
      const effectiveAcc = isMeterLive ? liveMeter.accuracyM : userLiveTelemetry.accuracyM;
      const effectiveHeading = isMeterLive ? liveMeter.heading : userLiveTelemetry.heading;
      const userColor =
        liveMeter.status === "paused"
          ? "#D97706"
          : liveMeter.status === "stale" || liveMeter.status === "disconnected"
            ? "#6B7280"
            : isLive
              ? "#0D9488"
              : "#2F6F4E";
      const metersPerPx = Math.max(0.05, (156543.03392 * Math.cos((su.lat * Math.PI) / 180)) / Math.pow(2, zoom));

      ctx.save();
      if (isLive && typeof effectiveAcc === "number" && effectiveAcc > 0) {
        const accR = Math.max(14, Math.min(90, effectiveAcc / metersPerPx));
        ctx.beginPath();
        ctx.arc(ux, uy, accR, 0, Math.PI * 2);
        ctx.fillStyle = liveMeter.status === "paused" ? "rgba(217,119,6,0.14)" : "rgba(13,148,136,0.15)";
        ctx.fill();
        ctx.strokeStyle = liveMeter.status === "paused" ? "rgba(217,119,6,0.5)" : "rgba(13,148,136,0.5)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      if (
        ((isMeterLive && liveMeter.status === "tracking") || (!isMeterLive && isWalkWatch)) &&
        typeof effectiveHeading === "number"
      ) {
        const rad = ((effectiveHeading - 90) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.arc(ux, uy, 28, rad - 0.45, rad + 0.45);
        ctx.closePath();
        ctx.fillStyle = "rgba(13,148,136,0.34)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(ux, uy, 14, 0, Math.PI * 2);
      ctx.fillStyle = isLive ? "rgba(13,148,136,0.24)" : "rgba(47,111,78,0.22)";
      ctx.fill();
      if (liveMeter.status === "stale" || liveMeter.status === "disconnected") {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "#6B7280";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(ux, uy, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = userColor;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      if (isMeterLive && liveMeter.shareBeacon && showLiveShared) {
        const lbl =
          liveMeter.status === "paused"
            ? "Live GPS (Paused)"
            : `Sharing · ${audienceLabel(liveMeter.allowedAudience)}`;
        ctx.font = "700 10px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,255,255,0.94)";
        ctx.lineWidth = 3;
        ctx.strokeText(lbl, ux + 12, uy + 4);
        ctx.fillStyle = userColor;
        ctx.fillText(lbl, ux + 12, uy + 4);
      } else if (!isMeterLive && isWalkWatch) {
        const walkSpd =
          typeof userLiveTelemetry.speedKmh === "number" && userLiveTelemetry.speedKmh >= 0.4
            ? `${userLiveTelemetry.speedKmh.toFixed(1)} km/h`
            : "Walking GPS";
        ctx.font = "700 10px 'Plus Jakarta Sans', -apple-system, sans-serif";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,255,255,0.94)";
        ctx.lineWidth = 3;
        ctx.strokeText(walkSpd, ux + 12, uy + 4);
        ctx.fillStyle = "#0F766E";
        ctx.fillText(walkSpd, ux + 12, uy + 4);
      }
      ctx.restore();
    }

    stopHitsRef.current = stopHits;
    clusterHitsRef.current = clusterHits;
    placeHitsRef.current = placeHits;
    placeClusterHitsRef.current = placeClusterHits;
    savedHitsRef.current = savedHits;
    muniHitsRef.current = muniHits;
    routeHitsRef.current = routeHits;
    buildingHitsRef.current = buildingHits;
  }, [
    isMapFullscreen,
    prefs.mapStyle,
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
    envFeatures,
    activePlan,
    originPoint,
    destinationPoint,
    highlightedRouteId,
    selectedStop,
    selectedPlace,
    selectedBuilding,
    savedPlaces,
    liveMeter,
    liveMonitorSessions,
    replayedTripId,
    recordedGpsTrips,
    trackingHistory,
    userLocation,
    userLiveTelemetry,
    is3DMode,
    setTileHealth
  ]);

  const drawCanvasRef = useRef(drawCanvas);
  drawCanvasRef.current = drawCanvas;

  // Draw on state updates and parent resize
  useEffect(() => {
    const raf = requestAnimationFrame(drawCanvas);
    return () => cancelAnimationFrame(raf);
  }, [drawCanvas, camera]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => requestAnimationFrame(drawCanvas));
    ro.observe(parent);
    return () => ro.disconnect();
  }, [drawCanvas]);

  useEffect(() => {
    const su = smoothUserRef.current;
    const anim = animRef.current;
    return () => {
      if (su.rafId) cancelAnimationFrame(su.rafId);
      if (anim.rafId) cancelAnimationFrame(anim.rafId);
      if (drawRafRef.current) cancelAnimationFrame(drawRafRef.current);
    };
  }, []);

  const handleTap = useCallback(
    (tx: number, ty: number) => {
      // 1. Saved Place pin tap
      for (const sh of savedHitsRef.current) {
        if (Math.hypot(sh.x - tx, sh.y - ty) < 18) {
          setCamera((c) => ({ ...c, lat: sh.place.lat, lng: sh.place.lng, zoom: Math.max(c.zoom, 13.5) }));
          showToast(sh.place.label || sh.place.name);
          return;
        }
      }

      // 2. Stop Cluster tap
      for (const ch of clusterHitsRef.current) {
        if (Math.hypot(ch.x - tx, ch.y - ty) < 20) {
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
        setHighlightedRouteId(null);
        setSelectedPlace(placeHit);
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
        setSelectedStop(hitStop);
        setHighlightedRouteId(null);
        return;
      }

      // 4. Municipality boundary label tap
      for (const mh of muniHitsRef.current) {
        if (Math.hypot(mh.x - tx, mh.y - ty) < 34) {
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
        setSelectedBuilding(null);
        setHighlightedRouteId(bestRoute.id);
      }
    },
    [
      is3DMode,
      setActiveModal,
      setCamera,
      setHighlightedRouteId,
      setSelectedBuilding,
      setSelectedPlace,
      setSelectedStop,
      showToast
    ]
  );

  const commitCamera = useCallback(
    (next: { lat: number; lng: number; zoom: number }) => {
      const snapped = { lat: next.lat, lng: next.lng, zoom: next.zoom };
      lastCommittedCamRef.current = snapped;
      setCamera(snapped);
    },
    [setCamera]
  );

  // Unified 60fps zoom/touch/wheel gesture engine directly updating camRef + drawCanvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const clampLat = (la: number) => Math.max(13.05, Math.min(13.7, la));
    const clampLng = (lo: number) => Math.max(121.6, Math.min(122.3, lo));
    const clampZoom = (z: number) => Math.max(9.5, Math.min(18.2, z));

    const zoomAroundPoint = (
      cam: { lat: number; lng: number; zoom: number },
      nextZ: number,
      ax: number,
      ay: number,
      w: number,
      h: number
    ) => {
      const clampedZ = clampZoom(nextZ);
      const wxAtAnchor = lngToWorldX(cam.lng, cam.zoom) + (ax - w / 2);
      const wyAtAnchor = latToWorldY(cam.lat, cam.zoom) + (ay - h / 2);
      const scale = Math.pow(2, clampedZ - cam.zoom);
      const nextWx = wxAtAnchor * scale - (ax - w / 2);
      const nextWy = wyAtAnchor * scale - (ay - h / 2);
      return {
        zoom: clampedZ,
        lng: clampLng(worldXToLng(nextWx, clampedZ)),
        lat: clampLat(worldYToLat(nextWy, clampedZ))
      };
    };

    const scheduleDirectDraw = () => {
      if (!drawRafRef.current) {
        drawRafRef.current = requestAnimationFrame(() => {
          drawRafRef.current = null;
          drawCanvasRef.current();
        });
      }
    };

    const stepAnim = (now: number) => {
      const a = animRef.current;
      if (!a.active) {
        a.rafId = null;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      const ax = a.anchorX !== null ? a.anchorX : w / 2;
      const ay = a.anchorY !== null ? a.anchorY : h / 2;

      const dtMs = a.lastTs > 0 ? now - a.lastTs : 16.67;
      a.lastTs = now;
      const dtFrames = Math.max(0.4, Math.min(2.8, dtMs / 16.67));
      const alpha = 1 - Math.pow(1 - a.speed, dtFrames);

      const cur = camRef.current;
      const diff = a.targetZoom - cur.zoom;
      if (Math.abs(diff) < 0.004) {
        camRef.current = zoomAroundPoint(cur, a.targetZoom, ax, ay, w, h);
        a.active = false;
        a.rafId = null;
        drawCanvasRef.current();
        commitCamera(camRef.current);
        return;
      }

      camRef.current = zoomAroundPoint(cur, cur.zoom + diff * alpha, ax, ay, w, h);
      drawCanvasRef.current();

      if (now - a.lastSyncTs >= 150) {
        a.lastSyncTs = now;
        commitCamera(camRef.current);
      }

      a.rafId = requestAnimationFrame(stepAnim);
    };

    const startAnim = () => {
      const a = animRef.current;
      a.active = true;
      if (!a.rafId) {
        a.lastTs = performance.now();
        a.rafId = requestAnimationFrame(stepAnim);
      }
    };

    const cancelFlyTo = () => {
      const f = flyRef.current;
      if (f.rafId) {
        cancelAnimationFrame(f.rafId);
        f.rafId = null;
      }
      f.active = false;
    };

    const stepFlyTo = (now: number) => {
      const f = flyRef.current;
      if (!f.active) {
        f.rafId = null;
        return;
      }
      const elapsed = Math.max(0, now - f.startTs);
      const t = Math.min(1, elapsed / Math.max(120, f.durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      if (t >= 1) {
        camRef.current = {
          lat: f.targetLat,
          lng: f.targetLng,
          zoom: f.targetZoom
        };
        f.active = false;
        f.rafId = null;
        drawCanvasRef.current();
        commitCamera(camRef.current);
        return;
      }
      camRef.current = {
        lat: f.startLat + (f.targetLat - f.startLat) * eased,
        lng: f.startLng + (f.targetLng - f.startLng) * eased,
        zoom: f.startZoom + (f.targetZoom - f.startZoom) * eased
      };
      drawCanvasRef.current();
      f.rafId = requestAnimationFrame(stepFlyTo);
    };

    const onFlyTo = (evt: Event) => {
      const detail = (evt as CustomEvent<{ lat?: number; lng?: number; zoom?: number; durationMs?: number }>).detail;
      if (!detail || typeof detail.lat !== "number" || typeof detail.lng !== "number") return;
      if (!isFinite(detail.lat) || !isFinite(detail.lng)) return;

      if (animRef.current.rafId) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }
      animRef.current.active = false;

      const cur = camRef.current;
      const targetLat = clampLat(detail.lat);
      const targetLng = clampLng(detail.lng);
      const targetZoom = clampZoom(typeof detail.zoom === "number" ? detail.zoom : cur.zoom);

      const f = flyRef.current;
      if (f.rafId) cancelAnimationFrame(f.rafId);
      f.startLat = cur.lat;
      f.startLng = cur.lng;
      f.startZoom = cur.zoom;
      f.targetLat = targetLat;
      f.targetLng = targetLng;
      f.targetZoom = targetZoom;
      f.startTs = performance.now();
      f.durationMs = typeof detail.durationMs === "number" ? detail.durationMs : 360;
      f.active = true;
      animRef.current.targetZoom = targetZoom;
      f.rafId = requestAnimationFrame(stepFlyTo);
    };

    // 1. Wheel / Trackpad pinch zoom
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelFlyTo();
      const rect = canvas.getBoundingClientRect();
      const a = animRef.current;
      const baseZ = a.active ? a.targetZoom : camRef.current.zoom;
      const delta = e.ctrlKey ? -e.deltaY * 0.016 : e.deltaY < 0 ? 0.58 : -0.58;
      a.targetZoom = clampZoom(baseZ + delta);
      a.anchorX = e.clientX - rect.left;
      a.anchorY = e.clientY - rect.top;
      a.speed = e.ctrlKey ? 0.34 : 0.22;
      startAnim();
    };

    // 2. Unified + / - button smooth zoom event
    const onButtonZoom = (evt: Event) => {
      const detail = (evt as CustomEvent<{ delta?: number; continuous?: boolean }>).detail;
      if (!detail || typeof detail.delta !== "number") return;
      cancelFlyTo();
      const a = animRef.current;
      const baseZ = a.active ? a.targetZoom : camRef.current.zoom;
      a.targetZoom = clampZoom(baseZ + detail.delta);
      a.anchorX = null;
      a.anchorY = null;
      a.speed = detail.continuous ? 0.34 : 0.22;
      startAnim();
    };

    // 3. Native Touch Events (non-passive) for rock-solid two-finger hand pinch & 1-finger pan
    let lastTouchSyncTs = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      cancelFlyTo();
      const ts = touchRef.current;
      const rect = canvas.getBoundingClientRect();

      if (e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

        ts.pinching = true;
        ts.panning = false;
        ts.wasMultiTouch = true;
        ts.startDist = dist;
        ts.startZoom = animRef.current.active ? animRef.current.targetZoom : camRef.current.zoom;
        ts.lastMidX = midX;
        ts.lastMidY = midY;
      } else if (e.touches.length === 1) {
        if (animRef.current.rafId) {
          cancelAnimationFrame(animRef.current.rafId);
          animRef.current.rafId = null;
        }
        animRef.current.active = false;
        animRef.current.targetZoom = camRef.current.zoom;

        const t = e.touches[0];
        ts.panning = true;
        ts.pinching = false;
        ts.wasMultiTouch = false;
        ts.moved = 0;
        ts.lastX = t.clientX;
        ts.lastY = t.clientY;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      const ts = touchRef.current;
      const rect = canvas.getBoundingClientRect();

      if (e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

        if (!ts.pinching) {
          ts.pinching = true;
          ts.panning = false;
          ts.wasMultiTouch = true;
          ts.startDist = dist;
          ts.startZoom = animRef.current.active ? animRef.current.targetZoom : camRef.current.zoom;
          ts.lastMidX = midX;
          ts.lastMidY = midY;
          return;
        }

        const dxMid = midX - ts.lastMidX;
        const dyMid = midY - ts.lastMidY;
        ts.lastMidX = midX;
        ts.lastMidY = midY;

        // Follow two-finger midpoint translation immediately so map tracks fingers naturally
        const cur = camRef.current;
        const newWx = lngToWorldX(cur.lng, cur.zoom) - dxMid;
        const newWy = latToWorldY(cur.lat, cur.zoom) - dyMid;
        camRef.current = {
          zoom: cur.zoom,
          lng: clampLng(worldXToLng(newWx, cur.zoom)),
          lat: clampLat(worldYToLat(newWy, cur.zoom))
        };

        // Update soft spring target zoom from true geometric pinch ratio
        const ratio = Math.max(0.18, dist / Math.max(12, ts.startDist));
        animRef.current.targetZoom = clampZoom(ts.startZoom + Math.log2(ratio));
        animRef.current.anchorX = midX;
        animRef.current.anchorY = midY;
        animRef.current.speed = 0.42;
        startAnim();
        return;
      }

      if (e.touches.length === 1 && ts.panning) {
        const t = e.touches[0];
        const dx = t.clientX - ts.lastX;
        const dy = t.clientY - ts.lastY;
        ts.moved += Math.hypot(dx, dy);
        if (ts.moved > 6) {
          setFollowUserLocation(false);
        }
        ts.lastX = t.clientX;
        ts.lastY = t.clientY;

        const cur = camRef.current;
        const newWx = lngToWorldX(cur.lng, cur.zoom) - dx;
        const newWy = latToWorldY(cur.lat, cur.zoom) - dy;
        camRef.current = {
          zoom: cur.zoom,
          lng: clampLng(worldXToLng(newWx, cur.zoom)),
          lat: clampLat(worldYToLat(newWy, cur.zoom))
        };
        scheduleDirectDraw();

        const now = performance.now();
        if (now - lastTouchSyncTs >= 140) {
          lastTouchSyncTs = now;
          commitCamera(camRef.current);
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const ts = touchRef.current;
      if (e.touches.length === 1) {
        // Transition smoothly from 2 fingers back to 1 finger without jumping or triggering a tap
        const t = e.touches[0];
        ts.pinching = false;
        ts.panning = true;
        ts.wasMultiTouch = true;
        ts.lastX = t.clientX;
        ts.lastY = t.clientY;
        commitCamera(camRef.current);
        return;
      }

      if (e.touches.length === 0) {
        const shouldTap = e.type === "touchend" && ts.panning && !ts.wasMultiTouch && ts.moved < 8;
        const tapX = ts.lastX;
        const tapY = ts.lastY;
        ts.panning = false;
        ts.pinching = false;
        ts.wasMultiTouch = false;
        ts.moved = 0;

        if (!animRef.current.active) {
          commitCamera(camRef.current);
        }
        if (shouldTap) {
          const rect = canvas.getBoundingClientRect();
          handleTap(tapX - rect.left, tapY - rect.top);
        }
      }
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEndOrCancel);
    canvas.addEventListener("touchcancel", onTouchEndOrCancel);
    window.addEventListener("moryongo:zoom", onButtonZoom);
    window.addEventListener("moryongo:flyto", onFlyTo);

    return () => {
      cancelFlyTo();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEndOrCancel);
      canvas.removeEventListener("touchcancel", onTouchEndOrCancel);
      window.removeEventListener("moryongo:zoom", onButtonZoom);
      window.removeEventListener("moryongo:flyto", onFlyTo);
    };
  }, [commitCamera, handleTap, setFollowUserLocation]);

  const finishMousePointer = (e: React.PointerEvent<HTMLCanvasElement>, allowTap: boolean) => {
    if (e.pointerType === "touch") return;
    const md = mouseDragRef.current;
    if (!md.active || md.pointerId !== e.pointerId) return;
    md.active = false;
    md.pointerId = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (!animRef.current.active) {
      commitCamera(camRef.current);
    }

    if (allowTap && md.moved < 8) {
      const r = e.currentTarget.getBoundingClientRect();
      handleTap(e.clientX - r.left, e.clientY - r.top);
    }
  };

  return (
    <canvas
      id="marinduqueCanvas"
      ref={canvasRef}
      onPointerDown={(e) => {
        if (e.pointerType === "touch") return;
        if (flyRef.current.rafId) {
          cancelAnimationFrame(flyRef.current.rafId);
          flyRef.current.rafId = null;
        }
        flyRef.current.active = false;
        if (animRef.current.rafId) {
          cancelAnimationFrame(animRef.current.rafId);
          animRef.current.rafId = null;
        }
        animRef.current.active = false;
        animRef.current.targetZoom = camRef.current.zoom;
        mouseDragRef.current = {
          active: true,
          pointerId: e.pointerId,
          moved: 0,
          lastX: e.clientX,
          lastY: e.clientY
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
        const dx = e.clientX - md.lastX;
        const dy = e.clientY - md.lastY;
        md.moved += Math.hypot(dx, dy);
        if (md.moved > 6 && (liveMeter.status !== "idle" || userLiveTelemetry.watching)) {
          setFollowUserLocation(false);
        }
        md.lastX = e.clientX;
        md.lastY = e.clientY;
        const cur = camRef.current;
        const newWx = lngToWorldX(cur.lng, cur.zoom) - dx;
        const newWy = latToWorldY(cur.lat, cur.zoom) - dy;
        camRef.current = {
          zoom: cur.zoom,
          lng: Math.max(121.6, Math.min(122.3, worldXToLng(newWx, cur.zoom))),
          lat: Math.max(13.05, Math.min(13.7, worldYToLat(newWy, cur.zoom)))
        };
        if (!drawRafRef.current) {
          drawRafRef.current = requestAnimationFrame(() => {
            drawRafRef.current = null;
            drawCanvasRef.current();
          });
        }
      }}
      onPointerUp={(e) => finishMousePointer(e, true)}
      onPointerCancel={(e) => finishMousePointer(e, false)}
    />
  );
};
