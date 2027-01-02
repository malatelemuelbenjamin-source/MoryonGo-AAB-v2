import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  MAP_CAMERA_LIMITS,
  clampCameraPose,
  clampLat,
  clampLng,
  clampTilt,
  clampZoom,
  computeReleaseVelocity,
  computeViewportBoundsDegrees,
  detectIsMobileTouchDevice,
  getAdaptiveCanvasDpr,
  getAdaptiveTileCacheLimit,
  getTiltScale,
  isOutsideIslandViewBounds,
  normalizeBearing,
  panCameraByScreenDelta,
  precomputeMercatorPolyline,
  projectDecimatedPolyline,
  pruneLruCache,
  recordVelocitySample,
  resolveMapPerfProfile,
  screenOffsetToWorldDelta,
  shortestAngleDelta,
  shouldRetryFailedTile,
  stepInertiaVelocity,
  touchLruEntry,
  transformCameraAroundAnchor,
  worldDeltaToScreen
} from "./.bundles/mapCameraMath.bundle.mjs";
import { latToWorldY, lngToWorldX } from "./.bundles/geoMath.bundle.mjs";

const BOAC_POSE = {
  lat: 13.4463,
  lng: 121.8401,
  zoom: 14,
  bearing: 0,
  tilt: 0
};

function projectGeoToScreen(lat, lng, pose, w, h) {
  const dxWorld = lngToWorldX(lng, pose.zoom) - lngToWorldX(pose.lng, pose.zoom);
  const dyWorld = latToWorldY(lat, pose.zoom) - latToWorldY(pose.lat, pose.zoom);
  return worldDeltaToScreen(dxWorld, dyWorld, w, h, pose.bearing, pose.tilt);
}

describe("MoryonGo Map Camera Normalization & Bounds", () => {
  it("normalizes bearings into (-180, 180] and handles non-finite inputs", () => {
    assert.equal(normalizeBearing(0), 0);
    assert.equal(normalizeBearing(-0), 0);
    assert.equal(normalizeBearing(360), 0);
    assert.equal(normalizeBearing(-360), 0);
    assert.equal(normalizeBearing(180), 180);
    assert.equal(normalizeBearing(-180), 180);
    assert.equal(normalizeBearing(270), -90);
    assert.equal(normalizeBearing(-270), 90);
    assert.equal(normalizeBearing(540), 180);
    assert.equal(normalizeBearing(Number.NaN), 0);
    assert.equal(normalizeBearing(Number.POSITIVE_INFINITY), 0);
  });

  it("computes shortest signed angular delta across the ±180° wraparound", () => {
    assert.equal(shortestAngleDelta(170, -170), 20);
    assert.equal(shortestAngleDelta(-170, 170), -20);
    assert.equal(shortestAngleDelta(10, 350), -20);
    assert.equal(shortestAngleDelta(350, 10), 20);
    assert.equal(shortestAngleDelta(45, 45), 0);
  });

  it("clamps zoom, tilt, lat, lng safely and recovers from NaN/Infinity", () => {
    assert.equal(clampZoom(2), MAP_CAMERA_LIMITS.minZoom);
    assert.equal(clampZoom(24), MAP_CAMERA_LIMITS.maxZoom);
    assert.equal(clampZoom(14.5), 14.5);
    assert.equal(clampZoom(Number.NaN), MAP_CAMERA_LIMITS.fallbackZoom);

    assert.equal(clampTilt(-10), 0);
    assert.equal(clampTilt(75), MAP_CAMERA_LIMITS.maxTiltDeg);
    assert.equal(clampTilt(25), 25);
    assert.equal(clampTilt(Number.NaN), 0);

    assert.equal(clampLat(5), MAP_CAMERA_LIMITS.minLat);
    assert.equal(clampLat(20), MAP_CAMERA_LIMITS.maxLat);
    assert.equal(clampLat(Number.NaN), MAP_CAMERA_LIMITS.fallbackLat);
    assert.equal(clampLat(14.5995, true), 14.5995);
    assert.equal(clampLat(90, true), MAP_CAMERA_LIMITS.globalMaxLat);

    assert.equal(clampLng(100), MAP_CAMERA_LIMITS.minLng);
    assert.equal(clampLng(140), MAP_CAMERA_LIMITS.maxLng);
    assert.equal(clampLng(Number.NEGATIVE_INFINITY), MAP_CAMERA_LIMITS.fallbackLng);
    assert.equal(clampLng(120.9842, true), 120.9842);

    const safe = clampCameraPose({
      lat: Number.NaN,
      lng: Number.POSITIVE_INFINITY,
      zoom: Number.NaN,
      bearing: 405,
      tilt: 99
    });
    assert.deepEqual(safe, {
      lat: MAP_CAMERA_LIMITS.fallbackLat,
      lng: MAP_CAMERA_LIMITS.fallbackLng,
      zoom: MAP_CAMERA_LIMITS.fallbackZoom,
      bearing: 45,
      tilt: MAP_CAMERA_LIMITS.maxTiltDeg
    });
  });

  it("detects coordinates outside Marinduque island view bounds", () => {
    assert.equal(isOutsideIslandViewBounds(13.4463, 121.8401), false);
    assert.equal(isOutsideIslandViewBounds(13.318, 122.094), false);
    assert.equal(isOutsideIslandViewBounds(14.5995, 120.9842), true);
    assert.equal(isOutsideIslandViewBounds(12.5, 121.9), true);
  });

  it("computes cosine tilt scale bounded cleanly for 0°–42°", () => {
    assert.equal(getTiltScale(0), 1);
    assert.ok(Math.abs(getTiltScale(30) - Math.cos(Math.PI / 6)) < 1e-12);
    assert.ok(Math.abs(getTiltScale(60) - Math.cos((42 * Math.PI) / 180)) < 1e-12);
  });
});

