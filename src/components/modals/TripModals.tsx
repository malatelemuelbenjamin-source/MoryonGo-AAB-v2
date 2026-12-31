import React, { useState } from "react";
import { modeLabel, statusLabel } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import { latestDriverFare, nearestStops } from "../../engines/tripPlanner";
import { validateAndBuildDestination } from "../../services/smartRideEngine";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  formatRelativeAge,
  isRainCategory
} from "../../services/weatherValidation";
import type { GeoPoint, MarinduquePlace } from "../../types/moryon";
import { applyFareType, formatPeso, nearestMunicipalityName } from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";
import { AnimatedWeatherIcon } from "../weather/AnimatedWeatherIcon";

export const TripPlannerModal: React.FC = () => {
  const {
    stops,
    originPoint,
    recentDestinations,
    clearRecentDestinations,
    planAndFocusTrip,
    startMapPinPicker,
    closeModal,
    showToast
  } = useMoryon();

  const defaultOrigId = stops.find((s) => s.name === originPoint.name)?.id || stops[0]?.id || "boac";
  const defaultDestId = stops.find((s) => s.id === "balanacan")?.id || stops[1]?.id || stops[0]?.id || "";
  const [origId, setOrigId] = useState(defaultOrigId);
  const [destId, setDestId] = useState(defaultDestId);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Plan a Jeepney trip" onClose={closeModal} />
      <div className="stack-10">
        {recentDestinations.length > 0 && (
          <div className="stack-8">
            <div className="row-between">
              <div className="label-xs">RECENT DESTINATIONS</div>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 28, padding: "0 10px", fontSize: "0.72rem" }}
                onClick={clearRecentDestinations}
              >
                Clear
              </button>
            </div>
            <div className="chip-scroll">
              {recentDestinations.slice(0, 6).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    planAndFocusTrip(originPoint, { name: r.name, lat: r.lat, lng: r.lng });
                    closeModal();
                  }}
                >
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="label-xs" style={{ marginBottom: 4 }}>
            ORIGIN
          </div>
          <select className="field-select" value={origId} onChange={(e) => setOrigId(e.target.value)}>
            {stops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="label-xs" style={{ marginBottom: 4 }}>
            DESTINATION
          </div>
          <select className="field-select" value={destId} onChange={(e) => setDestId(e.target.value)}>
            {stops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button
            className="outline-btn"
            type="button"
            style={{ width: "auto", padding: "0 12px" }}
            onClick={closeModal}
          >
            Cancel
          </button>
          <button
            className="outline-btn"
            type="button"
            style={{ width: "auto", padding: "0 12px" }}
            onClick={() => startMapPinPicker("destination")}
          >
            📍 Pick on map
          </button>
          <button
            className="crimson-btn grow"
            type="button"
            onClick={() => {
              const s1 = stops.find((s) => s.id === origId);
              const s2 = stops.find((s) => s.id === destId);
              if (s1 && s2) {
                const p = planAndFocusTrip(
                  { name: s1.name, lat: s1.lat, lng: s1.lng },
                  { name: s2.name, lat: s2.lat, lng: s2.lng }
                );
                closeModal();
                if (!p) showToast("Select two different Marinduque stops");
              }
            }}
          >
            Find Jeepney route
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};

export const RouteCompareModal: React.FC = () => {
  const { tripOptions, selectedOptionIndex, selectTripOption, closeModal } = useMoryon();
  if (!tripOptions.length) return null;

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title="Compare Verified Routes"
        subtitle="Ranked strictly from verified Marinduque routes & operator fares"
        onClose={closeModal}
      />
      <div className="stack-10" style={{ maxHeight: "60vh", overflowY: "auto" }}>
        {tripOptions.map((opt, idx) => {
          const p = opt.plan;
          const fareTxt = !p.hasUnverifiedFare && p.totalFare != null ? formatPeso(p.totalFare) : "Fare unlisted";
          const statusTxt =
            !p.hasUnverifiedFare && p.totalFare != null ? "Verified fare" : "Fare unavailable · See Fare Guide";
          const modes =
            Array.from(new Set(p.legs.filter((l) => l.type === "ride").map((l) => modeLabel(l.mode || "jeepney")))).join(
              " + "
            ) || "Walk";
          return (
            <div
              key={`${opt.tag}-${idx}`}
              className="moryon-card pad-14 stack-8"
              style={{
                cursor: "pointer",
                border: idx === selectedOptionIndex ? "2px solid var(--primary)" : "1px solid var(--line)"
              }}
              onClick={() => {
                selectTripOption(idx);
                closeModal();
              }}
            >
              <div className="row-between">
                <span className="mode-badge jeepney">{opt.tag}</span>
                <strong style={{ color: "var(--primary)" }}>
                  {Math.round(p.totalMinutes)} min · {fareTxt}
                </strong>
              </div>
              <div className="body-sm" style={{ color: "var(--ink)" }}>
                {modes} · {p.totalDistanceKm.toFixed(1)} km · Walk {(p.walkKm || 0).toFixed(1)} km ·{" "}
                {p.transfers === 0 ? "Direct" : `${p.transfers} transfer`}
              </div>
              <div
                className="label-xs"
                style={{ color: !p.hasUnverifiedFare && p.totalFare != null ? "var(--leaf)" : "var(--ink-soft)" }}
              >
                {statusTxt}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button
          type="button"
          className="outline-btn"
          style={{ width: "auto", minHeight: 38, padding: "0 16px" }}
          onClick={closeModal}
        >
          Close
        </button>
      </div>
    </ModalSheet>
  );
};

export const MultiStopModal: React.FC = () => {
  const { stops, multiStopPlan, runMultiStopJourney, closeModal } = useMoryon();

  const [waypoints, setWaypoints] = useState<GeoPoint[]>(() => {
    if (multiStopPlan?.waypoints?.length && multiStopPlan.waypoints.length >= 2) {
      return [...multiStopPlan.waypoints];
    }
    const defaults = [
      stops.find((s) => s.id === "boac") || stops[0],
      stops.find((s) => s.id === "gasan") || stops[1],
      stops.find((s) => s.id === "balanacan") || stops[stops.length - 1]
    ].filter(Boolean);
    return defaults.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng }));
  });

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title="Multi-Stop Journey"
        subtitle="Add, reorder, or remove stops · Honest verified transit legs"
        onClose={closeModal}
      />

      <div className="stack-8" style={{ maxHeight: "42vh", overflowY: "auto" }}>
        {waypoints.map((w, i) => (
          <div key={`${w.name}-${i}`} className="row" style={{ gap: 6 }}>
            <span className="label-xs" style={{ width: 20 }}>
              {i + 1}.
            </span>
            <select
              className="field-select grow"
              value={stops.find((s) => s.name === w.name)?.id || stops[0]?.id || ""}
              onChange={(e) => {
                const st = stops.find((s) => s.id === e.target.value);
                if (!st) return;
                setWaypoints((prev) =>
                  prev.map((item, idx) => (idx === i ? { name: st.name, lat: st.lat, lng: st.lng } : item))
                );
              }}
            >
              {stops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              className="outline-btn"
              type="button"
              disabled={i === 0}
              style={{ width: "auto", minHeight: 36, padding: "0 8px" }}
              onClick={() => {
                if (i <= 0) return;
                setWaypoints((prev) => {
                  const next = [...prev];
                  [next[i - 1], next[i]] = [next[i], next[i - 1]];
                  return next;
                });
              }}
            >
              ↑
            </button>
            <button
              className="outline-btn"
              type="button"
              disabled={i === waypoints.length - 1}
              style={{ width: "auto", minHeight: 36, padding: "0 8px" }}
              onClick={() => {
                if (i >= waypoints.length - 1) return;
                setWaypoints((prev) => {
                  const next = [...prev];
                  [next[i + 1], next[i]] = [next[i], next[i + 1]];
                  return next;
                });
              }}
            >
              ↓
            </button>
            {waypoints.length > 2 && (
              <button
                className="outline-btn danger"
                type="button"
                style={{ width: "auto", minHeight: 36, padding: "0 8px" }}
                onClick={() => setWaypoints((prev) => prev.filter((_, idx) => idx !== i))}
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
          onClick={closeModal}
        >
          Close
        </button>
        {waypoints.length < 5 && (
          <button
            className="outline-btn"
            type="button"
            style={{ minHeight: 38 }}
            onClick={() => {
              const nextStop = stops.find((s) => !waypoints.some((w) => w.name === s.name)) || stops[0];
              if (!nextStop) return;
              setWaypoints((prev) => {
                const copy = [...prev];
                copy.splice(copy.length - 1, 0, {
                  name: nextStop.name,
                  lat: nextStop.lat,
                  lng: nextStop.lng
                });
                return copy;
              });
            }}
          >
            + Add Stop
          </button>
        )}
        <button
          className="crimson-btn grow"
          type="button"
          style={{ minHeight: 38 }}
          onClick={() => runMultiStopJourney(waypoints)}
        >
          Plan Multi-Stop
        </button>
      </div>

      {multiStopPlan && (
        <>
          <div className="h-divider" />
          <div className="stack-6">
            <div className="row-between">
              <strong style={{ color: "var(--primary)" }}>
                {Math.round(multiStopPlan.totalMinutes)} min · {multiStopPlan.totalDistanceKm.toFixed(1)} km
              </strong>
              <strong>
                {multiStopPlan.totalFare != null && !multiStopPlan.hasUnverifiedFare
                  ? formatPeso(multiStopPlan.totalFare)
                  : "Partial / See Fare Guide"}
              </strong>
            </div>
            {multiStopPlan.segments.map((sg, i) => (
              <div key={`${sg.fromName}-${sg.toName}-${i}`} className="moryon-card pad-10">
                <div className="title-sm">
                  Leg {i + 1}: {sg.fromName} → {sg.toName}
                </div>
                <div className="body-sm" style={{ color: sg.connected ? "var(--leaf)" : "var(--primary)" }}>
                  {sg.connected && sg.plan
                    ? `${Math.round(sg.plan.totalMinutes)} min · ${
                        sg.plan.totalFare != null ? formatPeso(sg.plan.totalFare) : "Fare unlisted"
                      }`
                    : sg.message || "Unavailable"}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </ModalSheet>
  );
};

export const NearbyModal: React.FC = () => {
  const {
    userLocation,
    userLiveTelemetry,
    locateUserOnMap,
    stops,
    setSelectedStop,
    setCamera,
    setFollowUserLocation,
    closeModal
  } = useMoryon();
  const hasRealGps = userLiveTelemetry.hasRealFix && userLiveTelemetry.displayLocation !== null;
  const originCoord = hasRealGps
    ? { lat: userLiveTelemetry.displayLocation!.lat, lng: userLiveTelemetry.displayLocation!.lng }
    : { lat: userLocation.lat, lng: userLocation.lng };
  const near = nearestStops(originCoord, stops, 6);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title={hasRealGps ? "Stops near your GPS" : "Stops near Boac center"} onClose={closeModal} />
      {!hasRealGps && (
        <div className="gps-warning-box" style={{ marginBottom: 8 }}>
          <div className="grow">
            Live GPS is off — showing direct distances from Boac reference point.
          </div>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
            onClick={() => locateUserOnMap({ openSmartRide: false })}
          >
            📡 Use Live GPS
          </button>
        </div>
      )}
      <div className="stack-8">
        {near.map(({ stop, km }) => (
          <div
            key={stop.id}
            className="brgy-row clickable"
            style={{ cursor: "pointer" }}
            onClick={() => {
              setFollowUserLocation(false);
              setSelectedStop(stop);
              setCamera({ lat: stop.lat, lng: stop.lng, zoom: 14.2 });
              closeModal();
            }}
          >
            <div className="grow">
              <div className="title-sm">{stop.name}</div>
              <div className="body-sm">{stop.barangay || "Marinduque"}</div>
            </div>
            <span className="ask-chip">{km.toFixed(1)} km</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button
          type="button"
          className="outline-btn"
          style={{ width: "auto", minHeight: 38, padding: "0 16px" }}
          onClick={closeModal}
        >
          Close
        </button>
      </div>
    </ModalSheet>
  );
};

export const WeatherModal: React.FC = () => {
  const { prefs, weather, openSubScreen, closeModal } = useMoryon();
  const {
    activeBundle,
    activeFreshness,
    selectedTarget,
    selectMunicipality,
    selectGpsWeather,
    municipalityWeather,
    pagasa,
    weatherLayers,
    setWeatherLayer,
    refreshAllWeather,
    isLoadingMunicipalities,
    unreadNotificationCount
  } = useWeather();

  const fil = prefs.language === "fil";
  const cur = activeBundle?.current ?? null;
  const displayTemp = cur?.temperatureC ?? weather.tempC;
  const displayCond = cur
    ? fil
      ? cur.conditionFil
      : cur.conditionEn
    : weather.condition || (fil ? "Walang datos" : "Weather unavailable");
  const isRainy = cur ? isRainCategory(cur.category) : /rain|drizzle|shower|storm/i.test(displayCond);
  const marinduqueAlerts = pagasa.alerts.filter((a) => a.affectsMarinduque);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title={fil ? "Lagay ng Panahon · Marinduque" : "Marinduque Live Weather"}
        subtitle={`${selectedTarget.label} · ${
          activeBundle ? formatRelativeAge(activeBundle.fetchedAtMs) : "Syncing…"
        }`}
        onClose={closeModal}
      />

      <div className="stack-10">
        <div className="chip-scroll">
          {MARINDUQUE_MUNICIPALITY_COORDS.map((m) => {
            const b = municipalityWeather[m.name];
            const active = selectedTarget.kind === "municipality" && selectedTarget.municipality === m.name;
            const t = b?.current?.temperatureC;
            return (
              <button
                key={m.name}
                type="button"
                className={`filter-chip${active ? " active" : ""}`}
                onClick={() => selectMunicipality(m.name)}
              >
                {m.name}
                {typeof t === "number" ? ` ${Math.round(t)}°` : ""}
              </button>
            );
          })}
          <button
            type="button"
            className={`filter-chip secondary${selectedTarget.kind === "gps" ? " active" : ""}`}
            onClick={selectGpsWeather}
          >
            ◎ {fil ? "Aking GPS" : "My GPS"}
          </button>
        </div>

        <div className="moryon-card pad-10 row" style={{ gap: 10 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background:
                cur?.category === "thunderstorm"
                  ? "linear-gradient(135deg,#1E293B,#334155)"
                  : isRainy
                    ? "linear-gradient(135deg,#1F4E79,#3A7CA5)"
                    : cur && !cur.isDay
                      ? "linear-gradient(135deg,#0F172A,#1E3A5F)"
                      : "linear-gradient(135deg,#F59E0B,#D97706)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            }}
          >
            <AnimatedWeatherIcon
              category={cur?.category ?? "unavailable"}
              isDay={cur?.isDay ?? true}
              size={38}
            />
          </div>
          <div className="grow">
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-md">
                {displayTemp !== null ? `${Math.round(displayTemp)}°C · ${displayCond}` : displayCond}
              </span>
              {activeFreshness === "stale" ? (
                <span className="status-pill stale">STALE</span>
              ) : cur ? (
                <span className="wx-kind-chip">CURRENT (MODEL)</span>
              ) : null}
            </div>
            <div className="body-sm" style={{ marginTop: 2 }}>
              {cur?.apparentTemperatureC !== null && cur?.apparentTemperatureC !== undefined
                ? `Feels ${Math.round(cur.apparentTemperatureC)}°C · `
                : ""}
              Humidity {cur?.humidityPct ?? weather.humidity ?? "—"}% · Wind{" "}
              {cur?.windSpeedKmh !== null && cur?.windSpeedKmh !== undefined
                ? `${Math.round(cur.windSpeedKmh)} km/h ${cur.windCompass || ""}`
                : weather.windKmh !== null
                  ? `${Math.round(weather.windKmh)} km/h`
                  : "—"}
            </div>
            {cur && (cur.precipitationProbabilityPct !== null || cur.precipitationMm !== null) ? (
              <div className="body-sm">
                Rain chance: {cur.precipitationProbabilityPct ?? "—"}% · Rate:{" "}
                {cur.precipitationMm !== null ? `${cur.precipitationMm.toFixed(1)} mm` : "—"}
              </div>
            ) : null}
          </div>
        </div>

        {marinduqueAlerts.length > 0 ? (
          <div className="moryon-card pad-10" style={{ background: "rgba(179,18,44,0.1)", border: "1px solid rgba(179,18,44,0.35)" }}>
            <div className="row-between">
              <span className="title-sm" style={{ color: "var(--primary)" }}>
                ⚠️ DOST-PAGASA Official Advisory ({marinduqueAlerts.length})
              </span>
              <span className="wx-kind-chip official">OFFICIAL</span>
            </div>
            <p className="body-sm" style={{ color: "var(--ink)", marginTop: 4 }}>
              {marinduqueAlerts[0].headline}
            </p>
          </div>
        ) : (
          <div
            className="moryon-card pad-10"
            style={{ background: isRainy ? "var(--primary-soft)" : "var(--leaf-soft)" }}
          >
            <div className="row-between">
              <span className="title-sm" style={{ color: isRainy ? "var(--primary)" : "var(--leaf)" }}>
                {cur?.category === "thunderstorm"
                  ? fil
                    ? "Babala: May Kidlat at Pag-ulan"
                    : "Thunderstorm Detected (Model)"
                  : isRainy
                    ? fil
                      ? "Paalala sa Maulang Biyahe"
                      : "Rainy Commute Note"
                    : cur
                      ? fil
                        ? "Maayos ang Panahon"
                        : "Dry / Fair Commuting Conditions"
                      : fil
                        ? "Walang Live Datos"
                        : "Live Data Unavailable"}
              </span>
              <span className="label-xs">
                {pagasa.status === "ok"
                  ? "PAGASA: 0 alerts"
                  : pagasa.status === "cors_blocked"
                    ? "PAGASA: Portal"
                    : "PAGASA"}
              </span>
            </div>
            <p className="body-sm" style={{ color: "var(--ink)", marginTop: 4 }}>
              {cur?.category === "thunderstorm"
                ? "Model indicates thunderstorm activity. Delay non-essential coastal/exposed rides if lightning is nearby and check DOST-PAGASA bulletins."
                : isRainy
                  ? "Bring rain gear, expect slower jeepney/tricycle boarding, and watch for wet curves."
                  : cur
                    ? `Current Open-Meteo model shows ${cur.conditionEn.toLowerCase()} for ${selectedTarget.municipality}. Always verify sudden coastal squalls.`
                    : "Connect to the internet and tap Refresh to load live weather for all 6 municipalities."}
            </p>
          </div>
        )}

        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`filter-chip${weatherLayers.animatedEffects ? " active" : ""}`}
            style={{ flex: 1, justifyContent: "center", minHeight: 34 }}
            onClick={() => setWeatherLayer("animatedEffects", !weatherLayers.animatedEffects)}
          >
            ✨ {weatherLayers.animatedEffects ? "Anim: ON" : "Anim: OFF"}
          </button>
          <button
            type="button"
            className={`filter-chip${weatherLayers.rainfallRadar ? " active" : ""}`}
            style={{ flex: 1, justifyContent: "center", minHeight: 34 }}
            onClick={() => setWeatherLayer("rainfallRadar", !weatherLayers.rainfallRadar)}
          >
            📡 {weatherLayers.rainfallRadar ? "Radar: ON" : "Radar: OFF"}
          </button>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px" }}
            disabled={isLoadingMunicipalities}
            onClick={() => void refreshAllWeather(true)}
          >
            {isLoadingMunicipalities ? "…" : "↻"}
          </button>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 38, padding: "0 14px" }}
            onClick={closeModal}
          >
            {fil ? "Isara" : "Close"}
          </button>
          <button
            type="button"
            className="crimson-btn grow"
            data-testid="open_full_weather_dashboard_btn"
            onClick={() => {
              closeModal();
              openSubScreen("weather_dashboard");
            }}
          >
            {fil ? "Buong Weather Dashboard" : "Full Weather Dashboard"}
            {unreadNotificationCount > 0 ? ` (${unreadNotificationCount})` : ""}
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};

export const TripArrivalModal: React.FC = () => {
  const { prefs, activePlan, logPlannedTrip, clearTripPlan, openSubScreen, closeModal } = useMoryon();
  const [farePaidInput, setFarePaidInput] = useState<string>(
    activePlan?.totalFare ? String(activePlan.totalFare) : ""
  );
  if (!activePlan) return null;
  const fil = prefs.language === "fil";
  const fareLabel = activePlan.totalFare ? formatPeso(activePlan.totalFare) : "Fare unlisted";

  return (
    <ModalSheet onClose={closeModal} maxWidth={440}>
      <ModalHeader
        title={fil ? "Nakarating ka na!" : "You've arrived!"}
        subtitle={`${activePlan.fromName} → ${activePlan.toName}`}
        onClose={closeModal}
      />
      <div className="stack-8" style={{ textAlign: "center" }}>
        <div style={{ fontSize: "1.65rem", lineHeight: 1 }}>✅</div>
        <div className="body-sm">
          {Math.round(activePlan.totalMinutes)} min · {activePlan.totalDistanceKm.toFixed(1)} km · {fareLabel}
        </div>
        <div className="row" style={{ gap: 6, textAlign: "left" }}>
          <input
            type="number"
            step="0.5"
            min="0"
            className="field-input grow"
            placeholder={fil ? "Aktwal na binayad (₱)" : "Actual fare paid (₱, optional)"}
            value={farePaidInput}
            onChange={(e) => setFarePaidInput(e.target.value)}
          />
          <button
            type="button"
            className="outline-btn"
            data-testid="trip_arrival_save_ride_log_btn"
            style={{ width: "auto", minHeight: 38, padding: "0 10px" }}
            onClick={() => {
              const parsed = farePaidInput.trim() === "" ? null : Number(farePaidInput);
              logPlannedTrip(activePlan, {
                farePaidPhp: parsed !== null && Number.isFinite(parsed) ? parsed : null
              });
              closeModal();
              clearTripPlan();
            }}
          >
            📒 {fil ? "I-save" : "Save Log"}
          </button>
        </div>
        <button
          className="outline-btn danger"
          type="button"
          onClick={() => {
            closeModal();
            openSubScreen("report_ride");
          }}
        >
          ⚠️ {fil ? "Mag-report ng overcharging o problema" : "Report overcharging or ride issue"}
        </button>
        <div className="row" style={{ gap: 8 }}>
          <button
            className="outline-btn"
            type="button"
            style={{ width: "auto", padding: "0 14px" }}
            onClick={closeModal}
          >
            {fil ? "Isara" : "Cancel"}
          </button>
          <button
            className="crimson-btn grow"
            type="button"
            onClick={() => {
              closeModal();
              clearTripPlan();
            }}
          >
            {fil ? "Tapos na" : "Done"}
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};

export const RouteDetailsModal: React.FC<{ routeId: string }> = ({ routeId }) => {
  const {
    mergedRoutes,
    stops,
    fareReports,
    prefs,
    setHighlightedRouteId,
    clearTripPlan,
    setSelectedStop,
    openSmartRideWizard,
    navigateTab,
    closeModal
  } = useMoryon();

  const route = mergedRoutes.find((r) => r.id === routeId);
  if (!route) return null;

  const fare = latestDriverFare(fareReports, route.id, "all");
  const amt = fare ? applyFareType(fare.fareRegular, prefs.fareType) : null;
  const stopNames = (route.stopIds || []).map((id) => stops.find((s) => s.id === id)?.name || id);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title={route.name} subtitle={`${route.origin || "Marinduque"} → ${route.destination || "Marinduque"} · ${Number(route.distanceKm || 0).toFixed(1)} km`} onClose={closeModal} />
      <div className="row" style={{ gap: 6 }}>
        <span className="route-pill" style={{ background: route.color || "#B3122C" }}>
          {route.code || "MRQ"}
        </span>
        <span className={`mode-badge ${route.mode}`}>{modeLabel(route.mode)}</span>
        <span className={`status-pill ${route.verificationStatus || "verified"}`}>
          {statusLabel(route.verificationStatus || "verified")}
        </span>
      </div>
      <div style={{ borderRadius: 12, background: "var(--surface-2)", padding: "10px 12px" }} className="stack-8">
        <div className="row-between">
          <span className="label-xs">OFFICIAL FARE</span>
          <strong>{amt ? formatPeso(amt) : "Ask operator for official fare"}</strong>
        </div>
        <div className="row-between">
          <span className="label-xs">SCHEDULE</span>
          <span className="body-sm">{route.scheduleNote || "Schedule not yet verified"}</span>
        </div>
        <div className="row-between">
          <span className="label-xs">MUNICIPALITY</span>
          <span className="body-sm">{route.municipality || "Marinduque"}</span>
        </div>
      </div>
      {stopNames.length > 0 && (
        <div className="stack-8">
          <div className="label-xs">STOPS ({stopNames.length})</div>
          <div className="body-sm">
            {stopNames.map((n, i) => (
              <div key={`${n}-${i}`}>
                {i + 1}. {n}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={closeModal}
        >
          Close
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px", borderColor: "var(--primary)", color: "var(--primary)" }}
          onClick={() => {
            const lastCoord =
              route.coords && route.coords.length > 0
                ? route.coords[route.coords.length - 1]
                : null;
            let destObj = null;
            if (lastCoord) {
              const [lng, lat] = lastCoord;
              const built = validateAndBuildDestination({
                id: `route_${route.id}`,
                name: route.destination || route.name,
                municipality: route.municipality || nearestMunicipalityName(lat, lng),
                lat,
                lng,
                sourceKind: "place",
                sourceLabel: `${route.code} · ${route.name}`
              });
              if (built.valid) destObj = built.destination;
            }
            closeModal();
            openSmartRideWizard(destObj, {
              routeId: route.id,
              vehicleType: route.mode === "tricycle" ? "tricycle" : "jeepney"
            });
          }}
        >
          🧭 Live Tracking
        </button>
        <button
          className="crimson-btn grow"
          type="button"
          onClick={() => {
            closeModal();
            clearTripPlan();
            setSelectedStop(null);
            setHighlightedRouteId(route.id);
            navigateTab("map");
          }}
        >
          Highlight Route on Map
        </button>
      </div>
    </ModalSheet>
  );
};

export const PlaceDetailsModal: React.FC<{ place: MarinduquePlace }> = ({ place }) => {
  const {
    originPoint,
    planAndFocusTrip,
    addSavedPlace,
    setCamera,
    setFollowUserLocation,
    setSelectedPlace,
    setActiveModal,
    openSmartRideWizard,
    closeModal
  } = useMoryon();
  const { inspectWeatherAtPoint } = useWeather();

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title={place.name} subtitle={place.address || `${place.municipality}, Marinduque`} onClose={closeModal} />
      <div className="body-sm">
        {place.subCategory} · {place.lat.toFixed(5)}° N, {place.lng.toFixed(5)}° E
      </div>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button
          className="crimson-btn grow"
          type="button"
          onClick={() => {
            closeModal();
            planAndFocusTrip(originPoint, { name: place.name, lat: place.lat, lng: place.lng });
          }}
        >
          Navigate Here
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px", borderColor: "var(--primary)", color: "var(--primary)" }}
          onClick={() => {
            const built = validateAndBuildDestination({
              id: place.id,
              name: place.name,
              municipality: place.municipality || "Boac",
              barangay: place.barangay,
              lat: place.lat,
              lng: place.lng,
              sourceKind: "place",
              placeId: place.id,
              sourceLabel: place.subCategory || "Verified Place"
            });
            closeModal();
            openSmartRideWizard(built.valid ? built.destination : null);
          }}
        >
          🧭 Smart Ride
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          data-testid="place_weather_btn"
          onClick={() => {
            closeModal();
            void inspectWeatherAtPoint(place.lat, place.lng, place.name, true);
          }}
        >
          🌤️ Weather
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={() => {
            setFollowUserLocation(false);
            setSelectedPlace(place);
            setCamera((c) => ({ lat: place.lat, lng: place.lng, zoom: Math.max(c.zoom, 15.2) }));
            closeModal();
          }}
        >
          View
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={() => {
            addSavedPlace({ label: place.name, name: place.address || place.municipality, lat: place.lat, lng: place.lng });
          }}
        >
          ★ Save
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={() => setActiveModal({ type: "place_correction", place })}
        >
          ⚑
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={closeModal}
        >
          Close
        </button>
      </div>
    </ModalSheet>
  );
};
