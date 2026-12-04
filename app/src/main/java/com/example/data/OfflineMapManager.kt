package com.example.data

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.tan

@Serializable
data class OfflineMapRegion(
    val id: String,
    val nameEn: String,
    val nameFil: String,
    val subtitleEn: String,
    val minLat: Double,
    val maxLat: Double,
    val minLng: Double,
    val maxLng: Double,
    val minZoom: Int,
    val maxZoom: Int
)

enum class RegionDownloadStatus {
    NOT_DOWNLOADED,
    DOWNLOADING,
    PAUSED,
    DOWNLOADED,
    ERROR
}

data class RegionDownloadProgress(
    val region: OfflineMapRegion,
    val status: RegionDownloadStatus = RegionDownloadStatus.NOT_DOWNLOADED,
    val totalTiles: Int = 0,
    val downloadedTiles: Int = 0,
    val storageBytes: Long = 0L,
    val lastDownloadedAtMs: Long? = null,
    val errorMessage: String? = null
) {
    val progressFraction: Float
        get() = if (totalTiles > 0) (downloadedTiles.toFloat() / totalTiles.toFloat()).coerceIn(0f, 1f) else 0f
}

@Serializable
data class OfflineRegionMeta(
    val regionId: String,
    val downloadedAtMs: Long,
    val tileCount: Int,
    val bytes: Long
)

@Serializable
data class OfflineDirectorySnapshot(
    val lastSyncedAtMs: Long = 0L,
    val verifiedRoutes: List<TransportRouteRecord> = emptyList(),
    val verifiedTerminals: List<TransportTerminalRecord> = emptyList(),
    val driverFareReports: List<CommuterFareReport> = emptyList(),
    val seedRouteCount: Int = 0,
    val seedStopCount: Int = 0,
    val barangayCount: Int = 218
)

@Serializable
data class OfflineSyncAction(
    val dedupKey: String,
    val actionType: String, // "rename_trip" | "update_prefs" | "save_recent_dest" | "rename_route"
    val payloadJson: String,
    val queuedAtMs: Long
)

data class OfflineMapsUiState(
    val regions: List<RegionDownloadProgress> = emptyList(),
    val totalStorageBytes: Long = 0L,
    val directorySnapshot: OfflineDirectorySnapshot = OfflineDirectorySnapshot(),
    val pendingSyncCount: Int = 0,
    val tileProviderNotice: String = "Offline tiles use bounded Esri ArcGIS World_Street_Map caching (never public OSM tile scraping). Configure a self-hosted PMTiles/MBTiles or licensed commercial offline tile server URL for large-scale production rollouts."
) {
    val hasAnyDownloadedMap: Boolean
        get() = regions.any { it.status == RegionDownloadStatus.DOWNLOADED || it.downloadedTiles > 0 }
    val hasCachedDirectory: Boolean
        get() = directorySnapshot.lastSyncedAtMs > 0L
}

/**
 * Pure tile coordinate & region catalog utilities (unit-testable on JVM without Android framework).
 */
object OfflineTileMath {
    data class TileCoord(val z: Int, val x: Int, val y: Int)

    // Strictly Esri ArcGIS World_Street_Map / World_Imagery — NEVER tile.openstreetmap.org.
    // Can be pointed to a self-hosted PMTiles/MBTiles gateway or licensed commercial offline tile server.
    @Volatile
    var customOfflineTileUrlTemplate: String? = null

