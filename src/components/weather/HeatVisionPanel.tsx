import React, { useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import { describeHeatVisionDataKind } from "../../services/heatVisionEngine";
import { formatManilaHourTick } from "../../services/solarPositionEngine";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MunicipalityName } from "../../types/weather";

const fmtTemp = (v: number | null): string => (v === null ? "—" : `${v.toFixed(1)}°C`);

export const HeatVisionPanel: React.FC = () => {
  const { prefs, isOffline, openSubScreen } = useMoryon();
  const {
    municipalityWeather,
    heatVisionPrefs,
    heatVisionThresholds,
    heatVisionMunicipalSamples,
    activeHeatVisionSample,
    heatVisionTappedPoint,
    heatVisionUsingDeviceGps,
    heatVisionLoading,
    heatVisionError,
    heatVisionLastSyncMs,
    setHeatVisionEnabled,
    setHeatVisionOpacity,
    setHeatVisionTimeIso,
    setHeatVisionMeasurementMode,
    setHeatVisionFocusTarget,
    clearHeatVisionTappedPoint,
    refreshHeatVision
  } = useWeather();

  const fil = prefs.language === "fil";
  const [expanded, setExpanded] = useState(false);

  const activeBundle = useMemo(() => {
    const targetMuni = activeHeatVisionSample.municipality as MunicipalityName;
    return municipalityWeather[targetMuni] ?? municipalityWeather.Boac;
  }, [municipalityWeather, activeHeatVisionSample.municipality]);

  const hourlyList = useMemo(() => activeBundle?.hourly ?? [], [activeBundle?.hourly]);
  const activeHourIndex = useMemo(() => {
    if (!hourlyList.length) return -1;
    if (heatVisionPrefs.selectedTimeIso) {
      const idx = hourlyList.findIndex((h) => h.timeIso === heatVisionPrefs.selectedTimeIso);
      if (idx >= 0) return idx;
    }
    const targetMs = activeHeatVisionSample.timestampMs;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < hourlyList.length; i++) {
      const d = Math.abs(hourlyList[i].timeMs - targetMs);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [hourlyList, heatVisionPrefs.selectedTimeIso, activeHeatVisionSample.timestampMs]);

  if (!heatVisionPrefs.enabled) return null;

  const activeLvl = activeHeatVisionSample.levelDef;
  const swatchBg = activeLvl?.hexColor ?? "#94A3B8";
  const swatchInk =
    activeLvl && activeLvl.level <= 2 ? "#0F172A" : "#FFFFFF";
  const dataKindLabel = describeHeatVisionDataKind(activeHeatVisionSample.dataKind, fil);
  const currentObsMs = activeBundle?.current?.observationTimeMs ?? Date.now();

  const primaryLocationTitle =
    heatVisionPrefs.focusTarget === "tapped" && heatVisionTappedPoint
      ? heatVisionTappedPoint.label
      : heatVisionPrefs.focusTarget === "gps" && heatVisionUsingDeviceGps
        ? activeHeatVisionSample.label
        : activeHeatVisionSample.municipality;

  return (
    <section
      className={`sv-panel hv-panel${expanded ? " expanded" : ""}`}
      data-testid="heat_vision_panel"
      data-map-dismissible="true"
      aria-label="MoryonGo HeatVision Temperature Layer"
    >
      {/* Compact Header Strip */}
      <div className="sv-header-row">
        <button
          type="button"
          className="sv-summary-trigger"
          aria-expanded={expanded}
          data-testid="heat_vision_expand_btn"
          onClick={() => setExpanded((v) => !v)}
        >
          <span
            className="sv-swatch-badge"
            style={{
              background: swatchBg,
              color: swatchInk,
              border: "1px solid rgba(15,23,42,0.18)"
            }}
            aria-hidden="true"
          >
            🌡️
          </span>
          <div className="sv-summary-copy">
            <div className="sv-summary-top">
              <strong className="sv-title">HeatVision</strong>
              <span className="sv-muni-name">{primaryLocationTitle}</span>
              <span className="sv-dot" aria-hidden="true">·</span>
              <span className="sv-ghi-readout" data-testid="heat_vision_temp_value">
                {activeHeatVisionSample.isAvailable && activeHeatVisionSample.activeMetricC !== null
                  ? `${activeHeatVisionSample.activeMetricC.toFixed(1)}°C${
                      heatVisionPrefs.measurementMode === "heat_index" ? " HI" : ""
                    }`
                  : heatVisionLoading
                    ? fil
                      ? "Kumukuha…"
                      : "Loading…"
                    : fil
                      ? "Walang Data"
                      : "Unavailable"}
              </span>
            </div>
            <div className="sv-summary-sub">
              <span>
                {activeLvl
                  ? fil
                    ? activeLvl.labelFil
                    : activeLvl.labelEn
                  : fil
                    ? "Walang datos"
                    : "Data unavailable"}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {heatVisionPrefs.measurementMode === "heat_index"
                  ? fil
                    ? "Heat Index"
                    : "Heat Index Mode"
                  : fil
                    ? "Temp ng Hangin (2m)"
                    : "Air Temp (2m)"}
              </span>
              {activeHeatVisionSample.isInterpolated && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>IDW Point</span>
                </>
              )}
              {heatVisionPrefs.selectedTimeIso && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="sv-timeline-pill">
                    {formatManilaHourTick(activeHeatVisionSample.timestampMs)}
                  </span>
                </>
              )}
            </div>
          </div>
          <span className="sv-chevron" aria-hidden="true">
            {expanded ? "▾" : "▴"}
          </span>
        </button>

        <button
          type="button"
          className="sv-close-btn"
          aria-label={fil ? "Buksan ang HeatVision & Effects Portal" : "Open HeatVision & Effects Portal"}
          title={fil ? "HeatVision & Effects Portal" : "HeatVision & Effects Portal"}
          data-testid="heat_vision_portal_btn"
          onClick={() => openSubScreen("heat_effects_portal")}
          style={{ width: "auto", padding: "0 8px", fontSize: "0.68rem", fontWeight: 700 }}
        >
          🎛️ Portal
        </button>

        <button
          type="button"
          className="sv-close-btn"
          aria-label={fil ? "Isara ang HeatVision" : "Turn off HeatVision layer"}
          title={fil ? "I-off ang HeatVision" : "Turn off HeatVision"}
          data-testid="heat_vision_close_btn"
          onClick={() => setHeatVisionEnabled(false)}
        >
          ✕
        </button>
      </div>

      {/* Expanded Responsive HeatVision Information Panel */}
      {expanded && (
        <div className="sv-body" data-testid="heat_vision_expanded_body">
          {/* Municipality Selector + Optional Permission-Granted GPS + Tapped Point */}
          <div className="sv-muni-row" role="tablist" aria-label="Select HeatVision location">
            {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => {
              const s = heatVisionMunicipalSamples[m.name];
              const active = heatVisionPrefs.focusTarget === m.name;
              return (
                <button
                  key={m.name}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`sv-muni-chip${active ? " active" : ""}`}
                  onClick={() => setHeatVisionFocusTarget(m.name)}
                >
                  <span>{m.name}</span>
                  {s?.isAvailable && s.activeMetricC !== null && (
                    <span className="sv-muni-wm2">{s.activeMetricC.toFixed(1)}°</span>
                  )}
                </button>
              );
            })}
            {heatVisionUsingDeviceGps && (
              <button
                type="button"
                role="tab"
                aria-selected={heatVisionPrefs.focusTarget === "gps"}
                className={`sv-muni-chip${heatVisionPrefs.focusTarget === "gps" ? " active" : ""}`}
                onClick={() => setHeatVisionFocusTarget("gps")}
              >
                <span>📍 My GPS</span>
              </button>
            )}
            {heatVisionTappedPoint && (
              <button
                type="button"
                role="tab"
                aria-selected={heatVisionPrefs.focusTarget === "tapped"}
                className={`sv-muni-chip${heatVisionPrefs.focusTarget === "tapped" ? " active" : ""}`}
                onClick={() => setHeatVisionFocusTarget("tapped")}
              >
                <span>📌 Tapped</span>
                <span
                  role="button"
                  tabIndex={0}
                  aria-label="Clear tapped point"
                  style={{ marginLeft: 4, opacity: 0.75 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    clearHeatVisionTappedPoint();
                  }}
                >
                  ✕
                </span>
              </button>
            )}
          </div>

          {/* Measurement Mode Toggle: Air Temp (2m) vs Separate Calculated Heat Index */}
          <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 5 }}>
              <button
                type="button"
                className={`sv-mini-btn${heatVisionPrefs.measurementMode === "air_temperature" ? " active" : ""}`}
                data-testid="heat_vision_mode_air"
                onClick={() => setHeatVisionMeasurementMode("air_temperature")}
              >
                🌡️ {fil ? "Air Temp (°C)" : "Air Temp (°C)"}
              </button>
              <button
                type="button"
                className={`sv-mini-btn${heatVisionPrefs.measurementMode === "heat_index" ? " active" : ""}`}
                data-testid="heat_vision_mode_hi"
                onClick={() => setHeatVisionMeasurementMode("heat_index")}
              >
                🔥 {fil ? "Heat Index (°C)" : "Heat Index (°C)"}
              </button>
            </div>
            <span className="sv-meta-text">
              {fil ? "Pindutin ang mapa upang suriin" : "Tap any spot on map to inspect"}
            </span>
          </div>

          {/* Classification & Timestamp Strip */}
          <div className="sv-status-strip">
            <span
              className="sv-kind-tag"
              style={{
                background: activeLvl ? `${activeLvl.hexColor}26` : undefined,
                borderColor: activeLvl?.hexColor ?? "#64748B",
                color: "var(--ink)"
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: swatchBg,
                  display: "inline-block"
                }}
              />
              {activeLvl
                ? `L${activeLvl.level} · ${(fil ? activeLvl.labelFil : activeLvl.labelEn).toUpperCase()}`
                : "UNAVAILABLE"}
            </span>
            <span className="sv-meta-text">
              {dataKindLabel}
              {activeHeatVisionSample.timestampIso
                ? ` · ${formatManilaTime(activeHeatVisionSample.timestampMs, false)}`
                : ""}
            </span>
            {activeHeatVisionSample.isStale && activeHeatVisionSample.isAvailable && (
              <span className="sv-stale-tag">CACHED &gt;30m</span>
            )}
          </div>

          {/* Error / Offline Unavailable Banner */}
          {(heatVisionError || !activeHeatVisionSample.isAvailable) && !heatVisionLoading && (
            <div className="sv-error-banner" role="status">
              <span>
                {heatVisionError ||
                  (isOffline
                    ? "Offline — real temperature data unavailable without cached measurements."
                    : "Temperature data unavailable for this coordinate.")}
              </span>
              <button
                type="button"
                className="sv-mini-btn"
                onClick={() => void refreshHeatVision(true)}
              >
                Retry
              </button>
            </div>
          )}

          {/* Temperature Telemetry Grid (Zero fake fallbacks — null displays —) */}
          <div className="sv-metrics-grid">
            <div className="sv-metric-box">
              <div className="sv-metric-label">Air Temp (2m)</div>
              <div className="sv-metric-value">{fmtTemp(activeHeatVisionSample.airTempC)}</div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Apparent Temp</div>
              <div className="sv-metric-value">{fmtTemp(activeHeatVisionSample.apparentTempC)}</div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Rel. Humidity</div>
              <div className="sv-metric-value">
                {activeHeatVisionSample.humidityPct !== null
                  ? `${Math.round(activeHeatVisionSample.humidityPct)}%`
                  : "—"}
              </div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Calc. Heat Index</div>
              <div className="sv-metric-value">
                {activeHeatVisionSample.heatIndexC !== null
                  ? `${activeHeatVisionSample.heatIndexC.toFixed(1)}°C`
                  : "—"}
              </div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Today High / Low</div>
              <div className="sv-metric-value">
                {activeHeatVisionSample.dailyMaxC !== null &&
                activeHeatVisionSample.dailyMinC !== null
                  ? `${activeHeatVisionSample.dailyMaxC.toFixed(0)}° / ${activeHeatVisionSample.dailyMinC.toFixed(0)}°`
                  : "—"}
              </div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Intensity Tier</div>
              <div className="sv-metric-value" style={{ fontSize: "0.74rem" }}>
                {activeLvl ? activeLvl.rangeLabel : "Unavailable"}
              </div>
            </div>
          </div>

          {/* Interactive Hourly Temperature Timeline Scrubber (Past 12h + Current + 36h Forecast) */}
          {hourlyList.length > 2 && (
            <div className="sv-timeline-box">
              <div className="row-between" style={{ gap: 6 }}>
                <span className="sv-astro-k" style={{ fontWeight: 700 }}>
                  ⏱️ {fil ? "Oras-oras na Temperatura" : "Hourly Temperature Timeline"} ({hourlyList.length}h)
                </span>
                {heatVisionPrefs.selectedTimeIso ? (
                  <button
                    type="button"
                    className="sv-mini-btn active"
                    data-testid="heat_vision_reset_now_btn"
                    onClick={() => setHeatVisionTimeIso(null)}
                  >
                    ● Back to Current
                  </button>
                ) : (
                  <span className="sv-meta-text">Current Modeled Estimate</span>
                )}
              </div>
              <input
                type="range"
                aria-label="Scrub hourly temperature timeline"
                data-testid="heat_vision_timeline_slider"
                min={0}
                max={hourlyList.length - 1}
                value={Math.max(0, activeHourIndex)}
                onChange={(e) => {
                  const pt = hourlyList[Number(e.target.value)];
                  if (pt) setHeatVisionTimeIso(pt.timeIso);
                }}
              />
              <div className="row-between sv-meta-text">
                <span>{formatManilaTime(hourlyList[0].timeMs, true)}</span>
                <strong>
                  {activeHourIndex >= 0
                    ? `${formatManilaTime(hourlyList[activeHourIndex].timeMs, true)} (${describeHeatVisionDataKind(
                        hourlyList[activeHourIndex].timeMs < currentObsMs - 30 * 60_000
                          ? "historical_model"
                          : Math.abs(hourlyList[activeHourIndex].timeMs - currentObsMs) <= 30 * 60_000
                            ? "modeled_current_estimate"
                            : "forecast",
                        fil
                      )})`
                    : "Current"}
                </strong>
                <span>{formatManilaTime(hourlyList[hourlyList.length - 1].timeMs, true)}</span>
              </div>
            </div>
          )}

          {/* Overlay Opacity Slider */}
          <div className="sv-controls-row">
            <label className="sv-opacity-control">
              <span className="sv-astro-k">
                {fil ? "Linaw ng Overlay" : "Heatmap Opacity"} ({Math.round(heatVisionPrefs.opacity * 100)}%)
              </span>
              <input
                type="range"
                aria-label="HeatVision overlay opacity"
                data-testid="heat_vision_opacity_slider"
                min={15}
                max={85}
                value={Math.round(heatVisionPrefs.opacity * 100)}
                onChange={(e) => setHeatVisionOpacity(Number(e.target.value) / 100)}
              />
            </label>
          </div>

          {/* 5-Level Heat Intensity Legend */}
          <div className="sv-legend-box" aria-label="HeatVision 5-level temperature legend">
            <div className="sv-legend-bar">
              {heatVisionThresholds.levels.map((lvl) => (
                <div
                  key={lvl.id}
                  className="sv-legend-seg"
                  style={{ background: lvl.hexColor }}
                  title={`${lvl.labelEn}: ${lvl.rangeLabel}`}
                />
              ))}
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

          {/* Attribution, Threshold Disclosure & Refresh Footer */}
          <div className="sv-provenance">
            <div>
              <strong>{fil ? "Pinagmulan" : "Data & Grid"}:</strong>{" "}
              {activeHeatVisionSample.source} · {activeHeatVisionSample.spatialResolutionNote}
            </div>
            <div style={{ marginTop: 3 }}>
              {fil ? heatVisionThresholds.basisNoteFil : heatVisionThresholds.basisNoteEn} (
              {heatVisionThresholds.configId})
            </div>
            <div className="row-between" style={{ gap: 6, marginTop: 4 }}>
              <span>
                Last updated:{" "}
                {heatVisionLastSyncMs
                  ? `${formatManilaTime(heatVisionLastSyncMs, false)} (${formatRelativeAge(heatVisionLastSyncMs)})`
                  : heatVisionLoading
                    ? "Fetching…"
                    : "Pending"}
              </span>
              <button
                type="button"
                className="sv-mini-btn"
                disabled={heatVisionLoading}
                onClick={() => void refreshHeatVision(true)}
              >
                {heatVisionLoading ? "Syncing…" : "↻ Refresh"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
