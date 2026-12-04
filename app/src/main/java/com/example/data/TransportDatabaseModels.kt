package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable

/**
 * Strictly enforced Marinduque transport modes:
 * ONLY Jeepney, Tricycle, and Ferry (plus Walk for commuter legs).
 * Bus and Van are explicitly excluded per MoryonGo operational scope.
 */
enum class TransportMode(val key: String, val label: String, val defaultColorHex: String) {
    JEEPNEY("jeepney", "Jeepney", "#B3122C"),
    TRICYCLE("tricycle", "Tricycle", "#D97706"),
    FERRY("ferry", "Ferry", "#1D4ED8");

    companion object {
        val allowedKeys = setOf("jeepney", "tricycle", "ferry")
        fun fromKey(key: String?): TransportMode =
            entries.firstOrNull { it.key.equals(key?.trim(), ignoreCase = true) } ?: JEEPNEY
    }
}

enum class VerificationWorkflowStatus(val key: String, val label: String) {
    DRAFT("draft", "Draft"),
    PENDING_VERIFICATION("pending_verification", "Pending Verification"),
    VERIFIED("verified", "Verified"),
    REJECTED("rejected", "Rejected"),
    NEEDS_UPDATING("needs_updating", "Needs Updating"),
    INACTIVE("inactive", "Inactive");

    companion object {
        fun fromKey(key: String?): VerificationWorkflowStatus =
            entries.firstOrNull { it.key == key } ?: DRAFT
    }
}

enum class TerminalType(val key: String, val label: String, val transportModeKey: String) {
    JEEPNEY_TERMINAL("jeepney_terminal", "Jeepney Terminal", "jeepney"),
    TRICYCLE_TERMINAL("tricycle_terminal", "Tricycle TODA Terminal", "tricycle"),
    FERRY_PORT("ferry_port", "Ferry Port", "ferry"),
    BOARDING_POINT("boarding_point", "Boarding Point", "jeepney"),
    DROPOFF_POINT("dropoff_point", "Drop-off Point", "jeepney");

    companion object {
        fun fromKey(key: String?): TerminalType =
            entries.firstOrNull { it.key == key } ?: BOARDING_POINT
    }
}

@Serializable
data class TransportRouteRecord(
    val id: String,
    val routeCode: String,
    val routeName: String,
    val transportType: String, // "jeepney", "tricycle", "ferry"
    val municipality: String,
    val originLocation: String,
    val destinationLocation: String,
    val stopSequence: List<String> = emptyList(),
    val estimatedDistanceKm: Double = 0.0,
    val estimatedDurationMin: Int = 0,
    val operatingSchedule: String = "", // empty => UI displays "Schedule not yet verified"
    val operatingStatus: String = "active", // "active", "seasonal", "suspended", "inactive"
    val verificationStatus: String = "draft",
    val sourceDocumentation: String = "",
    val colorHex: String = "#B3122C",
    val lastVerifiedAt: String? = null,
    val createdBy: String = "",
    val updatedAt: String = ""
)

@Serializable
data class TransportTerminalRecord(
    val id: String,
    val terminalName: String,
    val terminalType: String, // "jeepney_terminal", "tricycle_terminal", "ferry_port", "boarding_point", "dropoff_point"
    val municipality: String,
    val barangay: String = "",
    val lat: Double,
    val lng: Double,
    val description: String = "",
    val operatingHours: String = "", // empty => UI displays "Hours not yet verified"
    val verificationStatus: String = "verified",
    val sourceDocumentation: String = "",
    val lastVerifiedAt: String? = null,
    val createdBy: String = "",
    val updatedAt: String = "",
    val isBundledBaseline: Boolean = false
)

@Serializable
data class TransportAuditLog(
    val id: String,
    val action: String, // "create", "update", "verify", "status_change", "delete"
    val entityType: String, // "route", "terminal", "verification"
    val entityId: String,
    val summary: String,
    val actorId: String,
    val actorName: String,
    val createdAt: String
)

data class DashboardLiveStats(
    val totalTrackingVehicles: Int,
    val activeVehicles: Int,
    val weakOrDisconnectedVehicles: Int,
    val activeTripsCount: Int,
    val completedTripsCount: Int,
    val totalRoutesCount: Int,
    val verifiedRoutesCount: Int,
    val pendingVerificationCount: Int,
    val totalTerminalsCount: Int
)

@Keep
@IgnoreExtraProperties
data class FirestoreTransportRoute(
    @DocumentId val id: String = "",
    val routeCode: String = "",
    val routeName: String = "",
    val transportType: String = "jeepney",
    val municipality: String = "Boac",
    val originLocation: String = "",
    val destinationLocation: String = "",
    val stopSequence: List<String> = emptyList(),
    val estimatedDistanceKm: Double = 0.0,
    val estimatedDurationMin: Long = 0L,
    val operatingSchedule: String = "",
    val operatingStatus: String = "active",
    val verificationStatus: String = "draft",
    val sourceDocumentation: String = "",
    val colorHex: String = "#B3122C",
    val lastVerifiedAt: Timestamp? = null,
    val createdBy: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreTransportTerminal(
    @DocumentId val id: String = "",
    val terminalName: String = "",
    val terminalType: String = "jeepney_terminal",
    val municipality: String = "Boac",
    val barangay: String = "",
    val lat: Double = 0.0,
    val lng: Double = 0.0,
    val description: String = "",
    val operatingHours: String = "",
    val verificationStatus: String = "draft",
    val sourceDocumentation: String = "",
    val lastVerifiedAt: Timestamp? = null,
    val createdBy: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreTransportAuditLog(
    @DocumentId val id: String = "",
    val action: String = "update",
    val entityType: String = "route",
    val entityId: String = "",
    val summary: String = "",
    val actorId: String = "",
    val actorName: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreTransportAdmin(
    @DocumentId val id: String = "",
    val userId: String = "",
    val role: String = "",
    val status: String = ""
)
