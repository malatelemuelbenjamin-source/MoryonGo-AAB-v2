import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  MAX_RIDE_LOGS,
  buildRideLogFromInput,
  buildRideLogFromRecordedGpsTrip,
  buildRideLogFromSmartRide,
  buildRideLogFromTripPlan,
  computeRideLogStats,
  filterAndSortRideLogs,
  formatRideLogsCsv,
  mergeAndSyncLegacyRideLogs,
  readRideLogsFromStorage,
  sanitizeRideLogEntry,
  writeRideLogsToStorage
} from "./.bundles/rideLogService.bundle.mjs";

function installMockLocalStorage() {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(String(k), String(v));
    },
    removeItem: (k) => {
      store.delete(String(k));
    },
    clear: () => {
      store.clear();
    }
  };
  return () => {
    globalThis.localStorage = prev;
  };
}

describe("RideLogService — LocalStorage Persistence, Migration, Filtering & Stats", () => {
  let restoreStorage = null;

  beforeEach(() => {
    restoreStorage = installMockLocalStorage();
  });

  afterEach(() => {
    if (restoreStorage) restoreStorage();
    restoreStorage = null;
  });

  it("saves, reads, sanitizes, deduplicates, and caps Ride Logs in localStorage", () => {
    const t1 = Date.parse("2026-12-07T08:30:00+08:00");
    const t2 = Date.parse("2026-12-07T14:15:00+08:00");

    const manual = buildRideLogFromInput({
      source: "manual",
      vehicleType: "jeepney",
      passengerType: "regular",
      originName: "Boac Public Market",
      destinationName: "Gasan Public Market",
      destinationMunicipality: "Gasan",
      routeId: "boac_gasan",
      routeCode: "MRQ-BG",
      routeName: "Boac - Gasan Coastal",
      distanceKm: 13.4,
      durationSec: 1500,
      farePhp: 30,
      fareStatus: "user_paid",
      notes: "Body #14",
      endedAtMs: t1
    });

    const calc = buildRideLogFromInput({
      source: "fare_calculator",
      vehicleType: "tricycle",
      passengerType: "discounted",
      tricycleTripType: "regular",
      passengerCount: 1,
      originName: "Boac Town Center",
      destinationName: "Bantad",
      destinationMunicipality: "Boac",
      routeName: "Ilaya II Zone - Bantad",
      distanceKm: 2.3,
      durationSec: 420,
      farePhp: 20,
      fareStatus: "approved_estimate",
      ruleTitle: "Boac MTRB Ilaya II",
      ruleVersion: 1,
      endedAtMs: t2
    });

    writeRideLogsToStorage([manual, calc], "test.rideLogs");
    const loaded = readRideLogsFromStorage("test.rideLogs");
    assert.equal(loaded.length, 2);
    // Newest first
    assert.equal(loaded[0].id, calc.id);
    assert.equal(loaded[1].id, manual.id);
    assert.equal(loaded[1].routeCode, "MRQ-BG");
    assert.equal(loaded[1].farePhp, 30);

    // Corrupted entries are dropped cleanly
    globalThis.localStorage.setItem(
      "test.rideLogs",
      JSON.stringify([loaded[0], { id: "bad_empty_origin" }, null, "corrupt", loaded[0]])
    );
    const sanitized = readRideLogsFromStorage("test.rideLogs");
    assert.equal(sanitized.length, 1);
    assert.equal(sanitized[0].id, calc.id);
    assert.equal(sanitizeRideLogEntry({ id: "x", originName: "", destinationName: "B" }), null);

    // Respects MAX_RIDE_LOGS cap
    const many = Array.from({ length: MAX_RIDE_LOGS + 25 }, (_, i) =>
      buildRideLogFromInput({
        vehicleType: "jeepney",
        originName: `Stop A ${i}`,
        destinationName: `Stop B ${i}`,
        distanceKm: 2,
        farePhp: 13,
        endedAtMs: t1 + i * 1000
      })
    );
    const written = writeRideLogsToStorage(many, "test.rideLogs");
    assert.equal(written.length, MAX_RIDE_LOGS);
  });

  it("converts Smart Ride, GPS Meter, and Trip Plan records and merges without duplicates", () => {
    const baseMs = Date.parse("2026-12-07T09:00:00+08:00");
    const smartRide = {
      id: "srh_1",
      sessionId: "sride_1",
      tripCode: "SR-1001",
      createdAtMs: baseMs + 600_000,
      startedAtMs: baseMs,
      endedAtMs: baseMs + 600_000,
      manilaTimestamp: "Dec 7, 2026, 09:10 AM PHT",
      vehicleType: "jeepney",
      passengerType: "regular",
      tricycleTripType: "regular",
      passengerCount: 1,
      selectedRouteId: "boac_mogpog",
      selectedRouteName: "Boac - Mogpog Highway",
      originName: "Boac Town Center",
      originLat: 13.4466,
      originLng: 121.8417,
      destinationName: "Mogpog Town Plaza",
      destinationMunicipality: "Mogpog",
      destinationLat: 13.4747,
      destinationLng: 121.8602,
      distanceKm: 5.42,
      durationSec: 600,
      avgSpeedKmh: 32.5,
      gapCount: 0,
      rejectedJumpCount: 0,
      pointCount: 2,
      sampledPath: [
        { lat: 13.4466, lng: 121.8417, ts: baseMs, acc: 8 },
        { lat: 13.4747, lng: 121.8602, ts: baseMs + 600_000, acc: 8 }
      ],
      fareCalculation: {
        available: true,
        isEstimated: false,
        finalFarePhp: 15.75,
        baseFarePhp: 13,
        distanceFarePhp: 2.75,
        extraPassengerFarePhp: 0,
        nightSurchargePhp: 0,
        discountAmountPhp: 0,
        discountApplied: false,
        discountRatePct: 0,
        fareBasisLabel: "Approved PUJ Distance Rule",
        unavailableReason: null,
        ruleSnapshot: {
          sourceKind: "smart_fare_rule",
          ruleId: "rule_1",
          version: 2,
          title: "Marinduque PUJ",
          vehicleType: "jeepney",
          municipality: "All",
          calculationType: "distance_based",
          effectiveStartDate: "2026-01-01",
          effectiveEndDate: null,
          baseFareRegular: 13,
          baseDistanceKm: 4,
          additionalPerKmFare: 1.8,
          minimumFareRegular: 13,
          fareRoundingMode: "nearest_quarter",
          discountEligible: true,
          discountPercentage: 20,
          nightSurchargeApplied: false,
          sourceReference: "LTFRB Memo",
          approvedBy: "Monitor",
          approvedAtMs: baseMs,
          capturedAtMs: baseMs
        },
        calculatedAtMs: baseMs + 600_000,
        manilaTimestamp: "Dec 7, 2026, 09:10 AM PHT"
      },
      completionStatus: "completed",
      completionReason: "Arrived at destination"
    };

    const cancelledSmartRide = {
      ...smartRide,
      id: "srh_cancelled",
      completionStatus: "cancelled"
    };

    const gpsTrip = {
      id: "gpstrip_1",
      mode: "tricycle",
      originLabel: "Boac Cathedral",
      destinationLabel: "Mercado",
      distanceKm: 1.65,
      farePhp: 15,
      fareType: "regular",
      elapsedSec: 240,
      points: [
        { lat: 13.446, lng: 121.841, ts: baseMs - 100_000, acc: 10 },
        { lat: 13.448, lng: 121.845, ts: baseMs - 50_000, acc: 10 }
      ],
      startedAtMs: baseMs - 240_000,
      endedAtMs: baseMs - 10_000
    };

    const srLog = buildRideLogFromSmartRide(smartRide, [
      { id: "boac_mogpog", code: "BM-01", name: "Boac - Mogpog Highway" }
    ]);
    assert.equal(srLog.routeCode, "BM-01");
    assert.equal(srLog.farePhp, 15.75);
    assert.equal(srLog.fareStatus, "approved_final");
    assert.equal(srLog.sampledPath.length, 2);

    const gpsLog = buildRideLogFromRecordedGpsTrip(gpsTrip);
    assert.equal(gpsLog.vehicleType, "tricycle");
    assert.equal(gpsLog.farePhp, 15);
    assert.equal(gpsLog.fareStatus, "meter_rate");

    const planLog = buildRideLogFromTripPlan(
      {
        fromName: "Boac",
        toName: "Balanacan Port",
        totalMinutes: 34,
        totalDistanceKm: 17.8,
        walkKm: 0.2,
        totalFare: 40,
        hasUnverifiedFare: false,
        transfers: 0,
        fareType: "regular",
        primaryMode: "jeepney",
        legs: [
          {
            type: "ride",
            instructionType: "public_transit",
            mode: "jeepney",
            routeId: "r_balanacan",
            routeCode: "MRQ-BAL",
            routeName: "Boac - Balanacan",
            fromName: "Boac",
            toName: "Balanacan Port",
            km: 17.6,
            min: 32,
            fare: 40
          }
        ],
        geometry: [
          [121.8417, 13.4466],
          [121.8685, 13.533]
        ]
      },
      [],
      { farePaidPhp: 45, nowMs: baseMs + 900_000 }
    );
    assert.equal(planLog.farePhp, 45);
    assert.equal(planLog.fareStatus, "user_paid");
    assert.equal(planLog.routeCode, "MRQ-BAL");
    assert.equal(planLog.legsSummary?.length, 1);

    const firstMerge = mergeAndSyncLegacyRideLogs(
      [planLog],
      [smartRide, cancelledSmartRide],
      [gpsTrip],
      [{ id: "boac_mogpog", code: "BM-01", name: "Boac - Mogpog Highway" }]
    );
    assert.equal(firstMerge.changed, true);
    assert.equal(firstMerge.logs.length, 3); // cancelled skipped

    const secondMerge = mergeAndSyncLegacyRideLogs(
      firstMerge.logs,
      [smartRide, cancelledSmartRide],
      [gpsTrip]
    );
    assert.equal(secondMerge.changed, false);
    assert.equal(secondMerge.logs.length, 3);
  });

  it("filters, sorts, computes historical fare stats, and exports CSV", () => {
    const t0 = Date.parse("2026-12-07T07:00:00+08:00");
    const logs = [
      buildRideLogFromInput({
        vehicleType: "jeepney",
        originName: "Boac",
        destinationName: "Torrijos",
        routeName: "Boac - Torrijos",
        distanceKm: 32.5,
        durationSec: 3600,
        farePhp: 85,
        endedAtMs: t0
      }),
      buildRideLogFromInput({
        vehicleType: "tricycle",
        originName: "Boac Plaza",
        destinationName: "Santol",
        routeName: "Ilaya II - Santol",
        distanceKm: 2.5,
        durationSec: 400,
        farePhp: 25,
        endedAtMs: t0 + 100_000
      }),
      buildRideLogFromInput({
        vehicleType: "ferry",
        originName: "Balanacan Port",
        destinationName: "Lucena",
        routeName: "Starhorse RORO",
        distanceKm: 38.0,
        durationSec: 9000,
        farePhp: null,
        fareStatus: "unavailable",
        endedAtMs: t0 + 200_000
      })
    ];

    const stats = computeRideLogStats(logs);
    assert.equal(stats.totalRides, 3);
    assert.equal(stats.totalDistanceKm, 73);
    assert.equal(stats.totalFarePhp, 110);
    assert.equal(stats.averageFarePhp, 55);
    assert.equal(stats.byMode.jeepney, 1);
    assert.equal(stats.byMode.tricycle, 1);
    assert.equal(stats.byMode.ferry, 1);

    const bySearch = filterAndSortRideLogs(logs, { query: "ilaya" });
    assert.equal(bySearch.length, 1);
    assert.equal(bySearch[0].destinationName, "Santol");

    const highestFare = filterAndSortRideLogs(logs, { sortBy: "highest_fare" });
    assert.equal(highestFare[0].farePhp, 85);

    const csv = formatRideLogsCsv(logs);
    assert.match(csv, /Timestamp \(PHT\),Trip Code,Source,Mode/);
    assert.match(csv, /Boac - Torrijos/);
    assert.match(csv, /85\.00/);
  });
});
