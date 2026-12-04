package com.example.ui.map

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.GpsFixed
import androidx.compose.material.icons.filled.LocationOff
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PrivacyTip
import androidx.compose.material.icons.filled.Restore
import androidx.compose.material.icons.filled.ShareLocation
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.TwoWheeler
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.ActiveJourneyProgress
import com.example.data.DriverProfile
import com.example.data.GpsTrackingStatus
import com.example.data.LiveFareRateConfig
import com.example.data.LiveMeterState
import com.example.data.LiveTrackingCheckpoint
import com.example.data.TrackingAudience
import com.example.data.TrackingPermission
import com.example.data.TransportMode
import com.example.domain.GeoMath
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.theme.LocalMoryonColors
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

private val MeterTeal = Color(0xFF0D9488)
private val MeterAmber = Color(0xFFD97706)
private val MeterRed = Color(0xFFDC2626)
private val MeterBlue = Color(0xFF1D4ED8)

fun formatMeterDuration(totalSeconds: Long): String {
    val h = totalSeconds / 3600L
    val m = (totalSeconds % 3600L) / 60L
    val s = totalSeconds % 60L
    return if (h > 0) "%d:%02d:%02d".format(Locale.US, h, m, s) else "%02d:%02d".format(Locale.US, m, s)
}

