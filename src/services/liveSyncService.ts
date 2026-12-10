import type { LiveMonitorSession, LogicalLocationRecord } from "../types/moryon";
import { shouldAcceptIncomingSyncRecord, validateCoordinate } from "../utils/gpsEngine";

const CHANNEL_NAME = "moryongo.livegps.sync.v1";
const SHARED_SESSIONS_KEY = "moryongo.sharedLiveSessions.v1";
const OFFLINE_QUEUE_KEY = "moryongo.offlineGpsQueue.v1";
const MAX_SHARED_AGE_MS = 15 * 60 * 1000;
const MAX_OFFLINE_QUEUE = 120;

export interface SyncedLiveSessionEnvelope {
  tabId: string;
  record: LogicalLocationRecord;
  session: Omit<LiveMonitorSession, "isOwnSession">;
  updatedAtMs: number;
}

interface ChannelMessage {
  type: "upsert" | "remove";
  tabId: string;
  sessionId: string;
  envelope?: SyncedLiveSessionEnvelope;
}

function createTabId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const CURRENT_TAB_ID = createTabId();

function readSharedMap(): Record<string, SyncedLiveSessionEnvelope> {
  try {
    const raw = window.localStorage.getItem(SHARED_SESSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const now = Date.now();
    const cleaned: Record<string, SyncedLiveSessionEnvelope> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, SyncedLiveSessionEnvelope>)) {
      if (!v || !v.record || !v.session) continue;
      if (now - (v.updatedAtMs || 0) > MAX_SHARED_AGE_MS) continue;
      if (!validateCoordinate(v.record.latitude, v.record.longitude).valid) continue;
      if (!v.session.sharingEnabled || v.session.allowedAudience !== "community_live") continue;
      cleaned[k] = v;
    }
    if (Object.keys(cleaned).length !== Object.keys(parsed).length) writeSharedMap(cleaned);
    return cleaned;
  } catch {
    return {};
  }
}

function writeSharedMap(map: Record<string, SyncedLiveSessionEnvelope>): void {
  try {
    window.localStorage.setItem(SHARED_SESSIONS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota / private browsing errors
  }
}

export function readOfflineSyncQueue(): LogicalLocationRecord[] {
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
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // ignore storage errors
  }
  return q;
}

let sharedChannel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

/**
 * Publishes explicitly public community sessions to same-origin browser tabs.
 * Monitor-only sessions cannot be protected by a browser channel and must not be published.
 */
export function publishLiveSessionUpdate(
  record: LogicalLocationRecord,
  session: Omit<LiveMonitorSession, "isOwnSession">
): boolean {
  if (!session.sharingEnabled || session.allowedAudience !== "community_live") {
    removeLiveSessionUpdate(session.sessionId);
    return false;
  }
  if (!validateCoordinate(record.latitude, record.longitude).valid) return false;

  const map = readSharedMap();
  const existing = map[session.sessionId];
  if (existing && !shouldAcceptIncomingSyncRecord(existing.record, record)) {
    return false;
  }

  const envelope: SyncedLiveSessionEnvelope = {
    tabId: CURRENT_TAB_ID,
    record,
    session,
    updatedAtMs: Date.now()
  };
  map[session.sessionId] = envelope;
  writeSharedMap(map);

  const ch = getChannel();
  if (ch) {
    try {
      const msg: ChannelMessage = {
        type: "upsert",
        tabId: CURRENT_TAB_ID,
        sessionId: session.sessionId,
        envelope
      };
      ch.postMessage(msg);
    } catch {
      // ignore closed channel
    }
  }
  return true;
}

export function removeLiveSessionUpdate(sessionId: string): void {
  if (!sessionId) return;
  const map = readSharedMap();
  if (map[sessionId]) {
    delete map[sessionId];
    writeSharedMap(map);
  }
  const ch = getChannel();
  if (ch) {
    try {
      const msg: ChannelMessage = {
        type: "remove",
        tabId: CURRENT_TAB_ID,
        sessionId
      };
      ch.postMessage(msg);
    } catch {
      // ignore closed channel
    }
  }
}

export function listRemoteSharedSessions(): LiveMonitorSession[] {
  const map = readSharedMap();
  return Object.values(map)
    .filter((env) => env.tabId !== CURRENT_TAB_ID)
    .map((env) => ({
      ...env.session,
      isOwnSession: false
    }));
}

export function subscribeRemoteSharedSessions(
  onUpdate: (sessions: LiveMonitorSession[]) => void
): () => void {
  const cache = new Map<string, SyncedLiveSessionEnvelope>();

  const hydrate = () => {
    const map = readSharedMap();
    cache.clear();
    for (const [k, env] of Object.entries(map)) {
      if (env.tabId !== CURRENT_TAB_ID) cache.set(k, env);
    }
    onUpdate(Array.from(cache.values()).map((e) => ({ ...e.session, isOwnSession: false })));
  };

  hydrate();

  const ch = getChannel();
  const onMsg = (evt: MessageEvent<ChannelMessage>) => {
    const data = evt.data;
    if (!data || data.tabId === CURRENT_TAB_ID) return;
    if (data.type === "remove") {
      if (cache.delete(data.sessionId)) {
        onUpdate(Array.from(cache.values()).map((e) => ({ ...e.session, isOwnSession: false })));
      }
      return;
    }
    if (data.type === "upsert" && data.envelope) {
      const env = data.envelope;
      if (!env.session?.sharingEnabled || env.session.allowedAudience !== "community_live" || !env.record || !validateCoordinate(env.record.latitude, env.record.longitude).valid) {
        cache.delete(data.sessionId);
      } else {
        const prev = cache.get(data.sessionId);
        if (prev && !shouldAcceptIncomingSyncRecord(prev.record, env.record)) {
          return;
        }
        cache.set(data.sessionId, env);
      }
      onUpdate(Array.from(cache.values()).map((e) => ({ ...e.session, isOwnSession: false })));
    }
  };

  const onStorage = (evt: StorageEvent) => {
    if (evt.key === SHARED_SESSIONS_KEY) hydrate();
  };

  ch?.addEventListener("message", onMsg);
  window.addEventListener("storage", onStorage);

  return () => {
    ch?.removeEventListener("message", onMsg);
    window.removeEventListener("storage", onStorage);
  };
}
