import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NIGHT_VISION_PREFS,
  MARINDUQUE_SOLAR_LAT,
  MARINDUQUE_SOLAR_LNG,
  TRANSITION_WINDOW_MS,
  analyzeRouteNightLighting,
  buildAmbientLightNodes,
  computeMunicipalityLightingCoverage,
  computeNoaaSolarTimes,
  createPendingLightingRecord,
  describeSolarPhase,
  evaluateSolarState,
  findDuplicateLightingRecord,
  getManilaDateParts,
  isValidMarinduqueLightingCoord,
  resolveEffectiveNightFactor,
  sanitizeNightVisionPrefs,
  selectVisibleLightsForZoom,
  validateLightingRecordInput
} from "./.bundles/nightVisionEngine.bundle.mjs";
import { parseOsmStreetLampResponse } from "./.bundles/nightLightingService.bundle.mjs";

function phtMs(isoWithoutOffset) {
  return Date.parse(`${isoWithoutOffset}+08:00`);
}

test("computeNoaaSolarTimes returns realistic Marinduque PHT sunrise/sunset across the year", () => {
  const sampleDates = [
    "2026-01-15T12:00:00",
    "2026-03-21T12:00:00",
    "2026-06-21T12:00:00",
    "2026-09-23T12:00:00",
    "2026-12-21T12:00:00"
  ];
  for (const iso of sampleDates) {
    const ms = phtMs(iso);
    const solar = computeNoaaSolarTimes(ms, MARINDUQUE_SOLAR_LAT, MARINDUQUE_SOLAR_LNG);
    assert.ok(solar.sunsetMs > solar.sunriseMs, `sunset after sunrise on ${iso}`);
    const sr = getManilaDateParts(solar.sunriseMs);
    const ss = getManilaDateParts(solar.sunsetMs);
    const srMin = sr.hour * 60 + sr.minute;
    const ssMin = ss.hour * 60 + ss.minute;
    // Marinduque (~13.45°N, 121.84°E, UTC+8): sunrise ~05:20–06:30, sunset ~17:20–18:35
    assert.ok(srMin >= 5 * 60 + 15 && srMin <= 6 * 60 + 35, `sunrise ${sr.hour}:${sr.minute} on ${iso}`);
    assert.ok(ssMin >= 17 * 60 + 15 && ssMin <= 18 * 60 + 40, `sunset ${ss.hour}:${ss.minute} on ${iso}`);
    // Solar noon altitude should be high above the horizon
    assert.ok(solar.solarAltitudeDeg > 45 && solar.solarAltitudeDeg <= 90);
  }
});

test("evaluateSolarState smoothly transitions through day, sunset, night, sunrise, and midnight rollover", () => {
  const noon = phtMs("2026-04-10T12:00:00");
  const dayState = evaluateSolarState(noon);
  assert.equal(dayState.phase, "day");
  assert.equal(dayState.nightFactor, 0);
  assert.equal(dayState.source, "noaa_astronomical");

  // Mid sunset transition
  const midSunset = dayState.sunsetMs + Math.round(TRANSITION_WINDOW_MS.postSunsetMs * 0.4);
  const duskState = evaluateSolarState(midSunset);
  assert.equal(duskState.phase, "sunset_transition");
  assert.ok(duskState.nightFactor > 0 && duskState.nightFactor < 1);

  // Full night after dusk window
  const lateNight = phtMs("2026-04-10T22:30:00");
  const nightState = evaluateSolarState(lateNight);
  assert.equal(nightState.phase, "night");
  assert.equal(nightState.nightFactor, 1);

  // Midnight rollover (00:15 PHT next day)
  const afterMidnight = phtMs("2026-04-11T00:15:00");
  const rollState = evaluateSolarState(afterMidnight);
  assert.equal(rollState.manilaDateIso, "2026-04-11");
  assert.equal(rollState.phase, "night");
  assert.equal(rollState.nightFactor, 1);

  // Mid sunrise transition
  const dawnNoaa = computeNoaaSolarTimes(afterMidnight);
  const midSunrise = dawnNoaa.sunriseMs - Math.round(TRANSITION_WINDOW_MS.preSunriseMs * 0.4);
  const dawnState = evaluateSolarState(midSunrise);
  assert.equal(dawnState.phase, "sunrise_transition");
  assert.ok(dawnState.nightFactor > 0 && dawnState.nightFactor < 1);

  assert.ok(describeSolarPhase(dayState.phase, false).length > 0);
  assert.ok(describeSolarPhase(nightState.phase, true).length > 0);
});

