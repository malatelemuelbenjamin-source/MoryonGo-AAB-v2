import type { MarinduquePlace, StopData, TripPlan } from "../types/moryon";
import type { MunicipalityName } from "../types/weather";
import type {
  AmbientLightNode,
  LightGlowColorKey,
  LightingCategory,
  LightingFacilityType,
  LightingLocationRecord,
  MunicipalityLightingCoverage,
  NewLightingRecordInput,
  NightVisionMode,
  NightVisionPrefs,
  OsmStreetLampNode,
  RouteNightLightingReport,
  SolarPhase,
  SolarState
} from "../types/nightVision";
import { BASELINE_MARINDUQUE_SETTLEMENTS } from "../data/marinduqueSettlements";
import { MUNI_CENTERS } from "../constants/marinduque";
import { haversineKm, parseIsoTimeMs } from "./weatherValidation";

/** Default Marinduque astronomical reference point (Boac provincial capital). */
export const MARINDUQUE_SOLAR_LAT = 13.4483;
export const MARINDUQUE_SOLAR_LNG = 121.8418;

/** Fixed UTC+8 offset for Asia/Manila (Philippines does not observe DST). */
export const MANILA_OFFSET_MS = 8 * 3600_000;

/** Strict Marinduque island + outer islands bounding box (rejects open sea / off-island points). */
export const MARINDUQUE_LIGHTING_BOUNDS = {
  minLat: 13.15,
  maxLat: 13.62,
  minLng: 121.76,
  maxLng: 122.22
} as const;

/** Smooth dusk/dawn transition window offsets relative to official sunrise & sunset. */
export const TRANSITION_WINDOW_MS = {
  /** Begin dimming gently 10 min before official sunset. */
  preSunsetMs: 10 * 60_000,
  /** Reach full night 26 min after sunset (civil twilight dusk). */
  postSunsetMs: 26 * 60_000,
  /** Begin brightening gently 26 min before sunrise (civil twilight dawn). */
  preSunriseMs: 26 * 60_000,
  /** Reach full daylight 10 min after official sunrise. */
  postSunriseMs: 10 * 60_000
} as const;

export const DEFAULT_NIGHT_VISION_PREFS: NightVisionPrefs = {
  mode: "auto",
  useLiveSunriseSunset: true,
  lightingEnabled: true,
  showBarangayLighting: true,
  showFacilityLighting: true,
  showStreetlights: true,
  showEstimatedAmbient: true,
  animationsEnabled: true,
  animationIntensity: "subtle",
  respectReducedMotion: true,
  nightBrightness: 1.0,
  autoSunriseEnabled: true,
  morningAtmosphereEnabled: true,
  sunriseAnimationEnabled: true,
  softMorningLightEnabled: true,
  morningMistEnabled: true,
  sunriseIntensity: "normal",
  sunriseTimingPreset: "standard"
};

export const LIGHTING_TYPE_LABELS: Record<
  LightingFacilityType,
  { en: string; fil: string; icon: string; category: LightingCategory; colorKey: LightGlowColorKey }
> = {
  streetlight: {
    en: "Streetlight / Lamp Post",
    fil: "Ilaw sa Kalsada",
    icon: "💡",
    category: "road_streetlight",
    colorKey: "street_led"
  },
  lit_road_segment: {
    en: "Lit Road Section",
    fil: "May Ilaw na Kalsada",
    icon: "🛣️",
    category: "road_streetlight",
    colorKey: "warm_sodium"
  },
  barangay_hall: {
    en: "Barangay Hall",
    fil: "Barangay Hall",
    icon: "🏛️",
    category: "barangay_center",
    colorKey: "civic_gold"
  },
  municipal_hall: {
    en: "Municipal Hall",
    fil: "Munisipyo",
    icon: "🏢",
    category: "urban_center",
    colorKey: "civic_gold"
  },
  public_market: {
    en: "Public Market",
    fil: "Palengke",
    icon: "🛒",
    category: "urban_center",
    colorKey: "warm_amber"
  },
  school: {
    en: "School / Campus",
    fil: "Paaralan",
    icon: "🏫",
    category: "public_facility",
    colorKey: "civic_gold"
  },
  church: {
    en: "Church / Place of Worship",
    fil: "Simbahan",
    icon: "⛪",
    category: "public_facility",
    colorKey: "warm_amber"
  },
  hospital_health: {
    en: "Hospital / Health Center",
    fil: "Ospital / Health Center",
    icon: "🏥",
    category: "public_facility",
    colorKey: "street_led"
  },
  terminal: {
    en: "Public Transport Terminal",
    fil: "Terminal",
    icon: "🚐",
    category: "urban_center",
    colorKey: "warm_sodium"
  },
  port_coastal: {
    en: "Port / Coastal Facility",
    fil: "Pantalan / Baybayin",
    icon: "⚓",
    category: "coastal_port",
    colorKey: "coastal_cyan"
  },
  commercial: {
    en: "Commercial Establishment",
    fil: "Tindahan / Negosyo",
    icon: "🏪",
    category: "commercial",
    colorKey: "warm_amber"
  },
  community_plaza: {
    en: "Community Plaza / Court",
    fil: "Plasa / Covered Court",
    icon: "🏟️",
    category: "barangay_center",
    colorKey: "warm_sodium"
  }
};

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Deterministic pseudo-random offset in [0, 2pi) for calm, non-synchronized breathing glow. */
export function hashPhase(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 6283) / 1000;
}

