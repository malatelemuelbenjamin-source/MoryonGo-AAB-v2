import React, { useEffect, useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import { BASELINE_MARINDUQUE_SETTLEMENTS } from "../../data/marinduqueSettlements";
import { buildGibsHimawariTileUrl, computeDetailedFreshnessStatus } from "../../services/weatherAnalytics";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  buildRainViewerTileUrl,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MunicipalityName, WeatherLayerState } from "../../types/weather";

export const RadarSatelliteSection: React.FC = () => {
  const { prefs, isOffline, focusGeoPointOnMap } = useMoryon();
  const {
    selectedTarget,
    radar,
    activeRadarFrame,
    setRadarFrameIndex,
    toggleRadarPlayback,
    refreshRadarNow,
    satellite,
    setSatelliteDate,
    weatherLayers,
    setWeatherLayer
  } = useWeather();

  const fil = prefs.language === "fil";
  const [previewMode, setPreviewMode] = useState<"radar" | "satellite">("radar");
  const [radarTileFailed, setRadarTileFailed] = useState(false);
  const [satTileFailed, setSatTileFailed] = useState(false);

  // Lazily fetch real RainViewer observed metadata when opening this center
  useEffect(() => {
    if (!isOffline && radar.status === "idle" && radar.pastFrames.length === 0) {
      void refreshRadarNow();
    }
  }, [isOffline, radar.status, radar.pastFrames.length, refreshRadarNow]);

  // Regional Mercator tile covering Marinduque (13.45°N, 121.84°E):
  // z7: x=107, y=59 (RainViewer max free-tier zoom; Esri uses z/y/x, keyless & WebView-safe)
  // z6: x=53, y=29 (NASA GIBS Himawari-9 max zoom; WMTS & Esri use z/y/x)
  const osmRadarBase =
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/7/59/107";
  const osmSatBase =
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/6/29/53";

  const radarTileUrl = useMemo(() => {
    if (!radar.host || !activeRadarFrame) return null;
    return buildRainViewerTileUrl(radar.host, activeRadarFrame.path, 7, 107, 59);
  }, [radar.host, activeRadarFrame]);

  const satTileUrl = useMemo(
    () => buildGibsHimawariTileUrl(satellite.selectedDateIso, 6, 53, 29),
    [satellite.selectedDateIso]
  );

  useEffect(() => {
    setRadarTileFailed(false);
  }, [radarTileUrl]);

  useEffect(() => {
    setSatTileFailed(false);
  }, [satTileUrl]);

  const layerToggles: {
    key: keyof WeatherLayerState;
    label: string;
    kind: string;
    icon: string;
  }[] = [
    { key: "rainfallRadar", label: "Observed Radar (RainViewer)", kind: "Observed Radar", icon: "📡" },
    { key: "satelliteCloud", label: "Satellite IR Clouds (Himawari-9)", kind: "Satellite Imagery", icon: "🛰️" },
    { key: "precipitationIntensity", label: "Precipitation Intensity", kind: "Model Layer", icon: "🌧️" },
    { key: "cloudCoverage", label: "Cloud Coverage %", kind: "Model Layer", icon: "☁️" },
    { key: "temperature", label: "Temperature (°C)", kind: "Model Layer", icon: "🌡️" },
    { key: "windSpeed", label: "Wind Speed (km/h)", kind: "Model Layer", icon: "💨" },
    { key: "windDirection", label: "Wind Direction Arrows", kind: "Model Layer", icon: "🧭" },
    { key: "weatherAlerts", label: "Official Weather Warnings", kind: "Official Alert", icon: "⚠️" },
    { key: "animatedEffects", label: "Animated Map Effects", kind: "Real-Data FX", icon: "✨" }
  ];

  return (
    <div className="stack-12" data-testid="weather_radar_satellite_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                {fil ? "Radar at Satellite Center" : "Live Radar & Satellite Center"}
              </span>
              <span className="wx-kind-chip radar">
                {previewMode === "radar" ? "OBSERVED RADAR" : "SATELLITE IR"}
              </span>
            </div>
            <div className="body-sm">
              {previewMode === "radar"
                ? "RainViewer v2 past 2-hour observed precipitation radar mosaic (max z7)"
                : "NASA GIBS / JMA Himawari-9 AHI Band 13 Clean Infrared cloud imagery (max z6)"}
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
            onClick={() => void refreshRadarNow()}
            disabled={radar.status === "loading" || isOffline}
          >
            {radar.status === "loading" ? "Loading…" : "↻ Reload Radar"}
          </button>
        </div>

        <div className="chip-scroll" role="tablist" aria-label="Imagery mode">
          <button
            type="button"
            role="tab"
            aria-selected={previewMode === "radar"}
            className={`filter-chip${previewMode === "radar" ? " active" : ""}`}
            onClick={() => setPreviewMode("radar")}
          >
            📡 Observed Radar (RainViewer)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={previewMode === "satellite"}
            className={`filter-chip${previewMode === "satellite" ? " active" : ""}`}
            onClick={() => setPreviewMode("satellite")}
          >
            🛰️ Satellite IR (Himawari-9)
          </button>
        </div>

        {/* Interactive Regional Imagery Preview Frame */}
        <div className="wx-imagery-frame">
          {!isOffline ? (
            <>
              <img
                src={previewMode === "radar" ? osmRadarBase : osmSatBase}
                alt="Marinduque regional OpenStreetMap base tile"
                className="wx-imagery-base"
                loading="lazy"
              />
              {previewMode === "radar" && radarTileUrl && !radarTileFailed && (
                <img
                  src={radarTileUrl}
                  alt="RainViewer observed precipitation radar over Marinduque"
                  className="wx-imagery-overlay"
                  style={{ opacity: 0.72 }}
                  onError={() => setRadarTileFailed(true)}
                />
              )}
              {previewMode === "satellite" && satTileUrl && !satTileFailed && (
                <img
                  src={satTileUrl}
                  alt="NASA GIBS Himawari-9 Band 13 Clean Infrared satellite cloud imagery"
                  className="wx-imagery-overlay"
                  style={{ opacity: 0.68, mixBlendMode: "screen" }}
                  onError={() => setSatTileFailed(true)}
                />
              )}
              {/* Exact Web Mercator pin for Boac, Marinduque (13.4483°N, 121.8418°E):
                  z7/107/59 -> (32.2%, 17.4%), z6/53/29 -> (66.1%, 58.7%) */}
              <div
                className="wx-imagery-pin"
                style={{
                  left: previewMode === "radar" ? "32.2%" : "66.1%",
                  top: previewMode === "radar" ? "17.4%" : "58.7%"
                }}
                title="Marinduque Province (13.45°N, 121.84°E)"
              >
                <span className="wx-pin-dot" />
                <span className="wx-pin-label">Marinduque</span>
              </div>
            </>
          ) : (
            <div className="wx-imagery-offline body-sm">
              Offline — live radar and satellite imagery tiles require an internet connection.
            </div>
          )}
          <div className="wx-imagery-badge">
            {previewMode === "radar"
              ? activeRadarFrame
                ? `Observed: ${formatManilaTime(activeRadarFrame.timeSec * 1000, true)} · z7`
                : radar.error || "Loading RainViewer frames…"
              : `Himawari-9 IR · ${satellite.selectedDateIso === "default" ? "Latest composite" : satellite.selectedDateIso} · z6`}
          </div>
        </div>

        {/* Playback / Date Controls */}
        {previewMode === "radar" ? (
          <div className="stack-8">
            {radar.pastFrames.length > 0 ? (
              <div className="wx-radar-bar" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                  onClick={() => {
                    if (!weatherLayers.rainfallRadar) setWeatherLayer("rainfallRadar", true);
                    toggleRadarPlayback();
                  }}
                >
                  {radar.playing ? "⏸ Pause" : "▶ Play"}
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, radar.pastFrames.length - 1)}
                  value={radar.activeFrameIndex}
                  onChange={(e) => setRadarFrameIndex(Number(e.target.value))}
                  aria-label="Radar observation frame timeline"
                  style={{ flex: 1 }}
                />
                <span className="label-xs" style={{ minWidth: 68, textAlign: "right" }}>
                  {radar.activeFrameIndex + 1}/{radar.pastFrames.length}
                </span>
              </div>
            ) : (
              <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                {radar.error || "No observed radar frames loaded yet. Tap Reload Radar above."}
              </div>
            )}
            <div className="wx-radar-legend">
              <span className="label-xs">Rain intensity (Universal Blue):</span>
              <span className="wx-legend-swatch" style={{ background: "#93C5FD" }}>Light</span>
              <span className="wx-legend-swatch" style={{ background: "#0284C7", color: "#fff" }}>Moderate</span>
              <span className="wx-legend-swatch" style={{ background: "#1D4ED8", color: "#fff" }}>Heavy</span>
              <span className="wx-legend-swatch" style={{ background: "#7C3AED", color: "#fff" }}>Intense</span>
            </div>
          </div>
        ) : (
          <div className="stack-8">
            <div className="label-xs">HISTORICAL SATELLITE IMAGERY DATE (UTC)</div>
            <div className="chip-scroll">
              {satellite.availableDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`filter-chip${satellite.selectedDateIso === d ? " active" : ""}`}
                  onClick={() => setSatelliteDate(d)}
                >
                  {d === "default" ? "Latest Available" : d}
                </button>
              ))}
            </div>
            {satTileFailed && (
              <div className="body-sm" style={{ color: "#B45309" }}>
                Selected date tile returned unavailable from NASA GIBS. Try &ldquo;Latest Available&rdquo; or an earlier date.
              </div>
            )}
          </div>
        )}

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="crimson-btn"
            style={{ flex: 1, minWidth: 160, minHeight: 42 }}
            onClick={() => {
              if (previewMode === "radar") {
                setWeatherLayer("rainfallRadar", true);
                focusGeoPointOnMap(selectedTarget.lat, selectedTarget.lng, 9.8);
              } else {
                setWeatherLayer("satelliteCloud", true);
                focusGeoPointOnMap(selectedTarget.lat, selectedTarget.lng, 7.6);
              }
            }}
          >
            🗺️ {previewMode === "radar" ? "Open Live Radar on Map" : "Open Satellite IR on Map"}
          </button>
        </div>
      </div>

      {/* Independent Map Weather Layer Controls */}
      <div className="moryon-card pad-14 stack-10">
        <div>
          <div className="title-md">{fil ? "Mga Layer ng Panahon sa Mapa" : "Independent Map Weather Layers"}</div>
          <div className="body-sm">
            Enable or disable individual overlays on the existing MoryonGo map without reloading map data
          </div>
        </div>
        <div className="stack-6">
          {layerToggles.map((item) => {
            const on = Boolean(weatherLayers[item.key]);
            return (
              <label key={item.key} className={`layer-toggle-row ${on ? "on" : ""}`}>
                <span className="layer-toggle-icon">{item.icon}</span>
                <div className="grow">
                  <div className="title-sm">{item.label}</div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>{item.kind}</div>
                </div>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => setWeatherLayer(item.key, e.target.checked)}
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* Honest Coverage Limitation Notice */}
      <div className="moryon-card pad-12" style={{ background: "var(--surface-2)" }}>
        <div className="label-xs">RADAR &amp; SATELLITE COVERAGE INTEGRITY</div>
        <div className="body-sm" style={{ fontSize: "0.75rem", marginTop: 4 }}>
          • <strong>RainViewer v2 Free Tier (2026):</strong> Observed past 2-hour radar frames only (max zoom z7). Free-tier satellite IR &amp; future radar nowcast were discontinued by RainViewer, so MoryonGo never fabricates future radar frames.
          <br />• <strong>NASA GIBS Himawari-9 IR:</strong> Official JMA geostationary Band 13 infrared composites (daily/recent snapshots, max zoom z6). Brighter areas indicate colder, higher cloud tops.
          <br />• <strong>Local Doppler Limits:</strong> Marinduque sits between nearby regional Philippine radar sites; terrain or radar maintenance can occasionally reduce echo visibility over parts of the island.
        </div>
      </div>
    </div>
  );
};

