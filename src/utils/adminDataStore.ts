/**
 * Pure helpers for the shared Admin Dashboard data that lives in Firestore:
 * curated places, place corrections, admin announcements, community posts,
 * fare reports, ride reports and route issues.
 *
 * No Firebase imports here so the logic can be tested directly in Node.
 */
import { STORAGE_KEYS } from "../constants/marinduque";
import type {
  CommunityPost,
  FareReport,
  MarinduquePlace,
  PlaceCorrection,
  PlaceVerificationStatus,
  PostComment,
  RideReport,
  RouteIssue,
  TransportMode
} from "../types/moryon";
import type { MunicipalityName, WeatherAdminAnnouncement } from "../types/weather";

export const ADMIN_DATA_COLLECTIONS = {
  adminPlaces: "adminPlaces",
  placeCorrections: "placeCorrections",
  adminAnnouncements: "adminAnnouncements",
  communityPosts: "communityPosts",
  fareReports: "fareReports",
  rideReports: "rideReports",
  routeIssues: "routeIssues"
} as const;

export const ADMIN_LEGACY_KEYS = {
  adminPlaces: STORAGE_KEYS.adminPlaces,
  placeCorrections: STORAGE_KEYS.placeCorrections,
  announcements: STORAGE_KEYS.weatherAdminNotices,
  communityPosts: STORAGE_KEYS.posts,
  fareReports: STORAGE_KEYS.fares,
  rideReports: STORAGE_KEYS.rideReports,
  routeIssues: STORAGE_KEYS.routeIssues,
  auditLogs: STORAGE_KEYS.auditLogs
} as const;

export const PLACE_CORRECTION_LIMIT = 500;
export const COMMUNITY_POST_LIMIT = 500;
export const REPORT_LIMIT = 500;
export const ANNOUNCEMENT_LIMIT = 40;
export const POST_COMMENT_LIMIT = 200;

const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{1,120}$/;
const PLACE_STATUSES: readonly PlaceVerificationStatus[] = [
  "verified",
  "imported_unverified",
  "community_submitted",
  "needs_review",
  "inactive",
  "unavailable"
];
const TRANSPORT_MODES: readonly TransportMode[] = ["jeepney", "tricycle", "ferry"];
const POST_KINDS: readonly CommunityPost["kind"][] = ["route", "terminal", "question", "general"];
const CORRECTION_STATUSES: readonly PlaceCorrection["status"][] = ["pending", "approved", "rejected"];
const ANNOUNCEMENT_MUNICIPALITIES: readonly string[] = [
  "All",
  "Boac",
  "Mogpog",
  "Gasan",
  "Buenavista",
  "Torrijos",
  "Santa Cruz"
];
const MAX_TIME_MS = 4102444800000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, maxLen: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

function validId(value: unknown): string | null {
  return typeof value === "string" && DOC_ID_PATTERN.test(value) ? value : null;
}

function validTime(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= MAX_TIME_MS
    ? value
    : null;
}

export function isValidAdminDocId(value: unknown): value is string {
  return typeof value === "string" && DOC_ID_PATTERN.test(value);
}

export function sanitizeAdminPlace(raw: unknown): MarinduquePlace | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const name = cleanString(raw.name, 160);
  const lat = typeof raw.lat === "number" && Number.isFinite(raw.lat) ? raw.lat : null;
  const lng = typeof raw.lng === "number" && Number.isFinite(raw.lng) ? raw.lng : null;
  const status = PLACE_STATUSES.includes(raw.verificationStatus as PlaceVerificationStatus)
    ? (raw.verificationStatus as PlaceVerificationStatus)
    : null;
  if (!id || !name || lat === null || lng === null || status === null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const place: MarinduquePlace = {
    id,
    name,
    category: cleanString(raw.category, 80),
    subCategory: cleanString(raw.subCategory, 80),
    municipality: cleanString(raw.municipality, 80),
    barangay: cleanString(raw.barangay, 120),
    address: cleanString(raw.address, 240),
    lat,
    lng,
    verificationStatus: status,
    source: cleanString(raw.source, 120),
    lastVerifiedDate: cleanString(raw.lastVerifiedDate, 60)
  };
  const openingHours = cleanString(raw.openingHours, 120);
  if (openingHours) place.openingHours = openingHours;
  const contactPhone = cleanString(raw.contactPhone, 40);
  if (contactPhone) place.contactPhone = contactPhone;
  const website = cleanString(raw.website, 300);
  if (website) place.website = website;
  const stopId = cleanString(raw.stopId, 120);
  if (stopId) place.stopId = stopId;
  return place;
}

