# Phase 15.2 — Live Functional Testing & Firebase Debugging

## Testing Environment Available

- Node.js and npm: available.
- Vite dev server: available.
- Existing automated test suite: available (288 tests).
- firebase-tools CLI via npx: available (v16.0.1) for project configuration commands.

## Testing Environment Unavailable

- Java / JRE / JDK: NOT INSTALLED. Firebase Emulator Suite and Android builds require Java.
- Android SDK / adb / emulator: NOT INSTALLED.
- Real Android device: NOT AVAILABLE.
- Dedicated isolated Firebase test project: NOT CONFIGURED in this environment.
- Authorized production account creation: NOT PERMITTED.

Because the Firebase Emulator Suite requires Java, no emulator-based authentication or Firestore testing could be performed. Android testing is also blocked.

## Actual Tests Performed

- Static source review of authentication, profile, saved places, ride logs, preferences, and sync paths.
- Automated validation (see below).

## Sample Accounts

- Demo User A: NOT CREATED (blocked by environment).
- Demo User B: NOT CREATED (blocked by environment).
- Guest User: exercised only through static review and existing automated tests.

No temporary accounts or records were created in any Firebase project.

## Firebase Emulator Verification Results

BLOCKED BY ENVIRONMENT. Emulator could not start without Java.

## Data Persistence Results

NOT VERIFIED LIVE. Static review confirms UID-scoped local storage and Firestore paths under `users/{uid}`.

## Account Isolation Results

NOT VERIFIED LIVE. Static review confirms account-scoped storage keys and ownership checks.

## Offline Synchronization Results

NOT VERIFIED LIVE. Static review confirms pending-write queues and retry logic.

## Android Testing Results

BLOCKED BY ENVIRONMENT. Java and Android SDK are not installed. Android asset synchronization is not an Android build or device test.

## Confirmed Bugs

None confirmed by live reproduction. No source changes were made.

## Regression Testing

Commands run:
- `npm run build`: PASS
- `npm run lint`: PASS
- `node --test tests/*.mjs`: PASS (288/288)
- `npm run sync:android`: PASS
- `git diff --check`: PASS

Regression tests added: 0.

## Remaining Blockers

- Java 17+ and Android SDK are required for Android and Firebase Emulator testing.
- A dedicated Firebase test project or emulator configuration is required.
- Live persistence, isolation, offline sync, and Android behavior remain unverified.

## Production Safety Status

No production data was modified. No accounts were created. No rules were changed. No deployment, commit, or push was performed.

## Final Release Readiness Status

NOT READY FOR RELEASE.

## Concrete Setup Guide for the Project Owner

### Required Software

1. Java 17 or newer (JDK). Install from the vendor of your choice and add it to PATH.
2. Android Studio with Android SDK (API 36), plus a device or emulator.
3. Node.js (already available) and npm.

### Required Project Configuration

1. Keep production Firebase configuration in `firebase-applet-config.json` unchanged.
2. For emulator testing, create a separate Firebase project or use the Emulator Suite with a demo project ID.
3. Do not point tests at the production project.

### Exact Terminal Commands

Install Firebase CLI locally if needed:

```
npm install -g firebase-tools
```

Start the Firebase Emulator Suite (Auth + Firestore):

```
firebase emulators:start --only auth,firestore
```

Run the web app against the emulator by ensuring the app uses emulator endpoints during development. The Firebase SDK supports `connectAuthEmulator` and `connectFirestoreEmulator` in development builds.

Run the web app:

```
npm run dev
```

Run automated tests:

```
npm run build
npm run lint
node --test tests/*.mjs
npm run sync:android
git diff --check
```

Build Android assets:

```
npm run build:android
```

Build the Android app in Android Studio:

```
./gradlew assembleDebug
```

### How to Test Two Sample Accounts

1. Start the Firebase Emulator.
2. Open the app in a browser.
3. Create Demo User A and Demo User B using the app's sign-in flow.
4. Sign in as Demo User A. Save profile, a place, a ride log, and preferences.
5. Refresh and reopen the app. Verify all data remains.
6. Log out. Sign in as Demo User B. Verify User A's data is not visible.
7. Save independent data for User B.
8. Switch back to User A. Verify both accounts retain their own data.
9. Delete only the temporary test accounts and their records after testing.

### How to Safely Test Persistence

- Use only the emulator or a dedicated test project.
- Never delete production collections.
- Verify stored records directly in the Emulator UI or Firestore console.
- Check that empty initial state does not overwrite cloud records.

### How to Return to Normal Development Configuration

- Stop the emulator with Ctrl+C.
- Restore any temporary emulator-only configuration changes.
- Run `npm run build`, `npm run lint`, and `node --test tests/*.mjs` to confirm the baseline.
- Do not commit emulator-only changes unless intended.
