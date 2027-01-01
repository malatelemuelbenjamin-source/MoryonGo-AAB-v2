import React, { useEffect, useMemo, useRef, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { type CommuterDiscountType, useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import { app } from "../../firebase";
import type { MunicipalityName } from "../../types/weather";
import {
  buildAndroidBrowserIntentUri,
  buildBrowserAuthIntentUrl
} from "../../services/androidAuthFallback";
import { processAvatarImageFile } from "../../utils/avatarUpload";
import { isValidHomeCoords, normalizeHomeCoords } from "../../utils/homeOrigin";
import {
  formatAccountDate,
  getAccountSyncErrorMessage
} from "../../utils/accountPersistence";
import {
  buildProfileFormDraft,
  buildProfileUpdatePatch,
  classifyGeolocationError,
  getGpsErrorMessage,
  hasProfileFormChanges,
  resolveEffectiveStartingPoint,
  validateDisplayName,
  validateLocationPair,
  type ProfileFormDraft
} from "../../utils/profileFormValidation";
import { isBundledAndroidWebView } from "../../utils/platform";
import { ModalHeader, ModalSheet } from "../ModalSheet";

const DISCOUNT_OPTIONS: readonly {
  id: CommuterDiscountType;
  labelEn: string;
  labelFil: string;
}[] = [
  { id: "regular", labelEn: "Regular", labelFil: "Regular" },
  { id: "student", labelEn: "Student", labelFil: "Estudyante" },
  { id: "senior", labelEn: "Senior Citizen", labelFil: "Senior" },
  { id: "pwd", labelEn: "PWD", labelFil: "PWD" }
];

export const AuthModal: React.FC = () => {
  const { prefs, savedPlaces, rideLogs, allBarangays, closeModal } = useMoryon();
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
    lastSuccessfulSyncAtMs,
    isSavingProfile,
    profileSyncStatus,
    profileSyncErrorKind,
    pendingProfileChanges,
    prefsSyncStatus,
    prefsSyncErrorKind,
    dataPendingChanges,
    dataSyncErrorKind,
    retryPendingProfileSave,
    retryPendingPrefsSync,
    signInWithGoogle,
    signInWithGoogleRedirect,
    openBrowserAuthFallback,
    signOutUser,
    updateProfileSettings,
    syncCloudData,
    clearAuthError
  } = useAuth();
  const [sha1Copied, setSha1Copied] = useState(false);
  const [domainCopied, setDomainCopied] = useState(false);
  const currentHost = typeof window !== "undefined" ? window.location.hostname : "";
  const firebaseProjectId = app.options.projectId || "gen-lang-client-0478259006";
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`;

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
  const isSaving = isSyncing || isSavingProfile;
  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? "");
  const [discountType, setDiscountType] = useState<CommuterDiscountType>(
    profile?.discountType ?? (prefs.fareType === "discounted" ? "student" : "regular")
  );
  const [homeMuni, setHomeMuni] = useState<MunicipalityName>(profile?.homeMunicipality ?? "Boac");
  const [homeBarangay, setHomeBarangay] = useState<string>(profile?.homeBarangay ?? "");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(
    profile ? normalizeHomeCoords(profile.homeLat, profile.homeLng) : null
  );
  const [gpsCleared, setGpsCleared] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsStatusKind, setGpsStatusKind] = useState<"info" | "success" | "error">("info");
  const [gpsBusy, setGpsBusy] = useState(false);
  const [savedBaseline, setSavedBaseline] = useState<ProfileFormDraft | null>(
    profile ? buildProfileFormDraft(profile) : null
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<string | null>(null);
  const [avatarRemoveConfirm, setAvatarRemoveConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const baselineRef = useRef<ProfileFormDraft | null>(savedBaseline);
  const draftRef = useRef<ProfileFormDraft | null>(null);

  const muniBarangays = useMemo(
    () =>
      allBarangays
        .filter((b) => b.municipality === homeMuni)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allBarangays, homeMuni]
  );

  const draft = useMemo<ProfileFormDraft>(
    () => ({
      displayName,
      discountType,
      homeMunicipality: homeMuni,
      homeBarangay: homeBarangay.trim(),
      homeLat: gpsCoords ? gpsCoords.lat : null,
      homeLng: gpsCoords ? gpsCoords.lng : null
    }),
    [displayName, discountType, homeMuni, homeBarangay, gpsCoords]
  );
  draftRef.current = draft;

  const nameValidation = useMemo(() => validateDisplayName(displayName), [displayName]);
  const locationValidation = useMemo(
    () =>
      validateLocationPair(
        homeMuni,
        homeBarangay,
        muniBarangays.map((b) => b.name)
      ),
    [homeMuni, homeBarangay, muniBarangays]
  );
  const hasUnsavedChanges = savedBaseline ? hasProfileFormChanges(draft, savedBaseline) : false;

  useEffect(() => {
    if (!profile) {
      hydratedUidRef.current = null;
      baselineRef.current = null;
      setSavedBaseline(null);
      return;
    }
    const nextBaseline = buildProfileFormDraft(profile);
    const uidChanged = hydratedUidRef.current !== profile.uid;
    const currentDraft = draftRef.current;
    const currentBaseline = baselineRef.current;
    const draftIsClean =
      !currentDraft || !currentBaseline || !hasProfileFormChanges(currentDraft, currentBaseline);
    if (!uidChanged && !draftIsClean) return;
    hydratedUidRef.current = profile.uid;
    baselineRef.current = nextBaseline;
    setSavedBaseline(nextBaseline);
    setDisplayName(nextBaseline.displayName);
    setDiscountType(nextBaseline.discountType);
    setHomeMuni(nextBaseline.homeMunicipality);
    setHomeBarangay(nextBaseline.homeBarangay);
    setGpsCoords(normalizeHomeCoords(nextBaseline.homeLat, nextBaseline.homeLng));
    setGpsCleared(false);
    if (uidChanged) {
      // New account or fresh session: drop every draft/transient state from the previous account.
      setGpsStatus(null);
      setGpsStatusKind("info");
      setGpsBusy(false);
      setFormError(null);
      setAvatarBusy(false);
      setAvatarProgress(0);
      setAvatarError(null);
      setAvatarNotice(null);
      setPendingAvatarPreview(null);
      setAvatarRemoveConfirm(false);
      setCloseConfirmOpen(false);
    }
  }, [profile]);

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [profile?.avatarDataUrl, profile?.photoURL, pendingAvatarPreview]);

  const handleClose = () => {
    if (user && hasUnsavedChanges) {
      setCloseConfirmOpen(true);
      return;
    }
    clearAuthError();
    closeModal();
  };

  const handleDiscardAndClose = () => {
    setCloseConfirmOpen(false);
    clearAuthError();
    closeModal();
  };

  const handleCancelEdit = () => {
    if (!savedBaseline || isSaving || avatarBusy) return;
    baselineRef.current = savedBaseline;
    setDisplayName(savedBaseline.displayName);
    setDiscountType(savedBaseline.discountType);
    setHomeMuni(savedBaseline.homeMunicipality);
    setHomeBarangay(savedBaseline.homeBarangay);
    setGpsCoords(normalizeHomeCoords(savedBaseline.homeLat, savedBaseline.homeLng));
    setGpsCleared(false);
    setGpsStatus(null);
    setGpsStatusKind("info");
    setFormError(null);
    setAvatarRemoveConfirm(false);
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (avatarBusy || isSavingProfile || isSyncing) return;
    setAvatarError(null);
    setAvatarNotice(null);
    setAvatarRemoveConfirm(false);
    setPendingAvatarPreview(null);
    setAvatarBusy(true);
    setAvatarProgress(15);
    try {
      await Promise.resolve();
      setAvatarProgress(45);
      const processed = await processAvatarImageFile(file);
      setAvatarProgress(70);
      if (!processed.ok) {
        setAvatarError(fil ? processed.errorFil : processed.errorEn);
        return;
      }
      // Show a preview first. The saved profile photo changes only after confirmation.
      setPendingAvatarPreview(processed.dataUrl);
      setAvatarProgress(100);
      setAvatarNotice(
        fil
          ? "Handa na ang preview. Pindutin ang “Gamitin ang photo na ito” para i-save."
          : "Preview ready. Tap “Use this photo” to save it."
      );
    } catch {
      setAvatarError(
        fil
          ? "Hindi mabasa ang napiling larawan. Subukan ang ibang larawan."
          : "Could not read the selected photo. Please try another image."
      );
    } finally {
      setAvatarBusy(false);
      setAvatarProgress(0);
    }
  };

  const handleConfirmAvatarPreview = async () => {
    if (!pendingAvatarPreview) return;
    if (avatarBusy || isSavingProfile || isSyncing) return;
    setAvatarError(null);
    setAvatarNotice(null);
    setAvatarBusy(true);
    setAvatarProgress(85);
    try {
      const result = await updateProfileSettings({ avatarDataUrl: pendingAvatarPreview });
      if (result === "unauthenticated" || result === "error") {
        setAvatarError(
          fil
            ? "Hindi ma-save ang bagong photo ngayon. Naka-preserve ang dating photo. Subukan muli."
            : "Could not save the new photo right now. Your current photo is preserved. Please try again."
        );
      } else if (result === "conflict") {
        setPendingAvatarPreview(null);
        setAvatarImgFailed(false);
        setAvatarNotice(
          fil
            ? "May bagong pagbabago mula sa ibang device. Nai-load ito, at hiwalay na naka-backup ang iyong photo."
            : "Newer changes from another device were loaded. Your photo change was kept in a separate backup."
        );
      } else if (result === "pending") {
        setPendingAvatarPreview(null);
        setAvatarImgFailed(false);
        setAvatarNotice(
          fil
            ? "Naka-save sa device ang bagong photo. Hinihintay ang sync."
            : "New photo saved on this device. Waiting for sync."
        );
      } else {
        setPendingAvatarPreview(null);
        setAvatarImgFailed(false);
        setAvatarNotice(
          fil
            ? "✓ Nai-save na ang iyong bagong profile photo!"
            : "✓ New profile photo saved!"
        );
      }
    } finally {
      setAvatarBusy(false);
      setAvatarProgress(0);
    }
  };

  const handleCancelAvatarPreview = () => {
    if (avatarBusy) return;
    setPendingAvatarPreview(null);
    setAvatarError(null);
    setAvatarNotice(null);
  };

  const handleRequestRemoveAvatar = () => {
    if (avatarBusy || isSavingProfile || isSyncing) return;
    setAvatarError(null);
    setAvatarNotice(null);
    setAvatarRemoveConfirm(true);
  };

  const handleRemoveCustomAvatar = async () => {
    if (avatarBusy || isSavingProfile || isSyncing) return;
    setAvatarError(null);
    setAvatarNotice(null);
    setAvatarBusy(true);
    try {
      const result = await updateProfileSettings({ avatarDataUrl: null });
      setAvatarRemoveConfirm(false);
      setAvatarImgFailed(false);
      if (result === "pending") {
        setAvatarNotice(
          fil
            ? "Tinanggal ang photo sa device na ito. Hinihintay ang sync."
            : "Photo removed on this device. Waiting for sync."
        );
      } else if (result === "conflict") {
        setAvatarNotice(
          fil
            ? "May bagong pagbabago mula sa ibang device. Nai-load ito, at hiwalay na naka-backup ang iyong pagtanggal ng photo."
            : "Newer changes from another device were loaded. Your photo removal was kept in a separate backup."
        );
      } else if (result === "error" || result === "unauthenticated") {
        setAvatarError(
          fil
            ? "Hindi ma-sync ngayon. Naka-preserve ang dating photo. Subukan muli."
            : "Could not sync right now. Your current photo is preserved. Please try again."
        );
      } else {
        setAvatarNotice(fil ? "Tinanggal ang custom photo." : "Custom photo removed.");
      }
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (gpsBusy) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatusKind("error");
      setGpsStatus(
        fil
          ? "Hindi available ang GPS sa device na ito. Pumili na lang ng barangay."
          : "GPS is not available on this device. Pick a barangay instead."
      );
      return;
    }
    setGpsBusy(true);
    setGpsStatusKind("info");
    setGpsStatus(
      fil
        ? "Hinihiling ang location permission para sa iyong pribadong starting point…"
        : "Requesting location permission for your private starting point…"
    );
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const { latitude, longitude } = pos.coords;
        if (!isValidHomeCoords(latitude, longitude)) {
          setGpsStatusKind("error");
          setGpsStatus(
            fil
              ? "Hindi valid ang nakuhang GPS. Pumili ng barangay."
              : "Invalid GPS coordinates received. Please choose a barangay."
          );
          return;
        }
        const normalized = normalizeHomeCoords(latitude, longitude);
        setGpsCoords(normalized ? { lat: normalized.lat, lng: normalized.lng } : { lat: latitude, lng: longitude });
        setGpsCleared(false);
        setGpsStatusKind("success");
        setGpsStatus(
          fil
            ? "✓ Nakuha ang iyong sariling lokasyon! Pindutin ang I-save ang Profile."
            : "✓ Private starting location captured! Tap Save Profile to confirm."
        );
      },
      (err) => {
        setGpsBusy(false);
        setGpsStatusKind("error");
        setGpsStatus(getGpsErrorMessage(classifyGeolocationError(err?.code), fil));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleClearStartingPoint = () => {
    if (gpsBusy) return;
    setGpsCoords(null);
    setGpsCleared(true);
    setGpsStatusKind("info");
    setGpsStatus(
      fil
        ? "Tinanggal ang starting point. Pindutin ang I-save ang Profile para kumpirmahin."
        : "Starting point cleared. Tap Save Profile to confirm."
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !savedBaseline) return;
    if (isSaving || avatarBusy || gpsBusy) return;
    setFormError(null);
    const nameCheck = validateDisplayName(displayName);
    const locationCheck = validateLocationPair(
      homeMuni,
      homeBarangay,
      muniBarangays.map((b) => b.name)
    );
    if (!nameCheck.ok || !locationCheck.ok) {
      setFormError(
        fil
          ? "Pakumpletuhin ang mga kinakailangang field."
          : "Please complete the required fields."
      );
      return;
    }
    if (!hasProfileFormChanges(draft, savedBaseline)) return;

    const brgyMatch = homeBarangay
      ? muniBarangays.find((b) => b.name === homeBarangay)
      : undefined;
    const brgyCoords = brgyMatch ? normalizeHomeCoords(brgyMatch.lat, brgyMatch.lng) : null;
    const center = MUNI_CENTERS.find(([mName]) => mName === homeMuni) ?? MUNI_CENTERS[0];
    const effectiveCoords = resolveEffectiveStartingPoint({
      gpsCoords,
      gpsCleared,
      locationChanged:
        homeMuni !== savedBaseline.homeMunicipality ||
        homeBarangay.trim() !== savedBaseline.homeBarangay.trim(),
      baselineHomeLat: savedBaseline.homeLat,
      baselineHomeLng: savedBaseline.homeLng,
      barangayCoords: brgyCoords ? { lat: brgyCoords.lat, lng: brgyCoords.lng } : null,
      municipalityCenter: { lat: center[1], lng: center[2] }
    });
    const effectiveDraft: ProfileFormDraft = {
      displayName: nameCheck.value,
      discountType,
      homeMunicipality: homeMuni,
      homeBarangay: homeBarangay.trim(),
      homeLat: effectiveCoords ? effectiveCoords.lat : null,
      homeLng: effectiveCoords ? effectiveCoords.lng : null
    };
    // Only changed fields are sent; untouched cloud fields stay intact.
    const patch = buildProfileUpdatePatch(effectiveDraft, savedBaseline);
    if (Object.keys(patch).length === 0) {
      setDisplayName(nameCheck.value);
      return;
    }
    const result = await updateProfileSettings(patch);
    if (result === "synced" || result === "pending") {
      baselineRef.current = effectiveDraft;
      setSavedBaseline(effectiveDraft);
      setDisplayName(effectiveDraft.displayName);
      setGpsCoords(normalizeHomeCoords(effectiveDraft.homeLat, effectiveDraft.homeLng));
      setGpsCleared(false);
      setGpsStatus(null);
      setGpsStatusKind("info");
    } else if (result === "conflict") {
      // Cloud data is newer: the profile reloads from the cloud and the local draft is
      // preserved in a separate conflict backup. Reset hydration so the form reloads.
      hydratedUidRef.current = null;
      setFormError(
        fil
          ? "May bagong pagbabago mula sa ibang device. Nai-load ito, at hiwalay na naka-backup ang iyong mga pagbabago."
          : "Newer changes from another device were loaded. Your edits were kept in a separate backup."
      );
    } else if (result === "error" || result === "unauthenticated") {
      // Keep the draft so the user can retry without retyping.
      setFormError(
        fil ? "Hindi ma-sync. Pakisubukang muli." : "Unable to sync. Please try again."
      );
    } else if (result === "noop") {
      baselineRef.current = effectiveDraft;
      setSavedBaseline(effectiveDraft);
    }
  };

  const avatarDisplaySrc =
    pendingAvatarPreview || profile?.avatarDataUrl || profile?.photoURL || null;
  const providerIds = (user?.providerData ?? [])
    .map((provider) => provider.providerId)
    .filter((id): id is string => Boolean(id));
  const accountProviderLabel =
    providerIds.length === 0 || providerIds.includes("google.com")
      ? "Google Sign-In"
      : providerIds.join(", ");
  const accountStatusLabel = fil ? "Naka-sign in" : "Signed in";
  const accountCreatedAtMs =
    profile?.createdAtMs ??
    (user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : NaN);
  const accountCreatedLabel =
    formatAccountDate(Number.isFinite(accountCreatedAtMs) ? accountCreatedAtMs : null, fil ? "fil" : "en") ??
    (fil ? "Hindi available" : "Not available");
  const emailVerified = Boolean(user?.emailVerified);
  const googleConnected = providerIds.includes("google.com");
  const homeSummary = `${profile?.homeBarangay ? `Brgy. ${profile.homeBarangay}, ` : ""}${
    profile?.homeMunicipality || "Boac"
  }`;
  const hasPendingAccountSync =
    profileSyncStatus === "pending" || prefsSyncStatus === "pending" || dataPendingChanges;
  const isAccountSaving = isSyncing || profileSyncStatus === "saving" || prefsSyncStatus === "saving";
  const accountSyncStatusText = (() => {
    if (isAccountSaving) return fil ? "Sine-sync…" : "Syncing…";
    if (hasPendingAccountSync) return getAccountSyncErrorMessage("offline", fil);
    if (profileSyncStatus === "error") {
      return getAccountSyncErrorMessage(profileSyncErrorKind ?? "unknown", fil);
    }
    if (prefsSyncStatus === "error") {
      return getAccountSyncErrorMessage(prefsSyncErrorKind ?? "unknown", fil);
    }
    if (dataSyncErrorKind) {
      return getAccountSyncErrorMessage(dataSyncErrorKind, fil);
    }
    if (
      profileSyncStatus === "synced" ||
      prefsSyncStatus === "synced" ||
      (lastSuccessfulSyncAtMs !== null && lastSuccessfulSyncAtMs > 0)
    ) {
      return fil ? "Naka-sync ang lahat ng pagbabago." : "All changes synchronized.";
    }
    return fil ? "Hindi pa naka-sync." : "Not synced yet.";
  })();
  const lastSuccessfulSyncLabel = (() => {
    if (!lastSuccessfulSyncAtMs || lastSuccessfulSyncAtMs <= 0) {
      return fil ? "Wala pa" : "None yet";
    }
    try {
      return new Date(lastSuccessfulSyncAtMs).toLocaleString(fil ? "fil-PH" : "en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return new Date(lastSuccessfulSyncAtMs).toISOString();
    }
  })();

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
                className="auth-browser-fallback-card stack-8"
                data-testid="auth_unauthorized_domain_help"
                style={{ width: "100%", textAlign: "left" }}
              >
                <div className="auth-browser-fallback-copy">
                  {fil
                    ? `Idagdag ang domain na ito sa Firebase Console (${firebaseProjectId}) → Authentication → Settings → Authorized domains, tapos i-refresh:`
                    : `Add this exact domain in Firebase Console (${firebaseProjectId}) → Authentication → Settings → Authorized domains, then refresh:`}
                </div>
                {currentHost && (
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
                      fontSize: "0.72rem",
                      lineHeight: 1.35
                    }}
                  >
                    {currentHost}
                  </code>
                )}
                <div className="row" style={{ gap: 8, flexWrap: "wrap", width: "100%" }}>
                  {currentHost && (
                    <button
                      type="button"
                      className="outline-btn"
                      data-testid="auth_copy_domain_btn"
                      style={{ flex: "1 1 130px", minHeight: 36, fontSize: "0.75rem" }}
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(currentHost)
                          .then(() => {
                            setDomainCopied(true);
                            window.setTimeout(() => setDomainCopied(false), 2200);
                          })
                          .catch(() => {
                            // Iframe clipboard policy may block writeText; code block stays selectable.
                          });
                      }}
                    >
                      {domainCopied
                        ? fil
                          ? "✓ Nakopya"
                          : "✓ Copied"
                        : fil
                          ? "Kopyahin ang Domain"
                          : "Copy Domain"}
                    </button>
                  )}
                  <a
                    href={firebaseAuthSettingsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="auth-browser-intent-btn"
                    data-testid="auth_open_firebase_settings_link"
                    style={{ flex: "1 1 180px", minHeight: 36, fontSize: "0.75rem" }}
                  >
                    <span className="auth-browser-intent-icon" aria-hidden="true">
                      ↗
                    </span>
                    <span>
                      {fil ? "Buksan ang Firebase Settings" : "Open Firebase Auth Settings"}
                    </span>
                  </a>
                </div>
                <div style={{ fontSize: "0.68rem", color: "var(--ink-soft)", lineHeight: 1.35 }}>
                  {fil
                    ? "Tip: Isama rin ang www.moryongo.online, moryongo.online, at preview domain kung gagamitin doon."
                    : "Tip: Also add www.moryongo.online and moryongo.online if you sign in from your live domain."}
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
            {/* Manage Account dashboard: real account information only */}
            <div
              className="moryon-card pad-12 stack-10"
              data-testid="auth_account_dashboard"
              style={{ background: "var(--surface-2)" }}
            >
              <div className="row" style={{ gap: 12, alignItems: "center" }}>
                {(profile?.avatarDataUrl || profile?.photoURL) && !avatarImgFailed ? (
                  <img
                    src={profile.avatarDataUrl || profile.photoURL || undefined}
                    alt={profile.displayName}
                    referrerPolicy={profile.avatarDataUrl ? undefined : "no-referrer"}
                    onError={() => setAvatarImgFailed(true)}
                    data-testid="auth_profile_avatar"
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      objectFit: "cover",
                      border: "2px solid var(--primary)",
                      flexShrink: 0
                    }}
                  />
                ) : (
                  <div
                    data-testid="auth_profile_avatar"
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      background: "var(--primary)",
                      color: "var(--on-primary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 800,
                      fontSize: "1.15rem",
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

              <div className="stack-6" style={{ gap: 6 }}>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                    {fil ? "Estado ng email" : "Email status"}
                  </span>
                  <span
                    data-testid="auth_email_verified_status"
                    className={`status-pill ${emailVerified ? "verified" : "stale"}`}
                    style={{ fontSize: "0.64rem" }}
                  >
                    ● {emailVerified ? (fil ? "Verified" : "Verified") : fil ? "Hindi verified" : "Not verified"}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                    {fil ? "Koneksyon sa Google" : "Google connection"}
                  </span>
                  <span
                    data-testid="auth_google_connection_status"
                    className={`status-pill ${googleConnected ? "active" : "draft"}`}
                    style={{ fontSize: "0.64rem" }}
                  >
                    ● {googleConnected
                      ? fil ? "Naka-connect" : "Connected"
                      : fil ? "Hindi Google" : "Not Google"}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                    {fil ? "Ginawa noong" : "Account created"}
                  </span>
                  <span data-testid="auth_account_created_date" style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                    {accountCreatedLabel}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                    {fil ? "Tirahan" : "Home location"}
                  </span>
                  <span data-testid="auth_home_summary" style={{ fontSize: "0.72rem", fontWeight: 600, textAlign: "right" }}>
                    {homeSummary}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                    {fil ? "Estado ng sync" : "Sync status"}
                  </span>
                  <span
                    data-testid="auth_account_sync_status"
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      color: hasPendingAccountSync
                        ? "#b45309"
                        : profileSyncStatus === "error" || prefsSyncStatus === "error"
                          ? "#b91c1c"
                          : "#059669",
                      textAlign: "right"
                    }}
                  >
                    {accountSyncStatusText}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                    {fil ? "Huling matagumpay na sync" : "Last successful sync"}
                  </span>
                  <span data-testid="auth_last_successful_sync" style={{ fontSize: "0.72rem", fontWeight: 600 }}>
                    {lastSuccessfulSyncLabel}
                  </span>
                </div>
              </div>

              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="outline-btn grow"
                  data-testid="auth_edit_profile_btn"
                  style={{ minHeight: 36, fontSize: "0.76rem" }}
                  onClick={() => {
                    setCloseConfirmOpen(false);
                    nameInputRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
                    nameInputRef.current?.focus();
                  }}
                >
                  {fil ? "✏️ I-edit ang Profile" : "✏️ Edit Profile"}
                </button>
                <button
                  type="button"
                  className="outline-btn danger"
                  data-testid="auth_dashboard_signout_btn"
                  style={{ flex: "0 1 auto", minHeight: 36, padding: "0 12px", fontSize: "0.76rem" }}
                  onClick={() => void signOutUser()}
                >
                  {fil ? "Mag-sign out" : "Sign Out"}
                </button>
              </div>
            </div>

            {closeConfirmOpen && user && (
              <div className="moryon-card pad-12 stack-8" data-testid="auth_discard_confirm" role="alertdialog" aria-label={fil ? "May hindi pa naka-save na pagbabago" : "You have unsaved changes"} style={{ border: "1px solid #b45309", background: "var(--surface-2)" }}>
                <div className="title-sm" style={{ fontSize: "0.84rem" }}>
                  {fil ? "May hindi pa naka-save na pagbabago." : "You have unsaved changes."}
                </div>
                <div className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                  {fil ? "Itapon ang mga pagbabago bago isara?" : "Discard your edits before closing?"}
                </div>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="crimson-btn" data-testid="auth_discard_close_btn" style={{ flex: "1 1 140px", minHeight: 36, fontSize: "0.76rem" }} onClick={handleDiscardAndClose}>
                    {fil ? "Itapon at isara" : "Discard & close"}
                  </button>
                  <button type="button" className="outline-btn" data-testid="auth_keep_editing_btn" style={{ flex: "1 1 140px", minHeight: 36, fontSize: "0.76rem" }} onClick={() => setCloseConfirmOpen(false)}>
                    {fil ? "Magpatuloy sa pag-edit" : "Keep editing"}
                  </button>
                </div>
              </div>
            )}

            {/* Editable profile form, organized into Profile / Commuter / Account sections */}
            <form className="stack-12" data-testid="auth_profile_form" onSubmit={(e) => void handleSaveProfile(e)} noValidate>
              {/* A. Profile Information */}
              <div className="moryon-card pad-12 stack-10" data-testid="auth_section_profile">
                <div className="label-xs">{fil ? "IMPORMASYON SA PROFILE" : "PROFILE INFORMATION"}</div>
                <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ width: 72, height: 72, borderRadius: "50%", overflow: "hidden", border: "2px solid var(--primary)", flexShrink: 0, background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {avatarDisplaySrc && !avatarImgFailed ? (
                      <img
                        src={avatarDisplaySrc}
                        alt={pendingAvatarPreview ? (fil ? "Preview ng bagong profile photo" : "New profile photo preview") : profile?.displayName || "Profile photo"}
                        referrerPolicy={pendingAvatarPreview || profile?.avatarDataUrl ? undefined : "no-referrer"}
                        onError={() => setAvatarImgFailed(true)}
                        data-testid={pendingAvatarPreview ? "auth_avatar_preview" : "auth_profile_avatar"}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <span data-testid="auth_profile_avatar" style={{ fontWeight: 800, fontSize: "1.4rem", color: "var(--primary)" }}>
                        {(profile?.displayName || user?.email || "M").slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="stack-6 grow" style={{ minWidth: 160 }}>
                    <div className="body-sm" style={{ fontSize: "0.7rem", color: "var(--ink-soft)" }}>
                      {pendingAvatarPreview
                        ? fil ? "Preview ng bagong photo (hindi pa naka-save)" : "New photo preview (not saved yet)"
                        : fil ? "Kasalukuyang profile photo" : "Current profile photo"}
                    </div>
                    <input ref={fileInputRef} type="file" accept="image/*" data-testid="auth_avatar_file_input" disabled={avatarBusy || isSaving || isSavingProfile} style={{ display: "none" }} onChange={(e) => void handleAvatarFileChange(e)} />
                    {pendingAvatarPreview ? (
                      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        <button type="button" className="crimson-btn" data-testid="auth_avatar_confirm_btn" disabled={avatarBusy || isSaving || isSavingProfile} style={{ flex: "1 1 140px", minHeight: 36, fontSize: "0.76rem" }} onClick={() => void handleConfirmAvatarPreview()}>
                          {avatarBusy ? (fil ? "Sine-save…" : "Saving…") : fil ? "Gamitin ang photo na ito" : "Use this photo"}
                        </button>
                        <button type="button" className="outline-btn" data-testid="auth_avatar_cancel_preview_btn" disabled={avatarBusy} style={{ flex: "0 1 auto", minHeight: 36, fontSize: "0.76rem" }} onClick={handleCancelAvatarPreview}>
                          {fil ? "Kanselahin" : "Cancel"}
                        </button>
                      </div>
                    ) : (
                      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        <button type="button" className="outline-btn grow" data-testid="auth_upload_avatar_btn" disabled={avatarBusy || isSaving || isSavingProfile} style={{ minHeight: 36, fontSize: "0.76rem" }} onClick={() => fileInputRef.current?.click()}>
                          {avatarBusy ? (fil ? "Ina-upload…" : "Uploading…") : fil ? "📷 Palitan ang Profile Photo" : "📷 Change Profile Photo"}
                        </button>
                        {profile?.avatarDataUrl && (
                          <button type="button" className="outline-btn" data-testid="auth_remove_avatar_btn" disabled={avatarBusy || isSaving || isSavingProfile} style={{ width: "auto", minHeight: 36, padding: "0 12px", fontSize: "0.74rem" }} onClick={handleRequestRemoveAvatar}>
                            {fil ? "Tanggalin" : "Remove"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {avatarBusy && avatarProgress > 0 && (
                  <div data-testid="auth_avatar_progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={avatarProgress} aria-label={fil ? "Progreso ng upload ng photo" : "Photo upload progress"} style={{ height: 6, borderRadius: 99, background: "var(--surface-2)", overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${avatarProgress}%`, background: "var(--primary)", transition: "width 120ms linear" }} />
                  </div>
                )}
                {avatarRemoveConfirm && profile?.avatarDataUrl && (
                  <div className="stack-8" data-testid="auth_avatar_remove_confirm" style={{ padding: "8px 10px", borderRadius: 10, background: "var(--surface-2)" }}>
                    <div className="body-sm" style={{ fontSize: "0.74rem", fontWeight: 700 }}>
                      {fil ? "Tanggalin ang kasalukuyang profile photo?" : "Remove your current profile photo?"}
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <button type="button" className="crimson-btn" data-testid="auth_confirm_remove_avatar_btn" disabled={avatarBusy || isSaving || isSavingProfile} style={{ flex: "1 1 140px", minHeight: 36, fontSize: "0.76rem" }} onClick={() => void handleRemoveCustomAvatar()}>
                        {avatarBusy ? (fil ? "Tinatanggal…" : "Removing…") : fil ? "Oo, tanggalin ang photo" : "Yes, remove photo"}
                      </button>
                      <button type="button" className="outline-btn" data-testid="auth_cancel_remove_avatar_btn" disabled={avatarBusy} style={{ flex: "0 1 auto", minHeight: 36, fontSize: "0.76rem" }} onClick={() => setAvatarRemoveConfirm(false)}>
                        {fil ? "Kanselahin" : "Cancel"}
                      </button>
                    </div>
                  </div>
                )}
                {avatarError && (
                  <div className="body-sm" role="alert" style={{ fontSize: "0.72rem", color: "#b91c1c" }}>
                    {avatarError}
                  </div>
                )}
                {avatarNotice && !avatarError && (
                  <div className="body-sm" style={{ fontSize: "0.72rem", color: "#059669" }}>
                    {avatarNotice}
                  </div>
                )}
                <div className="body-sm" style={{ fontSize: "0.68rem", color: "var(--ink-soft)" }}>
                  {fil
                    ? "JPG, PNG, o WebP (max 10 MB). Awtomatikong nire-resize. Ipapakita muna ang preview bago i-save."
                    : "JPG, PNG, or WebP (max 10 MB). Auto-resized. You see a preview before it is saved."}
                </div>

                <label className="stack-4">
                  <span className="label-xs">{fil ? "PANGALAN" : "DISPLAY NAME"}</span>
                  <input
                    type="text"
                    className="field-input"
                    data-testid="auth_display_name_input"
                    ref={nameInputRef}
                    maxLength={100}
                    required
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="Juan Dela Cruz"
                    aria-invalid={!nameValidation.ok}
                    aria-describedby="auth_display_name_error"
                  />
                </label>
                {!nameValidation.ok && (
                  <div id="auth_display_name_error" data-testid="auth_display_name_error" className="body-sm" role="alert" style={{ fontSize: "0.72rem", color: "#b91c1c" }}>
                    {fil ? nameValidation.errorFil : nameValidation.errorEn}
                  </div>
                )}

                <label className="stack-4">
                  <span className="label-xs">{fil ? "EMAIL (GOOGLE ACCOUNT)" : "EMAIL (GOOGLE ACCOUNT)"}</span>
                  <input
                    type="email"
                    className="field-input"
                    data-testid="auth_readonly_email"
                    value={profile?.email || user?.email || ""}
                    readOnly
                    aria-readonly="true"
                    tabIndex={-1}
                    style={{ opacity: 0.78, cursor: "not-allowed" }}
                  />
                </label>
                <div className="body-sm" style={{ fontSize: "0.68rem", color: "var(--ink-soft)" }}>
                  {fil
                    ? "Hindi mababago ang email dito. Pinamamahalaan ito ng iyong Google account."
                    : "Email cannot be changed here. It is managed by your Google account."}
                </div>
              </div>

              {/* B. Commuter Information */}
              <div className="moryon-card pad-12 stack-10" data-testid="auth_section_commuter">
                <div className="label-xs">{fil ? "IMPORMASYON SA PAGBIBIYAHE" : "COMMUTER INFORMATION"}</div>
                <div className="stack-4">
                  <span className="label-xs">{fil ? "KATEGORYA NG DISKWENTO" : "DISCOUNT CATEGORY"}</span>
                  <div className="pref-pill-group">
                    {DISCOUNT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`pref-pill${discountType === opt.id ? " active" : ""}`}
                        disabled={isSaving}
                        onClick={() => {
                          setDiscountType(opt.id);
                          setFormError(null);
                        }}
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
                    data-testid="auth_home_municipality_select"
                    value={homeMuni}
                    onChange={(e) => {
                      const nextMuni = e.target.value as MunicipalityName;
                      setHomeMuni(nextMuni);
                      // Preserve the selected barangay only when it belongs to the new municipality.
                      const nextNames = allBarangays
                        .filter((b) => b.municipality === nextMuni)
                        .map((b) => b.name);
                      setHomeBarangay(homeBarangay && nextNames.includes(homeBarangay) ? homeBarangay : "");
                      setGpsCoords(null);
                      setGpsCleared(false);
                      setGpsStatus(null);
                      setGpsStatusKind("info");
                      setFormError(null);
                    }}
                  >
                    {MUNI_CENTERS.map(([mName]) => (
                      <option key={mName} value={mName}>
                        {mName}, Marinduque
                      </option>
                    ))}
                  </select>
                </label>

                <label className="stack-4">
                  <span className="label-xs">
                    {fil ? "BARANGAY / SARILING STARTING POINT" : "HOME BARANGAY (STARTING POINT)"}
                  </span>
                  <select
                    className="field-input"
                    data-testid="auth_home_barangay_select"
                    value={homeBarangay}
                    aria-invalid={!locationValidation.ok}
                    onChange={(e) => {
                      setHomeBarangay(e.target.value);
                      setGpsCoords(null);
                      setGpsCleared(false);
                      setGpsStatus(null);
                      setGpsStatusKind("info");
                      setFormError(null);
                    }}
                  >
                    <option value="">
                      {fil ? `Sentro ng ${homeMuni}` : `${homeMuni} Town Center`}
                    </option>
                    {muniBarangays.map((b) => (
                      <option key={b.id} value={b.name}>
                        Brgy. {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!locationValidation.ok && (
                  <div data-testid="auth_location_error" className="body-sm" role="alert" style={{ fontSize: "0.72rem", color: "#b91c1c" }}>
                    {fil ? locationValidation.errorFil : locationValidation.errorEn}
                  </div>
                )}

                <div className="stack-6">
                  <span className="label-xs">{fil ? "GPS STARTING POINT" : "GPS STARTING POINT"}</span>
                  <div className="body-sm" data-testid="auth_gps_explainer" style={{ fontSize: "0.7rem", color: "var(--ink-soft)", lineHeight: 1.4 }}>
                    {fil
                      ? "Hihilingin lang ang location permission kapag pinindot mo ang button sa ibaba. Ito lang ang gagamitin bilang pribadong starting point."
                      : "Location permission is requested only when you tap the button below. It is used only as your private starting point."}
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="outline-btn grow" data-testid="auth_use_gps_btn" disabled={gpsBusy || isSaving || avatarBusy} style={{ minHeight: 36, fontSize: "0.76rem" }} onClick={handleUseCurrentGps}>
                      {gpsBusy ? (fil ? "Kinukuha ang iyong GPS…" : "Getting GPS location…") : fil ? "📍 Gamitin ang Aking GPS bilang Starting Point" : "📍 Use My GPS as Starting Point"}
                    </button>
                    {(gpsCoords || savedBaseline?.homeLat !== null) && !gpsCleared && (
                      <button type="button" className="outline-btn" data-testid="auth_clear_gps_btn" disabled={gpsBusy || isSaving || avatarBusy} style={{ flex: "0 1 auto", minHeight: 36, padding: "0 12px", fontSize: "0.74rem" }} onClick={handleClearStartingPoint}>
                        {fil ? "Tanggalin ang starting point" : "Clear starting point"}
                      </button>
                    )}
                  </div>
                  {gpsStatus && (
                    <div className="body-sm" data-testid="auth_gps_status" role={gpsStatusKind === "error" ? "alert" : "status"} style={{ fontSize: "0.72rem", color: gpsStatusKind === "success" ? "#059669" : gpsStatusKind === "error" ? "#b91c1c" : "var(--ink-soft)" }}>
                      {gpsStatus}
                    </div>
                  )}
                </div>

                <div
                  className="body-sm"
                  data-testid="auth_coordinate_privacy_note"
                  style={{
                    fontSize: "0.72rem",
                    lineHeight: 1.45,
                    color: "var(--ink-soft)",
                    padding: "6px 8px",
                    borderRadius: 8,
                    background: "var(--surface-2)"
                  }}
                >
                  🔒{" "}
                  {fil
                    ? "Pribado: Ikaw lang ang nakakakita ng iyong starting point at coordinates. Hindi ito makikita ng ibang users."
                    : "Private: Only you can see your starting point and coordinates. They are strictly hidden from all other users."}
                </div>
              </div>

              {/* C. Account Information */}
              <div className="moryon-card pad-12 stack-10" data-testid="auth_section_account" style={{ background: "var(--surface-2)" }}>
                <div className="label-xs">{fil ? "IMPORMASYON SA ACCOUNT" : "ACCOUNT INFORMATION"}</div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.74rem", color: "var(--ink-soft)" }}>
                    {fil ? "Auth provider" : "Auth provider"}
                  </span>
                  <span className="status-pill active" data-testid="auth_account_provider" style={{ fontSize: "0.68rem" }}>
                    {accountProviderLabel}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.74rem", color: "var(--ink-soft)" }}>
                    {fil ? "Estado ng account" : "Account status"}
                  </span>
                  <span className="layer-count-pill" data-testid="auth_account_status" style={{ fontSize: "0.68rem" }}>
                    ● {accountStatusLabel}
                  </span>
                </div>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="body-sm" style={{ fontSize: "0.74rem", color: "var(--ink-soft)" }}>
                    {fil ? "Role" : "Role"}
                  </span>
                  <span data-testid="auth_account_role" style={{ fontSize: "0.74rem", textTransform: "capitalize", fontWeight: 700 }}>
                    {profile?.role || "commuter"}
                  </span>
                </div>
                <div className="body-sm" style={{ fontSize: "0.68rem", color: "var(--ink-soft)", lineHeight: 1.4 }}>
                  {fil
                    ? "Google Sign-In lang ang suportado. Walang password o email editing sa app."
                    : "Only Google Sign-In is supported. There is no password or email editing in the app."}
                </div>
              </div>

              <div
                data-testid="auth_profile_sync_status"
                role="status"
                aria-live="polite"
                className="stack-8"
              >
                {profileSyncStatus === "saving" && (
                  <div className="body-sm" style={{ fontSize: "0.74rem", color: "var(--ink-soft)" }}>
                    ⏳ {fil ? "Sine-save ang profile…" : "Saving profile…"}
                  </div>
                )}
                {profileSyncStatus === "pending" && (
                  <>
                    <div
                      className="body-sm"
                      style={{ fontSize: "0.74rem", color: "#b45309", fontWeight: 700 }}
                    >
                      🕒{" "}
                      {fil
                        ? "Naka-save sa device ang mga pagbabago. Hinihintay ang koneksyon."
                        : "Changes saved locally. Waiting for connection."}
                    </div>
                    {pendingProfileChanges && (
                      <button
                        type="button"
                        className="outline-btn"
                        data-testid="auth_profile_retry_sync_btn"
                        disabled={isSavingProfile || isSyncing}
                        style={{ minHeight: 34, fontSize: "0.76rem" }}
                        onClick={() => void retryPendingProfileSave()}
                      >
                        {fil ? "↻ Subukang i-sync muli" : "↻ Retry sync"}
                      </button>
                    )}
                  </>
                )}
                {profileSyncStatus === "error" && (
                  <>
                    <div
                      className="body-sm"
                      role="alert"
                      style={{ fontSize: "0.74rem", color: "#b91c1c", fontWeight: 700 }}
                    >
                      ⚠️ {getAccountSyncErrorMessage(profileSyncErrorKind ?? "unknown", fil)}
                    </div>
                    {pendingProfileChanges && (
                      <button
                        type="button"
                        className="outline-btn"
                        data-testid="auth_profile_retry_sync_btn"
                        disabled={isSavingProfile || isSyncing}
                        style={{ minHeight: 34, fontSize: "0.76rem" }}
                        onClick={() => void retryPendingProfileSave()}
                      >
                        {fil ? "↻ Subukang i-sync muli" : "↻ Retry sync"}
                      </button>
                    )}
                  </>
                )}
                {profileSyncStatus === "synced" && (
                  <div
                    className="body-sm"
                    style={{ fontSize: "0.74rem", color: "#059669", fontWeight: 700 }}
                  >
                    ✓ {fil ? "Naka-sync ang lahat ng pagbabago." : "All changes synchronized."}
                  </div>
                )}
              </div>

              {prefsSyncStatus !== "idle" && (
                <div
                  data-testid="auth_prefs_sync_status"
                  role="status"
                  aria-live="polite"
                  className="stack-8"
                >
                  {prefsSyncStatus === "saving" && (
                    <div className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                      ⏳ {fil ? "Sine-save ang mga preference…" : "Saving preferences…"}
                    </div>
                  )}
                  {prefsSyncStatus === "pending" && (
                    <>
                      <div className="body-sm" style={{ fontSize: "0.72rem", color: "#b45309", fontWeight: 700 }}>
                        🕒 {fil ? "Preferences: Naka-save sa device. Hinihintay ang koneksyon." : "Preferences: Changes saved locally. Waiting for connection."}
                      </div>
                      {prefsSyncErrorKind === "offline" && (
                        <button
                          type="button"
                          className="outline-btn"
                          data-testid="auth_prefs_retry_sync_btn"
                          disabled={isSavingProfile || isSyncing}
                          style={{ minHeight: 34, fontSize: "0.76rem" }}
                          onClick={() => void retryPendingPrefsSync()}
                        >
                          {fil ? "↻ Subukang i-sync muli" : "↻ Retry sync"}
                        </button>
                      )}
                    </>
                  )}
                  {prefsSyncStatus === "error" && (
                    <>
                      <div className="body-sm" role="alert" style={{ fontSize: "0.72rem", color: "#b91c1c", fontWeight: 700 }}>
                        ⚠️ {getAccountSyncErrorMessage(prefsSyncErrorKind ?? "unknown", fil)}
                      </div>
                      <button
                        type="button"
                        className="outline-btn"
                        data-testid="auth_prefs_retry_sync_btn"
                        disabled={isSavingProfile || isSyncing}
                        style={{ minHeight: 34, fontSize: "0.76rem" }}
                        onClick={() => void retryPendingPrefsSync()}
                      >
                        {fil ? "↻ Subukang i-sync muli" : "↻ Retry sync"}
                      </button>
                    </>
                  )}
                  {prefsSyncStatus === "synced" && (
                    <div className="body-sm" style={{ fontSize: "0.72rem", color: "#059669", fontWeight: 700 }}>
                      ✓ {fil ? "Naka-sync ang mga preference." : "Preferences synchronized."}
                    </div>
                  )}
                </div>
              )}

              {formError && (
                <div className="body-sm" data-testid="auth_profile_form_error" role="alert" style={{ fontSize: "0.74rem", color: "#b91c1c", fontWeight: 700 }}>
                  {formError}
                </div>
              )}

              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button
                  type="submit"
                  className="crimson-btn grow"
                  data-testid="auth_save_profile_btn"
                  disabled={isSaving || avatarBusy || gpsBusy || !nameValidation.ok || !locationValidation.ok || !hasUnsavedChanges}
                  style={{ minHeight: 38, flex: "1 1 160px" }}
                >
                  {isSaving
                    ? fil
                      ? "Sine-save…"
                      : "Saving…"
                    : fil
                      ? "I-save ang Profile"
                      : "Save Profile"}
                </button>
                <button
                  type="button"
                  className="outline-btn"
                  data-testid="auth_profile_cancel_btn"
                  disabled={!hasUnsavedChanges || isSaving || avatarBusy || gpsBusy}
                  style={{ minHeight: 38, flex: "0 1 auto", padding: "0 14px" }}
                  onClick={handleCancelEdit}
                >
                  {fil ? "Kanselahin" : "Cancel"}
                </button>
              </div>
              <div className="body-sm" data-testid="auth_unsaved_indicator" style={{ fontSize: "0.68rem", color: hasUnsavedChanges ? "#b45309" : "var(--ink-soft)" }}>
                {hasUnsavedChanges
                  ? fil ? "May hindi pa naka-save na pagbabago." : "You have unsaved changes."
                  : fil ? "Walang hindi naka-save na pagbabago sa form na ito." : "No unsaved edits on this form."}
              </div>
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
