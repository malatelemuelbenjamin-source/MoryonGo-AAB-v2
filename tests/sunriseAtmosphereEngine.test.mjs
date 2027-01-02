import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NIGHT_VISION_PREFS,
  evaluateSolarState,
  sanitizeNightVisionPrefs
} from "./.bundles/nightVisionEngine.bundle.mjs";
import {
  SUNRISE_TIMING_PRESETS,
  VERIFIED_MIST_VISIBILITY_M,
  classifyMorningWeatherProfile,
  computeSixMunicipalitySunrises,
  describeMorningStage,
  describeMorningWeatherProfile,
  evaluateMorningAtmosphere,
  isMistSupportedByWeather,
  isRainyReading,
  resolveSunriseConfig
} from "./.bundles/sunriseAtmosphereEngine.bundle.mjs";

function phtMs(isoWithoutOffset) {
  return Date.parse(`${isoWithoutOffset}+08:00`);
}

function makeReading(overrides = {}) {
  return {
    category: "clear",
    temperatureC: 27,
    cloudCoverPct: 8,
    visibilityMeters: 12000,
    precipitationMm: 0,
    rainMm: 0,
    observationTimeMs: phtMs("2026-05-15T05:30:00"),
    ...overrides
  };
}

function makeSolar(nowMs, opts = {}) {
  return evaluateSolarState(nowMs, {
    useLiveProvider: false,
    ...opts
  });
}

test("All diurnal stages transition cleanly: night -> pre_sunrise -> sunrise -> early_morning -> daylight -> sunset", () => {
  const baseSolar = makeSolar(phtMs("2026-05-15T06:00:00"));
  const sr = baseSolar.sunriseMs;
  const ss = baseSolar.sunsetMs;
  const clear = makeReading({ category: "clear", cloudCoverPct: 5, visibilityMeters: 15000 });

  // 45 min before sunrise -> night (standard preSunrise is 30m)
  const tNight = sr - 45 * 60_000;
  const sNight = evaluateMorningAtmosphere({
    nowMs: tNight,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: makeSolar(tNight),
    activeWeather: clear
  });
  assert.equal(sNight.stage, "night");
  assert.equal(sNight.isActive, false);
  assert.equal(sNight.coordinatedNightFactor, 1);
  assert.equal(sNight.streetlightFadeFactor, 1);
  assert.equal(sNight.warmGlowStrength, 0);

  // 15 min before sunrise -> pre_sunrise mid
  const tPre = sr - 15 * 60_000;
  const sPre = evaluateMorningAtmosphere({
    nowMs: tPre,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: makeSolar(tPre),
    activeWeather: clear
  });
  assert.equal(sPre.stage, "pre_sunrise");
  assert.equal(sPre.isActive, true);
  assert.ok(sPre.coordinatedNightFactor > 0.68 && sPre.coordinatedNightFactor < 1.0);
  assert.ok(sPre.streetlightFadeFactor > 0.82 && sPre.streetlightFadeFactor < 1.0);
  assert.ok(sPre.warmGlowStrength > 0);
  assert.equal(sPre.mistStrength, 0);

  // 11 min after sunrise -> sunrise mid (standard sunriseCore is 22m)
  const tSun = sr + 11 * 60_000;
  const sSun = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: makeSolar(tSun),
    activeWeather: clear
  });
  assert.equal(sSun.stage, "sunrise");
  assert.equal(sSun.isActive, true);
  assert.ok(sSun.coordinatedNightFactor > 0 && sSun.coordinatedNightFactor < 0.68);
  assert.ok(sSun.streetlightFadeFactor < sPre.streetlightFadeFactor);
  assert.ok(sSun.warmGlowStrength > sPre.warmGlowStrength);
  assert.ok(sSun.sunGlowAlpha > 0);

  // 40 min after sunrise -> early_morning (22m..67m after sunrise)
  const tEarly = sr + 40 * 60_000;
  const sEarly = evaluateMorningAtmosphere({
    nowMs: tEarly,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: makeSolar(tEarly),
    activeWeather: clear
  });
  assert.equal(sEarly.stage, "early_morning");
  assert.equal(sEarly.isActive, true);
  assert.equal(sEarly.coordinatedNightFactor, 0);
  assert.equal(sEarly.streetlightFadeFactor, 0);
  assert.ok(sEarly.softLightStrength > 0);

  // 3 hours after sunrise -> full daylight
  const tDay = sr + 180 * 60_000;
  const sDay = evaluateMorningAtmosphere({
    nowMs: tDay,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: makeSolar(tDay),
    activeWeather: clear
  });
  assert.equal(sDay.stage, "daylight");
  assert.equal(sDay.isActive, false);
  assert.equal(sDay.coordinatedNightFactor, 0);
  assert.equal(sDay.warmGlowStrength, 0);
  assert.equal(sDay.sunGlowAlpha, 0);

  // At sunset -> sunset stage
  const sSunset = evaluateMorningAtmosphere({
    nowMs: ss,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: makeSolar(ss),
    activeWeather: clear
  });
  assert.equal(sSunset.stage, "sunset");
  assert.equal(sSunset.isActive, false);
});

