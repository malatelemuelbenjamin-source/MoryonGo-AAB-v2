import type { GpsPointSample, TransportMode } from "./moryon";
import type { SmartRideTricycleTripType } from "./smartRide";

export type RideLogSource =
  | "smart_ride"
  | "gps_meter"
  | "trip_planner"
  | "fare_calculator"
  | "manual";

export type RideLogFareStatus =
  | "approved_final"
  | "approved_estimate"
  | "meter_rate"
  | "planned_estimate"
  | "user_paid"
  | "unavailable";

export interface RideLogEntry {
  id: string;
  source: RideLogSource;
  sourceRecordId?: string | null;
  tripCode?: string | null;
  startedAtMs: number;
  endedAtMs: number;
  manilaTimestamp: string;
  vehicleType: TransportMode;
  passengerType: "regular" | "discounted";
  tricycleTripType?: SmartRideTricycleTripType;
  passengerCount?: number;
  originName: string;
  originLat?: number | null;
  originLng?: number | null;
  destinationName: string;
  destinationMunicipality: string;
  destinationLat?: number | null;
  destinationLng?: number | null;
  routeId?: string | null;
  routeCode?: string | null;
  routeName?: string | null;
  legsSummary?: string[];
  distanceKm: number;
  durationSec: number;
  avgSpeedKmh?: number | null;
  farePhp: number | null;
  fareStatus: RideLogFareStatus;
  fareBasisLabel?: string | null;
  baseFarePhp?: number | null;
  distanceFarePhp?: number | null;
  nightSurchargePhp?: number;
  extraPassengerFarePhp?: number;
  discountAmountPhp?: number;
  discountApplied?: boolean;
  ruleTitle?: string | null;
  ruleVersion?: number | null;
  sourceReference?: string | null;
  completionStatus?: string | null;
  notes?: string;
  sampledPath: GpsPointSample[];
}

export interface RideLogInput {
  id?: string;
  source?: RideLogSource;
  sourceRecordId?: string | null;
  tripCode?: string | null;
  startedAtMs?: number;
  endedAtMs?: number;
  vehicleType: TransportMode;
  passengerType?: "regular" | "discounted";
  tricycleTripType?: SmartRideTricycleTripType;
  passengerCount?: number;
  originName: string;
  originLat?: number | null;
  originLng?: number | null;
  destinationName: string;
  destinationMunicipality?: string;
  destinationLat?: number | null;
  destinationLng?: number | null;
  routeId?: string | null;
  routeCode?: string | null;
  routeName?: string | null;
  legsSummary?: string[];
  distanceKm: number;
  durationSec?: number;
  avgSpeedKmh?: number | null;
  farePhp: number | null;
  fareStatus?: RideLogFareStatus;
  fareBasisLabel?: string | null;
  baseFarePhp?: number | null;
  distanceFarePhp?: number | null;
  nightSurchargePhp?: number;
  extraPassengerFarePhp?: number;
  discountAmountPhp?: number;
  discountApplied?: boolean;
  ruleTitle?: string | null;
  ruleVersion?: number | null;
  sourceReference?: string | null;
  completionStatus?: string | null;
  notes?: string;
  sampledPath?: GpsPointSample[];
}

export interface RideLogFilter {
  mode?: "all" | TransportMode;
  source?: "all" | RideLogSource;
  query?: string;
  sortBy?: "newest" | "oldest" | "highest_fare" | "longest_distance";
}

export interface RideLogStats {
  totalRides: number;
  totalDistanceKm: number;
  totalFarePhp: number;
  totalDurationSec: number;
  averageFarePhp: number | null;
  byMode: Record<TransportMode, number>;
}
