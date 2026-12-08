import {
  MARINDUQUE_BOUNDS,
  MUNI_CENTERS,
  OFFLINE_REGIONS_DEF,
  OSM_CELL_SIZE,
  OVERPASS_ENDPOINTS,
  isAllowedMode
} from "../constants/marinduque";
import type {
  AdminTerminal,
  EnvFeature,
  IslandSettlement,
  MapStreetLabel,
  MarinduquePlace,
  MunicipalityBoundary,
  OsmBuilding,
  SearchHit,
  SettlementKind,
  StopData
} from "../types/moryon";
import {
  BASELINE_VERIFIED_HUBS,
  BASELINE_VERIFIED_PLACES,
  buildHubStopRecord
} from "../data/marinduqueLegendData";
import { haversineKm, isWithinMarinduqueBounds, nearestMunicipalityName, normalizeSearchToken, pointInGeoPoly, sanitizeBuildingPrivacy } from "../utils/geoMath";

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

export interface OsmCellData {
  buildings: OsmBuilding[];
  settlements: IslandSettlement[];
  streets: MapStreetLabel[];
  places: MarinduquePlace[];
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

function classifySettlementKind(tags: Record<string, string>, rawName: string): SettlementKind {
  const pl = (tags.place || "").toLowerCase();
  const lu = (tags.landuse || "").toLowerCase();
  const nm = rawName.toLowerCase();
  const adminLvl = String(tags.admin_level || "").trim();

  if (nm.includes("sitio ")) return "sitio";
  if (nm.includes("purok ") || /^prk\.?\s/i.test(nm)) return "purok";
  if (
    nm.includes("subd") ||
    nm.includes("subdivision") ||
    nm.includes("village") ||
    nm.includes("homes") ||
    nm.includes("heights") ||
    nm.includes("estate") ||
    nm.includes("phase ") ||
    nm.includes("compound") ||
    lu === "residential"
  ) {
    return "subdivision";
  }
  if (pl === "town" || pl === "city") return "town";
  if (pl === "suburb" || pl === "quarter") return "subdivision";
  if (pl === "neighbourhood" || pl === "allotments") return "neighborhood";
  if (pl === "hamlet" || pl === "isolated_dwelling" || pl === "locality") {
    return /^(?:brgy\.?|barangay)\s/i.test(nm) ? "barangay" : "sitio";
  }
  if (adminLvl === "10" || pl === "village" || /^(?:brgy\.?|barangay)\s/i.test(nm)) return "barangay";
  return "barangay";
}

function isPrivateResidentialTagSet(tags: Record<string, string>): boolean {
  const bld = (tags.building || "").toLowerCase();
  return (
    ["house", "residential", "detached", "semidetached_house", "bungalow", "cabin", "hut", "farm"].includes(bld) &&
    !tags.shop &&
    !tags.amenity &&
    !tags.tourism &&
    !tags.office &&
    !tags.healthcare &&
    !tags.leisure &&
    !tags.historic &&
    !tags.public_transport
  );
}

function buildOsmPlaceFromTags(
  id: string,
  lat: number,
  lng: number,
  tags: Record<string, string>,
  sourceLabel = "OpenStreetMap"
): MarinduquePlace | null {
  const name = (tags.name || tags.brand || "").trim();
  if (!name || isPrivateResidentialTagSet(tags)) return null;
  const cat = classifyOsmPlaceCategory(tags);
  if (!cat) return null;
  const muni = tags["addr:city"] || tags["addr:municipality"] || nearestMunicipalityName(lat, lng);
  const brgy = tags["addr:suburb"] || tags["addr:village"] || tags["addr:barangay"] || "";
  const addrParts = [tags["addr:street"], brgy ? `Brgy. ${brgy}` : "", muni, "Marinduque"].filter(Boolean);
  return {
    id,
    name,
    category: cat,
    subCategory:
      tags.amenity ||
      tags.shop ||
      tags.tourism ||
      tags.healthcare ||
      tags.office ||
      tags.leisure ||
      tags.historic ||
      tags.public_transport ||
      "Public Place",
    municipality: muni,
    barangay: brgy,
    address: addrParts.join(", "),
    lat,
    lng,
    openingHours: tags.opening_hours || "",
    contactPhone: tags.phone || tags["contact:phone"] || "",
    website: tags.website || tags["contact:website"] || "",
    verificationStatus: "imported_unverified",
    source: sourceLabel,
    lastVerifiedDate: "Not Yet Verified"
  };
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
  else if (houseBldg.has(bType) || (areaSqM >= 14 && areaSqM <= 210 && !shop && !amenity && !office)) category = "house";

  const official =
    tags.name ||
    tags["addr:housename"] ||
    tags.brand ||
    tags.operator ||
    "";
  const houseNo = (tags["addr:housenumber"] || tags["addr:unit"] || "").trim();
  const street = (tags["addr:street"] || "").trim();
  const subdiv = (tags["addr:subdivision"] || tags["addr:neighbourhood"] || tags["addr:quarter"] || tags["addr:place"] || "").trim();
  const brgy = (tags["addr:barangay"] || tags["addr:suburb"] || tags["addr:village"] || "").trim();

  const hasOfficialName = Boolean(official.trim() || houseNo);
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
  let name = "";
  if (official.trim()) {
    name = official.trim();
  } else if (houseNo) {
    name = street ? `#${houseNo} ${street}` : `House #${houseNo}`;
  } else if (category === "house") {
    name = street ? `House · ${street}` : subdiv ? `House · ${subdiv}` : brgy ? `House · Brgy. ${brgy}` : `House · ${nearest}`;
  } else if (category === "business" || category === "civic") {
    name = `${subType} · ${street || subdiv || brgy || nearest}`;
  } else {
    name = street ? `Building · ${street}` : `Building · ${nearest}`;
  }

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
    houseNo ? `#${houseNo}` : "",
    street,
    subdiv,
    brgy ? `Brgy. ${brgy}` : "",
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

export function parseOsmCellData(data: OverpassResponse): OsmCellData {
  const elements = data?.elements || [];
  const nodeMap = new Map<number, [number, number]>();
  const wayPtsMap = new Map<number, [number, number][]>();
  const poiNodes: OverpassElement[] = [];
  const candidateWays: OverpassElement[] = [];
  const candidateRelations: OverpassElement[] = [];
  const settlements: IslandSettlement[] = [];
  const streets: MapStreetLabel[] = [];
  const places: MarinduquePlace[] = [];

  for (const el of elements) {
    if (el.type === "node" && typeof el.lat === "number" && isFinite(el.lat) && typeof el.lon === "number" && isFinite(el.lon)) {
      nodeMap.set(el.id, [el.lat, el.lon]);
      const t = el.tags || {};
      if (
        t.shop ||
        t.amenity ||
        t.tourism ||
        t.office ||
        t.healthcare ||
        t.leisure ||
        t.historic ||
        t.public_transport ||
        t.harbour ||
        t.aeroway ||
        t["addr:housename"] ||
        t["addr:housenumber"] ||
        t.building
      ) {
        poiNodes.push(el);
      }
      if ((t.place || (t.boundary === "administrative" && (t.admin_level === "9" || t.admin_level === "10"))) && t.name) {
        settlements.push({
          id: `osm_node_${el.id}`,
          name: t.name.trim(),
          kind: classifySettlementKind(t, t.name),
          municipality: t["addr:city"] || t["addr:municipality"] || nearestMuniFast(el.lat, el.lon),
          barangay: t["addr:barangay"] || undefined,
          lat: el.lat,
          lng: el.lon,
          source: "OpenStreetMap"
        });
      }
      const nodePlace = buildOsmPlaceFromTags(`osm_node_${el.id}`, el.lat, el.lon, t, "OpenStreetMap");
      if (nodePlace) places.push(nodePlace);
    } else if (el.type === "way") {
      candidateWays.push(el);
    } else if (el.type === "relation" && el.tags) {
      candidateRelations.push(el);
    }
  }

  const parsed: OsmBuilding[] = [];
  for (const w of candidateWays) {
    const pts: [number, number][] = [];
    for (const nid of w.nodes || []) {
      const pt = nodeMap.get(nid);
      if (pt) pts.push(pt);
    }
    if (!pts.length && Array.isArray(w.geometry)) {
      for (const g of w.geometry) pts.push([g.lat, g.lon]);
    }
    if (pts.length >= 2) {
      wayPtsMap.set(w.id, pts);
    }
    const t = w.tags;
    if (!t || pts.length < 2) continue;

    // Extract ALL OSM roads & streets (both named highways and unnamed barangay/sitio/residential/service roads)
    const hw = (t.highway || "").toLowerCase();
    if (hw && hw !== "proposed" && hw !== "razed" && !t.building) {
      const mid = pts[Math.floor(pts.length / 2)];
      const streetName = (t.name || t.alt_name || t.official_name || t.ref || "").trim();
      streets.push({
        id: `str_${w.id}`,
        name: streetName,
        highway: hw,
        coords: pts,
        midLat: mid[0],
        midLng: mid[1]
      });
    }

    // Extract settlement polygons & named residential areas (subdivisions, sitios, puroks, barangays)
    if (
      (t.place || t.landuse === "residential" || (t.boundary === "administrative" && (t.admin_level === "9" || t.admin_level === "10"))) &&
      t.name &&
      !t.building
    ) {
      const cleanPts = [...pts];
      if (cleanPts.length >= 4 && cleanPts[0][0] === cleanPts[cleanPts.length - 1][0] && cleanPts[0][1] === cleanPts[cleanPts.length - 1][1]) {
        cleanPts.pop();
      }
      if (cleanPts.length >= 3) {
        const cLat = cleanPts.reduce((a, p) => a + p[0], 0) / cleanPts.length;
        const cLng = cleanPts.reduce((a, p) => a + p[1], 0) / cleanPts.length;
        settlements.push({
          id: `osm_way_${w.id}`,
          name: t.name.trim(),
          kind: classifySettlementKind(t, t.name),
          municipality: t["addr:city"] || t["addr:municipality"] || nearestMuniFast(cLat, cLng),
          barangay: t["addr:barangay"] || undefined,
          lat: cLat,
          lng: cLng,
          polygon: cleanPts,
          source: "OpenStreetMap"
        });
      }
    }

    // Extract public POIs mapped as ways (schools, churches, markets, halls, resorts)
    if (t.name) {
      const cLat = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      const cLng = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      const wayPlace = buildOsmPlaceFromTags(`osm_way_${w.id}`, cLat, cLng, t, "OpenStreetMap");
      if (wayPlace) places.push(wayPlace);
    }

    if (t.building) {
      const bPts = [...pts];
      if (bPts.length >= 4 && bPts[0][0] === bPts[bPts.length - 1][0] && bPts[0][1] === bPts[bPts.length - 1][1]) {
        bPts.pop();
      }
      if (bPts.length >= 3 && parsed.length < 1200) {
        parsed.push(buildOsmBuildingObj(`way/${w.id}`, bPts, t));
      }
    }
  }

  // Extract OSM relations for barangays, sitios, subdivisions, and public POIs
  for (const rel of candidateRelations) {
    const t = rel.tags || {};
    const isSettlementRel =
      (t.place || t.landuse === "residential" || (t.boundary === "administrative" && (t.admin_level === "9" || t.admin_level === "10"))) &&
      !!t.name;
    const isPoiRel = !!t.name && !!classifyOsmPlaceCategory(t) && !isPrivateResidentialTagSet(t);
    if (!isSettlementRel && !isPoiRel) continue;

    let polyPts: [number, number][] = [];
    for (const m of rel.members || []) {
      if (Array.isArray(m.geometry) && m.geometry.length >= 3 && (m.role === "outer" || !m.role)) {
        polyPts = m.geometry.map((g) => [g.lat, g.lon]);
        break;
      }
      if (typeof m.ref === "number" && (m.role === "outer" || !m.role)) {
        const wp = wayPtsMap.get(m.ref);
        if (wp && wp.length >= 3) {
          polyPts = wp;
          break;
        }
      }
    }

    let cLat = rel.center?.lat;
    let cLng = rel.center?.lon;
    if ((typeof cLat !== "number" || typeof cLng !== "number") && polyPts.length >= 3) {
      cLat = polyPts.reduce((a, p) => a + p[0], 0) / polyPts.length;
      cLng = polyPts.reduce((a, p) => a + p[1], 0) / polyPts.length;
    }
    if ((typeof cLat !== "number" || typeof cLng !== "number") && Array.isArray(rel.members)) {
      for (const m of rel.members) {
        if (typeof m.ref === "number") {
          const np = nodeMap.get(m.ref);
          if (np) {
            cLat = np[0];
            cLng = np[1];
            break;
          }
          const wp = wayPtsMap.get(m.ref);
          if (wp && wp.length) {
            cLat = wp[0][0];
            cLng = wp[0][1];
            break;
          }
        }
      }
    }
    if (typeof cLat !== "number" || typeof cLng !== "number") continue;

    if (isSettlementRel) {
      const cleanPoly = polyPts.length >= 3 ? [...polyPts] : undefined;
      if (cleanPoly && cleanPoly.length >= 4 && cleanPoly[0][0] === cleanPoly[cleanPoly.length - 1][0] && cleanPoly[0][1] === cleanPoly[cleanPoly.length - 1][1]) {
        cleanPoly.pop();
      }
      settlements.push({
        id: `osm_rel_${rel.id}`,
        name: t.name.trim(),
        kind: classifySettlementKind(t, t.name),
        municipality: t["addr:city"] || t["addr:municipality"] || nearestMuniFast(cLat, cLng),
        barangay: t["addr:barangay"] || undefined,
        lat: cLat,
        lng: cLng,
        polygon: cleanPoly && cleanPoly.length >= 3 ? cleanPoly : undefined,
        source: "OpenStreetMap"
      });
    }
    if (isPoiRel) {
      const relPlace = buildOsmPlaceFromTags(`osm_rel_${rel.id}`, cLat, cLng, t, "OpenStreetMap");
      if (relPlace) places.push(relPlace);
    }
  }

  for (const poi of poiNodes) {
    const pTags = poi.tags || {};
    if (!pTags.name && !pTags["addr:housename"] && !pTags["addr:housenumber"]) continue;
    if (typeof poi.lat !== "number" || typeof poi.lon !== "number") continue;
    let attached = false;
    for (let i = 0; i < parsed.length; i++) {
      if (!parsed[i].hasOfficialName && pointInGeoPoly(poi.lat, poi.lon, parsed[i].polygon)) {
        parsed[i] = buildOsmBuildingObj(parsed[i].id, parsed[i].polygon, { ...parsed[i].tags, ...pTags });
        attached = true;
        break;
      }
    }
    if (!attached && parsed.length < 1300) {
      const pLat = poi.lat;
      const pLng = poi.lon;
      const near = parsed.some((b) => Math.hypot((b.centerLat - pLat) * 111320, (b.centerLng - pLng) * 108200) < 9);
      if (!near) {
        const dLat = 0.000048;
        const dLng = 0.000056;
        const rect: [number, number][] = [
          [pLat - dLat, pLng - dLng],
          [pLat - dLat, pLng + dLng],
          [pLat + dLat, pLng + dLng],
          [pLat + dLat, pLng - dLng]
        ];
        const synthTags = pTags.building ? pTags : { ...pTags, building: pTags["addr:housename"] || pTags["addr:housenumber"] ? "house" : "yes" };
        parsed.push(buildOsmBuildingObj(`node/${poi.id}`, rect, synthTags));
      }
    }
  }

  // Enrich unnamed houses with containing subdivision/neighborhood or nearest named street from this cell
  const subPolys = settlements.filter((s) => s.polygon && s.polygon.length >= 3);
  for (let i = 0; i < parsed.length; i++) {
    const b = parsed[i];
    if (b.hasOfficialName) continue;
    let contextLabel = "";
    const inSub = subPolys.find((sp) => pointInGeoPoly(b.centerLat, b.centerLng, sp.polygon!));
    if (inSub) {
      contextLabel = inSub.name;
    } else if (streets.length > 0) {
      let bestStreet = "";
      let bestDist = 0.0012; // ~130m
      for (const st of streets) {
        if (!st.name) continue;
        const d = Math.hypot(b.centerLat - st.midLat, b.centerLng - st.midLng);
        if (d < bestDist) {
          bestDist = d;
          bestStreet = st.name;
        }
      }
      if (bestStreet) contextLabel = bestStreet;
    }
    if (contextLabel) {
      const prefix = b.category === "house" ? "House" : b.subType;
      parsed[i] = {
        ...b,
        name: `${prefix} · ${contextLabel}`,
        address: b.address.includes(contextLabel) ? b.address : `${contextLabel}, ${b.address}`
      };
    }
  }

  return { buildings: parsed, settlements, streets, places };
}

export function parseOverpassBuildingsResponse(data: OverpassResponse): OsmBuilding[] {
  return parseOsmCellData(data).buildings;
}

const buildingTileCache = new Map<string, OsmCellData>();

export function collectNearbyCachedCellData(cellLat: number, cellLng: number): OsmCellData {
  const mergedBld = new Map<string, OsmBuilding>();
  const mergedSet = new Map<string, IslandSettlement>();
  const mergedStr = new Map<string, MapStreetLabel>();
  const mergedPlaces = new Map<string, MarinduquePlace>();

  for (let dLa = -1; dLa <= 1; dLa++) {
    for (let dLo = -1; dLo <= 1; dLo++) {
      const cell = buildingTileCache.get(`${cellLat + dLa}:${cellLng + dLo}`);
      if (!cell) continue;
      for (const b of cell.buildings) {
        if (!mergedBld.has(b.id)) mergedBld.set(b.id, sanitizeBuildingPrivacy(b));
      }
      for (const st of cell.settlements) {
        if (!mergedSet.has(st.id)) mergedSet.set(st.id, st);
      }
      for (const sr of cell.streets) {
        if (!mergedStr.has(sr.id)) mergedStr.set(sr.id, sr);
      }
      for (const pl of cell.places || []) {
        if (!mergedPlaces.has(pl.id)) mergedPlaces.set(pl.id, pl);
      }
    }
  }
  return {
    buildings: Array.from(mergedBld.values()).slice(0, 1500),
    settlements: Array.from(mergedSet.values()),
    streets: Array.from(mergedStr.values()),
    places: Array.from(mergedPlaces.values())
  };
}

export function collectNearbyCachedBuildings(cellLat: number, cellLng: number): OsmBuilding[] {
  return collectNearbyCachedCellData(cellLat, cellLng).buildings;
}

export function getCachedBuildingTile(cellLat: number, cellLng: number): OsmBuilding[] | undefined {
  return buildingTileCache.get(`${cellLat}:${cellLng}`)?.buildings;
}

async function fetchOsmMapJsonBbox(
  s: number,
  w: number,
  n: number,
  e: number,
  timeoutMs = 8500
): Promise<OverpassResponse | null> {
  const sC = Math.max(13.14, s).toFixed(5);
  const nC = Math.min(13.6, n).toFixed(5);
  const wC = Math.max(121.77, w).toFixed(5);
  const eC = Math.min(122.22, e).toFixed(5);
  try {
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), timeoutMs);
    const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${wC},${sC},${eC},${nC}`;
    const res = await fetch(osmUrl, { headers: { Accept: "application/json" }, signal: ctrl.signal });
    clearTimeout(tId);
    if (!res.ok) return null;
    return (await res.json()) as OverpassResponse;
  } catch {
    return null;
  }
}

export async function fetchBuildingCell(
  cellLat: number,
  cellLng: number
): Promise<{ buildings: OsmBuilding[]; settlements: IslandSettlement[]; streets: MapStreetLabel[]; places: MarinduquePlace[]; error: string | null }> {
  const key = `${cellLat}:${cellLng}`;
  if (buildingTileCache.has(key)) {
    const cached = collectNearbyCachedCellData(cellLat, cellLng);
    return { ...cached, error: null };
  }

  const margin = 0.0006;
  const sNum = Math.max(13.14, cellLat * OSM_CELL_SIZE - margin);
  const nNum = Math.min(13.60, (cellLat + 1) * OSM_CELL_SIZE + margin);
  const wNum = Math.max(121.78, cellLng * OSM_CELL_SIZE - margin);
  const eNum = Math.min(122.22, (cellLng + 1) * OSM_CELL_SIZE + margin);
  const s = sNum.toFixed(5);
  const n = nNum.toFixed(5);
  const w = wNum.toFixed(5);
  const e = eNum.toFixed(5);

  let ok = false;

  const saveCell = (cellData: OsmCellData) => {
    buildingTileCache.set(key, cellData);
    if (buildingTileCache.size > 120) {
      const oldest = buildingTileCache.keys().next().value;
      if (oldest !== undefined) buildingTileCache.delete(oldest);
    }
  };

  // Primary: Official OpenStreetMap free REST API (returns complete roads, places, sitios, buildings)
  const osmJson = await fetchOsmMapJsonBbox(sNum, wNum, nNum, eNum, 9000);
  if (osmJson) {
    saveCell(parseOsmCellData(osmJson));
    ok = true;
  }

  // Fallback: Overpass mirrors (all highways + buildings + house address nodes + subdivisions/sitios/barangays + POIs)
  if (!ok) {
    const q = `[out:json][timeout:12];(way["building"](${s},${w},${n},${e});node["addr:housename"](${s},${w},${n},${e});node["addr:housenumber"](${s},${w},${n},${e});node["place"](${s},${w},${n},${e});way["place"](${s},${w},${n},${e});relation["place"](${s},${w},${n},${e});way["landuse"="residential"]["name"](${s},${w},${n},${e});way["highway"](${s},${w},${n},${e});node["shop"](${s},${w},${n},${e});node["amenity"](${s},${w},${n},${e});node["tourism"](${s},${w},${n},${e});node["office"](${s},${w},${n},${e}););out body;>;out skel qt;`;
    for (const ep of OVERPASS_ENDPOINTS) {
      try {
        const ctrl = new AbortController();
        const tId = setTimeout(() => ctrl.abort(), 7500);
        const res = await fetch(ep, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
          body: "data=" + encodeURIComponent(q),
          signal: ctrl.signal
        });
        clearTimeout(tId);
        if (!res.ok) continue;
        const json = (await res.json()) as OverpassResponse;
        saveCell(parseOsmCellData(json));
        ok = true;
        break;
      } catch {
        // try next mirror
      }
    }
  }

  const nearby = collectNearbyCachedCellData(cellLat, cellLng);
  return {
    ...nearby,
    error: ok || nearby.buildings.length || nearby.streets.length ? null : "OpenStreetMap busy"
  };
}

// Key Marinduque town centers & coastal corridors (~0.025 deg each) used when Overpass is offline
const OSM_SWEEP_CENTERS: [number, number][] = [
  ...MUNI_CENTERS.map(([, la, lo]) => [la, lo] as [number, number]),
  [13.433, 121.825], // Boac Seaside / Laylay / Cawit corridor
  [13.495, 121.862], // Mogpog / Balanacan corridor
  [13.484, 122.055] // Santa Cruz / Buyabod corridor
];

async function fetchOsmSweepRawElements(centers: [number, number][], halfSpan = 0.013): Promise<OverpassElement[]> {
  const responses = await Promise.all(
    centers.map(([la, lo]) => fetchOsmMapJsonBbox(la - halfSpan, lo - halfSpan, la + halfSpan, lo + halfSpan, 8000))
  );
  const out: OverpassElement[] = [];
  for (const r of responses) {
    if (r?.elements?.length) {
      for (const el of r.elements) out.push(el);
    }
  }
  return out;
}

export async function fetchIslandSettlements(): Promise<IslandSettlement[]> {
  const bbox = `${MARINDUQUE_BOUNDS.minLat},${MARINDUQUE_BOUNDS.minLng},${MARINDUQUE_BOUNDS.maxLat},${MARINDUQUE_BOUNDS.maxLng}`;
  const query = `[out:json][timeout:14];(node["place"]["name"](${bbox});way["place"]["name"](${bbox});way["landuse"="residential"]["name"](${bbox});relation["place"]["name"](${bbox});relation["boundary"="administrative"]["admin_level"~"^(9|10)$"]["name"](${bbox}););out center geom 2500;`;
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: "data=" + encodeURIComponent(query),
        signal: ctrl.signal
      });
      clearTimeout(tid);
      if (!res.ok) continue;
      const json = (await res.json()) as OverpassResponse;
      const out: IslandSettlement[] = [];
      for (const el of json.elements || []) {
        const tags = el.tags || {};
        const name = (tags.name || "").trim();
        if (!name) continue;
        const lat = typeof el.lat === "number" ? el.lat : el.center?.lat;
        const lng = typeof el.lon === "number" ? el.lon : el.center?.lon;
        if (typeof lat !== "number" || typeof lng !== "number") continue;
        let poly: [number, number][] | undefined;
        if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 3) {
          poly = el.geometry.map((g) => [g.lat, g.lon]);
        }
        out.push({
          id: `osm_set_${el.type}_${el.id}`,
          name,
          kind: classifySettlementKind(tags, name),
          municipality: tags["addr:city"] || tags["addr:municipality"] || nearestMunicipalityName(lat, lng),
          barangay: tags["addr:barangay"] || undefined,
          lat,
          lng,
          polygon: poly,
          source: "OpenStreetMap"
        });
      }
      if (out.length) return out;
    } catch {
      // try next endpoint
    }
  }

  // Live fallback via official OpenStreetMap 0.6/map.json when Overpass mirrors are unavailable
  const fallbackMap = new Map<string, IslandSettlement>();
  for (const cell of buildingTileCache.values()) {
    for (const s of cell.settlements) {
      fallbackMap.set(s.id, s);
    }
  }
  const elements = await fetchOsmSweepRawElements(OSM_SWEEP_CENTERS, 0.013);
  if (elements.length) {
    const parsed = parseOsmCellData({ elements });
    for (const s of parsed.settlements) {
      fallbackMap.set(s.id, s);
    }
  }
  return Array.from(fallbackMap.values());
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
    ? "13.18,121.79,13.56,122.20"
    : `${Math.max(13.17, centerLat - 0.045).toFixed(4)},${Math.max(121.78, centerLng - 0.045).toFixed(4)},${Math.min(13.58, centerLat + 0.045).toFixed(4)},${Math.min(122.20, centerLng + 0.045).toFixed(4)}`;
  const query = `[out:json][timeout:14];(node["name"]["amenity"](${bbox});way["name"]["amenity"](${bbox});node["name"]["shop"](${bbox});way["name"]["shop"](${bbox});node["name"]["tourism"](${bbox});way["name"]["tourism"](${bbox});node["name"]["healthcare"](${bbox});node["name"]["office"](${bbox});node["name"]["leisure"](${bbox});node["name"]["historic"](${bbox}););out center 800;`;

  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 6000);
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
        const lat = typeof el.lat === "number" ? el.lat : el.center?.lat;
        const lng = typeof el.lon === "number" ? el.lon : el.center?.lon;
        if (typeof lat !== "number" || typeof lng !== "number") continue;
        const place = buildOsmPlaceFromTags(`osm_${el.type}_${el.id}`, lat, lng, tags, "OpenStreetMap (Overpass)");
        if (place) parsed.push(place);
      }
      return { places: parsed, ok: true };
    } catch {
      // try next endpoint
    }
  }

  // Live fallback via official OpenStreetMap 0.6/map.json + cached OSM cells
  const placeMap = new Map<string, MarinduquePlace>();
  for (const cell of buildingTileCache.values()) {
    for (const p of cell.places || []) {
      placeMap.set(p.id, p);
    }
  }
  const sweepCenters: [number, number][] = fullIsland
    ? OSM_SWEEP_CENTERS
    : [[Math.max(13.17, Math.min(13.57, centerLat)), Math.max(121.80, Math.min(122.19, centerLng))]];
  const elements = await fetchOsmSweepRawElements(sweepCenters, fullIsland ? 0.013 : 0.014);
  if (elements.length) {
    const parsed = parseOsmCellData({ elements });
    for (const p of parsed.places) {
      placeMap.set(p.id, p);
    }
  }
  const places = Array.from(placeMap.values());
  return { places, ok: places.length > 0 };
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
    qBody = `way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|service|track)$"](${bbox});`;
  }
  if (!qBody) return [];

  const limit = envType === "roads_streets" ? 2500 : 400;
  const query = `[out:json][timeout:14];(${qBody});out geom ${limit};`;
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 6000);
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
      if (list.length) return list;
    } catch {
      // try next mirror
    }
  }

  // Fallback via official OpenStreetMap 0.6/map.json sweep + cached OSM cells
  if (envType === "roads_streets") {
    const roadMap = new Map<string, EnvFeature>();
    for (const cell of buildingTileCache.values()) {
      for (const st of cell.streets) {
        if (st.coords.length >= 2) {
          roadMap.set(st.id, {
            id: `roads_streets_${st.id}`,
            name: st.name,
            featureType: "roads_streets",
            coords: st.coords.map(([la, lo]) => [lo, la]),
            isPoint: false,
            isPolygon: false,
            source: "OpenStreetMap"
          });
        }
      }
    }
    if (roadMap.size < 40) {
      const elements = await fetchOsmSweepRawElements(OSM_SWEEP_CENTERS.slice(0, 6), 0.011);
      if (elements.length) {
        const parsed = parseOsmCellData({ elements });
        for (const st of parsed.streets) {
          if (st.coords.length >= 2) {
            roadMap.set(st.id, {
              id: `roads_streets_${st.id}`,
              name: st.name,
              featureType: "roads_streets",
              coords: st.coords.map(([la, lo]) => [lo, la]),
              isPoint: false,
              isPolygon: false,
              source: "OpenStreetMap"
            });
          }
        }
      }
    }
    return Array.from(roadMap.values());
  }

  const elements = await fetchOsmSweepRawElements(OSM_SWEEP_CENTERS.slice(0, 6), 0.011);
  if (!elements.length) return [];
  const nodeMap = new Map<number, [number, number]>();
  for (const el of elements) {
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      nodeMap.set(el.id, [el.lat, el.lon]);
    }
  }
  const fallbackList: EnvFeature[] = [];
  const seenIds = new Set<string>();
  for (const el of elements) {
    const t = el.tags || {};
    const match =
      (envType === "rivers_waterways" && (t.waterway === "river" || t.waterway === "stream")) ||
      (envType === "coastlines_beaches" && (t.natural === "beach" || t.natural === "coastline")) ||
      (envType === "parks_natural" && (t.leisure === "park" || t.natural === "wood" || t.natural === "peak" || t.landuse === "forest")) ||
      (envType === "barangay_boundaries" && t.boundary === "administrative" && t.admin_level === "10");
    if (!match) continue;
    const fId = `${envType}_${el.type}_${el.id}`;
    if (seenIds.has(fId)) continue;
    seenIds.add(fId);
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      fallbackList.push({ id: fId, name: t.name || "", featureType: envType, coords: [[el.lon, el.lat]], isPoint: true, isPolygon: false, source: "OpenStreetMap" });
    } else if (el.type === "way" && Array.isArray(el.nodes)) {
      const coords: [number, number][] = [];
      for (const nid of el.nodes) {
        const pt = nodeMap.get(nid);
        if (pt) coords.push([pt[1], pt[0]]);
      }
      if (coords.length >= 2) {
        const first = coords[0];
        const last = coords[coords.length - 1];
        const isClosed = coords.length >= 4 && Math.abs(first[0] - last[0]) < 1e-5 && Math.abs(first[1] - last[1]) < 1e-5;
        fallbackList.push({
          id: fId,
          name: t.name || "",
          featureType: envType,
          coords,
          isPoint: false,
          isPolygon: isClosed && envType !== "rivers_waterways",
          source: "OpenStreetMap"
        });
      }
    }
  }
  return fallbackList;
}

