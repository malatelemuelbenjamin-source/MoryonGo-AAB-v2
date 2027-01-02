import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_DATA_COLLECTIONS,
  ADMIN_LEGACY_KEYS,
  mergeAdminRecords,
  mergeLoadedRecords,
  sanitizeAdminPlace,
  sanitizeAnnouncement,
  sanitizeCommunityPost,
  sanitizeFareReport,
  sanitizePlaceCorrection,
  sanitizeRideReport,
  sanitizeRouteIssue,
  selectLegacyPlaceCorrections,
  selectLegacyRecords
} from "./.bundles/adminDataStore.bundle.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readSrc = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");

const place = {
  id: "adm_pl_1",
  name: "Boac Public Market",
  category: "markets",
  subCategory: "Public Market",
  municipality: "Boac",
  barangay: "Laylay",
  address: "Laylay, Boac, Marinduque",
  lat: 13.4466,
  lng: 121.8417,
  verificationStatus: "verified",
  source: "MoryonGo Admin Directory",
  lastVerifiedDate: "1/2/2027"
};

const correction = {
  id: "corr_1",
  placeId: "osm_node_123",
  placeName: "Boac Public Market",
  municipality: "Boac",
  issueType: "wrong_hours",
  notes: "Closes at 6 PM",
  status: "pending",
  createdAtMs: 1700000000000,
  createdByUid: "uid_commuter"
};

test("places: sanitizer keeps exact write keys and rejects bad data", () => {
  const clean = sanitizeAdminPlace({ ...place, extra: "drop me", openingHours: "" });
  assert.deepEqual(Object.keys(clean).sort(), [
    "address",
    "barangay",
    "category",
    "id",
    "lastVerifiedDate",
    "lat",
    "lng",
    "municipality",
    "name",
    "source",
    "subCategory",
    "verificationStatus"
  ]);
  assert.equal("extra" in clean, false);
  assert.equal("openingHours" in clean, false);
  assert.equal(sanitizeAdminPlace({ ...place, id: "bad id" }), null);
  assert.equal(sanitizeAdminPlace({ ...place, lat: 200 }), null);
  assert.equal(sanitizeAdminPlace({ ...place, verificationStatus: "unknown" }), null);
  const withOptional = sanitizeAdminPlace({
    ...place,
    openingHours: "5 AM - 8 PM",
    website: "https://example.com"
  });
  assert.equal(withOptional.openingHours, "5 AM - 8 PM");
  assert.equal(withOptional.website, "https://example.com");
});

test("corrections: sanitizer, ownership fields, and legacy selection", () => {
  const clean = sanitizePlaceCorrection(correction);
  assert.equal(clean.placeId, "osm_node_123");
  assert.equal(clean.status, "pending");
  assert.equal(clean.createdByUid, "uid_commuter");
  assert.equal(sanitizePlaceCorrection({ ...correction, id: "bad id" }), null);
  assert.equal(sanitizePlaceCorrection({ ...correction, placeId: "bad/id" }), null);
  assert.equal(sanitizePlaceCorrection({ ...correction, status: "archived" }), null);

  const cloud = [
    { ...correction, id: "corr_cloud", status: "pending" },
    { ...correction, id: "corr_done", status: "approved" }
  ];
  const legacy = [
    { ...correction, id: "corr_cloud", status: "pending" },
    { ...correction, id: "corr_done", status: "pending" },
    { ...correction, id: "corr_local", status: "pending" }
  ];
  const pending = selectLegacyPlaceCorrections(cloud, legacy);
  assert.deepEqual(pending.map((c) => c.id), ["corr_local"]);
  const resolvedLocal = selectLegacyPlaceCorrections(
    [{ ...correction, id: "corr_cloud", status: "pending" }],
    [{ ...correction, id: "corr_cloud", status: "approved" }]
  );
  assert.deepEqual(resolvedLocal.map((c) => c.id), ["corr_cloud"]);
});

