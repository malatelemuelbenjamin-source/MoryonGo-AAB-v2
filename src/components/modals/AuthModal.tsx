import React, { useEffect, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { type CommuterDiscountType, useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import type { MunicipalityName } from "../../types/weather";
import { isBundledAndroidWebView } from "../../utils/platform";
import { ModalHeader, ModalSheet } from "../ModalSheet";

const DISCOUNT_OPTIONS: readonly {
  id: CommuterDiscountType;
  labelEn: string;
  labelFil: string;
}[] = [
  { id: "regular", labelEn: "Regular", labelFil: "Regular" },
  { id: "student", labelEn: "Student (20%)", labelFil: "Estudyante (20%)" },
  { id: "senior", labelEn: "Senior (20%)", labelFil: "Senior (20%)" },
  { id: "pwd", labelEn: "PWD (20%)", labelFil: "PWD (20%)" }
];

const HOSTED_WEB_APP_URL =
  "https://ais-pre-2ko2bd4amfredkcsvmbryy-981582999054.asia-southeast1.run.app";

export const AuthModal: React.FC = () => {
  const { prefs, savedPlaces, rideLogs, closeModal } = useMoryon();
  const {
    user,
    profile,
    authReady,
    isSigningIn,
    isSyncing,
    authError,
    authErrorCode,
    lastSync,
    signInWithGoogle,
    signOutUser,
    updateProfileSettings,
    syncCloudData,
    clearAuthError
  } = useAuth();

  const fil = prefs.language === "fil";
  const isAndroidApk = isBundledAndroidWebView();
  const isEmbeddedIframe =
    typeof window !== "undefined" &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const externalBrowserUrl =
    isAndroidApk || typeof window === "undefined"
      ? HOSTED_WEB_APP_URL
      : window.location.href;
  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? "");
  const [discountType, setDiscountType] = useState<CommuterDiscountType>(
    profile?.discountType ?? (prefs.fareType === "discounted" ? "student" : "regular")
  );
  const [homeMuni, setHomeMuni] = useState<MunicipalityName>(profile?.homeMunicipality ?? "Boac");

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setDiscountType(profile.discountType);
      setHomeMuni(profile.homeMunicipality);
    }
  }, [profile]);

  const handleClose = () => {
    clearAuthError();
    closeModal();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = displayName.trim();
    if (!cleaned) return;
    await updateProfileSettings({
      displayName: cleaned,
      discountType,
      homeMunicipality: homeMuni,
      language: prefs.language === "fil" ? "fil" : "en"
    });
  };

  return (
    <ModalSheet onClose={handleClose}>
      <ModalHeader
        title={
          user
            ? fil
              ? "Account sa MoryonGo"
              : "MoryonGo Account"
            : fil
              ? "Mag-sign in sa MoryonGo"
              : "Sign in to MoryonGo"
        }
        subtitle={
          user
            ? fil
              ? "Naka-backup ang iyong profile, saved places, at ride logs"
              : "Sync your profile, saved places & ride logs across devices"
            : fil
              ? "Gamitin ang Google account para sa ligtas na cloud sync"
              : "Secure Google sign-in for cross-device commuter sync"
        }
        onClose={handleClose}
      />

      <div className="modal-body stack-12" data-testid="auth_modal_body">
        {authError && (
          <div
            className="gps-warning-box danger"
            role="alert"
            style={{ fontSize: "0.78rem", alignItems: "flex-start", flexDirection: "column", gap: 8 }}
          >
            <div className="row" style={{ width: "100%", alignItems: "center", gap: 8 }}>
              <span className="grow">{authError}</span>
              <button
                type="button"
                className="card-close-btn"
                aria-label="Dismiss error"
                onClick={clearAuthError}
              >
                ✕
              </button>
            </div>
            {(authErrorCode === "auth/popup-blocked" ||
              authErrorCode === "auth/unauthorized-domain" ||
              isAndroidApk) && (
              <div className="stack-8" style={{ width: "100%", fontSize: "0.73rem" }}>
                <div>
                  {isAndroidApk
                    ? fil
                      ? "Hindi pinapayagan ng Google ang OAuth popup sa loob ng built-in APK WebView. Pindutin ang button sa ibaba para mag-sign in sa Chrome/browser."
                      : "Google blocks sign-in popups inside embedded APK WebViews. Tap below to sign in using your phone's browser."
                    : fil
                      ? "I-click ang pop-up icon sa address bar ng browser at piliin ang Always allow pop-ups, o buksan ang app sa bagong tab."
                      : "Click the pop-up blocked icon in your browser's address bar and choose Always allow pop-ups, or open the app in a full tab."}
                </div>
                {(isEmbeddedIframe || isAndroidApk) && (
                  <a
                    href={externalBrowserUrl}
                    target={isAndroidApk ? undefined : "_blank"}
                    rel="noopener noreferrer"
                    className="outline-btn"
                    style={{
                      minHeight: 34,
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    {isAndroidApk
                      ? fil
                        ? "↗ Buksan sa Browser para Mag-sign in"
                        : "↗ Open in Browser to Sign In"
                      : fil
                        ? "↗ Buksan sa Bagong Tab para Mag-sign in"
                        : "↗ Open App in New Tab to Sign In"}
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {!authReady ? (
          <div className="moryon-card pad-14" style={{ textAlign: "center" }}>
            <div className="body-sm">
              {fil ? "Tinitingnan ang session…" : "Checking account session…"}
            </div>
          </div>
        ) : !user ? (
          <div className="stack-12">
            <div
              className="moryon-card pad-14 stack-10"
              style={{ background: "var(--surface-2)", textAlign: "center" }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  background: "var(--primary)",
                  color: "var(--on-primary)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.5rem",
                  fontWeight: 800,
                  margin: "0 auto"
                }}
              >
                M
              </div>
              <div className="title-md">
                {fil ? "I-save ang iyong biyahe sa cloud" : "Keep your Marinduque trips backed up"}
              </div>
              <div className="body-sm">
                {fil
                  ? "Automatic na ise-save ang iyong discount type (Regular, Student, Senior, PWD), home municipality, saved places, at ride logs. Maaari mo ring gamitin ang app kahit walang account."
                  : "Back up your fare discount type (Regular, Student, Senior, PWD), home municipality, saved places, and ride history. Offline guest mode remains always available."}
              </div>

              <div
                className="row"
                style={{
                  justifyContent: "center",
                  gap: 10,
                  flexWrap: "wrap",
                  fontSize: "0.74rem",
                  color: "var(--ink-soft)"
                }}
              >
                <span>📍 {savedPlaces.length} saved places</span>
                <span>•</span>
                <span>🧾 {rideLogs.length} ride logs ready</span>
              </div>

              <div className="stack-8">
                <button
                  type="button"
                  data-testid="auth_google_signin_btn"
                  disabled={isSigningIn}
                  onClick={() => void signInWithGoogle()}
                  style={{
                    minHeight: 44,
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid var(--line)",
                    background: "#ffffff",
                    color: "#1f2937",
                    fontWeight: 700,
                    fontSize: "0.9rem",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    cursor: isSigningIn ? "wait" : "pointer",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.08)"
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.0 24.0 0 0 0 0 21.56l7.98-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>
                    {isSigningIn
                      ? fil
                        ? "Nag-sa-sign in…"
                        : "Signing in…"
                      : fil
                        ? "Magpatuloy gamit ang Google"
                        : "Continue with Google"}
                  </span>
                </button>
                {isAndroidApk && (
                  <a
                    href={HOSTED_WEB_APP_URL}
                    rel="noopener noreferrer"
                    className="body-sm"
                    style={{
                      fontSize: "0.74rem",
                      color: "var(--primary)",
                      textDecoration: "underline",
                      display: "inline-block"
                    }}
                  >
                    {fil
                      ? "↗ Buksan sa Chrome/Browser kung hindi nagbukas ang Google popup"
                      : "↗ Open in Chrome/Browser for full Google Cloud Sync"}
                  </a>
                )}
                {!isAndroidApk && isEmbeddedIframe && typeof window !== "undefined" && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="body-sm"
                    style={{
                      fontSize: "0.72rem",
                      color: "var(--primary)",
                      textDecoration: "underline",
                      display: "inline-block"
                    }}
                  >
                    {fil
                      ? "Na-block ang popup sa preview? Buksan sa bagong tab para mag-sign in ↗"
                      : "Popup blocked in preview? Open in a new tab to sign in ↗"}
                  </a>
                )}
              </div>
            </div>

            <button type="button" className="outline-btn" onClick={handleClose}>
              {fil ? "Kanselahin (Ituloy bilang Guest)" : "Cancel (Continue as Guest)"}
            </button>
          </div>
        ) : (
          <div className="stack-12">
            {/* Signed-in user header */}
            <div
              className="moryon-card pad-12 row"
              style={{ background: "var(--surface-2)", gap: 12, alignItems: "center" }}
            >
              {profile?.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: "50%",
                    objectFit: "cover",
                    border: "2px solid var(--primary)",
                    flexShrink: 0
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: "50%",
                    background: "var(--primary)",
                    color: "var(--on-primary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 800,
                    fontSize: "1.1rem",
                    flexShrink: 0
                  }}
                >
                  {(profile?.displayName || user.email || "M").slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="grow" style={{ minWidth: 0 }}>
                <div
                  className="title-sm"
                  style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                >
                  {profile?.displayName || user.displayName || "Marinduque Commuter"}
                </div>
                <div
                  className="body-sm"
                  style={{
                    fontSize: "0.74rem",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  {profile?.email || user.email || ""}
                </div>
                <div className="row" style={{ gap: 6, marginTop: 3, flexWrap: "wrap" }}>
                  <span className="status-pill active" style={{ fontSize: "0.62rem" }}>
                    ● {fil ? "Verified na Google" : "Verified Google"}
                  </span>
                  <span className="layer-count-pill" style={{ textTransform: "capitalize" }}>
                    {profile?.role || "commuter"}
                  </span>
                </div>
              </div>
            </div>

            {/* Editable commuter profile */}
            <form className="moryon-card pad-12 stack-10" onSubmit={(e) => void handleSaveProfile(e)}>
              <div className="label-xs">
                {fil ? "COMMUTER PROFILE AT PAMASAHE" : "COMMUTER PROFILE & FARE PREFERENCE"}
              </div>
              <label className="stack-4">
                <span className="label-xs">{fil ? "PANGALAN" : "DISPLAY NAME"}</span>
                <input
                  type="text"
                  className="field-input"
                  maxLength={100}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Juan Dela Cruz"
                />
              </label>

              <div className="stack-4">
                <span className="label-xs">{fil ? "KATEGORYA NG DISKWENTO" : "DISCOUNT CATEGORY"}</span>
                <div className="pref-pill-group">
                  {DISCOUNT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`pref-pill${discountType === opt.id ? " active" : ""}`}
                      onClick={() => setDiscountType(opt.id)}
                    >
                      {fil ? opt.labelFil : opt.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              <label className="stack-4">
                <span className="label-xs">{fil ? "BAYANG TIRAHAN" : "HOME MUNICIPALITY"}</span>
                <select
                  className="field-input"
                  value={homeMuni}
                  onChange={(e) => setHomeMuni(e.target.value as MunicipalityName)}
                >
                  {MUNI_CENTERS.map(([mName]) => (
                    <option key={mName} value={mName}>
                      {mName}, Marinduque
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                className="crimson-btn"
                disabled={isSyncing || !displayName.trim()}
                style={{ minHeight: 38 }}
              >
                {isSyncing
                  ? fil
                    ? "Sine-save…"
                    : "Saving…"
                  : fil
                    ? "I-save ang Profile"
                    : "Save Profile"}
              </button>
            </form>

            {/* Cloud sync box */}
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div className="row-between">
                <div className="label-xs">{fil ? "CLOUD SYNC" : "CLOUD BACKUP & SYNC"}</div>
                <span className="body-sm" style={{ fontSize: "0.7rem" }}>
                  {savedPlaces.length} places · {rideLogs.length} logs
                </span>
              </div>
              {lastSync && (
                <div className="body-sm" style={{ fontSize: "0.72rem", color: "#059669" }}>
                  ✓ {fil ? "Huling na-sync" : "Last synced"}{" "}
                  {new Date(lastSync.syncedAtMs).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                  })}{" "}
                  · ↑{lastSync.placesUploaded + lastSync.logsUploaded} ↓
                  {lastSync.placesDownloaded + lastSync.logsDownloaded}
                </div>
              )}
              <button
                type="button"
                className="outline-btn"
                data-testid="auth_sync_now_btn"
                disabled={isSyncing}
                style={{ minHeight: 36 }}
                onClick={() => void syncCloudData(false)}
              >
                {isSyncing
                  ? fil
                    ? "Nag-si-sync sa cloud…"
                    : "Syncing with cloud…"
                  : fil
                    ? "↻ I-sync ang Saved Places & Ride Logs"
                    : "↻ Sync Saved Places & Ride Logs"}
              </button>
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="outline-btn danger grow"
                data-testid="auth_signout_btn"
                onClick={() => void signOutUser()}
              >
                {fil ? "Mag-sign out" : "Sign Out"}
              </button>
              <button type="button" className="outline-btn grow" onClick={handleClose}>
                {fil ? "Isara" : "Close"}
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
