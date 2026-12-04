package com.example.ui.routes

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Directions
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.TwoWheeler
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.unit.dp
import com.example.data.CommuterFareReport
import com.example.data.Stop
import com.example.data.TerminalType
import com.example.data.TransitRoute
import com.example.data.TransportMode
import com.example.data.TransportRouteRecord
import com.example.data.TransportTerminalRecord
import com.example.data.VerificationWorkflowStatus
import com.example.domain.GeoMath
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.RouteCodePill
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RouteDetailsModalSheet(
    route: TransitRoute,
    cloudRecord: TransportRouteRecord?,
    stops: List<Stop>,
    fareReports: List<CommuterFareReport>,
    fareType: String,
    isFil: Boolean,
    onViewOnMap: () -> Unit,
    onDismiss: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val mode = TransportMode.fromKey(route.mode)
    val accent = parseHexColor(route.color)
    val matchingFares = remember(fareReports, route.id) {
        fareReports.filter { it.routeId == route.id }
    }
    val latestFare = matchingFares.firstOrNull()
    val effectiveRegular = latestFare?.fareRegular ?: route.fareRegular
    val effectiveDisplayFare = GeoMath.applyObservedFare(effectiveRegular, fareType)
    val scheduleText = cloudRecord?.operatingSchedule?.takeIf { it.isNotBlank() }
    val estDurationMin = cloudRecord?.estimatedDurationMin?.takeIf { it > 0 }
        ?: if (route.distanceKm > 0.0) ((route.distanceKm / if (mode == TransportMode.FERRY) 20.0 else 28.0) * 60.0).toInt().coerceAtLeast(8) else 0
    val stopNames = if (stops.isNotEmpty()) stops.map { it.name } else cloudRecord?.stopSequence.orEmpty()

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    RouteCodePill(code = route.code, hexColor = route.color)
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (route.verified) extra.leafSoft else MaterialTheme.colorScheme.surfaceVariant
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Verified,
                                contentDescription = null,
                                tint = if (route.verified) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = if (route.verified) "Verified ${mode.label}" else "Unverified ${mode.label}",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (route.verified) extra.leaf else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close route details")
                }
            }

            Text(route.name, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)

            if (route.origin.isNotBlank() || route.destination.isNotBlank()) {
                Text(
                    text = "${route.origin.ifBlank { "Origin" }} → ${route.destination.ifBlank { "Destination" }}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Key Metrics Row
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricBox(
                    label = "Mode",
                    value = mode.label,
                    modifier = Modifier.weight(1f)
                )
                MetricBox(
                    label = "Distance",
                    value = if (route.distanceKm > 0.0) "%.1f km".format(route.distanceKm) else "—",
                    modifier = Modifier.weight(1f)
                )
                MetricBox(
                    label = "Est. Travel",
                    value = if (estDurationMin > 0) "~$estDurationMin min" else "Varies",
                    modifier = Modifier.weight(1f)
                )
            }

            // Schedule Honesty Box
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                border = BorderStroke(1.dp, extra.line),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(Icons.Default.Schedule, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Column {
                        Text("Operating Schedule", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                        Text(
                            text = scheduleText ?: if (isFil) {
                                "Hindi pa na-verify ang eksaktong oras ng biyahe — magtanong sa terminal."
                            } else {
                                "Schedule not yet verified — confirm departure times at the terminal or port."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // Integrated Fare Info (Strictly reusing fare_reports)
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                border = BorderStroke(1.dp, extra.line),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Integrated Fare Information", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                        Text(
                            text = if (effectiveDisplayFare != null) GeoMath.formatPeso(effectiveDisplayFare) else "Ask operator",
                            style = MaterialTheme.typography.titleMedium,
                            color = if (effectiveDisplayFare != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Text(
                        text = if (latestFare != null) {
                            "Published by ${mode.label} operator ${latestFare.authorName} (#${latestFare.driverBodyNumber}) · Regular ${GeoMath.formatPeso(latestFare.fareRegular)} · 20% Student/Senior/PWD ${GeoMath.formatPeso(latestFare.fareRegular * 0.80)} · Updated ${latestFare.createdAt.take(10)}"
                        } else {
                            "No verified operator fare submitted for this route yet. Ask the ${mode.label.lowercase()} driver/conductor or check More → Fare Guide."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Stop Sequence
            if (stopNames.isNotEmpty()) {
                HorizontalDivider(color = extra.line)
                Text(
                    text = if (isFil) "SUNOD-SUNOD NA SAKAYAN AT TERMINAL" else "STOP & TERMINAL SEQUENCE",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                stopNames.forEachIndexed { index, stopName ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(vertical = 2.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(accent)
                        )
                        Text(
                            text = "${index + 1}. $stopName",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = if (index == 0 || index == stopNames.lastIndex) FontWeight.Bold else FontWeight.Normal
                        )
                    }
                }
            }

            if (cloudRecord?.sourceDocumentation?.isNotBlank() == true) {
                Text(
                    text = "Verification source: ${cloudRecord.sourceDocumentation}" +
                        (cloudRecord.lastVerifiedAt?.let { " · Verified ${it.take(10)}" } ?: ""),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            CrimsonGradientButton(
                text = if (isFil) "Ipakita ang Ruta sa Mapa" else "Highlight Route on Map",
                onClick = {
                    onDismiss()
                    onViewOnMap()
                },
                modifier = Modifier.fillMaxWidth().testTag("route_detail_view_map")
            )
            Spacer(Modifier.height(14.dp))
        }
    }
}

@Composable
private fun MetricBox(label: String, value: String, modifier: Modifier = Modifier) {
    val extra = LocalMoryonColors.current
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
        border = BorderStroke(1.dp, extra.line),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(10.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(value, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
fun TerminalLocatorSection(
    terminals: List<TransportTerminalRecord>,
    searchQuery: String,
    userLat: Double,
    userLng: Double,
    isFil: Boolean,
    onShowTerminalOnMap: (TransportTerminalRecord) -> Unit,
    onDirectionsToTerminal: (TransportTerminalRecord) -> Unit
) {
    val extra = LocalMoryonColors.current
    var typeFilter by remember { mutableStateOf("all") }
    var muniFilter by remember { mutableStateOf("All") }

    val filtered = remember(terminals, searchQuery, typeFilter, muniFilter, userLat, userLng) {
        val q = searchQuery.trim().lowercase()
        terminals.filter { t ->
            val matchesQ = q.isEmpty() ||
                t.terminalName.lowercase().contains(q) ||
                t.municipality.lowercase().contains(q) ||
                t.barangay.lowercase().contains(q) ||
                t.description.lowercase().contains(q)
            val matchesType = typeFilter == "all" || t.terminalType == typeFilter
            val matchesMuni = muniFilter == "All" || t.municipality.equals(muniFilter, ignoreCase = true)
            matchesQ && matchesType && matchesMuni
        }.sortedBy { GeoMath.haversineKm(userLat, userLng, it.lat, it.lng) }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        LazyRow(
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val typePills = listOf(
                "all" to "All (${terminals.size})",
                "jeepney_terminal" to "Jeepney Terminals",
                "tricycle_terminal" to "Tricycle TODA",
                "ferry_port" to "Ferry Ports",
                "boarding_point" to "Boarding Points"
            )
            items(typePills, key = { it.first }) { (key, label) ->
                FilterChip(
                    selected = typeFilter == key,
                    onClick = { typeFilter = key },
                    label = { Text(label, style = MaterialTheme.typography.labelSmall) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = MaterialTheme.colorScheme.primary,
                        selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                    ),
                    modifier = Modifier.testTag("terminal_type_$key")
                )
            }
        }

        LazyRow(
            contentPadding = PaddingValues(horizontal = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            items(listOf("All", "Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz")) { m ->
                FilterChip(
                    selected = muniFilter == m,
                    onClick = { muniFilter = m },
                    label = { Text(m, style = MaterialTheme.typography.labelSmall) }
                )
            }
        }

        if (filtered.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
                Text(
                    text = if (isFil) "Walang nahanap na terminal o pantalan." else "No matching terminals, ports, or boarding points.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(filtered, key = { it.id }) { term ->
                    val distKm = GeoMath.roadApproxKm(userLat, userLng, term.lat, term.lng)
                    val tt = TerminalType.fromKey(term.terminalType)
                    val icon = when (tt) {
                        TerminalType.FERRY_PORT -> Icons.Default.DirectionsBoat
                        TerminalType.TRICYCLE_TERMINAL -> Icons.Default.TwoWheeler
                        TerminalType.JEEPNEY_TERMINAL -> Icons.Default.DirectionsBus
                        else -> Icons.Default.Place
                    }
                    val ver = VerificationWorkflowStatus.fromKey(term.verificationStatus)
                    MoryonCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("terminal_card_${term.id}")
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Surface(
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                                    modifier = Modifier.size(40.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                                    }
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(term.terminalName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    Text(
                                        text = "${tt.label} · ${term.municipality}" +
                                            (if (term.barangay.isNotBlank()) " (${term.barangay})" else "") +
                                            " · %.1f km".format(distKm),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                if (ver == VerificationWorkflowStatus.VERIFIED) {
                                    Icon(Icons.Default.CheckCircle, contentDescription = "Verified terminal", tint = extra.leaf, modifier = Modifier.size(18.dp))
                                }
                            }
                            if (term.description.isNotBlank()) {
                                Text(term.description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text(
                                text = if (term.operatingHours.isNotBlank()) "Hours: ${term.operatingHours}" else "Operating hours: Not yet verified",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = { onShowTerminalOnMap(term) },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f).height(44.dp)
                                ) {
                                    Icon(Icons.Default.Map, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Show on Map", style = MaterialTheme.typography.labelMedium)
                                }
                                CrimsonGradientButton(
                                    text = "Directions",
                                    onClick = { onDirectionsToTerminal(term) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
