import React, { useState } from "react";
import { RideLogsPanel } from "../components/ride-logs/RideLogsPanel";
import { SavedDataSyncBanner } from "../components/SavedDataSyncBanner";
import { useMoryon } from "../context/MoryonContext";
import { formatDurationClock, formatPeso } from "../utils/geoMath";

export const SavedScreen: React.FC = () => {
  const {
    savedPlaces,
    deleteSavedPlace,
    mergedRoutes,
    savedRouteIds,
    toggleSaveRoute,
    savedRouteAliases,
    savedTrips,
    deleteSavedTrip,
    recentDestinations,
    clearRecentDestinations,
    prefs,
    updatePrefs,
    originPoint,
    planAndFocusTrip,
    startMapPinPicker,
    setHighlightedRouteId,
    clearTripPlan,
    setSelectedStop,
    navigateTab,
    setActiveModal,
    smartRideHistory,
    deleteSmartRideHistory,
    openSmartRideWizard,
    rideLogs,
    setReplayedTripId,
    setCamera,
    setFollowUserLocation
  } = useMoryon();

  const [subTab, setSubTab] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);

  const savedRoutes = mergedRoutes.filter((r) => savedRouteIds.includes(r.id));
  const homePl = savedPlaces.find((p) => (p.label || "").toLowerCase() === "home");
  const workPl = savedPlaces.find((p) => (p.label || "").toLowerCase() === "work");
  const recEnabled = prefs.recordRecentDestinations !== false;

  return (
    <>
      <header className="tab-header" style={{ padding: 0 }}>
        <div className="row-between" style={{ padding: "14px 16px" }}>
          <div>
            <h1>Saved</h1>
            <p className="body-sm">Places, routes, trips &amp; recent destinations</p>
          </div>
          {subTab === 0 && (
            <button
              className="filter-chip active"
              type="button"
              onClick={() => setActiveModal({ type: "add_place" })}
            >
              + Add place
            </button>
          )}
        </div>
        <div className="subtabs">
          <button
            className={`subtab${subTab === 0 ? " active" : ""}`}
            type="button"
            onClick={() => setSubTab(0)}
          >
            Places ({savedPlaces.length})
          </button>
          <button
            className={`subtab${subTab === 1 ? " active" : ""}`}
            type="button"
            onClick={() => setSubTab(1)}
          >
            Routes ({savedRoutes.length})
          </button>
          <button
            className={`subtab${subTab === 2 ? " active" : ""}`}
            type="button"
            onClick={() => setSubTab(2)}
          >
            Trips ({savedTrips.length})
          </button>
          <button
            className={`subtab${subTab === 3 ? " active" : ""}`}
            type="button"
            onClick={() => setSubTab(3)}
          >
            Recent ({recentDestinations.length})
          </button>
          <button
            className={`subtab${subTab === 4 ? " active" : ""}`}
            type="button"
            data-testid="saved_smart_rides_subtab"
            onClick={() => setSubTab(4)}
          >
            Smart Rides ({smartRideHistory.length})
          </button>
          <button
            className={`subtab${subTab === 5 ? " active" : ""}`}
            type="button"
            data-testid="saved_ride_logs_subtab"
            onClick={() => setSubTab(5)}
          >
            Ride Logs ({rideLogs.length})
          </button>
        </div>
      </header>

      <div className="scroll-body">
        {subTab === 0 && <SavedDataSyncBanner context="saved" />}
        {subTab === 0 && (
          <>
            <div className="stack-8">
              <div className="label-xs">PINNED SHORTCUTS</div>
              <div className="row">
                <button
                  className="moryon-card pad-14 grow"
                  type="button"
                  style={{ textAlign: "left", cursor: "pointer" }}
                  onClick={() => {
                    if (homePl) {
                      planAndFocusTrip(originPoint, {
                        name: homePl.label,
                        lat: homePl.lat,
                        lng: homePl.lng
                      });
                      navigateTab("map");
                    } else {
                      startMapPinPicker("Home");
                    }
                  }}
                >
                  <div className="title-sm">🏠 Home</div>
                  <div className="body-sm" style={{ color: homePl ? "var(--leaf)" : "var(--primary)" }}>
                    {homePl ? homePl.name : "Pin on map"}
                  </div>
                </button>
                <button
                  className="moryon-card pad-14 grow"
                  type="button"
                  style={{ textAlign: "left", cursor: "pointer" }}
                  onClick={() => {
                    if (workPl) {
                      planAndFocusTrip(originPoint, {
                        name: workPl.label,
                        lat: workPl.lat,
                        lng: workPl.lng
                      });
                      navigateTab("map");
                    } else {
                      startMapPinPicker("Work");
                    }
                  }}
                >
                  <div className="title-sm">💼 Work</div>
                  <div className="body-sm" style={{ color: workPl ? "var(--leaf)" : "var(--primary)" }}>
                    {workPl ? workPl.name : "Pin on map"}
                  </div>
                </button>
              </div>
            </div>

            {savedPlaces.length === 0 ? (
              <div className="moryon-card pad-14 stack-8" style={{ textAlign: "center", padding: "24px 18px" }}>
                <div className="title-md">No saved places yet</div>
                <p className="body-sm">Pin Home or Work on the map above, or tap + Add for one-tap trip planning.</p>
              </div>
            ) : (
              savedPlaces.map((pl) => (
                <div key={pl.id} className="moryon-card pad-14 row-between">
                  <div
                    className="grow"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      planAndFocusTrip(originPoint, { name: pl.label, lat: pl.lat, lng: pl.lng });
                      navigateTab("map");
                    }}
                  >
                    <div className="title-md">{pl.label}</div>
                    <div className="body-sm">{pl.name}</div>
                  </div>
                  <button
                    className="outline-btn danger"
                    type="button"
                    style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                    onClick={() => deleteSavedPlace(pl.id)}
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </>
        )}

        {subTab === 1 &&
          (savedRoutes.length === 0 ? (
            <div className="moryon-card pad-14 stack-8" style={{ textAlign: "center", padding: "28px 18px" }}>
              <div className="title-md">No saved routes yet</div>
              <p className="body-sm">
                Bookmark frequently ridden Jeepney, Tricycle &amp; Ferry lines from the Routes tab.
              </p>
            </div>
          ) : (
            savedRoutes.map((r) => {
              const alias = savedRouteAliases[r.id] || "";
              return (
                <div key={r.id} className="moryon-card pad-14 row-between" style={{ gap: 8 }}>
                  <div
                    className="row grow"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      clearTripPlan();
                      setSelectedStop(null);
                      setHighlightedRouteId(r.id);
                      navigateTab("map");
                    }}
                  >
                    <span className="route-pill" style={{ background: r.color }}>
                      {r.code}
                    </span>
                    <div className="grow">
                      <div className="title-sm">{alias || r.name}</div>
                      <div className="body-sm">
                        {alias ? `${r.name} · ` : ""}
                        {r.distanceKm.toFixed(1)} km · Tap to view on map
                      </div>
                    </div>
                  </div>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
                    title="Rename"
                    onClick={() =>
                      setActiveModal({ type: "rename_route", routeId: r.id, currentAlias: alias })
                    }
                  >
                    ✎
                  </button>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                    onClick={() => toggleSaveRoute(r.id)}
                  >
                    ★
                  </button>
                </div>
              );
            })
          ))}

        {subTab === 2 &&
          (savedTrips.length === 0 ? (
            <div className="moryon-card pad-14 stack-8" style={{ textAlign: "center", padding: "28px 18px" }}>
              <div className="title-md">No saved trips yet</div>
              <p className="body-sm">Plan a trip on the Map tab and tap Save trip to keep it here.</p>
            </div>
          ) : (
            savedTrips.map((t) => (
              <div key={t.id} className="moryon-card pad-14 row-between" style={{ gap: 8 }}>
                <div
                  className="grow"
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    planAndFocusTrip(t.from, t.to);
                    navigateTab("map");
                  }}
                >
                  <div className="title-sm">{t.title}</div>
                  <div className="body-sm">
                    {Math.round(t.totalMinutes)} min ·{" "}
                    {t.observedFare ? formatPeso(t.observedFare) : "Fare unlisted"}
                  </div>
                </div>
                <button
                  className="outline-btn"
                  type="button"
                  style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
                  title="Rename"
                  onClick={() =>
                    setActiveModal({ type: "rename_trip", tripId: t.id, currentTitle: t.title })
                  }
                >
                  ✎
                </button>
                <button
                  className="outline-btn danger"
                  type="button"
                  style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                  onClick={() => deleteSavedTrip(t.id)}
                >
                  Remove
                </button>
              </div>
            ))
          ))}

        {subTab === 3 && (
          <>
            <div className="moryon-card pad-14 stack-8">
              <div className="row-between">
                <div className="grow">
                  <div className="title-sm">Record recent destinations</div>
                  <div className="body-sm">
                    Private to this device. Logs planned destinations only — never passive GPS.
                  </div>
                </div>
                <button
                  className={`switch${recEnabled ? " on" : ""}`}
                  type="button"
                  aria-label="Record recent destinations"
                  onClick={() => updatePrefs({ recordRecentDestinations: !recEnabled })}
                />
              </div>
              {recentDestinations.length > 0 && (
                <div style={{ textAlign: "right" }}>
                  <button
                    className="outline-btn danger"
                    type="button"
                    style={{ width: "auto", minHeight: 34, padding: "0 12px" }}
                    onClick={clearRecentDestinations}
                  >
                    Clear all history
                  </button>
                </div>
              )}
            </div>

            {recentDestinations.length === 0 ? (
              <div className="moryon-card pad-14 stack-8" style={{ textAlign: "center", padding: "24px 18px" }}>
                <div className="title-md">No recent destinations</div>
                <p className="body-sm">
                  {recEnabled
                    ? "Destinations you plan on the Map appear here for one-tap repeat planning."
                    : "Recent destination history is currently paused."}
                </p>
              </div>
            ) : (
              recentDestinations.map((d) => (
                <div key={d.id} className="moryon-card pad-14 row-between" style={{ gap: 8 }}>
                  <div
                    className="grow"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      planAndFocusTrip(originPoint, { name: d.name, lat: d.lat, lng: d.lng });
                      navigateTab("map");
                    }}
                  >
                    <div className="title-sm">{d.name}</div>
                    <div className="body-sm">
                      {d.municipality || "Marinduque"} ·{" "}
                      {d.searchCount > 1 ? `${d.searchCount} trips planned` : "Tap to plan again"}
                    </div>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {subTab === 4 && (
          <>
            <div className="moryon-card pad-14 row-between" style={{ gap: 8 }}>
              <div className="grow">
                <div className="title-sm">Smart Ride History (Private to this device)</div>
                <div className="body-sm">
                  Saved passenger GPS rides with approved fare snapshot and arrival telemetry.
                </div>
              </div>
              <button
                type="button"
                className="crimson-btn"
                style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                onClick={() => openSmartRideWizard()}
              >
                + Smart Ride
              </button>
            </div>

            {smartRideHistory.length === 0 ? (
              <div
                className="moryon-card pad-14 stack-8"
                style={{ textAlign: "center", padding: "26px 18px" }}
              >
                <div className="title-md">No Smart Rides recorded yet</div>
                <p className="body-sm">
                  Start SMART RIDE TRACKING from the Map or More tab to record GPS distance,
                  automatic arrival, and official fare.
                </p>
              </div>
            ) : (
              smartRideHistory.map((h) => (
                <div
                  key={h.id}
                  className="moryon-card pad-14 stack-8"
                  data-testid={`smart_ride_history_${h.id}`}
                >
                  <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span className={`mode-badge ${h.vehicleType}`}>
                        {h.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
                      </span>
                      <span
                        className={`status-pill ${
                          h.completionStatus === "completed"
                            ? "active"
                            : h.completionStatus === "manually_ended"
                              ? "draft"
                              : "stale"
                        }`}
                      >
                        {h.completionStatus.replace(/_/g, " ").toUpperCase()}
                      </span>
                    </div>
                    <strong
                      className={h.fareCalculation.available ? undefined : "hud-fare-unavailable"}
                      style={h.fareCalculation.available ? { color: "var(--leaf)" } : undefined}
                    >
                      {h.fareCalculation.available && h.fareCalculation.finalFarePhp !== null
                        ? formatPeso(h.fareCalculation.finalFarePhp)
                        : "Fare Unavailable"}
                    </strong>
                  </div>

                  <div>
                    <div className="title-sm">
                      {h.originName} → {h.destinationName}
                    </div>
                    <div className="body-sm">
                      {h.destinationMunicipality} · {h.distanceKm.toFixed(2)} km ·{" "}
                      {formatDurationClock(h.durationSec)} ·{" "}
                      {h.passengerType === "discounted" ? "Student/Senior/PWD" : "Regular"}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {h.manilaTimestamp}
                      {h.fareCalculation.ruleSnapshot
                        ? ` · ${h.fareCalculation.ruleSnapshot.title} v${h.fareCalculation.ruleSnapshot.version}`
                        : ""}
                      {h.gapCount > 0 ? ` · ${h.gapCount} GPS gap(s)` : ""}
                    </div>
                  </div>

                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
                      onClick={() => setActiveModal({ type: "smart_ride_completion", record: h })}
                    >
                      Details &amp; Receipt
                    </button>
                    {h.sampledPath.length >= 2 && (
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
                        onClick={() => {
                          setFollowUserLocation(false);
                          setReplayedTripId(h.sessionId);
                          navigateTab("map");
                          setCamera((c) => ({
                            lat: h.destinationLat,
                            lng: h.destinationLng,
                            zoom: Math.max(c.zoom, 14.8)
                          }));
                        }}
                      >
                        🗺️ Trail
                      </button>
                    )}
                    <button
                      type="button"
                      className="outline-btn danger"
                      style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
                      onClick={() => deleteSmartRideHistory(h.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {subTab === 5 && <RideLogsPanel />}
      </div>
    </>
  );
};
