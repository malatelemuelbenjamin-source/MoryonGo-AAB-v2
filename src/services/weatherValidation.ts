import type {
  CurrentWeatherReading,
  DailyForecastPoint,
  HourlyForecastPoint,
  LocationWeatherBundle,
  MunicipalityName,
  OfficialAlertType,
  OfficialWeatherAlert,
  RouteWeatherAdvisory,
  RouteWeatherReport,
  RouteWeatherSample,
  WeatherCategory,
  WeatherFreshness,
  WeatherNotificationItem,
  WeatherNotificationPrefs,
  WeatherSeverity,
  WmoWeatherInfo
} from "../types/weather";

export interface MunicipalityCoordDef {
  name: MunicipalityName;
  lat: number;
  lng: number;
  coastalExposure: "high" | "moderate";
}

/**
 * Verified municipal coordinates matching MUNI_CENTERS in src/constants/marinduque.ts.
 * Kept strictly in sync — never alters existing app coordinates.
 */
export const MARINDUQUE_MUNICIPALITY_COORDS: readonly MunicipalityCoordDef[] = [
  { name: "Boac", lat: 13.4483, lng: 121.8418, coastalExposure: "moderate" },
  { name: "Mogpog", lat: 13.4744, lng: 121.8618, coastalExposure: "high" },
  { name: "Gasan", lat: 13.3233, lng: 121.8459, coastalExposure: "high" },
  { name: "Buenavista", lat: 13.2547, lng: 121.9436, coastalExposure: "high" },
  { name: "Torrijos", lat: 13.3209, lng: 122.0857, coastalExposure: "high" },
  { name: "Santa Cruz", lat: 13.4763, lng: 122.0291, coastalExposure: "high" }
] as const;

export const WEATHER_CACHE_POLICY = {
  openMeteoTtlMs: 10 * 60 * 1000, // 10 minutes
  pointTtlMs: 10 * 60 * 1000, // 10 minutes
  rainViewerTtlMs: 5 * 60 * 1000, // 5 minutes (radar frames update every 10 min)
  pagasaTtlMs: 10 * 60 * 1000, // 10 minutes
  agingThresholdMs: 15 * 60 * 1000, // 15 minutes
  staleThresholdMs: 30 * 60 * 1000, // 30 minutes
  manualRefreshCooldownMs: 25 * 1000, // 25 seconds anti-spam
  rainViewerMaxZoom: 7, // RainViewer free-tier limit (Jan 2026+)
  rainViewerColorScheme: 2 // Universal Blue
} as const;

export const PAGASA_OFFICIAL_URLS = {
  capFeed: "https://publicalert.pagasa.dost.gov.ph/feeds/",
  capPortal: "https://publicalert.pagasa.dost.gov.ph/",
  severeBulletin: "https://bagong.pagasa.dost.gov.ph/tropical-cyclone/severe-weather-bulletin",
  weatherAdvisory: "https://bagong.pagasa.dost.gov.ph/weather/weather-advisory"
} as const;

const COMPASS_8 = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

export function degreesToCompass(deg: number | null | undefined): string | null {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return null;
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return COMPASS_8[idx];
}

export function validateWeatherCoord(lat: unknown, lng: unknown): {
  valid: boolean;
  lat: number | null;
  lng: number | null;
} {
  if (typeof lat !== "number" || typeof lng !== "number") {
    return { valid: false, lat: null, lng: null };
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, lat: null, lng: null };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { valid: false, lat: null, lng: null };
  }
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) {
    return { valid: false, lat: null, lng: null };
  }
  return { valid: true, lat, lng };
}

export function finiteInRange(val: unknown, min: number, max: number, decimals?: number): number | null {
  if (typeof val !== "number" || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  if (typeof decimals === "number") {
    const f = Math.pow(10, decimals);
    return Math.round(val * f) / f;
  }
  return val;
}

export function parseIsoTimeMs(iso: unknown, assumeManilaOffset = true): number | null {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const trimmed = iso.trim();
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const candidate =
    !hasZone && assumeManilaOffset && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)
      ? `${trimmed}+08:00`
      : trimmed;
  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? ms : null;
}

