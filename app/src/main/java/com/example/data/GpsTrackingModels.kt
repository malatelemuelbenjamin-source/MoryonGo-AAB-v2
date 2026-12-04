package com.example.data

import android.content.Context
import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

enum class GpsTrackingStatus(val label: String) {
    STOPPED("Stopped"),
    ACQUIRING("Acquiring GPS..."),
    ACTIVE("Active"),
    PAUSED("Paused"),
    WEAK_SIGNAL("Weak GPS Signal"),
    DISCONNECTED("Disconnected"),
    PERMISSION_DENIED("Permission Required")
}

enum class TrackingAudience(
    val key: String,
    val label: String,
    val description: String
) {
    PRIVATE_ONLY(
        key = "private_only",
        label = "Private Only",
        description = "Only visible to you on your own device & account"
    ),
    AUTHORIZED_MONITORS(
        key = "authorized_monitors",
        label = "Authorized Monitors",
        description = "Visible to you & authorized MoryonGo transport monitors"
    ),
    COMMUNITY_LIVE(
        key = "community_live",
        label = "Community Live Map",
        description = "Visible to signed-in MoryonGo commuters while actively sharing"
    );

    companion object {
        val allowedKeys = entries.map { it.key }.toSet()
        fun fromKey(key: String?): TrackingAudience =
            entries.firstOrNull { it.key == key } ?: PRIVATE_ONLY
    }
}

enum class LiveSessionDerivedState(val key: String, val label: String) {
    ACTIVE("active", "Active"),
    PAUSED("paused", "Paused"),
    ENDED("ended", "Ended"),
    STALE("stale", "Stale"),
    DISCONNECTED("disconnected", "Disconnected")
}

@Serializable
data class LiveGpsPoint(
    val lat: Double,
    val lng: Double,
    val speedKmh: Double = 0.0,
    val accuracyM: Float = 0f,
    val heading: Float = 0f,
    val timestampMs: Long = System.currentTimeMillis()
)

@Serializable
data class LiveFareRateConfig(
    val vehicleType: String = "jeepney", // strictly "jeepney", "tricycle", or "ferry"
    val baseFarePhp: Double = 13.0,
    val baseDistanceKm: Double = 4.0,
    val perKmPhp: Double = 2.0,
    val fareType: String = "regular", // "regular" or "discounted" (20% off)
    val broadcastBeacon: Boolean = false,
    val bodyNumber: String = "",
    val routeCode: String = "",
    val routeName: String = "",
    val municipality: String = "Boac",
    // Consent-gated Live GPS Tracking extensions (all defaulted for 100% backward compatibility)
    val sharingEnabled: Boolean = false,
    val allowedAudience: String = TrackingAudience.PRIVATE_ONLY.key,
    val recordJourneyPath: Boolean = true,
    val retentionDays: Int = 30,
    val destinationId: String = "",
    val destinationName: String = ""
)

data class LiveMeterState(
    val status: GpsTrackingStatus = GpsTrackingStatus.STOPPED,
    val tripCode: String = "",
    val config: LiveFareRateConfig = LiveFareRateConfig(),
    val originName: String = "",
    val currentLat: Double? = null,
    val currentLng: Double? = null,
    val speedKmh: Double = 0.0,
    val accuracyM: Float = 0f,
    val heading: Float = 0f,
    val totalDistanceKm: Double = 0.0,
    val elapsedSeconds: Long = 0L,
    val calculatedFarePhp: Double = 0.0,
    val trailPoints: List<LiveGpsPoint> = emptyList(),
    val lastFixTimestampMs: Long = 0L,
    val statusMessage: String? = null,
    val startedAtMs: Long = 0L,
    // Real-time GPS tracking & reliability metadata
    val sessionId: String = "",
    val sharingEnabled: Boolean = false,
    val allowedAudience: String = TrackingAudience.PRIVATE_ONLY.key,
    val recordJourneyPath: Boolean = true,
    val retentionDays: Int = 30,
    val destinationId: String = "",
    val destinationName: String = "",
    val hasAccuracy: Boolean = false,
    val hasHeading: Boolean = false,
    val hasSpeed: Boolean = false,
    val isMockFixDetected: Boolean = false,
    val isLowBattery: Boolean = false,
    val isNetworkOnline: Boolean = true,
    val queuedUpdatesCount: Int = 0,
    val cloudWriteCount: Int = 0,
    val effectiveThrottleMs: Long = 8000L
) {
    val isRunning: Boolean
        get() = status == GpsTrackingStatus.ACTIVE ||
            status == GpsTrackingStatus.ACQUIRING ||
            status == GpsTrackingStatus.WEAK_SIGNAL ||
            status == GpsTrackingStatus.PAUSED ||
            status == GpsTrackingStatus.DISCONNECTED

    val isDistanceReliable: Boolean
        get() = trailPoints.size >= 2 && totalDistanceKm >= 0.01 && !isMockFixDetected
}

