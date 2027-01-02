import test from "node:test";
import assert from "node:assert/strict";
import {
  GIBS_HIMAWARI_LAYER,
  GIBS_HIMAWARI_MAX_ZOOM,
  MARINDUQUE_COASTAL_ZONES,
  buildGibsHimawariTileUrl,
  buildRecentSatelliteDates,
  classifyCycloneCategoryKmh,
  classifyRainIntensity,
  classifySeaState,
  classifyUsAqi,
  classifyUvIndex,
  computeDetailedFreshnessStatus,
  computeHeatIndexC,
  computeRainIntelligence,
  formatDaylightDuration,
  isInQuietHours,
  isInsidePar,
  parseNasaEonetStormsResponse,
  parseOpenMeteoAirQualityResponse,
  parseOpenMeteoArchiveResponse,
  parseOpenMeteoMarineResponse
} from "./.bundles/weatherAnalytics.bundle.mjs";

const NOW = Date.UTC(2026, 6, 15, 4, 0, 0); // 2026-07-15 12:00 Asia/Manila (UTC+8)

test("MARINDUQUE_COASTAL_ZONES covers all 6 municipalities with valid WGS84 coordinates", () => {
  assert.equal(MARINDUQUE_COASTAL_ZONES.length, 6);
  const names = new Set(MARINDUQUE_COASTAL_ZONES.map((z) => z.municipality));
  for (const m of ["Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz"]) {
    assert.ok(names.has(m), `Missing coastal zone for ${m}`);
  }
  for (const z of MARINDUQUE_COASTAL_ZONES) {
    assert.ok(z.lat >= 13.1 && z.lat <= 13.7, `Unexpected lat for ${z.municipality}: ${z.lat}`);
    assert.ok(z.lng >= 121.7 && z.lng <= 122.2, `Unexpected lng for ${z.municipality}: ${z.lng}`);
  }
});

test("buildGibsHimawariTileUrl enforces WMTS {z}/{y}/{x} order, clamps zoom to z6, and rejects bad dates", () => {
  const url = buildGibsHimawariTileUrl("2026-07-14", 6, 53, 29);
  assert.equal(
    url,
    `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${GIBS_HIMAWARI_LAYER}/default/2026-07-14/GoogleMapsCompatible_Level6/6/29/53.png`
  );

  // Clamps zoom > GIBS_HIMAWARI_MAX_ZOOM to 6 and wraps X cleanly
  const clamped = buildGibsHimawariTileUrl("default", 12, 53, 29);
  assert.ok(clamped && clamped.includes(`/default/default/GoogleMapsCompatible_Level6/${GIBS_HIMAWARI_MAX_ZOOM}/29/53.png`));

  // Rejects invalid date injections & out-of-range Y
  assert.equal(buildGibsHimawariTileUrl("2026-07-14/../../evil", 6, 53, 29), null);
  assert.equal(buildGibsHimawariTileUrl("not-a-date", 6, 53, 29), null);
  assert.equal(buildGibsHimawariTileUrl("default", 6, 53, -1), null);
  assert.equal(buildGibsHimawariTileUrl("default", 6, 53, 64), null);
});

test("buildRecentSatelliteDates produces default slot plus previous UTC YYYY-MM-DD dates", () => {
  const dates = buildRecentSatelliteDates(NOW, 4);
  assert.deepEqual(dates, ["default", "2026-07-14", "2026-07-13", "2026-07-12", "2026-07-11"]);
});

test("formatDaylightDuration handles valid, reversed, and missing timestamps", () => {
  assert.equal(formatDaylightDuration("2026-07-15T05:34", "2026-07-15T18:28"), "12h 54m");
  assert.equal(formatDaylightDuration("2026-07-15T18:28", "2026-07-15T05:34"), null);
  assert.equal(formatDaylightDuration(null, "2026-07-15T18:28"), null);
  assert.equal(formatDaylightDuration("invalid", "2026-07-15T18:28"), null);
});

test("computeDetailedFreshnessStatus enforces all 5 tiers and never marks cached/stale as Current", () => {
  assert.equal(computeDetailedFreshnessStatus(null, false, false, NOW).label, "Unavailable");
  assert.equal(computeDetailedFreshnessStatus(NOW - 2 * 60_000, true, false, NOW).label, "Current");
  // Cached data even if fresh must be "Updated", never "Current"
  assert.equal(computeDetailedFreshnessStatus(NOW - 2 * 60_000, true, true, NOW).label, "Updated");
  assert.equal(computeDetailedFreshnessStatus(NOW - 10 * 60_000, true, false, NOW).label, "Updated");
  assert.equal(computeDetailedFreshnessStatus(NOW - 25 * 60_000, true, false, NOW).label, "Delayed");
  assert.equal(computeDetailedFreshnessStatus(NOW - 90 * 60_000, true, false, NOW).label, "Stale");
});

