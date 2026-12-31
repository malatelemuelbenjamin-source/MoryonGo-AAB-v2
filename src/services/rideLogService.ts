import { STORAGE_KEYS, isAllowedMode } from "../constants/marinduque";
import type {
  GpsPointSample,
  RecordedGpsTrip,
  RouteData,
  TransportMode,
  TripPlan
} from "../types/moryon";
import type {
  RideLogEntry,
  RideLogFareStatus,
  RideLogFilter,
  RideLogInput,
  RideLogSource,
  RideLogStats
} from "../types/rideLog";
import type { SmartRideHistoryRecord } from "../types/smartRide";
import { nearestMunicipalityName } from "../utils/geoMath";
import { thinJourneyPointsPreservingGaps } from "../utils/gpsEngine";
import { readJson, writeJson } from "../utils/storage";
import { formatManilaTimestamp } from "./smartFareEngine";

export const MAX_RIDE_LOGS = 300;
const MAX_PATH_POINTS_PER_LOG = 160;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function normalizePath(pts: GpsPointSample[] | undefined | null): GpsPointSample[] {
  if (!Array.isArray(pts) || pts.length === 0) return [];
  const valid = pts.filter(
    (p) =>
      p &&
      typeof p.lat === "number" &&
      typeof p.lng === "number" &&
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lng)
  );
  if (valid.length <= MAX_PATH_POINTS_PER_LOG) return valid;
  return thinJourneyPointsPreservingGaps(valid, MAX_PATH_POINTS_PER_LOG);
}

