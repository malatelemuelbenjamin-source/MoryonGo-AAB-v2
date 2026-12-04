package com.example.ui

import android.content.Context
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.CommunityPost
import com.example.data.CommuterConnectionState
import com.example.data.CommuterFareReport
import com.example.data.CommuterProfile
import com.example.data.DashboardLiveStats
import com.example.data.DriverProfile
import com.example.data.EnvironmentFeatureType
import com.example.data.GeoPoint
import com.example.data.GpsBatteryProfile
import com.example.data.GpsRecordedTrip
import com.example.data.GpsTrackingStatus
import com.example.data.GpsVehicleBeacon
import com.example.data.LiveFareRateConfig
import com.example.data.LiveMeterState
import com.example.data.LiveTrackingCheckpoint
import com.example.data.LiveTrackingSession
import com.example.data.MapBaseStyle
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.MapLayerPrefsStore
import com.example.data.MarinduqueDirectory
import com.example.data.MarinduqueMunicipalityCenters
import com.example.data.MarinduquePlace
import com.example.data.MarinduquePlacesRepository
import com.example.data.MunicipalityBoundaryPolygon
import com.example.data.MunicipalityBoundaryRepository
import com.example.data.MoryonCloudRepository
import com.example.data.MoryonRepository
import com.example.data.MultiStopJourneyPlan
import com.example.data.NaturalFeatureGeometry
import com.example.data.OfflineMapManager
import com.example.data.OfflineMapsUiState
import com.example.data.OfflineSyncAction
import com.example.data.PersistedUserState
import com.example.data.PlaceCorrectionSubmission
import com.example.data.PlaceRegistryStore
import com.example.data.PlaceVerificationStatus
import com.example.data.PostComment
import com.example.data.RecentDestination
import com.example.data.RideReport
import com.example.data.RouteIssueReport
import com.example.data.SaniMessage
import com.example.data.SavedPlace
import com.example.data.SavedTrip
import com.example.data.Stop
import com.example.data.TerminalType
import com.example.data.TrackingAudience
import com.example.data.TrackingHistoryRecord
import com.example.data.TrackingPermission
import com.example.data.TransitRoute
import com.example.data.TransportAuditLog
import com.example.data.TransportMode
import com.example.data.TransportRouteRecord
import com.example.data.TransportTerminalRecord
import com.example.data.TripPlan
import com.example.data.UserPreferences
import com.example.data.WeatherInfo
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import com.example.domain.LiveGpsTrackerEngine
import com.example.domain.LiveTrackingForegroundService
import com.example.domain.LiveTrackingServiceAction
import com.example.domain.LiveTrackingServiceBridge
import com.example.domain.SaniAssistantEngine
import com.example.domain.TripPlanOption
import com.example.domain.TripPlannerEngine
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

data class MoryonUiState(
    val isLoading: Boolean = true,
    val isCloudSynced: Boolean = false,
    val stops: List<Stop> = emptyList(),
    val routes: List<TransitRoute> = emptyList(),
    val posts: List<CommunityPost> = emptyList(),
    val fareReports: List<CommuterFareReport> = emptyList(),
    val driverProfile: DriverProfile? = null,
    val userState: PersistedUserState = PersistedUserState(),
    val weather: WeatherInfo = WeatherInfo(isLoading = true),
    // Map & trip planner state
    val userLocation: GeoPoint = GeoPoint("Boac Town Center", 13.44661, 121.84173),
    val hasLiveGps: Boolean = false,
    val selectedStop: Stop? = null,
    val highlightedRouteId: String? = null,
    val originPoint: GeoPoint = GeoPoint("Boac Town Center", 13.44661, 121.84173),
    val destinationPoint: GeoPoint? = null,
    val activePlan: TripPlan? = null,
    val tripOptions: List<TripPlanOption> = emptyList(),
    val selectedOptionIndex: Int = 0,
    val planMessage: String? = null,
    val recentSearches: List<GeoPoint> = emptyList(),
    val showAllStops: Boolean = true,
    val showJeepneyRoutes: Boolean = true,
    val mapLayers: Map<MapLayerId, Boolean> = MapLayerManager.defaultVisibility(),
    val satelliteLabelsEnabled: Boolean = true,
    val municipalityBoundaries: List<MunicipalityBoundaryPolygon> = MapLayerManager.baselineMunicipalities(),
    val isLoadingMunicipalityBoundaries: Boolean = false,
    // Complete Marinduque Places, Geography & QA Registry
    val places: List<MarinduquePlace> = emptyList(),
    val selectedPlace: MarinduquePlace? = null,
    val isLoadingPlaces: Boolean = false,
    val placesError: String? = null,
    val environmentFeatures: List<NaturalFeatureGeometry> = emptyList(),
    val isLoadingEnvironment: Boolean = false,
    val placeCorrections: List<PlaceCorrectionSubmission> = emptyList(),
    val adminPlaces: List<MarinduquePlace> = emptyList(),
    // Phase 2 & Live GPS Tracking: Real-Time GPS Location Tracking, Consent Sessions & Journey History
    val liveMeter: LiveMeterState = LiveMeterState(),
    val liveGpsVehicles: List<GpsVehicleBeacon> = emptyList(),
    val liveTrackingSessions: List<LiveTrackingSession> = emptyList(),
    val trackingPermission: TrackingPermission? = null,
    val trackingHistory: List<TrackingHistoryRecord> = emptyList(),
    val pendingRestorableSession: LiveTrackingCheckpoint? = null,
    val recordedGpsTrips: List<GpsRecordedTrip> = emptyList(),
    val replayedGpsTrip: GpsRecordedTrip? = null,
    val focusedVehicleId: String? = null,
    val lastCompletedMeterSnapshot: LiveMeterState? = null,
    // Phase 3 & 4: Transport Database, Terminals & Admin Management
    val isTransportAdmin: Boolean = false,
    val transportRoutes: List<TransportRouteRecord> = emptyList(),
    val transportTerminals: List<TransportTerminalRecord> = emptyList(),
    val transportAuditLogs: List<TransportAuditLog> = emptyList(),
    // Phase 5 & 6: Multi-Stop Journey, Connection/Sync & Offline Maps
    val multiStopJourney: MultiStopJourneyPlan? = null,
    val connectionState: CommuterConnectionState = CommuterConnectionState.ONLINE,
    val offlineMaps: OfflineMapsUiState = OfflineMapsUiState(),
    // SANI assistant state
    val saniMessages: List<SaniMessage> = emptyList(),
    // Snackbar feedback
    val snackbarMessage: String? = null
) {
    val isRegisteredDriver: Boolean
        get() = driverProfile?.status == "active" && driverProfile.vehicleType in TransportMode.allowedKeys

    val dashboardStats: DashboardLiveStats
        get() {
            val now = System.currentTimeMillis()
            val activeVehicles = liveGpsVehicles.count { it.connectionState(now) == GpsTrackingStatus.ACTIVE }
            val weakOrDown = liveGpsVehicles.count {
                val st = it.connectionState(now)
                st == GpsTrackingStatus.WEAK_SIGNAL || st == GpsTrackingStatus.DISCONNECTED
            }
            val activeTrips = liveGpsVehicles.count { it.tripId.isNotBlank() && it.status == "active" } +
                (if (liveMeter.isRunning && !liveMeter.config.broadcastBeacon) 1 else 0)
            val verifiedRoutes = routes.count { it.verified }
            val pendingVer = transportRoutes.count {
                it.verificationStatus == "draft" || it.verificationStatus == "pending_verification" || it.verificationStatus == "needs_updating"
            }
            return DashboardLiveStats(
                totalTrackingVehicles = liveGpsVehicles.size,
                activeVehicles = activeVehicles,
                weakOrDisconnectedVehicles = weakOrDown,
                activeTripsCount = activeTrips,
                completedTripsCount = recordedGpsTrips.count { it.status == "completed" },
                totalRoutesCount = routes.size,
                verifiedRoutesCount = verifiedRoutes,
                pendingVerificationCount = pendingVer,
                totalTerminalsCount = transportTerminals.size
            )
        }
}

