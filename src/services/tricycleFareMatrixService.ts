import { MARINDUQUE_BOUNDS } from "../constants/marinduque";
import type { MonitorRole } from "../types/moryon";
import type {
  TricycleFareAuditEntry,
  TricycleFareMutationResult,
  TricycleFareRecord,
  TricycleFareRecordInput,
  TricycleFareRecordPatch,
  TricycleFareZone
} from "../types/tricycleFareMatrix";
import { haversineKm } from "../utils/geoMath";

export const ILAYA_II_ZONE_ID = "ilaya_ii_zone";
export const ILAYA_II_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No ID No Discount)";

// Fallback map focus around Ilaya II / Maybo / Malbog / Tumapon corridor in Boac, Marinduque
export const ILAYA_II_DEFAULT_VIEWPORT = {
  lat: 13.4258,
  lng: 121.8547,
  zoom: 14.1
} as const;

const SEED_TIMESTAMP_MS = 1735689600000;

export const DEFAULT_TRICYCLE_FARE_ZONES: TricycleFareZone[] = [
  {
    id: ILAYA_II_ZONE_ID,
    code: "ILAYA-II",
    name: "ILAYA II ZONE",
    subtitle: "Official Tricycle Fare Matrix",
    discountColumnLabel: ILAYA_II_DISCOUNT_COLUMN_LABEL,
    isActive: true,
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * Verified barangay center coordinates come strictly from PhilAtlas PSGC data
 * already verified in `src/data/marinduqueSettlements.ts` (Maybo, Malbog, Tumapon in Boac).
 * Local crossings/sitios without exact verified public coordinates are explicitly marked
 * `locationVerified: false` with `latitude: null, longitude: null` ("Awaiting Location Verification").
 */
export const ILAYA_II_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_ilaya2_crossing",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "CROSSING",
    regularFare: 78.0,
    discountedFare: 62.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_sito_bahay_igat",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "SITO BAHAY IGAT",
    regularFare: 68.0,
    discountedFare: 54.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_uang_milan",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "UANG MILAN",
    regularFare: 58.0,
    discountedFare: 46.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_sito_guang",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "SITO GUANG",
    regularFare: 48.0,
    discountedFare: 38.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_maybo",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "MAYBO",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4192,
    longitude: 121.8545,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Maybo, Boac)",
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_malbog",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "MALBOG",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4258,
    longitude: 121.8556,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Malbog, Boac)",
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_tumapon",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "TUMAPON",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4323,
    longitude: 121.8539,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Tumapon, Boac)",
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_dac",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "DAC",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 8,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

export function formatMatrixPeso(amount: number): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    return "₱0.00";
  }
  const rounded = Math.round(amount * 100) / 100;
  return `₱${rounded.toFixed(2)}`;
}

