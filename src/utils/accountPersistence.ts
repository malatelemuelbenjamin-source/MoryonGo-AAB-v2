/**
 * Pure helpers for Phase 4 account persistence and synchronization.
 *
 * Everything here is independent from React and Firebase so it can be tested
 * directly in Node. No helper stores passwords or tokens.
 */
import type { MunicipalityName } from "../types/weather";

export type AccountSyncErrorKind =
  | "offline"
  | "timeout"
  | "permission"
  | "auth_expired"
  | "unavailable"
  | "not_found"
  | "invalid"
  | "unknown";

export type ProfileWriteFreshness = "proceed" | "conflict";

export interface CommuterPrefsSnapshot {
  themeMode: "system" | "light" | "dark";
  language: "en" | "fil";
  fareType: "regular" | "discounted";
  textSize: "normal" | "large" | "xlarge";
  highContrast: boolean;
  mapStyle: "osm" | "satellite" | "night" | "parchment";
  preferredMode: "all" | "jeepney" | "tricycle" | "ferry";
  routePreference: "fastest" | "cheapest" | "fewer_transfers" | "least_walking";
  maxWalkKm: "0.8" | "1.5" | "2.8";
  favoriteMunicipalities: string[];
  recordRecentDestinations: boolean;
  gpsBatteryProfile: "high_accuracy" | "balanced" | "battery_saver";
}

export const DEFAULT_COMMUTER_PREFS_SNAPSHOT: CommuterPrefsSnapshot = {
  themeMode: "system",
  language: "en",
  fareType: "regular",
  textSize: "normal",
  highContrast: false,
  mapStyle: "osm",
  preferredMode: "all",
  routePreference: "fastest",
  maxWalkKm: "1.5",
  favoriteMunicipalities: [],
  recordRecentDestinations: true,
  gpsBatteryProfile: "balanced"
};

const VALID_MUNICIPALITIES: readonly MunicipalityName[] = [
  "Boac",
  "Mogpog",
  "Gasan",
  "Buenavista",
  "Torrijos",
  "Santa Cruz"
];

const VALID_THEMES = ["system", "light", "dark"] as const;
const VALID_TEXT_SIZES = ["normal", "large", "xlarge"] as const;
const VALID_MAP_STYLES = ["osm", "satellite", "night", "parchment"] as const;
const VALID_MODES = ["all", "jeepney", "tricycle", "ferry"] as const;
const VALID_ROUTE_PREFS = ["fastest", "cheapest", "fewer_transfers", "least_walking"] as const;
const VALID_MAX_WALK = ["0.8", "1.5", "2.8"] as const;
const VALID_BATTERY = ["high_accuracy", "balanced", "battery_saver"] as const;

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function pickEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof raw === "string" && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

