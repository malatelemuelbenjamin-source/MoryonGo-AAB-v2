import { MARINDUQUE_BOUNDS } from "../constants/marinduque";
import type { MonitorRole } from "../types/moryon";
import type {
  TricycleFareAuditEntry,
  TricycleFareMutationResult,
  TricycleFareRecord,
  TricycleFareRecordInput,
  TricycleFareRecordPatch,
  TricycleFareSublocation,
  TricycleFareZone,
  TricycleFareZoneMutationResult,
  TricycleFareZoneOrigin,
  TricycleFareZonePatch,
  TricycleZoneNightTripNotice
} from "../types/tricycleFareMatrix";
import { haversineKm } from "../utils/geoMath";

export const ILAYA_II_ZONE_ID = "ilaya_ii_zone";
export const ILAYA_II_PAGE2_SEED_KEY = "ilaya_ii_zone:page2_v1";
export const ILAYA_II_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No ID No Discount)";

export const ILAYA_II_NIGHT_TRIP_NOTICE: TricycleZoneNightTripNotice = {
  title: "SPECIAL NIGHT TRIP FARE",
  operatingPeriod: "9:00 PM – 4:00 AM",
  baseDistanceKm: 3,
  baseDistanceLabel: "First three (3) kilometers",
  baseFare: 135.0,
  additionalPerKmFare: 10.0,
  additionalLabel: "₱10.00 for every kilometer thereafter.",
  note: "Official Special Night Trip Fare per Boac MTRB ILAYA II ZONE matrix (signed by Carlo Felizardo DC. Jacinto, Municipal Administrator / MTRB Chairman)."
};

export const ILAYA_II_PASSENGER_CAPACITY_NOTICE =
  "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS.";

export const SEASIDE_ZONE_ID = "seaside_zone";
export const SEASIDE_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No I.D No Discount)";

export const ILAYA_I_ZONE_ID = "ilaya_i_zone";
export const ILAYA_I_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No I.D No Discount)";

export const RIVERSIDE_ZONE_ID = "riverside_zone";
export const RIVERSIDE_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No I.D No Discount)";

export const POBLACION_ZONE_ID = "poblacion_zone";
export const POBLACION_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No I.D No Discount)";

export const SPECIAL_ZONE_I_ID = "special_zone_i";
export const SPECIAL_ZONE_I_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No I.D No Discount)";

export const SPECIAL_ZONE_I_ORIGIN: TricycleFareZoneOrigin = {
  name: "CAWIT CROSSING",
  latitude: 13.378766,
  longitude: 121.826252,
  coordinateSource:
    "OpenStreetMap · node/7168626204 (Marinduque Circumferential Rd & Cawit–Tugos Rd Junction, Brgy. Cawit, Boac)"
};

export const SPECIAL_ZONE_I_NIGHT_TRIP_NOTICE: TricycleZoneNightTripNotice = {
  title: "SPECIAL NIGHT TRIP FARE",
  operatingPeriod: "9:00 PM – 4:00 AM",
  baseDistanceKm: 3,
  baseDistanceLabel: "First three (3) kilometers",
  baseFare: 135.0,
  additionalPerKmFare: 10.0,
  additionalLabel: "₱10.00 for every kilometer thereafter.",
  note: "Official Special Night Trip Fare applies separately from the nine (9) regular origin-based destination fares from Cawit Crossing."
};

export const SPECIAL_ZONE_I_PASSENGER_CAPACITY_NOTICE =
  "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS.";

export const SPECIAL_ZONE_II_ID = "special_zone_ii";
export const SPECIAL_ZONE_II_DISCOUNT_COLUMN_LABEL =
  "Senior Citizen/PWD Student Fare (No I.D No Discount)";

export const SPECIAL_ZONE_II_NIGHT_TRIP_NOTICE: TricycleZoneNightTripNotice = {
  title: "SPECIAL NIGHT TRIP FARE",
  operatingPeriod: "9:00 PM – 4:00 AM",
  baseDistanceKm: 3,
  baseDistanceLabel: "First three (3) kilometers",
  baseFare: 135.0,
  additionalPerKmFare: 10.0,
  additionalLabel: "₱10.00 for every kilometer thereafter.",
  note: "Official Special Night Trip Fare applies separately from the two (2) regular directional fares (BAYAN - MANSIWAT and MANSIWAT - BAYAN)."
};

export const SPECIAL_ZONE_II_PASSENGER_CAPACITY_NOTICE =
  "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS.";

export const SPECIAL_ZONE_II_BAYAN_COORD = {
  name: "BAYAN",
  latitude: 13.4488,
  longitude: 121.84,
  coordinateSource:
    "PhilAtlas PSGC & OpenStreetMap · node/10804280693 (Brgy. San Miguel Poblacion / Boac Town Proper, Boac, Marinduque)"
} as const;

export const SPECIAL_ZONE_II_MANSIWAT_COORD = {
  name: "MANSIWAT",
  latitude: 13.4296,
  longitude: 121.8466,
  coordinateSource:
    "PhilAtlas PSGC & OpenStreetMap · node/7634629045 (Brgy. Mansiwat proper, Boac, Marinduque)"
} as const;

export const LOCATION_PENDING_LABEL = "LOCATION PENDING VERIFICATION";

// Fallback map focus around Ilaya II corridor (Maybo / Malbog / Tumapon / Daig / Poctoy / Bamban / Catubugan / Balagasan / Mainit in Boac, Marinduque)
export const ILAYA_II_DEFAULT_VIEWPORT = {
  lat: 13.4288,
  lng: 121.8726,
  zoom: 12.9
} as const;

// Fallback map focus around Boac seaside coastal corridor (Santol to Cawit)
export const SEASIDE_DEFAULT_VIEWPORT = {
  lat: 13.414,
  lng: 121.827,
  zoom: 13.0
} as const;

// Fallback map focus around Boac Ilaya I upland corridor (Agot / Pawa / Agumaymayan / Bantay / Puyog / Ogbac)
export const ILAYA_I_DEFAULT_VIEWPORT = {
  lat: 13.438,
  lng: 121.8847,
  zoom: 13.1
} as const;

// Fallback map focus around Boac Riverside coastal & river corridor (Bantad / Tanza / Maligaya / Tabi / Poras / Lupac / Tabigue / Balogo / Pili / Buliasnin)
export const RIVERSIDE_DEFAULT_VIEWPORT = {
  lat: 13.463903,
  lng: 121.832555,
  zoom: 13.7
} as const;

// Fallback map focus around Boac Poblacion core, Mataas na Bayan (High Town), and Sitio Maygayo
export const POBLACION_DEFAULT_VIEWPORT = {
  lat: 13.4454,
  lng: 121.8419,
  zoom: 14.3
} as const;

// Fallback map focus around Special Zone I (Cawit Crossing to Brgy. Tugos / Sitio Kansurok / Brgy. Duyay corridor, Boac)
export const SPECIAL_ZONE_I_DEFAULT_VIEWPORT = {
  lat: 13.3806,
  lng: 121.8554,
  zoom: 12.9
} as const;

// Fallback map focus around Special Zone II (Boac Bayan / Poblacion ↔ Brgy. Mansiwat corridor)
export const SPECIAL_ZONE_II_DEFAULT_VIEWPORT = {
  lat: 13.4392,
  lng: 121.8433,
  zoom: 14.0
} as const;

const SEED_TIMESTAMP_MS = 1735689600000;

export const DEFAULT_TRICYCLE_FARE_ZONES: TricycleFareZone[] = [
  {
    id: ILAYA_II_ZONE_ID,
    code: "ILAYA-II",
    name: "ILAYA II ZONE",
    subtitle: "Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: ILAYA_II_DISCOUNT_COLUMN_LABEL,
    nightTripNotice: { ...ILAYA_II_NIGHT_TRIP_NOTICE },
    passengerCapacityNotice: ILAYA_II_PASSENGER_CAPACITY_NOTICE,
    isActive: true,
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: SEASIDE_ZONE_ID,
    code: "SEASIDE",
    name: "SEASIDE ZONE",
    subtitle: "Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: SEASIDE_DISCOUNT_COLUMN_LABEL,
    isActive: true,
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: ILAYA_I_ZONE_ID,
    code: "ILAYA-I",
    name: "ILAYA I ZONE",
    subtitle: "Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: ILAYA_I_DISCOUNT_COLUMN_LABEL,
    isActive: true,
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: RIVERSIDE_ZONE_ID,
    code: "RIVERSIDE",
    name: "RIVERSIDE ZONE",
    subtitle: "Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: RIVERSIDE_DISCOUNT_COLUMN_LABEL,
    isActive: true,
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: POBLACION_ZONE_ID,
    code: "POBLACION",
    name: "POBLACION ZONE",
    subtitle: "Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: POBLACION_DISCOUNT_COLUMN_LABEL,
    isActive: true,
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: SPECIAL_ZONE_I_ID,
    code: "SPECIAL-I",
    name: "SPECIAL ZONE I",
    subtitle: "Origin: CAWIT CROSSING · Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: SPECIAL_ZONE_I_DISCOUNT_COLUMN_LABEL,
    origin: { ...SPECIAL_ZONE_I_ORIGIN },
    nightTripNotice: { ...SPECIAL_ZONE_I_NIGHT_TRIP_NOTICE },
    passengerCapacityNotice: SPECIAL_ZONE_I_PASSENGER_CAPACITY_NOTICE,
    isActive: true,
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: SPECIAL_ZONE_II_ID,
    code: "SPECIAL-II",
    name: "SPECIAL ZONE II",
    subtitle: "Directional: BAYAN ↔ MANSIWAT · Official Tricycle Fare Matrix",
    municipality: "Boac",
    province: "Marinduque",
    country: "Philippines",
    discountColumnLabel: SPECIAL_ZONE_II_DISCOUNT_COLUMN_LABEL,
    nightTripNotice: { ...SPECIAL_ZONE_II_NIGHT_TRIP_NOTICE },
    passengerCapacityNotice: SPECIAL_ZONE_II_PASSENGER_CAPACITY_NOTICE,
    isActive: true,
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * Verified barangay center coordinates come strictly from PhilAtlas PSGC data
 * already verified in `src/data/marinduqueSettlements.ts` (Maybo, Malbog, Tumapon, Daig in Boac).
 * Local crossings/sitios without exact verified public coordinates are explicitly marked
 * `locationVerified: false` with `latitude: null, longitude: null` ("LOCATION PENDING VERIFICATION").
 */
export const ILAYA_II_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_ilaya2_crossing",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "CROSSING",
    regularFare: 78.0,
    discountedFare: 62.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_sito_bahay_igat",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "SITO BAHAY IGAT",
    regularFare: 68.0,
    discountedFare: 54.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_uang_milan",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "UANG MILAN",
    regularFare: 58.0,
    discountedFare: 46.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_sito_guang",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "SITO GUANG",
    regularFare: 48.0,
    discountedFare: 38.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_maybo",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "MAYBO",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4192,
    longitude: 121.8545,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Maybo, Boac)",
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_malbog",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "MALBOG",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4258,
    longitude: 121.8556,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Malbog, Boac)",
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_tumapon",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "TUMAPON",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4323,
    longitude: 121.8539,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Tumapon, Boac)",
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_dac",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "DAIG",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.4427,
    longitude: 121.8485,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Daig, Boac)",
    sortOrder: 8,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  // Official MTRB ILAYA II ZONE continuation sheet (signed by MTRB Chairman Carlo Felizardo DC. Jacinto)
  // Verified PhilAtlas PSGC coordinates for Boac barangays (Poctoy here is Brgy. Poctoy, Boac — distinct from Torrijos)
  {
    id: "tf_ilaya2_poctoy",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "POCTOY",
    regularFare: 37.0,
    discountedFare: 29.6,
    latitude: 13.4326,
    longitude: 121.8593,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Poctoy, Boac)",
    sortOrder: 9,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_bamban",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "BAMBAN",
    regularFare: 41.0,
    discountedFare: 32.8,
    latitude: 13.4325,
    longitude: 121.8692,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Bamban, Boac)",
    sortOrder: 10,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_catubugan",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "CATUBUGAN",
    regularFare: 43.0,
    discountedFare: 34.4,
    latitude: 13.4236,
    longitude: 121.8769,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Catubugan, Boac)",
    sortOrder: 11,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_balagasan",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "BALAGASAN",
    regularFare: 47.0,
    discountedFare: 37.6,
    latitude: 13.4213,
    longitude: 121.8848,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Balagasan, Boac)",
    sortOrder: 12,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya2_mainit",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "MAINIT",
    regularFare: 53.0,
    discountedFare: 42.4,
    latitude: 13.4148,
    longitude: 121.8966,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Mainit, Boac)",
    sortOrder: 13,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

export const ILAYA_II_PAGE2_SEED_RECORDS: TricycleFareRecord[] = ILAYA_II_SEED_RECORDS.slice(8);

/**
 * Official Phase 2 SEASIDE ZONE Fare Matrix (16 destinations in Boac, Marinduque).
 * All 16 destinations carry verified PSGC / OpenStreetMap coordinates (`locationVerified: true`)
 * so every stop in SEASIDE ZONE appears accurately on the interactive map without pending placeholders.
 */
