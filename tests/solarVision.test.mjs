import test from "node:test";
import assert from "node:assert/strict";
import {
  computeSolarPosition,
  formatDurationHoursMinutes,
  resolvePermissionSafeSolarCoords,
  solarAzimuthToCompass
} from "./.bundles/solarPositionEngine.bundle.mjs";
import {
  classifySolarConditionState,
  classifySolarIntensityTier,
  getSolarIntensityOverlayColor,
  parseOpenMeteoSolarResponse,
  resolveSolarSample
} from "./.bundles/solarVisionValidation.bundle.mjs";
import {
  buildAllMunicipalitiesSolarUrl,
  buildPointSolarUrl
} from "./.bundles/solarVisionService.bundle.mjs";

function phtMs(isoWithoutOffset) {
  return Date.parse(`${isoWithoutOffset}+08:00`);
}

test("computeSolarPosition computes accurate elevation, azimuth, sunrise, sunset & daylight duration in Asia/Manila", () => {
  // June 21 solstice noon in Boac (13.4483°N, 121.8418°E): sun passes ~10° north of zenith (~80° elevation, North azimuth)
  const juneNoon = phtMs("2026-06-21T12:00:00");
  const posJune = computeSolarPosition(juneNoon, 13.4483, 121.8418);
  assert.equal(posJune.timezone, "Asia/Manila");
  assert.ok(posJune.solarElevationDeg > 75 && posJune.solarElevationDeg <= 90, `June noon elevation ${posJune.solarElevationDeg}`);
  assert.ok(
    posJune.solarAzimuthDeg <= 40 || posJune.solarAzimuthDeg >= 320,
    `June noon azimuth in Boac should be toward North, got ${posJune.solarAzimuthDeg}`
  );
  assert.ok(posJune.daylightDurationSec > 12.5 * 3600 && posJune.daylightDurationSec < 13.2 * 3600);
  assert.ok(posJune.remainingDaylightSec > 5 * 3600);

  // December 21 solstice noon in Boac: sun is south (~53° elevation, South azimuth ~180°)
  const decNoon = phtMs("2026-12-21T12:00:00");
  const posDec = computeSolarPosition(decNoon, 13.4483, 121.8418);
  assert.ok(posDec.solarElevationDeg > 48 && posDec.solarElevationDeg < 58, `Dec noon elevation ${posDec.solarElevationDeg}`);
  assert.ok(
    posDec.solarAzimuthDeg > 150 && posDec.solarAzimuthDeg < 210,
    `Dec noon azimuth should be South (~180°), got ${posDec.solarAzimuthDeg}`
  );

  // Sunrise vs sunset progression across east (Torrijos 122.0857) & night check
  const nightPos = computeSolarPosition(phtMs("2026-06-21T22:30:00"), 13.3209, 122.0857);
  assert.ok(nightPos.solarElevationDeg < -10);
  assert.equal(nightPos.isDayAstronomical, false);
  assert.equal(nightPos.remainingDaylightSec, 0);

  // Morning azimuth should be eastward (30°..150°), afternoon westward (210°..330°)
  const morningPos = computeSolarPosition(phtMs("2026-03-21T08:30:00"), 13.4483, 121.8418);
  const afternoonPos = computeSolarPosition(phtMs("2026-03-21T15:30:00"), 13.4483, 121.8418);
  assert.ok(morningPos.solarAzimuthDeg >= 60 && morningPos.solarAzimuthDeg <= 130);
  assert.ok(afternoonPos.solarAzimuthDeg >= 230 && afternoonPos.solarAzimuthDeg <= 300);
  assert.equal(solarAzimuthToCompass(90), "E");
  assert.equal(solarAzimuthToCompass(270), "W");
  assert.equal(formatDurationHoursMinutes(4500), "1h 15m");
});

