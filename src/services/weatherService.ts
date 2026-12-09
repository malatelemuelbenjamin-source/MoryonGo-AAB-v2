import type { WeatherState } from "../types/moryon";
import type {
  LocationWeatherBundle,
  MunicipalityName,
  OfficialWeatherAlert,
  RainViewerRadarFrame,
  WeatherApiLogEntry
} from "../types/weather";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  PAGASA_OFFICIAL_URLS,
  WEATHER_CACHE_POLICY,
  findNearestMunicipalityDef,
  parseOpenMeteoLocationResponse,
  parsePagasaAtomFeedXml,
  validateWeatherCoord
} from "./weatherValidation";

export const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
export const RAINVIEWER_ENDPOINT = "https://api.rainviewer.com/public/weather-maps.json";

const CURRENT_FIELDS = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "rain",
  "showers",
  "weather_code",
  "cloud_cover",
  "pressure_msl",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m"
].join(",");

const HOURLY_FIELDS = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "precipitation_probability",
  "precipitation",
  "rain",
  "weather_code",
  "cloud_cover",
  "visibility",
  "wind_speed_10m",
  "wind_direction_10m",
  "is_day"
].join(",");

const DAILY_FIELDS = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "sunrise",
  "sunset",
  "uv_index_max",
  "precipitation_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max",
  "wind_direction_10m_dominant"
].join(",");

export function buildOpenMeteoUrl(lats: number[], lngs: number[]): string {
  const latStr = lats.map((v) => v.toFixed(4)).join(",");
  const lngStr = lngs.map((v) => v.toFixed(4)).join(",");
  return (
    `${OPEN_METEO_ENDPOINT}?latitude=${encodeURIComponent(latStr)}` +
    `&longitude=${encodeURIComponent(lngStr)}` +
    `&current=${CURRENT_FIELDS}` +
    `&hourly=${HOURLY_FIELDS}` +
    `&daily=${DAILY_FIELDS}` +
    `&timezone=${encodeURIComponent("Asia/Manila")}` +
    `&forecast_days=7` +
    `&past_hours=12` +
    `&forecast_hours=36`
  );
}

async function fetchWithTimeout(url: string, timeoutMs = 10_000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "GET",
      signal: ctrl.signal,
      headers: { Accept: "application/json, application/atom+xml, application/xml, text/xml;q=0.9" }
    });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function makeLog(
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

// In-flight deduplication to avoid duplicate concurrent network calls
const inFlightRequests = new Map<string, Promise<unknown>>();
const pointMemoryCache = new Map<string, LocationWeatherBundle>();

function dedupe<T>(key: string, runner: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const p = runner().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, p);
  return p;
}

export interface SixMunicipalityFetchResult {
  ok: boolean;
  bundles: Partial<Record<MunicipalityName, LocationWeatherBundle>>;
  fetchedAtMs: number;
  log: WeatherApiLogEntry;
  error: string | null;
}

/**
 * Fetches real, independent weather data for all 6 Marinduque municipalities
 * in a single batched Open-Meteo request (respects rate limits & saves mobile battery).
 */
