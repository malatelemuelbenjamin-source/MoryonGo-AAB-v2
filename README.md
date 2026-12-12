# MoryonGo — Marinduque Jeepney, Tricycle & Ferry Navigation (React + TypeScript + Vite)

MoryonGo is a commuter navigation web application built for Marinduque across all 6 municipalities (Boac, Mogpog, Santa Cruz, Torrijos, Buenavista, Gasan) and 218 PSGC barangays.

## Core Features

- **Interactive Marinduque Island Map (`src/components/map/MarinduqueMapCanvas.tsx`)**:
  - Four map base styles: Street Map (Esri), Satellite (Esri World Imagery + labels toggle), Night Mode (CARTO), and lightweight Island Vector fallback (`parchment`).
  - Toggleable OpenStreetMap environmental & civic overlays (parks, beaches, rivers, municipality boundaries, barangay boundaries, roads, anonymous residential footprints, commercial footprints, and 10 public place categories).
  - 3D Buildings extrusion & interactive 360° Building Viewer (`Building3DViewerModal.tsx`).
  - Tap-on-map pin picker, nearby stops discovery, Marinduque weather lookup, multi-stop journey planner, and turn-by-turn navigation bar.
- **Strict Transit & Transparent Fare Rules**:
  - Modes strictly limited to **Jeepney**, **Tricycle**, and **Ferry** (plus walking legs).
  - Commuter fare view is read-only and displays `"Ask driver"` unless a registered operator has published an official rate in the Driver Portal.
  - Automatic 20% discount calculation for Student / Senior / PWD commuters.
- **Live GPS Meter & Real-Time Monitoring Dashboard**:
  - Foreground browser GPS fare meter (`LiveMeterSetupModal.tsx`, `LiveGpsTrackerEngine` logic in `MoryonContext.tsx`) with adaptive sampling intervals, checkpoint recovery, and session sharing scopes (`Private Only`, `Authorized Monitors`, `Community Live`).
  - Live Monitoring Dashboard (`LiveDashboardScreen.tsx`) with role switcher, live canvas island map, session details inspector, 30-day journey history replay, admin routes/terminals manager, Places QA & correction approvals, and audit trail.
- **Routes, Community, Saved & SANI Assistant**:
  - Route explorer (`RoutesScreen.tsx`), Community board with threads & replies (`CommunityScreen.tsx`), Saved places/routes/trips/recents (`SavedScreen.tsx`), Offline map region tile caching via Cache API (`OfflineMapsScreen.tsx`), Driver Portal (`DriverPortalScreen.tsx`), Fare Guide (`FareGuideScreen.tsx`), and bilingual SANI commuter assistant (`SaniScreen`).

## Persistence & Platform Notes

- State, preferences, driver profiles, published fares, saved places/trips, place corrections, audit logs, and GPS tracking history persist in browser `localStorage` and Cache API (`moryongo-offline-tiles-v1`).
- Web browsers restrict background GPS collection when tabs are minimized or locked; live GPS tracking runs while the application tab is active.

## Development

```bash
npm install
npm run dev           # Starts Vite dev server on http://0.0.0.0:3000
npm run build         # Type-checks with tsc -b and builds with Vite
npm run build:android # Builds web assets and syncs them into app/src/main/assets/www/
npm run lint          # Runs ESLint on src/
```

## Android APK & Google Play Console AAB (`moryonGoPh.app` v2.7 (6))

The Android wrapper (`app/`) bundles the built web app from `app/src/main/assets/www/` (`versionCode = 6`, `versionName = "2.7"`, `minSdk = 26`, `targetSdk = 36`, `compileSdk = 36`).

- **Direct Phone Download (GitHub Releases):** Pushing to `main` triggers GitHub Actions to build and publish `MoryonGo-v2.7.apk` and `MoryonGo-v2.7.aab`:
  - Latest Release page: `https://github.com/malatelemuelbenjamin-source/MoryonGo-AAB-v2/releases/latest`
  - Direct APK download: `https://github.com/malatelemuelbenjamin-source/MoryonGo-AAB-v2/releases/latest/download/MoryonGo-v2.7.apk`
  - Direct AAB download: `https://github.com/malatelemuelbenjamin-source/MoryonGo-AAB-v2/releases/latest/download/MoryonGo-v2.7.aab`
- **Importing into Android Studio for Google Play Console:**
  1. Run `npm run build:android` first if you edited any web code so `app/src/main/assets/www/` is synced.
  2. Open the project root in Android Studio (`AGP 9.1.1` / `Gradle 9.3.1` / `JDK 17+`) and let Gradle Sync finish.
  3. Choose **Build > Generate Signed App Bundle / APK... > Android App Bundle** (`.aab`) using your Play Upload Keystore (or copy `keystore.properties.example` to `keystore.properties`).
  4. Upload the signed `.aab` in Google Play Console, then copy both your **Upload key SHA-1** and Google Play's **App signing key certificate SHA-1** into Firebase Console (`gen-lang-client-0478259006` -> Android app `moryonGoPh.app`) so native Credential Manager Google Sign-In works seamlessly in Play Store installs.

