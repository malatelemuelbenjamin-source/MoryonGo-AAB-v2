package com.example.ui.routes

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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.domain.FareEngine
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
    onViewRouteOnMap: (String) -> Unit
) {
    val extra = LocalMoryonColors.current
    val isFil = uiState.userState.preferences.language == "fil"
    val fareType = uiState.userState.preferences.fareType
    val savedIds = uiState.userState.savedRouteIds.toSet()

    var query by remember { mutableStateOf("") }
    var filterMode by remember { mutableStateOf("all") } // "all", "observed", "saved"
    var expandedRouteId by remember { mutableStateOf<String?>(null) }

    val filteredRoutes = remember(uiState.routes, query, filterMode, savedIds) {
        val q = query.trim().lowercase()
        uiState.routes.filter { route ->
            val matchesQuery = q.isEmpty() ||
                route.name.lowercase().contains(q) ||
                route.code.lowercase().contains(q) ||
                route.origin.lowercase().contains(q) ||
                route.destination.lowercase().contains(q) ||
                route.notes.lowercase().contains(q)
            val matchesFilter = when (filterMode) {
                "observed" -> route.fareRegular != null
                "saved" -> route.id in savedIds
                else -> true
            }
            matchesQuery && matchesFilter
        }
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
                            text = if (isFil) "Mga Ruta" else "Routes",
                            style = MaterialTheme.typography.headlineMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "${uiState.routes.size} verified Marinduque jeepney lines",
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

                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = {
                        Text(
                            if (isFil) "Hanapin ang bayan, port, o code..." else "Search town, port, or route code...",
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

                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "all" to "All (${uiState.routes.size})",
                        "observed" to "Observed fares",
                        "saved" to "Saved (${savedIds.size})"
                    ).forEach { (key, label) ->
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
                }
            }
        }

        if (filteredRoutes.isEmpty()) {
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
                    RouteListCard(
                        route = route,
                        stops = route.stopIds.mapNotNull { id -> uiState.stops.firstOrNull { it.id == id } },
                        fareType = fareType,
                        fareRules = uiState.fareRules,
                        isSaved = route.id in savedIds,
                        isExpanded = expandedRouteId == route.id,
                        onToggleExpand = {
                            expandedRouteId = if (expandedRouteId == route.id) null else route.id
                        },
                        onToggleSave = { onToggleSaveRoute(route.id) },
                        onViewOnMap = { onViewRouteOnMap(route.id) }
                    )
                }
            }
        }
    }
}

@Composable
private fun RouteListCard(
    route: TransitRoute,
    stops: List<Stop>,
    fareType: String,
    fareRules: List<com.example.data.FareRule>,
    isSaved: Boolean,
    isExpanded: Boolean,
    onToggleExpand: () -> Unit,
    onToggleSave: () -> Unit,
    onViewOnMap: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val accentColor = parseHexColor(route.color)

    val displayFare = if (route.fareRegular != null) {
        val v = if (fareType == "discounted") route.fareRegular * 0.8 else route.fareRegular
        GeoMath.formatPeso(v) to "Observed"
    } else {
        val est = FareEngine.computeFare(route.distanceKm, fareType, route.fareClass, fareRules)
        GeoMath.formatPeso(est) to "Est."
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
                        text = "%.1f km · Jeepney".format(route.distanceKm),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f)
                    )
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = displayFare.first,
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = displayFare.second,
                            style = MaterialTheme.typography.labelSmall,
                            color = extra.leaf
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

                        Text(
                            text = "SERVED TERMINALS & STOPS",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.height(6.dp))
                        stops.forEachIndexed { idx, stop ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(vertical = 3.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .clip(CircleShape)
                                        .background(accentColor)
                                )
                                Spacer(Modifier.width(10.dp))
                                Text(
                                    text = stop.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = if (idx == 0 || idx == stops.lastIndex) FontWeight.Bold else FontWeight.Normal
                                )
                                if (stop.barangay.isNotBlank()) {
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
                        CrimsonGradientButton(
                            text = "View road path on Map",
                            onClick = onViewOnMap,
                            modifier = Modifier.fillMaxWidth().testTag("view_route_map_${route.code}")
                        )
                    }
                }
            }
        }
    }
}