export function findNearestMunicipalityDef(lat: number, lng: number): MunicipalityCoordDef {
  let best = MARINDUQUE_MUNICIPALITY_COORDS[0];
  let bestD = Infinity;
  for (const m of MARINDUQUE_MUNICIPALITY_COORDS) {
    const dLat = lat - m.lat;
    const dLng = (lng - m.lng) * Math.cos((lat * Math.PI) / 180);
    const d2 = dLat * dLat + dLng * dLng;
    if (d2 < bestD) {
      bestD = d2;
      best = m;
    }
  }
  return best;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeWeatherFreshness(fetchedAtMs: number | null | undefined, nowMs = Date.now()): WeatherFreshness {
  if (typeof fetchedAtMs !== "number" || !Number.isFinite(fetchedAtMs) || fetchedAtMs <= 0) {
    return "unavailable";
  }
  const ageMs = Math.max(0, nowMs - fetchedAtMs);
  if (ageMs <= WEATHER_CACHE_POLICY.agingThresholdMs) return "fresh";
  if (ageMs <= WEATHER_CACHE_POLICY.staleThresholdMs) return "aging";
  return "stale";
}

/**
 * Decodes WMO 4677 weather interpretation codes honestly without inventing conditions.
 */
export function decodeWmoWeatherCode(code: number | null | undefined, isDay = true): WmoWeatherInfo {
  if (typeof code !== "number" || !Number.isFinite(code) || code < 0 || code > 99) {
    return {
      code: -1,
      category: "unavailable",
      labelEn: "Condition unavailable",
      labelFil: "Walang ulat ng panahon",
      shortLabel: "Unavailable",
      icon: "❓",
      isDay,
      severity: "none"
    };
  }
  const c = Math.round(code);
  if (c === 0) {
    return {
      code: c,
      category: "sunny",
      labelEn: isDay ? "Clear & Sunny" : "Clear Sky",
      labelFil: isDay ? "Maaliwalas at Maaraw" : "Maaliwalas na Gabi",
      shortLabel: isDay ? "Sunny" : "Clear",
      icon: isDay ? "☀️" : "🌙",
      isDay,
      severity: "none"
    };
  }
  if (c === 1) {
    return {
      code: c,
      category: "sunny",
      labelEn: isDay ? "Mainly Clear" : "Mostly Clear",
      labelFil: isDay ? "Halos Maaraw" : "Halos Maaliwalas",
      shortLabel: isDay ? "Mostly Sunny" : "Mostly Clear",
      icon: isDay ? "🌤️" : "🌙",
      isDay,
      severity: "none"
    };
  }
  if (c === 2) {
    return {
      code: c,
      category: "partly_cloudy",
      labelEn: "Partly Cloudy",
      labelFil: "Bahagyang Maulap",
      shortLabel: "Partly Cloudy",
      icon: isDay ? "⛅" : "☁️",
      isDay,
      severity: "none"
    };
  }
  if (c === 3) {
    return {
      code: c,
      category: "cloudy",
      labelEn: "Overcast Cloudy",
      labelFil: "Makapal na Ulap",
      shortLabel: "Overcast",
      icon: "☁️",
      isDay,
      severity: "none"
    };
  }
  if (c === 45 || c === 48) {
    return {
      code: c,
      category: "fog",
      labelEn: c === 48 ? "Dense Mist / Fog" : "Fog / Mist",
      labelFil: "Mahamog / Maambon",
      shortLabel: "Foggy",
      icon: "🌫️",
      isDay,
      severity: "info"
    };
  }
  if (c === 51 || c === 53 || c === 55 || c === 56 || c === 57) {
    const heavy = c === 55 || c === 57;
    return {
      code: c,
      category: "drizzle",
      labelEn: heavy ? "Dense Drizzle" : c === 53 ? "Moderate Drizzle" : "Light Drizzle",
      labelFil: heavy ? "Malakas na Ambon" : "Mahinang Ambon",
      shortLabel: "Drizzle",
      icon: "🌦️",
      isDay,
      severity: "info"
    };
  }
  if (c === 61 || c === 66 || c === 80) {
    return {
      code: c,
      category: "rain",
      labelEn: c === 80 ? "Light Rain Showers" : "Light Rain",
      labelFil: "Mahinang Pag-ulan",
      shortLabel: "Light Rain",
      icon: "🌧️",
      isDay,
      severity: "advisory"
    };
  }
  if (c === 63 || c === 81) {
    return {
      code: c,
      category: "rain",
      labelEn: c === 81 ? "Moderate Rain Showers" : "Moderate Rain",
      labelFil: "Katamtamang Pag-ulan",
      shortLabel: "Rain",
      icon: "🌧️",
      isDay,
      severity: "advisory"
    };
  }
  if (c === 65 || c === 67 || c === 82) {
    return {
      code: c,
      category: "heavy_rain",
      labelEn: c === 82 ? "Heavy Rain Showers" : "Heavy Rain",
      labelFil: "Malakas na Pag-ulan",
      shortLabel: "Heavy Rain",
      icon: "🌧️",
      isDay,
      severity: "warning"
    };
  }
  if (c === 95 || c === 96 || c === 99) {
    return {
      code: c,
      category: "thunderstorm",
      labelEn: c === 95 ? "Thunderstorm" : "Severe Thunderstorm",
      labelFil: c === 95 ? "Pagkulog at Pagkidlat" : "Matinding Bagyo / Kulog",
      shortLabel: "Thunderstorm",
      icon: "⛈️",
      isDay,
      severity: c === 99 ? "emergency" : "warning"
    };
  }
  return {
    code: c,
    category: "cloudy",
    labelEn: `Cloudy (WMO ${c})`,
    labelFil: `Maulap (WMO ${c})`,
    shortLabel: "Cloudy",
    icon: "☁️",
    isDay,
    severity: "none"
  };
}

export function isRainCategory(cat: WeatherCategory): boolean {
  return cat === "drizzle" || cat === "rain" || cat === "heavy_rain" || cat === "thunderstorm";
}

interface RawOpenMeteoPayload {
  latitude?: unknown;
  longitude?: unknown;
  timezone?: unknown;
  current?: Record<string, unknown>;
  hourly?: Record<string, unknown[]>;
  daily?: Record<string, unknown[]>;
}

/**
 * Strictly validates and normalizes a single Open-Meteo location payload.
 * Never fabricates missing fields or substitutes random numbers.
 */
export function parseOpenMeteoLocationResponse(
  raw: unknown,
  meta: {
    id: string;
    label: string;
    municipality: MunicipalityName | null;
    requestedLat: number;
    requestedLng: number;
    providerEndpoint: string;
    fetchedAtMs: number;
  }
): LocationWeatherBundle | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as RawOpenMeteoPayload;
  const coordCheck = validateWeatherCoord(meta.requestedLat, meta.requestedLng);
  if (!coordCheck.valid || coordCheck.lat === null || coordCheck.lng === null) return null;

  const tz = typeof obj.timezone === "string" && obj.timezone.trim() ? obj.timezone.trim() : "Asia/Manila";

  // Parse hourly forecast first so we can borrow current-hour visibility & rain probability if Open-Meteo omits them in `current`
  const hourly: HourlyForecastPoint[] = [];
  const h = obj.hourly;
  if (h && Array.isArray(h.time)) {
    const len = Math.min(h.time.length, 64);
    for (let i = 0; i < len; i++) {
      const timeIso = typeof h.time[i] === "string" ? (h.time[i] as string) : null;
      const timeMs = parseIsoTimeMs(timeIso);
      if (!timeIso || timeMs === null) continue;
      const code = finiteInRange(h.weather_code?.[i], 0, 99, 0);
      const isDayRaw = h.is_day?.[i];
      const isDay = typeof isDayRaw === "number" ? isDayRaw === 1 : true;
      const wmo = decodeWmoWeatherCode(code, isDay);
      const windDir = finiteInRange(h.wind_direction_10m?.[i], 0, 360, 0);
      hourly.push({
        timeIso,
        timeMs,
        temperatureC: finiteInRange(h.temperature_2m?.[i], -20, 60, 1),
        apparentTemperatureC: finiteInRange(h.apparent_temperature?.[i], -30, 70, 1),
        humidityPct: finiteInRange(h.relative_humidity_2m?.[i], 0, 100, 0),
        precipitationProbabilityPct: finiteInRange(h.precipitation_probability?.[i], 0, 100, 0),
        precipitationMm: finiteInRange(h.precipitation?.[i], 0, 500, 2),
        rainMm: finiteInRange(h.rain?.[i], 0, 500, 2),
        cloudCoverPct: finiteInRange(h.cloud_cover?.[i], 0, 100, 0),
        windSpeedKmh: finiteInRange(h.wind_speed_10m?.[i], 0, 350, 1),
        windDirectionDeg: windDir,
        windCompass: degreesToCompass(windDir),
        visibilityMeters: finiteInRange(h.visibility?.[i], 0, 100_000, 0),
        weatherCode: code,
        isDay,
        category: wmo.category,
        conditionEn: wmo.labelEn,
        conditionFil: wmo.labelFil,
        icon: wmo.icon,
        dataKind: "forecast"
      });
    }
  }

  // Parse 7-day daily forecast
  const daily: DailyForecastPoint[] = [];
  const d = obj.daily;
  if (d && Array.isArray(d.time)) {
    const len = Math.min(d.time.length, 7);
    for (let i = 0; i < len; i++) {
      const dateIso = typeof d.time[i] === "string" ? (d.time[i] as string) : null;
      if (!dateIso || !/^\d{4}-\d{2}-\d{2}/.test(dateIso)) continue;
      const code = finiteInRange(d.weather_code?.[i], 0, 99, 0);
      const wmo = decodeWmoWeatherCode(code, true);
      const windDir = finiteInRange(d.wind_direction_10m_dominant?.[i], 0, 360, 0);
      daily.push({
        dateIso,
        weatherCode: code,
        category: wmo.category,
        conditionEn: wmo.labelEn,
        conditionFil: wmo.labelFil,
        icon: wmo.icon,
        tempMaxC: finiteInRange(d.temperature_2m_max?.[i], -20, 60, 1),
        tempMinC: finiteInRange(d.temperature_2m_min?.[i], -20, 60, 1),
        precipitationSumMm: finiteInRange(d.precipitation_sum?.[i], 0, 1000, 1),
        precipitationProbabilityMaxPct: finiteInRange(d.precipitation_probability_max?.[i], 0, 100, 0),
        windSpeedMaxKmh: finiteInRange(d.wind_speed_10m_max?.[i], 0, 350, 1),
        windDirectionDominantDeg: windDir,
        windCompass: degreesToCompass(windDir),
        uvIndexMax: finiteInRange(d.uv_index_max?.[i], 0, 20, 1),
        sunriseIso: typeof d.sunrise?.[i] === "string" ? (d.sunrise[i] as string) : null,
        sunsetIso: typeof d.sunset?.[i] === "string" ? (d.sunset[i] as string) : null,
        dataKind: "forecast"
      });
    }
  }

  let current: CurrentWeatherReading | null = null;
  const c = obj.current;
  if (c && typeof c === "object") {
    const tempC = finiteInRange(c.temperature_2m, -20, 60, 1);
    const code = finiteInRange(c.weather_code, 0, 99, 0);
    if (tempC !== null || code !== null) {
      const obsIso = typeof c.time === "string" ? c.time : null;
      const obsMs = parseIsoTimeMs(obsIso);
      const isDayRaw = c.is_day;
      const isDay = typeof isDayRaw === "number" ? isDayRaw === 1 : true;
      const wmo = decodeWmoWeatherCode(code, isDay);
      const windDir = finiteInRange(c.wind_direction_10m, 0, 360, 0);
      const precipMm = finiteInRange(c.precipitation, 0, 500, 2);
      const rainMm = finiteInRange(c.rain, 0, 500, 2);
      const showersMm = finiteInRange(c.showers, 0, 500, 2);

      // Find nearest hourly point for visibility / precipitation probability if absent in `current`
      const refMs = obsMs ?? meta.fetchedAtMs;
      let nearestHour: HourlyForecastPoint | null = null;
      let nearestDiff = Infinity;
      for (const hp of hourly) {
        const diff = Math.abs(hp.timeMs - refMs);
        if (diff < nearestDiff) {
          nearestDiff = diff;
          nearestHour = hp;
        }
      }
      const matchHour = nearestDiff <= 90 * 60 * 1000 ? nearestHour : null;

      // Keep category strictly faithful to real WMO code + measured rainfall intensity
      let category = wmo.category;
      if (category === "rain" && (precipMm ?? 0) >= 7.6) {
        category = "heavy_rain";
      }

      current = {
        temperatureC: tempC,
        apparentTemperatureC: finiteInRange(c.apparent_temperature, -30, 70, 1),
        humidityPct: finiteInRange(c.relative_humidity_2m, 0, 100, 0),
        precipitationMm: precipMm,
        rainMm,
        showersMm,
        cloudCoverPct: finiteInRange(c.cloud_cover, 0, 100, 0),
        pressureMslHpa:
          finiteInRange(c.pressure_msl, 850, 1090, 1) ??
          finiteInRange(c.surface_pressure, 850, 1090, 1),
        windSpeedKmh: finiteInRange(c.wind_speed_10m, 0, 350, 1),
        windDirectionDeg: windDir,
        windCompass: degreesToCompass(windDir),
        windGustsKmh: finiteInRange(c.wind_gusts_10m, 0, 400, 1),
        visibilityMeters:
          finiteInRange(c.visibility, 0, 100_000, 0) ?? matchHour?.visibilityMeters ?? null,
        precipitationProbabilityPct:
          finiteInRange(c.precipitation_probability, 0, 100, 0) ??
          matchHour?.precipitationProbabilityPct ??
          null,
        weatherCode: code,
        isDay,
        category,
        conditionEn: wmo.labelEn,
        conditionFil: wmo.labelFil,
        icon: wmo.icon,
        severity: wmo.severity,
        observationTimeIso: obsIso,
        observationTimeMs: obsMs,
        dataKind: "current_model"
      };
    }
  }

  if (!current && hourly.length === 0 && daily.length === 0) {
    return null;
  }

  return {
    id: meta.id,
    label: meta.label,
    municipality: meta.municipality,
    lat: coordCheck.lat,
    lng: coordCheck.lng,
    source: "Open-Meteo",
    providerEndpoint: meta.providerEndpoint,
    fetchedAtMs: meta.fetchedAtMs,
    modelTimezone: tz,
    current,
    hourly,
    daily,
    todaySunriseIso: daily[0]?.sunriseIso ?? null,
    todaySunsetIso: daily[0]?.sunsetIso ?? null,
    isFromCache: false,
    error: null
  };
}

