import React, { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import { FARE_UNAVAILABLE_MESSAGE } from "../../services/smartFareEngine";
import { evaluateSmartRideDirection } from "../../services/smartRideEngine";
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
import { isBundledAndroidWebView } from "../../utils/platform";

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
    prefs,
    camera,
    setCamera,
    setFollowUserLocation,
    showToast
  } = useMoryon();
  const { user: authUser } = useAuth();
  const fil = prefs.language === "fil";

  const [showDetails, setShowDetails] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"end" | "cancel" | null>(
    null
  );

  const isAndroidApk = isBundledAndroidWebView();
  if (!authUser && !isAndroidApk) return null;

  if (
    !smartRideSession &&
    pendingSmartRideCheckpoint &&
    (authUser
      ? pendingSmartRideCheckpoint.ownerUid === authUser.uid
      : isAndroidApk && !pendingSmartRideCheckpoint.ownerUid)
  ) {
    const ck = pendingSmartRideCheckpoint.session;
    return (
      <div
        className="meter-hud-card stack-6"
        data-testid="smart_ride_checkpoint_banner"
        data-map-dismissible="true"
        style={{ marginBottom: 6, borderColor: "#d97706" }}
      >
        <div className="row-between" style={{ gap: 6 }}>
          <div className="label-xs" style={{ color: "#b45309" }}>
            SMART RIDE INTERRUPTED ({ck.tripCode})
          </div>
          <button
            type="button"
            className="card-close-btn"
            aria-label="Close interrupted ride"
            title="Dismiss"
            onClick={discardInterruptedSmartRide}
          >
            ✕
          </button>
        </div>
        <div className="body-sm">
          <strong>Your ride tracking was interrupted.</strong>{" "}
          {ck.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"} to{" "}
          {ck.destination.name} · {(ck.distanceMeters / 1000).toFixed(2)} km ·{" "}
          {formatDurationClock(ck.elapsedSec)}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
            onClick={discardInterruptedSmartRide}
          >
            Cancel Ride
          </button>
          <button
            type="button"
            className="crimson-btn grow"
            style={{ minHeight: 32, background: "#0d9488" }}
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
      : typeof s.speedKmh === "number" && s.speedKmh < 1
        ? "Stationary"
        : "Direction unavailable";
  const lastPoint = s.points.length > 0 ? s.points[s.points.length - 1] : null;
  const directionGuidance = s.displayLocation
    ? evaluateSmartRideDirection({
        userLat: s.displayLocation.lat,
        userLng: s.displayLocation.lng,
        destLat: s.destination.lat,
        destLng: s.destination.lng,
        travelHeadingDeg: s.heading,
        speedKmh: s.speedKmh
      })
    : null;
  const dirColor =
    directionGuidance?.alignment === "on_course"
      ? "#059669"
      : directionGuidance?.alignment === "moving_away"
        ? "#dc2626"
        : directionGuidance?.alignment === "stationary"
          ? "var(--ink-soft)"
          : "#d97706";

  const centerOnRide = () => {
    const targetLat = s.displayLocation?.lat ?? s.originLat;
    const targetLng = s.displayLocation?.lng ?? s.originLng;
    if (targetLat === null || targetLng === null) {
      showToast(
        fil
          ? "Kinukuha pa ang totoong GPS coordinate ng phone mo…"
          : "Waiting for your phone's real GPS coordinates…"
      );
      return;
    }
    window.dispatchEvent(
      new CustomEvent("moryongo:flyto", {
        detail: { lat: targetLat, lng: targetLng, zoom: Math.max(camera.zoom, 15.4) }
      })
    );
    setCamera((c) => ({ lat: targetLat, lng: targetLng, zoom: Math.max(c.zoom, 15.4) }));
    if (s.displayLocation) setFollowUserLocation(true);
  };

  if (minimized && !s.arrival.needsManualConfirmation && !confirmAction) {
    return (
      <div
        className="meter-hud-card row-between"
        data-testid="smart_ride_live_hud"
        style={{
          marginBottom: 6,
          padding: "7px 10px",
          gap: 6,
          borderColor: s.arrival.insideGeofence ? "#059669" : "var(--primary)"
        }}
      >
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 5, flexWrap: "nowrap" }}>
            <span className={`status-pill ${meta.pillClass}`} style={{ flexShrink: 0 }}>
              {s.vehicleType === "jeepney" ? "🚌" : "🛺"} LIVE
            </span>
            <span
              className="title-sm"
              style={{
                fontSize: "0.78rem",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }}
            >
              {(s.distanceMeters / 1000).toFixed(2)} km ·{" "}
              {est.available && est.finalFarePhp !== null
                ? formatPeso(est.finalFarePhp)
                : "Fare N/A"}{" "}
              · {formatDurationClock(s.elapsedSec)}
            </span>
          </div>
        </div>
        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
          <button
            type="button"
            className="card-close-btn"
            aria-label="Expand Smart Ride panel"
            title="Expand"
            onClick={() => setMinimized(false)}
          >
            ▴
          </button>
          <button
            type="button"
            className="card-close-btn"
            aria-label="Cancel Smart Ride"
            title="Cancel ride"
            onClick={() => {
              setMinimized(false);
              setConfirmAction("cancel");
            }}
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="meter-hud-card stack-6"
      data-testid="smart_ride_live_hud"
      style={{
        marginBottom: 6,
        borderColor: s.arrival.insideGeofence ? "#059669" : "var(--primary)"
      }}
    >
      <div className="card-sticky-head row-between" style={{ gap: 4 }}>
        <div className="row" style={{ gap: 4, flexWrap: "wrap", minWidth: 0 }}>
          <span className={`status-pill ${meta.pillClass}`}>{meta.label}</span>
          <span className={`mode-badge ${s.vehicleType}`}>
            {s.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
          </span>
          <span className={`gps-quality-badge ${accInfo.tier}`}>
            {accInfo.meters !== null
              ? `${accInfo.formattedMeters}`
              : "Acquiring"}
          </span>
        </div>
        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
          <button
            type="button"
            className="card-close-btn"
            aria-label="Minimize Smart Ride panel"
            title="Minimize"
            onClick={() => setMinimized(true)}
          >
            −
          </button>
          <button
            type="button"
            className="card-close-btn"
            aria-label="Cancel Smart Ride"
            title="Cancel ride"
            onClick={() => setConfirmAction("cancel")}
          >
            ✕
          </button>
        </div>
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
          <div className="body-sm" style={{ fontSize: "0.7rem" }}>
            {s.destination.municipality} ·{" "}
            {s.arrival.distanceToDestinationM !== null
              ? `${Math.round(s.arrival.distanceToDestinationM)} m to destination (${s.arrival.geofenceRadiusM} m)`
              : `Geofence ${s.arrival.geofenceRadiusM} m`}
          </div>
        </div>
        <button
          type="button"
          className="outline-btn"
          style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.7rem" }}
          onClick={centerOnRide}
        >
          ◎ Map
        </button>
      </div>

      <div className="meter-hud-metrics">
        <div className="meter-metric-box">
          <div className="label-xs">DISTANCE</div>
          <div className="meter-metric-val">
            {(s.distanceMeters / 1000).toFixed(2)} km
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">EST. FARE</div>
          <div
            className="meter-metric-val teal"
            style={!est.available ? { fontSize: "0.72rem", color: "#b45309" } : undefined}
          >
            {est.available && est.finalFarePhp !== null
              ? formatPeso(est.finalFarePhp)
              : "Unavailable"}
          </div>
        </div>
        <div className="meter-metric-box">
          <div className="label-xs">DURATION</div>
          <div className="meter-metric-val" data-testid="smart_ride_hud_duration">
            {formatDurationClock(s.elapsedSec)}
          </div>
        </div>
      </div>

      <div className="gps-meta-grid">
        <span className="gps-meta-pill" data-testid="smart_ride_hud_speed">
          {typeof s.speedKmh === "number" ? `${s.speedKmh.toFixed(1)} km/h` : "Speed unavailable"}
        </span>
        <span className="gps-meta-pill" data-testid="smart_ride_hud_direction">
          {headingDisplay}
        </span>
        <span className="gps-meta-pill" data-testid="smart_ride_hud_path_coords">
          {s.points.length} {s.points.length === 1 ? "pt" : "pts"}
        </span>
      </div>

      {directionGuidance && (
        <div
          className="row-between"
          data-testid="smart_ride_hud_guidance"
          style={{
            borderRadius: 10,
            padding: "5px 9px",
            fontSize: "0.73rem",
            fontWeight: 700,
            background:
              directionGuidance.alignment === "moving_away"
                ? "rgba(220,38,38,0.1)"
                : directionGuidance.alignment === "on_course"
                  ? "rgba(5,150,105,0.1)"
                  : "var(--surface-2)",
            border: `1px solid ${
              directionGuidance.alignment === "moving_away"
                ? "rgba(220,38,38,0.45)"
                : directionGuidance.alignment === "on_course"
                  ? "rgba(5,150,105,0.4)"
                  : "var(--line)"
            }`,
            color: dirColor,
            gap: 8
          }}
        >
          <div className="row" style={{ gap: 7, minWidth: 0 }}>
            <span
              aria-hidden="true"
              style={{
                width: 22,
                height: 22,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--surface)",
                border: `1.5px solid ${dirColor}`,
                flexShrink: 0,
                transform: `rotate(${directionGuidance.arrowRotationDeg}deg)`,
                transition: "transform 220ms ease"
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
              </svg>
            </span>
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {fil ? directionGuidance.labelFil : directionGuidance.labelEn}
            </span>
          </div>
          <span style={{ fontSize: "0.68rem", opacity: 0.9, flexShrink: 0 }}>
            {fil ? "Dest:" : "To B:"} {directionGuidance.destCompass} {directionGuidance.bearingToDestDeg}°
          </span>
        </div>
      )}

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
            <span className="label-xs">START POINT (ORIGIN)</span>
            <span>
              {s.originLat !== null && s.originLng !== null
                ? formatCoordPair(s.originLat, s.originLng, 5)
                : "Locks on 1st real GPS…"}
            </span>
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
        <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
          <button
            type="button"
            className="outline-btn grow"
            style={{ minHeight: 32, padding: "0 8px", fontSize: "0.76rem" }}
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? "Hide Details" : "Details"}
          </button>
          <button
            type="button"
            className="outline-btn danger"
            style={{ width: "auto", minHeight: 32, padding: "0 9px", fontSize: "0.76rem" }}
            onClick={() => setConfirmAction("cancel")}
          >
            Cancel
          </button>
          <button
            type="button"
            className="crimson-btn"
            style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.76rem" }}
            onClick={() => setConfirmAction("end")}
          >
            End Ride
          </button>
        </div>
      )}
    </div>
  );
};
