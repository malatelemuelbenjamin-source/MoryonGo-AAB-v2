package com.example.ui.more

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.CloudSync
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.CommuterConnectionState
import com.example.data.RegionDownloadProgress
import com.example.data.RegionDownloadStatus
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.theme.LocalMoryonColors
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun OfflineMapsScreen(
    uiState: MoryonUiState,
    onBack: () -> Unit,
    onStartOrResumeRegion: (String) -> Unit,
    onPauseRegion: (String) -> Unit,
    onCancelRegion: (String) -> Unit,
    onDeleteRegion: (String) -> Unit,
    onSyncDirectoryNow: () -> Unit,
    onClearAllOfflineData: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val isFil = uiState.userState.preferences.language == "fil"
    val offline = uiState.offlineMaps
    var confirmClearDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
    ) {
        // Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack, modifier = Modifier.testTag("offline_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
            }
            Spacer(Modifier.width(4.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Offline Mapa at Direktoryo" else "Offline Maps & Sync",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = if (isFil) {
                        "I-download ang mga bayan ng Marinduque para sa biyaheng walang signal"
                    } else {
                        "Download Marinduque regions & commute directory for low-signal travel"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // 1. Connection & Sync Status Card
            item {
                val (statusIcon, statusTint) = when (uiState.connectionState) {
                    CommuterConnectionState.ONLINE -> Icons.Default.CloudDone to extra.leaf
                    CommuterConnectionState.OFFLINE -> Icons.Default.CloudOff to MaterialTheme.colorScheme.error
                    CommuterConnectionState.RECONNECTING,
                    CommuterConnectionState.SYNCHRONIZING -> Icons.Default.CloudSync to MaterialTheme.colorScheme.primary
                }
                val offlineAvailText = when {
                    offline.hasAnyDownloadedMap && offline.hasCachedDirectory ->
                        if (isFil) "Handa ang offline mapa at direktoryo" else "Offline data available"
                    offline.hasCachedDirectory ->
                        if (isFil) "Naka-save ang direktoryo · Kailangan i-download ang mapa" else "Directory cached · Map download recommended"
                    else ->
                        if (isFil) "Kailangan ng download para sa offline na mapa" else "Download required for offline map tiles"
                }

                MoryonCard(modifier = Modifier.fillMaxWidth().testTag("offline_status_card")) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(statusIcon, contentDescription = null, tint = statusTint, modifier = Modifier.size(24.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = if (isFil) uiState.connectionState.labelFil else uiState.connectionState.labelEn,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = statusTint
                                )
                                Text(
                                    text = offlineAvailText,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(Icons.Default.Storage, contentDescription = null, modifier = Modifier.size(14.dp))
                                    Text(
                                        text = formatBytes(offline.totalStorageBytes),
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        if (offline.pendingSyncCount > 0) {
                            Text(
                                text = if (isFil) {
                                    "${offline.pendingSyncCount} nakabinbing pagbabago ang isi-sync pagbalik ng koneksyon."
                                } else {
                                    "${offline.pendingSyncCount} pending personal update(s) queued to sync safely on reconnect."
                                },
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }

                        Text(
                            text = if (isFil) {
                                "Paalala: Gumagana offline ang naka-save na ruta, direktoryo, at na-download na mapa. Kailangan ng internet para sa live GPS vehicle beacons at real-time updates."
                            } else {
                                "Note: Saved routes, offline directory, and downloaded map tiles work offline. Live GPS vehicle beacons and real-time updates require connectivity."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // 2. Offline Commuter Directory Snapshot Card
            item {
                val snap = offline.directorySnapshot
                val syncedStr = if (snap.lastSyncedAtMs > 0L) {
                    SimpleDateFormat("MMM d, yyyy · h:mm a", Locale.US).format(Date(snap.lastSyncedAtMs))
                } else {
                    if (isFil) "Hindi pa naka-sync" else "Not synced yet"
                }

                MoryonCard(modifier = Modifier.fillMaxWidth().testTag("offline_directory_card")) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = if (isFil) "Offline Direktoryo ng Komyuter" else "Offline Commuter Directory",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = if (isFil) "Huling sync: $syncedStr" else "Last synced: $syncedStr",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = if (uiState.connectionState == CommuterConnectionState.OFFLINE) {
                                        MaterialTheme.colorScheme.error
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant
                                    }
                                )
                            }
                            OutlinedButton(
                                onClick = onSyncDirectoryNow,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.testTag("sync_offline_directory_button")
                            ) {
                                Icon(Icons.Default.Sync, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(if (isFil) "I-sync" else "Sync Now")
                            }
                        }

                        if (uiState.connectionState == CommuterConnectionState.OFFLINE) {
                            Text(
                                text = if (isFil) {
                                    "Offline mode — Ipinapakita ang huling naka-save na datos (hindi real-time)."
                                } else {
                                    "Offline mode — Displaying cached commuter directory snapshot (not live real-time data)."
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        }

                        HorizontalDivider(color = extra.line)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            DirectoryMetric(
                                value = "${uiState.routes.size}",
                                label = if (isFil) "Ruta" else "Routes"
                            )
                            DirectoryMetric(
                                value = "${uiState.transportTerminals.size}",
                                label = if (isFil) "Terminal" else "Terminals"
                            )
                            DirectoryMetric(
                                value = "${uiState.fareReports.size}",
                                label = if (isFil) "Pamasahe" else "Fares"
                            )
                            DirectoryMetric(
                                value = "${snap.barangayCount}",
                                label = "Barangays"
                            )
                        }
                    }
                }
            }

            // 3. Offline Map Regions Header
            item {
                Text(
                    text = if (isFil) "MGA REHIYON NG MARINDUQUE" else "MARINDUQUE OFFLINE MAP REGIONS",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp)
                )
            }

            // 4. Downloadable Region Cards
            items(offline.regions, key = { it.region.id }) { item ->
                OfflineRegionCard(
                    progress = item,
                    isFil = isFil,
                    onStartOrResume = { onStartOrResumeRegion(item.region.id) },
                    onPause = { onPauseRegion(item.region.id) },
                    onCancel = { onCancelRegion(item.region.id) },
                    onDelete = { onDeleteRegion(item.region.id) }
                )
            }

            // 5. Tile Licensing Notice & Privacy Clear Cache Control
            item {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = if (isFil) "Patakaran sa Offline Map Tiles" else "Offline Map Tile Compliance & Privacy",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = offline.tileProviderNotice,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = if (isFil) {
                                "Walang pribadong admin audit logs o datos ng ibang user ang sine-save sa offline cache."
                            } else {
                                "Security note: Admin audit logs and other users' private records are never stored in offline caches."
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = extra.leaf
                        )
                        Spacer(Modifier.height(2.dp))
                        OutlinedButton(
                            onClick = { confirmClearDialog = true },
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.5f)),
                            modifier = Modifier.fillMaxWidth().testTag("clear_all_offline_data_button")
                        ) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(if (isFil) "Burahin ang Offline Mapa at Local History" else "Clear Offline Maps & Local Personal Data")
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    if (confirmClearDialog) {
        AlertDialog(
            onDismissRequest = { confirmClearDialog = false },
            title = { Text(if (isFil) "Burahin ang Offline Data?" else "Clear Offline & Local Data?") },
            text = {
                Text(
                    if (isFil) {
                        "Buburahin nito ang lahat ng na-download na offline map tiles, naka-cache na direktoryo, at kamakailang destinasyon sa device na ito."
                    } else {
                        "This removes all downloaded offline map tiles, cached directory files, and recent destination history from this device."
                    }
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmClearDialog = false
                        onClearAllOfflineData()
                    }
                ) {
                    Text(if (isFil) "Burahin" else "Clear All", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmClearDialog = false }) {
                    Text(if (isFil) "Kanselahin" else "Cancel")
                }
            }
        )
    }
}

@Composable
private fun DirectoryMetric(value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun OfflineRegionCard(
    progress: RegionDownloadProgress,
    isFil: Boolean,
    onStartOrResume: () -> Unit,
    onPause: () -> Unit,
    onCancel: () -> Unit,
    onDelete: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val region = progress.region
    val estMb = (progress.totalTiles * 18.0) / 1024.0

    MoryonCard(modifier = Modifier.fillMaxWidth().testTag("offline_region_${region.id}")) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Top
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (isFil) region.nameFil else region.nameEn,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = region.subtitleEn,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                val badgeText = when (progress.status) {
                    RegionDownloadStatus.DOWNLOADED -> if (isFil) "Naka-save" else "Downloaded"
                    RegionDownloadStatus.DOWNLOADING -> "${(progress.progressFraction * 100).toInt()}%"
                    RegionDownloadStatus.PAUSED -> if (isFil) "Naka-pause" else "Paused"
                    RegionDownloadStatus.ERROR -> if (isFil) "May error" else "Retry"
                    RegionDownloadStatus.NOT_DOWNLOADED -> "~%.1f MB".format(estMb)
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (progress.status == RegionDownloadStatus.DOWNLOADED) extra.leafSoft else MaterialTheme.colorScheme.surfaceVariant
                ) {
                    Text(
                        text = badgeText,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (progress.status == RegionDownloadStatus.DOWNLOADED) extra.leaf else MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                    )
                }
            }

            if (progress.status == RegionDownloadStatus.DOWNLOADING || progress.status == RegionDownloadStatus.PAUSED) {
                LinearProgressIndicator(
                    progress = { progress.progressFraction },
                    modifier = Modifier.fillMaxWidth()
                )
                Text(
                    text = "${progress.downloadedTiles} / ${progress.totalTiles} tiles · ${formatBytes(progress.storageBytes)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else if (progress.status == RegionDownloadStatus.DOWNLOADED) {
                Text(
                    text = "${progress.downloadedTiles} tiles stored · ${formatBytes(progress.storageBytes)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = extra.leaf
                )
            }

            progress.errorMessage?.let { err ->
                Text(
                    text = err,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                when (progress.status) {
                    RegionDownloadStatus.NOT_DOWNLOADED, RegionDownloadStatus.ERROR -> {
                        CrimsonGradientButton(
                            text = if (isFil) "I-download" else "Download Region",
                            onClick = onStartOrResume,
                            modifier = Modifier.weight(1f).testTag("download_region_${region.id}")
                        )
                    }
                    RegionDownloadStatus.DOWNLOADING -> {
                        OutlinedButton(
                            onClick = onPause,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).height(44.dp).testTag("pause_region_${region.id}")
                        ) {
                            Icon(Icons.Default.Pause, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isFil) "I-pause" else "Pause")
                        }
                        OutlinedButton(
                            onClick = onCancel,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.height(44.dp).testTag("cancel_region_${region.id}")
                        ) {
                            Text(if (isFil) "Kanselahin" else "Cancel")
                        }
                    }
                    RegionDownloadStatus.PAUSED -> {
                        CrimsonGradientButton(
                            text = if (isFil) "Ituloy" else "Resume",
                            onClick = onStartOrResume,
                            modifier = Modifier.weight(1f).testTag("resume_region_${region.id}")
                        )
                        OutlinedButton(
                            onClick = onDelete,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.height(44.dp).testTag("delete_region_${region.id}")
                        ) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = "Delete region", modifier = Modifier.size(18.dp))
                        }
                    }
                    RegionDownloadStatus.DOWNLOADED -> {
                        OutlinedButton(
                            onClick = onStartOrResume,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).height(44.dp).testTag("refresh_region_${region.id}")
                        ) {
                            Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isFil) "I-update" else "Refresh")
                        }
                        OutlinedButton(
                            onClick = onDelete,
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                            modifier = Modifier.height(44.dp).testTag("delete_region_${region.id}")
                        ) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = "Delete region", modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }
    }
}

private fun formatBytes(bytes: Long): String = when {
    bytes >= 1_048_576L -> "%.1f MB".format(bytes / 1_048_576.0)
    bytes >= 1024L -> "${bytes / 1024L} KB"
    else -> "$bytes B"
}