export const SEASIDE_ZONE_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_seaside_santol",
    zoneId: SEASIDE_ZONE_ID,
    destination: "SANTOL",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.4459,
    longitude: 121.83,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Santol, Boac)",
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_santol_brgy_road",
    zoneId: SEASIDE_ZONE_ID,
    destination: "SANTOL (BRGY. ROAD)",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.448322,
    longitude: 121.82849,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Santol Interior Brgy. Road (Way 912650141, Boac)",
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_capitol",
    zoneId: SEASIDE_ZONE_ID,
    destination: "CAPITOL",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.441984,
    longitude: 121.827713,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Marinduque Provincial Capitol (Way 813008047, Boac)",
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_capitol_gov_center",
    zoneId: SEASIDE_ZONE_ID,
    destination: "CAPITOL GOV. CENTER (CSC, COA, LTO, DOST, etc.)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.440402,
    longitude: 121.828392,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Capitol Gov. Center Compound (CSC, DOST, LTO, Boac)",
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_bangbangalon_labas_loob",
    zoneId: SEASIDE_ZONE_ID,
    destination: "BANGBANGALON LABAS/LOOB",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.4423,
    longitude: 121.8258,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "Verified PSGC · PhilAtlas & OSM Bangbangalon Labas/Loob Junction (Way 339289778, Boac)",
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_laylay_sto_nino",
    zoneId: SEASIDE_ZONE_ID,
    destination: "LAYLAY (STO. NIÑO)",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: 13.436421,
    longitude: 121.824086,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Laylay Sto. Niño Interior Chapel (Node 9546621532, Boac)",
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_laylay_church",
    zoneId: SEASIDE_ZONE_ID,
    destination: "LAYLAY (CHURCH)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.438745,
    longitude: 121.818017,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Laylay Chapel (Way 1040769304, Boac)",
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_capala_dapdap_tree",
    zoneId: SEASIDE_ZONE_ID,
    destination: "CAPALA (DAPDAP TREE)",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.433775,
    longitude: 121.819348,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Sitio Capala, Boac (Node 2528989262)",
    sortOrder: 8,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_ihatub_hulo",
    zoneId: SEASIDE_ZONE_ID,
    destination: "IHATUB (HULO)",
    regularFare: 67.0,
    discountedFare: 53.6,
    latitude: 13.428887,
    longitude: 121.832856,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Ihatub Hulo Upland Road (Way 339290294, Boac)",
    sortOrder: 9,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_ihatub_marelco",
    zoneId: SEASIDE_ZONE_ID,
    destination: "IHATUB (MARELCO)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.42296,
    longitude: 121.822252,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · MARELCO Main Office, Ihatub (Node 5431384930, Boac)",
    sortOrder: 10,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_balaring_caganhao_custodio",
    zoneId: SEASIDE_ZONE_ID,
    destination: "BALARING/CAGANHAO (CUSTODIO RES.)",
    regularFare: 31.0,
    discountedFare: 24.8,
    latitude: 13.410986,
    longitude: 121.823696,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Balaring–Caganhao Highway Corridor (Way 867897663 Junction, Boac)",
    sortOrder: 11,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_amoingon",
    zoneId: SEASIDE_ZONE_ID,
    destination: "AMOINGON",
    regularFare: 33.0,
    discountedFare: 26.4,
    latitude: 13.3983,
    longitude: 121.8266,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Amoingon, Boac)",
    sortOrder: 12,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_amoingon_highway_ilaya",
    zoneId: SEASIDE_ZONE_ID,
    destination: "AMOINGON (HIGHWAY – ILAYA)",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.400996,
    longitude: 121.828966,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Amoingon Highway–Ilaya Road (Way 914913020, Boac)",
    sortOrder: 13,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_bunganay",
    zoneId: SEASIDE_ZONE_ID,
    destination: "BUNGANAY",
    regularFare: 35.0,
    discountedFare: 28.0,
    latitude: 13.3909,
    longitude: 121.827,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Bunganay, Boac)",
    sortOrder: 14,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_bunganay_ilaya",
    zoneId: SEASIDE_ZONE_ID,
    destination: "BUNGANAY ILAYA",
    regularFare: 61.0,
    discountedFare: 48.8,
    latitude: 13.388958,
    longitude: 121.834558,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Bunganay Ilaya Interior Road (Way 914911847, Boac)",
    sortOrder: 15,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_seaside_cawit",
    zoneId: SEASIDE_ZONE_ID,
    destination: "CAWIT",
    regularFare: 37.0,
    discountedFare: 29.6,
    latitude: 13.382,
    longitude: 121.825,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Cawit, Boac)",
    sortOrder: 16,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * Official Phase 3 ILAYA I ZONE Fare Matrix (19 destinations in Boac, Marinduque).
 * All 19 destinations carry verified PhilAtlas PSGC or OpenStreetMap road/junction coordinates
 * (`locationVerified: true`) so every stop in ILAYA I ZONE appears accurately on the interactive map
 * with zero pending-verification placeholders.
 */
export const ILAYA_I_ZONE_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_ilaya1_daypay_brgy_hall",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "DAYPAY BRGY. HALL",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.4521,
    longitude: 121.854,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "Verified PSGC · PhilAtlas & OSM Dr. Damian Reyes Rd (Brgy. Daypay, Boac)",
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_agot_proper",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "AGOT (PROPER)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.4503,
    longitude: 121.86,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Agot, Boac)",
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_apitong_dulo",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "APITONG (DULO)",
    regularFare: 31.0,
    discountedFare: 24.8,
    latitude: 13.458062,
    longitude: 121.85885,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Apitong Northern Road Corridor (Way 733780168, Boac)",
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_sawi_crossing",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "SAWI (CROSSING)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.445168,
    longitude: 121.855394,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Sawi Crossing / Dr. Damian Reyes Rd Junction (Node 6872436104, Boac)",
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_sawi_taberna",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "SAWI (TABERNA)",
    regularFare: 31.0,
    discountedFare: 24.8,
    latitude: 13.443479,
    longitude: 121.856922,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Brgy. Sawi Interior Corridor (Node 7634732223 / Way 733781373, Boac)",
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_boton_tony_macapugay",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "BOTON (TONY MACAPUGAY)",
    regularFare: 31.0,
    discountedFare: 24.8,
    latitude: 13.4424,
    longitude: 121.8674,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas & OSM Tertiary Rd (Brgy. Boton, Boac)",
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_balimbing_tagwak_crossing",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "BALIMBING (TAGWAK CROSSING)",
    regularFare: 33.0,
    discountedFare: 26.4,
    latitude: 13.439577,
    longitude: 121.873004,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Balimbing–Tagwak Crossing (Node 12376286437, Boac)",
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_tagwak_pawa_boundary",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "TAGWAK-PAWA-BOUNDARY",
    regularFare: 35.0,
    discountedFare: 28.0,
    latitude: 13.448377,
    longitude: 121.8749,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Tagwak–Pawa Boundary Road Head (Way 817482821, Boac)",
    sortOrder: 8,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_balimbing_rotonda",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "BALIMBING ROTONDA",
    regularFare: 35.0,
    discountedFare: 28.0,
    latitude: 13.433669,
    longitude: 121.881055,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Balimbing Rotonda / Center Junction (Node 7591768875, Boac)",
    sortOrder: 9,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_pawa",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "PAWA",
    regularFare: 37.0,
    discountedFare: 29.6,
    latitude: 13.4519,
    longitude: 121.8786,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Pawa, Boac)",
    sortOrder: 10,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_agumaymayan_waiting_shed",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "AGUMAYMAYAN (WAITING SHED)",
    regularFare: 37.0,
    discountedFare: 29.6,
    latitude: 13.431083,
    longitude: 121.886136,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Agumaymayan Junction / Waiting Shed Turnoff (Node 7632175871, Boac)",
    sortOrder: 11,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_agumaymayan_proper",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "AGUMAYMAYAN (PROPER)",
    regularFare: 53.0,
    discountedFare: 42.4,
    latitude: 13.4403,
    longitude: 121.8881,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Agumaymayan, Boac)",
    sortOrder: 12,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_bantay",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "BANTAY",
    regularFare: 43.0,
    discountedFare: 34.4,
    latitude: 13.4256,
    longitude: 121.9002,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Bantay, Boac)",
    sortOrder: 13,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_bantay_sitio_ingas_taas",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "BANTAY (SITIO INGAS TAAS)",
    regularFare: 53.0,
    discountedFare: 42.4,
    latitude: 13.431887,
    longitude: 121.904007,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Bantay–Puyog Ridge Road / Sitio Ingas Taas Sector (Way 817061982, Boac)",
    sortOrder: 14,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_puyog",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "PUYOG",
    regularFare: 43.0,
    discountedFare: 34.4,
    latitude: 13.4439,
    longitude: 121.906,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Puyog, Boac)",
    sortOrder: 15,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_puyog_sitio_ingas_baba",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "PUYOG (SITIO INGAS BABA)",
    regularFare: 63.0,
    discountedFare: 50.4,
    latitude: 13.438651,
    longitude: 121.910486,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Puyog Interior Upland Road / Sitio Ingas Baba Sector (Way 817061982, Boac)",
    sortOrder: 16,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_panugduan",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "PANUGDUAN",
    regularFare: 53.0,
    discountedFare: 42.4,
    latitude: 13.429779,
    longitude: 121.901666,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Interior Brgy. Bantay / Panugduan Upland Corridor (Way 817061982, Boac)",
    sortOrder: 17,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_ogbac",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "OGBAC",
    regularFare: 53.0,
    discountedFare: 42.4,
    latitude: 13.4164,
    longitude: 121.9033,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Ogbac, Boac)",
    sortOrder: 18,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_ilaya1_patak_patak",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "PATAK-PATAK",
    regularFare: 63.0,
    discountedFare: 50.4,
    latitude: 13.409935,
    longitude: 121.902891,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Ogbac Southern Upland Road Terminus (Way 816814469, Boac)",
    sortOrder: 19,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * Official Phase 4 RIVERSIDE ZONE Fare Matrix (23 destinations in Boac, Marinduque).
 * All 23 destinations carry verified PhilAtlas PSGC or OpenStreetMap road/junction/landmark
 * coordinates (`locationVerified: true`) so every stop in RIVERSIDE ZONE appears accurately
 * on the interactive map with zero pending-verification placeholders.
 */
