import React, { useMemo, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { AnimatedWeatherIcon } from "../../components/weather/AnimatedWeatherIcon";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  computeWeatherFreshness,
  formatManilaTime,
  formatRelativeAge,
  parseIsoTimeMs
} from "../../services/weatherValidation";
import type { MunicipalityName } from "../../types/weather";

function formatDayName(dateIso: string, idx: number, fil: boolean): string {
  if (idx === 0) return fil ? "Ngayon" : "Today";
  if (idx === 1) return fil ? "Bukas" : "Tomorrow";
  const ms = Date.parse(`${dateIso}T12:00:00+08:00`);
  if (!Number.isFinite(ms)) return dateIso;
  try {
    return new Intl.DateTimeFormat(fil ? "fil-PH" : "en-PH", {
      timeZone: "Asia/Manila",
      weekday: "short",
      month: "short",
      day: "numeric"
    }).format(new Date(ms));
  } catch {
    return dateIso;
  }
}

export const WeatherDashboardScreen: React.FC = () => {
  const {
    prefs,
    isOffline,
    userLiveTelemetry,
    liveMeter,
    goBackFromSub,
    focusGeoPointOnMap,
    openSubScreen
  } = useMoryon();
  const {
    municipalityWeather,
    selectedTarget,
    selectMunicipality,
    selectGpsWeather,
    activeBundle,
    activeFreshness,
    isLoadingMunicipalities,
    isLoadingPoint,
    municipalError,
    radar,
    activeRadarFrame,
    pagasa,
    weatherLayers,
    setWeatherLayer,
    refreshAllWeather,
    notifPrefs,
    updateNotifPrefs,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
    clearNotifications,
    adminAnnouncements
  } = useWeather();

  const fil = prefs.language === "fil";
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  const hasLiveGps =
    (liveMeter.status !== "idle" && liveMeter.lastFixMs > 0) ||
    (userLiveTelemetry.watching && userLiveTelemetry.hasRealFix);

  const cur = activeBundle?.current ?? null;
  const nowMs = Date.now();

  const next24Hourly = useMemo(() => {
    const list = activeBundle?.hourly ?? [];
    if (!list.length) return [];
    const cutoff = nowMs - 45 * 60 * 1000;
    const future = list.filter((h) => h.timeMs >= cutoff);
    return (future.length >= 6 ? future : list).slice(0, 24);
  }, [activeBundle?.hourly, nowMs]);

  const dailyList = useMemo(() => (activeBundle?.daily ?? []).slice(0, 7), [activeBundle?.daily]);
  const weekTempBounds = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const d of dailyList) {
      if (d.tempMinC !== null) min = Math.min(min, d.tempMinC);
      if (d.tempMaxC !== null) max = Math.max(max, d.tempMaxC);
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      return { min: 22, max: 35 };
    }
    return { min, max };
  }, [dailyList]);

  const daylightPct = useMemo(() => {
    const sr = parseIsoTimeMs(activeBundle?.todaySunriseIso);
    const ss = parseIsoTimeMs(activeBundle?.todaySunsetIso);
    if (!sr || !ss || ss <= sr) return null;
    return Math.max(0, Math.min(100, Math.round(((nowMs - sr) / (ss - sr)) * 100)));
  }, [activeBundle?.todaySunriseIso, activeBundle?.todaySunsetIso, nowMs]);

  const heroClass = useMemo(() => {
    if (!cur) return "wx-hero unavailable";
    if (cur.category === "thunderstorm") return "wx-hero storm";
    if (cur.category === "heavy_rain" || cur.category === "rain" || cur.category === "drizzle") {
      return "wx-hero rain";
    }
    if (cur.category === "cloudy" || cur.category === "fog") return "wx-hero cloudy";
    if (!cur.isDay) return "wx-hero night";
    return "wx-hero sunny";
  }, [cur]);

  const marinduquePagasaAlerts = useMemo(
    () => pagasa.alerts.filter((a) => a.affectsMarinduque),
    [pagasa.alerts]
  );

  const toggleMonitoredMuni = (muni: MunicipalityName) => {
    const curList = notifPrefs.monitoredMunicipalities;
    const next = curList.includes(muni) ? curList.filter((m) => m !== muni) : [...curList, muni];
    updateNotifPrefs({ monitoredMunicipalities: next });
  };

  return (
    <>
      <SubHeader
        title={fil ? "Panahon sa Marinduque" : "Weather Intelligence"}
        subtitle={
          fil
            ? "Tunay na datos · 6 Bayan · Open-Meteo, RainViewer & PAGASA"
            : "Real weather data · 6 Municipalities · Open-Meteo, RainViewer & PAGASA"
        }
        onBack={goBackFromSub}
        rightSlot={
          <button
            type="button"
            className="outline-btn"
            data-testid="weather_refresh_btn"
            style={{ width: "auto", minHeight: 36, padding: "0 12px", fontSize: "0.8rem" }}
            disabled={isLoadingMunicipalities}
            onClick={() => void refreshAllWeather(true)}
          >
            {isLoadingMunicipalities ? "…" : "↻ Refresh"}
          </button>
        }
      />

      <div className="scroll-body" style={{ maxWidth: 980, margin: "0 auto", width: "100%" }}>
        {/* Location & 6-Municipality Selector */}
        <div className="chip-scroll" role="tablist" aria-label="Select weather location">
          {hasLiveGps && (
            <button
              type="button"
              role="tab"
              aria-selected={selectedTarget.kind === "gps"}
              className={`filter-chip${selectedTarget.kind === "gps" ? " active" : ""}`}
              onClick={selectGpsWeather}
            >
              ◎ {fil ? "Aking GPS" : "My GPS"}
            </button>
          )}
          {selectedTarget.kind === "point" && (
            <button type="button" role="tab" aria-selected className="filter-chip active">
              📍 {selectedTarget.label.slice(0, 22)}
            </button>
          )}
          {MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
            const b = municipalityWeather[def.name];
            const active =
              selectedTarget.kind === "municipality" && selectedTarget.municipality === def.name;
            return (
              <button
                key={def.name}
                type="button"
                role="tab"
                data-testid={`weather_muni_chip_${def.name.toLowerCase().replace(/\s+/g, "_")}`}
                aria-selected={active}
                className={`filter-chip${active ? " active" : ""}`}
                onClick={() => selectMunicipality(def.name)}
              >
                <span>{b?.current?.icon ?? "•"}</span>{" "}
                <span>{def.name}</span>{" "}
                {b?.current?.temperatureC !== null && b?.current?.temperatureC !== undefined ? (
                  <strong>{Math.round(b.current.temperatureC)}°</strong>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Stale / Offline / Error Banner */}
        {(isOffline || activeFreshness === "stale" || municipalError) && (
          <div
            className="moryon-card pad-12"
            style={{
              background: "rgba(217,119,6,0.12)",
              borderColor: "rgba(217,119,6,0.45)"
            }}
          >
            <div className="title-sm" style={{ color: "#92400E" }}>
              {isOffline
                ? fil
                  ? "Offline Mode — Naka-cache na datos"
                  : "Offline Mode — Showing Cached Weather"
                : activeFreshness === "stale"
                  ? fil
                    ? "Babala: Luma na ang datos ng panahon (>30 min)"
                    : "Stale Data Warning (>30 min old)"
                  : municipalError}
            </div>
            <div className="body-sm" style={{ color: "var(--ink)" }}>
              {activeBundle
                ? `Last successful update: ${formatManilaTime(activeBundle.fetchedAtMs, true)} (${formatRelativeAge(activeBundle.fetchedAtMs)}). Do not treat outdated readings as live observations.`
                : "Connect to the internet and tap Refresh to retrieve real weather readings."}
            </div>
          </div>
        )}

        {/* Hero Current Weather Card */}
        <div className={heroClass} data-testid="weather_hero_card">
          <div className="row-between" style={{ alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <div className="stack-4">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="wx-hero-pill">
                  {cur
                    ? activeBundle?.isFromCache
                      ? "CACHED · MODEL CURRENT"
                      : "CURRENT · MODEL-DERIVED"
                    : "UNAVAILABLE"}
                </span>
                <span className="wx-hero-pill">
                  {activeFreshness === "fresh"
                    ? "● Fresh"
                    : activeFreshness === "aging"
                      ? "◐ Aging"
                      : activeFreshness === "stale"
                        ? "⚠ Stale"
                        : "○ No data"}
                </span>
              </div>
              <h2 className="wx-hero-place">
                {selectedTarget.label}
                {isLoadingPoint ? " …" : ""}
              </h2>
              <div className="wx-hero-sub">
                {selectedTarget.lat.toFixed(4)}° N, {selectedTarget.lng.toFixed(4)}° E
                {activeBundle?.fetchedAtMs
                  ? ` · ${fil ? "Na-update" : "Updated"} ${formatManilaTime(activeBundle.fetchedAtMs)} (${formatRelativeAge(activeBundle.fetchedAtMs)})`
                  : ""}
              </div>
            </div>
            <AnimatedWeatherIcon category={cur?.category ?? "unavailable"} isDay={cur?.isDay ?? true} size={74} />
          </div>

          <div className="row-between" style={{ alignItems: "flex-end", marginTop: 14, flexWrap: "wrap", gap: 12 }}>
            <div>
              <div className="wx-hero-temp">
                {cur?.temperatureC !== null && cur?.temperatureC !== undefined
                  ? `${Math.round(cur.temperatureC)}°C`
                  : "—"}
              </div>
              <div className="wx-hero-cond">
                {cur
                  ? fil
                    ? cur.conditionFil
                    : cur.conditionEn
                  : isLoadingMunicipalities
                    ? fil
                      ? "Kinukuha ang lagay ng panahon…"
                      : "Loading real weather data…"
                    : fil
                      ? "Walang magagamit na ulat ng panahon"
                      : "Weather data unavailable"}
              </div>
              <div className="wx-hero-sub" style={{ marginTop: 2 }}>
                {cur?.apparentTemperatureC !== null && cur?.apparentTemperatureC !== undefined
                  ? `${fil ? "Ramdam na init" : "Feels like"} ${Math.round(cur.apparentTemperatureC)}°C`
                  : ""}
                {dailyList[0]?.tempMaxC !== null &&
                dailyList[0]?.tempMinC !== null &&
                dailyList[0]
                  ? ` · H ${Math.round(dailyList[0].tempMaxC!)}° / L ${Math.round(dailyList[0].tempMinC!)}°`
                  : ""}
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="wx-hero-btn"
                onClick={() => {
                  setWeatherLayer("animatedEffects", true);
                  focusGeoPointOnMap(selectedTarget.lat, selectedTarget.lng, 12.6);
                }}
              >
                🗺️ {fil ? "Tingnan sa Mapa" : "View Animated Map"}
              </button>
              <button
                type="button"
                className="wx-hero-btn"
                onClick={() => {
                  setWeatherLayer("rainfallRadar", true);
                  focusGeoPointOnMap(selectedTarget.lat, selectedTarget.lng, 10.6);
                }}
              >
                📡 {fil ? "Buksan Radar" : "Rain Radar"}
              </button>
            </div>
          </div>
        </div>

        {/* Weather Details Grid */}
        <div className="wx-details-grid">
          <div className="wx-detail-tile">
            <div className="label-xs">💧 {fil ? "HALUMIGMIG" : "HUMIDITY"}</div>
            <div className="wx-detail-val">
              {cur?.humidityPct !== null && cur?.humidityPct !== undefined ? `${cur.humidityPct}%` : "Unavailable"}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">💨 {fil ? "HANGIN" : "WIND"}</div>
            <div className="wx-detail-val">
              {cur?.windSpeedKmh !== null && cur?.windSpeedKmh !== undefined
                ? `${Math.round(cur.windSpeedKmh)} km/h ${cur.windCompass || ""}`
                : "Unavailable"}
            </div>
            {cur?.windGustsKmh !== null && cur?.windGustsKmh !== undefined && (
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Gusts {Math.round(cur.windGustsKmh)} km/h
                {cur.windDirectionDeg !== null ? ` · ${cur.windDirectionDeg}°` : ""}
              </div>
            )}
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🌧️ {fil ? "ULAN" : "RAINFALL"}</div>
            <div className="wx-detail-val">
              {cur?.precipitationMm !== null && cur?.precipitationMm !== undefined
                ? `${cur.precipitationMm.toFixed(1)} mm`
                : "Unavailable"}
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              {cur?.precipitationProbabilityPct !== null && cur?.precipitationProbabilityPct !== undefined
                ? `${fil ? "Tsansa" : "Prob."}: ${cur.precipitationProbabilityPct}%`
                : "Current model step"}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">☁️ {fil ? "ULAP" : "CLOUD COVER"}</div>
            <div className="wx-detail-val">
              {cur?.cloudCoverPct !== null && cur?.cloudCoverPct !== undefined ? `${cur.cloudCoverPct}%` : "Unavailable"}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🧭 {fil ? "PRESYON" : "PRESSURE"}</div>
            <div className="wx-detail-val">
              {cur?.pressureMslHpa !== null && cur?.pressureMslHpa !== undefined
                ? `${Math.round(cur.pressureMslHpa)} hPa`
                : "Unavailable"}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">👁️ {fil ? "VISIBILITY" : "VISIBILITY"}</div>
            <div className="wx-detail-val">
              {cur?.visibilityMeters !== null && cur?.visibilityMeters !== undefined
                ? `${(cur.visibilityMeters / 1000).toFixed(1)} km`
                : "Unavailable"}
            </div>
          </div>
        </div>

        {/* Sunrise & Sunset */}
        {(activeBundle?.todaySunriseIso || activeBundle?.todaySunsetIso) && (
          <div className="moryon-card pad-14 stack-8">
            <div className="row-between">
              <div className="label-xs">🌅 {fil ? "SIKAT AT LUBOG NG ARAW" : "SUNRISE & SUNSET"}</div>
              <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Asia/Manila (PHT)
              </span>
            </div>
            <div className="row-between">
              <div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {fil ? "Sikat ng Araw" : "Sunrise"}
                </div>
                <div className="title-sm">{formatManilaTime(activeBundle.todaySunriseIso)}</div>
              </div>
              <div className="grow" style={{ padding: "0 14px" }}>
                <div className="wx-sun-track">
                  <div
                    className="wx-sun-fill"
                    style={{ width: `${daylightPct ?? 50}%` }}
                  />
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {fil ? "Lubog ng Araw" : "Sunset"}
                </div>
                <div className="title-sm">{formatManilaTime(activeBundle.todaySunsetIso)}</div>
              </div>
            </div>
          </div>
        )}

        {/* Official DOST-PAGASA Advisories */}
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
            <div>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-md">DOST-PAGASA Official Advisories</span>
                <span className="wx-kind-chip official">OFFICIAL</span>
              </div>
              <div className="body-sm">
                WMO Alerting Authority #608 · Tropical cyclone, heavy rainfall &amp; storm warnings
              </div>
            </div>
            <span
              className={`status-pill ${
                marinduquePagasaAlerts.length > 0
                  ? "rejected"
                  : pagasa.status === "ok"
                    ? "verified"
                    : "stale"
              }`}
            >
              {marinduquePagasaAlerts.length > 0
                ? `${marinduquePagasaAlerts.length} ALERT${marinduquePagasaAlerts.length === 1 ? "" : "S"}`
                : pagasa.status === "ok"
                  ? "NO ACTIVE WARNING"
                  : pagasa.status === "cors_blocked"
                    ? "PORTAL LINK"
                    : pagasa.status.toUpperCase()}
            </span>
          </div>

          {pagasa.alerts.length > 0 ? (
            <div className="stack-8">
              {pagasa.alerts.slice(0, 5).map((al) => (
                <a
                  key={al.id}
                  href={al.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wx-alert-item"
                  style={{
                    borderLeftColor:
                      al.severity === "emergency" || al.severity === "warning"
                        ? "var(--primary)"
                        : "#D97706"
                  }}
                >
                  <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="label-xs" style={{ fontWeight: 800, color: al.affectsMarinduque ? "var(--primary)" : "var(--ink-soft)" }}>
                      {al.affectsMarinduque ? "MARINDUQUE / MIMAROPA" : "NATIONAL BULLETIN"} · {al.severity.toUpperCase()}
                    </span>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {al.issuedAtMs ? formatManilaTime(al.issuedAtMs, true) : "See bulletin"}
                    </span>
                  </div>
                  <div className="title-sm" style={{ marginTop: 2 }}>
                    {al.headline}
                  </div>
                  <div className="body-sm" style={{ marginTop: 2 }}>
                    {al.description}
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 4 }}>
                    Authority: {al.authority} · Tap for official CAP bulletin ↗
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
              {pagasa.message || "No active warnings reported in the official DOST-PAGASA CAP feed."}
            </div>
          )}

          <div className="chip-scroll">
            <a
              href={PAGASA_OFFICIAL_URLS.capPortal}
              target="_blank"
              rel="noopener noreferrer"
              className="filter-chip"
            >
              PAGASA Public Alerts ↗
            </a>
            <a
              href={PAGASA_OFFICIAL_URLS.severeBulletin}
              target="_blank"
              rel="noopener noreferrer"
              className="filter-chip"
            >
              Tropical Cyclone Bulletins ↗
            </a>
            <a
              href={PAGASA_OFFICIAL_URLS.weatherAdvisory}
              target="_blank"
              rel="noopener noreferrer"
              className="filter-chip"
            >
              Weather Advisories ↗
            </a>
          </div>

          {adminAnnouncements.length > 0 && (
            <div className="stack-6" style={{ paddingTop: 6, borderTop: "1px dashed var(--line)" }}>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                LOCAL ADMIN ANNOUNCEMENTS (SEPARATE FROM OFFICIAL WEATHER DATA)
              </div>
              {adminAnnouncements.slice(0, 3).map((an) => (
                <div key={an.id} className="body-sm" style={{ padding: "8px 10px", borderRadius: 10, background: "var(--surface-2)" }}>
                  <div className="row-between">
                    <strong>{an.title}</strong>
                    <span className="label-xs">{an.municipality}</span>
                  </div>
                  <div>{an.message}</div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    Admin Notice · {an.author} · {formatManilaTime(an.createdAtMs, true)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 24-Hour Forecast Strip */}
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="row" style={{ gap: 6 }}>
              <span className="title-md">{fil ? "Susunod na 24 Oras" : "24-Hour Forecast"}</span>
              <span className="wx-kind-chip forecast">FORECAST</span>
            </div>
            <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
              Open-Meteo hourly model
            </span>
          </div>
          {next24Hourly.length === 0 ? (
            <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
              Hourly forecast unavailable.
            </div>
          ) : (
            <div className="wx-hourly-strip">
              {next24Hourly.map((hp, i) => (
                <div key={hp.timeIso} className={`wx-hour-card${i === 0 ? " now" : ""}`}>
                  <div className="label-xs">{i === 0 ? (fil ? "Ngayon" : "Now") : formatManilaTime(hp.timeMs)}</div>
                  <div style={{ fontSize: "1.35rem", margin: "4px 0" }}>{hp.icon}</div>
                  <div style={{ fontWeight: 800, fontSize: "0.92rem" }}>
                    {hp.temperatureC !== null ? `${Math.round(hp.temperatureC)}°` : "—"}
                  </div>
                  <div className="label-xs" style={{ color: "#0284C7" }}>
                    💧{hp.precipitationProbabilityPct !== null ? `${hp.precipitationProbabilityPct}%` : "—"}
                  </div>
                  {hp.precipitationMm !== null && hp.precipitationMm > 0 && (
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {hp.precipitationMm.toFixed(1)}mm
                    </div>
                  )}
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {hp.windSpeedKmh !== null ? `${Math.round(hp.windSpeedKmh)}kph` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 7-Day Forecast */}
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div className="row" style={{ gap: 6 }}>
              <span className="title-md">{fil ? "7-Araw na Pagtataya" : "7-Day Forecast"}</span>
              <span className="wx-kind-chip forecast">FORECAST</span>
            </div>
            <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
              Min / Max °C &amp; rain %
            </span>
          </div>
          {dailyList.length === 0 ? (
            <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
              7-day forecast unavailable.
            </div>
          ) : (
            <div className="stack-6">
              {dailyList.map((d, i) => {
                const span = Math.max(1, weekTempBounds.max - weekTempBounds.min);
                const leftPct =
                  d.tempMinC !== null ? ((d.tempMinC - weekTempBounds.min) / span) * 100 : 0;
                const widthPct =
                  d.tempMinC !== null && d.tempMaxC !== null
                    ? Math.max(10, ((d.tempMaxC - d.tempMinC) / span) * 100)
                    : 20;
                return (
                  <div key={d.dateIso} className="wx-day-row">
                    <div style={{ minWidth: 96, fontWeight: i === 0 ? 800 : 600, fontSize: "0.84rem" }}>
                      {formatDayName(d.dateIso, i, fil)}
                    </div>
                    <span style={{ fontSize: "1.2rem", width: 26, textAlign: "center" }}>{d.icon}</span>
                    <div className="label-xs" style={{ width: 42, color: "#0284C7", fontWeight: 700 }}>
                      {d.precipitationProbabilityMaxPct !== null
                        ? `💧${d.precipitationProbabilityMaxPct}%`
                        : "—"}
                    </div>
                    <div className="label-xs" style={{ width: 28, textAlign: "right", color: "var(--ink-soft)" }}>
                      {d.tempMinC !== null ? `${Math.round(d.tempMinC)}°` : "—"}
                    </div>
                    <div className="wx-range-track grow">
                      <div
                        className="wx-range-bar"
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      />
                    </div>
                    <div style={{ width: 30, fontWeight: 800, fontSize: "0.84rem" }}>
                      {d.tempMaxC !== null ? `${Math.round(d.tempMaxC)}°` : "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Six-Municipality Comparison Grid */}
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div>
              <div className="title-md">
                {fil ? "6 Bayan ng Marinduque" : "All 6 Marinduque Municipalities"}
              </div>
              <div className="body-sm">
                {fil
                  ? "Hiwalay na real-time coordinate weather bawat bayan"
                  : "Independent coordinate-specific weather per municipality"}
              </div>
            </div>
          </div>
          <div className="wx-muni-grid">
            {MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
              const b = municipalityWeather[def.name];
              const c = b?.current;
              const fresh = computeWeatherFreshness(b?.fetchedAtMs ?? null);
              const isSel =
                selectedTarget.kind === "municipality" && selectedTarget.municipality === def.name;
              return (
                <button
                  key={def.name}
                  type="button"
                  className={`wx-muni-card${isSel ? " active" : ""}`}
                  onClick={() => selectMunicipality(def.name)}
                >
                  <div className="row-between">
                    <strong style={{ fontSize: "0.9rem" }}>{def.name}</strong>
                    <span style={{ fontSize: "1.3rem" }}>{c?.icon ?? "—"}</span>
                  </div>
                  <div style={{ fontSize: "1.35rem", fontWeight: 800, margin: "2px 0" }}>
                    {c?.temperatureC !== null && c?.temperatureC !== undefined
                      ? `${Math.round(c.temperatureC)}°C`
                      : "—"}
                  </div>
                  <div className="body-sm" style={{ fontSize: "0.74rem", textAlign: "left" }}>
                    {c ? (fil ? c.conditionFil : c.conditionEn) : "Unavailable"}
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 4, textAlign: "left" }}>
                    💧{c?.precipitationProbabilityPct ?? "—"}% ·{" "}
                    {c?.precipitationMm !== null && c?.precipitationMm !== undefined
                      ? `${c.precipitationMm.toFixed(1)}mm`
                      : "—"}{" "}
                    · 💨{c?.windSpeedKmh !== null && c?.windSpeedKmh !== undefined ? `${Math.round(c.windSpeedKmh)}` : "—"}
                  </div>
                  <div className="label-xs" style={{ color: fresh === "stale" ? "#B45309" : "var(--ink-soft)", textAlign: "left" }}>
                    {b ? formatRelativeAge(b.fetchedAtMs) : "Pending"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Weather Notifications & Preferences */}
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div>
              <div className="row" style={{ gap: 6 }}>
                <span className="title-md">
                  {fil ? "Mga Abiso sa Panahon" : "Weather Alerts & Notifications"}
                </span>
                {unreadNotificationCount > 0 && (
                  <span className="status-pill active">{unreadNotificationCount} NEW</span>
                )}
              </div>
              <div className="body-sm">
                Data-backed, deduplicated alerts (never generates fake emergencies)
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.76rem" }}
              onClick={() => {
                setShowNotifPanel((v) => !v);
                if (unreadNotificationCount > 0) markAllNotificationsRead();
              }}
            >
              {showNotifPanel ? "Hide" : "Manage"}
            </button>
          </div>

          {showNotifPanel && (
            <div className="stack-10">
              <div className="row-between">
                <span className="title-sm">Enable Weather Notifications</span>
                <button
                  type="button"
                  className={`switch${notifPrefs.enabled ? " on" : ""}`}
                  aria-label="Enable weather notifications"
                  onClick={() => updateNotifPrefs({ enabled: !notifPrefs.enabled })}
                />
              </div>
              <div className="stack-6">
                <div className="label-xs">MONITORED MUNICIPALITIES</div>
                <div className="chip-wrap">
                  {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => {
                    const on = notifPrefs.monitoredMunicipalities.includes(m.name);
                    return (
                      <button
                        key={m.name}
                        type="button"
                        className={`filter-chip${on ? " active" : ""}`}
                        onClick={() => toggleMonitoredMuni(m.name)}
                      >
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="chip-wrap">
                {(
                  [
                    ["rainAlert", "Rain expected"],
                    ["heavyRainAlert", "Heavy rainfall"],
                    ["thunderstormAlert", "Thunderstorm"],
                    ["cycloneAlert", "PAGASA bulletins"],
                    ["strongWindAlert", "Strong winds"],
                    ["significantChangeAlert", "Weather changes"]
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
              <div className="h-divider" />
              <div className="row-between">
                <span className="label-xs">NOTIFICATION HISTORY ({notifications.length})</span>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    className="gps-meta-pill"
                    style={{ cursor: "pointer" }}
                    onClick={clearNotifications}
                  >
                    Clear all
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                  No triggered weather alerts yet. Alerts fire automatically when real conditions meet your selected thresholds.
                </div>
              ) : (
                <div className="stack-6">
                  {notifications.slice(0, 12).map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 10,
                        background: "var(--surface-2)",
                        borderLeft: `3px solid ${n.severity === "warning" || n.severity === "emergency" ? "var(--primary)" : "#0284C7"}`
                      }}
                    >
                      <div className="row-between">
                        <strong style={{ fontSize: "0.8rem" }}>{n.title}</strong>
                        <span className="label-xs">{n.municipality}</span>
                      </div>
                      <div className="body-sm" style={{ fontSize: "0.74rem" }}>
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
          )}
        </div>

        {/* Data Sources, Provenance & Admin Link */}
        <div className="moryon-card pad-14 stack-6" style={{ background: "var(--surface-2)" }}>
          <div className="row-between">
            <span className="label-xs">WEATHER DATA SOURCES &amp; INTEGRITY</span>
            <button
              type="button"
              className="gps-meta-pill"
              style={{ cursor: "pointer" }}
              onClick={() => openSubScreen("live_dashboard")}
            >
              Weather Admin Ops ›
            </button>
          </div>
          <div className="body-sm" style={{ fontSize: "0.74rem" }}>
            • <strong>Current &amp; Forecasts:</strong> Open-Meteo (<code>api.open-meteo.com</code>) — numerical weather model &amp; blended analysis (refreshed every 10 min; not a ground station sensor).
            <br />• <strong>Precipitation Radar:</strong> RainViewer v2 (<code>api.rainviewer.com</code>) — actual past radar mosaic observations (last 2 hrs, max zoom z{radar.maxZoom} Universal Blue).
            {weatherLayers.rainfallRadar && activeRadarFrame
              ? ` Active frame: ${formatManilaTime(activeRadarFrame.timeSec * 1000)}.`
              : ""}
            <br />• <strong>Official Warnings:</strong> DOST-PAGASA CAP v1.2 (<code>publicalert.pagasa.dost.gov.ph/feeds/</code>, WMO #608).
            <br />• <strong>Connection:</strong> {isOffline ? "Offline (using validated cache)" : "Online"}.
          </div>
        </div>
      </div>
    </>
  );
};
