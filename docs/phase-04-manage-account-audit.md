# Phase 4 — Advanced Manage Account & Permanent Data Persistence

Version: MoryonGo 2.9.0 (8)  
Scope: Phase 4 only. Phases 1, 2 and 3 behavior is preserved.  
Status: Implemented locally and uncommitted. Not deployed. No production data touched.

---

## 1. Implemented Features

1. **Permanent authenticated data persistence**
   - Cloud Firestore `/users/{uid}` remains the authoritative source for the signed-in profile: display name, Google photo URL, compressed avatar, discount category, home municipality, home barangay, GPS origin coordinates and language.
   - Firebase Auth remains the source for email and verified status.
   - Saved places and ride logs stay in `/users/{uid}/savedPlaces` and `/users/{uid}/rideLogs`, scoped by UID.
   - Existing commuter preferences (theme, language, fare type, text size, high contrast, preferred mode, route priority, max walking distance, favorite municipalities, GPS battery profile, recent destinations) are now synced to one additive optional `prefs` map on `/users/{uid}` after the profile document exists.
   - Passwords are never stored. No `password` field exists anywhere.

2. **Manage Account dashboard (existing AuthModal)**
   - Real profile photo and display name.
   - Verified email status from Firebase Auth.
   - Google connection status from `providerData`.
   - Account creation date from Firestore `createdAt` (falls back to Firebase Auth `metadata.creationTime`), or "Not available".
   - Home municipality and barangay summary.
   - **Edit Profile** button (scrolls to and focuses the display name field in the existing Phase 3 editor).
   - Account sync status using exact messages.
   - Last successful sync time (per-UID local metadata, written only after server confirmation).
   - **Sign Out** button in the dashboard plus the existing bottom Sign Out button.
   - No fake, generated or placeholder user data.

3. **Reliable synchronization**
   - Load after authentication, restore saved profile/saved places/ride logs/preferences.
   - Minimal changed-field updates only (`updateDoc` with explicit keys).
   - Duplicate record prevention for saved places and ride logs (existing ID/coordinate checks kept).
   - Stale-write protection: before writing pending profile fields, the cloud `updatedAt` is read; if a newer revision changed any pending field, the local edits are preserved in a conflict backup and the cloud copy is loaded instead.
   - Slow network and timeouts: Firestore reads/writes are wrapped with a 12–15 second timeout.
   - Offline detection: when `navigator.onLine === false`, writes are skipped and kept as pending.
   - Pending changes are kept in UID-scoped local backups and retried by manual Retry, the `online` event, sign-in, and bounded auto-retry (5s, 10s, 20s, 40s, 60s; max 5 per UID per session).
   - Server timestamps (`serverTimestamp()`) are used for `createdAt` and `updatedAt`.
   - Success messages appear only after `updateDoc` / batch commit resolves successfully.

4. **Account isolation**
   - Phase 2 UID-scoped localStorage keys are unchanged and still used.
   - Phase 4 adds per-UID sync metadata (`moryongo.accountSync.v1.<uid>`) and per-UID preference conflict copies (`moryongo.prefsConflict.v1.<uid>`).
   - Account switches clear in-memory profile, pending flags, retry timers and preference sync state before loading the new account.
   - Every profile write, preference write and retry re-checks `auth.currentUser.uid` and the storage scope UID, so pending writes cannot be sent to another account.
   - Guest mode keeps the legacy shared keys. Guest data is never auto-assigned or uploaded.

5. **Profile management (Phase 3 preserved)**
   - Display name editing with Unicode validation, photo preview/validation/progress/removal confirmation, municipality/barangay pairing, discount category, GPS starting point with permission handling, unsaved-changes warning, Save Changes, Cancel, loading indicators and clear validation messages all remain.
   - Profile photos persist through the profile document's compressed `avatarDataUrl` field and are restored on login and other devices.

