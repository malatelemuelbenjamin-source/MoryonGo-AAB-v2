package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.example.data.Stop
import com.example.ui.MoryonViewModel
import com.example.ui.community.CommunityScreen
import com.example.ui.map.MapScreen
import com.example.ui.more.FareGuideScreen
import com.example.ui.more.InfoPageScreen
import com.example.ui.more.MoreScreen
import com.example.ui.more.ReportIssueScreen
import com.example.ui.more.ReportRideScreen
import com.example.ui.more.SaniScreen
import com.example.ui.routes.RoutesScreen
import com.example.ui.saved.SavedScreen
import com.example.ui.theme.MoryonGoTheme
import kotlinx.serialization.Serializable

@Serializable data object MapDest
@Serializable data object RoutesDest
@Serializable data object CommunityDest
@Serializable data object SavedDest
@Serializable data object MoreDest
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

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MoryonGoApp()
        }
    }
}

@Composable
fun MoryonGoApp(viewModel: MoryonViewModel = viewModel()) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val prefs = uiState.userState.preferences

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

        val showBottomBar = currentDestination == null ||
            currentDestination.hasRoute<MapDest>() ||
            currentDestination.hasRoute<RoutesDest>() ||
            currentDestination.hasRoute<CommunityDest>() ||
            currentDestination.hasRoute<SavedDest>() ||
            currentDestination.hasRoute<MoreDest>()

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
                NavHost(
                    navController = navController,
                    startDestination = MapDest,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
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
                            onUpdateLocation = viewModel::updateUserLocation,
                            onCycleMapStyle = {
                                val next = when (prefs.mapStyle) {
                                    "parchment" -> "osm"
                                    "osm" -> "night"
                                    else -> "parchment"
                                }
                                viewModel.updatePreferences { it.copy(mapStyle = next) }
                                viewModel.showToast(
                                    when (next) {
                                        "osm" -> "OpenStreetMap tile layer"
                                        "night" -> "Night commute map"
                                        else -> "Island Parchment map"
                                    }
                                )
                            },
                            onOpenSani = { navController.navigate(SaniDest) },
                            onOpenProfile = { navigateTopTab(MoreDest) },
                            onShowToast = viewModel::showToast
                        )
                    }

                    composable<RoutesDest> {
                        RoutesScreen(
                            uiState = uiState,
                            onToggleSaveRoute = viewModel::toggleSaveRoute,
                            onViewRouteOnMap = { routeId ->
                                viewModel.highlightRouteOnMap(routeId)
                                navigateTopTab(MapDest)
                            }
                        )
                    }

                    composable<CommunityDest> {
                        CommunityScreen(
                            uiState = uiState,
                            onCreatePost = viewModel::createCommunityPost,
                            onToggleVote = viewModel::togglePostVote,
                            onAddComment = viewModel::addPostComment
                        )
                    }

                    composable<SavedDest> {
                        SavedScreen(
                            uiState = uiState,
                            onAddSavedPlace = viewModel::savePlace,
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
                                viewModel.showPlanOnMap(savedTrip.plan)
                                navigateTopTab(MapDest)
                            },
                            onDeleteTrip = viewModel::deleteSavedTrip
                        )
                    }

                    composable<MoreDest> {
                        MoreScreen(
                            uiState = uiState,
                            onUpdatePreferences = viewModel::updatePreferences,
                            onSignIn = viewModel::signInLocal,
                            onSignOut = viewModel::signOutLocal,
                            onOpenFareGuide = { navController.navigate(FareGuideDest) },
                            onOpenReportRide = { navController.navigate(ReportRideDest) },
                            onOpenReportIssue = { navController.navigate(ReportIssueDest) },
                            onOpenSani = { navController.navigate(SaniDest) },
                            onOpenInfo = { topic -> navController.navigate(InfoDest(topic)) }
                        )
                    }

                    composable<FareGuideDest> {
                        FareGuideScreen(
                            uiState = uiState,
                            onBack = { navController.popBackStack() },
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
