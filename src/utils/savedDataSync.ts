/**
 * Pure helpers for Phase 5 saved-item persistence:
 * - duplicate detection for saved places and ride logs
 * - queue reconciliation helpers
 * - plain status labels for the preferences / saved items interface
 *
 * No fake locations or records are created here.
 */
export interface PlaceLike {
  id: string;
  label: string;
  name: string;
  lat: number;
  lng: number;
}

export interface RideLogLike {
  id: string;
  startedAtMs: number;
  destinationName: string;
}

export type SavedDataSyncState =
  | "synced"
  | "pending"
  | "syncing"
  | "offline"
  | "error"
  | "local_only"
  | "idle";

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function roundCoord(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** Stable key for a real saved location. Coordinates must be finite. */
export function buildPlaceDedupeKey(place: {
  lat: number;
  lng: number;
  label?: string;
}): string | null {
  if (
    !Number.isFinite(place.lat) ||
    !Number.isFinite(place.lng) ||
    place.lat < -90 ||
    place.lat > 90 ||
    place.lng < -180 ||
    place.lng > 180
  ) {
    return null;
  }
  return `${roundCoord(place.lat)},${roundCoord(place.lng)}:${cleanText(place.label, 60).toLowerCase()}`;
}

/**
 * All identity keys for a real place (label key and name key). Used to prevent
 * uploading a duplicate of a place that already exists in another device's cloud copy.
 */
export function buildPlaceMatchKeys(place: {
  lat: number;
  lng: number;
  label?: string;
  name?: string;
}): string[] {
  const keys: string[] = [];
  const labelKey = buildPlaceDedupeKey({ lat: place.lat, lng: place.lng, label: place.label });
  if (labelKey) keys.push(`L:${labelKey}`);
  const name = cleanText(place.name, 160).toLowerCase();
  if (
    name &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng) &&
    place.lat >= -90 &&
    place.lat <= 90 &&
    place.lng >= -180 &&
    place.lng <= 180
  ) {
    keys.push(`N:${roundCoord(place.lat)},${roundCoord(place.lng)}:${name}`);
  }
  return keys;
}

/**
 * Find an existing saved place that represents the same real location so the
 * user does not get duplicate cards after repeated saves or cross-device sync.
 */
export function findDuplicateSavedPlace<T extends PlaceLike>(
  existing: readonly T[],
  candidate: { id?: string; label: string; name: string; lat: number; lng: number }
): T | null {
  const candidateId = typeof candidate.id === "string" ? candidate.id.trim() : "";
  const candidateLabel = cleanText(candidate.label, 60).toLowerCase();
  const candidateName = cleanText(candidate.name, 160).toLowerCase();
  const key = buildPlaceDedupeKey(candidate);
  for (const place of existing) {
    if (!place || typeof place.id !== "string") continue;
    if (candidateId && place.id === candidateId) return place;
    if (candidateLabel && cleanText(place.label, 60).toLowerCase() === candidateLabel) {
      return place;
    }
    if (key && buildPlaceDedupeKey(place) === key) return place;
    if (
      candidateName &&
      cleanText(place.name, 160).toLowerCase() === candidateName &&
      Math.abs((Number(place.lat) || 0) - candidate.lat) < 0.0001 &&
      Math.abs((Number(place.lng) || 0) - candidate.lng) < 0.0001
    ) {
      return place;
    }
  }
  return null;
}

/** Merge a remote saved place into local state only when no duplicate exists. */
export function mergeSavedPlaceIfNew<T extends PlaceLike>(
  existing: readonly T[],
  incoming: T
): { added: boolean; duplicateOf: T | null } {
  const duplicate = findDuplicateSavedPlace(existing, incoming);
  if (duplicate) return { added: false, duplicateOf: duplicate };
  return { added: true, duplicateOf: null };
}

/**
 * Ride log duplicate check: same ID, or same start within 1 second and same
 * destination name (the existing Phase 2 rule, extracted for reuse).
 */
export function isDuplicateRideLog(
  existing: readonly RideLogLike[],
  candidate: RideLogLike
): boolean {
  const dest = cleanText(candidate.destinationName, 160).toLowerCase();
  for (const log of existing) {
    if (!log) continue;
    if (log.id === candidate.id) return true;
    if (
      Math.abs((Number(log.startedAtMs) || 0) - candidate.startedAtMs) < 1000 &&
      cleanText(log.destinationName, 160).toLowerCase() === dest
    ) {
      return true;
    }
  }
  return false;
}

/** Filter out IDs whose cloud deletion is still pending so they never resurrect. */
export function excludePendingDeleteIds(
  ids: Iterable<string>,
  pendingIds: readonly string[]
): string[] {
  const blocked = new Set(pendingIds.map((id) => cleanText(id, 120)));
  const result: string[] = [];
  for (const id of ids) {
    if (!blocked.has(id)) result.push(id);
  }
  return result;
}

/** True when a remote ride log falls at or before a confirmed "clear all" time. */
export function isRideLogCoveredByClear(
  startedAtMs: number,
  rideLogsClearedAtMs: number
): boolean {
  if (!Number.isFinite(rideLogsClearedAtMs) || rideLogsClearedAtMs <= 0) return false;
  return Number.isFinite(startedAtMs) && startedAtMs <= rideLogsClearedAtMs;
}

const STATUS_LABELS: Record<SavedDataSyncState, { en: string; fil: string }> = {
  synced: { en: "All changes synchronized.", fil: "Naka-sync ang lahat ng pagbabago." },
  pending: {
    en: "Waiting for internet connection.",
    fil: "Hinihintay ang koneksyon sa internet."
  },
  syncing: { en: "Synchronizing changes.", fil: "Sine-sync ang mga pagbabago." },
  offline: { en: "Saved locally.", fil: "Naka-save sa device." },
  error: {
    en: "Synchronization failed. Retry.",
    fil: "Hindi na-sync. Subukan muli."
  },
  local_only: {
    en: "Saved locally.",
    fil: "Naka-save sa device."
  },
  idle: { en: "Saved locally.", fil: "Naka-save sa device." }
};

/** Clear sync status text for the preferences and saved items interface. */
export function getSavedDataSyncLabel(state: SavedDataSyncState, fil: boolean): string {
  const key = state in STATUS_LABELS ? state : "idle";
  return fil ? STATUS_LABELS[key].fil : STATUS_LABELS[key].en;
}

/**
 * Pick the correct saved-data status from real signals. Success is returned
 * only when the caller has a server-confirmed sync and nothing is pending.
 */
export function resolveSavedDataSyncState(input: {
  signedIn: boolean;
  offline: boolean;
  syncing: boolean;
  error: boolean;
  pendingChanges: boolean;
  lastConfirmedAtMs: number | null;
}): SavedDataSyncState {
  if (!input.signedIn) return "local_only";
  if (input.syncing) return "syncing";
  if (input.error) return "error";
  if (input.pendingChanges) return "pending";
  if (input.offline) return "offline";
  if (input.lastConfirmedAtMs && input.lastConfirmedAtMs > 0) return "synced";
  return "idle";
}
