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
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.TwoWheeler
import androidx.compose.material3.AlertDialog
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
import androidx.compose.ui.unit.dp
import com.example.data.DriverProfile
import com.example.data.GpsTrackingStatus
import com.example.data.LiveFareRateConfig
import com.example.data.LiveMeterState
import com.example.data.TransportMode
import com.example.domain.GeoMath
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.theme.LocalMoryonColors
import kotlin.math.roundToInt

private val MeterTeal = Color(0xFF0D9488)
private val MeterAmber = Color(0xFFD97706)
private val MeterRed = Color(0xFFDC2626)

fun formatMeterDuration(totalSeconds: Long): String {
    val h = totalSeconds / 3600L
    val m = (totalSeconds % 3600L) / 60L
    val s = totalSeconds % 60L
    return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%02d:%02d".format(m, s)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveMeterSetupSheet(
    fareType: String,
    driverProfile: DriverProfile?,
    defaultMunicipality: String,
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
    var broadcastBeacon by remember { mutableStateOf(driverProfile != null) }
    var bodyNumber by remember { mutableStateOf(driverProfile?.bodyNumber ?: "") }
    var routeName by remember { mutableStateOf(driverProfile?.routeOrToda ?: "") }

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
                            text = "Live GPS Digital Fare Meter",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Real-time GPS distance tracker (foreground only)",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close setup")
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
                                text = "Share live GPS position on Dashboard",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Opt-in foreground beacon visible in MoryonGo Live Transport Monitor. Stops immediately when you tap Stop.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = broadcastBeacon,
                            onCheckedChange = { broadcastBeacon = it },
                            modifier = Modifier.testTag("meter_broadcast_switch")
                        )
                    }
                    if (broadcastBeacon) {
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
                }
            }

            Text(
                text = if (fareType == "discounted") {
                    "20% Student / Senior / PWD discount is active on your account and will be applied automatically."
                } else {
                    "Regular fare mode active. Switch to Discounted in More → Preferences anytime."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            CrimsonGradientButton(
                text = "Start Live GPS Meter",
                onClick = {
                    val base = baseFareText.toDoubleOrNull()?.coerceIn(1.0, 5000.0) ?: 13.0
                    val baseKm = baseKmText.toDoubleOrNull()?.coerceIn(0.5, 100.0) ?: 4.0
                    val perKm = perKmText.toDoubleOrNull()?.coerceIn(0.0, 500.0) ?: 2.0
                    onStart(
                        LiveFareRateConfig(
                            vehicleType = vehicleType,
                            baseFarePhp = base,
                            baseDistanceKm = baseKm,
                            perKmPhp = perKm,
                            fareType = fareType,
                            broadcastBeacon = broadcastBeacon,
                            bodyNumber = bodyNumber.trim().ifBlank { "MRQ-LIVE" },
                            routeCode = "",
                            routeName = routeName.trim(),
                            municipality = defaultMunicipality
                        )
                    )
                },
                modifier = Modifier.fillMaxWidth().testTag("start_live_meter_confirm")
            )
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
fun LiveMeterFloatingHud(
    meter: LiveMeterState,
    onPause: () -> Unit,
    onResume: () -> Unit,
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
        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
        border = BorderStroke(1.5.dp, statusColor.copy(alpha = 0.65f)),
        shadowElevation = 6.dp,
        modifier = modifier
            .fillMaxWidth()
            .testTag("live_meter_hud")
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(statusColor)
                    )
                    Text(
                        text = "${TransportMode.fromKey(meter.config.vehicleType).label.uppercase()} METER · ${meter.status.label}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = statusColor
                    )
                }
                Text(
                    text = if (meter.config.broadcastBeacon) "LIVE BEACON ON" else "LOCAL GPS",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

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
                        text = "%.2f km".format(meter.totalDistanceKm),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "%.0f km/h".format(meter.speedKmh),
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
                        text = if (meter.accuracyM > 0f) "±${meter.accuracyM.roundToInt()}m GPS" else "Waiting GPS",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (!meter.statusMessage.isNullOrBlank()) {
                Text(
                    text = meter.statusMessage,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            HorizontalDivider(color = extra.line)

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
                        Text("Stop & Save", color = Color.White, fontWeight = FontWeight.Bold)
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
        title = { Text("GPS Trip Recorded (${snapshot.tripCode})") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "Mode: ${TransportMode.fromKey(snapshot.config.vehicleType).label} (${snapshot.config.municipality})",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "Distance tracked: %.2f km".format(snapshot.totalDistanceKm),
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
                    text = "Saved to your trip history under More → Live Transport Dashboard.",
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
