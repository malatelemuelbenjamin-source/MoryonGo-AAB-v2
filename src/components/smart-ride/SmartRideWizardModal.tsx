import React, { useMemo, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import {
  FARE_UNAVAILABLE_MESSAGE,
  SmartFareEngine,
  formatManilaTimestamp
} from "../../services/smartFareEngine";
import {
  estimatePreviewDistanceKm,
  validateAndBuildDestination
} from "../../services/smartRideEngine";
import {
  formatMatrixPeso,
  searchActiveFareRecords
} from "../../services/tricycleFareMatrixService";
import type { SearchHit } from "../../types/moryon";
import type {
  SmartRideDestination,
  SmartRidePassengerType,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../../types/smartRide";
import { computeTripOptions } from "../../engines/tripPlanner";
import {
  formatCoordPair,
  formatPeso,
  isWithinMarinduqueBounds,
  nearestMunicipalityName,
  parseCoordinateQuery,
  searchAllMarinduque
} from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";

interface SmartRideWizardModalProps {
  initialDestination?: SmartRideDestination | null;
  initialRouteId?: string | null;
  initialVehicleType?: SmartRideVehicleType;
}

type WizardStep = "destination" | "vehicle" | "confirm_fare";

export const SmartRideWizardModal: React.FC<SmartRideWizardModalProps> = ({
  initialDestination = null,
  initialRouteId = null,
  initialVehicleType
}) => {
  const {
    closeModal,
    prefs,
    originPoint,
    userLiveTelemetry,
    mergedPlaces,
    stops,
    municipalities,
    buildings,
    envFeatures,
    settlements,
    cellStreets,
    savedPlaces,
    mergedRoutes,
    fareReports,
    activeTricycleFareZones,
    tricycleFareRecords,
    smartFareRules,
    startMapPinPicker,
    startSmartRideSession
  } = useMoryon();

  const [step, setStep] = useState<WizardStep>(
    initialDestination ? "vehicle" : "destination"
  );
  const [destQuery, setDestQuery] = useState(initialDestination?.name || "");
  const [destination, setDestination] = useState<SmartRideDestination | null>(
    initialDestination
  );
  const [destError, setDestError] = useState<string | null>(null);

  const [vehicleType, setVehicleType] = useState<SmartRideVehicleType>(
    initialVehicleType === "tricycle" ? "tricycle" : "jeepney"
  );
  const [passengerType, setPassengerType] = useState<SmartRidePassengerType>(
    prefs.fareType === "discounted" ? "discounted" : "regular"
  );
  const [tricycleTripType, setTricycleTripType] =
    useState<SmartRideTricycleTripType>("regular");
  const [passengerCount, setPassengerCount] = useState<number>(1);
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    initialVehicleType === "tricycle" ? "" : initialRouteId || ""
  );
  const [selectedStageId, setSelectedStageId] = useState<string>("");
  const [boardingNote, setBoardingNote] = useState<string | null>(null);

  const originLat = userLiveTelemetry.hasRealFix
    ? userLiveTelemetry.displayLocation?.lat ?? originPoint.lat
    : originPoint.lat;
  const originLng = userLiveTelemetry.hasRealFix
    ? userLiveTelemetry.displayLocation?.lng ?? originPoint.lng
    : originPoint.lng;
  const originLabel = userLiveTelemetry.hasRealFix
    ? userLiveTelemetry.areaContext?.label || "Current Smartphone GPS"
    : originPoint.name || "Boac, Marinduque (GPS Pending)";

  const fareHits = useMemo<SearchHit[]>(() => {
    const q = destQuery.trim();
    if (!q) return [];
    return searchActiveFareRecords(
      tricycleFareRecords,
      activeTricycleFareZones,
      q,
      10
    ).map(({ record, zone, matchedSublocation, score }) => {
      const lat = matchedSublocation
        ? matchedSublocation.latitude
        : record.locationVerified && typeof record.latitude === "number"
          ? record.latitude
          : undefined;
      const lng = matchedSublocation
        ? matchedSublocation.longitude
        : record.locationVerified && typeof record.longitude === "number"
          ? record.longitude
          : undefined;
      return {
        kind: "fare",
        id: `sr_fare_${record.id}${matchedSublocation ? `_${matchedSublocation.id}` : ""}`,
        title: matchedSublocation
          ? `${matchedSublocation.name} · ${record.destination}`
          : record.destination,
        subtitle: `${zone.name} · REG ${formatMatrixPeso(record.regularFare)} · DISC ${formatMatrixPeso(record.discountedFare)}`,
        icon: "🛺",
        lat,
        lng,
        fareRecordId: record.id,
        fareZoneId: zone.id,
        fareZoneName: zone.name,
        regularFare: record.regularFare,
        discountedFare: record.discountedFare,
        municipality: zone.municipality || "Boac",
        sourceLabel: formatMatrixPeso(record.regularFare),
        isVerifiedCoord: typeof lat === "number" && typeof lng === "number",
        score
      };
    });
  }, [destQuery, tricycleFareRecords, activeTricycleFareZones]);

  const searchHits = useMemo<SearchHit[]>(() => {
    const q = destQuery.trim();
    if (!q) return [];
    const base = searchAllMarinduque({
      query: q,
      mergedPlaces,
      stops,
      municipalities,
      buildings,
      envFeatures,
      settlements,
      streets: cellStreets,
      savedPlaces
    });
    return [...fareHits, ...base]
      .filter(
        (h) =>
          h.kind !== "category" &&
          typeof h.lat === "number" &&
          typeof h.lng === "number" &&
          Number.isFinite(h.lat) &&
          Number.isFinite(h.lng)
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  }, [
    destQuery,
    fareHits,
    mergedPlaces,
    stops,
    municipalities,
    buildings,
    envFeatures,
    settlements,
    cellStreets,
    savedPlaces
  ]);

  const selectDestinationHit = (h: SearchHit) => {
    if (typeof h.lat !== "number" || typeof h.lng !== "number") {
      setDestError("This item has no verified GPS coordinates yet. Try another result or pick a pin on the map.");
      return;
    }
    const sourceKind: SmartRideDestination["sourceKind"] =
      h.kind === "fare"
        ? "fare_record"
        : h.kind === "barangay" || h.kind === "subdivision"
          ? "barangay"
          : h.kind === "municipality"
            ? "municipality"
            : h.kind === "stop"
              ? "stop"
              : h.kind === "coordinate"
                ? "coordinates"
                : h.kind === "place"
                  ? "place"
                  : "search";
    const built = validateAndBuildDestination({
      id: h.id,
      name: h.title,
      municipality: h.municipality || "Boac",
      barangay: h.barangay,
      lat: h.lat,
      lng: h.lng,
      sourceKind,
      sourceLabel: h.sourceLabel || h.subtitle,
      placeId: h.place?.id,
      stopId: h.stop?.id,
      fareRecordId: h.fareRecordId,
      fareZoneId: h.fareZoneId
    });
    if (!built.valid) {
      setDestError(built.error);
      return;
    }
    setDestError(null);
    setDestination(built.destination);
    setDestQuery(built.destination.name);
  };

  const applyManualCoordInput = () => {
    const parsed = parseCoordinateQuery(destQuery);
    if (!parsed) {
      setDestError('Enter valid coordinates like "13.4483, 121.8418" or choose a search result.');
      return;
    }
    if (!isWithinMarinduqueBounds(parsed.lat, parsed.lng, 0.08)) {
      setDestError("Those GPS coordinates are outside Marinduque province.");
      return;
    }
    const built = validateAndBuildDestination({
      name: `Pin (${formatCoordPair(parsed.lat, parsed.lng, 4)})`,
      municipality: nearestMunicipalityName(parsed.lat, parsed.lng),
      lat: parsed.lat,
      lng: parsed.lng,
      sourceKind: "coordinates",
      sourceLabel: "Direct GPS Coordinates",
      adjustedByUser: true
    });
    if (!built.valid) {
      setDestError(built.error);
      return;
    }
    setDestError(null);
    setDestination(built.destination);
  };

  const jeepneyRoutes = useMemo(
    () => mergedRoutes.filter((r) => r.mode === "jeepney"),
    [mergedRoutes]
  );

  const selectedRoute = useMemo(
    () => jeepneyRoutes.find((r) => r.id === selectedRouteId) || null,
    [jeepneyRoutes, selectedRouteId]
  );

  // Available stages if an approved active in-date Jeepney stage rule applies
  const availableStages = useMemo(() => {
    if (vehicleType !== "jeepney" || !destination) return [];
    const matching = smartFareRules.filter(
      (r) =>
        r.vehicleType === "jeepney" &&
        r.status === "approved" &&
        r.isActive &&
        r.calculationType === "stage_matrix" &&
        (r.municipality === "All" ||
          r.municipality.toLowerCase() === destination.municipality.toLowerCase()) &&
        (!selectedRouteId || !r.routeId || r.routeId === selectedRouteId)
    );
    return matching.flatMap((r) => r.stages || []);
  }, [vehicleType, destination, smartFareRules, selectedRouteId]);

  const proposedRoutePlan = useMemo(() => {
    if (!destination) return null;
    try {
      const planned = computeTripOptions({
        fromPt: { name: originLabel, lat: originLat, lng: originLng },
        toPt: { name: destination.name, lat: destination.lat, lng: destination.lng },
        stops,
        routes: mergedRoutes,
        fareReports,
        fareType: passengerType,
        preferredMode: vehicleType === "jeepney" ? "jeepney" : "all",
        routePreference: prefs.routePreference
      });
      return planned.activePlan;
    } catch {
      return null;
    }
  }, [
    destination,
    originLabel,
    originLat,
    originLng,
    stops,
    mergedRoutes,
    fareReports,
    passengerType,
    vehicleType,
    prefs.routePreference
  ]);

  const previewDistanceKm = useMemo(() => {
    if (!destination) return 0;
    return estimatePreviewDistanceKm({
      originLat,
      originLng,
      destinationLat: destination.lat,
      destinationLng: destination.lng,
      plannedDistanceKm: proposedRoutePlan?.totalDistanceKm ?? null
    });
  }, [destination, originLat, originLng, proposedRoutePlan]);

  const farePreview = useMemo(() => {
    if (!destination) return null;
    return SmartFareEngine.calculateFare({
      vehicleType,
      municipality: destination.municipality,
      distanceKm: previewDistanceKm,
      passengerType,
      tricycleTripType,
      passengerCount,
      routeId: selectedRouteId || null,
      selectedStageId: selectedStageId || null,
      originName: originLabel,
      destinationName: destination.name,
      originLat,
      originLng,
      destinationLat: destination.lat,
      destinationLng: destination.lng,
      destinationFareRecordId: destination.fareRecordId || null,
      destinationFareZoneId: destination.fareZoneId || null,
      rules: smartFareRules,
      tricycleFareZones: activeTricycleFareZones,
      tricycleFareRecords,
      isEstimated: true
    });
  }, [
    destination,
    vehicleType,
    previewDistanceKm,
    passengerType,
    tricycleTripType,
    passengerCount,
    selectedRouteId,
    selectedStageId,
    originLabel,
    originLat,
    originLng,
    smartFareRules,
    activeTricycleFareZones,
    tricycleFareRecords
  ]);

  const handleConfirmBoarding = (confirmedVehicle: SmartRideVehicleType) => {
    if (!destination) return;
    if (confirmedVehicle !== vehicleType) {
      setBoardingNote(
        `Vehicle mismatch: You selected ${vehicleType === "jeepney" ? "Jeepney" : "Tricycle"} in Step 2. Go Back to switch vehicle type or tap the matching confirmation.`
      );
      return;
    }
    setBoardingNote(null);
    const res = startSmartRideSession({
      destination,
      vehicleType,
      passengerType,
      tricycleTripType,
      passengerCount,
      selectedRouteId: vehicleType === "jeepney" ? selectedRouteId || null : null,
      selectedRouteName: vehicleType === "jeepney" ? selectedRoute?.name || null : null,
      selectedStageId: vehicleType === "jeepney" ? selectedStageId || null : null,
      originLabel,
      originLat: userLiveTelemetry.hasRealFix ? originLat : null,
      originLng: userLiveTelemetry.hasRealFix ? originLng : null,
      estimatedRouteDistanceKm: previewDistanceKm
    });
    if (!res.ok) {
      setBoardingNote(res.error || "Unable to start Smart Ride Tracking.");
    }
  };

  return (
    <ModalSheet onClose={closeModal} maxWidth={540}>
      <ModalHeader
        title="SMART RIDE TRACKING"
        subtitle="Passenger Smartphone GPS · Automatic Distance, Arrival & Approved Fare"
        onClose={closeModal}
      />

      <div className="row" style={{ gap: 6 }}>
        {(
          [
            ["destination", "1. Destination"],
            ["vehicle", "2. Vehicle"],
            ["confirm_fare", "3. Fare & Board"]
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            className={`filter-chip grow${step === k ? " active" : ""}`}
            disabled={
              (k === "vehicle" && !destination) ||
              (k === "confirm_fare" && !destination)
            }
            onClick={() => setStep(k)}
          >
            {lbl}
          </button>
        ))}
      </div>

      {step === "destination" && (
        <div className="stack-10">
          <div
            className="moryon-card pad-12 stack-4"
            style={{ background: "var(--surface-2)" }}
          >
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              STARTING POINT (PASSENGER PHONE)
            </div>
            <div className="title-sm">{originLabel}</div>
            <div className="body-sm">
              {userLiveTelemetry.hasRealFix
                ? `Live GPS fix ready (${formatCoordPair(originLat, originLng, 4)})`
                : `Fallback origin (${formatCoordPair(originLat, originLng, 4)}) — live GPS starts upon boarding`}
            </div>
          </div>

          <div className="stack-6">
            <label className="label-xs" htmlFor="smart_ride_dest_input">
              DESTINATION (ALL 6 MARINDUQUE MUNICIPALITIES &amp; 218 BARANGAYS)
            </label>
            <div className="row" style={{ gap: 6 }}>
              <input
                id="smart_ride_dest_input"
                data-testid="smart_ride_dest_input"
                className="field-input grow"
                type="search"
                placeholder="Search barangay, landmark, stop, fare zone, or lat, lng"
                value={destQuery}
                onChange={(e) => {
                  setDestQuery(e.target.value);
                  setDestError(null);
                }}
              />
              {parseCoordinateQuery(destQuery) && (
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", padding: "0 12px" }}
                  onClick={applyManualCoordInput}
                >
                  Use GPS
                </button>
              )}
            </div>
            {destError && (
              <div className="gps-warning-box danger">{destError}</div>
            )}
          </div>

          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="outline-btn"
              data-testid="smart_ride_pick_map_btn"
              style={{ width: "auto", padding: "0 12px", minHeight: 38 }}
              onClick={() => startMapPinPicker("smart_ride_destination", destination)}
            >
              📍 Pick / Adjust Pin on Map
            </button>
          </div>

          {!destQuery.trim() && (
            <div className="stack-6">
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                QUICK SELECT MUNICIPALITY
              </div>
              <div className="chip-wrap">
                {MUNI_CENTERS.map(([mName, mLat, mLng]) => (
                  <button
                    key={mName}
                    type="button"
                    className="filter-chip"
                    onClick={() => {
                      const built = validateAndBuildDestination({
                        id: `muni_${mName.toLowerCase()}`,
                        name: `${mName} Town Center`,
                        municipality: mName,
                        lat: mLat,
                        lng: mLng,
                        sourceKind: "municipality",
                        sourceLabel: "Municipality Center"
                      });
                      if (built.valid && built.destination) {
                        setDestination(built.destination);
                        setDestQuery(built.destination.name);
                        setDestError(null);
                      }
                    }}
                  >
                    🏛️ {mName}
                  </button>
                ))}
              </div>
            </div>
          )}

          {destQuery.trim() !== "" && searchHits.length > 0 && (
            <div
              className="stack-4"
              style={{
                maxHeight: 210,
                overflowY: "auto",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: 6,
                background: "var(--surface)"
              }}
            >
              {searchHits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`search-hit compact${destination?.id === h.id ? " active" : ""}`}
                  onClick={() => selectDestinationHit(h)}
                >
                  <span className="search-hit-icon">{h.icon || "📍"}</span>
                  <div className="grow" style={{ minWidth: 0, textAlign: "left" }}>
                    <div
                      className="title-sm"
                      style={{
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {h.title}
                    </div>
                    <div className="body-sm" style={{ fontSize: "0.72rem" }}>
                      {h.municipality || "Marinduque"} · {h.subtitle}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {destination && (
            <div
              className="moryon-card pad-12 stack-8"
              style={{
                borderColor: destination.isBroadArea
                  ? "#d97706"
                  : "var(--primary)",
                background: "var(--surface-2)"
              }}
            >
              <div className="row-between" style={{ gap: 6 }}>
                <div className="grow">
                  <div className="label-xs" style={{ color: "var(--primary)" }}>
                    SELECTED DESTINATION · {destination.municipality.toUpperCase()}
                  </div>
                  <div className="title-sm">{destination.name}</div>
                  <div className="body-sm">
                    {formatCoordPair(destination.lat, destination.lng, 5)} · Geofence{" "}
                    {destination.geofenceRadiusM} m · Est.{" "}
                    {previewDistanceKm.toFixed(2)} km
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {destination.adjustedByUser && (
                    <span className="status-pill verified">PIN REFINED</span>
                  )}
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                    onClick={() => startMapPinPicker("smart_ride_destination", destination)}
                  >
                    🗺️ Review Pin
                  </button>
                </div>
              </div>

              {proposedRoutePlan && proposedRoutePlan.legs.length > 0 && (
                <div
                  className="body-sm"
                  style={{
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    padding: "6px 9px"
                  }}
                >
                  <strong>Proposed Route Preview:</strong>{" "}
                  {proposedRoutePlan.legs
                    .map((l) =>
                      l.type === "ride"
                        ? `${l.routeCode || l.mode || "Ride"} (${l.fromName} → ${l.toName})`
                        : `Walk to ${l.toName}`
                    )
                    .join(" · ")}{" "}
                  · ~{proposedRoutePlan.totalDistanceKm.toFixed(2)} km (
                  {Math.round(proposedRoutePlan.totalMinutes)} min)
                </div>
              )}

              {destination.isBroadArea && (
                <div className="gps-warning-box" style={{ marginTop: 2 }}>
                  <div className="grow">
                    <strong>This covers a broad area</strong> — adjust pin for exact
                    stop/destination so arrival detection triggers right where you drop off.
                  </div>
                  <button
                    type="button"
                    className="outline-btn"
                    style={{
                      width: "auto",
                      minHeight: 30,
                      padding: "0 10px",
                      fontSize: "0.72rem"
                    }}
                    onClick={() =>
                      startMapPinPicker("smart_ride_destination", destination)
                    }
                  >
                    Adjust Pin
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="outline-btn"
              onClick={closeModal}
            >
              Cancel
            </button>
            <button
              type="button"
              className="crimson-btn grow"
              data-testid="smart_ride_next_vehicle_btn"
              disabled={!destination}
              onClick={() => setStep("vehicle")}
            >
              Next: Select Vehicle →
            </button>
          </div>
        </div>
      )}

      {step === "vehicle" && destination && (
        <div className="stack-12">
          <div
            className="moryon-card pad-12 row-between"
            style={{ background: "var(--surface-2)" }}
          >
            <div className="grow">
              <div className="label-xs">DESTINATION</div>
              <div className="title-sm">
                {destination.name} ({destination.municipality})
              </div>
              <div className="body-sm">
                Estimated distance: {previewDistanceKm.toFixed(2)} km
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
              onClick={() => setStep("destination")}
            >
              Change
            </button>
          </div>

          <div className="stack-6">
            <div className="label-xs">SELECT VEHICLE TYPE (PASSENGER RIDE)</div>
            <div className="row" style={{ gap: 10 }}>
              <button
                type="button"
                data-testid="smart_ride_vehicle_jeepney"
                className="moryon-card pad-14 grow stack-4"
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  borderWidth: 2,
                  borderColor:
                    vehicleType === "jeepney" ? "var(--primary)" : "var(--line)",
                  background:
                    vehicleType === "jeepney"
                      ? "var(--primary-soft)"
                      : "var(--surface)"
                }}
                onClick={() => {
                  setVehicleType("jeepney");
                  setSelectedStageId("");
                }}
              >
                <div style={{ fontSize: "1.5rem" }}>🚌</div>
                <div className="title-sm">Jeepney</div>
                <div className="body-sm" style={{ fontSize: "0.75rem" }}>
                  Approved distance or stage matrix rule
                </div>
              </button>

              <button
                type="button"
                data-testid="smart_ride_vehicle_tricycle"
                className="moryon-card pad-14 grow stack-4"
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  borderWidth: 2,
                  borderColor:
                    vehicleType === "tricycle" ? "var(--primary)" : "var(--line)",
                  background:
                    vehicleType === "tricycle"
                      ? "var(--primary-soft)"
                      : "var(--surface)"
                }}
                onClick={() => {
                  setVehicleType("tricycle");
                  setSelectedRouteId("");
                  setSelectedStageId("");
                }}
              >
                <div style={{ fontSize: "1.5rem" }}>🛺</div>
                <div className="title-sm">Tricycle</div>
                <div className="body-sm" style={{ fontSize: "0.75rem" }}>
                  Approved rule or verified zone matrix
                </div>
              </button>
            </div>
          </div>

          <div className="stack-6">
            <div className="label-xs">PASSENGER FARE CLASSIFICATION</div>
            <div className="pref-pill-group">
              <button
                type="button"
                className={`pref-pill${passengerType === "regular" ? " active" : ""}`}
                onClick={() => setPassengerType("regular")}
              >
                Regular
              </button>
              <button
                type="button"
                className={`pref-pill${passengerType === "discounted" ? " active" : ""}`}
                onClick={() => setPassengerType("discounted")}
              >
                Student / Senior / PWD (20% Off)
              </button>
            </div>
          </div>

          {vehicleType === "jeepney" && (
            <div className="stack-8">
              <div className="stack-4">
                <label className="label-xs" htmlFor="smart_ride_route_sel">
                  JEEPNEY ROUTE (OPTIONAL)
                </label>
                <select
                  id="smart_ride_route_sel"
                  className="field-input"
                  value={selectedRouteId}
                  onChange={(e) => {
                    setSelectedRouteId(e.target.value);
                    setSelectedStageId("");
                  }}
                >
                  <option value="">General Jeepney Fare Rule (Auto-match)</option>
                  {jeepneyRoutes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} · {r.name}
                    </option>
                  ))}
                </select>
              </div>

              {availableStages.length > 0 && (
                <div className="stack-4">
                  <label className="label-xs" htmlFor="smart_ride_stage_sel">
                    APPROVED FARE STAGE (OPTIONAL)
                  </label>
                  <select
                    id="smart_ride_stage_sel"
                    className="field-input"
                    value={selectedStageId}
                    onChange={(e) => setSelectedStageId(e.target.value)}
                  >
                    <option value="">Calculate automatically from GPS distance</option>
                    {availableStages.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.originStopName} → {st.destinationStopName} ({formatPeso(st.regularFare)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {vehicleType === "tricycle" && (
            <div className="row" style={{ gap: 10 }}>
              <div className="stack-4 grow">
                <div className="label-xs">TRICYCLE TRIP TYPE</div>
                <div className="pref-pill-group">
                  <button
                    type="button"
                    className={`pref-pill${tricycleTripType === "regular" ? " active" : ""}`}
                    onClick={() => setTricycleTripType("regular")}
                  >
                    Regular
                  </button>
                  <button
                    type="button"
                    className={`pref-pill${tricycleTripType === "special" ? " active" : ""}`}
                    onClick={() => setTricycleTripType("special")}
                  >
                    Special Trip
                  </button>
                </div>
              </div>
              <div className="stack-4" style={{ width: 110 }}>
                <label className="label-xs" htmlFor="smart_ride_pax_count">
                  PASSENGERS
                </label>
                <select
                  id="smart_ride_pax_count"
                  className="field-input"
                  value={passengerCount}
                  onChange={(e) => setPassengerCount(Number(e.target.value) || 1)}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} pax
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", padding: "0 10px" }}
              onClick={() => setStep("destination")}
            >
              ← Back
            </button>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", padding: "0 10px" }}
              onClick={closeModal}
            >
              Cancel
            </button>
            <button
              type="button"
              className="crimson-btn grow"
              data-testid="smart_ride_next_fare_btn"
              onClick={() => setStep("confirm_fare")}
            >
              Review Fare →
            </button>
          </div>
        </div>
      )}

      {step === "confirm_fare" && destination && farePreview && (
        <div className="stack-10">
          <div
            className="moryon-card pad-12 stack-6"
            style={{ background: "var(--surface-2)" }}
          >
            <div className="row-between">
              <span className={`mode-badge ${vehicleType}`}>
                {vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
              </span>
              <span className="label-xs">
                {passengerType === "discounted"
                  ? "Student / Senior / PWD"
                  : "Regular Passenger"}
                {vehicleType === "tricycle"
                  ? ` · ${tricycleTripType === "special" ? "Special" : "Regular"} Trip (${passengerCount} pax)`
                  : ""}
              </span>
            </div>
            <div className="title-sm">
              {originLabel} → {destination.name}
            </div>
            <div className="body-sm">
              {destination.municipality}, Marinduque · Est. route distance{" "}
              {previewDistanceKm.toFixed(2)} km
            </div>
          </div>

          <div
            className="moryon-card pad-14 stack-8"
            style={{
              borderColor: farePreview.available ? "#0d9488" : "#d97706"
            }}
          >
            <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="label-xs" style={{ color: farePreview.available ? "#0d9488" : "#b45309" }}>
                {farePreview.available
                  ? "ESTIMATED FARE PREVIEW"
                  : "APPROVED FARE UNAVAILABLE"}
              </span>
              {farePreview.ruleSnapshot && (
                <span className="status-pill verified">
                  v{farePreview.ruleSnapshot.version} · APPROVED
                </span>
              )}
            </div>

            {farePreview.available && farePreview.finalFarePhp !== null ? (
              <>
                <div className="row-between">
                  <div>
                    <div
                      style={{
                        fontSize: "1.35rem",
                        fontWeight: 800,
                        color: "#0d9488",
                        lineHeight: 1.15
                      }}
                    >
                      {formatPeso(farePreview.finalFarePhp)}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      ESTIMATED FARE · {farePreview.fareBasisLabel}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }} className="body-sm">
                    {farePreview.discountApplied && (
                      <div style={{ color: "var(--leaf)", fontWeight: 700 }}>
                        −{formatPeso(farePreview.discountAmountPhp)} (20% Off)
                      </div>
                    )}
                    {farePreview.ruleSnapshot?.sourceReference && (
                      <div className="label-xs">
                        Ref: {farePreview.ruleSnapshot.sourceReference}
                      </div>
                    )}
                  </div>
                </div>
                <div
                  className="body-sm"
                  style={{
                    background: "var(--surface-2)",
                    borderRadius: 10,
                    padding: "8px 10px"
                  }}
                >
                  <strong>Estimated vs. Final Fare:</strong> This preview uses straight-line
                  estimate ({previewDistanceKm.toFixed(2)} km). Your{" "}
                  <strong>FINAL CALCULATED FARE</strong> will be computed upon arrival using
                  actual validated smartphone GPS distance and the locked approved rule snapshot
                  ({formatManilaTimestamp(farePreview.calculatedAtMs)}).
                </div>
              </>
            ) : (
              <div className="gps-warning-box" data-testid="smart_ride_fare_unavailable_notice">
                <div>
                  <strong>Fare Not Available:</strong>{" "}
                  {farePreview.unavailableReason || FARE_UNAVAILABLE_MESSAGE}
                  <div className="label-xs" style={{ marginTop: 4 }}>
                    Smart Ride can still track your GPS route and arrival, but will never
                    display unapproved or estimated prices.
                  </div>
                </div>
              </div>
            )}
          </div>

          <div
            className="moryon-card pad-12 stack-4"
            style={{ background: "var(--surface-2)" }}
          >
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              LOCATION PERMISSION &amp; PRIVACY NOTICE
            </div>
            <div className="body-sm">
              Location access is used solely to calculate your traveled GPS distance and detect
              arrival at your selected destination. Only your smartphone supplies GPS data
              (driver/rider GPS is not required). Tracking starts after boarding + vehicle
              movement, stops automatically on arrival, manual end, or cancellation, and you may
              cancel anytime below.
            </div>
          </div>

          <div
            className="moryon-card pad-12 stack-6"
            style={{
              borderColor: "var(--primary)",
              background: "var(--primary-soft)"
            }}
          >
            <div className="title-sm" style={{ color: "var(--primary)" }}>
              Are you already inside the vehicle?
            </div>
            <div className="body-sm">
              Confirm the vehicle matching your selection (
              <strong>{vehicleType === "jeepney" ? "Jeepney" : "Tricycle"}</strong>). Distance
              begins counting once real movement is detected.
            </div>
            {boardingNote && (
              <div className="gps-warning-box danger" data-testid="smart_ride_boarding_mismatch_warn">
                {boardingNote}
              </div>
            )}
            <div className="stack-6" style={{ marginTop: 4 }}>
              <button
                type="button"
                className={vehicleType === "jeepney" ? "crimson-btn" : "outline-btn"}
                data-testid={
                  vehicleType === "jeepney"
                    ? "smart_ride_confirm_boarding_btn"
                    : "smart_ride_confirm_jeepney_mismatch_btn"
                }
                onClick={() => handleConfirmBoarding("jeepney")}
              >
                Yes, I&apos;m riding a Jeepney.
              </button>
              <button
                type="button"
                className={vehicleType === "tricycle" ? "crimson-btn" : "outline-btn"}
                data-testid={
                  vehicleType === "tricycle"
                    ? "smart_ride_confirm_boarding_btn"
                    : "smart_ride_confirm_tricycle_mismatch_btn"
                }
                onClick={() => handleConfirmBoarding("tricycle")}
              >
                Yes, I&apos;m riding a Tricycle.
              </button>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", padding: "0 12px" }}
                  onClick={() => setStep("vehicle")}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  className="outline-btn grow"
                  data-testid="smart_ride_not_yet_btn"
                  onClick={closeModal}
                >
                  Not yet · Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ModalSheet>
  );
};
