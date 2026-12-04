package com.example.ui.map

import android.graphics.BitmapFactory
import android.util.LruCache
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
import androidx.compose.ui.geometry.Offset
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
import com.example.data.GeoPoint
import com.example.data.GpsTrackingStatus
import com.example.data.GpsVehicleBeacon
import com.example.data.LiveGpsPoint
import com.example.data.OfflineTileDiskBridge
import com.example.data.OfflineTileMath
import com.example.data.OsmBuilding
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TransportMode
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
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sinh
import kotlin.math.tan

// Approximate coastline polygon of Marinduque (Heart of the Philippines) in [lng, lat]
private val MARINDUQUE_COASTLINE = listOf(
    121.864 to 13.536, // Balanacan Bay north
    121.882 to 13.545, // Sayao / Mogpog north
    121.925 to 13.550, // North coast
    121.968 to 13.534, // Lusok / Santa Cruz north
    122.012 to 13.528, // Santa Cruz bay
    122.054 to 13.494, // Buyabod coast
    122.078 to 13.465, // Santa Cruz east
    122.094 to 13.428, // East coast
    122.104 to 13.382, // Torrijos northeast
    122.108 to 13.332, // Torrijos coast
    122.095 to 13.285, // Poctoy / Torrijos south
    122.062 to 13.235, // Southeast tip
    122.022 to 13.204, // Mt. Malindig south cape
    121.976 to 13.214, // Buenavista south
    121.936 to 13.246, // Buenavista coast
    121.894 to 13.274, // Gasan south
    121.852 to 13.304, // Gasan bay
    121.832 to 13.344, // Masiga / Airport coast
    121.816 to 13.388, // Boac south coast
    121.812 to 13.438, // Laylay / Boac west
    121.828 to 13.478, // Mogpog west coast
    121.842 to 13.516, // Balanacan west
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
    private val cache = object : LruCache<String, ImageBitmap>(160) {}
    private val inFlight = mutableSetOf<String>()

    fun get(key: String): ImageBitmap? = cache.get(key)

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

                // 100% free, zero-API-key public basemap CDN or configured offline tile provider
                // (never uses tile.openstreetmap.org)
                val custom = OfflineTileMath.customOfflineTileUrlTemplate
                val mirrors = buildList {
                    if (!custom.isNullOrBlank()) {
                        add(OfflineTileMath.tileUrlFor(style, z, x, y))
                    }
                    if (style == "satellite") {
                        add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/$z/$y/$x")
                        add("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/$z/$y/$x")
                    } else {
                        add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/$z/$y/$x")
                        add("https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/$z/$y/$x")
                        add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/$z/$y/$x")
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
    liveVehicles: List<GpsVehicleBeacon> = emptyList(),
    liveTrailPoints: List<LiveGpsPoint> = emptyList(),
    replayedTrailPoints: List<LiveGpsPoint> = emptyList(),
    onCameraMove: (lat: Double, lng: Double, zoom: Float) -> Unit,
    onStopTap: (Stop) -> Unit,
    onBuildingTap: (OsmBuilding) -> Unit = {},
    modifier: Modifier = Modifier
) {
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }
    var tileTrigger by remember { mutableIntStateOf(0) }

    val latestLat by rememberUpdatedState(centerLat)
    val latestLng by rememberUpdatedState(centerLng)
    val latestZoom by rememberUpdatedState(zoomLevel)
    val latestStops by rememberUpdatedState(stops)
    val latestBuildings by rememberUpdatedState(buildings)
    val latestIs3D by rememberUpdatedState(is3DMode)
    val latestOnCameraMove by rememberUpdatedState(onCameraMove)
    val latestOnStopTap by rememberUpdatedState(onStopTap)
    val latestOnBuildingTap by rememberUpdatedState(onBuildingTap)

    // Fetch visible street or satellite tiles in parallel when mapStyle is "osm" or "satellite"
    LaunchedEffect(mapStyle, centerLat, centerLng, zoomLevel.roundToInt(), canvasSize) {
        val hasTiles = mapStyle == "osm" || mapStyle == "satellite"
        if (!hasTiles || canvasSize.width == 0 || canvasSize.height == 0) return@LaunchedEffect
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
        for (tx in minTx..maxTx) {
            for (ty in minTy..maxTy) {
                if (tx in 0..maxIndex && ty in 0..maxIndex && OsmTileCache.get("$mapStyle/$tileZ/$tx/$ty") == null) {
                    needed += tx to ty
                }
            }
        }
        if (needed.isEmpty()) return@LaunchedEffect

        coroutineScope {
            needed.take(20).map { (tx, ty) ->
                async {
                    val loaded = OsmTileCache.loadTile(mapStyle, tileZ, tx, ty)
                    if (loaded != null) {
                        tileTrigger++
                    }
                }
            }.awaitAll()
        }
    }

    val isNight = mapStyle == "night"
    val isDarkLabels = isNight || mapStyle == "satellite"
    val oceanColor = when (mapStyle) {
        "night" -> Color(0xFF0D1721)
        "satellite" -> Color(0xFF0B2336)
        "osm" -> Color(0xFFAAD3DF)
        else -> Color(0xFFD2E5E4)
    }
    val landColor = when (mapStyle) {
        "night" -> Color(0xFF1F1B16)
        "satellite" -> Color(0xFF1C3528)
        "osm" -> Color(0xFFF2EFE9)
        else -> Color(0xFFF4EBD8)
    }
    val landStroke = when (mapStyle) {
        "night" -> Color(0xFF453629)
        "satellite" -> Color(0xFF2D5944)
        "osm" -> Color(0xFFB5C7C4)
        else -> Color(0xFFCBB99A)
    }
    val labelTextColor = if (isDarkLabels) android.graphics.Color.parseColor("#F7ECDB") else android.graphics.Color.parseColor("#2A1E15")
    val labelHaloColor = if (isDarkLabels) android.graphics.Color.parseColor("#DD120D0A") else android.graphics.Color.parseColor("#EEFFFCF4")
    val haloPaint = remember(labelHaloColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 28f
            color = labelHaloColor
            style = android.graphics.Paint.Style.STROKE
            strokeWidth = 8f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val textPaint = remember(labelTextColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 28f
            color = labelTextColor
            style = android.graphics.Paint.Style.FILL
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val smallLabelHaloPaint = remember(labelHaloColor) {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 22f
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
            textSize = 22f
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

                    // 1. Check stop pins first
                    var bestStop: Stop? = null
                    var bestDist = 56f
                    for (stop in latestStops) {
                        val sx = (lngToWorldX(stop.lng, z) - cx).toFloat() + halfW
                        val sy = (latToWorldY(stop.lat, z) - cy).toFloat() + halfH
                        val d = hypot(tapOffset.x - sx, tapOffset.y - sy)
                        if (d < bestDist) {
                            bestDist = d
                            bestStop = stop
                        }
                    }
                    if (bestStop != null) {
                        latestOnStopTap(bestStop)
                        return@detectTapGestures
                    }

                    // 2. Check 3D buildings/businesses/houses (front-to-back) when 3D mode is active
                    if (latestIs3D && z >= 14.8 && latestBuildings.isNotEmpty()) {
                        val metersPerPx = (156543.03392 * cos(latestLat * PI / 180.0)) / 2.0.pow(z)
                        val pxPerMeter = (1.0 / metersPerPx).toFloat()
                        val sortedFrontToBack = latestBuildings.sortedByDescending { b ->
                            (latToWorldY(b.centerLat, z) - cy).toFloat() + halfH
                        }
                        for (b in sortedFrontToBack) {
                            val basePts = b.polygon.map { (lat, lng) ->
                                Offset(
                                    x = (lngToWorldX(lng, z) - cx).toFloat() + halfW,
                                    y = (latToWorldY(lat, z) - cy).toFloat() + halfH
                                )
                            }
                            val extrudePx = (b.heightMeters * pxPerMeter * 0.62f).coerceIn(6f, 96f)
                            val roofPts = basePts.map { Offset(it.x, it.y - extrudePx) }
                            if (pointInScreenPoly(tapOffset, roofPts) || pointInScreenPoly(tapOffset, basePts)) {
                                latestOnBuildingTap(b)
                                return@detectTapGestures
                            }
                        }
                        // Fallback generous nearest-building check within 28px of centroid
                        var nearestB: OsmBuilding? = null
                        var nearestD = 30f
                        for (b in sortedFrontToBack) {
                            val bx = (lngToWorldX(b.centerLng, z) - cx).toFloat() + halfW
                            val by = (latToWorldY(b.centerLat, z) - cy).toFloat() + halfH
                            val extrudePx = (b.heightMeters * pxPerMeter * 0.62f).coerceIn(6f, 96f)
                            val d = hypot(tapOffset.x - bx, tapOffset.y - (by - extrudePx * 0.5f))
                            if (d < nearestD) {
                                nearestD = d
                                nearestB = b
                            }
                        }
                        if (nearestB != null) {
                            latestOnBuildingTap(nearestB)
                        }
                    }
                }
            }
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            // Read tileTrigger so Compose redraws as tiles arrive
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
                isNight = isNight
            )

            // 2. If street or satellite tile layer is active, overlay verified zero-key tiles
            if (mapStyle == "osm" || mapStyle == "satellite") {
                val maxTileZ = if (mapStyle == "satellite") 18 else 17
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

                for (tx in minTx..maxTx) {
                    for (ty in minTy..maxTy) {
                        if (tx in 0..maxIndex && ty in 0..maxIndex) {
                            val bmp = OsmTileCache.get("$mapStyle/$tileZ/$tx/$ty")
                            if (bmp != null) {
                                val dx = ((tx * 256.0 - zCx) * scale + halfW).roundToInt()
                                val dy = ((ty * 256.0 - zCy) * scale + halfH).roundToInt()
                                drawImage(
                                    image = bmp,
                                    dstOffset = IntOffset(dx, dy),
                                    dstSize = IntSize(tilePx + 1, tilePx + 1)
                                )
                            }
                        }
                    }
                }
            }

            // 3. Draw all 9 Marinduque real-road transit routes (when routes overlay enabled or route highlighted)
            val hasFocus = highlightedRouteId != null || activePlan != null
            for (route in routes) {
                if (!showJeepneyRoutes && route.id != highlightedRouteId) continue
                if (route.coords.size < 2) continue
                val isHighlighted = route.id == highlightedRouteId
                val routeColor = parseHexColor(route.color)
                val alpha = when {
                    isHighlighted -> 1.0f
                    hasFocus -> 0.25f
                    else -> 0.78f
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

                // White/dark road casing
                drawPath(
                    path = path,
                    color = (if (isNight) Color.Black else Color.White).copy(alpha = alpha * 0.85f),
                    style = Stroke(
                        width = if (isHighlighted) 14f else 7.5f,
                        cap = StrokeCap.Round,
                        join = StrokeJoin.Round
                    )
                )
                drawPath(
                    path = path,
                    color = routeColor.copy(alpha = alpha),
                    style = Stroke(
                        width = if (isHighlighted) 8.5f else 4.2f,
                        cap = StrokeCap.Round,
                        join = StrokeJoin.Round
                    )
                )
            }

            // 4. Draw active Trip Plan glowing polyline on top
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
            }

            // 4b. Draw 3D extruded OpenStreetMap buildings, businesses & houses when 3D mode is active
            if (is3DMode && zoomLevel >= 14.8f && buildings.isNotEmpty()) {
                drawExtruded3DBuildings(
                    buildings = buildings,
                    selectedBuildingId = selectedBuilding?.id,
                    centerLat = centerLat,
                    zoom = z,
                    isNight = isNight,
                    toScreen = ::toScreen,
                    smallLabelHalo = smallLabelHaloPaint,
                    smallLabelText = smallLabelTextPaint
                )
            }

            // 5. Draw user location pulsing indicator
            val userPos = toScreen(userLocation.lat, userLocation.lng)
            drawCircle(
                color = Color(0xFF2F6F4E).copy(alpha = 0.22f),
                radius = 28f,
                center = userPos
            )
            drawCircle(
                color = Color.White,
                radius = 12f,
                center = userPos
            )
            drawCircle(
                color = Color(0xFF2F6F4E),
                radius = 8f,
                center = userPos
            )

            // 6. Draw Marinduque stop & landmark pins with zoomed-out density clustering for smooth rendering
            val drawnSecondaryPositions = mutableListOf<Offset>()
            for (stop in stops) {
                val isSelected = selectedStop?.id == stop.id
                val isTerminal = stop.kind == "terminal"
                if (!showAllStops && !isSelected && !isTerminal) continue
                val pos = toScreen(stop.lat, stop.lng)
                if (pos.x < -80 || pos.x > size.width + 80 || pos.y < -80 || pos.y > size.height + 80) continue
                // Cluster overlapping secondary stops when zoomed out to prevent clutter and save draw calls
                if (!isSelected && !isTerminal && zoomLevel < 11.2f) {
                    val tooClose = drawnSecondaryPositions.any { hypot(it.x - pos.x, it.y - pos.y) < 34f }
                    if (tooClose) continue
                    drawnSecondaryPositions += pos
                }
                val pinColor = when {
                    isSelected -> Color(0xFFB3122C)
                    isTerminal -> Color(0xFFB3122C)
                    stop.kind == "stop" -> Color(0xFFC9962E)
                    else -> Color(0xFF2F6F4E)
                }
                val outerR = if (isSelected) 18f else if (isTerminal) 13.5f else 10.5f

                if (isSelected) {
                    drawCircle(
                        color = pinColor.copy(alpha = 0.25f),
                        radius = 30f,
                        center = pos
                    )
                }
                drawCircle(color = Color.White, radius = outerR, center = pos)
                drawCircle(color = pinColor, radius = outerR - 3.5f, center = pos)

                // Show labels for terminals always, and landmarks/stops when zoomed in or selected
                val showLabel = isSelected || isTerminal || (stop.kind == "stop" && zoomLevel >= 10.8f) || zoomLevel >= 11.6f
                if (showLabel) {
                    val shortLabel = stop.name.replace(" Town Center", "")
                    val tx = pos.x + outerR + 8f
                    val ty = pos.y + 9f
                    drawContext.canvas.nativeCanvas.drawText(shortLabel, tx, ty, haloPaint)
                    drawContext.canvas.nativeCanvas.drawText(shortLabel, tx, ty, textPaint)
                }
            }

            // 6b. Draw Phase 2/3 recorded or live GPS trail in distinct Teal (#0D9488)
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

            // 6c. Draw live authorized Jeepney, Tricycle & Ferry GPS beacons
            for (veh in liveVehicles) {
                val vPos = toScreen(veh.lat, veh.lng)
                if (vPos.x < -80 || vPos.x > size.width + 80 || vPos.y < -80 || vPos.y > size.height + 80) continue
                val conn = veh.connectionState()
                val modeColor = when (TransportMode.fromKey(veh.vehicleType)) {
                    TransportMode.FERRY -> Color(0xFF1D4ED8)
                    TransportMode.TRICYCLE -> Color(0xFFD97706)
                    TransportMode.JEEPNEY -> Color(0xFF0D9488)
                }
                val finalColor = if (conn == GpsTrackingStatus.ACTIVE) modeColor else Color(0xFF6B7280)
                drawCircle(color = finalColor.copy(alpha = 0.24f), radius = 26f, center = vPos)
                drawCircle(color = Color.White, radius = 14f, center = vPos)
                drawCircle(color = finalColor, radius = 10f, center = vPos)
                val badge = "${TransportMode.fromKey(veh.vehicleType).label.take(4).uppercase()} #${veh.bodyNumber}"
                drawContext.canvas.nativeCanvas.drawText(badge, vPos.x + 18f, vPos.y + 8f, haloPaint)
                drawContext.canvas.nativeCanvas.drawText(badge, vPos.x + 18f, vPos.y + 8f, textPaint)
            }

            // Unused variable keep-alive
            if (unusedTick < 0) Unit
        }
    }
}