test("Strict morning mist gate: NEVER triggers solely from time of day", () => {
  assert.equal(VERIFIED_MIST_VISIBILITY_M, 5000);
  assert.equal(isMistSupportedByWeather(null), false);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "unavailable" })), false);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "clear", visibilityMeters: 10000 })), false);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "cloudy", visibilityMeters: 5001 })), false);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "rain", visibilityMeters: 8000 })), false);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "fog", visibilityMeters: 9000 })), true);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "clear", visibilityMeters: 5000 })), true);
  assert.equal(isMistSupportedByWeather(makeReading({ category: "partly_cloudy", visibilityMeters: 1800 })), true);

  const baseSolar = makeSolar(phtMs("2026-05-15T06:00:00"));
  const tSun = baseSolar.sunriseMs + 10 * 60_000;
  const solar = makeSolar(tSun);

  const clearMorning = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: solar,
    activeWeather: makeReading({ category: "clear", visibilityMeters: 12000 })
  });
  assert.equal(clearMorning.mistSupportedByWeather, false);
  assert.equal(clearMorning.mistStrength, 0);

  const foggyMorning = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: solar,
    activeWeather: makeReading({ category: "fog", visibilityMeters: 2200 })
  });
  assert.equal(foggyMorning.mistSupportedByWeather, true);
  assert.equal(foggyMorning.weatherProfile, "foggy");
  assert.ok(foggyMorning.mistStrength > 0 && foggyMorning.mistStrength <= 0.62);

  // User disabling morningMistEnabled turns off mist even in fog
  const mistDisabled = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, morningMistEnabled: false },
    solarState: solar,
    activeWeather: makeReading({ category: "fog", visibilityMeters: 2200 })
  });
  assert.equal(mistDisabled.mistSupportedByWeather, true);
  assert.equal(mistDisabled.mistStrength, 0);
});

test("Weather profiles modulate warmth, sun glow, cloud illumination, and stay honest on overcast/rainy/unavailable", () => {
  const baseSolar = makeSolar(phtMs("2026-05-15T06:00:00"));
  const tSun = baseSolar.sunriseMs + 10 * 60_000;
  const solar = makeSolar(tSun);

  const evalFor = (reading) =>
    evaluateMorningAtmosphere({
      nowMs: tSun,
      prefs: DEFAULT_NIGHT_VISION_PREFS,
      solarState: solar,
      activeWeather: reading
    });

  const clear = evalFor(makeReading({ category: "clear", cloudCoverPct: 5 }));
  const partly = evalFor(makeReading({ category: "partly_cloudy", cloudCoverPct: 48 }));
  const overcast = evalFor(makeReading({ category: "cloudy", cloudCoverPct: 92 }));
  const rainy = evalFor(makeReading({ category: "rain", cloudCoverPct: 96, rainMm: 3.4 }));
  const unavailable = evalFor(null);

  assert.equal(clear.weatherProfile, "clear");
  assert.equal(partly.weatherProfile, "partly_cloudy");
  assert.equal(overcast.weatherProfile, "overcast");
  assert.equal(rainy.weatherProfile, "rainy");
  assert.equal(unavailable.weatherProfile, "unavailable");

  // Clear is warmest & brightest; overcast/rainy never claim bright sun glow
  assert.ok(clear.warmGlowStrength > partly.warmGlowStrength);
  assert.ok(partly.warmGlowStrength > overcast.warmGlowStrength);
  assert.equal(overcast.sunGlowAlpha, 0);
  assert.equal(rainy.sunGlowAlpha, 0);
  assert.ok(partly.cloudIlluminationStrength > 0);
  assert.equal(clear.cloudIlluminationStrength, 0);
  assert.ok(unavailable.sunGlowAlpha < clear.sunGlowAlpha);

  // isRainyReading catches threshold precipitation even on cloudy category
  assert.equal(isRainyReading(makeReading({ category: "cloudy", precipitationMm: 0.3 })), true);
  assert.equal(classifyMorningWeatherProfile(makeReading({ category: "thunderstorm" })), "rainy");
});

