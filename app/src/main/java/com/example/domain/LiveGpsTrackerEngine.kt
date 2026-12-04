package com.example.domain

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import androidx.core.content.ContextCompat
import com.example.data.GpsBatteryProfile
import com.example.data.GpsTrackingStatus
import com.example.data.LiveFareRateConfig
import com.example.data.LiveGpsPoint
import com.example.data.LiveMeterState
import com.example.data.LiveTrackingCheckpoint
import com.example.data.LiveTrackingCheckpointStore
import com.example.data.MarinduqueMunicipalityCenters
import com.example.data.TrackingAudience
import com.example.data.TransportMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.UUID
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Foreground real-time GPS location & digital fare meter engine.
 * - Uses Android LocationManager strictly while foreground tracking is active (no background location permission).
 * - Filters noisy fixes (accuracy > 65m), duplicate points (< 5m), GPS teleport jumps (> 130 km/h), and API 31+ mock fixes.
 * - Tracks explicit sensor availability (hasAccuracy, hasSpeed, hasHeading) without fabricating missing readings.
 * - Monitors signal freshness with an explicit staleness watchdog, battery-aware adaptive throttling, offline queue & safe checkpoints.
 * - Calculates real-time distance-based fare for Jeepney, Tricycle, or Ferry with optional 20% Student/Senior/PWD discount.
 */