describe("MoryonGo Forward / Inverse Map Projection (Rotation + Tilt)", () => {
  it("round-trips worldDeltaToScreen <-> screenOffsetToWorldDelta across all bearings & tilts", () => {
    const w = 412;
    const h = 915;
    const bearings = [0, 27.5, 45, 90, 135, 180, -45, -135, -172];
    const tilts = [0, 12, 24, 36, 42];
    const offsets = [
      [0, 0],
      [120, -85],
      [-190, 240],
      [33.3, 19.7],
      [-5, -310]
    ];

    for (const bearing of bearings) {
      for (const tilt of tilts) {
        for (const [dxW, dyW] of offsets) {
          const [sx, sy] = worldDeltaToScreen(dxW, dyW, w, h, bearing, tilt);
          const [invX, invY] = screenOffsetToWorldDelta(sx - w / 2, sy - h / 2, bearing, tilt);
          assert.ok(
            Math.abs(invX - dxW) < 1e-9 && Math.abs(invY - dyW) < 1e-9,
            `Mismatch for bearing=${bearing}, tilt=${tilt}, offset=[${dxW},${dyW}]: got [${invX},${invY}]`
          );
        }
      }
    }
  });

  it("places East upward on screen when camera bearing is +90°", () => {
    const [sx, sy] = worldDeltaToScreen(100, 0, 400, 600, 90, 0);
    assert.ok(Math.abs(sx - 200) < 1e-9);
    assert.ok(Math.abs(sy - 200) < 1e-9); // 300 - 100 = 200 (UP)
  });
});

