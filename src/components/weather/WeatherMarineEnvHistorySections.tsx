import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import {
  MARINDUQUE_COASTAL_ZONES,
  classifySeaState,
  classifyUsAqi,
  classifyUvIndex,
  computeHeatIndexC
} from "../../services/weatherAnalytics";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MunicipalityName } from "../../types/weather";
import { InteractiveBarChart, InteractiveLineChart } from "./ForecastCharts";

export const MarineWeatherSection: React.FC = () => {
  const { prefs, isOffline, focusGeoPointOnMap } = useMoryon();
  const {
    selectedTarget,
    selectMunicipality,
    municipalityWeather,
    marineWeather,
    marineLoading,
    marineError,
    marineFetchedAtMs,
    loadMarineWeather,
    pagasa
  } = useWeather();

  const fil = prefs.language === "fil";
  const activeMuni = selectedTarget.municipality;
  const zoneDef =
    MARINDUQUE_COASTAL_ZONES.find((z) => z.municipality === activeMuni) ??
    MARINDUQUE_COASTAL_ZONES[0];
  const activeMarine = marineWeather[activeMuni] ?? null;
  const activeAtmos = municipalityWeather[activeMuni]?.current ?? null;

  useEffect(() => {
    if (!isOffline && !marineFetchedAtMs && !marineLoading && !marineError) {
      void loadMarineWeather(false);
    }
  }, [isOffline, marineFetchedAtMs, marineLoading, marineError, loadMarineWeather]);

  const seaState = classifySeaState(activeMarine?.current?.waveHeightM);
  const nowMs = Date.now();
  const waveChartPoints = useMemo(() => {
    const list = (activeMarine?.hourly ?? [])
      .filter((h) => h.timeMs >= nowMs - 60 * 60_000)
      .slice(0, 24);
    return list.map((h, i) => ({
      label: i === 0 ? "Now" : `${new Date(h.timeMs + 8 * 3600_000).getUTCHours()}h`,
      subLabel: formatManilaTime(h.timeMs),
      value: h.waveHeightM,
      meta:
        h.wavePeriodSec !== null
          ? `${h.wavePeriodSec.toFixed(1)}s · ${h.waveCompass || ""}`
          : h.waveCompass || undefined
    }));
  }, [activeMarine?.hourly, nowMs]);

  const marineAlerts = useMemo(
    () =>
      pagasa.alerts.filter(
        (a) => a.type === "gale_wind" || a.type === "tropical_cyclone"
      ),
    [pagasa.alerts]
  );

  return (
    <div className="stack-12" data-testid="weather_marine_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                🌊 {fil ? "Panahon sa Dagat at Baybayin" : "Marine & Coastal Weather Center"}
              </span>
              <span className="wx-kind-chip radar">MODELED SEA GRID</span>
            </div>
            <div className="body-sm">
              Open-Meteo Marine API · {zoneDef.zone}
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
            disabled={marineLoading || isOffline}
            onClick={() => void loadMarineWeather(true)}
          >
            {marineLoading ? "Loading…" : "↻ Refresh"}
          </button>
        </div>

        {/* 6 Coastal Zone Chips */}
        <div className="chip-scroll">
          {MARINDUQUE_COASTAL_ZONES.map((z) => {
            const mb = marineWeather[z.municipality];
            const active = z.municipality === activeMuni;
            return (
              <button
                key={z.municipality}
                type="button"
                className={`filter-chip${active ? " active" : ""}`}
                onClick={() => selectMunicipality(z.municipality)}
              >
                🌊 {z.municipality}
                {mb?.current?.waveHeightM !== null && mb?.current?.waveHeightM !== undefined
                  ? ` · ${mb.current.waveHeightM.toFixed(2)}m`
                  : ""}
              </button>
            );
          })}
        </div>

        {marineError && (
          <div className="body-sm" style={{ color: "#B45309" }}>
            {marineError}
          </div>
        )}

        {activeMarine?.current ? (
          <>
            <div className="wx-rain-callout" style={{ borderLeft: `4px solid ${seaState.color}` }}>
              <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
                <div>
                  <div className="label-xs" style={{ color: seaState.color, fontWeight: 800 }}>
                    WMO / DOUGLAS SEA STATE {seaState.code ? `#${seaState.code}` : ""}
                  </div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800 }}>
                    {seaState.label} ·{" "}
                    {activeMarine.current.waveHeightM !== null
                      ? `${activeMarine.current.waveHeightM.toFixed(2)} m`
                      : "Unavailable"}
                  </div>
                </div>
                <button
                  type="button"
                  className="gps-meta-pill"
                  style={{ cursor: "pointer" }}
                  onClick={() => focusGeoPointOnMap(zoneDef.lat, zoneDef.lng, 11.4)}
                >
                  🗺️ Inspect Coast
                </button>
              </div>
              <div className="body-sm" style={{ marginTop: 4 }}>
                {fil ? seaState.advisoryFil : seaState.advisoryEn}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 4 }}>
                {zoneDef.portNote} · Sea grid: {activeMarine.gridLat.toFixed(3)}°N, {activeMarine.gridLng.toFixed(3)}°E
                {marineFetchedAtMs ? ` · Updated ${formatRelativeAge(marineFetchedAtMs)}` : ""}
              </div>
            </div>

            <div className="wx-details-grid">
              <div className="wx-detail-tile">
                <div className="label-xs">🌊 WAVE HEIGHT</div>
                <div className="wx-detail-val">
                  {activeMarine.current.waveHeightM !== null
                    ? `${activeMarine.current.waveHeightM.toFixed(2)} m`
                    : "Unavailable"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  From {activeMarine.current.waveCompass || "—"}
                  {activeMarine.current.waveDirectionDeg !== null
                    ? ` (${Math.round(activeMarine.current.waveDirectionDeg)}°)`
                    : ""}
                </div>
              </div>
              <div className="wx-detail-tile">
                <div className="label-xs">⏱️ WAVE PERIOD</div>
                <div className="wx-detail-val">
                  {activeMarine.current.wavePeriodSec !== null
                    ? `${activeMarine.current.wavePeriodSec.toFixed(1)} s`
                    : "Unavailable"}
                </div>
              </div>
              <div className="wx-detail-tile">
                <div className="label-xs">🌀 SWELL / WIND WAVE</div>
                <div className="wx-detail-val" style={{ fontSize: "0.92rem" }}>
                  {activeMarine.current.swellWaveHeightM !== null
                    ? `${activeMarine.current.swellWaveHeightM.toFixed(2)}m`
                    : "—"}{" "}
                  /{" "}
                  {activeMarine.current.windWaveHeightM !== null
                    ? `${activeMarine.current.windWaveHeightM.toFixed(2)}m`
                    : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>Swell / Wind-wave</div>
              </div>
              <div className="wx-detail-tile">
                <div className="label-xs">🌡️ SEA TEMP (SST)</div>
                <div className="wx-detail-val">
                  {activeMarine.current.seaSurfaceTempC !== null
                    ? `${activeMarine.current.seaSurfaceTempC.toFixed(1)}°C`
                    : "Unavailable"}
                </div>
              </div>
              <div className="wx-detail-tile">
                <div className="label-xs">💨 COASTAL WIND</div>
                <div className="wx-detail-val">
                  {activeAtmos?.windSpeedKmh !== null && activeAtmos?.windSpeedKmh !== undefined
                    ? `${Math.round(activeAtmos.windSpeedKmh)} km/h ${activeAtmos.windCompass || ""}`
                    : "Unavailable"}
                </div>
                {activeAtmos?.windGustsKmh !== null && activeAtmos?.windGustsKmh !== undefined && (
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    Gusts {Math.round(activeAtmos.windGustsKmh)} km/h
                  </div>
                )}
              </div>
              <div className="wx-detail-tile">
                <div className="label-xs">👁️ VISIBILITY</div>
                <div className="wx-detail-val">
                  {activeAtmos?.visibilityMeters !== null && activeAtmos?.visibilityMeters !== undefined
                    ? `${(activeAtmos.visibilityMeters / 1000).toFixed(1)} km`
                    : "Unavailable"}
                </div>
              </div>
            </div>

            <InteractiveLineChart
              title="24-Hour Significant Wave Height Forecast (m)"
              unit=" m"
              points={waveChartPoints}
              strokeColor="#0D9488"
              fillGradientId="wxWaveGrad"
              fixedMin={0}
              decimals={2}
            />

            {activeMarine.daily.length > 0 && (
              <div className="stack-6">
                <div className="label-xs">3-DAY MARINE FORECAST (MAX WAVE HEIGHT)</div>
                {activeMarine.daily.map((d, i) => (
                  <div
                    key={d.dateIso}
                    className="wx-provider-row"
                    style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}
                  >
                    <strong style={{ minWidth: 88, fontSize: "0.84rem" }}>
                      {i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.dateIso}
                    </strong>
                    <div className="grow body-sm">
                      Max <strong>{d.waveHeightMaxM !== null ? `${d.waveHeightMaxM.toFixed(2)} m` : "—"}</strong>{" "}
                      ({classifySeaState(d.waveHeightMaxM).label})
                    </div>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {d.wavePeriodMaxSec !== null ? `${d.wavePeriodMaxSec.toFixed(1)}s` : "—"} · {d.waveCompass || ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            {marineLoading ? "Loading Open-Meteo coastal marine wave grids…" : "Marine wave grid data not currently loaded. Tap Refresh above."}
          </div>
        )}

        {marineAlerts.length > 0 && (
          <div className="stack-6">
            <div className="label-xs" style={{ color: "var(--primary)" }}>OFFICIAL MARINE / CYCLONE ALERTS</div>
            {marineAlerts.slice(0, 3).map((a) => (
              <a key={a.id} href={a.link} target="_blank" rel="noopener noreferrer" className="wx-alert-item">
                <strong style={{ fontSize: "0.84rem" }}>{a.headline}</strong>
                <div className="label-xs">{a.authority} ↗</div>
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Stakeholder Guidance Cards */}
      <div className="moryon-card pad-14 stack-10">
        <div className="title-md">Maritime Community Guidance</div>
        <div className="wx-muni-grid">
          <div className="wx-detail-tile">
            <div className="title-sm">🎣 Fisherfolk</div>
            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              Check coastal wind gusts and swell period alongside wave height; short steep waves (&lt;5s) are choppier for small bancas.
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="title-sm">⛵ Boat Operators</div>
            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              Maniwaya, Polo, Mongpong &amp; Tres Reyes crossings should always confirm Philippine Coast Guard clearance before sailing.
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="title-sm">⛴️ Marine Commuters</div>
            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              For Balanacan–Lucena &amp; Cawit RORO trips, verify vessel operator schedules when PAGASA issues gale or cyclone signals.
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="title-sm">🏘️ Coastal Communities</div>
            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              Modeled open-water grids do not replace local tidal gauges or MDRRMO storm-surge advisories.
            </div>
          </div>
        </div>
        <div className="chip-scroll">
          <a href={PAGASA_OFFICIAL_URLS.capPortal} target="_blank" rel="noopener noreferrer" className="filter-chip">
            PAGASA Gale Warnings ↗
          </a>
        </div>
      </div>
    </div>
  );
};

export const UvHeatEnvSection: React.FC = () => {
  const { prefs, isOffline, focusGeoPointOnMap } = useMoryon();
  const {
    selectedTarget,
    activeBundle,
    airQuality,
    airQualityLoading,
    airQualityError,
    loadAirQualityForTarget,
    heatVisionPrefs,
    heatVisionMunicipalSamples,
    setHeatVisionEnabled,
    setHeatVisionFocusTarget
  } = useWeather();

  const fil = prefs.language === "fil";
  const cur = activeBundle?.current ?? null;
  const todayUvMax = activeBundle?.daily?.[0]?.uvIndexMax ?? null;

  useEffect(() => {
    if (!isOffline && !airQualityLoading) {
      const samePoint =
        airQuality &&
        Math.abs(airQuality.lat - selectedTarget.lat) < 0.015 &&
        Math.abs(airQuality.lng - selectedTarget.lng) < 0.015;
      if (!samePoint) {
        void loadAirQualityForTarget(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTarget.lat, selectedTarget.lng, isOffline]);

  const heatIndex = useMemo(
    () => computeHeatIndexC(cur?.temperatureC, cur?.humidityPct),
    [cur?.temperatureC, cur?.humidityPct]
  );
  const currentUv = airQuality?.uvIndex ?? null;
  const uvInfo = classifyUvIndex(currentUv ?? todayUvMax);
  const aqiInfo = classifyUsAqi(airQuality?.usAqi);

  const nowMs = Date.now();
  const uvPoints = useMemo(
    () =>
      (airQuality?.hourly ?? [])
        .filter((h) => h.timeMs >= nowMs - 60 * 60_000)
        .slice(0, 24)
        .map((h, i) => ({
          label: i === 0 ? "Now" : `${new Date(h.timeMs + 8 * 3600_000).getUTCHours()}h`,
          subLabel: formatManilaTime(h.timeMs),
          value: h.uvIndex,
          meta: classifyUvIndex(h.uvIndex).label
        })),
    [airQuality?.hourly, nowMs]
  );

  return (
    <div className="stack-12" data-testid="weather_uv_heat_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                ☀️ {fil ? "UV Index, Heat Index at Hangin" : "UV Index, Heat Index & Environment"}
              </span>
              <span className="wx-kind-chip forecast">ESTIMATED INDICATORS</span>
            </div>
            <div className="body-sm">
              {selectedTarget.label} · Open-Meteo Air Quality &amp; NOAA/PAGASA Heat Index formula
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
            disabled={airQualityLoading || isOffline}
            onClick={() => void loadAirQualityForTarget(true)}
          >
            {airQualityLoading ? "Loading…" : "↻ Refresh"}
          </button>
        </div>

        {airQualityError && (
          <div className="body-sm" style={{ color: "#B45309" }}>{airQualityError}</div>
        )}

        {/* Heat Index Card */}
        <div
          className="wx-rain-callout"
          style={{ borderLeft: `4px solid ${heatIndex?.color ?? "#64748B"}` }}
        >
          <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
            <div>
              <div className="label-xs" style={{ color: heatIndex?.color ?? "var(--ink-soft)", fontWeight: 800 }}>
                CALCULATED HEAT INDEX (NOAA ROTHFUSZ · PAGASA TIERS)
              </div>
              <div style={{ fontSize: "1.35rem", fontWeight: 800 }}>
                {heatIndex ? `${heatIndex.valueC.toFixed(1)}°C · ${heatIndex.category}` : "Unavailable"}
              </div>
            </div>
          </div>
          <div className="body-sm" style={{ marginTop: 4 }}>
            {heatIndex
              ? fil
                ? heatIndex.guidanceFil
                : heatIndex.guidanceEn
              : "Requires current air temperature and relative humidity."}
          </div>
          <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 4 }}>
            Air temp: {cur?.temperatureC !== null && cur?.temperatureC !== undefined ? `${cur.temperatureC.toFixed(1)}°C` : "—"} ·
            Feels-like: {cur?.apparentTemperatureC !== null && cur?.apparentTemperatureC !== undefined ? `${cur.apparentTemperatureC.toFixed(1)}°C` : "—"} ·
            Humidity: {cur?.humidityPct !== null && cur?.humidityPct !== undefined ? `${cur.humidityPct}%` : "—"}
          </div>
          <div className="row-between" style={{ marginTop: 8, gap: 6, flexWrap: "wrap" }}>
            <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
              HeatVision Air Tier:{" "}
              <strong>
                {heatVisionMunicipalSamples[selectedTarget.municipality]?.levelDef?.labelEn ?? "Unavailable"}
              </strong>
            </span>
            <button
              type="button"
              className="sv-mini-btn active"
              onClick={() => {
                setHeatVisionFocusTarget(selectedTarget.municipality);
                setHeatVisionEnabled(true);
                focusGeoPointOnMap(selectedTarget.lat, selectedTarget.lng, 10.8);
              }}
            >
              {heatVisionPrefs.enabled ? "View HeatVision on Map ›" : "Enable HeatVision Heatmap ›"}
            </button>
          </div>
        </div>

        {/* UV & Air Quality Tiles */}
        <div className="wx-details-grid">
          <div className="wx-detail-tile">
            <div className="label-xs">☀️ CURRENT UV INDEX</div>
            <div className="wx-detail-val" style={{ color: uvInfo.color }}>
              {currentUv !== null ? currentUv.toFixed(1) : "—"}
            </div>
            <div className="label-xs" style={{ color: uvInfo.color, fontWeight: 700 }}>
              {classifyUvIndex(currentUv).label}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🔆 TODAY MAX UV</div>
            <div className="wx-detail-val">
              {todayUvMax !== null ? todayUvMax.toFixed(1) : "—"}
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              {classifyUvIndex(todayUvMax).label} (forecast peak)
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🌤️ CLEAR-SKY UV</div>
            <div className="wx-detail-val">
              {airQuality?.uvIndexClearSky !== null && airQuality?.uvIndexClearSky !== undefined
                ? airQuality.uvIndexClearSky.toFixed(1)
                : "—"}
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>Unshaded estimate</div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🍃 US AQI (MODELED)</div>
            <div className="wx-detail-val" style={{ color: aqiInfo.color }}>
              {airQuality?.usAqi !== null && airQuality?.usAqi !== undefined
                ? Math.round(airQuality.usAqi)
                : "—"}
            </div>
            <div className="label-xs" style={{ color: aqiInfo.color, fontWeight: 700 }}>
              {aqiInfo.label}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🫧 PM2.5</div>
            <div className="wx-detail-val">
              {airQuality?.pm25UgM3 !== null && airQuality?.pm25UgM3 !== undefined
                ? `${airQuality.pm25UgM3.toFixed(1)} µg/m³`
                : "—"}
            </div>
          </div>
          <div className="wx-detail-tile">
            <div className="label-xs">🌫️ PM10</div>
            <div className="wx-detail-val">
              {airQuality?.pm10UgM3 !== null && airQuality?.pm10UgM3 !== undefined
                ? `${airQuality.pm10UgM3.toFixed(1)} µg/m³`
                : "—"}
            </div>
          </div>
        </div>

        <div className="body-sm" style={{ padding: "8px 10px", borderRadius: 10, background: "var(--surface-2)" }}>
          <strong>UV Note:</strong> {fil ? uvInfo.tipFil : uvInfo.tipEn}
        </div>

        {uvPoints.length >= 2 && (
          <InteractiveBarChart
            title="24-Hour Modeled UV Index Curve"
            unit=""
            points={uvPoints}
            barColor="#EA580C"
            fixedMax={13}
            decimals={1}
          />
        )}

        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
          Disclaimer: Heat index, UV index, and AQI values are modeled environmental indicators (Open-Meteo CAMS/GFS &amp; Rothfusz equation), not direct local sensor readings or personalized medical advice. Consult healthcare professionals for personal health concerns.
        </div>
      </div>
    </div>
  );
};

export const HistoricalClimateSection: React.FC = () => {
  const { prefs, isOffline } = useMoryon();
  const {
    selectedTarget,
    historicalClimate,
    historicalLoading,
    historicalError,
    loadHistoricalClimate
  } = useWeather();

  const fil = prefs.language === "fil";
  const [histMuni, setHistMuni] = useState<MunicipalityName>(selectedTarget.municipality);
  const [periodMode, setPeriodMode] = useState<"compare_yoy" | "last_12">("compare_yoy");
  const bundle = historicalClimate[histMuni] ?? null;

  const attemptedMunisRef = useRef<Set<MunicipalityName>>(new Set());

  useEffect(() => {
    if (!isOffline && !bundle && !historicalLoading && !attemptedMunisRef.current.has(histMuni)) {
      attemptedMunisRef.current.add(histMuni);
      void loadHistoricalClimate(histMuni, false);
    }
  }, [histMuni, isOffline, bundle, historicalLoading, loadHistoricalClimate]);

  const recent12 = useMemo(() => (bundle?.monthly ?? []).slice(-12), [bundle?.monthly]);
  const priorByMonth = useMemo(() => {
    const map = new Map<number, number>();
    const all = bundle?.monthly ?? [];
    if (all.length > 12) {
      const prior = all.slice(0, all.length - 12);
      for (const m of prior) map.set(m.month, m.totalPrecipMm);
    }
    return map;
  }, [bundle?.monthly]);

  const rainPoints = useMemo(
    () =>
      recent12.map((m) => ({
        label: m.label,
        subLabel: `${m.label} ${m.year}`,
        value: m.totalPrecipMm,
        secondaryValue: periodMode === "compare_yoy" ? (priorByMonth.get(m.month) ?? null) : undefined,
        meta: `${m.rainyDays} rainy days`
      })),
    [recent12, periodMode, priorByMonth]
  );

  const tempPoints = useMemo(
    () =>
      recent12.map((m) => ({
        label: m.label,
        subLabel: `${m.label} ${m.year}`,
        value: m.avgMaxC,
        secondaryValue: m.avgMinC,
        meta: m.avgMeanC !== null ? `Mean ${m.avgMeanC.toFixed(1)}°C` : undefined
      })),
    [recent12]
  );

  const rainDeltaPct = useMemo(() => {
    if (!bundle || !bundle.prior12TotalRainMm || bundle.prior12TotalRainMm <= 0) return null;
    return Math.round(((bundle.recent12TotalRainMm - bundle.prior12TotalRainMm) / bundle.prior12TotalRainMm) * 100);
  }, [bundle]);

  return (
    <div className="stack-12" data-testid="weather_history_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                📊 {fil ? "Kasaysayan ng Panahon (ERA5)" : "Historical Weather & Climate Insights"}
              </span>
              <span className="wx-kind-chip reanalysis">ERA5 REANALYSIS</span>
            </div>
            <div className="body-sm">
              24-month historical climate archive via Open-Meteo ERA5 modeled reanalysis (strictly separate from live forecast data)
            </div>
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
            disabled={historicalLoading || isOffline}
            onClick={() => void loadHistoricalClimate(histMuni, true)}
          >
            {historicalLoading ? "Loading…" : "↻ Reload"}
          </button>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <select
            className="field-input grow"
            value={histMuni}
            onChange={(e) => setHistMuni(e.target.value as MunicipalityName)}
            aria-label="Select municipality for historical climate"
          >
            {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}, Marinduque
              </option>
            ))}
          </select>
          <select
            className="field-input"
            style={{ width: "auto", minWidth: 150 }}
            value={periodMode}
            onChange={(e) => setPeriodMode(e.target.value as typeof periodMode)}
            aria-label="Chart comparison mode"
          >
            <option value="compare_yoy">Compare vs Prior Year</option>
            <option value="last_12">Last 12 Months Only</option>
          </select>
        </div>

        {historicalError && (
          <div className="body-sm" style={{ color: "#B45309" }}>{historicalError}</div>
        )}

        {bundle ? (
          <>
            <div className="wx-admin-metrics">
              <div className="meter-metric-box">
                <div className="label-xs">RECENT 12M RAIN</div>
                <div className="meter-metric-val teal">{Math.round(bundle.recent12TotalRainMm)} mm</div>
                {rainDeltaPct !== null && (
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {rainDeltaPct >= 0 ? `+${rainDeltaPct}%` : `${rainDeltaPct}%`} vs prior yr
                  </div>
                )}
              </div>
              <div className="meter-metric-box">
                <div className="label-xs">AVG MEAN TEMP</div>
                <div className="meter-metric-val">
                  {bundle.recent12AvgMeanC !== null ? `${bundle.recent12AvgMeanC.toFixed(1)}°C` : "—"}
                </div>
              </div>
              <div className="meter-metric-box">
                <div className="label-xs">HOTTEST DAY</div>
                <div className="meter-metric-val" style={{ color: "#DC2626" }}>
                  {bundle.hottestDay ? `${bundle.hottestDay.maxC.toFixed(1)}°` : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {bundle.hottestDay?.date || "—"}
                </div>
              </div>
              <div className="meter-metric-box">
                <div className="label-xs">WETTEST DAY</div>
                <div className="meter-metric-val teal">
                  {bundle.wettestDay ? `${bundle.wettestDay.precipMm.toFixed(0)}mm` : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {bundle.wettestDay?.date || "—"}
                </div>
              </div>
            </div>

            <InteractiveBarChart
              title={`Monthly Rainfall — ${bundle.municipality} (mm)`}
              unit=" mm"
              points={rainPoints}
              barColor="#0284C7"
              secondaryLabel={periodMode === "compare_yoy" ? "Prior yr" : undefined}
              secondaryColor="#94A3B8"
              decimals={0}
            />

            <div className="h-divider" />

            <InteractiveLineChart
              title={`Monthly Avg Max / Min Temperature — ${bundle.municipality} (°C)`}
              unit="°C"
              points={tempPoints}
              strokeColor="#DC2626"
              secondaryLabel="Avg Min"
              secondaryColor="#0284C7"
              fillGradientId="wxHistTempGrad"
              decimals={1}
            />

            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              Dataset window: {bundle.startDate} to {bundle.endDate} · ERA5 reanalysis grid ({bundle.gridLat.toFixed(3)}°N, {bundle.gridLng.toFixed(3)}°E) · ~5-day publication lag. Reanalysis blends historical observations with global atmospheric models and is NOT a direct town rain-gauge record.
            </div>
          </>
        ) : (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            {historicalLoading
              ? `Downloading 24-month ERA5 historical climate data for ${histMuni}…`
              : "Select a municipality and tap Reload to view ERA5 historical records."}
          </div>
        )}
      </div>
    </div>
  );
};
