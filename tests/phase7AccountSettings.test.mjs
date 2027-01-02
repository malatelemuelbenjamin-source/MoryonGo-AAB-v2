import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readSrc = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");

test("phase7: AuthModal exposes organized account settings sections", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  for (const id of [
    "auth_account_settings",
    "auth_personal_information_section",
    "auth_connected_account_section",
    "auth_commuter_preferences_section",
    "auth_saved_commuter_data_section",
    "auth_data_management_section",
    "auth_sync_center",
    "auth_privacy_section",
    "auth_account_deletion_section"
  ]) {
    assert.match(modal, new RegExp(`data-testid="${id}"`));
  }
});

test("phase7: reset preferences requires confirmation and preserves protected data", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /data-testid="auth_reset_preferences_btn"/);
  assert.match(modal, /data-testid="auth_reset_preferences_confirm"/);
  assert.match(modal, /data-testid="auth_reset_preferences_confirm_btn"/);
  assert.match(modal, /data-testid="auth_reset_preferences_cancel_btn"/);
  assert.match(modal, /Profile, saved places, rides, routes, trips, and pending sync are preserved/);
  assert.match(modal, /handleResetPreferences/);
});

test("phase7: destructive data actions require explicit confirmation", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /data-testid="auth_delete_saved_place_btn"/);
  assert.match(modal, /data-testid="auth_confirm_delete_saved_place_btn"/);
  assert.match(modal, /data-testid="auth_clear_ride_history_btn"/);
  assert.match(modal, /data-testid="auth_clear_ride_history_confirm"/);
  assert.match(modal, /data-testid="auth_clear_ride_history_confirm_btn"/);
  assert.match(modal, /data-testid="auth_delete_ride_btn"/);
  assert.match(modal, /data-testid="auth_confirm_delete_ride_btn"/);
  assert.match(modal, /data-testid="auth_edit_ride_btn"/);
  assert.match(modal, /data-testid="auth_save_ride_edit_btn"/);
  assert.match(modal, /data-testid="auth_clear_recent_destinations_btn"/);
  assert.match(modal, /data-testid="auth_clear_recent_destinations_confirm_btn"/);
  assert.match(modal, /data-testid="auth_remove_saved_route_btn"/);
  assert.match(modal, /data-testid="auth_confirm_remove_saved_route_btn"/);
  assert.match(modal, /data-testid="auth_delete_saved_trip_btn"/);
  assert.match(modal, /data-testid="auth_confirm_delete_saved_trip_btn"/);
});

test("phase7: sync center exposes retry and privacy/deletion safeguards", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  assert.match(modal, /data-testid="auth_retry_sync_btn"/);
  assert.match(modal, /data-testid="auth_sync_connection_status"/);
  assert.match(modal, /data-testid="auth_sync_pending_changes"/);
  assert.match(modal, /data-testid="auth_sync_last_sync_time"/);
  assert.match(modal, /data-testid="auth_privacy_stored_data"/);
  assert.match(modal, /data-testid="auth_account_deletion_plan"/);
  assert.match(modal, /data-testid="auth_account_deletion_unavailable_btn"/);
});

test("phase7: guest mode is removed and sign-in is required", () => {
  const modal = readSrc("src/components/modals/AuthModal.tsx");
  const app = readSrc("src/App.tsx");
  const authScreen = readSrc("src/components/AuthScreen.tsx");
  assert.match(modal, /data-testid="auth_signin_required"/);
  assert.equal(modal.includes("data-testid=\"auth_guest_account_settings\""), false);
  assert.equal(modal.includes("Continue as Guest"), false);
  assert.match(app, /data-testid="auth_gate"/);
  assert.match(app, /data-auth-state="signed_out"/);
  assert.match(authScreen, /Guest mode is no longer available\./);
});

test("phase7: first screen offers secure Sign In and Sign Up forms", () => {
  const app = readSrc("src/App.tsx");
  const screen = readSrc("src/components/AuthScreen.tsx");
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(app, /<AuthScreen fil=\{fil\} \/>/);
  assert.match(app, /<EmailVerificationScreen fil=\{fil\} email=\{user\.email \|\| ""\} \/>/);
  for (const id of [
    "auth_signin_tab",
    "auth_signup_tab",
    "auth_email_input",
    "auth_password_input",
    "auth_confirm_password_input",
    "auth_display_name_input",
    "auth_form_submit",
    "auth_forgot_password_btn",
    "auth_password_strength",
    "auth_rule_length",
    "auth_rule_mixed",
    "auth_rule_match",
    "auth_verify_screen"
  ]) {
    assert.match(screen, new RegExp(`data-testid="${id}"`));
  }
  // Real Firebase email/password auth, verification and reset; no client-side admin bypass.
  assert.match(auth, /signInWithEmailAndPassword\(auth,/);
  assert.match(auth, /createUserWithEmailAndPassword\(auth,/);
  assert.match(auth, /sendEmailVerification\(/);
  assert.match(auth, /sendPasswordResetEmail\(auth,/);
  assert.match(auth, /const needsEmailVerification = !!user && !user\.emailVerified && !isGoogleAuthUser;/);
  // Passwords are never stored by app code.
  assert.equal(auth.includes("localStorage.setItem(") && /password/i.test(auth), false);
});

test("phase7: sign-in session is saved and verification refreshes the token", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  const firebase = readSrc("src/firebase.ts");
  // Session persistence keeps users signed in after refresh or reopen.
  assert.match(firebase, /setPersistence\(auth, browserLocalPersistence\)/);
  // After email verification, refresh the ID token so Firestore rules see email_verified.
  const refreshBlock = auth.slice(
    auth.indexOf("const refreshEmailVerification"),
    auth.indexOf("const sendPasswordReset")
  );
  assert.ok(refreshBlock.indexOf("await refreshed.getIdToken(true)") > -1);
  assert.ok(
    refreshBlock.indexOf("await refreshed.getIdToken(true)") <
      refreshBlock.indexOf("setUser(refreshed)")
  );
  // Initial sync and auto-save effects must re-run when email verification flips to true.
  assert.ok(auth.includes("user?.emailVerified"));
  assert.match(auth, /user\?\.emailVerified,\s*isGoogleAuthUser/);
});
