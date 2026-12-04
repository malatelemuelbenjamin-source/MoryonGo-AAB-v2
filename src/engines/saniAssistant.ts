import type {
  AllowedOrAllMode,
  FareReport,
  GeoPoint,
  RouteData,
  RoutePreference,
  StopData,
  TripPlan
} from "../types/moryon";
import { formatPeso } from "../utils/geoMath";
import { computeTripOptions, nearestStops } from "./tripPlanner";

export interface SaniReply {
  text: string;
  plan: TripPlan | null;
  suggestions: string[];
}

export function answerSaniQuery(params: {
  query: string;
  stops: StopData[];
  routes: RouteData[];
  fareReports: FareReport[];
  userLocation: GeoPoint;
  fareType: "regular" | "discounted";
  preferredMode: AllowedOrAllMode;
  routePreference: RoutePreference;
}): SaniReply {
  const { query, stops, routes, fareReports, userLocation, fareType, preferredMode, routePreference } = params;
  const low = query.toLowerCase();
  const matched = stops.filter((s) => low.includes(s.name.toLowerCase().replace(" town center", "")) || low.includes(s.id));

  let text = "";
  let plan: TripPlan | null = null;

  if (matched.length >= 2) {
    const res = computeTripOptions({
      fromPt: { name: matched[0].name, lat: matched[0].lat, lng: matched[0].lng },
      toPt: { name: matched[1].name, lat: matched[1].lat, lng: matched[1].lng },
      stops,
      routes,
      fareReports,
      fareType,
      preferredMode,
      routePreference
    });
    plan = res.activePlan;
    if (plan) {
      const legText = plan.legs
        .filter((l) => l.type === "ride")
        .map((l) => `${l.routeCode} (${l.routeName})`)
        .join(" → ");
      text = `Take ${legText}. Estimated travel time: ${Math.round(plan.totalMinutes)} min. Fare: ${plan.totalFare ? formatPeso(plan.totalFare) : "Ask driver (no fake fares)"}.`;
    } else {
      text = `I couldn't find a direct Jeepney line between ${matched[0].name} and ${matched[1].name}. Transfer via Boac or take a local Tricycle.`;
    }
  } else if (low.includes("malapit") || low.includes("nearest") || low.includes("near")) {
    const near = nearestStops(userLocation, stops, 3)
      .map((x) => `• ${x.stop.name} (${x.km.toFixed(1)} km)`)
      .join("\n");
    text = `Nearest boarding points:\n${near}`;
  } else if (low.includes("pamasahe") || low.includes("fare") || low.includes("magkano")) {
    text =
      "MoryonGo displays only official Jeepney, Tricycle & Ferry fares published by registered drivers in the Driver Portal — never fake estimates. Open More → Fare guide to browse all 6 municipalities and 218 barangays.";
  } else {
    text =
      'Ask me about any two Marinduque towns (e.g. "How do I get from Boac to Balanacan Port?"), nearby stops, or Jeepney, Tricycle & Ferry fares.';
  }

  return {
    text,
    plan,
    suggestions: [
      "Boac to Balanacan Port",
      "Boac to Gasan",
      "Saan ang pinakamalapit na sakayan?"
    ]
  };
}
