package com.example.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.tan

/**
 * Ten real-world Marinduque public place & establishment categories.
 * Strictly maps to real OSM / verified public datasets — never private households.
 */
enum class PlaceCategory(
    val key: String,
    val titleEn: String,
    val titleFil: String,
    val shortBadge: String,
    val accentHex: String,
    val searchKeywords: List<String>
) {
    FOOD_DINING(
        key = "food_dining",
        titleEn = "Restaurants & Food",
        titleFil = "Kainan at Restaurant",
        shortBadge = "F",
        accentHex = "#D9480F",
        searchKeywords = listOf("restaurant", "food", "dining", "cafe", "coffee", "carinderia", "bakery", "fast food", "kainan", "bar", "eatery")
    ),
    SHOPPING_MARKETS(
        key = "shopping_markets",
        titleEn = "Shopping & Markets",
        titleFil = "Pamilihan at Tindahan",
        shortBadge = "S",
        accentHex = "#B45309",
        searchKeywords = listOf("shop", "store", "market", "palengke", "grocery", "supermarket", "convenience", "hardware", "sari-sari", "mall", "retail")
    ),
    GOVERNMENT(
        key = "government",
        titleEn = "Government Offices",
        titleFil = "Tanggapan ng Gobyerno",
        shortBadge = "G",
        accentHex = "#1E40AF",
        searchKeywords = listOf("government", "capitol", "municipal hall", "munisipyo", "barangay hall", "police", "pnp", "fire", "bfp", "library", "office", "civic")
    ),
    HEALTH(
        key = "health",
        titleEn = "Hospitals & Health",
        titleFil = "Ospital at Kalusugan",
        shortBadge = "+",
        accentHex = "#DC2626",
        searchKeywords = listOf("hospital", "health", "clinic", "rhu", "pharmacy", "drugstore", "botika", "dental", "laboratory", "doctor", "medical")
    ),
    EDUCATION(
        key = "education",
        titleEn = "Schools & Education",
        titleFil = "Paaralan at Edukasyon",
        shortBadge = "E",
        accentHex = "#7C3AED",
        searchKeywords = listOf("school", "college", "university", "msc", "marsu", "elementary", "high school", "daycare", "training", "library", "paaralan")
    ),
    TRANSPORTATION(
        key = "transportation",
        titleEn = "Transportation & Terminals",
        titleFil = "Sakayan at Terminal",
        shortBadge = "T",
        accentHex = "#0369A1",
        searchKeywords = listOf("port", "seaport", "pier", "terminal", "jeepney", "tricycle", "toda", "fuel", "gas", "parking", "airport", "transport", "stop")
    ),
    TOURISM(
        key = "tourism",
        titleEn = "Tourism & Attractions",
        titleFil = "Turismo at Pasyalan",
        shortBadge = "★",
        accentHex = "#0F766E",
        searchKeywords = listOf("beach", "tourist", "attraction", "landmark", "museum", "park", "waterfall", "falls", "viewpoint", "church", "cathedral", "chapel", "cave", "spring")
    ),
    HOTELS_RESORTS(
        key = "hotels_resorts",
        titleEn = "Hotels & Resorts",
        titleFil = "Hotel at Resort",
        shortBadge = "H",
        accentHex = "#0284C7",
        searchKeywords = listOf("hotel", "resort", "inn", "lodge", "guesthouse", "hostel", "pension", "accommodation", "stay")
    ),
    BANKS_ATMS(
        key = "banks_atms",
        titleEn = "Banks & ATMs",
        titleFil = "Bangko at ATM",
        shortBadge = "₱",
        accentHex = "#15803D",
        searchKeywords = listOf("bank", "atm", "remittance", "pawnshop", "padala", "finance", "money", "landbank", "bdo", "bpi", "metrobank")
    ),
    OTHER_SERVICES(
        key = "other_services",
        titleEn = "Other Public Services",
        titleFil = "Iba Pang Serbisyo",
        shortBadge = "i",
        accentHex = "#4B5563",
        searchKeywords = listOf("service", "telecom", "repair", "laundry", "water", "refilling", "auto", "vulcanizing", "internet", "post office", "salon")
    );

    companion object {
        fun fromKey(key: String?): PlaceCategory? = entries.firstOrNull { it.key == key }
    }
}

/**
 * Honest verification status for every mapped place record.
 */
enum class PlaceVerificationStatus(
    val key: String,
    val labelEn: String,
    val labelFil: String
) {
    VERIFIED("verified", "Verified", "Beripikado"),
    IMPORTED_UNVERIFIED("imported_unverified", "Imported — Not Yet Verified", "Na-import — Hindi Pa Beripikado"),
    COMMUNITY_SUBMITTED("community_submitted", "Community Submitted", "Isinumite ng Komunidad"),
    NEEDS_REVIEW("needs_review", "Needs Review", "Kailangan ng Pagsusuri"),
    INACTIVE("inactive", "Inactive", "Hindi Aktibo"),
    UNAVAILABLE("unavailable", "Unavailable", "Hindi Magagamit");

    companion object {
        fun fromKey(key: String?): PlaceVerificationStatus =
            entries.firstOrNull { it.key == key } ?: IMPORTED_UNVERIFIED
    }
}

@Serializable
data class MarinduquePlace(
    val id: String,
    val name: String,
    val categoryKey: String,
    val subCategory: String = "",
    val municipality: String = "",
    val barangay: String = "",
    val address: String = "",
    val lat: Double,
    val lng: Double,
    val description: String = "",
    val operatingHours: String = "",
    val contactInfo: String = "",
    val dataSource: String = "OpenStreetMap",
    val verificationStatusKey: String = PlaceVerificationStatus.IMPORTED_UNVERIFIED.key,
    val lastVerifiedDate: String? = null
) {
    val category: PlaceCategory
        get() = PlaceCategory.fromKey(categoryKey) ?: PlaceCategory.OTHER_SERVICES

    val verificationStatus: PlaceVerificationStatus
        get() = PlaceVerificationStatus.fromKey(verificationStatusKey)
}