export function sanitizeRideLogEntry(raw: unknown): RideLogEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<RideLogEntry>;
  if (typeof r.id !== "string" || !r.id.trim()) return null;
  const originName = typeof r.originName === "string" ? r.originName.trim() : "";
  const destinationName = typeof r.destinationName === "string" ? r.destinationName.trim() : "";
  if (!originName || !destinationName) return null;

  const vehicleType: TransportMode = isAllowedMode(r.vehicleType) ? r.vehicleType : "jeepney";
  const endedAtMs =
    typeof r.endedAtMs === "number" && Number.isFinite(r.endedAtMs) && r.endedAtMs > 0
      ? r.endedAtMs
      : Date.now();
  const startedAtMs =
    typeof r.startedAtMs === "number" && Number.isFinite(r.startedAtMs) && r.startedAtMs > 0
      ? Math.min(r.startedAtMs, endedAtMs)
      : endedAtMs;
  const distanceKm =
    typeof r.distanceKm === "number" && Number.isFinite(r.distanceKm) && r.distanceKm >= 0
      ? round3(r.distanceKm)
      : 0;
  const durationSec =
    typeof r.durationSec === "number" && Number.isFinite(r.durationSec) && r.durationSec >= 0
      ? Math.round(r.durationSec)
      : Math.max(0, Math.round((endedAtMs - startedAtMs) / 1000));
  const farePhp =
    typeof r.farePhp === "number" && Number.isFinite(r.farePhp) && r.farePhp >= 0
      ? round2(r.farePhp)
      : null;

  const validSources: RideLogSource[] = [
    "smart_ride",
    "gps_meter",
    "trip_planner",
    "fare_calculator",
    "manual"
  ];
  const source: RideLogSource =
    r.source && validSources.includes(r.source) ? r.source : "manual";

  const validFareStatuses: RideLogFareStatus[] = [
    "approved_final",
    "approved_estimate",
    "meter_rate",
    "planned_estimate",
    "user_paid",
    "unavailable"
  ];
  const fareStatus: RideLogFareStatus =
    r.fareStatus && validFareStatuses.includes(r.fareStatus)
      ? r.fareStatus
      : farePhp !== null
        ? "user_paid"
        : "unavailable";

  return {
    id: r.id.trim(),
    source,
    sourceRecordId: typeof r.sourceRecordId === "string" ? r.sourceRecordId : null,
    tripCode: typeof r.tripCode === "string" ? r.tripCode : null,
    startedAtMs,
    endedAtMs,
    manilaTimestamp:
      typeof r.manilaTimestamp === "string" && r.manilaTimestamp.trim()
        ? r.manilaTimestamp
        : formatManilaTimestamp(endedAtMs),
    vehicleType,
    passengerType: r.passengerType === "discounted" ? "discounted" : "regular",
    tricycleTripType:
      r.tricycleTripType === "special" || r.tricycleTripType === "regular"
        ? r.tricycleTripType
        : undefined,
    passengerCount:
      typeof r.passengerCount === "number" && Number.isFinite(r.passengerCount)
        ? Math.max(1, Math.min(8, Math.round(r.passengerCount)))
        : undefined,
    originName,
    originLat: typeof r.originLat === "number" && Number.isFinite(r.originLat) ? r.originLat : null,
    originLng: typeof r.originLng === "number" && Number.isFinite(r.originLng) ? r.originLng : null,
    destinationName,
    destinationMunicipality:
      typeof r.destinationMunicipality === "string" && r.destinationMunicipality.trim()
        ? r.destinationMunicipality.trim()
        : "Boac",
    destinationLat:
      typeof r.destinationLat === "number" && Number.isFinite(r.destinationLat)
        ? r.destinationLat
        : null,
    destinationLng:
      typeof r.destinationLng === "number" && Number.isFinite(r.destinationLng)
        ? r.destinationLng
        : null,
    routeId: typeof r.routeId === "string" ? r.routeId : null,
    routeCode: typeof r.routeCode === "string" ? r.routeCode : null,
    routeName: typeof r.routeName === "string" ? r.routeName : null,
    legsSummary: Array.isArray(r.legsSummary)
      ? r.legsSummary.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : undefined,
    distanceKm,
    durationSec,
    avgSpeedKmh:
      typeof r.avgSpeedKmh === "number" && Number.isFinite(r.avgSpeedKmh)
        ? round2(r.avgSpeedKmh)
        : null,
    farePhp,
    fareStatus,
    fareBasisLabel: typeof r.fareBasisLabel === "string" ? r.fareBasisLabel : null,
    baseFarePhp:
      typeof r.baseFarePhp === "number" && Number.isFinite(r.baseFarePhp)
        ? round2(r.baseFarePhp)
        : null,
    distanceFarePhp:
      typeof r.distanceFarePhp === "number" && Number.isFinite(r.distanceFarePhp)
        ? round2(r.distanceFarePhp)
        : null,
    nightSurchargePhp:
      typeof r.nightSurchargePhp === "number" && Number.isFinite(r.nightSurchargePhp)
        ? round2(r.nightSurchargePhp)
        : 0,
    extraPassengerFarePhp:
      typeof r.extraPassengerFarePhp === "number" && Number.isFinite(r.extraPassengerFarePhp)
        ? round2(r.extraPassengerFarePhp)
        : 0,
    discountAmountPhp:
      typeof r.discountAmountPhp === "number" && Number.isFinite(r.discountAmountPhp)
        ? round2(r.discountAmountPhp)
        : 0,
    discountApplied: Boolean(r.discountApplied),
    ruleTitle: typeof r.ruleTitle === "string" ? r.ruleTitle : null,
    ruleVersion:
      typeof r.ruleVersion === "number" && Number.isFinite(r.ruleVersion) ? r.ruleVersion : null,
    sourceReference: typeof r.sourceReference === "string" ? r.sourceReference : null,
    completionStatus: typeof r.completionStatus === "string" ? r.completionStatus : null,
    notes: typeof r.notes === "string" ? r.notes.trim() : undefined,
    sampledPath: normalizePath(r.sampledPath)
  };
}

export function sortRideLogsNewest(logs: RideLogEntry[]): RideLogEntry[] {
  return [...logs].sort((a, b) => b.endedAtMs - a.endedAtMs);
}

