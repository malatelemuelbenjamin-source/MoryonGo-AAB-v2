# MoryonGo v2.9.0 — Phase 5 Audit: Commuter Preferences, Persistent Saved Items & Automatic Data Restoration

Status: implemented, uncommitted, not deployed, rules not modified.
Phases 1–4 remain in place. Phase 6 was not started.

## 1. Files Changed

### Created
- `src/utils/savedDataSync.ts` — pure helpers: saved-place dedupe keys (`buildPlaceDedupeKey`, `buildPlaceMatchKeys`, `findDuplicateSavedPlace`, `mergeSavedPlaceIfNew`), ride-log duplicate detection (`isDuplicateRideLog`), tombstone/clear helpers (`excludePendingDeleteIds`, `isRideLogCoveredByClear`), and the exact status strings via `getSavedDataSyncLabel` / `resolveSavedDataSyncState`.
- `src/utils/accountDeletionQueue.ts` — per-UID persisted queue at `moryongo.pendingSavedData.v1.<uid>` for saved-place deletes, ride-log deletes, ride-log "clear all" timestamp, and ride-log note/fare edit IDs. Entries clear only after the matching Firestore operation resolves.
- `src/components/SavedDataSyncBanner.tsx` — reusable mobile-first status card (offline / pending / syncing / synced / error) with accessible `role="status"`, `aria-live="polite"`, and a disabled-while-syncing Retry button.
- `tests/phase5PersistentData.test.mjs` — 17 automated tests (one per required scenario).
- `docs/phase-05-firestore-rules-proposed.diff` — reviewed proposal (not applied).
- `docs/phase-05-persistent-commuter-data-audit.md` — this report.

### Modified
- `src/utils/accountStorageScope.ts` — also scopes `recentDestinations`, `savedRoutes`, `savedTrips`, and `savedRouteAliases` per UID (guest keeps the legacy keys).
- `src/utils/accountPersistence.ts` — added `mapStyle` (`osm | satellite | night | parchment`) to the commuter-preferences snapshot, defaults, and sanitizer.
- `src/context/MoryonContext.tsx` — all saved lists read/write UID-scoped keys; `addSavedPlace` dedupes and reuses existing cards; `deleteSavedPlace` queues a cloud delete for signed-in accounts; `addRideLog` cancels a queued delete for the same ID; `updateRideLogNotes` queues a cloud edit; `deleteRideLog` queues a cloud delete; `clearRideLogs` records a clear-all marker; `toggleSaveRoute`, `renameSavedRouteAlias`, `saveActiveTrip`, `renameSavedTrip`, `deleteSavedTrip`, `clearRecentDestinations`, `clearAllOfflineData`, `recordDestinationVisit` use the UID-scoped keys.
- `src/context/AuthContext.tsx` — `syncCloudData` now reconciles tombstones before downloading, filters deleted/cleared records out of downloads and uploads, prevents cross-device duplicates by content signature, updates note/fare edits on existing cloud logs, clears markers only after confirmed writes, and never records a confirmed sync time while work remains pending. Adds `dataPendingChanges` and `dataSyncErrorKind`, hydrates them on sign-in, and retries data sync on `online`.
- `src/components/modals/AuthModal.tsx` — dashboard status also reflects pending saved-data deletions/edits and data sync errors.
- `src/screens/MoreScreen.tsx`, `src/screens/SavedScreen.tsx` — show the sync/offline banner.
- `src/components/ride-logs/RideLogsPanel.tsx` — banner added; heading/copy no longer says ride logs are device-only for signed-in users.
- `firebase-blueprint.json` — `prefs.mapStyle` documented as an optional additive enum property.
- `docs/phase-04-firestore-rules-proposed.diff` — synchronized with `mapStyle` (Phase 4 test still asserts this file).
- `tests/phase4AccountPersistence.test.mjs` — updated assertions that previously forbade any `deleteDoc(` in `AuthContext`; they now allow only owner-requested deletes on `savedPlaces`/`rideLogs` subcollections and still forbid profile deletion, batch delete, and any delete in sign-out.

