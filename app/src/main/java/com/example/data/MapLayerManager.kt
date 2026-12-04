package com.example.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.tan

/**
 * Supported MoryonGo base map styles.
 * Keys ("osm", "satellite", "night", "parchment") are strictly preserved for
 * backward compatibility with existing Firestore user profiles & security rules.
 */
enum class MapBaseStyle(
    val id: String,
    val titleEn: String,
    val titleFil: String,
    val shortTag: String,
    val subtitleEn: String,
    val subtitleFil: String,
    val attribution: String,
    val supports3DBuildings: Boolean,
    val usesNetworkTiles: Boolean
) {
    STREET(
        id = "osm",
        titleEn = "Street Map",
        titleFil = "Kalsada (Default)",
        shortTag = "STREET",
        subtitleEn = "Roads, towns & OSM 3D buildings",
        subtitleFil = "Mga kalsada, bayan at 3D gusali",
        attribution = "© Esri · © OpenStreetMap contributors",
        supports3DBuildings = true,
        usesNetworkTiles = true
    ),
    SATELLITE(
        id = "satellite",
        titleEn = "Satellite",
        titleFil = "Satellite",
        shortTag = "SAT",
        subtitleEn = "Real Esri aerial imagery & labels",
        subtitleFil = "Tunay na kuha mula sa himpapawid",
        attribution = "© Esri World Imagery · Maxar · Earthstar",
        supports3DBuildings = false,
        usesNetworkTiles = true
    ),
    NIGHT(
        id = "night",
        titleEn = "Night Mode",
        titleFil = "Gabi (Low-Glare)",
        shortTag = "NIGHT",
        subtitleEn = "Dedicated dark low-glare map",
        subtitleFil = "Madilim na mapa para sa gabi",
        attribution = "© Esri Dark Gray Canvas · © CARTO",
        supports3DBuildings = true,
        usesNetworkTiles = true
    ),
    ISLAND(
        id = "parchment",
        titleEn = "Island Map",
        titleFil = "Mapa ng Isla",
        shortTag = "ISLAND",
        subtitleEn = "Lightweight Marinduque corridor view",
        subtitleFil = "Magaang mapa ng buong Marinduque",
        attribution = "MoryonGo Marinduque Vector · PSGC",
        supports3DBuildings = false,
        usesNetworkTiles = false
    );

    companion object {
        fun fromId(id: String?): MapBaseStyle =
            entries.firstOrNull { it.id == id } ?: STREET
    }
}

enum class MapLayerGroup(val titleEn: String, val titleFil: String) {
    COMMUTER("Commuter Overlays", "Mga Layer ng Commuter"),
    PLACES("Places & Establishments", "Mga Lugar at Negosyo"),
    GEOGRAPHY("Buildings & Geography", "Mga Gusali at Heograpiya")
}

/**
 * Centralized registry of all commuter, places, building & geographic map overlays,
 * ordered deterministically by [zOrder].
 * Preserves all existing 8 commuter layers and adds 18 optional environment & places layers.
 */
