import React, { useMemo, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import {
  EffectiveDateValidator,
  getManilaDateStr
} from "../../services/smartFareEngine";
import type {
  JeepneyStageFareEntry,
  SmartFareCalculationType,
  SmartFareRoundingMode,
  SmartFareRule,
  SmartFareRuleStatus,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../../types/smartRide";
import { formatPeso } from "../../utils/geoMath";

type AdminPanelTab = "rules" | "editor" | "calc_logs" | "config_audit";

interface RuleFormState {
  editingId: string | null;
  title: string;
  vehicleType: SmartRideVehicleType;
  municipality: string;
  calculationType: SmartFareCalculationType;
  status: SmartFareRuleStatus;
  effectiveStartDate: string;
  effectiveEndDate: string;
  isActive: boolean;
  routeId: string;
  tricycleZoneId: string;
  tricycleTripType: SmartRideTricycleTripType | "all";
  baseFareRegular: string;
  baseDistanceKm: string;
  additionalPerKmFare: string;
  minimumFareRegular: string;
  fareRoundingMode: SmartFareRoundingMode;
  discountEligible: boolean;
  discountPercentage: string;
  nightSurchargeEnabled: boolean;
  nightBaseFare: string;
  nightAdditionalPerKmFare: string;
  perExtraPassengerFare: string;
  specialTripMultiplier: string;
  sourceReference: string;
  notes: string;
  stages: JeepneyStageFareEntry[];
}

function makeBlankForm(): RuleFormState {
  return {
    editingId: null,
    title: "",
    vehicleType: "jeepney",
    municipality: "All",
    calculationType: "distance_based",
    status: "draft",
    effectiveStartDate: getManilaDateStr(),
    effectiveEndDate: "",
    isActive: false,
    routeId: "",
    tricycleZoneId: "",
    tricycleTripType: "regular",
    baseFareRegular: "",
    baseDistanceKm: "4",
    additionalPerKmFare: "",
    minimumFareRegular: "",
    fareRoundingMode: "nearest_peso",
    discountEligible: true,
    discountPercentage: "20",
    nightSurchargeEnabled: false,
    nightBaseFare: "",
    nightAdditionalPerKmFare: "",
    perExtraPassengerFare: "",
    specialTripMultiplier: "",
    sourceReference: "",
    notes: "",
    stages: []
  };
}

export const SmartRideFareAdminPanel: React.FC = () => {
  const {
    monitorRole,
    setMonitorRole,
    smartFareRules,
    smartRideConfigAuditLogs,
    smartRideCalcAuditLogs,
    mergedRoutes,
    activeTricycleFareZones,
    createSmartFareRule,
    updateSmartFareRule,
    approveSmartFareRule,
    toggleSmartFareRuleActive,
    deleteSmartFareRule
  } = useMoryon();

  const [panelTab, setPanelTab] = useState<AdminPanelTab>("rules");
  const [vehicleFilter, setVehicleFilter] = useState<"all" | SmartRideVehicleType>("all");
  const [logFilter, setLogFilter] = useState<"all" | "errors">("all");
  const [form, setForm] = useState<RuleFormState>(makeBlankForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [stageOrigin, setStageOrigin] = useState("");
  const [stageDest, setStageDest] = useState("");
  const [stageFare, setStageFare] = useState("");
  const [stageDiscFare, setStageDiscFare] = useState("");

  const isMonitor = monitorRole === "authorized_monitor";

  const filteredRules = useMemo(
    () =>
      smartFareRules.filter((r) =>
        vehicleFilter === "all" ? true : r.vehicleType === vehicleFilter
      ),
    [smartFareRules, vehicleFilter]
  );

  const filteredCalcLogs = useMemo(
    () =>
      smartRideCalcAuditLogs.filter((l) =>
        logFilter === "errors" ? !l.available : true
      ),
    [smartRideCalcAuditLogs, logFilter]
  );

  const startEditRule = (r: SmartFareRule) => {
    setForm({
      editingId: r.id,
      title: r.title,
      vehicleType: r.vehicleType,
      municipality: r.municipality,
      calculationType: r.calculationType,
      status: r.status,
      effectiveStartDate: r.effectiveStartDate,
      effectiveEndDate: r.effectiveEndDate || "",
      isActive: r.isActive,
      routeId: r.routeId || "",
      tricycleZoneId: r.tricycleZoneId || "",
      tricycleTripType: r.tricycleTripType || "regular",
      baseFareRegular: String(r.baseFareRegular),
      baseDistanceKm: String(r.baseDistanceKm),
      additionalPerKmFare: String(r.additionalPerKmFare),
      minimumFareRegular: String(r.minimumFareRegular),
      fareRoundingMode: r.fareRoundingMode,
      discountEligible: r.discountEligible,
      discountPercentage: String(r.discountPercentage),
      nightSurchargeEnabled: Boolean(r.nightSurchargeEnabled),
      nightBaseFare: r.nightBaseFare != null ? String(r.nightBaseFare) : "",
      nightAdditionalPerKmFare:
        r.nightAdditionalPerKmFare != null ? String(r.nightAdditionalPerKmFare) : "",
      perExtraPassengerFare:
        r.perExtraPassengerFare != null ? String(r.perExtraPassengerFare) : "",
      specialTripMultiplier:
        r.specialTripMultiplier != null ? String(r.specialTripMultiplier) : "",
      sourceReference: r.sourceReference,
      notes: r.notes || "",
      stages: r.stages ? r.stages.slice() : []
    });
    setFormError(null);
    setPanelTab("editor");
  };

  const addStageRow = () => {
    const fareNum = Number(stageFare);
    const discNum = stageDiscFare.trim() ? Number(stageDiscFare) : null;
    if (!stageOrigin.trim() || !stageDest.trim() || !Number.isFinite(fareNum) || fareNum <= 0) {
      setFormError("Stage origin, destination, and positive fare amount are required.");
      return;
    }
    if (discNum !== null && (!Number.isFinite(discNum) || discNum <= 0)) {
      setFormError("Stage discounted fare must be positive when specified.");
      return;
    }
    setFormError(null);
    setForm((prev) => ({
      ...prev,
      stages: [
        ...prev.stages,
        {
          id: `stg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          originStopName: stageOrigin.trim(),
          destinationStopName: stageDest.trim(),
          regularFare: fareNum,
          discountedFare: discNum
        }
      ]
    }));
    setStageOrigin("");
    setStageDest("");
    setStageFare("");
    setStageDiscFare("");
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const routeObj = mergedRoutes.find((rt) => rt.id === form.routeId) || null;
    const payload: Omit<SmartFareRule, "id" | "version" | "createdAtMs" | "updatedAtMs"> = {
      title: form.title.trim(),
      vehicleType: form.vehicleType,
      municipality: form.municipality,
      calculationType: form.calculationType,
      status: form.status,
      effectiveStartDate: form.effectiveStartDate.trim(),
      effectiveEndDate: form.effectiveEndDate.trim() || null,
      isActive: form.status === "approved" ? form.isActive : false,
      routeId: form.vehicleType === "jeepney" && form.routeId ? form.routeId : null,
      routeName: routeObj ? routeObj.name : null,
      tricycleZoneId:
        form.vehicleType === "tricycle" && form.tricycleZoneId ? form.tricycleZoneId : null,
      tricycleTripType:
        form.vehicleType === "tricycle" ? form.tricycleTripType : undefined,
      baseFareRegular: Number(form.baseFareRegular) || 0,
      baseDistanceKm: Number(form.baseDistanceKm) || 0,
      additionalPerKmFare: Number(form.additionalPerKmFare) || 0,
      minimumFareRegular: Number(form.minimumFareRegular) || 0,
      fareRoundingMode: form.fareRoundingMode,
      discountEligible: form.discountEligible,
      discountPercentage: Number(form.discountPercentage) || 20,
      nightSurchargeEnabled: form.nightSurchargeEnabled,
      nightStartHourManila: 21,
      nightEndHourManila: 4,
      nightBaseFare: form.nightBaseFare.trim() ? Number(form.nightBaseFare) : null,
      nightAdditionalPerKmFare: form.nightAdditionalPerKmFare.trim()
        ? Number(form.nightAdditionalPerKmFare)
        : null,
      perExtraPassengerFare: form.perExtraPassengerFare.trim()
        ? Number(form.perExtraPassengerFare)
        : null,
      specialTripMultiplier: form.specialTripMultiplier.trim()
        ? Number(form.specialTripMultiplier)
        : null,
      stages: form.calculationType === "stage_matrix" ? form.stages : [],
      sourceReference: form.sourceReference.trim(),
      createdBy: "Authorized Monitor",
      notes: form.notes.trim() || undefined
    };

    const res = form.editingId
      ? updateSmartFareRule(form.editingId, payload)
      : createSmartFareRule(payload);
    if (!res.ok) {
      setFormError(res.error || "Unable to save fare rule.");
      return;
    }
    setForm(makeBlankForm());
    setPanelTab("rules");
  };

  return (
    <div className="stack-12" data-testid="smart_ride_fare_admin_panel">
      <div className="moryon-card pad-14 stack-8">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="label-xs" style={{ color: "var(--primary)" }}>
              SMART RIDE APPROVED FARE ENGINE
            </div>
            <div className="title-md">Jeepney &amp; Tricycle Fare Rule Administration</div>
            <div className="body-sm">
              Zero fabricated fares. Smart Ride only calculates fares from Approved, Active,
              In-Date rules or active verified Boac MTRB records.
            </div>
          </div>
          {!isMonitor && (
            <button
              type="button"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
              onClick={() => setMonitorRole("authorized_monitor")}
            >
              Enable Authorized Monitor Role
            </button>
          )}
        </div>

        <div className="chip-scroll">
          {(
            [
              ["rules", `Fare Rules (${smartFareRules.length})`],
              ["editor", form.editingId ? "✎ Edit Rule" : "+ New Fare Rule"],
              ["calc_logs", `Calculation Logs (${smartRideCalcAuditLogs.length})`],
              ["config_audit", `Config Audit (${smartRideConfigAuditLogs.length})`]
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`filter-chip${panelTab === k ? " active" : ""}`}
              onClick={() => {
                if (k === "editor" && panelTab !== "editor" && !form.editingId) {
                  setForm(makeBlankForm());
                  setFormError(null);
                }
                setPanelTab(k);
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {panelTab === "rules" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="chip-wrap">
              {(
                [
                  ["all", "All Vehicles"],
                  ["jeepney", "Jeepney"],
                  ["tricycle", "Tricycle"]
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`filter-chip secondary${vehicleFilter === k ? " active" : ""}`}
                  onClick={() => setVehicleFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 34, padding: "0 12px" }}
              onClick={() => {
                setForm(makeBlankForm());
                setFormError(null);
                setPanelTab("editor");
              }}
            >
              + Create Rule
            </button>
          </div>

          {filteredRules.length === 0 ? (
            <div
              className="stack-6"
              style={{
                borderRadius: 12,
                background: "var(--surface-2)",
                padding: 16,
                textAlign: "center"
              }}
            >
              <div className="title-sm">No custom Smart Ride fare rules configured yet</div>
              <div className="body-sm">
                Authorized monitors can add official Jeepney or Tricycle fare matrices or
                distance tariffs with effective dates and source references. Active Boac
                MTRB Tricycle matrix records remain honored automatically for regular trips.
              </div>
            </div>
          ) : (
            filteredRules.map((r) => {
              const inDate = EffectiveDateValidator.isEffectiveAt(r);
              const badge =
                r.status !== "approved"
                  ? r.status.toUpperCase()
                  : !r.isActive
                    ? "INACTIVE"
                    : inDate
                      ? "APPROVED · ACTIVE"
                      : "OUT OF EFFECTIVE DATE";
              const badgeCls =
                r.status === "approved" && r.isActive && inDate
                  ? "active"
                  : r.status === "pending_approval" || (r.status === "approved" && !inDate)
                    ? "stale"
                    : "draft";
              return (
                <div
                  key={r.id}
                  className="moryon-card pad-12 stack-8"
                  style={{ background: "var(--surface-2)" }}
                >
                  <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span className={`mode-badge ${r.vehicleType}`}>
                        {r.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
                      </span>
                      <span className={`status-pill ${badgeCls}`}>{badge}</span>
                      <span className="label-xs">v{r.version}</span>
                    </div>
                    <span className="label-xs">{r.municipality}</span>
                  </div>

                  <div>
                    <div className="title-sm">{r.title}</div>
                    <div className="body-sm">
                      {r.calculationType} · Base {formatPeso(r.baseFareRegular)} (
                      {r.baseDistanceKm} km) · +{formatPeso(r.additionalPerKmFare)}/km · Min{" "}
                      {formatPeso(r.minimumFareRegular)}
                      {r.discountEligible ? ` · ${r.discountPercentage}% Disc.` : ""}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      Effective: {r.effectiveStartDate}
                      {r.effectiveEndDate ? ` → ${r.effectiveEndDate}` : " (Open-ended)"} · Ref:{" "}
                      {r.sourceReference}
                    </div>
                  </div>

                  {isMonitor && (
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      {r.status !== "approved" && (
                        <button
                          type="button"
                          className="crimson-btn"
                          style={{ width: "auto", minHeight: 32, padding: "0 10px", background: "#059669" }}
                          onClick={() => approveSmartFareRule(r.id)}
                        >
                          Approve &amp; Activate
                        </button>
                      )}
                      {r.status === "approved" && (
                        <button
                          type="button"
                          className="outline-btn"
                          style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
                          onClick={() => toggleSmartFareRuleActive(r.id, !r.isActive)}
                        >
                          {r.isActive ? "Deactivate" : "Activate"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
                        onClick={() => startEditRule(r)}
                      >
                        Edit
                      </button>
                      {confirmDeleteId === r.id ? (
                        <>
                          <button
                            type="button"
                            className="crimson-btn"
                            style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
                            onClick={() => {
                              deleteSmartFareRule(r.id);
                              setConfirmDeleteId(null);
                            }}
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="outline-btn danger"
                          style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
                          onClick={() => setConfirmDeleteId(r.id)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {panelTab === "editor" && (
        <form className="moryon-card pad-14 stack-10" onSubmit={handleSaveForm}>
          <div className="title-md">
            {form.editingId ? "Edit Smart Ride Fare Rule" : "Create Smart Ride Fare Rule"}
          </div>
          {!isMonitor && (
            <div className="gps-warning-box danger">
              Switch to Authorized Monitor role above before saving or approving fare rules.
            </div>
          )}
          {formError && <div className="gps-warning-box danger">{formError}</div>}

          <div className="stack-4">
            <label className="label-xs" htmlFor="sr_rule_title">
              RULE TITLE *
            </label>
            <input
              id="sr_rule_title"
              className="field-input"
              required
              placeholder="e.g. LTFRB Marinduque PUJ Tariff 2026"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_vehicle">
                VEHICLE TYPE
              </label>
              <select
                id="sr_rule_vehicle"
                className="field-input"
                value={form.vehicleType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    vehicleType: e.target.value as SmartRideVehicleType
                  }))
                }
              >
                <option value="jeepney">Jeepney</option>
                <option value="tricycle">Tricycle</option>
              </select>
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_muni">
                MUNICIPALITY
              </label>
              <select
                id="sr_rule_muni"
                className="field-input"
                value={form.municipality}
                onChange={(e) => setForm((f) => ({ ...f, municipality: e.target.value }))}
              >
                <option value="All">All Marinduque</option>
                {MUNI_CENTERS.map(([m]) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_calc_type">
                CALCULATION TYPE
              </label>
              <select
                id="sr_rule_calc_type"
                className="field-input"
                value={form.calculationType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    calculationType: e.target.value as SmartFareCalculationType
                  }))
                }
              >
                <option value="distance_based">Distance Based</option>
                <option value="zone_flat">Zone / Flat Rate</option>
                {form.vehicleType === "jeepney" && (
                  <option value="stage_matrix">Jeepney Stage Matrix</option>
                )}
              </select>
            </div>
          </div>

          {form.vehicleType === "jeepney" ? (
            <div className="stack-4">
              <label className="label-xs" htmlFor="sr_rule_route">
                SPECIFIC JEEPNEY ROUTE (OPTIONAL)
              </label>
              <select
                id="sr_rule_route"
                className="field-input"
                value={form.routeId}
                onChange={(e) => setForm((f) => ({ ...f, routeId: e.target.value }))}
              >
                <option value="">All Jeepney Routes in Scope</option>
                {mergedRoutes
                  .filter((r) => r.mode === "jeepney")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} · {r.name}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="stack-4 grow">
                <label className="label-xs" htmlFor="sr_rule_trike_trip">
                  TRICYCLE TRIP TYPE
                </label>
                <select
                  id="sr_rule_trike_trip"
                  className="field-input"
                  value={form.tricycleTripType}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      tricycleTripType: e.target.value as SmartRideTricycleTripType | "all"
                    }))
                  }
                >
                  <option value="regular">Regular</option>
                  <option value="special">Special Trip</option>
                  <option value="all">Both Regular &amp; Special</option>
                </select>
              </div>
              <div className="stack-4 grow">
                <label className="label-xs" htmlFor="sr_rule_trike_zone">
                  TRICYCLE ZONE (OPTIONAL)
                </label>
                <select
                  id="sr_rule_trike_zone"
                  className="field-input"
                  value={form.tricycleZoneId}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, tricycleZoneId: e.target.value }))
                  }
                >
                  <option value="">Municipality-wide</option>
                  {activeTricycleFareZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_base_fare">
                BASE FARE (₱) *
              </label>
              <input
                id="sr_rule_base_fare"
                className="field-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.baseFareRegular}
                onChange={(e) =>
                  setForm((f) => ({ ...f, baseFareRegular: e.target.value }))
                }
              />
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_base_km">
                BASE DISTANCE (KM)
              </label>
              <input
                id="sr_rule_base_km"
                className="field-input"
                type="number"
                step="0.1"
                min="0"
                value={form.baseDistanceKm}
                onChange={(e) =>
                  setForm((f) => ({ ...f, baseDistanceKm: e.target.value }))
                }
              />
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_per_km">
                SUCCEEDING / KM (₱)
              </label>
              <input
                id="sr_rule_per_km"
                className="field-input"
                type="number"
                step="0.01"
                min="0"
                value={form.additionalPerKmFare}
                onChange={(e) =>
                  setForm((f) => ({ ...f, additionalPerKmFare: e.target.value }))
                }
              />
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_min_fare">
                MINIMUM FARE (₱) *
              </label>
              <input
                id="sr_rule_min_fare"
                className="field-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.minimumFareRegular}
                onChange={(e) =>
                  setForm((f) => ({ ...f, minimumFareRegular: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_start_date">
                EFFECTIVE START (PHT) *
              </label>
              <input
                id="sr_rule_start_date"
                className="field-input"
                type="date"
                required
                value={form.effectiveStartDate}
                onChange={(e) =>
                  setForm((f) => ({ ...f, effectiveStartDate: e.target.value }))
                }
              />
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_end_date">
                EFFECTIVE END (OPTIONAL)
              </label>
              <input
                id="sr_rule_end_date"
                className="field-input"
                type="date"
                value={form.effectiveEndDate}
                onChange={(e) =>
                  setForm((f) => ({ ...f, effectiveEndDate: e.target.value }))
                }
              />
            </div>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_rounding">
                ROUNDING
              </label>
              <select
                id="sr_rule_rounding"
                className="field-input"
                value={form.fareRoundingMode}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    fareRoundingMode: e.target.value as SmartFareRoundingMode
                  }))
                }
              >
                <option value="nearest_peso">Nearest ₱1</option>
                <option value="nearest_quarter">Nearest ₱0.25</option>
                <option value="ceil_peso">Round Up ₱1</option>
                <option value="exact_centavos">Exact Centavos</option>
              </select>
            </div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="stack-4 grow">
              <label className="label-xs" htmlFor="sr_rule_source">
                OFFICIAL ORDINANCE / TARIFF REFERENCE *
              </label>
              <input
                id="sr_rule_source"
                className="field-input"
                required
                placeholder="e.g. Municipal Ordinance No. 2026-04 / LTFRB MC"
                value={form.sourceReference}
                onChange={(e) =>
                  setForm((f) => ({ ...f, sourceReference: e.target.value }))
                }
              />
            </div>
            <div className="stack-4" style={{ minWidth: 160 }}>
              <label className="label-xs" htmlFor="sr_rule_status">
                STATUS
              </label>
              <select
                id="sr_rule_status"
                className="field-input"
                value={form.status}
                onChange={(e) => {
                  const st = e.target.value as SmartFareRuleStatus;
                  setForm((f) => ({
                    ...f,
                    status: st,
                    isActive: st === "approved" ? true : false
                  }));
                }}
              >
                <option value="draft">Draft</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="row-between">
            <span className="body-sm">
              Eligible for 20% Student / Senior Citizen / PWD discount
            </span>
            <button
              type="button"
              className={`switch${form.discountEligible ? " on" : ""}`}
              aria-label="Discount eligible"
              onClick={() =>
                setForm((f) => ({ ...f, discountEligible: !f.discountEligible }))
              }
            />
          </div>

          {form.vehicleType === "tricycle" && (
            <div className="stack-8" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
              <div className="row-between">
                <span className="body-sm">
                  Night fare surcharge (21:00 – 04:00 Asia/Manila)
                </span>
                <button
                  type="button"
                  className={`switch${form.nightSurchargeEnabled ? " on" : ""}`}
                  aria-label="Night surcharge"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      nightSurchargeEnabled: !f.nightSurchargeEnabled
                    }))
                  }
                />
              </div>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {form.nightSurchargeEnabled && (
                  <>
                    <div className="stack-4 grow">
                      <label className="label-xs">NIGHT BASE (₱)</label>
                      <input
                        className="field-input"
                        type="number"
                        step="0.01"
                        value={form.nightBaseFare}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, nightBaseFare: e.target.value }))
                        }
                      />
                    </div>
                    <div className="stack-4 grow">
                      <label className="label-xs">NIGHT PER KM (₱)</label>
                      <input
                        className="field-input"
                        type="number"
                        step="0.01"
                        value={form.nightAdditionalPerKmFare}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            nightAdditionalPerKmFare: e.target.value
                          }))
                        }
                      />
                    </div>
                  </>
                )}
                <div className="stack-4 grow">
                  <label className="label-xs">EXTRA PAX FEE (₱)</label>
                  <input
                    className="field-input"
                    type="number"
                    step="0.01"
                    value={form.perExtraPassengerFare}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        perExtraPassengerFare: e.target.value
                      }))
                    }
                  />
                </div>
                <div className="stack-4 grow">
                  <label className="label-xs">SPECIAL TRIP MULTIPLIER (×)</label>
                  <input
                    className="field-input"
                    type="number"
                    step="0.1"
                    min="1"
                    placeholder="e.g. 2.0"
                    value={form.specialTripMultiplier}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        specialTripMultiplier: e.target.value
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {form.calculationType === "stage_matrix" && (
            <div className="stack-8" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
              <div className="label-xs">JEEPNEY STAGE MATRIX ENTRIES</div>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <input
                  className="field-input grow"
                  placeholder="Origin stop"
                  value={stageOrigin}
                  onChange={(e) => setStageOrigin(e.target.value)}
                />
                <input
                  className="field-input grow"
                  placeholder="Destination stop"
                  value={stageDest}
                  onChange={(e) => setStageDest(e.target.value)}
                />
                <input
                  className="field-input"
                  style={{ width: 85 }}
                  type="number"
                  step="0.5"
                  placeholder="₱ Reg"
                  value={stageFare}
                  onChange={(e) => setStageFare(e.target.value)}
                />
                <input
                  className="field-input"
                  style={{ width: 85 }}
                  type="number"
                  step="0.5"
                  placeholder="₱ Disc"
                  value={stageDiscFare}
                  onChange={(e) => setStageDiscFare(e.target.value)}
                />
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", padding: "0 12px" }}
                  onClick={addStageRow}
                >
                  + Add
                </button>
              </div>
              {form.stages.map((st) => (
                <div key={st.id} className="row-between body-sm">
                  <span>
                    {st.originStopName} → {st.destinationStopName} ({formatPeso(st.regularFare)}
                    {typeof st.discountedFare === "number"
                      ? ` / Disc ${formatPeso(st.discountedFare)}`
                      : ""}
                    )
                  </span>
                  <button
                    type="button"
                    className="outline-btn danger"
                    style={{ width: "auto", minHeight: 28, padding: "0 8px" }}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        stages: f.stages.filter((x) => x.id !== st.id)
                      }))
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="outline-btn"
              onClick={() => {
                setForm(makeBlankForm());
                setPanelTab("rules");
              }}
            >
              Cancel
            </button>
            <button type="submit" className="crimson-btn grow" disabled={!isMonitor}>
              {form.editingId ? "Save Rule Version" : "Create Fare Rule"}
            </button>
          </div>
        </form>
      )}

      {panelTab === "calc_logs" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="title-md">Fare Calculation Logs ({filteredCalcLogs.length})</div>
            <div className="chip-wrap">
              <button
                type="button"
                className={`filter-chip${logFilter === "all" ? " active" : ""}`}
                onClick={() => setLogFilter("all")}
              >
                All
              </button>
              <button
                type="button"
                className={`filter-chip${logFilter === "errors" ? " active" : ""}`}
                onClick={() => setLogFilter("errors")}
              >
                Unavailable / Errors
              </button>
            </div>
          </div>

          {filteredCalcLogs.length === 0 ? (
            <div className="body-sm">No matching Smart Ride fare calculations yet.</div>
          ) : (
            filteredCalcLogs.slice(0, 60).map((log) => (
              <div
                key={log.id}
                style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8 }}
              >
                <div className="row-between">
                  <span className="title-sm">
                    {log.tripCode} · {log.vehicleType.toUpperCase()} ·{" "}
                    {log.originName} → {log.destinationName}
                  </span>
                  <span className={`status-pill ${log.available ? "active" : "stale"}`}>
                    {log.available && log.finalFarePhp !== null
                      ? formatPeso(log.finalFarePhp)
                      : "UNAVAILABLE"}
                  </span>
                </div>
                <div className="body-sm">
                  {log.municipality} · {log.distanceKm.toFixed(2)} km · {log.passengerType} ·{" "}
                  {log.completionStatus}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {log.available
                    ? `Rule: ${log.ruleTitle} (v${log.ruleVersion})`
                    : log.unavailableReason}{" "}
                  · {log.manilaTimestamp}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {panelTab === "config_audit" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">
            Fare Configuration Audit Logs ({smartRideConfigAuditLogs.length})
          </div>
          {smartRideConfigAuditLogs.length === 0 ? (
            <div className="body-sm">No fare configuration changes recorded yet.</div>
          ) : (
            smartRideConfigAuditLogs.slice(0, 60).map((a) => (
              <div
                key={a.id}
                style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8 }}
              >
                <div className="row-between">
                  <span className="label-xs" style={{ color: "var(--primary)" }}>
                    {a.action} · {a.vehicleType.toUpperCase()} · v{a.version}
                  </span>
                  <span className="body-sm">{a.manilaTimestamp}</span>
                </div>
                <div className="body-sm" style={{ color: "var(--ink)" }}>
                  {a.summary}
                </div>
                <div className="label-xs">By {a.actor}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
