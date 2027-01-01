# MoryonGo v2.9.0 (8) — Phase 3 Report

## Existing Profile Editing & Personal Information Enhancement

Date: 2027-01-01
Status: Implementation complete locally. No database, rules, Android, or production deployment was performed.

---

## 1. Executive Summary

Phase 3 enhances the existing profile editor in `AuthModal`. It keeps the existing Google Sign-In, Phase 2 account isolation, pending-save sync, conflict handling, guest mode, and Firestore structure.

What changed:

1. The existing profile form is organized into three clear sections:
   - **Profile Information**: profile photo (with preview), display name, read-only Google email.
   - **Commuter Information**: discount category, home municipality, home barangay, GPS starting point.
   - **Account Information**: authentication provider, account status, and role from the real signed-in account.
2. **Display name validation** trims and normalizes whitespace, supports Unicode/Filipino names (e.g. Peña, José), rejects empty names, names over 100 characters, and names with no letters or numbers, and shows field-specific bilingual errors.
3. **Photo management** adds a preview before saving, an inline upload progress bar, format and size validation (existing `validateAvatarFile`/`processAvatarImageFile`), duplicate-request blocking, an inline confirmation before removal, and clear failure messages that state the current photo is preserved.
4. **Location management** keeps the existing municipality and barangay datasets, filters barangays by municipality, preserves an existing barangay only when it belongs to the newly selected municipality, validates the municipality/barangay pairing, and shows a field error for an invalid pair.
5. **GPS starting point** asks for location permission only when the user taps the GPS button, explains why it is requested, shows distinct messages for permission denied, unavailable GPS, and timeout, keeps the existing manual barangay selection, allows updating the saved starting point, and adds an explicit "Clear starting point" action that is saved through the existing profile save flow.
6. **Form state** detects unsaved changes, disables Save when nothing changed or the form is invalid, disables duplicate saves, adds a Cancel action that restores the loaded values, warns before closing with unsaved changes (inline confirmation), keeps input when saving fails, shows field errors, and resets all draft state when the account UID changes or signs out.
7. **Save path** reuses Phase 2 `updateProfileSettings`. The form now sends only the fields that actually changed (`buildProfileUpdatePatch`), preserving other Firestore document fields. Pending save, retry, conflict handling, and confirmation messages come from the existing Phase 2 mechanism; no second sync system was added.

No Firestore schema, collection, document field, rule, or admin changes were made. No new authentication provider, password system, email editing, or profile page was added.

Checks: `npm run build` exit 0, `npm run lint` exit 0, **238/238 automated tests pass** (224 prior + 14 new).

Not performed: live Firebase Auth/Firestore, emulator, Android WebView/APK, or visual browser inspection of the updated modal. See Section 13.

---

## 2. Existing Functionality Preserved

- Google Sign-In (popup, redirect fallback, Android browser intent, APK return callback) and all auth error help cards.
- Guest mode and the guest sign-in view, including "Continue as Guest".
- Existing profile fields: display name, profile photo upload/removal, discount category, home municipality, home barangay, GPS starting point, language (synced from More → Preferences).
- Phase 2 account isolation (`applyAccountScope`, UID-scoped keys), pending-save backup, bounded retries, manual retry, online retry, and conflict preservation.
- Existing Firestore paths and minimal-patch writes: `/users/{uid}`, `/users/{uid}/savedPlaces`, `/users/{uid}/rideLogs`.
- Cloud sync box ("Sync Saved Places & Ride Logs"), Sign Out, and Close actions.
- Existing MoryonGo styles and components (`ModalSheet`, `ModalHeader`, `moryon-card`, `field-input`, `pref-pill-group`, `outline-btn`, `crimson-btn`, `status-pill`, `layer-count-pill`, `stack-*`, `row`). No design system or navigation changes.
- Existing test hooks kept: `auth_avatar_file_input`, `auth_home_barangay_select`, `auth_coordinate_privacy_note`, `auth_profile_sync_status`, `auth_profile_retry_sync_btn`, `auth_upload_avatar_btn`, `auth_remove_avatar_btn`, `auth_use_gps_btn`, `auth_sync_now_btn`, `auth_signout_btn`, `auth_google_signin_btn`.
- All other modules (Commuter Guide, maps, routes and fares, terminals, destinations, municipality/barangay information, saved places, ride logs, admin features, welcome guide, existing content, Android integration) were not modified.

