export type TransportMode = "jeepney" | "tricycle" | "ferry";
export type AllowedOrAllMode = "all" | TransportMode;

export type MainTab = "map" | "routes" | "community" | "saved" | "more";
export type SubScreen =
  | null
  | "fare_guide"
  | "tricycle_fare_matrix"
  | "driver_portal"
  | "live_dashboard"
  | "weather_dashboard"
  | "heat_effects_portal"
  | "offline_maps"
  | "ride_logs"
  | "admin_dashboard"
  | "sani"
  | "report_ride"
  | "report_issue"
  | "info";

export type InfoTopic = "about" | "guidelines" | "privacy" | "support";

export type VerificationStatus =
  | "draft"
  | "pending_verification"
  | "verified"
  | "needs_updating"
  | "rejected"
  | "inactive";

export type PlaceVerificationStatus =
  | "verified"
  | "imported_unverified"
  | "community_submitted"
  | "needs_review"
  | "inactive"
  | "unavailable";

export type MapStyleId = "osm" | "satellite" | "night" | "parchment";

export type BuildingCategory = "business" | "house" | "civic" | "building";
export type BuildingFilter = "all" | "business" | "house" | "civic";

export type RoutePreference = "fastest" | "cheapest" | "fewer_transfers" | "least_walking";
export type GpsBatteryProfile = "high_accuracy" | "balanced" | "battery_saver";
export type AllowedAudience = "private_only" | "authorized_monitors" | "community_live";
export type MonitorRole = "commuter" | "authorized_monitor";

export interface GeoPoint {
  name: string;
  lat: number;
  lng: number;
}

export interface StopData {
  id: string;
  name: string;
  lat: number;
  lng: number;
  barangay?: string;
  municipality?: string;
  kind?: string;
}

export interface RouteData {
  id: string;
  code: string;
  name: string;
  mode: TransportMode;
  origin?: string;
  destination?: string;
  municipality?: string;
  color: string;
  distanceKm: number;
  stopIds: string[];
  coords: [number, number][];
  stopIdx?: Record<string, number>;
  scheduleNote?: string;
  verificationStatus?: VerificationStatus;
  isCustomAdmin?: boolean;
  fareRegular?: number | null;
}

export interface BarangayData {
  id: string;
  name: string;
  municipality: string;
  municipalityCode: string;
  lat?: number;
  lng?: number;
}

export interface MunicipalityData {
  name: string;
  code: string;
  accentHex: string;
  barangays: BarangayData[];
}

export interface WeatherState {
  tempC: number | null;
  condition: string | null;
  humidity: number | null;
  windKmh: number | null;
}

export interface UserPrefs {
  themeMode: "system" | "light" | "dark";
  language: "en" | "fil";
  fareType: "regular" | "discounted";
  textSize: "normal" | "large" | "xlarge";
  highContrast: boolean;
  mapStyle: MapStyleId;
  preferredMode: AllowedOrAllMode;
  routePreference: RoutePreference;
  maxWalkKm: string;
  favoriteMunicipalities: string[];
  recordRecentDestinations: boolean;
  gpsBatteryProfile: GpsBatteryProfile;
}

export interface TripLeg {
  type: "walk" | "ride";
  instructionType: "walk_road" | "public_transit";
  mode?: TransportMode;
  routeId?: string;
  routeCode?: string;
  routeName?: string;
  color?: string;
  fromName: string;
  toName: string;
  km: number;
  min: number;
  fare?: number | null;
  driverLabel?: string | null;
}

export interface TripPlan {
  fromName: string;
  toName: string;
  totalMinutes: number;
  totalDistanceKm: number;
  walkKm: number;
  totalFare: number | null;
  hasUnverifiedFare: boolean;
  transfers: number;
  fareType: "regular" | "discounted";
  primaryMode: TransportMode;
  legs: TripLeg[];
  geometry: [number, number][];
}

export interface TripOption {
  tag: string;
  filTag: string;
  plan: TripPlan;
  reason: string;
}

export interface MultiStopSegment {
  fromName: string;
  toName: string;
  connected: boolean;
  plan: TripPlan | null;
  message: string | null;
}

export interface MultiStopPlan {
  waypoints: GeoPoint[];
  segments: MultiStopSegment[];
  allConnected: boolean;
  totalMinutes: number;
  totalDistanceKm: number;
  totalFare: number | null;
  hasUnverifiedFare: boolean;
}

export interface BilingualNavStep {
  category: "walk_road" | "public_transit";
  badgeEn: string;
  badgeFil: string;
  titleEn: string;
  titleFil: string;
  detailEn: string;
  detailFil: string;
}

