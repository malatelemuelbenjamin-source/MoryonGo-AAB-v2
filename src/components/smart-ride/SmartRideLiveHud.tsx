import React, { useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { FARE_UNAVAILABLE_MESSAGE } from "../../services/smartFareEngine";
import type { SmartRideSessionStatus } from "../../types/smartRide";
import {
  formatCoordPair,
  formatDurationClock,
  formatPeso
} from "../../utils/geoMath";
import {
  calculateLocationAccuracy,
  formatCompassDirection
} from "../../utils/gpsEngine";

function compassArrowFor(dir: string | null): string {
  switch (dir) {
    case "N":
      return "↑";
    case "NE":
      return "↗";
    case "E":
      return "→";
    case "SE":
      return "↘";
    case "S":
      return "↓";
    case "SW":
      return "↙";
    case "W":
      return "←";
    case "NW":
      return "↖";
    default:
      return "🧭";
  }
}

function statusMeta(status: SmartRideSessionStatus): {
  label: string;
  pillClass: string;
} {
  switch (status) {
    case "waiting_for_movement":
      return { label: "WAITING FOR VEHICLE MOVEMENT", pillClass: "stale" };
    case "tracking_active":
      return { label: "RIDE TRACKING ACTIVE", pillClass: "active" };
    case "gps_interrupted":
      return { label: "GPS INTERRUPTED", pillClass: "stale" };
    case "gps_unavailable":
      return { label: "GPS UNAVAILABLE", pillClass: "rejected" };
    case "arrival_candidate":
      return { label: "ARRIVING · VERIFYING STOP", pillClass: "active" };
    case "arrival_unconfirmed":
      return { label: "CONFIRM ARRIVAL", pillClass: "stale" };
    default:
      return { label: status.toUpperCase(), pillClass: "draft" };
  }
}

export const SmartRideLiveHud: React.FC = () => {
  const {
    smartRideSession,
    pendingSmartRideCheckpoint,
    resumeInterruptedSmartRide,
    discardInterruptedSmartRide,
    confirmSmartRideArrivalManually,
    dismissSmartRideArrivalPrompt,
    endSmartRideManually,
    cancelSmartRide,
    openDeviceLocationSettings,
    camera,
    setCamera,
    setFollowUserLocation
  } = useMoryon();

  const [showDetails, setShowDetails] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"end" | "cancel" | null>(
    null
  );

  if (!smartRideSession && pendingSmartRideCheckpoint) {
    const ck = pendingSmartRideCheckpoint.session;
    return (
      <div
        className="meter-hud-card stack-8"
        data-testid="smart_ride_checkpoint_banner"
        style={{ marginBottom: 8, borderColor: "#d97706" }}
      >
        <div className="label-xs" style={{ color: "#b45309" }}>
          SMART RIDE INTERRUPTED ({ck.tripCode})
        </div>
        <div className="body-sm">
          <strong>Your ride tracking was interrupted. Reconnecting to GPS...</strong>
          <br />
          {ck.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"} to{" "}
          {ck.destination.name} · {(ck.distanceMeters / 1000).toFixed(2)} km ·{" "}
          {formatDurationClock(ck.elapsedSec)}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 34, padding: "0 12px" }}
            onClick={discardInterruptedSmartRide}
          >
            Close Interrupted Ride
          </button>
          <button
            type="button"
            className="crimson-btn grow"
            style={{ minHeight: 34, background: "#0d9488" }}
            onClick={resumeInterruptedSmartRide}
          >
            Reconnect &amp; Resume
          </button>
        </div>
      </div>
    );
  }

  if (!smartRideSession) return null;

  const s = smartRideSession;
  const meta = statusMeta(s.status);
  const accInfo = calculateLocationAccuracy(s.accuracyM);
  const est = s.estimatedFareResult;
  const providerOff = s.gpsProviderEnabled === false;
  const permDenied = s.permissionState === "denied";
  const compassDir = formatCompassDirection(s.heading);
  const headingDisplay =
    compassDir && typeof s.heading === "number"
      ? `${compassArrowFor(compassDir)} ${compassDir} (${Math.round(s.heading)}°)`
      : s.points.length > 0
        ? "Stationary"
        : "Waiting…";
  const lastPoint = s.points.length > 0 ? s.points[s.points.length - 1] : null;

  const centerOnRide = () => {
    const targetLat = s.displayLocation?.lat ?? s.destination.lat;
    const targetLng = s.displayLocation?.lng ?? s.destination.lng;
    window.dispatchEvent(
      new CustomEvent("moryongo:flyto", {
        detail: { lat: targetLat, lng: targetLng, zoom: Math.max(camera.zoom, 15.4) }
      })
    );
    setCamera((c) => ({ lat: targetLat, lng: targetLng, zoom: Math.max(c.zoom, 15.4) }));
    if (s.displayLocation) setFollowUserLocation(true);
  };

  return (
    <div
      className="meter-hud-card stack-8"
      data-testid="smart_ride_live_hud"
      style={{
        marginBottom: 8,
        borderColor: s.arrival.insideGeofence ? "#059669" : "var(--primary)"
      }}
    >
      <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className={`status-pill ${meta.pillClass}`}>{meta.label}</span>
          <span className={`mode-badge ${s.vehicleType}`}>
            {s.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
          </span>
          <span className={`gps-quality-badge ${accInfo.tier}`}>
            {accInfo.meters !== null
              ? `${accInfo.formattedMeters} · ${accInfo.label}`
              : "Acquiring GPS"}
          </span>
        </div>
        <span className="body-sm" style={{ fontWeight: 800 }}>
          {formatDurationClock(s.elapsedSec)}
        </span>
      </div>

      <div className="row-between" style={{ gap: 6 }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <div
            className="title-sm"
            style={{
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis"
            }}
          >
            {s.originLabel} → {s.destination.name}
          </div>
          <div className="body-sm" style={{ fontSize: "0.74rem" }}>
            {s.destination.municipality} ·{" "}
            {s.arrival.distanceToDestinationM !== null
              ? `${Math.round(s.arrival.distanceToDestinationM)} m to destination geofence (${s.arrival.geofenceRadiusM} m)`
              : `Geofence radius ${s.arrival.geofenceRadiusM} m`}
          </div>
        </div>
        <button
          type="button"
          className="outline-btn"
          style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
          onClick={centerOnRide}
        >
          ◎ Map
        </button>
      </div>

      <div className="meter-hud-metrics">
        <div className="meter-metric-box">
          <div className="label-xs">GPS DISTANCE</div>
          <div className="meter-metric-val">
            {(s.distanceMeters / 1000).toFixed(2)} km
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">ESTIMATED FARE</div>
          <div
            className="meter-metric-val teal"
            style={!est.available ? { fontSize: "0.76rem", color: "#b45309" } : undefined}
          >
            {est.available && est.finalFarePhp !== null
              ? formatPeso(est.finalFarePhp)
              : "Unavailable"}
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">TRIP DURATION</div>
          <div className="meter-metric-val" data-testid="smart_ride_hud_duration">
            {formatDurationClock(s.elapsedSec)}
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">SPEED</div>
          <div className="meter-metric-val" data-testid="smart_ride_hud_speed">
            {typeof s.speedKmh === "number" ? `${s.speedKmh.toFixed(1)} km/h` : "0.0 km/h"}
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">DIRECTION</div>
          <div
            className="meter-metric-val"
            data-testid="smart_ride_hud_direction"
            style={{ fontSize: "0.86rem" }}
          >
            {headingDisplay}
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">PATH COORDS</div>
          <div
            className="meter-metric-val"
            data-testid="smart_ride_hud_path_coords"
            style={{ fontSize: "0.86rem" }}
          >
            {s.points.length} {s.points.length === 1 ? "pt" : "pts"}
          </div>
        </div>
      </div>

      {s.arrival.needsManualConfirmation && (
        <div
          className="moryon-card pad-12 stack-8"
          data-testid="smart_ride_manual_arrival_prompt"
          style={{
            borderColor: "#059669",
            background: "var(--leaf-soft)"
          }}
        >
          <div className="title-sm" style={{ color: "var(--leaf)" }}>
            Have you arrived at your destination?
          </div>
          <div className="body-sm">
            You are near <strong>{s.destination.name}</strong> (GPS accuracy{" "}
            {s.accuracyM !== null ? `±${Math.round(s.accuracyM)} m` : "weak"}).
            Confirm arrival to finalize your fare, or continue tracking.
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="outline-btn"
              onClick={dismissSmartRideArrivalPrompt}
            >
              No, continue tracking.
            </button>
            <button
              type="button"
              className="crimson-btn grow"
              style={{ background: "#059669" }}
              onClick={confirmSmartRideArrivalManually}
            >
              Yes, I have arrived.
            </button>
          </div>
        </div>
      )}

      {(providerOff || permDenied || s.status === "gps_unavailable" || s.status === "gps_interrupted" || s.qualityWarning) && (
        <div
          className={`gps-warning-box${
            providerOff || permDenied || s.status === "gps_unavailable"
              ? " danger"
              : ""
          }`}
        >
          <div className="grow">
            {permDenied
              ? "Location permission denied. Enable device location permission for MoryonGo to resume distance tracking."
              : providerOff
                ? "Device GPS services appear turned off. Turn on High-Accuracy Location in device settings."
                : s.error || s.qualityWarning || "GPS signal temporarily interrupted."}
          </div>
          {(permDenied || providerOff) && (
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={openDeviceLocationSettings}
            >
              GPS Settings
            </button>
          )}
        </div>
      )}

      {showDetails && (
        <div
          className="stack-6"
          style={{
            borderRadius: 12,
            background: "var(--surface-2)",
            border: "1px solid var(--line)",
            padding: "8px 10px",
            fontSize: "0.74rem"
          }}
        >
          <div className="row-between">
            <span className="label-xs">TRIP CODE</span>
            <strong>{s.tripCode}</strong>
          </div>
          <div className="row-between">
            <span className="label-xs">PASSENGER GPS</span>
            <span>
              {s.displayLocation
                ? formatCoordPair(s.displayLocation.lat, s.displayLocation.lng, 5)
                : "Acquiring…"}
            </span>
          </div>
          <div className="row-between">
            <span className="label-xs">PATH RECORDED</span>
            <span>
              {s.points.length} coords
              {lastPoint ? ` · last ${formatCoordPair(lastPoint.lat, lastPoint.lng, 4)}` : ""}
            </span>
          </div>
          <div className="row-between">
            <span className="label-xs">MOVEMENT DIRECTION</span>
            <span>{headingDisplay}</span>
          </div>
          <div className="row-between">
            <span className="label-xs">TRIP DURATION / AVG SPEED</span>
            <span>
              {formatDurationClock(s.elapsedSec)}
              {typeof s.avgSpeedKmh === "number" ? ` · avg ${s.avgSpeedKmh.toFixed(1)} km/h` : ""}
            </span>
          </div>
          <div className="row-between">
            <span className="label-xs">DESTINATION PIN</span>
            <span>{formatCoordPair(s.destination.lat, s.destination.lng, 5)}</span>
          </div>
          <div className="row-between">
            <span className="label-xs">FARE ENGINE</span>
            <span>
              {est.available
                ? `${est.fareBasisLabel} (v${est.ruleSnapshot?.version ?? "?"})`
                : FARE_UNAVAILABLE_MESSAGE}
            </span>
          </div>
          <div className="row-between">
            <span className="label-xs">QUALITY TELEMETRY</span>
            <span>
              {s.acceptedCount} fixes · {s.driftSuppressedCount} drift ·{" "}
              {s.rejectedJumpCount} jumps · {s.gapCount} gaps
            </span>
          </div>
          {s.arrival.insideGeofence && (
            <div className="row-between">
              <span className="label-xs">ARRIVAL DWELL</span>
              <span>
                {s.arrival.dwellSeconds}s inside geofence (
                {s.arrival.stoppedOrLowSpeed ? "low speed / stopped" : "moving"})
              </span>
            </div>
          )}
        </div>
      )}

      {confirmAction ? (
        <div
          className="row-between"
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: "8px 10px",
            gap: 8
          }}
        >
          <span className="body-sm" style={{ fontWeight: 700 }}>
            {confirmAction === "end"
              ? "End ride and compute final fare now?"
              : "Cancel this Smart Ride session?"}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
              onClick={() => setConfirmAction(null)}
            >
              Back
            </button>
            <button
              type="button"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 12px" }}
              onClick={() => {
                const action = confirmAction;
                setConfirmAction(null);
                if (action === "end") endSmartRideManually();
                else cancelSmartRide();
              }}
            >
              Confirm
            </button>
          </div>
        </div>
      ) : (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="outline-btn grow"
            style={{ minHeight: 36 }}
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? "Hide Details" : "View Trip Details"}
          </button>
          <button
            type="button"
            className="outline-btn danger"
            style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
            onClick={() => setConfirmAction("cancel")}
          >
            Cancel Ride
          </button>
          <button
            type="button"
            className="crimson-btn"
            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
            onClick={() => setConfirmAction("end")}
          >
            End Ride Manually
          </button>
        </div>
      )}
    </div>
  );
};
