import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createInitialGpsFilterState } from "./.bundles/gpsEngine.bundle.mjs";
import {
  SMART_RIDE_THRESHOLDS,
  applySmartRideGpsFix,
  canStartNewSmartRideSession,
  createSmartRideSession,
  evaluateArrivalGeofence,
  evaluateSmartRideDirection,
  finalizeSmartRideSession,
  resolveFareCalculatorDistanceKm,
  validateAndBuildDestination
} from "./.bundles/smartRideEngine.bundle.mjs";

const MUNI_DESTINATIONS = [
  { name: "Boac Cathedral", municipality: "Boac", lat: 13.4466, lng: 121.8417 },
  { name: "Mogpog Town Plaza", municipality: "Mogpog", lat: 13.4747, lng: 121.8602 },
  { name: "Gasan Public Market", municipality: "Gasan", lat: 13.3266, lng: 121.8473 },
  { name: "Buenavista Poblacion", municipality: "Buenavista", lat: 13.2554, lng: 121.9438 },
  { name: "Torrijos Town Center", municipality: "Torrijos", lat: 13.3212, lng: 122.0837 },
  { name: "Santa Cruz Town Center", municipality: "Santa Cruz", lat: 13.4767, lng: 122.0282 }
];

const APPROVED_JEEPNEY_RULE = {
  id: "rule_puj_test",
  version: 1,
  title: "Marinduque PUJ Test Rule",
  vehicleType: "jeepney",
  municipality: "All",
  calculationType: "distance_based",
  status: "approved",
  effectiveStartDate: "2026-01-01",
  effectiveEndDate: null,
  isActive: true,
  baseFareRegular: 13,
  baseDistanceKm: 4,
  additionalPerKmFare: 1.8,
  minimumFareRegular: 13,
  fareRoundingMode: "nearest_quarter",
  discountEligible: true,
  discountPercentage: 20,
  sourceReference: "Approved Test Tariff",
  approvedBy: "Authorized Monitor",
  approvedAtMs: Date.parse("2026-06-01T08:00:00+08:00"),
  createdBy: "Authorized Monitor",
  createdAtMs: Date.parse("2026-06-01T08:00:00+08:00"),
  updatedAtMs: Date.parse("2026-06-01T08:00:00+08:00")
};

function rawFix(lat, lng, tMs, extra = {}) {
  return {
    latitude: lat,
    longitude: lng,
    accuracy: 10,
    altitude: null,
    altitudeAccuracy: null,
    speed: 6.5, // ~23.4 km/h
    heading: 0,
    deviceTimestamp: tMs,
    receivedTimestamp: tMs,
    provider: "gps",
    isMock: false,
    ...extra
  };
}

describe("SmartRideEngine — Marinduque Destinations & Broad-Area Precision", () => {
  it("supports verified destinations across all 6 Marinduque municipalities and rejects invalid coordinates", () => {
    for (const m of MUNI_DESTINATIONS) {
      const built = validateAndBuildDestination({
        name: m.name,
        municipality: m.municipality,
        lat: m.lat,
        lng: m.lng,
        sourceKind: "place"
      });
      assert.equal(built.valid, true, `Expected ${m.municipality} destination valid`);
      assert.equal(built.destination.isBroadArea, false);
    }

    const broadMuni = validateAndBuildDestination({
      name: "Torrijos",
      municipality: "Torrijos",
      lat: 13.3212,
      lng: 122.0837,
      sourceKind: "municipality"
    });
    assert.equal(broadMuni.valid, true);
    assert.equal(broadMuni.destination.isBroadArea, true);
    assert.ok(broadMuni.destination.geofenceRadiusM > SMART_RIDE_THRESHOLDS.defaultPlaceGeofenceM);

    const refined = validateAndBuildDestination({
      name: "Torrijos",
      municipality: "Torrijos",
      lat: 13.3212,
      lng: 122.0837,
      sourceKind: "municipality",
      adjustedByUser: true
    });
    assert.equal(refined.valid, true);
    assert.equal(refined.destination.isBroadArea, false);

    const outside = validateAndBuildDestination({
      name: "Manila",
      municipality: "Manila",
      lat: 14.5995,
      lng: 120.9842,
      sourceKind: "search"
    });
    assert.equal(outside.valid, false);
  });
});

