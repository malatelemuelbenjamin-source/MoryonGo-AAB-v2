import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NIGHT_VISION_PREFS,
  evaluateSolarState
} from "./.bundles/nightVisionEngine.bundle.mjs";
import { evaluateMorningAtmosphere } from "./.bundles/sunriseAtmosphereEngine.bundle.mjs";
import {
  AUTO_WIND_PARTICLE_MIN_KMH,
  HEAT_HAZE_MIN_APPARENT_C,
  HEAT_HAZE_MIN_TEMP_C,
  MARINE_RELIABLE_MAX_AGE_MS,
  MUNICIPALITY_FALLBACK_RADIUS_KM,
  POST_RAIN_WINDOW_MS,
  RAINBOW_MAX_SOLAR_ALT_DEG,
  RAINBOW_MIN_SOLAR_ALT_DEG,
  SUNSET_WINDOW_MS,
  classifyCurrentRainTier,
  evaluateCoordinatedEnvironment,
  evaluateSunsetAtmosphere,
  formatDataBasisBadge,
  isWeatherBundleFreshForLiveAnimation,
  updateRainTransitionMemory
} from "./.bundles/environmentalAnimationEngine.bundle.mjs";

const ALL_MUNICIPALITIES = [
  "Boac",
  "Mogpog",
  "Gasan",
  "Buenavista",
  "Torrijos",
  "Santa Cruz"
];

const DEFAULT_LAYERS = {
  animatedEffects: true,
  rainRadar: false,
  satelliteClouds: false,
  windDirection: false,
  windSpeed: false,
  temperatureHeat: false,
  alertsOverlay: false,
  typhoonTrack: false,
  marineWaves: false
};

function phtMs(isoWithoutOffset) {
  return Date.parse(`${isoWithoutOffset}+08:00`);
}

function makeSolar(nowMs) {
  return evaluateSolarState(nowMs, { useLiveProvider: false });
}

function makeBundle(municipality, nowMs, currentOverrides = {}, bundleOverrides = {}) {
  return {
    locationName: municipality,
    lat: 13.446,
    lng: 121.84,
    fetchedAtMs: nowMs - 2 * 60_000,
    isFromCache: false,
    hourly: [],
    daily: [],
    current: {
      temperatureC: 29,
      apparentTemperatureC: 30,
      humidityPct: 72,
      precipitationMm: 0,
      rainMm: 0,
      showersMm: 0,
      cloudCoverPct: 12,
      pressureMslHpa: 1011,
      windSpeedKmh: 8,
      windDirectionDeg: 75,
      windCompass: "ENE",
      windGustsKmh: 12,
      visibilityMeters: 12000,
      precipitationProbabilityPct: 10,
      weatherCode: 0,
      isDay: true,
      category: "sunny",
      conditionEn: "Clear",
      conditionFil: "Maaliwalas",
      icon: "☀️",
      severity: "none",
      observationTimeIso: new Date(nowMs - 5 * 60_000).toISOString(),
      observationTimeMs: nowMs - 5 * 60_000,
      dataKind: "current_model",
      ...currentOverrides
    },
    ...bundleOverrides
  };
}

function makeClearProvince(nowMs, overridesByTown = {}) {
  const out = {};
  for (const name of ALL_MUNICIPALITIES) {
    out[name] = makeBundle(name, nowMs, overridesByTown[name] ?? {});
  }
  return out;
}

function makeMarine(municipality, nowMs, overrides = {}, ageMs = 5 * 60_000) {
  return {
    municipality,
    fetchedAtMs: nowMs - ageMs,
    current: {
      waveHeightM: 1.25,
      waveDirectionDeg: 110,
      wavePeriodSec: 7.5,
      seaStateLabel: "Moderate",
      ...overrides
    }
  };
}

