import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const avatarCode = await import("./.bundles/avatarUpload.bundle.mjs");
const homeOriginCode = await import("./.bundles/homeOrigin.bundle.mjs");

test("avatar upload validator rejects non-image and oversized files", () => {
  assert.equal(avatarCode.validateAvatarFile({ type: "image/svg+xml", size: 512 }).ok, false);
  assert.equal(avatarCode.validateAvatarFile({ type: "text/html", size: 120 }).ok, false);
  assert.equal(avatarCode.validateAvatarFile({ type: "image/jpeg", size: 0 }).ok, false);
  assert.equal(
    avatarCode.validateAvatarFile({
      type: "image/png",
      size: avatarCode.MAX_RAW_AVATAR_FILE_BYTES + 1
    }).ok,
    false
  );
  assert.equal(avatarCode.validateAvatarFile({ type: "image/jpeg", size: 10240 }).ok, true);
  assert.equal(avatarCode.validateAvatarFile({ type: "image/png", size: 10240 }).ok, true);
  assert.equal(avatarCode.validateAvatarFile({ type: "image/webp", size: 10240 }).ok, true);
});

test("avatar data URL sanitizer enforces format and 28KB max size", () => {
  const valid = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/";
  assert.equal(avatarCode.isValidAvatarDataUrl(valid), true);
  assert.equal(avatarCode.sanitizeAvatarDataUrl(valid), valid);

  const svgXss = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=";
  assert.equal(avatarCode.isValidAvatarDataUrl(svgXss), false);
  assert.equal(avatarCode.sanitizeAvatarDataUrl(svgXss), null);

  const tooBig = `data:image/jpeg;base64,${"A".repeat(avatarCode.MAX_AVATAR_DATA_URL_LENGTH + 1)}`;
  assert.equal(avatarCode.isValidAvatarDataUrl(tooBig), false);
});

test("home origin storage keys strictly isolate different users and guest", () => {
  const keyGuest = homeOriginCode.getHomeOriginStorageKey(null);
  const keyA = homeOriginCode.getHomeOriginStorageKey("user_alpha_123");
  const keyB = homeOriginCode.getHomeOriginStorageKey("user_beta_456");

  assert.notEqual(keyGuest, keyA);
  assert.notEqual(keyA, keyB);
  assert.notEqual(keyGuest, keyB);

  const sanitized = homeOriginCode.getHomeOriginStorageKey("abc/../xyz 9");
  assert.equal(sanitized.includes(".."), false);
  assert.equal(sanitized.includes("/"), false);

  assert.equal(homeOriginCode.isValidHomeCoords(13.4466, 121.8417), true);
  assert.equal(homeOriginCode.isValidHomeCoords(95, 121.8417), false);
  assert.equal(homeOriginCode.isValidHomeCoords(13.4466, 200), false);
  assert.equal(homeOriginCode.isValidHomeCoords(Number.NaN, 121.8417), false);
  assert.equal(homeOriginCode.formatHomeOriginName("Gasan", "Bognuyan"), "Bognuyan, Gasan");
  assert.equal(homeOriginCode.formatHomeOriginName("Torrijos", null), "Torrijos Town Center");
});

