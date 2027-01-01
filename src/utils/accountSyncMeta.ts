/**
 * Per-UID local metadata for Phase 4 account sync.
 *
 * Stored under `moryongo.accountSync.v1.<uid>` so one account can never read
 * another account's pending state. Server data in Firestore stays the source
 * of truth; this metadata only tracks last successful sync times, pending
 * preference snapshots, and preserved preference conflicts.
 */
import {
  buildCommuterPrefsSnapshot,
  type CommuterPrefsSnapshot
} from "./accountPersistence";

const ACCOUNT_SYNC_META_PREFIX = "moryongo.accountSync.v1.";
const PREFS_CONFLICT_PREFIX = "moryongo.prefsConflict.v1.";

export interface AccountSyncMeta {
  lastSuccessfulSyncAtMs: number;
  lastProfileSyncAtMs: number;
  lastPrefsSyncedAtMs: number;
  pendingPrefs: CommuterPrefsSnapshot | null;
  pendingPrefsAtMs: number;
  prefsBaseUpdatedAtMs: number;
}

const EMPTY_META: AccountSyncMeta = {
  lastSuccessfulSyncAtMs: 0,
  lastProfileSyncAtMs: 0,
  lastPrefsSyncedAtMs: 0,
  pendingPrefs: null,
  pendingPrefsAtMs: 0,
  prefsBaseUpdatedAtMs: 0
};

function safeUid(uid: string | null | undefined): string {
  if (!uid || typeof uid !== "string") return "";
  return uid.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
}

function getMetaKey(uid: string): string {
  return `${ACCOUNT_SYNC_META_PREFIX}${safeUid(uid) || "guest"}`;
}

function getPrefsConflictKey(uid: string): string {
  return `${PREFS_CONFLICT_PREFIX}${safeUid(uid) || "guest"}`;
}

function validMs(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
}

export function readAccountSyncMeta(uid: string | null | undefined): AccountSyncMeta {
  const safe = safeUid(uid);
  if (!safe || typeof window === "undefined") return { ...EMPTY_META };
  try {
    const raw = window.localStorage.getItem(getMetaKey(safe));
    if (!raw) return { ...EMPTY_META };
    const parsed = JSON.parse(raw) as Partial<AccountSyncMeta> | null;
    if (!parsed || typeof parsed !== "object") return { ...EMPTY_META };
    return {
      lastSuccessfulSyncAtMs: validMs(parsed.lastSuccessfulSyncAtMs),
      lastProfileSyncAtMs: validMs(parsed.lastProfileSyncAtMs),
      lastPrefsSyncedAtMs: validMs(parsed.lastPrefsSyncedAtMs),
      pendingPrefs: buildCommuterPrefsSnapshot(parsed.pendingPrefs),
      pendingPrefsAtMs: validMs(parsed.pendingPrefsAtMs),
      prefsBaseUpdatedAtMs:
        typeof parsed.prefsBaseUpdatedAtMs === "number" &&
        Number.isFinite(parsed.prefsBaseUpdatedAtMs) &&
        parsed.prefsBaseUpdatedAtMs >= 0
          ? parsed.prefsBaseUpdatedAtMs
          : 0
    };
  } catch {
    return { ...EMPTY_META };
  }
}

