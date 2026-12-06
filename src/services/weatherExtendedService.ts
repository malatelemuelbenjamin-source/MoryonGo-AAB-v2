import type {
  AirQualityBundle,
  HistoricalClimateBundle,
  MarineWeatherBundle,
  MunicipalityName,
  TropicalCycloneItem,
  WeatherApiLogEntry
} from "../types/weather";
import {
  MARINDUQUE_COASTAL_ZONES,
  parseNasaEonetStormsResponse,
  parseOpenMeteoAirQualityResponse,
  parseOpenMeteoArchiveResponse,
  parseOpenMeteoMarineResponse
} from "./weatherAnalytics";
import { MARINDUQUE_MUNICIPALITY_COORDS, validateWeatherCoord } from "./weatherValidation";

export const OPEN_METEO_MARINE_ENDPOINT = "https://marine-api.open-meteo.com/v1/marine";
export const OPEN_METEO_AIR_QUALITY_ENDPOINT = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const OPEN_METEO_ARCHIVE_ENDPOINT = "https://archive-api.open-meteo.com/v1/archive";
export const NASA_EONET_STORMS_ENDPOINT =
  "https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=open&limit=20";
export const NASA_GIBS_SATELLITE_ENDPOINT =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared";

export const EXTENDED_CACHE_TTL_MS = {
  marine: 30 * 60_000, // 30 minutes
  airQuality: 20 * 60_000, // 20 minutes
  archive: 6 * 3600_000, // 6 hours (ERA5 reanalysis updates daily)
  cyclones: 15 * 60_000 // 15 minutes
} as const;

const inFlight = new Map<string, Promise<unknown>>();
const airCache = new Map<string, AirQualityBundle>();
const archiveCache = new Map<string, HistoricalClimateBundle>();
let marineCache: { fetchedAtMs: number; bundles: Partial<Record<MunicipalityName, MarineWeatherBundle>> } | null = null;
let cycloneCache: { fetchedAtMs: number; storms: TropicalCycloneItem[] } | null = null;

function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const cur = inFlight.get(key) as Promise<T> | undefined;
  if (cur) return cur;
  const p = fn().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, p);
  return p;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 11_000): Promise<Response> {
  const ctrl = new AbortController();
  const id = globalThis.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "GET",
      signal: ctrl.signal,
      headers: { Accept: "application/json" }
    });
  } finally {
    globalThis.clearTimeout(id);
  }
}

