import { STORAGE_KEYS } from "../constants/marinduque";

/**
 * Account-scoped local storage keys.
 *
 * - Signed-in (uid given): saved places, ride logs, preferences and the saved
 *   item lists (routes, trips, aliases, recent destinations) live under
 *   uid-suffixed keys so one account can never read or upload another account's data.
 * - Guest (uid null/empty): the original shared keys stay exactly as before, so
 *   existing guest data remains readable and writable without migration.
 *
 * Legacy shared keys are never auto-assigned to any account. Legacy data stays
 * available in guest mode until ownership can be established explicitly.
 */
export interface AccountScopedStorageKeys {
  scope: string | null;
  savedPlaces: string;
  rideLogs: string;
  prefs: string;
  recentDestinations: string;
  savedRoutes: string;
  savedTrips: string;
  savedRouteAliases: string;
}

export function sanitizeAccountScopeUid(uid: string | null | undefined): string | null {
  if (!uid || typeof uid !== "string") return null;
  const cleaned = uid.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return cleaned.length > 0 ? cleaned : null;
}

export function getAccountScopedStorageKeys(
  uid: string | null | undefined
): AccountScopedStorageKeys {
  const scope = sanitizeAccountScopeUid(uid);
  if (!scope) {
    return {
      scope: null,
      savedPlaces: STORAGE_KEYS.savedPlaces,
      rideLogs: STORAGE_KEYS.rideLogs,
      prefs: STORAGE_KEYS.prefs,
      recentDestinations: STORAGE_KEYS.recentDestinations,
      savedRoutes: STORAGE_KEYS.savedRoutes,
      savedTrips: STORAGE_KEYS.savedTrips,
      savedRouteAliases: STORAGE_KEYS.savedRouteAliases
    };
  }
  return {
    scope,
    savedPlaces: `${STORAGE_KEYS.savedPlaces}.acct.${scope}`,
    rideLogs: `${STORAGE_KEYS.rideLogs}.acct.${scope}`,
    prefs: `${STORAGE_KEYS.prefs}.acct.${scope}`,
    recentDestinations: `${STORAGE_KEYS.recentDestinations}.acct.${scope}`,
    savedRoutes: `${STORAGE_KEYS.savedRoutes}.acct.${scope}`,
    savedTrips: `${STORAGE_KEYS.savedTrips}.acct.${scope}`,
    savedRouteAliases: `${STORAGE_KEYS.savedRouteAliases}.acct.${scope}`
  };
}