    val marinduqueRegions: List<OfflineMapRegion> = listOf(
        OfflineMapRegion(
            id = "marinduque_all",
            nameEn = "Full Marinduque Island",
            nameFil = "Buong Isla ng Marinduque",
            subtitleEn = "All 6 municipalities, circumferential highway & ports (Zoom 10–13)",
            minLat = 13.18,
            maxLat = 13.57,
            minLng = 121.79,
            maxLng = 122.14,
            minZoom = 10,
            maxZoom = 13
        ),
        OfflineMapRegion(
            id = "boac",
            nameEn = "Boac (Capital)",
            nameFil = "Boac (Kabisera)",
            subtitleEn = "Poblacion, Laylay, Santol, Market & jeepney hubs (Zoom 11–14)",
            minLat = 13.38,
            maxLat = 13.49,
            minLng = 121.80,
            maxLng = 121.92,
            minZoom = 11,
            maxZoom = 14
        ),
        OfflineMapRegion(
            id = "mogpog",
            nameEn = "Mogpog & Balanacan Port",
            nameFil = "Mogpog at Balanacan Port",
            subtitleEn = "Balanacan RoRo Ferry Port, Mogpog town & northern corridor (Zoom 11–14)",
            minLat = 13.45,
            maxLat = 13.56,
            minLng = 121.82,
            maxLng = 121.94,
            minZoom = 11,
            maxZoom = 14
        ),
        OfflineMapRegion(
            id = "santa_cruz",
            nameEn = "Santa Cruz & Buyabod Port",
            nameFil = "Santa Cruz at Buyabod Port",
            subtitleEn = "Santa Cruz town center, Buyabod Port & eastern barangays (Zoom 11–14)",
            minLat = 13.41,
            maxLat = 13.53,
            minLng = 121.96,
            maxLng = 122.10,
            minZoom = 11,
            maxZoom = 14
        ),
        OfflineMapRegion(
            id = "gasan",
            nameEn = "Gasan & Cawit Port",
            nameFil = "Gasan at Cawit Port",
            subtitleEn = "Gasan town, Cawit Port, Airport corridor & western coast (Zoom 11–14)",
            minLat = 13.28,
            maxLat = 13.39,
            minLng = 121.81,
            maxLng = 121.93,
            minZoom = 11,
            maxZoom = 14
        ),
        OfflineMapRegion(
            id = "buenavista",
            nameEn = "Buenavista",
            nameFil = "Buenavista",
            subtitleEn = "Buenavista town center, Malbog & southern coast (Zoom 11–14)",
            minLat = 13.20,
            maxLat = 13.30,
            minLng = 121.90,
            maxLng = 122.02,
            minZoom = 11,
            maxZoom = 14
        ),
        OfflineMapRegion(
            id = "torrijos",
            nameEn = "Torrijos",
            nameFil = "Torrijos",
            subtitleEn = "Torrijos Poblacion, Poctoy & southeast highway (Zoom 11–14)",
            minLat = 13.26,
            maxLat = 13.38,
            minLng = 122.01,
            maxLng = 122.13,
            minZoom = 11,
            maxZoom = 14
        )
    )

    fun latLngToTile(lat: Double, lng: Double, z: Int): Pair<Int, Int> {
        val n = (1 shl z).toDouble()
        val x = floor((lng + 180.0) / 360.0 * n).toInt().coerceIn(0, (1 shl z) - 1)
        val latRad = lat * PI / 180.0
        val y = floor((1.0 - ln(tan(latRad) + 1.0 / cos(latRad)) / PI) / 2.0 * n).toInt()
            .coerceIn(0, (1 shl z) - 1)
        return x to y
    }

    fun computeTileCoordsForRegion(region: OfflineMapRegion): List<TileCoord> {
        val coords = mutableListOf<TileCoord>()
        for (z in region.minZoom..region.maxZoom) {
            val (minX, minY) = latLngToTile(region.maxLat, region.minLng, z)
            val (maxX, maxY) = latLngToTile(region.minLat, region.maxLng, z)
            for (x in minX..maxX) {
                for (y in minY..maxY) {
                    coords += TileCoord(z, x, y)
                }
            }
        }
        return coords
    }

    fun tileUrlFor(style: String, z: Int, x: Int, y: Int): String {
        val custom = customOfflineTileUrlTemplate
        if (!custom.isNullOrBlank()) {
            return custom
                .replace("{z}", z.toString())
                .replace("{x}", x.toString())
                .replace("{y}", y.toString())
        }
        return when (style) {
            "satellite" -> "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/$z/$y/$x"
            else -> "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/$z/$y/$x"
        }
    }
}

/**
 * Pure deduplicating safe sync queue (unit-testable on JVM).
 */
object OfflineSyncQueueLogic {
    fun enqueue(
        existing: List<OfflineSyncAction>,
        action: OfflineSyncAction,
        maxSize: Int = 80
    ): List<OfflineSyncAction> {
        val filtered = existing.filterNot { it.dedupKey == action.dedupKey }
        return (filtered + action).takeLast(maxSize)
    }

    fun dequeueByKey(
        existing: List<OfflineSyncAction>,
        dedupKey: String
    ): List<OfflineSyncAction> = existing.filterNot { it.dedupKey == dedupKey }
}

/**
 * Global bridge so MarinduqueMapCanvas's OsmTileCache can read/write persistent offline tiles on disk
 * without requiring tight coupling to ViewModel.
 */
object OfflineTileDiskBridge {
    @Volatile
    private var tileRootDir: File? = null

