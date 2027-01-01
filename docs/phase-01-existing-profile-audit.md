# MoryonGo — Phase 1 Audit: Existing Profile Dashboard & Account System

Date: 2027-01-01
Scope: read-only audit of the existing repository `MoryonGo-AAB-v2` (workspace `repo/`).
This phase made **no changes** to app code, database schema, or live data. The only file added is this report.

> **Important stack correction (verified):** This project does **not** use Supabase. It uses **Firebase** (Firebase Auth with Google sign-in + Cloud Firestore) and keeps offline data in browser `localStorage` and the Cache API. The repository version is **2.9.0** (`versionCode 8`), not 2.7. All findings below describe the real stack in the repository.
>
> Legend: **[V]** = verified by reading source/config/rules or running a command. **[A]** = assumption or runtime behavior that could not be verified in this phase.

---

## 1. Existing application architecture [V]

- **Frontend:** React 19 + TypeScript 5.7 + Vite 6, Tailwind CSS v4 plus a large hand-written design system in `src/index.css` (~6,000 lines). Single-page app, mobile-first layout with a bottom navigation bar (Map, Routes, Community, Saved, More).
- **Provider tree (`src/App.tsx`):** `AppErrorBoundary` → `MoryonProvider` → `AuthProvider` → `WeatherProvider` → `NightVisionProvider` → `AppShellContent`.
- **Main screens (`src/screens/`):** `MapScreen`, `RoutesScreen`, `CommunityScreen` (Coming Soon placeholder), `SavedScreen`, `MoreScreen`.
- **Sub-screens (`src/screens/sub/`):** Fare Guide, Tricycle Fare Matrix, Driver Portal, Live Dashboard, Weather Dashboard, Heat/Effects Portal, Offline Maps, Ride Logs, SANI (Coming Soon), Report Ride, Report Issue, Info.
- **Account UI:** there is no separate profile route. The account/profile dashboard is the **Auth modal** (`src/components/modals/AuthModal.tsx`, opened as modal type `auth`), plus the welcome guide (`WelcomeGuideModal.tsx`). Entry points: More → "Manage Account" (`more_account_manage_btn`), Map header avatar button (`map_account_avatar_btn`), Sign in button.
- **State/contexts:** `MoryonContext` (app state + localStorage persistence), `AuthContext` (Firebase Auth + Firestore profile + cloud sync), `WeatherContext`, `NightVisionContext`.
- **Backend:** Firebase project `gen-lang-client-0478259006`, Firestore database `ai-studio-moryongoaabv2-9fa575e1-cb70-411a-b029-47ca0641948c` (from `firebase-applet-config.json`; secret values are not copied here). Firebase web config values in that file are client identifiers, not server secrets; still, no keys are reproduced in this report.
- **Android:** Gradle wrapper under `app/` bundles the built web app from `app/src/main/assets/www/` (`versionName 2.9`, `versionCode 8`, `minSdk 26`, `targetSdk 36`). Native bridge class: `app/src/main/java/com/example/MainActivity.kt` (Google credential bridge + file chooser). `npm run build:android` runs `scripts/sync-android-assets.mjs`.
- **No SQL, no migrations folder, no Supabase client, no service worker backend.** `grep -ril supabase` returned zero matches [V].

## 2. Existing profile features — classification

