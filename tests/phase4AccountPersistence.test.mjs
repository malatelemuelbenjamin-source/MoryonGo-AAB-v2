import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Pure helper bundles prepared with the project's esbuild (see docs/phase-04-manage-account-audit.md).
// These are simulated unit tests in Node with a localStorage stub. They are not live Firebase tests.
const persistence = await import("./.bundles/accountPersistence.bundle.mjs");
const form = await import("./.bundles/profileFormValidation.bundle.mjs");
const avatar = await import("./.bundles/avatarUpload.bundle.mjs");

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
const syncMeta = await import("./.bundles/accountSyncMeta.bundle.mjs");
const scope = await import("./.bundles/accountStorageScope.bundle.mjs");

const readSrc = (rel) => fs.readFileSync(rel, "utf8");

test("1. new account profile creation uses the existing schema only and is race safe", () => {
  const doc = persistence.buildNewProfileDocument({
    uid: "uid_new_1",
    displayName: "  Juan   Dela Cruz ",
    email: "juan@example.com",
    photoURL: "https://lh3.googleusercontent.com/a/photo",
    discountType: "student",
    language: "fil"
  });
  assert.equal(doc.uid, "uid_new_1");
  assert.equal(doc.displayName, "Juan Dela Cruz");
  assert.equal(doc.email, "juan@example.com");
  assert.equal(doc.role, "commuter");
  assert.equal(doc.discountType, "student");
  assert.equal(doc.homeMunicipality, "Boac");
  assert.equal(doc.language, "fil");
  assert.equal(Object.prototype.hasOwnProperty.call(doc, "prefs"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(doc, "password"), false);

  // Invalid values fall back safely instead of writing bad data.
  const safe = persistence.buildNewProfileDocument({
    uid: "uid_new_2",
    displayName: "   ",
    email: "a@b.co",
    photoURL: "javascript:alert(1)",
    discountType: "admin",
    language: "xx"
  });
  assert.equal(safe.displayName, "Marinduque Commuter");
  assert.equal(safe.photoURL, null);
  assert.equal(safe.discountType, "regular");
  assert.equal(safe.language, "en");

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /\.\.\.buildNewProfileDocument\(\{/);
  assert.match(auth, /setDoc\(userRef,/);
  assert.match(auth, /concurrent session created the profile/);
  assert.match(auth, /createdAt: serverTimestamp\(\)/);
  assert.match(auth, /updatedAt: serverTimestamp\(\)/);
});

test("2. existing account profile restoration adopts cloud data as the source of truth", () => {
  assert.equal(
    persistence.isCompleteProfileDocument({
      uid: "u",
      displayName: "A",
      email: "a@b.co",
      role: "commuter",
      discountType: "regular",
      homeMunicipality: "Boac",
      language: "en",
      createdAt: {},
      updatedAt: {}
    }),
    true
  );
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /Cloud document is authoritative/);
  assert.match(auth, /if \(snap\.exists\(\)\) \{\s*\n\s*return loadProfileFromSnap\(snap\.data\(\)\);/);
  // Saved places and ride logs are restored from the owner's Firestore subcollections.
  assert.match(auth, /collection\(db, "users", uid, "savedPlaces"\)/);
  assert.match(auth, /collection\(db, "users", uid, "rideLogs"\)/);
  assert.match(auth, /id: docSnap\.id/);
});

test("3. profile update persistence sends only changed fields and records confirmed sync time", () => {
  const baseline = form.buildProfileFormDraft({
    displayName: "Maria Peña",
    discountType: "regular",
    homeMunicipality: "Boac",
    homeBarangay: "Laylay",
    homeLat: 13.35,
    homeLng: 121.84
  });
  const patch = form.buildProfileUpdatePatch({ ...baseline, displayName: "Maria Cruz" }, baseline);
  assert.deepEqual(patch, { displayName: "Maria Cruz" });

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /if \(hasDisplayPatch\) cloudPatch\.displayName = nextDisplayName;/);
  assert.match(auth, /updateDoc\(doc\(db, "users", uid\), \{ \.\.\.patch, updatedAt: serverTimestamp\(\) \}\)/);
  assert.match(auth, /Cloud write is confirmed: only now clear the pending flag\./);
  assert.match(auth, /markAccountSyncSuccess\(uid, syncedAt, \{ profile: true \}\);/);
});

test("4. logout ends only the session and never deletes cloud profile or saved data", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  // Phase 5 may delete explicitly removed saved places / ride logs, never the profile document.
  assert.equal(auth.includes("deleteField("), false);
  assert.equal(/deleteDoc\(doc\(db, "users", uid\)\)/.test(auth), false);
  const signOut = auth.slice(auth.indexOf("const signOutUser = useCallback"), auth.indexOf("const checkProfileWriteFreshness"));
  assert.equal(signOut.includes("deleteDoc("), false);
  assert.match(signOut, /await firebaseSignOut\(auth\);/);
  assert.match(signOut, /resetAccountSyncRuntime\(\);/);
  assert.match(signOut, /applyAccountScope\(null\);/);
  assert.equal(signOut.includes("updateDoc("), false);
  assert.equal(signOut.includes("setDoc("), false);
  // Pending edits stay in the UID-scoped backup and retry on the next sign-in.
  assert.match(auth, /pendingBackup\?\.pendingCloudSync/);
});

test("5. browser refresh restoration reloads profile, pending edits, and sync metadata", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /onAuthStateChanged\(/);
  assert.match(auth, /readAccountSyncMeta\(fbUser\.uid\)/);
  assert.match(auth, /setLastSuccessfulSyncAtMs/);
  assert.match(auth, /retryPendingProfileSaveRef\.current\(uid, true\)/);
  assert.match(auth, /retryPendingPrefsRef\.current\(uid, true\)/);
  // Auth state drives the first load; no localStorage-only shortcut exists.
  assert.match(auth, /if \(didInitialSyncUidRef\.current === user\.uid\) return;/);
  assert.match(auth, /ensureUserProfile\(user\)/);
});