    fun init(context: Context) {
        val dir = File(context.applicationContext.filesDir, "offline_tiles")
        if (!dir.exists()) dir.mkdirs()
        tileRootDir = dir
    }

    fun tileFile(style: String, z: Int, x: Int, y: Int): File? {
        val root = tileRootDir ?: return null
        val safeStyle = if (style == "satellite") "satellite" else "osm"
        return File(root, "$safeStyle/$z/$x/$y.tile")
    }

    fun readTileBytes(style: String, z: Int, x: Int, y: Int): ByteArray? {
        val file = tileFile(style, z, x, y) ?: return null
        return if (file.exists() && file.length() > 64L) {
            runCatching { file.readBytes() }.getOrNull()
        } else null
    }

    fun writeTileBytes(style: String, z: Int, x: Int, y: Int, bytes: ByteArray) {
        if (bytes.size < 64) return
        val file = tileFile(style, z, x, y) ?: return
        runCatching {
            file.parentFile?.mkdirs()
            file.writeBytes(bytes)
        }
    }

    fun computeTotalTileBytes(): Long {
        val root = tileRootDir ?: return 0L
        if (!root.exists()) return 0L
        return root.walkTopDown().filter { it.isFile }.sumOf { it.length() }
    }
}

/**
 * Phase 6 Offline Maps, Offline Commuter Directory & Safe Sync Queue Manager.
 */