export const RIVERSIDE_ZONE_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_riverside_bantad_leanos_house",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BANTAD (LEANOS HOUSE)",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.452187,
    longitude: 121.845743,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Bantad Southern Entry / Circumferential Rd (Way 767785911 / Way 338726733, Boac)",
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_bantad_trivio_crossing",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BANTAD (TRIVIO CROSSING)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.456603,
    longitude: 121.847829,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Bantad Crossing / Circumferential–Boac Diversion Rd (Node 8478451133, Boac)",
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_bantad_dar",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BANTAD (DAR)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.458348,
    longitude: 121.845447,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · DAR / Marinduque Provincial Jail Compound, Bantad (Node 5159981923, Boac)",
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_bantauyan_st_claire",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BANTAUYAN (ST. CLAIRE)",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.467014,
    longitude: 121.851584,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · St. Clare Monastery, Bantauyan (Node 2086648836 / Way 198539025, Boac)",
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_tanza_msc_buliasnin_boundary",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "TANZA (MSC BULIASNIN BOUNDARY)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.457035,
    longitude: 121.839791,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Tanza–Buliasnin Boundary / Boac Diversion Rd (Node 8730602367, Boac)",
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_maligaya",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "MALIGAYA",
    regularFare: 35.0,
    discountedFare: 28.0,
    latitude: 13.4766,
    longitude: 121.8406,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Maligaya, Boac)",
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_tabi_labas_loob",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "TABI (LABAS/LOOB)",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.4551,
    longitude: 121.837,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Tabi, Boac)",
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_poras_church",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "PORAS (CHURCH)",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.458106,
    longitude: 121.831866,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Sacred Heart Parish Church, Brgy. Poras (Node 5431397423, Boac)",
    sortOrder: 8,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_poras_pili_boundary",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "PORAS (PILI BOUNDARY)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.461198,
    longitude: 121.829748,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Poras Western Road toward Pili/Balogo Boundary (Way 338609994, Boac)",
    sortOrder: 9,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_lupac_bridge",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "LUPAC (BRIDGE)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.457266,
    longitude: 121.826076,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "OpenStreetMap · Lupac Bridge (Way 1506161826, Boac)",
    sortOrder: 10,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_lupac_bayana_chapel_centro",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "LUPAC (BAYANA/CHAPEL/CENTRO)",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.4562,
    longitude: 121.825,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "Verified PSGC · PhilAtlas & OSM Centro Junction (Node 3457110494, Brgy. Lupac, Boac)",
    sortOrder: 11,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_tabigue_labas",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "TABIGUE LABAS",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.4531,
    longitude: 121.8225,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Tabigue, Boac)",
    sortOrder: 12,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_tabigue_dulo",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "TABIGUE (DULO)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.451206,
    longitude: 121.813525,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Tabigue Coastal Road Terminus (Way 1036428634, Boac)",
    sortOrder: 13,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_lupac_aplaya",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "LUPAC (APLAYA)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.456893,
    longitude: 121.81504,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Lupac Aplaya Coastal Terminus (Node 8730602481 / Way 913168458, Boac)",
    sortOrder: 14,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_lupac_mamulo",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "LUPAC (MAMULO)",
    regularFare: 31.0,
    discountedFare: 24.8,
    latitude: 13.463212,
    longitude: 121.817573,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Northern Lupac Mamulo Coastal Road (Way 338613933, Boac)",
    sortOrder: 15,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_balogo_olivar",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BALOGO (OLIVAR)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.464552,
    longitude: 121.82827,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap & PSGC · Balogo Center Junction (Node 3457152916, Boac)",
    sortOrder: 16,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_balogo_aplaya",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BALOGO (APLAYA)",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.467441,
    longitude: 121.82504,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Balogo Western Aplaya Junction (Node 3457152911 / Way 338608919, Boac)",
    sortOrder: 17,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_pili",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "PILI",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.4643,
    longitude: 121.8224,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: "Verified PSGC · PhilAtlas (Brgy. Pili, Boac)",
    sortOrder: 18,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_balogo_brgy_road_aplaya",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BALOGO BRGY. ROAD (APLAYA)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.470481,
    longitude: 121.825239,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Balogo Northern Barangay Coastal Road Terminus (Way 915753250, Boac)",
    sortOrder: 19,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_buliasnin_chapel",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BULIASNIN CHAPEL",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.459939,
    longitude: 121.83747,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Buliasnin Centro / Chapel & School Junction (Node 7593796703, Boac)",
    sortOrder: 20,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_buliasnin_gunzing_leal",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BULIASNIN (GUNZING LEAL)",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.462457,
    longitude: 121.835711,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Buliasnin Central Bypass Corridor (Way 936396430, Boac)",
    sortOrder: 21,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_buliasnin_mabolo",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BULIASNIN – MABOLO",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: 13.468108,
    longitude: 121.832715,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Northern Buliasnin / Boac–Mogpog Bypass Junction (Node 3459067576, Boac)",
    sortOrder: 22,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_riverside_buliasnin_aplaya",
    zoneId: RIVERSIDE_ZONE_ID,
    destination: "BULIASNIN APLAYA",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.473121,
    longitude: 121.828696,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · Buliasnin Aplaya Coastal Road Terminus (Way 817499899, Boac)",
    sortOrder: 23,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * Phase 5: POBLACION ZONE (Boac, Marinduque) — 4 official fare entries.
 * The first entry stays one grouped official fare record covering Mercado, Murallon,
 * Isok I, Isok II, and Tampus, with all 5 verified sublocations individually mapped & searchable.
 * Coordinates come from PhilAtlas PSGC barangay centers and verified DPWH/Wikimapia Sitio Maygayo data.
 */
export const POBLACION_ZONE_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_pob_poblacion_group",
    zoneId: POBLACION_ZONE_ID,
    destination: "Poblacion (Mercado, Murallon, Isok I & Isok II, Tampus)",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.447,
    longitude: 121.8373,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "PhilAtlas PSGC · Poblacion Grouped Zone (Mercado, Murallon, Isok I, Isok II, Tampus — Boac)",
    aliases: [
      "Mercado",
      "Murallon",
      "Isok I",
      "Isok II",
      "Tampus",
      "Isok 1",
      "Isok 2",
      "Isok"
    ],
    sublocations: [
      {
        id: "tf_pob_sub_mercado",
        name: "Mercado",
        latitude: 13.447,
        longitude: 121.8373,
        coordinateSource: "PhilAtlas PSGC · Brgy. Mercado (Pob.), Boac, Marinduque"
      },
      {
        id: "tf_pob_sub_murallon",
        name: "Murallon",
        latitude: 13.4491,
        longitude: 121.8378,
        coordinateSource: "PhilAtlas PSGC · Brgy. Murallon (Pob.), Boac, Marinduque"
      },
      {
        id: "tf_pob_sub_isok_1",
        name: "Isok I",
        latitude: 13.4454,
        longitude: 121.8423,
        coordinateSource: "PhilAtlas PSGC · Brgy. Isok I (Pob.), Boac, Marinduque"
      },
      {
        id: "tf_pob_sub_isok_2",
        name: "Isok II",
        latitude: 13.4417,
        longitude: 121.8388,
        coordinateSource:
          "PhilAtlas PSGC · Brgy. Isok II Poblacion (Kalamias), Boac, Marinduque"
      },
      {
        id: "tf_pob_sub_tampus",
        name: "Tampus",
        latitude: 13.4474,
        longitude: 121.8478,
        coordinateSource: "PhilAtlas PSGC · Brgy. Tampus (Pob.), Boac, Marinduque"
      }
    ],
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_pob_poblacion_high_town",
    zoneId: POBLACION_ZONE_ID,
    destination: "Poblacion – High Town",
    regularFare: 37.0,
    discountedFare: 29.6,
    latitude: 13.4486,
    longitude: 121.8426,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "PhilAtlas PSGC · Brgy. Mataas na Bayan (High Town), Boac, Marinduque",
    aliases: ["High Town", "Mataas na Bayan", "Poblacion - High Town"],
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_pob_high_town_poblacion",
    zoneId: POBLACION_ZONE_ID,
    destination: "High Town - Poblacion",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: 13.4472,
    longitude: 121.8402,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "PhilAtlas PSGC · Brgy. Malusak (Pob. Town Center Return), Boac, Marinduque",
    aliases: ["High Town", "Malusak", "Boac Town Center", "Poblacion Return"],
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_pob_maygayo",
    zoneId: POBLACION_ZONE_ID,
    destination: "Maygayo",
    regularFare: 25.0,
    discountedFare: 20.0,
    latitude: 13.438606,
    longitude: 121.847648,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "DPWH / Wikimapia · Sitio Maygayo (Daig-Maygayo Barangay Hall, Boac, Marinduque)",
    aliases: ["Sitio Maygayo", "Daig-Maygayo"],
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * PHASE 6 — SPECIAL ZONE I (Origin-Based from CAWIT CROSSING, Boac, Marinduque)
 * Exact 9 official destination records. All coordinates resolved via PhilAtlas PSGC
 * (`src/data/marinduqueSettlements.ts`) and OpenStreetMap Cawit–Tugos–Duyay road geometry.
 * Zero pending verifications.
 */
export const SPECIAL_ZONE_I_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_spec1_cawit_ilaya",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Cawit Ilaya",
    regularFare: 19.0,
    discountedFare: 15.2,
    latitude: 13.379955,
    longitude: 121.83379,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/7168626221 (Cawit–Tugos Rd & Cawit Ilaya junction, Brgy. Cawit, Boac)",
    aliases: ["Cawit Ilaya", "Ilaya"],
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_purok_7",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Purok 7",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.378712,
    longitude: 121.836271,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/7168626246 (way/767784844 Cawit Purok 7 interior branch, Brgy. Cawit, Boac)",
    aliases: ["Purok 7", "Cawit Purok 7"],
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_cawit_sitio_mangyan",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Cawit Sitio Mangyan",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: 13.382354,
    longitude: 121.843202,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/7168626245 (way/767784843 upper Cawit Sitio Mangyan sector, Boac)",
    aliases: ["Cawit Sitio Mangyan", "Sitio Mangyan", "Mangyan"],
    sortOrder: 3,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_brgy_tugos",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Brgy. Tugos",
    regularFare: 49.0,
    discountedFare: 39.2,
    latitude: 13.3817,
    longitude: 121.8601,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "PhilAtlas PSGC & OpenStreetMap · node/7628633624 (Brgy. Tugos proper, Boac, Marinduque)",
    aliases: ["Brgy. Tugos", "Barangay Tugos", "Tugos"],
    sortOrder: 4,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_sitio_kansurok",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Sitio Kansurok",
    regularFare: 99.0,
    discountedFare: 79.2,
    latitude: 13.387837,
    longitude: 121.882507,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/8505864649 (way/867897661 Brgy. Tugos NE upland Sitio Kansurok, Boac)",
    aliases: ["Sitio Kansurok", "Kansurok", "Cansurok"],
    sortOrder: 5,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_bundok_duyay",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Bundok Duyay",
    regularFare: 59.0,
    discountedFare: 47.2,
    latitude: 13.375852,
    longitude: 121.868607,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/7628633745 (way/917803716 Tugos–Duyay ridge road, Bundok Duyay, Boac)",
    aliases: ["Bundok Duyay", "Duyay Ridge"],
    sortOrder: 6,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_duyay_brgy_hall",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Duyay Brgy. Hall",
    regularFare: 59.0,
    discountedFare: 47.2,
    latitude: 13.3733,
    longitude: 121.8745,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "PhilAtlas PSGC & OpenStreetMap · way/816790928 (Brgy. Duyay Barangay Hall, Boac, Marinduque)",
    aliases: ["Duyay Brgy. Hall", "Duyay Barangay Hall", "Duyay"],
    sortOrder: 7,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_sitio_alulod",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Sitio Alulod",
    regularFare: 69.0,
    discountedFare: 55.2,
    latitude: 13.373608,
    longitude: 121.879771,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/7628633702 (way/816790928 mid-upper Duyay interior road, Sitio Alulod, Boac)",
    aliases: ["Sitio Alulod", "Alulod"],
    sortOrder: 8,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec1_sitio_banhigan",
    zoneId: SPECIAL_ZONE_I_ID,
    destination: "Cawit Crossing to Sitio Banhigan",
    regularFare: 99.0,
    discountedFare: 79.2,
    latitude: 13.373368,
    longitude: 121.884352,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource:
      "OpenStreetMap · node/7628633684 (way/816790928 eastern Duyay upland terminus / Ginaras Falls corridor, Boac)",
    aliases: ["Sitio Banhigan", "Banhigan", "Ginaras Falls"],
    sortOrder: 9,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

/**
 * PHASE 7 — SPECIAL ZONE II (Directional: BAYAN ↔ MANSIWAT, Boac, Marinduque)
 * Exact 2 official directional fare records with asymmetric outbound & return fares.
 * Coordinates verified via PhilAtlas PSGC (`src/data/marinduqueSettlements.ts`) & OpenStreetMap.
 * Zero pending verifications.
 */
export const SPECIAL_ZONE_II_SEED_RECORDS: TricycleFareRecord[] = [
  {
    id: "tf_spec2_bayan_mansiwat",
    zoneId: SPECIAL_ZONE_II_ID,
    destination: "BAYAN - MANSIWAT",
    regularFare: 33.0,
    discountedFare: 26.4,
    latitude: SPECIAL_ZONE_II_MANSIWAT_COORD.latitude,
    longitude: SPECIAL_ZONE_II_MANSIWAT_COORD.longitude,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: SPECIAL_ZONE_II_MANSIWAT_COORD.coordinateSource,
    aliases: [
      "Mansiwat",
      "Brgy. Mansiwat",
      "Mansiwa",
      "Bayan",
      "Bayan to Mansiwat",
      "Boac Town Proper to Mansiwat",
      "Special Zone II",
      "Special Zone 2"
    ],
    sortOrder: 1,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  },
  {
    id: "tf_spec2_mansiwat_bayan",
    zoneId: SPECIAL_ZONE_II_ID,
    destination: "MANSIWAT - BAYAN",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: SPECIAL_ZONE_II_BAYAN_COORD.latitude,
    longitude: SPECIAL_ZONE_II_BAYAN_COORD.longitude,
    locationVerified: true,
    mapVisibility: true,
    coordinateSource: SPECIAL_ZONE_II_BAYAN_COORD.coordinateSource,
    aliases: [
      "Bayan",
      "Boac Bayan",
      "Boac Town Proper",
      "San Miguel",
      "Mansiwat",
      "Mansiwa",
      "Mansiwat to Bayan",
      "Mansiwat Return",
      "Special Zone II",
      "Special Zone 2"
    ],
    sortOrder: 2,
    createdAtMs: SEED_TIMESTAMP_MS,
    updatedAtMs: SEED_TIMESTAMP_MS
  }
];

export const ALL_DEFAULT_SEED_RECORDS: TricycleFareRecord[] = [
  ...ILAYA_II_SEED_RECORDS,
  ...SEASIDE_ZONE_SEED_RECORDS,
  ...ILAYA_I_ZONE_SEED_RECORDS,
  ...RIVERSIDE_ZONE_SEED_RECORDS,
  ...POBLACION_ZONE_SEED_RECORDS,
  ...SPECIAL_ZONE_I_SEED_RECORDS,
  ...SPECIAL_ZONE_II_SEED_RECORDS
];

