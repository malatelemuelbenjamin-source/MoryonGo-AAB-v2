import type {
  AirQualityBundle,
  AirQualityHourlyPoint,
  CycloneTrackPoint,
  DetailedFreshnessLabel,
  HistoricalClimateBundle,
  LocationWeatherBundle,
  MarineDailyPoint,
  MarineHourlyPoint,
  MarineWeatherBundle,
  MonthlyClimateSummary,
  MunicipalityName,
  RainIntelligenceSummary,
  TropicalCycloneItem,
  WeatherNotificationPrefs
} from "../types/weather";
import {
  WEATHER_CACHE_POLICY,
  degreesToCompass,
  formatManilaTime,
  haversineKm,
  isRainCategory,
  parseIsoTimeMs
} from "./weatherValidation";

export const GIBS_HIMAWARI_LAYER = "Himawari_AHI_Band13_Clean_Infrared";
export const GIBS_HIMAWARI_MAX_ZOOM = 6;
export const GIBS_WMTS_BASE = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";

export const MARINDUQUE_COASTAL_ZONES: {
  municipality: MunicipalityName;
  zone: string;
  lat: number;
  lng: number;
  portNote: string;
}[] = [
  {
    municipality: "Boac",
    zone: "Tayabas Bay (West Coast · Cawit / Laylay)",
    lat: 13.4483,
    lng: 121.8418,
    portNote: "Cawit Port & Laylay coastal shoreline"
  },
  {
    municipality: "Mogpog",
    zone: "Tayabas Bay (North · Balanacan Port)",
    lat: 13.5328,
    lng: 121.8644,
    portNote: "Balanacan RORO gateway to Lucena (Dalahican)"
  },
  {
    municipality: "Gasan",
    zone: "Tablas Strait (Southwest · Tres Reyes Islands)",
    lat: 13.3233,
    lng: 121.8459,
    portNote: "Gasan Port & Tres Reyes marine corridor"
  },
  {
    municipality: "Buenavista",
    zone: "Tablas Strait / Sibuyan Sea (South Coast)",
    lat: 13.2547,
    lng: 121.9436,
    portNote: "Elephant Island & Bellarocca coastal waters"
  },
  {
    municipality: "Torrijos",
    zone: "Mompon Pass / Sibuyan Sea (Southeast · Poctoy)",
    lat: 13.3209,
    lng: 122.0857,
    portNote: "Poctoy Bay & Sibuyan Sea exposure"
  },
  {
    municipality: "Santa Cruz",
    zone: "Tayabas Bay / Mompon Pass (Northeast · Buyabod / Maniwaya)",
    lat: 13.4763,
    lng: 122.0291,
    portNote: "Buyabod Port, Maniwaya, Polo & Mongpong boats"
  }
];

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];

