package com.example.ui.map

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Directions
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.ViewInAr
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.BuildingCategory
import com.example.data.OsmBuilding
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.theme.BrassGold
import com.example.ui.theme.IslandLeaf
import com.example.ui.theme.LocalMoryonColors
import com.example.ui.theme.MorionCrimson
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

private data class Vec3(val x: Float, val y: Float, val z: Float)

private data class Face3D(
    val points: List<Vec3>,
    val fillColor: Color,
    val strokeColor: Color,
    val strokeWidth: Float = 1.2f,
    val isWindow: Boolean = false
)

private data class BuildingMesh3D(
    val footprintMeters: List<Pair<Float, Float>>,
    val maxRadius: Float,
    val height: Float
)

private fun buildLocalMesh(building: OsmBuilding): BuildingMesh3D {
    val cosLat = cos(building.centerLat * PI / 180.0).toFloat().coerceAtLeast(0.2f)
    val mPerDegLat = 111320f
    val mPerDegLng = 111320f * cosLat
    val rawPts = building.polygon.mapNotNull { (lat, lng) ->
        if (!lat.isFinite() || !lng.isFinite()) return@mapNotNull null
        val x = ((lng - building.centerLng) * mPerDegLng).toFloat()
        val z = ((lat - building.centerLat) * mPerDegLat).toFloat()
        if (x.isFinite() && z.isFinite()) x to z else null
    }
    val pts = if (rawPts.size >= 3) rawPts else listOf(-5f to -5f, 5f to -5f, 5f to 5f, -5f to 5f)
    val maxR = pts.maxOfOrNull { hypot(it.first, it.second) }?.takeIf { it.isFinite() }?.coerceIn(4.5f, 180f) ?: 8f
    val safeH = building.heightMeters.takeIf { it.isFinite() }?.coerceIn(3.5f, 40f) ?: 6f
    return BuildingMesh3D(
        footprintMeters = pts,
        maxRadius = maxR,
        height = safeH
    )
}