test("6. application restart restoration keeps per-UID pending preferences and sync time on disk", () => {
  const uid = "uid_restart_1";
  const snap = persistence.buildCommuterPrefsSnapshot({
    themeMode: "dark",
    language: "fil",
    fareType: "discounted",
    textSize: "large",
    highContrast: true,
    preferredMode: "jeepney",
    routePreference: "cheapest",
    maxWalkKm: "2.8",
    favoriteMunicipalities: ["Boac", "Gasan", "NotATown", "Boac"],
    recordRecentDestinations: false,
    gpsBatteryProfile: "battery_saver"
  });
  assert.equal(snap.themeMode, "dark");
  assert.deepEqual(snap.favoriteMunicipalities, ["Boac", "Gasan"]);
  assert.equal(snap.recordRecentDestinations, false);

  syncMeta.markPendingCommuterPrefs(uid, snap, { baseUpdatedAtMs: 1234, nowMs: 2000 });
  const reread = syncMeta.readAccountSyncMeta(uid);
  assert.equal(reread.pendingPrefs.themeMode, "dark");
  assert.equal(reread.prefsBaseUpdatedAtMs, 1234);
  assert.equal(reread.pendingPrefsAtMs, 2000);

  syncMeta.markAccountSyncSuccess(uid, 5000, { profile: true });
  assert.equal(syncMeta.readAccountSyncMeta(uid).lastProfileSyncAtMs, 5000);
  assert.equal(syncMeta.readAccountSyncMeta(uid).lastSuccessfulSyncAtMs, 5000);

  syncMeta.bumpPendingPrefsBase(uid, 6000);
  assert.equal(syncMeta.readAccountSyncMeta(uid).prefsBaseUpdatedAtMs, 6000);
  assert.equal(syncMeta.readAccountSyncMeta(uid).pendingPrefs.themeMode, "dark");

  syncMeta.clearPendingCommuterPrefs(uid, 7000);
  const cleared = syncMeta.readAccountSyncMeta(uid);
  assert.equal(cleared.pendingPrefs, null);
  assert.equal(cleared.lastPrefsSyncedAtMs, 7000);
  assert.equal(cleared.lastSuccessfulSyncAtMs, 7000);
});

