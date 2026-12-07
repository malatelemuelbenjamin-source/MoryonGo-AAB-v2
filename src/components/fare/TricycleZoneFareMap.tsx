import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MANIWAYA_ISLAND,
  MARINDUQUE_COASTLINE,
  MUNI_CENTERS,
  TRES_REYES
} from "../../constants/marinduque";
import {
  computeZoneMapViewport,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getPlottableFareRecords,
  hasRecordCoordinates
} from "../../services/tricycleFareMatrixService";
import type { MapStyleId } from "../../types/moryon";
import type { TricycleFareRecord } from "../../types/tricycleFareMatrix";
import { latToWorldY, lngToWorldX } from "../../utils/geoMath";
import {
  MAP_CAMERA_LIMITS,
  clampCameraPose,
  clampZoom,
  panCameraByScreenDelta,
  transformCameraAroundAnchor
} from "../../utils/mapCameraMath";
import type { MapCameraPose } from "../../utils/mapCameraMath";

interface TileImgEntry {
  img: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

function buildTileUrl(style: MapStyleId, z: number, x: number, y: number): string {
  if (style === "night") {
    const sub = (x + y) % 2 === 0 ? "a" : "b";
    return `https://${sub}.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
  }
  if (style === "satellite") {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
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

interface TricycleZoneFareMapProps {
  zoneId: string;
  zoneName: string;
  records: TricycleFareRecord[];
  selectedRecordId: string | null;
  onSelectRecord: (recordId: string | null) => void;
  defaultStyle?: MapStyleId;
  previewDraft?: PreviewDraftMarker | null;
  focusNonce?: number;
  compactHeight?: number;
}

export const TricycleZoneFareMap: React.FC<TricycleZoneFareMapProps> = ({
  zoneId,
  zoneName,
  records,
  selectedRecordId,
  onSelectRecord,
  defaultStyle = "osm",
  previewDraft = null,
  focusNonce = 0,
  compactHeight
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileCacheRef = useRef<Map<string, TileImgEntry>>(new Map());
  const animRef = useRef<number | null>(null);
  const [tileTick, setTileTick] = useState(0);

  const [mapStyle, setMapStyle] = useState<MapStyleId>(defaultStyle);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 640, h: compactHeight || 360 });

  const initialViewport = useMemo(
    () => computeZoneMapViewport(records, zoneId),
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
    () => getPlottableFareRecords(records, zoneId),
    [records, zoneId]
  );

  const selectedRecord = useMemo(() => {
    if (!selectedRecordId) return null;
    return records.find((r) => r.id === selectedRecordId && r.zoneId === zoneId) || null;
  }, [records, selectedRecordId, zoneId]);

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

  // Re-center when switching zones
  useEffect(() => {
    const vp = computeZoneMapViewport(records, zoneId);
    animateCameraTo(vp.lat, vp.lng, vp.zoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneId]);

  // Center map smoothly whenever a verified destination is selected or admin focuses a preview
  useEffect(() => {
    if (previewDraft && typeof previewDraft.latitude === "number" && typeof previewDraft.longitude === "number") {
      animateCameraTo(
        previewDraft.latitude,
        previewDraft.longitude,
        Math.max(cameraRef.current.zoom, 15.2)
      );
      return;
    }
    if (
      selectedRecord &&
      selectedRecord.locationVerified &&
      hasRecordCoordinates(selectedRecord)
    ) {
      animateCameraTo(
        selectedRecord.latitude as number,
        selectedRecord.longitude as number,
        Math.max(cameraRef.current.zoom, 15.1)
      );
    }
  }, [selectedRecord, previewDraft, focusNonce, animateCameraTo]);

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
    if (dragRef.current.pointerId === e.pointerId) {
      dragRef.current.active = false;
      dragRef.current.pointerId = null;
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
    const vp = computeZoneMapViewport(records, zoneId);
    animateCameraTo(vp.lat, vp.lng, vp.zoom);
  };

  // Draw Web Mercator basemap canvas (tiles + island coastline & municipality fallback)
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
    const bgColor = isNight ? "#0f1722" : isSat ? "#0e293b" : "#dcebf0";
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, size.w, size.h);

    const camWx = lngToWorldX(camera.lng, camera.zoom);
    const camWy = latToWorldY(camera.lat, camera.zoom);

    const drawRing = (pts: [number, number][], fillStyle: string, strokeStyle: string) => {
      if (pts.length < 3) return;
      ctx.beginPath();
      pts.forEach(([lo, la], idx) => {
        const sx = size.w / 2 + (lngToWorldX(lo, camera.zoom) - camWx);
        const sy = size.h / 2 + (latToWorldY(la, camera.zoom) - camWy);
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
    drawRing(
      MARINDUQUE_COASTLINE,
      isNight ? "#1b2838" : isSat ? "#193a32" : "#f4ebd8",
      isNight ? "#334b68" : "#9ab6ae"
    );
    drawRing(
      MANIWAYA_ISLAND,
      isNight ? "#1b2838" : isSat ? "#193a32" : "#f4ebd8",
      isNight ? "#334b68" : "#9ab6ae"
    );
    drawRing(
      TRES_REYES,
      isNight ? "#1b2838" : isSat ? "#193a32" : "#f4ebd8",
      isNight ? "#334b68" : "#9ab6ae"
    );

    // Draw network raster tiles unless parchment offline vector mode is selected
    if (mapStyle !== "parchment") {
      const z = Math.max(9, Math.min(18, Math.floor(camera.zoom)));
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
          const key = `${mapStyle}:${z}:${tx}:${ty}`;
          let entry = tileCacheRef.current.get(key);
          if (!entry) {
            const img = new Image();
            img.crossOrigin = "anonymous";
            entry = { img, loaded: false, failed: false };
            tileCacheRef.current.set(key, entry);
            // Keep tile cache bounded
            if (tileCacheRef.current.size > 96) {
              const firstKey = tileCacheRef.current.keys().next().value;
              if (firstKey) tileCacheRef.current.delete(firstKey);
            }
            img.onload = () => {
              if (entry) entry.loaded = true;
              setTileTick((t) => (t + 1) % 10000);
            };
            img.onerror = () => {
              if (entry) entry.failed = true;
            };
            img.src = buildTileUrl(mapStyle, z, tx, ty);
          }

          if (entry.loaded && !entry.failed && entry.img.complete && entry.img.naturalWidth > 0) {
            const sx = size.w / 2 + (tx * 256 - camWxZ) * scale;
            const sy = size.h / 2 + (ty * 256 - camWyZ) * scale;
            ctx.drawImage(entry.img, sx, sy, tileScreenPx + 0.6, tileScreenPx + 0.6);
          }
        }
      }
    } else {
      // Subtle reference town names in vector mode
      ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(38, 56, 74, 0.72)";
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        const sx = size.w / 2 + (lngToWorldX(mLng, camera.zoom) - camWx);
        const sy = size.h / 2 + (latToWorldY(mLat, camera.zoom) - camWy);
        if (sx >= -40 && sx <= size.w + 40 && sy >= -20 && sy <= size.h + 20) {
          ctx.fillText(mName.toUpperCase(), sx, sy);
        }
      }
    }
  }, [camera, mapStyle, size, tileTick]);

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
          : "Street";

  const activePopupData: {
    destination: string;
    regularFare: number;
    discountedFare: number;
    latitude: number | null;
    longitude: number | null;
    locationVerified: boolean;
    mapVisibility: boolean;
    coordinateSource?: string | null;
    isPreview?: boolean;
  } | null = previewDraft
    ? { ...previewDraft, isPreview: true }
    : selectedRecord
      ? {
          destination: selectedRecord.destination,
          regularFare: selectedRecord.regularFare,
          discountedFare: selectedRecord.discountedFare,
          latitude: selectedRecord.latitude,
          longitude: selectedRecord.longitude,
          locationVerified: selectedRecord.locationVerified,
          mapVisibility: selectedRecord.mapVisibility,
          coordinateSource: selectedRecord.coordinateSource,
          isPreview: false
        }
      : null;

  return (
    <div className="tfm-map-shell" data-testid="tfm_interactive_map">
      <div className="tfm-map-topbar">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="status-pill verified">{zoneName} MAP</span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {plottableMarkers.length} verified marker{plottableMarkers.length === 1 ? "" : "s"} visible
          </span>
        </div>
        <div className="row" style={{ gap: 6 }}>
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
        style={compactHeight ? { height: compactHeight } : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onWheel={handleWheel}
      >
        <canvas ref={canvasRef} className="tfm-map-canvas" />

        {/* Individual clickable markers for verified & visible destinations */}
        <div className="tfm-map-markers-layer">
          {plottableMarkers.map((rec) => {
            const { x, y } = projectPoint(rec.latitude as number, rec.longitude as number);
            if (x < -80 || x > size.w + 80 || y < -60 || y > size.h + 60) {
              return null;
            }
            const isSelected = !previewDraft && selectedRecordId === rec.id;
            return (
              <button
                key={rec.id}
                type="button"
                data-tfm-interactive="true"
                data-testid={`tfm_map_marker_${rec.id}`}
                aria-label={`${rec.destination} — Regular ${formatMatrixPeso(rec.regularFare)}, Discounted ${formatMatrixPeso(rec.discountedFare)}`}
                aria-pressed={isSelected}
                className={`tfm-map-marker${isSelected ? " is-selected" : ""}`}
                style={{ left: `${x}px`, top: `${y}px` }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRecord(rec.id);
                }}
              >
                <span className="tfm-map-marker-label">
                  <span className="tfm-map-marker-name">{rec.destination}</span>
                  <span className="tfm-map-marker-fare">{formatMatrixPeso(rec.regularFare)}</span>
                </span>
                <span className="tfm-map-marker-pin" aria-hidden="true">
                  <span className="tfm-map-marker-dot" />
                </span>
              </button>
            );
          })}

          {previewDraft &&
          typeof previewDraft.latitude === "number" &&
          typeof previewDraft.longitude === "number"
            ? (() => {
                const { x, y } = projectPoint(previewDraft.latitude, previewDraft.longitude);
                if (x < -80 || x > size.w + 80 || y < -60 || y > size.h + 60) {
                  return null;
                }
                return (
                  <div
                    className="tfm-map-marker is-selected is-preview"
                    data-testid="tfm_map_preview_marker"
                    style={{ left: `${x}px`, top: `${y}px` }}
                  >
                    <span className="tfm-map-marker-label">
                      <span className="tfm-map-marker-name">
                        PREVIEW: {previewDraft.destination || "DESTINATION"}
                      </span>
                      <span className="tfm-map-marker-fare">
                        {formatMatrixPeso(previewDraft.regularFare)}
                      </span>
                    </span>
                    <span className="tfm-map-marker-pin" aria-hidden="true">
                      <span className="tfm-map-marker-dot" />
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

        {/* Official Fare Information Popup */}
        {activePopupData ? (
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
                  {activePopupData.isPreview ? "ADMIN COORDINATE PREVIEW" : `${zoneName} · DESTINATION`}
                </div>
                <div className="tfm-map-popup-title" data-testid="tfm_popup_destination">
                  DESTINATION: {activePopupData.destination}
                </div>
              </div>
              {!activePopupData.isPreview ? (
                <button
                  type="button"
                  className="tfm-map-popup-close"
                  aria-label="Close fare popup"
                  data-testid="tfm_popup_close_btn"
                  onClick={() => onSelectRecord(null)}
                >
                  ✕
                </button>
              ) : null}
            </div>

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
              <span className="tfm-map-noid-badge">NO ID NO DISCOUNT</span>
              <span
                className={`tfm-map-coord-status ${
                  activePopupData.locationVerified && hasRecordCoordinates(activePopupData)
                    ? "is-verified"
                    : "is-pending"
                }`}
                data-testid="tfm_popup_coord_status"
              >
                {activePopupData.locationVerified && hasRecordCoordinates(activePopupData)
                  ? `📍 ${formatRecordCoordLabel(activePopupData)}`
                  : "⏳ Awaiting Location Verification"}
              </span>
            </div>

            {activePopupData.locationVerified && activePopupData.coordinateSource ? (
              <div className="tfm-map-popup-source">{activePopupData.coordinateSource}</div>
            ) : !activePopupData.locationVerified ? (
              <div className="tfm-map-popup-source">
                Exact sitio/landmark coordinates are awaiting admin GPS verification; official fare above applies.
              </div>
            ) : null}
          </div>
        ) : (
          <div className="tfm-map-hint" data-testid="tfm_map_idle_hint">
            Tap any destination marker or pick a destination from the list to view official fares.
          </div>
        )}
      </div>

      <div className="tfm-map-caption">
        <span>Drag to pan · Scroll or +/− to zoom</span>
        <span>
          {mapStyle === "parchment"
            ? "MoryonGo Vector"
            : mapStyle === "night"
              ? "© CARTO · OSM"
              : "© Esri · OSM"}
        </span>
      </div>
    </div>
  );
};