6. **Session management**
   - `onAuthStateChanged` now also handles the error callback to detect revoked or expired sessions, clears account state, and shows a friendly "session expired" message.
   - Expired-session errors during profile/preference writes are classified and shown without raw codes.
   - Sign-out only ends the local Firebase Auth session. It never deletes the cloud profile, saved places or ride logs.
   - Redirect sign-in flag now stores a start timestamp with a 10-minute age limit and is cleared before `getRedirectResult`, preventing infinite redirect loops.

7. **Friendly error handling**
   - Central error classifier covers offline, timeout, permission denied, expired session, unavailable service, not found, invalid data and unknown errors.
   - Messages are plain English/Filipino and never include raw codes, tokens, credentials or stack traces.
   - Retry buttons exist for pending profile sync and pending preference sync.
   - Failed saves keep the user's draft so they can retry without retyping.

8. **Data protection**
   - No destructive migrations, no collection resets, no user deletions.
   - New profile creation uses `setDoc` only when the document does not exist; a concurrent-create race reloads the existing document instead of overwriting it.
   - Loaded cloud values are never replaced with empty defaults; local values are used only for optional fields that are absent from the cloud document.

---

## 2. Files Created

- `src/utils/accountPersistence.ts` — pure helpers: preference snapshot builder/equality, new-profile document builder, complete-document check, stale-write freshness evaluation, error classification, friendly error messages, timeout wrapper, date formatter.
- `src/utils/accountSyncMeta.ts` — per-UID sync metadata store (last successful sync, pending preferences, pending preferences base, preference conflict copy).
- `tests/phase4AccountPersistence.test.mjs` — 21 new automated tests (simulated/unit and source-invariant; not live Firebase).
- `docs/phase-04-firestore-rules-proposed.diff` — proposed rules changes for `prefs`, for manual review only. Not applied.
- `docs/phase-04-manage-account-audit.md` — this report.

## 3. Files Modified

- `src/context/AuthContext.tsx` — Phase 4 sync core: cloud authoritative load, profile `createdAtMs`, timeouts, offline short-circuit, stale-write guard and conflict result, commuter preferences sync with pending/retry/conflict handling, last successful sync timestamps, session error handling, redirect-loop guard, safe account reset on sign-out.
- `src/components/modals/AuthModal.tsx` — Manage Account dashboard card, Edit Profile button, last successful sync, accurate sync/preference status messages, "All changes synchronized." shown only after confirmation, "Changes saved locally. Waiting for connection." when pending, conflict result handling, preference retry button.
- `firebase-blueprint.json` — documents the additive optional `prefs` map field. No required fields changed.
- `tests/phase4AccountPersistence.test.mjs` — new test file (see Section 2).

Not modified in Phase 4: `firestore.rules` (proposal only), Firebase config, Android code, routes, navigation, unrelated screens, existing user data.

## 4. Database Changes

- **Collection paths:** unchanged (`/users/{uid}`, `/users/{uid}/savedPlaces/{placeId}`, `/users/{uid}/rideLogs/{logId}`, `/admins/{uid}`).
- **Additive field:** optional `prefs` map on `/users/{uid}`. It is written only through a minimal `updateDoc({ prefs, updatedAt })` after the profile document exists. It is not part of the create payload, so existing create flows remain compatible with the current rules.
- **No other new fields.** `createdAt` and `updatedAt` remain server timestamps.
- **No data migration or deletion.** Existing documents without `prefs` stay valid.

## 5. Security Rules Changes

- `firestore.rules` was audited and **left unchanged**.
- Audit result: owner-only reads/writes, verified-email requirement on writes, `uid`/`email`/`role`/`createdAt` immutable on update, `updatedAt == request.time`, validated field types and bounds, default-deny catch-all, no `allow read, write: if true`.
- A proposed additive change is in `docs/phase-04-firestore-rules-proposed.diff`:
  - add `isValidCommuterPrefs` validator;
  - allow optional `prefs` in `isValidUserProfile`;
  - allow `prefs` in the owner update `affectedKeys` list.