class OfflineMapManager(
    context: Context,
    private val scope: CoroutineScope
) {
    private val appContext = context.applicationContext
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val metaFile = File(appContext.filesDir, "offline_regions_meta.json")
    private val directoryFile = File(appContext.filesDir, "offline_directory_cache.json")
    private val syncQueueFile = File(appContext.filesDir, "offline_sync_queue.json")

    private val activeJobs = mutableMapOf<String, Job>()
    private val pausedRegionIds = mutableSetOf<String>()

    private val _state = MutableStateFlow(OfflineMapsUiState())
    val state: StateFlow<OfflineMapsUiState> = _state.asStateFlow()

    init {
        OfflineTileDiskBridge.init(appContext)
        refreshInventory()
    }

    fun refreshInventory() {
        scope.launch(Dispatchers.IO) {
            val savedMeta = loadRegionMetaMap()
            val dirSnapshot = loadDirectorySnapshot()
            val syncQueue = loadSyncQueue()
            val regions = OfflineTileMath.marinduqueRegions.map { region ->
                val coords = OfflineTileMath.computeTileCoordsForRegion(region)
                var present = 0
                var bytes = 0L
                for (c in coords) {
                    val f = OfflineTileDiskBridge.tileFile("osm", c.z, c.x, c.y)
                    if (f != null && f.exists() && f.length() > 64L) {
                        present++
                        bytes += f.length()
                    }
                }
                val isRunning = activeJobs[region.id]?.isActive == true
                val isPaused = region.id in pausedRegionIds
                val status = when {
                    isRunning -> RegionDownloadStatus.DOWNLOADING
                    isPaused -> RegionDownloadStatus.PAUSED
                    present >= coords.size && coords.isNotEmpty() -> RegionDownloadStatus.DOWNLOADED
                    else -> RegionDownloadStatus.NOT_DOWNLOADED
                }
                RegionDownloadProgress(
                    region = region,
                    status = status,
                    totalTiles = coords.size,
                    downloadedTiles = present,
                    storageBytes = bytes,
                    lastDownloadedAtMs = savedMeta[region.id]?.downloadedAtMs
                )
            }
            val totalBytes = OfflineTileDiskBridge.computeTotalTileBytes() +
                (if (directoryFile.exists()) directoryFile.length() else 0L)
            _state.value = OfflineMapsUiState(
                regions = regions,
                totalStorageBytes = totalBytes,
                directorySnapshot = dirSnapshot,
                pendingSyncCount = syncQueue.size
            )
        }
    }

    fun startOrResumeDownload(regionId: String) {
        val region = OfflineTileMath.marinduqueRegions.firstOrNull { it.id == regionId } ?: return
        pausedRegionIds.remove(regionId)
        activeJobs[regionId]?.cancel()

        val coords = OfflineTileMath.computeTileCoordsForRegion(region)
        updateRegionProgress(regionId) {
            it.copy(status = RegionDownloadStatus.DOWNLOADING, totalTiles = coords.size, errorMessage = null)
        }

        val job = scope.launch(Dispatchers.IO) {
            var completed = 0
            var bytes = 0L
            var failures = 0
            try {
                for (c in coords) {
                    if (!isActive || regionId in pausedRegionIds) break
                    val existing = OfflineTileDiskBridge.tileFile("osm", c.z, c.x, c.y)
                    if (existing != null && existing.exists() && existing.length() > 64L) {
                        completed++
                        bytes += existing.length()
                    } else {
                        val fetched = fetchSingleTile("osm", c.z, c.x, c.y)
                        if (fetched != null) {
                            OfflineTileDiskBridge.writeTileBytes("osm", c.z, c.x, c.y, fetched)
                            completed++
                            bytes += fetched.size.toLong()
                        } else {
                            failures++
                        }
                        // Polite pacing to respect tile provider bandwidth limits
                        delay(55L)
                    }

                    if (completed % 4 == 0 || completed == coords.size) {
                        updateRegionProgress(regionId) {
                            it.copy(
                                status = RegionDownloadStatus.DOWNLOADING,
                                downloadedTiles = completed,
                                storageBytes = bytes
                            )
                        }
                    }
                }

                if (regionId in pausedRegionIds) {
                    updateRegionProgress(regionId) {
                        it.copy(
                            status = RegionDownloadStatus.PAUSED,
                            downloadedTiles = completed,
                            storageBytes = bytes
                        )
                    }
                } else if (completed >= coords.size || (completed > 0 && failures < coords.size / 4)) {
                    val now = System.currentTimeMillis()
                    saveRegionMeta(OfflineRegionMeta(regionId, now, completed, bytes))
                    updateRegionProgress(regionId) {
                        it.copy(
                            status = RegionDownloadStatus.DOWNLOADED,
                            downloadedTiles = completed,
                            storageBytes = bytes,
                            lastDownloadedAtMs = now,
                            errorMessage = null
                        )
                    }
                    refreshTotalStorage()
                } else {
                    updateRegionProgress(regionId) {
                        it.copy(
                            status = RegionDownloadStatus.ERROR,
                            downloadedTiles = completed,
                            storageBytes = bytes,
                            errorMessage = "Could not download map tiles. Check internet connection and try again."
                        )
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                updateRegionProgress(regionId) {
                    it.copy(
                        status = RegionDownloadStatus.ERROR,
                        downloadedTiles = completed,
                        storageBytes = bytes,
                        errorMessage = e.message ?: "Download interrupted."
                    )
                }
            } finally {
                activeJobs.remove(regionId)
            }
        }
        activeJobs[regionId] = job
    }

    fun pauseDownload(regionId: String) {
        pausedRegionIds.add(regionId)
        activeJobs[regionId]?.cancel()
        activeJobs.remove(regionId)
        updateRegionProgress(regionId) {
            it.copy(status = RegionDownloadStatus.PAUSED)
        }
    }

    fun cancelDownload(regionId: String) {
        pausedRegionIds.remove(regionId)
        activeJobs[regionId]?.cancel()
        activeJobs.remove(regionId)
        refreshInventory()
    }

    fun deleteRegion(regionId: String) {
        val region = OfflineTileMath.marinduqueRegions.firstOrNull { it.id == regionId } ?: return
        pausedRegionIds.remove(regionId)
        activeJobs[regionId]?.cancel()
        activeJobs.remove(regionId)
        scope.launch(Dispatchers.IO) {
            val coords = OfflineTileMath.computeTileCoordsForRegion(region)
            for (c in coords) {
                OfflineTileDiskBridge.tileFile("osm", c.z, c.x, c.y)?.delete()
            }
            val meta = loadRegionMetaMap().toMutableMap()
            meta.remove(regionId)
            writeRegionMetaMap(meta)
            refreshInventory()
        }
    }

    /**
     * Persists ONLY public commuter directory data (NEVER admin audit logs or private PII).
     */
    fun saveDirectorySnapshot(
        verifiedRoutes: List<TransportRouteRecord>,
        verifiedTerminals: List<TransportTerminalRecord>,
        driverFareReports: List<CommuterFareReport>,
        seedRouteCount: Int,
        seedStopCount: Int
    ) {
        scope.launch(Dispatchers.IO) {
            val snapshot = OfflineDirectorySnapshot(
                lastSyncedAtMs = System.currentTimeMillis(),
                verifiedRoutes = verifiedRoutes.filter { it.verificationStatus == "verified" },
                verifiedTerminals = verifiedTerminals.filter { it.verificationStatus == "verified" },
                driverFareReports = driverFareReports,
                seedRouteCount = seedRouteCount,
                seedStopCount = seedStopCount,
                barangayCount = 218
            )
            runCatching {
                directoryFile.writeText(json.encodeToString(snapshot))
            }
            _state.update { it.copy(directorySnapshot = snapshot) }
            refreshTotalStorage()
        }
    }

    suspend fun loadDirectorySnapshotAsync(): OfflineDirectorySnapshot = withContext(Dispatchers.IO) {
        loadDirectorySnapshot()
    }

    fun enqueueSyncAction(action: OfflineSyncAction) {
        scope.launch(Dispatchers.IO) {
            val next = OfflineSyncQueueLogic.enqueue(loadSyncQueue(), action)
            writeSyncQueue(next)
            _state.update { it.copy(pendingSyncCount = next.size) }
        }
    }

    suspend fun readPendingSyncActions(): List<OfflineSyncAction> = withContext(Dispatchers.IO) {
        loadSyncQueue()
    }

    suspend fun removeSyncAction(dedupKey: String) = withContext(Dispatchers.IO) {
        val next = OfflineSyncQueueLogic.dequeueByKey(loadSyncQueue(), dedupKey)
        writeSyncQueue(next)
        _state.update { it.copy(pendingSyncCount = next.size) }
    }

    fun clearAllOfflineData() {
        activeJobs.values.forEach { it.cancel() }
        activeJobs.clear()
        pausedRegionIds.clear()
        scope.launch(Dispatchers.IO) {
            File(appContext.filesDir, "offline_tiles").deleteRecursively()
            metaFile.delete()
            directoryFile.delete()
            syncQueueFile.delete()
            OfflineTileDiskBridge.init(appContext)
            refreshInventory()
        }
    }

    private fun updateRegionProgress(
        regionId: String,
        transform: (RegionDownloadProgress) -> RegionDownloadProgress
    ) {
        _state.update { cur ->
            cur.copy(
                regions = cur.regions.map { if (it.region.id == regionId) transform(it) else it }
            )
        }
    }

    private fun refreshTotalStorage() {
        val totalBytes = OfflineTileDiskBridge.computeTotalTileBytes() +
            (if (directoryFile.exists()) directoryFile.length() else 0L)
        _state.update { it.copy(totalStorageBytes = totalBytes) }
    }

    private fun fetchSingleTile(style: String, z: Int, x: Int, y: Int): ByteArray? {
        return runCatching {
            val url = URL(OfflineTileMath.tileUrlFor(style, z, x, y))
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6000
                readTimeout = 8000
                setRequestProperty("User-Agent", "MoryonGo-Android/1.0 (Marinduque Commuter Offline Cache)")
                setRequestProperty("Accept", "image/png,image/jpeg,image/*")
            }
            try {
                if (conn.responseCode in 200..299) {
                    conn.inputStream.use { it.readBytes() }.takeIf { it.size > 64 }
                } else null
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    private fun loadRegionMetaMap(): Map<String, OfflineRegionMeta> {
        if (!metaFile.exists()) return emptyMap()
        return runCatching {
            json.decodeFromString<List<OfflineRegionMeta>>(metaFile.readText()).associateBy { it.regionId }
        }.getOrDefault(emptyMap())
    }

    private fun saveRegionMeta(meta: OfflineRegionMeta) {
        val current = loadRegionMetaMap().toMutableMap()
        current[meta.regionId] = meta
        writeRegionMetaMap(current)
    }

    private fun writeRegionMetaMap(map: Map<String, OfflineRegionMeta>) {
        runCatching { metaFile.writeText(json.encodeToString(map.values.toList())) }
    }

    private fun loadDirectorySnapshot(): OfflineDirectorySnapshot {
        if (!directoryFile.exists()) return OfflineDirectorySnapshot()
        return runCatching {
            json.decodeFromString<OfflineDirectorySnapshot>(directoryFile.readText())
        }.getOrDefault(OfflineDirectorySnapshot())
    }

    private fun loadSyncQueue(): List<OfflineSyncAction> {
        if (!syncQueueFile.exists()) return emptyList()
        return runCatching {
            json.decodeFromString<List<OfflineSyncAction>>(syncQueueFile.readText())
        }.getOrDefault(emptyList())
    }

    private fun writeSyncQueue(list: List<OfflineSyncAction>) {
        runCatching { syncQueueFile.writeText(json.encodeToString(list)) }
    }
}
