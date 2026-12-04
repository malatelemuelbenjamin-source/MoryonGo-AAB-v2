import type { IslandSettlement, MunicipalityData, StopData } from "../types/moryon";
import { normalizeSearchToken } from "../utils/geoMath";

interface SeedSettlement {
  name: string;
  kind: IslandSettlement["kind"];
  municipality: string;
  lat: number;
  lng: number;
}

// Curated verified baseline coordinates for Marinduque barangays, poblacions, ports, and notable subdivisions/sitios
// Live OpenStreetMap Overpass queries automatically enrich and override these with full polygon/centroid data when online.
export const BASELINE_MARINDUQUE_SETTLEMENTS: SeedSettlement[] = [
  // Boac
  { name: "San Miguel (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4468, lng: 121.8414 },
  { name: "Mataas na Bayan (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4488, lng: 121.8422 },
  { name: "Malusak (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4452, lng: 121.8404 },
  { name: "Mercado (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4472, lng: 121.8396 },
  { name: "Murallon (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4442, lng: 121.8418 },
  { name: "Isok I (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4498, lng: 121.8439 },
  { name: "Isok II Poblacion (Kalamias)", kind: "barangay", municipality: "Boac", lat: 13.4521, lng: 121.8452 },
  { name: "Tampus (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4461, lng: 121.8448 },
  { name: "Santol", kind: "barangay", municipality: "Boac", lat: 13.4556, lng: 121.8468 },
  { name: "Tanza", kind: "barangay", municipality: "Boac", lat: 13.4535, lng: 121.8395 },
  { name: "Bangbangalon", kind: "barangay", municipality: "Boac", lat: 13.4426, lng: 121.8452 },
  { name: "Bantad", kind: "barangay", municipality: "Boac", lat: 13.4424, lng: 121.8528 },
  { name: "Poras", kind: "barangay", municipality: "Boac", lat: 13.4395, lng: 121.8428 },
  { name: "Laylay", kind: "barangay", municipality: "Boac", lat: 13.4408, lng: 121.8256 },
  { name: "Lupac", kind: "barangay", municipality: "Boac", lat: 13.4508, lng: 121.8336 },
  { name: "Tabi", kind: "barangay", municipality: "Boac", lat: 13.4578, lng: 121.8405 },
  { name: "Pawa", kind: "barangay", municipality: "Boac", lat: 13.4418, lng: 121.8365 },
  { name: "Balaring", kind: "barangay", municipality: "Boac", lat: 13.4368, lng: 121.8285 },
  { name: "Caganhao", kind: "barangay", municipality: "Boac", lat: 13.4285, lng: 121.8274 },
  { name: "Ihatub", kind: "barangay", municipality: "Boac", lat: 13.4215, lng: 121.8305 },
  { name: "Amoingon", kind: "barangay", municipality: "Boac", lat: 13.4045, lng: 121.8255 },
  { name: "Cawit", kind: "barangay", municipality: "Boac", lat: 13.3888, lng: 121.8245 },
  { name: "Buliasnin", kind: "barangay", municipality: "Boac", lat: 13.4472, lng: 121.8555 },
  { name: "Balogo", kind: "barangay", municipality: "Boac", lat: 13.4375, lng: 121.8625 },
  { name: "Duyay", kind: "barangay", municipality: "Boac", lat: 13.4328, lng: 121.8745 },
  { name: "Poctoy", kind: "barangay", municipality: "Boac", lat: 13.4365, lng: 121.8825 },
  { name: "Mainit", kind: "barangay", municipality: "Boac", lat: 13.4445, lng: 121.8785 },
  { name: "Tabigue", kind: "barangay", municipality: "Boac", lat: 13.4125, lng: 121.8388 },
  { name: "Maybo", kind: "barangay", municipality: "Boac", lat: 13.4188, lng: 121.8485 },
  { name: "Bunganay", kind: "barangay", municipality: "Boac", lat: 13.4322, lng: 121.8398 },
  { name: "Mahinhin", kind: "barangay", municipality: "Boac", lat: 13.4275, lng: 121.8492 },
  { name: "San Miguel Villa", kind: "subdivision", municipality: "Boac", lat: 13.4492, lng: 121.8475 },
  { name: "Don Luis Hidalgo Village", kind: "subdivision", municipality: "Boac", lat: 13.4442, lng: 121.8548 },
  { name: "Villa Socorro", kind: "subdivision", municipality: "Boac", lat: 13.4526, lng: 121.8424 },

  // Mogpog
  { name: "Gitnang Bayan (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4744, lng: 121.8608 },
  { name: "Dulong Bayan (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4765, lng: 121.8595 },
  { name: "Market Site (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4732, lng: 121.8624 },
  { name: "Villa Mendez (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4754, lng: 121.8635 },
  { name: "Nangka I", kind: "barangay", municipality: "Mogpog", lat: 13.4705, lng: 121.8648 },
  { name: "Nangka II", kind: "barangay", municipality: "Mogpog", lat: 13.4678, lng: 121.8672 },
  { name: "Balanacan", kind: "barangay", municipality: "Mogpog", lat: 13.5322, lng: 121.8655 },
  { name: "Guisian", kind: "barangay", municipality: "Mogpog", lat: 13.5245, lng: 121.8748 },
  { name: "Laon", kind: "barangay", municipality: "Mogpog", lat: 13.5162, lng: 121.8628 },
  { name: "Janagdong", kind: "barangay", municipality: "Mogpog", lat: 13.5048, lng: 121.8585 },
  { name: "Ino", kind: "barangay", municipality: "Mogpog", lat: 13.4915, lng: 121.8572 },
  { name: "Mendez", kind: "barangay", municipality: "Mogpog", lat: 13.4825, lng: 121.8622 },
  { name: "Mataas na Bayan", kind: "barangay", municipality: "Mogpog", lat: 13.4792, lng: 121.8685 },
  { name: "Bintakay", kind: "barangay", municipality: "Mogpog", lat: 13.5125, lng: 121.8942 },
  { name: "Sumangga", kind: "barangay", municipality: "Mogpog", lat: 13.4955, lng: 121.8725 },
  { name: "Magapua", kind: "barangay", municipality: "Mogpog", lat: 13.4875, lng: 121.8795 },
  { name: "Capayang", kind: "barangay", municipality: "Mogpog", lat: 13.4842, lng: 121.8935 },
  { name: "Argao", kind: "barangay", municipality: "Mogpog", lat: 13.5415, lng: 121.8965 },
  { name: "Silangan", kind: "barangay", municipality: "Mogpog", lat: 13.5435, lng: 121.9285 },
  { name: "Sayao", kind: "barangay", municipality: "Mogpog", lat: 13.5365, lng: 121.9465 },
  { name: "Butansapa", kind: "barangay", municipality: "Mogpog", lat: 13.4655, lng: 121.8775 },
  { name: "Paye", kind: "barangay", municipality: "Mogpog", lat: 13.4622, lng: 121.8865 },

  // Santa Cruz
  { name: "Maharlika Poblacion (1st Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4775, lng: 122.0278 },
  { name: "Bagong Silang Poblacion (2nd Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4792, lng: 122.0298 },
  { name: "Banahaw Poblacion (3rd Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4755, lng: 122.0265 },
  { name: "Pag-asa Poblacion (4th Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4748, lng: 122.0312 },
  { name: "Lapu-lapu Poblacion (5th Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4805, lng: 122.0262 },
  { name: "Buyabod", kind: "barangay", municipality: "Santa Cruz", lat: 13.4765, lng: 122.0528 },
  { name: "Maniwaya", kind: "barangay", municipality: "Santa Cruz", lat: 13.5325, lng: 122.1215 },
  { name: "Mongpong", kind: "barangay", municipality: "Santa Cruz", lat: 13.5165, lng: 122.1425 },
  { name: "Polo", kind: "barangay", municipality: "Santa Cruz", lat: 13.5125, lng: 122.0965 },
  { name: "Landy", kind: "barangay", municipality: "Santa Cruz", lat: 13.4848, lng: 122.0125 },
  { name: "Napo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4958, lng: 121.9985 },
  { name: "Dolores", kind: "barangay", municipality: "Santa Cruz", lat: 13.5105, lng: 121.9815 },
  { name: "Botilao", kind: "barangay", municipality: "Santa Cruz", lat: 13.5245, lng: 121.9645 },
  { name: "Lusok", kind: "barangay", municipality: "Santa Cruz", lat: 13.4695, lng: 122.0365 },
  { name: "Tamayo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4622, lng: 122.0338 },
  { name: "Tawiran", kind: "barangay", municipality: "Santa Cruz", lat: 13.4702, lng: 122.0185 },
  { name: "Hupi", kind: "barangay", municipality: "Santa Cruz", lat: 13.4485, lng: 122.0435 },
  { name: "Matalaba", kind: "barangay", municipality: "Santa Cruz", lat: 13.4355, lng: 122.0545 },
  { name: "Masaguisi", kind: "barangay", municipality: "Santa Cruz", lat: 13.4215, lng: 122.0635 },
  { name: "Aturan", kind: "barangay", municipality: "Santa Cruz", lat: 13.4575, lng: 122.0085 },
  { name: "Balogo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4718, lng: 122.0462 },

  // Torrijos
  { name: "Poblacion", kind: "barangay", municipality: "Torrijos", lat: 13.3212, lng: 122.0835 },
  { name: "Poctoy", kind: "barangay", municipality: "Torrijos", lat: 13.3288, lng: 122.0942 },
  { name: "Malibago", kind: "barangay", municipality: "Torrijos", lat: 13.3095, lng: 122.0785 },
  { name: "Tigwi", kind: "barangay", municipality: "Torrijos", lat: 13.2855, lng: 122.0695 },
  { name: "Marlangga", kind: "barangay", municipality: "Torrijos", lat: 13.2715, lng: 122.0555 },
  { name: "Matuyatuya", kind: "barangay", municipality: "Torrijos", lat: 13.3595, lng: 122.0925 },
  { name: "Dampulan", kind: "barangay", municipality: "Torrijos", lat: 13.3465, lng: 122.0885 },
  { name: "Sibuyao", kind: "barangay", municipality: "Torrijos", lat: 13.3815, lng: 122.0865 },
  { name: "Suha", kind: "barangay", municipality: "Torrijos", lat: 13.3385, lng: 122.0755 },
  { name: "Cabuyo", kind: "barangay", municipality: "Torrijos", lat: 13.2965, lng: 122.0765 },
  { name: "Bonliw", kind: "barangay", municipality: "Torrijos", lat: 13.3685, lng: 122.0995 },
  { name: "Cagpo", kind: "barangay", municipality: "Torrijos", lat: 13.3315, lng: 122.0625 },
  { name: "Mabuhay", kind: "barangay", municipality: "Torrijos", lat: 13.3495, lng: 122.0695 },

  // Buenavista
  { name: "Barangay I (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2548, lng: 121.9432 },
  { name: "Barangay II (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2558, lng: 121.9448 },
  { name: "Barangay III (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2535, lng: 121.9452 },
  { name: "Barangay IV (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2528, lng: 121.9422 },
  { name: "Daykitin", kind: "barangay", municipality: "Buenavista", lat: 13.2685, lng: 121.9305 },
  { name: "Caigangan", kind: "barangay", municipality: "Buenavista", lat: 13.2745, lng: 121.9195 },
  { name: "Libas", kind: "barangay", municipality: "Buenavista", lat: 13.2635, lng: 121.9375 },
  { name: "Malbog", kind: "barangay", municipality: "Buenavista", lat: 13.2662, lng: 121.9542 },
  { name: "Yook", kind: "barangay", municipality: "Buenavista", lat: 13.2375, lng: 121.9615 },
  { name: "Tungib-Lipata", kind: "barangay", municipality: "Buenavista", lat: 13.2255, lng: 121.9765 },
  { name: "Sihi", kind: "barangay", municipality: "Buenavista", lat: 13.2415, lng: 121.9785 },
  { name: "Bagtingon", kind: "barangay", municipality: "Buenavista", lat: 13.2595, lng: 121.9665 },
  { name: "Bagacay", kind: "barangay", municipality: "Buenavista", lat: 13.2335, lng: 121.9925 },

  // Gasan
  { name: "Barangay I (Pob.)", kind: "barangay", municipality: "Gasan", lat: 13.3266, lng: 121.8473 },
  { name: "Barangay II (Pob.)", kind: "barangay", municipality: "Gasan", lat: 13.3282, lng: 121.8482 },
  { name: "Barangay III (Pob.)", kind: "barangay", municipality: "Gasan", lat: 13.3248, lng: 121.8465 },
  { name: "Dili", kind: "barangay", municipality: "Gasan", lat: 13.3385, lng: 121.8425 },
  { name: "Antipolo", kind: "barangay", municipality: "Gasan", lat: 13.3485, lng: 121.8365 },
  { name: "Masiga", kind: "barangay", municipality: "Gasan", lat: 13.3602, lng: 121.8258 },
  { name: "Bacong-bacong", kind: "barangay", municipality: "Gasan", lat: 13.3715, lng: 121.8235 },
  { name: "Pangi", kind: "barangay", municipality: "Gasan", lat: 13.3145, lng: 121.8535 },
  { name: "Matandang Gasan", kind: "barangay", municipality: "Gasan", lat: 13.3185, lng: 121.8565 },
  { name: "Dawis", kind: "barangay", municipality: "Gasan", lat: 13.3045, lng: 121.8635 },
  { name: "Tiguion", kind: "barangay", municipality: "Gasan", lat: 13.2965, lng: 121.8745 },
  { name: "Pingan", kind: "barangay", municipality: "Gasan", lat: 13.2855, lng: 121.8865 },
  { name: "Bahi", kind: "barangay", municipality: "Gasan", lat: 13.2775, lng: 121.9015 },
  { name: "Banuyo", kind: "barangay", municipality: "Gasan", lat: 13.3125, lng: 121.8725 },
  { name: "Tapuyan", kind: "barangay", municipality: "Gasan", lat: 13.3325, lng: 121.8645 },
  { name: "Bangbang", kind: "barangay", municipality: "Gasan", lat: 13.3395, lng: 121.8595 }
];

// Generate deterministic non-overlapping offsets around municipality sub-zones ONLY when a PSGC barangay
// is not yet matched by OSM live settlements, stops, or curated baseline coordinates so every PSGC barangay
// remains discoverable & visibly plotted inside its true municipality.
function deterministicPsgcAnchor(
  municipalityName: string,
  idxInMuni: number,
  totalInMuni: number,
  seed: SeedSettlement | undefined
): { lat: number; lng: number } {
  const mLat = seed?.lat ?? 13.4466;
  const mLng = seed?.lng ?? 121.8417;
  const ring = Math.floor(idxInMuni / 8) + 1;
  const angle = ((idxInMuni % 8) / Math.max(1, Math.min(8, totalInMuni))) * Math.PI * 2 + ring * 0.42;
  const radLat = 0.0042 + ring * 0.0036;
  const radLng = 0.0048 + ring * 0.0042;
  return {
    lat: mLat + Math.sin(angle) * radLat,
    lng: mLng + Math.cos(angle) * radLng
  };
}

export function buildMergedIslandSettlements(params: {
  osmSettlements: IslandSettlement[];
  cellSettlements: IslandSettlement[];
  municipalities: MunicipalityData[];
  stops: StopData[];
}): IslandSettlement[] {
  const { osmSettlements, cellSettlements, municipalities, stops } = params;
  const byKey = new Map<string, IslandSettlement>();

  const makeKey = (name: string, muni: string, kind: string) =>
    `${kind}:${normalizeSearchToken(name)}:${normalizeSearchToken(muni)}`;

  const townCenterMap = new Map<string, SeedSettlement>();
  for (const s of BASELINE_MARINDUQUE_SETTLEMENTS) {
    if (s.name.includes("(Pob.)") || s.name === "Poblacion") {
      if (!townCenterMap.has(s.municipality)) townCenterMap.set(s.municipality, s);
    }
    const id = `seed_${normalizeSearchToken(s.municipality)}_${normalizeSearchToken(s.name)}`.replace(/\s+/g, "_");
    byKey.set(makeKey(s.name, s.municipality, s.kind), {
      id,
      name: s.name,
      kind: s.kind,
      municipality: s.municipality,
      barangay: s.kind === "barangay" ? s.name : undefined,
      lat: s.lat,
      lng: s.lng,
      source: "MoryonGo Curated Gazetteer"
    });
  }

  for (const st of stops || []) {
    if (!st.barangay || typeof st.lat !== "number" || typeof st.lng !== "number") continue;
    const muni = st.municipality || "Boac";
    const key = makeKey(st.barangay, muni, "barangay");
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: `stop_brgy_${st.id}`,
        name: st.barangay,
        kind: "barangay",
        municipality: muni,
        barangay: st.barangay,
        lat: st.lat,
        lng: st.lng,
        source: "MoryonGo Verified Stop"
      });
    }
  }

  // Merge all 218 PSGC barangays from barangays.json so none are missing
  for (const m of municipalities || []) {
    const list = m.barangays || [];
    const anchor = townCenterMap.get(m.name);
    list.forEach((b, idx) => {
      const bName = typeof b === "string" ? b : b?.name || "";
      if (!bName) return;
      const key = makeKey(bName, m.name, "barangay");
      const baseOnly = normalizeSearchToken(bName.replace(/\(pob\.?\)/gi, ""));
      const altMatch = Array.from(byKey.values()).some(
        (existing) =>
          existing.municipality.toLowerCase() === m.name.toLowerCase() &&
          existing.kind === "barangay" &&
          normalizeSearchToken(existing.name.replace(/\(pob\.?\)/gi, "")) === baseOnly
      );
      if (!byKey.has(key) && !altMatch) {
        const pt = deterministicPsgcAnchor(m.name, idx, list.length, anchor);
        byKey.set(key, {
          id: b.id || `psgc_${m.name}_${bName}`,
          name: bName,
          kind: "barangay",
          municipality: m.name,
          barangay: bName,
          lat: pt.lat,
          lng: pt.lng,
          source: "PSGC Marinduque Directory"
        });
      }
    });
  }

  // Live OSM settlements (island-wide + zoomed cells) ALWAYS take highest precedence with real coordinates & polygons
  for (const live of [...(osmSettlements || []), ...(cellSettlements || [])]) {
    if (!live?.name || typeof live.lat !== "number" || typeof live.lng !== "number") continue;
    const key = makeKey(live.name, live.municipality, live.kind);
    const prev = byKey.get(key);
    byKey.set(key, {
      ...live,
      polygon: live.polygon?.length ? live.polygon : prev?.polygon
    });
  }

  return Array.from(byKey.values());
}
