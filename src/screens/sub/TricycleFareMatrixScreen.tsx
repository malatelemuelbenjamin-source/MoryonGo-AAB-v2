import React, { useMemo, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { TricycleZoneFareMap } from "../../components/fare/TricycleZoneFareMap";
import { useMoryon } from "../../context/MoryonContext";
import {
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_ZONE_ID,
  filterFareRecordsByZoneAndQuery,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getPlottableFareRecords,
  isRecordPlottableOnMap
} from "../../services/tricycleFareMatrixService";

export const TricycleFareMatrixScreen: React.FC = () => {
  const {
    prefs,
    activeTricycleFareZones,
    tricycleFareRecords,
    openSubScreen,
    goBackFromSub
  } = useMoryon();

  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    () => activeTricycleFareZones[0]?.id || ILAYA_II_ZONE_ID
  );
  const [search, setSearch] = useState<string>("");
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState<number>(0);

  const activeZone = useMemo(
    () =>
      activeTricycleFareZones.find((z) => z.id === selectedZoneId) ||
      activeTricycleFareZones[0] ||
      null,
    [activeTricycleFareZones, selectedZoneId]
  );

  const zoneId = activeZone?.id || ILAYA_II_ZONE_ID;

  const zoneRecords = useMemo(
    () => (activeZone ? filterFareRecordsByZoneAndQuery(tricycleFareRecords, activeZone.id, "") : []),
    [tricycleFareRecords, activeZone]
  );

  const filteredRecords = useMemo(
    () =>
      activeZone ? filterFareRecordsByZoneAndQuery(tricycleFareRecords, activeZone.id, search) : [],
    [tricycleFareRecords, activeZone, search]
  );

  const plottableCount = useMemo(
    () => getPlottableFareRecords(tricycleFareRecords, zoneId).length,
    [tricycleFareRecords, zoneId]
  );

  const awaitingCount = useMemo(
    () => zoneRecords.filter((r) => !r.locationVerified).length,
    [zoneRecords]
  );

  const discountLabel = activeZone?.discountColumnLabel || ILAYA_II_DISCOUNT_COLUMN_LABEL;

  const handleSelectDestination = (recordId: string | null) => {
    setSelectedRecordId(recordId);
    if (recordId) {
      setFocusNonce((n) => n + 1);
    }
  };

  return (
    <>
      <SubHeader
        title="Tricycle Fare Matrix Portal"
        subtitle={
          activeZone
            ? `${activeZone.name} · Interactive Fare Map & Matrix`
            : "Interactive Fare Map & Official Matrix"
        }
        onBack={goBackFromSub}
      />

      <div className="scroll-body">
        <div
          className="moryon-card pad-14 stack-10"
          data-testid="tricycle_fare_zone_header"
        >
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="mode-badge tricycle">🛺 Tricycle Zone Portal</span>
                <span className="status-pill verified">INTERACTIVE FARE MAP</span>
              </div>
              <h2
                style={{
                  margin: 0,
                  fontFamily: '"Playfair Display", Georgia, serif',
                  fontSize: "1.35rem",
                  fontWeight: 800
                }}
              >
                {activeZone ? activeZone.name : "ILAYA II ZONE"}
              </h2>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="label-xs">DESTINATIONS · VERIFIED PINS</div>
              <div className="title-md" style={{ color: "var(--primary)" }}>
                {zoneRecords.length} · <span style={{ color: "var(--leaf)" }}>{plottableCount}</span>
              </div>
            </div>
          </div>

          {activeTricycleFareZones.length > 1 ? (
            <div className="stack-6">
              <div className="label-xs">ACTIVE ZONES</div>
              <div className="chip-scroll">
                {activeTricycleFareZones.map((zone) => (
                  <button
                    key={zone.id}
                    type="button"
                    className={`filter-chip${activeZone?.id === zone.id ? " active" : ""}`}
                    onClick={() => {
                      setSelectedZoneId(zone.id);
                      setSelectedRecordId(null);
                    }}
                  >
                    {zone.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div
            className="body-sm"
            style={{ borderRadius: 10, background: "var(--surface-2)", padding: "8px 10px" }}
          >
            Select any marker on the map or destination below to inspect official{" "}
            <strong>{activeZone?.name || "ILAYA II ZONE"}</strong> fares.{" "}
            {awaitingCount > 0
              ? `${awaitingCount} destination${awaitingCount === 1 ? " is" : "s are"} awaiting admin GPS verification.`
              : "All destinations have verified coordinates."}
          </div>
        </div>

        {/* Interactive Zone Map + Synchronized Searchable Destination List */}
        <div
          className="moryon-card pad-14 stack-12"
          data-testid="tfm_interactive_map_section"
        >
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div>
              <div className="title-md">
                {activeZone ? `${activeZone.name} – Interactive Fare Map` : "Interactive Fare Map"}
              </div>
              <div className="body-sm">
                Tap a destination marker or choose from the searchable list to view official fares.
              </div>
            </div>
            <span className="label-xs" style={{ color: "var(--leaf)" }}>
              {plottableCount} ON MAP · {awaitingCount} AWAITING GPS
            </span>
          </div>

          <div className="tfm-map-layout">
            <TricycleZoneFareMap
              zoneId={zoneId}
              zoneName={activeZone?.name || "ILAYA II ZONE"}
              records={zoneRecords}
              selectedRecordId={selectedRecordId}
              onSelectRecord={handleSelectDestination}
              defaultStyle={prefs.mapStyle}
              focusNonce={focusNonce}
            />

            <div className="tfm-dest-sidebar">
              <div className="stack-6">
                <div className="row-between" style={{ gap: 8 }}>
                  <label htmlFor="tfm-destination-search" className="label-xs">
                    DESTINATION SEARCH
                  </label>
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {filteredRecords.length} of {zoneRecords.length}
                  </span>
                </div>
                <input
                  id="tfm-destination-search"
                  data-testid="tfm_search_input"
                  className="field-input"
                  type="search"
                  placeholder="Search destination (e.g., MAYBO, CROSSING, DAC)…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="tfm-dest-list" data-testid="tfm_destination_list">
                {filteredRecords.length === 0 ? (
                  <div
                    style={{
                      borderRadius: 12,
                      background: "var(--surface-2)",
                      padding: 16,
                      textAlign: "center"
                    }}
                  >
                    <div className="title-sm">No matching destinations</div>
                    <p className="body-sm" style={{ marginTop: 4 }}>
                      Clear your search query to view all destinations in{" "}
                      {activeZone?.name || "ILAYA II ZONE"}.
                    </p>
                    {search.trim() ? (
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 34, padding: "0 12px", marginTop: 8 }}
                        onClick={() => setSearch("")}
                      >
                        Clear search
                      </button>
                    ) : null}
                  </div>
                ) : (
                  filteredRecords.map((rec) => {
                    const isSelected = selectedRecordId === rec.id;
                    const plottable = isRecordPlottableOnMap(rec);
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        data-testid={`tfm_list_item_${rec.id}`}
                        className={`tfm-dest-item${isSelected ? " is-selected" : ""}`}
                        onClick={() => handleSelectDestination(rec.id)}
                      >
                        <div className="tfm-dest-item-top">
                          <span className="tfm-dest-item-name">{rec.destination}</span>
                          <span className="tfm-dest-item-reg">
                            {formatMatrixPeso(rec.regularFare)}
                          </span>
                        </div>
                        <div className="tfm-dest-item-sub">
                          <span>
                            Discounted:{" "}
                            <strong style={{ color: "var(--leaf)" }}>
                              {formatMatrixPeso(rec.discountedFare)}
                            </strong>
                          </span>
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
                              ? "📍 Map Pin"
                              : rec.locationVerified
                                ? "Marker Hidden"
                                : "⏳ Awaiting GPS"}
                          </span>
                        </div>
                        <div className="tfm-dest-item-coord">{formatRecordCoordLabel(rec)}</div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Official Three-Column Matrix Table Preserved */}
        <div className="moryon-card pad-14 stack-10" data-testid="tfm_matrix_card">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="title-md">
              {activeZone ? `${activeZone.name} Official Fare Matrix` : "Official Fare Matrix"}
            </div>
            <span className="label-xs" style={{ color: "var(--leaf)" }}>
              PHP (₱) · TAP ROW TO LOCATE
            </span>
          </div>

          {filteredRecords.length === 0 ? (
            <div
              style={{
                borderRadius: 12,
                background: "var(--surface-2)",
                padding: 20,
                textAlign: "center"
              }}
            >
              <div className="title-sm">No matching destinations</div>
              <p className="body-sm" style={{ marginTop: 4 }}>
                Clear your search query to view all official {activeZone?.name || "ILAYA II ZONE"}{" "}
                destinations.
              </p>
              {search.trim() ? (
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 36, padding: "0 14px", marginTop: 10 }}
                  onClick={() => setSearch("")}
                >
                  Clear search
                </button>
              ) : null}
            </div>
          ) : (
            <div className="nv-table-wrap">
              <table className="tfm-table" data-testid="tfm_fare_table">
                <thead>
                  <tr>
                    <th scope="col">Destination</th>
                    <th scope="col" className="tfm-num">
                      Regular Fare
                    </th>
                    <th scope="col" className="tfm-num">
                      {discountLabel}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((rec) => {
                    const isSelected = selectedRecordId === rec.id;
                    return (
                      <tr
                        key={rec.id}
                        data-testid={`tfm_row_${rec.id}`}
                        className={isSelected ? "tfm-row-selected" : "tfm-row-clickable"}
                        onClick={() => handleSelectDestination(rec.id)}
                      >
                        <td className="tfm-dest">
                          <div>{rec.destination}</div>
                          <div className="tfm-row-coord">{formatRecordCoordLabel(rec)}</div>
                        </td>
                        <td className="tfm-num tfm-fare-reg">{formatMatrixPeso(rec.regularFare)}</td>
                        <td className="tfm-num tfm-fare-disc">
                          {formatMatrixPeso(rec.discountedFare)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">Passenger Discount Reminder</div>
          <p className="body-sm">
            {discountLabel}. Valid Senior Citizen, PWD, or Student ID must be presented to avail
            the discounted fare.
          </p>
          <button
            className="outline-btn"
            type="button"
            onClick={() => openSubScreen("report_ride")}
          >
            Charged unfairly? Report a ride
          </button>
        </div>
      </div>
    </>
  );
};
