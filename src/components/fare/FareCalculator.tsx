import React, { useMemo, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import {
  FARE_UNAVAILABLE_MESSAGE,
  SmartFareEngine,
  formatManilaTimestamp
} from "../../services/smartFareEngine";
import {
  type FareCalculatorDistanceSource,
  resolveFareCalculatorDistanceKm,
  validateAndBuildDestination
} from "../../services/smartRideEngine";
import { formatMatrixPeso } from "../../services/tricycleFareMatrixService";
import type {
  SmartRidePassengerType,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../../types/smartRide";
import { formatPeso, nearestMunicipalityName } from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";

interface FareCalculatorProps {
  mode?: "modal" | "panel";
  initialRouteId?: string | null;
}

const CUSTOM_ROUTE_VALUE = "__custom_gps__";
const ACTIVE_PLAN_ROUTE_VALUE = "__active_plan__";

export const FareCalculator: React.FC<FareCalculatorProps> = ({
  mode = "panel",
  initialRouteId = null
}) => {
  const {
    closeModal,
    activePlan,
    destinationPoint,
    originPoint,
    highlightedRouteId,
    mergedRoutes,
    stops,
    userLiveTelemetry,
    smartRideSession,
    smartFareRules,
    activeTricycleFareZones,
    tricycleFareRecords,
    prefs,
    locateUserOnMap,
    openSmartRideWizard,
    openSubScreen,
    addRideLog
  } = useMoryon();

  const initialPlanLeg = useMemo(
    () => activePlan?.legs.find((l) => l.type === "ride" && l.routeId) || null,
    [activePlan]
  );

  const defaultRouteChoice = useMemo(() => {
    if (initialRouteId) return initialRouteId;
    if (smartRideSession?.selectedRouteId) return smartRideSession.selectedRouteId;
    if (activePlan) return ACTIVE_PLAN_ROUTE_VALUE;
    if (highlightedRouteId) return highlightedRouteId;
    if (initialPlanLeg?.routeId) return initialPlanLeg.routeId;
    return mergedRoutes.find((r) => r.mode === "jeepney")?.id || CUSTOM_ROUTE_VALUE;
  }, [
    initialRouteId,
    smartRideSession?.selectedRouteId,
    activePlan,
    highlightedRouteId,
    initialPlanLeg?.routeId,
    mergedRoutes
  ]);

  const initialRouteObj = useMemo(() => {
    if (defaultRouteChoice === ACTIVE_PLAN_ROUTE_VALUE) {
      return initialPlanLeg?.routeId
        ? mergedRoutes.find((r) => r.id === initialPlanLeg.routeId) || null
        : null;
    }
    return mergedRoutes.find((r) => r.id === defaultRouteChoice) || null;
  }, [defaultRouteChoice, initialPlanLeg?.routeId, mergedRoutes]);

  const [routeChoice, setRouteChoice] = useState<string>(defaultRouteChoice);
  const [vehicleType, setVehicleType] = useState<SmartRideVehicleType>(() => {
    if (smartRideSession) return smartRideSession.vehicleType;
    if (initialRouteObj?.mode === "tricycle") return "tricycle";
    if (activePlan?.primaryMode === "tricycle") return "tricycle";
    return "jeepney";
  });
  const [passengerType, setPassengerType] = useState<SmartRidePassengerType>(
    smartRideSession?.passengerType ||
      (prefs.fareType === "discounted" ? "discounted" : "regular")
  );
  const [tricycleTripType, setTricycleTripType] = useState<SmartRideTricycleTripType>(
    smartRideSession?.tricycleTripType || "regular"
  );
  const [passengerCount, setPassengerCount] = useState<number>(
    smartRideSession?.passengerCount || 1
  );
  const [selectedStageId, setSelectedStageId] = useState<string>(
    smartRideSession?.selectedStageId || ""
  );
  const [selectedTrikeZoneId, setSelectedTrikeZoneId] = useState<string>(
    smartRideSession?.destination.fareZoneId || ""
  );
  const [selectedTrikeRecordId, setSelectedTrikeRecordId] = useState<string>(
    smartRideSession?.destination.fareRecordId || ""
  );
  const [municipality, setMunicipality] = useState<string>(() => {
    if (smartRideSession?.destination.municipality) {
      return smartRideSession.destination.municipality;
    }
    if (destinationPoint) {
      return nearestMunicipalityName(destinationPoint.lat, destinationPoint.lng);
    }
    return "Boac";
  });

  const hasLiveGpsSource = Boolean(smartRideSession || userLiveTelemetry.hasRealFix);
  const [distanceSource, setDistanceSource] = useState<FareCalculatorDistanceSource>(() =>
    hasLiveGpsSource ? "live_gps" : "route_choice"
  );
  const [manualDistanceKm, setManualDistanceKm] = useState<string>(() =>
    smartRideSession
      ? (smartRideSession.distanceMeters / 1000).toFixed(2)
      : activePlan?.totalDistanceKm
        ? activePlan.totalDistanceKm.toFixed(2)
        : initialRouteObj?.distanceKm
          ? initialRouteObj.distanceKm.toFixed(2)
          : ""
  );

  const selectedRouteObj = useMemo(() => {
    if (routeChoice === ACTIVE_PLAN_ROUTE_VALUE) {
      return initialPlanLeg?.routeId
        ? mergedRoutes.find((r) => r.id === initialPlanLeg.routeId) || null
        : null;
    }
    if (routeChoice === CUSTOM_ROUTE_VALUE) return null;
    return mergedRoutes.find((r) => r.id === routeChoice) || null;
  }, [routeChoice, initialPlanLeg?.routeId, mergedRoutes]);

  // Resolve target coordinate for real-time GPS distance to destination
  const targetCoord = useMemo<{
    name: string;
    lat: number;
    lng: number;
    municipality: string;
  } | null>(() => {
    if (vehicleType === "tricycle" && selectedTrikeRecordId) {
      const rec = tricycleFareRecords.find((r) => r.id === selectedTrikeRecordId);
      if (rec && rec.locationVerified && typeof rec.latitude === "number" && typeof rec.longitude === "number") {
        const z = activeTricycleFareZones.find((zn) => zn.id === rec.zoneId);
        return {
          name: rec.destination,
          lat: rec.latitude,
          lng: rec.longitude,
          municipality: z?.municipality || "Boac"
        };
      }
    }
    if (routeChoice === ACTIVE_PLAN_ROUTE_VALUE && destinationPoint) {
      return {
        name: destinationPoint.name,
        lat: destinationPoint.lat,
        lng: destinationPoint.lng,
        municipality: nearestMunicipalityName(destinationPoint.lat, destinationPoint.lng)
      };
    }
    if (smartRideSession && routeChoice === smartRideSession.selectedRouteId) {
      return {
        name: smartRideSession.destination.name,
        lat: smartRideSession.destination.lat,
        lng: smartRideSession.destination.lng,
        municipality: smartRideSession.destination.municipality
      };
    }
    if (selectedRouteObj) {
      const stopIds = selectedRouteObj.stopIds || [];
      const endStopId = stopIds[stopIds.length - 1];
      const endStop = stops.find((s) => s.id === endStopId);
      if (endStop) {
        return {
          name: endStop.name,
          lat: endStop.lat,
          lng: endStop.lng,
          municipality: nearestMunicipalityName(endStop.lat, endStop.lng)
        };
      }
      const coords = selectedRouteObj.coords || [];
      if (coords.length > 0) {
        const [lng, lat] = coords[coords.length - 1];
        return {
          name: selectedRouteObj.destination || selectedRouteObj.name,
          lat,
          lng,
          municipality: nearestMunicipalityName(lat, lng)
        };
      }
    }
    if (destinationPoint) {
      return {
        name: destinationPoint.name,
        lat: destinationPoint.lat,
        lng: destinationPoint.lng,
        municipality: nearestMunicipalityName(destinationPoint.lat, destinationPoint.lng)
      };
    }
    return null;
  }, [
    vehicleType,
    selectedTrikeRecordId,
    tricycleFareRecords,
    activeTricycleFareZones,
    routeChoice,
    destinationPoint,
    smartRideSession,
    selectedRouteObj,
    stops
  ]);

  const effectiveMunicipality = targetCoord?.municipality || municipality;

  const zoneRecords = useMemo(() => {
    if (!selectedTrikeZoneId) return [];
    return tricycleFareRecords.filter((r) => r.zoneId === selectedTrikeZoneId);
  }, [tricycleFareRecords, selectedTrikeZoneId]);

  const availableStages = useMemo(() => {
    if (vehicleType !== "jeepney") return [];
    const rId = selectedRouteObj?.id || null;
    return smartFareRules
      .filter(
        (r) =>
          r.vehicleType === "jeepney" &&
          r.status === "approved" &&
          r.isActive &&
          r.calculationType === "stage_matrix" &&
          (r.municipality === "All" ||
            r.municipality.toLowerCase() === effectiveMunicipality.toLowerCase()) &&
          (!rId || !r.routeId || r.routeId === rId)
      )
      .flatMap((r) => r.stages || []);
  }, [vehicleType, selectedRouteObj?.id, smartFareRules, effectiveMunicipality]);

  const distanceResolution = useMemo(() => {
    const activePlanKm =
      routeChoice === ACTIVE_PLAN_ROUTE_VALUE && activePlan
        ? activePlan.totalDistanceKm
        : null;
    const selectedRouteKm =
      typeof selectedRouteObj?.distanceKm === "number" ? selectedRouteObj.distanceKm : null;

    return resolveFareCalculatorDistanceKm({
      sourceMode: distanceSource,
      smartRideDistanceMeters: smartRideSession?.distanceMeters ?? null,
      liveGpsTraveledMeters: userLiveTelemetry.distanceMeters,
      liveGpsLat: userLiveTelemetry.hasRealFix ? userLiveTelemetry.displayLocation?.lat ?? null : null,
      liveGpsLng: userLiveTelemetry.hasRealFix ? userLiveTelemetry.displayLocation?.lng ?? null : null,
      targetLat: targetCoord?.lat ?? null,
      targetLng: targetCoord?.lng ?? null,
      activePlanDistanceKm: activePlanKm,
      selectedRouteDistanceKm: selectedRouteKm,
      manualDistanceKm: Number(manualDistanceKm)
    });
  }, [
    routeChoice,
    activePlan,
    selectedRouteObj?.distanceKm,
    distanceSource,
    smartRideSession?.distanceMeters,
    userLiveTelemetry.distanceMeters,
    userLiveTelemetry.hasRealFix,
    userLiveTelemetry.displayLocation?.lat,
    userLiveTelemetry.displayLocation?.lng,
    targetCoord?.lat,
    targetCoord?.lng,
    manualDistanceKm
  ]);

  const originCoord = useMemo<{
    name: string;
    lat: number | null;
    lng: number | null;
  }>(() => {
    if (smartRideSession) {
      return {
        name: smartRideSession.originLabel,
        lat: smartRideSession.originLat,
        lng: smartRideSession.originLng
      };
    }
    if (userLiveTelemetry.hasRealFix) {
      const gpsLat =
        userLiveTelemetry.rawLocation?.latitude ??
        userLiveTelemetry.displayLocation?.lat ??
        null;
      const gpsLng =
        userLiveTelemetry.rawLocation?.longitude ??
        userLiveTelemetry.displayLocation?.lng ??
        null;
      return {
        name: userLiveTelemetry.areaContext?.label || "Live Phone GPS",
        lat: gpsLat,
        lng: gpsLng
      };
    }
    if (routeChoice === ACTIVE_PLAN_ROUTE_VALUE && activePlan) {
      const firstCoord = activePlan.geometry?.[0];
      return {
        name: activePlan.fromName,
        lat: originPoint.name === activePlan.fromName ? originPoint.lat : firstCoord ? firstCoord[1] : null,
        lng: originPoint.name === activePlan.fromName ? originPoint.lng : firstCoord ? firstCoord[0] : null
      };
    }
    if (selectedRouteObj) {
      const startStopId = (selectedRouteObj.stopIds || [])[0];
      const startStop = startStopId ? stops.find((s) => s.id === startStopId) : null;
      const firstCoord = selectedRouteObj.coords?.[0];
      return {
        name: startStop?.name || selectedRouteObj.origin || selectedRouteObj.name,
        lat: startStop?.lat ?? (firstCoord ? firstCoord[1] : null),
        lng: startStop?.lng ?? (firstCoord ? firstCoord[0] : null)
      };
    }
    return {
      name: distanceSource === "manual" ? `${effectiveMunicipality} Manual Entry` : "Awaiting Live GPS",
      lat: null,
      lng: null
    };
  }, [
    smartRideSession,
    userLiveTelemetry.hasRealFix,
    userLiveTelemetry.rawLocation?.latitude,
    userLiveTelemetry.rawLocation?.longitude,
    userLiveTelemetry.displayLocation?.lat,
    userLiveTelemetry.displayLocation?.lng,
    userLiveTelemetry.areaContext?.label,
    routeChoice,
    activePlan,
    originPoint.name,
    originPoint.lat,
    originPoint.lng,
    selectedRouteObj,
    stops,
    distanceSource,
    effectiveMunicipality
  ]);

  const fareEstimate = useMemo(() => {
    const destName =
      targetCoord?.name ||
      selectedRouteObj?.destination ||
      selectedRouteObj?.name ||
      `${effectiveMunicipality} Destination`;

    return SmartFareEngine.calculateFare({
      vehicleType,
      municipality: effectiveMunicipality,
      distanceKm: distanceResolution.distanceKm,
      passengerType,
      tricycleTripType,
      passengerCount,
      routeId: vehicleType === "jeepney" ? selectedRouteObj?.id || null : null,
      selectedStageId: vehicleType === "jeepney" ? selectedStageId || null : null,
      originName: originCoord.name,
      destinationName: destName,
      originLat: originCoord.lat,
      originLng: originCoord.lng,
      destinationLat: targetCoord?.lat ?? null,
      destinationLng: targetCoord?.lng ?? null,
      destinationFareRecordId:
        vehicleType === "tricycle" && selectedTrikeRecordId ? selectedTrikeRecordId : null,
      destinationFareZoneId:
        vehicleType === "tricycle" && selectedTrikeZoneId ? selectedTrikeZoneId : null,
      rules: smartFareRules,
      tricycleFareZones: activeTricycleFareZones,
      tricycleFareRecords,
      isEstimated: true
    });
  }, [
    originCoord.name,
    originCoord.lat,
    originCoord.lng,
    targetCoord,
    selectedRouteObj,
    effectiveMunicipality,
    vehicleType,
    distanceResolution.distanceKm,
    passengerType,
    tricycleTripType,
    passengerCount,
    selectedStageId,
    selectedTrikeRecordId,
    selectedTrikeZoneId,
    smartFareRules,
    activeTricycleFareZones,
    tricycleFareRecords
  ]);

  const handleRouteChange = (nextVal: string) => {
    setRouteChoice(nextVal);
    setSelectedStageId("");
    if (nextVal === ACTIVE_PLAN_ROUTE_VALUE && activePlan) {
      if (activePlan.primaryMode === "jeepney" || activePlan.primaryMode === "tricycle") {
        setVehicleType(activePlan.primaryMode);
      }
      if (distanceSource === "manual") {
        setManualDistanceKm(activePlan.totalDistanceKm.toFixed(2));
      }
      return;
    }
    const r = mergedRoutes.find((rt) => rt.id === nextVal);
    if (r) {
      if (r.mode === "jeepney" || r.mode === "tricycle") {
        setVehicleType(r.mode);
      }
      if (typeof r.distanceKm === "number" && r.distanceKm > 0) {
        setManualDistanceKm(r.distanceKm.toFixed(2));
      }
    }
  };

  const handleLaunchSmartRide = () => {
    let destObj = null;
    if (targetCoord) {
      const built = validateAndBuildDestination({
        name: targetCoord.name,
        municipality: targetCoord.municipality,
        lat: targetCoord.lat,
        lng: targetCoord.lng,
        sourceKind: selectedTrikeRecordId ? "fare_record" : "place",
        fareRecordId: selectedTrikeRecordId || undefined,
        fareZoneId: selectedTrikeZoneId || undefined
      });
      if (built.valid) destObj = built.destination;
    }
    openSmartRideWizard(destObj, {
      routeId: selectedRouteObj?.id || null,
      vehicleType
    });
  };

  const handleSaveEstimateToRideLogs = () => {
    const originName = originCoord.name;
    const destName =
      targetCoord?.name ||
      selectedRouteObj?.destination ||
      selectedRouteObj?.name ||
      `${effectiveMunicipality} Destination`;
    const routeName =
      selectedRouteObj?.name ||
      (routeChoice === ACTIVE_PLAN_ROUTE_VALUE && activePlan
        ? `${activePlan.fromName} → ${activePlan.toName}`
        : `${originName} → ${destName}`);

    addRideLog({
      source: "fare_calculator",
      vehicleType,
      passengerType,
      tricycleTripType: vehicleType === "tricycle" ? tricycleTripType : undefined,
      passengerCount: vehicleType === "tricycle" ? passengerCount : 1,
      originName,
      originLat: originCoord.lat,
      originLng: originCoord.lng,
      destinationName: destName,
      destinationMunicipality: effectiveMunicipality,
      destinationLat: targetCoord?.lat ?? null,
      destinationLng: targetCoord?.lng ?? null,
      routeId: selectedRouteObj?.id ?? null,
      routeCode: selectedRouteObj?.code ?? null,
      routeName,
      distanceKm: distanceResolution.distanceKm,
      durationSec: smartRideSession?.elapsedSec ?? 0,
      farePhp: fareEstimate.available ? fareEstimate.finalFarePhp : null,
      fareStatus: fareEstimate.available ? "approved_estimate" : "unavailable",
      fareBasisLabel: fareEstimate.fareBasisLabel,
      baseFarePhp: fareEstimate.baseFarePhp,
      distanceFarePhp: fareEstimate.distanceFarePhp,
      nightSurchargePhp: fareEstimate.nightSurchargePhp,
      extraPassengerFarePhp: fareEstimate.extraPassengerFarePhp,
      discountAmountPhp: fareEstimate.discountAmountPhp,
      discountApplied: fareEstimate.discountApplied,
      ruleTitle: fareEstimate.ruleSnapshot?.title ?? null,
      ruleVersion: fareEstimate.ruleSnapshot?.version ?? null,
      sourceReference: fareEstimate.ruleSnapshot?.sourceReference ?? null,
      completionStatus: "logged",
      notes: `Logged from Fare Calculator (${distanceResolution.sourceLabel})`
    });
  };

  const body = (
    <div className="stack-10" data-testid="fare_calculator_component">
      <div
        className="moryon-card pad-12 stack-8"
        style={{ background: "var(--surface-2)" }}
      >
        <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
          <div className="label-xs" style={{ color: "var(--primary)" }}>
            APPROVED FARE ENGINE · LIVE GPS &amp; ROUTE ESTIMATOR
          </div>
          {userLiveTelemetry.hasRealFix ? (
            <span className="gps-quality-badge good">
              GPS Live{" "}
              {userLiveTelemetry.accuracyM !== null
                ? `±${Math.round(userLiveTelemetry.accuracyM)}m`
                : ""}
            </span>
          ) : (
            <button
              type="button"
              className="outline-btn"
              data-testid="fare_calc_enable_gps_btn"
              style={{ width: "auto", minHeight: 28, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={() => locateUserOnMap({ openSmartRide: true })}
            >
              📡 Start Live GPS
            </button>
          )}
        </div>

        <div className="stack-4">
          <label className="label-xs" htmlFor="fare_calc_route_select">
            CURRENT ROUTE CHOICE
          </label>
          <select
            id="fare_calc_route_select"
            data-testid="fare_calc_route_select"
            className="field-input"
            value={routeChoice}
            onChange={(e) => handleRouteChange(e.target.value)}
          >
            {activePlan && (
              <option value={ACTIVE_PLAN_ROUTE_VALUE}>
                ★ Active Route: {activePlan.fromName} → {activePlan.toName} (
                {activePlan.totalDistanceKm.toFixed(1)} km)
              </option>
            )}
            <option value={CUSTOM_ROUTE_VALUE}>
              Custom / GPS Distance Only ({effectiveMunicipality})
            </option>
            {mergedRoutes
              .filter((r) => r.mode === "jeepney" || r.mode === "tricycle")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} · {r.name} ({Number(r.distanceKm || 0).toFixed(1)} km)
                </option>
              ))}
          </select>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <div className="stack-4 grow">
            <div className="label-xs">TRANSPORTATION TYPE</div>
            <div className="pref-pill-group">
              <button
                type="button"
                data-testid="fare_calc_mode_jeepney"
                className={`pref-pill${vehicleType === "jeepney" ? " active" : ""}`}
                onClick={() => {
                  setVehicleType("jeepney");
                  setSelectedStageId("");
                }}
              >
                🚌 Jeepney
              </button>
              <button
                type="button"
                data-testid="fare_calc_mode_tricycle"
                className={`pref-pill${vehicleType === "tricycle" ? " active" : ""}`}
                onClick={() => {
                  setVehicleType("tricycle");
                  setSelectedStageId("");
                }}
              >
                🛺 Tricycle
              </button>
            </div>
          </div>

          <div className="stack-4 grow">
            <div className="label-xs">PASSENGER CATEGORY</div>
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
                data-testid="fare_calc_pax_discounted"
                className={`pref-pill${passengerType === "discounted" ? " active" : ""}`}
                onClick={() => setPassengerType("discounted")}
              >
                Student/Sr/PWD
              </button>
            </div>
          </div>
        </div>

        {!targetCoord && (
          <div className="stack-4">
            <label className="label-xs" htmlFor="fare_calc_muni_select">
              MUNICIPALITY SCOPE
            </label>
            <select
              id="fare_calc_muni_select"
              className="field-input"
              value={municipality}
              onChange={(e) => setMunicipality(e.target.value)}
            >
              {MUNI_CENTERS.map(([mName]) => (
                <option key={mName} value={mName}>
                  {mName}
                </option>
              ))}
            </select>
          </div>
        )}

        {vehicleType === "jeepney" && availableStages.length > 0 && (
          <div className="stack-4">
            <label className="label-xs" htmlFor="fare_calc_stage_select">
              APPROVED FARE STAGE
            </label>
            <select
              id="fare_calc_stage_select"
              className="field-input"
              value={selectedStageId}
              onChange={(e) => setSelectedStageId(e.target.value)}
            >
              <option value="">Distance / Auto-matched stage</option>
              {availableStages.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.originStopName} → {st.destinationStopName} ({formatPeso(st.regularFare)})
                </option>
              ))}
            </select>
          </div>
        )}

        {vehicleType === "tricycle" && (
          <div className="stack-8">
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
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
              <div className="stack-4" style={{ width: 105 }}>
                <label className="label-xs" htmlFor="fare_calc_pax_count">
                  PASSENGERS
                </label>
                <select
                  id="fare_calc_pax_count"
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

            {tricycleTripType === "regular" && activeTricycleFareZones.length > 0 && (
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <div className="stack-4 grow">
                  <label className="label-xs" htmlFor="fare_calc_trike_zone">
                    OFFICIAL ZONE (OPTIONAL)
                  </label>
                  <select
                    id="fare_calc_trike_zone"
                    className="field-input"
                    value={selectedTrikeZoneId}
                    onChange={(e) => {
                      setSelectedTrikeZoneId(e.target.value);
                      setSelectedTrikeRecordId("");
                    }}
                  >
                    <option value="">Distance / Coordinate Match</option>
                    {activeTricycleFareZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>
                {zoneRecords.length > 0 && (
                  <div className="stack-4 grow">
                    <label className="label-xs" htmlFor="fare_calc_trike_dest">
                      ZONE DESTINATION
                    </label>
                    <select
                      id="fare_calc_trike_dest"
                      className="field-input"
                      value={selectedTrikeRecordId}
                      onChange={(e) => setSelectedTrikeRecordId(e.target.value)}
                    >
                      <option value="">Select destination…</option>
                      {zoneRecords.map((rec) => (
                        <option key={rec.id} value={rec.id}>
                          {rec.destination} ({formatMatrixPeso(rec.regularFare)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="stack-6">
          <div className="label-xs">DISTANCE CALCULATION SOURCE</div>
          <div className="chip-wrap">
            {(
              [
                ["live_gps", "📡 Live GPS"],
                ["route_choice", "🗺️ Route Distance"],
                ["manual", "📏 Manual km"]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                data-testid={`fare_calc_src_${k}`}
                className={`filter-chip${distanceSource === k ? " active" : ""}`}
                onClick={() => setDistanceSource(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {distanceSource === "manual" && (
            <div className="row" style={{ gap: 8 }}>
              <input
                type="number"
                step="0.1"
                min="0"
                max="150"
                placeholder="Enter km (e.g. 3.5)"
                data-testid="fare_calc_manual_km_input"
                className="field-input grow"
                value={manualDistanceKm}
                onChange={(e) => setManualDistanceKm(e.target.value)}
              />
              <span className="body-sm" style={{ fontWeight: 700 }}>
                km
              </span>
            </div>
          )}

          <div className="body-sm" data-testid="fare_calc_distance_summary">
            Distance used: <strong>{distanceResolution.distanceKm.toFixed(2)} km</strong> ·{" "}
            {distanceResolution.sourceLabel}
          </div>
        </div>
      </div>

      <div
        className="moryon-card pad-14 stack-8"
        data-testid="fare_calc_result_card"
        style={{
          borderWidth: 2,
          borderColor: fareEstimate.available ? "#0d9488" : "#d97706"
        }}
      >
        <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
          <span
            className="label-xs"
            style={{ color: fareEstimate.available ? "#0d9488" : "#b45309" }}
          >
            {fareEstimate.available
              ? "ESTIMATED RIDE COST · APPROVED ENGINE"
              : "APPROVED FARE UNAVAILABLE"}
          </span>
          {fareEstimate.ruleSnapshot && (
            <span className="status-pill verified">
              v{fareEstimate.ruleSnapshot.version} · APPROVED
            </span>
          )}
        </div>

        {fareEstimate.available && fareEstimate.finalFarePhp !== null ? (
          <>
            <div className="row-between" style={{ gap: 8 }}>
              <div>
                <div
                  data-testid="fare_calc_amount"
                  style={{
                    fontSize: "1.45rem",
                    fontWeight: 900,
                    color: "#0d9488",
                    lineHeight: 1.15
                  }}
                >
                  {formatPeso(fareEstimate.finalFarePhp)}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {fareEstimate.fareBasisLabel}
                </div>
              </div>
              <div style={{ textAlign: "right" }} className="body-sm">
                {fareEstimate.discountApplied && (
                  <div style={{ color: "var(--leaf)", fontWeight: 700 }}>
                    −{formatPeso(fareEstimate.discountAmountPhp)} ({fareEstimate.discountRatePct}% off)
                  </div>
                )}
                <div className="label-xs">
                  {formatManilaTimestamp(fareEstimate.calculatedAtMs)}
                </div>
              </div>
            </div>

            <div className="h-divider" />
            <div className="stack-4 body-sm">
              <div className="row-between">
                <span>Base Fare</span>
                <span>
                  {fareEstimate.baseFarePhp !== null ? formatPeso(fareEstimate.baseFarePhp) : "—"}
                </span>
              </div>
              <div className="row-between">
                <span>Distance Charge ({distanceResolution.distanceKm.toFixed(2)} km)</span>
                <span>
                  {fareEstimate.distanceFarePhp !== null
                    ? formatPeso(fareEstimate.distanceFarePhp)
                    : "—"}
                </span>
              </div>
              {fareEstimate.nightSurchargePhp > 0 && (
                <div className="row-between">
                  <span>Night Surcharge (21:00–04:00 PHT)</span>
                  <span>+{formatPeso(fareEstimate.nightSurchargePhp)}</span>
                </div>
              )}
              {fareEstimate.extraPassengerFarePhp > 0 && (
                <div className="row-between">
                  <span>Extra Passenger Charge</span>
                  <span>+{formatPeso(fareEstimate.extraPassengerFarePhp)}</span>
                </div>
              )}
              {fareEstimate.ruleSnapshot?.sourceReference && (
                <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                  Source: {fareEstimate.ruleSnapshot.sourceReference}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="gps-warning-box" data-testid="fare_calc_unavailable_notice">
            <div>
              <strong>No Approved Rate Found:</strong>{" "}
              {fareEstimate.unavailableReason || FARE_UNAVAILABLE_MESSAGE}
            </div>
          </div>
        )}

        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="outline-btn"
            data-testid="fare_calc_save_ride_log_btn"
            style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
            onClick={handleSaveEstimateToRideLogs}
          >
            📒 Log Ride
          </button>
          {!smartRideSession && (
            <button
              type="button"
              className="crimson-btn grow"
              style={{ minHeight: 36 }}
              onClick={handleLaunchSmartRide}
            >
              🧭 Start Smart Ride
            </button>
          )}
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
            onClick={() => {
              if (mode === "modal") closeModal();
              openSubScreen("live_dashboard");
            }}
          >
            Admin Fares
          </button>
          {mode === "modal" && (
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 36, padding: "0 10px" }}
              onClick={closeModal}
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (mode === "modal") {
    return (
      <ModalSheet onClose={closeModal} maxWidth={520}>
        <ModalHeader
          title="Fare Calculator"
          subtitle="Real-time GPS distance + current route choice · Approved Fare Engine"
          onClose={closeModal}
        />
        {body}
      </ModalSheet>
    );
  }

  return body;
};
