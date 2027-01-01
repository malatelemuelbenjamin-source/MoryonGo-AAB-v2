import type { CommuterDiscountType } from "../context/AuthContext";
import type { MunicipalityName } from "../types/weather";
import { isValidHomeCoords, normalizeHomeCoords } from "./homeOrigin";

/**
 * Pure validation and draft helpers for the existing profile form in AuthModal.
 * No React or DOM dependencies so they can be unit tested in isolation.
 */

export const MAX_DISPLAY_NAME_LENGTH = 100;

export interface ProfileFormDraft {
  displayName: string;
  discountType: CommuterDiscountType;
  homeMunicipality: MunicipalityName;
  homeBarangay: string;
  homeLat: number | null;
  homeLng: number | null;
}

export interface ProfileFormBaselineSource {
  displayName: string;
  discountType: CommuterDiscountType;
  homeMunicipality: MunicipalityName;
  homeBarangay?: string | null;
  homeLat?: number | null;
  homeLng?: number | null;
}

export interface ProfileUpdatePatch {
  displayName?: string;
  discountType?: CommuterDiscountType;
  homeMunicipality?: MunicipalityName;
  homeBarangay?: string | null;
  homeLat?: number | null;
  homeLng?: number | null;
}

export type DisplayNameValidation =
  | { ok: true; value: string }
  | { ok: false; value: string; errorEn: string; errorFil: string };

export type LocationValidation =
  | { ok: true }
  | { ok: false; errorEn: string; errorFil: string };

export type GpsFailureKind = "denied" | "unavailable" | "timeout" | "unknown";

/**
 * Trim ends, collapse internal whitespace, remove control characters and
 * normalize Unicode so Filipino names (e.g. Peña, José) are preserved.
 */
export function sanitizeDisplayName(raw: string): string {
  if (typeof raw !== "string") return "";
  const withoutControlChars = Array.from(raw)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? " " : ch;
    })
    .join("");
  return withoutControlChars.replace(/\s+/g, " ").trim().normalize("NFC");
}

export function validateDisplayName(raw: string): DisplayNameValidation {
  const value = sanitizeDisplayName(raw);
  if (value.length === 0) {
    return {
      ok: false,
      value,
      errorEn: "Display name is required.",
      errorFil: "Kailangan ang display name."
    };
  }
  if (value.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      value,
      errorEn: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
      errorFil: `Dapat hindi hihigit sa ${MAX_DISPLAY_NAME_LENGTH} character ang display name.`
    };
  }
  if (!/\p{L}|\p{N}/u.test(value)) {
    return {
      ok: false,
      value,
      errorEn: "Enter a valid display name with letters or numbers.",
      errorFil: "Maglagay ng tamang display name na may titik o numero."
    };
  }
  return { ok: true, value };
}

export function validateLocationPair(
  municipality: MunicipalityName,
  barangay: string,
  barangayNamesForMunicipality: readonly string[]
): LocationValidation {
  const cleaned = (barangay || "").trim();
  if (cleaned.length === 0) return { ok: true };
  if (barangayNamesForMunicipality.includes(cleaned)) return { ok: true };
  return {
    ok: false,
    errorEn: `The selected barangay does not belong to ${municipality}. Please choose again.`,
    errorFil: `Hindi kabilang ang napiling barangay sa ${municipality}. Pumili muli.`
  };
}

export function buildProfileFormDraft(profile: ProfileFormBaselineSource): ProfileFormDraft {
  const coords = normalizeHomeCoords(profile.homeLat, profile.homeLng);
  return {
    displayName: sanitizeDisplayName(profile.displayName),
    discountType: profile.discountType,
    homeMunicipality: profile.homeMunicipality,
    homeBarangay: (profile.homeBarangay ?? "").trim(),
    homeLat: coords ? coords.lat : null,
    homeLng: coords ? coords.lng : null
  };
}

function coordsEqual(
  aLat: number | null,
  aLng: number | null,
  bLat: number | null,
  bLng: number | null
): boolean {
  if (aLat === null || aLng === null || bLat === null || bLng === null) {
    return aLat === bLat && aLng === bLng;
  }
  return Math.abs(aLat - bLat) < 1e-6 && Math.abs(aLng - bLng) < 1e-6;
}

export function hasProfileFormChanges(
  draft: ProfileFormDraft,
  baseline: ProfileFormDraft
): boolean {
  return (
    sanitizeDisplayName(draft.displayName) !== sanitizeDisplayName(baseline.displayName) ||
    draft.discountType !== baseline.discountType ||
    draft.homeMunicipality !== baseline.homeMunicipality ||
    draft.homeBarangay.trim() !== baseline.homeBarangay.trim() ||
    !coordsEqual(draft.homeLat, draft.homeLng, baseline.homeLat, baseline.homeLng)
  );
}

