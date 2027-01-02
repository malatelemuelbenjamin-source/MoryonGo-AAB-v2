import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc
} from "firebase/firestore";
import { db } from "../firebase";
import {
  ADMIN_DATA_COLLECTIONS,
  ADMIN_LEGACY_KEYS,
  ANNOUNCEMENT_LIMIT,
  mergeAdminRecords,
  sanitizeAdminPlace,
  sanitizeAdminPlaceList,
  sanitizeAnnouncement,
  sanitizeAnnouncementList,
  sanitizeCommunityPost,
  sanitizeCommunityPostList,
  sanitizeFareReport,
  sanitizeFareReportList,
  sanitizePlaceCorrection,
  sanitizePlaceCorrectionList,
  sanitizeRideReport,
  sanitizeRideReportList,
  sanitizeRouteIssue,
  sanitizeRouteIssueList,
  selectLegacyPlaceCorrections,
  selectLegacyRecords
} from "../utils/adminDataStore";
import {
  ADMIN_AUDIT_COLLECTION,
  ADMIN_AUDIT_LIMIT,
  mergeAdminAudit,
  sanitizeAdminAuditList,
  selectLegacyAdminAudit,
  type AdminAuditRecord
} from "../utils/adminContentStore";
import type {
  AuditLogEntry,
  CommunityPost,
  FareReport,
  MarinduquePlace,
  PlaceCorrection,
  RideReport,
  RouteIssue
} from "../types/moryon";
import type { WeatherAdminAnnouncement } from "../types/weather";

const FIRESTORE_TIMEOUT_MS = 15000;

function withFirestoreTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(`${label} timed out.`), { code: "admin/timeout" }));
    }, FIRESTORE_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function readLegacyJson(key: string): unknown {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function clearLegacyKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage failures; the cloud copy is already saved.
  }
}

/**
 * Upload legacy on-device records once. The local key is removed only when
 * every record was saved, so a failed/offline migration retries on next load.
 */
function migrateLegacy<T>(key: string, pending: T[], save: (item: T) => Promise<void>): void {
  if (pending.length === 0) {
    clearLegacyKey(key);
    return;
  }
  void Promise.allSettled(pending.map((item) => save(item))).then((results) => {
    if (results.every((result) => result.status === "fulfilled")) {
      clearLegacyKey(key);
    }
  });
}

async function safeList<T>(
  name: string,
  sanitize: (raw: unknown) => T[]
): Promise<{ ok: boolean; items: T[] }> {
  try {
    const snap = await withFirestoreTimeout(getDocs(collection(db, name)), `${name} load`);
    const items = sanitize(
      snap.docs.map((entry) => ({ ...(entry.data() as Record<string, unknown>), id: entry.id }))
    );
    return { ok: true, items };
  } catch {
    return { ok: false, items: [] };
  }
}

async function safeAuditList(): Promise<{ ok: boolean; items: AdminAuditRecord[] }> {
  try {
    const snap = await withFirestoreTimeout(
      getDocs(
        query(
          collection(db, ADMIN_AUDIT_COLLECTION),
          orderBy("createdAtMs", "desc"),
          limit(ADMIN_AUDIT_LIMIT)
        )
      ),
      "Admin audit load"
    );
    const items = sanitizeAdminAuditList(
      snap.docs.map((entry) => ({ ...(entry.data() as Record<string, unknown>), id: entry.id }))
    );
    return { ok: true, items };
  } catch {
    return { ok: false, items: [] };
  }
}