## 2. Features Implemented

- **Commuter preferences** audited and persisted: theme mode, language, fare type, text size, high contrast, **map style (newly synced)**, preferred transportation mode, route priority, max walking distance, favorite municipalities, record-recent-destinations toggle, GPS battery profile. Home municipality, home barangay, discount category, and GPS home origin are already stored on the profile document and restore through the Phase 1–4 profile flow.
- **Saved places**: save real locations only (finite in-range coordinates required), view, intentional remove, restore after sign-in, offline cache, cross-device sync, dedupe by ID / label / coords+name.
- **Ride history**: existing records untouched, new records persisted, restore after login, dedupe by ID or start-within-1s + destination, offline queue for deletes and note/fare edits, retry on reconnect/next sync, never auto-deleted.
- **Automatic restoration lifecycle**: auth state → UID scope → UID-scoped cache loads → cloud profile + prefs + places + logs fetched → pending prefs/profile edits retried → pending deletions and edits reconciled → confirmed-sync status updates only after writes resolve.
- **Offline-first**: every account-owned list uses `<legacyKey>.acct.<uid>` keys; pending queues and pending prefs survive restart; guest keys stay separate and guest actions never enter a queue.
- **UI**: `SavedDataSyncBanner` on Preferences, Saved Places, and Ride Logs; exact status strings — "Saved locally.", "Waiting for internet connection.", "Synchronizing changes.", "All changes synchronized.", "Synchronization failed. Retry." (Filipino equivalents exist).

### Preference scope decisions (no invented settings)
- No standalone "preferred destination" setting exists in the app. `recordRecentDestinations` is synced; the recent-destinations list is account-scoped locally and not uploaded. A new single-destination setting was not invented.
- Weather notification preferences in `WeatherContext` (`weatherNotifPrefs`) are device-level, not part of `UserPrefs`; they are documented as out of account-sync scope rather than moved into the profile.

## 3. Storage Architecture

| Data | Key / location | Scope |
| --- | --- | --- |
| Commuter prefs | `moryongo.prefs.v2.acct.<uid>` + `/users/{uid}.prefs` | Per account |
| Saved places | `moryongo.places.v2.acct.<uid>` + `/users/{uid}/savedPlaces/{placeId}` | Per account |
| Ride logs | `moryongo.rideLogs.v1.acct.<uid>` + `/users/{uid}/rideLogs/{logId}` | Per account |
| Routes / trips / aliases / recent destinations | `moryongo.{routes,trips,routeAliases,recentDests}.v2.acct.<uid>` | Local per account |
| Pending deletes/edits | `moryongo.pendingSavedData.v1.<uid>` | Per account |
| Pending prefs + sync meta | `moryongo.accountSync.v1.<uid>` | Per account |
| Prefs conflict backup | `moryongo.prefsConflict.v1.<uid>` | Per account |
| Profile backup / conflict | `moryongo.profile.v1.<uid>` / `moryongo.profileConflict.v1.<uid>` | Per account |
| Guest data | Original legacy keys (unchanged) | Device guest only |

The queue helper was fixed during testing: its empty-queue factory previously returned shallow copies sharing default arrays, which allowed one account's deletion to appear under another UID. `emptyQueue()` now returns fresh arrays.

## 4. Data Restoration Flow

1. `onAuthStateChanged` detects the user and sets `applyAccountScope(uid)` before any sync; signed-out clears in-memory state and switches storage back to guest keys.
2. UID-scoped local caches load synchronously, so cached data appears immediately.
3. `ensureUserProfile` fetches `/users/{uid}` and restores profile fields; remote `prefs` are merged with pending prefs under the freshness guard (empty/default data never replaces real cloud or pending data).
4. `syncCloudData` runs: queued place deletes → place read/download/upload → queued ride-log clear/delete → ride-log read/download/upload → queued note/fare updates.
5. Remaining pending items keep `dataPendingChanges = true`; success time is recorded only when the queue is empty after confirmed server operations.
6. Loading/flicker guards remain (`accountScopeUid === uid` checks before applying results).

