import React, { useMemo, useState } from "react";
import { MUNI_CENTERS, modeLabel } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { SavedDataSyncBanner } from "../SavedDataSyncBanner";
import {
  computeRideLogStats,
  filterAndSortRideLogs,
  formatRideLogsCsv,
  rideLogFareStatusLabel,
  rideLogSourceLabel
} from "../../services/rideLogService";
import type { TransportMode } from "../../types/moryon";
import type { RideLogEntry, RideLogFilter } from "../../types/rideLog";
import { formatDurationClock, formatPeso } from "../../utils/geoMath";

export const RideLogsPanel: React.FC = () => {
  const {
    rideLogs,
    mergedRoutes,
    prefs,
    userLiveTelemetry,
    addRideLog,
    updateRideLogNotes,
    deleteRideLog,
    clearRideLogs,
    setReplayedTripId,
    setHighlightedRouteId,
    clearTripPlan,
    setSelectedStop,
    navigateTab,
    setCamera,
    setFollowUserLocation,
    setActiveModal,
    shareTextOrCopy,
    showToast
  } = useMoryon();

  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | TransportMode>("all");
  const [sortBy, setSortBy] = useState<NonNullable<RideLogFilter["sortBy"]>>("newest");
  const [showAddForm, setShowAddForm] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Edit state for expanded log
  const [editFareInput, setEditFareInput] = useState<string>("");
  const [editNotesInput, setEditNotesInput] = useState<string>("");

  // Manual "Log Ride" form state (never pre-populated with fake distances, durations, or fares)
  const [formVehicle, setFormVehicle] = useState<TransportMode>("jeepney");
  const [formRouteId, setFormRouteId] = useState<string>("");
  const [formOrigin, setFormOrigin] = useState<string>(
    () => (userLiveTelemetry.hasRealFix && userLiveTelemetry.areaContext?.label ? userLiveTelemetry.areaContext.label : "")
  );
  const [formDestination, setFormDestination] = useState<string>("");
  const [formMuni, setFormMuni] = useState<string>(
    () => (userLiveTelemetry.hasRealFix && userLiveTelemetry.areaContext?.municipality ? userLiveTelemetry.areaContext.municipality : "Boac")
  );
  const [formDistanceKm, setFormDistanceKm] = useState<string>("");
  const [formDurationMin, setFormDurationMin] = useState<string>("");
  const [formFarePhp, setFormFarePhp] = useState<string>("");
  const [formPassengerType, setFormPassengerType] = useState<"regular" | "discounted">(
    prefs.fareType === "discounted" ? "discounted" : "regular"
  );
  const [formNotes, setFormNotes] = useState<string>("");

  const stats = useMemo(() => computeRideLogStats(rideLogs), [rideLogs]);

  const filteredLogs = useMemo(
    () =>
      filterAndSortRideLogs(rideLogs, {
        mode: modeFilter,
        query,
        sortBy
      }),
    [rideLogs, modeFilter, query, sortBy]
  );

  const handleToggleExpand = (entry: RideLogEntry) => {
    if (expandedId === entry.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(entry.id);
    setEditFareInput(entry.farePhp !== null ? entry.farePhp.toFixed(2) : "");
    setEditNotesInput(entry.notes || "");
  };

  const handleSelectRouteInForm = (routeId: string) => {
    setFormRouteId(routeId);
    const r = mergedRoutes.find((item) => item.id === routeId);
    if (!r) return;
    setFormVehicle(r.mode);
    if (r.origin) setFormOrigin(r.origin);
    if (r.destination) setFormDestination(r.destination);
    if (r.municipality) setFormMuni(r.municipality);
    if (typeof r.distanceKm === "number" && r.distanceKm > 0) {
      setFormDistanceKm(r.distanceKm.toFixed(1));
    }
    if (typeof r.fareRegular === "number" && r.fareRegular > 0) {
      const f = formPassengerType === "discounted" ? r.fareRegular * 0.8 : r.fareRegular;
      setFormFarePhp(f.toFixed(2));
    }
  };

  const handleSubmitManualLog = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOrigin = formOrigin.trim();
    const cleanDest = formDestination.trim();
    if (!cleanOrigin || !cleanDest) {
      showToast("Please enter both origin and destination");
      return;
    }
    const distNum = Math.max(0, Number(formDistanceKm) || 0);
    const durSec = Math.max(0, Math.round((Number(formDurationMin) || 0) * 60));
    const parsedFare = formFarePhp.trim() === "" ? null : Number(formFarePhp);
    const farePhp =
      parsedFare !== null && Number.isFinite(parsedFare) && parsedFare >= 0
        ? Math.round(parsedFare * 100) / 100
        : null;

    const selectedRoute = formRouteId
      ? mergedRoutes.find((r) => r.id === formRouteId) || null
      : null;

    addRideLog({
      source: "manual",
      vehicleType: formVehicle,
      passengerType: formPassengerType,
      originName: cleanOrigin,
      destinationName: cleanDest,
      destinationMunicipality: formMuni,
      routeId: selectedRoute?.id ?? null,
      routeCode: selectedRoute?.code ?? null,
      routeName: selectedRoute?.name ?? `${cleanOrigin} → ${cleanDest}`,
      distanceKm: distNum,
      durationSec: durSec,
      farePhp,
      fareStatus: farePhp !== null ? "user_paid" : "unavailable",
      fareBasisLabel: farePhp !== null ? "Manual fare entry" : "Fare not recorded",
      completionStatus: "completed",
      notes: formNotes.trim() || undefined
    });

    setFormDestination("");
    setFormDistanceKm("");
    setFormDurationMin("");
    setFormFarePhp("");
    setFormNotes("");
    setFormRouteId("");
    setShowAddForm(false);
  };

  const handleViewRouteOrTrail = (entry: RideLogEntry) => {
    if (entry.sampledPath.length >= 2) {
      setFollowUserLocation(false);
      setReplayedTripId(entry.id);
      navigateTab("map");
      if (typeof entry.destinationLat === "number" && typeof entry.destinationLng === "number") {
        setCamera((c) => ({
          lat: entry.destinationLat!,
          lng: entry.destinationLng!,
          zoom: Math.max(c.zoom, 14.5)
        }));
      }
      return;
    }
    if (entry.routeId) {
      clearTripPlan();
      setSelectedStop(null);
      setHighlightedRouteId(entry.routeId);
      navigateTab("map");
      return;
    }
    if (typeof entry.destinationLat === "number" && typeof entry.destinationLng === "number") {
      setFollowUserLocation(false);
      navigateTab("map");
      setCamera((c) => ({
        lat: entry.destinationLat!,
        lng: entry.destinationLng!,
        zoom: Math.max(c.zoom, 14.5)
      }));
    }
  };

  return (
    <div className="stack-10" data-testid="ride_logs_panel">
      <SavedDataSyncBanner context="ride_logs" />
      {/* Summary Header & Metrics */}
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div className="grow">
            <div className="title-sm">📒 Ride Logs</div>
            <div className="body-sm">
              Saved trips, routes taken, and historical fares. Kept on this device for offline use and synced to your Google account when you sign in.
            </div>
          </div>
          <button
            type="button"
            className="crimson-btn"
            data-testid="ride_logs_add_btn"
            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
            onClick={() => setShowAddForm((v) => !v)}
          >
            {showAddForm ? "Close" : "+ Log Ride"}
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 8
          }}
        >
          <div
            style={{
              background: "var(--surface-2)",
              borderRadius: 12,
              padding: "10px 10px",
              border: "1px solid var(--line)"
            }}
          >
            <div className="label-xs">TOTAL RIDES</div>
            <div
              data-testid="ride_logs_stat_count"
              style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--ink)" }}
            >
              {stats.totalRides}
            </div>
          </div>
          <div
            style={{
              background: "var(--surface-2)",
              borderRadius: 12,
              padding: "10px 10px",
              border: "1px solid var(--line)"
            }}
          >
            <div className="label-xs">DISTANCE</div>
            <div
              data-testid="ride_logs_stat_distance"
              style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--ink)" }}
            >
              {stats.totalDistanceKm.toFixed(1)} km
            </div>
          </div>
          <div
            style={{
              background: "var(--surface-2)",
              borderRadius: 12,
              padding: "10px 10px",
              border: "1px solid var(--line)"
            }}
          >
            <div className="label-xs">TOTAL FARES</div>
            <div
              data-testid="ride_logs_stat_fare"
              style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--leaf)" }}
            >
              {formatPeso(stats.totalFarePhp)}
            </div>
          </div>
        </div>

        {stats.averageFarePhp !== null && (
          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Average recorded fare: <strong>{formatPeso(stats.averageFarePhp)}</strong> · Jeepney{" "}
            {stats.byMode.jeepney} · Tricycle {stats.byMode.tricycle} · Ferry {stats.byMode.ferry}
          </div>
        )}
      </div>

      {/* Inline Manual Log Entry Form */}
      {showAddForm && (
        <form
          className="moryon-card pad-14 stack-10"
          data-testid="ride_logs_manual_form"
          onSubmit={handleSubmitManualLog}
          style={{ border: "1.5px solid var(--primary)" }}
        >
          <div className="title-sm">Log a Completed Ride</div>

          <div className="stack-4">
            <label className="label-xs" htmlFor="rl_route_select">
              ROUTE TAKEN (OPTIONAL)
            </label>
            <select
              id="rl_route_select"
              className="field-select"
              value={formRouteId}
              onChange={(e) => handleSelectRouteInForm(e.target.value)}
            >
              <option value="">Custom trip / specify stops below</option>
              {mergedRoutes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} · {r.name} ({r.mode})
                </option>
              ))}
            </select>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <div className="label-xs">VEHICLE MODE</div>
              <div className="pref-pill-group">
                {(["jeepney", "tricycle", "ferry"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`pref-pill${formVehicle === m ? " active" : ""}`}
                    onClick={() => setFormVehicle(m)}
                  >
                    {modeLabel(m)}
                  </button>
                ))}
              </div>
            </div>
            <div className="stack-4 grow">
              <div className="label-xs">PASSENGER</div>
              <div className="pref-pill-group">
                <button
                  type="button"
                  className={`pref-pill${formPassengerType === "regular" ? " active" : ""}`}
                  onClick={() => setFormPassengerType("regular")}
                >
                  Regular
                </button>
                <button
                  type="button"
                  className={`pref-pill${formPassengerType === "discounted" ? " active" : ""}`}
                  onClick={() => setFormPassengerType("discounted")}
                >
                  Student/Sr/PWD
                </button>
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="rl_origin_input">
                ORIGIN
              </label>
              <input
                id="rl_origin_input"
                data-testid="ride_logs_form_origin"
                className="field-input"
                type="text"
                value={formOrigin}
                onChange={(e) => setFormOrigin(e.target.value)}
                placeholder="e.g. Boac Public Market"
                required
              />
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="rl_dest_input">
                DESTINATION
              </label>
              <input
                id="rl_dest_input"
                data-testid="ride_logs_form_destination"
                className="field-input"
                type="text"
                value={formDestination}
                onChange={(e) => setFormDestination(e.target.value)}
                placeholder="e.g. Balanacan Port"
                required
              />
            </div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="rl_muni_select">
                MUNICIPALITY
              </label>
              <select
                id="rl_muni_select"
                className="field-select"
                value={formMuni}
                onChange={(e) => setFormMuni(e.target.value)}
              >
                {MUNI_CENTERS.map(([m]) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="stack-4" style={{ width: 92 }}>
              <label className="label-xs" htmlFor="rl_dist_input">
                DIST (KM)
              </label>
              <input
                id="rl_dist_input"
                data-testid="ride_logs_form_distance"
                className="field-input"
                type="number"
                step="0.1"
                min="0"
                placeholder="Optional"
                value={formDistanceKm}
                onChange={(e) => setFormDistanceKm(e.target.value)}
              />
            </div>
            <div className="stack-4" style={{ width: 92 }}>
              <label className="label-xs" htmlFor="rl_dur_input">
                MIN
              </label>
              <input
                id="rl_dur_input"
                className="field-input"
                type="number"
                step="1"
                min="0"
                placeholder="Optional"
                value={formDurationMin}
                onChange={(e) => setFormDurationMin(e.target.value)}
              />
            </div>
            <div className="stack-4" style={{ width: 105 }}>
              <label className="label-xs" htmlFor="rl_fare_input">
                FARE (₱)
              </label>
              <input
                id="rl_fare_input"
                data-testid="ride_logs_form_fare"
                className="field-input"
                type="number"
                step="0.5"
                min="0"
                placeholder="Optional"
                value={formFarePhp}
                onChange={(e) => setFormFarePhp(e.target.value)}
              />
            </div>
          </div>

          <div className="stack-4">
            <label className="label-xs" htmlFor="rl_notes_input">
              NOTES (OPTIONAL)
            </label>
            <input
              id="rl_notes_input"
              className="field-input"
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Body #, driver note, or stop details…"
            />
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
              onClick={() => setShowAddForm(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="crimson-btn grow"
              data-testid="ride_logs_form_submit"
              style={{ minHeight: 40 }}
            >
              Save Ride Log
            </button>
          </div>
        </form>
      )}

      {/* Search, Mode Filter & Sort */}
      <div className="moryon-card pad-12 stack-8">
        <div className="row" style={{ gap: 8 }}>
          <input
            type="search"
            className="field-input grow"
            data-testid="ride_logs_search_input"
            placeholder="Search origin, destination, route, or notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label="Sort ride logs"
            className="field-select"
            style={{ width: "auto", minWidth: 130 }}
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as NonNullable<RideLogFilter["sortBy"]>)
            }
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="highest_fare">Highest Fare</option>
            <option value="longest_distance">Longest Trip</option>
          </select>
        </div>

        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div className="chip-wrap">
            {(
              [
                ["all", "All"],
                ["jeepney", "Jeepney"],
                ["tricycle", "Tricycle"],
                ["ferry", "Ferry"]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`filter-chip${modeFilter === k ? " active" : ""}`}
                onClick={() => setModeFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {rideLogs.length > 0 && (
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                onClick={() => shareTextOrCopy(formatRideLogsCsv(filteredLogs), "MoryonGo Ride Logs")}
              >
                Export CSV
              </button>
              {!confirmClearAll ? (
                <button
                  type="button"
                  className="outline-btn danger"
                  data-testid="ride_logs_clear_all_btn"
                  style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                  onClick={() => setConfirmClearAll(true)}
                >
                  Clear All
                </button>
              ) : (
                <button
                  type="button"
                  className="crimson-btn"
                  data-testid="ride_logs_confirm_clear_btn"
                  style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                  onClick={() => {
                    clearRideLogs();
                    setConfirmClearAll(false);
                  }}
                >
                  Confirm Clear ({rideLogs.length})
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Ride Log Entries */}
      {filteredLogs.length === 0 ? (
        <div
          className="moryon-card pad-14 stack-8"
          style={{ textAlign: "center", padding: "26px 18px" }}
        >
          <div className="title-md">
            {rideLogs.length === 0 ? "No ride logs saved yet" : "No matching ride logs"}
          </div>
          <p className="body-sm">
            {rideLogs.length === 0
              ? "Completed Smart Rides, GPS Meter trips, Fare Calculator estimates, and manually logged trips are saved here. Sign in to restore them on your other devices."
              : "Try clearing your search or selecting All vehicle modes."}
          </p>
        </div>
      ) : (
        filteredLogs.map((entry) => {
          const isExpanded = expandedId === entry.id;
          const canShowMap =
            entry.sampledPath.length >= 2 ||
            Boolean(entry.routeId) ||
            (typeof entry.destinationLat === "number" && typeof entry.destinationLng === "number");

          return (
            <div
              key={entry.id}
              className="moryon-card pad-14 stack-8"
              data-testid={`ride_log_card_${entry.id}`}
            >
              <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className={`mode-badge ${entry.vehicleType}`}>
                    {entry.vehicleType === "jeepney"
                      ? "🚌 Jeepney"
                      : entry.vehicleType === "tricycle"
                        ? "🛺 Tricycle"
                        : "⛴️ Ferry"}
                  </span>
                  <span className="ask-chip">{rideLogSourceLabel(entry.source)}</span>
                  {entry.tripCode && (
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {entry.tripCode}
                    </span>
                  )}
                </div>
                <div style={{ textAlign: "right" }}>
                  <strong
                    data-testid={`ride_log_fare_${entry.id}`}
                    style={{
                      fontSize: "1.05rem",
                      color: entry.farePhp !== null ? "var(--leaf)" : "#b45309"
                    }}
                  >
                    {entry.farePhp !== null ? formatPeso(entry.farePhp) : "Fare Unavailable"}
                  </strong>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {rideLogFareStatusLabel(entry.fareStatus)}
                  </div>
                </div>
              </div>

              <div>
                <div className="title-sm">
                  {entry.originName} → {entry.destinationName}
                </div>
                {(entry.routeCode || entry.routeName) && (
                  <div className="body-sm" style={{ color: "var(--ink)", marginTop: 2 }}>
                    Route:{" "}
                    {entry.routeCode ? (
                      <span className="route-pill" style={{ background: "var(--primary)", marginRight: 6 }}>
                        {entry.routeCode}
                      </span>
                    ) : null}
                    <strong>{entry.routeName}</strong>
                  </div>
                )}
                <div className="body-sm" style={{ marginTop: 2 }}>
                  {entry.destinationMunicipality} · {entry.distanceKm.toFixed(2)} km ·{" "}
                  {formatDurationClock(entry.durationSec)} ·{" "}
                  {entry.passengerType === "discounted" ? "Student/Senior/PWD" : "Regular"}
                  {entry.avgSpeedKmh ? ` · ${entry.avgSpeedKmh.toFixed(1)} km/h avg` : ""}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                  {entry.manilaTimestamp}
                  {entry.ruleTitle ? ` · ${entry.ruleTitle} v${entry.ruleVersion || 1}` : ""}
                </div>
                {entry.notes && (
                  <div className="body-sm" style={{ color: "var(--ink-soft)", marginTop: 3 }}>
                    Note: {entry.notes}
                  </div>
                )}
              </div>

              {entry.legsSummary && entry.legsSummary.length > 0 && (
                <div className="chip-wrap">
                  {entry.legsSummary.map((legTxt, idx) => (
                    <span key={`${entry.id}-leg-${idx}`} className="ask-chip">
                      {legTxt}
                    </span>
                  ))}
                </div>
              )}

              {isExpanded && (
                <div
                  className="moryon-card pad-12 stack-8"
                  style={{ background: "var(--surface-2)" }}
                >
                  {(entry.baseFarePhp !== null && entry.baseFarePhp !== undefined) ||
                  (entry.distanceFarePhp !== null && entry.distanceFarePhp !== undefined) ? (
                    <div className="stack-4 body-sm">
                      <div className="label-xs">HISTORICAL FARE BREAKDOWN</div>
                      {entry.baseFarePhp !== null && entry.baseFarePhp !== undefined && (
                        <div className="row-between">
                          <span>Base Fare</span>
                          <span>{formatPeso(entry.baseFarePhp)}</span>
                        </div>
                      )}
                      {entry.distanceFarePhp !== null && entry.distanceFarePhp !== undefined && (
                        <div className="row-between">
                          <span>Distance Charge</span>
                          <span>{formatPeso(entry.distanceFarePhp)}</span>
                        </div>
                      )}
                      {entry.nightSurchargePhp ? (
                        <div className="row-between">
                          <span>Night Surcharge</span>
                          <span>+{formatPeso(entry.nightSurchargePhp)}</span>
                        </div>
                      ) : null}
                      {entry.extraPassengerFarePhp ? (
                        <div className="row-between">
                          <span>Extra Passengers</span>
                          <span>+{formatPeso(entry.extraPassengerFarePhp)}</span>
                        </div>
                      ) : null}
                      {entry.discountApplied && entry.discountAmountPhp ? (
                        <div className="row-between">
                          <span>Discount</span>
                          <span style={{ color: "var(--leaf)" }}>
                            −{formatPeso(entry.discountAmountPhp)}
                          </span>
                        </div>
                      ) : null}
                      {entry.sourceReference && (
                        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                          Source: {entry.sourceReference}
                        </div>
                      )}
                    </div>
                  ) : null}

                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <div className="stack-4" style={{ width: 110 }}>
                      <label className="label-xs" htmlFor={`edit_fare_${entry.id}`}>
                        ACTUAL FARE (₱)
                      </label>
                      <input
                        id={`edit_fare_${entry.id}`}
                        className="field-input"
                        type="number"
                        step="0.5"
                        min="0"
                        value={editFareInput}
                        onChange={(e) => setEditFareInput(e.target.value)}
                      />
                    </div>
                    <div className="stack-4 grow">
                      <label className="label-xs" htmlFor={`edit_notes_${entry.id}`}>
                        TRIP NOTES
                      </label>
                      <input
                        id={`edit_notes_${entry.id}`}
                        className="field-input"
                        type="text"
                        value={editNotesInput}
                        onChange={(e) => setEditNotesInput(e.target.value)}
                        placeholder="Add driver, plate #, or stop notes"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="crimson-btn"
                    style={{ minHeight: 36 }}
                    onClick={() => {
                      const parsed =
                        editFareInput.trim() === "" ? undefined : Number(editFareInput);
                      updateRideLogNotes(
                        entry.id,
                        editNotesInput,
                        parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined
                      );
                      setExpandedId(null);
                    }}
                  >
                    Save Changes
                  </button>
                </div>
              )}

              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                  onClick={() => handleToggleExpand(entry)}
                >
                  {isExpanded ? "Hide Details" : "Details & Edit"}
                </button>
                {canShowMap && (
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                    onClick={() => handleViewRouteOrTrail(entry)}
                  >
                    {entry.sampledPath.length >= 2 ? "🗺️ Trail" : "🗺️ Route"}
                  </button>
                )}
                {(entry.vehicleType === "jeepney" || entry.vehicleType === "tricycle") && (
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                    onClick={() =>
                      setActiveModal({
                        type: "fare_calculator",
                        initialRouteId: entry.routeId || undefined
                      })
                    }
                  >
                    🧮 Fare
                  </button>
                )}
                <button
                  type="button"
                  className="outline-btn danger"
                  data-testid={`ride_log_delete_${entry.id}`}
                  style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                  onClick={() => deleteRideLog(entry.id)}
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};
