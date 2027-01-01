# MoryonGo v2.9.0 (8) — Phase 2 Report

## Account Data Integrity, Cloud Synchronization & System Error Fixes

Date: 2027-01-01
Status: Implementation complete locally. No database, rules, Android, or production deployment was performed.

---

## 1. Executive Summary

Phase 2 fixes the verified Phase 1 issues in the existing account, profile, and sync code.

Implemented in the existing React/TypeScript + Firebase Auth + Cloud Firestore app:

1. Cross-account data mixing is prevented. Saved places, ride logs, and preferences (`fareType`, `language`) now use Firebase UID-scoped localStorage keys. Sign-out and account switching clear account state in memory and reload the next account's own data. Stale async responses from a previous account are blocked by UID checks.
2. Profile cloud save is now a minimal field patch. Only fields explicitly passed to `updateProfileSettings` are written to Firestore, with `updatedAt: serverTimestamp()`. Other fields in `/users/{uid}` are preserved.
3. Pending saves are tracked locally per UID with the list of pending fields, a pending timestamp, and a base cloud revision timestamp. The pending flag is cleared only after Firestore confirms the write. Failed writes stay pending and can be retried manually or automatically.
4. Local/cloud conflicts are resolved with an explicit policy. If cloud data is newer than the local base, or ordering cannot be established, the app preserves both versions (local copy saved to a separate conflict key) and adopts the cloud version. Outdated local data never auto-overwrites newer cloud data. Old-format pending flags without a field list are preserved, not auto-uploaded.
5. Preferences in More → Preferences (FARE TYPE and LANGUAGE) now sync to the signed-in Firestore profile immediately. Guest preferences stay local.
6. AuthModal shows an accurate saving indicator, pending/sync/error/success status, a Retry sync button, and disables duplicate saves and avatar actions while a save is in flight.

No Firestore schema, collection, rule, or admin changes were made. No new fields or collections were added to Firestore; the new pending/conflict metadata is stored only in local device storage.

All checks pass: `npm run build` (exit 0), `npm run lint` (exit 0), and 224/224 automated tests (217 existing + 7 new).

Not performed: live Firebase Auth/Firestore, emulator, Android WebView/APK, or cross-device testing. See Section 13.

---

## 2. Issues Fixed

| Phase 1 issue | Fix in Phase 2 |
| --- | --- |
| Shared local keys for saved places, ride logs, preferences (cross-account mixing) | UID-scoped keys via `getAccountScopedStorageKeys(uid)` in `accountStorageScope.ts`; all reads/writes in `MoryonContext.tsx` use the active scope. Guest keeps the legacy keys. |
| Guest/legacy data could upload to another account | Sign-in always switches the scope and reloads state from that account's scoped keys before any sync. Legacy shared data stays as guest data and is never auto-assigned or auto-uploaded. |
| Stale responses after account switch | UID and `accountScopeUid` guards in profile load, sync, cloud writes, and state setters. |
| Full profile document overwrite risk | `updateProfileSettings` now builds a minimal `cloudPatch` from only the explicitly provided fields plus `updatedAt`. |
| Pending flag not cleared after fallback save / false success | Single commit path `commitPendingProfileCloud`. Pending is cleared only inside `if (res.ok)`. Success toast is shown only after confirmation; failures show "Unable to sync. Please try again." or "Changes saved locally. Waiting for sync." |
| Local edit could overwrite newer cloud profile on next load | `resolveProfileSyncOnLoad` in `profileSyncPolicy.ts` returns `use_remote`, `use_local_pending`, or `conflict_preserve_both`. Conflict copies are stored at `moryongo.profileConflict.v1.<uid>`. |
| Preferences needed Manage Account to reach Firestore | `MoreScreen.tsx` mirrors FARE TYPE and LANGUAGE changes to `updateProfileSettings` when signed in. |
| Unclear save status / duplicate saves in AuthModal | Accurate status block (`auth_profile_sync_status`), retry button (`auth_profile_retry_sync_btn`), disabled Save/upload/remove while saving, and result-aware avatar messages. |

---

## 3. Exact Files Modified

Phase 2 files (relative to repository root):

