import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KALMAN_MODE_PRESETS,
  KalmanLocationFilter,
  SessionKalmanRegistry
} from "./.bundles/kalmanLocationFilter.bundle.mjs";
import { buildLogicalLocationRecord, calculateDistance } from "./.bundles/gpsEngine.bundle.mjs";

// Real Marinduque WGS84 reference coordinates (Boac Capitol / Plaza)
const BOAC_LAT = 13.4463;
const BOAC_LNG = 121.84;
const METERS_PER_DEG_LAT = 111_132.92;
const METERS_PER_DEG_LNG = 111_412.84 * Math.cos((BOAC_LAT * Math.PI) / 180);

function offsetMeters(baseLat, baseLng, eastM, northM) {
  return {
    lat: baseLat + northM / METERS_PER_DEG_LAT,
    lng: baseLng + eastM / (111_412.84 * Math.cos((baseLat * Math.PI) / 180))
  };
}

describe("KalmanLocationFilter (2D ENU constant-velocity smoother)", () => {
  it("seeds exactly on the first valid fix without altering coordinates", () => {
    const filter = new KalmanLocationFilter("walking");
    const first = filter.update({
      latitude: BOAC_LAT,
      longitude: BOAC_LNG,
      accuracy: 12,
      timestampMs: 1_700_000_000_000
    });

    assert.ok(first);
    assert.equal(first.lat, BOAC_LAT);
    assert.equal(first.lng, BOAC_LNG);
    assert.equal(first.rawLat, BOAC_LAT);
    assert.equal(first.rawLng, BOAC_LNG);
    assert.equal(first.smoothed, false);
    assert.equal(first.kalmanGain, 1);
    assert.equal(first.jitterOffsetM, 0);
    assert.equal(first.sampleCount, 1);
    assert.equal(first.outlierDamped, false);
    assert.equal(first.deadbandHeld, false);
  });

  it("never mutates frozen input objects and leaves raw session records untouched", () => {
    const filter = new KalmanLocationFilter("jeepney");
    const t0 = 1_700_000_000_000;
    const raw1 = Object.freeze({
      latitude: BOAC_LAT,
      longitude: BOAC_LNG,
      accuracy: 14,
      timestampMs: t0,
      speedMps: 0
    });
    const pt2 = offsetMeters(BOAC_LAT, BOAC_LNG, 11.4, -8.7);
    const raw2 = Object.freeze({
      latitude: pt2.lat,
      longitude: pt2.lng,
      accuracy: 16,
      timestampMs: t0 + 2000,
      speedMps: 0.1
    });

    filter.update(raw1);
    const smoothed2 = filter.update(raw2);
    assert.ok(smoothed2);
    assert.equal(smoothed2.rawLat, raw2.latitude);
    assert.equal(smoothed2.rawLng, raw2.longitude);
    assert.notEqual(smoothed2.lat, raw2.latitude);
    assert.notEqual(smoothed2.lng, raw2.longitude);

    // Raw WGS84 record persisted to session logs remains strictly raw
    const sessionRecord = buildLogicalLocationRecord({
      raw: {
        latitude: raw2.latitude,
        longitude: raw2.longitude,
        accuracy: raw2.accuracy,
        altitude: null,
        altitudeAccuracy: null,
        speed: raw2.speedMps,
        heading: null,
        deviceTimestamp: raw2.timestampMs,
        receivedTimestamp: raw2.timestampMs + 50,
        provider: "gps"
      },
      display: {
        lat: smoothed2.lat,
        lng: smoothed2.lng,
        smoothed: smoothed2.smoothed,
        filterAlpha: smoothed2.kalmanGain,
        basedOnRawTimestamp: raw2.timestampMs
      },
      sessionId: "sess-kalman-test",
      sequenceNumber: 2,
      speedKmh: 0,
      qualityStatus: "accepted",
      outsideOperatingArea: false
    });
    assert.equal(sessionRecord.latitude, raw2.latitude);
    assert.equal(sessionRecord.longitude, raw2.longitude);
    assert.equal(sessionRecord.display_latitude, smoothed2.lat);
    assert.equal(sessionRecord.display_longitude, smoothed2.lng);
  });

  it("reduces stationary ±15 m GPS jitter RMS by > 60% and converges Kalman gain", () => {
    const filter = new KalmanLocationFilter("walking");
    const t0 = 1_700_000_000_000;
    // Deterministic alternating multipath pattern (~15 m amplitude around true center)
    const offsets = [
      [0, 0],
      [14, -9],
      [-12, 11],
      [15, 7],
      [-14, -10],
      [11, -13],
      [-9, 14],
      [13, 9],
      [-15, -6],
      [10, -12],
      [-11, 13],
      [14, 6],
      [-13, -9],
      [9, -14],
      [-12, 10],
      [15, -8],
      [-10, 12],
      [12, 11],
      [-14, -7],
      [8, -13],
      [-11, 11],
      [13, -10],
      [-12, 8],
      [10, 12]
    ];

    let rawSqSum = 0;
    let filtSqSum = 0;
    const gains = [];

    for (let i = 0; i < offsets.length; i += 1) {
      const [e, n] = offsets[i];
      const pt = offsetMeters(BOAC_LAT, BOAC_LNG, e, n);
      const out = filter.update({
        latitude: pt.lat,
        longitude: pt.lng,
        accuracy: 15,
        timestampMs: t0 + i * 1000,
        speedMps: null
      });
      assert.ok(out);
      assert.ok(Number.isFinite(out.estimatedAccuracyM) && out.estimatedAccuracyM > 0);
      assert.ok(out.kalmanGain >= 0 && out.kalmanGain <= 1);
      gains.push(out.kalmanGain);

      if (i >= 1) {
        const rawErr = Math.hypot(e, n);
        const filtErr = calculateDistance(BOAC_LAT, BOAC_LNG, out.lat, out.lng);
        rawSqSum += rawErr * rawErr;
        filtSqSum += filtErr * filtErr;
      }
    }

    const rawRms = Math.sqrt(rawSqSum / (offsets.length - 1));
    const filtRms = Math.sqrt(filtSqSum / (offsets.length - 1));
    const reduction = 1 - filtRms / rawRms;

    assert.ok(
      reduction > 0.6,
      `Expected > 60% RMS jitter reduction, got ${(reduction * 100).toFixed(1)}% (raw=${rawRms.toFixed(2)}m, filt=${filtRms.toFixed(2)}m)`
    );
    assert.ok(gains[gains.length - 1] < gains[1], "Kalman gain should converge downward while stationary");
  });

  it("holds exact marker position under stationary deadband while tightening accuracy", () => {
    const filter = new KalmanLocationFilter("walking");
    const t0 = 1_700_000_000_000;
    const seed = filter.update({
      latitude: BOAC_LAT,
      longitude: BOAC_LNG,
      accuracy: 12,
      timestampMs: t0,
      speedMps: 0
    });
    assert.ok(seed);

    // 1.5 m jitter (< walking stationaryDeadbandM = 2.2 m) with low Doppler speed
    const tiny = offsetMeters(BOAC_LAT, BOAC_LNG, 1.1, -0.9);
    const held1 = filter.update({
      latitude: tiny.lat,
      longitude: tiny.lng,
      accuracy: 12,
      timestampMs: t0 + 1000,
      speedMps: 0.1
    });
    assert.ok(held1);
    assert.equal(held1.deadbandHeld, true);
    assert.equal(held1.lat, BOAC_LAT);
    assert.equal(held1.lng, BOAC_LNG);
    assert.equal(held1.rawLat, tiny.lat);
    assert.equal(held1.rawLng, tiny.lng);
    assert.ok(held1.estimatedAccuracyM < seed.estimatedAccuracyM);

    // Upstream stationaryHint holds even for moderate drift spikes
    const drift = offsetMeters(BOAC_LAT, BOAC_LNG, 5.2, 4.1);
    const held2 = filter.update({
      latitude: drift.lat,
      longitude: drift.lng,
      accuracy: 14,
      timestampMs: t0 + 2000,
      stationaryHint: true
    });
    assert.ok(held2);
    assert.equal(held2.deadbandHeld, true);
    assert.equal(held2.lat, BOAC_LAT);
    assert.equal(held2.lng, BOAC_LNG);
    assert.equal(held2.smoothed, true);
  });

  it("tracks constant-velocity walking and jeepney movement with velocity convergence and low lag", () => {
    // 1. Walking east at 1.4 m/s (~5 km/h) with light ±2 m lateral noise
    const walkFilter = new KalmanLocationFilter("walking");
    const t0 = 1_700_000_000_000;
    let lastWalk = null;
    for (let i = 0; i <= 25; i += 1) {
      const trueEast = i * 1.4;
      const noiseNorth = (i % 2 === 0 ? 1 : -1) * 1.8;
      const pt = offsetMeters(BOAC_LAT, BOAC_LNG, trueEast, noiseNorth);
      lastWalk = walkFilter.update({
        latitude: pt.lat,
        longitude: pt.lng,
        accuracy: 6,
        timestampMs: t0 + i * 1000,
        speedMps: 1.4
      });
    }
    assert.ok(lastWalk);
    assert.ok(
      lastWalk.estimatedSpeedMps > 0.7 && lastWalk.estimatedSpeedMps < 2.2,
      `Expected walking speed estimate near 1.4 m/s, got ${lastWalk.estimatedSpeedMps}`
    );
    const trueEndWalk = offsetMeters(BOAC_LAT, BOAC_LNG, 25 * 1.4, 0);
    const walkEndErr = calculateDistance(trueEndWalk.lat, trueEndWalk.lng, lastWalk.lat, lastWalk.lng);
    assert.ok(walkEndErr < 6, `Expected low walking lag (< 6 m), got ${walkEndErr.toFixed(2)} m`);

    // 2. Jeepney heading north at 11 m/s (~40 km/h)
    const jeepFilter = new KalmanLocationFilter("jeepney");
    let lastJeep = null;
    for (let i = 0; i <= 20; i += 1) {
      const trueNorth = i * 11;
      const pt = offsetMeters(BOAC_LAT, BOAC_LNG, (i % 2 === 0 ? 1 : -1) * 2.5, trueNorth);
      lastJeep = jeepFilter.update({
        latitude: pt.lat,
        longitude: pt.lng,
        accuracy: 8,
        timestampMs: t0 + i * 1000,
        speedMps: 11
      });
    }
    assert.ok(lastJeep);
    assert.ok(
      lastJeep.estimatedSpeedMps > 6 && lastJeep.estimatedSpeedMps <= KALMAN_MODE_PRESETS.jeepney.maxSpeedMps,
      `Expected jeepney speed estimate near 11 m/s, got ${lastJeep.estimatedSpeedMps}`
    );
  });

  it("damps single-fix 80 m multipath spikes via Mahalanobis (NIS) outlier gating", () => {
    const filter = new KalmanLocationFilter("walking");
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 6; i += 1) {
      const pt = offsetMeters(BOAC_LAT, BOAC_LNG, i % 2 === 0 ? 0.5 : -0.5, 0);
      filter.update({
        latitude: pt.lat,
        longitude: pt.lng,
        accuracy: 8,
        timestampMs: t0 + i * 1000
      });
    }
    const beforeSpike = filter.getLastOutput();
    assert.ok(beforeSpike);

    // Sudden 80 m lateral multipath spike (below resetJumpMeters = 450 m)
    const spike = offsetMeters(BOAC_LAT, BOAC_LNG, 0, 80);
    const afterSpike = filter.update({
      latitude: spike.lat,
      longitude: spike.lng,
      accuracy: 8,
      timestampMs: t0 + 6000
    });
    assert.ok(afterSpike);
    assert.equal(afterSpike.outlierDamped, true);
    assert.equal(afterSpike.rawLat, spike.lat);
    assert.equal(afterSpike.rawLng, spike.lng);

    const shiftM = calculateDistance(beforeSpike.lat, beforeSpike.lng, afterSpike.lat, afterSpike.lng);
    assert.ok(shiftM < 12, `Expected damped spike shift < 12 m, got ${shiftM.toFixed(2)} m`);
  });

  it("handles gap resets, relocation resets, forceReset, duplicate timestamps, and invalid coordinates", () => {
    const filter = new KalmanLocationFilter("walking");
    const t0 = 1_700_000_000_000;

    // Invalid coordinates before seeding return null
    assert.equal(
      filter.update({ latitude: Number.NaN, longitude: BOAC_LNG, accuracy: 10, timestampMs: t0 }),
      null
    );
    assert.equal(
      filter.update({ latitude: 121.84, longitude: 13.44, accuracy: 10, timestampMs: t0 }),
      null
    );

    const f1 = filter.update({ latitude: BOAC_LAT, longitude: BOAC_LNG, accuracy: 10, timestampMs: t0 });
    assert.ok(f1);

    // Duplicate & out-of-order timestamps return the exact previous reference
    const dup = filter.update({
      latitude: BOAC_LAT + 0.0002,
      longitude: BOAC_LNG,
      accuracy: 10,
      timestampMs: t0
    });
    assert.strictEqual(dup, f1);
    const old = filter.update({
      latitude: BOAC_LAT + 0.0002,
      longitude: BOAC_LNG,
      accuracy: 10,
      timestampMs: t0 - 500
    });
    assert.strictEqual(old, f1);

    // Invalid coordinate after seeding leaves previous state intact
    const bad = filter.update({
      latitude: 95,
      longitude: BOAC_LNG,
      accuracy: 10,
      timestampMs: t0 + 1000
    });
    assert.strictEqual(bad, f1);

    // Time gap > resetGapSec (45 s for walking) re-seeds cleanly
    const afterGapPt = offsetMeters(BOAC_LAT, BOAC_LNG, 30, 20);
    const afterGap = filter.update({
      latitude: afterGapPt.lat,
      longitude: afterGapPt.lng,
      accuracy: 9,
      timestampMs: t0 + 60_000
    });
    assert.ok(afterGap);
    assert.equal(afterGap.sampleCount, 1);
    assert.equal(afterGap.smoothed, false);
    assert.equal(afterGap.lat, afterGapPt.lat);

    // Large confirmed relocation > resetJumpMeters (450 m) re-seeds cleanly
    const farPt = offsetMeters(afterGapPt.lat, afterGapPt.lng, 600, 0);
    const afterJump = filter.update({
      latitude: farPt.lat,
      longitude: farPt.lng,
      accuracy: 10,
      timestampMs: t0 + 62_000
    });
    assert.ok(afterJump);
    assert.equal(afterJump.sampleCount, 1);
    assert.equal(afterJump.lat, farPt.lat);

    // Explicit forceReset re-seeds even for small delta and short dt
    const slight = offsetMeters(farPt.lat, farPt.lng, 5, 5);
    const forced = filter.update({
      latitude: slight.lat,
      longitude: slight.lng,
      accuracy: 10,
      timestampMs: t0 + 63_000,
      forceReset: true
    });
    assert.ok(forced);
    assert.equal(forced.sampleCount, 1);
    assert.equal(forced.lat, slight.lat);
    assert.equal(forced.lng, slight.lng);
  });

  it("rebases ENU tangent anchor accurately over > 20 km inter-municipality travel", () => {
    const filter = new KalmanLocationFilter("jeepney");
    const t0 = 1_700_000_000_000;
    // Travel ~24 km east-southeast from Boac toward Torrijos in 100 m steps (240 fixes)
    const stepE = 90;
    const stepN = -45;
    let curLat = BOAC_LAT;
    let curLng = BOAC_LNG;
    let last = null;

    for (let i = 0; i <= 240; i += 1) {
      curLat = BOAC_LAT + (i * stepN) / METERS_PER_DEG_LAT;
      curLng = BOAC_LNG + (i * stepE) / METERS_PER_DEG_LNG;
      last = filter.update({
        latitude: curLat,
        longitude: curLng,
        accuracy: 6,
        timestampMs: t0 + i * 5000,
        speedMps: Math.hypot(stepE, stepN) / 5
      });
      assert.ok(last);
      assert.ok(Number.isFinite(last.lat) && Number.isFinite(last.lng));
    }

    assert.ok(last);
    const totalTraveled = calculateDistance(BOAC_LAT, BOAC_LNG, curLat, curLng);
    assert.ok(totalTraveled > 22_000, "Should exceed 20 km anchor rebase threshold");
    assert.equal(last.sampleCount, 241, "Anchor rebasing must not reset sample history");
    const endErr = calculateDistance(curLat, curLng, last.lat, last.lng);
    assert.ok(endErr < 10, `Expected accurate tracking after ENU rebase (< 10 m), got ${endErr.toFixed(2)} m`);
  });
});