export interface DriverProfile {
  driverName: string;
  vehicleType: TransportMode;
  bodyNumber: string;
  plateNumber: string;
  municipality: string;
  routeOrToda: string;
  status: string;
}

export interface FareReport {
  id: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  vehicleType: TransportMode;
  driverBodyNumber: string;
  fareRegular: number;
  note: string;
  authorName: string;
  createdAt: string;
}

export interface PostComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  kind: "route" | "terminal" | "question" | "general";
  title: string;
  body: string;
  authorName: string;
  score: number;
  comments: PostComment[];
  createdAt?: string;
}

export interface SavedPlace {
  id: string;
  label: string;
  name: string;
  lat: number;
  lng: number;
}

export interface SavedTrip {
  id: string;
  title: string;
  from: GeoPoint;
  to: GeoPoint;
  totalMinutes: number;
  observedFare: number | null;
}

export interface RecentDestination {
  id: string;
  name: string;
  municipality: string;
  lat: number;
  lng: number;
  searchCount: number;
  lastUsedAtMs: number;
}

export interface RideReport {
  id: string;
  kind: string;
  bodyNumber: string;
  routeName: string;
  location: string;
  description: string;
  createdAtMs?: number;
}

export interface RouteIssue {
  id: string;
  routeId: string | null;
  routeName: string;
  category: string;
  message: string;
  createdAtMs?: number;
}

export type GpsAccuracyTier =
  | "excellent"
  | "good"
  | "moderate"
  | "weak"
  | "poor"
  | "unavailable";

export type GpsPermissionState =
  | "granted"
  | "denied"
  | "prompt"
  | "unavailable"
  | "unknown";

export type GpsQualityStatus =
  | "accepted"
  | "low_confidence"
  | "stationary_drift"
  | "duplicate"
  | "stale_timestamp"
  | "out_of_order"
  | "jump_rejected"
  | "out_of_bounds"
  | "invalid";

export type GpsTrackingMode = TransportMode | "walking";

export type GpsSpeedSource = "gps" | "calculated" | "unavailable";

export interface RawGpsReading {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  speed: number | null; // meters/second from device when available
  heading: number | null; // degrees 0..360 from device when available
  deviceTimestamp: number; // epoch ms from device GPS clock
  receivedTimestamp: number; // epoch ms when app received reading
  provider: string; // e.g. "gps", "network", "fused", "browser_geolocation"
  isMock?: boolean;
}

export interface DisplayGpsPosition {
  lat: number;
  lng: number;
  smoothed: boolean;
  filterAlpha: number | null;
  basedOnRawTimestamp: number;
}

export interface SpatialAreaContext {
  municipality: string | null;
  barangay: string | null;
  confidence: "polygon_verified" | "near_boundary" | "centroid_nearest" | "unavailable";
  boundaryDistanceMeters: number | null;
  outsideOperatingArea: boolean;
  label: string;
}

export interface LogicalLocationRecord {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null; // km/h when reliable, null if unavailable
  altitude: number | null;
  device_timestamp: number;
  received_timestamp: number;
  session_id: string;
  sequence_number: number;
  quality_status: GpsQualityStatus;
  display_latitude?: number;
  display_longitude?: number;
  provider?: string;
  out_of_operating_area?: boolean;
}

export interface GpsPointSample {
  lat: number;
  lng: number;
  ts: number;
  acc: number | null;
  rawLat?: number;
  rawLng?: number;
  deviceTs?: number;
  speedKmh?: number | null;
  heading?: number | null;
  altitude?: number | null;
  altAcc?: number | null;
  provider?: string;
  seq?: number;
  quality?: GpsQualityStatus;
  gapBefore?: boolean;
  gapSeconds?: number;
  lowConfidence?: boolean;
  outsideArea?: boolean;
}

export interface LiveMeterState {
  sessionId: string;
  tripCode: string;
  status: "idle" | "acquiring" | "tracking" | "paused" | "stale" | "disconnected" | "error";
  mode: TransportMode;
  originLabel: string;
  destinationLabel: string;
  baseFare: number;
  baseKm: number;
  perKmRate: number;
  fareType: "regular" | "discounted";
  distanceMeters: number;
  farePhp: number;
  speedKmh: number | null;
  avgSpeedKmh: number | null;
  speedSource: GpsSpeedSource;
  heading: number | null;
  accuracyM: number | null;
  accuracyTier: GpsAccuracyTier;
  altitudeM: number | null;
  provider: string | null;
  elapsedSec: number;
  points: GpsPointSample[];
  rawPoints: RawGpsReading[];
  rawLocation: RawGpsReading | null;
  displayLocation: DisplayGpsPosition | null;
  qualityStatus: GpsQualityStatus;
  qualityWarning: string | null;
  outsideOperatingArea: boolean;
  areaContext: SpatialAreaContext | null;
  sequenceNumber: number;
  acceptedCount: number;
  rejectedJumpCount: number;
  driftSuppressedCount: number;
  gapCount: number;
  lastDeviceFixMs: number;
  permissionState: GpsPermissionState;
  gpsProviderEnabled: boolean | null;
  batteryLevelPct: number | null;
  lowBatteryMode: boolean;
  shareBeacon: boolean;
  allowedAudience: AllowedAudience;
  recordJourneyPath: boolean;
  retentionDays: number;
  lastFixMs: number;
  startedAtMs: number;
  lastCloudSyncMs: number;
  syncWritesCount: number;
  queuedOfflineUpdates: number;
  error: string | null;
}