export function roundFareAmount(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function roundCoord(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

export function isValidMarinduqueFareCoordinate(lat: number, lng: number): boolean {
  const padDeg = 0.08;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MARINDUQUE_BOUNDS.minLat - padDeg &&
    lat <= MARINDUQUE_BOUNDS.maxLat + padDeg &&
    lng >= MARINDUQUE_BOUNDS.minLng - padDeg &&
    lng <= MARINDUQUE_BOUNDS.maxLng + padDeg
  );
}

export function validateFareCoordinates(params: {
  latitude?: number | null;
  longitude?: number | null;
  locationVerified?: boolean;
}): {
  valid: boolean;
  error?: string;
  latitude: number | null;
  longitude: number | null;
  locationVerified: boolean;
} {
  const hasLat = params.latitude !== undefined && params.latitude !== null;
  const hasLng = params.longitude !== undefined && params.longitude !== null;

  if (!hasLat && !hasLng) {
    if (params.locationVerified) {
      return {
        valid: false,
        error: "Enter both verified latitude and longitude before marking the location verified.",
        latitude: null,
        longitude: null,
        locationVerified: false
      };
    }
    return {
      valid: true,
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  if (hasLat !== hasLng) {
    return {
      valid: false,
      error: "Both latitude and longitude are required together.",
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  const lat = Number(params.latitude);
  const lng = Number(params.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return {
      valid: false,
      error: "Latitude and longitude must be valid decimal coordinates.",
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  if (!isValidMarinduqueFareCoordinate(lat, lng)) {
    return {
      valid: false,
      error:
        "Coordinates must fall within Marinduque province bounds (approx. 13.07°–13.68° N, 121.69°–122.30° E).",
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  return {
    valid: true,
    latitude: roundCoord(lat),
    longitude: roundCoord(lng),
    locationVerified: Boolean(params.locationVerified ?? true)
  };
}

export function hasRecordCoordinates(
  record: Pick<TricycleFareRecord, "latitude" | "longitude">
): boolean {
  return (
    typeof record.latitude === "number" &&
    Number.isFinite(record.latitude) &&
    typeof record.longitude === "number" &&
    Number.isFinite(record.longitude)
  );
}

export function isRecordPlottableOnMap(
  record: Pick<
    TricycleFareRecord,
    "latitude" | "longitude" | "locationVerified" | "mapVisibility"
  >
): boolean {
  return (
    record.mapVisibility === true &&
    record.locationVerified === true &&
    hasRecordCoordinates(record)
  );
}

export function formatRecordCoordLabel(
  record: Pick<TricycleFareRecord, "latitude" | "longitude" | "locationVerified">
): string {
  if (!record.locationVerified || !hasRecordCoordinates(record)) {
    return "Awaiting Location Verification";
  }
  const lat = record.latitude as number;
  const lng = record.longitude as number;
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

export function getPlottableFareRecords(
  records: TricycleFareRecord[],
  zoneId: string
): TricycleFareRecord[] {
  const seenNames = new Set<string>();
  const seenCoords = new Set<string>();
  const out: TricycleFareRecord[] = [];
  const sorted = records
    .filter((r) => r.zoneId === zoneId && isRecordPlottableOnMap(r))
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
  for (const rec of sorted) {
    const nameKey = rec.destination.trim().toLowerCase();
    const coordKey = `${(rec.latitude as number).toFixed(5)},${(rec.longitude as number).toFixed(5)}`;
    if (seenNames.has(nameKey) || seenCoords.has(coordKey)) continue;
    seenNames.add(nameKey);
    seenCoords.add(coordKey);
    out.push(rec);
  }
  return out;
}

export interface ActivePlottableFarePin {
  zone: TricycleFareZone;
  record: TricycleFareRecord;
}

/**
 * Returns deduplicated verified & visible fare pins across all active zones
 * for rendering on the main map without double/duplicate markers.
 */
export function getActivePlottableFareRecords(
  records: TricycleFareRecord[],
  zones: TricycleFareZone[]
): ActivePlottableFarePin[] {
  const activeZones = getActiveFareZones(zones);
  const seenCoords = new Set<string>();
  const pins: ActivePlottableFarePin[] = [];
  for (const zone of activeZones) {
    const zonePins = getPlottableFareRecords(records, zone.id);
    for (const record of zonePins) {
      const coordKey = `${(record.latitude as number).toFixed(5)},${(record.longitude as number).toFixed(5)}`;
      if (seenCoords.has(coordKey)) continue;
      seenCoords.add(coordKey);
      pins.push({ zone, record });
    }
  }
  return pins;
}

/**
 * Matches a geographic coordinate (e.g., a PSGC barangay settlement or searched place)
 * to a verified, visible fare record strictly by Haversine distance (`<= maxKm`).
 * Never matches by name alone so same-name barangays in different towns (e.g., Boac Malbog vs Buenavista Malbog)
 * never collide or receive incorrect fares.
 */
export function findMatchingFareRecordForPoint(
  records: TricycleFareRecord[],
  zones: TricycleFareZone[],
  lat: number,
  lng: number,
  maxKm = 0.45
): ActivePlottableFarePin | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const pins = getActivePlottableFareRecords(records, zones);
  let best: ActivePlottableFarePin | null = null;
  let bestDist = maxKm;
  for (const pin of pins) {
    const d = haversineKm(lat, lng, pin.record.latitude as number, pin.record.longitude as number);
    if (d <= bestDist) {
      bestDist = d;
      best = pin;
    }
  }
  return best;
}

export function computeZoneMapViewport(
  records: TricycleFareRecord[],
  zoneId: string
): { lat: number; lng: number; zoom: number } {
  const plottable = getPlottableFareRecords(records, zoneId);
  if (plottable.length === 0) {
    return { ...ILAYA_II_DEFAULT_VIEWPORT };
  }
  if (plottable.length === 1) {
    return {
      lat: plottable[0].latitude as number,
      lng: plottable[0].longitude as number,
      zoom: 15.0
    };
  }
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  for (const r of plottable) {
    const la = r.latitude as number;
    const lo = r.longitude as number;
    if (la < minLat) minLat = la;
    if (la > maxLat) maxLat = la;
    if (lo < minLng) minLng = lo;
    if (lo > maxLng) maxLng = lo;
  }
  const span = Math.max(maxLat - minLat, maxLng - minLng);
  let zoom = 14.3;
  if (span > 0.08) zoom = 12.1;
  else if (span > 0.04) zoom = 12.9;
  else if (span > 0.02) zoom = 13.7;
  else if (span < 0.008) zoom = 15.0;

  return {
    lat: (minLat + maxLat) / 2,
    lng: (minLng + maxLng) / 2,
    zoom
  };
}

export function normalizeZonesNonDestructive(
  existing: TricycleFareZone[] | null | undefined
): TricycleFareZone[] {
  const list = Array.isArray(existing) ? existing.filter((z) => z && z.id && z.name) : [];
  if (list.length === 0) {
    return DEFAULT_TRICYCLE_FARE_ZONES.map((z) => ({ ...z }));
  }
  const byId = new Map(list.map((z) => [z.id, z]));
  for (const seedZone of DEFAULT_TRICYCLE_FARE_ZONES) {
    if (!byId.has(seedZone.id)) {
      byId.set(seedZone.id, { ...seedZone });
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Normalizes persisted fare records without overwriting existing fare edits or coordinates.
 * When legacy records from before map integration lack `latitude`/`longitude`,
 * matching seed records receive their verified default coordinates cleanly.
 */
export function normalizeFareRecordsNonDestructive(
  existing: Array<Partial<TricycleFareRecord>> | null | undefined
): TricycleFareRecord[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return ILAYA_II_SEED_RECORDS.map((r) => ({ ...r }));
  }
  const seedById = new Map(ILAYA_II_SEED_RECORDS.map((s) => [s.id, s]));

  return existing
    .filter(
      (r): r is Partial<TricycleFareRecord> & {
        id: string;
        zoneId: string;
        destination: string;
        regularFare: number;
        discountedFare: number;
      } =>
        Boolean(r) &&
        typeof r.id === "string" &&
        typeof r.zoneId === "string" &&
        typeof r.destination === "string" &&
        typeof r.regularFare === "number" &&
        Number.isFinite(r.regularFare) &&
        typeof r.discountedFare === "number" &&
        Number.isFinite(r.discountedFare)
    )
    .map((r, idx) => {
      const seed = seedById.get(r.id);
      const hasLegacyMissingGeo = r.latitude === undefined && r.longitude === undefined;
      const lat = hasLegacyMissingGeo
        ? (seed?.latitude ?? null)
        : typeof r.latitude === "number" && Number.isFinite(r.latitude)
          ? r.latitude
          : null;
      const lng = hasLegacyMissingGeo
        ? (seed?.longitude ?? null)
        : typeof r.longitude === "number" && Number.isFinite(r.longitude)
          ? r.longitude
          : null;
      const hasCoords = lat !== null && lng !== null;
      const locationVerified = hasLegacyMissingGeo
        ? Boolean(seed?.locationVerified && hasCoords)
        : Boolean(r.locationVerified && hasCoords);
      const mapVisibility =
        typeof r.mapVisibility === "boolean" ? r.mapVisibility : seed?.mapVisibility ?? true;
      const coordinateSource =
        hasLegacyMissingGeo
          ? (seed?.coordinateSource ?? null)
          : r.coordinateSource !== undefined
            ? r.coordinateSource
            : seed?.coordinateSource ?? null;

      return {
        id: r.id,
        zoneId: r.zoneId,
        destination: r.destination,
        regularFare: r.regularFare,
        discountedFare: r.discountedFare,
        latitude: lat,
        longitude: lng,
        locationVerified,
        mapVisibility,
        coordinateSource,
        sortOrder: typeof r.sortOrder === "number" ? r.sortOrder : idx + 1,
        createdAtMs: typeof r.createdAtMs === "number" ? r.createdAtMs : SEED_TIMESTAMP_MS,
        updatedAtMs: typeof r.updatedAtMs === "number" ? r.updatedAtMs : SEED_TIMESTAMP_MS
      };
    })
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
}

export function getActiveFareZones(zones: TricycleFareZone[]): TricycleFareZone[] {
  return zones.filter((z) => z.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function filterFareRecordsByZoneAndQuery(
  records: TricycleFareRecord[],
  zoneId: string,
  query: string
): TricycleFareRecord[] {
  const q = (query || "").trim().toLowerCase();
  return records
    .filter((r) => r.zoneId === zoneId)
    .filter((r) => (!q ? true : r.destination.toLowerCase().includes(q)))
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
}

export function validateFareRecordInput(
  input: TricycleFareRecordInput,
  existingRecords: TricycleFareRecord[],
  ignoreRecordId?: string
): {
  valid: boolean;
  error?: string;
  destination?: string;
  regularFare?: number;
  discountedFare?: number;
  latitude?: number | null;
  longitude?: number | null;
  locationVerified?: boolean;
  mapVisibility?: boolean;
  coordinateSource?: string | null;
} {
  const destination = (input.destination || "").trim();
  if (!destination) {
    return { valid: false, error: "Destination name is required." };
  }
  if (destination.length > 80) {
    return { valid: false, error: "Destination name must be 80 characters or fewer." };
  }
  if (!Number.isFinite(input.regularFare) || input.regularFare <= 0 || input.regularFare > 5000) {
    return { valid: false, error: "Regular fare must be a valid amount greater than ₱0.00." };
  }
  if (
    !Number.isFinite(input.discountedFare) ||
    input.discountedFare <= 0 ||
    input.discountedFare > 5000
  ) {
    return {
      valid: false,
      error: "Senior Citizen/PWD Student fare must be a valid amount greater than ₱0.00."
    };
  }
  const normalizedDest = destination.toLowerCase();
  const duplicate = existingRecords.some(
    (r) =>
      r.zoneId === input.zoneId &&
      r.id !== ignoreRecordId &&
      r.destination.trim().toLowerCase() === normalizedDest
  );
  if (duplicate) {
    return {
      valid: false,
      error: `"${destination}" already exists in this zone.`
    };
  }

  const coordCheck = validateFareCoordinates({
    latitude: input.latitude,
    longitude: input.longitude,
    locationVerified: input.locationVerified
  });
  if (!coordCheck.valid) {
    return { valid: false, error: coordCheck.error };
  }

  if (coordCheck.latitude !== null && coordCheck.longitude !== null) {
    const colliding = existingRecords.find(
      (r) =>
        r.zoneId === input.zoneId &&
        r.id !== ignoreRecordId &&
        hasRecordCoordinates(r) &&
        Math.abs((r.latitude as number) - coordCheck.latitude!) < 0.00015 &&
        Math.abs((r.longitude as number) - coordCheck.longitude!) < 0.00015
    );
    if (colliding) {
      return {
        valid: false,
        error: `Coordinates match existing destination "${colliding.destination}". Each destination must have its own distinct coordinates.`
      };
    }
  }

  const trimmedSource = (input.coordinateSource || "").trim();
  return {
    valid: true,
    destination,
    regularFare: roundFareAmount(input.regularFare),
    discountedFare: roundFareAmount(input.discountedFare),
    latitude: coordCheck.latitude,
    longitude: coordCheck.longitude,
    locationVerified: coordCheck.locationVerified,
    mapVisibility: input.mapVisibility ?? true,
    coordinateSource:
      coordCheck.latitude !== null
        ? trimmedSource || "Verified by Authorized Monitor"
        : null
  };
}

export function createTricycleFareRecord(params: {
  role: MonitorRole;
  actor: string;
  input: TricycleFareRecordInput;
  zones: TricycleFareZone[];
  records: TricycleFareRecord[];
  nowMs?: number;
}): TricycleFareMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const zone = params.zones.find((z) => z.id === params.input.zoneId);
  if (!zone) {
    return { ok: false, error: "Selected fare zone was not found." };
  }
  const check = validateFareRecordInput(params.input, params.records);
  if (
    !check.valid ||
    !check.destination ||
    check.regularFare === undefined ||
    check.discountedFare === undefined
  ) {
    return { ok: false, error: check.error || "Invalid fare record input." };
  }
  const nowMs = params.nowMs ?? Date.now();
  const maxOrder = params.records
    .filter((r) => r.zoneId === zone.id)
    .reduce((max, r) => Math.max(max, r.sortOrder || 0), 0);

  const created: TricycleFareRecord = {
    id: `tf_${zone.id}_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: zone.id,
    destination: check.destination,
    regularFare: check.regularFare,
    discountedFare: check.discountedFare,
    latitude: check.latitude ?? null,
    longitude: check.longitude ?? null,
    locationVerified: Boolean(check.locationVerified),
    mapVisibility: check.mapVisibility ?? true,
    coordinateSource: check.coordinateSource ?? null,
    sortOrder: maxOrder + 1,
    createdAtMs: nowMs,
    updatedAtMs: nowMs
  };
  const nextRecords = [...params.records, created];
  const coordNote = created.locationVerified
    ? ` · Pin ${formatRecordCoordLabel(created)}`
    : " · Awaiting Location Verification";
  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: zone.id,
    zoneName: zone.name,
    recordId: created.id,
    action: "CREATE",
    destination: created.destination,
    previousRegularFare: null,
    newRegularFare: created.regularFare,
    previousDiscountedFare: null,
    newDiscountedFare: created.discountedFare,
    previousLatitude: null,
    newLatitude: created.latitude,
    previousLongitude: null,
    newLongitude: created.longitude,
    previousLocationVerified: false,
    newLocationVerified: created.locationVerified,
    previousMapVisibility: false,
    newMapVisibility: created.mapVisibility,
    summary: `Added ${created.destination} (${formatMatrixPeso(created.regularFare)} / ${formatMatrixPeso(created.discountedFare)})${coordNote} in ${zone.name}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, record: created, nextRecords, auditEntry };
}

export function updateTricycleFareRecord(params: {
  role: MonitorRole;
  actor: string;
  recordId: string;
  patch: TricycleFareRecordPatch;
  zones: TricycleFareZone[];
  records: TricycleFareRecord[];
  nowMs?: number;
}): TricycleFareMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const existing = params.records.find((r) => r.id === params.recordId);
  if (!existing) {
    return { ok: false, error: "Fare record not found." };
  }
  const zone = params.zones.find((z) => z.id === existing.zoneId);
  const nextLat =
    params.patch.latitude !== undefined ? params.patch.latitude : existing.latitude;
  const nextLng =
    params.patch.longitude !== undefined ? params.patch.longitude : existing.longitude;
  const nextVerified =
    params.patch.locationVerified !== undefined
      ? params.patch.locationVerified
      : existing.locationVerified;
  const nextVisibility =
    params.patch.mapVisibility !== undefined
      ? params.patch.mapVisibility
      : existing.mapVisibility;
  const nextSource =
    params.patch.coordinateSource !== undefined
      ? params.patch.coordinateSource
      : existing.coordinateSource;

  const check = validateFareRecordInput(
    {
      zoneId: existing.zoneId,
      destination: params.patch.destination,
      regularFare: params.patch.regularFare,
      discountedFare: params.patch.discountedFare,
      latitude: nextLat,
      longitude: nextLng,
      locationVerified: nextVerified,
      mapVisibility: nextVisibility,
      coordinateSource: nextSource
    },
    params.records,
    existing.id
  );
  if (
    !check.valid ||
    !check.destination ||
    check.regularFare === undefined ||
    check.discountedFare === undefined
  ) {
    return { ok: false, error: check.error || "Invalid fare record update." };
  }
  const nowMs = params.nowMs ?? Date.now();
  const updated: TricycleFareRecord = {
    ...existing,
    destination: check.destination,
    regularFare: check.regularFare,
    discountedFare: check.discountedFare,
    latitude: check.latitude ?? null,
    longitude: check.longitude ?? null,
    locationVerified: Boolean(check.locationVerified),
    mapVisibility: check.mapVisibility ?? true,
    coordinateSource: check.coordinateSource ?? null,
    updatedAtMs: nowMs
  };
  const nextRecords = params.records.map((r) => (r.id === existing.id ? updated : r));

  const changeParts: string[] = [];
  if (
    existing.regularFare !== updated.regularFare ||
    existing.discountedFare !== updated.discountedFare ||
    existing.destination !== updated.destination
  ) {
    changeParts.push(
      `Regular ${formatMatrixPeso(existing.regularFare)} → ${formatMatrixPeso(updated.regularFare)}, Discounted ${formatMatrixPeso(existing.discountedFare)} → ${formatMatrixPeso(updated.discountedFare)}`
    );
  }
  if (
    existing.latitude !== updated.latitude ||
    existing.longitude !== updated.longitude ||
    existing.locationVerified !== updated.locationVerified
  ) {
    changeParts.push(
      `Location ${formatRecordCoordLabel(existing)} → ${formatRecordCoordLabel(updated)}`
    );
  }
  if (existing.mapVisibility !== updated.mapVisibility) {
    changeParts.push(updated.mapVisibility ? "Marker enabled on map" : "Marker hidden on map");
  }

  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: existing.zoneId,
    zoneName: zone?.name || existing.zoneId,
    recordId: existing.id,
    action: "UPDATE",
    destination: updated.destination,
    previousDestination: existing.destination,
    previousRegularFare: existing.regularFare,
    newRegularFare: updated.regularFare,
    previousDiscountedFare: existing.discountedFare,
    newDiscountedFare: updated.discountedFare,
    previousLatitude: existing.latitude,
    newLatitude: updated.latitude,
    previousLongitude: existing.longitude,
    newLongitude: updated.longitude,
    previousLocationVerified: existing.locationVerified,
    newLocationVerified: updated.locationVerified,
    previousMapVisibility: existing.mapVisibility,
    newMapVisibility: updated.mapVisibility,
    summary: `Updated ${existing.destination}${
      existing.destination !== updated.destination ? ` → ${updated.destination}` : ""
    }: ${changeParts.join(" · ") || "Metadata saved"}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, record: updated, nextRecords, auditEntry };
}

export function deleteTricycleFareRecord(params: {
  role: MonitorRole;
  actor: string;
  recordId: string;
  zones: TricycleFareZone[];
  records: TricycleFareRecord[];
  nowMs?: number;
}): TricycleFareMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const existing = params.records.find((r) => r.id === params.recordId);
  if (!existing) {
    return { ok: false, error: "Fare record not found." };
  }
  const zone = params.zones.find((z) => z.id === existing.zoneId);
  const nowMs = params.nowMs ?? Date.now();
  const nextRecords = params.records.filter((r) => r.id !== params.recordId);
  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: existing.zoneId,
    zoneName: zone?.name || existing.zoneId,
    recordId: existing.id,
    action: "DELETE",
    destination: existing.destination,
    previousDestination: existing.destination,
    previousRegularFare: existing.regularFare,
    newRegularFare: null,
    previousDiscountedFare: existing.discountedFare,
    newDiscountedFare: null,
    previousLatitude: existing.latitude,
    newLatitude: null,
    previousLongitude: existing.longitude,
    newLongitude: null,
    previousLocationVerified: existing.locationVerified,
    newLocationVerified: false,
    previousMapVisibility: existing.mapVisibility,
    newMapVisibility: false,
    summary: `Deleted ${existing.destination} (${formatMatrixPeso(existing.regularFare)} / ${formatMatrixPeso(existing.discountedFare)}) from ${zone?.name || existing.zoneId}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, record: existing, nextRecords, auditEntry };
}