| File | Change |
| --- | --- |
| `src/utils/accountStorageScope.ts` | **New.** `sanitizeAccountScopeUid`, `getAccountScopedStorageKeys`. Guest returns the original keys; signed-in accounts get `moryongo.places.v2.acct.<uid>`, `moryongo.rideLogs.v1.acct.<uid>`, `moryongo.prefs.v2.acct.<uid>`. |
| `src/utils/profileSyncPolicy.ts` | **New.** Pure `resolveProfileSyncOnLoad` conflict-resolution policy. |
| `src/utils/profileStorage.ts` | Extended local backup with optional `pendingFields`, `pendingSyncAtMs`, `baseUpdatedAtMs` (sanitized on read/write). Added `writeStoredProfileConflict` / `readStoredProfileConflict`. |
| `src/context/MoryonContext.tsx` | Added `accountScopeUid` and `applyAccountScope(uid)` to context. Scoped reads/writes for preferences, saved places (3 sites including pin picker), and ride logs (smart ride, GPS trip, add, planned trip, notes, delete, clear). Initial load still reads guest legacy keys. |
| `src/context/AuthContext.tsx` | Added `isSavingProfile`, `profileSyncStatus`, `pendingProfileChanges`, `retryPendingProfileSave`. Added minimal-patch pending sync (`commitPendingProfileCloud`, `retryPendingForUid`), conflict-aware profile load, local backup pending metadata, UID/scope guards, retry triggers (manual, `online`, sign-in, bounded auto retry 5s/10s/20s/40s/60s, max 5 attempts per UID/session), sign-out cleanup, and scope switching on sign-in/sign-out/redirect. `updateProfileSettings` now returns `Promise<ProfileSaveResult>`. |
| `src/components/modals/AuthModal.tsx` | Status block with saving/pending/error/synced states, Retry sync button, disabled duplicate saves, result-aware avatar upload/remove handling. Existing layout, colors, and test hooks preserved. |
| `src/screens/MoreScreen.tsx` | `handlePreferenceSelect` mirrors LANGUAGE and FARE TYPE to `updateProfileSettings` for signed-in users; guests stay local-only. |
| `tests/accountSyncFixes.test.mjs` | **New.** 7 regression tests. |
| `docs/phase-02-account-sync-fixes.md` | **New.** This report. |

Pre-existing uncommitted changes from earlier turns were left untouched and are not part of Phase 2: `src/components/ModalSheet.tsx`, `src/components/modals/WelcomeGuideModal.tsx`, `src/constants/marinduque.ts` (Overpass mirror), `src/index.css`, `src/screens/RoutesScreen.tsx`, `package-lock.json`, `tsconfig.tsbuildinfo`, `docs/phase-01-existing-profile-audit.md`.

No changes to `firestore.rules`, `firebase-blueprint.json`, Firebase config, Android code, or navigation.

---

## 4. Profile Save Flow

For a signed-in user, `updateProfileSettings(patch)`:

1. Rejects if there is no signed-in user (`"unauthenticated"`).
2. Deduplicates concurrent saves for the same UID via `profileSaveInFlightRef` (returns the same promise).
3. Validates and sanitizes each explicitly provided field (display name, avatar, discount type, home municipality, barangay, coordinates, language) using existing sanitizers.
4. Builds `cloudPatch` with only the fields present in `patch`. No other fields are sent.
5. Saves the merged profile to the UID-scoped local backup with `pendingCloudSync: true`, the merged list of pending fields, `pendingSyncAtMs`, and `baseUpdatedAtMs`. Avatar is also saved via the existing UID-scoped avatar storage.
6. Updates in-memory profile, home origin (if location fields changed), and preferences (if discount/language changed), guarded by `auth.currentUser?.uid === uid`.
7. Calls `commitPendingProfileCloud(uid)`:
   - Ensures the profile document exists if Firestore returns `not_found` (existing `ensureUserProfile` create-only behavior).
   - Calls `pushProfilePatch(uid, patch)` which writes the minimal patch plus `updatedAt: serverTimestamp()`.
   - On success: clears `pendingCloudSync` and pending metadata in the backup, updates the local base revision, resets retry counters, sets status `synced`, shows a confirmed toast.
   - On offline failure: keeps pending, sets status `pending`, schedules bounded retry, returns `"pending"`.
   - On other failure: keeps pending, sets status `error`, returns `"error"`.
8. Returns `"synced" | "pending" | "error" | "noop" | "unauthenticated"`.

Result-aware messages:

- `"Profile updated successfully."` / `"Matagumpay na na-update ang profile."` (synced)
- `"Profile photo updated successfully."` (avatar-only sync)
- `"Changes saved locally. Waiting for sync."` / `"Naka-save sa device ang mga pagbabago. Hinihintay ang sync."` (offline pending)
- `"Unable to sync. Please try again."` / `"Hindi ma-sync. Pakisubukang muli."` (error)
- `"Profile sync completed."` / `"Kumpleto na ang profile sync."` (retry success)

