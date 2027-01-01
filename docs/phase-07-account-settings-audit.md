# Phase 7 — Advanced Account Settings, Privacy Controls & User Data Management

## Implementation Summary

Phase 7 was implemented inside the existing `AuthModal.tsx` component. It reuses the existing Firebase Authentication, Firestore, profile, preference, saved-data, and synchronization systems. No duplicate storage engine, sync engine, authentication provider, or destructive migration was added.

The account settings interface is organized into these sections:

- Personal Information
- Connected Account
- Commuter Preferences
- Saved Commuter Data
- Data Management
- Synchronization Center
- Privacy and Data
- Account Deletion Planning
- Guest Account Settings

All destructive data actions require explicit confirmation and display the affected record before confirmation. Reset Preferences resets only supported commuter preferences and preserves profile information, profile picture, saved places, ride history, saved routes, saved trips, and pending synchronization operations.

Account deletion is intentionally not implemented as a destructive shortcut. The UI documents the required future Firebase Authentication and Firestore cleanup workflow.

## Files Changed

- `src/components/modals/AuthModal.tsx` — Phase 7 account settings, data management, sync center, privacy, deletion planning, and guest settings.
- `tests/phase7AccountSettings.test.mjs` — Phase 7 source-level regression tests.
- `docs/phase-07-account-settings-audit.md` — this audit document.
- `docs/screenshots/phase7-guest-light.png` — guest modal light-mode visual check.
- `docs/screenshots/phase7-guest-dark.png` — guest modal dark-mode visual check.

Supporting Phase 6 files remain part of the working tree and were not replaced by Phase 7.

## New Components and Test IDs

Phase 7 uses the existing dashboard card, row, button, and dialog styles. The primary new UI container is the Account Settings card in `AuthModal.tsx`.

Key test IDs:

- `auth_account_settings`
- `auth_personal_information_section`
- `auth_connected_account_section`
- `auth_commuter_preferences_section`
- `auth_saved_commuter_data_section`
- `auth_data_management_section`
- `auth_sync_center`
- `auth_privacy_section`
- `auth_account_deletion_section`
- `auth_guest_account_settings`
- `auth_reset_preferences_btn`
- `auth_reset_preferences_confirm`
- `auth_reset_preferences_confirm_btn`
- `auth_reset_preferences_cancel_btn`
- `auth_delete_saved_place_btn`
- `auth_confirm_delete_saved_place_btn`
- `auth_clear_ride_history_btn`
- `auth_clear_ride_history_confirm`
- `auth_clear_ride_history_confirm_btn`
- `auth_delete_ride_btn`
- `auth_confirm_delete_ride_btn`
- `auth_edit_ride_btn`
- `auth_save_ride_edit_btn`
- `auth_clear_recent_destinations_btn`
- `auth_clear_recent_destinations_confirm_btn`
- `auth_remove_saved_route_btn`
- `auth_confirm_remove_saved_route_btn`
- `auth_delete_saved_trip_btn`
- `auth_confirm_delete_saved_trip_btn`
- `auth_retry_sync_btn`
- `auth_sync_connection_status`
- `auth_sync_pending_changes`
- `auth_sync_last_sync_time`
- `auth_privacy_stored_data`
- `auth_account_deletion_plan`
- `auth_account_deletion_unavailable_btn`
- `auth_guest_status`
- `auth_guest_cloud_benefits`
- `auth_guest_signin_btn`

## Settings Functionality

### Personal Information

- Displays display name, email, email verification status, home municipality, home barangay, and account creation date.
- Uses the existing profile editor through the Edit Profile button.
- Profile picture remains managed by the existing profile editor.

### Connected Account

- Shows authentication provider information.
- Shows Google connection status.
- Shows the signed-in account email.
- Provides the existing Sign Out button.
- Clears the session through the existing sign-out flow.
- Does not display passwords, tokens, or private credentials.
- Does not implement unsupported account linking.

### Commuter Preferences

- Organizes existing preferences without creating duplicate settings.
- Reset Preferences changes supported commuter preferences only:
  - theme mode
  - language
  - fare type
  - text size
  - high contrast
  - map style
  - preferred mode
  - route priority
  - maximum walking distance
  - favorite municipalities
  - recent destination recording
  - GPS battery profile
- Reset requires confirmation and explains affected preferences.
- Profile, profile photo, saved places, ride history, saved routes, saved trips, and pending sync are preserved.

### Saved Commuter Data

- Shows actual record counts for:
  - saved places
  - ride history
  - saved routes
  - saved trips
  - recent destinations
  - location aliases
- Provides buttons to open existing Saved Places and Ride History management interfaces.

### Data Management

- Removes individual saved places after confirmation.
- Edits existing ride notes and fares.
- Removes individual ride records after confirmation.
- Clears ride history after confirmation.
- Manages recent destinations.
- Manages saved routes and saved trips where supported.
- Destructive actions require explicit confirmation.
- Affected data is shown before confirmation.
- Existing per-UID synchronization queues and deletion markers are reused.

### Synchronization Center

- Displays connection status.
- Displays local data status.
- Displays cloud synchronization status.
- Displays pending changes.
- Displays last confirmed synchronization time.
- Displays failed synchronization status.
- Provides a retry synchronization button.
- Uses existing synchronization logic and `syncCloudData(true)`.
- Does not claim synchronization success without Firebase confirmation.
- Preserves pending changes while offline.

### Privacy and Data

- Explains stored account data.
- Explains saved commuter data synchronization.
- Explains location permission usage.
- Explains guest versus signed-in data.
- Explains sign-out behavior.
- Explains account-change isolation.
- Describes only behavior that exists in the application.

### Account Deletion Planning

