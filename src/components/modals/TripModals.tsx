import React, { useState } from "react";
import { modeLabel, statusLabel } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { latestDriverFare, nearestStops } from "../../engines/tripPlanner";
import type { GeoPoint, MarinduquePlace } from "../../types/moryon";
import { applyFareType, formatPeso } from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";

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

        <div className="row">
          <button
            className="outline-btn"
            type="button"
            style={{ width: "auto", padding: "0 14px" }}
            onClick={() => startMapPinPicker("destination")}
          >
            📍 Pick on map
          </button>
          <button
            className="crimson-btn"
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
          const fareTxt = !p.hasUnverifiedFare && p.totalFare != null ? formatPeso(p.totalFare) : "Ask driver";
          const statusTxt =
            !p.hasUnverifiedFare && p.totalFare != null ? "Verified fare" : "Fare unavailable · Ask driver";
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

      <div className="row" style={{ gap: 8 }}>
        {waypoints.length < 5 && (
          <button
            className="outline-btn"
            type="button"
            style={{ minHeight: 40 }}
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
          className="crimson-btn"
          type="button"
          style={{ minHeight: 40 }}
          onClick={() => runMultiStopJourney(waypoints)}
        >
          Plan Multi-Stop
        </button>
      </div>

      {multiStopPlan && (
        <>
          <div className="h-divider" />
          <div className="stack-8">
            <div className="row-between">
              <strong style={{ color: "var(--primary)" }}>
                {Math.round(multiStopPlan.totalMinutes)} min · {multiStopPlan.totalDistanceKm.toFixed(1)} km
              </strong>
              <strong>
                {multiStopPlan.totalFare != null && !multiStopPlan.hasUnverifiedFare
                  ? formatPeso(multiStopPlan.totalFare)
                  : "Partial / Ask driver"}
              </strong>
            </div>
            {multiStopPlan.segments.map((sg, i) => (
              <div key={`${sg.fromName}-${sg.toName}-${i}`} className="moryon-card pad-12">
                <div className="title-sm">
                  Leg {i + 1}: {sg.fromName} → {sg.toName}
                </div>
                <div className="body-sm" style={{ color: sg.connected ? "var(--leaf)" : "var(--primary)" }}>
                  {sg.connected && sg.plan
                    ? `${Math.round(sg.plan.totalMinutes)} min · ${
                        sg.plan.totalFare != null ? formatPeso(sg.plan.totalFare) : "Ask driver"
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
  const { userLocation, stops, setSelectedStop, setCamera, setFollowUserLocation, closeModal } = useMoryon();
  const near = nearestStops(userLocation, stops, 6);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Nearby stops" onClose={closeModal} />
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
    </ModalSheet>
  );
};

export const WeatherModal: React.FC = () => {
  const { prefs, weather, closeModal } = useMoryon();
  const fil = prefs.language === "fil";
  const cond = weather.condition || "Marinduque Weather";
  const isRainy = /rain|drizzle|shower|storm/i.test(cond);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title={fil ? "Lagay ng Panahon · Marinduque" : "Marinduque Live Weather"}
        onClose={closeModal}
      />
      <div className="moryon-card pad-14 row" style={{ gap: 12 }}>
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: isRainy
              ? "linear-gradient(135deg,#1F4E79,#3A7CA5)"
              : "linear-gradient(135deg,var(--primary-bright),var(--primary))",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1.5rem"
          }}
        >
          {isRainy ? "🌧️" : "☀️"}
        </div>
        <div className="grow">
          <div className="title-md">
            {weather.tempC !== null ? `${Math.round(weather.tempC)}°C · ${cond}` : cond}
          </div>
          <div className="body-sm">
            Humidity: {weather.humidity ?? "—"}% · Wind:{" "}
            {weather.windKmh !== null ? `${Math.round(weather.windKmh)} km/h` : "—"}
          </div>
        </div>
      </div>
      <div className="moryon-card pad-14" style={{ background: isRainy ? "var(--primary-soft)" : "var(--leaf-soft)" }}>
        <div className="title-sm" style={{ color: isRainy ? "var(--primary)" : "var(--leaf)" }}>
          {isRainy
            ? fil
              ? "Paalala sa Maulang Biyahe"
              : "Rainy Commute Advisory"
            : fil
              ? "Maayos ang Biyahe"
              : "Good Commuting Conditions"}
        </div>
        <p className="body-sm" style={{ color: "var(--ink)", marginTop: 4 }}>
          {isRainy
            ? "Carry rain gear and allow extra boarding time along Boac, Gasan, Mogpog, and Santa Cruz."
            : "Clear conditions for jeepney and tricycle travel across Marinduque and Balanacan Port."}
        </p>
      </div>
    </ModalSheet>
  );
};

export const TripArrivalModal: React.FC = () => {
  const { prefs, activePlan, clearTripPlan, openSubScreen, closeModal } = useMoryon();
  if (!activePlan) return null;
  const fil = prefs.language === "fil";
  const fareLabel = activePlan.totalFare ? formatPeso(activePlan.totalFare) : "Ask driver";

  return (
    <ModalSheet onClose={closeModal}>
      <div className="stack-10" style={{ textAlign: "center" }}>
        <div style={{ fontSize: "2.4rem" }}>✅</div>
        <div className="title-md">{fil ? "Nakarating ka na!" : "You've arrived!"}</div>
        <div className="body-sm">
          {activePlan.fromName} → {activePlan.toName}
          <br />
          {Math.round(activePlan.totalMinutes)} min · {activePlan.totalDistanceKm.toFixed(1)} km · {fareLabel}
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
        <button
          className="crimson-btn"
          type="button"
          onClick={() => {
            closeModal();
            clearTripPlan();
          }}
        >
          {fil ? "Tapos na" : "Done"}
        </button>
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
          <strong>{amt ? formatPeso(amt) : "Ask operator (no unverified fare)"}</strong>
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
      <button
        className="crimson-btn"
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
    closeModal
  } = useMoryon();

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title={place.name} subtitle={place.address || `${place.municipality}, Marinduque`} onClose={closeModal} />
      <div className="body-sm">
        {place.subCategory} · {place.lat.toFixed(5)}° N, {place.lng.toFixed(5)}° E
      </div>
      <div className="row" style={{ gap: 8 }}>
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
      </div>
    </ModalSheet>
  );
};
