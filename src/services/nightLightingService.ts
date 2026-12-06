import { OVERPASS_ENDPOINTS } from "../constants/marinduque";
import type { OsmStreetLampCache, OsmStreetLampNode } from "../types/nightVision";
import {
  isValidMarinduqueLightingCoord,
  resolveNearestBarangay
} from "./nightVisionEngine";

const OVERPASS_TIMEOUT_MS = 9000;
export const OSM_LAMPS_CACHE_TTL_MS = 6 * 3600_000; // 6 hours

interface OverpassElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

/**
 * Pure parser converting an Overpass API JSON payload of real OpenStreetMap
 * `highway=street_lamp` nodes and `highway` ways tagged `lit=yes` into validated
 * Marinduque lighting nodes. Never fabricates entries.
 */
export function parseOsmStreetLampResponse(
  raw: unknown,
  fetchedAtMs: number
): { lampNodes: OsmStreetLampNode[]; litWayCount: number } {
  if (!raw || typeof raw !== "object") return { lampNodes: [], litWayCount: 0 };
  const elements = (raw as { elements?: unknown }).elements;
  if (!Array.isArray(elements)) return { lampNodes: [], litWayCount: 0 };

  const lampNodes: OsmStreetLampNode[] = [];
  const seen = new Set<string>();
  let litWayCount = 0;

  for (const elRaw of elements) {
    if (!elRaw || typeof elRaw !== "object") continue;
    const el = elRaw as OverpassElement;
    const elType = el.type;
    const elId = typeof el.id === "number" ? el.id : null;
    if (!elId || (elType !== "node" && elType !== "way")) continue;

    const lat = elType === "node" ? el.lat : el.center?.lat;
    const lng = elType === "node" ? el.lon : el.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    if (!isValidMarinduqueLightingCoord(lat, lng)) continue;

    const key = `${elType}:${elId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isLamp = elType === "node" && el.tags?.highway === "street_lamp";
    const isLitWay = elType === "way" && el.tags?.lit === "yes";
    if (!isLamp && !isLitWay) continue;
    if (isLitWay) litWayCount += 1;

    const nearest = resolveNearestBarangay(lat, lng);
    lampNodes.push({
      id: key,
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
      municipality: nearest.municipality,
      barangay: nearest.barangay,
      kind: isLamp ? "street_lamp" : "lit_road_midpoint",
      sourceTag: isLamp ? "OSM highway=street_lamp" : `OSM highway=${el.tags?.highway || "road"} lit=yes`,
      fetchedAtMs
    });

    if (lampNodes.length >= 600) break;
  }

  return { lampNodes, litWayCount };
}

/**
 * Lazily fetches real mapped streetlights (`highway=street_lamp`) and lit road segments
 * (`lit=yes`) across Marinduque from public OpenStreetMap Overpass API mirrors.
 * Returns an honest empty/error cache record if OSM has no records or mirrors time out.
 */
export async function fetchOsmStreetLampsForMarinduque(): Promise<OsmStreetLampCache> {
  const nowMs = Date.now();
  const query = [
    "[out:json][timeout:8];",
    "(",
    '  node["highway"="street_lamp"](13.16,121.77,13.60,122.20);',
    '  way["highway"]["lit"="yes"](13.16,121.77,13.60,122.20);',
    ");",
    "out center 500;"
  ].join("");

  let lastError = "Overpass mirror did not respond within timeout.";

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json"
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal
      });
      window.clearTimeout(timer);
      if (!resp.ok) {
        lastError = `HTTP ${resp.status} from ${new URL(endpoint).hostname}`;
        continue;
      }
      const json: unknown = await resp.json();
      const { lampNodes, litWayCount } = parseOsmStreetLampResponse(json, nowMs);
      return {
        fetchedAtMs: nowMs,
        endpointUsed: endpoint,
        lampNodes,
        litWayCount,
        status: lampNodes.length > 0 ? "ok" : "empty",
        errorMessage: null
      };
    } catch (err) {
      window.clearTimeout(timer);
      lastError =
        err instanceof Error && err.name === "AbortError"
          ? `Timeout on ${new URL(endpoint).hostname}`
          : err instanceof Error
            ? err.message
            : "Network error querying OpenStreetMap Overpass.";
    }
  }

  return {
    fetchedAtMs: nowMs,
    endpointUsed: OVERPASS_ENDPOINTS[0],
    lampNodes: [],
    litWayCount: 0,
    status: "error",
    errorMessage: lastError
  };
}