test("evaluateSolarState accepts plausible live Open-Meteo sunrise/sunset and rejects wrong-date or implausible values", () => {
  const noon = phtMs("2026-05-15T12:00:00");
  const noaa = computeNoaaSolarTimes(noon);
  const liveSrIso = new Date(noaa.sunriseMs + 3 * 60_000).toISOString();
  const liveSsIso = new Date(noaa.sunsetMs - 2 * 60_000).toISOString();

  const live = evaluateSolarState(noon, {
    openMeteoSunriseIso: liveSrIso,
    openMeteoSunsetIso: liveSsIso,
    useLiveProvider: true
  });
  assert.equal(live.source, "open_meteo_daily");
  assert.equal(live.sunriseMs, Date.parse(liveSrIso));

  // Wrong PHT date (May 14 05:30 PHT = May 13 21:30Z) falls back to NOAA
  const wrongDate = evaluateSolarState(noon, {
    openMeteoSunriseIso: "2026-05-13T21:30:00.000Z",
    openMeteoSunsetIso: "2026-05-14T10:15:00.000Z",
    useLiveProvider: true
  });
  assert.equal(wrongDate.source, "noaa_astronomical");

  // Implausible shift (>35 min) falls back to NOAA
  const shifted = evaluateSolarState(noon, {
    openMeteoSunriseIso: new Date(noaa.sunriseMs + 90 * 60_000).toISOString(),
    openMeteoSunsetIso: new Date(noaa.sunsetMs - 90 * 60_000).toISOString(),
    useLiveProvider: true
  });
  assert.equal(shifted.source, "noaa_astronomical");

  // Live provider disabled explicitly
  const offlinePref = evaluateSolarState(noon, {
    openMeteoSunriseIso: liveSrIso,
    openMeteoSunsetIso: liveSsIso,
    useLiveProvider: false
  });
  assert.equal(offlinePref.source, "noaa_astronomical");
});

test("resolveEffectiveNightFactor and sanitizeNightVisionPrefs honor mode overrides and clamp bounds", () => {
  const daySolar = evaluateSolarState(phtMs("2026-04-10T12:00:00"));
  assert.equal(resolveEffectiveNightFactor("auto", daySolar), 0);
  assert.equal(resolveEffectiveNightFactor("night", daySolar), 1);
  assert.equal(resolveEffectiveNightFactor("day", daySolar), 0);

  const sanitized = sanitizeNightVisionPrefs({
    mode: "invalid_mode",
    nightBrightness: 9.5,
    animationIntensity: "turbo",
    lightingEnabled: false
  });
  assert.equal(sanitized.mode, "auto");
  assert.equal(sanitized.nightBrightness, 1.3);
  assert.equal(sanitized.animationIntensity, "subtle");
  assert.equal(sanitized.lightingEnabled, false);

  const lowClamp = sanitizeNightVisionPrefs({ nightBrightness: 0.1 });
  assert.equal(lowClamp.nightBrightness, 0.75);
});

test("isValidMarinduqueLightingCoord rejects NaN, Null Island, and open-sea coordinates", () => {
  assert.equal(isValidMarinduqueLightingCoord(13.4463, 121.84), true); // Boac
  assert.equal(isValidMarinduqueLightingCoord(13.4762, 122.027), true); // Santa Cruz
  assert.equal(isValidMarinduqueLightingCoord(0, 0), false); // Null Island
  assert.equal(isValidMarinduqueLightingCoord(NaN, 121.84), false);
  assert.equal(isValidMarinduqueLightingCoord(14.5995, 120.9842), false); // Manila
  assert.equal(isValidMarinduqueLightingCoord(13.0, 121.9), false); // Open sea south
});

