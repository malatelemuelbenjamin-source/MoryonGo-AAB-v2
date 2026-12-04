package com.example.ui.routes

import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TransportMode
import com.example.data.TransportTerminalRecord
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.RouteCodePill
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors

@Composable
fun RoutesScreen(
    uiState: MoryonUiState,
    onToggleSaveRoute: (String) -> Unit,
    onViewRouteOnMap: (String) -> Unit,
    onShowTerminalOnMap: (TransportTerminalRecord) -> Unit = {},
    onDirectionsToTerminal: (TransportTerminalRecord) -> Unit = {}
) {
    val extra = LocalMoryonColors.current
    val isFil = uiState.userState.preferences.language == "fil"
    val fareType = uiState.userState.preferences.fareType
    val savedIds = uiState.userState.savedRouteIds.toSet()

    var activeDirectoryTab by remember { mutableStateOf("routes") } // "routes" | "terminals"
    var query by remember { mutableStateOf("") }
    var filterMode by remember { mutableStateOf("all") } // "all", "near_you", "observed", "saved"
    var transportModeFilter by remember { mutableStateOf("all") } // "all", "jeepney", "tricycle", "ferry"
    var sortMode by remember { mutableStateOf("nearest") } // "nearest", "name"
    var expandedRouteId by remember { mutableStateOf<String?>(null) }
    var detailModalRoute by remember { mutableStateOf<TransitRoute?>(null) }

    val routeProximity = remember(uiState.routes, uiState.stops, uiState.userLocation) {
        val stopById = uiState.stops.associateBy { it.id }
        uiState.routes.associate { route ->
            val routeStops = route.stopIds.mapNotNull { stopById[it] }
            val nearest = routeStops.minByOrNull { s ->
                GeoMath.roadApproxKm(uiState.userLocation.lat, uiState.userLocation.lng, s.lat, s.lng)
            }
            val distKm = nearest?.let {
                GeoMath.roadApproxKm(uiState.userLocation.lat, uiState.userLocation.lng, it.lat, it.lng)
            } ?: Double.MAX_VALUE
            route.id to (nearest to distKm)
        }
    }

    val filteredRoutes = remember(uiState.routes, query, filterMode, transportModeFilter, sortMode, savedIds, routeProximity) {
        val q = query.trim().lowercase()
        val base = uiState.routes.filter { route ->
            val matchesQuery = q.isEmpty() ||
                route.name.lowercase().contains(q) ||
                route.code.lowercase().contains(q) ||
                route.origin.lowercase().contains(q) ||
                route.destination.lowercase().contains(q) ||
                route.notes.lowercase().contains(q)
            val distKm = routeProximity[route.id]?.second ?: Double.MAX_VALUE
            val matchesFilter = when (filterMode) {
                "near_you" -> distKm <= 6.0
                "observed" -> route.fareRegular != null
                "saved" -> route.id in savedIds
                else -> true
            }
            val matchesTransport = transportModeFilter == "all" || route.mode.equals(transportModeFilter, ignoreCase = true)
            matchesQuery && matchesFilter && matchesTransport
        }
        if (sortMode == "name") base.sortedBy { it.name }
        else base.sortedBy { routeProximity[it.id]?.second ?: Double.MAX_VALUE }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Header
        Surface(
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text(
                            text = if (isFil) "Mga Ruta at Terminal" else "Routes & Terminals",
                            style = MaterialTheme.typography.headlineMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "${uiState.routes.size} Jeepney, Tricycle & Ferry routes · ${uiState.transportTerminals.size} terminals & ports",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = extra.leafSoft,
                        border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.35f))
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = extra.leaf,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = "Verified",
                                style = MaterialTheme.typography.labelSmall,
                                color = extra.leaf
                            )
                        }
                    }
                }

                Spacer(Modifier.height(10.dp))

                // Phase 4: Routes vs Terminals & Ports segmented toggle
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = activeDirectoryTab == "routes",
                        onClick = { activeDirectoryTab = "routes" },
                        label = { Text(if (isFil) "Mga Ruta (${uiState.routes.size})" else "Routes (${uiState.routes.size})") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                        ),
                        modifier = Modifier.weight(1f).testTag("routes_tab_routes")
                    )
                    FilterChip(
                        selected = activeDirectoryTab == "terminals",
                        onClick = { activeDirectoryTab = "terminals" },
                        label = { Text(if (isFil) "Terminal at Port (${uiState.transportTerminals.size})" else "Terminals & Ports (${uiState.transportTerminals.size})") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                        ),
                        modifier = Modifier.weight(1f).testTag("routes_tab_terminals")
                    )
                }

                Spacer(Modifier.height(8.dp))

                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = {
                        Text(
                            if (activeDirectoryTab == "terminals") {
                                if (isFil) "Hanapin ang terminal, TODA, o pantalan..." else "Search terminal, TODA, or ferry port..."
                            } else {
                                if (isFil) "Hanapin ang bayan, port, o code..." else "Search town, port, or route code..."
                            },
                            style = MaterialTheme.typography.bodyMedium
                        )
                    },
                    leadingIcon = {
                        Icon(Icons.Default.Search, contentDescription = null)
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("routes_search_input")
                )

                if (activeDirectoryTab == "routes") {
                    Spacer(Modifier.height(8.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val modeChips = listOf(
                            "all" to "All Modes",
                            "jeepney" to "Jeepney",
                            "tricycle" to "Tricycle",
                            "ferry" to "Ferry"
                        )
                        items(modeChips, key = { "mode_${it.first}" }) { (k, lbl) ->
                            FilterChip(
                                selected = transportModeFilter == k,
                                onClick = { transportModeFilter = k },
                                label = { Text(lbl, style = MaterialTheme.typography.labelSmall) },
                                modifier = Modifier.testTag("routes_mode_$k")
                            )
                        }
                    }

                    Spacer(Modifier.height(4.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val filters = listOf(
                            "all" to (if (isFil) "Lahat (${uiState.routes.size})" else "All (${uiState.routes.size})"),
                            "near_you" to (if (isFil) "Malapit sa iyo" else "Near you"),
                            "observed" to (if (isFil) "May pamasahe" else "Driver fares"),
                            "saved" to (if (isFil) "Naka-save (${savedIds.size})" else "Saved (${savedIds.size})")
                        )
                        items(filters, key = { it.first }) { (key, label) ->
                            FilterChip(
                                selected = filterMode == key,
                                onClick = { filterMode = key },
                                label = { Text(label, style = MaterialTheme.typography.labelMedium) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = MaterialTheme.colorScheme.primary,
                                    selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                                ),
                                modifier = Modifier.testTag("routes_filter_$key")
                            )
                        }
                        item(key = "sort_toggle") {
                            FilterChip(
                                selected = sortMode == "nearest",
                                onClick = { sortMode = if (sortMode == "nearest") "name" else "nearest" },
                                label = {
                                    Text(
                                        text = if (sortMode == "nearest") {
                                            if (isFil) "Sort: Pinakamalapit" else "Sort: Nearest"
                                        } else {
                                            "Sort: A–Z"
                                        },
                                        style = MaterialTheme.typography.labelMedium
                                    )
                                },
                                modifier = Modifier.testTag("routes_sort_toggle")
                            )
                        }
                    }
                }
            }
        }

        if (activeDirectoryTab == "terminals") {
            TerminalLocatorSection(
                terminals = uiState.transportTerminals,
                searchQuery = query,
                userLat = uiState.userLocation.lat,
                userLng = uiState.userLocation.lng,
                isFil = isFil,
                onShowTerminalOnMap = onShowTerminalOnMap,
                onDirectionsToTerminal = onDirectionsToTerminal
            )
        } else if (filteredRoutes.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(32.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        imageVector = Icons.Default.Map,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(42.dp)
                    )
                    Spacer(Modifier.height(10.dp))
                    Text("No matching routes", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Try clearing your search or switching filters.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(filteredRoutes, key = { it.id }) { route ->
                    val prox = routeProximity[route.id]
                    RouteListCard(
                        route = route,
                        stops = route.stopIds.mapNotNull { id -> uiState.stops.firstOrNull { it.id == id } },
                        nearestStop = prox?.first,
                        nearestKm = prox?.second,
                        fareType = fareType,
                        isFil = isFil,
                        isSaved = route.id in savedIds,
                        isExpanded = expandedRouteId == route.id,
                        onToggleExpand = {
                            expandedRouteId = if (expandedRouteId == route.id) null else route.id
                        },
                        onToggleSave = { onToggleSaveRoute(route.id) },
                        onOpenDetails = { detailModalRoute = route },
                        onViewOnMap = { onViewRouteOnMap(route.id) }
                    )
                }
            }
        }
    }

    detailModalRoute?.let { route ->
        RouteDetailsModalSheet(
            route = route,
            cloudRecord = uiState.transportRoutes.firstOrNull {
                it.id == route.id || it.routeCode.equals(route.code, ignoreCase = true)
            },
            stops = route.stopIds.mapNotNull { id -> uiState.stops.firstOrNull { it.id == id } },
            fareReports = uiState.fareReports,
            fareType = fareType,
            isFil = isFil,
            onViewOnMap = { onViewRouteOnMap(route.id) },
            onDismiss = { detailModalRoute = null }
        )
    }
}