export function sanitizePlaceCorrection(raw: unknown): PlaceCorrection | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const placeId = validId(raw.placeId);
  const placeName = cleanString(raw.placeName, 160);
  const status = CORRECTION_STATUSES.includes(raw.status as PlaceCorrection["status"])
    ? (raw.status as PlaceCorrection["status"])
    : null;
  const createdAtMs = validTime(raw.createdAtMs);
  if (!id || !placeId || !placeName || status === null || createdAtMs === null) return null;
  const correction: PlaceCorrection = {
    id,
    placeId,
    placeName,
    municipality: cleanString(raw.municipality, 80),
    issueType: cleanString(raw.issueType, 60),
    notes: cleanString(raw.notes, 1000),
    status,
    createdAtMs
  };
  const createdByUid = cleanString(raw.createdByUid, 128);
  if (createdByUid) correction.createdByUid = createdByUid;
  return correction;
}

export function sanitizeAnnouncement(raw: unknown): WeatherAdminAnnouncement | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const title = cleanString(raw.title, 120);
  const message = cleanString(raw.message, 360);
  const municipality = cleanString(raw.municipality, 40);
  const createdAtMs = validTime(raw.createdAtMs);
  if (
    !id ||
    !title ||
    !message ||
    createdAtMs === null ||
    !ANNOUNCEMENT_MUNICIPALITIES.includes(municipality)
  ) {
    return null;
  }
  return {
    id,
    title,
    message,
    municipality: municipality as MunicipalityName | "All",
    createdAtMs,
    author: cleanString(raw.author, 120) || "Admin",
    isOfficialWeather: false
  };
}

function sanitizePostComment(raw: unknown): PostComment | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const text = cleanString(raw.text, 600);
  const createdAt = cleanString(raw.createdAt, 40);
  if (!id || !text || !createdAt) return null;
  return {
    id,
    authorName: cleanString(raw.authorName, 100) || "Commuter",
    text,
    createdAt
  };
}

export function sanitizeCommunityPost(raw: unknown): CommunityPost | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const kind = POST_KINDS.includes(raw.kind as CommunityPost["kind"])
    ? (raw.kind as CommunityPost["kind"])
    : null;
  const title = cleanString(raw.title, 200);
  const body = cleanString(raw.body, 4000);
  if (!id || !kind || !title || !body) return null;
  const scoreRaw = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : 1;
  const score = Math.max(0, Math.min(1000000, Math.floor(scoreRaw)));
  const comments: PostComment[] = [];
  if (Array.isArray(raw.comments)) {
    for (const item of raw.comments.slice(0, POST_COMMENT_LIMIT)) {
      const comment = sanitizePostComment(item);
      if (comment) comments.push(comment);
    }
  }
  const post: CommunityPost = {
    id,
    kind,
    title,
    body,
    authorName: cleanString(raw.authorName, 100) || "Marinduque Commuter",
    score,
    comments
  };
  const createdAt = cleanString(raw.createdAt, 40);
  if (createdAt) post.createdAt = createdAt;
  return post;
}

export function sanitizeFareReport(raw: unknown): FareReport | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const routeName = cleanString(raw.routeName, 160);
  const vehicleType = TRANSPORT_MODES.includes(raw.vehicleType as TransportMode)
    ? (raw.vehicleType as TransportMode)
    : null;
  const fareRegular =
    typeof raw.fareRegular === "number" && Number.isFinite(raw.fareRegular) && raw.fareRegular > 0
      ? Math.min(100000, raw.fareRegular)
      : null;
  const createdAt = cleanString(raw.createdAt, 40);
  if (!id || !routeName || vehicleType === null || fareRegular === null || !createdAt) return null;
  return {
    id,
    routeId: cleanString(raw.routeId, 120),
    routeCode: cleanString(raw.routeCode, 40),
    routeName,
    vehicleType,
    driverBodyNumber: cleanString(raw.driverBodyNumber, 60),
    fareRegular,
    note: cleanString(raw.note, 600),
    authorName: cleanString(raw.authorName, 100),
    createdAt
  };
}

