import type {
  MapLayerDef,
  MapStyleId,
  OfflineRegionDef,
  PlaceVerificationStatus,
  TransportMode,
  UserPrefs,
  VerificationStatus
} from "../types/moryon";

export const STORAGE_KEYS = {
  prefs: "moryongo.prefs.v2",
  driver: "moryongo.driver.v2",
  fares: "moryongo.fares.v2",
  posts: "moryongo.posts.v2",
  savedPlaces: "moryongo.places.v2",
  savedRoutes: "moryongo.routes.v2",
  savedTrips: "moryongo.trips.v2",
  rideReports: "moryongo.rideReports.v2",
  routeIssues: "moryongo.routeIssues.v2",
  gpsTrips: "moryongo.gpsTrips.v2",
  adminRoutes: "moryongo.adminRoutes.v2",
  adminTerminals: "moryongo.adminTerminals.v2",
  auditLogs: "moryongo.auditLogs.v2",
  savedRouteAliases: "moryongo.routeAliases.v2",
  recentDestinations: "moryongo.recentDests.v2",
  offlineDirectory: "moryongo.offlineDir.v1",
  offlineRegions: "moryongo.offlineRegions.v1",
  mapLayers: "moryongo.mapLayers.v3",
  osmSettlements: "moryongo.osmSettlements.v1",
  adminPlaces: "moryongo.adminPlaces.v1",
  placeCorrections: "moryongo.placeCorrections.v1",
  liveSessionCheckpoint: "moryongo.liveSessionCheckpoint.v1",
  trackingHistory: "moryongo.trackingHistory.v1",
  trackingPrefs: "moryongo.trackingPrefs.v1",
  monitorRole: "moryongo.monitorRole.v1",
  weatherCache: "moryongo.weatherCache.v1",
  weatherLayers: "moryongo.weatherLayers.v1",
  weatherNotifPrefs: "moryongo.weatherNotifPrefs.v1",
  weatherNotifications: "moryongo.weatherNotifications.v1",
  weatherAdminNotices: "moryongo.weatherAdminNotices.v1",
  weatherSelectedMuni: "moryongo.weatherSelectedMuni.v1",
  weatherAlertHistory: "moryongo.weatherAlertHistory.v1",
  solarVisionCache: "moryongo.solarVisionCache.v1",
  solarVisionPrefs: "moryongo.solarVisionPrefs.v1",
  heatVisionPrefs: "moryongo.heatVisionPrefs.v1",
  nightVisionPrefs: "moryongo.nightVisionPrefs.v1",
  nightLightingRecords: "moryongo.nightLightingRecords.v1",
  nightLightingLogs: "moryongo.nightLightingLogs.v1",
  nightOsmLampsCache: "moryongo.nightOsmLampsCache.v1",
  tricycleFareZones: "moryongo.tricycleFareZones.v1",
  tricycleFareRecords: "moryongo.tricycleFareRecords.v1",
  tricycleFareAudit: "moryongo.tricycleFareAudit.v1",
  tricycleFareSeededZones: "moryongo.tricycleFareSeededZones.v1",
  smartRideFareRules: "moryongo.smartRideFareRules.v1",
  smartRideFareConfigAudit: "moryongo.smartRideFareConfigAudit.v1",
  smartRideCalcAudit: "moryongo.smartRideCalcAudit.v1",
  smartRideHistory: "moryongo.smartRideHistory.v1",
  smartRideCheckpoint: "moryongo.smartRideCheckpoint.v1",
  rideLogs: "moryongo.rideLogs.v1"
} as const;

export const DEFAULT_PREFS: UserPrefs = {
  themeMode: "system",
  language: "en",
  fareType: "regular",
  textSize: "normal",
  highContrast: false,
  mapStyle: "osm",
  preferredMode: "all",
  routePreference: "fastest",
  maxWalkKm: "1.5",
  favoriteMunicipalities: [],
  recordRecentDestinations: true,
  gpsBatteryProfile: "balanced"
};

export interface PlaceCategoryDef {
  key: string;
  titleEn: string;
  titleFil: string;
  icon: string;
  badge: string;
  color: string;
  keywords: string[];
}