export interface UserLiveTelemetry {
  watching: boolean;
  hasRealFix: boolean;
  accuracyM: number | null;
  accuracyTier: GpsAccuracyTier;
  speedKmh: number | null;
  speedSource: GpsSpeedSource;
  heading: number | null;
  altitudeM: number | null;
  provider: string | null;
  distanceMeters: number;
  lastFixMs: number;
  lastDeviceFixMs: number;
  rawLocation: RawGpsReading | null;
  displayLocation: DisplayGpsPosition | null;
  qualityStatus: GpsQualityStatus;
  qualityWarning: string | null;
  outsideOperatingArea: boolean;
  areaContext: SpatialAreaContext | null;
  permissionState: GpsPermissionState;
  gpsProviderEnabled: boolean | null;
  stale: boolean;
  rejectedJumpCount: number;
  driftSuppressedCount: number;
  gapCount: number;
  trail: GpsPointSample[];
  error: string | null;
}

export interface LiveSessionCheckpoint {
  ownerUid?: string | null;
  sessionId: string;
  tripCode: string;
  mode: TransportMode;
  originLabel: string;
  destinationLabel: string;
  baseFare: number;
  baseKm: number;
  perKmRate: number;
  fareType: "regular" | "discounted";
  distanceMeters: number;
  elapsedSec: number;
  shareBeacon: boolean;
  allowedAudience: AllowedAudience;
  recordJourneyPath: boolean;
  retentionDays: number;
  startedAtMs: number;
  lastFixMs: number;
  points: GpsPointSample[];
  sequenceNumber?: number;
  rejectedJumpCount?: number;
  driftSuppressedCount?: number;
  gapCount?: number;
  savedAtMs: number;
}

export interface LiveMonitorSession {
  sessionId: string;
  userId: string;
  displayName: string;
  tripCode: string;
  mode: TransportMode;
  vehicleType: TransportMode;
  municipality: string;
  areaLabel?: string;
  originName: string;
  destinationName: string;
  latitude: number;
  longitude: number;
  rawLatitude?: number;
  rawLongitude?: number;
  accuracy: number | null;
  accuracyTier?: GpsAccuracyTier;
  qualityStatus?: GpsQualityStatus;
  speed: number | null;
  avgSpeed?: number | null;
  speedSource?: GpsSpeedSource;
  heading: number | null;
  altitude?: number | null;
  provider?: string | null;
  sequenceNumber?: number;
  outsideOperatingArea?: boolean;
  gapCount?: number;
  rejectedJumpCount?: number;
  distanceKm: number;
  farePhp: number;
  pointCount: number;
  status: string;
  sharingEnabled: boolean;
  allowedAudience: AllowedAudience;
  startTimeMs: number;
  startedAtMs: number;
  lastUpdatedAtMs: number;
  deviceTimestampMs?: number;
  elapsedSec: number;
  isOwnSession: boolean;
}

export interface RecordedGpsTrip {
  id: string;
  mode: TransportMode;
  originLabel: string;
  destinationLabel: string;
  distanceKm: number;
  farePhp: number;
  fareType: "regular" | "discounted";
  elapsedSec: number;
  points: GpsPointSample[];
  startedAtMs: number;
  endedAtMs: number;
  avgSpeedKmh?: number | null;
  gapCount?: number;
  rejectedJumpCount?: number;
}

export interface TrackingHistoryRecord {
  sessionId: string;
  tripCode: string;
  displayName: string;
  mode: TransportMode;
  vehicleType: TransportMode;
  municipality: string;
  originName: string;
  destinationName: string;
  startTimeMs: number;
  startedAtMs: number;
  endTimeMs: number;
  endedAtMs: number;
  durationSeconds: number;
  distanceKm: number;
  distanceReliable: boolean;
  avgSpeedKmh?: number | null;
  gapCount?: number;
  rejectedJumpCount?: number;
  rawPointCount?: number;
  medianAccuracyM?: number | null;
  farePhp: number;
  pointCount: number;
  sampledPath: GpsPointSample[];
  expiresAtMs: number;
  retentionExpiresAtMs: number;
}