/** Extracts `YYYY-MM-DD` and local clock components in `Asia/Manila` (UTC+8). */
export function getManilaDateParts(utcMs: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateIso: string;
  midnightUtcMs: number;
  dayOfYear: number;
} {
  const shifted = new Date(utcMs + MANILA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dateIso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const midnightUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0) - MANILA_OFFSET_MS;
  const jan1Ms = Date.UTC(year, 0, 1, 0, 0, 0);
  const curDayMs = Date.UTC(year, month - 1, day, 0, 0, 0);
  const dayOfYear = Math.floor((curDayMs - jan1Ms) / 86_400_000) + 1;
  return { year, month, day, hour, minute, second, dateIso, midnightUtcMs, dayOfYear };
}

export function formatPhtClock(utcMs: number): string {
  const p = getManilaDateParts(utcMs);
  const suffix = p.hour >= 12 ? "PM" : "AM";
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${h12}:${String(p.minute).padStart(2, "0")} ${suffix}`;
}

/**
 * Pure NOAA General Solar Position algorithm calculating actual local sunrise, sunset,
 * and solar elevation angle for any date and latitude/longitude in `Asia/Manila` (UTC+8).
 * Works completely offline with accuracy within ~1–2 minutes of PAGASA astronomical tables.
 */
export function computeNoaaSolarTimes(
  utcMs: number,
  lat = MARINDUQUE_SOLAR_LAT,
  lng = MARINDUQUE_SOLAR_LNG
): {
  sunriseMs: number;
  sunsetMs: number;
  solarNoonMs: number;
  solarAltitudeDeg: number;
} {
  const parts = getManilaDateParts(utcMs);
  const daysInYear =
    (parts.year % 4 === 0 && parts.year % 100 !== 0) || parts.year % 400 === 0 ? 366 : 365;
  const localHourFrac = parts.hour + parts.minute / 60 + parts.second / 3600;

  const calcAngles = (hourFrac: number) => {
    const gamma =
      ((2 * Math.PI) / daysInYear) * (parts.dayOfYear - 1 + (hourFrac - 12) / 24);
    const eqTimeMin =
      229.18 *
      (0.000075 +
        0.001868 * Math.cos(gamma) -
        0.032077 * Math.sin(gamma) -
        0.014615 * Math.cos(2 * gamma) -
        0.040849 * Math.sin(2 * gamma));
    const declRad =
      0.006918 -
      0.399912 * Math.cos(gamma) +
      0.070257 * Math.sin(gamma) -
      0.006758 * Math.cos(2 * gamma) +
      0.000907 * Math.sin(2 * gamma) -
      0.002697 * Math.cos(3 * gamma) +
      0.00148 * Math.sin(3 * gamma);
    return { eqTimeMin, declRad };
  };

  // Use noon for daily sunrise/sunset equation of time & declination
  const noonAngles = calcAngles(12);
  const latRad = lat * DEG_TO_RAD;
  const zenithRad = 90.833 * DEG_TO_RAD; // Standard refraction + solar disc radius (-0.833°)
  const cosHa = Math.max(
    -1,
    Math.min(
      1,
      Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(noonAngles.declRad)) -
        Math.tan(latRad) * Math.tan(noonAngles.declRad)
    )
  );
  const haDeg = Math.acos(cosHa) * RAD_TO_DEG;

  const tzOffsetHrs = 8; // Asia/Manila UTC+8
  const solarNoonMin = 720 - 4 * lng - noonAngles.eqTimeMin + tzOffsetHrs * 60;
  const sunriseMin = solarNoonMin - haDeg * 4;
  const sunsetMin = solarNoonMin + haDeg * 4;

  // Instantaneous solar altitude at utcMs
  const curAngles = calcAngles(localHourFrac);
  const trueSolarTimeMin =
    (localHourFrac * 60 + curAngles.eqTimeMin + 4 * lng - 60 * tzOffsetHrs + 1440) % 1440;
  const hourAngleDeg = trueSolarTimeMin / 4 - 180;
  const sinAlt =
    Math.sin(latRad) * Math.sin(curAngles.declRad) +
    Math.cos(latRad) * Math.cos(curAngles.declRad) * Math.cos(hourAngleDeg * DEG_TO_RAD);
  const solarAltitudeDeg = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD_TO_DEG;

  return {
    sunriseMs: Math.round(parts.midnightUtcMs + sunriseMin * 60_000),
    sunsetMs: Math.round(parts.midnightUtcMs + sunsetMin * 60_000),
    solarNoonMs: Math.round(parts.midnightUtcMs + solarNoonMin * 60_000),
    solarAltitudeDeg: Math.round(solarAltitudeDeg * 10) / 10
  };
}

/**
 * Evaluates current Marinduque day/sunset/night/sunrise state using live Open-Meteo sunrise/sunset
 * when available for today's Manila date, automatically falling back to exact NOAA solar math.
 */
export function evaluateSolarState(
  nowMs: number,
  options?: {
    openMeteoSunriseIso?: string | null;
    openMeteoSunsetIso?: string | null;
    useLiveProvider?: boolean;
    lat?: number;
    lng?: number;
  }
): SolarState {
  const lat = options?.lat ?? MARINDUQUE_SOLAR_LAT;
  const lng = options?.lng ?? MARINDUQUE_SOLAR_LNG;
  const parts = getManilaDateParts(nowMs);
  const noaa = computeNoaaSolarTimes(nowMs, lat, lng);

  let sunriseMs = noaa.sunriseMs;
  let sunsetMs = noaa.sunsetMs;
  let source: SolarState["source"] = "noaa_astronomical";

  if (options?.useLiveProvider !== false && options?.openMeteoSunriseIso && options?.openMeteoSunsetIso) {
    const parsedSr = parseIsoTimeMs(options.openMeteoSunriseIso);
    const parsedSs = parseIsoTimeMs(options.openMeteoSunsetIso);
    if (parsedSr !== null && parsedSs !== null && parsedSs > parsedSr) {
      const srDate = getManilaDateParts(parsedSr).dateIso;
      const ssDate = getManilaDateParts(parsedSs).dateIso;
      const srDiffMin = Math.abs(parsedSr - noaa.sunriseMs) / 60_000;
      const ssDiffMin = Math.abs(parsedSs - noaa.sunsetMs) / 60_000;
      // Only trust provider sunrise/sunset if it matches today's PHT date and is astronomically plausible (±35 min)
      if (srDate === parts.dateIso && ssDate === parts.dateIso && srDiffMin <= 35 && ssDiffMin <= 35) {
        sunriseMs = parsedSr;
        sunsetMs = parsedSs;
        source = "open_meteo_daily";
      }
    }
  }

  const dawnStart = sunriseMs - TRANSITION_WINDOW_MS.preSunriseMs;
  const dawnEnd = sunriseMs + TRANSITION_WINDOW_MS.postSunriseMs;
  const duskStart = sunsetMs - TRANSITION_WINDOW_MS.preSunsetMs;
  const duskEnd = sunsetMs + TRANSITION_WINDOW_MS.postSunsetMs;

  let phase: SolarPhase;
  let nightFactor: number;
  let nextTransitionKind: SolarState["nextTransitionKind"];
  let nextTransitionMs: number;

  if (nowMs < dawnStart) {
    phase = "night";
    nightFactor = 1;
    nextTransitionKind = "sunrise";
    nextTransitionMs = sunriseMs;
  } else if (nowMs < dawnEnd) {
    phase = "sunrise_transition";
    nightFactor = 1 - smoothstep(dawnStart, dawnEnd, nowMs);
    nextTransitionKind = "day_full";
    nextTransitionMs = dawnEnd;
  } else if (nowMs < duskStart) {
    phase = "day";
    nightFactor = 0;
    nextTransitionKind = "sunset";
    nextTransitionMs = sunsetMs;
  } else if (nowMs < duskEnd) {
    phase = "sunset_transition";
    nightFactor = smoothstep(duskStart, duskEnd, nowMs);
    nextTransitionKind = "night_full";
    nextTransitionMs = duskEnd;
  } else {
    phase = "night";
    nightFactor = 1;
    nextTransitionKind = "sunrise";
    nextTransitionMs = computeNoaaSolarTimes(nowMs + 86_400_000, lat, lng).sunriseMs;
  }

  return {
    nowMs,
    manilaDateIso: parts.dateIso,
    manilaTimeLabel: formatPhtClock(nowMs),
    phase,
    nightFactor: Math.round(nightFactor * 1000) / 1000,
    sunriseMs,
    sunsetMs,
    sunriseLabelPht: formatPhtClock(sunriseMs),
    sunsetLabelPht: formatPhtClock(sunsetMs),
    solarAltitudeDeg: noaa.solarAltitudeDeg,
    source,
    nextTransitionKind,
    nextTransitionMs,
    nextTransitionLabelPht: formatPhtClock(nextTransitionMs)
  };
}

export function resolveEffectiveNightFactor(mode: NightVisionMode, solar: SolarState): number {
  if (mode === "day") return 0;
  if (mode === "night") return 1;
  return solar.nightFactor;
}

export function describeSolarPhase(phase: SolarPhase, fil: boolean): string {
  switch (phase) {
    case "day":
      return fil ? "Araw (Daytime)" : "Daytime";
    case "sunset_transition":
      return fil ? "Takipsilim (Sunset Transition)" : "Sunset Transition";
    case "night":
      return fil ? "Gabi (Night Vision)" : "Nighttime";
    case "sunrise_transition":
      return fil ? "Bukang-liwayway (Sunrise)" : "Sunrise Transition";
  }
}

export function sanitizeNightVisionPrefs(raw: unknown): NightVisionPrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_NIGHT_VISION_PREFS };
  const r = raw as Partial<NightVisionPrefs>;
  const mode: NightVisionMode =
    r.mode === "day" || r.mode === "night" || r.mode === "auto" ? r.mode : "auto";
  const animIntensity =
    r.animationIntensity === "off" ||
    r.animationIntensity === "subtle" ||
    r.animationIntensity === "standard"
      ? r.animationIntensity
      : "subtle";
  const brightness =
    typeof r.nightBrightness === "number" && Number.isFinite(r.nightBrightness)
      ? Math.max(0.75, Math.min(1.3, Math.round(r.nightBrightness * 100) / 100))
      : 1.0;

  const sunriseIntensity =
    r.sunriseIntensity === "low" ||
    r.sunriseIntensity === "normal" ||
    r.sunriseIntensity === "high"
      ? r.sunriseIntensity
      : "normal";
  const sunriseTimingPreset =
    r.sunriseTimingPreset === "compact" ||
    r.sunriseTimingPreset === "standard" ||
    r.sunriseTimingPreset === "extended"
      ? r.sunriseTimingPreset
      : "standard";

  return {
    mode,
    useLiveSunriseSunset: r.useLiveSunriseSunset !== false,
    lightingEnabled: r.lightingEnabled !== false,
    showBarangayLighting: r.showBarangayLighting !== false,
    showFacilityLighting: r.showFacilityLighting !== false,
    showStreetlights: r.showStreetlights !== false,
    showEstimatedAmbient: r.showEstimatedAmbient !== false,
    animationsEnabled: r.animationsEnabled !== false,
    animationIntensity: animIntensity,
    respectReducedMotion: r.respectReducedMotion !== false,
    nightBrightness: brightness,
    autoSunriseEnabled: r.autoSunriseEnabled !== false,
    morningAtmosphereEnabled: r.morningAtmosphereEnabled !== false,
    sunriseAnimationEnabled: r.sunriseAnimationEnabled !== false,
    softMorningLightEnabled: r.softMorningLightEnabled !== false,
    morningMistEnabled: r.morningMistEnabled !== false,
    sunriseIntensity,
    sunriseTimingPreset
  };
}

/** Validates a coordinate falls inside Marinduque bounds (rejects NaN, Null Island, open sea). */
export function isValidMarinduqueLightingCoord(lat: number, lng: number): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) return false;
  return (
    lat >= MARINDUQUE_LIGHTING_BOUNDS.minLat &&
    lat <= MARINDUQUE_LIGHTING_BOUNDS.maxLat &&
    lng >= MARINDUQUE_LIGHTING_BOUNDS.minLng &&
    lng <= MARINDUQUE_LIGHTING_BOUNDS.maxLng
  );
}

/** Finds nearest known PSGC barangay name and municipality for a valid Marinduque coordinate. */
export function resolveNearestBarangay(
  lat: number,
  lng: number
): { municipality: MunicipalityName; barangay: string; distanceKm: number } {
  let best = BASELINE_MARINDUQUE_SETTLEMENTS[0];
  let bestKm = Infinity;
  for (const s of BASELINE_MARINDUQUE_SETTLEMENTS) {
    const d = haversineKm(lat, lng, s.lat, s.lng);
    if (d < bestKm) {
      bestKm = d;
      best = s;
    }
  }
  return {
    municipality: best.municipality as MunicipalityName,
    barangay: best.name,
    distanceKm: Math.round(bestKm * 100) / 100
  };
}

export function validateLightingRecordInput(
  input: NewLightingRecordInput
): { valid: true; safeSourceUrl?: string } | { valid: false; reason: string } {
  const name = (input.name || "").trim();
  if (name.length < 2 || name.length > 100) {
    return { valid: false, reason: "Name must be between 2 and 100 characters." };
  }
  if (!isValidMarinduqueLightingCoord(input.lat, input.lng)) {
    return {
      valid: false,
      reason: "Coordinates must fall inside Marinduque (13.15–13.62°N, 121.76–122.22°E)."
    };
  }
  const brgy = (input.barangay || "").trim();
  if (!brgy) {
    return { valid: false, reason: "Please select or enter a Marinduque barangay." };
  }
  const src = (input.source || "").trim();
  if (src.length < 2) {
    return { valid: false, reason: "Please specify a data source (e.g. LGU inventory, field survey)." };
  }
  if (!(input.lightingType in LIGHTING_TYPE_LABELS)) {
    return { valid: false, reason: "Unsupported lighting type." };
  }
  if (
    input.lampCount !== undefined &&
    (!Number.isFinite(input.lampCount) || input.lampCount < 1 || input.lampCount > 500)
  ) {
    return { valid: false, reason: "Lamp count must be between 1 and 500." };
  }
  const rawUrl = (input.sourceUrl || "").trim();
  if (rawUrl && !/^https:\/\//i.test(rawUrl)) {
    return { valid: false, reason: "Source URL must use secure https:// protocol." };
  }
  return { valid: true, safeSourceUrl: rawUrl || undefined };
}

/** Prevents duplicate lighting submissions within 15 meters of an existing active record of the same type. */
export function findDuplicateLightingRecord(
  records: LightingLocationRecord[],
  lat: number,
  lng: number,
  lightingType: LightingFacilityType,
  excludeId?: string
): LightingLocationRecord | null {
  for (const r of records) {
    if (r.id === excludeId) continue;
    if (r.verificationStatus === "rejected" || r.verificationStatus === "retired") continue;
    if (r.lightingType !== lightingType) continue;
    const distM = haversineKm(lat, lng, r.lat, r.lng) * 1000;
    if (distM <= 15) return r;
  }
  return null;
}

/**
 * Creates a new lighting inventory record.
 * STRICT RULE: Admin-entered or community-submitted records NEVER start as verified;
 * they enter `pending_review` with `classification: "unavailable"` until explicitly verified.
 */
export function createPendingLightingRecord(
  input: NewLightingRecordInput,
  nowMs = Date.now(),
  id = `light_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`
): LightingLocationRecord {
  const def = LIGHTING_TYPE_LABELS[input.lightingType];
  const rawUrl = (input.sourceUrl || "").trim();
  return {
    id,
    name: input.name.trim().slice(0, 100),
    municipality: input.municipality,
    barangay: input.barangay.trim().slice(0, 80),
    lat: Math.round(input.lat * 1_000_000) / 1_000_000,
    lng: Math.round(input.lng * 1_000_000) / 1_000_000,
    lightingType: input.lightingType,
    category: def.category,
    classification: "unavailable",
    verificationStatus: "pending_review",
    source: input.source.trim().slice(0, 120),
    sourceUrl: /^https:\/\//i.test(rawUrl) ? rawUrl : undefined,
    lampCount: input.lampCount ? Math.max(1, Math.min(500, Math.round(input.lampCount))) : undefined,
    notes: input.notes ? input.notes.trim().slice(0, 280) : undefined,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    verifiedAtMs: null,
    verifiedBy: null,
    submittedBy: (input.submittedBy || "Admin / Field Reporter").trim().slice(0, 60)
  };
}

/** Coastal keywords matching real Marinduque ports/coastal barangays for accurate harbor tinting. */
const COASTAL_PORT_KEYWORDS = [
  "port",
  "pier",
  "wharf",
  "balanacan",
  "buyabod",
  "cawit",
  "laylay",
  "maniwaya",
  "poctoy",
  "gasan port",
  "malbog",
  "yook"
];

const URBAN_POBLACION_KEYWORDS = [
  "poblacion",
  "murallon",
  "san miguel",
  "isok",
  "mercado",
  "tampus",
  "banahaw",
  "maharlika",
  "lapu-lapu",
  "malusak",
  "dulong bayan",
  "bagong silang"
];

function isCoastalName(name: string): boolean {
  const lo = name.toLowerCase();
  return COASTAL_PORT_KEYWORDS.some((k) => lo.includes(k));
}

function isPoblacionName(name: string): boolean {
  const lo = name.toLowerCase();
  return URBAN_POBLACION_KEYWORDS.some((k) => lo.includes(k));
}

function mapPlaceCategoryToLight(
  place: MarinduquePlace
): { category: LightingCategory; colorKey: LightGlowColorKey; radius: number; intensity: number } | null {
  const cat = (place.category || "").toLowerCase();
  const sub = (place.subCategory || "").toLowerCase();
  const name = (place.name || "").toLowerCase();
  if (cat === "port" || cat === "beach" || sub.includes("ferry") || name.includes("port")) {
    return { category: "coastal_port", colorKey: "coastal_cyan", radius: 28, intensity: 0.42 };
  }
  if (cat === "terminal" || sub.includes("terminal") || name.includes("terminal")) {
    return { category: "urban_center", colorKey: "warm_sodium", radius: 30, intensity: 0.48 };
  }
  if (cat === "hospital" || cat === "health" || sub.includes("hospital") || sub.includes("clinic")) {
    return { category: "public_facility", colorKey: "street_led", radius: 26, intensity: 0.5 };
  }
  if (
    cat === "government" ||
    cat === "civic" ||
    sub.includes("townhall") ||
    name.includes("barangay hall") ||
    name.includes("municipal hall")
  ) {
    return { category: "public_facility", colorKey: "civic_gold", radius: 26, intensity: 0.46 };
  }
  if (cat === "market" || name.includes("public market") || name.includes("palengke")) {
    return { category: "urban_center", colorKey: "warm_amber", radius: 32, intensity: 0.52 };
  }
  if (cat === "school" || cat === "education" || sub.includes("school") || sub.includes("college")) {
    return { category: "public_facility", colorKey: "civic_gold", radius: 22, intensity: 0.34 };
  }
  if (cat === "church" || sub.includes("worship") || name.includes("church") || name.includes("cathedral")) {
    return { category: "public_facility", colorKey: "warm_amber", radius: 24, intensity: 0.4 };
  }
  if (
    cat === "commercial" ||
    cat === "food" ||
    cat === "lodging" ||
    cat === "bank" ||
    cat === "fuel" ||
    cat === "pharmacy"
  ) {
    return { category: "commercial", colorKey: "warm_amber", radius: 20, intensity: 0.35 };
  }
  return null;
}

/**
 * Builds the complete, strictly classified list of lighting visualization nodes
 * from verified records, real OSM streetlights (if loaded), and real Marinduque geographic data.
 * Never fabricates exact streetlight coordinates or illuminates random mountain/sea points.
 */
export function buildAmbientLightNodes(params: {
  prefs: NightVisionPrefs;
  verifiedRecords: LightingLocationRecord[];
  osmStreetLamps: OsmStreetLampNode[];
  stops: StopData[];
  places: MarinduquePlace[];
}): AmbientLightNode[] {
  const { prefs, verifiedRecords, osmStreetLamps, stops, places } = params;
  if (!prefs.lightingEnabled) return [];

  const nodes: AmbientLightNode[] = [];

  // 1. VERIFIED ADMIN / SURVEYED LIGHTING RECORDS (strictly verificationStatus === "verified")
  for (const r of verifiedRecords) {
    if (r.verificationStatus !== "verified") continue;
    if (!isValidMarinduqueLightingCoord(r.lat, r.lng)) continue;
    const isStreet = r.lightingType === "streetlight" || r.lightingType === "lit_road_segment";
    const isBrgy = r.lightingType === "barangay_hall" || r.lightingType === "community_plaza";
    if (isStreet && !prefs.showStreetlights) continue;
    if (isBrgy && !prefs.showBarangayLighting) continue;
    if (!isStreet && !isBrgy && !prefs.showFacilityLighting) continue;
    const def = LIGHTING_TYPE_LABELS[r.lightingType];
    const lampBoost = r.lampCount ? Math.min(1.4, 0.9 + Math.log10(r.lampCount + 1) * 0.35) : 1.0;
    nodes.push({
      id: `ver:${r.id}`,
      lat: r.lat,
      lng: r.lng,
      municipality: r.municipality,
      barangay: r.barangay,
      label: r.name,
      category: r.category,
      classification: "verified",
      colorKey: def.colorKey,
      baseRadiusPx: isStreet ? 14 * lampBoost : 28 * lampBoost,
      intensity: isStreet ? 0.78 : 0.72,
      minZoom: isStreet ? 13.0 : 11.4,
      phaseOffset: hashPhase(r.id)
    });
  }

  // 2. REAL OPENSTREETMAP OVERPASS STREETLIGHTS (only when genuinely fetched — never synthetic)
  if (prefs.showStreetlights) {
    for (const lamp of osmStreetLamps) {
      if (!isValidMarinduqueLightingCoord(lamp.lat, lamp.lng)) continue;
      nodes.push({
        id: `osm:${lamp.id}`,
        lat: lamp.lat,
        lng: lamp.lng,
        municipality: lamp.municipality,
        barangay: lamp.barangay,
        label: lamp.kind === "street_lamp" ? "OSM Street Lamp" : "OSM Lit Road",
        category: "road_streetlight",
        classification: "verified",
        colorKey: lamp.kind === "street_lamp" ? "street_led" : "warm_sodium",
        baseRadiusPx: lamp.kind === "street_lamp" ? 11 : 18,
        intensity: 0.72,
        minZoom: 13.2,
        phaseOffset: hashPhase(lamp.id)
      });
    }
  }

  // 3. ESTIMATED AMBIENT LIGHTING (strictly derived from real verified coordinates & clearly labeled)
  if (prefs.showEstimatedAmbient) {
    // 3a. Six Municipality Centers (Urban / Town Center ambient halos — visible zoomed out)
    if (prefs.showBarangayLighting || prefs.showFacilityLighting) {
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        const isMajorHub = mName === "Boac" || mName === "Santa Cruz";
        nodes.push({
          id: `est:muni:${mName}`,
          lat: mLat,
          lng: mLng,
          municipality: mName as MunicipalityName,
          label: `${mName} Town Center (Est. Ambient)`,
          category: "urban_center",
          classification: "estimated_ambient",
          colorKey: "warm_sodium",
          baseRadiusPx: isMajorHub ? 58 : 44,
          intensity: isMajorHub ? 0.54 : 0.44,
          minZoom: 8.0,
          phaseOffset: hashPhase(`muni:${mName}`)
        });
      }
    }

    // 3b. Verified Public Terminals, Ports & Major Stops (15 verified transport nodes)
    if (prefs.showFacilityLighting) {
      for (const s of stops) {
        if (!isValidMarinduqueLightingCoord(s.lat, s.lng)) continue;
        const coastal = isCoastalName(s.name || "");
        nodes.push({
          id: `est:stop:${s.id}`,
          lat: s.lat,
          lng: s.lng,
          municipality: (s.municipality || "Boac") as MunicipalityName,
          label: `${s.name} (Est. Ambient)`,
          category: coastal ? "coastal_port" : "urban_center",
          classification: "estimated_ambient",
          colorKey: coastal ? "coastal_cyan" : "warm_amber",
          baseRadiusPx: coastal ? 34 : 28,
          intensity: coastal ? 0.44 : 0.38,
          minZoom: coastal ? 9.8 : 11.2,
          phaseOffset: hashPhase(`stop:${s.id}`)
        });
      }
    }

    // 3c. 218 PSGC Barangay Centers — naturally tiered (poblacion & coastal brighter, rural dimmer)
    if (prefs.showBarangayLighting) {
      for (const brgy of BASELINE_MARINDUQUE_SETTLEMENTS) {
        if (!isValidMarinduqueLightingCoord(brgy.lat, brgy.lng)) continue;
        const coastal = isCoastalName(brgy.name);
        const poblacion = isPoblacionName(brgy.name);
        // Rural interior barangays appear only when zoomed into barangay level with subtle glow
        nodes.push({
          id: `est:brgy:${brgy.municipality}:${brgy.name}`,
          lat: brgy.lat,
          lng: brgy.lng,
          municipality: brgy.municipality as MunicipalityName,
          barangay: brgy.name,
          label: `Brgy. ${brgy.name} (Est. Ambient)`,
          category: poblacion
            ? "urban_center"
            : coastal
              ? "coastal_port"
              : "barangay_center",
          classification: "estimated_ambient",
          colorKey: coastal ? "coastal_cyan" : poblacion ? "warm_sodium" : "warm_amber",
          baseRadiusPx: poblacion ? 28 : coastal ? 22 : 16,
          intensity: poblacion ? 0.36 : coastal ? 0.28 : 0.18,
          minZoom: poblacion ? 11.4 : coastal ? 12.0 : 12.8,
          phaseOffset: hashPhase(`brgy:${brgy.municipality}:${brgy.name}`)
        });
      }
    }

    // 3d. Mapped Public Facilities & Establishments (visible at barangay/street zoom z >= 12.8)
    if (prefs.showFacilityLighting) {
      let facilityCount = 0;
      for (const p of places) {
        if (facilityCount >= 320) break;
        if (!isValidMarinduqueLightingCoord(p.lat, p.lng)) continue;
        const mapped = mapPlaceCategoryToLight(p);
        if (!mapped) continue;
        facilityCount += 1;
        nodes.push({
          id: `est:place:${p.id}`,
          lat: p.lat,
          lng: p.lng,
          municipality: (p.municipality || "Boac") as MunicipalityName,
          label: `${p.name} (Est. Ambient)`,
          category: mapped.category,
          classification: "estimated_ambient",
          colorKey: mapped.colorKey,
          baseRadiusPx: mapped.radius,
          intensity: mapped.intensity,
          minZoom: mapped.category === "commercial" ? 14.0 : 12.9,
          phaseOffset: hashPhase(`place:${p.id}`)
        });
      }
    }
  }

  return nodes;
}

/**
 * Zoom-adaptive viewport culling and lightweight spatial grid clustering so mobile GPUs
 * never draw thousands of overlapping light markers at once.
 */
export function selectVisibleLightsForZoom(
  allNodes: AmbientLightNode[],
  zoom: number,
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  options?: { isMobile?: boolean; isLowEnd?: boolean }
): AmbientLightNode[] {
  if (!allNodes.length) return [];
  const isLowEnd = Boolean(options?.isLowEnd);
  const isMobile = Boolean(options?.isMobile);

  // Strict per-frame light cap by device tier and zoom band
  const maxNodes =
    zoom < 11.4
      ? 16
      : zoom < 12.8
        ? isLowEnd
          ? 28
          : isMobile
            ? 42
            : 64
        : isLowEnd
          ? 54
          : isMobile
            ? 85
            : 150;

  // Pad viewport slightly so halos don't pop abruptly at screen edges
  const latPad = Math.max(0.015, (bounds.maxLat - bounds.minLat) * 0.14);
  const lngPad = Math.max(0.015, (bounds.maxLng - bounds.minLng) * 0.14);
  const minLa = bounds.minLat - latPad;
  const maxLa = bounds.maxLat + latPad;
  const minLo = bounds.minLng - lngPad;
  const maxLo = bounds.maxLng + lngPad;

  const eligible: AmbientLightNode[] = [];
  for (const n of allNodes) {
    if (zoom < n.minZoom) continue;
    if (n.lat < minLa || n.lat > maxLa || n.lng < minLo || n.lng > maxLo) continue;
    eligible.push(n);
  }

  // At street level (z >= 14.8), preserve individual verified nodes without clustering
  if (zoom >= 14.8 || eligible.length <= maxNodes) {
    // Prioritize verified nodes over estimated ambient when trimming
    if (eligible.length <= maxNodes) return eligible;
    return eligible
      .sort((a, b) => {
        if (a.classification !== b.classification) {
          return a.classification === "verified" ? -1 : 1;
        }
        return b.intensity - a.intensity;
      })
      .slice(0, maxNodes);
  }

  // Lightweight O(N) spatial grid clustering for dense intermediate zooms
  const cellDeg = zoom < 12.2 ? 0.018 : zoom < 13.5 ? 0.008 : 0.0035;
  const buckets = new Map<string, AmbientLightNode[]>();
  for (const n of eligible) {
    const gx = Math.floor(n.lng / cellDeg);
    const gy = Math.floor(n.lat / cellDeg);
    const key = `${n.classification === "verified" ? "v" : "e"}:${gx}:${gy}`;
    const arr = buckets.get(key);
    if (arr) arr.push(n);
    else buckets.set(key, [n]);
  }

  const clustered: AmbientLightNode[] = [];
  for (const [bKey, items] of buckets.entries()) {
    if (items.length === 1) {
      clustered.push(items[0]);
      continue;
    }
    let sumLat = 0;
    let sumLng = 0;
    let best = items[0];
    for (const it of items) {
      sumLat += it.lat;
      sumLng += it.lng;
      if (it.intensity > best.intensity) best = it;
    }
    const boost = Math.min(1.55, 1 + Math.log2(items.length) * 0.18);
    clustered.push({
      ...best,
      id: `cl:${bKey}`,
      lat: sumLat / items.length,
      lng: sumLng / items.length,
      baseRadiusPx: Math.round(best.baseRadiusPx * boost),
      intensity: Math.min(0.82, best.intensity * (1 + Math.min(0.35, items.length * 0.05))),
      clusterCount: items.length
    });
  }

  return clustered
    .sort((a, b) => {
      if (a.classification !== b.classification) {
        return a.classification === "verified" ? -1 : 1;
      }
      return b.intensity - a.intensity;
    })
    .slice(0, maxNodes);
}

/**
 * Computes transparent 6-municipality lighting coverage across all 218 PSGC barangays.
 */
export function computeMunicipalityLightingCoverage(params: {
  records: LightingLocationRecord[];
  osmStreetLamps: OsmStreetLampNode[];
  places: MarinduquePlace[];
}): MunicipalityLightingCoverage[] {
  const { records, osmStreetLamps, places } = params;
  const muniOrder: MunicipalityName[] = [
    "Boac",
    "Mogpog",
    "Gasan",
    "Buenavista",
    "Torrijos",
    "Santa Cruz"
  ];

  return muniOrder.map((municipality) => {
    const brgys = BASELINE_MARINDUQUE_SETTLEMENTS.filter((s) => s.municipality === municipality);
    const totalBarangays = brgys.length;
    const mRecords = records.filter((r) => r.municipality === municipality);
    const verifiedList = mRecords.filter((r) => r.verificationStatus === "verified");
    const pendingReview = mRecords.filter((r) => r.verificationStatus === "pending_review").length;
    const needsRecheck = mRecords.filter((r) => r.verificationStatus === "needs_recheck").length;
    const mLamps = osmStreetLamps.filter((l) => l.municipality === municipality);
    const mappedFacilities = places.filter(
      (p) => p.municipality === municipality && mapPlaceCategoryToLight(p) !== null
    ).length;

    const verifiedBrgySet = new Set<string>();
    for (const v of verifiedList) verifiedBrgySet.add(v.barangay.trim().toLowerCase());
    for (const l of mLamps) verifiedBrgySet.add(l.barangay.trim().toLowerCase());

    const barangaysWithVerifiedData = Math.min(totalBarangays, verifiedBrgySet.size);
    const barangaysUnavailableVerified = Math.max(0, totalBarangays - barangaysWithVerifiedData);

    const coverageStatus: MunicipalityLightingCoverage["coverageStatus"] =
      barangaysWithVerifiedData > 0
        ? "verified_partial"
        : totalBarangays > 0
          ? "estimated_only"
          : "unavailable";

    return {
      municipality,
      totalBarangays,
      verifiedRecords: verifiedList.length,
      pendingReview,
      needsRecheck,
      osmStreetLamps: mLamps.length,
      mappedFacilities,
      barangaysWithVerifiedData,
      barangaysWithEstimatedAmbient: totalBarangays,
      barangaysUnavailableVerified,
      coverageStatus
    };
  });
}

/**
 * Generates an honest, non-alarmist nighttime lighting summary along an active TripPlan.
 * NEVER claims a road is dangerous, unsafe, or unlit simply because lighting data is missing,
 * and NEVER modifies or reroutes the user's trip.
 */
export function analyzeRouteNightLighting(params: {
  plan: TripPlan | null;
  verifiedRecords: LightingLocationRecord[];
  osmStreetLamps: OsmStreetLampNode[];
  places: MarinduquePlace[];
}): RouteNightLightingReport | null {
  const { plan, verifiedRecords, osmStreetLamps, places } = params;
  if (!plan || !Array.isArray(plan.geometry) || plan.geometry.length === 0) return null;

  // Gather route vertices ([lng, lat] GeoJSON order on TripPlan.geometry)
  const rawPts: [number, number][] = [];
  for (const c of plan.geometry) {
    if (Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])) {
      rawPts.push([c[1], c[0]]); // [lat, lng]
    }
  }
  if (rawPts.length === 0) return null;

  // Downsample up to 18 evenly spaced checkpoints along the route for instant mobile computation
  const step = Math.max(1, Math.floor(rawPts.length / 18));
  const checkpoints: [number, number][] = [];
  for (let i = 0; i < rawPts.length; i += step) checkpoints.push(rawPts[i]);
  const lastPt = rawPts[rawPts.length - 1];
  if (
    checkpoints.length === 0 ||
    checkpoints[checkpoints.length - 1][0] !== lastPt[0] ||
    checkpoints[checkpoints.length - 1][1] !== lastPt[1]
  ) {
    checkpoints.push(lastPt);
  }

  const activeVerified = verifiedRecords.filter((r) => r.verificationStatus === "verified");
  const radiusKm = 0.22; // 220 m corridor buffer
  const matchedVerified = new Set<string>();
  const matchedOsm = new Set<string>();
  const matchedFacilities = new Set<string>();
  let checkpointsWithVerifiedData = 0;

  for (const [cLat, cLng] of checkpoints) {
    let cpHasVerified = false;
    for (const v of activeVerified) {
      if (haversineKm(cLat, cLng, v.lat, v.lng) <= radiusKm) {
        matchedVerified.add(v.id);
        cpHasVerified = true;
      }
    }
    for (const l of osmStreetLamps) {
      if (haversineKm(cLat, cLng, l.lat, l.lng) <= radiusKm) {
        matchedOsm.add(l.id);
        cpHasVerified = true;
      }
    }
    for (const p of places) {
      if (mapPlaceCategoryToLight(p) && haversineKm(cLat, cLng, p.lat, p.lng) <= 0.28) {
        matchedFacilities.add(p.id);
      }
    }
    if (cpHasVerified) checkpointsWithVerifiedData += 1;
  }

  const verifiedTotal = matchedVerified.size + matchedOsm.size;
  const checkpointsUnavailable = Math.max(0, checkpoints.length - checkpointsWithVerifiedData);

  const summaryEn =
    verifiedTotal > 0
      ? `${verifiedTotal} verified lighting point${verifiedTotal === 1 ? "" : "s"} & ${matchedFacilities.size} mapped facility/establishment${matchedFacilities.size === 1 ? "" : "s"} recorded along this route.`
      : matchedFacilities.size > 0
        ? `Streetlight inventory unavailable for this route (${matchedFacilities.size} mapped public facilities/establishments nearby).`
        : "Verified streetlight inventory is currently unavailable along this route corridor.";

  const summaryFil =
    verifiedTotal > 0
      ? `May ${verifiedTotal} beripikadong ilaw at ${matchedFacilities.size} nakamapang establisimyento sa rutang ito.`
      : matchedFacilities.size > 0
        ? `Walang opisyal na datos ng streetlight sa rutang ito (${matchedFacilities.size} nakamapang pasilidad sa malapit).`
        : "Wala pang beripikadong datos ng streetlight sa bahaging ito ng ruta.";

  return {
    routeId: `${plan.fromName}->${plan.toName}`,
    verifiedLightingPoints: matchedVerified.size,
    osmStreetLampsNearby: matchedOsm.size,
    mappedFacilitiesNearby: matchedFacilities.size,
    sampledCheckpoints: checkpoints.length,
    checkpointsWithVerifiedData,
    checkpointsUnavailable,
    totalDistanceKm: plan.totalDistanceKm,
    summaryEn,
    summaryFil,
    caveatEn:
      "Missing lighting data does not mean a road is unlit or unsafe — it reflects where official streetlight coordinates have not yet been surveyed.",
    caveatFil:
      "Ang kawalan ng datos ay hindi nangangahulugang madilim o delikado ang kalsada; wala pa lamang itong opisyal na tala ng streetlight."
  };
}