export const PLACE_CATEGORIES: PlaceCategoryDef[] = [
  { key: "restaurants_food", titleEn: "Restaurants & Food", titleFil: "Kainan at Pagkain", icon: "🍽️", badge: "F", color: "#B45309", keywords: ["restaurant", "food", "cafe", "bakery", "eatery", "carinderia", "fast food", "kainan", "coffee", "pizza", "bar"] },
  { key: "shopping_markets", titleEn: "Shopping & Markets", titleFil: "Palengke at Tindahan", icon: "🛍️", badge: "S", color: "#A16207", keywords: ["market", "palengke", "shop", "store", "mall", "grocery", "supermarket", "hardware", "pharmacy", "drugstore", "tindahan"] },
  { key: "government_offices", titleEn: "Government Offices", titleFil: "Tanggapan ng Gobyerno", icon: "🏛️", badge: "G", color: "#1E40AF", keywords: ["government", "municipal", "hall", "capitol", "barangay hall", "police", "pnp", "fire", "post office", "munisipyo", "kapitolyo"] },
  { key: "hospitals_health", titleEn: "Hospitals & Health", titleFil: "Ospital at Kalusugan", icon: "🏥", badge: "H", color: "#BE123C", keywords: ["hospital", "clinic", "health", "doctor", "dental", "rural health", "rhu", "ospital", "medical", "pharmacy"] },
  { key: "schools_education", titleEn: "Schools & Education", titleFil: "Paaralan at Edukasyon", icon: "🏫", badge: "E", color: "#4F46E5", keywords: ["school", "college", "university", "academy", "elementary", "high school", "msc", "marsu", "paaralan", "campus"] },
  { key: "transportation_terminals", titleEn: "Transportation & Terminals", titleFil: "Terminal at Pantalan", icon: "🚌", badge: "T", color: "#0F766E", keywords: ["terminal", "port", "pier", "seaport", "airport", "jeepney", "tricycle", "toda", "ferry", "pantalan", "sakayan"] },
  { key: "tourism_attractions", titleEn: "Tourism & Attractions", titleFil: "Turismo at Pasyalan", icon: "🌴", badge: "A", color: "#0D9488", keywords: ["tourism", "attraction", "beach", "falls", "cave", "church", "cathedral", "museum", "park", "viewpoint", "hot spring", "island", "pasyalan"] },
  { key: "hotels_resorts", titleEn: "Hotels & Resorts", titleFil: "Hotel at Resort", icon: "🏨", badge: "R", color: "#0369A1", keywords: ["hotel", "resort", "inn", "lodge", "pension", "homestay", "guest house", "accommodation", "tuluyan"] },
  { key: "banks_atms", titleEn: "Banks & ATMs", titleFil: "Bangko at ATM", icon: "🏦", badge: "$", color: "#15803D", keywords: ["bank", "atm", "landbank", "bdo", "bpi", "metrobank", "pnb", "pawnshop", "remittance", "bangko"] },
  { key: "other_public_services", titleEn: "Other Public Services", titleFil: "Iba Pang Serbisyo", icon: "🏛️", badge: "P", color: "#475569", keywords: ["church", "chapel", "plaza", "gym", "covered court", "library", "water", "electric", "fuel", "gas", "service"] }
];

export const PLACE_STATUS_LABELS: Record<PlaceVerificationStatus, string> = {
  verified: "Verified",
  imported_unverified: "Imported — Not Yet Verified",
  community_submitted: "Community Submitted",
  needs_review: "Needs Review",
  inactive: "Inactive",
  unavailable: "Unavailable"
};

export function getPlaceCategoryDef(key: string): PlaceCategoryDef {
  return PLACE_CATEGORIES.find((c) => c.key === key) || PLACE_CATEGORIES[PLACE_CATEGORIES.length - 1];
}

export function placeStatusLabel(status?: string): string {
  return PLACE_STATUS_LABELS[(status as PlaceVerificationStatus) || "imported_unverified"] || "Imported — Not Yet Verified";
}

export interface MapBaseStyleDef {
  id: MapStyleId;
  tag: string;
  titleEn: string;
  titleFil: string;
  subEn: string;
  subFil: string;
  icon: string;
  swatch: string;
  attribution: string;
  supports3D: boolean;
  usesNetworkTiles: boolean;
}