| Feature | Where it exists | Status |
|---|---|---|
| Account profile card in More (avatar, name, email, home barangay/municipality, discount tag, Sync button) | `src/screens/MoreScreen.tsx` (~lines 110–225) | **Fully Functional** [V by code; UI seen in preview as guest] |
| Signed-out card with Google sign-in + guest mode notice | `AuthModal.tsx` (~lines 560–665) | **Fully Functional** [V by code; sign-in not executed] |
| Signed-in profile header (avatar, name, email, "Verified Google" badge, role pill) | `AuthModal.tsx` (~lines 672–760) | **Partially Functional** — UI only reachable after real Google sign-in; not exercised in this phase [V by code] |
| Upload / remove profile photo (JPG/PNG/WebP, auto-resize to 160px JPEG, ≤ 28,000-char data URL) | `AuthModal.tsx` + `src/utils/avatarUpload.ts` + `AuthContext.updateProfileSettings` | **Fully Functional** [V by code + unit tests pass] |
| Edit display name | `AuthModal.tsx` profile form | **Fully Functional** [V by code] |
| Discount category (Regular / Student / Senior / PWD) | `AuthModal.tsx` profile form | **Partially Functional** — see P3/P4 below |
| Home municipality select | `AuthModal.tsx` | **Fully Functional** [V by code] |
| Home barangay select (218 PSGC barangays) | `AuthModal.tsx` | **Fully Functional** [V by code] |
| GPS as private starting point | `AuthModal.tsx` + `WelcomeGuideModal.tsx` | **Fully Functional** [V by code; geolocation not exercised] |
| Privacy note for coordinates | `AuthModal.tsx` (`auth_coordinate_privacy_note`) | **Fully Functional** |
| Save Profile (form submit) | `AuthContext.updateProfileSettings` | **Partially Functional** — cloud persistence gap, see Section 9 |
| Cloud sync box (places/logs counts, last sync time, manual Sync button) | `AuthModal.tsx` + `AuthContext.syncCloudData` | **Fully Functional** for places/logs [V by code]; profile fields are not part of this sync |
| Sign Out | `AuthContext.signOutUser` / `AuthModal` | **Fully Functional** [V by code] |
| Welcome guide 5-step onboarding (posters, starting point, profile prompt, privacy) | `WelcomeGuideModal.tsx` | **Fully Functional** [V; ran all 5 steps at 390×844 in preview] |
| Password management | — | **Missing** — not applicable to Google-only sign-in; no password code exists (`grep` for `updatePassword|sendPasswordReset|reauthenticate` = 0 matches) [V] |
| Change email | — | **Missing** — email is intentionally immutable in `firestore.rules`; no UI [V] |
| Delete account | — | **Missing** — rules allow owner delete (`allow delete: if (isVerified() && isOwner(userId)) || isAdmin();`), but `grep` for `deleteUser|deleteDoc|deleteAccount` = 0 matches in `src/` [V] |
| Separate "Profile Dashboard" screen | — | **Missing Integration** — profile lives inside the account modal, not a dedicated dashboard route; works, but no single profile overview page beyond the modal/card |
| Theme, language, text size, contrast, fare type, route prefs | `MoreScreen.tsx` "Preferences" → `MoryonContext.updatePrefs` | **Partially Functional** — stored only in `localStorage` (`moryongo.prefs.v2`); discount type and language are not mirrored to Firestore except when the profile form is saved (see P4) |

## 3. Existing Manage Account features [V]

"Manage Account" opens the same account modal. Inside it, a signed-in user can:

1. See profile header and role.
2. Upload or remove a custom profile photo (auto-compressed; stored as `avatarDataUrl` data URL in Firestore + localStorage; Google `photoURL` fallback).
3. Edit display name, discount category, home municipality, home barangay, and GPS starting point, then "Save Profile".
4. Run "Sync Saved Places & Ride Logs" and see last sync counts.
5. Sign Out; Close.

There is no "Manage Account" page with separate sections for security, connected devices, sessions, or data export. No duplicate profile system was found; the Welcome Guide reuses `updateProfileSettings`.

## 4. Existing database structure [V]

Authoritative client schema: `firebase-blueprint.json`; enforced server-side by `firestore.rules`; threat model in `security_spec.md`; rule test spec in `firestore.rules.test.ts`.

- **Collection `/users/{userId}`** (`UserProfile`, document ID = Firebase Auth UID):
  - Required on create: `uid`, `displayName` (1–100), `email` (valid, equals token email on self-create), `role` (create locked to `commuter`), `discountType` (`regular|student|senior|pwd`), `homeMunicipality` (6 Marinduque towns), `language` (`en|fil`), `createdAt == request.time`, `updatedAt == request.time`.
  - Optional/allowed keys on update: `photoURL` (https ≤ 500), `avatarDataUrl` (`data:image/(jpeg|png|webp);base64,...` ≤ 28,000 chars), `homeBarangay` (≤ 100), `homeLat` (−90..90), `homeLng` (−180..180).
  - Immutable on self-update: `uid`, `email`, `role`, `createdAt`. Role changes are admin-only.
  - Read: owner or admin. List: admin only. Global default-deny catch-all for everything not listed.
