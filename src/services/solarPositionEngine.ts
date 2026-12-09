import type { SolarPositionSnapshot } from "../types/solarVision";
import {
  MANILA_OFFSET_MS,
  MARINDUQUE_SOLAR_LAT,
  MARINDUQUE_SOLAR_LNG,
  computeNoaaSolarTimes,
  formatPhtClock,
  getManilaDateParts
} from "./nightVisionEngine";
import { validateWeatherCoord } from "./weatherValidation";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const COMPASS_16 = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW"
] as const;

export function solarAzimuthToCompass(deg: number): string {
  if (!Number.isFinite(deg)) return "—";
  const normalized = ((deg % 360) + 360) % 360;
  return COMPASS_16[Math.round(normalized / 22.5) % 16];
}

export function formatDurationHoursMinutes(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0m";
  const totalMin = Math.round(seconds / 60);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs <= 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}

/**
 * Validated NOAA General Solar Position calculation in Asia/Manila (UTC+8).
 * Computes Solar Elevation, Solar Azimuth (0..360° clockwise from North),
 * Sunrise, Sunset, Solar Noon, Daylight Duration, and Remaining Daylight.
 *
 * Uses exact NOAA solar declination & equation-of-time harmonics; handles
 * tropical northern latitudes (Marinduque ~13.45°N where June solar noon passes north of zenith).
 */
