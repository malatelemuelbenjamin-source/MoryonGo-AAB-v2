# Phase 15.11 — Real Admin Login and Dashboard Debugging

## Confirmed Root Cause

- The client recognized admin accounts only by a hard-coded email check that did not handle provider data or whitespace.
- Firestore rules required `email_verified == true` for admin access, which blocked Google accounts whose verification state was not immediately available in the token.

## Actual Bugs Reproduced

- Static review reproduced admin recognition failure when `user.email` was blank but provider data contained the authorized email.
- Static review reproduced admin access failure for Google accounts when `email_verified` was not true.

## Bugs Fixed

- Client admin recognition now resolves the email from `user.email` or provider data, trims it, and compares it against both authorized emails.
- Client admin recognition now accepts a Google provider account even if `emailVerified` is not immediately true.
- Firestore admin authorization now accepts a Google sign-in provider for the two authorized admin emails.
- Profile loading still requires a verified email for cloud synchronization.

## Files Modified

- `src/context/AuthContext.tsx`
- `firestore.rules`

## Admin Login Verification

- NOT VERIFIED live. The web app loaded locally, but no live Firebase admin login was performed.

## Admin Dashboard Verification

- Dashboard route and access guard remain intact.
- Dashboard visibility uses the updated admin recognition logic.
- Live dashboard access remains NOT VERIFIED.

## Account Persistence Verification

- Existing profile sync and local backup logic remain intact.
- Live persistence remains NOT VERIFIED.

## Remaining Blockers

- Live Firebase login requires an interactive browser session and admin credentials.
- Android build and device testing require Java and the Android SDK.

## Manual Testing Instructions

1. Start the web app.
2. Sign in with `lemuelbenjamin.malate@gmail.com` or `malate.lemuelbenjamin@marsu.edu.ph`.
3. Confirm the Admin Dashboard card appears in More.
4. Open the Admin Dashboard and check each section.
5. Refresh the browser and confirm the admin card remains.
6. Sign out, sign in again, and confirm admin access remains.
7. Sign in with a non-admin account and confirm the admin card is absent.