function sortPosts(items: CommunityPost[]): CommunityPost[] {
  return [...items].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

function sortFareReports(items: FareReport[]): FareReport[] {
  return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface SharedAdminData {
  adminPlaces: MarinduquePlace[];
  posts: CommunityPost[];
  fareReports: FareReport[];
  rideReports: RideReport[];
  routeIssues: RouteIssue[];
  placeCorrections: PlaceCorrection[];
  auditLogs: AdminAuditRecord[];
}

/**
 * Load all shared Admin Dashboard data from Firestore for a verified user.
 * Admin-only collections (corrections, audit history) are skipped for
 * non-admin accounts because the Firestore rules deny those reads.
 */
export async function loadSharedAdminData(uid: string, admin: boolean): Promise<SharedAdminData> {
  const noCorrections: { ok: boolean; items: PlaceCorrection[] } = { ok: false, items: [] };
  const noAudit: { ok: boolean; items: AdminAuditRecord[] } = { ok: false, items: [] };
  const [placesRes, postsRes, faresRes, ridesRes, issuesRes, correctionsRes, auditRes] =
    await Promise.all([
      safeList(ADMIN_DATA_COLLECTIONS.adminPlaces, sanitizeAdminPlaceList),
      safeList(ADMIN_DATA_COLLECTIONS.communityPosts, sanitizeCommunityPostList),
      safeList(ADMIN_DATA_COLLECTIONS.fareReports, sanitizeFareReportList),
      safeList(ADMIN_DATA_COLLECTIONS.rideReports, sanitizeRideReportList),
      safeList(ADMIN_DATA_COLLECTIONS.routeIssues, sanitizeRouteIssueList),
      admin
        ? safeList(ADMIN_DATA_COLLECTIONS.placeCorrections, sanitizePlaceCorrectionList)
        : Promise.resolve(noCorrections),
      admin ? safeAuditList() : Promise.resolve(noAudit)
    ]);

  // Curated places: admin-managed. Only an admin device can migrate its local copy.
  let adminPlaces = placesRes.items;
  if (admin && placesRes.ok) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.adminPlaces);
    if (raw !== null) {
      const legacy = sanitizeAdminPlaceList(raw);
      const pending = selectLegacyRecords(placesRes.items, legacy);
      adminPlaces = mergeAdminRecords(placesRes.items, pending);
      migrateLegacy(ADMIN_LEGACY_KEYS.adminPlaces, pending, saveAdminPlaceRecord);
    }
  }

  // Place corrections: admin reads all; commuters may create pending ones.
  let placeCorrections = [...correctionsRes.items].sort((a, b) => b.createdAtMs - a.createdAtMs);
  if (admin && correctionsRes.ok) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.placeCorrections);
    if (raw !== null) {
      const legacy = sanitizePlaceCorrectionList(raw).map((item) => ({
        ...item,
        createdByUid: item.createdByUid || uid
      }));
      const pending = selectLegacyPlaceCorrections(correctionsRes.items, legacy);
      placeCorrections = mergeAdminRecords(correctionsRes.items, pending).sort(
        (a, b) => b.createdAtMs - a.createdAtMs
      );
      migrateLegacy(ADMIN_LEGACY_KEYS.placeCorrections, pending, savePlaceCorrectionRecord);
    }
  } else if (!admin) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.placeCorrections);
    if (raw !== null) {
      const pending = sanitizePlaceCorrectionList(raw)
        .filter((item) => item.status === "pending")
        .map((item) => ({ ...item, createdByUid: item.createdByUid || uid }));
      if (pending.length > 0) {
        migrateLegacy(ADMIN_LEGACY_KEYS.placeCorrections, pending, savePlaceCorrectionRecord);
      }
    }
  }

  // Community posts: readable by all verified users, created by commuters, deleted by admin.
  let posts = sortPosts(postsRes.items);
  if (postsRes.ok) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.communityPosts);
    if (raw !== null) {
      const legacy = sanitizeCommunityPostList(raw);
      const pending = selectLegacyRecords(postsRes.items, legacy);
      posts = sortPosts(mergeAdminRecords(postsRes.items, pending));
      migrateLegacy(ADMIN_LEGACY_KEYS.communityPosts, pending, saveCommunityPostRecord);
    }
  }

  // Fare reports: published by drivers, read by everyone, deleted by admin.
  let fareReports = sortFareReports(faresRes.items);
  if (faresRes.ok) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.fareReports);
    if (raw !== null) {
      const legacy = sanitizeFareReportList(raw);
      const pending = selectLegacyRecords(faresRes.items, legacy);
      fareReports = sortFareReports(mergeAdminRecords(faresRes.items, pending));
      migrateLegacy(ADMIN_LEGACY_KEYS.fareReports, pending, saveFareReportRecord);
    }
  }

  // Ride reports: submitted by commuters, listed for review, deleted by admin.
  let rideReports = [...ridesRes.items].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  if (ridesRes.ok) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.rideReports);
    if (raw !== null) {
      const legacy = sanitizeRideReportList(raw);
      const pending = selectLegacyRecords(ridesRes.items, legacy);
      rideReports = mergeAdminRecords(ridesRes.items, pending).sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
      migrateLegacy(ADMIN_LEGACY_KEYS.rideReports, pending, saveRideReportRecord);
    }
  }

  // Route issues: submitted by commuters, listed for review, deleted by admin.
  let routeIssues = [...issuesRes.items].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  if (issuesRes.ok) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.routeIssues);
    if (raw !== null) {
      const legacy = sanitizeRouteIssueList(raw);
      const pending = selectLegacyRecords(issuesRes.items, legacy);
      routeIssues = mergeAdminRecords(issuesRes.items, pending).sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
      migrateLegacy(ADMIN_LEGACY_KEYS.routeIssues, pending, saveRouteIssueRecord);
    }
  }

  // Context audit logs: stored in adminAuditLog. Only admins can read the history;
  // verified users can append their own entries (tagged with actorUid).
  let auditLogs: AdminAuditRecord[] = [];
  if (admin && auditRes.ok) {
    auditLogs = auditRes.items;
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.auditLogs);
    if (raw !== null) {
      const legacy = sanitizeAdminAuditList(raw);
      const pending = selectLegacyAdminAudit(auditRes.items, legacy);
      auditLogs = mergeAdminAudit(auditRes.items, pending);
      migrateLegacy(
        ADMIN_LEGACY_KEYS.auditLogs,
        pending.map((entry) => ({ ...entry, actorUid: uid })),
        saveAdminAuditPayload
      );
    }
  } else if (!admin) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.auditLogs);
    if (raw !== null) {
      const pending = sanitizeAdminAuditList(raw).map((entry) => ({ ...entry, actorUid: uid }));
      migrateLegacy(ADMIN_LEGACY_KEYS.auditLogs, pending, saveAdminAuditPayload);
    }
  }

  return {
    adminPlaces,
    posts,
    fareReports,
    rideReports,
    routeIssues,
    placeCorrections,
    auditLogs
  };
}

