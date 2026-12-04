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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.DirectionsWalk
import androidx.compose.material.icons.filled.Air
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Landscape
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Navigation
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.ReportProblem
import androidx.compose.material.icons.filled.SatelliteAlt
import androidx.compose.material.icons.filled.WaterDrop
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.TripPlan
import com.example.data.WeatherInfo
import com.example.domain.GeoMath
import com.example.domain.TripPlannerEngine
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.RouteCodePill
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors
import com.example.ui.theme.MorionCrimson
import com.example.ui.theme.MorionCrimsonBright
import kotlin.math.roundToInt

private data class MapLayerOption(
    val id: String,
    val title: String,
    val subtitle: String,
    val icon: ImageVector,
    val swatchStart: Color,
    val swatchEnd: Color
)

@Composable
fun MapLayerPickerSheetContent(
    currentStyle: String,
    isFil: Boolean,
    showAllStops: Boolean = true,
    showJeepneyRoutes: Boolean = true,
    onToggleStops: (Boolean) -> Unit = {},
    onToggleRoutes: (Boolean) -> Unit = {},
    onSelectStyle: (String) -> Unit
) {
    val extra = LocalMoryonColors.current
    val options = listOf(
        MapLayerOption(
            id = "osm",
            title = if (isFil) "Kalsada (Default)" else "Street Map",
            subtitle = if (isFil) "Mga kalsada at bayan" else "Roads, towns & 3D ready",
            icon = Icons.Default.Map,
            swatchStart = Color(0xFFF3EBD6),
            swatchEnd = Color(0xFFAAD3DF)
        ),
        MapLayerOption(
            id = "satellite",
            title = if (isFil) "Satellite" else "Satellite",
            subtitle = if (isFil) "Kuha mula sa himpapawid" else "Real Marinduque aerial view",
            icon = Icons.Default.SatelliteAlt,
            swatchStart = Color(0xFF1F4E3D),
            swatchEnd = Color(0xFF0E3249)
        ),
        MapLayerOption(
            id = "night",
            title = if (isFil) "Gabi" else "Night Mode",
            subtitle = if (isFil) "Madilim para sa gabi" else "Low-glare night commute",
            icon = Icons.Default.DarkMode,
            swatchStart = Color(0xFF1A1612),
            swatchEnd = Color(0xFF0D1721)
        ),
        MapLayerOption(
            id = "parchment",
            title = if (isFil) "Isla (Offline)" else "Island Map",
            subtitle = if (isFil) "Magaan at offline-ready" else "Lightweight offline vector",
            icon = Icons.Default.Landscape,
            swatchStart = Color(0xFFF4EBD8),
            swatchEnd = Color(0xFFD2E5E4)
        )
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 28.dp)
    ) {
        Text(
            text = if (isFil) "Uri ng Mapa" else "Map type & layers",
            style = MaterialTheme.typography.headlineSmall
        )
        Text(
            text = if (isFil) "Pumili ng view para sa buong isla ng Marinduque" else "Choose your preferred view of Marinduque",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.height(14.dp))

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            options.chunked(2).forEach { rowItems ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    rowItems.forEach { opt ->
                        val active = currentStyle == opt.id
                        Surface(
                            onClick = { onSelectStyle(opt.id) },
                            shape = RoundedCornerShape(16.dp),
                            color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                            border = BorderStroke(
                                width = if (active) 2.dp else 1.dp,
                                color = if (active) MaterialTheme.colorScheme.primary else extra.line
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("layer_option_${opt.id}")
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(54.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(Brush.linearGradient(listOf(opt.swatchStart, opt.swatchEnd))),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = opt.icon,
                                        contentDescription = opt.title,
                                        tint = if (opt.id == "night" || opt.id == "satellite") Color.White else Color(0xFF2B2118),
                                        modifier = Modifier.size(26.dp)
                                    )
                                }
                                Spacer(Modifier.height(8.dp))
                                Text(
                                    text = opt.title,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = opt.subtitle,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        HorizontalDivider(color = extra.line)
        Spacer(Modifier.height(12.dp))
        Text(
            text = if (isFil) "Mga Overlay sa Mapa" else "Map overlays",
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onSurface
        )
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Ipakita lahat ng sakayan" else "Show all stops",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = if (isFil) "Lahat ng terminal, port, at landmark" else "Terminals, ports & barangay stops",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Switch(
                checked = showAllStops,
                onCheckedChange = onToggleStops,
                modifier = Modifier.testTag("layer_toggle_stops")
            )
        }
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Ipakita ang mga ruta ng jeepney" else "Show jeepney routes",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = if (isFil) "Mga kulay na linya ng highway sa isla" else "Color-coded island highway routes",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Switch(
                checked = showJeepneyRoutes,
                onCheckedChange = onToggleRoutes,
                modifier = Modifier.testTag("layer_toggle_routes")
            )
        }
    }
}

