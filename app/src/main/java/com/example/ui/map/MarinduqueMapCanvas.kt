package com.example.ui.map

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import com.example.data.BuildingCategory
import com.example.data.EnvironmentFeatureType
import com.example.data.GeoPoint
import com.example.data.GpsTrackingStatus
import com.example.data.GpsVehicleBeacon
import com.example.data.HubCategory
import com.example.data.LiveGpsPoint
import com.example.data.LiveSessionDerivedState
import com.example.data.LiveTrackingSession
import com.example.data.MapBaseStyle
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.MapTileHealth
import com.example.data.MapTileLoadStatus
import com.example.data.MarinduquePlace
import com.example.data.MarinduquePlacesRepository
import com.example.data.MunicipalityBoundaryPolygon
import com.example.data.NaturalFeatureGeometry
import com.example.data.OfflineTileDiskBridge
import com.example.data.OfflineTileMath
import com.example.data.OsmBuilding
import com.example.data.PlaceClusterMarker
import com.example.data.ResidentialPrivacyGuard
import com.example.data.SavedPlace
import com.example.data.Stop
import com.example.data.StopClusterMarker
import com.example.data.TransitRoute
import com.example.data.TransportMode
import com.example.data.TransportTerminalRecord
import com.example.data.TripPlan
import com.example.ui.components.parseHexColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sinh
import kotlin.math.tan

// Approximate coastline polygon of Marinduque (Heart of the Philippines) in [lng, lat]
private val MARINDUQUE_COASTLINE = listOf(
    121.864 to 13.536,
    121.882 to 13.545,
    121.925 to 13.550,
    121.968 to 13.534,
    122.012 to 13.528,
    122.054 to 13.494,
    122.078 to 13.465,
    122.094 to 13.428,
    122.104 to 13.382,
    122.108 to 13.332,
    122.095 to 13.285,
    122.062 to 13.235,
    122.022 to 13.204,
    121.976 to 13.214,
    121.936 to 13.246,
    121.894 to 13.274,
    121.852 to 13.304,
    121.832 to 13.344,
    121.816 to 13.388,
    121.812 to 13.438,
    121.828 to 13.478,
    121.842 to 13.516,
    121.864 to 13.536
)

private val MANIWAYA_ISLAND = listOf(
    122.106 to 13.540, 122.134 to 13.544, 122.142 to 13.522,
    122.118 to 13.516, 122.104 to 13.528
)

private val TRES_REYES_ISLANDS = listOf(
    121.836 to 13.252, // Gaspar
    121.846 to 13.236, // Melchor
    121.828 to 13.226  // Baltazar
)

private object OsmTileCache {
    private val cache = object : LruCache<String, ImageBitmap>(220) {}
    private val inFlight = mutableSetOf<String>()

    fun get(key: String): ImageBitmap? = cache.get(key)

    /**
     * Reads already-cached disk tiles without touching the network (used by Island Map when offline cache exists).
     */
    suspend fun loadDiskOnlyTile(style: String, z: Int, x: Int, y: Int): ImageBitmap? {
        val key = "$style/$z/$x/$y"
        cache.get(key)?.let { return it }
        return withContext(Dispatchers.IO) {
            val diskBytes = OfflineTileDiskBridge.readTileBytes(style, z, x, y) ?: return@withContext null
            val decoded = runCatching {
                BitmapFactory.decodeByteArray(diskBytes, 0, diskBytes.size)?.asImageBitmap()
            }.getOrNull()
            if (decoded != null) cache.put(key, decoded)
            decoded
        }
    }

    suspend fun loadTile(style: String, z: Int, x: Int, y: Int): ImageBitmap? {
        val key = "$style/$z/$x/$y"
        cache.get(key)?.let { return it }
        synchronized(inFlight) {
            if (!inFlight.add(key)) return null
        }
        return try {
            withContext(Dispatchers.IO) {
                // Phase 6: Check persistent offline disk cache FIRST before hitting network
                val diskBytes = OfflineTileDiskBridge.readTileBytes(style, z, x, y)
                if (diskBytes != null) {
                    val decoded = runCatching {
                        BitmapFactory.decodeByteArray(diskBytes, 0, diskBytes.size)?.asImageBitmap()
                    }.getOrNull()
                    if (decoded != null) {
                        cache.put(key, decoded)
                        return@withContext decoded
                    }
                }

                // Public CDN mirrors for Street, Satellite, Satellite Labels, and Dedicated Night Mode
                // (never scrapes tile.openstreetmap.org)
                val custom = OfflineTileMath.customOfflineTileUrlTemplate
                val mirrors = buildList {
                    if (!custom.isNullOrBlank() && (style == "osm" || style == "satellite")) {
                        add(OfflineTileMath.tileUrlFor(style, z, x, y))
                    }
                    when (style) {
                        "satellite" -> {
                            add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/$z/$y/$x")
                            add("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/$z/$y/$x")
                        }
                        "satellite_labels" -> {
                            add("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/$z/$y/$x")
                            add("https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/$z/$y/$x")
                        }
                        "night" -> {
                            add("https://a.basemaps.cartocdn.com/dark_all/$z/$x/$y.png")
                            add("https://b.basemaps.cartocdn.com/dark_all/$z/$x/$y.png")
                            add("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/$z/$y/$x")
                        }
                        else -> {
                            add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/$z/$y/$x")
                            add("https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/$z/$y/$x")
                            add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/$z/$y/$x")
                        }
                    }
                }
                for (tileUrl in mirrors) {
                    val bytes = runCatching {
                        val conn = (URL(tileUrl).openConnection() as HttpURLConnection).apply {
                            connectTimeout = 5000
                            readTimeout = 5000
                            setRequestProperty("User-Agent", "MoryonGo/1.0 (Android; com.aistudio.moryongo.mrqnav)")
                            setRequestProperty("Accept", "image/jpeg,image/png,image/*;q=0.9")
                        }
                        try {
                            if (conn.responseCode == 200) {
                                conn.inputStream.use { it.readBytes() }.takeIf { it.size > 64 }
                            } else null
                        } finally {
                            conn.disconnect()
                        }
                    }.getOrNull()
                    if (bytes != null) {
                        val bmp = runCatching {
                            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                        }.getOrNull()
                        if (bmp != null) {
                            OfflineTileDiskBridge.writeTileBytes(style, z, x, y, bytes)
                            cache.put(key, bmp)
                            return@withContext bmp
                        }
                    }
                }
                null
            }
        } finally {
            synchronized(inFlight) { inFlight.remove(key) }
        }
    }
}

private fun lngToWorldX(lng: Double, zoom: Double): Double =
    ((lng + 180.0) / 360.0) * 256.0 * 2.0.pow(zoom)

private fun latToWorldY(lat: Double, zoom: Double): Double {
    val rad = lat.coerceIn(-85.0, 85.0) * PI / 180.0
    val merc = ln(tan(PI / 4.0 + rad / 2.0))
    return (1.0 - merc / PI) / 2.0 * 256.0 * 2.0.pow(zoom)
}

private fun worldXToLng(wx: Double, zoom: Double): Double =
    (wx / (256.0 * 2.0.pow(zoom))) * 360.0 - 180.0

private fun worldYToLat(wy: Double, zoom: Double): Double {
    val n = PI - 2.0 * PI * wy / (256.0 * 2.0.pow(zoom))
    return atan(sinh(n)) * 180.0 / PI
}

private fun distToSegment(p: Offset, a: Offset, b: Offset): Float {
    val dx = b.x - a.x
    val dy = b.y - a.y
    val lenSq = dx * dx + dy * dy
    if (lenSq <= 1e-4f) return hypot(p.x - a.x, p.y - a.y)
    val t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq).coerceIn(0f, 1f)
    return hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

