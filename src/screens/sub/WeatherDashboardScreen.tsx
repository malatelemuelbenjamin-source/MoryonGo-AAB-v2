import React, { useEffect, useMemo, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { AnimatedWeatherIcon } from "../../components/weather/AnimatedWeatherIcon";
import { RouteWeatherCard } from "../../components/weather/RouteWeatherCard";
import {
  ForecastCenterSection,
  RainIntelligenceSection
} from "../../components/weather/WeatherForecastAndRainSections";
import {
  AlertsCenterSection,
  TyphoonTrackingSection,
  WeatherNavigationSection
} from "../../components/weather/WeatherHazardsAndNavSections";
import {
  HistoricalClimateSection,
  MarineWeatherSection,
  UvHeatEnvSection
} from "../../components/weather/WeatherMarineEnvHistorySections";
import {
  DataTransparencySection,
  NotificationsSection
} from "../../components/weather/WeatherNotifAndTransparencySections";
import {
  MunicipalityIntelligenceSection,
  RadarSatelliteSection
} from "../../components/weather/WeatherRadarAndMuniSections";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import {
  classifyUvIndex,
  computeDetailedFreshnessStatus,
  computeHeatIndexC,
  computeRainIntelligence,
  formatDaylightDuration
} from "../../services/weatherAnalytics";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  computeWeatherFreshness,
  formatManilaTime,
  formatRelativeAge,
  parseIsoTimeMs
} from "../../services/weatherValidation";
import type { WeatherPortalSectionId } from "../../types/weather";

