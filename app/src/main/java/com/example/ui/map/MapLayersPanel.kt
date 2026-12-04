package com.example.ui.map

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.AltRoute
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.GpsFixed
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Hotel
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Landscape
import androidx.compose.material.icons.filled.LayersClear
import androidx.compose.material.icons.filled.LocalHospital
import androidx.compose.material.icons.filled.LocationCity
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Navigation
import androidx.compose.material.icons.filled.Park
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.SatelliteAlt
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.filled.Water
import androidx.compose.material.icons.filled.Waves
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.BuildingCategory
import com.example.data.EnvironmentFeatureType
import com.example.data.MapBaseStyle
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.MapTileHealth
import com.example.data.MapTileLoadStatus
import com.example.data.MarinduqueBarangay
import com.example.data.MarinduqueDirectory
import com.example.data.MarinduquePlace
import com.example.data.MunicipalityBoundaryPolygon
import com.example.data.NaturalFeatureGeometry
import com.example.data.OfflineMapsUiState
import com.example.data.OsmBuilding
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors

@Composable
fun UpgradedMapLayersSheetContent(
    currentStyleId: String,
    isFil: Boolean,
    layerVisibility: Map<MapLayerId, Boolean>,
    satelliteLabelsEnabled: Boolean,
    tileHealth: MapTileHealth,
    offlineMaps: OfflineMapsUiState,
    stopsCount: Int,
    routes: List<TransitRoute>,
    verifiedHubsCount: Int,
    savedPlacesCount: Int,
    liveBeaconsCount: Int,
    hasActiveJourney: Boolean,
    municipalityBoundaries: List<MunicipalityBoundaryPolygon>,
    isLoadingBoundaries: Boolean,
    stops: List<Stop>,
    places: List<MarinduquePlace> = emptyList(),
    isLoadingPlaces: Boolean = false,
    environmentFeatures: List<NaturalFeatureGeometry> = emptyList(),
    isLoadingEnvironment: Boolean = false,
    buildings: List<OsmBuilding> = emptyList(),
    onSelectStyle: (String) -> Unit,
    onToggleSatelliteLabels: (Boolean) -> Unit,
    onToggleLayer: (MapLayerId, Boolean) -> Unit,
    onClearOptionalLayers: () -> Unit,
    onRestoreDefaults: () -> Unit,
    onZoomToBarangay: (MarinduqueBarangay) -> Unit,
    onZoomToMunicipality: (MunicipalityBoundaryPolygon) -> Unit,
    onOpenOfflineMaps: () -> Unit,
    onOpenPlacesDirectory: () -> Unit = {},
    onLoadPlacesHere: () -> Unit = {},
    onRetryTiles: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val activeStyle = MapBaseStyle.fromId(currentStyleId)
    val offlineSummary = remember(offlineMaps, isFil) {
        MapLayerManager.formatOfflineAvailability(offlineMaps, isFil)
    }
    var showLegend by remember { mutableStateOf(false) }
    var brgyQuery by remember { mutableStateOf("") }
    val allBarangays = remember { MarinduqueDirectory.municipalities.flatMap { it.barangays } }
    val filteredBarangays = remember(brgyQuery, allBarangays) {
        val q = brgyQuery.trim().lowercase()
        if (q.isEmpty()) allBarangays.take(12)
        else allBarangays.filter {
            it.name.lowercase().contains(q) || it.municipality.lowercase().contains(q)
        }.take(24)
    }

    val loadedBoundaryCount = municipalityBoundaries.count { it.isVerifiedPolygonLoaded }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(bottom = 30.dp)
    ) {
        // Sheet Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Uri ng Mapa at Mga Layer" else "Map Type & Commuter Layers",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = if (isFil) {
                        "Mananatili ang lokasyon at mga overlay kapag nagpalit ng mapa"
                    } else {
                        "Camera position & active commuter overlays stay preserved when switching"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (tileHealth.status == MapTileLoadStatus.LOADING) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }

        // Tile Error / Fallback Notice inside panel if active style had a network error
        if (tileHealth.status == MapTileLoadStatus.ERROR) {
            Spacer(Modifier.height(10.dp))
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.errorContainer,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Warning,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = tileHealth.errorMessage ?: "Map tiles unavailable offline.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(onClick = onRetryTiles) {
                        Text(if (isFil) "Subukan" else "Retry")
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        Text(
            text = if (isFil) "URI NG MAPA (MAP STYLE)" else "MAP STYLE",
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.primary
        )
        Spacer(Modifier.height(8.dp))

        // 2x2 Base Map Style Cards (mutually exclusive)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            MapBaseStyle.entries.chunked(2).forEach { rowItems ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    rowItems.forEach { style ->
                        val active = activeStyle == style
                        val (swatchStart, swatchEnd, icon) = when (style) {
                            MapBaseStyle.STREET -> Triple(Color(0xFFF3EBD6), Color(0xFFAAD3DF), Icons.Default.Map)
                            MapBaseStyle.SATELLITE -> Triple(Color(0xFF1F4E3D), Color(0xFF0E3249), Icons.Default.SatelliteAlt)
                            MapBaseStyle.NIGHT -> Triple(Color(0xFF131922), Color(0xFF080D14), Icons.Default.DarkMode)
                            MapBaseStyle.ISLAND -> Triple(Color(0xFFF4EBD8), Color(0xFFD2E5E4), Icons.Default.Landscape)
                        }
                        Surface(
                            onClick = { onSelectStyle(style.id) },
                            shape = RoundedCornerShape(16.dp),
                            color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                            border = BorderStroke(
                                width = if (active) 2.dp else 1.dp,
                                color = if (active) MaterialTheme.colorScheme.primary else extra.line
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("layer_option_${style.id}")
                        ) {
                            Column(modifier = Modifier.padding(10.dp)) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(52.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(Brush.linearGradient(listOf(swatchStart, swatchEnd))),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = icon,
                                        contentDescription = style.titleEn,
                                        tint = if (style == MapBaseStyle.NIGHT || style == MapBaseStyle.SATELLITE) Color.White else Color(0xFF2B2118),
                                        modifier = Modifier.size(25.dp)
                                    )
                                    if (active) {
                                        Icon(
                                            imageVector = Icons.Default.CheckCircle,
                                            contentDescription = "Selected",
                                            tint = if (style == MapBaseStyle.NIGHT || style == MapBaseStyle.SATELLITE) Color(0xFF4ADE80) else MaterialTheme.colorScheme.primary,
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .padding(6.dp)
                                                .size(18.dp)
                                        )
                                    }
                                }
                                Spacer(Modifier.height(7.dp))
                                Text(
                                    text = if (isFil) style.titleFil else style.titleEn,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = if (isFil) style.subtitleFil else style.subtitleEn,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }
        }

        // Contextual Style Controls: Satellite Labels toggle OR Island Map Honest Offline Status
        Spacer(Modifier.height(10.dp))
        if (activeStyle == MapBaseStyle.SATELLITE) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                border = BorderStroke(1.dp, extra.line),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isFil) "Mga Pangalan ng Lugar sa Satellite" else "Satellite place & road labels",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = if (isFil) "Esri Reference overlay sa ibabaw ng aerial map" else "Esri reference labels over aerial imagery",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Switch(
                        checked = satelliteLabelsEnabled,
                        onCheckedChange = onToggleSatelliteLabels,
                        modifier = Modifier.testTag("toggle_satellite_labels")
                    )
                }
            }
        } else if (activeStyle == MapBaseStyle.ISLAND) {
            Surface(
                onClick = onOpenOfflineMaps,
                shape = RoundedCornerShape(12.dp),
                color = extra.leafSoft,
                border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.4f)),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("island_offline_status_card")
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.CloudOff,
                        contentDescription = null,
                        tint = extra.leaf,
                        modifier = Modifier.size(18.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isFil) "Katayuan ng Offline Data" else "Island Map Offline Availability",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = extra.leaf
                        )
                        Text(
                            text = offlineSummary,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
            }
        } else if (activeStyle == MapBaseStyle.NIGHT) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                border = BorderStroke(1.dp, extra.line),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.DarkMode, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
                    Text(
                        text = if (isFil) {
                            "Hiwalay sa light/dark theme ng phone · High-contrast routes & stops"
                        } else {
                            "Dedicated dark map independent of device theme · High-contrast routes"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        Spacer(Modifier.height(6.dp))
        Text(
            text = "${if (isFil) "Pinagmulan" else "Attribution"}: ${activeStyle.attribution}",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(Modifier.height(14.dp))
        HorizontalDivider(color = extra.line)
        Spacer(Modifier.height(12.dp))

        Text(
            text = if (isFil) "MGA LAYER NG COMMUTER (COMMUTER LAYERS)" else "COMMUTER LAYERS",
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.primary
        )
        Spacer(Modifier.height(8.dp))

        // Group 1: Preserved Core Commuter Layers (all 8 existing layers)
        val commuterLayers = listOf(
            MapLayerId.ALL_STOPS,
            MapLayerId.JEEPNEY_ROUTES,
            MapLayerId.MUNICIPALITY_BOUNDARIES,
            MapLayerId.BARANGAY_INFO,
            MapLayerId.PORTS_TERMINALS,
            MapLayerId.LIVE_SHARED_LOCATIONS,
            MapLayerId.ACTIVE_JOURNEY,
            MapLayerId.SAVED_PLACES
        )

        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            commuterLayers.forEach { layer ->
                val enabled = MapLayerManager.isEnabled(layerVisibility, layer)
                val icon = layerIconFor(layer)
                val statusBadge = when (layer) {
                    MapLayerId.ALL_STOPS -> "$stopsCount verified"
                    MapLayerId.JEEPNEY_ROUTES -> "${routes.size} routes"
                    MapLayerId.MUNICIPALITY_BOUNDARIES -> when {
                        isLoadingBoundaries -> "Loading OSM..."
                        loadedBoundaryCount > 0 -> "$loadedBoundaryCount/6 OSM polygons"
                        else -> "6 centers · OSM borders load online"
                    }
                    MapLayerId.BARANGAY_INFO -> "218 PSGC · labels only"
                    MapLayerId.PORTS_TERMINALS -> "$verifiedHubsCount hubs"
                    MapLayerId.LIVE_SHARED_LOCATIONS -> if (liveBeaconsCount > 0) "$liveBeaconsCount active" else "0 shared beacons"
                    MapLayerId.ACTIVE_JOURNEY -> if (hasActiveJourney) "Active" else "No active trip"
                    MapLayerId.SAVED_PLACES -> "$savedPlacesCount saved"
                    else -> ""
                }
                val testTag = when (layer) {
                    MapLayerId.ALL_STOPS -> "layer_toggle_stops"
                    MapLayerId.JEEPNEY_ROUTES -> "layer_toggle_routes"
                    else -> "layer_toggle_${layer.key}"
                }

                LayerToggleRow(
                    icon = icon,
                    title = if (isFil) layer.titleFil else layer.titleEn,
                    description = if (isFil) layer.descriptionFil else layer.descriptionEn,
                    badge = statusBadge,
                    checked = enabled,
                    tag = testTag,
                    onCheckedChange = { onToggleLayer(layer, it) }
                )

                // Quick Municipality Zoom chips when Municipality Boundaries is ON
                if (layer == MapLayerId.MUNICIPALITY_BOUNDARIES && enabled) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 36.dp, bottom = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        municipalityBoundaries.take(3).forEach { m ->
                            Surface(
                                onClick = { onZoomToMunicipality(m) },
                                shape = RoundedCornerShape(999.dp),
                                color = parseHexColor(m.accentHex).copy(alpha = 0.14f),
                                border = BorderStroke(1.dp, parseHexColor(m.accentHex).copy(alpha = 0.4f))
                            ) {
                                Text(
                                    text = m.name,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = parseHexColor(m.accentHex),
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 36.dp, bottom = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        municipalityBoundaries.drop(3).forEach { m ->
                            Surface(
                                onClick = { onZoomToMunicipality(m) },
                                shape = RoundedCornerShape(999.dp),
                                color = parseHexColor(m.accentHex).copy(alpha = 0.14f),
                                border = BorderStroke(1.dp, parseHexColor(m.accentHex).copy(alpha = 0.4f))
                            ) {
                                Text(
                                    text = m.name,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = parseHexColor(m.accentHex),
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                }

                // Inline 218 PSGC Barangay Search & Zoom when Barangay Information is ON
                if (layer == MapLayerId.BARANGAY_INFO && enabled) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                        border = BorderStroke(1.dp, extra.line),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 36.dp, bottom = 8.dp)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MaterialTheme.colorScheme.surface)
                                    .padding(horizontal = 8.dp, vertical = 6.dp)
                            ) {
                                Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Box(modifier = Modifier.weight(1f)) {
                                    if (brgyQuery.isEmpty()) {
                                        Text(
                                            text = if (isFil) "Hanapin ang 218 barangay..." else "Search 218 Marinduque barangays...",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    BasicTextField(
                                        value = brgyQuery,
                                        onValueChange = { brgyQuery = it },
                                        singleLine = true,
                                        textStyle = MaterialTheme.typography.bodySmall.copy(color = MaterialTheme.colorScheme.onSurface),
                                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("layer_barangay_search_input")
                                    )
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            LazyColumn(
                                modifier = Modifier.heightIn(max = 140.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                items(filteredBarangays, key = { it.id }) { brgy ->
                                    val hasExactStop = stops.any {
                                        it.barangay.contains(brgy.name, ignoreCase = true) ||
                                            it.name.contains(brgy.name, ignoreCase = true)
                                    }
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(8.dp))
                                            .clickable { onZoomToBarangay(brgy) }
                                            .padding(horizontal = 8.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = brgy.name,
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                            Text(
                                                text = "${brgy.municipality} · ${if (hasExactStop) "Mapped stop" else "Town center"}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                        Text(
                                            text = if (isFil) "Tingnan" else "Zoom",
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                            }
                            Text(
                                text = if (isFil) {
                                    "Paalala: Hindi gumagawa ng pekeng boundary polygon para sa barangay."
                                } else {
                                    "Note: Official barangay boundary polygons are not fabricated; zooms to verified stop or town center."
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                    }
                }
                // Compact Live GPS marker legend when Live GPS Locations is ON
                if (layer == MapLayerId.LIVE_SHARED_LOCATIONS && enabled) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                        border = BorderStroke(1.dp, extra.line),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 36.dp, bottom = 6.dp)
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp)
                        ) {
                            Text(
                                text = if (isFil) "Gabay sa Live GPS Marker:" else "Live GPS Marker Legend:",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = "• Teal/Blue/Amber = Active · Amber Ring = Paused · Dashed Gray = Stale (>30s)\n• Soft ring = GPS accuracy radius · Cone = Heading (when reported by device)",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        HorizontalDivider(color = extra.line)
        Spacer(Modifier.height(12.dp))

        // Group 2: Marinduque Places & Establishments (10 Categories)
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "MGA LUGAR AT ESTABLISYIMENTO (10 KATEGORYA)" else "MARINDUQUE PLACES & ESTABLISHMENTS",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = if (isFil) {
                        "${places.size} lugar na-load · Real OSM & beripikadong datos lang"
                    } else {
                        "${places.size} public places loaded · Verified & OpenStreetMap only"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (isLoadingPlaces) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedButton(
                onClick = onOpenPlacesDirectory,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
                    .testTag("open_places_directory_button")
            ) {
                Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(5.dp))
                Text(if (isFil) "Direktoryo" else "Places Directory", maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            OutlinedButton(
                onClick = onLoadPlacesHere,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
                    .testTag("load_osm_places_here_button")
            ) {
                Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(5.dp))
                Text(if (isFil) "I-load sa Mapa" else "Load Area OSM", maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Spacer(Modifier.height(8.dp))

        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            MapLayerId.placeCategoryLayers.forEach { layer ->
                val enabled = MapLayerManager.isEnabled(layerVisibility, layer)
                val catCount = places.count { it.category == layer.linkedPlaceCategory }
                val badge = when {
                    isLoadingPlaces && enabled -> "Loading..."
                    catCount > 0 -> "$catCount mapped"
                    else -> "Load OSM"
                }
                LayerToggleRow(
                    icon = layerIconFor(layer),
                    title = if (isFil) layer.titleFil else layer.titleEn,
                    description = if (isFil) layer.descriptionFil else layer.descriptionEn,
                    badge = badge,
                    checked = enabled,
                    tag = "layer_toggle_${layer.key}",
                    onCheckedChange = { onToggleLayer(layer, it) }
                )
            }
        }

        Spacer(Modifier.height(14.dp))
        HorizontalDivider(color = extra.line)
        Spacer(Modifier.height(12.dp))

        // Group 3: Buildings & Marinduque Geography Layers
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "MGA GUSALI AT HEOGRAPIYA NG ISLA" else "BUILDINGS & ISLAND GEOGRAPHY",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = if (isFil) {
                        "Proteksyon sa privacy: walang pribadong pangalan ng may-ari ng bahay"
                    } else {
                        "Privacy enforced: residential footprints are strictly anonymous"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (isLoadingEnvironment) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
            }
        }
        Spacer(Modifier.height(8.dp))

        val geoLayers = listOf(
            MapLayerId.ROADS_STREETS,
            MapLayerId.RESIDENTIAL_BUILDINGS,
            MapLayerId.COMMERCIAL_BUILDINGS,
            MapLayerId.BARANGAY_BOUNDARIES,
            MapLayerId.RIVERS_WATERWAYS,
            MapLayerId.COASTLINES_BEACHES,
            MapLayerId.PARKS_NATURAL
        )
        val resCount = buildings.count { it.category == BuildingCategory.HOUSE }
        val commCount = buildings.count { it.category != BuildingCategory.HOUSE }

        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            geoLayers.forEach { layer ->
                val enabled = MapLayerManager.isEnabled(layerVisibility, layer)
                val badge = when (layer) {
                    MapLayerId.RESIDENTIAL_BUILDINGS -> if (resCount > 0) "$resCount anonymous" else "Zoom >=14.5 · OSM"
                    MapLayerId.COMMERCIAL_BUILDINGS -> if (commCount > 0) "$commCount mapped" else "Zoom >=14.5 · OSM"
                    else -> {
                        val envType = layer.linkedEnvFeature
                        val cnt = if (envType != null) environmentFeatures.count { it.type == envType } else 0
                        when {
                            isLoadingEnvironment && enabled -> "Loading OSM..."
                            cnt > 0 -> "$cnt OSM features"
                            else -> "Loads OSM online"
                        }
                    }
                }
                LayerToggleRow(
                    icon = layerIconFor(layer),
                    title = if (isFil) layer.titleFil else layer.titleEn,
                    description = if (isFil) layer.descriptionFil else layer.descriptionEn,
                    badge = badge,
                    checked = enabled,
                    tag = "layer_toggle_${layer.key}",
                    onCheckedChange = { onToggleLayer(layer, it) }
                )
            }
        }

        Spacer(Modifier.height(12.dp))
        HorizontalDivider(color = extra.line)
        Spacer(Modifier.height(10.dp))

        // Expandable Map Legend
        Surface(
            onClick = { showLegend = !showLegend },
            shape = RoundedCornerShape(12.dp),
            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier
                .fillMaxWidth()
                .testTag("layer_legend_toggle")
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Default.Info, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                        Text(
                            text = if (isFil) "Gabay sa Kulay at Icon ng Mapa (Legend)" else "Map Legend (Routes, Places & Geography)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Text(
                        text = if (showLegend) "Hide" else "Show",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Bold
                    )
                }
                AnimatedVisibility(visible = showLegend) {
                    Column(
                        modifier = Modifier.padding(top = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        LegendSwatchRow(Color(0xFF1D4ED8), if (isFil) "Pantalan / Seaport (P)" else "Seaport / Ferry Port (P)")
                        LegendSwatchRow(Color(0xFFB3122C), if (isFil) "Jeepney Terminal (J) / Cluster" else "Jeepney Terminal (J) & Clusters")
                        LegendSwatchRow(Color(0xFFD97706), if (isFil) "Tricycle TODA Hub (T)" else "Tricycle TODA Hub (T)")
                        LegendSwatchRow(Color(0xFFC9962E), if (isFil) "Sakayan sa Barangay" else "Barangay Stop")
                        LegendSwatchRow(Color(0xFFD9480F), if (isFil) "Kainan (F) / Pamilihan (S)" else "Food (F) & Shopping (S)")
                        LegendSwatchRow(Color(0xFFDC2626), if (isFil) "Ospital (+) / Paaralan (E)" else "Health (+) & Schools (E)")
                        LegendSwatchRow(Color(0xFF1E40AF), if (isFil) "Gobyerno (G) / Bangko (₱)" else "Government (G) & Banks (₱)")
                        LegendSwatchRow(Color(0xFF0F766E), if (isFil) "Turismo (★) / Hotel (H)" else "Tourism (★) & Hotels (H)")
                        LegendSwatchRow(Color(0xFF8B6F4E), if (isFil) "Anonymous Residential Footprints" else "Anonymous Residential Footprints")
                        LegendSwatchRow(Color(0xFFC84A42), if (isFil) "Commercial / Public Footprints" else "Commercial & Civic Footprints")
                        LegendSwatchRow(Color(0xFF2563EB), if (isFil) "Ilog at Baybayin (OSM)" else "Rivers, Waterways & Coastlines")
                        LegendSwatchRow(Color(0xFF15803D), if (isFil) "Parke, Gubat at Naka-save na Bahay" else "Parks, Forests & Saved Home")
                        LegendSwatchRow(Color(0xFF0D9488), if (isFil) "Live GPS Beacon / Recorded Trail" else "Authorized Live Beacon / GPS Trail")
                        if (routes.isNotEmpty()) {
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = if (isFil) "Mga Ruta ng Jeepney:" else "Verified Jeepney Routes:",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold
                            )
                            routes.take(6).forEach { r ->
                                LegendSwatchRow(parseHexColor(r.color), "${r.code} · ${r.name}")
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        // Quick Actions: Clear Optional Layers + Restore Default Map Settings
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedButton(
                onClick = onClearOptionalLayers,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
                    .testTag("clear_optional_layers_button")
            ) {
                Icon(Icons.Default.LayersClear, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(5.dp))
                Text(
                    text = if (isFil) "Alisin Optional" else "Clear Optional",
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            OutlinedButton(
                onClick = onRestoreDefaults,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
                    .testTag("restore_default_map_button")
            ) {
                Icon(Icons.Default.RestartAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(5.dp))
                Text(
                    text = if (isFil) "Ibalik Default" else "Restore Defaults",
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}

@Composable
private fun LayerToggleRow(
    icon: ImageVector,
    title: String,
    description: String,
    badge: String,
    checked: Boolean,
    tag: String,
    onCheckedChange: (Boolean) -> Unit
) {
    val extra = LocalMoryonColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (checked) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (checked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp)
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (checked) extra.leafSoft else MaterialTheme.colorScheme.surfaceVariant
                ) {
                    Text(
                        text = badge,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (checked) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                    )
                }
            }
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            modifier = Modifier.testTag(tag)
        )
    }
}

@Composable
private fun LegendSwatchRow(color: Color, label: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Box(
            modifier = Modifier
                .size(12.dp)
                .clip(CircleShape)
                .background(color)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

private fun layerIconFor(layer: MapLayerId): ImageVector = when (layer) {
    MapLayerId.ALL_STOPS -> Icons.Default.Place
    MapLayerId.JEEPNEY_ROUTES -> Icons.Default.Route
    MapLayerId.MUNICIPALITY_BOUNDARIES -> Icons.Default.Public
    MapLayerId.BARANGAY_BOUNDARIES -> Icons.Default.Public
    MapLayerId.BARANGAY_INFO -> Icons.Default.LocationCity
    MapLayerId.PORTS_TERMINALS -> Icons.Default.DirectionsBoat
    MapLayerId.LIVE_SHARED_LOCATIONS -> Icons.Default.GpsFixed
    MapLayerId.ACTIVE_JOURNEY -> Icons.Default.Navigation
    MapLayerId.SAVED_PLACES -> Icons.Default.Bookmark
    MapLayerId.ROADS_STREETS -> Icons.AutoMirrored.Filled.AltRoute
    MapLayerId.RESIDENTIAL_BUILDINGS -> Icons.Default.Home
    MapLayerId.COMMERCIAL_BUILDINGS -> Icons.Default.Business
    MapLayerId.RIVERS_WATERWAYS -> Icons.Default.Water
    MapLayerId.COASTLINES_BEACHES -> Icons.Default.Waves
    MapLayerId.PARKS_NATURAL -> Icons.Default.Park
    MapLayerId.PLACES_FOOD -> Icons.Default.Restaurant
    MapLayerId.PLACES_SHOPPING -> Icons.Default.ShoppingBag
    MapLayerId.PLACES_GOVERNMENT -> Icons.Default.AccountBalance
    MapLayerId.PLACES_HEALTH -> Icons.Default.LocalHospital
    MapLayerId.PLACES_EDUCATION -> Icons.Default.School
    MapLayerId.PLACES_TRANSPORT -> Icons.Default.DirectionsBus
    MapLayerId.PLACES_TOURISM -> Icons.Default.Landscape
    MapLayerId.PLACES_HOTELS -> Icons.Default.Hotel
    MapLayerId.PLACES_BANKS -> Icons.Default.AccountBalanceWallet
    MapLayerId.PLACES_SERVICES -> Icons.Default.Build
}

/**
 * Compact floating map status pill showing loading indicator, error fallback + retry, and attribution.
 */
@Composable
fun MapStyleReliabilityBanner(
    activeStyle: MapBaseStyle,
    tileHealth: MapTileHealth,
    isFil: Boolean,
    onRetry: () -> Unit,
    onFallbackToStreetOrIsland: () -> Unit,
    modifier: Modifier = Modifier
) {
    val extra = LocalMoryonColors.current
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        if (tileHealth.status == MapTileLoadStatus.LOADING) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f),
                border = BorderStroke(1.dp, extra.line),
                shadowElevation = 2.dp
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(12.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = if (isFil) "Nilo-load ang ${activeStyle.titleFil}..." else "Loading ${activeStyle.titleEn}...",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }
        } else if (tileHealth.status == MapTileLoadStatus.ERROR) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.96f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.45f)),
                shadowElevation = 3.dp,
                modifier = Modifier.testTag("map_tile_error_banner")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(Icons.Default.Warning, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                    Text(
                        text = if (isFil) "Hindi ma-load ang tiles" else "${activeStyle.titleEn} unavailable",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onErrorContainer
                    )
                    Surface(
                        onClick = onRetry,
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surface
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(3.dp)
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(12.dp))
                            Text(if (isFil) "Ulit" else "Retry", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                        }
                    }
                    Surface(
                        onClick = onFallbackToStreetOrIsland,
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.primary
                    ) {
                        Text(
                            text = if (activeStyle == MapBaseStyle.SATELLITE) "Street" else "Island",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onPrimary,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                    }
                }
            }
        }

        // Proper Map Attribution Pill
        Surface(
            shape = RoundedCornerShape(8.dp),
            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.86f),
            border = BorderStroke(1.dp, extra.line.copy(alpha = 0.7f))
        ) {
            Text(
                text = activeStyle.attribution,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
            )
        }
    }
}