fun formatClockTime(epochMs: Long): String {
    if (epochMs <= 0L) return "—"
    return SimpleDateFormat("h:mm:ss a", Locale.US).format(Date(epochMs))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveMeterSetupSheet(
    fareType: String,
    driverProfile: DriverProfile?,
    defaultMunicipality: String,
    initialDestinationName: String = "",
    savedPermission: TrackingPermission? = null,
    onStart: (LiveFareRateConfig) -> Unit,
    onDismiss: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var vehicleType by remember {
        mutableStateOf(
            driverProfile?.vehicleType?.takeIf { it in TransportMode.allowedKeys } ?: "jeepney"
        )
    }
    var baseFareText by remember(vehicleType) {
        mutableStateOf(
            when (vehicleType) {
                "tricycle" -> "20"
                "ferry" -> "150"
                else -> "13"
            }
        )
    }
    var baseKmText by remember(vehicleType) {
        mutableStateOf(
            when (vehicleType) {
                "tricycle" -> "2.0"
                "ferry" -> "10.0"
                else -> "4.0"
            }
        )
    }
    var perKmText by remember(vehicleType) {
        mutableStateOf(
            when (vehicleType) {
                "tricycle" -> "5.0"
                "ferry" -> "4.0"
                else -> "2.0"
            }
        )
    }
    var sharingEnabled by remember {
        mutableStateOf(savedPermission?.sharingEnabled ?: (driverProfile != null))
    }
    var allowedAudience by remember {
        mutableStateOf(
            savedPermission?.allowedAudience?.takeIf { it in TrackingAudience.allowedKeys }
                ?: if (driverProfile != null) TrackingAudience.COMMUNITY_LIVE.key else TrackingAudience.PRIVATE_ONLY.key
        )
    }
    var recordJourneyPath by remember {
        mutableStateOf(savedPermission?.recordJourneyPath ?: true)
    }
    var retentionDays by remember {
        mutableStateOf(savedPermission?.retentionDays ?: 30)
    }
    var destinationName by remember { mutableStateOf(initialDestinationName) }
    var bodyNumber by remember { mutableStateOf(driverProfile?.bodyNumber ?: "") }
    var routeName by remember { mutableStateOf(driverProfile?.routeOrToda ?: "") }
    var consentChecked by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.Speed, contentDescription = null, tint = MeterTeal)
                    Column {
                        Text(
                            text = "Start Live GPS Tracking & Fare Meter",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Real device GPS only · Android foreground notification active",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close setup")
                }
            }

            // Explicit Consent Disclosure Card
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            Icons.Default.PrivacyTip,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "Location Sharing & Privacy Disclosure",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Text(
                        text = "• Data collected: real device GPS coordinates, accuracy, and speed/heading only when your device reports them.\n" +
                            "• Visibility: strictly controlled by your Audience selection below. Private sessions are never visible to other users or monitors.\n" +
                            "• Controls: Pause, Stop Sharing, or End Journey anytime from the map HUD or Android notification.\n" +
                            "• History retention: saved to your private account for $retentionDays days; delete any record anytime.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }

            Text(
                text = "TRANSPORT MODE (JEEPNEY, TRICYCLE, OR FERRY)",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TransportMode.entries.forEach { mode ->
                    val icon = when (mode) {
                        TransportMode.JEEPNEY -> Icons.Default.DirectionsBus
                        TransportMode.TRICYCLE -> Icons.Default.TwoWheeler
                        TransportMode.FERRY -> Icons.Default.DirectionsBoat
                    }
                    FilterChip(
                        selected = vehicleType == mode.key,
                        onClick = { vehicleType = mode.key },
                        leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = { Text(mode.label) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                            selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimary
                        ),
                        modifier = Modifier.testTag("meter_mode_${mode.key}")
                    )
                }
            }

            OutlinedTextField(
                value = destinationName,
                onValueChange = { destinationName = it },
                label = { Text("Destination (optional — links to your journey)") },
                placeholder = { Text("e.g., Balanacan Port, Boac Public Market") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("meter_destination_input")
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = baseFareText,
                    onValueChange = { baseFareText = it },
                    label = { Text("Base ₱") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f).testTag("meter_base_fare")
                )
                OutlinedTextField(
                    value = baseKmText,
                    onValueChange = { baseKmText = it },
                    label = { Text("First km") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f).testTag("meter_base_km")
                )
                OutlinedTextField(
                    value = perKmText,
                    onValueChange = { perKmText = it },
                    label = { Text("+₱ / km") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f).testTag("meter_per_km")
                )
            }

            // Explicit Sharing & Audience Controls
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                border = BorderStroke(1.dp, extra.line),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Share My Live Location",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = if (sharingEnabled) {
                                    "Active sharing ON — stops immediately when you tap Stop Sharing or End Journey."
                                } else {
                                    "OFF — private GPS tracking & fare meter only (invisible to others)."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = sharingEnabled,
                            onCheckedChange = { checked ->
                                sharingEnabled = checked
                                allowedAudience = if (checked) {
                                    if (allowedAudience == TrackingAudience.PRIVATE_ONLY.key) {
                                        TrackingAudience.AUTHORIZED_MONITORS.key
                                    } else allowedAudience
                                } else {
                                    TrackingAudience.PRIVATE_ONLY.key
                                }
                            },
                            modifier = Modifier.testTag("meter_broadcast_switch")
                        )
                    }

                    if (sharingEnabled) {
                        Text(
                            text = "WHO CAN VIEW MY LIVE LOCATION?",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                TrackingAudience.AUTHORIZED_MONITORS,
                                TrackingAudience.COMMUNITY_LIVE
                            ).forEach { aud ->
                                FilterChip(
                                    selected = allowedAudience == aud.key,
                                    onClick = { allowedAudience = aud.key },
                                    label = { Text(aud.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                    modifier = Modifier.weight(1f).testTag("meter_audience_${aud.key}")
                                )
                            }
                        }
                        Text(
                            text = TrackingAudience.fromKey(allowedAudience).description,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = bodyNumber,
                                onValueChange = { bodyNumber = it },
                                label = { Text("Body / Vessel #") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = routeName,
                                onValueChange = { routeName = it },
                                label = { Text("Assigned route") },
                                singleLine = true,
                                modifier = Modifier.weight(1.3f)
                            )
                        }
                    }

                    HorizontalDivider(color = extra.line)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Record Journey Path (Private History)",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Save GPS trail to your private account (auto-expires after $retentionDays days).",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = recordJourneyPath,
                            onCheckedChange = { recordJourneyPath = it },
                            modifier = Modifier.testTag("meter_record_path_switch")
                        )
                    }
                }
            }

            // Explicit Consent Confirmation Checkbox
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Checkbox(
                    checked = consentChecked,
                    onCheckedChange = { consentChecked = it },
                    modifier = Modifier.testTag("meter_consent_checkbox")
                )
                Text(
                    text = if (sharingEnabled) {
                        "I consent to real-time GPS tracking and sharing my live location with ${TrackingAudience.fromKey(allowedAudience).label} during this active journey."
                    } else {
                        "I consent to foreground GPS tracking for my private journey & digital fare meter."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(0.4f).height(48.dp)
                ) {
                    Text("Cancel")
                }
                CrimsonGradientButton(
                    text = if (consentChecked) "Start Live Tracking" else "Agree & Start",
                    enabled = consentChecked,
                    onClick = {
                        val base = baseFareText.toDoubleOrNull()?.coerceIn(1.0, 5000.0) ?: 13.0
                        val baseKm = baseKmText.toDoubleOrNull()?.coerceIn(0.5, 100.0) ?: 4.0
                        val perKm = perKmText.toDoubleOrNull()?.coerceIn(0.0, 500.0) ?: 2.0
                        val finalAudience = if (sharingEnabled) allowedAudience else TrackingAudience.PRIVATE_ONLY.key
                        onStart(
                            LiveFareRateConfig(
                                vehicleType = vehicleType,
                                baseFarePhp = base,
                                baseDistanceKm = baseKm,
                                perKmPhp = perKm,
                                fareType = fareType,
                                broadcastBeacon = sharingEnabled && finalAudience == TrackingAudience.COMMUNITY_LIVE.key,
                                bodyNumber = bodyNumber.trim().ifBlank { "MRQ-LIVE" },
                                routeCode = "",
                                routeName = routeName.trim(),
                                municipality = defaultMunicipality,
                                sharingEnabled = sharingEnabled,
                                allowedAudience = finalAudience,
                                recordJourneyPath = recordJourneyPath,
                                retentionDays = retentionDays,
                                destinationName = destinationName.trim()
                            )
                        )
                    },
                    modifier = Modifier.weight(0.6f).testTag("start_live_meter_confirm")
                )
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
fun RestoreTrackingSessionBanner(
    checkpoint: LiveTrackingCheckpoint,
    onRestore: () -> Unit,
    onDiscard: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
        border = BorderStroke(1.5.dp, MeterAmber),
        shadowElevation = 4.dp,
        modifier = modifier
            .fillMaxWidth()
            .testTag("restore_tracking_banner")
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.Restore, contentDescription = null, tint = MeterAmber)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Interrupted Live GPS Session (${checkpoint.tripCode})",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "%.2f km · %s · Resume without duplicating session?".format(
                        Locale.US,
                        checkpoint.totalDistanceKm,
                        formatMeterDuration(checkpoint.elapsedSeconds)
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            TextButton(onClick = onDiscard, modifier = Modifier.testTag("discard_restored_session")) {
                Text("End")
            }
            Surface(
                onClick = onRestore,
                shape = RoundedCornerShape(10.dp),
                color = MeterTeal,
                modifier = Modifier.testTag("resume_restored_session")
            ) {
                Text(
                    text = "Resume",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                )
            }
        }
    }
}

