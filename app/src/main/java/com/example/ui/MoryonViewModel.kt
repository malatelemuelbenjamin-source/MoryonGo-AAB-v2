package com.example.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.CommunityPost
import com.example.data.CommuterProfile
import com.example.data.FareRule
import com.example.data.GeoPoint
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
import com.example.domain.TripPlannerEngine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Instant
import java.util.UUID

data class MoryonUiState(
    val isLoading: Boolean = true,
    val stops: List<Stop> = emptyList(),
    val routes: List<TransitRoute> = emptyList(),
    val fareRules: List<FareRule> = emptyList(),
    val posts: List<CommunityPost> = emptyList(),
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
    val planMessage: String? = null,
    // SANI assistant state
    val saniMessages: List<SaniMessage> = emptyList(),
    // Snackbar feedback
    val snackbarMessage: String? = null
)

class MoryonViewModel(application: Application) : AndroidViewModel(application) {
    private val repository = MoryonRepository(application)
    private val _uiState = MutableStateFlow(MoryonUiState())
    val uiState: StateFlow<MoryonUiState> = _uiState.asStateFlow()

    private var seedPosts: List<CommunityPost> = emptyList()

    init {
        viewModelScope.launch {
            val seed = repository.loadSeedBundle()
            seedPosts = seed.posts
            val persisted = repository.loadUserState(seed.defaultShortcuts)
            val combinedPosts = mergePosts(seedPosts, persisted)
            val greeting = SaniAssistantEngine.greeting(persisted.preferences.language)

            _uiState.update {
                it.copy(
                    isLoading = false,
                    stops = seed.stops,
                    routes = seed.routes,
                    fareRules = seed.fareRules,
                    posts = combinedPosts,
                    userState = persisted,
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

            val weather = repository.fetchMarinduqueWeather()
            _uiState.update { it.copy(weather = weather) }
        }
    }

    private fun mergePosts(seed: List<CommunityPost>, state: PersistedUserState): List<CommunityPost> {
        val all = (state.userPosts + seed).map { p ->
            val myVote = state.voteOverrides[p.id] ?: p.myVote
            val extraComments = state.commentOverrides[p.id].orEmpty()
            p.copy(
                score = p.score + myVote,
                myVote = myVote,
                comments = p.comments + extraComments
            )
        }
        return all.sortedByDescending { it.createdAt }
    }

    private fun updatePersisted(transform: (PersistedUserState) -> PersistedUserState) {
        _uiState.update { current ->
            val updated = transform(current.userState)
            viewModelScope.launch { repository.saveUserState(updated) }
            current.copy(
                userState = updated,
                posts = mergePosts(seedPosts, updated)
            )
        }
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

    fun setOrigin(point: GeoPoint) {
        _uiState.update { it.copy(originPoint = point) }
        val dest = _uiState.value.destinationPoint
        if (dest != null) {
            planTrip(point, dest)
        }
    }

    fun planTripToStop(stop: Stop) {
        val origin = _uiState.value.originPoint
        val dest = GeoPoint(stop.name, stop.lat, stop.lng)
        // If user is already at the exact same stop, auto-pick a contrasting origin so planning succeeds cleanly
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
        val result = TripPlannerEngine.planTrip(
            from = from,
            to = to,
            routes = current.routes,
            stops = current.stops,
            fareType = current.userState.preferences.fareType,
            fareRules = current.fareRules
        )
        _uiState.update {
            it.copy(
                originPoint = from,
                destinationPoint = to,
                activePlan = result.plan,
                planMessage = result.message,
                selectedStop = null,
                highlightedRouteId = null
            )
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
        val already = routeId in _uiState.value.userState.savedRouteIds
        updatePersisted { state ->
            val next = if (already) {
                state.savedRouteIds - routeId
            } else {
                listOf(routeId) + state.savedRouteIds
            }
            state.copy(savedRouteIds = next)
        }
        showToast(if (already) "Removed from Saved routes" else "Saved route")
    }

    fun savePlace(label: String, stop: Stop) {
        val place = SavedPlace(
            id = "sp_${UUID.randomUUID().toString().take(8)}",
            label = label.trim().ifBlank { stop.name },
            name = stop.name,
            lat = stop.lat,
            lng = stop.lng
        )
        updatePersisted { it.copy(savedPlaces = listOf(place) + it.savedPlaces) }
        showToast("Saved ${place.label}")
    }

    fun deleteSavedPlace(id: String) {
        updatePersisted { it.copy(savedPlaces = it.savedPlaces.filterNot { p -> p.id == id }) }
        showToast("Removed saved place")
    }

    fun saveActiveTrip() {
        val cur = _uiState.value
        val plan = cur.activePlan ?: return
        val dest = cur.destinationPoint ?: return
        val savedTrip = SavedTrip(
            id = "st_${UUID.randomUUID().toString().take(8)}",
            title = "${plan.fromName} → ${plan.toName}",
            from = cur.originPoint,
            to = dest,
            plan = plan,
            createdAt = Instant.now().toString()
        )
        updatePersisted { it.copy(savedTrips = listOf(savedTrip) + it.savedTrips) }
        showToast("Trip saved to Saved tab")
    }

    fun deleteSavedTrip(id: String) {
        updatePersisted { it.copy(savedTrips = it.savedTrips.filterNot { t -> t.id == id }) }
        showToast("Removed saved trip")
    }

    fun createCommunityPost(title: String, body: String, kind: String, routeId: String?) {
        val profile = _uiState.value.userState.profile
        val post = CommunityPost(
            id = "post_${UUID.randomUUID().toString().take(8)}",
            authorName = if (profile.signedIn) profile.name else "Marinduque Commuter",
            authorRole = profile.role,
            routeId = routeId,
            kind = kind,
            title = title.trim(),
            body = body.trim(),
            status = "published",
            createdAt = Instant.now().toString()
        )
        updatePersisted { it.copy(userPosts = listOf(post) + it.userPosts) }
        showToast("Posted to MoryonGo Community")
    }

    fun togglePostVote(postId: String, value: Int) {
        updatePersisted { state ->
            val currentVote = state.voteOverrides[postId] ?: 0
            val nextVote = if (currentVote == value) 0 else value
            state.copy(voteOverrides = state.voteOverrides + (postId to nextVote))
        }
    }

    fun addPostComment(postId: String, body: String) {
        val clean = body.trim()
        if (clean.isEmpty()) return
        val profile = _uiState.value.userState.profile
        val comment = PostComment(
            id = "cmt_${UUID.randomUUID().toString().take(8)}",
            authorName = if (profile.signedIn) profile.name else "Marinduque Commuter",
            authorRole = profile.role,
            body = clean,
            createdAt = Instant.now().toString()
        )
        updatePersisted { state ->
            val existing = state.commentOverrides[postId].orEmpty()
            state.copy(commentOverrides = state.commentOverrides + (postId to (existing + comment)))
        }
        showToast("Comment added")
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
            fareRules = cur.fareRules,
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
        val report = RideReport(
            id = "ride_${UUID.randomUUID().toString().take(8)}",
            kind = kind,
            bodyNumber = bodyNumber.trim(),
            routeName = routeName.trim(),
            location = location.trim(),
            description = description.trim(),
            createdAt = Instant.now().toString()
        )
        updatePersisted { it.copy(rideReports = listOf(report) + it.rideReports) }
        showToast("Ride report saved for moderator review")
    }

    fun submitRouteIssue(routeId: String?, routeName: String, category: String, message: String) {
        val report = RouteIssueReport(
            id = "rr_${UUID.randomUUID().toString().take(8)}",
            routeId = routeId,
            routeName = routeName,
            category = category,
            message = message.trim(),
            createdAt = Instant.now().toString()
        )
        updatePersisted { it.copy(routeIssueReports = listOf(report) + it.routeIssueReports) }
        showToast("Route issue submitted")
    }

    fun updatePreferences(transform: (UserPreferences) -> UserPreferences) {
        updatePersisted { it.copy(preferences = transform(it.preferences)) }
        // Re-compute active trip fare if fareType changed
        val cur = _uiState.value
        val dest = cur.destinationPoint
        if (cur.activePlan != null && dest != null) {
            planTrip(cur.originPoint, dest)
        }
    }

    fun signInLocal(name: String, email: String, role: String = "commuter") {
        val cleanName = name.trim().ifBlank { email.substringBefore("@").ifBlank { "Commuter" } }
        updatePersisted {
            it.copy(
                profile = CommuterProfile(
                    signedIn = true,
                    name = cleanName,
                    email = email.trim(),
                    role = role
                )
            )
        }
        showToast("Signed in as $cleanName")
    }

    fun signOutLocal() {
        updatePersisted {
            it.copy(profile = CommuterProfile())
        }
        showToast("Signed out")
    }
}
