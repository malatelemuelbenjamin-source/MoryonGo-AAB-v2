import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  type User,
  createUserWithEmailAndPassword,
  getRedirectResult,
  linkWithCredential,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from "firebase/firestore";
import { OperationType, app, auth, db, googleProvider, handleFirestoreError } from "../firebase";
import { useMoryon } from "./MoryonContext";
import type { SavedPlace, TransportMode } from "../types/moryon";
import type { RideLogFareStatus, RideLogSource } from "../types/rideLog";
import type { MunicipalityName } from "../types/weather";
import {
  type NativeAuthBridgeLike,
  buildApkAuthCallbackUri,
  buildBrowserAuthIntentUrl,
  detectPopupBlockedAuthError,
  invokeAndroidBrowserAuthFallback
} from "../services/androidAuthFallback";
import { isBundledAndroidWebView } from "../utils/platform";
import {
  readStoredCustomAvatar,
  sanitizeAvatarDataUrl,
  writeStoredCustomAvatar
} from "../utils/avatarUpload";
import {
  DEFAULT_NEUTRAL_ORIGIN,
  formatHomeOriginName,
  normalizeHomeCoords,
  readStoredHomeOrigin,
  writeStoredHomeOrigin
} from "../utils/homeOrigin";
import {
  type PendingProfileSyncField,
  type StoredProfileBackup,
  readStoredProfileBackup,
  writeStoredProfileBackup,
  writeStoredProfileConflict
} from "../utils/profileStorage";
import { resolveProfileSyncOnLoad } from "../utils/profileSyncPolicy";
import {
  type AccountSyncErrorKind,
  type CommuterPrefsSnapshot,
  DEFAULT_COMMUTER_PREFS_SNAPSHOT,
  buildCommuterPrefsSnapshot,
  buildNewProfileDocument,
  classifyAccountSyncError,
  commuterPrefsEqual,
  commuterPrefsKey,
  evaluateProfileWriteFreshness,
  getAccountSyncErrorMessage,
  withTimeout
} from "../utils/accountPersistence";
import {
  bumpPendingPrefsBase,
  clearPendingCommuterPrefs,
  markAccountSyncSuccess,
  markPendingCommuterPrefs,
  readAccountSyncMeta,
  savePrefsConflict
} from "../utils/accountSyncMeta";
import {
  clearRideLogsClearedMarker,
  hasPendingAccountDeletes,
  readPendingAccountDeletes,
  removePlaceDelete,
  removeRideLogDelete,
  removeRideLogUpdate
} from "../utils/accountDeletionQueue";
import {
  buildPlaceMatchKeys,
  isDuplicateRideLog,
  isRideLogCoveredByClear
} from "../utils/savedDataSync";

export type CommuterDiscountType = "regular" | "student" | "senior" | "pwd";
export type UserRole = "commuter" | "driver" | "admin";
export type ProfileSaveResult =
  | "synced"
  | "pending"
  | "error"
  | "conflict"
  | "unauthenticated"
  | "noop";
export type ProfileSyncStatus = "idle" | "saving" | "synced" | "pending" | "error";
export type PrefsSyncStatus = "idle" | "saving" | "synced" | "pending" | "error";

export interface MoryonUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  avatarDataUrl: string | null;
  role: UserRole;
  discountType: CommuterDiscountType;
  homeMunicipality: MunicipalityName;
  homeBarangay: string | null;
  homeLat: number | null;
  homeLng: number | null;
  language: "en" | "fil";
  /** Cloud createdAt timestamp in ms, when present (for the account dashboard). */
  createdAtMs: number | null;
}

export interface CloudSyncSummary {
  syncedAtMs: number;
  placesUploaded: number;
  placesDownloaded: number;
  logsUploaded: number;
  logsDownloaded: number;
}

interface AuthContextValue {
  user: User | null;
  profile: MoryonUserProfile | null;
  authReady: boolean;
  isSigningIn: boolean;
  isSyncing: boolean;
  authError: string | null;
  authErrorCode: string | null;
  popupBlockedDetected: boolean;
  browserFallbackUrl: string | null;
  apkSigningSha1: string | null;
  apkReturnUrl: string | null;
  lastSync: CloudSyncSummary | null;
  lastSuccessfulSyncAtMs: number | null;
  isAdmin: boolean;
  needsEmailVerification: boolean;
  hasPasswordProvider: boolean;
  isSavingProfile: boolean;
  profileSyncStatus: ProfileSyncStatus;
  profileSyncErrorKind: AccountSyncErrorKind | null;
  pendingProfileChanges: boolean;
  prefsSyncStatus: PrefsSyncStatus;
  prefsSyncErrorKind: AccountSyncErrorKind | null;
  dataPendingChanges: boolean;
  dataSyncErrorKind: AccountSyncErrorKind | null;
  retryPendingProfileSave: () => Promise<boolean>;
  retryPendingPrefsSync: () => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  signInWithGoogleRedirect: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshEmailVerification: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  setAccountPassword: (newPassword: string) => Promise<boolean>;
  openBrowserAuthFallback: () => boolean;
  signOutUser: () => Promise<void>;
  updateProfileSettings: (patch: {
    displayName?: string;
    avatarDataUrl?: string | null;
    discountType?: CommuterDiscountType;
    homeMunicipality?: MunicipalityName;
    homeBarangay?: string | null;
    homeLat?: number | null;
    homeLng?: number | null;
    language?: "en" | "fil";
  }) => Promise<ProfileSaveResult>;
  syncCloudData: (silent?: boolean) => Promise<CloudSyncSummary | null>;
  clearAuthError: () => void;
}

const VALID_MUNICIPALITIES: readonly MunicipalityName[] = [
  "Boac",
  "Mogpog",
  "Gasan",
  "Buenavista",
  "Torrijos",
  "Santa Cruz"
];

const VALID_SOURCES: readonly RideLogSource[] = [
  "smart_ride",
  "gps_meter",
  "trip_planner",
  "fare_calculator",
  "manual"
];

const VALID_MODES: readonly TransportMode[] = ["jeepney", "tricycle", "ferry"];

const VALID_FARE_STATUSES: readonly RideLogFareStatus[] = [
  "approved_final",
  "approved_estimate",
  "meter_rate",
  "planned_estimate",
  "user_paid",
  "unavailable"
];

function sanitizeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = (raw || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 110);
  return cleaned.length >= 1 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function sanitizeText(raw: string, maxLen: number, fallback: string): string {
  const trimmed = (raw || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://") || trimmed.length <= 8 || trimmed.length > 500) return null;
  return trimmed;
}

function normalizeMunicipality(raw: unknown): MunicipalityName {
  return VALID_MUNICIPALITIES.includes(raw as MunicipalityName)
    ? (raw as MunicipalityName)
    : "Boac";
}

function normalizeDiscount(raw: unknown): CommuterDiscountType {
  return raw === "student" || raw === "senior" || raw === "pwd" ? raw : "regular";
}

function normalizeRole(raw: unknown): UserRole {
  return raw === "driver" || raw === "admin" ? raw : "commuter";
}

interface NativeAuthDetail {
  ok?: boolean;
  canceled?: boolean;
  fromBrowserCallback?: boolean;
  idToken?: string;
  accessToken?: string;
  code?: string;
  message?: string;
  sha1?: string | null;
  packageName?: string;
}

type NativeAuthBridge = NativeAuthBridgeLike;

function getNativeAuthBridge(): NativeAuthBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as Window & { MoryonNativeAuth?: NativeAuthBridge }).MoryonNativeAuth;
  if (!bridge) return null;
  if (
    typeof bridge.signInWithGoogleAsync !== "function" &&
    typeof bridge.openBrowserAuthIntent !== "function"
  ) {
    return null;
  }
  return bridge;
}

function requestNativeGoogleIdToken(
  bridge: NativeAuthBridge,
  serverClientId: string
): Promise<{ idToken?: string; accessToken?: string }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener("moryongo:native-auth", onEvent as EventListener);
      reject(Object.assign(new Error("Google Sign-In timed out."), { code: "auth/native-timeout" }));
    }, 60_000);

    const onEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeAuthDetail>).detail || {};
      if (detail.fromBrowserCallback) return;
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      window.removeEventListener("moryongo:native-auth", onEvent as EventListener);
      const idTok = typeof detail.idToken === "string" && detail.idToken.length > 20 ? detail.idToken : undefined;
      const accTok =
        typeof detail.accessToken === "string" && detail.accessToken.length > 20 ? detail.accessToken : undefined;
      if (detail.ok && (idTok || accTok)) {
        resolve({ idToken: idTok, accessToken: accTok });
        return;
      }
      const err = Object.assign(new Error(detail.message || "Google Sign-In failed."), {
        code: detail.canceled ? "auth/popup-closed-by-user" : detail.code || "auth/native-credential-error",
        sha1: detail.sha1 || null,
        packageName: detail.packageName || null
      });
      reject(err);
    };

    window.addEventListener("moryongo:native-auth", onEvent as EventListener);
    try {
      bridge.signInWithGoogleAsync?.(serverClientId);
    } catch (callErr) {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        window.removeEventListener("moryongo:native-auth", onEvent as EventListener);
        reject(callErr);
      }
    }
  });
}

function friendlyAuthError(err: unknown, fil: boolean): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  const sha1 =
    typeof err === "object" && err !== null && "sha1" in err
      ? ((err as { sha1?: unknown }).sha1 as string | null)
      : null;
  if (code === "auth/popup-closed-by-user") {
    return fil
      ? "Hindi natapos ang Google Sign-In bago magsara ang prompt. Subukan muli o gamitin ang opsyon sa ibaba."
      : "Google Sign-In closed before completing. Tap Continue with Google to retry or use the sign-in option below.";
  }
  if (code === "auth/cancelled-popup-request") {
    return fil
      ? "May nakabukas pang sign-in window. Isara ito at subukan muli, o gamitin ang browser link sa ibaba."
      : "Another sign-in window interrupted this request. Close any open sign-in prompt and try again, or use the link below.";
  }
  if (code === "auth/popup-blocked" || code === "auth/web-storage-unsupported") {
    return fil
      ? "Na-block ang sign-in popup o cookies sa browser. Buksan ang link sa ibaba sa full browser tab para mag-sign in."
      : "Sign-in popup was blocked by the browser. Use the link below to sign in inside a full tab.";
  }
  if (code === "auth/native-credential-error") {
    if (sha1) {
      return fil
        ? "Kailangang i-rehistro sa Firebase Console (moryonGoPh.app) ang SHA-1 sa ibaba para gumana ang direct Google Sign-In sa Android Studio build na ito."
        : "Register this Android build's SHA-1 below in Firebase Console (moryonGoPh.app) for direct 1-tap Google Sign-In, or use the browser option below.";
    }
    return fil
      ? "Hindi ma-verify ang native Google Sign-In sa device na ito. Gamitin ang browser sign-in link sa ibaba."
      : "Native Google Sign-In could not verify credentials here. Use the browser sign-in intent link below.";
  }
  if (code === "auth/native-unavailable" || code === "auth/native-timeout") {
    return fil
      ? "Hindi available o nag-timeout ang native Google prompt dito. Gamitin ang browser sign-in link sa ibaba (walang popup)."
      : "Native Google prompt unavailable or timed out. Use the browser authentication intent link below to sign in.";
  }
  if (code === "auth/network-request-failed") {
    return fil
      ? "Walang internet connection. Subukan muli kapag online na."
      : "Network unavailable. Connect to the internet and try again.";
  }
  if (code === "auth/unauthorized-domain") {
    const host = typeof window !== "undefined" ? window.location.hostname : "";
    const pid = app.options.projectId || "";
    return fil
      ? `Hindi pa naka-add ang domain na "${host}" sa Firebase Console (${pid}) > Authentication > Settings > Authorized domains. Idagdag ito (kasama ang www. kung meron) at i-refresh ang page.`
      : `Domain "${host}" is not yet in Firebase Console (${pid}) > Authentication > Settings > Authorized domains. Add "${host}" there (include "www." if present) and refresh.`;
  }
  if (code === "auth/account-exists-with-different-credential") {
    return fil
      ? "May existing account na para sa email na ito gamit ang ibang sign-in method. Gamitin ang Google kung ito ay Google account, o i-reset ang password."
      : "An account already exists with this email using another sign-in provider. Use Continue with Google if this is a Google account, or reset your password.";
  }
  if (code === "auth/invalid-email") {
    return fil
      ? "Hindi wasto ang email address."
      : "Enter a valid email address.";
  }
  if (code === "auth/missing-email") {
    return fil ? "Ilagay ang iyong email." : "Enter your email address.";
  }
  if (code === "auth/missing-password") {
    return fil ? "Ilagay ang iyong password." : "Enter your password.";
  }
  if (code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-credential" || code === "auth/invalid-id-token") {
    return fil
      ? "Mali ang email o password. Subukan muli o gamitin ang Forgot password."
      : "Wrong email or password. Try again or use Forgot password.";
  }
  if (code === "auth/email-already-in-use") {
    return fil
      ? "May account na para sa email na ito. Mag-sign in na lang, o gamitin ang Continue with Google kung ito ay Google account."
      : "An account already exists for this email. Sign in instead, or use Continue with Google if this is a Google account.";
  }
  if (code === "auth/weak-password") {
    return fil
      ? "Mahina ang password. Gamitin ang hindi bababa sa 8 character na may letra at numero."
      : "Weak password. Use at least 8 characters with a letter and a number.";
  }
  if (code === "auth/user-disabled") {
    return fil
      ? "Naka-disable ang account na ito sa Firebase Authentication."
      : "This account has been disabled. Contact support for assistance.";
  }
  if (code === "auth/operation-not-allowed") {
    return fil
      ? "Hindi pa naka-enable ang sign-in method na ito sa Firebase Authentication. Buksan ang Firebase Console > Authentication > Sign-in method."
      : "This sign-in method is not enabled in Firebase Authentication yet. Open Firebase Console > Authentication > Sign-in method.";
  }
  if (code === "auth/user-token-expired" || code === "auth/requires-recent-login") {
    return fil
      ? "Nag-expire ang session mo. Mag-sign in muli para magpatuloy."
      : "Your session expired. Please sign in again to continue.";
  }
  if (code === "auth/too-many-requests" || code === "resource-exhausted") {
    return fil
      ? "Masyadong maraming subok ngayon. Maghintay ng ilang sandali bago subukan muli."
      : "Too many sign-in attempts right now. Please wait a moment and try again.";
  }
  if (code === "auth/internal-error") {
    return fil
      ? "May pansamantalang problema sa authentication service. Subukan muli."
      : "Temporary authentication error. Please try again.";
  }
  return fil
    ? "Hindi makapag-sign in sa ngayon. Subukan muli."
    : "Unable to complete sign-in right now. Please try again.";
}

function extractErrorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message?: unknown }).message ?? "");
  }
  return String(err ?? "");
}

function isTransientFirestoreError(err: unknown): boolean {
  const lower = extractErrorText(err).toLowerCase();
  return (
    lower.includes("client is offline") ||
    lower.includes("unavailable") ||
    lower.includes("deadline-exceeded") ||
    lower.includes("resource-exhausted") ||
    lower.includes("network")
  );
}

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "").toLowerCase()
      : "";
  if (code.includes("permission-denied")) return true;
  const lower = extractErrorText(err).toLowerCase();
  return (
    lower.includes("permission-denied") ||
    lower.includes("permission_denied") ||
    lower.includes("missing or insufficient permissions")
  );
}

const ADMIN_EMAILS = ["lemuelbenjamin.malate@gmail.com", "malate.lemuelbenjamin@marsu.edu.ph"];

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    prefs,
    updatePrefs,
    savedPlaces,
    addSavedPlace,
    rideLogs,
    addRideLog,
    setOriginPoint,
    setCamera,
    showToast,
    applyAccountScope,
    accountScopeUid
  } = useMoryon();

  const fil = prefs.language === "fil";
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<MoryonUserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [popupBlockedDetected, setPopupBlockedDetected] = useState(false);
  const [browserFallbackUrl, setBrowserFallbackUrl] = useState<string | null>(null);
  const [apkSigningSha1, setApkSigningSha1] = useState<string | null>(null);
  const [apkReturnUrl, setApkReturnUrl] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<CloudSyncSummary | null>(null);
  const [lastSuccessfulSyncAtMs, setLastSuccessfulSyncAtMs] = useState<number | null>(null);
  const resolvedAuthEmail = (
    user?.email ||
    user?.providerData?.find((provider) => Boolean(provider.email))?.email ||
    ""
  )
    .toLowerCase()
    .trim();
  const isGoogleAuthUser =
    user?.providerData?.some((provider) => provider.providerId === "google.com") ?? false;
  // Admin recognition is based on the Firebase Auth email, which is trustworthy.
  // Do not gate on emailVerified/hasGoogleProvider here: those can lag during
  // onAuthStateChanged and cause false negatives for valid Google admins.
  const isAdmin =
    !!user &&
    ADMIN_EMAILS.includes(resolvedAuthEmail);
  // Email/password accounts must verify their email before using cloud data.
  // Google accounts are verified by Google, so they are never blocked here.
  const needsEmailVerification = !!user && !user.emailVerified && !isGoogleAuthUser;
  const hasPasswordProvider =
    user?.providerData?.some((provider) => provider.providerId === "password") ?? false;
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSyncStatus, setProfileSyncStatus] = useState<ProfileSyncStatus>("idle");
  const profileSyncStatusRef = useRef<ProfileSyncStatus>("idle");
  const [profileSyncErrorKind, setProfileSyncErrorKind] = useState<AccountSyncErrorKind | null>(null);
  const [pendingProfileChanges, setPendingProfileChanges] = useState(false);
  const pendingProfileChangesRef = useRef(false);
  const profileSaveInFlightRef = useRef<{ uid: string; promise: Promise<ProfileSaveResult> } | null>(null);
  const profileCloudWriteUidRef = useRef<string | null>(null);
  const pendingRetryTimerRef = useRef<number | null>(null);
  const pendingRetryAttemptsRef = useRef<{ uid: string; attempts: number }>({ uid: "", attempts: 0 });
  const lastRemoteUpdatedAtRef = useRef<{ uid: string; ms: number }>({ uid: "", ms: 0 });
  const retryPendingProfileSaveRef = useRef<(uid: string, auto?: boolean) => Promise<boolean>>(
    async () => false
  );
  // Phase 4: commuter preferences cloud sync state (separate from profile fields).
  const [prefsSyncStatus, setPrefsSyncStatus] = useState<PrefsSyncStatus>("idle");
  const [prefsSyncErrorKind, setPrefsSyncErrorKind] = useState<AccountSyncErrorKind | null>(null);
  // Phase 5: pending saved place / ride log deletions and ride log edits.
  const [dataPendingChanges, setDataPendingChanges] = useState(false);
  const [dataSyncErrorKind, setDataSyncErrorKind] = useState<AccountSyncErrorKind | null>(null);
  const prefsSyncInFlightRef = useRef<{ uid: string; promise: Promise<boolean> } | null>(null);
  const prefsRetryTimerRef = useRef<number | null>(null);
  const prefsRetryAttemptsRef = useRef<{ uid: string; attempts: number }>({ uid: "", attempts: 0 });
  const prefsLastSyncedSnapRef = useRef<string>("");
  const prefsLastSyncedUidRef = useRef<string>("");
  const retryPendingPrefsRef = useRef<(uid: string, auto?: boolean) => Promise<boolean>>(
    async () => false
  );

  // Refs avoid re-triggering auth listener when local arrays change
  const savedPlacesRef = useRef<SavedPlace[]>(savedPlaces);
  savedPlacesRef.current = savedPlaces;
  const rideLogsRef = useRef(rideLogs);
  rideLogsRef.current = rideLogs;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const didInitialSyncUidRef = useRef<string | null>(null);
  const inFlightProfileRef = useRef<{
    uid: string;
    promise: Promise<MoryonUserProfile | null>;
  } | null>(null);
  const inFlightSyncRef = useRef<Promise<CloudSyncSummary | null> | null>(null);

  const setProfileSyncState = useCallback((status: ProfileSyncStatus, pending?: boolean) => {
    profileSyncStatusRef.current = status;
    setProfileSyncStatus(status);
    if (status === "saving" || status === "synced" || status === "idle") {
      setProfileSyncErrorKind(null);
    }
    if (pending !== undefined) {
      pendingProfileChangesRef.current = pending;
      setPendingProfileChanges(pending);
    }
  }, []);

  const clearPendingRetryTimer = useCallback(() => {
    if (pendingRetryTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(pendingRetryTimerRef.current);
    }
    pendingRetryTimerRef.current = null;
  }, []);

  const clearPrefsRetryTimer = useCallback(() => {
    if (prefsRetryTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(prefsRetryTimerRef.current);
    }
    prefsRetryTimerRef.current = null;
  }, []);

  // Reset all account-owned in-memory state when no user is signed in or the session ends.
  const resetAccountSyncRuntime = useCallback(() => {
    clearPendingRetryTimer();
    clearPrefsRetryTimer();
    profileSaveInFlightRef.current = null;
    prefsSyncInFlightRef.current = null;
    pendingRetryAttemptsRef.current = { uid: "", attempts: 0 };
    prefsRetryAttemptsRef.current = { uid: "", attempts: 0 };
    lastRemoteUpdatedAtRef.current = { uid: "", ms: 0 };
    prefsLastSyncedSnapRef.current = "";
    prefsLastSyncedUidRef.current = "";
    setProfile(null);
    setLastSync(null);
    setLastSuccessfulSyncAtMs(null);
    setPrefsSyncStatus("idle");
    setPrefsSyncErrorKind(null);
    setDataPendingChanges(false);
    setDataSyncErrorKind(null);
    setProfileSyncState("idle", false);
    didInitialSyncUidRef.current = null;
    autoSyncReadyUidRef.current = null;
    lastAutoSyncedSigRef.current = "";
  }, [clearPendingRetryTimer, clearPrefsRetryTimer, setProfileSyncState]);

  const buildPatchFromPendingBackup = useCallback(
    (backup: StoredProfileBackup): Record<string, unknown> => {
      const fields = backup.pendingFields ?? [];
      const patch: Record<string, unknown> = {};
      for (const field of fields) {
        switch (field) {
          case "displayName":
            patch.displayName = sanitizeText(backup.displayName, 100, "Marinduque Commuter");
            break;
          case "avatarDataUrl":
            patch.avatarDataUrl = sanitizeAvatarDataUrl(backup.avatarDataUrl);
            break;
          case "discountType":
            patch.discountType = normalizeDiscount(backup.discountType);
            break;
          case "homeMunicipality":
            patch.homeMunicipality = normalizeMunicipality(backup.homeMunicipality);
            break;
          case "homeBarangay":
            patch.homeBarangay = backup.homeBarangay
              ? sanitizeText(backup.homeBarangay, 100, "") || null
              : null;
            break;
          case "homeLat":
          case "homeLng": {
            const coords = normalizeHomeCoords(backup.homeLat, backup.homeLng);
            patch.homeLat = coords ? coords.lat : null;
            patch.homeLng = coords ? coords.lng : null;
            break;
          }
          case "language":
            patch.language = backup.language === "fil" ? "fil" : "en";
            break;
        }
      }
      return patch;
    },
    []
  );

  const pushProfilePatch = useCallback(
    async (
      uid: string,
      patch: Record<string, unknown>
    ): Promise<{
      ok: boolean;
      reason:
        | "ok"
        | "offline"
        | "permission"
        | "auth_expired"
        | "not_found"
        | "error"
        | "account_changed";
    }> => {
      if (auth.currentUser?.uid !== uid) return { ok: false, reason: "account_changed" };
      // Offline: never wait on the network. The pending backup keeps the edit for retry.
      if (isBrowserOffline()) return { ok: false, reason: "offline" };
      try {
        await withTimeout(
          updateDoc(doc(db, "users", uid), { ...patch, updatedAt: serverTimestamp() }),
          15000,
          "profile update"
        );
        if (auth.currentUser?.uid !== uid) return { ok: false, reason: "account_changed" };
        return { ok: true, reason: "ok" };
      } catch (err) {
        if (auth.currentUser?.uid !== uid) return { ok: false, reason: "account_changed" };
        const lower = extractErrorText(err).toLowerCase();
        if (lower.includes("not-found") || lower.includes("no document to update")) {
          return { ok: false, reason: "not_found" };
        }
        const kind = classifyAccountSyncError(err);
        if (kind === "offline" || kind === "timeout" || kind === "unavailable") {
          return { ok: false, reason: "offline" };
        }
        if (kind === "permission") return { ok: false, reason: "permission" };
        if (kind === "auth_expired") return { ok: false, reason: "auth_expired" };
        if (isTransientFirestoreError(err)) return { ok: false, reason: "offline" };
        if (isPermissionDeniedError(err)) return { ok: false, reason: "permission" };
        return { ok: false, reason: "error" };
      }
    },
    []
  );

  const scheduleProfileRetry = useCallback(
    (uid: string) => {
      if (typeof window === "undefined") return;
      if (auth.currentUser?.uid !== uid) return;
      const prev = pendingRetryAttemptsRef.current;
      const attempts = prev.uid === uid ? prev.attempts : 0;
      // Bounded automatic retries (5s, 10s, 20s, 40s, 60s). Manual retry, the
      // online event and the next sign-in still work after the cap.
      if (attempts >= 5) return;
      clearPendingRetryTimer();
      pendingRetryAttemptsRef.current = { uid, attempts: attempts + 1 };
      const delayMs = Math.min(60000, 5000 * 2 ** attempts);
      pendingRetryTimerRef.current = window.setTimeout(() => {
        pendingRetryTimerRef.current = null;
        if (auth.currentUser?.uid !== uid) return;
        void retryPendingProfileSaveRef.current(uid, true);
      }, delayMs);
    },
    [clearPendingRetryTimer]
  );

  const schedulePrefsRetry = useCallback(
    (uid: string) => {
      if (typeof window === "undefined") return;
      if (auth.currentUser?.uid !== uid) return;
      const prev = prefsRetryAttemptsRef.current;
      const attempts = prev.uid === uid ? prev.attempts : 0;
      // Same bounded backoff as profile retries; manual retry and online event always work.
      if (attempts >= 5) return;
      clearPrefsRetryTimer();
      prefsRetryAttemptsRef.current = { uid, attempts: attempts + 1 };
      const delayMs = Math.min(60000, 5000 * 2 ** attempts);
      prefsRetryTimerRef.current = window.setTimeout(() => {
        prefsRetryTimerRef.current = null;
        if (auth.currentUser?.uid !== uid) return;
        void retryPendingPrefsRef.current(uid, true);
      }, delayMs);
    },
    [clearPrefsRetryTimer]
  );

  const buildLocalFallbackProfile = useCallback((fbUser: User): MoryonUserProfile => {
    const resolvedEmail = (
      fbUser.email ||
      fbUser.providerData.find((p) => Boolean(p?.email))?.email ||
      ""
    ).trim();
    const defaultDiscount: CommuterDiscountType =
      prefsRef.current.fareType === "discounted" ? "student" : "regular";
    const storedProfile = readStoredProfileBackup(fbUser.uid);
    const storedOrigin = readStoredHomeOrigin(fbUser.uid);
    const fbCreatedMs = fbUser.metadata?.creationTime
      ? Date.parse(fbUser.metadata.creationTime)
      : NaN;
    const coords = normalizeHomeCoords(
      storedProfile?.homeLat ?? storedOrigin?.lat,
      storedProfile?.homeLng ?? storedOrigin?.lng
    );
    return {
      uid: fbUser.uid,
      displayName: sanitizeText(
        storedProfile?.displayName || fbUser.displayName || resolvedEmail.split("@")[0] || "Marinduque Commuter",
        100,
        "Marinduque Commuter"
      ),
      email: resolvedEmail,
      photoURL: sanitizeHttpsUrl(fbUser.photoURL ?? storedProfile?.photoURL),
      avatarDataUrl: storedProfile?.avatarDataUrl ?? readStoredCustomAvatar(fbUser.uid),
      role: ADMIN_EMAILS.includes(resolvedEmail.toLowerCase().trim()) ? "admin" : "commuter",
      discountType: storedProfile?.discountType ?? defaultDiscount,
      homeMunicipality: storedProfile?.homeMunicipality ?? storedOrigin?.municipality ?? "Boac",
      homeBarangay: storedProfile?.homeBarangay ?? storedOrigin?.barangay ?? null,
      homeLat: coords ? coords.lat : null,
      homeLng: coords ? coords.lng : null,
      language: storedProfile?.language ?? (prefsRef.current.language === "fil" ? "fil" : "en"),
      createdAtMs: Number.isFinite(fbCreatedMs) ? fbCreatedMs : null
    };
  }, []);

  const applyScopedHomeOrigin = useCallback(
    (
      uid: string | null,
      municipality?: MunicipalityName,
      barangay?: string | null,
      lat?: number | null,
      lng?: number | null,
      recenter = false
    ) => {
      const coords = normalizeHomeCoords(lat, lng);
      if (uid && municipality && coords) {
        const name = formatHomeOriginName(municipality, barangay);
        writeStoredHomeOrigin(uid, {
          name,
          municipality,
          barangay: barangay || null,
          lat: coords.lat,
          lng: coords.lng,
          source: barangay ? "barangay" : "municipality",
          updatedAtMs: Date.now()
        });
        setOriginPoint({ name, lat: coords.lat, lng: coords.lng });
        if (recenter) {
          setCamera((c) => ({ ...c, lat: coords.lat, lng: coords.lng, zoom: Math.max(c.zoom, 13.5) }));
        }
        return;
      }
      const stored = readStoredHomeOrigin(uid);
      if (stored) {
        setOriginPoint({ name: stored.name, lat: stored.lat, lng: stored.lng });
        if (recenter) {
          setCamera((c) => ({ ...c, lat: stored.lat, lng: stored.lng, zoom: Math.max(c.zoom, 13.5) }));
        }
      } else {
        setOriginPoint({ ...DEFAULT_NEUTRAL_ORIGIN });
      }
    },
    [setCamera, setOriginPoint]
  );

  const ensureUserProfile = useCallback(
    async (fbUser: User): Promise<MoryonUserProfile | null> => {
      const resolvedEmail = (
        fbUser.email ||
        fbUser.providerData.find((p) => Boolean(p?.email))?.email ||
        ""
      ).trim();
      if (!fbUser.uid || !resolvedEmail) return null;
      if (inFlightProfileRef.current && inFlightProfileRef.current.uid === fbUser.uid) {
        return inFlightProfileRef.current.promise;
      }

      const path = `users/${fbUser.uid}`;
      const userRef = doc(db, "users", fbUser.uid);

      const loadProfileFromSnap = (data: Record<string, unknown>): MoryonUserProfile => {
        const uid = fbUser.uid;
        const storedProfile = readStoredProfileBackup(uid);
        const storedOrigin = readStoredHomeOrigin(uid);
        const remoteUpdatedAt =
          data.updatedAt && typeof (data.updatedAt as { toMillis?: () => number }).toMillis === "function"
            ? (data.updatedAt as { toMillis: () => number }).toMillis()
            : 0;
        const pendingFields = storedProfile?.pendingFields ?? [];
        const hasPendingLocalEdits =
          Boolean(storedProfile?.pendingCloudSync) && pendingFields.length > 0;
        const legacyPendingWithoutFields =
          Boolean(storedProfile?.pendingCloudSync) && pendingFields.length === 0;
        const resolution = resolveProfileSyncOnLoad({
          hasPendingLocalEdits,
          legacyPendingWithoutFields,
          baseUpdatedAtMs: storedProfile?.baseUpdatedAtMs ?? 0,
          remoteUpdatedAtMs: remoteUpdatedAt
        });
        const useLocalCore = resolution === "use_local_pending" && Boolean(storedProfile);
        const conflictResolved = resolution === "conflict_preserve_both";
        if (conflictResolved && storedProfile) {
          // Preserve unsynced local edits separately; never auto-overwrite newer cloud data.
          writeStoredProfileConflict(uid, storedProfile);
        }
        lastRemoteUpdatedAtRef.current = { uid, ms: remoteUpdatedAt };

        const fbCreatedMs = fbUser.metadata?.creationTime
          ? Date.parse(fbUser.metadata.creationTime)
          : NaN;
        const remoteCreatedAtMs =
          data.createdAt &&
          typeof (data.createdAt as { toMillis?: () => number }).toMillis === "function"
            ? (data.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        const resolvedCreatedAtMs =
          remoteCreatedAtMs > 0
            ? remoteCreatedAtMs
            : Number.isFinite(fbCreatedMs)
              ? fbCreatedMs
              : null;
        const syncMeta = readAccountSyncMeta(uid);
        const remotePrefsSnap = buildCommuterPrefsSnapshot(data.prefs);
        const pendingPrefsSnap = syncMeta.pendingPrefs;
        let prefsToApply: CommuterPrefsSnapshot | null = null;
        let keepPrefsPending = false;
        if (remotePrefsSnap) {
          const prefsResolution = resolveProfileSyncOnLoad({
            hasPendingLocalEdits: Boolean(pendingPrefsSnap),
            baseUpdatedAtMs: syncMeta.prefsBaseUpdatedAtMs,
            remoteUpdatedAtMs: remoteUpdatedAt
          });
          if (prefsResolution === "use_local_pending") {
            keepPrefsPending = true;
          } else {
            if (prefsResolution === "conflict_preserve_both" && pendingPrefsSnap) {
              // Preserve unsynced local preferences separately; adopt the cloud copy.
              savePrefsConflict(uid, pendingPrefsSnap);
              clearPendingCommuterPrefs(uid, remoteUpdatedAt || Date.now());
            }
            prefsToApply = remotePrefsSnap;
          }
        } else if (pendingPrefsSnap) {
          keepPrefsPending = true;
        }

        const hasOwn = (key: string) => Object.prototype.hasOwnProperty.call(data, key);
        const remoteMuni = normalizeMunicipality(data.homeMunicipality);
        const remoteBrgy =
          typeof data.homeBarangay === "string" && data.homeBarangay.trim().length > 0
            ? sanitizeText(data.homeBarangay, 100, "")
            : null;
        const remoteCoords = normalizeHomeCoords(data.homeLat, data.homeLng);
        const localCoords = normalizeHomeCoords(
          storedProfile?.homeLat ?? storedOrigin?.lat,
          storedProfile?.homeLng ?? storedOrigin?.lng
        );
        const remoteAvatar = sanitizeAvatarDataUrl(data.avatarDataUrl);
        const remotePhoto = sanitizeHttpsUrl(
          typeof data.photoURL === "string" ? data.photoURL : fbUser.photoURL
        );
        const remoteDiscount = normalizeDiscount(data.discountType);
        const remoteLanguage: "en" | "fil" = data.language === "fil" ? "fil" : "en";
        const remoteDisplayName = sanitizeText(
          String(data.displayName ?? fbUser.displayName ?? "Marinduque Commuter"),
          100,
          "Marinduque Commuter"
        );

        let loaded: MoryonUserProfile;
        if (useLocalCore && storedProfile) {
          loaded = {
            uid,
            displayName: storedProfile.displayName,
            email: resolvedEmail,
            photoURL: remotePhoto ?? storedProfile.photoURL,
            avatarDataUrl: storedProfile.avatarDataUrl,
            role: ADMIN_EMAILS.includes(resolvedEmail.toLowerCase().trim()) ? "admin" : normalizeRole(data.role),
            discountType: storedProfile.discountType,
            homeMunicipality: storedProfile.homeMunicipality,
            homeBarangay: storedProfile.homeBarangay,
            homeLat: storedProfile.homeLat,
            homeLng: storedProfile.homeLng,
            language: storedProfile.language,
            createdAtMs: resolvedCreatedAtMs
          };
        } else {
          // Cloud document is authoritative. Fall back to local values only for optional
          // fields that are absent from the cloud document (never override present values).
          const fallbackAvatar = storedProfile?.avatarDataUrl ?? readStoredCustomAvatar(uid);
          const resolvedAvatar = hasOwn("avatarDataUrl") ? remoteAvatar : fallbackAvatar;
          const resolvedBrgy = hasOwn("homeBarangay")
            ? remoteBrgy
            : storedProfile?.homeBarangay ?? storedOrigin?.barangay ?? null;
          const resolvedCoords =
            hasOwn("homeLat") || hasOwn("homeLng") ? remoteCoords : remoteCoords ?? localCoords;
          loaded = {
            uid,
            displayName: remoteDisplayName,
            email: resolvedEmail,
            photoURL: remotePhoto,
            avatarDataUrl: resolvedAvatar,
            role: ADMIN_EMAILS.includes(resolvedEmail.toLowerCase().trim()) ? "admin" : normalizeRole(data.role),
            discountType: remoteDiscount,
            homeMunicipality: remoteMuni,
            homeBarangay: resolvedBrgy,
            homeLat: resolvedCoords ? resolvedCoords.lat : null,
            homeLng: resolvedCoords ? resolvedCoords.lng : null,
            language: remoteLanguage,
            createdAtMs: resolvedCreatedAtMs
          };
        }
        if (loaded.avatarDataUrl) {
          writeStoredCustomAvatar(uid, loaded.avatarDataUrl);
        }
        const keepPending = useLocalCore && Boolean(storedProfile);
        writeStoredProfileBackup({
          uid: loaded.uid,
          displayName: loaded.displayName,
          email: loaded.email,
          photoURL: loaded.photoURL,
          avatarDataUrl: loaded.avatarDataUrl,
          discountType: loaded.discountType,
          homeMunicipality: loaded.homeMunicipality,
          homeBarangay: loaded.homeBarangay,
          homeLat: loaded.homeLat,
          homeLng: loaded.homeLng,
          language: loaded.language,
          updatedAtMs: keepPending && storedProfile ? storedProfile.updatedAtMs : remoteUpdatedAt || Date.now(),
          pendingCloudSync: keepPending,
          pendingFields: keepPending ? storedProfile?.pendingFields : undefined,
          pendingSyncAtMs: keepPending ? storedProfile?.pendingSyncAtMs : undefined,
          baseUpdatedAtMs: keepPending ? storedProfile?.baseUpdatedAtMs : remoteUpdatedAt || undefined
        });
        if (auth.currentUser?.uid !== uid) {
          // Account changed while loading: never apply stale profile data to the next account.
          return loaded;
        }
        setProfile(loaded);
        if (keepPending) {
          setProfileSyncState("pending", true);
        } else if (conflictResolved) {
          setProfileSyncState("idle", false);
          showToast(
            fil
              ? "May bagong cloud data mula sa ibang device. Nai-load ito, at hiwalay na naka-backup ang dating hindi pa na-sync na lokal na kopya."
              : "Newer cloud changes were loaded. Your earlier unsynced local edits were kept in a separate backup."
          );
        } else {
          setProfileSyncState("idle", false);
        }
        applyScopedHomeOrigin(
          uid,
          loaded.homeMunicipality,
          loaded.homeBarangay,
          loaded.homeLat,
          loaded.homeLng,
          false
        );
        const targetFareType: "regular" | "discounted" =
          loaded.discountType === "regular" ? "regular" : "discounted";
        const basePrefsUpdate: {
          fareType?: "regular" | "discounted";
          language?: "en" | "fil";
        } = {};
        if (prefsRef.current.fareType !== targetFareType) basePrefsUpdate.fareType = targetFareType;
        if (prefsRef.current.language !== loaded.language) basePrefsUpdate.language = loaded.language;
        prefsLastSyncedUidRef.current = uid;
        if (prefsToApply) {
          const mergedPrefs = {
            ...prefsRef.current,
            ...prefsToApply,
            ...basePrefsUpdate,
            language: loaded.language,
            fareType: targetFareType
          };
          const appliedSnap = buildCommuterPrefsSnapshot(mergedPrefs);
          prefsLastSyncedSnapRef.current = appliedSnap ? commuterPrefsKey(appliedSnap) : "";
          updatePrefs(mergedPrefs);
          if (auth.currentUser?.uid === uid) {
            setPrefsSyncStatus("synced");
            setPrefsSyncErrorKind(null);
          }
        } else {
          if (Object.keys(basePrefsUpdate).length > 0) updatePrefs(basePrefsUpdate);
          if (keepPrefsPending) {
            prefsLastSyncedSnapRef.current = pendingPrefsSnap ? commuterPrefsKey(pendingPrefsSnap) : "";
            if (auth.currentUser?.uid === uid) setPrefsSyncStatus("pending");
          } else {
            prefsLastSyncedSnapRef.current = "";
            if (auth.currentUser?.uid === uid) {
              setPrefsSyncStatus("idle");
              setPrefsSyncErrorKind(null);
            }
          }
        }
        return loaded;
      };

      const runProfileLoad = async (): Promise<MoryonUserProfile | null> => {
        try {
          const snap = await withTimeout(getDoc(userRef), 15000, "profile load");
          if (snap.exists()) {
            return loadProfileFromSnap(snap.data());
          }

          // First-time sign-in: create strict commuter profile locked to role = "commuter"
          const defaultDiscount: CommuterDiscountType =
            prefsRef.current.fareType === "discounted" ? "student" : "regular";
          const defaultName = sanitizeText(
            fbUser.displayName || resolvedEmail.split("@")[0] || "Marinduque Commuter",
            100,
            "Marinduque Commuter"
          );
          const safePhoto = sanitizeHttpsUrl(fbUser.photoURL);
          const lang: "en" | "fil" = prefsRef.current.language === "fil" ? "fil" : "en";

          try {
            // Additive create with the existing schema fields only. Never overwrites an existing doc
            // (a concurrent create is detected and the existing document is loaded instead).
            await withTimeout(
              setDoc(userRef, {
                ...buildNewProfileDocument({
                  uid: fbUser.uid,
                  displayName: defaultName,
                  email: resolvedEmail,
                  photoURL: safePhoto,
                  discountType: defaultDiscount,
                  language: lang
                }),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              }),
              15000,
              "profile create"
            );
          } catch (writeErr) {
            // If another concurrent session created the profile just ahead of us, load it instead of failing
            try {
              const retrySnap = await withTimeout(getDoc(userRef), 10000, "profile reload");
              if (retrySnap.exists()) {
                return loadProfileFromSnap(retrySnap.data());
              }
            } catch {
              // Fall through to structured Firestore error reporting below
            }
            handleFirestoreError(writeErr, OperationType.CREATE, path);
          }

          const created: MoryonUserProfile = {
            uid: fbUser.uid,
            displayName: defaultName,
            email: resolvedEmail,
            photoURL: safePhoto,
            avatarDataUrl: null,
            role: ADMIN_EMAILS.includes(resolvedEmail.toLowerCase().trim()) ? "admin" : "commuter",
            discountType: defaultDiscount,
            homeMunicipality: "Boac",
            homeBarangay: null,
            homeLat: null,
            homeLng: null,
            language: lang,
            createdAtMs: Date.now()
          };
          const createdNowMs = Date.now();
          lastRemoteUpdatedAtRef.current = { uid: fbUser.uid, ms: createdNowMs };
          markAccountSyncSuccess(fbUser.uid, createdNowMs, { profile: true });
          writeStoredProfileBackup({
            uid: created.uid,
            displayName: created.displayName,
            email: created.email,
            photoURL: created.photoURL,
            avatarDataUrl: created.avatarDataUrl,
            discountType: created.discountType,
            homeMunicipality: created.homeMunicipality,
            homeBarangay: created.homeBarangay,
            homeLat: created.homeLat,
            homeLng: created.homeLng,
            language: created.language,
            updatedAtMs: createdNowMs,
            pendingCloudSync: false,
            baseUpdatedAtMs: createdNowMs
          });
          if (auth.currentUser?.uid === fbUser.uid) {
            setProfile(created);
            setLastSuccessfulSyncAtMs(createdNowMs);
            setProfileSyncState("idle", false);
            applyScopedHomeOrigin(fbUser.uid, "Boac", null, null, null, false);
            prefsLastSyncedUidRef.current = fbUser.uid;
            prefsLastSyncedSnapRef.current = "";
          }
          return created;
        } catch (readErr) {
          if (readErr instanceof Error && readErr.message.startsWith("{")) {
            throw readErr;
          }
          handleFirestoreError(readErr, OperationType.GET, path);
        }
      };

      const promise = runProfileLoad();
      inFlightProfileRef.current = { uid: fbUser.uid, promise };
      try {
        return await promise;
      } finally {
        if (inFlightProfileRef.current?.promise === promise) {
          inFlightProfileRef.current = null;
        }
      }
    },
    [applyScopedHomeOrigin, updatePrefs, setProfileSyncState, showToast, fil]
  );

  const syncCloudData = useCallback(
    async (silent = false): Promise<CloudSyncSummary | null> => {
      const currentUser = auth.currentUser;
      if (!currentUser || (!currentUser.emailVerified && !isGoogleAuthUser)) return null;
      if (inFlightSyncRef.current) return inFlightSyncRef.current;

      const runSync = async (): Promise<CloudSyncSummary | null> => {
        setIsSyncing(true);
        setAuthError(null);
        try {
          await ensureUserProfile(currentUser);
          const uid = currentUser.uid;
          if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
        const placesColPath = `users/${uid}/savedPlaces`;
        const logsColPath = `users/${uid}/rideLogs`;
        let dataOperationFailed = false;
        const pendingQueue = readPendingAccountDeletes(uid);
        const pendingPlaceDeleteSet = new Set(
          pendingQueue.placeDeletes.map((x) => sanitizeDocId(x.id, "place"))
        );
        const pendingLogDeleteSet = new Set(
          pendingQueue.rideLogDeletes.map((x) => sanitizeDocId(x.id, "log"))
        );

        // 0a. Confirmed removals: delete queued saved places from the owner's cloud FIRST so
        // they are never downloaded again. Each tombstone is cleared only after success.
        for (const del of pendingQueue.placeDeletes) {
          if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
          const docId = sanitizeDocId(del.id, "place");
          try {
            await withTimeout(
              deleteDoc(doc(db, "users", uid, "savedPlaces", docId)),
              15000,
              "saved place delete"
            );
            removePlaceDelete(uid, del.id);
            pendingPlaceDeleteSet.delete(docId);
          } catch {
            // Kept in the queue; it stays hidden locally and retries on the next sync.
            dataOperationFailed = true;
          }
        }

        // 1. Bounded one-time read of saved places (max 50)
        const remotePlaceIds = new Set<string>();
        const remotePlaceMatchKeys = new Set<string>();
        let placesDownloaded = 0;
        try {
          const placesSnap = await withTimeout(
            getDocs(query(collection(db, "users", uid, "savedPlaces"), limit(50))),
            15000,
            "saved places read"
          );
          const localPlaces = savedPlacesRef.current;
          placesSnap.forEach((docSnap) => {
            remotePlaceIds.add(docSnap.id);
            const d = docSnap.data();
            const lat = Number(d.lat);
            const lng = Number(d.lng);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            const name = sanitizeText(String(d.name ?? ""), 160, "");
            const label = sanitizeText(String(d.label ?? ""), 60, name || "Saved");
            if (!name) return;
            for (const key of buildPlaceMatchKeys({ lat, lng, label, name })) {
              remotePlaceMatchKeys.add(key);
            }
            if (pendingPlaceDeleteSet.has(docSnap.id)) return;
            const existsLocally = localPlaces.some(
              (lp) =>
                sanitizeDocId(lp.id, "place") === docSnap.id ||
                (Math.abs(lp.lat - lat) < 0.0001 &&
                  Math.abs(lp.lng - lng) < 0.0001 &&
                  lp.label.toLowerCase() === label.toLowerCase())
            );
            if (!existsLocally) {
              addSavedPlace({ label, name, lat, lng }, { id: docSnap.id, silent: true });
              placesDownloaded++;
            }
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, placesColPath);
        }

        // 2. Upload up to 25 local saved places missing in cloud
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
        let placesUploaded = 0;
        const placeBatch = writeBatch(db);
        for (const lp of savedPlacesRef.current.slice(0, 25)) {
          const docId = sanitizeDocId(lp.id, "place");
          if (remotePlaceIds.has(docId) || pendingPlaceDeleteSet.has(docId)) continue;
          if (!Number.isFinite(lp.lat) || !Number.isFinite(lp.lng)) continue;
          if (lp.lat < -90 || lp.lat > 90 || lp.lng < -180 || lp.lng > 180) continue;
          // Do not upload a second copy of a real place that is already in the cloud
          // under another document ID (for example, saved first on another device).
          const localMatchKeys = buildPlaceMatchKeys({
            lat: lp.lat,
            lng: lp.lng,
            label: lp.label,
            name: lp.name
          });
          if (localMatchKeys.some((key) => remotePlaceMatchKeys.has(key))) continue;
          const ref = doc(db, "users", uid, "savedPlaces", docId);
          placeBatch.set(ref, {
            id: docId,
            uid,
            label: sanitizeText(lp.label, 60, "Saved"),
            name: sanitizeText(lp.name, 160, "Marinduque Place"),
            lat: lp.lat,
            lng: lp.lng,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          placesUploaded++;
        }
        if (placesUploaded > 0) {
          try {
            await withTimeout(placeBatch.commit(), 15000, "saved places write");
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, placesColPath);
          }
        }

        // 0b. Confirmed ride-log removals / clear-all before downloading so deleted
        // records never come back. Markers clear only after confirmed deletes.
        const queueAfterPlaces = readPendingAccountDeletes(uid);
        const clearedAtMs = queueAfterPlaces.rideLogsClearedAtMs;
        if (clearedAtMs > 0) {
          try {
            const clearSnap = await withTimeout(
              getDocs(query(collection(db, "users", uid, "rideLogs"), limit(50))),
              15000,
              "ride logs cleanup read"
            );
            let allDeleted = true;
            for (const docSnap of clearSnap.docs) {
              const started = Number(docSnap.data().startedAtMs) || 0;
              if (!isRideLogCoveredByClear(started, clearedAtMs)) continue;
              try {
                await withTimeout(
                  deleteDoc(doc(db, "users", uid, "rideLogs", docSnap.id)),
                  15000,
                  "ride log clear"
                );
                pendingLogDeleteSet.add(docSnap.id);
              } catch {
                allDeleted = false;
                dataOperationFailed = true;
              }
            }
            if (allDeleted) {
              const checkSnap = await withTimeout(
                getDocs(query(collection(db, "users", uid, "rideLogs"), limit(50))),
                15000,
                "ride logs cleanup check"
              );
              const remainingCleared = checkSnap.docs.some((docSnap) =>
                isRideLogCoveredByClear(Number(docSnap.data().startedAtMs) || 0, clearedAtMs)
              );
              if (!remainingCleared) clearRideLogsClearedMarker(uid);
            }
          } catch {
            dataOperationFailed = true;
          }
        }
        for (const del of readPendingAccountDeletes(uid).rideLogDeletes) {
          if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
          const docId = sanitizeDocId(del.id, "log");
          try {
            await withTimeout(
              deleteDoc(doc(db, "users", uid, "rideLogs", docId)),
              15000,
              "ride log delete"
            );
            removeRideLogDelete(uid, del.id);
            pendingLogDeleteSet.delete(docId);
          } catch {
            dataOperationFailed = true;
          }
        }

        // 3. Bounded one-time read of ride logs (max 50)
        const remoteLogIds = new Set<string>();
        const remoteLogLikes: Array<{ id: string; startedAtMs: number; destinationName: string }> = [];
        let logsDownloaded = 0;
        try {
          const logsSnap = await withTimeout(
            getDocs(query(collection(db, "users", uid, "rideLogs"), limit(50))),
            15000,
            "ride logs read"
          );
          const localLogs = rideLogsRef.current;
          logsSnap.forEach((docSnap) => {
            remoteLogIds.add(docSnap.id);
            const d = docSnap.data();
            const startedAtMs = Number(d.startedAtMs);
            const endedAtMs = Number(d.endedAtMs);
            if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return;
            remoteLogLikes.push({
              id: docSnap.id,
              startedAtMs,
              destinationName: String(d.destinationName ?? "")
            });
            // Never resurrect a record the user removed (or cleared) on this account.
            if (pendingLogDeleteSet.has(docSnap.id)) return;
            if (isRideLogCoveredByClear(startedAtMs, clearedAtMs)) return;
            const existsLocally = localLogs.some(
              (ll) =>
                sanitizeDocId(ll.id, "log") === docSnap.id ||
                (Math.abs(ll.startedAtMs - startedAtMs) < 1000 &&
                  ll.destinationName === String(d.destinationName ?? ""))
            );
            if (!existsLocally) {
              const source = VALID_SOURCES.includes(d.source as RideLogSource)
                ? (d.source as RideLogSource)
                : "manual";
              const vehicleType = VALID_MODES.includes(d.vehicleType as TransportMode)
                ? (d.vehicleType as TransportMode)
                : "tricycle";
              const fareStatus = VALID_FARE_STATUSES.includes(d.fareStatus as RideLogFareStatus)
                ? (d.fareStatus as RideLogFareStatus)
                : "unavailable";
              addRideLog({
                id: docSnap.id,
                source,
                tripCode: typeof d.tripCode === "string" ? d.tripCode.slice(0, 40) : null,
                startedAtMs,
                endedAtMs: Number.isFinite(endedAtMs) && endedAtMs >= startedAtMs ? endedAtMs : startedAtMs,
                vehicleType,
                passengerType: d.passengerType === "discounted" ? "discounted" : "regular",
                originName: sanitizeText(String(d.originName ?? ""), 160, "Origin"),
                destinationName: sanitizeText(String(d.destinationName ?? ""), 160, "Destination"),
                destinationMunicipality: sanitizeText(
                  String(d.destinationMunicipality ?? "Boac"),
                  60,
                  "Boac"
                ),
                distanceKm: Math.max(0, Math.min(2000, Number(d.distanceKm) || 0)),
                durationSec: Math.max(0, Math.min(604800, Number(d.durationSec) || 0)),
                farePhp:
                  typeof d.farePhp === "number" && Number.isFinite(d.farePhp) && d.farePhp >= 0
                    ? d.farePhp
                    : null,
                fareStatus,
                notes: typeof d.notes === "string" ? d.notes.slice(0, 400) : undefined
              }, { silent: true });
              logsDownloaded++;
            }
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, logsColPath);
        }

        // 4. Upload up to 25 recent local ride logs missing in cloud
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
        let logsUploaded = 0;
        const uploadedLocalLogIds = new Set<string>();
        const logBatch = writeBatch(db);
        for (const ll of rideLogsRef.current.slice(0, 25)) {
          const docId = sanitizeDocId(ll.id, "log");
          if (remoteLogIds.has(docId) || pendingLogDeleteSet.has(docId)) continue;
          if (isRideLogCoveredByClear(Number(ll.startedAtMs) || 0, clearedAtMs)) continue;
          // Prevent duplicate cloud records of the same trip saved under another ID.
          if (
            isDuplicateRideLog(remoteLogLikes, {
              id: docId,
              startedAtMs: Number(ll.startedAtMs) || 0,
              destinationName: ll.destinationName
            })
          ) {
            continue;
          }
          const startedAtMs = Math.max(1, Math.min(4102444800000, Math.round(ll.startedAtMs || Date.now())));
          const endedAtMs = Math.max(
            startedAtMs,
            Math.min(4102444800000, Math.round(ll.endedAtMs || startedAtMs))
          );
          const source = VALID_SOURCES.includes(ll.source) ? ll.source : "manual";
          const vehicleType = VALID_MODES.includes(ll.vehicleType) ? ll.vehicleType : "tricycle";
          const fareStatus = VALID_FARE_STATUSES.includes(ll.fareStatus)
            ? ll.fareStatus
            : "unavailable";
          const farePhp =
            typeof ll.farePhp === "number" &&
            Number.isFinite(ll.farePhp) &&
            ll.farePhp >= 0 &&
            ll.farePhp <= 100000
              ? ll.farePhp
              : null;

          const ref = doc(db, "users", uid, "rideLogs", docId);
          logBatch.set(ref, {
            id: docId,
            uid,
            source,
            tripCode: ll.tripCode ? String(ll.tripCode).slice(0, 40) : null,
            startedAtMs,
            endedAtMs,
            manilaTimestamp: sanitizeText(ll.manilaTimestamp, 80, new Date(startedAtMs).toISOString()),
            vehicleType,
            passengerType: ll.passengerType === "discounted" ? "discounted" : "regular",
            originName: sanitizeText(ll.originName, 160, "Origin"),
            destinationName: sanitizeText(ll.destinationName, 160, "Destination"),
            destinationMunicipality: sanitizeText(ll.destinationMunicipality, 60, "Boac"),
            distanceKm: Math.max(0, Math.min(2000, Number(ll.distanceKm) || 0)),
            durationSec: Math.max(0, Math.min(604800, Number(ll.durationSec) || 0)),
            farePhp,
            fareStatus,
            notes: ll.notes ? String(ll.notes).slice(0, 400) : null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          uploadedLocalLogIds.add(ll.id);
          logsUploaded++;
        }
        if (logsUploaded > 0) {
          try {
            await withTimeout(logBatch.commit(), 15000, "ride logs write");
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, logsColPath);
          }
        }
        // Uploaded logs already carry the latest notes/fare, so their edit markers can clear.
        for (const localId of uploadedLocalLogIds) {
          removeRideLogUpdate(uid, localId);
        }

        // 5. Confirmed ride-log note / fare updates for logs already in the cloud.
        for (const pendingId of readPendingAccountDeletes(uid).rideLogUpdateIds) {
          if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
          if (uploadedLocalLogIds.has(pendingId)) continue;
          const docId = sanitizeDocId(pendingId, "log");
          if (!remoteLogIds.has(docId)) continue;
          const localLog = rideLogsRef.current.find((l) => l.id === pendingId);
          if (!localLog) {
            removeRideLogUpdate(uid, pendingId);
            continue;
          }
          const fareStatus = VALID_FARE_STATUSES.includes(localLog.fareStatus)
            ? localLog.fareStatus
            : "unavailable";
          const farePhp =
            typeof localLog.farePhp === "number" &&
            Number.isFinite(localLog.farePhp) &&
            localLog.farePhp >= 0 &&
            localLog.farePhp <= 100000
              ? localLog.farePhp
              : null;
          try {
            await withTimeout(
              updateDoc(doc(db, "users", uid, "rideLogs", docId), {
                notes: localLog.notes ? String(localLog.notes).slice(0, 400) : null,
                farePhp,
                fareStatus,
                updatedAt: serverTimestamp()
              }),
              15000,
              "ride log update"
            );
            removeRideLogUpdate(uid, pendingId);
          } catch {
            dataOperationFailed = true;
          }
        }

        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return null;
        const remainingPending = hasPendingAccountDeletes(uid);
        const summary: CloudSyncSummary = {
          syncedAtMs: Date.now(),
          placesUploaded,
          placesDownloaded,
          logsUploaded,
          logsDownloaded
        };
        setLastSync(summary);
        if (remainingPending) {
          // Not everything reached the server yet: keep the waiting state, never claim success.
          setDataPendingChanges(true);
          if (dataOperationFailed) setDataSyncErrorKind("unknown");
          if (!silent) {
            showToast(
              fil
                ? "Naka-save sa device ang iyong data; hinihintay ang sync."
                : "Changes saved locally. Waiting for sync."
            );
          }
          return summary;
        }
        // Server confirmed the sync: record the time for the account dashboard.
        // Pending preference changes keep their own pending state until confirmed.
        setDataPendingChanges(false);
        setDataSyncErrorKind(null);
        markAccountSyncSuccess(uid, summary.syncedAtMs);
        setLastSuccessfulSyncAtMs(summary.syncedAtMs);
        if (!silent) {
          showToast(
            fil
              ? `Na-sync na! (${placesUploaded + logsUploaded} na-upload, ${placesDownloaded + logsDownloaded} nakuha)`
              : `Cloud synced (${placesUploaded + logsUploaded} uploaded, ${placesDownloaded + logsDownloaded} restored)`
          );
        }
        return summary;
      } catch (err) {
        if (auth.currentUser?.uid !== currentUser.uid || accountScopeUid !== currentUser.uid) {
          return null;
        }
        const kind = classifyAccountSyncError(err);
        if (hasPendingAccountDeletes(currentUser.uid)) setDataPendingChanges(true);
        setDataSyncErrorKind(kind);
        const msg = fil
          ? "Naka-save sa device ang iyong data; susubukan muli ang cloud sync kapag may connection."
          : "Your data is saved on this device; cloud sync will retry when available.";
        if (!silent) {
          setAuthError(msg);
          showToast(msg);
        }
        return null;
        } finally {
          setIsSyncing(false);
        }
      };

      const syncPromise = runSync();
      inFlightSyncRef.current = syncPromise;
      try {
        return await syncPromise;
      } finally {
        if (inFlightSyncRef.current === syncPromise) {
          inFlightSyncRef.current = null;
        }
      }
    },
    [ensureUserProfile, addSavedPlace, addRideLog, showToast, fil, accountScopeUid, isGoogleAuthUser]
  );

  const autoSyncReadyUidRef = useRef<string | null>(null);
  const lastAutoSyncedSigRef = useRef<string>("");

  const currentDataSig = useMemo(() => {
    const placeIds = savedPlaces.slice(0, 25).map((p) => p.id).join(",");
    const logIds = rideLogs
      .slice(0, 25)
      .map((l) => `${l.id}:${l.startedAtMs}:${l.farePhp ?? ""}:${l.fareStatus}:${l.notes ?? ""}`)
      .join(",");
    return `${savedPlaces.length}|${placeIds}#${rideLogs.length}|${logIds}`;
  }, [savedPlaces, rideLogs]);
  const currentDataSigRef = useRef(currentDataSig);
  currentDataSigRef.current = currentDataSig;

  useEffect(() => {
    const unsub = onAuthStateChanged(
      auth,
      (fbUser) => {
        setUser(fbUser);
        setAuthReady(true);
        if (!fbUser) {
          // Drop every account-owned value from memory and switch storage back to guest scope.
          resetAccountSyncRuntime();
          applyAccountScope(null);
          applyScopedHomeOrigin(null, undefined, null, null, null, false);
          return;
        }
        // Switch local storage to this account's own UID-scoped keys before any sync runs.
        applyAccountScope(fbUser.uid);
        prefsLastSyncedUidRef.current = "";
        prefsLastSyncedSnapRef.current = "";
        const meta = readAccountSyncMeta(fbUser.uid);
        setLastSuccessfulSyncAtMs(meta.lastSuccessfulSyncAtMs > 0 ? meta.lastSuccessfulSyncAtMs : null);
        setDataPendingChanges(hasPendingAccountDeletes(fbUser.uid));
        setDataSyncErrorKind(null);
      },
      (authErr) => {
        // Revoked or expired authentication session reported by Firebase Auth.
        const isFil = prefsRef.current.language === "fil";
        const kind = classifyAccountSyncError(authErr);
        const resolvedKind: AccountSyncErrorKind =
          kind === "offline" || kind === "timeout" ? kind : "auth_expired";
        setAuthErrorCode(
          typeof authErr === "object" && authErr !== null && "code" in authErr
            ? String((authErr as { code?: unknown }).code ?? "")
            : null
        );
        setAuthError(getAccountSyncErrorMessage(resolvedKind, isFil));
        setAuthReady(true);
        setUser(null);
        resetAccountSyncRuntime();
        applyAccountScope(null);
        applyScopedHomeOrigin(null, undefined, null, null, null, false);
      }
    );
    return () => {
      unsub();
      clearPendingRetryTimer();
      clearPrefsRetryTimer();
    };
  }, [
    applyAccountScope,
    applyScopedHomeOrigin,
    clearPendingRetryTimer,
    clearPrefsRetryTimer,
    resetAccountSyncRuntime
  ]);

  // Initial profile load + cloud sync runs only after the storage scope matches the signed-in UID.
  useEffect(() => {
    if (!user?.uid || (!user.emailVerified && !isGoogleAuthUser)) return;
    if (accountScopeUid !== user.uid) return;
    if (didInitialSyncUidRef.current === user.uid) return;
    didInitialSyncUidRef.current = user.uid;
    const uid = user.uid;
    setProfileSyncState("idle");
    void ensureUserProfile(user)
      .then(async () => {
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return;
        await syncCloudData(true);
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return;
        lastAutoSyncedSigRef.current = currentDataSigRef.current;
        autoSyncReadyUidRef.current = uid;
        const pendingBackup = readStoredProfileBackup(uid);
        if (pendingBackup?.pendingCloudSync && (pendingBackup.pendingFields ?? []).length > 0) {
          setProfileSyncState("pending", true);
          await retryPendingProfileSaveRef.current(uid, true);
        }
        const metaAfterSignIn = readAccountSyncMeta(uid);
        const localSnap = buildCommuterPrefsSnapshot(prefsRef.current);
        if (metaAfterSignIn.pendingPrefs) {
          prefsLastSyncedUidRef.current = uid;
          prefsLastSyncedSnapRef.current = commuterPrefsKey(metaAfterSignIn.pendingPrefs);
          setPrefsSyncStatus("pending");
          await retryPendingPrefsRef.current(uid, true);
        } else if (localSnap && prefsLastSyncedUidRef.current === uid) {
          if (prefsLastSyncedSnapRef.current === "") {
            prefsLastSyncedSnapRef.current = commuterPrefsKey(localSnap);
            if (!commuterPrefsEqual(localSnap, DEFAULT_COMMUTER_PREFS_SNAPSHOT)) {
              // Existing customized local preferences with no cloud copy yet: upload once.
              markPendingCommuterPrefs(uid, localSnap, {
                baseUpdatedAtMs:
                  lastRemoteUpdatedAtRef.current.uid === uid ? lastRemoteUpdatedAtRef.current.ms : 0,
                nowMs: Date.now()
              });
              setPrefsSyncStatus("pending");
              await retryPendingPrefsRef.current(uid, true);
            } else {
              setPrefsSyncStatus("idle");
            }
          }
        }
      })
      .catch(() => {
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return;
        // Non-fatal offline boot; keep local commuter profile ready until manual sync
        const fallback = buildLocalFallbackProfile(user);
        setProfile((prev) => prev ?? fallback);
        applyScopedHomeOrigin(
          uid,
          fallback.homeMunicipality,
          fallback.homeBarangay,
          fallback.homeLat,
          fallback.homeLng,
          false
        );
        lastAutoSyncedSigRef.current = currentDataSigRef.current;
        autoSyncReadyUidRef.current = uid;
        const pendingBackup = readStoredProfileBackup(uid);
        if (pendingBackup?.pendingCloudSync && (pendingBackup.pendingFields ?? []).length > 0) {
          setProfileSyncState("pending", true);
        }
        prefsLastSyncedUidRef.current = uid;
        prefsLastSyncedSnapRef.current = "";
        setDataPendingChanges(hasPendingAccountDeletes(uid));
        const pendingPrefsMeta = readAccountSyncMeta(uid);
        if (pendingPrefsMeta.pendingPrefs) setPrefsSyncStatus("pending");
      });
  }, [
    user,
    user?.emailVerified,
    isGoogleAuthUser,
    accountScopeUid,
    applyScopedHomeOrigin,
    buildLocalFallbackProfile,
    ensureUserProfile,
    setProfileSyncState,
    syncCloudData
  ]);

  // Retry pending profile changes when connectivity returns, for the same account only.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      const uid = auth.currentUser?.uid;
      if (!uid || accountScopeUid !== uid) return;
      const pendingBackup = readStoredProfileBackup(uid);
      if (pendingBackup?.pendingCloudSync && (pendingBackup.pendingFields ?? []).length > 0) {
        void retryPendingProfileSaveRef.current(uid, true);
      }
      const syncMeta = readAccountSyncMeta(uid);
      if (syncMeta.pendingPrefs) {
        void retryPendingPrefsRef.current(uid, true);
      }
      if (hasPendingAccountDeletes(uid)) {
        void syncCloudData(true);
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [accountScopeUid, syncCloudData]);

  // Automatically save new saved places & ride logs (km) to the signed-in user's private cloud account
  useEffect(() => {
    if (!user?.uid || (!user.emailVerified && !isGoogleAuthUser)) return;
    if (accountScopeUid !== user.uid) return;
    if (autoSyncReadyUidRef.current !== user.uid) return;
    if (lastAutoSyncedSigRef.current === currentDataSig) return;
    const timer = window.setTimeout(() => {
      if (auth.currentUser?.uid !== user.uid) return;
      lastAutoSyncedSigRef.current = currentDataSigRef.current;
      void syncCloudData(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [user, user?.emailVerified, isGoogleAuthUser, currentDataSig, syncCloudData, accountScopeUid]);

  // Flush any pending unsaved changes immediately when user leaves or closes the app
  useEffect(() => {
    if (!user?.uid || ((!user.emailVerified && !isGoogleAuthUser) || typeof window === "undefined")) return;
    const flushPendingSave = () => {
      if (accountScopeUid !== user.uid) return;
      if (autoSyncReadyUidRef.current !== user.uid) return;
      if (lastAutoSyncedSigRef.current === currentDataSigRef.current) return;
      lastAutoSyncedSigRef.current = currentDataSigRef.current;
      void syncCloudData(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushPendingSave();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", flushPendingSave);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", flushPendingSave);
    };
  }, [user, user?.emailVerified, isGoogleAuthUser, syncCloudData, accountScopeUid]);

  const maybeEmitApkReturnCallback = useCallback(
    (userCredential: Awaited<ReturnType<typeof signInWithPopup>> | null | undefined): boolean => {
      if (typeof window === "undefined" || isBundledAndroidWebView()) return false;
      let raw: string | null = null;
      try {
        raw = window.sessionStorage.getItem("moryongo_apk_callback_state");
      } catch {
        return false;
      }
      if (!raw) return false;
      try {
        window.sessionStorage.removeItem("moryongo_apk_callback_state");
      } catch {
        // Ignore storage error
      }
      try {
        const parsed = JSON.parse(raw) as { state?: string; savedAtMs?: number };
        if (
          !parsed?.state ||
          typeof parsed.savedAtMs !== "number" ||
          Date.now() - parsed.savedAtMs > 15 * 60_000
        ) {
          return false;
        }
        const oauthCred = userCredential
          ? GoogleAuthProvider.credentialFromResult(userCredential)
          : null;
        const deepLink = buildApkAuthCallbackUri({
          state: parsed.state,
          idToken: oauthCred?.idToken ?? null,
          accessToken: oauthCred?.accessToken ?? null
        });
        if (!deepLink) return false;
        setApkReturnUrl(deepLink);
        window.setTimeout(() => {
          try {
            window.location.assign(deepLink);
          } catch {
            // Browser kept explicit button visible if blocked
          }
        }, 120);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const lastCallbackTokenRef = useRef<string | null>(null);

  const completeNativeAuthCallbackPayload = useCallback(
    async (detail: NativeAuthDetail | null | undefined) => {
      if (!detail || !detail.fromBrowserCallback) return;
      if (!detail.ok) {
        setAuthErrorCode(detail.code || "auth/native-credential-error");
        setAuthError(
          detail.message ||
            (fil
              ? "Hindi nakumpleto ang browser sign-in pabalik sa app. Subukan muli."
              : "Browser sign-in callback failed. Please try again.")
        );
        return;
      }
      const idTok = typeof detail.idToken === "string" && detail.idToken.length > 20 ? detail.idToken : null;
      const accTok =
        typeof detail.accessToken === "string" && detail.accessToken.length > 20 ? detail.accessToken : null;
      if (!idTok && !accTok) return;
      const dedupeKey = `${idTok || ""}:${accTok || ""}`;
      if (lastCallbackTokenRef.current === dedupeKey) return;
      lastCallbackTokenRef.current = dedupeKey;
      setIsSigningIn(true);
      setAuthError(null);
      setAuthErrorCode(null);
      try {
        const credential = GoogleAuthProvider.credential(idTok, accTok);
        const cred = await signInWithCredential(auth, credential);
        const signedInUser = cred.user;
        if (signedInUser) {
          try {
            await ensureUserProfile(signedInUser);
            void syncCloudData(true);
          } catch {
            setProfile(buildLocalFallbackProfile(signedInUser));
          }
          setPopupBlockedDetected(false);
          setBrowserFallbackUrl(null);
          showToast(
            fil
              ? `Maligayang pagdating, ${signedInUser.displayName || "Commuter"}!`
              : `Signed in as ${signedInUser.displayName || signedInUser.email}`
          );
        }
      } catch (err) {
        lastCallbackTokenRef.current = null;
        setAuthErrorCode(
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code ?? "")
            : null
        );
        setAuthError(friendlyAuthError(err, fil));
      } finally {
        setIsSigningIn(false);
      }
    },
    [buildLocalFallbackProfile, ensureUserProfile, syncCloudData, showToast, fil]
  );

  useEffect(() => {
    if (typeof window === "undefined" || !isBundledAndroidWebView()) return;
    const bridge = getNativeAuthBridge();
    try {
      const sha1 = bridge?.getSigningSha1?.();
      if (sha1) setApkSigningSha1(sha1);
    } catch {
      // Ignore native accessor failures
    }
    try {
      const pendingRaw = bridge?.consumePendingAuthResult?.();
      if (pendingRaw) {
        const parsed = JSON.parse(pendingRaw) as NativeAuthDetail;
        void completeNativeAuthCallbackPayload(parsed);
      }
    } catch {
      // Ignore malformed pending callback JSON
    }
    const onNativeAuthEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeAuthDetail>).detail;
      if (detail?.fromBrowserCallback) {
        try {
          bridge?.consumePendingAuthResult?.();
        } catch {
          // Ignore native bridge cleanup failure
        }
        void completeNativeAuthCallbackPayload(detail);
      }
    };
    window.addEventListener("moryongo:native-auth", onNativeAuthEvent as EventListener);
    return () => {
      window.removeEventListener("moryongo:native-auth", onNativeAuthEvent as EventListener);
    };
  }, [completeNativeAuthCallbackPayload]);

  useEffect(() => {
    if (typeof window === "undefined" || isBundledAndroidWebView()) return;
    let isEmbedded = false;
    try {
      isEmbedded = window.self !== window.top;
    } catch {
      isEmbedded = true;
    }
    if (isEmbedded) return;

    const hadPendingRedirect = (() => {
      try {
        const raw = window.sessionStorage.getItem("moryongo_auth_redirect_pending");
        if (!raw) return false;
        // Older builds stored "1". Newer builds store the start time (ms).
        const startedAtMs = raw === "1" ? Date.now() : Number(raw);
        if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return false;
        // Ignore stale flags so a failed redirect can never cause an infinite loop.
        return Date.now() - startedAtMs <= 10 * 60_000;
      } catch {
        return false;
      }
    })();
    if (!hadPendingRedirect) return;

    try {
      window.sessionStorage.removeItem("moryongo_auth_redirect_pending");
    } catch {
      // Ignore storage failures
    }

    setIsSigningIn(true);
    void getRedirectResult(auth)
      .then(async (cred) => {
        const signedInUser = cred?.user;
        if (!signedInUser) return;
        maybeEmitApkReturnCallback(cred);
        try {
          applyAccountScope(signedInUser.uid);
          await ensureUserProfile(signedInUser);
          if (auth.currentUser?.uid === signedInUser.uid) void syncCloudData(true);
        } catch {
          if (auth.currentUser?.uid === signedInUser.uid) {
            setProfile(buildLocalFallbackProfile(signedInUser));
          }
        }
        setPopupBlockedDetected(false);
        setBrowserFallbackUrl(null);
        setAuthError(null);
        setAuthErrorCode(null);
        showToast(
          fil
            ? `Maligayang pagdating, ${signedInUser.displayName || "Commuter"}!`
            : `Signed in as ${signedInUser.displayName || signedInUser.email}`
        );
      })
      .catch((err) => {
        setAuthErrorCode(
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code ?? "")
            : null
        );
        setAuthError(friendlyAuthError(err, fil));
      })
      .finally(() => {
        setIsSigningIn(false);
      });
  }, [applyAccountScope, buildLocalFallbackProfile, ensureUserProfile, maybeEmitApkReturnCallback, syncCloudData, showToast, fil]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    setPopupBlockedDetected(false);
    setBrowserFallbackUrl(null);
    const isApk = isBundledAndroidWebView();
    const isEmbeddedIframe =
      typeof window !== "undefined" &&
      (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
    const attemptStartMs = Date.now();
    try {
      const nativeBridge = getNativeAuthBridge();
      let signedInUser: User | null = null;
      if (nativeBridge && typeof nativeBridge.signInWithGoogleAsync === "function" && firebaseConfig.oAuthClientId) {
        const tokens = await requestNativeGoogleIdToken(nativeBridge, firebaseConfig.oAuthClientId);
        const credential = GoogleAuthProvider.credential(tokens.idToken ?? null, tokens.accessToken ?? null);
        const cred = await signInWithCredential(auth, credential);
        signedInUser = cred.user;
      } else if (isApk) {
        // Dedicated zero-popup guard: never invoke OAuth popups inside embedded Android APK WebViews
        throw Object.assign(
          new Error("Native Google Sign-In unavailable in embedded APK WebView; use external browser auth."),
          { code: "auth/native-unavailable" }
        );
      } else {
        const cred = await signInWithPopup(auth, googleProvider);
        signedInUser = cred.user;
        maybeEmitApkReturnCallback(cred);
      }
      if (signedInUser) {
        let profileSynced = true;
        try {
          await ensureUserProfile(signedInUser);
        } catch (profileErr) {
          profileSynced = false;
          setProfile(buildLocalFallbackProfile(signedInUser));
          if (!isTransientFirestoreError(profileErr)) {
            setAuthError(
              fil
                ? "Naka-sign in ka na, pero may problema sa cloud profile sync. Pindutin ang Sync button para subukan muli."
                : "Signed in with Google, but cloud profile sync hit a permission or network issue. Tap Sync to retry."
            );
          }
        }
        setPopupBlockedDetected(false);
        setBrowserFallbackUrl(null);
        showToast(
          profileSynced
            ? fil
              ? `Maligayang pagdating, ${signedInUser.displayName || "Commuter"}!`
              : `Signed in as ${signedInUser.displayName || signedInUser.email}`
            : fil
              ? `Naka-sign in ka na! I-si-sync ang profile kapag online.`
              : `Signed in! Cloud profile will sync automatically when online.`
        );
        if (profileSynced) {
          // Trigger one quiet initial bounded sync after sign-in
          void syncCloudData(true);
        }
        return true;
      }
      return false;
    } catch (err) {
      const elapsedMs = Date.now() - attemptStartMs;
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code ?? "")
          : null;
      const errSha1 =
        typeof err === "object" && err !== null && "sha1" in err && typeof (err as { sha1?: unknown }).sha1 === "string"
          ? ((err as { sha1: string }).sha1 || null)
          : null;
      if (errSha1) {
        setApkSigningSha1(errSha1);
      }
      const detection = detectPopupBlockedAuthError(err, {
        isAndroidApk: isApk,
        isEmbeddedIframe,
        elapsedMs
      });
      if (
        detection.reason !== "unauthorized_domain" &&
        (detection.needsBrowserFallback || code === "auth/popup-closed-by-user")
      ) {
        setPopupBlockedDetected(true);
        setBrowserFallbackUrl(
          buildBrowserAuthIntentUrl({
            isAndroidApk: isApk,
            currentHref: typeof window !== "undefined" ? window.location.href : undefined
          })
        );
      }
      setAuthErrorCode(detection.code || code);
      setAuthError(friendlyAuthError(err, fil));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [buildLocalFallbackProfile, ensureUserProfile, maybeEmitApkReturnCallback, syncCloudData, showToast, fil]);

  const signInWithGoogleRedirect = useCallback(async (): Promise<boolean> => {
    if (typeof window === "undefined" || isBundledAndroidWebView()) return false;
    let isEmbeddedIframe = false;
    try {
      isEmbeddedIframe = window.self !== window.top;
    } catch {
      isEmbeddedIframe = true;
    }
    if (isEmbeddedIframe) return false;
    setIsSigningIn(true);
    setAuthError(null);
    try {
      try {
        window.sessionStorage.setItem("moryongo_auth_redirect_pending", String(Date.now()));
      } catch {
        // Ignore storage errors
      }
      await signInWithRedirect(auth, googleProvider);
      return true;
    } catch (err) {
      try {
        window.sessionStorage.removeItem("moryongo_auth_redirect_pending");
      } catch {
        // Ignore storage errors
      }
      setAuthErrorCode(
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code ?? "")
          : null
      );
      setAuthError(friendlyAuthError(err, fil));
      setIsSigningIn(false);
      return false;
    }
  }, [fil]);

  const errorCodeOf = (err: unknown): string | null =>
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : null;

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setIsSigningIn(true);
      setAuthError(null);
      setAuthErrorCode(null);
      setPopupBlockedDetected(false);
      setBrowserFallbackUrl(null);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        const signedInUser = cred.user;
        setUser(signedInUser);
        if (!signedInUser.emailVerified) {
          showToast(
            fil
              ? "Kumpirmahin muna ang iyong email para magpatuloy."
              : "Verify your email first to continue."
          );
          return true;
        }
        let profileSynced = true;
        try {
          await ensureUserProfile(signedInUser);
        } catch (profileErr) {
          profileSynced = false;
          setProfile(buildLocalFallbackProfile(signedInUser));
          if (!isTransientFirestoreError(profileErr)) {
            setAuthError(
              fil
                ? "Naka-sign in ka na, pero may problema sa cloud profile sync. Pindutin ang Sync button para subukan muli."
                : "Signed in, but cloud profile sync hit a permission or network issue. Tap Sync to retry."
            );
          }
        }
        showToast(
          profileSynced
            ? fil
              ? `Maligayang pagdating, ${signedInUser.displayName || "Commuter"}!`
              : `Signed in as ${signedInUser.displayName || signedInUser.email}`
            : fil
              ? "Naka-sign in ka na! I-si-sync ang profile kapag online."
              : "Signed in! Cloud profile will sync automatically when online."
        );
        if (profileSynced) void syncCloudData(true);
        return true;
      } catch (err) {
        setAuthErrorCode(errorCodeOf(err));
        setAuthError(friendlyAuthError(err, fil));
        return false;
      } finally {
        setIsSigningIn(false);
      }
    },
    [buildLocalFallbackProfile, ensureUserProfile, syncCloudData, showToast, fil]
  );

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string): Promise<boolean> => {
      setIsSigningIn(true);
      setAuthError(null);
      setAuthErrorCode(null);
      setPopupBlockedDetected(false);
      setBrowserFallbackUrl(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        const createdUser = cred.user;
        const cleanName = displayName.replace(/\s+/g, " ").trim().slice(0, 60);
        if (cleanName) {
          try {
            await updateProfile(createdUser, { displayName: cleanName });
          } catch {
            // The verification flow still works without a display name.
          }
        }
        setUser(auth.currentUser ?? createdUser);
        try {
          await sendEmailVerification(auth.currentUser ?? createdUser);
          showToast(
            fil
              ? "Nagawa ang account. Buksan ang verification link sa iyong email."
              : "Account created. Open the verification link in your email."
          );
        } catch (verifyErr) {
          setAuthErrorCode(errorCodeOf(verifyErr));
          setAuthError(
            fil
              ? "Nagawa ang account, pero hindi naipadala ang verification email. Pindutin ang Resend."
              : "Account created, but the verification email could not be sent. Tap Resend email."
          );
        }
        return true;
      } catch (err) {
        setAuthErrorCode(errorCodeOf(err));
        setAuthError(friendlyAuthError(err, fil));
        return false;
      } finally {
        setIsSigningIn(false);
      }
    },
    [showToast, fil]
  );

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    setIsSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await sendEmailVerification(current);
      showToast(fil ? "Naipadala muli ang verification email." : "Verification email sent again.");
      return true;
    } catch (err) {
      setAuthErrorCode(errorCodeOf(err));
      setAuthError(friendlyAuthError(err, fil));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [showToast, fil]);

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    setIsSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await reload(current);
      const refreshed = auth.currentUser;
      if (!refreshed) {
        setAuthError(fil ? "Walang aktibong session. Mag-sign in muli." : "No active session. Please sign in again.");
        return false;
      }
      if (!refreshed.emailVerified) {
        setAuthError(
          fil
            ? "Hindi pa verified ang email. Buksan ang link sa iyong inbox, pagkatapos subukan muli."
            : "Email is not verified yet. Open the link in your inbox, then try again."
        );
        return false;
      }
      // reload() updates the user record, but the cached ID token still has the
      // old email_verified claim. Force a token refresh so Firestore rules
      // accept profile creation and cloud saves right away.
      await refreshed.getIdToken(true);
      setUser(refreshed);
      let profileSynced = true;
      try {
        await ensureUserProfile(refreshed);
        void syncCloudData(true);
      } catch (profileErr) {
        profileSynced = false;
        setProfile(buildLocalFallbackProfile(refreshed));
        if (!isTransientFirestoreError(profileErr)) {
          setAuthError(
            fil
              ? "Verified na ang email, pero may problema sa cloud profile sync. Pindutin ang Sync button."
              : "Email verified, but cloud profile sync hit a permission or network issue. Tap Sync to retry."
          );
        }
      }
      if (profileSynced) {
        showToast(fil ? "Verified! Maligayang pagdating." : "Email verified. Welcome!");
      }
      return true;
    } catch (err) {
      setAuthErrorCode(errorCodeOf(err));
      setAuthError(friendlyAuthError(err, fil));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [buildLocalFallbackProfile, ensureUserProfile, syncCloudData, showToast, fil]);

  const sendPasswordReset = useCallback(
    async (email: string): Promise<boolean> => {
      setIsSigningIn(true);
      setAuthError(null);
      setAuthErrorCode(null);
      try {
        await sendPasswordResetEmail(auth, email.trim().toLowerCase());
        return true;
      } catch (err) {
        const code = errorCodeOf(err);
        // Do not reveal whether an account exists for this email.
        if (code === "auth/user-not-found") return true;
        setAuthErrorCode(code);
        setAuthError(friendlyAuthError(err, fil));
        return false;
      } finally {
        setIsSigningIn(false);
      }
    },
    [fil]
  );

  const setAccountPassword = useCallback(
    async (newPassword: string): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current || !current.email) {
        setAuthError(fil ? "Mag-sign in muna bago mag-set ng password." : "Sign in first before setting a password.");
        return false;
      }
      setIsSigningIn(true);
      setAuthError(null);
      setAuthErrorCode(null);
      try {
        const alreadyHasPassword = current.providerData.some(
          (provider) => provider.providerId === "password"
        );
        if (alreadyHasPassword) {
          await updatePassword(current, newPassword);
        } else {
          // Link an email/password credential to this verified account. The
          // password is never stored in app code or local storage.
          await linkWithCredential(current, EmailAuthProvider.credential(current.email, newPassword));
        }
        setUser(auth.currentUser ?? current);
        showToast(
          fil
            ? "Naka-set na ang email sign-in password. Pwede ka nang mag-sign in gamit ang email at password."
            : "Email sign-in password is set. You can now sign in with your email and password."
        );
        return true;
      } catch (err) {
        const code = errorCodeOf(err);
        setAuthErrorCode(code);
        if (code === "auth/requires-recent-login") {
          setAuthError(
            fil
              ? "Para sa security, mag-sign out at mag-sign in ulit gamit ang Google, pagkatapos i-set muli ang password."
              : "For security, sign out and sign in again with Google, then set the password again."
          );
        } else if (code === "auth/provider-already-linked" || code === "auth/credential-already-in-use") {
          setAuthError(
            fil
              ? "Hindi ma-link ang password sa account na ito."
              : "A password cannot be linked to this account."
          );
        } else {
          setAuthError(friendlyAuthError(err, fil));
        }
        return false;
      } finally {
        setIsSigningIn(false);
      }
    },
    [showToast, fil]
  );

  const openBrowserAuthFallback = useCallback((): boolean => {
    const isApk = isBundledAndroidWebView();
    const targetUrl =
      browserFallbackUrl ||
      buildBrowserAuthIntentUrl({
        isAndroidApk: isApk,
        currentHref: typeof window !== "undefined" ? window.location.href : undefined
      });
    return invokeAndroidBrowserAuthFallback(getNativeAuthBridge(), targetUrl);
  }, [browserFallbackUrl]);

  const signOutUser = useCallback(async (): Promise<void> => {
    setAuthError(null);
    try {
      getNativeAuthBridge()?.clearCredentialStateAsync?.();
      // Signing out only ends the local session. Cloud profile, saved places and
      // ride logs stay in Firestore and are restored on the next sign-in.
      await firebaseSignOut(auth);
      resetAccountSyncRuntime();
      applyAccountScope(null);
      applyScopedHomeOrigin(null, undefined, null, null, null, false);
      showToast(fil ? "Naka-sign out ka na." : "Signed out of MoryonGo.");
    } catch (err) {
      setAuthError(friendlyAuthError(err, fil));
    }
  }, [applyAccountScope, applyScopedHomeOrigin, resetAccountSyncRuntime, showToast, fil]);

  const checkProfileWriteFreshness = useCallback(
    async (
      uid: string,
      backup: StoredProfileBackup,
      patch: Record<string, unknown>
    ): Promise<"proceed" | "conflict"> => {
      if (auth.currentUser?.uid !== uid) return "proceed";
      if (isBrowserOffline()) return "proceed";
      try {
        const snap = await withTimeout(getDoc(doc(db, "users", uid)), 12000, "profile freshness check");
        if (!snap.exists()) return "proceed";
        const remoteData = snap.data();
        const remoteMs =
          remoteData.updatedAt &&
          typeof (remoteData.updatedAt as { toMillis?: () => number }).toMillis === "function"
            ? (remoteData.updatedAt as { toMillis: () => number }).toMillis()
            : 0;
        const pendingFields = (backup.pendingFields ?? []).filter((field) =>
          Object.prototype.hasOwnProperty.call(patch, field)
        ) as PendingProfileSyncField[];
        return evaluateProfileWriteFreshness({
          baseUpdatedAtMs: backup.baseUpdatedAtMs ?? 0,
          remoteUpdatedAtMs: remoteMs,
          pendingFields,
          localValues: backup as unknown as Record<string, unknown>,
          remoteData
        });
      } catch {
        // Freshness cannot be checked (offline/timeout): the guarded write below decides.
        return "proceed";
      }
    },
    []
  );

  const commitPendingProfileCloud = useCallback(
    async (uid: string): Promise<ProfileSaveResult> => {
      if (auth.currentUser?.uid !== uid) return "pending";
      if (profileCloudWriteUidRef.current === uid) return "pending";
      const backup = readStoredProfileBackup(uid);
      if (!backup?.pendingCloudSync) {
        if (auth.currentUser?.uid === uid) setProfileSyncState("synced", false);
        return "synced";
      }
      const patch = buildPatchFromPendingBackup(backup);
      if (Object.keys(patch).length === 0) {
        writeStoredProfileBackup({
          ...backup,
          pendingCloudSync: false,
          pendingFields: undefined,
          pendingSyncAtMs: undefined
        });
        if (auth.currentUser?.uid === uid) setProfileSyncState("synced", false);
        return "synced";
      }
      profileCloudWriteUidRef.current = uid;
      setIsSavingProfile(true);
      setProfileSyncState("saving");
      try {
        // Stale-write guard: never overwrite a newer cloud revision with older local edits.
        const freshness = await checkProfileWriteFreshness(uid, backup, patch);
        if (auth.currentUser?.uid !== uid) return "pending";
        if (freshness === "conflict") {
          const current = auth.currentUser;
          if (current && current.uid === uid) {
            // ensureUserProfile preserves the local edits in a conflict backup and adopts cloud data.
            await ensureUserProfile(current);
            if (auth.currentUser?.uid === uid) {
              setProfileSyncState("idle", false);
            }
          }
          return "conflict";
        }
        let res = await pushProfilePatch(uid, patch);
        if (res.reason === "not_found") {
          const current = auth.currentUser;
          if (current && current.uid === uid) {
            await ensureUserProfile(current);
            if (auth.currentUser?.uid === uid) {
              res = await pushProfilePatch(uid, patch);
            }
          }
        }
        if (res.ok) {
          const syncedAt = Date.now();
          const latest = readStoredProfileBackup(uid) ?? backup;
          // Cloud write is confirmed: only now clear the pending flag.
          writeStoredProfileBackup({
            ...latest,
            pendingCloudSync: false,
            pendingFields: undefined,
            pendingSyncAtMs: undefined,
            baseUpdatedAtMs: syncedAt,
            updatedAtMs: syncedAt
          });
          if (!lastRemoteUpdatedAtRef.current.uid || lastRemoteUpdatedAtRef.current.uid === uid) {
            lastRemoteUpdatedAtRef.current = { uid, ms: syncedAt };
          }
          if (auth.currentUser?.uid === uid) {
            clearPendingRetryTimer();
            pendingRetryAttemptsRef.current = { uid, attempts: 0 };
            markAccountSyncSuccess(uid, syncedAt, { profile: true });
            // This confirmed write bumped the server updatedAt: advance any pending prefs base too.
            bumpPendingPrefsBase(uid, syncedAt);
            setLastSuccessfulSyncAtMs(syncedAt);
            setProfileSyncState("synced", false);
          }
          return "synced";
        }
        if (res.reason === "account_changed") return "pending";
        if (auth.currentUser?.uid === uid) {
          if (res.reason === "offline") {
            setProfileSyncErrorKind("offline");
            setProfileSyncState("pending", true);
            scheduleProfileRetry(uid);
            return "pending";
          }
          if (res.reason === "auth_expired") {
            setProfileSyncErrorKind("auth_expired");
            setAuthError(getAccountSyncErrorMessage("auth_expired", fil));
            setProfileSyncState("error", true);
            return "error";
          }
          setProfileSyncErrorKind(res.reason === "permission" ? "permission" : "unknown");
          setProfileSyncState("error", true);
          return "error";
        }
        return "pending";
      } finally {
        if (profileCloudWriteUidRef.current === uid) profileCloudWriteUidRef.current = null;
        setIsSavingProfile(false);
      }
    },
    [
      buildPatchFromPendingBackup,
      checkProfileWriteFreshness,
      clearPendingRetryTimer,
      ensureUserProfile,
      fil,
      pushProfilePatch,
      scheduleProfileRetry,
      setProfileSyncState
    ]
  );

  const retryPendingForUid = useCallback(
    async (uid: string, auto = false): Promise<boolean> => {
      if (auth.currentUser?.uid !== uid) return false;
      const backup = readStoredProfileBackup(uid);
      if (!backup?.pendingCloudSync) {
        if (auth.currentUser?.uid === uid) setProfileSyncState("synced", false);
        return true;
      }
      const pendingFields = backup.pendingFields ?? [];
      if (pendingFields.length === 0) {
        // Old-format pending flag without a field list: preserve both, never auto-overwrite the cloud.
        writeStoredProfileConflict(uid, backup);
        writeStoredProfileBackup({
          ...backup,
          pendingCloudSync: false,
          pendingFields: undefined,
          pendingSyncAtMs: undefined
        });
        if (auth.currentUser?.uid === uid) setProfileSyncState("idle", false);
        if (!auto) {
          showToast(
            fil
              ? "Nai-preserve ang lumang lokal na kopya. I-reload ang profile para sa pinakabagong cloud data."
              : "Your earlier local copy was preserved separately. Reload your profile for the latest cloud data."
          );
        }
        return false;
      }
      const result = await commitPendingProfileCloud(uid);
      if (auth.currentUser?.uid !== uid) return false;
      if (result === "synced") {
        showToast(fil ? "Kumpleto na ang profile sync." : "Profile sync completed.");
        return true;
      }
      if (!auto) {
        showToast(fil ? "Hindi ma-sync. Pakisubukang muli." : "Unable to sync. Please try again.");
      }
      return false;
    },
    [commitPendingProfileCloud, fil, setProfileSyncState, showToast]
  );

  useEffect(() => {
    retryPendingProfileSaveRef.current = retryPendingForUid;
  }, [retryPendingForUid]);

  const retryPendingProfileSave = useCallback((): Promise<boolean> => {
    const uid = auth.currentUser?.uid;
    if (!uid) return Promise.resolve(false);
    return retryPendingForUid(uid, false);
  }, [retryPendingForUid]);

  const pushPrefsSnapshot = useCallback(
    async (
      uid: string,
      snapshot: CommuterPrefsSnapshot
    ): Promise<{ ok: boolean; kind: AccountSyncErrorKind | null }> => {
      if (auth.currentUser?.uid !== uid) return { ok: false, kind: "auth_expired" };
      if (isBrowserOffline()) return { ok: false, kind: "offline" };
      try {
        await withTimeout(
          updateDoc(doc(db, "users", uid), {
            prefs: snapshot,
            updatedAt: serverTimestamp()
          }),
          15000,
          "preferences update"
        );
        if (auth.currentUser?.uid !== uid) return { ok: false, kind: "auth_expired" };
        return { ok: true, kind: null };
      } catch (err) {
        return { ok: false, kind: classifyAccountSyncError(err) };
      }
    },
    []
  );

  const commitPrefsForUid = useCallback(
    async (uid: string, auto = false): Promise<boolean> => {
      if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return false;
      if (prefsSyncInFlightRef.current?.uid === uid) {
        return prefsSyncInFlightRef.current.promise;
      }
      const run = (async (): Promise<boolean> => {
        const meta = readAccountSyncMeta(uid);
        const snapshot = meta.pendingPrefs ?? buildCommuterPrefsSnapshot(prefsRef.current);
        if (!snapshot) {
          if (auth.currentUser?.uid === uid) {
            setPrefsSyncStatus("synced");
            setPrefsSyncErrorKind(null);
          }
          return true;
        }
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return false;
        setPrefsSyncStatus("saving");
        prefsLastSyncedUidRef.current = uid;
        prefsLastSyncedSnapRef.current = commuterPrefsKey(snapshot);
        const res = await pushPrefsSnapshot(uid, snapshot);
        if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return false;
        if (res.ok) {
          const syncedAt = Date.now();
          // Cloud write confirmed: only now clear the pending preference snapshot.
          markAccountSyncSuccess(uid, syncedAt, { prefs: true });
          if (!lastRemoteUpdatedAtRef.current.uid || lastRemoteUpdatedAtRef.current.uid === uid) {
            lastRemoteUpdatedAtRef.current = { uid, ms: syncedAt };
          }
          // This confirmed write bumped the server updatedAt: keep a pending profile base current.
          const pendingProfileBackup = readStoredProfileBackup(uid);
          if (pendingProfileBackup?.pendingCloudSync) {
            writeStoredProfileBackup({ ...pendingProfileBackup, baseUpdatedAtMs: syncedAt });
          }
          prefsRetryAttemptsRef.current = { uid, attempts: 0 };
          clearPrefsRetryTimer();
          setPrefsSyncStatus("synced");
          setPrefsSyncErrorKind(null);
          setLastSuccessfulSyncAtMs(syncedAt);
          if (!auto) {
            showToast(fil ? "Naka-sync na ang mga preference." : "Commuter preferences synchronized.");
          }
          return true;
        }
        const kind = res.kind ?? "unknown";
        setPrefsSyncErrorKind(kind);
        if (kind === "offline" || kind === "timeout" || kind === "unavailable") {
          setPrefsSyncStatus("pending");
          schedulePrefsRetry(uid);
          return false;
        }
        if (kind === "auth_expired") {
          setAuthError(getAccountSyncErrorMessage("auth_expired", fil));
        }
        setPrefsSyncStatus("error");
        if (!auto) {
          showToast(getAccountSyncErrorMessage(kind, fil));
        }
        return false;
      })();
      prefsSyncInFlightRef.current = { uid, promise: run };
      try {
        return await run;
      } finally {
        if (prefsSyncInFlightRef.current?.promise === run) prefsSyncInFlightRef.current = null;
      }
    },
    [
      accountScopeUid,
      clearPrefsRetryTimer,
      fil,
      pushPrefsSnapshot,
      schedulePrefsRetry,
      showToast
    ]
  );

  const retryPendingPrefsForUid = useCallback(
    async (uid: string, auto = false): Promise<boolean> => {
      if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return false;
      const meta = readAccountSyncMeta(uid);
      if (!meta.pendingPrefs) {
        if (auth.currentUser?.uid === uid) {
          setPrefsSyncStatus("synced");
          setPrefsSyncErrorKind(null);
        }
        return true;
      }
      return commitPrefsForUid(uid, auto);
    },
    [accountScopeUid, commitPrefsForUid]
  );

  useEffect(() => {
    retryPendingPrefsRef.current = retryPendingPrefsForUid;
  }, [retryPendingPrefsForUid]);

  const retryPendingPrefsSync = useCallback((): Promise<boolean> => {
    const uid = auth.currentUser?.uid;
    if (!uid) return Promise.resolve(false);
    return retryPendingPrefsForUid(uid, false);
  }, [retryPendingPrefsForUid]);

  // Persist commuter preference changes for the signed-in account (debounced, changed data only).
  useEffect(() => {
    if (!user?.uid || (!user.emailVerified && !isGoogleAuthUser)) return;
    if (accountScopeUid !== user.uid) return;
    if (autoSyncReadyUidRef.current !== user.uid) return;
    if (prefsLastSyncedUidRef.current !== user.uid) return;
    const snapshot = buildCommuterPrefsSnapshot(prefs);
    if (!snapshot) return;
    const key = commuterPrefsKey(snapshot);
    if (prefsLastSyncedSnapRef.current === key) return;
    const uid = user.uid;
    markPendingCommuterPrefs(uid, snapshot, {
      baseUpdatedAtMs: lastRemoteUpdatedAtRef.current.uid === uid ? lastRemoteUpdatedAtRef.current.ms : 0,
      nowMs: Date.now()
    });
    setPrefsSyncStatus((prev) => (prev === "saving" ? prev : "pending"));
    const timer = window.setTimeout(() => {
      if (auth.currentUser?.uid !== uid || accountScopeUid !== uid) return;
      prefsLastSyncedSnapRef.current = key;
      void retryPendingPrefsRef.current(uid, true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [user, user?.emailVerified, isGoogleAuthUser, prefs, accountScopeUid]);

  const updateProfileSettings = useCallback(
    async (patch: {
      displayName?: string;
      avatarDataUrl?: string | null;
      discountType?: CommuterDiscountType;
      homeMunicipality?: MunicipalityName;
      homeBarangay?: string | null;
      homeLat?: number | null;
      homeLng?: number | null;
      language?: "en" | "fil";
    }): Promise<ProfileSaveResult> => {
      const currentUser = auth.currentUser;
      if (!currentUser) return "unauthenticated";
      if (profileSaveInFlightRef.current?.uid === currentUser.uid) {
        return profileSaveInFlightRef.current.promise;
      }
      const run = (async (): Promise<ProfileSaveResult> => {
        const uid = currentUser.uid;
        const activeProfile = profile ?? buildLocalFallbackProfile(currentUser);
        const nowMs = Date.now();

        const hasDisplayPatch = Object.prototype.hasOwnProperty.call(patch, "displayName");
        const hasDiscountPatch = Object.prototype.hasOwnProperty.call(patch, "discountType");
        const hasMuniPatch = Object.prototype.hasOwnProperty.call(patch, "homeMunicipality");
        const hasLanguagePatch = Object.prototype.hasOwnProperty.call(patch, "language");
        const hasAvatarPatch = Object.prototype.hasOwnProperty.call(patch, "avatarDataUrl");
        const hasBarangayPatch = Object.prototype.hasOwnProperty.call(patch, "homeBarangay");
        const hasLatPatch = Object.prototype.hasOwnProperty.call(patch, "homeLat");
        const hasLngPatch = Object.prototype.hasOwnProperty.call(patch, "homeLng");

        const nextDisplayName = sanitizeText(
          patch.displayName ?? activeProfile.displayName,
          100,
          activeProfile.displayName
        );
        const nextDiscount = normalizeDiscount(patch.discountType ?? activeProfile.discountType);
        const nextMuni = normalizeMunicipality(patch.homeMunicipality ?? activeProfile.homeMunicipality);
        const nextLang: "en" | "fil" =
          (patch.language ?? activeProfile.language) === "fil" ? "fil" : "en";

        const nextAvatar = hasAvatarPatch
          ? patch.avatarDataUrl === null
            ? null
            : sanitizeAvatarDataUrl(patch.avatarDataUrl)
          : activeProfile.avatarDataUrl ?? null;

        const nextBarangay = hasBarangayPatch
          ? patch.homeBarangay && patch.homeBarangay.trim().length > 0
            ? sanitizeText(patch.homeBarangay, 100, "")
            : null
          : activeProfile.homeBarangay ?? null;

        const nextLat = hasLatPatch
          ? patch.homeLat === null
            ? null
            : typeof patch.homeLat === "number" && Number.isFinite(patch.homeLat) && patch.homeLat >= -90 && patch.homeLat <= 90
              ? Number(patch.homeLat.toFixed(6))
              : activeProfile.homeLat
          : activeProfile.homeLat;
        const nextLng = hasLngPatch
          ? patch.homeLng === null
            ? null
            : typeof patch.homeLng === "number" && Number.isFinite(patch.homeLng) && patch.homeLng >= -180 && patch.homeLng <= 180
              ? Number(patch.homeLng.toFixed(6))
              : activeProfile.homeLng
          : activeProfile.homeLng;
        const validNextCoords = normalizeHomeCoords(nextLat, nextLng);

        // Minimal cloud patch: write ONLY fields explicitly included in this update so
        // other fields already stored in the user's Firestore document are preserved.
        const cloudPatch: Record<string, unknown> = {};
        if (hasDisplayPatch) cloudPatch.displayName = nextDisplayName;
        if (hasDiscountPatch) cloudPatch.discountType = nextDiscount;
        if (hasMuniPatch) cloudPatch.homeMunicipality = nextMuni;
        if (hasLanguagePatch) cloudPatch.language = nextLang;
        if (hasAvatarPatch) cloudPatch.avatarDataUrl = nextAvatar;
        if (hasBarangayPatch) cloudPatch.homeBarangay = nextBarangay;
        if (hasLatPatch || hasLngPatch) {
          cloudPatch.homeLat = validNextCoords ? validNextCoords.lat : null;
          cloudPatch.homeLng = validNextCoords ? validNextCoords.lng : null;
        }
        const allowedPendingFields: PendingProfileSyncField[] = [
          "displayName",
          "avatarDataUrl",
          "discountType",
          "homeMunicipality",
          "homeBarangay",
          "homeLat",
          "homeLng",
          "language"
        ];
        const localPendingFields = Object.keys(cloudPatch).filter((key): key is PendingProfileSyncField =>
          (allowedPendingFields as string[]).includes(key)
        );
        if (localPendingFields.length === 0) return "noop";

        const updated: MoryonUserProfile = {
          ...activeProfile,
          displayName: nextDisplayName,
          avatarDataUrl: nextAvatar,
          discountType: nextDiscount,
          homeMunicipality: nextMuni,
          homeBarangay: nextBarangay,
          homeLat: validNextCoords ? validNextCoords.lat : null,
          homeLng: validNextCoords ? validNextCoords.lng : null,
          language: nextLang
        };

        const previousBackup = readStoredProfileBackup(uid);
        const previousPending = Boolean(
          previousBackup?.pendingCloudSync && (previousBackup.pendingFields ?? []).length > 0
        );
        const mergedPendingFields = Array.from(
          new Set<PendingProfileSyncField>([
            ...(previousPending ? previousBackup?.pendingFields ?? [] : []),
            ...localPendingFields
          ])
        );
        // Base cloud revision: keep the original base if edits were already pending.
        const baseUpdatedAtMs = previousPending
          ? previousBackup?.baseUpdatedAtMs ?? 0
          : lastRemoteUpdatedAtRef.current.uid === uid
            ? lastRemoteUpdatedAtRef.current.ms
            : previousBackup?.baseUpdatedAtMs ?? 0;

        // Persist locally first so edits are never lost; the pending flag is cleared only
        // after Firestore confirms the write.
        if (hasAvatarPatch) {
          writeStoredCustomAvatar(uid, nextAvatar);
        }
        writeStoredProfileBackup({
          uid: updated.uid,
          displayName: updated.displayName,
          email: updated.email,
          photoURL: updated.photoURL,
          avatarDataUrl: updated.avatarDataUrl,
          discountType: updated.discountType,
          homeMunicipality: updated.homeMunicipality,
          homeBarangay: updated.homeBarangay,
          homeLat: updated.homeLat,
          homeLng: updated.homeLng,
          language: updated.language,
          updatedAtMs: nowMs,
          pendingCloudSync: true,
          pendingFields: mergedPendingFields,
          pendingSyncAtMs: nowMs,
          baseUpdatedAtMs
        });
        if (auth.currentUser?.uid !== uid) return "pending";
        setProfile(updated);
        if (hasMuniPatch || hasBarangayPatch || hasLatPatch || hasLngPatch) {
          applyScopedHomeOrigin(
            uid,
            updated.homeMunicipality,
            updated.homeBarangay,
            updated.homeLat,
            updated.homeLng,
            true
          );
        }
        if (hasDiscountPatch || hasLanguagePatch) {
          updatePrefs({
            ...(hasDiscountPatch
              ? { fareType: nextDiscount === "regular" ? ("regular" as const) : ("discounted" as const) }
              : {}),
            ...(hasLanguagePatch ? { language: nextLang } : {})
          });
        }

        const previousAvatar = activeProfile.avatarDataUrl ?? null;
        const result = await commitPendingProfileCloud(uid);
        if (auth.currentUser?.uid !== uid) return "pending";
        // Preserve the existing profile photo if the cloud save fails.
        if (result === "error" && hasAvatarPatch) {
          writeStoredCustomAvatar(uid, previousAvatar);
          setProfile((prev) => (prev ? { ...prev, avatarDataUrl: previousAvatar } : prev));
        }
        if (result === "synced") {
          showToast(
            hasAvatarPatch && !hasDisplayPatch
              ? fil
                ? "Nai-save na ang profile photo."
                : "Profile photo updated successfully."
              : fil
                ? "Matagumpay na na-update ang profile."
                : "Profile updated successfully."
          );
          return "synced";
        }
        if (result === "conflict") {
          showToast(
            fil
              ? "May bagong pagbabago mula sa ibang device. Nai-load ito, at hiwalay na naka-backup ang iyong mga pagbabago."
              : "Newer changes from another device were loaded. Your edits were kept in a separate backup."
          );
          return "conflict";
        }
        if (result === "pending") {
          showToast(
            fil
              ? "Naka-save sa device ang mga pagbabago. Hinihintay ang sync."
              : "Changes saved locally. Waiting for sync."
          );
          return "pending";
        }
        showToast(
          fil ? "Hindi ma-sync. Pakisubukang muli." : "Unable to sync. Please try again."
        );
        return "error";
      })();
      profileSaveInFlightRef.current = { uid: currentUser.uid, promise: run };
      try {
        return await run;
      } finally {
        if (profileSaveInFlightRef.current?.promise === run) {
          profileSaveInFlightRef.current = null;
        }
      }
    },
    [
      applyScopedHomeOrigin,
      buildLocalFallbackProfile,
      commitPendingProfileCloud,
      fil,
      profile,
      showToast,
      updatePrefs
    ]
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthErrorCode(null);
    setPopupBlockedDetected(false);
    setBrowserFallbackUrl(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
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
      isAdmin,
      needsEmailVerification,
      hasPasswordProvider,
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
      signInWithEmail,
      signUpWithEmail,
      resendVerificationEmail,
      refreshEmailVerification,
      sendPasswordReset,
      setAccountPassword,
      openBrowserAuthFallback,
      signOutUser,
      updateProfileSettings,
      syncCloudData,
      clearAuthError
    }),
    [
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
      isAdmin,
      needsEmailVerification,
      hasPasswordProvider,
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
      signInWithEmail,
      signUpWithEmail,
      resendVerificationEmail,
      refreshEmailVerification,
      sendPasswordReset,
      setAccountPassword,
      openBrowserAuthFallback,
      signOutUser,
      updateProfileSettings,
      syncCloudData,
      clearAuthError
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}


// Phase 15.7 user-friendly account synchronization messages.
export const ACCOUNT_SYNC_USER_MESSAGES = {
  unableToConnect: "Unable to connect. Check your internet connection.",
  sessionExpired: "Your session has expired. Please sign in again.",
  changesSavedPending: "Changes saved locally. Cloud synchronization is pending.",
  profilePhotoSaveFailed: "Profile photo could not be saved. Please retry."
} as const;
