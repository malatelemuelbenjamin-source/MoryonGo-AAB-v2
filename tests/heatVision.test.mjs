import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HEAT_VISION_THRESHOLDS,
  HEAT_INDEX_THRESHOLDS
} from "./.bundles/heatVisionTypes.bundle.mjs";
import {
  classifyHeatVisionLevel,
  computeIdwScalar,
  describeHeatVisionDataKind,
  getHeatVisionThresholdsForMode,
  interpolateHeatVisionAtCoordinate,
  interpolateHeatVisionRgb,
  resolveHeatVisionSample
} from "./.bundles/heatVisionEngine.bundle.mjs";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  parseOpenMeteoLocationResponse
} from "./.bundles/weatherValidation.bundle.mjs";
import { buildOpenMeteoUrl } from "./.bundles/weatherService.bundle.mjs";

function phtMs(isoWithoutOffset) {
  return Date.parse(`${isoWithoutOffset}+08:00`);
}

function makeSampleOpenMeteoRaw(lat, lng, curTemp, curRh, hourlyTemps) {
  return {
    latitude: lat,
    longitude: lng,
    timezone: "Asia/Manila",
    current: {
      time: "2026-06-21T13:00",
      temperature_2m: curTemp,
      relative_humidity_2m: curRh,
      apparent_temperature: curTemp + 3.2,
      is_day: 1,
      weather_code: 1
    },
    hourly: {
      time: ["2026-06-21T11:00", "2026-06-21T13:00", "2026-06-21T15:00", "2026-06-21T23:00"],
      temperature_2m: hourlyTemps,
      relative_humidity_2m: [curRh, curRh, curRh - 4, 82],
      apparent_temperature: hourlyTemps.map((t) => t + 2.8),
      weather_code: [1, 1, 2, 0],
      is_day: [1, 1, 1, 0]
    },
    daily: {
      time: ["2026-06-21"],
      temperature_2m_max: [Math.max(...hourlyTemps)],
      temperature_2m_min: [25.4]
    }
  };
}

test("HeatVision classifies exact 5 air temperature tiers, custom thresholds, and refuses invalid inputs", () => {
  assert.equal(DEFAULT_HEAT_VISION_THRESHOLDS.levels.length, 5);

  const l1 = classifyHeatVisionLevel(26.4);
  assert.equal(l1?.level, 1);
  assert.equal(l1?.labelEn, "Mild Warmth");
  assert.equal(l1?.hexColor, "#FFF176");

  const l2 = classifyHeatVisionLevel(29.5);
  assert.equal(l2?.level, 2);
  assert.equal(l2?.labelEn, "Warm");
  assert.equal(l2?.hexColor, "#FFCA28");

  const l3 = classifyHeatVisionLevel(31.8);
  assert.equal(l3?.level, 3);
  assert.equal(l3?.labelEn, "Hot");
  assert.equal(l3?.hexColor, "#FF9800");

  const l4 = classifyHeatVisionLevel(33.9);
  assert.equal(l4?.level, 4);
  assert.equal(l4?.labelEn, "Very Hot");
  assert.equal(l4?.hexColor, "#F4511E");

  const l5 = classifyHeatVisionLevel(36.2);
  assert.equal(l5?.level, 5);
  assert.equal(l5?.labelEn, "Extreme Hot");
  assert.equal(l5?.hexColor, "#D32F2F");

  // Missing / corrupt / NaN must NEVER invent a level or 0°C
  assert.equal(classifyHeatVisionLevel(null), null);
  assert.equal(classifyHeatVisionLevel(undefined), null);
  assert.equal(classifyHeatVisionLevel(Number.NaN), null);
  assert.equal(classifyHeatVisionLevel(120), null);

  // Configurable thresholds override works without modifying app logic
  const customCfg = {
    ...DEFAULT_HEAT_VISION_THRESHOLDS,
    configId: "custom-cool-v1",
    levels: DEFAULT_HEAT_VISION_THRESHOLDS.levels.map((lvl) => ({
      ...lvl,
      minC: lvl.minC !== null ? lvl.minC - 2 : null,
      maxExclusiveC: lvl.maxExclusiveC !== null ? lvl.maxExclusiveC - 2 : null
    }))
  };
  assert.equal(classifyHeatVisionLevel(33.5, customCfg)?.level, 5);
});

test("interpolateHeatVisionRgb transitions smoothly across levels and returns null on missing data", () => {
  assert.equal(interpolateHeatVisionRgb(null), null);
  assert.equal(interpolateHeatVisionRgb(Number.NaN), null);

  const cool = interpolateHeatVisionRgb(25.0);
  const mid = interpolateHeatVisionRgb(32.0);
  const hot = interpolateHeatVisionRgb(37.5);
  assert.deepEqual(cool, [255, 241, 118]);
  assert.deepEqual(mid, [255, 152, 0]);
  assert.deepEqual(hot, [211, 47, 47]);

  const blend = interpolateHeatVisionRgb(30.75);
  assert.ok(blend !== null);
  assert.ok(blend[1] > 152 && blend[1] < 202, `Expected green channel blend between L2 and L3, got ${blend[1]}`);
});