export function sanitizeRideReport(raw: unknown): RideReport | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const kind = cleanString(raw.kind, 60);
  const description = cleanString(raw.description, 1000);
  const createdAtMs = validTime(raw.createdAtMs);
  if (!id || !kind || !description || createdAtMs === null) return null;
  return {
    id,
    kind,
    bodyNumber: cleanString(raw.bodyNumber, 60),
    routeName: cleanString(raw.routeName, 160),
    location: cleanString(raw.location, 200),
    description,
    createdAtMs
  };
}

export function sanitizeRouteIssue(raw: unknown): RouteIssue | null {
  if (!isRecord(raw)) return null;
  const id = validId(raw.id);
  const category = cleanString(raw.category, 60);
  const message = cleanString(raw.message, 1000);
  const createdAtMs = validTime(raw.createdAtMs);
  if (!id || !category || !message || createdAtMs === null) return null;
  const routeId = cleanString(raw.routeId, 120);
  return {
    id,
    routeId: routeId || null,
    routeName: cleanString(raw.routeName, 160),
    category,
    message,
    createdAtMs
  };
}

function sanitizeList<T extends { id: string }>(
  raw: unknown,
  one: (value: unknown) => T | null,
  limit: number
): T[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of raw) {
    if (out.length >= limit) break;
    const clean = one(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  return out;
}

export const sanitizeAdminPlaceList = (raw: unknown): MarinduquePlace[] =>
  sanitizeList(raw, sanitizeAdminPlace, 500);

export const sanitizePlaceCorrectionList = (raw: unknown): PlaceCorrection[] =>
  sanitizeList(raw, sanitizePlaceCorrection, PLACE_CORRECTION_LIMIT);

export const sanitizeAnnouncementList = (raw: unknown): WeatherAdminAnnouncement[] =>
  sanitizeList(raw, sanitizeAnnouncement, ANNOUNCEMENT_LIMIT);

export const sanitizeCommunityPostList = (raw: unknown): CommunityPost[] =>
  sanitizeList(raw, sanitizeCommunityPost, COMMUNITY_POST_LIMIT);

export const sanitizeFareReportList = (raw: unknown): FareReport[] =>
  sanitizeList(raw, sanitizeFareReport, REPORT_LIMIT);

export const sanitizeRideReportList = (raw: unknown): RideReport[] =>
  sanitizeList(raw, sanitizeRideReport, REPORT_LIMIT);

export const sanitizeRouteIssueList = (raw: unknown): RouteIssue[] =>
  sanitizeList(raw, sanitizeRouteIssue, REPORT_LIMIT);

/** Legacy local records that are not in Firestore yet. */
export function selectLegacyRecords<T extends { id: string }>(cloud: T[], legacy: T[]): T[] {
  const ids = new Set(cloud.map((item) => item.id));
  return legacy.filter((item) => !ids.has(item.id));
}

/** Legacy corrections that are missing from Firestore or resolved locally. */
export function selectLegacyPlaceCorrections(
  cloud: PlaceCorrection[],
  legacy: PlaceCorrection[]
): PlaceCorrection[] {
  const byId = new Map(cloud.map((item) => [item.id, item]));
  return legacy.filter((item) => {
    const existing = byId.get(item.id);
    if (!existing) return true;
    return existing.status === "pending" && item.status !== "pending";
  });
}

/** Migrated records win over an older cloud copy with the same id. */
export function mergeAdminRecords<T extends { id: string }>(cloud: T[], migrated: T[]): T[] {
  if (migrated.length === 0) return cloud;
  const migratedIds = new Set(migrated.map((item) => item.id));
  return [...migrated, ...cloud.filter((item) => !migratedIds.has(item.id))];
}

/** Keep optimistic local records that are not in the loaded Firestore list yet. */
export function mergeLoadedRecords<T extends { id: string }>(current: T[], loaded: T[]): T[] {
  const loadedIds = new Set(loaded.map((item) => item.id));
  const pending = current.filter((item) => !loadedIds.has(item.id));
  return pending.length > 0 ? [...pending, ...loaded] : loaded;
}