const PORTAL_SECTIONS: {
  id: WeatherPortalSectionId;
  icon: string;
  labelEn: string;
  labelFil: string;
}[] = [
  { id: "overview", icon: "🌤️", labelEn: "Overview", labelFil: "Buod" },
  { id: "radar_satellite", icon: "📡", labelEn: "Radar & Sat", labelFil: "Radar at Sat" },
  { id: "forecast", icon: "📈", labelEn: "Forecast", labelFil: "Pagtataya" },
  { id: "rain", icon: "🌧️", labelEn: "Rain Intel", labelFil: "Ulan" },
  { id: "municipalities", icon: "🏘️", labelEn: "6 Towns & Brgy", labelFil: "6 Bayan" },
  { id: "typhoon", icon: "🌀", labelEn: "Typhoon", labelFil: "Bagyo" },
  { id: "alerts", icon: "⚠️", labelEn: "Alerts", labelFil: "Babala" },
  { id: "navigation", icon: "🧭", labelEn: "Route Weather", labelFil: "Ruta" },
  { id: "marine", icon: "🌊", labelEn: "Marine", labelFil: "Dagat" },
  { id: "uv_heat", icon: "☀️", labelEn: "UV & Heat", labelFil: "UV at Init" },
  { id: "history", icon: "📊", labelEn: "History", labelFil: "Kasaysayan" },
  { id: "notifications", icon: "🔔", labelEn: "Notifications", labelFil: "Abiso" },
  { id: "transparency", icon: "🔎", labelEn: "Transparency", labelFil: "Datos" }
];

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
    activePlan,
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
    pagasa,
    airQuality,
    setWeatherLayer,
    refreshAllWeather,
    unreadNotificationCount,
    markAllNotificationsRead,
    adminAnnouncements,
    heatVisionPrefs,
    heatVisionThresholds,
    activeHeatVisionSample,
    setHeatVisionEnabled,
    setHeatVisionFocusTarget
  } = useWeather();

  const fil = prefs.language === "fil";
  const [activeSection, setActiveSection] = useState<WeatherPortalSectionId>("overview");

  const hasLiveGps =
    (liveMeter.status !== "idle" && liveMeter.lastFixMs > 0) ||
    (userLiveTelemetry.watching && userLiveTelemetry.hasRealFix);

  const cur = activeBundle?.current ?? null;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const detailedFreshness = useMemo(
    () =>
      computeDetailedFreshnessStatus(
        activeBundle?.fetchedAtMs,
        Boolean(cur),
        activeBundle?.isFromCache,
        nowMs
      ),
    [activeBundle?.fetchedAtMs, activeBundle?.isFromCache, cur, nowMs]
  );

  const heatIndex = useMemo(
    () => computeHeatIndexC(cur?.temperatureC, cur?.humidityPct),
    [cur?.temperatureC, cur?.humidityPct]
  );

  const rainSummary = useMemo(
    () => computeRainIntelligence(activeBundle, nowMs),
    [activeBundle, nowMs]
  );

  const next12Hourly = useMemo(() => {
    const list = activeBundle?.hourly ?? [];
    if (!list.length) return [];
    const cutoff = nowMs - 45 * 60 * 1000;
    const future = list.filter((h) => h.timeMs >= cutoff);
    return (future.length >= 6 ? future : list).slice(0, 12);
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

  const daylightDur = useMemo(
    () => formatDaylightDuration(activeBundle?.todaySunriseIso, activeBundle?.todaySunsetIso),
    [activeBundle?.todaySunriseIso, activeBundle?.todaySunsetIso]
  );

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

  const uvDisplayVal = airQuality?.uvIndex ?? dailyList[0]?.uvIndexMax ?? null;
  const uvDisplayMeta = classifyUvIndex(uvDisplayVal);

  const handleSelectSection = (id: WeatherPortalSectionId) => {
    setActiveSection(id);
    if (id === "notifications" && unreadNotificationCount > 0) {
      markAllNotificationsRead();
    }
  };

  return (
    <>
      <SubHeader
        title={fil ? "Sentro ng Panahon" : "Weather Intelligence Center"}
        subtitle={
          fil
            ? "Totoong datos sa Marinduque · Open-Meteo, RainViewer, Himawari-9 at PAGASA"
            : "Marinduque · Open-Meteo, RainViewer, Himawari-9 & PAGASA"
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
        {/* Location & 6-Municipality Quick Switcher */}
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
              📍 {selectedTarget.label.slice(0, 24)}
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

        {/* 13-Section Weather Intelligence Navigation Rail */}
        <nav
          className="wx-section-tabs"
          role="tablist"
          aria-label="Weather intelligence sections"
          data-testid="weather_section_tabs"
        >
          {PORTAL_SECTIONS.map((sec) => {
            const isSel = activeSection === sec.id;
            const badge =
              sec.id === "alerts" && marinduquePagasaAlerts.length > 0
                ? String(marinduquePagasaAlerts.length)
                : sec.id === "notifications" && unreadNotificationCount > 0
                  ? String(unreadNotificationCount)
                  : null;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                data-testid={`weather_tab_${sec.id}`}
                aria-selected={isSel}
                className={`wx-sec-tab${isSel ? " active" : ""}`}
                onClick={() => handleSelectSection(sec.id)}
              >
                <span aria-hidden="true">{sec.icon}</span>
                <span>{fil ? sec.labelFil : sec.labelEn}</span>
                {badge && <span className="wx-sec-badge">{badge}</span>}
              </button>
            );
          })}
        </nav>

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

        {/* Section 1: OVERVIEW */}
        {activeSection === "overview" && (
          <div className="stack-12">
            {/* Hero Current Weather Card */}
            <div className={heroClass} data-testid="weather_hero_card">
              <div className="row-between" style={{ alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                <div className="stack-4">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="wx-hero-pill">
                      {cur
                        ? activeBundle?.isFromCache
                          ? "CACHED · MODEL CURRENT"
                          : "OPEN-METEO · MODEL CURRENT"
                        : "UNAVAILABLE"}
                    </span>
                    <span className="wx-hero-pill">
                      {detailedFreshness.label === "Current"
                        ? "● Current"
                        : detailedFreshness.label === "Updated"
                          ? "● Updated"
                          : detailedFreshness.label === "Delayed"
                            ? "◐ Delayed"
                            : detailedFreshness.label === "Stale"
                              ? "⚠ Stale"
                              : "○ Unavailable"}
                    </span>
                    {selectedTarget.barangayName && (
                      <span className="wx-hero-pill">~9–11 km grid</span>
                    )}
                  </div>
                  <h2 className="wx-hero-place">
                    {selectedTarget.label}
                    {isLoadingPoint ? " …" : ""}
                  </h2>
                  <div className="wx-hero-sub">
                    {selectedTarget.lat.toFixed(4)}° N, {selectedTarget.lng.toFixed(4)}° E
                    {cur?.observationTimeIso
                      ? ` · Step: ${formatManilaTime(cur.observationTimeIso)}`
                      : ""}
                    {activeBundle?.fetchedAtMs
                      ? ` · ${fil ? "Na-update" : "Synced"} ${formatManilaTime(activeBundle.fetchedAtMs)} (${formatRelativeAge(activeBundle.fetchedAtMs)})`
                      : ""}
                  </div>
                </div>
                <AnimatedWeatherIcon
                  category={cur?.category ?? "unavailable"}
                  isDay={cur?.isDay ?? true}
                  size={74}
                />
              </div>

              <div
                className="row-between"
                style={{ alignItems: "flex-end", marginTop: 14, flexWrap: "wrap", gap: 12 }}
              >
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
                    {heatIndex ? ` · Heat Index ${heatIndex.valueC.toFixed(1)}°C` : ""}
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
                    🗺️ {fil ? "Animated Mapa" : "Animated Map"}
                  </button>
                  <button
                    type="button"
                    className="wx-hero-btn"
                    onClick={() => handleSelectSection("radar_satellite")}
                  >
                    📡 {fil ? "Radar at Sat" : "Radar & Sat"}
                  </button>
                </div>
              </div>
            </div>

            {/* Active Route Weather Banner (when user has planned a trip) */}
            {activePlan && <RouteWeatherCard compact />}

            {/* Quick "When Will It Rain?" Strip */}
            <button
              type="button"
              className="moryon-card pad-12 wx-quick-strip"
              onClick={() => handleSelectSection("rain")}
            >
              <span style={{ fontSize: "1.35rem" }}>🌧️</span>
              <div className="grow" style={{ textAlign: "left" }}>
                <div className="label-xs" style={{ color: "#0284C7", fontWeight: 800 }}>
                  {fil ? "KAILAN UULAN? · RAIN INTELLIGENCE" : "WHEN WILL IT RAIN? · RAIN INTELLIGENCE"}
                </div>
                <div className="title-sm">{fil ? rainSummary.headlineFil : rainSummary.headlineEn}</div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  24h est: {rainSummary.next24hAccumMm.toFixed(1)} mm · Peak:{" "}
                  {rainSummary.peakProbPct !== null ? `${Math.round(rainSummary.peakProbPct)}%` : "—"}
                </div>
              </div>
              <span className="label-xs" style={{ color: "var(--ink-soft)" }}>Open ›</span>
            </button>

            {/* Complete 8-Tile Weather Details Grid (incl. UV & Heat Index) */}
            <div className="wx-details-grid">
              <div className="wx-detail-tile">
                <div className="label-xs">💧 {fil ? "HALUMIGMIG" : "HUMIDITY"}</div>
                <div className="wx-detail-val">
                  {cur?.humidityPct !== null && cur?.humidityPct !== undefined
                    ? `${cur.humidityPct}%`
                    : "Unavailable"}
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
                  {cur?.precipitationProbabilityPct !== null &&
                  cur?.precipitationProbabilityPct !== undefined
                    ? `${fil ? "Tsansa" : "Prob."}: ${cur.precipitationProbabilityPct}%`
                    : "Current model step"}
                </div>
              </div>
              <div className="wx-detail-tile">
                <div className="label-xs">☁️ {fil ? "ULAP" : "CLOUD COVER"}</div>
                <div className="wx-detail-val">
                  {cur?.cloudCoverPct !== null && cur?.cloudCoverPct !== undefined
                    ? `${cur.cloudCoverPct}%`
                    : "Unavailable"}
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
                <div className="label-xs">👁️ VISIBILITY</div>
                <div className="wx-detail-val">
                  {cur?.visibilityMeters !== null && cur?.visibilityMeters !== undefined
                    ? `${(cur.visibilityMeters / 1000).toFixed(1)} km`
                    : "Unavailable"}
                </div>
              </div>
              <button
                type="button"
                className="wx-detail-tile"
                style={{ cursor: "pointer", textAlign: "left" }}
                onClick={() => handleSelectSection("uv_heat")}
              >
                <div className="label-xs">☀️ UV INDEX</div>
                <div className="wx-detail-val" style={{ color: uvDisplayMeta.color }}>
                  {uvDisplayVal !== null ? uvDisplayVal.toFixed(1) : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {uvDisplayMeta.label} {airQuality?.uvIndex === undefined ? "(day max)" : ""}
                </div>
              </button>
              <button
                type="button"
                className="wx-detail-tile"
                style={{ cursor: "pointer", textAlign: "left" }}
                onClick={() => handleSelectSection("uv_heat")}
              >
                <div className="label-xs">🌡️ HEAT INDEX</div>
                <div
                  className="wx-detail-val"
                  style={{ color: heatIndex?.color ?? "var(--ink)" }}
                >
                  {heatIndex ? `${heatIndex.valueC.toFixed(1)}°C` : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {heatIndex ? heatIndex.category : "Estimated"}
                </div>
              </button>
            </div>

            {/* Sunrise, Sunset & Daylight Duration */}
            {(activeBundle?.todaySunriseIso || activeBundle?.todaySunsetIso) && (
              <div className="moryon-card pad-14 stack-8">
                <div className="row-between">
                  <div className="label-xs">
                    🌅 {fil ? "SIKAT AT LUBOG NG ARAW" : "SUNRISE & SUNSET"}
                  </div>
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {daylightDur ? `Daylight: ${daylightDur} · ` : ""}PHT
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
                      <div className="wx-sun-fill" style={{ width: `${daylightPct ?? 50}%` }} />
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

            {/* Quick Access Specialized Intelligence Centers */}
            <div className="wx-center-launcher">
              {(
                [
                  ["marine", "🌊", "Marine & Sea", "6 coastal wave grids"],
                  ["typhoon", "🌀", "Typhoon & PAR", "Cyclone tracks & signals"],
                  ["history", "📊", "Climate Archive", "ERA5 24-mo reanalysis"],
                  ["navigation", "🧭", "Route Weather", "ETA journey forecast"]
                ] as const
              ).map(([secId, ico, title, sub]) => (
                <button
                  key={secId}
                  type="button"
                  className="wx-launcher-tile"
                  onClick={() => handleSelectSection(secId)}
                >
                  <span style={{ fontSize: "1.35rem" }}>{ico}</span>
                  <div>
                    <div className="title-sm">{title}</div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>{sub}</div>
                  </div>
                </button>
              ))}
            </div>

            {/* Official DOST-PAGASA Summary */}
            <div className="moryon-card pad-14 stack-10">
              <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
                <div>
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-md">DOST-PAGASA Official Advisories</span>
                    <span className="wx-kind-chip official">OFFICIAL</span>
                  </div>
                  <div className="body-sm">
                    WMO #608 · Tropical cyclone, heavy rainfall &amp; storm warnings
                  </div>
                </div>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => handleSelectSection("alerts")}
                >
                  {marinduquePagasaAlerts.length > 0
                    ? `${marinduquePagasaAlerts.length} Alert(s) ›`
                    : "Alerts Center ›"}
                </button>
              </div>
              {pagasa.alerts.length > 0 ? (
                pagasa.alerts.slice(0, 2).map((al) => (
                  <a
                    key={al.id}
                    href={al.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wx-alert-item"
                  >
                    <div className="label-xs" style={{ color: "var(--primary)", fontWeight: 800 }}>
                      {al.affectsMarinduque ? "MARINDUQUE / MIMAROPA" : "NATIONAL"} ·{" "}
                      {al.severity.toUpperCase()}
                    </div>
                    <div className="title-sm">{al.headline}</div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {al.authority} · Tap for official bulletin ↗
                    </div>
                  </a>
                ))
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
                  Cyclone Bulletins ↗
                </a>
              </div>
              {adminAnnouncements.length > 0 && (
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  + {adminAnnouncements.length} local admin notice(s) (view in Alerts tab)
                </div>
              )}
            </div>

            {/* Compact 12h Hourly Strip (links to full 24h interactive charts) */}
            <div className="moryon-card pad-14 stack-10">
              <div className="row-between">
                <div className="row" style={{ gap: 6 }}>
                  <span className="title-md">{fil ? "Susunod na Oras" : "Hourly Forecast"}</span>
                  <span className="wx-kind-chip forecast">FORECAST</span>
                </div>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => handleSelectSection("forecast")}
                >
                  24h Charts ›
                </button>
              </div>
              {next12Hourly.length === 0 ? (
                <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                  Hourly forecast unavailable.
                </div>
              ) : (
                <div className="wx-hourly-strip">
                  {next12Hourly.map((hp, i) => (
                    <div key={hp.timeIso} className={`wx-hour-card${i === 0 ? " now" : ""}`}>
                      <div className="label-xs">
                        {i === 0 ? (fil ? "Ngayon" : "Now") : formatManilaTime(hp.timeMs)}
                      </div>
                      <div style={{ fontSize: "1.3rem" }}>{hp.icon}</div>
                      <div style={{ fontWeight: 800, fontSize: "0.92rem" }}>
                        {hp.temperatureC !== null ? `${Math.round(hp.temperatureC)}°` : "—"}
                      </div>
                      <div className="label-xs" style={{ color: "#0284C7" }}>
                        💧{hp.precipitationProbabilityPct !== null ? `${hp.precipitationProbabilityPct}%` : "—"}
                      </div>
                      <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        {hp.windSpeedKmh !== null ? `${Math.round(hp.windSpeedKmh)}kph` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Compact 7-Day Forecast */}
            <div className="moryon-card pad-14 stack-10">
              <div className="row-between">
                <div className="row" style={{ gap: 6 }}>
                  <span className="title-md">{fil ? "7-Araw na Pagtataya" : "7-Day Forecast"}</span>
                  <span className="wx-kind-chip forecast">FORECAST</span>
                </div>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => handleSelectSection("forecast")}
                >
                  Details ›
                </button>
              </div>
              {dailyList.length === 0 ? (
                <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                  7-day forecast unavailable.
                </div>
              ) : (
                <div className="stack-2">
                  {dailyList.map((d, i) => {
                    const span = Math.max(1, weekTempBounds.max - weekTempBounds.min);
                    const leftPct =
                      d.tempMinC !== null ? ((d.tempMinC - weekTempBounds.min) / span) * 100 : 0;
                    const widthPct =
                      d.tempMinC !== null && d.tempMaxC !== null
                        ? Math.max(12, ((d.tempMaxC - d.tempMinC) / span) * 100)
                        : 20;
                    return (
                      <div key={d.dateIso} className="wx-day-row">
                        <div style={{ fontWeight: i === 0 ? 800 : 600 }}>
                          {formatDayName(d.dateIso, i, fil)}
                        </div>
                        <span style={{ fontSize: "1.15rem", textAlign: "center" }}>{d.icon}</span>
                        <div className="label-xs" style={{ color: "#0284C7", fontWeight: 700, textAlign: "center" }}>
                          {d.precipitationProbabilityMaxPct !== null
                            ? `💧${d.precipitationProbabilityMaxPct}%`
                            : "—"}
                        </div>
                        <div className="label-xs" style={{ textAlign: "right", color: "var(--ink-soft)" }}>
                          {d.tempMinC !== null ? `${Math.round(d.tempMinC)}°` : "—"}
                        </div>
                        <div className="wx-range-track">
                          <div className="wx-range-bar" style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
                        </div>
                        <div style={{ fontWeight: 800, textAlign: "right" }}>
                          {d.tempMaxC !== null ? `${Math.round(d.tempMaxC)}°` : "—"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Six-Municipality Overview Grid */}
            <div className="moryon-card pad-14 stack-10">
              <div className="row-between">
                <div>
                  <div className="title-md">
                    {fil ? "6 Bayan ng Marinduque" : "All 6 Marinduque Municipalities"}
                  </div>
                  <div className="body-sm">Independent coordinate weather per town</div>
                </div>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => handleSelectSection("municipalities")}
                >
                  Compare / Brgy ›
                </button>
              </div>
              <div className="wx-muni-grid">
                {MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
                  const b = municipalityWeather[def.name];
                  const c = b?.current;
                  const fresh = computeWeatherFreshness(b?.fetchedAtMs ?? null);
                  const isSel =
                    selectedTarget.kind === "municipality" &&
                    selectedTarget.municipality === def.name;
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
                      <div style={{ fontSize: "1.35rem", fontWeight: 800 }}>
                        {c?.temperatureC !== null && c?.temperatureC !== undefined
                          ? `${Math.round(c.temperatureC)}°C`
                          : "—"}
                      </div>
                      <div className="body-sm" style={{ fontSize: "0.74rem" }}>
                        {c ? (fil ? c.conditionFil : c.conditionEn) : "Unavailable"}
                      </div>
                      <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        💧{c?.precipitationProbabilityPct ?? "—"}% ·{" "}
                        {c?.precipitationMm !== null && c?.precipitationMm !== undefined
                          ? `${c.precipitationMm.toFixed(1)}mm`
                          : "—"}{" "}
                        · 💨
                        {c?.windSpeedKmh !== null && c?.windSpeedKmh !== undefined
                          ? Math.round(c.windSpeedKmh)
                          : "—"}
                      </div>
                      <div
                        className="label-xs"
                        style={{ color: fresh === "stale" ? "#B45309" : "var(--ink-soft)" }}
                      >
                        {b ? formatRelativeAge(b.fetchedAtMs) : "Pending"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* MoryonGo HeatVision Quick Portal Card */}
            <div className="moryon-card pad-14 stack-8" data-testid="weather_portal_heatvision_card">
              <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                <div>
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-md">🌡️ HeatVision Temperature Map</span>
                    {activeHeatVisionSample.levelDef && (
                      <span
                        className="layer-count-pill"
                        style={{
                          background: `${activeHeatVisionSample.levelDef.hexColor}55`,
                          color: "var(--ink)"
                        }}
                      >
                        {activeHeatVisionSample.activeMetricC?.toFixed(1)}°C ·{" "}
                        {fil
                          ? activeHeatVisionSample.levelDef.labelFil
                          : activeHeatVisionSample.levelDef.labelEn}
                      </span>
                    )}
                  </div>
                  <div className="body-sm">
                    {fil
                      ? "Gamit ang parehong datos ng Open-Meteo sa 6 na bayan nang walang dobleng pagtawag sa API."
                      : "5-level geographic temperature intensity layer sharing this portal's Open-Meteo feed."}
                  </div>
                </div>
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`sv-mini-btn${heatVisionPrefs.enabled ? " active" : ""}`}
                    onClick={() => setHeatVisionEnabled(!heatVisionPrefs.enabled)}
                  >
                    {heatVisionPrefs.enabled ? "Layer On" : "Turn On"}
                  </button>
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.74rem" }}
                    onClick={() => openSubScreen("heat_effects_portal")}
                  >
                    🎛️ {fil ? "HeatVision Portal ›" : "HeatVision Portal ›"}
                  </button>
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.74rem" }}
                    onClick={() => {
                      setHeatVisionFocusTarget(selectedTarget.municipality);
                      setHeatVisionEnabled(true);
                      focusGeoPointOnMap(
                        selectedTarget.lat,
                        selectedTarget.lng,
                        10.8
                      );
                    }}
                  >
                    Open on Map ›
                  </button>
                </div>
              </div>
              <div className="hv-legend-chips">
                {heatVisionThresholds.levels.map((lvl) => (
                  <span key={lvl.id} className="hv-legend-chip">
                    <span className="hv-legend-dot" style={{ background: lvl.hexColor }} />
                    <span>
                      {fil ? lvl.labelFil : lvl.labelEn} ({lvl.rangeLabel})
                    </span>
                  </span>
                ))}
              </div>
            </div>

            {/* Footer Transparency & Admin Link */}
            <div className="moryon-card pad-12 row-between" style={{ background: "var(--surface-2)", flexWrap: "wrap", gap: 8 }}>
              <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                8 verified sources · Zero fabricated readings · {isOffline ? "Offline cache" : "Online"}
              </span>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => handleSelectSection("transparency")}
                >
                  Data Sources ›
                </button>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => openSubScreen("live_dashboard")}
                >
                  Admin Ops ›
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Section 2: RADAR & SATELLITE */}
        {activeSection === "radar_satellite" && <RadarSatelliteSection />}

        {/* Section 3: HOURLY & DAILY FORECAST CENTER */}
        {activeSection === "forecast" && <ForecastCenterSection />}

        {/* Section 4: RAIN INTELLIGENCE */}
        {activeSection === "rain" && <RainIntelligenceSection />}

        {/* Section 5: SIX-MUNICIPALITY & 218 BARANGAY CENTER */}
        {activeSection === "municipalities" && <MunicipalityIntelligenceSection />}

        {/* Section 6: TROPICAL CYCLONE & TYPHOON TRACKING */}
        {activeSection === "typhoon" && <TyphoonTrackingSection />}

        {/* Section 7: OFFICIAL WEATHER ALERTS & EMERGENCY CENTER */}
        {activeSection === "alerts" && <AlertsCenterSection />}

        {/* Section 8: WEATHER-AWARE NAVIGATION */}
        {activeSection === "navigation" && <WeatherNavigationSection />}

        {/* Section 9: MARINE & COASTAL WEATHER */}
        {activeSection === "marine" && <MarineWeatherSection />}

        {/* Section 10: UV INDEX, HEAT INDEX & AIR QUALITY */}
        {activeSection === "uv_heat" && <UvHeatEnvSection />}

        {/* Section 11: HISTORICAL WEATHER & CLIMATE (ERA5) */}
        {activeSection === "history" && <HistoricalClimateSection />}

        {/* Section 12: NOTIFICATIONS & QUIET HOURS */}
        {activeSection === "notifications" && <NotificationsSection />}

        {/* Section 13: DATA TRANSPARENCY & RELIABILITY */}
        {activeSection === "transparency" && <DataTransparencySection />}
      </div>
    </>
  );
};