export function computeSolarPosition(
  utcMs: number,
  lat = MARINDUQUE_SOLAR_LAT,
  lng = MARINDUQUE_SOLAR_LNG,
  options?: {
    openMeteoSunriseIso?: string | null;
    openMeteoSunsetIso?: string | null;
    openMeteoDaylightSec?: number | null;
  }
): SolarPositionSnapshot {
  const safeLat = Number.isFinite(lat) ? Math.max(-89.9, Math.min(89.9, lat)) : MARINDUQUE_SOLAR_LAT;
  const safeLng = Number.isFinite(lng) ? lng : MARINDUQUE_SOLAR_LNG;
  const safeUtcMs = Number.isFinite(utcMs) ? utcMs : Date.now();

  const parts = getManilaDateParts(safeUtcMs);
  const noaa = computeNoaaSolarTimes(safeUtcMs, safeLat, safeLng);

  const daysInYear =
    (parts.year % 4 === 0 && parts.year % 100 !== 0) || parts.year % 400 === 0 ? 366 : 365;
  const localHourFrac = parts.hour + parts.minute / 60 + parts.second / 3600;
  const gamma = ((2 * Math.PI) / daysInYear) * (parts.dayOfYear - 1 + (localHourFrac - 12) / 24);

  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const tzOffsetHrs = 8; // Asia/Manila UTC+8
  const trueSolarTimeMin =
    (localHourFrac * 60 + eqTimeMin + 4 * safeLng - 60 * tzOffsetHrs + 1440) % 1440;
  const hourAngleDeg = trueSolarTimeMin / 4 - 180;

  const latRad = safeLat * DEG_TO_RAD;
  const haRad = hourAngleDeg * DEG_TO_RAD;
  const sinAlt = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(latRad) * Math.sin(declRad) +
        Math.cos(latRad) * Math.cos(declRad) * Math.cos(haRad)
    )
  );
  const zenithRad = Math.acos(sinAlt);
  const solarElevationDeg = Math.round((90 - zenithRad * RAD_TO_DEG) * 10) / 10;

  const sinZenith = Math.sin(zenithRad);
  const denom = Math.cos(latRad) * sinZenith;
  let solarAzimuthDeg = 0;
  if (Math.abs(denom) > 1e-6) {
    const cosAzRaw = (Math.sin(latRad) * Math.cos(zenithRad) - Math.sin(declRad)) / denom;
    const cosAz = Math.max(-1, Math.min(1, cosAzRaw));
    const acosDeg = Math.acos(cosAz) * RAD_TO_DEG;
    solarAzimuthDeg =
      hourAngleDeg > 0 ? (acosDeg + 180) % 360 : (540 - acosDeg) % 360;
  } else {
    // Subsolar point virtually overhead: default North/South fallback by declination
    solarAzimuthDeg = declRad >= latRad ? 0 : 180;
  }
  solarAzimuthDeg = Math.round(solarAzimuthDeg * 10) / 10;
  if (solarAzimuthDeg >= 360) solarAzimuthDeg = 0;

  // Prefer validated Open-Meteo daily sunrise/sunset for same Asia/Manila calendar day when plausible
  let sunriseMs = noaa.sunriseMs;
  let sunsetMs = noaa.sunsetMs;
  let source: SolarPositionSnapshot["source"] = "noaa_astronomical";

  if (options?.openMeteoSunriseIso && options?.openMeteoSunsetIso) {
    const srRaw = parseManilaIso(options.openMeteoSunriseIso);
    const ssRaw = parseManilaIso(options.openMeteoSunsetIso);
    if (srRaw !== null && ssRaw !== null && ssRaw > srRaw) {
      const srDate = getManilaDateParts(srRaw).dateIso;
      const ssDate = getManilaDateParts(ssRaw).dateIso;
      const srDiffMin = Math.abs(srRaw - noaa.sunriseMs) / 60_000;
      const ssDiffMin = Math.abs(ssRaw - noaa.sunsetMs) / 60_000;
      if (srDate === parts.dateIso && ssDate === parts.dateIso && srDiffMin <= 35 && ssDiffMin <= 35) {
        sunriseMs = srRaw;
        sunsetMs = ssRaw;
        source = "open_meteo_daily";
      }
    }
  }

  const daylightDurationSec =
    typeof options?.openMeteoDaylightSec === "number" &&
    Number.isFinite(options.openMeteoDaylightSec) &&
    options.openMeteoDaylightSec > 3600 &&
    options.openMeteoDaylightSec < 86400 &&
    source === "open_meteo_daily"
      ? Math.round(options.openMeteoDaylightSec)
      : Math.max(0, Math.round((sunsetMs - sunriseMs) / 1000));

  const remainingDaylightSec =
    safeUtcMs < sunriseMs
      ? daylightDurationSec
      : safeUtcMs >= sunsetMs
        ? 0
        : Math.max(0, Math.round((sunsetMs - safeUtcMs) / 1000));

  const isDayAstronomical = solarElevationDeg > 0 && safeUtcMs >= sunriseMs && safeUtcMs < sunsetMs;
  const isSunsetWindow = solarElevationDeg >= -2 && solarElevationDeg <= 12 && safeUtcMs > noaa.solarNoonMs;
  const isSunriseWindow = solarElevationDeg >= -2 && solarElevationDeg <= 12 && safeUtcMs <= noaa.solarNoonMs;

  return {
    lat: Math.round(safeLat * 10000) / 10000,
    lng: Math.round(safeLng * 10000) / 10000,
    timestampMs: safeUtcMs,
    dateIso: parts.dateIso,
    localTimeLabelPht: `${formatPhtClock(safeUtcMs)} PHT`,
    timezone: "Asia/Manila",
    solarElevationDeg,
    solarAzimuthDeg,
    solarAzimuthCompass: solarAzimuthToCompass(solarAzimuthDeg),
    sunriseMs,
    sunsetMs,
    solarNoonMs: noaa.solarNoonMs,
    sunriseLabelPht: `${formatPhtClock(sunriseMs)} PHT`,
    sunsetLabelPht: `${formatPhtClock(sunsetMs)} PHT`,
    solarNoonLabelPht: `${formatPhtClock(noaa.solarNoonMs)} PHT`,
    daylightDurationSec,
    daylightDurationLabel: formatDurationHoursMinutes(daylightDurationSec),
    remainingDaylightSec,
    remainingDaylightLabel:
      remainingDaylightSec <= 0
        ? "0m (after sunset)"
        : formatDurationHoursMinutes(remainingDaylightSec),
    isDayAstronomical,
    isSunsetWindow,
    isSunriseWindow,
    source
  };
}

function parseManilaIso(iso: string): number | null {
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const candidate = !hasZone && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed) ? `${trimmed}+08:00` : trimmed;
  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Resolves device coordinates ONLY when explicit GPS location permission is granted.
 * Guarantees SolarVision never touches or infers device location before consent.
 */
export function resolvePermissionSafeSolarCoords(params: {
  gpsPermissionState: string;
  userLat?: number | null;
  userLng?: number | null;
  fallbackLat: number;
  fallbackLng: number;
}): { lat: number; lng: number; usingDeviceGps: boolean } {
  if (
    params.gpsPermissionState === "granted" &&
    typeof params.userLat === "number" &&
    typeof params.userLng === "number"
  ) {
    const check = validateWeatherCoord(params.userLat, params.userLng);
    if (check.valid && check.lat !== null && check.lng !== null) {
      return { lat: check.lat, lng: check.lng, usingDeviceGps: true };
    }
  }
  return {
    lat: params.fallbackLat,
    lng: params.fallbackLng,
    usingDeviceGps: false
  };
}

export function formatManilaHourTick(utcMs: number): string {
  const shifted = new Date(utcMs + MANILA_OFFSET_MS);
  const hh = shifted.getUTCHours();
  const suffix = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}${suffix}`;
}
