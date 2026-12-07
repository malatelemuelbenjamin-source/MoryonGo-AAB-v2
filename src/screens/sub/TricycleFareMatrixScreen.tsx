import React, { useEffect, useMemo, useRef, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { TricycleZoneFareMap } from "../../components/fare/TricycleZoneFareMap";
import { useMoryon } from "../../context/MoryonContext";
import {
  ILAYA_I_ZONE_ID,
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_ZONE_ID,
  LOCATION_PENDING_LABEL,
  POBLACION_ZONE_ID,
  RIVERSIDE_ZONE_ID,
  SEASIDE_ZONE_ID,
  filterFareRecordsByStatus,
  filterFareRecordsByZoneAndQuery,
  findMatchingSublocation,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getPendingVerificationRecords,
  getPlottableFareRecords,
  getZoneMapMarkers,
  isRecordLocationPending,
  isRecordPlottableOnMap
} from "../../services/tricycleFareMatrixService";
import type { FareRecordLocationStatusFilter } from "../../services/tricycleFareMatrixService";

export const TricycleFareMatrixScreen: React.FC = () => {
  const {
    prefs,
    activeTricycleFareZones,
    tricycleFareRecords,
    selectedFareZoneId,
    openTricycleZonePortal,
    openSubScreen,
    goBackFromSub
  } = useMoryon();

  const [search, setSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<FareRecordLocationStatusFilter>("all");
  const [expandAllList, setExpandAllList] = useState<boolean>(false);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [selectedSublocationId, setSelectedSublocationId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState<number>(0);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);

  const activeZone = useMemo(
    () =>
      activeTricycleFareZones.find((z) => z.id === selectedFareZoneId) ||
      activeTricycleFareZones[0] ||
      null,
    [activeTricycleFareZones, selectedFareZoneId]
  );

  const zoneId = activeZone?.id || ILAYA_II_ZONE_ID;

  useEffect(() => {
    setSelectedRecordId(null);
    setSelectedSublocationId(null);
  }, [zoneId]);

  const zoneRecords = useMemo(
    () => (activeZone ? filterFareRecordsByZoneAndQuery(tricycleFareRecords, activeZone.id, "") : []),
    [tricycleFareRecords, activeZone]
  );

  const searchedRecords = useMemo(
    () =>
      activeZone ? filterFareRecordsByZoneAndQuery(tricycleFareRecords, activeZone.id, search) : [],
    [tricycleFareRecords, activeZone, search]
  );

  const filteredRecords = useMemo(
    () => filterFareRecordsByStatus(searchedRecords, statusFilter),
    [searchedRecords, statusFilter]
  );

  const plottableCount = useMemo(
    () => getPlottableFareRecords(tricycleFareRecords, zoneId).length,
    [tricycleFareRecords, zoneId]
  );

  const plottableMarkerCount = useMemo(
    () => getZoneMapMarkers(tricycleFareRecords, zoneId).length,
    [tricycleFareRecords, zoneId]
  );

  const awaitingCount = useMemo(
    () => zoneRecords.filter((r) => isRecordLocationPending(r)).length,
    [zoneRecords]
  );

  const hiddenCount = useMemo(
    () => filterFareRecordsByStatus(zoneRecords, "hidden").length,
    [zoneRecords]
  );

  const allPendingByZone = useMemo(() => {
    const entries = getPendingVerificationRecords(tricycleFareRecords, activeTricycleFareZones);
    const map = new Map<
      string,
      { zoneId: string; zoneName: string; municipality?: string; items: typeof entries }
    >();
    for (const item of entries) {
      let group = map.get(item.zone.id);
      if (!group) {
        group = {
          zoneId: item.zone.id,
          zoneName: item.zone.name,
          municipality: item.zone.municipality,
          items: []
        };
        map.set(item.zone.id, group);
      }
      group.items.push(item);
    }
    return {
      total: entries.length,
      groups: Array.from(map.values())
    };
  }, [tricycleFareRecords, activeTricycleFareZones]);

  const discountLabel = activeZone?.discountColumnLabel || ILAYA_II_DISCOUNT_COLUMN_LABEL;
  const zoneLocationLabel = [activeZone?.municipality, activeZone?.province, activeZone?.country]
    .filter(Boolean)
    .join(", ");

  const handleSelectDestination = (recordId: string | null, explicitSubId?: string | null) => {
    setSelectedRecordId(recordId);
    if (!recordId) {
      setSelectedSublocationId(null);
      return;
    }
    if (explicitSubId !== undefined) {
      setSelectedSublocationId(explicitSubId);
    } else {
      const rec = zoneRecords.find((r) => r.id === recordId);
      const matchedSub = rec ? findMatchingSublocation(rec, search) : null;
      setSelectedSublocationId(matchedSub ? matchedSub.id : null);
    }
    setFocusNonce((n) => n + 1);
  };

  const handleFocusPendingInZone = () => {
    setStatusFilter("pending");
    setExpandAllList(true);
    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <SubHeader
        title="Tricycle Fare Matrix Portal"
        subtitle={
          activeZone
            ? `${activeZone.name}${zoneLocationLabel ? ` · ${zoneLocationLabel}` : ""}`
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
                data-testid="tfm_zone_heading"
                style={{
                  margin: 0,
                  fontFamily: '"Playfair Display", Georgia, serif',
                  fontSize: "1.35rem",
                  fontWeight: 800
                }}
              >
                {activeZone ? activeZone.name : "ILAYA II ZONE"}
              </h2>
              {zoneLocationLabel ? (
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {zoneLocationLabel} · Official Fare Matrix
                </div>
              ) : null}
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="label-xs">
                {plottableMarkerCount > plottableCount
                  ? "ENTRIES · MAP PINS"
                  : "DESTINATIONS · VERIFIED PINS"}
              </div>
              <div className="title-md" style={{ color: "var(--primary)" }}>
                {zoneRecords.length} · <span style={{ color: "var(--leaf)" }}>{plottableMarkerCount}</span>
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
                    data-testid={`tfm_zone_tab_${zone.id}`}
                    className={`filter-chip${activeZone?.id === zone.id ? " active" : ""}`}
                    onClick={() => {
                      openTricycleZonePortal(zone.id);
                      setSelectedRecordId(null);
                      setSelectedSublocationId(null);
                      setSearch("");
                      setStatusFilter("all");
                    }}
                  >
                    {zone.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div
            className="body-sm row-between"
            style={{
              borderRadius: 10,
              background: "var(--surface-2)",
              padding: "8px 10px",
              gap: 8,
              flexWrap: "wrap"
            }}
          >
            <span>
              Select any marker on the map or destination below to inspect official{" "}
              <strong>{activeZone?.name || "ILAYA II ZONE"}</strong> fares.{" "}
              {awaitingCount > 0
                ? `${awaitingCount} destination${awaitingCount === 1 ? " is" : "s are"} marked ${LOCATION_PENDING_LABEL}.`
                : "All destinations have verified coordinates."}
            </span>
            {awaitingCount > 0 ? (
              <button
                type="button"
                className="tfm-map-pending-toggle"
                data-testid="tfm_header_view_pending_btn"
                onClick={handleFocusPendingInZone}
              >
                ⏳ View {awaitingCount} Pending Verification
              </button>
            ) : null}
          </div>
        </div>

        {/* Interactive Zone Map + Synchronized Searchable Destination List */}
        <div
          ref={mapSectionRef}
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
              {awaitingCount > 0
                ? `${plottableMarkerCount} ON MAP · ${awaitingCount} PENDING VERIFICATION`
                : `${plottableMarkerCount} MAP PINS · ALL ${zoneRecords.length} ENTRIES VERIFIED`}
            </span>
          </div>

          <div className="tfm-map-layout">
            <TricycleZoneFareMap
              zoneId={zoneId}
              zoneName={activeZone?.name || "ILAYA II ZONE"}
              records={zoneRecords}
              selectedRecordId={selectedRecordId}
              selectedSublocationId={selectedSublocationId}
              onSelectRecord={handleSelectDestination}
              defaultStyle={prefs.mapStyle}
              focusNonce={focusNonce}
            />

            <div className="tfm-dest-sidebar">
              <div className="stack-6">
                <div className="row-between" style={{ gap: 8 }}>
                  <label htmlFor="tfm-destination-search" className="label-xs">
                    DESTINATION SEARCH &amp; STATUS
                  </label>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {filteredRecords.length} of {zoneRecords.length}
                    </span>
                    {filteredRecords.length > 5 ? (
                      <button
                        type="button"
                        className="tfm-list-expand-btn"
                        data-testid="tfm_expand_list_btn"
                        onClick={() => setExpandAllList((v) => !v)}
                      >
                        {expandAllList ? "Compact List" : "Show All"}
                      </button>
                    ) : null}
                  </div>
                </div>
                <input
                  id="tfm-destination-search"
                  data-testid="tfm_search_input"
                  className="field-input"
                  type="search"
                  placeholder={
                    zoneId === SEASIDE_ZONE_ID
                      ? "Search destination (e.g., SANTOL, CAPITOL, LAYLAY, CAWIT)…"
                      : zoneId === ILAYA_I_ZONE_ID
                        ? "Search destination (e.g., DAYPAY, BALIMBING, PAWA, BANTAY, PUYOG)…"
                        : zoneId === RIVERSIDE_ZONE_ID
                          ? "Search destination (e.g., BANTAD, LUPAC, PORAS, BALOGO, BULIASNIN)…"
                          : zoneId === POBLACION_ZONE_ID
                            ? "Search area or stop (e.g., MERCADO, MURALLON, ISOK I, ISOK II, TAMPUS, HIGH TOWN, MAYGAYO)…"
                            : "Search destination (e.g., MAYBO, DAIG, CROSSING)…"
                  }
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div className="chip-scroll" data-testid="tfm_status_filter_bar">
                  <button
                    type="button"
                    data-testid="tfm_filter_all"
                    className={`filter-chip${statusFilter === "all" ? " active" : ""}`}
                    onClick={() => setStatusFilter("all")}
                  >
                    All ({zoneRecords.length})
                  </button>
                  {awaitingCount > 0 ? (
                    <button
                      type="button"
                      data-testid="tfm_filter_pending"
                      className={`filter-chip${statusFilter === "pending" ? " active" : ""}`}
                      onClick={() => {
                        setStatusFilter("pending");
                        setExpandAllList(true);
                      }}
                    >
                      ⏳ Pending Verification ({awaitingCount})
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="tfm_filter_verified"
                    className={`filter-chip${statusFilter === "verified" ? " active" : ""}`}
                    onClick={() => setStatusFilter("verified")}
                  >
                    📍 On Map ({plottableCount})
                  </button>
                  {hiddenCount > 0 ? (
                    <button
                      type="button"
                      data-testid="tfm_filter_hidden"
                      className={`filter-chip${statusFilter === "hidden" ? " active" : ""}`}
                      onClick={() => setStatusFilter("hidden")}
                    >
                      Marker Hidden ({hiddenCount})
                    </button>
                  ) : null}
                </div>
              </div>

              {statusFilter === "pending" && filteredRecords.length > 0 ? (
                <div
                  className="body-sm"
                  data-testid="tfm_pending_filter_notice"
                  style={{
                    borderRadius: 10,
                    padding: "8px 10px",
                    background: "rgba(217, 119, 6, 0.12)",
                    border: "1px solid rgba(217, 119, 6, 0.35)",
                    color: "var(--ink)"
                  }}
                >
                  Showing all <strong>{filteredRecords.length}</strong> destination
                  {filteredRecords.length === 1 ? "" : "s"} in{" "}
                  <strong>{activeZone?.name}</strong> with{" "}
                  <strong>{LOCATION_PENDING_LABEL}</strong>. Tap any item to open its official fare popup.
                </div>
              ) : null}

              <div
                className={`tfm-dest-list${expandAllList || statusFilter === "pending" ? " is-expanded" : ""}`}
                data-testid="tfm_destination_list"
              >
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
                      {statusFilter !== "all"
                        ? "Try switching the status filter or clearing your search query."
                        : `Clear your search query to view all destinations in ${activeZone?.name || "ILAYA II ZONE"}.`}
                    </p>
                    {(search.trim() || statusFilter !== "all") ? (
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 34, padding: "0 12px", marginTop: 8 }}
                        onClick={() => {
                          setSearch("");
                          setStatusFilter("all");
                        }}
                      >
                        Show all destinations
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
                              ? rec.sublocations?.length
                                ? `📍 ${rec.sublocations.length} Map Pins`
                                : "📍 Map Pin"
                              : rec.locationVerified
                                ? "Marker Hidden"
                                : "⏳ Pending Verification"}
                          </span>
                        </div>
                        <div className="tfm-dest-item-coord">
                          {rec.sublocations?.length
                            ? `${rec.sublocations.length} areas mapped · ${formatRecordCoordLabel(rec)}`
                            : formatRecordCoordLabel(rec)}
                        </div>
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
              {statusFilter === "pending" ? " · Pending Verification Only" : ""}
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
                Reset your filters to view all official {activeZone?.name || "ILAYA II ZONE"}{" "}
                destinations.
              </p>
              {(search.trim() || statusFilter !== "all") ? (
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 36, padding: "0 14px", marginTop: 10 }}
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                  }}
                >
                  Reset filters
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
                          <div className="tfm-row-coord">
                            {rec.sublocations?.length
                              ? `${rec.sublocations.length} grouped pins (${rec.sublocations.map((s) => s.name).join(", ")}) · ${formatRecordCoordLabel(rec)}`
                              : formatRecordCoordLabel(rec)}
                          </div>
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

        {/* Pending Location Verification Directory (only shown for zones with awaiting records) */}
        {awaitingCount > 0 ? (
          <div className="moryon-card pad-14 stack-10" data-testid="tfm_all_pending_card">
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <div>
                <div className="title-md">
                  Destinations Pending Location Verification ({awaitingCount})
                </div>
                <div className="body-sm">
                  Official fares in {activeZone?.name || "this zone"} awaiting admin GPS coordinate verification.
                </div>
              </div>
              <span className="tfm-coord-pill is-pending">⏳ {LOCATION_PENDING_LABEL}</span>
            </div>

            <div className="stack-10">
              {allPendingByZone.groups
                .filter((group) => group.zoneId === zoneId)
                .map((group) => (
                  <div
                    key={group.zoneId}
                    className="tfm-pending-zone-group"
                    data-testid={`tfm_all_pending_group_${group.zoneId}`}
                  >
                    <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                      <div className="row" style={{ gap: 6 }}>
                        <strong style={{ fontSize: "0.84rem" }}>{group.zoneName}</strong>
                        {group.municipality ? (
                          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                            · {group.municipality}
                          </span>
                        ) : null}
                      </div>
                      <span className="label-xs" style={{ color: "#b45309" }}>
                        {group.items.length} PENDING
                      </span>
                    </div>

                    <div className="tfm-pending-grid">
                      {group.items.map(({ record }) => (
                        <button
                          key={record.id}
                          type="button"
                          data-testid={`tfm_all_pending_item_${record.id}`}
                          className="tfm-pending-card-btn"
                          onClick={() => {
                            setStatusFilter("pending");
                            setExpandAllList(true);
                            setSelectedRecordId(record.id);
                            setFocusNonce((n) => n + 1);
                            mapSectionRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "start"
                            });
                          }}
                        >
                          <div className="row-between" style={{ gap: 8 }}>
                            <span className="tfm-dest-item-name">{record.destination}</span>
                            <span className="tfm-dest-item-reg">
                              {formatMatrixPeso(record.regularFare)}
                            </span>
                          </div>
                          <div className="row-between" style={{ gap: 8, fontSize: "0.7rem" }}>
                            <span style={{ color: "var(--leaf)", fontWeight: 700 }}>
                              Discounted: {formatMatrixPeso(record.discountedFare)}
                            </span>
                            <span style={{ color: "#b45309", fontWeight: 700 }}>
                              {LOCATION_PENDING_LABEL}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ) : null}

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

