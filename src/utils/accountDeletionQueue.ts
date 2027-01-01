/**
 * Per-UID queue for explicit saved-item deletions and ride-log edits that still
 * need a server-confirmed Firestore write.
 *
 * Stored under `moryongo.pendingSavedData.v1.<uid>`. Entries are cleared only
 * after the matching Firestore operation resolves successfully. Guest mode has
 * no queue (no UID scope), so guest data is never uploaded.
 */
const QUEUE_PREFIX = "moryongo.pendingSavedData.v1.";

export interface PendingSavedPlaceDelete {
  id: string;
  atMs: number;
}

export interface PendingRideLogDelete {
  id: string;
  atMs: number;
}

export interface PendingAccountDeletes {
  placeDeletes: PendingSavedPlaceDelete[];
  rideLogDeletes: PendingRideLogDelete[];
  rideLogsClearedAtMs: number;
  rideLogUpdateIds: string[];
}

/** Always return fresh arrays so one account's queue can never share a default object. */
function emptyQueue(): PendingAccountDeletes {
  return {
    placeDeletes: [],
    rideLogDeletes: [],
    rideLogsClearedAtMs: 0,
    rideLogUpdateIds: []
  };
}

function safeUid(uid: string | null | undefined): string {
  if (!uid || typeof uid !== "string") return "";
  return uid.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
}

function keyFor(uid: string): string {
  return `${QUEUE_PREFIX}${safeUid(uid)}`;
}

function validMs(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function sanitizeId(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 120) : "";
}

function sanitizePlaceDeletes(raw: unknown): PendingSavedPlaceDelete[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: PendingSavedPlaceDelete[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const id = sanitizeId((item as { id?: unknown }).id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push({ id, atMs: validMs((item as { atMs?: unknown }).atMs) });
    if (list.length >= 200) break;
  }
  return list;
}

function sanitizeRideDeletes(raw: unknown): PendingRideLogDelete[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: PendingRideLogDelete[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const id = sanitizeId((item as { id?: unknown }).id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push({ id, atMs: validMs((item as { atMs?: unknown }).atMs) });
    if (list.length >= 300) break;
  }
  return list;
}

function sanitizeUpdateIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of raw) {
    const id = sanitizeId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push(id);
    if (list.length >= 300) break;
  }
  return list;
}

export function readPendingAccountDeletes(uid: string | null | undefined): PendingAccountDeletes {
  const safe = safeUid(uid);
  if (!safe || typeof window === "undefined") return emptyQueue();
  try {
    const raw = window.localStorage.getItem(keyFor(safe));
    if (!raw) return emptyQueue();
    const parsed = JSON.parse(raw) as Partial<PendingAccountDeletes> | null;
    if (!parsed || typeof parsed !== "object") return emptyQueue();
    return {
      placeDeletes: sanitizePlaceDeletes(parsed.placeDeletes),
      rideLogDeletes: sanitizeRideDeletes(parsed.rideLogDeletes),
      rideLogsClearedAtMs: validMs(parsed.rideLogsClearedAtMs),
      rideLogUpdateIds: sanitizeUpdateIds(parsed.rideLogUpdateIds)
    };
  } catch {
    return emptyQueue();
  }
}