test("announcements, posts, fare reports, ride reports and route issues sanitize writes", () => {
  const notice = sanitizeAnnouncement({
    id: "wadm_1_ab12",
    title: "Heavy rain",
    message: "Expect flooding in low areas.",
    municipality: "All",
    createdAtMs: 1700000000000,
    author: "Admin",
    isOfficialWeather: true
  });
  assert.equal(notice.isOfficialWeather, false);
  assert.equal(sanitizeAnnouncement({ ...notice, municipality: "Manila" }), null);
  assert.equal(sanitizeAnnouncement({ ...notice, message: "   " }), null);

  const post = sanitizeCommunityPost({
    id: "post_1",
    kind: "route",
    title: "New jeepney schedule",
    body: "First trip at 5 AM.",
    authorName: "Maria",
    score: 2.9,
    comments: [{ id: "c_1", authorName: "Juan", text: "Salamat!", createdAt: "2027-01-02T00:00:00.000Z" }],
    createdAt: "2027-01-02T00:00:00.000Z"
  });
  assert.equal(post.score, 2);
  assert.equal(post.comments.length, 1);
  assert.equal(sanitizeCommunityPost({ ...post, kind: "spam" }), null);
  assert.equal(sanitizeCommunityPost({ ...post, body: "" }), null);

  const fare = sanitizeFareReport({
    id: "fare_1",
    routeId: "route_1",
    routeCode: "B1",
    routeName: "Boac - Gasan",
    vehicleType: "jeepney",
    driverBodyNumber: "123",
    fareRegular: 25,
    note: "",
    authorName: "Driver",
    createdAt: "2027-01-02T00:00:00.000Z"
  });
  assert.equal(fare.fareRegular, 25);
  assert.equal(sanitizeFareReport({ ...fare, fareRegular: 0 }), null);
  assert.equal(sanitizeFareReport({ ...fare, vehicleType: "bus" }), null);

  const ride = sanitizeRideReport({
    id: "rr_1",
    kind: "overcharging",
    bodyNumber: "456",
    routeName: "Boac - Gasan",
    location: "Boac",
    description: "Charged 40 pesos instead of 25.",
    createdAtMs: 1700000000000
  });
  assert.equal(ride.description.length > 0, true);
  assert.equal(sanitizeRideReport({ ...ride, description: " " }), null);

  const issue = sanitizeRouteIssue({
    id: "ri_1",
    routeId: null,
    routeName: "General",
    category: "wrong_route",
    message: "Route stops at the plaza, not the terminal.",
    createdAtMs: 1700000000000
  });
  assert.equal(issue.routeId, null);
  assert.equal(sanitizeRouteIssue({ ...issue, category: "" }), null);
});

test("legacy migration and merge keep cloud data and add local-only records once", () => {
  const cloud = [{ id: "a" }, { id: "b" }];
  const legacy = [{ id: "b" }, { id: "c" }];
  const pending = selectLegacyRecords(cloud, legacy);
  assert.deepEqual(pending.map((x) => x.id), ["c"]);
  assert.deepEqual(mergeAdminRecords(cloud, pending).map((x) => x.id), ["c", "a", "b"]);
  assert.deepEqual(mergeLoadedRecords([{ id: "optimistic" }], cloud).map((x) => x.id), [
    "optimistic",
    "a",
    "b"
  ]);
});

