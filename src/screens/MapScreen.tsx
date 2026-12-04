import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { MarinduqueMapCanvas } from "../components/map/MarinduqueMapCanvas";
import {
  MAP_LAYER_DEFS,
  audienceLabel,
  getMapBaseStyleDef,
  getPlaceCategoryDef,
  modeLabel,
  placeStatusLabel
} from "../constants/marinduque";
import { useMoryon } from "../context/MoryonContext";
import { buildBilingualNavStep, formatShareableTripSteps, latestDriverFare } from "../engines/tripPlanner";
import {
  applyFareType,
  formatDurationClock,
  formatPeso,
  getGreeting,
  searchAllMarinduque
} from "../utils/geoMath";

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
    mergedPlaces,
    buildings,
    filteredBuildings,
    envFeatures,
    fareReports,
    savedPlaces,
    driverProfile,
    mapLayers,
    satelliteLabelsEnabled,
    tileHealth,
    retryNetworkTiles,
    mapSearch,
    setMapSearch,
    selectedStop,
    setSelectedStop,
    selectedPlace,
    setSelectedPlace,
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
    toggleLiveSharing,
    stopLiveMeter,
    followUserLocation,
    setFollowUserLocation,
    replayedTripId,
    setReplayedTripId,
    recordedGpsTrips,
    trackingHistory,
    userLocation,
    userLiveTelemetry,
    locateUserOnMap,
    stopLocateWatch,
    setActiveModal,
    navigateTab,
    openSubScreen,
    addSavedPlace,
    shareTextOrCopy,
    showToast
  } = useMoryon();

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

  const unifiedHits = useMemo(() => {
    if (!mapSearch.trim()) return [];
    return searchAllMarinduque({
      query: mapSearch,
      mergedPlaces,
      stops,
      municipalities,
      buildings,
      envFeatures
    });
  }, [mapSearch, mergedPlaces, stops, municipalities, buildings, envFeatures]);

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

  const highlighted = highlightedRouteId
    ? mergedRoutes.find((r) => r.id === highlightedRouteId) || null
    : null;

  const weatherStr =
    weather.tempC !== null
      ? `${Math.round(weather.tempC)}°C · ${weather.condition || "Clear"}`
      : "Marinduque commute";
  const layerTag = getMapBaseStyleDef(prefs.mapStyle).tag;
  const styleDef = getMapBaseStyleDef(prefs.mapStyle);
  const attrText =
    prefs.mapStyle === "satellite" && satelliteLabelsEnabled
      ? `${styleDef.attribution} · Labels © Esri`
      : styleDef.attribution;
  const activeOptionalCount = MAP_LAYER_DEFS.filter((d) => d.optional && mapLayers[d.id]).length;

  const replayedTrip = replayedTripId
    ? recordedGpsTrips.find((t) => t.id === replayedTripId) ||
      trackingHistory.find((h) => h.sessionId === replayedTripId) ||
      null
    : null;

  const renderBottomCard = () => {
    if (isPickingOnMap) {
      return (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-sm">{fil ? "Itapat ang pin sa lokasyon" : "Move map to pick destination"}</div>
          <div className="body-sm">
            {camera.lat.toFixed(5)}°, {camera.lng.toFixed(5)}°
          </div>
          <div className="row">
            <button className="outline-btn" type="button" onClick={cancelMapPinPicker}>
              Cancel
            </button>
            <button className="crimson-btn" type="button" onClick={confirmMapPinPick}>
              Confirm Pin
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
      const fareLabel = activePlan.totalFare ? formatPeso(activePlan.totalFare) : "Ask driver";
      const hasNextRide = activePlan.legs.slice(idx + 1).some((l) => l.type !== "walk");
      const nav = buildBilingualNavStep(leg, hasNextRide);

      return (
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <span className="mode-badge tricycle">
              {fil ? `HAKBANG ${idx + 1} SA ${activePlan.legs.length}` : `STEP ${idx + 1} OF ${activePlan.legs.length}`}
            </span>
            <span className="body-sm">
              {Math.round(activePlan.totalMinutes)} min · {fareLabel}
            </span>
            <button
              type="button"
              style={{ border: "none", background: "transparent", color: "var(--ink-soft)", fontSize: "1.05rem", cursor: "pointer" }}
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
      const fareLabel = activePlan.totalFare ? formatPeso(activePlan.totalFare) : "Ask driver";
      return (
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="grow">
              <div className="title-sm">
                {activePlan.fromName} → {activePlan.toName}
              </div>
              <div className="body-sm">
                {Math.round(activePlan.totalMinutes)} min · {activePlan.totalDistanceKm.toFixed(1)} km ·{" "}
                {activePlan.transfers} transfer{activePlan.transfers === 1 ? "" : "s"}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontWeight: 800, color: "var(--primary)" }}>{fareLabel}</div>
              <div className="label-xs">
                {activePlan.fareType === "discounted" ? "20% off" : modeLabel(activePlan.primaryMode)}
              </div>
            </div>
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
                    {l.fare ? formatPeso(l.fare) : "Ask driver"}
                  </strong>
                </div>
              )
            )}
          </div>

          <div className="row">
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40 }}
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
              style={{ minHeight: 40 }}
              onClick={() => {
                if (destinationPoint) planAndFocusTrip(destinationPoint, originPoint);
              }}
            >
              ⇅ Swap
            </button>
            <button className="outline-btn" type="button" style={{ minHeight: 40 }} onClick={saveActiveTrip}>
              ★ Save
            </button>
            <button className="outline-btn" type="button" style={{ minHeight: 40 }} onClick={clearTripPlan}>
              ✕
            </button>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              className="crimson-btn grow"
              type="button"
              style={{ minHeight: 44 }}
              onClick={startTurnByTurnNavigation}
            >
              {fil ? "Simulan ang Biyahe" : "Start Trip"}
            </button>
            <button
              className="outline-btn"
              type="button"
              style={{ width: "auto", minHeight: 44, padding: "0 14px" }}
              onClick={() => setActiveModal({ type: "live_meter_setup" })}
            >
              📡 Live GPS
            </button>
          </div>
        </div>
      );
    }

    if (highlighted) {
      const f = latestDriverFare(fareReports, highlighted.id, highlighted.mode);
      const amt = f ? applyFareType(f.fareRegular, prefs.fareType) : null;
      return (
        <div className="moryon-card pad-14 stack-8">
          <div className="row-between">
            <div className="row">
              <span className="route-pill" style={{ background: highlighted.color }}>
                {highlighted.code}
              </span>
              <span className={`mode-badge ${highlighted.mode}`}>{modeLabel(highlighted.mode)}</span>
            </div>
            <button
              type="button"
              style={{ border: "none", background: "transparent", color: "var(--ink-soft)", fontSize: "1.1rem", cursor: "pointer" }}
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
              <span className="ask-chip">Ask driver</span>
            )}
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
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="grow">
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
              style={{ border: "none", background: "transparent", color: "var(--ink-soft)", fontSize: "1.1rem", cursor: "pointer" }}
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
          </div>
        </div>
      );
    }

    if (selectedPlace) {
      const pl = selectedPlace;
      const cat = getPlaceCategoryDef(pl.category);
      const isVerified = pl.verificationStatus === "verified";
      return (
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                <span className="label-xs" style={{ color: cat.color }}>
                  {cat.icon} {fil ? cat.titleFil : cat.titleEn}
                </span>
                <span className={`status-pill ${isVerified ? "verified" : "draft"}`}>
                  {placeStatusLabel(pl.verificationStatus)}
                </span>
              </div>
              <div className="title-md">{pl.name}</div>
              <div className="body-sm">{pl.address || `${pl.municipality || "Marinduque"}, Marinduque`}</div>
            </div>
            <button
              type="button"
              style={{ border: "none", background: "transparent", color: "var(--ink-soft)", fontSize: "1.1rem", cursor: "pointer" }}
              onClick={() => setSelectedPlace(null)}
            >
              ✕
            </button>
          </div>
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
              style={{ minHeight: 40, width: "auto", padding: "0 11px" }}
              onClick={() => setCamera((c) => ({ lat: pl.lat, lng: pl.lng, zoom: Math.max(c.zoom, 15.6) }))}
            >
              {fil ? "I-zoom" : "View"}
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
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="grow">
              <div className="title-md">{selectedStop.name}</div>
              <div className="body-sm">
                {selectedStop.barangay || "Marinduque"} · {serving.length} Jeepney route
                {serving.length === 1 ? "" : "s"}
              </div>
            </div>
            <button
              type="button"
              style={{ border: "none", background: "transparent", color: "var(--ink-soft)", fontSize: "1.1rem", cursor: "pointer" }}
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

    if (!isMapFullscreen) {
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
      <MarinduqueMapCanvas />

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
              title="Profile & More"
              aria-label="Profile"
              onClick={() => navigateTab("more")}
            >
              {driverProfile ? driverProfile.driverName.slice(0, 1).toUpperCase() : "M"}
            </button>
          </div>

          <div className="map-search-bar">
            <span style={{ color: "var(--ink-soft)" }}>🔍</span>
            <input
              type="search"
              placeholder={fil ? "Maghanap ng lugar o bayan" : "Search places, landmarks, or towns"}
              value={mapSearch}
              onChange={(e) => setMapSearch(e.target.value)}
            />
            {mapSearch ? (
              <button
                type="button"
                style={{ border: "none", background: "transparent", color: "var(--ink-soft)", cursor: "pointer" }}
                onClick={() => setMapSearch("")}
              >
                ✕
              </button>
            ) : (
              <span className="layer-tag">{layerTag}</span>
            )}
          </div>

          {mapSearch.trim() !== "" && (
            <div className="search-dropdown">
              {unifiedHits.length > 0 ? (
                unifiedHits.map((h) => (
                  <button
                    key={h.id}
                    className="search-hit"
                    type="button"
                    onClick={() => {
                      setMapSearch("");
                      if (h.kind === "category" && h.categoryKey) {
                        const layerDef = MAP_LAYER_DEFS.find((d) => d.categoryKey === h.categoryKey);
                        setActiveModal({ type: "places_directory" });
                        if (layerDef) showToast(`Showing ${h.title}`);
                      } else if (h.kind === "place" && h.place) {
                        setSelectedPlace(h.place);
                        setSelectedStop(null);
                        setSelectedBuilding(null);
                        setHighlightedRouteId(null);
                        setCamera((c) => ({
                          lat: h.place!.lat,
                          lng: h.place!.lng,
                          zoom: Math.max(c.zoom, 15.2)
                        }));
                      } else if (h.kind === "building" && h.building) {
                        setSelectedBuilding(h.building);
                        setSelectedStop(null);
                        setSelectedPlace(null);
                        setCamera((c) => ({
                          lat: h.building!.centerLat,
                          lng: h.building!.centerLng,
                          zoom: Math.max(c.zoom, 16.4)
                        }));
                      } else if (h.stop) {
                        setSelectedStop(h.stop);
                        setSelectedPlace(null);
                        setSelectedBuilding(null);
                        setHighlightedRouteId(null);
                        setCamera((c) => ({
                          lat: h.stop!.lat,
                          lng: h.stop!.lng,
                          zoom: Math.max(c.zoom, 14.0)
                        }));
                      } else if (typeof h.lat === "number" && typeof h.lng === "number") {
                        setCamera({
                          lat: h.lat,
                          lng: h.lng,
                          zoom: h.kind === "municipality" ? 12.6 : 14.4
                        });
                        showToast(h.title);
                      }
                    }}
                  >
                    <span>{h.icon || "📍"}</span>
                    <div className="grow">
                      <div className="title-sm">{h.title}</div>
                      <div className="body-sm">{h.subtitle}</div>
                    </div>
                  </button>
                ))
              ) : (
                <div className="pad-12 stack-8">
                  <div className="title-sm">{fil ? "Walang nahanap na lugar" : "No matching Marinduque places found"}</div>
                  <div className="body-sm">
                    {fil
                      ? "Subukan ang pangalan ng bayan (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz), kategorya (hospital, school, market), o i-load ang OSM Places."
                      : "Try a municipality (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz), category (hospital, school, market), or load live OSM places."}
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      className="outline-btn"
                      type="button"
                      style={{ minHeight: 36 }}
                      onClick={() => loadOsmPlaces(camera.lat, camera.lng, true)}
                    >
                      {isLoadingPlaces ? "Loading OSM…" : "Load OSM Places"}
                    </button>
                    <button
                      className="crimson-btn"
                      type="button"
                      style={{ minHeight: 36 }}
                      onClick={() => {
                        setMapSearch("");
                        setActiveModal({ type: "places_directory" });
                      }}
                    >
                      Places Directory
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="quick-pills-row">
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
                  setCamera((c) => ({ lat: s.lat, lng: s.lng, zoom: Math.max(c.zoom, 13.4) }));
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
                    🏢 {filteredBuildings.length} OpenStreetMap 3D buildings · Tap any building to inspect
                  </span>
                )}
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
        <button
          className={`meter-fab${liveMeter.status !== "idle" ? " active" : ""}`}
          type="button"
          title="Live GPS Digital Fare Meter"
          aria-label="Live GPS Digital Fare Meter"
          onClick={() => {
            if (liveMeter.status === "idle") setActiveModal({ type: "live_meter_setup" });
            else locateUserOnMap();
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
          title={userLiveTelemetry.watching ? "Live Walking GPS active (tap to center)" : "Track my live GPS"}
          aria-label="My location"
          style={
            userLiveTelemetry.watching
              ? followUserLocation
                ? { background: "#0d9488", color: "#ffffff", borderColor: "#0d9488" }
                : { borderColor: "#0d9488", color: "#0d9488" }
              : undefined
          }
          onClick={locateUserOnMap}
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
        {pendingSessionCheckpoint && liveMeter.status === "idle" && (
          <div className="meter-hud-card row-between" style={{ marginBottom: 8, borderColor: "#d97706" }}>
            <div className="grow">
              <div className="label-xs" style={{ color: "#d97706" }}>
                INTERRUPTED LIVE GPS SESSION ({pendingSessionCheckpoint.tripCode || "MRQ"})
              </div>
              <div className="body-sm">
                {((pendingSessionCheckpoint.distanceMeters || 0) / 1000).toFixed(2)} km ·{" "}
                {formatDurationClock(pendingSessionCheckpoint.elapsedSec || 0)} · Resume without duplicating?
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button
                className="outline-btn"
                type="button"
                style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                onClick={discardInterruptedSession}
              >
                End
              </button>
              <button
                className="crimson-btn"
                type="button"
                style={{ width: "auto", minHeight: 34, padding: "0 12px", background: "#0d9488" }}
                onClick={restoreInterruptedSession}
              >
                Resume
              </button>
            </div>
          </div>
        )}

        {liveMeter.status !== "idle" && (
          <div className="meter-hud-card stack-8" style={{ marginBottom: 8 }}>
            <div className="row-between">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span
                  className={`status-pill ${
                    liveMeter.status === "tracking"
                      ? "active"
                      : liveMeter.status === "stale" || liveMeter.status === "disconnected"
                        ? "stale"
                        : "draft"
                  }`}
                >
                  {liveMeter.status.toUpperCase()}
                </span>
                <span className={`mode-badge ${liveMeter.mode}`}>{modeLabel(liveMeter.mode)}</span>
                <span
                  className="label-xs"
                  style={{ color: liveMeter.shareBeacon ? "#0d9488" : "var(--ink-soft)" }}
                >
                  {liveMeter.shareBeacon ? `SHARING · ${audienceLabel(liveMeter.allowedAudience)}` : "PRIVATE"}
                </span>
              </div>
              <span className="body-sm">
                {formatDurationClock(liveMeter.elapsedSec)} ·{" "}
                {typeof liveMeter.accuracyM === "number" ? `±${liveMeter.accuracyM}m` : "Acc N/A"}
              </span>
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
                <div className="label-xs">SPEED</div>
                <div className="meter-metric-val">
                  {typeof liveMeter.speedKmh === "number" ? `${Math.round(liveMeter.speedKmh)} km/h` : "N/A"}
                </div>
              </div>
            </div>

            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              Start{" "}
              {liveMeter.startedAtMs
                ? new Date(liveMeter.startedAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "—"}
              {" · Last fix "}
              {liveMeter.lastFixMs
                ? new Date(liveMeter.lastFixMs).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit"
                  })
                : "Acquiring…"}
              {typeof liveMeter.heading === "number" ? ` · ${Math.round(liveMeter.heading)}°` : " · Heading N/A"}
              {` · ${liveMeter.syncWritesCount} syncs`}
              {liveMeter.queuedOfflineUpdates ? ` (${liveMeter.queuedOfflineUpdates} queued offline)` : ""}
            </div>

            {liveMeter.error ? (
              <div className="body-sm" style={{ color: "var(--primary)" }}>
                {liveMeter.error}
              </div>
            ) : null}

            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {liveMeter.status === "paused" ? (
                <button className="outline-btn grow" type="button" style={{ minHeight: 36 }} onClick={resumeLiveMeter}>
                  ▶ Resume
                </button>
              ) : (
                <button className="outline-btn grow" type="button" style={{ minHeight: 36 }} onClick={pauseLiveMeter}>
                  ⏸ Pause
                </button>
              )}
              <button
                className="outline-btn grow"
                type="button"
                style={{
                  minHeight: 36,
                  borderColor: liveMeter.shareBeacon ? "#0d9488" : "var(--line)",
                  color: liveMeter.shareBeacon ? "#0d9488" : "var(--ink)"
                }}
                onClick={() => toggleLiveSharing(!liveMeter.shareBeacon)}
              >
                {liveMeter.shareBeacon ? "🚫 Stop Sharing" : "📡 Share Location"}
              </button>
              <button
                className="outline-btn"
                type="button"
                style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
                onClick={() => {
                  setFollowUserLocation(true);
                  setCamera((c) => ({ ...c, lat: userLocation.lat, lng: userLocation.lng, zoom: Math.max(c.zoom, 14) }));
                }}
              >
                {followUserLocation ? "◎ Following" : "◎ Center"}
              </button>
              <button
                className="crimson-btn"
                type="button"
                style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                onClick={() => stopLiveMeter(true)}
              >
                ■ End Journey
              </button>
            </div>
          </div>
        )}

        {liveMeter.status === "idle" && userLiveTelemetry.watching && (
          <div className="meter-hud-card stack-8" style={{ marginBottom: 8 }}>
            <div className="row-between">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="status-pill active">
                  {userLiveTelemetry.lastFixMs > 0
                    ? fil
                      ? "LIVE WALKING GPS"
                      : "LIVE WALKING GPS"
                    : fil
                      ? "KINUKUHA ANG GPS…"
                      : "ACQUIRING GPS…"}
                </span>
                <span className="body-sm">
                  {typeof userLiveTelemetry.accuracyM === "number" ? `±${userLiveTelemetry.accuracyM}m` : "Searching"}
                  {typeof userLiveTelemetry.speedKmh === "number"
                    ? ` · ${userLiveTelemetry.speedKmh.toFixed(1)} km/h`
                    : ""}
                </span>
              </div>
              <span className="title-sm" style={{ color: "#0d9488" }}>
                {userLiveTelemetry.distanceMeters >= 1000
                  ? `${(userLiveTelemetry.distanceMeters / 1000).toFixed(2)} km`
                  : `${Math.round(userLiveTelemetry.distanceMeters)} m`}
              </span>
            </div>
            {userLiveTelemetry.error ? (
              <div className="body-sm" style={{ color: "var(--primary)" }}>
                {userLiveTelemetry.error}
              </div>
            ) : null}
            <div className="row" style={{ gap: 6 }}>
              <button
                className="outline-btn grow"
                type="button"
                style={{ minHeight: 34 }}
                onClick={locateUserOnMap}
              >
                {followUserLocation ? "◎ Following" : "◎ Center"}
              </button>
              <button
                className="outline-btn"
                type="button"
                style={{ width: "auto", minHeight: 34, padding: "0 12px" }}
                onClick={stopLocateWatch}
              >
                {fil ? "Itigil" : "Stop GPS"}
              </button>
            </div>
          </div>
        )}

        {liveMeter.status === "idle" && replayedTrip && (
          <div className="meter-hud-card row-between" style={{ marginBottom: 8 }}>
            <div className="grow">
              <div className="label-xs" style={{ color: "#0d9488" }}>
                RECORDED GPS TRAIL REPLAY
              </div>
              <div className="title-sm">
                {"originLabel" in replayedTrip ? replayedTrip.originLabel : replayedTrip.originName} →{" "}
                {"destinationLabel" in replayedTrip ? replayedTrip.destinationLabel : replayedTrip.destinationName}
              </div>
              <div className="body-sm">
                {Number(replayedTrip.distanceKm || 0).toFixed(2)} km · {formatPeso(replayedTrip.farePhp || 0)} ·{" "}
                {"points" in replayedTrip ? replayedTrip.points.length : replayedTrip.sampledPath.length} GPS pts
              </div>
            </div>
            <button
              className="outline-btn"
              type="button"
              style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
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