function stitchOsmOuterWays(segments: [number, number][][]): [number, number][][] {
  const closed: [number, number][][] = [];
  const open: [number, number][][] = [];
  const samePt = (a: [number, number], b: [number, number]) =>
    Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;

  for (const seg of segments) {
    if (seg.length < 2) continue;
    if (seg.length >= 4 && samePt(seg[0], seg[seg.length - 1])) {
      closed.push(seg);
    } else {
      open.push(seg.slice());
    }
  }

  let safety = 0;
  while (open.length > 0 && safety < 256) {
    safety++;
    let chain = open.shift()!;
    let merged = true;
    while (merged && open.length > 0) {
      merged = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];
      if (chain.length >= 4 && samePt(head, tail)) break;
      for (let i = 0; i < open.length; i++) {
        const cand = open[i];
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];
        if (samePt(tail, cHead)) {
          chain = chain.concat(cand.slice(1));
          open.splice(i, 1);
          merged = true;
          break;
        }
        if (samePt(tail, cTail)) {
          chain = chain.concat(cand.slice(0, -1).reverse());
          open.splice(i, 1);
          merged = true;
          break;
        }
        if (samePt(head, cTail)) {
          chain = cand.slice(0, -1).concat(chain);
          open.splice(i, 1);
          merged = true;
          break;
        }
        if (samePt(head, cHead)) {
          chain = cand.slice(1).reverse().concat(chain);
          open.splice(i, 1);
          merged = true;
          break;
        }
      }
    }
    if (chain.length >= 4 && samePt(chain[0], chain[chain.length - 1])) {
      closed.push(chain);
    } else if (chain.length >= 3) {
      closed.push(chain);
    }
  }
  return closed;
}

