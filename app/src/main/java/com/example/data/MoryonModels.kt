package com.example.data

import kotlinx.serialization.Serializable

@Serializable
data class SeedDataBundle(
    val generatedAt: String = "",
    val stops: List<Stop> = emptyList(),
    val routes: List<TransitRoute> = emptyList(),
    val fareRules: List<FareRule> = emptyList(),
    val posts: List<CommunityPost> = emptyList(),
    val defaultShortcuts: List<SavedPlace> = emptyList()
)

@Serializable
data class Stop(
    val id: String,
    val name: String,
    val lat: Double,
    val lng: Double,
    val barangay: String = "",
    val kind: String = "stop",
    val source: String = ""
)

@Serializable
data class TransitRoute(
    val id: String,
    val code: String,
    val name: String,
    val mode: String = "jeepney",
    val origin: String = "",
    val destination: String = "",
    val color: String = "#b3122c",
    val status: String = "published",
    val verified: Boolean = true,
    val notes: String = "",
    val fareClass: String = "puj",
    val fareRegular: Double? = null,
    val fareNote: String = "",
    val distanceKm: Double = 0.0,
    val stopIds: List<String> = emptyList(),
    val coords: List<List<Double>> = emptyList(),
    val stopIdx: Map<String, Int> = emptyMap()
)

@Serializable
data class FareRule(
    val code: String,
    val label: String,
    val baseFare: Double,
    val baseKm: Double,
    val perKm: Double,
    val rounding: Double = 0.25
)

@Serializable
data class GeoPoint(
    val name: String = "",
    val lat: Double,
    val lng: Double
)

@Serializable
data class TripLeg(
    val type: String, // "walk" or "ride"
    val fromName: String,
    val fromLat: Double,
    val fromLng: Double,
    val toName: String,
    val toLat: Double,
    val toLng: Double,
    val distanceKm: Double,
    val minutes: Double,
    val routeId: String? = null,
    val routeCode: String? = null,
    val routeName: String? = null,
    val mode: String? = null,
    val color: String? = null,
    val fare: Double = 0.0,
    val fareSource: String = "estimate",
    val routeNote: String? = null,
    val stopNames: List<String> = emptyList()
)

@Serializable
data class TripPlan(
    val fromName: String,
    val toName: String,
    val legs: List<TripLeg>,
    val totalMinutes: Double,
    val totalDistanceKm: Double,
    val totalFare: Double,
    val transfers: Int,
    val fareType: String = "regular",
    val fareSource: String = "estimate",
    val geometry: List<List<Double>> = emptyList()
)

@Serializable
data class PostComment(
    val id: String,
    val authorName: String,
    val authorRole: String = "commuter",
    val body: String,
    val createdAt: String
)

@Serializable
data class CommunityPost(
    val id: String,
    val authorName: String,
    val authorRole: String = "commuter",
    val routeId: String? = null,
    val kind: String = "route", // "general", "route", "terminal", "question"
    val title: String,
    val body: String,
    val status: String = "published",
    val createdAt: String,
    val score: Int = 0,
    val myVote: Int = 0,
    val comments: List<PostComment> = emptyList()
)

@Serializable
data class SavedPlace(
    val id: String,
    val label: String,
    val name: String = "",
    val lat: Double,
    val lng: Double
)

@Serializable
data class SavedTrip(
    val id: String,
    val title: String,
    val from: GeoPoint,
    val to: GeoPoint,
    val plan: TripPlan,
    val createdAt: String
)

@Serializable
data class RideReport(
    val id: String,
    val kind: String, // "overcharging", "harassment", "reckless"
    val bodyNumber: String,
    val routeName: String,
    val location: String,
    val description: String,
    val createdAt: String
)

@Serializable
data class RouteIssueReport(
    val id: String,
    val routeId: String?,
    val routeName: String,
    val category: String, // "suggestion", "bug", "wrong_route", "missing_route", "other"
    val message: String,
    val status: String = "submitted",
    val createdAt: String
)

@Serializable
data class CommuterProfile(
    val signedIn: Boolean = false,
    val name: String = "Commuter",
    val email: String = "",
    val role: String = "commuter"
)

@Serializable
data class UserPreferences(
    val themeMode: String = "system", // "system", "light", "dark"
    val language: String = "en", // "en", "fil"
    val fareType: String = "regular", // "regular", "discounted"
    val textSize: String = "normal", // "normal", "large", "xlarge"
    val highContrast: Boolean = false,
    val mapStyle: String = "parchment" // "parchment", "osm", "night"
) {
    val textScale: Float
        get() = when (textSize) {
            "large" -> 1.12f
            "xlarge" -> 1.24f
            else -> 1.0f
        }
}

@Serializable
data class PersistedUserState(
    val profile: CommuterProfile = CommuterProfile(),
    val preferences: UserPreferences = UserPreferences(),
    val savedRouteIds: List<String> = emptyList(),
    val savedPlaces: List<SavedPlace> = emptyList(),
    val savedTrips: List<SavedTrip> = emptyList(),
    val userPosts: List<CommunityPost> = emptyList(),
    val voteOverrides: Map<String, Int> = emptyMap(),
    val commentOverrides: Map<String, List<PostComment>> = emptyMap(),
    val rideReports: List<RideReport> = emptyList(),
    val routeIssueReports: List<RouteIssueReport> = emptyList()
)

data class WeatherInfo(
    val temperatureC: Double? = null,
    val condition: String? = null,
    val humidity: Int? = null,
    val windKmh: Double? = null,
    val isLoading: Boolean = false
)

data class SaniMessage(
    val id: String,
    val fromUser: Boolean,
    val text: String,
    val plan: TripPlan? = null,
    val suggestions: List<String> = emptyList()
)
