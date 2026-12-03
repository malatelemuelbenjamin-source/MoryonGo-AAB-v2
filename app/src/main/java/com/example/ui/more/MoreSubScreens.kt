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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.TripPlan
import com.example.domain.FareEngine
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.MoryonSubHeader
import com.example.ui.theme.LocalMoryonColors

@Composable
fun FareGuideScreen(
    uiState: MoryonUiState,
    onBack: () -> Unit,
    onOpenReportRide: () -> Unit
) {
    val extra = LocalMoryonColors.current
    var distanceText by remember { mutableStateOf("10") }
    var vehicleClass by remember { mutableStateOf("puj") }
    var fareType by remember { mutableStateOf(uiState.userState.preferences.fareType) }

    val kmValue = distanceText.toDoubleOrNull()
    val computedFare = if (kmValue != null && kmValue > 0.0) {
        FareEngine.computeFare(kmValue, fareType, vehicleClass, uiState.fareRules)
    } else null

    val observedFares = remember {
        listOf(
            Triple("Balanacan Port – Boac", "Jeepney from the port; passes Mogpog", "₱50"),
            Triple("Boac – Mogpog", "Short municipal hop", "₱25"),
            Triple("Boac – Gasan", "Jeepney from Boac terminal", "₱25"),
            Triple("Boac – Buenavista", "About one hour coastal ride", "₱40"),
            Triple("Boac – Santa Cruz", "About 45–60 minutes", "₱47–₱50")
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Fare guide",
            subtitle = "Observed jeepney fares and distance estimates",
            onBack = onBack
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "observed_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("Observed route fares", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "Reported fare values for documented Marinduque services. Confirm with the driver before boarding.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp)
                        )
                        Spacer(Modifier.height(10.dp))
                        observedFares.forEachIndexed { idx, (route, note, price) ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(route, style = MaterialTheme.typography.titleSmall)
                                    Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(
                                    text = price,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                            if (idx < observedFares.lastIndex) {
                                HorizontalDivider(color = extra.line)
                            }
                        }
                    }
                }
            }

            item(key = "calc_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Calculate a fare", style = MaterialTheme.typography.titleLarge)

                        OutlinedTextField(
                            value = distanceText,
                            onValueChange = { distanceText = it.filter { c -> c.isDigit() || c == '.' } },
                            label = { Text("Distance (km)") },
                            placeholder = { Text("e.g. 7.5") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("fare_distance_input")
                        )

                        Text("VEHICLE TYPE", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("puj" to "Jeepney", "bus" to "Bus / Van", "multicab" to "Multicab").forEach { (key, label) ->
                                FilterChip(
                                    selected = vehicleClass == key,
                                    onClick = { vehicleClass = key },
                                    label = { Text(label) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = MaterialTheme.colorScheme.primary,
                                        selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                                    )
                                )
                            }
                        }

                        Text("PASSENGER CATEGORY", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("regular" to "Regular", "discounted" to "Student / Senior / PWD").forEach { (key, label) ->
                                FilterChip(
                                    selected = fareType == key,
                                    onClick = { fareType = key },
                                    label = { Text(label) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = MaterialTheme.colorScheme.secondary,
                                        selectedLabelColor = MaterialTheme.colorScheme.onSecondary
                                    )
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(
                                    text = "ESTIMATED FARE",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = computedFare?.let { GeoMath.formatPeso(it) } ?: "—",
                                    style = MaterialTheme.typography.displayLarge,
                                    color = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.testTag("fare_calculated_value")
                                )
                                Text(
                                    text = if (computedFare != null) {
                                        "Computed using LTFRB base + per-km rate table (${if (fareType == "discounted") "20% discounted" else "regular"})."
                                    } else {
                                        "Enter a distance in kilometers to compute the estimated fare."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        CrimsonGradientButton(
                            text = "Charged more than this? Report a ride",
                            onClick = onOpenReportRide,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }

            item(key = "how_it_works") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("How estimates work", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "When a route has an observed fare, the trip planner uses it (prorated if you ride only part of the route). Otherwise it applies the LTFRB PUJ fare matrix structure to real road distance. Students, senior citizens, and persons with disabilities are entitled to a 20% discount under Philippine law.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun SaniScreen(
    uiState: MoryonUiState,
    onSendMessage: (String) -> Unit,
    onShowPlanOnMap: (TripPlan) -> Unit,
    onBack: () -> Unit
) {
    val extra = LocalMoryonColors.current
    var draft by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(uiState.saniMessages.size) {
        if (uiState.saniMessages.isNotEmpty()) {
            listState.animateScrollToItem(uiState.saniMessages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .imePadding()
    ) {
        MoryonSubHeader(
            title = "SANI Assistant",
            subtitle = "Marinduque commute helper · Powered by the MoryonGo route graph",
            onBack = onBack
        )

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(uiState.saniMessages, key = { it.id }) { msg ->
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = if (msg.fromUser) Alignment.End else Alignment.Start
                ) {
                    Surface(
                        shape = RoundedCornerShape(
                            topStart = 18.dp,
                            topEnd = 18.dp,
                            bottomStart = if (msg.fromUser) 18.dp else 4.dp,
                            bottomEnd = if (msg.fromUser) 4.dp else 18.dp
                        ),
                        color = if (msg.fromUser) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                        border = if (msg.fromUser) null else BorderStroke(1.dp, extra.line),
                        modifier = Modifier.fillMaxWidth(0.88f)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = msg.text,
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (msg.fromUser) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                            )
                            if (msg.plan != null) {
                                Spacer(Modifier.height(10.dp))
                                Surface(
                                    onClick = { onShowPlanOnMap(msg.plan) },
                                    shape = RoundedCornerShape(12.dp),
                                    color = extra.leafSoft,
                                    border = BorderStroke(1.dp, extra.leaf.copy(alpha = 0.4f)),
                                    modifier = Modifier.fillMaxWidth().testTag("sani_show_map_button")
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Icon(Icons.Default.Map, contentDescription = null, tint = extra.leaf, modifier = Modifier.size(18.dp))
                                        Text(
                                            text = "Show this route on Map (${GeoMath.formatPeso(msg.plan.totalFare)})",
                                            style = MaterialTheme.typography.labelLarge,
                                            color = extra.leaf
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (!msg.fromUser && msg.suggestions.isNotEmpty()) {
                        Spacer(Modifier.height(6.dp))
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(msg.suggestions) { suggestion ->
                                Surface(
                                    onClick = { onSendMessage(suggestion) },
                                    shape = RoundedCornerShape(999.dp),
                                    color = MaterialTheme.colorScheme.surfaceVariant,
                                    border = BorderStroke(1.dp, extra.line)
                                ) {
                                    Text(
                                        text = suggestion,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Composer bar
        Surface(
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("Ask SANI in English or Filipino...", style = MaterialTheme.typography.bodyMedium) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f).testTag("sani_input")
                )
                Surface(
                    onClick = {
                        if (draft.isNotBlank()) {
                            onSendMessage(draft)
                            draft = ""
                        }
                    },
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(48.dp).testTag("sani_send_button")
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.Send,
                            contentDescription = "Send message",
                            tint = MaterialTheme.colorScheme.onPrimary
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ReportRideScreen(
    uiState: MoryonUiState,
    onSubmit: (kind: String, bodyNumber: String, routeName: String, location: String, description: String) -> Unit,
    onBack: () -> Unit
) {
    var kind by remember { mutableStateOf("overcharging") }
    var bodyNumber by remember { mutableStateOf("") }
    var routeName by remember { mutableStateOf("") }
    var location by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Report a ride",
            subtitle = "Overcharging, harassment, or unsafe driving",
            onBack = onBack
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "emergency_notice") {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.3f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.WarningAmber, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Text(
                            text = "MoryonGo stores this report for moderator review. It is not an emergency hotline — for immediate danger call 911.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                }
            }

            item(key = "ride_form") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("What happened?", style = MaterialTheme.typography.titleMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                "overcharging" to "Overcharging",
                                "harassment" to "Harassment",
                                "reckless" to "Reckless"
                            ).forEach { (key, label) ->
                                FilterChip(
                                    selected = kind == key,
                                    onClick = { kind = key },
                                    label = { Text(label, style = MaterialTheme.typography.labelSmall) }
                                )
                            }
                        }

                        OutlinedTextField(
                            value = bodyNumber,
                            onValueChange = { bodyNumber = it },
                            label = { Text("Jeep body / plate number") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = routeName,
                            onValueChange = { routeName = it },
                            label = { Text("Route or signboard") },
                            placeholder = { Text("e.g. Balanacan – Boac") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = location,
                            onValueChange = { location = it },
                            label = { Text("Location") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = description,
                            onValueChange = { description = it },
                            label = { Text("Details (required)") },
                            minLines = 3,
                            modifier = Modifier.fillMaxWidth().testTag("ride_report_description")
                        )

                        CrimsonGradientButton(
                            text = "Submit ride report",
                            enabled = description.trim().length >= 5,
                            onClick = {
                                onSubmit(kind, bodyNumber, routeName, location, description)
                                bodyNumber = ""
                                routeName = ""
                                location = ""
                                description = ""
                            },
                            modifier = Modifier.fillMaxWidth().testTag("submit_ride_report_button")
                        )
                    }
                }
            }

            if (uiState.userState.rideReports.isNotEmpty()) {
                item(key = "saved_ride_reports_header") {
                    Text("Your submitted ride reports", style = MaterialTheme.typography.titleSmall)
                }
                items(uiState.userState.rideReports, key = { it.id }) { rep ->
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = "${rep.kind.replaceFirstChar { it.uppercase() }} · ${rep.routeName.ifBlank { "General" }}",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(rep.description, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ReportIssueScreen(
    uiState: MoryonUiState,
    onSubmit: (routeId: String?, routeName: String, category: String, message: String) -> Unit,
    onBack: () -> Unit
) {
    var selectedRouteId by remember { mutableStateOf<String?>(null) }
    var category by remember { mutableStateOf("wrong_route") }
    var message by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Report a route issue",
            subtitle = "Help keep Marinduque route and fare data accurate",
            onBack = onBack
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "issue_form") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Route", style = MaterialTheme.typography.labelMedium)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            item {
                                FilterChip(
                                    selected = selectedRouteId == null,
                                    onClick = { selectedRouteId = null },
                                    label = { Text("General") }
                                )
                            }
                            items(uiState.routes, key = { it.id }) { route ->
                                FilterChip(
                                    selected = selectedRouteId == route.id,
                                    onClick = { selectedRouteId = route.id },
                                    label = { Text(route.code) }
                                )
                            }
                        }

                        Text("Category", style = MaterialTheme.typography.labelMedium)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            val cats = listOf(
                                "wrong_route" to "Wrong route",
                                "missing_route" to "Missing route",
                                "suggestion" to "Suggestion",
                                "bug" to "App bug",
                                "other" to "Other"
                            )
                            items(cats, key = { it.first }) { (key, label) ->
                                FilterChip(
                                    selected = category == key,
                                    onClick = { category = key },
                                    label = { Text(label) }
                                )
                            }
                        }

                        OutlinedTextField(
                            value = message,
                            onValueChange = { message = it },
                            label = { Text("Message (required)") },
                            placeholder = { Text("Describe the route change, fare update, or issue...") },
                            minLines = 3,
                            modifier = Modifier.fillMaxWidth().testTag("route_issue_message")
                        )

                        CrimsonGradientButton(
                            text = "Send report",
                            enabled = message.trim().length >= 5,
                            onClick = {
                                val rName = uiState.routes.firstOrNull { it.id == selectedRouteId }?.name ?: "General"
                                onSubmit(selectedRouteId, rName, category, message)
                                message = ""
                            },
                            modifier = Modifier.fillMaxWidth().testTag("submit_issue_button")
                        )
                    }
                }
            }

            if (uiState.userState.routeIssueReports.isNotEmpty()) {
                item(key = "issue_history_title") {
                    Text("Submitted route issues", style = MaterialTheme.typography.titleSmall)
                }
                items(uiState.userState.routeIssueReports, key = { it.id }) { item ->
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = "${item.routeName} · ${item.category.replace("_", " ").replaceFirstChar { it.uppercase() }}",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(item.message, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun InfoPageScreen(
    topic: String,
    onBack: () -> Unit
) {
    val (title, subtitle, sections) = when (topic) {
        "guidelines" -> Triple(
            "Community guidelines",
            "Keeping Marinduque commuter updates helpful and trustworthy",
            listOf(
                "Share first-hand observations" to "Post route updates, terminal schedules, and observed fares you actually experienced across Boac, Mogpog, Gasan, Buenavista, Santa Cruz, and Torrijos.",
                "Be respectful" to "Keep discussions focused on commuter safety, accuracy, and helping travelers navigate the island.",
                "Protect privacy" to "Do not post personal phone numbers, home addresses, or unverified accusations against individuals."
            )
        )
        "privacy" -> Triple(
            "Privacy & Terms",
            "How MoryonGo handles your local commuter data",
            listOf(
                "Offline-first & device-local" to "Your saved places, bookmarked routes, saved trips, preferences, and reports are stored locally on your device.",
                "Location permission" to "Location access is optional and only used when you tap 'My Location' to center the map and estimate walking distance to the nearest jeepney stop.",
                "Fare & route disclaimers" to "Observed fares and LTFRB distance estimates are guides only. Always confirm route signboards and fares with your jeepney driver."
            )
        )
        "support" -> Triple(
            "Support & Contact",
            "Need help navigating Marinduque?",
            listOf(
                "Ask SANI first" to "Use the built-in SANI assistant on the Map or More tab for instant routes, fares, and nearest stops in English or Filipino.",
                "Report inaccurate routes" to "Use 'Report a route issue' in the More tab whenever a terminal moves or an observed fare changes.",
                "Emergencies" to "MoryonGo is an informational commuter guide, not an emergency hotline. For urgent assistance in the Philippines, dial 911."
            )
        )
        else -> Triple(
            "About MoryonGo",
            "A free commuter navigation project for Marinduque",
            listOf(
                "Built for Marinduque commuters" to "MoryonGo helps commuters discover inter-municipal jeepney routes, plan trips, check observed and estimated fares, and find nearby boarding points across Marinduque.",
                "Open road geometry" to "Place coordinates and road paths are built on OpenStreetMap and OSRM road geometry, paired with an on-device graph-based trip planner and fare calculator.",
                "Independence notice" to "MoryonGo is an independent commuter navigation app and is not affiliated with, authorized by, or an official application of the Provincial Government of Marinduque or the LTFRB."
            )
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(title = title, subtitle = subtitle, onBack = onBack)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(sections) { (heading, body) ->
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(heading, style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = body,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}