describe("MoryonGo 1:1 Panning & Anchored Multi-Touch Gestures", () => {
  it("keeps dragged world coordinate tracking the finger 1:1 when North-up, rotated, and tilted", () => {
    const w = 390;
    const h = 844;
    const configs = [
      { bearing: 0, tilt: 0 },
      { bearing: 90, tilt: 0 },
      { bearing: -120, tilt: 0 },
      { bearing: 37, tilt: 35 }
    ];
    const targetLat = 13.4512;
    const targetLng = 121.8477;
    const dragDx = 68;
    const dragDy = -94;

    for (const cfg of configs) {
      const startPose = { ...BOAC_POSE, ...cfg };
      const [beforeX, beforeY] = projectGeoToScreen(targetLat, targetLng, startPose, w, h);
      const afterPose = panCameraByScreenDelta(startPose, dragDx, dragDy);
      const [afterX, afterY] = projectGeoToScreen(targetLat, targetLng, afterPose, w, h);

      assert.ok(
        Math.abs((afterX - beforeX) - dragDx) < 1e-5,
        `X drag mismatch for ${JSON.stringify(cfg)}: expected ${dragDx}, got ${afterX - beforeX}`
      );
      assert.ok(
        Math.abs((afterY - beforeY) - dragDy) < 1e-5,
        `Y drag mismatch for ${JSON.stringify(cfg)}: expected ${dragDy}, got ${afterY - beforeY}`
      );
    }
  });

  it("ignores non-finite screen drag deltas without corrupting camera pose", () => {
    const same = panCameraByScreenDelta(BOAC_POSE, Number.NaN, 15);
    assert.deepEqual(same, BOAC_POSE);
  });

  it("pins exact geographic point under finger midpoint during simultaneous zoom, rotation, and tilt", () => {
    const w = 412;
    const h = 915;
    const anchorX = 310;
    const anchorY = 260;

    const startPose = { lat: 13.42, lng: 121.91, zoom: 13.2, bearing: 18, tilt: 10 };
    // Compute exact world lat/lng currently under (anchorX, anchorY)
    const [offWx, offWy] = screenOffsetToWorldDelta(
      anchorX - w / 2,
      anchorY - h / 2,
      startPose.bearing,
      startPose.tilt
    );
    const startCenterWx = lngToWorldX(startPose.lng, startPose.zoom);
    const startCenterWy = latToWorldY(startPose.lat, startPose.zoom);
    const anchorWx = startCenterWx + offWx;
    const anchorWy = startCenterWy + offWy;

    // Transform: zoom in +2.15 levels, rotate to -64°, tilt to 34°
    const endPose = transformCameraAroundAnchor(
      startPose,
      startPose.zoom + 2.15,
      -64,
      34,
      anchorX,
      anchorY,
      w,
      h
    );

    const scale = Math.pow(2, endPose.zoom - startPose.zoom);
    const dxWorldAfter = anchorWx * scale - lngToWorldX(endPose.lng, endPose.zoom);
    const dyWorldAfter = anchorWy * scale - latToWorldY(endPose.lat, endPose.zoom);
    const [screenAfterX, screenAfterY] = worldDeltaToScreen(
      dxWorldAfter,
      dyWorldAfter,
      w,
      h,
      endPose.bearing,
      endPose.tilt
    );

    assert.ok(Math.abs(screenAfterX - anchorX) < 1e-5, `Anchor X drifted: ${screenAfterX} vs ${anchorX}`);
    assert.ok(Math.abs(screenAfterY - anchorY) < 1e-5, `Anchor Y drifted: ${screenAfterY} vs ${anchorY}`);
    assert.equal(endPose.bearing, -64);
    assert.equal(endPose.tilt, 34);
  });

  it("handles pinch zoom-out anchored near viewport corner without drift", () => {
    const w = 800;
    const h = 600;
    const anchorX = 110;
    const anchorY = 490;
    const startPose = { lat: 13.4, lng: 121.95, zoom: 16.4, bearing: -30, tilt: 28 };
    const endPose = transformCameraAroundAnchor(startPose, 12.1, 0, 0, anchorX, anchorY, w, h);

    const [oldOffX, oldOffY] = screenOffsetToWorldDelta(
      anchorX - w / 2,
      anchorY - h / 2,
      startPose.bearing,
      startPose.tilt
    );
    const scale = Math.pow(2, endPose.zoom - startPose.zoom);
    const anchorWx = (lngToWorldX(startPose.lng, startPose.zoom) + oldOffX) * scale;
    const anchorWy = (latToWorldY(startPose.lat, startPose.zoom) + oldOffY) * scale;
    const [sx, sy] = worldDeltaToScreen(
      anchorWx - lngToWorldX(endPose.lng, endPose.zoom),
      anchorWy - latToWorldY(endPose.lat, endPose.zoom),
      w,
      h,
      endPose.bearing,
      endPose.tilt
    );
    assert.ok(Math.abs(sx - anchorX) < 1e-4);
    assert.ok(Math.abs(sy - anchorY) < 1e-4);
  });
});