@Composable
private fun RouteListCard(
    route: TransitRoute,
    stops: List<Stop>,
    nearestStop: Stop?,
    nearestKm: Double?,
    fareType: String,
    isFil: Boolean = false,
    isSaved: Boolean,
    isExpanded: Boolean,
    onToggleExpand: () -> Unit,
    onToggleSave: () -> Unit,
    onOpenDetails: () -> Unit,
    onViewOnMap: () -> Unit
) {
    val context = LocalContext.current
    val extra = LocalMoryonColors.current
    val accentColor = parseHexColor(route.color)
    var isReturnDirection by remember(route.id) { mutableStateOf(false) }
    val orderedStops = remember(stops, isReturnDirection) {
        if (isReturnDirection) stops.reversed() else stops
    }

    val observedAmount = GeoMath.applyObservedFare(route.fareRegular, fareType)
    val displayFare = if (observedAmount != null) {
        GeoMath.formatPeso(observedAmount) to "Observed"
    } else {
        "Ask driver" to "Unfixed"
    }

    MoryonCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("route_card_${route.code}")
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            // Top color bar
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .background(accentColor)
            )
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onToggleExpand() }
                    .padding(14.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    RouteCodePill(code = route.code, hexColor = route.color)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "%.1f km · %s".format(route.distanceKm, TransportMode.fromKey(route.mode).label),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f)
                    )
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = displayFare.first,
                            style = MaterialTheme.typography.titleMedium,
                            color = if (observedAmount != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = displayFare.second,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (observedAmount != null) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(
                        onClick = onToggleSave,
                        modifier = Modifier.size(40.dp).testTag("save_route_${route.code}")
                    ) {
                        Icon(
                            imageVector = if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                            contentDescription = if (isSaved) "Remove saved route" else "Save route",
                            tint = if (isSaved) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = route.name,
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        if (nearestStop != null && nearestKm != null && nearestKm < 100.0) {
                            Text(
                                text = "Nearest boarding: ${nearestStop.name} · %.1f km from you".format(nearestKm),
                                style = MaterialTheme.typography.labelSmall,
                                color = extra.leaf,
                                modifier = Modifier.padding(top = 2.dp)
                            )
                        }
                        if (route.notes.isNotBlank()) {
                            Text(
                                text = route.notes,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 2.dp)
                            )
                        }
                    }
                    Icon(
                        imageVector = if (isExpanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                        contentDescription = if (isExpanded) "Collapse route details" else "Expand route details",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                AnimatedVisibility(visible = isExpanded) {
                    Column(modifier = Modifier.padding(top = 12.dp)) {
                        HorizontalDivider(color = extra.line)
                        Spacer(Modifier.height(10.dp))
                        if (route.fareNote.isNotBlank()) {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = route.fareNote,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                            Spacer(Modifier.height(10.dp))
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = if (isFil) "MGA SAKAYAN AT TERMINAL" else "SERVED TERMINALS & STOPS",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            // DavaoGo-style Going / Back direction toggle
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Surface(
                                    onClick = { isReturnDirection = false },
                                    shape = RoundedCornerShape(999.dp),
                                    color = if (!isReturnDirection) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                                    modifier = Modifier.testTag("route_dir_going_${route.code}")
                                ) {
                                    Text(
                                        text = if (isFil) "Papunta" else "Going",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (!isReturnDirection) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                                    )
                                }
                                Surface(
                                    onClick = { isReturnDirection = true },
                                    shape = RoundedCornerShape(999.dp),
                                    color = if (isReturnDirection) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                                    modifier = Modifier.testTag("route_dir_back_${route.code}")
                                ) {
                                    Text(
                                        text = if (isFil) "Pabalik" else "Back",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isReturnDirection) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                        orderedStops.forEachIndexed { idx, stop ->
                            val isNearest = nearestStop?.id == stop.id
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(vertical = 3.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .clip(CircleShape)
                                        .background(if (isNearest) extra.leaf else accentColor)
                                )
                                Spacer(Modifier.width(10.dp))
                                Text(
                                    text = stop.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = if (idx == 0 || idx == orderedStops.lastIndex || isNearest) FontWeight.Bold else FontWeight.Normal,
                                    color = if (isNearest) extra.leaf else MaterialTheme.colorScheme.onSurface
                                )
                                if (isNearest) {
                                    Spacer(Modifier.width(6.dp))
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = extra.leafSoft
                                    ) {
                                        Text(
                                            text = if (isFil) "Malapit" else "Near you",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = extra.leaf,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                                        )
                                    }
                                } else if (stop.barangay.isNotBlank()) {
                                    Spacer(Modifier.width(6.dp))
                                    Text(
                                        text = "(${stop.barangay})",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }

                        Spacer(Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            CrimsonGradientButton(
                                text = if (isFil) "Sa Mapa" else "View on Map",
                                onClick = onViewOnMap,
                                modifier = Modifier.weight(1f).testTag("view_route_map_${route.code}")
                            )
                            OutlinedButton(
                                onClick = onOpenDetails,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.height(48.dp).testTag("route_details_btn_${route.code}")
                            ) {
                                Icon(Icons.Default.Info, contentDescription = "Route details", modifier = Modifier.size(18.dp))
                            }
                            OutlinedButton(
                                onClick = {
                                    val dirLabel = if (isReturnDirection) "Back" else "Going"
                                    val stopSeq = orderedStops.joinToString(" → ") { it.name }
                                    val shareText = "MoryonGo · ${route.code} ${route.name} ($dirLabel)\n" +
                                        "Distance: %.1f km · Fare: %s\nStops: %s".format(
                                            route.distanceKm,
                                            displayFare.first,
                                            stopSeq
                                        )
                                    val intent = Intent(Intent.ACTION_SEND).apply {
                                        type = "text/plain"
                                        putExtra(Intent.EXTRA_SUBJECT, "${route.code} ${route.name}")
                                        putExtra(Intent.EXTRA_TEXT, shareText)
                                    }
                                    runCatching { context.startActivity(Intent.createChooser(intent, "Share route")) }
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.height(48.dp).testTag("share_route_${route.code}")
                            ) {
                                Icon(Icons.Default.Share, contentDescription = "Share route", modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