export async function fetchMunicipalityBoundaries(): Promise<MunicipalityBoundary[]> {
  const query = `[out:json][timeout:14];area["name"="Marinduque"]["admin_level"="4"]->.p;(relation["boundary"="administrative"]["admin_level"="6"](area.p););out geom;`;
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 6500);
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
        signal: ctrl.signal
      });
      clearTimeout(tid);
      if (!res.ok) continue;
      const json = (await res.json()) as OverpassResponse;
      const parsed: MunicipalityBoundary[] = [];
      for (const el of json.elements || []) {
        const name = el?.tags?.name;
        if (!name) continue;
        const rawSegments: [number, number][][] = [];
        for (const m of el.members || []) {
          if (m.role === "outer" && Array.isArray(m.geometry) && m.geometry.length >= 2) {
            rawSegments.push(m.geometry.map((pt) => [pt.lon, pt.lat]));
          }
        }
        const rings = stitchOsmOuterWays(rawSegments);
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
  for (const p of BASELINE_VERIFIED_PLACES) {
    if (p && p.name && typeof p.lat === "number" && typeof p.lng === "number") raw.push(p);
  }
  for (const s of stops || []) {
    if (!s || !s.name || typeof s.lat !== "number" || typeof s.lng !== "number") continue;
    const muni = s.municipality || nearestMunicipalityName(s.lat, s.lng);
    const brgyRaw = (s.barangay || "").trim();
    const brgyHasMuni = brgyRaw.toLowerCase().includes(muni.toLowerCase());
    const brgyPrefix =
      !brgyRaw || /^(brgy\.?|barangay)\s/i.test(brgyRaw) || brgyRaw.includes("/")
        ? brgyRaw
        : `Brgy. ${brgyRaw}`;
    const formattedAddress = brgyRaw
      ? brgyHasMuni
        ? `${brgyPrefix}, Marinduque`
        : `${brgyPrefix}, ${muni}, Marinduque`
      : `${muni}, Marinduque`;
    raw.push({
      id: "stop_place_" + s.id,
      name: s.name,
      category: "transportation_terminals",
      subCategory: s.kind === "port" || s.name.toLowerCase().includes("port") ? "Seaport / Ferry Terminal" : s.kind === "terminal" ? "Transport Terminal" : "Commuter Stop",
      municipality: muni,
      barangay: brgyRaw,
      address: formattedAddress,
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
      const sameId = Boolean(o.id && o.id === cand.id);
      const similarName = oKey === nKey || oKey.includes(nKey) || nKey.includes(oKey);
      return (sameId || similarName) && haversineKm(o.lat, o.lng, cand.lat, cand.lng) < 0.12;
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
  const seenNames = new Set<string>();

  const hasNearbySameCat = (cat: VerifiedHub["category"], lat: number, lng: number, name: string) => {
    const key = `${cat}:${name.toLowerCase().trim()}`;
    if (seenNames.has(key)) return true;
    return out.some(
      (h) => h.category === cat && haversineKm(h.lat, h.lng, lat, lng) < 0.08
    );
  };

  for (const s of stops || []) {
    const cat = classifyStopHub(s);
    if (!cat) continue;
    if (hasNearbySameCat(cat, s.lat, s.lng, s.name || "")) continue;
    seenNames.add(`${cat}:${(s.name || "").toLowerCase().trim()}`);
    out.push({ id: s.id, name: s.name, municipality: s.municipality || "", category: cat, lat: s.lat, lng: s.lng, stop: s });
  }
  for (const b of BASELINE_VERIFIED_HUBS) {
    if (hasNearbySameCat(b.category, b.lat, b.lng, b.name)) continue;
    seenNames.add(`${b.category}:${b.name.toLowerCase().trim()}`);
    out.push({
      id: b.id,
      name: b.name,
      municipality: b.municipality,
      category: b.category,
      lat: b.lat,
      lng: b.lng,
      stop: buildHubStopRecord(b)
    });
  }
  for (const t of adminTerminals || []) {
    if (!isAllowedMode(t.mode || "jeepney")) continue;
    const cat = t.mode === "ferry" ? "seaport" : t.mode === "tricycle" ? "tricycle" : "jeepney";
    if (hasNearbySameCat(cat, t.lat, t.lng, t.name || "")) continue;
    seenNames.add(`${cat}:${(t.name || "").toLowerCase().trim()}`);
    out.push({
      id: t.id,
      name: t.name,
      municipality: t.municipality || "",
      category: cat,
      lat: t.lat,
      lng: t.lng,
      stop: {
        id: t.id,
        name: t.name,
        lat: t.lat,
        lng: t.lng,
        barangay: t.barangay || "",
        municipality: t.municipality || "",
        kind: cat === "seaport" ? "port" : cat === "tricycle" ? "tricycle" : "terminal"
      }
    });
  }
  return out;
}

export function mergeEnvFeatureLists(baseList: EnvFeature[] = [], liveList: EnvFeature[] = []): EnvFeature[] {
  const out: EnvFeature[] = [...(baseList || [])];
  const seenIds = new Set(out.map((f) => f.id));
  for (const f of liveList || []) {
    if (!f || !f.coords || !f.coords.length || seenIds.has(f.id)) continue;
    const fName = (f.name || "").trim().toLowerCase();
    if (f.isPoint && fName) {
      const [lng, lat] = f.coords[0];
      const dupPoint = out.some((existing) => {
        if (!existing.isPoint || !existing.coords.length) return false;
        const eName = (existing.name || "").trim().toLowerCase();
        if (!eName) return false;
        const sameName = eName === fName || eName.includes(fName) || fName.includes(eName);
        return sameName && haversineKm(existing.coords[0][1], existing.coords[0][0], lat, lng) < 0.25;
      });
      if (dupPoint) continue;
    }
    seenIds.add(f.id);
    out.push(f);
  }
  return out;
}

export function getOfflineRegionsCatalog() {
  return OFFLINE_REGIONS_DEF;
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  category?: string;
  class?: string;
  type?: string;
  addresstype?: string;
  address?: {
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    quarter?: string;
    village?: string;
    hamlet?: string;
    town?: string;
    city?: string;
    municipality?: string;
    state?: string;
  };
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    district?: string;
    locality?: string;
    city?: string;
    county?: string;
    state?: string;
  };
}

const onlineGeocodeCache = new Map<string, { hits: SearchHit[]; ts: number }>();
const GEOCODE_CACHE_TTL_MS = 10 * 60 * 1000;

function iconForOsmType(cls: string, type: string): string {
  const c = (cls || "").toLowerCase();
  const t = (type || "").toLowerCase();
  if (t.includes("hospital") || t.includes("clinic") || t.includes("pharmacy")) return "🏥";
  if (t.includes("school") || t.includes("college") || t.includes("university")) return "🏫";
  if (t.includes("restaurant") || t.includes("cafe") || t.includes("fast_food") || t.includes("bakery")) return "🍽️";
  if (t.includes("hotel") || t.includes("resort") || t.includes("guest_house") || t.includes("motel")) return "🏨";
  if (t.includes("bank") || t.includes("atm")) return "🏦";
  if (t.includes("beach") || t.includes("island") || t.includes("peak") || t.includes("waterfall")) return "🌴";
  if (t.includes("ferry") || t.includes("pier") || t.includes("port") || t.includes("harbour")) return "⚓";
  if (t.includes("bus") || t.includes("terminal")) return "🚌";
  if (t.includes("church") || t.includes("worship") || t.includes("cathedral")) return "⛪";
  if (t.includes("townhall") || t.includes("government") || t.includes("police") || t.includes("fire")) return "🏛️";
  if (c === "shop" || t.includes("market") || t.includes("supermarket")) return "🛍️";
  if (c === "highway" || t.includes("road") || t.includes("street")) return "🛣️";
  if (t === "village" || t === "barangay" || t === "suburb" || t === "quarter" || t === "neighbourhood") return "🏘️";
  if (t === "hamlet" || t === "residential") return "🏡";
  if (c === "waterway" || t === "river" || t === "stream") return "🌊";
  return "📍";
}

function resolveMarinduqueMuni(raw: string | undefined, lat: number, lng: number): string {
  const low = normalizeSearchToken(raw || "");
  for (const [mName] of MUNI_CENTERS) {
    if (low.includes(normalizeSearchToken(mName))) return mName;
  }
  return nearestMunicipalityName(lat, lng);
}

function cleanGeocodeQuery(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\bsta\.?\s*cruz\b/gi, "Santa Cruz")
    .replace(/\bsto\.?\s*/gi, "Santo ")
    .replace(/\bbrgy\.?\b/gi, "Barangay")
    .replace(/\bmarsu\b/gi, "Marinduque State University")
    .replace(/\s+/g, " ");
  if (!/marinduque/i.test(cleaned)) return `${cleaned}, Marinduque, Philippines`;
  return cleaned;
}

/**
 * Live online geocoding strictly bounded to Marinduque (OpenStreetMap Nominatim with Photon fallback).
 * Every returned hit is validated to sit inside Marinduque's geographic bounds.
 */
export async function searchMarinduqueOnline(
  rawQuery: string,
  externalSignal?: AbortSignal
): Promise<{ hits: SearchHit[]; ok: boolean }> {
  const trimmed = (rawQuery || "").trim();
  if (trimmed.length < 2) return { hits: [], ok: true };

  const cacheKey = normalizeSearchToken(trimmed);
  const cached = onlineGeocodeCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < GEOCODE_CACHE_TTL_MS) {
    return { hits: cached.hits, ok: true };
  }

  const queryText = cleanGeocodeQuery(trimmed);
  const { minLat, maxLat, minLng, maxLng } = MARINDUQUE_BOUNDS;
  const viewbox = `${minLng},${maxLat},${maxLng},${minLat}`;

  const saveCache = (hits: SearchHit[]) => {
    onlineGeocodeCache.set(cacheKey, { hits, ts: Date.now() });
    if (onlineGeocodeCache.size > 60) {
      const oldest = onlineGeocodeCache.keys().next().value;
      if (oldest !== undefined) onlineGeocodeCache.delete(oldest);
    }
  };

  // Primary: OpenStreetMap Nominatim (bounded to Marinduque)
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 7500);
    const onAbort = () => ctrl.abort();
    externalSignal?.addEventListener("abort", onAbort, { once: true });

    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=ph` +
      `&bounded=1&viewbox=${encodeURIComponent(viewbox)}&limit=10&q=${encodeURIComponent(queryText)}`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: "application/json", "Accept-Language": "en,tl" },
        signal: ctrl.signal
      });
    } finally {
      clearTimeout(tid);
      externalSignal?.removeEventListener("abort", onAbort);
    }

    if (res.ok) {
      const rows = (await res.json()) as NominatimItem[];
      const hits: SearchHit[] = [];
      for (const item of rows || []) {
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        if (!isWithinMarinduqueBounds(lat, lng)) continue;
        const addr = item.address || {};
        const cls = item.category || item.class || "place";
        const typ = item.type || item.addresstype || "location";
        const primaryName =
          (item.name || "").trim() ||
          (item.display_name || "").split(",")[0]?.trim() ||
          trimmed;
        const muni = resolveMarinduqueMuni(
          addr.town || addr.municipality || addr.city || item.display_name,
          lat,
          lng
        );
        const brgy = (addr.village || addr.suburb || addr.quarter || addr.neighbourhood || addr.hamlet || "").trim();
        const typeLabel = prettyOsmTag(typ === "yes" ? cls : typ);
        const addrLine = [addr.road, brgy && brgy.toLowerCase() !== primaryName.toLowerCase() ? `Brgy. ${brgy}` : "", muni, "Marinduque"]
          .filter(Boolean)
          .join(", ");

        const placeObj: MarinduquePlace = {
          id: `nom_${item.place_id}`,
          name: primaryName,
          category: classifyOsmPlaceCategory({ [cls]: typ }) || "other_public_services",
          subCategory: typeLabel || "OpenStreetMap Location",
          municipality: muni,
          barangay: brgy,
          address: addrLine || `${muni}, Marinduque`,
          lat,
          lng,
          verificationStatus: "imported_unverified",
          source: "OpenStreetMap Nominatim",
          lastVerifiedDate: "Live OSM Geocode"
        };

        hits.push({
          kind: "online",
          id: `nom_${item.place_id}`,
          title: primaryName,
          subtitle: `${typeLabel || "Location"} · ${brgy && brgy.toLowerCase() !== primaryName.toLowerCase() ? `Brgy. ${brgy}, ` : ""}${muni}`,
          icon: iconForOsmType(cls, typ),
          lat,
          lng,
          municipality: muni,
          barangay: brgy || undefined,
          place: placeObj,
          sourceLabel: "OSM Live",
          isVerifiedCoord: true,
          score: 52
        });
      }
      saveCache(hits);
      return { hits, ok: true };
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError" && externalSignal?.aborted) {
      return { hits: [], ok: false };
    }
  }

  // Fallback: Komoot Photon geocoder (bounded to Marinduque)
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 7500);
    const onAbort = () => ctrl.abort();
    externalSignal?.addEventListener("abort", onAbort, { once: true });

    const url =
      `https://photon.komoot.io/api/?q=${encodeURIComponent(queryText)}` +
      `&bbox=${minLng},${minLat},${maxLng},${maxLat}&limit=8&lat=13.395&lon=121.955`;
    let res: Response;
    try {
      res = await fetch(url, { headers: { Accept: "application/json" }, signal: ctrl.signal });
    } finally {
      clearTimeout(tid);
      externalSignal?.removeEventListener("abort", onAbort);
    }

    if (res.ok) {
      const json = (await res.json()) as { features?: PhotonFeature[] };
      const hits: SearchHit[] = [];
      for (const feat of json.features || []) {
        const coords = feat.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const [lng, lat] = coords;
        if (!isWithinMarinduqueBounds(lat, lng)) continue;
        const pr = feat.properties || {};
        const primaryName = (pr.name || pr.street || "").trim();
        if (!primaryName) continue;
        const cls = pr.osm_key || "place";
        const typ = pr.osm_value || "location";
        const muni = resolveMarinduqueMuni(pr.city || pr.county || pr.district, lat, lng);
        const brgy = (pr.locality || pr.district || "").trim();
        const typeLabel = prettyOsmTag(typ === "yes" ? cls : typ);
        const id = `ph_${pr.osm_type || "n"}_${pr.osm_id || `${lat.toFixed(5)}_${lng.toFixed(5)}`}`;

        const placeObj: MarinduquePlace = {
          id,
          name: primaryName,
          category: classifyOsmPlaceCategory({ [cls]: typ }) || "other_public_services",
          subCategory: typeLabel || "OpenStreetMap Location",
          municipality: muni,
          barangay: brgy,
          address: [pr.street, brgy && brgy.toLowerCase() !== primaryName.toLowerCase() ? `Brgy. ${brgy}` : "", muni, "Marinduque"]
            .filter(Boolean)
            .join(", "),
          lat,
          lng,
          verificationStatus: "imported_unverified",
          source: "OpenStreetMap Photon",
          lastVerifiedDate: "Live OSM Geocode"
        };

        hits.push({
          kind: "online",
          id,
          title: primaryName,
          subtitle: `${typeLabel || "Location"} · ${brgy && brgy.toLowerCase() !== primaryName.toLowerCase() ? `Brgy. ${brgy}, ` : ""}${muni}`,
          icon: iconForOsmType(cls, typ),
          lat,
          lng,
          municipality: muni,
          barangay: brgy || undefined,
          place: placeObj,
          sourceLabel: "OSM Live",
          isVerifiedCoord: true,
          score: 50
        });
      }
      saveCache(hits);
      return { hits, ok: true };
    }
  } catch {
    // offline or blocked
  }

  return { hits: [], ok: false };
}

