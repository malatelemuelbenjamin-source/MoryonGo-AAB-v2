import type {
  GpsAccuracyTier,
  GpsPermissionState,
  GpsPointSample,
  GpsQualityStatus,
  GpsSpeedSource,
  RawGpsReading,
  DisplayGpsPosition,
  SpatialAreaContext
} from "./moryon";

export type SmartRideVehicleType = "jeepney" | "tricycle";
export type SmartRidePassengerType = "regular" | "discounted";
export type SmartRideTricycleTripType = "regular" | "special";

export type SmartRideSessionStatus =
  | "destination_selected"
  | "vehicle_selected"
  | "awaiting_boarding"
  | "waiting_for_movement"
  | "tracking_active"
  | "gps_interrupted"
  | "gps_unavailable"
  | "arrival_candidate"
  | "arrival_unconfirmed"
  | "completed"
  | "manually_ended"
  | "cancelled"
  | "interrupted";

export type SmartRideTerminalStatus =
  | "completed"
  | "manually_ended"
  | "cancelled"
  | "interrupted";

export interface SmartRideDestination {
  id: string;
  name: string;
  municipality: string;
  barangay?: string;
  lat: number;
  lng: number;
  sourceKind:
    | "search"
    | "place"
    | "stop"
    | "barangay"
    | "municipality"
    | "fare_record"
    | "map_pin"
    | "coordinates";
  sourceLabel?: string;
  placeId?: string;
  stopId?: string;
  fareRecordId?: string;
  fareZoneId?: string;
  isBroadArea: boolean;
  adjustedByUser: boolean;
  geofenceRadiusM: number;
  coordinateVerified?: boolean;
  coordinatePrecisionLabel?: string;
}

export type SmartFareRuleStatus = "draft" | "pending_approval" | "approved" | "inactive";
export type SmartFareCalculationType = "distance_based" | "stage_matrix" | "zone_flat";
export type SmartFareRoundingMode =
  | "nearest_peso"
  | "nearest_quarter"
  | "ceil_peso"
  | "exact_centavos";

export interface JeepneyStageFareEntry {
  id: string;
  originStopName: string;
  destinationStopName: string;
  originLat?: number | null;
  originLng?: number | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  regularFare: number;
  discountedFare?: number | null;
}

export interface SmartFareRule {
  id: string;
  version: number;
  title: string;
  vehicleType: SmartRideVehicleType;
  municipality: string; // "All" or one of the 6 Marinduque municipalities
  calculationType: SmartFareCalculationType;
  status: SmartFareRuleStatus;
  effectiveStartDate: string; // YYYY-MM-DD in Asia/Manila
  effectiveEndDate: string | null; // YYYY-MM-DD in Asia/Manila or null
  isActive: boolean;
  routeId?: string | null;
  routeName?: string | null;
  tricycleZoneId?: string | null;
  tricycleTripType?: SmartRideTricycleTripType | "all";
  baseFareRegular: number;
  baseDistanceKm: number;
  additionalPerKmFare: number;
  minimumFareRegular: number;
  distanceRoundingStepKm?: number;
  fareRoundingMode: SmartFareRoundingMode;
  discountEligible: boolean;
  discountPercentage: number; // Standard 20% for Student / Senior / PWD
  nightSurchargeEnabled?: boolean;
  nightStartHourManila?: number; // 21 (9:00 PM)
  nightEndHourManila?: number; // 4 (4:00 AM)
  nightBaseFare?: number | null;
  nightBaseDistanceKm?: number | null;
  nightAdditionalPerKmFare?: number | null;
  specialTripMultiplier?: number | null;
  perExtraPassengerFare?: number | null;
  stages?: JeepneyStageFareEntry[];
  sourceReference: string;
  approvedBy?: string | null;
  approvedAtMs?: number | null;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  notes?: string;
}

export interface FareRuleSnapshot {
  sourceKind: "smart_fare_rule" | "official_tricycle_matrix";
  ruleId: string;
  version: number;
  title: string;
  vehicleType: SmartRideVehicleType;
  municipality: string;
  calculationType: SmartFareCalculationType | "official_zone_matrix";
  effectiveStartDate: string;
  effectiveEndDate: string | null;
  baseFareRegular: number;
  baseDistanceKm: number;
  additionalPerKmFare: number;
  minimumFareRegular: number;
  fareRoundingMode: SmartFareRoundingMode;
  discountEligible: boolean;
  discountPercentage: number;
  nightSurchargeApplied: boolean;
  sourceReference: string;
  approvedBy: string | null;
  approvedAtMs: number | null;
  zoneId?: string | null;
  zoneName?: string | null;
  fareRecordId?: string | null;
  stageId?: string | null;
  stageLabel?: string | null;
  capturedAtMs: number;
}