- **`/users/{userId}/savedPlaces/{placeId}`:** owner-only; fields `id`, `uid`, `label`, `name`, `lat`, `lng`, `createdAt`, `updatedAt`; requires parent user doc and UID match. No update path is implemented in the client (only create via `syncCloudData` and local re-create on download) — existing child docs are not edited [V].
- **`/users/{userId}/rideLogs/{logId}`:** owner-only; fields per blueprint, with enum and range checks; requires parent user doc.
- **`/admins/{userId}`:** admin allowlist (`uid`, `grantedAt`), readable/writable by admins only.
- **No migrations/triggers/Firestore Cloud Functions found in the repo** [V]. Profile creation is done by the client (`setDoc`) on first sign-in; no server trigger creates profiles.
- **Live database state: Unable to Verify.** Reads/writes require a signed-in verified Google user, and this audit is non-destructive. In the earlier preview check, the browser connected to the Firestore database (HTTP 200 on the Listen channel), so the database ID is reachable. Deployed security rules may differ from `firestore.rules` in the repo — unknown until someone with console access compares them.
- **Local persistence (per device):**
  - `moryongo.prefs.v2` (global preferences), `moryongo.places.v2` (saved places), ride-log key via `STORAGE_KEYS.rideLogs`, `moryongo.routes.v2`, `moryongo.trips.v2`, `moryongo.recentDests.v2` — **shared keys, not scoped by user**.
  - `moryongo.profile.v1.<uid>` (profile backup incl. `pendingCloudSync` flag), `moryongo.avatar.v1.<uid>` (custom avatar), `moryongo.homeOrigin.v1.<uid>` (or `.guest`) — **UID-scoped**.
  - `moryongo.welcomeGuideSeen.v2` — global.

## 5. Existing authentication flow [V]

- Firebase Auth, Google provider only (`GoogleAuthProvider`, `prompt: select_account`). No email/password sign-up.
- Web: `signInWithPopup`, falls back to `signInWithRedirect` (`getRedirectResult`), plus popup-blocked/iframe detection and a hosted-browser fallback link.
- Android: native JavaScript bridge `window.MoryonNativeAuth` (Credential Manager id-token in `MainActivity.kt`), with a hosted browser intent callback (`apk_callback=1`, `apk_state`) returning to the app; SHA-1 mismatch is surfaced in the error text so it can be registered in Firebase Console.
- Error mapping: `friendlyAuthError()` translates Firebase codes to EN/Filipino messages.
- Post-sign-in: `onAuthStateChanged` → `ensureUserProfile(fbUser)`:
  - Requires `fbUser.uid`, email, and `emailVerified`.
  - Loads `/users/{uid}` or creates it with `setDoc` (defaults: home `Boac`, role `commuter`, language from prefs).
  - Conflict choice between local backup and cloud doc: local wins if `pendingCloudSync` is true or local `updatedAtMs` > remote `updatedAt` millisecond value.
  - Then `syncCloudData(true)` runs: download up to 50 remote saved places and ride logs, upload up to 25 local items each missing in cloud (client IDs sanitised; server timestamps).
- Auto-save of places/logs: 1.5 s debounce after local changes + flush on `visibilitychange`/`pagehide`.
- Sign-out: clears profile/last sync, resets home origin to guest scope, stops GPS/live tracking. Saved places, ride logs, and preferences are **not cleared** and remain in shared storage (see P1).

## 6. Existing frontend ↔ backend connections [V]

| Frontend action | Call path | Backend operation |
|---|---|---|
| Google sign-in | `AuthModal` → `signInWithGoogle/Redirect` → Google credential | Firebase Auth |
| Load/create profile | `onAuthStateChanged` / `ensureUserProfile` | `getDoc(users/{uid})`, `setDoc(users/{uid})` |
| Save profile / avatar / starting point | `updateProfileSettings` | local backup first, then `updateDoc(users/{uid})` (full payload, falls back to core payload on permission-denied) |
| Sync button / auto-sync | `syncCloudData` | `getDocs` (limit 50) + `writeBatch` (≤25) on `savedPlaces` and `rideLogs` |
| Sign out | `signOutUser` | Firebase Auth sign-out |
| Welcome guide save | `handleSaveStartingPoint` → `updateProfileSettings` | same as Save profile |

