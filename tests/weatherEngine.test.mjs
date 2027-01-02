import test from "node:test";
import assert from "node:assert/strict";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  WEATHER_CACHE_POLICY,
  buildRainViewerTileUrl,
  buildRouteWeatherReport,
  computeWeatherFreshness,
  decodeWmoWeatherCode,
  degreesToCompass,
  evaluateWeatherNotifications,
  findNearestMunicipalityDef,
  isRainCategory,
  parseOpenMeteoLocationResponse,
  parsePagasaAtomFeedXml,
  pickForecastForTimestamp,
  validateWeatherCoord
} from "./.bundles/weatherValidation.bundle.mjs";

const NOW = Date.UTC(2026, 6, 15, 4, 0, 0); // 2026-07-15 12:00 Asia/Manila

function makeOpenMeteoPayload({
  lat = 13.4463,
  lng = 121.84,
  temp = 31.4,
  feels = 35.1,
  humidity = 74,
  precip = 0,
  rain = 0,
  showers = 0,
  cloud = 15,
  pressure = 1011.2,
  wind = 12.5,
  windDir = 90,
  gusts = 20.1,
  wmo = 0,
  isDay = 1,
  visibility = 14000,
  rainProb = 10,
  hourlyWmo = wmo,
  hourlyPrecip = precip,
  hourlyProb = rainProb,
  hourlyWind = wind,
  hourlyVis = visibility
} = {}) {
  const baseIso = new Date(NOW).toISOString().slice(0, 13) + ":00";
  const nextIso = new Date(NOW + 3600_000).toISOString().slice(0, 13) + ":00";
  const plus2Iso = new Date(NOW + 7200_000).toISOString().slice(0, 13) + ":00";
  return {
    latitude: lat,
    longitude: lng,
    timezone: "Asia/Manila",
    current: {
      time: baseIso,
      temperature_2m: temp,
      apparent_temperature: feels,
      relative_humidity_2m: humidity,
      precipitation: precip,
      rain,
      showers,
      cloud_cover: cloud,
      pressure_msl: pressure,
      wind_speed_10m: wind,
      wind_direction_10m: windDir,
      wind_gusts_10m: gusts,
      weather_code: wmo,
      is_day: isDay
    },
    hourly: {
      time: [baseIso, nextIso, plus2Iso],
      temperature_2m: [temp, temp - 0.5, temp - 1.0],
      apparent_temperature: [feels, feels - 0.5, feels - 1.0],
      relative_humidity_2m: [humidity, humidity + 2, humidity + 4],
      precipitation_probability: [rainProb, hourlyProb, hourlyProb],
      precipitation: [precip, hourlyPrecip, hourlyPrecip],
      rain: [rain, hourlyPrecip, hourlyPrecip],
      cloud_cover: [cloud, cloud, cloud],
      wind_speed_10m: [wind, hourlyWind, hourlyWind],
      wind_direction_10m: [windDir, windDir, windDir],
      visibility: [visibility, hourlyVis, hourlyVis],
      weather_code: [wmo, hourlyWmo, hourlyWmo],
      is_day: [isDay, isDay, isDay]
    },
    daily: {
      time: ["2026-07-15", "2026-07-16"],
      weather_code: [wmo, hourlyWmo],
      temperature_2m_max: [temp + 1, temp + 0.5],
      temperature_2m_min: [temp - 5, temp - 5.2],
      precipitation_sum: [precip * 2, hourlyPrecip * 3],
      precipitation_probability_max: [rainProb, hourlyProb],
      wind_speed_10m_max: [wind + 4, hourlyWind + 5],
      wind_direction_10m_dominant: [windDir, windDir],
      uv_index_max: [9.4, 8.2],
      sunrise: ["2026-07-15T05:32", "2026-07-16T05:33"],
      sunset: ["2026-07-15T18:27", "2026-07-16T18:27"]
    }
  };
}