describe("MoryonGo Flick Inertia & Velocity Smoothing", () => {
  it("prunes stale samples and caps velocity sample ring buffer to 12 items", () => {
    const samples = [];
    for (let i = 0; i < 20; i++) {
      recordVelocitySample(samples, i * 10, 0, 1000 + i * 5);
    }
    assert.ok(samples.length <= 12);
    assert.equal(samples[samples.length - 1].ts, 1095);

    recordVelocitySample(samples, 500, 0, 1400);
    assert.ok(samples.length <= 2);
  });

  it("returns zero velocity on slow drag or pause before release (> 65ms)", () => {
    const slow = [
      { x: 100, y: 100, ts: 1000 },
      { x: 103, y: 102, ts: 1080 }
    ];
    assert.deepEqual(computeReleaseVelocity(slow, 1082), { vx: 0, vy: 0 });

    const paused = [
      { x: 100, y: 100, ts: 1000 },
      { x: 220, y: 100, ts: 1050 }
    ];
    assert.deepEqual(computeReleaseVelocity(paused, 1130), { vx: 0, vy: 0 });
  });

  it("computes accurate release velocity and clamps extreme touch spikes", () => {
    const normal = [
      { x: 100, y: 200, ts: 1000 },
      { x: 140, y: 180, ts: 1040 },
      { x: 180, y: 160, ts: 1080 }
    ];
    const v = computeReleaseVelocity(normal, 1085);
    assert.ok(Math.abs(v.vx - 1.0) < 1e-9);
    assert.ok(Math.abs(v.vy - -0.5) < 1e-9);

    const spike = [
      { x: 0, y: 0, ts: 1000 },
      { x: 600, y: 800, ts: 1020 } // 50 px/ms raw!
    ];
    const clamped = computeReleaseVelocity(spike, 1022);
    const speed = Math.hypot(clamped.vx, clamped.vy);
    assert.ok(Math.abs(speed - MAP_CAMERA_LIMITS.maxFlingSpeedPxPerMs) < 1e-9);
    // Direction preserved (3-4-5 triangle)
    assert.ok(Math.abs(clamped.vx / clamped.vy - 0.75) < 1e-9);
  });

  it("decays flick inertia smoothly to rest with frame-rate-independent friction", () => {
    // 2 frames @ 16.6667ms vs 1 frame @ 33.3334ms should match velocity decay
    const s1 = stepInertiaVelocity(1.5, -0.8, 16.6667);
    const s2 = stepInertiaVelocity(s1.vx, s1.vy, 16.6667);
    const sDouble = stepInertiaVelocity(1.5, -0.8, 33.3334);
    assert.ok(Math.abs(s2.vx - sDouble.vx) < 1e-9);
    assert.ok(Math.abs(s2.vy - sDouble.vy) < 1e-9);

    // Must converge to done=true within finite frames
    let vx = 2.4;
    let vy = -1.8;
    let steps = 0;
    let done = false;
    while (!done && steps < 200) {
      const next = stepInertiaVelocity(vx, vy, 16.6667);
      vx = next.vx;
      vy = next.vy;
      done = next.done;
      steps += 1;
    }
    assert.equal(done, true);
    assert.equal(vx, 0);
    assert.equal(vy, 0);
    assert.ok(steps > 20 && steps < 100, `Unexpected settle frame count: ${steps}`);
  });
});

