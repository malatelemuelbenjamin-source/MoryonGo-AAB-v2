package com.example

import com.example.data.BuildingCategory
import com.example.data.EnvironmentFeatureType
import com.example.data.MapLayerGroup
import com.example.data.MapLayerId
import com.example.data.MapLayerManager
import com.example.data.MarinduquePlace
import com.example.data.MarinduquePlacesRepository
import com.example.data.NaturalFeatureGeometry
import com.example.data.OsmBuilding
import com.example.data.PlaceCategory
import com.example.data.PlaceVerificationStatus
import com.example.data.ResidentialPrivacyGuard
import com.example.data.SearchResultKind
import com.example.data.Stop
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MarinduquePlacesMappingTest {

    @Test
    fun coversAllSixMarinduqueMunicipalitiesAndTenCategoriesAnd26Layers() {
        assertEquals("Boac", MarinduquePlacesRepository.nearestMunicipality(13.4466, 121.8417))
        assertEquals("Mogpog", MarinduquePlacesRepository.nearestMunicipality(13.4748, 121.8606))
        assertEquals("Santa Cruz", MarinduquePlacesRepository.nearestMunicipality(13.4765, 122.0285))
        assertEquals("Torrijos", MarinduquePlacesRepository.nearestMunicipality(13.3220, 122.0835))
        assertEquals("Buenavista", MarinduquePlacesRepository.nearestMunicipality(13.2547, 121.9438))
        assertEquals("Gasan", MarinduquePlacesRepository.nearestMunicipality(13.3266, 121.8473))

        assertEquals(10, PlaceCategory.entries.size)
        assertEquals(6, PlaceVerificationStatus.entries.size)
        assertEquals(25, MapLayerId.entries.size)
        assertEquals(25, MapLayerId.entries.map { it.key }.toSet().size)
        assertEquals(3, MapLayerGroup.entries.size)

        val allEnabled = MapLayerId.entries.associateWith { true }
        val ordered = MapLayerManager.orderedEnabledLayers(allEnabled)
        assertEquals(ordered.map { it.zOrder }.sorted(), ordered.map { it.zOrder })
        assertEquals(MapLayerId.PARKS_NATURAL, ordered.first())
        assertEquals(MapLayerId.LIVE_SHARED_LOCATIONS, ordered.last())
    }

    private fun makeBuilding(
        id: String,
        name: String,
        hasOfficialName: Boolean,
        category: BuildingCategory,
        subType: String,
        lat: Double,
        lng: Double,
        tags: Map<String, String> = emptyMap()
    ) = OsmBuilding(
        id = id,
        name = name,
        hasOfficialName = hasOfficialName,
        category = category,
        subType = subType,
        polygon = listOf(lat to lng, lat + 0.0002 to lng, lat + 0.0002 to lng + 0.0002, lat to lng + 0.0002),
        centerLat = lat,
        centerLng = lng,
        heightMeters = 4.0f,
        levels = 1,
        areaSqM = 64.0,
        roofStyle = "flat",
        address = "Boac, Marinduque",
        tags = tags
    )

    @Test
    fun residentialPrivacyGuardStripsPersonalPiiAndBlocksHousesFromDirectory() {
        val rawHouse = makeBuilding(
            id = "way_101",
            name = "Dela Cruz Family Residence",
            hasOfficialName = true,
            category = BuildingCategory.HOUSE,
            subType = "house",
            lat = 13.4461,
            lng = 121.8411,
            tags = mapOf(
                "building" to "house",
                "name" to "Dela Cruz Family Residence",
                "owner" to "Juan Dela Cruz",
                "phone" to "09171234567",
                "contact:email" to "juan@example.com",
                "building:levels" to "1"
            )
        )

        val sanitized = ResidentialPrivacyGuard.sanitizeBuildingForDisplay(rawHouse)
        assertFalse(sanitized.hasOfficialName)
        assertFalse(sanitized.name.contains("Dela Cruz", ignoreCase = true))
        assertTrue(sanitized.name.startsWith("Residential Footprint"))
        assertFalse(sanitized.tags.containsKey("owner"))
        assertFalse(sanitized.tags.containsKey("phone"))
        assertFalse(sanitized.tags.containsKey("contact:email"))
        assertFalse(sanitized.tags.containsKey("name"))
        assertEquals("house", sanitized.tags["building"])

        // Private houses MUST NOT be allowed into the public Places Directory
        assertFalse(ResidentialPrivacyGuard.isAllowedInPublicPlacesDirectory(mapOf("building" to "house", "name" to "Private Home")))
        assertNull(MarinduquePlacesRepository.classifyOsmTags(mapOf("building" to "residential", "name" to "Santos House")))

        // Public & commercial establishments ARE allowed and classified properly
        assertTrue(ResidentialPrivacyGuard.isAllowedInPublicPlacesDirectory(mapOf("amenity" to "hospital", "name" to "Marinduque Provincial Hospital")))
        val classified = MarinduquePlacesRepository.classifyOsmTags(mapOf("amenity" to "hospital", "name" to "Marinduque Provincial Hospital"))
        assertEquals(PlaceCategory.HEALTH, classified?.first)
    }

    @Test
    fun deduplicationPrefersVerifiedPlacesOverImportedDuplicates() {
        val imported = MarinduquePlace(
            id = "osm_node_1",
            name = "Boac Public Market",
            categoryKey = PlaceCategory.SHOPPING_MARKETS.key,
            municipality = "Boac",
            lat = 13.4466,
            lng = 121.8417,
            verificationStatusKey = PlaceVerificationStatus.IMPORTED_UNVERIFIED.key,
            dataSource = "OpenStreetMap"
        )
        val verified = MarinduquePlace(
            id = "admin_1",
            name = "Boac Public Market",
            categoryKey = PlaceCategory.SHOPPING_MARKETS.key,
            municipality = "Boac",
            lat = 13.4467,
            lng = 121.8418,
            verificationStatusKey = PlaceVerificationStatus.VERIFIED.key,
            dataSource = "MoryonGo Admin Verified",
            lastVerifiedDate = "2026-12-04"
        )
        val distinct = MarinduquePlace(
            id = "osm_node_2",
            name = "Gasan Public Market",
            categoryKey = PlaceCategory.SHOPPING_MARKETS.key,
            municipality = "Gasan",
            lat = 13.3266,
            lng = 121.8473,
            verificationStatusKey = PlaceVerificationStatus.IMPORTED_UNVERIFIED.key
        )

        val deduped = MarinduquePlacesRepository.deduplicatePlaces(listOf(imported, verified, distinct))
        assertEquals(2, deduped.size)
        val boacMarket = deduped.first { it.municipality == "Boac" }
        assertEquals(PlaceVerificationStatus.VERIFIED, boacMarket.verificationStatus)
        assertEquals("admin_1", boacMarket.id)
    }

    @Test
    fun placeAndBuildingClusteringAggregateAtLowZoomAndExpandAtHighZoom() {
        val places = listOf(
            MarinduquePlace("p1", "Boac Cafe", PlaceCategory.FOOD_DINING.key, municipality = "Boac", lat = 13.4466, lng = 121.8417),
            MarinduquePlace("p2", "Boac Bakery", PlaceCategory.FOOD_DINING.key, municipality = "Boac", lat = 13.4469, lng = 121.8420),
            MarinduquePlace("p3", "Torrijos Eatery", PlaceCategory.FOOD_DINING.key, municipality = "Torrijos", lat = 13.3220, lng = 122.0835)
        )

        val lowZoom = MarinduquePlacesRepository.clusterPlaces(places, zoomLevel = 10.5f, selectedPlaceId = null)
        assertTrue(lowZoom.any { it.isCluster && it.count == 2 })
        assertEquals(3, lowZoom.sumOf { it.count })

        val highZoom = MarinduquePlacesRepository.clusterPlaces(places, zoomLevel = 14.8f, selectedPlaceId = null)
        assertTrue(highZoom.none { it.isCluster })
        assertEquals(3, highZoom.size)

        val buildings = listOf(
            makeBuilding("b1", "Shop A", true, BuildingCategory.BUSINESS, "shop", 13.4466, 121.8417),
            makeBuilding("b2", "Shop B", true, BuildingCategory.BUSINESS, "shop", 13.4467, 121.8418)
        )
        val bClustersLow = MarinduquePlacesRepository.clusterBuildings(buildings, zoomLevel = 12.5f, isCommercial = true)
        assertEquals(1, bClustersLow.size)
        assertEquals(2, bClustersLow.first().count)

        val bClustersHigh = MarinduquePlacesRepository.clusterBuildings(buildings, zoomLevel = 15.0f, isCommercial = true)
        assertTrue(bClustersHigh.isEmpty())
    }

    @Test
    fun unifiedSearchSupportsPartialAndSpellingVariationsAndExcludesPrivateHouses() {
        val stops = listOf(
            Stop(id = "balanacan", name = "Balanacan Port", lat = 13.5322, lng = 121.8568, barangay = "Balanacan", kind = "port")
        )
        val places = listOf(
            MarinduquePlace(
                id = "hosp_1",
                name = "Marinduque Provincial Hospital",
                categoryKey = PlaceCategory.HEALTH.key,
                subCategory = "Hospital",
                municipality = "Boac",
                barangay = "Santol",
                lat = 13.4450,
                lng = 121.8440,
                verificationStatusKey = PlaceVerificationStatus.VERIFIED.key
            )
        )
        val buildings = listOf(
            makeBuilding("h1", "Reyes Private House", true, BuildingCategory.HOUSE, "house", 13.446, 121.841),
            makeBuilding("c1", "Boac Municipal Hall", true, BuildingCategory.CIVIC, "townhall", 13.447, 121.842)
        )
        val features = listOf(
            NaturalFeatureGeometry("r1", "Boac River", EnvironmentFeatureType.RIVER_WATERWAY, "river", listOf(13.44 to 121.84, 13.45 to 121.83))
        )

        // Spelling variation: "Balancan" -> "Balanacan Port"
        val balanacanRes = MarinduquePlacesRepository.searchAll("Balancan", places, stops, buildings, features)
        assertTrue(balanacanRes.any { it.title.contains("Balanacan", ignoreCase = true) })

        // Abbreviation: "Sta Cruz" -> "Santa Cruz, Marinduque"
        val staCruzRes = MarinduquePlacesRepository.searchAll("Sta Cruz", places, stops, buildings, features)
        assertTrue(staCruzRes.any { it.kind == SearchResultKind.MUNICIPALITY && it.title.contains("Santa Cruz", ignoreCase = true) })

        // Category keyword search: "hospital" -> Marinduque Provincial Hospital
        val hospRes = MarinduquePlacesRepository.searchAll("hospital", places, stops, buildings, features)
        assertTrue(hospRes.any { it.kind == SearchResultKind.PLACE && it.title == "Marinduque Provincial Hospital" })

        // Strict privacy: private house MUST NEVER appear in search results
        val privateRes = MarinduquePlacesRepository.searchAll("Reyes Private House", places, stops, buildings, features)
        assertTrue(privateRes.none { it.title.contains("Reyes", ignoreCase = true) })

        // Geographic feature search: "Boac River"
        val riverRes = MarinduquePlacesRepository.searchAll("Boac River", places, stops, buildings, features)
        assertTrue(riverRes.any { it.kind == SearchResultKind.GEO_FEATURE && it.title == "Boac River" })

        // Clear no-results state for unknown gibberish
        val none = MarinduquePlacesRepository.searchAll("zxqvw12345nonexistent", places, stops, buildings, features)
        assertTrue(none.isEmpty())
    }
}
