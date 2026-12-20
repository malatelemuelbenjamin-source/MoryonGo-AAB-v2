export const HOSTED_BROWSER_AUTH_APP_URL =
  "https://ais-pre-hxafsjyhvzjmdqvmobd2zq-981372527193.asia-southeast1.run.app";

export const ALLOWED_BROWSER_AUTH_HOSTS = new Set<string>([
  "moryongo.online",
  "www.moryongo.online",
  "ais-pre-hxafsjyhvzjmdqvmobd2zq-981372527193.asia-southeast1.run.app",
  "ais-dev-hxafsjyhvzjmdqvmobd2zq-981372527193.asia-southeast1.run.app",
  "gen-lang-client-0478259006.firebaseapp.com"
]);

export type PopupBlockReason =
  | "webview_popup_blocked"
  | "browser_popup_blocked"
  | "unauthorized_domain"
  | "native_auth_unavailable"
  | "none";

export interface PopupBlockDetectionResult {
  popupBlocked: boolean;
  needsBrowserFallback: boolean;
  code: string;
  reason: PopupBlockReason;
}

export interface NativeAuthBridgeLike {
  isAvailable?: () => boolean;
  signInWithGoogleAsync?: (serverClientId: string) => void;
  openBrowserAuthIntent?: (authUrl: string) => boolean;
  clearCredentialStateAsync?: () => void;
  getSigningSha1?: () => string | null;
  consumePendingAuthResult?: () => string | null;
}

const POPUP_BLOCKED_CODES = new Set<string>([
  "auth/popup-blocked",
  "auth/cancelled-popup-request",
  "auth/operation-not-supported-in-this-environment",
  "auth/web-storage-unsupported"
]);

const NATIVE_FALLBACK_CODES = new Set<string>([
  "auth/native-credential-error",
  "auth/native-unavailable",
  "auth/native-timeout",
  "auth/native-unexpected-credential",
  "auth/native-token-parse-error"
]);

export function detectPopupBlockedAuthError(
  err: unknown,
  options: { isAndroidApk: boolean; isEmbeddedIframe?: boolean; elapsedMs?: number }
): PopupBlockDetectionResult {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "").trim()
      : "";
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : String(err ?? "");
  const lowerMsg = message.toLowerCase();

  const msgIndicatesWebViewOrPopupBlock =
    lowerMsg.includes("disallowed_useragent") ||
    lowerMsg.includes("embedded webview") ||
    lowerMsg.includes("popup") ||
    lowerMsg.includes("pop-up") ||
    lowerMsg.includes("blocked");

  if (code === "auth/unauthorized-domain") {
    return {
      popupBlocked: true,
      needsBrowserFallback: true,
      code,
      reason: "unauthorized_domain"
    };
  }

  const rapidPopupKill =
    code === "auth/popup-closed-by-user" &&
    (options.isAndroidApk ||
      Boolean(options.isEmbeddedIframe) ||
      (typeof options.elapsedMs === "number" && options.elapsedMs < 2_000));

  if (POPUP_BLOCKED_CODES.has(code) || rapidPopupKill || msgIndicatesWebViewOrPopupBlock) {
    return {
      popupBlocked: true,
      needsBrowserFallback: true,
      code: code || "auth/popup-blocked",
      reason: options.isAndroidApk ? "webview_popup_blocked" : "browser_popup_blocked"
    };
  }

  if (options.isAndroidApk && NATIVE_FALLBACK_CODES.has(code)) {
    return {
      popupBlocked: false,
      needsBrowserFallback: true,
      code,
      reason: "native_auth_unavailable"
    };
  }

  return {
    popupBlocked: false,
    needsBrowserFallback: false,
    code,
    reason: "none"
  };
}

export function buildBrowserAuthIntentUrl(options?: {
  baseUrl?: string;
  currentHref?: string;
  isAndroidApk?: boolean;
}): string {
  const isApk = Boolean(options?.isAndroidApk);
  const candidate = isApk
    ? options?.baseUrl || HOSTED_BROWSER_AUTH_APP_URL
    : options?.currentHref || options?.baseUrl || HOSTED_BROWSER_AUTH_APP_URL;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") {
      throw new Error("Non-HTTPS URL");
    }
    if (isApk && !ALLOWED_BROWSER_AUTH_HOSTS.has(parsed.hostname.toLowerCase())) {
      return `${HOSTED_BROWSER_AUTH_APP_URL}/?auth=signin&source=android_webview`;
    }
    parsed.searchParams.set("auth", "signin");
    parsed.searchParams.set("source", isApk ? "android_webview" : "browser_tab");
    return parsed.toString();
  } catch {
    return `${HOSTED_BROWSER_AUTH_APP_URL}/?auth=signin&source=${isApk ? "android_webview" : "browser_tab"}`;
  }
}

export function buildAndroidBrowserIntentUri(httpsUrl: string): string {
  try {
    const parsed = new URL(httpsUrl);
    if (parsed.protocol !== "https:") {
      return httpsUrl;
    }
    const hostAndPath = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
    const fallback = encodeURIComponent(parsed.toString());
    return `intent://${hostAndPath}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${fallback};end`;
  } catch {
    return httpsUrl;
  }
}

export function invokeAndroidBrowserAuthFallback(
  bridge: NativeAuthBridgeLike | null | undefined,
  authUrl: string
): boolean {
  if (!authUrl.startsWith("https://")) return false;
  if (bridge && typeof bridge.openBrowserAuthIntent === "function") {
    try {
      return Boolean(bridge.openBrowserAuthIntent(authUrl));
    } catch {
      return false;
    }
  }
  return false;
}

export function buildApkAuthCallbackUri(params: {
  state: string;
  idToken?: string | null;
  accessToken?: string | null;
  error?: string | null;
}): string | null {
  const cleanState = (params.state || "").trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(cleanState)) {
    return null;
  }
  const idToken = (params.idToken || "").trim();
  const accessToken = (params.accessToken || "").trim();
  const error = (params.error || "").trim();
  if (!idToken && !accessToken && !error) {
    return null;
  }
  const frag = new URLSearchParams();
  frag.set("state", cleanState);
  if (idToken) frag.set("idToken", idToken);
  if (accessToken) frag.set("accessToken", accessToken);
  if (error) frag.set("error", error);
  return `moryongo://auth-callback#${frag.toString()}`;
}
