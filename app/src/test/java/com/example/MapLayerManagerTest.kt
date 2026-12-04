package com.example

import com.example.data.HubCategory
import com.example.data.MapBaseStyle
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.OfflineDirectorySnapshot
import com.example.data.OfflineMapsUiState
import com.example.data.OfflineTileMath
import com.example.data.RegionDownloadProgress
import com.example.data.RegionDownloadStatus
import com.example.data.Stop
import com.example.data.TransportTerminalRecord
import com.example.data.TripPlan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MapLayerManagerTest {

    @Test
    fun baseStylesPreserveFirestoreKeysAndHonestCapabilities() {
        val ids = MapBaseStyle.entries.map { it.id }.toSet()
        assertEquals(setOf("osm", "satellite", "night", "parchment"), ids)

        assertEquals(MapBaseStyle.STREET, MapBaseStyle.fromId("osm"))
        assertEquals(MapBaseStyle.SATELLITE, MapBaseStyle.fromId("satellite"))
        assertEquals(MapBaseStyle.NIGHT, MapBaseStyle.fromId("night"))
        assertEquals(MapBaseStyle.ISLAND, MapBaseStyle.fromId("parchment"))
        assertEquals(MapBaseStyle.STREET, MapBaseStyle.fromId("unknown_key"))

        assertTrue(MapBaseStyle.STREET.supports3DBuildings)
        assertFalse(MapBaseStyle.SATELLITE.supports3DBuildings)
        assertTrue(MapBaseStyle.NIGHT.supports3DBuildings)
        assertFalse(MapBaseStyle.ISLAND.supports3DBuildings)
        assertFalse(MapBaseStyle.ISLAND.usesNetworkTiles)

        MapBaseStyle.entries.forEach { style ->
            assertTrue(style.attribution.isNotBlank())
        }
    }

    @Test
    fun layerManagerMaintainsDeterministicZOrderAndNoDuplicates() {
        val defaults = MapLayerManager.defaultVisibility()
        assertEquals(MapLayerId.entries.size, defaults.size)
        assertTrue(MapLayerManager.isEnabled(defaults, MapLayerId.ALL_STOPS))
        assertTrue(MapLayerManager.isEnabled(defaults, MapLayerId.JEEPNEY_ROUTES))
        assertTrue(MapLayerManager.isEnabled(defaults, MapLayerId.ACTIVE_JOURNEY))
        assertFalse(MapLayerManager.isEnabled(defaults, MapLayerId.MUNICIPALITY_BOUNDARIES))
        assertFalse(MapLayerManager.isEnabled(defaults, MapLayerId.BARANGAY_INFO))
        assertFalse(MapLayerManager.isEnabled(defaults, MapLayerId.PORTS_TERMINALS))

        val withAll = MapLayerId.entries.fold(defaults) { acc, id ->
            MapLayerManager.toggleLayer(acc, id, true)
        }
        val ordered = MapLayerManager.orderedEnabledLayers(withAll)
        assertEquals(25, MapLayerId.entries.size)
        assertEquals(MapLayerId.entries.size, ordered.size)
        assertEquals(ordered.map { it.zOrder }.sorted(), ordered.map { it.zOrder })
        assertEquals(MapLayerId.PARKS_NATURAL, ordered.first())
        assertEquals(MapLayerId.LIVE_SHARED_LOCATIONS, ordered.last())

        val cleared = MapLayerManager.clearOptionalLayers(withAll)
        assertTrue(MapLayerManager.isEnabled(cleared, MapLayerId.ALL_STOPS))
        assertTrue(MapLayerManager.isEnabled(cleared, MapLayerId.JEEPNEY_ROUTES))
        assertFalse(MapLayerManager.isEnabled(cleared, MapLayerId.MUNICIPALITY_BOUNDARIES))
        assertFalse(MapLayerManager.isEnabled(cleared, MapLayerId.BARANGAY_INFO))
        assertFalse(MapLayerManager.isEnabled(cleared, MapLayerId.PORTS_TERMINALS))
        assertFalse(MapLayerManager.isEnabled(cleared, MapLayerId.SAVED_PLACES))
        assertFalse(MapLayerManager.isEnabled(cleared, MapLayerId.LIVE_SHARED_LOCATIONS))

        val (restoredStyle, restoredLayers) = MapLayerManager.restoreDefaultStyleAndLayers()
        assertEquals(MapBaseStyle.STREET, restoredStyle)
        assertEquals(defaults, restoredLayers)
    }

    @Test
    fun fallbackStyleAndOfflineAvailabilityAreHonest() {
        assertEquals(MapBaseStyle.STREET, MapLayerManager.resolveFallbackStyle("satellite", hasOfflineTiles = false))
        assertEquals(MapBaseStyle.ISLAND, MapLayerManager.resolveFallbackStyle("osm", hasOfflineTiles = false))
        assertEquals(MapBaseStyle.ISLAND, MapLayerManager.resolveFallbackStyle("night", hasOfflineTiles = false))
        assertEquals(MapBaseStyle.STREET, MapLayerManager.resolveFallbackStyle("night", hasOfflineTiles = true))

        val noTilesLabel = MapLayerManager.formatOfflineAvailability(
            offlineMaps = OfflineMapsUiState(
                regions = emptyList(),
                totalStorageBytes = 0L,
                directorySnapshot = OfflineDirectorySnapshot(lastSyncedAtMs = 1_700_000_000_000L)
            ),
            isFil = false
        )
        assertTrue(noTilesLabel.contains("no offline map tiles", ignoreCase = true))

        val boacRegion = OfflineTileMath.marinduqueRegions.first()
        val withTilesLabel = MapLayerManager.formatOfflineAvailability(
            offlineMaps = OfflineMapsUiState(
                regions = listOf(
                    RegionDownloadProgress(
                        region = boacRegion,
                        status = RegionDownloadStatus.DOWNLOADED,
                        totalTiles = 124,
                        downloadedTiles = 124,
                        storageBytes = 2_400_000L,
                        lastDownloadedAtMs = 1_700_000_000_000L
                    )
                ),
                totalStorageBytes = 2_400_000L,
                directorySnapshot = OfflineDirectorySnapshot(lastSyncedAtMs = 1_700_000_000_000L)
            ),
            isFil = false
        )
        assertTrue(withTilesLabel.contains("124"))
        assertTrue(withTilesLabel.contains("Offline tiles cached"))
    }

    @Test
    fun stopClusteringGroupsNearbyStopsAtLowZoomAndExpandsAtHighZoom() {
        val stops = listOf(
            Stop(id = "boac", name = "Boac Town Center", lat = 13.4466, lng = 121.8417, barangay = "Poblacion", kind = "terminal"),
            Stop(id = "boac_mkt", name = "Boac Public Market", lat = 13.4472, lng = 121.8425, barangay = "Murallon", kind = "terminal"),
            Stop(id = "mogpog", name = "Mogpog Town", lat = 13.4748, lng = 121.8606, barangay = "Poblacion", kind = "stop"),
            Stop(id = "torrijos", name = "Torrijos Town", lat = 13.3220, lng = 122.0835, barangay = "Poblacion", kind = "terminal")
        )

        val overview = MapLayerManager.clusterStops(stops, zoomLevel = 10.2f, selectedStopId = null)
        assertTrue(overview.any { it.isCluster })
        assertEquals(stops.size, overview.sumOf { it.count })

        val keepSelected = MapLayerManager.clusterStops(stops, zoomLevel = 10.2f, selectedStopId = "boac")
        assertTrue(keepSelected.any { !it.isCluster && it.primaryStop.id == "boac" })

        val zoomedIn = MapLayerManager.clusterStops(stops, zoomLevel = 13.0f, selectedStopId = null)
        assertTrue(zoomedIn.none { it.isCluster })
        assertEquals(stops.size, zoomedIn.size)
    }

    @Test
    fun verifiedHubsClassifySeaportJeepneyAndTricycleWithoutDuplicates() {
        val stops = listOf(
            Stop(id = "balanacan", name = "Balanacan Port", lat = 13.5322, lng = 121.8568, barangay = "Balanacan", kind = "port"),
            Stop(id = "boac", name = "Boac Jeepney Terminal", lat = 13.4466, lng = 121.8417, barangay = "Poblacion", kind = "terminal"),
            Stop(id = "gasan_toda", name = "Gasan Tricycle TODA", lat = 13.3266, lng = 121.8473, barangay = "Poblacion", kind = "tricycle_terminal")
        )
        val extraTerminals = listOf(
            TransportTerminalRecord(
                id = "t1",
                terminalName = "Balanacan Port",
                terminalType = "ferry_port",
                municipality = "Mogpog",
                barangay = "Balanacan",
                lat = 13.5322,
                lng = 121.8568
            ),
            TransportTerminalRecord(
                id = "t2",
                terminalName = "Buyabod Port",
                terminalType = "ferry_port",
                municipality = "Santa Cruz",
                barangay = "Buyabod",
                lat = 13.4890,
                lng = 122.0430
            )
        )

        assertEquals(HubCategory.SEAPORT, MapLayerManager.classifyStopHub(stops[0]))
        assertEquals(HubCategory.JEEPNEY_TERMINAL, MapLayerManager.classifyStopHub(stops[1]))
        assertEquals(HubCategory.TRICYCLE_HUB, MapLayerManager.classifyStopHub(stops[2]))

        val hubs = MapLayerManager.collectVerifiedHubs(stops, extraTerminals)
        assertEquals(4, hubs.size)
        assertEquals(2, hubs.count { it.second == HubCategory.SEAPORT })
        assertEquals(1, hubs.count { it.second == HubCategory.JEEPNEY_TERMINAL })
        assertEquals(1, hubs.count { it.second == HubCategory.TRICYCLE_HUB })
    }

    @Test
    fun activeJourneyProgressIsNullWithoutLiveGpsAndAccurateWithGps() {
        val plan = TripPlan(
            fromName = "Boac",
            toName = "Mogpog",
            legs = emptyList(),
            totalMinutes = 15.0,
            totalDistanceKm = 6.0,
            transfers = 0,
            geometry = listOf(
                listOf(121.8417, 13.4466),
                listOf(121.8500, 13.4600),
                listOf(121.8606, 13.4748)
            )
        )

        assertNull(MapLayerManager.computeActiveJourneyProgress(plan, liveLat = null, liveLng = null, hasLiveGps = false))
        assertNull(MapLayerManager.computeActiveJourneyProgress(plan.copy(geometry = emptyList()), liveLat = 13.4600, liveLng = 121.8500, hasLiveGps = true))

        val mid = MapLayerManager.computeActiveJourneyProgress(plan, liveLat = 13.4600, liveLng = 121.8500, hasLiveGps = true)
        assertNotNull(mid)
        assertEquals(50, mid!!.percentComplete)
        assertTrue(mid.isReliableGpsFix)
        assertTrue(mid.distanceRemainingKm in 2.5..3.5)
    }

    @Test
    fun baselineMunicipalitiesCoverAllSixMarinduqueTownsWithoutFakePolygons() {
        val baseline = MapLayerManager.baselineMunicipalities()
        assertEquals(6, baseline.size)
        assertEquals(218, baseline.sumOf { it.barangayCount })
        assertTrue(baseline.none { it.isVerifiedPolygonLoaded })
        assertTrue(baseline.all { it.rings.isEmpty() })
    }
}