test("Manual Day/Night modes and autoSunriseEnabled=false strictly override automatic sunrise", () => {
  const baseSolar = makeSolar(phtMs("2026-05-15T06:00:00"));
  const tSun = baseSolar.sunriseMs + 8 * 60_000;
  const solar = makeSolar(tSun);
  const clear = makeReading();

  const manualNight = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, mode: "night" },
    solarState: solar,
    activeWeather: clear
  });
  assert.equal(manualNight.isActive, false);
  assert.equal(manualNight.coordinatedNightFactor, 1);
  assert.equal(manualNight.streetlightFadeFactor, 1);
  assert.equal(manualNight.warmGlowStrength, 0);

  const manualDay = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, mode: "day" },
    solarState: solar,
    activeWeather: clear
  });
  assert.equal(manualDay.isActive, false);
  assert.equal(manualDay.coordinatedNightFactor, 0);
  assert.equal(manualDay.streetlightFadeFactor, 0);
  assert.equal(manualDay.warmGlowStrength, 0);

  const autoOff = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, mode: "auto", autoSunriseEnabled: false },
    solarState: solar,
    activeWeather: clear
  });
  assert.equal(autoOff.isActive, false);
  assert.equal(autoOff.coordinatedNightFactor, Math.round(solar.nightFactor * 1000) / 1000);
  assert.equal(autoOff.warmGlowStrength, 0);
});

test("Six-municipality sunrise calculation computes all 6 towns with eastern Torrijos earlier than western Boac and localized rainfall", () => {
  const nowMs = phtMs("2026-05-15T05:35:00");
  const boacNoaa = makeSolar(nowMs);
  const liveIso = new Date(boacNoaa.sunriseMs + 60_000).toISOString();
  const liveSunsetIso = new Date(boacNoaa.sunsetMs - 60_000).toISOString();

  const municipalityWeather = {
    Boac: {
      daily: [{ sunriseIso: liveIso, sunsetIso: liveSunsetIso }],
      current: makeReading({ category: "clear", cloudCoverPct: 12 })
    },
    Torrijos: {
      daily: [],
      current: makeReading({ category: "rain", rainMm: 2.5, cloudCoverPct: 90, visibilityMeters: 7000 })
    },
    Gasan: {
      daily: [],
      current: makeReading({ category: "fog", visibilityMeters: 2800, cloudCoverPct: 60 })
    }
  };

  const list = computeSixMunicipalitySunrises({
    nowMs,
    municipalityWeather,
    useLiveProvider: true
  });

  assert.equal(list.length, 6);
  const byName = Object.fromEntries(list.map((m) => [m.municipality, m]));
  assert.deepEqual(
    Object.keys(byName).sort(),
    ["Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos"]
  );

  // Boac uses live Open-Meteo sunrise within sanity window; others fall back cleanly to NOAA
  assert.equal(byName.Boac.source, "open_meteo_daily");
  assert.equal(byName.Torrijos.source, "noaa_astronomical");

  // Pure NOAA comparison: easternmost Torrijos rises ~45-70s earlier than westernmost Boac
  const pureNoaa = computeSixMunicipalitySunrises({
    nowMs,
    municipalityWeather: {},
    useLiveProvider: false
  });
  const noaaMap = Object.fromEntries(pureNoaa.map((m) => [m.municipality, m]));
  const diffSec = (noaaMap.Boac.sunriseMs - noaaMap.Torrijos.sunriseMs) / 1000;
  assert.ok(diffSec > 35 && diffSec < 90, `Expected Torrijos earlier by 35..90s, got ${diffSec}s`);

  // Localized rain & mist flags stay strictly on the reporting municipalities
  assert.equal(byName.Torrijos.hasLocalizedRain, true);
  assert.equal(byName.Boac.hasLocalizedRain, false);
  assert.equal(byName.Gasan.hasVerifiedMist, true);
  assert.equal(byName.Boac.hasVerifiedMist, false);

  const snapshotBefore = JSON.stringify(list);
  const state = evaluateMorningAtmosphere({
    nowMs,
    prefs: DEFAULT_NIGHT_VISION_PREFS,
    solarState: boacNoaa,
    activeMunicipality: "Boac",
    activeWeather: municipalityWeather.Boac.current,
    municipalitySunrises: list
  });
  assert.deepEqual(state.rainyMunicipalities, ["Torrijos"]);
  // Verify input array is never mutated
  assert.equal(JSON.stringify(list), snapshotBefore);
});