export const MAP_BASE_STYLES: MapBaseStyleDef[] = [
  {
    id: "osm",
    tag: "STREET",
    titleEn: "Street Map",
    titleFil: "Kalsada (Default)",
    subEn: "Detailed roads, houses, barangays & 3D ready",
    subFil: "Malinaw na kalsada, bahay, barangay at 3D",
    icon: "🗺️",
    swatch: "linear-gradient(135deg,#F4EFE4,#CBE0E9)",
    attribution: "© Esri World Street Map · © OpenStreetMap contributors",
    supports3D: true,
    usesNetworkTiles: true
  },
  {
    id: "satellite",
    tag: "SAT",
    titleEn: "Satellite",
    titleFil: "Satellite",
    subEn: "Aerial imagery + optional labels",
    subFil: "Kuha sa himpapawid + pangalan",
    icon: "🛰️",
    swatch: "linear-gradient(135deg,#1E4E45,#0B273A)",
    attribution: "© Esri World Imagery · Maxar / Earthstar",
    supports3D: true,
    usesNetworkTiles: true
  },
  {
    id: "night",
    tag: "NIGHT",
    titleEn: "Night Mode",
    titleFil: "Gabi (Night Mode)",
    subEn: "Dark low-glare tiles for night travel",
    subFil: "Madilim na mapa para sa gabi",
    icon: "🌙",
    swatch: "linear-gradient(135deg,#172333,#0B1523)",
    attribution: "© Esri Dark Gray Canvas · © OpenStreetMap contributors",
    supports3D: true,
    usesNetworkTiles: true
  },
  {
    id: "parchment",
    tag: "ISLAND",
    titleEn: "Island Map",
    titleFil: "Mapa ng Isla",
    subEn: "Lightweight Marinduque vector view",
    subFil: "Magaang vector map ng Marinduque",
    icon: "🏝️",
    swatch: "linear-gradient(135deg,#F4EFE4,#D3E4EB)",
    attribution: "MoryonGo Vector · © OpenStreetMap data",
    supports3D: false,
    usesNetworkTiles: false
  }
];

export function getMapBaseStyleDef(id: string): MapBaseStyleDef {
  return MAP_BASE_STYLES.find((s) => s.id === id) || MAP_BASE_STYLES[0];
}