function safeNum(val: unknown, min: number, max: number): number | null {
  if (typeof val !== "number" || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

/**
 * Builds a validated NASA GIBS WMTS tile URL for JMA Himawari-9 AHI Band 13 Clean Infrared
 * geostationary satellite imagery over the Philippines.
 * NOTE: NASA GIBS WMTS GoogleMapsCompatible uses `{z}/{y}/{x}.png` order (max zoom z6).
 */
export function buildGibsHimawariTileUrl(
  dateIso: string,
  z: number,
  x: number,
  y: number
): string | null {
  const cleanDate = (dateIso || "default").trim();
  if (cleanDate !== "default" && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return null;
  }
  const clampedZ = Math.max(0, Math.min(GIBS_HIMAWARI_MAX_ZOOM, Math.floor(z)));
  const maxTile = (1 << clampedZ) - 1;
  if (!Number.isFinite(x) || !Number.isFinite(y) || y < 0 || y > maxTile) return null;
  const wrappedX = ((Math.floor(x) % (maxTile + 1)) + (maxTile + 1)) % (maxTile + 1);
  return `${GIBS_WMTS_BASE}/${GIBS_HIMAWARI_LAYER}/default/${cleanDate}/GoogleMapsCompatible_Level6/${clampedZ}/${Math.floor(y)}/${wrappedX}.png`;
}

/**
 * Produces the latest "default" slot plus the previous N UTC dates (`YYYY-MM-DD`)
 * for inspecting historical Himawari-9 infrared cloud composites.
 */
export function buildRecentSatelliteDates(nowMs = Date.now(), days = 5): string[] {
  const out = ["default"];
  const count = Math.max(1, Math.min(10, Math.floor(days)));
  for (let i = 1; i <= count; i++) {
    const dt = new Date(nowMs - i * 86_400_000);
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Formats daylight duration between sunrise and sunset ISO strings (e.g., "11h 24m").
 */
export function formatDaylightDuration(
  sunriseIso: string | null | undefined,
  sunsetIso: string | null | undefined
): string | null {
  const sr = parseIsoTimeMs(sunriseIso);
  const ss = parseIsoTimeMs(sunsetIso);
  if (sr === null || ss === null || ss <= sr) return null;
  const totalMin = Math.round((ss - sr) / 60_000);
  if (totalMin <= 0 || totalMin > 24 * 60) return null;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}

/**
 * Five-tier transparent freshness label matching Weather Data Transparency requirements.
 * Never returns "Current" / LIVE for outdated data.
 */
export function computeDetailedFreshnessStatus(
  fetchedAtMs: number | null | undefined,
  hasData: boolean,
  isFromCache = false,
  nowMs = Date.now()
): { label: DetailedFreshnessLabel; tone: "verified" | "active" | "draft" | "stale" | "rejected"; ageMin: number | null } {
  if (!hasData || !fetchedAtMs || !Number.isFinite(fetchedAtMs)) {
    return { label: "Unavailable", tone: "rejected", ageMin: null };
  }
  const ageMs = Math.max(0, nowMs - fetchedAtMs);
  const ageMin = Math.floor(ageMs / 60_000);
  if (ageMs <= 6 * 60_000 && !isFromCache) {
    return { label: "Current", tone: "verified", ageMin };
  }
  if (ageMs <= WEATHER_CACHE_POLICY.agingThresholdMs) {
    return { label: "Updated", tone: "active", ageMin };
  }
  if (ageMs <= WEATHER_CACHE_POLICY.staleThresholdMs) {
    return { label: "Delayed", tone: "draft", ageMin };
  }
  return { label: "Stale", tone: "stale", ageMin };
}

/**
 * Computes the standard NOAA/NWS Rothfusz Heat Index in Celsius and classifies
 * according to PAGASA Heat Index advisory tiers.
 * Strictly an estimated indicator derived from air temperature & relative humidity.
 */
export function computeHeatIndexC(
  tempC: number | null | undefined,
  humidityPct: number | null | undefined
): {
  valueC: number;
  category: "Normal" | "Caution" | "Extreme Caution" | "Danger" | "Extreme Danger";
  color: string;
  guidanceEn: string;
  guidanceFil: string;
} | null {
  if (
    typeof tempC !== "number" ||
    typeof humidityPct !== "number" ||
    !Number.isFinite(tempC) ||
    !Number.isFinite(humidityPct) ||
    humidityPct < 0 ||
    humidityPct > 100
  ) {
    return null;
  }
  const tF = tempC * 1.8 + 32;
  const rh = humidityPct;
  // Steadman simple formula
  let hiF = 0.5 * (tF + 61.0 + (tF - 68.0) * 1.2 + rh * 0.094);
  if ((hiF + tF) / 2 >= 80) {
    hiF =
      -42.379 +
      2.04901523 * tF +
      10.14333127 * rh -
      0.22475541 * tF * rh -
      0.00683783 * tF * tF -
      0.05481717 * rh * rh +
      0.00122874 * tF * tF * rh +
      0.00085282 * tF * rh * rh -
      0.00000199 * tF * tF * rh * rh;
    if (rh < 13 && tF >= 80 && tF <= 112) {
      hiF -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(tF - 95)) / 17);
    } else if (rh > 85 && tF >= 80 && tF <= 87) {
      hiF += ((rh - 85) / 10) * ((87 - tF) / 5);
    }
  }
  const hiC = Math.round(((hiF - 32) / 1.8) * 10) / 10;

  if (hiC >= 52) {
    return {
      valueC: hiC,
      category: "Extreme Danger",
      color: "#7F1D1D",
      guidanceEn: "Very high general heat load. Limit strenuous outdoor exposure and stay hydrated.",
      guidanceFil: "Napakataas ng init. Iwasan ang mabigat na gawain sa labas at uminom ng maraming tubig."
    };
  }
  if (hiC >= 42) {
    return {
      valueC: hiC,
      category: "Danger",
      color: "#B3122C",
      guidanceEn: "Elevated heat stress potential. Seek shade, take frequent rest breaks, and drink water.",
      guidanceFil: "Mataas ang antas ng init. Magpahinga sa lilim at regular na uminom ng tubig."
    };
  }
  if (hiC >= 33) {
    return {
      valueC: hiC,
      category: "Extreme Caution",
      color: "#D97706",
      guidanceEn: "Warm and humid outdoor feel. Wear breathable clothing and carry drinking water.",
      guidanceFil: "Mainit at maalinsangan. Magsuot ng magaan na damit at magdala ng tubig."
    };
  }
  if (hiC >= 27) {
    return {
      valueC: hiC,
      category: "Caution",
      color: "#CA8A04",
      guidanceEn: "Mild-to-warm tropical feel. Take routine hydration breaks during midday travel.",
      guidanceFil: "Katamtamang init. Uminom ng tubig lalo na sa tanghali."
    };
  }
  return {
    valueC: hiC,
    category: "Normal",
    color: "#15803D",
    guidanceEn: "Comfortable ambient heat index range.",
    guidanceFil: "Komportable ang antas ng init."
  };
}

export function classifyUvIndex(uv: number | null | undefined): {
  label: string;
  color: string;
  tipEn: string;
  tipFil: string;
} {
  if (typeof uv !== "number" || !Number.isFinite(uv) || uv < 0) {
    return {
      label: "Unavailable",
      color: "#64748B",
      tipEn: "UV reading not currently loaded.",
      tipFil: "Walang datos ng UV sa ngayon."
    };
  }
  if (uv >= 11) {
    return {
      label: "Extreme",
      color: "#7E22CE",
      tipEn: "Minimize direct midday sun; use shade, hat, sunglasses, and SPF protection.",
      tipFil: "Iwasan ang direktang araw sa tanghali; gumamit ng payong, sombrero, at proteksyon."
    };
  }
  if (uv >= 8) {
    return {
      label: "Very High",
      color: "#B3122C",
      tipEn: "Strong solar exposure between 10 AM and 3 PM. Shade and sun protection recommended.",
      tipFil: "Napakatindi ng sikat ng araw (10 AM–3 PM). Gumamit ng payong o lilim."
    };
  }
  if (uv >= 6) {
    return {
      label: "High",
      color: "#EA580C",
      tipEn: "Use sunglasses, lightweight cover, or umbrella for extended outdoor commuting.",
      tipFil: "Magdala ng payong o sombrero kung matagal sa labas."
    };
  }
  if (uv >= 3) {
    return {
      label: "Moderate",
      color: "#CA8A04",
      tipEn: "Moderate sunlight; basic sun protection advised around noon.",
      tipFil: "Katamtamang UV; gumamit ng lilim sa katanghalian."
    };
  }
  return {
    label: "Low",
    color: "#15803D",
    tipEn: "Low UV exposure at this hour.",
    tipFil: "Mababa ang UV sa oras na ito."
  };
}

export function classifyUsAqi(aqi: number | null | undefined): {
  label: string;
  color: string;
} {
  if (typeof aqi !== "number" || !Number.isFinite(aqi) || aqi < 0) {
    return { label: "Unavailable", color: "#64748B" };
  }
  if (aqi <= 50) return { label: "Good", color: "#15803D" };
  if (aqi <= 100) return { label: "Moderate", color: "#CA8A04" };
  if (aqi <= 150) return { label: "Sensitive Groups", color: "#EA580C" };
  if (aqi <= 200) return { label: "Unhealthy", color: "#B3122C" };
  if (aqi <= 300) return { label: "Very Unhealthy", color: "#7E22CE" };
  return { label: "Hazardous", color: "#7F1D1D" };
}

/**
 * WMO / Douglas Sea State scale classification from real significant wave height (meters).
 */
export function classifySeaState(waveHeightM: number | null | undefined): {
  code: number | null;
  label: string;
  color: string;
  advisoryEn: string;
  advisoryFil: string;
} {
  if (typeof waveHeightM !== "number" || !Number.isFinite(waveHeightM) || waveHeightM < 0) {
    return {
      code: null,
      label: "Unavailable",
      color: "#64748B",
      advisoryEn: "Wave height data unavailable for this grid point.",
      advisoryFil: "Walang datos ng taas ng alon sa lokasyong ito."
    };
  }
  if (waveHeightM < 0.1) {
    return {
      code: 1,
      label: "Calm (Rippled)",
      color: "#15803D",
      advisoryEn: "Generally calm modeled sea state. Still verify local PCG notices before departure.",
      advisoryFil: "Kalmado ang alon ayon sa modelo. Suriin pa rin ang abiso ng PCG bago bumiyahe."
    };
  }
  if (waveHeightM < 0.5) {
    return {
      code: 2,
      label: "Smooth",
      color: "#0D9488",
      advisoryEn: "Smooth coastal wave heights in the model grid.",
      advisoryFil: "Banayad ang alon sa baybayin ayon sa modelo."
    };
  }
  if (waveHeightM < 1.25) {
    return {
      code: 3,
      label: "Slight",
      color: "#0284C7",
      advisoryEn: "Slight waves. Small motorized bancas should monitor shifting coastal gusts.",
      advisoryFil: "Bahagyang maalon. Mag-ingat ang maliliit na bangka sa pabago-bagong hangin."
    };
  }
  if (waveHeightM < 2.5) {
    return {
      code: 4,
      label: "Moderate",
      color: "#D97706",
      advisoryEn: "Moderate seas. Small sea craft should exercise heightened caution and check PAGASA/PCG.",
      advisoryFil: "Katamtamang alon. Pinapayuhan ang maliliit na sasakyang pandagat na mag-ingat at magtanong sa PCG."
    };
  }
  if (waveHeightM < 4.0) {
    return {
      code: 5,
      label: "Rough",
      color: "#B3122C",
      advisoryEn: "Rough modeled sea conditions. Confirm Philippine Coast Guard & RORO suspension advisories.",
      advisoryFil: "Maalon ang dagat. Tiyakin ang abiso ng Coast Guard at iskedyul ng RORO bago pumunta sa pantalan."
    };
  }
  return {
    code: 6,
    label: "Very Rough / High",
    color: "#7F1D1D",
    advisoryEn: "Very rough modeled seas. Check official DOST-PAGASA gale warnings and PCG directives.",
    advisoryFil: "Napakaalon ng dagat. Sundin ang opisyal na babala ng PAGASA at Coast Guard."
  };
}

/**
 * PAGASA-aligned rainfall intensity labels (mm/hr).
 */
export function classifyRainIntensity(mm: number | null | undefined): string {
  if (typeof mm !== "number" || !Number.isFinite(mm) || mm <= 0) return "No measurable rain";
  if (mm < 2.5) return "Light rain";
  if (mm < 7.5) return "Moderate rain";
  if (mm < 15) return "Heavy rain";
  if (mm < 30) return "Intense rain";
  return "Torrential rain";
}

/**
 * Checks whether `nowMs` falls inside user-configured quiet hours in Asia/Manila (UTC+8).
 */
export function isInQuietHours(
  prefs: Pick<WeatherNotificationPrefs, "quietHoursEnabled" | "quietStartHour" | "quietEndHour">,
  nowMs = Date.now()
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const start = typeof prefs.quietStartHour === "number" ? Math.max(0, Math.min(23, Math.floor(prefs.quietStartHour))) : 22;
  const end = typeof prefs.quietEndHour === "number" ? Math.max(0, Math.min(23, Math.floor(prefs.quietEndHour))) : 6;
  if (start === end) return false;
  // Asia/Manila is fixed UTC+8 year-round (no DST)
  const manilaHour = Math.floor(((nowMs + 8 * 3600_000) % 86_400_000 + 86_400_000) % 86_400_000 / 3600_000);
  if (start < end) {
    return manilaHour >= start && manilaHour < end;
  }
  return manilaHour >= start || manilaHour < end;
}

function manilaPeriodLabel(timeMs: number): { en: string; fil: string } {
  const hr = Math.floor(((timeMs + 8 * 3600_000) % 86_400_000 + 86_400_000) % 86_400_000 / 3600_000);
  if (hr < 6) return { en: "overnight / early morning", fil: "madaling-araw" };
  if (hr < 12) return { en: "this morning", fil: "ngayong umaga" };
  if (hr < 18) return { en: "this afternoon", fil: "ngayong hapon" };
  return { en: "tonight", fil: "ngayong gabi" };
}

/**
 * Builds an honest, strictly forecast-derived "When Will It Rain?" summary.
 * Never fabricates exact minute-level rain start or stop times.
 */
export function computeRainIntelligence(
  bundle: LocationWeatherBundle | null | undefined,
  nowMs = Date.now()
): RainIntelligenceSummary {
  const cur = bundle?.current ?? null;
  const hourly = (bundle?.hourly ?? []).filter((h) => h.timeMs >= nowMs - 45 * 60_000).slice(0, 24);
  if (!cur && hourly.length === 0) {
    return {
      headlineEn: "Rain forecast data is currently unavailable.",
      headlineFil: "Walang magagamit na pagtataya ng ulan sa ngayon.",
      detailEn: "Refresh when connected to retrieve Open-Meteo precipitation probability and volume.",
      detailFil: "Mag-refresh kapag may internet upang makuha ang tsansa at dami ng ulan.",
      currentIntensityLabel: "Unavailable",
      currentMm: null,
      currentProbPct: null,
      next6hAccumMm: 0,
      next12hAccumMm: 0,
      next24hAccumMm: 0,
      peakWindowLabel: null,
      peakProbPct: null,
      peakHourlyMm: null,
      expectedPeriodLabelEn: "Unavailable",
      expectedPeriodLabelFil: "Walang datos",
      hasSufficientData: false
    };
  }

  const sumMm = (slice: typeof hourly) =>
    Math.round(slice.reduce((acc, h) => acc + (h.precipitationMm ?? 0), 0) * 10) / 10;

  const h6 = hourly.slice(0, 6);
  const h12 = hourly.slice(0, 12);
  const next6hAccumMm = sumMm(h6);
  const next12hAccumMm = sumMm(h12);
  const next24hAccumMm = sumMm(hourly);

  let peakProb: number | null = null;
  let peakProbPoint: (typeof hourly)[number] | null = null;
  let peakMm: number | null = null;
  for (const h of hourly) {
    if (h.precipitationProbabilityPct !== null && (peakProb === null || h.precipitationProbabilityPct > peakProb)) {
      peakProb = h.precipitationProbabilityPct;
      peakProbPoint = h;
    }
    if (h.precipitationMm !== null && (peakMm === null || h.precipitationMm > peakMm)) {
      peakMm = h.precipitationMm;
    }
  }

  const firstRainyIdx = hourly.findIndex(
    (h) => (h.precipitationProbabilityPct ?? 0) >= 50 || (h.precipitationMm ?? 0) >= 0.4 || isRainCategory(h.category)
  );
  const isCurrentlyRaining = Boolean(cur && (isRainCategory(cur.category) || (cur.precipitationMm ?? 0) >= 0.2));
  const peakWindowLabel = peakProbPoint ? formatManilaTime(peakProbPoint.timeMs) : null;

  let headlineEn: string;
  let headlineFil: string;
  let detailEn: string;
  let detailFil: string;
  let expectedPeriodLabelEn = "Low chance in next 24h";
  let expectedPeriodLabelFil = "Mababang tsansa sa 24 oras";

  if (isCurrentlyRaining) {
    const intensity = classifyRainIntensity(cur?.precipitationMm);
    headlineEn = `${intensity} is currently indicated in the model.`;
    headlineFil = `May ulan na naitatala sa modelo (${intensity.toLowerCase()}).`;
    expectedPeriodLabelEn = next6hAccumMm >= 1 ? "Ongoing · continuing in near-term forecast" : "Ongoing · lighter trend ahead";
    expectedPeriodLabelFil = next6hAccumMm >= 1 ? "Kasalukuyan · may ulan pa sa susunod na oras" : "Kasalukuyan · unti-unting hihina";
    detailEn =
      `Current step shows ${cur?.precipitationMm?.toFixed(1) ?? "0.0"} mm with ~${next6hAccumMm.toFixed(1)} mm forecast over the next 6 hours.` +
      (peakProb !== null && peakWindowLabel ? ` Highest modeled probability is ${Math.round(peakProb)}% around ${peakWindowLabel}.` : "") +
      " Hourly forecasts indicate broad windows, not exact start/stop minutes.";
    detailFil =
      `May ${cur?.precipitationMm?.toFixed(1) ?? "0.0"} mm ngayon at tinatayang ${next6hAccumMm.toFixed(1)} mm sa susunod na 6 na oras.` +
      (peakProb !== null && peakWindowLabel ? ` Pinakamataas na tsansa ay ${Math.round(peakProb)}% bandang ${peakWindowLabel}.` : "");
  } else if (firstRainyIdx >= 0 && firstRainyIdx <= 3) {
    const pt = hourly[firstRainyIdx];
    const per = manilaPeriodLabel(pt.timeMs);
    headlineEn = "Rain is forecast within the next few hours.";
    headlineFil = "Inaasahan ang ulan sa loob ng susunod na ilang oras.";
    expectedPeriodLabelEn = `Elevated risk ${per.en} (~${formatManilaTime(pt.timeMs)})`;
    expectedPeriodLabelFil = `Mataas na tsansa ${per.fil} (~${formatManilaTime(pt.timeMs)})`;
    detailEn = `Hourly forecast shows probability reaching ${Math.round(peakProb ?? pt.precipitationProbabilityPct ?? 0)}% with ~${next6hAccumMm.toFixed(1)} mm expected in the next 6 hours (model estimate, not exact start time).`;
    detailFil = `Aabot sa ${Math.round(peakProb ?? pt.precipitationProbabilityPct ?? 0)}% ang tsansa ng ulan at tinatayang ${next6hAccumMm.toFixed(1)} mm sa susunod na 6 na oras.`;
  } else if (firstRainyIdx > 3 && firstRainyIdx <= 12) {
    const pt = hourly[firstRainyIdx];
    const per = manilaPeriodLabel(pt.timeMs);
    headlineEn = `Rain probability is increasing ${per.en}.`;
    headlineFil = `Tumataas ang tsansa ng ulan ${per.fil}.`;
    expectedPeriodLabelEn = `Around ${per.en} (peak near ${peakWindowLabel ?? formatManilaTime(pt.timeMs)})`;
    expectedPeriodLabelFil = `Bandang ${per.fil} (rurok ~${peakWindowLabel ?? formatManilaTime(pt.timeMs)})`;
    detailEn = `Modeled rain chance rises to ${Math.round(peakProb ?? 0)}% with ~${next12hAccumMm.toFixed(1)} mm cumulative forecast over the next 12 hours.`;
    detailFil = `Tinatayang aabot sa ${Math.round(peakProb ?? 0)}% ang tsansa at ~${next12hAccumMm.toFixed(1)} mm sa susunod na 12 oras.`;
  } else if (firstRainyIdx > 12) {
    const pt = hourly[firstRainyIdx];
    headlineEn = `Lower rain chance near-term; higher possibility later (~${formatManilaTime(pt.timeMs)}).`;
    headlineFil = `Mababa muna ang tsansa; mas mataas sa bandang huli (~${formatManilaTime(pt.timeMs)}).`;
    expectedPeriodLabelEn = `Later window (~${formatManilaTime(pt.timeMs)})`;
    expectedPeriodLabelFil = `Bandang huli (~${formatManilaTime(pt.timeMs)})`;
    detailEn = `Next 24h cumulative forecast is ~${next24hAccumMm.toFixed(1)} mm with peak probability ${Math.round(peakProb ?? 0)}%.`;
    detailFil = `Tinatayang ${next24hAccumMm.toFixed(1)} mm sa susunod na 24 oras (pinakamataas ${Math.round(peakProb ?? 0)}%).`;
  } else if ((peakProb ?? 0) >= 25 || next24hAccumMm >= 0.3) {
    headlineEn = "Isolated or brief showers remain possible over the next 24 hours.";
    headlineFil = "May maliit na tsansa ng panandaliang ambon sa susunod na 24 oras.";
    expectedPeriodLabelEn = peakWindowLabel ? `Slight chance near ${peakWindowLabel}` : "Isolated chance";
    expectedPeriodLabelFil = peakWindowLabel ? `Maliit na tsansa bandang ${peakWindowLabel}` : "Panandaliang tsansa";
    detailEn = `Peak modeled rain probability is ${Math.round(peakProb ?? 0)}% with light total accumulation (~${next24hAccumMm.toFixed(1)} mm).`;
    detailFil = `Pinakamataas na tsansa ay ${Math.round(peakProb ?? 0)}% (~${next24hAccumMm.toFixed(1)} mm kabuuan).`;
  } else {
    headlineEn = "Lower precipitation probability across the next 24 hours.";
    headlineFil = "Mababa ang tsansa ng ulan sa susunod na 24 oras.";
    expectedPeriodLabelEn = "Mostly dry in forecast";
    expectedPeriodLabelFil = "Karaniwang tuyo sa pagtataya";
    detailEn = `Peak modeled rain probability is ${peakProb !== null ? `${Math.round(peakProb)}%` : "low"} (~${next24hAccumMm.toFixed(1)} mm forecast). Localized tropical showers can still form quickly.`;
    detailFil = `Mababa ang tsansa (${peakProb !== null ? `${Math.round(peakProb)}%` : "mababa"}, ~${next24hAccumMm.toFixed(1)} mm). Maaari pa ring magkaroon ng biglaang lokal na pag-ambon.`;
  }

  return {
    headlineEn,
    headlineFil,
    detailEn,
    detailFil,
    currentIntensityLabel: classifyRainIntensity(cur?.precipitationMm),
    currentMm: cur?.precipitationMm ?? null,
    currentProbPct: cur?.precipitationProbabilityPct ?? null,
    next6hAccumMm,
    next12hAccumMm,
    next24hAccumMm,
    peakWindowLabel,
    peakProbPct: peakProb,
    peakHourlyMm: peakMm,
    expectedPeriodLabelEn,
    expectedPeriodLabelFil,
    hasSufficientData: true
  };
}

/**
 * Pure parser for Open-Meteo Marine API location payload.
 */
export function parseOpenMeteoMarineResponse(
  raw: unknown,
  meta: {
    municipality: MunicipalityName;
    coastalZone: string;
    requestedLat: number;
    requestedLng: number;
    fetchedAtMs: number;
  }
): MarineWeatherBundle | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const gridLat = safeNum(r.latitude, -90, 90) ?? meta.requestedLat;
  const gridLng = safeNum(r.longitude, -180, 180) ?? meta.requestedLng;

  const curRaw = r.current && typeof r.current === "object" ? (r.current as Record<string, unknown>) : null;
  const waveH = curRaw ? safeNum(curRaw.wave_height, 0, 30) : null;
  const waveDir = curRaw ? safeNum(curRaw.wave_direction, 0, 360) : null;
  const wavePer = curRaw ? safeNum(curRaw.wave_period, 0, 40) : null;
  const windWave = curRaw ? safeNum(curRaw.wind_wave_height, 0, 25) : null;
  const swellWave = curRaw ? safeNum(curRaw.swell_wave_height, 0, 25) : null;
  const sst = curRaw ? safeNum(curRaw.sea_surface_temperature, -5, 45) : null;
  const seaState = classifySeaState(waveH);
  const obsIso = curRaw && typeof curRaw.time === "string" ? curRaw.time : null;

  const hourly: MarineHourlyPoint[] = [];
  const hRaw = r.hourly && typeof r.hourly === "object" ? (r.hourly as Record<string, unknown>) : null;
  const hTimes = hRaw && Array.isArray(hRaw.time) ? hRaw.time : [];
  const hWave = hRaw && Array.isArray(hRaw.wave_height) ? hRaw.wave_height : [];
  const hPer = hRaw && Array.isArray(hRaw.wave_period) ? hRaw.wave_period : [];
  const hDir = hRaw && Array.isArray(hRaw.wave_direction) ? hRaw.wave_direction : [];
  for (let i = 0; i < Math.min(hTimes.length, 48); i++) {
    const tIso = typeof hTimes[i] === "string" ? (hTimes[i] as string) : null;
    const tMs = parseIsoTimeMs(tIso);
    if (!tIso || tMs === null) continue;
    const dir = safeNum(hDir[i], 0, 360);
    hourly.push({
      timeIso: tIso,
      timeMs: tMs,
      waveHeightM: safeNum(hWave[i], 0, 30),
      wavePeriodSec: safeNum(hPer[i], 0, 40),
      waveDirectionDeg: dir,
      waveCompass: degreesToCompass(dir)
    });
  }

  const daily: MarineDailyPoint[] = [];
  const dRaw = r.daily && typeof r.daily === "object" ? (r.daily as Record<string, unknown>) : null;
  const dTimes = dRaw && Array.isArray(dRaw.time) ? dRaw.time : [];
  const dMax = dRaw && Array.isArray(dRaw.wave_height_max) ? dRaw.wave_height_max : [];
  const dPer = dRaw && Array.isArray(dRaw.wave_period_max) ? dRaw.wave_period_max : [];
  const dDir = dRaw && Array.isArray(dRaw.wave_direction_dominant) ? dRaw.wave_direction_dominant : [];
  for (let i = 0; i < Math.min(dTimes.length, 5); i++) {
    const dateIso = typeof dTimes[i] === "string" ? (dTimes[i] as string) : null;
    if (!dateIso) continue;
    const dir = safeNum(dDir[i], 0, 360);
    daily.push({
      dateIso,
      waveHeightMaxM: safeNum(dMax[i], 0, 30),
      wavePeriodMaxSec: safeNum(dPer[i], 0, 40),
      waveDirectionDeg: dir,
      waveCompass: degreesToCompass(dir)
    });
  }

  const hasAny = waveH !== null || sst !== null || hourly.some((h) => h.waveHeightM !== null);
  return {
    municipality: meta.municipality,
    coastalZone: meta.coastalZone,
    requestedLat: meta.requestedLat,
    requestedLng: meta.requestedLng,
    gridLat,
    gridLng,
    fetchedAtMs: meta.fetchedAtMs,
    observationTimeIso: obsIso,
    source: "Open-Meteo Marine",
    dataKind: "modeled_estimate",
    current: hasAny
      ? {
          waveHeightM: waveH,
          waveDirectionDeg: waveDir,
          waveCompass: degreesToCompass(waveDir),
          wavePeriodSec: wavePer,
          windWaveHeightM: windWave,
          swellWaveHeightM: swellWave,
          seaSurfaceTempC: sst,
          seaStateLabel: seaState.label,
          seaStateCode: seaState.code
        }
      : null,
    hourly,
    daily
  };
}

/**
 * Pure parser for Open-Meteo Air Quality & UV Index API response.
 */
export function parseOpenMeteoAirQualityResponse(
  raw: unknown,
  meta: { label: string; lat: number; lng: number; fetchedAtMs: number }
): AirQualityBundle | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const gridLat = safeNum(r.latitude, -90, 90) ?? meta.lat;
  const gridLng = safeNum(r.longitude, -180, 180) ?? meta.lng;
  const cur = r.current && typeof r.current === "object" ? (r.current as Record<string, unknown>) : null;
  const obsIso = cur && typeof cur.time === "string" ? cur.time : null;

  const hourly: AirQualityHourlyPoint[] = [];
  const hRaw = r.hourly && typeof r.hourly === "object" ? (r.hourly as Record<string, unknown>) : null;
  const hTimes = hRaw && Array.isArray(hRaw.time) ? hRaw.time : [];
  const hUv = hRaw && Array.isArray(hRaw.uv_index) ? hRaw.uv_index : [];
  const hAqi = hRaw && Array.isArray(hRaw.us_aqi) ? hRaw.us_aqi : [];
  for (let i = 0; i < Math.min(hTimes.length, 36); i++) {
    const tIso = typeof hTimes[i] === "string" ? (hTimes[i] as string) : null;
    const tMs = parseIsoTimeMs(tIso);
    if (!tIso || tMs === null) continue;
    hourly.push({
      timeIso: tIso,
      timeMs: tMs,
      uvIndex: safeNum(hUv[i], 0, 20),
      usAqi: safeNum(hAqi[i], 0, 600)
    });
  }

  return {
    label: meta.label,
    lat: meta.lat,
    lng: meta.lng,
    gridLat,
    gridLng,
    fetchedAtMs: meta.fetchedAtMs,
    observationTimeIso: obsIso,
    source: "Open-Meteo Air Quality",
    dataKind: "modeled_estimate",
    usAqi: cur ? safeNum(cur.us_aqi, 0, 600) : null,
    pm25UgM3: cur ? safeNum(cur.pm2_5, 0, 1000) : null,
    pm10UgM3: cur ? safeNum(cur.pm10, 0, 2000) : null,
    uvIndex: cur ? safeNum(cur.uv_index, 0, 20) : null,
    uvIndexClearSky: cur ? safeNum(cur.uv_index_clear_sky, 0, 20) : null,
    hourly
  };
}

