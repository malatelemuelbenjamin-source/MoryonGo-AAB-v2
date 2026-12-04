package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable

@Serializable
data class SeedDataBundle(
    val generatedAt: String = "",
    val stops: List<Stop> = emptyList(),
    val routes: List<TransitRoute> = emptyList(),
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
    val fare: Double? = null, // Only populated when an actual documented observed fare applies
    val fareSource: String = "unverified", // "observed" or "unverified"
    val fareNote: String? = null,
    val routeNote: String? = null,
    val stopNames: List<String> = emptyList(),
    val instructionType: String = "public_transit", // "walk_road", "public_transit", "gps_recorded"
    val verified: Boolean = true,
    val fareVerifiedDate: String? = null
)

@Serializable
data class TripPlan(
    val fromName: String,
    val toName: String,
    val legs: List<TripLeg>,
    val totalMinutes: Double,
    val totalDistanceKm: Double,
    val walkDistanceKm: Double = 0.0,
    val totalFare: Double? = null, // Non-null only when every ride leg has an observed fare
    val observedFareSubtotal: Double = 0.0,
    val hasUnverifiedFare: Boolean = false,
    val transfers: Int,
    val fareType: String = "regular",
    val fareSource: String = "unverified", // "observed", "partial", or "unverified"
    val verificationSummary: String = "verified", // "verified", "partial", "unverified"
    val fareVerifiedDate: String? = null,
    val geometry: List<List<Double>> = emptyList()
)

@Serializable
data class PostComment(
    val id: String,
    val authorId: String = "",
    val authorName: String,
    val authorRole: String = "commuter",
    val body: String,
    val createdAt: String
)

@Serializable
data class CommunityPost(
    val id: String,
    val authorId: String = "",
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
    val isCloudBacked: Boolean = true,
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
    val totalMinutes: Double = 0.0,
    val observedFare: Double? = null,
    val hasUnverifiedFare: Boolean = false,
    val transfers: Int = 0,
    val fareType: String = "regular",
    val plan: TripPlan? = null,
    val createdAt: String = ""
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
    val category: String, // "wrong_route", "missing_route", "fare_update", "suggestion", "bug", "other"
    val message: String,
    val status: String = "submitted",
    val createdAt: String
)

@Serializable
data class CommuterProfile(
    val signedIn: Boolean = false,
    val uid: String = "",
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
    val mapStyle: String = "osm", // "osm", "parchment", "satellite", "night"
    // Phase 5 Commuter Preferences (all optional with safe defaults)
    val preferredMode: String = "all", // "all", "jeepney", "tricycle", "ferry"
    val routePreference: String = "fastest", // "fastest", "cheapest", "fewer_transfers", "least_walking"
    val maxWalkKm: Double = 2.8, // 0.8, 1.5, 2.8
    val favoriteMunicipalities: List<String> = emptyList(),
    val recordRecentDestinations: Boolean = true,
    val gpsBatteryProfile: String = "balanced" // "high_accuracy", "balanced", "battery_saver"
) {
    val textScale: Float
        get() = when (textSize) {
            "large" -> 1.12f
            "xlarge" -> 1.24f
            else -> 1.0f
        }
}

@Serializable
data class RecentDestination(
    val id: String,
    val name: String,
    val barangay: String = "",
    val lat: Double,
    val lng: Double,
    val updatedAt: String = ""
)

@Serializable
data class MultiStopLegSegment(
    val index: Int,
    val from: GeoPoint,
    val to: GeoPoint,
    val plan: TripPlan? = null,
    val isConnected: Boolean = false,
    val unavailableReason: String? = null
)

@Serializable
data class MultiStopJourneyPlan(
    val waypoints: List<GeoPoint> = emptyList(),
    val segments: List<MultiStopLegSegment> = emptyList(),
    val totalMinutes: Double = 0.0,
    val totalDistanceKm: Double = 0.0,
    val totalWalkKm: Double = 0.0,
    val totalTransfers: Int = 0,
    val verifiedFareSubtotal: Double = 0.0,
    val hasUnverifiedFare: Boolean = false,
    val hasUnconnectedSegment: Boolean = false,
    val combinedGeometry: List<List<Double>> = emptyList()
)

data class BilingualNavInstruction(
    val titleEn: String,
    val titleFil: String,
    val detailEn: String,
    val detailFil: String,
    val categoryBadgeEn: String,
    val categoryBadgeFil: String,
    val instructionType: String // "walk_road" | "public_transit" | "gps_recorded"
)

enum class GpsBatteryProfile(
    val key: String,
    val labelEn: String,
    val labelFil: String,
    val minTimeMs: Long,
    val minDistanceM: Float,
    val beaconThrottleMs: Long
) {
    HIGH_ACCURACY("high_accuracy", "High Accuracy (2s)", "Mataas na GPS (2s)", 2000L, 3f, 5000L),
    BALANCED("balanced", "Balanced (4s)", "Balanse (4s)", 4000L, 8f, 8000L),
    BATTERY_SAVER("battery_saver", "Battery Saver (8s)", "Tipid Baterya (8s)", 8000L, 15f, 15000L);

    companion object {
        fun fromKey(key: String): GpsBatteryProfile =
            entries.firstOrNull { it.key.equals(key, ignoreCase = true) } ?: BALANCED
    }
}