export const MunicipalityIntelligenceSection: React.FC = () => {
  const { prefs, focusGeoPointOnMap } = useMoryon();
  const {
    municipalityWeather,
    selectedTarget,
    activeBundle,
    selectMunicipality,
    inspectBarangayWeather,
    pagasa,
    isLoadingPoint
  } = useWeather();

  const fil = prefs.language === "fil";
  const [muniQuery, setMuniQuery] = useState("");
  const [brgyQuery, setBrgyQuery] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "temp" | "rain" | "wind">("name");

  const nowMs = Date.now();

  const filteredMunis = useMemo(() => {
    const q = muniQuery.trim().toLowerCase();
    const list = MARINDUQUE_MUNICIPALITY_COORDS.filter((m) => !q || m.name.toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      const ca = municipalityWeather[a.name]?.current;
      const cb = municipalityWeather[b.name]?.current;
      if (sortBy === "temp") return (cb?.temperatureC ?? -99) - (ca?.temperatureC ?? -99);
      if (sortBy === "rain") {
        return (cb?.precipitationProbabilityPct ?? -1) - (ca?.precipitationProbabilityPct ?? -1);
      }
      if (sortBy === "wind") return (cb?.windSpeedKmh ?? -1) - (ca?.windSpeedKmh ?? -1);
      return a.name.localeCompare(b.name);
    });
  }, [muniQuery, sortBy, municipalityWeather]);

  const barangayMatches = useMemo(() => {
    const q = brgyQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return BASELINE_MARINDUQUE_SETTLEMENTS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.municipality.toLowerCase().includes(q)
    ).slice(0, 12);
  }, [brgyQuery]);

  const muniHasAlert = (muni: MunicipalityName) => {
    const lower = muni.toLowerCase();
    return pagasa.alerts.filter(
      (a) =>
        a.affectsMarinduque &&
        (a.headline.toLowerCase().includes(lower) ||
          a.description.toLowerCase().includes(lower) ||
          a.affectedAreas.some((ar) => ar.toLowerCase().includes(lower) || ar.toLowerCase().includes("marinduque")))
    ).length;
  };

  return (
    <div className="stack-12" data-testid="weather_municipalities_center">
      {/* Search & Sort Header */}
      <div className="moryon-card pad-14 stack-10">
        <div>
          <div className="title-md">
            {fil ? "6 Bayan ng Marinduque" : "Six-Municipality Weather Intelligence"}
          </div>
          <div className="body-sm">
            Compare independent coordinate weather across Boac, Mogpog, Gasan, Buenavista, Torrijos &amp; Santa Cruz
          </div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input
            className="field-input grow"
            placeholder={fil ? "Maghanap ng bayan…" : "Filter municipality…"}
            value={muniQuery}
            onChange={(e) => setMuniQuery(e.target.value)}
            aria-label="Filter municipality"
          />
          <select
            className="field-input"
            style={{ width: "auto", minWidth: 136 }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort municipalities"
          >
            <option value="name">Sort: A–Z</option>
            <option value="temp">Sort: Warmest</option>
            <option value="rain">Sort: Rain %</option>
            <option value="wind">Sort: Windiest</option>
          </select>
        </div>

        <div className="wx-muni-grid">
          {filteredMunis.map((def) => {
            const b = municipalityWeather[def.name];
            const c = b?.current;
            const status = computeDetailedFreshnessStatus(b?.fetchedAtMs, Boolean(c), b?.isFromCache, nowMs);
            const alertCnt = muniHasAlert(def.name);
            const isSel = selectedTarget.kind === "municipality" && selectedTarget.municipality === def.name;
            const today = b?.daily?.[0];
            return (
              <div
                key={def.name}
                className={`wx-muni-card${isSel ? " active" : ""}`}
                style={{ cursor: "default" }}
              >
                <div className="row-between">
                  <strong style={{ fontSize: "0.94rem" }}>{def.name}</strong>
                  <span style={{ fontSize: "1.35rem" }}>{c?.icon ?? "—"}</span>
                </div>
                <div className="row-between" style={{ alignItems: "baseline" }}>
                  <div style={{ fontSize: "1.4rem", fontWeight: 800 }}>
                    {c?.temperatureC !== null && c?.temperatureC !== undefined
                      ? `${c.temperatureC.toFixed(1)}°C`
                      : "—"}
                  </div>
                  <span className={`status-pill ${status.tone}`} style={{ fontSize: "0.62rem" }}>
                    {status.label}
                  </span>
                </div>
                <div className="body-sm" style={{ fontSize: "0.75rem" }}>
                  {c ? (fil ? c.conditionFil : c.conditionEn) : "Unavailable"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  RH {c?.humidityPct ?? "—"}% · 💧{c?.precipitationProbabilityPct ?? "—"}% ·{" "}
                  {c?.precipitationMm !== null && c?.precipitationMm !== undefined ? `${c.precipitationMm.toFixed(1)}mm` : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  💨 {c?.windSpeedKmh !== null && c?.windSpeedKmh !== undefined ? `${Math.round(c.windSpeedKmh)} km/h ${c.windCompass || ""}` : "—"}
                  {today?.tempMaxC !== null && today?.tempMinC !== null && today
                    ? ` · H${Math.round(today.tempMaxC!)}°/L${Math.round(today.tempMinC!)}°`
                    : ""}
                </div>
                {alertCnt > 0 && (
                  <div className="label-xs" style={{ color: "var(--primary)", fontWeight: 800 }}>
                    ⚠️ {alertCnt} official advisory
                  </div>
                )}
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {def.lat.toFixed(4)}°N, {def.lng.toFixed(4)}°E · {b ? formatRelativeAge(b.fetchedAtMs) : "Pending"}
                </div>
                <div className="row" style={{ gap: 6, marginTop: 4 }}>
                  <button
                    type="button"
                    className="gps-meta-pill"
                    style={{ flex: 1, cursor: "pointer", justifyContent: "center" }}
                    onClick={() => selectMunicipality(def.name)}
                  >
                    {isSel ? "✓ Selected" : "Select"}
                  </button>
                  <button
                    type="button"
                    className="gps-meta-pill"
                    style={{ cursor: "pointer" }}
                    onClick={() => focusGeoPointOnMap(def.lat, def.lng, 12.8)}
                    aria-label={`View ${def.name} on map`}
                  >
                    🗺️ Map
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Side-by-Side Comparison Table */}
      <div className="moryon-card pad-14 stack-8">
        <div className="title-md">Side-by-Side Comparison</div>
        <div style={{ overflowX: "auto" }}>
          <table className="wx-table">
            <thead>
              <tr>
                <th>Municipality</th>
                <th>Temp</th>
                <th>Feels</th>
                <th>RH</th>
                <th>Rain %</th>
                <th>Rain mm</th>
                <th>Wind</th>
              </tr>
            </thead>
            <tbody>
              {MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
                const c = municipalityWeather[def.name]?.current;
                return (
                  <tr key={def.name}>
                    <td><strong>{def.name}</strong></td>
                    <td>{c?.temperatureC !== null && c?.temperatureC !== undefined ? `${c.temperatureC.toFixed(1)}°` : "—"}</td>
                    <td>{c?.apparentTemperatureC !== null && c?.apparentTemperatureC !== undefined ? `${Math.round(c.apparentTemperatureC)}°` : "—"}</td>
                    <td>{c?.humidityPct !== null && c?.humidityPct !== undefined ? `${c.humidityPct}%` : "—"}</td>
                    <td>{c?.precipitationProbabilityPct !== null && c?.precipitationProbabilityPct !== undefined ? `${c.precipitationProbabilityPct}%` : "—"}</td>
                    <td>{c?.precipitationMm !== null && c?.precipitationMm !== undefined ? `${c.precipitationMm.toFixed(1)}` : "—"}</td>
                    <td>{c?.windSpeedKmh !== null && c?.windSpeedKmh !== undefined ? `${Math.round(c.windSpeedKmh)} ${c.windCompass || ""}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 218 PSGC Barangay Weather Lookup */}
      <div className="moryon-card pad-14 stack-10">
        <div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="title-md">📍 {fil ? "Panahon sa Barangay (218 PSGC)" : "Barangay Weather Lookup (218 PSGC)"}</span>
            <span className="wx-kind-chip forecast">~9–11 KM MODEL GRID</span>
          </div>
          <div className="body-sm">
            Query weather at any verified Marinduque barangay coordinate. Because Open-Meteo is a regional numerical weather grid (~9–11 km resolution), neighboring barangays may share the same grid cell — this is never presented as an in-barangay ground sensor.
          </div>
        </div>
        <input
          className="field-input"
          data-testid="weather_barangay_search_input"
          placeholder={fil ? "Hanapin ang barangay (hal. Cawit, Maniwaya, Poctoy, Balanacan)…" : "Search barangay (e.g. Cawit, Maniwaya, Poctoy, Balanacan)…"}
          value={brgyQuery}
          onChange={(e) => setBrgyQuery(e.target.value)}
        />
        {isLoadingPoint && (
          <div className="body-sm" style={{ color: "#0284C7" }}>
            Loading coordinate weather from Open-Meteo…
          </div>
        )}
        {selectedTarget.barangayName && activeBundle?.current && !isLoadingPoint && (
          <div className="wx-rain-callout" style={{ padding: "10px 12px" }}>
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <div>
                <div className="label-xs" style={{ color: "#0284C7", fontWeight: 800 }}>
                  ACTIVE BARANGAY READING (~9–11 KM MODEL CELL)
                </div>
                <div className="title-sm">
                  {activeBundle.current.icon} {selectedTarget.label} —{" "}
                  {activeBundle.current.temperatureC !== null
                    ? `${activeBundle.current.temperatureC.toFixed(1)}°C`
                    : "—"}
                </div>
              </div>
              <button
                type="button"
                className="gps-meta-pill"
                style={{ cursor: "pointer" }}
                onClick={() => focusGeoPointOnMap(selectedTarget.lat, selectedTarget.lng, 13.5)}
              >
                🗺️ View on Map
              </button>
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              {fil ? activeBundle.current.conditionFil : activeBundle.current.conditionEn} · RH{" "}
              {activeBundle.current.humidityPct ?? "—"}% · Rain{" "}
              {activeBundle.current.precipitationProbabilityPct ?? "—"}% · Wind{" "}
              {activeBundle.current.windSpeedKmh !== null
                ? `${Math.round(activeBundle.current.windSpeedKmh)} km/h ${activeBundle.current.windCompass || ""}`
                : "—"}
            </div>
          </div>
        )}
        {brgyQuery.trim().length >= 2 && barangayMatches.length === 0 && (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No matching Marinduque barangay found for &ldquo;{brgyQuery}&rdquo;.
          </div>
        )}
        {barangayMatches.length > 0 && (
          <div className="stack-6">
            {barangayMatches.map((s) => (
              <div
                key={`${s.municipality}-${s.name}`}
                className="wx-provider-row"
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}
              >
                <div className="grow">
                  <div className="title-sm">
                    Brgy. {s.name} · <span style={{ color: "var(--ink-soft)", fontWeight: 500 }}>{s.municipality}</span>
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    Verified coord: {s.lat.toFixed(4)}°N, {s.lng.toFixed(4)}°E
                  </div>
                </div>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.75rem" }}
                  onClick={() => {
                    void inspectBarangayWeather(s.name, s.municipality as MunicipalityName, s.lat, s.lng);
                  }}
                >
                  Check Weather
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
