import type { LiveMonitorSession, LogicalLocationRecord } from "../types/moryon";
import { shouldAcceptIncomingSyncRecord, validateCoordinate } from "../utils/gpsEngine";

const SHARED_SESSIONS_KEY = "moryongo.sharedLiveSessions.v1";
const OFFLINE_QUEUE_KEY = "moryongo.offlineGpsQueue.v1";
const MAX_OFFLINE_QUEUE = 120;

export interface SyncedLiveSessionEnvelope {
  tabId: string;
  record: LogicalLocationRecord;
  session: Omit<LiveMonitorSession, "isOwnSession">;
  updatedAtMs: number;
}

export const CURRENT_TAB_ID = `private_${Date.now().toString(36)}`;

function purgeSharedSessionsStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SHARED_SESSIONS_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearAllLiveSyncStorage(): void {
  purgeSharedSessionsStorage();
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function readOfflineSyncQueue(): LogicalLocationRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LogicalLocationRecord[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineLocationRecord(record: LogicalLocationRecord): number {
  if (typeof window === "undefined") return 0;
  if (!validateCoordinate(record.latitude, record.longitude).valid) {
    return readOfflineSyncQueue().length;
  }
  const q = readOfflineSyncQueue();
  const last = q[q.length - 1];
  if (last && last.session_id === record.session_id && !shouldAcceptIncomingSyncRecord(last, record)) {
    return q.length;
  }
  const next = [...q, record].slice(-MAX_OFFLINE_QUEUE);
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next.length;
}

export function flushOfflineLocationQueue(): LogicalLocationRecord[] {
  const q = readOfflineSyncQueue();
  if (!q.length) return [];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return q;
}

/**
 * Privacy Lock: Live user coordinates and direction are strictly private to the signed-in
 * user's own session and are NEVER published to shared storage or other users.
 */
export function publishLiveSessionUpdate(
  _record: LogicalLocationRecord,
  _session: Omit<LiveMonitorSession, "isOwnSession">
): boolean {
  void _record;
  void _session;
  purgeSharedSessionsStorage();
  return false;
}

export function removeLiveSessionUpdate(_sessionId: string): void {
  void _sessionId;
  purgeSharedSessionsStorage();
}

export function listRemoteSharedSessions(): LiveMonitorSession[] {
  purgeSharedSessionsStorage();
  return [];
}

export function subscribeRemoteSharedSessions(
  onUpdate: (sessions: LiveMonitorSession[]) => void
): () => void {
  purgeSharedSessionsStorage();
  onUpdate([]);
  return () => {};
}