@Composable
fun WeatherAdvisorySheetContent(
    weather: WeatherInfo,
    isFil: Boolean
) {
    val extra = LocalMoryonColors.current
    val cond = weather.condition ?: "Marinduque Weather"
    val isRainy = cond.contains("rain", ignoreCase = true) ||
        cond.contains("drizzle", ignoreCase = true) ||
        cond.contains("shower", ignoreCase = true) ||
        cond.contains("storm", ignoreCase = true)

    val advisoryTitle = if (isRainy) {
        if (isFil) "Paalala sa Maulang Biyahe" else "Rainy Commute Advisory"
    } else {
        if (isFil) "Maayos ang Biyahe sa Marinduque" else "Good Commuting Conditions"
    }
    val advisoryBody = if (isRainy) {
        if (isFil) "Magdala ng payong o kapote. Maaaring bumagal ang biyahe ng jeepney at tricycle sa highway ng Boac, Gasan, at Santa Cruz."
        else "Carry rain gear and allow extra boarding time. Coastal roads and jeepney terminals across Boac, Gasan, Mogpog, and Santa Cruz may be slippery."
    } else {
        if (isFil) "Maaliwalas ang panahon para sa biyahe ng jeepney at tricycle papuntang Balanacan Port at mga bayan ng Marinduque."
        else "Clear conditions for jeepney and tricycle travel along the Marinduque Circumferential Road and Balanacan Port."
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(54.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(
                        Brush.linearGradient(
                            if (isRainy) listOf(Color(0xFF1F4E79), Color(0xFF3A7CA5))
                            else listOf(MorionCrimsonBright, MorionCrimson)
                        )
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (isRainy) Icons.Default.WaterDrop else Icons.Default.WbSunny,
                    contentDescription = cond,
                    tint = Color.White,
                    modifier = Modifier.size(28.dp)
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Lagay ng Panahon · Marinduque" else "Marinduque Live Weather",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = if (weather.temperatureC != null) "${weather.temperatureC.roundToInt()}°C · $cond" else cond,
                    style = MaterialTheme.typography.headlineSmall
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            MoryonCard(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.WaterDrop, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                    Column {
                        Text(if (isFil) "Halumigmig" else "Humidity", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = weather.humidity?.let { "$it%" } ?: "—",
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                }
            }
            MoryonCard(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.Air, contentDescription = null, tint = extra.leaf, modifier = Modifier.size(18.dp))
                    Column {
                        Text(if (isFil) "Hangin" else "Wind", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = weather.windKmh?.let { "${it.roundToInt()} km/h" } ?: "—",
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(14.dp),
            color = if (isRainy) MaterialTheme.colorScheme.primaryContainer else extra.leafSoft,
            border = BorderStroke(
                1.dp,
                if (isRainy) MaterialTheme.colorScheme.primary.copy(alpha = 0.35f) else extra.leaf.copy(alpha = 0.35f)
            ),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(
                    text = advisoryTitle,
                    style = MaterialTheme.typography.titleSmall,
                    color = if (isRainy) MaterialTheme.colorScheme.primary else extra.leaf
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = advisoryBody,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }
    }
}

@Composable
fun ActiveJourneyNavigationCard(
    plan: TripPlan,
    stepIndex: Int,
    isFil: Boolean,
    onPrevStep: () -> Unit,
    onNextStep: () -> Unit,
    onArrive: () -> Unit,
    onStopTrip: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val safeIndex = stepIndex.coerceIn(0, (plan.legs.size - 1).coerceAtLeast(0))
    val leg = plan.legs.getOrNull(safeIndex)
    val isLastStep = safeIndex >= plan.legs.lastIndex
    val progress = if (plan.legs.isEmpty()) 1f else (safeIndex + 1f) / plan.legs.size.toFloat()

    MoryonCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("active_journey_hud")
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = extra.leafSoft,
                    border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.4f))
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(Icons.Default.Navigation, contentDescription = null, tint = extra.leaf, modifier = Modifier.size(14.dp))
                        Text(
                            text = if (isFil) "HAKBANG ${safeIndex + 1} SA ${plan.legs.size}" else "STEP ${safeIndex + 1} OF ${plan.legs.size}",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.ExtraBold,
                            color = extra.leaf
                        )
                    }
                }
                Spacer(Modifier.width(8.dp))
                Text(
                    text = "${GeoMath.formatMinutes(plan.totalMinutes)} · ${GeoMath.formatPlanFare(plan)}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = onStopTrip, modifier = Modifier.size(32.dp).testTag("stop_journey_button")) {
                    Icon(Icons.Default.Close, contentDescription = "End live trip")
                }
            }

            Spacer(Modifier.height(8.dp))
            LinearProgressIndicator(
                progress = { progress },
                color = MaterialTheme.colorScheme.primary,
                trackColor = extra.line,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(5.dp)
                    .clip(RoundedCornerShape(999.dp))
            )
            Spacer(Modifier.height(10.dp))

            if (leg != null) {
                val hasNextRide = plan.legs.drop(safeIndex + 1).any { it.type != "walk" }
                val nav = TripPlannerEngine.buildBilingualInstruction(
                    leg = leg,
                    legIndex = safeIndex,
                    totalLegs = plan.legs.size,
                    hasNextRide = hasNextRide
                )
                val categoryColor = if (nav.instructionType == "walk_road") {
                    MaterialTheme.colorScheme.onSurfaceVariant
                } else {
                    parseHexColor(leg.color ?: "#b3122c")
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(
                                if (leg.type == "walk") MaterialTheme.colorScheme.surfaceVariant
                                else parseHexColor(leg.color ?: "#b3122c")
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = if (leg.type == "walk") Icons.AutoMirrored.Filled.DirectionsWalk else Icons.Default.DirectionsBus,
                            contentDescription = null,
                            tint = if (leg.type == "walk") MaterialTheme.colorScheme.onSurfaceVariant else Color.White,
                            modifier = Modifier.size(21.dp)
                        )
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            if (leg.type != "walk") {
                                RouteCodePill(code = leg.routeCode ?: "PUJ", hexColor = leg.color ?: "#b3122c")
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = categoryColor.copy(alpha = 0.14f)
                            ) {
                                Text(
                                    text = if (isFil) nav.categoryBadgeFil else nav.categoryBadgeEn,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = categoryColor,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                )
                            }
                        }
                        Text(
                            text = if (isFil) nav.titleFil else nav.titleEn,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = if (isFil) nav.detailFil else nav.detailEn,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = if (isFil) {
                                "Visual step guidance (hindi voice turn-by-turn)"
                            } else {
                                "Visual step guidance (not spoken turn-by-turn voice nav)"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f)
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
            HorizontalDivider(color = extra.line)
            Spacer(Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onPrevStep,
                    enabled = safeIndex > 0,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.height(48.dp)
                ) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Previous step", modifier = Modifier.size(18.dp))
                }
                if (isLastStep) {
                    CrimsonGradientButton(
                        text = if (isFil) "Nakarating na ako!" else "I've Arrived",
                        onClick = onArrive,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("journey_arrived_button")
                    )
                } else {
                    CrimsonGradientButton(
                        text = if (isFil) "Susunod na hakbang" else "Next Step",
                        onClick = onNextStep,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("journey_next_step_button")
                    )
                }
            }
        }
    }
}