- This proposal is owner-only and keeps the default-deny rule. It was **not deployed** and **not applied** to `firestore.rules`.
- Until a reviewer publishes the proposed rules, preference writes get a permission-denied result. The app then shows a clear "cloud access was blocked" message with a Retry button. Profile, photo, saved places and ride logs are not affected.

## 6. Data Persistence Architecture

- **Cloud (authoritative):** Firestore profile document + savedPlaces/rideLogs subcollections. Email and verification come from Firebase Auth.
- **Local (cache + pending only):**
  - UID-scoped Phase 2 keys for saved places, ride logs and preferences.
  - `moryongo.profile.v1.<uid>` — profile backup with `pendingFields`, `pendingSyncAtMs`, `baseUpdatedAtMs`.
  - `moryongo.profileConflict.v1.<uid>` — preserved unsynced profile copy on conflict.
  - `moryongo.avatar.v1.<uid>` — last known compressed avatar.
  - `moryongo.homeOrigin.v1.<uid>` — last known starting point.
  - `moryongo.accountSync.v1.<uid>` — last successful sync times, pending preference snapshot/base.
  - `moryongo.prefsConflict.v1.<uid>` — preserved unsynced preference snapshot on conflict.
- **Refresh / restart / reinstall / another device:** authentication triggers a fresh Firestore load. If no local data exists, the cloud document restores the profile and preferences, and subcollection reads restore saved places and ride logs. Local storage is never the only copy for signed-in users.
- **Clearing local data:** the account still restores from Firestore after sign-in.
- **Race protection:** in-flight profile load promise is reused; concurrent first-time create loads the existing document; every write is guarded by UID and scope checks.

## 7. Synchronization Behavior

- **Profile save:** form builds a changed-only patch → local backup written with pending fields → stale-write check → `updateDoc` with only those fields + `updatedAt: serverTimestamp()`.
- **Confirmed write:** pending flag and pending fields are cleared only after Firestore resolves; `lastSuccessfulSyncAtMs` and `lastProfileSyncAtAtMs` update; UI shows **"All changes synchronized."**
- **Offline / timeout / unavailable:** local backup stays pending; UI shows **"Changes saved locally. Waiting for connection."**; auto-retry backoff starts; retry also happens on `online` and next sign-in.
- **Permission denied / invalid input:** pending data is kept; UI shows a friendly message and a Retry button. No raw error text is shown.
- **Session expired:** friendly "session expired" message; account state is reset for safety.
- **Stale conflict:** newer cloud data is loaded, local edits are preserved in the conflict backup, and the user sees a clear conflict message. The older local copy never overwrites newer cloud data.
- **Commuter preferences:** debounced (900 ms) snapshot of changed preferences; skipped when identical to the last confirmed snapshot or to defaults with no cloud copy; pending snapshot stored; confirmed writes update last sync time; conflicts preserve both copies.
- **Saved places / ride logs:** existing bounded sync kept (max 50 read, max 25 write per pass), duplicate detection by ID and content, auto-sync after changes, flush on `visibilitychange`/`pagehide`.
- **No false success:** "All changes synchronized." and "Profile updated successfully." appear only after server confirmation. Pending and error states have their own messages.

## 8. Account Isolation Behavior

- Storage keys are scoped by sanitized UID (`moryongo.*.acct.<uid>`). Guest uses legacy keys.
- Sync metadata, pending preference state and preference conflicts are stored per UID.
- Sign-out and account switching call `resetAccountSyncRuntime()`, clear in-memory profile/pending flags/timers, then `applyAccountScope(newUid)` reloads only that account's local slices.
- Late responses from a previous account are ignored via `auth.currentUser.uid` and `accountScopeUid` checks.
- No guest data is merged automatically. No guest data is uploaded without explicit ownership.

## 9. Error Handling Summary