enum class MapLayerId(
    val key: String,
    val zOrder: Int,
    val defaultEnabled: Boolean,
    val isOptionalOverlay: Boolean,
    val group: MapLayerGroup,
    val titleEn: String,
    val titleFil: String,
    val descriptionEn: String,
    val descriptionFil: String,
    val linkedPlaceCategory: PlaceCategory? = null,
    val linkedEnvFeature: EnvironmentFeatureType? = null
) {
    // --- Geographic Environment & Boundaries (zOrder 4..18) ---
    PARKS_NATURAL(
        key = "parks_natural",
        zOrder = 4,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Parks & Natural Features",
        titleFil = "Mga Parke at Kalikasan",
        descriptionEn = "OSM parks, forests, mountains, waterfalls & springs",
        descriptionFil = "Mga parke, gubat, bundok, talon at bukal (OSM)",
        linkedEnvFeature = EnvironmentFeatureType.PARK_NATURAL
    ),
    COASTLINES_BEACHES(
        key = "coastlines_beaches",
        zOrder = 6,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Coastlines & Beaches",
        titleFil = "Baybayin at Beach",
        descriptionEn = "Marinduque shoreline, beaches, bays & coastal features",
        descriptionFil = "Mga baybayin, beach at dalampasigan (OSM)",
        linkedEnvFeature = EnvironmentFeatureType.COASTLINE_BEACH
    ),
    RIVERS_WATERWAYS(
        key = "rivers_waterways",
        zOrder = 8,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Rivers & Waterways",
        titleFil = "Mga Ilog at Daluyan",
        descriptionEn = "Mapped rivers, streams & waterways across Marinduque",
        descriptionFil = "Mga ilog at sapa sa buong Marinduque (OSM)",
        linkedEnvFeature = EnvironmentFeatureType.RIVER_WATERWAY
    ),
    MUNICIPALITY_BOUNDARIES(
        key = "municipality_boundaries",
        zOrder = 10,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Municipality Boundaries",
        titleFil = "Hangganan ng 6 na Bayan",
        descriptionEn = "Boac, Mogpog, Gasan, Buenavista, Torrijos & Santa Cruz",
        descriptionFil = "Boac, Mogpog, Gasan, Buenavista, Torrijos at Santa Cruz"
    ),
    BARANGAY_BOUNDARIES(
        key = "barangay_boundaries",
        zOrder = 12,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Barangay Boundaries",
        titleFil = "Hangganan ng Barangay",
        descriptionEn = "Available OSM barangay borders (unmapped areas never fabricated)",
        descriptionFil = "Mga hangganan ng barangay mula sa OSM",
        linkedEnvFeature = EnvironmentFeatureType.BARANGAY_BOUNDARY
    ),
    ROADS_STREETS(
        key = "roads_streets",
        zOrder = 15,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Roads & Streets",
        titleFil = "Mga Kalsada at Kalye",
        descriptionEn = "Mapped island roads & town street network overlay",
        descriptionFil = "Mga pangunahing kalsada at kalye sa bayan (OSM)",
        linkedEnvFeature = EnvironmentFeatureType.ROAD_STREET
    ),
    RESIDENTIAL_BUILDINGS(
        key = "residential_buildings",
        zOrder = 17,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Residential Building Footprints",
        titleFil = "Mga Bahay (Anonymous Outlines)",
        descriptionEn = "Anonymous OSM residential outlines only (no personal info)",
        descriptionFil = "Outline ng gusali lang — walang pribadong pangalan"
    ),
    COMMERCIAL_BUILDINGS(
        key = "commercial_buildings",
        zOrder = 18,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.GEOGRAPHY,
        titleEn = "Commercial & Public Footprints",
        titleFil = "Mga Gusaling Komersyal at Publiko",
        descriptionEn = "Mapped shops, civic halls, schools & commercial footprints",
        descriptionFil = "Mga gusaling pangnegosyo at pampubliko (OSM)"
    ),

    // --- Core Preserved Commuter Overlays (zOrder 20..70) ---
    JEEPNEY_ROUTES(
        key = "jeepney_routes",
        zOrder = 20,
        defaultEnabled = true,
        isOptionalOverlay = false,
        group = MapLayerGroup.COMMUTER,
        titleEn = "Jeepney Routes",
        titleFil = "Mga Ruta ng Jeepney",
        descriptionEn = "Color-coded verified island highway routes",
        descriptionFil = "Mga kulay na linya ng highway sa isla"
    ),
    BARANGAY_INFO(
        key = "barangay_info",
        zOrder = 30,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.COMMUTER,
        titleEn = "Barangay Information",
        titleFil = "Impormasyon ng Barangay",
        descriptionEn = "218 PSGC barangay labels & quick town zoom",
        descriptionFil = "218 PSGC barangay at mabilis na paghahanap"
    ),
    ALL_STOPS(
        key = "all_stops",
        zOrder = 40,
        defaultEnabled = true,
        isOptionalOverlay = false,
        group = MapLayerGroup.COMMUTER,
        titleEn = "All Stops",
        titleFil = "Lahat ng Sakayan",
        descriptionEn = "Terminals, ports, landmarks & barangay stops",
        descriptionFil = "Mga terminal, pantalan, at sakayan sa barangay"
    ),
    PORTS_TERMINALS(
        key = "ports_terminals",
        zOrder = 50,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.COMMUTER,
        titleEn = "Ports & Terminals",
        titleFil = "Mga Pantalan at Terminal",
        descriptionEn = "Seaports, jeepney terminals & TODA hubs",
        descriptionFil = "Pantalan, jeepney terminal at TODA hub"
    ),

    // --- 10 Places & Establishments Category Layers (zOrder 52..59) ---
    PLACES_FOOD(
        key = "places_food",
        zOrder = 52,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Restaurants & Food",
        titleFil = "Kainan at Restaurant",
        descriptionEn = "Restaurants, carinderias, cafés, bakeries & food stalls",
        descriptionFil = "Mga kainan, cafe, panaderya at karinderya",
        linkedPlaceCategory = PlaceCategory.FOOD_DINING
    ),
    PLACES_SHOPPING(
        key = "places_shopping",
        zOrder = 53,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Shopping & Markets",
        titleFil = "Pamilihan at Tindahan",
        descriptionEn = "Public markets, groceries, hardware & retail shops",
        descriptionFil = "Palengke, grocery, hardware at mga tindahan",
        linkedPlaceCategory = PlaceCategory.SHOPPING_MARKETS
    ),
    PLACES_GOVERNMENT(
        key = "places_government",
        zOrder = 54,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Government Offices",
        titleFil = "Tanggapan ng Gobyerno",
        descriptionEn = "Capitol, municipal/barangay halls, police & fire stations",
        descriptionFil = "Kapitolyo, munisipyo, barangay hall, pulisya at bumbero",
        linkedPlaceCategory = PlaceCategory.GOVERNMENT
    ),
    PLACES_HEALTH(
        key = "places_health",
        zOrder = 55,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Hospitals & Health Facilities",
        titleFil = "Ospital at Kalusugan",
        descriptionEn = "Hospitals, RHUs, clinics, dental & pharmacies",
        descriptionFil = "Ospital, RHU, klinika at mga botika",
        linkedPlaceCategory = PlaceCategory.HEALTH
    ),
    PLACES_EDUCATION(
        key = "places_education",
        zOrder = 56,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Schools & Education",
        titleFil = "Paaralan at Edukasyon",
        descriptionEn = "Public & private schools, colleges, MarSU & libraries",
        descriptionFil = "Mga paaralan, kolehiyo, unibersidad at aklatan",
        linkedPlaceCategory = PlaceCategory.EDUCATION
    ),
    PLACES_TRANSPORT(
        key = "places_transport",
        zOrder = 56,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Transportation & Terminals",
        titleFil = "Transportasyon at Terminal",
        descriptionEn = "Ports, terminals, fuel stations, parking & airport",
        descriptionFil = "Pantalan, terminal, gasolinahan at paliparan",
        linkedPlaceCategory = PlaceCategory.TRANSPORTATION
    ),
    PLACES_TOURISM(
        key = "places_tourism",
        zOrder = 57,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Tourism & Attractions",
        titleFil = "Turismo at Pasyalan",
        descriptionEn = "Beaches, landmarks, museums, churches & waterfalls",
        descriptionFil = "Mga beach, simbahan, museo, talon at pasyalan",
        linkedPlaceCategory = PlaceCategory.TOURISM
    ),
    PLACES_HOTELS(
        key = "places_hotels",
        zOrder = 58,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Hotels & Resorts",
        titleFil = "Hotel at Resort",
        descriptionEn = "Resorts, hotels, inns & guesthouses",
        descriptionFil = "Mga resort, hotel, inn at tuluyan",
        linkedPlaceCategory = PlaceCategory.HOTELS_RESORTS
    ),
    PLACES_BANKS(
        key = "places_banks",
        zOrder = 58,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Banks & ATMs",
        titleFil = "Bangko at ATM",
        descriptionEn = "Banks, ATMs & remittance centers",
        descriptionFil = "Mga bangko, ATM at padala center",
        linkedPlaceCategory = PlaceCategory.BANKS_ATMS
    ),
    PLACES_SERVICES(
        key = "places_services",
        zOrder = 59,
        defaultEnabled = false,
        isOptionalOverlay = true,
        group = MapLayerGroup.PLACES,
        titleEn = "Other Public Services",
        titleFil = "Iba Pang Serbisyo",
        descriptionEn = "Telecom, repair, laundry, water & public amenities",
        descriptionFil = "Telecom, repair, laundry, water refilling at iba pa",
        linkedPlaceCategory = PlaceCategory.OTHER_SERVICES
    ),

    // --- Active Journey, Saved Places & Authorized Live Beacons (zOrder 60..70) ---
    ACTIVE_JOURNEY(
        key = "active_journey",
        zOrder = 60,
        defaultEnabled = true,
        isOptionalOverlay = true,
        group = MapLayerGroup.COMMUTER,
        titleEn = "My Active Journey",
        titleFil = "Aking Kasalukuyang Biyahe",
        descriptionEn = "Active planned route, live GPS trail & destination progress",
        descriptionFil = "Napiling ruta, live GPS trail at progreso ng biyahe"
    ),
    SAVED_PLACES(
        key = "saved_places",
        zOrder = 65,
        defaultEnabled = true,
        isOptionalOverlay = true,
        group = MapLayerGroup.COMMUTER,
        titleEn = "Saved Places",
        titleFil = "Mga Naka-save na Lugar",
        descriptionEn = "Saved Home, Work & bookmarked destinations",
        descriptionFil = "Naka-save na Bahay, Trabaho at paboritong lugar"
    ),
    LIVE_SHARED_LOCATIONS(
        key = "live_shared_locations",
        zOrder = 70,
        defaultEnabled = true,
        isOptionalOverlay = true,
        group = MapLayerGroup.COMMUTER,
        titleEn = "Live GPS Locations",
        titleFil = "Live na Lokasyon ng GPS",
        descriptionEn = "Authorized consenting live GPS sessions & beacons only",
        descriptionFil = "Mga awtorisadong live GPS session at beacon na may pahintulot"
    );

    companion object {
        fun fromKey(key: String?): MapLayerId? = entries.firstOrNull { it.key == key }
        val orderedEntries: List<MapLayerId> = entries.sortedBy { it.zOrder }
        val placeCategoryLayers: List<MapLayerId> = entries.filter { it.linkedPlaceCategory != null }
        val environmentFeatureLayers: List<MapLayerId> = entries.filter { it.linkedEnvFeature != null }
        fun forCategory(cat: PlaceCategory): MapLayerId? = entries.firstOrNull { it.linkedPlaceCategory == cat }
    }
}

