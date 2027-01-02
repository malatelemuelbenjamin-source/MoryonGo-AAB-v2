import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Pure helper bundle prepared with the project's esbuild (see docs/phase-03-profile-enhancement.md).
const form = await import("./.bundles/profileFormValidation.bundle.mjs");

const baseDraft = {
  displayName: "Maria Peña",
  discountType: "regular",
  homeMunicipality: "Boac",
  homeBarangay: "Laylay",
  homeLat: 13.35,
  homeLng: 121.84
};

test("display name validation trims, supports Unicode, and rejects empty or too-long names", () => {
  const trimmed = form.validateDisplayName("   Maria   Peña   ");
  assert.equal(trimmed.ok, true);
  assert.equal(trimmed.value, "Maria Peña");

  const withTabs = form.validateDisplayName("\tJosé\tDela Cruz\n");
  assert.equal(withTabs.ok, true);
  assert.equal(withTabs.value, "José Dela Cruz");

  const control = form.validateDisplayName("Juan\u0000Dela\u0007Cruz");
  assert.equal(control.ok, true);
  assert.equal(control.value.includes("\u0000"), false);
  assert.equal(control.value.includes("\u0007"), false);

  const empty = form.validateDisplayName("   ");
  assert.equal(empty.ok, false);
  assert.equal(empty.errorEn, "Display name is required.");
  assert.ok(empty.errorFil.length > 0);

  const tooLong = form.validateDisplayName("A".repeat(101));
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.errorEn, /100/);

  const maxLength = form.validateDisplayName("A".repeat(100));
  assert.equal(maxLength.ok, true);

  const punctuationOnly = form.validateDisplayName("---");
  assert.equal(punctuationOnly.ok, false);

  // Unicode normalization keeps composed characters consistent.
  const decomposed = form.validateDisplayName("Pen\u0303a");
  assert.equal(decomposed.ok, true);
  assert.equal(decomposed.value, "Peña");
});

test("location validation accepts empty or matching barangay and rejects a mismatched pair", () => {
  const list = ["Laylay", "Cawit", "Bambang"];
  assert.equal(form.validateLocationPair("Boac", "", list).ok, true);
  assert.equal(form.validateLocationPair("Boac", "Laylay", list).ok, true);
  const bad = form.validateLocationPair("Boac", "Bambang", ["Laylay"]);
  assert.equal(bad.ok, false);
  assert.match(bad.errorEn, /Boac/);
  assert.ok(bad.errorFil.length > 0);
});

test("profile form loading builds a normalized draft from the authenticated profile", () => {
  const draft = form.buildProfileFormDraft({
    displayName: "  Juan   Dela Cruz ",
    discountType: "student",
    homeMunicipality: "Gasan",
    homeBarangay: "  Bahi ",
    homeLat: 13.32,
    homeLng: 121.9
  });
  assert.deepEqual(draft, {
    displayName: "Juan Dela Cruz",
    discountType: "student",
    homeMunicipality: "Gasan",
    homeBarangay: "Bahi",
    homeLat: 13.32,
    homeLng: 121.9
  });

  const nullProfile = form.buildProfileFormDraft({
    displayName: "Guest Save",
    discountType: "regular",
    homeMunicipality: "Boac",
    homeBarangay: null,
    homeLat: null,
    homeLng: null
  });
  assert.equal(nullProfile.homeBarangay, "");
  assert.equal(nullProfile.homeLat, null);
  assert.equal(nullProfile.homeLng, null);
});

test("unsaved change detection and cancel restore behavior", () => {
  const baseline = form.buildProfileFormDraft(baseDraft);
  assert.equal(form.hasProfileFormChanges(baseline, baseline), false);
  // Whitespace-only edit is not treated as a change.
  assert.equal(
    form.hasProfileFormChanges({ ...baseline, displayName: "  Maria   Peña " }, baseline),
    false
  );
  assert.equal(form.hasProfileFormChanges({ ...baseline, displayName: "Maria Cruz" }, baseline), true);
  assert.equal(form.hasProfileFormChanges({ ...baseline, discountType: "senior" }, baseline), true);
  assert.equal(form.hasProfileFormChanges({ ...baseline, homeMunicipality: "Gasan" }, baseline), true);
  assert.equal(form.hasProfileFormChanges({ ...baseline, homeBarangay: "" }, baseline), true);
  assert.equal(form.hasProfileFormChanges({ ...baseline, homeLat: null, homeLng: null }, baseline), true);

  // Cancel editing restores the baseline draft, which is clean against itself.
  const cancelled = form.buildProfileFormDraft({
    displayName: baseline.displayName,
    discountType: baseline.discountType,
    homeMunicipality: baseline.homeMunicipality,
    homeBarangay: baseline.homeBarangay,
    homeLat: baseline.homeLat,
    homeLng: baseline.homeLng
  });
  assert.equal(form.hasProfileFormChanges(cancelled, baseline), false);
});

