package com.example.ui.more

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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Commute
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.LocationCity
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.TwoWheeler
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.data.CommuterFareReport
import com.example.data.MarinduqueBarangay
import com.example.data.MarinduqueDirectory
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.MoryonCard
import com.example.ui.components.MoryonSubHeader
import com.example.ui.components.RouteCodePill
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors

@Composable
fun FareGuideScreen(
    uiState: MoryonUiState,
    onBack: () -> Unit,
    onOpenDriverPortal: () -> Unit,
    onOpenReportRide: () -> Unit
) {
    val extra = LocalMoryonColors.current
    var fareType by remember { mutableStateOf(uiState.userState.preferences.fareType) }
    var activeTab by remember { mutableStateOf("barangays") } // "barangays" or "routes"
    var vehicleFilter by remember { mutableStateOf("all") } // "all", "jeepney", "tricycle", "ferry"
    var selectedMunicipality by remember { mutableStateOf("All") }
    var searchQuery by remember { mutableStateOf("") }

    // Filter driver-published fares by selected transport mode (strictly Jeepney, Tricycle & Ferry)
    val visibleReports = remember(uiState.fareReports, vehicleFilter) {
        when (vehicleFilter) {
            "jeepney" -> uiState.fareReports.filter { it.vehicleType == "jeepney" }
            "tricycle" -> uiState.fareReports.filter { it.vehicleType == "tricycle" }
            "ferry" -> uiState.fareReports.filter { it.vehicleType == "ferry" }
            else -> uiState.fareReports.filter { it.vehicleType in setOf("jeepney", "tricycle", "ferry") }
        }
    }

    val latestReportByTarget = remember(visibleReports) {
        visibleReports.groupBy { it.routeId }.mapValues { it.value.first() }
    }

    val municipalities = remember { MarinduqueDirectory.municipalities }
    val totalBarangays = remember { MarinduqueDirectory.allBarangays.size }

    val filteredMunicipalities = remember(selectedMunicipality, searchQuery) {
        val q = searchQuery.trim().lowercase()
        municipalities
            .filter { selectedMunicipality == "All" || it.name == selectedMunicipality }
            .mapNotNull { muni ->
                val matching = if (q.isEmpty()) {
                    muni.barangays
                } else {
                    muni.barangays.filter { brgy ->
                        brgy.name.lowercase().contains(q) || muni.name.lowercase().contains(q)
                    }
                }
                if (matching.isEmpty()) null else muni.copy(barangays = matching)
            }
    }

    val publishedBarangayCount = remember(latestReportByTarget) {
        MarinduqueDirectory.allBarangays.count { it.id in latestReportByTarget }
    }

    val verifiedRoutes = remember(uiState.routes, latestReportByTarget) {
        uiState.routes.filter { it.id in latestReportByTarget }
    }
    val awaitingRoutes = remember(uiState.routes, latestReportByTarget) {
        uiState.routes.filter { it.id !in latestReportByTarget }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Fare guide",
            subtitle = "Jeepney, Tricycle & Ferry · 6 municipalities · $totalBarangays barangays",
            onBack = onBack
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Read-only commuter notice + passenger category + vehicle mode + tab switch
            item(key = "fare_controls") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Verified,
                                contentDescription = null,
                                tint = extra.leaf,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = "DRIVER-PUBLISHED FARES ONLY · READ-ONLY FOR COMMUTERS",
                                style = MaterialTheme.typography.labelSmall,
                                color = extra.leaf
                            )
                        }

                        // Passenger category (Regular vs 20% Statutory Discount)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(
                                "regular" to "Regular",
                                "discounted" to "Student / Senior / PWD (20%)"
                            ).forEach { (key, label) ->
                                FilterChip(
                                    selected = fareType == key,
                                    onClick = { fareType = key },
                                    label = { Text(label, style = MaterialTheme.typography.labelMedium) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = MaterialTheme.colorScheme.primary,
                                        selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                                    ),
                                    modifier = Modifier.testTag("fare_category_$key")
                                )
                            }
                        }

                        // Vehicle filter: strictly Jeepney, Tricycle & Ferry only
                        LazyRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            items(
                                listOf(
                                    Triple("all", "All Modes", null),
                                    Triple("jeepney", "Jeepney", Icons.Default.Commute),
                                    Triple("tricycle", "Tricycle", Icons.Default.TwoWheeler),
                                    Triple("ferry", "Ferry", Icons.Default.DirectionsBoat)
                                ),
                                key = { it.first }
                            ) { (key, label, icon) ->
                                FilterChip(
                                    selected = vehicleFilter == key,
                                    onClick = { vehicleFilter = key },
                                    leadingIcon = icon?.let {
                                        {
                                            Icon(
                                                imageVector = it,
                                                contentDescription = null,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                    },
                                    label = { Text(label, style = MaterialTheme.typography.labelMedium) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = MaterialTheme.colorScheme.secondary,
                                        selectedLabelColor = MaterialTheme.colorScheme.onSecondary
                                    ),
                                    modifier = Modifier.testTag("fare_mode_$key")
                                )
                            }
                        }

                        HorizontalDivider(color = extra.line)

                        // Barangays vs Jeepney Routes view switch
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            listOf(
                                "barangays" to "Barangays ($totalBarangays)",
                                "routes" to "Jeepney Routes (${uiState.routes.size})"
                            ).forEach { (key, label) ->
                                FilterChip(
                                    selected = activeTab == key,
                                    onClick = { activeTab = key },
                                    label = { Text(label, style = MaterialTheme.typography.labelMedium) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = MaterialTheme.colorScheme.primary,
                                        selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                                    ),
                                    modifier = Modifier.testTag("fare_tab_$key")
                                )
                            }
                        }
                    }
                }
            }

            // Driver Portal link banner (reminds commuters that only registered drivers can publish fares)
            item(key = "driver_portal_banner") {
                Surface(
                    onClick = onOpenDriverPortal,
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("fare_guide_driver_portal_banner")
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                            modifier = Modifier.size(38.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.Badge,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (uiState.isRegisteredDriver) {
                                    "Manage your published fares in Driver Portal"
                                } else {
                                    "Are you a Jeepney or Tricycle driver?"
                                },
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = "Commuters cannot edit or save fares. Only registered Marinduque Jeepney & Tricycle drivers can publish official fares.",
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

            if (activeTab == "barangays") {
                // Search + 6 Municipalities filter bar
                item(key = "barangay_filters") {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = {
                                    Text(
                                        "Search any barangay or municipality...",
                                        style = MaterialTheme.typography.bodyMedium
                                    )
                                },
                                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                                trailingIcon = {
                                    if (searchQuery.isNotEmpty()) {
                                        IconButton(onClick = { searchQuery = "" }) {
                                            Icon(Icons.Default.Clear, contentDescription = "Clear search")
                                        }
                                    }
                                },
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("fare_barangay_search")
                            )

                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                item(key = "muni_all") {
                                    FilterChip(
                                        selected = selectedMunicipality == "All",
                                        onClick = { selectedMunicipality = "All" },
                                        label = {
                                            Text("All ($totalBarangays)", style = MaterialTheme.typography.labelMedium)
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                                        ),
                                        modifier = Modifier.testTag("fare_muni_All")
                                    )
                                }
                                items(municipalities, key = { it.name }) { muni ->
                                    FilterChip(
                                        selected = selectedMunicipality == muni.name,
                                        onClick = { selectedMunicipality = muni.name },
                                        label = {
                                            Text(
                                                "${muni.name} (${muni.barangays.size})",
                                                style = MaterialTheme.typography.labelMedium
                                            )
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                                        ),
                                        modifier = Modifier.testTag("fare_muni_${muni.code}")
                                    )
                                }
                            }

                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = if (publishedBarangayCount == 0) {
                                        "0 of $totalBarangays barangays have a driver-published fare for this mode yet. No estimated or fake fares are shown — please ask your Jeepney or Tricycle driver before boarding."
                                    } else {
                                        "$publishedBarangayCount of $totalBarangays barangays have driver-published fares. Unlisted barangays show \"Ask driver\" — zero fake prices."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)
                                )
                            }
                        }
                    }
                }

                if (filteredMunicipalities.isEmpty()) {
                    item(key = "no_barangay_match") {
                        MoryonCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(24.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.LocationCity,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(34.dp)
                                )
                                Text("No matching barangay", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "Try clearing your search or selecting All municipalities.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center
                                )
                            }
                        }
                    }
                } else {
                    filteredMunicipalities.forEach { muni ->
                        val accentColor = parseHexColor(muni.accentHex)
                        item(key = "muni_hdr_${muni.code}") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 4.dp, start = 4.dp, end = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .clip(CircleShape)
                                        .background(accentColor)
                                )
                                Text(
                                    text = muni.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onBackground,
                                    modifier = Modifier.weight(1f)
                                )
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = accentColor.copy(alpha = 0.14f)
                                ) {
                                    Text(
                                        text = "${muni.barangays.size} barangays",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = accentColor,
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }

                        items(muni.barangays, key = { it.id }) { brgy ->
                            val report = latestReportByTarget[brgy.id]
                            ReadOnlyBarangayFareRow(
                                barangay = brgy,
                                report = report,
                                fareType = fareType
                            )
                        }
                    }
                }
            } else {
                // Jeepney Routes tab (strictly read-only for commuters, zero fake fares)
                item(key = "verified_routes_card") {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text("Driver-published route fares", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Official Marinduque Jeepney & Tricycle fares published directly by registered drivers.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 2.dp)
                            )

                            Spacer(Modifier.height(12.dp))

                            if (verifiedRoutes.isEmpty()) {
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                                    border = BorderStroke(1.dp, extra.line),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 16.dp, vertical = 20.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Payments,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(28.dp)
                                        )
                                        Text(
                                            text = "No driver-published route fares yet",
                                            style = MaterialTheme.typography.titleSmall,
                                            textAlign = TextAlign.Center
                                        )
                                        Text(
                                            text = "No fake or estimated fares are displayed. Ask your driver before boarding until a registered driver publishes the official fare.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            textAlign = TextAlign.Center
                                        )
                                    }
                                }
                            } else {
                                verifiedRoutes.forEachIndexed { idx, route ->
                                    val report = latestReportByTarget[route.id] ?: return@forEachIndexed
                                    val fareAmt = GeoMath.applyObservedFare(report.fareRegular, fareType)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                RouteCodePill(code = route.code, hexColor = route.color)
                                                VehicleModeBadge(vehicleType = report.vehicleType)
                                            }
                                            Text(
                                                text = route.name,
                                                style = MaterialTheme.typography.titleSmall,
                                                modifier = Modifier.padding(top = 4.dp)
                                            )
                                            Text(
                                                text = buildString {
                                                    append("Driver ${report.authorName}")
                                                    if (report.driverBodyNumber.isNotBlank()) append(" · #${report.driverBodyNumber}")
                                                    if (report.note.isNotBlank()) append(" · ${report.note}")
                                                },
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier.padding(top = 2.dp)
                                            )
                                        }
                                        Column(horizontalAlignment = Alignment.End) {
                                            Text(
                                                text = fareAmt?.let { GeoMath.formatPeso(it) } ?: "Ask driver",
                                                style = MaterialTheme.typography.titleMedium,
                                                fontWeight = FontWeight.Bold,
                                                color = MaterialTheme.colorScheme.primary
                                            )
                                            Text(
                                                text = if (fareType == "discounted") "20% off" else "Driver rate",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = extra.leaf
                                            )
                                        }
                                    }
                                    if (idx < verifiedRoutes.lastIndex) HorizontalDivider(color = extra.line)
                                }
                            }
                        }
                    }
                }

                if (awaitingRoutes.isNotEmpty()) {
                    item(key = "awaiting_routes_card") {
                        MoryonCard(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text("Routes awaiting driver fares", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "No hardcoded or estimated amounts are shown. Ask your Jeepney driver before boarding.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 4.dp)
                                )
                                Spacer(Modifier.height(10.dp))
                                awaitingRoutes.forEachIndexed { idx, route ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                RouteCodePill(code = route.code, hexColor = route.color)
                                                Text(route.name, style = MaterialTheme.typography.titleSmall)
                                            }
                                            Text(
                                                text = "Confirm official fare directly with the driver.",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier.padding(top = 3.dp)
                                            )
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = MaterialTheme.colorScheme.surfaceVariant,
                                            border = BorderStroke(1.dp, extra.line)
                                        ) {
                                            Text(
                                                text = "Ask driver",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
                                            )
                                        }
                                    }
                                    if (idx < awaitingRoutes.lastIndex) HorizontalDivider(color = extra.line)
                                }
                            }
                        }
                    }
                }
            }

            // Passenger discount rights + report overcharging
            item(key = "transparency_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Passenger discount rights", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "Students, senior citizens, and persons with disabilities are entitled to a 20% statutory discount on Jeepney and Tricycle fares under Philippine law upon presenting a valid ID.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        OutlinedButton(
                            onClick = onOpenReportRide,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                        ) {
                            Text("Charged unfairly? Report a ride")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReadOnlyBarangayFareRow(
    barangay: MarinduqueBarangay,
    report: CommuterFareReport?,
    fareType: String
) {
    val extra = LocalMoryonColors.current
    val fareAmt = report?.let { GeoMath.applyObservedFare(it.fareRegular, fareType) }

    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, extra.line),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("fare_row_${barangay.id}")
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "Brgy. ${barangay.name}",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    if (report != null) {
                        VehicleModeBadge(vehicleType = report.vehicleType)
                    }
                }
                Text(
                    text = if (report != null) {
                        buildString {
                            append("${barangay.municipality} · Driver ${report.authorName}")
                            if (report.driverBodyNumber.isNotBlank()) append(" (#${report.driverBodyNumber})")
                            if (report.note.isNotBlank()) append(" · ${report.note}")
                        }
                    } else {
                        "${barangay.municipality} · Awaiting driver fare"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 2.dp)
                )
            }

            if (report != null && fareAmt != null) {
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        text = GeoMath.formatPeso(fareAmt),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = if (fareType == "discounted") "20% off" else "Driver rate",
                        style = MaterialTheme.typography.labelSmall,
                        color = extra.leaf
                    )
                }
            } else {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    border = BorderStroke(1.dp, extra.line)
                ) {
                    Text(
                        text = "Ask driver",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
                    )
                }
            }
        }
    }
}

@Composable
internal fun VehicleModeBadge(vehicleType: String) {
    val extra = LocalMoryonColors.current
    val (bg, fg, icon, label) = when (vehicleType) {
        "tricycle" -> QuadBadge(extra.leafSoft, extra.leaf, Icons.Default.TwoWheeler, "Tricycle")
        "ferry" -> QuadBadge(
            MaterialTheme.colorScheme.tertiaryContainer,
            MaterialTheme.colorScheme.onTertiaryContainer,
            Icons.Default.DirectionsBoat,
            "Ferry"
        )
        else -> QuadBadge(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f), MaterialTheme.colorScheme.primary, Icons.Default.Commute, "Jeepney")
    }
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = bg
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(3.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = fg,
                modifier = Modifier.size(12.dp)
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = fg
            )
        }
    }
}

private data class QuadBadge(
    val bg: androidx.compose.ui.graphics.Color,
    val fg: androidx.compose.ui.graphics.Color,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val label: String
)
