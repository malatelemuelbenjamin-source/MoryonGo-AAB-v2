import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_NIGHT_VISION_PREFS,
  evaluateSolarState
} from "./.bundles/nightVisionEngine.bundle.mjs";
import { evaluateMorningAtmosphere } from "./.bundles/sunriseAtmosphereEngine.bundle.mjs";
import {
  ENV_ANIMATION_CATALOG,
  buildEnvironmentalPreviewState,
  evaluateCoordinatedEnvironment
} from "./.bundles/environmentalAnimationEngine.bundle.mjs";
import {
  applySmartRideGpsFix,
  computeVerifiedRoutePreviewDistanceKm,
  createSmartRideSession,
  estimatePreviewDistanceKm,
  evaluateSmartRideDirection,
  validateAndBuildDestination
} from "./.bundles/smartRideEngine.bundle.mjs";
import {
  PassengerDiscountResolver,
  SmartFareEngine,
  assessVehicleFareEligibility,
  isFareResultDistanceDependent
} from "./.bundles/smartFareEngine.bundle.mjs";
import {
  DEFAULT_TRICYCLE_FARE_ZONES,
  ILAYA_II_SEED_RECORDS,
  ILAYA_II_ZONE_ID
} from "./.bundles/tricycleFareMatrixService.bundle.mjs";
import { createInitialGpsFilterState } from "./.bundles/gpsEngine.bundle.mjs";
import { haversineKm } from "./.bundles/geoMath.bundle.mjs";

const BASE_WEATHER_LAYERS = {
  animatedEffects: true,
  rainfallRadar: false,
  satelliteCloud: false,
  precipitationIntensity: false,
  cloudCover: false,
  windSpeed: false,
  windDirection: false,
  temperatureHeatmap: false,
  humidity: false,
  stormAlerts: false
};

describe("Environmental Animation Catalog & Isolated Previews (A–L)", () => {
  it("lists all 12 distinct animation types A–L with bilingual auto-trigger rules", () => {
    assert.equal(ENV_ANIMATION_CATALOG.length, 12);
    const codes = ENV_ANIMATION_CATALOG.map((item) => item.code).join("");
    assert.equal(codes, "ABCDEFGHIJKL");
    const ids = new Set(ENV_ANIMATION_CATALOG.map((item) => item.id));
    assert.equal(ids.size, 12);
    for (const item of ENV_ANIMATION_CATALOG) {
      assert.ok(item.autoRuleEn.length > 15, `${item.id} missing EN autoRule`);
      assert.ok(item.autoRuleFil.length > 15, `${item.id} missing FIL autoRule`);
    }
  });

  it("builds an isolated active preview state for every single type without mutating baseEnv", () => {
    const nowMs = Date.UTC(2026, 11, 8, 4, 0, 0); // 12:00 PM PHT
    const solarState = evaluateSolarState(nowMs, "Boac");
    const morningState = evaluateMorningAtmosphere({
      nowMs,
      solarState,
      prefs: DEFAULT_NIGHT_VISION_PREFS,
      municipalityWeather: {},
      activeMunicipality: "Boac"
    });
    const baseEnv = evaluateCoordinatedEnvironment({
      nowMs,
      solarState,
      morningState,
      nightPrefs: DEFAULT_NIGHT_VISION_PREFS,
      displayNightFactor: 0,
      weatherLayers: BASE_WEATHER_LAYERS,
      municipalityWeather: {},
      marineWeather: {},
      activeMunicipality: "Boac"
    });
    const baseSnapshot = JSON.stringify({
      diurnalStage: baseEnv.diurnalStage,
      rainy: baseEnv.rainyMunicipalities,
      rainbow: baseEnv.rainbowMunicipalities,
      effectiveIsNight: baseEnv.effectiveIsNight
    });

    for (const item of ENV_ANIMATION_CATALOG) {
      const preview = buildEnvironmentalPreviewState(item.id, baseEnv);
      assert.equal(preview.hasAnyOverlayEffect, true, `${item.id} must render overlay`);
      assert.equal(preview.needsContinuousFrames, true, `${item.id} must animate continuously`);
      const desc = preview.effects.find((e) => e.id === item.id);
      assert.ok(desc && desc.active, `${item.id} descriptor must be active in preview`);

      if (item.id === "sunrise") assert.equal(preview.morning.isActive, true);
      if (item.id === "sunset") assert.equal(preview.sunset.isActive, true);
      if (item.id === "night_sky") {
        assert.equal(preview.effectiveIsNight, true);
        assert.ok(preview.nightSky.starAlpha > 0.8);
      }
      if (item.id === "night_lights") {
        assert.equal(preview.effectiveIsNight, true);
        assert.ok(preview.municipalities.Boac.nightWetBloomBoost > 0.8);
      }
      if (item.id === "rainfall") assert.equal(preview.rainyMunicipalities.length, 6);
      if (item.id === "thunderstorm") assert.equal(preview.thunderstormMunicipalities.length, 6);
      if (item.id === "fog") assert.equal(preview.foggyMunicipalities.length, 6);
      if (item.id === "clouds") assert.equal(preview.cloudyMunicipalities.length, 6);
      if (item.id === "sunny") assert.equal(preview.heatHazeMunicipalities.length, 6);
      if (item.id === "wind") assert.equal(preview.windyMunicipalities.length, 6);
      if (item.id === "rainbow") assert.equal(preview.rainbowMunicipalities.length, 6);
      if (item.id === "ocean_waves") assert.ok(preview.municipalities.Boac.marine.waveIntensity > 0.8);
    }

    // Confirm baseEnv was never mutated
    const afterSnapshot = JSON.stringify({
      diurnalStage: baseEnv.diurnalStage,
      rainy: baseEnv.rainyMunicipalities,
      rainbow: baseEnv.rainbowMunicipalities,
      effectiveIsNight: baseEnv.effectiveIsNight
    });
    assert.equal(afterSnapshot, baseSnapshot);
  });
});

