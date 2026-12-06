import React, { useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import {
  classifyRainIntensity,
  computeRainIntelligence,
  formatDaylightDuration
} from "../../services/weatherAnalytics";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import { InteractiveBarChart, InteractiveLineChart } from "./ForecastCharts";

function formatDayLabel(dateIso: string, idx: number, fil: boolean): string {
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

function shortHourLabel(timeMs: number, idx: number, fil: boolean): string {
  if (idx === 0) return fil ? "Ngayon" : "Now";
  try {
    return new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      hour: "numeric",
      hour12: true
    })
      .format(new Date(timeMs))
      .replace(" ", "");
  } catch {
    return formatManilaTime(timeMs);
  }
}

export const ForecastCenterSection: React.FC = () => {
  const { prefs } = useMoryon();
  const { activeBundle, selectedTarget } = useWeather();
  const fil = prefs.language === "fil";
  const [chartMetric, setChartMetric] = useState<"temp" | "rain_prob" | "precip" | "wind">("temp");
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const nowMs = Date.now();
  const next24 = useMemo(() => {
    const list = activeBundle?.hourly ?? [];
    if (!list.length) return [];
    const cutoff = nowMs - 45 * 60_000;
    const future = list.filter((h) => h.timeMs >= cutoff);
    return (future.length >= 6 ? future : list).slice(0, 24);
  }, [activeBundle?.hourly, nowMs]);

  const dailyList = useMemo(() => (activeBundle?.daily ?? []).slice(0, 7), [activeBundle?.daily]);
  const weekBounds = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const d of dailyList) {
      if (d.tempMinC !== null) min = Math.min(min, d.tempMinC);
      if (d.tempMaxC !== null) max = Math.max(max, d.tempMaxC);
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return { min: 22, max: 35 };
    return { min, max };
  }, [dailyList]);

  const chartPoints = useMemo(() => {
    return next24.map((h, i) => {
      const label = shortHourLabel(h.timeMs, i, fil);
      const subLabel = formatManilaTime(h.timeMs);
      if (chartMetric === "temp") {
        return {
          label,
          subLabel,
          value: h.temperatureC,
          secondaryValue: h.apparentTemperatureC,
          meta: fil ? h.conditionFil : h.conditionEn
        };
      }
      if (chartMetric === "rain_prob") {
        return {
          label,
          subLabel,
          value: h.precipitationProbabilityPct,
          meta: h.precipitationMm !== null && h.precipitationMm > 0 ? `${h.precipitationMm.toFixed(1)} mm` : undefined
        };
      }
      if (chartMetric === "precip") {
        return {
          label,
          subLabel,
          value: h.precipitationMm,
          meta: h.precipitationProbabilityPct !== null ? `${h.precipitationProbabilityPct}% prob` : undefined
        };
      }
      return {
        label,
        subLabel,
        value: h.windSpeedKmh,
        meta: h.windCompass || undefined
      };
    });
  }, [next24, chartMetric, fil]);

  return (
    <div className="stack-12" data-testid="weather_forecast_center">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                {fil ? "Interactive 24-Oras na Tsart" : "Interactive 24-Hour Forecast Charts"}
              </span>
              <span className="wx-kind-chip forecast">FORECAST MODEL</span>
            </div>
            <div className="body-sm">
              {selectedTarget.label} ·{" "}
              {activeBundle?.fetchedAtMs
                ? `Generated/synced ${formatManilaTime(activeBundle.fetchedAtMs, true)} (${formatRelativeAge(activeBundle.fetchedAtMs)})`
                : "Forecast pending"}
            </div>
          </div>
        </div>

        <div className="chip-scroll" role="tablist" aria-label="Forecast chart metric">
          {(
            [
              ["temp", fil ? "🌡️ Temperatura" : "🌡️ Temperature"],
              ["rain_prob", fil ? "💧 Tsansa ng Ulan %" : "💧 Rain Prob %"],
              ["precip", fil ? "🌧️ Dami ng Ulan (mm)" : "🌧️ Precip (mm)"],
              ["wind", fil ? "💨 Hangin (km/h)" : "💨 Wind Speed"]
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={chartMetric === id}
              className={`filter-chip${chartMetric === id ? " active" : ""}`}
              onClick={() => setChartMetric(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {chartMetric === "temp" && (
          <InteractiveLineChart
            title={fil ? "Temperatura at Ramdam na Init (°C)" : "Temperature & Feels-Like Trend (°C)"}
            unit="°C"
            points={chartPoints}
            strokeColor="#DC2626"
            secondaryLabel={fil ? "Ramdam" : "Feels"}
            secondaryColor="#F59E0B"
            fillGradientId="wxTempGrad"
            decimals={1}
          />
        )}
        {chartMetric === "rain_prob" && (
          <InteractiveBarChart
            title={fil ? "Tsansa ng Ulan bawat Oras (%)" : "Hourly Rain Probability (%)"}
            unit="%"
            points={chartPoints}
            barColor="#0284C7"
            fixedMax={100}
            decimals={0}
          />
        )}
        {chartMetric === "precip" && (
          <InteractiveBarChart
            title={fil ? "Inaasahang Dami ng Ulan (mm/hr)" : "Expected Hourly Precipitation (mm)"}
            unit=" mm"
            points={chartPoints}
            barColor="#0D9488"
            decimals={1}
          />
        )}
        {chartMetric === "wind" && (
          <InteractiveLineChart
            title={fil ? "Bilis ng Hangin (km/h)" : "Wind Speed Trend (km/h)"}
            unit=" km/h"
            points={chartPoints}
            strokeColor="#4F46E5"
            fillGradientId="wxWindGrad"
            fixedMin={0}
            decimals={0}
          />
        )}

        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
          Note: Forecast values are Open-Meteo numerical model projections (not confirmed ground observations).
        </div>
      </div>

      {/* Full Hourly Detail Cards */}
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between">
          <div className="row" style={{ gap: 6 }}>
            <span className="title-md">{fil ? "Detalye bawat Oras (24 Oras)" : "24-Hour Detailed Timeline"}</span>
            <span className="wx-kind-chip forecast">FORECAST</span>
          </div>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Asia/Manila (PHT)
          </span>
        </div>
        {next24.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            Hourly forecast data is currently unavailable.
          </div>
        ) : (
          <div className="wx-hourly-strip">
            {next24.map((hp, i) => (
              <div key={hp.timeIso} className={`wx-hour-card rich${i === 0 ? " now" : ""}`}>
                <div className="label-xs" style={{ fontWeight: 800 }}>
                  {shortHourLabel(hp.timeMs, i, fil)}
                </div>
                <div style={{ fontSize: "1.3rem" }}>{hp.icon}</div>
                <div style={{ fontWeight: 800, fontSize: "0.95rem" }}>
                  {hp.temperatureC !== null ? `${Math.round(hp.temperatureC)}°C` : "—"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {hp.apparentTemperatureC !== null ? `FL ${Math.round(hp.apparentTemperatureC)}°` : "—"}
                </div>
                <div className="label-xs" style={{ color: "#0284C7", fontWeight: 700 }}>
                  💧 {hp.precipitationProbabilityPct !== null ? `${hp.precipitationProbabilityPct}%` : "—"}
                </div>
                <div className="label-xs" style={{ color: "#0D9488" }}>
                  {hp.precipitationMm !== null ? `${hp.precipitationMm.toFixed(1)}mm` : "0.0mm"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  💨 {hp.windSpeedKmh !== null ? `${Math.round(hp.windSpeedKmh)}` : "—"} {hp.windCompass || ""}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  RH {hp.humidityPct !== null ? `${hp.humidityPct}%` : "—"} · ☁️
                  {hp.cloudCoverPct !== null ? `${hp.cloudCoverPct}%` : "—"}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Expandable 7-Day Forecast */}
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="title-md">{fil ? "7-Araw na Pagtataya" : "7-Day Extended Forecast"}</span>
            <span className="wx-kind-chip forecast">FORECAST</span>
          </div>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {fil ? "I-tap ang araw para sa detalye" : "Tap any day for wind, UV & sun times"}
          </span>
        </div>
        {dailyList.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            7-day forecast unavailable.
          </div>
        ) : (
          <div className="stack-4">
            {dailyList.map((d, i) => {
              const span = Math.max(1, weekBounds.max - weekBounds.min);
              const leftPct = d.tempMinC !== null ? ((d.tempMinC - weekBounds.min) / span) * 100 : 0;
              const widthPct =
                d.tempMinC !== null && d.tempMaxC !== null
                  ? Math.max(12, ((d.tempMaxC - d.tempMinC) / span) * 100)
                  : 22;
              const isOpen = expandedDay === d.dateIso;
              const daylight = formatDaylightDuration(d.sunriseIso, d.sunsetIso);
              return (
                <div key={d.dateIso} className="wx-day-accordion">
                  <button
                    type="button"
                    className="wx-day-row wx-day-btn"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedDay(isOpen ? null : d.dateIso)}
                  >
                    <div style={{ fontWeight: i === 0 ? 800 : 600, textAlign: "left" }}>
                      {formatDayLabel(d.dateIso, i, fil)}
                    </div>
                    <span style={{ fontSize: "1.18rem", textAlign: "center" }}>{d.icon}</span>
                    <div className="label-xs" style={{ color: "#0284C7", fontWeight: 700, textAlign: "center" }}>
                      {d.precipitationProbabilityMaxPct !== null ? `💧${d.precipitationProbabilityMaxPct}%` : "—"}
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
                  </button>
                  {isOpen && (
                    <div className="wx-day-detail">
                      <div>
                        <strong>{fil ? d.conditionFil : d.conditionEn}</strong> · {d.dateIso}
                      </div>
                      <div className="wx-mini-kv-grid">
                        <span>
                          🌧️ Total:{" "}
                          <strong>
                            {d.precipitationSumMm !== null ? `${d.precipitationSumMm.toFixed(1)} mm` : "—"}
                          </strong>
                        </span>
                        <span>
                          💨 Max wind:{" "}
                          <strong>
                            {d.windSpeedMaxKmh !== null
                              ? `${Math.round(d.windSpeedMaxKmh)} km/h ${d.windCompass || ""}`
                              : "—"}
                          </strong>
                        </span>
                        <span>
                          ☀️ UV max:{" "}
                          <strong>{d.uvIndexMax !== null ? d.uvIndexMax.toFixed(1) : "—"}</strong>
                        </span>
                        <span>
                          🌅 {formatManilaTime(d.sunriseIso)} · 🌇 {formatManilaTime(d.sunsetIso)}
                          {daylight ? ` (${daylight})` : ""}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const RainIntelligenceSection: React.FC = () => {
  const { prefs } = useMoryon();
  const { activeBundle, municipalityWeather, selectedTarget, selectMunicipality } = useWeather();
  const fil = prefs.language === "fil";
  const nowMs = Date.now();

  const intel = useMemo(() => computeRainIntelligence(activeBundle, nowMs), [activeBundle, nowMs]);

  const next24 = useMemo(() => {
    const list = activeBundle?.hourly ?? [];
    const future = list.filter((h) => h.timeMs >= nowMs - 45 * 60_000);
    return (future.length >= 6 ? future : list).slice(0, 24);
  }, [activeBundle?.hourly, nowMs]);

  const probPoints = useMemo(
    () =>
      next24.map((h, i) => ({
        label: shortHourLabel(h.timeMs, i, fil),
        subLabel: formatManilaTime(h.timeMs),
        value: h.precipitationProbabilityPct,
        meta: classifyRainIntensity(h.precipitationMm)
      })),
    [next24, fil]
  );

  const mmPoints = useMemo(
    () =>
      next24.map((h, i) => ({
        label: shortHourLabel(h.timeMs, i, fil),
        subLabel: formatManilaTime(h.timeMs),
        value: h.precipitationMm,
        meta: h.precipitationProbabilityPct !== null ? `${h.precipitationProbabilityPct}% prob` : undefined
      })),
    [next24, fil]
  );

  const dailyRainPoints = useMemo(
    () =>
      (activeBundle?.daily ?? []).slice(0, 7).map((d, i) => ({
        label: i === 0 ? (fil ? "Ngayon" : "Today") : d.dateIso.slice(5),
        subLabel: formatDayLabel(d.dateIso, i, fil),
        value: d.precipitationSumMm,
        meta:
          d.precipitationProbabilityMaxPct !== null
            ? `Max ${d.precipitationProbabilityMaxPct}%`
            : undefined
      })),
    [activeBundle?.daily, fil]
  );

  const muniRainCompare = useMemo(() => {
    const rows = MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
      const b = municipalityWeather[def.name];
      const next24M = (b?.hourly ?? [])
        .filter((h) => h.timeMs >= nowMs - 45 * 60_000)
        .slice(0, 24);
      const sum24 = Math.round(next24M.reduce((a, h) => a + (h.precipitationMm ?? 0), 0) * 10) / 10;
      const peakProb = next24M.reduce(
        (m, h) => Math.max(m, h.precipitationProbabilityPct ?? 0),
        b?.current?.precipitationProbabilityPct ?? 0
      );
      return {
        name: def.name,
        hasData: Boolean(b?.current),
        currentMm: b?.current?.precipitationMm ?? 0,
        sum24,
        peakProb: Math.round(peakProb)
      };
    });
    const maxSum = Math.max(2, ...rows.map((r) => r.sum24));
    return { rows, maxSum };
  }, [municipalityWeather, nowMs]);

  return (
    <div className="stack-12" data-testid="weather_rain_intelligence">
      {/* "WHEN WILL IT RAIN?" Hero Card */}
      <div className="moryon-card pad-14 stack-10" style={{ borderColor: "rgba(2,132,199,0.4)" }}>
        <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="title-md">🌧️ {fil ? "KAILAN UULAN?" : "WHEN WILL IT RAIN?"}</span>
            <span className="wx-kind-chip forecast">FORECAST SUMMARY</span>
          </div>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {selectedTarget.label}
          </span>
        </div>

        <div className="wx-rain-callout">
          <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--ink)" }}>
            {fil ? intel.headlineFil : intel.headlineEn}
          </div>
          <div className="body-sm" style={{ marginTop: 4 }}>
            {fil ? intel.detailFil : intel.detailEn}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <span className="gps-meta-pill">
              Intensity: <strong>{intel.currentIntensityLabel}</strong>
            </span>
            <span className="gps-meta-pill">
              Window: <strong>{fil ? intel.expectedPeriodLabelFil : intel.expectedPeriodLabelEn}</strong>
            </span>
          </div>
        </div>

        <div className="wx-admin-metrics">
          <div className="meter-metric-box">
            <div className="label-xs">NEXT 6 HRS</div>
            <div className="meter-metric-val teal">{intel.next6hAccumMm.toFixed(1)} mm</div>
          </div>
          <div className="meter-metric-box">
            <div className="label-xs">NEXT 12 HRS</div>
            <div className="meter-metric-val teal">{intel.next12hAccumMm.toFixed(1)} mm</div>
          </div>
          <div className="meter-metric-box">
            <div className="label-xs">NEXT 24 HRS</div>
            <div className="meter-metric-val teal">{intel.next24hAccumMm.toFixed(1)} mm</div>
          </div>
          <div className="meter-metric-box">
            <div className="label-xs">PEAK PROB.</div>
            <div className="meter-metric-val">
              {intel.peakProbPct !== null ? `${Math.round(intel.peakProbPct)}%` : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* Hourly Rain Probability & Amount Charts */}
      <div className="moryon-card pad-14 stack-12">
        <InteractiveBarChart
          title={fil ? "Timeline ng Tsansa ng Ulan (24 Oras, %)" : "Rain Probability Timeline (Next 24h, %)"}
          unit="%"
          points={probPoints}
          barColor="#0284C7"
          fixedMax={100}
          decimals={0}
        />
        <div className="h-divider" />
        <InteractiveBarChart
          title={fil ? "Inaasahang Ulan bawat Oras (mm)" : "Hourly Expected Precipitation (mm)"}
          unit=" mm"
          points={mmPoints}
          barColor="#0D9488"
          decimals={1}
        />
      </div>

      {/* 7-Day Rainfall Forecast */}
      <div className="moryon-card pad-14 stack-8">
        <InteractiveBarChart
          title={fil ? "Kabuuang Ulan sa 7 Araw (mm/day)" : "7-Day Daily Rainfall Forecast (mm/day)"}
          unit=" mm"
          points={dailyRainPoints}
          barColor="#0369A1"
          decimals={1}
        />
      </div>

      {/* Six-Municipality Rainfall Comparison */}
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
          <div>
            <div className="title-md">
              {fil ? "Paghahambing ng Ulan sa 6 Bayan" : "24h Rainfall Comparison by Municipality"}
            </div>
            <div className="body-sm">
              Modeled 24-hour cumulative precipitation &amp; peak probability (tap a town to inspect)
            </div>
          </div>
        </div>
        <div className="stack-8">
          {muniRainCompare.rows.map((r) => (
            <button
              key={r.name}
              type="button"
              className="wx-compare-bar-row"
              onClick={() => selectMunicipality(r.name)}
            >
              <div className="row-between" style={{ width: "100%" }}>
                <strong style={{ fontSize: "0.84rem" }}>
                  {r.name}
                  {selectedTarget.municipality === r.name ? " ●" : ""}
                </strong>
                <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {r.hasData
                    ? `Now ${r.currentMm.toFixed(1)}mm · 24h ${r.sum24.toFixed(1)}mm · Peak 💧${r.peakProb}%`
                    : "Unavailable"}
                </span>
              </div>
              <div className="wx-sun-track" style={{ height: 8 }}>
                <div
                  style={{
                    height: "100%",
                    width: `${r.hasData ? Math.max(r.sum24 > 0 ? 6 : 0, (r.sum24 / muniRainCompare.maxSum) * 100) : 0}%`,
                    background: "linear-gradient(90deg, #38BDF8, #0284C7, #0D9488)",
                    borderRadius: 999
                  }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
