import React, { useEffect, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { type CommuterDiscountType, useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import type { MunicipalityName } from "../../types/weather";
import {
  buildAndroidBrowserIntentUri,
  buildBrowserAuthIntentUrl
} from "../../services/androidAuthFallback";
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
    popupBlockedDetected,
    browserFallbackUrl,
    apkSigningSha1,
    apkReturnUrl,
    lastSync,
    signInWithGoogle,
    signInWithGoogleRedirect,
    openBrowserAuthFallback,
    signOutUser,
    updateProfileSettings,
    syncCloudData,
    clearAuthError
  } = useAuth();
  const [sha1Copied, setSha1Copied] = useState(false);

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
  const resolvedBrowserAuthUrl =
    browserFallbackUrl ||
    buildBrowserAuthIntentUrl({
      isAndroidApk,
      currentHref: typeof window !== "undefined" ? window.location.href : undefined
    });
  const hasPendingApkCallback =
    !isAndroidApk &&
    !apkReturnUrl &&
    typeof window !== "undefined" &&
    (() => {
      try {
        const raw = window.sessionStorage.getItem("moryongo_apk_callback_state");
        if (!raw) return false;
        const parsed = JSON.parse(raw) as { state?: string; savedAtMs?: number };
        return (
          Boolean(parsed?.state) &&
          typeof parsed.savedAtMs === "number" &&
          Date.now() - parsed.savedAtMs <= 15 * 60_000
        );
      } catch {
        return false;
      }
    })();
  const browserIntentHref = isAndroidApk
    ? buildAndroidBrowserIntentUri(resolvedBrowserAuthUrl)
    : resolvedBrowserAuthUrl;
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
        {apkReturnUrl && !isAndroidApk && (
          <div className="auth-browser-fallback-card" data-testid="auth_apk_return_card">
            <div className="auth-browser-fallback-copy">
              {fil
                ? "✓ Kumpleto na ang Google Sign-In! Bumabalik na sa MoryonGo app…"
                : "✓ Google Sign-In complete! Returning you to the MoryonGo app…"}
            </div>
            <a href={apkReturnUrl} className="auth-browser-intent-btn">
              <span className="auth-browser-intent-icon" aria-hidden="true">
                ↩
              </span>
              <span>
                {fil ? "Bumalik sa MoryonGo App" : "Return to MoryonGo App"}
              </span>
            </a>
          </div>
        )}
        {hasPendingApkCallback && user && (
          <div className="auth-browser-fallback-card" data-testid="auth_apk_reauth_card">
            <div className="auth-browser-fallback-copy">
              {fil
                ? "Naka-sign in ka na sa browser na ito. Pindutin sa ibaba para kumpirmahin ang Google account at bumalik sa MoryonGo app."
                : "You are already signed in on this browser. Tap below to confirm your Google account and return to the MoryonGo app."}
            </div>
            <button
              type="button"
              className="auth-browser-intent-btn"
              disabled={isSigningIn}
              onClick={() => void signInWithGoogle()}
            >
              <span className="auth-browser-intent-icon" aria-hidden="true">
                ↩
              </span>
              <span>
                {isSigningIn
                  ? fil
                    ? "Nag-a-authorize…"
                    : "Authorizing…"
                  : fil
                    ? "Ipadala ang Sign-In sa MoryonGo App"
                    : "Authorize & Return to MoryonGo App"}
              </span>
            </button>
          </div>
        )}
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
            {authErrorCode === "auth/unauthorized-domain" && !isAndroidApk && (
              <div
                className="auth-browser-fallback-card"
                data-testid="auth_unauthorized_domain_help"
              >
                <div className="auth-browser-fallback-copy">
                  {fil
                    ? "I-add ang eksaktong hostname sa itaas (halimbawa: www.moryongo.online) sa Firebase Console → Authentication → Settings → Authorized domains, tapos i-refresh ang page."
                    : "Add the exact hostname shown above (for example: www.moryongo.online) under Firebase Console → Authentication → Settings → Authorized domains, then refresh this page."}
                </div>
              </div>
            )}
            {authErrorCode !== "auth/unauthorized-domain" &&
              (popupBlockedDetected ||
                Boolean(browserFallbackUrl) ||
                authErrorCode === "auth/popup-blocked" ||
                authErrorCode === "auth/popup-closed-by-user" ||
                authErrorCode === "auth/cancelled-popup-request" ||
                authErrorCode === "auth/web-storage-unsupported" ||
                authErrorCode === "auth/native-unavailable" ||
                authErrorCode === "auth/native-credential-error" ||
                authErrorCode === "auth/native-timeout") && (
              <div
                className="auth-browser-fallback-card"
                data-testid="auth_browser_fallback_prompt"
              >
                <div className="auth-browser-fallback-copy">
                  {isAndroidApk
                    ? fil
                      ? "Gamitin ang ligtas na browser authentication link sa ibaba para mag-sign in gamit ang browser ng iyong telepono (walang WebView popup)."
                      : "Use the browser authentication intent below to sign in securely with your phone's browser without embedded WebView popups."
                    : isEmbeddedIframe
                      ? fil
                        ? "Na-block o nagsara ang popup sa preview frame. Buksan ang app sa bagong tab para mag-sign in nang maayos."
                        : "Popups inside embedded previews can close automatically. Open the app in a full browser tab below to sign in."
                      : fil
                        ? "Na-block o nagsara ang Google popup sa browser na ito. Mag-sign in direkta sa tab na ito nang walang popup."
                        : "Google popup was blocked or closed in this browser. Sign in directly in this tab without a popup."}
                </div>
                {!isAndroidApk && !isEmbeddedIframe ? (
                  <button
                    type="button"
                    data-testid="auth_redirect_fallback_btn"
                    disabled={isSigningIn}
                    onClick={() => void signInWithGoogleRedirect()}
                    className="auth-browser-intent-btn"
                  >
                    <span className="auth-browser-intent-icon" aria-hidden="true">
                      →
                    </span>
                    <span>
                      {fil
                        ? "Mag-sign in Dito (Walang Popup)"
                        : "Sign In in This Tab (No Popup)"}
                    </span>
                  </button>
                ) : (
                  <a
                    href={browserIntentHref}
                    target={isAndroidApk ? undefined : "_blank"}
                    rel="noopener noreferrer"
                    data-testid="auth_browser_intent_link"
                    aria-label={
                      isAndroidApk
                        ? fil
                          ? "Mag-sign in gamit ang browser ng telepono"
                          : "Sign in using your phone browser"
                        : fil
                          ? "Buksan sa bagong tab para mag-sign in"
                          : "Open app in new tab to sign in"
                    }
                    onClick={(e) => {
                      if (isAndroidApk && openBrowserAuthFallback()) {
                        e.preventDefault();
                      }
                    }}
                    className="auth-browser-intent-btn"
                  >
                    <span className="auth-browser-intent-icon" aria-hidden="true">
                      ↗
                    </span>
                    <span>
                      {isAndroidApk
                        ? fil
                          ? "Mag-sign in gamit ang Phone Browser"
                          : "Sign In via Phone Browser (Returns to App)"
                        : fil
                          ? "Buksan sa Bagong Tab para Mag-sign in"
                          : "Open App in New Tab to Sign In"}
                    </span>
                  </a>
                )}
                {isAndroidApk && apkSigningSha1 && (
                  <div
                    className="stack-6"
                    style={{
                      width: "100%",
                      paddingTop: 8,
                      borderTop: "1px dashed var(--border)",
                      fontSize: "0.72rem",
                      textAlign: "left"
                    }}
                  >
                    <div style={{ color: "var(--ink-soft)", lineHeight: 1.35 }}>
                      {fil
                        ? "SHA-1 ng build na ito (ilagay sa Firebase Console > gen-lang-client-0478259006 > moryonGoPh.app):"
                        : "Build SHA-1 (add in Firebase Console > gen-lang-client-0478259006 > moryonGoPh.app):"}
                    </div>
                    <code
                      style={{
                        display: "block",
                        width: "100%",
                        wordBreak: "break-all",
                        userSelect: "all",
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        padding: "6px 8px",
                        borderRadius: 8,
                        fontSize: "0.68rem",
                        lineHeight: 1.35
                      }}
                    >
                      {apkSigningSha1}
                    </code>
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ minHeight: 34, padding: "4px 12px", fontSize: "0.74rem" }}
                      onClick={() => {
                        void navigator.clipboard?.writeText(apkSigningSha1).then(() => {
                          setSha1Copied(true);
                          window.setTimeout(() => setSha1Copied(false), 2200);
                        });
                      }}
                    >
                      {sha1Copied ? (fil ? "✓ Nakopya ang SHA-1" : "✓ SHA-1 Copied") : fil ? "Kopyahin ang SHA-1" : "Copy SHA-1"}
                    </button>
                  </div>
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
                  className="auth-google-btn"
                  disabled={isSigningIn}
                  onClick={() => void signInWithGoogle()}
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
                {!isAndroidApk && isEmbeddedIframe && typeof window !== "undefined" && (
                  <a
                    href={resolvedBrowserAuthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="auth-inline-fallback-link"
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
