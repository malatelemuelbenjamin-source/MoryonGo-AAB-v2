export interface TricycleFareZoneOrigin {
  name: string;
  latitude: number;
  longitude: number;
  coordinateSource?: string | null;
}

export interface TricycleZoneNightTripNotice {
  title: string;
  operatingPeriod: string;
  baseDistanceKm: number;
  baseDistanceLabel: string;
  baseFare: number;
  additionalPerKmFare: number;
  additionalLabel: string;
  note?: string | null;
}

export interface TricycleFareZone {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  municipality?: string;
  province?: string;
  country?: string;
  discountColumnLabel: string;
  origin?: TricycleFareZoneOrigin | null;
  nightTripNotice?: TricycleZoneNightTripNotice | null;
  passengerCapacityNotice?: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TricycleFareSublocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  coordinateSource?: string | null;
}

export interface TricycleFareRecord {
  id: string;
  zoneId: string;
  destination: string;
  regularFare: number;
  discountedFare: number;
  latitude: number | null;
  longitude: number | null;
  locationVerified: boolean;
  mapVisibility: boolean;
  coordinateSource?: string | null;
  aliases?: string[];
  sublocations?: TricycleFareSublocation[];
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type TricycleFareAuditAction = "CREATE" | "UPDATE" | "DELETE" | "ZONE_UPDATE";

export interface TricycleFareAuditEntry {
  id: string;
  zoneId: string;
  zoneName: string;
  recordId: string;
  action: TricycleFareAuditAction;
  destination: string;
  previousDestination?: string | null;
  previousRegularFare?: number | null;
  newRegularFare?: number | null;
  previousDiscountedFare?: number | null;
  newDiscountedFare?: number | null;
  previousLatitude?: number | null;
  newLatitude?: number | null;
  previousLongitude?: number | null;
  newLongitude?: number | null;
  previousLocationVerified?: boolean;
  newLocationVerified?: boolean;
  previousMapVisibility?: boolean;
  newMapVisibility?: boolean;
  summary: string;
  actor: string;
  createdAtMs: number;
}

export interface TricycleFareRecordInput {
  zoneId: string;
  destination: string;
  regularFare: number;
  discountedFare: number;
  latitude?: number | null;
  longitude?: number | null;
  locationVerified?: boolean;
  mapVisibility?: boolean;
  coordinateSource?: string | null;
  aliases?: string[];
  sublocations?: TricycleFareSublocation[];
}

export type TricycleFareRecordPatch = Partial<
  Pick<
    TricycleFareRecordInput,
    | "destination"
    | "regularFare"
    | "discountedFare"
    | "latitude"
    | "longitude"
    | "locationVerified"
    | "mapVisibility"
    | "coordinateSource"
    | "aliases"
    | "sublocations"
  >
> & {
  destination: string;
  regularFare: number;
  discountedFare: number;
};

export interface TricycleFareZonePatch {
  isActive?: boolean;
  subtitle?: string;
  origin?: TricycleFareZoneOrigin | null;
  nightTripNotice?: TricycleZoneNightTripNotice | null;
  passengerCapacityNotice?: string | null;
}

export interface TricycleFareMutationResult<T = TricycleFareRecord> {
  ok: boolean;
  error?: string;
  record?: T;
  nextRecords?: TricycleFareRecord[];
  auditEntry?: TricycleFareAuditEntry;
}

export interface TricycleFareZoneMutationResult {
  ok: boolean;
  error?: string;
  zone?: TricycleFareZone;
  nextZones?: TricycleFareZone[];
  auditEntry?: TricycleFareAuditEntry;
}
