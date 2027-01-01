import React, { useMemo, useState } from "react";
import { MUNI_CENTERS, modeLabel, statusLabel } from "../constants/marinduque";
import { useMoryon } from "../context/MoryonContext";
import { latestDriverFare } from "../engines/tripPlanner";
import type { AllowedOrAllMode } from "../types/moryon";
import { applyFareType, formatPeso, haversineKm } from "../utils/geoMath";

export const RoutesScreen: React.FC = () => {
  const {
    mergedRoutes,
    terminalsAndPorts,
    stops,
    fareReports,
    savedRouteIds,
    toggleSaveRoute,
    userLiveTelemetry,
    locateUserOnMap,
    originPoint,
    prefs,
    setHighlightedRouteId,
    setSelectedStop,
    clearTripPlan,
    planAndFocusTrip,
    setCamera,
    setFollowUserLocation,
    navigateTab,
    setActiveModal,
    shareTextOrCopy
  } = useMoryon();

  const [viewMode, setViewMode] = useState<"routes" | "terminals">("routes");
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState<AllowedOrAllMode>("all");
  const [routeFilter, setRouteFilter] = useState<"all" | "near_you" | "observed" | "saved">("all");
  const [routeSort, setRouteSort] = useState<"nearest" | "name">("nearest");
  const [muniFilter, setMuniFilter] = useState("All");
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);
  const [dirBack, setDirBack] = useState<Record<string, boolean>>({});

  const hasRealGps = userLiveTelemetry.hasRealFix && userLiveTelemetry.displayLocation !== null;
  const refLat = hasRealGps ? userLiveTelemetry.displayLocation!.lat : MUNI_CENTERS[0][1];
  const refLng = hasRealGps ? userLiveTelemetry.displayLocation!.lng : MUNI_CENTERS[0][2];

  const proxMap = useMemo(() => {
    const map = new Map<string, { stop: (typeof stops)[number] | null; km: number }>();
    for (const r of mergedRoutes) {
      let bestStop: (typeof stops)[number] | null = null;
      let bestKm = Infinity;
      for (const sid of r.stopIds || []) {
        const st = stops.find((s) => s.id === sid);
        if (!st) continue;
        const d = haversineKm(refLat, refLng, st.lat, st.lng);
        if (d < bestKm) {
          bestKm = d;
          bestStop = st;
        }
      }
      map.set(r.id, { stop: bestStop, km: bestKm });
    }
    return map;
  }, [mergedRoutes, stops, refLat, refLng]);

  const q = search.trim().toLowerCase();

  const filteredTerminals = useMemo(() => {
    return terminalsAndPorts.filter((t) => {
      if (muniFilter !== "All" && t.municipality !== muniFilter) return false;
      if (modeFilter !== "all" && t.mode !== modeFilter) return false;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !(t.municipality || "").toLowerCase().includes(q) &&
        !(t.barangay || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [terminalsAndPorts, muniFilter, modeFilter, q]);

  const filteredRoutes = useMemo(() => {
    const list = mergedRoutes.filter((r) => {
      if (modeFilter !== "all" && r.mode !== modeFilter) return false;
      const matchQ =
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.code || "").toLowerCase().includes(q) ||
        (r.origin || "").toLowerCase().includes(q) ||
        (r.destination || "").toLowerCase().includes(q);
      if (!matchQ) return false;
      if (routeFilter === "near_you") return hasRealGps && (proxMap.get(r.id)?.km ?? Infinity) <= 6.0;
      if (routeFilter === "observed") return !!latestDriverFare(fareReports, r.id, "all");
      if (routeFilter === "saved") return savedRouteIds.includes(r.id);
      return true;
    });

    return [...list].sort((a, b) =>
      routeSort === "name"
        ? a.name.localeCompare(b.name)
        : (proxMap.get(a.id)?.km ?? Infinity) - (proxMap.get(b.id)?.km ?? Infinity)
    );
  }, [mergedRoutes, modeFilter, q, routeFilter, routeSort, proxMap, fareReports, savedRouteIds, hasRealGps]);

  if (viewMode === "terminals") {
    return (
      <>
        <header className="tab-header stack-10">
          <div className="row-between" style={{ flexWrap: "wrap" }}>
            <div>
              <h1>Routes &amp; Ports</h1>
              <p className="body-sm">Marinduque Jeepney, Tricycle &amp; Ferry hubs</p>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <button className="filter-chip" type="button" onClick={() => setViewMode("routes")}>
                Routes ({mergedRoutes.length})
              </button>
              <button className="filter-chip active" type="button" onClick={() => setViewMode("terminals")}>
                Terminals ({terminalsAndPorts.length})
              </button>
            </div>
          </div>
          <div className="row" style={{ gap: 6, alignItems: "center" }}>
            <input
              className="field-input grow"
              type="search"
              placeholder="Search terminals, ports, or towns…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="card-close-btn"
                aria-label="Clear terminal search"
                onClick={() => setSearch("")}
              >
                ✕
              </button>
            )}
          </div>
          <div className="chip-scroll">
            {(
              [
                ["all", "All Modes"],
                ["jeepney", "Jeepney"],
                ["tricycle", "Tricycle"],
                ["ferry", "Ferry"]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                className={`filter-chip secondary${modeFilter === k ? " active" : ""}`}
                type="button"
                onClick={() => setModeFilter(k)}
              >
                {lbl}
              </button>
            ))}
            {["All", ...MUNI_CENTERS.map(([m]) => m)].map((m) => (
              <button
                key={m}
                className={`filter-chip${muniFilter === m ? " active" : ""}`}
                type="button"
                onClick={() => setMuniFilter(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </header>

        <div className="scroll-body">
          {filteredTerminals.length === 0 ? (
            <div className="moryon-card pad-14" style={{ textAlign: "center", padding: 24 }}>
              <div className="title-sm">No matching terminals or ports</div>
              <p className="body-sm">Try clearing your search or selecting All municipalities.</p>
            </div>
          ) : (
            filteredTerminals.map((t, idx) => {
              const km = haversineKm(refLat, refLng, t.lat, t.lng);
              return (
                <div
                  key={t.id}
                  className="moryon-card pad-14 stack-10 route-card-animated"
                  style={{ "--card-i": Math.min(idx, 10) } as React.CSSProperties}
                >
                  <div className="row-between">
                    <div className="row" style={{ gap: 6 }}>
                      <span className={`mode-badge ${t.mode}`}>{modeLabel(t.mode)}</span>
                      <span className={`status-pill ${t.verificationStatus || "verified"}`}>
                        {statusLabel(t.verificationStatus || "verified")}
                      </span>
                    </div>
                    <span className="body-sm">
                      {km.toFixed(1)} km {hasRealGps ? "away (direct)" : "from Boac ref"}
                    </span>
                  </div>
                  <div>
                    <div className="title-md">{t.name}</div>
                    <div className="body-sm">
                      {t.municipality}, Marinduque{t.barangay ? ` · ${t.barangay}` : ""}
                    </div>
                    <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                      Hours: {t.operatingHours || "Schedule not yet verified"}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      className="outline-btn"
                      type="button"
                      style={{ minHeight: 38 }}
                      onClick={() => {
                        setFollowUserLocation(false);
                        setCamera({ lat: t.lat, lng: t.lng, zoom: 14.5 });
                        navigateTab("map");
                      }}
                    >
                      Show on map
                    </button>
                    <button
                      className="crimson-btn"
                      type="button"
                      style={{ minHeight: 38 }}
                      onClick={() => {
                        planAndFocusTrip(originPoint, { name: t.name, lat: t.lat, lng: t.lng });
                        navigateTab("map");
                      }}
                    >
                      Directions
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <header className="tab-header stack-10">
        <div className="row-between" style={{ flexWrap: "wrap" }}>
          <div>
            <h1>Routes &amp; Ports</h1>
            <p className="body-sm">Jeepney, Tricycle &amp; Ferry · Tap to inspect details</p>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button className="filter-chip active" type="button" onClick={() => setViewMode("routes")}>
              Routes ({mergedRoutes.length})
            </button>
            <button className="filter-chip" type="button" onClick={() => setViewMode("terminals")}>
              Terminals ({terminalsAndPorts.length})
            </button>
          </div>
        </div>

        <div className="row" style={{ gap: 6, alignItems: "center" }}>
          <input
            className="field-input grow"
            type="search"
            placeholder="Search routes, towns, or codes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="card-close-btn"
              aria-label="Clear route search"
              onClick={() => setSearch("")}
            >
              ✕
            </button>
          )}
        </div>

        <div className="chip-scroll">
          {(
            [
              ["all", "All Modes"],
              ["jeepney", "Jeepney"],
              ["tricycle", "Tricycle"],
              ["ferry", "Ferry"]
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              className={`filter-chip secondary${modeFilter === k ? " active" : ""}`}
              type="button"
              onClick={() => setModeFilter(k)}
            >
              {lbl}
            </button>
          ))}
          {(
            [
              ["all", `All (${mergedRoutes.length})`],
              ["near_you", "Near you"],
              ["observed", "Driver fares"],
              ["saved", `Saved (${savedRouteIds.length})`]
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              className={`filter-chip${routeFilter === k ? " active" : ""}`}
              type="button"
              onClick={() => setRouteFilter(k)}
            >
              {lbl}
            </button>
          ))}
          <button
            className={`filter-chip secondary${routeSort === "nearest" ? " active" : ""}`}
            type="button"
            onClick={() => setRouteSort((s) => (s === "nearest" ? "name" : "nearest"))}
          >
            {routeSort === "nearest" ? "Sort: Nearest" : "Sort: A–Z"}
          </button>
        </div>
      </header>

      <div className="scroll-body">
        {routeFilter === "near_you" && !hasRealGps ? (
          <div className="moryon-card pad-14 stack-8" style={{ textAlign: "center", padding: 24 }}>
            <div className="title-sm">Live GPS required for routes near you</div>
            <p className="body-sm">
              Enable your phone&apos;s real GPS location so MoryonGo can measure true distance from your actual position (never guessed).
            </p>
            <div>
              <button
                type="button"
                className="crimson-btn"
                style={{ width: "auto", padding: "0 16px" }}
                onClick={() => locateUserOnMap({ openSmartRide: false })}
              >
                📡 Start Live GPS
              </button>
            </div>
          </div>
        ) : filteredRoutes.length === 0 ? (
          <div className="moryon-card pad-14" style={{ textAlign: "center", padding: 24 }}>
            <div className="title-sm">No routes found for this filter</div>
            <p className="body-sm">
              Only verified Jeepney, Tricycle &amp; Ferry corridors are listed. Admins can add routes in Live Transport Dashboard.
            </p>
          </div>
        ) : (
          filteredRoutes.map((r, idx) => {
            const saved = savedRouteIds.includes(r.id);
            const expanded = expandedRouteId === r.id;
            const fare = latestDriverFare(fareReports, r.id, "all");
            const amt = fare ? applyFareType(fare.fareRegular, prefs.fareType) : null;
            const stopNames = (r.stopIds || []).map((id) => stops.find((s) => s.id === id)?.name || id);
            const prox = proxMap.get(r.id);
            const isBack = !!dirBack[r.id];
            const orderedStops = (r.stopIds || []).map((id) => stops.find((s) => s.id === id) || { id, name: id });
            const displayStops = isBack ? [...orderedStops].reverse() : orderedStops;

            return (
              <div
                key={r.id}
                className="moryon-card pad-14 stack-10 route-card-animated"
                style={{ "--card-i": Math.min(idx, 10) } as React.CSSProperties}
              >
                <div className="row-between">
                  <div className="row" style={{ gap: 6 }}>
                    <span className="route-pill" style={{ background: r.color || "#B3122C" }}>
                      {r.code || "MRQ"}
                    </span>
                    <span className={`mode-badge ${r.mode}`}>{modeLabel(r.mode)}</span>
                    <span className={`status-pill ${r.verificationStatus || "verified"}`}>
                      {statusLabel(r.verificationStatus || "verified")}
                    </span>
                  </div>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 36, padding: "0 12px", borderRadius: 10 }}
                    onClick={() => toggleSaveRoute(r.id)}
                  >
                    {saved ? "★ Saved" : "☆ Save"}
                  </button>
                </div>

                <div
                  style={{ cursor: "pointer" }}
                  onClick={() => setExpandedRouteId((cur) => (cur === r.id ? null : r.id))}
                >
                  <div className="title-md">{r.name}</div>
                  {prox && prox.stop && Number.isFinite(prox.km) && (
                    <div className="body-sm" style={{ color: hasRealGps ? "var(--leaf)" : "var(--ink-soft)", fontWeight: 700 }}>
                      {hasRealGps
                        ? `Nearest boarding: ${prox.stop.name} · ${prox.km.toFixed(1)} km from you (direct)`
                        : `Boarding stop: ${prox.stop.name} · ${prox.km.toFixed(1)} km from Boac ref (GPS off)`}
                    </div>
                  )}
                  <div className="body-sm">
                    {Number(r.distanceKm || 0).toFixed(1)} km · {stopNames.length} stops ·{" "}
                    {fare
                      ? `Operator ${fare.authorName} (#${fare.driverBodyNumber})`
                      : "Confirm fare with operator"}
                  </div>
                </div>

                <div className="row-between">
                  {amt ? (
                    <div>
                      <strong style={{ color: "var(--primary)" }}>{formatPeso(amt)}</strong>{" "}
                      <span className="body-sm">
                        {prefs.fareType === "discounted" ? "(Discounted)" : "(Regular)"}
                      </span>
                    </div>
                  ) : (
                    <span className="status-pill verified" style={{ fontSize: "0.66rem" }}>
                      Fare Matrix
                    </span>
                  )}
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      className="outline-btn"
                      type="button"
                      style={{ width: "auto", minHeight: 36, padding: "0 10px", borderRadius: 10 }}
                      onClick={() => setActiveModal({ type: "fare_calculator", initialRouteId: r.id })}
                    >
                      🧮 Fare
                    </button>
                    <button
                      className="outline-btn"
                      type="button"
                      style={{ width: "auto", minHeight: 36, padding: "0 10px", borderRadius: 10 }}
                      onClick={() => setActiveModal({ type: "route_details", routeId: r.id })}
                    >
                      Details
                    </button>
                    <button
                      className="outline-btn"
                      type="button"
                      style={{ width: "auto", minHeight: 36, padding: "0 12px", borderRadius: 10 }}
                      onClick={() => {
                        clearTripPlan();
                        setSelectedStop(null);
                        setHighlightedRouteId(r.id);
                        navigateTab("map");
                      }}
                    >
                      Map
                    </button>
                  </div>
                </div>

                <div className={`route-stops-collapse${expanded ? " open" : ""}`} aria-hidden={!expanded}>
                  <div className="route-stops-collapse-inner">
                    <div className="stack-8" style={{ paddingTop: 2 }}>
                      <div className="h-divider" />
                      <div className="row-between">
                        <div className="label-xs">STOPS ALONG CORRIDOR</div>
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            className={`filter-chip${!isBack ? " active" : ""}`}
                            type="button"
                            tabIndex={expanded ? 0 : -1}
                            style={{ minHeight: 28, padding: "0 10px", fontSize: "0.74rem" }}
                            onClick={() => setDirBack((d) => ({ ...d, [r.id]: false }))}
                          >
                            Going
                          </button>
                          <button
                            className={`filter-chip${isBack ? " active" : ""}`}
                            type="button"
                            tabIndex={expanded ? 0 : -1}
                            style={{ minHeight: 28, padding: "0 10px", fontSize: "0.74rem" }}
                            onClick={() => setDirBack((d) => ({ ...d, [r.id]: true }))}
                          >
                            Back
                          </button>
                        </div>
                      </div>
                      {displayStops.map((st, i) => {
                        const isNear = hasRealGps && prox && prox.stop && prox.stop.id === st.id;
                        return (
                          <div
                            key={`${st.id}-${i}`}
                            className="body-sm"
                            style={{
                              color: isNear ? "var(--leaf)" : "var(--ink)",
                              fontWeight: isNear || i === 0 || i === displayStops.length - 1 ? 700 : 400
                            }}
                          >
                            {i + 1}. {st.name}{" "}
                            {isNear ? (
                              <span className="mode-badge tricycle" style={{ marginLeft: 4 }}>
                                Near you
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                      <button
                        className="outline-btn"
                        type="button"
                        tabIndex={expanded ? 0 : -1}
                        style={{ minHeight: 38 }}
                        onClick={() =>
                          shareTextOrCopy(
                            `MoryonGo ${r.code}: ${r.name}\nStops: ${displayStops.map((s) => s.name).join(" → ")}`,
                            r.name
                          )
                        }
                      >
                        ↗ Share route &amp; stops
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
};