test("Timing presets, custom clamps, intensity levels, reduced motion, and legacy pref sanitization", () => {
  assert.deepEqual(resolveSunriseConfig("compact"), SUNRISE_TIMING_PRESETS.compact);
  assert.deepEqual(resolveSunriseConfig("standard"), SUNRISE_TIMING_PRESETS.standard);
  assert.deepEqual(resolveSunriseConfig("extended"), SUNRISE_TIMING_PRESETS.extended);

  const clamped = resolveSunriseConfig("standard", {
    preSunriseMinutes: 999,
    sunriseCoreMinutes: 1,
    earlyMorningMinutes: 500
  });
  assert.deepEqual(clamped, {
    preSunriseMinutes: 75,
    sunriseCoreMinutes: 5,
    earlyMorningMinutes: 120
  });

  const baseSolar = makeSolar(phtMs("2026-05-15T06:00:00"));
  const tSun = baseSolar.sunriseMs + 6 * 60_000;
  const solar = makeSolar(tSun);
  const clear = makeReading();

  const low = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, sunriseIntensity: "low" },
    solarState: solar,
    activeWeather: clear
  });
  const normal = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, sunriseIntensity: "normal" },
    solarState: solar,
    activeWeather: clear
  });
  const high = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, sunriseIntensity: "high" },
    solarState: solar,
    activeWeather: clear
  });
  const reduced = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, sunriseIntensity: "normal" },
    solarState: solar,
    activeWeather: clear,
    reducedMotion: true
  });

  assert.ok(low.sunGlowAlpha < normal.sunGlowAlpha);
  assert.ok(normal.sunGlowAlpha < high.sunGlowAlpha);
  assert.ok(reduced.sunGlowAlpha < normal.sunGlowAlpha);

  // Turning off sunriseAnimationEnabled zeroes sunGlowAlpha without disabling warm atmosphere
  const noSunAnim = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, sunriseAnimationEnabled: false },
    solarState: solar,
    activeWeather: clear
  });
  assert.equal(noSunAnim.sunGlowAlpha, 0);
  assert.ok(noSunAnim.warmGlowStrength > 0);

  // Turning off softMorningLightEnabled zeroes softLightStrength
  const noSoftLight = evaluateMorningAtmosphere({
    nowMs: tSun,
    prefs: { ...DEFAULT_NIGHT_VISION_PREFS, softMorningLightEnabled: false },
    solarState: solar,
    activeWeather: clear
  });
  assert.equal(noSoftLight.softLightStrength, 0);

  // Legacy saved prefs from pre-sunrise Night Vision cleanly populate all 7 defaults
  const migrated = sanitizeNightVisionPrefs({
    mode: "auto",
    lightingEnabled: true,
    nightBrightness: 1.05,
    sunriseIntensity: "invalid_value",
    sunriseTimingPreset: "invalid_preset"
  });
  assert.equal(migrated.autoSunriseEnabled, true);
  assert.equal(migrated.morningAtmosphereEnabled, true);
  assert.equal(migrated.sunriseAnimationEnabled, true);
  assert.equal(migrated.softMorningLightEnabled, true);
  assert.equal(migrated.morningMistEnabled, true);
  assert.equal(migrated.sunriseIntensity, "normal");
  assert.equal(migrated.sunriseTimingPreset, "standard");

  // Bilingual labels return non-empty strings
  assert.ok(describeMorningStage("pre_sunrise", false).length > 0);
  assert.ok(describeMorningStage("sunrise", true).length > 0);
  assert.ok(describeMorningWeatherProfile("foggy", false).length > 0);
  assert.ok(describeMorningWeatherProfile("rainy", true).length > 0);
});
