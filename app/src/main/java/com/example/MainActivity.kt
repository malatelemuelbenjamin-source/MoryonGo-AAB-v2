package com.example

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Route
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.credentials.CredentialManager
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.example.data.GeoPoint
import com.example.data.MoryonCloudRepository
import com.example.data.MoryonRepository
import com.example.data.Stop
import com.example.ui.MoryonViewModel
import com.example.ui.auth.MoryonAuthScreen
import com.example.ui.auth.signOutFromGoogle
import com.example.ui.community.CommunityScreen
import com.example.ui.map.MapScreen
import com.example.ui.more.DriverPortalScreen
import com.example.ui.more.FareGuideScreen
import com.example.ui.more.InfoPageScreen
import com.example.ui.more.LiveGpsMonitorScreen
import com.example.ui.more.MoreScreen
import com.example.ui.more.OfflineMapsScreen
import com.example.ui.more.ReportIssueScreen
import com.example.ui.more.ReportRideScreen
import com.example.ui.more.SaniScreen
import com.example.ui.routes.RoutesScreen
import com.example.ui.saved.SavedScreen
import com.example.ui.theme.MoryonGoTheme
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.serialization.Serializable

@Serializable data object MapDest
@Serializable data object RoutesDest
@Serializable data object CommunityDest
@Serializable data object SavedDest
@Serializable data object MoreDest
@Serializable data object LiveGpsMonitorDest
@Serializable data object OfflineMapsDest
@Serializable data object DriverPortalDest
@Serializable data object FareGuideDest
@Serializable data object SaniDest
@Serializable data object ReportRideDest
@Serializable data object ReportIssueDest
@Serializable data class InfoDest(val topic: String)

private data class TopTab(
    val route: Any,
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val tag: String
)

private fun FirebaseAuth.authStateFlow(): Flow<FirebaseUser?> = callbackFlow {
    val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
        trySend(firebaseAuth.currentUser)
    }
    addAuthStateListener(listener)
    awaitClose { removeAuthStateListener(listener) }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MoryonGoRoot()
        }
    }
}

@Composable
fun MoryonGoRoot(auth: FirebaseAuth = Firebase.auth) {
    val authFlow = remember(auth) { auth.authStateFlow() }
    val currentUser by authFlow.collectAsStateWithLifecycle(initialValue = auth.currentUser)
    val user = currentUser

    if (user == null) {
        MoryonGoTheme {
            MoryonAuthScreen(onAuthSuccess = {})
        }
    } else {
        val uid = user.uid
        val displayName = user.displayName.orEmpty().ifBlank {
            user.email?.substringBefore("@").orEmpty().ifBlank { "Marinduque Commuter" }
        }
        val email = user.email.orEmpty()

        // Key composition and ViewModel by uid so sign-out / account switch disposes listeners cleanly
        key(uid) {
            val viewModel: MoryonViewModel = viewModel(
                key = uid,
                factory = viewModelFactory {
                    initializer {
                        val app = checkNotNull(this[APPLICATION_KEY]) {
                            "APPLICATION_KEY missing from CreationExtras"
                        }
                        val databaseId = app.getString(R.string.firestore_database_id)
                        MoryonViewModel(
                            appContext = app,
                            localRepository = MoryonRepository(app),
                            cloudRepositoryFactory = {
                                MoryonCloudRepository(FirebaseFirestore.getInstance(databaseId))
                            },
                            currentUserId = uid,
                            initialDisplayName = displayName,
                            initialEmail = email
                        )
                    }
                }
            )
            MoryonGoApp(viewModel = viewModel)
        }
    }
}

