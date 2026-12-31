import type { CommuterDiscountType } from "../context/AuthContext";
import type { MunicipalityName } from "../types/weather";
import { sanitizeAvatarDataUrl } from "./avatarUpload";
import { normalizeHomeCoords } from "./homeOrigin";

const PROFILE_BACKUP_PREFIX = "moryongo.profile.v1.";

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
}

function getProfileBackupKey(uid: string): string {
  const safe = (uid || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return `${PROFILE_BACKUP_PREFIX}${safe || "guest"}`;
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
      pendingCloudSync: Boolean(parsed.pendingCloudSync)
    };
  } catch {
    return null;
  }
}

export function writeStoredProfileBackup(backup: StoredProfileBackup): boolean {
  if (!backup.uid || typeof window === "undefined") return false;
  try {
    const coords = normalizeHomeCoords(backup.homeLat, backup.homeLng);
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
      pendingCloudSync: Boolean(backup.pendingCloudSync)
    };
    window.localStorage.setItem(getProfileBackupKey(backup.uid), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
