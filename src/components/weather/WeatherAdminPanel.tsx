import React, { useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  computeWeatherFreshness,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MunicipalityName } from "../../types/weather";

export const WeatherAdminPanel: React.FC = () => {
  const { monitorRole, setMonitorRole, isOffline, openSubScreen } = useMoryon();
  const {
    municipalityWeather,
    isLoadingMunicipalities,
    lastMunicipalSyncMs,
    municipalError,
    radar,
    pagasa,
    cyclones,
    loadCyclones,
    marineFetchedAtMs,
    marineWeather,
    loadMarineWeather,
    airQuality,
    loadAirQualityForTarget,
    historicalClimate,
    notifications,
    notifPrefs,
    refreshAllWeather,
    refreshRadarNow,
    adminAnnouncements,
    addAdminAnnouncement,
    deleteAdminAnnouncement,
    apiLogs,
    clearApiLogs,
    solarBundles,
    solarLoading,
    solarError,
    solarLastSyncMs,
    refreshSolarVision,
    clearSolarVisionCache,
    providerEndpoints
  } = useWeather();

  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [noticeMuni, setNoticeMuni] = useState<MunicipalityName | "All">("All");

  const isAuthorized = monitorRole === "authorized_monitor";
  const loadedCount = MARINDUQUE_MUNICIPALITY_COORDS.filter(
    (m) => Boolean(municipalityWeather[m.name]?.current)
  ).length;
  const marineCount = Object.keys(marineWeather).length;
  const histCount = Object.keys(historicalClimate).length;
  const solarCount = MARINDUQUE_MUNICIPALITY_COORDS.filter(
    (m) => Boolean(solarBundles[m.name] && !solarBundles[m.name]?.error)
  ).length;
  const boacSolarGrid = solarBundles.Boac;
  const staleCount = MARINDUQUE_MUNICIPALITY_COORDS.filter(
    (m) => computeWeatherFreshness(municipalityWeather[m.name]?.fetchedAtMs ?? null) === "stale"
  ).length;
  const failedLogs = apiLogs.filter((l) => !l.ok);

  return (
    <div className="stack-12" data-testid="weather_admin_panel">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="title-md">Weather Operations &amp; Provider Health</div>
            <div className="body-sm">
              Real-time monitoring across 6 municipalities · Official observations are strictly read-only
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
              onClick={() => openSubScreen("weather_dashboard")}
            >
              Open Portal
            </button>
            <button
              type="button"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
              disabled={isLoadingMunicipalities}
              onClick={() => void refreshAllWeather(true)}
            >
              {isLoadingMunicipalities ? "Refreshing…" : "↻ Refresh All"}
            </button>
          </div>
        </div>

        <div className="wx-admin-metrics">
          <div className="meter-metric-box">
            <div className="label-xs">MUNICIPALITIES</div>
            <div className="meter-metric-val teal">{loadedCount}/6</div>
          </div>
          <div className="meter-metric-box">
            <div className="label-xs">STALE TOWNS</div>
            <div className="meter-metric-val" style={{ color: staleCount > 0 ? "#B45309" : "var(--leaf)" }}>
              {staleCount}
            </div>
          </div>
          <div className="meter-metric-box">
            <div className="label-xs">ALERTS SENT</div>
            <div className="meter-metric-val">{notifications.length}</div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              {notifPrefs.enabled ? (notifPrefs.quietHoursEnabled ? "Quiet hrs on" : "Active") : "Paused"}
            </div>
          </div>
          <div className="meter-metric-box">
            <div className="label-xs">FAILED CALLS</div>
            <div className="meter-metric-val" style={{ color: failedLogs.length > 0 ? "var(--primary)" : "var(--leaf)" }}>
              {failedLogs.length}
            </div>
          </div>
        </div>

        <div className="stack-8">
          <div className="label-xs">PROVIDER CONNECTIVITY (9 VERIFIED SOURCES)</div>
          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">Open-Meteo (Current Model + 7-Day Forecast)</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", wordBreak: "break-all" }}>
                {providerEndpoints.openMeteo}
              </div>
              <div className="body-sm">
                Last sync: {lastMunicipalSyncMs ? `${formatManilaTime(lastMunicipalSyncMs)} (${formatRelativeAge(lastMunicipalSyncMs)})` : "None yet"}
                {municipalError ? ` · Error: ${municipalError}` : ""}
              </div>
            </div>
            <span className={`status-pill ${isOffline ? "stale" : loadedCount === 6 && !municipalError ? "verified" : "draft"}`}>
              {isOffline ? "OFFLINE" : loadedCount === 6 && !municipalError ? "ONLINE" : "DEGRADED"}
            </span>
          </div>

          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">Open-Meteo Solar Radiation API (SolarVision · 6 Towns)</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", wordBreak: "break-all" }}>
                {providerEndpoints.openMeteoSolar}
              </div>
              <div className="body-sm">
                {solarCount}/6 NWP grids cached
                {boacSolarGrid ? ` (Boac grid ${boacSolarGrid.gridLat.toFixed(3)}°, ${boacSolarGrid.gridLng.toFixed(3)}°)` : ""}
                {" · "}Last sync: {solarLastSyncMs ? `${formatManilaTime(solarLastSyncMs)} (${formatRelativeAge(solarLastSyncMs)})` : "Lazy (loads when layer enabled)"}
                {solarError ? ` · Error: ${solarError}` : ""}
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="outline-btn"
                disabled={solarLoading}
                style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.74rem" }}
                onClick={() => void refreshSolarVision(true)}
              >
                {solarLoading ? "Syncing…" : "Test"}
              </button>
              {solarCount > 0 && isAuthorized && (
                <button
                  type="button"
                  className="outline-btn danger"
                  style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.74rem" }}
                  onClick={clearSolarVisionCache}
                >
                  Clear Cache
                </button>
              )}
            </div>
          </div>

          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">RainViewer v2 (Observed Radar · Max z{radar.maxZoom})</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", wordBreak: "break-all" }}>
                {providerEndpoints.rainViewer}
              </div>
              <div className="body-sm">
                {radar.pastFrames.length > 0
                  ? `${radar.pastFrames.length} observed frames · Last sync: ${formatRelativeAge(radar.fetchedAtMs)}`
                  : radar.error || "On-demand (loads when Radar layer or tab opens)"}
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.74rem" }}
              onClick={() => void refreshRadarNow()}
            >
              Test
            </button>
          </div>

          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">NASA GIBS / Himawari-9 IR Satellite (Max z6)</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", wordBreak: "break-all" }}>
                {providerEndpoints.gibsSatellite}
              </div>
              <div className="body-sm">On-demand WMTS PNG imagery (CORS enabled)</div>
            </div>
            <span className={`status-pill ${isOffline ? "stale" : "verified"}`}>
              {isOffline ? "OFFLINE" : "READY"}
            </span>
          </div>

          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">DOST-PAGASA CAP v1.2 (WMO #608 Official Alerts)</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", wordBreak: "break-all" }}>
                {providerEndpoints.pagasaCap}
              </div>
              <div className="body-sm">
                Transport: {pagasa.transport} · {pagasa.message || `${pagasa.alerts.length} active bulletin(s)`}
              </div>
            </div>
            <span
              className={`status-pill ${
                pagasa.status === "ok"
                  ? "verified"
                  : pagasa.status === "cors_blocked"
                    ? "stale"
                    : "draft"
              }`}
            >
              {pagasa.status === "ok"
                ? "VERIFIED"
                : pagasa.status === "cors_blocked"
                  ? "WEB CORS"
                  : pagasa.status.toUpperCase()}
            </span>
          </div>

          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">NASA EONET v3 (Tropical Cyclone Observed Tracks)</div>
              <div className="body-sm">
                {cyclones.fetchedAtMs
                  ? `${cyclones.storms.length} global (${cyclones.storms.filter((s) => s.inPar).length} PAR) · ${formatRelativeAge(cyclones.fetchedAtMs)}`
                  : "On-demand (loads in Typhoon Center)"}
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.74rem" }}
              onClick={() => void loadCyclones(true)}
            >
              Test
            </button>
          </div>

          <div className="wx-provider-row">
            <div className="grow">
              <div className="title-sm">Open-Meteo Marine &amp; Air Quality / ERA5 Archive</div>
              <div className="body-sm">
                Marine: {marineCount}/6 coasts{marineFetchedAtMs ? ` (${formatRelativeAge(marineFetchedAtMs)})` : " · idle"} ·
                UV/AQI: {airQuality ? `US AQI ${airQuality.usAqi ?? "—"}` : "idle"} ·
                ERA5: {histCount}/6 towns cached
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.74rem" }}
              onClick={() => {
                void loadMarineWeather(true);
                void loadAirQualityForTarget(true);
              }}
            >
              Test
            </button>
          </div>
        </div>
      </div>

      <div className="moryon-card pad-14 stack-10">
        <div className="row-between">
          <div>
            <div className="title-md">Six-Municipality Data Audit (Read-Only)</div>
            <div className="body-sm">🔒 Official provider measurements cannot be manually edited or overwritten</div>
          </div>
        </div>
        <div className="stack-6">
          {MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
            const b = municipalityWeather[def.name];
            const c = b?.current;
            const fresh = computeWeatherFreshness(b?.fetchedAtMs ?? null);
            return (
              <div key={def.name} className="wx-provider-row">
                <span style={{ fontSize: "1.2rem" }}>{c?.icon ?? "—"}</span>
                <div className="grow">
                  <div className="title-sm">
                    {def.name}{" "}
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      ({def.lat.toFixed(4)}, {def.lng.toFixed(4)})
                    </span>
                  </div>
                  <div className="body-sm">
                    {c
                      ? `${c.temperatureC !== null ? `${c.temperatureC.toFixed(1)}°C` : "—"} · ${c.conditionEn} · Rain ${c.precipitationMm !== null ? `${c.precipitationMm.toFixed(1)}mm` : "—"} · Wind ${c.windSpeedKmh !== null ? `${Math.round(c.windSpeedKmh)} km/h` : "—"} ${c.windCompass || ""}`
                      : "No observation loaded"}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span
                    className={`status-pill ${
                      fresh === "fresh"
                        ? "verified"
                        : fresh === "aging"
                          ? "draft"
                          : fresh === "stale"
                            ? "stale"
                            : "rejected"
                    }`}
                  >
                    {fresh.toUpperCase()}
                  </span>
                  <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                    {b ? formatRelativeAge(b.fetchedAtMs) : "—"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="title-md">Administrative Commuter Announcements</div>
            <div className="body-sm">
              Strictly separated from official DOST-PAGASA &amp; Open-Meteo weather data
            </div>
          </div>
          {!isAuthorized && (
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.75rem" }}
              onClick={() => setMonitorRole("authorized_monitor")}
            >
              Enable Monitor Role
            </button>
          )}
        </div>

        {isAuthorized ? (
          <div className="stack-8">
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <input
                className="field-input grow"
                placeholder="Announcement title (e.g., Balanacan pier dispatch update)"
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
              />
              <select
                className="field-input"
                style={{ width: "auto", minWidth: 130 }}
                value={noticeMuni}
                onChange={(e) => setNoticeMuni(e.target.value as MunicipalityName | "All")}
              >
                <option value="All">All Towns</option>
                {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              className="field-input"
              rows={2}
              placeholder="Write local commuter notice (clearly labeled as Admin Notice, never as an official weather report)…"
              value={noticeMessage}
              onChange={(e) => setNoticeMessage(e.target.value)}
            />
            <button
              type="button"
              className="crimson-btn"
              style={{ minHeight: 38 }}
              onClick={() => {
                if (!noticeTitle.trim() || !noticeMessage.trim()) return;
                addAdminAnnouncement(noticeTitle, noticeMessage, noticeMuni);
                setNoticeTitle("");
                setNoticeMessage("");
              }}
            >
              Post Separate Admin Notice
            </button>
          </div>
        ) : (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            Read-only commuter view. Authorized monitors can publish clearly labeled local notices without altering official weather records.
          </div>
        )}

        {adminAnnouncements.length > 0 && (
          <div className="stack-6">
            {adminAnnouncements.map((a) => (
              <div key={a.id} className="wx-provider-row" style={{ alignItems: "flex-start" }}>
                <div className="grow">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="status-pill draft">ADMIN NOTICE · NOT OFFICIAL WEATHER</span>
                    <span className="label-xs">{a.municipality}</span>
                  </div>
                  <div className="title-sm" style={{ marginTop: 4 }}>
                    {a.title}
                  </div>
                  <div className="body-sm">{a.message}</div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                    By {a.author} · {formatManilaTime(a.createdAtMs, true)}
                  </div>
                </div>
                {isAuthorized && (
                  <button
                    type="button"
                    className="outline-btn danger"
                    style={{ width: "auto", minHeight: 30, padding: "0 8px", fontSize: "0.72rem" }}
                    onClick={() => deleteAdminAnnouncement(a.id)}
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="moryon-card pad-14 stack-10">
        <div className="row-between">
          <div>
            <div className="title-md">Official PAGASA Bulletins ({pagasa.alerts.length})</div>
            <div className="body-sm">Verified DOST-PAGASA CAP v1.2 feed items</div>
          </div>
          <a
            href={PAGASA_OFFICIAL_URLS.capPortal}
            target="_blank"
            rel="noopener noreferrer"
            className="gps-meta-pill"
          >
            Open PAGASA ↗
          </a>
        </div>
        {pagasa.alerts.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            {pagasa.message || "No active PAGASA CAP alerts currently listed."}
          </div>
        ) : (
          pagasa.alerts.slice(0, 6).map((al) => (
            <div key={al.id} className="wx-provider-row" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className={`status-pill ${al.affectsMarinduque ? "rejected" : "draft"}`}>
                    {al.affectsMarinduque ? "MARINDUQUE / REGION" : "NATIONAL"}
                  </span>
                  <span className="label-xs">{al.authority}</span>
                </div>
                <div className="title-sm" style={{ marginTop: 4 }}>
                  {al.headline}
                </div>
                <div className="body-sm">{al.description}</div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="moryon-card pad-14 stack-8">
        <div className="row-between">
          <div className="title-md">API Request &amp; Error Logs ({apiLogs.length})</div>
          {apiLogs.length > 0 && (
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={clearApiLogs}
            >
              Clear
            </button>
          )}
        </div>
        {apiLogs.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No weather API requests logged yet in this session.
          </div>
        ) : (
          <div className="stack-6" style={{ maxHeight: 260, overflowY: "auto" }}>
            {apiLogs.slice(0, 30).map((log) => (
              <div
                key={log.id}
                className="body-sm"
                style={{
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: log.ok ? "var(--surface-2)" : "rgba(179,18,44,0.09)",
                  fontSize: "0.74rem"
                }}
              >
                <div className="row-between">
                  <strong>
                    {log.ok ? "✓" : "✕"} {log.provider} {log.statusCode ? `(${log.statusCode})` : ""}
                  </strong>
                  <span className="label-xs">
                    {log.durationMs} ms · {formatManilaTime(log.timestampMs)}
                  </span>
                </div>
                <div style={{ color: "var(--ink-soft)" }}>{log.message}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
