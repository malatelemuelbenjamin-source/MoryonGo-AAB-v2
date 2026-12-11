import type { GpsPointSample, RawGpsReading } from "../types/moryon";
import type {
  FareCalculationAuditEntry,
  FareCalculationResult,
  SmartFareRule,
  SmartRideArrivalState,
  SmartRideDestination,
  SmartRideHistoryRecord,
  SmartRidePassengerType,
  SmartRideSession,
  SmartRideSessionStatus,
  SmartRideTerminalStatus,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../types/smartRide";
import type { TricycleFareRecord, TricycleFareZone } from "../types/tricycleFareMatrix";
import { MUNI_CENTERS } from "../constants/marinduque";
import { isWithinMarinduqueBounds, nearestMunicipalityName } from "../utils/geoMath";
import {
  calculateDistance,
  evaluateGpsFix,
  resolveMarinduqueAreaContext,
  thinJourneyPointsPreservingGaps,
  validateCoordinate
} from "../utils/gpsEngine";
import type { GpsFilterState } from "../utils/gpsEngine";
import type { MunicipalityBoundary, IslandSettlement, RouteData } from "../types/moryon";
import {
  FareCalculationAudit,
  SmartFareEngine,
  formatManilaTimestamp
} from "./smartFareEngine";

export const SMART_RIDE_THRESHOLDS = {
  movementMinMeters: 15,
  movementMinSpeedKmh: 4.0,
  defaultPlaceGeofenceM: 65,
  barangayGeofenceM: 85,
  broadAreaGeofenceM: 110,
  maxAutoCompleteAccuracyM: 45,
  maxLowSpeedKmh: 6.0,
  minConsecutiveInsideSamples: 2,
  arrivalDwellSec: 6,
  manualDismissCooldownMs: 25_000,
  gpsStaleMs: 18_000
} as const;

export function isSessionActiveStatus(status: SmartRideSessionStatus): boolean {
  return (
    status === "waiting_for_movement" ||
    status === "tracking_active" ||
    status === "gps_interrupted" ||
    status === "gps_unavailable" ||
    status === "arrival_candidate" ||
    status === "arrival_unconfirmed"
  );
}

export function isSessionTerminalStatus(status: SmartRideSessionStatus): boolean {
  return (
    status === "completed" ||
    status === "manually_ended" ||
    status === "cancelled" ||
    status === "interrupted"
  );
}

export function canStartNewSmartRideSession(
  existing: SmartRideSession | null
): boolean {
  if (!existing) return true;
  if (existing.finalizedAtMs !== null) return true;
  return !isSessionActiveStatus(existing.status);
}

export function assessDestinationPrecision(params: {
  lat: number;
  lng: number;
  sourceKind: SmartRideDestination["sourceKind"];
  adjustedByUser?: boolean;
}): { isBroadArea: boolean; geofenceRadiusM: number } {
  if (params.adjustedByUser) {
    return {
      isBroadArea: false,
      geofenceRadiusM: SMART_RIDE_THRESHOLDS.defaultPlaceGeofenceM
    };
  }
  if (params.sourceKind === "municipality") {
    return {
      isBroadArea: true,
      geofenceRadiusM: SMART_RIDE_THRESHOLDS.broadAreaGeofenceM
    };
  }
  for (const [, mLat, mLng] of MUNI_CENTERS) {
    const dist = calculateDistance(params.lat, params.lng, mLat, mLng);
    if (
      dist !== null &&
      dist < 30 &&
      params.sourceKind !== "place" &&
      params.sourceKind !== "stop" &&
      params.sourceKind !== "map_pin" &&
      params.sourceKind !== "fare_record"
    ) {
      return {
        isBroadArea: true,
        geofenceRadiusM: SMART_RIDE_THRESHOLDS.broadAreaGeofenceM
      };
    }
  }
  if (params.sourceKind === "barangay") {
    return {
      isBroadArea: false,
      geofenceRadiusM: SMART_RIDE_THRESHOLDS.barangayGeofenceM
    };
  }
  return {
    isBroadArea: false,
    geofenceRadiusM: SMART_RIDE_THRESHOLDS.defaultPlaceGeofenceM
  };
}

export function validateAndBuildDestination(input: {
  id?: string;
  name: string;
  municipality?: string;
  barangay?: string;
  lat: number;
  lng: number;
  sourceKind: SmartRideDestination["sourceKind"];
  sourceLabel?: string;
  placeId?: string;
  stopId?: string;
  fareRecordId?: string;
  fareZoneId?: string;
  adjustedByUser?: boolean;
  coordinateVerified?: boolean;
  coordinatePrecisionLabel?: string;
}): { valid: true; destination: SmartRideDestination } | { valid: false; error: string } {
  const name = (input.name || "").trim();
  if (!name) {
    return { valid: false, error: "Destination name is required." };
  }
  const coordCheck = validateCoordinate(input.lat, input.lng);
  if (!coordCheck.valid) {
    return { valid: false, error: coordCheck.reason || "Invalid destination coordinates." };
  }
  if (!isWithinMarinduqueBounds(input.lat, input.lng)) {
    return {
      valid: false,
      error: "Destination coordinates must be within Marinduque operating bounds."
    };
  }

  const muni = (input.municipality || "").trim() || nearestMunicipalityName(input.lat, input.lng);
  const precision = assessDestinationPrecision({
    lat: input.lat,
    lng: input.lng,
    sourceKind: input.sourceKind,
    adjustedByUser: input.adjustedByUser
  });
  const isUnverifiedFallback = input.coordinateVerified === false && !input.adjustedByUser;
  const isBroadArea = precision.isBroadArea || isUnverifiedFallback;
  const geofenceRadiusM = isUnverifiedFallback
    ? SMART_RIDE_THRESHOLDS.broadAreaGeofenceM
    : precision.geofenceRadiusM;

  return {
    valid: true,
    destination: {
      id: input.id || `dest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      municipality: muni,
      barangay: input.barangay,
      lat: input.lat,
      lng: input.lng,
      sourceKind: input.sourceKind,
      sourceLabel: input.sourceLabel,
      placeId: input.placeId,
      stopId: input.stopId,
      fareRecordId: input.fareRecordId,
      fareZoneId: input.fareZoneId,
      isBroadArea,
      adjustedByUser: Boolean(input.adjustedByUser),
      geofenceRadiusM,
      coordinateVerified: input.adjustedByUser ? true : input.coordinateVerified ?? true,
      coordinatePrecisionLabel:
        input.coordinatePrecisionLabel ||
        (input.adjustedByUser
          ? "User-pinned WGS84"
          : isUnverifiedFallback
            ? "Area center fallback — refine pin"
            : input.sourceKind === "coordinates"
              ? "Direct WGS84 input"
              : input.sourceKind === "fare_record"
                ? "Verified MTRB matrix pin"
                : input.sourceKind === "municipality"
                  ? "Municipality center"
                  : "Verified mapped coordinate")
    }
  };
}

export interface VerifiedRoutePreviewDistance {
  distanceKm: number | null;
  directGeodesicKm: number | null;
  basis: "verified_route_polyline" | "direct_wgs84" | "no_gps";
  routeId: string | null;
  routeLabel: string | null;
  originOffsetM: number | null;
  destinationOffsetM: number | null;
}

/**
 * Computes exact preview distance between the passenger's real phone GPS fix and the chosen
 * destination WITHOUT synthetic multipliers (no 1.18x/1.24x/1.28x) and WITHOUT adding walking legs.
 * For Jeepney rides, if an explicitly selected or matching Jeepney route polyline passes within
 * `maxCorridorOffsetM` (default 600 m) of BOTH origin and destination, sums exact vertex-to-vertex
 * WGS84 distances along that road polyline. Otherwise returns pure direct WGS84 geodesic km.
 */
export function computeVerifiedRoutePreviewDistanceKm(params: {
  originLat: number | null | undefined;
  originLng: number | null | undefined;
  destinationLat: number;
  destinationLng: number;
  vehicleType: SmartRideVehicleType;
  selectedRouteId?: string | null;
  routes?: RouteData[];
  maxCorridorOffsetM?: number;
}): VerifiedRoutePreviewDistance {
  if (
    typeof params.originLat !== "number" ||
    typeof params.originLng !== "number" ||
    !validateCoordinate(params.originLat, params.originLng).valid ||
    !validateCoordinate(params.destinationLat, params.destinationLng).valid
  ) {
    return {
      distanceKm: null,
      directGeodesicKm: null,
      basis: "no_gps",
      routeId: null,
      routeLabel: null,
      originOffsetM: null,
      destinationOffsetM: null
    };
  }

  const directM = calculateDistance(
    params.originLat,
    params.originLng,
    params.destinationLat,
    params.destinationLng
  );
  if (directM === null) {
    return {
      distanceKm: null,
      directGeodesicKm: null,
      basis: "no_gps",
      routeId: null,
      routeLabel: null,
      originOffsetM: null,
      destinationOffsetM: null
    };
  }
  const directKm = Math.round((directM / 1000) * 100) / 100;

  // Tricycle rides are door-to-door; only match fixed road polylines for Jeepney rides.
  if (params.vehicleType === "jeepney" && Array.isArray(params.routes) && params.routes.length > 0) {
    const maxOffsetM = params.maxCorridorOffsetM ?? 600;
    const pool = params.selectedRouteId
      ? params.routes.filter((r) => r.mode === "jeepney" && r.id === params.selectedRouteId)
      : params.routes.filter((r) => r.mode === "jeepney");

    let bestMatch: {
      route: RouteData;
      polyKm: number;
      origOffM: number;
      destOffM: number;
      score: number;
    } | null = null;

    for (const r of pool) {
      const coords = r.coords || [];
      if (coords.length < 2) continue;

      let origIdx = -1;
      let origMinM = Infinity;
      let destIdx = -1;
      let destMinM = Infinity;

      for (let i = 0; i < coords.length; i++) {
        const [lng, lat] = coords[i];
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const dOrig = calculateDistance(params.originLat, params.originLng, lat, lng);
        if (dOrig !== null && dOrig < origMinM) {
          origMinM = dOrig;
          origIdx = i;
        }
        const dDest = calculateDistance(params.destinationLat, params.destinationLng, lat, lng);
        if (dDest !== null && dDest < destMinM) {
          destMinM = dDest;
          destIdx = i;
        }
      }

      if (origIdx === -1 || destIdx === -1 || origIdx === destIdx) continue;
      if (origMinM > maxOffsetM || destMinM > maxOffsetM) continue;

      const start = Math.min(origIdx, destIdx);
      const end = Math.max(origIdx, destIdx);
      let polyM = 0;
      for (let i = start + 1; i <= end; i++) {
        const [lng1, lat1] = coords[i - 1];
        const [lng2, lat2] = coords[i];
        if (
          !Number.isFinite(lat1) ||
          !Number.isFinite(lng1) ||
          !Number.isFinite(lat2) ||
          !Number.isFinite(lng2)
        ) {
          continue;
        }
        const seg = calculateDistance(lat1, lng1, lat2, lng2);
        if (seg !== null) polyM += seg;
      }

      const polyKm = Math.round((polyM / 1000) * 100) / 100;
      // Reject degenerate polyline slices shorter than 90% of actual endpoint gap
      if (polyKm <= 0 || (directKm >= 0.3 && polyKm < directKm * 0.9)) continue;

      const score = origMinM + destMinM + polyM * 0.05;
      if (!bestMatch || score < bestMatch.score) {
        bestMatch = {
          route: r,
          polyKm,
          origOffM: Math.round(origMinM),
          destOffM: Math.round(destMinM),
          score
        };
      }
    }

    if (bestMatch) {
      return {
        distanceKm: bestMatch.polyKm,
        directGeodesicKm: directKm,
        basis: "verified_route_polyline",
        routeId: bestMatch.route.id,
        routeLabel: `${bestMatch.route.code} · ${bestMatch.route.name}`,
        originOffsetM: bestMatch.origOffM,
        destinationOffsetM: bestMatch.destOffM
      };
    }
  }

  return {
    distanceKm: directKm,
    directGeodesicKm: directKm,
    basis: "direct_wgs84",
    routeId: null,
    routeLabel: null,
    originOffsetM: null,
    destinationOffsetM: null
  };
}

export function estimatePreviewDistanceKm(params: {
  originLat?: number | null;
  originLng?: number | null;
  destinationLat: number;
  destinationLng: number;
  plannedDistanceKm?: number | null;
}): number {
  if (
    typeof params.plannedDistanceKm === "number" &&
    Number.isFinite(params.plannedDistanceKm) &&
    params.plannedDistanceKm > 0
  ) {
    return Math.round(params.plannedDistanceKm * 100) / 100;
  }
  if (
    typeof params.originLat === "number" &&
    typeof params.originLng === "number" &&
    validateCoordinate(params.originLat, params.originLng).valid
  ) {
    const straightM = calculateDistance(
      params.originLat,
      params.originLng,
      params.destinationLat,
      params.destinationLng
    );
    if (straightM !== null) {
      // Exact pure WGS84 geodesic straight-line distance — zero guessed road multiplier
      return Math.round((straightM / 1000) * 100) / 100;
    }
  }
  return 0;
}

export type FareCalculatorDistanceSource = "live_gps" | "route_choice" | "manual";

export interface FareCalculatorDistanceResolution {
  distanceKm: number;
  resolvedSource: "smart_ride_gps" | "live_gps_traveled" | "live_gps_to_target" | "active_route" | "selected_route" | "manual" | "none";
  sourceLabel: string;
}

/**
 * Resolves ride distance for the Approved Fare Calculator from real-time passenger GPS
 * telemetry, active/selected route choice, or explicit manual km entry.
 */
export function resolveFareCalculatorDistanceKm(params: {
  sourceMode: FareCalculatorDistanceSource;
  smartRideDistanceMeters?: number | null;
  liveGpsTraveledMeters?: number | null;
  liveGpsLat?: number | null;
  liveGpsLng?: number | null;
  targetLat?: number | null;
  targetLng?: number | null;
  activePlanDistanceKm?: number | null;
  selectedRouteDistanceKm?: number | null;
  manualDistanceKm?: number | null;
}): FareCalculatorDistanceResolution {
  const {
    sourceMode,
    smartRideDistanceMeters,
    liveGpsTraveledMeters,
    liveGpsLat,
    liveGpsLng,
    targetLat,
    targetLng,
    activePlanDistanceKm,
    selectedRouteDistanceKm,
    manualDistanceKm
  } = params;

  if (sourceMode === "manual") {
    const manual = Math.max(0, Math.round((Number(manualDistanceKm) || 0) * 100) / 100);
    return {
      distanceKm: manual,
      resolvedSource: "manual",
      sourceLabel: `Manual distance (${manual.toFixed(2)} km)`
    };
  }

  if (sourceMode === "live_gps") {
    if (
      typeof smartRideDistanceMeters === "number" &&
      Number.isFinite(smartRideDistanceMeters) &&
      smartRideDistanceMeters > 0
    ) {
      const km = Math.round((smartRideDistanceMeters / 1000) * 100) / 100;
      return {
        distanceKm: km,
        resolvedSource: "smart_ride_gps",
        sourceLabel: `Smart Ride GPS (${km.toFixed(2)} km recorded)`
      };
    }

    if (
      typeof liveGpsTraveledMeters === "number" &&
      Number.isFinite(liveGpsTraveledMeters) &&
      liveGpsTraveledMeters >= 20
    ) {
      const km = Math.round((liveGpsTraveledMeters / 1000) * 100) / 100;
      return {
        distanceKm: km,
        resolvedSource: "live_gps_traveled",
        sourceLabel: `Live GPS traveled (${km.toFixed(2)} km)`
      };
    }

    if (
      typeof liveGpsLat === "number" &&
      typeof liveGpsLng === "number" &&
      typeof targetLat === "number" &&
      typeof targetLng === "number" &&
      validateCoordinate(liveGpsLat, liveGpsLng).valid &&
      validateCoordinate(targetLat, targetLng).valid
    ) {
      const straightM = calculateDistance(liveGpsLat, liveGpsLng, targetLat, targetLng);
      if (straightM !== null) {
        const directKm = Math.round((straightM / 1000) * 100) / 100;
        return {
          distanceKm: directKm,
          resolvedSource: "live_gps_to_target",
          sourceLabel: `Live GPS → destination (${directKm.toFixed(2)} km direct WGS84)`
        };
      }
    }
  }

  if (
    typeof activePlanDistanceKm === "number" &&
    Number.isFinite(activePlanDistanceKm) &&
    activePlanDistanceKm > 0
  ) {
    const km = Math.round(activePlanDistanceKm * 100) / 100;
    return {
      distanceKm: km,
      resolvedSource: "active_route",
      sourceLabel: `Active planned route (${km.toFixed(2)} km)`
    };
  }

  if (
    typeof selectedRouteDistanceKm === "number" &&
    Number.isFinite(selectedRouteDistanceKm) &&
    selectedRouteDistanceKm > 0
  ) {
    const km = Math.round(selectedRouteDistanceKm * 100) / 100;
    return {
      distanceKm: km,
      resolvedSource: "selected_route",
      sourceLabel: `Selected corridor (${km.toFixed(2)} km)`
    };
  }

  return {
    distanceKm: 0,
    resolvedSource: "none",
    sourceLabel: "Awaiting GPS fix or route selection"
  };
}

export function createSmartRideSession(params: {
  vehicleType: SmartRideVehicleType;
  passengerType: SmartRidePassengerType;
  tricycleTripType?: SmartRideTricycleTripType;
  passengerCount?: number;
  selectedRouteId?: string | null;
  selectedRouteName?: string | null;
  selectedStageId?: string | null;
  originLabel: string;
  originLat?: number | null;
  originLng?: number | null;
  destination: SmartRideDestination;
  estimatedRouteDistanceKm?: number | null;
  rules: SmartFareRule[];
  tricycleFareZones?: TricycleFareZone[];
  tricycleFareRecords?: TricycleFareRecord[];
  nowMs?: number;
}): SmartRideSession {
  const nowMs = params.nowMs ?? Date.now();
  const estKm = estimatePreviewDistanceKm({
    originLat: params.originLat,
    originLng: params.originLng,
    destinationLat: params.destination.lat,
    destinationLng: params.destination.lng,
    plannedDistanceKm: params.estimatedRouteDistanceKm
  });
  const tripType: SmartRideTricycleTripType =
    params.vehicleType === "tricycle" ? params.tricycleTripType || "regular" : "regular";
  const paxCount = Math.max(1, Math.min(6, Math.round(params.passengerCount ?? 1)));

  const estResult = SmartFareEngine.calculateFare({
    vehicleType: params.vehicleType,
    municipality: params.destination.municipality,
    distanceKm: estKm,
    passengerType: params.passengerType,
    tricycleTripType: tripType,
    passengerCount: paxCount,
    routeId: params.selectedRouteId,
    selectedStageId: params.selectedStageId,
    originName: params.originLabel,
    destinationName: params.destination.name,
    originLat: params.originLat,
    originLng: params.originLng,
    destinationLat: params.destination.lat,
    destinationLng: params.destination.lng,
    destinationFareRecordId: params.destination.fareRecordId,
    destinationFareZoneId: params.destination.fareZoneId,
    rules: params.rules,
    tricycleFareZones: params.tricycleFareZones,
    tricycleFareRecords: params.tricycleFareRecords,
    isEstimated: true,
    atMs: nowMs
  });

  const sessionId = `sride_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const tripCode = `SR-${String(nowMs).slice(-4)}`;

  return {
    sessionId,
    tripCode,
    status: "waiting_for_movement",
    vehicleType: params.vehicleType,
    passengerType: params.passengerType,
    tricycleTripType: tripType,
    passengerCount: paxCount,
    selectedRouteId: params.selectedRouteId ?? null,
    selectedRouteName: params.selectedRouteName ?? null,
    selectedStageId: params.selectedStageId ?? null,
    originLabel: (params.originLabel || "Current GPS").trim(),
    originLat: typeof params.originLat === "number" ? params.originLat : null,
    originLng: typeof params.originLng === "number" ? params.originLng : null,
    destination: params.destination,
    estimatedRouteDistanceKm: estKm,
    startedAtMs: nowMs,
    boardingConfirmedAtMs: nowMs,
    movementDetectedAtMs: null,
    lastFixMs: 0,
    lastDeviceFixMs: 0,
    elapsedSec: 0,
    distanceMeters: 0,
    speedKmh: null,
    avgSpeedKmh: null,
    speedSource: "unavailable",
    heading: null,
    accuracyM: null,
    accuracyTier: "unavailable",
    qualityStatus: "accepted",
    qualityWarning: null,
    outsideOperatingArea: false,
    areaContext: null,
    permissionState: "unknown",
    gpsProviderEnabled: null,
    rawLocation: null,
    displayLocation: null,
    points: [],
    sequenceNumber: 0,
    acceptedCount: 0,
    rejectedJumpCount: 0,
    driftSuppressedCount: 0,
    gapCount: 0,
    movementConfirmed: false,
    movementDistanceM: 0,
    frozenRuleSnapshot: estResult.ruleSnapshot,
    estimatedFareResult: estResult,
    finalFareResult: null,
    arrival: {
      geofenceRadiusM: params.destination.geofenceRadiusM,
      distanceToDestinationM: null,
      insideGeofence: false,
      consecutiveInsideCount: 0,
      enteredGeofenceAtMs: null,
      dwellSeconds: 0,
      stoppedOrLowSpeed: false,
      accuracySufficientForAuto: false,
      needsManualConfirmation: false,
      manualPromptDismissedAtMs: null
    },
    finalizedAtMs: null,
    completionStatus: null,
    completionReason: null,
    error: null
  };
}

export interface EvaluateArrivalParams {
  prevArrival: SmartRideArrivalState;
  destination: SmartRideDestination;
  lat: number;
  lng: number;
  accuracyM: number | null;
  speedKmh: number | null;
  stationaryHint: boolean;
  movementConfirmed: boolean;
  nowMs: number;
}

export interface EvaluateArrivalOutcome {
  arrival: SmartRideArrivalState;
  shouldAutoComplete: boolean;
  nextStatusHint: "arrival_candidate" | "arrival_unconfirmed" | null;
}

export function evaluateArrivalGeofence(params: EvaluateArrivalParams): EvaluateArrivalOutcome {
  const {
    prevArrival,
    destination,
    lat,
    lng,
    accuracyM,
    speedKmh,
    stationaryHint,
    movementConfirmed,
    nowMs
  } = params;

  const distM = calculateDistance(lat, lng, destination.lat, destination.lng);
  if (distM === null) {
    return {
      arrival: prevArrival,
      shouldAutoComplete: false,
      nextStatusHint: null
    };
  }

  const radiusM = destination.geofenceRadiusM || SMART_RIDE_THRESHOLDS.defaultPlaceGeofenceM;
  const accuracySufficientForAuto =
    accuracyM === null || accuracyM <= SMART_RIDE_THRESHOLDS.maxAutoCompleteAccuracyM;

  // Allow small positive accuracy tolerance when prompt-evaluating, strict radius for core check
  const insideCore = distM <= radiusM;
  const stoppedOrLowSpeed =
    stationaryHint ||
    (typeof speedKmh === "number" && speedKmh <= SMART_RIDE_THRESHOLDS.maxLowSpeedKmh);

  if (!insideCore) {
    return {
      arrival: {
        ...prevArrival,
        geofenceRadiusM: radiusM,
        distanceToDestinationM: Math.round(distM * 10) / 10,
        insideGeofence: false,
        consecutiveInsideCount: 0,
        enteredGeofenceAtMs: null,
        dwellSeconds: 0,
        stoppedOrLowSpeed,
        accuracySufficientForAuto,
        needsManualConfirmation: false
      },
      shouldAutoComplete: false,
      nextStatusHint: null
    };
  }

  const enteredAt = prevArrival.enteredGeofenceAtMs ?? nowMs;
  const consecutiveInsideCount = prevArrival.consecutiveInsideCount + 1;
  const dwellSeconds = Math.max(0, Math.round((nowMs - enteredAt) / 1000));

  const readyToArrive =
    movementConfirmed &&
    consecutiveInsideCount >= SMART_RIDE_THRESHOLDS.minConsecutiveInsideSamples &&
    dwellSeconds >= SMART_RIDE_THRESHOLDS.arrivalDwellSec &&
    stoppedOrLowSpeed;

  if (readyToArrive && accuracySufficientForAuto) {
    return {
      arrival: {
        ...prevArrival,
        geofenceRadiusM: radiusM,
        distanceToDestinationM: Math.round(distM * 10) / 10,
        insideGeofence: true,
        consecutiveInsideCount,
        enteredGeofenceAtMs: enteredAt,
        dwellSeconds,
        stoppedOrLowSpeed,
        accuracySufficientForAuto,
        needsManualConfirmation: false
      },
      shouldAutoComplete: true,
      nextStatusHint: "arrival_candidate"
    };
  }

  const dismissCooldownActive =
    prevArrival.manualPromptDismissedAtMs !== null &&
    nowMs - prevArrival.manualPromptDismissedAtMs < SMART_RIDE_THRESHOLDS.manualDismissCooldownMs;

  if (readyToArrive && !accuracySufficientForAuto && !dismissCooldownActive) {
    return {
      arrival: {
        ...prevArrival,
        geofenceRadiusM: radiusM,
        distanceToDestinationM: Math.round(distM * 10) / 10,
        insideGeofence: true,
        consecutiveInsideCount,
        enteredGeofenceAtMs: enteredAt,
        dwellSeconds,
        stoppedOrLowSpeed,
        accuracySufficientForAuto,
        needsManualConfirmation: true
      },
      shouldAutoComplete: false,
      nextStatusHint: "arrival_unconfirmed"
    };
  }

  return {
    arrival: {
      ...prevArrival,
      geofenceRadiusM: radiusM,
      distanceToDestinationM: Math.round(distM * 10) / 10,
      insideGeofence: true,
      consecutiveInsideCount,
      enteredGeofenceAtMs: enteredAt,
      dwellSeconds,
      stoppedOrLowSpeed,
      accuracySufficientForAuto,
      needsManualConfirmation: prevArrival.needsManualConfirmation && !dismissCooldownActive
    },
    shouldAutoComplete: false,
    nextStatusHint: "arrival_candidate"
  };
}

export interface ApplySmartRideGpsResult {
  session: SmartRideSession;
  nextFilterState: GpsFilterState;
  shouldAutoComplete: boolean;
  movementJustConfirmed: boolean;
}

export function applySmartRideGpsFix(params: {
  session: SmartRideSession;
  filterState: GpsFilterState;
  rawReading: RawGpsReading;
  rules: SmartFareRule[];
  tricycleFareZones?: TricycleFareZone[];
  tricycleFareRecords?: TricycleFareRecord[];
  municipalityBoundaries?: MunicipalityBoundary[];
  settlements?: IslandSettlement[];
  gpsProviderEnabled?: boolean | null;
  nowMs?: number;
}): ApplySmartRideGpsResult {
  const { session, filterState, rawReading } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (session.finalizedAtMs !== null || isSessionTerminalStatus(session.status)) {
    return {
      session,
      nextFilterState: filterState,
      shouldAutoComplete: false,
      movementJustConfirmed: false
    };
  }

  const evalRes = evaluateGpsFix(rawReading, filterState, {
    mode: session.vehicleType
  });

  if (!evalRes.accepted) {
    const incJump = evalRes.status === "jump_rejected" ? 1 : 0;
    const incDrift = evalRes.status === "stationary_drift" ? 1 : 0;
    const preserveTrusted =
      session.points.length > 0 && evalRes.status !== "stationary_drift";
    const freshTrustedRecently =
      preserveTrusted && session.lastFixMs > 0 && nowMs - session.lastFixMs < 15_000;
    const suppressTransientWarning =
      freshTrustedRecently &&
      (evalRes.status === "out_of_order" ||
        evalRes.status === "stale_timestamp" ||
        evalRes.status === "duplicate");
    const nextFixMs = evalRes.updateLastFixTimestamp ? nowMs : session.lastFixMs;
    const nextDeviceMs =
      evalRes.updateLastFixTimestamp && evalRes.raw
        ? evalRes.raw.deviceTimestamp
        : session.lastDeviceFixMs;

    let nextArrival = session.arrival;
    let shouldAutoComplete = false;
    let nextStatus = session.status;

    // Stationary dwell inside destination geofence counts toward arrival confirmation!
    if (
      evalRes.status === "stationary_drift" &&
      evalRes.raw &&
      session.movementConfirmed &&
      session.arrival.insideGeofence
    ) {
      const arrOut = evaluateArrivalGeofence({
        prevArrival: session.arrival,
        destination: session.destination,
        lat: evalRes.raw.latitude,
        lng: evalRes.raw.longitude,
        accuracyM: evalRes.accuracy.meters,
        speedKmh: 0,
        stationaryHint: true,
        movementConfirmed: session.movementConfirmed,
        nowMs
      });
      nextArrival = arrOut.arrival;
      shouldAutoComplete = arrOut.shouldAutoComplete;
      if (arrOut.nextStatusHint) nextStatus = arrOut.nextStatusHint;
    }

    const updated: SmartRideSession = {
      ...session,
      status: nextStatus,
      accuracyM: preserveTrusted
        ? session.accuracyM
        : evalRes.accuracy.meters ?? session.accuracyM,
      accuracyTier: preserveTrusted
        ? session.accuracyTier
        : evalRes.accuracy.meters !== null
          ? evalRes.accuracy.tier
          : session.accuracyTier,
      speedKmh:
        evalRes.status === "stationary_drift"
          ? 0
          : preserveTrusted
            ? session.speedKmh
            : evalRes.speedSource === "gps"
              ? evalRes.speedKmh
              : session.speedKmh,
      speedSource: preserveTrusted
        ? session.speedSource
        : evalRes.speedSource === "gps"
          ? "gps"
          : session.speedSource,
      heading: preserveTrusted
        ? session.heading
        : evalRes.heading ?? session.heading,
      rawLocation: preserveTrusted ? session.rawLocation : evalRes.raw ?? session.rawLocation,
      qualityStatus: suppressTransientWarning ? session.qualityStatus : evalRes.status,
      qualityWarning: suppressTransientWarning ? session.qualityWarning : evalRes.warning,
      outsideOperatingArea: preserveTrusted
        ? session.outsideOperatingArea
        : evalRes.outsideOperatingArea || session.outsideOperatingArea,
      rejectedJumpCount: session.rejectedJumpCount + incJump,
      driftSuppressedCount: session.driftSuppressedCount + incDrift,
      lastFixMs: nextFixMs,
      lastDeviceFixMs: nextDeviceMs,
      permissionState: "granted",
      gpsProviderEnabled: params.gpsProviderEnabled ?? session.gpsProviderEnabled,
      arrival: nextArrival
    };

    return {
      session: updated,
      nextFilterState: evalRes.nextState,
      shouldAutoComplete,
      movementJustConfirmed: false
    };
  }

  const raw = evalRes.raw!;
  const display = evalRes.display!;
  const ptSample: GpsPointSample = evalRes.pointSample!;

  const shouldRefineOrigin = Boolean(
    evalRes.refinedInitialFix && !session.movementConfirmed && session.distanceMeters === 0
  );

  let nextPoints = shouldRefineOrigin ? [ptSample] : [...session.points, ptSample];
  if (nextPoints.length > 600) {
    nextPoints = thinJourneyPointsPreservingGaps(nextPoints, 600);
  }

  const nextDistM = session.distanceMeters + evalRes.distanceDeltaMeters;
  const nextMovementDistM = session.movementDistanceM + evalRes.distanceDeltaMeters;
  const nextGapCount = session.gapCount + (evalRes.isGap ? 1 : 0);

  const speedIndicatesMove =
    !shouldRefineOrigin &&
    typeof evalRes.speedKmh === "number" &&
    evalRes.speedKmh >= SMART_RIDE_THRESHOLDS.movementMinSpeedKmh &&
    session.acceptedCount >= 1;
  const distIndicatesMove =
    nextMovementDistM >= SMART_RIDE_THRESHOLDS.movementMinMeters;
  const movementConfirmedNow =
    session.movementConfirmed || speedIndicatesMove || distIndicatesMove;
  const movementJustConfirmed = !session.movementConfirmed && movementConfirmedNow;

  const areaContext = resolveMarinduqueAreaContext({
    lat: raw.latitude,
    lng: raw.longitude,
    accuracyMeters: raw.accuracy,
    municipalityBoundaries: params.municipalityBoundaries ?? [],
    settlements: params.settlements ?? []
  });

  const arrOut = evaluateArrivalGeofence({
    prevArrival: session.arrival,
    destination: session.destination,
    lat: raw.latitude,
    lng: raw.longitude,
    accuracyM: evalRes.accuracy.meters,
    speedKmh: evalRes.speedKmh,
    stationaryHint: false,
    movementConfirmed: movementConfirmedNow,
    nowMs
  });

  let nextStatus: SmartRideSessionStatus = movementConfirmedNow
    ? "tracking_active"
    : "waiting_for_movement";
  if (arrOut.nextStatusHint && movementConfirmedNow) {
    nextStatus = arrOut.nextStatusHint;
  }

  const nextOriginLat = shouldRefineOrigin
    ? raw.latitude
    : session.originLat ?? raw.latitude;
  const nextOriginLng = shouldRefineOrigin
    ? raw.longitude
    : session.originLng ?? raw.longitude;
  const resolvedOriginLabel =
    session.originLat === null || shouldRefineOrigin
      ? areaContext?.label ||
        `${raw.latitude.toFixed(4)}, ${raw.longitude.toFixed(4)}`
      : session.originLabel;
  const nextEstimatedRouteDistanceKm =
    (session.originLat === null || shouldRefineOrigin) &&
    (!session.selectedRouteId || session.estimatedRouteDistanceKm <= 0)
      ? estimatePreviewDistanceKm({
          originLat: nextOriginLat,
          originLng: nextOriginLng,
          destinationLat: session.destination.lat,
          destinationLng: session.destination.lng
        })
      : session.estimatedRouteDistanceKm;

  const distanceKm = Math.max(0, nextDistM / 1000);
  const liveFareResult = SmartFareEngine.calculateFare({
    vehicleType: session.vehicleType,
    municipality: session.destination.municipality,
    distanceKm,
    passengerType: session.passengerType,
    tricycleTripType: session.tricycleTripType,
    passengerCount: session.passengerCount,
    routeId: session.selectedRouteId,
    selectedStageId: session.selectedStageId,
    originName: resolvedOriginLabel,
    destinationName: session.destination.name,
    originLat: nextOriginLat,
    originLng: nextOriginLng,
    destinationLat: session.destination.lat,
    destinationLng: session.destination.lng,
    destinationFareRecordId: session.destination.fareRecordId,
    destinationFareZoneId: session.destination.fareZoneId,
    rules: params.rules,
    tricycleFareZones: params.tricycleFareZones,
    tricycleFareRecords: params.tricycleFareRecords,
    frozenSnapshot: session.frozenRuleSnapshot,
    isEstimated: true,
    atMs: session.startedAtMs
  });

  const elapsedSec = Math.max(
    session.elapsedSec,
    Math.round((nowMs - session.startedAtMs) / 1000)
  );
  const avgSpeedKmh =
    elapsedSec >= 5 && nextDistM >= 10
      ? Math.round((nextDistM / elapsedSec) * 3.6 * 10) / 10
      : session.avgSpeedKmh;

  const updatedSession: SmartRideSession = {
    ...session,
    status: nextStatus,
    originLabel: resolvedOriginLabel,
    originLat: nextOriginLat,
    originLng: nextOriginLng,
    estimatedRouteDistanceKm: nextEstimatedRouteDistanceKm,
    movementConfirmed: movementConfirmedNow,
    movementDistanceM: nextMovementDistM,
    movementDetectedAtMs:
      session.movementDetectedAtMs ?? (movementConfirmedNow ? nowMs : null),
    lastFixMs: nowMs,
    lastDeviceFixMs: raw.deviceTimestamp,
    elapsedSec,
    distanceMeters: nextDistM,
    speedKmh: evalRes.speedKmh,
    avgSpeedKmh,
    speedSource: evalRes.speedSource,
    heading: evalRes.heading,
    accuracyM: evalRes.accuracy.meters,
    accuracyTier: evalRes.accuracy.tier,
    qualityStatus: evalRes.status,
    qualityWarning: evalRes.warning,
    outsideOperatingArea: evalRes.outsideOperatingArea,
    areaContext,
    permissionState: "granted",
    gpsProviderEnabled: params.gpsProviderEnabled ?? session.gpsProviderEnabled,
    rawLocation: raw,
    displayLocation: display,
    points: nextPoints,
    sequenceNumber: evalRes.nextState.sequenceNumber,
    acceptedCount: shouldRefineOrigin ? 1 : session.acceptedCount + 1,
    gapCount: nextGapCount,
    frozenRuleSnapshot: session.frozenRuleSnapshot ?? liveFareResult.ruleSnapshot,
    estimatedFareResult: liveFareResult,
    arrival: arrOut.arrival,
    error: null
  };

  return {
    session: updatedSession,
    nextFilterState: evalRes.nextState,
    shouldAutoComplete: arrOut.shouldAutoComplete,
    movementJustConfirmed
  };
}

export interface FinalizeSmartRideOutcome {
  finalSession: SmartRideSession;
  historyRecord: SmartRideHistoryRecord;
  calcAuditEntry: FareCalculationAuditEntry;
}

export function finalizeSmartRideSession(params: {
  session: SmartRideSession;
  completionStatus: SmartRideTerminalStatus;
  completionReason: string;
  rules: SmartFareRule[];
  tricycleFareZones?: TricycleFareZone[];
  tricycleFareRecords?: TricycleFareRecord[];
  nowMs?: number;
}): FinalizeSmartRideOutcome | null {
  const { session, completionStatus, completionReason } = params;
  // Duplicate completion guard
  if (session.finalizedAtMs !== null || isSessionTerminalStatus(session.status)) {
    return null;
  }

  const nowMs = params.nowMs ?? Date.now();
  const distanceKm = Math.round(Math.max(0, session.distanceMeters / 1000) * 1000) / 1000;
  const finalFareResult: FareCalculationResult =
    completionStatus === "cancelled"
      ? {
          ...session.estimatedFareResult,
          isEstimated: false,
          finalFarePhp: null,
          fareBasisLabel: "Cancelled before completion",
          unavailableReason: null,
          calculatedAtMs: nowMs,
          manilaTimestamp: formatManilaTimestamp(nowMs)
        }
      : SmartFareEngine.calculateFare({
          vehicleType: session.vehicleType,
          municipality: session.destination.municipality,
          distanceKm,
          passengerType: session.passengerType,
          tricycleTripType: session.tricycleTripType,
          passengerCount: session.passengerCount,
          routeId: session.selectedRouteId,
          selectedStageId: session.selectedStageId,
          originName: session.originLabel,
          destinationName: session.destination.name,
          originLat: session.originLat,
          originLng: session.originLng,
          destinationLat: session.destination.lat,
          destinationLng: session.destination.lng,
          destinationFareRecordId: session.destination.fareRecordId,
          destinationFareZoneId: session.destination.fareZoneId,
          rules: params.rules,
          tricycleFareZones: params.tricycleFareZones,
          tricycleFareRecords: params.tricycleFareRecords,
          frozenSnapshot: session.frozenRuleSnapshot,
          isEstimated: false,
          atMs: session.startedAtMs
        });

  const durationSec = Math.max(
    session.elapsedSec,
    Math.round((nowMs - session.startedAtMs) / 1000)
  );

  const finalSession: SmartRideSession = {
    ...session,
    status: completionStatus,
    elapsedSec: durationSec,
    finalFareResult,
    finalizedAtMs: nowMs,
    completionStatus,
    completionReason
  };

  const historyRecord: SmartRideHistoryRecord = {
    id: `srh_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    sessionId: session.sessionId,
    tripCode: session.tripCode,
    createdAtMs: nowMs,
    startedAtMs: session.startedAtMs,
    endedAtMs: nowMs,
    manilaTimestamp: formatManilaTimestamp(nowMs),
    vehicleType: session.vehicleType,
    passengerType: session.passengerType,
    tricycleTripType: session.tricycleTripType,
    passengerCount: session.passengerCount,
    selectedRouteId: session.selectedRouteId ?? null,
    selectedRouteName: session.selectedRouteName ?? null,
    originName: session.originLabel,
    originLat: session.originLat,
    originLng: session.originLng,
    destinationName: session.destination.name,
    destinationMunicipality: session.destination.municipality,
    destinationLat: session.destination.lat,
    destinationLng: session.destination.lng,
    distanceKm,
    durationSec,
    avgSpeedKmh: session.avgSpeedKmh,
    gapCount: session.gapCount,
    rejectedJumpCount: session.rejectedJumpCount,
    pointCount: session.points.length,
    sampledPath: thinJourneyPointsPreservingGaps(session.points, 200),
    fareCalculation: finalFareResult,
    completionStatus,
    completionReason
  };

  const calcAuditEntry = FareCalculationAudit.buildEntry({
    sessionId: session.sessionId,
    tripCode: session.tripCode,
    vehicleType: session.vehicleType,
    municipality: session.destination.municipality,
    originName: session.originLabel,
    destinationName: session.destination.name,
    distanceKm,
    passengerType: session.passengerType,
    tricycleTripType: session.tricycleTripType,
    completionStatus,
    result: finalFareResult,
    atMs: nowMs
  });

  return {
    finalSession,
    historyRecord,
    calcAuditEntry
  };
}

export type SmartRideDirectionAlignment =
  | "on_course"
  | "slight_left"
  | "slight_right"
  | "turn_left"
  | "turn_right"
  | "moving_away"
  | "stationary";

export interface SmartRideDirectionGuidance {
  /** Geodesic bearing from the user's current position toward the destination (0..360° clockwise from North). */
  bearingToDestDeg: number;
  /** 8-point compass direction toward the destination (e.g. N, NE, E, SW). */
  destCompass: string;
  /** Signed relative angle (-180..+180°): positive = destination is to your right, negative = left, null = stationary. */
  relativeAngleDeg: number | null;
  /** Alignment classification comparing current travel heading against bearing to destination. */
  alignment: SmartRideDirectionAlignment;
  /** Arrow rotation in degrees for UI display (relative angle when moving, else absolute compass bearing). */
  arrowRotationDeg: number;
  labelEn: string;
  labelFil: string;
}

function compass8(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

function geodesicBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const phi1 = lat1 * rad;
  const phi2 = lat2 * rad;
  const dLambda = (lng2 - lng1) * rad;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Evaluates live Smart Ride direction guidance based on the user's real WGS84 coordinates,
 * actual movement heading, and chosen destination coordinate.
 */
export function evaluateSmartRideDirection(params: {
  userLat: number;
  userLng: number;
  destLat: number;
  destLng: number;
  travelHeadingDeg: number | null;
  speedKmh: number | null;
  confirmedMoving?: boolean;
}): SmartRideDirectionGuidance {
  const bearingToDestDeg = Math.round(
    geodesicBearingDeg(params.userLat, params.userLng, params.destLat, params.destLng)
  ) % 360;
  const destCompass = compass8(bearingToDestDeg);

  const hasHeading =
    typeof params.travelHeadingDeg === "number" && Number.isFinite(params.travelHeadingDeg);
  const isMoving =
    hasHeading &&
    ((typeof params.speedKmh === "number" && params.speedKmh >= 1.2) ||
      (params.confirmedMoving === true && params.speedKmh === null));

  if (!isMoving || !hasHeading) {
    return {
      bearingToDestDeg,
      destCompass,
      relativeAngleDeg: null,
      alignment: "stationary",
      arrowRotationDeg: bearingToDestDeg,
      labelEn: `Head ${destCompass} (${bearingToDestDeg}°)`,
      labelFil: `Patungong ${destCompass} (${bearingToDestDeg}°)`
    };
  }

  const rawDiff = ((bearingToDestDeg - (params.travelHeadingDeg as number) + 540) % 360) - 180;
  const relativeAngleDeg = Math.round(rawDiff);
  const absDiff = Math.abs(relativeAngleDeg);

  if (absDiff <= 25) {
    return {
      bearingToDestDeg,
      destCompass,
      relativeAngleDeg,
      alignment: "on_course",
      arrowRotationDeg: relativeAngleDeg,
      labelEn: `On course · ${destCompass}`,
      labelFil: `Tamang direksyon · ${destCompass}`
    };
  }
  if (absDiff <= 60) {
    const isRight = relativeAngleDeg > 0;
    return {
      bearingToDestDeg,
      destCompass,
      relativeAngleDeg,
      alignment: isRight ? "slight_right" : "slight_left",
      arrowRotationDeg: relativeAngleDeg,
      labelEn: isRight ? "Bear slight right" : "Bear slight left",
      labelFil: isRight ? "Bahagyang kanan" : "Bahagyang kaliwa"
    };
  }
  if (absDiff <= 125) {
    const isRight = relativeAngleDeg > 0;
    return {
      bearingToDestDeg,
      destCompass,
      relativeAngleDeg,
      alignment: isRight ? "turn_right" : "turn_left",
      arrowRotationDeg: relativeAngleDeg,
      labelEn: isRight ? "Destination to right" : "Destination to left",
      labelFil: isRight ? "Nasa kanan ang punta" : "Nasa kaliwa ang punta"
    };
  }
  return {
    bearingToDestDeg,
    destCompass,
    relativeAngleDeg,
    alignment: "moving_away",
    arrowRotationDeg: relativeAngleDeg,
    labelEn: "Moving away — check route",
    labelFil: "Lumalayo — tingnan ang ruta"
  };
}