test("7. cross-device cloud preferences restore safely and ignore unknown or invalid values", () => {
  const remote = persistence.buildCommuterPrefsSnapshot({
    themeMode: "dark",
    language: "fil",
    fareType: "discounted",
    textSize: "xlarge",
    highContrast: true,
    preferredMode: "tricycle",
    routePreference: "fewer_transfers",
    maxWalkKm: "0.8",
    favoriteMunicipalities: ["Torrijos", "Evil<script>"],
    recordRecentDestinations: true,
    gpsBatteryProfile: "high_accuracy",
    injectedField: "ignored"
  });
  assert.equal(remote.themeMode, "dark");
  assert.deepEqual(remote.favoriteMunicipalities, ["Torrijos"]);
  assert.equal(Object.prototype.hasOwnProperty.call(remote, "injectedField"), false);

  // Empty or unknown pref objects are rejected rather than replacing local prefs with defaults.
  assert.equal(persistence.buildCommuterPrefsSnapshot({}), null);
  assert.equal(persistence.buildCommuterPrefsSnapshot(null), null);
  assert.equal(persistence.buildCommuterPrefsSnapshot("dark"), null);

  const mixed = persistence.buildCommuterPrefsSnapshot({
    themeMode: "neon",
    textSize: "giant",
    maxWalkKm: "99",
    gpsBatteryProfile: "turbo",
    highContrast: "yes"
  });
  assert.equal(mixed.themeMode, "system");
  assert.equal(mixed.textSize, "normal");
  assert.equal(mixed.maxWalkKm, "1.5");
  assert.equal(mixed.gpsBatteryProfile, "balanced");
  assert.equal(mixed.highContrast, false);

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /const remotePrefsSnap = buildCommuterPrefsSnapshot\(data\.prefs\);/);
  assert.match(auth, /updatePrefs\(mergedPrefs\)/);
  assert.match(auth, /savePrefsConflict\(uid, pendingPrefsSnap\)/);
  // Remote preference conflicts are preserved separately, never silently dropped.
  syncMeta.savePrefsConflict("uid_cross_1", remote);
  const conflict = syncMeta.readPrefsConflict("uid_cross_1");
  assert.equal(conflict.prefs.themeMode, "dark");
  assert.equal(typeof conflict.savedAtMs, "number");
});

test("8. account switching isolates profile, preferences, sync metadata, and pending writes", () => {
  const a = scope.getAccountScopedStorageKeys("uid_A");
  const b = scope.getAccountScopedStorageKeys("uid_B");
  assert.notEqual(a.prefs, b.prefs);
  assert.notEqual(a.savedPlaces, b.savedPlaces);
  assert.notEqual(a.rideLogs, b.rideLogs);

  syncMeta.markPendingCommuterPrefs(
    "uid_A",
    persistence.buildCommuterPrefsSnapshot({ themeMode: "dark" }),
    { baseUpdatedAtMs: 1, nowMs: 2 }
  );
  assert.equal(syncMeta.readAccountSyncMeta("uid_A").pendingPrefs.themeMode, "dark");
  assert.equal(syncMeta.readAccountSyncMeta("uid_B").pendingPrefs, null);

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /if \(auth\.currentUser\?\.uid !== uid\) return \{ ok: false, kind: "auth_expired" \};/);
  assert.match(auth, /if \(auth\.currentUser\?\.uid !== uid \|\| accountScopeUid !== uid\) return false;/);
  assert.match(auth, /if \(auth\.currentUser\?\.uid !== uid\) return "pending";/);
  assert.match(auth, /resetAccountSyncRuntime\(\);/);
  assert.match(auth, /applyAccountScope\(fbUser\.uid\)/);
  assert.match(auth, /if \(accountScopeUid !== user\.uid\) return;/);
});

