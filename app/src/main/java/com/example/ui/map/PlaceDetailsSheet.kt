package com.example.ui.map

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Navigation
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.MarinduqueDirectory
import com.example.data.MarinduquePlace
import com.example.data.PlaceCategory
import com.example.data.PlaceVerificationStatus
import com.example.ui.components.parseHexColor
import com.example.ui.theme.LocalMoryonColors
import java.util.Locale

@Composable
fun SelectedPlaceBottomCard(
    place: MarinduquePlace,
    isFil: Boolean,
    isSaved: Boolean,
    onViewOnMap: () -> Unit,
    onNavigateHere: () -> Unit,
    onToggleSave: () -> Unit,
    onShare: () -> Unit,
    onReportIssue: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier
) {
    val extra = LocalMoryonColors.current
    val catColor = parseHexColor(place.category.accentHex)
    val statusColors = statusBadgePalette(place.verificationStatus)

    Surface(
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.98f),
        border = BorderStroke(1.dp, extra.line),
        shadowElevation = 6.dp,
        modifier = modifier
            .fillMaxWidth()
            .testTag("selected_place_details_card")
    ) {
        Column(
            modifier = Modifier
                .padding(14.dp)
                .verticalScroll(rememberScrollState())
        ) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(catColor),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = place.category.shortBadge,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = place.name,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = catColor.copy(alpha = 0.14f)
                        ) {
                            Text(
                                text = if (isFil) place.category.titleFil else place.category.titleEn,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = catColor,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = statusColors.first
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                            ) {
                                if (place.verificationStatus == PlaceVerificationStatus.VERIFIED) {
                                    Icon(
                                        imageVector = Icons.Default.Verified,
                                        contentDescription = null,
                                        tint = statusColors.second,
                                        modifier = Modifier.size(12.dp)
                                    )
                                }
                                Text(
                                    text = if (isFil) place.verificationStatus.labelFil else place.verificationStatus.labelEn,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = statusColors.second
                                )
                            }
                        }
                    }
                }
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier
                        .size(36.dp)
                        .testTag("dismiss_place_details_button")
                ) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = if (isFil) "Isara" else "Close"
                    )
                }
            }

            Spacer(Modifier.height(10.dp))

            // Location metadata: Municipality, Barangay, Address & Coordinates
            val townBrgy = buildList {
                if (place.barangay.isNotBlank()) add("Brgy. ${place.barangay}")
                if (place.municipality.isNotBlank()) add("${place.municipality}, Marinduque")
            }.joinToString(" · ")

            if (townBrgy.isNotBlank()) {
                PlaceMetaRow(
                    icon = Icons.Default.LocationOn,
                    text = townBrgy
                )
            }
            if (place.address.isNotBlank()) {
                PlaceMetaRow(
                    icon = Icons.Default.Info,
                    text = place.address
                )
            }
            PlaceMetaRow(
                icon = Icons.Default.MyLocation,
                text = String.format(Locale.US, "%.5f, %.5f", place.lat, place.lng)
            )
            if (place.operatingHours.isNotBlank()) {
                PlaceMetaRow(
                    icon = Icons.Default.Schedule,
                    text = place.operatingHours
                )
            }
            if (place.contactInfo.isNotBlank()) {
                PlaceMetaRow(
                    icon = Icons.Default.Phone,
                    text = place.contactInfo
                )
            }
            if (place.description.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                Text(
                    text = place.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(Modifier.height(8.dp))
            HorizontalDivider(color = extra.line)
            Spacer(Modifier.height(6.dp))

            // Transparent Source & Verification Date line
            val sourceMeta = buildString {
                append(if (isFil) "Pinagmulan: " else "Source: ")
                append(place.dataSource)
                if (!place.lastVerifiedDate.isNullOrBlank()) {
                    append(if (isFil) " · Huling sinuri: " else " · Last verified: ")
                    append(place.lastVerifiedDate)
                }
            }
            Text(
                text = sourceMeta,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(Modifier.height(10.dp))

            // Primary Actions: Navigate here + Center on Map
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onNavigateHere,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .weight(1.2f)
                        .height(48.dp)
                        .testTag("place_navigate_button")
                ) {
                    Icon(Icons.Default.Navigation, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (isFil) "Mag-navigate" else "Navigate here", maxLines = 1)
                }
                OutlinedButton(
                    onClick = onViewOnMap,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("place_view_on_map_button")
                ) {
                    Icon(Icons.Default.MyLocation, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(5.dp))
                    Text(if (isFil) "Tingnan" else "View on map", maxLines = 1)
                }
            }

            Spacer(Modifier.height(8.dp))

            // Secondary Actions: Save to Favorites, Share, Report incorrect info
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                OutlinedButton(
                    onClick = onToggleSave,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("place_save_button")
                ) {
                    Icon(
                        imageVector = if (isSaved) Icons.Default.CheckCircle else Icons.Default.Bookmark,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = if (isSaved) (if (isFil) "Naka-save" else "Saved") else (if (isFil) "I-save" else "Save"),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                OutlinedButton(
                    onClick = onShare,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("place_share_button")
                ) {
                    Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (isFil) "Ibahagi" else "Share", maxLines = 1)
                }
                OutlinedButton(
                    onClick = onReportIssue,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("place_report_button")
                ) {
                    Icon(Icons.Default.Flag, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (isFil) "I-report" else "Report", maxLines = 1)
                }
            }
        }
    }
}