/** Admin announcements are readable by all verified users and written by admins. */
export async function loadAdminAnnouncementsData(
  admin: boolean
): Promise<WeatherAdminAnnouncement[]> {
  const res = await safeList(ADMIN_DATA_COLLECTIONS.adminAnnouncements, sanitizeAnnouncementList);
  if (!res.ok) return [];
  let items = res.items;
  if (admin) {
    const raw = readLegacyJson(ADMIN_LEGACY_KEYS.announcements);
    if (raw !== null) {
      const legacy = sanitizeAnnouncementList(raw);
      const pending = selectLegacyRecords(res.items, legacy);
      items = mergeAdminRecords(res.items, pending);
      migrateLegacy(ADMIN_LEGACY_KEYS.announcements, pending, saveAdminAnnouncementRecord);
    }
  }
  return [...items].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, ANNOUNCEMENT_LIMIT);
}

async function saveAdminAuditPayload(
  entry: AdminAuditRecord & { actorUid?: string }
): Promise<void> {
  const clean = sanitizeAdminAuditList([entry])[0];
  if (!clean) throw new Error("Invalid audit entry");
  const payload = entry.actorUid ? { ...clean, actorUid: entry.actorUid } : clean;
  await setDoc(doc(db, ADMIN_AUDIT_COLLECTION, clean.id), payload);
}

/** Append one context audit entry to adminAuditLog (create-only collection). */
export async function appendAdminAuditRecord(
  entry: AuditLogEntry & { actorUid?: string }
): Promise<void> {
  await saveAdminAuditPayload(entry);
}

export async function saveAdminPlaceRecord(place: MarinduquePlace): Promise<void> {
  const clean = sanitizeAdminPlace(place);
  if (!clean) throw new Error("Invalid place record");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.adminPlaces, clean.id), clean);
}

export async function deleteAdminPlaceRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DATA_COLLECTIONS.adminPlaces, id));
}

export async function savePlaceCorrectionRecord(correction: PlaceCorrection): Promise<void> {
  const clean = sanitizePlaceCorrection(correction);
  if (!clean) throw new Error("Invalid place correction");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.placeCorrections, clean.id), clean);
}

export async function saveAdminAnnouncementRecord(
  announcement: WeatherAdminAnnouncement
): Promise<void> {
  const clean = sanitizeAnnouncement(announcement);
  if (!clean) throw new Error("Invalid announcement");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.adminAnnouncements, clean.id), clean);
}

export async function deleteAdminAnnouncementRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DATA_COLLECTIONS.adminAnnouncements, id));
}

export async function saveCommunityPostRecord(post: CommunityPost): Promise<void> {
  const clean = sanitizeCommunityPost(post);
  if (!clean) throw new Error("Invalid community post");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.communityPosts, clean.id), clean);
}

export async function deleteCommunityPostRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DATA_COLLECTIONS.communityPosts, id));
}

export async function saveFareReportRecord(report: FareReport): Promise<void> {
  const clean = sanitizeFareReport(report);
  if (!clean) throw new Error("Invalid fare report");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.fareReports, clean.id), clean);
}

export async function deleteFareReportRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DATA_COLLECTIONS.fareReports, id));
}

export async function saveRideReportRecord(report: RideReport): Promise<void> {
  const clean = sanitizeRideReport(report);
  if (!clean) throw new Error("Invalid ride report");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.rideReports, clean.id), clean);
}

export async function deleteRideReportRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DATA_COLLECTIONS.rideReports, id));
}

export async function saveRouteIssueRecord(issue: RouteIssue): Promise<void> {
  const clean = sanitizeRouteIssue(issue);
  if (!clean) throw new Error("Invalid route issue");
  await setDoc(doc(db, ADMIN_DATA_COLLECTIONS.routeIssues, clean.id), clean);
}

export async function deleteRouteIssueRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DATA_COLLECTIONS.routeIssues, id));
}
