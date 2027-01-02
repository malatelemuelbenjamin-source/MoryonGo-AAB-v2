import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readSrc = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");

const dashboard = await import("./.bundles/dashboardData.bundle.mjs");

const FIL = true;
const EN = false;

test("phase6: dashboard stats use real stored counts only and zero for empty accounts", () => {
  assert.deepEqual(
    dashboard.computeDashboardStats({
      savedPlaces: [{ id: "p1" }],
      rideLogs: [{ id: "r1" }, { id: "r2" }],
      favoriteMunicipalities: ["Boac", "Gasan"],
      recentDestinations: []
    }),
    { savedPlaces: 1, recordedRides: 2, favoriteMunicipalities: 2, recentDestinations: 0 }
  );

  assert.deepEqual(
    dashboard.computeDashboardStats({}),
    { savedPlaces: 0, recordedRides: 0, favoriteMunicipalities: 0, recentDestinations: 0 }
  );
  assert.deepEqual(
    dashboard.computeDashboardStats({ savedPlaces: null, rideLogs: null, favoriteMunicipalities: null, recentDestinations: null }),
    { savedPlaces: 0, recordedRides: 0, favoriteMunicipalities: 0, recentDestinations: 0 }
  );
});

test("phase6: saved-place preview stays in stored order and municipality is never invented", () => {
  const places = [
    { id: "p1", label: "Home", name: "Boac Poblacion", lat: 13.4, lng: 121.8 },
    { id: "p2", label: "Work", name: "Gasan Town Proper", lat: 13.3, lng: 121.8 },
    { id: "p3", label: "Custom", name: "Somewhere private", lat: 13.2, lng: 121.8 },
    { id: "p4", label: "Far", name: "Another place", lat: 13.1, lng: 121.8 }
  ];
  assert.deepEqual(
    dashboard.getSavedPlacePreview(places, 2).map((p) => p.id),
    ["p1", "p2"]
  );
  assert.equal(dashboard.deriveMunicipalityFromName("Boac Poblacion", ["Boac", "Gasan"]), "Boac");
  assert.equal(dashboard.deriveMunicipalityFromName("Somewhere private", ["Boac", "Gasan"]), null);
  assert.equal(dashboard.deriveMunicipalityFromName("", ["Boac"]), null);
});

test("phase6: ride-history preview uses real newest logs and exact fare labels", () => {
  const logs = [
    { id: "old", startedAtMs: 1000, originName: "A", destinationName: "B", vehicleType: "jeepney", farePhp: 12.5, notes: "note" },
    { id: "new", startedAtMs: 2000, originName: "X", destinationName: "Y", vehicleType: "tricycle", farePhp: null, notes: "" }
  ];
  assert.deepEqual(
    dashboard.getRideHistoryPreview(logs, 1).map((l) => l.id),
    ["new"]
  );
  assert.equal(dashboard.getRideFareLabel(12.5, EN), "Fare: ₱12.50");
  assert.equal(dashboard.getRideFareLabel(null, EN), null);
  assert.match(dashboard.formatRideDateTime(2000, EN), /1970/);
  assert.equal(dashboard.formatRideDateTime(NaN, EN), "");
});

test("phase6: preference summary exposes all eight real preferences and no defaults for missing data", () => {
  const rows = dashboard.getPreferenceSummaryRows(
    {
      themeMode: "dark",
      language: "fil",
      fareType: "discounted",
      routePreference: "cheapest",
      mapStyle: "satellite",
      favoriteMunicipalities: ["Boac"],
      gpsBatteryProfile: "battery_saver"
    },
    FIL
  );
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((r) => r.key), [
    "preferredMode",
    "fareType",
    "routePreference",
    "mapStyle",
    "favoriteMunicipalities",
    "gpsBatteryProfile",
    "language",
    "themeMode"
  ]);
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  assert.equal(byKey.fareType, "Diskwento (Student / Senior / PWD)");
  assert.equal(byKey.mapStyle, "Satellite");
  assert.equal(byKey.favoriteMunicipalities, "Boac");
  assert.equal(byKey.language, "Filipino");
  assert.equal(byKey.themeMode, "Dark");

  const emptyRows = dashboard.getPreferenceSummaryRows(null, EN);
  assert.equal(emptyRows.length, 8);
  assert.equal(emptyRows.find((r) => r.key === "favoriteMunicipalities").value, "None selected yet");
  assert.equal(emptyRows.find((r) => r.key === "preferredMode").value, "All modes");
});

test("phase6: AuthModal renders the new professional dashboard and keeps legacy testids", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  const overview = readSrc("src/components/dashboard/DashboardOverview.tsx");
  assert.match(modal, /data-testid="auth_account_dashboard"/);
  assert.match(modal, /className="dash-root stack-12" data-testid="auth_account_dashboard"/);
  assert.match(modal, /data-testid="dashboard_profile_header"/);
  assert.match(overview, /data-testid="dashboard_stats_grid"/);
  assert.match(modal, /data-testid="dashboard_sync_section"/);
  assert.match(overview, /data-testid="dashboard_saved_places_preview"/);
  assert.match(overview, /data-testid="dashboard_ride_history_preview"/);
  assert.match(overview, /data-testid="dashboard_preferences_preview"/);
  assert.ok(overview.includes("dashboard_quick_"));
  assert.match(modal, /data-testid="auth_email_verified_status"/);
  assert.match(modal, /data-testid="auth_google_connection_status"/);
  assert.match(modal, /data-testid="auth_account_created_date"/);
  assert.match(modal, /data-testid="auth_home_summary"/);
  assert.match(modal, /data-testid="auth_account_sync_status"/);
  assert.match(modal, /data-testid="auth_last_successful_sync"/);
  assert.match(modal, /data-testid="auth_edit_profile_btn"/);
  assert.match(modal, /data-testid="auth_dashboard_signout_btn"/);
  assert.match(modal, /data-testid="auth_profile_avatar"/);
  assert.match(modal, /data-testid="auth_signin_required"/);
  assert.match(modal, /data-testid="auth_google_signin_btn"/);
  assert.equal(modal.includes("Continue as Guest"), false);
  assert.equal(modal.includes("data-testid=\"auth_guest_dashboard\""), false);
  assert.match(modal, /All changes synchronized\./);
  assert.match(modal, /Changes saved locally\. Waiting for connection\./);
});

test("phase6: dashboard components and persistence protections are wired", () => {
  const overview = readSrc("src/components/dashboard/DashboardOverview.tsx");
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(overview, /getPreferenceSummaryRows/);
  assert.match(overview, /getRideHistoryPreview/);
  assert.match(overview, /getSavedPlacePreview/);
  assert.match(overview, /deriveMunicipalityFromName/);
  assert.ok(modal.includes("ref={profileFormRef}"));
  assert.ok(modal.includes("ref={accountInfoRef}"));
  assert.ok(modal.includes("ref={syncSectionRef}"));
  assert.ok(modal.includes('SavedDataSyncBanner context="preferences"'));
  assert.equal(modal.includes("updateDoc("), false);
  assert.equal(modal.includes("setDoc("), false);
  assert.equal(modal.includes("localStorage.clear"), false);
});

test("phase6: signed-in dashboard keeps synchronization status visible", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /SavedDataSyncBanner context=\"preferences\"/);
  assert.match(modal, /dashboardSyncLabel/);
  assert.match(modal, /resolveSavedDataSyncState/);
  assert.match(modal, /offlineNow/);
});