test("computeHeatIndexC applies NOAA Rothfusz & PAGASA tiers and guards invalid inputs", () => {
  assert.equal(computeHeatIndexC(null, 70), null);
  assert.equal(computeHeatIndexC(30, 120), null);
  assert.equal(computeHeatIndexC(30, -5), null);

  const cool = computeHeatIndexC(22, 55);
  assert.ok(cool && cool.category === "Normal" && cool.valueC < 27);

  const tropical = computeHeatIndexC(32, 75);
  assert.ok(tropical && tropical.valueC >= 40 && tropical.valueC <= 45);
  assert.ok(tropical.category === "Extreme Caution" || tropical.category === "Danger");

  const extreme = computeHeatIndexC(38, 80);
  assert.ok(extreme && extreme.valueC >= 52 && extreme.category === "Extreme Danger");
});

test("UV, US AQI, Douglas sea state, rain intensity, and cyclone category classifiers", () => {
  assert.equal(classifyUvIndex(null).label, "Unavailable");
  assert.equal(classifyUvIndex(1.5).label, "Low");
  assert.equal(classifyUvIndex(4).label, "Moderate");
  assert.equal(classifyUvIndex(6.5).label, "High");
  assert.equal(classifyUvIndex(9).label, "Very High");
  assert.equal(classifyUvIndex(12).label, "Extreme");

  assert.equal(classifyUsAqi(-1).label, "Unavailable");
  assert.equal(classifyUsAqi(35).label, "Good");
  assert.equal(classifyUsAqi(65).label, "Moderate");
  assert.equal(classifyUsAqi(120).label, "Sensitive Groups");
  assert.equal(classifyUsAqi(180).label, "Unhealthy");
  assert.equal(classifyUsAqi(250).label, "Very Unhealthy");
  assert.equal(classifyUsAqi(350).label, "Hazardous");

  assert.equal(classifySeaState(null).label, "Unavailable");
  assert.equal(classifySeaState(0.05).code, 1);
  assert.equal(classifySeaState(0.3).code, 2);
  assert.equal(classifySeaState(0.9).code, 3);
  assert.equal(classifySeaState(1.8).code, 4);
  assert.equal(classifySeaState(3.2).code, 5);
  assert.equal(classifySeaState(4.6).code, 6);

  assert.equal(classifyRainIntensity(0), "No measurable rain");
  assert.equal(classifyRainIntensity(1.2), "Light rain");
  assert.equal(classifyRainIntensity(5.0), "Moderate rain");
  assert.equal(classifyRainIntensity(10.0), "Heavy rain");
  assert.equal(classifyRainIntensity(22.0), "Intense rain");
  assert.equal(classifyRainIntensity(38.0), "Torrential rain");

  assert.equal(classifyCycloneCategoryKmh(null), "Active Disturbance");
  assert.equal(classifyCycloneCategoryKmh(55), "Tropical Depression (TD)");
  assert.equal(classifyCycloneCategoryKmh(75), "Tropical Storm (TS)");
  assert.equal(classifyCycloneCategoryKmh(100), "Severe Tropical Storm (STS)");
  assert.equal(classifyCycloneCategoryKmh(140), "Typhoon (TY)");
  assert.equal(classifyCycloneCategoryKmh(195), "Super Typhoon (STY)");
});

test("isInQuietHours handles Asia/Manila UTC+8 overnight wrap and daytime spans", () => {
  // Disabled returns false
  assert.equal(isInQuietHours({ quietHoursEnabled: false, quietStartHour: 22, quietEndHour: 6 }, NOW), false);

  // Overnight 22:00 -> 06:00 Manila
  const mnl23 = Date.UTC(2026, 6, 15, 15, 30, 0); // 23:30 Manila
  const mnl03 = Date.UTC(2026, 6, 15, 19, 15, 0); // 03:15 Manila (+1d)
  const mnl06 = Date.UTC(2026, 6, 15, 22, 0, 0); // 06:00 Manila (end exclusive)
  const mnl12 = NOW; // 12:00 Manila
  assert.equal(isInQuietHours({ quietHoursEnabled: true, quietStartHour: 22, quietEndHour: 6 }, mnl23), true);
  assert.equal(isInQuietHours({ quietHoursEnabled: true, quietStartHour: 22, quietEndHour: 6 }, mnl03), true);
  assert.equal(isInQuietHours({ quietHoursEnabled: true, quietStartHour: 22, quietEndHour: 6 }, mnl06), false);
  assert.equal(isInQuietHours({ quietHoursEnabled: true, quietStartHour: 22, quietEndHour: 6 }, mnl12), false);

  // Daytime 13:00 -> 17:00 Manila
  const mnl14 = Date.UTC(2026, 6, 15, 6, 0, 0); // 14:00 Manila
  assert.equal(isInQuietHours({ quietHoursEnabled: true, quietStartHour: 13, quietEndHour: 17 }, mnl14), true);
  assert.equal(isInQuietHours({ quietHoursEnabled: true, quietStartHour: 13, quietEndHour: 17 }, mnl12), false);
});

