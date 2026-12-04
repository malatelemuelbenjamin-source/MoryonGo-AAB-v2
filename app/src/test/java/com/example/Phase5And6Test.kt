package com.example

import com.example.data.GeoPoint
import com.example.data.GpsBatteryProfile
import com.example.data.LiveFareRateConfig
import com.example.data.OfflineSyncAction
import com.example.data.OfflineSyncQueueLogic
import com.example.data.OfflineTileMath
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TransportMode
import com.example.data.TripLeg
import com.example.data.UserPreferences
import com.example.domain.GeoMath
import com.example.domain.LiveGpsTrackerEngine
import com.example.domain.TripPlannerEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class Phase5And6Test {

    private val stops = listOf(
        Stop(id = "boac", name = "Boac Town Center", lat = 13.4466, lng = 121.8417, barangay = "Poblacion, Boac", kind = "terminal"),
        Stop(id = "mogpog", name = "Mogpog Town Center", lat = 13.4748, lng = 121.8606, barangay = "Poblacion, Mogpog", kind = "terminal"),
        Stop(id = "balanacan", name = "Balanacan Port", lat = 13.5322, lng = 121.8614, barangay = "Balanacan, Mogpog", kind = "port"),
        Stop(id = "gasan", name = "Gasan Town Center", lat = 13.3266, lng = 121.8473, barangay = "Poblacion, Gasan", kind = "terminal"),
        Stop(id = "island_remote", name = "Isolated Unserved Cove", lat = 13.1500, lng = 122.2500, barangay = "Remote", kind = "stop")
    )

    private val verifiedCheapRoute = TransitRoute(
        id = "boac_balanacan_jeep",
        code = "J-BM",
        name = "Boac – Mogpog – Balanacan Jeepney",
        mode = "jeepney",
        color = "#B3122C",
        fareRegular = 35.0,
        distanceKm = 14.5,
        stopIds = listOf("boac", "mogpog", "balanacan"),
        coords = listOf(listOf(121.8417, 13.4466), listOf(121.8606, 13.4748), listOf(121.8614, 13.5322))
    )

    private val unverifiedFastTricycle = TransitRoute(
        id = "boac_mogpog_trike",
        code = "T-BM",
        name = "Boac – Mogpog Tricycle Express",
        mode = "tricycle",
        color = "#0D9488",
        fareRegular = null,
        distanceKm = 5.2,
        stopIds = listOf("boac", "mogpog"),
        coords = listOf(listOf(121.8417, 13.4466), listOf(121.8606, 13.4748))
    )

    private val boacGasanRoute = TransitRoute(
        id = "boac_gasan_jeep",
        code = "J-BG",
        name = "Boac – Gasan Jeepney",
        mode = "jeepney",
        color = "#1E6F50",
        fareRegular = 30.0,
        distanceKm = 16.0,
        stopIds = listOf("boac", "gasan"),
        coords = listOf(listOf(121.8417, 13.4466), listOf(121.8473, 13.3266))
    )

    @Test
    fun transportModesStrictlyExcludeBusAndVan() {
        assertEquals(setOf("jeepney", "tricycle", "ferry"), TransportMode.allowedKeys)
        assertFalse("bus" in TransportMode.allowedKeys)
        assertFalse("van" in TransportMode.allowedKeys)
    }

    @Test
    fun smartRouteRecommendationsRespectVerifiedFaresAndPreferences() {
        val from = GeoPoint("Boac Town Center", 13.4466, 121.8417)
        val toBalanacan = GeoPoint("Balanacan Port", 13.5322, 121.8614)
        val unverifiedBalanacanTrike = unverifiedFastTricycle.copy(
            id = "boac_balanacan_trike",
            stopIds = listOf("boac", "balanacan")
        )

        val prefs = UserPreferences(preferredMode = "tricycle", routePreference = "cheapest")
        val (options, error) = TripPlannerEngine.planTripOptions(
            from = from,
            to = toBalanacan,
            routes = listOf(verifiedCheapRoute, unverifiedBalanacanTrike),
            stops = stops,
            fareType = "regular",
            prefs = prefs
        )
        assertNull(error)
        assertTrue(options.isNotEmpty())
        // First option under cheapest preference must have a real verified full-route fare
        val top = options.first().plan
        assertFalse(top.hasUnverifiedFare)
        assertNotNull(top.totalFare)
        assertEquals(35.0, top.totalFare!!, 0.01)

        // When only unverified routes exist, fare must be null and formatted as "Ask driver"
        val (unverifiedOpts, _) = TripPlannerEngine.planTripOptions(
            from = from,
            to = toBalanacan,
            routes = listOf(unverifiedBalanacanTrike),
            stops = stops,
            fareType = "regular",
            prefs = UserPreferences()
        )
        assertTrue(unverifiedOpts.isNotEmpty())
        assertTrue(unverifiedOpts.first().plan.hasUnverifiedFare)
        assertNull(unverifiedOpts.first().plan.totalFare)
        assertEquals("Ask driver", GeoMath.formatPlanFare(unverifiedOpts.first().plan))
    }

    @Test
    fun multiStopJourneyComputesConnectedTotalsAndFlagsUnconnectedSegmentsHonestly() {
        val wp1 = GeoPoint("Gasan Town Center", 13.3266, 121.8473)
        val wp2 = GeoPoint("Boac Town Center", 13.4466, 121.8417)
        val wp3 = GeoPoint("Balanacan Port", 13.5322, 121.8614)

        val connectedJourney = TripPlannerEngine.planMultiStopJourney(
            waypoints = listOf(wp1, wp2, wp3),
            routes = listOf(boacGasanRoute, verifiedCheapRoute),
            stops = stops,
            prefs = UserPreferences()
        )
        assertEquals(2, connectedJourney.segments.size)
        assertFalse(connectedJourney.hasUnconnectedSegment)
        assertFalse(connectedJourney.hasUnverifiedFare)
        assertEquals(65.0, connectedJourney.verifiedFareSubtotal, 0.01)

        // Now include an isolated stop with zero transit coverage — must NEVER fabricate a route
        val wpRemote = GeoPoint("Isolated Unserved Cove", 13.1500, 122.2500)
        val partialJourney = TripPlannerEngine.planMultiStopJourney(
            waypoints = listOf(wp2, wpRemote),
            routes = listOf(boacGasanRoute, verifiedCheapRoute),
            stops = stops,
            prefs = UserPreferences()
        )
        assertTrue(partialJourney.hasUnconnectedSegment)
        assertFalse(partialJourney.segments.first().isConnected)
        assertNotNull(partialJourney.segments.first().unavailableReason)
    }

    @Test
    fun bilingualNavInstructionsDistinguishRoadWalkFromPublicTransit() {
        val walkLeg = TripLeg(
            type = "walk",
            fromName = "Boac Plaza",
            toName = "Boac Town Center",
            fromLat = 13.4450,
            fromLng = 121.8405,
            toLat = 13.4466,
            toLng = 121.8417,
            distanceKm = 0.25,
            minutes = 3.5,
            instructionType = "walk_road"
        )
        val walkInst = TripPlannerEngine.buildBilingualInstruction(walkLeg, 0, 2, hasNextRide = true)
        assertEquals("walk_road", walkInst.instructionType)
        assertTrue(walkInst.titleEn.contains("Walk"))
        assertTrue(walkInst.titleFil.contains("Maglakad"))

        val rideLeg = TripLeg(
            type = "ride",
            routeId = "boac_balanacan_jeep",
            routeCode = "J-BM",
            routeName = "Boac – Balanacan",
            mode = "jeepney",
            fromName = "Boac Town Center",
            toName = "Balanacan Port",
            fromLat = 13.4466,
            fromLng = 121.8417,
            toLat = 13.5322,
            toLng = 121.8614,
            distanceKm = 14.5,
            minutes = 45.0,
            fare = 35.0,
            instructionType = "public_transit"
        )
        val rideInst = TripPlannerEngine.buildBilingualInstruction(rideLeg, 1, 2, hasNextRide = false)
        assertEquals("public_transit", rideInst.instructionType)
        assertTrue(rideInst.categoryBadgeEn.contains("Jeepney"))
        assertTrue(rideInst.titleFil.contains("Sumakay"))
    }

    @Test
    fun gpsBatteryProfilesAndLiveFareCalculationAreValid() {
        assertTrue(GpsBatteryProfile.HIGH_ACCURACY.minTimeMs < GpsBatteryProfile.BALANCED.minTimeMs)
        assertTrue(GpsBatteryProfile.BALANCED.minTimeMs < GpsBatteryProfile.BATTERY_SAVER.minTimeMs)

        val regCfg = LiveFareRateConfig(
            vehicleType = "jeepney",
            baseFarePhp = 13.0,
            baseDistanceKm = 4.0,
            perKmPhp = 2.0,
            fareType = "regular"
        )
        assertEquals(13.0, LiveGpsTrackerEngine.computeFare(3.5, regCfg), 0.01)
        assertEquals(17.0, LiveGpsTrackerEngine.computeFare(6.0, regCfg), 0.01)

        val discCfg = regCfg.copy(fareType = "discounted")
        // 17.0 * 0.80 = 13.60 -> quarter-peso ceiling = 13.75
        assertEquals(13.75, LiveGpsTrackerEngine.computeFare(6.0, discCfg), 0.01)
    }

    @Test
    fun offlineTileCatalogNeverUsesVolunteerOsmServersAndSyncQueueDeduplicates() {
        assertEquals(7, OfflineTileMath.marinduqueRegions.size)
        val boacRegion = OfflineTileMath.marinduqueRegions.first { it.id == "boac" }
        val tiles = OfflineTileMath.computeTileCoordsForRegion(boacRegion)
        assertTrue(tiles.isNotEmpty())

        val defaultStreetUrl = OfflineTileMath.tileUrlFor("osm", 12, 3434, 1898)
        val defaultSatUrl = OfflineTileMath.tileUrlFor("satellite", 12, 3434, 1898)
        assertFalse(defaultStreetUrl.contains("tile.openstreetmap.org"))
        assertFalse(defaultSatUrl.contains("tile.openstreetmap.org"))
        assertTrue(defaultStreetUrl.contains("arcgisonline.com"))

        val q1 = OfflineSyncQueueLogic.enqueue(
            emptyList(),
            OfflineSyncAction("rename_trip:t1", "rename_trip", "{\"title\":\"Old\"}", 1000L)
        )
        val q2 = OfflineSyncQueueLogic.enqueue(
            q1,
            OfflineSyncAction("rename_trip:t1", "rename_trip", "{\"title\":\"New\"}", 2000L)
        )
        assertEquals(1, q2.size)
        assertTrue(q2.first().payloadJson.contains("New"))

        val q3 = OfflineSyncQueueLogic.dequeueByKey(q2, "rename_trip:t1")
        assertTrue(q3.isEmpty())
    }
}