/**
 * Validates and builds a genuine RainViewer v2 radar tile URL adhering to 2026 free-tier limits:
 * max zoom level 7, 512px PNG, Universal Blue color scheme (2), smooth + snow flags (1_1).
 */
export function buildRainViewerTileUrl(
  host: string | null | undefined,
  path: string | null | undefined,
  z: number,
  x: number,
  y: number
): string | null {
  if (!host || !path) return null;
  if (!/^https:\/\/[a-z0-9.-]*rainviewer\.com$/i.test(host.trim())) return null;
  if (!/^\/v2\/radar\/[a-zA-Z0-9_-]+$/.test(path.trim())) return null;
  const clampedZ = Math.max(0, Math.min(WEATHER_CACHE_POLICY.rainViewerMaxZoom, Math.floor(z)));
  const maxTile = (1 << clampedZ) - 1;
  if (!Number.isFinite(x) || !Number.isFinite(y) || y < 0 || y > maxTile) return null;
  const wrappedX = ((Math.floor(x) % (maxTile + 1)) + (maxTile + 1)) % (maxTile + 1);
  return `${host.trim()}${path.trim()}/512/${clampedZ}/${wrappedX}/${Math.floor(y)}/${WEATHER_CACHE_POLICY.rainViewerColorScheme}/1_1.png`;
}