## 7. Existing working functionality [V]

- Project builds and type-checks. Lint passes. All 217 unit tests pass once their expected temporary bundles are generated (Section 15).
- Professional-grade UID isolation on device for profile backup, custom avatar, home origin, and GPS/live tracking checkpoint.
- Avatar validation/compression (allowed MIME aliases for mobile, blocks SVG/HTML, 10 MB raw cap, 28 KB stored cap) is tested and consistent between client and Firestore rules.
- Firestore rules are strict: default-deny, owner-only reads, admin-only list, immutable uid/email/role/createdAt, strict timestamps, bounds checks on coordinates, fares, durations, string lengths.
- Account modal already covers sign-in, profile edit, photo, starting point, cloud sync for saved places and ride logs, and sign-out in EN/Filipino.
- Offline-first behavior: profile edits are kept locally and the UI reports when data is saved only on device.
- Preview QA from the prior task: welcome guide and Routes tab fit at 390 px; Overpass map-layer mirror added; no JS/React console errors observed while signed out.

## 8. Broken or incomplete functionality

1. **P1 [V, high risk] — Saved places and ride logs are not isolated per account on a shared device.** `moryongo.places.v2` and the ride-logs key are global. `syncCloudData()` uploads local places/logs to whichever verified account signs in next. Scenario: User A signs out, User B signs in on the same browser → User B's cloud account can receive up to 25 of User A's saved places and ride logs. Sign-out does not clear or scope them. Profile fields, avatar, and home origin are scoped correctly; these two data sets are not. Runtime multi-account test not executed in this phase.
2. **P2 [V, high impact on "profile updates not saving"] — Pending profile changes are never re-uploaded to Firestore.** `updateProfileSettings` writes the local backup with `pendingCloudSync: true`, then tries the cloud write. If the cloud write fails (offline, rules error, expired token), it catches silently and leaves `pendingCloudSync: true`. Later `ensureUserProfile` reads the local pending backup and prefers it, but **no code path pushes that pending profile back to Firestore**. `syncCloudData` only syncs places and ride logs. So a profile edit made while offline (or rejected) stays local forever, and other devices never see it. The UI only says "saved on this device".
3. **P3 [V, medium] — Core-only cloud save never clears the pending flag.** When the extended update is rejected and the core fallback succeeds (`syncedCoreToCloud`), the code shows a success toast but does not rewrite the backup with `pendingCloudSync: false`. The device stays in "local wins" mode and can keep showing stale local values over newer values from another device.
4. **P4 [V, medium] — Preferences and profile discount/language are only one-way synced.** Tapping FARE TYPE or LANGUAGE in More → Preferences calls `updatePrefs` only (local). It does not call `updateProfileSettings`, so `discountType` and `language` in `/users/{uid}` stay stale until the user opens the account modal and saves the form. Conversely, saving the account form updates `prefs.fareType`, but theme/text size/contrast/route prefs are never stored in the cloud doc (by design so far).
5. **P5 [V, low/medium] — Success feedback is optimistic for cloud saves.** `updateProfileSettings` resolves `true` even when the cloud write failed. There is no separate "pending cloud sync" indicator in the UI (the backup has the flag, the UI does not show it). This makes some real save failures invisible to users.
6. **P6 [V, low] — No account deletion flow** even though the rules allow owner delete, and no data-export/clear-account-data action for the signed-in user. Missing integration, not a regression.
7. **P7 [V, low] — No dedicated profile dashboard screen.** Profile is only inside the modal and the More card. A user cannot see a consolidated account overview (email, sign-in provider, home starting point, storage/cloud state, data usage) in one place.
8. **P8 [V, low] — Unverified-email users are silently skipped.** `ensureUserProfile` returns `null` when `fbUser.emailVerified` is false, and `updateProfileSettings` will delete/update fail under rules. Google accounts are normally verified, so this is an edge case, but the UI would show generic "Saved on this device" messaging.
9. **P9 [V, low] — `security_spec.md` is out of date.** Section 1 lists profile update fields without `avatarDataUrl`, `homeBarangay`, `homeLat`, `homeLng`, while `firestore.rules` and `firebase-blueprint.json` include them. The security document should match the rules.
10. **P10 [V, low] — Conflict resolution uses client clock.** Local backup `updatedAtMs` comes from the device clock; a skewed clock can make an old local value win over a newer remote one.
11. **P11 [V, low] — Firestore rules tests are not executable in this repo as-is.** `firestore.rules.test.ts` is a TypeScript specification ("Dirty Dozen") that needs the Firebase emulator and `@firebase/rules-unit-testing` (not in dependencies). There is no npm script to run it, so rule changes cannot be regression-tested automatically.

