import React, { useMemo, useState } from "react";
import { FareCalculator } from "../../components/fare/FareCalculator";
import { SubHeader } from "../../components/SubHeader";
import { modeLabel } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import {
  ILAYA_I_ZONE_ID,
  ILAYA_II_ZONE_ID,
  POBLACION_ZONE_ID,
  RIVERSIDE_ZONE_ID,
  SEASIDE_ZONE_ID,
  SPECIAL_ZONE_I_ID,
  SPECIAL_ZONE_II_ID
} from "../../services/tricycleFareMatrixService";
import type { AllowedOrAllMode } from "../../types/moryon";
import { applyFareType, formatPeso } from "../../utils/geoMath";

export const FareGuideScreen: React.FC = () => {
  const {
    municipalities,
    allBarangays,
    mergedRoutes,
    fareReports,
    driverProfile,
    prefs,
    updatePrefs,
    openSubScreen,
    openTricycleZonePortal,
    goBackFromSub
  } = useMoryon();

  const [tab, setTab] = useState<"barangays" | "routes" | "calculator">("barangays");
  const [muniFilter, setMuniFilter] = useState<string>("All");
  const [modeFilter, setModeFilter] = useState<AllowedOrAllMode>("all");
  const [search, setSearch] = useState<string>("");

  const latestDriverFare = (targetId: string, mFilter: AllowedOrAllMode) =>
    fareReports.find(
      (r) => r.routeId === targetId && (mFilter === "all" || r.vehicleType === mFilter)
    ) || null;

  const total = allBarangays.length;

  const filteredMunis = useMemo(() => {
    const q = search.trim().toLowerCase();
    return municipalities
      .filter((m) => muniFilter === "All" || m.name === muniFilter)
      .map((m) => ({
        ...m,
        barangays: q
          ? m.barangays.filter(
              (b) => b.name.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
            )
          : m.barangays
      }))
      .filter((m) => m.barangays.length > 0);
  }, [municipalities, muniFilter, search]);

  const publishedCount = useMemo(
    () => allBarangays.filter((b) => !!latestDriverFare(b.id, modeFilter)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allBarangays, fareReports, modeFilter]
  );

  const filteredRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedRoutes.filter((r) => {
      const rep = latestDriverFare(r.id, modeFilter);
      const matchesMode = modeFilter === "all" || r.mode === modeFilter || rep?.vehicleType === modeFilter;
      if (!matchesMode) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.code || "").toLowerCase().includes(q) ||
        (r.origin || "").toLowerCase().includes(q) ||
        (r.destination || "").toLowerCase().includes(q) ||
        (r.municipality || "").toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedRoutes, fareReports, modeFilter, search]);

  return (
    <>
      <SubHeader
        title="Fare guide"
        subtitle={`Jeepney, Tricycle & Ferry · 6 municipalities · ${total} barangays`}
        onBack={goBackFromSub}
      />

      <div className="scroll-body">
        <div className="moryon-card pad-14 stack-10">
          <div className="label-xs" style={{ color: "var(--leaf)" }}>
            OFFICIAL FARES
          </div>
          <div className="chip-wrap">
            <button
              className={`filter-chip${prefs.fareType === "regular" ? " active" : ""}`}
              type="button"
              onClick={() => updatePrefs({ fareType: "regular" })}
            >
              Regular
            </button>
            <button
              className={`filter-chip${prefs.fareType === "discounted" ? " active" : ""}`}
              type="button"
              onClick={() => updatePrefs({ fareType: "discounted" })}
            >
              Student / Senior / PWD (Discounted)
            </button>
          </div>
          <div className="chip-wrap">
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
          </div>
          <div className="h-divider" />
          <div className="chip-wrap">
            <button
              className={`filter-chip${tab === "barangays" ? " active" : ""}`}
              type="button"
              onClick={() => setTab("barangays")}
            >
              Barangays ({total})
            </button>
            <button
              className={`filter-chip${tab === "routes" ? " active" : ""}`}
              type="button"
              onClick={() => setTab("routes")}
            >
              Routes ({filteredRoutes.length})
            </button>
            <button
              className={`filter-chip${tab === "calculator" ? " active" : ""}`}
              type="button"
              data-testid="fare_guide_calculator_tab"
              onClick={() => setTab("calculator")}
            >
              🧮 Fare Calculator
            </button>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(179,18,44,0.38)" }}
          onClick={() => openSubScreen("driver_portal")}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(179,18,44,0.12)",
                color: "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              🪪
            </div>
            <div className="grow">
              <div className="title-sm">
                {driverProfile
                  ? "Manage your published fares in Driver Portal"
                  : "Are you a Jeepney, Tricycle, or Ferry operator?"}
              </div>
              <div className="body-sm">
                Commuters cannot edit or save fares. Only registered Marinduque Jeepney, Tricycle &amp; Ferry operators can publish official fares.
              </div>
            </div>
            <span style={{ color: "var(--primary)" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(47,111,78,0.42)" }}
          data-testid="fare_guide_ilaya_ii_card"
          onClick={() => openTricycleZonePortal(ILAYA_II_ZONE_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "var(--leaf-soft)",
                color: "var(--leaf)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              🛺
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">ILAYA II ZONE · Tricycle Fare Matrix Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                View official destination fares, Regular Fare, and Senior Citizen/PWD Student Fare (No ID No Discount).
              </div>
            </div>
            <span style={{ color: "var(--leaf)" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(3,105,161,0.42)" }}
          data-testid="fare_guide_seaside_card"
          onClick={() => openTricycleZonePortal(SEASIDE_ZONE_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(3,105,161,0.12)",
                color: "#0369a1",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              🌊
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">SEASIDE ZONE · Tricycle Fare Matrix Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                Boac, Marinduque · 16 official destinations · Regular Fare &amp; Senior Citizen/PWD Student Fare (No I.D No Discount).
              </div>
            </div>
            <span style={{ color: "#0369a1" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(180,83,9,0.42)" }}
          data-testid="fare_guide_ilaya_i_card"
          onClick={() => openTricycleZonePortal(ILAYA_I_ZONE_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(180,83,9,0.12)",
                color: "#b45309",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              ⛰️
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">ILAYA I ZONE · Tricycle Fare Matrix Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                Boac, Marinduque · 19 official destinations · Regular Fare &amp; Senior Citizen/PWD Student Fare (No I.D No Discount).
              </div>
            </div>
            <span style={{ color: "#b45309" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(15,118,110,0.42)" }}
          data-testid="fare_guide_riverside_card"
          onClick={() => openTricycleZonePortal(RIVERSIDE_ZONE_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(15,118,110,0.12)",
                color: "#0f766e",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              🏞️
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">RIVERSIDE ZONE · Tricycle Fare Matrix Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                Boac, Marinduque · 23 official destinations · Regular Fare &amp; Senior Citizen/PWD Student Fare (No I.D No Discount).
              </div>
            </div>
            <span style={{ color: "#0f766e" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(179,18,44,0.42)" }}
          data-testid="fare_guide_poblacion_card"
          onClick={() => openTricycleZonePortal(POBLACION_ZONE_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(179,18,44,0.12)",
                color: "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              🏛️
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">POBLACION ZONE · Tricycle Fare Matrix Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                Boac, Marinduque · 4 official entries (8 mapped stops) · Regular Fare &amp; Senior Citizen/PWD Student Fare (No I.D No Discount).
              </div>
            </div>
            <span style={{ color: "var(--primary)" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(29,78,216,0.42)" }}
          data-testid="fare_guide_special_zone_i_card"
          onClick={() => openTricycleZonePortal(SPECIAL_ZONE_I_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(29,78,216,0.12)",
                color: "#1d4ed8",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              ★
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">SPECIAL ZONE I · Cawit Crossing Fare Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                Boac, Marinduque · Origin: CAWIT CROSSING · 9 verified destinations · Special Night Trip &amp; 5-Passenger Capacity notices.
              </div>
            </div>
            <span style={{ color: "#1d4ed8" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ borderColor: "rgba(15,118,110,0.45)" }}
          data-testid="fare_guide_special_zone_ii_card"
          onClick={() => openTricycleZonePortal(SPECIAL_ZONE_II_ID)}
        >
          <div className="row">
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(15,118,110,0.12)",
                color: "#0f766e",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                fontWeight: 800
              }}
            >
              ⇄
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">SPECIAL ZONE II · BAYAN ↔ MANSIWAT Fare Portal</span>
                <span className="status-pill verified">ACTIVE ZONE</span>
              </div>
              <div className="body-sm">
                Boac, Marinduque · 2 directional fares (₱33.00 outbound / ₱23.00 return) · Special Night Trip &amp; 5-Passenger Capacity notices.
              </div>
            </div>
            <span style={{ color: "#0f766e" }}>›</span>
          </div>
        </div>

        {tab === "calculator" ? (
          <FareCalculator mode="panel" />
        ) : tab === "barangays" ? (
          <>
            <div className="moryon-card pad-14 stack-10">
              <div className="row" style={{ gap: 6, alignItems: "center" }}>
                <input
                  className="field-input grow"
                  type="search"
                  placeholder="Search any barangay or municipality…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="card-close-btn"
                    aria-label="Clear barangay search"
                    onClick={() => setSearch("")}
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="chip-scroll">
                <button
                  className={`filter-chip${muniFilter === "All" ? " active" : ""}`}
                  type="button"
                  onClick={() => setMuniFilter("All")}
                >
                  All ({total})
                </button>
                {municipalities.map((m) => (
                  <button
                    key={m.name}
                    className={`filter-chip${muniFilter === m.name ? " active" : ""}`}
                    type="button"
                    onClick={() => setMuniFilter(m.name)}
                  >
                    {m.name} ({m.barangays.length})
                  </button>
                ))}
              </div>
              <div
                style={{ borderRadius: 10, background: "var(--surface-2)", padding: "8px 10px" }}
                className="body-sm"
              >
                {publishedCount === 0
                  ? `Official tricycle fares are available inside the active Zone Fare Matrix portals above (${total} barangays listed below).`
                  : `${publishedCount} of ${total} barangays have individual driver-published fares. See the active Zone Fare Matrix portals above for official destination rates.`}
              </div>
            </div>

            {filteredMunis.length === 0 ? (
              <div className="moryon-card pad-14" style={{ textAlign: "center", padding: 24 }}>
                <div className="title-md">No matching barangay</div>
                <p className="body-sm">Try clearing your search or selecting All municipalities.</p>
              </div>
            ) : (
              filteredMunis.map((m) => (
                <React.Fragment key={m.name}>
                  <div className="muni-hdr">
                    <span className="muni-dot" style={{ background: m.accentHex }} />
                    <span className="title-md grow">{m.name}</span>
                    <span
                      className="mode-badge"
                      style={{ background: `${m.accentHex}22`, color: m.accentHex }}
                    >
                      {m.barangays.length} barangays
                    </span>
                  </div>
                  {m.barangays.map((b) => {
                    const rep = latestDriverFare(b.id, modeFilter);
                    const amt = rep ? applyFareType(rep.fareRegular, prefs.fareType) : null;
                    return (
                      <div key={b.id} className="brgy-row">
                        <div className="grow">
                          <div className="row">
                            <span className="title-sm">Brgy. {b.name}</span>
                            {rep ? (
                              <span className={`mode-badge ${rep.vehicleType}`}>
                                {modeLabel(rep.vehicleType)}
                              </span>
                            ) : null}
                          </div>
                          <div className="body-sm">
                            {rep
                              ? `${b.municipality} · Operator ${rep.authorName} (#${rep.driverBodyNumber})${
                                  rep.note ? ` · ${rep.note}` : ""
                                }`
                            : `${b.municipality} · Check Zone Fare Matrix`}
                          </div>
                        </div>
                        {amt ? (
                          <div style={{ textAlign: "right" }}>
                            <strong style={{ color: "var(--primary)" }}>{formatPeso(amt)}</strong>
                            <div className="label-xs" style={{ color: "var(--leaf)" }}>
                              {prefs.fareType === "discounted" ? "Discounted" : "Driver rate"}
                            </div>
                          </div>
                        ) : (
                          <span className="status-pill verified" style={{ fontSize: "0.66rem" }}>
                            Zone Matrix
                          </span>
                        )}
                      </div>
                    );
                  })}
                </React.Fragment>
              ))
            )}
          </>
        ) : (
          <>
            <div className="moryon-card pad-14 stack-10">
              <div className="row" style={{ gap: 6, alignItems: "center" }}>
                <input
                  className="field-input grow"
                  type="search"
                  placeholder="Search route name, code, or town…"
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
              <div
                style={{ borderRadius: 10, background: "var(--surface-2)", padding: "8px 10px" }}
                className="body-sm"
              >
                Showing {filteredRoutes.length} of {mergedRoutes.length} routes
                {modeFilter !== "all" ? ` · ${modeLabel(modeFilter)}` : ""}.
              </div>
            </div>

            {filteredRoutes.length === 0 ? (
              <div className="moryon-card pad-14" style={{ textAlign: "center", padding: 24 }}>
                <div className="title-md">No matching route</div>
                <p className="body-sm">Try clearing your search or selecting All Modes.</p>
              </div>
            ) : (
              filteredRoutes.map((r) => {
                const rep = latestDriverFare(r.id, modeFilter);
                const amt = rep ? applyFareType(rep.fareRegular, prefs.fareType) : null;
                return (
                  <div key={r.id} className="moryon-card pad-14 row-between">
                    <div className="grow">
                      <div className="row">
                        <span className="route-pill" style={{ background: r.color || "#B3122C" }}>
                          {r.code || "MRQ"}
                        </span>
                        <span className={`mode-badge ${rep ? rep.vehicleType : r.mode}`}>
                          {modeLabel(rep ? rep.vehicleType : r.mode)}
                        </span>
                      </div>
                      <div className="title-sm" style={{ marginTop: 4 }}>
                        {r.name}
                      </div>
                      <div className="body-sm">
                        {rep
                          ? `Operator ${rep.authorName} · #${rep.driverBodyNumber}${
                              rep.note ? ` · ${rep.note}` : ""
                            }`
                          : "See official fare matrices above or Fare Calculator."}
                      </div>
                    </div>
                    {amt ? (
                      <div style={{ textAlign: "right" }}>
                        <strong style={{ color: "var(--primary)" }}>{formatPeso(amt)}</strong>
                        <div className="label-xs" style={{ color: "var(--leaf)" }}>
                          {prefs.fareType === "discounted" ? "Discounted" : "Driver rate"}
                        </div>
                      </div>
                    ) : (
                      <span className="status-pill verified" style={{ fontSize: "0.66rem" }}>
                        Fare Matrix
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">Passenger discount rights</div>
          <p className="body-sm">
            Students, senior citizens, and persons with disabilities are eligible for discounted Jeepney and Tricycle fares upon presenting a valid ID.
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