/**
 * Pure parser & monthly aggregator for Open-Meteo ERA5 Historical Reanalysis API.
 */
export function parseOpenMeteoArchiveResponse(
  raw: unknown,
  meta: {
    municipality: MunicipalityName;
    lat: number;
    lng: number;
    startDate: string;
    endDate: string;
    fetchedAtMs: number;
  }
): HistoricalClimateBundle | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const dRaw = r.daily && typeof r.daily === "object" ? (r.daily as Record<string, unknown>) : null;
  const times = dRaw && Array.isArray(dRaw.time) ? dRaw.time : [];
  if (!times.length) return null;

  const maxArr = dRaw && Array.isArray(dRaw.temperature_2m_max) ? dRaw.temperature_2m_max : [];
  const minArr = dRaw && Array.isArray(dRaw.temperature_2m_min) ? dRaw.temperature_2m_min : [];
  const meanArr = dRaw && Array.isArray(dRaw.temperature_2m_mean) ? dRaw.temperature_2m_mean : [];
  const precipArr = dRaw && Array.isArray(dRaw.precipitation_sum) ? dRaw.precipitation_sum : [];

  const buckets = new Map<
    string,
    {
      year: number;
      month: number;
      maxSum: number;
      maxCnt: number;
      minSum: number;
      minCnt: number;
      meanSum: number;
      meanCnt: number;
      precipSum: number;
      rainyDays: number;
      sampleDays: number;
    }
  >();

  let hottestDay: { date: string; maxC: number } | null = null;
  let wettestDay: { date: string; precipMm: number } | null = null;

  for (let i = 0; i < times.length; i++) {
    const dt = typeof times[i] === "string" ? (times[i] as string) : null;
    if (!dt || !/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
    const key = dt.slice(0, 7);
    const year = Number(dt.slice(0, 4));
    const month = Number(dt.slice(5, 7));
    if (month < 1 || month > 12) continue;

    let b = buckets.get(key);
    if (!b) {
      b = {
        year,
        month,
        maxSum: 0,
        maxCnt: 0,
        minSum: 0,
        minCnt: 0,
        meanSum: 0,
        meanCnt: 0,
        precipSum: 0,
        rainyDays: 0,
        sampleDays: 0
      };
      buckets.set(key, b);
    }
    const tMax = safeNum(maxArr[i], -20, 60);
    const tMin = safeNum(minArr[i], -30, 50);
    const tMean = safeNum(meanArr[i], -25, 55);
    const pr = safeNum(precipArr[i], 0, 1500);
    if (tMax !== null) {
      b.maxSum += tMax;
      b.maxCnt++;
      if (!hottestDay || tMax > hottestDay.maxC) hottestDay = { date: dt, maxC: Math.round(tMax * 10) / 10 };
    }
    if (tMin !== null) {
      b.minSum += tMin;
      b.minCnt++;
    }
    if (tMean !== null) {
      b.meanSum += tMean;
      b.meanCnt++;
    }
    if (pr !== null) {
      b.precipSum += pr;
      if (pr >= 1.0) b.rainyDays++;
      if (!wettestDay || pr > wettestDay.precipMm) wettestDay = { date: dt, precipMm: Math.round(pr * 10) / 10 };
    }
    b.sampleDays++;
  }

  const monthly: MonthlyClimateSummary[] = Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, b]) => ({
      monthKey,
      year: b.year,
      month: b.month,
      label: MONTH_LABELS[b.month - 1] || monthKey,
      avgMaxC: b.maxCnt > 0 ? Math.round((b.maxSum / b.maxCnt) * 10) / 10 : null,
      avgMinC: b.minCnt > 0 ? Math.round((b.minSum / b.minCnt) * 10) / 10 : null,
      avgMeanC: b.meanCnt > 0 ? Math.round((b.meanSum / b.meanCnt) * 10) / 10 : null,
      totalPrecipMm: Math.round(b.precipSum * 10) / 10,
      rainyDays: b.rainyDays,
      sampleDays: b.sampleDays
    }));

  if (!monthly.length) return null;

  const recent12 = monthly.slice(-12);
  const prior12 = monthly.length >= 24 ? monthly.slice(-24, -12) : monthly.length > 12 ? monthly.slice(0, monthly.length - 12) : [];

  const avgOf = (arr: MonthlyClimateSummary[]) => {
    const vals = arr.map((m) => m.avgMeanC).filter((v): v is number => v !== null);
    if (!vals.length) return null;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  };

  return {
    municipality: meta.municipality,
    lat: meta.lat,
    lng: meta.lng,
    gridLat: safeNum(r.latitude, -90, 90) ?? meta.lat,
    gridLng: safeNum(r.longitude, -180, 180) ?? meta.lng,
    startDate: meta.startDate,
    endDate: meta.endDate,
    fetchedAtMs: meta.fetchedAtMs,
    source: "Open-Meteo ERA5 Reanalysis",
    dataKind: "historical_reanalysis",
    monthly,
    recent12TotalRainMm: Math.round(recent12.reduce((a, m) => a + m.totalPrecipMm, 0) * 10) / 10,
    prior12TotalRainMm:
      prior12.length >= 6
        ? Math.round(prior12.reduce((a, m) => a + m.totalPrecipMm, 0) * 10) / 10
        : null,
    recent12AvgMeanC: avgOf(recent12),
    prior12AvgMeanC: prior12.length >= 6 ? avgOf(prior12) : null,
    hottestDay,
    wettestDay
  };
}