@Composable
fun MarinduqueMapCanvas(
    stops: List<Stop>,
    routes: List<TransitRoute>,
    userLocation: GeoPoint,
    selectedStop: Stop?,
    highlightedRouteId: String?,
    activePlan: TripPlan?,
    mapStyle: String,
    centerLat: Double,
    centerLng: Double,
    zoomLevel: Float,
    buildings: List<OsmBuilding> = emptyList(),
    selectedBuilding: OsmBuilding? = null,
    is3DMode: Boolean = false,
    showAllStops: Boolean = true,
    showJeepneyRoutes: Boolean = true,
    layerVisibility: Map<MapLayerId, Boolean> = MapLayerManager.defaultVisibility(),
    satelliteLabelsEnabled: Boolean = true,
    municipalityBoundaries: List<MunicipalityBoundaryPolygon> = emptyList(),
    transportTerminals: List<TransportTerminalRecord> = emptyList(),
    savedPlaces: List<SavedPlace> = emptyList(),
    focusedBarangayLabel: Pair<String, GeoPoint>? = null,
    hasOfflineDownloadedTiles: Boolean = false,
    tileRetryTick: Int = 0,
    liveVehicles: List<GpsVehicleBeacon> = emptyList(),
    liveTrackingSessions: List<LiveTrackingSession> = emptyList(),
    currentUserId: String = "",
    userAccuracyM: Float = 0f,
    userHasAccuracy: Boolean = false,
    userHeading: Float = 0f,
    userHasHeading: Boolean = false,
    isLiveTrackingActive: Boolean = false,
    isLiveTrackingPaused: Boolean = false,
    liveTrailPoints: List<LiveGpsPoint> = emptyList(),
    replayedTrailPoints: List<LiveGpsPoint> = emptyList(),
    places: List<MarinduquePlace> = emptyList(),
    selectedPlace: MarinduquePlace? = null,
    environmentFeatures: List<NaturalFeatureGeometry> = emptyList(),
    onCameraMove: (lat: Double, lng: Double, zoom: Float) -> Unit,
    onStopTap: (Stop) -> Unit,
    onClusterTap: (StopClusterMarker) -> Unit = {},
    onRouteTap: (TransitRoute) -> Unit = {},
    onSavedPlaceTap: (SavedPlace) -> Unit = {},
    onMunicipalityTap: (MunicipalityBoundaryPolygon) -> Unit = {},
    onBuildingTap: (OsmBuilding) -> Unit = {},
    onPlaceTap: (MarinduquePlace) -> Unit = {},
    onPlaceClusterTap: (PlaceClusterMarker) -> Unit = {},
    onSessionTap: (LiveTrackingSession) -> Unit = {},
    onTileHealthChanged: (MapTileHealth) -> Unit = {},
    modifier: Modifier = Modifier
) {
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }
    var tileTrigger by remember { mutableIntStateOf(0) }

    val effectiveVisibility = remember(layerVisibility, showAllStops, showJeepneyRoutes) {
        layerVisibility.toMutableMap().apply {
            put(MapLayerId.ALL_STOPS, showAllStops)
            put(MapLayerId.JEEPNEY_ROUTES, showJeepneyRoutes)
        }
    }
    val orderedLayers = remember(effectiveVisibility) {
        MapLayerManager.orderedEnabledLayers(effectiveVisibility)
    }
    val clusteredStops = remember(stops, zoomLevel, selectedStop?.id) {
        MapLayerManager.clusterStops(stops, zoomLevel, selectedStop?.id)
    }
    val verifiedHubs = remember(stops, transportTerminals) {
        MapLayerManager.collectVerifiedHubs(stops, transportTerminals)
    }

    // Active place category filter + clustering (never duplicates pins when multiple categories are active)
    val enabledPlaceCategories = remember(effectiveVisibility) {
        MapLayerId.placeCategoryLayers
            .filter { MapLayerManager.isEnabled(effectiveVisibility, it) }
            .mapNotNull { it.linkedPlaceCategory }
            .toSet()
    }
    val visibleCategoryPlaces = remember(places, enabledPlaceCategories, selectedPlace?.id) {
        if (enabledPlaceCategories.isEmpty() && selectedPlace == null) {
            emptyList()
        } else {
            val base = places.filter { it.category in enabledPlaceCategories || it.id == selectedPlace?.id }
            if (selectedPlace != null && base.none { it.id == selectedPlace.id }) {
                base + selectedPlace
            } else {
                base
            }
        }
    }
    val clusteredPlaces = remember(visibleCategoryPlaces, zoomLevel, selectedPlace?.id) {
        MarinduquePlacesRepository.clusterPlaces(visibleCategoryPlaces, zoomLevel, selectedPlace?.id)
    }

    // Privacy-sanitized building footprints split into anonymous residential vs commercial/civic
    val sanitizedBuildings = remember(buildings) {
        buildings.map { ResidentialPrivacyGuard.sanitizeBuildingForDisplay(it) }
    }
    val residentialBuildings = remember(sanitizedBuildings) {
        sanitizedBuildings.filter { it.category == BuildingCategory.HOUSE }
    }
    val commercialCivicBuildings = remember(sanitizedBuildings) {
        sanitizedBuildings.filter { it.category != BuildingCategory.HOUSE }
    }
    val residentialClusters = remember(residentialBuildings, zoomLevel) {
        if (zoomLevel < 14.5f && residentialBuildings.isNotEmpty()) {
            MarinduquePlacesRepository.clusterBuildings(residentialBuildings, zoomLevel, isCommercial = false)
        } else emptyList()
    }
    val commercialClusters = remember(commercialCivicBuildings, zoomLevel) {
        if (zoomLevel < 14.5f && commercialCivicBuildings.isNotEmpty()) {
            MarinduquePlacesRepository.clusterBuildings(commercialCivicBuildings, zoomLevel, isCommercial = true)
        } else emptyList()
    }

    val latestLat by rememberUpdatedState(centerLat)
    val latestLng by rememberUpdatedState(centerLng)
    val latestZoom by rememberUpdatedState(zoomLevel)
    val latestClusters by rememberUpdatedState(clusteredStops)
    val latestPlaceClusters by rememberUpdatedState(clusteredPlaces)
    val latestHubs by rememberUpdatedState(verifiedHubs)
    val latestRoutes by rememberUpdatedState(routes)
    val latestSavedPlaces by rememberUpdatedState(savedPlaces)
    val latestBoundaries by rememberUpdatedState(municipalityBoundaries)
    val latestVisibility by rememberUpdatedState(effectiveVisibility)
    val latestBuildings by rememberUpdatedState(sanitizedBuildings)
    val latestCommercialBuildings by rememberUpdatedState(commercialCivicBuildings)
    val latestIs3D by rememberUpdatedState(is3DMode)
    val latestOnCameraMove by rememberUpdatedState(onCameraMove)
    val latestOnStopTap by rememberUpdatedState(onStopTap)
    val latestOnClusterTap by rememberUpdatedState(onClusterTap)
    val latestOnRouteTap by rememberUpdatedState(onRouteTap)
    val latestOnSavedPlaceTap by rememberUpdatedState(onSavedPlaceTap)
    val latestOnMunicipalityTap by rememberUpdatedState(onMunicipalityTap)
    val latestOnBuildingTap by rememberUpdatedState(onBuildingTap)
    val animatedUserLatOffset by animateFloatAsState(
        targetValue = (userLocation.lat - 13.385).toFloat(),
        animationSpec = tween(durationMillis = 420),
        label = "liveUserLatOffset"
    )
    val animatedUserLngOffset by animateFloatAsState(
        targetValue = (userLocation.lng - 121.965).toFloat(),
        animationSpec = tween(durationMillis = 420),
        label = "liveUserLngOffset"
    )
    val smoothUserLat = 13.385 + animatedUserLatOffset.toDouble()
    val smoothUserLng = 121.965 + animatedUserLngOffset.toDouble()

    val otherLiveSessions = remember(liveTrackingSessions, currentUserId) {
        liveTrackingSessions
            .filter { it.userId != currentUserId && it.status != "ended" }
            .distinctBy { it.userId }
    }
    val latestOtherLiveSessions by rememberUpdatedState(otherLiveSessions)
    val latestOnSessionTap by rememberUpdatedState(onSessionTap)
    val latestOnPlaceTap by rememberUpdatedState(onPlaceTap)
    val latestOnPlaceClusterTap by rememberUpdatedState(onPlaceClusterTap)
    val latestOnTileHealth by rememberUpdatedState(onTileHealthChanged)

    // Fetch visible street, satellite (+ labels), or night tiles in parallel, or hydrate disk-only tiles for Island Map
    LaunchedEffect(mapStyle, satelliteLabelsEnabled, centerLat, centerLng, zoomLevel.roundToInt(), canvasSize, tileRetryTick, hasOfflineDownloadedTiles) {
        if (canvasSize.width == 0 || canvasSize.height == 0) return@LaunchedEffect
        val baseStyle = MapBaseStyle.fromId(mapStyle)

        if (!baseStyle.usesNetworkTiles) {
            // Island Map: lightweight vector + read any cached offline street tiles from disk (zero network calls)
            latestOnTileHealth(MapTileHealth(styleId = mapStyle, status = MapTileLoadStatus.READY))
            if (hasOfflineDownloadedTiles) {
                val tileZ = zoomLevel.roundToInt().coerceIn(10, 14)
                val scale = 2.0.pow(zoomLevel.toDouble() - tileZ)
                val cx = lngToWorldX(centerLng, tileZ.toDouble())
                val cy = latToWorldY(centerLat, tileZ.toDouble())
                val halfW = (canvasSize.width / 2.0) / scale
                val halfH = (canvasSize.height / 2.0) / scale
                val minTx = floor((cx - halfW) / 256.0).toInt()
                val maxTx = floor((cx + halfW) / 256.0).toInt()
                val minTy = floor((cy - halfH) / 256.0).toInt()
                val maxTy = floor((cy + halfH) / 256.0).toInt()
                val maxIndex = (1 shl tileZ) - 1
                coroutineScope {
                    val jobs = mutableListOf<kotlinx.coroutines.Deferred<Boolean>>()
                    for (tx in minTx..maxTx) {
                        for (ty in minTy..maxTy) {
                            if (tx in 0..maxIndex && ty in 0..maxIndex && OsmTileCache.get("osm/$tileZ/$tx/$ty") == null) {
                                jobs += async { OsmTileCache.loadDiskOnlyTile("osm", tileZ, tx, ty) != null }
                            }
                        }
                    }
                    if (jobs.awaitAll().any { it }) tileTrigger++
                }
            }
            return@LaunchedEffect
        }

        val maxTileZ = if (mapStyle == "satellite") 18 else 17
        val tileZ = zoomLevel.roundToInt().coerceIn(9, maxTileZ)
        val scale = 2.0.pow(zoomLevel.toDouble() - tileZ)
        val cx = lngToWorldX(centerLng, tileZ.toDouble())
        val cy = latToWorldY(centerLat, tileZ.toDouble())
        val halfW = (canvasSize.width / 2.0) / scale
        val halfH = (canvasSize.height / 2.0) / scale
        val minTx = floor((cx - halfW) / 256.0).toInt()
        val maxTx = floor((cx + halfW) / 256.0).toInt()
        val minTy = floor((cy - halfH) / 256.0).toInt()
        val maxTy = floor((cy + halfH) / 256.0).toInt()
        val maxIndex = (1 shl tileZ) - 1

        val needed = mutableListOf<Pair<Int, Int>>()
        val neededLabels = mutableListOf<Pair<Int, Int>>()
        var alreadyCached = 0
        for (tx in minTx..maxTx) {
            for (ty in minTy..maxTy) {
                if (tx in 0..maxIndex && ty in 0..maxIndex) {
                    if (OsmTileCache.get("$mapStyle/$tileZ/$tx/$ty") == null) {
                        needed += tx to ty
                    } else {
                        alreadyCached++
                    }
                    if (mapStyle == "satellite" && satelliteLabelsEnabled &&
                        OsmTileCache.get("satellite_labels/$tileZ/$tx/$ty") == null
                    ) {
                        neededLabels += tx to ty
                    }
                }
            }
        }
        if (needed.isEmpty() && neededLabels.isEmpty()) {
            latestOnTileHealth(
                MapTileHealth(
                    styleId = mapStyle,
                    status = MapTileLoadStatus.READY,
                    loadedCount = alreadyCached
                )
            )
            return@LaunchedEffect
        }

        if (needed.isNotEmpty()) {
            latestOnTileHealth(
                MapTileHealth(
                    styleId = mapStyle,
                    status = MapTileLoadStatus.LOADING,
                    loadedCount = alreadyCached
                )
            )
        }

        var loadedNow = 0
        var failedNow = 0
        coroutineScope {
            val baseResults = needed.take(24).map { (tx, ty) ->
                async {
                    val loaded = OsmTileCache.loadTile(mapStyle, tileZ, tx, ty)
                    if (loaded != null) {
                        tileTrigger++
                        true
                    } else {
                        false
                    }
                }
            }.awaitAll()
            loadedNow = baseResults.count { it }
            failedNow = baseResults.count { !it }

            if (neededLabels.isNotEmpty()) {
                neededLabels.take(24).map { (tx, ty) ->
                    async {
                        val loaded = OsmTileCache.loadTile("satellite_labels", tileZ, tx, ty)
                        if (loaded != null) tileTrigger++
                    }
                }.awaitAll()
            }
        }

        val totalLoaded = alreadyCached + loadedNow
        val status = when {
            needed.isNotEmpty() && totalLoaded == 0 && failedNow > 0 -> MapTileLoadStatus.ERROR
            else -> MapTileLoadStatus.READY
        }
        latestOnTileHealth(
            MapTileHealth(
                styleId = mapStyle,
                status = status,
                loadedCount = totalLoaded,
                failedCount = failedNow,
                errorMessage = if (status == MapTileLoadStatus.ERROR) {
                    "${baseStyle.titleEn} imagery unavailable — check connection or switch style"
                } else null
            )
        )
    }

    val isNight = mapStyle == "night"
    val isDarkLabels = isNight || mapStyle == "satellite"
    val oceanColor = when (mapStyle) {
        "night" -> Color(0xFF0A111A)
        "satellite" -> Color(0xFF0B2336)
        "osm" -> Color(0xFFAAD3DF)
        else -> Color(0xFFD2E5E4)
    }
    val landColor = when (mapStyle) {
        "night" -> Color(0xFF171D24)
        "satellite" -> Color(0xFF1C3528)
        "osm" -> Color(0xFFF2EFE9)
        else -> Color(0xFFF4EBD8)
    }
    val landStroke = when (mapStyle) {
        "night" -> Color(0xFF334459)
        "satellite" -> Color(0xFF2D5944)
        "osm" -> Color(0xFFB5C7C4)
        else -> Color(0xFFCBB99A)
    }
    val labelTextColor = if (isDarkLabels) android.graphics.Color.parseColor("#F7ECDB") else android.graphics.Color.parseColor("#2A1E15")
    val labelHaloColor = if (isDarkLabels) android.graphics.Color.parseColor("#E60B1017") else android.graphics.Color.parseColor("#F2FFFCF4")
    val haloPaint = remember(labelHaloColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 27f
            color = labelHaloColor
            style = android.graphics.Paint.Style.STROKE
            strokeWidth = 8f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val textPaint = remember(labelTextColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 27f
            color = labelTextColor
            style = android.graphics.Paint.Style.FILL
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val centerWhitePaint = remember {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 24f
            color = android.graphics.Color.WHITE
            style = android.graphics.Paint.Style.FILL
            textAlign = android.graphics.Paint.Align.CENTER
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val smallLabelHaloPaint = remember(labelHaloColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 21f
            color = labelHaloColor
            style = android.graphics.Paint.Style.STROKE
            strokeWidth = 6f
            textAlign = android.graphics.Paint.Align.CENTER
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val smallLabelTextPaint = remember(labelTextColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 21f
            color = labelTextColor
            style = android.graphics.Paint.Style.FILL
            textAlign = android.graphics.Paint.Align.CENTER
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(oceanColor)
            .onSizeChanged { canvasSize = it }
            .pointerInput(Unit) {
                detectTransformGestures { _, pan, zoom, _ ->
                    val z = latestZoom.toDouble()
                    val newZoom = (z + ln(zoom.toDouble()) / ln(2.0)).coerceIn(9.5, 18.2)
                    val cx = lngToWorldX(latestLng, z) - pan.x
                    val cy = latToWorldY(latestLat, z) - pan.y
                    val nextLng = worldXToLng(cx, z).coerceIn(121.65, 122.25)
                    val nextLat = worldYToLat(cy, z).coerceIn(13.12, 13.65)
                    latestOnCameraMove(nextLat, nextLng, newZoom.toFloat())
                }
            }
            .pointerInput(Unit) {
                detectTapGestures { tapOffset ->
                    if (canvasSize.width == 0 || canvasSize.height == 0) return@detectTapGestures
                    val z = latestZoom.toDouble()
                    val cx = lngToWorldX(latestLng, z)
                    val cy = latToWorldY(latestLat, z)
                    val halfW = canvasSize.width / 2f
                    val halfH = canvasSize.height / 2f

                    fun project(lat: Double, lng: Double): Offset = Offset(
                        x = (lngToWorldX(lng, z) - cx).toFloat() + halfW,
                        y = (latToWorldY(lat, z) - cy).toFloat() + halfH
                    )

                    // 0. Live shared GPS sessions (when Live GPS Locations layer is enabled)
                    if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.LIVE_SHARED_LOCATIONS) &&
                        latestOtherLiveSessions.isNotEmpty()
                    ) {
                        var bestSession: LiveTrackingSession? = null
                        var bestDist = 52f
                        for (sess in latestOtherLiveSessions) {
                            val p = project(sess.latitude, sess.longitude)
                            val d = hypot(tapOffset.x - p.x, tapOffset.y - p.y)
                            if (d < bestDist) {
                                bestDist = d
                                bestSession = sess
                            }
                        }
                        if (bestSession != null) {
                            latestOnSessionTap(bestSession)
                            return@detectTapGestures
                        }
                    }

                    // 1. Saved Places pins (if Saved Places layer enabled)
                    if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.SAVED_PLACES)) {
                        var bestSaved: SavedPlace? = null
                        var bestDist = 48f
                        for (pl in latestSavedPlaces) {
                            val p = project(pl.lat, pl.lng)
                            val d = hypot(tapOffset.x - p.x, tapOffset.y - p.y)
                            if (d < bestDist) {
                                bestDist = d
                                bestSaved = pl
                            }
                        }
                        if (bestSaved != null) {
                            latestOnSavedPlaceTap(bestSaved)
                            return@detectTapGestures
                        }
                    }

                    // 2. Ports & Terminals dedicated markers (if enabled)
                    if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.PORTS_TERMINALS)) {
                        var bestHub: Stop? = null
                        var bestDist = 52f
                        for ((hubStop, _) in latestHubs) {
                            val p = project(hubStop.lat, hubStop.lng)
                            val d = hypot(tapOffset.x - p.x, tapOffset.y - p.y)
                            if (d < bestDist) {
                                bestDist = d
                                bestHub = hubStop
                            }
                        }
                        if (bestHub != null) {
                            latestOnStopTap(bestHub)
                            return@detectTapGestures
                        }
                    }

                    // 3. Clustered / individual stops (if All Stops enabled)
                    if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.ALL_STOPS)) {
                        var bestCluster: StopClusterMarker? = null
                        var bestDist = 56f
                        for (cl in latestClusters) {
                            val p = project(cl.lat, cl.lng)
                            val d = hypot(tapOffset.x - p.x, tapOffset.y - p.y)
                            if (d < bestDist) {
                                bestDist = d
                                bestCluster = cl
                            }
                        }
                        if (bestCluster != null) {
                            if (bestCluster.isCluster) {
                                latestOnClusterTap(bestCluster)
                            } else {
                                latestOnStopTap(bestCluster.primaryStop)
                            }
                            return@detectTapGestures
                        }
                    }

                    // 3b. Clustered / individual mapped places (when any Places category is active or a place is selected)
                    if (latestPlaceClusters.isNotEmpty()) {
                        var bestPlaceCluster: PlaceClusterMarker? = null
                        var bestDist = 52f
                        for (pc in latestPlaceClusters) {
                            val p = project(pc.lat, pc.lng)
                            val d = hypot(tapOffset.x - p.x, tapOffset.y - p.y)
                            if (d < bestDist) {
                                bestDist = d
                                bestPlaceCluster = pc
                            }
                        }
                        if (bestPlaceCluster != null) {
                            if (bestPlaceCluster.isCluster) {
                                latestOnPlaceClusterTap(bestPlaceCluster)
                            } else {
                                latestOnPlaceTap(bestPlaceCluster.primaryPlace)
                            }
                            return@detectTapGestures
                        }
                    }

                    // 4. 3D buildings or 2D commercial/public building footprints (privacy-sanitized)
                    if (latestIs3D && z >= 14.8 && latestBuildings.isNotEmpty()) {
                        val metersPerPx = (156543.03392 * cos(latestLat * PI / 180.0)) / 2.0.pow(z)
                        val pxPerMeter = (1.0 / metersPerPx).toFloat()
                        val sortedFrontToBack = latestBuildings.sortedByDescending { b ->
                            (latToWorldY(b.centerLat, z) - cy).toFloat() + halfH
                        }
                        for (b in sortedFrontToBack) {
                            val basePts = b.polygon.map { (lat, lng) -> project(lat, lng) }
                            val extrudePx = (b.heightMeters * pxPerMeter * 0.62f).coerceIn(6f, 96f)
                            val roofPts = basePts.map { Offset(it.x, it.y - extrudePx) }
                            if (pointInScreenPoly(tapOffset, roofPts) || pointInScreenPoly(tapOffset, basePts)) {
                                latestOnBuildingTap(b)
                                return@detectTapGestures
                            }
                        }
                    } else if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.COMMERCIAL_BUILDINGS) &&
                        z >= 14.5 && latestCommercialBuildings.isNotEmpty()
                    ) {
                        for (b in latestCommercialBuildings) {
                            val basePts = b.polygon.map { (lat, lng) -> project(lat, lng) }
                            if (pointInScreenPoly(tapOffset, basePts)) {
                                latestOnBuildingTap(b)
                                return@detectTapGestures
                            }
                        }
                    }

                    // 5. Municipality center badge tap (if Municipality Boundaries enabled)
                    if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.MUNICIPALITY_BOUNDARIES)) {
                        for (muni in latestBoundaries) {
                            val p = project(muni.centerLat, muni.centerLng)
                            if (hypot(tapOffset.x - p.x, tapOffset.y - p.y) < 54f) {
                                latestOnMunicipalityTap(muni)
                                return@detectTapGestures
                            }
                        }
                    }

                    // 6. Tap-to-select Jeepney Route polyline (if Jeepney Routes enabled)
                    if (MapLayerManager.isEnabled(latestVisibility, MapLayerId.JEEPNEY_ROUTES)) {
                        var bestRoute: TransitRoute? = null
                        var bestRouteDist = 28f
                        for (route in latestRoutes) {
                            if (route.coords.size < 2) continue
                            val step = if (route.coords.size > 160) 4 else 1
                            var prev: Offset? = null
                            for (i in route.coords.indices step step) {
                                val pt = route.coords[i]
                                val cur = project(pt[1], pt[0])
                                if (prev != null) {
                                    val d = distToSegment(tapOffset, prev, cur)
                                    if (d < bestRouteDist) {
                                        bestRouteDist = d
                                        bestRoute = route
                                    }
                                }
                                prev = cur
                            }
                        }
                        if (bestRoute != null) {
                            latestOnRouteTap(bestRoute)
                        }
                    }
                }
            }
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val unusedTick = tileTrigger
            val z = zoomLevel.toDouble()
            val cx = lngToWorldX(centerLng, z)
            val cy = latToWorldY(centerLat, z)
            val halfW = size.width / 2f
            val halfH = size.height / 2f

            fun toScreen(lat: Double, lng: Double): Offset {
                val wx = lngToWorldX(lng, z)
                val wy = latToWorldY(lat, z)
                return Offset(
                    x = (wx - cx).toFloat() + halfW,
                    y = (wy - cy).toFloat() + halfH
                )
            }

            // 1. Vector island base (always drawn immediately so map is never blank)
            drawMarinduqueIslandVector(
                toScreen = ::toScreen,
                landColor = landColor,
                landStroke = landStroke,
                isNight = isNight,
                emphasizeBoundary = mapStyle == "parchment"
            )

            // 2. Base Map Tile Layer (Street / Satellite + Labels / Dedicated Night / Optional cached Island tiles)
            val tileStyleToDraw = when (mapStyle) {
                "osm", "satellite", "night" -> mapStyle
                "parchment" -> if (hasOfflineDownloadedTiles) "osm" else null
                else -> null
            }
            if (tileStyleToDraw != null) {
                val maxTileZ = when (tileStyleToDraw) {
                    "satellite" -> 18
                    "parchment" -> 14
                    else -> 17
                }
                val tileZ = zoomLevel.roundToInt().coerceIn(9, maxTileZ)
                val scale = 2.0.pow(z - tileZ)
                val tilePx = (256.0 * scale).roundToInt().coerceAtLeast(1)
                val zCx = lngToWorldX(centerLng, tileZ.toDouble())
                val zCy = latToWorldY(centerLat, tileZ.toDouble())
                val minTx = floor((zCx - halfW / scale) / 256.0).toInt()
                val maxTx = floor((zCx + halfW / scale) / 256.0).toInt()
                val minTy = floor((zCy - halfH / scale) / 256.0).toInt()
                val maxTy = floor((zCy + halfH / scale) / 256.0).toInt()
                val maxIndex = (1 shl tileZ) - 1

                val tileAlpha = if (mapStyle == "parchment") 0.34f else 1.0f
                for (tx in minTx..maxTx) {
                    for (ty in minTy..maxTy) {
                        if (tx in 0..maxIndex && ty in 0..maxIndex) {
                            val bmp = OsmTileCache.get("$tileStyleToDraw/$tileZ/$tx/$ty")
                            if (bmp != null) {
                                val dx = ((tx * 256.0 - zCx) * scale + halfW).roundToInt()
                                val dy = ((ty * 256.0 - zCy) * scale + halfH).roundToInt()
                                drawImage(
                                    image = bmp,
                                    dstOffset = IntOffset(dx, dy),
                                    dstSize = IntSize(tilePx + 1, tilePx + 1),
                                    alpha = tileAlpha
                                )
                            }
                            if (mapStyle == "satellite" && satelliteLabelsEnabled) {
                                val lblBmp = OsmTileCache.get("satellite_labels/$tileZ/$tx/$ty")
                                if (lblBmp != null) {
                                    val dx = ((tx * 256.0 - zCx) * scale + halfW).roundToInt()
                                    val dy = ((ty * 256.0 - zCy) * scale + halfH).roundToInt()
                                    drawImage(
                                        image = lblBmp,
                                        dstOffset = IntOffset(dx, dy),
                                        dstSize = IntSize(tilePx + 1, tilePx + 1)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Island Map: crisp municipality orientation labels even when optional layers are off
            if (mapStyle == "parchment" && !MapLayerManager.isEnabled(effectiveVisibility, MapLayerId.MUNICIPALITY_BOUNDARIES)) {
                for (muni in municipalityBoundaries) {
                    val p = toScreen(muni.centerLat, muni.centerLng)
                    if (p.x < -100 || p.x > size.width + 100 || p.y < -60 || p.y > size.height + 60) continue
                    drawContext.canvas.nativeCanvas.drawText(muni.name.uppercase(), p.x, p.y - 20f, smallLabelHaloPaint)
                    drawContext.canvas.nativeCanvas.drawText(muni.name.uppercase(), p.x, p.y - 20f, smallLabelTextPaint)
                }
            }

            // 3. Render enabled Commuter, Geography, Building & Place Layers in deterministic zOrder
            val hasRouteFocus = highlightedRouteId != null || activePlan != null
            var placesRenderedThisFrame = false
            for (layerId in orderedLayers) {
                when (layerId) {
                    MapLayerId.PARKS_NATURAL -> {
                        val naturalFeatures = environmentFeatures.filter { it.type == EnvironmentFeatureType.PARK_NATURAL }
                        for (feat in naturalFeatures) {
                            if (feat.points.isEmpty()) continue
                            if (feat.isPolygon && feat.points.size >= 3) {
                                val path = Path()
                                feat.points.forEachIndexed { idx, (la, lo) ->
                                    val pt = toScreen(la, lo)
                                    if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                                }
                                path.close()
                                drawPath(path, color = Color(0xFF15803D).copy(alpha = if (isDarkLabels) 0.28f else 0.22f))
                                drawPath(path, color = Color(0xFF16A34A).copy(alpha = 0.72f), style = Stroke(width = 2.2f))
                            }
                            val anchor = feat.points[feat.points.size / 2]
                            val p = toScreen(anchor.first, anchor.second)
                            if (p.x in -80f..(size.width + 80f) && p.y in -80f..(size.height + 80f)) {
                                if (!feat.isPolygon) {
                                    drawCircle(color = Color.White, radius = 9.5f, center = p)
                                    drawCircle(color = Color(0xFF15803D), radius = 6.5f, center = p)
                                }
                                if (feat.name.isNotBlank() && zoomLevel >= 11.4f) {
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), p.x, p.y - 12f, smallLabelHaloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), p.x, p.y - 12f, smallLabelTextPaint)
                                }
                            }
                        }
                    }

                    MapLayerId.COASTLINES_BEACHES -> {
                        val coastFeatures = environmentFeatures.filter { it.type == EnvironmentFeatureType.COASTLINE_BEACH }
                        for (feat in coastFeatures) {
                            if (feat.points.isEmpty()) continue
                            if (feat.points.size >= 2) {
                                val path = Path()
                                feat.points.forEachIndexed { idx, (la, lo) ->
                                    val pt = toScreen(la, lo)
                                    if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                                }
                                if (feat.isPolygon) {
                                    path.close()
                                    drawPath(path, color = Color(0xFFF59E0B).copy(alpha = 0.24f))
                                }
                                drawPath(
                                    path = path,
                                    color = Color(0xFF0284C7).copy(alpha = 0.86f),
                                    style = Stroke(width = 3.2f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                                )
                            }
                            val anchor = feat.points[feat.points.size / 2]
                            val p = toScreen(anchor.first, anchor.second)
                            if (p.x in -80f..(size.width + 80f) && p.y in -80f..(size.height + 80f)) {
                                drawCircle(color = Color.White, radius = 9f, center = p)
                                drawCircle(color = Color(0xFF0EA5E9), radius = 6f, center = p)
                                if (feat.name.isNotBlank() && zoomLevel >= 11.2f) {
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), p.x, p.y - 12f, smallLabelHaloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), p.x, p.y - 12f, smallLabelTextPaint)
                                }
                            }
                        }
                    }

                    MapLayerId.RIVERS_WATERWAYS -> {
                        val rivers = environmentFeatures.filter { it.type == EnvironmentFeatureType.RIVER_WATERWAY }
                        for (feat in rivers) {
                            if (feat.points.size < 2) continue
                            val path = Path()
                            feat.points.forEachIndexed { idx, (la, lo) ->
                                val pt = toScreen(la, lo)
                                if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                            }
                            drawPath(
                                path = path,
                                color = Color(0xFF2563EB).copy(alpha = if (isDarkLabels) 0.85f else 0.72f),
                                style = Stroke(
                                    width = if (feat.subType == "river") 4.2f else 2.4f,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round
                                )
                            )
                            if (feat.name.isNotBlank() && zoomLevel >= 12.2f) {
                                val mid = feat.points[feat.points.size / 2]
                                val mp = toScreen(mid.first, mid.second)
                                if (mp.x in 20f..(size.width - 20f) && mp.y in 40f..(size.height - 40f)) {
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), mp.x, mp.y - 8f, smallLabelHaloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), mp.x, mp.y - 8f, smallLabelTextPaint)
                                }
                            }
                        }
                    }

                    MapLayerId.MUNICIPALITY_BOUNDARIES -> {
                        for (muni in municipalityBoundaries) {
                            val accent = parseHexColor(muni.accentHex)
                            if (muni.isVerifiedPolygonLoaded) {
                                for (ring in muni.rings) {
                                    if (ring.size < 2) continue
                                    val bPath = Path()
                                    ring.forEachIndexed { idx, (la, lo) ->
                                        val pt = toScreen(la, lo)
                                        if (idx == 0) bPath.moveTo(pt.x, pt.y) else bPath.lineTo(pt.x, pt.y)
                                    }
                                    drawPath(
                                        path = bPath,
                                        color = accent.copy(alpha = if (isDarkLabels) 0.72f else 0.52f),
                                        style = Stroke(
                                            width = 3.5f,
                                            cap = StrokeCap.Round,
                                            join = StrokeJoin.Round,
                                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f))
                                        )
                                    )
                                }
                            }
                            val cPos = toScreen(muni.centerLat, muni.centerLng)
                            if (cPos.x in -80f..(size.width + 80f) && cPos.y in -80f..(size.height + 80f)) {
                                drawCircle(color = accent.copy(alpha = 0.16f), radius = 26f, center = cPos)
                                drawCircle(color = accent, radius = 6f, center = cPos)
                                val muniLabel = "${muni.name.uppercase()} (${muni.barangayCount})"
                                drawContext.canvas.nativeCanvas.drawText(muniLabel, cPos.x, cPos.y - 14f, smallLabelHaloPaint)
                                drawContext.canvas.nativeCanvas.drawText(muniLabel, cPos.x, cPos.y - 14f, smallLabelTextPaint)
                            }
                        }
                    }

                    MapLayerId.BARANGAY_BOUNDARIES -> {
                        val brgyBorders = environmentFeatures.filter { it.type == EnvironmentFeatureType.BARANGAY_BOUNDARY }
                        for (feat in brgyBorders) {
                            if (feat.points.size < 2) continue
                            val path = Path()
                            feat.points.forEachIndexed { idx, (la, lo) ->
                                val pt = toScreen(la, lo)
                                if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                            }
                            drawPath(
                                path = path,
                                color = Color(0xFF7C3AED).copy(alpha = if (isDarkLabels) 0.75f else 0.56f),
                                style = Stroke(
                                    width = 2.4f,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round,
                                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 6f))
                                )
                            )
                            if (feat.name.isNotBlank() && zoomLevel >= 12.2f) {
                                val anchor = feat.points[feat.points.size / 2]
                                val ap = toScreen(anchor.first, anchor.second)
                                if (ap.x in 20f..(size.width - 20f) && ap.y in 40f..(size.height - 40f)) {
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(20), ap.x, ap.y, smallLabelHaloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(20), ap.x, ap.y, smallLabelTextPaint)
                                }
                            }
                        }
                    }

                    MapLayerId.ROADS_STREETS -> {
                        val roads = environmentFeatures.filter { it.type == EnvironmentFeatureType.ROAD_STREET }
                        for (feat in roads) {
                            if (feat.points.size < 2) continue
                            val path = Path()
                            feat.points.forEachIndexed { idx, (la, lo) ->
                                val pt = toScreen(la, lo)
                                if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
                            }
                            val isMajor = feat.subType in setOf("primary", "secondary", "trunk")
                            val roadColor = when {
                                isMajor -> Color(0xFFF59E0B)
                                feat.subType == "tertiary" -> Color(0xFFEAB308)
                                else -> if (isDarkLabels) Color(0xFFCBD5E1) else Color(0xFF64748B)
                            }
                            drawPath(
                                path = path,
                                color = roadColor.copy(alpha = if (isMajor) 0.88f else 0.65f),
                                style = Stroke(
                                    width = if (isMajor) 4.4f else 2.2f,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round
                                )
                            )
                            if (feat.name.isNotBlank() && (isMajor && zoomLevel >= 13.0f || zoomLevel >= 15.0f)) {
                                val mid = feat.points[feat.points.size / 2]
                                val mp = toScreen(mid.first, mid.second)
                                if (mp.x in 20f..(size.width - 20f) && mp.y in 40f..(size.height - 40f)) {
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), mp.x, mp.y - 6f, smallLabelHaloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(feat.name.take(22), mp.x, mp.y - 6f, smallLabelTextPaint)
                                }
                            }
                        }
                    }

                    MapLayerId.RESIDENTIAL_BUILDINGS -> {
                        // Strict privacy: anonymous residential footprints or density clusters ONLY (zero personal labels)
                        if (zoomLevel >= 14.5f) {
                            for (b in residentialBuildings) {
                                if (b.polygon.size < 3) continue
                                val cPos = toScreen(b.centerLat, b.centerLng)
                                if (cPos.x < -60f || cPos.x > size.width + 60f || cPos.y < -60f || cPos.y > size.height + 60f) continue
                                val poly = Path()
                                b.polygon.forEachIndexed { idx, (la, lo) ->
                                    val pt = toScreen(la, lo)
                                    if (idx == 0) poly.moveTo(pt.x, pt.y) else poly.lineTo(pt.x, pt.y)
                                }
                                poly.close()
                                drawPath(
                                    path = poly,
                                    color = if (isDarkLabels) Color(0xFF94A3B8).copy(alpha = 0.28f) else Color(0xFF8B6F4E).copy(alpha = 0.24f)
                                )
                                drawPath(
                                    path = poly,
                                    color = if (isDarkLabels) Color(0xFFCBD5E1).copy(alpha = 0.55f) else Color(0xFF6B533E).copy(alpha = 0.52f),
                                    style = Stroke(width = 1.2f)
                                )
                            }
                        } else if (zoomLevel >= 11.8f) {
                            for (bc in residentialClusters) {
                                val p = toScreen(bc.lat, bc.lng)
                                if (p.x < -60f || p.x > size.width + 60f || p.y < -60f || p.y > size.height + 60f) continue
                                val r = (10f + (bc.count.coerceAtMost(40) * 0.28f))
                                drawCircle(color = Color(0xFF8B6F4E).copy(alpha = 0.25f), radius = r + 5f, center = p)
                                drawCircle(color = Color(0xFF8B6F4E).copy(alpha = 0.85f), radius = r, center = p)
                                if (bc.count >= 4) {
                                    drawContext.canvas.nativeCanvas.drawText("${bc.count}", p.x, p.y + 7f, centerWhitePaint)
                                }
                            }
                        }
                    }

                    MapLayerId.COMMERCIAL_BUILDINGS -> {
                        if (zoomLevel >= 14.5f) {
                            for (b in commercialCivicBuildings) {
                                if (b.polygon.size < 3) continue
                                val cPos = toScreen(b.centerLat, b.centerLng)
                                if (cPos.x < -80f || cPos.x > size.width + 80f || cPos.y < -80f || cPos.y > size.height + 80f) continue
                                val poly = Path()
                                b.polygon.forEachIndexed { idx, (la, lo) ->
                                    val pt = toScreen(la, lo)
                                    if (idx == 0) poly.moveTo(pt.x, pt.y) else poly.lineTo(pt.x, pt.y)
                                }
                                poly.close()
                                val isCivic = b.category == BuildingCategory.CIVIC
                                val fill = if (isCivic) Color(0xFF1E40AF).copy(alpha = 0.30f) else Color(0xFFC84A42).copy(alpha = 0.30f)
                                val stroke = if (isCivic) Color(0xFF2563EB) else Color(0xFFB91C1C)
                                drawPath(path = poly, color = fill)
                                drawPath(path = poly, color = stroke.copy(alpha = 0.85f), style = Stroke(width = 1.8f))
                                if (b.hasOfficialName && zoomLevel >= 15.8f) {
                                    drawContext.canvas.nativeCanvas.drawText(b.name.take(20), cPos.x, cPos.y - 6f, smallLabelHaloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(b.name.take(20), cPos.x, cPos.y - 6f, smallLabelTextPaint)
                                }
                            }
                        } else if (zoomLevel >= 11.8f) {
                            for (bc in commercialClusters) {
                                val p = toScreen(bc.lat, bc.lng)
                                if (p.x < -60f || p.x > size.width + 60f || p.y < -60f || p.y > size.height + 60f) continue
                                val r = (10f + (bc.count.coerceAtMost(35) * 0.28f))
                                drawCircle(color = Color(0xFFC84A42).copy(alpha = 0.25f), radius = r + 5f, center = p)
                                drawCircle(color = Color(0xFFC84A42).copy(alpha = 0.88f), radius = r, center = p)
                                if (bc.count >= 3) {
                                    drawContext.canvas.nativeCanvas.drawText("${bc.count}", p.x, p.y + 7f, centerWhitePaint)
                                }
                            }
                        }
                    }

                    MapLayerId.JEEPNEY_ROUTES -> {
                        for (route in routes) {
                            if (route.coords.size < 2) continue
                            val isHighlighted = route.id == highlightedRouteId
                            val routeColor = parseHexColor(route.color)
                            val alpha = when {
                                isHighlighted -> 1.0f
                                hasRouteFocus -> 0.25f
                                isNight -> 0.92f
                                else -> 0.84f
                            }
                            val path = Path()
                            val step = if (route.coords.size > 250 && !isHighlighted) 4 else 1
                            var started = false
                            for (i in route.coords.indices step step) {
                                val pt = route.coords[i]
                                val screen = toScreen(pt[1], pt[0])
                                if (!started) {
                                    path.moveTo(screen.x, screen.y)
                                    started = true
                                } else {
                                    path.lineTo(screen.x, screen.y)
                                }
                            }
                            val lastPt = route.coords.last()
                            val lastScreen = toScreen(lastPt[1], lastPt[0])
                            path.lineTo(lastScreen.x, lastScreen.y)

                            val casingColor = if (isDarkLabels) Color(0xFF0A0F14) else Color.White
                            drawPath(
                                path = path,
                                color = casingColor.copy(alpha = alpha * 0.9f),
                                style = Stroke(
                                    width = if (isHighlighted) 15f else 8.2f,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round
                                )
                            )
                            drawPath(
                                path = path,
                                color = routeColor.copy(alpha = alpha),
                                style = Stroke(
                                    width = if (isHighlighted) 9f else 4.6f,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round
                                )
                            )

                            // Route code badge along highlighted route (or at closer zoom)
                            if (isHighlighted || (zoomLevel >= 12.2f && !hasRouteFocus)) {
                                val mid = route.coords[route.coords.size / 2]
                                val mPos = toScreen(mid[1], mid[0])
                                if (mPos.x in 30f..(size.width - 30f) && mPos.y in 60f..(size.height - 60f)) {
                                    val pillW = 86f
                                    val pillH = 30f
                                    drawRoundRect(
                                        color = routeColor,
                                        topLeft = Offset(mPos.x - pillW / 2f, mPos.y - pillH / 2f),
                                        size = Size(pillW, pillH),
                                        cornerRadius = CornerRadius(15f, 15f)
                                    )
                                    drawRoundRect(
                                        color = Color.White,
                                        topLeft = Offset(mPos.x - pillW / 2f, mPos.y - pillH / 2f),
                                        size = Size(pillW, pillH),
                                        cornerRadius = CornerRadius(15f, 15f),
                                        style = Stroke(width = 2f)
                                    )
                                    drawContext.canvas.nativeCanvas.drawText(
                                        route.code.take(7),
                                        mPos.x,
                                        mPos.y + 8f,
                                        centerWhitePaint
                                    )
                                }
                            }
                        }
                    }

                    MapLayerId.BARANGAY_INFO -> {
                        for (stop in stops) {
                            if (stop.barangay.isBlank()) continue
                            val pos = toScreen(stop.lat, stop.lng)
                            if (pos.x < -80 || pos.x > size.width + 80 || pos.y < -80 || pos.y > size.height + 80) continue
                            val brgyTag = "Brgy. ${stop.barangay.take(24)}"
                            drawContext.canvas.nativeCanvas.drawText(brgyTag, pos.x, pos.y + 34f, smallLabelHaloPaint)
                            drawContext.canvas.nativeCanvas.drawText(brgyTag, pos.x, pos.y + 34f, smallLabelTextPaint)
                        }
                        focusedBarangayLabel?.let { (label, gp) ->
                            val pos = toScreen(gp.lat, gp.lng)
                            drawCircle(color = Color(0xFF7C3AED).copy(alpha = 0.22f), radius = 32f, center = pos)
                            drawCircle(color = Color.White, radius = 12f, center = pos)
                            drawCircle(color = Color(0xFF7C3AED), radius = 8.5f, center = pos)
                            drawContext.canvas.nativeCanvas.drawText(label, pos.x, pos.y - 18f, smallLabelHaloPaint)
                            drawContext.canvas.nativeCanvas.drawText(label, pos.x, pos.y - 18f, smallLabelTextPaint)
                        }
                    }

                    MapLayerId.ALL_STOPS -> {
                        for (cl in clusteredStops) {
                            val pos = toScreen(cl.lat, cl.lng)
                            if (pos.x < -80 || pos.x > size.width + 80 || pos.y < -80 || pos.y > size.height + 80) continue
                            if (cl.isCluster) {
                                // Numbered cluster badge
                                drawCircle(color = Color(0xFFB3122C).copy(alpha = 0.24f), radius = 30f, center = pos)
                                drawCircle(color = Color.White, radius = 21f, center = pos)
                                drawCircle(color = Color(0xFFB3122C), radius = 17f, center = pos)
                                drawContext.canvas.nativeCanvas.drawText(
                                    cl.count.toString(),
                                    pos.x,
                                    pos.y + 8f,
                                    centerWhitePaint
                                )
                            } else {
                                val stop = cl.primaryStop
                                val isSelected = selectedStop?.id == stop.id
                                val hubCat = MapLayerManager.classifyStopHub(stop, transportTerminals)
                                val pinColor = when {
                                    isSelected -> Color(0xFFE0384C)
                                    hubCat == HubCategory.SEAPORT -> Color(0xFF1D4ED8)
                                    hubCat == HubCategory.JEEPNEY_TERMINAL -> Color(0xFFB3122C)
                                    hubCat == HubCategory.TRICYCLE_HUB -> Color(0xFFD97706)
                                    hubCat == HubCategory.STOP -> Color(0xFFC9962E)
                                    else -> Color(0xFF2F6F4E)
                                }
                                val outerR = when {
                                    isSelected -> 19f
                                    hubCat == HubCategory.SEAPORT || hubCat == HubCategory.JEEPNEY_TERMINAL -> 14.5f
                                    else -> 11f
                                }
                                if (isSelected) {
                                    drawCircle(color = pinColor.copy(alpha = 0.28f), radius = 32f, center = pos)
                                }
                                drawCircle(color = Color.White, radius = outerR, center = pos)
                                drawCircle(color = pinColor, radius = outerR - 3.5f, center = pos)

                                val showLabel = isSelected ||
                                    hubCat == HubCategory.SEAPORT ||
                                    hubCat == HubCategory.JEEPNEY_TERMINAL ||
                                    (hubCat == HubCategory.STOP && zoomLevel >= 10.8f) ||
                                    zoomLevel >= 11.6f
                                if (showLabel) {
                                    val shortLabel = stop.name.replace(" Town Center", "")
                                    val tx = pos.x + outerR + 8f
                                    val ty = pos.y + 9f
                                    drawContext.canvas.nativeCanvas.drawText(shortLabel, tx, ty, haloPaint)
                                    drawContext.canvas.nativeCanvas.drawText(shortLabel, tx, ty, textPaint)
                                }
                            }
                        }
                    }

                    MapLayerId.PORTS_TERMINALS -> {
                        for ((hubStop, cat) in verifiedHubs) {
                            val pos = toScreen(hubStop.lat, hubStop.lng)
                            if (pos.x < -80 || pos.x > size.width + 80 || pos.y < -80 || pos.y > size.height + 80) continue
                            val badgeColor = when (cat) {
                                HubCategory.SEAPORT -> Color(0xFF1D4ED8)
                                HubCategory.JEEPNEY_TERMINAL -> Color(0xFFB3122C)
                                HubCategory.TRICYCLE_HUB -> Color(0xFFD97706)
                                else -> Color(0xFF2F6F4E)
                            }
                            val glyph = when (cat) {
                                HubCategory.SEAPORT -> "P"
                                HubCategory.JEEPNEY_TERMINAL -> "J"
                                HubCategory.TRICYCLE_HUB -> "T"
                                else -> "S"
                            }
                            // Distinct rounded square hub badge
                            val sz = 32f
                            drawRoundRect(
                                color = Color.White,
                                topLeft = Offset(pos.x - sz / 2f - 2.5f, pos.y - sz / 2f - 2.5f),
                                size = Size(sz + 5f, sz + 5f),
                                cornerRadius = CornerRadius(10f, 10f)
                            )
                            drawRoundRect(
                                color = badgeColor,
                                topLeft = Offset(pos.x - sz / 2f, pos.y - sz / 2f),
                                size = Size(sz, sz),
                                cornerRadius = CornerRadius(8f, 8f)
                            )
                            drawContext.canvas.nativeCanvas.drawText(glyph, pos.x, pos.y + 8f, centerWhitePaint)
                            val label = hubStop.name.replace(" Town Center", "")
                            drawContext.canvas.nativeCanvas.drawText(label, pos.x + 22f, pos.y + 8f, haloPaint)
                            drawContext.canvas.nativeCanvas.drawText(label, pos.x + 22f, pos.y + 8f, textPaint)
                        }
                    }

                    MapLayerId.PLACES_FOOD,
                    MapLayerId.PLACES_SHOPPING,
                    MapLayerId.PLACES_GOVERNMENT,
                    MapLayerId.PLACES_HEALTH,
                    MapLayerId.PLACES_EDUCATION,
                    MapLayerId.PLACES_TRANSPORT,
                    MapLayerId.PLACES_TOURISM,
                    MapLayerId.PLACES_HOTELS,
                    MapLayerId.PLACES_BANKS,
                    MapLayerId.PLACES_SERVICES -> {
                        if (!placesRenderedThisFrame) {
                            placesRenderedThisFrame = true
                            drawClusteredPlacesLayer(
                                clusteredPlaces = clusteredPlaces,
                                selectedPlaceId = selectedPlace?.id,
                                zoomLevel = zoomLevel,
                                toScreen = ::toScreen,
                                centerWhitePaint = centerWhitePaint,
                                smallLabelHaloPaint = smallLabelHaloPaint,
                                smallLabelTextPaint = smallLabelTextPaint
                            )
                        }
                    }

                    MapLayerId.ACTIVE_JOURNEY -> {
                        if (activePlan != null && activePlan.geometry.size >= 2) {
                            val planPath = Path()
                            activePlan.geometry.forEachIndexed { idx, pt ->
                                val screen = toScreen(pt[1], pt[0])
                                if (idx == 0) planPath.moveTo(screen.x, screen.y) else planPath.lineTo(screen.x, screen.y)
                            }
                            drawPath(
                                path = planPath,
                                color = Color(0xFFB3122C).copy(alpha = 0.28f),
                                style = Stroke(width = 24f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                            )
                            drawPath(
                                path = planPath,
                                color = Color.White,
                                style = Stroke(width = 14f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                            )
                            drawPath(
                                path = planPath,
                                color = Color(0xFFE0384C),
                                style = Stroke(width = 9f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                            )
                            // Origin (A) & Destination (B) markers
                            val startPt = activePlan.geometry.first()
                            val endPt = activePlan.geometry.last()
                            val sPos = toScreen(startPt[1], startPt[0])
                            val ePos = toScreen(endPt[1], endPt[0])
                            drawCircle(color = Color.White, radius = 16f, center = sPos)
                            drawCircle(color = Color(0xFF2F6F4E), radius = 12.5f, center = sPos)
                            drawContext.canvas.nativeCanvas.drawText("A", sPos.x, sPos.y + 8f, centerWhitePaint)
                            drawCircle(color = Color(0xFFE0384C).copy(alpha = 0.26f), radius = 26f, center = ePos)
                            drawCircle(color = Color.White, radius = 16f, center = ePos)
                            drawCircle(color = Color(0xFFB3122C), radius = 12.5f, center = ePos)
                            drawContext.canvas.nativeCanvas.drawText("B", ePos.x, ePos.y + 8f, centerWhitePaint)
                        }

                        // Recorded or live GPS trail in distinct Teal (#0D9488)
                        val trailToDraw = if (liveTrailPoints.size >= 2) liveTrailPoints else replayedTrailPoints
                        if (trailToDraw.size >= 2) {
                            val gpsPath = Path()
                            trailToDraw.forEachIndexed { idx, pt ->
                                val p = toScreen(pt.lat, pt.lng)
                                if (idx == 0) gpsPath.moveTo(p.x, p.y) else gpsPath.lineTo(p.x, p.y)
                            }
                            drawPath(
                                path = gpsPath,
                                color = Color.White.copy(alpha = 0.9f),
                                style = Stroke(width = 13f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                            )
                            drawPath(
                                path = gpsPath,
                                color = Color(0xFF0D9488),
                                style = Stroke(width = 7.5f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                            )
                            val startPt = toScreen(trailToDraw.first().lat, trailToDraw.first().lng)
                            val endPt = toScreen(trailToDraw.last().lat, trailToDraw.last().lng)
                            drawCircle(color = Color.White, radius = 11f, center = startPt)
                            drawCircle(color = Color(0xFF16A34A), radius = 7.5f, center = startPt)
                            drawCircle(color = Color.White, radius = 11f, center = endPt)
                            drawCircle(color = Color(0xFF0D9488), radius = 7.5f, center = endPt)
                        }
                    }

                    MapLayerId.SAVED_PLACES -> {
                        for (place in savedPlaces) {
                            val pos = toScreen(place.lat, place.lng)
                            if (pos.x < -80 || pos.x > size.width + 80 || pos.y < -80 || pos.y > size.height + 80) continue
                            val lower = place.label.lowercase()
                            val badgeColor = when {
                                lower == "home" -> Color(0xFF15803D)
                                lower == "work" -> Color(0xFF4338CA)
                                else -> Color(0xFFC9962E)
                            }
                            val glyph = when {
                                lower == "home" -> "H"
                                lower == "work" -> "W"
                                else -> "★"
                            }
                            drawCircle(color = badgeColor.copy(alpha = 0.22f), radius = 24f, center = pos)
                            drawCircle(color = Color.White, radius = 15.5f, center = pos)
                            drawCircle(color = badgeColor, radius = 12.5f, center = pos)
                            drawContext.canvas.nativeCanvas.drawText(glyph, pos.x, pos.y + 8f, centerWhitePaint)
                            val lbl = place.label.ifBlank { place.name }.take(18)
                            drawContext.canvas.nativeCanvas.drawText(lbl, pos.x, pos.y - 20f, smallLabelHaloPaint)
                            drawContext.canvas.nativeCanvas.drawText(lbl, pos.x, pos.y - 20f, smallLabelTextPaint)
                        }
                    }

                    MapLayerId.LIVE_SHARED_LOCATIONS -> {
                        val nowMs = System.currentTimeMillis()
                        val metersPerPx = ((156543.03392 * cos(centerLat * PI / 180.0)) / 2.0.pow(z)).coerceAtLeast(0.05)
                        val renderedUserIds = mutableSetOf<String>()
                        if (currentUserId.isNotBlank()) renderedUserIds += currentUserId

                        // 1. Authorized Live Tracking Sessions (deduplicated per user)
                        for (sess in otherLiveSessions) {
                            renderedUserIds += sess.userId
                            val sPos = toScreen(sess.latitude, sess.longitude)
                            if (sPos.x < -90 || sPos.x > size.width + 90 || sPos.y < -90 || sPos.y > size.height + 90) continue
                            val derived = sess.derivedState(nowMs)
                            val modeColor = when (TransportMode.fromKey(sess.vehicleType)) {
                                TransportMode.FERRY -> Color(0xFF1D4ED8)
                                TransportMode.TRICYCLE -> Color(0xFFD97706)
                                TransportMode.JEEPNEY -> Color(0xFF0D9488)
                            }
                            val markerColor = when (derived) {
                                LiveSessionDerivedState.ACTIVE -> modeColor
                                LiveSessionDerivedState.PAUSED -> Color(0xFFD97706)
                                LiveSessionDerivedState.STALE, LiveSessionDerivedState.DISCONNECTED -> Color(0xFF6B7280)
                                LiveSessionDerivedState.ENDED -> Color(0xFF9CA3AF)
                            }

                            // Accuracy radius ring when device reported valid accuracy
                            if (sess.accuracy > 0.0) {
                                val accPx = (sess.accuracy / metersPerPx).toFloat().coerceIn(14f, 110f)
                                drawCircle(color = markerColor.copy(alpha = 0.14f), radius = accPx, center = sPos)
                                drawCircle(
                                    color = markerColor.copy(alpha = 0.45f),
                                    radius = accPx,
                                    center = sPos,
                                    style = Stroke(width = 1.5f)
                                )
                            }

                            // Heading cone when active and heading is available
                            if (derived == LiveSessionDerivedState.ACTIVE && sess.heading >= 0.0) {
                                val coneR = 34f
                                drawArc(
                                    color = markerColor.copy(alpha = 0.34f),
                                    startAngle = sess.heading.toFloat() - 90f - 28f,
                                    sweepAngle = 56f,
                                    useCenter = true,
                                    topLeft = Offset(sPos.x - coneR, sPos.y - coneR),
                                    size = Size(coneR * 2f, coneR * 2f)
                                )
                            }

                            if (derived == LiveSessionDerivedState.STALE || derived == LiveSessionDerivedState.DISCONNECTED) {
                                drawCircle(
                                    color = markerColor.copy(alpha = 0.72f),
                                    radius = 22f,
                                    center = sPos,
                                    style = Stroke(width = 2.4f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(7f, 5f)))
                                )
                            } else {
                                drawCircle(color = markerColor.copy(alpha = 0.24f), radius = 24f, center = sPos)
                            }
                            drawCircle(color = Color.White, radius = 14f, center = sPos)
                            drawCircle(color = markerColor, radius = 10f, center = sPos)

                            val ageSec = ((nowMs - sess.lastUpdatedAtMs).coerceAtLeast(0L) / 1000L)
                            val ageStr = if (ageSec < 60L) "${ageSec}s" else "${ageSec / 60L}m"
                            val stateSuffix = when (derived) {
                                LiveSessionDerivedState.ACTIVE -> ageStr
                                LiveSessionDerivedState.PAUSED -> "PAUSED"
                                LiveSessionDerivedState.STALE -> "STALE · $ageStr"
                                LiveSessionDerivedState.DISCONNECTED -> "OFFLINE · $ageStr"
                                LiveSessionDerivedState.ENDED -> "ENDED"
                            }
                            val titlePrefix = sess.displayName.ifBlank {
                                "${TransportMode.fromKey(sess.vehicleType).label.take(4).uppercase()} · ${sess.municipality.ifBlank { sess.sessionId.take(6) }}"
                            }.take(16)
                            val badge = "$titlePrefix ($stateSuffix)"
                            drawContext.canvas.nativeCanvas.drawText(badge, sPos.x + 18f, sPos.y + 8f, haloPaint)
                            drawContext.canvas.nativeCanvas.drawText(badge, sPos.x + 18f, sPos.y + 8f, textPaint)
                        }

                        // 2. Legacy public vehicle beacons (only if not already represented by a live session)
                        for (veh in liveVehicles) {
                            if (veh.userId in renderedUserIds) continue
                            val vPos = toScreen(veh.lat, veh.lng)
                            if (vPos.x < -80 || vPos.x > size.width + 80 || vPos.y < -80 || vPos.y > size.height + 80) continue
                            val conn = veh.connectionState(nowMs)
                            val modeColor = when (TransportMode.fromKey(veh.vehicleType)) {
                                TransportMode.FERRY -> Color(0xFF1D4ED8)
                                TransportMode.TRICYCLE -> Color(0xFFD97706)
                                TransportMode.JEEPNEY -> Color(0xFF0D9488)
                            }
                            val finalColor = if (conn == GpsTrackingStatus.ACTIVE) modeColor else Color(0xFF6B7280)
                            val ageSec = ((nowMs - veh.updatedAtMs).coerceAtLeast(0L) / 1000L)
                            val ageStr = if (ageSec < 60L) "${ageSec}s" else "${ageSec / 60L}m"
                            drawCircle(color = finalColor.copy(alpha = 0.24f), radius = 24f, center = vPos)
                            drawCircle(color = Color.White, radius = 14f, center = vPos)
                            drawCircle(color = finalColor, radius = 10f, center = vPos)
                            val staleTag = if (conn == GpsTrackingStatus.ACTIVE) ageStr else "STALE · $ageStr"
                            val badge = "${TransportMode.fromKey(veh.vehicleType).label.take(4).uppercase()} #${veh.bodyNumber} ($staleTag)"
                            drawContext.canvas.nativeCanvas.drawText(badge, vPos.x + 18f, vPos.y + 8f, haloPaint)
                            drawContext.canvas.nativeCanvas.drawText(badge, vPos.x + 18f, vPos.y + 8f, textPaint)
                        }
                    }
                }
            }

            // 3b. Always render a selected place pin even if its category layer toggle is currently OFF
            if (!placesRenderedThisFrame && clusteredPlaces.isNotEmpty()) {
                drawClusteredPlacesLayer(
                    clusteredPlaces = clusteredPlaces,
                    selectedPlaceId = selectedPlace?.id,
                    zoomLevel = zoomLevel,
                    toScreen = ::toScreen,
                    centerWhitePaint = centerWhitePaint,
                    smallLabelHaloPaint = smallLabelHaloPaint,
                    smallLabelTextPaint = smallLabelTextPaint
                )
            }

            // 4. Always keep highlighted route visible even if general Jeepney Routes layer is toggled OFF
            if (highlightedRouteId != null && !MapLayerManager.isEnabled(effectiveVisibility, MapLayerId.JEEPNEY_ROUTES)) {
                val route = routes.firstOrNull { it.id == highlightedRouteId }
                if (route != null && route.coords.size >= 2) {
                    val path = Path()
                    route.coords.forEachIndexed { idx, pt ->
                        val s = toScreen(pt[1], pt[0])
                        if (idx == 0) path.moveTo(s.x, s.y) else path.lineTo(s.x, s.y)
                    }
                    drawPath(path, color = Color.White, style = Stroke(width = 14f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                    drawPath(path, color = parseHexColor(route.color), style = Stroke(width = 8.5f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
            }

            // 5. 3D extruded OpenStreetMap buildings when 3D mode is active (privacy-sanitized)
            if (is3DMode && MapBaseStyle.fromId(mapStyle).supports3DBuildings && zoomLevel >= 14.8f && sanitizedBuildings.isNotEmpty()) {
                drawExtruded3DBuildings(
                    buildings = sanitizedBuildings,
                    selectedBuildingId = selectedBuilding?.id,
                    centerLat = centerLat,
                    zoom = z,
                    isNight = isNight,
                    toScreen = ::toScreen,
                    smallLabelHalo = smallLabelHaloPaint,
                    smallLabelText = smallLabelTextPaint
                )
            }

            // 6. User location smooth indicator with accuracy radius circle & directional heading cone
            val userPos = toScreen(smoothUserLat, smoothUserLng)
            val userAccent = when {
                isLiveTrackingPaused -> Color(0xFFD97706)
                isLiveTrackingActive -> Color(0xFF0D9488)
                else -> Color(0xFF2F6F4E)
            }
            if (userHasAccuracy && userAccuracyM > 0f) {
                val metersPerPx = ((156543.03392 * cos(smoothUserLat * PI / 180.0)) / 2.0.pow(z)).coerceAtLeast(0.05)
                val accRadiusPx = (userAccuracyM / metersPerPx).toFloat().coerceIn(18f, 140f)
                drawCircle(color = userAccent.copy(alpha = 0.14f), radius = accRadiusPx, center = userPos)
                drawCircle(
                    color = userAccent.copy(alpha = 0.50f),
                    radius = accRadiusPx,
                    center = userPos,
                    style = Stroke(width = 1.8f)
                )
            }
            if (userHasHeading && isLiveTrackingActive && !isLiveTrackingPaused) {
                val coneR = 42f
                drawArc(
                    color = userAccent.copy(alpha = 0.36f),
                    startAngle = userHeading - 90f - 26f,
                    sweepAngle = 52f,
                    useCenter = true,
                    topLeft = Offset(userPos.x - coneR, userPos.y - coneR),
                    size = Size(coneR * 2f, coneR * 2f)
                )
            }
            drawCircle(color = userAccent.copy(alpha = 0.26f), radius = 26f, center = userPos)
            drawCircle(color = Color.White, radius = 12.5f, center = userPos)
            drawCircle(color = userAccent, radius = 8.5f, center = userPos)

            if (unusedTick < 0) Unit
        }
    }
}

private fun DrawScope.drawMarinduqueIslandVector(
    toScreen: (Double, Double) -> Offset,
    landColor: Color,
    landStroke: Color,
    isNight: Boolean,
    emphasizeBoundary: Boolean = false
) {
    val center = toScreen(13.385, 121.965)
    val ringColor = if (isNight) Color(0xFF162738) else Color(0xFFC2DCDB)
    drawCircle(
        color = ringColor,
        radius = size.minDimension * 0.48f,
        center = center,
        style = Stroke(width = 2f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 12f)))
    )

    val islandPath = Path()
    MARINDUQUE_COASTLINE.forEachIndexed { idx, (lng, lat) ->
        val p = toScreen(lat, lng)
        if (idx == 0) islandPath.moveTo(p.x, p.y) else islandPath.lineTo(p.x, p.y)
    }
    islandPath.close()

    if (emphasizeBoundary) {
        drawPath(
            path = islandPath,
            color = Color(0xFF2F6F4E).copy(alpha = 0.14f),
            style = Stroke(width = 14f, join = StrokeJoin.Round)
        )
    }
    drawPath(path = islandPath, color = landColor)
    drawPath(
        path = islandPath,
        color = if (emphasizeBoundary) Color(0xFF8B6F47) else landStroke,
        style = Stroke(width = if (emphasizeBoundary) 4.5f else 3.5f, join = StrokeJoin.Round)
    )

    // Mt. Malindig elevation contour accent
    val malindig = toScreen(13.2416, 122.0125)
    drawCircle(
        color = if (isNight) Color(0xFF1F382A).copy(alpha = 0.55f) else Color(0xFFDCECE0).copy(alpha = 0.75f),
        radius = 48f,
        center = malindig
    )
    drawCircle(
        color = if (isNight) Color(0xFF284B37).copy(alpha = 0.65f) else Color(0xFFC4DFCB).copy(alpha = 0.85f),
        radius = 26f,
        center = malindig
    )

    val maniwayaPath = Path()
    MANIWAYA_ISLAND.forEachIndexed { idx, (lng, lat) ->
        val p = toScreen(lat, lng)
        if (idx == 0) maniwayaPath.moveTo(p.x, p.y) else maniwayaPath.lineTo(p.x, p.y)
    }
    maniwayaPath.close()
    drawPath(path = maniwayaPath, color = landColor)
    drawPath(path = maniwayaPath, color = landStroke, style = Stroke(width = 2.5f))

    for ((lng, lat) in TRES_REYES_ISLANDS) {
        val p = toScreen(lat, lng)
        drawCircle(color = landColor, radius = 9f, center = p)
        drawCircle(color = landStroke, radius = 9f, center = p, style = Stroke(width = 2f))
    }
}

private fun pointInScreenPoly(pt: Offset, poly: List<Offset>): Boolean {
    if (poly.size < 3) return false
    var inside = false
    var j = poly.lastIndex
    for (i in poly.indices) {
        val yi = poly[i].y
        val xi = poly[i].x
        val yj = poly[j].y
        val xj = poly[j].x
        val intersect = ((yi > pt.y) != (yj > pt.y)) &&
            (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi) + 1e-6f) + xi)
        if (intersect) inside = !inside
        j = i
    }
    return inside
}

private fun DrawScope.drawExtruded3DBuildings(
    buildings: List<OsmBuilding>,
    selectedBuildingId: String?,
    centerLat: Double,
    zoom: Double,
    isNight: Boolean,
    toScreen: (Double, Double) -> Offset,
    smallLabelHalo: android.graphics.Paint,
    smallLabelText: android.graphics.Paint
) {
    val metersPerPx = ((156543.03392 * cos(centerLat * PI / 180.0)) / 2.0.pow(zoom)).coerceAtLeast(0.05)
    val pxPerMeter = (1.0 / metersPerPx).toFloat()

    val projected = buildings.mapNotNull { b ->
        if (b.polygon.size < 3 || !b.centerLat.isFinite() || !b.centerLng.isFinite()) return@mapNotNull null
        val cPos = toScreen(b.centerLat, b.centerLng)
        if (!cPos.x.isFinite() || !cPos.y.isFinite()) return@mapNotNull null
        if (cPos.x < -140f || cPos.x > size.width + 140f || cPos.y < -140f || cPos.y > size.height + 140f) {
            return@mapNotNull null
        }
        val basePts = b.polygon.mapNotNull { (lat, lng) ->
            val p = toScreen(lat, lng)
            if (p.x.isFinite() && p.y.isFinite()) p else null
        }
        if (basePts.size < 3) return@mapNotNull null
        val extrudePx = (b.heightMeters * pxPerMeter * 0.62f).takeIf { it.isFinite() }?.coerceIn(6f, 96f) ?: 14f
        Triple(b, basePts, Pair(cPos, extrudePx))
    }.sortedBy { it.third.first.y }

    for ((b, basePts, meta) in projected) {
        val (cPos, extrudePx) = meta
        val isSelected = b.id == selectedBuildingId

        val roofColor = when {
            isSelected -> Color(0xFFD6223C)
            isNight -> when (b.category) {
                BuildingCategory.BUSINESS -> Color(0xFF9C3A38)
                BuildingCategory.CIVIC -> Color(0xFF2B6B4D)
                BuildingCategory.HOUSE -> Color(0xFF6B533E)
                BuildingCategory.BUILDING -> Color(0xFF56483C)
            }
            else -> when (b.category) {
                BuildingCategory.BUSINESS -> Color(0xFFC84A42)
                BuildingCategory.CIVIC -> Color(0xFF2F6F4E)
                BuildingCategory.HOUSE -> Color(0xFFBA8454)
                BuildingCategory.BUILDING -> Color(0xFF9A8066)
            }
        }
        val wallLight = if (isNight) Color(0xFF3E352D) else Color(0xFFF3E9D8)
        val wallDark = if (isNight) Color(0xFF27201B) else Color(0xFFD2C0A4)
        val roofPts = basePts.map { Offset(it.x, it.y - extrudePx) }

        val shadowOffset = (extrudePx * 0.36f).coerceIn(3f, 22f)
        val shadowPath = Path()
        basePts.forEachIndexed { idx, p ->
            val sx = p.x + shadowOffset
            val sy = p.y + shadowOffset * 0.55f
            if (idx == 0) shadowPath.moveTo(sx, sy) else shadowPath.lineTo(sx, sy)
        }
        shadowPath.close()
        drawPath(shadowPath, color = Color.Black.copy(alpha = if (isNight) 0.36f else 0.18f))

        for (i in basePts.indices) {
            val p1 = basePts[i]
            val p2 = basePts[(i + 1) % basePts.size]
            val r1 = roofPts[i]
            val r2 = roofPts[(i + 1) % roofPts.size]
            val wallPath = Path().apply {
                moveTo(p1.x, p1.y)
                lineTo(p2.x, p2.y)
                lineTo(r2.x, r2.y)
                lineTo(r1.x, r1.y)
                close()
            }
            val dx = p2.x - p1.x
            val wallFill = if (isSelected) {
                if (dx >= 0f) Color(0xFFF2B6BE) else Color(0xFFD98792)
            } else {
                if (dx >= 0f) wallLight else wallDark
            }
            drawPath(wallPath, color = wallFill)
            drawPath(
                wallPath,
                color = Color.Black.copy(alpha = if (isNight) 0.42f else 0.16f),
                style = Stroke(width = 0.9f)
            )
        }

        val roofPath = Path()
        roofPts.forEachIndexed { idx, p ->
            if (idx == 0) roofPath.moveTo(p.x, p.y) else roofPath.lineTo(p.x, p.y)
        }
        roofPath.close()
        drawPath(roofPath, color = roofColor)
        drawPath(
            roofPath,
            color = if (isSelected) Color.White else Color.Black.copy(alpha = 0.28f),
            style = Stroke(width = if (isSelected) 3.0f else 1.2f, join = StrokeJoin.Round)
        )

        if (b.roofStyle == "gabled" && roofPts.size >= 3) {
            val roofCenter = Offset(cPos.x, cPos.y - extrudePx - (extrudePx * 0.16f).coerceIn(2f, 9f))
            drawLine(color = Color.White.copy(alpha = 0.25f), start = roofPts.first(), end = roofCenter, strokeWidth = 1.1f)
            drawLine(color = Color.White.copy(alpha = 0.25f), start = roofPts[roofPts.size / 2], end = roofCenter, strokeWidth = 1.1f)
        }

        if ((b.hasOfficialName && zoom >= 16.2) || isSelected) {
            val labelText = b.name.take(22)
            val lx = cPos.x
            val ly = cPos.y - extrudePx - 10f
            drawContext.canvas.nativeCanvas.drawText(labelText, lx, ly, smallLabelHalo)
            drawContext.canvas.nativeCanvas.drawText(labelText, lx, ly, smallLabelText)
        }
    }
}

private fun DrawScope.drawClusteredPlacesLayer(
    clusteredPlaces: List<PlaceClusterMarker>,
    selectedPlaceId: String?,
    zoomLevel: Float,
    toScreen: (Double, Double) -> Offset,
    centerWhitePaint: android.graphics.Paint,
    smallLabelHaloPaint: android.graphics.Paint,
    smallLabelTextPaint: android.graphics.Paint
) {
    for (pc in clusteredPlaces) {
        val pos = toScreen(pc.lat, pc.lng)
        if (pos.x < -80f || pos.x > size.width + 80f || pos.y < -80f || pos.y > size.height + 80f) continue
        val catColor = parseHexColor(pc.primaryPlace.category.accentHex)
        if (pc.isCluster) {
            drawCircle(color = catColor.copy(alpha = 0.24f), radius = 26f, center = pos)
            drawCircle(color = Color.White, radius = 18.5f, center = pos)
            drawCircle(color = catColor, radius = 15f, center = pos)
            drawContext.canvas.nativeCanvas.drawText(
                pc.count.toString(),
                pos.x,
                pos.y + 8f,
                centerWhitePaint
            )
        } else {
            val place = pc.primaryPlace
            val isSelected = place.id == selectedPlaceId
            val outerR = if (isSelected) 18.5f else 13.5f
            if (isSelected) {
                drawCircle(color = catColor.copy(alpha = 0.28f), radius = 32f, center = pos)
            }
            drawCircle(color = Color.White, radius = outerR, center = pos)
            drawCircle(color = catColor, radius = outerR - 3f, center = pos)
            drawContext.canvas.nativeCanvas.drawText(
                place.category.shortBadge,
                pos.x,
                pos.y + 7.5f,
                centerWhitePaint
            )
            if (isSelected || zoomLevel >= 13.4f) {
                val lbl = place.name.take(22)
                drawContext.canvas.nativeCanvas.drawText(lbl, pos.x, pos.y - outerR - 8f, smallLabelHaloPaint)
                drawContext.canvas.nativeCanvas.drawText(lbl, pos.x, pos.y - outerR - 8f, smallLabelTextPaint)
            }
        }
    }
}

