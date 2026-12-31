import { isAllowedMode, modeLabel } from "../constants/marinduque";
import type {
  AllowedOrAllMode,
  BilingualNavStep,
  FareReport,
  GeoPoint,
  MultiStopPlan,
  MultiStopSegment,
  RouteData,
  RoutePreference,
  StopData,
  TripLeg,
  TripOption,
  TripPlan
} from "../types/moryon";
import { applyFareType, formatPeso, haversineKm } from "../utils/geoMath";

export function nearestStops(
  point: { lat: number; lng: number },
  stops: StopData[],
  limit = 6
): { stop: StopData; km: number }[] {
  return stops
    .map((s) => ({ stop: s, km: haversineKm(point.lat, point.lng, s.lat, s.lng) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}

export function latestDriverFare(
  fareReports: FareReport[],
  targetId: string,
  mode: AllowedOrAllMode = "all"
): FareReport | null {
  for (const r of fareReports) {
    if (r.routeId !== targetId) continue;
    if (mode !== "all" && r.vehicleType !== mode) continue;
    return r;
  }
  return null;
}

function sliceRouteCoords(
  route: RouteData,
  fromStopId: string,
  toStopId: string
): [number, number][] {
  const coords = route.coords || [];
  if (coords.length < 2) return coords;
  const idxMap = route.stopIdx;
  const fromIdx = idxMap && typeof idxMap[fromStopId] === "number" ? idxMap[fromStopId] : -1;
  const toIdx = idxMap && typeof idxMap[toStopId] === "number" ? idxMap[toStopId] : -1;
  if (fromIdx >= 0 && fromIdx < coords.length && toIdx >= 0 && toIdx < coords.length && fromIdx !== toIdx) {
    if (fromIdx < toIdx) return coords.slice(fromIdx, toIdx + 1);
    return coords.slice(toIdx, fromIdx + 1).reverse();
  }
  const sIds = route.stopIds || [];
  const si1 = sIds.indexOf(fromStopId);
  const si2 = sIds.indexOf(toStopId);
  if (si1 > si2 && si2 !== -1) return [...coords].reverse();
  return coords;
}

function polylineLengthKm(coords: [number, number][]): number {
  if (coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lng1, lat1] = coords[i - 1];
    const [lng2, lat2] = coords[i];
    if (
      Number.isFinite(lat1) &&
      Number.isFinite(lng1) &&
      Number.isFinite(lat2) &&
      Number.isFinite(lng2)
    ) {
      total += haversineKm(lat1, lng1, lat2, lng2);
    }
  }
  return total;
}

function computeRouteSegmentKm(
  route: RouteData,
  fromStop: StopData,
  toStop: StopData,
  segCoords: [number, number][]
): number {
  const sIds = route.stopIds || [];
  const isFullRoute =
    sIds.length >= 2 &&
    ((sIds[0] === fromStop.id && sIds[sIds.length - 1] === toStop.id) ||
      (sIds[0] === toStop.id && sIds[sIds.length - 1] === fromStop.id));
  if (isFullRoute && typeof route.distanceKm === "number" && Number.isFinite(route.distanceKm) && route.distanceKm > 0) {
    return route.distanceKm;
  }
  const polyKm = polylineLengthKm(segCoords);
  if (polyKm >= 0.4) return Math.round(polyKm * 100) / 100;
  return Math.round(Math.max(0.1, haversineKm(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng)) * 100) / 100;
}

export function computeTripOptions(params: {
  fromPt: GeoPoint;
  toPt: GeoPoint;
  stops: StopData[];
  routes: RouteData[];
  fareReports: FareReport[];
  fareType: "regular" | "discounted";
  preferredMode: AllowedOrAllMode;
  routePreference: RoutePreference;
}): { activePlan: TripPlan | null; options: TripOption[] } {
  const { fromPt, toPt, stops, routes, fareReports, fareType, preferredMode, routePreference } = params;
  const modeFiltered = preferredMode === "all" ? routes : routes.filter((r) => r.mode === preferredMode);
  const activePool = modeFiltered.length ? modeFiltered : routes;

  const servedStopIds = new Set<string>();
  for (const r of activePool) {
    for (const sid of r.stopIds || []) servedStopIds.add(sid);
  }
  const routedStops = stops.filter((s) => servedStopIds.has(s.id));
  const candidateStops = routedStops.length ? routedStops : stops;

  const fromNear = nearestStops(fromPt, candidateStops, 4);
  const toNear = nearestStops(toPt, candidateStops, 4);
  if (!fromNear.length || !toNear.length) return { activePlan: null, options: [] };

  const candidates: TripPlan[] = [];
  const seen = new Set<string>();
  const sigOf = (c: TripPlan) =>
    c.legs.map((l) => `${l.type}:${l.routeId || ""}:${l.fromName}->${l.toName}`).join("|");

  for (const fn of fromNear) {
    for (const tn of toNear) {
      if (fn.stop.id === tn.stop.id) continue;
      for (const r of activePool) {
        const i1 = (r.stopIds || []).indexOf(fn.stop.id);
        const i2 = (r.stopIds || []).indexOf(tn.stop.id);
        if (i1 !== -1 && i2 !== -1) {
          const segCoords = sliceRouteCoords(r, fn.stop.id, tn.stop.id);
          const rideKm = computeRouteSegmentKm(r, fn.stop, tn.stop, segCoords);
          const rideMin = (rideKm / 17.0) * 60 + 3;
          const walkKm = fn.km + tn.km;
          const walkMin = (walkKm / 4.6) * 60;
          const totalMin = rideMin + walkMin;
          const rMode = isAllowedMode(r.mode) ? r.mode : "jeepney";
          const fareRec = latestDriverFare(fareReports, r.id, rMode) || latestDriverFare(fareReports, r.id, "all");
          const fareAmt = fareRec ? applyFareType(fareRec.fareRegular, fareType) : null;
          const legs: TripLeg[] = [];
          if (fn.km > 0.08) {
            legs.push({
              type: "walk",
              instructionType: "walk_road",
              fromName: fromPt.name,
              toName: fn.stop.name,
              km: fn.km,
              min: (fn.km / 4.6) * 60
            });
          }
          legs.push({
            type: "ride",
            instructionType: "public_transit",
            mode: rMode,
            routeId: r.id,
            routeCode: r.code,
            routeName: r.name,
            color: r.color || "#B3122C",
            fromName: fn.stop.name,
            toName: tn.stop.name,
            km: rideKm,
            min: rideMin,
            fare: fareAmt,
            driverLabel: fareRec ? `Operator ${fareRec.authorName} (#${fareRec.driverBodyNumber})` : null
          });
          if (tn.km > 0.08) {
            legs.push({
              type: "walk",
              instructionType: "walk_road",
              fromName: tn.stop.name,
              toName: toPt.name,
              km: tn.km,
              min: (tn.km / 4.6) * 60
            });
          }
          const cand: TripPlan = {
            fromName: fromPt.name,
            toName: toPt.name,
            totalMinutes: totalMin,
            totalDistanceKm: walkKm + rideKm,
            walkKm,
            totalFare: fareAmt,
            hasUnverifiedFare: fareAmt === null,
            transfers: 0,
            fareType,
            primaryMode: rMode,
            legs,
            geometry: segCoords
          };
          const s = sigOf(cand);
          if (!seen.has(s)) {
            seen.add(s);
            candidates.push(cand);
          }
        }
      }
    }
  }

  // 1-transfer fallback/alternate via served island hubs (checks top 3 nearest routed stops per end)
  const hubs = ["boac", "santacruz", "mogpog", "gasan"];
  const transferFrom = fromNear.slice(0, 3);
  const transferTo = toNear.slice(0, 3);
  for (const fn of transferFrom) {
    for (const tn of transferTo) {
      if (fn.stop.id === tn.stop.id) continue;
      for (const hubId of hubs) {
        if (fn.stop.id === hubId || tn.stop.id === hubId) continue;
        const hub = stops.find((s) => s.id === hubId);
        if (!hub) continue;
        const r1 = activePool.find((r) => (r.stopIds || []).includes(fn.stop.id) && (r.stopIds || []).includes(hubId));
        const r2 = activePool.find((r) => (r.stopIds || []).includes(hubId) && (r.stopIds || []).includes(tn.stop.id));
        if (r1 && r2 && r1.id !== r2.id) {
          const seg1 = sliceRouteCoords(r1, fn.stop.id, hubId);
          const seg2 = sliceRouteCoords(r2, hubId, tn.stop.id);
          const k1 = computeRouteSegmentKm(r1, fn.stop, hub, seg1);
          const k2 = computeRouteSegmentKm(r2, hub, tn.stop, seg2);
          const walkKm = fn.km + tn.km;
          const walkMin = (walkKm / 4.6) * 60;
          const m1 = isAllowedMode(r1.mode) ? r1.mode : "jeepney";
          const m2 = isAllowedMode(r2.mode) ? r2.mode : "jeepney";
          const f1 = latestDriverFare(fareReports, r1.id, m1) || latestDriverFare(fareReports, r1.id, "all");
          const f2 = latestDriverFare(fareReports, r2.id, m2) || latestDriverFare(fareReports, r2.id, "all");
          const a1 = f1 ? applyFareType(f1.fareRegular, fareType) : null;
          const a2 = f2 ? applyFareType(f2.fareRegular, fareType) : null;
          const bothHaveFare = a1 !== null && a2 !== null;
          const legs: TripLeg[] = [];
          if (fn.km > 0.08) {
            legs.push({
              type: "walk",
              instructionType: "walk_road",
              fromName: fromPt.name,
              toName: fn.stop.name,
              km: fn.km,
              min: (fn.km / 4.6) * 60
            });
          }
          legs.push(
            {
              type: "ride",
              instructionType: "public_transit",
              mode: m1,
              routeId: r1.id,
              routeCode: r1.code,
              routeName: r1.name,
              color: r1.color || "#B3122C",
              fromName: fn.stop.name,
              toName: hub.name,
              km: k1,
              min: (k1 / 17.0) * 60 + 3,
              fare: a1,
              driverLabel: f1 ? `Operator ${f1.authorName} (#${f1.driverBodyNumber})` : null
            },
            {
              type: "ride",
              instructionType: "public_transit",
              mode: m2,
              routeId: r2.id,
              routeCode: r2.code,
              routeName: r2.name,
              color: r2.color || "#B3122C",
              fromName: hub.name,
              toName: tn.stop.name,
              km: k2,
              min: (k2 / 17.0) * 60 + 3,
              fare: a2,
              driverLabel: f2 ? `Operator ${f2.authorName} (#${f2.driverBodyNumber})` : null
            }
          );
          if (tn.km > 0.08) {
            legs.push({
              type: "walk",
              instructionType: "walk_road",
              fromName: tn.stop.name,
              toName: toPt.name,
              km: tn.km,
              min: (tn.km / 4.6) * 60
            });
          }
          const cand: TripPlan = {
            fromName: fromPt.name,
            toName: toPt.name,
            totalMinutes: ((k1 + k2) / 17.0) * 60 + 14 + walkMin,
            totalDistanceKm: walkKm + k1 + k2,
            walkKm,
            totalFare: bothHaveFare && a1 !== null && a2 !== null ? a1 + a2 : null,
            hasUnverifiedFare: !bothHaveFare,
            transfers: 1,
            fareType,
            primaryMode: m1,
            legs,
            geometry: [...seg1, ...seg2]
          };
          const s = sigOf(cand);
          if (!seen.has(s)) {
            seen.add(s);
            candidates.push(cand);
          }
        }
      }
    }
  }

  candidates.sort((a, b) => {
    if (routePreference === "cheapest") {
      const fa = !a.hasUnverifiedFare && a.totalFare != null ? a.totalFare : 999999;
      const fb = !b.hasUnverifiedFare && b.totalFare != null ? b.totalFare : 999999;
      if (fa !== fb) return fa - fb;
    } else if (routePreference === "fewer_transfers") {
      if (a.transfers !== b.transfers) return a.transfers - b.transfers;
    } else if (routePreference === "least_walking") {
      if (Math.abs((a.walkKm || 0) - (b.walkKm || 0)) > 0.05) return (a.walkKm || 0) - (b.walkKm || 0);
    }
    return a.totalMinutes - b.totalMinutes;
  });

  const best = candidates[0] || null;
  const options: TripOption[] = [];
  if (best) {
    const used = new Set<string>();
    const pushOpt = (tag: string, filTag: string, plan: TripPlan | undefined, reason: string) => {
      if (!plan) return;
      const s = sigOf(plan);
      if (used.has(s)) return;
      used.add(s);
      options.push({ tag, filTag, plan, reason });
    };
    const fastest = [...candidates].sort((a, b) => a.totalMinutes - b.totalMinutes)[0];
    const cheapestVerified = [...candidates]
      .filter((c) => !c.hasUnverifiedFare && c.totalFare != null)
      .sort((a, b) => (a.totalFare ?? 999999) - (b.totalFare ?? 999999))[0];
    const directOrFewest = [...candidates].sort((a, b) => a.transfers - b.transfers || a.totalMinutes - b.totalMinutes)[0];
    const shortestWalk = [...candidates].sort((a, b) => (a.walkKm || 0) - (b.walkKm || 0) || a.totalMinutes - b.totalMinutes)[0];

    if (routePreference === "cheapest" && cheapestVerified) {
      pushOpt("Lowest verified fare", "Pinakamurang beripikado", cheapestVerified, "Lowest operator-published fare");
    } else if (routePreference === "fewer_transfers" && directOrFewest) {
      pushOpt(
        directOrFewest.transfers === 0 ? "Direct route" : "Fewest transfers",
        directOrFewest.transfers === 0 ? "Diretsong ruta" : "Mas kaunting lipat",
        directOrFewest,
        directOrFewest.transfers === 0 ? "No transfers needed" : `${directOrFewest.transfers} transfer`
      );
    } else if (routePreference === "least_walking" && shortestWalk) {
      pushOpt("Shortest walk", "Pinakamaikling lakad", shortestWalk, `${(shortestWalk.walkKm || 0).toFixed(1)} km total walk`);
    }

    pushOpt("Fastest", "Pinakamabilis", fastest, "Shortest estimated travel time");
    if (cheapestVerified) {
      pushOpt("Lowest verified fare", "Pinakamurang beripikado", cheapestVerified, "Lowest operator-published fare");
    }
    if (directOrFewest) {
      pushOpt(
        directOrFewest.transfers === 0 ? "Direct route" : "Fewest transfers",
        directOrFewest.transfers === 0 ? "Diretsong ruta" : "Mas kaunting lipat",
        directOrFewest,
        directOrFewest.transfers === 0 ? "No transfers needed" : `${directOrFewest.transfers} transfer`
      );
    }
    if (shortestWalk && (shortestWalk.walkKm || 0) + 0.08 < (fastest.walkKm || 0)) {
      pushOpt("Shortest walk", "Pinakamaikling lakad", shortestWalk, `${(shortestWalk.walkKm || 0).toFixed(1)} km total walk`);
    }
    const alt = candidates.find((c) => !used.has(sigOf(c)) && c.totalMinutes <= fastest.totalMinutes * 1.9);
    if (alt && options.length < 4) pushOpt("Alternate route", "Ibang ruta", alt, "Alternative corridor");
  }

  return { activePlan: options[0]?.plan || best, options };
}

export function computeMultiStopJourney(params: {
  waypoints: GeoPoint[];
  stops: StopData[];
  routes: RouteData[];
  fareReports: FareReport[];
  fareType: "regular" | "discounted";
  preferredMode: AllowedOrAllMode;
  routePreference: RoutePreference;
}): MultiStopPlan | null {
  const { waypoints, stops, routes, fareReports, fareType, preferredMode, routePreference } = params;
  if (!waypoints || waypoints.length < 2) return null;
  const segments: MultiStopSegment[] = [];
  let totalMin = 0;
  let totalKm = 0;
  let totalFare = 0;
  let anyUnverified = false;
  let allConnected = true;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const fromW = waypoints[i];
    const toW = waypoints[i + 1];
    const { activePlan: segPlan } = computeTripOptions({
      fromPt: fromW,
      toPt: toW,
      stops,
      routes,
      fareReports,
      fareType,
      preferredMode,
      routePreference
    });
    if (segPlan) {
      totalMin += segPlan.totalMinutes;
      totalKm += segPlan.totalDistanceKm;
      if (segPlan.totalFare != null && !segPlan.hasUnverifiedFare) totalFare += segPlan.totalFare;
      else anyUnverified = true;
      segments.push({ fromName: fromW.name, toName: toW.name, connected: true, plan: segPlan, message: null });
    } else {
      allConnected = false;
      anyUnverified = true;
      segments.push({
        fromName: fromW.name,
        toName: toW.name,
        connected: false,
        plan: null,
        message: "No verified direct or 1-transfer route between these two stops."
      });
    }
  }

  return {
    waypoints,
    segments,
    allConnected,
    totalMinutes: totalMin,
    totalDistanceKm: totalKm,
    totalFare: anyUnverified ? null : totalFare,
    hasUnverifiedFare: anyUnverified
  };
}

export function buildBilingualNavStep(leg: TripLeg | undefined, hasNextRide: boolean): BilingualNavStep {
  if (!leg) {
    return {
      category: "walk_road",
      badgeEn: "Road / Walk",
      badgeFil: "Lakad",
      titleEn: "",
      titleFil: "",
      detailEn: "",
      detailFil: ""
    };
  }
  if (leg.type === "walk") {
    const distM = Math.round((leg.km || 0) * 1000);
    const min = Math.max(1, Math.round(leg.min || 1));
    return {
      category: "walk_road",
      badgeEn: "Road / Walking Leg",
      badgeFil: "Lakad sa Kalsada",
      titleEn: hasNextRide ? `Walk to ${leg.toName} boarding point` : `Walk to ${leg.toName}`,
      titleFil: hasNextRide ? `Maglakad patungong sakayan sa ${leg.toName}` : `Maglakad patungong ${leg.toName}`,
      detailEn: `${distM} m · approx. ${min} min on foot`,
      detailFil: `${distM} m · humigit-kumulang ${min} min na paglalakad`
    };
  }
  const modeLbl = modeLabel(leg.mode || "jeepney");
  const fareTxt = leg.fare != null ? formatPeso(leg.fare) : "See Fare Guide";
  const fareTxtFil = leg.fare != null ? formatPeso(leg.fare) : "Tingnan ang Fare Guide";
  return {
    category: "public_transit",
    badgeEn: `Public Transport · ${modeLbl}`,
    badgeFil: `Pampublikong Sasakyan · ${modeLbl}`,
    titleEn: `Board ${modeLbl} (${leg.routeCode || "PUJ"}) at ${leg.fromName}`,
    titleFil: `Sumakay ng ${modeLbl} (${leg.routeCode || "PUJ"}) sa ${leg.fromName}`,
    detailEn: `Ride ${(leg.km || 0).toFixed(1)} km · Alight at ${leg.toName} · Fare: ${fareTxt}`,
    detailFil: `Bumiyahe ng ${(leg.km || 0).toFixed(1)} km · Bumaba sa ${leg.toName} · Pamasahe: ${fareTxtFil}`
  };
}

export function formatShareableTripSteps(p: TripPlan, language: "en" | "fil"): string {
  const fil = language === "fil";
  const hdr = fil
    ? `MoryonGo · Paano pumunta sa ${p.toName} mula ${p.fromName}`
    : `MoryonGo · Jeepney directions from ${p.fromName} to ${p.toName}`;
  const summary = `${Math.round(p.totalMinutes)} min · ${p.totalDistanceKm.toFixed(1)} km · ${p.totalFare != null ? formatPeso(p.totalFare) : "See Fare Guide"}`;
  const steps = (p.legs || [])
    .map((l, i) =>
      l.type === "walk"
        ? `${i + 1}. Walk ${Math.round(l.km * 1000)}m to ${l.toName}`
        : `${i + 1}. Ride ${l.routeCode} ${l.routeName || ""}: ${l.fromName} → ${l.toName} (${l.fare != null ? formatPeso(l.fare) : "See Fare Guide"})`
    )
    .join("\n");
  return `${hdr}\n${summary}\n\n${steps}`;
}
