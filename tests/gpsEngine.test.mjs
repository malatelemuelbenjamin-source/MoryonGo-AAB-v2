import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CRS_WGS84,
  CANONICAL_SESSION_THRESHOLDS,
  DEFAULT_TRACKING_POLICIES,
  buildLogicalLocationRecord,
  calculateBearing,
  calculateDistance,
  calculateLocationAccuracy,
  computeAdaptiveSyncIntervalMs,
  computeJourneyStats,
  createInitialGpsFilterState,
  deriveCanonicalSessionState,
  detectLikelyLatLngReversal,
  evaluateGpsFix,
  formatCompassDirection,
  formatGpsStatusHeadline,
  hasFreshLiveGpsFix,
  normalizeCoordinate,
  pointInGeoJsonRing,
  pointInLatLngPolygon,
  resolveMarinduqueAreaContext,
  segmentJourneyPath,
  shouldAcceptIncomingSyncRecord,
  thinJourneyPointsPreservingGaps,
  toGeoJSONCoordinate,
  validateCoordinate,
  validateLatitude,
  validateLongitude
} from "/tmp/gpsEngine.bundle.mjs";

// Real verified Marinduque WGS84 reference coordinates
const BOAC_TOWN = { lat: 13.44661, lng: 121.84173 };
const MOGPOG_TOWN = { lat: 13.4747, lng: 121.8602 };
const BALANACAN_PORT = { lat: 13.5356, lng: 121.8628 };
const SANTA_CRUZ_TOWN = { lat: 13.4767, lng: 122.0282 };
const MANILA_OUTSIDE = { lat: 14.5995, lng: 120.9842 };

// Simple synthetic square polygons around Boac for deterministic spatial tests
const BOAC_TEST_RING_GEOJSON = [
  [121.82, 13.42],
  [121.87, 13.42],
  [121.87, 13.47],
  [121.82, 13.47],
  [121.82, 13.42]
];

const BRGY_TEST_POLY_LATLNG = [
  [13.44, 121.835],
  [13.44, 121.85],
  [13.455, 121.85],
  [13.455, 121.835]
];

describe("Fresh GPS handoff", () => {
  const now = 1_000_000;
  const live = {
    watching: true, hasRealFix: true, stale: false, lastFixMs: now - 1000,
    permissionState: "granted", gpsProviderEnabled: true,
    rawLocation: { latitude: 13.44661, longitude: 121.84173, deviceTimestamp: now - 1000 }
  };

  it("accepts only a current, valid device fix for ride origin", () => {
    assert.equal(hasFreshLiveGpsFix(live, now), true);
    assert.equal(hasFreshLiveGpsFix({ ...live, watching: false }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, stale: true }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, permissionState: "denied" }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, gpsProviderEnabled: false }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, lastFixMs: now - 26_000 }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, rawLocation: { ...live.rawLocation, deviceTimestamp: now - 26_000 } }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, rawLocation: { ...live.rawLocation, deviceTimestamp: now + 1 } }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, rawLocation: { ...live.rawLocation, isMock: true } }, now), false);
    assert.equal(hasFreshLiveGpsFix({ ...live, rawLocation: { ...live.rawLocation, latitude: 0, longitude: 0 } }, now), false);
  });
});