test("firestore.rules strictly locks user profile coordinates and avatars to owner/admin", () => {
  const rules = fs.readFileSync("firestore.rules", "utf8");
  assert.match(rules, /match \/users\/\{userId\}\s*\{[\s\S]*?allow get:\s*if isOwner\(userId\) \|\| isAdmin\(\);/);
  assert.match(rules, /match \/users\/\{userId\}\s*\{[\s\S]*?allow list:\s*if isAdmin\(\);/);
  assert.match(rules, /isOptionalAvatarDataUrl\(data,\s*'avatarDataUrl',\s*28000\)/);
  assert.match(rules, /isOptionalLat\(data,\s*'homeLat'\)/);
  assert.match(rules, /isOptionalLng\(data,\s*'homeLng'\)/);
  assert.match(rules, /'homeBarangay'/);
  assert.match(rules, /'homeLat'/);
  assert.match(rules, /'homeLng'/);
  assert.match(rules, /'avatarDataUrl'/);
});

test("welcome guide is Tagalog, interactive, shows 3 posters first, and never hardcodes Maybo as every user origin", () => {
  const modal = fs.readFileSync("src/components/modals/WelcomeGuideModal.tsx", "utf8");
  assert.match(modal, /Moryon_Go__Marinduque_Travel_Guide_fafb8416\.png/);
  assert.match(modal, /MoryonGo_Marinduque_Commuter_Guide_5ca72ff8\.png/);
  assert.match(modal, /MoryonGo_Marinduque_Travel_App_Poster_34fd3558\.png/);
  assert.match(modal, /Maligayang Pagdating sa MoryonGo!/);
  assert.match(modal, /Hindi makikita ng ibang users/);
  assert.match(modal, /Gamitin ang Aking Kasalukuyang GPS/);
  assert.match(modal, /2\.9 \(8\)/);
  assert.equal(/maybo/i.test(modal), false);

  const authModal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  assert.match(authModal, /auth_avatar_file_input/);
  assert.match(authModal, /auth_home_barangay_select/);
  assert.match(authModal, /auth_coordinate_privacy_note/);
});

test("v2.9 (8) removes Ask driver and 20% labels and marks Community & SANI Coming Soon", () => {
  const fareGuide = fs.readFileSync("src/screens/sub/FareGuideScreen.tsx", "utf8");
  assert.equal(/Ask driver/i.test(fareGuide), false);
  assert.equal(/20%/.test(fareGuide), false);
  assert.match(fareGuide, /const filteredRoutes = useMemo/);
  assert.match(fareGuide, /No matching route/);

  for (const rel of [
    "src/screens/MapScreen.tsx",
    "src/screens/RoutesScreen.tsx",
    "src/screens/SavedScreen.tsx",
    "src/components/modals/TripModals.tsx",
    "src/utils/geoMath.ts",
    "src/engines/tripPlanner.ts",
    "src/services/rideLogService.ts"
  ]) {
    const content = fs.readFileSync(rel, "utf8");
    assert.equal(/Ask driver/i.test(content), false, `Found Ask driver in ${rel}`);
  }

  const fareCalc = fs.readFileSync("src/components/fare/FareCalculator.tsx", "utf8");
  assert.equal(/% off\)/.test(fareCalc), false);

  const authModal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  assert.equal(/20%/.test(authModal), false);

  const community = fs.readFileSync("src/screens/CommunityScreen.tsx", "utf8");
  assert.match(community, /Coming Soon/i);
  assert.match(community, /E-Tanong/i);

  const secondary = fs.readFileSync("src/screens/sub/SecondarySubScreens.tsx", "utf8");
  assert.match(secondary, /SANI Assistant — Coming Soon/);
  assert.match(secondary, /2\.9 \(8\)/);

  const gradle = fs.readFileSync("app/build.gradle.kts", "utf8");
  assert.match(gradle, /versionCode\s*=\s*8/);
  assert.match(gradle, /versionName\s*=\s*"2\.9"/);

  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, "2.9.0");
});

test("signed-in users auto-restore and auto-save places, ride logs (km), and coordinates", () => {
  const authCtx = fs.readFileSync("src/context/AuthContext.tsx", "utf8");
  assert.match(authCtx, /addSavedPlace\(\{ label, name, lat, lng \}, \{ id: docSnap\.id, silent: true \}\)/);
  assert.match(authCtx, /id: docSnap\.id,/);
  assert.match(authCtx, /await syncCloudData\(true\);/);
  assert.match(authCtx, /document\.addEventListener\("visibilitychange", handleVisibility\)/);
  assert.match(authCtx, /window\.addEventListener\("pagehide", flushPendingSave\)/);
  assert.match(authCtx, /writeStoredProfileBackup\(/);
  assert.match(authCtx, /readStoredProfileBackup\(/);
  assert.match(authCtx, /distanceKm:/);

  const mapScreen = fs.readFileSync("src/screens/MapScreen.tsx", "utf8");
  assert.match(mapScreen, /authProfile\?\.avatarDataUrl \|\| authProfile\?\.photoURL/);
  assert.match(mapScreen, /onError=\{\(\) => setMapAvatarFailed\(true\)\}/);

  const placesModals = fs.readFileSync("src/components/modals/PlacesModals.tsx", "utf8");
  assert.match(placesModals, /isWithinMarinduqueBounds\(parsedLat, parsedLng\)/);

  const mainActivity = fs.readFileSync("app/src/main/java/com/example/MainActivity.kt", "utf8");
  assert.match(mainActivity, /override fun onShowFileChooser\(/);
  assert.match(mainActivity, /allowContentAccess = true/);

  const authModal = fs.readFileSync("src/components/modals/AuthModal.tsx", "utf8");
  assert.match(authModal, /accept="image\/\*"/);
  assert.match(authModal, /hydratedUidRef/);
});

test("avatar upload accepts mobile gallery MIME aliases and rejects dangerous types", () => {
  assert.equal(avatarCode.validateAvatarFile({ type: "image/jpg", size: 2048 }).ok, true);
  assert.equal(avatarCode.validateAvatarFile({ type: "", name: "IMG_1234.HEIC", size: 2048 }).ok, true);
  assert.equal(avatarCode.validateAvatarFile({ type: "", name: "selfie.jpg", size: 2048 }).ok, true);
  assert.equal(avatarCode.validateAvatarFile({ type: "", name: "payload.html", size: 2048 }).ok, false);
  assert.equal(avatarCode.validateAvatarFile({ type: "image/svg+xml", name: "evil.svg", size: 2048 }).ok, false);
});
