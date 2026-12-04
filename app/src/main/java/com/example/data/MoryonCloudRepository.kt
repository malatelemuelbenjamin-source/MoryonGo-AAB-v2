package com.example.data

import android.content.Context
import com.example.R
import com.google.firebase.Firebase
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await

class MoryonCloudRepository(
    private val db: FirebaseFirestore,
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private fun requireUserId(): String {
        val uid = auth.currentUser?.uid
        check(!uid.isNullOrBlank()) { "User must be signed in with Google before accessing Firestore." }
        return uid
    }

    suspend fun ensureUserProfile(
        userId: String,
        displayName: String,
        email: String,
        defaultShortcuts: List<SavedPlace>
    ): Result<Unit> {
        val docPath = "users/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            val userRef = db.collection("users").document(userId)
            val snap = userRef.get().await()
            val safeName = displayName.trim().ifBlank { "Marinduque Commuter" }.take(80)
            val safeEmail = email.trim().take(120)

            if (!snap.exists()) {
                val payload = mapOf(
                    "userId" to userId,
                    "displayName" to safeName,
                    "email" to safeEmail,
                    "themeMode" to "system",
                    "language" to "en",
                    "fareType" to "regular",
                    "textSize" to "normal",
                    "highContrast" to false,
                    "mapStyle" to "osm",
                    "savedRouteIds" to emptyList<String>(),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                userRef.set(payload).await()

                // Seed initial Marinduque commuter shortcuts on first cloud login
                for (shortcut in defaultShortcuts.take(5)) {
                    val friendlyName = when (shortcut.label) {
                        "Home" -> "Boac Town Center"
                        "Port" -> "Balanacan Port"
                        "Work" -> "Gasan Town Center"
                        else -> shortcut.name.ifBlank { shortcut.label }
                    }
                    addSavedPlace(
                        userId = userId,
                        label = shortcut.label,
                        name = friendlyName,
                        lat = shortcut.lat,
                        lng = shortcut.lng
                    )
                }
            } else {
                // Keep Google displayName/email synced without touching immutable fields
                val currentName = snap.getString("displayName").orEmpty()
                val currentEmail = snap.getString("email").orEmpty()
                if (currentName != safeName || currentEmail != safeEmail) {
                    userRef.update(
                        mapOf(
                            "displayName" to safeName,
                            "email" to safeEmail,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                }
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    fun observeUserProfile(userId: String): Flow<FirestoreUserProfile?> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user profile observation." }
        val path = "users/$userId"
        emitAll(
            db.collection("users").document(userId)
                .snapshots()
                .map { snap ->
                    if (snap.exists()) {
                        snap.toObject(
                            FirestoreUserProfile::class.java,
                            DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                        )
                    } else null
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.GET, path, uid)
                    throw error
                }
        )
    }

    fun observeSavedPlaces(userId: String): Flow<List<SavedPlace>> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user places observation." }
        val path = "users/$userId/saved_places"
        emitAll(
            db.collection("users").document(userId).collection("saved_places")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreSavedPlace::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            SavedPlace(
                                id = doc.id,
                                label = doc.label,
                                name = doc.name,
                                lat = doc.lat,
                                lng = doc.lng
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeSavedTrips(userId: String): Flow<List<SavedTrip>> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user trips observation." }
        val path = "users/$userId/saved_trips"
        emitAll(
            db.collection("users").document(userId).collection("saved_trips")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreSavedTrip::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            SavedTrip(
                                id = doc.id,
                                title = doc.title,
                                from = GeoPoint(doc.fromName, doc.fromLat, doc.fromLng),
                                to = GeoPoint(doc.toName, doc.toLat, doc.toLng),
                                totalMinutes = doc.totalMinutes,
                                observedFare = doc.observedFare,
                                hasUnverifiedFare = doc.hasUnverifiedFare,
                                transfers = doc.transfers.toInt(),
                                fareType = doc.fareType,
                                plan = null,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeRideReports(userId: String): Flow<List<RideReport>> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user ride reports observation." }
        val path = "users/$userId/ride_reports"
        emitAll(
            db.collection("users").document(userId).collection("ride_reports")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreRideReport::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            RideReport(
                                id = doc.id,
                                kind = doc.kind,
                                bodyNumber = doc.bodyNumber,
                                routeName = doc.routeName,
                                location = doc.location,
                                description = doc.description,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeRouteIssues(userId: String): Flow<List<RouteIssueReport>> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user route issues observation." }
        val path = "users/$userId/route_issues"
        emitAll(
            db.collection("users").document(userId).collection("route_issues")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreRouteIssue::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            RouteIssueReport(
                                id = doc.id,
                                routeId = doc.routeId,
                                routeName = doc.routeName,
                                category = doc.category,
                                message = doc.message,
                                status = doc.status,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeCommunityPosts(): Flow<List<CommunityPost>> = flow {
        val uid = requireUserId()
        val path = "community_posts"
        emitAll(
            db.collection(path)
                .whereEqualTo("status", "published")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreCommunityPost::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            CommunityPost(
                                id = doc.id,
                                authorId = doc.authorId,
                                authorName = doc.authorName,
                                routeId = doc.routeId,
                                kind = doc.kind,
                                title = doc.title,
                                body = doc.body,
                                status = doc.status,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString(),
                                score = doc.score.toInt(),
                                isCloudBacked = true
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun fetchPostComments(postId: String): Result<List<PostComment>> {
        val path = "community_posts/$postId/comments"
        return try {
            requireUserId()
            require(postId.isNotBlank())
            val snap = db.collection("community_posts")
                .document(postId)
                .collection("comments")
                .whereEqualTo("status", "published")
                .get()
                .await()
            val comments = snap.toObjects(
                FirestorePostComment::class.java,
                DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
            )
                .sortedBy { it.createdAt ?: Timestamp(0, 0) }
                .map { doc ->
                    PostComment(
                        id = doc.id,
                        authorId = doc.authorId,
                        authorName = doc.authorName,
                        body = doc.body,
                        createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                    )
                }
            Result.success(comments)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.LIST, path)
            Result.failure(e)
        }
    }

    suspend fun updatePreferences(userId: String, prefs: UserPreferences): Result<Unit> {
        val docPath = "users/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val theme = if (prefs.themeMode in setOf("system", "light", "dark")) prefs.themeMode else "system"
            val lang = if (prefs.language in setOf("en", "fil")) prefs.language else "en"
            val fare = if (prefs.fareType in setOf("regular", "discounted")) prefs.fareType else "regular"
            val text = if (prefs.textSize in setOf("normal", "large", "xlarge")) prefs.textSize else "normal"
            val mapStyle = if (prefs.mapStyle in setOf("parchment", "osm", "satellite", "night")) prefs.mapStyle else "osm"
            val prefMode = if (prefs.preferredMode in setOf("all", "jeepney", "tricycle", "ferry")) prefs.preferredMode else "all"
            val routePref = if (prefs.routePreference in setOf("fastest", "cheapest", "fewer_transfers", "least_walking")) prefs.routePreference else "fastest"
            val maxWalk = prefs.maxWalkKm.coerceIn(0.2, 5.0)
            val allowedMunis = setOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos")
            val favMunis = prefs.favoriteMunicipalities.filter { it in allowedMunis }.distinct().take(6)
            val batteryProf = if (prefs.gpsBatteryProfile in setOf("balanced", "high_accuracy", "battery_saver")) prefs.gpsBatteryProfile else "balanced"

            db.collection("users").document(userId).update(
                mapOf(
                    "themeMode" to theme,
                    "language" to lang,
                    "fareType" to fare,
                    "textSize" to text,
                    "highContrast" to prefs.highContrast,
                    "mapStyle" to mapStyle,
                    "preferredMode" to prefMode,
                    "routePreference" to routePref,
                    "maxWalkKm" to maxWalk,
                    "favoriteMunicipalities" to favMunis,
                    "recordRecentDestinations" to prefs.recordRecentDestinations,
                    "gpsBatteryProfile" to batteryProf,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun updateSavedRoutes(userId: String, savedRouteIds: List<String>): Result<Unit> {
        val docPath = "users/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            db.collection("users").document(userId).update(
                mapOf(
                    "savedRouteIds" to savedRouteIds.distinct().take(50),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun updateSavedRouteAliases(userId: String, aliases: Map<String, String>): Result<Unit> {
        val docPath = "users/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val sanitized = aliases.entries
                .take(50)
                .mapNotNull { (k, v) ->
                    val cleanKey = k.trim().take(64)
                    val cleanVal = v.trim().take(80)
                    if (cleanKey.isNotEmpty() && cleanVal.isNotEmpty()) cleanKey to cleanVal else null
                }
                .toMap()
            db.collection("users").document(userId).update(
                mapOf(
                    "savedRouteAliases" to sanitized,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun addSavedPlace(
        userId: String,
        label: String,
        name: String,
        lat: Double,
        lng: Double
    ): Result<Unit> {
        var docPath = "users/$userId/saved_places"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val cleanLabel = label.trim().ifBlank { name.trim().ifBlank { "Saved Place" } }.take(60)
            val cleanName = name.trim().take(100)
            require(lat in -90.0..90.0 && lng in -180.0..180.0) { "Invalid coordinates" }

            val docRef = db.collection("users").document(userId).collection("saved_places").document()
            docPath = docRef.path
            docRef.set(
                mapOf(
                    "label" to cleanLabel,
                    "name" to cleanName,
                    "lat" to lat,
                    "lng" to lng,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteSavedPlace(userId: String, placeId: String): Result<Unit> {
        val docPath = "users/$userId/saved_places/$placeId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            require(placeId.isNotBlank())
            db.collection("users").document(userId).collection("saved_places").document(placeId)
                .delete()
                .await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun addSavedTrip(userId: String, from: GeoPoint, to: GeoPoint, plan: TripPlan): Result<Unit> {
        var docPath = "users/$userId/saved_trips"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val title = "${plan.fromName} → ${plan.toName}".take(140)
            val fareType = if (plan.fareType in setOf("regular", "discounted")) plan.fareType else "regular"
            val docRef = db.collection("users").document(userId).collection("saved_trips").document()
            docPath = docRef.path

            val rawMap: Map<String, Any?> = mapOf(
                "title" to title,
                "fromName" to from.name.ifBlank { plan.fromName }.take(100),
                "fromLat" to from.lat.coerceIn(-90.0, 90.0),
                "fromLng" to from.lng.coerceIn(-180.0, 180.0),
                "toName" to to.name.ifBlank { plan.toName }.take(100),
                "toLat" to to.lat.coerceIn(-90.0, 90.0),
                "toLng" to to.lng.coerceIn(-180.0, 180.0),
                "totalMinutes" to plan.totalMinutes.coerceIn(0.0, 2000.0),
                "observedFare" to plan.totalFare?.coerceIn(0.0, 10000.0),
                "hasUnverifiedFare" to plan.hasUnverifiedFare,
                "transfers" to plan.transfers.coerceIn(0, 20),
                "fareType" to fareType,
                "createdAt" to FieldValue.serverTimestamp()
            )
            @Suppress("UNCHECKED_CAST")
            val payload = rawMap.filterValues { it != null } as Map<String, Any>
            docRef.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun renameSavedTrip(userId: String, tripId: String, newTitle: String): Result<Unit> {
        val docPath = "users/$userId/saved_trips/$tripId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val clean = newTitle.trim().take(140)
            require(tripId.isNotBlank() && clean.isNotEmpty())
            db.collection("users").document(userId).collection("saved_trips").document(tripId)
                .update(mapOf("title" to clean))
                .await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteSavedTrip(userId: String, tripId: String): Result<Unit> {
        val docPath = "users/$userId/saved_trips/$tripId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            require(tripId.isNotBlank())
            db.collection("users").document(userId).collection("saved_trips").document(tripId)
                .delete()
                .await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    // =========================================================================
    // PHASE 5: OWNER-ONLY RECENT DESTINATIONS (USER-SELECTED ONLY)
    // =========================================================================

    fun observeRecentDestinations(userId: String): Flow<List<RecentDestination>> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user recent destinations observation." }
        val path = "users/$userId/recent_destinations"
        emitAll(
            db.collection("users").document(userId).collection("recent_destinations")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreRecentDestination::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.updatedAt ?: it.createdAt ?: Timestamp(0, 0) }
                        .take(15)
                        .map { doc ->
                            RecentDestination(
                                id = doc.id,
                                name = doc.name,
                                barangay = doc.barangay,
                                lat = doc.lat,
                                lng = doc.lng,
                                updatedAt = (doc.updatedAt ?: doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun upsertRecentDestination(
        userId: String,
        name: String,
        barangay: String,
        lat: Double,
        lng: Double
    ): Result<Unit> {
        val cleanName = name.trim().take(100)
        if (cleanName.isEmpty()) return Result.success(Unit)
        val docId = "dest_" + cleanName.lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_').take(50).ifEmpty { "item" }
        val docPath = "users/$userId/recent_destinations/$docId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val ref = db.collection("users").document(userId).collection("recent_destinations").document(docId)
            val existing = ref.get().await()
            val safeLat = lat.coerceIn(-90.0, 90.0)
            val safeLng = lng.coerceIn(-180.0, 180.0)
            val safeBrgy = barangay.trim().take(100)
            if (!existing.exists()) {
                ref.set(
                    mapOf(
                        "name" to cleanName,
                        "barangay" to safeBrgy,
                        "lat" to safeLat,
                        "lng" to safeLng,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } else {
                ref.update(
                    mapOf(
                        "name" to cleanName,
                        "barangay" to safeBrgy,
                        "lat" to safeLat,
                        "lng" to safeLng,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteRecentDestination(userId: String, destId: String): Result<Unit> {
        val docPath = "users/$userId/recent_destinations/$destId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            require(destId.isNotBlank())
            db.collection("users").document(userId).collection("recent_destinations").document(destId)
                .delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun clearAllRecentDestinations(userId: String): Result<Unit> {
        val path = "users/$userId/recent_destinations"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val snap = db.collection("users").document(userId).collection("recent_destinations").get().await()
            for (doc in snap.documents) {
                doc.reference.delete().await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun addRideReport(
        userId: String,
        kind: String,
        bodyNumber: String,
        routeName: String,
        location: String,
        description: String
    ): Result<Unit> {
        var docPath = "users/$userId/ride_reports"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val safeKind = if (kind in setOf("overcharging", "harassment", "reckless")) kind else "overcharging"
            val cleanDesc = description.trim().take(1000)
            require(cleanDesc.length >= 5) { "Description must be at least 5 characters." }

            val docRef = db.collection("users").document(userId).collection("ride_reports").document()
            docPath = docRef.path
            docRef.set(
                mapOf(
                    "kind" to safeKind,
                    "bodyNumber" to bodyNumber.trim().take(40),
                    "routeName" to routeName.trim().take(100),
                    "location" to location.trim().take(120),
                    "description" to cleanDesc,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun addRouteIssue(
        userId: String,
        routeId: String?,
        routeName: String,
        category: String,
        message: String
    ): Result<Unit> {
        var docPath = "users/$userId/route_issues"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val safeCat = if (category in setOf("wrong_route", "missing_route", "fare_update", "suggestion", "bug", "other")) {
                category
            } else "other"
            val cleanMsg = message.trim().take(1000)
            require(cleanMsg.length >= 5) { "Message must be at least 5 characters." }

            val docRef = db.collection("users").document(userId).collection("route_issues").document()
            docPath = docRef.path
            val rawMap: Map<String, Any?> = mapOf(
                "routeId" to routeId?.trim()?.takeIf { it.isNotEmpty() }?.take(64),
                "routeName" to routeName.trim().ifBlank { "General" }.take(100),
                "category" to safeCat,
                "message" to cleanMsg,
                "status" to "submitted",
                "createdAt" to FieldValue.serverTimestamp()
            )
            @Suppress("UNCHECKED_CAST")
            val payload = rawMap.filterValues { it != null } as Map<String, Any>
            docRef.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun createCommunityPost(
        authorName: String,
        routeId: String?,
        kind: String,
        title: String,
        body: String
    ): Result<Unit> {
        var docPath = "community_posts"
        return try {
            val uid = requireUserId()
            val safeKind = if (kind in setOf("general", "route", "terminal", "question")) kind else "route"
            val cleanTitle = title.trim().take(140)
            val cleanBody = body.trim().take(2000)
            require(cleanTitle.length >= 4 && cleanBody.length >= 4) { "Title and details must be at least 4 characters." }

            val docRef = db.collection("community_posts").document()
            docPath = docRef.path
            val rawMap: Map<String, Any?> = mapOf(
                "authorId" to uid,
                "authorName" to authorName.trim().ifBlank { "Marinduque Commuter" }.take(80),
                "routeId" to routeId?.trim()?.takeIf { it.isNotEmpty() }?.take(64),
                "kind" to safeKind,
                "title" to cleanTitle,
                "body" to cleanBody,
                "status" to "published",
                "score" to 0L,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            @Suppress("UNCHECKED_CAST")
            val payload = rawMap.filterValues { it != null } as Map<String, Any>
            docRef.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun adjustCommunityPostScore(postId: String, delta: Int): Result<Unit> {
        val docPath = "community_posts/$postId"
        return try {
            requireUserId()
            require(postId.isNotBlank() && (delta == 1 || delta == -1))
            db.collection("community_posts").document(postId).update(
                mapOf(
                    "score" to FieldValue.increment(delta.toLong()),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun addPostComment(postId: String, authorName: String, body: String): Result<Unit> {
        var docPath = "community_posts/$postId/comments"
        return try {
            val uid = requireUserId()
            val cleanBody = body.trim().take(800)
            require(postId.isNotBlank() && cleanBody.isNotEmpty())
            val docRef = db.collection("community_posts")
                .document(postId)
                .collection("comments")
                .document()
            docPath = docRef.path
            docRef.set(
                mapOf(
                    "authorId" to uid,
                    "authorName" to authorName.trim().ifBlank { "Marinduque Commuter" }.take(80),
                    "body" to cleanBody,
                    "status" to "published",
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    fun observeDriverProfile(userId: String): Flow<DriverProfile?> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user driver profile observation." }
        val path = "driver_profiles/$userId"
        emitAll(
            db.collection("driver_profiles").document(userId)
                .snapshots()
                .map { snap ->
                    if (snap.exists()) {
                        snap.toObject(
                            FirestoreDriverProfile::class.java,
                            DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                        )?.let { doc ->
                            DriverProfile(
                                userId = doc.userId,
                                driverName = doc.driverName,
                                vehicleType = if (doc.vehicleType in TransportMode.allowedKeys) doc.vehicleType else "jeepney",
                                bodyNumber = doc.bodyNumber,
                                plateNumber = doc.plateNumber,
                                municipality = doc.municipality,
                                routeOrToda = doc.routeOrToda,
                                status = doc.status
                            )
                        }
                    } else null
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.GET, path, uid)
                    throw error
                }
        )
    }

    suspend fun saveDriverProfile(
        userId: String,
        driverName: String,
        vehicleType: String,
        bodyNumber: String,
        plateNumber: String,
        municipality: String,
        routeOrToda: String
    ): Result<Unit> {
        val docPath = "driver_profiles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            val safeVehicle = if (vehicleType in TransportMode.allowedKeys) vehicleType else {
                throw IllegalArgumentException("Only Jeepney, Tricycle, and Ferry operators can register.")
            }
            val safeMuni = if (municipality in setOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos")) {
                municipality
            } else "Boac"
            val cleanName = driverName.trim().ifBlank { "Marinduque Driver" }.take(80)
            val cleanBody = bodyNumber.trim().take(40)
            val cleanPlate = plateNumber.trim().take(24)
            val cleanRoute = routeOrToda.trim().take(120)
            require(cleanBody.isNotEmpty()) { "Body / TODA number is required." }
            require(cleanRoute.isNotEmpty()) { "Route or TODA terminal is required." }

            val ref = db.collection("driver_profiles").document(userId)
            val existing = ref.get().await()
            if (!existing.exists()) {
                ref.set(
                    mapOf(
                        "userId" to userId,
                        "driverName" to cleanName,
                        "vehicleType" to safeVehicle,
                        "bodyNumber" to cleanBody,
                        "plateNumber" to cleanPlate,
                        "municipality" to safeMuni,
                        "routeOrToda" to cleanRoute,
                        "status" to "active",
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } else {
                ref.update(
                    mapOf(
                        "driverName" to cleanName,
                        "vehicleType" to safeVehicle,
                        "bodyNumber" to cleanBody,
                        "plateNumber" to cleanPlate,
                        "municipality" to safeMuni,
                        "routeOrToda" to cleanRoute,
                        "status" to "active",
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deactivateDriverProfile(userId: String): Result<Unit> {
        val docPath = "driver_profiles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            db.collection("driver_profiles").document(userId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    fun observeFareReports(): Flow<List<CommuterFareReport>> = flow {
        val uid = requireUserId()
        val path = "fare_reports"
        emitAll(
            db.collection(path)
                .whereEqualTo("status", "published")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreFareReport::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            CommuterFareReport(
                                id = doc.id,
                                routeId = doc.routeId,
                                routeCode = doc.routeCode,
                                routeName = doc.routeName,
                                vehicleType = if (doc.vehicleType in TransportMode.allowedKeys) doc.vehicleType else "jeepney",
                                driverBodyNumber = doc.driverBodyNumber,
                                fareRegular = doc.fareRegular,
                                note = doc.note,
                                authorId = doc.authorId,
                                authorName = doc.authorName,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun submitFareReport(
        route: TransitRoute,
        vehicleType: String,
        driverBodyNumber: String,
        fareRegular: Double,
        note: String,
        authorName: String
    ): Result<Unit> = submitTargetFareReport(
        targetId = route.id,
        targetCode = route.code,
        targetName = route.name,
        vehicleType = vehicleType,
        driverBodyNumber = driverBodyNumber,
        fareRegular = fareRegular,
        note = note,
        authorName = authorName
    )

    suspend fun submitBarangayFareReport(
        barangay: MarinduqueBarangay,
        vehicleType: String,
        driverBodyNumber: String,
        fareRegular: Double,
        note: String,
        authorName: String
    ): Result<Unit> = submitTargetFareReport(
        targetId = barangay.id,
        targetCode = barangay.municipalityCode,
        targetName = "${barangay.name}, ${barangay.municipality}",
        vehicleType = vehicleType,
        driverBodyNumber = driverBodyNumber,
        fareRegular = fareRegular,
        note = note,
        authorName = authorName
    )

    private suspend fun submitTargetFareReport(
        targetId: String,
        targetCode: String,
        targetName: String,
        vehicleType: String,
        driverBodyNumber: String,
        fareRegular: Double,
        note: String,
        authorName: String
    ): Result<Unit> {
        var docPath = "fare_reports"
        return try {
            val uid = requireUserId()
            val safeVehicle = if (vehicleType in TransportMode.allowedKeys) vehicleType else {
                throw IllegalArgumentException("Only Jeepney, Tricycle, and Ferry fares are supported.")
            }
            val cleanBody = driverBodyNumber.trim().take(40)
            require(cleanBody.isNotEmpty()) { "Driver body / TODA number is required." }
            require(fareRegular > 0.0 && fareRegular <= 5000.0) { "Fare must be between ₱1 and ₱5,000." }
            val docRef = db.collection("fare_reports").document()
            docPath = docRef.path
            docRef.set(
                mapOf(
                    "routeId" to targetId.take(64),
                    "routeCode" to targetCode.take(24),
                    "routeName" to targetName.take(120),
                    "vehicleType" to safeVehicle,
                    "driverBodyNumber" to cleanBody,
                    "fareRegular" to fareRegular,
                    "note" to note.trim().take(300),
                    "authorId" to uid,
                    "authorName" to authorName.trim().ifBlank { "Marinduque Driver" }.take(80),
                    "status" to "published",
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteFareReport(reportId: String): Result<Unit> {
        val docPath = "fare_reports/$reportId"
        return try {
            requireUserId()
            require(reportId.isNotBlank())
            db.collection("fare_reports").document(reportId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    // =========================================================================
    // PHASE 2: REAL-TIME GPS VEHICLE BEACONS & RECORDED DIGITAL METER TRIPS
    // =========================================================================

    fun observeActiveGpsVehicles(): Flow<List<GpsVehicleBeacon>> = flow {
        val uid = requireUserId()
        val path = "gps_vehicles"
        emitAll(
            db.collection(path)
                .whereIn("status", listOf("active", "paused"))
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreGpsVehicle::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .filter { it.vehicleType in TransportMode.allowedKeys }
                        .sortedByDescending { it.updatedAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            GpsVehicleBeacon(
                                userId = doc.userId.ifBlank { doc.id },
                                displayName = doc.displayName,
                                vehicleType = doc.vehicleType,
                                bodyNumber = doc.bodyNumber,
                                routeCode = doc.routeCode,
                                routeName = doc.routeName,
                                municipality = doc.municipality,
                                lat = doc.lat,
                                lng = doc.lng,
                                speedKmh = doc.speedKmh,
                                accuracyM = doc.accuracyM,
                                heading = doc.heading,
                                tripId = doc.tripId,
                                status = doc.status,
                                updatedAtMs = (doc.updatedAt ?: Timestamp.now()).toDate().time
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun upsertLiveGpsBeacon(
        userId: String,
        displayName: String,
        vehicleType: String,
        bodyNumber: String,
        routeCode: String,
        routeName: String,
        municipality: String,
        lat: Double,
        lng: Double,
        speedKmh: Double,
        accuracyM: Double,
        heading: Double,
        tripId: String,
        status: String
    ): Result<Unit> {
        val docPath = "gps_vehicles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Cannot update another user's GPS beacon." }
            val safeMode = if (vehicleType in TransportMode.allowedKeys) vehicleType else "jeepney"
            val safeMuni = if (municipality in setOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos")) {
                municipality
            } else "Boac"
            val safeStatus = if (status in setOf("active", "paused", "stopped")) status else "active"
            val ref = db.collection("gps_vehicles").document(userId)
            val existing = ref.get().await()
            val fields = mutableMapOf<String, Any>(
                "displayName" to displayName.trim().ifBlank { "Marinduque Unit" }.take(80),
                "vehicleType" to safeMode,
                "bodyNumber" to bodyNumber.trim().ifBlank { "MRQ-UNIT" }.take(40),
                "routeCode" to routeCode.trim().take(32),
                "routeName" to routeName.trim().take(120),
                "municipality" to safeMuni,
                "lat" to lat.coerceIn(-90.0, 90.0),
                "lng" to lng.coerceIn(-180.0, 180.0),
                "speedKmh" to speedKmh.coerceIn(0.0, 250.0),
                "accuracyM" to accuracyM.coerceIn(0.0, 5000.0),
                "heading" to heading.coerceIn(0.0, 360.0),
                "tripId" to tripId.trim().take(64),
                "status" to safeStatus,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (!existing.exists()) {
                fields["userId"] = userId
                fields["createdAt"] = FieldValue.serverTimestamp()
                ref.set(fields).await()
            } else {
                ref.update(fields).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun clearLiveGpsBeacon(userId: String): Result<Unit> {
        val docPath = "gps_vehicles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            db.collection("gps_vehicles").document(userId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    fun observeGpsTrips(userId: String): Flow<List<GpsRecordedTrip>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$userId/gps_trips"
        emitAll(
            db.collection("users").document(userId).collection("gps_trips")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreGpsTrip::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            GpsRecordedTrip(
                                id = doc.id,
                                tripCode = doc.tripCode,
                                vehicleType = if (doc.vehicleType in TransportMode.allowedKeys) doc.vehicleType else "jeepney",
                                originName = doc.originName,
                                destinationName = doc.destinationName,
                                municipality = doc.municipality,
                                distanceKm = doc.distanceKm,
                                durationSeconds = doc.durationSeconds,
                                calculatedFare = doc.calculatedFare,
                                fareType = doc.fareType,
                                pointCount = doc.pointCount.toInt(),
                                trailPoints = GpsTrailCodec.decode(doc.trailEncoded),
                                status = doc.status,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun saveRecordedGpsTrip(
        userId: String,
        tripCode: String,
        vehicleType: String,
        originName: String,
        destinationName: String,
        municipality: String,
        distanceKm: Double,
        durationSeconds: Long,
        calculatedFare: Double,
        fareType: String,
        trailPoints: List<LiveGpsPoint>,
        status: String = "completed"
    ): Result<Unit> {
        var docPath = "users/$userId/gps_trips"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val safeMode = if (vehicleType in TransportMode.allowedKeys) vehicleType else "jeepney"
            val safeFareType = if (fareType in setOf("regular", "discounted")) fareType else "regular"
            val safeStatus = if (status in setOf("completed", "cancelled")) status else "completed"
            val docRef = db.collection("users").document(userId).collection("gps_trips").document()
            docPath = docRef.path
            docRef.set(
                mapOf(
                    "tripCode" to tripCode.trim().ifBlank { "GPS-TRIP" }.take(40),
                    "vehicleType" to safeMode,
                    "originName" to originName.trim().ifBlank { "Origin" }.take(100),
                    "destinationName" to destinationName.trim().ifBlank { "Destination" }.take(100),
                    "municipality" to municipality.trim().ifBlank { "Boac" }.take(40),
                    "distanceKm" to distanceKm.coerceIn(0.0, 2000.0),
                    "durationSeconds" to durationSeconds.coerceIn(0L, 86400L),
                    "calculatedFare" to calculatedFare.coerceIn(0.0, 20000.0),
                    "fareType" to safeFareType,
                    "pointCount" to trailPoints.size.coerceIn(0, 50000).toLong(),
                    "trailEncoded" to GpsTrailCodec.encode(trailPoints),
                    "status" to safeStatus,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteGpsTrip(userId: String, tripId: String): Result<Unit> {
        val docPath = "users/$userId/gps_trips/$tripId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            require(tripId.isNotBlank())
            db.collection("users").document(userId).collection("gps_trips").document(tripId)
                .delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    // =========================================================================
    // LIVE GPS TRACKING SESSIONS, CONSENT PERMISSIONS & JOURNEY HISTORY
    // =========================================================================

    fun observeTrackingPermission(userId: String): Flow<TrackingPermission?> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user tracking permission observation." }
        val path = "tracking_permissions/$userId"
        emitAll(
            db.collection("tracking_permissions").document(userId)
                .snapshots()
                .map { snap ->
                    if (!snap.exists()) null
                    else snap.toObject(
                        FirestoreTrackingPermission::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )?.let { doc ->
                        TrackingPermission(
                            userId = doc.userId.ifBlank { userId },
                            sharingEnabled = doc.sharingEnabled,
                            allowedAudience = if (doc.allowedAudience in TrackingAudience.allowedKeys) {
                                doc.allowedAudience
                            } else TrackingAudience.PRIVATE_ONLY.key,
                            recordJourneyPath = doc.recordJourneyPath,
                            retentionDays = doc.retentionDays.toInt().coerceIn(1, 90),
                            consentAcceptedAtMs = (doc.consentAcceptedAt ?: doc.updatedAt ?: Timestamp.now()).toDate().time
                        )
                    }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.GET, path, uid)
                    throw error
                }
        )
    }

    suspend fun saveTrackingPermission(
        userId: String,
        sharingEnabled: Boolean,
        allowedAudience: String,
        recordJourneyPath: Boolean,
        retentionDays: Int
    ): Result<Unit> {
        val docPath = "tracking_permissions/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            val safeAudience = if (allowedAudience in TrackingAudience.allowedKeys) {
                allowedAudience
            } else TrackingAudience.PRIVATE_ONLY.key
            val safeRetention = retentionDays.coerceIn(1, 90).toLong()
            val ref = db.collection("tracking_permissions").document(userId)
            val existing = ref.get().await()
            if (!existing.exists()) {
                ref.set(
                    mapOf(
                        "userId" to userId,
                        "sharingEnabled" to sharingEnabled,
                        "allowedAudience" to safeAudience,
                        "recordJourneyPath" to recordJourneyPath,
                        "retentionDays" to safeRetention,
                        "consentAcceptedAt" to FieldValue.serverTimestamp(),
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } else {
                ref.update(
                    mapOf(
                        "sharingEnabled" to sharingEnabled,
                        "allowedAudience" to safeAudience,
                        "recordJourneyPath" to recordJourneyPath,
                        "retentionDays" to safeRetention,
                        "consentAcceptedAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    fun observeLiveTrackingSessions(userId: String, isAdmin: Boolean): Flow<List<LiveTrackingSession>> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Refusing cross-user session observation." }
        val path = "live_tracking_sessions"

        val ownFlow = db.collection(path)
            .whereEqualTo("userId", userId)
            .snapshots()
            .map { snap -> mapLiveTrackingSessions(snap.toObjects(FirestoreLiveTrackingSession::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)) }
            .catch { error ->
                logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                emit(emptyList())
            }

        val sharedQuery = if (isAdmin) {
            db.collection(path)
                .whereEqualTo("sharingEnabled", true)
                .whereIn("allowedAudience", listOf(TrackingAudience.AUTHORIZED_MONITORS.key, TrackingAudience.COMMUNITY_LIVE.key))
        } else {
            db.collection(path)
                .whereEqualTo("sharingEnabled", true)
                .whereEqualTo("allowedAudience", TrackingAudience.COMMUNITY_LIVE.key)
                .whereIn("status", listOf("active", "paused"))
        }

        val sharedFlow = sharedQuery
            .snapshots()
            .map { snap -> mapLiveTrackingSessions(snap.toObjects(FirestoreLiveTrackingSession::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)) }
            .catch { error ->
                logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                emit(emptyList())
            }

        emitAll(
            combine(ownFlow, sharedFlow) { own, shared ->
                val merged = LinkedHashMap<String, LiveTrackingSession>()
                (own + shared).forEach { s -> merged[s.sessionId] = s }
                merged.values.sortedByDescending { it.lastUpdatedAtMs }
            }
        )
    }

    private fun mapLiveTrackingSessions(docs: List<FirestoreLiveTrackingSession>): List<LiveTrackingSession> {
        return docs
            .filter { it.vehicleType in TransportMode.allowedKeys }
            .map { doc ->
                val fallbackNow = System.currentTimeMillis()
                LiveTrackingSession(
                    sessionId = doc.id,
                    userId = doc.userId,
                    displayName = doc.displayName.ifBlank { "MoryonGo Commuter" },
                    status = doc.status.ifBlank { "active" },
                    sharingEnabled = doc.sharingEnabled,
                    allowedAudience = doc.allowedAudience.ifBlank { TrackingAudience.PRIVATE_ONLY.key },
                    startedAtMs = doc.startedAt?.toDate()?.time ?: doc.locationTimestampMs.takeIf { it > 0L } ?: fallbackNow,
                    lastUpdatedAtMs = doc.lastUpdatedAt?.toDate()?.time ?: doc.locationTimestampMs.takeIf { it > 0L } ?: fallbackNow,
                    destinationId = doc.destinationId,
                    destinationName = doc.destinationName,
                    originName = doc.originName,
                    journeyId = doc.journeyId,
                    municipality = doc.municipality.ifBlank { "Boac" },
                    vehicleType = doc.vehicleType,
                    routeName = doc.routeName,
                    latitude = doc.latitude,
                    longitude = doc.longitude,
                    accuracy = doc.accuracy,
                    heading = doc.heading,
                    speed = doc.speed,
                    locationTimestampMs = doc.locationTimestampMs,
                    pointCount = doc.pointCount.toInt(),
                    distanceKm = doc.distanceKm,
                    expiresAtMs = doc.expiresAtMs
                )
            }
    }

    suspend fun upsertLiveTrackingSession(
        sessionId: String,
        userId: String,
        displayName: String,
        status: String,
        sharingEnabled: Boolean,
        allowedAudience: String,
        originName: String,
        destinationId: String,
        destinationName: String,
        journeyId: String,
        municipality: String,
        vehicleType: String,
        routeName: String,
        latitude: Double,
        longitude: Double,
        accuracy: Double,
        heading: Double,
        speed: Double,
        locationTimestampMs: Long,
        pointCount: Int,
        distanceKm: Double,
        expiresAtMs: Long
    ): Result<Unit> {
        val safeSessionId = sessionId.trim().take(64)
        val docPath = "live_tracking_sessions/$safeSessionId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Cannot write another user's live tracking session." }
            require(safeSessionId.isNotEmpty()) { "Session ID is required." }
            val safeMode = if (vehicleType in TransportMode.allowedKeys) vehicleType else "jeepney"
            val safeStatus = if (status in setOf("active", "paused", "ended")) status else "active"
            val safeAudience = if (allowedAudience in TrackingAudience.allowedKeys) allowedAudience else TrackingAudience.PRIVATE_ONLY.key
            val safeMuni = if (municipality in setOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos")) {
                municipality
            } else "Boac"
            val ref = db.collection("live_tracking_sessions").document(safeSessionId)
            val existing = ref.get().await()
            val fields = mutableMapOf<String, Any>(
                "displayName" to displayName.trim().ifBlank { "Marinduque Commuter" }.take(80),
                "status" to safeStatus,
                "sharingEnabled" to (sharingEnabled && safeStatus != "ended"),
                "allowedAudience" to if (sharingEnabled && safeStatus != "ended") safeAudience else TrackingAudience.PRIVATE_ONLY.key,
                "lastUpdatedAt" to FieldValue.serverTimestamp(),
                "destinationId" to destinationId.trim().take(64),
                "destinationName" to destinationName.trim().take(120),
                "originName" to originName.trim().take(120),
                "municipality" to safeMuni,
                "vehicleType" to safeMode,
                "routeName" to routeName.trim().take(120),
                "latitude" to latitude.coerceIn(-90.0, 90.0),
                "longitude" to longitude.coerceIn(-180.0, 180.0),
                "accuracy" to if (accuracy >= 0.0) accuracy.coerceIn(0.0, 5000.0) else -1.0,
                "heading" to if (heading in 0.0..360.0) heading else -1.0,
                "speed" to if (speed >= 0.0) speed.coerceIn(0.0, 250.0) else -1.0,
                "locationTimestampMs" to locationTimestampMs.coerceAtLeast(1L),
                "pointCount" to pointCount.coerceIn(0, 100000).toLong(),
                "distanceKm" to distanceKm.coerceIn(0.0, 2000.0),
                "expiresAtMs" to expiresAtMs.coerceAtLeast(locationTimestampMs)
            )
            if (!existing.exists()) {
                fields["userId"] = userId
                fields["journeyId"] = journeyId.trim().take(64)
                fields["startedAt"] = FieldValue.serverTimestamp()
                fields["createdAt"] = FieldValue.serverTimestamp()
                ref.set(fields).await()
            } else {
                ref.update(fields).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun endLiveTrackingSession(sessionId: String, userId: String): Result<Unit> {
        val safeSessionId = sessionId.trim().take(64)
        if (safeSessionId.isEmpty()) return Result.success(Unit)
        val docPath = "live_tracking_sessions/$safeSessionId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val ref = db.collection("live_tracking_sessions").document(safeSessionId)
            val existing = ref.get().await()
            if (existing.exists()) {
                val now = System.currentTimeMillis()
                ref.update(
                    mapOf(
                        "status" to "ended",
                        "sharingEnabled" to false,
                        "allowedAudience" to TrackingAudience.PRIVATE_ONLY.key,
                        "lastUpdatedAt" to FieldValue.serverTimestamp(),
                        "expiresAtMs" to now
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    fun observeTrackingHistory(userId: String): Flow<List<TrackingHistoryRecord>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$userId/tracking_history"
        emitAll(
            db.collection("users").document(userId).collection("tracking_history")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreTrackingHistoryRecord::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.startedAtMs }
                        .map { doc ->
                            TrackingHistoryRecord(
                                id = doc.id,
                                sessionId = doc.sessionId.ifBlank { doc.id },
                                journeyDate = doc.journeyDate,
                                startedAtMs = doc.startedAtMs,
                                endedAtMs = doc.endedAtMs,
                                originName = doc.originName,
                                destinationName = doc.destinationName,
                                destinationId = doc.destinationId,
                                municipality = doc.municipality,
                                vehicleType = if (doc.vehicleType in TransportMode.allowedKeys) doc.vehicleType else "jeepney",
                                routeName = doc.routeName,
                                distanceKm = doc.distanceKm,
                                distanceReliable = doc.distanceReliable,
                                durationSeconds = doc.durationSeconds,
                                pointCount = doc.pointCount.toInt(),
                                trailPoints = GpsTrailCodec.decode(doc.trailEncoded),
                                status = doc.status,
                                retentionExpiresAtMs = doc.retentionExpiresAtMs,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun saveTrackingHistory(
        userId: String,
        sessionId: String,
        journeyDate: String,
        startedAtMs: Long,
        endedAtMs: Long,
        originName: String,
        destinationName: String,
        destinationId: String,
        municipality: String,
        vehicleType: String,
        routeName: String,
        distanceKm: Double,
        distanceReliable: Boolean,
        durationSeconds: Long,
        trailPoints: List<LiveGpsPoint>,
        retentionDays: Int,
        status: String = "ended"
    ): Result<Unit> {
        val safeSessionId = sessionId.trim().ifBlank { "hist_${System.currentTimeMillis()}" }.take(64)
        val docPath = "users/$userId/tracking_history/$safeSessionId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val safeMode = if (vehicleType in TransportMode.allowedKeys) vehicleType else "jeepney"
            val safeStatus = if (status in setOf("ended", "completed", "cancelled")) status else "ended"
            val safeEndMs = maxOf(endedAtMs, startedAtMs)
            val retentionMs = safeEndMs + (retentionDays.coerceIn(1, 90).toLong() * 86_400_000L)
            db.collection("users").document(userId)
                .collection("tracking_history").document(safeSessionId)
                .set(
                    mapOf(
                        "sessionId" to safeSessionId,
                        "journeyDate" to journeyDate.trim().take(24),
                        "startedAtMs" to startedAtMs.coerceAtLeast(1L),
                        "endedAtMs" to safeEndMs.coerceAtLeast(1L),
                        "originName" to originName.trim().ifBlank { "Starting Point" }.take(120),
                        "destinationName" to destinationName.trim().ifBlank { "Journey End" }.take(120),
                        "destinationId" to destinationId.trim().take(64),
                        "municipality" to municipality.trim().ifBlank { "Boac" }.take(40),
                        "vehicleType" to safeMode,
                        "routeName" to routeName.trim().take(120),
                        "distanceKm" to distanceKm.coerceIn(0.0, 2000.0),
                        "distanceReliable" to distanceReliable,
                        "durationSeconds" to durationSeconds.coerceIn(0L, 86400L),
                        "pointCount" to trailPoints.size.coerceIn(0, 100000).toLong(),
                        "trailEncoded" to GpsTrailCodec.encode(trailPoints),
                        "status" to safeStatus,
                        "retentionExpiresAtMs" to retentionMs,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteTrackingHistory(userId: String, sessionId: String): Result<Unit> {
        val docPath = "users/$userId/tracking_history/$sessionId"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            require(sessionId.isNotBlank())
            db.collection("users").document(userId)
                .collection("tracking_history").document(sessionId)
                .delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun purgeExpiredTrackingHistory(userId: String): Result<Int> {
        val path = "users/$userId/tracking_history"
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val now = System.currentTimeMillis()
            val snap = db.collection("users").document(userId).collection("tracking_history").get().await()
            var removed = 0
            for (doc in snap.documents) {
                val expires = doc.getLong("retentionExpiresAtMs") ?: 0L
                if (expires in 1L until now) {
                    doc.reference.delete().await()
                    removed++
                }
            }
            Result.success(removed)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    // =========================================================================
    // PHASE 3 & 4: TRANSPORT ADMIN, ROUTES, TERMINALS & IMMUTABLE AUDIT LOGS
    // =========================================================================

    suspend fun checkIsTransportAdmin(userId: String, email: String): Boolean {
        return try {
            val uid = requireUserId()
            if (uid != userId) return false
            if (email.equals("lemuelbenjamin.malate@gmail.com", ignoreCase = true) &&
                auth.currentUser?.isEmailVerified == true
            ) {
                return true
            }
            val snap = db.collection("transport_admins").document(userId).get().await()
            if (!snap.exists()) return false
            val doc = snap.toObject(FirestoreTransportAdmin::class.java)
            doc?.status == "active" && doc.role == "admin"
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }
    }

    fun observeTransportRoutes(isAdmin: Boolean): Flow<List<TransportRouteRecord>> = flow {
        val uid = requireUserId()
        val path = "transport_routes"
        val query = if (isAdmin) {
            db.collection(path)
        } else {
            db.collection(path).whereEqualTo("verificationStatus", "verified")
        }
        emitAll(
            query.snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreTransportRoute::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .filter { it.transportType in TransportMode.allowedKeys }
                        .sortedByDescending { it.updatedAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            TransportRouteRecord(
                                id = doc.id,
                                routeCode = doc.routeCode,
                                routeName = doc.routeName,
                                transportType = doc.transportType,
                                municipality = doc.municipality,
                                originLocation = doc.originLocation,
                                destinationLocation = doc.destinationLocation,
                                stopSequence = doc.stopSequence,
                                estimatedDistanceKm = doc.estimatedDistanceKm,
                                estimatedDurationMin = doc.estimatedDurationMin.toInt(),
                                operatingSchedule = doc.operatingSchedule,
                                operatingStatus = doc.operatingStatus,
                                verificationStatus = doc.verificationStatus,
                                sourceDocumentation = doc.sourceDocumentation,
                                colorHex = doc.colorHex.ifBlank { TransportMode.fromKey(doc.transportType).defaultColorHex },
                                lastVerifiedAt = doc.lastVerifiedAt?.toDate()?.toInstant()?.toString(),
                                createdBy = doc.createdBy,
                                updatedAt = (doc.updatedAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun saveTransportRoute(
        existingId: String?,
        routeCode: String,
        routeName: String,
        transportType: String,
        municipality: String,
        originLocation: String,
        destinationLocation: String,
        stopSequence: List<String>,
        estimatedDistanceKm: Double,
        estimatedDurationMin: Int,
        operatingSchedule: String,
        operatingStatus: String,
        verificationStatus: String,
        sourceDocumentation: String,
        actorName: String
    ): Result<String> {
        var docPath = "transport_routes"
        return try {
            val uid = requireUserId()
            val safeMode = if (transportType in TransportMode.allowedKeys) transportType else {
                throw IllegalArgumentException("Only Jeepney, Tricycle, and Ferry routes are permitted.")
            }
            val safeMuni = if (municipality in setOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos", "Province-wide")) {
                municipality
            } else "Boac"
            val safeOp = if (operatingStatus in setOf("active", "seasonal", "suspended", "inactive")) operatingStatus else "active"
            val safeVer = if (verificationStatus in VerificationWorkflowStatus.entries.map { it.key }) verificationStatus else "draft"
            val cleanCode = routeCode.trim().uppercase().take(24)
            val cleanName = routeName.trim().take(140)
            require(cleanCode.isNotEmpty() && cleanName.length >= 3) { "Route code and name (min 3 chars) are required." }

            val col = db.collection("transport_routes")
            val docRef = if (existingId.isNullOrBlank()) col.document() else col.document(existingId)
            docPath = docRef.path

            val payload = mutableMapOf<String, Any>(
                "routeCode" to cleanCode,
                "routeName" to cleanName,
                "transportType" to safeMode,
                "municipality" to safeMuni,
                "originLocation" to originLocation.trim().ifBlank { safeMuni }.take(100),
                "destinationLocation" to destinationLocation.trim().ifBlank { safeMuni }.take(100),
                "stopSequence" to stopSequence.map { it.trim() }.filter { it.isNotEmpty() }.take(60),
                "estimatedDistanceKm" to estimatedDistanceKm.coerceIn(0.0, 500.0),
                "estimatedDurationMin" to estimatedDurationMin.coerceIn(0, 1440).toLong(),
                "operatingSchedule" to operatingSchedule.trim().take(240),
                "operatingStatus" to safeOp,
                "verificationStatus" to safeVer,
                "sourceDocumentation" to sourceDocumentation.trim().take(300),
                "colorHex" to TransportMode.fromKey(safeMode).defaultColorHex,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (safeVer == "verified") {
                payload["lastVerifiedAt"] = FieldValue.serverTimestamp()
            }

            val isCreate = existingId.isNullOrBlank() || !docRef.get().await().exists()
            if (isCreate) {
                payload["createdBy"] = uid
                payload["createdAt"] = FieldValue.serverTimestamp()
                docRef.set(payload).await()
            } else {
                docRef.update(payload).await()
            }

            appendTransportAuditLog(
                action = if (isCreate) "create" else if (safeVer == "verified") "verify" else "update",
                entityType = "route",
                entityId = docRef.id,
                summary = "${if (isCreate) "Created" else "Updated"} $safeMode route $cleanCode ($cleanName) [${safeVer}]",
                actorName = actorName
            )
            Result.success(docRef.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun updateTransportRouteStatus(
        routeId: String,
        routeCode: String,
        verificationStatus: String,
        operatingStatus: String,
        sourceDocumentation: String,
        actorName: String
    ): Result<Unit> {
        val docPath = "transport_routes/$routeId"
        return try {
            requireUserId()
            val safeVer = if (verificationStatus in VerificationWorkflowStatus.entries.map { it.key }) verificationStatus else "draft"
            val safeOp = if (operatingStatus in setOf("active", "seasonal", "suspended", "inactive")) operatingStatus else "active"
            val updates = mutableMapOf<String, Any>(
                "verificationStatus" to safeVer,
                "operatingStatus" to safeOp,
                "sourceDocumentation" to sourceDocumentation.trim().take(300),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (safeVer == "verified") {
                updates["lastVerifiedAt"] = FieldValue.serverTimestamp()
            }
            db.collection("transport_routes").document(routeId).update(updates).await()
            appendTransportAuditLog(
                action = if (safeVer == "verified") "verify" else "status_change",
                entityType = "verification",
                entityId = routeId,
                summary = "Route $routeCode set to $safeVer ($safeOp)",
                actorName = actorName
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }

    fun observeTransportTerminals(isAdmin: Boolean): Flow<List<TransportTerminalRecord>> = flow {
        val uid = requireUserId()
        val path = "transport_terminals"
        val query = if (isAdmin) {
            db.collection(path)
        } else {
            db.collection(path).whereEqualTo("verificationStatus", "verified")
        }
        emitAll(
            query.snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreTransportTerminal::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.updatedAt ?: Timestamp(0, 0) }
                        .map { doc ->
                            TransportTerminalRecord(
                                id = doc.id,
                                terminalName = doc.terminalName,
                                terminalType = doc.terminalType,
                                municipality = doc.municipality,
                                barangay = doc.barangay,
                                lat = doc.lat,
                                lng = doc.lng,
                                description = doc.description,
                                operatingHours = doc.operatingHours,
                                verificationStatus = doc.verificationStatus,
                                sourceDocumentation = doc.sourceDocumentation,
                                lastVerifiedAt = doc.lastVerifiedAt?.toDate()?.toInstant()?.toString(),
                                createdBy = doc.createdBy,
                                updatedAt = (doc.updatedAt ?: Timestamp.now()).toDate().toInstant().toString(),
                                isBundledBaseline = false
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun saveTransportTerminal(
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
        sourceDocumentation: String,
        actorName: String
    ): Result<String> {
        var docPath = "transport_terminals"
        return try {
            val uid = requireUserId()
            val safeType = if (terminalType in TerminalType.entries.map { it.key }) terminalType else "jeepney_terminal"
            val safeMuni = if (municipality in setOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos")) {
                municipality
            } else "Boac"
            val safeVer = if (verificationStatus in VerificationWorkflowStatus.entries.map { it.key }) verificationStatus else "draft"
            val cleanName = terminalName.trim().take(120)
            require(cleanName.length >= 2) { "Terminal name is required." }

            val col = db.collection("transport_terminals")
            val docRef = if (existingId.isNullOrBlank()) col.document() else col.document(existingId)
            docPath = docRef.path

            val payload = mutableMapOf<String, Any>(
                "terminalName" to cleanName,
                "terminalType" to safeType,
                "municipality" to safeMuni,
                "barangay" to barangay.trim().take(80),
                "lat" to lat.coerceIn(-90.0, 90.0),
                "lng" to lng.coerceIn(-180.0, 180.0),
                "description" to description.trim().take(400),
                "operatingHours" to operatingHours.trim().take(140),
                "verificationStatus" to safeVer,
                "sourceDocumentation" to sourceDocumentation.trim().take(300),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (safeVer == "verified") {
                payload["lastVerifiedAt"] = FieldValue.serverTimestamp()
            }

            val isCreate = existingId.isNullOrBlank() || !docRef.get().await().exists()
            if (isCreate) {
                payload["createdBy"] = uid
                payload["createdAt"] = FieldValue.serverTimestamp()
                docRef.set(payload).await()
            } else {
                docRef.update(payload).await()
            }

            appendTransportAuditLog(
                action = if (isCreate) "create" else "update",
                entityType = "terminal",
                entityId = docRef.id,
                summary = "${if (isCreate) "Added" else "Updated"} ${TerminalType.fromKey(safeType).label}: $cleanName ($safeMuni) [$safeVer]",
                actorName = actorName
            )
            Result.success(docRef.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteTransportTerminal(terminalId: String, terminalName: String, actorName: String): Result<Unit> {
        val docPath = "transport_terminals/$terminalId"
        return try {
            requireUserId()
            require(terminalId.isNotBlank())
            db.collection("transport_terminals").document(terminalId).delete().await()
            appendTransportAuditLog(
                action = "delete",
                entityType = "terminal",
                entityId = terminalId,
                summary = "Removed terminal record: $terminalName",
                actorName = actorName
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    fun observeTransportAuditLogs(): Flow<List<TransportAuditLog>> = flow {
        val uid = requireUserId()
        val path = "transport_audit_logs"
        emitAll(
            db.collection(path)
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        FirestoreTransportAuditLog::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                        .sortedByDescending { it.createdAt ?: Timestamp(0, 0) }
                        .take(80)
                        .map { doc ->
                            TransportAuditLog(
                                id = doc.id,
                                action = doc.action,
                                entityType = doc.entityType,
                                entityId = doc.entityId,
                                summary = doc.summary,
                                actorId = doc.actorId,
                                actorName = doc.actorName,
                                createdAt = (doc.createdAt ?: Timestamp.now()).toDate().toInstant().toString()
                            )
                        }
                }
                .catch { error ->
                    logStreamErrorIfSignedIn(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    private suspend fun appendTransportAuditLog(
        action: String,
        entityType: String,
        entityId: String,
        summary: String,
        actorName: String
    ) {
        runCatching {
            val uid = requireUserId()
            db.collection("transport_audit_logs").document().set(
                mapOf(
                    "action" to action,
                    "entityType" to entityType,
                    "entityId" to entityId.take(128),
                    "summary" to summary.take(400),
                    "actorId" to uid,
                    "actorName" to actorName.trim().ifBlank { "MoryonGo Admin" }.take(80),
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    private fun logStreamErrorIfSignedIn(
        error: Throwable,
        operationType: OperationType,
        path: String,
        expectedUid: String
    ) {
        val firestoreError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (firestoreError == null && error is CancellationException) return
        val exceptionToLog = firestoreError ?: error
        if (auth.currentUser?.uid == expectedUid) {
            handleFirestoreError(exceptionToLog, operationType, path)
        }
    }
}
