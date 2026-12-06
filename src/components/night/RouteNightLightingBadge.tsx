import React, { useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useNightVision } from "../../context/NightVisionContext";

/**
 * Compact, honest nighttime corridor lighting summary displayed inside active navigation
 * cards when Night Vision is active or in sunset/sunrise transition.
 * Never claims a road is unlit, dangerous, or unsafe simply because inventory data is missing.
 */
export const RouteNightLightingBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { prefs } = useMoryon();
  const { displayNightFactor, routeLightingReport } = useNightVision();
  const [expanded, setExpanded] = useState(false);

  if (!routeLightingReport || displayNightFactor < 0.15) return null;

  const fil = prefs.language === "fil";
  const verifiedTotal =
    routeLightingReport.verifiedLightingPoints + routeLightingReport.osmStreetLampsNearby;

  return (
    <div
      className={`nv-route-card${compact ? " compact" : ""}`}
      data-testid="route_night_lighting_card"
    >
      <button
        type="button"
        className="nv-route-toggle"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <span aria-hidden="true">🌙</span>
          <span className="title-sm" style={{ fontSize: "0.78rem" }}>
            {fil ? "Impormasyon ng Ilaw sa Ruta" : "Night Route Lighting Info"}
          </span>
          <span className={`status-pill ${verifiedTotal > 0 ? "verified" : "draft"}`} style={{ fontSize: "0.6rem" }}>
            {verifiedTotal > 0 ? `${verifiedTotal} VERIFIED` : "DATA LIMITED"}
          </span>
        </div>
        <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
          {expanded ? "▲" : "▼"}
        </span>
      </button>

      <div className="body-sm" style={{ fontSize: "0.74rem", lineHeight: 1.35 }}>
        {fil ? routeLightingReport.summaryFil : routeLightingReport.summaryEn}
      </div>

      {expanded && (
        <div className="stack-6" style={{ paddingTop: 4 }}>
          <div className="nv-mini-stats">
            <span>
              💡 Verified lights: <strong>{routeLightingReport.verifiedLightingPoints}</strong>
            </span>
            <span>
              🗺️ OSM street lamps: <strong>{routeLightingReport.osmStreetLampsNearby}</strong>
            </span>
            <span>
              🏛️ Mapped facilities: <strong>{routeLightingReport.mappedFacilitiesNearby}</strong>
            </span>
            <span>
              📍 Checkpoints w/ no data:{" "}
              <strong>
                {routeLightingReport.checkpointsUnavailable}/{routeLightingReport.sampledCheckpoints}
              </strong>
            </span>
          </div>
          <div className="label-xs" style={{ color: "var(--ink-soft)", lineHeight: 1.35 }}>
            {fil ? routeLightingReport.caveatFil : routeLightingReport.caveatEn}
          </div>
        </div>
      )}
    </div>
  );
};