class LiveGpsTrackerEngine(
    private val context: Context,
    private val scope: CoroutineScope,
    private val onBeaconPulse: (LiveMeterState) -> Unit
) {
    private val locationManager =
        context.applicationContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    private val batteryManager =
        context.applicationContext.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
    private val checkpointStore = LiveTrackingCheckpointStore(context.applicationContext)

    private val _state = MutableStateFlow(LiveMeterState())
    val state: StateFlow<LiveMeterState> = _state.asStateFlow()

    private var timerJob: Job? = null
    private var lastBeaconSyncMs = 0L
    private var lastCheckpointSaveMs = 0L
    private var activeListener: LocationListener? = null
    private var activeBatteryProfile: GpsBatteryProfile = GpsBatteryProfile.BALANCED
    private var consecutiveStationaryFixes = 0
    private var isNetworkOnline: Boolean = true
    private var pendingOfflineSnapshot: LiveMeterState? = null

    fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    fun loadRestorableCheckpoint(): LiveTrackingCheckpoint? = checkpointStore.loadValid()

    fun clearRestorableCheckpoint() {
        checkpointStore.clear()
    }

    @SuppressLint("MissingPermission")
    fun startTracking(
        config: LiveFareRateConfig,
        originLabel: String,
        batteryProfile: GpsBatteryProfile = GpsBatteryProfile.BALANCED,
        restoredSessionId: String? = null,
        restoredTripCode: String? = null,
        restoredStartedAtMs: Long? = null,
        restoredElapsedSeconds: Long = 0L,
        restoredDistanceKm: Double = 0.0,
        restoredTrailPoints: List<LiveGpsPoint> = emptyList()
    ): Boolean {
        activeBatteryProfile = batteryProfile
        consecutiveStationaryFixes = 0
        pendingOfflineSnapshot = null

        if (!hasLocationPermission()) {
            _state.update {
                it.copy(
                    status = GpsTrackingStatus.PERMISSION_DENIED,
                    statusMessage = "Location permission is required to start live GPS tracking."
                )
            }
            return false
        }
        val lm = locationManager ?: run {
            _state.update {
                it.copy(
                    status = GpsTrackingStatus.DISCONNECTED,
                    statusMessage = "Device GPS service is unavailable."
                )
            }
            return false
        }

        stopLocationUpdatesOnly()

        val safeMode = if (config.vehicleType in TransportMode.allowedKeys) config.vehicleType else "jeepney"
        val safeAudience = if (config.allowedAudience in TrackingAudience.allowedKeys) {
            config.allowedAudience
        } else {
            if (config.broadcastBeacon) TrackingAudience.COMMUNITY_LIVE.key else TrackingAudience.PRIVATE_ONLY.key
        }
        val effectiveSharing = config.sharingEnabled || config.broadcastBeacon
        val cleanConfig = config.copy(
            vehicleType = safeMode,
            sharingEnabled = effectiveSharing,
            broadcastBeacon = effectiveSharing && safeAudience == TrackingAudience.COMMUNITY_LIVE.key,
            allowedAudience = safeAudience,
            retentionDays = config.retentionDays.coerceIn(1, 90)
        )
        val now = System.currentTimeMillis()
        val sessionId = restoredSessionId?.takeIf { it.isNotBlank() }
            ?: "sess_${UUID.randomUUID().toString().replace("-", "").take(16)}"
        val tripCode = restoredTripCode?.takeIf { it.isNotBlank() }
            ?: "MRQ-${(now / 1000L) % 100000L}"
        val startedAt = restoredStartedAtMs?.takeIf { it > 0L } ?: now
        val initialFare = computeFare(restoredDistanceKm, cleanConfig)
        val lowBattery = checkLowBattery()
        val initialThrottle = computeEffectiveThrottleMs(lowBattery)

        val initialState = LiveMeterState(
            status = GpsTrackingStatus.ACQUIRING,
            tripCode = tripCode,
            sessionId = sessionId,
            config = cleanConfig,
            originName = originLabel.ifBlank { "${cleanConfig.municipality} Starting Point" },
            totalDistanceKm = restoredDistanceKm.coerceAtLeast(0.0),
            elapsedSeconds = restoredElapsedSeconds.coerceAtLeast(0L),
            calculatedFarePhp = initialFare,
            trailPoints = if (cleanConfig.recordJourneyPath) restoredTrailPoints else emptyList(),
            lastFixTimestampMs = now,
            startedAtMs = startedAt,
            sharingEnabled = effectiveSharing,
            allowedAudience = safeAudience,
            recordJourneyPath = cleanConfig.recordJourneyPath,
            retentionDays = cleanConfig.retentionDays,
            destinationId = cleanConfig.destinationId,
            destinationName = cleanConfig.destinationName,
            isLowBattery = lowBattery,
            isNetworkOnline = isNetworkOnline,
            effectiveThrottleMs = initialThrottle,
            statusMessage = "Acquiring live GPS fix (${batteryProfile.labelEn})..."
        )
        _state.value = initialState
        saveCheckpoint(initialState, force = true)

        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                handleLocationFix(location)
            }

            @Suppress("OVERRIDE_DEPRECATION")
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {
                _state.update {
                    if (it.isRunning && it.status != GpsTrackingStatus.PAUSED) {
                        it.copy(
                            status = GpsTrackingStatus.DISCONNECTED,
                            statusMessage = "GPS provider disabled on device."
                        )
                    } else it
                }
            }
        }
        activeListener = listener

        var registeredAny = false
        for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
            runCatching {
                if (lm.isProviderEnabled(provider)) {
                    lm.requestLocationUpdates(
                        provider,
                        batteryProfile.minTimeMs,
                        batteryProfile.minDistanceM,
                        listener,
                        Looper.getMainLooper()
                    )
                    registeredAny = true
                }
            }
        }

        // Seed immediate last known fix if reasonably fresh (< 2 min)
        val lastKnown = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .mapNotNull { p -> runCatching { lm.getLastKnownLocation(p) }.getOrNull() }
            .filter { (System.currentTimeMillis() - it.time) < 120_000L }
            .minByOrNull { it.accuracy }
        if (lastKnown != null) {
            handleLocationFix(lastKnown)
        }

        if (!registeredAny && lastKnown == null) {
            _state.update {
                it.copy(
                    status = GpsTrackingStatus.DISCONNECTED,
                    statusMessage = "Please enable GPS / Location Services on your device."
                )
            }
        }

        startWatchdogTimer()
        return true
    }

    fun setSharingEnabled(enabled: Boolean, audienceKey: String? = null) {
        _state.update { cur ->
            if (!cur.isRunning) return@update cur
            val nextAudience = when {
                !enabled -> TrackingAudience.PRIVATE_ONLY.key
                audienceKey != null && audienceKey in TrackingAudience.allowedKeys -> audienceKey
                cur.allowedAudience == TrackingAudience.PRIVATE_ONLY.key -> TrackingAudience.AUTHORIZED_MONITORS.key
                else -> cur.allowedAudience
            }
            val nextBroadcast = enabled && nextAudience == TrackingAudience.COMMUNITY_LIVE.key
            cur.copy(
                sharingEnabled = enabled,
                allowedAudience = nextAudience,
                config = cur.config.copy(
                    sharingEnabled = enabled,
                    allowedAudience = nextAudience,
                    broadcastBeacon = nextBroadcast
                ),
                statusMessage = if (enabled) {
                    "Live sharing ON (${TrackingAudience.fromKey(nextAudience).label})"
                } else {
                    "Live sharing stopped — private tracking only"
                }
            )
        }
        val cur = _state.value
        if (cur.isRunning) {
            saveCheckpoint(cur, force = true)
            if (cur.currentLat != null && cur.currentLng != null) {
                dispatchSyncOrQueue(cur, forceImmediate = true)
            }
        }
    }

    fun setNetworkOnline(online: Boolean) {
        isNetworkOnline = online
        _state.update { it.copy(isNetworkOnline = online) }
        if (online) {
            val queued = pendingOfflineSnapshot
            if (queued != null && _state.value.isRunning) {
                pendingOfflineSnapshot = null
                _state.update { it.copy(queuedUpdatesCount = 0) }
                lastBeaconSyncMs = System.currentTimeMillis()
                onBeaconPulse(_state.value)
            }
        }
    }

    fun recordCloudWriteSuccess() {
        _state.update { it.copy(cloudWriteCount = it.cloudWriteCount + 1) }
    }

    fun pauseTracking() {
        _state.update { cur ->
            if (!cur.isRunning) cur
            else cur.copy(
                status = GpsTrackingStatus.PAUSED,
                statusMessage = "Tracking paused — GPS updates & fare meter held."
            )
        }
        val cur = _state.value
        if (cur.isRunning) {
            saveCheckpoint(cur, force = true)
            if (cur.currentLat != null && cur.currentLng != null) {
                dispatchSyncOrQueue(cur, forceImmediate = true)
            }
        }
    }

    fun resumeTracking() {
        _state.update { cur ->
            if (cur.status != GpsTrackingStatus.PAUSED) cur
            else cur.copy(
                status = GpsTrackingStatus.ACTIVE,
                lastFixTimestampMs = System.currentTimeMillis(),
                statusMessage = "Tracking resumed."
            )
        }
        val cur = _state.value
        if (cur.isRunning) {
            saveCheckpoint(cur, force = true)
            if (cur.currentLat != null && cur.currentLng != null) {
                dispatchSyncOrQueue(cur, forceImmediate = true)
            }
        }
    }

    fun stopTracking(): LiveMeterState {
        val snapshot = _state.value
        stopLocationUpdatesOnly()
        timerJob?.cancel()
        timerJob = null
        pendingOfflineSnapshot = null
        checkpointStore.clear()
        _state.value = LiveMeterState(status = GpsTrackingStatus.STOPPED, isNetworkOnline = isNetworkOnline)
        return snapshot
    }

    private fun handleLocationFix(location: Location) {
        val cur = _state.value
        if (!cur.isRunning || cur.status == GpsTrackingStatus.PAUSED) return

        // Guard against mock/simulated GPS providers on API 31+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && location.isMock) {
            _state.update {
                it.copy(
                    isMockFixDetected = true,
                    status = GpsTrackingStatus.WEAK_SIGNAL,
                    statusMessage = "Simulated/mock GPS fix ignored — real device GPS required."
                )
            }
            return
        }

        val now = System.currentTimeMillis()
        val hasAcc = location.hasAccuracy() && location.accuracy > 0f
        val acc = if (hasAcc) location.accuracy else 0f
        val hasSpd = location.hasSpeed() && location.speed >= 0f
        val speedKmh = if (hasSpd) (location.speed * 3.6).coerceIn(0.0, 160.0) else 0.0
        val hasBrg = location.hasBearing() && location.bearing in 0f..360f
        val heading = if (hasBrg) location.bearing else cur.heading

        // Ignore extreme GPS noise (> 65m accuracy) while updating signal indicator honestly
        if (hasAcc && acc > 65f) {
            _state.update {
                it.copy(
                    accuracyM = acc,
                    hasAccuracy = true,
                    status = GpsTrackingStatus.WEAK_SIGNAL,
                    statusMessage = "Weak GPS signal (±${acc.roundToInt()}m) — waiting for sharper fix"
                )
            }
            return
        }

        val newPoint = LiveGpsPoint(
            lat = location.latitude,
            lng = location.longitude,
            speedKmh = speedKmh,
            accuracyM = acc,
            heading = heading,
            timestampMs = now
        )

        val prev = cur.trailPoints.lastOrNull()
        var addedKm = 0.0
        var acceptPoint = true

        if (prev != null) {
            val deltaKm = GeoMath.haversineKm(prev.lat, prev.lng, newPoint.lat, newPoint.lng)
            val deltaMeters = deltaKm * 1000.0
            val dtSec = ((now - prev.timestampMs).coerceAtLeast(500L)) / 1000.0
            val impliedKmh = (deltaKm / dtSec) * 3600.0

            // Filter duplicate stationary jitter (< 5m) and impossible teleport jumps (> 130 km/h)
            if (deltaMeters < 5.0 || impliedKmh > 130.0) {
                acceptPoint = false
            } else {
                addedKm = deltaKm
            }
        }

        val nextDist = cur.totalDistanceKm + addedKm
        val nextTrail = if (cur.recordJourneyPath) {
            if (acceptPoint) (cur.trailPoints + newPoint).takeLast(1200) else cur.trailPoints
        } else {
            // Keep latest 1-2 points in memory for distance delta calculation without retaining full history path
            if (acceptPoint) listOf(newPoint) else cur.trailPoints.takeLast(1)
        }
        val nextFare = computeFare(nextDist, cur.config)
        val detectedMuni = MarinduqueMunicipalityCenters.nearestMunicipality(newPoint.lat, newPoint.lng)
        val nextStatus = if (hasAcc && acc > 35f) GpsTrackingStatus.WEAK_SIGNAL else GpsTrackingStatus.ACTIVE
        val lowBattery = checkLowBattery()

        // Track stationary state to reduce redundant Firestore writes when device is stopped
        if ((!hasSpd || speedKmh < 1.5) && addedKm == 0.0) {
            consecutiveStationaryFixes = (consecutiveStationaryFixes + 1).coerceAtMost(20)
        } else {
            consecutiveStationaryFixes = 0
        }
        val effectiveThrottleMs = computeEffectiveThrottleMs(lowBattery)

        val updated = cur.copy(
            status = nextStatus,
            config = cur.config.copy(municipality = detectedMuni),
            currentLat = newPoint.lat,
            currentLng = newPoint.lng,
            speedKmh = speedKmh,
            accuracyM = acc,
            heading = heading,
            hasAccuracy = hasAcc,
            hasHeading = hasBrg,
            hasSpeed = hasSpd,
            isMockFixDetected = false,
            isLowBattery = lowBattery,
            effectiveThrottleMs = effectiveThrottleMs,
            totalDistanceKm = nextDist,
            calculatedFarePhp = nextFare,
            trailPoints = nextTrail,
            lastFixTimestampMs = now,
            statusMessage = when {
                !hasAcc -> "Live GPS locked (accuracy unavailable)"
                nextStatus == GpsTrackingStatus.WEAK_SIGNAL -> "Weak GPS accuracy (±${acc.roundToInt()}m)"
                else -> "Live GPS locked (±${acc.roundToInt()}m)"
            }
        )
        _state.value = updated
        saveCheckpoint(updated, force = false)

        // Adaptive Firestore sync throttling based on battery profile, low battery, and movement
        if (now - lastBeaconSyncMs >= effectiveThrottleMs) {
            dispatchSyncOrQueue(updated, forceImmediate = false)
        }
    }

    private fun dispatchSyncOrQueue(snapshot: LiveMeterState, forceImmediate: Boolean) {
        val now = System.currentTimeMillis()
        if (!isNetworkOnline) {
            pendingOfflineSnapshot = snapshot
            _state.update { it.copy(queuedUpdatesCount = (it.queuedUpdatesCount + 1).coerceAtMost(99)) }
            return
        }
        if (forceImmediate || (now - lastBeaconSyncMs >= snapshot.effectiveThrottleMs)) {
            lastBeaconSyncMs = now
            pendingOfflineSnapshot = null
            if (snapshot.queuedUpdatesCount > 0) {
                _state.update { it.copy(queuedUpdatesCount = 0) }
            }
            onBeaconPulse(snapshot)
        }
    }

    private fun computeEffectiveThrottleMs(lowBattery: Boolean): Long {
        var throttle = activeBatteryProfile.beaconThrottleMs
        if (consecutiveStationaryFixes >= 3) {
            throttle = max(throttle * 2L, 20_000L)
        }
        if (lowBattery) {
            throttle = max(throttle * 2L, 24_000L)
        }
        return throttle
    }

    private fun checkLowBattery(): Boolean {
        val level = runCatching {
            batteryManager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        }.getOrNull() ?: return false
        return level in 1..20
    }

    private fun saveCheckpoint(snapshot: LiveMeterState, force: Boolean) {
        val now = System.currentTimeMillis()
        if (!force && (now - lastCheckpointSaveMs) < 15_000L) return
        lastCheckpointSaveMs = now
        checkpointStore.save(
            LiveTrackingCheckpoint(
                sessionId = snapshot.sessionId,
                tripCode = snapshot.tripCode,
                config = snapshot.config,
                originName = snapshot.originName,
                startedAtMs = snapshot.startedAtMs,
                elapsedSeconds = snapshot.elapsedSeconds,
                totalDistanceKm = snapshot.totalDistanceKm,
                savedAtMs = now,
                trailPoints = if (snapshot.recordJourneyPath) snapshot.trailPoints.takeLast(180) else emptyList()
            )
        )
    }

    private fun startWatchdogTimer() {
        timerJob?.cancel()
        timerJob = scope.launch {
            while (isActive) {
                delay(1000L)
                _state.update { cur ->
                    if (!cur.isRunning) return@update cur
                    val nextElapsed = if (cur.status == GpsTrackingStatus.PAUSED) {
                        cur.elapsedSeconds
                    } else {
                        cur.elapsedSeconds + 1L
                    }
                    val silenceSec = (System.currentTimeMillis() - cur.lastFixTimestampMs) / 1000L
                    val watchdogStatus = when {
                        cur.status == GpsTrackingStatus.PAUSED -> GpsTrackingStatus.PAUSED
                        cur.currentLat == null && silenceSec > 20L -> GpsTrackingStatus.DISCONNECTED
                        cur.currentLat != null && silenceSec > 45L -> GpsTrackingStatus.DISCONNECTED
                        cur.currentLat != null && silenceSec > 20L -> GpsTrackingStatus.WEAK_SIGNAL
                        else -> cur.status
                    }
                    cur.copy(
                        elapsedSeconds = nextElapsed,
                        status = watchdogStatus,
                        statusMessage = if (watchdogStatus == GpsTrackingStatus.DISCONNECTED) {
                            "No GPS update for ${silenceSec}s — move to open sky"
                        } else cur.statusMessage
                    )
                }
            }
        }
    }

    private fun stopLocationUpdatesOnly() {
        val listener = activeListener ?: return
        runCatching { locationManager?.removeUpdates(listener) }
        activeListener = null
    }

    fun release() {
        stopLocationUpdatesOnly()
        timerJob?.cancel()
        timerJob = null
    }

    companion object {
        fun computeFare(distanceKm: Double, config: LiveFareRateConfig): Double {
            val extraKm = max(0.0, distanceKm - config.baseDistanceKm)
            val raw = config.baseFarePhp + (extraKm * config.perKmPhp)
            val discounted = if (config.fareType == "discounted") raw * 0.80 else raw
            return ceil(discounted * 4.0) / 4.0 // clean PHP quarter-peso rounding
        }
    }
}