export function readRideLogsFromStorage(storageKey: string = STORAGE_KEYS.rideLogs): RideLogEntry[] {
  const raw = readJson<unknown[]>(storageKey, []);
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const cleaned: RideLogEntry[] = [];
  for (const item of raw) {
    const entry = sanitizeRideLogEntry(item);
    if (!entry || seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    cleaned.push(entry);
  }
  return sortRideLogsNewest(cleaned).slice(0, MAX_RIDE_LOGS);
}

export function writeRideLogsToStorage(
  logs: RideLogEntry[],
  storageKey: string = STORAGE_KEYS.rideLogs
): RideLogEntry[] {
  const trimmed = sortRideLogsNewest(logs)
    .slice(0, MAX_RIDE_LOGS)
    .map((entry) => ({
      ...entry,
      sampledPath: normalizePath(entry.sampledPath)
    }));
  writeJson(storageKey, trimmed);
  return trimmed;
}

export function buildRideLogFromInput(input: RideLogInput): RideLogEntry {
  const nowMs = Date.now();
  const endedAtMs =
    typeof input.endedAtMs === "number" && Number.isFinite(input.endedAtMs) && input.endedAtMs > 0
      ? input.endedAtMs
      : nowMs;
  const startedAtMs =
    typeof input.startedAtMs === "number" && Number.isFinite(input.startedAtMs) && input.startedAtMs > 0
      ? Math.min(input.startedAtMs, endedAtMs)
      : endedAtMs - Math.max(0, Math.round(input.durationSec ?? 0)) * 1000;
  const durationSec =
    typeof input.durationSec === "number" && Number.isFinite(input.durationSec) && input.durationSec >= 0
      ? Math.round(input.durationSec)
      : Math.max(0, Math.round((endedAtMs - startedAtMs) / 1000));
  const farePhp =
    typeof input.farePhp === "number" && Number.isFinite(input.farePhp) && input.farePhp >= 0
      ? round2(input.farePhp)
      : null;
  const muni =
    (input.destinationMunicipality || "").trim() ||
    (typeof input.destinationLat === "number" && typeof input.destinationLng === "number"
      ? nearestMunicipalityName(input.destinationLat, input.destinationLng)
      : "Boac");

  const customId =
    typeof input.id === "string" && input.id.trim().length > 0 ? input.id.trim() : null;

  return {
    id: customId ?? `rlog_${endedAtMs}_${Math.random().toString(36).slice(2, 6)}`,
    source: input.source || "manual",
    sourceRecordId: input.sourceRecordId ?? null,
    tripCode: input.tripCode ?? `RL-${String(endedAtMs).slice(-4)}`,
    startedAtMs,
    endedAtMs,
    manilaTimestamp: formatManilaTimestamp(endedAtMs),
    vehicleType: isAllowedMode(input.vehicleType) ? input.vehicleType : "jeepney",
    passengerType: input.passengerType === "discounted" ? "discounted" : "regular",
    tricycleTripType: input.tricycleTripType,
    passengerCount: input.passengerCount,
    originName: (input.originName || "Current GPS").trim(),
    originLat: input.originLat ?? null,
    originLng: input.originLng ?? null,
    destinationName: (input.destinationName || "Marinduque Destination").trim(),
    destinationMunicipality: muni,
    destinationLat: input.destinationLat ?? null,
    destinationLng: input.destinationLng ?? null,
    routeId: input.routeId ?? null,
    routeCode: input.routeCode ?? null,
    routeName: input.routeName ?? null,
    legsSummary: input.legsSummary,
    distanceKm: Math.max(0, round3(Number(input.distanceKm) || 0)),
    durationSec,
    avgSpeedKmh:
      typeof input.avgSpeedKmh === "number" && Number.isFinite(input.avgSpeedKmh)
        ? round2(input.avgSpeedKmh)
        : null,
    farePhp,
    fareStatus:
      input.fareStatus || (farePhp !== null ? "user_paid" : "unavailable"),
    fareBasisLabel: input.fareBasisLabel ?? null,
    baseFarePhp: input.baseFarePhp ?? null,
    distanceFarePhp: input.distanceFarePhp ?? null,
    nightSurchargePhp: input.nightSurchargePhp ?? 0,
    extraPassengerFarePhp: input.extraPassengerFarePhp ?? 0,
    discountAmountPhp: input.discountAmountPhp ?? 0,
    discountApplied: Boolean(input.discountApplied),
    ruleTitle: input.ruleTitle ?? null,
    ruleVersion: input.ruleVersion ?? null,
    sourceReference: input.sourceReference ?? null,
    completionStatus: input.completionStatus ?? "logged",
    notes: input.notes?.trim() || undefined,
    sampledPath: normalizePath(input.sampledPath)
  };
}

export function buildRideLogFromSmartRide(
  record: SmartRideHistoryRecord,
  routes: RouteData[] = []
): RideLogEntry {
  const fare = record.fareCalculation;
  const matchedRoute = record.selectedRouteId
    ? routes.find((r) => r.id === record.selectedRouteId) || null
    : null;
  const farePhp =
    fare.available && fare.finalFarePhp !== null ? round2(fare.finalFarePhp) : null;

  return {
    id: `rlog_sr_${record.id}`,
    source: "smart_ride",
    sourceRecordId: record.id,
    tripCode: record.tripCode,
    startedAtMs: record.startedAtMs,
    endedAtMs: record.endedAtMs,
    manilaTimestamp: record.manilaTimestamp || formatManilaTimestamp(record.endedAtMs),
    vehicleType: record.vehicleType,
    passengerType: record.passengerType,
    tricycleTripType: record.tricycleTripType,
    passengerCount: record.passengerCount,
    originName: record.originName,
    originLat: record.originLat,
    originLng: record.originLng,
    destinationName: record.destinationName,
    destinationMunicipality: record.destinationMunicipality || "Boac",
    destinationLat: record.destinationLat,
    destinationLng: record.destinationLng,
    routeId: record.selectedRouteId ?? matchedRoute?.id ?? null,
    routeCode: matchedRoute?.code ?? null,
    routeName:
      record.selectedRouteName ||
      matchedRoute?.name ||
      fare.ruleSnapshot?.zoneName ||
      `${record.originName} → ${record.destinationName}`,
    distanceKm: round3(record.distanceKm),
    durationSec: Math.max(0, Math.round(record.durationSec)),
    avgSpeedKmh: record.avgSpeedKmh ?? null,
    farePhp,
    fareStatus: farePhp !== null ? "approved_final" : "unavailable",
    fareBasisLabel: fare.fareBasisLabel || null,
    baseFarePhp: fare.baseFarePhp,
    distanceFarePhp: fare.distanceFarePhp,
    nightSurchargePhp: fare.nightSurchargePhp,
    extraPassengerFarePhp: fare.extraPassengerFarePhp,
    discountAmountPhp: fare.discountAmountPhp,
    discountApplied: fare.discountApplied,
    ruleTitle: fare.ruleSnapshot?.title ?? null,
    ruleVersion: fare.ruleSnapshot?.version ?? null,
    sourceReference: fare.ruleSnapshot?.sourceReference ?? null,
    completionStatus: record.completionStatus,
    notes: record.completionReason,
    sampledPath: normalizePath(record.sampledPath)
  };
}

export function buildRideLogFromRecordedGpsTrip(trip: RecordedGpsTrip): RideLogEntry {
  const firstPt = trip.points[0];
  const lastPt = trip.points[trip.points.length - 1];
  const muni = lastPt
    ? nearestMunicipalityName(lastPt.lat, lastPt.lng)
    : firstPt
      ? nearestMunicipalityName(firstPt.lat, firstPt.lng)
      : "Boac";

  return {
    id: `rlog_gps_${trip.id}`,
    source: "gps_meter",
    sourceRecordId: trip.id,
    tripCode: `GPS-${String(trip.endedAtMs).slice(-4)}`,
    startedAtMs: trip.startedAtMs,
    endedAtMs: trip.endedAtMs,
    manilaTimestamp: formatManilaTimestamp(trip.endedAtMs),
    vehicleType: isAllowedMode(trip.mode) ? trip.mode : "jeepney",
    passengerType: trip.fareType === "discounted" ? "discounted" : "regular",
    originName: trip.originLabel || "Recorded GPS Start",
    originLat: firstPt?.lat ?? null,
    originLng: firstPt?.lng ?? null,
    destinationName: trip.destinationLabel || "Recorded GPS End",
    destinationMunicipality: muni,
    destinationLat: lastPt?.lat ?? null,
    destinationLng: lastPt?.lng ?? null,
    routeName: `${trip.originLabel} → ${trip.destinationLabel}`,
    distanceKm: round3(trip.distanceKm),
    durationSec: Math.max(0, Math.round(trip.elapsedSec)),
    avgSpeedKmh: trip.avgSpeedKmh ?? null,
    farePhp:
      typeof trip.farePhp === "number" && Number.isFinite(trip.farePhp)
        ? round2(trip.farePhp)
        : null,
    fareStatus: typeof trip.farePhp === "number" ? "meter_rate" : "unavailable",
    fareBasisLabel: "Live GPS Fare Meter",
    completionStatus: "completed",
    sampledPath: normalizePath(trip.points)
  };
}

export function buildRideLogFromTripPlan(
  plan: TripPlan,
  routes: RouteData[] = [],
  opts: { notes?: string; farePaidPhp?: number | null; nowMs?: number } = {}
): RideLogEntry {
  const nowMs = opts.nowMs ?? Date.now();
  const rideLegs = plan.legs.filter((l) => l.type === "ride");
  const primaryLeg = rideLegs[0] || null;
  const matchedRoute = primaryLeg?.routeId
    ? routes.find((r) => r.id === primaryLeg.routeId) || null
    : null;
  const lastCoord =
    plan.geometry.length > 0 ? plan.geometry[plan.geometry.length - 1] : null;
  const firstCoord = plan.geometry.length > 0 ? plan.geometry[0] : null;
  const muni = lastCoord
    ? nearestMunicipalityName(lastCoord[1], lastCoord[0])
    : "Boac";

  const hasCustomPaid =
    typeof opts.farePaidPhp === "number" &&
    Number.isFinite(opts.farePaidPhp) &&
    opts.farePaidPhp >= 0;
  const farePhp = hasCustomPaid
    ? round2(opts.farePaidPhp!)
    : !plan.hasUnverifiedFare && typeof plan.totalFare === "number"
      ? round2(plan.totalFare)
      : null;

  const legsSummary = plan.legs.map((l) =>
    l.type === "walk"
      ? `Walk ${l.km.toFixed(1)} km (${Math.round(l.min)} min)`
      : `${(l.mode || "jeepney").toUpperCase()} ${l.routeCode ? `(${l.routeCode}) ` : ""}${l.fromName} → ${l.toName}`
  );

  const routeNames = rideLegs
    .map((l) => l.routeName || l.routeCode)
    .filter((x): x is string => Boolean(x));

  return buildRideLogInputFromPlan({
    nowMs,
    plan,
    primaryLegRouteId: primaryLeg?.routeId ?? matchedRoute?.id ?? null,
    primaryLegRouteCode: primaryLeg?.routeCode ?? matchedRoute?.code ?? null,
    routeName:
      routeNames.length > 0
        ? Array.from(new Set(routeNames)).join(" → ")
        : `${plan.fromName} → ${plan.toName}`,
    legsSummary,
    firstCoord,
    lastCoord,
    muni,
    farePhp,
    fareStatus: hasCustomPaid
      ? "user_paid"
      : farePhp !== null
        ? "planned_estimate"
        : "unavailable",
    notes: opts.notes
  });
}

function buildRideLogInputFromPlan(p: {
  nowMs: number;
  plan: TripPlan;
  primaryLegRouteId: string | null;
  primaryLegRouteCode: string | null;
  routeName: string;
  legsSummary: string[];
  firstCoord: [number, number] | null;
  lastCoord: [number, number] | null;
  muni: string;
  farePhp: number | null;
  fareStatus: RideLogFareStatus;
  notes?: string;
}): RideLogEntry {
  return buildRideLogFromInput({
    source: "trip_planner",
    startedAtMs: p.nowMs - Math.max(60, Math.round(p.plan.totalMinutes * 60)) * 1000,
    endedAtMs: p.nowMs,
    vehicleType: p.plan.primaryMode,
    passengerType: p.plan.fareType,
    originName: p.plan.fromName,
    originLat: p.firstCoord ? p.firstCoord[1] : null,
    originLng: p.firstCoord ? p.firstCoord[0] : null,
    destinationName: p.plan.toName,
    destinationMunicipality: p.muni,
    destinationLat: p.lastCoord ? p.lastCoord[1] : null,
    destinationLng: p.lastCoord ? p.lastCoord[0] : null,
    routeId: p.primaryLegRouteId,
    routeCode: p.primaryLegRouteCode,
    routeName: p.routeName,
    legsSummary: p.legsSummary,
    distanceKm: p.plan.totalDistanceKm,
    durationSec: Math.round(p.plan.totalMinutes * 60),
    farePhp: p.farePhp,
    fareStatus: p.fareStatus,
    fareBasisLabel:
      p.fareStatus === "user_paid"
        ? "Paid on arrival"
        : p.farePhp !== null
          ? "Trip planner verified fare"
          : "Fare unlisted",
    completionStatus: "completed",
    notes: p.notes
  });
}

export function mergeAndSyncLegacyRideLogs(
  existingLogs: RideLogEntry[],
  smartRides: SmartRideHistoryRecord[],
  gpsTrips: RecordedGpsTrip[],
  routes: RouteData[] = []
): { logs: RideLogEntry[]; changed: boolean } {
  const existingIds = new Set(existingLogs.map((l) => l.id));
  const existingSourceIds = new Set(
    existingLogs.map((l) => l.sourceRecordId).filter((x): x is string => Boolean(x))
  );

  const additions: RideLogEntry[] = [];

  for (const sr of smartRides) {
    if (!sr || sr.completionStatus === "cancelled") continue;
    const candidateId = `rlog_sr_${sr.id}`;
    if (existingIds.has(candidateId) || existingSourceIds.has(sr.id)) continue;
    additions.push(buildRideLogFromSmartRide(sr, routes));
    existingIds.add(candidateId);
    existingSourceIds.add(sr.id);
  }

  for (const gt of gpsTrips) {
    if (!gt) continue;
    const candidateId = `rlog_gps_${gt.id}`;
    if (existingIds.has(candidateId) || existingSourceIds.has(gt.id)) continue;
    additions.push(buildRideLogFromRecordedGpsTrip(gt));
    existingIds.add(candidateId);
    existingSourceIds.add(gt.id);
  }

  if (additions.length === 0) {
    return { logs: existingLogs, changed: false };
  }

  return {
    logs: sortRideLogsNewest([...additions, ...existingLogs]).slice(0, MAX_RIDE_LOGS),
    changed: true
  };
}

export function filterAndSortRideLogs(
  logs: RideLogEntry[],
  filter: RideLogFilter = {}
): RideLogEntry[] {
  const mode = filter.mode || "all";
  const source = filter.source || "all";
  const q = (filter.query || "").trim().toLowerCase();
  const sortBy = filter.sortBy || "newest";

  const filtered = logs.filter((entry) => {
    if (mode !== "all" && entry.vehicleType !== mode) return false;
    if (source !== "all" && entry.source !== source) return false;
    if (q) {
      const hay = [
        entry.originName,
        entry.destinationName,
        entry.destinationMunicipality,
        entry.routeName || "",
        entry.routeCode || "",
        entry.tripCode || "",
        entry.notes || ""
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  if (sortBy === "oldest") {
    sorted.sort((a, b) => a.endedAtMs - b.endedAtMs);
  } else if (sortBy === "highest_fare") {
    sorted.sort((a, b) => (b.farePhp ?? -1) - (a.farePhp ?? -1) || b.endedAtMs - a.endedAtMs);
  } else if (sortBy === "longest_distance") {
    sorted.sort((a, b) => b.distanceKm - a.distanceKm || b.endedAtMs - a.endedAtMs);
  } else {
    sorted.sort((a, b) => b.endedAtMs - a.endedAtMs);
  }
  return sorted;
}

export function computeRideLogStats(logs: RideLogEntry[]): RideLogStats {
  const byMode: Record<TransportMode, number> = {
    jeepney: 0,
    tricycle: 0,
    ferry: 0
  };
  let totalDistanceKm = 0;
  let totalFarePhp = 0;
  let fareCount = 0;
  let totalDurationSec = 0;

  for (const log of logs) {
    byMode[log.vehicleType] = (byMode[log.vehicleType] || 0) + 1;
    totalDistanceKm += Number(log.distanceKm) || 0;
    totalDurationSec += Number(log.durationSec) || 0;
    if (typeof log.farePhp === "number" && Number.isFinite(log.farePhp)) {
      totalFarePhp += log.farePhp;
      fareCount += 1;
    }
  }

  return {
    totalRides: logs.length,
    totalDistanceKm: round2(totalDistanceKm),
    totalFarePhp: round2(totalFarePhp),
    totalDurationSec,
    averageFarePhp: fareCount > 0 ? round2(totalFarePhp / fareCount) : null,
    byMode
  };
}

export function rideLogSourceLabel(source: RideLogSource): string {
  switch (source) {
    case "smart_ride":
      return "Smart Ride GPS";
    case "gps_meter":
      return "GPS Meter";
    case "trip_planner":
      return "Planned Trip";
    case "fare_calculator":
      return "Fare Calculator";
    case "manual":
      return "Manual Log";
  }
}

export function rideLogFareStatusLabel(status: RideLogFareStatus): string {
  switch (status) {
    case "approved_final":
      return "Approved Fare";
    case "approved_estimate":
      return "Approved Estimate";
    case "meter_rate":
      return "Meter Rate";
    case "planned_estimate":
      return "Route Fare";
    case "user_paid":
      return "Paid Fare";
    case "unavailable":
      return "Fare Unavailable";
  }
}

export function formatRideLogsCsv(logs: RideLogEntry[]): string {
  const esc = (v: unknown) => {
    const s = String(v ?? "").replace(/"/g, '""');
    return `"${s}"`;
  };
  const header = [
    "Timestamp (PHT)",
    "Trip Code",
    "Source",
    "Mode",
    "Origin",
    "Destination",
    "Municipality",
    "Route Code",
    "Route Taken",
    "Distance (km)",
    "Duration (sec)",
    "Passenger Type",
    "Fare (PHP)",
    "Fare Status",
    "Notes"
  ].join(",");

  const rows = logs.map((l) =>
    [
      esc(l.manilaTimestamp),
      esc(l.tripCode || ""),
      esc(rideLogSourceLabel(l.source)),
      esc(l.vehicleType),
      esc(l.originName),
      esc(l.destinationName),
      esc(l.destinationMunicipality),
      esc(l.routeCode || ""),
      esc(l.routeName || `${l.originName} -> ${l.destinationName}`),
      esc(l.distanceKm.toFixed(2)),
      esc(l.durationSec),
      esc(l.passengerType),
      esc(l.farePhp !== null ? l.farePhp.toFixed(2) : ""),
      esc(rideLogFareStatusLabel(l.fareStatus)),
      esc(l.notes || "")
    ].join(",")
  );
  return [header, ...rows].join("\n");
}