function runEnv(nowMs, opts = {}) {
  const solarState = opts.solarState ?? makeSolar(nowMs);
  const nightPrefs = opts.nightPrefs ?? DEFAULT_NIGHT_VISION_PREFS;
  const activeMunicipality = opts.activeMunicipality ?? "Boac";
  const municipalityWeather = opts.municipalityWeather ?? makeClearProvince(nowMs);
  const activeWeather = municipalityWeather[activeMunicipality]?.current ?? null;
  const morningState =
    opts.morningState ??
    evaluateMorningAtmosphere({
      nowMs,
      prefs: nightPrefs,
      solarState,
      activeMunicipality,
      activeWeather
    });
  const displayNightFactor =
    typeof opts.displayNightFactor === "number"
      ? opts.displayNightFactor
      : morningState.coordinatedNightFactor;

  return evaluateCoordinatedEnvironment({
    nowMs,
    solarState,
    morningState,
    nightPrefs,
    displayNightFactor,
    weatherLayers: { ...DEFAULT_LAYERS, ...(opts.weatherLayers ?? {}) },
    municipalityWeather,
    marineWeather: opts.marineWeather ?? {},
    activeMunicipality,
    rainMemory: opts.rainMemory ?? {},
    verifiedLightCount: opts.verifiedLightCount ?? 0,
    estimatedLightNodeCount: opts.estimatedLightNodeCount ?? 18,
    mapStyle: opts.mapStyle ?? "osm"
  });
}

test("All 12 animation types (A–L) are reported with valid dataBasis and bilingual labels", () => {
  const nowMs = phtMs("2026-05-15T10:30:00");
  const env = runEnv(nowMs);

  assert.equal(env.effects.length, 12);
  const expectedCodes = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
  const expectedIds = [
    "sunrise",
    "sunny",
    "rainfall",
    "thunderstorm",
    "clouds",
    "fog",
    "sunset",
    "night_sky",
    "ocean_waves",
    "wind",
    "rainbow",
    "night_lights"
  ];
  const validBases = new Set([
    "astronomical_solar",
    "current_model",
    "modeled_marine",
    "verified_lighting",
    "estimated_ambient",
    "decorative_atmosphere",
    "unavailable"
  ]);

  assert.deepEqual(
    env.effects.map((e) => e.code),
    expectedCodes
  );
  assert.deepEqual(
    env.effects.map((e) => e.id),
    expectedIds
  );

  for (const eff of env.effects) {
    assert.ok(validBases.has(eff.dataBasis), `Unexpected dataBasis: ${eff.dataBasis}`);
    assert.ok(eff.labelEn.length > 0 && eff.labelFil.length > 0);
    assert.ok(eff.detailEn.length > 0 && eff.detailFil.length > 0);
    assert.ok(formatDataBasisBadge(eff.dataBasis, false).length > 0);
    assert.ok(formatDataBasisBadge(eff.dataBasis, true).length > 0);
  }

  // Fallback Voronoi radii stay positive and conservatively tight for Boac/Mogpog (~3.6 km apart)
  for (const name of ALL_MUNICIPALITIES) {
    assert.ok(
      MUNICIPALITY_FALLBACK_RADIUS_KM[name] >= 2.6 &&
        MUNICIPALITY_FALLBACK_RADIUS_KM[name] <= 7.8
    );
  }
  assert.ok(MUNICIPALITY_FALLBACK_RADIUS_KM.Boac < 3.5);
  assert.ok(MUNICIPALITY_FALLBACK_RADIUS_KM.Mogpog < 3.5);
});

test("Strict municipality localization: Boac heavy rain never leaks to Mogpog, Gasan, or other towns", () => {
  const nowMs = phtMs("2026-05-15T11:00:00");
  const province = makeClearProvince(nowMs, {
    Boac: {
      category: "heavy_rain",
      precipitationMm: 9.8,
      rainMm: 9.8,
      cloudCoverPct: 95,
      visibilityMeters: 6500
    }
  });

  const env = runEnv(nowMs, { municipalityWeather: province });
  assert.deepEqual(env.rainyMunicipalities, ["Boac"]);
  assert.equal(env.municipalities.Boac.rainActive, true);
  assert.equal(env.municipalities.Boac.rainTier, "heavy");
  assert.ok(env.municipalities.Boac.wetRoadStrength >= 0.8);
  assert.equal(env.municipalities.Boac.sunnyActive, false);

  for (const town of ["Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz"]) {
    assert.equal(env.municipalities[town].rainActive, false, `${town} should not rain`);
    assert.equal(env.municipalities[town].rainTier, "none");
    assert.equal(env.municipalities[town].wetRoadStrength, 0);
    assert.equal(env.municipalities[town].sunnyActive, true);
  }
});