enum class CommuterConnectionState(val labelEn: String, val labelFil: String) {
    ONLINE("Online", "Online"),
    OFFLINE("Offline", "Offline"),
    RECONNECTING("Reconnecting", "Kumokonekta ulit"),
    SYNCHRONIZING("Synchronizing", "Nagsi-sync")
}

@Serializable
data class PersistedUserState(
    val profile: CommuterProfile = CommuterProfile(),
    val preferences: UserPreferences = UserPreferences(),
    val savedRouteIds: List<String> = emptyList(),
    val savedRouteAliases: Map<String, String> = emptyMap(),
    val savedPlaces: List<SavedPlace> = emptyList(),
    val savedTrips: List<SavedTrip> = emptyList(),
    val recentDestinations: List<RecentDestination> = emptyList(),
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

// --- Canonical Firestore Models (@Keep + @IgnoreExtraProperties + @DocumentId + defaults) ---

@Keep
@IgnoreExtraProperties
data class FirestoreUserProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "Commuter",
    val email: String = "",
    val themeMode: String = "system",
    val language: String = "en",
    val fareType: String = "regular",
    val textSize: String = "normal",
    val highContrast: Boolean = false,
    val mapStyle: String = "osm",
    val savedRouteIds: List<String> = emptyList(),
    val savedRouteAliases: Map<String, String> = emptyMap(),
    val preferredMode: String = "all",
    val routePreference: String = "fastest",
    val maxWalkKm: Double = 2.8,
    val favoriteMunicipalities: List<String> = emptyList(),
    val recordRecentDestinations: Boolean = true,
    val gpsBatteryProfile: String = "balanced",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreRecentDestination(
    @DocumentId val id: String = "",
    val name: String = "",
    val barangay: String = "",
    val lat: Double = 0.0,
    val lng: Double = 0.0,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreSavedPlace(
    @DocumentId val id: String = "",
    val label: String = "",
    val name: String = "",
    val lat: Double = 0.0,
    val lng: Double = 0.0,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreSavedTrip(
    @DocumentId val id: String = "",
    val title: String = "",
    val fromName: String = "",
    val fromLat: Double = 0.0,
    val fromLng: Double = 0.0,
    val toName: String = "",
    val toLat: Double = 0.0,
    val toLng: Double = 0.0,
    val totalMinutes: Double = 0.0,
    val observedFare: Double? = null,
    val hasUnverifiedFare: Boolean = false,
    val transfers: Long = 0L,
    val fareType: String = "regular",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreRideReport(
    @DocumentId val id: String = "",
    val kind: String = "overcharging",
    val bodyNumber: String = "",
    val routeName: String = "",
    val location: String = "",
    val description: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreRouteIssue(
    @DocumentId val id: String = "",
    val routeId: String? = null,
    val routeName: String = "",
    val category: String = "wrong_route",
    val message: String = "",
    val status: String = "submitted",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreCommunityPost(
    @DocumentId val id: String = "",
    val authorId: String = "",
    val authorName: String = "",
    val routeId: String? = null,
    val kind: String = "route",
    val title: String = "",
    val body: String = "",
    val status: String = "published",
    val score: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestorePostComment(
    @DocumentId val id: String = "",
    val authorId: String = "",
    val authorName: String = "",
    val body: String = "",
    val status: String = "published",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Serializable
data class DriverProfile(
    val userId: String = "",
    val driverName: String = "",
    val vehicleType: String = "jeepney", // strictly "jeepney" or "tricycle"
    val bodyNumber: String = "",
    val plateNumber: String = "",
    val municipality: String = "Boac",
    val routeOrToda: String = "",
    val status: String = "active"
)

@Keep
@IgnoreExtraProperties
data class FirestoreDriverProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val driverName: String = "",
    val vehicleType: String = "jeepney",
    val bodyNumber: String = "",
    val plateNumber: String = "",
    val municipality: String = "Boac",
    val routeOrToda: String = "",
    val status: String = "active",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Serializable
data class CommuterFareReport(
    val id: String,
    val routeId: String,
    val routeCode: String,
    val routeName: String,
    val vehicleType: String = "jeepney", // strictly "jeepney" or "tricycle"
    val driverBodyNumber: String = "",
    val fareRegular: Double,
    val note: String = "",
    val authorId: String = "",
    val authorName: String = "",
    val createdAt: String = ""
)

@Keep
@IgnoreExtraProperties
data class FirestoreFareReport(
    @DocumentId val id: String = "",
    val routeId: String = "",
    val routeCode: String = "",
    val routeName: String = "",
    val vehicleType: String = "jeepney",
    val driverBodyNumber: String = "",
    val fareRegular: Double = 0.0,
    val note: String = "",
    val authorId: String = "",
    val authorName: String = "",
    val status: String = "published",
    @ServerTimestamp val createdAt: Timestamp? = null
)
