export function isBundledAndroidWebView(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.hostname === "appassets.moryongo.local") return true;
  const w = window as Window & {
    MoryonNativeGps?: unknown;
    MoryonNativeWeather?: unknown;
    MoryonNativeAuth?: unknown;
  };
  return Boolean(w.MoryonNativeGps || w.MoryonNativeWeather || w.MoryonNativeAuth);
}
