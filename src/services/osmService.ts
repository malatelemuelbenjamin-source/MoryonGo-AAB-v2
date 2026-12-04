import {
  MUNI_CENTERS,
  OFFLINE_REGIONS_DEF,
  OSM_CELL_SIZE,
  OVERPASS_ENDPOINTS,
  isAllowedMode
} from "../constants/marinduque";
import type {
  AdminTerminal,
  EnvFeature,
  MarinduquePlace,
  MunicipalityBoundary,
  OsmBuilding,
  StopData
} from "../types/moryon";
import { haversineKm, nearestMunicipalityName, pointInGeoPoly, sanitizeBuildingPrivacy } from "../utils/geoMath";

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
  members?: { role?: string; ref?: number; geometry?: { lat: number; lon: number }[] }[];
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

function prettyOsmTag(raw: string): string {
  return String(raw || "")
    .split(/[_-]/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function computeFootprintAreaSqM(pts: [number, number][], refLat: number): number {
  if (pts.length < 3) return 0;
  const cosLat = Math.cos((refLat * Math.PI) / 180);
  const mLat = 111320;
  const mLng = 111320 * cosLat;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [la1, lo1] = pts[i];
    const [la2, lo2] = pts[(i + 1) % pts.length];
    sum += lo1 * mLng * (la2 * mLat) - lo2 * mLng * (la1 * mLat);
  }
  return Math.abs(sum) * 0.5;
}

function nearestMuniFast(lat: number, lng: number): string {
  let best = "Boac";
  let bestD = Infinity;
  for (const [name, mLat, mLng] of MUNI_CENTERS) {
    const d = Math.hypot(lat - mLat, lng - mLng);
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

export function buildOsmBuildingObj(id: string, pts: [number, number][], tags: Record<string, string>): OsmBuilding {
  const cLat = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cLng = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const areaSqM = computeFootprintAreaSqM(pts, cLat);

  const bType = (tags.building || "").toLowerCase();
  const shop = (tags.shop || "").toLowerCase();
  const amenity = (tags.amenity || "").toLowerCase();
  const office = (tags.office || "").toLowerCase();
  const tourism = (tags.tourism || "").toLowerCase();

  const bizAmen = new Set(["restaurant", "cafe", "fast_food", "bank", "pharmacy", "fuel", "marketplace", "bar", "clinic", "atm"]);
  const bizBldg = new Set(["commercial", "retail", "office", "hotel", "supermarket", "shop", "warehouse", "industrial"]);
  const bizTour = new Set(["hotel", "guest_house", "resort", "motel", "hostel"]);
  const civicAmen = new Set(["school", "college", "university", "hospital", "place_of_worship", "townhall", "police", "fire_station", "library", "community_centre", "public_building", "post_office"]);
  const civicBldg = new Set(["church", "cathedral", "chapel", "school", "university", "hospital", "civic", "public", "government", "grandstand", "sports_hall"]);
  const houseBldg = new Set(["house", "residential", "detached", "semidetached_house", "bungalow", "terrace", "apartments", "hut", "cabin", "farm"]);

  let category: OsmBuilding["category"] = "building";
  if (shop || office || bizTour.has(tourism) || bizAmen.has(amenity) || bizBldg.has(bType)) category = "business";
  else if (civicAmen.has(amenity) || civicBldg.has(bType)) category = "civic";
  else if (houseBldg.has(bType) || (areaSqM >= 16 && areaSqM <= 185 && !shop && !amenity && !office)) category = "house";

  const official = tags.name || tags.brand || tags.operator || "";
  const hasOfficialName = Boolean(official.trim());
  const subType = shop
    ? `Shop · ${prettyOsmTag(shop)}`
    : amenity
      ? prettyOsmTag(amenity)
      : tourism
        ? prettyOsmTag(tourism)
        : office
          ? `Office · ${prettyOsmTag(office)}`
          : bType && bType !== "yes"
            ? prettyOsmTag(bType)
            : category === "house"
              ? "Residential House"
              : category === "business"
                ? "Commercial Building"
                : category === "civic"
                  ? "Civic Structure"
                  : "Marinduque Structure";

  const nearest = nearestMuniFast(cLat, cLng);
  const name = hasOfficialName
    ? official.trim()
    : category === "house"
      ? `Residential House · ${nearest}`
      : category === "business"
        ? `${subType} · ${nearest}`
        : category === "civic"
          ? `${subType} · ${nearest}`
          : `Building · ${nearest}`;

  const parsedLv = parseFloat(tags["building:levels"]);
  const defaultLv =
    category === "civic"
      ? bType === "church" || bType === "cathedral"
        ? 3
        : 2
      : category === "business"
        ? 2
        : category === "house"
          ? areaSqM > 130
            ? 2
            : 1
          : areaSqM > 250
            ? 2
            : 1;
  const levels = isFinite(parsedLv) ? Math.max(1, Math.min(12, Math.round(parsedLv))) : defaultLv;

  const parsedH = parseFloat(String(tags.height || "").replace(/m/i, "").trim());
  const heightMeters = isFinite(parsedH)
    ? Math.max(3, Math.min(45, parsedH))
    : bType === "church" || bType === "cathedral"
      ? 13.5
      : category === "civic"
        ? Math.max(6.8, levels * 3.6)
        : category === "business"
          ? Math.max(5.6, levels * 3.3)
          : Math.max(4.2, levels * 3.1);

  const roofTag = (tags["roof:shape"] || "").toLowerCase();
  const roofStyle: OsmBuilding["roofStyle"] =
    roofTag === "gabled" || roofTag === "hipped" || roofTag === "pyramidal"
      ? "gabled"
      : roofTag === "flat"
        ? "flat"
        : category === "house" || bType === "church" || bType === "cathedral" || bType === "chapel" || bType === "school"
          ? "gabled"
          : "flat";

  const addrParts = [
    tags["addr:street"],
    tags["addr:barangay"] || tags["addr:suburb"] || tags["addr:village"],
    `${tags["addr:city"] || tags["addr:municipality"] || nearest}, Marinduque`
  ].filter(Boolean);

  return sanitizeBuildingPrivacy({
    id,
    name,
    hasOfficialName,
    category,
    subType,
    polygon: pts,
    centerLat: cLat,
    centerLng: cLng,
    heightMeters,
    levels,
    areaSqM,
    roofStyle,
    address: addrParts.join(", "),
    tags
  });
}

export function parseOverpassBuildingsResponse(data: OverpassResponse): OsmBuilding[] {
  const elements = data?.elements || [];
  const nodeMap = new Map<number, [number, number]>();
  const poiNodes: OverpassElement[] = [];
  const ways: OverpassElement[] = [];

  for (const el of elements) {
    if (el.type === "node" && typeof el.lat === "number" && isFinite(el.lat) && typeof el.lon === "number" && isFinite(el.lon)) {
      nodeMap.set(el.id, [el.lat, el.lon]);
      if (el.tags && (el.tags.shop || el.tags.amenity || el.tags.tourism || el.tags.office)) {
        poiNodes.push(el);
      }
    } else if (el.type === "way" && el.tags && el.tags.building) {
      ways.push(el);
    }
  }

  const parsed: OsmBuilding[] = [];
  for (const w of ways) {
    const pts: [number, number][] = [];
    for (const nid of w.nodes || []) {
      const pt = nodeMap.get(nid);
      if (pt) pts.push(pt);
    }
    if (pts.length >= 4 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
      pts.pop();
    }
    if (pts.length < 3) continue;
    parsed.push(buildOsmBuildingObj(`way/${w.id}`, pts, w.tags || {}));
    if (parsed.length >= 380) break;
  }

  for (const poi of poiNodes) {
    const pTags = poi.tags || {};
    if (!pTags.name || typeof poi.lat !== "number" || typeof poi.lon !== "number") continue;
    let attached = false;
    for (let i = 0; i < parsed.length; i++) {
      if (!parsed[i].hasOfficialName && pointInGeoPoly(poi.lat, poi.lon, parsed[i].polygon)) {
        parsed[i] = buildOsmBuildingObj(parsed[i].id, parsed[i].polygon, { ...parsed[i].tags, ...pTags });
        attached = true;
        break;
      }
    }
    if (!attached && parsed.length < 420) {
      const pLat = poi.lat;
      const pLng = poi.lon;
      const near = parsed.some((b) => Math.hypot((b.centerLat - pLat) * 111320, (b.centerLng - pLng) * 108200) < 10);
      if (!near) {
        const dLat = 0.000048;
        const dLng = 0.000056;
        const rect: [number, number][] = [
          [pLat - dLat, pLng - dLng],
          [pLat - dLat, pLng + dLng],
          [pLat + dLat, pLng + dLng],
          [pLat + dLat, pLng - dLng]
        ];
        parsed.push(buildOsmBuildingObj(`node/${poi.id}`, rect, pTags));
      }
    }
  }
  return parsed;
}

const buildingTileCache = new Map<string, OsmBuilding[]>();

export function collectNearbyCachedBuildings(cellLat: number, cellLng: number): OsmBuilding[] {
  const merged = new Map<string, OsmBuilding>();
  for (let dLa = -1; dLa <= 1; dLa++) {
    for (let dLo = -1; dLo <= 1; dLo++) {
      const list = buildingTileCache.get(`${cellLat + dLa}:${cellLng + dLo}`);
      if (!list) continue;
      for (const b of list) {
        if (!merged.has(b.id)) merged.set(b.id, sanitizeBuildingPrivacy(b));
      }
    }
  }
  return Array.from(merged.values()).slice(0, 450);
}

export function getCachedBuildingTile(cellLat: number, cellLng: number): OsmBuilding[] | undefined {
  return buildingTileCache.get(`${cellLat}:${cellLng}`);
}

export async function fetchBuildingCell(cellLat: number, cellLng: number): Promise<{ buildings: OsmBuilding[]; error: string | null }> {
  const key = `${cellLat}:${cellLng}`;
  if (buildingTileCache.has(key)) {
    return { buildings: collectNearbyCachedBuildings(cellLat, cellLng), error: null };
  }

  const margin = 0.0006;
  const s = Math.max(13.14, cellLat * OSM_CELL_SIZE - margin).toFixed(5);
  const n = Math.min(13.60, (cellLat + 1) * OSM_CELL_SIZE + margin).toFixed(5);
  const w = Math.max(121.78, cellLng * OSM_CELL_SIZE - margin).toFixed(5);
  const e = Math.min(122.22, (cellLng + 1) * OSM_CELL_SIZE + margin).toFixed(5);

  let ok = false;

  // Primary: Official OpenStreetMap free REST API
  try {
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), 8500);
    const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`;
    const res = await fetch(osmUrl, { headers: { Accept: "application/json" }, signal: ctrl.signal });
    clearTimeout(tId);
    if (res.ok) {
      const json = (await res.json()) as OverpassResponse;
      const list = parseOverpassBuildingsResponse(json);
      buildingTileCache.set(key, list);
      if (buildingTileCache.size > 64) {
        const oldest = buildingTileCache.keys().next().value;
        if (oldest !== undefined) buildingTileCache.delete(oldest);
      }
      ok = true;
    }
  } catch {
    // fallback to Overpass mirrors
  }

  // Fallback: Overpass mirrors
  if (!ok) {
    const q = `[out:json][timeout:10];(way["building"](${s},${w},${n},${e});node["shop"](${s},${w},${n},${e});node["amenity"](${s},${w},${n},${e});node["tourism"](${s},${w},${n},${e}););out body;>;out skel qt;`;
    for (const ep of OVERPASS_ENDPOINTS) {
      try {
        const ctrl = new AbortController();
        const tId = setTimeout(() => ctrl.abort(), 8500);
        const res = await fetch(ep, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "data=" + encodeURIComponent(q),
          signal: ctrl.signal
        });
        clearTimeout(tId);
        if (!res.ok) continue;
        const json = (await res.json()) as OverpassResponse;
        const list = parseOverpassBuildingsResponse(json);
        buildingTileCache.set(key, list);
        if (buildingTileCache.size > 64) {
          const oldest = buildingTileCache.keys().next().value;
          if (oldest !== undefined) buildingTileCache.delete(oldest);
        }
        ok = true;
        break;
      } catch {
        // try next mirror
      }
    }
  }

  const nearby = collectNearbyCachedBuildings(cellLat, cellLng);
  return {
    buildings: nearby,
    error: ok || nearby.length ? null : "OpenStreetMap busy"
  };
}

export function classifyOsmPlaceCategory(tags?: Record<string, string>): string | null {
  if (!tags) return null;
  const am = (tags.amenity || "").toLowerCase();
  const sh = (tags.shop || "").toLowerCase();
  const to = (tags.tourism || "").toLowerCase();
  const of = (tags.office || "").toLowerCase();
  const hc = (tags.healthcare || "").toLowerCase();
  const le = (tags.leisure || "").toLowerCase();
  const hi = (tags.historic || "").toLowerCase();
  const tr = (tags.public_transport || "").toLowerCase();
  const ha = (tags.harbour || tags.aeroway || "").toLowerCase();

  if (["hospital", "clinic", "doctors", "dentist", "pharmacy", "health_post"].includes(am) || hc) return "hospitals_health";
  if (["school", "college", "university", "kindergarten", "library"].includes(am)) return "schools_education";
  if (["townhall", "police", "fire_station", "courthouse", "post_office", "public_building"].includes(am) || of === "government") return "government_offices";
  if (["bank", "atm", "bureau_de_change"].includes(am)) return "banks_atms";
  if (["restaurant", "cafe", "fast_food", "bakery", "bar", "pub", "food_court", "ice_cream"].includes(am) || sh === "bakery") return "restaurants_food";
  if (["marketplace"].includes(am) || sh) return "shopping_markets";
  if (["hotel", "motel", "guest_house", "hostel", "resort", "chalet"].includes(to)) return "hotels_resorts";
  if (["attraction", "museum", "viewpoint", "artwork", "theme_park", "picnic_site", "information"].includes(to) || hi || ["park", "nature_reserve", "beach_resort"].includes(le)) return "tourism_attractions";
  if (["ferry_terminal", "bus_station", "taxi", "parking"].includes(am) || tr || ha) return "transportation_terminals";
  if (["place_of_worship", "community_centre", "fuel", "social_facility"].includes(am) || of) return "other_public_services";
  return null;
}

export async function fetchOsmPlaces(centerLat: number, centerLng: number, fullIsland = false): Promise<{ places: MarinduquePlace[]; ok: boolean }> {
  const bbox = fullIsland
    ? "13.18,121.79,13.56,122.16"
    : `${Math.max(13.17, centerLat - 0.045).toFixed(4)},${Math.max(121.78, centerLng - 0.045).toFixed(4)},${Math.min(13.58, centerLat + 0.045).toFixed(4)},${Math.min(122.17, centerLng + 0.045).toFixed(4)}`;
  const query = `[out:json][timeout:18];(node["name"]["amenity"](${bbox});way["name"]["amenity"](${bbox});node["name"]["shop"](${bbox});way["name"]["shop"](${bbox});node["name"]["tourism"](${bbox});way["name"]["tourism"](${bbox});node["name"]["healthcare"](${bbox});node["name"]["office"](${bbox});node["name"]["leisure"](${bbox});node["name"]["historic"](${bbox}););out center 400;`;

  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 14000);
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
        signal: ctrl.signal
      });
      clearTimeout(tid);
      if (!res.ok) continue;
      const json = (await res.json()) as OverpassResponse;
      const parsed: MarinduquePlace[] = [];
      for (const el of json.elements || []) {
        const tags = el.tags || {};
        const name = (tags.name || "").trim();
        if (!name) continue;
        // Strict privacy: never index private residential houses in public places directory
        const bld = (tags.building || "").toLowerCase();
        if (["house", "residential", "detached", "semidetached_house", "bungalow", "cabin"].includes(bld) && !tags.shop && !tags.amenity && !tags.tourism && !tags.office && !tags.healthcare) {
          continue;
        }
        const cat = classifyOsmPlaceCategory(tags);
        if (!cat) continue;
        const lat = typeof el.lat === "number" ? el.lat : el.center?.lat;
        const lng = typeof el.lon === "number" ? el.lon : el.center?.lon;
        if (typeof lat !== "number" || typeof lng !== "number") continue;
        const muni = tags["addr:city"] || tags["addr:municipality"] || nearestMunicipalityName(lat, lng);
        const brgy = tags["addr:suburb"] || tags["addr:village"] || tags["addr:barangay"] || "";
        const addrParts = [tags["addr:street"], brgy ? `Brgy. ${brgy}` : "", muni, "Marinduque"].filter(Boolean);
        parsed.push({
          id: `osm_${el.type}_${el.id}`,
          name,
          category: cat,
          subCategory: tags.amenity || tags.shop || tags.tourism || tags.healthcare || tags.office || tags.leisure || tags.historic || "Public Place",
          municipality: muni,
          barangay: brgy,
          address: addrParts.join(", "),
          lat,
          lng,
          openingHours: tags.opening_hours || "",
          contactPhone: tags.phone || tags["contact:phone"] || "",
          website: tags.website || tags["contact:website"] || "",
          verificationStatus: "imported_unverified",
          source: "OpenStreetMap (Overpass)",
          lastVerifiedDate: "Not Yet Verified"
        });
      }
      return { places: parsed, ok: true };
    } catch {
      // try next endpoint
    }
  }
  return { places: [], ok: false };
}

export async function fetchOsmEnvLayer(envType: string): Promise<EnvFeature[]> {
  const bbox = "13.18,121.79,13.56,122.16";
  let qBody = "";
  if (envType === "rivers_waterways") {
    qBody = `way["waterway"~"^(river|stream)$"](${bbox});`;
  } else if (envType === "coastlines_beaches") {
    qBody = `way["natural"~"^(beach|coastline)$"](${bbox});node["natural"="beach"](${bbox});`;
  } else if (envType === "parks_natural") {
    qBody = `way["leisure"="park"](${bbox});way["natural"~"^(wood|peak)$"](${bbox});node["natural"="peak"](${bbox});way["landuse"="forest"](${bbox});`;
  } else if (envType === "barangay_boundaries") {
    qBody = `relation["boundary"="administrative"]["admin_level"="10"](${bbox});way["boundary"="administrative"]["admin_level"="10"](${bbox});`;
  } else if (envType === "roads_streets") {
    qBody = `way["highway"~"^(primary|secondary|tertiary|unclassified|residential)$"](${bbox});`;
  }
  if (!qBody) return [];

  const query = `[out:json][timeout:18];(${qBody});out geom 180;`;
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 14000);
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
        signal: ctrl.signal
      });
      clearTimeout(tid);
      if (!res.ok) continue;
      const json = (await res.json()) as OverpassResponse;
      const list: EnvFeature[] = [];
      for (const el of json.elements || []) {
        const tags = el.tags || {};
        const name = tags.name || "";
        if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
          list.push({ id: `${envType}_${el.id}`, name, featureType: envType, coords: [[el.lon, el.lat]], isPoint: true, isPolygon: false, source: "OpenStreetMap" });
        } else if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 2) {
          const coords: [number, number][] = el.geometry.map((g) => [g.lon, g.lat]);
          const first = coords[0];
          const last = coords[coords.length - 1];
          const isClosed = coords.length >= 4 && Math.abs(first[0] - last[0]) < 1e-5 && Math.abs(first[1] - last[1]) < 1e-5;
          list.push({
            id: `${envType}_${el.id}`,
            name,
            featureType: envType,
            coords,
            isPoint: false,
            isPolygon: isClosed && envType !== "roads_streets" && envType !== "rivers_waterways",
            source: "OpenStreetMap"
          });
        } else if (el.type === "relation" && Array.isArray(el.members)) {
          for (const m of el.members) {
            if (Array.isArray(m.geometry) && m.geometry.length >= 2) {
              list.push({
                id: `${envType}_${el.id}_${m.ref || 0}`,
                name,
                featureType: envType,
                coords: m.geometry.map((g) => [g.lon, g.lat]),
                isPoint: false,
                isPolygon: false,
                source: "OpenStreetMap"
              });
            }
          }
        }
      }
      return list;
    } catch {
      // try next mirror
    }
  }
  return [];
}

export async function fetchMunicipalityBoundaries(): Promise<MunicipalityBoundary[]> {
  const query = `[out:json][timeout:14];area["name"="Marinduque"]["admin_level"="4"]->.p;(relation["boundary"="administrative"]["admin_level"="6"](area.p););out geom;`;
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query)
      });
      if (!res.ok) continue;
      const json = (await res.json()) as OverpassResponse;
      const parsed: MunicipalityBoundary[] = [];
      for (const el of json.elements || []) {
        const name = el?.tags?.name;
        if (!name) continue;
        const rings: [number, number][][] = [];
        for (const m of el.members || []) {
          if (m.role === "outer" && Array.isArray(m.geometry) && m.geometry.length >= 3) {
            rings.push(m.geometry.map((pt) => [pt.lon, pt.lat]));
          }
        }
        if (rings.length) parsed.push({ name, rings });
      }
      if (parsed.length) return parsed;
    } catch {
      // ignore and try next endpoint
    }
  }
  return [];
}

export function getMergedPlaces(
  adminPlaces: MarinduquePlace[],
  stops: StopData[],
  osmPlaces: MarinduquePlace[]
): MarinduquePlace[] {
  const raw: MarinduquePlace[] = [];
  for (const p of adminPlaces || []) {
    if (p && p.name && typeof p.lat === "number" && typeof p.lng === "number") raw.push(p);
  }
  for (const s of stops || []) {
    if (!s || !s.name || typeof s.lat !== "number" || typeof s.lng !== "number") continue;
    const muni = nearestMunicipalityName(s.lat, s.lng);
    raw.push({
      id: "stop_place_" + s.id,
      name: s.name,
      category: "transportation_terminals",
      subCategory: s.kind === "port" ? "Seaport / Ferry Terminal" : s.kind === "terminal" ? "Transport Terminal" : "Commuter Stop",
      municipality: muni,
      barangay: s.barangay || "",
      address: s.barangay ? `Brgy. ${s.barangay}, ${muni}, Marinduque` : `${muni}, Marinduque`,
      lat: s.lat,
      lng: s.lng,
      verificationStatus: "verified",
      source: "MoryonGo Verified Transit Dataset",
      lastVerifiedDate: "Verified Transit Stop",
      stopId: s.id
    });
  }
  for (const p of osmPlaces || []) {
    if (p && p.name && typeof p.lat === "number" && typeof p.lng === "number") raw.push(p);
  }

  const rank: Record<string, number> = {
    verified: 5,
    community_submitted: 4,
    imported_unverified: 3,
    needs_review: 2,
    inactive: 1,
    unavailable: 0
  };
  const out: MarinduquePlace[] = [];
  for (const cand of raw) {
    const nKey = cand.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!nKey) continue;
    const existingIdx = out.findIndex((o) => {
      const oKey = o.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      return (oKey === nKey || (o.id && o.id === cand.id)) && haversineKm(o.lat, o.lng, cand.lat, cand.lng) < 0.12;
    });
    if (existingIdx >= 0) {
      const prev = out[existingIdx];
      if ((rank[cand.verificationStatus] || 0) > (rank[prev.verificationStatus] || 0)) {
        out[existingIdx] = cand;
      }
    } else {
      out.push(cand);
    }
  }
  return out;
}

export interface VerifiedHub {
  id: string;
  name: string;
  municipality: string;
  category: "seaport" | "tricycle" | "jeepney";
  lat: number;
  lng: number;
  stop: StopData | null;
}

function classifyStopHub(stop: StopData): "seaport" | "tricycle" | "jeepney" | null {
  const nm = (stop.name || "").toLowerCase();
  const kd = (stop.kind || "").toLowerCase();
  if (kd === "port" || nm.includes("port") || nm.includes("pier") || nm.includes("wharf")) return "seaport";
  if (kd === "tricycle" || nm.includes("toda") || nm.includes("tricycle")) return "tricycle";
  if (kd === "terminal" || nm.includes("terminal") || nm.includes("public market")) return "jeepney";
  return null;
}

export function collectVerifiedHubs(stops: StopData[], adminTerminals: AdminTerminal[]): VerifiedHub[] {
  const out: VerifiedHub[] = [];
  const seen = new Set<string>();
  for (const s of stops || []) {
    const cat = classifyStopHub(s);
    if (!cat) continue;
    const key = `${cat}:${(s.name || "").toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: s.id, name: s.name, municipality: s.municipality || "", category: cat, lat: s.lat, lng: s.lng, stop: s });
  }
  for (const t of adminTerminals || []) {
    if (!isAllowedMode(t.mode || "jeepney")) continue;
    const cat = t.mode === "ferry" ? "seaport" : t.mode === "tricycle" ? "tricycle" : "jeepney";
    const key = `${cat}:${(t.name || "").toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: t.id, name: t.name, municipality: t.municipality || "", category: cat, lat: t.lat, lng: t.lng, stop: null });
  }
  return out;
}

export function getOfflineRegionsCatalog() {
  return OFFLINE_REGIONS_DEF;
}