test("Marinduque defines all 6 distinct municipalities with valid WGS84 coordinates", () => {
  assert.equal(MARINDUQUE_MUNICIPALITY_COORDS.length, 6);
  const names = new Set(MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.name));
  for (const expected of ["Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz"]) {
    assert.ok(names.has(expected), `Missing ${expected}`);
  }
  for (const m of MARINDUQUE_MUNICIPALITY_COORDS) {
    assert.equal(validateWeatherCoord(m.lat, m.lng).valid, true);
    assert.ok(m.lat >= 13.1 && m.lat <= 13.6);
    assert.ok(m.lng >= 121.7 && m.lng <= 122.2);
  }
});

test("validateWeatherCoord rejects NaN, Null Island (0,0), and out-of-range coordinates", () => {
  assert.equal(validateWeatherCoord(0, 0).valid, false);
  assert.equal(validateWeatherCoord(NaN, 121.84).valid, false);
  assert.equal(validateWeatherCoord(91, 121.84).valid, false);
  assert.equal(validateWeatherCoord(13.44, 181).valid, false);
  assert.equal(validateWeatherCoord(13.4463, 121.84).valid, true);
});

test("decodeWmoWeatherCode maps every condition strictly without false rain or sunshine", () => {
  assert.equal(decodeWmoWeatherCode(0, true).category, "sunny");
  assert.equal(decodeWmoWeatherCode(0, true).labelEn, "Clear & Sunny");
  assert.equal(decodeWmoWeatherCode(0, false).category, "sunny");
  assert.equal(decodeWmoWeatherCode(0, false).isDay, false);
  assert.equal(decodeWmoWeatherCode(0, false).labelEn, "Clear Sky");
  assert.equal(decodeWmoWeatherCode(0, false).icon, "🌙");

  assert.equal(decodeWmoWeatherCode(2, true).category, "partly_cloudy");
  assert.equal(decodeWmoWeatherCode(3, true).category, "cloudy");
  assert.equal(isRainCategory(decodeWmoWeatherCode(3, true).category), false);

  assert.equal(decodeWmoWeatherCode(45, true).category, "fog");
  assert.equal(isRainCategory("fog"), false);

  assert.equal(decodeWmoWeatherCode(51, true).category, "drizzle");
  assert.equal(isRainCategory("drizzle"), true);

  assert.equal(decodeWmoWeatherCode(61, true).category, "rain");
  assert.equal(decodeWmoWeatherCode(65, true).category, "heavy_rain");
  assert.equal(decodeWmoWeatherCode(82, true).category, "heavy_rain");

  const storm = decodeWmoWeatherCode(95, true);
  assert.equal(storm.category, "thunderstorm");
  assert.equal(storm.severity, "warning");
  assert.equal(isRainCategory("thunderstorm"), true);

  assert.equal(decodeWmoWeatherCode(null, true).category, "unavailable");
  assert.equal(decodeWmoWeatherCode(999, true).category, "unavailable");
});

test("degreesToCompass resolves accurate 16-point compass labels", () => {
  assert.equal(degreesToCompass(0), "N");
  assert.equal(degreesToCompass(90), "E");
  assert.equal(degreesToCompass(180), "S");
  assert.equal(degreesToCompass(270), "W");
  assert.equal(degreesToCompass(45), "NE");
  assert.equal(degreesToCompass(360), "N");
  assert.equal(degreesToCompass(null), null);
});

test("Independent 6-municipality parsing keeps Boac sunny while Torrijos is raining", () => {
  const boacDef = MARINDUQUE_MUNICIPALITY_COORDS.find((m) => m.name === "Boac");
  const torrijosDef = MARINDUQUE_MUNICIPALITY_COORDS.find((m) => m.name === "Torrijos");

  const boac = parseOpenMeteoLocationResponse(
    makeOpenMeteoPayload({ lat: boacDef.lat, lng: boacDef.lng, temp: 32.1, wmo: 0, precip: 0, rainProb: 5 }),
    {
      id: "muni_boac",
      label: "Boac, Marinduque",
      municipality: "Boac",
      requestedLat: boacDef.lat,
      requestedLng: boacDef.lng,
      providerEndpoint: "https://api.open-meteo.com/v1/forecast",
      fetchedAtMs: NOW
    }
  );
  const torrijos = parseOpenMeteoLocationResponse(
    makeOpenMeteoPayload({ lat: torrijosDef.lat, lng: torrijosDef.lng, temp: 25.4, wmo: 65, precip: 9.2, rainProb: 90 }),
    {
      id: "muni_torrijos",
      label: "Torrijos, Marinduque",
      municipality: "Torrijos",
      requestedLat: torrijosDef.lat,
      requestedLng: torrijosDef.lng,
      providerEndpoint: "https://api.open-meteo.com/v1/forecast",
      fetchedAtMs: NOW
    }
  );

  assert.equal(boac.current.category, "sunny");
  assert.equal(boac.current.temperatureC, 32.1);
  assert.equal(boac.current.dataKind, "current_model");
  assert.equal(torrijos.current.category, "heavy_rain");
  assert.equal(torrijos.current.precipitationMm, 9.2);
  assert.notEqual(boac.current.category, torrijos.current.category);
});