- Account deletion is not available in the current implementation.
- The button is disabled.
- The UI documents the required future workflow:
  - reauthenticate the user
  - delete `/users/{uid}`
  - delete saved places
  - delete ride logs
  - delete local scoped data
  - sign out
- No real account or user data was deleted during development or testing.

### Guest Account Settings

- Shows guest commuter status.
- Shows saved preference count.
- Shows saved places count.
- Shows ride logs count.
- Explains cloud synchronization benefits.
- Provides Sign in with Google.
- Preserves guest data.
- Does not automatically overwrite authenticated account data.

## Data Persistence Verification

Phase 7 relies on existing persistence and synchronization behavior. Supported changes are expected to remain saved after:

- closing and reopening the app
- browser refresh
- Android restart
- sign-out and sign-in
- loss and restoration of internet connectivity
- sign-in on another device when cloud synchronization is available

Phase 7 does not overwrite existing cloud data with empty defaults and does not mix data between accounts.

## Destructive Action Safeguards

- All destructive actions require explicit confirmation.
- Affected records are identified before confirmation.
- Confirmation can be canceled.
- Reset Preferences is reversible only by manually restoring preferences; it does not delete protected data.
- Individual deletions use existing per-record deletion functions.
- Ride history clearing requires confirmation.
- Recent destination clearing requires confirmation.
- Saved route and saved trip removal requires confirmation.
- Account deletion is disabled until a safe workflow exists.

## Synchronization Behavior

- Uses existing account-scoped synchronization state.
- Retry button calls the existing `syncCloudData(true)` function.
- Pending profile changes, preference sync status, and data pending changes are reflected in the UI.
- Offline status is derived from the existing offline indicator.
- Last successful sync time is displayed from existing sync state.
- Failed sync status is displayed from existing sync error state.
- No duplicate sync engine was created.

## Account Isolation

- Signed-in data is scoped to the authenticated UID.
- Guest data remains local to the device.
- Sign-out clears the session and returns to guest/local data.
- Changing accounts does not mix data between accounts.
- Signing in does not automatically merge or overwrite guest records.

## Firebase Rules Requirements

No Firebase rules were changed during Phase 7. Existing rules must continue to enforce:

- authenticated access only to the signed-in user's Firestore documents
- UID-scoped reads and writes for profile, preferences, saved places, ride logs, routes, trips, aliases, and recent destinations
- no cross-account data access
- no unauthenticated writes to user-owned records

Future account deletion will require rules and backend support for safe deletion of all UID-scoped records and any required reauthentication flow.

## Automated Test Results

Commands run:

```text
npm run build
npm run lint
node --test tests/*.mjs
```

Results:

- `npm run build`: passed.
- `npm run lint`: passed.
- `node --test tests/*.mjs`: 288 tests, 288 pass, 0 fail.

Phase 7 tests are located in `tests/phase7AccountSettings.test.mjs`.

## Visual Testing Results

Performed in the available browser preview:

- Guest modal opened and inspected.
- Guest settings section rendered with real counts.
- Guest light-mode screenshot saved as `docs/screenshots/phase7-guest-light.png`.
- Guest dark-mode screenshot saved as `docs/screenshots/phase7-guest-dark.png`.
- Mobile viewport at 500 px showed no horizontal overflow:
  - `scrollWidth`: 485
  - `innerWidth`: 500
- Guest modal remained usable in both light and dark themes.

Not fully verified:

- Authenticated account dashboard could not be visually verified with a real signed-in Google account in this environment.
- Desktop and mobile layouts for the signed-in Account Settings card were not separately screenshotted because no real account session was available.
- Confirmation dialogs were verified by source and test IDs, but not clicked through in a live signed-in session.

## Remaining Limitations

- Secure account deletion is not implemented.
- Account deletion requires future Firebase Authentication reauthentication and Firestore cleanup.
- Live Firebase verification was not performed.
- Android/device verification was not performed.
- Signed-in visual verification is limited by the lack of a real Google account session in the preview.

## Manual Firebase Testing Checklist

- Sign in with a real Google account.
- Verify profile fields load from Firestore.
- Verify email verification status displays correctly.
- Verify preferences load and update.
- Reset preferences and confirm only supported preferences change.
- Confirm profile, photo, saved places, rides, routes, trips, and pending sync remain after reset.
- Add and remove a saved place and confirm it does not reappear after sync.
- Edit a ride note and fare and confirm persistence.
- Delete a ride record and confirm it does not reappear.
- Clear ride history with confirmation and confirm empty state.
- Clear recent destinations with confirmation.
- Remove a saved route and saved trip with confirmation.
- Go offline, make a pending change, restore connectivity, and retry sync.
- Confirm no cross-account data mixing.
- Sign out and sign in again to confirm restoration.

## Manual Android Testing Checklist

- Install or sync the built web assets into the Android project.
- Launch the app on a device or emulator.
- Open the More screen and sign-in modal as a guest.
- Verify guest settings counts and sign-in button.
- Sign in with Google on Android.
- Verify Account Settings sections render without horizontal overflow.
- Test light and dark themes.
- Test text size and high contrast settings.
- Test reduced-motion behavior.
- Test offline mode and pending sync.
- Test sign-out and sign-in restoration.
- Test long display names and empty states.
- Verify confirmation dialogs are accessible and dismissible.

## Regression Audit

- Phase 1–6 behavior is preserved.
- Firebase Authentication and Firestore remain the backend.
- No Supabase, payment gateway, advertisement, rewards, or points system was added.
- No fake user information or commuter records were added.
- No global localStorage clearing was performed.
- No destructive migration was performed.
- No production deployment, Firebase rules publishing, or Git commit was performed.
- Build passed.
- Lint passed.
- 288 automated tests passed with 0 failures.