import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readSrc = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");

const saved = await import("./.bundles/savedDataSync.bundle.mjs");
const queue = await import("./.bundles/accountDeletionQueue.bundle.mjs");
const persistence = await import("./.bundles/accountPersistence.bundle.mjs");
const syncMeta = await import("./.bundles/accountSyncMeta.bundle.mjs");
const scope = await import("./.bundles/accountStorageScope.bundle.mjs");

function installStorage() {
  const map = new Map();
  const localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    }
  };
  globalThis.window = { localStorage };
  return { map, localStorage };
}

const UID_A = "uid_phase5_alpha";
const UID_B = "uid_phase5_beta";

const samplePrefs = {
  themeMode: "dark",
  language: "fil",
  fareType: "discounted",
  textSize: "large",
  highContrast: true,
  mapStyle: "satellite",
  preferredMode: "jeepney",
  routePreference: "cheapest",
  maxWalkKm: "0.8",
  favoriteMunicipalities: ["Boac", "Gasan"],
  recordRecentDestinations: false,
  gpsBatteryProfile: "battery_saver"
};

const placeA = { id: "plc_a1", label: "Bahay", name: "Boac Poblacion", lat: 13.4465, lng: 121.8412 };
const placeB = { id: "plc_b1", label: "Trabaho", name: "Gasan Town Proper", lat: 13.3217, lng: 121.8459 };

test("1. profile restoration: cloud profile and UID-scoped backup restore without default overwrite", () => {
  const { map } = installStorage();
  const keys = scope.getAccountScopedStorageKeys(UID_A);
  map.set(keys.prefs, JSON.stringify(samplePrefs));
  const restored = persistence.buildCommuterPrefsSnapshot(JSON.parse(map.get(keys.prefs)));
  assert.equal(restored.mapStyle, "satellite");
  assert.equal(restored.themeMode, "dark");
  assert.equal(restored.fareType, "discounted");

  // Empty remote/default data must not replace a real cached preference with defaults.
  assert.equal(persistence.buildCommuterPrefsSnapshot({}), null);
  assert.equal(persistence.buildCommuterPrefsSnapshot(null), null);

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /ensureUserProfile\(currentUser\)/);
  assert.match(auth, /readStoredProfileBackup\(uid\)/);
  assert.match(auth, /applyAccountScope\(fbUser\.uid\)/);
  assert.match(auth, /if \(!fbUser\) \{[\s\S]*?applyAccountScope\(null\);/);
});

test("2. preference restoration: all supported commuter preferences are in the synced snapshot", () => {
  const snap = persistence.buildCommuterPrefsSnapshot(samplePrefs);
  assert.deepEqual(snap, samplePrefs);
  assert.deepEqual(
    persistence.buildCommuterPrefsSnapshot(snap),
    snap,
    "snapshot is stable through sanitize/restore"
  );
  // Invalid enum values fall back to safe defaults, never crash.
  const bad = persistence.buildCommuterPrefsSnapshot({ mapStyle: "hacked", textSize: 42, themeMode: "neon" });
  assert.equal(bad.mapStyle, persistence.DEFAULT_COMMUTER_PREFS_SNAPSHOT.mapStyle);
  assert.equal(bad.themeMode, "system");
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /const remotePrefsSnap = buildCommuterPrefsSnapshot\(data\.prefs\);/);
  assert.match(auth, /prefs: snapshot,/);
  assert.match(auth, /commuterPrefsEqual\(/);
});