test("parseOpenMeteoLocationResponse sanitizes corrupt out-of-range telemetry to null", () => {
  const corrupt = makeOpenMeteoPayload({ temp: 250, humidity: 180, wind: -20, pressure: 400 });
  const parsed = parseOpenMeteoLocationResponse(corrupt, {
    id: "test",
    label: "Boac",
    municipality: "Boac",
    requestedLat: 13.4463,
    requestedLng: 121.84,
    providerEndpoint: "https://api.open-meteo.com/v1/forecast",
    fetchedAtMs: NOW
  });
  assert.equal(parsed.current.temperatureC, null);
  assert.equal(parsed.current.humidityPct, null);
  assert.equal(parsed.current.windSpeedKmh, null);
  assert.equal(parsed.current.pressureMslHpa, null);
});

test("computeWeatherFreshness reports fresh, aging, stale, and unavailable accurately", () => {
  assert.equal(computeWeatherFreshness(null, NOW), "unavailable");
  assert.equal(computeWeatherFreshness(NOW - 4 * 60_000, NOW), "fresh");
  assert.equal(computeWeatherFreshness(NOW - 18 * 60_000, NOW), "aging");
  assert.equal(computeWeatherFreshness(NOW - (WEATHER_CACHE_POLICY.staleThresholdMs + 1000), NOW), "stale");
});

test("buildRainViewerTileUrl enforces 2026 free-tier max z7, 512px PNG, scheme 2 & host allow-list", () => {
  const url = buildRainViewerTileUrl("https://tilecache.rainviewer.com", "/v2/radar/1752552000", 7, 107, 59);
  assert.equal(url, "https://tilecache.rainviewer.com/v2/radar/1752552000/512/7/107/59/2/1_1.png");

  // Also supports live RainViewer v2 alphanumeric hex hash frame paths
  const hexUrl = buildRainViewerTileUrl("https://tilecache.rainviewer.com", "/v2/radar/ea272b7b4e98", 7, 107, 59);
  assert.equal(hexUrl, "https://tilecache.rainviewer.com/v2/radar/ea272b7b4e98/512/7/107/59/2/1_1.png");

  // Clamps zoom > 7 to 2026 free-tier max z7 and rejects malicious hosts/paths
  assert.equal(buildRainViewerTileUrl("https://evil.example.com", "/v2/radar/123", 7, 10, 10), null);
  assert.equal(buildRainViewerTileUrl("http://tilecache.rainviewer.com", "/v2/radar/123", 7, 10, 10), null);
  assert.equal(buildRainViewerTileUrl("https://tilecache.rainviewer.com", "/bad/path", 7, 10, 10), null);
  assert.equal(
    buildRainViewerTileUrl("https://tilecache.rainviewer.com", "/v2/radar/123", 9, 10, 10),
    "https://tilecache.rainviewer.com/v2/radar/123/512/7/10/10/2/1_1.png"
  );
});

