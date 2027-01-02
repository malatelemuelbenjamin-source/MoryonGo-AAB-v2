import test from "node:test";
import assert from "node:assert/strict";
import {
  HOSTED_BROWSER_AUTH_APP_URL,
  buildAndroidBrowserIntentUri,
  buildApkAuthCallbackUri,
  buildBrowserAuthIntentUrl,
  detectPopupBlockedAuthError,
  invokeAndroidBrowserAuthFallback
} from "./.bundles/androidAuthFallback.bundle.mjs";

test("detectPopupBlockedAuthError catches popup-blocked, disallowed_useragent, and native APK auth fallbacks", () => {
  const popupErr = detectPopupBlockedAuthError(
    { code: "auth/popup-blocked", message: "Unable to open popup" },
    { isAndroidApk: true }
  );
  assert.equal(popupErr.popupBlocked, true);
  assert.equal(popupErr.needsBrowserFallback, true);
  assert.equal(popupErr.reason, "webview_popup_blocked");

  const webViewDisallowed = detectPopupBlockedAuthError(
    new Error("403: Error: disallowed_useragent inside embedded webview"),
    { isAndroidApk: true }
  );
  assert.equal(webViewDisallowed.popupBlocked, true);
  assert.equal(webViewDisallowed.needsBrowserFallback, true);

  const nativeMissingSha = detectPopupBlockedAuthError(
    { code: "auth/native-credential-error", message: "Missing SHA-1" },
    { isAndroidApk: true }
  );
  assert.equal(nativeMissingSha.needsBrowserFallback, true);
  assert.equal(nativeMissingSha.reason, "native_auth_unavailable");

  const nativeUnavailable = detectPopupBlockedAuthError(
    { code: "auth/native-unavailable", message: "No Google Play Services" },
    { isAndroidApk: true }
  );
  assert.equal(nativeUnavailable.needsBrowserFallback, true);
  assert.equal(nativeUnavailable.reason, "native_auth_unavailable");

  const nativeTimeout = detectPopupBlockedAuthError(
    { code: "auth/native-timeout", message: "Timed out" },
    { isAndroidApk: true }
  );
  assert.equal(nativeTimeout.needsBrowserFallback, true);
  assert.equal(nativeTimeout.reason, "native_auth_unavailable");

  const cancelledPopup = detectPopupBlockedAuthError(
    { code: "auth/cancelled-popup-request", message: "Cancelled previous popup" },
    { isAndroidApk: false }
  );
  assert.equal(cancelledPopup.popupBlocked, true);
  assert.equal(cancelledPopup.needsBrowserFallback, true);
  assert.equal(cancelledPopup.reason, "browser_popup_blocked");

  const storageBlocked = detectPopupBlockedAuthError(
    { code: "auth/web-storage-unsupported", message: "Web storage unsupported" },
    { isAndroidApk: false }
  );
  assert.equal(storageBlocked.popupBlocked, true);
  assert.equal(storageBlocked.needsBrowserFallback, true);

  const apkCanceled = detectPopupBlockedAuthError(
    { code: "auth/popup-closed-by-user", message: "Closed" },
    { isAndroidApk: true }
  );
  assert.equal(apkCanceled.popupBlocked, true);
  assert.equal(apkCanceled.needsBrowserFallback, true);
  assert.equal(apkCanceled.reason, "webview_popup_blocked");

  const iframeCanceled = detectPopupBlockedAuthError(
    { code: "auth/popup-closed-by-user", message: "Closed inside iframe" },
    { isAndroidApk: false, isEmbeddedIframe: true, elapsedMs: 5000 }
  );
  assert.equal(iframeCanceled.needsBrowserFallback, true);
  assert.equal(iframeCanceled.reason, "browser_popup_blocked");

  const rapidDesktopCanceled = detectPopupBlockedAuthError(
    { code: "auth/popup-closed-by-user", message: "Popup killed immediately" },
    { isAndroidApk: false, isEmbeddedIframe: false, elapsedMs: 650 }
  );
  assert.equal(rapidDesktopCanceled.needsBrowserFallback, true);

  const manualDesktopCanceled = detectPopupBlockedAuthError(
    { code: "auth/popup-closed-by-user", message: "User closed window manually" },
    { isAndroidApk: false, isEmbeddedIframe: false, elapsedMs: 4200 }
  );
  assert.equal(manualDesktopCanceled.needsBrowserFallback, false);
  assert.equal(manualDesktopCanceled.reason, "none");

  const networkErr = detectPopupBlockedAuthError(
    { code: "auth/network-request-failed", message: "Offline" },
    { isAndroidApk: true }
  );
  assert.equal(networkErr.needsBrowserFallback, false);
  assert.equal(networkErr.reason, "none");
});

test("buildBrowserAuthIntentUrl enforces HTTPS allowlisted host and auth=signin param", () => {
  const apkUrl = buildBrowserAuthIntentUrl({
    isAndroidApk: true,
    baseUrl: "https://evil.example.com/phish"
  });
  assert.ok(apkUrl.startsWith(HOSTED_BROWSER_AUTH_APP_URL));
  assert.ok(apkUrl.includes("auth=signin"));
  assert.ok(apkUrl.includes("source=android_webview"));

  const intentUri = buildAndroidBrowserIntentUri(apkUrl);
  assert.ok(intentUri.startsWith("intent://"));
  assert.ok(intentUri.includes("action=android.intent.action.VIEW"));
  assert.ok(intentUri.includes("category=android.intent.category.BROWSABLE"));
  assert.ok(intentUri.includes("S.browser_fallback_url="));
});

test("invokeAndroidBrowserAuthFallback invokes native bridge only for HTTPS URLs", () => {
  const calls = [];
  const bridge = {
    openBrowserAuthIntent(url) {
      calls.push(url);
      return true;
    }
  };
  assert.equal(invokeAndroidBrowserAuthFallback(bridge, "javascript:alert(1)"), false);
  assert.equal(calls.length, 0);

  const validUrl = `${HOSTED_BROWSER_AUTH_APP_URL}/?auth=signin&source=android_webview`;
  assert.equal(invokeAndroidBrowserAuthFallback(bridge, validUrl), true);
  assert.deepEqual(calls, [validUrl]);
});

test("buildApkAuthCallbackUri formats deep-link callback fragment and validates state and tokens", () => {
  const withIdToken = buildApkAuthCallbackUri({
    state: "a1b2c3d4e5f60718293a4b5c6d7e8f90",
    idToken: "eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1In0.payload_part_over_20_chars.sig"
  });
  assert.ok(withIdToken?.startsWith("moryongo://auth-callback#"));
  assert.ok(withIdToken?.includes("state=a1b2c3d4e5f60718293a4b5c6d7e8f90"));
  assert.ok(withIdToken?.includes("idToken=eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1In0"));

  const withAccessToken = buildApkAuthCallbackUri({
    state: "valid_state_token_1234",
    accessToken: "ya29.a0AfH6SMC_very_long_oauth_access_token_value"
  });
  assert.ok(withAccessToken?.includes("accessToken=ya29."));

  const withError = buildApkAuthCallbackUri({
    state: "valid_state_token_1234",
    error: "auth/user-cancelled"
  });
  assert.ok(withError?.includes("error=auth%2Fuser-cancelled"));

  assert.equal(
    buildApkAuthCallbackUri({ state: "short", idToken: "eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1In0.abc" }),
    null
  );
  assert.equal(
    buildApkAuthCallbackUri({ state: "bad state!", idToken: "eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1In0.abc" }),
    null
  );
  assert.equal(
    buildApkAuthCallbackUri({ state: "valid_state_token_1234" }),
    null
  );
});