@Serializable
data class PlaceCorrectionSubmission(
    val id: String,
    val placeId: String,
    val placeName: String,
    val categoryKey: String,
    val municipality: String,
    val barangay: String = "",
    val lat: Double,
    val lng: Double,
    val issueType: String = "correction", // "correction" | "new_place" | "closed_or_inactive" | "duplicate"
    val proposedName: String = "",
    val proposedAddress: String = "",
    val proposedHours: String = "",
    val proposedContact: String = "",
    val notes: String = "",
    val submittedBy: String = "Commuter",
    val submittedAt: String = "",
    val reviewStatus: String = "pending", // "pending" | "approved" | "rejected"
    val reviewedBy: String? = null,
    val reviewedAt: String? = null
)

enum class EnvironmentFeatureType(val key: String, val labelEn: String) {
    ROAD_STREET("road_street", "Roads & Streets"),
    RIVER_WATERWAY("river_waterway", "Rivers & Waterways"),
    COASTLINE_BEACH("coastline_beach", "Coastlines & Beaches"),
    PARK_NATURAL("park_natural", "Parks & Natural Features"),
    BARANGAY_BOUNDARY("barangay_boundary", "Barangay Boundaries")
}

data class NaturalFeatureGeometry(
    val id: String,
    val name: String,
    val type: EnvironmentFeatureType,
    val subType: String = "",
    val points: List<Pair<Double, Double>>, // (lat, lng)
    val isPolygon: Boolean = false,
    val municipality: String = "",
    val dataSource: String = "OpenStreetMap"
)

data class PlaceClusterMarker(
    val id: String,
    val lat: Double,
    val lng: Double,
    val places: List<MarinduquePlace>,
    val primaryPlace: MarinduquePlace
) {
    val isCluster: Boolean get() = places.size > 1
    val count: Int get() = places.size
}

data class BuildingClusterMarker(
    val id: String,
    val lat: Double,
    val lng: Double,
    val count: Int,
    val isCommercial: Boolean
)

enum class SearchResultKind(val labelEn: String, val labelFil: String) {
    PLACE("Place", "Lugar"),
    STOP("Transit Stop", "Sakayan"),
    TERMINAL("Terminal / Port", "Terminal / Pantalan"),
    MUNICIPALITY("Municipality", "Bayan"),
    BARANGAY("Barangay", "Barangay"),
    BUILDING("Public Building", "Gusali"),
    GEO_FEATURE("Road / Landmark", "Kalsada / Lugar")
}

data class UnifiedSearchResult(
    val id: String,
    val title: String,
    val subtitle: String,
    val kind: SearchResultKind,
    val lat: Double,
    val lng: Double,
    val score: Int,
    val place: MarinduquePlace? = null,
    val stop: Stop? = null,
    val building: OsmBuilding? = null,
    val barangay: MarinduqueBarangay? = null,
    val municipalityName: String? = null
)

/**
 * Enforces strict residential privacy rules:
 * - Never exposes homeowner names, resident identities, private phones, or occupancy info.
 * - Excludes private residential houses from the searchable Places Directory.
 */
object ResidentialPrivacyGuard {
    private val privatePiiTagKeys = setOf(
        "owner", "resident", "residents", "occupant", "occupants", "family",
        "household", "homeowner", "tenant", "private_phone", "mobile"
    )

    fun sanitizeBuildingForDisplay(building: OsmBuilding): OsmBuilding {
        if (building.category != BuildingCategory.HOUSE) return building
        val safeTags = building.tags.filterKeys { k ->
            val low = k.lowercase()
            low !in privatePiiTagKeys &&
                !low.contains("phone") &&
                !low.contains("contact") &&
                !low.contains("email") &&
                low != "name"
        }
        val muni = MarinduquePlacesRepository.nearestMunicipality(building.centerLat, building.centerLng)
        return building.copy(
            name = "Residential Footprint · $muni",
            hasOfficialName = false,
            subType = "Residential Footprint (OSM)",
            tags = safeTags
        )
    }

    fun isAllowedInPublicPlacesDirectory(tags: Map<String, String>): Boolean {
        val bType = tags["building"]?.lowercase().orEmpty()
        val hasPublicTag = tags.containsKey("amenity") ||
            tags.containsKey("shop") ||
            tags.containsKey("tourism") ||
            tags.containsKey("healthcare") ||
            tags.containsKey("office") ||
            tags.containsKey("leisure") ||
            tags.containsKey("historic") ||
            tags.containsKey("aeroway") ||
            tags["public_transport"] in setOf("station", "platform", "stop_position")
        if (!hasPublicTag && bType in setOf("house", "residential", "detached", "bungalow", "apartments", "hut", "cabin")) {
            return false
        }
        return hasPublicTag
    }
}

/**
 * Pure, JVM-testable Marinduque Places, Environment Features, Clustering, Deduplication & Search engine.
 */
object MarinduquePlacesRepository {
    private val overpassEndpoints = listOf(
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://lz4.overpass-api.de/api/interpreter"
    )

    private const val POI_CELL_DEG = 0.055 // ~6 km cell across Marinduque (fast viewport queries)
    private val poiCellCache = LinkedHashMap<String, List<MarinduquePlace>>()
    private val envFeatureCache = LinkedHashMap<String, List<NaturalFeatureGeometry>>()

    private val municipalityCenters = listOf(
        Triple("Boac", 13.4466, 121.8417),
        Triple("Mogpog", 13.4748, 121.8606),
        Triple("Santa Cruz", 13.4765, 122.0285),
        Triple("Torrijos", 13.3220, 122.0835),
        Triple("Buenavista", 13.2547, 121.9438),
        Triple("Gasan", 13.3266, 121.8473)
    )

    fun nearestMunicipality(lat: Double, lng: Double): String {
        var best = "Boac"
        var bestDist = Double.MAX_VALUE
        for ((name, mLat, mLng) in municipalityCenters) {
            val d = hypot(lat - mLat, lng - mLng)
            if (d < bestDist) {
                bestDist = d
                best = name
            }
        }
        return best
    }

