import { MUNI_CENTERS, getPlaceCategoryDef, placeStatusLabel, PLACE_CATEGORIES } from "../constants/marinduque";
import type {
  EnvFeature,
  IslandSettlement,
  LiveMonitorSession,
  MapStreetLabel,
  MarinduquePlace,
  MunicipalityData,
  OsmBuilding,
  SearchHit,
  StopData
} from "../types/moryon";

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLambda = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return ((theta * 180) / Math.PI + 360) % 360;
}

export function roadApproxKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return haversineKm(lat1, lng1, lat2, lng2) * 1.24;
}

export function nearestMunicipalityName(lat: number, lng: number): string {
  let best = "Boac";
  let bestD = Infinity;
  for (const [mName, mLat, mLng] of MUNI_CENTERS) {
    const d = haversineKm(lat, lng, mLat, mLng);
    if (d < bestD) {
      bestD = d;
      best = mName;
    }
  }
  return best;
}

export function guessMunicipality(text?: string): string {
  const s = String(text || "").toLowerCase();
  for (const [m] of MUNI_CENTERS) {
    if (s.includes(m.toLowerCase())) return m;
  }
  return "Boac";
}

export function formatPeso(v: number | null | undefined): string {
  if (typeof v !== "number" || !isFinite(v) || v <= 0) return "Ask driver";
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? `₱${r}` : `₱${r.toFixed(2)}`;
}

export function applyFareType(regular: number | null | undefined, fareType: "regular" | "discounted"): number | null {
  if (typeof regular !== "number" || regular <= 0) return null;
  return fareType === "discounted" ? Math.round(regular * 0.8 * 100) / 100 : regular;
}

export function computeLiveMeterFare(
  distanceMeters: number,
  baseFare: number,
  baseKm: number,
  perKmRate: number,
  fareType: "regular" | "discounted"
): number {
  const km = Math.max(0, distanceMeters / 1000);
  const extraKm = Math.max(0, km - Math.max(0, baseKm));
  let total = Math.max(0, baseFare) + extraKm * Math.max(0, perKmRate);
  if (fareType === "discounted") total *= 0.8;
  return Math.round(total * 4) / 4;
}

export function formatDurationClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (hh > 0) return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export function deriveLiveSessionState(
  sess: Pick<LiveMonitorSession, "status" | "lastUpdatedAtMs" | "startTimeMs"> | null,
  nowMs = Date.now()
): "active" | "paused" | "ended" | "stale" | "disconnected" {
  if (!sess) return "ended";
  if (sess.status === "ended") return "ended";
  if (sess.status === "paused") return "paused";
  const age = Math.max(0, nowMs - (sess.lastUpdatedAtMs || sess.startTimeMs || nowMs));
  if (sess.status === "disconnected" || age > 120000) return "disconnected";
  if (sess.status === "stale" || age > 35000) return "stale";
  return "active";
}

export function getGreeting(language: "en" | "fil"): string {
  const hr = new Date().getHours();
  const fil = language === "fil";
  if (hr < 12) return fil ? "Magandang umaga" : "Good morning";
  if (hr < 18) return fil ? "Magandang hapon" : "Good afternoon";
  return fil ? "Magandang gabi" : "Good evening";
}

// Keep mapped house names, house numbers, and street context visible while hiding private contact PII on residences
export function sanitizeBuildingPrivacy(b: OsmBuilding): OsmBuilding {
  if (b.category === "house") {
    return {
      ...b,
      phone: null,
      email: null
    };
  }
  return b;
}

// Web Mercator projection helpers
export function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * 256 * Math.pow(2, zoom);
}

export function latToWorldY(lat: number, zoom: number): number {
  const rad = Math.max(-85, Math.min(85, lat)) * (Math.PI / 180);
  const merc = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return ((1 - merc / Math.PI) / 2) * 256 * Math.pow(2, zoom);
}

export function worldXToLng(wx: number, zoom: number): number {
  return (wx / (256 * Math.pow(2, zoom))) * 360 - 180;
}

export function worldYToLat(wy: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * wy) / (256 * Math.pow(2, zoom));
  return (Math.atan(Math.sinh(n)) * 180) / Math.PI;
}

