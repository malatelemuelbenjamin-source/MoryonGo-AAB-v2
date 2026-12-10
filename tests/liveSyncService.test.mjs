import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  listRemoteSharedSessions,
  publishLiveSessionUpdate,
  subscribeRemoteSharedSessions
} from "/tmp/moryongo-live-sync.bundle.mjs";

const values = new Map();
const listeners = new Map();
const messages = [];
const channels = [];

globalThis.window = {
  localStorage: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  },
  addEventListener: (name, callback) => listeners.set(name, callback),
  removeEventListener: (name) => listeners.delete(name)
};
globalThis.BroadcastChannel = class {
  constructor() { this.listeners = new Set(); channels.push(this); }
  postMessage(message) { messages.push(message); }
  addEventListener(_name, callback) { this.listeners.add(callback); }
  removeEventListener(_name, callback) { this.listeners.delete(callback); }
};

const record = { session_id: "session_1", latitude: 13.44661, longitude: 121.84173, sequence_number: 1 };
const session = { sessionId: "session_1", sharingEnabled: true, allowedAudience: "community_live" };
const key = "moryongo.sharedLiveSessions.v1";

describe("cross-tab GPS privacy", () => {
  beforeEach(() => { values.clear(); messages.length = 0; });

  it("never stores or broadcasts monitor-only or private GPS data", () => {
    for (const audience of ["authorized_monitors", "private_only"]) {
      assert.equal(publishLiveSessionUpdate(record, { ...session, allowedAudience: audience }), false);
      assert.equal(Object.values(JSON.parse(values.get(key) || "{}")).length, 0);
      assert.equal(messages.some((message) => message.type === "upsert"), false);
    }
  });

  it("allows an explicitly shared community session", () => {
    assert.equal(publishLiveSessionUpdate(record, session), true);
    assert.equal(JSON.parse(values.get(key)).session_1.session.allowedAudience, "community_live");
    assert.equal(messages.at(-1).type, "upsert");
  });

  it("purges old restricted entries and rejects restricted channel messages", () => {
    const restricted = { tabId: "another_tab", record, session: { ...session, allowedAudience: "authorized_monitors" }, updatedAtMs: Date.now() };
    values.set(key, JSON.stringify({ session_1: restricted }));
    assert.deepEqual(listRemoteSharedSessions(), []);
    assert.deepEqual(JSON.parse(values.get(key)), {});
    let visible = [];
    const unsubscribe = subscribeRemoteSharedSessions((next) => { visible = next; });
    const channel = channels.at(-1);
    for (const callback of channel.listeners) callback({ data: { type: "upsert", tabId: "another_tab", sessionId: "session_1", envelope: restricted } });
    assert.deepEqual(visible, []);
    const community = { ...restricted, session };
    for (const callback of channel.listeners) callback({ data: { type: "upsert", tabId: "another_tab", sessionId: "session_1", envelope: community } });
    assert.equal(visible.length, 1);
    unsubscribe();
  });
});
