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
                    "mapStyle" to "parchment",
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
            val mapStyle = if (prefs.mapStyle in setOf("parchment", "osm", "night")) prefs.mapStyle else "parchment"

            db.collection("users").document(userId).update(
                mapOf(
                    "themeMode" to theme,
                    "language" to lang,
                    "fareType" to fare,
                    "textSize" to text,
                    "highContrast" to prefs.highContrast,
                    "mapStyle" to mapStyle,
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
                                vehicleType = if (doc.vehicleType in setOf("jeepney", "tricycle")) doc.vehicleType else "jeepney",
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
            val safeVehicle = if (vehicleType in setOf("jeepney", "tricycle")) vehicleType else {
                throw IllegalArgumentException("Only Jeepney and Tricycle drivers can register.")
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
                                vehicleType = if (doc.vehicleType in setOf("jeepney", "tricycle")) doc.vehicleType else "jeepney",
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
            val safeVehicle = if (vehicleType in setOf("jeepney", "tricycle")) vehicleType else {
                throw IllegalArgumentException("Only Jeepney and Tricycle fares are supported.")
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