export function pointInGeoPoly(lat: number, lng: number, poly: [number, number][]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i][0], xi = poly[i][1];
    const yj = poly[j][0], xj = poly[j][1];
    const hit = ((yi > lat) !== (yj > lat)) && (lng < ((xj - xi) * (lat - yi)) / ((yj - yi) + 1e-12) + xi);
    if (hit) inside = !inside;
  }
  return inside;
}

export function pointInScreenPoly(px: number, py: number, poly: [number, number][]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) + 1e-6) + xi);
    if (hit) inside = !inside;
  }
  return inside;
}

export function distPointToSegPx(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export interface StopCluster {
  lat: number;
  lng: number;
  count: number;
  stops: StopData[];
}

export function clusterStopsForZoom(
  stops: StopData[],
  zoom: number,
  selectedStopId?: string | null
): { singles: StopData[]; clusters: StopCluster[] } {
  if (zoom >= 12.2 || !stops || stops.length <= 4) {
    return { singles: stops || [], clusters: [] };
  }
  const thresholdDeg = zoom < 10.6 ? 0.045 : 0.025;
  const used = new Set<string>();
  const singles: StopData[] = [];
  const clusters: StopCluster[] = [];
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    if (used.has(s.id)) continue;
    if (selectedStopId && s.id === selectedStopId) {
      used.add(s.id);
      singles.push(s);
      continue;
    }
    const group = [s];
    used.add(s.id);
    for (let j = i + 1; j < stops.length; j++) {
      const o = stops[j];
      if (used.has(o.id) || (selectedStopId && o.id === selectedStopId)) continue;
      if (Math.hypot(s.lat - o.lat, s.lng - o.lng) <= thresholdDeg) {
        group.push(o);
        used.add(o.id);
      }
    }
    if (group.length === 1) {
      singles.push(s);
    } else {
      const lat = group.reduce((a, b) => a + b.lat, 0) / group.length;
      const lng = group.reduce((a, b) => a + b.lng, 0) / group.length;
      clusters.push({ lat, lng, count: group.length, stops: group });
    }
  }
  return { singles, clusters };
}

export interface PlaceCluster {
  lat: number;
  lng: number;
  count: number;
  places: MarinduquePlace[];
  color: string;
}

export function clusterPlacesForZoom(
  places: MarinduquePlace[],
  zoom: number,
  selectedId?: string | null
): { singles: MarinduquePlace[]; clusters: PlaceCluster[] } {
  if (zoom >= 13.4 || places.length <= 1) {
    return { singles: places, clusters: [] };
  }
  const cellDeg = zoom < 11.2 ? 0.045 : zoom < 12.2 ? 0.022 : 0.010;
  const buckets = new Map<string, MarinduquePlace[]>();
  const singles: MarinduquePlace[] = [];
  for (const p of places) {
    if (selectedId && p.id === selectedId) {
      singles.push(p);
      continue;
    }
    const key = `${Math.floor(p.lat / cellDeg)}:${Math.floor(p.lng / cellDeg)}`;
    const bucket = buckets.get(key) || [];
    bucket.push(p);
    buckets.set(key, bucket);
  }
  const clusters: PlaceCluster[] = [];
  for (const list of buckets.values()) {
    if (list.length === 1) {
      singles.push(list[0]);
    } else {
      const avgLat = list.reduce((a, b) => a + b.lat, 0) / list.length;
      const avgLng = list.reduce((a, b) => a + b.lng, 0) / list.length;
      clusters.push({
        lat: avgLat,
        lng: avgLng,
        count: list.length,
        places: list,
        color: getPlaceCategoryDef(list[0].category).color
      });
    }
  }
  return { singles, clusters };
}

