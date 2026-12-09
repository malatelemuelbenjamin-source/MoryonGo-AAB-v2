import React from "react";
import { useMoryon } from "../../context/MoryonContext";
import { FARE_UNAVAILABLE_MESSAGE } from "../../services/smartFareEngine";
import type { SmartRideHistoryRecord } from "../../types/smartRide";
import { formatDurationClock, formatPeso } from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";

interface SmartRideCompletionModalProps {
  record: SmartRideHistoryRecord;
}

export const SmartRideCompletionModal: React.FC<SmartRideCompletionModalProps> = ({
  record
}) => {
  const {
    closeModal,
    openSubScreen,
    setReplayedTripId,
    navigateTab,
    setCamera,
    setFollowUserLocation
  } = useMoryon();

  const fare = record.fareCalculation;
  const isArrived = record.completionStatus === "completed";
  const amountStr =
    fare.available && fare.finalFarePhp !== null
      ? fare.finalFarePhp.toFixed(2)
      : null;

  return (
    <ModalSheet onClose={closeModal} maxWidth={460}>
      <ModalHeader
        title={
          isArrived
            ? "You Are Now Arrived!"
            : "Smart Ride Ended"
        }
        subtitle={`${record.tripCode} · ${record.manilaTimestamp}`}
        onClose={closeModal}
      />

      <div className="stack-8">
        {fare.available && amountStr !== null ? (
          <div
            className="moryon-card pad-12 stack-6"
            data-testid="smart_ride_pay_rider_card"
            style={{
              borderWidth: 1.5,
              borderColor: "#059669",
              background: "var(--leaf-soft)",
              textAlign: "center"
            }}
          >
            <div className="label-xs" style={{ color: "var(--leaf)" }}>
              FINAL CALCULATED FARE · APPROVED RULE
            </div>
            <p
              className="title-sm"
              data-testid="smart_ride_arrival_message"
              style={{ color: "var(--ink)", margin: 0, lineHeight: 1.3 }}
            >
              {isArrived
                ? `You are now arrived at your destination (${record.destinationName}). Your fare is:`
                : `Ride ended near ${record.destinationName}. Your fare is:`}
            </p>
            <div
              style={{
                fontSize: "1.55rem",
                fontWeight: 900,
                color: "var(--leaf)",
                lineHeight: 1.1
              }}
            >
              ₱{amountStr}
            </div>
            <div
              data-testid="smart_ride_sukli_reminder"
              style={{
                borderRadius: 10,
                padding: "7px 10px",
                background: "var(--surface)",
                border: "1px solid rgba(5,150,105,0.38)",
                color: "var(--ink)",
                fontSize: "0.78rem",
                fontWeight: 700,
                lineHeight: 1.3
              }}
            >
              💛 Bilangin mo ang iyong sukli bago ka umalis. Ingat sa biyahe!
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              Exact fare from validated smartphone GPS ({record.distanceKm.toFixed(2)} km) · Cash payment notice only
            </div>
          </div>
        ) : (
          <div className="stack-6">
            <div
              className="gps-warning-box"
              data-testid="smart_ride_completion_fare_unavailable"
            >
              <div>
                <strong>
                  {isArrived
                    ? "You are now arrived at your destination. Fare unavailable:"
                    : "Final Fare Unavailable:"}
                </strong>{" "}
                {fare.unavailableReason || FARE_UNAVAILABLE_MESSAGE}
              </div>
            </div>
            <div
              data-testid="smart_ride_sukli_reminder"
              style={{
                borderRadius: 10,
                padding: "7px 10px",
                background: "var(--surface-2)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                fontSize: "0.76rem",
                fontWeight: 700,
                textAlign: "center"
              }}
            >
              💛 Bilangin mo ang iyong sukli bago ka umalis. Ingat sa biyahe!
            </div>
          </div>
        )}

        <div
          className="moryon-card pad-12 stack-8"
          style={{ background: "var(--surface-2)" }}
        >
          <div className="row-between">
            <span className="label-xs">VEHICLE &amp; PASSENGER</span>
            <span className="title-sm">
              {record.vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"} ·{" "}
              {record.passengerType === "discounted"
                ? "Student / Senior / PWD"
                : "Regular"}
              {record.vehicleType === "tricycle"
                ? ` · ${record.tricycleTripType === "special" ? "Special" : "Regular"} (${record.passengerCount} pax)`
                : ""}
            </span>
          </div>
          <div className="row-between">
            <span className="label-xs">ORIGIN</span>
            <span className="body-sm">{record.originName}</span>
          </div>
          <div className="row-between">
            <span className="label-xs">DESTINATION</span>
            <span className="body-sm" style={{ fontWeight: 700 }}>
              {record.destinationName} ({record.destinationMunicipality})
            </span>
          </div>
          <div className="row-between">
            <span className="label-xs">VALIDATED GPS DISTANCE</span>
            <strong>{record.distanceKm.toFixed(2)} km</strong>
          </div>
          <div className="row-between">
            <span className="label-xs">DURATION</span>
            <span>{formatDurationClock(record.durationSec)}</span>
          </div>
          <div className="row-between">
            <span className="label-xs">COMPLETION REASON</span>
            <span className="body-sm">{record.completionReason}</span>
          </div>

          {fare.available && fare.ruleSnapshot && (
            <>
              <div className="h-divider" />
              <div className="row-between">
                <span className="label-xs">BASE FARE</span>
                <span>{fare.baseFarePhp !== null ? formatPeso(fare.baseFarePhp) : "—"}</span>
              </div>
              <div className="row-between">
                <span className="label-xs">DISTANCE FARE</span>
                <span>
                  {fare.distanceFarePhp !== null ? formatPeso(fare.distanceFarePhp) : "—"}
                </span>
              </div>
              {fare.nightSurchargePhp > 0 && (
                <div className="row-between">
                  <span className="label-xs">NIGHT SURCHARGE</span>
                  <span>+{formatPeso(fare.nightSurchargePhp)}</span>
                </div>
              )}
              {fare.extraPassengerFarePhp > 0 && (
                <div className="row-between">
                  <span className="label-xs">EXTRA PASSENGERS</span>
                  <span>+{formatPeso(fare.extraPassengerFarePhp)}</span>
                </div>
              )}
              {fare.discountApplied && (
                <div className="row-between">
                  <span className="label-xs">DISCOUNT (20%)</span>
                  <span style={{ color: "var(--leaf)", fontWeight: 700 }}>
                    −{formatPeso(fare.discountAmountPhp)}
                  </span>
                </div>
              )}
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Rule: {fare.ruleSnapshot.title} (v{fare.ruleSnapshot.version}) ·{" "}
                {fare.ruleSnapshot.sourceReference}
              </div>
            </>
          )}
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {record.sampledPath.length >= 2 && (
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", padding: "0 12px" }}
              onClick={() => {
                setFollowUserLocation(false);
                setReplayedTripId(record.sessionId);
                closeModal();
                navigateTab("map");
                setCamera((c) => ({
                  lat: record.destinationLat,
                  lng: record.destinationLng,
                  zoom: Math.max(c.zoom, 14.8)
                }));
              }}
            >
              🗺️ View Trail
            </button>
          )}
          <button
            type="button"
            className="outline-btn danger"
            style={{ width: "auto", padding: "0 12px" }}
            onClick={() => {
              closeModal();
              openSubScreen("report_ride");
            }}
          >
            ⚠️ Report Issue
          </button>
          <button
            type="button"
            className="crimson-btn grow"
            data-testid="smart_ride_completion_done_btn"
            onClick={closeModal}
          >
            Done
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};