private fun shadeColor(base: Color, factor: Float): Color {
    val f = factor.coerceIn(0.45f, 1.25f)
    return Color(
        red = (base.red * f).coerceIn(0f, 1f),
        green = (base.green * f).coerceIn(0f, 1f),
        blue = (base.blue * f).coerceIn(0f, 1f),
        alpha = base.alpha
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Building3DViewerSheetContent(
    building: OsmBuilding,
    isFil: Boolean,
    onDirections: () -> Unit,
    onSavePlace: () -> Unit,
    onClose: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val mesh = remember(building.id) { buildLocalMesh(building) }

    var yawDeg by remember(building.id) { mutableFloatStateOf(38f) }
    var pitchDeg by remember(building.id) { mutableFloatStateOf(30f) }
    var cameraScale by remember(building.id) { mutableFloatStateOf(1.0f) }
    var autoRotate by remember(building.id) { mutableStateOf(true) }
    var wireframe by remember(building.id) { mutableStateOf(false) }

    // Smooth turntable spin while autoRotate is active
    LaunchedEffect(autoRotate, building.id) {
        while (autoRotate) {
            delay(32L)
            yawDeg = (yawDeg + 0.65f) % 360f
        }
    }

    val badgeColor = when (building.category) {
        BuildingCategory.BUSINESS -> MorionCrimson
        BuildingCategory.CIVIC -> IslandLeaf
        BuildingCategory.HOUSE -> BrassGold
        BuildingCategory.BUILDING -> Color(0xFF7B634C)
    }

    val roofBaseColor = when (building.category) {
        BuildingCategory.BUSINESS -> Color(0xFFC4423C)
        BuildingCategory.CIVIC -> Color(0xFF2F6F4E)
        BuildingCategory.HOUSE -> Color(0xFFB57B48)
        BuildingCategory.BUILDING -> Color(0xFF8C7258)
    }

    val wallBaseColor = when (building.category) {
        BuildingCategory.BUSINESS -> Color(0xFFF3E7D3)
        BuildingCategory.CIVIC -> Color(0xFFF6EFE1)
        BuildingCategory.HOUSE -> Color(0xFFFAF3E6)
        BuildingCategory.BUILDING -> Color(0xFFEBE0CD)
    }

    val windowColor = when (building.category) {
        BuildingCategory.BUSINESS -> Color(0xFF2E5C75)
        BuildingCategory.CIVIC -> Color(0xFF294A5E)
        else -> Color(0xFF3E6178)
    }

    val compassPaint = remember {
        android.graphics.Paint().apply {
            isAntiAlias = true
            textSize = 24f
            color = android.graphics.Color.parseColor("#BBD2E0")
            textAlign = android.graphics.Paint.Align.CENTER
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(bottom = 26.dp)
    ) {
        // Header Row
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Top
        ) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = badgeColor.copy(alpha = 0.14f),
                modifier = Modifier.size(44.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = when (building.category) {
                            BuildingCategory.BUSINESS -> Icons.Default.Storefront
                            BuildingCategory.HOUSE -> Icons.Default.Home
                            else -> Icons.Default.ViewInAr
                        },
                        contentDescription = building.category.label,
                        tint = badgeColor,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = badgeColor.copy(alpha = 0.14f)
                    ) {
                        Text(
                            text = if (isFil) building.category.filLabel.uppercase() else building.category.label.uppercase(),
                            style = MaterialTheme.typography.labelSmall,
                            color = badgeColor,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant
                    ) {
                        Text(
                            text = "3D OSM",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    text = building.name,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${building.subType} · ${building.address}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            IconButton(
                onClick = onClose,
                modifier = Modifier
                    .size(40.dp)
                    .testTag("close_3d_viewer")
            ) {
                Icon(Icons.Default.Close, contentDescription = "Close 3D viewer")
            }
        }

        Spacer(Modifier.height(12.dp))

        // Interactive 360° 3D Model Viewport
        Surface(
            shape = RoundedCornerShape(20.dp),
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier
                .fillMaxWidth()
                .height(280.dp)
                .testTag("building_3d_canvas")
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color(0xFF19222C),
                                Color(0xFF23303B),
                                Color(0xFF1A201D)
                            )
                        )
                    )
                    .pointerInput(building.id) {
                        detectDragGestures(
                            onDragStart = { autoRotate = false }
                        ) { change, dragAmount ->
                            change.consume()
                            yawDeg = (yawDeg + dragAmount.x * 0.55f) % 360f
                            pitchDeg = (pitchDeg + dragAmount.y * 0.35f).coerceIn(12f, 78f)
                        }
                    }
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val w = size.width
                    val h = size.height
                    val cx = w / 2f
                    val cy = h * 0.57f

                    val yawRad = yawDeg * PI.toFloat() / 180f
                    val pitchRad = pitchDeg * PI.toFloat() / 180f
                    val cosY = cos(yawRad)
                    val sinY = sin(yawRad)
                    val cosP = cos(pitchRad)
                    val sinP = sin(pitchRad)

                    val fitSpan = max(mesh.maxRadius * 2.25f, mesh.height * 1.45f).coerceAtLeast(12f)
                    val baseScale = (min(w, h) * 0.72f / fitSpan) * cameraScale
                    val camDist = fitSpan * 3.4f

                    fun rotate(v: Vec3): Vec3 {
                        val yShift = v.y - mesh.height * 0.35f
                        val rx = v.x * cosY - v.z * sinY
                        val rz = v.x * sinY + v.z * cosY
                        val ry = yShift * cosP - rz * sinP
                        val rz2 = yShift * sinP + rz * cosP
                        return Vec3(rx, ry, rz2)
                    }

                    fun project(v: Vec3): Pair<Offset, Float> {
                        val r = rotate(v)
                        val denom = (camDist - r.z).coerceAtLeast(fitSpan * 0.6f)
                        val persp = camDist / denom
                        val sx = cx + r.x * baseScale * persp
                        val sy = cy - r.y * baseScale * persp
                        return Offset(sx, sy) to r.z
                    }

                    // 1. Draw architectural 3D ground turntable grid
                    val gridHalf = max(mesh.maxRadius * 1.45f, 10f)
                    val gridSteps = 6
                    val gridColor = Color(0xFF6B8596).copy(alpha = 0.28f)
                    for (i in -gridSteps..gridSteps) {
                        val t = i.toFloat() / gridSteps * gridHalf
                        val a = project(Vec3(t, 0f, -gridHalf)).first
                        val b = project(Vec3(t, 0f, gridHalf)).first
                        drawLine(gridColor, a, b, strokeWidth = 1.2f)

                        val c = project(Vec3(-gridHalf, 0f, t)).first
                        val d = project(Vec3(gridHalf, 0f, t)).first
                        drawLine(gridColor, c, d, strokeWidth = 1.2f)
                    }

                    // Draw N/E/S/W compass ticks on the ground plane
                    val compassPts = listOf(
                        "N" to Vec3(0f, 0f, gridHalf * 1.12f),
                        "S" to Vec3(0f, 0f, -gridHalf * 1.12f),
                        "E" to Vec3(gridHalf * 1.12f, 0f, 0f),
                        "W" to Vec3(-gridHalf * 1.12f, 0f, 0f)
                    )
                    for ((label, pt) in compassPts) {
                        val p = project(pt).first
                        if (p.x.isFinite() && p.y.isFinite()) {
                            drawContext.canvas.nativeCanvas.drawText(label, p.x, p.y + 8f, compassPaint)
                        }
                    }

                    // 2. Soft ground drop shadow
                    val shadowPath = Path()
                    mesh.footprintMeters.forEachIndexed { idx, (fx, fz) ->
                        val p = project(Vec3(fx + 1.4f, 0.02f, fz - 1.4f)).first
                        if (idx == 0) shadowPath.moveTo(p.x, p.y) else shadowPath.lineTo(p.x, p.y)
                    }
                    shadowPath.close()
                    drawPath(shadowPath, color = Color.Black.copy(alpha = 0.34f))

                    // 3. Collect all 3D faces (walls, windows, roof)
                    val faces = mutableListOf<Face3D>()
                    val sunDir = Vec3(0.55f, 0.72f, 0.42f)
                    val pts = mesh.footprintMeters
                    val bH = mesh.height

                    // Determine polygon winding so outward normals are accurate
                    var signedArea = 0f
                    for (i in pts.indices) {
                        val (x1, z1) = pts[i]
                        val (x2, z2) = pts[(i + 1) % pts.size]
                        signedArea += (x1 * z2 - x2 * z1)
                    }
                    val windingSign = if (signedArea >= 0f) 1f else -1f

                    val wallStroke = Color(0xFF43372C).copy(alpha = 0.55f)
                    val wireStroke = Color(0xFF7CE8B4)

                    // Extruded vertical walls + architectural windows
                    for (i in pts.indices) {
                        val (x1, z1) = pts[i]
                        val (x2, z2) = pts[(i + 1) % pts.size]
                        val dx = x2 - x1
                        val dz = z2 - z1
                        val edgeLen = hypot(dx, dz)
                        if (edgeLen < 0.25f) continue

                        // Outward unit normal in XZ plane
                        val nx = (dz / edgeLen) * windingSign
                        val nz = (-dx / edgeLen) * windingSign
                        val ndotl = (nx * sunDir.x + nz * sunDir.z)
                        val lightFactor = 0.72f + ndotl * 0.28f

                        val wallQuad = listOf(
                            Vec3(x1, 0f, z1),
                            Vec3(x2, 0f, z2),
                            Vec3(x2, bH, z2),
                            Vec3(x1, bH, z1)
                        )
                        faces += Face3D(
                            points = wallQuad,
                            fillColor = if (wireframe) wallBaseColor.copy(alpha = 0.14f) else shadeColor(wallBaseColor, lightFactor),
                            strokeColor = if (wireframe) wireStroke else wallStroke,
                            strokeWidth = if (wireframe) 1.8f else 1.1f
                        )

                        // Procedural architectural windows & storefront glazing on walls wide enough
                        if (!wireframe && edgeLen >= 3.2f) {
                            val cols = (edgeLen / 2.8f).toInt().coerceIn(1, 7)
                            val floors = building.levels.coerceIn(1, 6)
                            val floorH = bH / floors
                            val offsetOut = 0.06f
                            for (fl in 0 until floors) {
                                val wyBottom = fl * floorH + floorH * (if (fl == 0 && building.category == BuildingCategory.BUSINESS) 0.12f else 0.30f)
                                val wyTop = fl * floorH + floorH * (if (fl == 0 && building.category == BuildingCategory.BUSINESS) 0.80f else 0.74f)
                                for (c in 0 until cols) {
                                    val t0 = (c + 0.22f) / cols
                                    val t1 = (c + 0.78f) / cols
                                    val wx0 = x1 + dx * t0 + nx * offsetOut
                                    val wz0 = z1 + dz * t0 + nz * offsetOut
                                    val wx1 = x1 + dx * t1 + nx * offsetOut
                                    val wz1 = z1 + dz * t1 + nz * offsetOut
                                    val wFill = if (fl == 0 && building.category == BuildingCategory.BUSINESS) {
                                        shadeColor(Color(0xFF1F4E68), lightFactor + 0.1f)
                                    } else {
                                        shadeColor(windowColor, lightFactor + 0.08f)
                                    }
                                    faces += Face3D(
                                        points = listOf(
                                            Vec3(wx0, wyBottom, wz0),
                                            Vec3(wx1, wyBottom, wz1),
                                            Vec3(wx1, wyTop, wz1),
                                            Vec3(wx0, wyTop, wz0)
                                        ),
                                        fillColor = wFill,
                                        strokeColor = Color(0xFFFFFFFF).copy(alpha = 0.28f),
                                        strokeWidth = 0.9f,
                                        isWindow = true
                                    )
                                }
                            }
                        }
                    }

                    // Roof geometry (pitched/pyramidal gable for houses & churches, flat parapet for commercial/other)
                    if (building.roofStyle == "gabled" && pts.size <= 16) {
                        val peakH = bH + min(mesh.maxRadius * 0.34f, 3.6f).coerceAtLeast(1.3f)
                        val apex = Vec3(0f, peakH, 0f)
                        for (i in pts.indices) {
                            val (x1, z1) = pts[i]
                            val (x2, z2) = pts[(i + 1) % pts.size]
                            val midX = (x1 + x2) * 0.5f
                            val midZ = (z1 + z2) * 0.5f
                            val len = sqrt(midX * midX + midZ * midZ).coerceAtLeast(0.1f)
                            val shade = 0.84f + ((midX / len) * sunDir.x + (midZ / len) * sunDir.z) * 0.22f
                            faces += Face3D(
                                points = listOf(Vec3(x1, bH, z1), Vec3(x2, bH, z2), apex),
                                fillColor = if (wireframe) roofBaseColor.copy(alpha = 0.22f) else shadeColor(roofBaseColor, shade),
                                strokeColor = if (wireframe) wireStroke else Color(0xFF2B1D14).copy(alpha = 0.45f),
                                strokeWidth = if (wireframe) 1.8f else 1.2f
                            )
                        }
                    } else {
                        faces += Face3D(
                            points = pts.map { (x, z) -> Vec3(x, bH, z) },
                            fillColor = if (wireframe) roofBaseColor.copy(alpha = 0.22f) else shadeColor(roofBaseColor, 1.06f),
                            strokeColor = if (wireframe) wireStroke else Color(0xFF2B1D14).copy(alpha = 0.5f),
                            strokeWidth = if (wireframe) 2.0f else 1.4f
                        )
                    }

                    // 4. Painter's algorithm sort (back to front by average rotated depth; 100% NaN-safe)
                    val sorted = faces.mapNotNull { face ->
                        if (face.points.size < 3) return@mapNotNull null
                        val projected = face.points.map { project(it) }
                        if (projected.any { !it.first.x.isFinite() || !it.first.y.isFinite() || !it.second.isFinite() }) {
                            return@mapNotNull null
                        }
                        val avgDepth = (projected.map { it.second }.average().toFloat() + if (face.isWindow) 0.18f else 0f)
                            .takeIf { it.isFinite() } ?: 0f
                        Triple(face, projected.map { it.first }, avgDepth)
                    }.sortedBy { it.third }

                    for ((face, pts2d, _) in sorted) {
                        if (pts2d.size < 3) continue
                        val path = Path()
                        pts2d.forEachIndexed { idx, off ->
                            if (idx == 0) path.moveTo(off.x, off.y) else path.lineTo(off.x, off.y)
                        }
                        path.close()
                        drawPath(path = path, color = face.fillColor)
                        drawPath(
                            path = path,
                            color = face.strokeColor,
                            style = Stroke(width = face.strokeWidth, join = StrokeJoin.Round)
                        )
                    }
                }

                // Top-left drag hint badge
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = Color.Black.copy(alpha = 0.48f),
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(10.dp)
                ) {
                    Text(
                        text = if (isFil) "I-drag para paikutin (360°)" else "Drag to orbit 360°",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }

                // Bottom-left quick viewer controls (Auto-spin, Wireframe, Reset)
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    ViewerControlPill(
                        icon = if (autoRotate) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = if (autoRotate) "Pause spin" else "Auto spin",
                        active = autoRotate,
                        onClick = { autoRotate = !autoRotate }
                    )
                    ViewerControlPill(
                        icon = Icons.Default.GridOn,
                        contentDescription = "Toggle wireframe",
                        active = wireframe,
                        onClick = { wireframe = !wireframe }
                    )
                    ViewerControlPill(
                        icon = Icons.Default.Refresh,
                        contentDescription = "Reset 3D view",
                        active = false,
                        onClick = {
                            yawDeg = 38f
                            pitchDeg = 30f
                            cameraScale = 1.0f
                            autoRotate = true
                        }
                    )
                }

                // Bottom-right Zoom +/- controls for 3D viewer
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    ViewerControlPill(
                        icon = Icons.Default.Remove,
                        contentDescription = "Zoom out 3D model",
                        active = false,
                        onClick = { cameraScale = (cameraScale - 0.18f).coerceAtLeast(0.55f) }
                    )
                    ViewerControlPill(
                        icon = Icons.Default.Add,
                        contentDescription = "Zoom in 3D model",
                        active = false,
                        onClick = { cameraScale = (cameraScale + 0.18f).coerceAtMost(2.1f) }
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        // Architectural stats row (Height, Levels, Footprint Area)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            MetricTile(
                label = if (isFil) "TAAS (EST.)" else "HEIGHT (EST.)",
                value = "%.1f m".format(building.heightMeters),
                modifier = Modifier.weight(1f)
            )
            MetricTile(
                label = if (isFil) "PALAPAG" else "LEVELS",
                value = "${building.levels} ${if (building.levels == 1) "floor" else "floors"}",
                modifier = Modifier.weight(1f)
            )
            MetricTile(
                label = if (isFil) "SUKAT" else "FOOTPRINT",
                value = "${building.areaSqM.roundToInt().coerceAtLeast(1)} m²",
                modifier = Modifier.weight(1f)
            )
        }

        // Extra real OSM tags (cuisine, opening_hours, phone, roof, coordinates)
        val extraChips = remember(building.id) {
            buildList {
                building.tags["cuisine"]?.let { add("Cuisine: $it") }
                building.tags["opening_hours"]?.let { add("Hours: $it") }
                building.tags["phone"]?.let { add("Phone: $it") }
                building.tags["religion"]?.let { add("Religion: $it") }
                add("GPS: %.5f, %.5f".format(building.centerLat, building.centerLng))
                add("OSM ${building.id}")
            }
        }
        Spacer(Modifier.height(10.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            extraChips.forEach { chip ->
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    border = BorderStroke(1.dp, extra.line)
                ) {
                    Text(
                        text = chip,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        // Primary actions (Directions here + Save place)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            CrimsonGradientButton(
                text = if (isFil) "Ruta papunta dito" else "Directions here",
                onClick = onDirections,
                modifier = Modifier
                    .weight(1f)
                    .testTag("building_3d_directions_btn")
            )
            OutlinedButton(
                onClick = onSavePlace,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .height(48.dp)
                    .testTag("building_3d_save_btn")
            ) {
                Icon(
                    imageVector = Icons.Default.BookmarkBorder,
                    contentDescription = "Save place",
                    modifier = Modifier.size(18.dp)
                )
                Spacer(Modifier.width(6.dp))
                Text(if (isFil) "I-save" else "Save")
            }
        }
    }
}

@Composable
private fun ViewerControlPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    active: Boolean,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = if (active) MorionCrimson else Color.Black.copy(alpha = 0.54f),
        border = BorderStroke(1.dp, Color.White.copy(alpha = if (active) 0.35f else 0.18f)),
        modifier = Modifier.size(38.dp)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = Color.White,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}

@Composable
private fun MetricTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier
) {
    val extra = LocalMoryonColors.current
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
        border = BorderStroke(1.dp, extra.line),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.Bold,
                maxLines = 1
            )
        }
    }
}
