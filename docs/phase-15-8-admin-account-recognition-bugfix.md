# Phase 15.8 — Admin Account Recognition Bug Fix

## Root Cause Identified

- Client-side admin recognition checked only `lemuelbenjamin.malate@gmail.com`.
- Firestore rules also authorized `malate.lemuelbenjamin@marsu.edu.ph`.
- The two lists were inconsistent, so an administrator using the second authorized email was not recognized by the app.
- The loaded user profile role was always normalized from stored data and never promoted to `admin` for an authorized administrator email.

## Files Modified

- `src/context/AuthContext.tsx`
- `docs/phase-15-8-admin-account-recognition-bugfix.md`

## Bugs Fixed

- Aligned client-side admin email recognition with Firestore rules.
- Promoted the in-memory user profile role to `admin` for authorized administrator emails.
- Preserved ordinary users as `commuter`.

## Admin Recognition Status

- Code-level recognition now covers both authorized admin emails.
- Live login verification was not performed in this environment.

## Admin Dashboard Status

- Existing dashboard remains available through `isAdmin`.
- Live dashboard access was not verified in this environment.

## Actual Test Results

- `npm run build`: PASS
- `npm run lint`: PASS
- `node --test tests/*.mjs`: 288 pass, 0 fail
- `npm run sync:android`: PASS
- `git diff --check`: PASS

## Remaining Issues

- Live Firebase admin login and role recognition.
- Live Admin Dashboard access.
- Android build and real-device verification.

## Tests Requiring Manual Verification

- Administrator login with each authorized Google account.
- Ordinary user login remains non-admin.
- Refresh, close, reopen, and session restoration.
- Admin Dashboard sections: content, places, submissions, announcements, settings, audit logs.