test("resolveHeatVisionSample accurately distinguishes past modeled hours, current estimate, forecast, and nighttime behavior", () => {
  const fetchedAtMs = phtMs("2026-06-21T13:05:00");
  const raw = makeSampleOpenMeteoRaw(13.4483, 121.8418, 33.4, 72, [30.1, 33.4, 34.8, 31.4]);
  const bundle = parseOpenMeteoLocationResponse(raw, {
    id: "muni_boac",
    label: "Boac, Marinduque",
    municipality: "Boac",
    requestedLat: 13.4483,
    requestedLng: 121.8418,
    providerEndpoint: "https://api.open-meteo.com/v1/forecast",
    fetchedAtMs
  });

  // Live modeled current estimate
  const currentSample = resolveHeatVisionSample({
    bundle,
    selectedTimeIso: null,
    nowMs: fetchedAtMs
  });
  assert.equal(currentSample.isAvailable, true);
  assert.equal(currentSample.dataKind, "modeled_current_estimate");
  assert.equal(currentSample.airTempC, 33.4);
  assert.equal(currentSample.levelId, "very_hot");
  assert.ok(currentSample.heatIndexC !== null && currentSample.heatIndexC > 33.4);

  // Past modeled hour (11:00 < 13:00 current)
  const pastSample = resolveHeatVisionSample({
    bundle,
    selectedTimeIso: "2026-06-21T11:00",
    nowMs: fetchedAtMs
  });
  assert.equal(pastSample.dataKind, "historical_model");
  assert.equal(pastSample.airTempC, 30.1);
  assert.equal(pastSample.levelId, "warm");

  // Upcoming forecast hour (15:00 > 13:00 current) — must NOT be tagged as current
  const forecastSample = resolveHeatVisionSample({
    bundle,
    selectedTimeIso: "2026-06-21T15:00",
    nowMs: fetchedAtMs
  });
  assert.equal(forecastSample.dataKind, "forecast");
  assert.equal(forecastSample.airTempC, 34.8);
  assert.equal(describeHeatVisionDataKind(forecastSample.dataKind, false), "Hourly Forecast Model");

  // Nighttime 23:00 remains strictly data-driven (hot night stays Hot, never auto-hidden)
  const nightSample = resolveHeatVisionSample({
    bundle,
    selectedTimeIso: "2026-06-21T23:00",
    nowMs: fetchedAtMs
  });
  assert.equal(nightSample.isAvailable, true);
  assert.equal(nightSample.airTempC, 31.4);
  assert.equal(nightSample.levelId, "hot");

  // Separate Heat Index mode uses HEAT_INDEX_THRESHOLDS
  const hiModeThresholds = getHeatVisionThresholdsForMode("heat_index");
  assert.equal(hiModeThresholds.configId, HEAT_INDEX_THRESHOLDS.configId);
  const hiSample = resolveHeatVisionSample({
    bundle,
    selectedTimeIso: null,
    nowMs: fetchedAtMs,
    measurementMode: "heat_index"
  });
  assert.equal(hiSample.measurementMode, "heat_index");
  assert.equal(hiSample.activeMetricC, hiSample.heatIndexC);
  assert.notEqual(hiSample.activeMetricC, hiSample.airTempC);

  // Missing bundle must return explicit Unavailable (never fake 0°C)
  const missingSample = resolveHeatVisionSample({
    bundle: null,
    selectedTimeIso: null,
    nowMs: fetchedAtMs,
    fallbackCoord: { municipality: "Boac", lat: 13.4483, lng: 121.8418 }
  });
  assert.equal(missingSample.isAvailable, false);
  assert.equal(missingSample.levelId, "unavailable");
  assert.equal(missingSample.airTempC, null);
});