// Real simplified OpenStreetMap highway segments for the Cawit–Tugos–Duyay corridor ([lat, lng])
const SEG_CROSSING_TO_ILAYA: [number, number][] = [
  [13.37877, 121.82625],
  [13.3794, 121.82901],
  [13.37885, 121.82952],
  [13.37876, 121.82963],
  [13.37905, 121.83106],
  [13.37909, 121.83173],
  [13.37955, 121.83275],
  [13.37995, 121.83379]
];
const SEG_ILAYA_TO_PUROK7: [number, number][] = [
  [13.37995, 121.83379],
  [13.38008, 121.83429],
  [13.38034, 121.83453],
  [13.37977, 121.83491],
  [13.37932, 121.83513],
  [13.37871, 121.83627]
];
const SEG_ILAYA_TO_MANGYAN: [number, number][] = [
  [13.37995, 121.83379],
  [13.38152, 121.83544],
  [13.38216, 121.83662],
  [13.38258, 121.83728],
  [13.38222, 121.83836],
  [13.38211, 121.83914],
  [13.38238, 121.84061],
  [13.38266, 121.84195],
  [13.3827, 121.84235],
  [13.38235, 121.8432]
];
const SEG_MANGYAN_TO_TUGOS: [number, number][] = [
  [13.38235, 121.8432],
  [13.38106, 121.84505],
  [13.38011, 121.84608],
  [13.37981, 121.84732],
  [13.37984, 121.84799],
  [13.37933, 121.8487],
  [13.37956, 121.84964],
  [13.3801, 121.84996],
  [13.38101, 121.85121],
  [13.38172, 121.85301],
  [13.38111, 121.85433],
  [13.38216, 121.85405],
  [13.38345, 121.85495],
  [13.38196, 121.859]
];
const SEG_TUGOS_TO_KANSUROK_JCT: [number, number][] = [
  [13.38194, 121.85938],
  [13.38178, 121.86001],
  [13.38148, 121.86111],
  [13.38165, 121.86161],
  [13.38082, 121.86303],
  [13.38102, 121.86383],
  [13.3807, 121.86539],
  [13.37984, 121.86544]
];
const SEG_KANSUROK_A: [number, number][] = [
  [13.37984, 121.86544],
  [13.38114, 121.86662],
  [13.38203, 121.86728],
  [13.3819, 121.86846],
  [13.38078, 121.86948],
  [13.38108, 121.87094],
  [13.38156, 121.87141],
  [13.38273, 121.87275],
  [13.38222, 121.87324],
  [13.3824, 121.87366],
  [13.38322, 121.87527],
  [13.38383, 121.87749]
];
const SEG_KANSUROK_B: [number, number][] = [
  [13.38383, 121.87749],
  [13.38478, 121.87794],
  [13.38557, 121.87844],
  [13.38585, 121.87908],
  [13.38577, 121.87956],
  [13.38608, 121.87992],
  [13.38657, 121.88053],
  [13.38784, 121.88251]
];
const SEG_KANSUROK_JCT_TO_BUNDOK: [number, number][] = [
  [13.37984, 121.86544],
  [13.37926, 121.86567],
  [13.37817, 121.86649],
  [13.37707, 121.86747],
  [13.37619, 121.86842],
  [13.37585, 121.86861]
];
const SEG_BUNDOK_TO_DUYAY_JCT: [number, number][] = [
  [13.37585, 121.86861],
  [13.37571, 121.86845],
  [13.37547, 121.86812],
  [13.37501, 121.86795],
  [13.37434, 121.86803],
  [13.37357, 121.86849]
];
const SEG_DUYAY_JCT_TO_HALL: [number, number][] = [
  [13.37357, 121.86849],
  [13.37317, 121.86954],
  [13.3729, 121.8704],
  [13.37284, 121.87093],
  [13.37286, 121.87223],
  [13.37286, 121.87278],
  [13.37318, 121.87398],
  [13.3735, 121.8747]
];
const SEG_HALL_TO_ALULOD: [number, number][] = [
  [13.3735, 121.8747],
  [13.3736, 121.87514],
  [13.37345, 121.87561],
  [13.3737, 121.87641],
  [13.3741, 121.87718],
  [13.37397, 121.87827],
  [13.37372, 121.87893],
  [13.37361, 121.87977]
];
const SEG_ALULOD_TO_BANHIGAN: [number, number][] = [
  [13.37361, 121.87977],
  [13.37348, 121.88004],
  [13.37307, 121.88039],
  [13.373, 121.8813],
  [13.37284, 121.88236],
  [13.37289, 121.88338],
  [13.37308, 121.88392],
  [13.37337, 121.88435]
];

function concatRouteSegments(...segments: [number, number][][]): [number, number][] {
  const out: [number, number][] = [];
  for (const seg of segments) {
    for (const pt of seg) {
      const prev = out[out.length - 1];
      if (
        !prev ||
        Math.abs(prev[0] - pt[0]) > 0.00001 ||
        Math.abs(prev[1] - pt[1]) > 0.00001
      ) {
        out.push([pt[0], pt[1]]);
      }
    }
  }
  return out;
}

const SPECIAL_ZONE_I_ROUTE_SEGMENTS: Record<string, [number, number][]> = {
  tf_spec1_cawit_ilaya: concatRouteSegments(SEG_CROSSING_TO_ILAYA),
  tf_spec1_purok_7: concatRouteSegments(SEG_CROSSING_TO_ILAYA, SEG_ILAYA_TO_PUROK7),
  tf_spec1_cawit_sitio_mangyan: concatRouteSegments(SEG_CROSSING_TO_ILAYA, SEG_ILAYA_TO_MANGYAN),
  tf_spec1_brgy_tugos: concatRouteSegments(
    SEG_CROSSING_TO_ILAYA,
    SEG_ILAYA_TO_MANGYAN,
    SEG_MANGYAN_TO_TUGOS,
    [
      [13.38194, 121.85938],
      [13.3817, 121.8601]
    ]
  ),
  tf_spec1_sitio_kansurok: concatRouteSegments(
    SEG_CROSSING_TO_ILAYA,
    SEG_ILAYA_TO_MANGYAN,
    SEG_MANGYAN_TO_TUGOS,
    SEG_TUGOS_TO_KANSUROK_JCT,
    SEG_KANSUROK_A,
    SEG_KANSUROK_B
  ),
  tf_spec1_bundok_duyay: concatRouteSegments(
    SEG_CROSSING_TO_ILAYA,
    SEG_ILAYA_TO_MANGYAN,
    SEG_MANGYAN_TO_TUGOS,
    SEG_TUGOS_TO_KANSUROK_JCT,
    SEG_KANSUROK_JCT_TO_BUNDOK
  ),
  tf_spec1_duyay_brgy_hall: concatRouteSegments(
    SEG_CROSSING_TO_ILAYA,
    SEG_ILAYA_TO_MANGYAN,
    SEG_MANGYAN_TO_TUGOS,
    SEG_TUGOS_TO_KANSUROK_JCT,
    SEG_KANSUROK_JCT_TO_BUNDOK,
    SEG_BUNDOK_TO_DUYAY_JCT,
    SEG_DUYAY_JCT_TO_HALL,
    [[13.3733, 121.8745]]
  ),
  tf_spec1_sitio_alulod: concatRouteSegments(
    SEG_CROSSING_TO_ILAYA,
    SEG_ILAYA_TO_MANGYAN,
    SEG_MANGYAN_TO_TUGOS,
    SEG_TUGOS_TO_KANSUROK_JCT,
    SEG_KANSUROK_JCT_TO_BUNDOK,
    SEG_BUNDOK_TO_DUYAY_JCT,
    SEG_DUYAY_JCT_TO_HALL,
    SEG_HALL_TO_ALULOD
  ),
  tf_spec1_sitio_banhigan: concatRouteSegments(
    SEG_CROSSING_TO_ILAYA,
    SEG_ILAYA_TO_MANGYAN,
    SEG_MANGYAN_TO_TUGOS,
    SEG_TUGOS_TO_KANSUROK_JCT,
    SEG_KANSUROK_JCT_TO_BUNDOK,
    SEG_BUNDOK_TO_DUYAY_JCT,
    SEG_DUYAY_JCT_TO_HALL,
    SEG_HALL_TO_ALULOD,
    SEG_ALULOD_TO_BANHIGAN
  )
};

/**
 * Strips the leading `"<Origin> to "` prefix for compact map pins & popup headings
 * while leaving the full official destination name intact in tables and records.
 */
export function stripOriginPrefix(destination: string, originName?: string | null): string {
  const raw = (destination || "").trim();
  const origin = (originName || "").trim();
  if (!raw || !origin) return raw;
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = raw.replace(new RegExp(`^${escaped}\\s+to\\s+`, "i"), "").trim();
  return stripped || raw;
}

// Real simplified OpenStreetMap highway route (2.95 km) from Boac Bayan (San Miguel Pob.) to Brgy. Mansiwat ([lat, lng])
const SEG_BAYAN_TO_MANSIWAT: [number, number][] = [
  [13.4488, 121.84],
  [13.44847, 121.83996],
  [13.44848, 121.83938],
  [13.44728, 121.83926],
  [13.44728, 121.83898],
  [13.44687, 121.83896],
  [13.44694, 121.83823],
  [13.44527, 121.83717],
  [13.4432, 121.83714],
  [13.44241, 121.83761],
  [13.44253, 121.83833],
  [13.44173, 121.83878],
  [13.43989, 121.83871],
  [13.43941, 121.83907],
  [13.43883, 121.83993],
  [13.43863, 121.84096],
  [13.43784, 121.84131],
  [13.43609, 121.84289],
  [13.43544, 121.84288],
  [13.43506, 121.84378],
  [13.43452, 121.84364],
  [13.43367, 121.84551],
  [13.43213, 121.84583],
  [13.43093, 121.84564],
  [13.4296, 121.8466]
];

export interface DirectionalRouteInfo {
  fromLabel: string;
  toLabel: string;
  fromCoord: [number, number];
  toCoord: [number, number];
  path: [number, number][];
  isReturn: boolean;
  directionTag: string;
  reverseRecord: TricycleFareRecord | null;
}

/**
 * Returns subtle ambient OSM corridor branch polylines for zones with mapped road geometry.
 */
export function getZoneCorridorSegments(zoneId: string): [number, number][][] {
  if (zoneId === SPECIAL_ZONE_I_ID) {
    return [
      SPECIAL_ZONE_I_ROUTE_SEGMENTS.tf_spec1_sitio_kansurok,
      concatRouteSegments(
        SEG_KANSUROK_JCT_TO_BUNDOK,
        SEG_BUNDOK_TO_DUYAY_JCT,
        SEG_DUYAY_JCT_TO_HALL,
        SEG_HALL_TO_ALULOD,
        SEG_ALULOD_TO_BANHIGAN
      ),
      SEG_ILAYA_TO_PUROK7
    ];
  }
  if (zoneId === SPECIAL_ZONE_II_ID) {
    return [SEG_BAYAN_TO_MANSIWAT];
  }
  return [];
}

/**
 * Resolves directional route metadata & real OSM road polyline for bidirectional zones
 * (such as Special Zone II: BAYAN - MANSIWAT vs MANSIWAT - BAYAN). Dynamically adapts
 * endpoints whenever an authorized monitor edits either record's verified coordinates.
 */
export function getDirectionalRouteInfo(
  zoneId: string,
  record: Pick<TricycleFareRecord, "id" | "destination" | "latitude" | "longitude">,
  zoneRecords: TricycleFareRecord[]
): DirectionalRouteInfo | null {
  if (zoneId !== SPECIAL_ZONE_II_ID) return null;
  if (
    typeof record.latitude !== "number" ||
    !Number.isFinite(record.latitude) ||
    typeof record.longitude !== "number" ||
    !Number.isFinite(record.longitude)
  ) {
    return null;
  }

  const normalized = (record.destination || "").trim().toUpperCase();
  const isOutbound =
    record.id === "tf_spec2_bayan_mansiwat" || /^BAYAN\s*[-–—]\s*MANSIWAT/.test(normalized);
  const isReturn =
    !isOutbound &&
    (record.id === "tf_spec2_mansiwat_bayan" || /^MANSIWAT\s*[-–—]\s*BAYAN/.test(normalized));
  if (!isOutbound && !isReturn) return null;

  const reverseRecord =
    zoneRecords.find((r) => {
      if (r.zoneId !== SPECIAL_ZONE_II_ID || r.id === record.id) return false;
      const d = r.destination.trim().toUpperCase();
      return isOutbound
        ? r.id === "tf_spec2_mansiwat_bayan" || /^MANSIWAT\s*[-–—]\s*BAYAN/.test(d)
        : r.id === "tf_spec2_bayan_mansiwat" || /^BAYAN\s*[-–—]\s*MANSIWAT/.test(d);
    }) || null;

  const fallbackFrom: [number, number] = isOutbound
    ? [SPECIAL_ZONE_II_BAYAN_COORD.latitude, SPECIAL_ZONE_II_BAYAN_COORD.longitude]
    : [SPECIAL_ZONE_II_MANSIWAT_COORD.latitude, SPECIAL_ZONE_II_MANSIWAT_COORD.longitude];

  const fromCoord: [number, number] =
    reverseRecord &&
    typeof reverseRecord.latitude === "number" &&
    Number.isFinite(reverseRecord.latitude) &&
    typeof reverseRecord.longitude === "number" &&
    Number.isFinite(reverseRecord.longitude)
      ? [reverseRecord.latitude, reverseRecord.longitude]
      : fallbackFrom;
  const toCoord: [number, number] = [record.latitude, record.longitude];

  const base = isOutbound
    ? SEG_BAYAN_TO_MANSIWAT.map(([lat, lng]): [number, number] => [lat, lng])
    : SEG_BAYAN_TO_MANSIWAT.slice()
        .reverse()
        .map(([lat, lng]): [number, number] => [lat, lng]);

  const first = base[0];
  if (Math.abs(first[0] - fromCoord[0]) > 0.00015 || Math.abs(first[1] - fromCoord[1]) > 0.00015) {
    base.unshift(fromCoord);
  } else {
    base[0] = fromCoord;
  }
  const last = base[base.length - 1];
  if (Math.abs(last[0] - toCoord[0]) > 0.00015 || Math.abs(last[1] - toCoord[1]) > 0.00015) {
    base.push(toCoord);
  } else {
    base[base.length - 1] = toCoord;
  }

  return {
    fromLabel: isOutbound ? "BAYAN" : "MANSIWAT",
    toLabel: isOutbound ? "MANSIWAT" : "BAYAN",
    fromCoord,
    toCoord,
    path: base,
    isReturn,
    directionTag: isOutbound
      ? "BAYAN → MANSIWAT (OUTBOUND)"
      : "MANSIWAT → BAYAN (RETURN)",
    reverseRecord
  };
}

