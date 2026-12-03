package com.example.ui

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.CommunityPost
import com.example.data.CommuterFareReport
import com.example.data.CommuterProfile
import com.example.data.DriverProfile
import com.example.data.GeoPoint
import com.example.data.MarinduqueDirectory
import com.example.data.MoryonCloudRepository
import com.example.data.MoryonRepository
import com.example.data.PersistedUserState
import com.example.data.PostComment
import com.example.data.RideReport
import com.example.data.RouteIssueReport
import com.example.data.SaniMessage
import com.example.data.SavedPlace
import com.example.data.SavedTrip
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TripPlan
import com.example.data.UserPreferences
import com.example.data.WeatherInfo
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
    // SANI assistant state
    val saniMessages: List<SaniMessage> = emptyList(),
    // Snackbar feedback
    val snackbarMessage: String? = null
) {
    val isRegisteredDriver: Boolean
        get() = driverProfile?.status == "active" && driverProfile.vehicleType in setOf("jeepney", "tricycle")
}

class MoryonViewModel(
    private val localRepository: MoryonRepository,
    private val cloudRepositoryFactory: () -> MoryonCloudRepository,
    private val currentUserId: String,
    initialDisplayName: String,
    initialEmail: String
) : ViewModel() {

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
    private var cloudPosts: List<CommunityPost> = emptyList()
    private var cloudFareReports: List<CommuterFareReport> = emptyList()
    private val cloudCommentsByPost = mutableMapOf<String, List<PostComment>>()
    private val localVoteState = mutableMapOf<String, Int>()

    init {
        viewModelScope.launch {
            val seed = localRepository.loadSeedBundle()
            // Guarantee zero hardcoded/fake fares in bundled routes
            baseRoutes = seed.routes.map { it.copy(fareRegular = null) }
            val greeting = SaniAssistantEngine.greeting(_uiState.value.userState.preferences.language)

            _uiState.update {
                it.copy(
                    isLoading = false,
                    stops = seed.stops,
                    routes = buildEnrichedRoutes(),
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

            startCloudListeners(cloudRepo)

            val weather = localRepository.fetchMarinduqueWeather()
            _uiState.update { it.copy(weather = weather) }
        }
    }

    private fun startCloudListeners(cloudRepository: MoryonCloudRepository) {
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
                            mapStyle = doc.mapStyle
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
                                    savedRouteIds = doc.savedRouteIds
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
                }
        }
    }

    private fun buildEnrichedRoutes(): List<TransitRoute> {
        val latestByRoute = cloudFareReports
            .filter { it.vehicleType == "jeepney" }
            .groupBy { it.routeId }
            .mapValues { (_, list) -> list.first() }
        return baseRoutes.map { route ->
            val latest = latestByRoute[route.id]
            if (latest != null) {
                val note = buildString {
                    append("Driver ${latest.authorName}")
                    if (latest.driverBodyNumber.isNotBlank()) append(" (${latest.driverBodyNumber})")
                    if (latest.note.isNotBlank()) append(" · ${latest.note}")
                }
                route.copy(fareRegular = latest.fareRegular, fareNote = note)
            } else {
                route.copy(fareRegular = null)
            }
        }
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
        val (options, message) = TripPlannerEngine.planTripOptions(
            from = from,
            to = to,
            routes = current.routes,
            stops = current.stops,
            fareType = current.userState.preferences.fareType
        )
        val updatedRecents = if (to.name.isNotBlank()) {
            (listOf(to) + current.recentSearches.filterNot { it.name.equals(to.name, ignoreCase = true) }).take(6)
        } else current.recentSearches
        _uiState.update {
            it.copy(
                originPoint = from,
                destinationPoint = to,
                activePlan = options.firstOrNull()?.plan,
                tripOptions = options,
                selectedOptionIndex = 0,
                planMessage = message,
                recentSearches = updatedRecents,
                selectedStop = null,
                highlightedRouteId = null
            )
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
        _uiState.update { it.copy(showAllStops = show) }
    }

    fun toggleShowJeepneyRoutes(show: Boolean) {
        _uiState.update { it.copy(showJeepneyRoutes = show) }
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
        if (vehicleType !in setOf("jeepney", "tricycle")) {
            showToast("Only Jeepney and Tricycle drivers are supported.")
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
            val modeLabel = if (vehicleType == "tricycle") "Tricycle" else "Jeepney"
            showToast(
                if (res.isSuccess) "$modeLabel driver profile saved"
                else "Could not save driver profile"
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
            showToast("Only registered Jeepney or Tricycle drivers can publish fares")
            return
        }
        val route = baseRoutes.firstOrNull { it.id == routeId } ?: return
        val effectiveMode = vehicleTypeOverride?.takeIf { it in setOf("jeepney", "tricycle") } ?: driver.vehicleType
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
            showToast("Only registered Jeepney or Tricycle drivers can publish fares")
            return
        }
        val barangay = MarinduqueDirectory.findBarangayById(barangayId) ?: return
        val effectiveMode = vehicleTypeOverride?.takeIf { it in setOf("jeepney", "tricycle") } ?: driver.vehicleType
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
            getCloudRepository().updatePreferences(currentUserId, nextPrefs)
        }
    }

    private companion object {
        const val TAG = "MoryonVM"
    }
}
