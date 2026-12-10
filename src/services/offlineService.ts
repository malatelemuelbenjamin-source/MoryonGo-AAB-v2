import { OFFLINE_REGIONS_DEF, OFFLINE_TILE_CACHE_NAME } from "../constants/marinduque";
import type { OfflineDirectoryMeta, OfflineRegionDef, OfflineRegionStatus } from "../types/moryon";

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

const offlineDownloadAbort: Record<string, boolean> = {};

export function computeRegionTileCoords(region: OfflineRegionDef): TileCoord[] {
  const coords: TileCoord[] = [];
  for (let z = region.minZoom; z <= region.maxZoom; z++) {
    const n = Math.pow(2, z);
    const xMin = Math.floor(((region.minLng + 180) / 360) * n);
    const xMax = Math.floor(((region.maxLng + 180) / 360) * n);
    const latToY = (lat: number) =>
      Math.floor(
        ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n
      );
    const yMin = latToY(region.maxLat);
    const yMax = latToY(region.minLat);
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        coords.push({ z, x, y });
      }
    }
  }
  return coords;
}

// Strictly compliant Esri ArcGIS tile URL (never tile.openstreetmap.org)
export function offlineTileUrlFor(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
}

export function getOfflineAvailabilityInfo(
  offlineRegionState: Record<string, OfflineRegionStatus>,
  offlineDirectoryMeta: OfflineDirectoryMeta | null,
  fil: boolean
): { hasOfflineTiles: boolean; headline: string; detail: string } {
  const regions = Object.values(offlineRegionState || {});
  const readyRegions = regions.filter((r) => r && r.status === "downloaded" && (r.downloadedTiles || 0) > 0);
  const totalTiles = readyRegions.reduce((acc, r) => acc + (r.downloadedTiles || 0), 0);
  const hasDir = !!offlineDirectoryMeta;
  if (readyRegions.length > 0) {
    return {
      hasOfflineTiles: true,
      headline: fil
        ? `${readyRegions.length} offline na rehiyon · ${totalTiles} naka-cache na tile`
        : `${readyRegions.length} offline region${readyRegions.length === 1 ? "" : "s"} · ${totalTiles} cached tiles`,
      detail: fil
        ? "Gumagana ang vector map at mga na-download na tile kahit walang internet."
        : "Vector coastline plus downloaded regional tiles are ready for low-signal travel."
    };
  }
  return {
    hasOfflineTiles: false,
    headline: fil
      ? "Vector outline lang · Wala pang naka-download na tile"
      : "Vector outline only · No offline map tiles downloaded yet",
    detail: hasDir
      ? fil
        ? "Naka-cache ang direktoryo ng ruta at barangay; mag-download ng rehiyon sa Offline Maps para sa detalyadong mapa."
        : "Transit routes & barangay directory are cached locally; download a region in Offline Maps for offline street tiles."
      : fil
        ? "Magaang offline vector view ng 6 bayan. Mag-download ng rehiyon sa Offline Maps para sa detalyadong kalsada."
        : "Lightweight Marinduque vector view of 6 towns. Download regions in Offline Maps for offline road tiles."
  };
}

export async function downloadOfflineRegion(params: {
  regionId: string;
  prevStatus?: OfflineRegionStatus;
  onProgress: (next: OfflineRegionStatus) => void;
  onComplete: (nameEn: string) => void;
}): Promise<void> {
  const { regionId, prevStatus, onProgress, onComplete } = params;
  const def = OFFLINE_REGIONS_DEF.find((r) => r.id === regionId);
  if (!def) return;

  const coords = computeRegionTileCoords(def);
  offlineDownloadAbort[regionId] = false;
  const resumeStartIdx = prevStatus?.status === "paused" ? Math.min(coords.length, prevStatus.downloadedTiles || 0) : 0;
  let downloadedCount = prevStatus?.status === "paused" ? prevStatus.downloadedTiles || 0 : 0;
  let bytes = prevStatus?.status === "paused" ? prevStatus.bytes || 0 : 0;
  let failedCount = 0;

  onProgress({
    status: "downloading",
    totalTiles: coords.length,
    downloadedTiles: downloadedCount,
    bytes,
    updatedAtMs: Date.now()
  });

  let cache: Cache | null = null;
  try {
    if ("caches" in window) {
      cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
    }
  } catch {
    // ignore Cache API error
  }

  for (let i = resumeStartIdx; i < coords.length; i++) {
    if (offlineDownloadAbort[regionId]) {
      onProgress({
        status: "paused",
        totalTiles: coords.length,
        downloadedTiles: downloadedCount,
        bytes,
        updatedAtMs: Date.now()
      });
      return;
    }
    const { z, x, y } = coords[i];
    const url = offlineTileUrlFor(z, x, y);
    try {
      const res = await fetch(url, { mode: "cors" });
      if (res && res.ok) {
        const clone = res.clone();
        const blob = await res.blob();
        if (blob.size > 0) {
          bytes += blob.size;
        }
        if (cache) await cache.put(url, clone);
        downloadedCount += 1;
      } else {
        failedCount += 1;
      }
    } catch {
      failedCount += 1;
    }
    const processed = i + 1;
    if (processed % 6 === 0 || processed === coords.length) {
      const completedAll = processed === coords.length && failedCount === 0 && downloadedCount > 0;
      onProgress({
        status: completedAll ? "downloaded" : processed === coords.length ? "paused" : "downloading",
        totalTiles: coords.length,
        downloadedTiles: downloadedCount,
        bytes,
        updatedAtMs: Date.now()
      });
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  if (downloadedCount > 0 && failedCount === 0) {
    onComplete(def.nameEn);
  }
}

export function abortOfflineRegionDownload(regionId: string): void {
  offlineDownloadAbort[regionId] = true;
}

export async function removeOfflineRegionTiles(regionId: string): Promise<void> {
  offlineDownloadAbort[regionId] = true;
  const def = OFFLINE_REGIONS_DEF.find((r) => r.id === regionId);
  if (def && "caches" in window) {
    try {
      const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
      for (const { z, x, y } of computeRegionTileCoords(def)) {
        await cache.delete(offlineTileUrlFor(z, x, y));
      }
    } catch {
      // ignore Cache API error
    }
  }
}

export async function clearOfflineTileCache(): Promise<void> {
  Object.keys(offlineDownloadAbort).forEach((k) => {
    offlineDownloadAbort[k] = true;
  });
  if ("caches" in window) {
    try {
      await caches.delete(OFFLINE_TILE_CACHE_NAME);
    } catch {
      // ignore Cache API error
    }
  }
}