test("9. guest mode stays local and guest data is never auto-merged or uploaded", () => {
  const guest = scope.getAccountScopedStorageKeys(null);
  assert.equal(guest.scope, null);
  assert.equal(guest.savedPlaces.includes(".acct."), false);
  const auth = readSrc("src/context/AuthContext.tsx");
  // Both profile pushes and preference pushes stop when there is no signed-in account.
  assert.match(auth, /if \(!currentUser\) return "unauthenticated";/);
  assert.match(auth, /const currentUser = auth\.currentUser;\s*\n\s*if \(!currentUser \|\| \(!currentUser\.emailVerified && !isGoogleAuthUser\)\) return null;/);
  assert.match(auth, /if \(!fbUser\) \{[\s\S]*?applyAccountScope\(null\);/);
  // Preference upload watcher requires an authenticated, verified, scope-matched user.
  const watcher = auth.slice(auth.indexOf("Persist commuter preference changes"), auth.indexOf("const updateProfileSettings"));
  assert.match(watcher, /if \(!user\?\.uid \|\| \(!user\.emailVerified && !isGoogleAuthUser\)\) return;/);
  assert.match(watcher, /if \(accountScopeUid !== user\.uid\) return;/);
});

test("10. offline pending changes show the exact waiting message and keep local data", () => {
  assert.equal(
    persistence.getAccountSyncErrorMessage("offline", false),
    "Changes saved locally. Waiting for connection."
  );
  assert.ok(persistence.getAccountSyncErrorMessage("offline", true).length > 10);
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /function isBrowserOffline\(\): boolean/);
  assert.match(auth, /if \(isBrowserOffline\(\)\) return \{ ok: false, reason: "offline" \};/);
  assert.match(auth, /if \(isBrowserOffline\(\)\) return \{ ok: false, kind: "offline" \};/);
  assert.match(auth, /setProfileSyncState\("pending", true\);/);
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /Changes saved locally\. Waiting for connection\./);
  assert.match(modal, /data-testid="auth_account_sync_status"/);
});

test("11. failed synchronization retries safely with timeouts and bounded backoff", async () => {
  const kind = persistence.classifyAccountSyncError(
    Object.assign(new Error("profile update timed out"), { code: "deadline-exceeded" })
  );
  assert.equal(kind, "timeout");
  await assert.rejects(
    persistence.withTimeout(new Promise(() => {}), 10, "test request"),
    (err) => err.code === "deadline-exceeded"
  );
  assert.equal(await persistence.withTimeout(Promise.resolve(42), 100, "fast"), 42);

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /withTimeout\(/);
  assert.match(auth, /window\.addEventListener\("online", handleOnline\)/);
  assert.match(auth, /void retryPendingProfileSaveRef\.current\(uid, true\);/);
  assert.match(auth, /void retryPendingPrefsRef\.current\(uid, true\);/);
  assert.match(auth, /schedulePrefsRetry/);
  assert.match(auth, /if \(attempts >= 5\) return;/);
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /data-testid="auth_profile_retry_sync_btn"/);
  assert.match(modal, /data-testid="auth_prefs_retry_sync_btn"/);
  assert.match(modal, /onClick=\{\(\) => void retryPendingPrefsSync\(\)\}/);
});

