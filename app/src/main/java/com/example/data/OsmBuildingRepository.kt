package com.example.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt

enum class BuildingCategory(val label: String, val filLabel: String) {
    BUSINESS("Business", "Negosyo"),
    CIVIC("Civic & Landmark", "Pampubliko"),
    HOUSE("House", "Bahay"),
    BUILDING("Building", "Gusali")
}

data class OsmBuilding(
    val id: String,
    val name: String,
    val hasOfficialName: Boolean,
    val category: BuildingCategory,
    val subType: String,
    val polygon: List<Pair<Double, Double>>, // (lat, lng)
    val centerLat: Double,
    val centerLng: Double,
    val heightMeters: Float,
    val levels: Int,
    val areaSqM: Double,
    val roofStyle: String, // "gabled" | "flat"
    val address: String,
    val tags: Map<String, String>
)

data class BuildingFetchResult(
    val buildings: List<OsmBuilding>,
    val fromCache: Boolean = false,
    val source: String = "openstreetmap.org",
    val error: String? = null
)

object OsmBuildingRepository {
    // Fallback free Overpass mirrors (used only if official api.openstreetmap.org fails)
    private val overpassEndpoints = listOf(
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://lz4.overpass-api.de/api/interpreter"
    )

    private val tileCache = object : LinkedHashMap<String, List<OsmBuilding>>(48, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, List<OsmBuilding>>?): Boolean {
            return size > 64
        }
    }

    private val municipalityCenters = listOf(
        Triple("Boac", 13.4466, 121.8417),
        Triple("Mogpog", 13.4748, 121.8606),
        Triple("Santa Cruz", 13.4765, 122.0285),
        Triple("Torrijos", 13.3220, 122.0835),
        Triple("Buenavista", 13.2547, 121.9438),
        Triple("Gasan", 13.3266, 121.8473)
    )

    const val CELL_SIZE = 0.0045 // ~500m grid cell (fast, compact, zero timeout)

    fun cellKeyFor(lat: Double, lng: Double): Pair<Int, Int> {
        val clampedLat = lat.coerceIn(13.15, 13.59)
        val clampedLng = lng.coerceIn(121.79, 122.21)
        return floor(clampedLat / CELL_SIZE).toInt() to floor(clampedLng / CELL_SIZE).toInt()
    }

    /**
     * Collects cached buildings from the current cell + immediate neighbor cells so panning is seamless.
     */
    private fun collectNearbyCached(cellLat: Int, cellLng: Int): List<OsmBuilding> {
        val merged = LinkedHashMap<String, OsmBuilding>()
        synchronized(tileCache) {
            for (dLat in -1..1) {
                for (dLng in -1..1) {
                    val list = tileCache["${cellLat + dLat}:${cellLng + dLng}"] ?: continue
                    for (b in list) {
                        merged.putIfAbsent(b.id, b)
                    }
                }
            }
        }
        return merged.values.take(450)
    }

    /**
     * Loads real OpenStreetMap building footprints, businesses, and houses
     * directly from free OpenStreetMap (api.openstreetmap.org) with Overpass fallbacks.
     */
    suspend fun fetchBuildingsAround(
        centerLat: Double,
        centerLng: Double
    ): BuildingFetchResult {
        val clampedLat = centerLat.coerceIn(13.15, 13.59)
        val clampedLng = centerLng.coerceIn(121.79, 122.21)
        val (cellLat, cellLng) = cellKeyFor(clampedLat, clampedLng)
        val cacheKey = "$cellLat:$cellLng"

        val alreadyCached = synchronized(tileCache) { tileCache.containsKey(cacheKey) }
        if (alreadyCached) {
            return BuildingFetchResult(
                buildings = collectNearbyCached(cellLat, cellLng),
                fromCache = true,
                source = "openstreetmap.org"
            )
        }

        // Exact bounding box for this grid cell + small overlap margin
        val margin = 0.0006
        val south = (cellLat * CELL_SIZE - margin).coerceAtLeast(13.14)
        val north = ((cellLat + 1) * CELL_SIZE + margin).coerceAtMost(13.60)
        val west = (cellLng * CELL_SIZE - margin).coerceAtLeast(121.78)
        val east = ((cellLng + 1) * CELL_SIZE + margin).coerceAtMost(122.22)

        return withContext(Dispatchers.IO) {
            // 1. Primary: Official OpenStreetMap free REST Map API (fast, reliable, zero Overpass timeouts)
            val osmDirect = runCatching {
                val bbox = String.format(Locale.US, "%.5f,%.5f,%.5f,%.5f", west, south, east, north)
                val url = URL("https://api.openstreetmap.org/api/0.6/map.json?bbox=$bbox")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 6500
                    readTimeout = 8500
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "MoryonGo-Android/1.0 (https://www.openstreetmap.org Marinduque 3D)")
                }
                try {
                    if (conn.responseCode != 200) error("OSM HTTP ${conn.responseCode}")
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    parseOsmElementsJson(body)
                } finally {
                    conn.disconnect()
                }
            }
            if (osmDirect.isSuccess) {
                val list = osmDirect.getOrThrow()
                synchronized(tileCache) { tileCache[cacheKey] = list }
                return@withContext BuildingFetchResult(
                    buildings = collectNearbyCached(cellLat, cellLng),
                    fromCache = false,
                    source = "openstreetmap.org"
                )
            }

            // 2. Fallbacks: Free Overpass mirrors (compact query)
            val sStr = String.format(Locale.US, "%.5f", south)
            val wStr = String.format(Locale.US, "%.5f", west)
            val nStr = String.format(Locale.US, "%.5f", north)
            val eStr = String.format(Locale.US, "%.5f", east)
            val query = "[out:json][timeout:10];(way[\"building\"]($sStr,$wStr,$nStr,$eStr);node[\"shop\"]($sStr,$wStr,$nStr,$eStr);node[\"amenity\"]($sStr,$wStr,$nStr,$eStr);node[\"tourism\"]($sStr,$wStr,$nStr,$eStr););out body;>;out skel qt;"

            var lastError = osmDirect.exceptionOrNull()?.message
            for (endpoint in overpassEndpoints) {
                val result = runCatching {
                    val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 6500
                        readTimeout = 8500
                        doOutput = true
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                        setRequestProperty("User-Agent", "MoryonGo-Android/1.0 (Marinduque 3D)")
                    }
                    try {
                        val payload = "data=" + URLEncoder.encode(query, "UTF-8")
                        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                        if (conn.responseCode != 200) error("Overpass HTTP ${conn.responseCode}")
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        parseOsmElementsJson(body)
                    } finally {
                        conn.disconnect()
                    }
                }
                if (result.isSuccess) {
                    val list = result.getOrThrow()
                    synchronized(tileCache) { tileCache[cacheKey] = list }
                    return@withContext BuildingFetchResult(
                        buildings = collectNearbyCached(cellLat, cellLng),
                        fromCache = false,
                        source = "overpass"
                    )
                } else {
                    lastError = result.exceptionOrNull()?.message
                }
            }

            // Return any already-cached neighboring buildings gracefully instead of breaking the map
            val fallbackCached = collectNearbyCached(cellLat, cellLng)
            BuildingFetchResult(
                buildings = fallbackCached,
                fromCache = fallbackCached.isNotEmpty(),
                error = if (fallbackCached.isEmpty()) (lastError ?: "Could not load OpenStreetMap 3D buildings") else null
            )
        }
    }

    private fun parseOsmElementsJson(raw: String): List<OsmBuilding> {
        val root = JSONObject(raw)
        val elements = root.optJSONArray("elements") ?: return emptyList()

        val nodeCoords = HashMap<Long, Pair<Double, Double>>(2048)
        val poiNodes = mutableListOf<JSONObject>()
        val buildingWays = mutableListOf<JSONObject>()

        for (i in 0 until elements.length()) {
            val el = elements.optJSONObject(i) ?: continue
            when (el.optString("type")) {
                "node" -> {
                    val id = el.optLong("id")
                    val lat = el.optDouble("lat", Double.NaN)
                    val lon = el.optDouble("lon", Double.NaN)
                    if (lat.isFinite() && lon.isFinite()) {
                        nodeCoords[id] = lat to lon
                        val tags = el.optJSONObject("tags")
                        if (tags != null && (
                                tags.has("shop") || tags.has("amenity") ||
                                tags.has("tourism") || tags.has("office")
                            )
                        ) {
                            poiNodes += el
                        }
                    }
                }
                "way" -> {
                    val tags = el.optJSONObject("tags")
                    if (tags != null && tags.has("building")) {
                        buildingWays += el
                    }
                }
            }
        }

        val parsed = mutableListOf<OsmBuilding>()
        for (way in buildingWays) {
            val id = way.optLong("id")
            val pts = mutableListOf<Pair<Double, Double>>()
            val nds = way.optJSONArray("nodes")
            if (nds != null) {
                for (j in 0 until nds.length()) {
                    val pt = nodeCoords[nds.optLong(j)]
                    if (pt != null && pt.first.isFinite() && pt.second.isFinite()) {
                        if (pts.isEmpty() || pts.last() != pt) pts += pt
                    }
                }
            }
            if (pts.size >= 4 && pts.first() == pts.last()) {
                pts.removeAt(pts.lastIndex)
            }
            if (pts.size < 3) continue

            val tags = extractTags(way.optJSONObject("tags"))
            parsed += buildOsmBuilding(id = "way/$id", pts = pts, tags = tags)
            if (parsed.size >= 340) break
        }

        // Attach OSM business/civic POI nodes to enclosing buildings or build clean footprints
        for (poi in poiNodes) {
            val poiId = poi.optLong("id")
            val lat = poi.optDouble("lat", Double.NaN)
            val lon = poi.optDouble("lon", Double.NaN)
            if (!lat.isFinite() || !lon.isFinite()) continue
            val tags = extractTags(poi.optJSONObject("tags"))
            val poiName = tags["name"] ?: continue

            var attachedIndex = -1
            for (idx in parsed.indices) {
                val b = parsed[idx]
                if (!b.hasOfficialName && isPointInPolygon(lat, lon, b.polygon)) {
                    attachedIndex = idx
                    break
                }
            }
            if (attachedIndex >= 0) {
                val existing = parsed[attachedIndex]
                parsed[attachedIndex] = buildOsmBuilding(
                    id = existing.id,
                    pts = existing.polygon,
                    tags = existing.tags + tags
                )
            } else {
                val nearExisting = parsed.any {
                    hypot((it.centerLat - lat) * 111320.0, (it.centerLng - lon) * 108200.0) < 10.0
                }
                if (!nearExisting && parsed.size < 380) {
                    val dLat = 0.000048
                    val dLng = 0.000056
                    val rect = listOf(
                        (lat - dLat) to (lon - dLng),
                        (lat - dLat) to (lon + dLng),
                        (lat + dLat) to (lon + dLng),
                        (lat + dLat) to (lon - dLng)
                    )
                    parsed += buildOsmBuilding(
                        id = "node/$poiId",
                        pts = rect,
                        tags = tags + ("name" to poiName)
                    )
                }
            }
        }

        return parsed
    }

    private fun extractTags(obj: JSONObject?): Map<String, String> {
        if (obj == null) return emptyMap()
        val map = LinkedHashMap<String, String>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = obj.optString(k, "").trim()
            if (v.isNotEmpty()) map[k] = v
        }
        return map
    }

    private fun buildOsmBuilding(
        id: String,
        pts: List<Pair<Double, Double>>,
        tags: Map<String, String>
    ): OsmBuilding {
        val cLat = pts.map { it.first }.average().takeIf { it.isFinite() } ?: 13.4466
        val cLng = pts.map { it.second }.average().takeIf { it.isFinite() } ?: 121.8417
        val area = computeAreaSqM(pts, cLat).takeIf { it.isFinite() && it > 0.0 } ?: 45.0

        val bType = tags["building"]?.lowercase().orEmpty()
        val shop = tags["shop"]?.lowercase().orEmpty()
        val amenity = tags["amenity"]?.lowercase().orEmpty()
        val office = tags["office"]?.lowercase().orEmpty()
        val tourism = tags["tourism"]?.lowercase().orEmpty()

        val category = when {
            shop.isNotEmpty() || office.isNotEmpty() || tourism in setOf("hotel", "guest_house", "resort", "motel", "hostel") ||
                amenity in setOf("restaurant", "cafe", "fast_food", "bank", "pharmacy", "fuel", "marketplace", "bar", "clinic", "atm") ||
                bType in setOf("commercial", "retail", "office", "hotel", "supermarket", "shop", "warehouse", "industrial") ->
                BuildingCategory.BUSINESS

            amenity in setOf("school", "college", "university", "hospital", "place_of_worship", "townhall", "police", "fire_station", "library", "community_centre", "public_building", "post_office") ||
                bType in setOf("church", "cathedral", "chapel", "school", "university", "hospital", "civic", "public", "government", "grandstand", "sports_hall") ->
                BuildingCategory.CIVIC

            bType in setOf("house", "residential", "detached", "semidetached_house", "bungalow", "terrace", "apartments", "hut", "cabin", "farm") ->
                BuildingCategory.HOUSE

            area in 16.0..185.0 && shop.isEmpty() && amenity.isEmpty() && office.isEmpty() ->
                BuildingCategory.HOUSE

            else -> BuildingCategory.BUILDING
        }

        val officialName = tags["name"] ?: tags["brand"] ?: tags["operator"]
        val hasOfficial = !officialName.isNullOrBlank()

        val rawSub = when {
            shop.isNotEmpty() -> "Shop · ${prettyTag(shop)}"
            amenity.isNotEmpty() -> prettyTag(amenity)
            tourism.isNotEmpty() -> prettyTag(tourism)
            office.isNotEmpty() -> "Office · ${prettyTag(office)}"
            bType.isNotEmpty() && bType != "yes" -> prettyTag(bType)
            category == BuildingCategory.HOUSE -> "Residential House"
            category == BuildingCategory.BUSINESS -> "Commercial Building"
            category == BuildingCategory.CIVIC -> "Civic Structure"
            else -> "Marinduque Structure"
        }

        val nearestMuni = nearestMunicipality(cLat, cLng)
        val displayName = when {
            hasOfficial -> officialName!!
            category == BuildingCategory.HOUSE -> "Residential House · $nearestMuni"
            category == BuildingCategory.BUSINESS -> "$rawSub · $nearestMuni"
            category == BuildingCategory.CIVIC -> "$rawSub · $nearestMuni"
            else -> "Building · $nearestMuni"
        }

        val parsedLevels = tags["building:levels"]?.toFloatOrNull()?.takeIf { it.isFinite() }?.roundToInt()?.coerceIn(1, 12)
        val parsedHeight = tags["height"]?.replace("m", "", ignoreCase = true)?.trim()?.toFloatOrNull()?.takeIf { it.isFinite() }?.coerceIn(3f, 45f)

        val defaultLevels = when (category) {
            BuildingCategory.CIVIC -> if (bType in setOf("church", "cathedral")) 3 else 2
            BuildingCategory.BUSINESS -> 2
            BuildingCategory.HOUSE -> if (area > 130.0) 2 else 1
            BuildingCategory.BUILDING -> if (area > 250.0) 2 else 1
        }
        val levels = parsedLevels ?: defaultLevels
        val heightMeters = parsedHeight ?: when {
            bType in setOf("church", "cathedral") -> 13.5f
            category == BuildingCategory.CIVIC -> max(6.8f, levels * 3.6f)
            category == BuildingCategory.BUSINESS -> max(5.6f, levels * 3.3f)
            else -> max(4.2f, levels * 3.1f)
        }

        val roofTag = tags["roof:shape"]?.lowercase().orEmpty()
        val roofStyle = when {
            roofTag in setOf("gabled", "hipped", "pyramidal") -> "gabled"
            roofTag == "flat" -> "flat"
            category == BuildingCategory.HOUSE || bType in setOf("church", "cathedral", "chapel", "school") -> "gabled"
            else -> "flat"
        }

        val street = tags["addr:street"]
        val brgy = tags["addr:barangay"] ?: tags["addr:suburb"] ?: tags["addr:village"]
        val city = tags["addr:city"] ?: tags["addr:municipality"] ?: nearestMuni
        val addressParts = listOfNotNull(
            street?.takeIf { it.isNotBlank() },
            brgy?.takeIf { it.isNotBlank() },
            "$city, Marinduque"
        )

        return OsmBuilding(
            id = id,
            name = displayName,
            hasOfficialName = hasOfficial,
            category = category,
            subType = rawSub,
            polygon = pts,
            centerLat = cLat,
            centerLng = cLng,
            heightMeters = heightMeters,
            levels = levels,
            areaSqM = area,
            roofStyle = roofStyle,
            address = addressParts.joinToString(", "),
            tags = tags
        )
    }

    private fun prettyTag(raw: String): String =
        raw.split("_", "-").filter { it.isNotBlank() }.joinToString(" ") { part ->
            part.replaceFirstChar { it.uppercase() }
        }

    private fun nearestMunicipality(lat: Double, lng: Double): String {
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

    private fun computeAreaSqM(pts: List<Pair<Double, Double>>, refLat: Double): Double {
        if (pts.size < 3) return 0.0
        val cosLat = cos(refLat * PI / 180.0)
        val mPerDegLat = 111320.0
        val mPerDegLng = 111320.0 * cosLat
        var sum = 0.0
        for (i in pts.indices) {
            val (lat1, lng1) = pts[i]
            val (lat2, lng2) = pts[(i + 1) % pts.size]
            val x1 = lng1 * mPerDegLng
            val y1 = lat1 * mPerDegLat
            val x2 = lng2 * mPerDegLng
            val y2 = lat2 * mPerDegLat
            sum += (x1 * y2 - x2 * y1)
        }
        return abs(sum) * 0.5
    }

    fun isPointInPolygon(lat: Double, lng: Double, poly: List<Pair<Double, Double>>): Boolean {
        if (poly.size < 3) return false
        var inside = false
        var j = poly.lastIndex
        for (i in poly.indices) {
            val yi = poly[i].first
            val xi = poly[i].second
            val yj = poly[j].first
            val xj = poly[j].second
            val intersect = ((yi > lat) != (yj > lat)) &&
                (lng < (xj - xi) * (lat - yi) / ((yj - yi) + 1e-12) + xi)
            if (intersect) inside = !inside
            j = i
        }
        return inside
    }
}