describe("Smart Ride Real-Direction Guidance", () => {
  // User in Boac (13.446, 121.840), destination roughly North (13.480, 121.840 -> bearing ~0°)
  const baseCoords = {
    userLat: 13.446,
    userLng: 121.84,
    destLat: 13.48,
    destLng: 121.84
  };

  it("reports on_course when heading directly toward destination", () => {
    const g = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 5,
      speedKmh: 22
    });
    assert.equal(g.alignment, "on_course");
    assert.equal(g.destCompass, "N");
  });

  it("reports slight_right and slight_left accurately across 0/360 wraparound", () => {
    const right = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 320, // heading NW while destination is N -> dest is +40° right
      speedKmh: 18
    });
    assert.equal(right.alignment, "slight_right");
    assert.ok(right.relativeAngleDeg > 0);

    const left = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 40, // heading NE while destination is N -> dest is -40° left
      speedKmh: 18
    });
    assert.equal(left.alignment, "slight_left");
    assert.ok(left.relativeAngleDeg < 0);
  });

  it("reports turn_right and turn_left for perpendicular headings", () => {
    const turnRight = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 270, // heading West, dest is North -> right (+90)
      speedKmh: 20
    });
    assert.equal(turnRight.alignment, "turn_right");

    const turnLeft = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 90, // heading East, dest is North -> left (-90)
      speedKmh: 20
    });
    assert.equal(turnLeft.alignment, "turn_left");
  });

  it("reports moving_away when traveling opposite the destination", () => {
    const away = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 175,
      speedKmh: 25
    });
    assert.equal(away.alignment, "moving_away");
  });

  it("reports stationary when speed is low or heading is unavailable", () => {
    const idle = evaluateSmartRideDirection({
      ...baseCoords,
      travelHeadingDeg: 90,
      speedKmh: 0.3
    });
    assert.equal(idle.alignment, "stationary");
    assert.equal(idle.relativeAngleDeg, null);
  });
});

