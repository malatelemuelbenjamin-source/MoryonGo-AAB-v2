package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable

enum class GpsTrackingStatus(val label: String) {
    STOPPED("Stopped"),
    ACQUIRING("Acquiring GPS..."),
    ACTIVE("Active"),
    PAUSED("Paused"),
    WEAK_SIGNAL("Weak GPS Signal"),
    DISCONNECTED("Disconnected"),
    PERMISSION_DENIED("Permission Required")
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
    val municipality: String = "Boac"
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
    val startedAtMs: Long = 0L
) {
    val isRunning: Boolean
        get() = status == GpsTrackingStatus.ACTIVE ||
            status == GpsTrackingStatus.ACQUIRING ||
            status == GpsTrackingStatus.WEAK_SIGNAL ||
            status == GpsTrackingStatus.PAUSED ||
            status == GpsTrackingStatus.DISCONNECTED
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