Non-profile issues already seen in preview QA (recorded for completeness, not part of the account audit): public Open-Meteo weather endpoint sometimes returns HTTP 429; PAGASA public alert feed blocks browser access via CORS; public Overpass endpoints are rate-limited (a working mirror was added in the prior task). These are external services and their fallbacks work.

## 9. Database persistence issues (analysis)

| Question | Finding |
|---|---|
| Are profile changes written to the database? | **Only when the cloud write succeeds at save time.** Local save always succeeds first. Failed cloud writes are not retried later (P2). [V by code] |
| Survives refresh / app reopen? | Yes — local backup restores it immediately and `ensureUserProfile` reads it. [V by code] |
| Survives logout + login? | Profile/avatar/starting point: yes (UID-scoped local + cloud). Saved places/logs: locally yes, but see cross-account risk P1. [V by code] |
| Works on another device? | Only if the cloud write succeeded. If `pendingCloudSync` is stuck true (P2/P3), another device may receive old cloud data, and the original device will keep preferring its local copy. [V by code] |
| Duplicate profile records? | Not possible by structure: `/users/{uid}` is keyed by UID; create race is handled by re-reading on write error. [V by code] |
| Missing profile records? | Client creates the doc on first sign-in; if creation is blocked (unverified email, rules error), no server trigger exists to repair it. [V by code] |
| Stale user info? | Possible from P2, P3, P4, P10. |
| Incorrect field mapping? | Client payload, blueprint, and rules match for all fields reviewed. The only mismatch found is documentation (`security_spec.md`, P9). [V] |
| Loading states / error messages? | Account modal has `Saving…`, `Uploading…`, `Syncing…`, avatar errors, GPS status, toasts, and sign-in error mapping. Cloud profile write failures are silent by design (P5). [V] |

**Not verified:** live Firestore contents, deployed rules parity, real Google sign-in round trip, cross-device sync, and multi-account behavior on a real device. These require signed-in interactive testing in Phase 2.

## 10. UI/UX improvement recommendations (for Phase 2, not implemented)

1. Show an explicit **sync state** in the account modal: "Saved to cloud", "Saved on this device — waiting for connection", or "Cloud save failed" with a Retry action; surface `pendingCloudSync`.
2. Add an always-visible **account summary** (signed-in row, provider "Google", current home starting point, last cloud sync) so users do not need to open the modal to check.
3. Keep the existing MoryonGo palette/design system; only make layout changes: clearer section headings inside the modal (Profile, Photo, Starting Point, Backup & Sync, Security), sticky save bar, and inline validation near fields.
4. Move or mirror the **FARE TYPE** and **LANGUAGE** controls so account discount/language stay in sync in both directions, with a short note when a change is saved locally.
5. Add confirmations: sign-out confirmation (if data is pending sync), avatar remove confirmation, and an account data section (export / delete account) with a clear destructive-action dialog.
6. Accessibility: modal focus trap, labelled controls (several selects currently rely on wrapping `<label>` text; add `aria-label`/`htmlFor`), and announce save results with `role="status"`.
7. Keyboard/desktop polish: Escape already closes modals; add explicit visible focus styles for pref pills and chips.

## 11. Backend improvement recommendations (for Phase 2, not implemented)