export function writeAccountSyncMeta(
  uid: string | null | undefined,
  meta: AccountSyncMeta
): boolean {
  const safe = safeUid(uid);
  if (!safe || typeof window === "undefined") return false;
  try {
    const payload: AccountSyncMeta = {
      lastSuccessfulSyncAtMs: validMs(meta.lastSuccessfulSyncAtMs),
      lastProfileSyncAtMs: validMs(meta.lastProfileSyncAtMs),
      lastPrefsSyncedAtMs: validMs(meta.lastPrefsSyncedAtMs),
      pendingPrefs: buildCommuterPrefsSnapshot(meta.pendingPrefs),
      pendingPrefsAtMs: validMs(meta.pendingPrefsAtMs),
      prefsBaseUpdatedAtMs:
        typeof meta.prefsBaseUpdatedAtMs === "number" &&
        Number.isFinite(meta.prefsBaseUpdatedAtMs) &&
        meta.prefsBaseUpdatedAtMs >= 0
          ? meta.prefsBaseUpdatedAtMs
          : 0
    };
    window.localStorage.setItem(getMetaKey(safe), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function markAccountSyncSuccess(
  uid: string | null | undefined,
  atMs: number,
  opts?: { profile?: boolean; prefs?: boolean }
): AccountSyncMeta {
  const meta = readAccountSyncMeta(uid);
  const at = validMs(atMs) || Date.now();
  const next: AccountSyncMeta = {
    ...meta,
    lastSuccessfulSyncAtMs: at
  };
  if (opts?.profile) {
    next.lastProfileSyncAtMs = at;
  }
  if (opts?.prefs) {
    next.lastPrefsSyncedAtMs = at;
    next.pendingPrefs = null;
    next.pendingPrefsAtMs = 0;
  }
  writeAccountSyncMeta(uid, next);
  return next;
}

export function markPendingCommuterPrefs(
  uid: string | null | undefined,
  snapshot: CommuterPrefsSnapshot,
  opts: { baseUpdatedAtMs: number; nowMs: number }
): AccountSyncMeta {
  const meta = readAccountSyncMeta(uid);
  const safeSnap = buildCommuterPrefsSnapshot(snapshot);
  if (!safeSnap) return meta;
  const next: AccountSyncMeta = {
    ...meta,
    pendingPrefs: safeSnap,
    pendingPrefsAtMs: validMs(opts.nowMs) || Date.now(),
    prefsBaseUpdatedAtMs:
      typeof opts.baseUpdatedAtMs === "number" &&
      Number.isFinite(opts.baseUpdatedAtMs) &&
      opts.baseUpdatedAtMs >= 0
        ? opts.baseUpdatedAtMs
        : 0
  };
  writeAccountSyncMeta(uid, next);
  return next;
}

/**
 * When another confirmed write from this device bumped the document's server
 * updatedAt, advance the pending preferences base so the next retry is not
 * mistaken for a cross-device conflict.
 */
export function bumpPendingPrefsBase(
  uid: string | null | undefined,
  atMs: number
): AccountSyncMeta {
  const meta = readAccountSyncMeta(uid);
  if (!meta.pendingPrefs) return meta;
  const at = validMs(atMs) || Date.now();
  if (at <= meta.prefsBaseUpdatedAtMs) return meta;
  const next: AccountSyncMeta = { ...meta, prefsBaseUpdatedAtMs: at };
  writeAccountSyncMeta(uid, next);
  return next;
}

export function clearPendingCommuterPrefs(
  uid: string | null | undefined,
  syncedAtMs: number
): AccountSyncMeta {
  const meta = readAccountSyncMeta(uid);
  const at = validMs(syncedAtMs) || Date.now();
  const next: AccountSyncMeta = {
    ...meta,
    pendingPrefs: null,
    pendingPrefsAtMs: 0,
    lastPrefsSyncedAtMs: at,
    lastSuccessfulSyncAtMs: at
  };
  writeAccountSyncMeta(uid, next);
  return next;
}

/** Preserve an unsynced local preferences snapshot that conflicts with newer cloud data. */
export function savePrefsConflict(
  uid: string | null | undefined,
  snapshot: CommuterPrefsSnapshot
): boolean {
  const safe = safeUid(uid);
  if (!safe || typeof window === "undefined") return false;
  const safeSnap = buildCommuterPrefsSnapshot(snapshot);
  if (!safeSnap) return false;
  try {
    window.localStorage.setItem(
      getPrefsConflictKey(safe),
      JSON.stringify({ savedAtMs: Date.now(), prefs: safeSnap })
    );
    return true;
  } catch {
    return false;
  }
}

export function readPrefsConflict(
  uid: string | null | undefined
): { savedAtMs: number; prefs: CommuterPrefsSnapshot } | null {
  const safe = safeUid(uid);
  if (!safe || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getPrefsConflictKey(safe));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAtMs?: number;
      prefs?: unknown;
    } | null;
    if (!parsed || typeof parsed !== "object") return null;
    const prefs = buildCommuterPrefsSnapshot(parsed.prefs);
    if (!prefs) return null;
    return {
      savedAtMs: validMs(parsed.savedAtMs),
      prefs
    };
  } catch {
    return null;
  }
}
