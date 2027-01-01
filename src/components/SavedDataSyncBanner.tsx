import React from "react";
import { useAuth } from "../context/AuthContext";
import { useMoryon } from "../context/MoryonContext";
import {
  getSavedDataSyncLabel,
  resolveSavedDataSyncState
} from "../utils/savedDataSync";
import { getAccountSyncErrorMessage } from "../utils/accountPersistence";

interface SavedDataSyncBannerProps {
  context: "preferences" | "saved" | "ride_logs";
}

/**
 * Compact status card for saved data and commuter preferences.
 * Shows a confirmed success state only after a server-confirmed sync.
 */
export const SavedDataSyncBanner: React.FC<SavedDataSyncBannerProps> = ({ context }) => {
  const {
    user,
    isSyncing,
    dataPendingChanges,
    dataSyncErrorKind,
    lastSuccessfulSyncAtMs,
    prefsSyncStatus,
    prefsSyncErrorKind,
    syncCloudData,
    retryPendingPrefsSync,
    retryPendingProfileSave
  } = useAuth();
  const { prefs } = useMoryon();
  const fil = prefs.language === "fil";
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  const signedIn = Boolean(user);
  const pending =
    dataPendingChanges || prefsSyncStatus === "pending" || prefsSyncStatus === "saving";
  const error = Boolean(dataSyncErrorKind) || prefsSyncStatus === "error";
  const syncing = isSyncing || prefsSyncStatus === "saving";

  const state = resolveSavedDataSyncState({
    signedIn,
    offline,
    syncing,
    error,
    pendingChanges: pending,
    lastConfirmedAtMs: lastSuccessfulSyncAtMs
  });

  const primaryLabel = getSavedDataSyncLabel(state, fil);
  const detail =
    signedIn && prefsSyncStatus === "error"
      ? getAccountSyncErrorMessage(prefsSyncErrorKind ?? "unknown", fil)
      : signedIn && dataSyncErrorKind && dataSyncErrorKind !== "auth_expired"
        ? getAccountSyncErrorMessage(dataSyncErrorKind, fil)
        : offline
          ? fil
            ? "Walang internet ngayon. Naka-save muna sa device ang mga pagbabago."
            : "You are offline. Changes are kept on this device for now."
          : signedIn
            ? context === "preferences"
              ? fil
                ? "Naka-backup sa iyong Google account ang mga preference."
                : "Preferences backup to your Google account."
              : context === "ride_logs"
                ? fil
                  ? "Naka-sync sa iyong Google account ang ride history kapag online."
                  : "Ride history syncs to your Google account when online."
                : fil
                  ? "Naka-sync sa iyong Google account ang saved places kapag online."
                  : "Saved places sync to your Google account when online."
            : fil
              ? "Naka-save sa device na ito. Mag-sign in para sa cloud backup."
              : "Saved on this device. Sign in for cloud backup.";

  const tone =
    state === "error"
      ? { color: "#b91c1c", background: "rgba(185,28,28,0.07)" }
      : state === "pending" || state === "syncing" || offline
        ? { color: "#b45309", background: "rgba(180,83,9,0.07)" }
        : { color: "#059669", background: "rgba(5,150,105,0.07)" };

  const icon =
    state === "error"
      ? "⚠️"
      : state === "syncing"
        ? "🔄"
        : state === "pending"
          ? "🕒"
          : offline
            ? "📴"
            : signedIn
              ? "☁️"
              : "📱";

  const handleRetry = () => {
    if (!signedIn) return;
    if (prefsSyncStatus === "pending" || prefsSyncStatus === "error") {
      void retryPendingPrefsSync();
    }
    if (dataPendingChanges || dataSyncErrorKind) {
      void syncCloudData(false);
    }
    void retryPendingProfileSave();
  };

  return (
    <div
      className="moryon-card pad-12 stack-6"
      data-testid="saved_data_sync_banner"
      role="status"
      aria-live="polite"
      style={{
        border: `1px solid ${tone.color}33`,
        background: tone.background,
        transition: "background 160ms ease, border-color 160ms ease"
      }}
    >
      <div className="row" style={{ gap: 8, alignItems: "center" }}>
        <span aria-hidden="true" style={{ fontSize: "1.05rem" }}>
          {icon}
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div
            className="title-sm"
            data-testid="saved_data_sync_status"
            style={{ fontSize: "0.8rem", color: tone.color }}
          >
            {primaryLabel}
          </div>
          <div className="body-sm" style={{ fontSize: "0.7rem", color: "var(--ink-soft)", lineHeight: 1.4 }}>
            {detail}
          </div>
        </div>
        {signedIn && (pending || error || dataPendingChanges) && (
          <button
            type="button"
            className="outline-btn"
            data-testid="saved_data_sync_retry_btn"
            disabled={syncing}
            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.74rem", flexShrink: 0 }}
            onClick={handleRetry}
          >
            {fil ? "↻ Subukan muli" : "↻ Retry"}
          </button>
        )}
      </div>
    </div>
  );
};