1. **Fix P2/P3 in `AuthContext`:** after a successful login/sync, if a local backup has `pendingCloudSync: true`, retry `updateDoc(users/{uid})` with the pending fields; on success clear the flag and update `updatedAtMs`; if cloud write fails again, keep the flag and show a pending state. Clear the flag in the `syncedCoreToCloud` branch as well.
2. **Fix P1 data isolation:** either scope `savedPlaces`/`rideLogs`/preferences storage keys by UID (migrating existing local data to the currently signed-in user or guest once), or clear/merge per account on sign-in/sign-out. Never upload local data to an account that did not create it. Keep guest mode working.
3. Make `updateProfileSettings` return a result object (e.g., `{ ok, cloudSaved }`) instead of a boolean so the UI can show accurate state.
4. Add a rules test harness (emulator + `@firebase/rules-unit-testing`) or an npm script that bundles and runs the existing `tests/*.mjs` with esbuild so regressions are caught automatically.
5. Keep authentication as Google-only unless product decides otherwise; do not add passwords. For "delete account", implement the full flow (delete Firestore docs/subcollections, delete Auth user, clear local UID-scoped storage) only after approval.
6. Bring `security_spec.md` in line with `firestore.rules`.

## 12. Proposed database changes (recommendation only — do not execute in Phase 1)

No destructive change is required. Proposed incremental items for Phase 2 approval:

| Change | Why | Migration / compatibility | Rollback |
|---|---|---|---|
| None mandatory | Current schema already supports profile, avatar, starting point, places, logs | — | — |
| Optional: add `profileSchemaVersion` (number, e.g. `2`) to `/users/{uid}` | Future-proof field-level migrations and conflict handling | Add to blueprint + rules update allow-list and create payload; old docs without it remain valid (`hasOnly` permits missing keys) | Stop writing the field; rules still accept docs without it; no data loss |
| Optional: add `pendingProfileSync` handling on client instead of DB | Fixes P2/P3 without schema change | Pure client change | Revert client code |
| Optional: rules update to add any new profile field (only if product adds one, e.g. `photoUpdatedAt`) | Keep strict schema | Add optional field to rules + blueprint + tests; existing docs valid | Remove rule clause before removing field from code |
| No SQL migrations, no table drops, no column removals | Firestore is schemaless; rules + blueprint define shape | — | — |

Recovery plan for any future rules edit: keep the previous `firestore.rules` in git history, deploy during low usage, and verify with the emulator test suite before deploy. Existing documents are unaffected by rule-only changes.

## 13. Files affected by future enhancements (expected touch list)

- `src/context/AuthContext.tsx` — pending profile re-upload, sync result, per-account isolation hooks, delete-account flow.
- `src/utils/profileStorage.ts`, `src/utils/homeOrigin.ts`, `src/utils/avatarUpload.ts` — UID scoping helpers and migration.
- `src/components/modals/AuthModal.tsx` — account UI sections, sync state, validation, confirmations, delete account.
- `src/screens/MoreScreen.tsx` — account card, preference → profile mirroring, "Manage Account" entry.
- `src/context/MoryonContext.tsx` — saved places / ride logs storage scoping and reset behavior.
- `src/constants/marinduque.ts` — storage key scheme (if UID scoping is added).
- `firestore.rules`, `firebase-blueprint.json`, `security_spec.md`, `firestore.rules.test.ts` — rules/blueprint/doc updates and tests (only if schema changes).
- `tests/privacyAndProfile.test.mjs` and new tests — coverage for fixes.
- `docs/phase-01-existing-profile-audit.md` — this report.

## 14. Features that must remain untouched

- All commuter guide content: Marinduque map, 218 barangays, 6 municipalities, routes, stops, terminals, fares, weather, SolarVision, HeatVision, NightVision, Smart Ride, GPS meter, Live Dashboard, Fare Guide, Tricycle Fare Matrix, Driver Portal, Offline Maps, Ride Logs, Saved screen, Community and SANI placeholders.
- Existing Firebase project/config and Google sign-in (web popup/redirect, Android native bridge + browser fallback).
- Existing Firestore collections `/users/{uid}`, `/users/{uid}/savedPlaces`, `/users/{uid}/rideLogs`, `/admins/{uid}` and their current records; no reset, no deletion of user data.
- Existing MoryonGo design system (colors, typography, modals, bottom nav), Android wrapper and build scripts.
- Guest/offline mode: the app must keep working without an account.
- Existing tests and their passing state (217/217 after bundle setup).