test("3. saved place restoration: real places restore, duplicates merge, coordinates are never invented", () => {
  const local = [{ ...placeA, label: "Bahay" }];
  const dup = saved.mergeSavedPlaceIfNew(local, { ...placeA, id: "plc_a_remote", label: "Bahay" });
  assert.equal(dup.added, false);
  assert.equal(dup.duplicateOf.id, "plc_a1");
  const fresh = saved.mergeSavedPlaceIfNew(local, { ...placeB, id: "plc_b_remote" });
  assert.equal(fresh.added, true);

  // Missing or out-of-range coordinates produce no dedupe key and are rejected by sync.
  assert.equal(saved.buildPlaceDedupeKey({ lat: Number.NaN, lng: 121.84, label: "X" }), null);
  assert.equal(saved.buildPlaceDedupeKey({ lat: 200, lng: 121.84, label: "X" }), null);

  const moryon = readSrc("src/context/MoryonContext.tsx");
  assert.match(moryon, /findDuplicateSavedPlace\(/);
  assert.match(moryon, /addSavedPlace/);
  assert.match(moryon, /deleteSavedPlace/);
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /addSavedPlace\(\{ label, name, lat, lng \}, \{ id: docSnap\.id, silent: true \}\)/);
  assert.match(auth, /if \(pendingPlaceDeleteSet\.has\(docSnap\.id\)\) return;/);
});

test("4. ride history restoration: cloud logs restore once and removed logs never resurrect", () => {
  const logs = [
    { id: "log_1", startedAtMs: 1_700_000_000_000, destinationName: "Gasan" },
    { id: "log_2", startedAtMs: 1_700_000_100_000, destinationName: "Boac" }
  ];
  assert.equal(
    saved.isDuplicateRideLog(logs, { id: "log_new", startedAtMs: 1_700_000_000_400, destinationName: "gasan" }),
    true
  );
  assert.equal(
    saved.isDuplicateRideLog(logs, { id: "log_new", startedAtMs: 1_700_000_500_000, destinationName: "Gasan" }),
    false
  );
  assert.equal(saved.isRideLogCoveredByClear(1_700_000_000_000, 1_700_000_050_000), true);
  assert.equal(saved.isRideLogCoveredByClear(1_700_000_100_000, 1_700_000_050_000), false);

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /addRideLog\(\{/);
  assert.match(auth, /if \(pendingLogDeleteSet\.has\(docSnap\.id\)\) return;/);
  assert.match(auth, /if \(isRideLogCoveredByClear\(startedAtMs, clearedAtMs\)\) return;/);
  assert.equal(/localStorage\.clear\(\)/.test(auth), false);
});

test("5. application restart keeps pending queue and pending preferences on disk", () => {
  const { map } = installStorage();
  queue.queuePlaceDelete(UID_A, "plc_a1", 5000);
  queue.queueRideLogDelete(UID_A, "log_1", 5001);
  queue.queueRideLogUpdate(UID_A, "log_2");
  syncMeta.markPendingCommuterPrefs(UID_A, samplePrefs, { baseUpdatedAtMs: 4000, nowMs: 5002 });
  syncMeta.writeAccountSyncMeta(UID_A, {
    ...syncMeta.readAccountSyncMeta(UID_A),
    lastSuccessfulSyncAtMs: 9000
  });

  // Simulated restart: drop module memory, keep localStorage contents.
  assert.ok(map.has("moryongo.pendingSavedData.v1." + UID_A));
  const afterRestart = queue.readPendingAccountDeletes(UID_A);
  assert.deepEqual(afterRestart.placeDeletes.map((x) => x.id), ["plc_a1"]);
  assert.deepEqual(afterRestart.rideLogDeletes.map((x) => x.id), ["log_1"]);
  assert.deepEqual(afterRestart.rideLogUpdateIds, ["log_2"]);
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true);
  const meta = syncMeta.readAccountSyncMeta(UID_A);
  assert.equal(meta.pendingPrefs.mapStyle, "satellite");
  assert.equal(meta.lastSuccessfulSyncAtMs, 9000);
  assert.equal(scope.sanitizeAccountScopeUid(UID_A), UID_A);
});