describe("SessionKalmanRegistry", () => {
  it("isolates concurrent remote session filters, prunes ended sessions, and clears cleanly", () => {
    const registry = new SessionKalmanRegistry();
    const t0 = 1_700_000_000_000;

    assert.equal(
      registry.updateSession("", "jeepney", { latitude: BOAC_LAT, longitude: BOAC_LNG, timestampMs: t0 }),
      null
    );

    const a1 = registry.updateSession("sess-a", "jeepney", {
      latitude: BOAC_LAT,
      longitude: BOAC_LNG,
      accuracy: 12,
      timestampMs: t0
    });
    const b1 = registry.updateSession("sess-b", "tricycle", {
      latitude: 13.3238, // Gasan
      longitude: 121.8468,
      accuracy: 15,
      timestampMs: t0
    });
    assert.equal(registry.size(), 2);
    assert.equal(a1.lat, BOAC_LAT);
    assert.equal(b1.lat, 13.3238);

    // Updating sess-a does not perturb sess-b; mode switch preserves filter state
    const a2Pt = offsetMeters(BOAC_LAT, BOAC_LNG, 12, 0);
    const a2 = registry.updateSession("sess-a", "ferry", {
      latitude: a2Pt.lat,
      longitude: a2Pt.lng,
      accuracy: 12,
      timestampMs: t0 + 2000
    });
    assert.ok(a2.smoothed);
    assert.equal(a2.sampleCount, 2);

    // Idempotent repeated draw frame with same timestamp returns exact cached estimate
    const a2Repeat = registry.updateSession("sess-a", "ferry", {
      latitude: a2Pt.lat,
      longitude: a2Pt.lng,
      accuracy: 12,
      timestampMs: t0 + 2000
    });
    assert.strictEqual(a2Repeat, a2);

    // Prune ended session B
    registry.pruneExcept(new Set(["sess-a"]));
    assert.equal(registry.size(), 1);

    registry.clear();
    assert.equal(registry.size(), 0);
  });
});
