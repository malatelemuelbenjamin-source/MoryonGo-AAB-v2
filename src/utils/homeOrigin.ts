import type { GeoPoint } from "../types/moryon";
import type { MunicipalityName } from "../types/weather";

export const WELCOME_GUIDE_SEEN_KEY = "moryongo.welcomeGuideSeen.v2";
const HOME_ORIGIN_PREFIX = "moryongo.homeOrigin.v1.";

const VALID_MUNICIPALITIES: readonly MunicipalityName[] = [
  "Boac",
  "Mogpog",
  "Gasan",
  "Buenavista",
  "Torrijos",
  "Santa Cruz"
];

export interface StoredHomeOrigin {
  name: string;
  municipality: MunicipalityName;
  barangay: string | null;
  lat: number;
  lng: number;
  source: "barangay" | "municipality" | "gps";
  updatedAtMs: number;
}

/**
 * Neutral provincial capital fallback used ONLY before a user chooses
 * their own home barangay/municipality or allows GPS.
 */
export const DEFAULT_NEUTRAL_ORIGIN: GeoPoint = {
  name: "Boac Town Center",
  lat: 13.44661,
  lng: 121.84173
};

export function sanitizeOriginScope(uid: string | null | undefined): string {
  if (!uid || typeof uid !== "string") return "guest";
  const cleaned = uid.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return cleaned.length > 0 ? cleaned : "guest";
}

export function getHomeOriginStorageKey(uid: string | null | undefined): string {
  return `${HOME_ORIGIN_PREFIX}${sanitizeOriginScope(uid)}`;
}

export function isValidHomeCoords(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function normalizeHomeCoords(
  lat: unknown,
  lng: unknown
): { lat: number; lng: number } | null {
  if (!isValidHomeCoords(lat, lng)) return null;
  return { lat: lat as number, lng: lng as number };
}

export function formatHomeOriginName(
  municipality: MunicipalityName,
  barangay: string | null | undefined
): string {
  const cleanBrgy = (barangay || "").trim();
  return cleanBrgy ? `${cleanBrgy}, ${municipality}` : `${municipality} Town Center`;
}

export function readStoredHomeOrigin(
  uid: string | null | undefined
): StoredHomeOrigin | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getHomeOriginStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHomeOrigin> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const coords = normalizeHomeCoords(parsed.lat, parsed.lng);
    if (!coords) return null;
    const municipality = VALID_MUNICIPALITIES.includes(
      parsed.municipality as MunicipalityName
    )
      ? (parsed.municipality as MunicipalityName)
      : "Boac";
    const barangay =
      typeof parsed.barangay === "string" && parsed.barangay.trim().length > 0
        ? parsed.barangay.trim().slice(0, 100)
        : null;
    const name =
      typeof parsed.name === "string" && parsed.name.trim().length > 0
        ? parsed.name.trim().slice(0, 140)
        : formatHomeOriginName(municipality, barangay);
    const source =
      parsed.source === "gps" || parsed.source === "barangay"
        ? parsed.source
        : "municipality";
    return {
      name,
      municipality,
      barangay,
      lat: coords.lat,
      lng: coords.lng,
      source,
      updatedAtMs: typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : 0
    };
  } catch {
    return null;
  }
}

export function writeStoredHomeOrigin(
  uid: string | null | undefined,
  origin: StoredHomeOrigin
): boolean {
  if (typeof window === "undefined") return false;
  if (!isValidHomeCoords(origin.lat, origin.lng)) return false;
  try {
    const payload: StoredHomeOrigin = {
      name: origin.name.trim().slice(0, 140) || formatHomeOriginName(origin.municipality, origin.barangay),
      municipality: origin.municipality,
      barangay: origin.barangay ? origin.barangay.trim().slice(0, 100) : null,
      lat: Number(origin.lat.toFixed(6)),
      lng: Number(origin.lng.toFixed(6)),
      source: origin.source,
      updatedAtMs: origin.updatedAtMs || Date.now()
    };
    window.localStorage.setItem(getHomeOriginStorageKey(uid), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredHomeOrigin(uid: string | null | undefined): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getHomeOriginStorageKey(uid));
  } catch {
    // ignore storage errors
  }
}

export function hasSeenWelcomeGuide(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(WELCOME_GUIDE_SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

export function markWelcomeGuideSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WELCOME_GUIDE_SEEN_KEY, "1");
  } catch {
    // ignore storage errors
  }
}
