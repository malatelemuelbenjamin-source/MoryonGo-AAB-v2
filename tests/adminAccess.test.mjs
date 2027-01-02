import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readSrc = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");

test("admin allowlist recognizes exactly the two admin emails", () => {
  const constants = readSrc("src/constants/admin.ts");
  const auth = readSrc("src/context/AuthContext.tsx");
  assert.match(
    constants,
    /export const ADMIN_EMAILS = \["lemuelbenjamin\.malate@gmail\.com", "malate\.lemuelbenjamin@marsu\.edu\.ph"\];/
  );
  assert.match(auth, /import \{ ADMIN_EMAILS \} from "\.\.\/constants\/admin";/);
  assert.match(auth, /const isAdmin =\s*!!user &&\s*ADMIN_EMAILS\.includes\(resolvedAuthEmail\);/);
});

test("admin lands on the private admin dashboard after sign-in", () => {
  const app = readSrc("src/App.tsx");
  assert.match(app, /openSubScreen\("admin_dashboard"\)/);
  assert.match(app, /!isAdmin && !hasSeenWelcomeGuide\(\)/);
  const ctx = readSrc("src/context/MoryonContext.tsx");
  assert.match(ctx, /admin_dashboard: "\/admin"/);
});

test("admin dashboard supports update, verify, decline and delete actions", () => {
  const dashboard = readSrc("src/screens/sub/AdminDashboardScreen.tsx");
  assert.match(dashboard, /data-testid="admin_dashboard"/);
  assert.match(dashboard, /resolvePlaceCorrection\(c\.id, "approved"\)/);
  assert.match(dashboard, /resolvePlaceCorrection\(c\.id, "rejected"\)/);
  assert.match(dashboard, /verifyOsmPlace\(p\.id, nextStatus\)/);
  assert.match(dashboard, /deleteAdminPlace\(p\.id\)/);
  assert.match(dashboard, /appendAudit\("update", "place"/);
  assert.match(dashboard, /handleSaveDraft/);
  assert.match(dashboard, /handleDeleteContent/);
});

test("admin email sign-in password is linked through Firebase Auth, never hardcoded", () => {
  const auth = readSrc("src/context/AuthContext.tsx");
  const dashboard = readSrc("src/screens/sub/AdminDashboardScreen.tsx");
  assert.match(auth, /linkWithCredential\(current, EmailAuthProvider\.credential\(current\.email, newPassword\)\)/);
  assert.match(auth, /updatePassword\(current, newPassword\)/);
  assert.match(dashboard, /data-testid="admin_password_section"/);
  assert.match(dashboard, /data-testid="admin_set_password_btn"/);
  const shipped = [
    "src/App.tsx",
    "src/context/AuthContext.tsx",
    "src/components/AuthScreen.tsx",
    "src/screens/sub/AdminDashboardScreen.tsx",
    "src/firebase.ts"
  ];
  for (const rel of shipped) {
    assert.equal(readSrc(rel).toLowerCase().includes("admin123"), false, `${rel} must not contain a hardcoded admin password`);
  }
});