class MoryonViewModel(
    private val appContext: Context,
    private val localRepository: MoryonRepository,
    private val cloudRepositoryFactory: () -> MoryonCloudRepository,
    private val currentUserId: String,
    initialDisplayName: String,
    initialEmail: String
) : ViewModel() {

    private val userEmail: String = initialEmail
    private var _cloudRepository: MoryonCloudRepository? = null
    private suspend fun getCloudRepository(): MoryonCloudRepository {
        _cloudRepository?.let { return it }
        return withContext(Dispatchers.IO) {
            cloudRepositoryFactory().also { _cloudRepository = it }
        }
    }

    private val _uiState = MutableStateFlow(
        MoryonUiState(
            userState = PersistedUserState(
                profile = CommuterProfile(
                    signedIn = true,
                    uid = currentUserId,
                    name = initialDisplayName.ifBlank { "Marinduque Commuter" },
                    email = initialEmail,
                    role = "commuter"
                )
            )
        )
    )
    val uiState: StateFlow<MoryonUiState> = _uiState.asStateFlow()

    private var baseRoutes: List<TransitRoute> = emptyList()
    private var baseStops: List<Stop> = emptyList()
    private var cloudPosts: List<CommunityPost> = emptyList()
    private var cloudFareReports: List<CommuterFareReport> = emptyList()
    private var cloudTransportRoutes: List<TransportRouteRecord> = emptyList()
    private var cloudTransportTerminals: List<TransportTerminalRecord> = emptyList()
    private val cloudCommentsByPost = mutableMapOf<String, List<PostComment>>()
    private val localVoteState = mutableMapOf<String, Int>()

    private val syncJson = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val mapLayerPrefsStore = MapLayerPrefsStore(appContext.applicationContext)
    private val placeRegistryStore = PlaceRegistryStore(appContext.applicationContext)
    private var cachedOsmPlaces: List<MarinduquePlace> = emptyList()
    private val envFeaturesByType = mutableMapOf<EnvironmentFeatureType, List<NaturalFeatureGeometry>>()

    private val offlineMapManager = OfflineMapManager(
        context = appContext.applicationContext,
        scope = viewModelScope
    )

    private val liveGpsEngine = LiveGpsTrackerEngine(
        context = appContext.applicationContext,
        scope = viewModelScope,
        onBeaconPulse = { snapshot -> pushLiveBeacon(snapshot) }
    )

    init {
        val persistedLayers = mapLayerPrefsStore.loadVisibility()
        val persistedSatLabels = mapLayerPrefsStore.loadSatelliteLabels()
        val persistedAdminPlaces = placeRegistryStore.loadAdminPlaces()
        val persistedCorrections = placeRegistryStore.loadCorrections()
        _uiState.update {
            it.copy(
                mapLayers = persistedLayers,
                showAllStops = MapLayerManager.isEnabled(persistedLayers, MapLayerId.ALL_STOPS),
                showJeepneyRoutes = MapLayerManager.isEnabled(persistedLayers, MapLayerId.JEEPNEY_ROUTES),
                satelliteLabelsEnabled = persistedSatLabels,
                municipalityBoundaries = MunicipalityBoundaryRepository.getCachedOrBaseline(),
                adminPlaces = persistedAdminPlaces,
                placeCorrections = persistedCorrections
            )
        }
        if (MapLayerManager.isEnabled(persistedLayers, MapLayerId.MUNICIPALITY_BOUNDARIES)) {
            loadMunicipalityBoundaries()
        }
        MapLayerId.environmentFeatureLayers.forEach { layer ->
            val envType = layer.linkedEnvFeature
            if (envType != null && MapLayerManager.isEnabled(persistedLayers, layer)) {
                loadEnvironmentLayer(envType)
            }
        }
        if (MapLayerId.placeCategoryLayers.any { MapLayerManager.isEnabled(persistedLayers, it) }) {
            loadPlacesForArea(13.395, 121.955, fullIslandOverview = true)
        }
        viewModelScope.launch {
            offlineMapManager.state.collect { off ->
                _uiState.update { it.copy(offlineMaps = off) }
            }
        }

        val persistedRestorable = liveGpsEngine.loadRestorableCheckpoint()
        if (persistedRestorable != null) {
            _uiState.update { it.copy(pendingRestorableSession = persistedRestorable) }
        }

        // Subscribe to Foreground Location Service notification action buttons (no duplicate GPS listeners)
        viewModelScope.launch {
            LiveTrackingServiceBridge.actions.collect { action ->
                when (action) {
                    LiveTrackingServiceAction.PAUSE -> pauseLiveMeter()
                    LiveTrackingServiceAction.RESUME -> resumeLiveMeter()
                    LiveTrackingServiceAction.STOP_SHARING -> toggleLiveSharing(false)
                    LiveTrackingServiceAction.END_JOURNEY -> stopLiveMeter(saveToCloud = true)
                }
            }
        }

        viewModelScope.launch {
            var lastServiceNotifMs = 0L
            var lastServiceRunning = false
            liveGpsEngine.state.collect { meter ->
                _uiState.update { cur ->
                    val updatedLoc = if (meter.currentLat != null && meter.currentLng != null && meter.isRunning) {
                        GeoPoint("Live GPS (${meter.config.municipality})", meter.currentLat, meter.currentLng)
                    } else cur.userLocation
                    cur.copy(
                        liveMeter = meter,
                        userLocation = updatedLoc,
                        hasLiveGps = cur.hasLiveGps || (meter.currentLat != null && meter.isRunning)
                    )
                }
                val now = System.currentTimeMillis()
                if (meter.isRunning) {
                    if (!lastServiceRunning || (now - lastServiceNotifMs) >= 5000L) {
                        lastServiceRunning = true
                        lastServiceNotifMs = now
                        LiveTrackingForegroundService.startOrUpdate(
                            context = appContext,
                            isPaused = meter.status == GpsTrackingStatus.PAUSED,
                            sharingEnabled = meter.sharingEnabled,
                            audienceKey = meter.allowedAudience,
                            distanceKm = meter.totalDistanceKm,
                            elapsedSec = meter.elapsedSeconds,
                            destination = meter.destinationName
                        )
                    }
                } else if (lastServiceRunning) {
                    lastServiceRunning = false
                    LiveTrackingForegroundService.stop(appContext)
                }
            }
        }

        viewModelScope.launch {
            val seed = localRepository.loadSeedBundle()
            // Guarantee zero hardcoded/fake fares in bundled routes
            baseRoutes = seed.routes.map { it.copy(fareRegular = null) }
            baseStops = seed.stops
            // Hydrate last-known public offline directory cache immediately for fast offline startup
            val cachedDir = offlineMapManager.loadDirectorySnapshotAsync()
            if (cachedDir.lastSyncedAtMs > 0L) {
                cloudFareReports = cachedDir.driverFareReports
                cloudTransportRoutes = cachedDir.verifiedRoutes
                cloudTransportTerminals = cachedDir.verifiedTerminals
            }
            val greeting = SaniAssistantEngine.greeting(_uiState.value.userState.preferences.language)

            val mergedStops = buildMergedStops()
            val mergedTerminals = buildMergedTerminals()
            _uiState.update {
                it.copy(
                    isLoading = false,
                    stops = mergedStops,
                    routes = buildEnrichedRoutes(),
                    transportTerminals = mergedTerminals,
                    places = buildMergedPlaces(mergedStops, mergedTerminals, it.adminPlaces, cachedOsmPlaces),
                    posts = buildCloudPosts(),
                    saniMessages = listOf(
                        SaniMessage(
                            id = "welcome",
                            fromUser = false,
                            text = greeting,
                            suggestions = listOf(
                                "How do I get from Boac to Balanacan Port?",
                                "Magkano ang pamasahe papuntang Gasan?",
                                "Saan ang pinakamalapit na sakayan?"
                            )
                        )
                    )
                )
            }

            // Initialize Firestore & user profile off the main thread
            val cloudRepo = getCloudRepository()
            cloudRepo.ensureUserProfile(
                userId = currentUserId,
                displayName = initialDisplayName,
                email = initialEmail,
                defaultShortcuts = seed.defaultShortcuts
            )

            val isAdmin = cloudRepo.checkIsTransportAdmin(currentUserId, userEmail)
            _uiState.update { it.copy(isTransportAdmin = isAdmin) }

            startCloudListeners(cloudRepo, isAdmin)

            val weather = localRepository.fetchMarinduqueWeather()
            _uiState.update { it.copy(weather = weather) }
        }
    }

    private fun startCloudListeners(cloudRepository: MoryonCloudRepository, isAdmin: Boolean) {
        viewModelScope.launch {
            cloudRepository.observeUserProfile(currentUserId)
                .catch { error -> handleStreamError("profile", error) }
                .collect { doc ->
                    if (doc != null) {
                        val nextPrefs = UserPreferences(
                            themeMode = doc.themeMode,
                            language = doc.language,
                            fareType = doc.fareType,
                            textSize = doc.textSize,
                            highContrast = doc.highContrast,
                            mapStyle = doc.mapStyle,
                            preferredMode = doc.preferredMode.ifBlank { "all" },
                            routePreference = doc.routePreference.ifBlank { "fastest" },
                            maxWalkKm = doc.maxWalkKm.coerceIn(0.2, 5.0),
                            favoriteMunicipalities = doc.favoriteMunicipalities,
                            recordRecentDestinations = doc.recordRecentDestinations,
                            gpsBatteryProfile = doc.gpsBatteryProfile.ifBlank { "balanced" }
                        )
                        val oldFareType = _uiState.value.userState.preferences.fareType
                        _uiState.update { cur ->
                            cur.copy(
                                isCloudSynced = true,
                                userState = cur.userState.copy(
                                    profile = cur.userState.profile.copy(
                                        signedIn = true,
                                        uid = currentUserId,
                                        name = doc.displayName.ifBlank { cur.userState.profile.name },
                                        email = doc.email.ifBlank { cur.userState.profile.email }
                                    ),
                                    preferences = nextPrefs,
                                    savedRouteIds = doc.savedRouteIds,
                                    savedRouteAliases = doc.savedRouteAliases
                                )
                            )
                        }
                        if (oldFareType != nextPrefs.fareType) {
                            val cur = _uiState.value
                            val dest = cur.destinationPoint
                            if (cur.activePlan != null && dest != null) {
                                planTrip(cur.originPoint, dest)
                            }
                        }
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeSavedPlaces(currentUserId)
                .catch { error -> handleStreamError("saved_places", error) }
                .collect { places ->
                    _uiState.update { cur ->
                        cur.copy(
                            isCloudSynced = true,
                            userState = cur.userState.copy(savedPlaces = places)
                        )
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeSavedTrips(currentUserId)
                .catch { error -> handleStreamError("saved_trips", error) }
                .collect { trips ->
                    _uiState.update { cur ->
                        cur.copy(userState = cur.userState.copy(savedTrips = trips))
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeRideReports(currentUserId)
                .catch { error -> handleStreamError("ride_reports", error) }
                .collect { reports ->
                    _uiState.update { cur ->
                        cur.copy(userState = cur.userState.copy(rideReports = reports))
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeRouteIssues(currentUserId)
                .catch { error -> handleStreamError("route_issues", error) }
                .collect { issues ->
                    _uiState.update { cur ->
                        cur.copy(userState = cur.userState.copy(routeIssueReports = issues))
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeCommunityPosts()
                .catch { error -> handleStreamError("community_posts", error) }
                .collect { posts ->
                    cloudPosts = posts
                    _uiState.update { cur ->
                        cur.copy(
                            isCloudSynced = true,
                            posts = buildCloudPosts()
                        )
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeDriverProfile(currentUserId)
                .catch { error -> handleStreamError("driver_profile", error) }
                .collect { driverDoc ->
                    _uiState.update { cur ->
                        cur.copy(
                            isCloudSynced = true,
                            driverProfile = driverDoc,
                            userState = cur.userState.copy(
                                profile = cur.userState.profile.copy(
                                    role = if (driverDoc?.status == "active") "driver" else "commuter"
                                )
                            )
                        )
                    }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeFareReports()
                .catch { error -> handleStreamError("fare_reports", error) }
                .collect { reports ->
                    cloudFareReports = reports
                    _uiState.update { cur ->
                        cur.copy(
                            isCloudSynced = true,
                            fareReports = reports,
                            routes = buildEnrichedRoutes()
                        )
                    }
                    val cur = _uiState.value
                    val dest = cur.destinationPoint
                    if (cur.activePlan != null && dest != null) {
                        planTrip(cur.originPoint, dest)
                    }
                    refreshPublicOfflineDirectorySnapshot()
                }
        }

        // Phase 2: Live GPS vehicle beacons & owner recorded GPS trips
        viewModelScope.launch {
            cloudRepository.observeActiveGpsVehicles()
                .catch { error -> handleStreamError("gps_vehicles", error) }
                .collect { vehicles ->
                    _uiState.update { it.copy(liveGpsVehicles = vehicles) }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeGpsTrips(currentUserId)
                .catch { error -> handleStreamError("gps_trips", error) }
                .collect { trips ->
                    _uiState.update { it.copy(recordedGpsTrips = trips) }
                }
        }

        // Consent-gated Live GPS Tracking Sessions, Permissions & Owner Tracking History
        viewModelScope.launch {
            cloudRepository.observeTrackingPermission(currentUserId)
                .catch { error -> handleStreamError("tracking_permissions", error) }
                .collect { perm ->
                    _uiState.update { it.copy(trackingPermission = perm) }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeLiveTrackingSessions(currentUserId, isAdmin)
                .catch { error -> handleStreamError("live_tracking_sessions", error) }
                .collect { sessions ->
                    _uiState.update { it.copy(liveTrackingSessions = sessions) }
                }
        }

        viewModelScope.launch {
            cloudRepository.observeTrackingHistory(currentUserId)
                .catch { error -> handleStreamError("tracking_history", error) }
                .collect { history ->
                    _uiState.update { it.copy(trackingHistory = history) }
                }
        }

        // Phase 3 & 4: Transport Database routes, terminals & admin audit logs
        viewModelScope.launch {
            cloudRepository.observeTransportRoutes(isAdmin)
                .catch { error -> handleStreamError("transport_routes", error) }
                .collect { records ->
                    cloudTransportRoutes = records
                    _uiState.update { cur ->
                        cur.copy(
                            transportRoutes = records,
                            routes = buildEnrichedRoutes()
                        )
                    }
                    refreshPublicOfflineDirectorySnapshot()
                }
        }

        viewModelScope.launch {
            cloudRepository.observeTransportTerminals(isAdmin)
                .catch { error -> handleStreamError("transport_terminals", error) }
                .collect { terminals ->
                    cloudTransportTerminals = terminals
                    _uiState.update { cur ->
                        cur.copy(
                            stops = buildMergedStops(),
                            transportTerminals = buildMergedTerminals()
                        )
                    }
                    refreshPublicOfflineDirectorySnapshot()
                }
        }

        if (isAdmin) {
            viewModelScope.launch {
                cloudRepository.observeTransportAuditLogs()
                    .catch { error -> handleStreamError("transport_audit_logs", error) }
                    .collect { logs ->
                        _uiState.update { it.copy(transportAuditLogs = logs) }
                    }
            }
        }

        // Phase 5: Owner-only recent destinations listener
        viewModelScope.launch {
            cloudRepository.observeRecentDestinations(currentUserId)
                .catch { error -> handleStreamError("recent_destinations", error) }
                .collect { recents ->
                    _uiState.update { cur ->
                        cur.copy(
                            userState = cur.userState.copy(recentDestinations = recents),
                            recentSearches = recents.take(6).map { GeoPoint(it.name, it.lat, it.lng) }
                        )
                    }
                }
        }
    }

    private fun refreshPublicOfflineDirectorySnapshot() {
        offlineMapManager.saveDirectorySnapshot(
            verifiedRoutes = cloudTransportRoutes,
            verifiedTerminals = cloudTransportTerminals,
            driverFareReports = cloudFareReports,
            seedRouteCount = baseRoutes.size,
            seedStopCount = baseStops.size
        )
    }

    private fun buildMergedStops(): List<Stop> {
        val existingIds = baseStops.map { it.id }.toSet()
        val extraFromCloud = cloudTransportTerminals
            .filter { it.verificationStatus == "verified" && it.id !in existingIds }
            .map { term ->
                Stop(
                    id = term.id,
                    name = term.terminalName,
                    lat = term.lat,
                    lng = term.lng,
                    barangay = listOf(term.barangay, term.municipality).filter { it.isNotBlank() }.joinToString(", "),
                    kind = when (term.terminalType) {
                        "ferry_port" -> "port"
                        "jeepney_terminal", "tricycle_terminal" -> "terminal"
                        else -> "stop"
                    },
                    source = term.sourceDocumentation.ifBlank { "Verified terminal" }
                )
            }
        return baseStops + extraFromCloud
    }

    private fun buildMergedTerminals(): List<TransportTerminalRecord> {
        val cloudNames = cloudTransportTerminals.map { it.terminalName.lowercase() }.toSet()
        val baselineTerminals = baseStops.filter { it.name.lowercase() !in cloudNames }.map { stop ->
            val inferredType = when {
                stop.kind.equals("port", ignoreCase = true) || stop.name.contains("Port", ignoreCase = true) -> "ferry_port"
                stop.name.contains("TODA", ignoreCase = true) || stop.name.contains("Tricycle", ignoreCase = true) -> "tricycle_terminal"
                stop.kind.equals("terminal", ignoreCase = true) || stop.name.contains("Terminal", ignoreCase = true) -> "jeepney_terminal"
                else -> "boarding_point"
            }
            val muni = MarinduqueMunicipalityCenters.nearestMunicipality(stop.lat, stop.lng)
            TransportTerminalRecord(
                id = "base_${stop.id}",
                terminalName = stop.name,
                terminalType = inferredType,
                municipality = muni,
                barangay = stop.barangay,
                lat = stop.lat,
                lng = stop.lng,
                description = stop.source.ifBlank { "Baseline Marinduque commuter stop & terminal." },
                operatingHours = "",
                verificationStatus = "verified",
                sourceDocumentation = "MoryonGo Marinduque baseline stop directory",
                isBundledBaseline = true
            )
        }
        return cloudTransportTerminals + baselineTerminals
    }

    private fun buildEnrichedRoutes(): List<TransitRoute> {
        val latestByRoute = cloudFareReports
            .filter { it.vehicleType in TransportMode.allowedKeys }
            .groupBy { it.routeId }
            .mapValues { (_, list) -> list.first() }

        val enrichedBase = baseRoutes.map { route ->
            val latest = latestByRoute[route.id]
            if (latest != null) {
                val note = buildString {
                    append("${TransportMode.fromKey(latest.vehicleType).label} operator ${latest.authorName}")
                    if (latest.driverBodyNumber.isNotBlank()) append(" (${latest.driverBodyNumber})")
                    if (latest.note.isNotBlank()) append(" · ${latest.note}")
                }
                route.copy(fareRegular = latest.fareRegular, fareNote = note)
            } else {
                route.copy(fareRegular = null)
            }
        }

        val existingCodes = enrichedBase.map { it.code.uppercase() }.toSet()
        val cloudVerified = cloudTransportRoutes
            .filter { it.verificationStatus == "verified" && it.operatingStatus != "inactive" && it.routeCode.uppercase() !in existingCodes }
            .map { rec ->
                val latest = latestByRoute[rec.id]
                val fareNote = if (latest != null) {
                    "${TransportMode.fromKey(latest.vehicleType).label} operator ${latest.authorName} (${latest.driverBodyNumber})"
                } else ""
                val scheduleText = if (rec.operatingSchedule.isNotBlank()) {
                    "Schedule: ${rec.operatingSchedule}"
                } else {
                    "Schedule not yet verified"
                }
                val originCenter = MarinduqueMunicipalityCenters.centers[rec.municipality] ?: (13.4466 to 121.8417)
                TransitRoute(
                    id = rec.id,
                    code = rec.routeCode,
                    name = rec.routeName,
                    mode = rec.transportType,
                    origin = rec.originLocation,
                    destination = rec.destinationLocation,
                    color = rec.colorHex.ifBlank { TransportMode.fromKey(rec.transportType).defaultColorHex },
                    status = rec.operatingStatus,
                    verified = rec.verificationStatus == "verified",
                    notes = "$scheduleText · ${rec.sourceDocumentation.ifBlank { "Verified in MoryonGo Transport DB" }}",
                    fareClass = rec.transportType,
                    fareRegular = latest?.fareRegular,
                    fareNote = fareNote,
                    distanceKm = rec.estimatedDistanceKm,
                    stopIds = emptyList(),
                    coords = listOf(listOf(originCenter.second, originCenter.first))
                )
            }
        return enrichedBase + cloudVerified
    }

    private fun handleStreamError(streamName: String, error: Throwable) {
        val firestoreError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (firestoreError == null && error is CancellationException) throw error
        val rootError = firestoreError ?: error
        Log.w(TAG, "Error observing $streamName", rootError)
    }

    private fun buildCloudPosts(): List<CommunityPost> {
        return cloudPosts
            .map { p ->
                val myVote = localVoteState[p.id] ?: 0
                p.copy(
                    myVote = myVote,
                    comments = cloudCommentsByPost[p.id].orEmpty()
                )
            }
            .sortedByDescending { it.createdAt }
    }

    fun clearSnackbar() {
        _uiState.update { it.copy(snackbarMessage = null) }
    }

    fun showToast(message: String) {
        _uiState.update { it.copy(snackbarMessage = message) }
    }

    fun updateUserLocation(lat: Double, lng: Double, label: String = "Current location") {
        val point = GeoPoint(label, lat, lng)
        _uiState.update {
            it.copy(
                userLocation = point,
                originPoint = point,
                hasLiveGps = true,
                snackbarMessage = "Location centered on Marinduque GPS"
            )
        }
    }

    fun selectStop(stop: Stop?) {
        _uiState.update {
            it.copy(
                selectedStop = stop,
                highlightedRouteId = if (stop != null) null else it.highlightedRouteId
            )
        }
    }

    fun highlightRouteOnMap(routeId: String?) {
        _uiState.update {
            it.copy(
                highlightedRouteId = routeId,
                selectedStop = null,
                activePlan = if (routeId != null) null else it.activePlan
            )
        }
    }

    fun planTripToStop(stop: Stop) {
        val origin = _uiState.value.originPoint
        val dest = GeoPoint(stop.name, stop.lat, stop.lng)
        val effectiveOrigin = if (
            kotlin.math.abs(origin.lat - dest.lat) < 0.001 &&
            kotlin.math.abs(origin.lng - dest.lng) < 0.001
        ) {
            val alt = _uiState.value.stops.firstOrNull { it.id == "boac" && it.id != stop.id }
                ?: _uiState.value.stops.firstOrNull { it.id == "balanacan" && it.id != stop.id }
            if (alt != null) GeoPoint(alt.name, alt.lat, alt.lng) else origin
        } else {
            origin
        }
        planTrip(effectiveOrigin, dest)
    }

    fun planTrip(from: GeoPoint, to: GeoPoint) {
        val current = _uiState.value
        val prefs = current.userState.preferences
        val (options, message) = TripPlannerEngine.planTripOptions(
            from = from,
            to = to,
            routes = current.routes,
            stops = current.stops,
            fareType = prefs.fareType,
            prefs = prefs
        )
        val updatedRecents = if (prefs.recordRecentDestinations && to.name.isNotBlank()) {
            (listOf(to) + current.recentSearches.filterNot { it.name.equals(to.name, ignoreCase = true) }).take(6)
        } else current.recentSearches
        _uiState.update {
            it.copy(
                originPoint = from,
                destinationPoint = to,
                activePlan = options.firstOrNull()?.plan,
                tripOptions = options,
                selectedOptionIndex = 0,
                multiStopJourney = null,
                planMessage = message,
                recentSearches = updatedRecents,
                selectedStop = null,
                highlightedRouteId = null
            )
        }
        // Persist user-selected destination ONLY when privacy toggle is enabled
        if (prefs.recordRecentDestinations && to.name.isNotBlank()) {
            val matchedBrgy = current.stops.firstOrNull { it.name.equals(to.name, ignoreCase = true) }?.barangay
                ?: MarinduqueMunicipalityCenters.nearestMunicipality(to.lat, to.lng)
            viewModelScope.launch {
                getCloudRepository().upsertRecentDestination(
                    userId = currentUserId,
                    name = to.name,
                    barangay = matchedBrgy,
                    lat = to.lat,
                    lng = to.lng
                )
            }
        }
    }

    fun selectTripOption(index: Int) {
        val cur = _uiState.value
        val opt = cur.tripOptions.getOrNull(index) ?: return
        _uiState.update {
            it.copy(
                selectedOptionIndex = index,
                activePlan = opt.plan
            )
        }
    }

    fun recordRecentSearch(point: GeoPoint) {
        if (point.name.isBlank()) return
        _uiState.update { cur ->
            val next = (listOf(point) + cur.recentSearches.filterNot { it.name.equals(point.name, ignoreCase = true) }).take(6)
            cur.copy(recentSearches = next)
        }
    }

    fun removeRecentSearch(name: String) {
        _uiState.update { cur ->
            cur.copy(recentSearches = cur.recentSearches.filterNot { it.name.equals(name, ignoreCase = true) })
        }
    }

    fun toggleShowAllStops(show: Boolean) {
        toggleMapLayer(MapLayerId.ALL_STOPS, show)
    }

    fun toggleShowJeepneyRoutes(show: Boolean) {
        toggleMapLayer(MapLayerId.JEEPNEY_ROUTES, show)
    }

    fun toggleMapLayer(layerId: MapLayerId, enabled: Boolean) {
        _uiState.update { cur ->
            val nextLayers = MapLayerManager.toggleLayer(cur.mapLayers, layerId, enabled)
            mapLayerPrefsStore.saveVisibility(nextLayers)
            cur.copy(
                mapLayers = nextLayers,
                showAllStops = MapLayerManager.isEnabled(nextLayers, MapLayerId.ALL_STOPS),
                showJeepneyRoutes = MapLayerManager.isEnabled(nextLayers, MapLayerId.JEEPNEY_ROUTES)
            )
        }
        if (layerId == MapLayerId.MUNICIPALITY_BOUNDARIES && enabled) {
            loadMunicipalityBoundaries()
        }
        val linkedEnv = layerId.linkedEnvFeature
        if (linkedEnv != null && enabled) {
            loadEnvironmentLayer(linkedEnv)
        }
        if (layerId.linkedPlaceCategory != null && enabled && cachedOsmPlaces.isEmpty()) {
            loadPlacesForArea(13.395, 121.955, fullIslandOverview = true)
        }
    }

    fun toggleSatelliteLabels(enabled: Boolean) {
        mapLayerPrefsStore.saveSatelliteLabels(enabled)
        _uiState.update { it.copy(satelliteLabelsEnabled = enabled) }
    }

    fun clearOptionalMapLayers() {
        _uiState.update { cur ->
            val nextLayers = MapLayerManager.clearOptionalLayers(cur.mapLayers)
            mapLayerPrefsStore.saveVisibility(nextLayers)
            cur.copy(
                mapLayers = nextLayers,
                showAllStops = MapLayerManager.isEnabled(nextLayers, MapLayerId.ALL_STOPS),
                showJeepneyRoutes = MapLayerManager.isEnabled(nextLayers, MapLayerId.JEEPNEY_ROUTES)
            )
        }
        showToast("Cleared optional map layers")
    }

    fun restoreDefaultMapSettings() {
        val (defaultStyle, defaultLayers) = MapLayerManager.restoreDefaultStyleAndLayers()
        mapLayerPrefsStore.saveVisibility(defaultLayers)
        mapLayerPrefsStore.saveSatelliteLabels(true)
        _uiState.update { cur ->
            cur.copy(
                mapLayers = defaultLayers,
                showAllStops = MapLayerManager.isEnabled(defaultLayers, MapLayerId.ALL_STOPS),
                showJeepneyRoutes = MapLayerManager.isEnabled(defaultLayers, MapLayerId.JEEPNEY_ROUTES),
                satelliteLabelsEnabled = true
            )
        }
        updatePreferences { it.copy(mapStyle = defaultStyle.id) }
        showToast("Restored default Street Map & layers")
    }

    fun loadMunicipalityBoundaries() {
        if (_uiState.value.isLoadingMunicipalityBoundaries) return
        if (_uiState.value.municipalityBoundaries.any { it.isVerifiedPolygonLoaded }) return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingMunicipalityBoundaries = true) }
            val res = MunicipalityBoundaryRepository.fetchVerifiedBoundaries()
            _uiState.update { cur ->
                cur.copy(
                    isLoadingMunicipalityBoundaries = false,
                    municipalityBoundaries = res.getOrElse { cur.municipalityBoundaries }
                )
            }
        }
    }

    fun saveCustomPlace(label: String, name: String, lat: Double, lng: Double) {
        val cleanLabel = label.trim().ifBlank { name.ifBlank { "Saved place" } }
        viewModelScope.launch {
            val existing = _uiState.value.userState.savedPlaces.firstOrNull {
                it.label.equals(cleanLabel, ignoreCase = true) && cleanLabel.lowercase() in setOf("home", "work")
            }
            if (existing != null) {
                getCloudRepository().deleteSavedPlace(currentUserId, existing.id)
            }
            val res = getCloudRepository().addSavedPlace(
                userId = currentUserId,
                label = cleanLabel,
                name = name.ifBlank { cleanLabel },
                lat = lat,
                lng = lng
            )
            showToast(if (res.isSuccess) "Saved $cleanLabel on map" else "Failed to save $cleanLabel")
        }
    }

    fun openSavedTripOnMap(savedTrip: SavedTrip) {
        val cachedPlan = savedTrip.plan
        if (cachedPlan != null) {
            showPlanOnMap(cachedPlan)
        } else {
            planTrip(savedTrip.from, savedTrip.to)
        }
    }

    fun showPlanOnMap(plan: TripPlan) {
        val firstLeg = plan.legs.firstOrNull()
        val lastLeg = plan.legs.lastOrNull()
        _uiState.update {
            it.copy(
                originPoint = if (firstLeg != null) GeoPoint(plan.fromName, firstLeg.fromLat, firstLeg.fromLng) else it.originPoint,
                destinationPoint = if (lastLeg != null) GeoPoint(plan.toName, lastLeg.toLat, lastLeg.toLng) else it.destinationPoint,
                activePlan = plan,
                tripOptions = listOf(TripPlanOption("Selected", "Napili", plan)),
                selectedOptionIndex = 0,
                planMessage = null,
                selectedStop = null,
                highlightedRouteId = null
            )
        }
    }

    fun clearActivePlan() {
        _uiState.update {
            it.copy(
                activePlan = null,
                tripOptions = emptyList(),
                selectedOptionIndex = 0,
                destinationPoint = null,
                planMessage = null,
                highlightedRouteId = null,
                selectedStop = null
            )
        }
    }

    fun swapOriginDestination() {
        val cur = _uiState.value
        val dest = cur.destinationPoint ?: return
        planTrip(dest, cur.originPoint)
    }

    fun toggleSaveRoute(routeId: String) {
        val currentIds = _uiState.value.userState.savedRouteIds
        val already = routeId in currentIds
        val nextIds = if (already) currentIds - routeId else listOf(routeId) + currentIds
        _uiState.update { it.copy(userState = it.userState.copy(savedRouteIds = nextIds)) }
        viewModelScope.launch {
            val res = getCloudRepository().updateSavedRoutes(currentUserId, nextIds)
            if (res.isFailure) {
                showToast("Could not sync saved routes right now")
            } else {
                showToast(if (already) "Removed from Saved routes" else "Saved route to cloud")
            }
        }
    }

    fun savePlace(label: String, stop: Stop) {
        viewModelScope.launch {
            val res = getCloudRepository().addSavedPlace(
                userId = currentUserId,
                label = label.trim().ifBlank { stop.name },
                name = stop.name,
                lat = stop.lat,
                lng = stop.lng
            )
            showToast(if (res.isSuccess) "Saved ${label.trim().ifBlank { stop.name }}" else "Failed to save place")
        }
    }

    fun deleteSavedPlace(id: String) {
        viewModelScope.launch {
            val res = getCloudRepository().deleteSavedPlace(currentUserId, id)
            showToast(if (res.isSuccess) "Removed saved place" else "Failed to remove place")
        }
    }

    fun saveActiveTrip() {
        val cur = _uiState.value
        val plan = cur.activePlan ?: return
        val dest = cur.destinationPoint ?: return
        viewModelScope.launch {
            val res = getCloudRepository().addSavedTrip(currentUserId, cur.originPoint, dest, plan)
            showToast(if (res.isSuccess) "Trip synced to Saved tab" else "Failed to save trip")
        }
    }

    fun deleteSavedTrip(id: String) {
        viewModelScope.launch {
            val res = getCloudRepository().deleteSavedTrip(currentUserId, id)
            showToast(if (res.isSuccess) "Removed saved trip" else "Failed to remove saved trip")
        }
    }

    fun createCommunityPost(title: String, body: String, kind: String, routeId: String?) {
        val profile = _uiState.value.userState.profile
        viewModelScope.launch {
            val res = getCloudRepository().createCommunityPost(
                authorName = profile.name,
                routeId = routeId,
                kind = kind,
                title = title,
                body = body
            )
            showToast(if (res.isSuccess) "Posted to MoryonGo Community" else "Could not publish post")
        }
    }

    fun loadPostComments(postId: String) {
        if (cloudPosts.none { it.id == postId }) return
        viewModelScope.launch {
            getCloudRepository().fetchPostComments(postId).onSuccess { comments ->
                cloudCommentsByPost[postId] = comments
                _uiState.update { it.copy(posts = buildCloudPosts()) }
            }
        }
    }

    fun togglePostVote(postId: String, value: Int) {
        if (cloudPosts.none { it.id == postId }) return
        val currentVote = localVoteState[postId] ?: 0
        val nextVote = if (currentVote == value) 0 else value
        val delta = nextVote - currentVote
        if (delta != 1 && delta != -1) return

        localVoteState[postId] = nextVote
        _uiState.update { it.copy(posts = buildCloudPosts()) }

        viewModelScope.launch {
            val res = getCloudRepository().adjustCommunityPostScore(postId, delta)
            if (res.isFailure) {
                localVoteState[postId] = currentVote
                _uiState.update { it.copy(posts = buildCloudPosts()) }
                showToast("Could not update vote right now")
            }
        }
    }

    fun addPostComment(postId: String, body: String) {
        val clean = body.trim()
        if (clean.isEmpty() || cloudPosts.none { it.id == postId }) return
        val profile = _uiState.value.userState.profile

        viewModelScope.launch {
            val res = getCloudRepository().addPostComment(postId, profile.name, clean)
            if (res.isSuccess) {
                loadPostComments(postId)
                showToast("Reply posted")
            } else {
                showToast("Could not post reply")
            }
        }
    }

    fun sendSaniMessage(query: String) {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) return
        val cur = _uiState.value
        val userMsg = SaniMessage(
            id = "u_${UUID.randomUUID().toString().take(8)}",
            fromUser = true,
            text = trimmed
        )
        val reply = SaniAssistantEngine.answer(
            message = trimmed,
            lang = cur.userState.preferences.language,
            fareType = cur.userState.preferences.fareType,
            currentOrigin = cur.userLocation,
            routes = cur.routes,
            stops = cur.stops,
            savedPlaces = cur.userState.savedPlaces
        )
        val botMsg = SaniMessage(
            id = "s_${UUID.randomUUID().toString().take(8)}",
            fromUser = false,
            text = reply.text,
            plan = reply.plan,
            suggestions = reply.suggestions
        )
        _uiState.update { it.copy(saniMessages = it.saniMessages + userMsg + botMsg) }
    }

    fun submitRideReport(kind: String, bodyNumber: String, routeName: String, location: String, description: String) {
        viewModelScope.launch {
            val res = getCloudRepository().addRideReport(
                userId = currentUserId,
                kind = kind,
                bodyNumber = bodyNumber,
                routeName = routeName,
                location = location,
                description = description
            )
            showToast(if (res.isSuccess) "Ride report saved to cloud" else "Could not submit ride report")
        }
    }

    fun registerOrUpdateDriverProfile(
        driverName: String,
        vehicleType: String,
        bodyNumber: String,
        plateNumber: String,
        municipality: String,
        routeOrToda: String
    ) {
        if (vehicleType !in TransportMode.allowedKeys) {
            showToast("Only Jeepney, Tricycle, and Ferry operators are supported.")
            return
        }
        viewModelScope.launch {
            val res = getCloudRepository().saveDriverProfile(
                userId = currentUserId,
                driverName = driverName.ifBlank { _uiState.value.userState.profile.name },
                vehicleType = vehicleType,
                bodyNumber = bodyNumber,
                plateNumber = plateNumber,
                municipality = municipality,
                routeOrToda = routeOrToda
            )
            val modeLabel = TransportMode.fromKey(vehicleType).label
            showToast(
                if (res.isSuccess) "$modeLabel operator profile saved"
                else "Could not save operator profile"
            )
        }
    }

    fun deactivateDriverProfile() {
        viewModelScope.launch {
            val res = getCloudRepository().deactivateDriverProfile(currentUserId)
            showToast(
                if (res.isSuccess) "Driver mode deactivated"
                else "Could not deactivate driver mode"
            )
        }
    }

    fun submitFareReport(routeId: String, fareRegular: Double, note: String, vehicleTypeOverride: String? = null) {
        val driver = _uiState.value.driverProfile
        if (driver == null || driver.status != "active") {
            showToast("Only registered Jeepney, Tricycle, or Ferry operators can publish fares")
            return
        }
        val route = _uiState.value.routes.firstOrNull { it.id == routeId } ?: return
        val effectiveMode = vehicleTypeOverride?.takeIf { it in TransportMode.allowedKeys } ?: driver.vehicleType
        viewModelScope.launch {
            val res = getCloudRepository().submitFareReport(
                route = route,
                vehicleType = effectiveMode,
                driverBodyNumber = driver.bodyNumber,
                fareRegular = fareRegular,
                note = note,
                authorName = driver.driverName.ifBlank { _uiState.value.userState.profile.name }
            )
            showToast(
                if (res.isSuccess) "Published official fare for ${route.code}"
                else "Could not publish fare"
            )
        }
    }

    fun submitBarangayFareReport(barangayId: String, fareRegular: Double, note: String, vehicleTypeOverride: String? = null) {
        val driver = _uiState.value.driverProfile
        if (driver == null || driver.status != "active") {
            showToast("Only registered Jeepney, Tricycle, or Ferry operators can publish fares")
            return
        }
        val barangay = MarinduqueDirectory.findBarangayById(barangayId) ?: return
        val effectiveMode = vehicleTypeOverride?.takeIf { it in TransportMode.allowedKeys } ?: driver.vehicleType
        viewModelScope.launch {
            val res = getCloudRepository().submitBarangayFareReport(
                barangay = barangay,
                vehicleType = effectiveMode,
                driverBodyNumber = driver.bodyNumber,
                fareRegular = fareRegular,
                note = note,
                authorName = driver.driverName.ifBlank { _uiState.value.userState.profile.name }
            )
            showToast(
                if (res.isSuccess) "Published official fare for Brgy. ${barangay.name}, ${barangay.municipality}"
                else "Could not publish barangay fare"
            )
        }
    }

    fun deleteFareReport(reportId: String) {
        val driver = _uiState.value.driverProfile
        if (driver == null || driver.status != "active") {
            showToast("Only registered drivers can manage published fares")
            return
        }
        viewModelScope.launch {
            val res = getCloudRepository().deleteFareReport(reportId)
            showToast(if (res.isSuccess) "Removed published fare" else "Could not remove fare")
        }
    }

    fun submitRouteIssue(routeId: String?, routeName: String, category: String, message: String) {
        viewModelScope.launch {
            val res = getCloudRepository().addRouteIssue(
                userId = currentUserId,
                routeId = routeId,
                routeName = routeName,
                category = category,
                message = message
            )
            showToast(if (res.isSuccess) "Route & fare report submitted" else "Could not submit report")
        }
    }

    fun updatePreferences(transform: (UserPreferences) -> UserPreferences) {
        val nextPrefs = transform(_uiState.value.userState.preferences)
        _uiState.update { it.copy(userState = it.userState.copy(preferences = nextPrefs)) }
        val cur = _uiState.value
        val dest = cur.destinationPoint
        if (cur.activePlan != null && dest != null) {
            planTrip(cur.originPoint, dest)
        }
        viewModelScope.launch {
            val res = getCloudRepository().updatePreferences(currentUserId, nextPrefs)
            if (res.isFailure) {
                offlineMapManager.enqueueSyncAction(
                    OfflineSyncAction(
                        dedupKey = "prefs_$currentUserId",
                        actionType = "update_prefs",
                        payloadJson = syncJson.encodeToString(nextPrefs),
                        queuedAtMs = System.currentTimeMillis()
                    )
                )
            }
        }
    }

    // =========================================================================
    // PHASE 2 & LIVE GPS TRACKING: REAL-TIME JOURNEY MONITORING & FARE METER
    // =========================================================================

    fun startLiveMeter(config: LiveFareRateConfig) {
        val cur = _uiState.value
        val origin = cur.userLocation.name.ifBlank { "${config.municipality} Starting Point" }
        val effectiveDestName = config.destinationName.ifBlank {
            cur.destinationPoint?.name ?: cur.activePlan?.toName.orEmpty()
        }
        val enrichedConfig = config.copy(destinationName = effectiveDestName)
        val profile = GpsBatteryProfile.fromKey(cur.userState.preferences.gpsBatteryProfile)
        val started = liveGpsEngine.startTracking(enrichedConfig, origin, profile)
        if (started) {
            _uiState.update {
                it.copy(
                    replayedGpsTrip = null,
                    lastCompletedMeterSnapshot = null,
                    pendingRestorableSession = null
                )
            }
            // Persist user's explicit consent & audience preferences to Firestore
            viewModelScope.launch {
                getCloudRepository().saveTrackingPermission(
                    userId = currentUserId,
                    sharingEnabled = enrichedConfig.sharingEnabled || enrichedConfig.broadcastBeacon,
                    allowedAudience = enrichedConfig.allowedAudience,
                    recordJourneyPath = enrichedConfig.recordJourneyPath,
                    retentionDays = enrichedConfig.retentionDays
                )
            }
            val shareTag = if (enrichedConfig.sharingEnabled || enrichedConfig.broadcastBeacon) {
                "Sharing: ${TrackingAudience.fromKey(enrichedConfig.allowedAudience).label}"
            } else "Private GPS"
            showToast("Live GPS Tracking started (${TransportMode.fromKey(enrichedConfig.vehicleType).label} · $shareTag)")
        } else {
            showToast("Location permission required for live GPS tracking")
        }
    }

    fun startJourneyLiveTracking(plan: TripPlan, sharingEnabled: Boolean, audienceKey: String) {
        val primaryLeg = plan.legs.firstOrNull { it.mode in TransportMode.allowedKeys }
        val mode = primaryLeg?.mode ?: "jeepney"
        val cur = _uiState.value
        val baseConfig = LiveFareRateConfig(
            vehicleType = mode,
            baseFarePhp = when (mode) {
                "tricycle" -> 15.0
                "ferry" -> 260.0
                else -> 13.0
            },
            baseDistanceKm = when (mode) {
                "tricycle" -> 2.0
                "ferry" -> 10.0
                else -> 4.0
            },
            perKmPhp = when (mode) {
                "tricycle" -> 5.0
                "ferry" -> 8.0
                else -> 2.0
            },
            fareType = cur.userState.preferences.fareType,
            broadcastBeacon = sharingEnabled && audienceKey == TrackingAudience.COMMUNITY_LIVE.key,
            sharingEnabled = sharingEnabled,
            allowedAudience = if (sharingEnabled) audienceKey else TrackingAudience.PRIVATE_ONLY.key,
            routeCode = primaryLeg?.routeCode.orEmpty(),
            routeName = primaryLeg?.routeName.orEmpty(),
            municipality = MarinduqueMunicipalityCenters.nearestMunicipality(cur.originPoint.lat, cur.originPoint.lng),
            destinationName = plan.toName,
            recordJourneyPath = true,
            retentionDays = cur.trackingPermission?.retentionDays ?: 30
        )
        startLiveMeter(baseConfig)
    }

    fun restoreInterruptedSession() {
        val cp = _uiState.value.pendingRestorableSession ?: return
        val profile = GpsBatteryProfile.fromKey(_uiState.value.userState.preferences.gpsBatteryProfile)
        val started = liveGpsEngine.startTracking(
            config = cp.config,
            originLabel = cp.originName,
            batteryProfile = profile,
            restoredSessionId = cp.sessionId,
            restoredTripCode = cp.tripCode,
            restoredStartedAtMs = cp.startedAtMs,
            restoredElapsedSeconds = cp.elapsedSeconds,
            restoredDistanceKm = cp.totalDistanceKm,
            restoredTrailPoints = cp.trailPoints
        )
        if (started) {
            _uiState.update { it.copy(pendingRestorableSession = null) }
            showToast("Restored interrupted GPS session (${cp.tripCode})")
        } else {
            showToast("Grant location permission to restore your GPS session")
        }
    }

    fun discardInterruptedSession() {
        val cp = _uiState.value.pendingRestorableSession
        liveGpsEngine.clearRestorableCheckpoint()
        _uiState.update { it.copy(pendingRestorableSession = null) }
        if (cp != null) {
            viewModelScope.launch {
                getCloudRepository().endLiveTrackingSession(cp.sessionId, currentUserId)
            }
        }
    }

    fun toggleLiveSharing(enabled: Boolean, audienceKey: String? = null) {
        val curMeter = _uiState.value.liveMeter
        if (!curMeter.isRunning) {
            showToast("Start live GPS tracking first before sharing your location.")
            return
        }
        val targetAudience = when {
            !enabled -> TrackingAudience.PRIVATE_ONLY.key
            audienceKey != null && audienceKey in TrackingAudience.allowedKeys -> audienceKey
            curMeter.allowedAudience != TrackingAudience.PRIVATE_ONLY.key -> curMeter.allowedAudience
            else -> TrackingAudience.AUTHORIZED_MONITORS.key
        }
        liveGpsEngine.setSharingEnabled(enabled, targetAudience)
        viewModelScope.launch {
            val cloud = getCloudRepository()
            cloud.saveTrackingPermission(
                userId = currentUserId,
                sharingEnabled = enabled,
                allowedAudience = targetAudience,
                recordJourneyPath = curMeter.recordJourneyPath,
                retentionDays = curMeter.retentionDays
            )
            if (!enabled || targetAudience != TrackingAudience.COMMUNITY_LIVE.key) {
                cloud.clearLiveGpsBeacon(currentUserId)
            }
        }
        showToast(
            if (enabled) "Sharing live location (${TrackingAudience.fromKey(targetAudience).label})"
            else "Stopped sharing live location — session is now private"
        )
    }

    fun pauseLiveMeter() {
        liveGpsEngine.pauseTracking()
        showToast("Live GPS Tracking paused")
    }

    fun resumeLiveMeter() {
        liveGpsEngine.resumeTracking()
        showToast("Live GPS Tracking resumed")
    }

    fun stopLiveMeter(saveToCloud: Boolean = true) {
        val snapshot = liveGpsEngine.stopTracking()
        LiveTrackingForegroundService.stop(appContext)

        viewModelScope.launch {
            val cloud = getCloudRepository()
            if (snapshot.sessionId.isNotBlank()) {
                cloud.endLiveTrackingSession(snapshot.sessionId, currentUserId)
            }
            if (snapshot.config.broadcastBeacon || snapshot.sharingEnabled) {
                cloud.clearLiveGpsBeacon(currentUserId)
            }
        }

        if (snapshot.startedAtMs > 0L) {
            _uiState.update { it.copy(lastCompletedMeterSnapshot = snapshot, pendingRestorableSession = null) }
            if (saveToCloud) {
                val destLabel = snapshot.destinationName.ifBlank {
                    if (snapshot.currentLat != null && snapshot.currentLng != null) {
                        "${MarinduqueMunicipalityCenters.nearestMunicipality(snapshot.currentLat, snapshot.currentLng)} Drop-off"
                    } else {
                        "${snapshot.config.municipality} Drop-off"
                    }
                }
                val endedAtMs = System.currentTimeMillis()
                val journeyDate = java.time.Instant.ofEpochMilli(snapshot.startedAtMs)
                    .atZone(java.time.ZoneId.systemDefault())
                    .toLocalDate()
                    .toString()

                viewModelScope.launch {
                    val cloud = getCloudRepository()
                    val res = cloud.saveRecordedGpsTrip(
                        userId = currentUserId,
                        tripCode = snapshot.tripCode.ifBlank { "MRQ-GPS" },
                        vehicleType = snapshot.config.vehicleType,
                        originName = snapshot.originName.ifBlank { "Starting Point" },
                        destinationName = destLabel,
                        municipality = snapshot.config.municipality,
                        distanceKm = snapshot.totalDistanceKm,
                        durationSeconds = snapshot.elapsedSeconds,
                        calculatedFare = snapshot.calculatedFarePhp,
                        fareType = snapshot.config.fareType,
                        trailPoints = if (snapshot.recordJourneyPath) snapshot.trailPoints else emptyList(),
                        status = "completed"
                    )
                    cloud.saveTrackingHistory(
                        userId = currentUserId,
                        sessionId = snapshot.sessionId.ifBlank { "hist_$endedAtMs" },
                        journeyDate = journeyDate,
                        startedAtMs = snapshot.startedAtMs,
                        endedAtMs = endedAtMs,
                        originName = snapshot.originName.ifBlank { "Starting Point" },
                        destinationName = destLabel,
                        destinationId = snapshot.destinationId,
                        municipality = snapshot.config.municipality,
                        vehicleType = snapshot.config.vehicleType,
                        routeName = snapshot.config.routeName,
                        distanceKm = snapshot.totalDistanceKm,
                        distanceReliable = snapshot.isDistanceReliable,
                        durationSeconds = snapshot.elapsedSeconds,
                        trailPoints = if (snapshot.recordJourneyPath) snapshot.trailPoints else emptyList(),
                        retentionDays = snapshot.retentionDays,
                        status = "ended"
                    )
                    if (res.isFailure) {
                        showToast("Journey ended (offline — cloud save pending)")
                    } else {
                        showToast("Journey ended & saved to your private history")
                    }
                }
            }
        }
    }

    fun dismissCompletedMeterDialog() {
        _uiState.update { it.copy(lastCompletedMeterSnapshot = null) }
    }

    fun replayGpsTripOnMap(trip: GpsRecordedTrip?) {
        _uiState.update {
            it.copy(
                replayedGpsTrip = trip,
                activePlan = if (trip != null) null else it.activePlan,
                highlightedRouteId = if (trip != null) null else it.highlightedRouteId
            )
        }
        if (trip != null) {
            showToast("Viewing recorded GPS path: ${trip.tripCode}")
        }
    }

    fun replayTrackingHistoryOnMap(record: TrackingHistoryRecord) {
        if (record.trailPoints.size < 2) {
            showToast("This journey has no recorded GPS trail points to replay.")
            return
        }
        val syntheticTrip = GpsRecordedTrip(
            id = record.id,
            tripCode = record.sessionId.takeLast(8).uppercase(),
            vehicleType = record.vehicleType,
            originName = record.originName,
            destinationName = record.destinationName,
            municipality = record.municipality,
            distanceKm = record.distanceKm,
            durationSeconds = record.durationSeconds,
            calculatedFare = 0.0,
            fareType = "regular",
            pointCount = record.pointCount,
            trailPoints = record.trailPoints,
            status = record.status,
            createdAt = record.createdAt
        )
        replayGpsTripOnMap(syntheticTrip)
    }

    fun focusVehicleOnMap(vehicle: GpsVehicleBeacon) {
        _uiState.update {
            it.copy(
                focusedVehicleId = vehicle.userId,
                selectedStop = Stop(
                    id = "veh_${vehicle.userId}",
                    name = "${TransportMode.fromKey(vehicle.vehicleType).label} #${vehicle.bodyNumber}",
                    lat = vehicle.lat,
                    lng = vehicle.lng,
                    barangay = "${vehicle.routeName.ifBlank { vehicle.municipality }} · %.0f km/h".format(vehicle.speedKmh),
                    kind = "vehicle"
                )
            )
        }
    }

    fun focusTrackingSessionOnMap(session: LiveTrackingSession) {
        val speedLabel = if (session.hasSpeed) " · %.0f km/h".format(session.speed) else ""
        val stateLabel = session.derivedState().label
        _uiState.update {
            it.copy(
                focusedVehicleId = session.userId,
                selectedStop = Stop(
                    id = "sess_${session.sessionId}",
                    name = "${session.displayName} ($stateLabel)",
                    lat = session.latitude,
                    lng = session.longitude,
                    barangay = "${session.municipality}${if (session.destinationName.isNotBlank()) " → ${session.destinationName}" else ""}$speedLabel",
                    kind = "vehicle"
                )
            )
        }
    }

    fun deleteRecordedGpsTrip(tripId: String) {
        viewModelScope.launch {
            val res = getCloudRepository().deleteGpsTrip(currentUserId, tripId)
            showToast(if (res.isSuccess) "Removed recorded GPS trip" else "Could not remove GPS trip")
        }
    }

    fun deleteTrackingHistory(sessionId: String) {
        viewModelScope.launch {
            val res = getCloudRepository().deleteTrackingHistory(currentUserId, sessionId)
            showToast(if (res.isSuccess) "Deleted journey history record" else "Could not delete journey record")
        }
    }

    fun purgeExpiredTrackingHistory() {
        viewModelScope.launch {
            val res = getCloudRepository().purgeExpiredTrackingHistory(currentUserId)
            val count = res.getOrNull() ?: 0
            showToast(
                if (count > 0) "Purged $count expired journey record(s)"
                else "No expired tracking records found"
            )
        }
    }

    private fun pushLiveBeacon(snapshot: LiveMeterState) {
        val lat = snapshot.currentLat ?: return
        val lng = snapshot.currentLng ?: return
        val profile = _uiState.value.userState.profile
        val driver = _uiState.value.driverProfile
        val sessionStatus = when (snapshot.status) {
            GpsTrackingStatus.PAUSED -> "paused"
            GpsTrackingStatus.STOPPED -> "ended"
            else -> "active"
        }
        val beaconStatus = when (snapshot.status) {
            GpsTrackingStatus.PAUSED -> "paused"
            GpsTrackingStatus.STOPPED -> "stopped"
            else -> "active"
        }
        val displayName = driver?.driverName?.ifBlank { profile.name } ?: profile.name
        val routeName = snapshot.config.routeName.ifBlank { driver?.routeOrToda ?: "${snapshot.config.municipality} Local" }
        val now = System.currentTimeMillis()
        val expiresAtMs = now + 6L * 3600_000L // 6-hour automatic session expiration guardrail

        viewModelScope.launch {
            val cloud = getCloudRepository()
            // Always update consent-scoped live_tracking_sessions record (strictly isolated by sharingEnabled + allowedAudience)
            if (snapshot.sessionId.isNotBlank()) {
                val res = cloud.upsertLiveTrackingSession(
                    sessionId = snapshot.sessionId,
                    userId = currentUserId,
                    displayName = displayName,
                    status = sessionStatus,
                    sharingEnabled = snapshot.sharingEnabled,
                    allowedAudience = snapshot.allowedAudience,
                    originName = snapshot.originName,
                    destinationId = snapshot.destinationId,
                    destinationName = snapshot.destinationName,
                    journeyId = snapshot.tripCode,
                    municipality = snapshot.config.municipality,
                    vehicleType = snapshot.config.vehicleType,
                    routeName = routeName,
                    latitude = lat,
                    longitude = lng,
                    accuracy = if (snapshot.hasAccuracy) snapshot.accuracyM.toDouble() else -1.0,
                    heading = if (snapshot.hasHeading) snapshot.heading.toDouble() else -1.0,
                    speed = if (snapshot.hasSpeed) snapshot.speedKmh else -1.0,
                    locationTimestampMs = snapshot.lastFixTimestampMs.coerceAtLeast(now),
                    pointCount = snapshot.trailPoints.size,
                    distanceKm = snapshot.totalDistanceKm,
                    expiresAtMs = expiresAtMs
                )
                if (res.isSuccess) {
                    liveGpsEngine.recordCloudWriteSuccess()
                }
            }
            // Keep legacy gps_vehicles beacon synced ONLY when user explicitly opted into community_live / broadcastBeacon
            if (snapshot.sharingEnabled && snapshot.allowedAudience == TrackingAudience.COMMUNITY_LIVE.key) {
                cloud.upsertLiveGpsBeacon(
                    userId = currentUserId,
                    displayName = displayName,
                    vehicleType = snapshot.config.vehicleType,
                    bodyNumber = snapshot.config.bodyNumber.ifBlank { driver?.bodyNumber ?: "MRQ-LIVE" },
                    routeCode = snapshot.config.routeCode,
                    routeName = routeName,
                    municipality = snapshot.config.municipality,
                    lat = lat,
                    lng = lng,
                    speedKmh = snapshot.speedKmh,
                    accuracyM = snapshot.accuracyM.toDouble(),
                    heading = snapshot.heading.toDouble(),
                    tripId = snapshot.tripCode,
                    status = beaconStatus
                )
            }
        }
    }

    // =========================================================================
    // PHASE 3 & 4: ADMIN TRANSPORT ROUTE & TERMINAL MANAGEMENT ACTIONS
    // =========================================================================

    fun saveAdminTransportRoute(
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
    ) {
        if (!_uiState.value.isTransportAdmin) {
            showToast("Admin authorization is required to manage transport routes.")
            return
        }
        if (transportType !in TransportMode.allowedKeys) {
            showToast("Only Jeepney, Tricycle, and Ferry routes are permitted.")
            return
        }
        val stops = stopSequenceCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        val actorName = _uiState.value.userState.profile.name
        viewModelScope.launch {
            val res = getCloudRepository().saveTransportRoute(
                existingId = existingId,
                routeCode = routeCode,
                routeName = routeName,
                transportType = transportType,
                municipality = municipality,
                originLocation = originLocation,
                destinationLocation = destinationLocation,
                stopSequence = stops,
                estimatedDistanceKm = estimatedDistanceKm,
                estimatedDurationMin = estimatedDurationMin,
                operatingSchedule = operatingSchedule,
                operatingStatus = operatingStatus,
                verificationStatus = verificationStatus,
                sourceDocumentation = sourceDocumentation,
                actorName = actorName
            )
            showToast(
                if (res.isSuccess) "Saved ${TransportMode.fromKey(transportType).label} route $routeCode"
                else "Could not save transport route"
            )
        }
    }

    fun updateAdminRouteVerification(
        routeId: String,
        routeCode: String,
        verificationStatus: String,
        operatingStatus: String,
        sourceDocumentation: String
    ) {
        if (!_uiState.value.isTransportAdmin) {
            showToast("Admin authorization is required.")
            return
        }
        val actorName = _uiState.value.userState.profile.name
        viewModelScope.launch {
            val res = getCloudRepository().updateTransportRouteStatus(
                routeId = routeId,
                routeCode = routeCode,
                verificationStatus = verificationStatus,
                operatingStatus = operatingStatus,
                sourceDocumentation = sourceDocumentation,
                actorName = actorName
            )
            showToast(
                if (res.isSuccess) "Route $routeCode updated to $verificationStatus"
                else "Could not update route status"
            )
        }
    }

    fun saveAdminTransportTerminal(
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
    ) {
        if (!_uiState.value.isTransportAdmin) {
            showToast("Admin authorization is required to manage terminals.")
            return
        }
        val actorName = _uiState.value.userState.profile.name
        viewModelScope.launch {
            val res = getCloudRepository().saveTransportTerminal(
                existingId = existingId,
                terminalName = terminalName,
                terminalType = terminalType,
                municipality = municipality,
                barangay = barangay,
                lat = lat,
                lng = lng,
                description = description,
                operatingHours = operatingHours,
                verificationStatus = verificationStatus,
                sourceDocumentation = sourceDocumentation,
                actorName = actorName
            )
            showToast(
                if (res.isSuccess) "Saved ${TerminalType.fromKey(terminalType).label}: $terminalName"
                else "Could not save terminal record"
            )
        }
    }

    fun deleteAdminTransportTerminal(terminalId: String, terminalName: String) {
        if (!_uiState.value.isTransportAdmin) {
            showToast("Admin authorization is required.")
            return
        }
        val actorName = _uiState.value.userState.profile.name
        viewModelScope.launch {
            val res = getCloudRepository().deleteTransportTerminal(terminalId, terminalName, actorName)
            showToast(if (res.isSuccess) "Removed terminal $terminalName" else "Could not remove terminal")
        }
    }

    // =========================================================================
    // PHASE 5 & 6: MULTI-STOP, RENAME, RECENT DESTINATIONS, OFFLINE MAPS & SYNC
    // =========================================================================

    fun planMultiStopJourney(waypoints: List<GeoPoint>) {
        if (waypoints.size < 2) {
            showToast("Select at least an origin and final destination")
            return
        }
        val cur = _uiState.value
        val journey = TripPlannerEngine.planMultiStopJourney(
            waypoints = waypoints,
            routes = cur.routes,
            stops = cur.stops,
            prefs = cur.userState.preferences
        )
        // Build combined TripPlan for map polyline preview from connected legs
        val connectedLegs = journey.segments.mapNotNull { it.plan }.flatMap { it.legs }
        val previewPlan = if (connectedLegs.isNotEmpty()) {
            TripPlan(
                fromName = waypoints.first().name,
                toName = waypoints.last().name,
                legs = connectedLegs,
                totalMinutes = journey.totalMinutes,
                totalDistanceKm = journey.totalDistanceKm,
                walkDistanceKm = journey.totalWalkKm,
                totalFare = if (!journey.hasUnverifiedFare) journey.verifiedFareSubtotal else null,
                observedFareSubtotal = journey.verifiedFareSubtotal,
                hasUnverifiedFare = journey.hasUnverifiedFare,
                transfers = journey.totalTransfers,
                fareType = cur.userState.preferences.fareType,
                fareSource = if (!journey.hasUnverifiedFare) "observed" else if (journey.verifiedFareSubtotal > 0) "partial" else "unverified",
                geometry = journey.combinedGeometry
            )
        } else null

        _uiState.update {
            it.copy(
                multiStopJourney = journey,
                originPoint = waypoints.first(),
                destinationPoint = waypoints.last(),
                activePlan = previewPlan,
                tripOptions = if (previewPlan != null) listOf(TripPlanOption("Multi-stop", "Maraming hintuan", previewPlan)) else emptyList(),
                selectedOptionIndex = 0,
                selectedStop = null,
                highlightedRouteId = null
            )
        }
        if (journey.hasUnconnectedSegment) {
            showToast("Some segments have no verified public transit link on file")
        } else {
            showToast("Planned ${waypoints.size}-stop Marinduque journey")
        }
    }

    fun clearMultiStopJourney() {
        _uiState.update { it.copy(multiStopJourney = null) }
    }

    fun renameSavedTrip(tripId: String, newTitle: String) {
        val clean = newTitle.trim()
        if (clean.isEmpty()) return
        _uiState.update { cur ->
            cur.copy(
                userState = cur.userState.copy(
                    savedTrips = cur.userState.savedTrips.map {
                        if (it.id == tripId) it.copy(title = clean) else it
                    }
                )
            )
        }
        viewModelScope.launch {
            val res = getCloudRepository().renameSavedTrip(currentUserId, tripId, clean)
            if (res.isSuccess) {
                showToast("Renamed saved journey")
            } else {
                offlineMapManager.enqueueSyncAction(
                    OfflineSyncAction(
                        dedupKey = "rename_trip_$tripId",
                        actionType = "rename_trip",
                        payloadJson = "$tripId|$clean",
                        queuedAtMs = System.currentTimeMillis()
                    )
                )
                showToast("Rename queued for sync when online")
            }
        }
    }

    fun renameSavedRoute(routeId: String, newAlias: String) {
        val clean = newAlias.trim()
        val updatedAliases = _uiState.value.userState.savedRouteAliases.toMutableMap()
        if (clean.isEmpty()) {
            updatedAliases.remove(routeId)
        } else {
            updatedAliases[routeId] = clean
        }
        _uiState.update { cur ->
            cur.copy(userState = cur.userState.copy(savedRouteAliases = updatedAliases))
        }
        viewModelScope.launch {
            val res = getCloudRepository().updateSavedRouteAliases(currentUserId, updatedAliases)
            showToast(if (res.isSuccess) "Updated saved route label" else "Saved label locally (sync pending)")
        }
    }

    fun deleteRecentDestination(destId: String) {
        _uiState.update { cur ->
            val next = cur.userState.recentDestinations.filterNot { it.id == destId }
            cur.copy(
                userState = cur.userState.copy(recentDestinations = next),
                recentSearches = next.take(6).map { GeoPoint(it.name, it.lat, it.lng) }
            )
        }
        viewModelScope.launch {
            getCloudRepository().deleteRecentDestination(currentUserId, destId)
        }
    }

    fun clearAllRecentDestinations() {
        _uiState.update { cur ->
            cur.copy(
                userState = cur.userState.copy(recentDestinations = emptyList()),
                recentSearches = emptyList()
            )
        }
        viewModelScope.launch {
            val res = getCloudRepository().clearAllRecentDestinations(currentUserId)
            showToast(if (res.isSuccess) "Cleared recent destination history" else "Cleared local recent history")
        }
    }

    fun setNetworkOnline(isOnline: Boolean) {
        liveGpsEngine.setNetworkOnline(isOnline)
        val prev = _uiState.value.connectionState
        if (!isOnline) {
            _uiState.update { it.copy(connectionState = CommuterConnectionState.OFFLINE) }
            return
        }
        if (prev == CommuterConnectionState.OFFLINE) {
            _uiState.update { it.copy(connectionState = CommuterConnectionState.RECONNECTING) }
            flushOfflineSyncQueue()
        } else {
            _uiState.update { it.copy(connectionState = CommuterConnectionState.ONLINE) }
        }
    }

    fun syncOfflineDirectoryNow() {
        refreshPublicOfflineDirectorySnapshot()
        flushOfflineSyncQueue()
        showToast("Offline Marinduque commuter directory updated")
    }

    private fun flushOfflineSyncQueue() {
        viewModelScope.launch {
            val pending = offlineMapManager.readPendingSyncActions()
            if (pending.isNotEmpty()) {
                _uiState.update { it.copy(connectionState = CommuterConnectionState.SYNCHRONIZING) }
                val cloud = getCloudRepository()
                for (action in pending) {
                    val result = when (action.actionType) {
                        "update_prefs" -> runCatching {
                            val prefs = syncJson.decodeFromString<UserPreferences>(action.payloadJson)
                            cloud.updatePreferences(currentUserId, prefs)
                        }.getOrElse { Result.failure(it) }
                        "rename_trip" -> {
                            val idx = action.payloadJson.indexOf('|')
                            if (idx > 0) {
                                val tripId = action.payloadJson.substring(0, idx)
                                val title = action.payloadJson.substring(idx + 1)
                                cloud.renameSavedTrip(currentUserId, tripId, title)
                            } else Result.success(Unit)
                        }
                        else -> Result.success(Unit)
                    }
                    if (result.isSuccess) {
                        offlineMapManager.removeSyncAction(action.dedupKey)
                    }
                }
            }
            refreshPublicOfflineDirectorySnapshot()
            _uiState.update { it.copy(connectionState = CommuterConnectionState.ONLINE) }
        }
    }

    fun startOfflineRegionDownload(regionId: String) {
        offlineMapManager.startOrResumeDownload(regionId)
    }

    fun pauseOfflineRegionDownload(regionId: String) {
        offlineMapManager.pauseDownload(regionId)
    }

    fun cancelOfflineRegionDownload(regionId: String) {
        offlineMapManager.cancelDownload(regionId)
    }

    fun deleteOfflineRegion(regionId: String) {
        offlineMapManager.deleteRegion(regionId)
        showToast("Deleted offline map region")
    }

    fun clearAllLocalOfflineData() {
        offlineMapManager.clearAllOfflineData()
        clearAllRecentDestinations()
        showToast("Cleared offline maps, cached directory & local history")
    }

    // =========================================================================
    // MARINDUQUE COMPLETE PLACES, ENVIRONMENT LAYERS & ADMIN QA WORKFLOW
    // =========================================================================

    private fun buildMergedPlaces(
        stops: List<Stop>,
        terminals: List<TransportTerminalRecord>,
        adminPlaces: List<MarinduquePlace>,
        osmPlaces: List<MarinduquePlace>
    ): List<MarinduquePlace> {
        val verifiedTransport = MarinduquePlacesRepository.buildVerifiedTransportPlaces(stops, terminals)
        return MarinduquePlacesRepository.deduplicatePlaces(adminPlaces + verifiedTransport + osmPlaces)
    }

    fun selectPlace(place: MarinduquePlace?) {
        _uiState.update {
            it.copy(
                selectedPlace = place,
                selectedStop = if (place != null) null else it.selectedStop
            )
        }
    }

    fun loadPlacesForArea(
        centerLat: Double,
        centerLng: Double,
        fullIslandOverview: Boolean = false
    ) {
        if (_uiState.value.isLoadingPlaces) return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingPlaces = true, placesError = null) }
            val res = MarinduquePlacesRepository.fetchOsmPlacesAround(
                centerLat = centerLat,
                centerLng = centerLng,
                fullIslandOverview = fullIslandOverview
            )
            res.onSuccess { osmList ->
                cachedOsmPlaces = osmList
                _uiState.update { cur ->
                    cur.copy(
                        isLoadingPlaces = false,
                        placesError = null,
                        places = buildMergedPlaces(cur.stops, cur.transportTerminals, cur.adminPlaces, cachedOsmPlaces)
                    )
                }
            }.onFailure { err ->
                _uiState.update { cur ->
                    cur.copy(
                        isLoadingPlaces = false,
                        placesError = err.message ?: "OpenStreetMap places temporarily unavailable offline."
                    )
                }
            }
        }
    }

    fun loadEnvironmentLayer(
        type: EnvironmentFeatureType,
        centerLat: Double = 13.395,
        centerLng: Double = 121.955
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingEnvironment = true) }
            val res = MarinduquePlacesRepository.fetchEnvironmentFeatures(type, centerLat, centerLng)
            res.onSuccess { list ->
                envFeaturesByType[type] = list
                _uiState.update { cur ->
                    cur.copy(
                        isLoadingEnvironment = false,
                        environmentFeatures = envFeaturesByType.values.flatten()
                    )
                }
            }.onFailure {
                _uiState.update { it.copy(isLoadingEnvironment = false) }
            }
        }
    }

    fun submitPlaceCorrection(
        place: MarinduquePlace,
        issueType: String,
        proposedName: String,
        proposedAddress: String,
        proposedHours: String,
        proposedContact: String,
        notes: String
    ) {
        val profile = _uiState.value.userState.profile
        val submission = PlaceCorrectionSubmission(
            id = "pcorr_${UUID.randomUUID().toString().take(8)}",
            placeId = place.id,
            placeName = place.name,
            categoryKey = place.categoryKey,
            municipality = place.municipality.ifBlank { MarinduquePlacesRepository.nearestMunicipality(place.lat, place.lng) },
            barangay = place.barangay,
            lat = place.lat,
            lng = place.lng,
            issueType = issueType,
            proposedName = proposedName.ifBlank { place.name },
            proposedAddress = proposedAddress,
            proposedHours = proposedHours,
            proposedContact = proposedContact,
            notes = notes,
            submittedBy = profile.name.ifBlank { "Commuter" },
            submittedAt = MarinduquePlacesRepository.todayIsoDate(),
            reviewStatus = "pending"
        )
        _uiState.update { cur ->
            val next = listOf(submission) + cur.placeCorrections
            placeRegistryStore.saveCorrections(next)
            cur.copy(placeCorrections = next)
        }
        showToast("Correction submitted for admin verification")
    }

    fun reviewPlaceCorrection(correctionId: String, approve: Boolean) {
        val cur = _uiState.value
        val target = cur.placeCorrections.firstOrNull { it.id == correctionId } ?: return
        val reviewer = cur.userState.profile.name.ifBlank { "MoryonGo Admin" }
        val today = MarinduquePlacesRepository.todayIsoDate()

        val updatedCorrections = cur.placeCorrections.map { item ->
            if (item.id == correctionId) {
                item.copy(
                    reviewStatus = if (approve) "approved" else "rejected",
                    reviewedBy = reviewer,
                    reviewedAt = today
                )
            } else item
        }
        placeRegistryStore.saveCorrections(updatedCorrections)

        var updatedAdminPlaces = cur.adminPlaces
        if (approve) {
            val nextStatus = when (target.issueType) {
                "closed_or_inactive" -> PlaceVerificationStatus.INACTIVE.key
                "duplicate" -> PlaceVerificationStatus.INACTIVE.key
                else -> PlaceVerificationStatus.VERIFIED.key
            }
            val existing = cur.places.firstOrNull { it.id == target.placeId }
            val resolved = MarinduquePlace(
                id = if (target.issueType == "new_place") "admin_place_${UUID.randomUUID().toString().take(8)}" else target.placeId,
                name = target.proposedName.ifBlank { target.placeName },
                categoryKey = target.categoryKey,
                subCategory = existing?.subCategory.orEmpty(),
                municipality = target.municipality,
                barangay = target.barangay.ifBlank { existing?.barangay.orEmpty() },
                address = target.proposedAddress.ifBlank { existing?.address.orEmpty() },
                lat = target.lat,
                lng = target.lng,
                description = target.notes.ifBlank { existing?.description.orEmpty() },
                operatingHours = target.proposedHours.ifBlank { existing?.operatingHours.orEmpty() },
                contactInfo = target.proposedContact.ifBlank { existing?.contactInfo.orEmpty() },
                dataSource = "MoryonGo Admin Verified",
                verificationStatusKey = nextStatus,
                lastVerifiedDate = today
            )
            updatedAdminPlaces = listOf(resolved) + updatedAdminPlaces.filterNot { it.id == resolved.id }
            placeRegistryStore.saveAdminPlaces(updatedAdminPlaces)
        }

        _uiState.update { state ->
            state.copy(
                placeCorrections = updatedCorrections,
                adminPlaces = updatedAdminPlaces,
                places = buildMergedPlaces(state.stops, state.transportTerminals, updatedAdminPlaces, cachedOsmPlaces)
            )
        }
        showToast(if (approve) "Approved & verified place update" else "Rejected place correction")
    }

    fun upsertAdminPlace(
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
    ) {
        val cleanName = name.trim()
        if (cleanName.isEmpty()) return
        val today = MarinduquePlacesRepository.todayIsoDate()
        val id = existingId?.takeIf { it.isNotBlank() } ?: "admin_place_${UUID.randomUUID().toString().take(8)}"
        val record = MarinduquePlace(
            id = id,
            name = cleanName,
            categoryKey = categoryKey,
            municipality = municipality,
            barangay = barangay.trim(),
            address = address.trim(),
            lat = lat,
            lng = lng,
            description = description.trim(),
            operatingHours = operatingHours.trim(),
            contactInfo = contactInfo.trim(),
            dataSource = "MoryonGo Admin Verified",
            verificationStatusKey = statusKey,
            lastVerifiedDate = if (statusKey == PlaceVerificationStatus.VERIFIED.key) today else null
        )
        _uiState.update { cur ->
            val nextAdmin = listOf(record) + cur.adminPlaces.filterNot { it.id == id }
            placeRegistryStore.saveAdminPlaces(nextAdmin)
            cur.copy(
                adminPlaces = nextAdmin,
                places = buildMergedPlaces(cur.stops, cur.transportTerminals, nextAdmin, cachedOsmPlaces)
            )
        }
        showToast("Saved place: $cleanName")
    }

    fun deduplicateAdminPlaces() {
        _uiState.update { cur ->
            val before = cur.adminPlaces.size
            val deduped = MarinduquePlacesRepository.deduplicatePlaces(cur.adminPlaces)
            placeRegistryStore.saveAdminPlaces(deduped)
            val removed = (before - deduped.size).coerceAtLeast(0)
            showToast(if (removed > 0) "Removed $removed duplicate place record(s)" else "No duplicate admin places found")
            cur.copy(
                adminPlaces = deduped,
                places = buildMergedPlaces(cur.stops, cur.transportTerminals, deduped, cachedOsmPlaces)
            )
        }
    }

    override fun onCleared() {
        liveGpsEngine.release()
        LiveTrackingForegroundService.stop(appContext)
        super.onCleared()
    }

    private companion object {
        const val TAG = "MoryonVM"
    }
}
