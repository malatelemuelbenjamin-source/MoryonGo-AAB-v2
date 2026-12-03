package com.example.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

class MoryonRepository(private val context: Context) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = false
    }

    private val stateFile: File
        get() = File(context.filesDir, "moryongo_user_state.json")

    suspend fun loadSeedBundle(): SeedDataBundle = withContext(Dispatchers.IO) {
        val raw = context.assets.open("moryongo_data.json").bufferedReader().use { it.readText() }
        json.decodeFromString<SeedDataBundle>(raw)
    }

    suspend fun loadUserState(defaultShortcuts: List<SavedPlace>): PersistedUserState = withContext(Dispatchers.IO) {
        if (!stateFile.exists()) {
            return@withContext PersistedUserState(
                savedPlaces = defaultShortcuts.map {
                    it.copy(
                        name = when (it.label) {
                            "Home" -> "Boac Town Center"
                            "Port" -> "Balanacan Port"
                            "Work" -> "Gasan Town Center"
                            else -> it.name.ifBlank { it.label }
                        }
                    )
                }
            )
        }
        runCatching {
            json.decodeFromString<PersistedUserState>(stateFile.readText())
        }.getOrElse {
            PersistedUserState(savedPlaces = defaultShortcuts)
        }
    }

    suspend fun saveUserState(state: PersistedUserState) = withContext(Dispatchers.IO) {
        runCatching {
            stateFile.writeText(json.encodeToString(PersistedUserState.serializer(), state))
        }
    }

    suspend fun fetchMarinduqueWeather(lat: Double = 13.4466, lng: Double = 121.8417): WeatherInfo =
        withContext(Dispatchers.IO) {
            runCatching {
                val url = URL(
                    "https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lng&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=Asia%2FManila"
                )
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 5000
                    readTimeout = 5000
                    setRequestProperty("User-Agent", "MoryonGo-Android/1.0")
                }
                if (conn.responseCode != 200) return@runCatching WeatherInfo()
                val text = conn.inputStream.bufferedReader().use { it.readText() }
                val root = json.parseToJsonElement(text).jsonObject
                val current = root["current"]?.jsonObject ?: return@runCatching WeatherInfo()
                val temp = current["temperature_2m"]?.jsonPrimitive?.doubleOrNull
                val hum = current["relative_humidity_2m"]?.jsonPrimitive?.intOrNull
                val wind = current["wind_speed_10m"]?.jsonPrimitive?.doubleOrNull
                val code = current["weather_code"]?.jsonPrimitive?.intOrNull
                WeatherInfo(
                    temperatureC = temp,
                    humidity = hum,
                    windKmh = wind,
                    condition = weatherCodeLabel(code),
                    isLoading = false
                )
            }.getOrElse { WeatherInfo(isLoading = false) }
        }

    private fun weatherCodeLabel(code: Int?): String? = when (code) {
        null -> null
        0 -> "Clear sky"
        1 -> "Mostly clear"
        2 -> "Partly cloudy"
        3 -> "Overcast"
        45, 48 -> "Fog"
        51 -> "Light drizzle"
        53, 55 -> "Drizzle"
        61 -> "Light rain"
        63 -> "Rain"
        65 -> "Heavy rain"
        80, 81 -> "Rain showers"
        82 -> "Heavy showers"
        95, 96, 99 -> "Thunderstorm"
        else -> "Island breeze"
    }
}
