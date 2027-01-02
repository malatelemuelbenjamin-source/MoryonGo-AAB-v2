import assert from "node:assert/strict";
import { describe, it } from "node:test";

// Set up an isolated browser-like storage shim for testing liveSyncService in Node
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    }
  }
};

const {
  clearAllLiveSyncStorage,
  enqueueOfflineLocationRecord,
  listRemoteSharedSessions,
  publishLiveSessionUpdate,
  readOfflineSyncQueue,
  subscribeRemoteSharedSessions
} = await import("./.bundles/liveSyncService.bundle.mjs");

describe("Live GPS Privacy Lock (Signed-In Owner Only)", () => {
  it("never publishes live user coordinates or direction to shared storage or subscribers", () => {
    // Seed a legacy shared session key to simulate older local storage state
    window.localStorage.setItem(
      "moryongo.sharedLiveSessions.v1",
      JSON.stringify({
        legacy_sess: {
          tabId: "other_tab",
          updatedAtMs: Date.now(),
          record: {
            session_id: "legacy_sess",
            user_id: "other_user",
            latitude: 13.4466,
            longitude: 121.8417,
            accuracy: 8,
            timestamp: Date.now(),
            sequence_number: 1,
            sharing_enabled: true,
            allowed_audience: "community_live"
          },
          session: {
            sessionId: "legacy_sess",
            userId: "other_user",
            displayName: "Other Rider",
            sharingEnabled: true,
            allowedAudience: "community_live",
            latitude: 13.4466,
            longitude: 121.8417,
            heading: 90
          }
        }
      })
    );

    // Listing remote shared sessions immediately purges legacy data and returns []
    assert.deepEqual(listRemoteSharedSessions(), []);
    assert.equal(window.localStorage.getItem("moryongo.sharedLiveSessions.v1"), null);

    // Attempting to publish even with sharingEnabled=true must be blocked and return false
    const published = publishLiveSessionUpdate(
      {
        session_id: "own_sess",
        user_id: "uid_123",
        latitude: 13.4466,
        longitude: 121.8417,
        accuracy: 6,
        speed: 5.5,
        heading: 42,
        timestamp: Date.now(),
        sequence_number: 2,
        sharing_enabled: true,
        allowed_audience: "community_live"
      },
      {
        sessionId: "own_sess",
        userId: "uid_123",
        displayName: "Private User",
        tripCode: "MRQ-1234",
        mode: "jeepney",
        vehicleType: "jeepney",
        municipality: "Boac",
        originName: "Boac",
        destinationName: "Mogpog",
        latitude: 13.4466,
        longitude: 121.8417,
        accuracy: 6,
        speed: 19.8,
        heading: 42,
        distanceKm: 0.4,
        farePhp: 13,
        pointCount: 2,
        status: "active",
        sharingEnabled: true,
        allowedAudience: "community_live",
        startedAtMs: Date.now() - 10_000,
        lastUpdatedAtMs: Date.now(),
        elapsedSec: 10
      }
    );

    assert.equal(published, false);
    assert.equal(window.localStorage.getItem("moryongo.sharedLiveSessions.v1"), null);
    assert.deepEqual(listRemoteSharedSessions(), []);

    let callbackSessions = null;
    const unsub = subscribeRemoteSharedSessions((sessions) => {
      callbackSessions = sessions;
    });
    assert.deepEqual(callbackSessions, []);
    unsub();
  });

  it("clears offline GPS sync queue cleanly on sign-out or account switch", () => {
    const count = enqueueOfflineLocationRecord({
      session_id: "own_sess_2",
      user_id: "uid_123",
      latitude: 13.4466,
      longitude: 121.8417,
      accuracy: 10,
      speed: null,
      heading: null,
      timestamp: Date.now(),
      sequence_number: 1,
      sharing_enabled: false,
      allowed_audience: "private_only"
    });
    assert.equal(count, 1);
    assert.equal(readOfflineSyncQueue().length, 1);

    clearAllLiveSyncStorage();
    assert.equal(readOfflineSyncQueue().length, 0);
  });
});
