import type { MunicipalityName, WeatherApiLogEntry } from "../types/weather";
import type { SolarMunicipalityBundle } from "../types/solarVision";
import { parseOpenMeteoSolarResponse } from "./solarVisionValidation";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  findNearestMunicipalityDef,
  validateWeatherCoord
} from "./weatherValidation";

export const OPEN_METEO_SOLAR_BASE = "https://api.open-meteo.com/v1/forecast";

const SOLAR_CURRENT_VARS = [
  "shortwave_radiation",
  "direct_radiation",
  "diffuse_radiation",
  "direct_normal_irradiance",
  "global_tilted_irradiance",
  "terrestrial_radiation",
  "cloud_cover",
  "weather_code",
  "is_day"
].join(",");

const SOLAR_HOURLY_VARS = [
  "shortwave_radiation",
  "direct_radiation",
  "diffuse_radiation",
  "direct_normal_irradiance",
  "global_tilted_irradiance",
  "terrestrial_radiation",
  "cloud_cover",
  "weather_code",
  "is_day"
].join(",");

const SOLAR_DAILY_VARS = ["sunrise", "sunset", "daylight_duration"].join(",");

export type SolarLogCallback = (entry: WeatherApiLogEntry) => void;

const inFlightRequests = new Map<string, Promise<unknown>>();

function dedupe<T>(key: string, work: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = work().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

async function fetchJsonTimed(
  url: string,
  timeoutMs = 10_000
): Promise<{ ok: boolean; status: number; durationMs: number; data: unknown; error?: string }> {
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    const durationMs = Math.round(performance.now() - t0);
    if (!res.ok) {
      return { ok: false, status: res.status, durationMs, data: null, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, status: res.status, durationMs, data };
  } catch (err) {
    const durationMs = Math.round(performance.now() - t0);
    const msg =
      err instanceof Error && err.name === "AbortError"
        ? "Request timed out"
        : err instanceof Error
          ? err.message
          : "Network request failed";
    return { ok: false, status: 0, durationMs, data: null, error: msg };
  } finally {
    window.clearTimeout(timer);
  }
}

export function buildAllMunicipalitiesSolarUrl(): string {
  const lats = MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.lat.toFixed(4)).join(",");
  const lngs = MARINDUQUE_MUNICIPALITY_COORDS.map((m) => m.lng.toFixed(4)).join(",");
  return (
    `${OPEN_METEO_SOLAR_BASE}?latitude=${lats}&longitude=${lngs}` +
    `&current=${SOLAR_CURRENT_VARS}` +
    `&hourly=${SOLAR_HOURLY_VARS}` +
    `&daily=${SOLAR_DAILY_VARS}` +
    `&timezone=Asia%2FManila&past_days=1&forecast_days=2`
  );
}

export function buildPointSolarUrl(lat: number, lng: number): string {
  return (
    `${OPEN_METEO_SOLAR_BASE}?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&current=${SOLAR_CURRENT_VARS}` +
    `&hourly=${SOLAR_HOURLY_VARS}` +
    `&daily=${SOLAR_DAILY_VARS}` +
    `&timezone=Asia%2FManila&past_days=1&forecast_days=2`
  );
}

/**
 * Fetches verified modeled solar irradiance + cloud cover + sunrise/sunset across
 * all 6 municipalities of Marinduque in a single batched Open-Meteo Forecast API call.
 */