test("interpolateHeatVisionAtCoordinate interpolates across all 6 municipalities and discloses IDW uncertainty", () => {
  const fetchedAtMs = phtMs("2026-06-21T13:05:00");
  const tempsByMuni = {
    Boac: 32.5,
    Mogpog: 31.8,
    Gasan: 32.0,
    Buenavista: 30.8,
    Torrijos: 29.6,
    "Santa Cruz": 33.4
  };

  const samples = {};
  for (const m of MARINDUQUE_MUNICIPALITY_COORDS) {
    const t = tempsByMuni[m.name];
    const bundle = parseOpenMeteoLocationResponse(
      makeSampleOpenMeteoRaw(m.lat, m.lng, t, 70, [t - 1.5, t, t + 1.0, t - 2.2]),
      {
        id: `muni_${m.name}`,
        label: `${m.name}, Marinduque`,
        municipality: m.name,
        requestedLat: m.lat,
        requestedLng: m.lng,
        providerEndpoint: "https://api.open-meteo.com/v1/forecast",
        fetchedAtMs
      }
    );
    samples[m.name] = resolveHeatVisionSample({
      bundle,
      selectedTimeIso: null,
      nowMs: fetchedAtMs,
      fallbackCoord: { municipality: m.name, lat: m.lat, lng: m.lng }
    });
  }

  // Midpoint in central Marinduque (between Boac and Santa Cruz/Torrijos)
  const tapped = interpolateHeatVisionAtCoordinate({
    lat: 13.41,
    lng: 121.95,
    municipalSamples: samples,
    nowMs: fetchedAtMs,
    locationLabel: "Brgy. Malibago, Torrijos",
    municipality: "Torrijos"
  });

  assert.equal(tapped.isAvailable, true);
  assert.equal(tapped.isInterpolated, true);
  assert.ok(tapped.spatialResolutionNote.includes("IDW"));
  assert.ok(
    tapped.airTempC !== null && tapped.airTempC >= 29.6 && tapped.airTempC <= 33.4,
    `Interpolated temp ${tapped.airTempC} should stay within municipal bounds`
  );

  // Verify exact IDW point match near Santa Cruz returns Santa Cruz's exact value
  const exactIdw = computeIdwScalar(
    13.4763,
    122.0291,
    MARINDUQUE_MUNICIPALITY_COORDS.map((m) => ({
      lat: m.lat,
      lng: m.lng,
      value: tempsByMuni[m.name]
    }))
  );
  assert.equal(exactIdw, 33.4);

  // Verify shared Open-Meteo URL retains past_hours=12 and all 6 coordinates
  const url = buildOpenMeteoUrl(
    MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.lat),
    MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.lng)
  );
  assert.ok(url.includes("past_hours=12"));
  assert.ok(url.includes("temperature_2m"));
  assert.ok(url.includes("relative_humidity_2m"));
  assert.ok(url.includes("apparent_temperature"));
});

test("HeatVision refuses fabricated or corrupt data and stays unavailable across all 6 municipalities when telemetry is missing", () => {
  const nowMs = phtMs("2026-06-21T14:00:00");

  // 1. Corrupt / absurd Open-Meteo current reading must sanitize to null (never fake 0°C)
  const corruptRaw = {
    latitude: 13.4483,
    longitude: 121.8418,
    timezone: "Asia/Manila",
    current: {
      time: "2026-06-21T14:00",
      temperature_2m: 999,
      relative_humidity_2m: 250,
      apparent_temperature: -200,
      weather_code: 0
    },
    hourly: {
      time: [],
      temperature_2m: []
    },
    daily: {
      time: []
    }
  };
  const parsedCorrupt = parseOpenMeteoLocationResponse(corruptRaw, {
    id: "muni_boac",
    label: "Boac, Marinduque",
    municipality: "Boac",
    requestedLat: 13.4483,
    requestedLng: 121.8418,
    providerEndpoint: "https://api.open-meteo.com/v1/forecast",
    fetchedAtMs: nowMs
  });
  const corruptSample = resolveHeatVisionSample({
    bundle: parsedCorrupt,
    selectedTimeIso: null,
    nowMs,
    fallbackCoord: { municipality: "Boac", lat: 13.4483, lng: 121.8418 }
  });
  assert.equal(corruptSample.isAvailable, false);
  assert.equal(corruptSample.airTempC, null);
  assert.equal(corruptSample.activeMetricC, null);
  assert.equal(corruptSample.levelId, "unavailable");

  // 2. Empty offline state across all 6 towns must return unavailable for IDW coordinates
  const emptyMunicipalSamples = {};
  for (const m of MARINDUQUE_MUNICIPALITY_COORDS) {
    emptyMunicipalSamples[m.name] = resolveHeatVisionSample({
      bundle: null,
      selectedTimeIso: null,
      nowMs,
      fallbackCoord: { municipality: m.name, lat: m.lat, lng: m.lng }
    });
    assert.equal(emptyMunicipalSamples[m.name].isAvailable, false);
  }
  const tappedOffline = interpolateHeatVisionAtCoordinate({
    lat: 13.42,
    lng: 121.92,
    municipalSamples: emptyMunicipalSamples,
    nowMs,
    locationLabel: "Offline Point"
  });
  assert.equal(tappedOffline.isAvailable, false);
  assert.equal(tappedOffline.airTempC, null);
  assert.equal(tappedOffline.levelId, "unavailable");
});