---

## 3. Profile Enhancements Implemented

| Area | What was implemented |
| --- | --- |
| Form organization | Three cards inside one form: Profile Information, Commuter Information, Account Information, with clear section headings. |
| Display name | `validateDisplayName` (trim, collapse whitespace, remove control characters, Unicode NFC, required, max 100, must contain a letter or number). Field error shown under the input with `aria-invalid`/`aria-describedby`. |
| Read-only email | Email from the authenticated account shown as a read-only field; note says Google manages it. |
| Photo preview | Selecting a file processes and validates it, then shows a preview with "Use this photo" and "Cancel". The saved photo changes only after confirmation. |
| Photo progress | Progress bar (`auth_avatar_progress`) shown while processing/saving. |
| Photo errors | Invalid format/size, unreadable image, or failed save show clear messages; current photo stays intact. |
| Photo removal | Inline confirmation ("Remove your current profile photo?") before calling the existing removal flow. |
| Municipality/barangay | Barangays filtered by municipality; changing municipality clears the barangay unless it exists in the new municipality; pairing validated; error shown for mismatches. |
| GPS | Permission requested only on button tap; explainer text; distinct denied/unavailable/timeout/unknown messages; update starting point; explicit "Clear starting point" action; privacy note kept. |
| Dirty state | Live comparison of draft vs loaded baseline; Save disabled when clean/invalid/saving; unsaved indicator text. |
| Cancel | Restores all form fields and GPS state to the saved baseline. |
| Close warning | Inline "You have unsaved changes" panel with "Discard & close" and "Keep editing". Applies to the modal close button, backdrop, and Escape through the existing `handleClose`. |
| Account info | Provider shown from `user.providerData` (fallback "Google Sign-In" when empty), account status "Signed in", role from the profile. No invented data. |
| Save result | Reuses Phase 2 status block and messages; failure keeps the draft for retry and shows "Unable to sync. Please try again." |

---

## 4. Backend Changes

No backend/cloud code changes were needed.

- `AuthContext.tsx` was not modified in Phase 3. The form calls the existing Phase 2 `updateProfileSettings(patch)` which:
  - deduplicates in-flight saves,
  - validates/sanitizes values,
  - writes the local pending backup,
  - sends only provided fields plus `updatedAt: serverTimestamp()` to `users/{uid}`,
  - clears pending only after Firestore confirms,
  - handles offline pending/retry and conflict preservation.
- New pure helper `src/utils/profileFormValidation.ts` runs in the frontend only. It validates inputs and computes the changed-fields patch; it does not access Firestore, storage, or auth.
- No new sync mechanism, no new collections or fields, no rule changes.

---

## 5. Firestore Integration

- Target remains the existing `/users/{uid}` document.
- Writes use the existing `updateProfileSettings(patch)` → `updateDoc` path with only changed fields from:
  `displayName`, `discountType`, `homeMunicipality`, `homeBarangay`, `homeLat`, `homeLng`.
- Existing fields such as `email`, `photoURL`, `avatarDataUrl`, `role`, `language`, `createdAt`, and any unrelated fields are not sent by this form unless actually changed (language is handled by More → Preferences through Phase 2).
- Email is never sent or editable. No password functionality exists.
- Existing pending backup metadata (`pendingFields`, `pendingSyncAtMs`, `baseUpdatedAtMs`) and conflict copies (`moryongo.profileConflict.v1.<uid>`) are used unchanged.
- No schema proposal is needed for Phase 3.

---

## 6. Form Validation

`src/utils/profileFormValidation.ts` exports:

