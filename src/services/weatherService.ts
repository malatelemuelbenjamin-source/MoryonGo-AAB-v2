import type { WeatherState } from "../types/moryon";

export async function fetchMarinduqueWeather(): Promise<WeatherState | null> {
  try {
    const res = await fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=13.4466&longitude=121.8417&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code"
    );
    if (!res.ok) return null;
    const json = await res.json();
    const temp = json?.current?.temperature_2m;
    const hum = json?.current?.relative_humidity_2m;
    const wind = json?.current?.wind_speed_10m;
    const code = json?.current?.weather_code;
    const cond =
      code === 0 ? "Clear sky" : code <= 3 ? "Partly cloudy" : code >= 61 ? "Rain showers" : "Cloudy";
    if (typeof temp === "number") {
      return {
        tempC: temp,
        condition: cond,
        humidity: typeof hum === "number" ? Math.round(hum) : null,
        windKmh: typeof wind === "number" ? wind : null
      };
    }
    return null;
  } catch {
    return null;
  }
}