@Composable
fun MoryonGoApp(viewModel: MoryonViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val prefs = uiState.userState.preferences
    val context = LocalContext.current
    val lifecycleScope = LocalLifecycleOwner.current.lifecycleScope
    val credentialManager = remember(context) { lazy { CredentialManager.create(context) } }

    MoryonGoTheme(
        themeMode = prefs.themeMode,
        textScale = prefs.textScale,
        highContrast = prefs.highContrast
    ) {
        val navController = rememberNavController()
        val snackbarHostState = remember { SnackbarHostState() }
        val backStackEntry by navController.currentBackStackEntryAsState()
        val currentDestination = backStackEntry?.destination

        LaunchedEffect(uiState.snackbarMessage) {
            val msg = uiState.snackbarMessage
            if (!msg.isNullOrBlank()) {
                snackbarHostState.showSnackbar(msg)
                viewModel.clearSnackbar()
            }
        }

        val tabs = remember {
            listOf(
                TopTab(MapDest, "Map", Icons.Filled.Map, Icons.Outlined.Map, "nav_map"),
                TopTab(RoutesDest, "Routes", Icons.Filled.Route, Icons.Outlined.Route, "nav_routes"),
                TopTab(CommunityDest, "Community", Icons.Filled.Forum, Icons.Outlined.Forum, "nav_community"),
                TopTab(SavedDest, "Saved", Icons.Filled.Bookmark, Icons.Outlined.BookmarkBorder, "nav_saved"),
                TopTab(MoreDest, "More", Icons.Filled.MoreHoriz, Icons.Outlined.MoreHoriz, "nav_more")
            )
        }

        var isMapFullscreen by remember { mutableStateOf(false) }
        var isOffline by remember { mutableStateOf(false) }
        DisposableEffect(context) {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            fun checkOnline(): Boolean {
                val net = cm?.activeNetwork ?: return false
                val caps = cm.getNetworkCapabilities(net) ?: return false
                return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            }
            isOffline = !checkOnline()
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) { isOffline = false }
                override fun onLost(network: Network) { isOffline = !checkOnline() }
            }
            runCatching { cm?.registerDefaultNetworkCallback(callback) }
            onDispose {
                runCatching { cm?.unregisterNetworkCallback(callback) }
            }
        }
        LaunchedEffect(isOffline) {
            viewModel.setNetworkOnline(!isOffline)
        }
        var pendingPinTarget by remember { mutableStateOf<String?>(null) }
        var openMeterSetupOnMap by remember { mutableStateOf(false) }
        val isOnMapTab = currentDestination == null || currentDestination.hasRoute<MapDest>()
        LaunchedEffect(isOnMapTab) {
            if (!isOnMapTab && isMapFullscreen) {
                isMapFullscreen = false
            }
        }

        val showBottomBar = !isMapFullscreen && (currentDestination == null ||
            currentDestination.hasRoute<MapDest>() ||
            currentDestination.hasRoute<RoutesDest>() ||
            currentDestination.hasRoute<CommunityDest>() ||
            currentDestination.hasRoute<SavedDest>() ||
            currentDestination.hasRoute<MoreDest>())

        fun navigateTopTab(route: Any) {
            navController.navigate(route) {
                popUpTo(navController.graph.findStartDestination().id) {
                    saveState = true
                }
                launchSingleTop = true
                restoreState = true
            }
        }

        Scaffold(
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            bottomBar = {
                if (showBottomBar) {
                    NavigationBar(
                        containerColor = MaterialTheme.colorScheme.surface
                    ) {
                        tabs.forEach { tab ->
                            val selected = when (tab.route) {
                                MapDest -> currentDestination?.hasRoute<MapDest>() == true
                                RoutesDest -> currentDestination?.hasRoute<RoutesDest>() == true
                                CommunityDest -> currentDestination?.hasRoute<CommunityDest>() == true
                                SavedDest -> currentDestination?.hasRoute<SavedDest>() == true
                                MoreDest -> currentDestination?.hasRoute<MoreDest>() == true
                                else -> false
                            }
                            NavigationBarItem(
                                selected = selected,
                                onClick = { navigateTopTab(tab.route) },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                        contentDescription = tab.label
                                    )
                                },
                                label = { Text(tab.label, maxLines = 1) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = MaterialTheme.colorScheme.onPrimary,
                                    selectedTextColor = MaterialTheme.colorScheme.primary,
                                    indicatorColor = MaterialTheme.colorScheme.primary,
                                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant
                                ),
                                modifier = Modifier.testTag(tab.tag)
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            if (uiState.isLoading) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                }
            } else {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                ) {
                    if (isOffline) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(MaterialTheme.colorScheme.primary)
                                .statusBarsPadding()
                                .padding(horizontal = 12.dp, vertical = 6.dp)
                                .testTag("offline_ribbon"),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = if (prefs.language == "fil") {
                                    "Offline mode · Available pa rin ang mga ruta at 218 barangay"
                                } else {
                                    "Offline mode · Marinduque routes & 218 barangays remain available"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onPrimary,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                    NavHost(
                        navController = navController,
                        startDestination = MapDest,
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                    ) {
                        composable<MapDest> {
                            MapScreen(
                                uiState = uiState,
                                onSelectStop = viewModel::selectStop,
                                onPlanTrip = viewModel::planTrip,
                                onPlanTripToStop = viewModel::planTripToStop,
                                onSwapOriginDest = viewModel::swapOriginDestination,
                                onClearPlan = viewModel::clearActivePlan,
                                onSaveActiveTrip = viewModel::saveActiveTrip,
                                onSavePlace = viewModel::savePlace,
                                onSaveCustomPlace = viewModel::saveCustomPlace,
                                onSelectTripOption = viewModel::selectTripOption,
                                onRemoveRecentSearch = viewModel::removeRecentSearch,
                                onToggleShowAllStops = viewModel::toggleShowAllStops,
                                onToggleShowJeepneyRoutes = viewModel::toggleShowJeepneyRoutes,
                                onToggleMapLayer = viewModel::toggleMapLayer,
                                onToggleSatelliteLabels = viewModel::toggleSatelliteLabels,
                                onClearOptionalLayers = viewModel::clearOptionalMapLayers,
                                onRestoreDefaultMapSettings = viewModel::restoreDefaultMapSettings,
                                onHighlightRoute = viewModel::highlightRouteOnMap,
                                pendingPinTarget = pendingPinTarget,
                                onConsumePendingPinTarget = { pendingPinTarget = null },
                                onUpdateLocation = viewModel::updateUserLocation,
                                onCycleMapStyle = {
                                    val next = when (prefs.mapStyle) {
                                        "osm" -> "satellite"
                                        "satellite" -> "night"
                                        "night" -> "parchment"
                                        else -> "osm"
                                    }
                                    viewModel.updatePreferences { it.copy(mapStyle = next) }
                                },
                                onSetMapStyle = { style ->
                                    viewModel.updatePreferences { it.copy(mapStyle = style) }
                                    viewModel.showToast(
                                        when (style) {
                                            "osm" -> "Street Map active"
                                            "satellite" -> "Satellite aerial imagery active"
                                            "night" -> "Night Mode dark map active"
                                            else -> "Island Map active"
                                        }
                                    )
                                },
                                onEnsureOsmLayer = {
                                    viewModel.updatePreferences { it.copy(mapStyle = "osm") }
                                },
                                isFullscreen = isMapFullscreen,
                                onToggleFullscreen = { isMapFullscreen = !isMapFullscreen },
                                onOpenReportRide = { navController.navigate(ReportRideDest) },
                                onOpenSani = { navController.navigate(SaniDest) },
                                onOpenProfile = { navigateTopTab(MoreDest) },
                                onShowToast = viewModel::showToast,
                                onStartLiveMeter = viewModel::startLiveMeter,
                                onPauseLiveMeter = viewModel::pauseLiveMeter,
                                onResumeLiveMeter = viewModel::resumeLiveMeter,
                                onStopLiveMeter = { viewModel.stopLiveMeter(saveToCloud = true) },
                                onToggleLiveSharing = viewModel::toggleLiveSharing,
                                onRestoreInterruptedSession = viewModel::restoreInterruptedSession,
                                onDiscardInterruptedSession = viewModel::discardInterruptedSession,
                                onFocusTrackingSession = viewModel::focusTrackingSessionOnMap,
                                onDismissCompletedMeter = viewModel::dismissCompletedMeterDialog,
                                onClearReplayedTrip = { viewModel.replayGpsTripOnMap(null) },
                                openMeterSetupImmediately = openMeterSetupOnMap,
                                onConsumeOpenMeterSetup = { openMeterSetupOnMap = false },
                                onPlanMultiStop = viewModel::planMultiStopJourney,
                                onOpenOfflineMaps = { navController.navigate(OfflineMapsDest) },
                                onSelectPlace = viewModel::selectPlace,
                                onLoadPlacesForArea = viewModel::loadPlacesForArea,
                                onSubmitPlaceCorrection = viewModel::submitPlaceCorrection
                            )
                        }

                    composable<RoutesDest> {
                        RoutesScreen(
                            uiState = uiState,
                            onToggleSaveRoute = viewModel::toggleSaveRoute,
                            onViewRouteOnMap = { routeId ->
                                viewModel.highlightRouteOnMap(routeId)
                                navigateTopTab(MapDest)
                            },
                            onShowTerminalOnMap = { term ->
                                viewModel.selectStop(
                                    Stop(
                                        id = term.id,
                                        name = term.terminalName,
                                        lat = term.lat,
                                        lng = term.lng,
                                        barangay = listOf(term.barangay, term.municipality).filter { it.isNotBlank() }.joinToString(", "),
                                        kind = if (term.terminalType == "ferry_port") "port" else "terminal"
                                    )
                                )
                                navigateTopTab(MapDest)
                            },
                            onDirectionsToTerminal = { term ->
                                viewModel.planTrip(
                                    uiState.originPoint,
                                    GeoPoint(term.terminalName, term.lat, term.lng)
                                )
                                navigateTopTab(MapDest)
                            }
                        )
                    }

                    composable<CommunityDest> {
                        CommunityScreen(
                            uiState = uiState,
                            onCreatePost = viewModel::createCommunityPost,
                            onToggleVote = viewModel::togglePostVote,
                            onAddComment = viewModel::addPostComment,
                            onExpandComments = viewModel::loadPostComments
                        )
                    }

                    composable<SavedDest> {
                        SavedScreen(
                            uiState = uiState,
                            onAddSavedPlace = viewModel::savePlace,
                            onPinShortcutOnMap = { label ->
                                pendingPinTarget = label
                                navigateTopTab(MapDest)
                            },
                            onDeletePlace = viewModel::deleteSavedPlace,
                            onOpenPlaceOnMap = { place ->
                                val match = uiState.stops.firstOrNull {
                                    it.name == place.name
                                } ?: Stop(
                                    id = place.id,
                                    name = place.label,
                                    lat = place.lat,
                                    lng = place.lng,
                                    barangay = place.name,
                                    kind = "saved"
                                )
                                viewModel.selectStop(match)
                                navigateTopTab(MapDest)
                            },
                            onViewRouteOnMap = { routeId ->
                                viewModel.highlightRouteOnMap(routeId)
                                navigateTopTab(MapDest)
                            },
                            onRemoveSavedRoute = viewModel::toggleSaveRoute,
                            onOpenTripOnMap = { savedTrip ->
                                viewModel.openSavedTripOnMap(savedTrip)
                                navigateTopTab(MapDest)
                            },
                            onDeleteTrip = viewModel::deleteSavedTrip,
                            onRenameRoute = viewModel::renameSavedRoute,
                            onRenameTrip = viewModel::renameSavedTrip,
                            onOpenRecentDestination = { dest ->
                                viewModel.planTrip(
                                    uiState.originPoint,
                                    GeoPoint(dest.name, dest.lat, dest.lng)
                                )
                                navigateTopTab(MapDest)
                            },
                            onDeleteRecentDestination = viewModel::deleteRecentDestination,
                            onClearAllRecentDestinations = viewModel::clearAllRecentDestinations,
                            onToggleRecordRecents = { enabled ->
                                viewModel.updatePreferences { it.copy(recordRecentDestinations = enabled) }
                            }
                        )
                    }

                    composable<MoreDest> {
                        MoreScreen(
                            uiState = uiState,
                            onUpdatePreferences = viewModel::updatePreferences,
                            onSignOut = {
                                signOutFromGoogle(
                                    credentialManager = credentialManager.value,
                                    scope = lifecycleScope
                                )
                            },
                            onOpenLiveDashboard = { navController.navigate(LiveGpsMonitorDest) },
                            onOpenOfflineMaps = { navController.navigate(OfflineMapsDest) },
                            onOpenDriverPortal = { navController.navigate(DriverPortalDest) },
                            onOpenFareGuide = { navController.navigate(FareGuideDest) },
                            onOpenReportRide = { navController.navigate(ReportRideDest) },
                            onOpenReportIssue = { navController.navigate(ReportIssueDest) },
                            onOpenSani = { navController.navigate(SaniDest) },
                            onOpenInfo = { topic -> navController.navigate(InfoDest(topic)) }
                        )
                    }

                    composable<OfflineMapsDest> {
                        OfflineMapsScreen(
                            uiState = uiState,
                            onBack = { navController.popBackStack() },
                            onStartOrResumeRegion = viewModel::startOfflineRegionDownload,
                            onPauseRegion = viewModel::pauseOfflineRegionDownload,
                            onCancelRegion = viewModel::cancelOfflineRegionDownload,
                            onDeleteRegion = viewModel::deleteOfflineRegion,
                            onSyncDirectoryNow = viewModel::syncOfflineDirectoryNow,
                            onClearAllOfflineData = viewModel::clearAllLocalOfflineData
                        )
                    }

                    composable<LiveGpsMonitorDest> {
                        LiveGpsMonitorScreen(
                            uiState = uiState,
                            onBack = { navController.popBackStack() },
                            onFocusVehicleOnMap = { vehicle ->
                                viewModel.focusVehicleOnMap(vehicle)
                                navigateTopTab(MapDest)
                            },
                            onFocusSessionOnMap = { session ->
                                viewModel.focusTrackingSessionOnMap(session)
                                navigateTopTab(MapDest)
                            },
                            onViewTripTrailOnMap = { trip ->
                                viewModel.replayGpsTripOnMap(trip)
                                navigateTopTab(MapDest)
                            },
                            onReplayTrackingHistory = { record ->
                                viewModel.replayTrackingHistoryOnMap(record)
                                navigateTopTab(MapDest)
                            },
                            onDeleteRecordedTrip = viewModel::deleteRecordedGpsTrip,
                            onDeleteTrackingHistory = viewModel::deleteTrackingHistory,
                            onPurgeExpiredHistory = viewModel::purgeExpiredTrackingHistory,
                            onOpenMapLiveMeter = {
                                openMeterSetupOnMap = true
                                navigateTopTab(MapDest)
                            },
                            onSaveAdminRoute = viewModel::saveAdminTransportRoute,
                            onUpdateAdminRouteStatus = viewModel::updateAdminRouteVerification,
                            onSaveAdminTerminal = viewModel::saveAdminTransportTerminal,
                            onDeleteAdminTerminal = viewModel::deleteAdminTransportTerminal,
                            onReviewPlaceCorrection = viewModel::reviewPlaceCorrection,
                            onSaveAdminPlace = viewModel::upsertAdminPlace,
                            onDeduplicatePlaces = viewModel::deduplicateAdminPlaces
                        )
                    }

                    composable<DriverPortalDest> {
                        DriverPortalScreen(
                            uiState = uiState,
                            onBack = { navController.popBackStack() },
                            onSaveDriverProfile = viewModel::registerOrUpdateDriverProfile,
                            onDeactivateDriver = viewModel::deactivateDriverProfile,
                            onPublishRouteFare = { routeId, fare, note, vehicleType ->
                                viewModel.submitFareReport(routeId, fare, note, vehicleType)
                            },
                            onPublishBarangayFare = { barangayId, fare, note, vehicleType ->
                                viewModel.submitBarangayFareReport(barangayId, fare, note, vehicleType)
                            },
                            onDeletePublishedFare = viewModel::deleteFareReport
                        )
                    }

                    composable<FareGuideDest> {
                        FareGuideScreen(
                            uiState = uiState,
                            onBack = { navController.popBackStack() },
                            onOpenDriverPortal = { navController.navigate(DriverPortalDest) },
                            onOpenReportRide = { navController.navigate(ReportRideDest) }
                        )
                    }

                    composable<SaniDest> {
                        SaniScreen(
                            uiState = uiState,
                            onSendMessage = viewModel::sendSaniMessage,
                            onShowPlanOnMap = { plan ->
                                viewModel.showPlanOnMap(plan)
                                navigateTopTab(MapDest)
                            },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<ReportRideDest> {
                        ReportRideScreen(
                            uiState = uiState,
                            onSubmit = viewModel::submitRideReport,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<ReportIssueDest> {
                        ReportIssueScreen(
                            uiState = uiState,
                            onSubmit = viewModel::submitRouteIssue,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<InfoDest> { entry ->
                        val args = entry.toRoute<InfoDest>()
                        InfoPageScreen(
                            topic = args.topic,
                            onBack = { navController.popBackStack() }
                        )
                    }
                    }
                }
            }
        }
    }
}
