package com.example.ui.more

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.DirectionsBoat
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.TwoWheeler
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.MarinduqueMunicipalityCenters
import com.example.data.MarinduquePlace
import com.example.data.PlaceCategory
import com.example.data.PlaceVerificationStatus
import com.example.data.TerminalType
import com.example.data.TransportAuditLog
import com.example.data.TransportMode
import com.example.data.TransportRouteRecord
import com.example.data.TransportTerminalRecord
import com.example.data.VerificationWorkflowStatus
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.theme.LocalMoryonColors

private val MunicipalitiesList = listOf("Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz")

@Composable
fun AdminTransportManagerPanel(
    uiState: MoryonUiState,
    onSaveRoute: (
        existingId: String?,
        routeCode: String,
        routeName: String,
        transportType: String,
        municipality: String,
        originLocation: String,
        destinationLocation: String,
        stopSequenceCsv: String,
        estimatedDistanceKm: Double,
        estimatedDurationMin: Int,
        operatingSchedule: String,
        operatingStatus: String,
        verificationStatus: String,
        sourceDocumentation: String
    ) -> Unit,
    onUpdateRouteStatus: (
        routeId: String,
        routeCode: String,
        verificationStatus: String,
        operatingStatus: String,
        sourceDocumentation: String
    ) -> Unit,
    onSaveTerminal: (
        existingId: String?,
        terminalName: String,
        terminalType: String,
        municipality: String,
        barangay: String,
        lat: Double,
        lng: Double,
        description: String,
        operatingHours: String,
        verificationStatus: String,
        sourceDocumentation: String
    ) -> Unit,
    onDeleteTerminal: (terminalId: String, terminalName: String) -> Unit,
    onReviewPlaceCorrection: (correctionId: String, approve: Boolean) -> Unit = { _, _ -> },
    onSaveAdminPlace: (
        existingId: String?,
        name: String,
        categoryKey: String,
        municipality: String,
        barangay: String,
        address: String,
        lat: Double,
        lng: Double,
        description: String,
        operatingHours: String,
        contactInfo: String,
        statusKey: String
    ) -> Unit = { _, _, _, _, _, _, _, _, _, _, _, _ -> },
    onDeduplicatePlaces: () -> Unit = {}
) {
    val extra = LocalMoryonColors.current
    var adminSubTab by remember { mutableStateOf("routes") } // "routes", "terminals", "places_qa", "audit"
    var editingRoute by remember { mutableStateOf<TransportRouteRecord?>(null) }
    var showRouteDialog by remember { mutableStateOf(false) }
    var editingTerminal by remember { mutableStateOf<TransportTerminalRecord?>(null) }
    var showTerminalDialog by remember { mutableStateOf(false) }
    var editingPlace by remember { mutableStateOf<MarinduquePlace?>(null) }
    var showPlaceDialog by remember { mutableStateOf(false) }

    if (!uiState.isTransportAdmin) {
        MoryonCard(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.Lock, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Text(
                        text = "Admin Transport Management (Protected)",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                }
                Text(
                    text = "Only authorized MoryonGo transport administrators can create, verify, or deactivate official Jeepney, Tricycle, and Ferry routes and terminals. Commuters can view all verified routes and terminals under the Routes tab.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MoryonCard(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.AdminPanelSettings, contentDescription = null, tint = extra.leaf)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Admin Transport Database Manager",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Manage Jeepney, Tricycle & Ferry routes, terminals, and verification status",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val pendingCorrections = uiState.placeCorrections.count { it.reviewStatus == "pending" }
                    val tabs = listOf(
                        "routes" to "Routes (${uiState.transportRoutes.size})",
                        "terminals" to "Terminals (${uiState.transportTerminals.count { !it.isBundledBaseline }})",
                        "places_qa" to "Places & QA ($pendingCorrections)",
                        "audit" to "Audit Log (${uiState.transportAuditLogs.size})"
                    )
                    items(tabs, key = { it.first }) { (key, label) ->
                        FilterChip(
                            selected = adminSubTab == key,
                            onClick = { adminSubTab = key },
                            label = { Text(label) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.primary,
                                selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                            ),
                            modifier = Modifier.testTag("admin_subtab_$key")
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CrimsonGradientButton(
                        text = "+ Add Route",
                        onClick = {
                            editingRoute = null
                            showRouteDialog = true
                        },
                        modifier = Modifier.weight(1f).testTag("admin_add_route_btn")
                    )
                    OutlinedButton(
                        onClick = {
                            editingTerminal = null
                            showTerminalDialog = true
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f).height(48.dp).testTag("admin_add_terminal_btn")
                    ) {
                        Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Add Terminal")
                    }
                }
            }
        }

        when (adminSubTab) {
            "routes" -> {
                if (uiState.transportRoutes.isEmpty()) {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "No cloud-managed transport routes added yet. Tap '+ Add Route' to register a Jeepney, Tricycle, or Ferry route with verification status.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                } else {
                    uiState.transportRoutes.forEach { rec ->
                        AdminRouteCard(
                            record = rec,
                            onEdit = {
                                editingRoute = rec
                                showRouteDialog = true
                            },
                            onQuickVerify = {
                                onUpdateRouteStatus(
                                    rec.id,
                                    rec.routeCode,
                                    "verified",
                                    "active",
                                    rec.sourceDocumentation.ifBlank { "Verified by MoryonGo Admin" }
                                )
                            },
                            onMarkNeedsUpdate = {
                                onUpdateRouteStatus(
                                    rec.id,
                                    rec.routeCode,
                                    "needs_updating",
                                    rec.operatingStatus,
                                    rec.sourceDocumentation
                                )
                            }
                        )
                    }
                }
            }

            "terminals" -> {
                val cloudTerminals = uiState.transportTerminals.filter { !it.isBundledBaseline }
                if (cloudTerminals.isEmpty()) {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "No custom cloud terminals yet (${uiState.transportTerminals.size} baseline Marinduque stops active). Tap 'Add Terminal' to add a Jeepney terminal, Tricycle TODA stand, or Ferry port.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                } else {
                    cloudTerminals.forEach { term ->
                        AdminTerminalCard(
                            terminal = term,
                            onEdit = {
                                editingTerminal = term
                                showTerminalDialog = true
                            },
                            onDelete = { onDeleteTerminal(term.id, term.terminalName) }
                        )
                    }
                }
            }

            "places_qa" -> {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "Marinduque Places Verification & QA",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Review commuter-submitted place corrections, add verified public establishments, and remove duplicates. Private residences are strictly excluded.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    editingPlace = null
                                    showPlaceDialog = true
                                },
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(44.dp)
                                    .testTag("admin_add_place_btn")
                            ) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Add Place")
                            }
                            OutlinedButton(
                                onClick = onDeduplicatePlaces,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(44.dp)
                                    .testTag("admin_dedup_places_btn")
                            ) {
                                Text("Deduplicate")
                            }
                        }
                    }
                }

                if (uiState.placeCorrections.isEmpty()) {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "No commuter place corrections in queue. Reports submitted from Place Details appear here for Approve / Reject review.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(14.dp)
                        )
                    }
                } else {
                    uiState.placeCorrections.forEach { corr ->
                        MoryonCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = corr.proposedName.ifBlank { corr.placeName },
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.weight(1f)
                                    )
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = when (corr.reviewStatus) {
                                            "approved" -> extra.leafSoft
                                            "rejected" -> MaterialTheme.colorScheme.errorContainer
                                            else -> MaterialTheme.colorScheme.primaryContainer
                                        }
                                    ) {
                                        Text(
                                            text = corr.reviewStatus.uppercase(),
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                                Text(
                                    text = "${corr.issueType.replace("_", " ").uppercase()} · ${corr.municipality} · Submitted ${corr.submittedAt} by ${corr.submittedBy}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                if (corr.proposedAddress.isNotBlank()) {
                                    Text("Address: ${corr.proposedAddress}", style = MaterialTheme.typography.bodySmall)
                                }
                                if (corr.proposedHours.isNotBlank()) {
                                    Text("Hours: ${corr.proposedHours}", style = MaterialTheme.typography.bodySmall)
                                }
                                if (corr.notes.isNotBlank()) {
                                    Text("Notes: ${corr.notes}", style = MaterialTheme.typography.bodySmall)
                                }
                                if (corr.reviewStatus == "pending") {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedButton(
                                            onClick = { onReviewPlaceCorrection(corr.id, true) },
                                            shape = RoundedCornerShape(10.dp),
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(40.dp)
                                                .testTag("approve_corr_${corr.id}")
                                        ) {
                                            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = extra.leaf, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text("Approve & Verify", color = extra.leaf)
                                        }
                                        OutlinedButton(
                                            onClick = { onReviewPlaceCorrection(corr.id, false) },
                                            shape = RoundedCornerShape(10.dp),
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(40.dp)
                                                .testTag("reject_corr_${corr.id}")
                                        ) {
                                            Text("Reject", color = MaterialTheme.colorScheme.error)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (uiState.adminPlaces.isNotEmpty()) {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = "Admin Verified Places (${uiState.adminPlaces.size})",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                            uiState.adminPlaces.forEach { pl ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(pl.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                        Text(
                                            text = "${pl.category.titleEn} · ${pl.municipality} · ${pl.verificationStatus.labelEn}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(
                                        onClick = {
                                            editingPlace = pl
                                            showPlaceDialog = true
                                        },
                                        modifier = Modifier.size(36.dp)
                                    ) {
                                        Icon(Icons.Default.Edit, contentDescription = "Edit place", modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            "audit" -> {
                if (uiState.transportAuditLogs.isEmpty()) {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "No admin audit records yet. Every route and terminal create/update/verify action is logged here.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                } else {
                    MoryonCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(Icons.Default.History, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                Text("Admin Audit Trail", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            }
                            uiState.transportAuditLogs.take(25).forEachIndexed { idx, log ->
                                if (idx > 0) HorizontalDivider(color = extra.line)
                                AuditLogRow(log)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showRouteDialog) {
        AdminRouteEditorDialog(
            initial = editingRoute,
            onDismiss = { showRouteDialog = false },
            onSave = { code, name, mode, muni, orig, dest, stops, dist, dur, sched, opSt, verSt, src ->
                onSaveRoute(editingRoute?.id, code, name, mode, muni, orig, dest, stops, dist, dur, sched, opSt, verSt, src)
                showRouteDialog = false
            }
        )
    }

    if (showTerminalDialog) {
        AdminTerminalEditorDialog(
            initial = editingTerminal,
            onDismiss = { showTerminalDialog = false },
            onSave = { name, type, muni, brgy, lat, lng, desc, hours, verSt, src ->
                onSaveTerminal(editingTerminal?.id, name, type, muni, brgy, lat, lng, desc, hours, verSt, src)
                showTerminalDialog = false
            }
        )
    }

    if (showPlaceDialog) {
        AdminPlaceEditorDialog(
            initial = editingPlace,
            onDismiss = { showPlaceDialog = false },
            onSave = { name, catKey, muni, brgy, addr, lat, lng, desc, hours, contact, statusKey ->
                onSaveAdminPlace(editingPlace?.id, name, catKey, muni, brgy, addr, lat, lng, desc, hours, contact, statusKey)
                showPlaceDialog = false
            }
        )
    }
}

@Composable
private fun AdminPlaceEditorDialog(
    initial: MarinduquePlace?,
    onDismiss: () -> Unit,
    onSave: (
        name: String,
        categoryKey: String,
        municipality: String,
        barangay: String,
        address: String,
        lat: Double,
        lng: Double,
        description: String,
        operatingHours: String,
        contactInfo: String,
        statusKey: String
    ) -> Unit
) {
    var name by remember { mutableStateOf(initial?.name.orEmpty()) }
    var categoryKey by remember { mutableStateOf(initial?.categoryKey ?: PlaceCategory.GOVERNMENT.key) }
    var municipality by remember { mutableStateOf(initial?.municipality?.ifBlank { "Boac" } ?: "Boac") }
    var barangay by remember { mutableStateOf(initial?.barangay.orEmpty()) }
    var address by remember { mutableStateOf(initial?.address.orEmpty()) }
    val defCenter = MarinduqueMunicipalityCenters.centers[municipality] ?: (13.4466 to 121.8417)
    var latStr by remember { mutableStateOf((initial?.lat ?: defCenter.first).toString()) }
    var lngStr by remember { mutableStateOf((initial?.lng ?: defCenter.second).toString()) }
    var description by remember { mutableStateOf(initial?.description.orEmpty()) }
    var hours by remember { mutableStateOf(initial?.operatingHours.orEmpty()) }
    var contact by remember { mutableStateOf(initial?.contactInfo.orEmpty()) }
    var statusKey by remember { mutableStateOf(initial?.verificationStatusKey ?: PlaceVerificationStatus.VERIFIED.key) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Add Verified Public Place" else "Edit Public Place", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Public Place / Establishment Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(PlaceCategory.entries, key = { it.key }) { cat ->
                        FilterChip(selected = categoryKey == cat.key, onClick = { categoryKey = cat.key }, label = { Text(cat.titleEn) })
                    }
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(MunicipalitiesList, key = { it }) { m ->
                        FilterChip(
                            selected = municipality == m,
                            onClick = {
                                municipality = m
                                if (initial == null) {
                                    val c = MarinduqueMunicipalityCenters.centers[m]
                                    if (c != null) {
                                        latStr = c.first.toString()
                                        lngStr = c.second.toString()
                                    }
                                }
                            },
                            label = { Text(m) }
                        )
                    }
                }
                OutlinedTextField(value = barangay, onValueChange = { barangay = it }, label = { Text("Barangay") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = address, onValueChange = { address = it }, label = { Text("Street / Address") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = latStr,
                        onValueChange = { latStr = it },
                        label = { Text("Latitude") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = lngStr,
                        onValueChange = { lngStr = it },
                        label = { Text("Longitude") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(value = hours, onValueChange = { hours = it }, label = { Text("Operating Hours (verified only)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = contact, onValueChange = { contact = it }, label = { Text("Public Business Contact (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = description, onValueChange = { description = it }, label = { Text("Description") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(PlaceVerificationStatus.entries, key = { it.key }) { st ->
                        FilterChip(selected = statusKey == st.key, onClick = { statusKey = st.key }, label = { Text(st.labelEn) })
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val lat = latStr.toDoubleOrNull() ?: defCenter.first
                    val lng = lngStr.toDoubleOrNull() ?: defCenter.second
                    if (name.trim().isNotEmpty()) {
                        onSave(name, categoryKey, municipality, barangay, address, lat, lng, description, hours, contact, statusKey)
                    }
                }
            ) { Text("Save Place") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun AdminRouteCard(
    record: TransportRouteRecord,
    onEdit: () -> Unit,
    onQuickVerify: () -> Unit,
    onMarkNeedsUpdate: () -> Unit
) {
    val extra = LocalMoryonColors.current
    val mode = TransportMode.fromKey(record.transportType)
    val ver = VerificationWorkflowStatus.fromKey(record.verificationStatus)
    val badgeColor = when (ver) {
        VerificationWorkflowStatus.VERIFIED -> extra.leaf
        VerificationWorkflowStatus.PENDING_VERIFICATION, VerificationWorkflowStatus.NEEDS_UPDATING -> Color(0xFFD97706)
        VerificationWorkflowStatus.REJECTED, VerificationWorkflowStatus.INACTIVE -> Color(0xFFDC2626)
        VerificationWorkflowStatus.DRAFT -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                    ) {
                        Text(
                            text = "${record.routeCode} · ${mode.label}",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = badgeColor.copy(alpha = 0.14f)
                    ) {
                        Text(
                            text = ver.label,
                            style = MaterialTheme.typography.labelSmall,
                            color = badgeColor,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                }
                IconButton(onClick = onEdit, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Default.Edit, contentDescription = "Edit route", modifier = Modifier.size(18.dp))
                }
            }

            Text(record.routeName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                text = "${record.originLocation} → ${record.destinationLocation} · ${record.municipality}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = if (record.operatingSchedule.isNotBlank()) "Schedule: ${record.operatingSchedule}" else "Schedule: Not yet verified",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            if (record.sourceDocumentation.isNotBlank()) {
                Text(
                    text = "Source: ${record.sourceDocumentation}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (record.verificationStatus != "verified") {
                    OutlinedButton(
                        onClick = onQuickVerify,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.height(38.dp)
                    ) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp), tint = extra.leaf)
                        Spacer(Modifier.width(4.dp))
                        Text("Approve & Verify", style = MaterialTheme.typography.labelMedium)
                    }
                }
                if (record.verificationStatus != "needs_updating") {
                    TextButton(onClick = onMarkNeedsUpdate) {
                        Text("Flag Needs Update", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminTerminalCard(
    terminal: TransportTerminalRecord,
    onEdit: () -> Unit,
    onDelete: () -> Unit
) {
    MoryonCard(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Icon(Icons.Default.Place, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Column(modifier = Modifier.weight(1f)) {
                Text(terminal.terminalName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Text(
                    text = "${TerminalType.fromKey(terminal.terminalType).label} · ${terminal.municipality} (${VerificationWorkflowStatus.fromKey(terminal.verificationStatus).label})",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "%.4f, %.4f".format(terminal.lat, terminal.lng),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            IconButton(onClick = onEdit) {
                Icon(Icons.Default.Edit, contentDescription = "Edit terminal", modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Default.DeleteOutline, contentDescription = "Delete terminal", modifier = Modifier.size(18.dp))
            }
        }
    }
}

@Composable
private fun AuditLogRow(log: TransportAuditLog) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = log.summary,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium
        )
        Text(
            text = "${log.actorName} · ${log.action.uppercase()} (${log.entityType}) · ${log.createdAt.take(19).replace("T", " ")}",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun AdminRouteEditorDialog(
    initial: TransportRouteRecord?,
    onDismiss: () -> Unit,
    onSave: (
        routeCode: String,
        routeName: String,
        transportType: String,
        municipality: String,
        originLocation: String,
        destinationLocation: String,
        stopSequenceCsv: String,
        estimatedDistanceKm: Double,
        estimatedDurationMin: Int,
        operatingSchedule: String,
        operatingStatus: String,
        verificationStatus: String,
        sourceDocumentation: String
    ) -> Unit
) {
    var routeCode by remember { mutableStateOf(initial?.routeCode ?: "MRQ-J") }
    var routeName by remember { mutableStateOf(initial?.routeName ?: "") }
    var transportType by remember { mutableStateOf(initial?.transportType ?: "jeepney") }
    var municipality by remember { mutableStateOf(initial?.municipality ?: "Boac") }
    var origin by remember { mutableStateOf(initial?.originLocation ?: "") }
    var destination by remember { mutableStateOf(initial?.destinationLocation ?: "") }
    var stopSeq by remember { mutableStateOf(initial?.stopSequence?.joinToString(", ") ?: "") }
    var distKm by remember { mutableStateOf(if ((initial?.estimatedDistanceKm ?: 0.0) > 0.0) initial!!.estimatedDistanceKm.toString() else "10.0") }
    var durMin by remember { mutableStateOf(if ((initial?.estimatedDurationMin ?: 0) > 0) initial!!.estimatedDurationMin.toString() else "30") }
    var schedule by remember { mutableStateOf(initial?.operatingSchedule ?: "") }
    var opStatus by remember { mutableStateOf(initial?.operatingStatus ?: "active") }
    var verStatus by remember { mutableStateOf(initial?.verificationStatus ?: "pending_verification") }
    var sourceDoc by remember { mutableStateOf(initial?.sourceDocumentation ?: "") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Register Transport Route" else "Edit Route ${initial.routeCode}") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("MODE (JEEPNEY, TRICYCLE, OR FERRY ONLY)", style = MaterialTheme.typography.labelSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TransportMode.entries.forEach { mode ->
                        val icon = when (mode) {
                            TransportMode.JEEPNEY -> Icons.Default.DirectionsBus
                            TransportMode.TRICYCLE -> Icons.Default.TwoWheeler
                            TransportMode.FERRY -> Icons.Default.DirectionsBoat
                        }
                        FilterChip(
                            selected = transportType == mode.key,
                            onClick = { transportType = mode.key },
                            leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(14.dp)) },
                            label = { Text(mode.label, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
                OutlinedTextField(value = routeCode, onValueChange = { routeCode = it }, label = { Text("Route Code (e.g. MRQ-F01)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = routeName, onValueChange = { routeName = it }, label = { Text("Route Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(MunicipalitiesList + "Province-wide") { m ->
                        FilterChip(selected = municipality == m, onClick = { municipality = m }, label = { Text(m, style = MaterialTheme.typography.labelSmall) })
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = origin, onValueChange = { origin = it }, label = { Text("Origin") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = destination, onValueChange = { destination = it }, label = { Text("Destination") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = stopSeq, onValueChange = { stopSeq = it }, label = { Text("Stops (comma-separated)") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = distKm, onValueChange = { distKm = it }, label = { Text("Est. km") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = durMin, onValueChange = { durMin = it }, label = { Text("Est. min") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = schedule, onValueChange = { schedule = it }, label = { Text("Verified Schedule (leave blank if unverified)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = sourceDoc, onValueChange = { sourceDoc = it }, label = { Text("Source / Verification Notes") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Text("VERIFICATION STATUS", style = MaterialTheme.typography.labelSmall)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(VerificationWorkflowStatus.entries) { st ->
                        FilterChip(selected = verStatus == st.key, onClick = { verStatus = st.key }, label = { Text(st.label, style = MaterialTheme.typography.labelSmall) })
                    }
                }
                Text("OPERATING STATUS", style = MaterialTheme.typography.labelSmall)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(listOf("active", "seasonal", "suspended", "inactive")) { op ->
                        FilterChip(selected = opStatus == op, onClick = { opStatus = op }, label = { Text(op.replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.labelSmall) })
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = routeCode.trim().isNotEmpty() && routeName.trim().length >= 3,
                onClick = {
                    onSave(
                        routeCode, routeName, transportType, municipality, origin, destination,
                        stopSeq, distKm.toDoubleOrNull() ?: 0.0, durMin.toIntOrNull() ?: 0,
                        schedule, opStatus, verStatus, sourceDoc
                    )
                }
            ) { Text("Save Route") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun AdminTerminalEditorDialog(
    initial: TransportTerminalRecord?,
    onDismiss: () -> Unit,
    onSave: (
        terminalName: String,
        terminalType: String,
        municipality: String,
        barangay: String,
        lat: Double,
        lng: Double,
        description: String,
        operatingHours: String,
        verificationStatus: String,
        sourceDocumentation: String
    ) -> Unit
) {
    var name by remember { mutableStateOf(initial?.terminalName ?: "") }
    var type by remember { mutableStateOf(initial?.terminalType ?: "jeepney_terminal") }
    var municipality by remember { mutableStateOf(initial?.municipality ?: "Boac") }
    var barangay by remember { mutableStateOf(initial?.barangay ?: "") }
    val defaultCenter = MarinduqueMunicipalityCenters.centers[municipality] ?: (13.4466 to 121.8417)
    var latText by remember { mutableStateOf((initial?.lat ?: defaultCenter.first).toString()) }
    var lngText by remember { mutableStateOf((initial?.lng ?: defaultCenter.second).toString()) }
    var desc by remember { mutableStateOf(initial?.description ?: "") }
    var hours by remember { mutableStateOf(initial?.operatingHours ?: "") }
    var verStatus by remember { mutableStateOf(initial?.verificationStatus ?: "verified") }
    var sourceDoc by remember { mutableStateOf(initial?.sourceDocumentation ?: "") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Add Terminal / Port / Boarding Point" else "Edit Terminal") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Terminal / Port Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(TerminalType.entries) { tt ->
                        FilterChip(selected = type == tt.key, onClick = { type = tt.key }, label = { Text(tt.label, style = MaterialTheme.typography.labelSmall) })
                    }
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(MunicipalitiesList) { m ->
                        FilterChip(
                            selected = municipality == m,
                            onClick = {
                                municipality = m
                                if (initial == null) {
                                    MarinduqueMunicipalityCenters.centers[m]?.let { (la, ln) ->
                                        latText = la.toString()
                                        lngText = ln.toString()
                                    }
                                }
                            },
                            label = { Text(m, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
                OutlinedTextField(value = barangay, onValueChange = { barangay = it }, label = { Text("Barangay") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = latText, onValueChange = { latText = it }, label = { Text("Latitude") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = lngText, onValueChange = { lngText = it }, label = { Text("Longitude") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = hours, onValueChange = { hours = it }, label = { Text("Operating Hours (blank if unverified)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Description / Landmarks") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = sourceDoc, onValueChange = { sourceDoc = it }, label = { Text("Verification Source") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(VerificationWorkflowStatus.entries) { st ->
                        FilterChip(selected = verStatus == st.key, onClick = { verStatus = st.key }, label = { Text(st.label, style = MaterialTheme.typography.labelSmall) })
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = name.trim().length >= 2,
                onClick = {
                    val la = latText.toDoubleOrNull() ?: defaultCenter.first
                    val ln = lngText.toDoubleOrNull() ?: defaultCenter.second
                    onSave(name, type, municipality, barangay, la, ln, desc, hours, verStatus, sourceDoc)
                }
            ) { Text("Save Terminal") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