test("resolvePermissionSafeSolarCoords blocks device GPS when permission is not granted", () => {
  const denied = resolvePermissionSafeSolarCoords({
    gpsPermissionState: "denied",
    userLat: 13.45,
    userLng: 121.85,
    fallbackLat: 13.4483,
    fallbackLng: 121.8418
  });
  assert.equal(denied.usingDeviceGps, false);
  assert.equal(denied.lat, 13.4483);

  const prompt = resolvePermissionSafeSolarCoords({
    gpsPermissionState: "unknown",
    userLat: 13.45,
    userLng: 121.85,
    fallbackLat: 13.4483,
    fallbackLng: 121.8418
  });
  assert.equal(prompt.usingDeviceGps, false);

  const granted = resolvePermissionSafeSolarCoords({
    gpsPermissionState: "granted",
    userLat: 13.46,
    userLng: 121.87,
    fallbackLat: 13.4483,
    fallbackLng: 121.8418
  });
  assert.equal(granted.usingDeviceGps, true);
  assert.equal(granted.lat, 13.46);
});

test("scientific W/m² classification and overlay RGBA color suppress night & unavailable data", () => {
  assert.equal(classifySolarIntensityTier(0, true), "night");
  assert.equal(classifySolarIntensityTier(null, false), "unavailable");
  assert.equal(classifySolarIntensityTier(120, false), "very_low");
  assert.equal(classifySolarIntensityTier(310, false), "low");
  assert.equal(classifySolarIntensityTier(520, false), "moderate");
  assert.equal(classifySolarIntensityTier(710, false), "high");
  assert.equal(classifySolarIntensityTier(920, false), "very_high");

  const nightColor = getSolarIntensityOverlayColor({
    ghiWm2: 0,
    solarElevationDeg: -15,
    condition: "night",
    opacity: 0.65,
    autoHideAtNight: true
  });
  assert.equal(nightColor.alpha, 0);

  const unavailColor = getSolarIntensityOverlayColor({
    ghiWm2: null,
    solarElevationDeg: 45,
    condition: "unavailable",
    opacity: 0.65
  });
  assert.equal(unavailColor.alpha, 0);

  const highColor = getSolarIntensityOverlayColor({
    ghiWm2: 750,
    solarElevationDeg: 62,
    condition: "sunny",
    opacity: 0.6
  });
  assert.equal(highColor.tier, "high");
  assert.ok(highColor.alpha > 0.25 && highColor.alpha <= 0.78);
  assert.ok(highColor.r >= 240 && highColor.g < 170);
});

test("classifySolarConditionState handles SUNNY, PARTLY_CLOUDY, CLOUDY, RAINY, SUNSET, NIGHT, UNAVAILABLE accurately", () => {
  assert.equal(
    classifySolarConditionState({
      ghiWm2: null,
      solarElevationDeg: 40,
      isDayModel: true,
      isSunsetWindow: false,
      weatherCode: 0,
      cloudCoverPct: 10,
      precipitationMm: 0
    }),
    "unavailable"
  );
  assert.equal(
    classifySolarConditionState({
      ghiWm2: 0,
      solarElevationDeg: -20,
      isDayModel: false,
      isSunsetWindow: false,
      weatherCode: 0,
      cloudCoverPct: 10,
      precipitationMm: 0
    }),
    "night"
  );
  assert.equal(
    classifySolarConditionState({
      ghiWm2: 240,
      solarElevationDeg: 42,
      isDayModel: true,
      isSunsetWindow: false,
      weatherCode: 63,
      cloudCoverPct: 90,
      precipitationMm: 2.5
    }),
    "rainy"
  );
  assert.equal(
    classifySolarConditionState({
      ghiWm2: 90,
      solarElevationDeg: 5.5,
      isDayModel: true,
      isSunsetWindow: true,
      weatherCode: 1,
      cloudCoverPct: 25,
      precipitationMm: 0
    }),
    "sunset"
  );
  assert.equal(
    classifySolarConditionState({
      ghiWm2: 810,
      solarElevationDeg: 68,
      isDayModel: true,
      isSunsetWindow: false,
      weatherCode: 0,
      cloudCoverPct: 8,
      precipitationMm: 0
    }),
    "sunny"
  );
  assert.equal(
    classifySolarConditionState({
      ghiWm2: 180,
      solarElevationDeg: 50,
      isDayModel: true,
      isSunsetWindow: false,
      weatherCode: 3,
      cloudCoverPct: 92,
      precipitationMm: 0
    }),
    "cloudy"
  );
});

