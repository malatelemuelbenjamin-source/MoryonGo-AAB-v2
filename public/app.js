(function () {
  const KEYS = {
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
    mapLayers: "moryongo.mapLayers.v1",
    adminPlaces: "moryongo.adminPlaces.v1",
    placeCorrections: "moryongo.placeCorrections.v1",
    liveSessionCheckpoint: "moryongo.liveSessionCheckpoint.v1",
    trackingHistory: "moryongo.trackingHistory.v1",
    trackingPrefs: "moryongo.trackingPrefs.v1",
    monitorRole: "moryongo.monitorRole.v1"
  };

  const PLACE_CATEGORIES = [
    { key: "restaurants_food", titleEn: "Restaurants & Food", titleFil: "Kainan at Pagkain", icon: "🍽️", badge: "F", color: "#D97706", keywords: ["restaurant", "food", "cafe", "bakery", "eatery", "carinderia", "fast food", "kainan", "coffee", "pizza", "bar"] },
    { key: "shopping_markets", titleEn: "Shopping & Markets", titleFil: "Palengke at Tindahan", icon: "🛍️", badge: "S", color: "#B45309", keywords: ["market", "palengke", "shop", "store", "mall", "grocery", "supermarket", "hardware", "pharmacy", "drugstore", "tindahan"] },
    { key: "government_offices", titleEn: "Government Offices", titleFil: "Tanggapan ng Gobyerno", icon: "🏛️", badge: "G", color: "#1D4ED8", keywords: ["government", "municipal", "hall", "capitol", "barangay hall", "police", "pnp", "fire", "post office", "munisipyo", "kapitolyo"] },
    { key: "hospitals_health", titleEn: "Hospitals & Health", titleFil: "Ospital at Kalusugan", icon: "🏥", badge: "H", color: "#DC2626", keywords: ["hospital", "clinic", "health", "doctor", "dental", "rural health", "rhu", "ospital", "medical", "pharmacy"] },
    { key: "schools_education", titleEn: "Schools & Education", titleFil: "Paaralan at Edukasyon", icon: "🏫", badge: "E", color: "#7C3AED", keywords: ["school", "college", "university", "academy", "elementary", "high school", "msc", "marsu", "paaralan", "campus"] },
    { key: "transportation_terminals", titleEn: "Transportation & Terminals", titleFil: "Terminal at Pantalan", icon: "🚌", badge: "T", color: "#2F6F4E", keywords: ["terminal", "port", "pier", "seaport", "airport", "jeepney", "tricycle", "toda", "ferry", "pantalan", "sakayan"] },
    { key: "tourism_attractions", titleEn: "Tourism & Attractions", titleFil: "Turismo at Pasyalan", icon: "🌴", badge: "A", color: "#0D9488", keywords: ["tourism", "attraction", "beach", "falls", "cave", "church", "cathedral", "museum", "park", "viewpoint", "hot spring", "island", "pasyalan"] },
    { key: "hotels_resorts", titleEn: "Hotels & Resorts", titleFil: "Hotel at Resort", icon: "🏨", badge: "R", color: "#0369A1", keywords: ["hotel", "resort", "inn", "lodge", "pension", "homestay", "guest house", "accommodation", "tuluyan"] },
    { key: "banks_atms", titleEn: "Banks & ATMs", titleFil: "Bangko at ATM", icon: "🏦", badge: "$", color: "#15803D", keywords: ["bank", "atm", "landbank", "bdo", "bpi", "metrobank", "pnb", "pawnshop", "remittance", "bangko"] },
    { key: "other_public_services", titleEn: "Other Public Services", titleFil: "Iba Pang Serbisyo", icon: "🏛️", badge: "P", color: "#475569", keywords: ["church", "chapel", "plaza", "gym", "covered court", "library", "water", "electric", "fuel", "gas", "service"] }
  ];

  const PLACE_STATUS_LABELS = {
    verified: "Verified",
    imported_unverified: "Imported — Not Yet Verified",
    community_submitted: "Community Submitted",
    needs_review: "Needs Review",
    inactive: "Inactive",
    unavailable: "Unavailable"
  };

  function getPlaceCategoryDef(key) {
    return PLACE_CATEGORIES.find((c) => c.key === key) || PLACE_CATEGORIES[PLACE_CATEGORIES.length - 1];
  }

  function placeStatusLabel(status) {
    return PLACE_STATUS_LABELS[status] || "Imported — Not Yet Verified";
  }

  const MAP_BASE_STYLES = [
    {
      id: "osm",
      tag: "STREET",
      titleEn: "Street Map",
      titleFil: "Kalsada (Default)",
      subEn: "Clear roads, landmarks & 3D ready",
      subFil: "Malinaw na kalsada at 3D",
      icon: "🗺️",
      swatch: "linear-gradient(135deg,#F3EBD6,#AAD3DF)",
      attribution: "© Esri · © OpenStreetMap contributors",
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
      swatch: "linear-gradient(135deg,#1F4E3D,#0E3249)",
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
      swatch: "linear-gradient(135deg,#1A1F28,#0B111A)",
      attribution: "© CARTO · © OpenStreetMap contributors",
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
      swatch: "linear-gradient(135deg,#F4EBD8,#C5DDD9)",
      attribution: "MoryonGo Vector · © OpenStreetMap data",
      supports3D: false,
      usesNetworkTiles: false
    }
  ];

  const MAP_LAYER_DEFS = [
    // Natural & Geographic base layers (zOrder 4–18)
    { id: "parks_natural", group: "geography", envType: "parks_natural", zOrder: 4, defaultOn: false, optional: true, icon: "🌿", titleEn: "Parks & Natural Features", titleFil: "Parke, Kagubatan at Bundok", subEn: "OSM parks, forests, nature reserves & peaks", subFil: "Mga parke, gubat at bundok mula sa OSM" },
    { id: "coastlines_beaches", group: "geography", envType: "coastlines_beaches", zOrder: 5, defaultOn: false, optional: true, icon: "🏖️", titleEn: "Coastlines & Beaches", titleFil: "Baybayin at Dalampasigan", subEn: "Island coastline, beaches & coastal spots", subFil: "Baybayin, dalampasigan at isla" },
    { id: "rivers_waterways", group: "geography", envType: "rivers_waterways", zOrder: 6, defaultOn: false, optional: true, icon: "🌊", titleEn: "Rivers & Waterways", titleFil: "Mga Ilog at Sapa", subEn: "OSM rivers, streams & waterways across Marinduque", subFil: "Mga ilog at sapa sa Marinduque" },
    { id: "municipality_boundaries", group: "commuter", zOrder: 10, defaultOn: false, optional: true, icon: "🧭", titleEn: "Municipality Boundaries", titleFil: "Hangganan ng Bayan", subEn: "6 Marinduque towns (OSM boundary + centers)", subFil: "6 bayan ng Marinduque" },
    { id: "barangay_boundaries", group: "geography", envType: "barangay_boundaries", zOrder: 12, defaultOn: false, optional: true, icon: "🗺️", titleEn: "Barangay Boundaries", titleFil: "Hangganan ng Barangay", subEn: "Available OSM barangay borders (never fabricated)", subFil: "Mga available na hangganan ng barangay sa OSM" },
    { id: "roads_streets", group: "geography", envType: "roads_streets", zOrder: 15, defaultOn: false, optional: true, icon: "🛣️", titleEn: "Roads & Streets", titleFil: "Mga Kalsada at Kalye", subEn: "Highways & local road network overlay", subFil: "Pangunahing highway at lokal na kalsada" },
    { id: "residential_buildings", group: "geography", zOrder: 17, defaultOn: false, optional: true, icon: "🏠", titleEn: "Residential Buildings", titleFil: "Mga Bahay (Walang Personal Info)", subEn: "Anonymous residential footprints only (strict privacy)", subFil: "Hugis ng bahay lang — walang pangalan ng may-ari" },
    { id: "commercial_buildings", group: "geography", zOrder: 18, defaultOn: false, optional: true, icon: "🏢", titleEn: "Commercial Buildings", titleFil: "Mga Gusaling Komersyal at Publiko", subEn: "Public & commercial footprints (z ≥ 14.5)", subFil: "Mga tindahan, paaralan at pampublikong gusali" },
    // Existing Commuter Layers (zOrder 20–80)
    { id: "jeepney_routes", group: "commuter", zOrder: 20, defaultOn: true, optional: false, icon: "🚌", titleEn: "Jeepney Routes", titleFil: "Mga Ruta ng Jeepney", subEn: "Color-coded OSRM highway routes (tap to inspect)", subFil: "Mga ruta ng jeepney sa isla" },
    { id: "barangay_info", group: "commuter", zOrder: 30, defaultOn: false, optional: true, icon: "🏘️", titleEn: "Barangay Information", titleFil: "Impormasyon ng Barangay", subEn: "218 PSGC barangay labels & quick search", subFil: "218 PSGC barangay at paghahanap" },
    { id: "all_stops", group: "commuter", zOrder: 40, defaultOn: true, optional: false, icon: "📍", titleEn: "All Stops", titleFil: "Lahat ng Sakayan", subEn: "Clustered stops, terminals & barangay points", subFil: "Mga sakayan at terminal" },
    // Marinduque Places & Establishments Category Layers (zOrder 42–51)
    { id: "places_restaurants", group: "places", categoryKey: "restaurants_food", zOrder: 42, defaultOn: false, optional: true, icon: "🍽️", titleEn: "Restaurants & Food", titleFil: "Kainan at Pagkain", subEn: "Restaurants, cafes, eateries & bakeries", subFil: "Mga kainan, cafe at panaderya" },
    { id: "places_shopping", group: "places", categoryKey: "shopping_markets", zOrder: 43, defaultOn: false, optional: true, icon: "🛍️", titleEn: "Shopping & Markets", titleFil: "Palengke at Tindahan", subEn: "Public markets, groceries & stores", subFil: "Mga palengke at tindahan" },
    { id: "places_government", group: "places", categoryKey: "government_offices", zOrder: 44, defaultOn: false, optional: true, icon: "🏛️", titleEn: "Government Offices", titleFil: "Tanggapan ng Gobyerno", subEn: "Municipal halls, Capitol, police & fire", subFil: "Munisipyo, Kapitolyo, pulis at bumbero" },
    { id: "places_hospitals", group: "places", categoryKey: "hospitals_health", zOrder: 45, defaultOn: false, optional: true, icon: "🏥", titleEn: "Hospitals & Health", titleFil: "Ospital at Kalusugan", subEn: "Hospitals, RHUs, clinics & pharmacies", subFil: "Mga ospital, RHU, klinika at botika" },
    { id: "places_schools", group: "places", categoryKey: "schools_education", zOrder: 46, defaultOn: false, optional: true, icon: "🏫", titleEn: "Schools & Education", titleFil: "Paaralan at Edukasyon", subEn: "Schools, colleges & universities", subFil: "Mga paaralan, kolehiyo at unibersidad" },
    { id: "places_tourism", group: "places", categoryKey: "tourism_attractions", zOrder: 47, defaultOn: false, optional: true, icon: "🌴", titleEn: "Tourism & Attractions", titleFil: "Turismo at Pasyalan", subEn: "Beaches, viewpoints, heritage churches & parks", subFil: "Mga pasyalan, simbahan at dalampasigan" },
    { id: "places_hotels", group: "places", categoryKey: "hotels_resorts", zOrder: 48, defaultOn: false, optional: true, icon: "🏨", titleEn: "Hotels & Resorts", titleFil: "Hotel at Resort", subEn: "Hotels, resorts, inns & lodges", subFil: "Mga hotel, resort at tuluyan" },
    { id: "places_banks", group: "places", categoryKey: "banks_atms", zOrder: 49, defaultOn: false, optional: true, icon: "🏦", titleEn: "Banks & ATMs", titleFil: "Bangko at ATM", subEn: "Banks, ATMs & financial services", subFil: "Mga bangko at ATM" },
    { id: "ports_terminals", group: "commuter", zOrder: 50, defaultOn: false, optional: true, icon: "⚓", titleEn: "Ports & Terminals", titleFil: "Pantalan at Terminal", subEn: "Verified seaports (P), jeepney (J) & tricycle (T) hubs", subFil: "Mga pantalan at TODA terminal" },
    { id: "places_transport", group: "places", categoryKey: "transportation_terminals", zOrder: 51, defaultOn: false, optional: true, icon: "🚌", titleEn: "Transportation & Terminals", titleFil: "Terminal at Pantalan (Places)", subEn: "Mapped terminals, piers & ferry ports", subFil: "Mga terminal, pier at pantalan" },
    { id: "places_public_services", group: "places", categoryKey: "other_public_services", zOrder: 52, defaultOn: false, optional: true, icon: "🏛️", titleEn: "Other Public Services", titleFil: "Iba Pang Serbisyo", subEn: "Churches, plazas, fuel & civic services", subFil: "Simbahan, plaza, gasolinahan at iba pa" },
    { id: "active_journey", group: "commuter", zOrder: 60, defaultOn: true, optional: false, icon: "🧭", titleEn: "My Active Journey", titleFil: "Kasalukuyang Biyahe", subEn: "Planned route A→B & live GPS travel trail", subFil: "Plano ng biyahe at live GPS trail" },
    { id: "saved_places", group: "commuter", zOrder: 70, defaultOn: false, optional: true, icon: "★", titleEn: "Saved Places", titleFil: "Mga Naka-save na Lugar", subEn: "Home (H), Work (W) & bookmarked destinations", subFil: "Bahay, Trabaho at naka-save" },
    { id: "live_shared_locations", group: "commuter", zOrder: 80, defaultOn: false, optional: true, icon: "📡", titleEn: "Live GPS Locations", titleFil: "Live na GPS Lokasyon", subEn: "Authorized consenting live GPS trackers only", subFil: "Mga pinahintulutang live GPS tracker lang" }
  ];

  function defaultMapLayersState() {
    const m = {};
    for (const def of MAP_LAYER_DEFS) m[def.id] = def.defaultOn;
    return m;
  }

  function getMapBaseStyleDef(id) {
    return MAP_BASE_STYLES.find((s) => s.id === id) || MAP_BASE_STYLES[0];
  }

  const OFFLINE_TILE_CACHE_NAME = "moryongo-offline-tiles-v1";
  const OFFLINE_REGIONS_DEF = [
    { id: "full_marinduque", nameEn: "Full Marinduque Island", nameFil: "Buong Isla ng Marinduque", subtitle: "All 6 municipalities · Overview & town zooms (z10–z12)", minLat: 13.18, maxLat: 13.56, minLng: 121.80, maxLng: 122.15, minZoom: 10, maxZoom: 12 },
    { id: "boac", nameEn: "Boac (Provincial Capital)", nameFil: "Boac (Kabisera)", subtitle: "Town proper, Capitol & Boac–Mogpog corridor (z12–z14)", minLat: 13.40, maxLat: 13.48, minLng: 121.80, maxLng: 121.88, minZoom: 12, maxZoom: 14 },
    { id: "mogpog", nameEn: "Mogpog & Balanacan Port", nameFil: "Mogpog at Balanacan Port", subtitle: "Balanacan ferry port & north highway (z12–z14)", minLat: 13.45, maxLat: 13.55, minLng: 121.82, maxLng: 121.92, minZoom: 12, maxZoom: 14 },
    { id: "gasan", nameEn: "Gasan & West Coast", nameFil: "Gasan at Kanlurang Baybayin", subtitle: "Gasan town, pier & southwest road (z12–z14)", minLat: 13.28, maxLat: 13.38, minLng: 121.81, maxLng: 121.90, minZoom: 12, maxZoom: 14 },
    { id: "buenavista", nameEn: "Buenavista & South Coast", nameFil: "Buenavista at Timog Baybayin", subtitle: "Buenavista town & Malbog hot springs (z12–z14)", minLat: 13.21, maxLat: 13.30, minLng: 121.89, maxLng: 121.99, minZoom: 12, maxZoom: 14 },
    { id: "santa_cruz", nameEn: "Santa Cruz & Buyabod Port", nameFil: "Santa Cruz at Buyabod Port", subtitle: "Santa Cruz hub, Buyabod & Maniwaya gateway (z12–z14)", minLat: 13.42, maxLat: 13.54, minLng: 121.98, maxLng: 122.10, minZoom: 12, maxZoom: 14 },
    { id: "torrijos", nameEn: "Torrijos & East Coast", nameFil: "Torrijos at Silangang Baybayin", subtitle: "Torrijos town, Poctoy & east highway (z12–z14)", minLat: 13.26, maxLat: 13.38, minLng: 122.02, maxLng: 122.12, minZoom: 12, maxZoom: 14 }
  ];
  const offlineDownloadAbort = {};

  const ALLOWED_MODES = ["jeepney", "tricycle", "ferry"];
  function isAllowedMode(m) { return ALLOWED_MODES.includes(m); }
  function modeLabel(m) {
    if (m === "tricycle") return "Tricycle";
    if (m === "ferry") return "Ferry";
    return "Jeepney";
  }
  const VERIFICATION_STATUSES = [
    ["draft", "Draft"],
    ["pending_verification", "Pending Verification"],
    ["verified", "Verified"],
    ["needs_updating", "Needs Updating"],
    ["rejected", "Rejected"],
    ["inactive", "Inactive"]
  ];
  function statusLabel(st) {
    const f = VERIFICATION_STATUSES.find(([k]) => k === st);
    return f ? f[1] : (st || "Unverified");
  }
  let gpsWatchId = null;
  let gpsTickTimer = null;

  // Exact Marinduque coastline polygons from MarinduqueMapCanvas.kt
  const MARINDUQUE_COASTLINE = [
    [121.864, 13.536], [121.882, 13.545], [121.925, 13.550], [121.968, 13.534],
    [122.012, 13.528], [122.054, 13.494], [122.078, 13.465], [122.094, 13.428],
    [122.104, 13.382], [122.108, 13.332], [122.095, 13.285], [122.062, 13.235],
    [122.022, 13.204], [121.976, 13.214], [121.936, 13.246], [121.894, 13.274],
    [121.852, 13.304], [121.832, 13.344], [121.816, 13.388], [121.812, 13.438],
    [121.828, 13.478], [121.842, 13.516], [121.864, 13.536]
  ];
  const MANIWAYA_ISLAND = [
    [122.106, 13.540], [122.134, 13.544], [122.142, 13.522], [122.118, 13.516], [122.104, 13.528]
  ];
  const TRES_REYES = [[121.836, 13.252], [121.846, 13.236], [121.828, 13.226]];

  const tileCache = new Map();
  const buildingTileCache = new Map();
  let buildingFetchTimer = null;
  let buildingFetchSeq = 0;
  let viewer3DRaf = null;

  const OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter"
  ];
  const OSM_CELL_SIZE = 0.0045;
  const MUNI_CENTERS = [
    ["Boac", 13.4466, 121.8417],
    ["Mogpog", 13.4748, 121.8606],
    ["Santa Cruz", 13.4765, 122.0285],
    ["Torrijos", 13.3220, 122.0835],
    ["Buenavista", 13.2547, 121.9438],
    ["Gasan", 13.3266, 121.8473]
  ];

  const state = {
    tab: "map", // map | routes | community | saved | more
    subScreen: null, // null | driver_portal | fare_guide | sani | report_ride | report_issue | info
    infoTopic: "about",
    stops: [],
    routes: [],
    municipalities: [],
    allBarangays: [],
    weather: { tempC: null, condition: null, humidity: null, windKmh: null },
    isOffline: typeof navigator !== "undefined" ? !navigator.onLine : false,
    connectionState: (typeof navigator !== "undefined" && !navigator.onLine) ? "offline" : "online",
    prefs: {
      themeMode: "system",
      language: "en",
      fareType: "regular",
      textSize: "normal",
      highContrast: false,
      mapStyle: "osm", // osm | satellite | parchment | night
      preferredMode: "all", // all | jeepney | tricycle | ferry (NEVER bus/van)
      routePreference: "fastest", // fastest | cheapest | fewer_transfers | least_walking
      maxWalkKm: "1.5",
      favoriteMunicipalities: [],
      recordRecentDestinations: true,
      gpsBatteryProfile: "balanced" // high_accuracy | balanced | battery_saver
    },
    camera: { lat: 13.395, lng: 121.955, zoom: 10.6 },
    userLocation: { name: "Boac Town Center", lat: 13.44661, lng: 121.84173 },
    mapSearch: "",
    selectedStop: null,
    highlightedRouteId: null,
    // 3D Buildings, Fullscreen, Pin Picker & Live Journey state (mirrors Android MapScreen.kt)
    isMapFullscreen: false,
    isPickingOnMap: false,
    pinPickTarget: null, // null | "destination" | "Home" | "Work"
    showAllStops: true,
    showJeepneyRoutes: true,
    mapLayers: defaultMapLayersState(),
    satelliteLabelsEnabled: true,
    municipalityBoundaries: [],
    isLoadingMunicipalityBoundaries: false,
    municipalityBoundariesAttempted: false,
    tileHealth: { status: "idle", loaded: 0, failed: 0, pending: 0, style: "osm" },
    layerBrgySearch: "",
    showLayerLegend: false,
    isNavigatingTrip: false,
    navStepIndex: 0,
    is3DMode: false,
    buildings: [],
    isLoadingBuildings: false,
    buildingError: null,
    buildingFilter: "all", // all | business | house | civic
    selectedBuilding: null,
    // Complete Marinduque Places, Geography & Privacy-Safe Directory state
    osmPlaces: [],
    adminPlaces: [],
    placeCorrections: [],
    selectedPlace: null,
    isLoadingPlaces: false,
    placesError: null,
    placesLoadedOnce: false,
    envFeatures: {}, // envType -> array of { id, name, featureType, coords, isPolygon, source }
    envLoading: {},
    placesDirTown: "All",
    placesDirCat: "all",
    placesDirQuery: "",
    originPoint: { name: "Boac Town Center", lat: 13.44661, lng: 121.84173 },
    destinationPoint: null,
    activePlan: null,
    tripOptions: [],
    selectedOptionIndex: 0,
    recentSearches: [],
    routesSearch: "",
    routesFilter: "all", // all | near_you | observed | saved
    routesSort: "nearest", // nearest | name
    expandedRouteId: null,
    routeDirBack: {}, // routeId -> boolean (Going=false, Back=true)
    communityFilter: "all",
    expandedPostId: null,
    savedSubTab: 0, // 0 Places | 1 Routes | 2 Trips
    // Driver & Fare state (zero fake fares, zero fake posts)
    driverProfile: null,
    editingDriver: false,
    fareReports: [],
    posts: [],
    savedPlaces: [],
    savedRouteIds: [],
    savedRouteAliases: {},
    savedTrips: [],
    recentDestinations: [],
    multiStopPlan: null,
    offlineDirectoryMeta: null,
    offlineRegionState: {},
    rideReports: [],
    routeIssues: [],
    // Fare Guide UI state (strictly read-only for commuters)
    fareGuideTab: "barangays", // barangays | routes
    fareGuideMode: "all", // all | jeepney | tricycle | ferry
    fareGuideMuni: "All",
    fareGuideSearch: "",
    // Phase 2 + Live GPS Tracking & Real-Time Journey Monitoring
    liveMeter: {
      sessionId: "",
      tripCode: "",
      status: "idle", // idle | acquiring | tracking | paused | stale | disconnected | error
      mode: "jeepney",
      originLabel: "Current GPS",
      destinationLabel: "",
      baseFare: 13,
      baseKm: 4,
      perKmRate: 1.8,
      fareType: "regular",
      distanceMeters: 0,
      farePhp: 13,
      speedKmh: null,
      heading: null,
      accuracyM: null,
      elapsedSec: 0,
      points: [],
      shareBeacon: false,
      allowedAudience: "private_only", // private_only | authorized_monitors | community_live
      recordJourneyPath: true,
      retentionDays: 30,
      lastFixMs: 0,
      startedAtMs: 0,
      lastCloudSyncMs: 0,
      syncWritesCount: 0,
      queuedOfflineUpdates: 0,
      error: null
    },
    followUserLocation: true,
    pendingSessionCheckpoint: null,
    trackingPrefs: { allowedAudience: "private_only", recordJourneyPath: true, retentionDays: 30 },
    trackingHistory: [],
    recordedGpsTrips: [],
    replayedTripId: null,
    // Phase 3 & 4 + Desktop Live Monitoring Dashboard
    routesViewMode: "routes", // routes | terminals
    routesModeFilter: "all", // all | jeepney | tricycle | ferry
    terminalsMuniFilter: "All",
    dashTab: "sessions", // sessions | vehicles | trips | admin | places_qa | audit
    dashMuniFilter: "All",
    dashModeFilter: "all", // all | jeepney | tricycle | ferry
    dashStatusFilter: "all",
    dashLiveStatusFilter: "all", // all | active | paused | ended | stale | disconnected
    dashSelectedSessionId: null,
    monitorRole: "commuter", // commuter | authorized_monitor
    dashSearch: "",
    adminRoutes: [],
    adminTerminals: [],
    auditLogs: [],
    // SANI
    saniMessages: [
      {
        id: "welcome",
        fromUser: false,
        text: "Hi! I'm SANI, your Marinduque commute assistant. Ask me about jeepney, tricycle & ferry routes, driver-published fares, nearby stops, or directions — for example \"How do I get to Balanacan Port from Boac?\"",
        suggestions: [
          "How do I get from Boac to Balanacan Port?",
          "Magkano ang pamasahe papuntang Gasan?",
          "Saan ang pinakamalapit na sakayan?"
        ]
      }
    ]
  };

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      if (val === null || val === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function loadPersisted() {
    state.prefs = { ...state.prefs, ...readJson(KEYS.prefs, {}) };
    const drv = readJson(KEYS.driver, null);
    state.driverProfile = drv && isAllowedMode(drv.vehicleType) ? drv : null;
    state.fareReports = (readJson(KEYS.fares, []) || []).filter(
      (f) => f && f.fareRegular > 0 && isAllowedMode(f.vehicleType)
    );
    state.posts = readJson(KEYS.posts, []);
    state.savedPlaces = readJson(KEYS.savedPlaces, []);
    state.savedRouteIds = readJson(KEYS.savedRoutes, []);
    state.savedRouteAliases = readJson(KEYS.savedRouteAliases, {}) || {};
    state.savedTrips = readJson(KEYS.savedTrips, []);
    state.recentDestinations = readJson(KEYS.recentDestinations, []) || [];
    state.offlineRegionState = readJson(KEYS.offlineRegions, {}) || {};
    state.rideReports = readJson(KEYS.rideReports, []);
    state.routeIssues = readJson(KEYS.routeIssues, []);
    state.recordedGpsTrips = (readJson(KEYS.gpsTrips, []) || []).filter((t) => t && isAllowedMode(t.mode || "jeepney"));
    const nowMs = Date.now();
    state.trackingHistory = (readJson(KEYS.trackingHistory, []) || [])
      .filter((h) => h && isAllowedMode(h.mode || "jeepney") && (!h.expiresAtMs || h.expiresAtMs > nowMs));
    state.trackingPrefs = { ...state.trackingPrefs, ...(readJson(KEYS.trackingPrefs, {}) || {}) };
    const savedRole = readJson(KEYS.monitorRole, "commuter");
    state.monitorRole = savedRole === "authorized_monitor" ? "authorized_monitor" : "commuter";
    const ckpt = readJson(KEYS.liveSessionCheckpoint, null);
    if (ckpt && ckpt.sessionId && (nowMs - (ckpt.savedAtMs || 0)) < 6 * 3600 * 1000) {
      state.pendingSessionCheckpoint = ckpt;
    } else {
      state.pendingSessionCheckpoint = null;
      if (ckpt) writeJson(KEYS.liveSessionCheckpoint, null);
    }
    state.adminRoutes = (readJson(KEYS.adminRoutes, []) || []).filter((r) => r && isAllowedMode(r.mode || r.transportType || "jeepney"));
    state.adminTerminals = (readJson(KEYS.adminTerminals, []) || []).filter((t) => t && isAllowedMode(t.mode || "jeepney"));
    state.adminPlaces = readJson(KEYS.adminPlaces, []) || [];
    state.placeCorrections = readJson(KEYS.placeCorrections, []) || [];
    state.auditLogs = readJson(KEYS.auditLogs, []) || [];
    if (!["all", "jeepney", "tricycle", "ferry"].includes(state.prefs.preferredMode)) state.prefs.preferredMode = "all";
    if (!Array.isArray(state.prefs.favoriteMunicipalities)) state.prefs.favoriteMunicipalities = [];
    const savedLayerCfg = readJson(KEYS.mapLayers, null);
    if (savedLayerCfg && typeof savedLayerCfg === "object") {
      state.mapLayers = { ...defaultMapLayersState(), ...(savedLayerCfg.layers || {}) };
      if (typeof savedLayerCfg.satelliteLabelsEnabled === "boolean") {
        state.satelliteLabelsEnabled = savedLayerCfg.satelliteLabelsEnabled;
      }
    } else {
      state.mapLayers = defaultMapLayersState();
    }
    state.showAllStops = !!state.mapLayers.all_stops;
    state.showJeepneyRoutes = !!state.mapLayers.jeepney_routes;
  }

  function persistMapLayerPrefs() {
    state.showAllStops = !!state.mapLayers.all_stops;
    state.showJeepneyRoutes = !!state.mapLayers.jeepney_routes;
    writeJson(KEYS.mapLayers, {
      layers: state.mapLayers,
      satelliteLabelsEnabled: state.satelliteLabelsEnabled
    });
  }

  function setMapLayerEnabled(layerId, enabled) {
    state.mapLayers[layerId] = !!enabled;
    persistMapLayerPrefs();
    if (!enabled) return;
    if (layerId === "municipality_boundaries" && !state.municipalityBoundariesAttempted && !state.isLoadingMunicipalityBoundaries) {
      loadMunicipalityBoundaries();
    }
    const def = MAP_LAYER_DEFS.find((d) => d.id === layerId);
    if (def && def.categoryKey && !state.placesLoadedOnce && !state.isLoadingPlaces) {
      fetchOsmPlacesForWeb(state.camera.lat, state.camera.lng, true);
    }
    if (def && def.envType && !state.envFeatures[def.envType] && !state.envLoading[def.envType]) {
      fetchOsmEnvLayerForWeb(def.envType);
    }
    if ((layerId === "residential_buildings" || layerId === "commercial_buildings") && state.camera.zoom >= 14.5) {
      scheduleFetch3DBuildings(true);
    }
  }

  // Strict Residential Privacy Guard (strips homeowner names/PII from private houses)
  function sanitizeBuildingPrivacy(b) {
    if (!b) return b;
    if (b.category === "house") {
      return {
        ...b,
        name: "Residential Building",
        hasOfficialName: false,
        owner: null,
        phone: null,
        email: null
      };
    }
    return b;
  }

  function nearestMunicipalityName(lat, lng) {
    let best = "Boac";
    let bestD = Infinity;
    for (const [mName, mLat, mLng] of MUNI_CENTERS) {
      const d = haversineKm(lat, lng, mLat, mLng);
      if (d < bestD) { bestD = d; best = mName; }
    }
    return best;
  }

  function classifyOsmPlaceCategory(tags) {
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

  function getMergedPlaces() {
    const raw = [];
    // 1. Admin verified/curated places (highest priority)
    for (const p of (state.adminPlaces || [])) {
      if (p && p.name && typeof p.lat === "number" && typeof p.lng === "number") raw.push(p);
    }
    // 2. Verified stops / terminals / seaports from MoryonGo transit dataset
    for (const s of (state.stops || [])) {
      if (!s || !s.name || typeof s.lat !== "number" || typeof s.lng !== "number") continue;
      raw.push({
        id: "stop_place_" + s.id,
        name: s.name,
        category: "transportation_terminals",
        subCategory: s.kind === "port" ? "Seaport / Ferry Terminal" : (s.kind === "terminal" ? "Transport Terminal" : "Commuter Stop"),
        municipality: nearestMunicipalityName(s.lat, s.lng),
        barangay: s.barangay || "",
        address: s.barangay ? `Brgy. ${s.barangay}, ${nearestMunicipalityName(s.lat, s.lng)}, Marinduque` : `${nearestMunicipalityName(s.lat, s.lng)}, Marinduque`,
        lat: s.lat,
        lng: s.lng,
        verificationStatus: "verified",
        source: "MoryonGo Verified Transit Dataset",
        lastVerifiedDate: "Verified Transit Stop",
        stopId: s.id
      });
    }
    // 3. Imported OSM places
    for (const p of (state.osmPlaces || [])) {
      if (p && p.name && typeof p.lat === "number" && typeof p.lng === "number") raw.push(p);
    }
    // Deduplicate by normalized name + proximity (~85m), keeping higher-trust verification status
    const rank = { verified: 5, community_submitted: 4, imported_unverified: 3, needs_review: 2, inactive: 1, unavailable: 0 };
    const out = [];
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

  async function fetchOsmPlacesForWeb(centerLat, centerLng, fullIsland = false) {
    if (state.isLoadingPlaces) return;
    state.isLoadingPlaces = true;
    state.placesError = null;
    const bbox = fullIsland
      ? "13.18,121.79,13.56,122.16"
      : `${Math.max(13.17, centerLat - 0.045).toFixed(4)},${Math.max(121.78, centerLng - 0.045).toFixed(4)},${Math.min(13.58, centerLat + 0.045).toFixed(4)},${Math.min(122.17, centerLng + 0.045).toFixed(4)}`;
    const query = `[out:json][timeout:18];(node["name"]["amenity"](${bbox});way["name"]["amenity"](${bbox});node["name"]["shop"](${bbox});way["name"]["shop"](${bbox});node["name"]["tourism"](${bbox});way["name"]["tourism"](${bbox});node["name"]["healthcare"](${bbox});node["name"]["office"](${bbox});node["name"]["leisure"](${bbox});node["name"]["historic"](${bbox}););out center 400;`;
    let loaded = false;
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
        const json = await res.json();
        const parsed = [];
        for (const el of (json.elements || [])) {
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
        const byId = new Map((state.osmPlaces || []).map((p) => [p.id, p]));
        for (const p of parsed) byId.set(p.id, p);
        state.osmPlaces = Array.from(byId.values());
        state.placesLoadedOnce = true;
        loaded = true;
        break;
      } catch (_) {}
    }
    state.isLoadingPlaces = false;
    if (!loaded) {
      state.placesError = "OpenStreetMap Overpass is busy right now. Showing verified MoryonGo places.";
    }
    drawMapCanvas();
    if (document.getElementById("modalRoot")?.innerHTML) {
      // Keep UI responsive without closing user modals
    }
  }

  async function fetchOsmEnvLayerForWeb(envType) {
    if (state.envLoading[envType]) return;
    state.envLoading[envType] = true;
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
    if (!qBody) { state.envLoading[envType] = false; return; }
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
        const json = await res.json();
        const list = [];
        for (const el of (json.elements || [])) {
          const tags = el.tags || {};
          const name = tags.name || "";
          if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
            list.push({ id: `${envType}_${el.id}`, name, featureType: envType, coords: [[el.lon, el.lat]], isPoint: true, isPolygon: false, source: "OpenStreetMap" });
          } else if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 2) {
            const coords = el.geometry.map((g) => [g.lon, g.lat]);
            const first = coords[0], last = coords[coords.length - 1];
            const isClosed = coords.length >= 4 && Math.abs(first[0] - last[0]) < 1e-5 && Math.abs(first[1] - last[1]) < 1e-5;
            list.push({ id: `${envType}_${el.id}`, name, featureType: envType, coords, isPoint: false, isPolygon: isClosed && envType !== "roads_streets" && envType !== "rivers_waterways", source: "OpenStreetMap" });
          } else if (el.type === "relation" && Array.isArray(el.members)) {
            for (const m of el.members) {
              if (Array.isArray(m.geometry) && m.geometry.length >= 2) {
                list.push({ id: `${envType}_${el.id}_${m.ref}`, name, featureType: envType, coords: m.geometry.map((g) => [g.lon, g.lat]), isPoint: false, isPolygon: false, source: "OpenStreetMap" });
              }
            }
          }
        }
        state.envFeatures[envType] = list;
        break;
      } catch (_) {}
    }
    state.envLoading[envType] = false;
    drawMapCanvas();
  }

  function clusterPlacesForZoom(places, zoom, selectedId) {
    if (zoom >= 13.4 || places.length <= 1) {
      return { singles: places, clusters: [] };
    }
    const cellDeg = zoom < 11.2 ? 0.045 : (zoom < 12.2 ? 0.022 : 0.010);
    const buckets = new Map();
    const singles = [];
    for (const p of places) {
      if (selectedId && p.id === selectedId) {
        singles.push(p);
        continue;
      }
      const key = `${Math.floor(p.lat / cellDeg)}:${Math.floor(p.lng / cellDeg)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(p);
    }
    const clusters = [];
    for (const list of buckets.values()) {
      if (list.length === 1) {
        singles.push(list[0]);
      } else {
        const avgLat = list.reduce((a, b) => a + b.lat, 0) / list.length;
        const avgLng = list.reduce((a, b) => a + b.lng, 0) / list.length;
        clusters.push({ lat: avgLat, lng: avgLng, count: list.length, places: list, color: getPlaceCategoryDef(list[0].category).color });
      }
    }
    return { singles, clusters };
  }

  function normalizeSearchToken(s) {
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

  function levenshteinSmall(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > 2) return 3;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let cur = [i];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
    }
    return prev[b.length];
  }

  function fuzzyScore(rawQuery, rawTarget) {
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

  function searchAllMarinduque(query) {
    const q = normalizeSearchToken(query);
    if (!q) return [];
    const results = [];

    // 1. Place Categories (e.g. "hospital", "restaurants", "banks", "schools")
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

    // 2. Merged Places & Establishments
    for (const p of getMergedPlaces()) {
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

    // 3. Commuter Stops & Terminals
    for (const s of (state.stops || [])) {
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

    // 4. All 6 Municipalities
    for (const [mName, mLat, mLng] of MUNI_CENTERS) {
      const sc = fuzzyScore(q, mName);
      if (sc > 0) {
        const mRec = (state.municipalities || []).find((m) => m.name === mName);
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

    // 5. All 218 PSGC Barangays
    for (const m of (state.municipalities || [])) {
      const center = MUNI_CENTERS.find(([nm]) => nm === m.name);
      for (const bItem of (m.barangays || [])) {
        const bName = typeof bItem === "string" ? bItem : (bItem?.name || "");
        if (!bName) continue;
        const sc = fuzzyScore(q, `${bName} ${m.name}`);
        if (sc > 0) {
          const matchedStop = (state.stops || []).find((s) => (s.barangay || "").toLowerCase() === bName.toLowerCase());
          results.push({
            kind: "barangay",
            id: `brgy_${m.name}_${bName}`,
            title: `Brgy. ${bName}`,
            subtitle: `${m.name}, Marinduque · PSGC Barangay`,
            icon: "🏘️",
            lat: matchedStop ? matchedStop.lat : (center ? center[1] : 13.4466),
            lng: matchedStop ? matchedStop.lng : (center ? center[2] : 121.8417),
            municipality: m.name,
            barangay: bName,
            stop: matchedStop || null,
            score: sc
          });
        }
      }
    }

    // 6. Named Public / Commercial Buildings (NEVER private houses!)
    for (const b of (state.buildings || [])) {
      if (!b || b.category === "house" || !b.hasOfficialName) continue;
      const sc = fuzzyScore(q, `${b.name} ${b.subType || ""}`);
      if (sc > 0) {
        results.push({
          kind: "building",
          id: "bld_" + b.id,
          title: b.name,
          subtitle: `${b.subType || "Public Building"} · Marinduque`,
          icon: "🏢",
          lat: b.centerLat,
          lng: b.centerLng,
          building: b,
          score: sc
        });
      }
    }

    // 7. Loaded Geographic Features (roads, rivers, parks, beaches)
    for (const list of Object.values(state.envFeatures || {})) {
      for (const f of (list || [])) {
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

    // Deduplicate & sort top 10
    const seen = new Set();
    return results
      .sort((a, b) => b.score - a.score)
      .filter((r) => {
        const key = `${r.kind}:${r.title.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 10);
  }

  function clearOptionalMapLayers() {
    for (const def of MAP_LAYER_DEFS) {
      if (def.optional) state.mapLayers[def.id] = false;
    }
    persistMapLayerPrefs();
  }

  function restoreDefaultMapSettings() {
    state.prefs.mapStyle = "osm";
    state.satelliteLabelsEnabled = true;
    state.mapLayers = defaultMapLayersState();
    writeJson(KEYS.prefs, state.prefs);
    persistMapLayerPrefs();
  }

  function getOfflineAvailabilityInfo(fil) {
    const regions = Object.values(state.offlineRegionState || {});
    const readyRegions = regions.filter((r) => r && r.status === "ready" && (r.tilesDownloaded || 0) > 0);
    const totalTiles = readyRegions.reduce((acc, r) => acc + (r.tilesDownloaded || 0), 0);
    const hasDir = !!state.offlineDirectoryMeta;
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
        ? (fil
            ? "Naka-cache ang direktoryo ng ruta at barangay; mag-download ng rehiyon sa Offline Maps para sa detalyadong mapa."
            : "Transit routes & barangay directory are cached locally; download a region in Offline Maps for offline street tiles.")
        : (fil
            ? "Magaang offline vector view ng 6 bayan. Mag-download ng rehiyon sa Offline Maps para sa detalyadong kalsada."
            : "Lightweight Marinduque vector view of 6 towns. Download regions in Offline Maps for offline road tiles.")
    };
  }

  async function loadMunicipalityBoundaries() {
    if (state.isLoadingMunicipalityBoundaries) return;
    state.isLoadingMunicipalityBoundaries = true;
    state.municipalityBoundariesAttempted = true;
    const query = `[out:json][timeout:14];area["name"="Marinduque"]["admin_level"="4"]->.p;(relation["boundary"="administrative"]["admin_level"="6"](area.p););out geom;`;
    for (const ep of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetch(ep, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "data=" + encodeURIComponent(query)
        });
        if (!res.ok) continue;
        const json = await res.json();
        const parsed = [];
        for (const el of (json.elements || [])) {
          const name = el?.tags?.name;
          if (!name) continue;
          const rings = [];
          for (const m of (el.members || [])) {
            if (m.role === "outer" && Array.isArray(m.geometry) && m.geometry.length >= 3) {
              rings.push(m.geometry.map((pt) => [pt.lon, pt.lat]));
            }
          }
          if (rings.length) {
            parsed.push({ name, rings });
          }
        }
        if (parsed.length) {
          state.municipalityBoundaries = parsed;
          break;
        }
      } catch (_) {}
    }
    state.isLoadingMunicipalityBoundaries = false;
    if (state.tab === "map" && !state.subScreen) drawMapCanvas();
  }

  function classifyStopHub(stop) {
    const nm = (stop.name || "").toLowerCase();
    const kd = (stop.kind || "").toLowerCase();
    if (kd === "port" || nm.includes("port") || nm.includes("pier") || nm.includes("wharf")) return "seaport";
    if (kd === "tricycle" || nm.includes("toda") || nm.includes("tricycle")) return "tricycle";
    if (kd === "terminal" || nm.includes("terminal") || nm.includes("public market")) return "jeepney";
    return null;
  }

  function collectVerifiedHubs() {
    const out = [];
    const seen = new Set();
    for (const s of (state.stops || [])) {
      const cat = classifyStopHub(s);
      if (!cat) continue;
      const key = `${cat}:${(s.name || "").toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: s.id, name: s.name, municipality: s.municipality || "", category: cat, lat: s.lat, lng: s.lng, stop: s });
    }
    for (const t of (state.adminTerminals || [])) {
      if (!isAllowedMode(t.mode || "jeepney")) continue;
      const cat = t.mode === "ferry" ? "seaport" : (t.mode === "tricycle" ? "tricycle" : "jeepney");
      const key = `${cat}:${(t.name || "").toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: t.id, name: t.name, municipality: t.municipality || "", category: cat, lat: t.lat, lng: t.lng, stop: null });
    }
    return out;
  }

  function clusterStopsForZoom(stops, zoom, selectedStopId) {
    if (zoom >= 12.2 || !stops || stops.length <= 4) {
      return { singles: stops || [], clusters: [] };
    }
    const thresholdDeg = zoom < 10.6 ? 0.045 : 0.025;
    const used = new Set();
    const singles = [];
    const clusters = [];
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

  function distPointToSegPx(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function updateTileStatusBannerDom() {
    const host = document.getElementById("mapTileStatusWrap");
    if (!host) return;
    const th = state.tileHealth || {};
    const styleDef = getMapBaseStyleDef(state.prefs.mapStyle);
    if (!styleDef.usesNetworkTiles) {
      host.innerHTML = "";
      return;
    }
    if (th.failed >= 2 && th.loaded === 0) {
      const fb = state.prefs.mapStyle === "satellite" ? "osm" : "parchment";
      const fbLabel = fb === "osm" ? "Switch to Street" : "Use Island Map";
      host.innerHTML = `
        <div class="tile-status-pill error">
          <span>⚠️ Map tiles unavailable</span>
          <button type="button" class="tile-status-btn" id="retryTilesBtn">Retry</button>
          <button type="button" class="tile-status-btn primary" id="fallbackStyleBtn">${fbLabel}</button>
        </div>
      `;
      const rb = document.getElementById("retryTilesBtn");
      if (rb) rb.onclick = () => {
        for (const k of Array.from(tileCache.keys())) {
          if (k.startsWith(`${state.prefs.mapStyle}/`) || k.startsWith("satellite_labels/")) tileCache.delete(k);
        }
        state.tileHealth = { status: "loading", loaded: 0, failed: 0, pending: 0, style: state.prefs.mapStyle };
        drawMapCanvas();
      };
      const fbBtn = document.getElementById("fallbackStyleBtn");
      if (fbBtn) fbBtn.onclick = () => {
        state.prefs.mapStyle = fb;
        writeJson(KEYS.prefs, state.prefs);
        render();
      };
    } else if (th.pending > 0 && th.loaded === 0) {
      host.innerHTML = `<div class="tile-status-pill loading"><span>⏳ Loading ${esc(styleDef.titleEn)} tiles…</span></div>`;
    } else {
      host.innerHTML = "";
    }
  }

  // Phase 6: Public Offline Commuter Directory Cache (strictly public transit data only — never admin audit logs or PII)
  function savePublicOfflineDirectorySnapshot() {
    const snap = {
      syncedAtMs: Date.now(),
      stops: state.stops || [],
      routes: (state.routes || []).map((r) => ({ id: r.id, code: r.code, name: r.name, mode: r.mode, color: r.color, distanceKm: r.distanceKm, stopIds: r.stopIds, coords: r.coords })),
      municipalities: state.municipalities || [],
      publicFareCount: (state.fareReports || []).length
    };
    writeJson(KEYS.offlineDirectory, snap);
    state.offlineDirectoryMeta = { syncedAtMs: snap.syncedAtMs, routesCount: snap.routes.length, stopsCount: snap.stops.length, barangaysCount: state.allBarangays.length };
  }

  function hydrateOfflineDirectoryIfNeeded() {
    const snap = readJson(KEYS.offlineDirectory, null);
    if (!snap) return false;
    state.stops = snap.stops || [];
    state.routes = snap.routes || [];
    state.municipalities = snap.municipalities || [];
    state.allBarangays = state.municipalities.flatMap((m) => m.barangays || []);
    state.offlineDirectoryMeta = { syncedAtMs: snap.syncedAtMs, routesCount: state.routes.length, stopsCount: state.stops.length, barangaysCount: state.allBarangays.length };
    return true;
  }

  function computeRegionTileCoords(region) {
    const coords = [];
    for (let z = region.minZoom; z <= region.maxZoom; z++) {
      const n = Math.pow(2, z);
      const xMin = Math.floor(((region.minLng + 180) / 360) * n);
      const xMax = Math.floor(((region.maxLng + 180) / 360) * n);
      const latToY = (lat) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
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

  // Strictly compliant Esri ArcGIS tile URL (NEVER tile.openstreetmap.org)
  function offlineTileUrlFor(z, x, y) {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  }

  async function startOfflineRegionDownload(regionId) {
    const def = OFFLINE_REGIONS_DEF.find((r) => r.id === regionId);
    if (!def) return;
    if (state.isOffline) { showToast("Connect to internet to download map tiles"); return; }
    const coords = computeRegionTileCoords(def);
    offlineDownloadAbort[regionId] = false;
    const prev = state.offlineRegionState[regionId] || {};
    let done = prev.status === "paused" ? (prev.downloadedTiles || 0) : 0;
    let bytes = prev.status === "paused" ? (prev.bytes || 0) : 0;
    state.offlineRegionState[regionId] = { status: "downloading", totalTiles: coords.length, downloadedTiles: done, bytes, updatedAtMs: Date.now() };
    writeJson(KEYS.offlineRegions, state.offlineRegionState);
    render();
    let cache = null;
    try { if ("caches" in window) cache = await caches.open(OFFLINE_TILE_CACHE_NAME); } catch (_) {}
    for (let i = done; i < coords.length; i++) {
      if (offlineDownloadAbort[regionId]) {
        state.offlineRegionState[regionId] = { status: "paused", totalTiles: coords.length, downloadedTiles: i, bytes, updatedAtMs: Date.now() };
        writeJson(KEYS.offlineRegions, state.offlineRegionState);
        render();
        return;
      }
      const { z, x, y } = coords[i];
      const url = offlineTileUrlFor(z, x, y);
      try {
        const res = await fetch(url, { mode: "cors" });
        if (res && res.ok) {
          const clone = res.clone();
          const blob = await res.blob();
          bytes += blob.size || 14000;
          if (cache) await cache.put(url, clone);
        }
      } catch (_) {
        bytes += 12000;
      }
      done = i + 1;
      if (done % 6 === 0 || done === coords.length) {
        state.offlineRegionState[regionId] = {
          status: done === coords.length ? "downloaded" : "downloading",
          totalTiles: coords.length,
          downloadedTiles: done,
          bytes,
          updatedAtMs: Date.now()
        };
        writeJson(KEYS.offlineRegions, state.offlineRegionState);
        if (state.subScreen === "offline_maps") render();
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    showToast(`Downloaded ${def.nameEn} for offline use`);
    render();
  }

  function pauseOfflineRegionDownload(regionId) {
    offlineDownloadAbort[regionId] = true;
    const cur = state.offlineRegionState[regionId];
    if (cur) {
      cur.status = "paused";
      writeJson(KEYS.offlineRegions, state.offlineRegionState);
      render();
    }
  }

  async function deleteOfflineRegion(regionId) {
    offlineDownloadAbort[regionId] = true;
    const def = OFFLINE_REGIONS_DEF.find((r) => r.id === regionId);
    if (def && "caches" in window) {
      try {
        const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
        for (const { z, x, y } of computeRegionTileCoords(def)) {
          await cache.delete(offlineTileUrlFor(z, x, y));
        }
      } catch (_) {}
    }
    delete state.offlineRegionState[regionId];
    writeJson(KEYS.offlineRegions, state.offlineRegionState);
    showToast("Removed offline region tiles");
    render();
  }

  async function clearAllOfflineWebData() {
    Object.keys(offlineDownloadAbort).forEach((k) => { offlineDownloadAbort[k] = true; });
    if ("caches" in window) {
      try { await caches.delete(OFFLINE_TILE_CACHE_NAME); } catch (_) {}
    }
    state.offlineRegionState = {};
    state.offlineDirectoryMeta = null;
    state.recentDestinations = [];
    writeJson(KEYS.offlineRegions, {});
    writeJson(KEYS.offlineDirectory, null);
    writeJson(KEYS.recentDestinations, []);
    showToast("Cleared offline maps, directory cache & recent destinations");
    render();
  }

  function appendAuditLog(action, entityType, entityId, summary) {
    const entry = {
      id: "aud_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      action,
      entityType,
      entityId,
      summary,
      actor: state.driverProfile ? state.driverProfile.driverName : "Web Admin",
      createdAtMs: Date.now()
    };
    state.auditLogs.unshift(entry);
    if (state.auditLogs.length > 200) state.auditLogs = state.auditLogs.slice(0, 200);
    writeJson(KEYS.auditLogs, state.auditLogs);
  }

  function getAllMergedRoutes() {
    const base = (state.routes || []).map((r) => ({
      ...r,
      mode: isAllowedMode(r.mode) ? r.mode : "jeepney",
      verificationStatus: r.verificationStatus || "verified",
      scheduleNote: r.scheduleNote || "",
      municipality: r.municipality || guessMunicipality(r.origin || r.name)
    }));
    const custom = (state.adminRoutes || []).map((r) => ({
      ...r,
      mode: isAllowedMode(r.mode) ? r.mode : "jeepney",
      color: r.color || (r.mode === "ferry" ? "#0369A1" : r.mode === "tricycle" ? "#2F6F4E" : "#B3122C"),
      stopIds: r.stopIds || [],
      coords: r.coords || [],
      distanceKm: Number(r.distanceKm) || 0,
      isCustomAdmin: true
    }));
    return [...base, ...custom];
  }

  function getAllTerminalsAndPorts() {
    const base = (state.stops || [])
      .filter((s) => s.kind === "terminal" || s.kind === "port" || s.kind === "hub" || s.id === "balanacan" || s.id === "boac" || s.id === "gasan" || s.id === "santacruz" || s.id === "torrijos" || s.id === "buenavista" || s.id === "mogpog")
      .map((s) => ({
        id: s.id,
        name: s.name,
        municipality: s.municipality || guessMunicipality(s.barangay || s.name),
        barangay: s.barangay || "",
        mode: s.kind === "port" || s.id === "balanacan" ? "ferry" : "jeepney",
        terminalType: s.kind === "port" || s.id === "balanacan" ? "ferry_port" : "jeepney_terminal",
        lat: s.lat,
        lng: s.lng,
        operatingHours: "",
        verificationStatus: "verified",
        isCustomAdmin: false
      }));
    const custom = (state.adminTerminals || []).map((t) => ({ ...t, isCustomAdmin: true }));
    return [...base, ...custom];
  }

  function guessMunicipality(text) {
    const s = String(text || "").toLowerCase();
    for (const [m] of MUNI_CENTERS) {
      if (s.includes(m.toLowerCase())) return m;
    }
    return "Boac";
  }

  function computeLiveMeterFare(distanceMeters, baseFare, baseKm, perKmRate, fareType) {
    const km = Math.max(0, distanceMeters / 1000);
    const extraKm = Math.max(0, km - Math.max(0, baseKm));
    let total = Math.max(0, baseFare) + extraKm * Math.max(0, perKmRate);
    if (fareType === "discounted") total *= 0.8;
    return Math.round(total * 4) / 4;
  }

  const AUDIENCE_LABELS = {
    private_only: "Private Only",
    authorized_monitors: "Authorized Monitors",
    community_live: "Community Live"
  };

  function audienceLabel(key) {
    return AUDIENCE_LABELS[key] || "Private Only";
  }

  function formatDurationClock(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    if (hh > 0) return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  }

  function saveLiveCheckpoint() {
    const m = state.liveMeter;
    if (!m || m.status === "idle" || !m.sessionId) {
      writeJson(KEYS.liveSessionCheckpoint, null);
      return;
    }
    writeJson(KEYS.liveSessionCheckpoint, {
      sessionId: m.sessionId,
      tripCode: m.tripCode,
      mode: m.mode,
      originLabel: m.originLabel,
      destinationLabel: m.destinationLabel,
      baseFare: m.baseFare,
      baseKm: m.baseKm,
      perKmRate: m.perKmRate,
      fareType: m.fareType,
      distanceMeters: m.distanceMeters,
      elapsedSec: m.elapsedSec,
      shareBeacon: m.shareBeacon,
      allowedAudience: m.allowedAudience,
      recordJourneyPath: m.recordJourneyPath,
      retentionDays: m.retentionDays,
      startedAtMs: m.startedAtMs,
      lastFixMs: m.lastFixMs,
      points: m.points.slice(-120),
      savedAtMs: Date.now()
    });
  }

  function deriveLiveSessionState(sess, nowMs = Date.now()) {
    if (!sess) return "ended";
    if (sess.status === "ended") return "ended";
    if (sess.status === "paused") return "paused";
    const age = Math.max(0, nowMs - (sess.lastUpdatedAtMs || sess.startTimeMs || nowMs));
    if (sess.status === "disconnected" || age > 120000) return "disconnected";
    if (sess.status === "stale" || age > 35000) return "stale";
    return "active";
  }

  function getLiveSessionsForMonitor() {
    const nowMs = Date.now();
    const list = [];
    const lm = state.liveMeter;
    if (lm.status !== "idle" && lm.points.length > 0) {
      const lastPt = lm.points[lm.points.length - 1];
      const sess = {
        sessionId: lm.sessionId || "local_active_session",
        userId: "current_browser_user",
        displayName: state.driverProfile
          ? `${state.driverProfile.driverName} (#${state.driverProfile.bodyNumber || "MRQ"})`
          : "My Live GPS Device",
        tripCode: lm.tripCode || "MRQ-LIVE",
        mode: lm.mode,
        municipality: state.driverProfile?.municipality || nearestMunicipalityName(lastPt.lat, lastPt.lng),
        originName: lm.originLabel || "Current GPS",
        destinationName: lm.destinationLabel || state.activePlan?.toName || "In transit",
        latitude: lastPt.lat,
        longitude: lastPt.lng,
        accuracy: typeof lm.accuracyM === "number" ? lm.accuracyM : null,
        speed: typeof lm.speedKmh === "number" ? lm.speedKmh : null,
        heading: typeof lm.heading === "number" ? lm.heading : null,
        distanceKm: lm.distanceMeters / 1000,
        farePhp: lm.farePhp,
        status: lm.status === "paused" ? "paused" : (state.isOffline ? "disconnected" : (lm.status === "stale" ? "stale" : "active")),
        sharingEnabled: !!lm.shareBeacon,
        allowedAudience: lm.shareBeacon ? (lm.allowedAudience || "authorized_monitors") : "private_only",
        startTimeMs: lm.startedAtMs || nowMs,
        lastUpdatedAtMs: lm.lastFixMs || nowMs,
        elapsedSec: lm.elapsedSec,
        isOwnSession: true
      };
      list.push(sess);
    }
    // Include recently ended sessions (within 6h) so the "Ended" filter works cleanly with real data
    for (const h of (state.trackingHistory || []).slice(0, 8)) {
      if ((nowMs - (h.endTimeMs || 0)) > 6 * 3600 * 1000) continue;
      const lastPt = (h.sampledPath && h.sampledPath.length) ? h.sampledPath[h.sampledPath.length - 1] : null;
      if (!lastPt) continue;
      list.push({
        sessionId: h.sessionId,
        userId: "current_browser_user",
        displayName: h.displayName || "My Completed Journey",
        tripCode: h.tripCode || "MRQ-END",
        mode: h.mode || "jeepney",
        municipality: h.municipality || "Boac",
        originName: h.originName || "GPS Start",
        destinationName: h.destinationName || "GPS End",
        latitude: lastPt.lat,
        longitude: lastPt.lng,
        accuracy: typeof lastPt.acc === "number" ? lastPt.acc : null,
        speed: null,
        heading: null,
        distanceKm: Number(h.distanceKm || 0),
        farePhp: Number(h.farePhp || 0),
        status: "ended",
        sharingEnabled: false,
        allowedAudience: "private_only",
        startTimeMs: h.startTimeMs || nowMs,
        lastUpdatedAtMs: h.endTimeMs || nowMs,
        elapsedSec: h.durationSeconds || 0,
        isOwnSession: true
      });
    }
    // Enforce RBAC visibility scope
    const isMonitor = state.monitorRole === "authorized_monitor";
    return list.filter((s) => {
      if (s.isOwnSession) return true;
      if (!s.sharingEnabled) return false;
      if (s.allowedAudience === "community_live") return true;
      if (s.allowedAudience === "authorized_monitors" && isMonitor) return true;
      return false;
    });
  }

  function nearestMunicipalityName(lat, lng) {
    let best = "Boac", bestD = Infinity;
    for (const [name, mLat, mLng] of MUNI_CENTERS) {
      const d = haversineKm(lat, lng, mLat, mLng);
      if (d < bestD) { bestD = d; best = name; }
    }
    return best;
  }

  function stopGpsTimers() {
    if (gpsWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
    if (gpsTickTimer !== null) {
      clearInterval(gpsTickTimer);
      gpsTickTimer = null;
    }
  }

  let smoothUserMarker = { lat: null, lng: null, rafId: null };

  function startLiveMeter(cfg, restoredCheckpoint = null) {
    if (!navigator.geolocation) {
      showToast("Browser Geolocation is not supported on this device");
      return;
    }
    stopGpsTimers();
    const mode = isAllowedMode(cfg.mode) ? cfg.mode : "jeepney";
    const baseFare = Math.max(0, Number(cfg.baseFare) || 13);
    const baseKm = Math.max(0, Number(cfg.baseKm) || 4);
    const perKmRate = Math.max(0, Number(cfg.perKmRate) || 1.8);
    const fareType = cfg.fareType === "discounted" ? "discounted" : "regular";
    const shareBeacon = !!cfg.shareBeacon;
    const allowedAudience = shareBeacon
      ? (["authorized_monitors", "community_live"].includes(cfg.allowedAudience) ? cfg.allowedAudience : "authorized_monitors")
      : "private_only";
    const recordJourneyPath = cfg.recordJourneyPath !== false;
    const retentionDays = 30;
    state.trackingPrefs = { allowedAudience, recordJourneyPath, retentionDays };
    writeJson(KEYS.trackingPrefs, state.trackingPrefs);
    state.replayedTripId = null;
    state.pendingSessionCheckpoint = null;
    state.followUserLocation = true;

    const nowMs = Date.now();
    const sessionId = restoredCheckpoint?.sessionId || `sess_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const tripCode = restoredCheckpoint?.tripCode || `MRQ-${String(nowMs).slice(-4)}`;
    const initialPoints = restoredCheckpoint?.points ? restoredCheckpoint.points.slice() : [];
    const initialDistM = restoredCheckpoint?.distanceMeters || 0;

    state.liveMeter = {
      sessionId,
      tripCode,
      status: initialPoints.length ? "tracking" : "acquiring",
      mode,
      originLabel: (cfg.originLabel || "Current GPS").trim(),
      destinationLabel: (cfg.destinationLabel || state.activePlan?.toName || "").trim(),
      baseFare,
      baseKm,
      perKmRate,
      fareType,
      distanceMeters: initialDistM,
      farePhp: computeLiveMeterFare(initialDistM, baseFare, baseKm, perKmRate, fareType),
      speedKmh: null,
      heading: null,
      accuracyM: null,
      elapsedSec: restoredCheckpoint?.elapsedSec || 0,
      points: initialPoints,
      shareBeacon,
      allowedAudience,
      recordJourneyPath,
      retentionDays,
      lastFixMs: restoredCheckpoint?.lastFixMs || 0,
      startedAtMs: restoredCheckpoint?.startedAtMs || nowMs,
      lastCloudSyncMs: 0,
      syncWritesCount: 0,
      queuedOfflineUpdates: 0,
      error: null
    };
    saveLiveCheckpoint();

    gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const m = state.liveMeter;
        if (m.status === "paused" || m.status === "idle") return;
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        const now = Date.now();
        m.accuracyM = typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 ? Math.round(accuracy) : null;
        m.heading = typeof heading === "number" && Number.isFinite(heading) && heading >= 0 ? heading : null;
        if (typeof accuracy === "number" && accuracy > 65) {
          m.status = "acquiring";
          render();
          return;
        }
        const prev = m.points[m.points.length - 1];
        let movedMeters = 0;
        if (prev) {
          const dMeters = haversineKm(prev.lat, prev.lng, latitude, longitude) * 1000;
          const dtSec = Math.max(0.5, (now - prev.ts) / 1000);
          const impliedMps = dMeters / dtSec;
          if (impliedMps > 42) {
            m.lastFixMs = now;
            m.status = state.isOffline ? "disconnected" : "tracking";
            return;
          }
          if (dMeters >= 4) {
            movedMeters = dMeters;
            m.distanceMeters += dMeters;
            m.points.push({ lat: latitude, lng: longitude, ts: now, acc: m.accuracyM });
            if (m.points.length > 600) m.points = m.points.filter((_, idx) => idx % 2 === 0 || idx === m.points.length - 1);
          }
          m.speedKmh = typeof speed === "number" && Number.isFinite(speed) && speed >= 0
            ? Number((speed * 3.6).toFixed(1))
            : (movedMeters >= 4 ? Number((impliedMps * 3.6).toFixed(1)) : null);
        } else {
          m.points.push({ lat: latitude, lng: longitude, ts: now, acc: m.accuracyM });
          m.speedKmh = typeof speed === "number" && Number.isFinite(speed) && speed >= 0 ? Number((speed * 3.6).toFixed(1)) : null;
        }
        m.lastFixMs = now;
        m.status = state.isOffline ? "disconnected" : "tracking";
        m.error = null;
        m.farePhp = computeLiveMeterFare(m.distanceMeters, m.baseFare, m.baseKm, m.perKmRate, m.fareType);

        // Adaptive write throttling: moving >= 10m & >= 4s, stationary >= 20s
        const syncIntervalMs = movedMeters >= 10 ? 4000 : 20000;
        if (now - m.lastCloudSyncMs >= syncIntervalMs) {
          if (state.isOffline) {
            m.queuedOfflineUpdates += 1;
          } else {
            m.lastCloudSyncMs = now;
            m.syncWritesCount += 1;
            m.queuedOfflineUpdates = 0;
          }
          saveLiveCheckpoint();
        }

        state.userLocation = { name: "Live GPS", lat: latitude, lng: longitude };
        if (state.tab === "map" && !state.subScreen) {
          if (state.followUserLocation) {
            state.camera.lat = latitude;
            state.camera.lng = longitude;
          }
          render();
        } else if (state.subScreen === "live_dashboard") {
          render();
        }
      },
      (err) => {
        state.liveMeter.status = "error";
        state.liveMeter.error = err?.code === 1
          ? "Location permission denied. Allow location access in your browser settings to use Live GPS Tracking."
          : (err?.message || "GPS signal unavailable");
        showToast(state.liveMeter.error);
        render();
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
    gpsTickTimer = setInterval(() => {
      const m = state.liveMeter;
      if (m.status === "tracking" || m.status === "acquiring" || m.status === "stale" || m.status === "disconnected") {
        m.elapsedSec += 1;
        if (state.isOffline) {
          m.status = "disconnected";
        } else if (m.lastFixMs > 0 && Date.now() - m.lastFixMs > 35000) {
          m.status = "stale";
        }
        if ((state.tab === "map" && !state.subScreen) || state.subScreen === "live_dashboard") {
          render();
        }
      }
    }, 1000);
    showToast(restoredCheckpoint ? `Resumed Live GPS session ${tripCode}` : "Live GPS tracking started");
    render();
  }

  function restoreInterruptedSession() {
    const ckpt = state.pendingSessionCheckpoint;
    if (!ckpt) return;
    startLiveMeter(ckpt, ckpt);
  }

  function discardInterruptedSession() {
    state.pendingSessionCheckpoint = null;
    writeJson(KEYS.liveSessionCheckpoint, null);
    showToast("Previous interrupted session ended");
    render();
  }

  function pauseLiveMeter() {
    if (["tracking", "stale", "acquiring", "disconnected"].includes(state.liveMeter.status)) {
      state.liveMeter.status = "paused";
      saveLiveCheckpoint();
      showToast("Live tracking paused");
      render();
    }
  }

  function resumeLiveMeter() {
    if (state.liveMeter.status === "paused") {
      state.liveMeter.status = state.isOffline ? "disconnected" : "tracking";
      state.liveMeter.lastFixMs = Date.now();
      saveLiveCheckpoint();
      showToast("Live tracking resumed");
      render();
    }
  }

  function toggleLiveSharing(enabled) {
    const m = state.liveMeter;
    if (m.status === "idle") return;
    m.shareBeacon = !!enabled;
    m.allowedAudience = enabled
      ? (m.allowedAudience === "private_only" ? "authorized_monitors" : m.allowedAudience)
      : "private_only";
    saveLiveCheckpoint();
    showToast(enabled ? `Sharing live location (${audienceLabel(m.allowedAudience)})` : "Stopped sharing live location — session is now Private");
    render();
  }

  function purgeExpiredTrackingHistory() {
    const nowMs = Date.now();
    const before = state.trackingHistory.length;
    state.trackingHistory = state.trackingHistory.filter((h) => !h.expiresAtMs || h.expiresAtMs > nowMs);
    writeJson(KEYS.trackingHistory, state.trackingHistory);
    const removed = before - state.trackingHistory.length;
    showToast(removed > 0 ? `Purged ${removed} expired journey record(s)` : "No expired history records found");
    render();
  }

  function stopLiveMeter(saveTrip = true) {
    stopGpsTimers();
    const m = state.liveMeter;
    const endMs = Date.now();
    if (saveTrip && (m.distanceMeters > 0 || m.points.length > 0)) {
      const distKm = Number((m.distanceMeters / 1000).toFixed(3));
      const distanceReliable = m.points.length >= 2 && m.distanceMeters >= 15;
      const firstPt = m.points[0];
      const muni = firstPt ? nearestMunicipalityName(firstPt.lat, firstPt.lng) : "Boac";
      const trip = {
        id: "gpstrip_" + endMs,
        mode: m.mode,
        originLabel: m.originLabel || "Recorded GPS Start",
        destinationLabel: m.destinationLabel || "Recorded GPS End",
        distanceKm: distKm,
        farePhp: m.farePhp,
        fareType: m.fareType,
        elapsedSec: m.elapsedSec,
        points: m.recordJourneyPath ? m.points.slice(0, 600) : [],
        startedAtMs: m.startedAtMs || endMs,
        endedAtMs: endMs
      };
      state.recordedGpsTrips.unshift(trip);
      writeJson(KEYS.gpsTrips, state.recordedGpsTrips);

      const historyRec = {
        sessionId: m.sessionId || `sess_${endMs}`,
        tripCode: m.tripCode || `MRQ-${String(endMs).slice(-4)}`,
        displayName: state.driverProfile ? state.driverProfile.driverName : "Commuter",
        mode: m.mode,
        municipality: muni,
        originName: trip.originLabel,
        destinationName: trip.destinationLabel,
        startTimeMs: m.startedAtMs || endMs,
        endTimeMs: endMs,
        durationSeconds: m.elapsedSec,
        distanceKm: distKm,
        distanceReliable,
        farePhp: m.farePhp,
        pointCount: m.points.length,
        sampledPath: m.recordJourneyPath ? m.points.slice(0, 200) : [],
        expiresAtMs: endMs + (m.retentionDays || 30) * 24 * 3600 * 1000
      };
      state.trackingHistory.unshift(historyRec);
      writeJson(KEYS.trackingHistory, state.trackingHistory);
      showToast(`Journey ended & saved · ${distKm.toFixed(2)} km · ${formatPeso(m.farePhp)}`);
    } else {
      showToast("Live GPS tracking ended");
    }
    state.liveMeter = {
      ...state.liveMeter,
      sessionId: "",
      tripCode: "",
      status: "idle",
      distanceMeters: 0,
      speedKmh: null,
      heading: null,
      accuracyM: null,
      elapsedSec: 0,
      points: [],
      shareBeacon: false,
      lastCloudSyncMs: 0,
      syncWritesCount: 0,
      queuedOfflineUpdates: 0,
      error: null
    };
    state.pendingSessionCheckpoint = null;
    writeJson(KEYS.liveSessionCheckpoint, null);
    render();
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = document.getElementById("snackbar");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2500);
  }

  function applyThemeAndPrefs() {
    const sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = state.prefs.themeMode === "dark" || (state.prefs.themeMode === "system" && sysDark);
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    document.documentElement.setAttribute("data-contrast", state.prefs.highContrast ? "high" : "normal");
    document.documentElement.setAttribute("data-text-size", state.prefs.textSize || "normal");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isDark ? "#120D0A" : "#F6EFE1");
  }

  function formatPeso(v) {
    if (typeof v !== "number" || !isFinite(v) || v <= 0) return "Ask driver";
    const r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? `₱${r}` : `₱${r.toFixed(2)}`;
  }

  function applyFareType(regular, fareType) {
    if (typeof regular !== "number" || regular <= 0) return null;
    return fareType === "discounted" ? Math.round(regular * 0.8 * 100) / 100 : regular;
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function latestDriverFare(targetId, mode = "all") {
    for (const r of state.fareReports) {
      if (r.routeId !== targetId) continue;
      if (mode !== "all" && r.vehicleType !== mode) continue;
      return r;
    }
    return null;
  }

  function getGreeting() {
    const hr = new Date().getHours();
    const fil = state.prefs.language === "fil";
    if (hr < 12) return fil ? "Magandang umaga" : "Good morning";
    if (hr < 18) return fil ? "Magandang hapon" : "Good afternoon";
    return fil ? "Magandang gabi" : "Good evening";
  }

  function nearestStops(point, limit = 6) {
    return state.stops
      .map((s) => ({ stop: s, km: haversineKm(point.lat, point.lng, s.lat, s.lng) * 1.24 }))
      .sort((a, b) => a.km - b.km)
      .slice(0, limit);
  }

  function shareTextOrCopy(text, title = "MoryonGo") {
    if (navigator.share) {
      navigator.share({ title, text }).catch(() => {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast("Copied to clipboard")).catch(() => showToast("Ready to share"));
    } else {
      showToast("Ready to share");
    }
  }

  function formatShareableTripSteps(p) {
    const fil = state.prefs.language === "fil";
    const hdr = fil
      ? `MoryonGo · Paano pumunta sa ${p.toName} mula ${p.fromName}`
      : `MoryonGo · Jeepney directions from ${p.fromName} to ${p.toName}`;
    const summary = `${Math.round(p.totalMinutes)} min · ${p.totalDistanceKm.toFixed(1)} km · ${p.totalFare ? formatPeso(p.totalFare) : "Ask driver"}`;
    const steps = (p.legs || []).map((l, i) => l.type === "walk"
      ? `${i + 1}. Walk ${Math.round(l.km * 1000)}m to ${l.toName}`
      : `${i + 1}. Ride ${l.routeCode} ${l.routeName || ""}: ${l.fromName} → ${l.toName} (${l.fare ? formatPeso(l.fare) : "Ask driver"})`
    ).join("\n");
    return `${hdr}\n${summary}\n\n${steps}`;
  }

  // Real graph-based Jeepney trip planner with Multi-Option Comparison (zero fake fares)
  function planTrip(fromPt, toPt) {
    const fromNear = nearestStops(fromPt, 4);
    const toNear = nearestStops(toPt, 4);
    if (!fromNear.length || !toNear.length) return null;

    const candidates = [];
    const seen = new Set();
    const sigOf = (c) => c.legs.map((l) => `${l.type}:${l.routeId || ""}:${l.fromName}->${l.toName}`).join("|");

    const mergedPool = getAllMergedRoutes();
    const prefMode = state.prefs.preferredMode || "all";
    const modeFiltered = prefMode === "all" ? mergedPool : mergedPool.filter((r) => r.mode === prefMode);
    const activePool = modeFiltered.length ? modeFiltered : mergedPool;

    for (const fn of fromNear) {
      for (const tn of toNear) {
        if (fn.stop.id === tn.stop.id) continue;
        // Direct verified routes (Jeepney, Tricycle, Ferry only)
        for (const r of activePool) {
          const i1 = (r.stopIds || []).indexOf(fn.stop.id);
          const i2 = (r.stopIds || []).indexOf(tn.stop.id);
          if (i1 !== -1 && i2 !== -1) {
            const rideKm = Math.max(0.8, haversineKm(fn.stop.lat, fn.stop.lng, tn.stop.lat, tn.stop.lng) * 1.28);
            const rideMin = (rideKm / 17.0) * 60 + 3;
            const walkKm = fn.km + tn.km;
            const walkMin = (walkKm / 4.6) * 60;
            const totalMin = rideMin + walkMin;
            const rMode = isAllowedMode(r.mode) ? r.mode : "jeepney";
            const fareRec = latestDriverFare(r.id, rMode) || latestDriverFare(r.id, "all");
            const fareAmt = fareRec ? applyFareType(fareRec.fareRegular, state.prefs.fareType) : null;
            const cand = {
              fromName: fromPt.name,
              toName: toPt.name,
              totalMinutes: totalMin,
              totalDistanceKm: walkKm + rideKm,
              walkKm,
              totalFare: fareAmt,
              hasUnverifiedFare: fareAmt === null,
              transfers: 0,
              fareType: state.prefs.fareType,
              primaryMode: rMode,
              legs: [
                ...(fn.km > 0.08 ? [{ type: "walk", instructionType: "walk_road", fromName: fromPt.name, toName: fn.stop.name, km: fn.km, min: (fn.km / 4.6) * 60 }] : []),
                {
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
                },
                ...(tn.km > 0.08 ? [{ type: "walk", instructionType: "walk_road", fromName: tn.stop.name, toName: toPt.name, km: tn.km, min: (tn.km / 4.6) * 60 }] : [])
              ],
              geometry: r.coords || []
            };
            const s = sigOf(cand);
            if (!seen.has(s)) { seen.add(s); candidates.push(cand); }
          }
        }
      }
    }

    // 1-transfer fallback/alternate via hubs
    const hubs = ["boac", "santacruz", "mogpog", "gasan"];
    for (const hubId of hubs) {
      const hub = state.stops.find((s) => s.id === hubId);
      if (!hub) continue;
      const r1 = activePool.find((r) => (r.stopIds || []).includes(fromNear[0].stop.id) && (r.stopIds || []).includes(hubId));
      const r2 = activePool.find((r) => (r.stopIds || []).includes(hubId) && (r.stopIds || []).includes(toNear[0].stop.id));
      if (r1 && r2 && r1.id !== r2.id) {
        const k1 = Math.max(1, haversineKm(fromNear[0].stop.lat, fromNear[0].stop.lng, hub.lat, hub.lng) * 1.28);
        const k2 = Math.max(1, haversineKm(hub.lat, hub.lng, toNear[0].stop.lat, toNear[0].stop.lng) * 1.28);
        const m1 = isAllowedMode(r1.mode) ? r1.mode : "jeepney";
        const m2 = isAllowedMode(r2.mode) ? r2.mode : "jeepney";
        const f1 = latestDriverFare(r1.id, m1) || latestDriverFare(r1.id, "all");
        const f2 = latestDriverFare(r2.id, m2) || latestDriverFare(r2.id, "all");
        const a1 = f1 ? applyFareType(f1.fareRegular, state.prefs.fareType) : null;
        const a2 = f2 ? applyFareType(f2.fareRegular, state.prefs.fareType) : null;
        const bothHaveFare = a1 !== null && a2 !== null;
        const cand = {
          fromName: fromPt.name,
          toName: toPt.name,
          totalMinutes: ((k1 + k2) / 17.0) * 60 + 14,
          totalDistanceKm: k1 + k2,
          walkKm: fromNear[0].km + toNear[0].km,
          totalFare: bothHaveFare ? a1 + a2 : null,
          hasUnverifiedFare: !bothHaveFare,
          transfers: 1,
          fareType: state.prefs.fareType,
          primaryMode: m1,
          legs: [
            { type: "ride", instructionType: "public_transit", mode: m1, routeId: r1.id, routeCode: r1.code, routeName: r1.name, color: r1.color || "#B3122C", fromName: fromNear[0].stop.name, toName: hub.name, km: k1, min: (k1 / 17.0) * 60 + 3, fare: a1 },
            { type: "ride", instructionType: "public_transit", mode: m2, routeId: r2.id, routeCode: r2.code, routeName: r2.name, color: r2.color || "#B3122C", fromName: hub.name, toName: toNear[0].stop.name, km: k2, min: (k2 / 17.0) * 60 + 3, fare: a2 }
          ],
          geometry: [...(r1.coords || []), ...(r2.coords || [])]
        };
        const s = sigOf(cand);
        if (!seen.has(s)) { seen.add(s); candidates.push(cand); }
      }
    }

    // Phase 5: Preference-aware Smart Route Recommendations (Lowest Verified Fare only from real fares)
    const rp = state.prefs.routePreference || "fastest";
    candidates.sort((a, b) => {
      if (rp === "cheapest") {
        const fa = !a.hasUnverifiedFare && a.totalFare != null ? a.totalFare : 999999;
        const fb = !b.hasUnverifiedFare && b.totalFare != null ? b.totalFare : 999999;
        if (fa !== fb) return fa - fb;
      } else if (rp === "fewer_transfers") {
        if (a.transfers !== b.transfers) return a.transfers - b.transfers;
      } else if (rp === "least_walking") {
        if (Math.abs((a.walkKm || 0) - (b.walkKm || 0)) > 0.05) return (a.walkKm || 0) - (b.walkKm || 0);
      }
      return a.totalMinutes - b.totalMinutes;
    });

    const best = candidates[0] || null;
    const options = [];
    if (best) {
      const used = new Set();
      const pushOpt = (tag, filTag, plan, reason) => {
        if (!plan) return;
        const s = sigOf(plan);
        if (used.has(s)) return;
        used.add(s);
        options.push({ tag, filTag, plan, reason });
      };
      const fastest = [...candidates].sort((a, b) => a.totalMinutes - b.totalMinutes)[0];
      const cheapestVerified = [...candidates]
        .filter((c) => !c.hasUnverifiedFare && c.totalFare != null)
        .sort((a, b) => a.totalFare - b.totalFare)[0];
      const directOrFewest = [...candidates].sort((a, b) => (a.transfers - b.transfers) || (a.totalMinutes - b.totalMinutes))[0];
      const shortestWalk = [...candidates].sort((a, b) => ((a.walkKm || 0) - (b.walkKm || 0)) || (a.totalMinutes - b.totalMinutes))[0];

      pushOpt("Fastest", "Pinakamabilis", fastest, "Shortest estimated travel time");
      if (cheapestVerified) pushOpt("Lowest verified fare", "Pinakamurang beripikado", cheapestVerified, "Lowest operator-published fare");
      if (directOrFewest) pushOpt(directOrFewest.transfers === 0 ? "Direct route" : "Fewest transfers", directOrFewest.transfers === 0 ? "Diretsong ruta" : "Mas kaunting lipat", directOrFewest, directOrFewest.transfers === 0 ? "No transfers needed" : `${directOrFewest.transfers} transfer`);
      if (shortestWalk && (shortestWalk.walkKm || 0) + 0.08 < (fastest.walkKm || 0)) pushOpt("Shortest walk", "Pinakamaikling lakad", shortestWalk, `${(shortestWalk.walkKm || 0).toFixed(1)} km total walk`);
      const alt = candidates.find((c) => !used.has(sigOf(c)) && c.totalMinutes <= fastest.totalMinutes * 1.9);
      if (alt && options.length < 4) pushOpt("Alternate route", "Ibang ruta", alt, "Alternative corridor");
    }

    if (toPt && toPt.name) {
      state.recentSearches = [toPt, ...(state.recentSearches || []).filter((x) => x.name.toLowerCase() !== toPt.name.toLowerCase())].slice(0, 6);
      if (state.prefs.recordRecentDestinations !== false) {
        const existing = (state.recentDestinations || []).find((x) => x.name.toLowerCase() === toPt.name.toLowerCase());
        const rec = {
          id: existing ? existing.id : ("rd_" + Date.now()),
          name: toPt.name,
          municipality: nearestMuniName(toPt.lat, toPt.lng),
          lat: toPt.lat,
          lng: toPt.lng,
          searchCount: (existing ? existing.searchCount : 0) + 1,
          lastUsedAtMs: Date.now()
        };
        state.recentDestinations = [rec, ...(state.recentDestinations || []).filter((x) => x.id !== rec.id)].slice(0, 20);
        writeJson(KEYS.recentDestinations, state.recentDestinations);
      }
    }

    state.originPoint = fromPt;
    state.destinationPoint = toPt;
    state.activePlan = options[0]?.plan || best;
    state.tripOptions = options;
    state.selectedOptionIndex = 0;
    state.selectedStop = null;
    state.highlightedRouteId = null;
    if (state.activePlan && state.activePlan.geometry.length) {
      const mid = state.activePlan.geometry[Math.floor(state.activePlan.geometry.length / 2)];
      state.camera.lat = mid[1];
      state.camera.lng = mid[0];
      state.camera.zoom = 10.9;
    }
    return state.activePlan;
  }

  // Phase 5: Multi-Stop Journey Planner (honest per-segment check — never fabricates missing connections)
  function planMultiStopJourney(waypoints) {
    if (!waypoints || waypoints.length < 2) return null;
    const savedState = { origin: state.originPoint, dest: state.destinationPoint, plan: state.activePlan, opts: state.tripOptions };
    const segments = [];
    let totalMin = 0, totalKm = 0, totalFare = 0, anyUnverified = false, allConnected = true;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const fromW = waypoints[i];
      const toW = waypoints[i + 1];
      const segPlan = planTrip(fromW, toW);
      if (segPlan) {
        totalMin += segPlan.totalMinutes;
        totalKm += segPlan.totalDistanceKm;
        if (segPlan.totalFare != null && !segPlan.hasUnverifiedFare) totalFare += segPlan.totalFare;
        else anyUnverified = true;
        segments.push({ fromName: fromW.name, toName: toW.name, connected: true, plan: segPlan, message: null });
      } else {
        allConnected = false;
        anyUnverified = true;
        segments.push({ fromName: fromW.name, toName: toW.name, connected: false, plan: null, message: "No verified direct or 1-transfer route between these two stops." });
      }
    }
    // Restore or focus first connected segment on map
    const firstConnected = segments.find((s) => s.connected)?.plan || savedState.plan;
    state.activePlan = firstConnected;
    state.multiStopPlan = {
      waypoints,
      segments,
      allConnected,
      totalMinutes: totalMin,
      totalDistanceKm: totalKm,
      totalFare: anyUnverified ? null : totalFare,
      hasUnverifiedFare: anyUnverified
    };
    return state.multiStopPlan;
  }

  // Phase 5: Bilingual EN/FIL Navigation Instruction Formatter
  function buildBilingualNavStep(leg, idx, total, hasNextRide) {
    if (!leg) return { category: "walk_road", badgeEn: "Road / Walk", badgeFil: "Lakad", titleEn: "", titleFil: "", detailEn: "", detailFil: "" };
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
    const fareTxt = leg.fare != null ? formatPeso(leg.fare) : "Ask driver";
    const fareTxtFil = leg.fare != null ? formatPeso(leg.fare) : "Magtanong sa driver";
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

  // Web Mercator projection matching MarinduqueMapCanvas.kt
  function lngToWorldX(lng, zoom) { return ((lng + 180) / 360) * 256 * Math.pow(2, zoom); }
  function latToWorldY(lat, zoom) {
    const rad = Math.max(-85, Math.min(85, lat)) * (Math.PI / 180);
    const merc = Math.log(Math.tan(Math.PI / 4 + rad / 2));
    return ((1 - merc / Math.PI) / 2) * 256 * Math.pow(2, zoom);
  }
  function worldXToLng(wx, zoom) { return (wx / (256 * Math.pow(2, zoom))) * 360 - 180; }
  function worldYToLat(wy, zoom) {
    const n = Math.PI - (2 * Math.PI * wy) / (256 * Math.pow(2, zoom));
    return (Math.atan(Math.sinh(n)) * 180) / Math.PI;
  }

  // Real OpenStreetMap Overpass 3D Building / Business / House loader (matches OsmBuildingRepository.kt)
  function prettyOsmTag(raw) {
    return String(raw || "").split(/[_-]/).filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
  }

  function nearestMuniName(lat, lng) {
    let best = "Boac", bestD = Infinity;
    for (const [name, mLat, mLng] of MUNI_CENTERS) {
      const d = Math.hypot(lat - mLat, lng - mLng);
      if (d < bestD) { bestD = d; best = name; }
    }
    return best;
  }

  function computeFootprintAreaSqM(pts, refLat) {
    if (pts.length < 3) return 0;
    const cosLat = Math.cos(refLat * Math.PI / 180);
    const mLat = 111320, mLng = 111320 * cosLat;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [la1, lo1] = pts[i];
      const [la2, lo2] = pts[(i + 1) % pts.length];
      sum += (lo1 * mLng) * (la2 * mLat) - (lo2 * mLng) * (la1 * mLat);
    }
    return Math.abs(sum) * 0.5;
  }

  function pointInGeoPoly(lat, lng, poly) {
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

  function pointInScreenPoly(px, py, poly) {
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

  function buildOsmBuildingObj(id, pts, tags) {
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

    let category = "building";
    if (shop || office || bizTour.has(tourism) || bizAmen.has(amenity) || bizBldg.has(bType)) category = "business";
    else if (civicAmen.has(amenity) || civicBldg.has(bType)) category = "civic";
    else if (houseBldg.has(bType) || (areaSqM >= 16 && areaSqM <= 185 && !shop && !amenity && !office)) category = "house";

    const official = tags.name || tags.brand || tags.operator || "";
    const hasOfficialName = Boolean(official.trim());
    const subType = shop ? `Shop · ${prettyOsmTag(shop)}`
      : amenity ? prettyOsmTag(amenity)
      : tourism ? prettyOsmTag(tourism)
      : office ? `Office · ${prettyOsmTag(office)}`
      : (bType && bType !== "yes") ? prettyOsmTag(bType)
      : category === "house" ? "Residential House"
      : category === "business" ? "Commercial Building"
      : category === "civic" ? "Civic Structure"
      : "Marinduque Structure";

    const nearest = nearestMuniName(cLat, cLng);
    const name = hasOfficialName ? official.trim()
      : category === "house" ? `Residential House · ${nearest}`
      : category === "business" ? `${subType} · ${nearest}`
      : category === "civic" ? `${subType} · ${nearest}`
      : `Building · ${nearest}`;

    const parsedLv = parseFloat(tags["building:levels"]);
    const defaultLv = category === "civic" ? (bType === "church" || bType === "cathedral" ? 3 : 2)
      : category === "business" ? 2
      : category === "house" ? (areaSqM > 130 ? 2 : 1)
      : (areaSqM > 250 ? 2 : 1);
    const levels = isFinite(parsedLv) ? Math.max(1, Math.min(12, Math.round(parsedLv))) : defaultLv;

    const parsedH = parseFloat(String(tags.height || "").replace(/m/i, "").trim());
    const heightMeters = isFinite(parsedH)
      ? Math.max(3, Math.min(45, parsedH))
      : (bType === "church" || bType === "cathedral") ? 13.5
      : category === "civic" ? Math.max(6.8, levels * 3.6)
      : category === "business" ? Math.max(5.6, levels * 3.3)
      : Math.max(4.2, levels * 3.1);

    const roofTag = (tags["roof:shape"] || "").toLowerCase();
    const roofStyle = (roofTag === "gabled" || roofTag === "hipped" || roofTag === "pyramidal") ? "gabled"
      : roofTag === "flat" ? "flat"
      : (category === "house" || bType === "church" || bType === "cathedral" || bType === "chapel" || bType === "school") ? "gabled"
      : "flat";

    const addrParts = [
      tags["addr:street"],
      tags["addr:barangay"] || tags["addr:suburb"] || tags["addr:village"],
      `${tags["addr:city"] || tags["addr:municipality"] || nearest}, Marinduque`
    ].filter(Boolean);

    return {
      id, name, hasOfficialName, category, subType,
      polygon: pts, centerLat: cLat, centerLng: cLng,
      heightMeters, levels, areaSqM, roofStyle,
      address: addrParts.join(", "),
      tags
    };
  }

  function parseOverpassResponse(data) {
    const elements = data?.elements || [];
    const nodeMap = new Map();
    const poiNodes = [];
    const ways = [];

    for (const el of elements) {
      if (el.type === "node" && isFinite(el.lat) && isFinite(el.lon)) {
        nodeMap.set(el.id, [el.lat, el.lon]);
        if (el.tags && (el.tags.shop || el.tags.amenity || el.tags.tourism || el.tags.office)) {
          poiNodes.push(el);
        }
      } else if (el.type === "way" && el.tags && el.tags.building) {
        ways.push(el);
      }
    }

    const parsed = [];
    for (const w of ways) {
      const pts = [];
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
      if (!pTags.name) continue;
      let attached = false;
      for (let i = 0; i < parsed.length; i++) {
        if (!parsed[i].hasOfficialName && pointInGeoPoly(poi.lat, poi.lon, parsed[i].polygon)) {
          parsed[i] = buildOsmBuildingObj(parsed[i].id, parsed[i].polygon, { ...parsed[i].tags, ...pTags });
          attached = true;
          break;
        }
      }
      if (!attached && parsed.length < 420) {
        const near = parsed.some((b) => Math.hypot((b.centerLat - poi.lat) * 111320, (b.centerLng - poi.lon) * 108200) < 10);
        if (!near) {
          const dLat = 0.000048, dLng = 0.000056;
          const rect = [
            [poi.lat - dLat, poi.lon - dLng],
            [poi.lat - dLat, poi.lon + dLng],
            [poi.lat + dLat, poi.lon + dLng],
            [poi.lat + dLat, poi.lon - dLng]
          ];
          parsed.push(buildOsmBuildingObj(`node/${poi.id}`, rect, pTags));
        }
      }
    }
    return parsed;
  }

  function getFilteredBuildings() {
    const safeList = (state.buildings || []).map(sanitizeBuildingPrivacy);
    if (state.buildingFilter === "business") return safeList.filter((b) => b.category === "business");
    if (state.buildingFilter === "house") return safeList.filter((b) => b.category === "house");
    if (state.buildingFilter === "civic") return safeList.filter((b) => b.category === "civic");
    return safeList;
  }

  function collectNearbyCachedBuildings(cellLat, cellLng) {
    const merged = new Map();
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

  function update3DStatusBarDom() {
    const statusEl = document.getElementById("bar3dStatusWrap");
    if (!statusEl) return;
    const fil = state.prefs.language === "fil";
    const list = getFilteredBuildings();
    let msg = "";
    let actionHtml = "";
    if (state.camera.zoom < 14.8) {
      msg = fil ? "Mag-zoom in para makita ang 3D gusali" : "Zoom in to inspect 3D buildings";
      actionHtml = `<button class="bar-3d-action" id="quickZoom3dBtn" type="button">Zoom 3D</button>`;
    } else if (state.isLoadingBuildings) {
      msg = fil ? "Kinukuha ang 3D mapa ng gusali..." : "Loading live Marinduque 3D buildings...";
    } else if (state.buildingError) {
      msg = fil ? "Hindi ma-load ang 3D. Subukan ulit" : "3D load paused. Tap Retry";
      actionHtml = `<button class="bar-3d-action" id="retry3dBtn" type="button">Retry</button>`;
    } else if (!list.length) {
      msg = fil ? "Walang nakalistang gusali rito — galawin ang mapa" : "No mapped buildings here — pan to any town";
      actionHtml = `<button class="bar-3d-action" id="jumpBoac3dBtn" type="button">Boac 3D</button>`;
    } else {
      msg = fil ? `${list.length} 3D · Pindutin ang gusali o bahay` : `${list.length} 3D · Tap any building, shop, or house`;
    }
    statusEl.innerHTML = `
      ${state.isLoadingBuildings ? `<span class="spinner-3d"></span>` : `<span style="color:var(--primary);font-weight:900">3D</span>`}
      <span class="grow" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(msg)}</span>
      ${actionHtml}
    `;
    const qz = document.getElementById("quickZoom3dBtn");
    if (qz) qz.onclick = () => { state.camera.zoom = 16.8; drawMapCanvas(); scheduleFetch3DBuildings(true); };
    const rt = document.getElementById("retry3dBtn");
    if (rt) rt.onclick = () => scheduleFetch3DBuildings(true);
    const jb = document.getElementById("jumpBoac3dBtn");
    if (jb) jb.onclick = () => {
      state.buildingFilter = "all";
      state.camera.lat = 13.4466;
      state.camera.lng = 121.8417;
      state.camera.zoom = 16.8;
      render();
      scheduleFetch3DBuildings(true);
    };
  }

  function scheduleFetch3DBuildings(immediate = false) {
    if (buildingFetchTimer) clearTimeout(buildingFetchTimer);
    const wants2DBuildings = !!(state.mapLayers?.residential_buildings || state.mapLayers?.commercial_buildings);
    const minZoom = state.is3DMode ? 14.8 : 14.5;
    if ((!state.is3DMode && !wants2DBuildings) || state.camera.zoom < minZoom) {
      state.isLoadingBuildings = false;
      update3DStatusBarDom();
      return;
    }
    const cLat = Math.max(13.15, Math.min(13.59, state.camera.lat));
    const cLng = Math.max(121.79, Math.min(122.21, state.camera.lng));
    const cellLat = Math.floor(cLat / OSM_CELL_SIZE);
    const cellLng = Math.floor(cLng / OSM_CELL_SIZE);
    const key = `${cellLat}:${cellLng}`;
    if (buildingTileCache.has(key)) {
      state.buildings = collectNearbyCachedBuildings(cellLat, cellLng);
      state.isLoadingBuildings = false;
      state.buildingError = null;
      update3DStatusBarDom();
      drawMapCanvas();
      return;
    }
    buildingFetchTimer = setTimeout(async () => {
      const seq = ++buildingFetchSeq;
      state.isLoadingBuildings = true;
      state.buildingError = null;
      update3DStatusBarDom();

      const margin = 0.0006;
      const s = Math.max(13.14, cellLat * OSM_CELL_SIZE - margin).toFixed(5);
      const n = Math.min(13.60, (cellLat + 1) * OSM_CELL_SIZE + margin).toFixed(5);
      const w = Math.max(121.78, cellLng * OSM_CELL_SIZE - margin).toFixed(5);
      const e = Math.min(122.22, (cellLng + 1) * OSM_CELL_SIZE + margin).toFixed(5);

      let ok = false;

      // 1. Primary: Official OpenStreetMap free REST API (fast, CORS-friendly, zero Overpass timeouts)
      try {
        const ctrl = new AbortController();
        const tId = setTimeout(() => ctrl.abort(), 8500);
        const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`;
        const res = await fetch(osmUrl, { headers: { Accept: "application/json" }, signal: ctrl.signal });
        clearTimeout(tId);
        if (res.ok) {
          const json = await res.json();
          if (seq !== buildingFetchSeq) return;
          const list = parseOverpassResponse(json);
          buildingTileCache.set(key, list);
          if (buildingTileCache.size > 64) buildingTileCache.delete(buildingTileCache.keys().next().value);
          state.buildings = collectNearbyCachedBuildings(cellLat, cellLng);
          state.isLoadingBuildings = false;
          state.buildingError = null;
          ok = true;
        }
      } catch (_) {}

      // 2. Fallbacks: Free Overpass mirrors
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
            const json = await res.json();
            if (seq !== buildingFetchSeq) return;
            const list = parseOverpassResponse(json);
            buildingTileCache.set(key, list);
            if (buildingTileCache.size > 64) buildingTileCache.delete(buildingTileCache.keys().next().value);
            state.buildings = collectNearbyCachedBuildings(cellLat, cellLng);
            state.isLoadingBuildings = false;
            state.buildingError = null;
            ok = true;
            break;
          } catch (_) {}
        }
      }

      if (seq !== buildingFetchSeq) return;
      if (!ok) {
        const nearby = collectNearbyCachedBuildings(cellLat, cellLng);
        state.buildings = nearby;
        state.isLoadingBuildings = false;
        state.buildingError = nearby.length ? null : "OpenStreetMap busy";
      }
      update3DStatusBarDom();
      if (state.tab === "map" && !state.subScreen) drawMapCanvas();
    }, immediate ? 40 : 220);
  }

  function drawMapCanvas() {
    const canvas = document.getElementById("marinduqueCanvas");
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (parent && !canvas._roBound && typeof ResizeObserver !== "undefined") {
      canvas._roBound = true;
      const ro = new ResizeObserver(() => {
        if (!canvas.isConnected) {
          ro.disconnect();
          return;
        }
        if (state.tab === "map" && !state.subScreen) {
          requestAnimationFrame(drawMapCanvas);
        }
      });
      ro.observe(parent);
    }
    const parentRect = parent ? parent.getBoundingClientRect() : null;
    const canvasRect = canvas.getBoundingClientRect();
    const vpW = (window.visualViewport && window.visualViewport.width) || window.innerWidth || 360;
    const vpH = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 640;
    const fallbackH = Math.max(240, vpH - (state.isMapFullscreen ? 0 : 72));
    const w = Math.max(1, Math.round((parentRect && parentRect.width > 10) ? parentRect.width : (canvasRect.width > 10 ? canvasRect.width : vpW)));
    const h = Math.max(1, Math.round((parentRect && parentRect.height > 10) ? parentRect.height : (canvasRect.height > 10 ? canvasRect.height : fallbackH)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { lat, lng, zoom } = state.camera;
    const style = state.prefs.mapStyle || "osm";
    const isNight = style === "night";
    const isIsland = style === "parchment";
    const isDarkSurface = style === "night" || style === "satellite";

    const cx = lngToWorldX(lng, zoom);
    const cy = latToWorldY(lat, zoom);
    const toScreen = (lo, la) => [w / 2 + (lngToWorldX(lo, zoom) - cx), h / 2 + (latToWorldY(la, zoom) - cy)];

    // Backdrop ocean
    ctx.fillStyle = style === "satellite" ? "#0B2336"
      : (style === "osm" ? "#AAD3DF"
      : (style === "night" ? "#0C1520" : "#C9E0DC"));
    ctx.fillRect(0, 0, w, h);

    // Draw vector island underlay for Island Map AND as instant base for Night Mode while dark tiles load
    const drawIslandVectorBase = (darkMode) => {
      const drawPoly = (pts, fill, stroke, lw = 2.2) => {
        ctx.beginPath();
        pts.forEach(([lo, la], i) => {
          const [x, y] = toScreen(lo, la);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      const landFill = darkMode ? "#17202A" : "#EFE6D1";
      const landStroke = darkMode ? "#2E4052" : "#B8A27A";
      drawPoly(MARINDUQUE_COASTLINE, landFill, landStroke, darkMode ? 1.8 : 2.6);
      drawPoly(MANIWAYA_ISLAND, landFill, landStroke, 1.8);
      TRES_REYES.forEach(([lo, la]) => {
        const [x, y] = toScreen(lo, la);
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = landFill;
        ctx.fill();
        ctx.strokeStyle = landStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
    };

    if (isNight || isIsland) {
      drawIslandVectorBase(isNight);
    }

    if (style === "osm" || style === "satellite" || style === "night") {
      // Zero-API-key basemap tiles: Street (Esri World_Street_Map), Satellite (Esri World_Imagery + optional Boundaries_and_Places), Night (CARTO Dark Matter + Esri World_Dark_Gray_Base fallback)
      const maxTz = style === "satellite" ? 18 : 17;
      const tz = Math.max(9, Math.min(maxTz, Math.round(zoom)));
      const scale = Math.pow(2, zoom - tz);
      const tileSize = 256 * scale;
      const n = Math.pow(2, tz);
      const centerTileX = lngToWorldX(lng, tz) / 256;
      const centerTileY = latToWorldY(lat, tz) / 256;
      const startX = Math.floor(centerTileX - w / (2 * tileSize) - 1);
      const endX = Math.ceil(centerTileX + w / (2 * tileSize) + 1);
      const startY = Math.floor(centerTileY - h / (2 * tileSize) - 1);
      const endY = Math.ceil(centerTileY + h / (2 * tileSize) + 1);

      let loadedCount = 0;
      let failedCount = 0;
      let pendingCount = 0;

      const drawTileLayer = (layerPrefix, urlBuilder, trackHealth) => {
        for (let tx = startX; tx <= endX; tx++) {
          for (let ty = startY; ty <= endY; ty++) {
            if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
            const key = `${layerPrefix}/${tz}/${tx}/${ty}`;
            const sx = w / 2 + (tx - centerTileX) * tileSize;
            const sy = h / 2 + (ty - centerTileY) * tileSize;
            const cached = tileCache.get(key);
            if (cached && cached._failed) {
              if (trackHealth) failedCount += 1;
              continue;
            }
            if (cached && cached.complete && cached.naturalWidth > 0) {
              ctx.drawImage(cached, sx, sy, tileSize + 0.6, tileSize + 0.6);
              if (trackHealth) loadedCount += 1;
            } else if (!cached) {
              if (trackHealth) pendingCount += 1;
              const img = new Image();
              img._fallbackStep = 0;
              img._failed = false;
              img.onload = () => { if (state.tab === "map" && !state.subScreen) drawMapCanvas(); };
              img.onerror = () => {
                img._fallbackStep += 1;
                const nextUrl = urlBuilder(tz, tx, ty, img._fallbackStep);
                if (nextUrl) {
                  img.src = nextUrl;
                } else {
                  img._failed = true;
                  if (state.tab === "map" && !state.subScreen) drawMapCanvas();
                }
              };
              img.src = urlBuilder(tz, tx, ty, 0);
              tileCache.set(key, img);
            } else {
              if (trackHealth) pendingCount += 1;
            }
          }
        }
      };

      drawTileLayer(style, (z, x, y, step) => {
        if (style === "satellite") {
          if (step === 0) return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
          if (step === 1) return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
          return null;
        }
        if (style === "night") {
          if (step === 0) return `https://a.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
          if (step === 1) return `https://b.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
          if (step === 2) return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
          return null;
        }
        if (step === 0) return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
        if (step === 1) return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
        if (step === 2) return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
        return null;
      }, true);

      if (style === "satellite" && state.satelliteLabelsEnabled) {
        drawTileLayer("satellite_labels", (z, x, y, step) => {
          if (step === 0) return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
          if (step === 1) return `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
          return null;
        }, false);
      }

      state.tileHealth = {
        status: failedCount >= 2 && loadedCount === 0 ? "error" : (pendingCount > 0 && loadedCount === 0 ? "loading" : "ready"),
        loaded: loadedCount,
        failed: failedCount,
        pending: pendingCount,
        style
      };
      updateTileStatusBannerDom();
    } else {
      state.tileHealth = { status: "ready", loaded: 0, failed: 0, pending: 0, style };
      updateTileStatusBannerDom();
      // Island Map subtle municipality labels for orientation
      ctx.save();
      ctx.font = "700 11px -apple-system, sans-serif";
      ctx.textAlign = "center";
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        const [mx, my] = toScreen(mLng, mLat);
        ctx.strokeStyle = "rgba(246,239,225,0.92)";
        ctx.lineWidth = 3;
        ctx.strokeText(mName.toUpperCase(), mx, my - 10);
        ctx.fillStyle = "#5F4A32";
        ctx.fillText(mName.toUpperCase(), mx, my - 10);
      }
      ctx.restore();
    }

    const layers = state.mapLayers || defaultMapLayersState();
    const showRoutesLayer = !!layers.jeepney_routes;
    const showStopsLayer = !!layers.all_stops;
    const showMuniBoundaries = !!layers.municipality_boundaries;
    const showBrgyInfo = !!layers.barangay_info;
    const showPortsTerminals = !!layers.ports_terminals;
    const showActiveJourney = !!layers.active_journey;
    const showSavedPlaces = !!layers.saved_places;
    const showLiveShared = !!layers.live_shared_locations;
    const showParksNatural = !!layers.parks_natural;
    const showCoastBeaches = !!layers.coastlines_beaches;
    const showRivers = !!layers.rivers_waterways;
    const showBrgyBoundaries = !!layers.barangay_boundaries;
    const showRoadsLayer = !!layers.roads_streets;
    const showResBuildings = !!layers.residential_buildings;
    const showComBuildings = !!layers.commercial_buildings;

    const drawEnvFeatureList = (list, strokeCol, fillCol, lineW, dash) => {
      if (!list || !list.length) return;
      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.fillStyle = fillCol;
      ctx.lineWidth = lineW;
      if (dash) ctx.setLineDash(dash);
      for (const f of list) {
        if (!f.coords || !f.coords.length) continue;
        if (f.isPoint) {
          const [px, py] = toScreen(f.coords[0][0], f.coords[0][1]);
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          f.coords.forEach(([lo, la], i) => {
            const [x, y] = toScreen(lo, la);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          if (f.isPolygon) {
            ctx.closePath();
            ctx.fill();
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    // GEOGRAPHY LAYERS (zOrder 4–6)
    if (showParksNatural) {
      drawEnvFeatureList(state.envFeatures.parks_natural, "rgba(22,163,74,0.85)", "rgba(34,197,94,0.22)", 1.6);
    }
    if (showCoastBeaches) {
      // Highlight official island coastline + OSM beaches
      ctx.save();
      ctx.strokeStyle = "#0284C7";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      MARINDUQUE_COASTLINE.forEach(([lo, la], i) => {
        const [x, y] = toScreen(lo, la);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
      drawEnvFeatureList(state.envFeatures.coastlines_beaches, "rgba(217,119,6,0.9)", "rgba(251,191,36,0.32)", 2.2);
    }
    if (showRivers) {
      drawEnvFeatureList(state.envFeatures.rivers_waterways, "rgba(14,165,233,0.85)", "rgba(14,165,233,0.18)", 2.0);
    }

    // LAYER 1 (zOrder 10): Municipality Boundaries (real OSM polygons if fetched + verified municipality centers)
    const muniHits = [];
    if (showMuniBoundaries) {
      const palette = ["#B3122C", "#1E6B52", "#2563EB", "#B45309", "#7C3AED", "#0F766E"];
      state.municipalityBoundaries.forEach((mb, idx) => {
        const col = palette[idx % palette.length];
        ctx.save();
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        for (const ring of (mb.rings || [])) {
          if (ring.length < 3) continue;
          ctx.beginPath();
          ring.forEach(([lo, la], i) => {
            const [x, y] = toScreen(lo, la);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.globalAlpha = 0.09;
          ctx.fill();
          ctx.globalAlpha = 0.85;
          ctx.stroke();
        }
        ctx.restore();
      });

      MUNI_CENTERS.forEach(([mName, mLat, mLng], idx) => {
        const [mx, my] = toScreen(mLng, mLat);
        if (mx < -40 || mx > w + 40 || my < -40 || my > h + 40) return;
        const col = palette[idx % palette.length];
        const mRec = (state.municipalities || []).find((m) => m.name === mName);
        const brgyCount = mRec?.barangays?.length || 0;
        const badgeTxt = brgyCount ? `${mName} (${brgyCount})` : mName;
        ctx.save();
        ctx.font = "700 10.5px -apple-system, sans-serif";
        const tw = ctx.measureText(badgeTxt).width + 14;
        ctx.fillStyle = isDarkSurface ? "rgba(15,23,34,0.88)" : "rgba(255,250,240,0.92)";
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(mx - tw / 2, my - 22, tw, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDarkSurface ? "#F4EDE0" : col;
        ctx.textAlign = "center";
        ctx.fillText(badgeTxt, mx, my - 8);
        ctx.restore();
        muniHits.push({ name: mName, lat: mLat, lng: mLng, x: mx, y: my - 12 });
      });
    }

    // GEOGRAPHY LAYERS (zOrder 12–18): Barangay Boundaries, Roads & Streets, 2D Residential (anonymous) & Commercial Footprints
    if (showBrgyBoundaries) {
      drawEnvFeatureList(state.envFeatures.barangay_boundaries, "rgba(124,58,237,0.72)", "rgba(124,58,237,0.06)", 1.5, [4, 4]);
    }
    if (showRoadsLayer) {
      drawEnvFeatureList(state.envFeatures.roads_streets, isDarkSurface ? "rgba(248,250,252,0.52)" : "rgba(71,85,105,0.58)", "transparent", 1.8);
    }
    if ((showResBuildings || showComBuildings) && !state.is3DMode && zoom >= 14.5) {
      const bAll = (state.buildings || []).map(sanitizeBuildingPrivacy);
      ctx.save();
      for (const b of bAll) {
        const isRes = b.category === "house";
        if (isRes && !showResBuildings) continue;
        if (!isRes && !showComBuildings) continue;
        if (!b.polygon || b.polygon.length < 3) continue;
        const [cxB, cyB] = toScreen(b.centerLng, b.centerLat);
        if (cxB < -80 || cxB > w + 80 || cyB < -80 || cyB > h + 80) continue;
        ctx.beginPath();
        b.polygon.forEach(([bLa, bLo], i) => {
          const [px, py] = toScreen(bLo, bLa);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = isRes ? "rgba(186,132,84,0.34)" : (b.category === "civic" ? "rgba(47,111,78,0.40)" : "rgba(200,74,66,0.40)");
        ctx.strokeStyle = isRes ? "rgba(120,82,48,0.65)" : (b.category === "civic" ? "#1E563B" : "#9E2A2B");
        ctx.lineWidth = 1.2;
        ctx.fill();
        ctx.stroke();
        // Privacy rule: NEVER draw personal names on residential footprints; only label public/commercial buildings with official names
        if (!isRes && b.hasOfficialName && zoom >= 16.0) {
          ctx.font = "600 9.5px -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
          ctx.fillText(b.name.slice(0, 18), cxB, cyB);
          ctx.textAlign = "left";
        }
      }
      ctx.restore();
    }

    // LAYER 2 (zOrder 20): Jeepney Routes (OSRM geometry with casing, route code badges, and tap hit-testing)
    const activeIds = (showActiveJourney && state.activePlan)
      ? new Set(state.activePlan.legs.filter((l) => l.routeId).map((l) => l.routeId))
      : null;
    const routeHits = [];
    for (const r of state.routes) {
      const isFocusedActive = activeIds && activeIds.has(r.id);
      if (!showRoutesLayer && r.id !== state.highlightedRouteId && !isFocusedActive) continue;
      if (!r.coords || r.coords.length < 2) continue;
      const focused = (state.highlightedRouteId && state.highlightedRouteId === r.id) || isFocusedActive;
      const dimmed = (state.highlightedRouteId && state.highlightedRouteId !== r.id) || (activeIds && !activeIds.has(r.id));
      const pts = r.coords.map(([lo, la]) => toScreen(lo, la));

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach(([x, y], idx) => { if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      // Contrast casing so routes pop on Satellite, Night, Street & Island styles
      ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.85)" : "rgba(255,255,255,0.88)";
      ctx.globalAlpha = dimmed ? 0.16 : (focused ? 0.96 : 0.72);
      ctx.lineWidth = focused ? 8.2 : 5.2;
      ctx.stroke();

      ctx.strokeStyle = r.color || "#B3122C";
      ctx.globalAlpha = dimmed ? 0.22 : (focused ? 1.0 : 0.9);
      ctx.lineWidth = focused ? 4.8 : 2.8;
      ctx.stroke();

      // Route code pill near midpoint
      if (!dimmed && (focused || zoom >= 10.9)) {
        const mid = pts[Math.floor(pts.length / 2)];
        if (mid && mid[0] > 16 && mid[0] < w - 16 && mid[1] > 16 && mid[1] < h - 16) {
          const code = r.code || r.id;
          ctx.globalAlpha = 1;
          ctx.font = "800 9.5px -apple-system, sans-serif";
          const pw = ctx.measureText(code).width + 10;
          ctx.fillStyle = r.color || "#B3122C";
          ctx.beginPath();
          ctx.roundRect(mid[0] - pw / 2, mid[1] - 9, pw, 17, 6);
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.fillText(code, mid[0], mid[1] + 3);
        }
      }
      ctx.restore();
      routeHits.push({ route: r, pts });
    }
    ctx.globalAlpha = 1;

    // LAYER 3 (zOrder 30): Barangay Information (verified stop barangay labels + municipality totals; no fabricated barangay polygons)
    if (showBrgyInfo) {
      ctx.save();
      const placed = [];
      ctx.font = "600 10px -apple-system, sans-serif";
      for (const s of (state.stops || [])) {
        if (!s.barangay) continue;
        const [bx, by] = toScreen(s.lng, s.lat);
        if (bx < 10 || bx > w - 10 || by < 10 || by > h - 10) continue;
        if (placed.some(([px, py]) => Math.hypot(px - bx, py - by) < 58)) continue;
        placed.push([bx, by]);
        const lbl = `Brgy. ${s.barangay}`;
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
        ctx.lineWidth = 3;
        ctx.strokeText(lbl, bx + 9, by - 7);
        ctx.fillStyle = isDarkSurface ? "#BFE3D2" : "#1F573D";
        ctx.fillText(lbl, bx + 9, by - 7);
      }
      ctx.restore();
    }

    // Draw 3D extruded OpenStreetMap buildings when 3D mode is active on a 3D-capable style
    const buildingHits = [];
    if (state.is3DMode && getMapBaseStyleDef(style).supports3D && zoom >= 14.8) {
      const bList = getFilteredBuildings();
      const metersPerPx = (156543.03392 * Math.cos(lat * Math.PI / 180)) / Math.pow(2, zoom);
      const pxPerMeter = 1 / metersPerPx;

      const projected = [];
      for (const b of bList) {
        if (!b.polygon || b.polygon.length < 3) continue;
        const [cxB, cyB] = toScreen(b.centerLng, b.centerLat);
        if (cxB < -120 || cxB > w + 120 || cyB < -120 || cyB > h + 120) continue;
        const basePts = b.polygon.map(([bLa, bLo]) => toScreen(bLo, bLa));
        const extrudePx = Math.max(6, Math.min(92, b.heightMeters * pxPerMeter * 0.62));
        projected.push({ b, basePts, cxB, cyB, extrudePx });
      }
      projected.sort((a, b) => a.cyB - b.cyB);

      for (const item of projected) {
        const { b, basePts, cxB, cyB, extrudePx } = item;
        const isSel = state.selectedBuilding && state.selectedBuilding.id === b.id;
        const roofPts = basePts.map(([x, y]) => [x, y - extrudePx]);

        const roofColor = isSel ? "#D6223C"
          : isNight ? (b.category === "business" ? "#9C3A38" : b.category === "civic" ? "#2B6B4D" : b.category === "house" ? "#6B533E" : "#56483C")
          : (b.category === "business" ? "#C84A42" : b.category === "civic" ? "#2F6F4E" : b.category === "house" ? "#BA8454" : "#9A8066");
        const wallLight = isNight ? "#3E352D" : "#F3E9D8";
        const wallDark = isNight ? "#27201B" : "#D2C0A4";

        const sh = Math.max(3, Math.min(20, extrudePx * 0.36));
        ctx.beginPath();
        basePts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x + sh, y + sh * 0.55);
          else ctx.lineTo(x + sh, y + sh * 0.55);
        });
        ctx.closePath();
        ctx.fillStyle = isNight ? "rgba(0,0,0,0.36)" : "rgba(0,0,0,0.18)";
        ctx.fill();

        for (let i = 0; i < basePts.length; i++) {
          const p1 = basePts[i], p2 = basePts[(i + 1) % basePts.length];
          const r1 = roofPts[i], r2 = roofPts[(i + 1) % roofPts.length];
          ctx.beginPath();
          ctx.moveTo(p1[0], p1[1]);
          ctx.lineTo(p2[0], p2[1]);
          ctx.lineTo(r2[0], r2[1]);
          ctx.lineTo(r1[0], r1[1]);
          ctx.closePath();
          const dx = p2[0] - p1[0];
          ctx.fillStyle = isSel ? (dx >= 0 ? "#F2B6BE" : "#D98792") : (dx >= 0 ? wallLight : wallDark);
          ctx.fill();
          ctx.strokeStyle = isNight ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.16)";
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        ctx.beginPath();
        roofPts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = roofColor;
        ctx.fill();
        ctx.strokeStyle = isSel ? "#FFFFFF" : "rgba(0,0,0,0.28)";
        ctx.lineWidth = isSel ? 2.4 : 1.0;
        ctx.stroke();

        if (b.roofStyle === "gabled" && roofPts.length >= 3) {
          const rx = cxB, ry = cyB - extrudePx - Math.max(2, Math.min(8, extrudePx * 0.16));
          ctx.beginPath();
          ctx.moveTo(roofPts[0][0], roofPts[0][1]);
          ctx.lineTo(rx, ry);
          ctx.lineTo(roofPts[Math.floor(roofPts.length / 2)][0], roofPts[Math.floor(roofPts.length / 2)][1]);
          ctx.strokeStyle = "rgba(255,255,255,0.28)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if ((b.hasOfficialName && zoom >= 16.2) || isSel) {
          const lbl = b.name.slice(0, 22);
          ctx.font = "700 10.5px -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.strokeStyle = isDarkSurface ? "rgba(18,13,10,0.88)" : "rgba(255,252,244,0.92)";
          ctx.lineWidth = 3;
          ctx.strokeText(lbl, cxB, cyB - extrudePx - 6);
          ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
          ctx.fillText(lbl, cxB, cyB - extrudePx - 6);
          ctx.textAlign = "left";
        }

        buildingHits.push({ b, basePts, roofPts, cxB, cyB, extrudePx });
      }
    }

    // LAYER 4 (zOrder 40): All Stops with spatial clustering at overview zoom
    const stopHits = [];
    const clusterHits = [];
    const visibleStops = (state.stops || []).filter((s) => {
      const isSelected = state.selectedStop && state.selectedStop.id === s.id;
      const isMajor = s.kind === "terminal" || s.kind === "port" || ["boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id);
      return showStopsLayer || isSelected || (isMajor && showRoutesLayer);
    });
    const { singles, clusters } = showStopsLayer
      ? clusterStopsForZoom(visibleStops, zoom, state.selectedStop?.id)
      : { singles: visibleStops, clusters: [] };

    for (const cl of clusters) {
      const [x, y] = toScreen(cl.lng, cl.lat);
      if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(179,18,44,0.22)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = "#B3122C";
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = "800 10px -apple-system, sans-serif";
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.fillText(String(cl.count), x, y + 3.5);
      ctx.restore();
      clusterHits.push({ cluster: cl, x, y });
    }

    for (const s of singles) {
      const isSelected = state.selectedStop && state.selectedStop.id === s.id;
      const isMajor = s.kind === "terminal" || s.kind === "port" || ["boac", "gasan", "santacruz", "torrijos", "buenavista", "mogpog"].includes(s.id);
      const [x, y] = toScreen(s.lng, s.lat);
      if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
      const rad = isSelected ? 7.8 : (isMajor ? 5.4 : 4.0);
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? "#B3122C" : (isMajor ? "#C9962E" : "#2F6F4E");
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.9;
      ctx.stroke();

      if (isSelected || isMajor || zoom >= 11.7) {
        const lbl = s.name.replace(" Town Center", "");
        ctx.font = isSelected ? "700 12px -apple-system, sans-serif" : "600 11px -apple-system, sans-serif";
        ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
        ctx.lineWidth = 3;
        ctx.strokeText(lbl, x + 9, y + 4);
        ctx.fillText(lbl, x + 9, y + 4);
      }
      stopHits.push({ stop: s, x, y });
    }

    // PLACES & ESTABLISHMENTS LAYERS (zOrder 42–52): Clustered category markers
    const placeHits = [];
    const placeClusterHits = [];
    const activePlaceCats = new Set(
      MAP_LAYER_DEFS.filter((d) => d.categoryKey && layers[d.id]).map((d) => d.categoryKey)
    );
    if (activePlaceCats.size > 0 || state.selectedPlace) {
      const visiblePlaces = getMergedPlaces().filter((p) => {
        if (state.selectedPlace && state.selectedPlace.id === p.id) return true;
        return activePlaceCats.has(p.category);
      });
      const { singles: pSingles, clusters: pClusters } = clusterPlacesForZoom(visiblePlaces, zoom, state.selectedPlace?.id);
      for (const cl of pClusters) {
        const [x, y] = toScreen(cl.lng, cl.lat);
        if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 12.5, 0, Math.PI * 2);
        ctx.fillStyle = cl.color || "#0D9488";
        ctx.globalAlpha = 0.24;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x, y, 9.2, 0, Math.PI * 2);
        ctx.fillStyle = cl.color || "#0D9488";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = "800 9.5px -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(String(cl.count), x, y + 3.4);
        ctx.restore();
        placeClusterHits.push({ cluster: cl, x, y });
      }
      for (const pl of pSingles) {
        const [x, y] = toScreen(pl.lng, pl.lat);
        if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
        const cat = getPlaceCategoryDef(pl.category);
        const isSel = state.selectedPlace && state.selectedPlace.id === pl.id;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, isSel ? 11.5 : 8.5, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? "#B3122C" : cat.color;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = isSel ? 2.4 : 1.8;
        ctx.stroke();
        ctx.font = "800 9.5px -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(cat.badge, x, y + 3.4);
        if (isSel || zoom >= 13.6) {
          ctx.textAlign = "left";
          ctx.font = isSel ? "700 11.5px -apple-system, sans-serif" : "600 10.5px -apple-system, sans-serif";
          ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,252,244,0.92)";
          ctx.lineWidth = 3;
          const lbl = pl.name.slice(0, 24);
          ctx.strokeText(lbl, x + 11, y + 3.5);
          ctx.fillStyle = isDarkSurface ? "#F7ECDB" : "#1D1611";
          ctx.fillText(lbl, x + 11, y + 3.5);
        }
        ctx.restore();
        placeHits.push({ place: pl, x, y });
      }
    }

    // LAYER 5 (zOrder 50): Dedicated Verified Ports & Terminals (P = Seaport, J = Jeepney Terminal, T = Tricycle TODA)
    if (showPortsTerminals) {
      const hubs = collectVerifiedHubs();
      for (const h of hubs) {
        const [hx, hy] = toScreen(h.lng, h.lat);
        if (hx < -30 || hx > w + 30 || hy < -30 || hy > h + 30) continue;
        const bg = h.category === "seaport" ? "#0369A1" : (h.category === "tricycle" ? "#B45309" : "#2F6F4E");
        const glyph = h.category === "seaport" ? "P" : (h.category === "tricycle" ? "T" : "J");
        ctx.save();
        ctx.fillStyle = bg;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(hx - 10, hy - 10, 20, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.font = "800 11px -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(glyph, hx, hy + 4);
        ctx.restore();
        if (h.stop) stopHits.push({ stop: h.stop, x: hx, y: hy });
      }
    }

    // LAYER 6 (zOrder 60): Active Journey (Origin A -> Destination B markers + GPS trail)
    if (showActiveJourney) {
      if (state.activePlan && state.originPoint && state.destinationPoint) {
        const drawPinBadge = (pt, glyph, bg) => {
          const [px, py] = toScreen(pt.lng, pt.lat);
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 10.5, 0, Math.PI * 2);
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.font = "800 11px -apple-system, sans-serif";
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.fillText(glyph, px, py + 4);
          ctx.restore();
        };
        drawPinBadge(state.originPoint, "A", "#2F6F4E");
        drawPinBadge(state.destinationPoint, "B", "#B3122C");
      }

      const replayedTrip = state.replayedTripId
        ? (state.recordedGpsTrips.find((t) => t.id === state.replayedTripId)
            || state.trackingHistory.find((h) => h.sessionId === state.replayedTripId))
        : null;
      const replayPts = replayedTrip ? (replayedTrip.points || replayedTrip.sampledPath || []) : [];
      const trailPts = state.liveMeter.points.length >= 2
        ? state.liveMeter.points
        : (replayPts.length >= 2 ? replayPts : []);
      if (trailPts.length >= 2) {
        ctx.save();
        ctx.beginPath();
        trailPts.forEach((pt, idx) => {
          const [tx, ty] = toScreen(pt.lng, pt.lat);
          if (idx === 0) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        });
        ctx.strokeStyle = "rgba(255,255,255,0.92)";
        ctx.lineWidth = 7.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();

        ctx.strokeStyle = "#0D9488";
        ctx.lineWidth = 4.5;
        ctx.stroke();

        const first = trailPts[0];
        const last = trailPts[trailPts.length - 1];
        const [sx, sy] = toScreen(first.lng, first.lat);
        const [ex, ey] = toScreen(last.lng, last.lat);
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#0F766E";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(ex, ey, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = "#14B8A6";
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // LAYER 7 (zOrder 70): Saved Places (Home H, Work W, Bookmarked ★)
    const savedHits = [];
    if (showSavedPlaces && (state.savedPlaces || []).length) {
      for (const pl of state.savedPlaces) {
        if (typeof pl.lat !== "number" || typeof pl.lng !== "number") continue;
        const [px, py] = toScreen(pl.lng, pl.lat);
        if (px < -30 || px > w + 30 || py < -30 || py > h + 30) continue;
        const low = (pl.label || "").toLowerCase();
        const glyph = low === "home" ? "H" : (low === "work" ? "W" : "★");
        const bg = low === "home" ? "#2F6F4E" : (low === "work" ? "#1D4ED8" : "#C9962E");
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = "800 10.5px -apple-system, sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(glyph, px, py + 3.8);
        ctx.restore();
        savedHits.push({ place: pl, x: px, y: py });
      }
    }

    // LAYER 8 (zOrder 80): Live GPS Locations (authorized consenting trackers, deduplicated)
    if (showLiveShared) {
      const liveSessions = getLiveSessionsForMonitor().filter((s) => !s.isOwnSession && s.status !== "ended");
      const nowMs = Date.now();
      const metersPerPx = Math.max(0.05, (156543.03392 * Math.cos((state.camera.lat * Math.PI) / 180)) / Math.pow(2, z));
      for (const s of liveSessions) {
        const [bx, by] = toScreen(s.longitude, s.latitude);
        if (bx < -40 || bx > w + 40 || by < -40 || by > h + 40) continue;
        const st = deriveLiveSessionState(s, nowMs);
        const col = st === "active" ? "#0D9488" : (st === "paused" ? "#D97706" : "#6B7280");
        ctx.save();
        if (typeof s.accuracy === "number" && s.accuracy > 0) {
          const accR = Math.max(12, Math.min(72, s.accuracy / metersPerPx));
          ctx.beginPath();
          ctx.arc(bx, by, accR, 0, Math.PI * 2);
          ctx.fillStyle = st === "active" ? "rgba(13,148,136,0.14)" : "rgba(107,114,128,0.14)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        const ageSec = Math.max(0, Math.round((nowMs - (s.lastUpdatedAtMs || nowMs)) / 1000));
        const tag = st === "active" ? `${s.displayName} (${ageSec}s)` : `${s.displayName} (${st.toUpperCase()})`;
        ctx.font = "700 10px -apple-system, sans-serif";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,255,255,0.94)";
        ctx.lineWidth = 3;
        ctx.strokeText(tag, bx + 11, by + 4);
        ctx.fillStyle = col;
        ctx.fillText(tag, bx + 11, by + 4);
        ctx.restore();
      }
    }

    // LAYER 9: Smooth Live User GPS Marker with accuracy radius circle & heading cone (zero duplicate markers)
    if (state.userLocation && typeof state.userLocation.lat === "number" && typeof state.userLocation.lng === "number") {
      if (smoothUserMarker.lat === null || smoothUserMarker.lng === null) {
        smoothUserMarker.lat = state.userLocation.lat;
        smoothUserMarker.lng = state.userLocation.lng;
      } else {
        const dLat = state.userLocation.lat - smoothUserMarker.lat;
        const dLng = state.userLocation.lng - smoothUserMarker.lng;
        if (Math.hypot(dLat, dLng) > 0.000005 && Math.hypot(dLat, dLng) < 0.05) {
          smoothUserMarker.lat += dLat * 0.35;
          smoothUserMarker.lng += dLng * 0.35;
          if (!smoothUserMarker.rafId) {
            smoothUserMarker.rafId = requestAnimationFrame(() => {
              smoothUserMarker.rafId = null;
              if (state.tab === "map" && !state.subScreen) drawMapCanvas();
            });
          }
        } else {
          smoothUserMarker.lat = state.userLocation.lat;
          smoothUserMarker.lng = state.userLocation.lng;
        }
      }
      const [ux, uy] = toScreen(smoothUserMarker.lng, smoothUserMarker.lat);
      const lm = state.liveMeter;
      const isLive = lm.status !== "idle";
      const userColor = lm.status === "paused"
        ? "#D97706"
        : (lm.status === "stale" || lm.status === "disconnected"
          ? "#6B7280"
          : (isLive ? "#0D9488" : "#2F6F4E"));
      const metersPerPx = Math.max(0.05, (156543.03392 * Math.cos((smoothUserMarker.lat * Math.PI) / 180)) / Math.pow(2, z));

      ctx.save();
      if (isLive && typeof lm.accuracyM === "number" && lm.accuracyM > 0) {
        const accR = Math.max(14, Math.min(90, lm.accuracyM / metersPerPx));
        ctx.beginPath();
        ctx.arc(ux, uy, accR, 0, Math.PI * 2);
        ctx.fillStyle = lm.status === "paused" ? "rgba(217,119,6,0.14)" : "rgba(13,148,136,0.15)";
        ctx.fill();
        ctx.strokeStyle = lm.status === "paused" ? "rgba(217,119,6,0.5)" : "rgba(13,148,136,0.5)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      if (isLive && lm.status === "tracking" && typeof lm.heading === "number") {
        const rad = ((lm.heading - 90) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.arc(ux, uy, 28, rad - 0.45, rad + 0.45);
        ctx.closePath();
        ctx.fillStyle = "rgba(13,148,136,0.34)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(ux, uy, 14, 0, Math.PI * 2);
      ctx.fillStyle = isLive ? "rgba(13,148,136,0.24)" : "rgba(47,111,78,0.22)";
      ctx.fill();
      if (lm.status === "stale" || lm.status === "disconnected") {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "#6B7280";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(ux, uy, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = userColor;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      if (isLive && lm.shareBeacon && showLiveShared) {
        const lbl = lm.status === "paused" ? "Live GPS (Paused)" : `Sharing · ${audienceLabel(lm.allowedAudience)}`;
        ctx.font = "700 10px -apple-system, sans-serif";
        ctx.strokeStyle = isDarkSurface ? "rgba(10,14,20,0.9)" : "rgba(255,255,255,0.94)";
        ctx.lineWidth = 3;
        ctx.strokeText(lbl, ux + 12, uy + 4);
        ctx.fillStyle = userColor;
        ctx.fillText(lbl, ux + 12, uy + 4);
      }
      ctx.restore();
    }

    // Pan & Tap gesture handlers (attach once per canvas)
    if (!canvas._bound) {
      canvas._bound = true;
      let dragging = false;
      let moved = 0;
      let lastX = 0, lastY = 0;

      canvas.addEventListener("pointerdown", (e) => {
        dragging = true;
        moved = 0;
        lastX = e.clientX;
        lastY = e.clientY;
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        moved += Math.hypot(dx, dy);
        if (moved > 6 && state.liveMeter.status !== "idle") {
          state.followUserLocation = false;
        }
        lastX = e.clientX;
        lastY = e.clientY;
        const z = state.camera.zoom;
        const newWx = lngToWorldX(state.camera.lng, z) - dx;
        const newWy = latToWorldY(state.camera.lat, z) - dy;
        state.camera.lng = Math.max(121.6, Math.min(122.3, worldXToLng(newWx, z)));
        state.camera.lat = Math.max(13.05, Math.min(13.7, worldYToLat(newWy, z)));
        drawMapCanvas();
      });
      canvas.addEventListener("pointerup", (e) => {
        if (!dragging) return;
        dragging = false;
        if (moved < 8) {
          const r = canvas.getBoundingClientRect();
          const tx = e.clientX - r.left;
          const ty = e.clientY - r.top;

          // 1. Saved Place pin tap
          for (const sh of canvas._savedHits || []) {
            if (Math.hypot(sh.x - tx, sh.y - ty) < 18) {
              state.camera.lat = sh.place.lat;
              state.camera.lng = sh.place.lng;
              state.camera.zoom = Math.max(state.camera.zoom, 13.5);
              showToast(`${sh.place.label || sh.place.name}`);
              drawMapCanvas();
              return;
            }
          }

          // 2. Cluster marker tap -> zoom in to expand cluster
          for (const ch of canvas._clusterHits || []) {
            if (Math.hypot(ch.x - tx, ch.y - ty) < 20) {
              state.camera.lat = ch.cluster.lat;
              state.camera.lng = ch.cluster.lng;
              state.camera.zoom = Math.min(14.5, Math.max(state.camera.zoom + 1.8, 12.6));
              drawMapCanvas();
              return;
            }
          }

          // 2b. Place cluster marker tap -> zoom in to expand
          for (const pch of canvas._placeClusterHits || []) {
            if (Math.hypot(pch.x - tx, pch.y - ty) < 20) {
              state.camera.lat = pch.cluster.lat;
              state.camera.lng = pch.cluster.lng;
              state.camera.zoom = Math.min(15.2, Math.max(state.camera.zoom + 1.8, 13.6));
              drawMapCanvas();
              return;
            }
          }

          // 2c. Individual Marinduque Place / Establishment pin tap
          let placeHit = null, bestPlaceD = 22;
          for (const item of canvas._placeHits || []) {
            const d = Math.hypot(item.x - tx, item.y - ty);
            if (d < bestPlaceD) { bestPlaceD = d; placeHit = item.place; }
          }
          if (placeHit) {
            state.selectedBuilding = null;
            state.selectedStop = null;
            state.highlightedRouteId = null;
            state.selectedPlace = placeHit;
            render();
            return;
          }

          // 3. Individual stop / port / terminal tap
          let hit = null, best = 24;
          for (const item of canvas._stopHits || []) {
            const d = Math.hypot(item.x - tx, item.y - ty);
            if (d < best) { best = d; hit = item.stop; }
          }
          if (hit) {
            state.selectedBuilding = null;
            state.selectedPlace = null;
            state.selectedStop = hit;
            state.highlightedRouteId = null;
            render();
            return;
          }

          // 4. Municipality boundary label tap
          for (const mh of canvas._muniHits || []) {
            if (Math.hypot(mh.x - tx, mh.y - ty) < 34) {
              state.camera.lat = mh.lat;
              state.camera.lng = mh.lng;
              state.camera.zoom = Math.max(state.camera.zoom, 12.4);
              showToast(`Centered on ${mh.name}, Marinduque`);
              drawMapCanvas();
              return;
            }
          }

          // 5. 3D buildings tap
          if (state.is3DMode && state.camera.zoom >= 14.8 && (canvas._buildingHits || []).length) {
            const bHits = canvas._buildingHits;
            for (let i = bHits.length - 1; i >= 0; i--) {
              const bh = bHits[i];
              if (pointInScreenPoly(tx, ty, bh.roofPts) || pointInScreenPoly(tx, ty, bh.basePts)) {
                state.selectedStop = null;
                state.highlightedRouteId = null;
                state.selectedBuilding = bh.b;
                render();
                openBuilding3DViewerModal(bh.b);
                return;
              }
            }
            let nearB = null, nearD = 22;
            for (let i = bHits.length - 1; i >= 0; i--) {
              const bh = bHits[i];
              const d = Math.hypot(tx - bh.cxB, ty - (bh.cyB - bh.extrudePx * 0.5));
              if (d < nearD) { nearD = d; nearB = bh.b; }
            }
            if (nearB) {
              state.selectedStop = null;
              state.highlightedRouteId = null;
              state.selectedBuilding = nearB;
              render();
              openBuilding3DViewerModal(nearB);
              return;
            }
          }

          // 6. Jeepney route polyline tap -> select & inspect route
          let bestRoute = null, bestRouteDist = 14;
          for (const rh of canvas._routeHits || []) {
            const pts = rh.pts;
            for (let i = 0; i < pts.length - 1; i++) {
              const d = distPointToSegPx(tx, ty, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
              if (d < bestRouteDist) {
                bestRouteDist = d;
                bestRoute = rh.route;
              }
            }
          }
          if (bestRoute) {
            state.selectedStop = null;
            state.selectedBuilding = null;
            state.highlightedRouteId = bestRoute.id;
            render();
            return;
          }
        } else if (state.is3DMode || state.mapLayers?.residential_buildings || state.mapLayers?.commercial_buildings) {
          scheduleFetch3DBuildings(false);
        }
      });
      canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        state.camera.zoom = Math.max(9.5, Math.min(18.2, state.camera.zoom + (e.deltaY < 0 ? 0.55 : -0.55)));
        drawMapCanvas();
        if (state.is3DMode || state.mapLayers?.residential_buildings || state.mapLayers?.commercial_buildings) scheduleFetch3DBuildings(false);
      }, { passive: false });
    }
    canvas._stopHits = stopHits;
    canvas._clusterHits = clusterHits;
    canvas._placeHits = placeHits;
    canvas._placeClusterHits = placeClusterHits;
    canvas._savedHits = savedHits;
    canvas._muniHits = muniHits;
    canvas._routeHits = routeHits;
    canvas._buildingHits = buildingHits;
  }

  function renderSubHeader(title, subtitle) {
    return `
      <header class="sub-header">
        <button class="back-btn" id="subBackBtn" type="button" aria-label="Back">←</button>
        <div class="grow">
          <div class="sub-header-brand">
            <img class="brand-badge-sm" src="/moryongo_badge.jpg" alt="" />
            <span>MORYONGO</span>
          </div>
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ""}
        </div>
      </header>
    `;
  }

  // 1. MAP TAB (Full-bleed map + exact Android floating chrome)
  function renderMapScreen() {
    const fil = state.prefs.language === "fil";
    const weatherStr = state.weather.tempC !== null
      ? `${Math.round(state.weather.tempC)}°C · ${state.weather.condition || "Marinduque"}`
      : "Marinduque Island";
    const layerTag = state.prefs.mapStyle === "osm" ? "STREET"
      : (state.prefs.mapStyle === "satellite" ? "SAT" : (state.prefs.mapStyle === "night" ? "NIGHT" : "ISLAND"));
    const quickIds = ["balanacan", "boac", "gasan", "santacruz", "torrijos"];
    const quickStops = quickIds.map((id) => state.stops.find((s) => s.id === id)).filter(Boolean);
    const savedShortcuts = (state.savedPlaces || []).slice(0, 3);

    const q = state.mapSearch.trim();
    const unifiedHits = q ? searchAllMarinduque(q) : [];
    state._lastSearchHits = unifiedHits;

    const highlighted = state.routes.find((r) => r.id === state.highlightedRouteId);
    let bottomCard = "";
    if (state.isPickingOnMap) {
      const isShortcutPin = state.pinPickTarget && state.pinPickTarget !== "destination";
      const pinTitle = isShortcutPin
        ? (fil ? `I-pin ang ${state.pinPickTarget} sa mapa` : `Set ${state.pinPickTarget} on map`)
        : (fil ? "Pumili ng lokasyon sa mapa" : "Choose destination on map");
      const pinConfirm = isShortcutPin
        ? (fil ? `I-save ang ${state.pinPickTarget}` : `Save ${state.pinPickTarget}`)
        : (fil ? "Kumpirmahin" : "Confirm Destination");
      bottomCard = `
        <div class="moryon-card pad-14 stack-10">
          <div>
            <div class="title-md">${esc(pinTitle)}</div>
            <div class="body-sm">${state.camera.lat.toFixed(5)}° N, ${state.camera.lng.toFixed(5)}° E · Marinduque</div>
          </div>
          <div class="row">
            <button class="outline-btn" id="cancelPinPickBtn" type="button" style="width:auto;min-height:46px;padding:0 16px">${fil ? "Kansela" : "Cancel"}</button>
            <button class="crimson-btn" id="confirmPinPickBtn" type="button" style="min-height:46px">${esc(pinConfirm)}</button>
          </div>
        </div>
      `;
    } else if (state.activePlan && state.isNavigatingTrip) {
      const p = state.activePlan;
      const idx = Math.max(0, Math.min(p.legs.length - 1, state.navStepIndex));
      const leg = p.legs[idx];
      const pct = p.legs.length ? Math.round(((idx + 1) / p.legs.length) * 100) : 100;
      const isLast = idx >= p.legs.length - 1;
      const fareLabel = p.totalFare ? formatPeso(p.totalFare) : "Ask driver";
      const hasNextRide = p.legs.slice(idx + 1).some((l) => l.type !== "walk");
      const nav = buildBilingualNavStep(leg, idx, p.legs.length, hasNextRide);
      bottomCard = `
        <div class="moryon-card pad-14 stack-10">
          <div class="row-between">
            <span class="mode-badge tricycle">${fil ? `HAKBANG ${idx + 1} SA ${p.legs.length}` : `STEP ${idx + 1} OF ${p.legs.length}`}</span>
            <span class="body-sm">${Math.round(p.totalMinutes)} min · ${fareLabel}</span>
            <button id="stopJourneyBtn" type="button" style="border:none;background:transparent;color:var(--ink-soft);font-size:1.05rem;cursor:pointer">✕</button>
          </div>
          <div class="journey-progress-track"><div class="journey-progress-fill" style="width:${pct}%"></div></div>
          ${leg ? `
            <div class="row" style="gap:10px;align-items:flex-start">
              ${leg.type === "walk"
                ? `<div style="width:38px;height:38px;border-radius:50%;background:var(--surface-2);display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0">🚶</div>`
                : `<span class="route-pill" style="background:${esc(leg.color || "#B3122C")};flex-shrink:0">${esc(leg.routeCode || "PUJ")}</span>`}
              <div class="grow stack-4">
                <span class="label-xs" style="color:${leg.type === "walk" ? "var(--ink-soft)" : "var(--primary)"}">${esc(fil ? nav.badgeFil : nav.badgeEn)}</span>
                <div class="title-sm">${esc(fil ? nav.titleFil : nav.titleEn)}</div>
                <div class="body-sm">${esc(fil ? nav.detailFil : nav.detailEn)}</div>
                <div class="label-xs" style="color:var(--ink-soft);opacity:0.8">${fil ? "Visual step guidance (hindi voice turn-by-turn)" : "Visual step guidance (not spoken turn-by-turn voice nav)"}</div>
              </div>
            </div>
          ` : ""}
          <div class="row">
            <button class="outline-btn" id="prevStepBtn" type="button" ${idx <= 0 ? "disabled" : ""} style="width:auto;min-height:44px;padding:0 14px">←</button>
            ${isLast
              ? `<button class="crimson-btn" id="arrivedTripBtn" type="button" style="min-height:44px">${fil ? "Nakarating na ako!" : "I've Arrived"}</button>`
              : `<button class="crimson-btn" id="nextStepBtn" type="button" style="min-height:44px">${fil ? "Susunod na hakbang" : "Next Step"}</button>`}
          </div>
        </div>
      `;
    } else if (state.activePlan) {
      const p = state.activePlan;
      const fareLabel = p.totalFare ? formatPeso(p.totalFare) : "Ask driver";
      const legsHtml = p.legs.map((l) =>
        l.type === "walk"
          ? `<div class="body-sm">🚶 Walk ${l.km.toFixed(1)} km · ${esc(l.fromName)} → ${esc(l.toName)}</div>`
          : `<div class="row-between">
               <div class="row">
                 <span class="route-pill" style="background:${esc(l.color)}">${esc(l.routeCode)}</span>
                 <span class="body-sm" style="color:var(--ink)">${esc(l.fromName)} → ${esc(l.toName)}</span>
               </div>
               <strong style="font-size:0.82rem;color:var(--primary)">${l.fare ? formatPeso(l.fare) : "Ask driver"}</strong>
             </div>`
      ).join("");

      const optPillsHtml = (state.tripOptions || []).length ? `
        <div class="chip-scroll">
          ${state.tripOptions.map((opt, idx) => `
            <button class="filter-chip ${idx === state.selectedOptionIndex ? "active" : ""}" data-trip-opt="${idx}" type="button">
              ${esc(fil ? opt.filTag : opt.tag)} · ${Math.round(opt.plan.totalMinutes)} min
            </button>
          `).join("")}
          <button class="filter-chip secondary" id="openCompareRoutesBtn" type="button">${fil ? `Ihambing (${state.tripOptions.length})` : `Compare (${state.tripOptions.length})`}</button>
        </div>
      ` : "";

      bottomCard = `
        <div class="moryon-card pad-14 stack-10">
          <div class="row-between">
            <div class="grow">
              <div class="title-sm">${esc(p.fromName)} → ${esc(p.toName)}</div>
              <div class="body-sm">${Math.round(p.totalMinutes)} min · ${p.totalDistanceKm.toFixed(1)} km · ${p.transfers} transfer${p.transfers === 1 ? "" : "s"}</div>
            </div>
            <div style="text-align:right">
              <div style="font-weight:800;color:var(--primary)">${fareLabel}</div>
              <div class="label-xs">${p.fareType === "discounted" ? "20% off" : "Jeepney"}</div>
            </div>
          </div>
          ${optPillsHtml}
          <div class="h-divider"></div>
          <div class="stack-8">${legsHtml}</div>
          <div class="row">
            <button class="outline-btn" id="sharePlanBtn" type="button" style="min-height:40px">↗ Share</button>
            <button class="outline-btn" id="swapPlanBtn" type="button" style="min-height:40px">⇅ Swap</button>
            <button class="outline-btn" id="saveTripBtn" type="button" style="min-height:40px">★ Save</button>
            <button class="outline-btn" id="clearPlanBtn" type="button" style="min-height:40px">✕</button>
          </div>
          <div class="row" style="gap:8px">
            <button class="crimson-btn grow" id="startTripBtn" type="button" style="min-height:44px">${fil ? "Simulan ang Biyahe" : "Start Trip"}</button>
            <button class="outline-btn" id="startLiveGpsFromTripBtn" type="button" style="width:auto;min-height:44px;padding:0 14px">📡 Live GPS</button>
          </div>
        </div>
      `;
    } else if (highlighted) {
      const f = latestDriverFare(highlighted.id, "jeepney");
      const amt = f ? applyFareType(f.fareRegular, state.prefs.fareType) : null;
      bottomCard = `
        <div class="moryon-card pad-14 stack-8">
          <div class="row-between">
            <div class="row">
              <span class="route-pill" style="background:${esc(highlighted.color)}">${esc(highlighted.code)}</span>
              <span class="mode-badge jeepney">Jeepney</span>
            </div>
            <button class="icon-close" id="clearHighlightBtn" type="button" style="border:none;background:transparent;color:var(--ink-soft);font-size:1.1rem;cursor:pointer">✕</button>
          </div>
          <div class="title-md">${esc(highlighted.name)}</div>
          <div class="row-between">
            <span class="body-sm">${highlighted.distanceKm.toFixed(1)} km · ${highlighted.stopIds.length} stops</span>
            ${amt ? `<strong style="color:var(--primary)">${formatPeso(amt)}</strong>` : `<span class="ask-chip">Ask driver</span>`}
          </div>
        </div>
      `;
    } else if (state.selectedBuilding) {
      const b = state.selectedBuilding;
      const catLabel = b.category === "business" ? (fil ? "NEGOSYO" : "BUSINESS")
        : b.category === "house" ? (fil ? "BAHAY" : "HOUSE")
        : b.category === "civic" ? (fil ? "PAMPUBLIKO" : "CIVIC & LANDMARK")
        : (fil ? "GUSALI" : "BUILDING");
      bottomCard = `
        <div class="moryon-card pad-14 stack-10">
          <div class="row-between">
            <div class="grow">
              <div class="label-xs" style="color:var(--primary)">${catLabel} · 3D MODEL</div>
              <div class="title-md">${esc(b.name)}</div>
              <div class="body-sm">${esc(b.subType)} · ${b.levels} fl · ${Math.max(1, Math.round(b.areaSqM))} m²</div>
            </div>
            <button id="closeBuildingBtn" type="button" style="border:none;background:transparent;color:var(--ink-soft);font-size:1.1rem;cursor:pointer">✕</button>
          </div>
          <div class="row">
            <button class="crimson-btn" id="inspectBuilding3dBtn" type="button" style="min-height:44px">${fil ? "Buksan ang 3D Model" : "Inspect 3D Model"}</button>
            <button class="outline-btn" id="directionsToBuildingBtn" type="button" style="min-height:44px;width:auto;padding:0 14px">${fil ? "Ruta" : "Directions"}</button>
          </div>
        </div>
      `;
    } else if (state.selectedPlace) {
      const pl = state.selectedPlace;
      const cat = getPlaceCategoryDef(pl.category);
      const isVerified = pl.verificationStatus === "verified";
      bottomCard = `
        <div class="moryon-card pad-14 stack-10">
          <div class="row-between">
            <div class="grow">
              <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:4px">
                <span class="label-xs" style="color:${cat.color}">${cat.icon} ${esc(fil ? cat.titleFil : cat.titleEn)}</span>
                <span class="status-pill ${isVerified ? "verified" : "draft"}">${esc(placeStatusLabel(pl.verificationStatus))}</span>
              </div>
              <div class="title-md">${esc(pl.name)}</div>
              <div class="body-sm">${esc(pl.address || `${pl.municipality || "Marinduque"}, Marinduque`)}</div>
            </div>
            <button id="closePlaceBtn" type="button" style="border:none;background:transparent;color:var(--ink-soft);font-size:1.1rem;cursor:pointer">✕</button>
          </div>
          <div class="body-sm" style="display:flex;flex-wrap:wrap;gap:10px">
            ${pl.subCategory ? `<span>• ${esc(pl.subCategory)}</span>` : ""}
            <span>• ${pl.lat.toFixed(5)}° N, ${pl.lng.toFixed(5)}° E</span>
            ${pl.openingHours ? `<span>• 🕒 ${esc(pl.openingHours)}</span>` : ""}
            ${pl.contactPhone ? `<span>• ☎ ${esc(pl.contactPhone)}</span>` : ""}
          </div>
          <div class="label-xs" style="color:var(--ink-soft)">Source: ${esc(pl.source || "OpenStreetMap")} · ${esc(pl.lastVerifiedDate || "Not Yet Verified")}</div>
          <div class="row" style="flex-wrap:wrap;gap:6px">
            <button class="crimson-btn" id="navigateToPlaceBtn" type="button" style="min-height:40px;flex:1">${fil ? "Ruta Papunta" : "Navigate Here"}</button>
            <button class="outline-btn" id="viewPlaceOnMapBtn" type="button" style="min-height:40px;width:auto;padding:0 11px">${fil ? "I-zoom" : "View"}</button>
            <button class="outline-btn" id="savePlaceBtn" type="button" style="min-height:40px;width:auto;padding:0 11px">★ Save</button>
            <button class="outline-btn" id="sharePlaceBtn" type="button" style="min-height:40px;width:auto;padding:0 11px">↗</button>
            <button class="outline-btn" id="reportPlaceInfoBtn" type="button" style="min-height:40px;width:auto;padding:0 11px">⚑ ${fil ? "I-report" : "Report"}</button>
          </div>
        </div>
      `;
    } else if (state.selectedStop) {
      const st = state.selectedStop;
      const serving = state.routes.filter((r) => r.stopIds.includes(st.id));
      bottomCard = `
        <div class="moryon-card pad-14 stack-10">
          <div class="row-between">
            <div class="grow">
              <div class="title-md">${esc(st.name)}</div>
              <div class="body-sm">${esc(st.barangay || "Marinduque")} · ${serving.length} Jeepney route${serving.length === 1 ? "" : "s"}</div>
            </div>
            <button id="closeStopBtn" type="button" style="border:none;background:transparent;color:var(--ink-soft);font-size:1.1rem;cursor:pointer">✕</button>
          </div>
          ${serving.length ? `<div class="chip-wrap">${serving.map((r) => `<span class="route-pill" style="background:${esc(r.color)}">${esc(r.code)}</span>`).join("")}</div>` : ""}
          <div class="row">
            <button class="crimson-btn" id="directionsToStopBtn" type="button" style="min-height:42px">Directions here</button>
            <button class="outline-btn" id="shareSelectedStopBtn" type="button" style="min-height:42px;width:auto;padding:0 12px">↗ Share</button>
            <button class="outline-btn" id="saveSelectedStopBtn" type="button" style="min-height:42px;width:auto;padding:0 12px">Save</button>
          </div>
        </div>
      `;
    } else if (!state.isMapFullscreen) {
      bottomCard = `
        <div class="moryon-card row-between" id="openTripPlannerBtn" style="padding:8px 10px;cursor:pointer;gap:10px">
          <div style="width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--primary-bright),var(--primary));color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:0.95rem">📍</div>
          <div class="grow title-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${fil ? "Magplano ng biyahe" : "Where are you headed?"}</div>
          <span style="background:var(--primary-soft);color:var(--primary);border-radius:10px;padding:6px 11px;font-size:0.78rem;font-weight:800;white-space:nowrap">${fil ? "Hanapin" : "Plan"}</span>
        </div>
      `;
    }

    const filtered3DCount = getFilteredBuildings().length;
    return `
        <div class="map-container">
        <canvas id="marinduqueCanvas"></canvas>

        ${state.isPickingOnMap ? `
          <div class="pin-crosshair-wrap">
            <span class="pin-crosshair-pill">${fil ? "Igalaw ang mapa" : "Move map to pick"}</span>
            <span style="font-size:2rem;filter:drop-shadow(0 3px 4px rgba(0,0,0,0.35))">📍</span>
          </div>
        ` : ""}

        ${state.isMapFullscreen ? `
          <div class="map-fullscreen-bar">
            <button class="exit-fs-pill" id="exitFullscreenPill" type="button" aria-label="Exit full screen map">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>
              <span>${fil ? "Ibalik" : "Exit Fullscreen"}</span>
            </button>
            ${state.is3DMode ? `<span class="fs-3d-badge">${state.camera.zoom < 14.8 ? "3D · Zoom in" : (state.isLoadingBuildings ? "3D · Loading..." : `3D · ${filtered3DCount}`)}</span>` : ""}
          </div>
        ` : `
        <div class="map-top-chrome">
          <div class="map-header-row">
            <img class="brand-badge" src="/moryongo_badge.jpg" alt="MoryonGo" style="width:28px;height:28px" />
            <div class="wordmark" style="font-size:0.92rem"><span>MORYON</span><span class="go">GO</span></div>
            <div class="v-divider"></div>
            <div class="greeting-col" id="mapWeatherBtn" style="cursor:pointer" title="View Marinduque weather & commute advisory">
              <div class="greeting-title">${esc(getGreeting())}</div>
              <div class="greeting-sub">${esc(weatherStr)}</div>
            </div>
            <button class="circle-btn" id="mapLayerBtn" type="button" title="Map type & layers" aria-label="Map type and layers">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z"/></svg>
            </button>
            <button class="circle-btn avatar" id="mapProfileBtn" type="button" title="Profile & More" aria-label="Profile">
              ${state.driverProfile ? esc(state.driverProfile.driverName.slice(0, 1).toUpperCase()) : "M"}
            </button>
          </div>

          <div class="map-search-bar">
            <span style="color:var(--ink-soft)">🔍</span>
            <input id="mapSearchInput" type="search" placeholder="${fil ? "Maghanap ng lugar o bayan" : "Search places, landmarks, or towns"}" value="${esc(state.mapSearch)}" />
            ${state.mapSearch ? `<button id="clearMapSearch" type="button" style="border:none;background:transparent;color:var(--ink-soft);cursor:pointer">✕</button>` : `<span class="layer-tag">${layerTag}</span>`}
          </div>

          ${q ? `
            <div class="search-dropdown">
              ${unifiedHits.length ? unifiedHits.map((h, idx) => `
                <button class="search-hit" data-unified-hit="${idx}" type="button">
                  <span>${h.icon || "📍"}</span>
                  <div class="grow">
                    <div class="title-sm">${esc(h.title)}</div>
                    <div class="body-sm">${esc(h.subtitle)}</div>
                  </div>
                </button>
              `).join("") : `
                <div class="pad-12 stack-8">
                  <div class="title-sm">${fil ? "Walang nahanap na lugar" : "No matching Marinduque places found"}</div>
                  <div class="body-sm">${fil ? "Subukan ang pangalan ng bayan (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz), kategorya (hospital, school, market), o i-load ang OSM Places." : "Try a municipality (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz), category (hospital, school, market), or load live OSM places."}</div>
                  <div class="row" style="gap:8px">
                    <button class="outline-btn" id="searchLoadOsmPlacesBtn" type="button" style="min-height:36px">${state.isLoadingPlaces ? "Loading OSM…" : "Load OSM Places"}</button>
                    <button class="crimson-btn" id="searchOpenPlacesDirBtn" type="button" style="min-height:36px">Places Directory</button>
                  </div>
                </div>
              `}
            </div>
          ` : ""}

          <div class="quick-pills-row">
            ${savedShortcuts.map((pl) => `
              <button class="quick-pill" data-shortcut-id="${esc(pl.id)}" type="button" style="background:var(--leaf-soft);border-color:rgba(47,111,78,0.45);color:var(--leaf)">
                <span>${pl.label.toLowerCase() === "home" ? "🏠" : (pl.label.toLowerCase() === "work" ? "💼" : "📍")}</span>
                <span>${esc(pl.label || pl.name)}</span>
              </button>
            `).join("")}
            ${!state.savedPlaces.some((p) => (p.label || "").toLowerCase() === "home") ? `<button class="quick-pill" data-pin-shortcut="Home" type="button" style="border-color:rgba(47,111,78,0.45);color:var(--leaf)">🏠 ${fil ? "+ Bahay" : "+ Set Home"}</button>` : ""}
            ${!state.savedPlaces.some((p) => (p.label || "").toLowerCase() === "work") ? `<button class="quick-pill" data-pin-shortcut="Work" type="button">💼 ${fil ? "+ Trabaho" : "+ Set Work"}</button>` : ""}
            ${quickStops.map((s) => `
              <button class="quick-pill ${state.selectedStop?.id === s.id ? "selected" : ""}" data-quick-stop="${esc(s.id)}" type="button">
                <span class="grad-dot"></span>
                <span>${esc(s.name.replace(" Town Center", ""))}</span>
              </button>
            `).join("")}
            <button class="quick-pill" id="pickOnMapBtn" type="button">${fil ? "Pin sa Mapa" : "Pick on map"}</button>
            <button class="quick-pill" id="openMultiStopBtn" type="button" style="border-color:rgba(179,18,44,0.4);color:var(--primary)">Multi-Stop</button>
            <button class="quick-pill nearby" id="openNearbyBtn" type="button">${fil ? "Malapit" : "Nearby"}</button>
          </div>

          ${state.is3DMode ? `
            <div class="bar-3d-status" id="bar3dStatusWrap"></div>
            <div class="bar-3d-filters">
              ${[
                ["all", fil ? "Lahat" : "All 3D"],
                ["business", fil ? "Negosyo" : "Business"],
                ["house", fil ? "Bahay" : "Houses"],
                ["civic", fil ? "Pampubliko" : "Civic"]
              ].map(([k, lbl]) => `
                <button class="filter-3d-chip ${state.buildingFilter === k ? "active" : ""}" data-3d-filter="${k}" type="button">${lbl}</button>
              `).join("")}
            </div>
          ` : ""}
        </div>
        `}

        <div class="map-right-controls">
          <button class="meter-fab ${state.liveMeter.status !== "idle" ? "active" : ""}" id="openLiveMeterBtn" type="button" title="Live GPS Digital Fare Meter" aria-label="Live GPS Digital Fare Meter">
            ⏱
          </button>
          <button class="gps-fab ${state.isMapFullscreen ? "active" : ""}" id="toggleFullscreenBtn" type="button" title="${state.isMapFullscreen ? "Exit full screen" : "Expand full screen map"}" aria-label="${state.isMapFullscreen ? "Exit full screen map" : "Expand full screen map"}" style="${state.isMapFullscreen ? "background:var(--primary);color:var(--on-primary);border-color:var(--primary)" : ""}">
            ${state.isMapFullscreen
              ? `<svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>`
              : `<svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>`}
          </button>
          <button class="toggle-3d-fab ${state.is3DMode ? "active" : ""}" id="toggle3dBtn" type="button" aria-label="Toggle 3D buildings">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.18L18.6 7.8 12 11.42 5.4 7.8 12 4.18zM5 9.65l6 3.3v6.87l-6-3.33V9.65zm8 10.17v-6.87l6-3.3v6.84l-6 3.33z"/></svg>
            <span>3D</span>
          </button>
          <div class="zoom-capsule">
            <button class="zoom-btn" id="zoomInBtn" type="button" aria-label="Zoom in">+</button>
            <div class="zoom-div"></div>
            <button class="zoom-btn" id="zoomOutBtn" type="button" aria-label="Zoom out">−</button>
          </div>
          <button class="gps-fab" id="myLocationBtn" type="button" aria-label="My location">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/></svg>
          </button>
          <button class="sani-fab" id="mapSaniFab" type="button" aria-label="Ask SANI assistant">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M20 9V7c0-1.1-.9-2-2-2h-3c0-1.66-1.34-3-3-3S9 3.34 9 5H6c-1.1 0-2 .9-2 2v2c-1.66 0-3 1.34-3 3s1.34 3 3 3v4c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2v-4c1.66 0 3-1.34 3-3s-1.34-3-3-3zM7.5 11.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5S9.83 13 9 13s-1.5-.67-1.5-1.5zM16 17H8v-2h8v2zm-1-4c-.83 0-1.5-.67-1.5-1.5S14.17 10 15 10s1.5.67 1.5 1.5S15.83 13 15 13z"/></svg>
          </button>
        </div>

        <div class="map-bottom-dock">
          ${state.pendingSessionCheckpoint && state.liveMeter.status === "idle" ? `
            <div class="meter-hud-card row-between" style="margin-bottom:8px;border-color:#d97706">
              <div class="grow">
                <div class="label-xs" style="color:#d97706">INTERRUPTED LIVE GPS SESSION (${esc(state.pendingSessionCheckpoint.tripCode || "MRQ")})</div>
                <div class="body-sm">${((state.pendingSessionCheckpoint.distanceMeters || 0) / 1000).toFixed(2)} km · ${formatDurationClock(state.pendingSessionCheckpoint.elapsedSec || 0)} · Resume without duplicating?</div>
              </div>
              <div class="row" style="gap:6px">
                <button class="outline-btn" id="discardRestoredSessionBtn" type="button" style="width:auto;min-height:34px;padding:0 10px">End</button>
                <button class="crimson-btn" id="resumeRestoredSessionBtn" type="button" style="width:auto;min-height:34px;padding:0 12px;background:#0d9488">Resume</button>
              </div>
            </div>
          ` : ""}
          ${state.liveMeter.status !== "idle" ? (() => {
            const lm = state.liveMeter;
            const lastPt = lm.points.length ? lm.points[lm.points.length - 1] : null;
            const speedText = typeof lm.speedKmh === "number" ? `${Math.round(lm.speedKmh)} km/h` : "N/A";
            const accText = typeof lm.accuracyM === "number" ? `±${lm.accuracyM}m` : "Acc N/A";
            const headingText = typeof lm.heading === "number" ? `${Math.round(lm.heading)}°` : "Heading N/A";
            const startClock = lm.startedAtMs ? new Date(lm.startedAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
            const updClock = lm.lastFixMs ? new Date(lm.lastFixMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Acquiring…";
            return `
              <div class="meter-hud-card stack-8" style="margin-bottom:8px">
                <div class="row-between">
                  <div class="row" style="gap:6px;flex-wrap:wrap">
                    <span class="status-pill ${lm.status === "tracking" ? "active" : (lm.status === "stale" || lm.status === "disconnected" ? "stale" : "draft")}">${esc(lm.status.toUpperCase())}</span>
                    <span class="mode-badge ${lm.mode}">${modeLabel(lm.mode)}</span>
                    <span class="label-xs" style="color:${lm.shareBeacon ? "#0d9488" : "var(--ink-soft)"}">${lm.shareBeacon ? `SHARING · ${audienceLabel(lm.allowedAudience)}` : "PRIVATE"}</span>
                  </div>
                  <span class="body-sm">${formatDurationClock(lm.elapsedSec)} · ${accText}</span>
                </div>
                <div class="meter-hud-metrics">
                  <div class="meter-metric-box">
                    <div class="label-xs">DISTANCE</div>
                    <div class="meter-metric-val">${(lm.distanceMeters / 1000).toFixed(2)} km</div>
                  </div>
                  <div class="meter-metric-box">
                    <div class="label-xs">LIVE FARE</div>
                    <div class="meter-metric-val teal">${formatPeso(lm.farePhp)}</div>
                  </div>
                  <div class="meter-metric-box">
                    <div class="label-xs">SPEED</div>
                    <div class="meter-metric-val">${speedText}</div>
                  </div>
                </div>
                <div class="body-sm" style="font-size:0.74rem">
                  Start ${startClock} · Last fix ${updClock} · ${headingText}${lastPt ? ` · ${lastPt.lat.toFixed(4)}, ${lastPt.lng.toFixed(4)}` : ""} · ${lm.syncWritesCount} syncs${lm.queuedOfflineUpdates ? ` (${lm.queuedOfflineUpdates} queued offline)` : ""}
                </div>
                ${lm.error ? `<div class="body-sm" style="color:var(--primary)">${esc(lm.error)}</div>` : ""}
                <div class="row" style="gap:6px;flex-wrap:wrap">
                  ${lm.status === "paused"
                    ? `<button class="outline-btn grow" id="meterResumeBtn" type="button" style="min-height:36px">▶ Resume</button>`
                    : `<button class="outline-btn grow" id="meterPauseBtn" type="button" style="min-height:36px">⏸ Pause</button>`}
                  <button class="outline-btn grow" id="meterToggleShareBtn" type="button" style="min-height:36px;border-color:${lm.shareBeacon ? "#0d9488" : "var(--line)"};color:${lm.shareBeacon ? "#0d9488" : "var(--ink)"}">${lm.shareBeacon ? "🚫 Stop Sharing" : "📡 Share Location"}</button>
                  <button class="outline-btn" id="meterCenterBtn" type="button" style="width:auto;min-height:36px;padding:0 10px" title="Center on my live location">${state.followUserLocation ? "◎ Following" : "◎ Center"}</button>
                  <button class="crimson-btn" id="meterStopSaveBtn" type="button" style="width:auto;min-height:36px;padding:0 12px">■ End Journey</button>
                </div>
              </div>
            `;
          })() : (state.replayedTripId ? (() => {
            const rt = state.recordedGpsTrips.find((t) => t.id === state.replayedTripId)
              || state.trackingHistory.find((h) => h.sessionId === state.replayedTripId);
            const ptsCount = rt ? (rt.points?.length || rt.sampledPath?.length || 0) : 0;
            return rt ? `
              <div class="meter-hud-card row-between" style="margin-bottom:8px">
                <div class="grow">
                  <div class="label-xs" style="color:#0d9488">RECORDED GPS TRAIL REPLAY</div>
                  <div class="title-sm">${esc(rt.originLabel || rt.originName)} → ${esc(rt.destinationLabel || rt.destinationName)}</div>
                  <div class="body-sm">${Number(rt.distanceKm || 0).toFixed(2)} km · ${formatPeso(rt.farePhp || 0)} · ${ptsCount} GPS pts</div>
                </div>
                <button class="outline-btn" id="clearReplayTrailBtn" type="button" style="width:auto;min-height:36px;padding:0 10px">✕</button>
              </div>
            ` : "";
          })() : "")}
          <div id="mapTileStatusWrap" style="margin-bottom:6px"></div>
          ${(() => {
            const stDef = getMapBaseStyleDef(state.prefs.mapStyle);
            const attrTxt = state.prefs.mapStyle === "satellite" && state.satelliteLabelsEnabled
              ? `${stDef.attribution} · Labels © Esri`
              : stDef.attribution;
            const activeOptCount = MAP_LAYER_DEFS.filter((d) => d.optional && state.mapLayers?.[d.id]).length;
            return `<div class="row" style="margin-bottom:6px;gap:6px;flex-wrap:wrap">
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" class="map-attr-pill">${esc(attrTxt)}</a>
              ${activeOptCount > 0 ? `<button type="button" class="map-attr-pill active" id="quickOpenLayersAttrBtn">+${activeOptCount} layer${activeOptCount === 1 ? "" : "s"}</button>` : ""}
            </div>`;
          })()}
          ${bottomCard}
        </div>
      </div>
    `;
  }

  // 2. ROUTES & TERMINALS TAB (Phase 4 Upgrade: Jeepney, Tricycle & Ferry ONLY)
  function renderRoutesScreen() {
    const q = state.routesSearch.trim().toLowerCase();
    const mergedRoutes = getAllMergedRoutes();
    const terminals = getAllTerminalsAndPorts();

    if (state.routesViewMode === "terminals") {
      const filtTerms = terminals.filter((t) => {
        if (state.terminalsMuniFilter !== "All" && t.municipality !== state.terminalsMuniFilter) return false;
        if (state.routesModeFilter !== "all" && t.mode !== state.routesModeFilter) return false;
        if (q && !t.name.toLowerCase().includes(q) && !(t.municipality || "").toLowerCase().includes(q) && !(t.barangay || "").toLowerCase().includes(q)) return false;
        return true;
      });
      return `
        <header class="tab-header stack-10">
          <div class="row-between">
            <div>
              <h1>Routes &amp; Ports</h1>
              <p class="body-sm">Marinduque Jeepney, Tricycle &amp; Ferry hubs</p>
            </div>
            <div class="row" style="gap:6px">
              <button class="filter-chip" data-routes-view="routes" type="button">Routes (${mergedRoutes.length})</button>
              <button class="filter-chip active" data-routes-view="terminals" type="button">Terminals (${terminals.length})</button>
            </div>
          </div>
          <input id="routesSearchInput" class="field-input" type="search" placeholder="Search terminals, ports, or towns…" value="${esc(state.routesSearch)}" />
          <div class="chip-scroll">
            ${[["all", "All Modes"], ["jeepney", "Jeepney"], ["tricycle", "Tricycle"], ["ferry", "Ferry"]]
              .map(([k, lbl]) => `<button class="filter-chip secondary ${state.routesModeFilter === k ? "active" : ""}" data-route-mode="${k}" type="button">${lbl}</button>`).join("")}
            ${["All", ...MUNI_CENTERS.map(([m]) => m)]
              .map((m) => `<button class="filter-chip ${state.terminalsMuniFilter === m ? "active" : ""}" data-term-muni="${esc(m)}" type="button">${esc(m)}</button>`).join("")}
          </div>
        </header>
        <div class="scroll-body">
          ${filtTerms.length === 0
            ? `<div class="moryon-card pad-14" style="text-align:center;padding:24px"><div class="title-sm">No matching terminals or ports</div><p class="body-sm">Try clearing your search or selecting All municipalities.</p></div>`
            : filtTerms.map((t) => {
                const km = haversineKm(state.userLocation.lat, state.userLocation.lng, t.lat, t.lng) * 1.24;
                return `
                  <div class="moryon-card pad-14 stack-10">
                    <div class="row-between">
                      <div class="row" style="gap:6px">
                        <span class="mode-badge ${t.mode}">${modeLabel(t.mode)}</span>
                        <span class="status-pill ${t.verificationStatus || "verified"}">${esc(statusLabel(t.verificationStatus || "verified"))}</span>
                      </div>
                      <span class="body-sm">${km.toFixed(1)} km away</span>
                    </div>
                    <div>
                      <div class="title-md">${esc(t.name)}</div>
                      <div class="body-sm">${esc(t.municipality)}, Marinduque${t.barangay ? ` · ${esc(t.barangay)}` : ""}</div>
                      <div class="body-sm" style="color:var(--ink-soft)">Hours: ${t.operatingHours ? esc(t.operatingHours) : "Schedule not yet verified"}</div>
                    </div>
                    <div class="row" style="gap:8px">
                      <button class="outline-btn term-show-map" data-term-id="${esc(t.id)}" type="button" style="min-height:38px">Show on map</button>
                      <button class="crimson-btn term-directions" data-term-id="${esc(t.id)}" type="button" style="min-height:38px">Directions</button>
                    </div>
                  </div>
                `;
              }).join("")}
        </div>
      `;
    }

    const proxMap = new Map();
    for (const r of mergedRoutes) {
      let bestStop = null;
      let bestKm = Infinity;
      for (const sid of (r.stopIds || [])) {
        const st = state.stops.find((s) => s.id === sid);
        if (!st) continue;
        const d = haversineKm(state.userLocation.lat, state.userLocation.lng, st.lat, st.lng) * 1.24;
        if (d < bestKm) { bestKm = d; bestStop = st; }
      }
      proxMap.set(r.id, { stop: bestStop, km: bestKm });
    }
    let list = mergedRoutes.filter((r) => {
      if (state.routesModeFilter !== "all" && r.mode !== state.routesModeFilter) return false;
      const matchQ = !q || r.name.toLowerCase().includes(q) || (r.code || "").toLowerCase().includes(q) || (r.origin || "").toLowerCase().includes(q) || (r.destination || "").toLowerCase().includes(q);
      if (!matchQ) return false;
      if (state.routesFilter === "near_you") return (proxMap.get(r.id)?.km ?? Infinity) <= 6.0;
      if (state.routesFilter === "observed") return !!latestDriverFare(r.id, "all");
      if (state.routesFilter === "saved") return state.savedRouteIds.includes(r.id);
      return true;
    });
    list = [...list].sort((a, b) => state.routesSort === "name"
      ? a.name.localeCompare(b.name)
      : (proxMap.get(a.id)?.km ?? Infinity) - (proxMap.get(b.id)?.km ?? Infinity));
    return `
      <header class="tab-header stack-10">
        <div class="row-between">
          <div>
            <h1>Routes &amp; Ports</h1>
            <p class="body-sm">Jeepney, Tricycle &amp; Ferry · Tap to inspect details</p>
          </div>
          <div class="row" style="gap:6px">
            <button class="filter-chip active" data-routes-view="routes" type="button">Routes (${mergedRoutes.length})</button>
            <button class="filter-chip" data-routes-view="terminals" type="button">Terminals (${terminals.length})</button>
          </div>
        </div>
        <input id="routesSearchInput" class="field-input" type="search" placeholder="Search routes, towns, or codes…" value="${esc(state.routesSearch)}" />
        <div class="chip-scroll">
          ${[["all", "All Modes"], ["jeepney", "Jeepney"], ["tricycle", "Tricycle"], ["ferry", "Ferry"]]
            .map(([k, lbl]) => `<button class="filter-chip secondary ${state.routesModeFilter === k ? "active" : ""}" data-route-mode="${k}" type="button">${lbl}</button>`).join("")}
          ${[
            ["all", `All (${mergedRoutes.length})`],
            ["near_you", "Near you"],
            ["observed", "Driver fares"],
            ["saved", `Saved (${state.savedRouteIds.length})`]
          ].map(([k, lbl]) => `<button class="filter-chip ${state.routesFilter === k ? "active" : ""}" data-route-filter="${k}" type="button">${lbl}</button>`).join("")}
          <button class="filter-chip secondary ${state.routesSort === "nearest" ? "active" : ""}" id="routesSortBtn" type="button">${state.routesSort === "nearest" ? "Sort: Nearest" : "Sort: A–Z"}</button>
        </div>
      </header>
      <div class="scroll-body">
        ${list.length === 0
          ? `<div class="moryon-card pad-14" style="text-align:center;padding:24px"><div class="title-sm">No routes found for this filter</div><p class="body-sm">Only verified Jeepney, Tricycle &amp; Ferry corridors are listed. Admins can add routes in Live Transport Dashboard.</p></div>`
          : list.map((r) => {
          const saved = state.savedRouteIds.includes(r.id);
          const expanded = state.expandedRouteId === r.id;
          const fare = latestDriverFare(r.id, "all");
          const amt = fare ? applyFareType(fare.fareRegular, state.prefs.fareType) : null;
          const stopNames = (r.stopIds || []).map((id) => state.stops.find((s) => s.id === id)?.name || id);
          const prox = proxMap.get(r.id);
          return `
            <div class="moryon-card pad-14 stack-10">
              <div class="row-between">
                <div class="row" style="gap:6px">
                  <span class="route-pill" style="background:${esc(r.color || "#B3122C")}">${esc(r.code || "MRQ")}</span>
                  <span class="mode-badge ${r.mode}">${modeLabel(r.mode)}</span>
                  <span class="status-pill ${r.verificationStatus || "verified"}">${esc(statusLabel(r.verificationStatus || "verified"))}</span>
                </div>
                <button class="outline-btn toggle-save-route" data-route-id="${esc(r.id)}" type="button" style="width:auto;min-height:36px;padding:0 12px;border-radius:10px">
                  ${saved ? "★ Saved" : "☆ Save"}
                </button>
              </div>
              <div class="toggle-expand-route" data-route-id="${esc(r.id)}" style="cursor:pointer">
                <div class="title-md">${esc(r.name)}</div>
                ${prox && prox.stop && isFinite(prox.km) ? `<div class="body-sm" style="color:var(--leaf);font-weight:700">Nearest boarding: ${esc(prox.stop.name)} · ${prox.km.toFixed(1)} km from you</div>` : ""}
                <div class="body-sm">${Number(r.distanceKm || 0).toFixed(1)} km · ${stopNames.length} stops · ${fare ? `Operator ${esc(fare.authorName)} (#${esc(fare.driverBodyNumber)})` : "Confirm fare with operator"}</div>
              </div>
              <div class="row-between">
                ${amt ? `<div><strong style="color:var(--primary)">${formatPeso(amt)}</strong> <span class="body-sm">${state.prefs.fareType === "discounted" ? "(20% off)" : "(Regular)"}</span></div>` : `<span class="ask-chip">Ask driver</span>`}
                <div class="row" style="gap:6px">
                  <button class="outline-btn open-route-details" data-route-id="${esc(r.id)}" type="button" style="width:auto;min-height:36px;padding:0 10px;border-radius:10px">Details</button>
                  <button class="outline-btn view-route-map" data-route-id="${esc(r.id)}" type="button" style="width:auto;min-height:36px;padding:0 12px;border-radius:10px">Map</button>
                </div>
              </div>
              ${expanded ? (() => {
                const isBack = !!state.routeDirBack[r.id];
                const orderedStopObjs = (r.stopIds || []).map((id) => state.stops.find((s) => s.id === id) || { id, name: id });
                const displayStops = isBack ? [...orderedStopObjs].reverse() : orderedStopObjs;
                return `
                  <div class="h-divider"></div>
                  <div class="stack-8">
                    <div class="row-between">
                      <div class="label-xs">STOPS ALONG CORRIDOR</div>
                      <div class="row" style="gap:6px">
                        <button class="filter-chip ${!isBack ? "active" : ""}" data-route-dir="${esc(r.id)}:going" type="button" style="min-height:28px;padding:0 10px;font-size:0.74rem">Going</button>
                        <button class="filter-chip ${isBack ? "active" : ""}" data-route-dir="${esc(r.id)}:back" type="button" style="min-height:28px;padding:0 10px;font-size:0.74rem">Back</button>
                      </div>
                    </div>
                    ${displayStops.map((st, i) => {
                      const isNear = prox && prox.stop && prox.stop.id === st.id;
                      return `<div class="body-sm" style="color:${isNear ? "var(--leaf)" : "var(--ink)"};font-weight:${isNear || i === 0 || i === displayStops.length - 1 ? "700" : "400"}">${i + 1}. ${esc(st.name)} ${isNear ? `<span class="mode-badge tricycle" style="margin-left:4px">Near you</span>` : ""}</div>`;
                    }).join("")}
                    <button class="outline-btn share-route-btn" data-route-id="${esc(r.id)}" type="button" style="min-height:38px">↗ Share route &amp; stops</button>
                  </div>
                `;
              })() : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  // 3. COMMUNITY TAB (zero fake posts)
  function renderCommunityScreen() {
    const filtered = state.communityFilter === "all" ? state.posts : state.posts.filter((p) => p.kind === state.communityFilter);
    return `
      <header class="tab-header stack-10">
        <div class="row-between">
          <div>
            <h1>Community</h1>
            <p class="body-sm">Live Marinduque commuter updates · Zero fake posts</p>
          </div>
          <button class="crimson-btn" id="openNewPostBtn" type="button" style="width:auto;min-height:40px;padding:0 14px">+ Post</button>
        </div>
        <div class="chip-scroll">
          ${[["all", "All"], ["route", "Routes"], ["terminal", "Terminals"], ["question", "Questions"]].map(([k, l]) =>
            `<button class="filter-chip ${state.communityFilter === k ? "active" : ""}" data-comm-filter="${k}" type="button">${l}</button>`
          ).join("")}
        </div>
      </header>
      <div class="scroll-body">
        ${filtered.length === 0 ? `
          <div class="moryon-card pad-14 stack-8" style="text-align:center;padding:28px 18px">
            <div style="font-size:1.8rem">💬</div>
            <div class="title-md">No community posts yet</div>
            <p class="body-sm">All placeholder posts have been removed. Share a real Jeepney or Tricycle terminal update across Marinduque.</p>
          </div>
        ` : filtered.map((p) => `
          <div class="moryon-card pad-14 stack-8">
            <div class="row-between">
              <span class="mode-badge jeepney">${esc(p.kind.toUpperCase())}</span>
              <span class="body-sm">${esc(p.authorName)}</span>
            </div>
            <div class="title-md">${esc(p.title)}</div>
            <p class="body-sm" style="color:var(--ink)">${esc(p.body)}</p>
            <div class="row-between">
              <button class="outline-btn upvote-post" data-post-id="${esc(p.id)}" type="button" style="width:auto;min-height:34px;padding:0 12px;border-radius:10px">▲ ${p.score || 0}</button>
              <span class="body-sm">${(p.comments || []).length} replies</span>
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  // 4. SAVED TAB (Places / Routes / Trips)
  function renderSavedScreen() {
    const savedRoutes = state.routes.filter((r) => state.savedRouteIds.includes(r.id));
    let body = "";
    if (state.savedSubTab === 0) {
      const homePl = state.savedPlaces.find((p) => (p.label || "").toLowerCase() === "home");
      const workPl = state.savedPlaces.find((p) => (p.label || "").toLowerCase() === "work");
      const shortcutsHtml = `
        <div class="stack-8">
          <div class="label-xs">PINNED SHORTCUTS</div>
          <div class="row">
            <button class="moryon-card pad-14 grow" id="savedHomeShortcut" type="button" style="text-align:left;cursor:pointer">
              <div class="title-sm">🏠 Home</div>
              <div class="body-sm" style="color:${homePl ? "var(--leaf)" : "var(--primary)"}">${homePl ? esc(homePl.name) : "Pin on map"}</div>
            </button>
            <button class="moryon-card pad-14 grow" id="savedWorkShortcut" type="button" style="text-align:left;cursor:pointer">
              <div class="title-sm">💼 Work</div>
              <div class="body-sm" style="color:${workPl ? "var(--leaf)" : "var(--primary)"}">${workPl ? esc(workPl.name) : "Pin on map"}</div>
            </button>
          </div>
        </div>
      `;
      body = shortcutsHtml + (state.savedPlaces.length === 0
        ? `<div class="moryon-card pad-14 stack-8" style="text-align:center;padding:24px 18px"><div class="title-md">No saved places yet</div><p class="body-sm">Pin Home or Work on the map above, or tap + Add for one-tap trip planning.</p></div>`
        : state.savedPlaces.map((pl) => `
          <div class="moryon-card pad-14 row-between">
            <div class="grow open-saved-place" data-place-id="${esc(pl.id)}" style="cursor:pointer">
              <div class="title-md">${esc(pl.label)}</div>
              <div class="body-sm">${esc(pl.name)}</div>
            </div>
            <button class="outline-btn danger del-saved-place" data-place-id="${esc(pl.id)}" type="button" style="width:auto;min-height:36px;padding:0 12px">Remove</button>
          </div>
        `).join(""));
    } else if (state.savedSubTab === 1) {
      body = savedRoutes.length === 0
        ? `<div class="moryon-card pad-14 stack-8" style="text-align:center;padding:28px 18px"><div class="title-md">No saved routes yet</div><p class="body-sm">Bookmark frequently ridden Jeepney, Tricycle &amp; Ferry lines from the Routes tab.</p></div>`
        : savedRoutes.map((r) => {
          const alias = (state.savedRouteAliases || {})[r.id] || "";
          return `
            <div class="moryon-card pad-14 row-between" style="gap:8px">
              <div class="row grow view-route-map" data-route-id="${esc(r.id)}" style="cursor:pointer">
                <span class="route-pill" style="background:${esc(r.color)}">${esc(r.code)}</span>
                <div class="grow">
                  <div class="title-sm">${esc(alias || r.name)}</div>
                  <div class="body-sm">${alias ? `${esc(r.name)} · ` : ""}${r.distanceKm.toFixed(1)} km · Tap to view on map</div>
                </div>
              </div>
              <button class="outline-btn rename-saved-route" data-route-id="${esc(r.id)}" type="button" style="width:auto;min-height:36px;padding:0 10px" title="Rename">✎</button>
              <button class="outline-btn toggle-save-route" data-route-id="${esc(r.id)}" type="button" style="width:auto;min-height:36px;padding:0 12px">★</button>
            </div>
          `;
        }).join("");
    } else if (state.savedSubTab === 2) {
      body = state.savedTrips.length === 0
        ? `<div class="moryon-card pad-14 stack-8" style="text-align:center;padding:28px 18px"><div class="title-md">No saved trips yet</div><p class="body-sm">Plan a trip on the Map tab and tap Save trip to keep it here.</p></div>`
        : state.savedTrips.map((t) => `
          <div class="moryon-card pad-14 row-between" style="gap:8px">
            <div class="grow open-saved-trip" data-trip-id="${esc(t.id)}" style="cursor:pointer">
              <div class="title-sm">${esc(t.title)}</div>
              <div class="body-sm">${Math.round(t.totalMinutes)} min · ${t.observedFare ? formatPeso(t.observedFare) : "Ask driver"}</div>
            </div>
            <button class="outline-btn rename-saved-trip" data-trip-id="${esc(t.id)}" type="button" style="width:auto;min-height:36px;padding:0 10px" title="Rename">✎</button>
            <button class="outline-btn danger del-saved-trip" data-trip-id="${esc(t.id)}" type="button" style="width:auto;min-height:36px;padding:0 12px">Remove</button>
          </div>
        `).join("");
    } else {
      const recEnabled = state.prefs.recordRecentDestinations !== false;
      const recents = state.recentDestinations || [];
      body = `
        <div class="moryon-card pad-14 stack-8">
          <div class="row-between">
            <div class="grow">
              <div class="title-sm">Record recent destinations</div>
              <div class="body-sm">Private to this device. Logs planned destinations only — never passive GPS.</div>
            </div>
            <button id="savedRecordRecentsSwitch" class="switch ${recEnabled ? "on" : ""}" type="button" aria-label="Record recent destinations"></button>
          </div>
          ${recents.length ? `<div style="text-align:right"><button class="outline-btn danger" id="clearAllRecentsBtn" type="button" style="width:auto;min-height:34px;padding:0 12px">Clear all history</button></div>` : ""}
        </div>
        ${recents.length === 0
          ? `<div class="moryon-card pad-14 stack-8" style="text-align:center;padding:24px 18px"><div class="title-md">No recent destinations</div><p class="body-sm">${recEnabled ? "Destinations you plan on the Map appear here for one-tap repeat planning." : "Recent destination history is currently paused."}</p></div>`
          : recents.map((d) => `
            <div class="moryon-card pad-14 row-between" style="gap:8px">
              <div class="grow open-recent-dest" data-recent-id="${esc(d.id)}" style="cursor:pointer">
                <div class="title-sm">${esc(d.name)}</div>
                <div class="body-sm">${esc(d.municipality || "Marinduque")} · ${d.searchCount > 1 ? `${d.searchCount} trips planned` : "Tap to plan again"}</div>
              </div>
              <button class="outline-btn danger del-recent-dest" data-recent-id="${esc(d.id)}" type="button" style="width:auto;min-height:34px;padding:0 10px">✕</button>
            </div>
          `).join("")}
      `;
    }

    return `
      <header class="tab-header" style="padding:0">
        <div class="row-between" style="padding:14px 16px">
          <div>
            <h1>Saved</h1>
            <p class="body-sm">Places, routes, trips &amp; recent destinations</p>
          </div>
          ${state.savedSubTab === 0 ? `<button class="filter-chip active" id="openAddPlaceBtn" type="button">+ Add place</button>` : ""}
        </div>
        <div class="subtabs">
          <button class="subtab ${state.savedSubTab === 0 ? "active" : ""}" data-saved-tab="0" type="button">Places (${state.savedPlaces.length})</button>
          <button class="subtab ${state.savedSubTab === 1 ? "active" : ""}" data-saved-tab="1" type="button">Routes (${savedRoutes.length})</button>
          <button class="subtab ${state.savedSubTab === 2 ? "active" : ""}" data-saved-tab="2" type="button">Trips (${state.savedTrips.length})</button>
          <button class="subtab ${state.savedSubTab === 3 ? "active" : ""}" data-saved-tab="3" type="button">Recent (${(state.recentDestinations || []).length})</button>
        </div>
      </header>
      <div class="scroll-body">${body}</div>
    `;
  }

  // 5. MORE TAB (exact match to MoreScreen.kt)
  function renderMoreScreen() {
    const d = state.driverProfile;
    const p = state.prefs;
    const pillGroup = (label, prefKey, opts) => `
      <div class="stack-8">
        <div class="label-xs">${label}</div>
        <div class="pref-pill-group">
          ${opts.map(([k, title]) => `<button class="pref-pill ${p[prefKey] === k ? "active" : ""}" data-pref-key="${prefKey}" data-pref-val="${k}" type="button">${title}</button>`).join("")}
        </div>
      </div>
    `;

    return `
      <header class="tab-header stack-12">
        <h1>More</h1>
        <div style="border-radius:16px;background:var(--surface-2);border:1px solid var(--line);padding:14px">
          <div class="row">
            <div style="width:48px;height:48px;border-radius:50%;background:var(--primary);color:var(--on-primary);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.15rem;flex-shrink:0">
              ${d ? esc(d.driverName.slice(0, 1).toUpperCase()) : "M"}
            </div>
            <div class="grow">
              <div class="title-md">${d ? esc(d.driverName) : "Marinduque Commuter"}</div>
              <div class="body-sm">${d ? `Registered ${modeLabel(d.vehicleType)} Operator · #${esc(d.bodyNumber)}` : "Commuter read-only fare mode"}</div>
              <div style="margin-top:4px"><span class="mode-badge tricycle">● MoryonGo Marinduque</span></div>
            </div>
          </div>
        </div>
      </header>

      <div class="scroll-body">
        <div class="moryon-card pad-14 stack-12">
          <div class="title-md">Preferences</div>
          ${pillGroup("THEME", "themeMode", [["system", "System"], ["light", "Light"], ["dark", "Dark"]])}
          ${pillGroup("LANGUAGE", "language", [["en", "English"], ["fil", "Filipino"]])}
          ${pillGroup("FARE TYPE", "fareType", [["regular", "Regular"], ["discounted", "Student / Senior / PWD"]])}
          <div class="h-divider"></div>
          <div class="label-xs">COMFORT &amp; READING</div>
          ${pillGroup("TEXT SIZE", "textSize", [["normal", "Normal"], ["large", "Large"], ["xlarge", "Extra large"]])}
          <div class="row-between">
            <span style="font-size:0.9rem">High contrast</span>
            <button id="highContrastSwitch" class="switch ${p.highContrast ? "on" : ""}" type="button" aria-label="High contrast"></button>
          </div>
          <div class="h-divider"></div>
          <div class="label-xs">COMMUTER NAVIGATION &amp; GPS</div>
          ${pillGroup("PREFERRED MODE", "preferredMode", [["all", "All"], ["jeepney", "Jeepney"], ["tricycle", "Tricycle"], ["ferry", "Ferry"]])}
          ${pillGroup("ROUTE PRIORITY", "routePreference", [["fastest", "Fastest"], ["cheapest", "Lowest Fare"], ["fewer_transfers", "Direct"], ["least_walking", "Less Walk"]])}
          ${pillGroup("MAX WALKING DISTANCE", "maxWalkKm", [["0.8", "0.8 km"], ["1.5", "1.5 km"], ["2.8", "2.8 km"]])}
          <div class="stack-8">
            <div class="label-xs">FAVORITE MUNICIPALITIES</div>
            <div class="chip-wrap">
              ${MUNI_CENTERS.map(([m]) => {
                const active = (p.favoriteMunicipalities || []).includes(m);
                return `<button class="filter-chip ${active ? "active" : ""}" data-fav-muni="${esc(m)}" type="button">${esc(m)}</button>`;
              }).join("")}
            </div>
          </div>
          ${pillGroup("GPS BATTERY PROFILE", "gpsBatteryProfile", [["high_accuracy", "High"], ["balanced", "Balanced"], ["battery_saver", "Saver"]])}
          <div class="row-between">
            <div>
              <div style="font-size:0.9rem">Record recent destinations</div>
              <div class="label-xs" style="color:var(--ink-soft)">Planned trips only — never passive GPS</div>
            </div>
            <button id="moreRecordRecentsSwitch" class="switch ${p.recordRecentDestinations !== false ? "on" : ""}" type="button" aria-label="Record recent destinations"></button>
          </div>
        </div>

        <div class="moryon-card clickable pad-14" id="moreLiveDashboardCard" style="border:1.5px solid rgba(13,148,136,0.5)">
          <div class="row">
            <div style="width:44px;height:44px;border-radius:50%;background:rgba(13,148,136,0.14);color:#0d9488;display:flex;align-items:center;justify-content:center;font-size:1.25rem;flex-shrink:0">📡</div>
            <div class="grow">
              <div class="row" style="gap:6px">
                <span class="title-md">Live Transport Dashboard</span>
                <span class="status-pill ${state.liveMeter.status === "tracking" ? "active" : "draft"}">${state.liveMeter.status === "tracking" ? "LIVE" : "READY"}</span>
              </div>
              <div class="body-sm">Desktop &amp; mobile GPS monitor, trip history, routes &amp; terminals database</div>
            </div>
            <span style="color:#0d9488;font-size:1.2rem">›</span>
          </div>
        </div>

        ${(() => {
          const downloadedCount = OFFLINE_REGIONS_DEF.filter((r) => state.offlineRegionState[r.id]?.status === "downloaded").length;
          const totalBytes = Object.values(state.offlineRegionState || {}).reduce((acc, x) => acc + (x?.bytes || 0), 0);
          return `
            <div class="moryon-card clickable pad-14" id="moreOfflineMapsCard" style="border:1.5px solid rgba(47,111,78,0.5)">
              <div class="row">
                <div style="width:44px;height:44px;border-radius:50%;background:var(--leaf-soft);color:var(--leaf);display:flex;align-items:center;justify-content:center;font-size:1.25rem;flex-shrink:0">${state.isOffline ? "📴" : "🗺️"}</div>
                <div class="grow">
                  <div class="row" style="gap:6px">
                    <span class="title-md">Offline Maps &amp; Sync</span>
                    <span class="status-pill ${state.isOffline ? "stale" : "verified"}">${state.isOffline ? "OFFLINE" : "ONLINE"}</span>
                  </div>
                  <div class="body-sm">${downloadedCount}/${OFFLINE_REGIONS_DEF.length} regions cached · ${(totalBytes / (1024 * 1024)).toFixed(1)} MB · Marinduque directory</div>
                </div>
                <span style="color:var(--leaf);font-size:1.2rem">›</span>
              </div>
            </div>
          `;
        })()}

        <div class="moryon-card clickable pad-14" id="moreDriverPortalCard" style="border:1.5px solid rgba(179,18,44,0.45)">
          <div class="row">
            <div style="width:44px;height:44px;border-radius:50%;background:${d ? "var(--leaf-soft)" : "rgba(179,18,44,0.12)"};color:${d ? "var(--leaf)" : "var(--primary)"};display:flex;align-items:center;justify-content:center;font-size:1.25rem;flex-shrink:0">🪪</div>
            <div class="grow">
              <div class="row">
                <span class="title-md">Driver Portal</span>
                ${d ? `<span class="mode-badge ${d.vehicleType}">${modeLabel(d.vehicleType)}</span>` : ""}
              </div>
              <div class="body-sm">${d ? `Active #${esc(d.bodyNumber)} · ${esc(d.municipality)} · Publish & manage official fares` : "Jeepney, Tricycle & Ferry operators — register to publish official fares"}</div>
            </div>
            <span style="color:var(--primary);font-size:1.2rem">›</span>
          </div>
        </div>

        <div class="moryon-card" style="overflow:hidden">
          <button class="more-row" data-open-sub="fare_guide" type="button">
            <span class="more-row-icon">💳</span>
            <div class="grow"><div class="title-sm">Fare guide</div><div class="body-sm">Jeepney, Tricycle &amp; Ferry official fares (read-only for commuters)</div></div>
            <span style="color:var(--ink-soft)">›</span>
          </button>
          <div class="h-divider"></div>
          <button class="more-row" data-open-sub="sani" type="button">
            <span class="more-row-icon">🤖</span>
            <div class="grow"><div class="title-sm">SANI assistant</div><div class="body-sm">Ask Jeepney &amp; Tricycle directions and fares in English or Filipino</div></div>
            <span style="color:var(--ink-soft)">›</span>
          </button>
          <div class="h-divider"></div>
          <button class="more-row" data-open-sub="report_ride" type="button">
            <span class="more-row-icon">⚠️</span>
            <div class="grow"><div class="title-sm">Report a ride</div><div class="body-sm">Overcharging, harassment, or reckless Jeepney/Tricycle driving</div></div>
            <span style="color:var(--ink-soft)">›</span>
          </button>
          <div class="h-divider"></div>
          <button class="more-row" data-open-sub="report_issue" type="button">
            <span class="more-row-icon">🗺️</span>
            <div class="grow"><div class="title-sm">Report a route issue</div><div class="body-sm">Missing Jeepney route, wrong stop, or app issue</div></div>
            <span style="color:var(--ink-soft)">›</span>
          </button>
        </div>

        <div class="moryon-card" style="overflow:hidden">
          <button class="more-row" data-open-info="about" type="button"><span class="more-row-icon">ℹ️</span><div class="grow"><div class="title-sm">About MoryonGo</div></div><span style="color:var(--ink-soft)">›</span></button>
          <div class="h-divider"></div>
          <button class="more-row" data-open-info="guidelines" type="button"><span class="more-row-icon">💬</span><div class="grow"><div class="title-sm">Community guidelines</div></div><span style="color:var(--ink-soft)">›</span></button>
          <div class="h-divider"></div>
          <button class="more-row" data-open-info="privacy" type="button"><span class="more-row-icon">🛡️</span><div class="grow"><div class="title-sm">Privacy &amp; Terms</div></div><span style="color:var(--ink-soft)">›</span></button>
          <div class="h-divider"></div>
          <button class="more-row" data-open-info="support" type="button"><span class="more-row-icon">❓</span><div class="grow"><div class="title-sm">Support &amp; Contact</div></div><span style="color:var(--ink-soft)">›</span></button>
        </div>

        <p class="body-sm" style="text-align:center;padding:8px 0">MoryonGo Version 1.1.0 · Built for Marinduque commuters<br/>Barangay &amp; road data © OpenStreetMap contributors</p>
      </div>
    `;
  }

  // SUBSCREEN A: FARE GUIDE (STRICTLY READ-ONLY FOR COMMUTERS)
  function renderFareGuideSub() {
    const total = state.allBarangays.length;
    const q = state.fareGuideSearch.trim().toLowerCase();
    const filteredMunis = state.municipalities
      .filter((m) => state.fareGuideMuni === "All" || m.name === state.fareGuideMuni)
      .map((m) => ({
        ...m,
        barangays: q ? m.barangays.filter((b) => b.name.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) : m.barangays
      }))
      .filter((m) => m.barangays.length > 0);
    const publishedCount = state.allBarangays.filter((b) => !!latestDriverFare(b.id, state.fareGuideMode)).length;

    let listHtml = "";
    if (state.fareGuideTab === "barangays") {
      listHtml = `
        <div class="moryon-card pad-14 stack-10">
          <input id="fgSearchInput" class="field-input" type="search" placeholder="Search any barangay or municipality…" value="${esc(state.fareGuideSearch)}" />
          <div class="chip-scroll">
            <button class="filter-chip ${state.fareGuideMuni === "All" ? "active" : ""}" data-fg-muni="All" type="button">All (${total})</button>
            ${state.municipalities.map((m) => `<button class="filter-chip ${state.fareGuideMuni === m.name ? "active" : ""}" data-fg-muni="${esc(m.name)}" type="button">${esc(m.name)} (${m.barangays.length})</button>`).join("")}
          </div>
          <div style="border-radius:10px;background:var(--surface-2);padding:8px 10px" class="body-sm">
            ${publishedCount === 0
              ? `0 of ${total} barangays have a driver-published fare for this mode yet. No estimated or fake fares are shown — please ask your Jeepney or Tricycle driver before boarding.`
              : `${publishedCount} of ${total} barangays have driver-published fares. Unlisted barangays show "Ask driver" — zero fake prices.`}
          </div>
        </div>
        ${filteredMunis.length === 0
          ? `<div class="moryon-card pad-14" style="text-align:center;padding:24px"><div class="title-md">No matching barangay</div><p class="body-sm">Try clearing your search or selecting All municipalities.</p></div>`
          : filteredMunis.map((m) => `
              <div class="muni-hdr">
                <span class="muni-dot" style="background:${esc(m.accentHex)}"></span>
                <span class="title-md grow">${esc(m.name)}</span>
                <span class="mode-badge" style="background:${esc(m.accentHex)}22;color:${esc(m.accentHex)}">${m.barangays.length} barangays</span>
              </div>
              ${m.barangays.map((b) => {
                const rep = latestDriverFare(b.id, state.fareGuideMode);
                const amt = rep ? applyFareType(rep.fareRegular, state.prefs.fareType) : null;
                return `
                  <div class="brgy-row">
                    <div class="grow">
                      <div class="row">
                        <span class="title-sm">Brgy. ${esc(b.name)}</span>
                        ${rep ? `<span class="mode-badge ${rep.vehicleType}">${modeLabel(rep.vehicleType)}</span>` : ""}
                      </div>
                      <div class="body-sm">${rep ? `${esc(b.municipality)} · Operator ${esc(rep.authorName)} (#${esc(rep.driverBodyNumber)})${rep.note ? ` · ${esc(rep.note)}` : ""}` : `${esc(b.municipality)} · Awaiting driver fare`}</div>
                    </div>
                    ${amt
                      ? `<div style="text-align:right"><strong style="color:var(--primary)">${formatPeso(amt)}</strong><div class="label-xs" style="color:var(--leaf)">${state.prefs.fareType === "discounted" ? "20% off" : "Driver rate"}</div></div>`
                      : `<span class="ask-chip">Ask driver</span>`}
                  </div>
                `;
              }).join("")}
            `).join("")}
      `;
    } else {
      listHtml = getAllMergedRoutes().map((r) => {
        const rep = latestDriverFare(r.id, state.fareGuideMode);
        const amt = rep ? applyFareType(rep.fareRegular, state.prefs.fareType) : null;
        return `
          <div class="moryon-card pad-14 row-between">
            <div class="grow">
              <div class="row">
                <span class="route-pill" style="background:${esc(r.color || "#B3122C")}">${esc(r.code || "MRQ")}</span>
                ${rep ? `<span class="mode-badge ${rep.vehicleType}">${modeLabel(rep.vehicleType)}</span>` : `<span class="mode-badge ${r.mode}">${modeLabel(r.mode)}</span>`}
              </div>
              <div class="title-sm" style="margin-top:4px">${esc(r.name)}</div>
              <div class="body-sm">${rep ? `Operator ${esc(rep.authorName)} · #${esc(rep.driverBodyNumber)}${rep.note ? ` · ${esc(rep.note)}` : ""}` : "Confirm official fare directly with the operator."}</div>
            </div>
            ${amt
              ? `<div style="text-align:right"><strong style="color:var(--primary)">${formatPeso(amt)}</strong><div class="label-xs" style="color:var(--leaf)">${state.prefs.fareType === "discounted" ? "20% off" : "Driver rate"}</div></div>`
              : `<span class="ask-chip">Ask driver</span>`}
          </div>
        `;
      }).join("");
    }

    return `
      ${renderSubHeader("Fare guide", `Jeepney, Tricycle & Ferry · 6 municipalities · ${total} barangays`)}
      <div class="scroll-body">
        <div class="moryon-card pad-14 stack-10">
          <div class="label-xs" style="color:var(--leaf)">✓ DRIVER-PUBLISHED FARES ONLY · READ-ONLY FOR COMMUTERS</div>
          <div class="chip-wrap">
            <button class="filter-chip ${state.prefs.fareType === "regular" ? "active" : ""}" data-fg-cat="regular" type="button">Regular</button>
            <button class="filter-chip ${state.prefs.fareType === "discounted" ? "active" : ""}" data-fg-cat="discounted" type="button">Student / Senior / PWD (20%)</button>
          </div>
          <div class="chip-wrap">
            <button class="filter-chip secondary ${state.fareGuideMode === "all" ? "active" : ""}" data-fg-mode="all" type="button">All Modes</button>
            <button class="filter-chip secondary ${state.fareGuideMode === "jeepney" ? "active" : ""}" data-fg-mode="jeepney" type="button">Jeepney</button>
            <button class="filter-chip secondary ${state.fareGuideMode === "tricycle" ? "active" : ""}" data-fg-mode="tricycle" type="button">Tricycle</button>
            <button class="filter-chip secondary ${state.fareGuideMode === "ferry" ? "active" : ""}" data-fg-mode="ferry" type="button">Ferry</button>
          </div>
          <div class="h-divider"></div>
          <div class="chip-wrap">
            <button class="filter-chip ${state.fareGuideTab === "barangays" ? "active" : ""}" data-fg-tab="barangays" type="button">Barangays (${total})</button>
            <button class="filter-chip ${state.fareGuideTab === "routes" ? "active" : ""}" data-fg-tab="routes" type="button">Routes (${getAllMergedRoutes().length})</button>
          </div>
        </div>

        <div class="moryon-card clickable pad-14" id="fgOpenDriverBtn" style="border-color:rgba(179,18,44,0.38)">
          <div class="row">
            <div style="width:38px;height:38px;border-radius:50%;background:rgba(179,18,44,0.12);color:var(--primary);display:flex;align-items:center;justify-content:center;flex-shrink:0">🪪</div>
            <div class="grow">
              <div class="title-sm">${state.driverProfile ? "Manage your published fares in Driver Portal" : "Are you a Jeepney, Tricycle, or Ferry operator?"}</div>
              <div class="body-sm">Commuters cannot edit or save fares. Only registered Marinduque Jeepney, Tricycle &amp; Ferry operators can publish official fares.</div>
            </div>
            <span style="color:var(--primary)">›</span>
          </div>
        </div>

        ${listHtml}

        <div class="moryon-card pad-14 stack-10">
          <div class="title-md">Passenger discount rights</div>
          <p class="body-sm">Students, senior citizens, and persons with disabilities are entitled to a 20% statutory discount on Jeepney and Tricycle fares under Philippine law upon presenting a valid ID.</p>
          <button class="outline-btn" data-open-sub="report_ride" type="button">Charged unfairly? Report a ride</button>
        </div>
      </div>
    `;
  }

  // SUBSCREEN B: DRIVER PORTAL (Jeepney, Tricycle & Ferry Operators Only)
  function renderDriverPortalSub() {
    const d = state.driverProfile;
    if (!d || state.editingDriver) {
      const vt = state._draftVehicle || d?.vehicleType || "jeepney";
      const muni = d?.municipality || "Boac";
      return `
        ${renderSubHeader("Driver Portal", "Jeepney, Tricycle & Ferry official fare publishing")}
        <div class="scroll-body">
          <div class="moryon-card pad-14 stack-12">
            <div>
              <div class="title-md">${d ? "Update Operator Vehicle Profile" : "Register as a Marinduque Operator"}</div>
              <p class="body-sm">Strictly for Jeepney, Tricycle &amp; Ferry operators only. Registered operators unlock official fare publishing.</p>
            </div>
            <form id="driverRegForm" class="stack-10">
              <div class="label-xs">SELECT TRANSPORT MODE (JEEPNEY, TRICYCLE OR FERRY)</div>
              <div class="vehicle-grid three-col">
                <button class="vehicle-tile ${vt === "jeepney" ? "selected" : ""}" data-vtype="jeepney" type="button">
                  <div class="title-sm">Jeepney</div>
                  <div class="body-sm">Town routes</div>
                </button>
                <button class="vehicle-tile ${vt === "tricycle" ? "selected" : ""}" data-vtype="tricycle" type="button">
                  <div class="title-sm">Tricycle</div>
                  <div class="body-sm">TODA service</div>
                </button>
                <button class="vehicle-tile ${vt === "ferry" ? "selected" : ""}" data-vtype="ferry" type="button">
                  <div class="title-sm">Ferry</div>
                  <div class="body-sm">Port crossings</div>
                </button>
              </div>
              <input type="hidden" id="drvVehicleType" value="${vt}" />
              <input id="drvName" class="field-input" required placeholder="Operator / Driver name *" value="${esc(d?.driverName || "")}" />
              <div class="row">
                <input id="drvBody" class="field-input" required placeholder="${vt === "tricycle" ? "TODA / Body # *" : vt === "ferry" ? "Vessel / Ferry # *" : "Jeepney Body # *"}" value="${esc(d?.bodyNumber || "")}" />
                <input id="drvPlate" class="field-input" placeholder="Plate / Registry #" value="${esc(d?.plateNumber || "")}" />
              </div>
              <div class="label-xs">OPERATING MUNICIPALITY</div>
              <select id="drvMuni" class="field-select">
                ${["Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos"].map((m) => `<option value="${m}" ${m === muni ? "selected" : ""}>${m}</option>`).join("")}
              </select>
              <input id="drvRoute" class="field-input" required placeholder="${vt === "tricycle" ? "TODA Association / Terminal *" : vt === "ferry" ? "Primary Port / Ferry Route *" : "Primary Jeepney Route *"}" value="${esc(d?.routeOrToda || "")}" />
              <button class="crimson-btn" type="submit">${d ? "Save operator profile" : `Register as ${modeLabel(vt)} Operator`}</button>
              ${d ? `<button class="outline-btn" id="cancelDrvEdit" type="button">Cancel</button>` : ""}
            </form>
          </div>
        </div>
      `;
    }

    return `
      ${renderSubHeader("Driver Portal", "Jeepney, Tricycle & Ferry official fare publishing")}
      <div class="scroll-body">
        <div class="moryon-card pad-14 stack-10">
          <div class="row">
            <div style="width:46px;height:46px;border-radius:50%;background:var(--leaf-soft);color:var(--leaf);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:1.3rem">${d.vehicleType === "tricycle" ? "🛺" : d.vehicleType === "ferry" ? "⛴️" : "🚐"}</div>
            <div class="grow">
              <div class="row">
                <span class="label-xs" style="color:var(--leaf)">✓ ACTIVE OPERATOR</span>
                <span class="mode-badge ${d.vehicleType}">${modeLabel(d.vehicleType)}</span>
              </div>
              <div class="title-md">${esc(d.driverName)}</div>
              <div class="body-sm">Body / Vessel #${esc(d.bodyNumber)}${d.plateNumber ? ` · Reg ${esc(d.plateNumber)}` : ""}</div>
            </div>
          </div>
          <div style="border-radius:12px;background:var(--surface-2);padding:9px 12px">
            <div class="label-xs" style="color:var(--primary)">${esc(d.municipality)}, MARINDUQUE</div>
            <div class="body-sm" style="color:var(--ink)">${esc(d.routeOrToda)}</div>
          </div>
          <div class="row">
            <button class="outline-btn" id="editDrvBtn" type="button">Edit vehicle</button>
            <button class="outline-btn danger" id="leaveDrvBtn" type="button">Leave driver mode</button>
          </div>
        </div>

        <div class="moryon-card pad-14 stack-10">
          <div class="title-md">Publish official fare</div>
          <p class="body-sm">Commuters can only read fares. Publish real regular fares for any of Marinduque's 218 barangays or transit routes — 20% Student/Senior/PWD discounts are calculated automatically.</p>
          <button class="crimson-btn" id="openPubBrgyModal" type="button">Publish Barangay Fare (218 Barangays)</button>
          <button class="outline-btn" id="openPubRouteModal" type="button">Publish Route Fare (${getAllMergedRoutes().length} Routes)</button>
        </div>

        <div class="row-between" style="padding:0 4px">
          <div class="title-md">My published fares (${state.fareReports.length})</div>
          <span class="label-xs" style="color:var(--leaf)">Live in Fare Guide</span>
        </div>

        ${state.fareReports.length === 0
          ? `<div class="moryon-card pad-14" style="text-align:center;padding:22px"><div class="title-sm">No fares published yet</div><p class="body-sm">Use the buttons above to publish official Jeepney, Tricycle, or Ferry fares.</p></div>`
          : state.fareReports.map((rep) => {
              const disc = applyFareType(rep.fareRegular, "discounted");
              return `
                <div class="moryon-card pad-14 row-between">
                  <div class="grow">
                    <div class="row">
                      <span class="mode-badge ${rep.vehicleType}">${modeLabel(rep.vehicleType)}</span>
                      <span class="label-xs" style="color:var(--primary)">${esc(rep.routeCode)}</span>
                    </div>
                    <div class="title-sm" style="margin-top:3px">${esc(rep.routeName)}</div>
                    ${rep.note ? `<div class="body-sm">${esc(rep.note)}</div>` : ""}
                    <div class="body-sm" style="color:var(--leaf)">Regular ${formatPeso(rep.fareRegular)} · 20% off ${formatPeso(disc)}</div>
                  </div>
                  <button class="outline-btn danger del-fare-btn" data-fare-id="${esc(rep.id)}" type="button" style="width:auto;min-height:40px;padding:0 12px">🗑️</button>
                </div>
              `;
            }).join("")}
      </div>
    `;
  }

  // Embedded Real-Time Live Monitoring Map inside Desktop & Mobile Dashboard
  function drawDashboardLiveMap() {
    const canvas = document.getElementById("dashLiveMapCanvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || canvas.clientWidth || 480));
    const h = Math.max(180, Math.round(rect.height || canvas.clientHeight || 220));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = state.prefs.theme === "dark";
    ctx.fillStyle = isDark ? "#0D1A26" : "#DCEEF5";
    ctx.fillRect(0, 0, w, h);

    // Project Marinduque island bounds cleanly into dashboard canvas
    const minLat = 13.16, maxLat = 13.58, minLng = 121.74, maxLng = 122.19;
    const padX = 24, padY = 18;
    const toXY = (lng, lat) => [
      padX + ((lng - minLng) / (maxLng - minLng)) * (w - padX * 2),
      padY + ((maxLat - lat) / (maxLat - minLat)) * (h - padY * 2)
    ];

    // Draw Marinduque island + Maniwaya silhouette
    const drawMiniPoly = (ring) => {
      if (!ring || ring.length < 3) return;
      ctx.save();
      ctx.beginPath();
      ring.forEach(([lo, la], i) => {
        const [x, y] = toXY(lo, la);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = isDark ? "#1C2E24" : "#F3EFE1";
      ctx.fill();
      ctx.strokeStyle = isDark ? "#335444" : "#9E957F";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };
    drawMiniPoly(MARINDUQUE_COASTLINE);
    drawMiniPoly(MANIWAYA_ISLAND);

    // Draw Marinduque jeepney highway routes softly for geographic orientation
    for (const r of state.routes || []) {
      if (!r.geometry || r.geometry.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      r.geometry.forEach(([lo, la], i) => {
        const [x, y] = toXY(lo, la);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = (r.color || "#B3122C") + "66";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Draw 6 municipality labels
    ctx.save();
    ctx.font = "700 10px -apple-system, sans-serif";
    ctx.textAlign = "center";
    for (const [mName, mLat, mLng] of MUNI_CENTERS) {
      const [mx, my] = toXY(mLng, mLat);
      ctx.fillStyle = isDark ? "rgba(230,235,240,0.65)" : "rgba(48,38,29,0.68)";
      ctx.fillText(mName, mx, my + 3);
    }
    ctx.restore();

    // Draw active trail if current session is recording
    if (state.liveMeter.points.length >= 2) {
      ctx.save();
      ctx.beginPath();
      state.liveMeter.points.forEach((p, idx) => {
        const [tx, ty] = toXY(p.lng, p.lat);
        if (idx === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.strokeStyle = "#0D9488";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    // Draw deduplicated live sessions authorized for current role
    const nowMs = Date.now();
    const sessions = getLiveSessionsForMonitor();
    for (const s of sessions) {
      const st = deriveLiveSessionState(s, nowMs);
      const [sx, sy] = toXY(s.longitude, s.latitude);
      const isSel = state.dashSelectedSessionId === s.sessionId;
      const col = st === "active" ? "#0D9488" : (st === "paused" ? "#D97706" : (st === "ended" ? "#475569" : "#6B7280"));
      ctx.save();
      if (isSel) {
        ctx.beginPath();
        ctx.arc(sx, sy, 14, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(179,18,44,0.22)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(sx, sy, isSel ? 7.5 : 6, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = "700 10px -apple-system, sans-serif";
      ctx.fillStyle = isDark ? "#F7ECDB" : "#1D1611";
      ctx.textAlign = "left";
      ctx.fillText(s.displayName.slice(0, 18), sx + 9, sy + 3.5);
      ctx.restore();
    }
  }

  // SUBSCREEN B2: LIVE GPS TRACKING & REAL-TIME JOURNEY MONITORING DASHBOARD (Desktop + Mobile)
  function renderLiveDashboardSub() {
    const mergedRoutes = getAllMergedRoutes();
    const terminals = getAllTerminalsAndPorts();
    const lm = state.liveMeter;
    const nowMs = Date.now();
    const isMonitor = state.monitorRole === "authorized_monitor";
    const allLiveSessions = getLiveSessionsForMonitor();
    const q = state.dashSearch.trim().toLowerCase();

    const filteredLiveSessions = allLiveSessions.filter((s) => {
      const st = deriveLiveSessionState(s, nowMs);
      if (state.dashLiveStatusFilter !== "all" && st !== state.dashLiveStatusFilter) return false;
      if (state.dashModeFilter !== "all" && s.vehicleType !== state.dashModeFilter) return false;
      if (state.dashMuniFilter !== "All" && (s.municipality || "Boac") !== state.dashMuniFilter) return false;
      if (q && !(s.displayName || "").toLowerCase().includes(q)
        && !(s.originName || "").toLowerCase().includes(q)
        && !(s.destinationName || "").toLowerCase().includes(q)
        && !(s.municipality || "").toLowerCase().includes(q)) return false;
      return true;
    });

    const activeLiveCount = allLiveSessions.filter((s) => deriveLiveSessionState(s, nowMs) === "active").length;
    const selectedSession = filteredLiveSessions.find((s) => s.sessionId === state.dashSelectedSessionId)
      || allLiveSessions.find((s) => s.sessionId === state.dashSelectedSessionId)
      || filteredLiveSessions[0]
      || null;

    const filteredRoutes = mergedRoutes.filter((r) => {
      if (state.dashModeFilter !== "all" && r.mode !== state.dashModeFilter) return false;
      if (state.dashMuniFilter !== "All" && (r.municipality || "Boac") !== state.dashMuniFilter) return false;
      if (state.dashStatusFilter !== "all" && (r.verificationStatus || "verified") !== state.dashStatusFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !(r.code || "").toLowerCase().includes(q)) return false;
      return true;
    });
    const filteredTerminals = terminals.filter((t) => {
      if (state.dashModeFilter !== "all" && t.mode !== state.dashModeFilter) return false;
      if (state.dashMuniFilter !== "All" && t.municipality !== state.dashMuniFilter) return false;
      if (state.dashStatusFilter !== "all" && (t.verificationStatus || "verified") !== state.dashStatusFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !(t.municipality || "").toLowerCase().includes(q)) return false;
      return true;
    });
    const filteredTrips = state.recordedGpsTrips.filter((t) => {
      if (state.dashModeFilter !== "all" && t.mode !== state.dashModeFilter) return false;
      if (q && !(t.originLabel || "").toLowerCase().includes(q) && !(t.destinationLabel || "").toLowerCase().includes(q)) return false;
      return true;
    });
    const filteredHistory = (state.trackingHistory || []).filter((h) => {
      if (state.dashModeFilter !== "all" && h.vehicleType !== state.dashModeFilter) return false;
      if (state.dashMuniFilter !== "All" && (h.municipality || "Boac") !== state.dashMuniFilter) return false;
      if (q && !(h.originName || "").toLowerCase().includes(q) && !(h.destinationName || "").toLowerCase().includes(q)) return false;
      return true;
    });
    const expiredHistoryCount = (state.trackingHistory || []).filter((h) => h.retentionExpiresAtMs > 0 && nowMs > h.retentionExpiresAtMs).length;

    const formatDuration = (sec) => {
      const s = Math.max(0, Math.round(sec || 0));
      const mm = Math.floor(s / 60);
      const ss = s % 60;
      return `${mm}m ${ss}s`;
    };
    const audienceLabel = (aud) => aud === "community_live" ? "Community Live Map" : (aud === "authorized_monitors" ? "Authorized Monitors" : "Private Only");

    const roleAccessBannerHtml = `
      <div class="moryon-card pad-14 stack-8" style="border-color:rgba(13,148,136,0.35)">
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div>
            <div class="label-xs" style="color:#0d9488">ROLE-BASED LIVE MONITORING ACCESS</div>
            <div class="title-sm">${isMonitor ? "Authorized Monitor View" : "Commuter Privacy View"}</div>
            <div class="body-sm">${isMonitor
              ? "Authorized monitors can inspect consenting Authorized Monitor &amp; Community Live sessions. Private-only sessions stay restricted to their owner."
              : "You only see your own active tracking session and explicitly shared Community Live sessions. Switch role if authorized."}</div>
          </div>
          <div class="chip-wrap">
            <button class="filter-chip ${!isMonitor ? "active" : ""}" data-monitor-role="commuter" type="button">Commuter</button>
            <button class="filter-chip ${isMonitor ? "active" : ""}" data-monitor-role="authorized_monitor" type="button">Authorized Monitor</button>
          </div>
        </div>
        <div class="body-sm" style="background:var(--surface-2);border-radius:10px;padding:8px 10px">
          Browser PWA Limitation: Web browsers only collect live GPS while the tab is open and active. Background tracking when the screen is locked or browser is closed is restricted by browser OS policies — use the native MoryonGo Android app for foreground-service tracking.
        </div>
      </div>
    `;

    const liveMapCardHtml = `
      <div class="moryon-card pad-14 stack-10">
        <div class="row-between">
          <div>
            <div class="title-md">Live Monitoring Map</div>
            <div class="body-sm">Real consenting GPS coordinates across Marinduque · ${filteredLiveSessions.length} matching session${filteredLiveSessions.length === 1 ? "" : "s"}</div>
          </div>
          <button class="crimson-btn" id="dashStartMeterBtn" type="button" style="width:auto;min-height:36px;padding:0 12px">${lm.status === "idle" ? "Start Live Tracking" : "Open Full Map"}</button>
        </div>
        <div class="dash-live-map-wrap">
          <canvas id="dashLiveMapCanvas" class="dash-live-map-canvas"></canvas>
        </div>
        <div class="chip-scroll">
          ${[["all", "All Status"], ["active", "Active"], ["paused", "Paused"], ["ended", "Ended"], ["stale", "Stale"], ["disconnected", "Disconnected"]]
            .map(([k, lbl]) => `<button class="filter-chip ${state.dashLiveStatusFilter === k ? "active" : ""}" data-dash-live-status="${k}" type="button">${lbl}</button>`).join("")}
        </div>
      </div>
    `;

    const inspectorHtml = selectedSession ? (() => {
      const st = deriveLiveSessionState(selectedSession, nowMs);
      const elapsedSec = selectedSession.startedAtMs ? Math.max(0, Math.round(((st === "ended" ? selectedSession.lastUpdatedAtMs : nowMs) - selectedSession.startedAtMs) / 1000)) : 0;
      return `
        <div class="moryon-card pad-14 stack-10" style="border-color:rgba(13,148,136,0.45)">
          <div class="row-between">
            <div>
              <div class="label-xs" style="color:#0d9488">SESSION DETAILS INSPECTOR</div>
              <div class="title-md">${esc(selectedSession.displayName)}</div>
            </div>
            <span class="status-pill ${st === "active" ? "active" : (st === "paused" ? "stale" : "draft")}">${esc(st.toUpperCase())}</span>
          </div>
          <div class="dash-kv">
            <div><div class="label-xs">COORDINATES</div><div class="body-sm">${selectedSession.latitude.toFixed(5)}°N, ${selectedSession.longitude.toFixed(5)}°E</div></div>
            <div><div class="label-xs">SHARING SCOPE</div><div class="body-sm">${selectedSession.sharingEnabled ? esc(audienceLabel(selectedSession.allowedAudience)) : "Private Only (Sharing Off)"}</div></div>
            <div><div class="label-xs">START TIME</div><div class="body-sm">${selectedSession.startedAtMs ? new Date(selectedSession.startedAtMs).toLocaleTimeString() : "Unavailable"}</div></div>
            <div><div class="label-xs">LAST UPDATE</div><div class="body-sm">${selectedSession.lastUpdatedAtMs ? new Date(selectedSession.lastUpdatedAtMs).toLocaleTimeString() : "Unavailable"}</div></div>
            <div><div class="label-xs">ELAPSED DURATION</div><div class="body-sm">${formatDuration(elapsedSec)}</div></div>
            <div><div class="label-xs">DISTANCE</div><div class="body-sm">${Number(selectedSession.distanceKm || 0).toFixed(2)} km (${selectedSession.pointCount || 0} pts)</div></div>
            <div><div class="label-xs">ACCURACY</div><div class="body-sm">${typeof selectedSession.accuracy === "number" ? `±${Math.round(selectedSession.accuracy)} m` : "Unavailable"}</div></div>
            <div><div class="label-xs">SPEED / HEADING</div><div class="body-sm">${typeof selectedSession.speed === "number" ? `${Math.round(selectedSession.speed)} km/h` : "Unavailable"} · ${typeof selectedSession.heading === "number" ? `${Math.round(selectedSession.heading)}°` : "Unavailable"}</div></div>
            <div><div class="label-xs">ORIGIN → DESTINATION</div><div class="body-sm">${esc(selectedSession.originName || "GPS Origin")} → ${esc(selectedSession.destinationName || "In transit")}</div></div>
            <div><div class="label-xs">TRANSPORT / TOWN</div><div class="body-sm">${esc(modeLabel(selectedSession.vehicleType))} · ${esc(selectedSession.municipality || "Marinduque")}</div></div>
          </div>
          <button class="crimson-btn dash-zoom-session" data-zoom-session="${esc(selectedSession.sessionId)}" type="button" style="min-height:38px">Zoom to Session on Full Map</button>
        </div>
      `;
    })() : "";

    const vehiclesHtml = `
      ${liveMapCardHtml}
      <div class="moryon-card pad-14 stack-10">
        <div class="row-between">
          <div>
            <div class="title-md">Live Tracking Sessions (${filteredLiveSessions.length})</div>
            <div class="body-sm">Real device GPS fixes only · Zero fake or simulated markers</div>
          </div>
          <span class="label-xs" style="color:#0d9488">${lm.syncWritesCount} writes · ${lm.queuedOfflineUpdates} queued</span>
        </div>
        ${filteredLiveSessions.length === 0
          ? `<div style="border-radius:12px;background:var(--surface-2);padding:16px;text-align:center">
               <div class="title-sm">No matching live GPS tracking sessions</div>
               <p class="body-sm" style="margin-top:4px">Start Live Tracking on the Map tab with explicit consent to monitor real GPS sessions here.</p>
             </div>`
          : filteredLiveSessions.map((s) => {
              const st = deriveLiveSessionState(s, nowMs);
              const isSel = selectedSession && selectedSession.sessionId === s.sessionId;
              return `
                <div class="dash-session-row ${isSel ? "selected" : ""}" data-select-session="${esc(s.sessionId)}">
                  <div class="row-between">
                    <div class="row" style="gap:6px">
                      <span class="mode-badge ${s.vehicleType}">${modeLabel(s.vehicleType)}</span>
                      <span class="status-pill ${st === "active" ? "active" : (st === "paused" ? "stale" : "draft")}">${esc(st.toUpperCase())}</span>
                      <span class="label-xs">${s.sharingEnabled ? esc(audienceLabel(s.allowedAudience)) : "Private"}</span>
                    </div>
                    <button class="outline-btn dash-zoom-session" data-zoom-session="${esc(s.sessionId)}" type="button" style="width:auto;min-height:30px;padding:0 10px;font-size:0.75rem">Zoom</button>
                  </div>
                  <div class="title-sm" style="margin-top:4px">${esc(s.displayName)}</div>
                  <div class="body-sm">${esc(s.originName || "GPS Start")} → ${esc(s.destinationName || "In transit")} · ${Number(s.distanceKm || 0).toFixed(2)} km</div>
                  <div class="body-sm">${s.latitude.toFixed(5)}°N, ${s.longitude.toFixed(5)}°E · ${typeof s.accuracy === "number" ? `±${Math.round(s.accuracy)}m` : "Accuracy unavailable"} · ${typeof s.speed === "number" ? `${Math.round(s.speed)} km/h` : "Speed unavailable"}</div>
                </div>
              `;
            }).join("")}
      </div>
      ${inspectorHtml}
      <div class="moryon-card pad-14 stack-6">
        <div class="title-sm">Usage &amp; Sync Guardrails</div>
        <p class="body-sm">Adaptive GPS throttling adjusts automatically (3s moving / 12s stationary / 20s low-battery) with duplicate-coordinate suppression, offline buffering, and automatic 30-day history expiration to manage backend read/write quotas responsibly.</p>
      </div>
    `;

    const tripsHtml = `
      <div class="moryon-card pad-14 stack-10">
        <div class="row-between">
          <div>
            <div class="title-md">Secure Journey History (${filteredHistory.length})</div>
            <div class="body-sm">30-day automatic retention · Owner-only access &amp; deletion</div>
          </div>
          ${expiredHistoryCount > 0 ? `<button class="outline-btn" id="dashPurgeHistoryBtn" type="button" style="width:auto;min-height:34px;padding:0 10px">Purge Expired (${expiredHistoryCount})</button>` : ""}
        </div>
        ${filteredHistory.length === 0
          ? `<div class="body-sm">No completed journeys saved yet. End a Live Tracking session to store its journey summary and sampled path here.</div>`
          : filteredHistory.map((h) => `
              <div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px" class="stack-8">
                <div class="row-between">
                  <div class="row" style="gap:6px">
                    <span class="mode-badge ${h.vehicleType}">${modeLabel(h.vehicleType)}</span>
                    <span class="status-pill ${h.distanceReliable ? "verified" : "draft"}">${h.distanceReliable ? "Verified GPS" : "Unverified GPS"}</span>
                  </div>
                  <span class="body-sm">${Number(h.distanceKm || 0).toFixed(2)} km · ${formatDuration(h.durationSeconds)}</span>
                </div>
                <div class="title-sm">${esc(h.originName)} → ${esc(h.destinationName)}</div>
                <div class="body-sm">${new Date(h.endedAtMs || h.startedAtMs).toLocaleString()} · ${h.pointCount || 0} GPS pts · Expires ${h.retentionExpiresAtMs ? new Date(h.retentionExpiresAtMs).toLocaleDateString() : "in 30 days"}</div>
                <div class="row" style="gap:8px">
                  <button class="outline-btn dash-replay-history" data-hist-id="${esc(h.sessionId)}" type="button" style="min-height:36px" ${!(h.sampledPath && h.sampledPath.length >= 2) ? "disabled" : ""}>Replay Journey Trail</button>
                  <button class="outline-btn danger dash-del-history" data-hist-id="${esc(h.sessionId)}" type="button" style="width:auto;min-height:36px;padding:0 12px">🗑️</button>
                </div>
              </div>
            `).join("")}
      </div>

      <div class="moryon-card pad-14 stack-10">
        <div class="title-md">Recorded GPS Fare Meter Trips (${filteredTrips.length})</div>
        ${filteredTrips.length === 0
          ? `<div class="body-sm">No recorded GPS fare meter trips yet. Use the Live GPS Meter on the Map tab to record distance, fare, and GPS trails.</div>`
          : filteredTrips.map((tr) => `
              <div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px" class="stack-8">
                <div class="row-between">
                  <div class="row" style="gap:6px">
                    <span class="mode-badge ${tr.mode}">${modeLabel(tr.mode)}</span>
                    <strong style="color:#0d9488">${formatPeso(tr.farePhp)}</strong>
                  </div>
                  <span class="body-sm">${tr.distanceKm.toFixed(2)} km · ${tr.points.length} pts</span>
                </div>
                <div class="title-sm">${esc(tr.originLabel)} → ${esc(tr.destinationLabel)}</div>
                <div class="body-sm">${new Date(tr.endedAtMs || tr.startedAtMs).toLocaleString()}</div>
                <div class="row" style="gap:8px">
                  <button class="outline-btn dash-replay-trip" data-trip-id="${esc(tr.id)}" type="button" style="min-height:36px">View Trail on Map</button>
                  <button class="outline-btn danger dash-del-trip" data-trip-id="${esc(tr.id)}" type="button" style="width:auto;min-height:36px;padding:0 12px">🗑️</button>
                </div>
              </div>
            `).join("")}
      </div>
    `;

    const adminDbHtml = `
      <div class="moryon-card pad-14 stack-10">
        <div class="row-between">
          <div>
            <div class="title-md">Admin Transport Database</div>
            <div class="body-sm">Strict modes: Jeepney, Tricycle &amp; Ferry · Verification workflow enabled</div>
          </div>
          <div class="row" style="gap:6px">
            <button class="crimson-btn" id="dashAddRouteBtn" type="button" style="width:auto;min-height:36px;padding:0 12px">+ Route</button>
            <button class="outline-btn" id="dashAddTermBtn" type="button" style="width:auto;min-height:36px;padding:0 12px">+ Terminal</button>
          </div>
        </div>
        <div class="label-xs">ROUTES (${filteredRoutes.length})</div>
        ${filteredRoutes.map((r) => `
          <div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px" class="stack-8">
            <div class="row-between">
              <div class="row" style="gap:6px">
                <span class="route-pill" style="background:${esc(r.color || "#B3122C")}">${esc(r.code || "MRQ")}</span>
                <span class="mode-badge ${r.mode}">${modeLabel(r.mode)}</span>
                <span class="status-pill ${r.verificationStatus || "verified"}">${esc(statusLabel(r.verificationStatus || "verified"))}</span>
              </div>
              ${r.isCustomAdmin ? `<button class="outline-btn danger dash-del-route" data-route-id="${esc(r.id)}" type="button" style="width:auto;min-height:32px;padding:0 10px">🗑️</button>` : ""}
            </div>
            <div class="title-sm">${esc(r.name)}</div>
            <div class="body-sm">${esc(r.municipality || "Boac")} · ${Number(r.distanceKm || 0).toFixed(1)} km · ${r.scheduleNote ? esc(r.scheduleNote) : "Schedule not yet verified"}</div>
            ${r.isCustomAdmin ? `
              <div class="chip-scroll">
                ${VERIFICATION_STATUSES.map(([sk, sl]) => `<button class="filter-chip ${r.verificationStatus === sk ? "active" : ""}" data-route-status="${esc(r.id)}:${sk}" type="button" style="min-height:28px;font-size:0.7rem">${sl}</button>`).join("")}
              </div>
            ` : ""}
          </div>
        `).join("")}

        <div class="h-divider"></div>
        <div class="label-xs">TERMINALS &amp; PORTS (${filteredTerminals.length})</div>
        ${filteredTerminals.map((t) => `
          <div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px" class="row-between">
            <div class="grow">
              <div class="row" style="gap:6px">
                <span class="mode-badge ${t.mode}">${modeLabel(t.mode)}</span>
                <span class="status-pill ${t.verificationStatus || "verified"}">${esc(statusLabel(t.verificationStatus || "verified"))}</span>
              </div>
              <div class="title-sm" style="margin-top:3px">${esc(t.name)}</div>
              <div class="body-sm">${esc(t.municipality)} · ${t.operatingHours ? esc(t.operatingHours) : "Schedule not yet verified"}</div>
            </div>
            ${t.isCustomAdmin ? `<button class="outline-btn danger dash-del-term" data-term-id="${esc(t.id)}" type="button" style="width:auto;min-height:32px;padding:0 10px">🗑️</button>` : ""}
          </div>
        `).join("")}
      </div>
    `;

    const auditHtml = `
      <div class="moryon-card pad-14 stack-10">
        <div class="title-md">Audit Trail (${state.auditLogs.length})</div>
        ${state.auditLogs.length === 0
          ? `<div class="body-sm">No admin changes recorded yet. Creating or updating routes/terminals appends an immutable audit log entry.</div>`
          : state.auditLogs.slice(0, 40).map((a) => `
              <div style="border-bottom:1px solid var(--line);padding-bottom:8px">
                <div class="row-between">
                  <span class="label-xs" style="color:var(--primary)">${esc(a.action)} · ${esc(a.entityType)}</span>
                  <span class="body-sm">${new Date(a.createdAtMs).toLocaleTimeString()}</span>
                </div>
                <div class="body-sm" style="color:var(--ink)">${esc(a.summary)}</div>
                <div class="label-xs">By ${esc(a.actor)}</div>
              </div>
            `).join("")}
      </div>
    `;

    const pendingCorrections = (state.placeCorrections || []).filter((c) => c.status === "pending");
    const placesQaHtml = `
      <div class="moryon-card pad-14 stack-10">
        <div class="row-between">
          <div>
            <div class="title-md">Marinduque Places &amp; Data QA</div>
            <div class="body-sm">${getMergedPlaces().length} total places · ${state.adminPlaces.length} admin verified · ${pendingCorrections.length} pending review</div>
          </div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="crimson-btn" id="dashAddPlaceBtn" type="button" style="min-height:38px;flex:1">+ Add Verified Place</button>
          <button class="outline-btn" id="dashDedupePlacesBtn" type="button" style="min-height:38px;width:auto;padding:0 12px">Deduplicate</button>
        </div>
        <div class="h-divider"></div>
        <div class="label-xs">COMMUTER PLACE CORRECTIONS (${state.placeCorrections.length})</div>
        ${state.placeCorrections.length === 0
          ? `<div class="body-sm">No commuter place corrections submitted yet. Commuters can report outdated info from any Place Details card on the map.</div>`
          : state.placeCorrections.slice(0, 20).map((c) => `
              <div style="border-bottom:1px solid var(--line);padding-bottom:8px" class="stack-4">
                <div class="row-between">
                  <span class="title-sm">${esc(c.placeName)}</span>
                  <span class="status-pill ${c.status === "approved" ? "verified" : "draft"}">${esc(c.status.toUpperCase())}</span>
                </div>
                <div class="body-sm">${esc(c.issueType)} · ${esc(c.notes || "No extra notes")}</div>
                <div class="label-xs">${esc(c.municipality || "Marinduque")} · ${new Date(c.createdAtMs).toLocaleString()}</div>
                ${c.status === "pending" ? `
                  <div class="row" style="gap:6px;margin-top:4px">
                    <button class="crimson-btn" data-review-corr="${esc(c.id)}:approved" type="button" style="min-height:34px;font-size:0.78rem">Approve</button>
                    <button class="outline-btn" data-review-corr="${esc(c.id)}:rejected" type="button" style="min-height:34px;font-size:0.78rem">Reject</button>
                  </div>
                ` : ""}
              </div>
            `).join("")}
        <div class="h-divider"></div>
        <div class="label-xs">ADMIN VERIFIED PLACES (${state.adminPlaces.length})</div>
        ${state.adminPlaces.length === 0
          ? `<div class="body-sm">No custom verified public places added yet.</div>`
          : state.adminPlaces.slice(0, 20).map((p) => `
              <div class="row-between" style="border-bottom:1px solid var(--line);padding-bottom:6px">
                <div>
                  <div class="title-sm">${esc(p.name)}</div>
                  <div class="body-sm">${esc(getPlaceCategoryDef(p.category).titleEn)} · ${esc(p.municipality)} · ${esc(placeStatusLabel(p.verificationStatus))}</div>
                </div>
                <button class="outline-btn dash-del-place" data-place-id="${esc(p.id)}" type="button" style="width:auto;min-height:32px;padding:0 10px">Delete</button>
              </div>
            `).join("")}
      </div>
    `;

    return `
      ${renderSubHeader("Live GPS Monitoring Dashboard", "Real-Time Journey Tracking · Desktop & Mobile · Jeepney, Tricycle & Ferry")}
      <div class="scroll-body stack-12">
        ${roleAccessBannerHtml}

        <div class="dash-kpi-grid">
          <div class="dash-kpi-card"><div class="label-xs">ACTIVE LIVE SESSIONS</div><div class="dash-kpi-num" style="color:#0d9488">${activeLiveCount}</div></div>
          <div class="dash-kpi-card"><div class="label-xs">JOURNEY HISTORY</div><div class="dash-kpi-num">${state.trackingHistory.length}</div></div>
          <div class="dash-kpi-card"><div class="label-xs">TRANSPORT ROUTES</div><div class="dash-kpi-num">${mergedRoutes.length}</div></div>
          <div class="dash-kpi-card"><div class="label-xs">PLACES &amp; TERMINALS</div><div class="dash-kpi-num">${getMergedPlaces().length}</div></div>
        </div>

        <div class="moryon-card pad-14 stack-10">
          <input id="dashSearchInput" class="field-input" type="search" placeholder="Filter live sessions, routes, terminals, history…" value="${esc(state.dashSearch)}" />
          <div class="chip-scroll">
            ${[["all", "All Modes"], ["jeepney", "Jeepney"], ["tricycle", "Tricycle"], ["ferry", "Ferry"]]
              .map(([k, lbl]) => `<button class="filter-chip secondary ${state.dashModeFilter === k ? "active" : ""}" data-dash-mode="${k}" type="button">${lbl}</button>`).join("")}
            ${["All", ...MUNI_CENTERS.map(([m]) => m)]
              .map((m) => `<button class="filter-chip ${state.dashMuniFilter === m ? "active" : ""}" data-dash-muni="${esc(m)}" type="button">${esc(m)}</button>`).join("")}
          </div>
          <div class="chip-scroll">
            ${[["all", "All Data Status"], ...VERIFICATION_STATUSES]
              .map(([k, lbl]) => `<button class="filter-chip ${state.dashStatusFilter === k ? "active" : ""}" data-dash-status="${k}" type="button">${lbl}</button>`).join("")}
          </div>
          <div class="chip-scroll">
            ${[["vehicles", `Live Sessions (${allLiveSessions.length})`], ["trips", `Journey History (${state.trackingHistory.length})`], ["admin", "Routes & Terminals"], ["places_qa", `Places & QA (${pendingCorrections.length})`], ["audit", "Audit Log"]]
              .map(([k, lbl]) => `<button class="filter-chip ${state.dashTab === k ? "active" : ""}" data-dash-tab="${k}" type="button">${lbl}</button>`).join("")}
          </div>
        </div>

        <div class="dash-two-pane">
          <div class="stack-12">
            ${vehiclesHtml}
            ${state.dashTab === "trips" || window.innerWidth >= 860 ? tripsHtml : ""}
          </div>
          <div class="stack-12">
            ${state.dashTab === "audit" ? auditHtml : (state.dashTab === "places_qa" ? placesQaHtml : (state.dashTab === "admin" || window.innerWidth >= 860 ? adminDbHtml : (state.dashTab === "trips" ? tripsHtml : adminDbHtml)))}
            ${window.innerWidth >= 860 && state.dashTab !== "places_qa" ? placesQaHtml : ""}
            ${window.innerWidth >= 860 && state.dashTab !== "audit" ? auditHtml : ""}
          </div>
        </div>
      </div>
    `;
  }

  // SUBSCREEN C: SANI
  function renderSaniSub() {
    return `
      <div class="sani-wrap">
        ${renderSubHeader("SANI Assistant", "Marinduque commute helper · Jeepney & Tricycle")}
        <div class="sani-messages" id="saniList">
          ${state.saniMessages.map((m) => `
            <div class="bubble ${m.fromUser ? "user" : "bot"}">
              <div>${esc(m.text).replace(/\n/g, "<br/>")}</div>
              ${m.plan ? `<button class="outline-btn sani-show-plan" data-msg-id="${esc(m.id)}" type="button" style="margin-top:8px;min-height:38px;border-color:var(--leaf);color:var(--leaf);background:var(--leaf-soft)">Show this route on Map (${m.plan.totalFare ? formatPeso(m.plan.totalFare) : "Ask driver"})</button>` : ""}
            </div>
            ${!m.fromUser && m.suggestions?.length ? `<div class="chip-scroll">${m.suggestions.map((s) => `<button class="filter-chip sani-chip" type="button">${esc(s)}</button>`).join("")}</div>` : ""}
          `).join("")}
        </div>
        <form id="saniForm" class="sani-composer">
          <input id="saniInput" class="field-input grow" placeholder="Ask SANI in English or Filipino…" />
          <button class="crimson-btn" type="submit" style="width:48px;padding:0">➤</button>
        </form>
      </div>
    `;
  }

  // SUBSCREEN D: REPORT RIDE & ROUTE ISSUE & INFO PAGES
  function renderReportRideSub() {
    return `
      ${renderSubHeader("Report a ride", "Overcharging, harassment, or unsafe driving")}
      <div class="scroll-body">
        <div class="moryon-card pad-14 stack-10" style="background:var(--primary-soft);border-color:rgba(179,18,44,0.3)">
          <p class="body-sm" style="color:var(--primary-deep)">⚠️ MoryonGo stores this report for review. For immediate danger or emergency, call 911 right away.</p>
          <a href="tel:911" class="crimson-btn" style="text-decoration:none;min-height:44px">📞 Emergency? Call 911</a>
        </div>
        <form id="rideReportForm" class="moryon-card pad-14 stack-10">
          <div class="title-md">What happened?</div>
          <select id="rrKind" class="field-select">
            <option value="overcharging">Overcharging</option>
            <option value="harassment">Harassment</option>
            <option value="reckless">Reckless driving</option>
          </select>
          <input id="rrBody" class="field-input" placeholder="Jeepney or Tricycle body / plate number" />
          <input id="rrRoute" class="field-input" placeholder="Route or signboard (e.g. Balanacan – Boac)" />
          <input id="rrLoc" class="field-input" placeholder="Location" />
          <textarea id="rrDesc" class="field-textarea" rows="3" required minlength="5" placeholder="Details (required)"></textarea>
          <button class="crimson-btn" type="submit">Submit ride report</button>
        </form>
        ${state.rideReports.map((r) => `<div class="moryon-card pad-14"><div class="title-sm" style="color:var(--primary)">${esc(r.kind)} · ${esc(r.routeName || "General")}</div><p class="body-sm">${esc(r.description)}</p></div>`).join("")}
      </div>
    `;
  }

  function renderReportIssueSub() {
    return `
      ${renderSubHeader("Report a route issue", "Help keep Marinduque Jeepney & Tricycle route info accurate")}
      <div class="scroll-body">
        <form id="routeIssueForm" class="moryon-card pad-14 stack-10">
          <select id="riRoute" class="field-select">
            <option value="">General</option>
            ${state.routes.map((r) => `<option value="${esc(r.id)}">${esc(r.code)} — ${esc(r.name)}</option>`).join("")}
          </select>
          <select id="riCat" class="field-select">
            <option value="wrong_route">Wrong route</option>
            <option value="missing_route">Missing route</option>
            <option value="suggestion">Suggestion</option>
            <option value="bug">App bug</option>
            <option value="other">Other</option>
          </select>
          <textarea id="riMsg" class="field-textarea" rows="3" required minlength="5" placeholder="Describe the route change, stop correction, or issue…"></textarea>
          <button class="crimson-btn" type="submit">Send report</button>
        </form>
        ${state.routeIssues.map((r) => `<div class="moryon-card pad-14"><div class="title-sm" style="color:var(--primary)">${esc(r.routeName)} · ${esc(r.category)}</div><p class="body-sm">${esc(r.message)}</p></div>`).join("")}
      </div>
    `;
  }

  function renderInfoSub() {
    const pages = {
      guidelines: ["Community guidelines", "Keeping Marinduque commuter updates helpful and trustworthy", [
        ["Share first-hand updates", "Post real Jeepney & Tricycle route updates and terminal conditions across Boac, Mogpog, Gasan, Buenavista, Santa Cruz, and Torrijos."],
        ["Official fares come from drivers", "Only registered Jeepney and Tricycle drivers can publish official fares through the Driver Portal."],
        ["Protect privacy", "Do not post personal phone numbers, home addresses, or unverified accusations against individuals."]
      ]],
      privacy: ["Privacy & Terms", "How MoryonGo handles your data", [
        ["Location permission", "Location access is optional and only used when you tap My Location to center the map and find nearby Jeepney stops."],
        ["Driver-published fares only", "MoryonGo displays only official fares published by registered Jeepney and Tricycle drivers and never fabricates estimates."]
      ]],
      support: ["Support & Contact", "Need help navigating Marinduque?", [
        ["Ask SANI first", "Use the built-in SANI assistant on the Map or More tab for Jeepney & Tricycle guidance in English or Filipino."],
        ["Drivers publishing fares", "Registered Marinduque Jeepney and Tricycle drivers can manage official barangay and route fares in the Driver Portal under the More tab."],
        ["Emergencies", "MoryonGo is an informational commuter guide, not an emergency hotline. For urgent assistance in the Philippines, dial 911."]
      ]],
      about: ["About MoryonGo", "Jeepney & Tricycle commuter navigation for Marinduque", [
        ["Built for Marinduque", "MoryonGo connects commuters and registered Jeepney & Tricycle drivers across all 6 municipalities and 218 barangays of Marinduque."],
        ["Open road geometry", "Place coordinates and road paths are built on OpenStreetMap and OSRM road geometry."],
        ["Independence notice", "MoryonGo is an independent commuter navigation app and is not affiliated with the Provincial Government of Marinduque or the LTFRB."]
      ]]
    };
    const [title, sub, sections] = pages[state.infoTopic] || pages.about;
    return `
      ${renderSubHeader(title, sub)}
      <div class="scroll-body">
        ${sections.map(([h, b]) => `<div class="moryon-card pad-14 stack-8"><div class="title-md">${esc(h)}</div><p class="body-sm">${esc(b)}</p></div>`).join("")}
      </div>
    `;
  }

  // Modals (Trip Planner, Nearby Stops, New Post, Add Saved Place, Driver Publish Fare)
  function openModal(html, onBind) {
    const root = document.getElementById("modalRoot");
    root.innerHTML = `<div class="modal-backdrop" id="modalBackdrop"><div class="modal-sheet">${html}</div></div>`;
    document.getElementById("modalBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "modalBackdrop") closeModal();
    });
    if (onBind) onBind();
  }

  function closeModal() {
    if (viewer3DRaf) { cancelAnimationFrame(viewer3DRaf); viewer3DRaf = null; }
    document.getElementById("modalRoot").innerHTML = "";
  }

  function shadeHexRgb(r, g, b, factor) {
    const f = Math.max(0.45, Math.min(1.25, factor));
    return `rgb(${Math.min(255, Math.round(r * f))},${Math.min(255, Math.round(g * f))},${Math.min(255, Math.round(b * f))})`;
  }

  // Interactive 360° 3D Building / Business / House Model Viewer (exact mirror of Building3DViewerSheet.kt)
  function openBuilding3DViewerModal(b) {
    const fil = state.prefs.language === "fil";
    const catBg = b.category === "business" ? "rgba(179,18,44,0.14)" : b.category === "civic" ? "rgba(47,111,78,0.14)" : b.category === "house" ? "rgba(201,150,46,0.16)" : "rgba(123,99,76,0.15)";
    const catColor = b.category === "business" ? "#B3122C" : b.category === "civic" ? "#2F6F4E" : b.category === "house" ? "#A6771E" : "#7B634C";
    const catText = b.category === "business" ? (fil ? "Negosyo" : "Business")
      : b.category === "civic" ? (fil ? "Pampubliko" : "Civic & Landmark")
      : b.category === "house" ? (fil ? "Bahay" : "House")
      : (fil ? "Gusali" : "Building");

    const extraChips = [];
    if (b.tags?.cuisine) extraChips.push(`Cuisine: ${b.tags.cuisine}`);
    if (b.tags?.opening_hours) extraChips.push(`Hours: ${b.tags.opening_hours}`);
    if (b.tags?.phone) extraChips.push(`Phone: ${b.tags.phone}`);
    if (b.tags?.religion) extraChips.push(`Religion: ${b.tags.religion}`);
    extraChips.push(`GPS: ${b.centerLat.toFixed(5)}, ${b.centerLng.toFixed(5)}`);
    extraChips.push(`OSM ${b.id}`);

    openModal(`
      <div class="row" style="align-items:flex-start">
        <div style="width:44px;height:44px;border-radius:12px;background:${catBg};color:${catColor};display:flex;align-items:center;justify-content:center;flex-shrink:0">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.18L18.6 7.8 12 11.42 5.4 7.8 12 4.18zM5 9.65l6 3.3v6.87l-6-3.33V9.65zm8 10.17v-6.87l6-3.3v6.84l-6 3.33z"/></svg>
        </div>
        <div class="grow">
          <div class="row" style="gap:6px;margin-bottom:4px">
            <span class="cat-badge-3d" style="background:${catBg};color:${catColor}">${esc(catText)}</span>
            <span class="cat-badge-3d" style="background:var(--surface-2);color:var(--ink-soft)">3D OSM</span>
          </div>
          <div class="title-md">${esc(b.name)}</div>
          <div class="body-sm">${esc(b.subType)} · ${esc(b.address)}</div>
        </div>
        <button class="back-btn" id="mClose3d" type="button" aria-label="Close">✕</button>
      </div>

      <div class="viewer-3d-stage">
        <canvas id="building3dCanvas"></canvas>
        <div class="viewer-3d-hint">${fil ? "I-drag para paikutin (360°)" : "Drag to orbit 360°"}</div>
        <div class="viewer-3d-controls">
          <button class="viewer-pill-btn active" id="v3dSpinBtn" type="button" title="Toggle auto spin">⏸</button>
          <button class="viewer-pill-btn" id="v3dWireBtn" type="button" title="Toggle wireframe">▦</button>
          <button class="viewer-pill-btn" id="v3dResetBtn" type="button" title="Reset view">↺</button>
        </div>
        <div class="viewer-3d-zoom">
          <button class="viewer-pill-btn" id="v3dZoomOut" type="button" title="Zoom out">−</button>
          <button class="viewer-pill-btn" id="v3dZoomIn" type="button" title="Zoom in">+</button>
        </div>
      </div>

      <div class="metrics-3d-grid">
        <div class="metric-3d-tile"><div class="m-lbl">${fil ? "TAAS (EST.)" : "HEIGHT (EST.)"}</div><div class="m-val">${b.heightMeters.toFixed(1)} m</div></div>
        <div class="metric-3d-tile"><div class="m-lbl">${fil ? "PALAPAG" : "LEVELS"}</div><div class="m-val">${b.levels} ${b.levels === 1 ? "floor" : "floors"}</div></div>
        <div class="metric-3d-tile"><div class="m-lbl">${fil ? "SUKAT" : "FOOTPRINT"}</div><div class="m-val">${Math.max(1, Math.round(b.areaSqM))} m²</div></div>
      </div>

      <div class="chip-wrap">${extraChips.map((c) => `<span class="tag-3d-chip">${esc(c)}</span>`).join("")}</div>

      <div class="row">
        <button class="crimson-btn" id="v3dDirBtn" type="button">${fil ? "Ruta papunta dito" : "Directions here"}</button>
        <button class="outline-btn" id="v3dSaveBtn" type="button" style="width:auto;padding:0 16px">${fil ? "I-save" : "Save"}</button>
      </div>
    `, () => {
      document.getElementById("mClose3d").onclick = closeModal;
      document.getElementById("v3dDirBtn").onclick = () => {
        closeModal();
        planTrip(state.originPoint, { name: b.name, lat: b.centerLat, lng: b.centerLng });
        render();
      };
      document.getElementById("v3dSaveBtn").onclick = () => {
        state.savedPlaces.unshift({ id: "pl_" + Date.now(), label: b.name, name: b.address || b.subType, lat: b.centerLat, lng: b.centerLng });
        writeJson(KEYS.savedPlaces, state.savedPlaces);
        showToast(`Saved ${b.name}`);
      };

      // Local metric mesh matching Building3DViewerSheet.kt
      const cosLat = Math.cos(b.centerLat * Math.PI / 180);
      const mLat = 111320, mLng = 111320 * cosLat;
      const pts = b.polygon.map(([la, lo]) => [(lo - b.centerLng) * mLng, (la - b.centerLat) * mLat]);
      const maxR = Math.max(4.5, ...pts.map(([x, z]) => Math.hypot(x, z)));
      const bH = Math.max(3.5, Math.min(40, b.heightMeters));

      let signedArea = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
        signedArea += (x1 * z2 - x2 * z1);
      }
      const winding = signedArea >= 0 ? 1 : -1;

      const roofRgb = b.category === "business" ? [196, 66, 60]
        : b.category === "civic" ? [47, 111, 78]
        : b.category === "house" ? [181, 123, 72]
        : [140, 114, 88];
      const wallRgb = b.category === "business" ? [243, 231, 211]
        : b.category === "civic" ? [246, 239, 225]
        : b.category === "house" ? [250, 243, 230]
        : [235, 224, 205];
      const winRgb = b.category === "business" ? [46, 92, 117] : b.category === "civic" ? [41, 74, 94] : [62, 97, 120];

      let yawDeg = 38, pitchDeg = 30, camScale = 1.0, autoSpin = true, wireframe = false;
      const canvas = document.getElementById("building3dCanvas");
      const spinBtn = document.getElementById("v3dSpinBtn");
      const wireBtn = document.getElementById("v3dWireBtn");

      spinBtn.onclick = () => { autoSpin = !autoSpin; spinBtn.classList.toggle("active", autoSpin); spinBtn.textContent = autoSpin ? "⏸" : "▶"; };
      wireBtn.onclick = () => { wireframe = !wireframe; wireBtn.classList.toggle("active", wireframe); };
      document.getElementById("v3dResetBtn").onclick = () => { yawDeg = 38; pitchDeg = 30; camScale = 1.0; autoSpin = true; spinBtn.classList.add("active"); spinBtn.textContent = "⏸"; };
      document.getElementById("v3dZoomIn").onclick = () => { camScale = Math.min(2.1, camScale + 0.18); };
      document.getElementById("v3dZoomOut").onclick = () => { camScale = Math.max(0.55, camScale - 0.18); };

      let dragging = false, lx = 0, ly = 0;
      canvas.addEventListener("pointerdown", (e) => {
        dragging = true;
        autoSpin = false;
        spinBtn.classList.remove("active");
        spinBtn.textContent = "▶";
        lx = e.clientX; ly = e.clientY;
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        yawDeg = (yawDeg + (e.clientX - lx) * 0.55) % 360;
        pitchDeg = Math.max(12, Math.min(78, pitchDeg + (e.clientY - ly) * 0.35));
        lx = e.clientX; ly = e.clientY;
      });
      canvas.addEventListener("pointerup", () => { dragging = false; });
      canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        camScale = Math.max(0.55, Math.min(2.1, camScale + (e.deltaY < 0 ? 0.12 : -0.12)));
      }, { passive: false });

      const sun = [0.55, 0.72, 0.42];
      function drawFrame() {
        if (!document.getElementById("building3dCanvas")) return;
        if (autoSpin) yawDeg = (yawDeg + 0.45) % 360;

        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(240, rect.width);
        const h = Math.max(220, rect.height);
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const cx = w / 2, cy = h * 0.57;
        const yr = yawDeg * Math.PI / 180;
        const pr = pitchDeg * Math.PI / 180;
        const cosY = Math.cos(yr), sinY = Math.sin(yr);
        const cosP = Math.cos(pr), sinP = Math.sin(pr);
        const fitSpan = Math.max(12, maxR * 2.25, bH * 1.45);
        const baseScale = (Math.min(w, h) * 0.72 / fitSpan) * camScale;
        const camDist = fitSpan * 3.4;

        const project = (x, y, z) => {
          const ys = y - bH * 0.35;
          const rx = x * cosY - z * sinY;
          const rz = x * sinY + z * cosY;
          const ry = ys * cosP - rz * sinP;
          const rz2 = ys * sinP + rz * cosP;
          const denom = Math.max(fitSpan * 0.6, camDist - rz2);
          const persp = camDist / denom;
          return [cx + rx * baseScale * persp, cy - ry * baseScale * persp, rz2];
        };

        // Ground grid
        const gHalf = Math.max(10, maxR * 1.45);
        ctx.strokeStyle = "rgba(107,133,150,0.28)";
        ctx.lineWidth = 1;
        for (let i = -6; i <= 6; i++) {
          const t = (i / 6) * gHalf;
          const a = project(t, 0, -gHalf), bPt = project(t, 0, gHalf);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bPt[0], bPt[1]); ctx.stroke();
          const c = project(-gHalf, 0, t), dPt = project(gHalf, 0, t);
          ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(dPt[0], dPt[1]); ctx.stroke();
        }
        ctx.font = "700 11px -apple-system, sans-serif";
        ctx.fillStyle = "#BBD2E0";
        ctx.textAlign = "center";
        for (const [lbl, gx, gz] of [["N", 0, gHalf * 1.12], ["S", 0, -gHalf * 1.12], ["E", gHalf * 1.12, 0], ["W", -gHalf * 1.12, 0]]) {
          const p = project(gx, 0, gz);
          ctx.fillText(lbl, p[0], p[1] + 4);
        }

        // Drop shadow
        ctx.beginPath();
        pts.forEach(([fx, fz], i) => {
          const p = project(fx + 1.4, 0.02, fz - 1.4);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        });
        ctx.closePath();
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.fill();

        const faces = [];
        for (let i = 0; i < pts.length; i++) {
          const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
          const dx = x2 - x1, dz = z2 - z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.25) continue;
          const nx = (dz / len) * winding, nz = (-dx / len) * winding;
          const lf = 0.72 + (nx * sun[0] + nz * sun[2]) * 0.28;

          faces.push({
            pts: [[x1, 0, z1], [x2, 0, z2], [x2, bH, z2], [x1, bH, z1]],
            fill: wireframe ? `rgba(${wallRgb[0]},${wallRgb[1]},${wallRgb[2]},0.14)` : shadeHexRgb(wallRgb[0], wallRgb[1], wallRgb[2], lf),
            stroke: wireframe ? "#7CE8B4" : "rgba(67,55,44,0.55)",
            lw: wireframe ? 1.6 : 1.0,
            win: false
          });

          if (!wireframe && len >= 3.2) {
            const cols = Math.max(1, Math.min(7, Math.floor(len / 2.8)));
            const floors = Math.max(1, Math.min(6, b.levels));
            const floorH = bH / floors;
            for (let fl = 0; fl < floors; fl++) {
              const wb = fl * floorH + floorH * (fl === 0 && b.category === "business" ? 0.12 : 0.30);
              const wt = fl * floorH + floorH * (fl === 0 && b.category === "business" ? 0.80 : 0.74);
              for (let c = 0; c < cols; c++) {
                const t0 = (c + 0.22) / cols, t1 = (c + 0.78) / cols;
                const wx0 = x1 + dx * t0 + nx * 0.06, wz0 = z1 + dz * t0 + nz * 0.06;
                const wx1 = x1 + dx * t1 + nx * 0.06, wz1 = z1 + dz * t1 + nz * 0.06;
                const rgb = (fl === 0 && b.category === "business") ? [31, 78, 104] : winRgb;
                faces.push({
                  pts: [[wx0, wb, wz0], [wx1, wb, wz1], [wx1, wt, wz1], [wx0, wt, wz0]],
                  fill: shadeHexRgb(rgb[0], rgb[1], rgb[2], lf + 0.08),
                  stroke: "rgba(255,255,255,0.28)",
                  lw: 0.8,
                  win: true
                });
              }
            }
          }
        }

        // Roof
        if (b.roofStyle === "gabled" && pts.length <= 16) {
          const peakH = bH + Math.max(1.3, Math.min(3.6, maxR * 0.34));
          for (let i = 0; i < pts.length; i++) {
            const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
            const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
            const ml = Math.max(0.1, Math.hypot(mx, mz));
            const sh = 0.84 + ((mx / ml) * sun[0] + (mz / ml) * sun[2]) * 0.22;
            faces.push({
              pts: [[x1, bH, z1], [x2, bH, z2], [0, peakH, 0]],
              fill: wireframe ? `rgba(${roofRgb[0]},${roofRgb[1]},${roofRgb[2]},0.22)` : shadeHexRgb(roofRgb[0], roofRgb[1], roofRgb[2], sh),
              stroke: wireframe ? "#7CE8B4" : "rgba(43,29,20,0.45)",
              lw: wireframe ? 1.6 : 1.1,
              win: false
            });
          }
        } else {
          faces.push({
            pts: pts.map(([x, z]) => [x, bH, z]),
            fill: wireframe ? `rgba(${roofRgb[0]},${roofRgb[1]},${roofRgb[2]},0.22)` : shadeHexRgb(roofRgb[0], roofRgb[1], roofRgb[2], 1.06),
            stroke: wireframe ? "#7CE8B4" : "rgba(43,29,20,0.5)",
            lw: wireframe ? 1.8 : 1.2,
            win: false
          });
        }

        const sorted = faces.map((f) => {
          const prj = f.pts.map(([x, y, z]) => project(x, y, z));
          const depth = prj.reduce((acc, p) => acc + p[2], 0) / prj.length + (f.win ? 0.18 : 0);
          return { f, prj, depth };
        }).sort((a, b2) => a.depth - b2.depth);

        for (const { f, prj } of sorted) {
          ctx.beginPath();
          prj.forEach((p, idx) => { if (idx === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
          ctx.closePath();
          ctx.fillStyle = f.fill;
          ctx.fill();
          ctx.strokeStyle = f.stroke;
          ctx.lineWidth = f.lw;
          ctx.lineJoin = "round";
          ctx.stroke();
        }

        viewer3DRaf = requestAnimationFrame(drawFrame);
      }
      viewer3DRaf = requestAnimationFrame(drawFrame);
    });
  }

  function openLayerPickerModal() {
    const fil = state.prefs.language === "fil";
    const curStyle = getMapBaseStyleDef(state.prefs.mapStyle);
    const offlineInfo = getOfflineAvailabilityInfo(fil);
    const hubsCount = collectVerifiedHubs().length;
    const savedCount = (state.savedPlaces || []).length;
    const beaconCount = getLiveSessionsForMonitor().filter((s) => s.sharingEnabled && deriveLiveSessionState(s) !== "ended").length;
    const brgyQ = (state.layerBrgySearch || "").trim().toLowerCase();
    const brgyMatches = brgyQ
      ? (state.municipalities || []).flatMap((m) =>
          (m.barangays || [])
            .map((b) => (typeof b === "string" ? b : (b?.name || "")))
            .filter((bName) => bName && (bName.toLowerCase().includes(brgyQ) || m.name.toLowerCase().includes(brgyQ)))
            .map((bName) => ({ barangay: bName, municipality: m.name }))
        ).slice(0, 6)
      : [];

    const allPlaces = getMergedPlaces();
    const layerBadge = (id) => {
      if (id === "municipality_boundaries") return state.municipalityBoundaries.length ? `${state.municipalityBoundaries.length} polygons` : "6 towns";
      if (id === "jeepney_routes") return `${state.routes.length} routes`;
      if (id === "barangay_info") return `${state.allBarangays.length || 218} PSGC`;
      if (id === "all_stops") return `${state.stops.length} stops`;
      if (id === "ports_terminals") return `${hubsCount} hubs`;
      if (id === "active_journey") return state.activePlan || state.liveMeter.points.length >= 2 ? "Active" : "Standby";
      if (id === "saved_places") return `${savedCount} saved`;
      if (id === "live_shared_locations") return beaconCount ? `${beaconCount} live` : "0 beacons";
      if (id === "residential_buildings") return "Privacy-safe";
      if (id === "commercial_buildings") return `${(state.buildings || []).filter((b) => b.category !== "house").length} loaded`;
      const def = MAP_LAYER_DEFS.find((d) => d.id === id);
      if (def?.categoryKey) return `${allPlaces.filter((p) => p.category === def.categoryKey).length} mapped`;
      if (def?.envType) {
        if (state.envLoading[def.envType]) return "Loading…";
        const cnt = (state.envFeatures[def.envType] || []).length;
        return cnt ? `${cnt} OSM` : "OSM on demand";
      }
      return "";
    };

    const renderLayerRows = (group) => MAP_LAYER_DEFS.filter((d) => d.group === group).map((def) => {
      const on = !!state.mapLayers?.[def.id];
      return `
        <label class="layer-toggle-row ${on ? "on" : ""}">
          <span class="layer-toggle-icon">${def.icon}</span>
          <div class="grow">
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <span class="title-sm">${esc(fil ? def.titleFil : def.titleEn)}</span>
              <span class="layer-count-pill">${esc(layerBadge(def.id))}</span>
            </div>
            <div class="body-sm">${esc(fil ? def.subFil : def.subEn)}</div>
          </div>
          <input class="layer-chk" data-layer-id="${def.id}" type="checkbox" ${on ? "checked" : ""} />
        </label>
      `;
    }).join("");

    const contextualStyleCard = (() => {
      if (curStyle.id === "satellite") {
        return `
          <div class="moryon-card pad-12 row-between" style="background:var(--surface-2)">
            <div>
              <div class="title-sm">${fil ? "Mga Pangalan ng Kalsada at Lugar" : "Road & Place Reference Labels"}</div>
              <div class="body-sm">${fil ? "Ipatong ang pangalan ng bayan at kalsada sa satellite" : "Overlay Esri place & road names above aerial imagery"}</div>
            </div>
            <input id="toggleSatLabels" type="checkbox" ${state.satelliteLabelsEnabled ? "checked" : ""} style="width:20px;height:20px;accent-color:var(--primary)" />
          </div>
        `;
      }
      if (curStyle.id === "parchment") {
        return `
          <div class="moryon-card pad-12 stack-8" style="background:${offlineInfo.hasOfflineTiles ? "var(--leaf-soft)" : "var(--surface-2)"}">
            <div class="row-between">
              <div class="title-sm" style="color:${offlineInfo.hasOfflineTiles ? "var(--leaf)" : "var(--ink)"}">${esc(offlineInfo.headline)}</div>
              <span class="status-pill ${offlineInfo.hasOfflineTiles ? "verified" : "draft"}">${offlineInfo.hasOfflineTiles ? "OFFLINE READY" : "VECTOR ONLY"}</span>
            </div>
            <div class="body-sm">${esc(offlineInfo.detail)}</div>
            <button type="button" class="outline-btn" id="openOfflineMgrFromLayer" style="min-height:36px">${fil ? "Buksan ang Offline Maps" : "Manage Offline Map Regions"}</button>
          </div>
        `;
      }
      if (curStyle.id === "night") {
        return `
          <div class="moryon-card pad-12" style="background:var(--surface-2)">
            <div class="title-sm">${fil ? "Low-Glare Night Tiles" : "Dedicated Low-Glare Night Basemap"}</div>
            <div class="body-sm">${fil ? "Gumagamit ng madilim na tile para sa biyaheng gabi kahit light mode ang app." : "Uses dedicated dark CARTO tiles with high-contrast route casings, independent of your app UI theme."}</div>
          </div>
        `;
      }
      return `
        <div class="moryon-card pad-12" style="background:var(--surface-2)">
          <div class="title-sm">${fil ? "Enhanced Street Navigation" : "Enhanced Street Navigation"}</div>
          <div class="body-sm">${fil ? "Malinaw na kalsada, sakayan, at 3D na gusali kapag naka-zoom in (z ≥ 14.8)." : "Clear road hierarchy, clustered stops, and OSM 3D buildings when zoomed in (z ≥ 14.8)."}</div>
        </div>
      `;
    })();

    openModal(`
      <div class="row-between">
        <div>
          <div class="title-md">${fil ? "Uri ng Mapa at Mga Layer" : "Map Type & Layers"}</div>
          <div class="body-sm">${esc(curStyle.attribution)}</div>
        </div>
        <button class="back-btn" id="mClose" type="button" aria-label="Close">✕</button>
      </div>

      <div class="layer-modal-scroll stack-12">
        <div class="stack-8">
          <div class="label-xs">${fil ? "URI NG MAPA (BASE STYLE)" : "MAP STYLE"}</div>
          <div class="layer-grid">
            ${MAP_BASE_STYLES.map((st) => {
              const active = state.prefs.mapStyle === st.id;
              return `
                <button class="layer-card ${active ? "active" : ""}" data-pick-layer="${st.id}" type="button">
                  <div class="layer-swatch" style="background:${st.swatch}">
                    <span>${st.icon}</span>
                    ${active ? `<span class="layer-active-pill">✓ Active</span>` : ""}
                  </div>
                  <div class="title-sm">${esc(fil ? st.titleFil : st.titleEn)}</div>
                  <div class="body-sm">${esc(fil ? st.subFil : st.subEn)}</div>
                </button>
              `;
            }).join("")}
          </div>
          ${contextualStyleCard}
        </div>

        <div class="h-divider"></div>

        <div class="stack-8">
          <div class="row-between">
            <div class="label-xs">${fil ? "MGA COMMUTER LAYER" : "COMMUTER OVERLAYS"}</div>
            <span class="body-sm">${MAP_LAYER_DEFS.filter((d) => state.mapLayers?.[d.id]).length}/${MAP_LAYER_DEFS.length} on</span>
          </div>
          ${renderLayerRows("commuter")}

          ${state.mapLayers?.live_shared_locations ? `
            <div class="moryon-card pad-12 stack-8" style="background:var(--surface-2)">
              <div class="label-xs">${fil ? "LIVE GPS MARKER LEGEND" : "LIVE GPS MARKER LEGEND"}</div>
              <div class="row" style="gap:10px;flex-wrap:wrap;font-size:0.74rem">
                <span><strong style="color:#0d9488">●</strong> Active Live GPS</span>
                <span><strong style="color:#d97706">●</strong> Paused</span>
                <span><strong style="color:#6b7280">◌</strong> Stale / Disconnected</span>
              </div>
              <div class="body-sm">Only consenting, authorized real-device GPS trackers appear on this layer.</div>
            </div>
          ` : ""}

          ${state.mapLayers?.municipality_boundaries ? `
            <div class="moryon-card pad-12 stack-8" style="background:var(--surface-2)">
              <div class="label-xs">${fil ? "MABILIS NA ZOOM SA BAYAN" : "QUICK ZOOM TO MUNICIPALITY"}</div>
              <div class="chip-wrap">
                ${MUNI_CENTERS.map(([mName, mLat, mLng]) => `
                  <button type="button" class="filter-chip" data-zoom-muni="${esc(mName)}" data-lat="${mLat}" data-lng="${mLng}">${esc(mName)}</button>
                `).join("")}
              </div>
              <div class="body-sm">${state.isLoadingMunicipalityBoundaries ? "Loading OSM administrative boundaries…" : (state.municipalityBoundaries.length ? `Loaded ${state.municipalityBoundaries.length} OSM boundary polygons.` : "Showing verified municipality centers & PSGC counts (OSM boundary polygons load when online).")}</div>
            </div>
          ` : ""}

          ${state.mapLayers?.barangay_info ? `
            <div class="moryon-card pad-12 stack-8" style="background:var(--surface-2)">
              <div class="label-xs">${fil ? "HANAPIN ANG BARANGAY (218 PSGC)" : "SEARCH 218 PSGC BARANGAYS"}</div>
              <input id="layerBrgySearchInput" class="field-input" type="search" placeholder="${fil ? "Mag-type ng barangay o bayan..." : "Type a barangay or municipality..."}" value="${esc(state.layerBrgySearch || "")}" />
              ${brgyMatches.length ? `
                <div class="stack-8">
                  ${brgyMatches.map((m) => `
                    <button type="button" class="search-hit" data-brgy-zoom-muni="${esc(m.municipality)}" data-brgy-name="${esc(m.barangay)}" style="border-radius:10px;border:1px solid var(--line);background:var(--surface)">
                      <span>🏘️</span>
                      <div class="grow">
                        <div class="title-sm">${esc(m.barangay)}</div>
                        <div class="body-sm">${esc(m.municipality)}, Marinduque</div>
                      </div>
                    </button>
                  `).join("")}
                </div>
              ` : `<div class="body-sm">Barangay polygons are not fabricated; selecting a barangay centers on its verified municipality or nearest stop.</div>`}
            </div>
          ` : ""}
        </div>

        <div class="h-divider"></div>

        <div class="stack-8">
          <div class="row-between">
            <div class="label-xs">${fil ? "MGA LUGAR AT ESTABLISYIMENTO SA MARINDUQUE" : "MARINDUQUE PLACES & ESTABLISHMENTS"}</div>
            <span class="body-sm">${allPlaces.length} total</span>
          </div>
          <div class="row" style="gap:8px">
            <button type="button" class="crimson-btn" id="openPlacesDirectoryFromLayer" style="min-height:38px;flex:1">${fil ? "Buksan ang Places Directory" : "Browse Places Directory"}</button>
            <button type="button" class="outline-btn" id="loadOsmPlacesFromLayer" style="min-height:38px;width:auto;padding:0 12px">${state.isLoadingPlaces ? "Loading…" : "Load Area OSM"}</button>
          </div>
          ${state.placesError ? `<div class="body-sm" style="color:var(--primary)">${esc(state.placesError)}</div>` : ""}
          ${renderLayerRows("places")}
        </div>

        <div class="h-divider"></div>

        <div class="stack-8">
          <div class="label-xs">${fil ? "MGA GUSALI AT HEOGRAPIYA NG ISLA" : "BUILDINGS & ISLAND GEOGRAPHY"}</div>
          <div class="moryon-card pad-12" style="background:var(--surface-2)">
            <div class="body-sm">🔒 <strong>Residential Privacy:</strong> Residential building footprints are strictly anonymous — homeowner names, phones, emails, and occupancy are never shown or indexed.</div>
          </div>
          ${renderLayerRows("geography")}
        </div>

        <div class="h-divider"></div>

        <div class="stack-8">
          <button type="button" class="outline-btn" id="toggleLegendBtn" style="min-height:38px">
            ${state.showLayerLegend ? "▾ Hide Map Legend" : "▸ Show Map Legend"}
          </button>
          ${state.showLayerLegend ? `
            <div class="moryon-card pad-12 stack-8" style="background:var(--surface-2)">
              <div class="legend-grid">
                <div class="legend-item"><span class="legend-dot" style="background:#B3122C"></span><span>Jeepney Route / Cluster</span></div>
                <div class="legend-item"><span class="legend-dot" style="background:#C9962E"></span><span>Major Town / Terminal Stop</span></div>
                <div class="legend-item"><span class="legend-dot" style="background:#2F6F4E"></span><span>Barangay Stop / Origin A</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#0369A1">P</span><span>Verified Seaport / Pier</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#2F6F4E">J</span><span>Jeepney Terminal</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#B45309">T</span><span>Tricycle TODA Hub</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#DC2626">H</span><span>Hospital / Health</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#7C3AED">E</span><span>School / Education</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#1D4ED8">G</span><span>Government Office</span></div>
                <div class="legend-item"><span class="legend-sq" style="background:#D97706">F</span><span>Restaurant / Food</span></div>
                <div class="legend-item"><span class="legend-dot" style="background:#0EA5E9"></span><span>Rivers &amp; Coastlines</span></div>
                <div class="legend-item"><span class="legend-dot" style="background:#16A34A"></span><span>Parks &amp; Natural Features</span></div>
              </div>
            </div>
          ` : ""}
        </div>

        <div class="row" style="gap:8px">
          <button type="button" class="outline-btn" id="clearOptionalLayersBtn" style="min-height:40px">${fil ? "Alisin ang Optional" : "Clear Optional"}</button>
          <button type="button" class="crimson-btn" id="restoreDefaultLayersBtn" style="min-height:40px">${fil ? "Ibalik sa Default" : "Restore Defaults"}</button>
        </div>
      </div>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.querySelectorAll("[data-pick-layer]").forEach((btn) => {
        btn.onclick = () => {
          state.prefs.mapStyle = btn.dataset.pickLayer;
          writeJson(KEYS.prefs, state.prefs);
          render();
          openLayerPickerModal();
        };
      });
      const satLbl = document.getElementById("toggleSatLabels");
      if (satLbl) satLbl.onchange = () => {
        state.satelliteLabelsEnabled = satLbl.checked;
        persistMapLayerPrefs();
        render();
      };
      const offBtn = document.getElementById("openOfflineMgrFromLayer");
      if (offBtn) offBtn.onclick = () => {
        closeModal();
        state.tab = "more";
        state.subScreen = "offline_maps";
        render();
      };
      const openDirBtn = document.getElementById("openPlacesDirectoryFromLayer");
      if (openDirBtn) openDirBtn.onclick = () => openPlacesDirectoryModal();
      const loadOsmBtn = document.getElementById("loadOsmPlacesFromLayer");
      if (loadOsmBtn) loadOsmBtn.onclick = async () => {
        await fetchOsmPlacesForWeb(state.camera.lat, state.camera.lng, false);
        openLayerPickerModal();
      };
      document.querySelectorAll(".layer-chk").forEach((chk) => {
        chk.onchange = () => {
          setMapLayerEnabled(chk.dataset.layerId, chk.checked);
          render();
          openLayerPickerModal();
        };
      });
      document.querySelectorAll("[data-zoom-muni]").forEach((b) => {
        b.onclick = () => {
          state.camera.lat = Number(b.dataset.lat);
          state.camera.lng = Number(b.dataset.lng);
          state.camera.zoom = 12.6;
          closeModal();
          drawMapCanvas();
          showToast(`Centered on ${b.dataset.zoomMuni}`);
        };
      });
      const brgyInput = document.getElementById("layerBrgySearchInput");
      if (brgyInput) {
        brgyInput.oninput = () => {
          state.layerBrgySearch = brgyInput.value;
          openLayerPickerModal();
          const nextIn = document.getElementById("layerBrgySearchInput");
          if (nextIn) { nextIn.focus(); nextIn.setSelectionRange(nextIn.value.length, nextIn.value.length); }
        };
      }
      document.querySelectorAll("[data-brgy-zoom-muni]").forEach((b) => {
        b.onclick = () => {
          const bName = b.dataset.brgyName;
          const mName = b.dataset.brgyZoomMuni;
          const matchedStop = (state.stops || []).find((s) => (s.barangay || "").toLowerCase() === bName.toLowerCase());
          const muni = MUNI_CENTERS.find(([nm]) => nm === mName);
          if (matchedStop) {
            state.camera.lat = matchedStop.lat;
            state.camera.lng = matchedStop.lng;
            state.camera.zoom = 14.2;
            state.selectedStop = matchedStop;
          } else if (muni) {
            state.camera.lat = muni[1];
            state.camera.lng = muni[2];
            state.camera.zoom = 13.0;
          }
          closeModal();
          render();
          showToast(`Brgy. ${bName}, ${mName}`);
        };
      });
      const legBtn = document.getElementById("toggleLegendBtn");
      if (legBtn) legBtn.onclick = () => {
        state.showLayerLegend = !state.showLayerLegend;
        openLayerPickerModal();
      };
      const clrBtn = document.getElementById("clearOptionalLayersBtn");
      if (clrBtn) clrBtn.onclick = () => {
        clearOptionalMapLayers();
        render();
        openLayerPickerModal();
        showToast(fil ? "Inalis ang optional layers" : "Cleared optional layers");
      };
      const rstBtn = document.getElementById("restoreDefaultLayersBtn");
      if (rstBtn) rstBtn.onclick = () => {
        restoreDefaultMapSettings();
        render();
        openLayerPickerModal();
        showToast(fil ? "Ibinalik sa default" : "Restored default map & layers");
      };
    });
  }

  function openPlacesDirectoryModal() {
    const fil = state.prefs.language === "fil";
    const all = getMergedPlaces();
    const town = state.placesDirTown || "All";
    const cat = state.placesDirCat || "all";
    const q = (state.placesDirQuery || "").trim().toLowerCase();
    const filtered = all.filter((p) => {
      if (town !== "All" && (p.municipality || "").toLowerCase() !== town.toLowerCase()) return false;
      if (cat !== "all" && p.category !== cat) return false;
      if (q && !`${p.name} ${p.barangay || ""} ${p.municipality || ""} ${p.subCategory || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
    openModal(`
      <div class="row-between">
        <div>
          <div class="title-md">${fil ? "Direktoryo ng mga Lugar sa Marinduque" : "Marinduque Places Directory"}</div>
          <div class="body-sm">${filtered.length} ${fil ? "lugar · 6 bayan · 10 kategorya" : "places · 6 municipalities · 10 categories"}</div>
        </div>
        <button class="back-btn" id="mClose" type="button">✕</button>
      </div>
      <div class="layer-modal-scroll stack-10">
        <div class="row" style="gap:8px">
          <input id="placesDirSearchInput" class="field-input grow" type="search" placeholder="${fil ? "Maghanap ng establisyimento..." : "Search establishments, schools, hospitals..."}" value="${esc(state.placesDirQuery || "")}" />
          <button id="placesDirLoadOsmBtn" class="outline-btn" type="button" style="width:auto;min-height:40px;padding:0 12px">${state.isLoadingPlaces ? "Loading…" : "Load OSM"}</button>
        </div>
        <div class="chip-scroll">
          ${["All", ...MUNI_CENTERS.map(([m]) => m)].map((m) => `
            <button type="button" class="filter-chip ${town === m ? "active" : ""}" data-dir-town="${esc(m)}">${esc(m)}</button>
          `).join("")}
        </div>
        <div class="chip-scroll">
          <button type="button" class="filter-chip secondary ${cat === "all" ? "active" : ""}" data-dir-cat="all">All Categories</button>
          ${PLACE_CATEGORIES.map((c) => `
            <button type="button" class="filter-chip secondary ${cat === c.key ? "active" : ""}" data-dir-cat="${c.key}">${c.icon} ${esc(fil ? c.titleFil : c.titleEn)}</button>
          `).join("")}
        </div>
        ${filtered.length === 0 ? `
          <div class="moryon-card pad-14 stack-8" style="background:var(--surface-2)">
            <div class="title-sm">${fil ? "Walang nahanap na naka-verify o OSM na lugar" : "No mapped places match this filter yet"}</div>
            <div class="body-sm">${fil ? "Hindi nag-iimbento ang MoryonGo ng mga tindahan. Pindutin ang Load OSM upang kumuha ng totoong OpenStreetMap data sa Marinduque." : "MoryonGo never fabricates establishments. Tap Load OSM to fetch live OpenStreetMap places for Marinduque."}</div>
          </div>
        ` : filtered.slice(0, 60).map((p) => {
          const c = getPlaceCategoryDef(p.category);
          return `
            <button type="button" class="search-hit" data-pick-dir-place="${esc(p.id)}" style="border-radius:12px;border:1px solid var(--line);background:var(--surface)">
              <span style="font-size:1.15rem">${c.icon}</span>
              <div class="grow">
                <div class="title-sm">${esc(p.name)}</div>
                <div class="body-sm">${esc(c.titleEn)} · ${esc(p.municipality || "Marinduque")} · ${esc(placeStatusLabel(p.verificationStatus))}</div>
              </div>
            </button>
          `;
        }).join("")}
      </div>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      const inp = document.getElementById("placesDirSearchInput");
      if (inp) inp.oninput = () => {
        state.placesDirQuery = inp.value;
        openPlacesDirectoryModal();
        const next = document.getElementById("placesDirSearchInput");
        if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
      };
      const loadBtn = document.getElementById("placesDirLoadOsmBtn");
      if (loadBtn) loadBtn.onclick = async () => {
        await fetchOsmPlacesForWeb(state.camera.lat, state.camera.lng, true);
        openPlacesDirectoryModal();
      };
      document.querySelectorAll("[data-dir-town]").forEach((b) => {
        b.onclick = () => { state.placesDirTown = b.dataset.dirTown; openPlacesDirectoryModal(); };
      });
      document.querySelectorAll("[data-dir-cat]").forEach((b) => {
        b.onclick = () => { state.placesDirCat = b.dataset.dirCat; openPlacesDirectoryModal(); };
      });
      document.querySelectorAll("[data-pick-dir-place]").forEach((b) => {
        b.onclick = () => {
          const pl = getMergedPlaces().find((x) => x.id === b.dataset.pickDirPlace);
          if (pl) {
            state.selectedPlace = pl;
            state.selectedStop = null;
            state.selectedBuilding = null;
            state.highlightedRouteId = null;
            state.camera.lat = pl.lat;
            state.camera.lng = pl.lng;
            state.camera.zoom = Math.max(state.camera.zoom, 15.2);
            closeModal();
            render();
          }
        };
      });
    });
  }

  function openPlaceCorrectionModal(place) {
    const fil = state.prefs.language === "fil";
    openModal(`
      <div class="row-between">
        <div>
          <div class="title-md">${fil ? "I-report ang Maling Impormasyon" : "Report Incorrect Place Info"}</div>
          <div class="body-sm">${esc(place.name)} · ${esc(place.municipality || "Marinduque")}</div>
        </div>
        <button class="back-btn" id="mClose" type="button">✕</button>
      </div>
      <form id="placeCorrForm" class="stack-10">
        <label class="stack-4">
          <span class="label-xs">ISSUE TYPE</span>
          <select id="pcIssueType" class="field-input">
            <option value="Wrong location / pin">Wrong location / pin</option>
            <option value="Wrong name or category">Wrong name or category</option>
            <option value="Permanently closed / inactive">Permanently closed / inactive</option>
            <option value="Outdated hours or contact">Outdated hours or contact</option>
            <option value="Duplicate record">Duplicate record</option>
          </select>
        </label>
        <label class="stack-4">
          <span class="label-xs">DETAILS / SUGGESTED CORRECTION</span>
          <textarea id="pcNotes" class="field-input" rows="3" placeholder="Share verified details for MoryonGo admin review..." required></textarea>
        </label>
        <button class="crimson-btn" type="submit" style="min-height:44px">Submit for Admin Review</button>
      </form>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.getElementById("placeCorrForm").onsubmit = (e) => {
        e.preventDefault();
        const rec = {
          id: "pc_" + Date.now(),
          placeId: place.id,
          placeName: place.name,
          municipality: place.municipality || "Marinduque",
          issueType: document.getElementById("pcIssueType").value,
          notes: document.getElementById("pcNotes").value.trim(),
          status: "pending",
          createdAtMs: Date.now()
        };
        state.placeCorrections.unshift(rec);
        writeJson(KEYS.placeCorrections, state.placeCorrections);
        appendAuditLog("PLACE_CORRECTION", "place", place.id, `Commuter reported "${rec.issueType}" for ${place.name}`);
        closeModal();
        showToast("Correction submitted for MoryonGo QA review");
      };
    });
  }

  function openAdminPlaceModal() {
    openModal(`
      <div class="row-between">
        <div class="title-md">Add Verified Public Place</div>
        <button class="back-btn" id="mClose" type="button">✕</button>
      </div>
      <form id="adminPlaceForm" class="stack-10">
        <input id="apName" class="field-input" placeholder="Official public / business name" required />
        <select id="apCategory" class="field-input">
          ${PLACE_CATEGORIES.map((c) => `<option value="${c.key}">${c.icon} ${esc(c.titleEn)}</option>`).join("")}
        </select>
        <select id="apMuni" class="field-input">
          ${MUNI_CENTERS.map(([m]) => `<option value="${esc(m)}">${esc(m)}</option>`).join("")}
        </select>
        <input id="apBrgy" class="field-input" placeholder="Barangay (optional)" />
        <div class="row" style="gap:8px">
          <input id="apLat" class="field-input" type="number" step="0.00001" value="${state.camera.lat.toFixed(5)}" required />
          <input id="apLng" class="field-input" type="number" step="0.00001" value="${state.camera.lng.toFixed(5)}" required />
        </div>
        <input id="apHours" class="field-input" placeholder="Verified opening hours (optional — leave blank if unknown)" />
        <input id="apPhone" class="field-input" placeholder="Verified public contact (optional)" />
        <div class="body-sm">Strict privacy: only add public places, government offices, or commercial establishments — never private residences.</div>
        <button class="crimson-btn" type="submit" style="min-height:44px">Save Verified Place</button>
      </form>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.getElementById("adminPlaceForm").onsubmit = (e) => {
        e.preventDefault();
        const muni = document.getElementById("apMuni").value;
        const brgy = document.getElementById("apBrgy").value.trim();
        const rec = {
          id: "adm_pl_" + Date.now(),
          name: document.getElementById("apName").value.trim(),
          category: document.getElementById("apCategory").value,
          subCategory: getPlaceCategoryDef(document.getElementById("apCategory").value).titleEn,
          municipality: muni,
          barangay: brgy,
          address: [brgy ? `Brgy. ${brgy}` : "", muni, "Marinduque"].filter(Boolean).join(", "),
          lat: Number(document.getElementById("apLat").value),
          lng: Number(document.getElementById("apLng").value),
          openingHours: document.getElementById("apHours").value.trim(),
          contactPhone: document.getElementById("apPhone").value.trim(),
          verificationStatus: "verified",
          source: "MoryonGo Admin Verified",
          lastVerifiedDate: new Date().toISOString().slice(0, 10)
        };
        state.adminPlaces.unshift(rec);
        writeJson(KEYS.adminPlaces, state.adminPlaces);
        appendAuditLog("CREATE", "place", rec.id, `Added verified public place ${rec.name} (${rec.municipality})`);
        closeModal();
        render();
        showToast(`Added ${rec.name}`);
      };
    });
  }

  function openWeatherModal() {
    const fil = state.prefs.language === "fil";
    const w = state.weather;
    const cond = w.condition || "Marinduque Weather";
    const isRainy = /rain|drizzle|shower|storm/i.test(cond);
    openModal(`
      <div class="row-between"><div class="title-md">${fil ? "Lagay ng Panahon · Marinduque" : "Marinduque Live Weather"}</div><button class="back-btn" id="mClose" type="button">✕</button></div>
      <div class="moryon-card pad-14 row" style="gap:12px">
        <div style="width:48px;height:48px;border-radius:14px;background:${isRainy ? "linear-gradient(135deg,#1F4E79,#3A7CA5)" : "linear-gradient(135deg,var(--primary-bright),var(--primary))"};color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.5rem">${isRainy ? "🌧️" : "☀️"}</div>
        <div class="grow">
          <div class="title-md">${w.tempC !== null ? `${Math.round(w.tempC)}°C · ${esc(cond)}` : esc(cond)}</div>
          <div class="body-sm">Humidity: ${w.humidity ?? "—"}% · Wind: ${w.windKmh !== null ? `${Math.round(w.windKmh)} km/h` : "—"}</div>
        </div>
      </div>
      <div class="moryon-card pad-14" style="background:${isRainy ? "var(--primary-soft)" : "var(--leaf-soft)"}">
        <div class="title-sm" style="color:${isRainy ? "var(--primary)" : "var(--leaf)"}">${isRainy ? (fil ? "Paalala sa Maulang Biyahe" : "Rainy Commute Advisory") : (fil ? "Maayos ang Biyahe" : "Good Commuting Conditions")}</div>
        <p class="body-sm" style="color:var(--ink);margin-top:4px">${isRainy
          ? "Carry rain gear and allow extra boarding time along Boac, Gasan, Mogpog, and Santa Cruz."
          : "Clear conditions for jeepney and tricycle travel across Marinduque and Balanacan Port."}</p>
      </div>
    `, () => { document.getElementById("mClose").onclick = closeModal; });
  }

  function openTripArrivalModal() {
    const p = state.activePlan;
    if (!p) return;
    const fil = state.prefs.language === "fil";
    const fareLabel = p.totalFare ? formatPeso(p.totalFare) : "Ask driver";
    openModal(`
      <div class="stack-10" style="text-align:center">
        <div style="font-size:2.4rem">✅</div>
        <div class="title-md">${fil ? "Nakarating ka na!" : "You've arrived!"}</div>
        <div class="body-sm">${esc(p.fromName)} → ${esc(p.toName)}<br/>${Math.round(p.totalMinutes)} min · ${p.totalDistanceKm.toFixed(1)} km · ${fareLabel}</div>
        <button class="outline-btn danger" id="arrReportBtn" type="button">⚠️ ${fil ? "Mag-report ng overcharging o problema" : "Report overcharging or ride issue"}</button>
        <button class="crimson-btn" id="arrDoneBtn" type="button">${fil ? "Tapos na" : "Done"}</button>
      </div>
    `, () => {
      document.getElementById("arrReportBtn").onclick = () => {
        closeModal();
        state.isNavigatingTrip = false;
        state.subScreen = "report_ride";
        render();
      };
      document.getElementById("arrDoneBtn").onclick = () => {
        closeModal();
        state.isNavigatingTrip = false;
        state.activePlan = null;
        state.destinationPoint = null;
        render();
      };
    });
  }

  function openTripPlannerModal() {
    const opts = state.stops.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
    const recents = state.recentSearches || [];
    openModal(`
      <div class="row-between"><div class="title-md">Plan a Jeepney trip</div><button class="back-btn" id="mClose" type="button">✕</button></div>
      <div class="stack-10">
        ${recents.length ? `
          <div class="stack-8">
            <div class="label-xs">RECENT SEARCHES</div>
            <div class="chip-scroll">
              ${recents.map((r, i) => `
                <span class="filter-chip" style="display:inline-flex;align-items:center;gap:6px">
                  <span data-pick-recent="${i}" style="cursor:pointer">${esc(r.name)}</span>
                  <span data-del-recent="${i}" style="cursor:pointer;opacity:0.75">✕</span>
                </span>
              `).join("")}
            </div>
          </div>
        ` : ""}
        <div><div class="label-xs" style="margin-bottom:4px">ORIGIN</div><select id="tpOrigin" class="field-select">${opts}</select></div>
        <div><div class="label-xs" style="margin-bottom:4px">DESTINATION</div><select id="tpDest" class="field-select">${opts}</select></div>
        <div class="row">
          <button class="outline-btn" id="tpPickMapBtn" type="button" style="width:auto;padding:0 14px">📍 Pick on map</button>
          <button class="crimson-btn" id="tpGoBtn" type="button">Find Jeepney route</button>
        </div>
      </div>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.getElementById("tpOrigin").value = state.stops.find((s) => s.name === state.originPoint.name)?.id || "boac";
      document.getElementById("tpDest").value = "balanacan";
      document.querySelectorAll("[data-pick-recent]").forEach((el) => {
        el.onclick = () => {
          const rec = state.recentSearches[Number(el.dataset.pickRecent)];
          if (rec) {
            planTrip(state.originPoint, rec);
            state.isNavigatingTrip = false;
            state.navStepIndex = 0;
            closeModal();
            render();
          }
        };
      });
      document.querySelectorAll("[data-del-recent]").forEach((el) => {
        el.onclick = () => {
          const idx = Number(el.dataset.delRecent);
          state.recentSearches.splice(idx, 1);
          openTripPlannerModal();
        };
      });
      document.getElementById("tpPickMapBtn").onclick = () => {
        closeModal();
        state.isPickingOnMap = true;
        state.pinPickTarget = "destination";
        render();
      };
      document.getElementById("tpGoBtn").onclick = () => {
        const s1 = state.stops.find((s) => s.id === document.getElementById("tpOrigin").value);
        const s2 = state.stops.find((s) => s.id === document.getElementById("tpDest").value);
        if (s1 && s2) {
          const p = planTrip({ name: s1.name, lat: s1.lat, lng: s1.lng }, { name: s2.name, lat: s2.lat, lng: s2.lng });
          state.isNavigatingTrip = false;
          state.navStepIndex = 0;
          closeModal();
          if (!p) showToast("Select two different Marinduque stops");
          render();
        }
      };
    });
  }

  function openNearbyModal() {
    const near = nearestStops(state.userLocation, 6);
    openModal(`
      <div class="row-between"><div class="title-md">Nearby stops</div><button class="back-btn" id="mClose" type="button">✕</button></div>
      <div class="stack-8">
        ${near.map(({ stop, km }) => `
          <div class="brgy-row clickable near-pick" data-stop-id="${esc(stop.id)}" style="cursor:pointer">
            <div class="grow"><div class="title-sm">${esc(stop.name)}</div><div class="body-sm">${esc(stop.barangay || "Marinduque")}</div></div>
            <span class="ask-chip">${km.toFixed(1)} km</span>
          </div>
        `).join("")}
      </div>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.querySelectorAll(".near-pick").forEach((el) => {
        el.onclick = () => {
          const st = state.stops.find((s) => s.id === el.dataset.stopId);
          if (st) {
            state.selectedStop = st;
            state.camera.lat = st.lat;
            state.camera.lng = st.lng;
            state.camera.zoom = 12.0;
          }
          closeModal();
          render();
        };
      });
    });
  }

  function openPublishFareModal(mode) {
    const d = state.driverProfile;
    if (!d) return;
    let selMuni = d.municipality || "Boac";
    const renderBody = () => {
      const mObj = state.municipalities.find((m) => m.name === selMuni) || state.municipalities[0];
      openModal(`
        <div class="row-between"><div class="title-md">${mode === "barangay" ? "Publish Official Barangay Fare" : "Publish Official Jeepney Route Fare"}</div><button class="back-btn" id="mClose" type="button">✕</button></div>
        <form id="pubFareModalForm" class="stack-10">
          <div>
            <div class="label-xs" style="margin-bottom:4px">TRANSPORT MODE (JEEPNEY, TRICYCLE OR FERRY)</div>
            <select id="pfMode" class="field-select">
              <option value="jeepney" ${(mode === "route" || d.vehicleType === "jeepney") ? "selected" : ""}>Jeepney</option>
              <option value="tricycle" ${(mode === "barangay" && d.vehicleType === "tricycle") ? "selected" : ""}>Tricycle</option>
              <option value="ferry" ${d.vehicleType === "ferry" ? "selected" : ""}>Ferry</option>
            </select>
          </div>
          ${mode === "barangay" ? `
            <div>
              <div class="label-xs" style="margin-bottom:4px">MUNICIPALITY</div>
              <select id="pfMuni" class="field-select">
                ${state.municipalities.map((m) => `<option value="${esc(m.name)}" ${m.name === selMuni ? "selected" : ""}>${esc(m.name)} (${m.barangays.length})</option>`).join("")}
              </select>
            </div>
            <div>
              <div class="label-xs" style="margin-bottom:4px">BARANGAY</div>
              <select id="pfTarget" class="field-select">
                ${(mObj?.barangays || []).map((b) => `<option value="${esc(b.id)}">Brgy. ${esc(b.name)}, ${esc(b.municipality)}</option>`).join("")}
              </select>
            </div>
          ` : `
            <div>
              <div class="label-xs" style="margin-bottom:4px">TRANSIT ROUTE</div>
              <select id="pfTarget" class="field-select">
                ${getAllMergedRoutes().map((r) => `<option value="${esc(r.id)}">${esc(r.code || "MRQ")} — ${esc(r.name)}</option>`).join("")}
              </select>
            </div>
          `}
          <input id="pfAmount" class="field-input" type="number" step="0.5" min="1" max="5000" required placeholder="Official regular fare (PHP) *" />
          <input id="pfNote" class="field-input" maxlength="200" placeholder="Terminal / origin note (optional)" />
          <button class="crimson-btn" type="submit">Publish official fare</button>
        </form>
      `, () => {
        document.getElementById("mClose").onclick = closeModal;
        const muniSel = document.getElementById("pfMuni");
        if (muniSel) muniSel.onchange = () => { selMuni = muniSel.value; renderBody(); };
        document.getElementById("pubFareModalForm").onsubmit = (e) => {
          e.preventDefault();
          const vehicleType = document.getElementById("pfMode").value;
          const targetId = document.getElementById("pfTarget").value;
          const fareRegular = parseFloat(document.getElementById("pfAmount").value);
          const note = document.getElementById("pfNote").value.trim();
          if (!isFinite(fareRegular) || fareRegular <= 0 || fareRegular > 5000) return;

          let routeCode = "", routeName = "";
          if (mode === "barangay") {
            const b = state.allBarangays.find((x) => x.id === targetId);
            if (!b) return;
            routeCode = b.municipalityCode;
            routeName = `${b.name}, ${b.municipality}`;
          } else {
            const r = state.routes.find((x) => x.id === targetId);
            if (!r) return;
            routeCode = r.code;
            routeName = r.name;
          }
          state.fareReports.unshift({
            id: "fr_" + Date.now(),
            routeId: targetId,
            routeCode,
            routeName,
            vehicleType,
            driverBodyNumber: d.bodyNumber,
            fareRegular,
            note,
            authorName: d.driverName,
            createdAt: new Date().toISOString()
          });
          writeJson(KEYS.fares, state.fareReports);
          closeModal();
          showToast(`Published official fare for ${routeName}`);
          render();
        };
      });
    };
    renderBody();
  }

  function handleSaniQuery(q) {
    state.saniMessages.push({ id: "u_" + Date.now(), fromUser: true, text: q });
    const low = q.toLowerCase();
    const matched = state.stops.filter((s) => low.includes(s.name.toLowerCase().replace(" town center", "")) || low.includes(s.id));
    let text = "";
    let plan = null;
    if (matched.length >= 2) {
      plan = planTrip({ name: matched[0].name, lat: matched[0].lat, lng: matched[0].lng }, { name: matched[1].name, lat: matched[1].lat, lng: matched[1].lng });
      if (plan) {
        const legText = plan.legs.filter((l) => l.type === "ride").map((l) => `${l.routeCode} (${l.routeName})`).join(" → ");
        text = `Take ${legText}. Estimated travel time: ${Math.round(plan.totalMinutes)} min. Fare: ${plan.totalFare ? formatPeso(plan.totalFare) : "Ask driver (no fake fares)"}.`;
      } else {
        text = `I couldn't find a direct Jeepney line between ${matched[0].name} and ${matched[1].name}. Transfer via Boac or take a local Tricycle.`;
      }
    } else if (low.includes("malapit") || low.includes("nearest") || low.includes("near")) {
      const near = nearestStops(state.userLocation, 3).map((x) => `• ${x.stop.name} (${x.km.toFixed(1)} km)`).join("\n");
      text = `Nearest boarding points:\n${near}`;
    } else if (low.includes("pamasahe") || low.includes("fare") || low.includes("magkano")) {
      text = "MoryonGo displays only official Jeepney & Tricycle fares published by registered drivers in the Driver Portal — never fake estimates. Open More → Fare guide to browse all 6 municipalities and 218 barangays.";
    } else {
      text = "Ask me about any two Marinduque towns (e.g. \"How do I get from Boac to Balanacan Port?\"), nearby stops, or Jeepney & Tricycle fares.";
    }
    state.saniMessages.push({
      id: "b_" + (Date.now() + 1),
      fromUser: false,
      text,
      plan,
      suggestions: ["Boac to Balanacan Port", "Boac to Gasan", "Saan ang pinakamalapit na sakayan?"]
    });
    render();
    const list = document.getElementById("saniList");
    if (list) list.scrollTop = list.scrollHeight;
  }

  function openLiveMeterSetupModal() {
    const lm = state.liveMeter;
    const savedAudience = state.trackingPrefs?.allowedAudience || "private_only";
    const defaultDest = lm.destinationLabel || state.destinationPoint?.name || state.activePlan?.toName || "";
    const defaultShare = lm.shareBeacon || savedAudience !== "private_only";
    openModal(`
      <div class="row-between"><div class="title-md">Start Live GPS Tracking &amp; Fare Meter</div><button class="back-btn" id="mClose" type="button">✕</button></div>
      <div class="moryon-card pad-12 stack-8" style="background:var(--surface-2)">
        <div class="label-xs" style="color:var(--primary)">🔒 LOCATION PRIVACY &amp; CONSENT DISCLOSURE</div>
        <p class="body-sm">MoryonGo collects your real device GPS coordinates, timestamps, and optional accuracy/speed/heading only while an active session is running. Never simulated. You can pause, stop sharing, or end tracking at any time. Journey history expires after 30 days and can be deleted anytime.</p>
        <p class="body-sm" style="font-size:0.74rem"><strong>Browser Notice:</strong> Web browsers track GPS while this tab stays open in the foreground. For background tracking with an ongoing notification, use the MoryonGo Android app.</p>
      </div>
      <form id="liveMeterForm" class="stack-10">
        <div>
          <div class="label-xs" style="margin-bottom:4px">TRANSPORT MODE (MARINDUQUE)</div>
          <select id="lmMode" class="field-select">
            <option value="jeepney" ${lm.mode === "jeepney" ? "selected" : ""}>Jeepney (Default ₱13 base / 4 km + ₱1.80/km)</option>
            <option value="tricycle" ${lm.mode === "tricycle" ? "selected" : ""}>Tricycle (Default ₱15 base / 2 km + ₱5.00/km)</option>
            <option value="ferry" ${lm.mode === "ferry" ? "selected" : ""}>Ferry (Custom port rate)</option>
          </select>
        </div>
        <div class="row" style="gap:8px">
          <input id="lmBaseFare" class="field-input" type="number" step="0.5" min="0" value="${lm.baseFare}" placeholder="Base fare ₱" />
          <input id="lmBaseKm" class="field-input" type="number" step="0.5" min="0" value="${lm.baseKm}" placeholder="Base km" />
          <input id="lmPerKm" class="field-input" type="number" step="0.1" min="0" value="${lm.perKmRate}" placeholder="Per km ₱" />
        </div>
        <div class="row" style="gap:8px">
          <input id="lmOrigin" class="field-input" value="${esc(lm.originLabel)}" placeholder="Origin label" />
          <input id="lmDest" class="field-input" value="${esc(defaultDest)}" placeholder="Destination (optional)" />
        </div>
        <select id="lmFareType" class="field-select">
          <option value="regular" ${state.prefs.fareType !== "discounted" ? "selected" : ""}>Regular Fare</option>
          <option value="discounted" ${state.prefs.fareType === "discounted" ? "selected" : ""}>Student / Senior / PWD (20% Off)</option>
        </select>
        <div>
          <div class="label-xs" style="margin-bottom:4px">WHO CAN SEE MY LIVE LOCATION?</div>
          <select id="lmAudience" class="field-select">
            <option value="private_only" ${!defaultShare || savedAudience === "private_only" ? "selected" : ""}>Private Only (Not shared — personal fare meter &amp; map)</option>
            <option value="authorized_monitors" ${defaultShare && savedAudience === "authorized_monitors" ? "selected" : ""}>Authorized Monitors (MoryonGo Dashboard monitors only)</option>
            <option value="community_live" ${defaultShare && savedAudience === "community_live" ? "selected" : ""}>Community Live (Opt-in Live GPS Locations layer)</option>
          </select>
        </div>
        <label class="row" style="gap:8px;cursor:pointer">
          <input id="lmRecordPath" type="checkbox" ${state.trackingPrefs?.recordJourneyPath !== false ? "checked" : ""} />
          <span class="body-sm">Save sampled GPS trail to private 30-day Journey History</span>
        </label>
        <label class="row" style="gap:8px;cursor:pointer;padding:8px;border:1px solid var(--line);border-radius:12px">
          <input id="lmConsent" type="checkbox" required />
          <span class="body-sm"><strong>Explicit Consent:</strong> I consent to real-time foreground GPS tracking and my selected sharing visibility during this active journey.</span>
        </label>
        <div class="row" style="gap:8px">
          <button class="outline-btn" id="lmCancelBtn" type="button" style="width:38%">Cancel</button>
          <button class="crimson-btn grow" id="lmSubmitBtn" type="submit" disabled>Start Live Tracking</button>
        </div>
      </form>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      const cancelBtn = document.getElementById("lmCancelBtn");
      if (cancelBtn) cancelBtn.onclick = closeModal;
      const consentEl = document.getElementById("lmConsent");
      const submitBtn = document.getElementById("lmSubmitBtn");
      if (consentEl && submitBtn) {
        consentEl.onchange = () => { submitBtn.disabled = !consentEl.checked; };
      }
      const modeSel = document.getElementById("lmMode");
      modeSel.onchange = () => {
        if (modeSel.value === "tricycle") {
          document.getElementById("lmBaseFare").value = "15";
          document.getElementById("lmBaseKm").value = "2";
          document.getElementById("lmPerKm").value = "5";
        } else if (modeSel.value === "ferry") {
          document.getElementById("lmBaseFare").value = "0";
          document.getElementById("lmBaseKm").value = "0";
          document.getElementById("lmPerKm").value = "0";
        } else {
          document.getElementById("lmBaseFare").value = "13";
          document.getElementById("lmBaseKm").value = "4";
          document.getElementById("lmPerKm").value = "1.8";
        }
      };
      document.getElementById("liveMeterForm").onsubmit = (e) => {
        e.preventDefault();
        if (!document.getElementById("lmConsent").checked) return;
        const audience = document.getElementById("lmAudience").value;
        closeModal();
        startLiveMeter({
          mode: modeSel.value,
          baseFare: document.getElementById("lmBaseFare").value,
          baseKm: document.getElementById("lmBaseKm").value,
          perKmRate: document.getElementById("lmPerKm").value,
          originLabel: document.getElementById("lmOrigin").value,
          destinationLabel: document.getElementById("lmDest").value,
          fareType: document.getElementById("lmFareType").value,
          shareBeacon: audience !== "private_only",
          allowedAudience: audience,
          recordJourneyPath: document.getElementById("lmRecordPath").checked
        });
      };
    });
  }

  function openRouteDetailsModal(route) {
    const fare = latestDriverFare(route.id, "all");
    const amt = fare ? applyFareType(fare.fareRegular, state.prefs.fareType) : null;
    const stopNames = (route.stopIds || []).map((id) => state.stops.find((s) => s.id === id)?.name || id);
    openModal(`
      <div class="row-between">
        <div class="row" style="gap:6px">
          <span class="route-pill" style="background:${esc(route.color || "#B3122C")}">${esc(route.code || "MRQ")}</span>
          <span class="mode-badge ${route.mode}">${modeLabel(route.mode)}</span>
          <span class="status-pill ${route.verificationStatus || "verified"}">${esc(statusLabel(route.verificationStatus || "verified"))}</span>
        </div>
        <button class="back-btn" id="mClose" type="button">✕</button>
      </div>
      <div class="title-md">${esc(route.name)}</div>
      <div class="body-sm">${esc(route.origin || "Marinduque")} → ${esc(route.destination || "Marinduque")} · ${Number(route.distanceKm || 0).toFixed(1)} km</div>
      <div style="border-radius:12px;background:var(--surface-2);padding:10px 12px" class="stack-8">
        <div class="row-between"><span class="label-xs">OFFICIAL FARE</span><strong>${amt ? formatPeso(amt) : "Ask operator (no unverified fare)"}</strong></div>
        <div class="row-between"><span class="label-xs">SCHEDULE</span><span class="body-sm">${route.scheduleNote ? esc(route.scheduleNote) : "Schedule not yet verified"}</span></div>
        <div class="row-between"><span class="label-xs">MUNICIPALITY</span><span class="body-sm">${esc(route.municipality || "Marinduque")}</span></div>
      </div>
      ${stopNames.length ? `<div class="stack-8"><div class="label-xs">STOPS (${stopNames.length})</div><div class="body-sm">${stopNames.map((n, i) => `${i + 1}. ${esc(n)}`).join("<br/>")}</div></div>` : ""}
      <button class="crimson-btn" id="rdHighlightBtn" type="button">Highlight Route on Map</button>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.getElementById("rdHighlightBtn").onclick = () => {
        closeModal();
        state.highlightedRouteId = route.id;
        state.activePlan = null;
        state.selectedStop = null;
        state.tab = "map";
        state.subScreen = null;
        render();
      };
    });
  }

  function openAdminRouteModal() {
    openModal(`
      <div class="row-between"><div class="title-md">Add Transport Route</div><button class="back-btn" id="mClose" type="button">✕</button></div>
      <form id="adminRouteForm" class="stack-10">
        <select id="arMode" class="field-select">
          <option value="jeepney">Jeepney</option>
          <option value="tricycle">Tricycle</option>
          <option value="ferry">Ferry</option>
        </select>
        <div class="row" style="gap:8px">
          <input id="arCode" class="field-input" required placeholder="Code (e.g. FR-01) *" />
          <select id="arMuni" class="field-select">${MUNI_CENTERS.map(([m]) => `<option value="${m}">${m}</option>`).join("")}</select>
        </div>
        <input id="arName" class="field-input" required placeholder="Route Name *" />
        <div class="row" style="gap:8px">
          <input id="arOrigin" class="field-input" required placeholder="Origin *" />
          <input id="arDest" class="field-input" required placeholder="Destination *" />
        </div>
        <input id="arDist" class="field-input" type="number" step="0.1" min="0" placeholder="Distance (km)" />
        <input id="arSched" class="field-input" placeholder="Verified Schedule (leave blank if unverified)" />
        <select id="arStatus" class="field-select">
          ${VERIFICATION_STATUSES.map(([k, l]) => `<option value="${k}" ${k === "pending_verification" ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <button class="crimson-btn" type="submit">Save Route</button>
      </form>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.getElementById("adminRouteForm").onsubmit = (e) => {
        e.preventDefault();
        const mode = document.getElementById("arMode").value;
        if (!isAllowedMode(mode)) return;
        const rec = {
          id: "adm_route_" + Date.now(),
          code: document.getElementById("arCode").value.trim().toUpperCase(),
          name: document.getElementById("arName").value.trim(),
          origin: document.getElementById("arOrigin").value.trim(),
          destination: document.getElementById("arDest").value.trim(),
          municipality: document.getElementById("arMuni").value,
          mode,
          distanceKm: parseFloat(document.getElementById("arDist").value) || 0,
          scheduleNote: document.getElementById("arSched").value.trim(),
          verificationStatus: document.getElementById("arStatus").value
        };
        state.adminRoutes.unshift(rec);
        writeJson(KEYS.adminRoutes, state.adminRoutes);
        appendAuditLog("CREATE", "transport_route", rec.id, `Added ${modeLabel(mode)} route ${rec.code} (${rec.name}) [${rec.verificationStatus}]`);
        closeModal();
        showToast("Transport route saved");
        render();
      };
    });
  }

  function openAdminTerminalModal() {
    openModal(`
      <div class="row-between"><div class="title-md">Add Terminal / Port</div><button class="back-btn" id="mClose" type="button">✕</button></div>
      <form id="adminTermForm" class="stack-10">
        <select id="atMode" class="field-select">
          <option value="jeepney">Jeepney Terminal</option>
          <option value="tricycle">Tricycle TODA Stand</option>
          <option value="ferry">Ferry Port / Pier</option>
        </select>
        <input id="atName" class="field-input" required placeholder="Terminal or Port Name *" />
        <select id="atMuni" class="field-select">${MUNI_CENTERS.map(([m]) => `<option value="${m}">${m}</option>`).join("")}</select>
        <input id="atBrgy" class="field-input" placeholder="Barangay / Landmark" />
        <input id="atHours" class="field-input" placeholder="Verified Hours (leave blank if unverified)" />
        <select id="atStatus" class="field-select">
          ${VERIFICATION_STATUSES.map(([k, l]) => `<option value="${k}" ${k === "pending_verification" ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <button class="crimson-btn" type="submit">Save Terminal</button>
      </form>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.getElementById("adminTermForm").onsubmit = (e) => {
        e.preventDefault();
        const mode = document.getElementById("atMode").value;
        if (!isAllowedMode(mode)) return;
        const muni = document.getElementById("atMuni").value;
        const center = MUNI_CENTERS.find(([m]) => m === muni) || MUNI_CENTERS[0];
        const rec = {
          id: "adm_term_" + Date.now(),
          name: document.getElementById("atName").value.trim(),
          municipality: muni,
          barangay: document.getElementById("atBrgy").value.trim(),
          mode,
          terminalType: mode === "ferry" ? "ferry_port" : (mode === "tricycle" ? "tricycle_toda" : "jeepney_terminal"),
          lat: center[1],
          lng: center[2],
          operatingHours: document.getElementById("atHours").value.trim(),
          verificationStatus: document.getElementById("atStatus").value
        };
        state.adminTerminals.unshift(rec);
        writeJson(KEYS.adminTerminals, state.adminTerminals);
        appendAuditLog("CREATE", "transport_terminal", rec.id, `Added ${modeLabel(mode)} terminal ${rec.name} (${muni})`);
        closeModal();
        showToast("Terminal / Port saved");
        render();
      };
    });
  }

  // Phase 5: Route Comparison Modal
  function openRouteComparisonModal() {
    const opts = state.tripOptions || [];
    if (!opts.length) return;
    openModal(`
      <div class="row-between">
        <div>
          <div class="title-md">Compare Verified Routes</div>
          <div class="body-sm">Ranked strictly from verified Marinduque routes &amp; operator fares</div>
        </div>
        <button class="back-btn" id="mClose" type="button">✕</button>
      </div>
      <div class="stack-10" style="max-height:60vh;overflow:auto">
        ${opts.map((opt, idx) => {
          const p = opt.plan;
          const fareTxt = !p.hasUnverifiedFare && p.totalFare != null ? formatPeso(p.totalFare) : "Ask driver";
          const statusTxt = !p.hasUnverifiedFare && p.totalFare != null ? "Verified fare" : "Fare unavailable · Ask driver";
          const modes = [...new Set(p.legs.filter((l) => l.type === "ride").map((l) => modeLabel(l.mode || "jeepney")))].join(" + ") || "Walk";
          return `
            <div class="moryon-card pad-14 stack-8 cmp-opt-card" data-cmp-idx="${idx}" style="cursor:pointer;border:${idx === state.selectedOptionIndex ? "2px solid var(--primary)" : "1px solid var(--line)"}">
              <div class="row-between">
                <span class="mode-badge jeepney">${esc(opt.tag)}</span>
                <strong style="color:var(--primary)">${Math.round(p.totalMinutes)} min · ${fareTxt}</strong>
              </div>
              <div class="body-sm" style="color:var(--ink)">${modes} · ${p.totalDistanceKm.toFixed(1)} km · Walk ${(p.walkKm || 0).toFixed(1)} km · ${p.transfers === 0 ? "Direct" : `${p.transfers} transfer`}</div>
              <div class="label-xs" style="color:${!p.hasUnverifiedFare && p.totalFare != null ? "var(--leaf)" : "var(--ink-soft)"}">${statusTxt}</div>
            </div>
          `;
        }).join("")}
      </div>
    `, () => {
      document.getElementById("mClose").onclick = closeModal;
      document.querySelectorAll(".cmp-opt-card").forEach((c) => {
        c.onclick = () => {
          const idx = Number(c.dataset.cmpIdx);
          if (state.tripOptions[idx]) {
            state.selectedOptionIndex = idx;
            state.activePlan = state.tripOptions[idx].plan;
            closeModal();
            render();
          }
        };
      });
    });
  }

  // Phase 5: Multi-Stop Journey Planner Modal
  function openMultiStopModal() {
    let wps = state.multiStopPlan?.waypoints?.length >= 2
      ? [...state.multiStopPlan.waypoints]
      : [
          state.stops.find((s) => s.id === "boac") || state.stops[0],
          state.stops.find((s) => s.id === "gasan") || state.stops[1],
          state.stops.find((s) => s.id === "balanacan") || state.stops[state.stops.length - 1]
        ].filter(Boolean).map((s) => ({ name: s.name, lat: s.lat, lng: s.lng }));

    function renderMultiBody() {
      const res = state.multiStopPlan;
      openModal(`
        <div class="row-between">
          <div>
            <div class="title-md">Multi-Stop Journey</div>
            <div class="body-sm">Add, reorder, or remove stops · Honest verified transit legs</div>
          </div>
          <button class="back-btn" id="mClose" type="button">✕</button>
        </div>
        <div class="stack-8" style="max-height:42vh;overflow:auto">
          ${wps.map((w, i) => `
            <div class="row" style="gap:6px">
              <span class="label-xs" style="width:20px">${i + 1}.</span>
              <select class="field-select ms-stop-sel grow" data-ms-idx="${i}">
                ${state.stops.map((s) => `<option value="${esc(s.id)}" ${s.name === w.name ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
              <button class="outline-btn ms-up" data-ms-idx="${i}" type="button" ${i === 0 ? "disabled" : ""} style="width:auto;min-height:36px;padding:0 8px">↑</button>
              <button class="outline-btn ms-down" data-ms-idx="${i}" type="button" ${i === wps.length - 1 ? "disabled" : ""} style="width:auto;min-height:36px;padding:0 8px">↓</button>
              ${wps.length > 2 ? `<button class="outline-btn danger ms-del" data-ms-idx="${i}" type="button" style="width:auto;min-height:36px;padding:0 8px">✕</button>` : ""}
            </div>
          `).join("")}
        </div>
        <div class="row" style="gap:8px">
          ${wps.length < 5 ? `<button class="outline-btn" id="msAddStopBtn" type="button" style="min-height:40px">+ Add Stop</button>` : ""}
          <button class="crimson-btn" id="msPlanBtn" type="button" style="min-height:40px">Plan Multi-Stop</button>
        </div>
        ${res ? `
          <div class="h-divider"></div>
          <div class="stack-8">
            <div class="row-between">
              <strong style="color:var(--primary)">${Math.round(res.totalMinutes)} min · ${res.totalDistanceKm.toFixed(1)} km</strong>
              <strong>${res.totalFare != null && !res.hasUnverifiedFare ? formatPeso(res.totalFare) : "Partial / Ask driver"}</strong>
            </div>
            ${res.segments.map((sg, i) => `
              <div class="moryon-card pad-10">
                <div class="title-sm">Leg ${i + 1}: ${esc(sg.fromName)} → ${esc(sg.toName)}</div>
                <div class="body-sm" style="color:${sg.connected ? "var(--leaf)" : "var(--primary)"}">
                  ${sg.connected ? `${Math.round(sg.plan.totalMinutes)} min · ${sg.plan.totalFare != null ? formatPeso(sg.plan.totalFare) : "Ask driver"}` : esc(sg.message)}
                </div>
              </div>
            `).join("")}
          </div>
        ` : ""}
      `, () => {
        document.getElementById("mClose").onclick = () => { closeModal(); render(); };
        document.querySelectorAll(".ms-stop-sel").forEach((sel) => {
          sel.onchange = () => {
            const st = state.stops.find((s) => s.id === sel.value);
            if (st) wps[Number(sel.dataset.msIdx)] = { name: st.name, lat: st.lat, lng: st.lng };
          };
        });
        document.querySelectorAll(".ms-up").forEach((b) => {
          b.onclick = () => { const i = Number(b.dataset.msIdx); if (i > 0) { [wps[i - 1], wps[i]] = [wps[i], wps[i - 1]]; renderMultiBody(); } };
        });
        document.querySelectorAll(".ms-down").forEach((b) => {
          b.onclick = () => { const i = Number(b.dataset.msIdx); if (i < wps.length - 1) { [wps[i + 1], wps[i]] = [wps[i], wps[i + 1]]; renderMultiBody(); } };
        });
        document.querySelectorAll(".ms-del").forEach((b) => {
          b.onclick = () => { wps.splice(Number(b.dataset.msIdx), 1); renderMultiBody(); };
        });
        const addBtn = document.getElementById("msAddStopBtn");
        if (addBtn) addBtn.onclick = () => {
          const next = state.stops.find((s) => !wps.some((w) => w.name === s.name)) || state.stops[0];
          if (next) { wps.splice(wps.length - 1, 0, { name: next.name, lat: next.lat, lng: next.lng }); renderMultiBody(); }
        };
        const planBtn = document.getElementById("msPlanBtn");
        if (planBtn) planBtn.onclick = () => {
          planMultiStopJourney(wps);
          renderMultiBody();
        };
      });
    }
    renderMultiBody();
  }

  // Phase 6: Offline Maps & Sync Sub-Screen
  function renderOfflineMapsSub() {
    const meta = state.offlineDirectoryMeta;
    const totalBytes = Object.values(state.offlineRegionState || {}).reduce((acc, x) => acc + (x?.bytes || 0), 0);
    return `
      ${renderSubHeader("Offline Maps & Sync", "Marinduque tile packs & public commuter directory")}
      <div class="scroll-body">
        <div class="moryon-card pad-14 stack-10">
          <div class="row-between">
            <div>
              <div class="title-md">${state.isOffline ? "Offline Mode" : "Online & Ready"}</div>
              <div class="body-sm">${meta ? `Public directory synced: ${meta.routesCount} routes · ${meta.stopsCount} stops · ${meta.barangaysCount} barangays` : "Public directory will sync automatically when online"}</div>
            </div>
            <span class="status-pill ${state.isOffline ? "stale" : "verified"}">${state.isOffline ? "OFFLINE" : "ONLINE"}</span>
          </div>
          <div class="row" style="gap:8px">
            <button class="outline-btn" id="offlineSyncDirBtn" type="button" style="min-height:40px">↻ Refresh Directory</button>
            <button class="outline-btn danger" id="offlineClearAllBtn" type="button" style="min-height:40px">Clear Offline &amp; Local Data</button>
          </div>
          <div class="label-xs" style="color:var(--ink-soft)">Cached map storage: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB · Public transit data only (never admin audit logs or private PII).</div>
        </div>

        <div class="moryon-card pad-14 stack-8">
          <div class="label-xs" style="color:var(--primary)">TILE USAGE &amp; COMPLIANCE</div>
          <p class="body-sm">Offline regions cache strictly bounded Esri ArcGIS map tiles with polite rate pacing — never bulk-scraping volunteer tile.openstreetmap.org servers. For high-volume offline deployment, configure a self-hosted PMTiles/MBTiles server.</p>
        </div>

        ${OFFLINE_REGIONS_DEF.map((reg) => {
          const st = state.offlineRegionState[reg.id] || { status: "idle", totalTiles: computeRegionTileCoords(reg).length, downloadedTiles: 0, bytes: 0 };
          const pct = st.totalTiles ? Math.round((st.downloadedTiles / st.totalTiles) * 100) : 0;
          return `
            <div class="moryon-card pad-14 stack-8">
              <div class="row-between">
                <div class="grow">
                  <div class="title-sm">${esc(reg.nameEn)}</div>
                  <div class="body-sm">${esc(reg.subtitle)}</div>
                </div>
                <span class="status-pill ${st.status === "downloaded" ? "verified" : (st.status === "downloading" ? "active" : "draft")}">${esc(st.status.toUpperCase())}</span>
              </div>
              <div class="journey-progress-track"><div class="journey-progress-fill" style="width:${pct}%"></div></div>
              <div class="row-between">
                <span class="label-xs">${st.downloadedTiles}/${st.totalTiles} tiles · ${(st.bytes / (1024 * 1024)).toFixed(2)} MB</span>
                <div class="row" style="gap:6px">
                  ${st.status === "downloading"
                    ? `<button class="outline-btn off-pause-reg" data-reg-id="${esc(reg.id)}" type="button" style="width:auto;min-height:34px;padding:0 10px">⏸ Pause</button>`
                    : `<button class="crimson-btn off-start-reg" data-reg-id="${esc(reg.id)}" type="button" style="width:auto;min-height:34px;padding:0 12px">${st.status === "paused" ? "▶ Resume" : (st.status === "downloaded" ? "↻ Refresh" : "⬇ Download")}</button>`}
                  ${st.downloadedTiles > 0 ? `<button class="outline-btn danger off-del-reg" data-reg-id="${esc(reg.id)}" type="button" style="width:auto;min-height:34px;padding:0 10px">Delete</button>` : ""}
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function render() {
    applyThemeAndPrefs();
    const shell = document.querySelector(".app-shell");
    const root = document.getElementById("screenRoot");
    const nav = document.getElementById("bottomNav");
    const isSub = !!state.subScreen;
    const isMap = !isSub && state.tab === "map";
    const isDash = state.subScreen === "live_dashboard";
    if (!isMap && state.isMapFullscreen) state.isMapFullscreen = false;
    if (shell) {
      shell.classList.toggle("map-wide", isMap);
      shell.classList.toggle("dashboard-wide", isDash);
    }
    nav.classList.toggle("hidden", isSub || state.isMapFullscreen);

    root.className = "screen-root " + (isSub ? "" : (state.tab === "map" ? ("map-mode" + (state.isMapFullscreen ? " fullscreen-map" : "")) : "with-nav"));

    document.querySelectorAll(".nav-item").forEach((b) => {
      b.classList.toggle("active", !isSub && b.dataset.tab === state.tab);
    });

    if (state.subScreen === "fare_guide") root.innerHTML = renderFareGuideSub();
    else if (state.subScreen === "driver_portal") root.innerHTML = renderDriverPortalSub();
    else if (state.subScreen === "live_dashboard") root.innerHTML = renderLiveDashboardSub();
    else if (state.subScreen === "offline_maps") root.innerHTML = renderOfflineMapsSub();
    else if (state.subScreen === "sani") root.innerHTML = renderSaniSub();
    else if (state.subScreen === "report_ride") root.innerHTML = renderReportRideSub();
    else if (state.subScreen === "report_issue") root.innerHTML = renderReportIssueSub();
    else if (state.subScreen === "info") root.innerHTML = renderInfoSub();
    else if (state.tab === "map") root.innerHTML = renderMapScreen();
    else if (state.tab === "routes") root.innerHTML = renderRoutesScreen();
    else if (state.tab === "community") root.innerHTML = renderCommunityScreen();
    else if (state.tab === "saved") root.innerHTML = renderSavedScreen();
    else if (state.tab === "more") root.innerHTML = renderMoreScreen();

    if (state.isOffline) {
      root.insertAdjacentHTML("afterbegin", `<div class="offline-ribbon">${state.prefs.language === "fil" ? "Offline mode · Available pa rin ang mga ruta at 218 barangay" : "Offline mode · Marinduque routes & 218 barangays remain available"}</div>`);
    }

    bindScreenEvents();
    if (!isSub && state.tab === "map") requestAnimationFrame(drawMapCanvas);
    if (state.subScreen === "live_dashboard") requestAnimationFrame(drawDashboardLiveMap);
  }

  function bindScreenEvents() {
    const backBtn = document.getElementById("subBackBtn");
    if (backBtn) backBtn.onclick = () => { state.subScreen = null; render(); };

    // Map events
    const mapSearch = document.getElementById("mapSearchInput");
    if (mapSearch) {
      mapSearch.oninput = () => {
        state.mapSearch = mapSearch.value;
        const pos = mapSearch.selectionStart;
        render();
        const el = document.getElementById("mapSearchInput");
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      };
    }
    const clrSearch = document.getElementById("clearMapSearch");
    if (clrSearch) clrSearch.onclick = () => { state.mapSearch = ""; render(); };
    const sLoadOsm = document.getElementById("searchLoadOsmPlacesBtn");
    if (sLoadOsm) sLoadOsm.onclick = async () => {
      await fetchOsmPlacesForWeb(state.camera.lat, state.camera.lng, true);
      render();
    };
    const sOpenDir = document.getElementById("searchOpenPlacesDirBtn");
    if (sOpenDir) sOpenDir.onclick = () => { state.mapSearch = ""; render(); openPlacesDirectoryModal(); };
    document.querySelectorAll("[data-unified-hit]").forEach((el) => {
      el.onclick = () => {
        const hit = (state._lastSearchHits || [])[Number(el.dataset.unifiedHit)];
        if (!hit) return;
        state.mapSearch = "";
        state.highlightedRouteId = null;
        if (hit.kind === "category") {
          const def = MAP_LAYER_DEFS.find((d) => d.categoryKey === hit.categoryKey);
          if (def) setMapLayerEnabled(def.id, true);
          state.placesDirCat = hit.categoryKey;
          render();
          openPlacesDirectoryModal();
          return;
        }
        if (hit.kind === "place" && hit.place) {
          state.selectedPlace = hit.place;
          state.selectedStop = null;
          state.selectedBuilding = null;
          state.camera.lat = hit.lat;
          state.camera.lng = hit.lng;
          state.camera.zoom = Math.max(state.camera.zoom, 15.0);
          render();
          return;
        }
        if (hit.kind === "stop" && hit.stop) {
          state.selectedStop = hit.stop;
          state.selectedPlace = null;
          state.selectedBuilding = null;
          state.camera.lat = hit.lat;
          state.camera.lng = hit.lng;
          state.camera.zoom = Math.max(state.camera.zoom, 13.0);
          render();
          return;
        }
        if (hit.kind === "building" && hit.building) {
          state.selectedBuilding = sanitizeBuildingPrivacy(hit.building);
          state.selectedPlace = null;
          state.selectedStop = null;
          state.camera.lat = hit.lat;
          state.camera.lng = hit.lng;
          state.camera.zoom = Math.max(state.camera.zoom, 16.5);
          render();
          return;
        }
        // Municipality, barangay, or geographic feature
        state.selectedPlace = null;
        state.selectedBuilding = null;
        state.selectedStop = hit.stop || null;
        state.camera.lat = hit.lat;
        state.camera.lng = hit.lng;
        state.camera.zoom = hit.kind === "municipality" ? 12.6 : 14.0;
        render();
        showToast(hit.title);
      };
    });
    document.querySelectorAll("[data-stop-hit], [data-quick-stop]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.stopHit || el.dataset.quickStop;
        const st = state.stops.find((s) => s.id === id);
        if (st) {
          state.mapSearch = "";
          state.selectedBuilding = null;
          state.selectedPlace = null;
          state.selectedStop = st;
          state.highlightedRouteId = null;
          state.camera.lat = st.lat;
          state.camera.lng = st.lng;
          if (state.is3DMode) {
            if (state.camera.zoom < 16.4) state.camera.zoom = 16.6;
          } else if (state.camera.zoom < 11.4) {
            state.camera.zoom = 11.6;
          }
          render();
          if (state.is3DMode) scheduleFetch3DBuildings(true);
        }
      };
    });
    const weatherBtn = document.getElementById("mapWeatherBtn");
    if (weatherBtn) weatherBtn.onclick = openWeatherModal;
    const layerBtn = document.getElementById("mapLayerBtn");
    if (layerBtn) layerBtn.onclick = openLayerPickerModal;
    const quickLayerAttrBtn = document.getElementById("quickOpenLayersAttrBtn");
    if (quickLayerAttrBtn) quickLayerAttrBtn.onclick = openLayerPickerModal;
    const profBtn = document.getElementById("mapProfileBtn");
    if (profBtn) profBtn.onclick = () => { state.tab = "more"; state.subScreen = null; render(); };

    document.querySelectorAll("[data-shortcut-id]").forEach((btn) => {
      btn.onclick = () => {
        const pl = state.savedPlaces.find((p) => p.id === btn.dataset.shortcutId);
        if (pl) {
          planTrip(state.originPoint, { name: pl.label || pl.name, lat: pl.lat, lng: pl.lng });
          state.isNavigatingTrip = false;
          state.navStepIndex = 0;
          render();
        }
      };
    });
    document.querySelectorAll("[data-pin-shortcut]").forEach((btn) => {
      btn.onclick = () => {
        state.isPickingOnMap = true;
        state.pinPickTarget = btn.dataset.pinShortcut;
        render();
      };
    });
    const pickMapBtn = document.getElementById("pickOnMapBtn");
    if (pickMapBtn) pickMapBtn.onclick = () => { state.isPickingOnMap = true; state.pinPickTarget = "destination"; render(); };
    const msBtn = document.getElementById("openMultiStopBtn");
    if (msBtn) msBtn.onclick = openMultiStopModal;
    const cmpBtn = document.getElementById("openCompareRoutesBtn");
    if (cmpBtn) cmpBtn.onclick = openRouteComparisonModal;
    const cancelPinBtn = document.getElementById("cancelPinPickBtn");
    if (cancelPinBtn) cancelPinBtn.onclick = () => { state.isPickingOnMap = false; state.pinPickTarget = null; render(); };
    const confirmPinBtn = document.getElementById("confirmPinPickBtn");
    if (confirmPinBtn) confirmPinBtn.onclick = () => {
      const lat = state.camera.lat;
      const lng = state.camera.lng;
      const target = state.pinPickTarget;
      state.isPickingOnMap = false;
      state.pinPickTarget = null;
      const near = nearestStops({ lat, lng }, 1)[0];
      const nearLabel = near ? `Near ${near.stop.name}` : "Pinned location";
      if (target && target !== "destination") {
        state.savedPlaces = state.savedPlaces.filter((p) => (p.label || "").toLowerCase() !== target.toLowerCase());
        state.savedPlaces.unshift({ id: "pl_" + Date.now(), label: target, name: nearLabel, lat, lng });
        writeJson(KEYS.savedPlaces, state.savedPlaces);
        showToast(`Saved ${target} on map`);
      } else {
        planTrip(state.originPoint, { name: nearLabel, lat, lng });
        state.isNavigatingTrip = false;
        state.navStepIndex = 0;
      }
      render();
    };

    // Phase 2 + Live GPS Tracking Controls
    const openMeterBtn = document.getElementById("openLiveMeterBtn");
    if (openMeterBtn) openMeterBtn.onclick = () => {
      if (state.liveMeter.status === "idle") openLiveMeterSetupModal();
      else showToast("Live GPS tracking is active below");
    };
    const mPause = document.getElementById("meterPauseBtn");
    if (mPause) mPause.onclick = pauseLiveMeter;
    const mResume = document.getElementById("meterResumeBtn");
    if (mResume) mResume.onclick = resumeLiveMeter;
    const mToggleShare = document.getElementById("meterToggleShareBtn");
    if (mToggleShare) mToggleShare.onclick = () => toggleLiveSharing(!state.liveMeter.shareBeacon);
    const mCenter = document.getElementById("meterCenterBtn");
    if (mCenter) mCenter.onclick = () => {
      state.followUserLocation = true;
      if (state.userLocation) {
        state.camera.lat = state.userLocation.lat;
        state.camera.lng = state.userLocation.lng;
        if (state.camera.zoom < 14.0) state.camera.zoom = 14.6;
      }
      render();
    };
    const mStop = document.getElementById("meterStopSaveBtn");
    if (mStop) mStop.onclick = () => stopLiveMeter(true);
    const resumeCkptBtn = document.getElementById("resumeRestoredSessionBtn");
    if (resumeCkptBtn) resumeCkptBtn.onclick = restoreInterruptedSession;
    const discardCkptBtn = document.getElementById("discardRestoredSessionBtn");
    if (discardCkptBtn) discardCkptBtn.onclick = discardInterruptedSession;
    const clrReplay = document.getElementById("clearReplayTrailBtn");
    if (clrReplay) clrReplay.onclick = () => { state.replayedTripId = null; render(); };

    // Fullscreen Map Toggle
    const fsBtn = document.getElementById("toggleFullscreenBtn");
    if (fsBtn) fsBtn.onclick = () => {
      state.isMapFullscreen = !state.isMapFullscreen;
      render();
    };
    const exitFsPill = document.getElementById("exitFullscreenPill");
    if (exitFsPill) exitFsPill.onclick = () => {
      state.isMapFullscreen = false;
      render();
    };

    // 3D Toggle & Filters
    const t3dBtn = document.getElementById("toggle3dBtn");
    if (t3dBtn) t3dBtn.onclick = () => {
      state.is3DMode = !state.is3DMode;
      if (state.is3DMode) {
        // Ensure free OpenStreetMap street layer is visible beneath 3D buildings
        if (state.prefs.mapStyle !== "osm") {
          state.prefs.mapStyle = "osm";
          writeJson(KEYS.prefs, state.prefs);
        }
        if (state.camera.zoom < 15.6) {
          if (state.selectedStop) {
            state.camera.lat = state.selectedStop.lat;
            state.camera.lng = state.selectedStop.lng;
          } else if (state.camera.zoom < 12.0) {
            state.camera.lat = 13.4466;
            state.camera.lng = 121.8417;
          }
          state.camera.zoom = 16.8;
        }
        render();
        scheduleFetch3DBuildings(true);
      } else {
        state.selectedBuilding = null;
        render();
      }
    };
    document.querySelectorAll("[data-3d-filter]").forEach((el) => {
      el.onclick = () => {
        state.buildingFilter = el.dataset["3dFilter"];
        render();
      };
    });
    if (state.is3DMode && state.tab === "map" && !state.subScreen) {
      update3DStatusBarDom();
    }

    const zIn = document.getElementById("zoomInBtn");
    if (zIn) zIn.onclick = () => {
      state.camera.zoom = Math.min(18.2, state.camera.zoom + 0.8);
      drawMapCanvas();
      if (state.is3DMode) scheduleFetch3DBuildings(false);
    };
    const zOut = document.getElementById("zoomOutBtn");
    if (zOut) zOut.onclick = () => {
      state.camera.zoom = Math.max(9.5, state.camera.zoom - 0.8);
      drawMapCanvas();
      if (state.is3DMode) scheduleFetch3DBuildings(false);
    };
    const locBtn = document.getElementById("myLocationBtn");
    if (locBtn) locBtn.onclick = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            const inMrq = latitude >= 13.0 && latitude <= 13.7 && longitude >= 121.6 && longitude <= 122.3;
            state.camera.lat = inMrq ? latitude : 13.44661;
            state.camera.lng = inMrq ? longitude : 121.84173;
            state.camera.zoom = state.is3DMode ? 16.8 : 12.2;
            showToast(inMrq ? "Centered on your Marinduque GPS" : "Centered on Boac Town Center");
            drawMapCanvas();
            if (state.is3DMode) scheduleFetch3DBuildings(true);
          },
          () => {
            state.camera.lat = 13.44661; state.camera.lng = 121.84173; state.camera.zoom = state.is3DMode ? 16.8 : 12.0;
            showToast("Centered on Boac Town Center");
            drawMapCanvas();
            if (state.is3DMode) scheduleFetch3DBuildings(true);
          }
        );
      }
    };
    const saniFab = document.getElementById("mapSaniFab");
    if (saniFab) saniFab.onclick = () => { state.subScreen = "sani"; render(); };
    const openTp = document.getElementById("openTripPlannerBtn");
    if (openTp) openTp.onclick = openTripPlannerModal;
    const openNear = document.getElementById("openNearbyBtn");
    if (openNear) openNear.onclick = openNearbyModal;
    const closeBld = document.getElementById("closeBuildingBtn");
    if (closeBld) closeBld.onclick = () => { state.selectedBuilding = null; render(); };
    const inspBld = document.getElementById("inspectBuilding3dBtn");
    if (inspBld && state.selectedBuilding) inspBld.onclick = () => openBuilding3DViewerModal(state.selectedBuilding);
    const dirBld = document.getElementById("directionsToBuildingBtn");
    if (dirBld && state.selectedBuilding) dirBld.onclick = () => {
      const b = state.selectedBuilding;
      state.selectedBuilding = null;
      planTrip(state.originPoint, { name: b.name, lat: b.centerLat, lng: b.centerLng });
      render();
    };
    const closePl = document.getElementById("closePlaceBtn");
    if (closePl) closePl.onclick = () => { state.selectedPlace = null; render(); };
    const navPl = document.getElementById("navigateToPlaceBtn");
    if (navPl && state.selectedPlace) navPl.onclick = () => {
      const pl = state.selectedPlace;
      state.selectedPlace = null;
      planTrip(state.originPoint, { name: pl.name, lat: pl.lat, lng: pl.lng });
      render();
    };
    const viewPl = document.getElementById("viewPlaceOnMapBtn");
    if (viewPl && state.selectedPlace) viewPl.onclick = () => {
      state.camera.lat = state.selectedPlace.lat;
      state.camera.lng = state.selectedPlace.lng;
      state.camera.zoom = Math.max(state.camera.zoom, 16.2);
      drawMapCanvas();
      showToast(`Centered on ${state.selectedPlace.name}`);
    };
    const savePl = document.getElementById("savePlaceBtn");
    if (savePl && state.selectedPlace) savePl.onclick = () => {
      const pl = state.selectedPlace;
      state.savedPlaces.unshift({ id: "pl_" + Date.now(), label: pl.name, name: pl.address || pl.municipality || "Marinduque", lat: pl.lat, lng: pl.lng });
      writeJson(KEYS.savedPlaces, state.savedPlaces);
      showToast(`Saved ${pl.name}`);
    };
    const sharePl = document.getElementById("sharePlaceBtn");
    if (sharePl && state.selectedPlace) sharePl.onclick = () => {
      const pl = state.selectedPlace;
      shareTextOrCopy(`MoryonGo · ${pl.name} (${getPlaceCategoryDef(pl.category).titleEn})\n${pl.address || pl.municipality}\nStatus: ${placeStatusLabel(pl.verificationStatus)}\nLocation: ${pl.lat.toFixed(5)}, ${pl.lng.toFixed(5)}`, pl.name);
    };
    const repPl = document.getElementById("reportPlaceInfoBtn");
    if (repPl && state.selectedPlace) repPl.onclick = () => openPlaceCorrectionModal(state.selectedPlace);
    const closeStop = document.getElementById("closeStopBtn");
    if (closeStop) closeStop.onclick = () => { state.selectedStop = null; render(); };
    const clrHi = document.getElementById("clearHighlightBtn");
    if (clrHi) clrHi.onclick = () => { state.highlightedRouteId = null; render(); };
    const dirStop = document.getElementById("directionsToStopBtn");
    if (dirStop && state.selectedStop) dirStop.onclick = () => {
      const dest = { name: state.selectedStop.name, lat: state.selectedStop.lat, lng: state.selectedStop.lng };
      const orig = state.originPoint.name === dest.name ? { name: "Boac Town Center", lat: 13.44661, lng: 121.84173 } : state.originPoint;
      planTrip(orig, dest);
      render();
    };
    const shareStop = document.getElementById("shareSelectedStopBtn");
    if (shareStop && state.selectedStop) shareStop.onclick = () => {
      const s = state.selectedStop;
      const routes = state.routes.filter((r) => r.stopIds.includes(s.id)).map((r) => r.code).join(", ");
      shareTextOrCopy(`MoryonGo · ${s.name} (${s.barangay || "Marinduque"})${routes ? `\nJeepney routes: ${routes}` : ""}\nLocation: ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`, s.name);
    };
    const saveStop = document.getElementById("saveSelectedStopBtn");
    if (saveStop && state.selectedStop) saveStop.onclick = () => {
      const s = state.selectedStop;
      state.savedPlaces.unshift({ id: "pl_" + Date.now(), label: s.name, name: s.barangay || s.name, lat: s.lat, lng: s.lng });
      writeJson(KEYS.savedPlaces, state.savedPlaces);
      showToast(`Saved ${s.name}`);
    };
    document.querySelectorAll("[data-trip-opt]").forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.tripOpt);
        const opt = state.tripOptions[idx];
        if (opt) {
          state.selectedOptionIndex = idx;
          state.activePlan = opt.plan;
          render();
        }
      };
    });
    const sharePlan = document.getElementById("sharePlanBtn");
    if (sharePlan && state.activePlan) sharePlan.onclick = () => {
      shareTextOrCopy(formatShareableTripSteps(state.activePlan), "MoryonGo Jeepney Route");
    };
    const swapPlan = document.getElementById("swapPlanBtn");
    if (swapPlan && state.destinationPoint) swapPlan.onclick = () => { planTrip(state.destinationPoint, state.originPoint); state.isNavigatingTrip = false; state.navStepIndex = 0; render(); };
    const clrPlan = document.getElementById("clearPlanBtn");
    if (clrPlan) clrPlan.onclick = () => { state.activePlan = null; state.tripOptions = []; state.selectedOptionIndex = 0; state.destinationPoint = null; state.isNavigatingTrip = false; state.navStepIndex = 0; render(); };
    const startTripBtn = document.getElementById("startTripBtn");
    if (startTripBtn) startTripBtn.onclick = () => {
      state.isNavigatingTrip = true;
      state.navStepIndex = 0;
      render();
    };
    const startLiveFromTrip = document.getElementById("startLiveGpsFromTripBtn");
    if (startLiveFromTrip) startLiveFromTrip.onclick = () => openLiveMeterSetupModal();
    const stopJourneyBtn = document.getElementById("stopJourneyBtn");
    if (stopJourneyBtn) stopJourneyBtn.onclick = () => { state.isNavigatingTrip = false; render(); };
    const prevStepBtn = document.getElementById("prevStepBtn");
    if (prevStepBtn) prevStepBtn.onclick = () => { if (state.navStepIndex > 0) { state.navStepIndex -= 1; render(); } };
    const nextStepBtn = document.getElementById("nextStepBtn");
    if (nextStepBtn && state.activePlan) nextStepBtn.onclick = () => {
      if (state.navStepIndex < state.activePlan.legs.length - 1) { state.navStepIndex += 1; render(); }
    };
    const arrivedBtn = document.getElementById("arrivedTripBtn");
    if (arrivedBtn) arrivedBtn.onclick = openTripArrivalModal;
    const saveTrip = document.getElementById("saveTripBtn");
    if (saveTrip && state.activePlan) saveTrip.onclick = () => {
      const p = state.activePlan;
      state.savedTrips.unshift({
        id: "tr_" + Date.now(),
        title: `${p.fromName} → ${p.toName}`,
        from: state.originPoint,
        to: state.destinationPoint,
        totalMinutes: p.totalMinutes,
        observedFare: p.totalFare
      });
      writeJson(KEYS.savedTrips, state.savedTrips);
      showToast("Saved trip");
    };

    // Routes & Terminals events
    document.querySelectorAll("[data-routes-view]").forEach((btn) => {
      btn.onclick = () => { state.routesViewMode = btn.dataset.routesView; render(); };
    });
    document.querySelectorAll("[data-route-mode]").forEach((btn) => {
      btn.onclick = () => { state.routesModeFilter = btn.dataset.routeMode; render(); };
    });
    document.querySelectorAll("[data-term-muni]").forEach((btn) => {
      btn.onclick = () => { state.terminalsMuniFilter = btn.dataset.termMuni; render(); };
    });
    document.querySelectorAll(".open-route-details").forEach((btn) => {
      btn.onclick = () => {
        const r = getAllMergedRoutes().find((x) => x.id === btn.dataset.routeId);
        if (r) openRouteDetailsModal(r);
      };
    });
    document.querySelectorAll(".term-show-map").forEach((btn) => {
      btn.onclick = () => {
        const t = getAllTerminalsAndPorts().find((x) => x.id === btn.dataset.termId);
        if (t) {
          state.selectedStop = { id: t.id, name: t.name, lat: t.lat, lng: t.lng, barangay: t.barangay || t.municipality, kind: t.terminalType };
          state.camera.lat = t.lat; state.camera.lng = t.lng; state.camera.zoom = 13.5;
          state.tab = "map"; state.subScreen = null;
          render();
        }
      };
    });
    document.querySelectorAll(".term-directions").forEach((btn) => {
      btn.onclick = () => {
        const t = getAllTerminalsAndPorts().find((x) => x.id === btn.dataset.termId);
        if (t) {
          planTrip(state.originPoint, { name: t.name, lat: t.lat, lng: t.lng });
          state.tab = "map"; state.subScreen = null;
          render();
        }
      };
    });
    document.querySelectorAll("[data-route-filter]").forEach((btn) => {
      btn.onclick = () => { state.routesFilter = btn.dataset.routeFilter; render(); };
    });
    const rSort = document.getElementById("routesSortBtn");
    if (rSort) rSort.onclick = () => {
      state.routesSort = state.routesSort === "nearest" ? "name" : "nearest";
      render();
    };
    const rSearch = document.getElementById("routesSearchInput");
    if (rSearch) rSearch.oninput = () => {
      state.routesSearch = rSearch.value;
      const pos = rSearch.selectionStart;
      render();
      const el = document.getElementById("routesSearchInput");
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    };
    document.querySelectorAll(".toggle-save-route").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.routeId;
        if (state.savedRouteIds.includes(id)) state.savedRouteIds = state.savedRouteIds.filter((x) => x !== id);
        else state.savedRouteIds.unshift(id);
        writeJson(KEYS.savedRoutes, state.savedRouteIds);
        render();
      };
    });
    document.querySelectorAll(".toggle-expand-route").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.routeId;
        state.expandedRouteId = state.expandedRouteId === id ? null : id;
        render();
      };
    });
    document.querySelectorAll("[data-route-dir]").forEach((btn) => {
      btn.onclick = () => {
        const [rid, dir] = btn.dataset.routeDir.split(":");
        state.routeDirBack[rid] = dir === "back";
        render();
      };
    });
    document.querySelectorAll(".share-route-btn").forEach((btn) => {
      btn.onclick = () => {
        const r = getAllMergedRoutes().find((x) => x.id === btn.dataset.routeId);
        if (!r) return;
        const isBack = !!state.routeDirBack[r.id];
        const stops = (r.stopIds || []).map((id) => state.stops.find((s) => s.id === id)?.name || id);
        const seq = (isBack ? [...stops].reverse() : stops).join(" → ");
        shareTextOrCopy(`MoryonGo · ${r.code} ${r.name} (${isBack ? "Back" : "Going"})\nDistance: ${Number(r.distanceKm || 0).toFixed(1)} km\nStops: ${seq}`, `${r.code} ${r.name}`);
      };
    });
    document.querySelectorAll(".view-route-map").forEach((el) => {
      el.onclick = () => {
        const r = getAllMergedRoutes().find((x) => x.id === el.dataset.routeId);
        state.highlightedRouteId = el.dataset.routeId;
        state.activePlan = null;
        state.selectedStop = null;
        state.tab = "map";
        state.subScreen = null;
        if (r?.coords?.length) {
          const mid = r.coords[Math.floor(r.coords.length / 2)];
          state.camera.lat = mid[1]; state.camera.lng = mid[0]; state.camera.zoom = 10.9;
        }
        render();
      };
    });

    // Community events
    document.querySelectorAll("[data-comm-filter]").forEach((b) => {
      b.onclick = () => { state.communityFilter = b.dataset.commFilter; render(); };
    });
    const newPostBtn = document.getElementById("openNewPostBtn");
    if (newPostBtn) newPostBtn.onclick = () => {
      openModal(`
        <div class="row-between"><div class="title-md">New community post</div><button class="back-btn" id="mClose" type="button">✕</button></div>
        <form id="newPostForm" class="stack-10">
          <select id="npKind" class="field-select"><option value="route">Route update</option><option value="terminal">Terminal</option><option value="question">Question</option><option value="general">General</option></select>
          <input id="npTitle" class="field-input" required minlength="4" placeholder="Headline" />
          <textarea id="npBody" class="field-textarea" rows="3" required minlength="4" placeholder="Share a real Marinduque Jeepney or Tricycle update…"></textarea>
          <button class="crimson-btn" type="submit">Publish post</button>
        </form>
      `, () => {
        document.getElementById("mClose").onclick = closeModal;
        document.getElementById("newPostForm").onsubmit = (e) => {
          e.preventDefault();
          state.posts.unshift({
            id: "p_" + Date.now(),
            kind: document.getElementById("npKind").value,
            title: document.getElementById("npTitle").value.trim(),
            body: document.getElementById("npBody").value.trim(),
            authorName: state.driverProfile ? state.driverProfile.driverName : "Marinduque Commuter",
            score: 0,
            comments: []
          });
          writeJson(KEYS.posts, state.posts);
          closeModal();
          showToast("Posted to MoryonGo Community");
          render();
        };
      });
    };
    document.querySelectorAll(".upvote-post").forEach((b) => {
      b.onclick = () => {
        const p = state.posts.find((x) => x.id === b.dataset.postId);
        if (p) { p.score = (p.score || 0) + 1; writeJson(KEYS.posts, state.posts); render(); }
      };
    });

    // Saved events
    const savedHomeBtn = document.getElementById("savedHomeShortcut");
    if (savedHomeBtn) savedHomeBtn.onclick = () => {
      const pl = state.savedPlaces.find((p) => (p.label || "").toLowerCase() === "home");
      if (pl) {
        planTrip(state.originPoint, { name: pl.label, lat: pl.lat, lng: pl.lng });
        state.tab = "map"; state.subScreen = null; render();
      } else {
        state.tab = "map"; state.subScreen = null; state.isPickingOnMap = true; state.pinPickTarget = "Home"; render();
      }
    };
    const savedWorkBtn = document.getElementById("savedWorkShortcut");
    if (savedWorkBtn) savedWorkBtn.onclick = () => {
      const pl = state.savedPlaces.find((p) => (p.label || "").toLowerCase() === "work");
      if (pl) {
        planTrip(state.originPoint, { name: pl.label, lat: pl.lat, lng: pl.lng });
        state.tab = "map"; state.subScreen = null; render();
      } else {
        state.tab = "map"; state.subScreen = null; state.isPickingOnMap = true; state.pinPickTarget = "Work"; render();
      }
    };
    document.querySelectorAll("[data-saved-tab]").forEach((b) => {
      b.onclick = () => { state.savedSubTab = Number(b.dataset.savedTab); render(); };
    });
    const addPlaceBtn = document.getElementById("openAddPlaceBtn");
    if (addPlaceBtn) addPlaceBtn.onclick = () => {
      openModal(`
        <div class="row-between"><div class="title-md">Add saved place</div><button class="back-btn" id="mClose" type="button">✕</button></div>
        <form id="addPlaceForm" class="stack-10">
          <input id="apLabel" class="field-input" required placeholder="Label (e.g. Home, Port, Work)" />
          <select id="apStop" class="field-select">${state.stops.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select>
          <button class="crimson-btn" type="submit">Save place</button>
        </form>
      `, () => {
        document.getElementById("mClose").onclick = closeModal;
        document.getElementById("addPlaceForm").onsubmit = (e) => {
          e.preventDefault();
          const st = state.stops.find((s) => s.id === document.getElementById("apStop").value);
          if (!st) return;
          state.savedPlaces.unshift({ id: "pl_" + Date.now(), label: document.getElementById("apLabel").value.trim(), name: st.name, lat: st.lat, lng: st.lng });
          writeJson(KEYS.savedPlaces, state.savedPlaces);
          closeModal();
          showToast("Saved place");
          render();
        };
      });
    };
    document.querySelectorAll(".del-saved-place").forEach((b) => {
      b.onclick = () => { state.savedPlaces = state.savedPlaces.filter((x) => x.id !== b.dataset.placeId); writeJson(KEYS.savedPlaces, state.savedPlaces); render(); };
    });
    document.querySelectorAll(".open-saved-place").forEach((el) => {
      el.onclick = () => {
        const pl = state.savedPlaces.find((x) => x.id === el.dataset.placeId);
        if (pl) {
          state.selectedStop = state.stops.find((s) => s.name === pl.name) || { id: pl.id, name: pl.label, lat: pl.lat, lng: pl.lng, barangay: pl.name, kind: "saved" };
          state.camera.lat = pl.lat; state.camera.lng = pl.lng; state.camera.zoom = 12.0;
          state.tab = "map"; state.subScreen = null; render();
        }
      };
    });
    document.querySelectorAll(".del-saved-trip").forEach((b) => {
      b.onclick = () => { state.savedTrips = state.savedTrips.filter((x) => x.id !== b.dataset.tripId); writeJson(KEYS.savedTrips, state.savedTrips); render(); };
    });
    document.querySelectorAll(".open-saved-trip").forEach((el) => {
      el.onclick = () => {
        const tr = state.savedTrips.find((x) => x.id === el.dataset.tripId);
        if (tr && tr.from && tr.to) { planTrip(tr.from, tr.to); state.tab = "map"; state.subScreen = null; render(); }
      };
    });
    document.querySelectorAll(".rename-saved-route").forEach((b) => {
      b.onclick = () => {
        const rid = b.dataset.routeId;
        const r = state.routes.find((x) => x.id === rid);
        const cur = (state.savedRouteAliases || {})[rid] || (r ? r.name : "");
        const next = window.prompt("Rename saved route:", cur);
        if (next && next.trim()) {
          state.savedRouteAliases[rid] = next.trim().slice(0, 120);
          writeJson(KEYS.savedRouteAliases, state.savedRouteAliases);
          showToast("Renamed saved route");
          render();
        }
      };
    });
    document.querySelectorAll(".rename-saved-trip").forEach((b) => {
      b.onclick = () => {
        const tr = state.savedTrips.find((x) => x.id === b.dataset.tripId);
        if (!tr) return;
        const next = window.prompt("Rename saved trip:", tr.title);
        if (next && next.trim()) {
          tr.title = next.trim().slice(0, 120);
          writeJson(KEYS.savedTrips, state.savedTrips);
          showToast("Renamed saved trip");
          render();
        }
      };
    });
    const savedRecSwitch = document.getElementById("savedRecordRecentsSwitch");
    if (savedRecSwitch) savedRecSwitch.onclick = () => {
      state.prefs.recordRecentDestinations = state.prefs.recordRecentDestinations === false;
      writeJson(KEYS.prefs, state.prefs);
      render();
    };
    const clearRecBtn = document.getElementById("clearAllRecentsBtn");
    if (clearRecBtn) clearRecBtn.onclick = () => {
      state.recentDestinations = [];
      writeJson(KEYS.recentDestinations, []);
      showToast("Cleared recent destinations");
      render();
    };
    document.querySelectorAll(".open-recent-dest").forEach((el) => {
      el.onclick = () => {
        const d = (state.recentDestinations || []).find((x) => x.id === el.dataset.recentId);
        if (d) { planTrip(state.originPoint, { name: d.name, lat: d.lat, lng: d.lng }); state.tab = "map"; state.subScreen = null; render(); }
      };
    });
    document.querySelectorAll(".del-recent-dest").forEach((b) => {
      b.onclick = () => {
        state.recentDestinations = (state.recentDestinations || []).filter((x) => x.id !== b.dataset.recentId);
        writeJson(KEYS.recentDestinations, state.recentDestinations);
        render();
      };
    });

    // More & Subscreens events
    document.querySelectorAll("[data-pref-key]").forEach((b) => {
      b.onclick = () => {
        state.prefs[b.dataset.prefKey] = b.dataset.prefVal;
        writeJson(KEYS.prefs, state.prefs);
        render();
      };
    });
    document.querySelectorAll("[data-fav-muni]").forEach((b) => {
      b.onclick = () => {
        const m = b.dataset.favMuni;
        const cur = state.prefs.favoriteMunicipalities || [];
        state.prefs.favoriteMunicipalities = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m];
        writeJson(KEYS.prefs, state.prefs);
        render();
      };
    });
    const moreRecSwitch = document.getElementById("moreRecordRecentsSwitch");
    if (moreRecSwitch) moreRecSwitch.onclick = () => {
      state.prefs.recordRecentDestinations = state.prefs.recordRecentDestinations === false;
      writeJson(KEYS.prefs, state.prefs);
      render();
    };
    const hcSwitch = document.getElementById("highContrastSwitch");
    if (hcSwitch) hcSwitch.onclick = () => { state.prefs.highContrast = !state.prefs.highContrast; writeJson(KEYS.prefs, state.prefs); render(); };

    const moreDash = document.getElementById("moreLiveDashboardCard");
    if (moreDash) moreDash.onclick = () => { state.subScreen = "live_dashboard"; render(); };
    const moreOffline = document.getElementById("moreOfflineMapsCard");
    if (moreOffline) moreOffline.onclick = () => { state.subScreen = "offline_maps"; render(); };
    const moreDrv = document.getElementById("moreDriverPortalCard");
    if (moreDrv) moreDrv.onclick = () => { state.subScreen = "driver_portal"; render(); };
    document.querySelectorAll("[data-open-sub]").forEach((b) => {
      b.onclick = () => { state.subScreen = b.dataset.openSub; render(); };
    });
    document.querySelectorAll("[data-open-info]").forEach((b) => {
      b.onclick = () => { state.infoTopic = b.dataset.openInfo; state.subScreen = "info"; render(); };
    });

    // Phase 6 Offline Maps Sub-Screen events
    const offSyncBtn = document.getElementById("offlineSyncDirBtn");
    if (offSyncBtn) offSyncBtn.onclick = () => { savePublicOfflineDirectorySnapshot(); showToast("Offline public directory refreshed"); render(); };
    const offClearBtn = document.getElementById("offlineClearAllBtn");
    if (offClearBtn) offClearBtn.onclick = () => {
      if (window.confirm("Clear downloaded offline map tiles, cached directory, and recent destinations?")) {
        clearAllOfflineWebData();
      }
    };
    document.querySelectorAll(".off-start-reg").forEach((b) => { b.onclick = () => startOfflineRegionDownload(b.dataset.regId); });
    document.querySelectorAll(".off-pause-reg").forEach((b) => { b.onclick = () => pauseOfflineRegionDownload(b.dataset.regId); });
    document.querySelectorAll(".off-del-reg").forEach((b) => { b.onclick = () => deleteOfflineRegion(b.dataset.regId); });

    // Live Transport Dashboard events
    const dSearch = document.getElementById("dashSearchInput");
    if (dSearch) dSearch.oninput = () => {
      state.dashSearch = dSearch.value;
      const pos = dSearch.selectionStart;
      render();
      const el = document.getElementById("dashSearchInput");
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    };
    document.querySelectorAll("[data-dash-mode]").forEach((b) => { b.onclick = () => { state.dashModeFilter = b.dataset.dashMode; render(); }; });
    document.querySelectorAll("[data-dash-muni]").forEach((b) => { b.onclick = () => { state.dashMuniFilter = b.dataset.dashMuni; render(); }; });
    document.querySelectorAll("[data-dash-status]").forEach((b) => { b.onclick = () => { state.dashStatusFilter = b.dataset.dashStatus; render(); }; });
    document.querySelectorAll("[data-dash-live-status]").forEach((b) => { b.onclick = () => { state.dashLiveStatusFilter = b.dataset.dashLiveStatus; render(); }; });
    document.querySelectorAll("[data-dash-tab]").forEach((b) => { b.onclick = () => { state.dashTab = b.dataset.dashTab; render(); }; });
    document.querySelectorAll("[data-monitor-role]").forEach((b) => {
      b.onclick = () => {
        state.monitorRole = b.dataset.monitorRole === "authorized_monitor" ? "authorized_monitor" : "commuter";
        writeJson(KEYS.monitorRole, state.monitorRole);
        render();
      };
    });
    document.querySelectorAll("[data-select-session]").forEach((el) => {
      el.onclick = (e) => {
        if (e.target && e.target.closest(".dash-zoom-session")) return;
        state.dashSelectedSessionId = el.dataset.selectSession;
        render();
      };
    });
    document.querySelectorAll(".dash-zoom-session").forEach((b) => {
      b.onclick = () => {
        const sess = getLiveSessionsForMonitor().find((s) => s.sessionId === b.dataset.zoomSession);
        if (sess) {
          state.followUserLocation = false;
          state.mapLayers.live_shared_locations = true;
          persistMapLayerPrefs();
          state.camera.lat = sess.latitude;
          state.camera.lng = sess.longitude;
          state.camera.zoom = 14.5;
          state.subScreen = null;
          state.tab = "map";
          showToast(`Focused on ${sess.displayName}`);
          render();
        }
      };
    });
    const purgeBtn = document.getElementById("dashPurgeHistoryBtn");
    if (purgeBtn) purgeBtn.onclick = purgeExpiredTrackingHistory;
    document.querySelectorAll(".dash-replay-history").forEach((b) => {
      b.onclick = () => {
        const rec = state.trackingHistory.find((h) => h.sessionId === b.dataset.histId);
        if (rec && rec.sampledPath?.length) {
          state.replayedTripId = rec.sessionId;
          state.subScreen = null;
          state.tab = "map";
          const p0 = rec.sampledPath[0];
          state.camera.lat = p0.lat; state.camera.lng = p0.lng; state.camera.zoom = 13.5;
          render();
        }
      };
    });
    document.querySelectorAll(".dash-del-history").forEach((b) => {
      b.onclick = () => {
        state.trackingHistory = state.trackingHistory.filter((h) => h.sessionId !== b.dataset.histId);
        writeJson(KEYS.trackingHistory, state.trackingHistory);
        showToast("Deleted journey from history");
        render();
      };
    });
    const dStartMeter = document.getElementById("dashStartMeterBtn");
    if (dStartMeter) dStartMeter.onclick = () => {
      state.subScreen = null;
      state.tab = "map";
      render();
      if (state.liveMeter.status === "idle") openLiveMeterSetupModal();
    };
    document.querySelectorAll(".dash-replay-trip").forEach((b) => {
      b.onclick = () => {
        const tr = state.recordedGpsTrips.find((x) => x.id === b.dataset.tripId);
        if (tr) {
          state.replayedTripId = tr.id;
          state.subScreen = null;
          state.tab = "map";
          if (tr.points?.length) {
            const p0 = tr.points[0];
            state.camera.lat = p0.lat; state.camera.lng = p0.lng; state.camera.zoom = 13.5;
          }
          render();
        }
      };
    });
    document.querySelectorAll(".dash-del-trip").forEach((b) => {
      b.onclick = () => {
        state.recordedGpsTrips = state.recordedGpsTrips.filter((x) => x.id !== b.dataset.tripId);
        writeJson(KEYS.gpsTrips, state.recordedGpsTrips);
        render();
      };
    });
    const dAddRoute = document.getElementById("dashAddRouteBtn");
    if (dAddRoute) dAddRoute.onclick = openAdminRouteModal;
    const dAddTerm = document.getElementById("dashAddTermBtn");
    if (dAddTerm) dAddTerm.onclick = openAdminTerminalModal;
    document.querySelectorAll("[data-route-status]").forEach((b) => {
      b.onclick = () => {
        const [rid, nextStatus] = b.dataset.routeStatus.split(":");
        const r = state.adminRoutes.find((x) => x.id === rid);
        if (r) {
          r.verificationStatus = nextStatus;
          writeJson(KEYS.adminRoutes, state.adminRoutes);
          appendAuditLog("STATUS_UPDATE", "transport_route", r.id, `Updated ${r.code} status to ${nextStatus}`);
          render();
        }
      };
    });
    document.querySelectorAll(".dash-del-route").forEach((b) => {
      b.onclick = () => {
        const r = state.adminRoutes.find((x) => x.id === b.dataset.routeId);
        state.adminRoutes = state.adminRoutes.filter((x) => x.id !== b.dataset.routeId);
        writeJson(KEYS.adminRoutes, state.adminRoutes);
        if (r) appendAuditLog("DELETE", "transport_route", r.id, `Deleted route ${r.code} (${r.name})`);
        render();
      };
    });
    const dAddPlace = document.getElementById("dashAddPlaceBtn");
    if (dAddPlace) dAddPlace.onclick = openAdminPlaceModal;
    const dDedupePl = document.getElementById("dashDedupePlacesBtn");
    if (dDedupePl) dDedupePl.onclick = () => {
      const before = state.adminPlaces.length;
      const seen = new Set();
      state.adminPlaces = state.adminPlaces.filter((p) => {
        const k = `${(p.name || "").toLowerCase().trim()}_${Math.round(p.lat * 1000)}_${Math.round(p.lng * 1000)}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      writeJson(KEYS.adminPlaces, state.adminPlaces);
      const removed = before - state.adminPlaces.length;
      appendAuditLog("DEDUPLICATE", "place", "admin_places", `Removed ${removed} duplicate admin place records`);
      showToast(removed > 0 ? `Removed ${removed} duplicate place(s)` : "No duplicate admin places found");
      render();
    };
    document.querySelectorAll("[data-review-corr]").forEach((b) => {
      b.onclick = () => {
        const [cid, nextStatus] = b.dataset.reviewCorr.split(":");
        const c = state.placeCorrections.find((x) => x.id === cid);
        if (c) {
          c.status = nextStatus;
          writeJson(KEYS.placeCorrections, state.placeCorrections);
          appendAuditLog("REVIEW_CORRECTION", "place", c.placeId, `${nextStatus.toUpperCase()} correction for ${c.placeName}`);
          render();
        }
      };
    });
    document.querySelectorAll(".dash-del-place").forEach((b) => {
      b.onclick = () => {
        const p = state.adminPlaces.find((x) => x.id === b.dataset.placeId);
        state.adminPlaces = state.adminPlaces.filter((x) => x.id !== b.dataset.placeId);
        writeJson(KEYS.adminPlaces, state.adminPlaces);
        if (p) appendAuditLog("DELETE", "place", p.id, `Deleted verified place ${p.name}`);
        render();
      };
    });
    document.querySelectorAll(".dash-del-term").forEach((b) => {
      b.onclick = () => {
        const t = state.adminTerminals.find((x) => x.id === b.dataset.termId);
        state.adminTerminals = state.adminTerminals.filter((x) => x.id !== b.dataset.termId);
        writeJson(KEYS.adminTerminals, state.adminTerminals);
        if (t) appendAuditLog("DELETE", "transport_terminal", t.id, `Deleted terminal ${t.name}`);
        render();
      };
    });

    // Fare Guide read-only events
    document.querySelectorAll("[data-fg-cat]").forEach((b) => { b.onclick = () => { state.prefs.fareType = b.dataset.fgCat; writeJson(KEYS.prefs, state.prefs); render(); }; });
    document.querySelectorAll("[data-fg-mode]").forEach((b) => { b.onclick = () => { state.fareGuideMode = b.dataset.fgMode; render(); }; });
    document.querySelectorAll("[data-fg-tab]").forEach((b) => { b.onclick = () => { state.fareGuideTab = b.dataset.fgTab; render(); }; });
    document.querySelectorAll("[data-fg-muni]").forEach((b) => { b.onclick = () => { state.fareGuideMuni = b.dataset.fgMuni; render(); }; });
    const fgSearch = document.getElementById("fgSearchInput");
    if (fgSearch) fgSearch.oninput = () => {
      state.fareGuideSearch = fgSearch.value;
      const pos = fgSearch.selectionStart;
      render();
      const el = document.getElementById("fgSearchInput");
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    };
    const fgDrv = document.getElementById("fgOpenDriverBtn");
    if (fgDrv) fgDrv.onclick = () => { state.subScreen = "driver_portal"; render(); };

    // Driver Portal events
    document.querySelectorAll("[data-vtype]").forEach((b) => {
      b.onclick = () => { state._draftVehicle = b.dataset.vtype; render(); };
    });
    const drvForm = document.getElementById("driverRegForm");
    if (drvForm) drvForm.onsubmit = (e) => {
      e.preventDefault();
      const vt = document.getElementById("drvVehicleType").value;
      if (!isAllowedMode(vt)) return;
      state.driverProfile = {
        driverName: document.getElementById("drvName").value.trim(),
        vehicleType: vt,
        bodyNumber: document.getElementById("drvBody").value.trim(),
        plateNumber: document.getElementById("drvPlate").value.trim(),
        municipality: document.getElementById("drvMuni").value,
        routeOrToda: document.getElementById("drvRoute").value.trim(),
        status: "active"
      };
      state.editingDriver = false;
      state._draftVehicle = null;
      writeJson(KEYS.driver, state.driverProfile);
      showToast(`${modeLabel(vt)} operator profile saved`);
      render();
    };
    const cDrv = document.getElementById("cancelDrvEdit");
    if (cDrv) cDrv.onclick = () => { state.editingDriver = false; render(); };
    const eDrv = document.getElementById("editDrvBtn");
    if (eDrv) eDrv.onclick = () => { state.editingDriver = true; render(); };
    const lDrv = document.getElementById("leaveDrvBtn");
    if (lDrv) lDrv.onclick = () => { state.driverProfile = null; state.editingDriver = false; writeJson(KEYS.driver, null); showToast("Driver mode deactivated"); render(); };
    const pbBrgy = document.getElementById("openPubBrgyModal");
    if (pbBrgy) pbBrgy.onclick = () => openPublishFareModal("barangay");
    const pbRoute = document.getElementById("openPubRouteModal");
    if (pbRoute) pbRoute.onclick = () => openPublishFareModal("route");
    document.querySelectorAll(".del-fare-btn").forEach((b) => {
      b.onclick = () => {
        if (!state.driverProfile) return;
        state.fareReports = state.fareReports.filter((f) => f.id !== b.dataset.fareId);
        writeJson(KEYS.fares, state.fareReports);
        showToast("Removed published fare");
        render();
      };
    });

    // SANI events
    const saniForm = document.getElementById("saniForm");
    if (saniForm) saniForm.onsubmit = (e) => {
      e.preventDefault();
      const inp = document.getElementById("saniInput");
      if (inp && inp.value.trim()) { handleSaniQuery(inp.value.trim()); }
    };
    document.querySelectorAll(".sani-chip").forEach((b) => { b.onclick = () => handleSaniQuery(b.textContent.trim()); });
    document.querySelectorAll(".sani-show-plan").forEach((b) => {
      b.onclick = () => {
        const m = state.saniMessages.find((x) => x.id === b.dataset.msgId);
        if (m?.plan) { state.activePlan = m.plan; state.subScreen = null; state.tab = "map"; render(); }
      };
    });

    // Report Ride & Issue forms
    const rrForm = document.getElementById("rideReportForm");
    if (rrForm) rrForm.onsubmit = (e) => {
      e.preventDefault();
      state.rideReports.unshift({
        id: "rr_" + Date.now(),
        kind: document.getElementById("rrKind").value,
        bodyNumber: document.getElementById("rrBody").value.trim(),
        routeName: document.getElementById("rrRoute").value.trim(),
        location: document.getElementById("rrLoc").value.trim(),
        description: document.getElementById("rrDesc").value.trim()
      });
      writeJson(KEYS.rideReports, state.rideReports);
      showToast("Ride report saved");
      render();
    };
    const riForm = document.getElementById("routeIssueForm");
    if (riForm) riForm.onsubmit = (e) => {
      e.preventDefault();
      const rid = document.getElementById("riRoute").value;
      const rObj = state.routes.find((r) => r.id === rid);
      state.routeIssues.unshift({
        id: "ri_" + Date.now(),
        routeId: rid || null,
        routeName: rObj ? rObj.name : "General",
        category: document.getElementById("riCat").value,
        message: document.getElementById("riMsg").value.trim()
      });
      writeJson(KEYS.routeIssues, state.routeIssues);
      showToast("Route issue report submitted");
      render();
    };
  }

  function syncUrlPath() {
    const p = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
    state.subScreen = null;
    if (p === "routes") state.tab = "routes";
    else if (p === "community") state.tab = "community";
    else if (p === "saved") state.tab = "saved";
    else if (p === "more") state.tab = "more";
    else if (p === "fare") { state.tab = "more"; state.subScreen = "fare_guide"; }
    else if (p === "driver" || p === "driver-portal") { state.tab = "more"; state.subScreen = "driver_portal"; }
    else if (p === "dashboard" || p === "live-dashboard") { state.tab = "more"; state.subScreen = "live_dashboard"; }
    else if (p === "offline" || p === "offline-maps") { state.tab = "more"; state.subScreen = "offline_maps"; }
    else if (p === "more/sani" || p === "sani") { state.tab = "more"; state.subScreen = "sani"; }
    else state.tab = "map";
  }

  async function fetchWeather() {
    try {
      const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=13.4466&longitude=121.8417&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code");
      const json = await res.json();
      const temp = json?.current?.temperature_2m;
      const hum = json?.current?.relative_humidity_2m;
      const wind = json?.current?.wind_speed_10m;
      const code = json?.current?.weather_code;
      const cond = code === 0 ? "Clear sky" : (code <= 3 ? "Partly cloudy" : (code >= 61 ? "Rain showers" : "Cloudy"));
      if (typeof temp === "number") {
        state.weather = { tempC: temp, condition: cond, humidity: typeof hum === "number" ? Math.round(hum) : null, windKmh: typeof wind === "number" ? wind : null };
        if (state.tab === "map" && !state.subScreen) render();
      }
    } catch (_) {}
  }

  async function boot() {
    loadPersisted();
    hydrateOfflineDirectoryIfNeeded();
    syncUrlPath();
    applyThemeAndPrefs();

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.onclick = () => {
        state.tab = btn.dataset.tab;
        state.subScreen = null;
        const nextUrl = state.tab === "map" ? "/" : `/${state.tab}`;
        if (window.location.pathname !== nextUrl) window.history.pushState({}, "", nextUrl);
        render();
      };
    });
    window.addEventListener("popstate", () => { syncUrlPath(); render(); });
    const onViewportResize = () => {
      if (!state.subScreen && state.tab === "map") requestAnimationFrame(drawMapCanvas);
    };
    window.addEventListener("resize", onViewportResize);
    window.addEventListener("orientationchange", () => setTimeout(onViewportResize, 120));
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", onViewportResize);
    }
    window.addEventListener("online", () => {
      state.isOffline = false;
      state.connectionState = "online";
      if (state.liveMeter.status === "disconnected") {
        state.liveMeter.status = "tracking";
        state.liveMeter.queuedOfflineUpdates = 0;
        state.liveMeter.syncWritesCount += 1;
        saveLiveCheckpoint();
      }
      savePublicOfflineDirectorySnapshot();
      render();
    });
    window.addEventListener("offline", () => {
      state.isOffline = true;
      state.connectionState = "offline";
      if (state.liveMeter.status === "tracking") {
        state.liveMeter.status = "disconnected";
        saveLiveCheckpoint();
      }
      render();
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (state.isPickingOnMap) { state.isPickingOnMap = false; render(); }
        else if (state.isMapFullscreen) { state.isMapFullscreen = false; render(); }
      }
    });

    try {
      const [tRes, bRes] = await Promise.all([fetch("/data/moryongo_data.json"), fetch("/data/barangays.json")]);
      const transit = await tRes.json();
      const brgy = await bRes.json();
      state.stops = transit.stops || [];
      state.routes = (transit.routes || []).map((r) => ({ ...r, mode: "jeepney", fareRegular: null }));
      state.municipalities = brgy.municipalities || [];
      state.allBarangays = state.municipalities.flatMap((m) => m.barangays || []);
      savePublicOfflineDirectorySnapshot();
    } catch (_) {
      if (!hydrateOfflineDirectoryIfNeeded()) {
        showToast("Could not load Marinduque data");
      }
    }
    render();
    fetchWeather();
  }

  boot();
})();
