import React, { useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import { formatManilaTime, formatRelativeAge } from "../../services/weatherValidation";
import type { RouteWeatherSample, WeatherSeverity } from "../../types/weather";

interface RouteWeatherCardProps {
  compact?: boolean;
}

function severityColor(sev: WeatherSeverity): string {
  if (sev === "emergency") return "#991B1B";
  if (sev === "warning") return "#B3122C";
  if (sev === "watch" || sev === "advisory") return "#B45309";
  if (sev === "info") return "#0369A1";
  return "var(--leaf)";
}

function severityBg(sev: WeatherSeverity): string {
  if (sev === "emergency" || sev === "warning") return "rgba(179,18,44,0.1)";
  if (sev === "watch" || sev === "advisory") return "rgba(217,119,6,0.12)";
  if (sev === "info") return "rgba(3,105,161,0.1)";
  return "var(--leaf-soft)";
}

const SampleRow: React.FC<{
  tag: string;
  sample: RouteWeatherSample;
  showEtaForecast?: boolean;
  fil: boolean;
}> = ({ tag, sample, showEtaForecast = false, fil }) => {
  const cur = sample.current;
  const fc = sample.etaForecast;
  const temp = showEtaForecast && fc?.temperatureC !== null && fc?.temperatureC !== undefined
    ? fc.temperatureC
    : cur?.temperatureC ?? null;
  const icon = showEtaForecast && fc ? fc.icon : cur?.icon ?? "—";
  const cond = showEtaForecast && fc
    ? fil
      ? fc.conditionFil
      : fc.conditionEn
    : cur
      ? fil
        ? cur.conditionFil
        : cur.conditionEn
      : fil
        ? "Walang datos"
        : "Unavailable";
  const prob = showEtaForecast
    ? fc?.precipitationProbabilityPct ?? cur?.precipitationProbabilityPct ?? null
    : cur?.precipitationProbabilityPct ?? fc?.precipitationProbabilityPct ?? null;
  const mm = showEtaForecast
    ? fc?.precipitationMm ?? cur?.precipitationMm ?? null
    : cur?.precipitationMm ?? null;
  const wind = showEtaForecast
    ? fc?.windSpeedKmh ?? cur?.windSpeedKmh ?? null
    : cur?.windSpeedKmh ?? null;

  return (
    <div className="wx-route-row">
      <span className="wx-route-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {tag}
          </span>
          {showEtaForecast && sample.etaOffsetMin > 0 && (
            <span className="wx-kind-chip forecast">
              ETA +{sample.etaOffsetMin}m {fc ? `(${formatManilaTime(fc.timeMs)})` : ""}
            </span>
          )}
        </div>
        <div
          className="body-sm"
          style={{
            color: "var(--ink)",
            fontWeight: 600,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          {sample.label} · {cond}
        </div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div style={{ fontWeight: 800, fontSize: "0.86rem", color: "var(--ink)" }}>
          {temp !== null ? `${Math.round(temp)}°C` : "—"}
        </div>
        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
          {prob !== null ? `💧${Math.round(prob)}%` : ""}
          {mm !== null && mm > 0 ? ` · ${mm.toFixed(1)}mm` : ""}
          {wind !== null && wind >= 22 ? ` · ${Math.round(wind)}kph` : ""}
        </div>
      </div>
    </div>
  );
};

export const RouteWeatherCard: React.FC<RouteWeatherCardProps> = ({ compact = false }) => {
  const { prefs, openSubScreen } = useMoryon();
  const { routeWeather } = useWeather();
  const [expanded, setExpanded] = useState(!compact);
  const fil = prefs.language === "fil";

  if (!routeWeather) return null;

  const topAdv = routeWeather.advisories[0] ?? null;
  const headlineSev: WeatherSeverity = topAdv?.severity ?? "none";
  const tips = fil ? routeWeather.safetyTipsFil : routeWeather.safetyTipsEn;

  return (
    <div
      className="wx-route-card"
      data-testid="route_weather_card"
      style={{
        borderColor:
          headlineSev === "warning" || headlineSev === "emergency"
            ? "rgba(179,18,44,0.45)"
            : headlineSev === "advisory" || headlineSev === "watch"
              ? "rgba(217,119,6,0.45)"
              : "var(--line)"
      }}
    >
      <div className="row-between" style={{ gap: 8 }}>
        <button
          type="button"
          className="wx-route-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <span className="label-xs" style={{ color: severityColor(headlineSev), fontWeight: 800 }}>
            {routeWeather.isLoading
              ? fil
                ? "🌦️ KINUKUHA ANG PANAHON SA RUTA…"
                : "🌦️ LOADING WEATHER ALONG ROUTE…"
              : topAdv
                ? `⚠️ ${fil ? topAdv.titleFil : topAdv.titleEn}`
                : fil
                  ? "🌤️ PANAHON SA IYONG RUTA · WALANG BABALA"
                  : "🌤️ WEATHER ALONG MY ROUTE · NO WARNINGS"}
          </span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {expanded ? "▾" : "▸"}
          </span>
        </button>
        <button
          type="button"
          className="gps-meta-pill"
          style={{ cursor: "pointer", flexShrink: 0 }}
          onClick={() => openSubScreen("weather_dashboard")}
        >
          {fil ? "Buong Ulat" : "Full Weather"}
        </button>
      </div>

      {!expanded && !routeWeather.isLoading && routeWeather.origin && routeWeather.destination && (
        <div className="body-sm" style={{ marginTop: 4, fontSize: "0.75rem" }}>
          {routeWeather.origin.current?.icon ?? "—"} {routeWeather.origin.municipality}:{" "}
          {routeWeather.origin.current?.temperatureC !== null &&
          routeWeather.origin.current?.temperatureC !== undefined
            ? `${Math.round(routeWeather.origin.current.temperatureC)}°C`
            : "—"}{" "}
          → {routeWeather.destination.etaForecast?.icon ?? routeWeather.destination.current?.icon ?? "—"}{" "}
          {routeWeather.destination.municipality}:{" "}
          {routeWeather.destination.etaForecast?.temperatureC !== null &&
          routeWeather.destination.etaForecast?.temperatureC !== undefined
            ? `${Math.round(routeWeather.destination.etaForecast.temperatureC)}°C`
            : routeWeather.destination.current?.temperatureC !== null &&
                routeWeather.destination.current?.temperatureC !== undefined
              ? `${Math.round(routeWeather.destination.current.temperatureC)}°C`
              : "—"}
          {routeWeather.maxRainProbPct !== null
            ? ` · ${fil ? "Ulan" : "Max rain"} ${Math.round(routeWeather.maxRainProbPct)}%`
            : ""}
        </div>
      )}

      {expanded && (
        <div className="stack-6" style={{ marginTop: 8 }}>
          {routeWeather.error ? (
            <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
              {routeWeather.error}
            </div>
          ) : (
            <>
              {routeWeather.origin && (
                <SampleRow
                  tag={fil ? "SIMULA (NGAYON)" : "STARTING LOCATION (NOW)"}
                  sample={routeWeather.origin}
                  fil={fil}
                />
              )}
              {routeWeather.intermediates.map((mid, idx) => (
                <SampleRow
                  key={`mid-${idx}`}
                  tag={fil ? `SA GITNA NG RUTA` : `ALONG ROUTE`}
                  sample={mid}
                  showEtaForecast={routeWeather.etaMinutes >= 25}
                  fil={fil}
                />
              ))}
              {routeWeather.destination && (
                <SampleRow
                  tag={fil ? "PUPUNTAHAN" : "DESTINATION"}
                  sample={routeWeather.destination}
                  showEtaForecast={routeWeather.etaMinutes >= 15}
                  fil={fil}
                />
              )}

              {routeWeather.advisories.length > 0 && (
                <div className="stack-4" style={{ marginTop: 4 }}>
                  {routeWeather.advisories.map((adv) => (
                    <div
                      key={adv.id}
                      style={{
                        borderRadius: 10,
                        padding: "7px 10px",
                        background: severityBg(adv.severity),
                        borderLeft: `3px solid ${severityColor(adv.severity)}`
                      }}
                    >
                      <div
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          color: severityColor(adv.severity)
                        }}
                      >
                        {fil ? adv.titleFil : adv.titleEn}
                      </div>
                      <div className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink)" }}>
                        {fil ? adv.detailFil : adv.detailEn}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tips.length > 0 && (
                <div className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink)" }}>
                  <strong>{fil ? "Paalala sa Kaligtasan:" : "Travel Safety:"}</strong> {tips[0]}
                </div>
              )}

              <div className="label-xs" style={{ color: "var(--ink-soft)", lineHeight: 1.35 }}>
                {fil ? routeWeather.uncertaintyNoteFil : routeWeather.uncertaintyNoteEn}
                {routeWeather.lastDataUpdateMs
                  ? ` · ${fil ? "Na-update" : "Updated"} ${formatRelativeAge(routeWeather.lastDataUpdateMs)}`
                  : ""}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