## 5. Offline Synchronization Behavior

- Changes write to the account's local cache immediately.
- Signed-in removals/edits append to the per-UID queue; guest removals stay local.
- Offline indicator comes from `navigator.onLine`; status shows "Waiting for internet connection." while pending and "Saved locally." when only offline with nothing pending.
- On `online`, pending preferences and pending saved-data queues trigger retries.
- Markers clear only after Firestore `deleteDoc`/`updateDoc`/batch commit succeeds.
- Failed operations keep markers and surface "Synchronization failed. Retry."; repeated failures do not create new retry loops (retries happen on user action, sign-in, or the next online/auto-sync event).

## 6. Conflict Resolution

- Profile and preferences use the Phase 4 freshness guard (`evaluateProfileWriteFreshness`): base timestamp vs. server `updatedAt`, value comparison for idempotent retries, conflict backup (`profileConflict` / `prefsConflict`) when both sides changed.
- Saved places and ride logs reconcile additively: no cross-device duplicate uploads (content signature match), no overwriting of other devices' newer records, no automatic deletion of historical records.
- "Clear all" ride logs deletes only cloud logs with `startedAtMs <= clearedAtMs`; logs created later on another device survive.
- Re-adding the same ride-log ID cancels a queued delete; editing a log queued for deletion does not create an update marker.
- Server-confirmed information (`serverTimestamp()`, confirmed sync time) is used for status; conflicts are preserved locally, never silently discarded.

## 7. Security Considerations

- Existing owner-only Firestore rules already cover the new operations (saved-place/ride-log deletes and ride-log note/fare updates); no public rule was added.
- The only rules change needed is adding `mapStyle` to the `prefs` validator; it is documented in `docs/phase-05-firestore-rules-proposed.diff` and **not applied**. Live `firestore.rules` is unchanged (test 15 verifies this).
- All local keys are UID-suffixed; guest data is never uploaded; queues are per UID and guest queue calls are rejected.
- No `localStorage.clear()`, no cloud delete on sign-out, no profile document delete, no destructive migration.
- Preference values are enum/type-sanitized before upload; saved places require real finite coordinates.

## 8. Automated Test Results

- Command: `cd repo && node --test tests/*.mjs`
- Result: **276 tests total, 276 passed, 0 failed** (259 existing incl. 21 Phase 4 + 17 new Phase 5).
- Phase 5 coverage (`tests/phase5PersistentData.test.mjs`): profile restoration, preference restoration, saved place restoration, ride history restoration, application restart, browser refresh, sign-out/sign-in, offline changes, internet reconnection, failed synchronization, duplicate prevention, cross-account isolation, multiple-device conflicts, stale-write prevention, existing account compatibility, guest-to-account transition, pending changes after restart.
- `cd repo && npm run build` (`tsc -b && vite build`): **passed, exit 0**.
- `cd repo && npm run lint` (`eslint src`): **passed, exit 0**.
- Test type: **simulated/unit tests and source-invariant checks** using esbuild bundles and a Node `window.localStorage` stub. **They are not live Firebase Emulator, real Firestore, or Android device tests.**

## 9. Existing Data Compatibility

- Existing profile documents without `prefs` remain valid; `prefs` stays optional and is never sent in the create payload.
- Existing saved-place and ride-log document shapes are unchanged; Phase 5 only adds client-side queued deletes and validated `updateDoc` calls on allowed ride-log fields.
- Legacy guest keys are untouched; account-scoped keys never read legacy guest data.
- Existing saved places/ride logs on the account's scoped cache are loaded on sign-in and merged with cloud copies without duplicates.

## 10. Remaining Limitations