- `sanitizeDisplayName(raw)` — removes control characters, collapses whitespace, trims, normalizes Unicode (NFC). Filipino names and accents are preserved.
- `validateDisplayName(raw)` — required, max 100 characters, must contain at least one Unicode letter or number; returns English and Filipino messages.
- `validateLocationPair(municipality, barangay, barangayNamesForMunicipality)` — empty barangay (town center) is valid; a non-empty barangay must belong to the selected municipality; returns bilingual errors.
- `buildProfileFormDraft(profile)` — normalized baseline draft from the loaded profile.
- `hasProfileFormChanges(draft, baseline)` — dirty detection ignoring whitespace-only differences.
- `buildProfileUpdatePatch(draft, baseline)` — returns only changed fields; empty object when nothing changed; clears barangay to `null` and coordinates to `null`/values as needed.
- `resolveEffectiveStartingPoint(...)` — decides saved starting point: explicit clear → `null`; fresh GPS → GPS coords; location changed without GPS → barangay coordinates or town center fallback (existing behavior); otherwise keep existing saved starting point.
- `classifyGeolocationError(code)` and `getGpsErrorMessage(kind, fil)` — maps `PERMISSION_DENIED` (1), `POSITION_UNAVAILABLE` (2), `TIMEOUT` (3), and unknown to clear bilingual messages.

In the form:

- Display name error appears under the field (`auth_display_name_error`).
- Location pairing error appears under the barangay select (`auth_location_error`).
- Missing required fields show "Please complete the required fields." / "Pakumpletuhin ang mga kinakailangang field." if submit is attempted.
- Validation errors and Save-disabled state update live as the user types/selects.

---

## 7. Photo Management

Uses the existing `processAvatarImageFile` / `validateAvatarFile` / UID-scoped avatar storage and Phase 2 `updateProfileSettings`.

Flow:

1. User taps "Change Profile Photo" → hidden file input accepts `image/*`.
2. `handleAvatarFileChange` blocks duplicate requests when busy/saving/syncing, clears stale errors, shows progress steps (15 → 45 → 70 → 100), and calls `processAvatarImageFile`.
3. Validation rejects unsupported formats (e.g. SVG/HTML), empty files, and files over 10 MB. Errors are shown; the current photo stays unchanged.
4. On success, a preview is shown (`auth_avatar_preview`) with "Use this photo" (`auth_avatar_confirm_btn`) and "Cancel" (`auth_avatar_cancel_preview_btn`).
5. "Use this photo" calls `updateProfileSettings({ avatarDataUrl: preview })`. On confirmed or pending save, the preview closes and a matching message is shown. On error, the current photo is preserved and the preview stays so the user can retry.
6. "Remove" opens an inline confirmation (`auth_avatar_remove_confirm`). Only "Yes, remove photo" calls `updateProfileSettings({ avatarDataUrl: null })`. Cancel closes the confirmation without changes. Failed removal preserves the current photo.

No paid storage service was added. Unrelated stored files are not touched. Storage stays UID-scoped via the existing avatar helpers.

---

## 8. Location Management

- Municipalities still come from `MUNI_CENTERS`; barangays still come from `allBarangays` in `MoryonContext` (existing Marinduque datasets). No duplicated or invented data.
- The barangay list is filtered by the selected municipality and sorted by name.
- Changing municipality: preserves `homeBarangay` only if it exists in the new municipality; otherwise clears it. GPS draft coordinates are reset so the saved starting point follows the new location, matching the old behavior.
- Changing barangay: resets GPS draft coordinates and clear flag so the barangay-based starting point applies on save.
- Invalid pairing is blocked by validation and Save stays disabled.

GPS:

