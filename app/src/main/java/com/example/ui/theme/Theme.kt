package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

data class MoryonExtraColors(
    val leaf: Color,
    val leafSoft: Color,
    val accent: Color,
    val accentSoft: Color,
    val surfaceElevated: Color,
    val line: Color,
    val isDark: Boolean
)

val LocalMoryonColors = staticCompositionLocalOf {
    MoryonExtraColors(
        leaf = IslandLeaf,
        leafSoft = IslandLeafSoft,
        accent = BrassGold,
        accentSoft = BrassGoldSoft,
        surfaceElevated = WarmSurface2,
        line = ParchmentLine,
        isDark = false
    )
}

private val LightColorScheme = lightColorScheme(
    primary = MorionCrimson,
    onPrimary = MorionInk,
    primaryContainer = MorionCrimsonSoft,
    onPrimaryContainer = MorionCrimsonDeep,
    secondary = IslandLeaf,
    onSecondary = Color.White,
    secondaryContainer = IslandLeafSoft,
    onSecondaryContainer = Color(0xFF103523),
    tertiary = BrassGold,
    onTertiary = Color.White,
    tertiaryContainer = BrassGoldSoft,
    onTertiaryContainer = Color(0xFF4F3708),
    background = ParchmentBg,
    onBackground = EspressoInk,
    surface = WarmSurface,
    onSurface = EspressoInk,
    surfaceVariant = WarmSurface2,
    onSurfaceVariant = EspressoSoft,
    surfaceContainerLow = WarmSurface,
    surfaceContainer = WarmSurface2,
    surfaceContainerHigh = WarmSurface3,
    outline = ParchmentLine,
    outlineVariant = ParchmentLine,
    error = DangerRed,
    onError = Color.White
)

private val HighContrastLightScheme = LightColorScheme.copy(
    background = Color(0xFFFFFCF5),
    surface = Color.White,
    onBackground = Color.Black,
    onSurface = Color.Black,
    onSurfaceVariant = Color(0xFF33261B),
    outline = Color(0xFF6D5B49),
    primary = Color(0xFF8E0A1F)
)

private val DarkColorScheme = darkColorScheme(
    primary = DarkCrimson,
    onPrimary = DarkCrimsonInk,
    primaryContainer = DarkCrimsonSoft,
    onPrimaryContainer = Color(0xFFFFD9DC),
    secondary = DarkLeaf,
    onSecondary = Color(0xFF0A2218),
    secondaryContainer = DarkLeafSoft,
    onSecondaryContainer = Color(0xFFC8F3DE),
    tertiary = DarkGold,
    onTertiary = Color(0xFF281B04),
    tertiaryContainer = DarkGoldSoft,
    onTertiaryContainer = Color(0xFFFFE4A8),
    background = DarkBg,
    onBackground = DarkInk,
    surface = DarkSurface,
    onSurface = DarkInk,
    surfaceVariant = DarkSurface2,
    onSurfaceVariant = DarkInkSoft,
    surfaceContainerLow = DarkSurface,
    surfaceContainer = DarkSurface2,
    surfaceContainerHigh = DarkSurface3,
    outline = DarkLine,
    outlineVariant = DarkLine,
    error = DarkDanger,
    onError = Color(0xFF2D0606)
)

private val HighContrastDarkScheme = DarkColorScheme.copy(
    background = Color.Black,
    surface = Color(0xFF120E0B),
    onBackground = Color.White,
    onSurface = Color.White,
    onSurfaceVariant = Color(0xFFE7D8C3),
    outline = Color(0xFF8C735B)
)

val MoryonShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

@Composable
fun MoryonGoTheme(
    themeMode: String = "system",
    textScale: Float = 1f,
    highContrast: Boolean = false,
    content: @Composable () -> Unit
) {
    val useDark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }

    val colorScheme = when {
        useDark && highContrast -> HighContrastDarkScheme
        useDark -> DarkColorScheme
        highContrast -> HighContrastLightScheme
        else -> LightColorScheme
    }

    val extra = remember(useDark, highContrast) {
        if (useDark) {
            MoryonExtraColors(
                leaf = DarkLeaf,
                leafSoft = DarkLeafSoft,
                accent = DarkGold,
                accentSoft = DarkGoldSoft,
                surfaceElevated = DarkSurface2,
                line = if (highContrast) Color(0xFF8C735B) else DarkLine,
                isDark = true
            )
        } else {
            MoryonExtraColors(
                leaf = IslandLeaf,
                leafSoft = IslandLeafSoft,
                accent = BrassGold,
                accentSoft = BrassGoldSoft,
                surfaceElevated = WarmSurface2,
                line = if (highContrast) Color(0xFF6D5B49) else ParchmentLine,
                isDark = false
            )
        }
    }
    val typography = remember(textScale) { buildMoryonTypography(textScale) }

    CompositionLocalProvider(LocalMoryonColors provides extra) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = typography,
            shapes = MoryonShapes,
            content = content
        )
    }
}