function stripXmlTags(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function readXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m ? stripXmlTags(m[1]) : "";
}

function readXmlLinkHref(block: string): string {
  const atomLink = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  if (atomLink?.[1]) return atomLink[1].trim();
  const rssLink = readXmlTag(block, "link");
  if (rssLink) return rssLink;
  return PAGASA_OFFICIAL_URLS.capPortal;
}

const MARINDUQUE_KEYWORDS = [
  "marinduque",
  "boac",
  "mogpog",
  "gasan",
  "buenavista",
  "torrijos",
  "santa cruz",
  "sta. cruz",
  "mimaropa",
  "region iv-b",
  "region 4b",
  "southern luzon",
  "philippine area of responsibility"
];

function classifyPagasaAlert(title: string, summary: string): {
  type: OfficialAlertType;
  severity: WeatherSeverity;
} {
  const text = `${title} ${summary}`.toLowerCase();
  if (/tropical cyclone|typhoon|super typhoon|tropical storm|tropical depression|signal no\.|tcws/.test(text)) {
    const sev: WeatherSeverity = /super typhoon|signal no\.\s*[45]/.test(text)
      ? "emergency"
      : /typhoon|signal no\.\s*[23]/.test(text)
        ? "warning"
        : "watch";
    return { type: "tropical_cyclone", severity: sev };
  }
  if (/heavy rainfall|red rainfall|orange rainfall|yellow rainfall|rainfall warning/.test(text)) {
    const sev: WeatherSeverity = /red rainfall/.test(text)
      ? "emergency"
      : /orange rainfall|heavy rainfall warning/.test(text)
        ? "warning"
        : "advisory";
    return { type: "heavy_rainfall", severity: sev };
  }
  if (/thunderstorm/.test(text)) {
    return {
      type: "thunderstorm",
      severity: /warning|severe/.test(text) ? "warning" : "advisory"
    };
  }
  if (/gale|strong wind/.test(text)) {
    return { type: "gale_wind", severity: "warning" };
  }
  if (/flood|lahar|dam/.test(text)) {
    return {
      type: "flood",
      severity: /warning|critical/.test(text) ? "warning" : "advisory"
    };
  }
  return { type: "weather_advisory", severity: "advisory" };
}

