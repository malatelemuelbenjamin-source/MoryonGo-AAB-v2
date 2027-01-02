import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Pure helper bundles prepared with the project's esbuild (see docs/phase-02-account-sync-fixes.md).
const scopeCode = await import("./.bundles/accountStorageScope.bundle.mjs");
const policyCode = await import("./.bundles/profileSyncPolicy.bundle.mjs");

// Minimal window.localStorage stub so profileStorage helpers can be tested in Node.
if (typeof globalThis.window === "undefined") {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
      setItem: (k, v) => {
        store.set(String(k), String(v));
      },
      removeItem: (k) => {
        store.delete(String(k));
      }
    }
  };
}
const storageCode = await import("./.bundles/profileStorage.bundle.mjs");

test("account storage keys are isolated per UID and guest keeps legacy keys", () => {
  const guest = scopeCode.getAccountScopedStorageKeys(null);
  const guestEmpty = scopeCode.getAccountScopedStorageKeys("");
  const userA = scopeCode.getAccountScopedStorageKeys("uid_alpha_111");
  const userB = scopeCode.getAccountScopedStorageKeys("uid_beta_222");

  assert.equal(guest.scope, null);
  assert.equal(guestEmpty.scope, null);
  assert.equal(guest.savedPlaces, guestEmpty.savedPlaces);
  assert.equal(guest.savedPlaces.includes(".acct."), false);

  assert.equal(userA.scope, "uid_alpha_111");
  assert.notEqual(userA.savedPlaces, userB.savedPlaces);
  assert.notEqual(userA.rideLogs, userB.rideLogs);
  assert.notEqual(userA.prefs, userB.prefs);
  assert.notEqual(userA.savedPlaces, guest.savedPlaces);
  assert.notEqual(userA.rideLogs, guest.rideLogs);
  assert.notEqual(userA.prefs, guest.prefs);
  assert.equal(userA.savedPlaces.includes("uid_alpha_111"), true);
  assert.equal(userA.rideLogs.includes("uid_alpha_111"), true);
  assert.equal(userA.prefs.includes("uid_alpha_111"), true);

  // Unsafe characters can never create path-like or colliding keys.
  const weird = scopeCode.sanitizeAccountScopeUid("abc/../xyz 9");
  assert.equal(weird.includes(".."), false);
  assert.equal(weird.includes("/"), false);
  assert.equal(scopeCode.sanitizeAccountScopeUid("   "), null);
  assert.equal(scopeCode.sanitizeAccountScopeUid(undefined), null);
});

test("profile conflict policy: newer cloud data is never overwritten by stale local data", () => {
  const { resolveProfileSyncOnLoad } = policyCode;

  // No pending local edits: cloud wins regardless of local timestamps.
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: false, baseUpdatedAtMs: 0, remoteUpdatedAtMs: 0 }),
    "use_remote"
  );
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: false, baseUpdatedAtMs: 5000, remoteUpdatedAtMs: 1000 }),
    "use_remote"
  );

  // Pending edits based on the current cloud revision: keep local and retry.
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: true, baseUpdatedAtMs: 2000, remoteUpdatedAtMs: 2000 }),
    "use_local_pending"
  );
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: true, baseUpdatedAtMs: 3000, remoteUpdatedAtMs: 2000 }),
    "use_local_pending"
  );

  // Newer cloud revision: preserve both, adopt cloud.
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: true, baseUpdatedAtMs: 2000, remoteUpdatedAtMs: 4000 }),
    "conflict_preserve_both"
  );

  // Unknown ordering cannot be established: preserve both.
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: true, baseUpdatedAtMs: 0, remoteUpdatedAtMs: 4000 }),
    "conflict_preserve_both"
  );
  assert.equal(
    resolveProfileSyncOnLoad({ hasPendingLocalEdits: true, baseUpdatedAtMs: 2000, remoteUpdatedAtMs: 0 }),
    "conflict_preserve_both"
  );

  // Old-format pending flag without a field list: preserve both.
  assert.equal(
    resolveProfileSyncOnLoad({
      hasPendingLocalEdits: false,
      legacyPendingWithoutFields: true,
      baseUpdatedAtMs: 2000,
      remoteUpdatedAtMs: 2000
    }),
    "conflict_preserve_both"
  );
});

