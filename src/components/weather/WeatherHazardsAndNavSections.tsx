import React, { useEffect, useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MunicipalityName, TropicalCycloneItem } from "../../types/weather";
import { RouteWeatherCard } from "./RouteWeatherCard";

/**
 * Geographic SVG tracker covering the Western North Pacific & official Philippine Area of
 * Responsibility (PAR: 5°N–25°N, 115°E–135°E). Strictly plots verified real track points.
 */
const ParCycloneMapSvg: React.FC<{ storms: TropicalCycloneItem[] }> = ({ storms }) => {
  // Viewport domain: 105°E to 160°E, 0°N to 32°N
  const minLng = 105;
  const maxLng = 160;
  const minLat = 0;
  const maxLat = 32;
  const w = 520;
  const h = 250;
  const xOf = (lng: number) => ((lng - minLng) / (maxLng - minLng)) * w;
  const yOf = (lat: number) => (1 - (lat - minLat) / (maxLat - minLat)) * h;

  // Approximate PAR official polygon (PAGASA: 25N 120E -> 25N 135E -> 5N 135E -> 5N 115E -> 15N 115E -> 21N 120E)
  const parPoints: [number, number][] = [
    [25, 120],
    [25, 135],
    [5, 135],
    [5, 115],
    [15, 115],
    [21, 120]
  ];
  const parPoly = parPoints.map(([la, lo]) => `${xOf(lo).toFixed(1)},${yOf(la).toFixed(1)}`).join(" ");

  // Simplified reference landmass silhouettes (Luzon, Visayas, Mindanao, Palawan)
  const luzon = "120.0,18.5 122.3,18.4 122.6,15.8 124.1,13.2 123.3,12.5 121.0,13.7 119.8,15.9"
    .split(" ")
    .map((p) => {
      const [lo, la] = p.split(",").map(Number);
      return `${xOf(lo).toFixed(1)},${yOf(la).toFixed(1)}`;
    })
    .join(" ");
  const mindanao = "122.0,7.0 124.6,8.8 126.4,8.9 126.2,6.3 124.2,6.1 122.5,6.8"
    .split(" ")
    .map((p) => {
      const [lo, la] = p.split(",").map(Number);
      return `${xOf(lo).toFixed(1)},${yOf(la).toFixed(1)}`;
    })
    .join(" ");
  const visayas = "122.0,11.6 125.5,12.2 125.4,10.0 123.0,9.5 121.9,10.6"
    .split(" ")
    .map((p) => {
      const [lo, la] = p.split(",").map(Number);
      return `${xOf(lo).toFixed(1)},${yOf(la).toFixed(1)}`;
    })
    .join(" ");

  const inViewStorms = storms.filter(
    (s) => s.latestLng >= minLng - 5 && s.latestLng <= maxLng + 5 && s.latestLat >= minLat - 4 && s.latestLat <= maxLat + 4
  );

  const mrqX = xOf(121.8418);
  const mrqY = yOf(13.4483);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="wx-par-svg"
      role="img"
      aria-label="Philippine Area of Responsibility geographic tropical cyclone map"
    >
      <rect x="0" y="0" width={w} height={h} rx="12" fill="#0F172A" />
      {/* Lat/Lng graticule */}
      {[10, 20, 30].map((la) => (
        <g key={`lat-${la}`}>
          <line x1="0" y1={yOf(la)} x2={w} y2={yOf(la)} stroke="#334155" strokeWidth="0.7" strokeDasharray="3 3" />
          <text x="6" y={yOf(la) - 3} fontSize="8.5" fill="#94A3B8">{la}°N</text>
        </g>
      ))}
      {[115, 125, 135, 145, 155].map((lo) => (
        <g key={`lng-${lo}`}>
          <line x1={xOf(lo)} y1="0" x2={xOf(lo)} y2={h} stroke="#334155" strokeWidth="0.7" strokeDasharray="3 3" />
          <text x={xOf(lo) + 3} y={h - 6} fontSize="8.5" fill="#94A3B8">{lo}°E</text>
        </g>
      ))}

      {/* Official PAR boundary */}
      <polygon
        points={parPoly}
        fill="rgba(14,165,233,0.09)"
        stroke="#38BDF8"
        strokeWidth="1.5"
        strokeDasharray="6 4"
      />
      <text x={xOf(134.3)} y={yOf(24.0)} textAnchor="end" fontSize="9" fontWeight="700" fill="#7DD3FC">
        PAR (DOST-PAGASA)
      </text>

      {/* Reference Philippines landmass */}
      <polygon points={luzon} fill="#334155" stroke="#64748B" strokeWidth="0.8" />
      <polygon points={visayas} fill="#334155" stroke="#64748B" strokeWidth="0.8" />
      <polygon points={mindanao} fill="#334155" stroke="#64748B" strokeWidth="0.8" />

      {/* Marinduque marker */}
      <circle cx={mrqX} cy={mrqY} r="4.5" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.5" />
      <text x={mrqX - 6} y={mrqY + 13} textAnchor="end" fontSize="8.5" fontWeight="700" fill="#FDE68A">
        Marinduque
      </text>

      {/* Real reported storm tracks inside Western Pacific viewport */}
      {inViewStorms.map((st) => {
        const pts = st.track
          .filter((p) => p.lng >= minLng - 10 && p.lng <= maxLng + 10)
          .map((p) => `${xOf(p.lng).toFixed(1)},${yOf(p.lat).toFixed(1)}`)
          .join(" ");
        const sx = xOf(st.latestLng);
        const sy = yOf(st.latestLat);
        return (
          <g key={st.id}>
            {pts && (
              <polyline
                points={pts}
                fill="none"
                stroke={st.inPar ? "#F43F5E" : "#FB923C"}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <circle
              cx={sx}
              cy={sy}
              r="7"
              fill={st.inPar ? "rgba(244,63,94,0.28)" : "rgba(251,146,60,0.28)"}
            />
            <circle
              cx={sx}
              cy={sy}
              r="4"
              fill={st.inPar ? "#E11D48" : "#F97316"}
              stroke="#FFFFFF"
              strokeWidth="1.4"
            />
            <text x={sx + 7} y={sy - 4} fontSize="9" fontWeight="700" fill="#FFFFFF">
              {st.title}
            </text>
          </g>
        );
      })}

      {inViewStorms.length === 0 && (
        <g>
          <rect x={w / 2 - 128} y={14} width="256" height="24" rx="12" fill="rgba(15,23,42,0.82)" stroke="#38BDF8" strokeWidth="0.9" />
          <text x={w / 2} y={29} textAnchor="middle" fontSize="9.5" fill="#E0F2FE" fontWeight="600">
            No active cyclone track inside W. Pacific view
          </text>
        </g>
      )}
    </svg>
  );
};

export const TyphoonTrackingSection: React.FC = () => {
  const { prefs, isOffline } = useMoryon();
  const { pagasa, cyclones, loadCyclones } = useWeather();
  const fil = prefs.language === "fil";
  const [showGlobal, setShowGlobal] = useState(false);

  useEffect(() => {
    if (!isOffline && cyclones.status === "idle") {
      void loadCyclones(false);
    }
  }, [isOffline, cyclones.status, loadCyclones]);

  const pagasaCycloneBulletins = useMemo(
    () => pagasa.alerts.filter((a) => a.type === "tropical_cyclone"),
    [pagasa.alerts]
  );
  const parStorms = useMemo(() => cyclones.storms.filter((s) => s.inPar), [cyclones.storms]);
  const westPacStorms = useMemo(() => cyclones.storms.filter((s) => s.inWestPac && !s.inPar), [cyclones.storms]);
  const globalStorms = useMemo(() => cyclones.storms.filter((s) => !s.inWestPac), [cyclones.storms]);

  const renderStormCard = (st: TropicalCycloneItem) => (
    <div key={st.id} className="wx-provider-row" style={{ alignItems: "flex-start", flexDirection: "column", gap: 6 }}>
      <div className="row-between" style={{ width: "100%", flexWrap: "wrap", gap: 6 }}>
        <div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <strong style={{ fontSize: "0.94rem" }}>🌀 {st.title}</strong>
            <span className={`status-pill ${st.inPar ? "rejected" : st.inWestPac ? "stale" : "draft"}`}>
              {st.inPar ? "INSIDE PAR" : st.inWestPac ? "W. PACIFIC" : "OTHER BASIN"}
            </span>
          </div>
          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {st.categoryLabel} · Source: {st.sourceAgency} · {st.track.length} observed track fixes
          </div>
        </div>
        <a
          href={st.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="gps-meta-pill"
        >
          Agency Report ↗
        </a>
      </div>
      <div className="wx-mini-kv-grid" style={{ width: "100%" }}>
        <span>
          📍 Position:{" "}
          <strong>
            {Math.abs(st.latestLat).toFixed(1)}°{st.latestLat >= 0 ? "N" : "S"},{" "}
            {Math.abs(st.latestLng).toFixed(1)}°{st.latestLng >= 0 ? "E" : "W"}
          </strong>
        </span>
        <span>
          💨 Max winds:{" "}
          <strong>
            {st.maxWindKmh !== null
              ? `${st.maxWindKmh} km/h${st.maxWindKts !== null ? ` (${st.maxWindKts} kt)` : ""}`
              : "See bulletin"}
          </strong>
        </span>
        <span>
          🧭 Movement:{" "}
          <strong>
            {st.movementCompass && st.movementKmh !== null
              ? `${st.movementCompass} at ~${st.movementKmh} km/h`
              : "See bulletin"}
          </strong>
        </span>
        <span>
          📏 From Marinduque: <strong>{st.distanceFromMarinduqueKm.toLocaleString()} km</strong>
        </span>
      </div>
      <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
        Latest fix timestamp: {formatManilaTime(st.latestTimeMs, true)} PHT (observed track only — no synthetic forecast cone)
      </div>
    </div>
  );

  return (
    <div className="stack-12" data-testid="weather_typhoon_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                🌀 {fil ? "Pagsubaybay sa Bagyo (PAR)" : "Tropical Cyclone & Typhoon Center"}
              </span>
              <span className="wx-kind-chip official">PAGASA + NASA EONET</span>
            </div>
            <div className="body-sm">
              Prioritizes official DOST-PAGASA warnings; supplements observed tracks via NASA EONET v3 (JTWC / agencies)
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
            disabled={cyclones.status === "loading" || isOffline}
            onClick={() => void loadCyclones(true)}
          >
            {cyclones.status === "loading" ? "Checking…" : "↻ Check Tracks"}
          </button>
        </div>

        <ParCycloneMapSvg storms={cyclones.storms} />

        <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
          {cyclones.fetchedAtMs
            ? `Last storm track check: ${formatManilaTime(cyclones.fetchedAtMs, true)} (${formatRelativeAge(cyclones.fetchedAtMs)}) · `
            : ""}
          {cyclones.message || "Querying verified storm feeds…"}
        </div>

        {/* Official PAGASA Cyclone Bulletins (Priority #1) */}
        <div className="stack-6">
          <div className="label-xs">OFFICIAL DOST-PAGASA TROPICAL CYCLONE BULLETINS (PRIORITY)</div>
          {pagasaCycloneBulletins.length > 0 ? (
            pagasaCycloneBulletins.map((al) => (
              <a
                key={al.id}
                href={al.link}
                target="_blank"
                rel="noopener noreferrer"
                className="wx-alert-item"
              >
                <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className="label-xs" style={{ color: "var(--primary)", fontWeight: 800 }}>
                    {al.affectsMarinduque ? "AFFECTS MARINDUQUE / REGION" : "PHILIPPINES"} · {al.severity.toUpperCase()}
                  </span>
                  <span className="label-xs">{al.issuedAtMs ? formatManilaTime(al.issuedAtMs, true) : "Official"}</span>
                </div>
                <div className="title-sm">{al.headline}</div>
                <div className="body-sm">{al.description}</div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  Affected areas: {al.affectedAreas.join(", ")} · {al.authority} ↗
                </div>
              </a>
            ))
          ) : (
            <div className="wx-provider-row">
              <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                {pagasa.status === "ok"
                  ? "No active tropical cyclone warning in the latest DOST-PAGASA CAP feed."
                  : pagasa.message || "Open the official DOST-PAGASA Tropical Cyclone Bulletin portal below for TCWS signals & official forecast cones."}
              </div>
            </div>
          )}
        </div>

        {/* Active PAR & Western Pacific Observed Tracks */}
        {parStorms.length > 0 && (
          <div className="stack-6">
            <div className="label-xs" style={{ color: "var(--primary)" }}>
              ACTIVE INSIDE PAR ({parStorms.length})
            </div>
            {parStorms.map(renderStormCard)}
          </div>
        )}

        {westPacStorms.length > 0 && (
          <div className="stack-6">
            <div className="label-xs">OUTSIDE PAR — WESTERN NORTH PACIFIC ({westPacStorms.length})</div>
            {westPacStorms.map(renderStormCard)}
          </div>
        )}

        {parStorms.length === 0 && westPacStorms.length === 0 && cyclones.status === "ok" && (
          <div className="wx-provider-row" style={{ background: "var(--leaf-soft)" }}>
            <div className="body-sm" style={{ color: "var(--ink)" }}>
              ✓ No active tropical cyclone tracks currently reported in PAR or the Western North Pacific via NASA EONET. Always confirm official DOST-PAGASA severe weather bulletins for tropical cyclone wind signals (TCWS) and low-pressure areas (LPAs).
            </div>
          </div>
        )}

        {globalStorms.length > 0 && (
          <div className="stack-6">
            <button
              type="button"
              className="outline-btn"
              style={{ minHeight: 36, fontSize: "0.78rem" }}
              onClick={() => setShowGlobal((v) => !v)}
            >
              {showGlobal
                ? `Hide Other Global Basins (${globalStorms.length})`
                : `Show Other Global Basins (${globalStorms.length} outside W. Pacific)`}
            </button>
            {showGlobal && globalStorms.slice(0, 5).map(renderStormCard)}
          </div>
        )}

        <div className="chip-scroll">
          <a
            href={PAGASA_OFFICIAL_URLS.severeBulletin}
            target="_blank"
            rel="noopener noreferrer"
            className="filter-chip"
          >
            PAGASA Cyclone Bulletins ↗
          </a>
          <a
            href={PAGASA_OFFICIAL_URLS.capPortal}
            target="_blank"
            rel="noopener noreferrer"
            className="filter-chip"
          >
            PAGASA CAP Alerts ↗
          </a>
          <a
            href="https://www.pagasa.dost.gov.ph/tropical-cyclone/active-tropical-cyclone"
            target="_blank"
            rel="noopener noreferrer"
            className="filter-chip"
          >
            PAGASA Official Track &amp; Cone ↗
          </a>
        </div>

        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
          Integrity notice: MoryonGo never generates synthetic storm tracks or forecast cones. Official Tropical Cyclone Wind Signals (TCWS #1–#5) and forecast uncertainty cones are issued exclusively by DOST-PAGASA.
        </div>
      </div>
    </div>
  );
};

export const AlertsCenterSection: React.FC = () => {
  const { prefs } = useMoryon();
  const { pagasa, alertHistory, clearExpiredAlertHistory, adminAnnouncements, refreshAllWeather, isLoadingMunicipalities } =
    useWeather();
  const fil = prefs.language === "fil";
  const [muniFilter, setMuniFilter] = useState<MunicipalityName | "All" | "Marinduque">("All");
  const [tab, setTab] = useState<"active" | "history">("active");

  const activeAlerts = useMemo(() => {
    const list = pagasa.alerts;
    if (muniFilter === "All") return list;
    if (muniFilter === "Marinduque") return list.filter((a) => a.affectsMarinduque);
    const low = muniFilter.toLowerCase();
    return list.filter(
      (a) =>
        a.affectsMarinduque &&
        (a.headline.toLowerCase().includes(low) ||
          a.description.toLowerCase().includes(low) ||
          a.affectedAreas.some((ar) => ar.toLowerCase().includes(low) || ar.toLowerCase().includes("marinduque")))
    );
  }, [pagasa.alerts, muniFilter]);

  const expiredHistory = useMemo(
    () => alertHistory.filter((a) => a.status === "expired"),
    [alertHistory]
  );

  return (
    <div className="stack-12" data-testid="weather_alerts_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                ⚠️ {fil ? "Sentro ng Opisyal na Babala" : "Official Weather Alerts & Emergency Center"}
              </span>
              <span className="wx-kind-chip official">DOST-PAGASA WMO #608</span>
            </div>
            <div className="body-sm">
              Tropical cyclones, heavy rainfall, thunderstorms, gale winds &amp; flood advisories · Transport: {pagasa.transport}
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
            disabled={isLoadingMunicipalities}
            onClick={() => void refreshAllWeather(true)}
          >
            ↻ Check Feed
          </button>
        </div>

        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`filter-chip${tab === "active" ? " active" : ""}`}
              onClick={() => setTab("active")}
            >
              Active ({pagasa.alerts.length})
            </button>
            <button
              type="button"
              className={`filter-chip${tab === "history" ? " active" : ""}`}
              onClick={() => setTab("history")}
            >
              Expired History ({expiredHistory.length})
            </button>
          </div>
          <select
            className="field-input"
            style={{ width: "auto", minWidth: 150 }}
            value={muniFilter}
            onChange={(e) => setMuniFilter(e.target.value as typeof muniFilter)}
            aria-label="Filter alerts by area"
          >
            <option value="All">All Philippines</option>
            <option value="Marinduque">Marinduque / Region</option>
            {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => (
              <option key={m.name} value={m.name}>{m.name}</option>
            ))}
          </select>
        </div>

        {tab === "active" ? (
          activeAlerts.length > 0 ? (
            <div className="stack-8">
              {activeAlerts.map((al) => (
                <a
                  key={al.id}
                  href={al.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wx-alert-item"
                >
                  <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="status-pill rejected">ACTIVE · {al.severity.toUpperCase()}</span>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      Published: {al.issuedAtMs ? formatManilaTime(al.issuedAtMs, true) : al.issuedAtIso || "See bulletin"}
                    </span>
                  </div>
                  <div className="title-sm">{al.headline}</div>
                  <div className="body-sm">{al.description}</div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    <strong>Areas:</strong> {al.affectedAreas.join(", ")}
                    {al.expiresAtIso ? ` · Valid until: ${formatManilaTime(al.expiresAtIso, true)}` : ""}
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    Authority: {al.authority} · Source: {al.source} · Open original bulletin ↗
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="wx-provider-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
              <div className="title-sm">
                {pagasa.status === "ok"
                  ? "No active warnings currently matching this filter"
                  : pagasa.status === "cors_blocked"
                    ? "Web browser CORS restriction on XML feed"
                    : "Official feed currently unreachable"}
              </div>
              <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                {pagasa.message ||
                  "The absence of a displayed alert does NOT guarantee an area is safe from localized storms, sudden downpours, or hazards. Always verify official DOST-PAGASA & local DRRMO announcements."}
              </div>
            </div>
          )
        ) : (
          <div className="stack-8">
            <div className="row-between">
              <span className="label-xs">PREVIOUSLY SEEN EXPIRED BULLETINS</span>
              {expiredHistory.length > 0 && (
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={clearExpiredAlertHistory}
                >
                  Clear expired
                </button>
              )}
            </div>
            {expiredHistory.length === 0 ? (
              <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                No expired official alerts recorded on this device yet. Previously fetched PAGASA bulletins are archived here automatically when they expire.
              </div>
            ) : (
              expiredHistory.map((al) => (
                <div key={al.id} className="wx-provider-row" style={{ opacity: 0.8, flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
                  <div className="row-between" style={{ width: "100%" }}>
                    <span className="status-pill draft">EXPIRED</span>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      Last active: {formatManilaTime(al.lastSeenAtMs, true)}
                    </span>
                  </div>
                  <div className="title-sm">{al.headline}</div>
                  <div className="body-sm">{al.description}</div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {al.authority} · Areas: {al.affectedAreas.join(", ")}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <div className="chip-scroll">
          <a href={PAGASA_OFFICIAL_URLS.capPortal} target="_blank" rel="noopener noreferrer" className="filter-chip">
            PAGASA Public Alerts ↗
          </a>
          <a href={PAGASA_OFFICIAL_URLS.severeBulletin} target="_blank" rel="noopener noreferrer" className="filter-chip">
            Tropical Cyclone Bulletins ↗
          </a>
          <a href={PAGASA_OFFICIAL_URLS.weatherAdvisory} target="_blank" rel="noopener noreferrer" className="filter-chip">
            General Weather Advisories ↗
          </a>
        </div>

        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
          Important safety note: Absence of an active alert does not certify safe conditions. Monitor local Marinduque PDRRMO, MDRRMO, and Philippine Coast Guard updates during inclement weather.
        </div>
      </div>

      {/* Separate Administrative Commuter Notices */}
      <div className="moryon-card pad-14 stack-8">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="title-md">Local Admin Commuter Notices</span>
          <span className="status-pill draft">NOT OFFICIAL WEATHER</span>
        </div>
        {adminAnnouncements.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No local administrative announcements posted.
          </div>
        ) : (
          adminAnnouncements.map((an) => (
            <div key={an.id} className="wx-provider-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
              <div className="row-between" style={{ width: "100%" }}>
                <strong>{an.title}</strong>
                <span className="label-xs">{an.municipality}</span>
              </div>
              <div className="body-sm">{an.message}</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Posted by {an.author} · {formatManilaTime(an.createdAtMs, true)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const WeatherNavigationSection: React.FC = () => {
  const { prefs, activePlan, goBackFromSub, setActiveModal } = useMoryon();
  const { routeWeather } = useWeather();
  const fil = prefs.language === "fil";

  return (
    <div className="stack-12" data-testid="weather_navigation_center">
      <div className="moryon-card pad-14 stack-10">
        <div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="title-md">
              🧭 {fil ? "Panahon sa Aking Ruta" : "Weather-Aware Navigation Intelligence"}
            </span>
            <span className="wx-kind-chip forecast">EXISTING ROUTER</span>
          </div>
          <div className="body-sm">
            Directly connected to MoryonGo&apos;s live route calculator, GPS telemetry &amp; estimated travel time — never modifies your route or claims unverified road closures.
          </div>
        </div>

        {activePlan && routeWeather ? (
          <div className="stack-10">
            <div className="wx-admin-metrics">
              <div className="meter-metric-box">
                <div className="label-xs">DISTANCE</div>
                <div className="meter-metric-val teal">{activePlan.totalDistanceKm.toFixed(1)} km</div>
              </div>
              <div className="meter-metric-box">
                <div className="label-xs">EST. TRAVEL</div>
                <div className="meter-metric-val">{Math.round(activePlan.totalMinutes)} min</div>
              </div>
              <div className="meter-metric-box">
                <div className="label-xs">MAX RAIN %</div>
                <div className="meter-metric-val">
                  {routeWeather.maxRainProbPct !== null ? `${Math.round(routeWeather.maxRainProbPct)}%` : "—"}
                </div>
              </div>
              <div className="meter-metric-box">
                <div className="label-xs">MAX WIND</div>
                <div className="meter-metric-val">
                  {routeWeather.maxWindKmh !== null ? `${Math.round(routeWeather.maxWindKmh)} kph` : "—"}
                </div>
              </div>
            </div>

            <RouteWeatherCard compact={false} />

            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="crimson-btn"
                style={{ flex: 1, minHeight: 40 }}
                onClick={goBackFromSub}
              >
                🗺️ View Active Route on Map
              </button>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
                onClick={() => {
                  goBackFromSub();
                  setActiveModal({ type: "trip_planner" });
                }}
              >
                Change Route
              </button>
            </div>
          </div>
        ) : (
          <div className="wx-provider-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
            <div className="title-sm">
              {fil ? "Walang aktibong biyahe sa ngayon" : "No active trip planned yet"}
            </div>
            <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
              {fil
                ? "Pumili ng pinanggalingan at pupuntahan sa Trip Planner upang awtomatikong makita ang panahon sa simula, gitna ng ruta, at pagdating (ETA)."
                : "Select an origin and destination in the existing MoryonGo Trip Planner to automatically inspect current departure weather, midpoint route weather, destination weather at your estimated arrival time (ETA), and matching PAGASA advisories."}
            </div>
            <button
              type="button"
              className="crimson-btn"
              style={{ minHeight: 42 }}
              onClick={() => {
                goBackFromSub();
                setActiveModal({ type: "trip_planner" });
              }}
            >
              🧭 Open MoryonGo Trip Planner
            </button>
          </div>
        )}

        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
          Travel integrity policy: MoryonGo provides modeled weather forecasts to support informed travel decisions. It does NOT automatically reroute vehicles or assert that specific roads are flooded, slippery, or impassable without verified road-condition reports.
        </div>
      </div>
    </div>
  );
};