/**
 * Pure parser for DOST-PAGASA CAP Atom/RSS XML feeds (https://publicalert.pagasa.dost.gov.ph/feeds/).
 * Strictly extracts real published items — never invents alerts on empty or malformed XML.
 */
export function parsePagasaAtomFeedXml(xmlText: string, nowMs = Date.now()): OfficialWeatherAlert[] {
  if (typeof xmlText !== "string" || !xmlText.trim()) return [];
  const entryBlocks = xmlText.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  const itemBlocks = entryBlocks.length ? entryBlocks : xmlText.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  if (!itemBlocks.length) return [];

  const alerts: OfficialWeatherAlert[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < Math.min(itemBlocks.length, 40); i++) {
    const block = itemBlocks[i];
    const headline = readXmlTag(block, "title");
    if (!headline) continue;
    const summary =
      readXmlTag(block, "summary") ||
      readXmlTag(block, "description") ||
      readXmlTag(block, "content") ||
      headline;
    const rawId = readXmlTag(block, "id") || readXmlTag(block, "guid") || `pagasa_${i}_${headline.slice(0, 24)}`;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    const issuedIso =
      readXmlTag(block, "updated") ||
      readXmlTag(block, "published") ||
      readXmlTag(block, "pubDate") ||
      readXmlTag(block, "cap:sent") ||
      null;
    const expiresIso = readXmlTag(block, "cap:expires") || readXmlTag(block, "expires") || null;
    const issuedMs = parseIsoTimeMs(issuedIso, false);
    const expiresMs = parseIsoTimeMs(expiresIso, false);
    if (expiresMs !== null && expiresMs < nowMs) continue;

    const areaDesc = readXmlTag(block, "cap:areaDesc") || readXmlTag(block, "areaDesc");
    const combinedLower = `${headline} ${summary} ${areaDesc}`.toLowerCase();
    const matchedKeywords = MARINDUQUE_KEYWORDS.filter((kw) => combinedLower.includes(kw));
    const affectsMarinduque =
      matchedKeywords.some((k) => k !== "philippine area of responsibility") ||
      (/tropical cyclone|typhoon|super typhoon/.test(combinedLower) &&
        combinedLower.includes("luzon"));

    const affectedAreas = areaDesc
      ? areaDesc
          .split(/[;,]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8)
      : matchedKeywords.length
        ? matchedKeywords.map((k) =>
            k === "mimaropa"
              ? "MIMAROPA"
              : k.replace(/\b\w/g, (ch) => ch.toUpperCase())
          )
        : ["Philippines (see official bulletin)"];

    const link = readXmlLinkHref(block);
    const safeLink = /^https:\/\//i.test(link) ? link : PAGASA_OFFICIAL_URLS.capPortal;
    const { type, severity } = classifyPagasaAlert(headline, summary);

    alerts.push({
      id: rawId,
      source: "DOST-PAGASA",
      authority: "DOST-PAGASA (WMO #608)",
      type,
      severity,
      headline: headline.slice(0, 180),
      description: summary.slice(0, 420),
      affectedAreas,
      affectsMarinduque,
      issuedAtIso: issuedIso,
      issuedAtMs: issuedMs,
      expiresAtIso: expiresIso,
      link: safeLink,
      dataKind: "official_advisory"
    });
  }

  // Sort Marinduque-relevant alerts first, then newest first
  alerts.sort((a, b) => {
    if (a.affectsMarinduque !== b.affectsMarinduque) return a.affectsMarinduque ? -1 : 1;
    return (b.issuedAtMs ?? 0) - (a.issuedAtMs ?? 0);
  });
  return alerts;
}

/**
 * Picks the forecast hour closest to targetMs (within 90 minutes).
 */
export function pickForecastForTimestamp(
  hourly: HourlyForecastPoint[],
  targetMs: number
): HourlyForecastPoint | null {
  if (!hourly.length || !Number.isFinite(targetMs)) return null;
  let best: HourlyForecastPoint | null = null;
  let bestDiff = Infinity;
  for (const hp of hourly) {
    const diff = Math.abs(hp.timeMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = hp;
    }
  }
  return bestDiff <= 90 * 60 * 1000 ? best : hourly[0] ?? null;
}

/**
 * Builds Weather-Aware Navigation advisories strictly from real weather data & verified PAGASA alerts.
 * Never claims roads are flooded/blocked without verified road-condition information.
 */
