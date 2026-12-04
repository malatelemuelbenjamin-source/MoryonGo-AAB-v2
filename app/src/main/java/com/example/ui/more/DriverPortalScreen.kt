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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Commute
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.LocationCity
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.TwoWheeler
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.data.DriverProfile
import com.example.data.MarinduqueBarangay
import com.example.data.MarinduqueDirectory
import com.example.data.TransitRoute
import com.example.domain.GeoMath
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.components.MoryonSubHeader
import com.example.ui.theme.LocalMoryonColors

@Composable
fun DriverPortalScreen(
    uiState: MoryonUiState,
    onBack: () -> Unit,
    onSaveDriverProfile: (
        driverName: String,
        vehicleType: String,
        bodyNumber: String,
        plateNumber: String,
        municipality: String,
        routeOrToda: String
    ) -> Unit,
    onDeactivateDriver: () -> Unit,
    onPublishRouteFare: (routeId: String, fareRegular: Double, note: String, vehicleType: String) -> Unit,
    onPublishBarangayFare: (barangayId: String, fareRegular: Double, note: String, vehicleType: String) -> Unit,
    onDeletePublishedFare: (reportId: String) -> Unit
) {
    val extra = LocalMoryonColors.current
    val driver = uiState.driverProfile
    val currentUid = uiState.userState.profile.uid

    var isEditingProfile by remember(driver) { mutableStateOf(driver == null) }
    var showPublishMode by remember { mutableStateOf<String?>(null) } // "barangay" or "route"
    var showDeactivateConfirm by remember { mutableStateOf(false) }

    val myPublishedFares = remember(uiState.fareReports, currentUid) {
        uiState.fareReports.filter { it.authorId == currentUid }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
    ) {
        MoryonSubHeader(
            title = "Driver Portal",
            subtitle = "Jeepney, Tricycle & Ferry official fare publishing",
            onBack = onBack
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (driver == null || isEditingProfile) {
                item(key = "driver_registration_form") {
                    DriverRegistrationCard(
                        existingProfile = driver,
                        defaultName = uiState.userState.profile.name,
                        onSave = { name, vehicle, body, plate, muni, routeOrToda ->
                            onSaveDriverProfile(name, vehicle, body, plate, muni, routeOrToda)
                            isEditingProfile = false
                        },
                        onCancelEdit = if (driver != null) {
                            { isEditingProfile = false }
                        } else null
                    )
                }
            } else {
                // Active Verified Driver Identity Card
                item(key = "driver_identity_card") {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Surface(
                                    shape = CircleShape,
                                    color = extra.leafSoft,
                                    modifier = Modifier.size(46.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(
                                            imageVector = when (driver.vehicleType) {
                                                "tricycle" -> Icons.Default.TwoWheeler
                                                "ferry" -> Icons.Default.DirectionsBoat
                                                else -> Icons.Default.Commute
                                            },
                                            contentDescription = null,
                                            tint = extra.leaf,
                                            modifier = Modifier.size(24.dp)
                                        )
                                    }
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Verified,
                                            contentDescription = null,
                                            tint = extra.leaf,
                                            modifier = Modifier.size(15.dp)
                                        )
                                        Text(
                                            text = "ACTIVE DRIVER",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = extra.leaf
                                        )
                                        VehicleModeBadge(vehicleType = driver.vehicleType)
                                    }
                                    Text(
                                        text = driver.driverName,
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        text = buildString {
                                            append("Body / TODA #${driver.bodyNumber}")
                                            if (driver.plateNumber.isNotBlank()) append(" · Plate ${driver.plateNumber}")
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }

                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    Text(
                                        text = "${driver.municipality}, Marinduque",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                    Text(
                                        text = driver.routeOrToda,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = { isEditingProfile = true },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(48.dp)
                                        .testTag("driver_edit_profile_button")
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Edit,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text("Edit vehicle", style = MaterialTheme.typography.labelMedium)
                                }
                                OutlinedButton(
                                    onClick = { showDeactivateConfirm = true },
                                    shape = RoundedCornerShape(12.dp),
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.4f)),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(48.dp)
                                        .testTag("driver_leave_mode_button")
                                ) {
                                    Text(
                                        text = "Leave driver mode",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }
                    }
                }

                // Publish Official Fare Actions
                item(key = "driver_publish_actions") {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Publish official fare", style = MaterialTheme.typography.titleMedium)
                            Text(
                                text = "Commuters can only read fares. Publish real regular fares for any of Marinduque's 218 barangays or 9 Jeepney corridors — 20% Student/Senior/PWD discounts are calculated automatically.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )

                            CrimsonGradientButton(
                                text = "Publish Barangay Fare (218 Barangays)",
                                onClick = { showPublishMode = "barangay" },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("driver_publish_barangay_fare_button")
                            )

                            OutlinedButton(
                                onClick = { showPublishMode = "route" },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .testTag("driver_publish_route_fare_button")
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Route,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(Modifier.width(8.dp))
                                Text("Publish Jeepney Route Fare (${uiState.routes.size} Routes)")
                            }
                        }
                    }
                }

                // My Published Fares List
                item(key = "driver_published_header") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "My published fares (${myPublishedFares.size})",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Live in Fare Guide",
                            style = MaterialTheme.typography.labelSmall,
                            color = extra.leaf
                        )
                    }
                }

                if (myPublishedFares.isEmpty()) {
                    item(key = "driver_empty_fares") {
                        MoryonCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(22.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Payments,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(30.dp)
                                )
                                Text(
                                    text = "No fares published yet",
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Text(
                                    text = "Use the buttons above to publish official Jeepney, Tricycle, or Ferry fares for your route or barangays.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center
                                )
                            }
                        }
                    }
                } else {
                    items(myPublishedFares, key = { it.id }) { report ->
                        val discounted = GeoMath.applyObservedFare(report.fareRegular, "discounted")
                        MoryonCard(modifier = Modifier.fillMaxWidth()) {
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
                                        VehicleModeBadge(vehicleType = report.vehicleType)
                                        Text(
                                            text = report.routeCode,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                    Text(
                                        text = report.routeName,
                                        style = MaterialTheme.typography.titleSmall,
                                        modifier = Modifier.padding(top = 3.dp)
                                    )
                                    if (report.note.isNotBlank()) {
                                        Text(
                                            text = report.note,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    Text(
                                        text = "Regular ${GeoMath.formatPeso(report.fareRegular)} · 20% off ${discounted?.let { GeoMath.formatPeso(it) } ?: "—"}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = extra.leaf,
                                        modifier = Modifier.padding(top = 2.dp)
                                    )
                                }
                                IconButton(
                                    onClick = { onDeletePublishedFare(report.id) },
                                    modifier = Modifier
                                        .size(48.dp)
                                        .testTag("driver_delete_fare_${report.id}")
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.DeleteOutline,
                                        contentDescription = "Delete published fare",
                                        tint = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showPublishMode != null && driver != null) {
        DriverPublishFareDialog(
            mode = showPublishMode!!,
            driver = driver,
            routes = uiState.routes,
            onDismiss = { showPublishMode = null },
            onPublishBarangay = { barangayId, fareRegular, note, vehicleType ->
                showPublishMode = null
                onPublishBarangayFare(barangayId, fareRegular, note, vehicleType)
            },
            onPublishRoute = { routeId, fareRegular, note, vehicleType ->
                showPublishMode = null
                onPublishRouteFare(routeId, fareRegular, note, vehicleType)
            }
        )
    }

    if (showDeactivateConfirm) {
        AlertDialog(
            onDismissRequest = { showDeactivateConfirm = false },
            title = { Text("Leave Driver Mode?") },
            text = {
                Text("Your driver profile will be removed and your account will return to read-only Commuter mode. You can re-register anytime.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showDeactivateConfirm = false
                        onDeactivateDriver()
                    }
                ) {
                    Text("Leave", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeactivateConfirm = false }) {
                    Text("Cancel")
                }
            }
        )
    }
}

@Composable
private fun DriverRegistrationCard(
    existingProfile: DriverProfile?,
    defaultName: String,
    onSave: (
        driverName: String,
        vehicleType: String,
        bodyNumber: String,
        plateNumber: String,
        municipality: String,
        routeOrToda: String
    ) -> Unit,
    onCancelEdit: (() -> Unit)?
) {
    val extra = LocalMoryonColors.current
    var driverName by remember(existingProfile) {
        mutableStateOf(existingProfile?.driverName?.ifBlank { defaultName } ?: defaultName)
    }
    var vehicleType by remember(existingProfile) {
        mutableStateOf(existingProfile?.vehicleType ?: "jeepney")
    }
    var bodyNumber by remember(existingProfile) {
        mutableStateOf(existingProfile?.bodyNumber ?: "")
    }
    var plateNumber by remember(existingProfile) {
        mutableStateOf(existingProfile?.plateNumber ?: "")
    }
    var municipality by remember(existingProfile) {
        mutableStateOf(existingProfile?.municipality ?: "Boac")
    }
    var routeOrToda by remember(existingProfile) {
        mutableStateOf(existingProfile?.routeOrToda ?: "")
    }

    val municipalities = remember { listOf("Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos") }
    val canSubmit = driverName.trim().isNotEmpty() && bodyNumber.trim().isNotEmpty() && routeOrToda.trim().isNotEmpty()

    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.Badge,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(22.dp)
                )
                Column {
                    Text(
                        text = if (existingProfile == null) "Register as a Marinduque Driver" else "Update Driver Vehicle Profile",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "Strictly for Jeepney, Tricycle & Ferry operators only. Registered operators unlock official fare publishing.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Text(
                text = "SELECT TRANSPORT MODE (JEEPNEY, TRICYCLE OR FERRY)",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                VehicleChoiceTile(
                    title = "Jeepney",
                    subtitle = "Town & island routes",
                    icon = Icons.Default.Commute,
                    selected = vehicleType == "jeepney",
                    onClick = { vehicleType = "jeepney" },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("driver_vehicle_jeepney")
                )
                VehicleChoiceTile(
                    title = "Tricycle",
                    subtitle = "Barangay & TODA",
                    icon = Icons.Default.TwoWheeler,
                    selected = vehicleType == "tricycle",
                    onClick = { vehicleType = "tricycle" },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("driver_vehicle_tricycle")
                )
                VehicleChoiceTile(
                    title = "Ferry",
                    subtitle = "Port & sea crossings",
                    icon = Icons.Default.DirectionsBoat,
                    selected = vehicleType == "ferry",
                    onClick = { vehicleType = "ferry" },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("driver_vehicle_ferry")
                )
            }

            OutlinedTextField(
                value = driverName,
                onValueChange = { driverName = it },
                label = { Text("Driver name") },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("driver_name_input")
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = bodyNumber,
                    onValueChange = { bodyNumber = it },
                    label = {
                        Text(
                            when (vehicleType) {
                                "tricycle" -> "TODA / Body # *"
                                "ferry" -> "Vessel / Ferry # *"
                                else -> "Jeepney Body # *"
                            }
                        )
                    },
                    placeholder = {
                        Text(
                            when (vehicleType) {
                                "tricycle" -> "TODA-12"
                                "ferry" -> "MV-MRQ01"
                                else -> "MRQ-104"
                            }
                        )
                    },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("driver_body_number_input")
                )
                OutlinedTextField(
                    value = plateNumber,
                    onValueChange = { plateNumber = it },
                    label = { Text("Plate / Registry #") },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("driver_plate_input")
                )
            }

            Text(
                text = "OPERATING MUNICIPALITY",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(municipalities, key = { it }) { muni ->
                    FilterChip(
                        selected = municipality == muni,
                        onClick = { municipality = muni },
                        label = { Text(muni, style = MaterialTheme.typography.labelMedium) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                        ),
                        modifier = Modifier.testTag("driver_muni_$muni")
                    )
                }
            }

            OutlinedTextField(
                value = routeOrToda,
                onValueChange = { routeOrToda = it },
                label = {
                    Text(
                        when (vehicleType) {
                            "tricycle" -> "TODA Association / Terminal *"
                            "ferry" -> "Primary Port / Ferry Route *"
                            else -> "Primary Jeepney Route *"
                        }
                    )
                },
                placeholder = {
                    Text(
                        when (vehicleType) {
                            "tricycle" -> "e.g. Boac Public Market TODA"
                            "ferry" -> "e.g. Balanacan Port – Dalahican"
                            else -> "e.g. Balanacan Port – Boac"
                        }
                    )
                },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("driver_route_toda_input")
            )

            HorizontalDivider(color = extra.line)

            CrimsonGradientButton(
                text = if (existingProfile == null) {
                    when (vehicleType) {
                        "tricycle" -> "Register as Tricycle Driver"
                        "ferry" -> "Register as Ferry Operator"
                        else -> "Register as Jeepney Driver"
                    }
                } else {
                    "Save driver profile"
                },
                enabled = canSubmit,
                onClick = {
                    onSave(driverName, vehicleType, bodyNumber, plateNumber, municipality, routeOrToda)
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("driver_register_submit_button")
            )

            if (onCancelEdit != null) {
                TextButton(
                    onClick = onCancelEdit,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Cancel")
                }
            }
        }
    }
}

@Composable
private fun VehicleChoiceTile(
    title: String,
    subtitle: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val extra = LocalMoryonColors.current
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(14.dp),
        color = if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.12f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
        border = BorderStroke(
            width = if (selected) 2.dp else 1.dp,
            color = if (selected) MaterialTheme.colorScheme.primary else extra.line
        ),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(24.dp)
                )
                if (selected) {
                    Icon(
                        imageVector = Icons.Default.CheckCircle,
                        contentDescription = "Selected",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun DriverPublishFareDialog(
    mode: String, // "barangay" or "route"
    driver: DriverProfile,
    routes: List<TransitRoute>,
    onDismiss: () -> Unit,
    onPublishBarangay: (barangayId: String, fareRegular: Double, note: String, vehicleType: String) -> Unit,
    onPublishRoute: (routeId: String, fareRegular: Double, note: String, vehicleType: String) -> Unit
) {
    val extra = LocalMoryonColors.current
    var vehicleType by remember(driver) {
        mutableStateOf(if (mode == "route") "jeepney" else driver.vehicleType)
    }
    var selectedMuni by remember(driver) { mutableStateOf(driver.municipality) }
    var brgyQuery by remember { mutableStateOf("") }
    var selectedBarangay by remember {
        mutableStateOf<MarinduqueBarangay?>(
            MarinduqueDirectory.municipalities.firstOrNull { it.name == driver.municipality }?.barangays?.firstOrNull()
                ?: MarinduqueDirectory.allBarangays.firstOrNull()
        )
    }
    var selectedRouteId by remember { mutableStateOf(routes.firstOrNull()?.id.orEmpty()) }
    var fareInput by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    val matchingBarangays = remember(selectedMuni, brgyQuery) {
        val q = brgyQuery.trim().lowercase()
        val muniObj = MarinduqueDirectory.municipalities.firstOrNull { it.name == selectedMuni }
        val pool = muniObj?.barangays ?: MarinduqueDirectory.allBarangays
        if (q.isEmpty()) pool else pool.filter { it.name.lowercase().contains(q) }
    }

    val parsedFare = fareInput.trim().toDoubleOrNull()
    val validFare = parsedFare != null && parsedFare > 0.0 && parsedFare <= 5000.0
    val canPublish = validFare && (if (mode == "barangay") selectedBarangay != null else selectedRouteId.isNotBlank())

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = if (mode == "barangay") "Publish Official Barangay Fare" else "Publish Official Jeepney Route Fare",
                style = MaterialTheme.typography.titleLarge
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                // Strictly Jeepney, Tricycle, or Ferry mode selector
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(
                        listOf("jeepney" to "Jeepney", "tricycle" to "Tricycle", "ferry" to "Ferry"),
                        key = { it.first }
                    ) { (key, label) ->
                        FilterChip(
                            selected = vehicleType == key,
                            onClick = { vehicleType = key },
                            leadingIcon = {
                                Icon(
                                    imageVector = when (key) {
                                        "tricycle" -> Icons.Default.TwoWheeler
                                        "ferry" -> Icons.Default.DirectionsBoat
                                        else -> Icons.Default.Commute
                                    },
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                            },
                            label = { Text(label, style = MaterialTheme.typography.labelMedium) },
                            modifier = Modifier.testTag("publish_mode_$key")
                        )
                    }
                }

                if (mode == "barangay") {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(MarinduqueDirectory.municipalities, key = { it.name }) { muni ->
                            FilterChip(
                                selected = selectedMuni == muni.name,
                                onClick = {
                                    selectedMuni = muni.name
                                    selectedBarangay = muni.barangays.firstOrNull()
                                },
                                label = { Text(muni.name, style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }

                    OutlinedTextField(
                        value = brgyQuery,
                        onValueChange = { brgyQuery = it },
                        placeholder = { Text("Filter barangays in $selectedMuni...", style = MaterialTheme.typography.bodySmall) },
                        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        trailingIcon = {
                            if (brgyQuery.isNotEmpty()) {
                                IconButton(onClick = { brgyQuery = "" }) {
                                    Icon(Icons.Default.Clear, contentDescription = "Clear", modifier = Modifier.size(18.dp))
                                }
                            }
                        },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("driver_publish_brgy_search")
                    )

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        border = BorderStroke(1.dp, extra.line),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 150.dp)
                    ) {
                        LazyColumn(
                            contentPadding = PaddingValues(6.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            items(matchingBarangays, key = { it.id }) { brgy ->
                                val chosen = selectedBarangay?.id == brgy.id
                                Surface(
                                    onClick = { selectedBarangay = brgy },
                                    shape = RoundedCornerShape(8.dp),
                                    color = if (chosen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.LocationCity,
                                            contentDescription = null,
                                            tint = if (chosen) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = "Brgy. ${brgy.name}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (chosen) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                                        )
                                    }
                                }
                            }
                        }
                    }

                    selectedBarangay?.let {
                        Text(
                            text = "Selected: Brgy. ${it.name}, ${it.municipality}",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(routes, key = { it.id }) { route ->
                            FilterChip(
                                selected = selectedRouteId == route.id,
                                onClick = { selectedRouteId = route.id },
                                label = { Text(route.code, style = MaterialTheme.typography.labelSmall) }
                            )
                        }
                    }
                    routes.firstOrNull { it.id == selectedRouteId }?.let { chosen ->
                        Text(
                            text = chosen.name,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }

                OutlinedTextField(
                    value = fareInput,
                    onValueChange = { next ->
                        if (next.all { it.isDigit() || it == '.' }) fareInput = next
                    },
                    label = { Text("Official regular fare (PHP)") },
                    prefix = { Text("₱") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("driver_publish_fare_amount")
                )

                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Terminal / origin note (optional)") },
                    placeholder = { Text("e.g. From Boac Public Market TODA") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("driver_publish_fare_note")
                )
            }
        },
        confirmButton = {
            CrimsonGradientButton(
                text = "Publish",
                enabled = canPublish,
                onClick = {
                    if (parsedFare != null) {
                        if (mode == "barangay") {
                            selectedBarangay?.let {
                                onPublishBarangay(it.id, parsedFare, note, vehicleType)
                            }
                        } else {
                            onPublishRoute(selectedRouteId, parsedFare, note, vehicleType)
                        }
                    }
                },
                modifier = Modifier
                    .width(110.dp)
                    .testTag("driver_publish_submit_button")
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