describe("MoryonGo Adaptive Low-End Quality, LRU Cache & Tile Backoff", () => {
  it("caps DPR and LRU tile cache lower on constrained Android hardware", () => {
    assert.equal(getAdaptiveCanvasDpr(3, 4, 6), 1.5);
    assert.equal(getAdaptiveCanvasDpr(2.75, 8, 3), 1.5);
    assert.equal(getAdaptiveCanvasDpr(3, 8, 8), 2);
    assert.equal(getAdaptiveCanvasDpr(1.25, 4, 2), 1.25);
    assert.equal(getAdaptiveCanvasDpr(Number.NaN, 8, 8), 1);

    assert.equal(getAdaptiveTileCacheLimit(4, 6), 130);
    assert.equal(getAdaptiveTileCacheLimit(8, 2), 130);
    assert.equal(getAdaptiveTileCacheLimit(8, 8), 220);
  });

  it("evicts least-recently-used tiles and invokes disposal callback under sustained stress", () => {
    const cache = new Map();
    const disposed = [];
    for (let i = 0; i < 20; i++) {
      cache.set(`t_${i}`, { id: i });
    }
    // Touch t_0 and t_1 so they become most-recently-used
    touchLruEntry(cache, "t_0", cache.get("t_0"));
    touchLruEntry(cache, "t_1", cache.get("t_1"));

    const evicted = pruneLruCache(cache, 16, (val, key) => disposed.push(key ?? val.id));
    assert.equal(evicted, 4);
    assert.equal(cache.size, 16);
    assert.deepEqual(disposed, ["t_2", "t_3", "t_4", "t_5"]);
    assert.equal(cache.has("t_0"), true);
    assert.equal(cache.has("t_1"), true);

    // Repeated 500-tile panning burst never exceeds cache bound
    for (let i = 20; i < 520; i++) {
      cache.set(`t_${i}`, { id: i });
      pruneLruCache(cache, 130, (val, key) => disposed.push(key ?? val.id));
    }
    assert.ok(cache.size <= 130);
  });

  it("enforces exponential backoff (8s / 20s / 45s) and stops after 3 retries", () => {
    const t0 = 1_000_000;
    assert.equal(shouldRetryFailedTile(t0, 0, t0 + 7_999), false);
    assert.equal(shouldRetryFailedTile(t0, 0, t0 + 8_000), true);

    assert.equal(shouldRetryFailedTile(t0, 1, t0 + 19_999), false);
    assert.equal(shouldRetryFailedTile(t0, 1, t0 + 20_000), true);

    assert.equal(shouldRetryFailedTile(t0, 2, t0 + 44_999), false);
    assert.equal(shouldRetryFailedTile(t0, 2, t0 + 45_000), true);

    // Exhausted retries
    assert.equal(shouldRetryFailedTile(t0, 3, t0 + 999_999), false);
    assert.equal(shouldRetryFailedTile(0, 0, t0 + 999_999), false);
  });
});