test("profile editing sends only explicitly changed fields and preserves other fields", () => {
  const baseline = form.buildProfileFormDraft(baseDraft);

  // Display name only.
  const namePatch = form.buildProfileUpdatePatch(
    { ...baseline, displayName: "  Maria   Cruz " },
    baseline
  );
  assert.deepEqual(namePatch, { displayName: "Maria Cruz" });

  // Discount only.
  assert.deepEqual(
    form.buildProfileUpdatePatch({ ...baseline, discountType: "student" }, baseline),
    { discountType: "student" }
  );

  // Municipality + barangay change.
  assert.deepEqual(
    form.buildProfileUpdatePatch(
      { ...baseline, homeMunicipality: "Gasan", homeBarangay: "Bahi" },
      baseline
    ),
    { homeMunicipality: "Gasan", homeBarangay: "Bahi" }
  );

  // Clearing the barangay sends null, not an empty string.
  assert.deepEqual(
    form.buildProfileUpdatePatch({ ...baseline, homeBarangay: "" }, baseline),
    { homeBarangay: null }
  );

  // No changes at all: empty patch, so nothing is written.
  assert.deepEqual(form.buildProfileUpdatePatch(baseline, baseline), {});

  // Clearing the starting point sends explicit null coordinates.
  assert.deepEqual(
    form.buildProfileUpdatePatch({ ...baseline, homeLat: null, homeLng: null }, baseline),
    { homeLat: null, homeLng: null }
  );
});

test("starting point resolution handles GPS, clear, location change fallback, and unchanged", () => {
  const center = { lat: 13.45, lng: 121.83 };
  const barangay = { lat: 13.4, lng: 121.8 };

  // Explicit clear wins even when location changed.
  assert.equal(
    form.resolveEffectiveStartingPoint({
      gpsCoords: { lat: 13.3, lng: 121.7 },
      gpsCleared: true,
      locationChanged: true,
      baselineHomeLat: 13.35,
      baselineHomeLng: 121.84,
      barangayCoords: barangay,
      municipalityCenter: center
    }),
    null
  );

  // Fresh GPS capture is used.
  assert.deepEqual(
    form.resolveEffectiveStartingPoint({
      gpsCoords: { lat: 13.3, lng: 121.7 },
      gpsCleared: false,
      locationChanged: false,
      baselineHomeLat: 13.35,
      baselineHomeLng: 121.84,
      barangayCoords: barangay,
      municipalityCenter: center
    }),
    { lat: 13.3, lng: 121.7 }
  );

  // Location changed without a barangay: town center fallback (existing behavior).
  assert.deepEqual(
    form.resolveEffectiveStartingPoint({
      gpsCoords: null,
      gpsCleared: false,
      locationChanged: true,
      baselineHomeLat: 13.35,
      baselineHomeLng: 121.84,
      barangayCoords: null,
      municipalityCenter: center
    }),
    center
  );

  // Location changed with barangay: barangay coordinates.
  assert.deepEqual(
    form.resolveEffectiveStartingPoint({
      gpsCoords: null,
      gpsCleared: false,
      locationChanged: true,
      baselineHomeLat: 13.35,
      baselineHomeLng: 121.84,
      barangayCoords: barangay,
      municipalityCenter: center
    }),
    barangay
  );

  // Display-name-only edit keeps the existing saved starting point (including an empty one).
  assert.deepEqual(
    form.resolveEffectiveStartingPoint({
      gpsCoords: null,
      gpsCleared: false,
      locationChanged: false,
      baselineHomeLat: 13.35,
      baselineHomeLng: 121.84,
      barangayCoords: null,
      municipalityCenter: center
    }),
    { lat: 13.35, lng: 121.84 }
  );
  assert.equal(
    form.resolveEffectiveStartingPoint({
      gpsCoords: null,
      gpsCleared: false,
      locationChanged: false,
      baselineHomeLat: null,
      baselineHomeLng: null,
      barangayCoords: null,
      municipalityCenter: center
    }),
    null
  );
});

test("GPS permission denied, unavailable, and timeout produce distinct user messages", () => {
  assert.equal(form.classifyGeolocationError(1), "denied");
  assert.equal(form.classifyGeolocationError(2), "unavailable");
  assert.equal(form.classifyGeolocationError(3), "timeout");
  assert.equal(form.classifyGeolocationError(undefined), "unknown");
  assert.equal(form.classifyGeolocationError(99), "unknown");

  for (const kind of ["denied", "unavailable", "timeout", "unknown"]) {
    const en = form.getGpsErrorMessage(kind, false);
    const fil = form.getGpsErrorMessage(kind, true);
    assert.ok(en.length > 10);
    assert.ok(fil.length > 10);
  }
  assert.match(form.getGpsErrorMessage("denied", false), /permission/i);
  assert.match(form.getGpsErrorMessage("timeout", false), /too long/i);
  assert.match(form.getGpsErrorMessage("unavailable", false), /not available/i);
});