enum class HubCategory(val labelEn: String, val labelFil: String) {
    SEAPORT("Seaport", "Pantalan"),
    JEEPNEY_TERMINAL("Jeepney Terminal", "Terminal ng Jeepney"),
    TRICYCLE_HUB("Tricycle TODA Hub", "Terminal ng Tricycle"),
    STOP("Barangay Stop", "Sakayan sa Barangay"),
    LANDMARK("Landmark", "Palatandaan")
}

enum class MapTileLoadStatus {
    IDLE,
    LOADING,
    READY,
    FALLBACK_APPLIED,
    ERROR
}

data class MapTileHealth(
    val styleId: String = MapBaseStyle.STREET.id,
    val status: MapTileLoadStatus = MapTileLoadStatus.IDLE,
    val loadedCount: Int = 0,
    val failedCount: Int = 0,
    val fallbackStyleId: String? = null,
    val errorMessage: String? = null
)

data class StopClusterMarker(
    val id: String,
    val lat: Double,
    val lng: Double,
    val stops: List<Stop>,
    val primaryStop: Stop
) {
    val isCluster: Boolean get() = stops.size > 1
    val count: Int get() = stops.size
}

data class MunicipalityBoundaryPolygon(
    val name: String,
    val code: String,
    val accentHex: String,
    val centerLat: Double,
    val centerLng: Double,
    val barangayCount: Int,
    val rings: List<List<Pair<Double, Double>>> = emptyList(), // verified OSM [lat, lng] polygons when fetched
    val isVerifiedPolygonLoaded: Boolean = false
)

