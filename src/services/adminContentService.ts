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
  ADMIN_AUDIT_COLLECTION,
  ADMIN_AUDIT_LIMIT,
  ADMIN_CONTENT_COLLECTION,
  ADMIN_LEGACY_AUDIT_KEY,
  ADMIN_LEGACY_CONTENT_KEY,
  mergeAdminAudit,
  mergeAdminContent,
  selectLegacyAdminAudit,
  selectLegacyAdminContent,
  sanitizeAdminAuditList,
  sanitizeAdminContentList,
  type AdminAuditRecord,
  type AdminContentItem
} from "../utils/adminContentStore";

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
 * Load admin content drafts and audit history from Firestore.
 * Legacy on-device drafts/audit (old localStorage keys) are migrated once,
 * then removed from the device.
 */
export async function loadAdminData(): Promise<{
  content: AdminContentItem[];
  audit: AdminAuditRecord[];
}> {
  const [contentSnap, auditSnap] = await Promise.all([
    withFirestoreTimeout(getDocs(collection(db, ADMIN_CONTENT_COLLECTION)), "Admin content load"),
    withFirestoreTimeout(
      getDocs(
        query(
          collection(db, ADMIN_AUDIT_COLLECTION),
          orderBy("createdAtMs", "desc"),
          limit(ADMIN_AUDIT_LIMIT)
        )
      ),
      "Admin audit load"
    )
  ]);

  const cloudContent = sanitizeAdminContentList(
    contentSnap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
  );
  const cloudAudit = sanitizeAdminAuditList(
    auditSnap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
  );

  let migratedContent: AdminContentItem[] = [];
  const legacyContentRaw = readLegacyJson(ADMIN_LEGACY_CONTENT_KEY);
  if (legacyContentRaw !== null) {
    const legacyContent = sanitizeAdminContentList(legacyContentRaw);
    const pending = selectLegacyAdminContent(cloudContent, legacyContent);
    if (pending.length === 0) {
      clearLegacyKey(ADMIN_LEGACY_CONTENT_KEY);
    } else {
      try {
        await Promise.all(
          pending.map((item) =>
            withFirestoreTimeout(
              setDoc(doc(db, ADMIN_CONTENT_COLLECTION, item.id), item),
              "Admin content migration"
            )
          )
        );
        migratedContent = pending;
        clearLegacyKey(ADMIN_LEGACY_CONTENT_KEY);
      } catch {
        // Keep the legacy copy on this device; it retries on the next load.
      }
    }
  }

  let migratedAudit: AdminAuditRecord[] = [];
  const legacyAuditRaw = readLegacyJson(ADMIN_LEGACY_AUDIT_KEY);
  if (legacyAuditRaw !== null) {
    const legacyAudit = sanitizeAdminAuditList(legacyAuditRaw);
    const pending = selectLegacyAdminAudit(cloudAudit, legacyAudit);
    if (pending.length === 0) {
      clearLegacyKey(ADMIN_LEGACY_AUDIT_KEY);
    } else {
      try {
        await Promise.all(
          pending.map((entry) =>
            withFirestoreTimeout(
              setDoc(doc(db, ADMIN_AUDIT_COLLECTION, entry.id), entry),
              "Admin audit migration"
            )
          )
        );
        migratedAudit = pending;
        clearLegacyKey(ADMIN_LEGACY_AUDIT_KEY);
      } catch {
        // Keep the legacy copy on this device; it retries on the next load.
      }
    }
  }

  return {
    content: mergeAdminContent(cloudContent, migratedContent),
    audit: mergeAdminAudit(cloudAudit, migratedAudit)
  };
}

export async function saveAdminContentItem(item: AdminContentItem): Promise<void> {
  await withFirestoreTimeout(
    setDoc(doc(db, ADMIN_CONTENT_COLLECTION, item.id), item),
    "Admin content save"
  );
}

export async function deleteAdminContentItem(id: string): Promise<void> {
  await withFirestoreTimeout(
    deleteDoc(doc(db, ADMIN_CONTENT_COLLECTION, id)),
    "Admin content delete"
  );
}

export async function saveAdminAuditEntry(entry: AdminAuditRecord): Promise<void> {
  await withFirestoreTimeout(
    setDoc(doc(db, ADMIN_AUDIT_COLLECTION, entry.id), entry),
    "Admin audit save"
  );
}