- No location request on modal open. The only `getCurrentPosition` call is inside `handleUseCurrentGps`, triggered by the user's tap on `auth_use_gps_btn`.
- Explainer text (`auth_gps_explainer`) and the existing privacy note (`auth_coordinate_privacy_note`) state why location is requested and that it stays private.
- Error callback maps error codes to denied/unavailable/timeout/unknown messages (`auth_gps_status`).
- "Clear starting point" (`auth_clear_gps_btn`) sets the draft starting point to empty; Save then sends `homeLat: null, homeLng: null`.
- Only one-off location reads (`getCurrentPosition`); no continuous tracking / `watchPosition`.
- Existing Android/browser behavior is unchanged; if `navigator.geolocation` is missing, a clear message asks the user to pick a barangay.

---

## 9. Save and Synchronization Behavior

1. User opens Manage Account (More → Manage Account or Map avatar). The form loads values from the authenticated profile (or the backup when offline); stale state from a previous UID is cleared.
2. User edits fields. Dirty state, validation, and Save button update live.
3. On Save: validates display name and location pair; blocks if busy/invalid/unchanged; builds `effectiveDraft` including the resolved starting point; computes `patch = buildProfileUpdatePatch(effectiveDraft, savedBaseline)`.
4. Calls `updateProfileSettings(patch)` (Phase 2). The form never writes to Firestore directly.
5. Results:
   - `"synced"`: baseline and draft update to the saved values; Phase 2 shows "Profile updated successfully."; dirty indicator clears.
   - `"pending"`: values saved locally; baseline updates; Phase 2 shows "Changes saved locally. Waiting for sync." with Retry sync and bounded auto retry for the same UID only.
   - `"error"` / `"unauthenticated"`: draft is preserved; form shows "Unable to sync. Please try again." and Phase 2 status shows error + Retry when pending data exists.
   - `"noop"`: baseline updated; no write.
6. Cancel restores the saved baseline (form fields and GPS draft only; photo changes are separate, previewed, and already confirmed through the photo flow).
7. Closing with unsaved changes shows the discard confirmation instead of closing.
8. Switching accounts or signing out resets draft, baseline, avatar preview/errors, GPS status, and confirmation panels when the profile UID changes; sync remains guarded by Phase 2 UID checks.

---

## 10. Exact Files Modified

Phase 3 files:

| File | Change |
| --- | --- |
| `src/utils/profileFormValidation.ts` | **New.** Pure display-name, location, draft, patch, starting-point, and GPS-error helpers. |
| `src/components/modals/AuthModal.tsx` | Reworked existing signed-in profile form into Profile / Commuter / Account sections; added preview/confirm/progress for photo, removal confirmation, GPS error handling and clear-starting-point, validation, dirty-state Save/Cancel, close warning, read-only email, account provider/status. Reuses existing data and Phase 2 sync. |
| `tests/profileEnhancement.test.mjs` | **New.** 14 regression tests. |
| `tests/accountSyncFixes.test.mjs` | Updated two AuthModal disabled-attribute regex assertions to match the new Save/upload button conditions (same behavior: disabled while saving). |
| `docs/phase-03-profile-enhancement.md` | **New.** This report. |

Unchanged in Phase 3 (Phase 2 work remains as-is): `src/context/AuthContext.tsx`, `src/context/MoryonContext.tsx`, `src/utils/accountStorageScope.ts`, `src/utils/profileSyncPolicy.ts`, `src/utils/profileStorage.ts`, `src/screens/MoreScreen.tsx`.

Pre-existing uncommitted changes from earlier turns (not Phase 3): `src/components/ModalSheet.tsx`, `src/components/modals/WelcomeGuideModal.tsx`, `src/constants/marinduque.ts`, `src/index.css`, `src/screens/RoutesScreen.tsx`, `package-lock.json`, `tsconfig.tsbuildinfo`, `docs/phase-01-existing-profile-audit.md`, `docs/phase-02-account-sync-fixes.md`.

No changes to `firestore.rules`, `firebase-blueprint.json`, Firebase config, Android code, or navigation.

---

## 11. Database Changes

None.

- No new collections, subcollections, documents, or fields.
- No data migration, reset, deletion, or bulk modification.
- No new Firestore rules or deployment.
- All writes continue through the existing Phase 2 minimal-patch pipeline on `/users/{uid}`.