test("validateLightingRecordInput enforces HTTPS URLs, bounds, lampCount; createPendingLightingRecord NEVER auto-verifies", () => {
  const badUrl = validateLightingRecordInput({
    name: "Boac Plaza Lamp",
    municipality: "Boac",
    barangay: "Murallon (Pob.)",
    lat: 13.4463,
    lng: 121.84,
    lightingType: "streetlight",
    source: "LGU field check",
    sourceUrl: "javascript:alert(1)"
  });
  assert.equal(badUrl.valid, false);

  const badCount = validateLightingRecordInput({
    name: "Boac Plaza Lamp",
    municipality: "Boac",
    barangay: "Murallon (Pob.)",
    lat: 13.4463,
    lng: 121.84,
    lightingType: "streetlight",
    source: "LGU field check",
    lampCount: 9999
  });
  assert.equal(badCount.valid, false);

  const validInput = {
    name: "Boac Plaza Solar Lamp #1",
    municipality: "Boac",
    barangay: "Murallon (Pob.)",
    lat: 13.4463,
    lng: 121.84,
    lightingType: "streetlight",
    source: "LGU Boac Engineering 2026",
    sourceUrl: "https://marinduque.gov.ph/example",
    lampCount: 4
  };
  assert.equal(validateLightingRecordInput(validInput).valid, true);

  // Strict anti-auto-verification invariant
  const rec = createPendingLightingRecord(validInput, 1770000000000, "rec_1");
  assert.equal(rec.verificationStatus, "pending_review");
  assert.equal(rec.classification, "unavailable");
  assert.equal(rec.verifiedAtMs, null);
  assert.equal(rec.verifiedBy, null);

  // Duplicate detection within 15 m
  const dup = findDuplicateLightingRecord([rec], 13.44635, 121.84002, "streetlight");
  assert.ok(dup !== null && dup.id === "rec_1");

  // Farther away (>50 m) is not duplicate
  const nonDup = findDuplicateLightingRecord([rec], 13.4475, 121.842, "streetlight");
  assert.equal(nonDup, null);

  // Different lighting type at same coord is allowed
  const diffType = findDuplicateLightingRecord([rec], 13.4463, 121.84, "barangay_hall");
  assert.equal(diffType, null);
});

test("buildAmbientLightNodes strictly separates verified vs estimated and returns empty when disabled", () => {
  const pendingRec = createPendingLightingRecord(
    {
      name: "Unverified Test Lamp",
      municipality: "Boac",
      barangay: "Murallon (Pob.)",
      lat: 13.4463,
      lng: 121.84,
      lightingType: "streetlight",
      source: "Field note"
    },
    1770000000000,
    "pending_1"
  );
  const verifiedRec = {
    ...pendingRec,
    id: "verified_1",
    name: "Approved Test Lamp",
    verificationStatus: "verified",
    classification: "verified"
  };

  // Lighting master OFF -> zero nodes
  const offNodes = buildAmbientLightNodes({
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, lightingEnabled: false },
    verifiedRecords: [verifiedRec],
    osmStreetLamps: [],
    stops: [],
    places: []
  });
  assert.equal(offNodes.length, 0);

  // Verified-only mode excludes estimated ambient & excludes pending_review records
  const verifiedOnly = buildAmbientLightNodes({
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, showEstimatedAmbient: false },
    verifiedRecords: [pendingRec, verifiedRec],
    osmStreetLamps: [],
    stops: [],
    places: []
  });
  assert.equal(verifiedOnly.length, 1);
  assert.equal(verifiedOnly[0].id, "ver:verified_1");
  assert.equal(verifiedOnly[0].classification, "verified");

  // With estimated ambient ON, town/barangay nodes exist and are tagged estimated_ambient
  const fullNodes = buildAmbientLightNodes({
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    verifiedRecords: [pendingRec, verifiedRec],
    osmStreetLamps: [],
    stops: [],
    places: []
  });
  assert.ok(fullNodes.some((n) => n.classification === "estimated_ambient"));
  assert.equal(fullNodes.some((n) => n.id === "ver:pending_1"), false);
});