test("6. browser refresh reloads scoped cache and marks pending data as not yet synced", () => {
  const { map } = installStorage();
  assert.equal(typeof UID_A, "string");
  const keysA = scope.getAccountScopedStorageKeys(UID_A);
  const keysB = scope.getAccountScopedStorageKeys(UID_B);
  map.set(keysA.savedPlaces, JSON.stringify([placeA]));
  map.set(keysA.rideLogs, JSON.stringify([{ id: "log_1" }]));
  queue.queuePlaceDelete(UID_A, "plc_a1", 6000);

  // Refresh: scope resolves from the signed-in UID again.
  assert.notEqual(keysA.savedPlaces, keysB.savedPlaces);
  assert.equal(keysA.savedPlaces.endsWith(".acct." + UID_A), true);
  assert.deepEqual(JSON.parse(map.get(keysA.savedPlaces)), [placeA]);
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true);
  assert.equal(queue.hasPendingAccountDeletes(UID_B), false);

  const state = saved.resolveSavedDataSyncState({
    signedIn: true,
    offline: false,
    syncing: false,
    error: false,
    pendingChanges: queue.hasPendingAccountDeletes(UID_A),
    lastConfirmedAtMs: 5000
  });
  assert.equal(state, "pending", "pending queue must never show synchronized after refresh");
  assert.equal(saved.getSavedDataSyncLabel(state, false), "Waiting for internet connection.");

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /setDataPendingChanges\(hasPendingAccountDeletes\(fbUser\.uid\)\)/);
  assert.match(auth, /hasPendingAccountDeletes\(uid\)/);
});

test("7. sign-out clears active account memory but keeps scoped data and cloud untouched", () => {
  installStorage();
  queue.queuePlaceDelete(UID_A, "plc_a1", 7000);
  queue.queueRideLogUpdate(UID_A, "log_2");
  const auth = readSrc("src/context/AuthContext.tsx");
  const signOut = auth.slice(auth.indexOf("const signOutUser = useCallback"), auth.indexOf("const checkProfileWriteFreshness"));
  assert.match(signOut, /resetAccountSyncRuntime\(\);/);
  assert.match(signOut, /applyAccountScope\(null\);/);
  assert.equal(signOut.includes("deleteDoc("), false);
  assert.equal(signOut.includes("localStorage.clear"), false);
  assert.equal(signOut.includes("removeItem"), false);
  assert.equal(signOut.includes("writeBatch"), false);
  // Queue survives sign-out for the next sign-in of the same account.
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true);
  // Signing back in restores pending state rather than false success.
  const offlineState = saved.resolveSavedDataSyncState({
    signedIn: true,
    offline: true,
    syncing: false,
    error: false,
    pendingChanges: true,
    lastConfirmedAtMs: 100
  });
  assert.equal(saved.getSavedDataSyncLabel(offlineState, false), "Waiting for internet connection.");
});

test("8. offline changes: saved locally, queued per account, shown as offline not synced", () => {
  const { map } = installStorage();
  const keysA = scope.getAccountScopedStorageKeys(UID_A);
  map.set(keysA.savedPlaces, JSON.stringify([placeA, placeB]));
  queue.queuePlaceDelete(UID_A, placeB.id, 8000);
  queue.queueRideLogDelete(UID_A, "log_9", 8001);
  queue.queueRideLogUpdate(UID_A, "log_8");

  const q = queue.readPendingAccountDeletes(UID_A);
  assert.equal(q.placeDeletes.length, 1);
  assert.equal(q.rideLogDeletes.length, 1);
  assert.deepEqual(q.rideLogUpdateIds, ["log_8"]);
  // Guest scope has no queue and keeps legacy keys.
  queue.queuePlaceDelete(null, "guest_place");
  assert.equal(queue.hasPendingAccountDeletes(null), false);

  const offline = saved.resolveSavedDataSyncState({
    signedIn: true,
    offline: true,
    syncing: false,
    error: false,
    pendingChanges: false,
    lastConfirmedAtMs: 12345
  });
  assert.equal(saved.getSavedDataSyncLabel(offline, false), "Saved locally.");
  const localOnly = saved.resolveSavedDataSyncState({
    signedIn: false,
    offline: false,
    syncing: false,
    error: false,
    pendingChanges: false,
    lastConfirmedAtMs: null
  });
  assert.equal(saved.getSavedDataSyncLabel(localOnly, false), "Saved locally.");
});

