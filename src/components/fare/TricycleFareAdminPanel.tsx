import React, { useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import {
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_ZONE_ID,
  filterFareRecordsByZoneAndQuery,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getPlottableFareRecords,
  hasRecordCoordinates,
  isRecordPlottableOnMap,
  validateFareCoordinates
} from "../../services/tricycleFareMatrixService";
import type { TricycleFareRecord } from "../../types/tricycleFareMatrix";
import { TricycleZoneFareMap } from "./TricycleZoneFareMap";
import type { PreviewDraftMarker } from "./TricycleZoneFareMap";

function formatAuditTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function parseOptionalCoord(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

export const TricycleFareAdminPanel: React.FC = () => {
  const {
    prefs,
    monitorRole,
    setMonitorRole,
    tricycleFareZones,
    tricycleFareRecords,
    tricycleFareAuditLogs,
    addTricycleFareRecord,
    updateTricycleFareRecord,
    deleteTricycleFareRecord,
    openSubScreen
  } = useMoryon();

  const isAuthorized = monitorRole === "authorized_monitor";

  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    () => tricycleFareZones[0]?.id || ILAYA_II_ZONE_ID
  );
  const [search, setSearch] = useState("");

  // Add destination form state
  const [newDestination, setNewDestination] = useState("");
  const [newRegularFare, setNewRegularFare] = useState("");
  const [newDiscountedFare, setNewDiscountedFare] = useState("");
  const [newLatitude, setNewLatitude] = useState("");
  const [newLongitude, setNewLongitude] = useState("");
  const [newLocationVerified, setNewLocationVerified] = useState(false);
  const [newMapVisibility, setNewMapVisibility] = useState(true);
  const [newCoordSource, setNewCoordSource] = useState("");
  const [formFeedback, setFormFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDestination, setEditDestination] = useState("");
  const [editRegularFare, setEditRegularFare] = useState("");
  const [editDiscountedFare, setEditDiscountedFare] = useState("");
  const [editLatitude, setEditLatitude] = useState("");
  const [editLongitude, setEditLongitude] = useState("");
  const [editLocationVerified, setEditLocationVerified] = useState(false);
  const [editMapVisibility, setEditMapVisibility] = useState(true);
  const [editCoordSource, setEditCoordSource] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  // Inline delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Live map preview state (authorized admins)
  const [showMapPreview, setShowMapPreview] = useState(false);
  const [previewRecordId, setPreviewRecordId] = useState<string | null>(null);
  const [previewDraft, setPreviewDraft] = useState<PreviewDraftMarker | null>(null);
  const [previewFocusNonce, setPreviewFocusNonce] = useState(0);

  const selectedZone = useMemo(
    () =>
      tricycleFareZones.find((z) => z.id === selectedZoneId) || tricycleFareZones[0] || null,
    [tricycleFareZones, selectedZoneId]
  );

  const zoneId = selectedZone?.id || ILAYA_II_ZONE_ID;

  const zoneRecords = useMemo(() => {
    if (!selectedZone) return [];
    return filterFareRecordsByZoneAndQuery(tricycleFareRecords, selectedZone.id, "");
  }, [tricycleFareRecords, selectedZone]);

  const filteredRecords = useMemo(() => {
    if (!selectedZone) return [];
    return filterFareRecordsByZoneAndQuery(tricycleFareRecords, selectedZone.id, search);
  }, [tricycleFareRecords, selectedZone, search]);

  const plottableCount = useMemo(
    () => getPlottableFareRecords(tricycleFareRecords, zoneId).length,
    [tricycleFareRecords, zoneId]
  );

  const zoneAuditLogs = useMemo(() => {
    if (!selectedZone) return tricycleFareAuditLogs;
    return tricycleFareAuditLogs.filter((entry) => entry.zoneId === selectedZone.id);
  }, [tricycleFareAuditLogs, selectedZone]);

  const discountLabel = selectedZone?.discountColumnLabel || ILAYA_II_DISCOUNT_COLUMN_LABEL;

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    if (!selectedZone) return;
    const regNum = Number(newRegularFare.trim());
    const discNum = Number(newDiscountedFare.trim());
    const latVal = parseOptionalCoord(newLatitude);
    const lngVal = parseOptionalCoord(newLongitude);
    const autoVerified =
      newLocationVerified || (latVal !== null && lngVal !== null && Number.isFinite(latVal) && Number.isFinite(lngVal));

    const res = addTricycleFareRecord({
      zoneId: selectedZone.id,
      destination: newDestination,
      regularFare: regNum,
      discountedFare: discNum,
      latitude: latVal,
      longitude: lngVal,
      locationVerified: autoVerified && latVal !== null && lngVal !== null ? newLocationVerified : false,
      mapVisibility: newMapVisibility,
      coordinateSource: newCoordSource.trim() || null
    });
    if (!res.ok) {
      setFormFeedback({ kind: "err", text: res.error || "Could not add destination." });
      return;
    }
    setNewDestination("");
    setNewRegularFare("");
    setNewDiscountedFare("");
    setNewLatitude("");
    setNewLongitude("");
    setNewLocationVerified(false);
    setNewMapVisibility(true);
    setNewCoordSource("");
    setPreviewDraft(null);
    if (res.record) {
      setPreviewRecordId(res.record.id);
    }
    setFormFeedback({
      kind: "ok",
      text: `Added "${res.record?.destination}" to ${selectedZone.name}.`
    });
  };

  const beginEdit = (rec: TricycleFareRecord) => {
    setConfirmDeleteId(null);
    setEditError(null);
    setEditingId(rec.id);
    setEditDestination(rec.destination);
    setEditRegularFare(rec.regularFare.toFixed(2));
    setEditDiscountedFare(rec.discountedFare.toFixed(2));
    setEditLatitude(rec.latitude !== null ? String(rec.latitude) : "");
    setEditLongitude(rec.longitude !== null ? String(rec.longitude) : "");
    setEditLocationVerified(rec.locationVerified);
    setEditMapVisibility(rec.mapVisibility);
    setEditCoordSource(rec.coordinateSource || "");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditError(null);
    setPreviewDraft(null);
  };

  const saveEdit = (recordId: string) => {
    setEditError(null);
    const regNum = Number(editRegularFare.trim());
    const discNum = Number(editDiscountedFare.trim());
    const latVal = parseOptionalCoord(editLatitude);
    const lngVal = parseOptionalCoord(editLongitude);

    const res = updateTricycleFareRecord(recordId, {
      destination: editDestination,
      regularFare: regNum,
      discountedFare: discNum,
      latitude: latVal,
      longitude: lngVal,
      locationVerified: editLocationVerified,
      mapVisibility: editMapVisibility,
      coordinateSource: editCoordSource.trim() || null
    });
    if (!res.ok) {
      setEditError(res.error || "Unable to save changes.");
      return;
    }
    setEditingId(null);
    setPreviewDraft(null);
    setPreviewRecordId(recordId);
    setPreviewFocusNonce((n) => n + 1);
  };

  const handleToggleMapVisibility = (rec: TricycleFareRecord) => {
    updateTricycleFareRecord(rec.id, {
      destination: rec.destination,
      regularFare: rec.regularFare,
      discountedFare: rec.discountedFare,
      mapVisibility: !rec.mapVisibility
    });
  };

  const handlePreviewSavedRecord = (rec: TricycleFareRecord) => {
    setPreviewDraft(null);
    setPreviewRecordId(rec.id);
    setShowMapPreview(true);
    setPreviewFocusNonce((n) => n + 1);
  };

  const handlePreviewCoordinates = (params: {
    destination: string;
    regularRaw: string;
    discountedRaw: string;
    latRaw: string;
    lngRaw: string;
    locationVerified: boolean;
    mapVisibility: boolean;
    coordSource: string;
    setError: (msg: string | null) => void;
  }) => {
    params.setError(null);
    const latVal = parseOptionalCoord(params.latRaw);
    const lngVal = parseOptionalCoord(params.lngRaw);
    const check = validateFareCoordinates({
      latitude: latVal,
      longitude: lngVal,
      locationVerified: true
    });
    if (!check.valid || check.latitude === null || check.longitude === null) {
      params.setError(check.error || "Enter valid Marinduque latitude and longitude to preview.");
      return;
    }
    const regNum = Number(params.regularRaw.trim());
    const discNum = Number(params.discountedRaw.trim());
    setPreviewDraft({
      destination: params.destination.trim() || "PREVIEW DESTINATION",
      regularFare: Number.isFinite(regNum) && regNum > 0 ? regNum : 0,
      discountedFare: Number.isFinite(discNum) && discNum > 0 ? discNum : 0,
      latitude: check.latitude,
      longitude: check.longitude,
      locationVerified: params.locationVerified,
      mapVisibility: params.mapVisibility,
      coordinateSource: params.coordSource.trim() || "Admin Coordinate Preview"
    });
    setShowMapPreview(true);
    setPreviewFocusNonce((n) => n + 1);
  };

  return (
    <div className="stack-12" data-testid="tricycle_fare_admin_panel">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="mode-badge tricycle">🛺 Tricycle Fare Matrix Admin</span>
              <span className={`status-pill ${selectedZone?.isActive ? "verified" : "draft"}`}>
                {selectedZone?.isActive ? "ACTIVE ZONE" : "INACTIVE"}
              </span>
            </div>
            <div className="title-md" style={{ marginTop: 4 }}>
              {selectedZone?.name || "ILAYA II ZONE"} Management
            </div>
            <div className="body-sm">
              {isAuthorized
                ? "Authorized Monitor access active — manage destination names, fares, verified GPS coordinates, and map marker visibility."
                : "Read-only commuter view — switch to Authorized Monitor at the top of the dashboard to manage fare matrix records and coordinates."}
            </div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
              onClick={() => openSubScreen("tricycle_fare_matrix")}
            >
              Open Public Portal
            </button>
            {isAuthorized ? (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                data-testid="tfm_admin_toggle_preview_btn"
                onClick={() => {
                  setPreviewDraft(null);
                  setShowMapPreview((v) => !v);
                }}
              >
                {showMapPreview ? "Hide Map Preview" : "🗺️ Preview Zone Map"}
              </button>
            ) : null}
            {!isAuthorized ? (
              <button
                type="button"
                className="crimson-btn"
                style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                data-testid="tfm_enable_admin_btn"
                onClick={() => setMonitorRole("authorized_monitor")}
              >
                Enable Monitor Role
              </button>
            ) : null}
          </div>
        </div>

        <div className="dash-kpi-grid">
          <div className="dash-kpi-card">
            <div className="label-xs">ACTIVE ZONES</div>
            <div className="dash-kpi-num" style={{ color: "var(--leaf)" }}>
              {tricycleFareZones.filter((z) => z.isActive).length}
            </div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">DESTINATIONS</div>
            <div className="dash-kpi-num">{zoneRecords.length}</div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">VERIFIED PINS</div>
            <div className="dash-kpi-num" style={{ color: "var(--primary)" }}>
              {plottableCount}
            </div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">MODIFICATIONS</div>
            <div className="dash-kpi-num">{zoneAuditLogs.length}</div>
          </div>
        </div>

        {tricycleFareZones.length > 1 ? (
          <div className="stack-6">
            <div className="label-xs">SELECT ZONE</div>
            <div className="chip-scroll">
              {tricycleFareZones.map((zone) => (
                <button
                  key={zone.id}
                  type="button"
                  className={`filter-chip${selectedZone?.id === zone.id ? " active" : ""}`}
                  onClick={() => {
                    setSelectedZoneId(zone.id);
                    cancelEdit();
                    setConfirmDeleteId(null);
                    setPreviewRecordId(null);
                    setPreviewDraft(null);
                  }}
                >
                  {zone.name} {zone.isActive ? "" : "(Inactive)"}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {isAuthorized && showMapPreview ? (
        <div className="moryon-card pad-14 stack-10" data-testid="tfm_admin_map_preview_card">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div>
              <div className="title-md">
                Admin Map Preview ({selectedZone?.name || "ILAYA II ZONE"})
              </div>
              <div className="body-sm">
                Inspect saved destination markers or preview unsaved GPS coordinates before saving.
              </div>
            </div>
            {previewDraft ? (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                onClick={() => setPreviewDraft(null)}
              >
                Clear Draft Pin
              </button>
            ) : null}
          </div>
          <TricycleZoneFareMap
            zoneId={zoneId}
            zoneName={selectedZone?.name || "ILAYA II ZONE"}
            records={zoneRecords}
            selectedRecordId={previewRecordId}
            onSelectRecord={(id) => {
              setPreviewDraft(null);
              setPreviewRecordId(id);
            }}
            defaultStyle={prefs.mapStyle}
            previewDraft={previewDraft}
            focusNonce={previewFocusNonce}
            compactHeight={320}
          />
        </div>
      ) : null}

      {isAuthorized ? (
        <form
          className="moryon-card pad-14 stack-10"
          onSubmit={handleAddSubmit}
          data-testid="tfm_admin_add_form"
        >
          <div>
            <div className="title-md">Add Destination ({selectedZone?.name || "ILAYA II ZONE"})</div>
            <div className="body-sm">
              Enter the official destination name, Regular Fare, {discountLabel}, and optional verified GPS coordinates.
            </div>
          </div>

          <div className="nv-admin-form-grid">
            <label className="stack-6">
              <span className="label-xs">DESTINATION *</span>
              <input
                className="field-input"
                type="text"
                required
                placeholder="e.g., CROSSING"
                value={newDestination}
                onChange={(e) => setNewDestination(e.target.value)}
                data-testid="tfm_add_destination_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">REGULAR FARE (₱) *</span>
              <input
                className="field-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g., 78.00"
                value={newRegularFare}
                onChange={(e) => setNewRegularFare(e.target.value)}
                data-testid="tfm_add_regular_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">{discountLabel.toUpperCase()} (₱) *</span>
              <input
                className="field-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g., 62.40"
                value={newDiscountedFare}
                onChange={(e) => setNewDiscountedFare(e.target.value)}
                data-testid="tfm_add_discounted_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">VERIFIED LATITUDE (OPTIONAL)</span>
              <input
                className="field-input"
                type="number"
                step="0.000001"
                placeholder="e.g., 13.4192"
                value={newLatitude}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewLatitude(val);
                  if (val.trim() && newLongitude.trim()) setNewLocationVerified(true);
                }}
                data-testid="tfm_add_lat_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">VERIFIED LONGITUDE (OPTIONAL)</span>
              <input
                className="field-input"
                type="number"
                step="0.000001"
                placeholder="e.g., 121.8545"
                value={newLongitude}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewLongitude(val);
                  if (newLatitude.trim() && val.trim()) setNewLocationVerified(true);
                }}
                data-testid="tfm_add_lng_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">COORDINATE SOURCE (OPTIONAL)</span>
              <input
                className="field-input"
                type="text"
                placeholder="e.g., Field GPS Survey · Boac"
                value={newCoordSource}
                onChange={(e) => setNewCoordSource(e.target.value)}
                data-testid="tfm_add_source_input"
              />
            </label>
          </div>

          <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
            <label className="row" style={{ gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={newLocationVerified}
                onChange={(e) => setNewLocationVerified(e.target.checked)}
                data-testid="tfm_add_verified_checkbox"
              />
              <span className="body-sm">Location Verified</span>
            </label>
            <label className="row" style={{ gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={newMapVisibility}
                onChange={(e) => setNewMapVisibility(e.target.checked)}
                data-testid="tfm_add_visibility_checkbox"
              />
              <span className="body-sm">Show Marker on Interactive Map</span>
            </label>
          </div>

          {formFeedback ? (
            <div
              className="body-sm"
              style={{
                padding: "8px 10px",
                borderRadius: 10,
                background:
                  formFeedback.kind === "ok"
                    ? "rgba(22, 163, 74, 0.12)"
                    : "rgba(220, 38, 38, 0.12)",
                border: `1px solid ${
                  formFeedback.kind === "ok"
                    ? "rgba(22, 163, 74, 0.35)"
                    : "rgba(220, 38, 38, 0.35)"
                }`
              }}
            >
              {formFeedback.text}
            </div>
          ) : null}

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button
              type="submit"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 40, padding: "0 18px" }}
              data-testid="tfm_add_submit_btn"
            >
              + Add Destination Fare
            </button>
            {(newLatitude.trim() || newLongitude.trim()) ? (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
                data-testid="tfm_add_preview_btn"
                onClick={() =>
                  handlePreviewCoordinates({
                    destination: newDestination,
                    regularRaw: newRegularFare,
                    discountedRaw: newDiscountedFare,
                    latRaw: newLatitude,
                    lngRaw: newLongitude,
                    locationVerified: newLocationVerified,
                    mapVisibility: newMapVisibility,
                    coordSource: newCoordSource,
                    setError: (msg) =>
                      setFormFeedback(msg ? { kind: "err", text: msg } : null)
                  })
                }
              >
                🗺️ Preview Coordinates
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div>
            <div className="title-md">
              Fare &amp; Coordinate Records ({filteredRecords.length})
            </div>
            <div className="body-sm">
              {selectedZone?.name || "ILAYA II ZONE"} · Regular, {discountLabel}, &amp; Map Coordinates
            </div>
          </div>
        </div>

        <input
          className="field-input"
          type="search"
          placeholder="Filter destinations…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="tfm_admin_search_input"
        />

        {filteredRecords.length === 0 ? (
          <div className="body-sm" style={{ padding: "8px 0" }}>
            No fare records match the current search.
          </div>
        ) : (
          <div className="stack-8">
            {filteredRecords.map((rec) => {
              const isEditing = editingId === rec.id;
              const isConfirmDelete = confirmDeleteId === rec.id;
              const plottable = isRecordPlottableOnMap(rec);
              const hasCoords = hasRecordCoordinates(rec);

              return (
                <div
                  key={rec.id}
                  className="moryon-card pad-14 stack-8"
                  style={{ background: "var(--surface-2)" }}
                  data-testid={`tfm_admin_row_${rec.id}`}
                >
                  {isEditing && isAuthorized ? (
                    <div className="stack-8">
                      <div className="nv-admin-form-grid">
                        <label className="stack-6">
                          <span className="label-xs">DESTINATION *</span>
                          <input
                            className="field-input"
                            type="text"
                            value={editDestination}
                            onChange={(e) => setEditDestination(e.target.value)}
                            data-testid="tfm_edit_destination_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">REGULAR FARE (₱) *</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editRegularFare}
                            onChange={(e) => setEditRegularFare(e.target.value)}
                            data-testid="tfm_edit_regular_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">{discountLabel.toUpperCase()} (₱) *</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editDiscountedFare}
                            onChange={(e) => setEditDiscountedFare(e.target.value)}
                            data-testid="tfm_edit_discounted_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">LATITUDE</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.000001"
                            placeholder="e.g., 13.4192"
                            value={editLatitude}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditLatitude(val);
                              if (!val.trim() || !editLongitude.trim()) {
                                if (!val.trim() && !editLongitude.trim()) {
                                  setEditLocationVerified(false);
                                }
                              } else {
                                setEditLocationVerified(true);
                              }
                            }}
                            data-testid="tfm_edit_lat_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">LONGITUDE</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.000001"
                            placeholder="e.g., 121.8545"
                            value={editLongitude}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditLongitude(val);
                              if (!editLatitude.trim() || !val.trim()) {
                                if (!editLatitude.trim() && !val.trim()) {
                                  setEditLocationVerified(false);
                                }
                              } else {
                                setEditLocationVerified(true);
                              }
                            }}
                            data-testid="tfm_edit_lng_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">COORDINATE SOURCE</span>
                          <input
                            className="field-input"
                            type="text"
                            placeholder="e.g., Verified GPS · Boac"
                            value={editCoordSource}
                            onChange={(e) => setEditCoordSource(e.target.value)}
                            data-testid="tfm_edit_source_input"
                          />
                        </label>
                      </div>

                      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
                        <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={editLocationVerified}
                            onChange={(e) => setEditLocationVerified(e.target.checked)}
                            data-testid="tfm_edit_verified_checkbox"
                          />
                          <span className="body-sm">Location Verified</span>
                        </label>
                        <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={editMapVisibility}
                            onChange={(e) => setEditMapVisibility(e.target.checked)}
                            data-testid="tfm_edit_visibility_checkbox"
                          />
                          <span className="body-sm">Show Marker on Interactive Map</span>
                        </label>
                        {(editLatitude.trim() || editLongitude.trim()) ? (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 28, padding: "0 10px", fontSize: "0.72rem" }}
                            onClick={() => {
                              setEditLatitude("");
                              setEditLongitude("");
                              setEditLocationVerified(false);
                              setEditCoordSource("");
                            }}
                          >
                            Clear Coordinates (Mark Awaiting)
                          </button>
                        ) : null}
                      </div>

                      {editError ? (
                        <div className="body-sm" style={{ color: "var(--danger)" }}>
                          {editError}
                        </div>
                      ) : null}
                      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="crimson-btn"
                          style={{ width: "auto", minHeight: 36, padding: "0 14px" }}
                          data-testid="tfm_edit_save_btn"
                          onClick={() => saveEdit(rec.id)}
                        >
                          Save Changes
                        </button>
                        {(editLatitude.trim() && editLongitude.trim()) ? (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                            data-testid="tfm_edit_preview_btn"
                            onClick={() =>
                              handlePreviewCoordinates({
                                destination: editDestination,
                                regularRaw: editRegularFare,
                                discountedRaw: editDiscountedFare,
                                latRaw: editLatitude,
                                lngRaw: editLongitude,
                                locationVerified: editLocationVerified,
                                mapVisibility: editMapVisibility,
                                coordSource: editCoordSource,
                                setError: setEditError
                              })
                            }
                          >
                            🗺️ Preview on Map
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="outline-btn"
                          style={{ width: "auto", minHeight: 36, padding: "0 14px" }}
                          onClick={cancelEdit}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
                      <div className="grow stack-4">
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          <span className="title-sm">{rec.destination}</span>
                          <span
                            className={`tfm-coord-pill ${
                              plottable
                                ? "is-verified"
                                : rec.locationVerified
                                  ? "is-hidden"
                                  : "is-pending"
                            }`}
                          >
                            {plottable
                              ? "📍 Map Active"
                              : rec.locationVerified
                                ? "Marker Disabled"
                                : "⏳ Awaiting Location Verification"}
                          </span>
                        </div>
                        <div className="body-sm">
                          Regular: <strong style={{ color: "var(--primary)" }}>{formatMatrixPeso(rec.regularFare)}</strong>
                          {" · "}
                          Discounted: <strong style={{ color: "var(--leaf)" }}>{formatMatrixPeso(rec.discountedFare)}</strong>
                        </div>
                        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                          {formatRecordCoordLabel(rec)}
                          {rec.coordinateSource ? ` · ${rec.coordinateSource}` : ""}
                        </div>
                      </div>
                      {isAuthorized ? (
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          {hasCoords && rec.locationVerified ? (
                            <button
                              type="button"
                              className="outline-btn"
                              style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.75rem" }}
                              data-testid={`tfm_preview_btn_${rec.id}`}
                              onClick={() => handlePreviewSavedRecord(rec)}
                            >
                              Preview Map
                            </button>
                          ) : null}
                          {hasCoords && rec.locationVerified ? (
                            <button
                              type="button"
                              className="outline-btn"
                              style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.75rem" }}
                              data-testid={`tfm_toggle_vis_btn_${rec.id}`}
                              onClick={() => handleToggleMapVisibility(rec)}
                            >
                              {rec.mapVisibility ? "Disable Marker" : "Enable Marker"}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                            data-testid={`tfm_edit_btn_${rec.id}`}
                            onClick={() => beginEdit(rec)}
                          >
                            Edit
                          </button>
                          {isConfirmDelete ? (
                            <>
                              <button
                                type="button"
                                className="outline-btn danger"
                                style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                                data-testid={`tfm_confirm_delete_btn_${rec.id}`}
                                onClick={() => {
                                  deleteTricycleFareRecord(rec.id);
                                  setConfirmDeleteId(null);
                                }}
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                className="outline-btn"
                                style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.78rem" }}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="outline-btn danger"
                              style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                              data-testid={`tfm_delete_btn_${rec.id}`}
                              onClick={() => setConfirmDeleteId(rec.id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="moryon-card pad-14 stack-8" data-testid="tfm_admin_history_card">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div>
            <div className="title-md">Modification History ({zoneAuditLogs.length})</div>
            <div className="body-sm">
              All fare, coordinate, verification, and marker visibility changes are also recorded in the dashboard Audit Log.
            </div>
          </div>
        </div>
        {zoneAuditLogs.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No modifications recorded yet for {selectedZone?.name || "ILAYA II ZONE"}.
          </div>
        ) : (
          <div className="stack-6">
            {zoneAuditLogs.slice(0, 30).map((entry) => (
              <div
                key={entry.id}
                style={{
                  borderBottom: "1px solid var(--line)",
                  paddingBottom: 8
                }}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <span className="label-xs" style={{ color: "var(--primary)" }}>
                    {entry.action} · {entry.zoneName}
                  </span>
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {formatAuditTime(entry.createdAtMs)}
                  </span>
                </div>
                <div className="body-sm" style={{ color: "var(--ink)" }}>
                  {entry.summary}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  By {entry.actor}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
