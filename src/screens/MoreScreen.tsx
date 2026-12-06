import React from "react";
import { MUNI_CENTERS, OFFLINE_REGIONS_DEF, modeLabel } from "../constants/marinduque";
import { useMoryon } from "../context/MoryonContext";
import { useWeather } from "../context/WeatherContext";
import type { UserPrefs } from "../types/moryon";

export const MoreScreen: React.FC = () => {
  const {
    driverProfile,
    prefs,
    updatePrefs,
    liveMeter,
    offlineRegionState,
    isOffline,
    openSubScreen
  } = useMoryon();
  const { activeBundle, selectedTarget, pagasa, unreadNotificationCount } = useWeather();
  const activeCur = activeBundle?.current ?? null;
  const activeAlertCount = pagasa.alerts.filter((a) => a.affectsMarinduque).length;
  const fil = prefs.language === "fil";

  const downloadedCount = OFFLINE_REGIONS_DEF.filter(
    (r) => offlineRegionState[r.id]?.status === "downloaded"
  ).length;
  const totalBytes = Object.values(offlineRegionState || {}).reduce(
    (acc, x) => acc + (x?.bytes || 0),
    0
  );

  const renderPillGroup = <K extends keyof UserPrefs>(
    label: string,
    prefKey: K,
    opts: readonly [UserPrefs[K], string][]
  ) => (
    <div className="stack-8">
      <div className="label-xs">{label}</div>
      <div className="pref-pill-group">
        {opts.map(([val, title]) => (
          <button
            key={String(val)}
            className={`pref-pill${prefs[prefKey] === val ? " active" : ""}`}
            type="button"
            onClick={() => updatePrefs({ [prefKey]: val } as Partial<UserPrefs>)}
          >
            {title}
          </button>
        ))}
      </div>
    </div>
  );

  const toggleFavMuni = (muni: string) => {
    const cur = prefs.favoriteMunicipalities || [];
    const next = cur.includes(muni) ? cur.filter((x) => x !== muni) : [...cur, muni];
    updatePrefs({ favoriteMunicipalities: next });
  };

  return (
    <>
      <header className="tab-header stack-12">
        <h1>More</h1>
        <div
          style={{
            borderRadius: 16,
            background: "var(--surface-2)",
            border: "1px solid var(--line)",
            padding: 14
          }}
        >
          <div className="row">
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                background: "var(--primary)",
                color: "var(--on-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: "1.15rem",
                flexShrink: 0
              }}
            >
              {driverProfile ? driverProfile.driverName.slice(0, 1).toUpperCase() : "M"}
            </div>
            <div className="grow">
              <div className="title-md">
                {driverProfile ? driverProfile.driverName : "Marinduque Commuter"}
              </div>
              <div className="body-sm">
                {driverProfile
                  ? `Registered ${modeLabel(driverProfile.vehicleType)} Operator · #${driverProfile.bodyNumber}`
                  : "Commuter read-only fare mode"}
              </div>
              <div style={{ marginTop: 4 }}>
                <span className="mode-badge tricycle">● MoryonGo Marinduque</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="scroll-body">
        <div className="moryon-card pad-14 stack-12">
          <div className="title-md">Preferences</div>
          {renderPillGroup("THEME", "themeMode", [
            ["system", "System"],
            ["light", "Light"],
            ["dark", "Dark"]
          ])}
          {renderPillGroup("LANGUAGE", "language", [
            ["en", "English"],
            ["fil", "Filipino"]
          ])}
          {renderPillGroup("FARE TYPE", "fareType", [
            ["regular", "Regular"],
            ["discounted", "Student / Senior / PWD"]
          ])}

          <div className="h-divider" />
          <div className="label-xs">COMFORT &amp; READING</div>
          {renderPillGroup("TEXT SIZE", "textSize", [
            ["normal", "Normal"],
            ["large", "Large"],
            ["xlarge", "Extra large"]
          ])}
          <div className="row-between">
            <span style={{ fontSize: "0.9rem" }}>High contrast</span>
            <button
              className={`switch${prefs.highContrast ? " on" : ""}`}
              type="button"
              aria-label="High contrast"
              onClick={() => updatePrefs({ highContrast: !prefs.highContrast })}
            />
          </div>

          <div className="h-divider" />
          <div className="label-xs">COMMUTER NAVIGATION &amp; GPS</div>
          {renderPillGroup("PREFERRED MODE", "preferredMode", [
            ["all", "All"],
            ["jeepney", "Jeepney"],
            ["tricycle", "Tricycle"],
            ["ferry", "Ferry"]
          ])}
          {renderPillGroup("ROUTE PRIORITY", "routePreference", [
            ["fastest", "Fastest"],
            ["cheapest", "Lowest Fare"],
            ["fewer_transfers", "Direct"],
            ["least_walking", "Less Walk"]
          ])}
          {renderPillGroup("MAX WALKING DISTANCE", "maxWalkKm", [
            ["0.8", "0.8 km"],
            ["1.5", "1.5 km"],
            ["2.8", "2.8 km"]
          ])}

          <div className="stack-8">
            <div className="label-xs">FAVORITE MUNICIPALITIES</div>
            <div className="chip-wrap">
              {MUNI_CENTERS.map(([m]) => {
                const active = (prefs.favoriteMunicipalities || []).includes(m);
                return (
                  <button
                    key={m}
                    className={`filter-chip${active ? " active" : ""}`}
                    type="button"
                    onClick={() => toggleFavMuni(m)}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {renderPillGroup("GPS BATTERY PROFILE", "gpsBatteryProfile", [
            ["high_accuracy", "High"],
            ["balanced", "Balanced"],
            ["battery_saver", "Saver"]
          ])}

          <div className="row-between">
            <div>
              <div style={{ fontSize: "0.9rem" }}>Record recent destinations</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Planned trips only — never passive GPS
              </div>
            </div>
            <button
              className={`switch${prefs.recordRecentDestinations !== false ? " on" : ""}`}
              type="button"
              aria-label="Record recent destinations"
              onClick={() =>
                updatePrefs({ recordRecentDestinations: !(prefs.recordRecentDestinations !== false) })
              }
            />
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(3,105,161,0.48)" }}
          data-testid="more_weather_dashboard_card"
          onClick={() => openSubScreen("weather_dashboard")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(3,105,161,0.14)",
                color: "#0369a1",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.3rem",
                flexShrink: 0
              }}
            >
              {activeCur?.icon || "🌤️"}
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-md">
                  {fil ? "Panahon sa Marinduque" : "Weather Intelligence"}
                </span>
                {activeAlertCount > 0 ? (
                  <span className="status-pill rejected">
                    {activeAlertCount} PAGASA ALERT{activeAlertCount === 1 ? "" : "S"}
                  </span>
                ) : unreadNotificationCount > 0 ? (
                  <span className="status-pill stale">{unreadNotificationCount} NEW</span>
                ) : activeCur?.temperatureC !== null && activeCur?.temperatureC !== undefined ? (
                  <span className="status-pill verified">
                    {Math.round(activeCur.temperatureC)}°C
                  </span>
                ) : null}
              </div>
              <div className="body-sm">
                {activeCur
                  ? `${selectedTarget.municipality}: ${fil ? activeCur.conditionFil : activeCur.conditionEn} · 6-town forecast, RainViewer radar & PAGASA advisories`
                  : "Live 6-municipality forecast, animated weather map, RainViewer radar & PAGASA advisories"}
              </div>
            </div>
            <span style={{ color: "#0369a1", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(13,148,136,0.5)" }}
          onClick={() => openSubScreen("live_dashboard")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(13,148,136,0.14)",
                color: "#0d9488",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              📡
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6 }}>
                <span className="title-md">Live Transport Dashboard</span>
                <span className={`status-pill ${liveMeter.status === "tracking" ? "active" : "draft"}`}>
                  {liveMeter.status === "tracking" ? "LIVE" : "READY"}
                </span>
              </div>
              <div className="body-sm">
                Desktop &amp; mobile GPS monitor, trip history, routes &amp; terminals database
              </div>
            </div>
            <span style={{ color: "#0d9488", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(47,111,78,0.5)" }}
          onClick={() => openSubScreen("offline_maps")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "var(--leaf-soft)",
                color: "var(--leaf)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              {isOffline ? "📴" : "🗺️"}
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6 }}>
                <span className="title-md">Offline Maps &amp; Sync</span>
                <span className={`status-pill ${isOffline ? "stale" : "verified"}`}>
                  {isOffline ? "OFFLINE" : "ONLINE"}
                </span>
              </div>
              <div className="body-sm">
                {downloadedCount}/{OFFLINE_REGIONS_DEF.length} regions cached ·{" "}
                {(totalBytes / (1024 * 1024)).toFixed(1)} MB · Marinduque directory
              </div>
            </div>
            <span style={{ color: "var(--leaf)", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(179,18,44,0.45)" }}
          onClick={() => openSubScreen("driver_portal")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: driverProfile ? "var(--leaf-soft)" : "rgba(179,18,44,0.12)",
                color: driverProfile ? "var(--leaf)" : "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              🪪
            </div>
            <div className="grow">
              <div className="row">
                <span className="title-md">Driver Portal</span>
                {driverProfile ? (
                  <span className={`mode-badge ${driverProfile.vehicleType}`}>
                    {modeLabel(driverProfile.vehicleType)}
                  </span>
                ) : null}
              </div>
              <div className="body-sm">
                {driverProfile
                  ? `Active #${driverProfile.bodyNumber} · ${driverProfile.municipality} · Publish & manage official fares`
                  : "Jeepney, Tricycle & Ferry operators — register to publish official fares"}
              </div>
            </div>
            <span style={{ color: "var(--primary)", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div className="moryon-card" style={{ overflow: "hidden" }}>
          <button className="more-row" type="button" onClick={() => openSubScreen("fare_guide")}>
            <span className="more-row-icon">💳</span>
            <div className="grow">
              <div className="title-sm">Fare guide</div>
              <div className="body-sm">Jeepney, Tricycle &amp; Ferry official fares (read-only for commuters)</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("sani")}>
            <span className="more-row-icon">🤖</span>
            <div className="grow">
              <div className="title-sm">SANI assistant</div>
              <div className="body-sm">Ask Jeepney &amp; Tricycle directions and fares in English or Filipino</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("report_ride")}>
            <span className="more-row-icon">⚠️</span>
            <div className="grow">
              <div className="title-sm">Report a ride</div>
              <div className="body-sm">Overcharging, harassment, or reckless Jeepney/Tricycle driving</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("report_issue")}>
            <span className="more-row-icon">🗺️</span>
            <div className="grow">
              <div className="title-sm">Report a route issue</div>
              <div className="body-sm">Missing Jeepney route, wrong stop, or app issue</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
        </div>

        <div className="moryon-card" style={{ overflow: "hidden" }}>
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "about")}>
            <span className="more-row-icon">ℹ️</span>
            <div className="grow">
              <div className="title-sm">About MoryonGo</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "guidelines")}>
            <span className="more-row-icon">💬</span>
            <div className="grow">
              <div className="title-sm">Community guidelines</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "privacy")}>
            <span className="more-row-icon">🛡️</span>
            <div className="grow">
              <div className="title-sm">Privacy &amp; Terms</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "support")}>
            <span className="more-row-icon">❓</span>
            <div className="grow">
              <div className="title-sm">Support &amp; Contact</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
        </div>

        <p className="body-sm" style={{ textAlign: "center", padding: "8px 0" }}>
          MoryonGo Version 1.1.0 · Built for Marinduque commuters
          <br />
          Barangay &amp; road data © OpenStreetMap contributors
        </p>
      </div>
    </>
  );
};
