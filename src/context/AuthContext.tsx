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
  GoogleAuthProvider,
  type User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  collection,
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
  readStoredProfileBackup,
  writeStoredProfileBackup
} from "../utils/profileStorage";

export type CommuterDiscountType = "regular" | "student" | "senior" | "pwd";
export type UserRole = "commuter" | "driver" | "admin";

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
  signInWithGoogle: () => Promise<boolean>;
  signInWithGoogleRedirect: () => Promise<boolean>;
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
  }) => Promise<boolean>;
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
      ? "May existing account na para sa email na ito gamit ang ibang sign-in method."
      : "An account already exists with this email using another sign-in provider.";
  }
  if (code === "auth/user-disabled") {
    return fil
      ? "Naka-disable ang Google account na ito sa Firebase Authentication."
      : "This account has been disabled. Contact support for assistance.";
  }
  if (code === "auth/operation-not-allowed") {
    return fil
      ? "Hindi pa naka-enable ang Google Sign-In sa Firebase Authentication."
      : "Google Sign-In provider is not yet enabled in Firebase Authentication.";
  }
  if (code === "auth/invalid-credential" || code === "auth/invalid-id-token") {
    return fil
      ? "Nag-expire o hindi valid ang Google token. Pindutin muli ang Continue with Google."
      : "Google session token expired or invalid. Please tap Continue with Google again.";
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
    showToast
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
      role: "commuter",
      discountType: storedProfile?.discountType ?? defaultDiscount,
      homeMunicipality: storedProfile?.homeMunicipality ?? storedOrigin?.municipality ?? "Boac",
      homeBarangay: storedProfile?.homeBarangay ?? storedOrigin?.barangay ?? null,
      homeLat: coords ? coords.lat : null,
      homeLng: coords ? coords.lng : null,
      language: storedProfile?.language ?? (prefsRef.current.language === "fil" ? "fil" : "en")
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
      if (!fbUser.uid || !resolvedEmail || !fbUser.emailVerified) return null;
      if (inFlightProfileRef.current && inFlightProfileRef.current.uid === fbUser.uid) {
        return inFlightProfileRef.current.promise;
      }

      const path = `users/${fbUser.uid}`;
      const userRef = doc(db, "users", fbUser.uid);

      const loadProfileFromSnap = (data: Record<string, unknown>): MoryonUserProfile => {
        const storedProfile = readStoredProfileBackup(fbUser.uid);
        const storedOrigin = readStoredHomeOrigin(fbUser.uid);
        const preferLocalBackup = Boolean(storedProfile?.pendingCloudSync);
        const remoteUpdatedAt =
          data.updatedAt && typeof (data.updatedAt as { toMillis?: () => number }).toMillis === "function"
            ? (data.updatedAt as { toMillis: () => number }).toMillis()
            : 0;
        const useLocalCore =
          Boolean(storedProfile) &&
          (preferLocalBackup || (storedProfile?.updatedAtMs || 0) > remoteUpdatedAt);

        const homeMuni = useLocalCore && storedProfile
          ? storedProfile.homeMunicipality
          : normalizeMunicipality(data.homeMunicipality);
        const rawBrgy =
          useLocalCore && storedProfile
            ? storedProfile.homeBarangay
            : typeof data.homeBarangay === "string" && data.homeBarangay.trim().length > 0
              ? sanitizeText(data.homeBarangay, 100, "")
              : storedProfile?.homeBarangay ?? storedOrigin?.barangay ?? null;
        const remoteCoords = normalizeHomeCoords(data.homeLat, data.homeLng);
        const localCoords = normalizeHomeCoords(
          storedProfile?.homeLat ?? storedOrigin?.lat,
          storedProfile?.homeLng ?? storedOrigin?.lng
        );
        const resolvedCoords = useLocalCore && localCoords ? localCoords : remoteCoords ?? localCoords;
        const remoteAvatar = sanitizeAvatarDataUrl(data.avatarDataUrl);
        const resolvedAvatar =
          useLocalCore && storedProfile
            ? storedProfile.avatarDataUrl
            : remoteAvatar ?? storedProfile?.avatarDataUrl ?? readStoredCustomAvatar(fbUser.uid);
        const loaded: MoryonUserProfile = {
          uid: fbUser.uid,
          displayName: sanitizeText(
            useLocalCore && storedProfile
              ? storedProfile.displayName
              : String(data.displayName ?? fbUser.displayName ?? "Marinduque Commuter"),
            100,
            "Marinduque Commuter"
          ),
          email: resolvedEmail,
          photoURL: sanitizeHttpsUrl(
            typeof data.photoURL === "string" ? data.photoURL : fbUser.photoURL
          ),
          avatarDataUrl: resolvedAvatar,
          role: normalizeRole(data.role),
          discountType:
            useLocalCore && storedProfile
              ? storedProfile.discountType
              : normalizeDiscount(data.discountType),
          homeMunicipality: homeMuni,
          homeBarangay: rawBrgy || null,
          homeLat: resolvedCoords ? resolvedCoords.lat : null,
          homeLng: resolvedCoords ? resolvedCoords.lng : null,
          language:
            useLocalCore && storedProfile
              ? storedProfile.language
              : data.language === "fil"
                ? "fil"
                : "en"
        };
        if (resolvedAvatar) {
          writeStoredCustomAvatar(fbUser.uid, resolvedAvatar);
        }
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
          updatedAtMs: useLocalCore && storedProfile ? storedProfile.updatedAtMs : Date.now(),
          pendingCloudSync: useLocalCore && Boolean(storedProfile?.pendingCloudSync)
        });
        setProfile(loaded);
        applyScopedHomeOrigin(
          fbUser.uid,
          loaded.homeMunicipality,
          loaded.homeBarangay,
          loaded.homeLat,
          loaded.homeLng,
          false
        );
        const targetFareType = loaded.discountType === "regular" ? "regular" : "discounted";
        if (prefsRef.current.fareType !== targetFareType) {
          updatePrefs({ fareType: targetFareType });
        }
        return loaded;
      };

      const runProfileLoad = async (): Promise<MoryonUserProfile | null> => {
        try {
          const snap = await getDoc(userRef);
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
            await setDoc(userRef, {
              uid: fbUser.uid,
              displayName: defaultName,
              email: resolvedEmail,
              photoURL: safePhoto,
              role: "commuter",
              discountType: defaultDiscount,
              homeMunicipality: "Boac",
              language: lang,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          } catch (writeErr) {
            // If another concurrent session created the profile just ahead of us, load it instead of failing
            try {
              const retrySnap = await getDoc(userRef);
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
            role: "commuter",
            discountType: defaultDiscount,
            homeMunicipality: "Boac",
            homeBarangay: null,
            homeLat: null,
            homeLng: null,
            language: lang
          };
          setProfile(created);
          applyScopedHomeOrigin(fbUser.uid, "Boac", null, null, null, false);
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
    [applyScopedHomeOrigin, updatePrefs]
  );

  const syncCloudData = useCallback(
    async (silent = false): Promise<CloudSyncSummary | null> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) return null;
      if (inFlightSyncRef.current) return inFlightSyncRef.current;

      const runSync = async (): Promise<CloudSyncSummary | null> => {
        setIsSyncing(true);
        setAuthError(null);
        try {
          await ensureUserProfile(currentUser);

        const uid = currentUser.uid;
        const placesColPath = `users/${uid}/savedPlaces`;
        const logsColPath = `users/${uid}/rideLogs`;

        // 1. Bounded one-time read of saved places (max 50)
        const remotePlaceIds = new Set<string>();
        let placesDownloaded = 0;
        try {
          const placesSnap = await getDocs(
            query(collection(db, "users", uid, "savedPlaces"), limit(50))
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
        let placesUploaded = 0;
        const placeBatch = writeBatch(db);
        for (const lp of savedPlacesRef.current.slice(0, 25)) {
          const docId = sanitizeDocId(lp.id, "place");
          if (remotePlaceIds.has(docId)) continue;
          if (!Number.isFinite(lp.lat) || !Number.isFinite(lp.lng)) continue;
          if (lp.lat < -90 || lp.lat > 90 || lp.lng < -180 || lp.lng > 180) continue;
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
            await placeBatch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, placesColPath);
          }
        }

        // 3. Bounded one-time read of ride logs (max 50)
        const remoteLogIds = new Set<string>();
        let logsDownloaded = 0;
        try {
          const logsSnap = await getDocs(
            query(collection(db, "users", uid, "rideLogs"), limit(50))
          );
          const localLogs = rideLogsRef.current;
          logsSnap.forEach((docSnap) => {
            remoteLogIds.add(docSnap.id);
            const d = docSnap.data();
            const startedAtMs = Number(d.startedAtMs);
            const endedAtMs = Number(d.endedAtMs);
            if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return;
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
        let logsUploaded = 0;
        const logBatch = writeBatch(db);
        for (const ll of rideLogsRef.current.slice(0, 25)) {
          const docId = sanitizeDocId(ll.id, "log");
          if (remoteLogIds.has(docId)) continue;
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
          logsUploaded++;
        }
        if (logsUploaded > 0) {
          try {
            await logBatch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, logsColPath);
          }
        }

        const summary: CloudSyncSummary = {
          syncedAtMs: Date.now(),
          placesUploaded,
          placesDownloaded,
          logsUploaded,
          logsDownloaded
        };
        setLastSync(summary);
        if (!silent) {
          showToast(
            fil
              ? `Na-sync na! (${placesUploaded + logsUploaded} na-upload, ${placesDownloaded + logsDownloaded} nakuha)`
              : `Cloud synced (${placesUploaded + logsUploaded} uploaded, ${placesDownloaded + logsDownloaded} restored)`
          );
        }
        return summary;
      } catch {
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
    [ensureUserProfile, addSavedPlace, addRideLog, showToast, fil]
  );

  const autoSyncReadyUidRef = useRef<string | null>(null);
  const lastAutoSyncedSigRef = useRef<string>("");

  const currentDataSig = useMemo(() => {
    const placeIds = savedPlaces.slice(0, 25).map((p) => p.id).join(",");
    const logIds = rideLogs.slice(0, 25).map((l) => `${l.id}:${l.startedAtMs}`).join(",");
    return `${savedPlaces.length}|${placeIds}#${rideLogs.length}|${logIds}`;
  }, [savedPlaces, rideLogs]);
  const currentDataSigRef = useRef(currentDataSig);
  currentDataSigRef.current = currentDataSig;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setProfile(null);
        setLastSync(null);
        didInitialSyncUidRef.current = null;
        autoSyncReadyUidRef.current = null;
        lastAutoSyncedSigRef.current = "";
        applyScopedHomeOrigin(null, undefined, null, null, null, false);
        return;
      }
      if (didInitialSyncUidRef.current !== fbUser.uid) {
        didInitialSyncUidRef.current = fbUser.uid;
        void ensureUserProfile(fbUser)
          .then(async () => {
            await syncCloudData(true);
            lastAutoSyncedSigRef.current = currentDataSigRef.current;
            autoSyncReadyUidRef.current = fbUser.uid;
          })
          .catch(() => {
            // Non-fatal offline boot; keep local commuter profile ready until manual sync
            const fallback = buildLocalFallbackProfile(fbUser);
            setProfile((prev) => prev ?? fallback);
            applyScopedHomeOrigin(
              fbUser.uid,
              fallback.homeMunicipality,
              fallback.homeBarangay,
              fallback.homeLat,
              fallback.homeLng,
              false
            );
            lastAutoSyncedSigRef.current = currentDataSigRef.current;
            autoSyncReadyUidRef.current = fbUser.uid;
          });
      }
    });
    return () => unsub();
  }, [applyScopedHomeOrigin, buildLocalFallbackProfile, ensureUserProfile, syncCloudData]);

  // Automatically save new saved places & ride logs (km) to the signed-in user's private cloud account
  useEffect(() => {
    if (!user?.uid || !user.emailVerified) return;
    if (autoSyncReadyUidRef.current !== user.uid) return;
    if (lastAutoSyncedSigRef.current === currentDataSig) return;
    const timer = window.setTimeout(() => {
      if (auth.currentUser?.uid !== user.uid) return;
      lastAutoSyncedSigRef.current = currentDataSigRef.current;
      void syncCloudData(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [user, currentDataSig, syncCloudData]);

  // Flush any pending unsaved changes immediately when user leaves or closes the app
  useEffect(() => {
    if (!user?.uid || !user.emailVerified || typeof window === "undefined") return;
    const flushPendingSave = () => {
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
  }, [user, syncCloudData]);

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
        return window.sessionStorage.getItem("moryongo_auth_redirect_pending") === "1";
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
          await ensureUserProfile(signedInUser);
          void syncCloudData(true);
        } catch {
          setProfile(buildLocalFallbackProfile(signedInUser));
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
  }, [buildLocalFallbackProfile, ensureUserProfile, maybeEmitApkReturnCallback, syncCloudData, showToast, fil]);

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
        window.sessionStorage.setItem("moryongo_auth_redirect_pending", "1");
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
      await firebaseSignOut(auth);
      setProfile(null);
      setLastSync(null);
      didInitialSyncUidRef.current = null;
      applyScopedHomeOrigin(null, undefined, null, null, null, false);
      showToast(fil ? "Naka-sign out ka na." : "Signed out of MoryonGo.");
    } catch (err) {
      setAuthError(friendlyAuthError(err, fil));
    }
  }, [applyScopedHomeOrigin, showToast, fil]);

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
    }): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser) return false;
      const activeProfile = profile ?? buildLocalFallbackProfile(currentUser);

      const nextDisplayName = sanitizeText(
        patch.displayName ?? activeProfile.displayName,
        100,
        activeProfile.displayName
      );
      const nextDiscount = normalizeDiscount(patch.discountType ?? activeProfile.discountType);
      const nextMuni = normalizeMunicipality(patch.homeMunicipality ?? activeProfile.homeMunicipality);
      const nextLang: "en" | "fil" =
        (patch.language ?? activeProfile.language) === "fil" ? "fil" : "en";

      const hasAvatarPatch = Object.prototype.hasOwnProperty.call(patch, "avatarDataUrl");
      const nextAvatar = hasAvatarPatch
        ? patch.avatarDataUrl === null
          ? null
          : sanitizeAvatarDataUrl(patch.avatarDataUrl)
        : activeProfile.avatarDataUrl ?? null;

      const hasBarangayPatch = Object.prototype.hasOwnProperty.call(patch, "homeBarangay");
      const nextBarangay = hasBarangayPatch
        ? patch.homeBarangay && patch.homeBarangay.trim().length > 0
          ? sanitizeText(patch.homeBarangay, 100, "")
          : null
        : activeProfile.homeBarangay ?? null;

      const hasLatPatch = Object.prototype.hasOwnProperty.call(patch, "homeLat");
      const hasLngPatch = Object.prototype.hasOwnProperty.call(patch, "homeLng");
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

      const corePayload: Record<string, unknown> = {
        displayName: nextDisplayName,
        photoURL: sanitizeHttpsUrl(currentUser.photoURL ?? activeProfile.photoURL),
        discountType: nextDiscount,
        homeMunicipality: nextMuni,
        language: nextLang,
        updatedAt: serverTimestamp()
      };
      const extendedPayload: Record<string, unknown> = { ...corePayload };
      if (hasAvatarPatch) {
        extendedPayload.avatarDataUrl = nextAvatar;
      }
      if (hasBarangayPatch) {
        extendedPayload.homeBarangay = nextBarangay;
      }
      if (hasLatPatch || hasLngPatch) {
        extendedPayload.homeLat = validNextCoords ? validNextCoords.lat : null;
        extendedPayload.homeLng = validNextCoords ? validNextCoords.lng : null;
      }
      const hasExtendedFields = hasAvatarPatch || hasBarangayPatch || hasLatPatch || hasLngPatch;

      const nowMs = Date.now();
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

      // Persist immediately to uid-scoped on-device storage and React state so edits & photos never disappear
      if (hasAvatarPatch) {
        writeStoredCustomAvatar(currentUser.uid, nextAvatar);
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
        pendingCloudSync: true
      });
      setProfile(updated);
      if (
        Object.prototype.hasOwnProperty.call(patch, "homeMunicipality") ||
        hasBarangayPatch ||
        hasLatPatch ||
        hasLngPatch
      ) {
        applyScopedHomeOrigin(
          currentUser.uid,
          updated.homeMunicipality,
          updated.homeBarangay,
          updated.homeLat,
          updated.homeLng,
          true
        );
      }
      updatePrefs({
        fareType: nextDiscount === "regular" ? "regular" : "discounted",
        language: nextLang
      });

      const userRef = doc(db, "users", currentUser.uid);
      setIsSyncing(true);
      setAuthError(null);
      let syncedFullToCloud = false;
      let syncedCoreToCloud = false;
      try {
        try {
          await ensureUserProfile(currentUser);
          try {
            await updateDoc(userRef, extendedPayload);
            syncedFullToCloud = true;
            syncedCoreToCloud = true;
          } catch (extErr) {
            if (hasExtendedFields && isPermissionDeniedError(extErr)) {
              await updateDoc(userRef, corePayload);
              syncedCoreToCloud = true;
            } else {
              throw extErr;
            }
          }
        } catch {
          // Non-fatal: keep the uid-scoped saved profile & photo intact across restarts
          syncedFullToCloud = false;
        }

        if (syncedFullToCloud) {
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
            pendingCloudSync: false
          });
          showToast(
            hasAvatarPatch && !patch.displayName
              ? fil
                ? "✓ Nai-save na ang iyong profile photo sa cloud!"
                : "✓ Profile photo saved to cloud!"
              : fil
                ? "✓ Nai-save na ang iyong profile sa cloud!"
                : "✓ Profile saved to cloud!"
          );
        } else if (syncedCoreToCloud) {
          showToast(
            fil
              ? "✓ Nai-save na ang profile! Pribadong naka-save sa account mo ang photo/starting point."
              : "✓ Profile saved! Photo & starting point saved privately to your account on this device."
          );
        } else {
          showToast(
            hasAvatarPatch && !patch.displayName
              ? fil
                ? "✓ Nai-save ang profile photo sa account mo!"
                : "✓ Profile photo saved to your account on this device!"
              : fil
                ? "✓ Nai-save ang iyong profile sa account mo!"
                : "✓ Profile saved to your account on this device!"
          );
        }
        return true;
      } finally {
        setIsSyncing(false);
      }
    },
    [applyScopedHomeOrigin, buildLocalFallbackProfile, ensureUserProfile, profile, updatePrefs, showToast, fil]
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
      signInWithGoogle,
      signInWithGoogleRedirect,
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
      signInWithGoogle,
      signInWithGoogleRedirect,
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
