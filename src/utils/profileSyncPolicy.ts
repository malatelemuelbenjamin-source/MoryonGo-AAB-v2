/**
 * Pure policy that decides how a loaded local profile backup and the cloud
 * Firestore profile document are reconciled on sign-in.
 *
 * Rules:
 * - No pending local edits: the cloud document is the source of truth.
 *   (Prevents stale local data from overwriting newer cloud data.)
 * - Pending local edits that are based on the current cloud revision
 *   (remote updatedAt is known and not newer than the base the local edits
 *    were made from): local pending edits are kept and retried.
 * - Pending local edits that conflict with a newer cloud revision, or whose
 *   base/remote timestamps are unknown: both versions are preserved (local
 *   copy goes to a conflict backup) and the cloud version is adopted. No
 *   automatic overwrite happens.
 */
export type ProfileSyncResolution =
  | "use_remote"
  | "use_local_pending"
  | "conflict_preserve_both";

export interface ProfileSyncResolutionInput {
  /** True only when the local backup has pending edits with known field names. */
  hasPendingLocalEdits: boolean;
  /** True for an old-format pending backup that lacks a field list. */
  legacyPendingWithoutFields?: boolean;
  /** Cloud `updatedAt` (ms) that the pending local edits were based on. 0 = unknown. */
  baseUpdatedAtMs: number;
  /** Current cloud `updatedAt` (ms). 0 = missing/unreadable. */
  remoteUpdatedAtMs: number;
}

export function resolveProfileSyncOnLoad(
  input: ProfileSyncResolutionInput
): ProfileSyncResolution {
  if (input.legacyPendingWithoutFields) {
    return "conflict_preserve_both";
  }
  if (!input.hasPendingLocalEdits) {
    return "use_remote";
  }
  if (!Number.isFinite(input.remoteUpdatedAtMs) || input.remoteUpdatedAtMs <= 0) {
    return "conflict_preserve_both";
  }
  if (
    Number.isFinite(input.baseUpdatedAtMs) &&
    input.baseUpdatedAtMs > 0 &&
    input.remoteUpdatedAtMs <= input.baseUpdatedAtMs
  ) {
    return "use_local_pending";
  }
  return "conflict_preserve_both";
}
