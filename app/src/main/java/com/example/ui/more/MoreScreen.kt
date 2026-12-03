package com.example.ui.more

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Gavel
import androidx.compose.material.icons.filled.HelpOutline
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Policy
import androidx.compose.material.icons.filled.ReportProblem
import androidx.compose.material.icons.filled.SmartToy
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.data.UserPreferences
import com.example.ui.MoryonUiState
import com.example.ui.components.CrimsonGradientButton
import com.example.ui.components.MoryonCard
import com.example.ui.theme.LocalMoryonColors

@Composable
fun MoreScreen(
    uiState: MoryonUiState,
    onUpdatePreferences: ((UserPreferences) -> UserPreferences) -> Unit,
    onSignIn: (name: String, email: String, role: String) -> Unit,
    onSignOut: () -> Unit,
    onOpenFareGuide: () -> Unit,
    onOpenReportRide: () -> Unit,
    onOpenReportIssue: () -> Unit,
    onOpenSani: () -> Unit,
    onOpenInfo: (String) -> Unit
) {
    val extra = LocalMoryonColors.current
    val prefs = uiState.userState.preferences
    val profile = uiState.userState.profile
    var showAccountDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, extra.line),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Text("More", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Surface(
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(48.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = if (profile.signedIn) profile.name.take(1).uppercase() else "?",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        }
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (profile.signedIn) profile.name else "Commuter",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = if (profile.signedIn) profile.email.ifBlank { "Local commuter profile" } else "Sign in to personalize your profile",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (profile.signedIn) {
                        OutlinedButton(
                            onClick = onSignOut,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.testTag("sign_out_button")
                        ) {
                            Text("Sign out", style = MaterialTheme.typography.labelMedium)
                        }
                    } else {
                        OutlinedButton(
                            onClick = { showAccountDialog = true },
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.testTag("sign_in_button")
                        ) {
                            Text("Sign in", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Preferences card
            item(key = "prefs_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("Preferences", style = MaterialTheme.typography.titleMedium)

                        PrefPillGroup(
                            label = "THEME",
                            options = listOf("system" to "System", "light" to "Light", "dark" to "Dark"),
                            selected = prefs.themeMode,
                            onSelect = { mode -> onUpdatePreferences { it.copy(themeMode = mode) } }
                        )

                        PrefPillGroup(
                            label = "LANGUAGE",
                            options = listOf("en" to "English", "fil" to "Filipino"),
                            selected = prefs.language,
                            onSelect = { lang -> onUpdatePreferences { it.copy(language = lang) } }
                        )

                        PrefPillGroup(
                            label = "FARE TYPE",
                            options = listOf("regular" to "Regular", "discounted" to "Student / Senior / PWD"),
                            selected = prefs.fareType,
                            onSelect = { ft -> onUpdatePreferences { it.copy(fareType = ft) } }
                        )

                        HorizontalDivider(color = extra.line)

                        Text(
                            text = "COMFORT & READING",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        PrefPillGroup(
                            label = "TEXT SIZE",
                            options = listOf("normal" to "Normal", "large" to "Large", "xlarge" to "Extra large"),
                            selected = prefs.textSize,
                            onSelect = { ts -> onUpdatePreferences { it.copy(textSize = ts) } }
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("High contrast", style = MaterialTheme.typography.bodyMedium)
                            Switch(
                                checked = prefs.highContrast,
                                onCheckedChange = { checked -> onUpdatePreferences { it.copy(highContrast = checked) } },
                                modifier = Modifier.testTag("high_contrast_switch")
                            )
                        }
                    }
                }
            }

            // Tools section
            item(key = "tools_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column {
                        MoreRowLink(
                            icon = Icons.Default.Calculate,
                            title = "Fare guide & calculator",
                            subtitle = "Observed jeepney fares and LTFRB estimate tool",
                            onClick = onOpenFareGuide,
                            testTag = "more_fare_guide"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.SmartToy,
                            title = "SANI assistant",
                            subtitle = "Ask directions and fares in English or Filipino",
                            onClick = onOpenSani,
                            testTag = "more_sani"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.ReportProblem,
                            title = "Report a ride",
                            subtitle = "Overcharging, harassment, or reckless driving",
                            onClick = onOpenReportRide,
                            testTag = "more_report_ride"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.Map,
                            title = "Report a route issue",
                            subtitle = "Missing route, wrong stop, or app feedback",
                            onClick = onOpenReportIssue,
                            testTag = "more_report_issue"
                        )
                    }
                }
            }

            // Info & legal section
            item(key = "info_card") {
                MoryonCard(modifier = Modifier.fillMaxWidth()) {
                    Column {
                        MoreRowLink(
                            icon = Icons.Default.Info,
                            title = "About MoryonGo",
                            onClick = { onOpenInfo("about") },
                            testTag = "more_about"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.DirectionsBus,
                            title = "Community guidelines",
                            onClick = { onOpenInfo("guidelines") },
                            testTag = "more_guidelines"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.Policy,
                            title = "Privacy & Terms",
                            onClick = { onOpenInfo("privacy") },
                            testTag = "more_privacy"
                        )
                        HorizontalDivider(color = extra.line)
                        MoreRowLink(
                            icon = Icons.Default.HelpOutline,
                            title = "Support & Contact",
                            onClick = { onOpenInfo("support") },
                            testTag = "more_support"
                        )
                    }
                }
            }

            item(key = "version_footer") {
                Text(
                    text = "MoryonGo Version 1.0.0 · Built for Marinduque commuters\nBarangay & road data © OpenStreetMap contributors",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 8.dp)
                )
            }
        }
    }

    if (showAccountDialog) {
        SignInLocalDialog(
            onDismiss = { showAccountDialog = false },
            onSignIn = { name, email, role ->
                showAccountDialog = false
                onSignIn(name, email, role)
            }
        )
    }
}

@Composable
private fun PrefPillGroup(
    label: String,
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit
) {
    val extra = LocalMoryonColors.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            options.forEach { (key, title) ->
                val isSelected = selected == key
                Surface(
                    onClick = { onSelect(key) },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("pref_${label.lowercase()}_$key"),
                    shape = RoundedCornerShape(999.dp),
                    color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                    border = BorderStroke(1.dp, if (isSelected) MaterialTheme.colorScheme.primary else extra.line)
                ) {
                    Box(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 9.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = title,
                            style = MaterialTheme.typography.labelMedium,
                            color = if (isSelected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MoreRowLink(
    icon: ImageVector,
    title: String,
    subtitle: String? = null,
    onClick: () -> Unit,
    testTag: String
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 13.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(21.dp)
        )
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (!subtitle.isNullOrBlank()) {
                Text(
                    subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun SignInLocalDialog(
    onDismiss: () -> Unit,
    onSignIn: (name: String, email: String, role: String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Commuter profile", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Set your commuter name for community posts, or pick a quick Marinduque commuter profile.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Display name") },
                    placeholder = { Text("Juan Commuter") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email (optional)") },
                    placeholder = { Text("commuter@moryongo.local") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = { onSignIn("Juan Commuter", "demo@moryongo.local", "commuter") },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Juan", style = MaterialTheme.typography.labelMedium)
                    }
                    OutlinedButton(
                        onClick = { onSignIn("Maria Santos", "maria@moryongo.local", "commuter") },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Maria", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        },
        confirmButton = {
            CrimsonGradientButton(
                text = "Continue",
                enabled = name.trim().length >= 2,
                onClick = { onSignIn(name, email, "commuter") },
                modifier = Modifier.width(120.dp)
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