test("Mixed simultaneous conditions across all 6 municipalities remain independently accurate", () => {
  const nowMs = phtMs("2026-05-15T13:30:00");
  const province = {
    Boac: makeBundle("Boac", nowMs, {
      category: "heavy_rain",
      precipitationMm: 10.5,
      cloudCoverPct: 94,
      windSpeedKmh: 5
    }),
    Mogpog: makeBundle("Mogpog", nowMs, {
      category: "drizzle",
      precipitationMm: 0.4,
      cloudCoverPct: 78,
      windSpeedKmh: 4
    }),
    Gasan: makeBundle("Gasan", nowMs, {
      category: "thunderstorm",
      precipitationMm: 14.0,
      cloudCoverPct: 98,
      windSpeedKmh: 28,
      windDirectionDeg: 220
    }),
    Buenavista: makeBundle("Buenavista", nowMs, {
      category: "fog",
      precipitationMm: 0,
      cloudCoverPct: 40,
      visibilityMeters: 1600,
      windSpeedKmh: 4
    }),
    Torrijos: makeBundle("Torrijos", nowMs, {
      category: "sunny",
      temperatureC: HEAT_HAZE_MIN_TEMP_C + 2,
      apparentTemperatureC: HEAT_HAZE_MIN_APPARENT_C + 4,
      cloudCoverPct: 8,
      windSpeedKmh: 5
    }),
    "Santa Cruz": makeBundle("Santa Cruz", nowMs, {
      category: "cloudy",
      precipitationMm: 0,
      cloudCoverPct: 85,
      windSpeedKmh: AUTO_WIND_PARTICLE_MIN_KMH + 8,
      windDirectionDeg: 45
    })
  };

  const env = runEnv(nowMs, { municipalityWeather: province });

  assert.deepEqual(env.rainyMunicipalities.sort(), ["Boac", "Gasan", "Mogpog"]);
  assert.equal(env.municipalities.Boac.rainTier, "heavy");
  assert.equal(env.municipalities.Mogpog.rainTier, "light");
  assert.equal(env.municipalities.Gasan.rainTier, "heavy");
  assert.deepEqual(env.thunderstormMunicipalities, ["Gasan"]);
  assert.deepEqual(env.foggyMunicipalities, ["Buenavista"]);
  assert.deepEqual(env.sunnyMunicipalities, ["Torrijos"]);
  assert.deepEqual(env.heatHazeMunicipalities, ["Torrijos"]);
  assert.deepEqual(env.windyMunicipalities.sort(), ["Gasan", "Santa Cruz"]);
  assert.equal(env.municipalities["Santa Cruz"].rainActive, false);
  assert.equal(env.municipalities["Santa Cruz"].cloudsActive, true);
  assert.equal(env.municipalities.Buenavista.sunnyActive, false);
});

test("Forecast probability (%) NEVER triggers rainfall animation without confirmed current rain", () => {
  const nowMs = phtMs("2026-05-15T10:00:00");
  const province = makeClearProvince(nowMs, {
    Boac: {
      category: "cloudy",
      cloudCoverPct: 84,
      precipitationMm: 0,
      rainMm: 0,
      showersMm: 0,
      precipitationProbabilityPct: 95
    }
  });

  const tier = classifyCurrentRainTier(province.Boac.current);
  assert.equal(tier.tier, "none");
  assert.equal(tier.strength, 0);

  const env = runEnv(nowMs, { municipalityWeather: province });
  assert.equal(env.municipalities.Boac.rainActive, false);
  assert.equal(env.municipalities.Boac.wetRoadStrength, 0);
  assert.equal(env.municipalities.Boac.hasForecastRainChanceOnly, true);
  assert.equal(env.rainyMunicipalities.length, 0);

  const rainEffect = env.effects.find((e) => e.id === "rainfall");
  assert.equal(rainEffect.active, false);
  assert.equal(rainEffect.status, "standby");
});

