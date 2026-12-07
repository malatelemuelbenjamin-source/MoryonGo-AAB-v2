import React, { useEffect, useMemo, useRef, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { TricycleZoneFareMap } from "../../components/fare/TricycleZoneFareMap";
import { useMoryon } from "../../context/MoryonContext";
import {
  ILAYA_I_ZONE_ID,
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_ZONE_ID,
  POBLACION_ZONE_ID,
  RIVERSIDE_ZONE_ID,
  SEASIDE_ZONE_ID,
  SPECIAL_ZONE_I_ID,
  SPECIAL_ZONE_II_ID,
  filterFareRecordsByStatus,
  filterFareRecordsByZoneAndQuery,
  findMatchingSublocation,
  formatMatrixPeso,
  formatPublicRecordCoordLabel,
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

  const listOnlyCount = useMemo(
    () => zoneRecords.filter((r) => isRecordLocationPending(r)).length,
    [zoneRecords]
  );

  const hiddenCount = useMemo(
    () => filterFareRecordsByStatus(zoneRecords, "hidden").length,
    [zoneRecords]
  );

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
                {activeZone?.origin ? (
                  <span
                    className="status-pill"
                    data-testid="tfm_zone_origin_badge"
                    style={{
                      background: "rgba(29, 78, 216, 0.14)",
                      color: "#1d4ed8",
                      border: "1px solid rgba(29, 78, 216, 0.3)"
                    }}
                  >
                    ★ ORIGIN: {activeZone.origin.name.toUpperCase()}
                  </span>
                ) : null}
                {zoneId === SPECIAL_ZONE_II_ID ? (
                  <span
                    className="status-pill"
                    data-testid="tfm_zone_directional_badge"
                    style={{
                      background: "rgba(15, 118, 110, 0.14)",
                      color: "#0f766e",
                      border: "1px solid rgba(15, 118, 110, 0.32)"
                    }}
                  >
                    ⇄ DIRECTIONAL: BAYAN ↔ MANSIWAT
                  </span>
                ) : null}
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
                  {activeZone?.origin
                    ? `Origin: ${activeZone.origin.name} · ${zoneLocationLabel} · Official Fare Matrix`
                    : `${zoneLocationLabel} · Official Fare Matrix`}
                </div>
              ) : null}
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="label-xs">
                {plottableMarkerCount > plottableCount
                  ? "ENTRIES · MAP PINS"
                  : "OFFICIAL FARES · MAP PINS"}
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
              {activeZone?.origin ? (
                <>
                  Every destination fare is measured from{" "}
                  <strong>{activeZone.origin.name}</strong>. Select any marker on the map or
                  destination below to inspect official{" "}
                  <strong>{activeZone.name}</strong> fares and road route.{" "}
                </>
              ) : zoneId === SPECIAL_ZONE_II_ID ? (
                <>
                  Official <strong>directional fare corridor</strong> between{" "}
                  <strong>BAYAN</strong> (Boac Town Proper) and <strong>MANSIWAT</strong>. Outbound
                  and return fares differ — select a direction below to inspect its route and official fare.{" "}
                </>
              ) : (
                <>
                  Select any marker on the map or destination below to inspect official{" "}
                  <strong>{activeZone?.name || "ILAYA II ZONE"}</strong> fares.{" "}
                </>
              )}
              {listOnlyCount > 0
                ? `All ${zoneRecords.length} official MTRB fares are published (${plottableMarkerCount} pinned on map · ${listOnlyCount} in fare list).`
                : `All ${zoneRecords.length} official MTRB destinations are pinned directly on the map.`}
            </span>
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
                Tap any destination marker or choose from the searchable list to view official fares.
              </div>
            </div>
            <span className="label-xs" style={{ color: "var(--leaf)" }}>
              {`${plottableMarkerCount} MAP PINS · ${zoneRecords.length} OFFICIAL FARES`}
            </span>
          </div>

          {zoneId === SPECIAL_ZONE_II_ID && zoneRecords.length > 0 ? (
            <div
              className="row"
              style={{ gap: 8, flexWrap: "wrap" }}
              data-testid="tfm_directional_quick_bar"
            >
              {zoneRecords.map((rec) => {
                const isSelected = selectedRecordId === rec.id;
                const isReturn = rec.destination.toUpperCase().startsWith("MANSIWAT");
                return (
                  <button
                    key={rec.id}
                    type="button"
                    className={`filter-chip${isSelected ? " active" : ""}`}
                    data-testid={`tfm_dir_quick_${rec.id}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectDestination(rec.id)}
                  >
                    {isReturn ? "←" : "→"} {rec.destination} · {formatMatrixPeso(rec.regularFare)}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="tfm-map-layout">
            <TricycleZoneFareMap
              zoneId={zoneId}
              zoneName={activeZone?.name || "ILAYA II ZONE"}
              zoneOrigin={activeZone?.origin ?? null}
              zoneCapacityNotice={activeZone?.passengerCapacityNotice ?? null}
              records={zoneRecords}
              selectedRecordId={selectedRecordId}
              selectedSublocationId={selectedSublocationId}
              onSelectRecord={handleSelectDestination}
              defaultStyle={prefs.mapStyle}
              focusNonce={focusNonce}
              isAdminMode={false}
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
                            : zoneId === SPECIAL_ZONE_I_ID
                              ? "Search destination from Cawit Crossing (e.g., Cawit Ilaya, Purok 7, Mangyan, Tugos, Kansurok, Duyay, Alulod, Banhigan)…"
                              : zoneId === SPECIAL_ZONE_II_ID
                                ? "Search Special Zone II (e.g., Bayan, Mansiwat, Bayan - Mansiwat, Mansiwat - Bayan)…"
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
                  <button
                    type="button"
                    data-testid="tfm_filter_verified"
                    className={`filter-chip${statusFilter === "verified" ? " active" : ""}`}
                    onClick={() => setStatusFilter("verified")}
                  >
                    📍 On Map ({plottableCount})
                  </button>
                  {listOnlyCount > 0 ? (
                    <button
                      type="button"
                      data-testid="tfm_filter_list_only"
                      className={`filter-chip${statusFilter === "pending" ? " active" : ""}`}
                      onClick={() => {
                        setStatusFilter("pending");
                        setExpandAllList(true);
                      }}
                    >
                      📋 Fare List ({listOnlyCount})
                    </button>
                  ) : null}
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
                                  : "is-verified"
                            }`}
                          >
                            {plottable
                              ? rec.sublocations?.length
                                ? `📍 ${rec.sublocations.length} Map Pins`
                                : "📍 Map Pin"
                              : rec.locationVerified
                                ? "Marker Hidden"
                                : "✓ Official Fare"}
                          </span>
                        </div>
                        <div className="tfm-dest-item-coord">
                          {rec.sublocations?.length
                            ? `${rec.sublocations.length} areas mapped · ${formatPublicRecordCoordLabel(rec)}`
                            : formatPublicRecordCoordLabel(rec)}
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
              {statusFilter === "pending" ? " · Fare List Only" : ""}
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
                    <th scope="col">
                      {activeZone?.origin
                        ? `Destination From ${activeZone.origin.name
                            .toLowerCase()
                            .replace(/\b\w/g, (c) => c.toUpperCase())}`
                        : "Destination"}
                    </th>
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
                              ? `${rec.sublocations.length} grouped pins (${rec.sublocations.map((s) => s.name).join(", ")}) · ${formatPublicRecordCoordLabel(rec)}`
                              : formatPublicRecordCoordLabel(rec)}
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

        {/* Official Separate Special Night Trip Fare Notice (shown strictly for zones defining one) */}
        {activeZone?.nightTripNotice ? (
          <div
            className="moryon-card pad-14 stack-10"
            data-testid="tfm_night_trip_notice_card"
            style={{ borderColor: "rgba(30, 58, 138, 0.38)" }}
          >
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span aria-hidden="true">🌙</span>
                <div className="title-md">{activeZone.nightTripNotice.title}</div>
              </div>
              <span
                className="status-pill"
                style={{
                  background: "rgba(30, 58, 138, 0.14)",
                  color: "#1e40af",
                  border: "1px solid rgba(30, 58, 138, 0.3)"
                }}
              >
                {activeZone.nightTripNotice.operatingPeriod}
              </span>
            </div>

            <div className="tfm-night-notice-grid">
              <div className="tfm-night-notice-cell">
                <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  OPERATING PERIOD
                </span>
                <strong style={{ fontSize: "0.95rem", color: "var(--ink)" }}>
                  {activeZone.nightTripNotice.operatingPeriod}
                </strong>
              </div>
              <div className="tfm-night-notice-cell">
                <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {activeZone.nightTripNotice.baseDistanceLabel.toUpperCase()}
                </span>
                <strong
                  style={{ fontSize: "1.05rem", color: "var(--primary)" }}
                  data-testid="tfm_night_trip_base_fare"
                >
                  {formatMatrixPeso(activeZone.nightTripNotice.baseFare)}
                </strong>
              </div>
              <div className="tfm-night-notice-cell">
                <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  ADDITIONAL DISTANCE
                </span>
                <strong
                  style={{ fontSize: "0.9rem", color: "var(--ink)" }}
                  data-testid="tfm_night_trip_additional"
                >
                  {activeZone.nightTripNotice.additionalLabel}
                </strong>
              </div>
            </div>

            {activeZone.nightTripNotice.note ? (
              <p className="body-sm" style={{ margin: 0 }}>
                {activeZone.nightTripNotice.note}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Official Passenger Capacity Notice (scoped strictly to zones defining one) */}
        {activeZone?.passengerCapacityNotice ? (
          <div
            className="moryon-card pad-14 stack-6"
            data-testid="tfm_capacity_notice_card"
            style={{ borderColor: "rgba(180, 83, 9, 0.4)" }}
          >
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="row" style={{ gap: 6 }}>
                <span aria-hidden="true">👥</span>
                <span className="label-xs" style={{ color: "#b45309", fontWeight: 800 }}>
                  OFFICIAL PASSENGER CAPACITY NOTICE · {activeZone.name}
                </span>
              </div>
              <span className="status-pill verified">MAX 5 PASSENGERS</span>
            </div>
            <div
              className="title-md"
              style={{ letterSpacing: "0.02em" }}
              data-testid="tfm_capacity_notice_text"
            >
              {activeZone.passengerCapacityNotice}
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