test("computeRainIntelligence covers missing, clear, impending, and ongoing rain honestly", () => {
  const missing = computeRainIntelligence(null, NOW);
  assert.equal(missing.hasSufficientData, false);
  assert.equal(missing.currentIntensityLabel, "Unavailable");

  const makeHour = (offsetHrs, prob, mm, category = "clear") => ({
    timeIso: new Date(NOW + offsetHrs * 3600_000).toISOString(),
    timeMs: NOW + offsetHrs * 3600_000,
    temperatureC: 30,
    precipitationProbabilityPct: prob,
    precipitationMm: mm,
    windSpeedKmh: 12,
    visibilityMeters: 12000,
    weatherCode: 0,
    category,
    label: "Clear",
    isDay: true
  });

  const dry = computeRainIntelligence(
    {
      current: { category: "clear", precipitationMm: 0, precipitationProbabilityPct: 10 },
      hourly: Array.from({ length: 12 }, (_, i) => makeHour(i, 10, 0, "clear"))
    },
    NOW
  );
  assert.equal(dry.hasSufficientData, true);
  assert.equal(dry.next6hAccumMm, 0);
  assert.match(dry.headlineEn, /Lower precipitation probability/i);

  const soon = computeRainIntelligence(
    {
      current: { category: "cloudy", precipitationMm: 0, precipitationProbabilityPct: 20 },
      hourly: [
        makeHour(0, 20, 0, "cloudy"),
        makeHour(1, 35, 0.1, "cloudy"),
        makeHour(2, 72, 2.4, "rain"),
        makeHour(3, 60, 1.1, "rain")
      ]
    },
    NOW
  );
  assert.equal(soon.next6hAccumMm, 3.6);
  assert.equal(soon.peakProbPct, 72);
  assert.match(soon.headlineEn, /next few hours/i);

  const raining = computeRainIntelligence(
    {
      current: { category: "rain", precipitationMm: 4.2, precipitationProbabilityPct: 85 },
      hourly: [makeHour(0, 85, 4.2, "rain"), makeHour(1, 70, 2.0, "rain")]
    },
    NOW
  );
  assert.match(raining.headlineEn, /Moderate rain/i);
  assert.equal(raining.currentIntensityLabel, "Moderate rain");
});

test("parseOpenMeteoMarineResponse & parseOpenMeteoAirQualityResponse parse real shapes cleanly", () => {
  const marine = parseOpenMeteoMarineResponse(
    {
      latitude: 13.5,
      longitude: 121.85,
      current: {
        time: "2026-07-15T12:00",
        wave_height: 0.72,
        wave_direction: 225,
        wave_period: 6.4,
        wind_wave_height: 0.4,
        swell_wave_height: 0.55,
        sea_surface_temperature: 29.4
      },
      hourly: {
        time: ["2026-07-15T12:00", "2026-07-15T13:00"],
        wave_height: [0.72, 0.85],
        wave_period: [6.4, 6.8],
        wave_direction: [225, 230]
      },
      daily: {
        time: ["2026-07-15"],
        wave_height_max: [1.1],
        wave_period_max: [7.2],
        wave_direction_dominant: [225]
      }
    },
    {
      municipality: "Mogpog",
      coastalZone: "Tayabas Bay",
      requestedLat: 13.5328,
      requestedLng: 121.8644,
      fetchedAtMs: NOW
    }
  );
  assert.ok(marine && marine.current);
  assert.equal(marine.dataKind, "modeled_estimate");
  assert.equal(marine.current.seaStateCode, 3);
  assert.equal(marine.current.waveCompass, "SW");
  assert.equal(marine.hourly.length, 2);
  assert.equal(marine.daily.length, 1);

  const aq = parseOpenMeteoAirQualityResponse(
    {
      latitude: 13.45,
      longitude: 121.84,
      current: {
        time: "2026-07-15T12:00",
        us_aqi: 55,
        pm2_5: 13.4,
        pm10: 20.6,
        uv_index: 8.7,
        uv_index_clear_sky: 10.2
      },
      hourly: {
        time: ["2026-07-15T12:00"],
        uv_index: [8.7],
        us_aqi: [55]
      }
    },
    { label: "Boac", lat: 13.4483, lng: 121.8418, fetchedAtMs: NOW }
  );
  assert.ok(aq);
  assert.equal(aq.usAqi, 55);
  assert.equal(aq.pm25UgM3, 13.4);
  assert.equal(aq.uvIndex, 8.7);
  assert.equal(aq.hourly.length, 1);
  assert.equal(parseOpenMeteoMarineResponse(null, { municipality: "Boac", coastalZone: "", requestedLat: 13.4, requestedLng: 121.8, fetchedAtMs: NOW }), null);
});

