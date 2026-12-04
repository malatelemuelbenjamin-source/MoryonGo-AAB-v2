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
import androidx.compose.material.icons.filled.CleaningServices
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.GpsFixed
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Shield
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.DashboardLiveStats
import com.example.data.GpsRecordedTrip
import com.example.data.GpsTrackingStatus
import com.example.data.GpsVehicleBeacon
import com.example.data.LiveSessionDerivedState
import com.example.data.LiveTrackingSession
import com.example.data.TrackingAudience
import com.example.data.TrackingHistoryRecord
import com.example.data.TransportMode
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.MoryonSubHeader
import com.example.ui.map.formatClockTime
import com.example.ui.map.formatMeterDuration
import com.example.ui.theme.LocalMoryonColors
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

private val DashTeal = Color(0xFF0D9488)
private val DashAmber = Color(0xFFD97706)
private val DashRed = Color(0xFFDC2626)
private val DashBlue = Color(0xFF1D4ED8)
private val DashGray = Color(0xFF6B7280)

private fun formatJourneyDate(epochMs: Long): String {
    if (epochMs <= 0L) return "Unknown date"
    return SimpleDateFormat("MMM d, yyyy", Locale.US).format(Date(epochMs))
}

@Composable
fun LiveGpsMonitorScreen(
    uiState: MoryonUiState,
    onBack: () -> Unit,
    onFocusVehicleOnMap: (GpsVehicleBeacon) -> Unit,
    onFocusSessionOnMap: (LiveTrackingSession) -> Unit = {},
    onViewTripTrailOnMap: (GpsRecordedTrip) -> Unit,
    onReplayTrackingHistory: (TrackingHistoryRecord) -> Unit = {},
    onDeleteRecordedTrip: (String) -> Unit,
    onDeleteTrackingHistory: (String) -> Unit = {},
    onPurgeExpiredHistory: () -> Unit = {},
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
    onDeleteAdminTerminal: (terminalId: String, terminalName: String) -> Unit,
    onReviewPlaceCorrection: (correctionId: String, approve: Boolean) -> Unit = { _, _ -> },
    onSaveAdminPlace: (
        existingId: String?,
        name: String,
        categoryKey: String,
        municipality: String,
        barangay: String,
        address: String,
        lat: Double,
        lng: Double,
        description: String,
        operatingHours: String,
        contactInfo: String,
        statusKey: String
    ) -> Unit = { _, _, _, _, _, _, _, _, _, _, _, _ -> },
    onDeduplicatePlaces: () -> Unit = {}
) {
    val stats = uiState.dashboardStats
    val nowMs = System.currentTimeMillis()

    var activeSection by remember { mutableStateOf("sessions") } // "sessions", "vehicles", "trips", "admin"
    var searchQuery by remember { mutableStateOf("") }
    var municipalityFilter by remember { mutableStateOf("All") }
    var modeFilter by remember { mutableStateOf("all") } // "all", "jeepney", "tricycle", "ferry"
    var sessionStatusFilter by remember { mutableStateOf("all") } // "all", "active", "paused", "ended", "stale", "disconnected"
    var vehicleStatusFilter by remember { mutableStateOf("all") } // "all", "active", "weak", "paused"
    var selectedSession by remember { mutableStateOf<LiveTrackingSession?>(null) }
    var selectedVehicle by remember { mutableStateOf<GpsVehicleBeacon?>(null) }

    val filteredSessions = remember(
        uiState.liveTrackingSessions,
        searchQuery,
        municipalityFilter,
        modeFilter,
        sessionStatusFilter
    ) {
        val q = searchQuery.trim().lowercase()
        uiState.liveTrackingSessions.filter { s ->
            val derived = s.derivedState(nowMs)
            val matchesQ = q.isEmpty() ||
                s.displayName.lowercase().contains(q) ||
                s.journeyId.lowercase().contains(q) ||
                s.sessionId.lowercase().contains(q) ||
                s.routeName.lowercase().contains(q) ||
                s.destinationName.lowercase().contains(q) ||
                s.municipality.lowercase().contains(q)
            val matchesMuni = municipalityFilter == "All" || s.municipality.equals(municipalityFilter, ignoreCase = true)
            val matchesMode = modeFilter == "all" || s.vehicleType.equals(modeFilter, ignoreCase = true)
            val matchesStatus = when (sessionStatusFilter) {
                "active" -> derived == LiveSessionDerivedState.ACTIVE
                "paused" -> derived == LiveSessionDerivedState.PAUSED
                "ended" -> derived == LiveSessionDerivedState.ENDED
                "stale" -> derived == LiveSessionDerivedState.STALE
                "disconnected" -> derived == LiveSessionDerivedState.DISCONNECTED
                else -> true
            }
            matchesQ && matchesMuni && matchesMode && matchesStatus
        }
    }

    val filteredVehicles = remember(uiState.liveGpsVehicles, searchQuery, municipalityFilter, modeFilter, vehicleStatusFilter) {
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
            val matchesStatus = when (vehicleStatusFilter) {
                "active" -> st == GpsTrackingStatus.ACTIVE
                "weak" -> st == GpsTrackingStatus.WEAK_SIGNAL || st == GpsTrackingStatus.DISCONNECTED
                "paused" -> st == GpsTrackingStatus.PAUSED
                else -> true
            }
            matchesQ && matchesMuni && matchesMode && matchesStatus
        }
    }

    val filteredHistory = remember(uiState.trackingHistory, searchQuery, municipalityFilter, modeFilter) {
        val q = searchQuery.trim().lowercase()
        uiState.trackingHistory.filter { h ->
            val matchesQ = q.isEmpty() ||
                h.sessionId.lowercase().contains(q) ||
                h.originName.lowercase().contains(q) ||
                h.destinationName.lowercase().contains(q) ||
                h.municipality.lowercase().contains(q)
            val matchesMuni = municipalityFilter == "All" || h.municipality.equals(municipalityFilter, ignoreCase = true)
            val matchesMode = modeFilter == "all" || h.vehicleType.equals(modeFilter, ignoreCase = true)
            matchesQ && matchesMuni && matchesMode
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

    val activeSessionsCount = remember(uiState.liveTrackingSessions) {
        uiState.liveTrackingSessions.count { it.derivedState() == LiveSessionDerivedState.ACTIVE }
    }
    val totalHistoryCount = filteredHistory.size + filteredTrips.size

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Live GPS Monitor",
            subtitle = "Real-time Journey Tracking · Jeepney, Tricycle & Ferry",
            onBack = onBack
        )

        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val isWideScreen = maxWidth >= 720.dp

            if (isWideScreen) {
                Row(
                    modifier = Modifier.fillMaxSize().padding(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    LazyColumn(
                        modifier = Modifier.weight(1.3f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        item {
                            MonitorRoleAccessBanner(
                                isAuthorizedMonitor = uiState.isTransportAdmin,
                                isCloudSynced = uiState.isCloudSynced
                            )
                        }
                        item {
                            DashboardStatsOverviewCard(
                                stats = stats,
                                activeSessionsCount = activeSessionsCount,
                                totalSessionsCount = uiState.liveTrackingSessions.size,
                                isCloudSynced = uiState.isCloudSynced
                            )
                        }
                        item {
                            DashboardSectionTabsAndFilters(
                                activeSection = activeSection,
                                onSelectSection = { activeSection = it },
                                isAdmin = uiState.isTransportAdmin,
                                sessionCount = filteredSessions.size,
                                vehicleCount = filteredVehicles.size,
                                tripCount = totalHistoryCount,
                                searchQuery = searchQuery,
                                onSearchChange = { searchQuery = it },
                                municipalityFilter = municipalityFilter,
                                onMunicipalityChange = { municipalityFilter = it },
                                modeFilter = modeFilter,
                                onModeChange = { modeFilter = it },
                                sessionStatusFilter = sessionStatusFilter,
                                onSessionStatusChange = { sessionStatusFilter = it },
                                vehicleStatusFilter = vehicleStatusFilter,
                                onVehicleStatusChange = { vehicleStatusFilter = it }
                            )
                        }
                        when (activeSection) {
                            "sessions" -> {
                                if (uiState.liveMeter.isRunning) {
                                    item { ActiveLiveMeterTripBanner(uiState = uiState, onOpenMap = onOpenMapLiveMeter) }
                                }
                                if (filteredSessions.isEmpty()) {
                                    item { EmptyLiveSessionsCard(onOpenMapLiveMeter = onOpenMapLiveMeter) }
                                } else {
                                    items(filteredSessions, key = { it.sessionId }) { session ->
                                        LiveTrackingSessionCard(
                                            session = session,
                                            isSelected = selectedSession?.sessionId == session.sessionId,
                                            onClick = { selectedSession = session },
                                            onFocusMap = { onFocusSessionOnMap(session) }
                                        )
                                    }
                                }
                            }
                            "vehicles" -> {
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
                            }
                            "trips" -> {
                                if (uiState.liveMeter.isRunning) {
                                    item { ActiveLiveMeterTripBanner(uiState = uiState, onOpenMap = onOpenMapLiveMeter) }
                                }
                                item {
                                    JourneyHistoryRetentionBanner(
                                        historyCount = uiState.trackingHistory.size,
                                        onPurgeExpired = onPurgeExpiredHistory
                                    )
                                }
                                if (filteredHistory.isEmpty() && filteredTrips.isEmpty()) {
                                    item { EmptyTripsCard(onOpenMapLiveMeter = onOpenMapLiveMeter) }
                                } else {
                                    items(filteredHistory, key = { "hist_${it.sessionId}" }) { rec ->
                                        TrackingHistoryRecordCard(
                                            record = rec,
                                            onReplayTrail = { onReplayTrackingHistory(rec) },
                                            onDelete = { onDeleteTrackingHistory(rec.sessionId) }
                                        )
                                    }
                                    items(filteredTrips, key = { "trip_${it.id}" }) { trip ->
                                        RecordedGpsTripCard(
                                            trip = trip,
                                            onViewTrail = { onViewTripTrailOnMap(trip) },
                                            onDelete = { onDeleteRecordedTrip(trip.id) }
                                        )
                                    }
                                }
                            }
                            else -> {
                                item {
                                    AdminTransportManagerPanel(
                                        uiState = uiState,
                                        onSaveRoute = onSaveAdminRoute,
                                        onUpdateRouteStatus = onUpdateAdminRouteStatus,
                                        onSaveTerminal = onSaveAdminTerminal,
                                        onDeleteTerminal = onDeleteAdminTerminal,
                                        onReviewPlaceCorrection = onReviewPlaceCorrection,
                                        onSaveAdminPlace = onSaveAdminPlace,
                                        onDeduplicatePlaces = onDeduplicatePlaces
                                    )
                                }
                            }
                        }
                    }

                    // Right Inspector & System Guardrails Pane on Wide Screens (Desktop/Tablet)
                    LazyColumn(
                        modifier = Modifier.weight(0.9f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        if (activeSection == "vehicles") {
                            item {
                                VehicleDetailsInspectorCard(
                                    vehicle = selectedVehicle ?: filteredVehicles.firstOrNull(),
                                    onFocusMap = { v -> onFocusVehicleOnMap(v) }
                                )
                            }
                        } else {
                            item {
                                SessionDetailsInspectorCard(
                                    session = selectedSession ?: filteredSessions.firstOrNull(),
                                    onFocusMap = { s -> onFocusSessionOnMap(s) }
                                )
                            }
                        }
                        item {
                            GpsSystemHealthCard(uiState = uiState, onOpenMapLiveMeter = onOpenMapLiveMeter)
                        }
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item(key = "rbac_banner") {
                        MonitorRoleAccessBanner(
                            isAuthorizedMonitor = uiState.isTransportAdmin,
                            isCloudSynced = uiState.isCloudSynced
                        )
                    }
                    item(key = "stats") {
                        DashboardStatsOverviewCard(
                            stats = stats,
                            activeSessionsCount = activeSessionsCount,
                            totalSessionsCount = uiState.liveTrackingSessions.size,
                            isCloudSynced = uiState.isCloudSynced
                        )
                    }
                    item(key = "filters") {
                        DashboardSectionTabsAndFilters(
                            activeSection = activeSection,
                            onSelectSection = { activeSection = it },
                            isAdmin = uiState.isTransportAdmin,
                            sessionCount = filteredSessions.size,
                            vehicleCount = filteredVehicles.size,
                            tripCount = totalHistoryCount,
                            searchQuery = searchQuery,
                            onSearchChange = { searchQuery = it },
                            municipalityFilter = municipalityFilter,
                            onMunicipalityChange = { municipalityFilter = it },
                            modeFilter = modeFilter,
                            onModeChange = { modeFilter = it },
                            sessionStatusFilter = sessionStatusFilter,
                            onSessionStatusChange = { sessionStatusFilter = it },
                            vehicleStatusFilter = vehicleStatusFilter,
                            onVehicleStatusChange = { vehicleStatusFilter = it }
                        )
                    }

                    when (activeSection) {
                        "sessions" -> {
                            if (uiState.liveMeter.isRunning) {
                                item(key = "active_meter_sessions") {
                                    ActiveLiveMeterTripBanner(uiState = uiState, onOpenMap = onOpenMapLiveMeter)
                                }
                            }
                            selectedSession?.let { sel ->
                                item(key = "selected_session_detail") {
                                    SessionDetailsInspectorCard(
                                        session = sel,
                                        onFocusMap = { onFocusSessionOnMap(sel) }
                                    )
                                }
                            }
                            if (filteredSessions.isEmpty()) {
                                item(key = "empty_sessions") {
                                    EmptyLiveSessionsCard(onOpenMapLiveMeter = onOpenMapLiveMeter)
                                }
                            } else {
                                items(filteredSessions, key = { it.sessionId }) { session ->
                                    LiveTrackingSessionCard(
                                        session = session,
                                        isSelected = selectedSession?.sessionId == session.sessionId,
                                        onClick = {
                                            selectedSession = if (selectedSession?.sessionId == session.sessionId) null else session
                                        },
                                        onFocusMap = { onFocusSessionOnMap(session) }
                                    )
                                }
                            }
                            item(key = "health_sessions") {
                                GpsSystemHealthCard(uiState = uiState, onOpenMapLiveMeter = onOpenMapLiveMeter)
                            }
                        }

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
                            item(key = "retention_banner") {
                                JourneyHistoryRetentionBanner(
                                    historyCount = uiState.trackingHistory.size,
                                    onPurgeExpired = onPurgeExpiredHistory
                                )
                            }
                            if (filteredHistory.isEmpty() && filteredTrips.isEmpty()) {
                                item(key = "empty_trips") {
                                    EmptyTripsCard(onOpenMapLiveMeter = onOpenMapLiveMeter)
                                }
                            } else {
                                items(filteredHistory, key = { "hist_${it.sessionId}" }) { rec ->
                                    TrackingHistoryRecordCard(
                                        record = rec,
                                        onReplayTrail = { onReplayTrackingHistory(rec) },
                                        onDelete = { onDeleteTrackingHistory(rec.sessionId) }
                                    )
                                }
                                items(filteredTrips, key = { "trip_${it.id}" }) { trip ->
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
                                    onDeleteTerminal = onDeleteAdminTerminal,
                                    onReviewPlaceCorrection = onReviewPlaceCorrection,
                                    onSaveAdminPlace = onSaveAdminPlace,
                                    onDeduplicatePlaces = onDeduplicatePlaces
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
private fun MonitorRoleAccessBanner(
    isAuthorizedMonitor: Boolean,
    isCloudSynced: Boolean
) {
    val accent = if (isAuthorizedMonitor) DashTeal else DashBlue
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = accent.copy(alpha = 0.10f),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.4f)),
        modifier = Modifier.fillMaxWidth().testTag("monitor_rbac_banner")
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.Shield, contentDescription = null, tint = accent, modifier = Modifier.size(18.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isAuthorizedMonitor) "Authorized Monitor Role" else "Commuter Access Scope",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = accent
                )
                Text(
                    text = if (isAuthorizedMonitor) {
                        "Firestore RBAC active: viewing your sessions plus opt-in shared sessions for Authorized Monitors and Community."
                    } else {
                        "Firestore RBAC active: showing your own sessions and Community Live sessions only. Private & monitor-only sessions are hidden."
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = if (isCloudSynced) DashTeal.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant
            ) {
                Text(
                    text = if (isCloudSynced) "Live" else "Local",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isCloudSynced) DashTeal else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                )
            }
        }
    }
}

@Composable
private fun DashboardStatsOverviewCard(
    stats: DashboardLiveStats,
    activeSessionsCount: Int,
    totalSessionsCount: Int,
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
                StatTile("Live Sessions", "$activeSessionsCount/$totalSessionsCount", DashTeal, Modifier.weight(1f))
                StatTile("Fleet Beacons", "${stats.activeVehicles}/${stats.totalTrackingVehicles}", MaterialTheme.colorScheme.primary, Modifier.weight(1f))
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
    sessionCount: Int,
    vehicleCount: Int,
    tripCount: Int,
    searchQuery: String,
    onSearchChange: (String) -> Unit,
    municipalityFilter: String,
    onMunicipalityChange: (String) -> Unit,
    modeFilter: String,
    onModeChange: (String) -> Unit,
    sessionStatusFilter: String,
    onSessionStatusChange: (String) -> Unit,
    vehicleStatusFilter: String,
    onVehicleStatusChange: (String) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val sections = listOf(
                "sessions" to "Live Sessions ($sessionCount)",
                "vehicles" to "Fleet Beacons ($vehicleCount)",
                "trips" to "Journey History ($tripCount)",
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
                placeholder = { Text("Search user, trip code, destination, or town...") },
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

            if (activeSection == "sessions") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(
                        listOf(
                            "all" to "All Statuses",
                            "active" to "Active",
                            "paused" to "Paused",
                            "ended" to "Ended",
                            "stale" to "Stale",
                            "disconnected" to "Disconnected"
                        )
                    ) { (k, lbl) ->
                        FilterChip(
                            selected = sessionStatusFilter == k,
                            onClick = { onSessionStatusChange(k) },
                            label = { Text(lbl, style = MaterialTheme.typography.labelSmall) },
                            modifier = Modifier.testTag("dashboard_session_status_$k")
                        )
                    }
                }
            } else if (activeSection == "vehicles") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(listOf("all" to "Any GPS", "active" to "Active", "weak" to "Weak/Stale", "paused" to "Paused")) { (k, lbl) ->
                        FilterChip(
                            selected = vehicleStatusFilter == k,
                            onClick = { onVehicleStatusChange(k) },
                            label = { Text(lbl, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LiveTrackingSessionCard(
    session: LiveTrackingSession,
    isSelected: Boolean,
    onClick: () -> Unit,
    onFocusMap: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val nowMs = System.currentTimeMillis()
    val derived = session.derivedState(nowMs)
    val statusColor = when (derived) {
        LiveSessionDerivedState.ACTIVE -> DashTeal
        LiveSessionDerivedState.PAUSED -> DashAmber
        LiveSessionDerivedState.STALE -> DashAmber
        LiveSessionDerivedState.DISCONNECTED -> DashRed
        LiveSessionDerivedState.ENDED -> DashGray
    }
    val mode = TransportMode.fromKey(session.vehicleType)
    val icon = when (mode) {
        TransportMode.JEEPNEY -> Icons.Default.DirectionsBus
        TransportMode.TRICYCLE -> Icons.Default.TwoWheeler
        TransportMode.FERRY -> Icons.Default.DirectionsBoat
    }
    val ageSec = ((nowMs - session.lastUpdatedAtMs).coerceAtLeast(0L)) / 1000L
    val ageText = if (ageSec < 60L) "${ageSec}s ago" else "${ageSec / 60L}m ago"
    val accText = if (session.accuracy > 0.0) "±${session.accuracy.roundToInt()}m" else "Acc: N/A"
    val speedText = if (session.speed >= 0.0) "%.0f km/h".format(session.speed) else "Speed: N/A"

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(if (isSelected) 2.dp else 1.dp, if (isSelected) MaterialTheme.colorScheme.primary else extra.line),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .testTag("live_session_${session.sessionId}")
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
                        text = session.displayName.ifBlank { "${mode.label} · ${session.municipality}" },
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                    Surface(shape = RoundedCornerShape(999.dp), color = statusColor.copy(alpha = 0.15f)) {
                        Text(
                            text = derived.label,
                            style = MaterialTheme.typography.labelSmall,
                            color = statusColor,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }
                Text(
                    text = "${mode.label} · $speedText · $accText · ${TrackingAudience.fromKey(session.allowedAudience).label}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val destPart = session.destinationName.ifBlank { session.routeName.ifBlank { session.municipality } }
                Text(
                    text = "$destPart · Updated $ageText · ${formatMeterDuration(session.elapsedSeconds(nowMs))}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            IconButton(onClick = onFocusMap, modifier = Modifier.testTag("focus_session_${session.sessionId}")) {
                Icon(Icons.Default.Map, contentDescription = "Zoom to live session on map", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun SessionDetailsInspectorCard(
    session: LiveTrackingSession?,
    onFocusMap: (LiveTrackingSession) -> Unit
) {
    val extra = LocalMoryonColors.current
    val nowMs = System.currentTimeMillis()
    MoryonCard(modifier = Modifier.fillMaxWidth().testTag("session_details_inspector")) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Live Session Inspector", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            if (session == null) {
                Text(
                    text = "Select an active or recent live tracking session to inspect real GPS coordinates, start time, elapsed duration, accuracy, speed, heading, and sharing audience.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                val derived = session.derivedState(nowMs)
                val mode = TransportMode.fromKey(session.vehicleType)
                Text(
                    text = "${session.displayName.ifBlank { "MoryonGo User" }} · ${mode.label}",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                HorizontalDivider(color = extra.line)
                DetailPair("Tracking Status", derived.label)
                DetailPair("Sharing Scope", if (session.sharingEnabled) TrackingAudience.fromKey(session.allowedAudience).label else "Private Only")
                DetailPair("Session / Trip", session.journeyId.ifBlank { session.sessionId.take(12) })
                DetailPair("Destination / Route", session.destinationName.ifBlank { session.routeName.ifBlank { session.municipality } })
                DetailPair("Coordinates", "%.5f, %.5f".format(Locale.US, session.latitude, session.longitude))
                DetailPair("Start Time", formatClockTime(session.startedAtMs))
                DetailPair("Last Update", formatClockTime(session.lastUpdatedAtMs))
                DetailPair("Elapsed Duration", formatMeterDuration(session.elapsedSeconds(nowMs)))
                DetailPair("Recorded Distance", "%.2f km".format(Locale.US, session.distanceKm))
                DetailPair("GPS Accuracy", if (session.accuracy > 0.0) "±${session.accuracy.roundToInt()} m" else "Unavailable")
                DetailPair(
                    "Speed & Heading",
                    "${if (session.speed >= 0.0) "%.1f km/h".format(Locale.US, session.speed) else "Unavailable"} · " +
                        if (session.heading >= 0.0) "%.0f°".format(Locale.US, session.heading) else "Heading N/A"
                )
                Spacer(Modifier.height(4.dp))
                CrimsonGradientButton(
                    text = "Zoom to Session on Map",
                    onClick = { onFocusMap(session) },
                    modifier = Modifier.fillMaxWidth().testTag("inspector_zoom_session_button")
                )
            }
        }
    }
}

@Composable
private fun JourneyHistoryRetentionBanner(
    historyCount: Int,
    onPurgeExpired: () -> Unit
) {
    val extra = LocalMoryonColors.current
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
        border = BorderStroke(1.dp, extra.line),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.History, contentDescription = null, tint = DashBlue, modifier = Modifier.size(18.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Secure Journey History ($historyCount saved)",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Private to your account. History auto-expires after 30 days and can be deleted anytime.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            OutlinedButton(
                onClick = onPurgeExpired,
                shape = RoundedCornerShape(10.dp),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                modifier = Modifier.testTag("purge_expired_history_button")
            ) {
                Icon(Icons.Default.CleaningServices, contentDescription = null, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(4.dp))
                Text("Purge", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
private fun TrackingHistoryRecordCard(
    record: TrackingHistoryRecord,
    onReplayTrail: () -> Unit,
    onDelete: () -> Unit
) {
    MoryonCard(modifier = Modifier.fillMaxWidth().testTag("tracking_history_${record.sessionId}")) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Default.Route, contentDescription = null, tint = DashTeal, modifier = Modifier.size(18.dp))
                    Text(
                        text = "${formatJourneyDate(record.startedAtMs)} · ${TransportMode.fromKey(record.vehicleType).label}",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (record.distanceReliable) DashTeal.copy(alpha = 0.14f) else DashAmber.copy(alpha = 0.14f)
                ) {
                    Text(
                        text = if (record.distanceReliable) "Verified GPS" else "Unverified dist.",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (record.distanceReliable) DashTeal else DashAmber,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                    )
                }
            }
            Text(
                text = "${record.originName} → ${record.destinationName}",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = "${formatClockTime(record.startedAtMs)} – ${formatClockTime(record.endedAtMs)} · ${formatMeterDuration(record.durationSeconds)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = "%.2f km · %d GPS pts · %s".format(
                    Locale.US,
                    record.distanceKm,
                    record.pointCount,
                    record.municipality
                ),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedButton(
                    onClick = onReplayTrail,
                    enabled = record.trailPoints.isNotEmpty(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Map, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (record.trailPoints.isNotEmpty()) "Replay Journey Trail" else "No Path Recorded")
                }
                IconButton(
                    onClick = onDelete,
                    modifier = Modifier.testTag("delete_history_${record.sessionId}")
                ) {
                    Icon(Icons.Default.DeleteOutline, contentDescription = "Delete journey history")
                }
            }
        }
    }
}

@Composable
private fun EmptyLiveSessionsCard(onOpenMapLiveMeter: () -> Unit) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.GpsFixed, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(34.dp))
            Text("No live GPS sessions visible right now", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Text(
                text = "Only real, consent-verified GPS sessions authorized for your account appear here. MoryonGo never generates simulated live users.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            CrimsonGradientButton(text = "Start Live GPS Tracking on Map", onClick = onOpenMapLiveMeter)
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
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun GpsSystemHealthCard(
    uiState: MoryonUiState,
    onOpenMapLiveMeter: () -> Unit
) {
    val meter = uiState.liveMeter
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Default.GpsFixed, contentDescription = null, tint = DashTeal, modifier = Modifier.size(18.dp))
                Text("This Device GPS & Sync Guardrails", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            }
            Text(
                text = "Status: ${meter.status.label} · ${meter.trailPoints.size} fixes · ${meter.cloudWriteCount} throttled cloud writes" +
                    if (meter.queuedUpdatesCount > 0) " · ${meter.queuedUpdatesCount} queued offline" else "",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = "Adaptive throttling slows writes when stationary (15–30s) or on low battery to conserve battery and Firestore write quota. Firebase Firestore reads/writes are subject to your project plan limits.",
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
                Text(if (meter.isRunning) "Open Active Live Tracking on Map" else "Start Live GPS Tracking on Map")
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
                Text("ACTIVE LIVE SESSION · ${meter.tripCode}", style = MaterialTheme.typography.labelSmall, color = DashTeal, fontWeight = FontWeight.Bold)
                Text(
                    text = "${TransportMode.fromKey(meter.config.vehicleType).label} · %.2f km · %s".format(
                        meter.totalDistanceKm,
                        GeoMath.formatPeso(meter.calculatedFarePhp)
                    ),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Elapsed: ${formatMeterDuration(meter.elapsedSeconds)} · ${meter.trailPoints.size} GPS pts · " +
                        if (meter.sharingEnabled) TrackingAudience.fromKey(meter.config.allowedAudience).label else "Private",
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
            Text("No recorded GPS journeys yet", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Text(
                text = "Completed Live GPS journeys and Digital Fare Meter trips are saved here with timestamps, verified distance flags, duration, and map trail replay.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            OutlinedButton(onClick = onOpenMapLiveMeter, shape = RoundedCornerShape(12.dp)) {
                Text("Start Live GPS Tracking")
            }
        }
    }
}