## 15. Regression testing results (baseline before any Phase 2 change)

Commands run in `repo/` on 2027-01-01, Node v24.22.1:

| Check | Command | Result |
|---|---|---|
| Production build + TypeScript (`tsc -b && vite build`) | `npm run build` | **PASS** — exit 0, 145 modules, built in ~6.8 s. Pre-existing warning: main JS chunk 2,506 kB > 500 kB recommendation. Output in `dist/` (not committed). |
| Lint | `npm run lint` (`eslint src`) | **PASS** — exit 0, no errors/warnings printed. |
| Unit tests, raw | `node --test tests/*.mjs` | **FAIL (harness missing)** — 22 of 26 entries fail at import because tests import prebuilt bundles from `/tmp/<name>.bundle.mjs`, which are not in the repo; 4 pass. There is **no `npm test` script** in `package.json`. |
| Unit tests, after generating required bundles with the repo's existing `esbuild` | `npx esbuild <src file> --bundle --format=esm --platform=node --outfile=/tmp/<name>.bundle.mjs` for the 30 imported modules, then `node --test tests/*.mjs` | **PASS** — 217 tests, 217 pass, 0 fail. No source files were changed for this; only `/tmp` bundles were created. Profile-related file: `tests/privacyAndProfile.test.mjs` passes. |
| Firestore rules tests (`firestore.rules.test.ts`) | not run | **NOT RUN** — spec file only; requires Firestore emulator + Java + `@firebase/rules-unit-testing` (not installed). |
| Live database checks | not run | **NOT VERIFIED** — requires signed-in Google account; audit is non-destructive. |
| Phase 0 preview QA baseline | manual browser check at 390×844 | Welcome guide fits; Routes tab row fits; map layers reachable via Overpass mirror; no JS/React console errors signed out; external weather/PAGASA CORS errors remain external. |

## 16. Recommended Phase 2 implementation plan (waiting for approval)

Ordered by impact and risk; no feature removal:

1. **Fix profile persistence (P2/P3/P5):** retry pending profile updates on sign-in/sync, clear `pendingCloudSync` correctly for full and core-only saves, return cloud-save status, and show pending/retry UI.
2. **Fix account data isolation (P1):** UID-scope or safely partition saved places, ride logs, and preferences; preserve guest mode and migrate existing local data without loss; test account switching.
3. **Sync preferences with profile (P4):** mirror language and discount type changes in both directions; keep theme/text/contrast local unless approved for cloud.
4. **Enhance the account UI inside the existing modal (no new system):** clearer sections, sync status, validation messages, confirmations, accessibility fixes; keep the current branding.
5. **Add account data controls:** "Delete account" (Firestore docs + Auth user + local UID data) and optional clear-local-data, behind explicit confirmation, rules already permit owner delete.
6. **Test infrastructure:** add an `npm test` script that builds the temp bundles with esbuild and runs `tests/*.mjs`; add tests for the new sync/isolation behavior; consider emulator-based rules tests.
7. **Docs/rules alignment (P9)** and optional non-destructive schema version field, only if approved.
8. Re-run the same baseline checks (build, lint, tests, 390 px preview check) and verify signed-in cross-device save/restore before release.

**Risk register:** cross-account local data upload (P1) is the highest-risk item for real users; stuck pending profile saves (P2) is the most likely cause of "my account changes did not save". Any storage-key migration must keep existing user data readable. Do not reset Firestore or change deployed rules from this phase.

**Preservation strategy:** all edits stay inside the auth/profile/sync modules, reuse existing components and rules schema, keep guest mode, keep Google sign-in, keep every existing screen and module, and keep the 217-test baseline green.

---

**END OF PHASE 1 — no app code or database was modified. Awaiting explicit approval before Phase 2.**
