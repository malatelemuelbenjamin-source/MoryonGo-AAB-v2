import React, { useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { MUNI_CENTERS, modeLabel } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import type { TransportMode } from "../../types/moryon";
import { applyFareType, formatPeso } from "../../utils/geoMath";

export const DriverPortalScreen: React.FC = () => {
  const {
    driverProfile,
    saveDriverProfile,
    leaveDriverPortal,
    fareReports,
    deleteFareReport,
    mergedRoutes,
    setActiveModal,
    goBackFromSub
  } = useMoryon();

  const [editing, setEditing] = useState(false);
  const [vehicleType, setVehicleType] = useState<TransportMode>(
    driverProfile?.vehicleType || "jeepney"
  );
  const [driverName, setDriverName] = useState(driverProfile?.driverName || "");
  const [bodyNumber, setBodyNumber] = useState(driverProfile?.bodyNumber || "");
  const [plateNumber, setPlateNumber] = useState(driverProfile?.plateNumber || "");
  const [municipality, setMunicipality] = useState(driverProfile?.municipality || "Boac");
  const [routeOrToda, setRouteOrToda] = useState(driverProfile?.routeOrToda || "");

  const startEdit = () => {
    if (driverProfile) {
      setVehicleType(driverProfile.vehicleType);
      setDriverName(driverProfile.driverName);
      setBodyNumber(driverProfile.bodyNumber);
      setPlateNumber(driverProfile.plateNumber || "");
      setMunicipality(driverProfile.municipality);
      setRouteOrToda(driverProfile.routeOrToda);
    }
    setEditing(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim() || !bodyNumber.trim() || !routeOrToda.trim()) return;
    saveDriverProfile({
      vehicleType,
      driverName: driverName.trim(),
      bodyNumber: bodyNumber.trim(),
      plateNumber: plateNumber.trim(),
      municipality,
      routeOrToda: routeOrToda.trim(),
      status: driverProfile?.status || "verified"
    });
    setEditing(false);
  };

  if (!driverProfile || editing) {
    return (
      <>
        <SubHeader
          title="Driver Portal"
          subtitle="Jeepney, Tricycle & Ferry official fare publishing"
          onBack={goBackFromSub}
        />
        <div className="scroll-body">
          <div className="moryon-card pad-14 stack-12">
            <div>
              <div className="title-md">
                {driverProfile ? "Update Operator Vehicle Profile" : "Register as a Marinduque Operator"}
              </div>
              <p className="body-sm">
                Strictly for Jeepney, Tricycle &amp; Ferry operators only. Registered operators unlock official fare publishing.
              </p>
            </div>
            <form className="stack-10" onSubmit={handleSubmit}>
              <div className="label-xs">SELECT TRANSPORT MODE (JEEPNEY, TRICYCLE OR FERRY)</div>
              <div className="vehicle-grid three-col">
                {(
                  [
                    ["jeepney", "Jeepney", "Town routes"],
                    ["tricycle", "Tricycle", "TODA service"],
                    ["ferry", "Ferry", "Port crossings"]
                  ] as const
                ).map(([vt, title, sub]) => (
                  <button
                    key={vt}
                    className={`vehicle-tile${vehicleType === vt ? " selected" : ""}`}
                    type="button"
                    onClick={() => setVehicleType(vt)}
                  >
                    <div className="title-sm">{title}</div>
                    <div className="body-sm">{sub}</div>
                  </button>
                ))}
              </div>
              <input
                className="field-input"
                required
                placeholder="Operator / Driver name *"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
              />
              <div className="row">
                <input
                  className="field-input"
                  required
                  placeholder={
                    vehicleType === "tricycle"
                      ? "TODA / Body # *"
                      : vehicleType === "ferry"
                      ? "Vessel / Ferry # *"
                      : "Jeepney Body # *"
                  }
                  value={bodyNumber}
                  onChange={(e) => setBodyNumber(e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder="Plate / Registry #"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                />
              </div>
              <div className="label-xs">OPERATING MUNICIPALITY</div>
              <select
                className="field-select"
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
              >
                {MUNI_CENTERS.map(([m]) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                className="field-input"
                required
                placeholder={
                  vehicleType === "tricycle"
                    ? "TODA Association / Terminal *"
                    : vehicleType === "ferry"
                    ? "Primary Port / Ferry Route *"
                    : "Primary Jeepney Route *"
                }
                value={routeOrToda}
                onChange={(e) => setRouteOrToda(e.target.value)}
              />
              <button className="crimson-btn" type="submit">
                {driverProfile
                  ? "Save operator profile"
                  : `Register as ${modeLabel(vehicleType)} Operator`}
              </button>
              {driverProfile ? (
                <button className="outline-btn" type="button" onClick={() => setEditing(false)}>
                  Cancel
                </button>
              ) : null}
            </form>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <SubHeader
        title="Driver Portal"
        subtitle="Jeepney, Tricycle & Ferry official fare publishing"
        onBack={goBackFromSub}
      />
      <div className="scroll-body">
        <div className="moryon-card pad-14 stack-10">
          <div className="row">
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: "50%",
                background: "var(--leaf-soft)",
                color: "var(--leaf)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                fontSize: "1.3rem"
              }}
            >
              {driverProfile.vehicleType === "tricycle"
                ? "🛺"
                : driverProfile.vehicleType === "ferry"
                ? "⛴️"
                : "🚐"}
            </div>
            <div className="grow">
              <div className="row">
                <span className="label-xs" style={{ color: "var(--leaf)" }}>
                  ✓ ACTIVE OPERATOR
                </span>
                <span className={`mode-badge ${driverProfile.vehicleType}`}>
                  {modeLabel(driverProfile.vehicleType)}
                </span>
              </div>
              <div className="title-md">{driverProfile.driverName}</div>
              <div className="body-sm">
                Body / Vessel #{driverProfile.bodyNumber}
                {driverProfile.plateNumber ? ` · Reg ${driverProfile.plateNumber}` : ""}
              </div>
            </div>
          </div>
          <div style={{ borderRadius: 12, background: "var(--surface-2)", padding: "9px 12px" }}>
            <div className="label-xs" style={{ color: "var(--primary)" }}>
              {driverProfile.municipality}, MARINDUQUE
            </div>
            <div className="body-sm" style={{ color: "var(--ink)" }}>
              {driverProfile.routeOrToda}
            </div>
          </div>
          <div className="row">
            <button className="outline-btn" type="button" onClick={startEdit}>
              Edit vehicle
            </button>
            <button
              className="outline-btn danger"
              type="button"
              onClick={() => {
                leaveDriverPortal();
                setEditing(false);
              }}
            >
              Leave driver mode
            </button>
          </div>
        </div>

        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">Publish official fare</div>
          <p className="body-sm">
            Commuters can only read fares. Publish real regular fares for any of Marinduque&apos;s 218 barangays or transit routes — 20% Student/Senior/PWD discounts are calculated automatically.
          </p>
          <button
            className="crimson-btn"
            type="button"
            onClick={() => setActiveModal({ type: "fare_publish", kind: "barangay" })}
          >
            Publish Barangay Fare (218 Barangays)
          </button>
          <button
            className="outline-btn"
            type="button"
            onClick={() => setActiveModal({ type: "fare_publish", kind: "route" })}
          >
            Publish Route Fare ({mergedRoutes.length} Routes)
          </button>
        </div>

        <div className="row-between" style={{ padding: "0 4px" }}>
          <div className="title-md">My published fares ({fareReports.length})</div>
          <span className="label-xs" style={{ color: "var(--leaf)" }}>
            Live in Fare Guide
          </span>
        </div>

        {fareReports.length === 0 ? (
          <div className="moryon-card pad-14" style={{ textAlign: "center", padding: 22 }}>
            <div className="title-sm">No fares published yet</div>
            <p className="body-sm">
              Use the buttons above to publish official Jeepney, Tricycle, or Ferry fares.
            </p>
          </div>
        ) : (
          fareReports.map((rep) => {
            const disc = applyFareType(rep.fareRegular, "discounted");
            return (
              <div key={rep.id} className="moryon-card pad-14 row-between">
                <div className="grow">
                  <div className="row">
                    <span className={`mode-badge ${rep.vehicleType}`}>
                      {modeLabel(rep.vehicleType)}
                    </span>
                    <span className="label-xs" style={{ color: "var(--primary)" }}>
                      {rep.routeCode}
                    </span>
                  </div>
                  <div className="title-sm" style={{ marginTop: 3 }}>
                    {rep.routeName}
                  </div>
                  {rep.note ? <div className="body-sm">{rep.note}</div> : null}
                  <div className="body-sm" style={{ color: "var(--leaf)" }}>
                    Regular {formatPeso(rep.fareRegular)} · 20% off {formatPeso(disc)}
                  </div>
                </div>
                <button
                  className="outline-btn danger"
                  type="button"
                  style={{ width: "auto", minHeight: 40, padding: "0 12px" }}
                  onClick={() => deleteFareReport(rep.id)}
                  aria-label="Delete fare"
                >
                  🗑️
                </button>
              </div>
            );
          })
        )}
      </div>
    </>
  );
};