describe("TEST A — Coordinate Validation & WGS84 EPSG:4326 Standard", () => {
  it("validates latitude and longitude numeric ranges", () => {
    assert.equal(CRS_WGS84, "EPSG:4326");
    assert.equal(validateLatitude(13.44661), true);
    assert.equal(validateLatitude(-90), true);
    assert.equal(validateLatitude(90), true);
    assert.equal(validateLatitude(90.0001), false);
    assert.equal(validateLatitude(-91), false);
    assert.equal(validateLatitude(Number.NaN), false);
    assert.equal(validateLatitude("13.44"), false);

    assert.equal(validateLongitude(121.84173), true);
    assert.equal(validateLongitude(-180), true);
    assert.equal(validateLongitude(180), true);
    assert.equal(validateLongitude(180.1), false);
    assert.equal(validateLongitude(Number.POSITIVE_INFINITY), false);
    assert.equal(validateLongitude(null), false);
  });

  it("rejects missing, non-numeric, non-finite, out-of-range, and (0,0) null-island coordinates", () => {
    assert.equal(validateCoordinate(null, 121.84).reason, "missing_value");
    assert.equal(validateCoordinate(13.44, undefined).reason, "missing_value");
    assert.equal(validateCoordinate("13.44", 121.84).reason, "wrong_type");
    assert.equal(validateCoordinate(Number.NaN, 121.84).reason, "non_finite");
    assert.equal(validateCoordinate(13.44, Number.POSITIVE_INFINITY).reason, "non_finite");
    assert.equal(validateCoordinate(95, 121.84).reason, "latitude_out_of_range");
    assert.equal(validateCoordinate(13.44, 195).reason, "longitude_out_of_range");
    assert.equal(validateCoordinate(0, 0).reason, "null_island");
    assert.equal(validateCoordinate(0, 0, { rejectNullIsland: false }).valid, true);
  });

  it("detects likely swapped Philippines [lng, lat] reversal without silently modifying values", () => {
    assert.equal(detectLikelyLatLngReversal(121.84173, 13.44661), true);
    assert.equal(detectLikelyLatLngReversal(13.44661, 121.84173), false);

    const res = validateCoordinate(121.84173, 13.44661);
    assert.equal(res.valid, false);
    assert.equal(res.suspectedReversal, true);
    assert.equal(res.reason, "suspected_lat_lng_reversal");
    assert.equal(res.normalized, null);
  });

  it("normalizes WGS84 coordinates and converts to GeoJSON [lng, lat] tuple order", () => {
    const norm = normalizeCoordinate(BOAC_TOWN.lat, BOAC_TOWN.lng);
    assert.deepEqual(norm, {
      latitude: BOAC_TOWN.lat,
      longitude: BOAC_TOWN.lng,
      crs: "EPSG:4326"
    });
    assert.deepEqual(toGeoJSONCoordinate(BOAC_TOWN.lat, BOAC_TOWN.lng), [
      BOAC_TOWN.lng,
      BOAC_TOWN.lat
    ]);
    assert.equal(toGeoJSONCoordinate(121.84, 13.44), null);
  });
});

describe("TEST B — Configurable GPS Accuracy Tier Classification", () => {
  it("classifies accuracy tiers accurately across thresholds", () => {
    assert.equal(calculateLocationAccuracy(6.4).tier, "excellent");
    assert.equal(calculateLocationAccuracy(10).tier, "excellent");
    assert.equal(calculateLocationAccuracy(10.1).tier, "good");
    assert.equal(calculateLocationAccuracy(25).tier, "good");
    assert.equal(calculateLocationAccuracy(38).tier, "moderate");
    assert.equal(calculateLocationAccuracy(50).tier, "moderate");
    assert.equal(calculateLocationAccuracy(72).tier, "weak");
    assert.equal(calculateLocationAccuracy(72).isLowConfidence, true);
    assert.equal(calculateLocationAccuracy(140).tier, "poor");
    assert.equal(calculateLocationAccuracy(140).isLowConfidence, true);
  });

  it("reports 'Accuracy unavailable' when accuracy metadata is missing or invalid", () => {
    for (const bad of [null, undefined, 0, -4, Number.NaN, "12"]) {
      const acc = calculateLocationAccuracy(bad);
      assert.equal(acc.tier, "unavailable");
      assert.equal(acc.meters, null);
      assert.equal(acc.formattedMeters, "Accuracy unavailable");
      assert.equal(acc.isLowConfidence, true);
    }
  });

  it("supports custom threshold overrides", () => {
    const strict = calculateLocationAccuracy(8, {
      excellentMaxM: 5,
      goodMaxM: 12,
      moderateMaxM: 25,
      weakMaxM: 50
    });
    assert.equal(strict.tier, "good");
  });
});

