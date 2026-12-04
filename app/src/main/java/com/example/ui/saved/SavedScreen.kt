package com.example.ui.saved

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.example.data.RecentDestination
import com.example.data.SavedPlace
import com.example.data.SavedTrip
import com.example.data.Stop
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.RouteCodePill
import com.example.ui.theme.LocalMoryonColors

@Composable
fun SavedScreen(
    uiState: MoryonUiState,
    onAddSavedPlace: (String, Stop) -> Unit,
    onPinShortcutOnMap: (String) -> Unit = {},
    onDeletePlace: (String) -> Unit,
    onOpenPlaceOnMap: (SavedPlace) -> Unit,
    onViewRouteOnMap: (String) -> Unit,
    onRemoveSavedRoute: (String) -> Unit,
    onOpenTripOnMap: (SavedTrip) -> Unit,
    onDeleteTrip: (String) -> Unit,
    onRenameRoute: (String, String) -> Unit = { _, _ -> },
    onRenameTrip: (String, String) -> Unit = { _, _ -> },
    onOpenRecentDestination: (RecentDestination) -> Unit = {},
    onDeleteRecentDestination: (String) -> Unit = {},
    onClearAllRecentDestinations: () -> Unit = {},
    onToggleRecordRecents: (Boolean) -> Unit = {}
) {
    val extra = LocalMoryonColors.current
    val isFil = uiState.userState.preferences.language == "fil"
    var activeTab by remember { mutableIntStateOf(0) }
    var showAddPlaceDialog by remember { mutableStateOf(false) }
    var renamingRoute by remember { mutableStateOf<Pair<String, String>?>(null) }
    var renamingTrip by remember { mutableStateOf<SavedTrip?>(null) }

    val savedPlaces = uiState.userState.savedPlaces
    val savedRoutes = remember(uiState.routes, uiState.userState.savedRouteIds) {
        val ids = uiState.userState.savedRouteIds.toSet()
        uiState.routes.filter { it.id in ids }
    }
    val savedRouteAliases = uiState.userState.savedRouteAliases
    val savedTrips = uiState.userState.savedTrips
    val recentDestinations = uiState.userState.recentDestinations
    val recordRecents = uiState.userState.preferences.recordRecentDestinations

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text("Saved", style = MaterialTheme.typography.headlineMedium)
                        Text(
                            "Places, routes, and trips you've bookmarked",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (activeTab == 0) {
                        Surface(
                            onClick = { showAddPlaceDialog = true },
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            modifier = Modifier.testTag("add_saved_place_button")
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(
                                    Icons.Default.Add,
                                    contentDescription = "Add place",
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    "Add place",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                }

                TabRow(
                    selectedTabIndex = activeTab,
                    containerColor = MaterialTheme.colorScheme.surface
                ) {
                    Tab(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        text = { Text("Places (${savedPlaces.size})", maxLines = 1) },
                        modifier = Modifier.testTag("saved_tab_places")
                    )
                    Tab(
                        selected = activeTab == 1,
                        onClick = { activeTab = 1 },
                        text = { Text("Routes (${savedRoutes.size})", maxLines = 1) },
                        modifier = Modifier.testTag("saved_tab_routes")
                    )
                    Tab(
                        selected = activeTab == 2,
                        onClick = { activeTab = 2 },
                        text = { Text("Trips (${savedTrips.size})", maxLines = 1) },
                        modifier = Modifier.testTag("saved_tab_trips")
                    )
                    Tab(
                        selected = activeTab == 3,
                        onClick = { activeTab = 3 },
                        text = { Text("Recent (${recentDestinations.size})", maxLines = 1) },
                        modifier = Modifier.testTag("saved_tab_recent")
                    )
                }
            }
        }

        when (activeTab) {
            0 -> {
                val homePlace = savedPlaces.firstOrNull { it.label.equals("Home", ignoreCase = true) }
                val workPlace = savedPlaces.firstOrNull { it.label.equals("Work", ignoreCase = true) }
                LazyColumn(
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    item(key = "home_work_shortcuts") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                text = if (isFil) "MGA SHORTCUT SA MAPA" else "PINNED SHORTCUTS",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                MoryonCard(
                                    onClick = {
                                        if (homePlace != null) onOpenPlaceOnMap(homePlace)
                                        else onPinShortcutOnMap("Home")
                                    },
                                    modifier = Modifier.weight(1f).testTag("saved_shortcut_home")
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Icon(Icons.Default.Home, contentDescription = null, tint = extra.leaf, modifier = Modifier.size(20.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(if (isFil) "Bahay" else "Home", style = MaterialTheme.typography.titleSmall)
                                            Text(
                                                text = homePlace?.name ?: (if (isFil) "I-pin sa mapa" else "Pin on map"),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (homePlace != null) extra.leaf else MaterialTheme.colorScheme.primary,
                                                maxLines = 1
                                            )
                                        }
                                    }
                                }
                                MoryonCard(
                                    onClick = {
                                        if (workPlace != null) onOpenPlaceOnMap(workPlace)
                                        else onPinShortcutOnMap("Work")
                                    },
                                    modifier = Modifier.weight(1f).testTag("saved_shortcut_work")
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Icon(Icons.Default.Work, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(if (isFil) "Trabaho" else "Work", style = MaterialTheme.typography.titleSmall)
                                            Text(
                                                text = workPlace?.name ?: (if (isFil) "I-pin sa mapa" else "Pin on map"),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (workPlace != null) extra.leaf else MaterialTheme.colorScheme.primary,
                                                maxLines = 1
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (savedPlaces.isEmpty()) {
                        item(key = "empty_places_tip") {
                            EmptySavedBox(
                                icon = Icons.Default.Place,
                                title = "No saved places yet",
                                subtitle = "Pin Home or Work on the map above, or tap Add place for one-tap trip planning."
                            )
                        }
                    } else {
                        items(savedPlaces, key = { it.id }) { place ->
                            MoryonCard(
                                onClick = { onOpenPlaceOnMap(place) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = MaterialTheme.colorScheme.primaryContainer,
                                        modifier = Modifier.size(42.dp)
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                Icons.Default.Place,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.primary
                                            )
                                        }
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(place.label, style = MaterialTheme.typography.titleMedium)
                                        Text(
                                            place.name.ifBlank { "%.4f, %.4f".format(place.lat, place.lng) },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(onClick = { onDeletePlace(place.id) }) {
                                        Icon(
                                            Icons.Default.DeleteOutline,
                                            contentDescription = "Remove place",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            1 -> {
                if (savedRoutes.isEmpty()) {
                    EmptySavedBox(
                        icon = Icons.Default.Route,
                        title = "No saved routes yet",
                        subtitle = "Bookmark frequently ridden jeepney lines from the Routes tab."
                    )
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(savedRoutes, key = { it.id }) { route ->
                            val alias = savedRouteAliases[route.id].orEmpty()
                            MoryonCard(
                                onClick = { onViewRouteOnMap(route.id) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    RouteCodePill(code = route.code, hexColor = route.color)
                                    Spacer(Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = alias.ifBlank { route.name },
                                            style = MaterialTheme.typography.titleMedium
                                        )
                                        Text(
                                            text = if (alias.isNotBlank()) {
                                                "${route.name} · %.1f km".format(route.distanceKm)
                                            } else {
                                                "%.1f km · Tap to view on map".format(route.distanceKm)
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(
                                        onClick = { renamingRoute = route.id to alias.ifBlank { route.name } },
                                        modifier = Modifier.testTag("rename_route_${route.id}")
                                    ) {
                                        Icon(
                                            Icons.Default.Edit,
                                            contentDescription = "Rename saved route",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(onClick = { onRemoveSavedRoute(route.id) }) {
                                        Icon(
                                            Icons.Default.Bookmark,
                                            contentDescription = "Unsave route",
                                            tint = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            2 -> {
                if (savedTrips.isEmpty()) {
                    EmptySavedBox(
                        icon = Icons.Default.DirectionsBus,
                        title = "No saved trips yet",
                        subtitle = "Plan a trip on the Map tab and tap the bookmark icon to keep it handy."
                    )
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(savedTrips, key = { it.id }) { trip ->
                            MoryonCard(
                                onClick = { onOpenTripOnMap(trip) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(trip.title, style = MaterialTheme.typography.titleMedium)
                                        Text(
                                            "${GeoMath.formatMinutes(trip.totalMinutes)} · ${GeoMath.formatSavedTripFare(trip.observedFare, trip.hasUnverifiedFare)} · ${if (trip.transfers == 0) "Direct" else "${trip.transfers} transfer"}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (!trip.hasUnverifiedFare && trip.observedFare != null) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(
                                        onClick = { renamingTrip = trip },
                                        modifier = Modifier.testTag("rename_trip_${trip.id}")
                                    ) {
                                        Icon(
                                            Icons.Default.Edit,
                                            contentDescription = "Rename saved trip",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(onClick = { onDeleteTrip(trip.id) }) {
                                        Icon(
                                            Icons.Default.DeleteOutline,
                                            contentDescription = "Delete saved trip",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            else -> {
                LazyColumn(
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    item(key = "recent_privacy_controls") {
                        MoryonCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = if (isFil) "I-save ang mga kamakailang destinasyon" else "Record recent destinations",
                                            style = MaterialTheme.typography.titleSmall
                                        )
                                        Text(
                                            text = if (isFil) {
                                                "Private sa account mo. Mga pinlanong destinasyon lang (hindi passive GPS)."
                                            } else {
                                                "Private to your account. Logs planned destinations only — never passive GPS."
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    Switch(
                                        checked = recordRecents,
                                        onCheckedChange = onToggleRecordRecents,
                                        modifier = Modifier.testTag("saved_record_recents_switch")
                                    )
                                }
                                if (recentDestinations.isNotEmpty()) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.End
                                    ) {
                                        TextButton(
                                            onClick = onClearAllRecentDestinations,
                                            modifier = Modifier.testTag("clear_all_recents_button")
                                        ) {
                                            Text(if (isFil) "Burahin lahat ng history" else "Clear all history")
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (recentDestinations.isEmpty()) {
                        item(key = "empty_recents") {
                            EmptySavedBox(
                                icon = Icons.Default.History,
                                title = if (isFil) "Walang kamakailang destinasyon" else "No recent destinations",
                                subtitle = if (recordRecents) {
                                    if (isFil) "Lilitaw dito ang mga destinasyong pinlano mo sa Mapa para sa mabilisang biyahe."
                                    else "Destinations you plan on the Map appear here for one-tap repeat planning."
                                } else {
                                    if (isFil) "Naka-pause ang pag-record ng recent destinations."
                                    else "Recent destination history is currently paused."
                                }
                            )
                        }
                    } else {
                        items(recentDestinations, key = { it.id }) { dest ->
                            MoryonCard(
                                onClick = { onOpenRecentDestination(dest) },
                                modifier = Modifier.fillMaxWidth().testTag("recent_dest_${dest.id}")
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = MaterialTheme.colorScheme.surfaceVariant,
                                        modifier = Modifier.size(40.dp)
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                Icons.Default.History,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.primary
                                            )
                                        }
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(dest.name, style = MaterialTheme.typography.titleMedium)
                                        Text(
                                            text = buildString {
                                                if (dest.barangay.isNotBlank()) append("${dest.barangay} · ")
                                                append(if (isFil) "Pindutin para magplano ulit" else "Tap to plan again")
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(
                                        onClick = { onDeleteRecentDestination(dest.id) },
                                        modifier = Modifier.testTag("delete_recent_${dest.id}")
                                    ) {
                                        Icon(
                                            Icons.Default.DeleteOutline,
                                            contentDescription = "Remove recent destination",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddPlaceDialog) {
        AddPlaceDialog(
            stops = uiState.stops,
            onDismiss = { showAddPlaceDialog = false },
            onSave = { label, stop ->
                showAddPlaceDialog = false
                onAddSavedPlace(label, stop)
            }
        )
    }

    renamingRoute?.let { (routeId, currentLabel) ->
        RenameItemDialog(
            title = if (isFil) "Palitan ang pangalan ng ruta" else "Rename saved route",
            initialValue = currentLabel,
            placeholder = "e.g. Morning Boac–Mogpog Jeep",
            onDismiss = { renamingRoute = null },
            onSave = { newLabel ->
                renamingRoute = null
                onRenameRoute(routeId, newLabel)
            }
        )
    }

    renamingTrip?.let { trip ->
        RenameItemDialog(
            title = if (isFil) "Palitan ang pangalan ng biyahe" else "Rename saved trip",
            initialValue = trip.title,
            placeholder = "e.g. Daily Commute to Capitol",
            onDismiss = { renamingTrip = null },
            onSave = { newTitle ->
                renamingTrip = null
                onRenameTrip(trip.id, newTitle)
            }
        )
    }
}

@Composable
private fun RenameItemDialog(
    title: String,
    initialValue: String,
    placeholder: String,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit
) {
    var text by remember(initialValue) { mutableStateOf(initialValue) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title, style = MaterialTheme.typography.titleLarge) },
        text = {
            OutlinedTextField(
                value = text,
                onValueChange = { if (it.length <= 120) text = it },
                label = { Text(placeholder) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("rename_item_input")
            )
        },
        confirmButton = {
            CrimsonGradientButton(
                text = "Save",
                enabled = text.trim().isNotEmpty(),
                onClick = { onSave(text.trim()) },
                modifier = Modifier.width(100.dp).testTag("rename_item_confirm")
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun EmptySavedBox(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(32.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(44.dp)
            )
            Spacer(Modifier.height(10.dp))
            Text(title, style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(4.dp))
            Text(
                subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun AddPlaceDialog(
    stops: List<Stop>,
    onDismiss: () -> Unit,
    onSave: (String, Stop) -> Unit
) {
    var label by remember { mutableStateOf("") }
    var selectedStop by remember { mutableStateOf(stops.firstOrNull()) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Save a Marinduque place", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = label,
                    onValueChange = { label = it },
                    label = { Text("Label (e.g. Home, School, Port)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Text("Select town or landmark", style = MaterialTheme.typography.labelMedium)
                LazyColumn(
                    modifier = Modifier.heightIn(max = 220.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(stops, key = { it.id }) { stop ->
                        val active = selectedStop?.id == stop.id
                        Surface(
                            onClick = { selectedStop = stop },
                            shape = RoundedCornerShape(10.dp),
                            color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
                        ) {
                            Text(
                                text = "${stop.name} (${stop.barangay})",
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.fillMaxWidth().padding(10.dp)
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            CrimsonGradientButton(
                text = "Save",
                enabled = selectedStop != null,
                onClick = {
                    val stop = selectedStop ?: return@CrimsonGradientButton
                    onSave(label.ifBlank { stop.name }, stop)
                },
                modifier = Modifier.width(100.dp)
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