test("Stale weather bundles (>= 30m fetch age or > 90m observation age) are strictly rejected", () => {
  const nowMs = phtMs("2026-05-15T14:00:00");
  const staleFetch = makeBundle(
    "Boac",
    nowMs,
    { category: "thunderstorm", precipitationMm: 18, visibilityMeters: 1500 },
    { fetchedAtMs: nowMs - 31 * 60_000 }
  );
  const staleObs = makeBundle(
    "Mogpog",
    nowMs,
    {
      category: "heavy_rain",
      precipitationMm: 12,
      observationTimeMs: nowMs - 95 * 60_000
    },
    { fetchedAtMs: nowMs - 3 * 60_000 }
  );

  assert.equal(isWeatherBundleFreshForLiveAnimation(staleFetch, nowMs).liveSupported, false);
  assert.equal(isWeatherBundleFreshForLiveAnimation(staleFetch, nowMs).freshness, "stale");
  assert.equal(isWeatherBundleFreshForLiveAnimation(staleObs, nowMs).liveSupported, false);
  assert.equal(isWeatherBundleFreshForLiveAnimation(staleObs, nowMs).freshness, "stale");
  assert.equal(isWeatherBundleFreshForLiveAnimation(null, nowMs).freshness, "unavailable");

  const env = runEnv(nowMs, {
    municipalityWeather: {
      Boac: staleFetch,
      Mogpog: staleObs
    }
  });

  assert.deepEqual(env.staleMunicipalities.sort(), ["Boac", "Mogpog"]);
  assert.equal(env.missingMunicipalities.length, 4);
  assert.equal(env.municipalities.Boac.hasLiveSupportedWeather, false);
  assert.equal(env.municipalities.Boac.rainActive, false);
  assert.equal(env.municipalities.Boac.thunderstormActive, false);
  assert.equal(env.municipalities.Boac.fogActive, false);
  assert.equal(env.municipalities.Mogpog.rainActive, false);

  const rainEffect = env.effects.find((e) => e.id === "rainfall");
  assert.equal(rainEffect.status, "stale_data");
  assert.equal(rainEffect.dataBasis, "unavailable");
});

test("Full Asia/Manila diurnal cycle transitions cleanly through all 8 stages without sunrise/sunset overlap", () => {
  const baseSolar = makeSolar(phtMs("2026-05-15T12:00:00"));
  const sr = baseSolar.sunriseMs;
  const ss = baseSolar.sunsetMs;

  const checkpoints = [
    { t: sr - 60 * 60_000, stage: "night" },
    { t: sr - 15 * 60_000, stage: "pre_sunrise" },
    { t: sr + 10 * 60_000, stage: "sunrise" },
    { t: sr + 40 * 60_000, stage: "early_morning" },
    { t: sr + 240 * 60_000, stage: "daylight" },
    { t: ss - 28 * 60_000, stage: "golden_hour" },
    { t: ss + 1 * 60_000, stage: "sunset" },
    { t: ss + 18 * 60_000, stage: "dusk" },
    { t: ss + 55 * 60_000, stage: "night" }
  ];

  for (const cp of checkpoints) {
    const env = runEnv(cp.t);
    assert.equal(env.diurnalStage, cp.stage, `Expected ${cp.stage} at ${env.manilaTimeLabel}`);
    // Sunrise & sunset must NEVER be active simultaneously
    assert.ok(
      !(env.morning.isActive && env.sunset.isActive),
      `Sunrise and sunset overlapped at ${cp.stage}`
    );
  }
});