- **Not live-tested:** real Firebase Auth/Firestore, emulator, offline network behavior, token revocation, and multi-device sync. Simulated tests cannot prove live behavior.
- **UI not visually inspected:** the new banner and updated panels passed typecheck, build, lint, and source tests, but were not opened in a browser or screenshotted.
- **Preferences cloud sync needs the proposed rules approval** (including `mapStyle`). Without it, saved places/ride logs/edits/deletes still work; prefs stay local with a blocked message.
- **Cloud sync bounds:** reads fetch up to 50 records and uploads up to 25 per pass (existing Phase 2 bounds). A clear-all across more than 50 cloud ride logs finishes over multiple sync passes because the marker stays until a recheck finds none remaining.
- **Saved routes, saved trips, route aliases, and recent destinations** are isolated per UID locally but are not cloud-synced; only saved places, ride logs, profile, and prefs sync.
- **Weather notification preferences** (`WeatherContext`) remain device-level; no account-level notification setting exists in `UserPrefs`.
- **No single preferred-destination field exists**; only the synchronized `recordRecentDestinations` toggle and account-local recent list.
- **Cross-device simultaneous cleanup:** if two devices delete and re-add the same place while offline, the last synced document state wins; conflict backups for places/logs are not separately versioned.
- **Avatar data URL:** Phase 4 limitation remains (no Firebase Storage; compressed data URL ≤ 28,000 chars).
- `tsconfig.tsbuildinfo` and `package-lock.json` may remain modified from local builds; unrelated to Phase 5 logic.

## 11. Manual Firebase Testing Checklist

1. Use a staging Firebase project; never test destructive actions against production data you cannot restore.
2. Sign in as a new Google user. Confirm `/users/{uid}` is created and the dashboard shows a confirmed sync state only after the first sync completes.
3. Save two real places, then save the same place again — confirm no duplicate card appears.
4. Add a manual ride log, edit its notes/fare, delete another log, and confirm Firestore reflects the update/delete.
5. Refresh the browser and confirm prefs, saved places, and ride logs restore; confirm the status banner does not show "All changes synchronized." while a queued delete remains pending.
6. Go offline, delete a saved place, edit a ride log, change a prefs option, and reload the page; confirm "Waiting for internet connection." or "Saved locally." (never "All changes synchronized.") until connectivity returns.
7. Restore connectivity and confirm the queued deletes/edits reach Firestore and the banner then shows "All changes synchronized."
8. Sign out, sign in as a second account, confirm zero saved places/logs from the first account, and confirm the first account's cloud documents were not deleted.
9. Sign back in as the first account on a second browser/device and confirm restoration without duplicates.
10. With `prefs` rules not yet approved, confirm preferences show the friendly blocked message; after approval, confirm `mapStyle` and the other preferences persist across devices.
11. Temporarily deny writes or simulate a network failure; confirm "Synchronization failed. Retry.", that retry re-attempts, and that success only shows after the write resolves.
12. Create/modify the same saved place or prefs on two devices; confirm conflict backups exist where expected and no data is silently overwritten.

## 12. Manual Android Testing Checklist

1. Install the app on a real Android device, sign in, and confirm cached saved places and ride logs appear before cloud fetch finishes (no flicker).
2. Enable airplane mode, add/edit/delete items, close the app from recents, and reopen it; confirm pending changes and the offline/pending status survive.
3. Disable airplane mode and confirm retries succeed and the status changes to "All changes synchronized." only after confirmation.
4. Restart the Android device, sign in again, and confirm restoration.
5. Clear app data, sign in again, and confirm cloud restoration of saved places, ride logs, profile, and (with approved rules) preferences.
6. On a small screen, check that the status banner, Retry button, and existing cards have readable contrast, correct spacing, and accessible touch targets.
7. Sign out and sign in with another Google account; confirm account isolation and that no cloud deletion occurs during sign-out.
8. Use a second device with the same account to confirm cross-device sync and duplicate prevention.

## 13. Stop Condition

Phase 5 is complete. No Phase 6 work, deployment, publication, commit, data deletion, or production rules modification was performed. Awaiting explicit approval before any next phase or rules change.