---

## 5. Pending Synchronization Behavior

- Pending state lives in local storage per UID: `moryongo.profile.v1.<uid>` with `pendingCloudSync: true`, `pendingFields`, `pendingSyncAtMs`, `baseUpdatedAtMs`.
- Pending flag clears only after Firestore update resolves successfully.
- Retry triggers:
  - Manual Retry sync button in AuthModal (visible when pending/error and pending changes exist).
  - Browser `online` event.
  - Next sign-in of the same UID (initial sync effect runs ensure → sync → pending retry for that UID only).
  - Bounded automatic retries: 5s, 10s, 20s, 40s, 60s; maximum 5 attempts per UID per session. No infinite loop.
- Retries run only when `auth.currentUser?.uid` matches the pending backup's UID and the active account scope matches. Sign-out cancels the timer and clears in-flight references.
- Old-format pending flags (no `pendingFields` list) are not uploaded. The local copy is preserved via `writeStoredProfileConflict`, the pending flag is cleared, and the user is told the older local copy was preserved separately and to reload for the latest cloud data.
- Interrupted request handling: if the account changes during a write, the result is ignored for UI updates and the new account's sync is not started with the old UID.

---

## 6. Account Data Isolation Behavior

- `getAccountScopedStorageKeys(uid)`:
  - Guest (`null`/empty UID): original keys (`moryongo.places.v2`, `moryongo.rideLogs.v1`, `moryongo.prefs.v2`).
  - Signed-in UID: `moryongo.places.v2.acct.<uid>`, `moryongo.rideLogs.v1.acct.<uid>`, `moryongo.prefs.v2.acct.<uid>`.
  - UID is sanitized before use in a key; invalid/blank UID falls back to guest scope.
- `MoryonContext.applyAccountScope(uid)` sets the scope refs, reloads prefs/saved places/ride logs from the scoped keys, and updates `accountScopeUid`.
- `AuthContext` calls `applyAccountScope(uid)` on sign-in and redirect completion, and `applyAccountScope(null)` on sign-out (after clearing in-memory account state). The initial sync runs only when `accountScopeUid === user.uid`, so an account's sync cannot start while guest or another account's state is loaded.
- All account-owned writes in `MoryonContext` use `scopeKeysRef.current.*`, so signing out or switching cannot write into another account's keys.
- Existing UID-scoped keys remain unchanged: `moryongo.profile.v1.<uid>`, `moryongo.avatar.v1.<uid>`, `moryongo.homeOrigin.v1.<uid>`.
- Stale response guards: profile load, cloud sync uploads, profile cloud writes, and state setters check the current Firebase UID and/or `accountScopeUid`.

---

## 7. Legacy Data Preservation Strategy

- Legacy shared keys (`moryongo.places.v2`, `moryongo.rideLogs.v1`, `moryongo.prefs.v2`) are never deleted or renamed.
- They are treated as guest data. Guest mode continues to read and write them exactly as before.
- There is no automatic migration of legacy shared data into any account, because ownership cannot be reliably established from the existing local format. Legacy guest data stays as guest data and is never auto-uploaded to a signed-in account.
- A legacy local profile backup with the old pending flag is preserved as a separate conflict copy (`moryongo.profileConflict.v1.<uid>`) instead of being pushed to Firestore.
- Existing conflict copies are read-only reference data for the user; they are not uploaded.

---

## 8. Preference Synchronization

- More → Preferences: `handlePreferenceSelect` updates `prefs` locally first (existing behavior).
- When signed in:
  - LANGUAGE: calls `updateProfileSettings({ language: val === "fil" ? "fil" : "en" })`.
  - FARE TYPE: maps `regular` → `discountType: "regular"`; `discounted` → keeps the existing non-regular discount category (`student`/`senior`/`pwd`) if present, otherwise `"student"`.
- Guests: no Firestore call; preferences remain local in guest keys.
- Cloud failure keeps the local preference, marks profile sync pending/error, and uses the same retry mechanism. Loading the profile from cloud also mirrors `fareType` and `language` back into local preferences.
- No new preferences were added.

---

## 9. Local/Cloud Conflict Handling

`resolveProfileSyncOnLoad({ hasPendingLocalEdits, legacyPendingWithoutFields, baseUpdatedAtMs, remoteUpdatedAtMs })`:

| Condition | Result |
| --- | --- |
| No pending local edits | `use_remote` |
| Legacy pending flag with no field list | `conflict_preserve_both` |
| Pending edits, both timestamps known, remote ≤ local base | `use_local_pending` (local kept and retried) |
| Pending edits, remote > local base | `conflict_preserve_both` |
| Pending edits, either timestamp missing/zero | `conflict_preserve_both` |

- `use_remote`: cloud values win for all profile fields; local backup is updated as synced and preferences are mirrored.
- `use_local_pending`: the pending field set is applied on top of the cloud profile; pending metadata is retained so it can sync.
- `conflict_preserve_both`: the local version is copied to `moryongo.profileConflict.v1.<uid>` before the cloud version is adopted; pending metadata is cleared only locally after preserving the copy; a toast tells the user that an older local copy was preserved and the latest cloud version is used.
- The remote timestamp comes from the Firestore document's `updatedAt` (Timestamp/Date/number `toMillis` handling in `loadProfileFromSnap`). The local base timestamp comes from the local backup's `baseUpdatedAtMs` (set at last confirmed cloud sync/sign-in seed).

---

## 10. Database Changes

None.

- No new collections, documents, or fields in Firestore.
- Writes continue to target `users/{uid}` with existing allowed fields (`displayName`, `avatarDataUrl`, `discountType`, `homeMunicipality`, `homeBarangay`, `homeLat`, `homeLng`, `language`, plus existing `photoURL` when created) and `updatedAt: serverTimestamp()`.
- `savedPlaces` and `rideLogs` subcollections continue to use the existing structure through existing write paths.
- No changes to `firestore.rules`, `firebase-blueprint.json`, admin records, or deployment.

---

## 11. Existing Features Preserved

- Guest mode and guest data (legacy keys still used by guests).
- Google Sign-In, redirect flow, Android auth bridge, browser fallback.
- Profile photo upload and removal.
- Profile editing and existing profile fields.
- Saved places and ride logs (now scoped per account).
- Five-step welcome guide, Commuter Guide, map system, routes and fares, municipalities/barangays, terminals/destinations, admin features, all existing content.
- Existing MoryonGo branding, colors, layout, and navigation.
- Existing tests and test hooks (`auth_avatar_file_input`, `auth_home_barangay_select`, `auth_coordinate_privacy_note`, `hydratedUidRef`, etc.).

---

## 12. Test Results

Actual commands run in `repo/` on 2027-01-01:

| Check | Command | Result |
| --- | --- | --- |
| Build (tsc + vite) | `npm run build` | Pass, exit 0 |
| Lint | `npm run lint` | Pass, exit 0 (no warnings) |
| Automated tests | `node --test tests/*.mjs` | **224 tests, 224 pass, 0 fail** |

- Baseline was 217 passing tests (existing files unchanged except the new test file).
- New test file: `tests/accountSyncFixes.test.mjs` — **7 tests, all pass**:
  1. Account storage keys are isolated per UID; guest keeps legacy keys; UID sanitization prevents key collisions.
  2. Conflict policy: newer cloud data is never overwritten by stale local data; unknown ordering preserves both; legacy pending without fields preserves both.
  3. Profile storage: pending fields are stored, filtered, and cleared correctly; conflict backup is separate and does not replace the main backup.
  4. `MoryonContext` scoping invariants (UID-scoped reads/writes; no shared-key writes remain).
  5. `AuthContext` invariants: minimal patch, no old full-overwrite payloads, pending-field backup, confirmed-only clear, retry triggers, max 5 attempts, conflict preservation, required messages, duplicate-save guard.
  6. `AuthModal` status/Retry/disabled-button invariants and preserved test hooks.
  7. `MoreScreen` preference mirroring for FARE TYPE and LANGUAGE; guests stay local.

Test bundles for these tests were prepared with esbuild from the project's local dev dependency, e.g.:

```
npx esbuild src/utils/accountStorageScope.ts --bundle --format=esm --platform=node --outfile=/tmp/accountStorageScope.bundle.mjs
npx esbuild src/utils/profileSyncPolicy.ts   --bundle --format=esm --platform=node --outfile=/tmp/profileSyncPolicy.bundle.mjs
npx esbuild src/utils/profileStorage.ts      --bundle --format=esm --platform=node --outfile=/tmp/profileStorage.bundle.mjs
```

plus the 30 existing bundles referenced by the existing tests. No `npm test` script exists in `package.json`; tests are run with `node --test tests/*.mjs`.

### Scenario coverage (requested A–O)

Verified by automated tests (pure logic/storage and source invariants):