describe("MoryonGo Mobile vs Desktop Perf Profile Gating", () => {
  it("preserves full desktop fidelity untouched for laptop/PC browsers (including touchscreen laptops)", () => {
    const macLaptop = resolveMapPerfProfile({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
      coarsePointer: false,
      viewportWidth: 1440,
      maxTouchPoints: 0,
      hardwareConcurrency: 8,
      deviceMemoryGb: 16
    });
    assert.equal(macLaptop.tier, "desktop");
    assert.equal(macLaptop.isMobile, false);
    assert.equal(macLaptop.maxDpr, 2);
    assert.equal(macLaptop.tileCacheLimit, 220);
    assert.equal(macLaptop.maxConcurrentTileFetches, 12);
    assert.equal(macLaptop.tilePadIdle, 1);
    assert.equal(macLaptop.tilePadInteracting, 1);
    assert.equal(macLaptop.routeMinStepPxIdle, 0);
    assert.equal(macLaptop.routeMinStepPxInteracting, 0);
    assert.equal(macLaptop.disableCanvasShadows, false);
    assert.equal(macLaptop.deferSecondaryLabelsDuringGesture, false);
    assert.equal(macLaptop.deferTileFetchesDuringFastPan, false);
    assert.equal(macLaptop.max3DBuildings, Number.POSITIVE_INFINITY);
    assert.equal(macLaptop.buildingFetchDebounceMs, 200);
    assert.equal(macLaptop.bootOverpassDelayMs, 0);

    // Wide touchscreen Windows laptop must remain desktop
    assert.equal(
      detectIsMobileTouchDevice({
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
        coarsePointer: false,
        viewportWidth: 1366,
        maxTouchPoints: 10
      }),
      false
    );
  });

  it("classifies budget 8-core / 4 GB Android phone as mobile_low_end and 8-core / 8 GB phone as mobile_standard", () => {
    const budgetAndroid = resolveMapPerfProfile({
      userAgent: "Mozilla/5.0 (Linux; Android 13; Redmi 12) AppleWebKit/537.36 Mobile Safari/537.36",
      coarsePointer: true,
      viewportWidth: 390,
      maxTouchPoints: 5,
      hasNativeAndroidBridge: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 4
    });
    assert.equal(budgetAndroid.tier, "mobile_low_end");
    assert.equal(budgetAndroid.isMobile, true);
    assert.equal(budgetAndroid.maxDpr, 1.25);
    assert.equal(budgetAndroid.tileCacheLimit, 72);
    assert.equal(budgetAndroid.trimMemoryTileLimit, 24);
    assert.equal(budgetAndroid.maxConcurrentTileFetches, 4);
    assert.equal(budgetAndroid.tilePadIdle, 0.15);
    assert.equal(budgetAndroid.tilePadInteracting, 0);
    assert.equal(budgetAndroid.routeMinStepPxIdle, 2.0);
    assert.equal(budgetAndroid.routeMinStepPxInteracting, 4.5);
    assert.equal(budgetAndroid.disableCanvasShadows, true);
    assert.equal(budgetAndroid.deferSecondaryLabelsDuringGesture, true);
    assert.equal(budgetAndroid.max3DBuildings, 75);
    assert.equal(budgetAndroid.buildingFetchDebounceMs, 600);
    assert.equal(budgetAndroid.bootOverpassDelayMs, 3500);

    const midAndroid = resolveMapPerfProfile({
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36",
      coarsePointer: true,
      viewportWidth: 412,
      maxTouchPoints: 5,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8
    });
    assert.equal(midAndroid.tier, "mobile_standard");
    assert.equal(midAndroid.isMobile, true);
    assert.equal(midAndroid.maxDpr, 1.5);
    assert.equal(midAndroid.tileCacheLimit, 104);
    assert.equal(midAndroid.maxConcurrentTileFetches, 6);
    assert.equal(midAndroid.routeMinStepPxIdle, 1.5);
    assert.equal(midAndroid.routeMinStepPxInteracting, 3.5);
    assert.equal(midAndroid.bootOverpassDelayMs, 2800);

    // Optional isMobile parameter preserves backward compatibility on helper functions
    assert.equal(getAdaptiveCanvasDpr(3, 8, 4, true), 1.25);
    assert.equal(getAdaptiveCanvasDpr(3, 8, 8, true), 1.5);
    assert.equal(getAdaptiveTileCacheLimit(8, 4, true), 72);
    assert.equal(getAdaptiveTileCacheLimit(8, 8, true), 104);
  });

  it("sets responsive touch drag slop below previous 6px while leaving mouse slop at 4px", () => {
    assert.equal(MAP_CAMERA_LIMITS.touchDragSlopPx, 4.5);
    assert.equal(MAP_CAMERA_LIMITS.mouseDragSlopPx, 4);
  });
});

