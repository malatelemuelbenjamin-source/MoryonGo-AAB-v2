import React, { useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import { SOLAR_INTENSITY_LEGEND } from "../../types/solarVision";
import type { MunicipalityName } from "../../types/weather";
import { formatManilaHourTick } from "../../services/solarPositionEngine";
import {
  describeSolarCondition,
  describeSolarDataKind,
  getSolarIntensityOverlayColor
} from "../../services/solarVisionValidation";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";

const fmtWm2 = (v: number | null): string => (v === null ? "—" : `${Math.round(v)} W/m²`);

export const SolarVisionPanel: React.FC = () => {
  const { prefs, isOffline } = useMoryon();
  const {
    solarBundles,
    solarGpsBundle,
    solarPrefs,
    solarLoading,
    solarError,
    solarLastSyncMs,
    solarMunicipalSamples,
    activeSolarSample,
    solarUsingDeviceGps,
    setSolarVisionEnabled,
    setSolarVisionOpacity,
    setSolarVisionTimeIso,
    setSolarVisionAutoHideAtNight,
    setSolarVisionFocusTarget,
    refreshSolarVision
  } = useWeather();

  const fil = prefs.language === "fil";
  const [expanded, setExpanded] = useState(false);

  const activeBundle =
    solarPrefs.focusTarget === "gps" && solarUsingDeviceGps
      ? solarGpsBundle ?? solarBundles[activeSolarSample.municipality as MunicipalityName]
      : solarBundles[
          solarPrefs.focusTarget !== "gps"
            ? solarPrefs.focusTarget
            : (activeSolarSample.municipality as MunicipalityName)
        ];

  const hourlyList = useMemo(() => activeBundle?.hourly ?? [], [activeBundle?.hourly]);
  const activeHourIndex = useMemo(() => {
    if (!hourlyList.length) return -1;
    if (solarPrefs.selectedTimeIso) {
      const idx = hourlyList.findIndex((h) => h.timeIso === solarPrefs.selectedTimeIso);
      if (idx >= 0) return idx;
    }
    const targetMs = activeSolarSample.timestampMs;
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
  }, [hourlyList, solarPrefs.selectedTimeIso, activeSolarSample.timestampMs]);

  if (!solarPrefs.enabled) return null;

  const condMeta = describeSolarCondition(activeSolarSample.condition, fil);
  const overlayColor = getSolarIntensityOverlayColor({
    ghiWm2: activeSolarSample.ghiWm2,
    solarElevationDeg: activeSolarSample.position.solarElevationDeg,
    condition: activeSolarSample.condition,
    opacity: solarPrefs.opacity,
    autoHideAtNight: solarPrefs.autoHideAtNight
  });

  const dataKindLabel = describeSolarDataKind(activeSolarSample.dataKind, fil);
  const pos = activeSolarSample.position;
  const activeLegendStop = SOLAR_INTENSITY_LEGEND.find((s) => s.tier === activeSolarSample.tier);

  return (
    <section
      className={`sv-panel${expanded ? " expanded" : ""}`}
      data-testid="solar_vision_panel"
      data-map-dismissible="true"
      aria-label="MoryonGo SolarVision Layer Details"
    >
      {/* Compact Header Strip (always visible, respects <=15% viewport budget when collapsed) */}
      <div className="sv-header-row">
        <button
          type="button"
          className="sv-summary-trigger"
          aria-expanded={expanded}
          data-testid="solar_vision_expand_btn"
          onClick={() => setExpanded((v) => !v)}
        >
          <span
            className="sv-swatch-badge"
            style={{
              background:
                overlayColor.alpha > 0.01
                  ? `rgb(${overlayColor.r}, ${overlayColor.g}, ${overlayColor.b})`
                  : activeSolarSample.condition === "night"
                    ? "#334155"
                    : "#94A3B8"
            }}
            aria-hidden="true"
          >
            {condMeta.icon}
          </span>
          <div className="sv-summary-copy">
            <div className="sv-summary-top">
              <strong className="sv-title">SolarVision</strong>
              <span className="sv-muni-name">{activeSolarSample.municipality}</span>
              <span className="sv-dot" aria-hidden="true">·</span>
              <span className="sv-ghi-readout" data-testid="solar_vision_ghi_value">
                {activeSolarSample.ghiWm2 !== null
                  ? `${Math.round(activeSolarSample.ghiWm2)} W/m²`
                  : solarLoading
                    ? fil
                      ? "Kumukuha…"
                      : "Loading…"
                    : fil
                      ? "Walang Data"
                      : "Unavailable"}
              </span>
            </div>
            <div className="sv-summary-sub">
              <span>{condMeta.label}</span>
              {activeLegendStop && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{fil ? activeLegendStop.labelFil : activeLegendStop.labelEn}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                El {pos.solarElevationDeg.toFixed(1)}° · Az {Math.round(pos.solarAzimuthDeg)}° {pos.solarAzimuthCompass}
              </span>
              {solarPrefs.selectedTimeIso && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="sv-timeline-pill">{formatManilaHourTick(activeSolarSample.timestampMs)}</span>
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
          aria-label={fil ? "Isara ang SolarVision" : "Turn off SolarVision layer"}
          title={fil ? "I-off ang SolarVision" : "Turn off SolarVision"}
          data-testid="solar_vision_close_btn"
          onClick={() => setSolarVisionEnabled(false)}
        >
          ✕
        </button>
      </div>

      {/* Expanded Scientific Panel */}
      {expanded && (
        <div className="sv-body" data-testid="solar_vision_expanded_body">
          {/* Municipality Selector + Optional Permission-Granted GPS */}
          <div className="sv-muni-row" role="tablist" aria-label="Select Marinduque municipality">
            {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => {
              const s = solarMunicipalSamples[m.name];
              const active = solarPrefs.focusTarget === m.name;
              return (
                <button
                  key={m.name}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`sv-muni-chip${active ? " active" : ""}`}
                  onClick={() => setSolarVisionFocusTarget(m.name)}
                >
                  <span>{m.name}</span>
                  {s?.ghiWm2 !== null && s?.ghiWm2 !== undefined && (
                    <span className="sv-muni-wm2">{Math.round(s.ghiWm2)}</span>
                  )}
                </button>
              );
            })}
            {solarUsingDeviceGps && (
              <button
                type="button"
                role="tab"
                aria-selected={solarPrefs.focusTarget === "gps"}
                className={`sv-muni-chip${solarPrefs.focusTarget === "gps" ? " active" : ""}`}
                onClick={() => setSolarVisionFocusTarget("gps")}
              >
                <span>📍 My GPS</span>
              </button>
            )}
          </div>

          {/* Data Status & Classification Row */}
          <div className="sv-status-strip">
            <span className="sv-kind-tag" style={{ borderColor: condMeta.badgeColor, color: condMeta.badgeColor }}>
              {condMeta.icon} {condMeta.label.toUpperCase()}
            </span>
            <span className="sv-meta-text">
              {dataKindLabel}
              {activeSolarSample.timestampIso
                ? ` · ${formatManilaTime(activeSolarSample.timestampMs, false)}`
                : ""}
            </span>
            {activeSolarSample.isStale && activeSolarSample.isAvailable && (
              <span className="sv-stale-tag">CACHED &gt;30m</span>
            )}
          </div>

          {/* Error / Offline Unavailable Banner */}
          {(solarError || !activeSolarSample.isAvailable) && !solarLoading && (
            <div className="sv-error-banner" role="status">
              <span>
                {solarError ||
                  (isOffline
                    ? "Offline — solar irradiance data unavailable without cached measurements."
                    : "Solar irradiance data currently unavailable for this coordinate.")}
              </span>
              <button
                type="button"
                className="sv-mini-btn"
                onClick={() => void refreshSolarVision(true)}
              >
                Retry
              </button>
            </div>
          )}

          {/* Irradiance Metrics Grid (W/m²) */}
          <div className="sv-metrics-grid">
            <div className="sv-metric-box">
              <div className="sv-metric-label">GHI (Shortwave)</div>
              <div className="sv-metric-value">{fmtWm2(activeSolarSample.ghiWm2)}</div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Direct Horizontal</div>
              <div className="sv-metric-value">{fmtWm2(activeSolarSample.directWm2)}</div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Diffuse</div>
              <div className="sv-metric-value">{fmtWm2(activeSolarSample.diffuseWm2)}</div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">DNI (Direct Normal)</div>
              <div className="sv-metric-value">{fmtWm2(activeSolarSample.dniWm2)}</div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">Cloud Cover</div>
              <div className="sv-metric-value">
                {activeSolarSample.cloudCoverPct !== null ? `${activeSolarSample.cloudCoverPct}%` : "—"}
              </div>
            </div>
            <div className="sv-metric-box">
              <div className="sv-metric-label">TOA Terrestrial</div>
              <div className="sv-metric-value">{fmtWm2(activeSolarSample.terrestrialWm2)}</div>
            </div>
          </div>

          {/* Solar Position & Daylight Times (Asia/Manila) */}
          <div className="sv-astro-box">
            <div className="sv-astro-head">
              <span>☀️ Solar Position ({pos.timezone})</span>
              <span className="sv-astro-source">
                {pos.source === "open_meteo_daily" ? "Open-Meteo + NOAA" : "NOAA Astronomical"}
              </span>
            </div>
            <div className="sv-astro-grid">
              <div>
                <span className="sv-astro-k">Elevation</span>
                <strong className="sv-astro-v">{pos.solarElevationDeg.toFixed(1)}°</strong>
              </div>
              <div>
                <span className="sv-astro-k">Azimuth</span>
                <strong className="sv-astro-v">
                  {pos.solarAzimuthDeg.toFixed(1)}° {pos.solarAzimuthCompass}
                </strong>
              </div>
              <div>
                <span className="sv-astro-k">Sunrise</span>
                <strong className="sv-astro-v">{pos.sunriseLabelPht}</strong>
              </div>
              <div>
                <span className="sv-astro-k">Sunset</span>
                <strong className="sv-astro-v">{pos.sunsetLabelPht}</strong>
              </div>
              <div>
                <span className="sv-astro-k">Daylight</span>
                <strong className="sv-astro-v">{pos.daylightDurationLabel}</strong>
              </div>
              <div>
                <span className="sv-astro-k">Remaining</span>
                <strong className="sv-astro-v">{pos.remainingDaylightLabel}</strong>
              </div>
            </div>
          </div>

          {/* Interactive Hourly Solar Timeline Scrubber (Past 24h / Current / 48h Forecast) */}
          {hourlyList.length > 2 && (
            <div className="sv-timeline-box">
              <div className="row-between" style={{ gap: 6 }}>
                <span className="sv-astro-k" style={{ fontWeight: 700 }}>
                  ⏱️ Hourly Solar Timeline ({hourlyList.length}h)
                </span>
                {solarPrefs.selectedTimeIso ? (
                  <button
                    type="button"
                    className="sv-mini-btn active"
                    data-testid="solar_vision_reset_now_btn"
                    onClick={() => setSolarVisionTimeIso(null)}
                  >
                    ● Back to Current
                  </button>
                ) : (
                  <span className="sv-meta-text">Live Model Window</span>
                )}
              </div>
              <input
                type="range"
                aria-label="Scrub hourly solar radiation timeline"
                data-testid="solar_vision_timeline_slider"
                min={0}
                max={hourlyList.length - 1}
                value={Math.max(0, activeHourIndex)}
                onChange={(e) => {
                  const pt = hourlyList[Number(e.target.value)];
                  if (pt) setSolarVisionTimeIso(pt.timeIso);
                }}
              />
              <div className="row-between sv-meta-text">
                <span>{formatManilaTime(hourlyList[0].timeMs, true)}</span>
                <strong>
                  {activeHourIndex >= 0
                    ? `${formatManilaTime(hourlyList[activeHourIndex].timeMs, true)} (${describeSolarDataKind(
                        hourlyList[activeHourIndex].dataKind,
                        fil
                      )})`
                    : "Current"}
                </strong>
                <span>{formatManilaTime(hourlyList[hourlyList.length - 1].timeMs, true)}</span>
              </div>
            </div>
          )}

          {/* Layer Opacity, Auto-Hide at Night & W/m² Scientific Scale Legend */}
          <div className="sv-controls-row">
            <label className="sv-opacity-control">
              <span className="sv-astro-k">Opacity ({Math.round(solarPrefs.opacity * 100)}%)</span>
              <input
                type="range"
                aria-label="SolarVision overlay opacity"
                data-testid="solar_vision_opacity_slider"
                min={15}
                max={85}
                value={Math.round(solarPrefs.opacity * 100)}
                onChange={(e) => setSolarVisionOpacity(Number(e.target.value) / 100)}
              />
            </label>
            <label className="sv-night-toggle">
              <input
                type="checkbox"
                checked={solarPrefs.autoHideAtNight}
                onChange={(e) => setSolarVisionAutoHideAtNight(e.target.checked)}
              />
              <span>Auto-hide night</span>
            </label>
          </div>

          <div className="sv-legend-box" aria-label="Solar irradiance W/m² intensity legend">
            <div className="sv-legend-bar">
              {SOLAR_INTENSITY_LEGEND.map((stop) => (
                <div
                  key={stop.tier}
                  className="sv-legend-seg"
                  style={{ background: stop.hexColor }}
                  title={`${stop.labelEn}: ${stop.rangeLabel}`}
                />
              ))}
            </div>
            <div className="sv-legend-labels">
              <span>1 W/m² (Very Low)</span>
              <span>400 (Moderate)</span>
              <span>≥800 W/m² (Very High)</span>
            </div>
          </div>

          {/* Provenance & Spatial Resolution Honesty Footer */}
          <div className="sv-provenance">
            <div>
              <strong>Source:</strong> Open-Meteo Solar Radiation API (`shortwave_radiation`, ~9–11 km NWP grid cell{" "}
              {activeSolarSample.gridLat.toFixed(3)}°, {activeSolarSample.gridLng.toFixed(3)}° — modeled regional flux, not street pyranometer).
            </div>
            <div className="row-between" style={{ gap: 6, marginTop: 4 }}>
              <span>
                Last updated:{" "}
                {solarLastSyncMs
                  ? `${formatManilaTime(solarLastSyncMs, false)} (${formatRelativeAge(solarLastSyncMs)})`
                  : solarLoading
                    ? "Fetching…"
                    : "Pending"}
              </span>
              <button
                type="button"
                className="sv-mini-btn"
                disabled={solarLoading}
                onClick={() => void refreshSolarVision(true)}
              >
                {solarLoading ? "Syncing…" : "↻ Refresh"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
