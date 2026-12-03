package com.example.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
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
    val roofStyle: String, // "gabled" | "flat" | "pitched"
    val address: String,
    val tags: Map<String, String>
)

data class BuildingFetchResult(
    val buildings: List<OsmBuilding>,
    val fromCache: Boolean = false,
    val error: String? = null
)

object OsmBuildingRepository {
    private val endpoints = listOf(
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
    )

    private val tileCache = object : LinkedHashMap<String, List<OsmBuilding>>(32, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, List<OsmBuilding>>?): Boolean {
            return size > 48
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

    private const val CELL_SIZE = 0.006 // ~660m cell grid

    /**
     * Loads real OpenStreetMap building footprints, businesses, and houses
     * around the requested center inside Marinduque.
     */
    suspend fun fetchBuildingsAround(
        centerLat: Double,
        centerLng: Double,
        spanLat: Double = 0.0055,
        spanLng: Double = 0.0055
    ): BuildingFetchResult {
        val clampedLat = centerLat.coerceIn(13.16, 13.58)
        val clampedLng = centerLng.coerceIn(121.79, 122.20)
        val cellLat = floor(clampedLat / CELL_SIZE).toInt()
        val cellLng = floor(clampedLng / CELL_SIZE).toInt()
        val cacheKey = "$cellLat:$cellLng"

        synchronized(tileCache) {
            tileCache[cacheKey]?.let { cached ->
                return BuildingFetchResult(buildings = cached, fromCache = true)
            }
        }

        val halfLat = spanLat.coerceIn(0.0028, 0.0075)
        val halfLng = spanLng.coerceIn(0.0028, 0.0075)
        val south = (clampedLat - halfLat).coerceAtLeast(13.14)
        val north = (clampedLat + halfLat).coerceAtMost(13.60)
        val west = (clampedLng - halfLng).coerceAtLeast(121.78)
        val east = (clampedLng + halfLng).coerceAtMost(122.22)

        val query = """
            [out:json][timeout:10];
            (
              way["building"]($south,$west,$north,$east);
              node["shop"]($south,$west,$north,$east);
              node["amenity"]($south,$west,$north,$east);
              node["tourism"]($south,$west,$north,$east);
              node["office"]($south,$west,$north,$east);
            );
            out body;
            >;
            out skel qt;
        """.trimIndent()

        return withContext(Dispatchers.IO) {
            var lastError: String? = null
            for (endpoint in endpoints) {
                val result = runCatching {
                    val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 7000
                        readTimeout = 9000
                        doOutput = true
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                        setRequestProperty("User-Agent", "MoryonGo-Android/1.0 (Marinduque 3D map)")
                    }
                    val payload = "data=" + URLEncoder.encode(query, "UTF-8")
                    conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                    val code = conn.responseCode
                    if (code != 200) {
                        error("HTTP $code")
                    }
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    parseOverpassJson(body)
                }
                if (result.isSuccess) {
                    val buildings = result.getOrThrow()
                    synchronized(tileCache) {
                        tileCache[cacheKey] = buildings
                    }
                    return@withContext BuildingFetchResult(buildings = buildings, fromCache = false)
                } else {
                    lastError = result.exceptionOrNull()?.message ?: "Network error"
                }
            }
            BuildingFetchResult(
                buildings = emptyList(),
                fromCache = false,
                error = lastError ?: "Could not load 3D buildings"
            )
        }
    }

    private fun parseOverpassJson(raw: String): List<OsmBuilding> {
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
                    if (!lat.isNaN() && !lon.isNaN()) {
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
            val nds = way.optJSONArray("nodes") ?: continue
            val pts = mutableListOf<Pair<Double, Double>>()
            for (j in 0 until nds.length()) {
                val pt = nodeCoords[nds.optLong(j)]
                if (pt != null) pts += pt
            }
            // Drop duplicate closing node
            if (pts.size >= 4 && pts.first() == pts.last()) {
                pts.removeAt(pts.lastIndex)
            }
            if (pts.size < 3) continue

            val tags = extractTags(way.optJSONObject("tags"))
            val building = buildOsmBuilding(
                id = "way/$id",
                pts = pts,
                tags = tags
            )
            parsed += building
            if (parsed.size >= 380) break
        }

        // Attach OSM business/civic POI nodes to enclosing buildings or create footprint models
        val usedPoiIds = mutableSetOf<Long>()
        for (poi in poiNodes) {
            val poiId = poi.optLong("id")
            val lat = poi.optDouble("lat")
            val lon = poi.optDouble("lon")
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
                val mergedTags = existing.tags + tags
                parsed[attachedIndex] = buildOsmBuilding(
                    id = existing.id,
                    pts = existing.polygon,
                    tags = mergedTags
                )
                usedPoiIds += poiId
            } else {
                // Only add standalone POI footprint if no building already sits right on top of it
                val nearExisting = parsed.any {
                    hypot((it.centerLat - lat) * 111320.0, (it.centerLng - lon) * 108200.0) < 10.0
                }
                if (!nearExisting && parsed.size < 420) {
                    val dLat = 0.000048 // ~5.3m half-size
                    val dLng = 0.000056 // ~6.0m half-size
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
                    usedPoiIds += poiId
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
        val cLat = pts.map { it.first }.average()
        val cLng = pts.map { it.second }.average()
        val area = computeAreaSqM(pts, cLat)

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

        val parsedLevels = tags["building:levels"]?.toFloatOrNull()?.roundToInt()?.coerceIn(1, 12)
        val parsedHeight = tags["height"]?.replace("m", "", ignoreCase = true)?.trim()?.toFloatOrNull()?.coerceIn(3f, 45f)

        val defaultLevels = when (category) {
            BuildingCategory.CIVIC -> if (bType in setOf("church", "cathedral")) 3 else 2
            BuildingCategory.BUSINESS -> if (area > 220.0) 2 else 2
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
        raw.split("_", "-").joinToString(" ") { part ->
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