/**
 * Returns the route polyline `[lat, lng][]` from an origin-based zone's origin point
 * to the specified destination record. Uses real OSM road geometry for Special Zone I
 * seeded destinations and gracefully snaps/extends if coordinates are adjusted by an admin.
 */
export function getZoneOriginRoutePath(
  zoneId: string,
  record: Pick<TricycleFareRecord, "id" | "latitude" | "longitude">,
  origin?: TricycleFareZoneOrigin | null
): [number, number][] | null {
  if (
    !origin ||
    typeof origin.latitude !== "number" ||
    !Number.isFinite(origin.latitude) ||
    typeof origin.longitude !== "number" ||
    !Number.isFinite(origin.longitude) ||
    typeof record.latitude !== "number" ||
    !Number.isFinite(record.latitude) ||
    typeof record.longitude !== "number" ||
    !Number.isFinite(record.longitude)
  ) {
    return null;
  }

  const base =
    zoneId === SPECIAL_ZONE_I_ID ? SPECIAL_ZONE_I_ROUTE_SEGMENTS[record.id] : undefined;
  if (!base || base.length < 2) {
    return [
      [origin.latitude, origin.longitude],
      [record.latitude, record.longitude]
    ];
  }

  const path = base.map(([lat, lng]): [number, number] => [lat, lng]);
  const first = path[0];
  if (
    Math.abs(first[0] - origin.latitude) > 0.00015 ||
    Math.abs(first[1] - origin.longitude) > 0.00015
  ) {
    path.unshift([origin.latitude, origin.longitude]);
  } else {
    path[0] = [origin.latitude, origin.longitude];
  }

  const last = path[path.length - 1];
  if (
    Math.abs(last[0] - record.latitude) > 0.00015 ||
    Math.abs(last[1] - record.longitude) > 0.00015
  ) {
    path.push([record.latitude, record.longitude]);
  } else {
    path[path.length - 1] = [record.latitude, record.longitude];
  }
  return path;
}

export function formatMatrixPeso(amount: number): string {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    return "₱0.00";
  }
  const rounded = Math.round(amount * 100) / 100;
  return `₱${rounded.toFixed(2)}`;
}