- C (pending retry logic policy and retry triggers present in code), D (pending metadata cleared only after confirmed write), M (stale local never overwrites newer cloud), I (guest keys and local-only preferences), J (legacy shared keys untouched and readable as guest keys), K/L (preference sync code), H (scope switching before sync; no cross-account write paths), N (existing tests still pass; scoped keys never touch legacy keys).

Not verified live (see Section 13):

- A/B/E/F/G/O end-to-end with real Firestore/Auth, app close/reopen, real sign-out/sign-in cycles, and interrupted network requests on a device.

---

## 13. Remaining Limitations

- **Not tested live:** Google Sign-In, Firestore reads/writes, offline behavior, and retries against a real Firebase project or the Firebase Emulator were not run. Verification of these flows used unit tests on pure helpers, a stubbed `window.localStorage`, and source-invariant tests.
- **Not tested on Android:** WebView auth bridge, APK return callback, and mobile layout behavior were not exercised. AuthModal changes keep existing components and styles, but were not visually inspected in a running app.
- **Not tested cross-device:** Conflict resolution between two devices editing the same profile is covered only by the timestamp-based policy unit tests. Firestore server timestamp resolution is millisecond-level; simultaneous edits within the same millisecond could resolve as "use_local_pending".
- **Legacy data is not migrated:** Saved places/ride logs created before Phase 2 under shared guest keys remain guest data and do not appear inside any signed-in account. This is intentional to avoid misattributing data.
- **Legacy pending profile flag:** An old local profile backup marked pending without a field list is preserved as a conflict copy instead of being uploaded; the user adopts cloud data. Manual re-entry of those old edits may be needed.
- **Automatic retry cap:** Five attempts per UID per session. Further retries need a manual tap, an `online` event, or a new sign-in.
- **`tsconfig.tsbuildinfo` and `package-lock.json`** appear modified from local build/install steps, unrelated to Phase 2 logic.

---

## 14. Rollback Instructions

All Phase 2 changes are local and uncommitted. Pre-existing unrelated uncommitted changes (layout files, Overpass mirror, Phase 1 doc) must not be reverted.

Targeted rollback of Phase 2 only:

```
# 1. Restore the five tracked source files to their pre-Phase-2 state (HEAD)
git checkout -- src/context/AuthContext.tsx src/context/MoryonContext.tsx \
  src/utils/profileStorage.ts src/components/modals/AuthModal.tsx src/screens/MoreScreen.tsx

# 2. Remove new Phase 2 files
rm -f src/utils/accountStorageScope.ts src/utils/profileSyncPolicy.ts \
  tests/accountSyncFixes.test.mjs docs/phase-02-account-sync-fixes.md
```

Local storage notes:

- No destructive migration was applied. Phase 2 only added new keys: `moryongo.places.v2.acct.<uid>`, `moryongo.rideLogs.v1.acct.<uid>`, `moryongo.prefs.v2.acct.<uid>`, and `moryongo.profileConflict.v1.<uid>`. Legacy guest keys were left unchanged.
- After rollback, scoped keys and conflict copies remain on devices as harmless orphaned data; they can be left in place or cleared per device. The old code reads only the original shared keys and `moryongo.profile.v1.<uid>`.

Verification after rollback: `cd repo && npm run build && npm run lint`.

---

## 15. Recommended Phase 3

Phase 3 should build on this Phase 2 base only after approval. Recommended next steps, in order:

1. **Live verification in a staging Firebase setup:** use the Firebase Emulator Suite (or a dedicated staging project) to run the A–O scenarios end-to-end, including offline persistence, retry after reconnect, and two-account switching on one device.
2. **Android WebView verification:** test Google Sign-In bridge, APK return callback, and AuthModal status/Retry on a real Android device or emulator.
3. **Optional controlled legacy migration tool:** if product wants pre-Phase-2 guest saved places/ride logs inside an account, add an explicit, user-confirmed "Move guest data to this account?" action instead of automatic migration.
4. **Conflict copy review UI:** if users need to inspect the preserved local copy (`moryongo.profileConflict.v1.<uid>`), add a read-only "Previous local changes" view in Manage Account with explicit restore/discard actions.
5. **Observability:** add non-sensitive logging of sync outcome counts (synced/pending/error/conflict) to diagnose real-world Firestore failures without logging personal data.
6. **Schema proposal (only if required):** if cross-device conflict detection needs stronger guarantees than `updatedAt` (e.g., per-field revisions or a `profileRevision` counter), document a schema proposal for `/users/{uid}` and request approval before implementing.

STOP — End of Phase 2. Awaiting explicit approval before Phase 3.
