# Phase 15.4 — Private Admin Dashboard

## Features Implemented

- Admin recognition based on verified Firebase Google Sign-In email match (`lemuelbenjamin.malate@gmail.com`). No typed-email grant.
- `isAdmin` flag exposed via AuthContext.
- Private `admin_dashboard` sub-screen with access denied for non-admins.
- MoreScreen shows an Admin Dashboard entry only when `isAdmin` is true.
- Admin dashboard with tabs: Overview, Content, Commuter, Places, Submissions, Announcements, Settings, Activity.
- Content management with drafts, edit, save, publish, unpublish, archive, delete, version history with revert, and saving/success/failure states.
- Activity history combining local admin actions and existing audit logs.
- Submissions review using existing `placeCorrections` with approve/decline.
- Places and municipalities overview for the six Marinduque municipalities.
- Commuter information overview with links to existing fare, driver, and weather panels.
- Privacy-safe: dashboard does not read private user profiles, saved places, ride logs, or individual locations.

## Files Changed

- `src/context/AuthContext.tsx`
- `src/types/moryon.ts`
- `src/context/MoryonContext.tsx`
- `src/App.tsx`
- `src/screens/MoreScreen.tsx`
- `src/screens/sub/AdminDashboardScreen.tsx` (new)
- `app/src/main/assets/www/*` (synced build output)
- `docs/phase-15-4-private-admin-dashboard.md` (new)

## Tests Actually Performed

- `npm run build`: PASS
- `npm run lint`: PASS
- `node --test tests/*.mjs`: PASS (288/288)
- `npm run sync:android`: PASS
- `git diff --check`: PASS

Live Firebase, Android build, real-device, and admin access verification: NOT VERIFIED (blocked by environment).

## Remaining Blockers

- Java and Android SDK are not installed; Android build and real-device verification blocked.
- Firebase Emulator / dedicated test project unavailable; live admin access and persistence verification blocked.
- Firestore rules for any future admin content collection not added; content is stored locally in this phase.

## Firebase Configuration Requiring Owner Action

- Confirm the admin Google account email is verified in Firebase Authentication.
- Optionally create an `/admins/{uid}` document if enforcing allowlist-based admin access in rules.
- Deploy updated rules only after review and owner approval.

## Production Data Protection Status

No production data was modified. No deployment, commit, or push was performed.

## Final Release Readiness Status

NOT READY FOR RELEASE until admin access and ordinary-user restrictions are verified in a working environment.