data class ActiveJourneyProgress(
    val percentComplete: Int,
    val distanceRemainingKm: Double,
    val nearestVertexIndex: Int,
    val isReliableGpsFix: Boolean
)

/**
 * Pure, JVM-testable centralized Map Layer Manager.
 * Separates base map style configuration from commuter overlay visibility,
 * manages deterministic layer ordering, spatial stop clustering, verified hub classification,
 * honest offline status reporting, and reliable journey progress calculation.
 */
object MapLayerManager {

    fun defaultVisibility(): Map<MapLayerId, Boolean> =
        MapLayerId.orderedEntries.associateWith { it.defaultEnabled }

    fun toggleLayer(
        current: Map<MapLayerId, Boolean>,
        layerId: MapLayerId,
        enabled: Boolean
    ): Map<MapLayerId, Boolean> {
        val merged = defaultVisibility().toMutableMap()
        merged.putAll(current)
        merged[layerId] = enabled
        return merged
    }

    fun isEnabled(visibility: Map<MapLayerId, Boolean>, layerId: MapLayerId): Boolean =
        visibility[layerId] ?: layerId.defaultEnabled

    fun orderedEnabledLayers(visibility: Map<MapLayerId, Boolean>): List<MapLayerId> =
        MapLayerId.orderedEntries.filter { isEnabled(visibility, it) }