export async function fetchAllSixMunicipalitiesSolar(
  onLog?: SolarLogCallback
): Promise<{
  bundles: Partial<Record<MunicipalityName, SolarMunicipalityBundle>>;
  error: string | null;
}> {
  const url = buildAllMunicipalitiesSolarUrl();
  return dedupe("solar:all6", async () => {
    const res = await fetchJsonTimed(url, 11_000);
    const fetchedAtMs = Date.now();
    if (!res.ok || !res.data) {
      onLog?.({
        id: `log_solar6_${fetchedAtMs}`,
        timestampMs: fetchedAtMs,
        provider: "Open-Meteo Solar",
        endpoint: url,
        ok: false,
        statusCode: res.status || null,
        durationMs: res.durationMs,
        message: res.error || "Failed to fetch solar irradiance across 6 municipalities"
      });
      return {
        bundles: {},
        error: res.error || "Failed to fetch Open-Meteo solar irradiance"
      };
    }

    const list = Array.isArray(res.data) ? res.data : [res.data];
    const bundles: Partial<Record<MunicipalityName, SolarMunicipalityBundle>> = {};
    let okCount = 0;

    for (let i = 0; i < MARINDUQUE_MUNICIPALITY_COORDS.length; i++) {
      const def = MARINDUQUE_MUNICIPALITY_COORDS[i];
      const item = list[i];
      const muniSlug = def.name.toLowerCase().replace(/\s+/g, "_");
      const parsed = parseOpenMeteoSolarResponse(item, {
        id: `solar_${muniSlug}`,
        municipality: def.name,
        label: def.name,
        requestedLat: def.lat,
        requestedLng: def.lng,
        endpoint: buildPointSolarUrl(def.lat, def.lng),
        fetchedAtMs
      });
      bundles[def.name] = parsed;
      if (!parsed.error) okCount++;
    }

    onLog?.({
      id: `log_solar6_${fetchedAtMs}`,
      timestampMs: fetchedAtMs,
      provider: "Open-Meteo Solar",
      endpoint: url,
      ok: okCount > 0,
      statusCode: res.status,
      durationMs: res.durationMs,
      message:
        okCount === MARINDUQUE_MUNICIPALITY_COORDS.length
          ? "Loaded solar irradiance for all 6 municipalities (past 24h + 48h forecast)"
          : `Loaded ${okCount}/6 solar municipality grids`
    });

    return {
      bundles,
      error: okCount === 0 ? "No valid solar irradiance data returned for Marinduque" : null
    };
  });
}

/**
 * Fetches modeled solar irradiance for an inspected coordinate or granted device GPS point.
 */
export async function fetchPointSolar(
  lat: number,
  lng: number,
  label: string,
  onLog?: SolarLogCallback
): Promise<SolarMunicipalityBundle> {
  const check = validateWeatherCoord(lat, lng);
  if (!check.valid || check.lat === null || check.lng === null) {
    throw new Error("Invalid coordinates for solar irradiance lookup");
  }
  const url = buildPointSolarUrl(check.lat, check.lng);
  const nearest = findNearestMunicipalityDef(check.lat, check.lng);
  return dedupe(`solar:pt:${check.lat.toFixed(3)},${check.lng.toFixed(3)}`, async () => {
    const res = await fetchJsonTimed(url, 10_000);
    const fetchedAtMs = Date.now();
    if (!res.ok || !res.data) {
      onLog?.({
        id: `log_solarpt_${fetchedAtMs}`,
        timestampMs: fetchedAtMs,
        provider: "Open-Meteo Solar",
        endpoint: url,
        ok: false,
        statusCode: res.status || null,
        durationMs: res.durationMs,
        message: res.error || `Point solar fetch failed (${label})`
      });
      throw new Error(res.error || "Point solar irradiance fetch failed");
    }

    const parsed = parseOpenMeteoSolarResponse(res.data, {
      id: `solar_pt_${check.lat!.toFixed(3)}_${check.lng!.toFixed(3)}`,
      municipality: nearest.name,
      label,
      requestedLat: check.lat!,
      requestedLng: check.lng!,
      endpoint: url,
      fetchedAtMs
    });

    onLog?.({
      id: `log_solarpt_${fetchedAtMs}`,
      timestampMs: fetchedAtMs,
      provider: "Open-Meteo Solar",
      endpoint: url,
      ok: !parsed.error,
      statusCode: res.status,
      durationMs: res.durationMs,
      message: parsed.error || `Loaded point solar irradiance (${label})`
    });
    return parsed;
  });
}