test("12. duplicate records and duplicate writes are prevented", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /const remotePlaceIds = new Set<string>\(\);/);
  assert.match(auth, /const remoteLogIds = new Set<string>\(\);/);
  assert.match(auth, /if \(remotePlaceIds\.has\(docId\) \|\| pendingPlaceDeleteSet\.has\(docId\)\) continue;/);
  assert.match(auth, /if \(remoteLogIds\.has\(docId\) \|\| pendingLogDeleteSet\.has\(docId\)\) continue;/);
  assert.match(auth, /profileSaveInFlightRef\.current\?\.uid === currentUser\.uid/);
  assert.match(auth, /if \(prefsSyncInFlightRef\.current\?\.uid === uid\)/);
  assert.match(auth, /if \(prefsLastSyncedSnapRef\.current === key\) return;/);
  assert.match(auth, /if \(!commuterPrefsEqual\(localSnap, DEFAULT_COMMUTER_PREFS_SNAPSHOT\)\)/);
  // Coordinate writes stay paired so a partial update cannot create mismatched records.
  assert.match(auth, /if \(hasLatPatch \|\| hasLngPatch\) \{/);
});

test("13. stale data never overwrites newer cloud data; conflicts preserve both copies", () => {
  const fresh = persistence.evaluateProfileWriteFreshness({
    baseUpdatedAtMs: 1000,
    remoteUpdatedAtMs: 1000,
    pendingFields: ["displayName"],
    localValues: { displayName: "Local Name" },
    remoteData: { displayName: "Old Name" }
  });
  assert.equal(fresh, "proceed");

  assert.equal(
    persistence.evaluateProfileWriteFreshness({
      baseUpdatedAtMs: 1000,
      remoteUpdatedAtMs: 2000,
      pendingFields: ["displayName"],
      localValues: { displayName: "Local Name" },
      remoteData: { displayName: "Other Device" }
    }),
    "conflict"
  );

  // Idempotent retry: remote already has the same pending value.
  assert.equal(
    persistence.evaluateProfileWriteFreshness({
      baseUpdatedAtMs: 1000,
      remoteUpdatedAtMs: 2000,
      pendingFields: ["displayName", "homeLat"],
      localValues: { displayName: "Same Name", homeLat: 13.35 },
      remoteData: { displayName: "  Same Name ", homeLat: 13.3500001 }
    }),
    "proceed"
  );

  // A field removed remotely counts as a conflict.
  assert.equal(
    persistence.evaluateProfileWriteFreshness({
      baseUpdatedAtMs: 1000,
      remoteUpdatedAtMs: 2000,
      pendingFields: ["homeBarangay"],
      localValues: { homeBarangay: "Laylay" },
      remoteData: {}
    }),
    "conflict"
  );

  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(auth, /Stale-write guard: never overwrite a newer cloud revision/);
  assert.match(auth, /evaluateProfileWriteFreshness\(\{/);
  assert.match(auth, /writeStoredProfileConflict\(uid, storedProfile\)/);
  assert.match(auth, /return "conflict";/);
  assert.match(auth, /if \(prefsResolution === "conflict_preserve_both" && pendingPrefsSnap\)/);
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /result === "conflict"/);
  assert.match(modal, /Newer changes from another device were loaded/);
});

test("14. unauthorized access is rejected by existing rules and the proposed prefs rules stay owner-only", () => {
  const rules = readSrc("firestore.rules");
  assert.equal(/allow\s+read,\s*write\s*:\s*if\s+true/.test(rules), false);
  assert.equal(/allow\s+write\s*:\s*if\s+true/.test(rules), false);
  assert.match(rules, /allow get: if isOwner\(userId\) \|\| isAdmin\(\);/);
  assert.match(rules, /match \/\{document=\*\*\}/);
  assert.match(rules, /allow read, write: if false;/);
  // The live rules file is deliberately unchanged for Phase 4 (manual review only).
  const proposalPath = "docs/phase-04-firestore-rules-proposed.diff";
  assert.equal(fs.existsSync(proposalPath), true);
  const proposal = fs.readFileSync(proposalPath, "utf8");
  assert.match(proposal, /prefs/);
  assert.match(proposal, /isValidCommuterPrefs/);
  assert.equal(/allow\s+read,\s*write\s*:\s*if\s+true/.test(proposal), false);
  assert.equal(/allow\s+write\s*:\s*if\s+true/.test(proposal), false);
  // The app never reads or writes another user's UID path.
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.equal(/doc\(db, "users", (?!uid|fbUser\.uid|userId)/.test(auth), false);
});

test("15. profile validation still rejects empty, control-only, and mismatched location input", () => {
  assert.equal(form.validateDisplayName("   ").ok, false);
  assert.equal(form.validateDisplayName("---").ok, false);
  assert.equal(form.validateDisplayName("A".repeat(101)).ok, false);
  assert.equal(form.validateDisplayName("Maria Peña").ok, true);
  assert.equal(form.validateLocationPair("Boac", "Laylay", ["Laylay"]).ok, true);
  assert.equal(form.validateLocationPair("Boac", "Bambang", ["Laylay"]).ok, false);
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /validateDisplayName\(displayName\)/);
  assert.match(modal, /validateLocationPair\(/);
  assert.match(modal, /data-testid="auth_display_name_error"/);
  assert.match(modal, /data-testid="auth_location_error"/);
});

test("16. photo validation blocks dangerous/large files and no cloud storage SDK is claimed", () => {
  assert.equal(avatar.validateAvatarFile({ type: "image/svg+xml", size: 100, name: "x.svg" }).ok, false);
  assert.equal(avatar.validateAvatarFile({ type: "image/png", size: 11 * 1024 * 1024, name: "x.png" }).ok, false);
  assert.equal(avatar.validateAvatarFile({ type: "image/jpeg", size: 4096, name: "x.jpg" }).ok, true);
  assert.equal(avatar.isValidAvatarDataUrl("data:image/jpeg;base64,AAAA"), true);
  assert.equal(avatar.isValidAvatarDataUrl(`data:image/jpeg;base64,${"A".repeat(28001)}`), false);

  // No Firebase Storage is configured in the project: the compressed avatar stays in the
  // size-limited profile field and the limitation is reported, not hidden.
  const pkg = JSON.parse(readSrc("package.json"));
  assert.equal(Boolean(pkg.dependencies["@firebase/storage"]), false);
  const anyStorageImport = ["src/context/AuthContext.tsx", "src/utils/avatarUpload.ts", "src/components/modals/AuthModal.tsx"]
    .map(readSrc)
    .some((src) => src.includes("firebase/storage"));
  assert.equal(anyStorageImport, false);
  const report = readSrc("docs/phase-04-manage-account-audit.md");
  assert.match(report, /Firebase Storage/i);
  assert.match(report, /28,?000|28KB|28 KB|28,000/);
});

test("17. empty or partial database documents are handled without overwriting valid data", () => {
  assert.equal(persistence.isCompleteProfileDocument({}), false);
  assert.equal(persistence.isCompleteProfileDocument(null), false);
  assert.equal(persistence.isCompleteProfileDocument({ uid: "u", displayName: "Name" }), false);
  const auth = readSrc("src/context/AuthContext.tsx");
  // Missing document: safe create. Existing document (even partial): loaded, never reset.
  assert.match(auth, /if \(snap\.exists\(\)\) \{\s*\n\s*return loadProfileFromSnap\(snap\.data\(\)\);/);
  assert.match(auth, /const hasOwn = \(key: string\) => Object\.prototype\.hasOwnProperty\.call\(data, key\);/);
  // Optional fields missing from the cloud fall back to local values only when absent.
  assert.match(auth, /const resolvedAvatar = hasOwn\("avatarDataUrl"\) \? remoteAvatar : fallbackAvatar;/);
  assert.match(auth, /const resolvedBrgy = hasOwn\("homeBarangay"\)/);
});

test("18. existing database compatibility: additive schema only, minimal patches, no destructive migration", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  // New prefs collection field is written only through updateDoc, never in the create payload.
  assert.equal(/setDoc\([\s\S]{0,600}prefs:/.test(auth), false);
  assert.match(auth, /updateDoc\(doc\(db, "users", uid\), \{\s*\n\s*prefs: snapshot,/);
  // No migration that deletes or rewrites existing collections. Phase 5 deleteDoc calls are
  // limited to owner-requested saved place and ride log removals inside the user's subcollections.
  const deleteCalls = auth.match(/deleteDoc\([^)]*\)/g) ?? [];
  assert.equal(deleteCalls.length > 0, true);
  for (const call of deleteCalls) {
    assert.match(call, /deleteDoc\(doc\(db, "users", uid, "(savedPlaces|rideLogs)"/);
  }
  assert.equal(auth.includes("writeBatch(db).delete"), false);
  assert.equal(auth.includes("resetFirestore"), false);
  // Existing legacy guest keys remain untouched (Phase 2 behavior preserved).
  const scope = readSrc("src/utils/accountStorageScope.ts");
  assert.match(scope, /STORAGE_KEYS\.savedPlaces/);
  assert.match(scope, /STORAGE_KEYS\.rideLogs/);
  assert.match(scope, /STORAGE_KEYS\.prefs/);
  // Blueprint documents the additive optional prefs field.
  const blueprint = JSON.parse(readSrc("firebase-blueprint.json"));
  assert.ok(blueprint.entities.UserProfile.properties.prefs);
  assert.equal(blueprint.entities.UserProfile.required.includes("prefs"), false);
});

test("19. failed saves produce friendly messages with no raw technical details", () => {
  const cases = [
    [Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" }), "offline"],
    [Object.assign(new Error("deadline exceeded"), { code: "deadline-exceeded" }), "timeout"],
    [Object.assign(new Error("Missing or insufficient permissions."), { code: "permission-denied" }), "permission"],
    [Object.assign(new Error("Firebase: Error (auth/user-token-expired)."), { code: "auth/user-token-expired" }), "auth_expired"],
    [Object.assign(new Error("service unavailable"), { code: "unavailable" }), "unavailable"],
    [Object.assign(new Error("No document to update"), { code: "not-found" }), "not_found"],
    [Object.assign(new Error("Invalid argument: displayName"), { code: "invalid-argument" }), "invalid"],
    [new Error("something odd"), "unknown"]
  ];
  for (const [err, expected] of cases) {
    assert.equal(persistence.classifyAccountSyncError(err), expected);
  }
  const forbidden = ["permission-denied", "auth/", "token", "stack", "firestore.googleapis", "projectId"];
  for (const kind of ["offline", "timeout", "permission", "auth_expired", "unavailable", "not_found", "invalid", "unknown"]) {
    const en = persistence.getAccountSyncErrorMessage(kind, false);
    const fil = persistence.getAccountSyncErrorMessage(kind, true);
    assert.ok(en.length > 10 && fil.length > 10);
    for (const bad of forbidden) {
      assert.equal(en.toLowerCase().includes(bad.toLowerCase()), false, `${kind} leaks ${bad}`);
      assert.equal(fil.toLowerCase().includes(bad.toLowerCase()), false, `${kind} fil leaks ${bad}`);
    }
  }
  assert.match(persistence.getAccountSyncErrorMessage("auth_expired", false), /sign in again/i);
  assert.match(persistence.getAccountSyncErrorMessage("permission", false), /security rules/i);

  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /getAccountSyncErrorMessage\(profileSyncErrorKind \?\? "unknown", fil\)/);
  assert.match(modal, /getAccountSyncErrorMessage\(prefsSyncErrorKind \?\? "unknown", fil\)/);
  // Unsaved input is kept after a failed save (no draft reset in the error branch).
  const saveHandler = modal.slice(modal.indexOf("const handleSaveProfile"), modal.indexOf("const avatarDisplaySrc"));
  assert.match(saveHandler, /result === "error" \|\| result === "unauthenticated"/);
  assert.equal(/setDisplayName\(""\)/.test(saveHandler), false);
});

test("20. no false success notifications: success appears only after server confirmation", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.equal(/Saved Successfully/i.test(auth), false);
  const commit = auth.slice(auth.indexOf("const commitPendingProfileCloud"), auth.indexOf("const retryPendingForUid"));
  const okIndex = commit.indexOf("if (res.ok) {");
  const syncedIndex = commit.indexOf("setProfileSyncState(\"synced\", false);", okIndex);
  const metaIndex = commit.indexOf("markAccountSyncSuccess(uid, syncedAt, { profile: true });");
  assert.ok(okIndex > 0 && syncedIndex > okIndex && metaIndex > okIndex);
  assert.match(commit, /if \(res\.reason === "offline"\) \{[\s\S]*?setProfileSyncState\("pending", true\);/);
  // Preferences success is also gated by a confirmed write.
  const prefsCommit = auth.slice(auth.indexOf("const commitPrefsForUid"), auth.indexOf("const retryPendingPrefsForUid"));
  assert.ok(prefsCommit.indexOf("if (res.ok) {") > 0);
  assert.ok(
    prefsCommit.indexOf("markAccountSyncSuccess(uid, syncedAt, { prefs: true });") >
      prefsCommit.indexOf("if (res.ok) {")
  );
  // Sync timestamp is recorded only after the bounded cloud sync completes without errors.
  const syncFn = auth.slice(auth.indexOf("const syncCloudData = useCallback"), auth.indexOf("const autoSyncReadyUidRef"));
  assert.ok(syncFn.indexOf("markAccountSyncSuccess(uid, summary.syncedAtMs);") > 0);
  assert.ok(
    syncFn.indexOf("markAccountSyncSuccess(uid, summary.syncedAtMs);") <
      syncFn.lastIndexOf("return summary;")
  );
  // A sync that leaves queued deletions/edits pending must not record a confirmed sync time.
  assert.ok(
    syncFn.indexOf("if (remainingPending) {") <
      syncFn.indexOf("markAccountSyncSuccess(uid, summary.syncedAtMs);")
  );

  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /All changes synchronized\./);
  assert.match(modal, /profileSyncStatus === "pending"/);
  assert.match(modal, /prefsSyncStatus === "pending"/);
  assert.equal(/Saved Successfully/i.test(modal), false);
  // Dashboard sync status shows waiting text while pending, success text only otherwise.
  const dash = modal.slice(modal.indexOf("const accountSyncStatusText"), modal.indexOf("const lastSuccessfulSyncLabel"));
  assert.ok(dash.indexOf("hasPendingAccountSync") < dash.indexOf("All changes synchronized."));
});

test("dashboard date formatting uses real timestamps only", () => {
  assert.equal(persistence.formatAccountDate(null, "en"), null);
  assert.equal(persistence.formatAccountDate(0, "en"), null);
  assert.equal(persistence.formatAccountDate(Number.NaN, "fil"), null);
  const label = persistence.formatAccountDate(Date.UTC(2026, 0, 15, 12, 0, 0), "en");
  assert.ok(typeof label === "string" && label.length > 4);

  const modal = readSrc("src/components/modals/AuthModal.tsx");
  // Dashboard shows verified email, Google connection, created date, home, sync status,
  // last successful sync, Edit Profile, and Sign Out from real account data.
  assert.match(modal, /data-testid="auth_account_dashboard"/);
  assert.match(modal, /data-testid="auth_email_verified_status"/);
  assert.match(modal, /data-testid="auth_google_connection_status"/);
  assert.match(modal, /data-testid="auth_account_created_date"/);
  assert.match(modal, /data-testid="auth_home_summary"/);
  assert.match(modal, /data-testid="auth_account_sync_status"/);
  assert.match(modal, /data-testid="auth_last_successful_sync"/);
  assert.match(modal, /data-testid="auth_edit_profile_btn"/);
  assert.match(modal, /data-testid="auth_dashboard_signout_btn"/);
  assert.match(modal, /user\?\.emailVerified/);
  assert.match(modal, /user\?\.metadata\?\.creationTime/);
  assert.equal(/lorem ipsum|fake user|dummy user/i.test(modal), false);
});