test("selectVisibleLightsForZoom enforces zoom caps, clustering, and preserves individual verified lights at street zoom", () => {
  const fullNodes = buildAmbientLightNodes({
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    verifiedRecords: [
      {
        ...createPendingLightingRecord(
          {
            name: "Lamp A",
            municipality: "Boac",
            barangay: "Murallon (Pob.)",
            lat: 13.4463,
            lng: 121.84,
            lightingType: "streetlight",
            source: "Survey"
          },
          1770000000000,
          "lamp_a"
        ),
        verificationStatus: "verified",
        classification: "verified"
      },
      {
        ...createPendingLightingRecord(
          {
            name: "Lamp B",
            municipality: "Boac",
            barangay: "Murallon (Pob.)",
            lat: 13.4466,
            lng: 121.8403,
            lightingType: "streetlight",
            source: "Survey"
          },
          1770000000000,
          "lamp_b"
        ),
        verificationStatus: "verified",
        classification: "verified"
      }
    ],
    osmStreetLamps: [],
    stops: [],
    places: []
  });

  const provinceBounds = { minLat: 13.16, maxLat: 13.6, minLng: 121.77, maxLng: 122.2 };
  const wide = selectVisibleLightsForZoom(fullNodes, 10.6, provinceBounds, { isMobile: true });
  assert.ok(wide.length <= 16, `expected <= 16 wide-view nodes, got ${wide.length}`);

  const streetBounds = { minLat: 13.44, maxLat: 13.452, minLng: 121.835, maxLng: 121.846 };
  const street = selectVisibleLightsForZoom(fullNodes, 15.2, streetBounds, { isMobile: true });
  assert.ok(street.some((n) => n.id === "ver:lamp_a"));
  assert.ok(street.some((n) => n.id === "ver:lamp_b"));
});

test("computeMunicipalityLightingCoverage covers all 6 municipalities summing to 218 PSGC barangays", () => {
  const cov = computeMunicipalityLightingCoverage({
    records: [],
    osmStreetLamps: [],
    places: []
  });
  assert.equal(cov.length, 6);
  const totalBrgy = cov.reduce((acc, m) => acc + m.totalBarangays, 0);
  assert.equal(totalBrgy, 218);
  assert.ok(cov.every((m) => m.coverageStatus === "estimated_only"));
});

test("analyzeRouteNightLighting computes honest corridor stats with non-alarmist caveat", () => {
  const plan = {
    fromName: "Boac",
    toName: "Mogpog",
    totalDistanceKm: 5.4,
    totalMinutes: 14,
    totalFare: 18,
    transfers: 0,
    fareType: "regular",
    primaryMode: "jeepney",
    legs: [],
    geometry: [
      [121.84, 13.4463],
      [121.85, 13.46],
      [121.8606, 13.4742]
    ]
  };
  const emptyReport = analyzeRouteNightLighting({
    plan,
    verifiedRecords: [],
    osmStreetLamps: [],
    places: []
  });
  assert.ok(emptyReport !== null);
  assert.equal(emptyReport.verifiedLightingPoints, 0);
  assert.equal(emptyReport.checkpointsUnavailable, emptyReport.sampledCheckpoints);
  assert.match(emptyReport.caveatEn, /does not mean a road is unlit or unsafe/i);

  const withLamp = analyzeRouteNightLighting({
    plan,
    verifiedRecords: [
      {
        ...createPendingLightingRecord(
          {
            name: "Boac Corner Lamp",
            municipality: "Boac",
            barangay: "Murallon (Pob.)",
            lat: 13.4464,
            lng: 121.8401,
            lightingType: "streetlight",
            source: "Survey"
          },
          1770000000000,
          "l1"
        ),
        verificationStatus: "verified",
        classification: "verified"
      }
    ],
    osmStreetLamps: [],
    places: []
  });
  assert.equal(withLamp.verifiedLightingPoints, 1);
  assert.equal(withLamp.checkpointsWithVerifiedData, 1);
});

test("parseOsmStreetLampResponse parses real street_lamp and lit=yes entries and drops out-of-bounds nodes", () => {
  const payload = {
    elements: [
      {
        type: "node",
        id: 101,
        lat: 13.4463,
        lon: 121.84,
        tags: { highway: "street_lamp" }
      },
      {
        type: "way",
        id: 202,
        center: { lat: 13.4742, lon: 121.8606 },
        tags: { highway: "primary", lit: "yes" }
      },
      {
        type: "node",
        id: 303,
        lat: 14.5995,
        lon: 120.9842,
        tags: { highway: "street_lamp" }
      },
      {
        type: "node",
        id: 404,
        lat: 13.45,
        lon: 121.85,
        tags: { highway: "bus_stop" }
      }
    ]
  };
  const parsed = parseOsmStreetLampResponse(payload, 1770000000000);
  assert.equal(parsed.lampNodes.length, 2);
  assert.equal(parsed.litWayCount, 1);
  assert.equal(parsed.lampNodes[0].kind, "street_lamp");
  assert.equal(parsed.lampNodes[1].kind, "lit_road_midpoint");
});