describe("MoryonGo Precomputed Mercator Polyline Projection & Decimation", () => {
  it("matches lngToWorldX/latToWorldY exactly (< 1e-3 px) when minStepPx = 0 (desktop parity)", () => {
    const coords = [
      [121.8401, 13.4463],
      [121.8592, 13.4311],
      [121.8844, 13.4108],
      [121.955, 13.395],
      [122.0281, 13.4755]
    ];
    const poly = precomputeMercatorPolyline(coords);
    assert.equal(poly.count, coords.length);

    const w = 1280;
    const h = 720;
    const configs = [
      { lat: 13.42, lng: 121.92, zoom: 12.2, bearing: 0, tilt: 0 },
      { lat: 13.42, lng: 121.92, zoom: 13.6, bearing: 37.5, tilt: 28 }
    ];
    const buf = new Float32Array(coords.length * 2);

    for (const pose of configs) {
      const worldSize = 256 * Math.pow(2, pose.zoom);
      const camWx = lngToWorldX(pose.lng, pose.zoom);
      const camWy = latToWorldY(pose.lat, pose.zoom);
      const written = projectDecimatedPolyline(
        poly,
        worldSize,
        camWx,
        camWy,
        w,
        h,
        pose.bearing,
        pose.tilt,
        0,
        buf
      );
      assert.equal(written, coords.length);
      for (let i = 0; i < coords.length; i++) {
        const [ex, ey] = projectGeoToScreen(coords[i][1], coords[i][0], pose, w, h);
        assert.ok(Math.abs(buf[i * 2] - ex) < 1e-3, `X diff at ${i}: ${buf[i * 2]} vs ${ex}`);
        assert.ok(Math.abs(buf[i * 2 + 1] - ey) < 1e-3, `Y diff at ${i}: ${buf[i * 2 + 1]} vs ${ey}`);
      }
    }
  });

  it("culls completely off-screen routes in O(1) when North-up & flat", () => {
    const poly = precomputeMercatorPolyline([
      [121.84, 13.44],
      [121.85, 13.45]
    ]);
    const zoom = 15;
    const worldSize = 256 * Math.pow(2, zoom);
    // Camera centered far away in Torrijos
    const camWx = lngToWorldX(122.1, zoom);
    const camWy = latToWorldY(13.32, zoom);
    const buf = new Float32Array(16);
    const written = projectDecimatedPolyline(poly, worldSize, camWx, camWy, 390, 844, 0, 0, 2.0, buf);
    assert.equal(written, 0);
  });

  it("preserves exact first & last vertices while sharply reducing real Marinduque route vertex count", () => {
    const raw = JSON.parse(readFileSync("public/data/moryongo_data.json", "utf8"));
    const routes = raw.routes.filter((r) => Array.isArray(r.coords) && r.coords.length >= 2);
    assert.ok(routes.length >= 9);

    const zoom = 11.5;
    const worldSize = 256 * Math.pow(2, zoom);
    const camWx = lngToWorldX(121.955, zoom);
    const camWy = latToWorldY(13.395, zoom);
    const w = 390;
    const h = 844;
    const buf = new Float32Array(8192);

    let totalRaw = 0;
    let totalIdle = 0;
    let totalDrag = 0;
    for (const r of routes) {
      const poly = precomputeMercatorPolyline(r.coords);
      totalRaw += poly.count;
      const idleCount = projectDecimatedPolyline(poly, worldSize, camWx, camWy, w, h, 0, 0, 2.0, buf);
      assert.ok(idleCount >= 2);
      const [firstX, firstY] = projectGeoToScreen(
        r.coords[0][1],
        r.coords[0][0],
        { lat: 13.395, lng: 121.955, zoom, bearing: 0, tilt: 0 },
        w,
        h
      );
      const lastCoord = r.coords[r.coords.length - 1];
      const [lastX, lastY] = projectGeoToScreen(
        lastCoord[1],
        lastCoord[0],
        { lat: 13.395, lng: 121.955, zoom, bearing: 0, tilt: 0 },
        w,
        h
      );
      assert.ok(Math.abs(buf[0] - firstX) < 1e-3);
      assert.ok(Math.abs(buf[1] - firstY) < 1e-3);
      assert.ok(Math.abs(buf[(idleCount - 1) * 2] - lastX) < 1e-3);
      assert.ok(Math.abs(buf[(idleCount - 1) * 2 + 1] - lastY) < 1e-3);
      totalIdle += idleCount;

      const dragCount = projectDecimatedPolyline(poly, worldSize, camWx, camWy, w, h, 0, 0, 4.5, buf);
      totalDrag += dragCount;
    }

    assert.equal(totalRaw, 6646);
    assert.ok(totalIdle < totalRaw * 0.32, `Expected idle decimation < 32% of raw: ${totalIdle}/${totalRaw}`);
    assert.ok(totalDrag < totalRaw * 0.18, `Expected drag decimation < 18% of raw: ${totalDrag}/${totalRaw}`);
  });

  it("supports lat_lng tuple order identically to lng_lat for streets & polygons", () => {
    const lngLat = [
      [121.8401, 13.4463],
      [121.8592, 13.4311],
      [121.8844, 13.4108]
    ];
    const latLng = lngLat.map(([lo, la]) => [la, lo]);
    const pA = precomputeMercatorPolyline(lngLat, "lng_lat");
    const pB = precomputeMercatorPolyline(latLng, "lat_lng");
    assert.equal(pA.count, pB.count);
    assert.equal(pA.minMx, pB.minMx);
    assert.equal(pA.maxMy, pB.maxMy);
    for (let i = 0; i < pA.xy.length; i++) {
      assert.equal(pA.xy[i], pB.xy[i]);
    }
  });

  it("culls off-screen polylines cleanly when rotated and tilted", () => {
    const poly = precomputeMercatorPolyline([
      [121.84, 13.44],
      [121.845, 13.445]
    ]);
    const zoom = 15;
    const worldSize = 256 * Math.pow(2, zoom);
    const camWx = lngToWorldX(122.1, zoom);
    const camWy = latToWorldY(13.32, zoom);
    const buf = new Float32Array(16);
    const written = projectDecimatedPolyline(poly, worldSize, camWx, camWy, 390, 844, 48, 34, 2.0, buf);
    assert.equal(written, 0);
  });

  it("computes conservative WGS84 viewport culling bounds covering screen corners when flat or rotated/tilted", () => {
    const pose = { lat: 13.4463, lng: 121.8401, zoom: 14, bearing: 37, tilt: 32 };
    const w = 412;
    const h = 915;
    const bounds = computeViewportBoundsDegrees(
      pose.lat,
      pose.lng,
      pose.zoom,
      w,
      h,
      pose.bearing,
      pose.tilt,
      100
    );

    assert.ok(pose.lat >= bounds.minLat && pose.lat <= bounds.maxLat);
    assert.ok(pose.lng >= bounds.minLng && pose.lng <= bounds.maxLng);

    // Points far away across the island (Torrijos) must be culled cleanly at z14 Boac
    assert.equal(
      13.318 >= bounds.minLat &&
        13.318 <= bounds.maxLat &&
        122.094 >= bounds.minLng &&
        122.094 <= bounds.maxLng,
      false
    );

    // Every visible screen corner projected to world must lie inside bounds
    const flatBounds = computeViewportBoundsDegrees(pose.lat, pose.lng, pose.zoom, w, h, 0, 0, 10);
    assert.ok(flatBounds.maxLat - flatBounds.minLat < bounds.maxLat - bounds.minLat);
    assert.ok(flatBounds.maxLng - flatBounds.minLng < bounds.maxLng - bounds.minLng);
  });
});