export interface FareCalculationResult {
  available: boolean;
  isEstimated: boolean;
  finalFarePhp: number | null;
  baseFarePhp: number | null;
  distanceFarePhp: number | null;
  extraPassengerFarePhp: number;
  nightSurchargePhp: number;
  discountAmountPhp: number;
  discountApplied: boolean;
  discountRatePct: number;
  fareBasisLabel: string;
  unavailableReason: string | null;
  ruleSnapshot: FareRuleSnapshot | null;
  calculatedAtMs: number;
  manilaTimestamp: string;
}

export interface FareCalculationAuditEntry {
  id: string;
  sessionId: string;
  tripCode: string;
  vehicleType: SmartRideVehicleType;
  municipality: string;
  originName: string;
  destinationName: string;
  distanceKm: number;
  passengerType: SmartRidePassengerType;
  tricycleTripType?: SmartRideTricycleTripType;
  available: boolean;
  finalFarePhp: number | null;
  unavailableReason: string | null;
  ruleId: string | null;
  ruleVersion: number | null;
  ruleTitle: string | null;
  completionStatus: SmartRideSessionStatus;
  manilaTimestamp: string;
  createdAtMs: number;
}

export interface SmartRideConfigAuditEntry {
  id: string;
  action: "CREATE" | "UPDATE" | "APPROVE" | "ACTIVATE" | "DEACTIVATE" | "DELETE";
  ruleId: string;
  ruleTitle: string;
  vehicleType: SmartRideVehicleType;
  version: number;
  summary: string;
  actor: string;
  manilaTimestamp: string;
  createdAtMs: number;
}

export interface SmartRideArrivalState {
  geofenceRadiusM: number;
  distanceToDestinationM: number | null;
  insideGeofence: boolean;
  consecutiveInsideCount: number;
  enteredGeofenceAtMs: number | null;
  dwellSeconds: number;
  stoppedOrLowSpeed: boolean;
  accuracySufficientForAuto: boolean;
  needsManualConfirmation: boolean;
  manualPromptDismissedAtMs: number | null;
}

export interface SmartRideSession {
  sessionId: string;
  tripCode: string;
  status: SmartRideSessionStatus;
  vehicleType: SmartRideVehicleType;
  passengerType: SmartRidePassengerType;
  tricycleTripType: SmartRideTricycleTripType;
  passengerCount: number;
  selectedRouteId: string | null;
  selectedRouteName: string | null;
  selectedStageId: string | null;
  originLabel: string;
  originLat: number | null;
  originLng: number | null;
  destination: SmartRideDestination;
  estimatedRouteDistanceKm: number;
  startedAtMs: number;
  boardingConfirmedAtMs: number | null;
  movementDetectedAtMs: number | null;
  lastFixMs: number;
  lastDeviceFixMs: number;
  elapsedSec: number;
  distanceMeters: number;
  speedKmh: number | null;
  avgSpeedKmh: number | null;
  speedSource: GpsSpeedSource;
  heading: number | null;
  accuracyM: number | null;
  accuracyTier: GpsAccuracyTier;
  qualityStatus: GpsQualityStatus;
  qualityWarning: string | null;
  outsideOperatingArea: boolean;
  areaContext: SpatialAreaContext | null;
  permissionState: GpsPermissionState;
  gpsProviderEnabled: boolean | null;
  rawLocation: RawGpsReading | null;
  displayLocation: DisplayGpsPosition | null;
  points: GpsPointSample[];
  sequenceNumber: number;
  acceptedCount: number;
  rejectedJumpCount: number;
  driftSuppressedCount: number;
  gapCount: number;
  movementConfirmed: boolean;
  movementDistanceM: number;
  frozenRuleSnapshot: FareRuleSnapshot | null;
  estimatedFareResult: FareCalculationResult;
  finalFareResult: FareCalculationResult | null;
  arrival: SmartRideArrivalState;
  finalizedAtMs: number | null;
  completionStatus: SmartRideTerminalStatus | null;
  completionReason: string | null;
  error: string | null;
}

export interface SmartRideHistoryRecord {
  id: string;
  sessionId: string;
  tripCode: string;
  createdAtMs: number;
  startedAtMs: number;
  endedAtMs: number;
  manilaTimestamp: string;
  vehicleType: SmartRideVehicleType;
  passengerType: SmartRidePassengerType;
  tricycleTripType: SmartRideTricycleTripType;
  passengerCount: number;
  selectedRouteId?: string | null;
  selectedRouteName?: string | null;
  originName: string;
  originLat: number | null;
  originLng: number | null;
  destinationName: string;
  destinationMunicipality: string;
  destinationLat: number;
  destinationLng: number;
  distanceKm: number;
  durationSec: number;
  avgSpeedKmh: number | null;
  gapCount: number;
  rejectedJumpCount: number;
  pointCount: number;
  sampledPath: GpsPointSample[];
  fareCalculation: FareCalculationResult;
  completionStatus: SmartRideTerminalStatus;
  completionReason: string;
}

export interface SmartRideCheckpoint {
  session: SmartRideSession;
  savedAtMs: number;
  ownerUid?: string | null;
}