function logEntry(
  provider: WeatherApiLogEntry["provider"],
  endpoint: string,
  ok: boolean,
  statusCode: number | null,
  startedMs: number,
  message: string,
  cached = false
): WeatherApiLogEntry {
  return {
    id: `wlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestampMs: Date.now(),
    provider,
    endpoint,
    ok,
    statusCode,
    durationMs: Math.max(0, Date.now() - startedMs),
    message,
    cached
  };
}

/**
 * Fetches real wave, swell, period & sea surface temperature data for all 6 Marinduque
 * coastal waters in a single batched Open-Meteo Marine API request.
 */
export function fetchAllSixMarineWeather(force = false): Promise<{
  ok: boolean;
  bundles: Partial<Record<MunicipalityName, MarineWeatherBundle>>;
  fetchedAtMs: number;
  log: WeatherApiLogEntry | null;
  error: string | null;
}> {
  if (!force && marineCache && Date.now() - marineCache.fetchedAtMs < EXTENDED_CACHE_TTL_MS.marine) {
    return Promise.resolve({
      ok: true,
      bundles: marineCache.bundles,
      fetchedAtMs: marineCache.fetchedAtMs,
      log: null,
      error: null
    });
  }

  return dedupe("om_marine:six", async () => {
    const startedMs = Date.now();
    const lats = MARINDUQUE_COASTAL_ZONES.map((z) => z.lat.toFixed(4)).join(",");
    const lngs = MARINDUQUE_COASTAL_ZONES.map((z) => z.lng.toFixed(4)).join(",");
    const url =
      `${OPEN_METEO_MARINE_ENDPOINT}?latitude=${encodeURIComponent(lats)}` +
      `&longitude=${encodeURIComponent(lngs)}` +
      `&current=wave_height,wave_direction,wave_period,wind_wave_height,swell_wave_height,sea_surface_temperature` +
      `&hourly=wave_height,wave_period,wave_direction` +
      `&daily=wave_height_max,wave_direction_dominant,wave_period_max` +
      `&forecast_days=3&timezone=${encodeURIComponent("Asia/Manila")}`;

    try {
      const res = await fetchJsonWithTimeout(url, 12_000);
      if (!res.ok) {
        const msg = `Open-Meteo Marine HTTP ${res.status}`;
        return {
          ok: false,
          bundles: marineCache?.bundles ?? {},
          fetchedAtMs: marineCache?.fetchedAtMs ?? Date.now(),
          log: logEntry("Open-Meteo Marine", OPEN_METEO_MARINE_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json: unknown = await res.json();
      const arr = Array.isArray(json) ? json : [json];
      const fetchedAtMs = Date.now();
      const bundles: Partial<Record<MunicipalityName, MarineWeatherBundle>> = {};
      for (let i = 0; i < MARINDUQUE_COASTAL_ZONES.length; i++) {
        const zone = MARINDUQUE_COASTAL_ZONES[i];
        const parsed = parseOpenMeteoMarineResponse(arr[i], {
          municipality: zone.municipality,
          coastalZone: zone.zone,
          requestedLat: zone.lat,
          requestedLng: zone.lng,
          fetchedAtMs
        });
        if (parsed) bundles[zone.municipality] = parsed;
      }
      const count = Object.keys(bundles).length;
      if (count > 0) marineCache = { fetchedAtMs, bundles };
      return {
        ok: count > 0,
        bundles,
        fetchedAtMs,
        log: logEntry(
          "Open-Meteo Marine",
          OPEN_METEO_MARINE_ENDPOINT,
          count > 0,
          res.status,
          startedMs,
          `Loaded ${count}/6 Marinduque coastal sea grids`
        ),
        error: count > 0 ? null : "Marine wave grids returned no valid data"
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Marine API request timed out"
          : "Network error reaching Open-Meteo Marine API";
      return {
        ok: false,
        bundles: marineCache?.bundles ?? {},
        fetchedAtMs: marineCache?.fetchedAtMs ?? Date.now(),
        log: logEntry("Open-Meteo Marine", OPEN_METEO_MARINE_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}

/**
 * Fetches real UV index, clear-sky UV, US AQI, PM2.5 & PM10 for any coordinate.
 */
export function fetchPointAirQuality(
  lat: number,
  lng: number,
  label: string,
  force = false
): Promise<{
  ok: boolean;
  bundle: AirQualityBundle | null;
  log: WeatherApiLogEntry | null;
  error: string | null;
}> {
  const valid = validateWeatherCoord(lat, lng);
  if (!valid.valid || valid.lat === null || valid.lng === null) {
    return Promise.resolve({ ok: false, bundle: null, log: null, error: "Invalid coordinates" });
  }
  const key = `aq:${valid.lat.toFixed(2)},${valid.lng.toFixed(2)}`;
  const cached = airCache.get(key);
  if (!force && cached && Date.now() - cached.fetchedAtMs < EXTENDED_CACHE_TTL_MS.airQuality) {
    return Promise.resolve({ ok: true, bundle: { ...cached, label }, log: null, error: null });
  }

  return dedupe(`om_aq:${key}`, async () => {
    const startedMs = Date.now();
    const url =
      `${OPEN_METEO_AIR_QUALITY_ENDPOINT}?latitude=${valid.lat!.toFixed(4)}` +
      `&longitude=${valid.lng!.toFixed(4)}` +
      `&current=us_aqi,pm10,pm2_5,uv_index,uv_index_clear_sky` +
      `&hourly=uv_index,us_aqi` +
      `&forecast_days=2&timezone=${encodeURIComponent("Asia/Manila")}`;
    try {
      const res = await fetchJsonWithTimeout(url, 10_000);
      if (!res.ok) {
        const msg = `Open-Meteo Air Quality HTTP ${res.status}`;
        return {
          ok: false,
          bundle: cached ?? null,
          log: logEntry("Open-Meteo Air Quality", OPEN_METEO_AIR_QUALITY_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json: unknown = await res.json();
      const parsed = parseOpenMeteoAirQualityResponse(json, {
        label,
        lat: valid.lat!,
        lng: valid.lng!,
        fetchedAtMs: Date.now()
      });
      if (parsed) {
        airCache.set(key, parsed);
        if (airCache.size > 20) {
          const oldest = airCache.keys().next().value;
          if (oldest) airCache.delete(oldest);
        }
      }
      return {
        ok: Boolean(parsed),
        bundle: parsed ?? cached ?? null,
        log: logEntry(
          "Open-Meteo Air Quality",
          OPEN_METEO_AIR_QUALITY_ENDPOINT,
          Boolean(parsed),
          res.status,
          startedMs,
          parsed ? `Loaded UV & AQI for ${label}` : "Empty Air Quality response"
        ),
        error: parsed ? null : "Air quality payload unavailable"
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Air quality request timed out"
          : "Network error reaching Open-Meteo Air Quality API";
      return {
        ok: false,
        bundle: cached ?? null,
        log: logEntry("Open-Meteo Air Quality", OPEN_METEO_AIR_QUALITY_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}

/**
 * Fetches 24 months of Open-Meteo ERA5 Historical Reanalysis daily records for a municipality
 * so users can compare monthly temperature & rainfall across the latest 12 months vs prior year.
 */
export function fetchMunicipalityHistoricalClimate(
  municipality: MunicipalityName,
  force = false
): Promise<{
  ok: boolean;
  bundle: HistoricalClimateBundle | null;
  log: WeatherApiLogEntry | null;
  error: string | null;
}> {
  const def = MARINDUQUE_MUNICIPALITY_COORDS.find((m) => m.name === municipality);
  if (!def) {
    return Promise.resolve({ ok: false, bundle: null, log: null, error: "Unknown municipality" });
  }
  const cached = archiveCache.get(municipality);
  if (!force && cached && Date.now() - cached.fetchedAtMs < EXTENDED_CACHE_TTL_MS.archive) {
    return Promise.resolve({ ok: true, bundle: cached, log: null, error: null });
  }

  return dedupe(`om_arch:${municipality}`, async () => {
    const startedMs = Date.now();
    // ERA5 archive has ~5-day publication lag; end 6 days prior to today for complete months/records
    const endDt = new Date(Date.now() - 6 * 86_400_000);
    const startDt = new Date(Date.UTC(endDt.getUTCFullYear() - 2, endDt.getUTCMonth(), 1));
    const startDate = startDt.toISOString().slice(0, 10);
    const endDate = endDt.toISOString().slice(0, 10);

    const url =
      `${OPEN_METEO_ARCHIVE_ENDPOINT}?latitude=${def.lat.toFixed(4)}` +
      `&longitude=${def.lng.toFixed(4)}` +
      `&start_date=${startDate}&end_date=${endDate}` +
      `&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum` +
      `&timezone=${encodeURIComponent("Asia/Manila")}`;

    try {
      const res = await fetchJsonWithTimeout(url, 14_000);
      if (!res.ok) {
        const msg = `Open-Meteo Archive HTTP ${res.status}`;
        return {
          ok: false,
          bundle: cached ?? null,
          log: logEntry("Open-Meteo Archive", OPEN_METEO_ARCHIVE_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json: unknown = await res.json();
      const parsed = parseOpenMeteoArchiveResponse(json, {
        municipality: def.name,
        lat: def.lat,
        lng: def.lng,
        startDate,
        endDate,
        fetchedAtMs: Date.now()
      });
      if (parsed) archiveCache.set(municipality, parsed);
      return {
        ok: Boolean(parsed),
        bundle: parsed ?? cached ?? null,
        log: logEntry(
          "Open-Meteo Archive",
          OPEN_METEO_ARCHIVE_ENDPOINT,
          Boolean(parsed),
          res.status,
          startedMs,
          parsed
            ? `Loaded ${parsed.monthly.length} months ERA5 reanalysis for ${def.name}`
            : "No historical ERA5 records returned"
        ),
        error: parsed ? null : "Historical reanalysis data unavailable"
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Historical archive request timed out"
          : "Network error reaching Open-Meteo Archive API";
      return {
        ok: false,
        bundle: cached ?? null,
        log: logEntry("Open-Meteo Archive", OPEN_METEO_ARCHIVE_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}

/**
 * Fetches verified active global tropical cyclones / severe storm tracks from NASA EONET v3
 * (supplementing DOST-PAGASA official Philippine Area of Responsibility advisories).
 */
export function fetchActiveTropicalCyclones(force = false): Promise<{
  ok: boolean;
  storms: TropicalCycloneItem[];
  fetchedAtMs: number;
  log: WeatherApiLogEntry | null;
  error: string | null;
}> {
  if (!force && cycloneCache && Date.now() - cycloneCache.fetchedAtMs < EXTENDED_CACHE_TTL_MS.cyclones) {
    return Promise.resolve({
      ok: true,
      storms: cycloneCache.storms,
      fetchedAtMs: cycloneCache.fetchedAtMs,
      log: null,
      error: null
    });
  }

  return dedupe("nasa_eonet:storms", async () => {
    const startedMs = Date.now();
    try {
      const res = await fetchJsonWithTimeout(NASA_EONET_STORMS_ENDPOINT, 11_000);
      if (!res.ok) {
        const msg = `NASA EONET HTTP ${res.status}`;
        return {
          ok: false,
          storms: cycloneCache?.storms ?? [],
          fetchedAtMs: cycloneCache?.fetchedAtMs ?? Date.now(),
          log: logEntry("NASA EONET", NASA_EONET_STORMS_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json: unknown = await res.json();
      const storms = parseNasaEonetStormsResponse(json);
      const fetchedAtMs = Date.now();
      cycloneCache = { fetchedAtMs, storms };
      const parCount = storms.filter((s) => s.inPar).length;
      return {
        ok: true,
        storms,
        fetchedAtMs,
        log: logEntry(
          "NASA EONET",
          NASA_EONET_STORMS_ENDPOINT,
          true,
          res.status,
          startedMs,
          `Loaded ${storms.length} active storm(s) (${parCount} inside PAR)`
        ),
        error: null
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "NASA EONET storm feed timed out"
          : "Network error reaching NASA EONET";
      return {
        ok: false,
        storms: cycloneCache?.storms ?? [],
        fetchedAtMs: cycloneCache?.fetchedAtMs ?? Date.now(),
        log: logEntry("NASA EONET", NASA_EONET_STORMS_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}
