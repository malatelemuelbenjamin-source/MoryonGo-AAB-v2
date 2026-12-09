import React from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import { computeDetailedFreshnessStatus, isInQuietHours } from "../../services/weatherAnalytics";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MunicipalityName } from "../../types/weather";

export const NotificationsSection: React.FC = () => {
  const { prefs } = useMoryon();
  const {
    notifPrefs,
    updateNotifPrefs,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
    clearNotifications
  } = useWeather();
  const fil = prefs.language === "fil";
  const quietNow = isInQuietHours(notifPrefs);

  const toggleMuni = (muni: MunicipalityName) => {
    const cur = notifPrefs.monitoredMunicipalities;
    const next = cur.includes(muni) ? cur.filter((m) => m !== muni) : [...cur, muni];
    updateNotifPrefs({ monitoredMunicipalities: next });
  };

  return (
    <div className="stack-12" data-testid="weather_notifications_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
          <div>
            <div className="row" style={{ gap: 6 }}>
              <span className="title-md">
                🔔 {fil ? "Mga Abiso at Kagustuhan" : "Weather Notification Center"}
              </span>
              {unreadNotificationCount > 0 && (
                <span className="status-pill active">{unreadNotificationCount} NEW</span>
              )}
              {quietNow && <span className="status-pill draft">🌙 QUIET HOURS</span>}
            </div>
            <div className="body-sm">
              Data-backed, deduplicated monitoring using real provider updates (no alert spam)
            </div>
          </div>
          {unreadNotificationCount > 0 && (
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.74rem" }}
              onClick={markAllNotificationsRead}
            >
              Mark all read
            </button>
          )}
        </div>

        <div className="row-between">
          <div>
            <div className="title-sm">Enable Personalized Weather Alerts</div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              Evaluated when fresh Open-Meteo or PAGASA data loads
            </div>
          </div>
          <button
            type="button"
            className={`switch${notifPrefs.enabled ? " on" : ""}`}
            aria-label="Enable weather notifications"
            onClick={() => updateNotifPrefs({ enabled: !notifPrefs.enabled })}
          />
        </div>

        <div className="stack-6">
          <div className="label-xs">MONITORED MUNICIPALITIES ({notifPrefs.monitoredMunicipalities.length}/6)</div>
          <div className="chip-wrap">
            {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => {
              const on = notifPrefs.monitoredMunicipalities.includes(m.name);
              return (
                <button
                  key={m.name}
                  type="button"
                  className={`filter-chip${on ? " active" : ""}`}
                  onClick={() => toggleMuni(m.name)}
                >
                  {on ? "✓ " : ""}
                  {m.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="stack-6">
          <div className="label-xs">ALERT TRIGGERS</div>
          <div className="chip-wrap">
            {(
              [
                ["rainAlert", "Rain expected (≥70%)"],
                ["heavyRainAlert", "Heavy rainfall (≥7.5mm)"],
                ["thunderstormAlert", "Thunderstorms"],
                ["cycloneAlert", "Tropical cyclones / PAGASA"],
                ["strongWindAlert", "Strong winds (≥42 kph)"],
                ["significantChangeAlert", "Significant weather shifts"]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`filter-chip secondary${notifPrefs[key] ? " active" : ""}`}
                onClick={() => updateNotifPrefs({ [key]: !notifPrefs[key] })}
              >
                {notifPrefs[key] ? "✓ " : ""}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-divider" />

        {/* Quiet Hours */}
        <div className="stack-8">
          <div className="row-between">
            <div>
              <div className="title-sm">🌙 Quiet Hours (Asia/Manila PHT)</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Mutes routine rain/change notifications during sleep hours (official tropical cyclone &amp; emergency alerts still pass through)
              </div>
            </div>
            <button
              type="button"
              className={`switch${notifPrefs.quietHoursEnabled ? " on" : ""}`}
              aria-label="Enable quiet hours"
              onClick={() =>
                updateNotifPrefs({ quietHoursEnabled: !notifPrefs.quietHoursEnabled })
              }
            />
          </div>
          {notifPrefs.quietHoursEnabled && (
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <label className="row" style={{ gap: 6 }}>
                <span className="label-xs">Start:</span>
                <select
                  className="field-input"
                  style={{ width: "auto" }}
                  value={notifPrefs.quietStartHour ?? 22}
                  onChange={(e) => updateNotifPrefs({ quietStartHour: Number(e.target.value) })}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
              <label className="row" style={{ gap: 6 }}>
                <span className="label-xs">End:</span>
                <select
                  className="field-input"
                  style={{ width: "auto" }}
                  value={notifPrefs.quietEndHour ?? 6}
                  onChange={(e) => updateNotifPrefs({ quietEndHour: Number(e.target.value) })}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Notification History */}
      <div className="moryon-card pad-14 stack-8">
        <div className="row-between">
          <span className="title-md">Notification History ({notifications.length})</span>
          {notifications.length > 0 && (
            <button
              type="button"
              className="gps-meta-pill"
              style={{ cursor: "pointer" }}
              onClick={clearNotifications}
            >
              Clear history
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No weather notifications triggered yet. Notifications are recorded only when genuine weather conditions or official PAGASA alerts cross your enabled thresholds.
          </div>
        ) : (
          <div className="stack-6">
            {notifications.map((n) => (
              <div
                key={n.id}
                style={{
                  padding: "9px 11px",
                  borderRadius: 12,
                  background: "var(--surface-2)",
                  borderLeft: `3px solid ${
                    n.severity === "emergency" || n.severity === "warning"
                      ? "var(--primary)"
                      : n.severity === "advisory"
                        ? "#D97706"
                        : "#0284C7"
                  }`
                }}
              >
                <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.84rem" }}>{n.title}</strong>
                  <span className="label-xs">
                    {n.municipality} · {n.severity.toUpperCase()}
                  </span>
                </div>
                <div className="body-sm" style={{ fontSize: "0.75rem" }}>
                  {n.message}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {n.authority} · {formatManilaTime(n.createdAtMs, true)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const DataTransparencySection: React.FC = () => {
  const { isOffline, openSubScreen } = useMoryon();
  const {
    activeBundle,
    lastMunicipalSyncMs,
    radar,
    satellite,
    pagasa,
    cyclones,
    marineFetchedAtMs,
    airQuality,
    historicalClimate,
    solarLastSyncMs,
    solarBundles,
    activeSolarSample,
    providerEndpoints
  } = useWeather();

  const nowMs = Date.now();
  const omStatus = computeDetailedFreshnessStatus(
    lastMunicipalSyncMs,
    Boolean(activeBundle?.current),
    activeBundle?.isFromCache,
    nowMs
  );
  const rvStatus = computeDetailedFreshnessStatus(
    radar.fetchedAtMs,
    radar.pastFrames.length > 0,
    false,
    nowMs
  );
  const pgStatus = computeDetailedFreshnessStatus(
    pagasa.fetchedAtMs,
    pagasa.status === "ok",
    pagasa.transport === "cache",
    nowMs
  );
  const marineStatus = computeDetailedFreshnessStatus(
    marineFetchedAtMs,
    Boolean(marineFetchedAtMs),
    false,
    nowMs
  );
  const aqStatus = computeDetailedFreshnessStatus(
    airQuality?.fetchedAtMs,
    Boolean(airQuality),
    false,
    nowMs
  );
  const tcStatus = computeDetailedFreshnessStatus(
    cyclones.fetchedAtMs,
    cyclones.status === "ok",
    false,
    nowMs
  );
  const histLoadedCount = Object.keys(historicalClimate).length;

  const providers = [
    {
      name: "Open-Meteo Forecast API",
      type: "Numerical Weather Model / Forecast",
      endpoint: providerEndpoints.openMeteo,
      interval: "10 min auto-refresh (10 min cache)",
      obsTime: activeBundle?.current?.observationTimeIso
        ? formatManilaTime(activeBundle.current.observationTimeIso, true)
        : "—",
      lastSync: lastMunicipalSyncMs ? `${formatManilaTime(lastMunicipalSyncMs, true)} (${formatRelativeAge(lastMunicipalSyncMs)})` : "Pending",
      status: omStatus,
      coverage: "All 6 municipalities & 218 barangay coords (~9–11 km grid; not ground station sensors)."
    },
    {
      name: "Open-Meteo Solar Radiation API (SolarVision)",
      type: "Modeled Solar Irradiance (GHI/Direct/Diffuse/DNI/GTI in W/m²)",
      endpoint: providerEndpoints.openMeteoSolar,
      interval: "On-demand + 10 min auto-refresh when SolarVision enabled",
      obsTime: activeSolarSample.timestampIso
        ? formatManilaTime(activeSolarSample.timestampIso, true)
        : "—",
      lastSync: solarLastSyncMs
        ? `${formatManilaTime(solarLastSyncMs, true)} (${formatRelativeAge(solarLastSyncMs)})`
        : "Idle (enable SolarVision layer)",
      status: computeDetailedFreshnessStatus(
        solarLastSyncMs,
        Boolean(solarBundles.Boac?.current),
        solarBundles.Boac?.isFromCache,
        nowMs
      ),
      coverage: "6 Marinduque municipalities (~9–11 km NWP grid cell; past 24h + 48h forecast). Not a ground pyranometer."
    },
    {
      name: "RainViewer v2 API",
      type: "Observed Radar Mosaic",
      endpoint: providerEndpoints.rainViewer,
      interval: "On-demand + 5 min when active",
      obsTime: radar.pastFrames.length
        ? formatManilaTime(radar.pastFrames[radar.pastFrames.length - 1].timeSec * 1000, true)
        : "On-demand",
      lastSync: radar.fetchedAtMs ? `${formatManilaTime(radar.fetchedAtMs, true)} (${formatRelativeAge(radar.fetchedAtMs)})` : "Idle (load in Radar tab)",
      status: rvStatus,
      coverage: "Past 2 hours observed frames only; free tier capped at zoom z7, Universal Blue scheme 2. No free nowcast."
    },
    {
      name: "NASA GIBS / JMA Himawari-9",
      type: "Geostationary Satellite Imagery (Band 13 IR)",
      endpoint: providerEndpoints.gibsSatellite,
      interval: "On-demand tile fetch (daily/recent snapshots)",
      obsTime: satellite.selectedDateIso === "default" ? "Latest composite" : satellite.selectedDateIso,
      lastSync: "Public WMTS CDN",
      status: isOffline
        ? { label: "Unavailable" as const, tone: "rejected" as const }
        : { label: "Updated" as const, tone: "active" as const },
      coverage: "Western Pacific / Philippines full view; capped at WMTS zoom level 6."
    },
    {
      name: "DOST-PAGASA CAP v1.2 (WMO #608)",
      type: "Official Government Warning Feed",
      endpoint: providerEndpoints.pagasaCap,
      interval: "10 min sync (native Android HTTPS bridge)",
      obsTime: pagasa.alerts[0]?.issuedAtMs ? formatManilaTime(pagasa.alerts[0].issuedAtMs, true) : "—",
      lastSync: pagasa.fetchedAtMs ? `${formatManilaTime(pagasa.fetchedAtMs, true)} (${formatRelativeAge(pagasa.fetchedAtMs)})` : pagasa.status,
      status: pgStatus,
      coverage: "Official Philippine public warnings. Web browsers block cross-origin XML (CORS); Android APK fetches natively."
    },
    {
      name: "NASA EONET v3 Severe Storms",
      type: "Observed Tropical Cyclone Tracks",
      endpoint: providerEndpoints.nasaEonet,
      interval: "On-demand + 15 min cache",
      obsTime: cyclones.storms[0] ? formatManilaTime(cyclones.storms[0].latestTimeMs, true) : "—",
      lastSync: cyclones.fetchedAtMs ? `${formatManilaTime(cyclones.fetchedAtMs, true)} (${formatRelativeAge(cyclones.fetchedAtMs)})` : "Idle (load in Typhoon tab)",
      status: tcStatus,
      coverage: "Observed global storm fixes (e.g. JTWC). Official TCWS wind signals & cones come only from DOST-PAGASA."
    },
    {
      name: "Open-Meteo Marine API",
      type: "Modeled Coastal Wave & SST Estimate",
      endpoint: providerEndpoints.marine,
      interval: "On-demand + 30 min cache",
      obsTime: "—",
      lastSync: marineFetchedAtMs ? `${formatManilaTime(marineFetchedAtMs, true)} (${formatRelativeAge(marineFetchedAtMs)})` : "Idle (load in Marine tab)",
      status: marineStatus,
      coverage: "6 coastal water grid cells around Marinduque (coarse open-water grid; verify local PCG directives)."
    },
    {
      name: "Open-Meteo Air Quality API",
      type: "Modeled UV & Air Quality Estimate",
      endpoint: providerEndpoints.airQuality,
      interval: "On-demand + 20 min cache",
      obsTime: airQuality?.observationTimeIso ? formatManilaTime(airQuality.observationTimeIso, true) : "—",
      lastSync: airQuality?.fetchedAtMs ? `${formatManilaTime(airQuality.fetchedAtMs, true)} (${formatRelativeAge(airQuality.fetchedAtMs)})` : "Idle (load in UV tab)",
      status: aqStatus,
      coverage: "Global CAMS/GFS atmospheric model (PM2.5, PM10, US AQI, UV index); not a ground air monitor."
    },
    {
      name: "Open-Meteo ERA5 Archive",
      type: "Historical Reanalysis Dataset",
      endpoint: providerEndpoints.archive,
      interval: "On-demand + 6 hr cache",
      obsTime: "~5-day archive lag",
      lastSync: histLoadedCount > 0 ? `${histLoadedCount} town(s) loaded` : "Idle (load in History tab)",
      status:
        histLoadedCount > 0
          ? { label: "Updated" as const, tone: "active" as const }
          : { label: "Unavailable" as const, tone: "draft" as const },
      coverage: "ERA5 global climate reanalysis (~11–25 km); never mixed with live forecasts."
    }
  ];

  return (
    <div className="stack-12" data-testid="weather_transparency_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="title-md">🔎 Weather Data Transparency &amp; Reliability</div>
            <div className="body-sm">
              Connection: <strong>{isOffline ? "Offline (cached data only)" : "Online"}</strong> · Public Marinduque weather &amp; hazard feeds · All datasets strictly labeled
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.76rem" }}
            onClick={() => openSubScreen("live_dashboard")}
          >
            Admin Ops ›
          </button>
        </div>

        {/* Status Definitions */}
        <div className="chip-wrap">
          <span className="status-pill verified">Current (≤6m)</span>
          <span className="status-pill active">Updated (≤15m)</span>
          <span className="status-pill draft">Delayed (15–30m)</span>
          <span className="status-pill stale">Stale (&gt;30m)</span>
          <span className="status-pill rejected">Unavailable</span>
        </div>

        {/* Provider Matrix */}
        <div className="stack-8">
          {providers.map((p) => (
            <div key={p.name} className="wx-provider-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
              <div className="row-between" style={{ width: "100%", gap: 6, flexWrap: "wrap" }}>
                <div>
                  <strong style={{ fontSize: "0.88rem" }}>{p.name}</strong>
                  <div className="label-xs" style={{ color: "#0284C7", fontWeight: 700 }}>{p.type}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <span className={`status-pill ${p.status.tone}`}>{p.status.label}</span>
                </div>
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", wordBreak: "break-all" }}>
                {p.endpoint}
              </div>
              <div className="body-sm" style={{ fontSize: "0.74rem" }}>
                <strong>Refresh:</strong> {p.interval} · <strong>Last sync:</strong> {p.lastSync}
                {p.obsTime !== "—" ? ` · Data step: ${p.obsTime}` : ""}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                <strong>Coverage &amp; limits:</strong> {p.coverage}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Dataset Classification Legend */}
      <div className="moryon-card pad-14 stack-6" style={{ background: "var(--surface-2)" }}>
        <div className="label-xs">DATASET CLASSIFICATION GUARANTEE</div>
        <div className="body-sm" style={{ fontSize: "0.75rem" }}>
          • <span className="wx-kind-chip official">OFFICIAL</span> — Published warnings from DOST-PAGASA (WMO #608) or agency storm fixes.
          <br />• <span className="wx-kind-chip radar">OBSERVED RADAR / SATELLITE</span> — Actual past RainViewer radar mosaics &amp; Himawari-9 Band 13 infrared satellite tiles.
          <br />• <span className="wx-kind-chip forecast">FORECAST / MODEL</span> — Open-Meteo numerical weather, marine wave, UV &amp; air-quality predictions (never shown as ground sensor readings).
          <br />• <span className="wx-kind-chip reanalysis">ERA5 REANALYSIS</span> — Historical multi-year climate archive (never mixed with forecasts or current readings).
          <br />• <strong>Outdated data policy:</strong> MoryonGo never shows a LIVE or Current badge once cached data exceeds 30 minutes old.
        </div>
      </div>
    </div>
  );
};