export function buildRouteWeatherReport(params: {
  routeKey: string;
  etaMinutes: number;
  origin: RouteWeatherSample | null;
  intermediates: RouteWeatherSample[];
  destination: RouteWeatherSample | null;
  officialAlerts: OfficialWeatherAlert[];
  nowMs?: number;
  isLoading?: boolean;
  error?: string | null;
}): RouteWeatherReport {
  const nowMs = params.nowMs ?? Date.now();
  const samples = [params.origin, ...params.intermediates, params.destination].filter(
    (s): s is RouteWeatherSample => Boolean(s)
  );

  let maxRainProb: number | null = null;
  let maxPrecipMm: number | null = null;
  let maxWindKmh: number | null = null;
  let minVisibilityM: number | null = null;
  let hasThunderstorm = false;
  let hasHeavyRain = false;
  let destRainExpected = false;
  let lastDataUpdateMs: number | null = null;

  for (const s of samples) {
    if (s.fetchedAtMs !== null) {
      lastDataUpdateMs =
        lastDataUpdateMs === null ? s.fetchedAtMs : Math.max(lastDataUpdateMs, s.fetchedAtMs);
    }
    const probVals = [
      s.current?.precipitationProbabilityPct,
      s.etaForecast?.precipitationProbabilityPct
    ].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    for (const p of probVals) maxRainProb = maxRainProb === null ? p : Math.max(maxRainProb, p);

    const precipVals = [s.current?.precipitationMm, s.etaForecast?.precipitationMm].filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v)
    );
    for (const mm of precipVals) maxPrecipMm = maxPrecipMm === null ? mm : Math.max(maxPrecipMm, mm);

    const windVals = [
      s.current?.windSpeedKmh,
      s.current?.windGustsKmh,
      s.etaForecast?.windSpeedKmh
    ].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    for (const w of windVals) maxWindKmh = maxWindKmh === null ? w : Math.max(maxWindKmh, w);

    const visVals = [s.current?.visibilityMeters, s.etaForecast?.visibilityMeters].filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v)
    );
    for (const v of visVals) minVisibilityM = minVisibilityM === null ? v : Math.min(minVisibilityM, v);

    if (s.current?.category === "thunderstorm" || s.etaForecast?.category === "thunderstorm") {
      hasThunderstorm = true;
    }
    if (
      s.current?.category === "heavy_rain" ||
      s.etaForecast?.category === "heavy_rain" ||
      (s.current?.precipitationMm ?? 0) >= 7.5 ||
      (s.etaForecast?.precipitationMm ?? 0) >= 7.5
    ) {
      hasHeavyRain = true;
    }
    if (s.role === "destination") {
      const dProb = s.etaForecast?.precipitationProbabilityPct ?? s.current?.precipitationProbabilityPct ?? 0;
      const dMm = s.etaForecast?.precipitationMm ?? s.current?.precipitationMm ?? 0;
      if (
        dProb >= 55 ||
        dMm >= 0.6 ||
        (s.etaForecast && isRainCategory(s.etaForecast.category)) ||
        (s.current && isRainCategory(s.current.category))
      ) {
        destRainExpected = true;
      }
    }
  }

  const routeMunis = new Set(
    samples
      .map((s) => s.municipality?.toLowerCase())
      .filter((x): x is string => Boolean(x))
  );
  const matchingOfficialAlerts = (params.officialAlerts || []).filter((al) => {
    if (!al.affectsMarinduque) return false;
    if (routeMunis.size === 0) return true;
    const text = `${al.headline} ${al.description} ${al.affectedAreas.join(" ")}`.toLowerCase();
    if (text.includes("marinduque") || text.includes("mimaropa") || text.includes("luzon")) return true;
    for (const m of routeMunis) {
      if (text.includes(m)) return true;
    }
    return false;
  });

  const advisories: RouteWeatherAdvisory[] = [];
  const safetyTipsEn: string[] = [];
  const safetyTipsFil: string[] = [];

  for (const al of matchingOfficialAlerts.slice(0, 2)) {
    advisories.push({
      id: `official_${al.id}`,
      severity: al.severity,
      titleEn: `Official DOST-PAGASA Alert: ${al.headline}`,
      titleFil: `Opisyal na Abiso ng DOST-PAGASA: ${al.headline}`,
      detailEn: al.description.slice(0, 180),
      detailFil: al.description.slice(0, 180),
      basis: "official_advisory"
    });
  }

  if (hasThunderstorm) {
    advisories.push({
      id: "adv_tstorm",
      severity: "warning",
      titleEn: "Thunderstorm detected along your route",
      titleFil: "May pagkulog at pagkidlat sa iyong ruta",
      detailEn: "Model/forecast indicates thunderstorm activity during the trip window.",
      detailFil: "May inaasahang pagkulog at pagkidlat sa oras ng iyong biyahe.",
      basis: "forecast"
    });
    safetyTipsEn.push("During thunderstorms, avoid exposed waiting areas, tall trees, and open coastal piers.");
    safetyTipsFil.push("Kapag may kulog at kidlat, iwasan ang bukas na hintayan, matataas na puno, at baybayin.");
  }

  if (hasHeavyRain) {
    advisories.push({
      id: "adv_heavy_rain",
      severity: "warning",
      titleEn: `Heavy rainfall forecast (${maxPrecipMm !== null ? `${maxPrecipMm.toFixed(1)} mm` : "elevated"})`,
      titleFil: `Malakas na pag-ulan ang inaasahan (${maxPrecipMm !== null ? `${maxPrecipMm.toFixed(1)} mm` : "mataas"})`,
      detailEn: "Allow extra travel time and bring waterproof gear. Road conditions are not independently sensed.",
      detailFil: "Maglaan ng dagdag na oras at magdala ng kapote o payong. Hindi direktang nasusuri ang aktwal na kondisyon ng kalsada.",
      basis: "forecast"
    });
    safetyTipsEn.push("Exercise caution during heavy rainfall, especially on sloped or coastal highway stretches.");
    safetyTipsFil.push("Mag-ingat sa malakas na ulan, lalo na sa matatarik o baybaying bahagi ng kalsada.");
  } else if (destRainExpected && params.destination) {
    const destProb =
      params.destination.etaForecast?.precipitationProbabilityPct ??
      params.destination.current?.precipitationProbabilityPct;
    advisories.push({
      id: "adv_dest_rain",
      severity: "advisory",
      titleEn: `Rain expected near ${params.destination.label}`,
      titleFil: `Inaasahang uulan malapit sa ${params.destination.label}`,
      detailEn:
        destProb !== null && destProb !== undefined
          ? `Forecast rain probability near arrival is ~${Math.round(destProb)}%.`
          : "Rainfall or showers are indicated near your destination.",
      detailFil:
        destProb !== null && destProb !== undefined
          ? `Tinatayang ${Math.round(destProb)}% ang tsansa ng ulan sa iyong pagdating.`
          : "May inaasahang pag-ulan malapit sa iyong pupuntahan.",
      basis: "forecast"
    });
    safetyTipsEn.push("Carry an umbrella or rain jacket when boarding jeepneys or tricycles.");
    safetyTipsFil.push("Magdala ng payong o kapote kapag sasakay ng jeepney o tricycle.");
  } else if ((maxRainProb ?? 0) >= 50) {
    advisories.push({
      id: "adv_route_rain_prob",
      severity: "info",
      titleEn: `Moderate rain chance along route (${Math.round(maxRainProb!)}%)`,
      titleFil: `May tsansa ng ulan sa ruta (${Math.round(maxRainProb!)}%)`,
      detailEn: "Localized showers are possible during the estimated journey window.",
      detailFil: "Posible ang panandaliang pag-ulan habang nasa biyahe.",
      basis: "forecast"
    });
  }

  if (maxWindKmh !== null && maxWindKmh >= 38) {
    const severeWind = maxWindKmh >= 55;
    advisories.push({
      id: "adv_wind",
      severity: severeWind ? "warning" : "advisory",
      titleEn: `Strong wind conditions (${Math.round(maxWindKmh)} km/h)`,
      titleFil: `Malakas na hangin (${Math.round(maxWindKmh)} km/h)`,
      detailEn: "Elevated wind speeds or gusts reported along part of the route.",
      detailFil: "May malakas na bugso ng hangin sa bahagi ng iyong ruta.",
      basis: "current_model"
    });
    safetyTipsEn.push("Use caution along exposed coastal roads, tricycles, and port approaches; confirm ferry trips with port authorities.");
    safetyTipsFil.push("Mag-ingat sa baybaying kalsada, pagsakay ng tricycle, at pantalan; kumpirmahin ang biyahe ng ferry sa awtoridad.");
  }

  if (minVisibilityM !== null && minVisibilityM <= 3000) {
    advisories.push({
      id: "adv_visibility",
      severity: minVisibilityM <= 1000 ? "warning" : "advisory",
      titleEn: `Reduced visibility (~${(minVisibilityM / 1000).toFixed(1)} km)`,
      titleFil: `Mababang visibility (~${(minVisibilityM / 1000).toFixed(1)} km)`,
      detailEn: "Weather conditions (rain, mist, or fog) may reduce visibility along the route.",
      detailFil: "Maaaring maging malabo ang tanaw sa kalsada dahil sa ulan o hamog.",
      basis: "forecast"
    });
    safetyTipsEn.push("Drivers and riders should slow down, use headlights, and maintain safe following distance.");
    safetyTipsFil.push("Bagalan ang takbo, buksan ang ilaw, at panatilihin ang ligtas na distansya sa ibang sasakyan.");
  }

  return {
    routeKey: params.routeKey,
    computedAtMs: nowMs,
    etaMinutes: Math.max(0, Math.round(params.etaMinutes || 0)),
    origin: params.origin,
    intermediates: params.intermediates,
    destination: params.destination,
    maxRainProbPct: maxRainProb,
    maxPrecipMm,
    maxWindKmh,
    minVisibilityM,
    hasThunderstorm,
    matchingOfficialAlerts,
    advisories,
    safetyTipsEn,
    safetyTipsFil,
    uncertaintyNoteEn:
      "Forecasts use Open-Meteo numerical models and cannot detect localized road flooding or blockages. Routes are not auto-rerouted for weather.",
    uncertaintyNoteFil:
      "Ang forecast ay mula sa Open-Meteo model at hindi awtomatikong nakakakita ng baha o harang sa kalsada. Hindi awtomatikong binabago ang ruta.",
    lastDataUpdateMs,
    isLoading: Boolean(params.isLoading),
    error: params.error ?? null
  };
}