test("Compatible combinations: rainy morning, rainy night wet bloom, partly cloudy sunset, clear night", () => {
  const baseSolar = makeSolar(phtMs("2026-05-15T12:00:00"));
  const sr = baseSolar.sunriseMs;
  const ss = baseSolar.sunsetMs;

  // 1. Rainy sunrise in Boac
  const tMorning = sr + 8 * 60_000;
  const rainyMorning = runEnv(tMorning, {
    municipalityWeather: makeClearProvince(tMorning, {
      Boac: { category: "rain", precipitationMm: 4.0, cloudCoverPct: 92 }
    })
  });
  assert.equal(rainyMorning.diurnalStage, "sunrise");
  assert.equal(rainyMorning.morning.isActive, true);
  assert.deepEqual(rainyMorning.rainyMunicipalities, ["Boac"]);
  assert.match(rainyMorning.combinationLabelEn, /Rainy sunrise.*Boac/);

  // 2. Rainy night with localized wet-road reflection bloom & verified lighting
  const tNight = ss + 90 * 60_000;
  const rainyNight = runEnv(tNight, {
    municipalityWeather: makeClearProvince(tNight, {
      Boac: { category: "rain", precipitationMm: 5.5, cloudCoverPct: 90, isDay: false }
    }),
    verifiedLightCount: 12,
    estimatedLightNodeCount: 20
  });
  assert.equal(rainyNight.diurnalStage, "night");
  assert.ok(rainyNight.municipalities.Boac.nightWetBloomBoost > 0);
  assert.equal(rainyNight.municipalities.Mogpog.nightWetBloomBoost, 0);
  assert.equal(rainyNight.nightSky.skyKind, "cloudy_night");
  assert.equal(rainyNight.nightSky.starAlpha, 0);
  const lightEff = rainyNight.effects.find((e) => e.id === "night_lights");
  assert.equal(lightEff.active, true);
  assert.equal(lightEff.dataBasis, "verified_lighting");

  // 3. Partly cloudy sunset produces strong warm cloud rim strength
  const tSunset = ss - 1 * 60_000;
  const partlyCloudySunset = runEnv(tSunset, {
    municipalityWeather: makeClearProvince(tSunset, {
      Boac: { category: "partly_cloudy", cloudCoverPct: 48 }
    })
  });
  assert.equal(partlyCloudySunset.diurnalStage, "sunset");
  assert.equal(partlyCloudySunset.sunset.isActive, true);
  assert.ok(
    partlyCloudySunset.sunset.cloudRimStrength > 0.4,
    `Expected cloudRimStrength > 0.4, got ${partlyCloudySunset.sunset.cloudRimStrength}`
  );
  assert.equal(partlyCloudySunset.municipalities.Boac.sunnyActive, false);

  // 4. Clear night produces bright stars and moonlight
  const clearNight = runEnv(tNight, {
    municipalityWeather: makeClearProvince(tNight, {
      Boac: { category: "sunny", cloudCoverPct: 5, isDay: false }
    })
  });
  assert.equal(clearNight.nightSky.skyKind, "clear_night");
  assert.ok(clearNight.nightSky.starAlpha > 0.7);
  assert.ok(clearNight.nightSky.moonAlpha > 0.7);
});

test("Conflict prevention & manual Day/Night overrides pause automatic sunrise/sunset", () => {
  const baseSolar = makeSolar(phtMs("2026-05-15T12:00:00"));
  const ss = baseSolar.sunsetMs;

  // Sunset overridden by manual Day mode
  const forcedDay = evaluateSunsetAtmosphere({
    nowMs: ss,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, mode: "day" },
    solarState: makeSolar(ss)
  });
  assert.equal(forcedDay.isActive, false);

  // Sunset overridden by manual Night mode
  const forcedNight = evaluateSunsetAtmosphere({
    nowMs: ss,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, mode: "night" },
    solarState: makeSolar(ss)
  });
  assert.equal(forcedNight.isActive, false);

  // Verify sunset window constants are monotonic
  assert.ok(SUNSET_WINDOW_MS.goldenHourBeforeMs > SUNSET_WINDOW_MS.sunsetCoreBeforeMs);
  assert.ok(SUNSET_WINDOW_MS.duskEndAfterMs > SUNSET_WINDOW_MS.sunsetCoreAfterMs);

  // No heat haze during rain, fog, night, or sunrise
  const hotDayMs = phtMs("2026-05-15T12:15:00");
  const hotConflictEnv = runEnv(hotDayMs, {
    municipalityWeather: makeClearProvince(hotDayMs, {
      Boac: {
        category: "rain",
        precipitationMm: 3.2,
        temperatureC: 35,
        apparentTemperatureC: 40
      },
      Mogpog: {
        category: "fog",
        visibilityMeters: 1800,
        temperatureC: 34,
        apparentTemperatureC: 38
      }
    })
  });
  assert.equal(hotConflictEnv.municipalities.Boac.heatHazeActive, false);
  assert.equal(hotConflictEnv.municipalities.Mogpog.heatHazeActive, false);

  // No stars during daytime or storm night
  assert.equal(hotConflictEnv.nightSky.isActive, false);
  assert.equal(hotConflictEnv.nightSky.starAlpha, 0);

  const stormNightMs = ss + 100 * 60_000;
  const stormNight = runEnv(stormNightMs, {
    municipalityWeather: makeClearProvince(stormNightMs, {
      Boac: { category: "thunderstorm", precipitationMm: 15, cloudCoverPct: 99, isDay: false }
    })
  });
  assert.equal(stormNight.nightSky.skyKind, "storm_night");
  assert.equal(stormNight.nightSky.starAlpha, 0);
});

