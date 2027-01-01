import type { SavedPlace, UserPrefs } from "../types/moryon";
import type { RideLogEntry } from "../types/rideLog";

export interface DashboardStats {
  savedPlaces: number;
  recordedRides: number;
  favoriteMunicipalities: number;
  recentDestinations: number;
}

/** Real counts from stored account/device data. Missing lists count as zero. */
export function computeDashboardStats(input: {
  savedPlaces?: readonly unknown[] | null;
  rideLogs?: readonly unknown[] | null;
  favoriteMunicipalities?: readonly string[] | null;
  recentDestinations?: readonly unknown[] | null;
}): DashboardStats {
  const count = (list: readonly unknown[] | null | undefined) =>
    Array.isArray(list) ? list.length : 0;
  return {
    savedPlaces: count(input.savedPlaces),
    recordedRides: count(input.rideLogs),
    favoriteMunicipalities: count(input.favoriteMunicipalities),
    recentDestinations: count(input.recentDestinations)
  };
}

/** First N saved places, in stored order. Never invents a place. */
export function getSavedPlacePreview(
  places: readonly SavedPlace[] | null | undefined,
  limit = 3
): SavedPlace[] {
  if (!Array.isArray(places) || limit <= 0) return [];
  return places.slice(0, limit);
}

/**
 * Derive a municipality name only when the stored place name explicitly contains
 * one of the known municipality names. Otherwise return null (do not guess).
 */
export function deriveMunicipalityFromName(
  name: string | null | undefined,
  municipalities: readonly string[]
): string | null {
  const text = String(name ?? "").toLowerCase();
  if (!text) return null;
  for (const municipality of municipalities) {
    if (text.includes(municipality.toLowerCase())) return municipality;
  }
  return null;
}

/** Most recent N ride logs by real start time. Never invents a record. */
export function getRideHistoryPreview(
  rideLogs: readonly RideLogEntry[] | null | undefined,
  limit = 3
): RideLogEntry[] {
  if (!Array.isArray(rideLogs) || limit <= 0) return [];
  return [...rideLogs]
    .filter((log) => Boolean(log) && Number.isFinite(Number(log.startedAtMs)))
    .sort((a, b) => Number(b.startedAtMs) - Number(a.startedAtMs))
    .slice(0, limit);
}

export function formatRideDateTime(startedAtMs: number, fil: boolean): string {
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return "";
  const d = new Date(startedAtMs);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleString(fil ? "fil-PH" : "en-PH", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return d.toISOString();
  }
}

export function getRideFareLabel(farePhp: number | null | undefined, fil: boolean): string | null {
  if (typeof farePhp !== "number" || !Number.isFinite(farePhp) || farePhp < 0) return null;
  const amount = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(farePhp);
  return fil ? `Bayad: ${amount}` : `Fare: ${amount}`;
}

export interface PreferenceSummaryRow {
  key:
    | "preferredMode"
    | "fareType"
    | "routePreference"
    | "mapStyle"
    | "favoriteMunicipalities"
    | "gpsBatteryProfile"
    | "language"
    | "themeMode";
  label: string;
  value: string;
}

/** Compact read-only rows built from the existing UserPrefs object. */
export function getPreferenceSummaryRows(
  prefs: Partial<UserPrefs> | null | undefined,
  fil: boolean
): PreferenceSummaryRow[] {
  const p = prefs ?? {};
  const modeLabels: Record<string, string> = {
    all: fil ? "Lahat" : "All modes",
    jeepney: fil ? "Jeepney" : "Jeepney",
    tricycle: fil ? "Tricycle" : "Tricycle",
    ferry: fil ? "Ferry" : "Ferry"
  };
  const routeLabels: Record<string, string> = {
    fastest: fil ? "Pinakamabilis" : "Fastest",
    cheapest: fil ? "Pinakamura" : "Lowest fare",
    fewer_transfers: fil ? "Direkta" : "Fewer transfers",
    least_walking: fil ? "Kaunting lakad" : "Least walking"
  };
  const mapLabels: Record<string, string> = {
    osm: "OpenStreetMap",
    satellite: fil ? "Satellite" : "Satellite",
    night: fil ? "Night" : "Night",
    parchment: fil ? "Parchment" : "Parchment"
  };
  const batteryLabels: Record<string, string> = {
    high_accuracy: fil ? "Mataas na accuracy" : "High accuracy",
    balanced: fil ? "Balanced" : "Balanced",
    battery_saver: fil ? "Tipid sa battery" : "Battery saver"
  };
  const favorites = Array.isArray(p.favoriteMunicipalities)
    ? p.favoriteMunicipalities.filter((x) => typeof x === "string" && x.trim().length > 0)
    : [];
  const fareValue =
    p.fareType === "discounted"
      ? fil
        ? "Diskwento (Student / Senior / PWD)"
        : "Discounted (Student / Senior / PWD)"
      : fil
        ? "Regular"
        : "Regular";
  return [
    {
      key: "preferredMode",
      label: fil ? "Paboritong sasakyan" : "Preferred transport",
      value: modeLabels[String(p.preferredMode ?? "all")] ?? modeLabels.all
    },
    {
      key: "fareType",
      label: fil ? "Uri ng pasahe" : "Fare category",
      value: fareValue
    },
    {
      key: "routePreference",
      label: fil ? "Prayoridad sa ruta" : "Route priority",
      value: routeLabels[String(p.routePreference ?? "fastest")] ?? routeLabels.fastest
    },
    {
      key: "mapStyle",
      label: fil ? "Estilo ng mapa" : "Map style",
      value: mapLabels[String(p.mapStyle ?? "osm")] ?? mapLabels.osm
    },
    {
      key: "favoriteMunicipalities",
      label: fil ? "Paboritong bayan" : "Favorite municipalities",
      value:
        favorites.length > 0
          ? favorites.join(", ")
          : fil
            ? "Wala pang naka-pili"
            : "None selected yet"
    },
    {
      key: "gpsBatteryProfile",
      label: fil ? "GPS battery profile" : "GPS battery profile",
      value: batteryLabels[String(p.gpsBatteryProfile ?? "balanced")] ?? batteryLabels.balanced
    },
    {
      key: "language",
      label: fil ? "Wika" : "Language",
      value: p.language === "fil" ? "Filipino" : "English"
    },
    {
      key: "themeMode",
      label: fil ? "Tema" : "Theme",
      value:
        p.themeMode === "dark"
          ? fil
            ? "Dark"
            : "Dark"
          : p.themeMode === "light"
            ? fil
              ? "Light"
              : "Light"
            : fil
              ? "System"
              : "System"
    }
  ];
}