export function normalizeSearchToken(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/\bsta\.?\s*cruz\b/g, "santa cruz")
    .replace(/\bbrgy\.?\b/g, "")
    .replace(/\bbalancan\b/g, "balanacan")
    .replace(/\bboak\b/g, "boac")
    .replace(/\btorijos\b/g, "torrijos")
    .replace(/\bmogpogue\b/g, "mogpog")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinSmall(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

export function fuzzyScore(rawQuery: string, rawTarget: string): number {
  const q = normalizeSearchToken(rawQuery);
  const t = normalizeSearchToken(rawTarget);
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  if (t.includes(q)) return 75;
  const qWords = q.split(" ").filter(Boolean);
  const tWords = t.split(" ").filter(Boolean);
  if (qWords.every((qw) => tWords.some((tw) => tw.startsWith(qw) || (qw.length >= 4 && levenshteinSmall(qw, tw) <= 1)))) {
    return 62;
  }
  if (q.length >= 4 && tWords.some((tw) => levenshteinSmall(q, tw) <= 1)) return 55;
  return 0;
}

export function searchAllMarinduque(params: {
  query: string;
  mergedPlaces: MarinduquePlace[];
  stops: StopData[];
  municipalities: MunicipalityData[];
  buildings: OsmBuilding[];
  envFeatures: Record<string, EnvFeature[]>;
  settlements?: IslandSettlement[];
  streets?: MapStreetLabel[];
}): SearchHit[] {
  const { query, mergedPlaces, stops, municipalities, buildings, envFeatures, settlements = [], streets = [] } = params;
  const q = normalizeSearchToken(query);
  if (!q) return [];
  const results: SearchHit[] = [];

  for (const cat of PLACE_CATEGORIES) {
    const hay = `${cat.titleEn} ${cat.titleFil} ${cat.keywords.join(" ")}`;
    const sc = fuzzyScore(q, hay);
    if (sc > 0) {
      results.push({
        kind: "category",
        id: "cat_" + cat.key,
        title: cat.titleEn,
        subtitle: `Filter map & Places Directory · ${cat.titleFil}`,
        icon: cat.icon,
        categoryKey: cat.key,
        score: sc + 5
      });
    }
  }

  for (const p of mergedPlaces) {
    const cat = getPlaceCategoryDef(p.category);
    const sc = Math.max(
      fuzzyScore(q, p.name),
      fuzzyScore(q, `${p.subCategory || ""} ${p.barangay || ""} ${p.municipality || ""}`) * 0.85
    );
    if (sc > 0) {
      results.push({
        kind: "place",
        id: p.id,
        title: p.name,
        subtitle: `${cat.titleEn} · ${p.municipality || "Marinduque"} · ${placeStatusLabel(p.verificationStatus)}`,
        icon: cat.icon,
        lat: p.lat,
        lng: p.lng,
        place: p,
        score: sc + (p.verificationStatus === "verified" ? 6 : 0)
      });
    }
  }

  for (const s of stops) {
    const sc = Math.max(fuzzyScore(q, s.name), fuzzyScore(q, s.barangay || "") * 0.8);
    if (sc > 0) {
      results.push({
        kind: "stop",
        id: "stop_" + s.id,
        title: s.name,
        subtitle: `${s.barangay || "Marinduque"} · ${s.kind || "Transit Stop"}`,
        icon: s.kind === "port" ? "⚓" : "📍",
        lat: s.lat,
        lng: s.lng,
        stop: s,
        score: sc + 4
      });
    }
  }

  for (const [mName, mLat, mLng] of MUNI_CENTERS) {
    const sc = fuzzyScore(q, mName);
    if (sc > 0) {
      const mRec = municipalities.find((m) => m.name === mName);
      results.push({
        kind: "municipality",
        id: "muni_" + mName,
        title: `${mName}, Marinduque`,
        subtitle: `Municipality · ${mRec?.barangays?.length || ""} barangays`,
        icon: "🧭",
        lat: mLat,
        lng: mLng,
        municipality: mName,
        score: sc + 8
      });
    }
  }

  for (const st of settlements) {
    if (!st.name) continue;
    const sc = Math.max(
      fuzzyScore(q, st.name),
      fuzzyScore(q, `${st.name} ${st.municipality} ${st.barangay || ""}`) * 0.92
    );
    if (sc > 0) {
      const kindLabel =
        st.kind === "subdivision"
          ? "Subdivision"
          : st.kind === "sitio"
            ? "Sitio"
            : st.kind === "purok"
              ? "Purok"
              : st.kind === "neighborhood"
                ? "Neighborhood"
                : st.kind === "town"
                  ? "Town Center"
                  : "Barangay";
      results.push({
        kind: st.kind === "barangay" ? "barangay" : "subdivision",
        id: "set_" + st.id,
        title: st.kind === "barangay" && !st.name.toLowerCase().startsWith("brgy") ? `Brgy. ${st.name}` : st.name,
        subtitle: `${st.municipality || "Marinduque"}, Marinduque · ${kindLabel}`,
        icon: st.kind === "subdivision" || st.kind === "neighborhood" ? "🏡" : "🏘️",
        lat: st.lat,
        lng: st.lng,
        municipality: st.municipality,
        barangay: st.barangay || st.name,
        settlement: st,
        score: sc + (st.kind === "subdivision" ? 5 : 3)
      });
    }
  }

  for (const m of municipalities) {
    const center = MUNI_CENTERS.find(([nm]) => nm === m.name);
    for (const bItem of m.barangays || []) {
      const bName = typeof bItem === "string" ? bItem : bItem?.name || "";
      if (!bName) continue;
      const sc = fuzzyScore(q, `${bName} ${m.name}`);
      if (sc > 0) {
        const matchedSettlement =
          settlements.find(
            (st) =>
              st.kind === "barangay" &&
              normalizeSearchToken(st.name) === normalizeSearchToken(bName) &&
              (!st.municipality || st.municipality.toLowerCase() === m.name.toLowerCase())
          ) || null;
        const matchedStop = stops.find((s) => (s.barangay || "").toLowerCase() === bName.toLowerCase()) || null;
        results.push({
          kind: "barangay",
          id: `brgy_${m.name}_${bName}`,
          title: `Brgy. ${bName}`,
          subtitle: `${m.name}, Marinduque · PSGC Barangay`,
          icon: "🏘️",
          lat: matchedSettlement ? matchedSettlement.lat : matchedStop ? matchedStop.lat : center ? center[1] : 13.4466,
          lng: matchedSettlement ? matchedSettlement.lng : matchedStop ? matchedStop.lng : center ? center[2] : 121.8417,
          municipality: m.name,
          barangay: bName,
          stop: matchedStop,
          settlement: matchedSettlement || undefined,
          score: sc
        });
      }
    }
  }

  for (const b of buildings) {
    if (!b || !b.name) continue;
    if (!b.hasOfficialName && b.category === "house") continue;
    const sc = Math.max(
      fuzzyScore(q, `${b.name} ${b.address || ""}`),
      fuzzyScore(q, `${b.name} ${b.subType || ""}`)
    );
    if (sc > 0) {
      results.push({
        kind: "building",
        id: "bld_" + b.id,
        title: b.name,
        subtitle: `${b.subType || (b.category === "house" ? "House" : "Building")} · ${b.address || "Marinduque"}`,
        icon: b.category === "house" ? "🏠" : b.category === "civic" ? "🏛️" : "🏢",
        lat: b.centerLat,
        lng: b.centerLng,
        building: b,
        score: sc + (b.hasOfficialName ? 2 : 0)
      });
    }
  }

  for (const str of streets) {
    if (!str.name) continue;
    const sc = fuzzyScore(q, str.name);
    if (sc > 0) {
      results.push({
        kind: "street",
        id: "str_" + str.id,
        title: str.name,
        subtitle: `Street / Road · ${nearestMunicipalityName(str.midLat, str.midLng)}, Marinduque`,
        icon: "🛣️",
        lat: str.midLat,
        lng: str.midLng,
        score: sc - 1
      });
    }
  }

  for (const list of Object.values(envFeatures || {})) {
    for (const f of list || []) {
      if (!f.name || !f.coords?.length) continue;
      const sc = fuzzyScore(q, f.name);
      if (sc > 0) {
        const pt = f.coords[Math.floor(f.coords.length / 2)];
        results.push({
          kind: "feature",
          id: "feat_" + f.id,
          title: f.name,
          subtitle: `${f.featureType.replace(/_/g, " ")} · OpenStreetMap`,
          icon: "🌿",
          lat: pt[1],
          lng: pt[0],
          score: sc - 4
        });
      }
    }
  }

  const seen = new Set<string>();
  return results
    .sort((a, b) => b.score - a.score)
    .filter((r) => {
      const key = `${r.kind}:${r.title.toLowerCase()}:${r.municipality || ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 14);
}