test("profile storage keeps pending fields and a separate conflict backup", () => {
  const uid = "uid_storage_test";
  const base = {
    uid,
    displayName: "Commuter One",
    email: "commuter@example.com",
    photoURL: null,
    avatarDataUrl: null,
    discountType: "regular",
    homeMunicipality: "Boac",
    homeBarangay: null,
    homeLat: null,
    homeLng: null,
    language: "en",
    updatedAtMs: 1000
  };

  assert.equal(storageCode.writeStoredProfileBackup(base), true);
  const synced = storageCode.readStoredProfileBackup(uid);
  assert.equal(synced.pendingCloudSync, false);
  assert.equal(synced.pendingFields, undefined);

  const pending = storageCode.readStoredProfileBackup(uid);
  assert.equal(
    storageCode.writeStoredProfileBackup({
      ...pending,
      displayName: "Commuter Edited",
      discountType: "student",
      pendingCloudSync: true,
      pendingFields: ["displayName", "discountType", "notAllowedField", "displayName"],
      pendingSyncAtMs: 5000,
      baseUpdatedAtMs: 4000
    }),
    true
  );
  const reread = storageCode.readStoredProfileBackup(uid);
  assert.equal(reread.pendingCloudSync, true);
  assert.deepEqual(reread.pendingFields, ["displayName", "discountType"]);
  assert.equal(reread.pendingSyncAtMs, 5000);
  assert.equal(reread.baseUpdatedAtMs, 4000);
  assert.equal(reread.displayName, "Commuter Edited");

  // Conflict backup is separate from the main backup and never replaces it.
  assert.equal(storageCode.writeStoredProfileConflict(uid, reread), true);
  const conflict = storageCode.readStoredProfileConflict(uid);
  assert.equal(conflict.profile.displayName, "Commuter Edited");
  assert.equal(typeof conflict.savedAtMs, "number");
  const stillThere = storageCode.readStoredProfileBackup(uid);
  assert.equal(stillThere.displayName, "Commuter Edited");

  // Clearing pending on confirmed cloud write removes pending metadata.
  storageCode.writeStoredProfileBackup({
    ...stillThere,
    pendingCloudSync: false,
    pendingFields: undefined,
    pendingSyncAtMs: undefined
  });
  const cleared = storageCode.readStoredProfileBackup(uid);
  assert.equal(cleared.pendingCloudSync, false);
  assert.equal(cleared.pendingFields, undefined);
});

test("MoryonContext scopes saved places, ride logs and preferences by account", () => {
  const ctx = fs.readFileSync("src/context/MoryonContext.tsx", "utf8");
  assert.match(ctx, /getAccountScopedStorageKeys\(uid\)/);
  assert.match(ctx, /const applyAccountScope = useCallback/);
  assert.match(ctx, /setAccountScopeUid\(keys\.scope\)/);
  assert.match(ctx, /accountScopeUid: string \| null;/);
  assert.match(ctx, /applyAccountScope: \(uid: string \| null\) => void;/);
  assert.match(ctx, /scopeKeysRef\.current\.savedPlaces/);
  assert.match(ctx, /scopeKeysRef\.current\.rideLogs/);
  assert.match(ctx, /scopeKeysRef\.current\.prefs/);
  // No direct writes to the shared legacy keys remain outside the guest initializer.
  assert.equal(/writeJson\(STORAGE_KEYS\.savedPlaces/.test(ctx), false);
  assert.equal(/writeJson\(STORAGE_KEYS\.prefs/.test(ctx), false);
  assert.equal(/writeRideLogsToStorage\([^)]*STORAGE_KEYS\.rideLogs\)/.test(ctx.replace(/mergeAndSyncLegacyRideLogs\(stored, initialSmart, initialGps\)[\s\S]*?return writeRideLogsToStorage\(synced\.logs, STORAGE_KEYS\.rideLogs\);\n    \}\n    return stored;/, "")), false);
});