test("contexts and services move Admin Dashboard data to Firestore collections", () => {
  const moryon = readSrc("src/context/MoryonContext.tsx");
  const weather = readSrc("src/context/WeatherContext.tsx");
  const service = readSrc("src/services/adminDataService.ts");
  const store = readSrc("src/utils/adminDataStore.ts");

  for (const fn of [
    "loadSharedAdminData",
    "saveAdminPlaceRecord",
    "deleteAdminPlaceRecord",
    "savePlaceCorrectionRecord",
    "saveCommunityPostRecord",
    "deleteCommunityPostRecord",
    "saveFareReportRecord",
    "deleteFareReportRecord",
    "saveRideReportRecord",
    "deleteRideReportRecord",
    "saveRouteIssueRecord",
    "deleteRouteIssueRecord",
    "appendAdminAuditRecord"
  ]) {
    assert.ok(moryon.includes(fn), `MoryonContext must use ${fn}`);
  }
  for (const legacyWrite of [
    "writeJson(STORAGE_KEYS.adminPlaces",
    "writeJson(STORAGE_KEYS.placeCorrections",
    "writeJson(STORAGE_KEYS.posts",
    "writeJson(STORAGE_KEYS.fares",
    "writeJson(STORAGE_KEYS.rideReports",
    "writeJson(STORAGE_KEYS.routeIssues",
    "writeJson(STORAGE_KEYS.auditLogs"
  ]) {
    assert.equal(moryon.includes(legacyWrite), false, `MoryonContext must not write ${legacyWrite}`);
  }

  for (const fn of ["loadAdminAnnouncementsData", "saveAdminAnnouncementRecord", "deleteAdminAnnouncementRecord"]) {
    assert.ok(weather.includes(fn), `WeatherContext must use ${fn}`);
  }
  assert.equal(weather.includes("writeJson(STORAGE_KEYS.weatherAdminNotices"), false);
  assert.match(weather, /Only admins can post announcements/);

  for (const [key, collectionName] of Object.entries(ADMIN_DATA_COLLECTIONS)) {
    assert.ok(store.includes(`${key}: "${collectionName}"`), `collection ${collectionName} must be declared`);
  }
  for (const collectionName of Object.values(ADMIN_DATA_COLLECTIONS)) {
    assert.ok(
      service.includes(`ADMIN_DATA_COLLECTIONS.${Object.keys(ADMIN_DATA_COLLECTIONS).find((k) => ADMIN_DATA_COLLECTIONS[k] === collectionName)}`),
      `service must use ${collectionName}`
    );
  }
  assert.match(service, /ADMIN_AUDIT_COLLECTION/);
  assert.match(service, /Promise\.allSettled\(pending\.map\(\(item\) => save\(item\)\)\)/);
  assert.match(service, /clearLegacyKey\(key\)/);
  assert.equal(ADMIN_LEGACY_KEYS.adminPlaces, "moryongo.adminPlaces.v1");
  assert.equal(ADMIN_LEGACY_KEYS.auditLogs, "moryongo.auditLogs.v2");
});

test("firestore.rules validates new admin collections and keeps admin-only writes", () => {
  const rules = readSrc("firestore.rules");
  for (const collection of [
    "adminPlaces",
    "placeCorrections",
    "adminAnnouncements",
    "communityPosts",
    "fareReports",
    "rideReports",
    "routeIssues"
  ]) {
    assert.match(rules, new RegExp(`match /${collection}/\\{[a-zA-Z]+\\} \\{`), `missing rules for ${collection}`);
  }
  for (const validator of [
    "isValidAuditEntry",
    "isValidAdminPlace",
    "isValidPlaceCorrection",
    "isValidAdminAnnouncement",
    "isValidCommunityPost",
    "isValidFareReport",
    "isValidRideReport",
    "isValidRouteIssue"
  ]) {
    assert.match(rules, new RegExp(`function ${validator}\\(`), `missing ${validator}`);
  }
  assert.match(rules, /match \/adminPlaces\/\{placeId\} \{[\s\S]*?allow create, update: if isAdmin\(\) && isValidAdminPlace\(incoming\(\), placeId\);/);
  assert.match(rules, /match \/adminAnnouncements\/\{announcementId\} \{[\s\S]*?allow get, list: if isVerified\(\);/);
  assert.match(rules, /match \/placeCorrections\/\{correctionId\} \{[\s\S]*?allow get, list: if isAdmin\(\);/);
  assert.match(rules, /incoming\(\)\.status == 'pending' &&[\s\S]*?incoming\(\)\.createdByUid == request\.auth\.uid/);
  assert.match(rules, /allow create: if isValidAuditEntry\(incoming\(\), entryId\) && \([\s\S]*?incoming\(\)\.actorUid == request\.auth\.uid\)/);
  assert.match(rules, /allow update, delete: if false;/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.equal(/allow\s+read,\s*write\s*:\s*if\s+true/.test(rules), false);
  // Admin-facing deletes stay admin-only.
  for (const block of ["communityPosts", "fareReports", "rideReports", "routeIssues"]) {
    assert.match(
      rules,
      new RegExp(`match /${block}/\\{[a-zA-Z]+\\} \\{[\\s\\S]*?allow delete: if isAdmin\\(\\);`)
    );
  }
});