---

## 12. Test Results

Actual commands run in `repo/` on 2027-01-01:

| Check | Command | Result |
| --- | --- | --- |
| Build | `npm run build` | Pass, exit 0 |
| Lint | `npm run lint` | Pass, exit 0 |
| Automated tests | `node --test tests/*.mjs` | **238 tests, 238 pass, 0 fail** |

- Prior baseline: 224 passing tests (Phase 2).
- New file `tests/profileEnhancement.test.mjs`: **14 tests, all pass**. It uses the existing esbuild setup:
  `npx esbuild src/utils/profileFormValidation.ts --bundle --format=esm --platform=node --outfile=/tmp/profileFormValidation.bundle.mjs`
  plus the existing `/tmp/avatarUpload.bundle.mjs` and `/tmp/profileStorage.bundle.mjs` bundles.

New tests cover:

1. Display name validation: trimming, whitespace collapse, Unicode/Filipino names, decomposed Unicode normalization, control characters, empty, >100 characters, punctuation-only.
2. Municipality/barangay validation: empty and matching accepted; mismatched pair rejected.
3. Profile form loading: normalized draft from profile; null barangay/coordinates handled.
4. Unsaved change detection and cancel restore: whitespace-only edit not dirty; each field change detected; restored baseline is clean.
5. Profile editing patch: only changed fields sent; display name, discount, municipality/barangay, barangay clear (`null`), no-change (`{}`), cleared coordinates (`null`).
6. Starting point resolution: explicit clear, fresh GPS, location change with/without barangay, no change keeps existing (including empty).
7. GPS errors: denied/unavailable/timeout/unknown mapping and bilingual messages.
8. Avatar upload validation: SVG/HTML/empty/oversized rejected; valid PNG accepted.
9. AuthModal photo flow (source invariants): preview/confirm/cancel, single upload path, busy guard, progress bar, removal confirmation, preserved current photo on failure.
10. AuthModal GPS flow (source invariants): single `getCurrentPosition` call inside the button handler, explainer, error mapping, clear button.
11. AuthModal location behavior (source invariants): filtering, preserve-if-valid/clear-if-invalid on municipality change, pairing validation, error display.
12. AuthModal form state (source invariants): three sections, read-only email, provider/status from `user.providerData`, Save disabled conditions, Cancel, close warning, field errors, UID-change reset.
13. AuthModal save flow (source invariants): changed-only patch, empty patch guard, `updateProfileSettings(patch)`, synced/pending baseline update, error keeps draft, no direct Firestore writes, no `email:` in patch code, guest screen intact.
14. No duplicated location datasets or new schema fields in the helper; existing `MUNI_CENTERS`/`allBarangays` reused.

Scenario mapping from the request:

- Verified by automated tests: display name validation, profile form loading, profile editing, cancel editing, unsaved changes, municipality and barangay validation, avatar upload failure (validation helpers + source invariants), avatar removal confirmation (source invariants), GPS permission denied and timeout (pure mapping + source invariants), account switching state reset (source invariants plus existing Phase 2 tests), guest mode preservation, existing profile data preservation.
- Successful cloud save, failed cloud save, and pending synchronization remain governed by Phase 2 code and tests; Phase 3 adds form-level checks that it calls the same pipeline and preserves input on failure.
- Not verified live: real Firebase sign-in/save, real browser rendering, Android device behavior. See Section 13.

---

## 13. Remaining Limitations