    /**
     * Turns off all optional commuter overlays while keeping the base map clean
     * and preserving the active base map style and camera position.
     */
    fun clearOptionalLayers(current: Map<MapLayerId, Boolean>): Map<MapLayerId, Boolean> {
        val next = defaultVisibility().toMutableMap()
        next.putAll(current)
        for (layer in MapLayerId.entries) {
            if (layer.isOptionalOverlay) {
                next[layer] = false
            }
        }
        return next
    }

    fun restoreDefaultStyleAndLayers(): Pair<MapBaseStyle, Map<MapLayerId, Boolean>> =
        MapBaseStyle.STREET to defaultVisibility()

    /**
     * Resolves an honest fallback base style when a network tile style fails to load.
     */
    fun resolveFallbackStyle(failedStyleId: String, hasOfflineTiles: Boolean): MapBaseStyle =
        when (MapBaseStyle.fromId(failedStyleId)) {
            MapBaseStyle.SATELLITE -> MapBaseStyle.STREET
            MapBaseStyle.NIGHT -> if (hasOfflineTiles) MapBaseStyle.STREET else MapBaseStyle.ISLAND
            MapBaseStyle.STREET -> MapBaseStyle.ISLAND
            MapBaseStyle.ISLAND -> MapBaseStyle.ISLAND
        }

    /**
     * Builds an accurate, non-misleading offline availability label for Island Map & tile layers.
     */
    fun formatOfflineAvailability(offlineMaps: OfflineMapsUiState, isFil: Boolean): String {
        val downloadedRegions = offlineMaps.regions.count { it.status == RegionDownloadStatus.DOWNLOADED }
        val totalTiles = offlineMaps.regions.sumOf { it.downloadedTiles }
        return when {
            downloadedRegions > 0 -> {
                val mb = offlineMaps.totalStorageBytes / (1024.0 * 1024.0)
                if (isFil) {
                    "Offline ready · $downloadedRegions lugar ($totalTiles tiles · %.1f MB)".format(mb)
                } else {
                    "Offline tiles cached · $downloadedRegions region(s) ($totalTiles tiles · %.1f MB)".format(mb)
                }
            }
            offlineMaps.hasCachedDirectory -> {
                if (isFil) {
                    "Vector outline + cached na ruta (walang naka-download na map tiles)"
                } else {
                    "Vector outline + cached routes (no offline map tiles downloaded yet)"
                }
            }
            else -> {
                if (isFil) {
                    "Vector outline lang · Mag-download sa Offline Maps para sa detalye"
                } else {
                    "Vector outline only · Download regions in Offline Maps for offline detail"
                }
            }
        }
    }

    /**
     * Classifies a verified Stop into a recognizable commuter hub category without inventing data.
     */
    fun classifyStopHub(
        stop: Stop,
        terminals: List<TransportTerminalRecord> = emptyList()
    ): HubCategory {
        val matchedTerminal = terminals.firstOrNull {
            it.id == stop.id || it.terminalName.equals(stop.name, ignoreCase = true)
        }
        if (matchedTerminal != null) {
            return when (TerminalType.fromKey(matchedTerminal.terminalType)) {
                TerminalType.FERRY_PORT -> HubCategory.SEAPORT
                TerminalType.JEEPNEY_TERMINAL -> HubCategory.JEEPNEY_TERMINAL
                TerminalType.TRICYCLE_TERMINAL -> HubCategory.TRICYCLE_HUB
                TerminalType.BOARDING_POINT, TerminalType.DROPOFF_POINT -> HubCategory.STOP
            }
        }
        val lowerName = stop.name.lowercase()
        val lowerKind = stop.kind.lowercase()
        return when {
            lowerKind == "port" || lowerKind == "ferry_port" || lowerName.contains("port") || lowerName.contains("pier") ->
                HubCategory.SEAPORT
            lowerKind == "tricycle_terminal" || lowerName.contains("toda") || lowerName.contains("tricycle") ->
                HubCategory.TRICYCLE_HUB
            lowerKind == "terminal" || lowerKind == "jeepney_terminal" ->
                HubCategory.JEEPNEY_TERMINAL
            lowerKind == "landmark" ->
                HubCategory.LANDMARK
            else ->
                HubCategory.STOP
        }
    }