export const MAP_LAYER_DEFS: MapLayerDef[] = [
  { id: "parks_natural", group: "geography", envType: "parks_natural", zOrder: 4, defaultOn: true, optional: true, icon: "🌿", titleEn: "Parks & Natural Features", titleFil: "Parke, Kagubatan at Bundok", subEn: "Parks, peaks, falls, caves & nature reserves", subFil: "Mga parke, bundok, talon at kuweba sa Marinduque" },
  { id: "coastlines_beaches", group: "geography", envType: "coastlines_beaches", zOrder: 5, defaultOn: true, optional: true, icon: "🏖️", titleEn: "Coastlines & Beaches", titleFil: "Baybayin at Dalampasigan", subEn: "Island coastline, beaches & coastal spots", subFil: "Baybayin, dalampasigan at isla" },
  { id: "rivers_waterways", group: "geography", envType: "rivers_waterways", zOrder: 6, defaultOn: true, optional: true, icon: "🌊", titleEn: "Rivers & Waterways", titleFil: "Mga Ilog at Sapa", subEn: "Major rivers, watersheds & streams across Marinduque", subFil: "Mga ilog at sapa sa Marinduque" },
  { id: "municipality_boundaries", group: "commuter", zOrder: 10, defaultOn: false, optional: true, icon: "🧭", titleEn: "Municipality Boundaries", titleFil: "Hangganan ng Bayan", subEn: "6 Marinduque towns (OSM boundary + centers)", subFil: "6 bayan ng Marinduque" },
  { id: "barangay_boundaries", group: "geography", envType: "barangay_boundaries", zOrder: 12, defaultOn: false, optional: true, icon: "🗺️", titleEn: "Barangay Boundaries", titleFil: "Hangganan ng Barangay", subEn: "Available OSM barangay borders", subFil: "Mga available na hangganan ng barangay sa OSM" },
  { id: "roads_streets", group: "geography", envType: "roads_streets", zOrder: 15, defaultOn: true, optional: true, icon: "🛣️", titleEn: "Roads & Street Names", titleFil: "Mga Kalsada at Pangalan ng Kalye", subEn: "Highways, local roads & street name labels", subFil: "Mga kalsada at pangalan ng kalye" },
  { id: "subdivisions_sitios", group: "geography", zOrder: 16, defaultOn: true, optional: true, icon: "🏡", titleEn: "Subdivisions, Sitios & Puroks", titleFil: "Mga Subdivision, Sitio at Purok", subEn: "Named subdivisions, residential compounds, sitios & puroks", subFil: "Mga subdivision, residential zone, sitio at purok" },
  { id: "residential_buildings", group: "geography", zOrder: 17, defaultOn: true, optional: true, icon: "🏠", titleEn: "Houses & Residential Names", titleFil: "Mga Bahay at Pangalan", subEn: "House footprints, house names, numbers & street addresses", subFil: "Mga bahay, pangalan ng bahay, numero at address" },
  { id: "commercial_buildings", group: "geography", zOrder: 18, defaultOn: true, optional: true, icon: "🏢", titleEn: "Commercial & Public Buildings", titleFil: "Mga Gusaling Komersyal at Publiko", subEn: "Stores, schools, churches & landmarks with names", subFil: "Mga tindahan, paaralan, simbahan at pampublikong gusali" },
  { id: "jeepney_routes", group: "commuter", zOrder: 20, defaultOn: true, optional: false, icon: "🚌", titleEn: "Jeepney Routes", titleFil: "Mga Ruta ng Jeepney", subEn: "Color-coded OSRM highway routes (tap to inspect)", subFil: "Mga ruta ng jeepney sa isla" },
  { id: "barangay_info", group: "commuter", zOrder: 30, defaultOn: true, optional: true, icon: "🏘️", titleEn: "All Barangays & Labels", titleFil: "Lahat ng Barangay at Pangalan", subEn: "218 PSGC & OSM barangays across all 6 towns", subFil: "Lahat ng barangay sa buong Marinduque" },
  { id: "tricycle_fare_pins", group: "commuter", zOrder: 35, defaultOn: true, optional: true, icon: "🛺", titleEn: "Tricycle Zone Fares (Ilaya I, Ilaya II, Seaside, Riverside, Poblacion, Special Zone I & II)", titleFil: "Pamasahe sa Tricycle (Ilaya I, Ilaya II, Seaside, Riverside, Poblacion, Special Zone I at II)", subEn: "Always show official fare prices directly on Boac destination markers", subFil: "Laging ipakita ang opisyal na pamasahe nang direkta sa mga destinasyon sa Boac" },
  { id: "all_stops", group: "commuter", zOrder: 40, defaultOn: true, optional: false, icon: "📍", titleEn: "All Stops", titleFil: "Lahat ng Sakayan", subEn: "Clustered stops, terminals & barangay points", subFil: "Mga sakayan at terminal" },
  { id: "places_restaurants", group: "places", categoryKey: "restaurants_food", zOrder: 42, defaultOn: true, optional: true, icon: "🍽️", titleEn: "Restaurants & Food", titleFil: "Kainan at Pagkain", subEn: "Restaurants, cafes, eateries & market food hubs", subFil: "Mga kainan, cafe at food court" },
  { id: "places_shopping", group: "places", categoryKey: "shopping_markets", zOrder: 43, defaultOn: false, optional: true, icon: "🛍️", titleEn: "Shopping & Markets", titleFil: "Palengke at Tindahan", subEn: "Public markets, groceries & stores", subFil: "Mga palengke at tindahan" },
  { id: "places_government", group: "places", categoryKey: "government_offices", zOrder: 44, defaultOn: true, optional: true, icon: "🏛️", titleEn: "Government Offices", titleFil: "Tanggapan ng Gobyerno", subEn: "Municipal halls, Capitol, police & fire", subFil: "Munisipyo, Kapitolyo, pulis at bumbero" },
  { id: "places_hospitals", group: "places", categoryKey: "hospitals_health", zOrder: 45, defaultOn: true, optional: true, icon: "🏥", titleEn: "Hospitals & Health", titleFil: "Ospital at Kalusugan", subEn: "Hospitals, RHUs, clinics & pharmacies", subFil: "Mga ospital, RHU, klinika at botika" },
  { id: "places_schools", group: "places", categoryKey: "schools_education", zOrder: 46, defaultOn: true, optional: true, icon: "🏫", titleEn: "Schools & Education", titleFil: "Paaralan at Edukasyon", subEn: "Schools, colleges & universities", subFil: "Mga paaralan, kolehiyo at unibersidad" },
  { id: "places_tourism", group: "places", categoryKey: "tourism_attractions", zOrder: 47, defaultOn: false, optional: true, icon: "🌴", titleEn: "Tourism & Attractions", titleFil: "Turismo at Pasyalan", subEn: "Beaches, viewpoints, heritage churches & parks", subFil: "Mga pasyalan, simbahan at dalampasigan" },
  { id: "places_hotels", group: "places", categoryKey: "hotels_resorts", zOrder: 48, defaultOn: false, optional: true, icon: "🏨", titleEn: "Hotels & Resorts", titleFil: "Hotel at Resort", subEn: "Hotels, resorts, inns & lodges", subFil: "Mga hotel, resort at tuluyan" },
  { id: "places_banks", group: "places", categoryKey: "banks_atms", zOrder: 49, defaultOn: false, optional: true, icon: "🏦", titleEn: "Banks & ATMs", titleFil: "Bangko at ATM", subEn: "Banks, ATMs & financial services", subFil: "Mga bangko at ATM" },
  { id: "ports_terminals", group: "commuter", zOrder: 50, defaultOn: true, optional: true, icon: "⚓", titleEn: "Ports & Terminals", titleFil: "Pantalan at Terminal", subEn: "Verified seaports (P), jeepney (J) & tricycle (T) hubs", subFil: "Mga pantalan at TODA terminal" },
  { id: "places_transport", group: "places", categoryKey: "transportation_terminals", zOrder: 51, defaultOn: false, optional: true, icon: "🚌", titleEn: "Transportation & Terminals", titleFil: "Terminal at Pantalan (Places)", subEn: "Mapped terminals, piers & ferry ports", subFil: "Mga terminal, pier at pantalan" },
  { id: "places_public_services", group: "places", categoryKey: "other_public_services", zOrder: 52, defaultOn: false, optional: true, icon: "🏛️", titleEn: "Other Public Services", titleFil: "Iba Pang Serbisyo", subEn: "Churches, plazas, fuel & civic services", subFil: "Simbahan, plaza, gasolinahan at iba pa" },
  { id: "active_journey", group: "commuter", zOrder: 60, defaultOn: true, optional: false, icon: "🧭", titleEn: "My Active Journey", titleFil: "Kasalukuyang Biyahe", subEn: "Planned route A→B & live GPS travel trail", subFil: "Plano ng biyahe at live GPS trail" },
  { id: "saved_places", group: "commuter", zOrder: 70, defaultOn: false, optional: true, icon: "★", titleEn: "Saved Places", titleFil: "Mga Naka-save na Lugar", subEn: "Home (H), Work (W) & bookmarked destinations", subFil: "Bahay, Trabaho at naka-save" },
  { id: "live_shared_locations", group: "commuter", zOrder: 80, defaultOn: false, optional: true, icon: "🔒", titleEn: "My Private Live GPS", titleFil: "Pribadong Live GPS Ko", subEn: "Visible only to your signed-in account (never shared)", subFil: "Nakikita lang ng naka-sign in mong account (hindi ibinabahagi)" }
];