- **Not tested live:** Google Sign-In, Firestore reads/writes, offline behavior, and pending retries against a real Firebase project or the Firebase Emulator were not run. No real user data was modified.
- **UI not visually inspected:** The updated AuthModal was type-checked, built, linted, and covered by source-invariant tests, but it was not opened in a running browser or on a device. Layout, spacing, keyboard behavior, and touch targets on small screens should be checked manually.
- **Android back button:** The modal keeps the existing `ModalSheet` behavior (Escape, backdrop, close button go through `handleClose`, which shows the unsaved-changes confirmation). Hardware back handling is whatever the existing app shell provides and was not changed or tested on an Android device.
- **Photo preview processing:** Progress steps are approximate frontend states during processing; no real network upload progress exists because avatars are stored as compressed data URLs on the existing profile path. Preview needs canvas/FileReader support (same as the existing upload feature).
- **Pending photo preview on close:** A selected but not-yet-confirmed photo preview is discarded without an extra warning; only unsaved form edits trigger the close warning.
- **Avatars are applied immediately after confirmation:** Photo and removal actions call the existing Phase 2 save flow directly, separate from the form's dirty-state Save. This preserves Phase 2 behavior; Cancel only restores text/location fields.
- **Firestore timestamp precision:** Conflict logic still depends on millisecond-level `updatedAt` as in Phase 2; simultaneous edits in the same millisecond could resolve as local pending. A stronger schema was not added (no approval for schema changes).
- **`tsconfig.tsbuildinfo` and `package-lock.json`** remain modified from local build/install steps, unrelated to Phase 3 logic.

---

## 14. Rollback Instructions

Phase 3 changes are local and uncommitted. Pre-existing unrelated changes (Phase 2 files, layout files, Overpass mirror, reports) must not be reverted.

Targeted rollback of Phase 3 only:

```
# 1. Restore AuthModal to its Phase 2 state (keep Phase 2 fixes in other files)
git checkout -- src/components/modals/AuthModal.tsx

# 2. Remove new Phase 3 files
rm -f src/utils/profileFormValidation.ts tests/profileEnhancement.test.mjs docs/phase-03-profile-enhancement.md
```

Note: `git checkout -- src/components/modals/AuthModal.tsx` restores the committed HEAD version, which does not include Phase 2 AuthModal changes. To roll back only Phase 3 while keeping Phase 2 AuthModal changes, keep a copy of the Phase 2 AuthModal or reapply the Phase 2 AuthModal edits (status block, Retry button, disabled states, result-aware avatar handling) before removing the Phase 3 helpers and `profileFormValidation.ts`. Because Phase 2 and Phase 3 are both uncommitted, the cleanest full rollback of Phase 2 + Phase 3 for AuthModal is the command above followed by the Phase 2 rollback steps in `docs/phase-02-account-sync-fixes.md`.

Also revert the Phase 2 test regex update in `tests/accountSyncFixes.test.mjs` if AuthModal is rolled back to Phase 2 (the old disabled-attribute assertions match Phase 2 markup).

Local storage notes:

- Phase 3 introduced no localStorage keys and no migration.
- Existing Phase 2 keys (`moryongo.places.v2.acct.<uid>`, `moryongo.rideLogs.v1.acct.<uid>`, `moryongo.prefs.v2.acct.<uid>`, profile backup, conflict copy) are unchanged.

Verification after rollback: `cd repo && npm run build && npm run lint`.

---

## 15. Recommended Phase 4

After approval, recommended next steps:

1. **Manual + staging verification of Phase 2/3 flows:** test the updated modal in a browser (mobile and desktop widths) and on Android with a staging Firebase project or the Firebase Emulator Suite, including offline save, retry, account switching, photo upload/removal, and GPS allow/deny/timeout.
2. **Optional conflict-copy viewer:** a read-only "Previous local changes" panel in Manage Account for `moryongo.profileConflict.v1.<uid>`, with explicit restore or dismiss actions, if product wants users to inspect preserved copies.
3. **Optional controlled guest-data migration:** a user-confirmed "Move guest saved places/ride logs to this account?" action; never automatic.
4. **Accessibility and layout polish pass:** verify focus order, screen-reader labels, contrast of the new status colors, and touch target sizes on very small screens.
5. **Schema proposal only if needed:** if per-field revisions are required for stronger conflict detection, document the Firestore schema proposal for `/users/{uid}` and request approval before implementing.

STOP — End of Phase 3. Awaiting explicit approval before Phase 4.