    /**
     * Builds the dedicated Ports & Transport Terminals hub list strictly from verified
     * stops and Firestore transport_terminals (deduplicated by proximity/ID).
     */
    fun collectVerifiedHubs(
        stops: List<Stop>,
        terminals: List<TransportTerminalRecord>
    ): List<Pair<Stop, HubCategory>> {
        val result = mutableListOf<Pair<Stop, HubCategory>>()
        val seenIds = mutableSetOf<String>()

        for (term in terminals) {
            if (term.verificationStatus == "rejected" || term.verificationStatus == "inactive") continue
            val cat = when (TerminalType.fromKey(term.terminalType)) {
                TerminalType.FERRY_PORT -> HubCategory.SEAPORT
                TerminalType.JEEPNEY_TERMINAL -> HubCategory.JEEPNEY_TERMINAL
                TerminalType.TRICYCLE_TERMINAL -> HubCategory.TRICYCLE_HUB
                else -> continue
            }
            val stop = Stop(
                id = term.id,
                name = term.terminalName,
                lat = term.lat,
                lng = term.lng,
                barangay = listOf(term.barangay, term.municipality).filter { it.isNotBlank() }.joinToString(", "),
                kind = term.terminalType,
                source = term.sourceDocumentation.ifBlank { "Verified MoryonGo Terminal" }
            )
            if (seenIds.add(stop.id)) {
                result += stop to cat
            }
        }

        for (stop in stops) {
            if (stop.id in seenIds) continue
            val cat = classifyStopHub(stop, terminals)
            if (cat == HubCategory.SEAPORT || cat == HubCategory.JEEPNEY_TERMINAL || cat == HubCategory.TRICYCLE_HUB) {
                val duplicateNear = result.any { (existing, _) ->
                    hypot(existing.lat - stop.lat, existing.lng - stop.lng) < 0.0018
                }
                if (!duplicateNear && seenIds.add(stop.id)) {
                    result += stop to cat
                }
            }
        }
        return result
    }

    /**
     * Spatial Mercator clustering for dense stops when zoomed out.
     * Selected stops are never swallowed into a cluster.
     * Above zoom 12.2, returns individual unclustered markers.
     */
    fun clusterStops(
        stops: List<Stop>,
        zoomLevel: Float,
        selectedStopId: String?,
        clusterRadiusPx: Float = 44f
    ): List<StopClusterMarker> {
        if (stops.isEmpty()) return emptyList()
        if (zoomLevel >= 12.2f) {
            return stops.map { s ->
                StopClusterMarker(
                    id = s.id,
                    lat = s.lat,
                    lng = s.lng,
                    stops = listOf(s),
                    primaryStop = s
                )
            }
        }
        val z = zoomLevel.toDouble()
        fun wx(lng: Double) = ((lng + 180.0) / 360.0) * 256.0 * 2.0.pow(z)
        fun wy(lat: Double): Double {
            val rad = lat.coerceIn(-85.0, 85.0) * PI / 180.0
            val merc = ln(tan(PI / 4.0 + rad / 2.0))
            return (1.0 - merc / PI) / 2.0 * 256.0 * 2.0.pow(z)
        }

        val clusters = mutableListOf<MutableList<Stop>>()
        val clusterXY = mutableListOf<Pair<Double, Double>>()

        // Prioritize selected stop and terminals first as cluster anchors
        val ordered = stops.sortedBy { s ->
            when {
                s.id == selectedStopId -> 0
                s.kind == "port" || s.name.contains("Port", ignoreCase = true) -> 1
                s.kind == "terminal" -> 2
                else -> 3
            }
        }

        for (stop in ordered) {
            val sx = wx(stop.lng)
            val sy = wy(stop.lat)
            if (stop.id == selectedStopId) {
                clusters += mutableListOf(stop)
                clusterXY += sx to sy
                continue
            }
            var mergedIdx = -1
            for (i in clusters.indices) {
                if (clusters[i].any { it.id == selectedStopId }) continue
                val (cx, cy) = clusterXY[i]
                if (hypot(sx - cx, sy - cy) <= clusterRadiusPx) {
                    mergedIdx = i
                    break
                }
            }
            if (mergedIdx >= 0) {
                clusters[mergedIdx] += stop
            } else {
                clusters += mutableListOf(stop)
                clusterXY += sx to sy
            }
        }

        return clusters.mapIndexed { idx, members ->
            val avgLat = members.map { it.lat }.average()
            val avgLng = members.map { it.lng }.average()
            val primary = members.first()
            StopClusterMarker(
                id = if (members.size == 1) primary.id else "cluster_${idx}_${primary.id}",
                lat = if (members.size == 1) primary.lat else avgLat,
                lng = if (members.size == 1) primary.lng else avgLng,
                stops = members,
                primaryStop = primary
            )
        }
    }

