import type { CommuterDiscountType } from "../context/AuthContext";
import type { MunicipalityName } from "../types/weather";
import { sanitizeAvatarDataUrl } from "./avatarUpload";
import { normalizeHomeCoords } from "./homeOrigin";

const PROFILE_BACKUP_PREFIX = "moryongo.profile.v1.";
const PROFILE_CONFLICT_PREFIX = "moryongo.profileConflict.v1.";

const PENDING_SYNC_FIELDS = [
  "displayName",
  "avatarDataUrl",
  "discountType",
  "homeMunicipality",
  "homeBarangay",
  "homeLat",
  "homeLng",
  "language"
] as const;

export type PendingProfileSyncField = (typeof PENDING_SYNC_FIELDS)[number];

const VALID_MUNICIPALITIES: readonly MunicipalityName[] = [
  "Boac",
  "Mogpog",
  "Gasan",
  "Buenavista",
  "Torrijos",
  "Santa Cruz"
];

export interface StoredProfileBackup {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  avatarDataUrl: string | null;
  discountType: CommuterDiscountType;
  homeMunicipality: MunicipalityName;
  homeBarangay: string | null;
  homeLat: number | null;
  homeLng: number | null;
  language: "en" | "fil";
  updatedAtMs: number;
  pendingCloudSync?: boolean;
  /** Fields that were changed locally and still need to be written to Firestore. */
  pendingFields?: PendingProfileSyncField[];
  /** Device time (ms) when the local edit was made. */
  pendingSyncAtMs?: number;
  /** Cloud `updatedAt` (ms) that the pending local edits were based on. 0 = unknown. */
  baseUpdatedAtMs?: number;
}

function getProfileBackupKey(uid: string): string {
  const safe = (uid || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return `${PROFILE_BACKUP_PREFIX}${safe || "guest"}`;
}

function getProfileConflictKey(uid: string): string {
  const safe = (uid || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return `${PROFILE_CONFLICT_PREFIX}${safe || "guest"}`;
}

function sanitizePendingFields(raw: unknown): PendingProfileSyncField[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const allowed = new Set<string>(PENDING_SYNC_FIELDS);
  const seen = new Set<string>();
  const list: PendingProfileSyncField[] = [];
  for (const item of raw) {
    if (typeof item === "string" && allowed.has(item) && !seen.has(item)) {
      seen.add(item);
      list.push(item as PendingProfileSyncField);
    }
  }
  return list.length > 0 ? list : undefined;
}

function sanitizeTimestamp(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : undefined;
}

export function readStoredProfileBackup(
  uid: string | null | undefined
): StoredProfileBackup | null {
  if (!uid || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getProfileBackupKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredProfileBackup> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.uid === "string" && parsed.uid !== uid) return null;
    const displayName =
      typeof parsed.displayName === "string" && parsed.displayName.trim().length > 0
        ? parsed.displayName.trim().slice(0, 100)
        : "";
    if (!displayName) return null;
    const discountType: CommuterDiscountType =
      parsed.discountType === "student" ||
      parsed.discountType === "senior" ||
      parsed.discountType === "pwd"
        ? parsed.discountType
        : "regular";
    const homeMunicipality: MunicipalityName = VALID_MUNICIPALITIES.includes(
      parsed.homeMunicipality as MunicipalityName
    )
      ? (parsed.homeMunicipality as MunicipalityName)
      : "Boac";
    const homeBarangay =
      typeof parsed.homeBarangay === "string" && parsed.homeBarangay.trim().length > 0
        ? parsed.homeBarangay.trim().slice(0, 100)
        : null;
    const coords = normalizeHomeCoords(parsed.homeLat, parsed.homeLng);
    const photoURL =
      typeof parsed.photoURL === "string" &&
      parsed.photoURL.startsWith("https://") &&
      parsed.photoURL.length <= 500
        ? parsed.photoURL
        : null;
    return {
      uid,
      displayName,
      email: typeof parsed.email === "string" ? parsed.email.trim() : "",
      photoURL,
      avatarDataUrl: sanitizeAvatarDataUrl(parsed.avatarDataUrl),
      discountType,
      homeMunicipality,
      homeBarangay,
      homeLat: coords ? coords.lat : null,
      homeLng: coords ? coords.lng : null,
      language: parsed.language === "fil" ? "fil" : "en",
      updatedAtMs: typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : 0,
      pendingCloudSync: Boolean(parsed.pendingCloudSync),
      pendingFields: sanitizePendingFields(parsed.pendingFields),
      pendingSyncAtMs: sanitizeTimestamp(parsed.pendingSyncAtMs),
      baseUpdatedAtMs: sanitizeTimestamp(parsed.baseUpdatedAtMs)
    };
  } catch {
    return null;
  }
}

export function writeStoredProfileBackup(backup: StoredProfileBackup): boolean {
  if (!backup.uid || typeof window === "undefined") return false;
  try {
    const coords = normalizeHomeCoords(backup.homeLat, backup.homeLng);
    const pendingFields = backup.pendingCloudSync
      ? sanitizePendingFields(backup.pendingFields)
      : undefined;
    const payload: StoredProfileBackup = {
      uid: backup.uid,
      displayName: backup.displayName.trim().slice(0, 100) || "Marinduque Commuter",
      email: backup.email.trim(),
      photoURL:
        backup.photoURL && backup.photoURL.startsWith("https://") && backup.photoURL.length <= 500
          ? backup.photoURL
          : null,
      avatarDataUrl: sanitizeAvatarDataUrl(backup.avatarDataUrl),
      discountType: backup.discountType,
      homeMunicipality: backup.homeMunicipality,
      homeBarangay:
        backup.homeBarangay && backup.homeBarangay.trim().length > 0
          ? backup.homeBarangay.trim().slice(0, 100)
          : null,
      homeLat: coords ? coords.lat : null,
      homeLng: coords ? coords.lng : null,
      language: backup.language === "fil" ? "fil" : "en",
      updatedAtMs: backup.updatedAtMs || Date.now(),
      pendingCloudSync: Boolean(backup.pendingCloudSync),
      ...(pendingFields ? { pendingFields } : {}),
      ...(backup.pendingCloudSync && sanitizeTimestamp(backup.pendingSyncAtMs) !== undefined
        ? { pendingSyncAtMs: sanitizeTimestamp(backup.pendingSyncAtMs) }
        : {}),
      ...(sanitizeTimestamp(backup.baseUpdatedAtMs) !== undefined
        ? { baseUpdatedAtMs: sanitizeTimestamp(backup.baseUpdatedAtMs) }
        : {})
    };
    window.localStorage.setItem(getProfileBackupKey(backup.uid), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Preserve an unsynced local profile version that conflicts with newer cloud
 * data. Kept under its own key; never auto-uploaded, never deleted silently.
 */
export function writeStoredProfileConflict(
  uid: string,
  backup: StoredProfileBackup
): boolean {
  if (!uid || typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(
      getProfileConflictKey(uid),
      JSON.stringify({
        savedAtMs: Date.now(),
        profile: backup
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function readStoredProfileConflict(
  uid: string | null | undefined
): { savedAtMs: number; profile: Partial<StoredProfileBackup> } | null {
  if (!uid || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getProfileConflictKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAtMs?: number;
      profile?: Partial<StoredProfileBackup>;
    } | null;
    if (!parsed || typeof parsed !== "object" || !parsed.profile) return null;
    return {
      savedAtMs: typeof parsed.savedAtMs === "number" ? parsed.savedAtMs : 0,
      profile: parsed.profile
    };
  } catch {
    return null;
  }
}