test("Marine wave data honesty: fresh Open-Meteo Marine vs missing/stale decorative shimmer", () => {
  const nowMs = phtMs("2026-05-15T10:30:00");

  // Missing marine -> decorative shimmer, waveHeightM === null
  const noMarine = runEnv(nowMs);
  assert.equal(noMarine.hasAnyLiveMarineData, false);
  assert.equal(noMarine.municipalities.Boac.marine.dataBasis, "decorative_atmosphere");
  assert.equal(noMarine.municipalities.Boac.marine.hasReliableData, false);
  assert.equal(noMarine.municipalities.Boac.marine.waveHeightM, null);
  assert.equal(
    noMarine.effects.find((e) => e.id === "ocean_waves").dataBasis,
    "decorative_atmosphere"
  );

  // Stale marine (> 60m) -> decorative shimmer, never reports stale wave height
  const staleMarine = runEnv(nowMs, {
    marineWeather: {
      Boac: makeMarine("Boac", nowMs, { waveHeightM: 2.4 }, MARINE_RELIABLE_MAX_AGE_MS + 60_000)
    }
  });
  assert.equal(staleMarine.hasAnyLiveMarineData, false);
  assert.equal(staleMarine.municipalities.Boac.marine.freshness, "stale");
  assert.equal(staleMarine.municipalities.Boac.marine.waveHeightM, null);
  assert.equal(staleMarine.municipalities.Boac.marine.dataBasis, "decorative_atmosphere");

  // Fresh marine -> modeled_marine with real wave height & cadence
  const liveMarine = runEnv(nowMs, {
    marineWeather: {
      Boac: makeMarine("Boac", nowMs, { waveHeightM: 1.6, wavePeriodSec: 8.0 }, 4 * 60_000)
    }
  });
  assert.equal(liveMarine.hasAnyLiveMarineData, true);
  assert.equal(liveMarine.municipalities.Boac.marine.hasReliableData, true);
  assert.equal(liveMarine.municipalities.Boac.marine.dataBasis, "modeled_marine");
  assert.equal(liveMarine.municipalities.Boac.marine.waveHeightM, 1.6);
  assert.equal(liveMarine.municipalities.Boac.marine.cadenceHz, 0.125);
  assert.equal(liveMarine.municipalities.Mogpog.marine.hasReliableData, false);
  assert.equal(
    liveMarine.effects.find((e) => e.id === "ocean_waves").dataBasis,
    "modeled_marine"
  );
});

