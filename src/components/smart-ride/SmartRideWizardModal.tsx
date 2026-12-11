import React, { useEffect, useMemo, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import {
  FARE_UNAVAILABLE_MESSAGE,
  SmartFareEngine,
  assessVehicleFareEligibility,
  formatManilaTimestamp,
  isFareResultDistanceDependent
} from "../../services/smartFareEngine";
import {
  computeVerifiedRoutePreviewDistanceKm,
  validateAndBuildDestination
} from "../../services/smartRideEngine";
import {
  computeZoneMapViewport,
  findMatchingFareRecordForPoint,
  formatMatrixPeso,
  searchActiveFareRecords
} from "../../services/tricycleFareMatrixService";
import type { SearchHit } from "../../types/moryon";
import type {
  SmartFareRoundingMode,
  SmartRideDestination,
  SmartRidePassengerType,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../../types/smartRide";
import {
  bearingDeg,
  formatCoordPair,
  formatPeso,
  haversineKm,
  isWithinMarinduqueBounds,
  nearestMunicipalityName,
  parseCoordinateQuery,
  searchAllMarinduque
} from "../../utils/geoMath";
import { resolveMarinduqueAreaContext } from "../../utils/gpsEngine";
import { isBundledAndroidWebView } from "../../utils/platform";
import { ModalHeader, ModalSheet } from "../ModalSheet";

interface SmartRideWizardModalProps {
  initialDestination?: SmartRideDestination | null;
  initialRouteId?: string | null;
  initialVehicleType?: SmartRideVehicleType;
}

type WizardStep = "destination" | "vehicle" | "fare_preview" | "board";

function formatRoundingModeLabel(mode: SmartFareRoundingMode): string {
  switch (mode) {
    case "nearest_quarter":
      return "Nearest ₱0.25";
    case "nearest_peso":
      return "Nearest ₱1.00";
    case "ceil_peso":
      return "Round up ₱1.00";
    case "exact_centavos":
    default:
      return "Exact centavos";
  }
}

function compassLabel8(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

export const SmartRideWizardModal: React.FC<SmartRideWizardModalProps> = ({
  initialDestination = null,
  initialRouteId = null,
  initialVehicleType
}) => {
  const { user, profile, isSigningIn, authError, authErrorCode, signInWithGoogle, clearAuthError } =
    useAuth();
  const isEmbeddedIframe =
    typeof window !== "undefined" &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const {
    closeModal,
    prefs,
    userLiveTelemetry,
    mergedPlaces,
    stops,
    municipalities,
    municipalityBoundaries,
    buildings,
    envFeatures,
    settlements,
    cellStreets,
    savedPlaces,
    mergedRoutes,
    activeTricycleFareZones,
    tricycleFareRecords,
    smartFareRules,
    locateUserOnMap,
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
  const [showCoordHelper, setShowCoordHelper] = useState(false);
  const [manualLatInput, setManualLatInput] = useState("");
  const [manualLngInput, setManualLngInput] = useState("");

  const [vehicleType, setVehicleType] = useState<SmartRideVehicleType>(
    initialVehicleType === "tricycle" ? "tricycle" : "jeepney"
  );
  const [passengerType, setPassengerType] = useState<SmartRidePassengerType>(() => {
    if (profile?.discountType) {
      return profile.discountType === "regular" ? "regular" : "discounted";
    }
    return prefs.fareType === "discounted" ? "discounted" : "regular";
  });
  const [userTouchedPaxType, setUserTouchedPaxType] = useState(false);

  useEffect(() => {
    if (userTouchedPaxType || !profile?.discountType) return;
    setPassengerType(profile.discountType === "regular" ? "regular" : "discounted");
  }, [profile?.discountType, userTouchedPaxType]);

  const [tricycleTripType, setTricycleTripType] =
    useState<SmartRideTricycleTripType>("regular");
  const [passengerCount, setPassengerCount] = useState<number>(1);
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    initialVehicleType === "tricycle" ? "" : initialRouteId || ""
  );
  const [selectedStageId, setSelectedStageId] = useState<string>("");
  const [boardingNote, setBoardingNote] = useState<string | null>(null);

  // STRICT REAL PHONE GPS: Never fall back to a guessed/default Boac coordinate!
  const hasRealOriginGps = Boolean(
    (user || isBundledAndroidWebView()) &&
      userLiveTelemetry.hasRealFix &&
      userLiveTelemetry.displayLocation !== null
  );
  const originLat: number | null = hasRealOriginGps
    ? userLiveTelemetry.rawLocation?.latitude ?? userLiveTelemetry.displayLocation?.lat ?? null
    : null;
  const originLng: number | null = hasRealOriginGps
    ? userLiveTelemetry.rawLocation?.longitude ?? userLiveTelemetry.displayLocation?.lng ?? null
    : null;
  const originAccuracyM: number | null = hasRealOriginGps
    ? userLiveTelemetry.accuracyM ?? null
    : null;
  const originArea = useMemo(() => {
    if (!hasRealOriginGps || originLat === null || originLng === null) return null;
    if (userLiveTelemetry.areaContext) return userLiveTelemetry.areaContext;
    return resolveMarinduqueAreaContext({
      lat: originLat,
      lng: originLng,
      accuracyMeters: originAccuracyM,
      municipalityBoundaries,
      settlements
    });
  }, [
    hasRealOriginGps,
    originLat,
    originLng,
    originAccuracyM,
    userLiveTelemetry.areaContext,
    municipalityBoundaries,
    settlements
  ]);

  const originLabel =
    hasRealOriginGps && originLat !== null && originLng !== null
      ? originArea?.label || `Phone GPS (${formatCoordPair(originLat, originLng, 5)})`
      : "Waiting for your phone's real GPS";

  const resolveExactMunicipality = (
    lat: number,
    lng: number,
    explicitMuni?: string | null
  ): { municipality: string; barangay?: string; boundaryVerified: boolean } => {
    const area = resolveMarinduqueAreaContext({
      lat,
      lng,
      accuracyMeters: 5,
      municipalityBoundaries,
      settlements
    });
    if (area.confidence === "polygon_verified" && area.municipality) {
      return {
        municipality: area.municipality,
        barangay: area.barangay || undefined,
        boundaryVerified: true
      };
    }
    return {
      municipality:
        (explicitMuni || "").trim() || area.municipality || nearestMunicipalityName(lat, lng),
      barangay: area.barangay || undefined,
      boundaryVerified: false
    };
  };

  // Search official Boac MTRB matrix entries (including list-only entries flagged for exact map pin placement)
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
      const hasVerifiedPin =
        typeof lat === "number" &&
        typeof lng === "number" &&
        Number.isFinite(lat) &&
        Number.isFinite(lng);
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
        sourceLabel: hasVerifiedPin ? "MTRB Verified" : "Pin Required",
        isVerifiedCoord: hasVerifiedPin,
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
    const validBase = base.filter(
      (h) =>
        h.kind !== "category" &&
        typeof h.lat === "number" &&
        typeof h.lng === "number" &&
        Number.isFinite(h.lat) &&
        Number.isFinite(h.lng)
    );
    // Keep both coordinate-verified MTRB hits and list-only MTRB hits (which jump to exact pin picker)
    return [...fareHits, ...validBase]
      .sort((a, b) => {
        const aVer = a.isVerifiedCoord ? 1 : 0;
        const bVer = b.isVerifiedCoord ? 1 : 0;
        return b.score + bVer * 6 - (a.score + aVer * 6);
      })
      .slice(0, 18);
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
    // Official MTRB record without a plotted coordinate yet -> launch exact map pin picker centered on its zone!
    if (
      h.kind === "fare" &&
      (typeof h.lat !== "number" || typeof h.lng !== "number" || !h.isVerifiedCoord)
    ) {
      const zoneObj = activeTricycleFareZones.find((z) => z.id === h.fareZoneId);
      const vp = h.fareZoneId
        ? computeZoneMapViewport(tricycleFareRecords, h.fareZoneId, zoneObj?.origin)
        : null;
      const draft: SmartRideDestination = {
        id: h.id,
        name: h.title,
        municipality: h.municipality || "Boac",
        lat: vp ? vp.lat : 0,
        lng: vp ? vp.lng : 0,
        sourceKind: "fare_record",
        sourceLabel: "MTRB Record · Pin Required",
        fareRecordId: h.fareRecordId,
        fareZoneId: h.fareZoneId,
        isBroadArea: true,
        adjustedByUser: false,
        geofenceRadiusM: 65,
        coordinateVerified: false,
        coordinatePrecisionLabel: "Pin exact drop-off on map"
      };
      setDestError(null);
      startMapPinPicker("smart_ride_destination", draft);
      return;
    }

    if (typeof h.lat !== "number" || typeof h.lng !== "number") {
      setDestError(
        "This item has no verified GPS coordinates yet. Pick an exact pin on the map instead."
      );
      return;
    }

    const resolvedArea = resolveExactMunicipality(h.lat, h.lng, h.municipality);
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

    // Strict coordinate-only check for official MTRB matrix record if not already tagged (<= 250 m)
    const coordMatrixMatch =
      !h.fareRecordId && h.isVerifiedCoord !== false
        ? findMatchingFareRecordForPoint(
            tricycleFareRecords,
            activeTricycleFareZones,
            h.lat,
            h.lng,
            0.25
          )
        : null;

    const built = validateAndBuildDestination({
      id: h.id,
      name: h.title,
      municipality: resolvedArea.municipality,
      barangay: h.barangay || resolvedArea.barangay,
      lat: h.lat,
      lng: h.lng,
      sourceKind,
      sourceLabel: h.sourceLabel || h.subtitle,
      placeId: h.place?.id,
      stopId: h.stop?.id,
      fareRecordId: h.fareRecordId || coordMatrixMatch?.record.id,
      fareZoneId: h.fareZoneId || coordMatrixMatch?.zone.id,
      coordinateVerified: h.isVerifiedCoord !== false,
      coordinatePrecisionLabel:
        h.isVerifiedCoord === false
          ? "Area center fallback — refine pin"
          : h.kind === "fare"
            ? "Verified Boac MTRB matrix pin"
            : h.kind === "coordinate"
              ? "Direct WGS84 GPS input"
              : resolvedArea.boundaryVerified
                ? "Verified GPS · Boundary confirmed"
                : "Verified mapped coordinate"
    });
    if (!built.valid) {
      setDestError(built.error);
      return;
    }
    setDestError(null);
    setDestination(built.destination);
    setDestQuery(built.destination.name);
  };

  const applyCoordinatePair = (rawLat: number, rawLng: number, swappedNote = false) => {
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) {
      setDestError("Enter valid numeric WGS84 latitude and longitude values.");
      return;
    }
    if (!isWithinMarinduqueBounds(rawLat, rawLng)) {
      setDestError(
        `Coordinates (${rawLat.toFixed(5)}, ${rawLng.toFixed(5)}) are outside Marinduque operating bounds (13.10°–13.62° N, 121.75°–122.22° E).`
      );
      return;
    }
    const resolvedArea = resolveExactMunicipality(rawLat, rawLng);
    const coordMatrixMatch = findMatchingFareRecordForPoint(
      tricycleFareRecords,
      activeTricycleFareZones,
      rawLat,
      rawLng,
      0.25
    );
    const label = coordMatrixMatch
      ? `${coordMatrixMatch.record.destination} (${formatCoordPair(rawLat, rawLng, 4)})`
      : resolvedArea.barangay
        ? `Pin · Brgy. ${resolvedArea.barangay}, ${resolvedArea.municipality}`
        : `Exact Pin (${formatCoordPair(rawLat, rawLng, 5)})`;

    const built = validateAndBuildDestination({
      name: label,
      municipality: resolvedArea.municipality,
      barangay: resolvedArea.barangay,
      lat: rawLat,
      lng: rawLng,
      sourceKind: "coordinates",
      sourceLabel: swappedNote ? "Direct WGS84 (lng/lat corrected)" : "Direct WGS84 Coordinates",
      fareRecordId: coordMatrixMatch?.record.id,
      fareZoneId: coordMatrixMatch?.zone.id,
      adjustedByUser: true,
      coordinateVerified: true,
      coordinatePrecisionLabel: resolvedArea.boundaryVerified
        ? "Direct WGS84 · Boundary verified"
        : "Direct WGS84 input"
    });
    if (!built.valid) {
      setDestError(built.error);
      return;
    }
    setDestError(null);
    setDestination(built.destination);
    setDestQuery(built.destination.name);
    setShowCoordHelper(false);
  };

  const applyManualCoordInput = () => {
    const parsed = parseCoordinateQuery(destQuery);
    if (!parsed) {
      setDestError(
        'Enter valid coordinates like "13.44830, 121.84180" or choose a verified search result.'
      );
      return;
    }
    applyCoordinatePair(parsed.lat, parsed.lng, parsed.swapped);
  };

  const applySplitLatLngInputs = () => {
    const lat = Number(manualLatInput.trim());
    const lng = Number(manualLngInput.trim());
    if (!manualLatInput.trim() || !manualLngInput.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setDestError("Enter both Latitude (e.g. 13.44661) and Longitude (e.g. 121.84173).");
      return;
    }
    // Auto-handle accidentally swapped Philippine lat/lng
    if (lat >= 115 && lat <= 130 && lng >= 4 && lng <= 22) {
      applyCoordinatePair(lng, lat, true);
      return;
    }
    applyCoordinatePair(lat, lng, false);
  };

  const jeepneyRoutes = useMemo(
    () => mergedRoutes.filter((r) => r.mode === "jeepney"),
    [mergedRoutes]
  );

  // Evaluate corridor proximity for Jeepney routes strictly when real phone GPS & destination exist
  const jeepneyRouteCorridorIds = useMemo(() => {
    const ids = new Set<string>();
    if (!destination || !hasRealOriginGps || originLat === null || originLng === null) {
      return ids;
    }
    for (const r of jeepneyRoutes) {
      const check = computeVerifiedRoutePreviewDistanceKm({
        originLat,
        originLng,
        destinationLat: destination.lat,
        destinationLng: destination.lng,
        vehicleType: "jeepney",
        selectedRouteId: r.id,
        routes: [r]
      });
      if (check.basis === "verified_route_polyline") {
        ids.add(r.id);
      }
    }
    return ids;
  }, [destination, hasRealOriginGps, originLat, originLng, jeepneyRoutes]);

  const sortedJeepneyRoutes = useMemo(() => {
    if (jeepneyRouteCorridorIds.size === 0) return jeepneyRoutes;
    return [...jeepneyRoutes].sort((a, b) => {
      const aMatch = jeepneyRouteCorridorIds.has(a.id) ? 1 : 0;
      const bMatch = jeepneyRouteCorridorIds.has(b.id) ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [jeepneyRoutes, jeepneyRouteCorridorIds]);

  const selectedRoute = useMemo(
    () => jeepneyRoutes.find((r) => r.id === selectedRouteId) || null,
    [jeepneyRoutes, selectedRouteId]
  );

  // Verified vehicle eligibility (real-time against active, approved, in-date rules & MTRB matrices — zero fake prices)
  const jeepneyEligibility = useMemo(() => {
    if (!destination) return null;
    return assessVehicleFareEligibility({
      vehicleType: "jeepney",
      municipality: destination.municipality,
      destinationLat: destination.lat,
      destinationLng: destination.lng,
      routeId: selectedRouteId || null,
      rules: smartFareRules
    });
  }, [destination, selectedRouteId, smartFareRules]);

  const tricycleEligibility = useMemo(() => {
    if (!destination) return null;
    return assessVehicleFareEligibility({
      vehicleType: "tricycle",
      municipality: destination.municipality,
      destinationLat: destination.lat,
      destinationLng: destination.lng,
      destinationFareRecordId: destination.fareRecordId || null,
      destinationFareZoneId: destination.fareZoneId || null,
      tricycleTripType,
      rules: smartFareRules,
      tricycleFareZones: activeTricycleFareZones,
      tricycleFareRecords
    });
  }, [
    destination,
    tricycleTripType,
    smartFareRules,
    activeTricycleFareZones,
    tricycleFareRecords
  ]);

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

  // EXACT PREVIEW DISTANCE: pure WGS84 vertex-to-vertex Jeepney polyline OR pure direct WGS84 geodesic km
  // ZERO roadApproxKm 1.24x / 1.28x / 1.18x synthetic multipliers and ZERO walking-leg inflation!
  const distanceAssessment = useMemo(() => {
    if (!destination) {
      return {
        distanceKm: null,
        directGeodesicKm: null,
        basis: "no_gps" as const,
        routeId: null,
        routeLabel: null,
        originOffsetM: null,
        destinationOffsetM: null
      };
    }
    return computeVerifiedRoutePreviewDistanceKm({
      originLat,
      originLng,
      destinationLat: destination.lat,
      destinationLng: destination.lng,
      vehicleType,
      selectedRouteId: vehicleType === "jeepney" ? selectedRouteId || null : null,
      routes: mergedRoutes
    });
  }, [destination, originLat, originLng, vehicleType, selectedRouteId, mergedRoutes]);

  const previewDistanceKm = distanceAssessment.distanceKm;

  const destinationBearingInfo = useMemo(() => {
    if (!destination || !hasRealOriginGps || originLat === null || originLng === null) {
      return null;
    }
    const deg = Math.round(bearingDeg(originLat, originLng, destination.lat, destination.lng)) % 360;
    return { deg, compass: compassLabel8(deg) };
  }, [destination, hasRealOriginGps, originLat, originLng]);

  const farePreview = useMemo(() => {
    if (!destination) return null;
    return SmartFareEngine.calculateFare({
      vehicleType,
      municipality: destination.municipality,
      distanceKm: previewDistanceKm ?? 0,
      passengerType,
      tricycleTripType,
      passengerCount,
      routeId: vehicleType === "jeepney" ? selectedRouteId || null : null,
      selectedStageId: vehicleType === "jeepney" ? selectedStageId || null : null,
      originName: hasRealOriginGps ? originLabel : "",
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
    hasRealOriginGps,
    originLabel,
    originLat,
    originLng,
    smartFareRules,
    activeTricycleFareZones,
    tricycleFareRecords
  ]);

  // Properly detects BOTH distance_based rules AND Boac MTRB 9 PM–4 AM night distance tariffs!
  const isDistanceDependent = useMemo(
    () => isFareResultDistanceDependent(farePreview),
    [farePreview]
  );
  const isFixedPointFare = Boolean(farePreview?.available && !isDistanceDependent);
  const previewNeedsRealGps = Boolean(
    farePreview?.available && isDistanceDependent && !hasRealOriginGps
  );

  // Per-passenger Boac MTRB daytime matrix check (so multi-pax shows BOTH per-pax and exact N × per-pax total)
  const isOfficialDaytimePerPaxMatrix = Boolean(
    farePreview?.available &&
      farePreview.ruleSnapshot?.sourceKind === "official_tricycle_matrix" &&
      !farePreview.ruleSnapshot.nightSurchargeApplied &&
      vehicleType === "tricycle" &&
      tricycleTripType === "regular"
  );

  // Check if matched Boac MTRB zone has a specific origin anchor (e.g. Special Zone I — Cawit Crossing)
  // and warn transparently when the user's real GPS is > 1.0 km from that official origin point.
  const matrixOriginAnchorNotice = useMemo(() => {
    if (
      !isOfficialDaytimePerPaxMatrix ||
      !hasRealOriginGps ||
      originLat === null ||
      originLng === null ||
      !tricycleEligibility?.matchedZoneOrigin
    ) {
      return null;
    }
    const anchor = tricycleEligibility.matchedZoneOrigin;
    const distFromAnchorKm = haversineKm(originLat, originLng, anchor.lat, anchor.lng);
    if (distFromAnchorKm <= 1.0) return null;
    return {
      originName: anchor.name,
      zoneName: tricycleEligibility.matchedZoneName || "Official Zone",
      distanceKm: Math.round(distFromAnchorKm * 100) / 100
    };
  }, [isOfficialDaytimePerPaxMatrix, hasRealOriginGps, originLat, originLng, tricycleEligibility]);

  const excessBillableKm = useMemo(() => {
    if (
      !isDistanceDependent ||
      previewDistanceKm === null ||
      !farePreview?.ruleSnapshot
    ) {
      return 0;
    }
    return Math.max(
      0,
      Math.round((previewDistanceKm - farePreview.ruleSnapshot.baseDistanceKm) * 100) / 100
    );
  }, [isDistanceDependent, previewDistanceKm, farePreview]);

  const handleConfirmBoarding = (confirmedVehicle: SmartRideVehicleType) => {
    if ((!user && !isBundledAndroidWebView()) || !destination) return;
    if (confirmedVehicle !== vehicleType) {
      setBoardingNote(
        `Vehicle mismatch: You selected ${vehicleType === "jeepney" ? "Jeepney" : "Tricycle"} in Step 2. Go Back to switch vehicle or tap the matching confirmation.`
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
      originLabel: hasRealOriginGps ? originLabel : undefined,
      originLat: hasRealOriginGps ? originLat : null,
      originLng: hasRealOriginGps ? originLng : null,
      estimatedRouteDistanceKm: previewDistanceKm
    });
    if (!res.ok) {
      setBoardingNote(res.error || "Unable to start Smart Ride Tracking.");
    }
  };

  const parsedSearchCoord = useMemo(() => parseCoordinateQuery(destQuery), [destQuery]);

  // STRICT SIGN-IN GATE (web browsers; offline Android APK runs per-device without WebView OAuth popup)
  if (!user && !isBundledAndroidWebView()) {
    return (
      <ModalSheet onClose={closeModal} maxWidth={440}>
        <ModalHeader
          title="SIGN IN REQUIRED"
          subtitle="Smart Ride & Live GPS Tracking"
          onClose={closeModal}
        />
        <div className="stack-10">
          <div
            className="moryon-card pad-14 stack-6"
            style={{ background: "var(--surface-2)", borderColor: "var(--primary)" }}
          >
            <div className="title-sm">Sign in to use Smart Ride &amp; Live Tracking</div>
            <div className="body-sm">
              Every passenger is in a different location. Sign in with your Google account
              so your real phone GPS coordinates, live distance, and approved fare history
              stay private and strictly bound to your own device.
            </div>
            <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
              <em>
                Mag-sign in muna gamit ang Google para gumana ang live tracking at Smart
                Ride gamit ang totoong GPS ng iyong telepono.
              </em>
            </div>
          </div>

          {authError && (
            <div
              className="gps-warning-box danger"
              style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
            >
              <div className="row" style={{ width: "100%", alignItems: "center", gap: 8 }}>
                <div className="grow">{authError}</div>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.7rem" }}
                  onClick={clearAuthError}
                >
                  ✕
                </button>
              </div>
              {authErrorCode === "auth/popup-blocked" && isEmbeddedIframe && typeof window !== "undefined" && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="outline-btn"
                  style={{
                    minHeight: 34,
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  ↗ Open App in New Tab to Sign In
                </a>
              )}
            </div>
          )}

          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="outline-btn" onClick={closeModal}>
              Cancel
            </button>
            <button
              type="button"
              className="crimson-btn grow"
              disabled={isSigningIn}
              data-testid="smart_ride_signin_btn"
              onClick={() => {
                void signInWithGoogle();
              }}
            >
              {isSigningIn ? "Signing in…" : "Continue with Google"}
            </button>
          </div>
          {isEmbeddedIframe && typeof window !== "undefined" && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="body-sm"
              style={{
                fontSize: "0.72rem",
                color: "var(--primary)",
                textDecoration: "underline",
                display: "inline-block"
              }}
            >
              Popup blocked in preview? Open in a new tab to sign in ↗
            </a>
          )}
        </div>
      </ModalSheet>
    );
  }

  return (
    <ModalSheet onClose={closeModal} maxWidth={520}>
      <ModalHeader
        title="LIVE TRACKING · SMART RIDE"
        subtitle="Real Phone GPS · Private Location, Distance & Approved Fare"
        onClose={closeModal}
      />

      {/* Compact 4-Step Progress Bar */}
      <div className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
        {(
          [
            ["destination", "1. Start & Dest"],
            ["vehicle", "2. Vehicle"],
            ["fare_preview", "3. Fare Preview"],
            ["board", "4. Board"]
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            className={`filter-chip grow${step === k ? " active" : ""}`}
            style={{ fontSize: "0.68rem", padding: "6px 5px", whiteSpace: "nowrap" }}
            disabled={k !== "destination" && !destination}
            onClick={() => {
              setBoardingNote(null);
              setStep(k);
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* STEP 1: TRUE PASSENGER PHONE GPS START & EXACT DESTINATION COORDINATE MAPPING */}
      {step === "destination" && (
        <div className="stack-10">
          <div
            className="moryon-card pad-12 stack-6"
            style={{
              background: "var(--surface-2)",
              borderColor: hasRealOriginGps ? "#0d9488" : "#d97706"
            }}
          >
            <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
              <div
                className="label-xs"
                style={{ color: hasRealOriginGps ? "#0d9488" : "#b45309" }}
              >
                {hasRealOriginGps
                  ? "✓ STARTING POINT · REAL PHONE GPS LOCKED"
                  : "STARTING POINT · PHONE GPS REQUIRED (NEVER GUESSED)"}
              </div>
              {hasRealOriginGps && originAccuracyM !== null && (
                <span className="status-pill verified">±{Math.round(originAccuracyM)} m</span>
              )}
            </div>

            <div className="row-between" style={{ gap: 8, alignItems: "center" }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title-sm">{originLabel}</div>
                <div
                  className="body-sm"
                  style={{ fontSize: "0.73rem", fontVariantNumeric: "tabular-nums" }}
                >
                  {hasRealOriginGps && originLat !== null && originLng !== null ? (
                    <>
                      WGS84: {originLat.toFixed(6)}° N, {originLng.toFixed(6)}° E
                      {originArea?.confidence === "polygon_verified" ? " · ✓ Boundary" : ""}
                    </>
                  ) : userLiveTelemetry.watching ? (
                    "Acquiring real GPS satellite fix from your device… (zero default coordinates)"
                  ) : (
                    "Tap to read your phone's real WGS84 GPS fix — never guessed."
                  )}
                </div>
              </div>
              <button
                type="button"
                className={hasRealOriginGps ? "outline-btn" : "crimson-btn"}
                data-testid="smart_ride_get_gps_btn"
                style={{
                  width: "auto",
                  minHeight: 34,
                  padding: "0 10px",
                  fontSize: "0.73rem",
                  whiteSpace: "nowrap"
                }}
                onClick={() => locateUserOnMap({ openSmartRide: false })}
              >
                {userLiveTelemetry.watching && !hasRealOriginGps
                  ? "⏳ Locating…"
                  : hasRealOriginGps
                    ? "📡 Refresh GPS"
                    : "📡 Get Real GPS"}
              </button>
            </div>

            {userLiveTelemetry.error && (
              <div className="gps-warning-box danger" style={{ fontSize: "0.72rem" }}>
                {userLiveTelemetry.error}
              </div>
            )}
          </div>

          {/* Destination Search + Direct Coordinate Paste */}
          <div className="stack-6">
            <label className="label-xs" htmlFor="smart_ride_dest_input">
              DESTINATION (SAAN KA PUPUNTA? · 6 TOWNS, 218 BARANGAYS, MTRB ZONES OR LAT, LNG)
            </label>
            <div className="row" style={{ gap: 6 }}>
              <input
                id="smart_ride_dest_input"
                data-testid="smart_ride_dest_input"
                className="field-input grow"
                type="search"
                placeholder="Search place, barangay, stop, fare zone, or 13.4466, 121.8417"
                value={destQuery}
                onChange={(e) => {
                  setDestQuery(e.target.value);
                  setDestError(null);
                }}
              />
              {parsedSearchCoord && (
                <button
                  type="button"
                  className="crimson-btn"
                  data-testid="smart_ride_use_coord_btn"
                  style={{ width: "auto", padding: "0 12px", minHeight: 38, fontSize: "0.76rem" }}
                  onClick={applyManualCoordInput}
                >
                  Use Exact GPS
                </button>
              )}
            </div>
            {parsedSearchCoord && parsedSearchCoord.swapped && (
              <div className="label-xs" style={{ color: "#0d9488" }}>
                Detected reversed lng/lat order — will map to{" "}
                {parsedSearchCoord.lat.toFixed(5)}° N, {parsedSearchCoord.lng.toFixed(5)}° E.
              </div>
            )}
            {destError && <div className="gps-warning-box danger">{destError}</div>}
          </div>

          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="outline-btn"
              data-testid="smart_ride_pick_map_btn"
              style={{ width: "auto", padding: "0 11px", minHeight: 34, fontSize: "0.75rem" }}
              onClick={() => startMapPinPicker("smart_ride_destination", destination)}
            >
              📍 Pick Exact Pin on Map
            </button>
            <button
              type="button"
              className={`outline-btn${showCoordHelper ? " active" : ""}`}
              data-testid="smart_ride_toggle_latlng_btn"
              style={{ width: "auto", padding: "0 11px", minHeight: 34, fontSize: "0.75rem" }}
              onClick={() => {
                setShowCoordHelper((v) => !v);
                setDestError(null);
                if (!manualLatInput && destination) {
                  setManualLatInput(destination.lat.toFixed(6));
                  setManualLngInput(destination.lng.toFixed(6));
                }
              }}
            >
              🎯 Enter Lat / Lng
            </button>
            {destination && (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", padding: "0 10px", minHeight: 34, fontSize: "0.74rem" }}
                onClick={() => {
                  setDestination(null);
                  setDestQuery("");
                  setDestError(null);
                }}
              >
                Clear
              </button>
            )}
          </div>

          {showCoordHelper && (
            <div
              className="moryon-card pad-10 stack-6"
              style={{ background: "var(--surface-2)", borderColor: "var(--line)" }}
            >
              <div className="label-xs">EXACT WGS84 COORDINATES (MARINDUQUE)</div>
              <div className="row" style={{ gap: 6 }}>
                <input
                  type="number"
                  step="any"
                  className="field-input grow"
                  placeholder="Lat (e.g. 13.44661)"
                  value={manualLatInput}
                  onChange={(e) => setManualLatInput(e.target.value)}
                  data-testid="smart_ride_manual_lat_input"
                />
                <input
                  type="number"
                  step="any"
                  className="field-input grow"
                  placeholder="Lng (e.g. 121.84173)"
                  value={manualLngInput}
                  onChange={(e) => setManualLngInput(e.target.value)}
                  data-testid="smart_ride_manual_lng_input"
                />
                <button
                  type="button"
                  className="crimson-btn"
                  style={{ width: "auto", minHeight: 36, padding: "0 12px", fontSize: "0.75rem" }}
                  onClick={applySplitLatLngInputs}
                  data-testid="smart_ride_apply_latlng_btn"
                >
                  Lock
                </button>
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Valid province bounds: 13.10°–13.62° N, 121.75°–122.22° E (full double precision).
              </div>
            </div>
          )}

          {!destQuery.trim() && savedPlaces.length > 0 && (
            <div className="stack-4">
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                SAVED PLACES
              </div>
              <div className="chip-wrap">
                {savedPlaces.slice(0, 6).map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className="filter-chip"
                    onClick={() => {
                      const area = resolveExactMunicipality(sp.lat, sp.lng);
                      const coordMatrixMatch = findMatchingFareRecordForPoint(
                        tricycleFareRecords,
                        activeTricycleFareZones,
                        sp.lat,
                        sp.lng,
                        0.25
                      );
                      const built = validateAndBuildDestination({
                        id: `saved_${sp.id}`,
                        name: sp.label ? `${sp.label} · ${sp.name}` : sp.name,
                        municipality: area.municipality,
                        barangay: area.barangay,
                        lat: sp.lat,
                        lng: sp.lng,
                        sourceKind: "place",
                        sourceLabel: "Saved Place",
                        fareRecordId: coordMatrixMatch?.record.id,
                        fareZoneId: coordMatrixMatch?.zone.id,
                        coordinateVerified: true,
                        coordinatePrecisionLabel: "Saved verified coordinate"
                      });
                      if (built.valid && built.destination) {
                        setDestination(built.destination);
                        setDestQuery(built.destination.name);
                        setDestError(null);
                      }
                    }}
                  >
                    ⭐ {sp.label || sp.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!destQuery.trim() && (
            <div className="stack-4">
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                QUICK SELECT TOWN CENTER (REFINE PIN FOR EXACT STOP)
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
                        sourceLabel: "Municipality Center",
                        coordinateVerified: true,
                        coordinatePrecisionLabel: "Municipality town center"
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
                maxHeight: 195,
                overflowY: "auto",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: 6,
                background: "var(--surface)"
              }}
            >
              {searchHits.map((h) => {
                const needsPin = h.kind === "fare" && !h.isVerifiedCoord;
                const isApprox = h.kind !== "fare" && h.isVerifiedCoord === false;
                return (
                  <button
                    key={h.id}
                    type="button"
                    className={`search-hit compact${destination?.id === h.id ? " active" : ""}`}
                    onClick={() => selectDestinationHit(h)}
                  >
                    <span className="search-hit-icon">{h.icon || "📍"}</span>
                    <div className="grow" style={{ minWidth: 0, textAlign: "left" }}>
                      <div className="row-between" style={{ gap: 6 }}>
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
                        <span
                          className="label-xs"
                          style={{
                            flexShrink: 0,
                            fontSize: "0.62rem",
                            fontWeight: 700,
                            color: needsPin
                              ? "#b45309"
                              : isApprox
                                ? "#d97706"
                                : "#0d9488"
                          }}
                        >
                          {needsPin
                            ? "📍 PIN REQUIRED"
                            : isApprox
                              ? "⚠ AREA CENTER"
                              : "✓ VERIFIED"}
                        </span>
                      </div>
                      <div className="body-sm" style={{ fontSize: "0.7rem" }}>
                        {h.municipality || "Marinduque"} · {h.subtitle}
                        {typeof h.lat === "number" && typeof h.lng === "number"
                          ? ` · ${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}`
                          : " · Tap to place exact map pin"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {destQuery.trim() !== "" && searchHits.length === 0 && !parsedSearchCoord && (
            <div className="body-sm" style={{ color: "var(--ink-soft)", padding: "4px 2px" }}>
              No matching verified entry found. Try another keyword, type{" "}
              <strong>lat, lng</strong> coordinates, or tap{" "}
              <strong>📍 Pick Exact Pin on Map</strong>.
            </div>
          )}

          {destination && (
            <div
              className="moryon-card pad-12 stack-6"
              data-testid="smart_ride_selected_dest_card"
              style={{
                borderColor:
                  destination.coordinateVerified === false || destination.isBroadArea
                    ? "#d97706"
                    : "#0d9488",
                background: "var(--surface-2)"
              }}
            >
              <div className="row-between" style={{ gap: 6, alignItems: "flex-start" }}>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span className="label-xs" style={{ color: "var(--primary)" }}>
                      DESTINATION · {destination.municipality.toUpperCase()}
                      {destination.barangay ? ` · BRGY. ${destination.barangay.toUpperCase()}` : ""}
                    </span>
                    <span
                      className="status-pill verified"
                      style={
                        destination.coordinateVerified === false
                          ? { background: "rgba(217,119,6,0.16)", color: "#b45309" }
                          : undefined
                      }
                    >
                      {destination.adjustedByUser
                        ? "✓ PIN REFINED"
                        : destination.coordinateVerified === false
                          ? "⚠ REFINE PIN"
                          : "✓ VERIFIED GPS"}
                    </span>
                  </div>
                  <div className="title-sm" style={{ marginTop: 2 }}>
                    {destination.name}
                  </div>
                  <div
                    className="body-sm"
                    style={{ fontSize: "0.73rem", fontVariantNumeric: "tabular-nums" }}
                  >
                    WGS84: <strong>{destination.lat.toFixed(6)}° N, {destination.lng.toFixed(6)}° E</strong>{" "}
                    · Geofence {destination.geofenceRadiusM} m
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                    {destination.coordinatePrecisionLabel || destination.sourceLabel || "Verified"} ·{" "}
                    {distanceAssessment.directGeodesicKm !== null && destinationBearingInfo
                      ? `${distanceAssessment.directGeodesicKm.toFixed(2)} km direct ${destinationBearingInfo.compass} (${destinationBearingInfo.deg}°) from your GPS`
                      : "Lock phone GPS above to see exact distance & bearing"}
                  </div>
                </div>
                <button
                  type="button"
                  className="outline-btn"
                  style={{
                    width: "auto",
                    minHeight: 30,
                    padding: "0 10px",
                    fontSize: "0.72rem",
                    flexShrink: 0
                  }}
                  onClick={() => startMapPinPicker("smart_ride_destination", destination)}
                >
                  🗺️ Adjust Pin
                </button>
              </div>

              {(destination.isBroadArea || destination.coordinateVerified === false) && (
                <div className="gps-warning-box" style={{ marginTop: 2, fontSize: "0.72rem" }}>
                  <div className="grow">
                    <strong>
                      {destination.coordinateVerified === false
                        ? "Approximate town-center coordinate"
                        : "Broad area selected"}
                    </strong>{" "}
                    — tap <strong>Adjust Pin</strong> to mark your exact drop-off spot so
                    arrival geofencing and fare matching are accurate.
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="outline-btn" onClick={closeModal}>
              Cancel
            </button>
            <button
              type="button"
              className="crimson-btn grow"
              data-testid="smart_ride_next_vehicle_btn"
              disabled={!destination}
              onClick={() => setStep("vehicle")}
            >
              Next: Verified Vehicle →
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: VERIFIED VEHICLE OPTIONS & PASSENGER CLASSIFICATION */}
      {step === "vehicle" && destination && (
        <div className="stack-10">
          <div
            className="moryon-card pad-10 row-between"
            style={{ background: "var(--surface-2)", gap: 8 }}
          >
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="label-xs">VERIFIED DESTINATION</div>
              <div className="title-sm">
                {destination.name} ({destination.municipality})
              </div>
              <div
                className="body-sm"
                style={{ fontSize: "0.72rem", fontVariantNumeric: "tabular-nums" }}
              >
                {destination.lat.toFixed(5)}°, {destination.lng.toFixed(5)}° ·{" "}
                {distanceAssessment.directGeodesicKm !== null
                  ? `${distanceAssessment.directGeodesicKm.toFixed(2)} km direct WGS84`
                  : "Phone GPS pending — distance not guessed"}
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={() => setStep("destination")}
            >
              Change
            </button>
          </div>

          <div className="stack-6">
            <div className="label-xs">SELECT VERIFIED VEHICLE (LIVE RULE CHECK)</div>
            <div className="row" style={{ gap: 8, alignItems: "stretch" }}>
              {/* Jeepney Option */}
              <button
                type="button"
                data-testid="smart_ride_vehicle_jeepney"
                className="moryon-card pad-12 grow stack-4"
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
                  setBoardingNote(null);
                }}
              >
                <div className="row-between" style={{ gap: 4 }}>
                  <span style={{ fontSize: "1.3rem" }}>🚌</span>
                  {jeepneyEligibility && (
                    <span
                      className="label-xs"
                      style={{
                        fontSize: "0.62rem",
                        fontWeight: 800,
                        color:
                          jeepneyEligibility.status === "unavailable"
                            ? "#b45309"
                            : "#0d9488"
                      }}
                    >
                      {jeepneyEligibility.status === "unavailable"
                        ? "⚠ "
                        : "✓ "}
                      {jeepneyEligibility.badgeText}
                    </span>
                  )}
                </div>
                <div className="title-sm">Jeepney (PUJ)</div>
                <div className="body-sm" style={{ fontSize: "0.7rem", lineHeight: 1.3 }}>
                  {jeepneyEligibility?.detailText || "Public utility jeepney corridor"}
                </div>
              </button>

              {/* Tricycle Option */}
              <button
                type="button"
                data-testid="smart_ride_vehicle_tricycle"
                className="moryon-card pad-12 grow stack-4"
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
                  setBoardingNote(null);
                }}
              >
                <div className="row-between" style={{ gap: 4 }}>
                  <span style={{ fontSize: "1.3rem" }}>🛺</span>
                  {tricycleEligibility && (
                    <span
                      className="label-xs"
                      style={{
                        fontSize: "0.62rem",
                        fontWeight: 800,
                        color:
                          tricycleEligibility.status === "unavailable"
                            ? "#b45309"
                            : "#0d9488"
                      }}
                    >
                      {tricycleEligibility.status === "unavailable"
                        ? "⚠ "
                        : "✓ "}
                      {tricycleEligibility.badgeText}
                    </span>
                  )}
                </div>
                <div className="title-sm">Tricycle</div>
                <div className="body-sm" style={{ fontSize: "0.7rem", lineHeight: 1.3 }}>
                  {tricycleEligibility?.detailText || "Door-to-door municipal tricycle"}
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
                onClick={() => {
                  setUserTouchedPaxType(true);
                  setPassengerType("regular");
                }}
              >
                Regular
              </button>
              <button
                type="button"
                className={`pref-pill${passengerType === "discounted" ? " active" : ""}`}
                onClick={() => {
                  setUserTouchedPaxType(true);
                  setPassengerType("discounted");
                }}
              >
                Student · Senior · PWD (20% Off)
              </button>
            </div>
            {passengerType === "discounted" && (
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Bring valid Student / Senior Citizen / PWD ID (No ID, No Discount policy).
              </div>
            )}
          </div>

          {vehicleType === "jeepney" && (
            <div className="stack-8">
              <div className="stack-4">
                <label className="label-xs" htmlFor="smart_ride_route_sel">
                  JEEPNEY ROUTE (OPTIONAL · {jeepneyRouteCorridorIds.size > 0 ? `${jeepneyRouteCorridorIds.size} MATCHING CORRIDOR` : "AUTO-MATCH"})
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
                  {sortedJeepneyRoutes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {jeepneyRouteCorridorIds.has(r.id) ? "★ " : ""}
                      {r.code} · {r.name}
                      {jeepneyRouteCorridorIds.has(r.id) ? " (Near your GPS & dest)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              {availableStages.length > 0 && (
                <div className="stack-4">
                  <label className="label-xs" htmlFor="smart_ride_stage_sel">
                    APPROVED FARE STAGE (REQUIRED FOR STAGE-MATRIX RULES)
                  </label>
                  <select
                    id="smart_ride_stage_sel"
                    className="field-input"
                    value={selectedStageId}
                    onChange={(e) => setSelectedStageId(e.target.value)}
                  >
                    <option value="">Auto-match by verified GPS / stop name</option>
                    {availableStages.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.originStopName} → {st.destinationStopName} (REG{" "}
                        {formatPeso(st.regularFare)}
                        {typeof st.discountedFare === "number"
                          ? ` · DISC ${formatPeso(st.discountedFare)}`
                          : ""}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {vehicleType === "tricycle" && (
            <div className="stack-6">
              <div className="row" style={{ gap: 8 }}>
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
                <div className="stack-4" style={{ width: 108 }}>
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
              {tricycleTripType === "special" &&
                tricycleEligibility?.status === "unavailable" && (
                  <div className="label-xs" style={{ color: "#b45309" }}>
                    Note: Official Boac MTRB regular zone matrix does not cover private
                    Special Trips unless an approved Special Trip rule is active.
                  </div>
                )}
              {passengerCount > 5 && tricycleEligibility?.matchedMaxCapacityNotice && (
                <div className="gps-warning-box" style={{ fontSize: "0.72rem" }}>
                  ⚠ {tricycleEligibility.matchedMaxCapacityNotice}
                </div>
              )}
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
              onClick={() => setStep("fare_preview")}
            >
              Next: Fare Preview →
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PRECISE APPROVED FARE & DISTANCE ESTIMATION PREVIEW (ZERO HARDCODED/GUESSED PRICING) */}
      {step === "fare_preview" && destination && farePreview && (
        <div className="stack-10">
          <div
            className="moryon-card pad-12 stack-6"
            style={{ background: "var(--surface-2)" }}
          >
            <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className={`mode-badge ${vehicleType}`}>
                {vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
              </span>
              <span className="label-xs">
                {passengerType === "discounted"
                  ? "Student · Senior · PWD"
                  : "Regular Passenger"}
                {vehicleType === "tricycle"
                  ? ` · ${tricycleTripType === "special" ? "Special" : "Regular"} (${passengerCount} pax)`
                  : ""}
              </span>
            </div>
            <div className="title-sm">
              {hasRealOriginGps ? originLabel : "Phone GPS Pending"} → {destination.name}
            </div>
            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              {distanceAssessment.basis === "verified_route_polyline" &&
                previewDistanceKm !== null && (
                  <>
                    <strong>Verified Road Polyline:</strong>{" "}
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>
                      {previewDistanceKm.toFixed(2)} km
                    </span>{" "}
                    along <strong>{distanceAssessment.routeLabel}</strong> (vertex-to-vertex
                    WGS84, no walking legs, no synthetic multiplier)
                  </>
                )}
              {distanceAssessment.basis === "direct_wgs84" &&
                previewDistanceKm !== null && (
                  <>
                    <strong>Exact Direct WGS84 Distance:</strong>{" "}
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>
                      {previewDistanceKm.toFixed(2)} km
                    </span>
                    {destinationBearingInfo
                      ? ` · ${destinationBearingInfo.compass} (${destinationBearingInfo.deg}°)`
                      : ""}{" "}
                    (pure geodesic — zero guessed road multiplier)
                  </>
                )}
              {distanceAssessment.basis === "no_gps" && (
                <span style={{ color: "#b45309", fontWeight: 600 }}>
                  Waiting for your phone&apos;s real GPS fix — distance is never guessed.
                </span>
              )}
            </div>
            <div
              className="label-xs"
              style={{ color: "var(--ink-soft)", fontVariantNumeric: "tabular-nums" }}
            >
              {hasRealOriginGps && originLat !== null && originLng !== null
                ? `Start: ${originLat.toFixed(5)}°, ${originLng.toFixed(5)}° → `
                : "Start: Pending GPS → "}
              Dest: {destination.lat.toFixed(5)}°, {destination.lng.toFixed(5)}° (
              {destination.municipality})
            </div>
          </div>

          <div
            className="moryon-card pad-14 stack-8"
            style={{
              borderColor:
                farePreview.available && !previewNeedsRealGps ? "#0d9488" : "#d97706"
            }}
          >
            <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
              <span
                className="label-xs"
                style={{
                  color:
                    farePreview.available && !previewNeedsRealGps ? "#0d9488" : "#b45309"
                }}
              >
                {previewNeedsRealGps
                  ? "REAL PHONE GPS REQUIRED FOR EXACT ESTIMATE"
                  : farePreview.available
                    ? isFixedPointFare
                      ? "OFFICIAL APPROVED FIXED TARIFF"
                      : "EXACT APPROVED FARE PREVIEW"
                    : "APPROVED FARE UNAVAILABLE"}
              </span>
              {farePreview.ruleSnapshot && (
                <span className="status-pill verified">
                  v{farePreview.ruleSnapshot.version} · APPROVED
                </span>
              )}
            </div>

            {previewNeedsRealGps ? (
              <div
                className="gps-warning-box stack-6"
                data-testid="smart_ride_needs_gps_notice"
                style={{ flexDirection: "column", alignItems: "stretch" }}
              >
                <div className="body-sm">
                  <strong>Refusing to guess km or fare without real GPS.</strong>{" "}
                  <strong>{farePreview.ruleSnapshot?.title}</strong> computes fare by real
                  traveled distance
                  {farePreview.ruleSnapshot?.nightSurchargeApplied
                    ? " (active 9:00 PM – 4:00 AM PHT night tariff)"
                    : ""}
                  . Acquire your phone&apos;s real GPS coordinates now for an honest preview.
                </div>
                <button
                  type="button"
                  className="crimson-btn"
                  style={{ minHeight: 36, fontSize: "0.78rem" }}
                  onClick={() => locateUserOnMap({ openSmartRide: false })}
                >
                  {userLiveTelemetry.watching
                    ? "⏳ Acquiring Real Phone GPS…"
                    : "📡 Get My Real GPS Now"}
                </button>
              </div>
            ) : farePreview.available && farePreview.finalFarePhp !== null ? (
              <>
                <div className="row-between" style={{ alignItems: "flex-end", gap: 8 }}>
                  <div>
                    <div
                      data-testid="smart_ride_fare_preview_amount"
                      style={{
                        fontSize: "1.55rem",
                        fontWeight: 800,
                        color: "#0d9488",
                        lineHeight: 1.1,
                        fontVariantNumeric: "tabular-nums"
                      }}
                    >
                      {formatPeso(farePreview.finalFarePhp)}
                      {isOfficialDaytimePerPaxMatrix && passengerCount > 1 && (
                        <span style={{ fontSize: "0.78rem", fontWeight: 600, marginLeft: 4 }}>
                          / pax
                        </span>
                      )}
                    </div>
                    {isOfficialDaytimePerPaxMatrix && passengerCount > 1 && (
                      <div
                        className="body-sm"
                        style={{
                          fontWeight: 700,
                          color: "var(--ink)",
                          marginTop: 2,
                          fontVariantNumeric: "tabular-nums"
                        }}
                      >
                        Total ({passengerCount} pax):{" "}
                        {formatPeso(
                          Math.round(farePreview.finalFarePhp * passengerCount * 100) / 100
                        )}
                      </div>
                    )}
                    <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                      {farePreview.fareBasisLabel}
                    </div>
                  </div>
                  {farePreview.ruleSnapshot?.nightSurchargeApplied && (
                    <span
                      className="status-pill"
                      style={{
                        background: "rgba(30,58,138,0.14)",
                        color: "#1e3a8a",
                        fontWeight: 700
                      }}
                    >
                      🌙 NIGHT TARIFF
                    </span>
                  )}
                </div>

                {/* Full Transparent Formula & Line-Item Breakdown */}
                <div
                  className="stack-4"
                  data-testid="smart_ride_fare_breakdown"
                  style={{
                    background: "var(--surface-2)",
                    borderRadius: 10,
                    padding: "8px 10px",
                    fontSize: "0.74rem",
                    fontVariantNumeric: "tabular-nums"
                  }}
                >
                  {farePreview.ruleSnapshot?.title && (
                    <div className="row-between" style={{ gap: 8 }}>
                      <span style={{ color: "var(--ink-soft)" }}>Approved Rule</span>
                      <strong style={{ textAlign: "right" }}>
                        {farePreview.ruleSnapshot.title}
                      </strong>
                    </div>
                  )}
                  {farePreview.baseFarePhp !== null && (
                    <div className="row-between">
                      <span style={{ color: "var(--ink-soft)" }}>
                        Base Fare
                        {farePreview.ruleSnapshot &&
                        farePreview.ruleSnapshot.baseDistanceKm > 0
                          ? ` (first ${farePreview.ruleSnapshot.baseDistanceKm} km)`
                          : ""}
                      </span>
                      <span>{formatPeso(farePreview.baseFarePhp)}</span>
                    </div>
                  )}
                  {isDistanceDependent && farePreview.ruleSnapshot && (
                    <div className="row-between">
                      <span style={{ color: "var(--ink-soft)" }}>
                        Excess Distance ({excessBillableKm.toFixed(2)} km ×{" "}
                        {formatPeso(farePreview.ruleSnapshot.additionalPerKmFare)}/km)
                      </span>
                      <span>{formatPeso(farePreview.distanceFarePhp ?? 0)}</span>
                    </div>
                  )}
                  {farePreview.extraPassengerFarePhp > 0 && (
                    <div className="row-between">
                      <span style={{ color: "var(--ink-soft)" }}>
                        Extra Passengers ({passengerCount} pax)
                      </span>
                      <span>+{formatPeso(farePreview.extraPassengerFarePhp)}</span>
                    </div>
                  )}
                  {farePreview.nightSurchargePhp > 0 && (
                    <div className="row-between">
                      <span style={{ color: "var(--ink-soft)" }}>
                        Night Adjustment (9 PM–4 AM PHT)
                      </span>
                      <span>+{formatPeso(farePreview.nightSurchargePhp)}</span>
                    </div>
                  )}
                  {farePreview.discountApplied && farePreview.discountAmountPhp > 0 && (
                    <div
                      className="row-between"
                      style={{ color: "var(--leaf)", fontWeight: 700 }}
                    >
                      <span>Discount ({farePreview.discountRatePct}% Off)</span>
                      <span>−{formatPeso(farePreview.discountAmountPhp)}</span>
                    </div>
                  )}
                  {farePreview.ruleSnapshot && (
                    <div
                      className="stack-2"
                      style={{
                        borderTop: "1px solid var(--line)",
                        marginTop: 4,
                        paddingTop: 4,
                        fontSize: "0.68rem",
                        color: "var(--ink-soft)"
                      }}
                    >
                      <div className="row-between" style={{ gap: 8 }}>
                        <span>Source Ref</span>
                        <span style={{ textAlign: "right" }}>
                          {farePreview.ruleSnapshot.sourceReference}
                        </span>
                      </div>
                      <div className="row-between" style={{ gap: 8 }}>
                        <span>Effective / Rounding</span>
                        <span style={{ textAlign: "right" }}>
                          {farePreview.ruleSnapshot.effectiveStartDate}
                          {farePreview.ruleSnapshot.effectiveEndDate
                            ? ` – ${farePreview.ruleSnapshot.effectiveEndDate}`
                            : " (Active)"}{" "}
                          · {formatRoundingModeLabel(farePreview.ruleSnapshot.fareRoundingMode)}
                        </span>
                      </div>
                      {farePreview.ruleSnapshot.approvedBy && (
                        <div className="row-between" style={{ gap: 8 }}>
                          <span>Approved By</span>
                          <span style={{ textAlign: "right" }}>
                            {farePreview.ruleSnapshot.approvedBy}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {matrixOriginAnchorNotice && (
                  <div className="gps-warning-box" style={{ fontSize: "0.72rem" }}>
                    <strong>Origin Anchor Notice:</strong> This official{" "}
                    {matrixOriginAnchorNotice.zoneName} matrix tariff is anchored from{" "}
                    <strong>{matrixOriginAnchorNotice.originName}</strong>. Your current
                    phone GPS is{" "}
                    <strong>{matrixOriginAnchorNotice.distanceKm.toFixed(2)} km</strong> away
                    from that origin terminal — confirm with the operator if boarding
                    elsewhere.
                  </div>
                )}

                <div
                  className="body-sm"
                  style={{ fontSize: "0.71rem", color: "var(--ink-soft)" }}
                >
                  {isFixedPointFare ? (
                    <>
                      <strong>Locked Approved Tariff:</strong> Exact official point/stage
                      tariff snapshot locked on boarding (
                      {formatManilaTimestamp(farePreview.calculatedAtMs)}). Real GPS still
                      tracks your traveled distance and arrival automatically.
                    </>
                  ) : (
                    <>
                      <strong>Estimated vs. Final Fare:</strong> Preview uses{" "}
                      {distanceAssessment.basis === "verified_route_polyline"
                        ? `verified road polyline (${previewDistanceKm?.toFixed(2)} km)`
                        : `exact direct WGS84 GPS distance (${previewDistanceKm?.toFixed(2)} km, zero synthetic multiplier)`}
                      . Your <strong>FINAL FARE</strong> on arrival uses actual validated
                      smartphone GPS traveled road distance with this locked rule snapshot (
                      {formatManilaTimestamp(farePreview.calculatedAtMs)}).
                    </>
                  )}
                </div>
              </>
            ) : (
              <div
                className="gps-warning-box"
                data-testid="smart_ride_fare_unavailable_notice"
              >
                <div>
                  <strong>Approved Fare Unavailable (Zero Guessed Pricing):</strong>{" "}
                  {farePreview.unavailableReason || FARE_UNAVAILABLE_MESSAGE}
                  <div className="label-xs" style={{ marginTop: 4 }}>
                    Smart Ride will still record your exact validated GPS distance and
                    detect arrival automatically, without ever fabricating an unapproved
                    price.
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", padding: "0 10px" }}
              onClick={() => setStep("vehicle")}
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
              data-testid="smart_ride_next_board_btn"
              onClick={() => {
                setBoardingNote(null);
                setStep("board");
              }}
            >
              Next: Boarding Check →
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: BOARDING CONFIRMATION — STARTS AUTOMATIC REAL-MOVEMENT GPS COUNTING */}
      {step === "board" && destination && farePreview && (
        <div className="stack-10">
          <div
            className="moryon-card pad-12 stack-4"
            style={{
              background: "var(--surface-2)",
              fontSize: "0.75rem",
              fontVariantNumeric: "tabular-nums"
            }}
          >
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              TRIP SUMMARY ·{" "}
              {user
                ? `SIGNED IN AS ${(profile?.displayName || user?.email || "USER").toUpperCase()}`
                : "DEVICE GPS MODE"}
            </div>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ color: "var(--ink-soft)" }}>Start (Phone GPS)</span>
              <strong style={{ textAlign: "right" }}>
                {hasRealOriginGps && originLat !== null && originLng !== null
                  ? `${originLabel} (${originLat.toFixed(4)}, ${originLng.toFixed(4)})`
                  : "Locks on first real GPS fix"}
              </strong>
            </div>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ color: "var(--ink-soft)" }}>Destination</span>
              <strong style={{ textAlign: "right" }}>
                {destination.name} ({destination.municipality})
              </strong>
            </div>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ color: "var(--ink-soft)" }}>Dest WGS84 / Geofence</span>
              <span>
                {destination.lat.toFixed(5)}°, {destination.lng.toFixed(5)}° ·{" "}
                {destination.geofenceRadiusM} m
              </span>
            </div>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ color: "var(--ink-soft)" }}>Vehicle</span>
              <strong>
                {vehicleType === "jeepney" ? "🚌 Jeepney" : "🛺 Tricycle"}
                {vehicleType === "tricycle"
                  ? ` · ${tricycleTripType === "special" ? "Special" : "Regular"} (${passengerCount} pax)`
                  : selectedRoute
                    ? ` · ${selectedRoute.code}`
                    : ""}
              </strong>
            </div>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ color: "var(--ink-soft)" }}>Passenger Class</span>
              <strong>
                {passengerType === "discounted"
                  ? "Student · Senior · PWD (20% Off)"
                  : "Regular"}
              </strong>
            </div>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ color: "var(--ink-soft)" }}>Approved Fare Preview</span>
              <strong
                style={{
                  color:
                    farePreview.available && !previewNeedsRealGps ? "#0d9488" : "#b45309"
                }}
              >
                {previewNeedsRealGps
                  ? "Computes live once GPS locks"
                  : farePreview.available && farePreview.finalFarePhp !== null
                    ? `${formatPeso(farePreview.finalFarePhp)}${
                        isOfficialDaytimePerPaxMatrix && passengerCount > 1
                          ? `/pax (${formatPeso(Math.round(farePreview.finalFarePhp * passengerCount * 100) / 100)} total)`
                          : isFixedPointFare
                            ? " (Official Fixed)"
                            : " (Est.)"
                      }`
                    : "Unavailable (no guessed price)"}
              </strong>
            </div>
          </div>

          <div
            className="moryon-card pad-14 stack-8"
            style={{
              borderColor: "var(--primary)",
              background: "var(--primary-soft)"
            }}
          >
            <div className="stack-2">
              <div className="title-sm" style={{ color: "var(--primary)", fontSize: "1rem" }}>
                Are you inside the vehicle now?
              </div>
              <div className="body-sm" style={{ fontWeight: 600 }}>
                Nasa loob ka na ba ng sasakyan?
              </div>
            </div>
            <div className="body-sm" style={{ fontSize: "0.75rem" }}>
              Confirm the vehicle matching Step 2 (
              <strong>{vehicleType === "jeepney" ? "Jeepney" : "Tricycle"}</strong>).{" "}
              <strong>Zero fake counting:</strong> distance &amp; fare begin counting
              automatically ONLY after you confirm AND real physical smartphone GPS movement
              (≥ 15 m, ≥ 4 km/h) is detected. Tracking stops automatically on arrival at{" "}
              <strong>{destination.name}</strong>.
            </div>

            {boardingNote && (
              <div
                className="gps-warning-box danger"
                data-testid="smart_ride_boarding_mismatch_warn"
              >
                {boardingNote}
              </div>
            )}

            <div className="stack-6">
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
                🚌 Yes, I&apos;m riding a Jeepney — Start Auto Counting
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
                🛺 Yes, I&apos;m riding a Tricycle — Start Auto Counting
              </button>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", padding: "0 12px" }}
                  onClick={() => setStep("fare_preview")}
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

          <div className="body-sm" style={{ fontSize: "0.69rem", color: "var(--ink-soft)" }}>
            <strong>Privacy &amp; Accuracy:</strong> Uses strictly your smartphone&apos;s
            validated WGS84 GPS fixes (rejects mock/jump/drift fixes). You can end or cancel
            anytime.
          </div>
        </div>
      )}
    </ModalSheet>
  );
};