test("parseOpenMeteoSolarResponse strictly parses verified schema, rejects invalid payloads, and preserves NWP grid metadata", () => {
  const samplePayload = {
    latitude: 13.462214,
    longitude: 121.866425,
    timezone: "Asia/Manila",
    current: {
      time: "2026-06-21T12:00",
      shortwave_radiation: 835,
      direct_radiation: 620,
      diffuse_radiation: 215,
      direct_normal_irradiance: 740,
      global_tilted_irradiance: 835,
      terrestrial_radiation: 1265,
      cloud_cover: 18,
      weather_code: 1,
      is_day: 1
    },
    hourly: {
      time: ["2026-06-21T11:00", "2026-06-21T12:00", "2026-06-21T13:00"],
      shortwave_radiation: [720, 835, 790],
      direct_radiation: [520, 620, 580],
      diffuse_radiation: [200, 215, 210],
      direct_normal_irradiance: [650, 740, 710],
      global_tilted_irradiance: [720, 835, 790],
      terrestrial_radiation: [1200, 1265, 1240],
      cloud_cover: [20, 18, 22],
      weather_code: [1, 1, 2],
      is_day: [1, 1, 1]
    },
    daily: {
      time: ["2026-06-21"],
      sunrise: ["2026-06-21T05:27"],
      sunset: ["2026-06-21T18:24"],
      daylight_duration: [46620]
    }
  };

  const fetchedAtMs = phtMs("2026-06-21T12:05:00");
  const bundle = parseOpenMeteoSolarResponse(samplePayload, {
    id: "solar_boac",
    municipality: "Boac",
    label: "Boac",
    requestedLat: 13.4483,
    requestedLng: 121.8418,
    endpoint: buildPointSolarUrl(13.4483, 121.8418),
    fetchedAtMs
  });

  assert.equal(bundle.error, null);
  assert.equal(bundle.gridLat, 13.462214);
  assert.equal(bundle.gridLng, 121.866425);
  assert.equal(bundle.current?.ghiWm2, 835);
  assert.equal(bundle.hourly.length, 3);
  assert.equal(bundle.hourly[0].dataKind, "historical_model");
  assert.equal(bundle.hourly[1].dataKind, "modeled_current_estimate");
  assert.equal(bundle.hourly[2].dataKind, "forecast");

  const resolvedCurrent = resolveSolarSample({
    bundle,
    selectedTimeIso: null,
    nowMs: fetchedAtMs
  });
  assert.equal(resolvedCurrent.isAvailable, true);
  assert.equal(resolvedCurrent.ghiWm2, 835);
  assert.equal(resolvedCurrent.tier, "very_high");
  assert.equal(resolvedCurrent.condition, "sunny");

  const resolvedForecast = resolveSolarSample({
    bundle,
    selectedTimeIso: "2026-06-21T13:00",
    nowMs: fetchedAtMs
  });
  assert.equal(resolvedForecast.dataKind, "forecast");
  assert.equal(resolvedForecast.ghiWm2, 790);

  // Error / corrupt payload must NEVER fabricate irradiance
  const bad = parseOpenMeteoSolarResponse(
    { error: true, reason: "Rate limit" },
    {
      id: "solar_boac",
      municipality: "Boac",
      label: "Boac",
      requestedLat: 13.4483,
      requestedLng: 121.8418,
      endpoint: buildPointSolarUrl(13.4483, 121.8418),
      fetchedAtMs
    }
  );
  assert.equal(bad.current, null);
  assert.equal(bad.error, "Rate limit");

  const urlAll6 = buildAllMunicipalitiesSolarUrl();
  assert.ok(urlAll6.includes("13.4483") && urlAll6.includes("122.0291"));
  assert.ok(urlAll6.includes("shortwave_radiation") && urlAll6.includes("Asia%2FManila"));
});
