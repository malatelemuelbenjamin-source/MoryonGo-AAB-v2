export interface TricycleFareZone {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  municipality?: string;
  province?: string;
  country?: string;
  discountColumnLabel: string;
  isActive: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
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
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type TricycleFareAuditAction = "CREATE" | "UPDATE" | "DELETE";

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
  >
> & {
  destination: string;
  regularFare: number;
  discountedFare: number;
};

export interface TricycleFareMutationResult<T = TricycleFareRecord> {
  ok: boolean;
  error?: string;
  record?: T;
  nextRecords?: TricycleFareRecord[];
  auditEntry?: TricycleFareAuditEntry;
}