/**
 * Builds the update patch with ONLY changed fields so untouched cloud fields
 * are never overwritten (Phase 2 minimal-patch pipeline).
 */
export function buildProfileUpdatePatch(
  draft: ProfileFormDraft,
  baseline: ProfileFormDraft
): ProfileUpdatePatch {
  const patch: ProfileUpdatePatch = {};
  const nextName = sanitizeDisplayName(draft.displayName);
  if (nextName !== sanitizeDisplayName(baseline.displayName)) {
    patch.displayName = nextName;
  }
  if (draft.discountType !== baseline.discountType) {
    patch.discountType = draft.discountType;
  }
  if (draft.homeMunicipality !== baseline.homeMunicipality) {
    patch.homeMunicipality = draft.homeMunicipality;
  }
  const nextBarangay = draft.homeBarangay.trim() || null;
  const baseBarangay = baseline.homeBarangay.trim() || null;
  if (nextBarangay !== baseBarangay) {
    patch.homeBarangay = nextBarangay;
  }
  if (!coordsEqual(draft.homeLat, draft.homeLng, baseline.homeLat, baseline.homeLng)) {
    const coords = normalizeHomeCoords(draft.homeLat, draft.homeLng);
    patch.homeLat = coords ? coords.lat : null;
    patch.homeLng = coords ? coords.lng : null;
  }
  return patch;
}

export interface StartingPointInput {
  gpsCoords: { lat: number; lng: number } | null;
  gpsCleared: boolean;
  locationChanged: boolean;
  baselineHomeLat: number | null;
  baselineHomeLng: number | null;
  barangayCoords: { lat: number; lng: number } | null;
  municipalityCenter: { lat: number; lng: number };
}

/**
 * Resolves the starting point to save:
 * - Explicit clear -> no starting point (null).
 * - Fresh GPS capture -> the captured coordinates.
 * - Municipality/barangay changed -> barangay coordinates, or town center fallback.
 * - Otherwise -> keep the existing saved starting point unchanged.
 */
export function resolveEffectiveStartingPoint(
  input: StartingPointInput
): { lat: number; lng: number } | null {
  if (input.gpsCleared) return null;
  if (input.gpsCoords && isValidHomeCoords(input.gpsCoords.lat, input.gpsCoords.lng)) {
    const normalized = normalizeHomeCoords(input.gpsCoords.lat, input.gpsCoords.lng);
    return normalized ? { lat: normalized.lat, lng: normalized.lng } : null;
  }
  if (input.locationChanged) {
    if (input.barangayCoords && isValidHomeCoords(input.barangayCoords.lat, input.barangayCoords.lng)) {
      const normalized = normalizeHomeCoords(input.barangayCoords.lat, input.barangayCoords.lng);
      if (normalized) return { lat: normalized.lat, lng: normalized.lng };
    }
    const center = normalizeHomeCoords(input.municipalityCenter.lat, input.municipalityCenter.lng);
    return center ? { lat: center.lat, lng: center.lng } : null;
  }
  const existing = normalizeHomeCoords(input.baselineHomeLat, input.baselineHomeLng);
  return existing ? { lat: existing.lat, lng: existing.lng } : null;
}

export function classifyGeolocationError(code: number | null | undefined): GpsFailureKind {
  if (code === 1) return "denied";
  if (code === 2) return "unavailable";
  if (code === 3) return "timeout";
  return "unknown";
}

export function getGpsErrorMessage(kind: GpsFailureKind, fil: boolean): string {
  if (kind === "denied") {
    return fil
      ? "Hindi pinayagan ang location access. Payagan ito sa settings ng browser/device o pumili ng barangay sa itaas."
      : "Location permission was denied. Allow location access in your browser/device settings, or pick your barangay above.";
  }
  if (kind === "unavailable") {
    return fil
      ? "Hindi available ang GPS ngayon. Siguraduhing naka-on ang location services, o pumili ng barangay sa itaas."
      : "GPS location is not available right now. Check that location services are on, or pick your barangay above.";
  }
  if (kind === "timeout") {
    return fil
      ? "Masyadong matagal ang pagkuha ng lokasyon. Subukan muli, o pumili ng barangay sa itaas."
      : "Getting your location took too long. Please try again, or pick your barangay above.";
  }
  return fil
    ? "Hindi nakuha ang lokasyon. Subukan muli, o pumili ng barangay sa itaas."
    : "Could not get your location. Please try again, or pick your barangay above.";
}