test("Post-rain rainbow & transition memory trigger only after genuine recent rain at valid solar angles", () => {
  // ~07:45 PHT gives a low-to-mid solar altitude well inside 4°..48°
  const tRaining = phtMs("2026-05-15T07:30:00");
  const tClearing = phtMs("2026-05-15T07:45:00");
  const solarClearing = makeSolar(tClearing);
  assert.ok(
    solarClearing.solarAltitudeDeg >= RAINBOW_MIN_SOLAR_ALT_DEG &&
      solarClearing.solarAltitudeDeg <= RAINBOW_MAX_SOLAR_ALT_DEG,
    `Expected solar altitude in ${RAINBOW_MIN_SOLAR_ALT_DEG}..${RAINBOW_MAX_SOLAR_ALT_DEG}°, got ${solarClearing.solarAltitudeDeg}°`
  );

  // Step 1: Boac is genuinely raining
  const mem1 = updateRainTransitionMemory(
    {},
    makeClearProvince(tRaining, {
      Boac: { category: "rain", precipitationMm: 4.2, cloudCoverPct: 88 }
    }),
    tRaining
  );
  assert.ok(mem1.Boac && mem1.Boac.lastRainedAtMs === tRaining);
  assert.equal(mem1.Mogpog, undefined);

  // Step 2: 15 min later Boac clears to partly cloudy -> recent_transition rainbow ONLY in Boac
  const clearingProvince = makeClearProvince(tClearing, {
    Boac: { category: "partly_cloudy", precipitationMm: 0, cloudCoverPct: 45 }
  });
  const envRainbow = runEnv(tClearing, {
    municipalityWeather: clearingProvince,
    rainMemory: mem1
  });
  assert.deepEqual(envRainbow.rainbowMunicipalities, ["Boac"]);
  assert.equal(envRainbow.municipalities.Boac.rainbowActive, true);
  assert.equal(envRainbow.municipalities.Boac.rainbowBasis, "recent_transition");
  assert.equal(envRainbow.municipalities.Mogpog.rainbowActive, false);
  const rbEff = envRainbow.effects.find((e) => e.id === "rainbow");
  assert.equal(rbEff.dataBasis, "decorative_atmosphere");
  assert.equal(rbEff.isDecorative, true);

  // Step 3: After 45m expiry, transition memory purges and rainbow turns off
  const tExpired = tRaining + POST_RAIN_WINDOW_MS + 60_000;
  const memExpired = updateRainTransitionMemory(mem1, makeClearProvince(tExpired), tExpired);
  assert.equal(memExpired.Boac, undefined);

  // Step 4: Overhead midday sun (> 48°) MUST suppress rainbow even right after rain
  const tNoon = phtMs("2026-05-15T12:00:00");
  assert.ok(makeSolar(tNoon).solarAltitudeDeg > RAINBOW_MAX_SOLAR_ALT_DEG);
  const envNoon = runEnv(tNoon, {
    municipalityWeather: makeClearProvince(tNoon, {
      Boac: { category: "partly_cloudy", cloudCoverPct: 40 }
    }),
    rainMemory: { Boac: { lastRainedAtMs: tNoon - 10 * 60_000, peakMm: 5.0 } }
  });
  assert.equal(envNoon.municipalities.Boac.rainbowActive, false);

  // Step 5: Recent hourly measurable rain (>= 0.4 mm within past 1–2h) triggers recent_hourly_rain
  const hourlyProvince = makeClearProvince(tClearing);
  hourlyProvince.Gasan = makeBundle(
    "Gasan",
    tClearing,
    { category: "partly_cloudy", cloudCoverPct: 42, precipitationMm: 0 },
    {
      hourly: [
        {
          timeMs: tClearing - 60 * 60_000,
          precipitationMm: 1.8,
          rainMm: 1.8
        }
      ]
    }
  );
  const envHourly = runEnv(tClearing, { municipalityWeather: hourlyProvince });
  assert.deepEqual(envHourly.rainbowMunicipalities, ["Gasan"]);
  assert.equal(envHourly.municipalities.Gasan.rainbowBasis, "recent_hourly_rain");
});

test("Master toggle off (animatedEffects: false) disables all overlay effects cleanly", () => {
  const nowMs = phtMs("2026-05-15T11:00:00");
  const province = makeClearProvince(nowMs, {
    Boac: { category: "thunderstorm", precipitationMm: 15, cloudCoverPct: 98, windSpeedKmh: 35 }
  });
  const env = runEnv(nowMs, {
    municipalityWeather: province,
    weatherLayers: { animatedEffects: false }
  });

  assert.equal(env.hasAnyOverlayEffect, false);
  assert.equal(env.needsContinuousFrames, false);
  for (const eff of env.effects) {
    if (eff.id === "night_lights") continue; // Controlled by nightPrefs.lightingEnabled
    assert.equal(eff.status, "disabled", `Expected ${eff.id} to be disabled`);
    assert.equal(eff.active, false);
  }
});