export function roundFareAmount(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function roundCoord(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

export function isValidMarinduqueFareCoordinate(lat: number, lng: number): boolean {
  const padDeg = 0.08;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MARINDUQUE_BOUNDS.minLat - padDeg &&
    lat <= MARINDUQUE_BOUNDS.maxLat + padDeg &&
    lng >= MARINDUQUE_BOUNDS.minLng - padDeg &&
    lng <= MARINDUQUE_BOUNDS.maxLng + padDeg
  );
}

export function validateFareCoordinates(params: {
  latitude?: number | null;
  longitude?: number | null;
  locationVerified?: boolean;
}): {
  valid: boolean;
  error?: string;
  latitude: number | null;
  longitude: number | null;
  locationVerified: boolean;
} {
  const hasLat = params.latitude !== undefined && params.latitude !== null;
  const hasLng = params.longitude !== undefined && params.longitude !== null;

  if (!hasLat && !hasLng) {
    if (params.locationVerified) {
      return {
        valid: false,
        error: "Enter both verified latitude and longitude before marking the location verified.",
        latitude: null,
        longitude: null,
        locationVerified: false
      };
    }
    return {
      valid: true,
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  if (hasLat !== hasLng) {
    return {
      valid: false,
      error: "Both latitude and longitude are required together.",
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  const lat = Number(params.latitude);
  const lng = Number(params.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return {
      valid: false,
      error: "Latitude and longitude must be valid decimal coordinates.",
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  if (!isValidMarinduqueFareCoordinate(lat, lng)) {
    return {
      valid: false,
      error:
        "Coordinates must fall within Marinduque province bounds (approx. 13.07°–13.68° N, 121.69°–122.30° E).",
      latitude: null,
      longitude: null,
      locationVerified: false
    };
  }

  return {
    valid: true,
    latitude: roundCoord(lat),
    longitude: roundCoord(lng),
    locationVerified: Boolean(params.locationVerified ?? true)
  };
}

export function hasRecordCoordinates(
  record: Pick<TricycleFareRecord, "latitude" | "longitude">
): boolean {
  return (
    typeof record.latitude === "number" &&
    Number.isFinite(record.latitude) &&
    typeof record.longitude === "number" &&
    Number.isFinite(record.longitude)
  );
}

export function isRecordPlottableOnMap(
  record: Pick<
    TricycleFareRecord,
    "latitude" | "longitude" | "locationVerified" | "mapVisibility"
  >
): boolean {
  return (
    record.mapVisibility === true &&
    record.locationVerified === true &&
    hasRecordCoordinates(record)
  );
}

export function formatRecordCoordLabel(
  record: Pick<TricycleFareRecord, "latitude" | "longitude" | "locationVerified">
): string {
  if (!record.locationVerified || !hasRecordCoordinates(record)) {
    return LOCATION_PENDING_LABEL;
  }
  const lat = record.latitude as number;
  const lng = record.longitude as number;
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

export const PUBLIC_FARE_LIST_LABEL = "Official MTRB Fare · Fare List";
export const OFFICIAL_MAX_CAPACITY_LABEL = "Maximum capacity: Five (5) passengers";

/**
 * Public-facing coordinate/availability label that never emits "Pending Verification"
 * or approval-queue terminology for official MTRB tricycle fare records.
 */
export function formatPublicRecordCoordLabel(
  record: Pick<TricycleFareRecord, "latitude" | "longitude" | "locationVerified">
): string {
  if (!record.locationVerified || !hasRecordCoordinates(record)) {
    return PUBLIC_FARE_LIST_LABEL;
  }
  const lat = record.latitude as number;
  const lng = record.longitude as number;
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

export interface ActiveFareSearchMatch {
  record: TricycleFareRecord;
  zone: TricycleFareZone;
  matchedSublocation: TricycleFareSublocation | null;
  score: number;
}

/**
 * Searches official tricycle fare records across all active Boac zones independently
 * (preserving zone attribution and exact official prices). Includes both map-pinned
 * destinations and list-only official MTRB destinations without mixing zones.
 */
export function searchActiveFareRecords(
  records: TricycleFareRecord[],
  zones: TricycleFareZone[],
  rawQuery: string,
  limit = 14
): ActiveFareSearchMatch[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const activeZones = getActiveFareZones(zones);
  const zoneById = new Map(activeZones.map((z) => [z.id, z]));
  const matches: ActiveFareSearchMatch[] = [];

  for (const rec of records) {
    const zone = zoneById.get(rec.zoneId);
    if (!zone) continue;
    const destLow = rec.destination.toLowerCase();
    const zoneNameLow = zone.name.toLowerCase();
    const originLow = zone.origin?.name?.toLowerCase() || "";
    const matchedSub = findMatchingSublocation(rec, q);
    const directMatch = doesRecordMatchQuery(rec, q);
    const zoneMatch = zoneNameLow.includes(q) || (originLow && originLow.includes(q));
    if (!directMatch && !zoneMatch && !matchedSub) continue;

    let score = 155;
    if (destLow === q) score = 260;
    else if (matchedSub && matchedSub.name.toLowerCase() === q) score = 250;
    else if (destLow.startsWith(q)) score = 232;
    else if (matchedSub && matchedSub.name.toLowerCase().startsWith(q)) score = 224;
    else if (destLow.includes(q)) score = 212;
    else if (directMatch) score = 196;
    else if (zoneNameLow === q) score = 188;
    else if (zoneNameLow.includes(q)) score = 172;

    if (isRecordPlottableOnMap(rec)) score += 6;
    matches.push({ record: rec, zone, matchedSublocation: matchedSub, score });
  }

  matches.sort(
    (a, b) =>
      b.score - a.score ||
      (a.zone.sortOrder ?? 0) - (b.zone.sortOrder ?? 0) ||
      (a.record.sortOrder ?? 0) - (b.record.sortOrder ?? 0) ||
      a.record.destination.localeCompare(b.record.destination)
  );
  return matches.slice(0, limit);
}

export function getPlottableFareRecords(
  records: TricycleFareRecord[],
  zoneId: string
): TricycleFareRecord[] {
  const seenNames = new Set<string>();
  const seenCoords = new Set<string>();
  const out: TricycleFareRecord[] = [];
  const sorted = records
    .filter((r) => r.zoneId === zoneId && isRecordPlottableOnMap(r))
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
  for (const rec of sorted) {
    const nameKey = rec.destination.trim().toLowerCase();
    const coordKey = `${(rec.latitude as number).toFixed(5)},${(rec.longitude as number).toFixed(5)}`;
    if (seenNames.has(nameKey) || seenCoords.has(coordKey)) continue;
    seenNames.add(nameKey);
    seenCoords.add(coordKey);
    out.push(rec);
  }
  return out;
}

export function normalizeAliasList(aliases?: string[] | null): string[] | undefined {
  if (!Array.isArray(aliases) || aliases.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of aliases) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.length > 0 ? out : undefined;
}

export function parseAliasesInput(raw: string): string[] {
  if (!raw) return [];
  return (
    normalizeAliasList(
      raw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    ) || []
  );
}

export function formatAliasesInput(aliases?: string[] | null): string {
  return Array.isArray(aliases) && aliases.length > 0 ? aliases.join(", ") : "";
}

export interface ZoneMapMarker {
  markerKey: string;
  record: TricycleFareRecord;
  sublocationId: string | null;
  sublocationName: string | null;
  label: string;
  latitude: number;
  longitude: number;
  coordinateSource: string | null;
}

/**
 * Expands verified & visible zone records into individual clickable map markers.
 * Grouped entries (e.g. Poblacion covering Mercado, Murallon, Isok I, Isok II, Tampus)
 * render one clickable marker per verified sublocation linked to the same official fare record.
 */
export function getZoneMapMarkers(
  records: TricycleFareRecord[],
  zoneId: string
): ZoneMapMarker[] {
  const plottable = getPlottableFareRecords(records, zoneId);
  const seenCoords = new Set<string>();
  const out: ZoneMapMarker[] = [];
  for (const rec of plottable) {
    if (Array.isArray(rec.sublocations) && rec.sublocations.length > 0) {
      let emittedForGroup = 0;
      for (const sub of rec.sublocations) {
        if (
          typeof sub.latitude !== "number" ||
          !Number.isFinite(sub.latitude) ||
          typeof sub.longitude !== "number" ||
          !Number.isFinite(sub.longitude)
        ) {
          continue;
        }
        const coordKey = `${sub.latitude.toFixed(5)},${sub.longitude.toFixed(5)}`;
        if (seenCoords.has(coordKey)) continue;
        seenCoords.add(coordKey);
        out.push({
          markerKey: sub.id,
          record: rec,
          sublocationId: sub.id,
          sublocationName: sub.name,
          label: sub.name,
          latitude: sub.latitude,
          longitude: sub.longitude,
          coordinateSource: sub.coordinateSource ?? rec.coordinateSource ?? null
        });
        emittedForGroup += 1;
      }
      if (emittedForGroup > 0) continue;
    }

    const coordKey = `${(rec.latitude as number).toFixed(5)},${(rec.longitude as number).toFixed(5)}`;
    if (seenCoords.has(coordKey)) continue;
    seenCoords.add(coordKey);
    out.push({
      markerKey: rec.id,
      record: rec,
      sublocationId: null,
      sublocationName: null,
      label: rec.destination,
      latitude: rec.latitude as number,
      longitude: rec.longitude as number,
      coordinateSource: rec.coordinateSource ?? null
    });
  }
  return out;
}

export function findMatchingSublocation(
  record: TricycleFareRecord,
  query: string
): TricycleFareSublocation | null {
  const q = (query || "").trim().toLowerCase();
  if (!q || !Array.isArray(record.sublocations) || record.sublocations.length === 0) {
    return null;
  }
  // Exact match first (so "isok i" matches "Isok I" instead of ambiguous substring)
  const exact = record.sublocations.find((s) => s.name.trim().toLowerCase() === q);
  if (exact) return exact;
  // Numeral normalization e.g. "isok 1" -> "Isok I", "isok 2" -> "Isok II"
  const normQ = q.replace(/\b1\b/g, "i").replace(/\b2\b/g, "ii");
  const normExact = record.sublocations.find((s) => s.name.trim().toLowerCase() === normQ);
  if (normExact) return normExact;
  // Prefix / substring match (preferring longer names or exact start)
  return (
    record.sublocations.find((s) => s.name.trim().toLowerCase().startsWith(normQ)) ||
    record.sublocations.find((s) => s.name.trim().toLowerCase().includes(normQ)) ||
    null
  );
}

export interface ActivePlottableFarePin {
  zone: TricycleFareZone;
  record: TricycleFareRecord;
  markerKey?: string;
  sublocationId?: string | null;
  sublocationName?: string | null;
  latitude?: number;
  longitude?: number;
  label?: string;
  coordinateSource?: string | null;
}

/**
 * Returns deduplicated verified & visible fare pins across all active zones
 * for rendering on the main map without double/duplicate markers.
 * Grouped entries with sublocations expand into their individual verified markers.
 */
export function getActivePlottableFareRecords(
  records: TricycleFareRecord[],
  zones: TricycleFareZone[]
): ActivePlottableFarePin[] {
  const activeZones = getActiveFareZones(zones);
  const seenCoords = new Set<string>();
  const pins: ActivePlottableFarePin[] = [];
  for (const zone of activeZones) {
    const zoneMarkers = getZoneMapMarkers(records, zone.id);
    for (const marker of zoneMarkers) {
      const coordKey = `${marker.latitude.toFixed(5)},${marker.longitude.toFixed(5)}`;
      if (seenCoords.has(coordKey)) continue;
      seenCoords.add(coordKey);
      pins.push({
        zone,
        record: marker.record,
        markerKey: marker.markerKey,
        sublocationId: marker.sublocationId,
        sublocationName: marker.sublocationName,
        latitude: marker.latitude,
        longitude: marker.longitude,
        label: marker.label,
        coordinateSource: marker.coordinateSource
      });
    }
  }
  return pins;
}

export type FareRecordLocationStatusFilter = "all" | "verified" | "pending" | "hidden";

export function isRecordLocationPending(
  record: Pick<TricycleFareRecord, "latitude" | "longitude" | "locationVerified">
): boolean {
  return !record.locationVerified || !hasRecordCoordinates(record);
}

export function filterFareRecordsByStatus(
  records: TricycleFareRecord[],
  status: FareRecordLocationStatusFilter
): TricycleFareRecord[] {
  if (status === "verified") {
    return records.filter((r) => isRecordPlottableOnMap(r));
  }
  if (status === "pending") {
    return records.filter((r) => isRecordLocationPending(r));
  }
  if (status === "hidden") {
    return records.filter(
      (r) => r.locationVerified && hasRecordCoordinates(r) && !r.mapVisibility
    );
  }
  return records;
}

/**
 * Returns every destination awaiting location verification (`LOCATION PENDING VERIFICATION`),
 * sorted deterministically by zone order and destination sort order.
 * Optionally scoped to a single `zoneId`.
 */
export function getPendingVerificationRecords(
  records: TricycleFareRecord[],
  zones: TricycleFareZone[],
  zoneId?: string
): ActivePlottableFarePin[] {
  const targetZones = zoneId
    ? zones.filter((z) => z.id === zoneId)
    : getActiveFareZones(zones);
  const out: ActivePlottableFarePin[] = [];
  for (const zone of targetZones) {
    const zonePending = records
      .filter((r) => r.zoneId === zone.id && isRecordLocationPending(r))
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
    for (const record of zonePending) {
      out.push({ zone, record });
    }
  }
  return out;
}

/**
 * Matches a geographic coordinate (e.g., a PSGC barangay settlement or searched place)
 * to a verified, visible fare record strictly by Haversine distance (`<= maxKm`).
 * Never matches by name alone so same-name barangays in different towns (e.g., Boac Malbog vs Buenavista Malbog)
 * never collide or receive incorrect fares.
 */
export function findMatchingFareRecordForPoint(
  records: TricycleFareRecord[],
  zones: TricycleFareZone[],
  lat: number,
  lng: number,
  maxKm = 0.45
): ActivePlottableFarePin | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const pins = getActivePlottableFareRecords(records, zones);
  let best: ActivePlottableFarePin | null = null;
  let bestDist = maxKm;
  for (const pin of pins) {
    const pinLat = pin.latitude ?? (pin.record.latitude as number);
    const pinLng = pin.longitude ?? (pin.record.longitude as number);
    const d = haversineKm(lat, lng, pinLat, pinLng);
    if (d <= bestDist) {
      bestDist = d;
      best = pin;
    }
  }
  return best;
}

export function computeZoneMapViewport(
  records: TricycleFareRecord[],
  zoneId: string,
  origin?: TricycleFareZoneOrigin | null
): { lat: number; lng: number; zoom: number } {
  const markers = getZoneMapMarkers(records, zoneId);
  const points: Array<{ latitude: number; longitude: number }> = markers.map((m) => ({
    latitude: m.latitude,
    longitude: m.longitude
  }));
  if (
    origin &&
    typeof origin.latitude === "number" &&
    Number.isFinite(origin.latitude) &&
    typeof origin.longitude === "number" &&
    Number.isFinite(origin.longitude)
  ) {
    points.push({ latitude: origin.latitude, longitude: origin.longitude });
  }
  if (points.length === 0) {
    if (zoneId === SEASIDE_ZONE_ID) {
      return { ...SEASIDE_DEFAULT_VIEWPORT };
    }
    if (zoneId === ILAYA_I_ZONE_ID) {
      return { ...ILAYA_I_DEFAULT_VIEWPORT };
    }
    if (zoneId === RIVERSIDE_ZONE_ID) {
      return { ...RIVERSIDE_DEFAULT_VIEWPORT };
    }
    if (zoneId === POBLACION_ZONE_ID) {
      return { ...POBLACION_DEFAULT_VIEWPORT };
    }
    if (zoneId === SPECIAL_ZONE_I_ID) {
      return { ...SPECIAL_ZONE_I_DEFAULT_VIEWPORT };
    }
    if (zoneId === SPECIAL_ZONE_II_ID) {
      return { ...SPECIAL_ZONE_II_DEFAULT_VIEWPORT };
    }
    return { ...ILAYA_II_DEFAULT_VIEWPORT };
  }
  if (points.length === 1) {
    return {
      lat: points[0].latitude,
      lng: points[0].longitude,
      zoom: 15.0
    };
  }
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  for (const m of points) {
    if (m.latitude < minLat) minLat = m.latitude;
    if (m.latitude > maxLat) maxLat = m.latitude;
    if (m.longitude < minLng) minLng = m.longitude;
    if (m.longitude > maxLng) maxLng = m.longitude;
  }
  const span = Math.max(maxLat - minLat, maxLng - minLng);
  let zoom = 14.3;
  if (span > 0.08) zoom = 12.1;
  else if (span > 0.04) zoom = 12.9;
  else if (span > 0.02) zoom = 13.7;
  else if (span < 0.008) zoom = 15.0;

  return {
    lat: (minLat + maxLat) / 2,
    lng: (minLng + maxLng) / 2,
    zoom
  };
}

export function normalizeZonesNonDestructive(
  existing: TricycleFareZone[] | null | undefined
): TricycleFareZone[] {
  const list = Array.isArray(existing) ? existing.filter((z) => z && z.id && z.name) : [];
  if (list.length === 0) {
    return DEFAULT_TRICYCLE_FARE_ZONES.map((z) => ({
      ...z,
      ...(z.origin ? { origin: { ...z.origin } } : {}),
      ...(z.nightTripNotice ? { nightTripNotice: { ...z.nightTripNotice } } : {})
    }));
  }
  const seedById = new Map(DEFAULT_TRICYCLE_FARE_ZONES.map((z) => [z.id, z]));
  const byId = new Map<string, TricycleFareZone>();
  for (const z of list) {
    const seed = seedById.get(z.id);
    const resolvedOrigin =
      z.origin !== undefined ? z.origin : seed?.origin ? { ...seed.origin } : undefined;
    const resolvedNightNotice =
      z.nightTripNotice !== undefined
        ? z.nightTripNotice
        : seed?.nightTripNotice
          ? { ...seed.nightTripNotice }
          : undefined;
    const resolvedCapacity =
      z.passengerCapacityNotice !== undefined
        ? z.passengerCapacityNotice
        : seed?.passengerCapacityNotice;
    byId.set(z.id, {
      ...z,
      municipality: z.municipality ?? seed?.municipality,
      province: z.province ?? seed?.province,
      country: z.country ?? seed?.country,
      ...(resolvedOrigin !== undefined ? { origin: resolvedOrigin } : {}),
      ...(resolvedNightNotice !== undefined ? { nightTripNotice: resolvedNightNotice } : {}),
      ...(resolvedCapacity !== undefined ? { passengerCapacityNotice: resolvedCapacity } : {})
    });
  }
  for (const seedZone of DEFAULT_TRICYCLE_FARE_ZONES) {
    if (!byId.has(seedZone.id)) {
      byId.set(seedZone.id, {
        ...seedZone,
        ...(seedZone.origin ? { origin: { ...seedZone.origin } } : {}),
        ...(seedZone.nightTripNotice ? { nightTripNotice: { ...seedZone.nightTripNotice } } : {})
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Normalizes persisted fare records without overwriting existing fare edits or coordinates.
 * When legacy records from before map integration lack `latitude`/`longitude`,
 * matching seed records receive their verified default coordinates cleanly.
 */
export function normalizeFareRecordsNonDestructive(
  existing: Array<Partial<TricycleFareRecord>> | null | undefined
): TricycleFareRecord[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return ALL_DEFAULT_SEED_RECORDS.map((r) => ({ ...r }));
  }
  const seedById = new Map(ALL_DEFAULT_SEED_RECORDS.map((s) => [s.id, s]));

  return existing
    .filter(
      (r): r is Partial<TricycleFareRecord> & {
        id: string;
        zoneId: string;
        destination: string;
        regularFare: number;
        discountedFare: number;
      } =>
        Boolean(r) &&
        typeof r.id === "string" &&
        typeof r.zoneId === "string" &&
        typeof r.destination === "string" &&
        typeof r.regularFare === "number" &&
        Number.isFinite(r.regularFare) &&
        typeof r.discountedFare === "number" &&
        Number.isFinite(r.discountedFare)
    )
    .map((r, idx) => {
      const seed = seedById.get(r.id);
      const isUntouchedLegacyDacSeed =
        r.id === "tf_ilaya2_dac" &&
        Boolean(seed) &&
        r.destination.trim().toUpperCase() === "DAC" &&
        (r.updatedAtMs === undefined || r.updatedAtMs === SEED_TIMESTAMP_MS);
      const hasLegacyMissingGeo = r.latitude === undefined && r.longitude === undefined;
      const isUntouchedPendingSeed =
        Boolean(seed?.locationVerified) &&
        seed?.latitude !== null &&
        seed?.longitude !== null &&
        r.latitude === null &&
        r.longitude === null &&
        !r.locationVerified &&
        !r.coordinateSource &&
        (r.updatedAtMs === undefined || r.updatedAtMs === SEED_TIMESTAMP_MS);
      const shouldAdoptSeedGeo = hasLegacyMissingGeo || isUntouchedPendingSeed;

      const lat = shouldAdoptSeedGeo
        ? (seed?.latitude ?? null)
        : typeof r.latitude === "number" && Number.isFinite(r.latitude)
          ? r.latitude
          : null;
      const lng = shouldAdoptSeedGeo
        ? (seed?.longitude ?? null)
        : typeof r.longitude === "number" && Number.isFinite(r.longitude)
          ? r.longitude
          : null;
      const hasCoords = lat !== null && lng !== null;
      const locationVerified = shouldAdoptSeedGeo
        ? Boolean(seed?.locationVerified && hasCoords)
        : Boolean(r.locationVerified && hasCoords);
      const mapVisibility =
        typeof r.mapVisibility === "boolean" ? r.mapVisibility : seed?.mapVisibility ?? true;
      const coordinateSource =
        shouldAdoptSeedGeo
          ? (seed?.coordinateSource ?? null)
          : r.coordinateSource !== undefined
            ? r.coordinateSource
            : seed?.coordinateSource ?? null;

      const aliases = normalizeAliasList(
        Array.isArray(r.aliases) ? r.aliases : seed?.aliases
      );
      const sublocations =
        Array.isArray(r.sublocations) && r.sublocations.length > 0
          ? r.sublocations.map((s) => ({ ...s }))
          : seed?.sublocations?.map((s) => ({ ...s }));

      return {
        id: r.id,
        zoneId: r.zoneId,
        destination: isUntouchedLegacyDacSeed && seed ? seed.destination : r.destination,
        regularFare: r.regularFare,
        discountedFare: r.discountedFare,
        latitude: lat,
        longitude: lng,
        locationVerified,
        mapVisibility,
        coordinateSource,
        ...(aliases ? { aliases } : {}),
        ...(sublocations && sublocations.length > 0 ? { sublocations } : {}),
        sortOrder: typeof r.sortOrder === "number" ? r.sortOrder : idx + 1,
        createdAtMs: typeof r.createdAtMs === "number" ? r.createdAtMs : SEED_TIMESTAMP_MS,
        updatedAtMs: typeof r.updatedAtMs === "number" ? r.updatedAtMs : SEED_TIMESTAMP_MS
      };
    })
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
}

/**
 * Safely runs incremental phase migrations (Phases 2–5) on persisted
 * fare databases without modifying, overwriting, or duplicating existing zone records.
 */
export function migrateFareRecordsWithZoneSeeds(
  existing: Array<Partial<TricycleFareRecord>> | null | undefined,
  alreadySeededZoneIds: string[] | null | undefined
): {
  records: TricycleFareRecord[];
  seededZoneIds: string[];
  changed: boolean;
} {
  const seededSet = new Set(Array.isArray(alreadySeededZoneIds) ? alreadySeededZoneIds : []);
  const hadRaw = Array.isArray(existing) && existing.length > 0;
  const normalized = normalizeFareRecordsNonDestructive(existing);
  const normById = new Map(normalized.map((r) => [r.id, r]));
  const existingIds = new Set(normalized.map((r) => r.id));

  let changed =
    !hadRaw ||
    Boolean(
      existing?.some((r) => {
        if (!r || typeof r.id !== "string") return false;
        if (r.latitude === undefined && r.longitude === undefined) return true;
        const norm = normById.get(r.id);
        return Boolean(
          norm &&
            (r.locationVerified !== norm.locationVerified || r.destination !== norm.destination)
        );
      })
    );

  const seedGroups: Array<{ zoneId: string; seeds: TricycleFareRecord[] }> = [
    { zoneId: ILAYA_II_ZONE_ID, seeds: ILAYA_II_SEED_RECORDS },
    { zoneId: SEASIDE_ZONE_ID, seeds: SEASIDE_ZONE_SEED_RECORDS },
    { zoneId: ILAYA_I_ZONE_ID, seeds: ILAYA_I_ZONE_SEED_RECORDS },
    { zoneId: RIVERSIDE_ZONE_ID, seeds: RIVERSIDE_ZONE_SEED_RECORDS },
    { zoneId: POBLACION_ZONE_ID, seeds: POBLACION_ZONE_SEED_RECORDS },
    { zoneId: SPECIAL_ZONE_I_ID, seeds: SPECIAL_ZONE_I_SEED_RECORDS },
    { zoneId: SPECIAL_ZONE_II_ID, seeds: SPECIAL_ZONE_II_SEED_RECORDS }
  ];

  const merged = [...normalized];
  for (const group of seedGroups) {
    const hasZoneRecord = merged.some((r) => r.zoneId === group.zoneId);
    if (!hasZoneRecord && !seededSet.has(group.zoneId)) {
      for (const seed of group.seeds) {
        if (!existingIds.has(seed.id)) {
          merged.push({ ...seed });
          existingIds.add(seed.id);
        }
      }
      seededSet.add(group.zoneId);
      if (group.zoneId === ILAYA_II_ZONE_ID) {
        seededSet.add(ILAYA_II_PAGE2_SEED_KEY);
      }
      changed = true;
    } else if (hasZoneRecord && !seededSet.has(group.zoneId)) {
      seededSet.add(group.zoneId);
      changed = true;
    }
  }

  // Non-destructive one-time addition of official MTRB ILAYA II ZONE Page 2 destinations
  // (POCTOY, BAMBAN, CATUBUGAN, BALAGASAN, MAINIT) for existing persisted databases.
  if (!seededSet.has(ILAYA_II_PAGE2_SEED_KEY)) {
    const existingIlayaNames = new Set(
      merged
        .filter((r) => r.zoneId === ILAYA_II_ZONE_ID)
        .map((r) => r.destination.trim().toLowerCase())
    );
    for (const seed of ILAYA_II_PAGE2_SEED_RECORDS) {
      const nameKey = seed.destination.trim().toLowerCase();
      if (!existingIds.has(seed.id) && !existingIlayaNames.has(nameKey)) {
        merged.push({ ...seed });
        existingIds.add(seed.id);
        existingIlayaNames.add(nameKey);
      }
    }
    seededSet.add(ILAYA_II_PAGE2_SEED_KEY);
    changed = true;
  }

  return {
    records: merged
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs),
    seededZoneIds: Array.from(seededSet),
    changed
  };
}

export function getActiveFareZones(zones: TricycleFareZone[]): TricycleFareZone[] {
  return zones.filter((z) => z.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getRecordSearchTerms(record: TricycleFareRecord): string[] {
  const terms = [record.destination];
  if (Array.isArray(record.aliases)) {
    for (const a of record.aliases) {
      if (a && a.trim()) terms.push(a.trim());
    }
  }
  if (Array.isArray(record.sublocations)) {
    for (const s of record.sublocations) {
      if (s?.name && s.name.trim()) terms.push(s.name.trim());
    }
  }
  return terms;
}

export function doesRecordMatchQuery(record: TricycleFareRecord, query: string): boolean {
  const q = (query || "").trim().toLowerCase();
  if (!q) return true;
  return getRecordSearchTerms(record).some((term) => term.toLowerCase().includes(q));
}

export function filterFareRecordsByZoneAndQuery(
  records: TricycleFareRecord[],
  zoneId: string,
  query: string
): TricycleFareRecord[] {
  return records
    .filter((r) => r.zoneId === zoneId && doesRecordMatchQuery(r, query))
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.createdAtMs - b.createdAtMs);
}

export function validateFareRecordInput(
  input: TricycleFareRecordInput,
  existingRecords: TricycleFareRecord[],
  ignoreRecordId?: string
): {
  valid: boolean;
  error?: string;
  destination?: string;
  regularFare?: number;
  discountedFare?: number;
  latitude?: number | null;
  longitude?: number | null;
  locationVerified?: boolean;
  mapVisibility?: boolean;
  coordinateSource?: string | null;
  aliases?: string[];
  sublocations?: TricycleFareSublocation[];
} {
  const destination = (input.destination || "").trim();
  if (!destination) {
    return { valid: false, error: "Destination name is required." };
  }
  if (destination.length > 80) {
    return { valid: false, error: "Destination name must be 80 characters or fewer." };
  }
  if (!Number.isFinite(input.regularFare) || input.regularFare <= 0 || input.regularFare > 5000) {
    return { valid: false, error: "Regular fare must be a valid amount greater than ₱0.00." };
  }
  if (
    !Number.isFinite(input.discountedFare) ||
    input.discountedFare <= 0 ||
    input.discountedFare > 5000
  ) {
    return {
      valid: false,
      error: "Senior Citizen/PWD Student fare must be a valid amount greater than ₱0.00."
    };
  }
  const normalizedDest = destination.toLowerCase();
  const duplicate = existingRecords.some(
    (r) =>
      r.zoneId === input.zoneId &&
      r.id !== ignoreRecordId &&
      r.destination.trim().toLowerCase() === normalizedDest
  );
  if (duplicate) {
    return {
      valid: false,
      error: `"${destination}" already exists in this zone.`
    };
  }

  const coordCheck = validateFareCoordinates({
    latitude: input.latitude,
    longitude: input.longitude,
    locationVerified: input.locationVerified
  });
  if (!coordCheck.valid) {
    return { valid: false, error: coordCheck.error };
  }

  if (coordCheck.latitude !== null && coordCheck.longitude !== null) {
    const colliding = existingRecords.find(
      (r) =>
        r.zoneId === input.zoneId &&
        r.id !== ignoreRecordId &&
        hasRecordCoordinates(r) &&
        Math.abs((r.latitude as number) - coordCheck.latitude!) < 0.00015 &&
        Math.abs((r.longitude as number) - coordCheck.longitude!) < 0.00015
    );
    if (colliding) {
      return {
        valid: false,
        error: `Coordinates match existing destination "${colliding.destination}". Each destination must have its own distinct coordinates.`
      };
    }
  }

  let validatedSublocations: TricycleFareSublocation[] | undefined;
  if (Array.isArray(input.sublocations) && input.sublocations.length > 0) {
    validatedSublocations = [];
    for (const sub of input.sublocations) {
      const sName = (sub.name || "").trim();
      if (!sName) {
        return { valid: false, error: "Every grouped sublocation must have a name." };
      }
      const subCheck = validateFareCoordinates({
        latitude: sub.latitude,
        longitude: sub.longitude,
        locationVerified: true
      });
      if (!subCheck.valid || subCheck.latitude === null || subCheck.longitude === null) {
        return {
          valid: false,
          error: subCheck.error || `Sublocation "${sName}" needs valid Marinduque coordinates.`
        };
      }
      validatedSublocations.push({
        id: sub.id || `sub_${sName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
        name: sName,
        latitude: subCheck.latitude,
        longitude: subCheck.longitude,
        coordinateSource: (sub.coordinateSource || "").trim() || null
      });
    }
  }

  const aliases = normalizeAliasList(input.aliases);
  const trimmedSource = (input.coordinateSource || "").trim();
  return {
    valid: true,
    destination,
    regularFare: roundFareAmount(input.regularFare),
    discountedFare: roundFareAmount(input.discountedFare),
    latitude: coordCheck.latitude,
    longitude: coordCheck.longitude,
    locationVerified: coordCheck.locationVerified,
    mapVisibility: input.mapVisibility ?? true,
    coordinateSource:
      coordCheck.latitude !== null
        ? trimmedSource || "Verified by Authorized Monitor"
        : null,
    aliases,
    sublocations: validatedSublocations
  };
}

export function createTricycleFareRecord(params: {
  role: MonitorRole;
  actor: string;
  input: TricycleFareRecordInput;
  zones: TricycleFareZone[];
  records: TricycleFareRecord[];
  nowMs?: number;
}): TricycleFareMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const zone = params.zones.find((z) => z.id === params.input.zoneId);
  if (!zone) {
    return { ok: false, error: "Selected fare zone was not found." };
  }
  const check = validateFareRecordInput(params.input, params.records);
  if (
    !check.valid ||
    !check.destination ||
    check.regularFare === undefined ||
    check.discountedFare === undefined
  ) {
    return { ok: false, error: check.error || "Invalid fare record input." };
  }
  const nowMs = params.nowMs ?? Date.now();
  const maxOrder = params.records
    .filter((r) => r.zoneId === zone.id)
    .reduce((max, r) => Math.max(max, r.sortOrder || 0), 0);

  const created: TricycleFareRecord = {
    id: `tf_${zone.id}_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: zone.id,
    destination: check.destination,
    regularFare: check.regularFare,
    discountedFare: check.discountedFare,
    latitude: check.latitude ?? null,
    longitude: check.longitude ?? null,
    locationVerified: Boolean(check.locationVerified),
    mapVisibility: check.mapVisibility ?? true,
    coordinateSource: check.coordinateSource ?? null,
    ...(check.aliases ? { aliases: check.aliases } : {}),
    ...(check.sublocations && check.sublocations.length > 0
      ? { sublocations: check.sublocations }
      : {}),
    sortOrder: maxOrder + 1,
    createdAtMs: nowMs,
    updatedAtMs: nowMs
  };
  const nextRecords = [...params.records, created];
  const coordNote = created.locationVerified
    ? ` · Pin ${formatRecordCoordLabel(created)}`
    : ` · ${LOCATION_PENDING_LABEL}`;
  const aliasNote = created.aliases?.length
    ? ` · Aliases: ${created.aliases.join(", ")}`
    : "";
  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: zone.id,
    zoneName: zone.name,
    recordId: created.id,
    action: "CREATE",
    destination: created.destination,
    previousRegularFare: null,
    newRegularFare: created.regularFare,
    previousDiscountedFare: null,
    newDiscountedFare: created.discountedFare,
    previousLatitude: null,
    newLatitude: created.latitude,
    previousLongitude: null,
    newLongitude: created.longitude,
    previousLocationVerified: false,
    newLocationVerified: created.locationVerified,
    previousMapVisibility: false,
    newMapVisibility: created.mapVisibility,
    summary: `Added ${created.destination} (${formatMatrixPeso(created.regularFare)} / ${formatMatrixPeso(created.discountedFare)})${coordNote}${aliasNote} in ${zone.name}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, record: created, nextRecords, auditEntry };
}

export function updateTricycleFareRecord(params: {
  role: MonitorRole;
  actor: string;
  recordId: string;
  patch: TricycleFareRecordPatch;
  zones: TricycleFareZone[];
  records: TricycleFareRecord[];
  nowMs?: number;
}): TricycleFareMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const existing = params.records.find((r) => r.id === params.recordId);
  if (!existing) {
    return { ok: false, error: "Fare record not found." };
  }
  const zone = params.zones.find((z) => z.id === existing.zoneId);
  const nextLat =
    params.patch.latitude !== undefined ? params.patch.latitude : existing.latitude;
  const nextLng =
    params.patch.longitude !== undefined ? params.patch.longitude : existing.longitude;
  const nextVerified =
    params.patch.locationVerified !== undefined
      ? params.patch.locationVerified
      : existing.locationVerified;
  const nextVisibility =
    params.patch.mapVisibility !== undefined
      ? params.patch.mapVisibility
      : existing.mapVisibility;
  const nextSource =
    params.patch.coordinateSource !== undefined
      ? params.patch.coordinateSource
      : existing.coordinateSource;
  const nextAliases =
    params.patch.aliases !== undefined ? params.patch.aliases : existing.aliases;
  const nextSublocations =
    params.patch.sublocations !== undefined ? params.patch.sublocations : existing.sublocations;

  const check = validateFareRecordInput(
    {
      zoneId: existing.zoneId,
      destination: params.patch.destination,
      regularFare: params.patch.regularFare,
      discountedFare: params.patch.discountedFare,
      latitude: nextLat,
      longitude: nextLng,
      locationVerified: nextVerified,
      mapVisibility: nextVisibility,
      coordinateSource: nextSource,
      aliases: nextAliases,
      sublocations: nextSublocations
    },
    params.records,
    existing.id
  );
  if (
    !check.valid ||
    !check.destination ||
    check.regularFare === undefined ||
    check.discountedFare === undefined
  ) {
    return { ok: false, error: check.error || "Invalid fare record update." };
  }
  const nowMs = params.nowMs ?? Date.now();
  const updated: TricycleFareRecord = {
    ...existing,
    destination: check.destination,
    regularFare: check.regularFare,
    discountedFare: check.discountedFare,
    latitude: check.latitude ?? null,
    longitude: check.longitude ?? null,
    locationVerified: Boolean(check.locationVerified),
    mapVisibility: check.mapVisibility ?? true,
    coordinateSource: check.coordinateSource ?? null,
    aliases: check.aliases,
    sublocations: check.sublocations,
    updatedAtMs: nowMs
  };
  const nextRecords = params.records.map((r) => (r.id === existing.id ? updated : r));

  const changeParts: string[] = [];
  if (
    existing.regularFare !== updated.regularFare ||
    existing.discountedFare !== updated.discountedFare ||
    existing.destination !== updated.destination
  ) {
    changeParts.push(
      `Regular ${formatMatrixPeso(existing.regularFare)} → ${formatMatrixPeso(updated.regularFare)}, Discounted ${formatMatrixPeso(existing.discountedFare)} → ${formatMatrixPeso(updated.discountedFare)}`
    );
  }
  if (
    existing.latitude !== updated.latitude ||
    existing.longitude !== updated.longitude ||
    existing.locationVerified !== updated.locationVerified
  ) {
    changeParts.push(
      `Location ${formatRecordCoordLabel(existing)} → ${formatRecordCoordLabel(updated)}`
    );
  }
  if (existing.mapVisibility !== updated.mapVisibility) {
    changeParts.push(updated.mapVisibility ? "Marker enabled on map" : "Marker hidden on map");
  }
  if (formatAliasesInput(existing.aliases) !== formatAliasesInput(updated.aliases)) {
    changeParts.push(
      updated.aliases?.length
        ? `Aliases set to ${updated.aliases.join(", ")}`
        : "Aliases cleared"
    );
  }

  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: existing.zoneId,
    zoneName: zone?.name || existing.zoneId,
    recordId: existing.id,
    action: "UPDATE",
    destination: updated.destination,
    previousDestination: existing.destination,
    previousRegularFare: existing.regularFare,
    newRegularFare: updated.regularFare,
    previousDiscountedFare: existing.discountedFare,
    newDiscountedFare: updated.discountedFare,
    previousLatitude: existing.latitude,
    newLatitude: updated.latitude,
    previousLongitude: existing.longitude,
    newLongitude: updated.longitude,
    previousLocationVerified: existing.locationVerified,
    newLocationVerified: updated.locationVerified,
    previousMapVisibility: existing.mapVisibility,
    newMapVisibility: updated.mapVisibility,
    summary: `Updated ${existing.destination}${
      existing.destination !== updated.destination ? ` → ${updated.destination}` : ""
    }: ${changeParts.join(" · ") || "Metadata saved"}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, record: updated, nextRecords, auditEntry };
}

export function deleteTricycleFareRecord(params: {
  role: MonitorRole;
  actor: string;
  recordId: string;
  zones: TricycleFareZone[];
  records: TricycleFareRecord[];
  nowMs?: number;
}): TricycleFareMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const existing = params.records.find((r) => r.id === params.recordId);
  if (!existing) {
    return { ok: false, error: "Fare record not found." };
  }
  const zone = params.zones.find((z) => z.id === existing.zoneId);
  const nowMs = params.nowMs ?? Date.now();
  const nextRecords = params.records.filter((r) => r.id !== params.recordId);
  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: existing.zoneId,
    zoneName: zone?.name || existing.zoneId,
    recordId: existing.id,
    action: "DELETE",
    destination: existing.destination,
    previousDestination: existing.destination,
    previousRegularFare: existing.regularFare,
    newRegularFare: null,
    previousDiscountedFare: existing.discountedFare,
    newDiscountedFare: null,
    previousLatitude: existing.latitude,
    newLatitude: null,
    previousLongitude: existing.longitude,
    newLongitude: null,
    previousLocationVerified: existing.locationVerified,
    newLocationVerified: false,
    previousMapVisibility: existing.mapVisibility,
    newMapVisibility: false,
    summary: `Deleted ${existing.destination} (${formatMatrixPeso(existing.regularFare)} / ${formatMatrixPeso(existing.discountedFare)}) from ${zone?.name || existing.zoneId}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, record: existing, nextRecords, auditEntry };
}

export function updateTricycleFareZone(params: {
  role: MonitorRole;
  actor: string;
  zoneId: string;
  patch: TricycleFareZonePatch;
  zones: TricycleFareZone[];
  nowMs?: number;
}): TricycleFareZoneMutationResult {
  if (params.role !== "authorized_monitor") {
    return { ok: false, error: "Authorized administrator access is required." };
  }
  const existing = params.zones.find((z) => z.id === params.zoneId);
  if (!existing) {
    return { ok: false, error: "Selected fare zone was not found." };
  }

  const changeParts: string[] = [];
  let nextIsActive = existing.isActive;
  if (typeof params.patch.isActive === "boolean" && params.patch.isActive !== existing.isActive) {
    nextIsActive = params.patch.isActive;
    changeParts.push(nextIsActive ? "Zone published (Active)" : "Zone unpublished (Inactive)");
  }

  let nextSubtitle = existing.subtitle;
  if (params.patch.subtitle !== undefined) {
    const trimmed = params.patch.subtitle.trim();
    if (!trimmed) {
      return { ok: false, error: "Zone subtitle cannot be empty." };
    }
    if (trimmed !== existing.subtitle) {
      nextSubtitle = trimmed;
      changeParts.push("Subtitle updated");
    }
  }

  let nextOrigin: TricycleFareZoneOrigin | null | undefined = existing.origin;
  if (params.patch.origin !== undefined) {
    if (params.patch.origin === null) {
      if (existing.origin) {
        nextOrigin = null;
        changeParts.push("Origin cleared");
      }
    } else {
      const originName = (params.patch.origin.name || "").trim();
      if (!originName) {
        return { ok: false, error: "Origin name is required." };
      }
      const coordCheck = validateFareCoordinates({
        latitude: params.patch.origin.latitude,
        longitude: params.patch.origin.longitude,
        locationVerified: true
      });
      if (!coordCheck.valid || coordCheck.latitude === null || coordCheck.longitude === null) {
        return {
          ok: false,
          error: coordCheck.error || "Enter valid Marinduque coordinates for the origin point."
        };
      }
      const sanitizedOrigin: TricycleFareZoneOrigin = {
        name: originName,
        latitude: coordCheck.latitude,
        longitude: coordCheck.longitude,
        coordinateSource:
          (params.patch.origin.coordinateSource || "").trim() ||
          existing.origin?.coordinateSource ||
          "Verified by Authorized Monitor"
      };
      if (
        !existing.origin ||
        existing.origin.name !== sanitizedOrigin.name ||
        existing.origin.latitude !== sanitizedOrigin.latitude ||
        existing.origin.longitude !== sanitizedOrigin.longitude ||
        (existing.origin.coordinateSource || "") !== (sanitizedOrigin.coordinateSource || "")
      ) {
        changeParts.push(
          `Origin set to ${sanitizedOrigin.name} (${sanitizedOrigin.latitude.toFixed(6)}, ${sanitizedOrigin.longitude.toFixed(6)})`
        );
      }
      nextOrigin = sanitizedOrigin;
    }
  }

  let nextNightNotice: TricycleZoneNightTripNotice | null | undefined = existing.nightTripNotice;
  if (params.patch.nightTripNotice !== undefined) {
    if (params.patch.nightTripNotice === null) {
      if (existing.nightTripNotice) {
        nextNightNotice = null;
        changeParts.push("Special night trip notice removed");
      }
    } else {
      const nt = params.patch.nightTripNotice;
      const title = (nt.title || "SPECIAL NIGHT TRIP FARE").trim();
      const operatingPeriod = (nt.operatingPeriod || "").trim();
      const baseDistanceLabel = (nt.baseDistanceLabel || "").trim();
      const additionalLabel = (nt.additionalLabel || "").trim();
      if (!operatingPeriod) {
        return { ok: false, error: "Night trip operating period is required." };
      }
      if (!Number.isFinite(nt.baseDistanceKm) || nt.baseDistanceKm <= 0 || nt.baseDistanceKm > 100) {
        return { ok: false, error: "Base night trip distance (km) must be greater than 0." };
      }
      if (!Number.isFinite(nt.baseFare) || nt.baseFare <= 0 || nt.baseFare > 5000) {
        return { ok: false, error: "Night trip base fare must be a valid amount greater than ₱0.00." };
      }
      if (
        !Number.isFinite(nt.additionalPerKmFare) ||
        nt.additionalPerKmFare < 0 ||
        nt.additionalPerKmFare > 5000
      ) {
        return {
          ok: false,
          error: "Night trip additional per-km fare must be a valid non-negative amount."
        };
      }
      const sanitizedNight: TricycleZoneNightTripNotice = {
        title: title || "SPECIAL NIGHT TRIP FARE",
        operatingPeriod,
        baseDistanceKm: roundFareAmount(nt.baseDistanceKm),
        baseDistanceLabel: baseDistanceLabel || `First ${nt.baseDistanceKm} kilometers`,
        baseFare: roundFareAmount(nt.baseFare),
        additionalPerKmFare: roundFareAmount(nt.additionalPerKmFare),
        additionalLabel:
          additionalLabel ||
          `${formatMatrixPeso(roundFareAmount(nt.additionalPerKmFare))} for every kilometer thereafter.`,
        note: (nt.note || "").trim() || null
      };
      if (JSON.stringify(existing.nightTripNotice || null) !== JSON.stringify(sanitizedNight)) {
        changeParts.push(
          `Night trip notice updated (${sanitizedNight.operatingPeriod}: ${formatMatrixPeso(sanitizedNight.baseFare)} base + ${formatMatrixPeso(sanitizedNight.additionalPerKmFare)}/km)`
        );
      }
      nextNightNotice = sanitizedNight;
    }
  }

  let nextCapacity: string | null | undefined = existing.passengerCapacityNotice;
  if (params.patch.passengerCapacityNotice !== undefined) {
    const trimmedCap = (params.patch.passengerCapacityNotice || "").trim();
    const resolved = trimmedCap ? trimmedCap : null;
    if ((existing.passengerCapacityNotice || null) !== resolved) {
      changeParts.push(
        resolved ? `Capacity notice set to "${resolved}"` : "Passenger capacity notice cleared"
      );
    }
    nextCapacity = resolved;
  }

  const nowMs = params.nowMs ?? Date.now();
  const updated: TricycleFareZone = {
    ...existing,
    isActive: nextIsActive,
    subtitle: nextSubtitle,
    ...(nextOrigin !== undefined ? { origin: nextOrigin } : {}),
    ...(nextNightNotice !== undefined ? { nightTripNotice: nextNightNotice } : {}),
    ...(nextCapacity !== undefined ? { passengerCapacityNotice: nextCapacity } : {}),
    updatedAtMs: nowMs
  };
  const nextZones = params.zones.map((z) => (z.id === existing.id ? updated : z));

  const auditEntry: TricycleFareAuditEntry = {
    id: `tfa_${nowMs}_${Math.floor(Math.random() * 1000)}`,
    zoneId: existing.id,
    zoneName: existing.name,
    recordId: `zone_${existing.id}`,
    action: "ZONE_UPDATE",
    destination: existing.name,
    summary: `Updated ${existing.name} settings: ${changeParts.join(" · ") || "Zone metadata saved"}`,
    actor: params.actor,
    createdAtMs: nowMs
  };
  return { ok: true, zone: updated, nextZones, auditEntry };
}