describe("TEST C — Movement Filtering, Drift, Jump Rejection & Recovery, Raw vs Display", () => {
  const T0 = 1_750_000_000_000;

  it("accepts first real fix without fabricating a false-zero speed when Doppler speed is absent", () => {
    const s0 = createInitialGpsFilterState();
    const ev = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: 8,
        speed: null,
        heading: null,
        deviceTimestamp: T0,
        receivedTimestamp: T0,
        provider: "gps"
      },
      s0,
      { mode: "walking" }
    );
    assert.equal(ev.accepted, true);
    assert.equal(ev.status, "accepted");
    assert.equal(ev.speedKmh, null);
    assert.equal(ev.speedSource, "unavailable");
    assert.equal(ev.raw?.latitude, BOAC_TOWN.lat);
    assert.equal(ev.display?.lat, BOAC_TOWN.lat);
  });

  it("suppresses stationary GPS drift jitter without accumulating phantom distance", () => {
    let state = createInitialGpsFilterState();
    const first = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: 24,
        speed: 0.1,
        deviceTimestamp: T0,
        receivedTimestamp: T0,
        provider: "gps"
      },
      state,
      { mode: "walking" }
    );
    state = first.nextState;

    // 5-meter random jitter while accuracy is ±24m (drift floor = max(2, 24*0.45) = 10.8m)
    const jitterOffsets = [
      [0.00004, 0.00002],
      [-0.00003, 0.00003],
      [0.00002, -0.00004]
    ];
    let totalDriftDist = 0;
    jitterOffsets.forEach(([dLat, dLng], i) => {
      const ts = T0 + (i + 1) * 3000;
      const ev = evaluateGpsFix(
        {
          latitude: BOAC_TOWN.lat + dLat,
          longitude: BOAC_TOWN.lng + dLng,
          accuracy: 24,
          speed: 0.15,
          deviceTimestamp: ts,
          receivedTimestamp: ts,
          provider: "gps"
        },
        state,
        { mode: "walking" }
      );
      assert.equal(ev.status, "stationary_drift");
      assert.equal(ev.appendToPath, false);
      assert.equal(ev.updateMarker, false);
      assert.equal(ev.updateLastFixTimestamp, true);
      totalDriftDist += ev.distanceDeltaMeters;
      state = ev.nextState;
    });
    assert.equal(totalDriftDist, 0);
  });

  it("tracks realistic walking movement and separates untouched raw GPS from Kalman display location", () => {
    let state = createInitialGpsFilterState();
    let dist = 0;
    // Walk north ~7.5m every 5 seconds (~1.5 m/s ≈ 5.4 km/h) with ±12m accuracy
    for (let i = 0; i < 6; i++) {
      const lat = BOAC_TOWN.lat + i * 0.000068;
      const ts = T0 + i * 5000;
      const ev = evaluateGpsFix(
        {
          latitude: lat,
          longitude: BOAC_TOWN.lng,
          accuracy: 12,
          deviceTimestamp: ts,
          receivedTimestamp: ts,
          provider: "gps"
        },
        state,
        { mode: "walking" }
      );
      assert.equal(ev.accepted, true);
      assert.equal(ev.raw?.latitude, lat);
      if (i > 0) {
        assert.ok(ev.display !== null);
        // Raw remains exact input while Kalman-smoothed display stays between prev display and raw
        assert.equal(ev.pointSample?.rawLat, lat);
        assert.ok(ev.display.lat <= lat && ev.display.lat >= BOAC_TOWN.lat);
      }
      dist += ev.distanceDeltaMeters;
      state = ev.nextState;
    }
    assert.ok(dist > 34 && dist < 41, `Expected ~37.8m walked, got ${dist.toFixed(2)}m`);
  });

  it("enforces mode-specific speed policies (jeepney accepts highway speed rejected for walking)", () => {
    const startFix = {
      latitude: BOAC_TOWN.lat,
      longitude: BOAC_TOWN.lng,
      accuracy: 8,
      deviceTimestamp: T0,
      receivedTimestamp: T0,
      provider: "gps"
    };
    // ~90m north in 4 seconds = 22.5 m/s (~81 km/h)
    const fastFix = {
      latitude: BOAC_TOWN.lat + 0.00081,
      longitude: BOAC_TOWN.lng,
      accuracy: 8,
      deviceTimestamp: T0 + 4000,
      receivedTimestamp: T0 + 4000,
      provider: "gps"
    };

    const walk0 = evaluateGpsFix(startFix, createInitialGpsFilterState(), { mode: "walking" });
    const walk1 = evaluateGpsFix(fastFix, walk0.nextState, { mode: "walking" });
    assert.equal(walk1.status, "jump_rejected");
    assert.equal(walk1.accepted, false);
    assert.equal(walk1.updateLastFixTimestamp, false);

    const jeep0 = evaluateGpsFix(startFix, createInitialGpsFilterState(), { mode: "jeepney" });
    const jeep1 = evaluateGpsFix(fastFix, jeep0.nextState, { mode: "jeepney" });
    assert.equal(jeep1.accepted, true);
    assert.equal(jeep1.status, "accepted");
  });

  it("rejects sudden impossible jump and recovers after 2 coherent consecutive fixes with a gap", () => {
    let state = evaluateGpsFilterStateWithBoac(T0);

    // Sudden 2.2 km jump in 2 seconds -> rejected
    const jump1 = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.02,
        longitude: BOAC_TOWN.lng,
        accuracy: 10,
        deviceTimestamp: T0 + 2000,
        receivedTimestamp: T0 + 2000,
        provider: "gps"
      },
      state,
      { mode: "jeepney" }
    );
    assert.equal(jump1.status, "jump_rejected");
    assert.equal(jump1.distanceDeltaMeters, 0);
    assert.equal(jump1.updateLastFixTimestamp, false);
    state = jump1.nextState;

    // Second coherent reading 12m from jump1, 3s later -> recovers cleanly WITH gap (0 jump distance added)
    const confirm2 = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.02011,
        longitude: BOAC_TOWN.lng,
        accuracy: 10,
        deviceTimestamp: T0 + 5000,
        receivedTimestamp: T0 + 5000,
        provider: "gps"
      },
      state,
      { mode: "jeepney" }
    );
    assert.equal(confirm2.accepted, true);
    assert.equal(confirm2.isGap, true);
    assert.equal(confirm2.distanceDeltaMeters, 0);
    assert.equal(confirm2.pointSample?.gapBefore, true);
  });

  it("rejects duplicate, outdated, and out-of-order device timestamps", () => {
    const state = evaluateGpsFilterStateWithBoac(T0);

    const dup = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: 8,
        deviceTimestamp: T0,
        receivedTimestamp: T0 + 1000
      },
      state,
      { mode: "jeepney" }
    );
    assert.equal(dup.status, "duplicate");
    assert.equal(dup.accepted, false);

    const outOfOrder = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.0002,
        longitude: BOAC_TOWN.lng,
        accuracy: 8,
        deviceTimestamp: T0 - 4000,
        receivedTimestamp: T0 + 2000
      },
      state,
      { mode: "jeepney" }
    );
    assert.equal(outOfOrder.status, "out_of_order");
    assert.equal(outOfOrder.accepted, false);

    const stale = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.0002,
        longitude: BOAC_TOWN.lng,
        accuracy: 8,
        deviceTimestamp: T0 + 2000,
        receivedTimestamp: T0 + 90_000
      },
      state,
      { mode: "jeepney" }
    );
    assert.equal(stale.status, "stale_timestamp");
    assert.equal(stale.accepted, false);
  });

  it("flags out-of-Marinduque fixes honestly while preserving untouched raw coordinates", () => {
    const ev = evaluateGpsFix(
      {
        latitude: MANILA_OUTSIDE.lat,
        longitude: MANILA_OUTSIDE.lng,
        accuracy: 10,
        deviceTimestamp: T0,
        receivedTimestamp: T0,
        provider: "gps"
      },
      createInitialGpsFilterState(),
      { mode: "jeepney" }
    );
    assert.equal(ev.outsideOperatingArea, true);
    assert.equal(ev.status, "out_of_bounds");
    assert.equal(ev.raw?.latitude, MANILA_OUTSIDE.lat);
    assert.equal(ev.raw?.longitude, MANILA_OUTSIDE.lng);
    assert.equal(ev.display?.lat, MANILA_OUTSIDE.lat);
  });

  it("supports hard rejection of severely inaccurate readings", () => {
    const ev = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: DEFAULT_TRACKING_POLICIES.jeepney.maxHardRejectAccuracyM + 150,
        deviceTimestamp: T0,
        receivedTimestamp: T0
      },
      createInitialGpsFilterState(),
      { mode: "jeepney" }
    );
    assert.equal(ev.accepted, false);
    assert.equal(ev.appendToPath, false);
  });

  it("does not let a rejected coarse network fix with ahead clock block the next accurate GNSS fix", () => {
    const s0 = evaluateGpsFilterStateWithBoac(T0);
    // Coarse cell-tower reading arrives with device clock 4s ahead
    const coarse = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.004,
        longitude: BOAC_TOWN.lng + 0.004,
        accuracy: DEFAULT_TRACKING_POLICIES.walking.maxHardRejectAccuracyM + 400,
        deviceTimestamp: T0 + 4000,
        receivedTimestamp: T0 + 2000,
        provider: "network"
      },
      s0,
      { mode: "walking" }
    );
    assert.equal(coarse.accepted, false);
    assert.equal(coarse.status, "low_confidence");
    assert.equal(coarse.nextState.lastSeenDeviceTimestamp, T0);

    // Accurate GNSS fix with timestamp T0 + 2000 must still be accepted (NOT dropped as out_of_order)
    const gnss = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.00005,
        longitude: BOAC_TOWN.lng,
        accuracy: 6,
        deviceTimestamp: T0 + 2000,
        receivedTimestamp: T0 + 2100,
        provider: "gps"
      },
      coarse.nextState,
      { mode: "walking" }
    );
    assert.equal(gnss.accepted, true);
    assert.equal(gnss.status, "accepted");
  });

  it("rejects mock/simulated GPS locations immediately without accepting coordinates", () => {
    const mockFirst = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: 5,
        deviceTimestamp: T0,
        receivedTimestamp: T0,
        provider: "gps",
        isMock: true
      },
      createInitialGpsFilterState(),
      { mode: "jeepney" }
    );
    assert.equal(mockFirst.accepted, false);
    assert.equal(mockFirst.status, "invalid");
    assert.equal(mockFirst.display, null);
    assert.equal(mockFirst.nextState.lastSeenDeviceTimestamp, 0);
  });

  it("rejects outdated cached OS coordinates even on the first fix", () => {
    const staleFirst = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: 12,
        deviceTimestamp: T0 - 120_000,
        receivedTimestamp: T0,
        provider: "network"
      },
      createInitialGpsFilterState(),
      { mode: "jeepney" }
    );
    assert.equal(staleFirst.accepted, false);
    assert.equal(staleFirst.status, "stale_timestamp");
    assert.equal(staleFirst.nextState.lastAcceptedRaw, null);
  });

  it("refines a coarse initial lock to an accurate GNSS lock cleanly with zero phantom km", () => {
    const coarseFirst = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat,
        longitude: BOAC_TOWN.lng,
        accuracy: 85,
        speed: 0,
        deviceTimestamp: T0,
        receivedTimestamp: T0,
        provider: "network"
      },
      createInitialGpsFilterState(),
      { mode: "tricycle" }
    );
    assert.equal(coarseFirst.accepted, true);
    assert.equal(coarseFirst.distanceDeltaMeters, 0);

    const sharpGnss = evaluateGpsFix(
      {
        latitude: BOAC_TOWN.lat + 0.00045, // ~50m within 85m+8m accuracy circle
        longitude: BOAC_TOWN.lng + 0.00015,
        accuracy: 8,
        speed: 0.1,
        deviceTimestamp: T0 + 2000,
        receivedTimestamp: T0 + 2000,
        provider: "gps"
      },
      coarseFirst.nextState,
      { mode: "tricycle" }
    );
    assert.equal(sharpGnss.accepted, true);
    assert.equal(sharpGnss.refinedInitialFix, true);
    assert.equal(sharpGnss.distanceDeltaMeters, 0);
    assert.equal(sharpGnss.display?.lat, BOAC_TOWN.lat + 0.00045);
    assert.equal(sharpGnss.display?.lng, BOAC_TOWN.lng + 0.00015);
    assert.equal(sharpGnss.display?.smoothed, false);
  });
});