export function fetchAllSixMunicipalitiesWeather(): Promise<SixMunicipalityFetchResult> {
  return dedupe("open_meteo:all_six", async () => {
    const startedMs = Date.now();
    const lats = MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.lat);
    const lngs = MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.lng);
    const url = buildOpenMeteoUrl(lats, lngs);

    try {
      const res = await fetchWithTimeout(url, 12_000);
      if (!res.ok) {
        const msg = `Open-Meteo HTTP ${res.status}`;
        return {
          ok: false,
          bundles: {},
          fetchedAtMs: Date.now(),
          log: makeLog("Open-Meteo", OPEN_METEO_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json: unknown = await res.json();
      const list = Array.isArray(json) ? json : [json];
      const fetchedAtMs = Date.now();
      const bundles: Partial<Record<MunicipalityName, LocationWeatherBundle>> = {};

      for (let i = 0; i < MARINDUQUE_MUNICIPALITY_COORDS.length; i++) {
        const muni = MARINDUQUE_MUNICIPALITY_COORDS[i];
        const item = list[i];
        if (!item) continue;
        const parsed = parseOpenMeteoLocationResponse(item, {
          id: `muni_${muni.name.toLowerCase().replace(/\s+/g, "_")}`,
          label: `${muni.name}, Marinduque`,
          municipality: muni.name,
          requestedLat: muni.lat,
          requestedLng: muni.lng,
          providerEndpoint: OPEN_METEO_ENDPOINT,
          fetchedAtMs
        });
        if (parsed) {
          bundles[muni.name] = parsed;
        }
      }

      const count = Object.keys(bundles).length;
      if (count === 0) {
        const msg = "Open-Meteo returned no valid municipality weather payloads";
        return {
          ok: false,
          bundles: {},
          fetchedAtMs,
          log: makeLog("Open-Meteo", OPEN_METEO_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }

      return {
        ok: true,
        bundles,
        fetchedAtMs,
        log: makeLog(
          "Open-Meteo",
          OPEN_METEO_ENDPOINT,
          true,
          res.status,
          startedMs,
          `Updated ${count}/6 Marinduque municipalities`
        ),
        error: null
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Open-Meteo request timed out"
          : "Network error reaching Open-Meteo";
      return {
        ok: false,
        bundles: {},
        fetchedAtMs: Date.now(),
        log: makeLog("Open-Meteo", OPEN_METEO_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}

export interface PointWeatherFetchResult {
  ok: boolean;
  bundle: LocationWeatherBundle | null;
  log: WeatherApiLogEntry | null;
  error: string | null;
}

/**
 * Fetches weather for any exact latitude/longitude (device GPS, tapped map coordinate, route point).
 * Uses ~1.1 km rounded spatial caching (10 min TTL) and deduplication.
 */
export function fetchPointWeather(
  lat: number,
  lng: number,
  label: string,
  municipality?: MunicipalityName | null,
  forceRefresh = false
): Promise<PointWeatherFetchResult> {
  const valid = validateWeatherCoord(lat, lng);
  if (!valid.valid || valid.lat === null || valid.lng === null) {
    return Promise.resolve({
      ok: false,
      bundle: null,
      log: null,
      error: "Invalid weather coordinates"
    });
  }
  const cacheKey = `pt:${valid.lat.toFixed(2)},${valid.lng.toFixed(2)}`;
  const cached = pointMemoryCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAtMs < WEATHER_CACHE_POLICY.pointTtlMs) {
    return Promise.resolve({
      ok: true,
      bundle: {
        ...cached,
        label,
        municipality: municipality ?? cached.municipality,
        lat: valid.lat,
        lng: valid.lng,
        isFromCache: true
      },
      log: null,
      error: null
    });
  }

  return dedupe(`open_meteo:${cacheKey}`, async () => {
    const startedMs = Date.now();
    const url = buildOpenMeteoUrl([valid.lat!], [valid.lng!]);
    const resolvedMuni = municipality ?? findNearestMunicipalityDef(valid.lat!, valid.lng!).name;
    try {
      const res = await fetchWithTimeout(url, 10_000);
      if (!res.ok) {
        const msg = `Open-Meteo point HTTP ${res.status}`;
        return {
          ok: false,
          bundle: cached ? { ...cached, label, isFromCache: true } : null,
          log: makeLog("Open-Meteo", OPEN_METEO_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json: unknown = await res.json();
      const first = Array.isArray(json) ? json[0] : json;
      const fetchedAtMs = Date.now();
      const parsed = parseOpenMeteoLocationResponse(first, {
        id: cacheKey,
        label,
        municipality: resolvedMuni,
        requestedLat: valid.lat!,
        requestedLng: valid.lng!,
        providerEndpoint: OPEN_METEO_ENDPOINT,
        fetchedAtMs
      });
      if (!parsed) {
        const msg = "Invalid Open-Meteo point payload";
        return {
          ok: false,
          bundle: cached ? { ...cached, label, isFromCache: true } : null,
          log: makeLog("Open-Meteo", OPEN_METEO_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      pointMemoryCache.set(cacheKey, parsed);
      if (pointMemoryCache.size > 40) {
        const oldestKey = pointMemoryCache.keys().next().value;
        if (oldestKey) pointMemoryCache.delete(oldestKey);
      }
      return {
        ok: true,
        bundle: parsed,
        log: makeLog(
          "Open-Meteo",
          OPEN_METEO_ENDPOINT,
          true,
          res.status,
          startedMs,
          `Point weather loaded (${label})`
        ),
        error: null
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Open-Meteo point request timed out"
          : "Network error loading point weather";
      return {
        ok: false,
        bundle: cached ? { ...cached, label, isFromCache: true } : null,
        log: makeLog("Open-Meteo", OPEN_METEO_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}

export interface RainViewerFetchResult {
  ok: boolean;
  host: string | null;
  generatedSec: number | null;
  pastFrames: RainViewerRadarFrame[];
  fetchedAtMs: number;
  log: WeatherApiLogEntry;
  error: string | null;
}

/**
 * Fetches verified RainViewer v2 observed radar frame metadata (`radar.past` only;
 * satellite IR and nowcast were discontinued on the free tier in Jan 2026).
 */
export function fetchRainViewerRadarMetadata(): Promise<RainViewerFetchResult> {
  return dedupe("rainviewer:meta", async () => {
    const startedMs = Date.now();
    try {
      const res = await fetchWithTimeout(RAINVIEWER_ENDPOINT, 9_000);
      if (!res.ok) {
        const msg = `RainViewer HTTP ${res.status}`;
        return {
          ok: false,
          host: null,
          generatedSec: null,
          pastFrames: [],
          fetchedAtMs: Date.now(),
          log: makeLog("RainViewer", RAINVIEWER_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      const json = (await res.json()) as {
        host?: unknown;
        generated?: unknown;
        radar?: { past?: unknown[] };
      };
      const host =
        typeof json?.host === "string" && /^https:\/\/[a-z0-9.-]*rainviewer\.com$/i.test(json.host.trim())
          ? json.host.trim()
          : null;
      const generatedSec =
        typeof json?.generated === "number" && Number.isFinite(json.generated) ? json.generated : null;
      const rawPast = Array.isArray(json?.radar?.past) ? json.radar.past : [];
      const pastFrames: RainViewerRadarFrame[] = [];
      for (const item of rawPast) {
        if (!item || typeof item !== "object") continue;
        const r = item as { time?: unknown; path?: unknown };
        if (
          typeof r.time === "number" &&
          Number.isFinite(r.time) &&
          typeof r.path === "string" &&
          /^\/v2\/radar\/[a-zA-Z0-9_-]+$/.test(r.path.trim())
        ) {
          pastFrames.push({
            timeSec: r.time,
            path: r.path.trim(),
            dataKind: "radar_observation"
          });
        }
      }
      if (!host || pastFrames.length === 0) {
        const msg = "RainViewer returned no valid observed radar frames";
        return {
          ok: false,
          host: null,
          generatedSec,
          pastFrames: [],
          fetchedAtMs: Date.now(),
          log: makeLog("RainViewer", RAINVIEWER_ENDPOINT, false, res.status, startedMs, msg),
          error: msg
        };
      }
      return {
        ok: true,
        host,
        generatedSec,
        pastFrames,
        fetchedAtMs: Date.now(),
        log: makeLog(
          "RainViewer",
          RAINVIEWER_ENDPOINT,
          true,
          res.status,
          startedMs,
          `Loaded ${pastFrames.length} observed radar frames (max z${WEATHER_CACHE_POLICY.rainViewerMaxZoom})`
        ),
        error: null
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "RainViewer metadata request timed out"
          : "Network error reaching RainViewer";
      return {
        ok: false,
        host: null,
        generatedSec: null,
        pastFrames: [],
        fetchedAtMs: Date.now(),
        log: makeLog("RainViewer", RAINVIEWER_ENDPOINT, false, null, startedMs, msg),
        error: msg
      };
    }
  });
}

interface NativeWeatherBridge {
  fetchPagasaFeedAsync?: (requestId: string) => void;
}

interface NativePagasaEventDetail {
  requestId: string;
  ok: boolean;
  statusCode: number;
  body?: string;
  error?: string;
}

function getNativeWeatherBridge(): NativeWeatherBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { MoryonNativeWeather?: NativeWeatherBridge };
  return w.MoryonNativeWeather ?? null;
}

function fetchPagasaViaNativeBridge(timeoutMs = 10_000): Promise<{
  ok: boolean;
  statusCode: number | null;
  xml: string;
  error: string | null;
}> {
  return new Promise((resolve) => {
    const bridge = getNativeWeatherBridge();
    if (!bridge?.fetchPagasaFeedAsync) {
      resolve({ ok: false, statusCode: null, xml: "", error: "Native bridge unavailable" });
      return;
    }
    const requestId = `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let done = false;
    const finish = (val: { ok: boolean; statusCode: number | null; xml: string; error: string | null }) => {
      if (done) return;
      done = true;
      window.removeEventListener("moryongo:native-pagasa-feed", onEvent);
      window.clearTimeout(timer);
      resolve(val);
    };
    const onEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<NativePagasaEventDetail>).detail;
      if (!detail || detail.requestId !== requestId) return;
      finish({
        ok: Boolean(detail.ok),
        statusCode: typeof detail.statusCode === "number" && detail.statusCode > 0 ? detail.statusCode : null,
        xml: typeof detail.body === "string" ? detail.body : "",
        error: detail.error || null
      });
    };
    const timer = window.setTimeout(() => {
      finish({ ok: false, statusCode: null, xml: "", error: "PAGASA native request timed out" });
    }, timeoutMs);
    window.addEventListener("moryongo:native-pagasa-feed", onEvent);
    try {
      bridge.fetchPagasaFeedAsync(requestId);
    } catch {
      finish({ ok: false, statusCode: null, xml: "", error: "Failed invoking native PAGASA bridge" });
    }
  });
}

export interface PagasaFetchResult {
  status: "ok" | "cors_blocked" | "error";
  alerts: OfficialWeatherAlert[];
  fetchedAtMs: number;
  transport: "native_android" | "browser_direct" | "none";
  log: WeatherApiLogEntry;
  message: string | null;
}

/**
 * Retrieves official DOST-PAGASA CAP v1.2 Atom/RSS bulletins.
 * Inside the Android APK uses the allow-listed native HTTPS bridge (bypassing browser CORS);
 * on standard web browsers attempts direct HTTPS and honestly reports CORS restriction if blocked.
 * Never fabricates official alerts.
 */
export function fetchPagasaOfficialAlerts(): Promise<PagasaFetchResult> {
  return dedupe("pagasa:cap_feed", async () => {
    const startedMs = Date.now();
    const endpoint = PAGASA_OFFICIAL_URLS.capFeed;
    const bridge = getNativeWeatherBridge();

    if (bridge?.fetchPagasaFeedAsync) {
      const res = await fetchPagasaViaNativeBridge(10_000);
      const nowMs = Date.now();
      if (res.ok && res.xml) {
        const alerts = parsePagasaAtomFeedXml(res.xml, nowMs);
        return {
          status: "ok",
          alerts,
          fetchedAtMs: nowMs,
          transport: "native_android",
          log: makeLog(
            "DOST-PAGASA",
            endpoint,
            true,
            res.statusCode,
            startedMs,
            `Parsed ${alerts.length} official CAP advisory item(s) via Android HTTPS`
          ),
          message: alerts.length === 0 ? "No active PAGASA CAP warnings in current feed." : null
        };
      }
      const msg = res.error || `DOST-PAGASA HTTP ${res.statusCode ?? "error"}`;
      return {
        status: "error",
        alerts: [],
        fetchedAtMs: nowMs,
        transport: "native_android",
        log: makeLog("DOST-PAGASA", endpoint, false, res.statusCode, startedMs, msg),
        message: "Unable to reach official DOST-PAGASA CAP feed right now. Tap below to open the official portal."
      };
    }

    // Direct browser fetch (honestly distinguishes browser CORS policy restriction)
    try {
      const res = await fetchWithTimeout(endpoint, 8_000);
      const nowMs = Date.now();
      if (!res.ok) {
        const msg = `DOST-PAGASA HTTP ${res.status}`;
        return {
          status: "error",
          alerts: [],
          fetchedAtMs: nowMs,
          transport: "browser_direct",
          log: makeLog("DOST-PAGASA", endpoint, false, res.status, startedMs, msg),
          message: `DOST-PAGASA feed returned HTTP ${res.status}. Open official portal directly.`
        };
      }
      const xml = await res.text();
      const alerts = parsePagasaAtomFeedXml(xml, nowMs);
      return {
        status: "ok",
        alerts,
        fetchedAtMs: nowMs,
        transport: "browser_direct",
        log: makeLog(
          "DOST-PAGASA",
          endpoint,
          true,
          res.status,
          startedMs,
          `Parsed ${alerts.length} official CAP advisory item(s)`
        ),
        message: alerts.length === 0 ? "No active PAGASA CAP warnings in current feed." : null
      };
    } catch (err) {
      const nowMs = Date.now();
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const isCorsLikely = !isTimeout && typeof window !== "undefined" && navigator.onLine !== false;
      const msg = isTimeout
        ? "DOST-PAGASA CAP feed timed out"
        : isCorsLikely
          ? "Browser CORS blocks direct fetch to publicalert.pagasa.dost.gov.ph (works natively inside Android APK)"
          : "Network error reaching DOST-PAGASA";
      return {
        status: isCorsLikely ? "cors_blocked" : "error",
        alerts: [],
        fetchedAtMs: nowMs,
        transport: "browser_direct",
        log: makeLog("DOST-PAGASA", endpoint, false, null, startedMs, msg),
        message: isCorsLikely
          ? "Web browsers block cross-origin XML fetches to PAGASA (auto-enabled inside the MoryonGo Android APK). Open official DOST-PAGASA bulletins directly below."
          : "Could not reach DOST-PAGASA feed. Open the official portal directly below."
      };
    }
  });
}

/**
 * Backward-compatible helper retained for existing callers (`MoryonContext` startup).
 */
export async function fetchMarinduqueWeather(): Promise<WeatherState | null> {
  const res = await fetchPointWeather(13.4483, 121.8418, "Boac, Marinduque", "Boac");
  const cur = res.bundle?.current;
  if (!cur) return null;
  return {
    tempC: cur.temperatureC,
    condition: cur.conditionEn,
    humidity: cur.humidityPct,
    windKmh: cur.windSpeedKmh
  };
}