function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dl = (lng2 - lng1) * toRad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Classifies maximum sustained wind (km/h) per PAGASA Tropical Cyclone scale.
 */
export function classifyCycloneCategoryKmh(windKmh: number | null | undefined): string {
  if (typeof windKmh !== "number" || !Number.isFinite(windKmh) || windKmh <= 0) {
    return "Active Disturbance";
  }
  if (windKmh >= 185) return "Super Typhoon (STY)";
  if (windKmh >= 118) return "Typhoon (TY)";
  if (windKmh >= 89) return "Severe Tropical Storm (STS)";
  if (windKmh >= 62) return "Tropical Storm (TS)";
  return "Tropical Depression (TD)";
}

/**
 * Checks whether a WGS84 point falls inside the official 6-vertex DOST-PAGASA
 * Philippine Area of Responsibility (PAR) polygon:
 * (25°N,120°E) → (25°N,135°E) → (5°N,135°E) → (5°N,115°E) → (15°N,115°E) → (21°N,120°E).
 */
export function isInsidePar(lat: number, lng: number): boolean {
  if (lat < 5 || lat > 25 || lng < 115 || lng > 135) return false;
  if (lat > 21 && lng < 120) return false;
  if (lng < 120 && lat > 15 + (lng - 115) * 1.2) return false;
  return true;
}