    fun classifyOsmTags(tags: Map<String, String>): Pair<PlaceCategory, String>? {
        if (!ResidentialPrivacyGuard.isAllowedInPublicPlacesDirectory(tags)) return null
        val amenity = tags["amenity"]?.lowercase().orEmpty()
        val shop = tags["shop"]?.lowercase().orEmpty()
        val tourism = tags["tourism"]?.lowercase().orEmpty()
        val healthcare = tags["healthcare"]?.lowercase().orEmpty()
        val office = tags["office"]?.lowercase().orEmpty()
        val leisure = tags["leisure"]?.lowercase().orEmpty()
        val historic = tags["historic"]?.lowercase().orEmpty()
        val natural = tags["natural"]?.lowercase().orEmpty()
        val aeroway = tags["aeroway"]?.lowercase().orEmpty()

        return when {
            // A. Food & Dining
            amenity in setOf("restaurant", "cafe", "fast_food", "food_court", "bar", "pub", "biergarten", "ice_cream", "canteen") ||
                shop in setOf("bakery", "pastry", "coffee", "tea", "beverages", "food") ->
                PlaceCategory.FOOD_DINING to prettyLabel(amenity.ifEmpty { shop })

            // D. Health Facilities (check pharmacy/hospital/clinic before generic shop)
            healthcare.isNotEmpty() ||
                amenity in setOf("hospital", "clinic", "doctors", "dentist", "pharmacy", "veterinary", "nursing_home") ->
                PlaceCategory.HEALTH to prettyLabel(healthcare.ifEmpty { amenity })

            // H. Hotels & Resorts (check before generic tourism)
            tourism in setOf("hotel", "resort", "motel", "guest_house", "hostel", "chalet", "apartment", "camp_site") ->
                PlaceCategory.HOTELS_RESORTS to prettyLabel(tourism)

            // I. Banks & ATMs
            amenity in setOf("bank", "atm", "bureau_de_change", "money_transfer", "payment_centre") ||
                shop == "pawnbroker" ->
                PlaceCategory.BANKS_ATMS to prettyLabel(amenity.ifEmpty { "Pawnshop / Remittance" })

            // C. Government & Public Services
            amenity in setOf("townhall", "police", "fire_station", "courthouse", "public_building", "community_centre", "social_facility") ||
                office in setOf("government", "administrative", "political_party", "ngo") ->
                PlaceCategory.GOVERNMENT to prettyLabel(amenity.ifEmpty { office })

            // E. Education
            amenity in setOf("school", "college", "university", "kindergarten", "library", "training", "language_school", "childcare") ->
                PlaceCategory.EDUCATION to prettyLabel(amenity)

            // F. Transportation
            amenity in setOf("ferry_terminal", "bus_station", "taxi", "fuel", "parking", "bicycle_parking", "boat_rental") ||
                aeroway in setOf("aerodrome", "terminal", "helipad", "runway") ||
                tags["public_transport"] in setOf("station", "stop_position", "platform") ->
                PlaceCategory.TRANSPORTATION to prettyLabel(aeroway.ifEmpty { amenity.ifEmpty { "Transport Hub" } })

            // G. Tourism & Recreation
            tourism in setOf("attraction", "museum", "viewpoint", "information", "artwork", "picnic_site", "gallery", "theme_park") ||
                historic.isNotEmpty() ||
                amenity == "place_of_worship" ||
                leisure in setOf("park", "nature_reserve", "resort", "playground", "sports_centre", "stadium", "swimming_pool") ||
                natural in setOf("beach", "peak", "waterfall", "cave_entrance", "hot_spring", "spring") ->
                PlaceCategory.TOURISM to prettyLabel(
                    tourism.ifEmpty { historic.ifEmpty { if (amenity == "place_of_worship") "Church / Worship" else leisure.ifEmpty { natural } } }
                )

            // B. Shopping & Commercial
            shop.isNotEmpty() || amenity == "marketplace" ->
                PlaceCategory.SHOPPING_MARKETS to prettyLabel(if (amenity == "marketplace") "Public Market" else shop)

            // J. Other Public Services
            office.isNotEmpty() ||
                amenity in setOf("post_office", "internet_cafe", "telephone", "car_wash", "car_rental", "toilets", "drinking_water", "recycling") ->
                PlaceCategory.OTHER_SERVICES to prettyLabel(amenity.ifEmpty { office })

            else -> null
        }
    }

    /**
     * Converts verified MoryonGo stops & transport_terminals into verified TRANSPORTATION places.
     */
    fun buildVerifiedTransportPlaces(
        stops: List<Stop>,
        terminals: List<TransportTerminalRecord>
    ): List<MarinduquePlace> {
        val out = mutableListOf<MarinduquePlace>()
        for (term in terminals) {
            if (term.verificationStatus == "rejected" || term.verificationStatus == "inactive") continue
            val status = when (term.verificationStatus) {
                "verified" -> PlaceVerificationStatus.VERIFIED
                "needs_updating" -> PlaceVerificationStatus.NEEDS_REVIEW
                else -> PlaceVerificationStatus.COMMUNITY_SUBMITTED
            }
            out += MarinduquePlace(
                id = "term_${term.id}",
                name = term.terminalName,
                categoryKey = PlaceCategory.TRANSPORTATION.key,
                subCategory = TerminalType.fromKey(term.terminalType).label,
                municipality = term.municipality.ifBlank { nearestMunicipality(term.lat, term.lng) },
                barangay = term.barangay,
                address = listOf(term.barangay, term.municipality, "Marinduque").filter { it.isNotBlank() }.joinToString(", "),
                lat = term.lat,
                lng = term.lng,
                description = term.description,
                operatingHours = term.operatingHours,
                contactInfo = "",
                dataSource = term.sourceDocumentation.ifBlank { "MoryonGo Verified Transport Database" },
                verificationStatusKey = status.key,
                lastVerifiedDate = term.lastVerifiedAt
            )
        }
        for (s in stops) {
            val muni = nearestMunicipality(s.lat, s.lng)
            out += MarinduquePlace(
                id = "stop_${s.id}",
                name = s.name,
                categoryKey = PlaceCategory.TRANSPORTATION.key,
                subCategory = when (s.kind.lowercase()) {
                    "port" -> "Seaport / Ferry Terminal"
                    "terminal" -> "Jeepney Terminal"
                    "tricycle_terminal" -> "Tricycle TODA Hub"
                    else -> "Commuter Stop"
                },
                municipality = muni,
                barangay = s.barangay,
                address = listOf(s.barangay, muni, "Marinduque").filter { it.isNotBlank() }.joinToString(", "),
                lat = s.lat,
                lng = s.lng,
                description = "",
                operatingHours = "",
                contactInfo = "",
                dataSource = s.source.ifBlank { "MoryonGo Verified Commuter Directory" },
                verificationStatusKey = PlaceVerificationStatus.VERIFIED.key,
                lastVerifiedDate = null
            )
        }
        return deduplicatePlaces(out)
    }

