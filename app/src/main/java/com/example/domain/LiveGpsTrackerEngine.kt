package com.example.domain

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import androidx.core.content.ContextCompat
import com.example.data.GpsBatteryProfile
import com.example.data.GpsTrackingStatus
import com.example.data.LiveFareRateConfig
import com.example.data.LiveGpsPoint
import com.example.data.LiveMeterState
import com.example.data.MarinduqueMunicipalityCenters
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
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Foreground real-time GPS location & digital fare meter engine.
 * - Uses Android LocationManager strictly while foreground tracking is active (no background location permission).
 * - Filters noisy fixes (accuracy > 65m), duplicate points (< 5m), and GPS teleport jumps (> 130 km/h).
 * - Monitors signal freshness with an explicit staleness watchdog.
 * - Calculates real-time distance-based fare for Jeepney, Tricycle, or Ferry with optional 20% Student/Senior/PWD discount.
 */
class LiveGpsTrackerEngine(
    private val context: Context,
    private val scope: CoroutineScope,
    private val onBeaconPulse: (LiveMeterState) -> Unit
) {
    private val locationManager =
        context.applicationContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    private val _state = MutableStateFlow(LiveMeterState())
    val state: StateFlow<LiveMeterState> = _state.asStateFlow()

    private var timerJob: Job? = null
    private var lastBeaconSyncMs = 0L
    private var activeListener: LocationListener? = null
    private var activeBatteryProfile: GpsBatteryProfile = GpsBatteryProfile.BALANCED
    private var consecutiveStationaryFixes = 0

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

    @SuppressLint("MissingPermission")
    fun startTracking(
        config: LiveFareRateConfig,
        originLabel: String,
        batteryProfile: GpsBatteryProfile = GpsBatteryProfile.BALANCED
    ): Boolean {
        activeBatteryProfile = batteryProfile
        consecutiveStationaryFixes = 0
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
        val cleanConfig = config.copy(vehicleType = safeMode)
        val now = System.currentTimeMillis()
        val tripCode = "MRQ-${(now / 1000L) % 100000L}"
        val initialFare = computeFare(0.0, cleanConfig)

        _state.value = LiveMeterState(
            status = GpsTrackingStatus.ACQUIRING,
            tripCode = tripCode,
            config = cleanConfig,
            originName = originLabel.ifBlank { "${cleanConfig.municipality} Starting Point" },
            calculatedFarePhp = initialFare,
            lastFixTimestampMs = now,
            startedAtMs = now,
            statusMessage = "Acquiring live GPS fix (${batteryProfile.labelEn})..."
        )

        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                handleLocationFix(location)
            }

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

    fun pauseTracking() {
        _state.update { cur ->
            if (!cur.isRunning) cur
            else cur.copy(
                status = GpsTrackingStatus.PAUSED,
                statusMessage = "Tracking paused — distance meter held."
            )
        }
        val cur = _state.value
        if (cur.config.broadcastBeacon && cur.currentLat != null && cur.currentLng != null) {
            onBeaconPulse(cur)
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
    }

    fun stopTracking(): LiveMeterState {
        val snapshot = _state.value
        stopLocationUpdatesOnly()
        timerJob?.cancel()
        timerJob = null
        _state.value = LiveMeterState(status = GpsTrackingStatus.STOPPED)
        return snapshot
    }

    private fun handleLocationFix(location: Location) {
        val cur = _state.value
        if (!cur.isRunning || cur.status == GpsTrackingStatus.PAUSED) return

        val now = System.currentTimeMillis()
        val acc = location.accuracy
        val speedKmh = if (location.hasSpeed()) (location.speed * 3.6).coerceIn(0.0, 160.0) else 0.0
        val heading = if (location.hasBearing()) location.bearing.coerceIn(0f, 360f) else cur.heading

        // Ignore extreme GPS noise (> 65m accuracy) while updating signal indicator honestly
        if (acc > 65f) {
            _state.update {
                it.copy(
                    accuracyM = acc,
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
        val nextTrail = if (acceptPoint) (cur.trailPoints + newPoint).takeLast(1200) else cur.trailPoints
        val nextFare = computeFare(nextDist, cur.config)
        val detectedMuni = MarinduqueMunicipalityCenters.nearestMunicipality(newPoint.lat, newPoint.lng)
        val nextStatus = if (acc > 35f) GpsTrackingStatus.WEAK_SIGNAL else GpsTrackingStatus.ACTIVE

        val updated = cur.copy(
            status = nextStatus,
            config = cur.config.copy(municipality = detectedMuni),
            currentLat = newPoint.lat,
            currentLng = newPoint.lng,
            speedKmh = speedKmh,
            accuracyM = acc,
            heading = heading,
            totalDistanceKm = nextDist,
            calculatedFarePhp = nextFare,
            trailPoints = nextTrail,
            lastFixTimestampMs = now,
            statusMessage = if (nextStatus == GpsTrackingStatus.WEAK_SIGNAL) {
                "Weak GPS accuracy (±${acc.roundToInt()}m)"
            } else {
                "Live GPS locked (±${acc.roundToInt()}m)"
            }
        )
        _state.value = updated

        // Track stationary state to reduce redundant beacon writes when vehicle is stopped
        if (speedKmh < 1.5 && addedKm == 0.0) {
            consecutiveStationaryFixes = (consecutiveStationaryFixes + 1).coerceAtMost(20)
        } else {
            consecutiveStationaryFixes = 0
        }
        val effectiveThrottleMs = if (consecutiveStationaryFixes >= 3) {
            max(activeBatteryProfile.beaconThrottleMs * 2L, 20_000L)
        } else {
            activeBatteryProfile.beaconThrottleMs
        }

        // Adaptive Firestore live beacon throttling based on battery profile and movement
        if (updated.config.broadcastBeacon && (now - lastBeaconSyncMs >= effectiveThrottleMs)) {
            lastBeaconSyncMs = now
            onBeaconPulse(updated)
        }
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