function evaluateGpsFilterStateWithBoac(ts) {
  return evaluateGpsFix(
    {
      latitude: BOAC_TOWN.lat,
      longitude: BOAC_TOWN.lng,
      accuracy: 8,
      deviceTimestamp: ts,
      receivedTimestamp: ts,
      provider: "gps"
    },
    createInitialGpsFilterState(),
    { mode: "jeepney" }
  ).nextState;
}

describe("TEST D — Geodesic Distance, Bearing, Gap Segmentation, Thinning & Spatial Polygons", () => {
  it("computes accurate WGS84 spherical distances between Marinduque landmarks", () => {
    const boacMogpog = calculateDistance(BOAC_TOWN.lat, BOAC_TOWN.lng, MOGPOG_TOWN.lat, MOGPOG_TOWN.lng);
    const mogpogBoac = calculateDistance(MOGPOG_TOWN.lat, MOGPOG_TOWN.lng, BOAC_TOWN.lat, BOAC_TOWN.lng);
    assert.ok(boacMogpog > 3400 && boacMogpog < 4000, `Boac->Mogpog was ${boacMogpog}m`);
    assert.ok(Math.abs(boacMogpog - mogpogBoac) < 0.001);

    const boacBalanacan = calculateDistance(BOAC_TOWN.lat, BOAC_TOWN.lng, BALANACAN_PORT.lat, BALANACAN_PORT.lng);
    assert.ok(boacBalanacan > 9800 && boacBalanacan < 10600, `Boac->Balanacan was ${boacBalanacan}m`);

    const boacSantaCruz = calculateDistance(BOAC_TOWN.lat, BOAC_TOWN.lng, SANTA_CRUZ_TOWN.lat, SANTA_CRUZ_TOWN.lng);
    assert.ok(boacSantaCruz > 19500 && boacSantaCruz < 21500, `Boac->StaCruz was ${boacSantaCruz}m`);

    assert.equal(calculateDistance(BOAC_TOWN.lat, BOAC_TOWN.lng, BOAC_TOWN.lat, BOAC_TOWN.lng), 0);
    assert.equal(calculateDistance(121.84, 13.44, BOAC_TOWN.lat, BOAC_TOWN.lng), null);
  });

  it("computes forward bearing and 8-point compass direction", () => {
    const north = calculateBearing(13.44, 121.84, 13.46, 121.84);
    assert.ok(north !== null && (north < 1 || north > 359));
    assert.equal(formatCompassDirection(north), "N");

    const east = calculateBearing(13.44, 121.84, 13.44, 121.86);
    assert.ok(east !== null && Math.abs(east - 90) < 1);
    assert.equal(formatCompassDirection(east), "E");

    assert.equal(formatCompassDirection(44), "NE");
    assert.equal(formatCompassDirection(225), "SW");
    assert.equal(calculateBearing(13.44, 121.84, 13.44, 121.84), null);
    assert.equal(formatCompassDirection(null), null);
  });

  it("segments journey paths across signal/time/distance gaps and excludes gaps from distance", () => {
    const t0 = 1_750_000_000_000;
    const pts = [
      { lat: 13.4460, lng: 121.8410, ts: t0, acc: 8 },
      { lat: 13.4465, lng: 121.8410, ts: t0 + 10_000, acc: 8 }, // ~55.6m
      { lat: 13.4470, lng: 121.8410, ts: t0 + 20_000, acc: 9 }, // ~55.6m
      // 3-minute signal loss + 1.5 km gap
      { lat: 13.4605, lng: 121.8410, ts: t0 + 200_000, acc: 12, gapBefore: true, gapSeconds: 180 },
      { lat: 13.4610, lng: 121.8410, ts: t0 + 210_000, acc: 10 }, // ~55.6m
      // Bad sample that must be skipped
      { lat: 999, lng: 121.8410, ts: t0 + 215_000, acc: 10 }
    ];

    const { segments, gaps } = segmentJourneyPath(pts);
    assert.equal(segments.length, 2);
    assert.equal(segments[0].length, 3);
    assert.equal(segments[1].length, 2);
    assert.equal(gaps.length, 1);

    const stats = computeJourneyStats(pts);
    assert.equal(stats.gapCount, 1);
    assert.equal(stats.invalidSkippedCount, 1);
    assert.equal(stats.validPointCount, 5);
    assert.ok(stats.totalDistanceMeters > 155 && stats.totalDistanceMeters < 180);
    assert.equal(stats.distanceReliable, true);
    assert.ok(stats.averageSpeedKmh !== null && stats.averageSpeedKmh > 18 && stats.averageSpeedKmh < 22);
    assert.equal(stats.medianAccuracyM, 9);
  });

  it("thins long trails while preserving first, last, and explicit gap boundary points", () => {
    const t0 = 1_750_000_000_000;
    const pts = [];
    for (let i = 0; i < 40; i++) {
      pts.push({
        lat: 13.44 + i * 0.0001,
        lng: 121.84,
        ts: t0 + i * 5000,
        acc: 10,
        gapBefore: i === 15 ? true : undefined
      });
    }
    const thinned = thinJourneyPointsPreservingGaps(pts, 25);
    assert.ok(thinned.length <= 25);
    assert.equal(thinned[0].ts, pts[0].ts);
    assert.equal(thinned[thinned.length - 1].ts, pts[pts.length - 1].ts);
    assert.ok(thinned.some((p) => p.ts === pts[14].ts), "Must keep point immediately before gap");
    assert.ok(thinned.some((p) => p.ts === pts[15].ts && p.gapBefore === true), "Must keep gap start point");
  });

  it("performs spatial point-in-polygon lookups and flags near-boundary uncertainty honestly", () => {
    assert.equal(pointInGeoJsonRing(121.84173, 13.44661, BOAC_TEST_RING_GEOJSON), true);
    assert.equal(pointInGeoJsonRing(121.95, 13.44661, BOAC_TEST_RING_GEOJSON), false);
    assert.equal(pointInLatLngPolygon(13.44661, 121.84173, BRGY_TEST_POLY_LATLNG), true);
    assert.equal(pointInLatLngPolygon(13.43, 121.84173, BRGY_TEST_POLY_LATLNG), false);

    const boundaries = [{ name: "Boac", rings: [BOAC_TEST_RING_GEOJSON] }];
    const settlements = [
      { id: "b1", name: "Murallon", municipality: "Boac", kind: "barangay", lat: 13.447, lng: 121.842, polygon: BRGY_TEST_POLY_LATLNG }
    ];

    const interior = resolveMarinduqueAreaContext({
      lat: 13.44661,
      lng: 121.84173,
      accuracyMeters: 10,
      municipalityBoundaries: boundaries,
      settlements
    });
    assert.equal(interior.municipality, "Boac");
    assert.equal(interior.barangay, "Murallon");
    assert.equal(interior.confidence, "polygon_verified");

    // 11m inside the eastern edge with ±80m accuracy uncertainty -> near_boundary, no fabricated barangay
    const edge = resolveMarinduqueAreaContext({
      lat: 13.44661,
      lng: 121.8699,
      accuracyMeters: 80,
      municipalityBoundaries: boundaries,
      settlements
    });
    assert.equal(edge.confidence, "near_boundary");
    assert.equal(edge.barangay, null);

    const outside = resolveMarinduqueAreaContext({
      lat: MANILA_OUTSIDE.lat,
      lng: MANILA_OUTSIDE.lng,
      accuracyMeters: 10,
      municipalityBoundaries: boundaries,
      settlements
    });
    assert.equal(outside.outsideOperatingArea, true);
    assert.equal(outside.municipality, null);

    const noPolys = resolveMarinduqueAreaContext({
      lat: BOAC_TOWN.lat,
      lng: BOAC_TOWN.lng,
      accuracyMeters: 10,
      municipalityBoundaries: [],
      settlements: []
    });
    assert.equal(noPolys.confidence, "unavailable");
    assert.equal(noPolys.label, "Location area unavailable");

    // Offline / un-polygonized verified PSGC barangay centroid fallback
    const offlineSettlements = [
      { id: "brgy_boac_sm", name: "San Miguel (Pob.)", municipality: "Boac", kind: "barangay", lat: 13.4463, lng: 121.8404 },
      { id: "brgy_mogpog_bal", name: "Balanacan", municipality: "Mogpog", kind: "barangay", lat: 13.5326, lng: 121.8603 }
    ];
    const closeBoac = resolveMarinduqueAreaContext({
      lat: 13.4466,
      lng: 121.841,
      accuracyMeters: 12,
      municipalityBoundaries: [],
      settlements: offlineSettlements
    });
    assert.equal(closeBoac.confidence, "centroid_nearest");
    assert.equal(closeBoac.municipality, "Boac");
    assert.equal(closeBoac.barangay, "San Miguel (Pob.)");
    assert.equal(closeBoac.label, "Near Brgy. San Miguel (Pob.), Boac");

    const nearBalanacan = resolveMarinduqueAreaContext({
      lat: 13.5385,
      lng: 121.861,
      accuracyMeters: 20,
      municipalityBoundaries: [],
      settlements: offlineSettlements
    });
    assert.equal(nearBalanacan.confidence, "centroid_nearest");
    assert.equal(nearBalanacan.municipality, "Mogpog");
    assert.equal(nearBalanacan.barangay, "Balanacan");
    assert.equal(nearBalanacan.label, "Near Brgy. Balanacan, Mogpog");

    const coarseOffline = resolveMarinduqueAreaContext({
      lat: 13.4466,
      lng: 121.841,
      accuracyMeters: 420,
      municipalityBoundaries: [],
      settlements: offlineSettlements
    });
    assert.equal(coarseOffline.confidence, "centroid_nearest");
    assert.equal(coarseOffline.municipality, "Boac");
    assert.equal(coarseOffline.barangay, null);
    assert.equal(coarseOffline.label, "Near Boac, Marinduque (±420 m)");
  });
});

