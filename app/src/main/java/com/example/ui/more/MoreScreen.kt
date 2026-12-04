package com.example.ui.more

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.DownloadForOffline
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.Policy
import androidx.compose.material.icons.filled.ReportProblem
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.CommuterConnectionState
import com.example.data.RegionDownloadStatus
import com.example.data.UserPreferences
import com.example.ui.MoryonUiState
import com.example.ui.auth.GoogleGEmblem
import com.example.ui.components.MoryonCard
import com.example.ui.theme.LocalMoryonColors

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MoreScreen(
    uiState: MoryonUiState,
    onUpdatePreferences: ((UserPreferences) -> UserPreferences) -> Unit,
    onSignOut: () -> Unit,
    onOpenLiveDashboard: () -> Unit = {},
    onOpenOfflineMaps: () -> Unit = {},
    onOpenDriverPortal: () -> Unit,
    onOpenFareGuide: () -> Unit,
    onOpenReportRide: () -> Unit,
    onOpenReportIssue: () -> Unit,
    onOpenSani: () -> Unit,
    onOpenInfo: (String) -> Unit
) {
    val extra = LocalMoryonColors.current
    val prefs = uiState.userState.preferences
    val profile = uiState.userState.profile

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Text("More", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(12.dp))

                // Upgraded Google Account & Cloud Sync Card
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                    border = BorderStroke(1.dp, extra.line),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Box(contentAlignment = Alignment.BottomEnd) {
                                Surface(
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(50.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Text(
                                            text = profile.name.take(1).uppercase(),
                                            style = MaterialTheme.typography.titleLarge,
                                            color = MaterialTheme.colorScheme.onPrimary
                                        )
                                    }
                                }
                                Surface(
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, extra.line),
                                    modifier = Modifier.size(20.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        GoogleGEmblem(size = 12.dp)
                                    }
                                }
                            }

                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = profile.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = profile.email.ifBlank { "Google commuter account" },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Spacer(Modifier.height(4.dp))
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = extra.leafSoft,
                                    border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.35f))
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.CloudDone,
                                            contentDescription = null,
                                            tint = extra.leaf,
                                            modifier = Modifier.size(13.dp)
                                        )
                                        Text(
                                            text = if (uiState.isCloudSynced) "Google Cloud Synced" else "Syncing with Google...",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = extra.leaf
                                        )
                                    }
                                }
                            }
                        }

                        OutlinedButton(
                            onClick = onSignOut,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, extra.line),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("sign_out_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.Logout,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("Sign out of Google account", style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "prefs_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("Preferences", style = MaterialTheme.typography.titleMedium)

                        PrefPillGroup(
                            label = "THEME",
                            options = listOf("system" to "System", "light" to "Light", "dark" to "Dark"),
                            selected = prefs.themeMode,
                            onSelect = { mode -> onUpdatePreferences { it.copy(themeMode = mode) } }
                        )

                        PrefPillGroup(
                            label = "LANGUAGE",
                            options = listOf("en" to "English", "fil" to "Filipino"),
                            selected = prefs.language,
                            onSelect = { lang -> onUpdatePreferences { it.copy(language = lang) } }
                        )

                        PrefPillGroup(
                            label = "FARE TYPE",
                            options = listOf("regular" to "Regular", "discounted" to "Student / Senior / PWD"),
                            selected = prefs.fareType,
                            onSelect = { ft -> onUpdatePreferences { it.copy(fareType = ft) } }
                        )

                        HorizontalDivider(color = extra.line)

                        Text(
                            text = "COMFORT & READING",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        PrefPillGroup(
                            label = "TEXT SIZE",
                            options = listOf("normal" to "Normal", "large" to "Large", "xlarge" to "Extra large"),
                            selected = prefs.textSize,
                            onSelect = { ts -> onUpdatePreferences { it.copy(textSize = ts) } }
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("High contrast", style = MaterialTheme.typography.bodyMedium)
                            Switch(
                                checked = prefs.highContrast,
                                onCheckedChange = { checked -> onUpdatePreferences { it.copy(highContrast = checked) } },
                                modifier = Modifier.testTag("high_contrast_switch")
                            )
                        }

                        HorizontalDivider(color = extra.line)

                        Text(
                            text = "COMMUTER NAVIGATION & GPS",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        PrefPillGroup(
                            label = "PREFERRED MODE",
                            options = listOf(
                                "all" to "All",
                                "jeepney" to "Jeepney",
                                "tricycle" to "Tricycle",
                                "ferry" to "Ferry"
                            ),
                            selected = prefs.preferredMode,
                            onSelect = { mode -> onUpdatePreferences { it.copy(preferredMode = mode) } }
                        )

                        PrefPillGroup(
                            label = "ROUTE PRIORITY",
                            options = listOf(
                                "fastest" to "Fastest",
                                "cheapest" to "Lowest Fare",
                                "fewer_transfers" to "Direct",
                                "least_walking" to "Less Walk"
                            ),
                            selected = prefs.routePreference,
                            onSelect = { rp -> onUpdatePreferences { it.copy(routePreference = rp) } }
                        )

                        PrefPillGroup(
                            label = "MAX WALKING DISTANCE",
                            options = listOf(
                                "0.8" to "0.8 km",
                                "1.5" to "1.5 km",
                                "2.8" to "2.8 km"
                            ),
                            selected = when {
                                prefs.maxWalkKm <= 1.0 -> "0.8"
                                prefs.maxWalkKm <= 2.0 -> "1.5"
                                else -> "2.8"
                            },
                            onSelect = { kmStr ->
                                val km = kmStr.toDoubleOrNull() ?: 1.5
                                onUpdatePreferences { it.copy(maxWalkKm = km) }
                            }
                        )

                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "FAVORITE MUNICIPALITIES",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            val allMunis = listOf("Boac", "Mogpog", "Gasan", "Buenavista", "Santa Cruz", "Torrijos")
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                allMunis.forEach { muni ->
                                    val selectedMuni = muni in prefs.favoriteMunicipalities
                                    Surface(
                                        onClick = {
                                            onUpdatePreferences { current ->
                                                val next = if (muni in current.favoriteMunicipalities) {
                                                    current.favoriteMunicipalities - muni
                                                } else {
                                                    (current.favoriteMunicipalities + muni).distinct()
                                                }
                                                current.copy(favoriteMunicipalities = next)
                                            }
                                        },
                                        shape = RoundedCornerShape(999.dp),
                                        color = if (selectedMuni) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                                        border = BorderStroke(
                                            1.dp,
                                            if (selectedMuni) MaterialTheme.colorScheme.primary else extra.line
                                        ),
                                        modifier = Modifier.testTag("pref_muni_${muni.lowercase().replace(" ", "_")}")
                                    ) {
                                        Text(
                                            text = muni,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = if (selectedMuni) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp)
                                        )
                                    }
                                }
                            }
                        }

                        PrefPillGroup(
                            label = "GPS BATTERY PROFILE",
                            options = listOf(
                                "high_accuracy" to "High",
                                "balanced" to "Balanced",
                                "battery_saver" to "Saver"
                            ),
                            selected = prefs.gpsBatteryProfile,
                            onSelect = { prof -> onUpdatePreferences { it.copy(gpsBatteryProfile = prof) } }
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Record recent destinations", style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    "Planned trips only — never passive GPS",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Switch(
                                checked = prefs.recordRecentDestinations,
                                onCheckedChange = { checked ->
                                    onUpdatePreferences { it.copy(recordRecentDestinations = checked) }
                                },
                                modifier = Modifier.testTag("record_recents_switch")
                            )
                        }
                    }
                }
            }

            item(key = "driver_portal_card") {
                val driver = uiState.driverProfile
                Surface(
                    onClick = onOpenDriverPortal,
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("more_driver_portal")
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = if (driver != null) extra.leafSoft else MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                            modifier = Modifier.size(44.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.Badge,
                                    contentDescription = null,
                                    tint = if (driver != null) extra.leaf else MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(22.dp)
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = "Driver Portal",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                if (driver != null) {
                                    VehicleModeBadge(vehicleType = driver.vehicleType)
                                }
                            }
                            Text(
                                text = if (driver != null) {
                                    "Active #${driver.bodyNumber} · ${driver.municipality} · Publish & manage official fares"
                                } else {
                                    "Jeepney, Tricycle & Ferry operators — register to publish official fares"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            contentDescription = "Open Driver Portal",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            item(key = "live_dashboard_card") {
                val stats = uiState.dashboardStats
                Surface(
                    onClick = onOpenLiveDashboard,
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.5.dp, androidx.compose.ui.graphics.Color(0xFF0D9488).copy(alpha = 0.55f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("more_live_dashboard")
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = androidx.compose.ui.graphics.Color(0xFF0D9488).copy(alpha = 0.14f),
                            modifier = Modifier.size(44.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.Sensors,
                                    contentDescription = null,
                                    tint = androidx.compose.ui.graphics.Color(0xFF0D9488),
                                    modifier = Modifier.size(22.dp)
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Live Transport Dashboard",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "${stats.activeVehicles} live GPS units · ${stats.completedTripsCount} GPS trips · " +
                                    if (uiState.isTransportAdmin) "Admin Route & Terminal Manager" else "Live Fleet & Trip Monitor",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            contentDescription = "Open Live Transport Dashboard",
                            tint = androidx.compose.ui.graphics.Color(0xFF0D9488)
                        )
                    }
                }
            }

            item(key = "offline_maps_card") {
                val off = uiState.offlineMaps
                val downloadedCount = off.regions.count { it.status == RegionDownloadStatus.DOWNLOADED }
                val storageMb = off.totalStorageBytes / (1024.0 * 1024.0)
                val statusLabel = when (uiState.connectionState) {
                    CommuterConnectionState.ONLINE -> "Online"
                    CommuterConnectionState.OFFLINE -> "Offline"
                    CommuterConnectionState.RECONNECTING -> "Reconnecting"
                    CommuterConnectionState.SYNCHRONIZING -> "Syncing"
                }
                Surface(
                    onClick = onOpenOfflineMaps,
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.5.dp, extra.leaf.copy(alpha = 0.5f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("more_offline_maps")
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = extra.leafSoft,
                            modifier = Modifier.size(44.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = if (uiState.connectionState == CommuterConnectionState.OFFLINE) {
                                        Icons.Default.CloudOff
                                    } else {
                                        Icons.Default.DownloadForOffline
                                    },
                                    contentDescription = null,
                                    tint = extra.leaf,
                                    modifier = Modifier.size(22.dp)
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Offline Maps & Sync",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "$statusLabel · $downloadedCount/${off.regions.size} regions · %.1f MB cached".format(storageMb) +
                                    if (off.pendingSyncCount > 0) " · ${off.pendingSyncCount} pending" else "",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            contentDescription = "Open Offline Maps & Sync",
                            tint = extra.leaf
                        )
                    }
                }
            }

            item(key = "tools_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column {
                        MoreRowLink(
                            icon = Icons.Default.Payments,
                            title = "Fare guide",
                            subtitle = "Jeepney & Tricycle driver-published fares (read-only for commuters)",
                            onClick = onOpenFareGuide,
                            testTag = "more_fare_guide"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.SmartToy,
                            title = "SANI assistant",
                            subtitle = "Ask Jeepney & Tricycle directions and fares in English or Filipino",
                            onClick = onOpenSani,
                            testTag = "more_sani"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.ReportProblem,
                            title = "Report a ride",
                            subtitle = "Overcharging, harassment, or reckless Jeepney/Tricycle driving",
                            onClick = onOpenReportRide,
                            testTag = "more_report_ride"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.Map,
                            title = "Report a route issue",
                            subtitle = "Missing Jeepney route, wrong stop, or app issue",
                            onClick = onOpenReportIssue,
                            testTag = "more_report_issue"
                        )
                    }
                }
            }

            item(key = "info_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column {
                        MoreRowLink(
                            icon = Icons.Default.Info,
                            title = "About MoryonGo",
                            onClick = { onOpenInfo("about") },
                            testTag = "more_about"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.Forum,
                            title = "Community guidelines",
                            onClick = { onOpenInfo("guidelines") },
                            testTag = "more_guidelines"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.Policy,
                            title = "Privacy & Terms",
                            onClick = { onOpenInfo("privacy") },
                            testTag = "more_privacy"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.AutoMirrored.Filled.HelpOutline,
                            title = "Support & Contact",
                            onClick = { onOpenInfo("support") },
                            testTag = "more_support"
                        )
                    }
                }
            }

            item(key = "version_footer") {
                Text(
                    text = "MoryonGo Version 1.1.0 · Built for Marinduque commuters\nBarangay & road data © OpenStreetMap contributors",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 8.dp)
                )
            }
        }
    }
}

@Composable
private fun PrefPillGroup(
    label: String,
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit
) {
    val extra = LocalMoryonColors.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            options.forEach { (key, title) ->
                val isSelected = selected == key
                Surface(
                    onClick = { onSelect(key) },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("pref_${label.lowercase()}_$key"),
                    shape = RoundedCornerShape(999.dp),
                    color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                    border = BorderStroke(1.dp, if (isSelected) MaterialTheme.colorScheme.primary else extra.line)
                ) {
                    Box(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 9.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = title,
                            style = MaterialTheme.typography.labelMedium,
                            color = if (isSelected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MoreRowLink(
    icon: ImageVector,
    title: String,
    subtitle: String? = null,
    onClick: () -> Unit,
    testTag: String
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 13.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(21.dp)
        )
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (!subtitle.isNullOrBlank()) {
                Text(
                    subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