export function writePendingAccountDeletes(
  uid: string | null | undefined,
  queue: PendingAccountDeletes
): boolean {
  const safe = safeUid(uid);
  if (!safe || typeof window === "undefined") return false;
  try {
    const payload: PendingAccountDeletes = {
      placeDeletes: sanitizePlaceDeletes(queue.placeDeletes),
      rideLogDeletes: sanitizeRideDeletes(queue.rideLogDeletes),
      rideLogsClearedAtMs: validMs(queue.rideLogsClearedAtMs),
      rideLogUpdateIds: sanitizeUpdateIds(queue.rideLogUpdateIds)
    };
    window.localStorage.setItem(keyFor(safe), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function hasPendingAccountDeletes(uid: string | null | undefined): boolean {
  const q = readPendingAccountDeletes(uid);
  return (
    q.placeDeletes.length > 0 ||
    q.rideLogDeletes.length > 0 ||
    q.rideLogsClearedAtMs > 0 ||
    q.rideLogUpdateIds.length > 0
  );
}

export function queuePlaceDelete(
  uid: string | null | undefined,
  id: string,
  nowMs: number = Date.now()
): boolean {
  const clean = sanitizeId(id);
  if (!safeUid(uid) || !clean) return false;
  const q = readPendingAccountDeletes(uid);
  if (q.placeDeletes.some((x) => x.id === clean)) return true;
  q.placeDeletes.push({ id: clean, atMs: validMs(nowMs) || Date.now() });
  return writePendingAccountDeletes(uid, q);
}

export function removePlaceDelete(uid: string | null | undefined, id: string): boolean {
  const clean = sanitizeId(id);
  if (!safeUid(uid) || !clean) return false;
  const q = readPendingAccountDeletes(uid);
  const next = q.placeDeletes.filter((x) => x.id !== clean);
  if (next.length === q.placeDeletes.length) return true;
  return writePendingAccountDeletes(uid, { ...q, placeDeletes: next });
}

export function queueRideLogDelete(
  uid: string | null | undefined,
  id: string,
  nowMs: number = Date.now()
): boolean {
  const clean = sanitizeId(id);
  if (!safeUid(uid) || !clean) return false;
  const q = readPendingAccountDeletes(uid);
  if (!q.rideLogDeletes.some((x) => x.id === clean)) {
    q.rideLogDeletes.push({ id: clean, atMs: validMs(nowMs) || Date.now() });
  }
  q.rideLogUpdateIds = q.rideLogUpdateIds.filter((x) => x !== clean);
  return writePendingAccountDeletes(uid, q);
}

export function removeRideLogDelete(uid: string | null | undefined, id: string): boolean {
  const clean = sanitizeId(id);
  if (!safeUid(uid) || !clean) return false;
  const q = readPendingAccountDeletes(uid);
  const next = q.rideLogDeletes.filter((x) => x.id !== clean);
  if (next.length === q.rideLogDeletes.length) return true;
  return writePendingAccountDeletes(uid, { ...q, rideLogDeletes: next });
}

/**
 * User asked to clear all local ride logs at `nowMs`. Cloud logs started at or
 * before that time are removed; later logs from other devices are kept.
 */
export function markAllRideLogsCleared(
  uid: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!safeUid(uid)) return false;
  const q = readPendingAccountDeletes(uid);
  const at = validMs(nowMs) || Date.now();
  return writePendingAccountDeletes(uid, {
    ...q,
    rideLogDeletes: [],
    rideLogUpdateIds: [],
    rideLogsClearedAtMs: Math.max(q.rideLogsClearedAtMs, at)
  });
}

export function clearRideLogsClearedMarker(uid: string | null | undefined): boolean {
  if (!safeUid(uid)) return false;
  const q = readPendingAccountDeletes(uid);
  if (q.rideLogsClearedAtMs === 0) return true;
  return writePendingAccountDeletes(uid, { ...q, rideLogsClearedAtMs: 0 });
}

export function queueRideLogUpdate(uid: string | null | undefined, id: string): boolean {
  const clean = sanitizeId(id);
  if (!safeUid(uid) || !clean) return false;
  const q = readPendingAccountDeletes(uid);
  if (q.rideLogUpdateIds.includes(clean)) return true;
  if (q.rideLogDeletes.some((x) => x.id === clean)) return true;
  q.rideLogUpdateIds.push(clean);
  return writePendingAccountDeletes(uid, q);
}

export function removeRideLogUpdate(uid: string | null | undefined, id: string): boolean {
  const clean = sanitizeId(id);
  if (!safeUid(uid) || !clean) return false;
  const q = readPendingAccountDeletes(uid);
  const next = q.rideLogUpdateIds.filter((x) => x !== clean);
  if (next.length === q.rideLogUpdateIds.length) return true;
  return writePendingAccountDeletes(uid, { ...q, rideLogUpdateIds: next });
}