describe("Smart Ride Honest Distance & Per-User Origin GPS", () => {
  it("computes exact pure WGS84 distance without synthetic 1.18x multiplier and returns 0 when origin is null", () => {
    const missing = estimatePreviewDistanceKm({
      originLat: null,
      originLng: null,
      destinationLat: 13.4747,
      destinationLng: 121.8602
    });
    assert.equal(missing, 0);

    const exact = haversineKm(13.4466, 121.8417, 13.4747, 121.8602);
    const preview = estimatePreviewDistanceKm({
      originLat: 13.4466,
      originLng: 121.8417,
      destinationLat: 13.4747,
      destinationLng: 121.8602
    });
    assert.equal(preview, Math.round(exact * 100) / 100);
    assert.ok(preview < exact * 1.05, "must not apply synthetic 1.18x road multiplier");
  });

  it("populates originLabel from each passenger's first real accepted GPS fix when origin started null", () => {
    const sess = createSmartRideSession({
      vehicleType: "jeepney",
      passengerType: "regular",
      originLabel: "Awaiting Real Phone GPS",
      originLat: null,
      originLng: null,
      destination: {
        id: "dest_boac",
        name: "Boac Town Center",
        municipality: "Boac",
        lat: 13.4466,
        lng: 121.8417,
        sourceKind: "municipality",
        geofenceRadiusM: 120,
        isBroadArea: false
      },
      rules: [],
      tricycleFareZones: [],
      tricycleFareRecords: []
    });
    assert.equal(sess.originLat, null);
    assert.equal(sess.originLabel, "Awaiting Real Phone GPS");

    // Passenger is actually in Gasan (different town from Boac!)
    const gasanLat = 13.3264;
    const gasanLng = 121.8473;
    const filter = createInitialGpsFilterState();
    const now = Date.now();
    const res = applySmartRideGpsFix({
      session: sess,
      filterState: filter,
      rawReading: {
        latitude: gasanLat,
        longitude: gasanLng,
        accuracy: 8,
        speed: 0,
        heading: null,
        altitude: null,
        providerTimestamp: now,
        receivedTimestamp: now
      },
      nowMs: now,
      rules: [],
      tricycleFareZones: [],
      tricycleFareRecords: []
    });
    assert.ok(res.session.originLat !== null);
    assert.ok(Math.abs(res.session.originLat - gasanLat) < 0.0001);
    assert.notEqual(res.session.originLabel, "Awaiting Real Phone GPS");
    assert.notEqual(res.session.originLabel, "Boac Town Center");
  });

  it("flags unverified town-center fallback destinations as broad area requiring pin refinement", () => {
    const built = validateAndBuildDestination({
      name: "Brgy. Sample",
      municipality: "Boac",
      lat: 13.4466,
      lng: 121.8417,
      sourceKind: "barangay",
      coordinateVerified: false
    });
    assert.equal(built.valid, true);
    if (built.valid) {
      assert.equal(built.destination.isBroadArea, true);
      assert.equal(built.destination.coordinateVerified, false);
      assert.equal(built.destination.geofenceRadiusM, 110);
    }
  });

  it("computes exact Jeepney vertex-to-vertex polyline km without walking legs or multipliers, and keeps Tricycle on pure direct WGS84", () => {
    const mockJeepRoute = {
      id: "r_boac_mogpog",
      code: "J1",
      name: "Boac – Mogpog",
      mode: "jeepney",
      coords: [
        [121.8417, 13.4466],
        [121.848, 13.46],
        [121.8602, 13.4747]
      ]
    };
    const seg1 = haversineKm(13.4466, 121.8417, 13.46, 121.848);
    const seg2 = haversineKm(13.46, 121.848, 13.4747, 121.8602);
    const expectedPolyKm = Math.round((seg1 + seg2) * 100) / 100;

    const jeepDist = computeVerifiedRoutePreviewDistanceKm({
      originLat: 13.4466,
      originLng: 121.8417,
      destinationLat: 13.4747,
      destinationLng: 121.8602,
      vehicleType: "jeepney",
      routes: [mockJeepRoute]
    });
    assert.equal(jeepDist.basis, "verified_route_polyline");
    assert.equal(jeepDist.distanceKm, expectedPolyKm);

    const trikeDist = computeVerifiedRoutePreviewDistanceKm({
      originLat: 13.4466,
      originLng: 121.8417,
      destinationLat: 13.4747,
      destinationLng: 121.8602,
      vehicleType: "tricycle",
      routes: [mockJeepRoute]
    });
    assert.equal(trikeDist.basis, "direct_wgs84");
    const exactDirect = Math.round(haversineKm(13.4466, 121.8417, 13.4747, 121.8602) * 100) / 100;
    assert.equal(trikeDist.distanceKm, exactDirect);

    const noGps = computeVerifiedRoutePreviewDistanceKm({
      originLat: null,
      originLng: null,
      destinationLat: 13.4747,
      destinationLng: 121.8602,
      vehicleType: "jeepney",
      routes: [mockJeepRoute]
    });
    assert.equal(noGps.basis, "no_gps");
    assert.equal(noGps.distanceKm, null);
  });

  it("identifies Boac MTRB 9 PM–4 AM night tariff as distance-dependent and never uses hardcoded fallbacks when night notice is malformed", () => {
    const sampleRec = ILAYA_II_SEED_RECORDS[0];
    const dayAt = Date.parse("2026-06-15T10:00:00+08:00");
    const nightAt = Date.parse("2026-06-15T22:30:00+08:00");

    const dayRes = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Boac",
      distanceKm: 0,
      passengerType: "regular",
      tricycleTripType: "regular",
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: DEFAULT_TRICYCLE_FARE_ZONES,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: dayAt
    });
    assert.equal(dayRes.available, true);
    assert.equal(isFareResultDistanceDependent(dayRes), false);

    const nightRes = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Boac",
      distanceKm: 5,
      passengerType: "regular",
      tricycleTripType: "regular",
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: DEFAULT_TRICYCLE_FARE_ZONES,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: nightAt
    });
    assert.equal(nightRes.available, true);
    assert.equal(isFareResultDistanceDependent(nightRes), true);

    // Malformed night notice with missing baseFare must return unavailable (NEVER invent ₱135!)
    const brokenZones = DEFAULT_TRICYCLE_FARE_ZONES.map((z) =>
      z.id === ILAYA_II_ZONE_ID
        ? { ...z, nightTripNotice: { ...z.nightTripNotice, baseFare: 0 } }
        : z
    );
    const brokenNight = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Boac",
      distanceKm: 5,
      passengerType: "regular",
      tricycleTripType: "regular",
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: brokenZones,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: nightAt
    });
    assert.equal(brokenNight.available, false);
    assert.equal(brokenNight.finalFarePhp, null);
  });

  it("preserves explicit 0% discount instead of coercing to 20% and accurately reports vehicle eligibility", () => {
    const zeroDisc = PassengerDiscountResolver.resolve({
      grossFarePhp: 50,
      passengerType: "discounted",
      discountEligible: true,
      discountPercentage: 0,
      roundingMode: "exact_centavos"
    });
    assert.equal(zeroDisc.finalFarePhp, 50);
    assert.equal(zeroDisc.discountAmountPhp, 0);

    const sampleRec = ILAYA_II_SEED_RECORDS[0];
    const eligTrike = assessVehicleFareEligibility({
      vehicleType: "tricycle",
      municipality: "Boac",
      destinationLat: sampleRec.latitude ?? 13.44,
      destinationLng: sampleRec.longitude ?? 121.85,
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: DEFAULT_TRICYCLE_FARE_ZONES,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: Date.parse("2026-06-15T10:00:00+08:00")
    });
    assert.equal(eligTrike.status, "official_matrix");

    const eligJeepEmpty = assessVehicleFareEligibility({
      vehicleType: "jeepney",
      municipality: "Boac",
      destinationLat: 13.4466,
      destinationLng: 121.8417,
      rules: []
    });
    assert.equal(eligJeepEmpty.status, "unavailable");
  });
});