export interface TrackingPrefs {
  allowedAudience: AllowedAudience;
  recordJourneyPath: boolean;
  retentionDays: number;
}

export interface AdminTerminal {
  id: string;
  name: string;
  municipality: string;
  barangay: string;
  mode: TransportMode;
  terminalType: "ferry_port" | "tricycle_toda" | "jeepney_terminal";
  lat: number;
  lng: number;
  operatingHours: string;
  verificationStatus: VerificationStatus;
  isCustomAdmin?: boolean;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actor: string;
  createdAtMs: number;
  actorUid?: string;
}

export interface OsmBuilding {
  id: string;
  name: string;
  hasOfficialName: boolean;
  category: BuildingCategory;
  subType: string;
  polygon: [number, number][];
  centerLat: number;
  centerLng: number;
  heightMeters: number;
  levels: number;
  areaSqM: number;
  roofStyle: "gabled" | "flat";
  address: string;
  tags: Record<string, string>;
  owner?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface MarinduquePlace {
  id: string;
  name: string;
  category: string;
  subCategory: string;
  municipality: string;
  barangay: string;
  address: string;
  lat: number;
  lng: number;
  openingHours?: string;
  contactPhone?: string;
  website?: string;
  verificationStatus: PlaceVerificationStatus;
  source: string;
  lastVerifiedDate: string;
  stopId?: string;
}

export interface PlaceCorrection {
  id: string;
  placeId: string;
  placeName: string;
  municipality: string;
  issueType: string;
  notes: string;
  status: "pending" | "approved" | "rejected";
  createdAtMs: number;
  createdByUid?: string;
}

export interface EnvFeature {
  id: string;
  name: string;
  featureType: string;
  coords: [number, number][];
  isPoint: boolean;
  isPolygon: boolean;
  source: string;
}

export interface MunicipalityBoundary {
  name: string;
  rings: [number, number][][];
}

export interface MapLayerDef {
  id: string;
  group: "geography" | "commuter" | "places";
  categoryKey?: string;
  envType?: string;
  zOrder: number;
  defaultOn: boolean;
  optional: boolean;
  icon: string;
  titleEn: string;
  titleFil: string;
  subEn: string;
  subFil: string;
}

export interface OfflineRegionDef {
  id: string;
  nameEn: string;
  nameFil: string;
  subtitle: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  minZoom: number;
  maxZoom: number;
}

export interface OfflineRegionStatus {
  status: "idle" | "downloading" | "paused" | "downloaded";
  totalTiles: number;
  downloadedTiles: number;
  bytes: number;
  updatedAtMs?: number;
}

export interface OfflineDirectoryMeta {
  syncedAtMs: number;
  routesCount: number;
  stopsCount: number;
  barangaysCount: number;
}

export interface TileHealthState {
  status: "idle" | "loading" | "ready" | "error";
  loaded: number;
  failed: number;
  pending: number;
  style: MapStyleId;
}

export interface SaniMessage {
  id: string;
  fromUser: boolean;
  text: string;
  plan?: TripPlan | null;
  suggestions?: string[];
}

export type SettlementKind =
  | "town"
  | "barangay"
  | "subdivision"
  | "sitio"
  | "purok"
  | "neighborhood";

export interface IslandSettlement {
  id: string;
  name: string;
  kind: SettlementKind;
  municipality: string;
  barangay?: string;
  lat: number;
  lng: number;
  polygon?: [number, number][];
  source: string;
}

export interface MapStreetLabel {
  id: string;
  name: string;
  highway: string;
  coords: [number, number][];
  midLat: number;
  midLng: number;
}

export interface SearchHit {
  kind:
    | "category"
    | "place"
    | "stop"
    | "fare"
    | "municipality"
    | "barangay"
    | "building"
    | "feature"
    | "subdivision"
    | "street"
    | "coordinate"
    | "online"
    | "saved";
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  lat?: number;
  lng?: number;
  categoryKey?: string;
  place?: MarinduquePlace;
  stop?: StopData | null;
  fareRecordId?: string;
  fareZoneId?: string;
  fareZoneName?: string;
  regularFare?: number;
  discountedFare?: number;
  municipality?: string;
  barangay?: string;
  building?: OsmBuilding;
  settlement?: IslandSettlement;
  sourceLabel?: string;
  isVerifiedCoord?: boolean;
  score: number;
}