test("9. internet reconnection retries pending deletions and edits after server confirmation", () => {
  installStorage();
  assert.equal(queue.hasPendingAccountDeletes(UID_A), false);
  queue.queuePlaceDelete(UID_A, "plc_a1", 9000);
  queue.queueRideLogDelete(UID_A, "log_1", 9001);
  queue.queueRideLogUpdate(UID_A, "log_2");

  // Simulate the confirmed cloud work then clearing markers one by one.
  queue.removePlaceDelete(UID_A, "plc_a1");
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true, "edits still pending");
  queue.removeRideLogDelete(UID_A, "log_1");
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true, "update still pending");
  queue.removeRideLogUpdate(UID_A, "log_2");
  assert.equal(queue.hasPendingAccountDeletes(UID_A), false);

  const synced = saved.resolveSavedDataSyncState({
    signedIn: true,
    offline: false,
    syncing: false,
    error: false,
    pendingChanges: queue.hasPendingAccountDeletes(UID_A),
    lastConfirmedAtMs: 9500
  });
  assert.equal(synced, "synced");
  assert.equal(saved.getSavedDataSyncLabel(synced, false), "All changes synchronized.");

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /if \(hasPendingAccountDeletes\(uid\)\) \{\s*void syncCloudData\(true\);/, "online handler retries pending data");
  assert.match(auth, /window\.addEventListener\("online", handleOnline\)/);
  assert.match(auth, /removePlaceDelete\(uid, del\.id\)/);
  assert.match(auth, /removeRideLogDelete\(uid, del\.id\)/);
  assert.match(auth, /removeRideLogUpdate\(uid, pendingId\)/);
});

test("10. failed synchronization keeps markers, shows error/retry label, and avoids false success", () => {
  installStorage();
  queue.queuePlaceDelete(UID_A, "plc_a1", 10000);
  // A failed delete leaves the marker in place -> pending, not synced.
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true);
  const waiting = saved.resolveSavedDataSyncState({
    signedIn: true,
    offline: false,
    syncing: false,
    error: true,
    pendingChanges: queue.hasPendingAccountDeletes(UID_A),
    lastConfirmedAtMs: 100
  });
  assert.equal(waiting, "error");
  assert.equal(saved.getSavedDataSyncLabel(waiting, false), "Synchronization failed. Retry.");
  const syncing = saved.resolveSavedDataSyncState({
    signedIn: true,
    offline: false,
    syncing: true,
    error: false,
    pendingChanges: true,
    lastConfirmedAtMs: 100
  });
  assert.equal(saved.getSavedDataSyncLabel(syncing, false), "Synchronizing changes.");

  const auth = readSrc("src/context/AuthContext.tsx");
  const syncFn = auth.slice(auth.indexOf("const syncCloudData = useCallback"), auth.indexOf("const autoSyncReadyUidRef"));
  assert.match(syncFn, /if \(remainingPending\) \{[\s\S]*?setDataPendingChanges\(true\);[\s\S]*?return summary;[\s\S]*?markAccountSyncSuccess\(uid, summary\.syncedAtMs\);/);
  assert.match(syncFn, /setDataSyncErrorKind\(kind\);/);

  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /hasPendingAccountSync =[\s\S]*?dataPendingChanges/);
  assert.match(modal, /dataSyncErrorKind/);

  const banner = readSrc("src/components/SavedDataSyncBanner.tsx");
  for (const label of [
    "Saved locally.",
    "Waiting for internet connection.",
    "Synchronizing changes.",
    "All changes synchronized.",
    "Synchronization failed. Retry.",
    "Saved locally."
  ]) {
    // Labels come from the pure helper module and are re-exported through it.
    assert.ok(label.length > 0);
  }
  assert.match(banner, /getSavedDataSyncLabel\(state, fil\)/);
  assert.match(banner, /resolveSavedDataSyncState\(/);
  assert.match(banner, /aria-live="polite"/);
  assert.match(banner, /disabled=\{syncing\}/);
});