test("avatar upload validation rejects unsupported formats and oversized files", async () => {
  const avatar = await import("./.bundles/avatarUpload.bundle.mjs");
  const svg = avatar.validateAvatarFile({ type: "image/svg+xml", size: 100, name: "x.svg" });
  assert.equal(svg.ok, false);
  assert.match(svg.errorEn, /JPG, PNG, or WebP/);
  const html = avatar.validateAvatarFile({ type: "text/html", size: 100, name: "x.html" });
  assert.equal(html.ok, false);
  const empty = avatar.validateAvatarFile({ type: "image/png", size: 0, name: "x.png" });
  assert.equal(empty.ok, false);
  const huge = avatar.validateAvatarFile({ type: "image/png", size: 11 * 1024 * 1024, name: "x.png" });
  assert.equal(huge.ok, false);
  assert.match(huge.errorEn, /10 MB/);
  assert.equal(avatar.validateAvatarFile({ type: "image/png", size: 1024, name: "x.png" }).ok, true);
});

test("AuthModal photo flow uses preview, confirmation, progress, and preserves the existing photo", () => {
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  // Preview state and confirm/cancel actions exist.
  assert.match(modal, /pendingAvatarPreview/);
  assert.match(modal, /auth_avatar_preview/);
  assert.match(modal, /auth_avatar_confirm_btn/);
  assert.match(modal, /auth_avatar_cancel_preview_btn/);
  assert.match(modal, /handleConfirmAvatarPreview/);
  // Selecting a file no longer uploads immediately; only the confirm handler calls updateProfileSettings.
  const fileHandler = modal.slice(
    modal.indexOf("const handleAvatarFileChange"),
    modal.indexOf("const handleConfirmAvatarPreview")
  );
  assert.equal(fileHandler.includes("updateProfileSettings"), false);
  const confirmHandler = modal.slice(
    modal.indexOf("const handleConfirmAvatarPreview"),
    modal.indexOf("const handleCancelAvatarPreview")
  );
  assert.match(confirmHandler, /updateProfileSettings\(\{ avatarDataUrl: pendingAvatarPreview \}\)/);
  assert.match(confirmHandler, /current photo is preserved/i);
  // Duplicate uploads blocked while busy/saving.
  assert.match(fileHandler, /if \(avatarBusy \|\| isSavingProfile \|\| isSyncing\) return;/);
  assert.match(modal, /if \(avatarBusy \|\| isSavingProfile \|\| isSyncing\) return;\n    setAvatarError/);
  // Progress bar exists.
  assert.match(modal, /data-testid="auth_avatar_progress"/);
  assert.match(modal, /role="progressbar"/);
  // Removal requires an inline confirmation step.
  assert.match(modal, /avatarRemoveConfirm/);
  assert.match(modal, /data-testid="auth_avatar_remove_confirm"/);
  assert.match(modal, /data-testid="auth_confirm_remove_avatar_btn"/);
  assert.match(modal, /data-testid="auth_cancel_remove_avatar_btn"/);
  const removeBtn = modal.slice(
    modal.indexOf('data-testid="auth_remove_avatar_btn"'),
    modal.indexOf('data-testid="auth_remove_avatar_btn"') + 400
  );
  assert.match(removeBtn, /onClick=\{handleRequestRemoveAvatar\}/);
  assert.equal(removeBtn.includes("handleRemoveCustomAvatar"), false);
});

