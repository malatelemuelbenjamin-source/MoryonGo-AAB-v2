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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.automirrored.filled.CompareArrows
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.GeoPoint
import com.example.data.MultiStopJourneyPlan
import com.example.data.Stop
import com.example.data.TransportMode
import com.example.domain.GeoMath
import com.example.domain.TripPlanOption
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.RouteCodePill
import com.example.ui.theme.LocalMoryonColors
import kotlin.math.roundToInt

/**
 * Phase 5 Module D: Alternative Route Comparison Sheet.
 * Compares all verified route options (Fastest, Lowest Verified Fare, Direct / Fewest Transfers,
 * Shortest Walk, Preferred Mode) with transparent fare & verification badges.
 */
@Composable
fun RouteComparisonSheetContent(
    options: List<TripPlanOption>,
    selectedIndex: Int,
    isFil: Boolean,
    onSelectOption: (Int) -> Unit,
    onClose: () -> Unit
) {
    val extra = LocalMoryonColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 28.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.CompareArrows,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(22.dp)
            )
            Spacer(Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Ihambing ang mga Ruta" else "Compare Verified Routes",
                    style = MaterialTheme.typography.headlineSmall
                )
                Text(
                    text = if (isFil) {
                        "Batay lamang sa mga beripikadong ruta at pamasahe sa Marinduque"
                    } else {
                        "Ranked strictly from verified Marinduque routes & operator-published fares"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            IconButton(onClick = onClose, modifier = Modifier.testTag("close_comparison_sheet")) {
                Icon(Icons.Default.Close, contentDescription = "Close comparison")
            }
        }

        Spacer(Modifier.height(12.dp))

        LazyColumn(
            modifier = Modifier.heightIn(max = 460.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            itemsIndexed(options, key = { idx, _ -> "cmp_$idx" }) { idx, opt ->
                val plan = opt.plan
                val isSelected = idx == selectedIndex
                val rideLegs = plan.legs.filter { it.type == "ride" }
                val firstBoard = rideLegs.firstOrNull()?.fromName ?: plan.fromName
                val lastDrop = rideLegs.lastOrNull()?.toName ?: plan.toName
                val modesLabel = rideLegs
                    .mapNotNull { it.mode }
                    .distinct()
                    .joinToString(" + ") { TransportMode.fromKey(it).label }
                    .ifBlank { "Walk" }
                val fareStatusLabel = when {
                    !plan.hasUnverifiedFare && plan.totalFare != null ->
                        if (isFil) "Beripikadong pamasahe" else "Verified fare"
                    plan.observedFareSubtotal > 0.0 ->
                        if (isFil) "Bahagyang beripikado" else "Partial verified fare"
                    else ->
                        if (isFil) "Walang nakapirming pamasahe · Magtanong" else "Fare unavailable · Ask driver"
                }

                MoryonCard(
                    onClick = { onSelectOption(idx) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("compare_option_card_$idx")
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(
                                if (isSelected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.25f)
                                else MaterialTheme.colorScheme.surface
                            )
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer
                            ) {
                                Text(
                                    text = if (isFil) opt.filTag else opt.tag,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (isSelected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                                )
                            }
                            if (opt.isDirect) {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = extra.leafSoft
                                ) {
                                    Text(
                                        text = if (isFil) "Diretso" else "Direct",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = extra.leaf,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                            Spacer(Modifier.weight(1f))
                            Text(
                                text = GeoMath.formatMinutes(plan.totalMinutes),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }

                        // Route codes & transport modes
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            rideLegs.take(3).forEach { leg ->
                                RouteCodePill(
                                    code = leg.routeCode ?: "MRQ",
                                    hexColor = leg.color ?: "#b3122c"
                                )
                            }
                            Text(
                                text = modesLabel,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }

                        // Metrics row: Fare, Transfers, Walking distance, Verification
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(
                                    text = GeoMath.formatPlanFare(plan),
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (!plan.hasUnverifiedFare && plan.totalFare != null) extra.leaf else MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = fareStatusLabel,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                val walkM = (plan.walkDistanceKm * 1000).roundToInt()
                                Text(
                                    text = if (plan.transfers == 0) {
                                        if (isFil) "0 lipat · ${walkM}m lakad" else "0 transfers · ${walkM}m walk"
                                    } else {
                                        if (isFil) "${plan.transfers} lipat · ${walkM}m lakad" else "${plan.transfers} transfers · ${walkM}m walk"
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = "%.1f km total · %s".format(
                                        plan.totalDistanceKm,
                                        plan.verificationSummary.replaceFirstChar { it.uppercase() }
                                    ),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = extra.leaf
                                )
                            }
                        }

                        HorizontalDivider(color = extra.line)
                        Text(
                            text = if (isFil) {
                                "Sakayan: $firstBoard → Babaan: $lastDrop"
                            } else {
                                "Board: $firstBoard → Drop-off: $lastDrop"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        val reason = if (isFil) opt.recommendationReasonFil else opt.recommendationReasonEn
                        if (reason.isNotBlank()) {
                            Text(
                                text = reason,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Phase 5 Module B: Multi-Stop Journey Planner Sheet.
 * Supports origin + 1 or more intermediate stops + final destination, with add/reorder/remove controls
 * and honest segment-by-segment verified transit results (never inventing unverified links).
 */
@Composable
fun MultiStopJourneyPlannerSheet(
    stops: List<Stop>,
    initialOrigin: GeoPoint,
    activeJourney: MultiStopJourneyPlan?,
    isFil: Boolean,
    onPlanMultiStop: (List<GeoPoint>) -> Unit,
    onClose: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val defaultOrigin = stops.firstOrNull { it.name == initialOrigin.name }
        ?: stops.firstOrNull { it.id == "boac" }
        ?: stops.firstOrNull()
    val defaultMid = stops.firstOrNull { it.id == "gasan" && it.id != defaultOrigin?.id }
        ?: stops.getOrNull(1)
    val defaultEnd = stops.firstOrNull { it.id == "balanacan" && it.id != defaultOrigin?.id && it.id != defaultMid?.id }
        ?: stops.lastOrNull()

    val waypoints = remember {
        mutableStateListOf<GeoPoint>().apply {
            if (activeJourney != null && activeJourney.waypoints.size >= 2) {
                addAll(activeJourney.waypoints)
            } else {
                defaultOrigin?.let { add(GeoPoint(it.name, it.lat, it.lng)) }
                defaultMid?.let { add(GeoPoint(it.name, it.lat, it.lng)) }
                defaultEnd?.let { add(GeoPoint(it.name, it.lat, it.lng)) }
            }
        }
    }
    var pickingIndex by remember { mutableStateOf<Int?>(null) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 28.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Default.Route,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(22.dp)
            )
            Spacer(Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Biyaheng Maraming Hintuan" else "Multi-Stop Journey Planner",
                    style = MaterialTheme.typography.headlineSmall
                )
                Text(
                    text = if (isFil) {
                        "Magdagdag at ayusin ang pagkakasunod-sunod ng hintuan sa Marinduque"
                    } else {
                        "Add, reorder, or remove intermediate Marinduque stops"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            IconButton(onClick = onClose, modifier = Modifier.testTag("close_multistop_sheet")) {
                Icon(Icons.Default.Close, contentDescription = "Close multi-stop planner")
            }
        }

        Spacer(Modifier.height(10.dp))

        // Waypoint list with Up/Down reorder and Remove
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            waypoints.forEachIndexed { idx, pt ->
                val roleLabel = when (idx) {
                    0 -> if (isFil) "SIMULA" else "ORIGIN"
                    waypoints.lastIndex -> if (isFil) "HULING DESTINASYON" else "DESTINATION"
                    else -> if (isFil) "HINTUAN $idx" else "STOP $idx"
                }
                val isEditing = pickingIndex == idx
                Surface(
                    onClick = { pickingIndex = if (isEditing) null else idx },
                    shape = RoundedCornerShape(12.dp),
                    color = if (isEditing) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                    border = BorderStroke(1.dp, if (isEditing) MaterialTheme.colorScheme.primary else extra.line),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("multistop_waypoint_$idx")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(
                                    if (idx == 0) MaterialTheme.colorScheme.primary
                                    else if (idx == waypoints.lastIndex) extra.leaf
                                    else MaterialTheme.colorScheme.secondary
                                ),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "${idx + 1}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onPrimary,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = roleLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = pt.name,
                                style = MaterialTheme.typography.titleSmall,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        if (idx > 0) {
                            IconButton(
                                onClick = {
                                    val moved = waypoints.removeAt(idx)
                                    waypoints.add(idx - 1, moved)
                                },
                                modifier = Modifier.size(34.dp).testTag("multistop_up_$idx")
                            ) {
                                Icon(Icons.Default.ArrowUpward, contentDescription = "Move stop up", modifier = Modifier.size(16.dp))
                            }
                        }
                        if (idx < waypoints.lastIndex) {
                            IconButton(
                                onClick = {
                                    val moved = waypoints.removeAt(idx)
                                    waypoints.add(idx + 1, moved)
                                },
                                modifier = Modifier.size(34.dp).testTag("multistop_down_$idx")
                            ) {
                                Icon(Icons.Default.ArrowDownward, contentDescription = "Move stop down", modifier = Modifier.size(16.dp))
                            }
                        }
                        if (waypoints.size > 2) {
                            IconButton(
                                onClick = {
                                    waypoints.removeAt(idx)
                                    if (pickingIndex == idx) pickingIndex = null
                                },
                                modifier = Modifier.size(34.dp).testTag("multistop_remove_$idx")
                            ) {
                                Icon(Icons.Default.Close, contentDescription = "Remove stop", modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (waypoints.size < 5) {
                OutlinedButton(
                    onClick = {
                        val candidate = stops.firstOrNull { s ->
                            waypoints.none { it.name.equals(s.name, ignoreCase = true) }
                        } ?: stops.firstOrNull()
                        if (candidate != null) {
                            val insertIdx = (waypoints.size - 1).coerceAtLeast(1)
                            waypoints.add(insertIdx, GeoPoint(candidate.name, candidate.lat, candidate.lng))
                            pickingIndex = insertIdx
                        }
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.height(44.dp).testTag("multistop_add_stop")
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (isFil) "Magdagdag" else "Add stop")
                }
            }
            CrimsonGradientButton(
                text = if (isFil) "Kalkulahin ang Biyahe" else "Plan Multi-Stop Trip",
                enabled = waypoints.size >= 2,
                onClick = {
                    pickingIndex = null
                    onPlanMultiStop(waypoints.toList())
                },
                modifier = Modifier
                    .weight(1f)
                    .testTag("multistop_calculate_button")
            )
        }

        // Stop picker when editing a waypoint
        if (pickingIndex != null) {
            Spacer(Modifier.height(10.dp))
            Text(
                text = if (isFil) "Pumili ng lugar para sa Hintuan #${pickingIndex!! + 1}" else "Choose stop for Waypoint #${pickingIndex!! + 1}",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary
            )
            Spacer(Modifier.height(6.dp))
            LazyColumn(
                modifier = Modifier.heightIn(max = 180.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                items(stops, key = { "ms_pick_${it.id}" }) { stop ->
                    Surface(
                        onClick = {
                            val idx = pickingIndex ?: return@Surface
                            if (idx in waypoints.indices) {
                                waypoints[idx] = GeoPoint(stop.name, stop.lat, stop.lng)
                            }
                            pickingIndex = null
                        },
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, extra.line)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(stop.name, style = MaterialTheme.typography.titleSmall)
                                Text(
                                    "${stop.barangay} · ${stop.kind}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }

        // Multi-stop journey summary breakdown
        if (activeJourney != null && activeJourney.segments.isNotEmpty() && pickingIndex == null) {
            Spacer(Modifier.height(12.dp))
            HorizontalDivider(color = extra.line)
            Spacer(Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (isFil) "Buod ng Maraming Hintuan" else "Leg-by-Leg Summary",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "${GeoMath.formatMinutes(activeJourney.totalMinutes)} · %.1f km".format(activeJourney.totalDistanceKm),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary
                )
            }
            Spacer(Modifier.height(6.dp))

            LazyColumn(
                modifier = Modifier.heightIn(max = 190.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(activeJourney.segments, key = { "seg_${it.index}" }) { seg ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (seg.isConnected) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.35f),
                        border = BorderStroke(1.dp, if (seg.isConnected) extra.line else MaterialTheme.colorScheme.error.copy(alpha = 0.5f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = if (seg.isConnected) Icons.Default.CheckCircle else Icons.Default.Warning,
                                contentDescription = null,
                                tint = if (seg.isConnected) extra.leaf else MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(18.dp)
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Leg ${seg.index + 1}: ${seg.from.name} → ${seg.to.name}",
                                    style = MaterialTheme.typography.labelLarge,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (seg.isConnected && seg.plan != null) {
                                    Text(
                                        text = "${GeoMath.formatMinutes(seg.plan.totalMinutes)} · %.1f km · %s".format(
                                            seg.plan.totalDistanceKm,
                                            GeoMath.formatPlanFare(seg.plan)
                                        ),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                } else {
                                    Text(
                                        text = seg.unavailableReason ?: "No verified public transit connection on file.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