/**
 * Generates deduplicated, strictly data-backed weather notifications.
 * Never fabricates emergency alerts.
 */
export function evaluateWeatherNotifications(params: {
  prevBundles: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  nextBundles: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  officialAlerts: OfficialWeatherAlert[];
  prefs: WeatherNotificationPrefs;
  existingDedupeKeys: Set<string>;
  nowMs?: number;
}): WeatherNotificationItem[] {
  const { prevBundles, nextBundles, officialAlerts, prefs, existingDedupeKeys } = params;
  if (!prefs.enabled) return [];
  const nowMs = params.nowMs ?? Date.now();
  const hourBucket = Math.floor(nowMs / (60 * 60 * 1000)); // At most once per 1h per municipality/kind
  const out: WeatherNotificationItem[] = [];

  const pushIfNew = (item: Omit<WeatherNotificationItem, "id" | "createdAtMs" | "read">) => {
    if (existingDedupeKeys.has(item.dedupeKey)) return;
    if (out.some((x) => x.dedupeKey === item.dedupeKey)) return;
    out.push({
      ...item,
      id: `wn_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
      createdAtMs: nowMs,
      read: false
    });
  };

  // Official DOST-PAGASA alerts (never fabricated)
  if (prefs.cycloneAlert) {
    for (const al of officialAlerts) {
      if (!al.affectsMarinduque) continue;
      if (al.type !== "tropical_cyclone" && al.severity !== "warning" && al.severity !== "emergency") {
        continue;
      }
      pushIfNew({
        dedupeKey: `pagasa:${al.id}`,
        kind: al.type === "tropical_cyclone" ? "tropical_cyclone" : al.type === "thunderstorm" ? "thunderstorm" : "heavy_rain",
        severity: al.severity,
        municipality: "Marinduque",
        title: al.headline,
        message: al.description.slice(0, 160),
        authority: al.authority,
        issuedAtIso: al.issuedAtIso
      });
    }
  }

  for (const muni of prefs.monitoredMunicipalities) {
    const next = nextBundles[muni];
    const cur = next?.current;
    if (!next || !cur) continue;
    const prev = prevBundles[muni]?.current ?? null;

    if (prefs.thunderstormAlert && cur.category === "thunderstorm") {
      pushIfNew({
        dedupeKey: `tstorm:${muni}:${hourBucket}`,
        kind: "thunderstorm",
        severity: "warning",
        municipality: muni,
        title: `Thunderstorm indicated in ${muni}`,
        message: `${cur.conditionEn} · ${cur.temperatureC !== null ? `${Math.round(cur.temperatureC)}°C` : ""} · Open-Meteo model.`,
        authority: "Open-Meteo (Model-derived)",
        issuedAtIso: cur.observationTimeIso
      });
    } else if (prefs.heavyRainAlert && (cur.category === "heavy_rain" || (cur.precipitationMm ?? 0) >= 7.5)) {
      pushIfNew({
        dedupeKey: `heavyrain:${muni}:${hourBucket}`,
        kind: "heavy_rain",
        severity: "warning",
        municipality: muni,
        title: `Heavy rainfall in ${muni}`,
        message: `${cur.precipitationMm !== null ? `${cur.precipitationMm.toFixed(1)} mm` : cur.conditionEn} reported for ${muni}.`,
        authority: "Open-Meteo (Model-derived)",
        issuedAtIso: cur.observationTimeIso
      });
    } else if (prefs.rainAlert) {
      const next3h = next.hourly.filter((h) => h.timeMs >= nowMs && h.timeMs <= nowMs + 3 * 3600 * 1000);
      const peakProb = next3h.reduce((m, h) => Math.max(m, h.precipitationProbabilityPct ?? 0), cur.precipitationProbabilityPct ?? 0);
      if (isRainCategory(cur.category) || peakProb >= 70) {
        pushIfNew({
          dedupeKey: `rain:${muni}:${Math.floor(hourBucket / 2)}`,
          kind: "rain_expected",
          severity: "advisory",
          municipality: muni,
          title: isRainCategory(cur.category) ? `Rain reported in ${muni}` : `Rain expected in ${muni}`,
          message: `${cur.conditionEn} · Peak rain probability ${Math.round(peakProb)}% over next 3 hrs.`,
          authority: "Open-Meteo Forecast",
          issuedAtIso: cur.observationTimeIso
        });
      }
    }

    if (prefs.strongWindAlert && Math.max(cur.windSpeedKmh ?? 0, cur.windGustsKmh ?? 0) >= 42) {
      const spd = Math.round(Math.max(cur.windSpeedKmh ?? 0, cur.windGustsKmh ?? 0));
      pushIfNew({
        dedupeKey: `wind:${muni}:${Math.floor(hourBucket / 2)}`,
        kind: "strong_wind",
        severity: spd >= 58 ? "warning" : "advisory",
        municipality: muni,
        title: `Strong wind advisory in ${muni}`,
        message: `Wind/gusts near ${spd} km/h (${cur.windCompass || "variable"}).`,
        authority: "Open-Meteo (Model-derived)",
        issuedAtIso: cur.observationTimeIso
      });
    }

    if (prefs.significantChangeAlert && prev) {
      const becameRainy = !isRainCategory(prev.category) && isRainCategory(cur.category);
      const tempJump =
        prev.temperatureC !== null &&
        cur.temperatureC !== null &&
        Math.abs(cur.temperatureC - prev.temperatureC) >= 4;
      if (becameRainy || tempJump) {
        pushIfNew({
          dedupeKey: `change:${muni}:${cur.category}:${hourBucket}`,
          kind: "significant_change",
          severity: "info",
          municipality: muni,
          title: `Weather changed in ${muni}`,
          message: becameRainy
            ? `Shifted from ${prev.conditionEn} to ${cur.conditionEn}.`
            : `Temperature shifted from ${Math.round(prev.temperatureC!)}°C to ${Math.round(cur.temperatureC!)}°C.`,
          authority: "Open-Meteo (Model-derived)",
          issuedAtIso: cur.observationTimeIso
        });
      }
    }
  }

  return out;
}

export function formatManilaTime(isoOrMs: string | number | null | undefined, includeDate = false): string {
  if (isoOrMs === null || isoOrMs === undefined) return "Unavailable";
  const ms = typeof isoOrMs === "number" ? isoOrMs : parseIsoTimeMs(isoOrMs);
  if (ms === null || !Number.isFinite(ms)) return "Unavailable";
  try {
    return new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      ...(includeDate ? { month: "short", day: "numeric" } : {}),
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
}

export function formatRelativeAge(fetchedAtMs: number | null | undefined, nowMs = Date.now()): string {
  if (!fetchedAtMs || !Number.isFinite(fetchedAtMs)) return "Never updated";
  const diffSec = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));
  if (diffSec < 45) return "Just now";
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m ago` : `${hrs}h ago`;
}