const BOAC_LAT = 13.4483;
const BOAC_LNG = 121.8418;

/**
 * Pure parser for NASA EONET v3 Severe Storms endpoint.
 * Strictly reads real reported track geometries; never invents forecast cones or categories.
 */
export function parseNasaEonetStormsResponse(raw: unknown): TropicalCycloneItem[] {
  if (!raw || typeof raw !== "object") return [];
  const events = (raw as { events?: unknown }).events;
  if (!Array.isArray(events)) return [];

  const storms: TropicalCycloneItem[] = [];
  for (const item of events) {
    if (!item || typeof item !== "object") continue;
    const ev = item as Record<string, unknown>;
    const id = typeof ev.id === "string" ? ev.id.trim() : "";
    const title = typeof ev.title === "string" ? ev.title.trim() : "";
    if (!id || !title) continue;

    const geomArr = Array.isArray(ev.geometry) ? ev.geometry : [];
    const track: CycloneTrackPoint[] = [];
    for (const g of geomArr) {
      if (!g || typeof g !== "object") continue;
      const gr = g as Record<string, unknown>;
      const coords = Array.isArray(gr.coordinates) ? gr.coordinates : null;
      if (!coords || coords.length < 2) continue;
      const lng = safeNum(coords[0], -180, 180);
      const lat = safeNum(coords[1], -90, 90);
      const dateIso = typeof gr.date === "string" ? gr.date : "";
      const timeMs = Date.parse(dateIso);
      if (lat === null || lng === null || !Number.isFinite(timeMs)) continue;

      const mag = safeNum(gr.magnitudeValue, 0, 260);
      const unit = typeof gr.magnitudeUnit === "string" ? gr.magnitudeUnit.toLowerCase() : "";
      const windKts = mag !== null && unit.includes("kt") ? Math.round(mag) : null;
      const windKmh =
        windKts !== null
          ? Math.round(windKts * 1.852)
          : mag !== null && (unit.includes("km") || unit.includes("kph"))
            ? Math.round(mag)
            : null;
      track.push({ dateIso, timeMs, lat, lng, windKts, windKmh });
    }
    if (!track.length) continue;
    track.sort((a, b) => a.timeMs - b.timeMs);

    const latest = track[track.length - 1];
    const prev = track.length >= 2 ? track[track.length - 2] : null;
    let movementCompass: string | null = null;
    let movementKmh: number | null = null;
    if (prev && latest.timeMs > prev.timeMs) {
      const distKm = haversineKm(prev.lat, prev.lng, latest.lat, latest.lng);
      const dtHrs = (latest.timeMs - prev.timeMs) / 3600_000;
      if (dtHrs >= 0.5 && distKm >= 2) {
        movementKmh = Math.round(distKm / dtHrs);
        movementCompass = degreesToCompass(computeBearingDeg(prev.lat, prev.lng, latest.lat, latest.lng));
      }
    }

    const sources = Array.isArray(ev.sources) ? ev.sources : [];
    const firstSrc = sources[0] && typeof sources[0] === "object" ? (sources[0] as Record<string, unknown>) : null;
    const sourceAgency = typeof firstSrc?.id === "string" && firstSrc.id ? firstSrc.id : "NASA EONET";
    const rawSrcUrl = typeof firstSrc?.url === "string" ? firstSrc.url.trim() : "";
    const rawLink = typeof ev.link === "string" ? ev.link.trim() : "";
    const eonetUrl = /^https:\/\//i.test(rawLink) ? rawLink : "https://eonet.gsfc.nasa.gov/";
    const sourceUrl = /^https:\/\//i.test(rawSrcUrl) ? rawSrcUrl : eonetUrl;

    const inPar = isInsidePar(latest.lat, latest.lng);
    const inWestPac = latest.lat >= 0 && latest.lat <= 45 && latest.lng >= 100 && latest.lng <= 180;
    const distanceFromMarinduqueKm = Math.round(haversineKm(BOAC_LAT, BOAC_LNG, latest.lat, latest.lng));

    storms.push({
      id,
      title: title.slice(0, 120),
      sourceAgency,
      sourceUrl,
      eonetUrl,
      categoryLabel: classifyCycloneCategoryKmh(latest.windKmh),
      latestLat: latest.lat,
      latestLng: latest.lng,
      latestTimeIso: latest.dateIso,
      latestTimeMs: latest.timeMs,
      maxWindKts: latest.windKts,
      maxWindKmh: latest.windKmh,
      movementCompass,
      movementKmh,
      distanceFromMarinduqueKm,
      inPar,
      inWestPac,
      track: track.slice(-30),
      dataKind: "official_advisory"
    });
  }

  // Sort: PAR first, then Western North Pacific, then closest to Marinduque
  storms.sort((a, b) => {
    if (a.inPar !== b.inPar) return a.inPar ? -1 : 1;
    if (a.inWestPac !== b.inWestPac) return a.inWestPac ? -1 : 1;
    return a.distanceFromMarinduqueKm - b.distanceFromMarinduqueKm;
  });

  return storms;
}