@Serializable
data class LiveTrackingSession(
    val sessionId: String,
    val userId: String,
    val displayName: String,
    val status: String, // "active", "paused", "ended"
    val sharingEnabled: Boolean,
    val allowedAudience: String, // "private_only", "authorized_monitors", "community_live"
    val startedAtMs: Long,
    val lastUpdatedAtMs: Long,
    val destinationId: String = "",
    val destinationName: String = "",
    val originName: String = "",
    val journeyId: String = "",
    val municipality: String = "Boac",
    val vehicleType: String = "jeepney",
    val routeName: String = "",
    val latitude: Double,
    val longitude: Double,
    val accuracy: Double = -1.0, // -1.0 means unavailable
    val heading: Double = -1.0,  // -1.0 means unavailable
    val speed: Double = -1.0,    // -1.0 means unavailable (km/h)
    val locationTimestampMs: Long,
    val pointCount: Int = 0,
    val distanceKm: Double = 0.0,
    val expiresAtMs: Long = 0L
) {
    val hasAccuracy: Boolean get() = accuracy >= 0.0
    val hasHeading: Boolean get() = heading in 0.0..360.0
    val hasSpeed: Boolean get() = speed >= 0.0

    fun derivedState(nowMs: Long = System.currentTimeMillis()): LiveSessionDerivedState {
        if (status == "ended") return LiveSessionDerivedState.ENDED
        if (status == "paused") return LiveSessionDerivedState.PAUSED
        if (expiresAtMs > 0L && nowMs > expiresAtMs) return LiveSessionDerivedState.DISCONNECTED
        val refMs = maxOf(lastUpdatedAtMs, locationTimestampMs)
        val ageSec = ((nowMs - refMs).coerceAtLeast(0L)) / 1000L
        return when {
            ageSec > 90L -> LiveSessionDerivedState.DISCONNECTED
            ageSec > 30L -> LiveSessionDerivedState.STALE
            else -> LiveSessionDerivedState.ACTIVE
        }
    }

    fun elapsedSeconds(nowMs: Long = System.currentTimeMillis()): Long {
        if (startedAtMs <= 0L) return 0L
        val endRef = if (status == "ended") maxOf(lastUpdatedAtMs, startedAtMs) else nowMs
        return ((endRef - startedAtMs).coerceAtLeast(0L)) / 1000L
    }
}

@Serializable
data class TrackingPermission(
    val userId: String,
    val sharingEnabled: Boolean = false,
    val allowedAudience: String = TrackingAudience.PRIVATE_ONLY.key,
    val recordJourneyPath: Boolean = true,
    val retentionDays: Int = 30,
    val consentAcceptedAtMs: Long = 0L
)

@Serializable
data class TrackingHistoryRecord(
    val id: String,
    val sessionId: String,
    val journeyDate: String,
    val startedAtMs: Long,
    val endedAtMs: Long,
    val originName: String,
    val destinationName: String,
    val destinationId: String = "",
    val municipality: String = "Boac",
    val vehicleType: String = "jeepney",
    val routeName: String = "",
    val distanceKm: Double = 0.0,
    val distanceReliable: Boolean = false,
    val durationSeconds: Long = 0L,
    val pointCount: Int = 0,
    val trailPoints: List<LiveGpsPoint> = emptyList(),
    val status: String = "ended",
    val retentionExpiresAtMs: Long = 0L,
    val createdAt: String = ""
) {
    fun isExpired(nowMs: Long = System.currentTimeMillis()): Boolean =
        retentionExpiresAtMs > 0L && nowMs > retentionExpiresAtMs
}

