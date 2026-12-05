import { MARINDUQUE_BOUNDS, MUNI_CENTERS, getPlaceCategoryDef, PLACE_CATEGORIES } from "../constants/marinduque";
import type {
  EnvFeature,
  IslandSettlement,
  LiveMonitorSession,
  MapStreetLabel,
  MarinduquePlace,
  MunicipalityData,
  OsmBuilding,
  SavedPlace,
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

export function isWithinMarinduqueBounds(lat: number, lng: number, padDeg = 0): boolean {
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

export function formatCoordPair(lat: number, lng: number, decimals = 4): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(decimals)}° ${ns}, ${Math.abs(lng).toFixed(decimals)}° ${ew}`;
}

export interface ParsedCoordinateQuery {
  lat: number;
  lng: number;
  inMarinduque: boolean;
  swapped: boolean;
}

/**
 * Parses direct GPS coordinates typed or pasted into the search bar:
 * e.g. "13.4483, 121.8418", "13.4483 121.8418", "13.4483° N, 121.8418° E", or swapped "121.8418, 13.4483".
 */
export function parseCoordinateQuery(raw: string): ParsedCoordinateQuery | null {
  const cleaned = (raw || "").trim();
  if (!cleaned) return null;
  const m = cleaned.match(
    /^\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?\s*[,;\s/]+\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?\s*$/i
  );
  if (!m) return null;
  let a = parseFloat(m[1]);
  const dirA = (m[2] || "").toUpperCase();
  let b = parseFloat(m[3]);
  const dirB = (m[4] || "").toUpperCase();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  if (dirA === "S" || dirA === "W") a = -Math.abs(a);
  if (dirB === "S" || dirB === "W") b = -Math.abs(b);

  let lat = a;
  let lng = b;
  let swapped = false;

  if ((dirA === "E" || dirA === "W") && (dirB === "N" || dirB === "S")) {
    lat = b;
    lng = a;
    swapped = true;
  } else if (!dirA && !dirB && a >= 115 && a <= 130 && b >= 4 && b <= 22) {
    // Common lng,lat paste order in the Philippines
    lat = b;
    lng = a;
    swapped = true;
  }

  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return {
    lat,
    lng,
    inMarinduque: isWithinMarinduqueBounds(lat, lng, 0.08),
    swapped
  };
}

export function normalizeSearchToken(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ñ/gi, "ny")
    .toLowerCase()
    .replace(/\bsta\.?\s*cruz\b/g, "santa cruz")
    .replace(/\bsta\.?\s+/g, "santa ")
    .replace(/\bsto\.?\s+/g, "santo ")
    .replace(/\bmt\.?\s+/g, "mount ")
    .replace(/\b(?:brgy|bgy|baranggay)\.?\b/g, " ")
    .replace(/\bpob\.?\b/g, "poblacion")
    .replace(/\bmarsu\b/g, "marinduque state")
    .replace(/\bmsc\b/g, "marinduque state")
    .replace(/\bbalancan\b/g, "balanacan")
    .replace(/\bboak\b/g, "boac")
    .replace(/\btorijos\b/g, "torrijos")
    .replace(/\bmogpogue\b/g, "mogpog")
    .replace(/\bmaniuaya\b/g, "maniwaya")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalBrgyKey(name: string): string {
  return normalizeSearchToken(
    (name || "")
      .replace(/\((?:pob\.?|poblacion|\d+(?:st|nd|rd|th)\s+zone|kalamias|sanggulong)\)/gi, " ")
      .replace(/\bpoblacion\b/gi, " ")
      .replace(/\bbarangay\b(?!\s+[ivx0-9]+\b)/gi, " ")
  ).replace(/\s+/g, "");
}

function stopMunicipality(stop: StopData): string {
  if (stop.municipality) return stop.municipality;
  const low = normalizeSearchToken(stop.barangay || stop.name || "");
  for (const [mName] of MUNI_CENTERS) {
    if (low.includes(normalizeSearchToken(mName))) return mName;
  }
  return nearestMunicipalityName(stop.lat, stop.lng);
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
  const qCompact = q.replace(/\s+/g, "");
  const tCompact = t.replace(/\s+/g, "");
  if (qCompact.length >= 3 && tCompact === qCompact) return 99;
  if (t.startsWith(q)) return 92;
  if (qCompact.length >= 3 && tCompact.startsWith(qCompact)) return 88;
  const tWords = t.split(" ").filter(Boolean);
  if (tWords.some((tw) => tw === q)) return 86;
  if (tWords.some((tw) => tw.startsWith(q))) return 81;
  if (t.includes(q)) return 75;
  if (qCompact.length >= 4 && tCompact.includes(qCompact)) return 72;
  const qWords = q.split(" ").filter(Boolean);
  if (
    qWords.length > 0 &&
    qWords.every((qw) =>
      tWords.some(
        (tw) =>
          tw === qw ||
          tw.startsWith(qw) ||
          (qw.length >= 4 && levenshteinSmall(qw, tw) <= 1)
      )
    )
  ) {
    return qWords.length >= 2 ? 78 : 66;
  }
  if (q.length >= 4 && tWords.some((tw) => levenshteinSmall(q, tw) <= 1)) return 56;
  return 0;
}

function detectExplicitMuniFilter(normalizedQuery: string): string | null {
  for (const [mName] of MUNI_CENTERS) {
    const mNorm = normalizeSearchToken(mName);
    if (normalizedQuery === mNorm) return null; // Searching for the municipality itself
    if (normalizedQuery.includes(mNorm)) return mName;
  }
  return null;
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
  savedPlaces?: SavedPlace[];
}): SearchHit[] {
  const {
    query,
    mergedPlaces,
    stops,
    municipalities,
    buildings,
    envFeatures,
    settlements = [],
    streets = [],
    savedPlaces = []
  } = params;

  const trimmed = (query || "").trim();
  if (!trimmed) return [];

  const results: SearchHit[] = [];

  // 0. Direct GPS coordinate paste/typing (e.g. "13.4483, 121.8418")
  const parsedCoord = parseCoordinateQuery(trimmed);
  if (parsedCoord) {
    const muni = nearestMunicipalityName(parsedCoord.lat, parsedCoord.lng);
    results.push({
      kind: "coordinate",
      id: `coord_${parsedCoord.lat.toFixed(6)}_${parsedCoord.lng.toFixed(6)}`,
      title: formatCoordPair(parsedCoord.lat, parsedCoord.lng, 5),
      subtitle: parsedCoord.inMarinduque
        ? `Exact GPS Pin · Near ${muni}, Marinduque${parsedCoord.swapped ? " (lng/lat auto-corrected)" : ""}`
        : "Coordinates outside Marinduque province bounds",
      icon: parsedCoord.inMarinduque ? "🎯" : "⚠️",
      lat: parsedCoord.lat,
      lng: parsedCoord.lng,
      municipality: muni,
      sourceLabel: "Exact GPS",
      isVerifiedCoord: parsedCoord.inMarinduque,
      score: 200
    });
    return results;
  }

  const wantsBarangay = /\b(?:brgy|bgy|barangay|baranggay)\.?\b/i.test(trimmed);
  const q = normalizeSearchToken(trimmed);
  if (!q) return [];
  const qWithoutBarangayWord = q.replace(/\bbarangay\b(?!\s+[ivx0-9]+\b)/g, " ").replace(/\s+/g, " ").trim() || q;
  const explicitMuni = detectExplicitMuniFilter(qWithoutBarangayWord);
  const qPlacePart = explicitMuni
    ? qWithoutBarangayWord.replace(normalizeSearchToken(explicitMuni), " ").replace(/\s+/g, " ").trim()
    : qWithoutBarangayWord;

  // 1. Saved places
  for (const sp of savedPlaces) {
    if (!sp || !isWithinMarinduqueBounds(sp.lat, sp.lng, 0.05)) continue;
    const sc = Math.max(fuzzyScore(qWithoutBarangayWord, sp.label || ""), fuzzyScore(qWithoutBarangayWord, sp.name || "") * 0.9);
    if (sc > 0) {
      const muni = nearestMunicipalityName(sp.lat, sp.lng);
      results.push({
        kind: "saved",
        id: "saved_" + sp.id,
        title: sp.label || sp.name,
        subtitle: `Saved Place · ${sp.name || muni}`,
        icon: (sp.label || "").toLowerCase() === "home" ? "🏠" : (sp.label || "").toLowerCase() === "work" ? "💼" : "★",
        lat: sp.lat,
        lng: sp.lng,
        municipality: muni,
        sourceLabel: "Saved",
        isVerifiedCoord: true,
        score: sc + 9
      });
    }
  }

  // 2. Municipalities (6 towns)
  for (const [mName, mLat, mLng] of MUNI_CENTERS) {
    const sc = fuzzyScore(qWithoutBarangayWord, mName);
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
        sourceLabel: "Verified",
        isVerifiedCoord: true,
        score: sc + (normalizeSearchToken(mName) === qWithoutBarangayWord ? 16 : 6) - (wantsBarangay ? 12 : 0)
      });
    }
  }

  // 3. Verified Transit Stops & Landmarks
  for (const s of stops) {
    if (!s || !isWithinMarinduqueBounds(s.lat, s.lng, 0.05)) continue;
    const sMuni = stopMunicipality(s);
    const scName = fuzzyScore(qWithoutBarangayWord, s.name);
    const scCombo = fuzzyScore(qWithoutBarangayWord, `${s.name} ${s.barangay || ""} ${sMuni}`) * 0.92;
    const scBrgy = fuzzyScore(qWithoutBarangayWord, s.barangay || "") * 0.72;
    const sc = Math.max(scName, scCombo, scBrgy);
    if (sc > 0) {
      const muniBoost = explicitMuni ? (sMuni.toLowerCase() === explicitMuni.toLowerCase() ? 10 : -16) : 0;
      results.push({
        kind: "stop",
        id: "stop_" + s.id,
        title: s.name,
        subtitle: `${s.barangay ? `${s.barangay} · ` : ""}${sMuni} · ${s.kind === "port" ? "Seaport" : s.kind === "terminal" ? "Terminal" : s.kind === "landmark" ? "Landmark" : "Transit Stop"}`,
        icon: s.kind === "port" ? "⚓" : s.kind === "landmark" ? "🏛️" : "📍",
        lat: s.lat,
        lng: s.lng,
        municipality: sMuni,
        barangay: s.barangay,
        stop: s,
        sourceLabel: "Verified",
        isVerifiedCoord: true,
        score: sc + 7 + muniBoost - (wantsBarangay && scName < 85 ? 8 : 0)
      });
    }
  }

  // 4. Verified Places & Live OSM Establishments
  for (const p of mergedPlaces) {
    if (!p || !isWithinMarinduqueBounds(p.lat, p.lng, 0.05)) continue;
    // Avoid duplicating transit stops already listed directly above
    if (p.stopId && stops.some((st) => st.id === p.stopId)) continue;
    const cat = getPlaceCategoryDef(p.category);
    const pMuni = p.municipality || nearestMunicipalityName(p.lat, p.lng);
    const scName = fuzzyScore(qWithoutBarangayWord, p.name);
    const scFull = fuzzyScore(qWithoutBarangayWord, `${p.name} ${p.barangay || ""} ${pMuni}`) * 0.92;
    const scMeta = fuzzyScore(qWithoutBarangayWord, `${p.subCategory || ""} ${p.barangay || ""} ${pMuni}`) * 0.7;
    const sc = Math.max(scName, scFull, scMeta);
    if (sc > 0) {
      const muniBoost = explicitMuni ? (pMuni.toLowerCase() === explicitMuni.toLowerCase() ? 10 : -16) : 0;
      results.push({
        kind: "place",
        id: p.id,
        title: p.name,
        subtitle: `${cat.titleEn} · ${p.barangay ? `Brgy. ${p.barangay}, ` : ""}${pMuni}`,
        icon: cat.icon,
        lat: p.lat,
        lng: p.lng,
        municipality: pMuni,
        barangay: p.barangay || undefined,
        place: p,
        sourceLabel: p.verificationStatus === "verified" ? "Verified" : "OSM",
        isVerifiedCoord: true,
        score: sc + (p.verificationStatus === "verified" ? 6 : 2) + muniBoost
      });
    }
  }

  // 5. All 218 PSGC Barangays + Live OSM Settlements (subdivisions, sitios, puroks, neighborhoods)
  const indexedBarangays = new Set<string>();

  for (const st of settlements) {
    if (!st.name || !isWithinMarinduqueBounds(st.lat, st.lng, 0.05)) continue;
    const muni = st.municipality || nearestMunicipalityName(st.lat, st.lng);
    const baseName = st.name.replace(/\((?:pob\.?|poblacion|\d+(?:st|nd|rd|th)\s+zone)\)/gi, "").trim();
    const scName = Math.max(
      fuzzyScore(qWithoutBarangayWord, st.name),
      baseName ? fuzzyScore(qWithoutBarangayWord, baseName) : 0,
      qPlacePart ? fuzzyScore(qPlacePart, st.name) * (explicitMuni && muni.toLowerCase() === explicitMuni.toLowerCase() ? 1.02 : 0.72) : 0,
      qPlacePart && baseName ? fuzzyScore(qPlacePart, baseName) * (explicitMuni && muni.toLowerCase() === explicitMuni.toLowerCase() ? 1.02 : 0.72) : 0
    );
    const scCombo = fuzzyScore(qWithoutBarangayWord, `${st.name} ${muni} ${st.barangay || ""}`) * 0.94;
    // Do NOT return all 61 barangays of Boac when the user just typed "boac" unless they explicitly typed "brgy boac"
    const isPureMuniMatch =
      !wantsBarangay &&
      MUNI_CENTERS.some(([mNm]) => normalizeSearchToken(mNm) === qWithoutBarangayWord) &&
      scName === 0;
    const sc = isPureMuniMatch ? 0 : Math.max(scName, scCombo);

    if (st.kind === "barangay") {
      indexedBarangays.add(`${canonicalBrgyKey(st.name)}:${normalizeSearchToken(muni)}`);
    }

    if (sc > 0) {
      const isBrgy = st.kind === "barangay";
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
      const muniBoost = explicitMuni ? (muni.toLowerCase() === explicitMuni.toLowerCase() ? 14 : -22) : 0;
      const brgyIntentBoost = wantsBarangay && isBrgy ? 12 : 0;
      const isVerified = (st.source || "").includes("Verified") || (st.source || "").includes("OpenStreetMap");
      const displayTitle =
        isBrgy && !/^(?:brgy\.?|barangay)\s/i.test(st.name) ? `Brgy. ${st.name}` : st.name;

      results.push({
        kind: isBrgy ? "barangay" : "subdivision",
        id: isBrgy ? `brgy_${normalizeSearchToken(muni)}_${canonicalBrgyKey(st.name)}` : `set_${st.id}`,
        title: displayTitle,
        subtitle: `${muni}, Marinduque · ${kindLabel}`,
        icon: st.kind === "subdivision" || st.kind === "neighborhood" ? "🏡" : "🏘️",
        lat: st.lat,
        lng: st.lng,
        municipality: muni,
        barangay: st.barangay || st.name,
        settlement: st,
        sourceLabel: isVerified ? "Verified" : "Directory",
        isVerifiedCoord: isVerified,
        score: sc + (isBrgy ? 8 : 6) + muniBoost + brgyIntentBoost
      });
    }
  }

  // Fallback sweep over municipalities.barangays in case settlements wasn't passed or contains an extra entry
  for (const m of municipalities) {
    const center = MUNI_CENTERS.find(([nm]) => nm.toLowerCase() === m.name.toLowerCase());
    for (const bItem of m.barangays || []) {
      const bName = typeof bItem === "string" ? bItem : bItem?.name || "";
      if (!bName) continue;
      const bKey = `${canonicalBrgyKey(bName)}:${normalizeSearchToken(m.name)}`;
      if (indexedBarangays.has(bKey)) continue;

      const baseName = bName.replace(/\((?:pob\.?|poblacion|\d+(?:st|nd|rd|th)\s+zone)\)/gi, "").trim();
      const scName = Math.max(
        fuzzyScore(qWithoutBarangayWord, bName),
        baseName ? fuzzyScore(qWithoutBarangayWord, baseName) : 0,
        qPlacePart && explicitMuni && m.name.toLowerCase() === explicitMuni.toLowerCase()
          ? fuzzyScore(qPlacePart, baseName || bName)
          : 0
      );
      const isPureMuniMatch =
        !wantsBarangay &&
        MUNI_CENTERS.some(([mNm]) => normalizeSearchToken(mNm) === qWithoutBarangayWord) &&
        scName === 0;
      const sc = isPureMuniMatch ? 0 : Math.max(scName, fuzzyScore(qWithoutBarangayWord, `${bName} ${m.name}`) * 0.9);
      if (sc <= 0) continue;

      const fileLat = typeof bItem !== "string" ? bItem.lat : undefined;
      const fileLng = typeof bItem !== "string" ? bItem.lng : undefined;
      const hasFileCoord = typeof fileLat === "number" && typeof fileLng === "number" && isWithinMarinduqueBounds(fileLat, fileLng);
      const matchedStop =
        stops.find((s) => {
          const sMuni = stopMunicipality(s);
          const sBrgy = (s.barangay || "").split(",")[0] || "";
          return (
            sMuni.toLowerCase() === m.name.toLowerCase() &&
            canonicalBrgyKey(sBrgy) === canonicalBrgyKey(bName)
          );
        }) || null;

      const muniBoost = explicitMuni ? (m.name.toLowerCase() === explicitMuni.toLowerCase() ? 14 : -22) : 0;
      const displayTitle = /^(?:brgy\.?|barangay)\s/i.test(bName) ? bName : `Brgy. ${bName}`;
      results.push({
        kind: "barangay",
        id: `brgy_${normalizeSearchToken(m.name)}_${canonicalBrgyKey(bName)}`,
        title: displayTitle,
        subtitle: `${m.name}, Marinduque · Barangay`,
        icon: "🏘️",
        lat: hasFileCoord ? fileLat! : matchedStop ? matchedStop.lat : center ? center[1] : 13.4483,
        lng: hasFileCoord ? fileLng! : matchedStop ? matchedStop.lng : center ? center[2] : 121.8418,
        municipality: m.name,
        barangay: bName,
        stop: matchedStop,
        sourceLabel: hasFileCoord || matchedStop ? "Verified" : "Town Center",
        isVerifiedCoord: Boolean(hasFileCoord || matchedStop),
        score: sc + 6 + muniBoost + (wantsBarangay ? 12 : 0)
      });
    }
  }

  // 6. Mapped OSM Buildings
  for (const b of buildings) {
    if (!b || !b.name || !isWithinMarinduqueBounds(b.centerLat, b.centerLng, 0.05)) continue;
    if (!b.hasOfficialName && b.category === "house") continue;
    const sc = Math.max(
      fuzzyScore(qWithoutBarangayWord, b.name),
      fuzzyScore(qWithoutBarangayWord, `${b.name} ${b.address || ""}`) * 0.9,
      fuzzyScore(qWithoutBarangayWord, `${b.name} ${b.subType || ""}`) * 0.85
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
        municipality: nearestMunicipalityName(b.centerLat, b.centerLng),
        building: b,
        sourceLabel: "3D OSM",
        isVerifiedCoord: true,
        score: sc + (b.hasOfficialName ? 3 : -2)
      });
    }
  }

  // 7. Mapped Street Names
  for (const str of streets) {
    if (!str.name || !isWithinMarinduqueBounds(str.midLat, str.midLng, 0.05)) continue;
    const sc = fuzzyScore(qWithoutBarangayWord, str.name);
    if (sc > 0) {
      const muni = nearestMunicipalityName(str.midLat, str.midLng);
      results.push({
        kind: "street",
        id: "str_" + str.id,
        title: str.name,
        subtitle: `Street / Road · ${muni}, Marinduque`,
        icon: "🛣️",
        lat: str.midLat,
        lng: str.midLng,
        municipality: muni,
        sourceLabel: "OSM Road",
        isVerifiedCoord: true,
        score: sc
      });
    }
  }

  // 8. Natural & Environmental Features (rivers, beaches, peaks, parks)
  for (const list of Object.values(envFeatures || {})) {
    for (const f of list || []) {
      if (!f.name || !f.coords?.length) continue;
      const sc = fuzzyScore(qWithoutBarangayWord, f.name);
      if (sc > 0) {
        const pt = f.coords[Math.floor(f.coords.length / 2)];
        const fLat = pt[1];
        const fLng = pt[0];
        if (!isWithinMarinduqueBounds(fLat, fLng, 0.05)) continue;
        results.push({
          kind: "feature",
          id: "feat_" + f.id,
          title: f.name,
          subtitle: `${f.featureType.replace(/_/g, " ")} · ${nearestMunicipalityName(fLat, fLng)}`,
          icon: f.featureType.includes("river") ? "🌊" : f.featureType.includes("beach") ? "🏖️" : "🌿",
          lat: fLat,
          lng: fLng,
          municipality: nearestMunicipalityName(fLat, fLng),
          sourceLabel: "OSM",
          isVerifiedCoord: true,
          score: sc - 2
        });
      }
    }
  }

  // 9. Place Categories (ranked modestly so exact barangays/places always stay above category filters)
  if (!wantsBarangay) {
    for (const cat of PLACE_CATEGORIES) {
      const keywordBest = Math.max(
        fuzzyScore(qWithoutBarangayWord, cat.titleEn),
        fuzzyScore(qWithoutBarangayWord, cat.titleFil),
        ...cat.keywords.map((kw) => (normalizeSearchToken(kw) === qWithoutBarangayWord ? 96 : fuzzyScore(qWithoutBarangayWord, kw) * 0.85))
      );
      if (keywordBest >= 70) {
        results.push({
          kind: "category",
          id: "cat_" + cat.key,
          title: cat.titleEn,
          subtitle: `Filter Places Directory · ${cat.titleFil}`,
          icon: cat.icon,
          categoryKey: cat.key,
          score: keywordBest - 8
        });
      }
    }
  }

  const seen = new Set<string>();
  return results
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .filter((r) => {
      const key =
        r.kind === "barangay"
          ? `barangay:${canonicalBrgyKey(r.barangay || r.title)}:${normalizeSearchToken(r.municipality || "")}`
          : `${r.kind}:${normalizeSearchToken(r.title)}:${normalizeSearchToken(r.municipality || "")}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);
}

