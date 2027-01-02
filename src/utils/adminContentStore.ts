/**
 * Pure helpers for the admin content drafts and admin audit log.
 * No Firebase imports here so the logic can be tested directly in Node.
 */

export type AdminContentStatus = "draft" | "published" | "archived";

export interface AdminContentVersion {
  title: string;
  body: string;
  savedAt: number;
}

export interface AdminContentItem {
  id: string;
  title: string;
  body: string;
  status: AdminContentStatus;
  versions: AdminContentVersion[];
  createdAt: number;
  updatedAt: number;
}

export interface AdminAuditRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actor: string;
  createdAtMs: number;
}

export const ADMIN_CONTENT_COLLECTION = "adminContent";
export const ADMIN_AUDIT_COLLECTION = "adminAuditLog";
export const ADMIN_LEGACY_CONTENT_KEY = "moryongo_admin_content_v1";
export const ADMIN_LEGACY_AUDIT_KEY = "moryongo_admin_audit_v1";
export const ADMIN_AUDIT_LIMIT = 200;
export const ADMIN_CONTENT_VERSION_LIMIT = 20;

const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{1,120}$/;
const CONTENT_STATUSES: readonly AdminContentStatus[] = ["draft", "published", "archived"];

function safeString(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.slice(0, maxLen) : "";
}

function safeTime(raw: unknown, fallback: number): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

export function isValidAdminDocId(raw: unknown): raw is string {
  return typeof raw === "string" && DOC_ID_PATTERN.test(raw);
}

export function sanitizeAdminContentItem(raw: unknown): AdminContentItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isValidAdminDocId(obj.id)) return null;
  const now = Date.now();
  const createdAt = safeTime(obj.createdAt, now);
  const updatedAt = safeTime(obj.updatedAt, createdAt);
  const status = CONTENT_STATUSES.includes(obj.status as AdminContentStatus)
    ? (obj.status as AdminContentStatus)
    : "draft";
  const versionsRaw = Array.isArray(obj.versions) ? obj.versions : [];
  const versions: AdminContentVersion[] = [];
  for (const version of versionsRaw.slice(0, ADMIN_CONTENT_VERSION_LIMIT)) {
    if (!version || typeof version !== "object") continue;
    const v = version as Record<string, unknown>;
    versions.push({
      title: safeString(v.title, 300),
      body: safeString(v.body, 20000),
      savedAt: safeTime(v.savedAt, updatedAt)
    });
  }
  return {
    id: obj.id,
    title: safeString(obj.title, 200),
    body: safeString(obj.body, 20000),
    status,
    versions,
    createdAt,
    updatedAt
  };
}

export function sanitizeAdminContentList(raw: unknown): AdminContentItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: AdminContentItem[] = [];
  for (const entry of raw) {
    const item = sanitizeAdminContentItem(entry);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function sanitizeAdminAuditRecord(raw: unknown): AdminAuditRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isValidAdminDocId(obj.id)) return null;
  const action = safeString(obj.action, 60).trim();
  const summary = safeString(obj.summary, 500).trim();
  if (!action || !summary) return null;
  return {
    id: obj.id,
    action,
    entityType: safeString(obj.entityType, 60).trim() || "unknown",
    entityId: safeString(obj.entityId, 120).trim() || "-",
    summary,
    actor: safeString(obj.actor, 200).trim() || "admin",
    createdAtMs: safeTime(obj.createdAtMs, Date.now())
  };
}

export function sanitizeAdminAuditList(raw: unknown): AdminAuditRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: AdminAuditRecord[] = [];
  for (const entry of raw) {
    const item = sanitizeAdminAuditRecord(entry);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function sortAdminContentDesc(items: AdminContentItem[]): AdminContentItem[] {
  return [...items].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Merge Firestore content with migrated entries; the newest copy of each id wins. */
export function mergeAdminContent(
  cloud: AdminContentItem[],
  extra: AdminContentItem[]
): AdminContentItem[] {
  const byId = new Map<string, AdminContentItem>();
  for (const item of [...cloud, ...extra]) {
    const existing = byId.get(item.id);
    if (!existing || item.updatedAt > existing.updatedAt) {
      byId.set(item.id, item);
    }
  }
  return sortAdminContentDesc([...byId.values()]);
}

/** Legacy local drafts that are missing from Firestore or newer than the cloud copy. */
export function selectLegacyAdminContent(
  cloud: AdminContentItem[],
  legacy: AdminContentItem[]
): AdminContentItem[] {
  const byId = new Map(cloud.map((item) => [item.id, item]));
  return legacy.filter((item) => {
    const existing = byId.get(item.id);
    return !existing || item.updatedAt > existing.updatedAt;
  });
}

/** Merge and sort audit entries, keeping only the newest entries up to the limit. */
export function mergeAdminAudit(
  cloud: AdminAuditRecord[],
  extra: AdminAuditRecord[],
  limit: number = ADMIN_AUDIT_LIMIT
): AdminAuditRecord[] {
  const byId = new Map<string, AdminAuditRecord>();
  for (const entry of [...cloud, ...extra]) {
    if (!byId.has(entry.id)) byId.set(entry.id, entry);
  }
  return [...byId.values()].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, limit);
}

/** Legacy local audit entries that are not in Firestore yet. */
export function selectLegacyAdminAudit(
  cloud: AdminAuditRecord[],
  legacy: AdminAuditRecord[]
): AdminAuditRecord[] {
  const ids = new Set(cloud.map((entry) => entry.id));
  return legacy.filter((entry) => !ids.has(entry.id));
}