test("parsePagasaAtomFeedXml identifies Marinduque/MIMAROPA alerts, filters expired, ignores unrelated regions", () => {
  const sampleXml = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <id>urn:oid:pagasa-1</id>
      <title>Heavy Rainfall Warning No. 3 affecting Marinduque and Oriental Mindoro</title>
      <summary>Yellow rainfall advisory issued over Boac, Gasan, and Mogpog in Marinduque (MIMAROPA).</summary>
      <updated>2026-07-15T03:30:00Z</updated>
      <link href="https://publicalert.pagasa.dost.gov.ph/feeds/alert-1.cap" />
    </entry>
    <entry>
      <id>urn:oid:pagasa-2</id>
      <title>Thunderstorm Advisory for Ilocos Norte</title>
      <summary>Localized rain expected over Laoag City only.</summary>
      <updated>2026-07-15T03:30:00Z</updated>
      <link href="http://insecure.example.com/alert-2.cap" />
    </entry>
    <entry>
      <id>urn:oid:pagasa-old</id>
      <title>Expired Tropical Cyclone Bulletin for Marinduque</title>
      <summary>Old bulletin from last year.</summary>
      <updated>2025-07-10T01:00:00Z</updated>
      <expires>2025-07-10T12:00:00Z</expires>
    </entry>
  </feed>`;

  const alerts = parsePagasaAtomFeedXml(sampleXml, NOW);
  const mrq = alerts.filter((a) => a.affectsMarinduque);
  assert.equal(mrq.length, 1);
  assert.equal(mrq[0].type, "heavy_rainfall");
  assert.equal(mrq[0].source, "DOST-PAGASA");
  assert.equal(mrq[0].dataKind, "official_advisory");
  assert.equal(mrq[0].link, "https://publicalert.pagasa.dost.gov.ph/feeds/alert-1.cap");
  const ilocos = alerts.find((a) => a.id === "urn:oid:pagasa-2");
  assert.ok(ilocos && ilocos.link.startsWith("https://publicalert.pagasa.dost.gov.ph/"));
  assert.equal(alerts.some((a) => a.id === "urn:oid:pagasa-old"), false);

  // Malformed / empty XML fails safely
  assert.deepEqual(parsePagasaAtomFeedXml("", NOW), []);
  assert.deepEqual(parsePagasaAtomFeedXml("<not-valid", NOW), []);
});

test("buildRouteWeatherReport generates zero false warnings on clear routes and honest advisories on severe weather", () => {
  const clearBundle = parseOpenMeteoLocationResponse(
    makeOpenMeteoPayload({ temp: 30, wmo: 0, precip: 0, rainProb: 10, wind: 10, visibility: 15000 }),
    {
      id: "b",
      label: "Boac",
      municipality: "Boac",
      requestedLat: 13.4463,
      requestedLng: 121.84,
      providerEndpoint: "https://api.open-meteo.com/v1/forecast",
      fetchedAtMs: NOW
    }
  );
  const clearReport = buildRouteWeatherReport({
    routeKey: "boac->gasan",
    etaMinutes: 25,
    origin: {
      role: "origin",
      label: "Boac",
      municipality: "Boac",
      lat: 13.4463,
      lng: 121.84,
      current: clearBundle.current,
      etaForecast: pickForecastForTimestamp(clearBundle.hourly, NOW),
      etaOffsetMin: 0,
      fetchedAtMs: NOW,
      source: "Open-Meteo"
    },
    intermediates: [],
    destination: {
      role: "destination",
      label: "Gasan",
      municipality: "Gasan",
      lat: 13.3264,
      lng: 121.848,
      current: clearBundle.current,
      etaForecast: pickForecastForTimestamp(clearBundle.hourly, NOW + 25 * 60_000),
      etaOffsetMin: 25,
      fetchedAtMs: NOW,
      source: "Open-Meteo"
    },
    officialAlerts: [],
    nowMs: NOW
  });
  assert.equal(clearReport.advisories.length, 0);
  assert.equal(clearReport.hasThunderstorm, false);

  // Thunderstorm + strong wind + low visibility at destination
  const stormBundle = parseOpenMeteoLocationResponse(
    makeOpenMeteoPayload({
      temp: 25,
      wmo: 95,
      precip: 11.5,
      rainProb: 95,
      wind: 44,
      visibility: 1800
    }),
    {
      id: "t",
      label: "Torrijos",
      municipality: "Torrijos",
      requestedLat: 13.3204,
      requestedLng: 122.0836,
      providerEndpoint: "https://api.open-meteo.com/v1/forecast",
      fetchedAtMs: NOW
    }
  );
  const stormReport = buildRouteWeatherReport({
    routeKey: "boac->torrijos",
    etaMinutes: 65,
    origin: {
      role: "origin",
      label: "Boac",
      municipality: "Boac",
      lat: 13.4463,
      lng: 121.84,
      current: clearBundle.current,
      etaForecast: pickForecastForTimestamp(clearBundle.hourly, NOW),
      etaOffsetMin: 0,
      fetchedAtMs: NOW,
      source: "Open-Meteo"
    },
    intermediates: [],
    destination: {
      role: "destination",
      label: "Torrijos",
      municipality: "Torrijos",
      lat: 13.3204,
      lng: 122.0836,
      current: stormBundle.current,
      etaForecast: pickForecastForTimestamp(stormBundle.hourly, NOW + 65 * 60_000),
      etaOffsetMin: 65,
      fetchedAtMs: NOW,
      source: "Open-Meteo"
    },
    officialAlerts: [],
    nowMs: NOW
  });
  assert.equal(stormReport.hasThunderstorm, true);
  assert.ok(stormReport.advisories.length >= 2);
  assert.ok(stormReport.maxWindKmh >= 44);
  assert.ok(stormReport.minVisibilityM <= 1800);
});

test("evaluateWeatherNotifications triggers real data-backed alerts and deduplicates repeat evaluations", () => {
  const prevBoac = parseOpenMeteoLocationResponse(
    makeOpenMeteoPayload({ wmo: 0, precip: 0, rainProb: 5 }),
    {
      id: "boac",
      label: "Boac",
      municipality: "Boac",
      requestedLat: 13.4463,
      requestedLng: 121.84,
      providerEndpoint: "https://api.open-meteo.com/v1/forecast",
      fetchedAtMs: NOW - 600_000
    }
  );
  const nextBoac = parseOpenMeteoLocationResponse(
    makeOpenMeteoPayload({ wmo: 95, precip: 10.4, rainProb: 90, wind: 42 }),
    {
      id: "boac",
      label: "Boac",
      municipality: "Boac",
      requestedLat: 13.4463,
      requestedLng: 121.84,
      providerEndpoint: "https://api.open-meteo.com/v1/forecast",
      fetchedAtMs: NOW
    }
  );
  const prefs = {
    enabled: true,
    monitoredMunicipalities: ["Boac"],
    rainAlert: true,
    heavyRainAlert: true,
    thunderstormAlert: true,
    cycloneAlert: true,
    strongWindAlert: true,
    significantChangeAlert: true
  };
  const seen = new Set();
  const firstRun = evaluateWeatherNotifications({
    prevBundles: { Boac: prevBoac },
    nextBundles: { Boac: nextBoac },
    officialAlerts: [],
    prefs,
    existingDedupeKeys: seen
  });
  assert.ok(firstRun.length >= 1);
  for (const item of firstRun) seen.add(item.dedupeKey);

  // Re-evaluating with identical keys must produce 0 duplicates
  const secondRun = evaluateWeatherNotifications({
    prevBundles: { Boac: prevBoac },
    nextBundles: { Boac: nextBoac },
    officialAlerts: [],
    prefs,
    existingDedupeKeys: seen
  });
  assert.equal(secondRun.length, 0);

  // Disabled notifications produce nothing
  const disabledRun = evaluateWeatherNotifications({
    prevBundles: { Boac: prevBoac },
    nextBundles: { Boac: nextBoac },
    officialAlerts: [],
    prefs: { ...prefs, enabled: false },
    existingDedupeKeys: new Set()
  });
  assert.equal(disabledRun.length, 0);
});

test("findNearestMunicipalityDef resolves Balanacan Port to Mogpog and Maniwaya to Santa Cruz", () => {
  assert.equal(findNearestMunicipalityDef(13.5326, 121.8608).name, "Mogpog");
  assert.equal(findNearestMunicipalityDef(13.537, 122.126).name, "Santa Cruz");
  assert.equal(findNearestMunicipalityDef(13.255, 121.946).name, "Buenavista");
});