    /**
     * Prevents duplicate establishments by normalized name + proximity (~75m),
     * preserving VERIFIED / admin-curated records over unverified imports.
     */
    fun deduplicatePlaces(places: List<MarinduquePlace>): List<MarinduquePlace> {
        val statusPriority = mapOf(
            PlaceVerificationStatus.VERIFIED.key to 0,
            PlaceVerificationStatus.COMMUNITY_SUBMITTED.key to 1,
            PlaceVerificationStatus.NEEDS_REVIEW.key to 2,
            PlaceVerificationStatus.IMPORTED_UNVERIFIED.key to 3,
            PlaceVerificationStatus.INACTIVE.key to 4,
            PlaceVerificationStatus.UNAVAILABLE.key to 5
        )
        val sorted = places.sortedBy { statusPriority[it.verificationStatusKey] ?: 9 }
        val kept = mutableListOf<MarinduquePlace>()
        val seenIds = mutableSetOf<String>()

        for (candidate in sorted) {
            if (!seenIds.add(candidate.id)) continue
            val normName = normalizeForMatch(candidate.name)
            val isDup = kept.any { existing ->
                val sameName = normName.isNotEmpty() && normalizeForMatch(existing.name) == normName
                val distM = hypot(
                    (existing.lat - candidate.lat) * 111320.0,
                    (existing.lng - candidate.lng) * 108200.0
                )
                (sameName && distM < 120.0) || (existing.categoryKey == candidate.categoryKey && distM < 25.0 && sameName)
            }
            if (!isDup) kept += candidate
        }
        return kept
    }

    /**
     * Loads real OpenStreetMap establishments & public places for the viewport cell (cached).
     * Never fabricates records if offline or empty.
     */
    suspend fun fetchOsmPlacesAround(
        centerLat: Double,
        centerLng: Double,
        fullIslandOverview: Boolean = false
    ): Result<List<MarinduquePlace>> {
        val clampedLat = centerLat.coerceIn(13.15, 13.59)
        val clampedLng = centerLng.coerceIn(121.79, 122.21)
        val cellLat = floor(clampedLat / POI_CELL_DEG).toInt()
        val cellLng = floor(clampedLng / POI_CELL_DEG).toInt()
        val cacheKey = if (fullIslandOverview) "marinduque_overview" else "$cellLat:$cellLng"

        synchronized(poiCellCache) {
            poiCellCache[cacheKey]?.let { return Result.success(collectAllCachedPlaces()) }
        }

        val (south, west, north, east) = if (fullIslandOverview) {
            listOf(13.17, 121.80, 13.57, 122.17)
        } else {
            val pad = 0.012
            listOf(
                (cellLat * POI_CELL_DEG - pad).coerceAtLeast(13.15),
                (cellLng * POI_CELL_DEG - pad).coerceAtLeast(121.78),
                ((cellLat + 1) * POI_CELL_DEG + pad).coerceAtMost(13.60),
                ((cellLng + 1) * POI_CELL_DEG + pad).coerceAtMost(122.22)
            )
        }
        val bbox = String.format(Locale.US, "%.4f,%.4f,%.4f,%.4f", south, west, north, east)
        val query = """
            [out:json][timeout:14];
            (
              node["name"]["amenity"]($bbox);
              way["name"]["amenity"]($bbox);
              node["name"]["shop"]($bbox);
              way["name"]["shop"]($bbox);
              node["name"]["tourism"]($bbox);
              way["name"]["tourism"]($bbox);
              node["name"]["healthcare"]($bbox);
              way["name"]["healthcare"]($bbox);
              node["name"]["office"]($bbox);
              way["name"]["office"]($bbox);
              node["name"]["historic"]($bbox);
              node["name"]["leisure"]($bbox);
              node["name"]["aeroway"]($bbox);
              way["name"]["aeroway"]($bbox);
            );
            out center 420;
        """.trimIndent()

        return withContext(Dispatchers.IO) {
            var lastErr: Throwable? = null
            for (ep in overpassEndpoints) {
                val res = runCatching {
                    val conn = (URL(ep).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 7000
                        readTimeout = 13000
                        doOutput = true
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                        setRequestProperty("User-Agent", "MoryonGo/1.0 (Android; Marinduque Places)")
                    }
                    try {
                        val payload = "data=" + URLEncoder.encode(query, "UTF-8")
                        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                        if (conn.responseCode != 200) error("Overpass HTTP ${conn.responseCode}")
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        parseOverpassPlacesJson(body)
                    } finally {
                        conn.disconnect()
                    }
                }
                if (res.isSuccess) {
                    val list = res.getOrThrow()
                    synchronized(poiCellCache) { poiCellCache[cacheKey] = list }
                    return@withContext Result.success(collectAllCachedPlaces())
                } else {
                    lastErr = res.exceptionOrNull()
                }
            }
            val cached = collectAllCachedPlaces()
            if (cached.isNotEmpty()) Result.success(cached)
            else Result.failure(lastErr ?: IllegalStateException("OpenStreetMap places unavailable offline"))
        }
    }

    fun collectAllCachedPlaces(): List<MarinduquePlace> {
        val merged = mutableListOf<MarinduquePlace>()
        synchronized(poiCellCache) {
            for (list in poiCellCache.values) merged.addAll(list)
        }
        return deduplicatePlaces(merged)
    }