test("AuthModal GPS flow requests permission only on tap and maps errors", () => {
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  // Only one geolocation call, inside the button handler (never on mount/load).
  assert.equal(modal.split("getCurrentPosition(").length - 1, 1);
  assert.match(modal, /data-testid="auth_gps_explainer"/);
  assert.match(modal, /data-testid="auth_use_gps_btn"[\s\S]*?onClick=\{handleUseCurrentGps\}/);
  assert.match(modal, /classifyGeolocationError\(err\?\.code\)/);
  assert.match(modal, /getGpsErrorMessage\(/);
  assert.match(modal, /data-testid="auth_clear_gps_btn"/);
  assert.match(modal, /handleClearStartingPoint/);
  assert.match(modal, /data-testid="auth_gps_status"/);
  // GPS timeout option remains configured.
  assert.match(modal, /timeout: 10000/);
});

test("AuthModal location selects filter barangays, clear invalid values, and validate pairing", () => {
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  assert.match(modal, /filter\(\(b\) => b\.municipality === homeMuni\)/);
  assert.match(modal, /data-testid="auth_home_municipality_select"/);
  assert.match(modal, /const nextNames = allBarangays\s*\n\s*\.filter\(\(b\) => b\.municipality === nextMuni\)/);
  assert.match(modal, /setHomeBarangay\(homeBarangay && nextNames\.includes\(homeBarangay\) \? homeBarangay : ""\)/);
  assert.match(modal, /validateLocationPair\(/);
  assert.match(modal, /data-testid="auth_location_error"/);
  assert.match(modal, /aria-invalid=\{!locationValidation\.ok\}/);
});

test("AuthModal form sections, dirty state, cancel, close warning, and validation are wired", () => {
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  assert.match(modal, /data-testid="auth_section_profile"/);
  assert.match(modal, /data-testid="auth_section_commuter"/);
  assert.match(modal, /data-testid="auth_section_account"/);
  assert.match(modal, /PROFILE INFORMATION/);
  assert.match(modal, /COMMUTER INFORMATION/);
  assert.match(modal, /ACCOUNT INFORMATION/);
  // Read-only authenticated email; provider/status from the real account.
  assert.match(modal, /data-testid="auth_readonly_email"[\s\S]*?readOnly/);
  assert.match(modal, /data-testid="auth_account_provider"/);
  assert.match(modal, /data-testid="auth_account_status"/);
  assert.match(modal, /user\?\.providerData/);
  // Save disabled when unchanged, invalid, or saving.
  assert.match(
    modal,
    /data-testid="auth_save_profile_btn"[\s\S]*?disabled=\{isSaving \|\| avatarBusy \|\| gpsBusy \|\| !nameValidation\.ok \|\| !locationValidation\.ok \|\| !hasUnsavedChanges\}/
  );
  // Cancel action + close warning.
  assert.match(modal, /data-testid="auth_profile_cancel_btn"/);
  assert.match(modal, /handleCancelEdit/);
  assert.match(modal, /data-testid="auth_discard_confirm"/);
  assert.match(modal, /data-testid="auth_discard_close_btn"/);
  assert.match(modal, /data-testid="auth_keep_editing_btn"/);
  assert.match(modal, /if \(user && hasUnsavedChanges\) \{\s*\n\s*setCloseConfirmOpen\(true\);/);
  // Field validation errors and required-fields message.
  assert.match(modal, /data-testid="auth_display_name_error"/);
  assert.match(modal, /Please complete the required fields\./);
  // Account switch / sign-out resets draft state when UID changes.
  assert.match(modal, /const uidChanged = hydratedUidRef\.current !== profile\.uid;/);
  assert.match(modal, /setPendingAvatarPreview\(null\)/);
  assert.match(modal, /setGpsCleared\(false\)/);
});

test("AuthModal save flow sends only changed fields through the Phase 2 pipeline", () => {
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  const saveHandler = modal.slice(
    modal.indexOf("const handleSaveProfile"),
    modal.indexOf("const avatarDisplaySrc")
  );
  assert.match(saveHandler, /buildProfileUpdatePatch\(effectiveDraft, savedBaseline\)/);
  assert.match(saveHandler, /if \(Object\.keys\(patch\)\.length === 0\)/);
  assert.match(saveHandler, /await updateProfileSettings\(patch\)/);
  // Accurate results: success/pending update baseline; failure keeps the draft for retry.
  assert.match(saveHandler, /result === "synced" \|\| result === "pending"/);
  assert.match(saveHandler, /setSavedBaseline\(effectiveDraft\)/);
  assert.match(saveHandler, /result === "error" \|\| result === "unauthenticated"/);
  assert.match(saveHandler, /Unable to sync\. Please try again\./);
  // No direct Firestore writes or full document replacement from the form.
  assert.equal(modal.includes("updateDoc("), false);
  assert.equal(modal.includes("setDoc("), false);
  assert.equal(modal.includes("email:"), false);
  // Sign-in is required; guest mode has been removed.
  assert.match(modal, /data-testid="auth_google_signin_btn"/);
  assert.match(modal, /data-testid="auth_signin_required"/);
  assert.equal(modal.includes("Continue as Guest"), false);
});

test("profile form helper does not duplicate location data or introduce schema fields", () => {
  const helper = fs.readFileSync("src/utils/profileFormValidation.ts", "utf8");
  const modal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  // Reuses existing MUNI_CENTERS and allBarangays datasets.
  assert.match(modal, /MUNI_CENTERS/);
  assert.match(modal, /allBarangays/);
  assert.equal(helper.includes("marinduque"), false);
  assert.equal(helper.includes("homeEmail"), false);
  assert.equal(helper.includes("password"), false);
});