@Composable
private fun PlaceMetaRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    text: String
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.padding(vertical = 2.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(15.dp)
        )
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

@Composable
fun PlaceCorrectionDialog(
    place: MarinduquePlace,
    isFil: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (
        issueType: String,
        proposedName: String,
        proposedAddress: String,
        proposedHours: String,
        proposedContact: String,
        notes: String
    ) -> Unit
) {
    var issueType by remember { mutableStateOf("correction") }
    var proposedName by remember { mutableStateOf(place.name) }
    var proposedAddress by remember { mutableStateOf(place.address) }
    var proposedHours by remember { mutableStateOf(place.operatingHours) }
    var proposedContact by remember { mutableStateOf(place.contactInfo) }
    var notes by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = if (isFil) "Mag-ulat ng Maling Impormasyon" else "Report Incorrect Place Info",
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = if (isFil) {
                        "Susuriin ng admin ang iyong mungkahi bago markahang Beripikado."
                    } else {
                        "Your update enters the admin review queue before being marked Verified."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    listOf(
                        "correction" to (if (isFil) "Itama Info" else "Correction"),
                        "closed_or_inactive" to (if (isFil) "Sarado/Inactive" else "Closed"),
                        "duplicate" to (if (isFil) "Doble" else "Duplicate"),
                        "new_place" to (if (isFil) "Bagong Lugar" else "New Place")
                    ).forEach { (key, label) ->
                        FilterChip(
                            selected = issueType == key,
                            onClick = { issueType = key },
                            label = { Text(label) }
                        )
                    }
                }
                OutlinedTextField(
                    value = proposedName,
                    onValueChange = { proposedName = it },
                    label = { Text(if (isFil) "Tamang Pangalan" else "Correct Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = proposedAddress,
                    onValueChange = { proposedAddress = it },
                    label = { Text(if (isFil) "Address / Barangay" else "Address / Barangay") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = proposedHours,
                    onValueChange = { proposedHours = it },
                    label = { Text(if (isFil) "Oras ng Operasyon (kung alam)" else "Operating Hours (if verified)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = proposedContact,
                    onValueChange = { proposedContact = it },
                    label = { Text(if (isFil) "Public Contact (opsyonal)" else "Public Business Contact (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text(if (isFil) "Karagdagang Tala" else "Notes for reviewer") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSubmit(
                        issueType,
                        proposedName.trim(),
                        proposedAddress.trim(),
                        proposedHours.trim(),
                        proposedContact.trim(),
                        notes.trim()
                    )
                },
                modifier = Modifier.testTag("submit_place_correction_button")
            ) {
                Text(if (isFil) "Isumite" else "Submit Report")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(if (isFil) "Kanselahin" else "Cancel")
            }
        }
    )
}

@Composable
fun PlacesDirectorySheetContent(
    places: List<MarinduquePlace>,
    isFil: Boolean,
    isLoading: Boolean,
    errorMessage: String?,
    onRefreshIslandPlaces: () -> Unit,
    onSelectPlace: (MarinduquePlace) -> Unit
) {
    val extra = LocalMoryonColors.current
    var query by remember { mutableStateOf("") }
    var selectedTown by remember { mutableStateOf("All") }
    var selectedCategory by remember { mutableStateOf<PlaceCategory?>(null) }

    val towns = remember { listOf("All") + MarinduqueDirectory.municipalities.map { it.name } }
    val filtered = remember(places, query, selectedTown, selectedCategory) {
        val q = query.trim().lowercase()
        places.filter { p ->
            (selectedTown == "All" || p.municipality.equals(selectedTown, ignoreCase = true)) &&
                (selectedCategory == null || p.category == selectedCategory) &&
                (q.isEmpty() ||
                    p.name.lowercase().contains(q) ||
                    p.barangay.lowercase().contains(q) ||
                    p.municipality.lowercase().contains(q) ||
                    p.subCategory.lowercase().contains(q) ||
                    p.category.titleEn.lowercase().contains(q))
        }.sortedWith(
            compareByDescending<MarinduquePlace> { it.verificationStatus == PlaceVerificationStatus.VERIFIED }
                .thenBy { it.municipality }
                .thenBy { it.name }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 26.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isFil) "Direktoryo ng mga Lugar sa Marinduque" else "Marinduque Places Directory",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = if (isFil) {
                        "${places.size} pampublikong lugar mula sa beripikadong datos at OSM (walang pribadong bahay)"
                    } else {
                        "${places.size} public places from verified records & OpenStreetMap (no private houses)"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (isLoading) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
            } else {
                IconButton(
                    onClick = onRefreshIslandPlaces,
                    modifier = Modifier.testTag("directory_refresh_places_button")
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = "Load OpenStreetMap places")
                }
            }
        }

        if (!errorMessage.isNullOrBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(
                text = errorMessage,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.error
            )
        }

        Spacer(Modifier.height(10.dp))

        // Directory search bar
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            Icon(Icons.Default.Search, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
            Box(modifier = Modifier.weight(1f)) {
                if (query.isEmpty()) {
                    Text(
                        text = if (isFil) "Maghanap ng kainan, ospital, paaralan, bangko..." else "Filter restaurants, hospitals, schools, banks...",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("directory_search_input")
                )
            }
        }

        Spacer(Modifier.height(8.dp))

        // Municipality filter chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            towns.forEach { town ->
                FilterChip(
                    selected = selectedTown == town,
                    onClick = { selectedTown = town },
                    label = { Text(if (town == "All" && isFil) "Lahat (6 Bayan)" else town) }
                )
            }
        }

        // Category filter chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            FilterChip(
                selected = selectedCategory == null,
                onClick = { selectedCategory = null },
                label = { Text(if (isFil) "Lahat ng Kategorya" else "All Categories") }
            )
            PlaceCategory.entries.forEach { cat ->
                FilterChip(
                    selected = selectedCategory == cat,
                    onClick = { selectedCategory = if (selectedCategory == cat) null else cat },
                    label = { Text(if (isFil) cat.titleFil else cat.titleEn) }
                )
            }
        }

        Spacer(Modifier.height(8.dp))

        if (filtered.isEmpty()) {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                border = BorderStroke(1.dp, extra.line),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = if (isFil) "Walang nakitang tugmang lugar" else "No mapped places match this filter yet",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = if (isFil) {
                            "Hindi gumagawa ng pekeng establisimyento. I-tap ang Reload upang kumuha ng real-world OpenStreetMap places para sa Marinduque."
                        } else {
                            "MoryonGo never invents businesses. Tap Load OSM Places to fetch available OpenStreetMap records across Marinduque."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    OutlinedButton(
                        onClick = onRefreshIslandPlaces,
                        modifier = Modifier.testTag("directory_load_osm_button")
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (isFil) "Kumuha ng OSM Places" else "Load Marinduque OSM Places")
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.heightIn(max = 360.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(filtered.take(100), key = { it.id }) { place ->
                    val catColor = parseHexColor(place.category.accentHex)
                    val statusPalette = statusBadgePalette(place.verificationStatus)
                    Surface(
                        onClick = { onSelectPlace(place) },
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
                        border = BorderStroke(1.dp, extra.line),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(CircleShape)
                                    .background(catColor),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = place.category.shortBadge,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    style = MaterialTheme.typography.labelLarge
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = place.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = buildString {
                                        append(if (isFil) place.category.titleFil else place.category.titleEn)
                                        if (place.municipality.isNotBlank()) append(" · ${place.municipality}")
                                        if (place.barangay.isNotBlank()) append(" (${place.barangay})")
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = statusPalette.first
                            ) {
                                Text(
                                    text = if (place.verificationStatus == PlaceVerificationStatus.VERIFIED) "Verified" else "OSM",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = statusPalette.second,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun statusBadgePalette(status: PlaceVerificationStatus): Pair<Color, Color> = when (status) {
    PlaceVerificationStatus.VERIFIED -> Color(0xFFDCFCE7) to Color(0xFF166534)
    PlaceVerificationStatus.IMPORTED_UNVERIFIED -> Color(0xFFE0F2FE) to Color(0xFF075985)
    PlaceVerificationStatus.COMMUNITY_SUBMITTED -> Color(0xFFFEF3C7) to Color(0xFF92400E)
    PlaceVerificationStatus.NEEDS_REVIEW -> Color(0xFFFFEDD5) to Color(0xFF9A3412)
    PlaceVerificationStatus.INACTIVE -> Color(0xFFFEE2E2) to Color(0xFF991B1B)
    PlaceVerificationStatus.UNAVAILABLE -> Color(0xFFF3F4F6) to Color(0xFF4B5563)
}
