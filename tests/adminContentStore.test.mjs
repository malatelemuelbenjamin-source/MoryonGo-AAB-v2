import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_AUDIT_LIMIT,
  mergeAdminAudit,
  mergeAdminContent,
  sanitizeAdminAuditList,
  sanitizeAdminContentItem,
  sanitizeAdminContentList,
  selectLegacyAdminAudit,
  selectLegacyAdminContent
} from "./.bundles/adminContentStore.bundle.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readSrc = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");

test("admin content: sanitizes drafts, versions and invalid input", () => {
  assert.equal(sanitizeAdminContentItem(null), null);
  assert.equal(sanitizeAdminContentItem({ id: "bad id!", title: "x" }), null);
  const item = sanitizeAdminContentItem({
    id: "content_1_abc",
    title: "Fare update",
    body: "New fare matrix",
    status: "published",
    versions: [{ title: "v1", body: "old", savedAt: 1000 }, { bad: true }],
    createdAt: 500,
    updatedAt: 2000
  });
  assert.equal(item.id, "content_1_abc");
  assert.equal(item.status, "published");
  assert.equal(item.versions.length, 2);
  assert.equal(item.versions[0].title, "v1");
  const fallback = sanitizeAdminContentItem({ id: "content_2_abc", status: "weird" });
  assert.equal(fallback.status, "draft");
  assert.equal(fallback.title, "");
});

test("admin content: legacy migration picks only missing or newer drafts", () => {
  const cloud = [
    { id: "c1", title: "Cloud newer", body: "", status: "draft", versions: [], createdAt: 10, updatedAt: 300 },
    { id: "c2", title: "Cloud older", body: "", status: "draft", versions: [], createdAt: 10, updatedAt: 100 }
  ];
  const legacy = [
    { id: "c1", title: "Old local", body: "", status: "draft", versions: [], createdAt: 10, updatedAt: 200 },
    { id: "c2", title: "Newer local", body: "", status: "draft", versions: [], createdAt: 10, updatedAt: 400 },
    { id: "c3", title: "Only local", body: "", status: "draft", versions: [], createdAt: 10, updatedAt: 50 }
  ];
  const pending = selectLegacyAdminContent(cloud, legacy);
  assert.deepEqual(pending.map((i) => i.id), ["c2", "c3"]);
  const merged = mergeAdminContent(cloud, pending);
  assert.deepEqual(merged.map((i) => i.id), ["c2", "c1", "c3"]);
  assert.equal(merged.find((i) => i.id === "c2").title, "Newer local");
});

test("admin audit: sanitize, migrate and merge with newest first", () => {
  const valid = sanitizeAdminAuditList([
    { id: "audit_1_aaa", action: "delete", entityType: "content", entityId: "c1", summary: "Deleted", actor: "admin@example.com", createdAtMs: 100 },
    { id: "audit_2_bbb", action: "update", entityType: "content", entityId: "c1", summary: "Saved", actor: "admin@example.com", createdAtMs: 300 },
    { id: "audit_3_ccc", action: "", summary: "missing action" },
    { id: "bad id", action: "x", summary: "bad id" }
  ]);
  assert.equal(valid.length, 2);
  const cloud = [valid[0]];
  const pending = selectLegacyAdminAudit(cloud, valid);
  assert.deepEqual(pending.map((e) => e.id), ["audit_2_bbb"]);
  const merged = mergeAdminAudit(cloud, pending);
  assert.deepEqual(merged.map((e) => e.id), ["audit_2_bbb", "audit_1_aaa"]);
  const capped = mergeAdminAudit(merged, [], 1);
  assert.equal(capped.length, 1);
  assert.equal(capped[0].id, "audit_2_bbb");
  assert.equal(ADMIN_AUDIT_LIMIT, 200);
});

test("admin dashboard stores content and audit in Firestore, not localStorage", () => {
  const dashboard = readSrc("src/screens/sub/AdminDashboardScreen.tsx");
  const service = readSrc("src/services/adminContentService.ts");
  const store = readSrc("src/utils/adminContentStore.ts");
  for (const fn of ["loadAdminData", "saveAdminContentItem", "deleteAdminContentItem", "saveAdminAuditEntry"]) {
    assert.ok(dashboard.includes(fn), `dashboard must use ${fn}`);
  }
  assert.equal(dashboard.includes("moryongo_admin_content_v1"), false);
  assert.equal(dashboard.includes("moryongo_admin_audit_v1"), false);
  assert.equal(dashboard.includes("writeStored"), false);
  assert.equal(dashboard.includes("localStorage"), false);
  // Firestore collections match the existing adminContent / adminAuditLog rules.
  assert.match(store, /ADMIN_CONTENT_COLLECTION = "adminContent"/);
  assert.match(store, /ADMIN_AUDIT_COLLECTION = "adminAuditLog"/);
  assert.match(service, /collection\(db, ADMIN_CONTENT_COLLECTION\)/);
  assert.match(service, /collection\(db, ADMIN_AUDIT_COLLECTION\)/);
  assert.match(service, /setDoc\(doc\(db, ADMIN_CONTENT_COLLECTION, item\.id\), item\)/);
  assert.match(service, /deleteDoc\(doc\(db, ADMIN_CONTENT_COLLECTION, id\)\)/);
  assert.match(service, /setDoc\(doc\(db, ADMIN_AUDIT_COLLECTION, entry\.id\), entry\)/);
  // One-time legacy migration keeps the old local copies if the upload fails.
  assert.match(service, /ADMIN_LEGACY_CONTENT_KEY/);
  assert.match(service, /ADMIN_LEGACY_AUDIT_KEY/);
  assert.match(service, /clearLegacyKey\(ADMIN_LEGACY_CONTENT_KEY\)/);
});