export function defaultMapLayersState(): Record<string, boolean> {
  const m: Record<string, boolean> = {};
  for (const def of MAP_LAYER_DEFS) m[def.id] = def.defaultOn;
  return m;
}

export const OFFLINE_TILE_CACHE_NAME = "moryongo-offline-tiles-v1";

export const OFFLINE_REGIONS_DEF: OfflineRegionDef[] = [
  { id: "full_marinduque", nameEn: "Full Marinduque Island", nameFil: "Buong Isla ng Marinduque", subtitle: "All 6 municipalities · Overview & town zooms (z10–z12)", minLat: 13.18, maxLat: 13.56, minLng: 121.80, maxLng: 122.19, minZoom: 10, maxZoom: 12 },
  { id: "boac", nameEn: "Boac (Provincial Capital)", nameFil: "Boac (Kabisera)", subtitle: "Town proper, Capitol & Boac–Mogpog corridor (z12–z14)", minLat: 13.40, maxLat: 13.48, minLng: 121.80, maxLng: 121.88, minZoom: 12, maxZoom: 14 },
  { id: "mogpog", nameEn: "Mogpog & Balanacan Port", nameFil: "Mogpog at Balanacan Port", subtitle: "Balanacan ferry port & north highway (z12–z14)", minLat: 13.45, maxLat: 13.55, minLng: 121.82, maxLng: 121.92, minZoom: 12, maxZoom: 14 },
  { id: "gasan", nameEn: "Gasan & West Coast", nameFil: "Gasan at Kanlurang Baybayin", subtitle: "Gasan town, pier & southwest road (z12–z14)", minLat: 13.28, maxLat: 13.38, minLng: 121.81, maxLng: 121.90, minZoom: 12, maxZoom: 14 },
  { id: "buenavista", nameEn: "Buenavista & South Coast", nameFil: "Buenavista at Timog Baybayin", subtitle: "Buenavista town & Malbog hot springs (z12–z14)", minLat: 13.21, maxLat: 13.30, minLng: 121.89, maxLng: 121.99, minZoom: 12, maxZoom: 14 },
  { id: "santa_cruz", nameEn: "Santa Cruz & Buyabod Port", nameFil: "Santa Cruz at Buyabod Port", subtitle: "Santa Cruz hub, Buyabod & Maniwaya gateway (z12–z14)", minLat: 13.42, maxLat: 13.55, minLng: 121.98, maxLng: 122.18, minZoom: 12, maxZoom: 14 },
  { id: "torrijos", nameEn: "Torrijos & East Coast", nameFil: "Torrijos at Silangang Baybayin", subtitle: "Torrijos town, Poctoy & east highway (z12–z14)", minLat: 13.26, maxLat: 13.38, minLng: 122.02, maxLng: 122.12, minZoom: 12, maxZoom: 14 }
];