@Composable
fun TripArrivalDialog(
    plan: TripPlan,
    isFil: Boolean,
    onReportRide: () -> Unit,
    onDone: () -> Unit
) {
    val extra = LocalMoryonColors.current
    AlertDialog(
        onDismissRequest = onDone,
        icon = {
            Box(
                modifier = Modifier
                    .size(54.dp)
                    .clip(CircleShape)
                    .background(extra.leafSoft),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Default.CheckCircle,
                    contentDescription = "Arrived",
                    tint = extra.leaf,
                    modifier = Modifier.size(32.dp)
                )
            }
        },
        title = {
            Text(
                text = if (isFil) "Nakarating ka na!" else "You've arrived!",
                style = MaterialTheme.typography.headlineSmall
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "${plan.fromName} → ${plan.toName}",
                    style = MaterialTheme.typography.titleSmall
                )
                Text(
                    text = "${GeoMath.formatMinutes(plan.totalMinutes)} · %.1f km · %s".format(
                        plan.totalDistanceKm,
                        GeoMath.formatPlanFare(plan)
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(4.dp))
                Surface(
                    onClick = onReportRide,
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth().testTag("arrival_report_ride_button")
                ) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            Icons.Default.ReportProblem,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = if (isFil) "Mag-report ng overcharging o problema sa biyahe" else "Report overcharging or ride issue",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDone, modifier = Modifier.testTag("arrival_done_button")) {
                Text(if (isFil) "Tapos na" else "Done")
            }
        }
    )
}