    /**
     * Computes real route progress along an active TripPlan using actual geometry & GPS fix.
     * Returns null whenever live GPS is unavailable or geometry is missing — never fabricates progress.
     */
    fun computeActiveJourneyProgress(
        plan: TripPlan?,
        liveLat: Double?,
        liveLng: Double?,
        hasLiveGps: Boolean
    ): ActiveJourneyProgress? {
        if (plan == null || !hasLiveGps || liveLat == null || liveLng == null) return null
        val geom = plan.geometry
        if (geom.size < 2) return null

        var bestIdx = 0
        var bestDistDeg = Double.MAX_VALUE
        for (i in geom.indices) {
            val pt = geom[i]
            if (pt.size < 2) continue
            val d = hypot(pt[1] - liveLat, pt[0] - liveLng)
            if (d < bestDistDeg) {
                bestDistDeg = d
                bestIdx = i
            }
        }
        // Only treat GPS fix as on-corridor if within ~3.5 km (~0.032 deg)
        val isReliable = bestDistDeg <= 0.035
        val fraction = (bestIdx.toDouble() / (geom.size - 1).toDouble()).coerceIn(0.0, 1.0)
        val remainingKm = (plan.totalDistanceKm * (1.0 - fraction)).coerceAtLeast(0.0)
        return ActiveJourneyProgress(
            percentComplete = (fraction * 100.0).toInt().coerceIn(0, 100),
            distanceRemainingKm = remainingKm,
            nearestVertexIndex = bestIdx,
            isReliableGpsFix = isReliable
        )
    }

    /**
     * Builds baseline municipality metadata (verified centers + PSGC barangay counts)
     * without fabricating any administrative boundary polygons.
     */
    fun baselineMunicipalities(): List<MunicipalityBoundaryPolygon> {
        return MarinduqueDirectory.municipalities.map { muni ->
            val center = MarinduqueMunicipalityCenters.centers[muni.name] ?: (13.395 to 121.955)
            MunicipalityBoundaryPolygon(
                name = muni.name,
                code = muni.code,
                accentHex = muni.accentHex,
                centerLat = center.first,
                centerLng = center.second,
                barangayCount = muni.barangays.size,
                rings = emptyList(),
                isVerifiedPolygonLoaded = false
            )
        }
    }
}

/**
 * Lightweight device-local persistence for Map Layer toggles so selections survive app restarts
 * without modifying Firestore schemas or security rules.
 */
class MapLayerPrefsStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(
        "moryongo_map_layers_v1",
        Context.MODE_PRIVATE
    )

    fun loadVisibility(): Map<MapLayerId, Boolean> {
        val defaults = MapLayerManager.defaultVisibility().toMutableMap()
        for (id in MapLayerId.entries) {
            if (prefs.contains(id.key)) {
                defaults[id] = prefs.getBoolean(id.key, id.defaultEnabled)
            }
        }
        return defaults
    }

    fun saveVisibility(visibility: Map<MapLayerId, Boolean>) {
        prefs.edit().apply {
            for ((id, enabled) in visibility) {
                putBoolean(id.key, enabled)
            }
        }.apply()
    }

    fun loadSatelliteLabels(): Boolean = prefs.getBoolean("satellite_labels_enabled", true)

    fun saveSatelliteLabels(enabled: Boolean) {
        prefs.edit().putBoolean("satellite_labels_enabled", enabled).apply()
    }
}

/**
 * Lazy, memory-cached fetcher for verified OpenStreetMap municipality administrative boundaries
 * (admin_level=6) in Marinduque. Never fabricates polygons if offline or unavailable.
 */