test("AuthContext has reliable pending profile sync, minimal patches and conflict preservation", () => {
  const auth = fs.readFileSync("src/context/AuthContext.tsx", "utf8");

  // Account scope switching + stale-response guards.
  assert.match(auth, /applyAccountScope\(fbUser\.uid\)/);
  assert.match(auth, /applyAccountScope\(null\)/);
  assert.match(auth, /if \(accountScopeUid !== user\.uid\) return;/);
  assert.match(auth, /auth\.currentUser\?\.uid !== uid \|\| accountScopeUid !== uid/);

  // Minimal cloud patch: only explicitly provided fields are written.
  assert.match(auth, /Minimal cloud patch: write ONLY fields explicitly included in this update/);
  assert.match(auth, /if \(hasDisplayPatch\) cloudPatch\.displayName = nextDisplayName;/);
  assert.match(auth, /if \(hasAvatarPatch\) cloudPatch\.avatarDataUrl = nextAvatar;/);
  assert.equal(/extendedPayload/.test(auth), false);
  assert.equal(/syncedCoreToCloud/.test(auth), false);
  assert.equal(/syncedFullToCloud/.test(auth), false);

  // Pending backup fields + confirmed-only clearing.
  assert.match(auth, /pendingFields: mergedPendingFields/);
  assert.match(auth, /pendingFields: undefined/);
  assert.equal(
    auth.includes("Cloud write is confirmed: only now clear the pending flag."),
    true
  );
  assert.match(auth, /if \(res\.ok\) \{/);
  assert.match(auth, /baseUpdatedAtMs/);

  // Retry triggers for the same account only.
  assert.match(auth, /const retryPendingForUid = useCallback/);
  assert.match(auth, /const retryPendingProfileSave = useCallback/);
  assert.match(auth, /window\.addEventListener\("online", handleOnline\)/);
  assert.match(auth, /if \(auth\.currentUser\?\.uid !== uid\) return false;/);
  assert.match(auth, /pendingRetryAttemptsRef/);
  assert.match(auth, /attempts >= 5/);

  // Conflict preservation without auto-overwrite.
  assert.match(auth, /resolveProfileSyncOnLoad\(/);
  assert.match(auth, /writeStoredProfileConflict\(uid, storedProfile\)/);
  assert.match(auth, /writeStoredProfileConflict\(uid, backup\)/);

  // Suggested user-facing messages exist.
  assert.match(auth, /Profile updated successfully\./);
  assert.match(auth, /Changes saved locally\. Waiting for sync\./);
  assert.match(auth, /Unable to sync\. Please try again\./);
  assert.match(auth, /Profile sync completed\./);

  // Duplicate submissions are blocked while a save is in flight.
  assert.match(auth, /profileSaveInFlightRef/);
  assert.match(auth, /profileCloudWriteUidRef/);
});

test("AuthModal shows accurate sync status, retry action and disables duplicate saves", () => {
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  assert.match(modal, /data-testid="auth_profile_sync_status"/);
  assert.match(modal, /data-testid="auth_profile_retry_sync_btn"/);
  assert.match(modal, /disabled=\{isSyncing \|\| isSavingProfile \|\| !displayName\.trim\(\)\}|disabled=\{isSaving \|\| avatarBusy \|\| gpsBusy \|\| !nameValidation\.ok \|\| !locationValidation\.ok \|\| !hasUnsavedChanges\}/);
  assert.match(modal, /disabled=\{avatarBusy \|\| isSyncing \|\| isSavingProfile\}|disabled=\{avatarBusy \|\| isSaving \|\| isSavingProfile\}/);
  assert.match(modal, /result === "pending"/);
  assert.match(modal, /result === "unauthenticated" \|\| result === "error"/);
  assert.match(modal, /profileSyncStatus === "saving"/);
  assert.match(modal, /profileSyncStatus === "pending"/);
  assert.match(modal, /profileSyncStatus === "error"/);
  assert.match(modal, /profileSyncStatus === "synced"/);
  assert.match(modal, /retryPendingProfileSave\(\)/);
  // Existing avatar/profile test hooks remain.
  assert.match(modal, /data-testid="auth_avatar_file_input"/);
  assert.match(modal, /data-testid="auth_home_barangay_select"/);
  assert.match(modal, /data-testid="auth_coordinate_privacy_note"/);
});

test("More preferences mirror FARE TYPE and LANGUAGE to the signed-in profile, guests stay local", () => {
  const more = fs.readFileSync("src/screens/MoreScreen.tsx", "utf8");
  assert.match(more, /handlePreferenceSelect/);
  assert.match(more, /if \(!authUser\) return;/);
  assert.match(more, /prefKey === "language"/);
  assert.match(more, /updateProfileSettings\(\{ language: val === "fil" \? "fil" : "en" \}\)/);
  assert.match(more, /prefKey === "fareType"/);
  assert.match(more, /updateProfileSettings\(\{ discountType: nextDiscount \}\)/);
  assert.match(more, /onClick=\{\(\) => handlePreferenceSelect\(prefKey, val\)\}/);
});