export const ALLOWED_MODES: TransportMode[] = ["jeepney", "tricycle", "ferry"];

export function isAllowedMode(m: unknown): m is TransportMode {
  return typeof m === "string" && (ALLOWED_MODES as string[]).includes(m);
}

export function modeLabel(m: string): string {
  if (m === "tricycle") return "Tricycle";
  if (m === "ferry") return "Ferry";
  return "Jeepney";
}

export const VERIFICATION_STATUSES: [VerificationStatus, string][] = [
  ["draft", "Draft"],
  ["pending_verification", "Pending Verification"],
  ["verified", "Verified"],
  ["needs_updating", "Needs Updating"],
  ["rejected", "Rejected"],
  ["inactive", "Inactive"]
];

export function statusLabel(st?: string): string {
  const f = VERIFICATION_STATUSES.find(([k]) => k === st);
  return f ? f[1] : (st || "Unverified");
}

export const AUDIENCE_LABELS: Record<string, string> = {
  private_only: "Private Only",
  authorized_monitors: "Authorized Monitors",
  community_live: "Community Live"
};

export function audienceLabel(key: string): string {
  return AUDIENCE_LABELS[key] || "Private Only";
}

export const MARINDUQUE_COASTLINE: [number, number][] = [
  [121.864, 13.536], [121.882, 13.545], [121.925, 13.550], [121.968, 13.534],
  [122.012, 13.528], [122.054, 13.494], [122.078, 13.465], [122.094, 13.428],
  [122.104, 13.382], [122.108, 13.332], [122.095, 13.285], [122.062, 13.235],
  [122.022, 13.204], [121.976, 13.214], [121.936, 13.246], [121.894, 13.274],
  [121.852, 13.304], [121.832, 13.344], [121.816, 13.388], [121.812, 13.438],
  [121.828, 13.478], [121.842, 13.516], [121.864, 13.536]
];

export const MANIWAYA_ISLAND: [number, number][] = [
  [122.106, 13.540], [122.134, 13.544], [122.142, 13.522], [122.118, 13.516], [122.104, 13.528]
];

export const TRES_REYES: [number, number][] = [
  [121.836, 13.252], [121.846, 13.236], [121.828, 13.226]
];

export const OVERPASS_ENDPOINTS: string[] = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];

export const OSM_CELL_SIZE = 0.0045;

export const MARINDUQUE_BOUNDS = {
  minLat: 13.15,
  maxLat: 13.60,
  minLng: 121.77,
  maxLng: 122.22
} as const;

export const MUNI_CENTERS: [string, number, number][] = [
  ["Boac", 13.4483, 121.8418],
  ["Mogpog", 13.4744, 121.8618],
  ["Santa Cruz", 13.4763, 122.0291],
  ["Torrijos", 13.3209, 122.0857],
  ["Buenavista", 13.2547, 121.9436],
  ["Gasan", 13.3233, 121.8459]
];