@Composable
fun MapPinPickerOverlay(
    centerLat: Double,
    centerLng: Double,
    isFil: Boolean,
    pinTargetLabel: String? = null,
    onCancel: () -> Unit,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier
) {
    val isShortcutPin = pinTargetLabel != null && pinTargetLabel != "destination"
    val titleText = when {
        isShortcutPin && isFil -> "I-pin ang $pinTargetLabel sa mapa"
        isShortcutPin -> "Set $pinTargetLabel on map"
        isFil -> "Pumili ng lokasyon sa mapa"
        else -> "Choose destination on map"
    }
    val confirmText = when {
        isShortcutPin && isFil -> "I-save ang $pinTargetLabel"
        isShortcutPin -> "Save $pinTargetLabel"
        isFil -> "Kumpirmahin"
        else -> "Confirm Destination"
    }
    Box(modifier = modifier) {
        // Centered drop pin over map center
        Column(
            modifier = Modifier.align(Alignment.Center),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.primary,
                shadowElevation = 6.dp
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(Icons.Default.Flag, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                    Text(
                        text = if (isFil) "Igalaw ang mapa" else "Move map to pick",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                }
            }
            Icon(
                imageVector = Icons.Default.Place,
                contentDescription = "Pin location",
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(40.dp)
            )
            Spacer(Modifier.height(28.dp))
        }

        // Bottom confirm bar
        MoryonCard(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Column {
                    Text(
                        text = titleText,
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = "%.5f° N, %.5f° E · Marinduque".format(centerLat, centerLng),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = onCancel,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.height(48.dp)
                    ) {
                        Text(if (isFil) "Kansela" else "Cancel")
                    }
                    CrimsonGradientButton(
                        text = confirmText,
                        onClick = onConfirm,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("confirm_map_pin_button")
                    )
                }
            }
        }
    }
}