test("parseOpenMeteoArchiveResponse aggregates monthly climate, extremes, and YoY totals", () => {
  const times = [];
  const tMax = [];
  const tMin = [];
  const tMean = [];
  const precip = [];
  // 18 months (1 sample day each) so both recent12 and prior12 (6 months) populate
  for (let m = 0; m < 18; m++) {
    const year = 2025 + Math.floor(m / 12);
    const month = (m % 12) + 1;
    const dt = `${year}-${String(month).padStart(2, "0")}-10`;
    times.push(dt);
    tMax.push(m === 4 ? 36.8 : 31.0);
    tMin.push(24.0);
    tMean.push(27.5);
    precip.push(m === 10 ? 142.5 : 10.0);
  }

  const bundle = parseOpenMeteoArchiveResponse(
    {
      latitude: 13.45,
      longitude: 121.84,
      daily: {
        time: times,
        temperature_2m_max: tMax,
        temperature_2m_min: tMin,
        temperature_2m_mean: tMean,
        precipitation_sum: precip
      }
    },
    {
      municipality: "Boac",
      lat: 13.4483,
      lng: 121.8418,
      startDate: "2025-01-10",
      endDate: "2026-06-10",
      fetchedAtMs: NOW
    }
  );
  assert.ok(bundle);
  assert.equal(bundle.dataKind, "historical_reanalysis");
  assert.equal(bundle.monthly.length, 18);
  assert.deepEqual(bundle.hottestDay, { date: "2025-05-10", maxC: 36.8 });
  assert.deepEqual(bundle.wettestDay, { date: "2025-11-10", precipMm: 142.5 });
  assert.equal(bundle.prior12TotalRainMm, 60);
  assert.equal(bundle.recent12TotalRainMm, 252.5);
});

test("parseNasaEonetStormsResponse detects PAR, converts kts->km/h, computes motion, and enforces HTTPS links", () => {
  assert.equal(isInsidePar(13.45, 121.84), true);
  assert.equal(isInsidePar(17.0, 118.0), true);
  assert.equal(isInsidePar(23.0, 116.0), false); // NW corner outside official PAR polygon
  assert.equal(isInsidePar(19.0, 116.0), false); // Above diagonal 15°N,115°E -> 21°N,120°E
  assert.equal(isInsidePar(13.45, 140.0), false);
  assert.deepEqual(parseNasaEonetStormsResponse(null), []);

  const storms = parseNasaEonetStormsResponse({
    events: [
      {
        id: "EONET_FAR",
        title: "Atlantic Storm Alpha",
        link: "http://insecure.example.com/eonet",
        sources: [{ id: "NHC", url: "javascript:alert(1)" }],
        geometry: [
          { date: "2026-07-15T00:00:00Z", coordinates: [-55.0, 18.0], magnitudeValue: 40, magnitudeUnit: "kts" }
        ]
      },
      {
        id: "EONET_PAR",
        title: "Typhoon Sample",
        link: "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_PAR",
        sources: [{ id: "JTWC", url: "https://www.metoc.navy.mil/jtwc/" }],
        geometry: [
          { date: "2026-07-14T18:00:00Z", coordinates: [128.0, 14.0], magnitudeValue: 65, magnitudeUnit: "kts" },
          { date: "2026-07-15T00:00:00Z", coordinates: [126.8, 14.5], magnitudeValue: 75, magnitudeUnit: "kts" }
        ]
      }
    ]
  });

  assert.equal(storms.length, 2);
  // Sorted PAR first
  assert.equal(storms[0].id, "EONET_PAR");
  assert.equal(storms[0].inPar, true);
  assert.equal(storms[0].maxWindKts, 75);
  assert.equal(storms[0].maxWindKmh, Math.round(75 * 1.852));
  assert.equal(storms[0].categoryLabel, "Typhoon (TY)");
  assert.ok(storms[0].movementKmh && storms[0].movementKmh > 10 && storms[0].movementKmh < 40);
  assert.ok(storms[0].movementCompass && storms[0].movementCompass.includes("W"));
  assert.equal(storms[0].sourceUrl, "https://www.metoc.navy.mil/jtwc/");

  // Insecure non-HTTPS links are replaced with safe NASA EONET HTTPS fallback
  assert.equal(storms[1].id, "EONET_FAR");
  assert.equal(storms[1].inPar, false);
  assert.equal(storms[1].eonetUrl, "https://eonet.gsfc.nasa.gov/");
  assert.equal(storms[1].sourceUrl, "https://eonet.gsfc.nasa.gov/");
});