| Situation | Classified kind | User-facing behavior |
|---|---|---|
| No internet / offline | `offline` | "Changes saved locally. Waiting for connection." |
| Slow request / timeout | `timeout` | Slow-connection message; pending retry |
| Firestore rules block | `permission` | "Cloud access was blocked for this account..." + Retry |
| Expired / revoked session | `auth_expired` | "Your session expired. Please sign in again..." |
| Firebase unavailable | `unavailable` | "The cloud service is unavailable right now..." |
| Missing document on update | `not_found` | Profile is reloaded/recreated safely, then retried |
| Invalid data | `invalid` | Clear input message; draft kept |
| Unknown | `unknown` | "Unable to sync. Please try again." |

## 10. Automated Test Results

- New suite: `tests/phase4AccountPersistence.test.mjs` — **21 tests** covering the 20 required items plus dashboard data formatting:
  1. new account profile creation
  2. existing account profile restoration
  3. profile update persistence
  4. logout and login restoration
  5. browser refresh restoration
  6. application restart restoration
  7. cross-device cloud data restoration
  8. account switching isolation
  9. guest mode preservation
  10. offline pending changes
  11. failed synchronization retry
  12. duplicate record prevention
  13. stale data conflict handling
  14. unauthorized access rejection
  15. profile validation
  16. photo validation
  17. empty database document handling
  18. existing database compatibility
  19. failed save error messages
  20. no false success notifications
- Test type: **simulated/unit tests and source-invariant checks** using pure helper bundles built with esbuild and a Node `window.localStorage` stub. **They are not live Firebase Emulator or real Firestore integration tests.**
- Command: `cd repo && node --test tests/*.mjs`
- Result: **259 tests total, 259 passed, 0 failed** (238 existing + 21 new).

## 11. Build Results

- `cd repo && npm run build` (`tsc -b && vite build`): **passed, exit 0**.
- `cd repo && npm run lint` (`eslint src`): **passed, exit 0**.
- `cd repo && node --test tests/*.mjs`: **passed, exit 0**.

## 12. Known Limitations

- **Firebase Storage is not configured in this project.** There is no `firebase/storage` dependency and no storage bucket usage. Profile photos are auto-resized to a square and stored as a compressed JPEG data URL in the profile document's `avatarDataUrl` field, capped at 28,000 characters by both client and current Firestore rules. This is not a full cloud media upload. It does persist across devices and logins through Firestore, but very large original images are never uploaded as-is and there is no CDN URL or separate object deletion.
- **Preference cloud sync needs the proposed rules update.** With the unchanged live rules, preference writes are denied and shown as a clear blocked message. Profile, photo, places and ride logs work with current rules.
- **Not live-tested:** Google Sign-In, real Firestore reads/writes, real offline behavior, real revoked-token handling, and cross-device sync were **not** run against Firebase or the Firebase Emulator.
- **UI not visually inspected:** the dashboard and status messages were type-checked, built, linted, and covered by source-invariant tests, but were not opened or screenshotted in a browser. Layout, contrast, focus order and touch targets on small Android screens must be checked manually.
- **Conflict timestamp precision:** conflict detection still relies on millisecond `updatedAt` values; no per-field revision schema was approved.
- **Avatar data URL in Firestore:** it is small (compressed, ≤28,000 chars), but it is still a base64 string in the document rather than a Storage object.
- **`tsconfig.tsbuildinfo` and `package-lock.json`** remain modified from local build steps, unrelated to Phase 4 logic.

## 13. Manual Firebase Verification Checklist