describe("TEST E — Canonical Session State, Sync Ordering Guard & Adaptive Throttling", () => {
  const NOW = 1_750_000_200_000;

  it("derives unified canonical session states across mobile and desktop", () => {
    assert.equal(CANONICAL_SESSION_THRESHOLDS.staleMs, 35_000);
    assert.equal(CANONICAL_SESSION_THRESHOLDS.disconnectedMs, 120_000);
    assert.equal(deriveCanonicalSessionState({ status: "active", lastUpdatedAtMs: NOW - 10_000, startTimeMs: NOW - 60_000 }, NOW), "active");
    assert.equal(deriveCanonicalSessionState({ status: "active", lastUpdatedAtMs: NOW - 40_000, startTimeMs: NOW - 60_000 }, NOW), "stale");
    assert.equal(deriveCanonicalSessionState({ status: "active", lastUpdatedAtMs: NOW - 130_000, startTimeMs: NOW - 180_000 }, NOW), "disconnected");
    assert.equal(deriveCanonicalSessionState({ status: "paused", lastUpdatedAtMs: NOW - 200_000, startTimeMs: NOW - 300_000 }, NOW), "paused");
    assert.equal(deriveCanonicalSessionState({ status: "ended", lastUpdatedAtMs: NOW - 1000, startTimeMs: NOW - 60_000 }, NOW), "ended");
    assert.equal(deriveCanonicalSessionState(null, NOW), "ended");
  });

  it("enforces monotonic timestamp/sequence guard and rejects invalid sync payloads", () => {
    const raw1 = {
      latitude: BOAC_TOWN.lat,
      longitude: BOAC_TOWN.lng,
      accuracy: 9,
      altitude: 14,
      altitudeAccuracy: 4,
      speed: 5,
      heading: 45,
      deviceTimestamp: NOW - 5000,
      receivedTimestamp: NOW - 4900,
      provider: "gps"
    };
    const rec1 = buildLogicalLocationRecord({
      sessionId: "sess_1",
      sequenceNumber: 1,
      raw: raw1,
      speedKmh: 18,
      heading: 45,
      qualityStatus: "accepted",
      outsideOperatingArea: false
    });
    assert.ok(rec1 !== null);
    assert.equal(shouldAcceptIncomingSyncRecord(null, rec1), true);

    // Same timestamp & lower/equal sequence -> reject
    assert.equal(shouldAcceptIncomingSyncRecord(rec1, { ...rec1, sequence_number: 1 }), false);
    // Older timestamp even with higher seq -> reject
    assert.equal(
      shouldAcceptIncomingSyncRecord(rec1, { ...rec1, device_timestamp: rec1.device_timestamp - 1000, sequence_number: 2 }),
      false
    );
    // Newer timestamp -> accept
    assert.equal(
      shouldAcceptIncomingSyncRecord(rec1, { ...rec1, device_timestamp: rec1.device_timestamp + 3000, sequence_number: 2 }),
      true
    );
    // Swapped coordinates -> reject
    assert.equal(
      shouldAcceptIncomingSyncRecord(rec1, { ...rec1, latitude: 121.84, longitude: 13.44, device_timestamp: rec1.device_timestamp + 5000, sequence_number: 3 }),
      false
    );
  });

  it("computes battery-aware adaptive sync intervals and user-facing status headlines", () => {
    assert.equal(computeAdaptiveSyncIntervalMs({ moving: true, batteryProfile: "high_accuracy", lowBattery: false }), 2_000);
    assert.equal(computeAdaptiveSyncIntervalMs({ moving: true, batteryProfile: "balanced", lowBattery: false }), 3_000);
    assert.equal(computeAdaptiveSyncIntervalMs({ moving: false, batteryProfile: "balanced", lowBattery: false }), 12_000);
    assert.equal(computeAdaptiveSyncIntervalMs({ moving: true, batteryProfile: "battery_saver", lowBattery: false }), 8_000);
    assert.equal(computeAdaptiveSyncIntervalMs({ moving: true, batteryProfile: "high_accuracy", lowBattery: true }), 12_000);

    assert.equal(formatGpsStatusHeadline({ status: "tracking", hasRealFix: true, accuracyTier: "excellent", permissionState: "denied", gpsProviderEnabled: true }), "GPS Unavailable");
    assert.equal(formatGpsStatusHeadline({ status: "tracking", hasRealFix: true, accuracyTier: "excellent", permissionState: "granted", gpsProviderEnabled: false }), "GPS Unavailable");
    assert.equal(formatGpsStatusHeadline({ status: "acquiring", hasRealFix: false, accuracyTier: "unavailable", permissionState: "granted", gpsProviderEnabled: true }), "Acquiring GPS");
    assert.equal(formatGpsStatusHeadline({ status: "tracking", hasRealFix: true, accuracyTier: "good", permissionState: "granted", gpsProviderEnabled: true }), "GPS Good");
    assert.equal(formatGpsStatusHeadline({ status: "stale", hasRealFix: true, accuracyTier: "good", permissionState: "granted", gpsProviderEnabled: true }), "Location Stale");
    assert.equal(formatGpsStatusHeadline({ status: "paused", hasRealFix: true, accuracyTier: "good", permissionState: "granted", gpsProviderEnabled: true }), "Tracking Paused");
    assert.equal(formatGpsStatusHeadline({ status: "disconnected", hasRealFix: true, accuracyTier: "good", permissionState: "granted", gpsProviderEnabled: true }), "Offline · Queued");
  });
});