private fun DrawScope.drawMarinduqueIslandVector(
    toScreen: (Double, Double) -> Offset,
    landColor: Color,
    landStroke: Color,
    isNight: Boolean
) {
    // Subtle ocean bathymetry rings around Marinduque
    val center = toScreen(13.385, 121.965)
    val ringColor = if (isNight) Color(0xFF162738) else Color(0xFFC2DCDB)
    drawCircle(
        color = ringColor,
        radius = size.minDimension * 0.48f,
        center = center,
        style = Stroke(width = 2f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 12f)))
    )

    // Main Marinduque island polygon
    val islandPath = Path()
    MARINDUQUE_COASTLINE.forEachIndexed { idx, (lng, lat) ->
        val p = toScreen(lat, lng)
        if (idx == 0) islandPath.moveTo(p.x, p.y) else islandPath.lineTo(p.x, p.y)
    }
    islandPath.close()

    drawPath(path = islandPath, color = landColor)
    drawPath(
        path = islandPath,
        color = landStroke,
        style = Stroke(width = 3.5f, join = StrokeJoin.Round)
    )

    // Mt. Malindig green elevation contour accent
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

    // Maniwaya Island
    val maniwayaPath = Path()
    MANIWAYA_ISLAND.forEachIndexed { idx, (lng, lat) ->
        val p = toScreen(lat, lng)
        if (idx == 0) maniwayaPath.moveTo(p.x, p.y) else maniwayaPath.lineTo(p.x, p.y)
    }
    maniwayaPath.close()
    drawPath(path = maniwayaPath, color = landColor)
    drawPath(path = maniwayaPath, color = landStroke, style = Stroke(width = 2.5f))

    // Tres Reyes Islands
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

    // Depth-sort buildings back-to-front by screen Y centroid (painter's algorithm)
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

        // 1. Cast ground shadow slightly to bottom-right
        val shadowOffset = (extrudePx * 0.36f).coerceIn(3f, 22f)
        val shadowPath = Path()
        basePts.forEachIndexed { idx, p ->
            val sx = p.x + shadowOffset
            val sy = p.y + shadowOffset * 0.55f
            if (idx == 0) shadowPath.moveTo(sx, sy) else shadowPath.lineTo(sx, sy)
        }
        shadowPath.close()
        drawPath(shadowPath, color = Color.Black.copy(alpha = if (isNight) 0.36f else 0.18f))

        // 2. Extruded 3D side walls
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

        // 3. Lifted 3D roof polygon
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

        // Subtle roof peak highlight for gabled houses & churches
        if (b.roofStyle == "gabled" && roofPts.size >= 3) {
            val roofCenter = Offset(cPos.x, cPos.y - extrudePx - (extrudePx * 0.16f).coerceIn(2f, 9f))
            drawLine(
                color = Color.White.copy(alpha = 0.25f),
                start = roofPts.first(),
                end = roofCenter,
                strokeWidth = 1.1f
            )
            drawLine(
                color = Color.White.copy(alpha = 0.25f),
                start = roofPts[roofPts.size / 2],
                end = roofCenter,
                strokeWidth = 1.1f
            )
        }

        // 4. Floating label for named businesses / civic landmarks when zoomed close
        if ((b.hasOfficialName && zoom >= 16.2) || isSelected) {
            val labelText = b.name.take(22)
            val lx = cPos.x
            val ly = cPos.y - extrudePx - 10f
            drawContext.canvas.nativeCanvas.drawText(labelText, lx, ly, smallLabelHalo)
            drawContext.canvas.nativeCanvas.drawText(labelText, lx, ly, smallLabelText)
        }
    }
}