    fun parseOverpassPlacesJson(raw: String): List<MarinduquePlace> {
        val root = JSONObject(raw)
        val elements = root.optJSONArray("elements") ?: return emptyList()
        val parsed = mutableListOf<MarinduquePlace>()

        for (i in 0 until elements.length()) {
            val el = elements.optJSONObject(i) ?: continue
            val tagsObj = el.optJSONObject("tags") ?: continue
            val tags = LinkedHashMap<String, String>()
            val keys = tagsObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = tagsObj.optString(k, "").trim()
                if (v.isNotEmpty()) tags[k] = v
            }
            val name = tags["name"]?.takeIf { it.isNotBlank() } ?: continue
            val classified = classifyOsmTags(tags) ?: continue

            val centerObj = el.optJSONObject("center")
            val lat = centerObj?.optDouble("lat", Double.NaN) ?: el.optDouble("lat", Double.NaN)
            val lng = centerObj?.optDouble("lon", Double.NaN) ?: el.optDouble("lon", Double.NaN)
            if (!lat.isFinite() || !lng.isFinite()) continue
            if (lat !in 13.12..13.62 || lng !in 121.75..122.24) continue

            val muni = tags["addr:city"] ?: tags["addr:municipality"] ?: nearestMunicipality(lat, lng)
            val brgy = tags["addr:barangay"] ?: tags["addr:suburb"] ?: tags["addr:village"] ?: ""
            val street = tags["addr:street"].orEmpty()
            val addr = listOf(street, brgy, "$muni, Marinduque").filter { it.isNotBlank() }.joinToString(", ")
            val publicContact = listOfNotNull(
                tags["contact:phone"] ?: tags["phone"],
                tags["website"] ?: tags["contact:website"]
            ).joinToString(" · ")

            parsed += MarinduquePlace(
                id = "osm_${el.optString("type")}_${el.optLong("id")}",
                name = name,
                categoryKey = classified.first.key,
                subCategory = classified.second,
                municipality = muni,
                barangay = brgy,
                address = addr,
                lat = lat,
                lng = lng,
                description = tags["description"].orEmpty(),
                operatingHours = tags["opening_hours"].orEmpty(),
                contactInfo = publicContact,
                dataSource = "OpenStreetMap",
                verificationStatusKey = PlaceVerificationStatus.IMPORTED_UNVERIFIED.key,
                lastVerifiedDate = null
            )
        }
        return deduplicatePlaces(parsed)
    }

    /**
     * Lazy, viewport/island-cached fetcher for real OSM natural & geographic environment layers:
     * Roads & Streets, Rivers & Waterways, Coastlines & Beaches, Parks & Natural Features, Barangay Boundaries.
     */
    suspend fun fetchEnvironmentFeatures(
        type: EnvironmentFeatureType,
        centerLat: Double,
        centerLng: Double
    ): Result<List<NaturalFeatureGeometry>> {
        val cacheKey = when (type) {
            EnvironmentFeatureType.ROAD_STREET -> {
                val cLat = floor(centerLat.coerceIn(13.15, 13.59) / 0.04).toInt()
                val cLng = floor(centerLng.coerceIn(121.79, 122.21) / 0.04).toInt()
                "${type.key}:$cLat:$cLng"
            }
            else -> "${type.key}:marinduque"
        }
        synchronized(envFeatureCache) {
            envFeatureCache[cacheKey]?.let { return Result.success(collectAllCachedEnvironment()) }
        }

        val query = when (type) {
            EnvironmentFeatureType.ROAD_STREET -> {
                val s = (centerLat - 0.03).coerceAtLeast(13.15)
                val n = (centerLat + 0.03).coerceAtMost(13.60)
                val w = (centerLng - 0.03).coerceAtLeast(121.78)
                val e = (centerLng + 0.03).coerceAtMost(122.22)
                val b = String.format(Locale.US, "%.4f,%.4f,%.4f,%.4f", s, w, n, e)
                """[out:json][timeout:12];(way["highway"~"primary|secondary|tertiary|residential|unclassified"]($b););out geom 240;"""
            }
            EnvironmentFeatureType.RIVER_WATERWAY ->
                """[out:json][timeout:14];(way["waterway"~"river|stream"](13.17,121.80,13.57,122.17););out geom 220;"""
            EnvironmentFeatureType.COASTLINE_BEACH ->
                """[out:json][timeout:14];(node["natural"~"beach|bay|cape"](13.17,121.80,13.57,122.17);way["natural"="beach"](13.17,121.80,13.57,122.17););out geom 180;"""
            EnvironmentFeatureType.PARK_NATURAL ->
                """[out:json][timeout:14];(way["leisure"="park"](13.17,121.80,13.57,122.17);node["natural"~"peak|waterfall|hot_spring|cave_entrance"](13.17,121.80,13.57,122.17);way["natural"~"wood|peak"](13.17,121.80,13.57,122.17);way["landuse"="forest"](13.17,121.80,13.57,122.17););out geom 180;"""
            EnvironmentFeatureType.BARANGAY_BOUNDARY ->
                """[out:json][timeout:16];(relation["boundary"="administrative"]["admin_level"~"9|10"](13.17,121.80,13.57,122.17););out geom 80;"""
        }

        return withContext(Dispatchers.IO) {
            var lastErr: Throwable? = null
            for (ep in overpassEndpoints) {
                val res = runCatching {
                    val conn = (URL(ep).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 7000
                        readTimeout = 14000
                        doOutput = true
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                        setRequestProperty("User-Agent", "MoryonGo/1.0 (Android; Marinduque GIS)")
                    }
                    try {
                        val payload = "data=" + URLEncoder.encode(query, "UTF-8")
                        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                        if (conn.responseCode != 200) error("Overpass HTTP ${conn.responseCode}")
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        parseEnvironmentFeaturesJson(body, type)
                    } finally {
                        conn.disconnect()
                    }
                }
                if (res.isSuccess) {
                    val features = res.getOrThrow()
                    synchronized(envFeatureCache) { envFeatureCache[cacheKey] = features }
                    return@withContext Result.success(collectAllCachedEnvironment())
                } else {
                    lastErr = res.exceptionOrNull()
                }
            }
            val cached = collectAllCachedEnvironment()
            if (cached.isNotEmpty()) Result.success(cached)
            else Result.failure(lastErr ?: IllegalStateException("OSM ${type.labelEn} unavailable offline"))
        }
    }

    fun collectAllCachedEnvironment(): List<NaturalFeatureGeometry> {
        val merged = LinkedHashMap<String, NaturalFeatureGeometry>()
        synchronized(envFeatureCache) {
            for (list in envFeatureCache.values) {
                for (f in list) merged.putIfAbsent(f.id, f)
            }
        }
        return merged.values.toList()
    }

    fun parseEnvironmentFeaturesJson(raw: String, type: EnvironmentFeatureType): List<NaturalFeatureGeometry> {
        val root = JSONObject(raw)
        val elements = root.optJSONArray("elements") ?: return emptyList()
        val out = mutableListOf<NaturalFeatureGeometry>()

        for (i in 0 until elements.length()) {
            val el = elements.optJSONObject(i) ?: continue
            val elType = el.optString("type")
            val elId = el.optLong("id")
            val tags = el.optJSONObject("tags")
            val name = tags?.optString("name", "").orEmpty().trim()
            val subType = tags?.optString("highway", "").orEmpty()
                .ifBlank { tags?.optString("waterway", "").orEmpty() }
                .ifBlank { tags?.optString("natural", "").orEmpty() }
                .ifBlank { tags?.optString("leisure", "").orEmpty() }
                .ifBlank { tags?.optString("landuse", "").orEmpty() }

            if (elType == "node") {
                val lat = el.optDouble("lat", Double.NaN)
                val lon = el.optDouble("lon", Double.NaN)
                if (lat.isFinite() && lon.isFinite()) {
                    out += NaturalFeatureGeometry(
                        id = "${type.key}_n_$elId",
                        name = name.ifBlank { prettyLabel(subType.ifBlank { type.labelEn }) },
                        type = type,
                        subType = subType,
                        points = listOf(lat to lon),
                        isPolygon = false,
                        municipality = nearestMunicipality(lat, lon)
                    )
                }
            } else if (elType == "way") {
                val geom = el.optJSONArray("geometry") ?: continue
                val pts = sampleGeometryArray(geom, maxPts = 55)
                if (pts.size >= 2) {
                    val closed = pts.size >= 3 && hypot(pts.first().first - pts.last().first, pts.first().second - pts.last().second) < 0.0002
                    out += NaturalFeatureGeometry(
                        id = "${type.key}_w_$elId",
                        name = name.ifBlank { prettyLabel(subType.ifBlank { type.labelEn }) },
                        type = type,
                        subType = subType,
                        points = pts,
                        isPolygon = closed && type != EnvironmentFeatureType.ROAD_STREET && type != EnvironmentFeatureType.RIVER_WATERWAY,
                        municipality = nearestMunicipality(pts.first().first, pts.first().second)
                    )
                }
            } else if (elType == "relation") {
                val members = el.optJSONArray("members") ?: continue
                for (m in 0 until members.length()) {
                    val mem = members.optJSONObject(m) ?: continue
                    if (mem.optString("type") != "way") continue
                    val geom = mem.optJSONArray("geometry") ?: continue
                    val pts = sampleGeometryArray(geom, maxPts = 50)
                    if (pts.size >= 2) {
                        out += NaturalFeatureGeometry(
                            id = "${type.key}_r_${elId}_$m",
                            name = name.ifBlank { "Barangay Boundary" },
                            type = type,
                            subType = "admin_level_10",
                            points = pts,
                            isPolygon = false,
                            municipality = nearestMunicipality(pts.first().first, pts.first().second)
                        )
                    }
                }
            }
        }
        return out
    }

    private fun sampleGeometryArray(geom: org.json.JSONArray, maxPts: Int): List<Pair<Double, Double>> {
        val len = geom.length()
        if (len < 2) return emptyList()
        val step = if (len > maxPts) (len / maxPts).coerceAtLeast(1) else 1
        val pts = mutableListOf<Pair<Double, Double>>()
        var i = 0
        while (i < len) {
            val pt = geom.optJSONObject(i)
            if (pt != null) {
                val la = pt.optDouble("lat", Double.NaN)
                val lo = pt.optDouble("lon", Double.NaN)
                if (la.isFinite() && lo.isFinite()) pts += la to lo
            }
            i += step
        }
        val last = geom.optJSONObject(len - 1)
        if (last != null) {
            val la = last.optDouble("lat", Double.NaN)
            val lo = last.optDouble("lon", Double.NaN)
            if (la.isFinite() && lo.isFinite() && pts.lastOrNull() != (la to lo)) {
                pts += la to lo
            }
        }
        return pts
    }

    /**
     * Spatial Mercator clustering for mapped places so mobile maps remain fast and uncluttered.
     */
    fun clusterPlaces(
        places: List<MarinduquePlace>,
        zoomLevel: Float,
        selectedPlaceId: String?,
        clusterRadiusPx: Float = 42f
    ): List<PlaceClusterMarker> {
        if (places.isEmpty()) return emptyList()
        if (zoomLevel >= 14.2f) {
            return places.map { p ->
                PlaceClusterMarker(id = p.id, lat = p.lat, lng = p.lng, places = listOf(p), primaryPlace = p)
            }
        }
        val z = zoomLevel.toDouble()
        fun wx(lng: Double) = ((lng + 180.0) / 360.0) * 256.0 * 2.0.pow(z)
        fun wy(lat: Double): Double {
            val rad = lat.coerceIn(-85.0, 85.0) * PI / 180.0
            val merc = ln(tan(PI / 4.0 + rad / 2.0))
            return (1.0 - merc / PI) / 2.0 * 256.0 * 2.0.pow(z)
        }

        val groups = mutableListOf<MutableList<MarinduquePlace>>()
        val groupXY = mutableListOf<Pair<Double, Double>>()

        for (place in places) {
            val sx = wx(place.lng)
            val sy = wy(place.lat)
            if (place.id == selectedPlaceId) {
                groups += mutableListOf(place)
                groupXY += sx to sy
                continue
            }
            var idx = -1
            for (i in groups.indices) {
                if (groups[i].any { it.id == selectedPlaceId }) continue
                val (cx, cy) = groupXY[i]
                if (hypot(sx - cx, sy - cy) <= clusterRadiusPx) {
                    idx = i
                    break
                }
            }
            if (idx >= 0) groups[idx] += place
            else {
                groups += mutableListOf(place)
                groupXY += sx to sy
            }
        }

        return groups.mapIndexed { idx, members ->
            val primary = members.first()
            PlaceClusterMarker(
                id = if (members.size == 1) primary.id else "pcluster_${idx}_${primary.id}",
                lat = if (members.size == 1) primary.lat else members.map { it.lat }.average(),
                lng = if (members.size == 1) primary.lng else members.map { it.lng }.average(),
                places = members,
                primaryPlace = primary
            )
        }
    }

    /**
     * Groups dense building footprints into lightweight clusters when zoomed out (12.0 <= z < 14.5).
     */
    fun clusterBuildings(
        buildings: List<OsmBuilding>,
        zoomLevel: Float,
        isCommercial: Boolean
    ): List<BuildingClusterMarker> {
        if (buildings.isEmpty() || zoomLevel >= 14.5f) return emptyList()
        val cellDeg = if (zoomLevel < 13.0f) 0.008 else 0.004
        val buckets = LinkedHashMap<String, MutableList<OsmBuilding>>()
        for (b in buildings) {
            val k = "${floor(b.centerLat / cellDeg).toInt()}:${floor(b.centerLng / cellDeg).toInt()}"
            buckets.getOrPut(k) { mutableListOf() }.add(b)
        }
        return buckets.entries.map { (k, list) ->
            BuildingClusterMarker(
                id = "bcl_${if (isCommercial) "c" else "r"}_$k",
                lat = list.map { it.centerLat }.average(),
                lng = list.map { it.centerLng }.average(),
                count = list.size,
                isCommercial = isCommercial
            )
        }
    }

    /**
     * Unified, spelling-tolerant search across places, categories, stops, terminals,
     * 6 municipalities, 218 PSGC barangays, named public/commercial buildings, and roads/features.
     * Strictly excludes private residential houses!
     */
    fun searchAll(
        rawQuery: String,
        places: List<MarinduquePlace>,
        stops: List<Stop>,
        buildings: List<OsmBuilding>,
        environmentFeatures: List<NaturalFeatureGeometry>,
        maxResults: Int = 12
    ): List<UnifiedSearchResult> {
        val q = normalizeForMatch(rawQuery)
        if (q.isEmpty()) return emptyList()
        val tokens = q.split(" ").filter { it.isNotBlank() }

        val results = mutableListOf<UnifiedSearchResult>()

        // 1. Check if query matches a PlaceCategory keyword directly
        val matchedCategories = PlaceCategory.entries.filter { cat ->
            cat.searchKeywords.any { kw -> kw.contains(q) || q.contains(kw) } ||
                normalizeForMatch(cat.titleEn).contains(q) ||
                normalizeForMatch(cat.titleFil).contains(q)
        }.toSet()

        // 2. Search verified commuter stops
        for (s in stops) {
            val hay = normalizeForMatch("${s.name} ${s.barangay} ${s.kind}")
            val sc = matchScore(q, tokens, normalizeForMatch(s.name), hay)
            if (sc > 0) {
                results += UnifiedSearchResult(
                    id = "res_stop_${s.id}",
                    title = s.name,
                    subtitle = "${s.barangay.ifBlank { "Marinduque" }} · ${s.kind.replaceFirstChar { it.uppercase() }}",
                    kind = if (s.kind == "port" || s.kind == "terminal") SearchResultKind.TERMINAL else SearchResultKind.STOP,
                    lat = s.lat,
                    lng = s.lng,
                    score = sc + 15,
                    stop = s
                )
            }
        }

        // 3. Search real mapped places & establishments
        for (p in places) {
            if (p.verificationStatus == PlaceVerificationStatus.INACTIVE || p.verificationStatus == PlaceVerificationStatus.UNAVAILABLE) continue
            val nameNorm = normalizeForMatch(p.name)
            val hay = normalizeForMatch("${p.name} ${p.category.titleEn} ${p.subCategory} ${p.municipality} ${p.barangay} ${p.address}")
            var sc = matchScore(q, tokens, nameNorm, hay)
            if (sc == 0 && p.category in matchedCategories) sc = 48
            if (sc > 0) {
                val verBoost = if (p.verificationStatus == PlaceVerificationStatus.VERIFIED) 8 else 0
                results += UnifiedSearchResult(
                    id = "res_place_${p.id}",
                    title = p.name,
                    subtitle = "${p.category.titleEn} · ${p.municipality.ifBlank { "Marinduque" }} · ${p.verificationStatus.labelEn}",
                    kind = SearchResultKind.PLACE,
                    lat = p.lat,
                    lng = p.lng,
                    score = sc + verBoost,
                    place = p
                )
            }
        }

        // 4. Search all 6 Marinduque Municipalities
        for (m in MarinduqueDirectory.municipalities) {
            val nameNorm = normalizeForMatch(m.name)
            val sc = matchScore(q, tokens, nameNorm, "$nameNorm marinduque municipality bayan")
            if (sc > 0) {
                val center = MarinduqueMunicipalityCenters.centers[m.name] ?: (13.395 to 121.955)
                results += UnifiedSearchResult(
                    id = "res_muni_${m.code}",
                    title = "${m.name}, Marinduque",
                    subtitle = "Municipality · ${m.barangays.size} PSGC barangays",
                    kind = SearchResultKind.MUNICIPALITY,
                    lat = center.first,
                    lng = center.second,
                    score = sc + 18,
                    municipalityName = m.name
                )
            }
        }

        // 5. Search all 218 PSGC Barangays
        for (m in MarinduqueDirectory.municipalities) {
            val center = MarinduqueMunicipalityCenters.centers[m.name] ?: (13.395 to 121.955)
            for (b in m.barangays) {
                val nameNorm = normalizeForMatch(b.name)
                val hay = "$nameNorm ${normalizeForMatch(m.name)} barangay"
                val sc = matchScore(q, tokens, nameNorm, hay)
                if (sc > 0) {
                    val matchedStop = stops.firstOrNull {
                        it.barangay.contains(b.name, ignoreCase = true) || it.name.contains(b.name, ignoreCase = true)
                    }
                    results += UnifiedSearchResult(
                        id = "res_brgy_${b.id}",
                        title = "Brgy. ${b.name}",
                        subtitle = "${m.name}, Marinduque · PSGC Barangay",
                        kind = SearchResultKind.BARANGAY,
                        lat = matchedStop?.lat ?: center.first,
                        lng = matchedStop?.lng ?: center.second,
                        score = sc + 6,
                        barangay = b
                    )
                }
            }
        }

        // 6. Search named public/commercial buildings (strictly excluding private houses!)
        for (b in buildings) {
            if (b.category == BuildingCategory.HOUSE || !b.hasOfficialName) continue
            val nameNorm = normalizeForMatch(b.name)
            val sc = matchScore(q, tokens, nameNorm, "$nameNorm ${normalizeForMatch(b.subType)} ${normalizeForMatch(b.address)}")
            if (sc > 0) {
                results += UnifiedSearchResult(
                    id = "res_bldg_${b.id}",
                    title = b.name,
                    subtitle = "${b.subType} · ${b.address}",
                    kind = SearchResultKind.BUILDING,
                    lat = b.centerLat,
                    lng = b.centerLng,
                    score = sc,
                    building = b
                )
            }
        }

        // 7. Search named roads, rivers, beaches, parks currently loaded
        for (f in environmentFeatures) {
            if (f.name.isBlank() || f.points.isEmpty()) continue
            val nameNorm = normalizeForMatch(f.name)
            val sc = matchScore(q, tokens, nameNorm, "$nameNorm ${normalizeForMatch(f.type.labelEn)} ${normalizeForMatch(f.municipality)}")
            if (sc > 0) {
                val mid = f.points[f.points.size / 2]
                results += UnifiedSearchResult(
                    id = "res_geo_${f.id}",
                    title = f.name,
                    subtitle = "${f.type.labelEn} · ${f.municipality.ifBlank { "Marinduque" }}",
                    kind = SearchResultKind.GEO_FEATURE,
                    lat = mid.first,
                    lng = mid.second,
                    score = sc - 2
                )
            }
        }

        return results
            .sortedByDescending { it.score }
            .distinctBy { "${normalizeForMatch(it.title)}:${it.kind}" }
            .take(maxResults)
    }

    /**
     * Normalizes queries and handles common Marinduque spelling variations (e.g. Balancan -> Balanacan, Sta. -> Santa).
     */
    fun normalizeForMatch(input: String): String {
        var s = input.lowercase(Locale.US)
            .replace(Regex("[^a-z0-9\\s]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
        s = s.replace("balancan", "balanacan")
            .replace("sta cruz", "santa cruz")
            .replace("st cruz", "santa cruz")
            .replace("brgy ", "")
            .replace("boak", "boac")
            .replace("torijos", "torrijos")
            .replace("buena vista", "buenavista")
        return s.trim()
    }

    private fun matchScore(query: String, tokens: List<String>, titleNorm: String, haystack: String): Int {
        if (titleNorm == query) return 100
        if (titleNorm.startsWith(query)) return 88
        if (titleNorm.contains(query)) return 74
        if (haystack.contains(query)) return 58
        if (tokens.size > 1 && tokens.all { haystack.contains(it) }) return 54
        // Light 1-character typo tolerance for >= 5 char single queries
        if (query.length >= 5 && tokens.size == 1) {
            val words = titleNorm.split(" ")
            if (words.any { it.length >= 4 && editDistanceAtMostOne(query, it) }) return 46
        }
        return 0
    }

    private fun editDistanceAtMostOne(a: String, b: String): Boolean {
        if (abs(a.length - b.length) > 1) return false
        var i = 0
        var j = 0
        var diffs = 0
        while (i < a.length && j < b.length) {
            if (a[i] == b[j]) {
                i++; j++
            } else {
                diffs++
                if (diffs > 1) return false
                when {
                    a.length > b.length -> i++
                    b.length > a.length -> j++
                    else -> { i++; j++ }
                }
            }
        }
        if (i < a.length || j < b.length) diffs++
        return diffs <= 1
    }

    private fun prettyLabel(raw: String): String =
        raw.split("_", "-").filter { it.isNotBlank() }.joinToString(" ") { w ->
            w.replaceFirstChar { it.uppercase() }
        }

    fun todayIsoDate(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
}

/**
 * Local durable persistence for admin-verified public places and submitted place corrections
 * (non-destructive, works alongside Firestore without modifying existing Firestore schemas/rules).
 */
class PlaceRegistryStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(
        "moryongo_places_registry_v1",
        Context.MODE_PRIVATE
    )
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun loadAdminPlaces(): List<MarinduquePlace> {
        val raw = prefs.getString("admin_places", null) ?: return emptyList()
        return runCatching { json.decodeFromString<List<MarinduquePlace>>(raw) }.getOrDefault(emptyList())
    }

    fun saveAdminPlaces(list: List<MarinduquePlace>) {
        prefs.edit().putString("admin_places", json.encodeToString(list)).apply()
    }

    fun loadCorrections(): List<PlaceCorrectionSubmission> {
        val raw = prefs.getString("place_corrections", null) ?: return emptyList()
        return runCatching { json.decodeFromString<List<PlaceCorrectionSubmission>>(raw) }.getOrDefault(emptyList())
    }

    fun saveCorrections(list: List<PlaceCorrectionSubmission>) {
        prefs.edit().putString("place_corrections", json.encodeToString(list)).apply()
    }
}