1. Create/use a staging Firebase project (never test writes against production data you cannot restore).
2. Sign in with Google as a brand-new user. Confirm `/users/{uid}` is created with `role = commuter`, server `createdAt`/`updatedAt`, and no `prefs` in the create payload.
3. Edit display name, photo, discount category, municipality/barangay and GPS origin. Confirm only changed fields are updated and the dashboard shows "All changes synchronized." after server confirmation.
4. Refresh the browser and confirm the profile restores from Firestore.
5. Clear site data, sign in again, and confirm the profile restores from Firestore.
6. Sign out, then sign in again. Confirm the cloud profile and saved data are unchanged.
7. Sign in on a second browser/device with the same Google account and confirm profile, photo, saved places and ride logs restore.
8. Sign in as User B. Confirm none of User A's profile, places, ride logs, preferences or timestamps appear.
9. Sign in as User A, turn the browser offline, save a profile edit. Confirm "Changes saved locally. Waiting for connection.", then go online and confirm retry succeeds.
10. While offline, save on Device 1 and change the same field on Device 2. Confirm the newer cloud value wins and the local copy is preserved in the conflict backup instead of overwriting cloud data.
11. Open DevTools and throttle the network to very slow. Confirm timeout messages are friendly and no raw error codes appear.
12. Reject a write with rules (test in emulator) and confirm the permission message and Retry button.
13. Review and publish `docs/phase-04-firestore-rules-proposed.diff` in staging if preference cloud sync is wanted. Then repeat steps 3, 7 and 8 for preferences (theme, text size, favorite municipalities, etc.).
14. Confirm Firestore has no password fields and rules still deny public access.

## 14. Android Verification Checklist

1. Build and install the APK from the current branch (`npm run build:android`) on a test device.
2. Sign in with Google and confirm the profile loads and saves.
3. Kill and relaunch the app. Confirm signed-in profile, saved places, ride logs and preferences restore.
4. Clear app storage / reinstall. Sign in again and confirm Firestore data restores.
5. Rotate or background/foreground the app and confirm sync flush works without duplicate records.
6. Turn airplane mode on, save a profile edit, confirm the waiting-for-connection message, then disable airplane mode and confirm retry.
7. Test photo selection from the Android gallery and confirm preview, confirmation, save and restore after relaunch.
8. Test GPS permission allowed, denied and timeout cases for the starting point.
9. Sign out, then sign in as a different Google account. Confirm full account isolation.
10. Confirm the dashboard fits small screens, buttons are reachable, and status messages are readable.

## 15. Remaining Risks

- Preference cloud writes will show a blocked-sync message until the proposed rules change is reviewed and published.
- Cross-device conflict resolution uses document-level `updatedAt`; two devices editing different fields at almost the same time can produce a preserved conflict copy rather than an automatic field merge. This is intentional to protect data.
- Firestore web SDK behavior offline (queued writes vs. immediate rejection) varies by persistence configuration; the 15-second timeout and pending state mitigate this, but live device testing is still needed.
- Profile photos stored as compressed data URLs increase profile document size by up to ~28 KB per user. Monitor Firestore document size limits (1 MiB) if the profile schema grows later.
- No live or emulator integration test exists yet for Firebase Auth token revocation; session-expiry handling is based on Firebase error events and needs staging verification.

## 16. Rollback Instructions

All Phase 4 changes are local and uncommitted. Do not revert Phase 1–3 work.

```bash
# 1. Restore files modified by Phase 4 to their Phase 3 state
git checkout -- src/context/AuthContext.tsx src/components/modals/AuthModal.tsx firebase-blueprint.json

# 2. Remove new Phase 4 files
rm -f src/utils/accountPersistence.ts src/utils/accountSyncMeta.ts tests/phase4AccountPersistence.test.mjs docs/phase-04-manage-account-audit.md docs/phase-04-firestore-rules-proposed.diff
```

Caution: `git checkout` restores the committed HEAD version, which does not include Phase 2/3 changes. Since Phases 2, 3 and 4 are all uncommitted, keep a copy or reapply Phase 2/3 patches if you need to roll back only Phase 4.

Local storage notes:

- Phase 4 added `moryongo.accountSync.v1.<uid>` and `moryongo.prefsConflict.v1.<uid>`.
- Existing Phase 2/3 keys are unchanged.
- No Firestore schema or rules were changed in the live project, so no cloud rollback is needed.

Verification after rollback: `cd repo && npm run build && npm run lint`.

---

STOP — End of Phase 4. Awaiting explicit approval before Phase 5.