@Composable
fun LiveMeterFloatingHud(
    meter: LiveMeterState,
    journeyProgress: ActiveJourneyProgress? = null,
    isFollowingUser: Boolean = true,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onToggleSharing: (Boolean) -> Unit = {},
    onCenterOnMe: () -> Unit = {},
    onStop: () -> Unit,
    modifier: Modifier = Modifier
) {
    val extra = LocalMoryonColors.current
    val statusColor = when (meter.status) {
        GpsTrackingStatus.ACTIVE -> MeterTeal
        GpsTrackingStatus.PAUSED, GpsTrackingStatus.WEAK_SIGNAL, GpsTrackingStatus.ACQUIRING -> MeterAmber
        else -> MeterRed
    }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.97f),
        border = BorderStroke(1.5.dp, statusColor.copy(alpha = 0.7f)),
        shadowElevation = 6.dp,
        modifier = modifier
            .fillMaxWidth()
            .testTag("live_meter_hud")
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp)
        ) {
            // Top Status Row: Mode + GPS Status + Network/Sharing Pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(statusColor)
                    )
                    Text(
                        text = "${TransportMode.fromKey(meter.config.vehicleType).label.uppercase()} · ${meter.status.label}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = statusColor,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    if (!meter.isNetworkOnline) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = MeterRed.copy(alpha = 0.14f)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Icon(Icons.Default.WifiOff, contentDescription = null, tint = MeterRed, modifier = Modifier.size(12.dp))
                                Text(
                                    text = if (meter.queuedUpdatesCount > 0) "Offline (${meter.queuedUpdatesCount}q)" else "Offline",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MeterRed,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (meter.sharingEnabled) MeterTeal.copy(alpha = 0.15f) else MaterialTheme.colorScheme.surfaceVariant
                    ) {
                        Text(
                            text = if (meter.sharingEnabled) {
                                "SHARING: ${TrackingAudience.fromKey(meter.allowedAudience).label.uppercase()}"
                            } else "PRIVATE GPS",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = if (meter.sharingEnabled) MeterTeal else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                        )
                    }
                }
            }

            // Primary Telemetry Row: Fare | Distance & Speed | Elapsed & Accuracy
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = GeoMath.formatPeso(meter.calculatedFarePhp),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = if (meter.config.fareType == "discounted") "20% Discounted est." else "Est. live fare",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "%.2f km".format(Locale.US, meter.totalDistanceKm),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    val speedHeadingText = buildString {
                        if (meter.hasSpeed) append("%.0f km/h".format(Locale.US, meter.speedKmh))
                        else append("Speed N/A")
                        if (meter.hasHeading) append(" · %d°".format(Locale.US, meter.heading.roundToInt()))
                    }
                    Text(
                        text = speedHeadingText,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        text = formatMeterDuration(meter.elapsedSeconds),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = when {
                            meter.hasAccuracy && meter.accuracyM > 0f -> "±${meter.accuracyM.roundToInt()}m GPS"
                            meter.currentLat != null -> "Accuracy N/A"
                            else -> "Waiting GPS"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Real Coordinates, Start Time, Last Update, Destination & Write-Throttle Guardrail
            val coordText = if (meter.currentLat != null && meter.currentLng != null) {
                "%.5f, %.5f".format(Locale.US, meter.currentLat, meter.currentLng)
            } else {
                "Awaiting GPS lock..."
            }
            Text(
                text = "Started ${formatClockTime(meter.startedAtMs)} · Updated ${formatClockTime(meter.lastFixTimestampMs)} · $coordText",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )

            if (meter.destinationName.isNotBlank() || journeyProgress != null) {
                val progressText = when {
                    journeyProgress != null && journeyProgress.isReliableGpsFix ->
                        "To ${meter.destinationName.ifBlank { "Destination" }} · ${journeyProgress.percentComplete}% (${"%.1f".format(Locale.US, journeyProgress.distanceRemainingKm)} km left)"
                    meter.destinationName.isNotBlank() ->
                        "Destination: ${meter.destinationName} · Route progress available when on verified corridor"
                    else -> ""
                }
                if (progressText.isNotBlank()) {
                    Text(
                        text = progressText,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MeterBlue,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = meter.statusMessage ?: "Live GPS active",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (meter.isMockFixDetected) MeterRed else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    text = "Syncs: ${meter.cloudWriteCount} (${meter.effectiveThrottleMs / 1000L}s${if (meter.isLowBattery) " · Eco" else ""})",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            HorizontalDivider(color = extra.line)

            // Secondary Controls Row: Share / Stop Sharing + Center on Me
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = { onToggleSharing(!meter.sharingEnabled) },
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(
                        1.dp,
                        if (meter.sharingEnabled) MeterAmber else MeterTeal
                    ),
                    modifier = Modifier
                        .weight(1.3f)
                        .height(42.dp)
                        .testTag("meter_toggle_sharing_button")
                ) {
                    Icon(
                        imageVector = if (meter.sharingEnabled) Icons.Default.LocationOff else Icons.Default.ShareLocation,
                        contentDescription = null,
                        tint = if (meter.sharingEnabled) MeterAmber else MeterTeal,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(5.dp))
                    Text(
                        text = if (meter.sharingEnabled) "Stop Sharing" else "Share My Location",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (meter.sharingEnabled) MeterAmber else MeterTeal,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                OutlinedButton(
                    onClick = onCenterOnMe,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(
                        1.dp,
                        if (!isFollowingUser) MaterialTheme.colorScheme.primary else extra.line
                    ),
                    modifier = Modifier
                        .weight(0.9f)
                        .height(42.dp)
                        .testTag("meter_center_on_me_button")
                ) {
                    Icon(
                        imageVector = Icons.Default.MyLocation,
                        contentDescription = null,
                        tint = if (!isFollowingUser) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = if (!isFollowingUser) "Follow Me" else "Centered",
                        style = MaterialTheme.typography.labelMedium,
                        maxLines = 1
                    )
                }
            }

            // Primary Controls Row: Pause/Resume + End Journey
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = if (meter.status == GpsTrackingStatus.PAUSED) onResume else onPause,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).height(44.dp).testTag("meter_pause_resume_button")
                ) {
                    Icon(
                        imageVector = if (meter.status == GpsTrackingStatus.PAUSED) Icons.Default.PlayArrow else Icons.Default.Pause,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(if (meter.status == GpsTrackingStatus.PAUSED) "Resume" else "Pause")
                }
                Surface(
                    onClick = onStop,
                    shape = RoundedCornerShape(12.dp),
                    color = MeterRed,
                    modifier = Modifier.weight(1f).height(44.dp).testTag("meter_stop_button")
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            imageVector = Icons.Default.Stop,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text("End Journey", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
fun CompletedMeterSummaryDialog(
    snapshot: LiveMeterState,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = { Icon(Icons.Default.GpsFixed, contentDescription = null, tint = MeterTeal) },
        title = { Text("Journey Ended (${snapshot.tripCode})") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "Mode: ${TransportMode.fromKey(snapshot.config.vehicleType).label} (${snapshot.config.municipality})",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold
                )
                if (snapshot.destinationName.isNotBlank()) {
                    Text(
                        text = "Route: ${snapshot.originName} → ${snapshot.destinationName}",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
                Text(
                    text = if (snapshot.isDistanceReliable) {
                        "Distance tracked: %.2f km (GPS verified)".format(Locale.US, snapshot.totalDistanceKm)
                    } else {
                        "Distance tracked: %.2f km (insufficient GPS points for full route distance)".format(Locale.US, snapshot.totalDistanceKm)
                    },
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    text = "Duration: ${formatMeterDuration(snapshot.elapsedSeconds)} · ${snapshot.trailPoints.size} GPS points",
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    text = "Calculated fare: ${GeoMath.formatPeso(snapshot.calculatedFarePhp)} (${snapshot.config.fareType})",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Live location sharing has stopped immediately. Saved to your private Journey History (retained ${snapshot.retentionDays} days, deletable anytime in More → Live Transport Dashboard).",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Done") }
        }
    )
}
