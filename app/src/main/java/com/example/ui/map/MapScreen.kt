package com.example.ui.map

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.DirectionsWalk
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material.icons.filled.ViewInAr
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.example.data.BuildingCategory
import com.example.data.CommuterConnectionState
import com.example.data.GeoPoint
import com.example.data.GpsTrackingStatus
import com.example.data.LiveFareRateConfig
import com.example.data.LiveTrackingSession
import com.example.data.MapBaseStyle
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.MapTileHealth
import com.example.data.MarinduqueMunicipalityCenters
import com.example.data.MarinduquePlace
import com.example.data.MarinduquePlacesRepository
import com.example.data.OsmBuilding
import com.example.data.OsmBuildingRepository
import com.example.data.SearchResultKind
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TripPlan
import com.example.domain.GeoMath
import com.example.domain.TripPlanOption
import com.example.domain.TripPlannerEngine
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.MoryonLogoBadge
import com.example.ui.components.MoryonWordmark
import com.example.ui.components.RouteCodePill
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors
import com.example.ui.theme.MorionCrimson
import com.example.ui.theme.MorionCrimsonBright
import kotlinx.coroutines.delay
import java.util.Calendar
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MapScreen(
    uiState: MoryonUiState,
    onSelectStop: (Stop?) -> Unit,
    onPlanTrip: (GeoPoint, GeoPoint) -> Unit,
    onPlanTripToStop: (Stop) -> Unit,
    onSwapOriginDest: () -> Unit,
    onClearPlan: () -> Unit,
    onSaveActiveTrip: () -> Unit,
    onSavePlace: (String, Stop) -> Unit,
    onSaveCustomPlace: (String, String, Double, Double) -> Unit = { _, _, _, _ -> },
    onSelectTripOption: (Int) -> Unit = {},
    onRemoveRecentSearch: (String) -> Unit = {},
    onToggleShowAllStops: (Boolean) -> Unit = {},
    onToggleShowJeepneyRoutes: (Boolean) -> Unit = {},
    onToggleMapLayer: (MapLayerId, Boolean) -> Unit = { _, _ -> },
    onToggleSatelliteLabels: (Boolean) -> Unit = {},
    onClearOptionalLayers: () -> Unit = {},
    onRestoreDefaultMapSettings: () -> Unit = {},
    onHighlightRoute: (String) -> Unit = {},
    pendingPinTarget: String? = null,
    onConsumePendingPinTarget: () -> Unit = {},
    onUpdateLocation: (Double, Double, String) -> Unit,
    onCycleMapStyle: () -> Unit,
    onSetMapStyle: (String) -> Unit = {},
    onEnsureOsmLayer: () -> Unit = {},
    isFullscreen: Boolean = false,
    onToggleFullscreen: () -> Unit = {},
    onOpenReportRide: () -> Unit = {},
    onOpenSani: () -> Unit,
    onOpenProfile: () -> Unit,
    onShowToast: (String) -> Unit,
    onStartLiveMeter: (LiveFareRateConfig) -> Unit = {},
    onPauseLiveMeter: () -> Unit = {},
    onResumeLiveMeter: () -> Unit = {},
    onStopLiveMeter: () -> Unit = {},
    onToggleLiveSharing: (Boolean) -> Unit = {},
    onRestoreInterruptedSession: () -> Unit = {},
    onDiscardInterruptedSession: () -> Unit = {},
    onFocusTrackingSession: (LiveTrackingSession) -> Unit = {},
    onDismissCompletedMeter: () -> Unit = {},
    onClearReplayedTrip: () -> Unit = {},
    openMeterSetupImmediately: Boolean = false,
    onConsumeOpenMeterSetup: () -> Unit = {},
    onPlanMultiStop: (List<GeoPoint>) -> Unit = {},
    onOpenOfflineMaps: () -> Unit = {},
    onSelectPlace: (MarinduquePlace?) -> Unit = {},
    onLoadPlacesForArea: (Double, Double, Boolean) -> Unit = { _, _, _ -> },
    onSubmitPlaceCorrection: (
        place: MarinduquePlace,
        issueType: String,
        proposedName: String,
        proposedAddress: String,
        proposedHours: String,
        proposedContact: String,
        notes: String
    ) -> Unit = { _, _, _, _, _, _, _ -> }
) {
    val context = LocalContext.current
    val extra = LocalMoryonColors.current
    val isFil = uiState.userState.preferences.language == "fil"

    // Camera defaults to heart of Marinduque
    var centerLat by remember { mutableStateOf(13.395) }
    var centerLng by remember { mutableStateOf(121.955) }
    var zoomLevel by remember { mutableFloatStateOf(10.6f) }

    var searchQuery by remember { mutableStateOf("") }
    var showTripSheet by remember { mutableStateOf(false) }
    var showComparisonSheet by remember { mutableStateOf(false) }
    var showMultiStopSheet by remember { mutableStateOf(false) }
    var showNearbySheet by remember { mutableStateOf(false) }
    var showLayerSheet by remember { mutableStateOf(false) }
    var showPlacesDirectorySheet by remember { mutableStateOf(false) }
    var reportingPlace by remember { mutableStateOf<MarinduquePlace?>(null) }
    var showWeatherSheet by remember { mutableStateOf(false) }
    var pinPickTarget by remember { mutableStateOf<String?>(null) } // null | "destination" | "Home" | "Work"
    val isPickingOnMap = pinPickTarget != null
    var isNavigatingTrip by remember { mutableStateOf(false) }
    var navStepIndex by remember { mutableStateOf(0) }
    var showArrivalDialog by remember { mutableStateOf(false) }
    var showLiveMeterSetup by remember { mutableStateOf(false) }
    var pendingMeterConfig by remember { mutableStateOf<LiveFareRateConfig?>(null) }
    var tileHealth by remember { mutableStateOf(MapTileHealth(styleId = uiState.userState.preferences.mapStyle)) }
    var tileRetryTick by remember { mutableStateOf(0) }
    var focusedBarangayLabel by remember { mutableStateOf<Pair<String, GeoPoint>?>(null) }
    var followUserLocation by remember { mutableStateOf(true) }

    LaunchedEffect(openMeterSetupImmediately) {
        if (openMeterSetupImmediately) {
            if (!uiState.liveMeter.isRunning) {
                showLiveMeterSetup = true
            }
            onConsumeOpenMeterSetup()
        }
    }

    LaunchedEffect(uiState.liveMeter.isRunning) {
        if (uiState.liveMeter.isRunning) {
            followUserLocation = true
        }
    }

    LaunchedEffect(uiState.replayedGpsTrip) {
        val trail = uiState.replayedGpsTrip?.trailPoints.orEmpty()
        if (trail.isNotEmpty()) {
            val mid = trail[trail.size / 2]
            centerLat = mid.lat
            centerLng = mid.lng
            zoomLevel = 12.6f
        }
    }

    LaunchedEffect(uiState.liveMeter.currentLat, uiState.liveMeter.currentLng, uiState.liveMeter.isRunning, followUserLocation) {
        if (followUserLocation && uiState.liveMeter.isRunning && uiState.liveMeter.currentLat != null && uiState.liveMeter.currentLng != null) {
            centerLat = uiState.liveMeter.currentLat
            centerLng = uiState.liveMeter.currentLng
        }
    }

    val meterPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        val cfg = pendingMeterConfig
        pendingMeterConfig = null
        if (granted && cfg != null) {
            onStartLiveMeter(cfg)
        } else if (!granted) {
            onShowToast("Location permission is needed for the Live GPS Digital Fare Meter.")
        }
    }

    LaunchedEffect(pendingPinTarget) {
        if (pendingPinTarget != null) {
            pinPickTarget = pendingPinTarget
            onConsumePendingPinTarget()
        }
    }

    BackHandler(enabled = isPickingOnMap || isNavigatingTrip || isFullscreen) {
        when {
            isPickingOnMap -> pinPickTarget = null
            isNavigatingTrip -> isNavigatingTrip = false
            isFullscreen -> onToggleFullscreen()
        }
    }

    // 3D Buildings & Interactive 3D Model Viewer state
    var is3DMode by remember { mutableStateOf(false) }
    var buildings by remember { mutableStateOf<List<OsmBuilding>>(emptyList()) }
    var isLoadingBuildings by remember { mutableStateOf(false) }
    var buildingError by remember { mutableStateOf<String?>(null) }
    var buildingFilter by remember { mutableStateOf("all") } // all | business | house | civic
    var selectedBuilding by remember { mutableStateOf<OsmBuilding?>(null) }
    var showBuildingViewer by remember { mutableStateOf(false) }
    var reload3DTick by remember { mutableStateOf(0) }

    val filteredBuildings = remember(buildings, buildingFilter) {
        when (buildingFilter) {
            "business" -> buildings.filter { it.category == BuildingCategory.BUSINESS }
            "house" -> buildings.filter { it.category == BuildingCategory.HOUSE }
            "civic" -> buildings.filter { it.category == BuildingCategory.CIVIC }
            else -> buildings
        }
    }

    val (osmCellLat, osmCellLng) = OsmBuildingRepository.cellKeyFor(centerLat, centerLng)
    val in3DZoom = zoomLevel >= 14.8f
    val needs2DBuildingFootprints = remember(uiState.mapLayers) {
        MapLayerManager.isEnabled(uiState.mapLayers, MapLayerId.RESIDENTIAL_BUILDINGS) ||
            MapLayerManager.isEnabled(uiState.mapLayers, MapLayerId.COMMERCIAL_BUILDINGS)
    }
    val hasAnyPlacesLayerOn = remember(uiState.mapLayers) {
        MapLayerId.placeCategoryLayers.any { MapLayerManager.isEnabled(uiState.mapLayers, it) }
    }

    // Fetch real Marinduque OpenStreetMap buildings when 3D Mode OR 2D footprint layers are active
    LaunchedEffect(is3DMode, needs2DBuildingFootprints, osmCellLat, osmCellLng, zoomLevel >= 13.5f, reload3DTick) {
        val shouldLoad = (is3DMode && in3DZoom) || (needs2DBuildingFootprints && zoomLevel >= 13.5f)
        if (!shouldLoad) {
            isLoadingBuildings = false
            return@LaunchedEffect
        }
        delay(220L)
        isLoadingBuildings = true
        buildingError = null
        val res = OsmBuildingRepository.fetchBuildingsAround(
            centerLat = centerLat,
            centerLng = centerLng
        )
        isLoadingBuildings = false
        if (res.error != null && res.buildings.isEmpty()) {
            buildingError = res.error
        } else {
            buildings = res.buildings
        }
    }

    // Lazily fetch real OSM places for the current town/viewport whenever any Place category layer is active
    LaunchedEffect(hasAnyPlacesLayerOn, osmCellLat, osmCellLng) {
        if (!hasAnyPlacesLayerOn) return@LaunchedEffect
        delay(280L)
        onLoadPlacesForArea(centerLat, centerLng, zoomLevel < 11.8f)
    }

    // Center camera gently when user selects a place
    LaunchedEffect(uiState.selectedPlace) {
        uiState.selectedPlace?.let { pl ->
            selectedBuilding = null
            centerLat = pl.lat
            centerLng = pl.lng
            if (zoomLevel < 13.8f) zoomLevel = 14.4f
        }
    }

    // Center camera gently when user selects a stop
    LaunchedEffect(uiState.selectedStop) {
        uiState.selectedStop?.let { stop ->
            selectedBuilding = null
            centerLat = stop.lat
            centerLng = stop.lng
            if (is3DMode) {
                if (zoomLevel < 16.4f) zoomLevel = 16.6f
            } else if (zoomLevel < 11.4f) {
                zoomLevel = 11.6f
            }
        }
    }

    // Center camera when a route is highlighted
    LaunchedEffect(uiState.highlightedRouteId) {
        val route = uiState.routes.firstOrNull { it.id == uiState.highlightedRouteId }
        if (route != null && route.coords.isNotEmpty()) {
            val mid = route.coords[route.coords.size / 2]
            centerLat = mid[1]
            centerLng = mid[0]
            zoomLevel = 10.9f
        }
    }

    // Center camera when a trip plan becomes active
    LaunchedEffect(uiState.activePlan) {
        val plan = uiState.activePlan
        isNavigatingTrip = false
        navStepIndex = 0
        if (plan != null && plan.geometry.isNotEmpty()) {
            val mid = plan.geometry[plan.geometry.size / 2]
            centerLat = mid[1]
            centerLng = mid[0]
            zoomLevel = 10.9f
        }
    }

    // Pan camera smoothly to active step during live Start Trip navigation
    LaunchedEffect(isNavigatingTrip, navStepIndex, uiState.activePlan) {
        val plan = uiState.activePlan
        if (isNavigatingTrip && plan != null) {
            val leg = plan.legs.getOrNull(navStepIndex)
            if (leg != null) {
                centerLat = (leg.fromLat + leg.toLat) / 2.0
                centerLng = (leg.fromLng + leg.toLng) / 2.0
                zoomLevel = if (leg.type == "walk") 15.6f else 12.2f
            }
        }
    }

    val locationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
            fetchDeviceLocation(context, onUpdateLocation) { lat, lng ->
                centerLat = lat
                centerLng = lng
                zoomLevel = 12.2f
            }
        } else {
            centerLat = 13.44661
            centerLng = 121.84173
            zoomLevel = 12.0f
            onShowToast("Centered on Boac Town Center")
        }
    }

    val greeting = remember(isFil) {
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        when {
            hour < 12 -> if (isFil) "Magandang umaga" else "Good morning"
            hour < 18 -> if (isFil) "Magandang hapon" else "Good afternoon"
            else -> if (isFil) "Magandang gabi" else "Good evening"
        }
    }

    val quickPills = remember(uiState.stops) {
        listOf("balanacan", "boac", "gasan", "santacruz", "torrijos")
            .mapNotNull { id -> uiState.stops.firstOrNull { it.id == id } }
    }

    val searchResults = remember(searchQuery, uiState.places, uiState.stops, buildings, uiState.environmentFeatures) {
        if (searchQuery.trim().isEmpty()) emptyList()
        else MarinduquePlacesRepository.searchAll(
            rawQuery = searchQuery,
            places = uiState.places,
            stops = uiState.stops,
            buildings = buildings,
            environmentFeatures = uiState.environmentFeatures,
            maxResults = 10
        )
    }

    val highlightedRoute = remember(uiState.highlightedRouteId, uiState.routes) {
        uiState.routes.firstOrNull { it.id == uiState.highlightedRouteId }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // 1. Full-bleed interactive Marinduque map canvas
        MarinduqueMapCanvas(
            stops = uiState.stops,
            routes = uiState.routes,
            userLocation = uiState.userLocation,
            selectedStop = uiState.selectedStop,
            highlightedRouteId = uiState.highlightedRouteId,
            activePlan = uiState.activePlan,
            mapStyle = uiState.userState.preferences.mapStyle,
            centerLat = centerLat,
            centerLng = centerLng,
            zoomLevel = zoomLevel,
            buildings = filteredBuildings,
            selectedBuilding = selectedBuilding,
            is3DMode = is3DMode,
            showAllStops = uiState.showAllStops,
            showJeepneyRoutes = uiState.showJeepneyRoutes,
            layerVisibility = uiState.mapLayers,
            satelliteLabelsEnabled = uiState.satelliteLabelsEnabled,
            municipalityBoundaries = uiState.municipalityBoundaries,
            transportTerminals = uiState.transportTerminals,
            savedPlaces = uiState.userState.savedPlaces,
            focusedBarangayLabel = focusedBarangayLabel,
            hasOfflineDownloadedTiles = uiState.offlineMaps.hasAnyDownloadedMap,
            tileRetryTick = tileRetryTick,
            liveVehicles = uiState.liveGpsVehicles,
            liveTrackingSessions = uiState.liveTrackingSessions,
            currentUserId = uiState.userState.profile.uid,
            userAccuracyM = uiState.liveMeter.accuracyM,
            userHasAccuracy = uiState.liveMeter.hasAccuracy,
            userHeading = uiState.liveMeter.heading,
            userHasHeading = uiState.liveMeter.hasHeading,
            isLiveTrackingActive = uiState.liveMeter.isRunning,
            isLiveTrackingPaused = uiState.liveMeter.status == GpsTrackingStatus.PAUSED,
            liveTrailPoints = uiState.liveMeter.trailPoints,
            replayedTrailPoints = uiState.replayedGpsTrip?.trailPoints.orEmpty(),
            places = uiState.places,
            selectedPlace = uiState.selectedPlace,
            environmentFeatures = uiState.environmentFeatures,
            onCameraMove = { lat, lng, z ->
                if (uiState.liveMeter.isRunning) {
                    followUserLocation = false
                }
                centerLat = lat
                centerLng = lng
                zoomLevel = z
            },
            onStopTap = { stop ->
                selectedBuilding = null
                onSelectPlace(null)
                onSelectStop(stop)
            },
            onClusterTap = { cluster ->
                centerLat = cluster.lat
                centerLng = cluster.lng
                zoomLevel = (zoomLevel + 1.6f).coerceIn(12.4f, 16.5f)
                onShowToast("${cluster.count} stops in this area — zoomed in")
            },
            onRouteTap = { route ->
                selectedBuilding = null
                onSelectPlace(null)
                onHighlightRoute(route.id)
            },
            onSavedPlaceTap = { place ->
                centerLat = place.lat
                centerLng = place.lng
                if (zoomLevel < 13.0f) zoomLevel = 13.4f
                onSelectPlace(null)
                onSelectStop(
                    Stop(
                        id = "saved_${place.id}",
                        name = place.label.ifBlank { place.name },
                        lat = place.lat,
                        lng = place.lng,
                        barangay = place.name.ifBlank { "Saved Place" },
                        kind = "saved"
                    )
                )
            },
            onMunicipalityTap = { muni ->
                centerLat = muni.centerLat
                centerLng = muni.centerLng
                zoomLevel = 12.2f
                onShowToast("${muni.name} · ${muni.barangayCount} PSGC barangays")
            },
            onBuildingTap = { b ->
                onSelectStop(null)
                onSelectPlace(null)
                selectedBuilding = b
                showBuildingViewer = true
            },
            onPlaceTap = { place ->
                selectedBuilding = null
                onSelectStop(null)
                onSelectPlace(place)
            },
            onPlaceClusterTap = { pCluster ->
                centerLat = pCluster.lat
                centerLng = pCluster.lng
                zoomLevel = (zoomLevel + 1.6f).coerceIn(13.2f, 17.0f)
                onShowToast("${pCluster.count} places in this area — zoomed in")
            },
            onSessionTap = { sess ->
                followUserLocation = false
                centerLat = sess.latitude
                centerLng = sess.longitude
                if (zoomLevel < 13.8f) zoomLevel = 14.2f
                onFocusTrackingSession(sess)
            },
            onTileHealthChanged = { health -> tileHealth = health },
            modifier = Modifier.fillMaxSize()
        )

        // 2. Top floating chrome (minimal exit pill in fullscreen, streamlined compact bar normally)
        if (isFullscreen) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .statusBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    onClick = onToggleFullscreen,
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                    border = BorderStroke(1.dp, extra.line),
                    shadowElevation = 4.dp,
                    modifier = Modifier.testTag("map_exit_fullscreen_pill")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.FullscreenExit,
                            contentDescription = "Exit full screen",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = if (isFil) "Ibalik" else "Exit Fullscreen",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
                if (is3DMode) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.94f),
                        shadowElevation = 3.dp
                    ) {
                        Text(
                            text = when {
                                zoomLevel < 14.8f -> "3D · Zoom in"
                                isLoadingBuildings -> "3D · Loading..."
                                else -> "3D · ${filteredBuildings.size}"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onPrimary,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp)
                        )
                    }
                }
            }
        } else {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .background(
                    Brush.verticalGradient(
                        listOf(
                            MaterialTheme.colorScheme.background.copy(alpha = 0.56f),
                            MaterialTheme.colorScheme.background.copy(alpha = 0.22f),
                            Color.Transparent
                        )
                    )
                )
                .statusBarsPadding()
                .padding(horizontal = 10.dp, vertical = 4.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                MoryonLogoBadge(size = 28.dp)
                Spacer(Modifier.width(6.dp))
                MoryonWordmark(fontSizeSp = 14.5f)
                Spacer(Modifier.width(6.dp))
                Box(
                    modifier = Modifier
                        .width(1.dp)
                        .height(24.dp)
                        .background(extra.line)
                )
                Spacer(Modifier.width(8.dp))
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { showWeatherSheet = true }
                        .padding(horizontal = 4.dp, vertical = 2.dp)
                        .testTag("map_weather_button")
                ) {
                    Text(
                        text = greeting,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    val weatherLabel = if (uiState.weather.temperatureC != null) {
                        "${uiState.weather.temperatureC.roundToInt()}°C · ${uiState.weather.condition ?: "Marinduque"}"
                    } else {
                        "Marinduque Island"
                    }
                    Text(
                        text = weatherLabel,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                // Map layer picker button (Street, Satellite, Night, Parchment)
                Surface(
                    onClick = { showLayerSheet = true },
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, extra.line),
                    modifier = Modifier
                        .size(40.dp)
                        .testTag("map_layers_button")
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Default.Layers,
                            contentDescription = "Switch map layer",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(19.dp)
                        )
                    }
                }
                Spacer(Modifier.width(6.dp))
                // Profile shortcut avatar
                Surface(
                    onClick = onOpenProfile,
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, extra.line),
                    modifier = Modifier
                        .size(40.dp)
                        .testTag("map_profile_button")
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        val initials = if (uiState.userState.profile.signedIn) {
                            uiState.userState.profile.name.take(1).uppercase()
                        } else "?"
                        Text(
                            text = initials,
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            Spacer(Modifier.height(6.dp))

            // Search input pill
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                border = BorderStroke(1.dp, extra.line),
                shadowElevation = 2.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 11.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.Search,
                        contentDescription = "Search",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(19.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    Box(modifier = Modifier.weight(1f)) {
                        if (searchQuery.isEmpty()) {
                            Text(
                                text = if (isFil) "Maghanap ng lugar o bayan" else "Search places, landmarks, or towns",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        BasicTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyMedium.copy(
                                color = MaterialTheme.colorScheme.onSurface
                            ),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("map_search_input")
                        )
                    }
                    if (searchQuery.isNotEmpty()) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = "Clear search",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier
                                .size(20.dp)
                                .clickable { searchQuery = "" }
                        )
                    } else {
                        val layerTag = when (uiState.userState.preferences.mapStyle) {
                            "osm" -> "STREET"
                            "satellite" -> "SAT"
                            "night" -> "NIGHT"
                            else -> "ISLAND"
                        }
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            border = BorderStroke(1.dp, extra.line)
                        ) {
                            Text(
                                text = layerTag,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        }
                    }
                }
            }

            // Unified Marinduque search results dropdown (places, categories, stops, 6 towns, 218 barangays, roads)
            AnimatedVisibility(visible = searchQuery.trim().isNotEmpty()) {
                MoryonCard(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp)
                ) {
                    if (searchResults.isEmpty()) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(
                                text = if (isFil) "Walang nakitang tugma para sa \"${searchQuery.trim()}\"" else "No matching place found for \"${searchQuery.trim()}\"",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = if (isFil) {
                                    "Subukan ang bayan (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz), kategorya (ospital, kainan, bangko), o i-load ang OSM places."
                                } else {
                                    "Try a town (Boac, Mogpog, Gasan, Buenavista, Torrijos, Santa Cruz), barangay, category (hospital, restaurant, bank), or load OSM places."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            OutlinedButton(
                                onClick = {
                                    onLoadPlacesForArea(centerLat, centerLng, true)
                                    showPlacesDirectorySheet = true
                                    searchQuery = ""
                                },
                                modifier = Modifier.padding(top = 4.dp)
                            ) {
                                Text(if (isFil) "Buksan ang Places Directory" else "Browse Places Directory")
                            }
                        }
                    } else {
                        LazyColumn(modifier = Modifier.heightIn(max = 280.dp)) {
                            items(searchResults, key = { it.id }) { item ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            searchQuery = ""
                                            when (item.kind) {
                                                SearchResultKind.PLACE -> {
                                                    val pl = item.place
                                                    if (pl != null) {
                                                        onSelectStop(null)
                                                        selectedBuilding = null
                                                        onSelectPlace(pl)
                                                        centerLat = pl.lat
                                                        centerLng = pl.lng
                                                        zoomLevel = 15.2f
                                                    }
                                                }
                                                SearchResultKind.STOP, SearchResultKind.TERMINAL -> {
                                                    val st = item.stop
                                                    if (st != null) {
                                                        onSelectPlace(null)
                                                        onSelectStop(st)
                                                    }
                                                }
                                                SearchResultKind.MUNICIPALITY -> {
                                                    onSelectPlace(null)
                                                    onSelectStop(null)
                                                    centerLat = item.lat
                                                    centerLng = item.lng
                                                    zoomLevel = 12.2f
                                                    onShowToast(item.title)
                                                }
                                                SearchResultKind.BARANGAY -> {
                                                    val brgy = item.barangay
                                                    onSelectPlace(null)
                                                    onSelectStop(null)
                                                    centerLat = item.lat
                                                    centerLng = item.lng
                                                    zoomLevel = 13.6f
                                                    if (brgy != null) {
                                                        focusedBarangayLabel = "Brgy. ${brgy.name}, ${brgy.municipality}" to GeoPoint(brgy.name, item.lat, item.lng)
                                                    }
                                                }
                                                SearchResultKind.BUILDING -> {
                                                    val b = item.building
                                                    if (b != null) {
                                                        onSelectPlace(null)
                                                        onSelectStop(null)
                                                        selectedBuilding = b
                                                        centerLat = b.centerLat
                                                        centerLng = b.centerLng
                                                        zoomLevel = 16.6f
                                                    }
                                                }
                                                SearchResultKind.GEO_FEATURE -> {
                                                    onSelectPlace(null)
                                                    onSelectStop(null)
                                                    centerLat = item.lat
                                                    centerLng = item.lng
                                                    zoomLevel = 13.4f
                                                    onShowToast(item.title)
                                                }
                                            }
                                        }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Place,
                                        contentDescription = null,
                                        tint = item.place?.let { parseHexColor(it.category.accentHex) } ?: MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.title,
                                            style = MaterialTheme.typography.titleSmall,
                                            color = MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = item.subtitle,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = MaterialTheme.colorScheme.surfaceVariant
                                    ) {
                                        Text(
                                            text = if (isFil) item.kind.labelFil else item.kind.labelEn,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                                HorizontalDivider(color = extra.line)
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(6.dp))

            // Quick destination chips: Saved Shortcuts (Home/Work/School) + Set Home/Work + Town Hubs + Pick on Map + Nearby
            val savedShortcuts = remember(uiState.userState.savedPlaces) {
                uiState.userState.savedPlaces.take(3)
            }
            val hasHomeShortcut = remember(uiState.userState.savedPlaces) {
                uiState.userState.savedPlaces.any { it.label.equals("Home", ignoreCase = true) }
            }
            val hasWorkShortcut = remember(uiState.userState.savedPlaces) {
                uiState.userState.savedPlaces.any { it.label.equals("Work", ignoreCase = true) }
            }
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                contentPadding = PaddingValues(end = 8.dp)
            ) {
                items(savedShortcuts, key = { "sc_${it.id}" }) { place ->
                    Surface(
                        onClick = {
                            onPlanTrip(
                                uiState.originPoint,
                                GeoPoint(place.label.ifBlank { place.name }, place.lat, place.lng)
                            )
                        },
                        shape = RoundedCornerShape(999.dp),
                        color = extra.leafSoft,
                        border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.45f)),
                        modifier = Modifier.testTag("shortcut_pill_${place.id}")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = when (place.label.lowercase()) {
                                    "home" -> Icons.Default.Home
                                    "work" -> Icons.Default.Work
                                    else -> Icons.Default.Place
                                },
                                contentDescription = null,
                                tint = extra.leaf,
                                modifier = Modifier.size(13.dp)
                            )
                            Text(
                                text = place.label.ifBlank { place.name },
                                style = MaterialTheme.typography.labelMedium,
                                color = extra.leaf
                            )
                        }
                    }
                }
                if (!hasHomeShortcut) {
                    item(key = "set_home_pill") {
                        Surface(
                            onClick = { pinPickTarget = "Home" },
                            shape = RoundedCornerShape(999.dp),
                            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
                            border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.45f)),
                            modifier = Modifier.testTag("set_home_pill")
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(Icons.Default.Home, contentDescription = null, tint = extra.leaf, modifier = Modifier.size(13.dp))
                                Text(
                                    text = if (isFil) "+ Bahay" else "+ Set Home",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = extra.leaf
                                )
                            }
                        }
                    }
                }
                if (!hasWorkShortcut) {
                    item(key = "set_work_pill") {
                        Surface(
                            onClick = { pinPickTarget = "Work" },
                            shape = RoundedCornerShape(999.dp),
                            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
                            border = BorderStroke(1.dp, extra.line),
                            modifier = Modifier.testTag("set_work_pill")
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(Icons.Default.Work, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(13.dp))
                                Text(
                                    text = if (isFil) "+ Trabaho" else "+ Set Work",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                            }
                        }
                    }
                }
                items(quickPills, key = { it.id }) { stop ->
                    Surface(
                        onClick = { onSelectStop(stop) },
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
                        border = BorderStroke(
                            1.dp,
                            if (uiState.selectedStop?.id == stop.id) MaterialTheme.colorScheme.primary else extra.line
                        ),
                        modifier = Modifier.testTag("quick_pill_${stop.id}")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(
                                        Brush.linearGradient(listOf(MorionCrimsonBright, extra.accent))
                                    )
                            )
                            Text(
                                text = stop.name.replace(" Town Center", ""),
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }
                item(key = "pick_on_map_pill") {
                    Surface(
                        onClick = { pinPickTarget = "destination" },
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
                        border = BorderStroke(1.dp, extra.line),
                        modifier = Modifier.testTag("pick_on_map_button")
                    ) {
                        Text(
                            text = if (isFil) "Pin sa Mapa" else "Pick on map",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp)
                        )
                    }
                }
                item(key = "multi_stop_pill") {
                    Surface(
                        onClick = { showMultiStopSheet = true },
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                        modifier = Modifier.testTag("multi_stop_pill_button")
                    ) {
                        Text(
                            text = if (isFil) "Multi-Stop" else "Multi-Stop",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp)
                        )
                    }
                }
                if (uiState.connectionState != CommuterConnectionState.ONLINE) {
                    item(key = "offline_status_pill") {
                        val connLabel = when (uiState.connectionState) {
                            CommuterConnectionState.OFFLINE -> if (isFil) "Offline · Mapa" else "Offline · Maps"
                            CommuterConnectionState.RECONNECTING -> "Reconnecting..."
                            CommuterConnectionState.SYNCHRONIZING -> "Syncing..."
                            CommuterConnectionState.ONLINE -> "Online"
                        }
                        Surface(
                            onClick = onOpenOfflineMaps,
                            shape = RoundedCornerShape(999.dp),
                            color = extra.leafSoft,
                            border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.45f)),
                            modifier = Modifier.testTag("map_offline_status_pill")
                        ) {
                            Text(
                                text = connLabel,
                                style = MaterialTheme.typography.labelMedium,
                                color = extra.leaf,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp)
                            )
                        }
                    }
                }
                item(key = "nearby_pill") {
                    Surface(
                        onClick = { showNearbySheet = true },
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.primaryContainer,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                        modifier = Modifier.testTag("nearby_stops_button")
                    ) {
                        Text(
                            text = if (isFil) "Malapit" else "Nearby",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
                        )
                    }
                }
            }

            // 3D Mode status & category filter bar (only visible when 3D mode is ON)
            AnimatedVisibility(visible = is3DMode) {
                Column(modifier = Modifier.padding(top = 8.dp)) {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.28f)),
                        shadowElevation = 2.dp,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            if (isLoadingBuildings) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(15.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Default.ViewInAr,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                            val statusText = when {
                                zoomLevel < 14.8f -> if (isFil) "Mag-zoom in para makita ang 3D gusali" else "Zoom in to inspect 3D buildings"
                                isLoadingBuildings -> if (isFil) "Kinukuha ang 3D mapa ng gusali..." else "Loading live Marinduque 3D buildings..."
                                buildingError != null -> if (isFil) "Hindi ma-load ang 3D. Pindutin para subukan ulit" else "3D load paused. Tap Retry"
                                filteredBuildings.isEmpty() -> if (isFil) "Walang nakalistang gusali rito — galawin ang mapa" else "No mapped buildings here — pan to any town"
                                else -> if (isFil) "${filteredBuildings.size} 3D · Pindutin ang gusali o bahay" else "${filteredBuildings.size} 3D · Tap any building, shop, or house"
                            }
                            Text(
                                text = statusText,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            if (zoomLevel < 14.8f) {
                                Surface(
                                    onClick = { zoomLevel = 16.8f },
                                    shape = RoundedCornerShape(999.dp),
                                    color = MaterialTheme.colorScheme.primary
                                ) {
                                    Text(
                                        text = "Zoom 3D",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onPrimary,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            } else if (buildingError != null) {
                                Surface(
                                    onClick = { reload3DTick++ },
                                    shape = RoundedCornerShape(999.dp),
                                    color = MaterialTheme.colorScheme.primaryContainer
                                ) {
                                    Text(
                                        text = "Retry",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            } else if (!isLoadingBuildings && filteredBuildings.isEmpty()) {
                                Surface(
                                    onClick = {
                                        buildingFilter = "all"
                                        centerLat = 13.4466
                                        centerLng = 121.8417
                                        zoomLevel = 16.8f
                                    },
                                    shape = RoundedCornerShape(999.dp),
                                    color = MaterialTheme.colorScheme.primaryContainer
                                ) {
                                    Text(
                                        text = "Boac 3D",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(6.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        val filters = listOf(
                            "all" to (if (isFil) "Lahat" else "All 3D"),
                            "business" to (if (isFil) "Negosyo" else "Business"),
                            "house" to (if (isFil) "Bahay" else "Houses"),
                            "civic" to (if (isFil) "Pampubliko" else "Civic")
                        )
                        items(filters, key = { it.first }) { (key, label) ->
                            val active = buildingFilter == key
                            Surface(
                                onClick = { buildingFilter = key },
                                shape = RoundedCornerShape(999.dp),
                                color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface.copy(alpha = 0.94f),
                                border = BorderStroke(
                                    1.dp,
                                    if (active) MaterialTheme.colorScheme.primary else extra.line
                                )
                            ) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
        }

        // 3. Right floating map controls (Fullscreen Expand, 3D Toggle, Zoom, My Location, SANI quick-launch)
        Column(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 10.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Fullscreen / Expand Map toggle button
            Surface(
                onClick = onToggleFullscreen,
                shape = CircleShape,
                color = if (isFullscreen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (isFullscreen) MaterialTheme.colorScheme.primary else extra.line),
                shadowElevation = 4.dp,
                modifier = Modifier
                    .size(48.dp)
                    .testTag("map_fullscreen_toggle_button")
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = if (isFullscreen) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
                        contentDescription = if (isFullscreen) "Exit full screen map" else "Expand full screen map",
                        tint = if (isFullscreen) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
            // 3D Buildings & Model Viewer toggle button
            Surface(
                onClick = {
                    val turningOn = !is3DMode
                    is3DMode = turningOn
                    if (turningOn) {
                        // Ensure free OpenStreetMap street layer is visible beneath 3D buildings
                        if (uiState.userState.preferences.mapStyle != "osm") {
                            onEnsureOsmLayer()
                        }
                        if (zoomLevel < 15.6f) {
                            val target = uiState.selectedStop
                            if (target != null) {
                                centerLat = target.lat
                                centerLng = target.lng
                            } else if (zoomLevel < 12.0f) {
                                centerLat = 13.4466
                                centerLng = 121.8417
                            }
                            zoomLevel = 16.8f
                        }
                    } else {
                        selectedBuilding = null
                        showBuildingViewer = false
                    }
                },
                shape = CircleShape,
                color = if (is3DMode) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (is3DMode) MaterialTheme.colorScheme.primary else extra.line),
                shadowElevation = 4.dp,
                modifier = Modifier
                    .size(48.dp)
                    .testTag("map_3d_toggle_button")
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                    modifier = Modifier.fillMaxSize()
                ) {
                    Icon(
                        imageVector = Icons.Default.ViewInAr,
                        contentDescription = if (is3DMode) "Disable 3D buildings" else "Enable 3D buildings",
                        tint = if (is3DMode) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = "3D",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.ExtraBold,
                        color = if (is3DMode) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                    )
                }
            }

            Surface(
                shape = RoundedCornerShape(24.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, extra.line),
                shadowElevation = 4.dp
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    IconButton(
                        onClick = { zoomLevel = (zoomLevel + 0.8f).coerceAtMost(18.2f) },
                        modifier = Modifier.size(44.dp).testTag("map_zoom_in")
                    ) {
                        Icon(Icons.Default.Add, contentDescription = "Zoom in", modifier = Modifier.size(20.dp))
                    }
                    HorizontalDivider(modifier = Modifier.width(24.dp), color = extra.line)
                    IconButton(
                        onClick = { zoomLevel = (zoomLevel - 0.8f).coerceAtLeast(9.5f) },
                        modifier = Modifier.size(44.dp).testTag("map_zoom_out")
                    ) {
                        Icon(Icons.Default.Remove, contentDescription = "Zoom out", modifier = Modifier.size(20.dp))
                    }
                }
            }

            Surface(
                onClick = {
                    val hasFine = ContextCompat.checkSelfPermission(
                        context, Manifest.permission.ACCESS_FINE_LOCATION
                    ) == PackageManager.PERMISSION_GRANTED
                    val hasCoarse = ContextCompat.checkSelfPermission(
                        context, Manifest.permission.ACCESS_COARSE_LOCATION
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasFine || hasCoarse) {
                        fetchDeviceLocation(context, onUpdateLocation) { lat, lng ->
                            centerLat = lat
                            centerLng = lng
                            zoomLevel = 12.2f
                        }
                    } else {
                        locationLauncher.launch(
                            arrayOf(
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            )
                        )
                    }
                },
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, extra.line),
                shadowElevation = 4.dp,
                modifier = Modifier.size(48.dp).testTag("my_location_button")
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.MyLocation,
                        contentDescription = "My location",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }

            Surface(
                onClick = {
                    if (!uiState.liveMeter.isRunning) {
                        showLiveMeterSetup = true
                    } else {
                        onShowToast("Live GPS Digital Fare Meter is active below")
                    }
                },
                shape = CircleShape,
                color = if (uiState.liveMeter.isRunning) Color(0xFF0D9488) else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (uiState.liveMeter.isRunning) Color(0xFF0D9488) else extra.line),
                shadowElevation = 4.dp,
                modifier = Modifier.size(48.dp).testTag("live_meter_fab")
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.Speed,
                        contentDescription = "Live GPS Digital Fare Meter",
                        tint = if (uiState.liveMeter.isRunning) Color.White else Color(0xFF0D9488),
                        modifier = Modifier.size(22.dp)
                    )
                }
            }

            Surface(
                onClick = onOpenSani,
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primary,
                shadowElevation = 6.dp,
                modifier = Modifier.size(52.dp).testTag("sani_fab")
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.SmartToy,
                        contentDescription = "Ask SANI assistant",
                        tint = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.size(24.dp)
                    )
                }
            }
        }

        // 4. Move-Map Pin Picker OR Bottom contextual panel + subtle attribution
        if (isPickingOnMap) {
            val activeTarget = pinPickTarget
            MapPinPickerOverlay(
                centerLat = centerLat,
                centerLng = centerLng,
                isFil = isFil,
                pinTargetLabel = activeTarget,
                onCancel = { pinPickTarget = null },
                onConfirm = {
                    val pinnedLat = centerLat
                    val pinnedLng = centerLng
                    val target = pinPickTarget
                    pinPickTarget = null
                    val nearest = TripPlannerEngine.nearestStops(
                        GeoPoint("", pinnedLat, pinnedLng),
                        uiState.stops,
                        1
                    ).firstOrNull()
                    val nearLabel = nearest?.let { "Near ${it.first.name}" } ?: "Pinned Marinduque location"
                    if (target != null && target != "destination") {
                        onSaveCustomPlace(target, nearLabel, pinnedLat, pinnedLng)
                    } else {
                        onPlanTrip(uiState.originPoint, GeoPoint(nearLabel, pinnedLat, pinnedLng))
                    }
                },
                modifier = Modifier.fillMaxSize()
            )
        } else {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            if (uiState.userState.preferences.mapStyle == "osm" || uiState.userState.preferences.mapStyle == "satellite") {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.86f),
                    border = BorderStroke(1.dp, extra.line),
                    modifier = Modifier.padding(bottom = 6.dp)
                ) {
                    Text(
                        text = "© Esri · © OpenStreetMap",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                    )
                }
            }
            if (uiState.replayedGpsTrip != null) {
                val trip = uiState.replayedGpsTrip
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                    border = BorderStroke(1.5.dp, Color(0xFF0D9488)),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "RECORDED GPS TRAIL · ${trip.tripCode}",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFF0D9488),
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "${trip.originName} → ${trip.destinationName} (%.2f km)".format(trip.distanceKm),
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        IconButton(onClick = onClearReplayedTrip, modifier = Modifier.size(32.dp)) {
                            Icon(Icons.Default.Close, contentDescription = "Clear recorded trail")
                        }
                    }
                }
            }
            if (uiState.pendingRestorableSession != null && !uiState.liveMeter.isRunning) {
                RestoreTrackingSessionBanner(
                    checkpoint = uiState.pendingRestorableSession,
                    onRestore = onRestoreInterruptedSession,
                    onDiscard = onDiscardInterruptedSession,
                    modifier = Modifier.padding(bottom = 8.dp)
                )
            }
            if (uiState.liveMeter.isRunning) {
                val activeJourneyProgress = remember(
                    uiState.activePlan,
                    uiState.liveMeter.currentLat,
                    uiState.liveMeter.currentLng,
                    uiState.liveMeter.isRunning
                ) {
                    MapLayerManager.computeActiveJourneyProgress(
                        plan = uiState.activePlan,
                        liveLat = uiState.liveMeter.currentLat,
                        liveLng = uiState.liveMeter.currentLng,
                        hasLiveGps = uiState.liveMeter.currentLat != null && uiState.liveMeter.currentLng != null
                    )
                }
                LiveMeterFloatingHud(
                    meter = uiState.liveMeter,
                    journeyProgress = activeJourneyProgress,
                    isFollowingUser = followUserLocation,
                    onPause = onPauseLiveMeter,
                    onResume = onResumeLiveMeter,
                    onToggleSharing = onToggleLiveSharing,
                    onCenterOnMe = {
                        followUserLocation = true
                        uiState.liveMeter.currentLat?.let { centerLat = it }
                        uiState.liveMeter.currentLng?.let { centerLng = it }
                        if (zoomLevel < 14.0f) zoomLevel = 14.6f
                    },
                    onStop = onStopLiveMeter,
                    modifier = Modifier.padding(bottom = 8.dp)
                )
            }
            MapStyleReliabilityBanner(
                activeStyle = MapBaseStyle.fromId(uiState.userState.preferences.mapStyle),
                tileHealth = tileHealth,
                isFil = isFil,
                onRetry = { tileRetryTick++ },
                onFallbackToStreetOrIsland = {
                    val fb = MapLayerManager.resolveFallbackStyle(
                        failedStyleId = uiState.userState.preferences.mapStyle,
                        hasOfflineTiles = uiState.offlineMaps.hasAnyDownloadedMap
                    )
                    onSetMapStyle(fb.id)
                },
                modifier = Modifier.padding(bottom = 6.dp)
            )
            when {
                uiState.activePlan != null && isNavigatingTrip -> {
                    ActiveJourneyNavigationCard(
                        plan = uiState.activePlan,
                        stepIndex = navStepIndex,
                        isFil = isFil,
                        onPrevStep = { if (navStepIndex > 0) navStepIndex-- },
                        onNextStep = {
                            if (navStepIndex < uiState.activePlan.legs.lastIndex) navStepIndex++
                        },
                        onArrive = {
                            isNavigatingTrip = false
                            showArrivalDialog = true
                        },
                        onStopTrip = { isNavigatingTrip = false }
                    )
                }
                uiState.activePlan != null -> {
                    ActiveTripPlanCard(
                        plan = uiState.activePlan,
                        options = uiState.tripOptions,
                        selectedOptionIndex = uiState.selectedOptionIndex,
                        isFil = isFil,
                        onSelectOption = onSelectTripOption,
                        onCompareOptions = { showComparisonSheet = true },
                        onStartTrip = {
                            navStepIndex = 0
                            isNavigatingTrip = true
                        },
                        onStartLiveGps = { showLiveMeterSetup = true },
                        onShare = {
                            val text = TripPlannerEngine.formatShareableTripSteps(uiState.activePlan, isFil)
                            sharePlainText(context, text, "MoryonGo Jeepney Route")
                        },
                        onSwap = onSwapOriginDest,
                        onSave = onSaveActiveTrip,
                        onClear = onClearPlan
                    )
                }
                uiState.planMessage != null -> {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = "Trip planner",
                                    style = MaterialTheme.typography.titleMedium,
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(onClick = onClearPlan, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Default.Close, contentDescription = "Dismiss")
                                }
                            }
                            Text(
                                text = uiState.planMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
                highlightedRoute != null -> {
                    HighlightedRouteCard(
                        route = highlightedRoute,
                        stops = uiState.stops,
                        fareType = uiState.userState.preferences.fareType,
                        onPlanRoute = {
                            val first = uiState.stops.firstOrNull { it.id == highlightedRoute.stopIds.firstOrNull() }
                            val last = uiState.stops.firstOrNull { it.id == highlightedRoute.stopIds.lastOrNull() }
                            if (first != null && last != null) {
                                onPlanTrip(
                                    GeoPoint(first.name, first.lat, first.lng),
                                    GeoPoint(last.name, last.lat, last.lng)
                                )
                            }
                        },
                        onClear = onClearPlan
                    )
                }
                selectedBuilding != null -> {
                    val b = selectedBuilding!!
                    SelectedBuildingCard(
                        building = b,
                        isFil = isFil,
                        onInspect3D = { showBuildingViewer = true },
                        onDirections = {
                            onPlanTrip(uiState.originPoint, GeoPoint(b.name, b.centerLat, b.centerLng))
                            selectedBuilding = null
                        },
                        onDismiss = { selectedBuilding = null }
                    )
                }
                uiState.selectedPlace != null -> {
                    val pl = uiState.selectedPlace
                    val isAlreadySaved = uiState.userState.savedPlaces.any {
                        it.name.equals(pl.name, ignoreCase = true) ||
                            (kotlin.math.abs(it.lat - pl.lat) < 0.0005 && kotlin.math.abs(it.lng - pl.lng) < 0.0005)
                    }
                    SelectedPlaceBottomCard(
                        place = pl,
                        isFil = isFil,
                        isSaved = isAlreadySaved,
                        onViewOnMap = {
                            centerLat = pl.lat
                            centerLng = pl.lng
                            zoomLevel = 16.0f
                        },
                        onNavigateHere = {
                            onPlanTrip(uiState.originPoint, GeoPoint(pl.name, pl.lat, pl.lng))
                            onSelectPlace(null)
                        },
                        onToggleSave = {
                            onSaveCustomPlace(pl.name, "${pl.municipality}, Marinduque", pl.lat, pl.lng)
                        },
                        onShare = {
                            val msg = buildString {
                                append("MoryonGo · ${pl.name} (${pl.category.titleEn})")
                                if (pl.municipality.isNotBlank()) append("\n${pl.municipality}, Marinduque")
                                if (pl.address.isNotBlank()) append("\n${pl.address}")
                                append("\nLocation: %.5f, %.5f".format(pl.lat, pl.lng))
                                append("\nStatus: ${pl.verificationStatus.labelEn} (${pl.dataSource})")
                            }
                            sharePlainText(context, msg, pl.name)
                        },
                        onReportIssue = { reportingPlace = pl },
                        onDismiss = { onSelectPlace(null) }
                    )
                }
                uiState.selectedStop != null -> {
                    SelectedStopCard(
                        stop = uiState.selectedStop,
                        routes = uiState.routes.filter { uiState.selectedStop.id in it.stopIds },
                        userLocation = uiState.userLocation,
                        onDirections = { onPlanTripToStop(uiState.selectedStop) },
                        onShareStop = {
                            val s = uiState.selectedStop
                            val routeList = uiState.routes.filter { s.id in it.stopIds }.joinToString(", ") { it.code }
                            val msg = "MoryonGo · ${s.name} (${s.barangay}, Marinduque)" +
                                (if (routeList.isNotBlank()) "\nJeepney routes: $routeList" else "") +
                                "\nLocation: %.5f, %.5f".format(s.lat, s.lng)
                            sharePlainText(context, msg, s.name)
                        },
                        onSavePlace = { onSavePlace(uiState.selectedStop.name, uiState.selectedStop) },
                        onDismiss = { onSelectStop(null) }
                    )
                }
                else -> {
                    if (!isFullscreen) {
                        MoryonCard(
                            onClick = { showTripSheet = true },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("search_destination_cta")
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(34.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(
                                            Brush.linearGradient(listOf(MorionCrimsonBright, MorionCrimson))
                                        ),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Place,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                                Text(
                                    text = if (isFil) "Magplano ng biyahe" else "Where are you headed?",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = MaterialTheme.colorScheme.primaryContainer
                                ) {
                                    Text(
                                        text = if (isFil) "Hanapin" else "Plan",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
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

    // Trip Planner Modal Sheet
    if (showTripSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showTripSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            TripPlannerSheetContent(
                stops = uiState.stops,
                initialOrigin = uiState.originPoint,
                recentSearches = uiState.recentSearches,
                isFil = isFil,
                onSelectRecent = { recent ->
                    showTripSheet = false
                    onPlanTrip(uiState.originPoint, recent)
                },
                onRemoveRecent = onRemoveRecentSearch,
                onPickOnMap = {
                    showTripSheet = false
                    pinPickTarget = "destination"
                },
                onOpenMultiStop = {
                    showTripSheet = false
                    showMultiStopSheet = true
                },
                onPlan = { from, to ->
                    showTripSheet = false
                    onPlanTrip(from, to)
                }
            )
        }
    }

    // Phase 5: Alternative Route Comparison Sheet
    if (showComparisonSheet && uiState.tripOptions.isNotEmpty()) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showComparisonSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            RouteComparisonSheetContent(
                options = uiState.tripOptions,
                selectedIndex = uiState.selectedOptionIndex,
                isFil = isFil,
                onSelectOption = { idx ->
                    onSelectTripOption(idx)
                    showComparisonSheet = false
                },
                onClose = { showComparisonSheet = false }
            )
        }
    }

    // Phase 5: Multi-Stop Journey Planner Sheet
    if (showMultiStopSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showMultiStopSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            MultiStopJourneyPlannerSheet(
                stops = uiState.stops,
                initialOrigin = uiState.originPoint,
                activeJourney = uiState.multiStopJourney,
                isFil = isFil,
                onPlanMultiStop = onPlanMultiStop,
                onClose = { showMultiStopSheet = false }
            )
        }
    }

    // Upgraded Map Type & Commuter Layers Modal Sheet
    if (showLayerSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        val verifiedHubsCount = remember(uiState.stops, uiState.transportTerminals) {
            MapLayerManager.collectVerifiedHubs(uiState.stops, uiState.transportTerminals).size
        }
        ModalBottomSheet(
            onDismissRequest = { showLayerSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            UpgradedMapLayersSheetContent(
                currentStyleId = uiState.userState.preferences.mapStyle,
                isFil = isFil,
                layerVisibility = uiState.mapLayers,
                satelliteLabelsEnabled = uiState.satelliteLabelsEnabled,
                tileHealth = tileHealth,
                offlineMaps = uiState.offlineMaps,
                stopsCount = uiState.stops.size,
                routes = uiState.routes,
                verifiedHubsCount = verifiedHubsCount,
                savedPlacesCount = uiState.userState.savedPlaces.size,
                liveBeaconsCount = (uiState.liveTrackingSessions.filter { it.status != "ended" }.map { it.userId } +
                    uiState.liveGpsVehicles.map { it.userId }).toSet().size,
                hasActiveJourney = uiState.activePlan != null || uiState.liveMeter.isRunning,
                municipalityBoundaries = uiState.municipalityBoundaries,
                isLoadingBoundaries = uiState.isLoadingMunicipalityBoundaries,
                stops = uiState.stops,
                places = uiState.places,
                isLoadingPlaces = uiState.isLoadingPlaces,
                environmentFeatures = uiState.environmentFeatures,
                isLoadingEnvironment = uiState.isLoadingEnvironment,
                buildings = buildings,
                onSelectStyle = { style ->
                    onSetMapStyle(style)
                    if (!MapBaseStyle.fromId(style).supports3DBuildings && is3DMode) {
                        is3DMode = false
                    }
                },
                onToggleSatelliteLabels = onToggleSatelliteLabels,
                onToggleLayer = onToggleMapLayer,
                onClearOptionalLayers = onClearOptionalLayers,
                onRestoreDefaults = onRestoreDefaultMapSettings,
                onOpenPlacesDirectory = {
                    showLayerSheet = false
                    showPlacesDirectorySheet = true
                    if (uiState.places.size <= uiState.stops.size) {
                        onLoadPlacesForArea(centerLat, centerLng, true)
                    }
                },
                onLoadPlacesHere = {
                    onLoadPlacesForArea(centerLat, centerLng, zoomLevel < 12.2f)
                    onShowToast("Loading real OpenStreetMap places for this Marinduque area...")
                },
                onZoomToBarangay = { brgy ->
                    val matchedStop = uiState.stops.firstOrNull {
                        it.barangay.contains(brgy.name, ignoreCase = true) ||
                            it.name.contains(brgy.name, ignoreCase = true)
                    }
                    val target = if (matchedStop != null) {
                        GeoPoint("${brgy.name}, ${brgy.municipality}", matchedStop.lat, matchedStop.lng)
                    } else {
                        val center = MarinduqueMunicipalityCenters.centers[brgy.municipality] ?: (13.395 to 121.955)
                        GeoPoint("${brgy.name} (${brgy.municipality} area)", center.first, center.second)
                    }
                    focusedBarangayLabel = target.name to target
                    centerLat = target.lat
                    centerLng = target.lng
                    zoomLevel = if (matchedStop != null) 14.0f else 12.2f
                    showLayerSheet = false
                    onShowToast(
                        if (matchedStop != null) "Centered on Brgy. ${brgy.name}, ${brgy.municipality}"
                        else "Brgy. ${brgy.name} · showing ${brgy.municipality} center (boundary polygon not yet in dataset)"
                    )
                },
                onZoomToMunicipality = { muni ->
                    centerLat = muni.centerLat
                    centerLng = muni.centerLng
                    zoomLevel = 12.2f
                    showLayerSheet = false
                    onShowToast("${muni.name} · ${muni.barangayCount} PSGC barangays")
                },
                onOpenOfflineMaps = {
                    showLayerSheet = false
                    onOpenOfflineMaps()
                },
                onRetryTiles = { tileRetryTick++ }
            )
        }
    }

    // Marinduque Places & Establishments Directory Modal Sheet
    if (showPlacesDirectorySheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showPlacesDirectorySheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            PlacesDirectorySheetContent(
                places = uiState.places,
                isFil = isFil,
                isLoading = uiState.isLoadingPlaces,
                errorMessage = uiState.placesError,
                onRefreshIslandPlaces = { onLoadPlacesForArea(centerLat, centerLng, true) },
                onSelectPlace = { pl ->
                    showPlacesDirectorySheet = false
                    onSelectStop(null)
                    selectedBuilding = null
                    onSelectPlace(pl)
                    centerLat = pl.lat
                    centerLng = pl.lng
                    zoomLevel = 15.2f
                }
            )
        }
    }

    // Community Place Correction / Report Dialog
    reportingPlace?.let { targetPlace ->
        PlaceCorrectionDialog(
            place = targetPlace,
            isFil = isFil,
            onDismiss = { reportingPlace = null },
            onSubmit = { issueType, pName, pAddr, pHours, pContact, notes ->
                onSubmitPlaceCorrection(targetPlace, issueType, pName, pAddr, pHours, pContact, notes)
                reportingPlace = null
            }
        )
    }

    // Live Marinduque Weather & Commute Advisory Sheet
    if (showWeatherSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showWeatherSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            WeatherAdvisorySheetContent(
                weather = uiState.weather,
                isFil = isFil
            )
        }
    }

    // Trip Arrival Summary Dialog (with Report Ride / Overcharging link)
    if (showArrivalDialog && uiState.activePlan != null) {
        TripArrivalDialog(
            plan = uiState.activePlan,
            isFil = isFil,
            onReportRide = {
                showArrivalDialog = false
                onOpenReportRide()
            },
            onDone = {
                showArrivalDialog = false
                onClearPlan()
            }
        )
    }

    if (showLiveMeterSetup) {
        LiveMeterSetupSheet(
            fareType = uiState.userState.preferences.fareType,
            driverProfile = uiState.driverProfile,
            defaultMunicipality = MarinduqueMunicipalityCenters.nearestMunicipality(centerLat, centerLng),
            initialDestinationName = uiState.destinationPoint?.name
                ?: uiState.activePlan?.toName.orEmpty(),
            savedPermission = uiState.trackingPermission,
            onStart = { cfg ->
                showLiveMeterSetup = false
                val hasFine = ContextCompat.checkSelfPermission(
                    context, Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                val hasCoarse = ContextCompat.checkSelfPermission(
                    context, Manifest.permission.ACCESS_COARSE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                val needsNotif = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    ContextCompat.checkSelfPermission(
                        context, Manifest.permission.POST_NOTIFICATIONS
                    ) != PackageManager.PERMISSION_GRANTED
                if ((hasFine || hasCoarse) && !needsNotif) {
                    onStartLiveMeter(cfg)
                } else {
                    pendingMeterConfig = cfg
                    val perms = buildList {
                        add(Manifest.permission.ACCESS_FINE_LOCATION)
                        add(Manifest.permission.ACCESS_COARSE_LOCATION)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            add(Manifest.permission.POST_NOTIFICATIONS)
                        }
                    }.toTypedArray()
                    meterPermissionLauncher.launch(perms)
                }
            },
            onDismiss = { showLiveMeterSetup = false }
        )
    }

    uiState.lastCompletedMeterSnapshot?.let { completed ->
        CompletedMeterSummaryDialog(
            snapshot = completed,
            onDismiss = onDismissCompletedMeter
        )
    }

    // Nearby Stops Modal Sheet
    if (showNearbySheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        val nearby = remember(uiState.userLocation, uiState.stops) {
            TripPlannerEngine.nearestStops(uiState.userLocation, uiState.stops, 8)
        }
        ModalBottomSheet(
            onDismissRequest = { showNearbySheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 28.dp)
            ) {
                Text(
                    text = if (isFil) "Malapit na sakayan" else "Nearby stops & terminals",
                    style = MaterialTheme.typography.headlineSmall
                )
                Text(
                    text = "Distance from ${uiState.userLocation.name}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(12.dp))
                LazyColumn(
                    modifier = Modifier.heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(nearby, key = { it.first.id }) { (stop, km) ->
                        MoryonCard(
                            onClick = {
                                showNearbySheet = false
                                onSelectStop(stop)
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(stop.name, style = MaterialTheme.typography.titleSmall)
                                    Text(
                                        "${stop.barangay} · ${stop.kind.replaceFirstChar { it.uppercase() }}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Text(
                                    text = if (km < 1.0) "${(km * 1000).roundToInt()} m" else "%.1f km".format(km),
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    // Interactive 3D Building / Business / House Model Viewer Modal Sheet
    if (showBuildingViewer && selectedBuilding != null) {
        val b = selectedBuilding!!
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showBuildingViewer = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Building3DViewerSheetContent(
                building = b,
                isFil = isFil,
                onDirections = {
                    showBuildingViewer = false
                    onPlanTrip(uiState.originPoint, GeoPoint(b.name, b.centerLat, b.centerLng))
                },
                onSavePlace = {
                    onSavePlace(
                        b.name,
                        Stop(
                            id = "osm_${b.id.replace("/", "_")}",
                            name = b.name,
                            barangay = b.address,
                            lat = b.centerLat,
                            lng = b.centerLng,
                            kind = b.category.label.lowercase()
                        )
                    )
                },
                onClose = { showBuildingViewer = false }
            )
        }
    }
}

@Composable
private fun SelectedBuildingCard(
    building: OsmBuilding,
    isFil: Boolean,
    onInspect3D: () -> Unit,
    onDirections: () -> Unit,
    onDismiss: () -> Unit
) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${(if (isFil) building.category.filLabel else building.category.label).uppercase()} · 3D MODEL",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = building.name,
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${building.subType} · ${building.levels} fl · ${building.areaSqM.roundToInt().coerceAtLeast(1)} m²",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(onClick = onDismiss, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Default.Close, contentDescription = "Close building card")
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CrimsonGradientButton(
                    text = if (isFil) "Buksan ang 3D Model" else "Inspect 3D Model",
                    onClick = onInspect3D,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("open_3d_model_button")
                )
                OutlinedButton(
                    onClick = onDirections,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.height(48.dp)
                ) {
                    Text(if (isFil) "Ruta" else "Directions")
                }
            }
        }
    }
}

@Composable
private fun SelectedStopCard(
    stop: Stop,
    routes: List<TransitRoute>,
    userLocation: GeoPoint,
    onDirections: () -> Unit,
    onShareStop: () -> Unit = {},
    onSavePlace: () -> Unit,
    onDismiss: () -> Unit
) {
    val km = GeoMath.roadApproxKm(userLocation.lat, userLocation.lng, stop.lat, stop.lng)
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stop.kind.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = stop.name,
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "${stop.barangay} · %.1f km away".format(km),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                IconButton(onClick = onDismiss, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Default.Close, contentDescription = "Close stop card")
                }
            }

            if (routes.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(routes, key = { it.id }) { route ->
                        RouteCodePill(code = route.code, hexColor = route.color)
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CrimsonGradientButton(
                    text = "Plan jeepney trip",
                    onClick = onDirections,
                    modifier = Modifier.weight(1f).testTag("stop_plan_trip_button")
                )
                OutlinedButton(
                    onClick = onShareStop,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.height(48.dp).testTag("stop_share_button")
                ) {
                    Icon(Icons.Default.Share, contentDescription = "Share stop", modifier = Modifier.size(18.dp))
                }
                OutlinedButton(
                    onClick = onSavePlace,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.height(48.dp).testTag("stop_save_place_button")
                ) {
                    Icon(Icons.Default.BookmarkBorder, contentDescription = "Save place", modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

@Composable
private fun HighlightedRouteCard(
    route: TransitRoute,
    stops: List<Stop>,
    fareType: String,
    onPlanRoute: () -> Unit,
    onClear: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val routeStops = route.stopIds.mapNotNull { id -> stops.firstOrNull { it.id == id } }
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                RouteCodePill(code = route.code, hexColor = route.color)
                Spacer(Modifier.width(8.dp))
                Text(
                    text = route.name,
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                IconButton(onClick = onClear, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Default.Close, contentDescription = "Clear route")
                }
            }
            Spacer(Modifier.height(4.dp))
            val observedFare = GeoMath.applyObservedFare(route.fareRegular, fareType)
            val fareText = if (observedFare != null) {
                "Observed: ${GeoMath.formatPeso(observedFare)}"
            } else {
                route.fareNote.ifBlank { "Confirm fare with driver" }
            }
            Text(
                text = "%.1f km · %s".format(route.distanceKm, fareText),
                style = MaterialTheme.typography.bodySmall,
                color = extra.leaf,
                fontWeight = FontWeight.SemiBold
            )
            if (routeStops.isNotEmpty()) {
                Text(
                    text = routeStops.joinToString(" → ") { it.name },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp)
                )
            }
            Spacer(Modifier.height(10.dp))
            CrimsonGradientButton(
                text = "Show trip breakdown",
                onClick = onPlanRoute,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

@Composable
private fun ActiveTripPlanCard(
    plan: TripPlan,
    options: List<TripPlanOption> = emptyList(),
    selectedOptionIndex: Int = 0,
    isFil: Boolean = false,
    onSelectOption: (Int) -> Unit = {},
    onCompareOptions: () -> Unit = {},
    onStartTrip: () -> Unit = {},
    onStartLiveGps: () -> Unit = {},
    onShare: () -> Unit = {},
    onSwap: () -> Unit,
    onSave: () -> Unit,
    onClear: () -> Unit
) {
    val extra = LocalMoryonColors.current
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${plan.fromName} → ${plan.toName}",
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = GeoMath.formatMinutes(plan.totalMinutes),
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = GeoMath.formatPlanFare(plan),
                            style = MaterialTheme.typography.labelLarge,
                            color = if (!plan.hasUnverifiedFare && plan.totalFare != null) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = if (plan.transfers == 0) "Direct" else "${plan.transfers} transfer",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                IconButton(onClick = onShare, modifier = Modifier.size(34.dp).testTag("share_trip_button")) {
                    Icon(Icons.Default.Share, contentDescription = "Share route steps", modifier = Modifier.size(19.dp))
                }
                IconButton(onClick = onSwap, modifier = Modifier.size(34.dp).testTag("swap_trip_button")) {
                    Icon(Icons.Default.SwapVert, contentDescription = "Swap origin and destination", modifier = Modifier.size(19.dp))
                }
                IconButton(onClick = onSave, modifier = Modifier.size(34.dp).testTag("save_trip_button")) {
                    Icon(Icons.Default.BookmarkBorder, contentDescription = "Save trip", modifier = Modifier.size(19.dp))
                }
                IconButton(onClick = onClear, modifier = Modifier.size(34.dp).testTag("clear_trip_button")) {
                    Icon(Icons.Default.Close, contentDescription = "Clear trip", modifier = Modifier.size(19.dp))
                }
            }

            // Smart Route Option Pills + Compare Sheet Trigger
            if (options.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(options.indices.toList(), key = { "opt_$it" }) { idx ->
                        val opt = options[idx]
                        val selected = idx == selectedOptionIndex
                        Surface(
                            onClick = { onSelectOption(idx) },
                            shape = RoundedCornerShape(999.dp),
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                            border = BorderStroke(1.dp, if (selected) MaterialTheme.colorScheme.primary else extra.line),
                            modifier = Modifier.testTag("route_option_pill_$idx")
                        ) {
                            Text(
                                text = "${if (isFil) opt.filTag else opt.tag} · ${GeoMath.formatMinutes(opt.plan.totalMinutes)}",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                    item(key = "compare_routes_pill") {
                        Surface(
                            onClick = onCompareOptions,
                            shape = RoundedCornerShape(999.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f)),
                            modifier = Modifier.testTag("compare_routes_button")
                        ) {
                            Text(
                                text = if (isFil) "Ihambing (${options.size})" else "Compare (${options.size})",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(8.dp))
            HorizontalDivider(color = extra.line)
            Spacer(Modifier.height(8.dp))

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                plan.legs.forEach { leg ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        if (leg.type == "walk") {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.surfaceVariant),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.DirectionsWalk,
                                    contentDescription = "Walk",
                                    modifier = Modifier.size(18.dp),
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Walk to ${leg.toName}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = "${(leg.distanceKm * 1000).roundToInt()} m · ${GeoMath.formatMinutes(leg.minutes)}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        } else {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(parseHexColor(leg.color ?: "#b3122c")),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.DirectionsBus,
                                    contentDescription = "Jeepney",
                                    modifier = Modifier.size(18.dp),
                                    tint = Color.White
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    RouteCodePill(
                                        code = leg.routeCode ?: "PUJ",
                                        hexColor = leg.color ?: "#b3122c"
                                    )
                                    Text(
                                        text = leg.routeName ?: "",
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Text(
                                    text = "${leg.fromName} → ${leg.toName} · %.1f km".format(leg.distanceKm),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                if (leg.fare == null && !leg.fareNote.isNullOrBlank()) {
                                    Text(
                                        text = leg.fareNote,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    text = leg.fare?.let { GeoMath.formatPeso(it) } ?: "Ask driver",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (leg.fare != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Text(
                                    text = if (leg.fare != null) "Observed" else "Unfixed",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (leg.fare != null) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CrimsonGradientButton(
                    text = if (isFil) "Simulan ang Biyahe" else "Start Trip",
                    onClick = onStartTrip,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("start_trip_button")
                )
                OutlinedButton(
                    onClick = onStartLiveGps,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .height(48.dp)
                        .testTag("start_live_gps_from_trip_button")
                ) {
                    Icon(
                        imageVector = Icons.Default.Speed,
                        contentDescription = "Start Live GPS Tracking",
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(5.dp))
                    Text(if (isFil) "Live GPS" else "Live GPS")
                }
            }
        }
    }
}

@Composable
private fun TripPlannerSheetContent(
    stops: List<Stop>,
    initialOrigin: GeoPoint,
    recentSearches: List<GeoPoint> = emptyList(),
    isFil: Boolean = false,
    onSelectRecent: (GeoPoint) -> Unit = {},
    onRemoveRecent: (String) -> Unit = {},
    onPickOnMap: () -> Unit = {},
    onOpenMultiStop: () -> Unit = {},
    onPlan: (GeoPoint, GeoPoint) -> Unit
) {
    val extra = LocalMoryonColors.current
    var selectedOrigin by remember {
        mutableStateOf(stops.firstOrNull { it.name == initialOrigin.name } ?: stops.firstOrNull { it.id == "boac" } ?: stops.firstOrNull())
    }
    var selectedDest by remember {
        mutableStateOf(stops.firstOrNull { it.id == "balanacan" && it.id != selectedOrigin?.id } ?: stops.lastOrNull())
    }
    var pickingOrigin by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 28.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Magplano ng biyahe sa Marinduque" else "Plan a Marinduque trip",
                    style = MaterialTheme.typography.headlineSmall
                )
                Text(
                    text = if (isFil) "Pumili ng sakayan at destinasyon" else "Choose your origin and destination stop or landmark",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Surface(
                onClick = onOpenMultiStop,
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.primaryContainer,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                modifier = Modifier.testTag("trip_sheet_multi_stop_button")
            ) {
                Text(
                    text = "Multi-Stop",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                )
            }
        }

        if (recentSearches.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Text(
                text = if (isFil) "Kamakailang hinanap" else "Recent Searches",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(6.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(recentSearches, key = { "rec_${it.name}" }) { recent ->
                    Surface(
                        onClick = { onSelectRecent(recent) },
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        border = BorderStroke(1.dp, extra.line),
                        modifier = Modifier.testTag("recent_search_${recent.name}")
                    ) {
                        Row(
                            modifier = Modifier.padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(
                                text = recent.name,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Icon(
                                imageVector = Icons.Default.Close,
                                contentDescription = "Remove ${recent.name}",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier
                                    .size(15.dp)
                                    .clickable { onRemoveRecent(recent.name) }
                            )
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Surface(
                onClick = { pickingOrigin = true },
                modifier = Modifier.weight(1f).testTag("picker_origin_tab"),
                shape = RoundedCornerShape(14.dp),
                color = if (pickingOrigin) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                border = BorderStroke(1.dp, if (pickingOrigin) MaterialTheme.colorScheme.primary else extra.line)
            ) {
                Column(modifier = Modifier.padding(10.dp)) {
                    Text("FROM", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                    Text(
                        text = selectedOrigin?.name ?: "Select origin",
                        style = MaterialTheme.typography.titleSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            Surface(
                onClick = { pickingOrigin = false },
                modifier = Modifier.weight(1f).testTag("picker_dest_tab"),
                shape = RoundedCornerShape(14.dp),
                color = if (!pickingOrigin) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                border = BorderStroke(1.dp, if (!pickingOrigin) MaterialTheme.colorScheme.primary else extra.line)
            ) {
                Column(modifier = Modifier.padding(10.dp)) {
                    Text("TO", style = MaterialTheme.typography.labelSmall, color = extra.leaf)
                    Text(
                        text = selectedDest?.name ?: "Select destination",
                        style = MaterialTheme.typography.titleSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))
        Text(
            text = if (pickingOrigin) "Select starting point" else "Select destination",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.height(6.dp))

        LazyColumn(
            modifier = Modifier.heightIn(max = 260.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            items(stops, key = { it.id }) { stop ->
                val active = if (pickingOrigin) selectedOrigin?.id == stop.id else selectedDest?.id == stop.id
                Surface(
                    onClick = {
                        if (pickingOrigin) {
                            selectedOrigin = stop
                            pickingOrigin = false
                        } else {
                            selectedDest = stop
                        }
                    },
                    shape = RoundedCornerShape(12.dp),
                    color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, if (active) MaterialTheme.colorScheme.primary else extra.line)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(stop.name, style = MaterialTheme.typography.titleSmall)
                            Text(
                                "${stop.barangay} · ${stop.kind}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        if (active) {
                            Text(
                                text = "Selected",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = onPickOnMap,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .height(48.dp)
                    .testTag("planner_pick_on_map_button")
            ) {
                Icon(Icons.Default.Place, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Pick on map")
            }
            CrimsonGradientButton(
                text = "Find jeepney route",
                enabled = selectedOrigin != null && selectedDest != null && selectedOrigin?.id != selectedDest?.id,
                onClick = {
                    val o = selectedOrigin ?: return@CrimsonGradientButton
                    val d = selectedDest ?: return@CrimsonGradientButton
                    onPlan(GeoPoint(o.name, o.lat, o.lng), GeoPoint(d.name, d.lat, d.lng))
                },
                modifier = Modifier.weight(1f).testTag("confirm_plan_trip_button")
            )
        }
    }
}

@SuppressLint("MissingPermission")
private fun fetchDeviceLocation(
    context: Context,
    onUpdateLocation: (Double, Double, String) -> Unit,
    onMoveCamera: (Double, Double) -> Unit
) {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    val loc = runCatching {
        lm?.getLastKnownLocation(LocationManager.GPS_PROVIDER)
            ?: lm?.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
    }.getOrNull()

    // Check if device GPS is inside Marinduque bounding box; otherwise center cleanly on Boac Town Center
    if (loc != null && loc.latitude in 13.15..13.65 && loc.longitude in 121.70..122.25) {
        onUpdateLocation(loc.latitude, loc.longitude, "My GPS location")
        onMoveCamera(loc.latitude, loc.longitude)
    } else {
        onUpdateLocation(13.44661, 121.84173, "Boac Town Center")
        onMoveCamera(13.44661, 121.84173)
    }
}

private fun sharePlainText(context: Context, text: String, subject: String) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, subject)
        putExtra(Intent.EXTRA_TEXT, text)
    }
    runCatching {
        context.startActivity(Intent.createChooser(intent, subject))
    }
}
