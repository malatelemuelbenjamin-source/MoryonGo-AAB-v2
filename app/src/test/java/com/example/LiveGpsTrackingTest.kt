package com.example

import com.example.data.GpsTrackingStatus
import com.example.data.LiveGpsPoint
import com.example.data.LiveMeterState
import com.example.data.LiveSessionDerivedState
import com.example.data.LiveTrackingSession
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.TrackingAudience
import com.example.data.TrackingHistoryRecord
import com.example.data.TransportMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveGpsTrackingTest {

    private fun sampleSession(
        status: String = "active",
        lastUpdatedAtMs: Long = 1_700_000_000_000L,
        locationTimestampMs: Long = 1_700_000_000_000L,
        expiresAtMs: Long = 1_700_028_800_000L,
        accuracy: Double = 8.5,
        heading: Double = 145.0,
        speed: Double = 32.0
    ): LiveTrackingSession = LiveTrackingSession(
        sessionId = "sess_1",
        userId = "user_1",
        displayName = "Commuter Boac",
        status = status,
        sharingEnabled = true,
        allowedAudience = TrackingAudience.AUTHORIZED_MONITORS.key,
        startedAtMs = 1_699_999_400_000L,
        lastUpdatedAtMs = lastUpdatedAtMs,
        originName = "Boac Town Center",
        destinationName = "Mogpog Town Center",
        municipality = "Boac",
        vehicleType = "jeepney",
        latitude = 13.4466,
        longitude = 121.8417,
        accuracy = accuracy,
        heading = heading,
        speed = speed,
        locationTimestampMs = locationTimestampMs,
        pointCount = 14,
        distanceKm = 2.45,
        expiresAtMs = expiresAtMs
    )

    @Test
    fun derivedSessionStateCoversAllFiveMonitoringStatesAndExpiration() {
        val base = 1_700_000_000_000L

        assertEquals(
            LiveSessionDerivedState.ACTIVE,
            sampleSession(status = "active", lastUpdatedAtMs = base, locationTimestampMs = base)
                .derivedState(nowMs = base + 12_000L)
        )
        assertEquals(
            LiveSessionDerivedState.STALE,
            sampleSession(status = "active", lastUpdatedAtMs = base, locationTimestampMs = base)
                .derivedState(nowMs = base + 45_000L)
        )
        assertEquals(
            LiveSessionDerivedState.DISCONNECTED,
            sampleSession(status = "active", lastUpdatedAtMs = base, locationTimestampMs = base)
                .derivedState(nowMs = base + 120_000L)
        )
        assertEquals(
            LiveSessionDerivedState.PAUSED,
            sampleSession(status = "paused", lastUpdatedAtMs = base, locationTimestampMs = base)
                .derivedState(nowMs = base + 5_000L)
        )
        assertEquals(
            LiveSessionDerivedState.ENDED,
            sampleSession(status = "ended", lastUpdatedAtMs = base, locationTimestampMs = base)
                .derivedState(nowMs = base + 5_000L)
        )
        assertEquals(
            LiveSessionDerivedState.DISCONNECTED,
            sampleSession(
                status = "active",
                lastUpdatedAtMs = base,
                locationTimestampMs = base,
                expiresAtMs = base + 1_000L
            ).derivedState(nowMs = base + 5_000L)
        )
    }

    @Test
    fun optionalSensorSentinelsReportAvailabilityHonestly() {
        val fullFix = sampleSession(accuracy = 9.0, heading = 270.0, speed = 28.0)
        assertTrue(fullFix.hasAccuracy)
        assertTrue(fullFix.hasHeading)
        assertTrue(fullFix.hasSpeed)

        val missingFix = sampleSession(accuracy = -1.0, heading = -1.0, speed = -1.0)
        assertFalse(missingFix.hasAccuracy)
        assertFalse(missingFix.hasHeading)
        assertFalse(missingFix.hasSpeed)
    }

    @Test
    fun liveMeterDistanceReliabilityRejectsSinglePointTinyDriftAndMockFixes() {
        val p1 = LiveGpsPoint(lat = 13.4466, lng = 121.8417, timestampMs = 1_000L)
        val p2 = LiveGpsPoint(lat = 13.4475, lng = 121.8425, timestampMs = 5_000L)

        val singlePt = LiveMeterState(
            status = GpsTrackingStatus.ACTIVE,
            totalDistanceKm = 0.05,
            trailPoints = listOf(p1)
        )
        assertFalse(singlePt.isDistanceReliable)

        val tinyDrift = LiveMeterState(
            status = GpsTrackingStatus.ACTIVE,
            totalDistanceKm = 0.005,
            trailPoints = listOf(p1, p2)
        )
        assertFalse(tinyDrift.isDistanceReliable)

        val mocked = LiveMeterState(
            status = GpsTrackingStatus.ACTIVE,
            totalDistanceKm = 1.2,
            trailPoints = listOf(p1, p2),
            isMockFixDetected = true
        )
        assertFalse(mocked.isDistanceReliable)

        val reliable = LiveMeterState(
            status = GpsTrackingStatus.ACTIVE,
            totalDistanceKm = 0.25,
            trailPoints = listOf(p1, p2),
            isMockFixDetected = false
        )
        assertTrue(reliable.isDistanceReliable)
    }

    @Test
    fun trackingAudienceDefaultsSafelyToPrivateOnly() {
        assertEquals(TrackingAudience.PRIVATE_ONLY, TrackingAudience.fromKey(null))
        assertEquals(TrackingAudience.PRIVATE_ONLY, TrackingAudience.fromKey("public_everyone"))
        assertEquals(TrackingAudience.PRIVATE_ONLY, TrackingAudience.fromKey("private_only"))
        assertEquals(TrackingAudience.AUTHORIZED_MONITORS, TrackingAudience.fromKey("authorized_monitors"))
        assertEquals(TrackingAudience.COMMUNITY_LIVE, TrackingAudience.fromKey("community_live"))
        assertEquals(setOf("private_only", "authorized_monitors", "community_live"), TrackingAudience.allowedKeys)
    }

    @Test
    fun trackingHistoryRetentionDetectsExpirationAccurately() {
        val now = 1_700_000_000_000L
        val activeRec = TrackingHistoryRecord(
            id = "h1",
            sessionId = "s1",
            journeyDate = "2026-12-04",
            startedAtMs = now - 600_000L,
            endedAtMs = now - 60_000L,
            originName = "Boac",
            destinationName = "Gasan",
            retentionExpiresAtMs = now + 86_400_000L * 30L
        )
        assertFalse(activeRec.isExpired(nowMs = now))

        val expiredRec = activeRec.copy(retentionExpiresAtMs = now - 1_000L)
        assertTrue(expiredRec.isExpired(nowMs = now))
    }

    @Test
    fun liveGpsMapLayersAndStrictMarinduqueTransportModesRemainIntact() {
        assertEquals("Live GPS Locations", MapLayerId.LIVE_SHARED_LOCATIONS.titleEn)
        assertEquals("My Active Journey", MapLayerId.ACTIVE_JOURNEY.titleEn)

        val defaults = MapLayerManager.defaultVisibility()
        assertEquals(25, defaults.size)
        val toggled = MapLayerManager.toggleLayer(defaults, MapLayerId.LIVE_SHARED_LOCATIONS, true)
        assertTrue(MapLayerManager.isEnabled(toggled, MapLayerId.LIVE_SHARED_LOCATIONS))
        assertTrue(MapLayerManager.isEnabled(toggled, MapLayerId.ACTIVE_JOURNEY))

        assertEquals(
            setOf("jeepney", "tricycle", "ferry"),
            TransportMode.entries.map { it.key }.toSet()
        )
    }
}