object MunicipalityBoundaryRepository {
    @Volatile
    private var cachedPolygons: List<MunicipalityBoundaryPolygon>? = null

    private val overpassMirrors = listOf(
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter"
    )

    fun getCachedOrBaseline(): List<MunicipalityBoundaryPolygon> =
        cachedPolygons ?: MapLayerManager.baselineMunicipalities()

    suspend fun fetchVerifiedBoundaries(): Result<List<MunicipalityBoundaryPolygon>> {
        cachedPolygons?.let { if (it.any { m -> m.isVerifiedPolygonLoaded }) return Result.success(it) }
        return withContext(Dispatchers.IO) {
            val query = """
                [out:json][timeout:18];
                relation["boundary"="administrative"]["admin_level"="6"](13.15,121.75,13.62,122.20);
                out geom;
            """.trimIndent()

            for (endpoint in overpassMirrors) {
                val parsed = runCatching {
                    val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 9000
                        readTimeout = 15000
                        doOutput = true
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                        setRequestProperty("User-Agent", "MoryonGo/1.0 (Android; com.aistudio.moryongo.mrqnav)")
                    }
                    try {
                        val body = "data=" + URLEncoder.encode(query, "UTF-8")
                        conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                        if (conn.responseCode != 200) return@runCatching null
                        val jsonStr = conn.inputStream.bufferedReader().use { it.readText() }
                        parseOverpassBoundaries(jsonStr)
                    } finally {
                        conn.disconnect()
                    }
                }.getOrNull()

                if (parsed != null && parsed.any { it.isVerifiedPolygonLoaded }) {
                    cachedPolygons = parsed
                    return@withContext Result.success(parsed)
                }
            }
            Result.failure(IllegalStateException("OSM municipality boundaries unavailable offline or timed out"))
        }
    }

    private fun parseOverpassBoundaries(jsonStr: String): List<MunicipalityBoundaryPolygon> {
        val root = JSONObject(jsonStr)
        val elements = root.optJSONArray("elements") ?: return MapLayerManager.baselineMunicipalities()
        val ringsByName = mutableMapOf<String, MutableList<List<Pair<Double, Double>>>>()

        for (i in 0 until elements.length()) {
            val el = elements.optJSONObject(i) ?: continue
            val tags = el.optJSONObject("tags") ?: continue
            val rawName = tags.optString("name", "").trim()
            val matchedMuni = MarinduqueDirectory.municipalities.firstOrNull {
                rawName.equals(it.name, ignoreCase = true) ||
                    rawName.startsWith(it.name, ignoreCase = true)
            } ?: continue

            val members = el.optJSONArray("members") ?: continue
            val muniRings = ringsByName.getOrPut(matchedMuni.name) { mutableListOf() }
            for (m in 0 until members.length()) {
                val mem = members.optJSONObject(m) ?: continue
                if (mem.optString("type") != "way") continue
                val role = mem.optString("role")
                if (role.isNotEmpty() && role != "outer") continue
                val geom = mem.optJSONArray("geometry") ?: continue
                if (geom.length() < 2) continue
                val pts = mutableListOf<Pair<Double, Double>>()
                val step = if (geom.length() > 160) (geom.length() / 120).coerceAtLeast(1) else 1
                var gIdx = 0
                while (gIdx < geom.length()) {
                    val gPt = geom.optJSONObject(gIdx)
                    if (gPt != null) {
                        val la = gPt.optDouble("lat", Double.NaN)
                        val lo = gPt.optDouble("lon", Double.NaN)
                        if (la.isFinite() && lo.isFinite()) pts += la to lo
                    }
                    gIdx += step
                }
                val lastPt = geom.optJSONObject(geom.length() - 1)
                if (lastPt != null) {
                    val la = lastPt.optDouble("lat", Double.NaN)
                    val lo = lastPt.optDouble("lon", Double.NaN)
                    if (la.isFinite() && lo.isFinite() && pts.lastOrNull() != (la to lo)) {
                        pts += la to lo
                    }
                }
                if (pts.size >= 2) muniRings += pts
            }
        }

        return MapLayerManager.baselineMunicipalities().map { base ->
            val rings = ringsByName[base.name].orEmpty()
            base.copy(
                rings = rings,
                isVerifiedPolygonLoaded = rings.isNotEmpty()
            )
        }
    }
}