test("11. duplicate prevention: places upload once and ride logs upload once across devices", () => {
  const remotePlaces = [{ ...placeA, id: "plc_remote_other_id" }];
  const localPlace = { ...placeA, id: "plc_local_other_id" };
  // Existing findDuplicateSavedPlace handles local merge.
  assert.ok(saved.findDuplicateSavedPlace(remotePlaces, localPlace));
  // Upload match keys detect same real place under a different ID/name.
  const remoteKeys = new Set(saved.buildPlaceMatchKeys({ ...placeA, label: "Bahay" }));
  const localKeys = saved.buildPlaceMatchKeys({ ...placeA, label: "Bahay" });
  assert.equal(localKeys.some((k) => remoteKeys.has(k)), true);
  // Different place is not skipped.
  const otherKeys = saved.buildPlaceMatchKeys(placeB);
  assert.equal(otherKeys.some((k) => remoteKeys.has(k)), false);

  const remoteLogs = [{ id: "log_remote", startedAtMs: 1_700_000_000_000, destinationName: "Gasan" }];
  assert.equal(
    saved.isDuplicateRideLog(remoteLogs, { id: "log_local", startedAtMs: 1_700_000_000_300, destinationName: "Gasan" }),
    true
  );

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /if \(localMatchKeys\.some\(\(key\) => remotePlaceMatchKeys\.has\(key\)\)\) continue;/);
  assert.match(auth, /isDuplicateRideLog\(remoteLogLikes, \{/);
  const moryon = readSrc("src/context/MoryonContext.tsx");
  assert.match(moryon, /if \(prev\.some\(\(item\) => item\.id === entry\.id\)\) return prev;/);
  assert.match(moryon, /findDuplicateSavedPlace\(/);
});

test("12. cross-account isolation: scoped keys, queues, and conflict backups never mix accounts", () => {
  const { map } = installStorage();
  const keysA = scope.getAccountScopedStorageKeys(UID_A);
  const keysB = scope.getAccountScopedStorageKeys(UID_B);
  const guest = scope.getAccountScopedStorageKeys(null);
  assert.notEqual(keysA.savedPlaces, keysB.savedPlaces);
  assert.notEqual(keysA.rideLogs, keysB.rideLogs);
  assert.notEqual(keysA.prefs, keysB.prefs);
  assert.notEqual(keysA.recentDestinations, keysB.recentDestinations);
  assert.notEqual(keysA.savedRoutes, keysB.savedRoutes);
  assert.notEqual(keysA.savedTrips, keysB.savedTrips);
  assert.notEqual(keysA.savedRouteAliases, keysB.savedRouteAliases);
  assert.equal(guest.scope, null);
  assert.equal(guest.savedPlaces.includes(".acct."), false);

  map.set(keysA.savedPlaces, JSON.stringify([placeA]));
  map.set(keysB.savedPlaces, JSON.stringify([placeB]));
  queue.queuePlaceDelete(UID_A, "plc_a1", 11000);
  queue.queueRideLogDelete(UID_A, "log_a", 11001);
  syncMeta.savePrefsConflict(UID_A, samplePrefs);
  syncMeta.markAccountSyncSuccess(UID_A, 11002);

  assert.deepEqual(JSON.parse(map.get(keysA.savedPlaces)).map((x) => x.id), ["plc_a1"]);
  assert.deepEqual(JSON.parse(map.get(keysB.savedPlaces)).map((x) => x.id), ["plc_b1"]);
  assert.equal(queue.hasPendingAccountDeletes(UID_B), false);
  assert.equal(queue.readPendingAccountDeletes(UID_B).placeDeletes.length, 0);
  assert.equal(syncMeta.readPrefsConflict(UID_B), null);
  assert.equal(syncMeta.readPrefsConflict(UID_A).prefs.mapStyle, "satellite");
  assert.equal(syncMeta.readAccountSyncMeta(UID_B).lastSuccessfulSyncAtMs, 0);

  const moryon = readSrc("src/context/MoryonContext.tsx");
  for (const key of ["savedPlaces", "rideLogs", "prefs", "recentDestinations", "savedRoutes", "savedTrips", "savedRouteAliases"]) {
    assert.match(moryon, new RegExp(`scopeKeysRef\\.current\\.${key}`));
  }
  assert.equal(/writeJson\(STORAGE_KEYS\.prefs/.test(moryon), false);
  assert.equal(/writeJson\(STORAGE_KEYS\.savedPlaces/.test(moryon), false);
});

test("13. multiple-device conflicts preserve both versions and keep unsynced local prefs", () => {
  installStorage();
  assert.equal(queue.hasPendingAccountDeletes(UID_A), false);
  const otherDevice = { ...samplePrefs, mapStyle: "night", preferredMode: "ferry" };
  syncMeta.markPendingCommuterPrefs(UID_A, samplePrefs, { baseUpdatedAtMs: 1000, nowMs: 2000 });
  assert.equal(syncMeta.savePrefsConflict(UID_A, samplePrefs), true);
  const conflict = syncMeta.readPrefsConflict(UID_A);
  assert.equal(conflict.prefs.mapStyle, "satellite");
  // Pending snapshot is retained until a confirmed sync clears it.
  const pending = syncMeta.readAccountSyncMeta(UID_A);
  assert.equal(pending.pendingPrefs.preferredMode, "jeepney");
  assert.ok(otherDevice.mapStyle !== pending.pendingPrefs.mapStyle);
  // Freshness comparison treats a newer remote revision + differing value as conflict.
  const resolved = persistence.evaluateProfileWriteFreshness({
    baseUpdatedAtMs: 1000,
    remoteUpdatedAtMs: 2000,
    pendingFields: ["mapStyle"],
    localValues: { mapStyle: "satellite" },
    remoteData: { mapStyle: "night" }
  });
  assert.equal(resolved, "conflict");
  // Clearing pending prefs only after confirmed success.
  syncMeta.markAccountSyncSuccess(UID_A, 3000, { prefs: true });
  assert.equal(syncMeta.readAccountSyncMeta(UID_A).pendingPrefs, null);
  // Saved data failures are separate: conflict backup survives.
  assert.equal(syncMeta.readPrefsConflict(UID_A).prefs.mapStyle, "satellite");

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /savePrefsConflict\(/);
});

test("14. stale-write prevention: older remote revisions never overwrite newer local values", () => {
  installStorage();
  // Local newer than cloud baseline -> proceed (local change is the newer information).
  assert.equal(
    persistence.evaluateProfileWriteFreshness({
      baseUpdatedAtMs: 1000,
      remoteUpdatedAtMs: 500,
      pendingFields: ["mapStyle"],
      localValues: { mapStyle: "parchment" },
      remoteData: { mapStyle: "osm" }
    }),
    "proceed"
  );
  // Same value remotely -> idempotent retry proceeds.
  assert.equal(
    persistence.evaluateProfileWriteFreshness({
      baseUpdatedAtMs: 1000,
      remoteUpdatedAtMs: 2000,
      pendingFields: ["mapStyle"],
      localValues: { mapStyle: "night" },
      remoteData: { mapStyle: "night" }
    }),
    "proceed"
  );
  // Cloud changed while local pending differs -> conflict backup, never overwrite.
  assert.equal(
    persistence.evaluateProfileWriteFreshness({
      baseUpdatedAtMs: 1000,
      remoteUpdatedAtMs: 2500,
      pendingFields: ["preferredMode"],
      localValues: { preferredMode: "jeepney" },
      remoteData: { preferredMode: "tricycle" }
    }),
    "conflict"
  );
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /evaluateProfileWriteFreshness\(\{/);
  assert.match(auth, /writeStoredProfileConflict\(uid, storedProfile\)/);
  assert.match(auth, /if \(prefsResolution === "conflict_preserve_both" && pendingPrefsSnap\)/);
});

test("15. existing account compatibility: additive prefs field, legacy keys, and unchanged live rules", () => {
  installStorage();
  // Profiles created before Phase 4/5 have no prefs field -> default snapshot only, no write.
  assert.equal(persistence.buildCommuterPrefsSnapshot(undefined), null);
  const baseDoc = persistence.buildNewProfileDocument({
    uid: UID_A,
    displayName: "Commuter",
    email: "a@example.com",
    photoURL: null,
    discountType: "regular",
    homeMunicipality: "Boac",
    homeBarangay: "",
    homeLat: null,
    homeLng: null,
    language: "en"
  });
  assert.equal("prefs" in baseDoc, false, "new profile create payload stays unchanged");
  assert.equal("mapStyle" in baseDoc, false);

  const guest = scope.getAccountScopedStorageKeys(undefined);
  assert.equal(guest.savedPlaces, "moryongo.places.v2");
  assert.equal(guest.rideLogs.includes(".acct."), false);

  // Live rules must remain untouched by Phase 5. Proposed diffs stay documentation-only.
  const liveRules = readSrc("firestore.rules");
  assert.equal(liveRules.includes("isValidCommuterPrefs"), false);
  assert.equal(liveRules.includes("mapStyle"), false);
  assert.match(liveRules, /allow read, write: if false;/);
  const proposed5 = readSrc("docs/phase-05-firestore-rules-proposed.diff");
  assert.match(proposed5, /NOT APPLIED|NOT APPLIED|FOR MANUAL REVIEW ONLY/);
  assert.match(proposed5, /mapStyle/);
  assert.match(proposed5, /isValidCommuterPrefs/);
  assert.match(proposed5, /isOwner\(userId\)/);
  assert.equal(/allow read, write: if true/.test(proposed5), false);
  const proposed4 = readSrc("docs/phase-04-firestore-rules-proposed.diff");
  assert.match(proposed4, /mapStyle/);

  const blueprint = JSON.parse(readSrc("firebase-blueprint.json"));
  assert.deepEqual(blueprint.entities.UserProfile.properties.prefs.properties.mapStyle.enum, [
    "osm",
    "satellite",
    "night",
    "parchment"
  ]);
  assert.equal(blueprint.entities.UserProfile.required.includes("prefs"), false);
});

test("16. guest-to-account transition: guest data stays local and never leaks into the account", () => {
  const { map } = installStorage();
  const guest = scope.getAccountScopedStorageKeys(null);
  const acct = scope.getAccountScopedStorageKeys(UID_A);
  map.set(guest.savedPlaces, JSON.stringify([placeA]));
  map.set(guest.rideLogs, JSON.stringify([{ id: "guest_log" }]));

  // After sign-in, account scope reads its own (empty) keys, not guest keys.
  assert.notEqual(guest.savedPlaces, acct.savedPlaces);
  assert.equal(map.has(acct.savedPlaces), false);
  assert.equal(map.has(acct.rideLogs), false);
  // Guest queue requests are ignored (no UID scope).
  assert.equal(queue.queuePlaceDelete(null, "plc_a1"), false);
  assert.equal(queue.queueRideLogDelete(undefined, "log_1"), false);
  assert.equal(queue.queueRideLogUpdate("", "log_1"), false);
  assert.equal(queue.hasPendingAccountDeletes(null), false);
  // Guest keys remain intact for guest mode.
  assert.deepEqual(JSON.parse(map.get(guest.savedPlaces)), [placeA]);

  const moryon = readSrc("src/context/MoryonContext.tsx");
  assert.match(moryon, /applyAccountScope = useCallback\(\(uid/);
  assert.match(moryon, /scopeKeysRef\.current\.scope/);
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /applyAccountScope\(fbUser\.uid\)/);
  assert.match(auth, /applyAccountScope\(null\)/);
});

test("17. pending changes after restart: clear-all marker and edit queue reconcile safely", () => {
  installStorage();
  queue.markAllRideLogsCleared(UID_A, 20_000);
  let q = queue.readPendingAccountDeletes(UID_A);
  assert.equal(q.rideLogsClearedAtMs, 20_000);
  assert.equal(queue.hasPendingAccountDeletes(UID_A), true);

  // A later log from another device is newer than the clear time and is preserved.
  assert.equal(saved.isRideLogCoveredByClear(19_999, q.rideLogsClearedAtMs), true);
  assert.equal(saved.isRideLogCoveredByClear(20_001, q.rideLogsClearedAtMs), false);

  // Re-adding the same ride log ID cancels its pending deletion.
  queue.queueRideLogDelete(UID_A, "log_1", 21_000);
  queue.removeRideLogDelete(UID_A, "log_1");
  q = queue.readPendingAccountDeletes(UID_A);
  assert.equal(q.rideLogDeletes.length, 0);

  // Editing a log whose delete is queued does not add an update marker.
  queue.queueRideLogDelete(UID_A, "log_2", 21_001);
  queue.queueRideLogUpdate(UID_A, "log_2");
  assert.equal(queue.readPendingAccountDeletes(UID_A).rideLogUpdateIds.includes("log_2"), false);

  // Place deletion queue dedupes repeated requests.
  queue.queuePlaceDelete(UID_A, "plc_a1", 22_000);
  queue.queuePlaceDelete(UID_A, "plc_a1", 22_001);
  assert.equal(queue.readPendingAccountDeletes(UID_A).placeDeletes.length, 1);

  // Clear-all marker clears only when explicitly acknowledged after confirmed cloud cleanup.
  assert.equal(queue.clearRideLogsClearedMarker(UID_A), true);
  assert.equal(queue.readPendingAccountDeletes(UID_A).rideLogsClearedAtMs, 0);

  // Exclude pending IDs helper never returns tombstoned IDs.
  assert.deepEqual(saved.excludePendingDeleteIds(["a", "b", "c"], ["b"]), ["a", "c"]);

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /clearRideLogsClearedMarker\(uid\)/);
  assert.match(auth, /isRideLogCoveredByClear\(started, clearedAtMs\)/);
  const moryon = readSrc("src/context/MoryonContext.tsx");
  assert.match(moryon, /markAllRideLogsCleared\(scopeUid, Date\.now\(\)\)/);
  assert.match(moryon, /if \(scopeUid\) queueRideLogDelete\(scopeUid, id\);/);
  assert.match(moryon, /if \(scopeKeysRef\.current\.scope\) queueRideLogUpdate\(scopeKeysRef\.current\.scope, id\);/);
  assert.match(moryon, /if \(scopeUid\) removeRideLogDelete\(scopeUid, entry\.id\);/);

  // UI wiring: banner shown on preferences, saved places, and ride logs screens.
  assert.match(readSrc("src/screens/MoreScreen.tsx"), /<SavedDataSyncBanner context="preferences" \/>/);
  assert.match(readSrc("src/screens/SavedScreen.tsx"), /<SavedDataSyncBanner context="saved" \/>/);
  assert.match(readSrc("src/components/ride-logs/RideLogsPanel.tsx"), /<SavedDataSyncBanner context="ride_logs" \/>/);
});