function sanitizeFavoriteMunicipalities(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    if (!(VALID_MUNICIPALITIES as readonly string[]).includes(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (result.length >= VALID_MUNICIPALITIES.length) break;
  }
  return result;
}

/**
 * Build a sanitized, fixed-shape commuter preferences snapshot from any object.
 * Returns null when the input is not an object or has no recognized preference.
 */
export function buildCommuterPrefsSnapshot(raw: unknown): CommuterPrefsSnapshot | null {
  if (!isPlainObject(raw)) return null;
  const knownKeys = [
    "themeMode",
    "language",
    "fareType",
    "textSize",
    "highContrast",
    "mapStyle",
    "preferredMode",
    "routePreference",
    "maxWalkKm",
    "favoriteMunicipalities",
    "recordRecentDestinations",
    "gpsBatteryProfile"
  ];
  const recognized = knownKeys.some((key) => Object.prototype.hasOwnProperty.call(raw, key));
  if (!recognized) return null;
  return {
    themeMode: pickEnum(raw.themeMode, VALID_THEMES, DEFAULT_COMMUTER_PREFS_SNAPSHOT.themeMode),
    language: raw.language === "fil" ? "fil" : "en",
    fareType: raw.fareType === "discounted" ? "discounted" : "regular",
    textSize: pickEnum(raw.textSize, VALID_TEXT_SIZES, DEFAULT_COMMUTER_PREFS_SNAPSHOT.textSize),
    highContrast: raw.highContrast === true,
    mapStyle: pickEnum(raw.mapStyle, VALID_MAP_STYLES, DEFAULT_COMMUTER_PREFS_SNAPSHOT.mapStyle),
    preferredMode: pickEnum(raw.preferredMode, VALID_MODES, DEFAULT_COMMUTER_PREFS_SNAPSHOT.preferredMode),
    routePreference: pickEnum(
      raw.routePreference,
      VALID_ROUTE_PREFS,
      DEFAULT_COMMUTER_PREFS_SNAPSHOT.routePreference
    ),
    maxWalkKm: pickEnum(raw.maxWalkKm, VALID_MAX_WALK, DEFAULT_COMMUTER_PREFS_SNAPSHOT.maxWalkKm),
    favoriteMunicipalities: sanitizeFavoriteMunicipalities(raw.favoriteMunicipalities),
    recordRecentDestinations: raw.recordRecentDestinations !== false,
    gpsBatteryProfile: pickEnum(
      raw.gpsBatteryProfile,
      VALID_BATTERY,
      DEFAULT_COMMUTER_PREFS_SNAPSHOT.gpsBatteryProfile
    )
  };
}

/** Stable key-order JSON string for snapshot equality checks. */
export function commuterPrefsKey(snapshot: CommuterPrefsSnapshot): string {
  return JSON.stringify(snapshot);
}

export function commuterPrefsEqual(
  a: CommuterPrefsSnapshot | null,
  b: CommuterPrefsSnapshot | null
): boolean {
  if (!a || !b) return a === b;
  return commuterPrefsKey(a) === commuterPrefsKey(b);
}

/**
 * Validate the minimal data needed to create a new /users/{uid} document.
 * Timestamps are added by the caller with serverTimestamp().
 */
export interface NewProfileDocumentInput {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  discountType: unknown;
  language: unknown;
}

export function buildNewProfileDocument(input: NewProfileDocumentInput): Record<string, unknown> {
  const displayName = (input.displayName || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  const email = (input.email || "").trim().slice(0, 200);
  const photoURL =
    typeof input.photoURL === "string" &&
    input.photoURL.startsWith("https://") &&
    input.photoURL.length <= 500
      ? input.photoURL
      : null;
  const discountType =
    input.discountType === "student" ||
    input.discountType === "senior" ||
    input.discountType === "pwd"
      ? input.discountType
      : "regular";
  return {
    uid: input.uid,
    displayName: displayName || "Marinduque Commuter",
    email,
    photoURL,
    role: "commuter",
    discountType,
    homeMunicipality: "Boac",
    language: input.language === "fil" ? "fil" : "en"
  };
}

const REQUIRED_PROFILE_KEYS = [
  "uid",
  "displayName",
  "email",
  "role",
  "discountType",
  "homeMunicipality",
  "language",
  "createdAt",
  "updatedAt"
] as const;

/**
 * True only when an existing cloud document contains every field required by
 * the current Firestore rules. Partial or empty documents must not be treated
 * as complete profiles.
 */
export function isCompleteProfileDocument(data: unknown): boolean {
  if (!isPlainObject(data)) return false;
  for (const key of REQUIRED_PROFILE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) return false;
  }
  return true;
}

function canonicalPendingValue(field: string, value: unknown): string {
  switch (field) {
    case "displayName":
      return `s:${typeof value === "string" ? value.trim().slice(0, 100) : ""}`;
    case "avatarDataUrl":
      return `s:${typeof value === "string" ? value : ""}`;
    case "discountType":
      return `s:${value === "student" || value === "senior" || value === "pwd" ? value : "regular"}`;
    case "homeMunicipality":
      return `s:${
        typeof value === "string" && (VALID_MUNICIPALITIES as readonly string[]).includes(value)
          ? value
          : "Boac"
      }`;
    case "homeBarangay":
      return `s:${typeof value === "string" ? value.trim().slice(0, 100) : ""}`;
    case "homeLat":
    case "homeLng": {
      const num = typeof value === "number" && Number.isFinite(value) ? value : null;
      return `n:${num === null ? "" : num.toFixed(6)}`;
    }
    case "language":
      return `s:${value === "fil" ? "fil" : "en"}`;
    default:
      return `s:${String(value ?? "")}`;
  }
}

/**
 * Decide whether a pending local profile write is safe to send to Firestore.
 *
 * - Remote is not newer than the base revision: proceed.
 * - Remote is newer but every pending field already matches the remote value:
 *   proceed (idempotent retry, no stale overwrite).
 * - Remote is newer and at least one pending field differs: conflict. The
 *   caller must preserve the local copy separately and adopt the cloud values.
 */
export function evaluateProfileWriteFreshness(input: {
  baseUpdatedAtMs: number;
  remoteUpdatedAtMs: number;
  pendingFields: readonly string[];
  localValues: Record<string, unknown>;
  remoteData: Record<string, unknown>;
}): ProfileWriteFreshness {
  const fields = input.pendingFields.filter((f) => typeof f === "string" && f.length > 0);
  if (fields.length === 0) return "proceed";
  const base = Number.isFinite(input.baseUpdatedAtMs) ? input.baseUpdatedAtMs : 0;
  const remote = Number.isFinite(input.remoteUpdatedAtMs) ? input.remoteUpdatedAtMs : 0;
  if (remote <= 0 || remote <= base) return "proceed";
  for (const field of fields) {
    const remoteHasField = Object.prototype.hasOwnProperty.call(input.remoteData, field);
    if (!remoteHasField) return "conflict";
    const localCanonical = canonicalPendingValue(field, input.localValues[field]);
    const remoteCanonical = canonicalPendingValue(field, input.remoteData[field]);
    if (localCanonical !== remoteCanonical) return "conflict";
  }
  return "proceed";
}

function extractErrorCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    return String((err as { code?: unknown }).code ?? "");
  }
  return "";
}

function extractErrorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message?: unknown }).message ?? "");
  }
  return String(err ?? "");
}

/** Classify any Firebase / Firestore / browser network error into a small set of kinds. */
export function classifyAccountSyncError(err: unknown): AccountSyncErrorKind {
  const combined = `${extractErrorCode(err)} ${extractErrorText(err)}`.toLowerCase();
  if (
    combined.includes("client is offline") ||
    combined.includes("network-request-failed") ||
    combined.includes("auth/network") ||
    combined.includes("failed to fetch") ||
    combined.includes("err_network") ||
    combined.includes("network error") ||
    combined.includes("offline")
  ) {
    return "offline";
  }
  if (
    combined.includes("deadline-exceeded") ||
    combined.includes("timed out") ||
    combined.includes("timeout")
  ) {
    return "timeout";
  }
  if (
    combined.includes("permission-denied") ||
    combined.includes("permission_denied") ||
    combined.includes("missing or insufficient permissions") ||
    combined.includes("firestore/permission")
  ) {
    return "permission";
  }
  if (
    combined.includes("user-token-expired") ||
    combined.includes("invalid-user-token") ||
    combined.includes("user-disabled") ||
    combined.includes("user-not-found") ||
    combined.includes("user-deleted") ||
    combined.includes("requires-recent-login") ||
    combined.includes("id-token-expired") ||
    combined.includes("unauthenticated") ||
    combined.includes("session expired") ||
    combined.includes("token expired") ||
    combined.includes("auth/user") ||
    combined.includes("auth/id-token")
  ) {
    return "auth_expired";
  }
  if (combined.includes("not-found") || combined.includes("no document to update")) {
    return "not_found";
  }
  if (combined.includes("invalid-argument") || combined.includes("validation")) {
    return "invalid";
  }
  if (
    combined.includes("unavailable") ||
    combined.includes("service unavailable") ||
    combined.includes("resource-exhausted") ||
    combined.includes("internal")
  ) {
    return "unavailable";
  }
  return "unknown";
}

const HANDBOOK_MESSAGES: Record<AccountSyncErrorKind, { en: string; fil: string }> = {
  offline: {
    en: "Changes saved locally. Waiting for connection.",
    fil: "Naka-save sa device ang mga pagbabago. Hinihintay ang koneksyon."
  },
  timeout: {
    en: "The connection is slow. Changes saved locally. Waiting for connection.",
    fil: "Mabagal ang koneksyon. Naka-save sa device ang mga pagbabago. Hinihintay ang koneksyon."
  },
  permission: {
    en: "Cloud access was blocked for this account. Check the cloud security rules, then try again.",
    fil: "Hindi pinayagan ang cloud access sa account na ito. Suriin ang cloud security rules, tapos subukan muli."
  },
  auth_expired: {
    en: "Your session expired. Please sign in again to continue syncing.",
    fil: "Nag-expire ang iyong session. Mag-sign in muli para magpatuloy ang sync."
  },
  unavailable: {
    en: "The cloud service is unavailable right now. Please try again in a moment.",
    fil: "Hindi available ang cloud service ngayon. Subukan muli maya-maya."
  },
  not_found: {
    en: "Account data was not found in the cloud. Please try again.",
    fil: "Hindi makita ang account data sa cloud. Subukan muli."
  },
  invalid: {
    en: "Some account data is not valid. Please check your input and try again.",
    fil: "May account data na hindi valid. Suriin ang iyong input at subukan muli."
  },
  unknown: {
    en: "Unable to sync. Please try again.",
    fil: "Hindi ma-sync. Pakisubukang muli."
  }
};

/**
 * Friendly message for each error kind. Never returns raw error codes, tokens,
 * stack traces, or credentials.
 */
export function getAccountSyncErrorMessage(kind: AccountSyncErrorKind, fil: boolean): string {
  const key = kind in HANDBOOK_MESSAGES ? kind : "unknown";
  return fil ? HANDBOOK_MESSAGES[key].fil : HANDBOOK_MESSAGES[key].en;
}

/** Reject with a timeout error if a promise does not settle in time. */
export function withTimeout<T>(promise: Promise<T>, ms: number, label = "request"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const error = Object.assign(new Error(`${label} timed out`), {
        code: "deadline-exceeded"
      });
      reject(error);
    }, Math.max(1, ms));
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** Format an account created/updated timestamp for the dashboard. */
export function formatAccountDate(
  ms: number | null | undefined,
  language: "en" | "fil"
): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleDateString(language === "fil" ? "fil-PH" : "en-PH", {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

// Phase 15.7 user-friendly account synchronization messages.
export const ACCOUNT_SYNC_USER_MESSAGES = {
  unableToConnect: "Unable to connect. Check your internet connection.",
  sessionExpired: "Your session has expired. Please sign in again.",
  changesSavedPending: "Changes saved locally. Cloud synchronization is pending.",
  profilePhotoSaveFailed: "Profile photo could not be saved. Please retry."
} as const;