@Serializable
data class LiveTrackingCheckpoint(
    val sessionId: String,
    val tripCode: String,
    val config: LiveFareRateConfig,
    val originName: String,
    val startedAtMs: Long,
    val elapsedSeconds: Long,
    val totalDistanceKm: Double,
    val savedAtMs: Long,
    val trailPoints: List<LiveGpsPoint> = emptyList()
)

class LiveTrackingCheckpointStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun save(checkpoint: LiveTrackingCheckpoint) {
        runCatching {
            val trimmed = checkpoint.copy(trailPoints = checkpoint.trailPoints.takeLast(180))
            prefs.edit().putString(KEY_ACTIVE_CHECKPOINT, json.encodeToString(trimmed)).apply()
        }
    }

    fun loadValid(nowMs: Long = System.currentTimeMillis()): LiveTrackingCheckpoint? {
        val raw = prefs.getString(KEY_ACTIVE_CHECKPOINT, null) ?: return null
        val cp = runCatching { json.decodeFromString<LiveTrackingCheckpoint>(raw) }.getOrNull() ?: return null
        // Discard checkpoints older than 8 hours to prevent stale session resurrection
        if ((nowMs - cp.savedAtMs) > 8L * 3600_000L) {
            clear()
            return null
        }
        return cp
    }

    fun clear() {
        prefs.edit().remove(KEY_ACTIVE_CHECKPOINT).apply()
    }

    private companion object {
        const val PREFS_NAME = "moryongo_live_tracking_checkpoint"
        const val KEY_ACTIVE_CHECKPOINT = "active_checkpoint_json"
    }
}

@Serializable
data class GpsVehicleBeacon(
    val userId: String,
    val displayName: String,
    val vehicleType: String, // "jeepney", "tricycle", "ferry"
    val bodyNumber: String,
    val routeCode: String,
    val routeName: String,
    val municipality: String,
    val lat: Double,
    val lng: Double,
    val speedKmh: Double,
    val accuracyM: Double,
    val heading: Double,
    val tripId: String,
    val status: String, // "active", "paused", "stopped"
    val updatedAtMs: Long
) {
    fun connectionState(nowMs: Long = System.currentTimeMillis()): GpsTrackingStatus {
        if (status == "paused") return GpsTrackingStatus.PAUSED
        if (status == "stopped") return GpsTrackingStatus.STOPPED
        val ageSec = ((nowMs - updatedAtMs).coerceAtLeast(0L)) / 1000L
        return when {
            ageSec > 90L -> GpsTrackingStatus.DISCONNECTED
            accuracyM > 45.0 || ageSec > 35L -> GpsTrackingStatus.WEAK_SIGNAL
            else -> GpsTrackingStatus.ACTIVE
        }
    }
}

@Serializable
data class GpsRecordedTrip(
    val id: String,
    val tripCode: String,
    val vehicleType: String,
    val originName: String,
    val destinationName: String,
    val municipality: String,
    val distanceKm: Double,
    val durationSeconds: Long,
    val calculatedFare: Double,
    val fareType: String,
    val pointCount: Int,
    val trailPoints: List<LiveGpsPoint>,
    val status: String,
    val createdAt: String
)