describe("SmartRideEngine — Session Lifecycle, Movement Trigger, GPS Filtering & Arrival", () => {
  const baseT = Date.parse("2026-06-15T10:00:00+08:00");
  const dest = validateAndBuildDestination({
    name: "Mogpog Town Plaza",
    municipality: "Mogpog",
    lat: 13.4747,
    lng: 121.8602,
    sourceKind: "place"
  }).destination;

  it("blocks duplicate active sessions and waits for real movement before tracking_active", () => {
    let sess = createSmartRideSession({
      vehicleType: "jeepney",
      passengerType: "regular",
      originLabel: "Boac Town",
      originLat: 13.4466,
      originLng: 121.8417,
      destination: dest,
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT
    });
    assert.equal(sess.status, "waiting_for_movement");
    assert.equal(canStartNewSmartRideSession(sess), false);

    let filter = createInitialGpsFilterState();

    // First fix at origin (no distance yet, low speed) -> stays waiting_for_movement
    let step = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(13.4466, 121.8417, baseT + 2000, { speed: 0.2 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 2000
    });
    sess = step.session;
    filter = step.nextFilterState;
    assert.equal(sess.movementConfirmed, false);
    assert.equal(sess.status, "waiting_for_movement");

    // Stationary jitter of 1m -> suppressed, still waiting_for_movement
    step = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(13.44661, 121.8417, baseT + 6000, { speed: 0.1 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 6000
    });
    sess = step.session;
    filter = step.nextFilterState;
    assert.equal(sess.movementConfirmed, false);
    assert.ok(sess.driftSuppressedCount >= 1);

    // Real vehicle movement ~200m north at 25 km/h within continuous GPS window -> tracking_active
    step = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(13.4484, 121.8424, baseT + 24_000, { speed: 7.0, heading: null }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 24_000
    });
    sess = step.session;
    filter = step.nextFilterState;
    assert.equal(step.movementJustConfirmed, true);
    assert.equal(sess.movementConfirmed, true);
    assert.equal(sess.status, "tracking_active");
    assert.ok(sess.distanceMeters > 150);
    assert.equal(sess.points.length, 2);
    assert.ok(typeof sess.heading === "number" && (sess.heading < 45 || sess.heading > 315));
    assert.ok(typeof sess.speedKmh === "number" && sess.speedKmh > 20);
    assert.equal(sess.elapsedSec, 24);

    // Continue another ~280m cleanly
    step = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(13.4509, 121.8434, baseT + 44_000, { speed: 7.0, heading: null }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 44_000
    });
    sess = step.session;
    filter = step.nextFilterState;
    assert.ok(sess.distanceMeters > 400);
    assert.equal(sess.points.length, 3);
    assert.equal(sess.elapsedSec, 44);

    // 70s blackout gap (> 60s jeepney gap threshold) increments gapCount without blindly inflating distance
    const distBeforeGap = sess.distanceMeters;
    step = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(13.454, 121.845, baseT + 114_000, { speed: 7.0 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 114_000
    });
    sess = step.session;
    assert.equal(sess.gapCount, 1);
    assert.equal(sess.distanceMeters, distBeforeGap);
  });

  it("rejects impossible GPS teleport jumps and completes only when stopped inside destination geofence", () => {
    let sess = createSmartRideSession({
      vehicleType: "jeepney",
      passengerType: "discounted",
      originLabel: "Boac Town",
      originLat: 13.4466,
      originLng: 121.8417,
      destination: dest,
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT
    });
    let filter = createInitialGpsFilterState();

    // Realistic journey checkpoints along Boac -> Mogpog (~3.7 km)
    const waypoints = [
      [13.4466, 121.8417, 2_000, 6.0],
      [13.4555, 121.8465, 90_000, 9.0],
      [13.465, 121.853, 180_000, 9.0],
      // Brief traffic stop mid-way (NOT at destination) -> must NOT end ride
      [13.46505, 121.85302, 210_000, 0.0]
    ];
    for (const [lat, lng, dt, spd] of waypoints) {
      const r = applySmartRideGpsFix({
        session: sess,
        filterState: filter,
        rawReading: rawFix(lat, lng, baseT + dt, { speed: spd }),
        rules: [APPROVED_JEEPNEY_RULE],
        nowMs: baseT + dt
      });
      sess = r.session;
      filter = r.nextFilterState;
      assert.equal(r.shouldAutoComplete, false);
    }

    // Impossible jump to Torrijos 25 km away in 3 seconds -> blocked
    const jumpRes = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(13.3212, 122.0837, baseT + 213_000, { speed: 120 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 213_000
    });
    sess = jumpRes.session;
    filter = jumpRes.nextFilterState;
    assert.equal(sess.rejectedJumpCount, 1);

    // Passing fast through destination geofence -> does NOT complete while speeding
    const fastPass = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(dest.lat, dest.lng, baseT + 310_000, { speed: 11.0 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 310_000
    });
    sess = fastPass.session;
    filter = fastPass.nextFilterState;
    assert.equal(fastPass.shouldAutoComplete, false);

    // Stop inside destination geofence and dwell >= arrivalDwellSec
    const stop1 = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(dest.lat + 0.0001, dest.lng, baseT + 315_000, { speed: 0.4 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 315_000
    });
    sess = stop1.session;
    filter = stop1.nextFilterState;
    assert.equal(stop1.shouldAutoComplete, false);

    const stop2 = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: rawFix(dest.lat + 0.00012, dest.lng, baseT + 325_000, { speed: 0.2 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 325_000
    });
    sess = stop2.session;
    filter = stop2.nextFilterState;
    assert.equal(stop2.shouldAutoComplete, true);

    const outcome = finalizeSmartRideSession({
      session: sess,
      completionStatus: "completed",
      completionReason: "Automatic geofence arrival confirmed",
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 325_000
    });
    assert.ok(outcome);
    assert.equal(outcome.historyRecord.completionStatus, "completed");
    assert.equal(outcome.historyRecord.fareCalculation.available, true);
    assert.equal(outcome.historyRecord.fareCalculation.discountApplied, true);

    // Duplicate completion guard: second finalization must return null
    const duplicate = finalizeSmartRideSession({
      session: outcome.finalSession,
      completionStatus: "completed",
      completionReason: "Duplicate trigger",
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 330_000
    });
    assert.equal(duplicate, null);
  });

  it("prompts for manual arrival confirmation when inside geofence with low GPS accuracy", () => {
    const initialArrival = {
      geofenceRadiusM: 90,
      distanceToDestinationM: null,
      insideGeofence: false,
      consecutiveInsideCount: 0,
      enteredGeofenceAtMs: null,
      dwellSeconds: 0,
      stoppedOrLowSpeed: false,
      accuracySufficientForAuto: true,
      needsManualConfirmation: false,
      manualPromptDismissedAtMs: null
    };
    const r1 = evaluateArrivalGeofence({
      prevArrival: initialArrival,
      destination: dest,
      lat: dest.lat,
      lng: dest.lng,
      accuracyM: 65,
      speedKmh: 0.5,
      stationaryHint: true,
      movementConfirmed: true,
      nowMs: baseT
    });
    const r2 = evaluateArrivalGeofence({
      prevArrival: r1.arrival,
      destination: dest,
      lat: dest.lat,
      lng: dest.lng,
      accuracyM: 65,
      speedKmh: 0.2,
      stationaryHint: true,
      movementConfirmed: true,
      nowMs: baseT + 10_000
    });
    assert.equal(r2.shouldAutoComplete, false);
    assert.equal(r2.arrival.needsManualConfirmation, true);
    assert.equal(r2.nextStatusHint, "arrival_unconfirmed");
  });

  it("supports cancel ride cleanly without charging a final fare", () => {
    const sess = createSmartRideSession({
      vehicleType: "tricycle",
      passengerType: "regular",
      tricycleTripType: "regular",
      originLabel: "Boac",
      originLat: 13.4466,
      originLng: 121.8417,
      destination: dest,
      rules: [],
      nowMs: baseT
    });
    const cancelled = finalizeSmartRideSession({
      session: sess,
      completionStatus: "cancelled",
      completionReason: "Passenger cancelled",
      rules: [],
      nowMs: baseT + 5000
    });
    assert.ok(cancelled);
    assert.equal(cancelled.historyRecord.completionStatus, "cancelled");
    assert.equal(cancelled.historyRecord.fareCalculation.finalFarePhp, null);
  });

  it("resolves Fare Calculator distance from real-time GPS, active route choice, or manual input", () => {
    const smartRes = resolveFareCalculatorDistanceKm({
      sourceMode: "live_gps",
      smartRideDistanceMeters: 3420,
      activePlanDistanceKm: 5.2
    });
    assert.equal(smartRes.resolvedSource, "smart_ride_gps");
    assert.equal(smartRes.distanceKm, 3.42);

    const liveToTarget = resolveFareCalculatorDistanceKm({
      sourceMode: "live_gps",
      liveGpsLat: 13.4466,
      liveGpsLng: 121.8417,
      targetLat: 13.4747,
      targetLng: 121.8602,
      activePlanDistanceKm: 4.9
    });
    assert.equal(liveToTarget.resolvedSource, "live_gps_to_target");
    assert.ok(liveToTarget.distanceKm > 3.5 && liveToTarget.distanceKm < 6.0);

    const routeRes = resolveFareCalculatorDistanceKm({
      sourceMode: "route_choice",
      activePlanDistanceKm: 8.75,
      selectedRouteDistanceKm: 12.0
    });
    assert.equal(routeRes.resolvedSource, "active_route");
    assert.equal(routeRes.distanceKm, 8.75);

    const manualRes = resolveFareCalculatorDistanceKm({
      sourceMode: "manual",
      manualDistanceKm: 6.45
    });
    assert.equal(manualRes.resolvedSource, "manual");
    assert.equal(manualRes.distanceKm, 6.45);
  });

  it("upgrades Smart Ride origin coordinates cleanly when a coarse initial fix refines to GNSS without false km", () => {
    const sess0 = createSmartRideSession({
      vehicleType: "tricycle",
      passengerType: "regular",
      tricycleTripType: "regular",
      originLabel: "Awaiting Real Phone GPS",
      originLat: null,
      originLng: null,
      destination: dest,
      rules: [],
      nowMs: baseT
    });
    assert.equal(sess0.originLat, null);
    assert.equal(sess0.originLng, null);

    // Coarse initial fix (90m)
    const r1 = applySmartRideGpsFix({
      session: sess0,
      filterState: createInitialGpsFilterState(),
      rawReading: rawFix(13.446, 121.841, baseT + 1000, { accuracy: 90, speed: 0 }),
      rules: [],
      nowMs: baseT + 1000
    });
    assert.equal(r1.session.originLat, 13.446);
    assert.equal(r1.session.distanceMeters, 0);

    // Crisp GNSS lock (~55m offset while stationary) -> refines starting point cleanly with 0m added
    const r2 = applySmartRideGpsFix({
      session: r1.session,
      filterState: r1.nextFilterState,
      rawReading: rawFix(13.4465, 121.8411, baseT + 3000, { accuracy: 7, speed: 0 }),
      rules: [],
      nowMs: baseT + 3000
    });
    assert.equal(r2.session.originLat, 13.4465);
    assert.equal(r2.session.originLng, 121.8411);
    assert.equal(r2.session.distanceMeters, 0);
    assert.equal(r2.session.movementConfirmed, false);
    assert.equal(r2.session.points.length, 1);
    assert.equal(r2.session.points[0].lat, 13.4465);
  });

  it("seeds real-time phone coordinates seamlessly on Smart Ride boarding and measures 1st vehicle movement with zero false gap", () => {
    // Non-default passenger position (Santa Cruz) -> verifies real phone location maps directly to Smart Ride origin
    const paxLat = 13.4767;
    const paxLng = 122.0282;
    const farDest = validateAndBuildDestination({
      name: "Torrijos Town Center",
      municipality: "Torrijos",
      lat: 13.3212,
      lng: 122.0837,
      source: "saved"
    });
    assert.ok(farDest.destination);

    const baseSession = createSmartRideSession({
      vehicleType: "jeepney",
      passengerType: "regular",
      originLabel: "Santa Cruz Public Market",
      originLat: paxLat,
      originLng: paxLng,
      destination: farDest.destination,
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT
    });

    // Step 1: Seed active live phone GPS fix on boarding
    const seedRaw = rawFix(paxLat, paxLng, baseT + 500, { accuracy: 7, speed: 0.2 });
    const seeded = applySmartRideGpsFix({
      session: baseSession,
      filterState: createInitialGpsFilterState(),
      rawReading: seedRaw,
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 500
    });

    assert.equal(seeded.session.originLat, paxLat);
    assert.equal(seeded.session.originLng, paxLng);
    assert.equal(seeded.session.points.length, 1);
    assert.ok(seeded.session.lastFixMs > 0);
    assert.ok(seeded.session.displayLocation !== null);
    assert.equal(seeded.session.distanceMeters, 0);
    assert.equal(seeded.session.movementConfirmed, false);

    // Step 2: Simulate beginSmartRideGpsStream(seeded.session, false) filter reconstruction
    const handoffFilter = createInitialGpsFilterState(seeded.session.points[0]);
    handoffFilter.sequenceNumber = seeded.session.sequenceNumber || 0;
    handoffFilter.forceGapOnNext = false;
    handoffFilter.lastAcceptedRaw = seeded.session.rawLocation;

    // Duplicate hardware timestamp from cached chip is deduplicated safely without phantom km
    const dup = applySmartRideGpsFix({
      session: seeded.session,
      filterState: handoffFilter,
      rawReading: rawFix(paxLat, paxLng, baseT + 500, { accuracy: 7, speed: 0.2 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 1500
    });
    assert.equal(dup.session.distanceMeters, 0);
    assert.equal(dup.session.gapCount, 0);

    // Step 3: Real vehicle movement (~122m north at ~7 m/s = 25.2 km/h after 18s)
    const moveRes = applySmartRideGpsFix({
      session: dup.session,
      filterState: dup.nextFilterState,
      rawReading: rawFix(13.4778, paxLng, baseT + 18_500, { accuracy: 6, speed: 7.0 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 18_500
    });

    assert.equal(moveRes.session.gapCount, 0);
    assert.equal(moveRes.session.movementConfirmed, true);
    assert.equal(moveRes.session.status, "tracking_active");
    assert.ok(moveRes.session.distanceMeters > 105 && moveRes.session.distanceMeters < 140);
    // Origin stays anchored at exact passenger boarding coordinate while live marker moves
    assert.equal(moveRes.session.originLat, paxLat);
    assert.equal(moveRes.session.originLng, paxLng);
    assert.ok(moveRes.session.displayLocation.lat > paxLat);
  });

  it("computes WGS84 geodesic km and direction guidance accurately without false moving_away while stationary", () => {
    const boacLat = 13.4466;
    const boacLng = 121.8417;
    const mogpogLat = 13.4747;
    const mogpogLng = 121.8602;

    // 1. Stationary with speedKmh === null and arbitrary compass heading must NOT emit moving_away
    const stationaryNullSpeed = evaluateSmartRideDirection({
      userLat: boacLat,
      userLng: boacLng,
      destLat: mogpogLat,
      destLng: mogpogLng,
      travelHeadingDeg: 210, // Opposite direction compass noise while parked
      speedKmh: null
    });
    assert.equal(stationaryNullSpeed.alignment, "stationary");
    assert.equal(stationaryNullSpeed.destCompass, "NE");
    assert.ok(stationaryNullSpeed.bearingToDestDeg >= 25 && stationaryNullSpeed.bearingToDestDeg <= 45);
    assert.equal(stationaryNullSpeed.arrowRotationDeg, stationaryNullSpeed.bearingToDestDeg);

    // 2. Moving toward destination (~33° bearing) reports on_course
    const movingOnCourse = evaluateSmartRideDirection({
      userLat: boacLat,
      userLng: boacLng,
      destLat: mogpogLat,
      destLng: mogpogLng,
      travelHeadingDeg: 35,
      speedKmh: 22.0
    });
    assert.equal(movingOnCourse.alignment, "on_course");

    // 3. Moving South (195°) when destination is NE (33°) accurately flags moving_away
    const movingAway = evaluateSmartRideDirection({
      userLat: boacLat,
      userLng: boacLng,
      destLat: mogpogLat,
      destLng: mogpogLng,
      travelHeadingDeg: 195,
      speedKmh: 20.0
    });
    assert.equal(movingAway.alignment, "moving_away");

    // 4. Starting awaiting GPS (originLat: null) updates estimatedRouteDistanceKm cleanly on first real fix
    const baseT = Date.parse("2026-06-15T12:00:00+08:00");
    const dest = validateAndBuildDestination({
      name: "Mogpog Town Plaza",
      municipality: "Mogpog",
      lat: mogpogLat,
      lng: mogpogLng,
      sourceKind: "place"
    });
    assert.equal(dest.valid, true);
    const awaiting = createSmartRideSession({
      vehicleType: "jeepney",
      passengerType: "regular",
      originLabel: "Awaiting Real Phone GPS",
      originLat: null,
      originLng: null,
      destination: dest.destination,
      estimatedRouteDistanceKm: 0,
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT
    });
    assert.equal(awaiting.estimatedRouteDistanceKm, 0);

    const firstLock = applySmartRideGpsFix({
      session: awaiting,
      filterState: createInitialGpsFilterState(),
      rawReading: rawFix(boacLat, boacLng, baseT + 1000, { accuracy: 8, speed: 0.0 }),
      rules: [APPROVED_JEEPNEY_RULE],
      nowMs: baseT + 1000
    });
    assert.equal(firstLock.session.originLat, boacLat);
    assert.equal(firstLock.session.originLng, boacLng);
    assert.ok(
      firstLock.session.estimatedRouteDistanceKm >= 3.5 &&
        firstLock.session.estimatedRouteDistanceKm <= 4.0,
      `Expected Boac→Mogpog geodesic km ~3.7, got ${firstLock.session.estimatedRouteDistanceKm}`
    );
  });
});
