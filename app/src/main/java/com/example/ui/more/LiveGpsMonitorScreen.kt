package com.example.ui.more

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.GpsFixed
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.TwoWheeler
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.DashboardLiveStats
import com.example.data.GpsRecordedTrip
import com.example.data.GpsTrackingStatus
import com.example.data.GpsVehicleBeacon
import com.example.data.TransportMode
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.MoryonSubHeader
import com.example.ui.map.formatMeterDuration
import com.example.ui.theme.LocalMoryonColors
import kotlin.math.roundToInt

private val DashTeal = Color(0xFF0D9488)
private val DashAmber = Color(0xFFD97706)
private val DashRed = Color(0xFFDC2626)
private val DashBlue = Color(0xFF1D4ED8)

@Composable
fun LiveGpsMonitorScreen(
    uiState: MoryonUiState,
    onBack: () -> Unit,
    onFocusVehicleOnMap: (GpsVehicleBeacon) -> Unit,
    onViewTripTrailOnMap: (GpsRecordedTrip) -> Unit,
    onDeleteRecordedTrip: (String) -> Unit,
    onOpenMapLiveMeter: () -> Unit,
    onSaveAdminRoute: (
        existingId: String?,
        routeCode: String,
        routeName: String,
        transportType: String,
        municipality: String,
        originLocation: String,
        destinationLocation: String,
        stopSequenceCsv: String,
        estimatedDistanceKm: Double,
        estimatedDurationMin: Int,
        operatingSchedule: String,
        operatingStatus: String,
        verificationStatus: String,
        sourceDocumentation: String
    ) -> Unit,
    onUpdateAdminRouteStatus: (
        routeId: String,
        routeCode: String,
        verificationStatus: String,
        operatingStatus: String,
        sourceDocumentation: String
    ) -> Unit,
    onSaveAdminTerminal: (
        existingId: String?,
        terminalName: String,
        terminalType: String,
        municipality: String,
        barangay: String,
        lat: Double,
        lng: Double,
        description: String,
        operatingHours: String,
        verificationStatus: String,
        sourceDocumentation: String
    ) -> Unit,
    onDeleteAdminTerminal: (terminalId: String, terminalName: String) -> Unit
) {
    val extra = LocalMoryonColors.current
    val stats = uiState.dashboardStats

    var activeSection by remember { mutableStateOf("vehicles") } // "vehicles", "trips", "admin"
    var searchQuery by remember { mutableStateOf("") }
    var municipalityFilter by remember { mutableStateOf("All") }
    var modeFilter by remember { mutableStateOf("all") } // "all", "jeepney", "tricycle", "ferry"
    var statusFilter by remember { mutableStateOf("all") } // "all", "active", "weak", "paused"
    var selectedVehicle by remember { mutableStateOf<GpsVehicleBeacon?>(null) }

    val filteredVehicles = remember(uiState.liveGpsVehicles, searchQuery, municipalityFilter, modeFilter, statusFilter) {
        val q = searchQuery.trim().lowercase()
        uiState.liveGpsVehicles.filter { v ->
            val st = v.connectionState()
            val matchesQ = q.isEmpty() ||
                v.bodyNumber.lowercase().contains(q) ||
                v.displayName.lowercase().contains(q) ||
                v.routeName.lowercase().contains(q) ||
                v.municipality.lowercase().contains(q)
            val matchesMuni = municipalityFilter == "All" || v.municipality.equals(municipalityFilter, ignoreCase = true)
            val matchesMode = modeFilter == "all" || v.vehicleType.equals(modeFilter, ignoreCase = true)
            val matchesStatus = when (statusFilter) {
                "active" -> st == GpsTrackingStatus.ACTIVE
                "weak" -> st == GpsTrackingStatus.WEAK_SIGNAL || st == GpsTrackingStatus.DISCONNECTED
                "paused" -> st == GpsTrackingStatus.PAUSED
                else -> true
            }
            matchesQ && matchesMuni && matchesMode && matchesStatus
        }
    }

    val filteredTrips = remember(uiState.recordedGpsTrips, searchQuery, municipalityFilter, modeFilter) {
        val q = searchQuery.trim().lowercase()
        uiState.recordedGpsTrips.filter { t ->
            val matchesQ = q.isEmpty() ||
                t.tripCode.lowercase().contains(q) ||
                t.originName.lowercase().contains(q) ||
                t.destinationName.lowercase().contains(q) ||
                t.municipality.lowercase().contains(q)
            val matchesMuni = municipalityFilter == "All" || t.municipality.equals(municipalityFilter, ignoreCase = true)
            val matchesMode = modeFilter == "all" || t.vehicleType.equals(modeFilter, ignoreCase = true)
            matchesQ && matchesMuni && matchesMode
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Live Transport Dashboard",
            subtitle = "Real-time GPS Fleet Monitor · Jeepney, Tricycle & Ferry",
            onBack = onBack
        )

        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val isWideScreen = maxWidth >= 720.dp

            if (isWideScreen) {
                // Desktop / Tablet two-pane monitoring layout
                Row(
                    modifier = Modifier.fillMaxSize().padding(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    LazyColumn(
                        modifier = Modifier.weight(1.3f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        item { DashboardStatsOverviewCard(stats = stats, isCloudSynced = uiState.isCloudSynced) }
                        item {
                            DashboardSectionTabsAndFilters(
                                activeSection = activeSection,
                                onSelectSection = { activeSection = it },
                                isAdmin = uiState.isTransportAdmin,
                                vehicleCount = filteredVehicles.size,
                                tripCount = filteredTrips.size,
                                searchQuery = searchQuery,
                                onSearchChange = { searchQuery = it },
                                municipalityFilter = municipalityFilter,
                                onMunicipalityChange = { municipalityFilter = it },
                                modeFilter = modeFilter,
                                onModeChange = { modeFilter = it },
                                statusFilter = statusFilter,
                                onStatusChange = { statusFilter = it }
                            )
                        }
                        if (activeSection == "vehicles") {
                            if (filteredVehicles.isEmpty()) {
                                item { EmptyLiveVehiclesCard(onOpenMapLiveMeter = onOpenMapLiveMeter) }
                            } else {
                                items(filteredVehicles, key = { it.userId }) { vehicle ->
                                    LiveVehicleMonitorCard(
                                        vehicle = vehicle,
                                        isSelected = selectedVehicle?.userId == vehicle.userId,
                                        onClick = { selectedVehicle = vehicle },
                                        onFocusMap = { onFocusVehicleOnMap(vehicle) }
                                    )
                                }
                            }
                        } else if (activeSection == "trips") {
                            if (uiState.liveMeter.isRunning) {
                                item { ActiveLiveMeterTripBanner(uiState = uiState, onOpenMap = onOpenMapLiveMeter) }
                            }
                            if (filteredTrips.isEmpty()) {
                                item { EmptyTripsCard(onOpenMapLiveMeter = onOpenMapLiveMeter) }
                            } else {
                                items(filteredTrips, key = { it.id }) { trip ->
                                    RecordedGpsTripCard(
                                        trip = trip,
                                        onViewTrail = { onViewTripTrailOnMap(trip) },
                                        onDelete = { onDeleteRecordedTrip(trip.id) }
                                    )
                                }
                            }
                        } else {
                            item {
                                AdminTransportManagerPanel(
                                    uiState = uiState,
                                    onSaveRoute = onSaveAdminRoute,
                                    onUpdateRouteStatus = onUpdateAdminRouteStatus,
                                    onSaveTerminal = onSaveAdminTerminal,
                                    onDeleteTerminal = onDeleteAdminTerminal
                                )
                            }
                        }
                    }

                    // Right Details & Connection Panel on Wide Screens
                    LazyColumn(
                        modifier = Modifier.weight(0.9f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        item {
                            VehicleDetailsInspectorCard(
                                vehicle = selectedVehicle ?: filteredVehicles.firstOrNull(),
                                onFocusMap = { v -> onFocusVehicleOnMap(v) }
                            )
                        }
                        item {
                            GpsSystemHealthCard(uiState = uiState, onOpenMapLiveMeter = onOpenMapLiveMeter)
                        }
                    }
                }
            } else {
                // Compact Mobile layout
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item(key = "stats") {
                        DashboardStatsOverviewCard(stats = stats, isCloudSynced = uiState.isCloudSynced)
                    }
                    item(key = "filters") {
                        DashboardSectionTabsAndFilters(
                            activeSection = activeSection,
                            onSelectSection = { activeSection = it },
                            isAdmin = uiState.isTransportAdmin,
                            vehicleCount = filteredVehicles.size,
                            tripCount = filteredTrips.size,
                            searchQuery = searchQuery,
                            onSearchChange = { searchQuery = it },
                            municipalityFilter = municipalityFilter,
                            onMunicipalityChange = { municipalityFilter = it },
                            modeFilter = modeFilter,
                            onModeChange = { modeFilter = it },
                            statusFilter = statusFilter,
                            onStatusChange = { statusFilter = it }
                        )
                    }

                    when (activeSection) {
                        "vehicles" -> {
                            selectedVehicle?.let { sel ->
                                item(key = "selected_vehicle_detail") {
                                    VehicleDetailsInspectorCard(
                                        vehicle = sel,
                                        onFocusMap = { onFocusVehicleOnMap(sel) }
                                    )
                                }
                            }
                            if (filteredVehicles.isEmpty()) {
                                item(key = "empty_vehicles") {
                                    EmptyLiveVehiclesCard(onOpenMapLiveMeter = onOpenMapLiveMeter)
                                }
                            } else {
                                items(filteredVehicles, key = { it.userId }) { vehicle ->
                                    LiveVehicleMonitorCard(
                                        vehicle = vehicle,
                                        isSelected = selectedVehicle?.userId == vehicle.userId,
                                        onClick = {
                                            selectedVehicle = if (selectedVehicle?.userId == vehicle.userId) null else vehicle
                                        },
                                        onFocusMap = { onFocusVehicleOnMap(vehicle) }
                                    )
                                }
                            }
                            item(key = "health") {
                                GpsSystemHealthCard(uiState = uiState, onOpenMapLiveMeter = onOpenMapLiveMeter)
                            }
                        }

                        "trips" -> {
                            if (uiState.liveMeter.isRunning) {
                                item(key = "active_meter") {
                                    ActiveLiveMeterTripBanner(uiState = uiState, onOpenMap = onOpenMapLiveMeter)
                                }
                            }
                            if (filteredTrips.isEmpty()) {
                                item(key = "empty_trips") {
                                    EmptyTripsCard(onOpenMapLiveMeter = onOpenMapLiveMeter)
                                }
                            } else {
                                items(filteredTrips, key = { it.id }) { trip ->
                                    RecordedGpsTripCard(
                                        trip = trip,
                                        onViewTrail = { onViewTripTrailOnMap(trip) },
                                        onDelete = { onDeleteRecordedTrip(trip.id) }
                                    )
                                }
                            }
                        }

                        "admin" -> {
                            item(key = "admin_panel") {
                                AdminTransportManagerPanel(
                                    uiState = uiState,
                                    onSaveRoute = onSaveAdminRoute,
                                    onUpdateRouteStatus = onUpdateAdminRouteStatus,
                                    onSaveTerminal = onSaveAdminTerminal,
                                    onDeleteTerminal = onDeleteAdminTerminal
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DashboardStatsOverviewCard(
    stats: DashboardLiveStats,
    isCloudSynced: Boolean
) {
    val extra = LocalMoryonColors.current
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(Icons.Default.Sensors, contentDescription = null, tint = DashTeal, modifier = Modifier.size(18.dp))
                    Text("Live Operational Metrics", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (isCloudSynced) extra.leafSoft else MaterialTheme.colorScheme.surfaceVariant
                ) {
                    Text(
                        text = if (isCloudSynced) "Live Cloud Sync" else "Local Cache",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (isCloudSynced) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile("Tracking Now", "${stats.activeVehicles}/${stats.totalTrackingVehicles}", DashTeal, Modifier.weight(1f))
                StatTile("Active Trips", "${stats.activeTripsCount}", MaterialTheme.colorScheme.primary, Modifier.weight(1f))
                StatTile("Completed", "${stats.completedTripsCount}", DashBlue, Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile("Weak / Stale", "${stats.weakOrDisconnectedVehicles}", DashAmber, Modifier.weight(1f))
                StatTile("Verified Routes", "${stats.verifiedRoutesCount}/${stats.totalRoutesCount}", extra.leaf, Modifier.weight(1f))
                StatTile("Terminals/Ports", "${stats.totalTerminalsCount}", MaterialTheme.colorScheme.secondary, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun StatTile(label: String, value: String, accent: Color, modifier: Modifier = Modifier) {
    val extra = LocalMoryonColors.current
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
        border = BorderStroke(1.dp, extra.line),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold, color = accent)
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        }
    }
}

@Composable
private fun DashboardSectionTabsAndFilters(
    activeSection: String,
    onSelectSection: (String) -> Unit,
    isAdmin: Boolean,
    vehicleCount: Int,
    tripCount: Int,
    searchQuery: String,
    onSearchChange: (String) -> Unit,
    municipalityFilter: String,
    onMunicipalityChange: (String) -> Unit,
    modeFilter: String,
    onModeChange: (String) -> Unit,
    statusFilter: String,
    onStatusChange: (String) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val sections = listOf(
                "vehicles" to "Live Vehicles ($vehicleCount)",
                "trips" to "Trips & History ($tripCount)",
                "admin" to if (isAdmin) "Admin Manager" else "Admin (Read-Only)"
            )
            items(sections, key = { it.first }) { (key, label) ->
                FilterChip(
                    selected = activeSection == key,
                    onClick = { onSelectSection(key) },
                    leadingIcon = if (key == "admin") {
                        { Icon(Icons.Default.AdminPanelSettings, contentDescription = null, modifier = Modifier.size(16.dp)) }
                    } else null,
                    label = { Text(label) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = MaterialTheme.colorScheme.primary,
                        selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                        selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimary
                    ),
                    modifier = Modifier.testTag("dashboard_tab_$key")
                )
            }
        }

        if (activeSection != "admin") {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = onSearchChange,
                placeholder = { Text("Search body #, route, origin, or town...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().testTag("dashboard_search")
            )

            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(listOf("all" to "All Modes", "jeepney" to "Jeepney", "tricycle" to "Tricycle", "ferry" to "Ferry")) { (k, lbl) ->
                    FilterChip(
                        selected = modeFilter == k,
                        onClick = { onModeChange(k) },
                        label = { Text(lbl, style = MaterialTheme.typography.labelSmall) },
                        modifier = Modifier.testTag("dashboard_mode_$k")
                    )
                }
            }

            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(listOf("All", "Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz")) { m ->
                    FilterChip(
                        selected = municipalityFilter == m,
                        onClick = { onMunicipalityChange(m) },
                        label = { Text(m, style = MaterialTheme.typography.labelSmall) }
                    )
                }
            }

            if (activeSection == "vehicles") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(listOf("all" to "Any GPS", "active" to "Active", "weak" to "Weak/Stale", "paused" to "Paused")) { (k, lbl) ->
                        FilterChip(
                            selected = statusFilter == k,
                            onClick = { onStatusChange(k) },
                            label = { Text(lbl, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LiveVehicleMonitorCard(
    vehicle: GpsVehicleBeacon,
    isSelected: Boolean,
    onClick: () -> Unit,
    onFocusMap: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val connState = vehicle.connectionState()
    val statusColor = when (connState) {
        GpsTrackingStatus.ACTIVE -> DashTeal
        GpsTrackingStatus.PAUSED, GpsTrackingStatus.WEAK_SIGNAL -> DashAmber
        else -> DashRed
    }
    val mode = TransportMode.fromKey(vehicle.vehicleType)
    val icon = when (mode) {
        TransportMode.JEEPNEY -> Icons.Default.DirectionsBus
        TransportMode.TRICYCLE -> Icons.Default.TwoWheeler
        TransportMode.FERRY -> Icons.Default.DirectionsBoat
    }
    val ageSec = ((System.currentTimeMillis() - vehicle.updatedAtMs).coerceAtLeast(0L)) / 1000L

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(if (isSelected) 2.dp else 1.dp, if (isSelected) MaterialTheme.colorScheme.primary else extra.line),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .testTag("live_vehicle_${vehicle.userId}")
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Surface(
                shape = CircleShape,
                color = statusColor.copy(alpha = 0.14f),
                modifier = Modifier.size(44.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(icon, contentDescription = null, tint = statusColor, modifier = Modifier.size(22.dp))
                }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "${mode.label} #${vehicle.bodyNumber}",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Surface(shape = RoundedCornerShape(999.dp), color = statusColor.copy(alpha = 0.15f)) {
                        Text(
                            text = connState.label,
                            style = MaterialTheme.typography.labelSmall,
                            color = statusColor,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }
                Text(
                    text = "${vehicle.routeName.ifBlank { vehicle.municipality }} · %.0f km/h · ±%.0fm".format(vehicle.speedKmh, vehicle.accuracyM),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "Last fix ${ageSec}s ago · ${vehicle.municipality}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            IconButton(onClick = onFocusMap, modifier = Modifier.testTag("focus_vehicle_${vehicle.userId}")) {
                Icon(Icons.Default.Map, contentDescription = "Show vehicle on map", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun VehicleDetailsInspectorCard(
    vehicle: GpsVehicleBeacon?,
    onFocusMap: (GpsVehicleBeacon) -> Unit
) {
    val extra = LocalMoryonColors.current
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Vehicle Telemetry Inspector", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            if (vehicle == null) {
                Text(
                    text = "Select an active Jeepney, Tricycle, or Ferry beacon to inspect its live coordinates, speed, accuracy, route assignment, and GPS freshness.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                val mode = TransportMode.fromKey(vehicle.vehicleType)
                val conn = vehicle.connectionState()
                Text("${mode.label} #${vehicle.bodyNumber} (${vehicle.displayName})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                HorizontalDivider(color = extra.line)
                DetailPair("Assigned Route", vehicle.routeName.ifBlank { "Unassigned (${vehicle.municipality})" })
                DetailPair("Municipality", vehicle.municipality)
                DetailPair("Active Trip ID", vehicle.tripId.ifBlank { "None" })
                DetailPair("GPS Status", conn.label)
                DetailPair("Coordinates", "%.5f, %.5f".format(vehicle.lat, vehicle.lng))
                DetailPair("Speed & Heading", "%.1f km/h · %.0f°".format(vehicle.speedKmh, vehicle.heading))
                DetailPair("GPS Accuracy", "±${vehicle.accuracyM.roundToInt()} meters")
                Spacer(Modifier.height(4.dp))
                CrimsonGradientButton(
                    text = "Locate on Live Map",
                    onClick = { onFocusMap(vehicle) },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}

@Composable
private fun DetailPair(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun GpsSystemHealthCard(
    uiState: MoryonUiState,
    onOpenMapLiveMeter: () -> Unit
) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Default.GpsFixed, contentDescription = null, tint = DashTeal, modifier = Modifier.size(18.dp))
                Text("This Device GPS Status", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            }
            Text(
                text = "Meter status: ${uiState.liveMeter.status.label} · ${uiState.liveMeter.trailPoints.size} recorded fixes",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = "Only genuine device GPS fixes are displayed — MoryonGo never fabricates vehicle positions.",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            OutlinedButton(
                onClick = onOpenMapLiveMeter,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.Speed, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (uiState.liveMeter.isRunning) "Open Active Meter on Map" else "Start Live GPS Meter on Map")
            }
        }
    }
}

@Composable
private fun ActiveLiveMeterTripBanner(uiState: MoryonUiState, onOpenMap: () -> Unit) {
    val meter = uiState.liveMeter
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = DashTeal.copy(alpha = 0.12f),
        border = BorderStroke(1.5.dp, DashTeal),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("ACTIVE TRIP · ${meter.tripCode}", style = MaterialTheme.typography.labelSmall, color = DashTeal, fontWeight = FontWeight.Bold)
                Text(
                    text = "${TransportMode.fromKey(meter.config.vehicleType).label} · %.2f km · %s".format(
                        meter.totalDistanceKm,
                        GeoMath.formatPeso(meter.calculatedFarePhp)
                    ),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Elapsed: ${formatMeterDuration(meter.elapsedSeconds)} · ${meter.trailPoints.size} GPS pts",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            OutlinedButton(onClick = onOpenMap, shape = RoundedCornerShape(10.dp)) {
                Text("View Live")
            }
        }
    }
}

@Composable
private fun RecordedGpsTripCard(
    trip: GpsRecordedTrip,
    onViewTrail: () -> Unit,
    onDelete: () -> Unit
) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Default.Route, contentDescription = null, tint = DashTeal, modifier = Modifier.size(18.dp))
                    Text("${trip.tripCode} · ${TransportMode.fromKey(trip.vehicleType).label}", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                }
                Text(
                    text = GeoMath.formatPeso(trip.calculatedFare),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold
                )
            }
            Text("${trip.originName} → ${trip.destinationName}", style = MaterialTheme.typography.bodyMedium)
            Text(
                text = "%.2f km · %s · %d GPS pts · %s".format(
                    trip.distanceKm,
                    formatMeterDuration(trip.durationSeconds),
                    trip.pointCount,
                    trip.municipality
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedButton(
                    onClick = onViewTrail,
                    enabled = trip.trailPoints.isNotEmpty(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Map, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("View Recorded GPS Trail")
                }
                IconButton(onClick = onDelete) {
                    Icon(Icons.Default.DeleteOutline, contentDescription = "Delete GPS trip")
                }
            }
        }
    }
}

@Composable
private fun EmptyLiveVehiclesCard(onOpenMapLiveMeter: () -> Unit) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.Sensors, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(34.dp))
            Text("No live vehicles broadcasting right now", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Text(
                text = "Only real, authorized Jeepney, Tricycle, and Ferry units with active foreground GPS tracking appear here. Start the Live GPS Digital Meter on the Map to broadcast your unit.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            CrimsonGradientButton(text = "Open Live GPS Meter on Map", onClick = onOpenMapLiveMeter)
        }
    }
}

@Composable
private fun EmptyTripsCard(onOpenMapLiveMeter: () -> Unit) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.Speed, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(34.dp))
            Text("No recorded GPS trips yet", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Text(
                text = "Completed Live GPS Digital Fare Meter trips are saved here with distance, duration, calculated fare, and map trail replay.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            OutlinedButton(onClick = onOpenMapLiveMeter, shape = RoundedCornerShape(12.dp)) {
                Text("Start Live GPS Meter")
            }
        }
    }
}