@Keep
@IgnoreExtraProperties
data class FirestoreLiveTrackingSession(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val status: String = "active",
    val sharingEnabled: Boolean = false,
    val allowedAudience: String = "private_only",
    val startedAt: Timestamp? = null,
    val lastUpdatedAt: Timestamp? = null,
    val destinationId: String = "",
    val destinationName: String = "",
    val originName: String = "",
    val journeyId: String = "",
    val municipality: String = "Boac",
    val vehicleType: String = "jeepney",
    val routeName: String = "",
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val accuracy: Double = -1.0,
    val heading: Double = -1.0,
    val speed: Double = -1.0,
    val locationTimestampMs: Long = 0L,
    val pointCount: Long = 0L,
    val distanceKm: Double = 0.0,
    val expiresAtMs: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreTrackingPermission(
    @DocumentId val id: String = "",
    val userId: String = "",
    val sharingEnabled: Boolean = false,
    val allowedAudience: String = "private_only",
    val recordJourneyPath: Boolean = true,
    val retentionDays: Long = 30L,
    val consentAcceptedAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreTrackingHistoryRecord(
    @DocumentId val id: String = "",
    val sessionId: String = "",
    val journeyDate: String = "",
    val startedAtMs: Long = 0L,
    val endedAtMs: Long = 0L,
    val originName: String = "",
    val destinationName: String = "",
    val destinationId: String = "",
    val municipality: String = "Boac",
    val vehicleType: String = "jeepney",
    val routeName: String = "",
    val distanceKm: Double = 0.0,
    val distanceReliable: Boolean = false,
    val durationSeconds: Long = 0L,
    val pointCount: Long = 0L,
    val trailEncoded: String = "",
    val status: String = "ended",
    val retentionExpiresAtMs: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreGpsVehicle(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val vehicleType: String = "jeepney",
    val bodyNumber: String = "",
    val routeCode: String = "",
    val routeName: String = "",
    val municipality: String = "Boac",
    val lat: Double = 0.0,
    val lng: Double = 0.0,
    val speedKmh: Double = 0.0,
    val accuracyM: Double = 0.0,
    val heading: Double = 0.0,
    val tripId: String = "",
    val status: String = "active",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreGpsTrip(
    @DocumentId val id: String = "",
    val tripCode: String = "",
    val vehicleType: String = "jeepney",
    val originName: String = "",
    val destinationName: String = "",
    val municipality: String = "Boac",
    val distanceKm: Double = 0.0,
    val durationSeconds: Long = 0L,
    val calculatedFare: Double = 0.0,
    val fareType: String = "regular",
    val pointCount: Long = 0L,
    val trailEncoded: String = "",
    val status: String = "completed",
    @ServerTimestamp val createdAt: Timestamp? = null
)

object GpsTrailCodec {
    fun encode(points: List<LiveGpsPoint>, maxPoints: Int = 240): String {
        if (points.isEmpty()) return ""
        val step = (points.size / maxPoints).coerceAtLeast(1)
        val sampled = buildList {
            points.forEachIndexed { idx, p ->
                if (idx == 0 || idx == points.lastIndex || idx % step == 0) add(p)
            }
        }.take(maxPoints)
        return sampled.joinToString(";") { p ->
            "%.5f,%.5f".format(java.util.Locale.US, p.lat, p.lng)
        }.take(14900)
    }

    fun decode(encoded: String): List<LiveGpsPoint> {
        if (encoded.isBlank()) return emptyList()
        return encoded.split(";").mapNotNull { token ->
            val parts = token.split(",")
            if (parts.size < 2) return@mapNotNull null
            val lat = parts[0].toDoubleOrNull() ?: return@mapNotNull null
            val lng = parts[1].toDoubleOrNull() ?: return@mapNotNull null
            if (lat in -90.0..90.0 && lng in -180.0..180.0) LiveGpsPoint(lat, lng) else null
        }
    }
}

object MarinduqueMunicipalityCenters {
    val centers: Map<String, Pair<Double, Double>> = mapOf(
        "Boac" to (13.4466 to 121.8417),
        "Mogpog" to (13.4744 to 121.8606),
        "Gasan" to (13.3268 to 121.8466),
        "Buenavista" to (13.2546 to 121.9445),
        "Torrijos" to (13.3212 to 122.0835),
        "Santa Cruz" to (13.4765 to 122.0273)
    )

    fun nearestMunicipality(lat: Double, lng: Double): String {
        return centers.minByOrNull { (_, coords) ->
            val dLat = lat - coords.first
            val dLng = lng - coords.second
            dLat * dLat + dLng * dLng
        }?.key ?: "Boac"
    }
}
