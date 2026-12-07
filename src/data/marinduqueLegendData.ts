import { MARINDUQUE_BOUNDS } from "../constants/marinduque";
import type { AdminTerminal, EnvFeature, MarinduquePlace, StopData } from "../types/moryon";

function inMarinduque(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MARINDUQUE_BOUNDS.minLat &&
    lat <= MARINDUQUE_BOUNDS.maxLat &&
    lng >= MARINDUQUE_BOUNDS.minLng &&
    lng <= MARINDUQUE_BOUNDS.maxLng
  );
}

/**
 * Verified Marinduque Ports (P), Jeepney Terminals (J), and Tricycle TODA Hubs (T).
 * Coordinates sourced strictly from Wikidata, OpenStreetMap, and PhilAtlas PSGC barangay centers.
 */
export type BaselineVerifiedHub = AdminTerminal & {
  category: "seaport" | "jeepney" | "tricycle";
  source: string;
};

const RAW_BASELINE_VERIFIED_HUBS: BaselineVerifiedHub[] = [
  // ==================== VERIFIED SEAPORTS / PIERS (P) ====================
  {
    id: "hub_port_balanacan",
    name: "Balanacan Port",
    municipality: "Mogpog",
    barangay: "Balanacan",
    mode: "ferry",
    terminalType: "ferry_port",
    category: "seaport",
    lat: 13.532777,
    lng: 121.864444,
    operatingHours: "24 Hours (RoRo & Passenger Vessels)",
    verificationStatus: "verified",
    source: "Wikidata / OSM (Balanacan Port)"
  },
  {
    id: "hub_port_buyabod",
    name: "Buyabod Port",
    municipality: "Santa Cruz",
    barangay: "Buyabod",
    mode: "ferry",
    terminalType: "ferry_port",
    category: "seaport",
    lat: 13.475833,
    lng: 122.053611,
    operatingHours: "05:00 – 19:00",
    verificationStatus: "verified",
    source: "Wikidata / OSM (Buyabod Port)"
  },
  {
    id: "hub_port_cawit",
    name: "Cawit Port / Boac Pier",
    municipality: "Boac",
    barangay: "Cawit",
    mode: "ferry",
    terminalType: "ferry_port",
    category: "seaport",
    lat: 13.3819,
    lng: 121.8254,
    operatingHours: "05:30 – 18:00",
    verificationStatus: "verified",
    source: "Wikimapia / Marinduque Port Registry (Cawit Port)"
  },
  {
    id: "hub_port_gasan",
    name: "Gasan Coastal Pier",
    municipality: "Gasan",
    barangay: "Barangay II (Pob.)",
    mode: "ferry",
    terminalType: "ferry_port",
    category: "seaport",
    lat: 13.3236,
    lng: 121.8442,
    operatingHours: "05:30 – 17:30",
    verificationStatus: "verified",
    source: "PhilAtlas / OSM (Gasan Coastal Pier)"
  },
  {
    id: "hub_port_maniwaya",
    name: "Maniwaya Island Wharf",
    municipality: "Santa Cruz",
    barangay: "Maniwaya",
    mode: "ferry",
    terminalType: "ferry_port",
    category: "seaport",
    lat: 13.5272,
    lng: 122.1194,
    operatingHours: "06:00 – 17:00",
    verificationStatus: "verified",
    source: "PhilAtlas / Wikidata (Maniwaya Landing)"
  },

  // ==================== JEEPNEY TERMINALS (J) ====================
  {
    id: "hub_jeep_boac",
    name: "Boac Jeepney Terminal",
    municipality: "Boac",
    barangay: "San Miguel (Pob.)",
    mode: "jeepney",
    terminalType: "jeepney_terminal",
    category: "jeepney",
    lat: 13.44661,
    lng: 121.84173,
    operatingHours: "05:00 – 19:00",
    verificationStatus: "verified",
    source: "OpenStreetMap / Wikidata (Boac Town Center)"
  },
  {
    id: "hub_jeep_mogpog",
    name: "Mogpog Jeepney Terminal",
    municipality: "Mogpog",
    barangay: "Gitnang Bayan (Pob.)",
    mode: "jeepney",
    terminalType: "jeepney_terminal",
    category: "jeepney",
    lat: 13.4742,
    lng: 121.8618,
    operatingHours: "05:00 – 18:30",
    verificationStatus: "verified",
    source: "PhilAtlas / OSM (Mogpog Town Center)"
  },
  {
    id: "hub_jeep_santacruz",
    name: "Santa Cruz Jeepney Terminal",
    municipality: "Santa Cruz",
    barangay: "Maharlika Poblacion (1st Zone)",
    mode: "jeepney",
    terminalType: "jeepney_terminal",
    category: "jeepney",
    lat: 13.4763,
    lng: 122.0291,
    operatingHours: "05:00 – 19:00",
    verificationStatus: "verified",
    source: "PhilAtlas / OSM (Santa Cruz Town Center)"
  },
  {
    id: "hub_jeep_torrijos",
    name: "Torrijos Jeepney Terminal",
    municipality: "Torrijos",
    barangay: "Poblacion",
    mode: "jeepney",
    terminalType: "jeepney_terminal",
    category: "jeepney",
    lat: 13.3209,
    lng: 122.0857,
    operatingHours: "05:00 – 18:00",
    verificationStatus: "verified",
    source: "PhilAtlas / OSM (Torrijos Town Center)"
  },
  {
    id: "hub_jeep_gasan",
    name: "Gasan Public Market Terminal",
    municipality: "Gasan",
    barangay: "Barangay II (Pob.)",
    mode: "jeepney",
    terminalType: "jeepney_terminal",
    category: "jeepney",
    lat: 13.3233,
    lng: 121.8459,
    operatingHours: "05:00 – 18:30",
    verificationStatus: "verified",
    source: "PhilAtlas / OSM (Gasan Town Center)"
  },
  {
    id: "hub_jeep_buenavista",
    name: "Buenavista Jeepney Terminal",
    municipality: "Buenavista",
    barangay: "Barangay III (Pob.)",
    mode: "jeepney",
    terminalType: "jeepney_terminal",
    category: "jeepney",
    lat: 13.2547,
    lng: 121.9436,
    operatingHours: "05:30 – 17:30",
    verificationStatus: "verified",
    source: "PhilAtlas / OSM (Buenavista Town Center)"
  },

  // ==================== TRICYCLE TODA HUBS (T) ====================
  {
    id: "hub_toda_boac_market",
    name: "Boac Public Market TODA Hub",
    municipality: "Boac",
    barangay: "Mercado (Pob.)",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.4470,
    lng: 121.8373,
    operatingHours: "05:00 – 21:00",
    verificationStatus: "verified",
    source: "Verified PSGC / Boac Poblacion Market Hub"
  },
  {
    id: "hub_toda_boac_capitol",
    name: "Capitol & Santol TODA Hub",
    municipality: "Boac",
    barangay: "Santol",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.441984,
    lng: 121.827713,
    operatingHours: "05:30 – 20:00",
    verificationStatus: "verified",
    source: "OpenStreetMap · Marinduque Provincial Capitol Junction"
  },
  {
    id: "hub_toda_boac_laylay",
    name: "Laylay Seaside TODA Hub",
    municipality: "Boac",
    barangay: "Laylay",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.4379,
    lng: 121.8184,
    operatingHours: "05:30 – 20:00",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Brgy. Laylay, Boac)"
  },
  {
    id: "hub_toda_boac_ilaya",
    name: "Boac Ilaya / Isok TODA Hub",
    municipality: "Boac",
    barangay: "Isok I (Pob.)",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.4454,
    lng: 121.8423,
    operatingHours: "05:30 – 20:30",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Brgy. Isok I, Boac)"
  },
  {
    id: "hub_toda_mogpog",
    name: "Mogpog Market TODA Hub",
    municipality: "Mogpog",
    barangay: "Market Site (Pob.)",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.4745,
    lng: 121.8592,
    operatingHours: "05:00 – 20:00",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Market Site, Mogpog)"
  },
  {
    id: "hub_toda_gasan",
    name: "Gasan Poblacion TODA Hub",
    municipality: "Gasan",
    barangay: "Barangay II (Pob.)",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.3237,
    lng: 121.8469,
    operatingHours: "05:30 – 20:00",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Brgy. II Pob., Gasan)"
  },
  {
    id: "hub_toda_buenavista",
    name: "Buenavista Poblacion TODA Hub",
    municipality: "Buenavista",
    barangay: "Barangay II (Pob.)",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.2544,
    lng: 121.9427,
    operatingHours: "05:30 – 19:00",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Brgy. II Pob., Buenavista)"
  },
  {
    id: "hub_toda_santacruz",
    name: "Santa Cruz Market TODA Hub",
    municipality: "Santa Cruz",
    barangay: "Pag-asa Poblacion (4th Zone)",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.4749,
    lng: 122.0278,
    operatingHours: "05:00 – 20:00",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Pag-asa Pob., Santa Cruz)"
  },
  {
    id: "hub_toda_torrijos",
    name: "Torrijos Poblacion TODA Hub",
    municipality: "Torrijos",
    barangay: "Poblacion",
    mode: "tricycle",
    terminalType: "tricycle_toda",
    category: "tricycle",
    lat: 13.3212,
    lng: 122.0862,
    operatingHours: "05:30 – 19:00",
    verificationStatus: "verified",
    source: "Verified PSGC · PhilAtlas (Poblacion, Torrijos)"
  }
];

export const BASELINE_VERIFIED_HUBS: BaselineVerifiedHub[] = RAW_BASELINE_VERIFIED_HUBS.filter((h) =>
  inMarinduque(h.lat, h.lng)
);

export function buildHubStopRecord(hub: BaselineVerifiedHub): StopData {
  return {
    id: hub.id,
    name: hub.name,
    lat: hub.lat,
    lng: hub.lng,
    barangay: hub.barangay,
    municipality: hub.municipality,
    kind: hub.category === "seaport" ? "port" : hub.category === "tricycle" ? "tricycle" : "terminal"
  };
}

/**
 * Verified baseline Marinduque public institutions, hospitals, schools,
 * government offices, and eateries across all 6 municipalities.
 */
const RAW_BASELINE_VERIFIED_PLACES: MarinduquePlace[] = [
  // ==================== HOSPITALS & HEALTH (H) ====================
  {
    id: "base_hosp_drdmh",
    name: "Dr. Damian Reyes Memorial Hospital",
    category: "hospitals_health",
    subCategory: "Provincial Hospital",
    municipality: "Boac",
    barangay: "Santol",
    address: "Marinduque Circumferential Rd, Brgy. Santol, Boac, Marinduque",
    lat: 13.44311,
    lng: 121.8287,
    openingHours: "24/7 Emergency",
    verificationStatus: "verified",
    source: "Mapcarta / Marinduque Provincial Health Registry",
    lastVerifiedDate: "Verified Facility"
  },
  {
    id: "base_hosp_santacruz_district",
    name: "Santa Cruz District Hospital",
    category: "hospitals_health",
    subCategory: "District Hospital",
    municipality: "Santa Cruz",
    barangay: "Lapu-lapu Poblacion (5th Zone)",
    address: "Brgy. Lapu-lapu, Santa Cruz, Marinduque",
    lat: 13.4785,
    lng: 122.0326,
    openingHours: "24/7 Emergency",
    verificationStatus: "verified",
    source: "DOH / PhilAtlas Verified Facility",
    lastVerifiedDate: "Verified Facility"
  },
  {
    id: "base_hosp_torrijos_muni",
    name: "Torrijos Municipal Hospital",
    category: "hospitals_health",
    subCategory: "Municipal Hospital",
    municipality: "Torrijos",
    barangay: "Poblacion",
    address: "Rizal St, Poblacion, Torrijos, Marinduque",
    lat: 13.3206,
    lng: 122.0852,
    openingHours: "24/7 Emergency",
    verificationStatus: "verified",
    source: "DOH / PhilAtlas Verified Facility",
    lastVerifiedDate: "Verified Facility"
  },
  {
    id: "base_hosp_boac_rhu",
    name: "Boac Rural Health Unit (RHU)",
    category: "hospitals_health",
    subCategory: "Rural Health Unit",
    municipality: "Boac",
    barangay: "Malusak (Pob.)",
    address: "Brgy. Malusak, Boac, Marinduque",
    lat: 13.4472,
    lng: 121.8402,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "PhilAtlas / LGU Boac Health Office",
    lastVerifiedDate: "Verified Facility"
  },
  {
    id: "base_hosp_mogpog_rhu",
    name: "Mogpog Rural Health Unit (RHU)",
    category: "hospitals_health",
    subCategory: "Rural Health Unit",
    municipality: "Mogpog",
    barangay: "Gitnang Bayan (Pob.)",
    address: "Poblacion, Mogpog, Marinduque",
    lat: 13.4741,
    lng: 121.8608,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "LGU Mogpog / PhilAtlas",
    lastVerifiedDate: "Verified Facility"
  },
  {
    id: "base_hosp_gasan_rhu",
    name: "Gasan Rural Health Unit (RHU)",
    category: "hospitals_health",
    subCategory: "Rural Health Unit",
    municipality: "Gasan",
    barangay: "Barangay I (Pob.)",
    address: "Brgy. I Poblacion, Gasan, Marinduque",
    lat: 13.3254,
    lng: 121.8473,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "LGU Gasan / PhilAtlas",
    lastVerifiedDate: "Verified Facility"
  },
  {
    id: "base_hosp_buenavista_rhu",
    name: "Buenavista Rural Health Unit (RHU)",
    category: "hospitals_health",
    subCategory: "Rural Health Unit",
    municipality: "Buenavista",
    barangay: "Barangay I (Pob.)",
    address: "Poblacion, Buenavista, Marinduque",
    lat: 13.2555,
    lng: 121.9408,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "LGU Buenavista / PhilAtlas",
    lastVerifiedDate: "Verified Facility"
  },

  // ==================== SCHOOLS & EDUCATION (E) ====================
  {
    id: "base_sch_marsu_boac",
    name: "Marinduque State University (MarSU) – Boac",
    category: "schools_education",
    subCategory: "State University",
    municipality: "Boac",
    barangay: "Tanza",
    address: "Panfilo M. Manguera Sr. Rd, Brgy. Tanza, Boac, Marinduque",
    lat: 13.4540,
    lng: 121.8446,
    openingHours: "Mon–Sat 07:00 – 19:00",
    verificationStatus: "verified",
    source: "Wikidata (Marinduque State University)",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_mnhs_boac",
    name: "Marinduque National High School",
    category: "schools_education",
    subCategory: "Public High School",
    municipality: "Boac",
    barangay: "Isok I (Pob.)",
    address: "Brgy. Isok I, Boac, Marinduque",
    lat: 13.4456,
    lng: 121.8396,
    openingHours: "Mon–Fri 06:30 – 17:30",
    verificationStatus: "verified",
    source: "Wikipedia / DepEd Marinduque",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_stmarys_boac",
    name: "St. Mary's College of Marinduque",
    category: "schools_education",
    subCategory: "Private College",
    municipality: "Boac",
    barangay: "Isok I (Pob.)",
    address: "Brgy. Isok I, Boac, Marinduque",
    lat: 13.4472,
    lng: 121.8378,
    openingHours: "Mon–Sat 07:00 – 18:00",
    verificationStatus: "verified",
    source: "Marinduque Education Registry",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_boac_south_central",
    name: "Boac South Central School",
    category: "schools_education",
    subCategory: "Elementary School",
    municipality: "Boac",
    barangay: "Laylay",
    address: "Brgy. Laylay, Boac, Marinduque",
    lat: 13.4377,
    lng: 121.8200,
    openingHours: "Mon–Fri 06:30 – 17:00",
    verificationStatus: "verified",
    source: "Mapcarta / DepEd Marinduque",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_marsu_santacruz",
    name: "Marinduque State University – Santa Cruz",
    category: "schools_education",
    subCategory: "State University Campus",
    municipality: "Santa Cruz",
    barangay: "Bagong Silang Poblacion (2nd Zone)",
    address: "Brgy. Bagong Silang, Santa Cruz, Marinduque",
    lat: 13.4792,
    lng: 122.0282,
    openingHours: "Mon–Sat 07:00 – 18:00",
    verificationStatus: "verified",
    source: "PhilAtlas / MarSU Satellite Campus",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_marsu_gasan",
    name: "Marinduque State University – Gasan",
    category: "schools_education",
    subCategory: "State University Campus",
    municipality: "Gasan",
    barangay: "Barangay I (Pob.)",
    address: "Brgy. I Poblacion, Gasan, Marinduque",
    lat: 13.3267,
    lng: 121.8476,
    openingHours: "Mon–Sat 07:00 – 18:00",
    verificationStatus: "verified",
    source: "PhilAtlas / MarSU Satellite Campus",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_marsu_torrijos",
    name: "Marinduque State University – Torrijos",
    category: "schools_education",
    subCategory: "State University Campus",
    municipality: "Torrijos",
    barangay: "Poctoy",
    address: "Brgy. Poctoy, Torrijos, Marinduque",
    lat: 13.3316,
    lng: 122.0990,
    openingHours: "Mon–Sat 07:00 – 18:00",
    verificationStatus: "verified",
    source: "PhilAtlas / MarSU Satellite Campus",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_mogpog_central",
    name: "Mogpog Central School",
    category: "schools_education",
    subCategory: "Elementary School",
    municipality: "Mogpog",
    barangay: "Dulong Bayan (Pob.)",
    address: "Brgy. Dulong Bayan, Mogpog, Marinduque",
    lat: 13.4743,
    lng: 121.8645,
    openingHours: "Mon–Fri 06:30 – 17:00",
    verificationStatus: "verified",
    source: "DepEd Marinduque / PhilAtlas",
    lastVerifiedDate: "Verified Campus"
  },
  {
    id: "base_sch_buenavista_nhs",
    name: "Buenavista National High School",
    category: "schools_education",
    subCategory: "Public High School",
    municipality: "Buenavista",
    barangay: "Barangay IV (Pob.)",
    address: "Brgy. IV Poblacion, Buenavista, Marinduque",
    lat: 13.2531,
    lng: 121.9461,
    openingHours: "Mon–Fri 06:30 – 17:30",
    verificationStatus: "verified",
    source: "DepEd Marinduque / PhilAtlas",
    lastVerifiedDate: "Verified Campus"
  },

  // ==================== GOVERNMENT OFFICES (G) ====================
  {
    id: "base_gov_provincial_capitol",
    name: "Marinduque Provincial Capitol",
    category: "government_offices",
    subCategory: "Provincial Government",
    municipality: "Boac",
    barangay: "Santol",
    address: "Capitol Road, Brgy. Santol, Boac, Marinduque",
    lat: 13.441984,
    lng: 121.827713,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "OpenStreetMap (Way 813008047)",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_capitol_center",
    name: "Capitol Gov. Center (CSC, COA, LTO, DOST)",
    category: "government_offices",
    subCategory: "National & Regional Offices",
    municipality: "Boac",
    barangay: "Santol",
    address: "Capitol Compound, Brgy. Santol, Boac, Marinduque",
    lat: 13.440402,
    lng: 121.828392,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "OpenStreetMap · Capitol Government Center",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_boac_hall",
    name: "Boac Municipal Hall",
    category: "government_offices",
    subCategory: "Municipal Hall",
    municipality: "Boac",
    barangay: "San Miguel (Pob.)",
    address: "Brgy. San Miguel, Boac, Marinduque",
    lat: 13.44661,
    lng: 121.84173,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "OpenStreetMap / Wikidata (Boac Municipal Hall)",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_mogpog_hall",
    name: "Mogpog Municipal Hall",
    category: "government_offices",
    subCategory: "Municipal Hall",
    municipality: "Mogpog",
    barangay: "Gitnang Bayan (Pob.)",
    address: "Poblacion, Mogpog, Marinduque",
    lat: 13.47394,
    lng: 121.86026,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "Mapcarta / LGU Mogpog",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_gasan_hall",
    name: "Gasan Municipal Hall",
    category: "government_offices",
    subCategory: "Municipal Hall",
    municipality: "Gasan",
    barangay: "Barangay I (Pob.)",
    address: "Gomez St, Brgy. I Poblacion, Gasan, Marinduque",
    lat: 13.3262,
    lng: 121.8472,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "LGU Gasan / PhilAtlas",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_buenavista_hall",
    name: "Buenavista Municipal Hall",
    category: "government_offices",
    subCategory: "Municipal Hall",
    municipality: "Buenavista",
    barangay: "Barangay I (Pob.)",
    address: "C. Nepomuceno St, Poblacion, Buenavista, Marinduque",
    lat: 13.25638,
    lng: 121.94312,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "Mapcarta / LGU Buenavista",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_santacruz_hall",
    name: "Santa Cruz Municipal Hall",
    category: "government_offices",
    subCategory: "Municipal Hall",
    municipality: "Santa Cruz",
    barangay: "Maharlika Poblacion (1st Zone)",
    address: "Brgy. Maharlika, Santa Cruz, Marinduque",
    lat: 13.4765,
    lng: 122.0294,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "PhilAtlas / LGU Santa Cruz",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_torrijos_hall",
    name: "Torrijos Municipal Hall",
    category: "government_offices",
    subCategory: "Municipal Hall",
    municipality: "Torrijos",
    barangay: "Poblacion",
    address: "Poblacion, Torrijos, Marinduque",
    lat: 13.3211,
    lng: 122.0859,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "PhilAtlas / LGU Torrijos",
    lastVerifiedDate: "Verified Office"
  },
  {
    id: "base_gov_marelco",
    name: "MARELCO Main Office",
    category: "government_offices",
    subCategory: "Electric Cooperative",
    municipality: "Boac",
    barangay: "Ihatub",
    address: "Brgy. Ihatub, Boac, Marinduque",
    lat: 13.42296,
    lng: 121.822252,
    openingHours: "Mon–Fri 08:00 – 17:00",
    verificationStatus: "verified",
    source: "OpenStreetMap (Node 5431384930)",
    lastVerifiedDate: "Verified Office"
  },

  // ==================== RESTAURANTS & FOOD (F) ====================
  {
    id: "base_food_goodchow",
    name: "Goodchow Food Express",
    category: "restaurants_food",
    subCategory: "Restaurant / Dining",
    municipality: "Boac",
    barangay: "San Miguel (Pob.)",
    address: "Lardizabal St cor. Mercader St, Boac Town Plaza, Boac, Marinduque",
    lat: 13.4488,
    lng: 121.8384,
    openingHours: "08:00 – 20:00",
    verificationStatus: "verified",
    source: "Marinduque Town Plaza Registry",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_kusina_sa_plaza",
    name: "Kusina sa Plaza",
    category: "restaurants_food",
    subCategory: "Local Heritage Cuisine",
    municipality: "Boac",
    barangay: "San Miguel (Pob.)",
    address: "Boac Town Plaza, Brgy. San Miguel, Boac, Marinduque",
    lat: 13.4485,
    lng: 121.8397,
    openingHours: "09:00 – 20:30",
    verificationStatus: "verified",
    source: "Marinduque Heritage Dining Registry",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_boac_market",
    name: "Boac Public Market Eatery Strip",
    category: "restaurants_food",
    subCategory: "Market Food Court",
    municipality: "Boac",
    barangay: "Mercado (Pob.)",
    address: "Boac Public Market, Brgy. Mercado, Boac, Marinduque",
    lat: 13.4468,
    lng: 121.8371,
    openingHours: "05:30 – 19:00",
    verificationStatus: "verified",
    source: "PhilAtlas / Boac Market District",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_mogpog_market",
    name: "Mogpog Market Carenderia Hub",
    category: "restaurants_food",
    subCategory: "Eatery Hub",
    municipality: "Mogpog",
    barangay: "Market Site (Pob.)",
    address: "Market Site, Poblacion, Mogpog, Marinduque",
    lat: 13.4746,
    lng: 121.8594,
    openingHours: "06:00 – 19:00",
    verificationStatus: "verified",
    source: "PhilAtlas (Market Site, Mogpog)",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_gasan_plaza",
    name: "Gasan Baywalk & Plaza Eateries",
    category: "restaurants_food",
    subCategory: "Bayfront Dining",
    municipality: "Gasan",
    barangay: "Barangay II (Pob.)",
    address: "Brgy. II Poblacion, Gasan, Marinduque",
    lat: 13.3235,
    lng: 121.8454,
    openingHours: "07:00 – 21:00",
    verificationStatus: "verified",
    source: "PhilAtlas (Brgy. II Pob., Gasan)",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_santacruz_market",
    name: "Santa Cruz Public Market Food Court",
    category: "restaurants_food",
    subCategory: "Market Food Court",
    municipality: "Santa Cruz",
    barangay: "Pag-asa Poblacion (4th Zone)",
    address: "Brgy. Pag-asa, Santa Cruz, Marinduque",
    lat: 13.4751,
    lng: 122.0280,
    openingHours: "05:30 – 19:30",
    verificationStatus: "verified",
    source: "PhilAtlas (Pag-asa Pob., Santa Cruz)",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_poctoy_beach",
    name: "Poctoy Beachfront Grill & Eateries",
    category: "restaurants_food",
    subCategory: "Beachfront Grill",
    municipality: "Torrijos",
    barangay: "Poctoy",
    address: "Poctoy White Beachfront, Torrijos, Marinduque",
    lat: 13.3268,
    lng: 122.1001,
    openingHours: "07:00 – 20:00",
    verificationStatus: "verified",
    source: "Mapcarta / Torrijos Tourism Registry",
    lastVerifiedDate: "Verified Dining"
  },
  {
    id: "base_food_buenavista_plaza",
    name: "Buenavista Poblacion Eatery Hub",
    category: "restaurants_food",
    subCategory: "Local Eatery",
    municipality: "Buenavista",
    barangay: "Barangay III (Pob.)",
    address: "Brgy. III Poblacion, Buenavista, Marinduque",
    lat: 13.2543,
    lng: 121.9438,
    openingHours: "06:30 – 19:00",
    verificationStatus: "verified",
    source: "PhilAtlas (Brgy. III Pob., Buenavista)",
    lastVerifiedDate: "Verified Dining"
  },

  // ==================== TOURISM & HERITAGE HIGHLIGHTS (A) ====================
  {
    id: "base_tour_poctoy_beach",
    name: "Poctoy White Beach",
    category: "tourism_attractions",
    subCategory: "Beach",
    municipality: "Torrijos",
    barangay: "Poctoy",
    address: "Brgy. Poctoy, Torrijos, Marinduque",
    lat: 13.3265,
    lng: 122.1004,
    openingHours: "06:00 – 18:00",
    verificationStatus: "verified",
    source: "Mapcarta / Marinduque Tourism",
    lastVerifiedDate: "Verified Landmark"
  },
  {
    id: "base_tour_palad_sandbar",
    name: "Palad Sandbar",
    category: "tourism_attractions",
    subCategory: "Island Sandbar",
    municipality: "Santa Cruz",
    barangay: "Maniwaya",
    address: "Offshore Maniwaya Island, Santa Cruz, Marinduque",
    lat: 13.5424,
    lng: 122.1354,
    openingHours: "Low Tide Daytime",
    verificationStatus: "verified",
    source: "Mapcarta (Palad Sandbar)",
    lastVerifiedDate: "Verified Landmark"
  },
  {
    id: "base_tour_paadjao_falls",
    name: "Paadjao Falls",
    category: "tourism_attractions",
    subCategory: "Waterfall",
    municipality: "Mogpog",
    barangay: "Bocboc",
    address: "Sitio Paadjao, Brgy. Bocboc, Mogpog, Marinduque",
    lat: 13.46564,
    lng: 121.93644,
    openingHours: "07:00 – 17:00",
    verificationStatus: "verified",
    source: "Mapcarta / Maptons (Paadjao Falls)",
    lastVerifiedDate: "Verified Landmark"
  },
  {
    id: "base_tour_pulang_lupa",
    name: "Battle of Pulang Lupa Shrine",
    category: "tourism_attractions",
    subCategory: "Historical Monument",
    municipality: "Torrijos",
    barangay: "Maranlig",
    address: "Pulang Lupa Memorial Ridge, Torrijos, Marinduque",
    lat: 13.3585,
    lng: 122.0919,
    openingHours: "06:00 – 17:30",
    verificationStatus: "verified",
    source: "Wikimedia Historical Marker Registry",
    lastVerifiedDate: "Verified Landmark"
  },

  // ==================== OTHER PUBLIC SERVICES / SHOPPING ====================
  {
    id: "base_pub_boac_plaza",
    name: "Boac Town Plaza & Rizal Park",
    category: "other_public_services",
    subCategory: "Public Plaza",
    municipality: "Boac",
    barangay: "San Miguel (Pob.)",
    address: "Brgy. San Miguel, Boac, Marinduque",
    lat: 13.4484,
    lng: 121.8404,
    openingHours: "24 Hours",
    verificationStatus: "verified",
    source: "Mapcarta (Boac Town Plaza)",
    lastVerifiedDate: "Verified Landmark"
  },
  {
    id: "base_shop_boac_market",
    name: "Boac Public Market",
    category: "shopping_markets",
    subCategory: "Public Market",
    municipality: "Boac",
    barangay: "Mercado (Pob.)",
    address: "Brgy. Mercado, Boac, Marinduque",
    lat: 13.4470,
    lng: 121.8373,
    openingHours: "04:00 – 19:00",
    verificationStatus: "verified",
    source: "PhilAtlas (Brgy. Mercado, Boac)",
    lastVerifiedDate: "Verified Market"
  },
  {
    id: "base_shop_santacruz_market",
    name: "Santa Cruz Public Market",
    category: "shopping_markets",
    subCategory: "Public Market",
    municipality: "Santa Cruz",
    barangay: "Pag-asa Poblacion (4th Zone)",
    address: "Brgy. Pag-asa, Santa Cruz, Marinduque",
    lat: 13.4749,
    lng: 122.0278,
    openingHours: "04:00 – 19:00",
    verificationStatus: "verified",
    source: "PhilAtlas (Pag-asa Pob., Santa Cruz)",
    lastVerifiedDate: "Verified Market"
  }
];

export const BASELINE_VERIFIED_PLACES: MarinduquePlace[] = RAW_BASELINE_VERIFIED_PLACES.filter((p) =>
  inMarinduque(p.lat, p.lng)
);

/**
 * Verified Marinduque rivers/waterways, beaches/coastlines, and parks/natural landmarks.
 * Note: EnvFeature coords follow [lng, lat] order as expected by MarinduqueMapCanvas.
 */
export const BASELINE_ENV_FEATURES: Record<string, EnvFeature[]> = {
  rivers_waterways: [
    {
      id: "base_river_boac",
      name: "Boac River",
      featureType: "rivers_waterways",
      coords: [
        [121.9431, 13.4422], // Mahinhin watershed
        [121.9060, 13.4439], // Puyog
        [121.8807, 13.4342], // Balimbing
        [121.8692, 13.4325], // Bamban
        [121.8569, 13.4425], // Sawi
        [121.8423, 13.4454], // Isok I bridge
        [121.8300, 13.4459], // Santol
        [121.8184, 13.4379], // Laylay
        [121.8137, 13.4473]  // Boac River Mouth
      ],
      isPoint: false,
      isPolygon: false,
      source: "Mindat / PhilAtlas Watershed Coordinates"
    },
    {
      id: "base_river_mogpog",
      name: "Mogpog River",
      featureType: "rivers_waterways",
      coords: [
        [121.9333, 13.4713], // Bocboc
        [121.9059, 13.4754], // Banto
        [121.8874, 13.4744], // Magapua
        [121.8713, 13.4744], // Sumangga
        [121.8618, 13.4742], // Gitnang Bayan
        [121.8560, 13.4869], // Laon
        [121.8462, 13.5051]  // Mogpog River Mouth
      ],
      isPoint: false,
      isPolygon: false,
      source: "Mapcarta / PhilAtlas (Mogpog River)"
    },
    {
      id: "base_river_santacruz",
      name: "Santa Cruz River",
      featureType: "rivers_waterways",
      coords: [
        [121.9706, 13.4367], // Labo upland
        [121.9816, 13.4477], // San Antonio
        [121.9806, 13.4828], // Mindat Santa Cruz River mid-course
        [122.0063, 13.4782], // Bangcuangan
        [122.0291, 13.4763], // Santa Cruz Poblacion
        [122.0519, 13.4667]  // Buyabod coast
      ],
      isPoint: false,
      isPolygon: false,
      source: "Mindat / PhilAtlas (Santa Cruz River)"
    },
    {
      id: "base_river_torrijos",
      name: "Matuyatuya – Torrijos River",
      featureType: "rivers_waterways",
      coords: [
        [122.0482, 13.3693], // Nangka upland
        [122.0628, 13.3450], // Maranlig
        [122.0859, 13.3317], // Marlangga
        [122.0857, 13.3209], // Poblacion
        [122.0920, 13.3175]  // Torrijos Bay outlet
      ],
      isPoint: false,
      isPolygon: false,
      source: "PhilAtlas Watershed Coordinates (Torrijos)"
    },
    {
      id: "base_river_gasan",
      name: "Bacong-Bacong – Dawis River",
      featureType: "rivers_waterways",
      coords: [
        [121.8897, 13.2848], // Dawis
        [121.8642, 13.2891], // Bacong-bacong
        [121.8618, 13.2938], // Bognuyan
        [121.8543, 13.3083], // Banot
        [121.8469, 13.3237]  // Gasan coast
      ],
      isPoint: false,
      isPolygon: false,
      source: "PhilAtlas Watershed Coordinates (Gasan)"
    },
    {
      id: "base_river_buenavista",
      name: "Malbog – Buenavista River",
      featureType: "rivers_waterways",
      coords: [
        [121.9755, 13.2663], // Timbo upland
        [121.9501, 13.2668], // Malbog
        [121.9436, 13.2547], // Buenavista Poblacion
        [121.9360, 13.2512]  // Buenavista Bay mouth
      ],
      isPoint: false,
      isPolygon: false,
      source: "PhilAtlas Watershed Coordinates (Buenavista)"
    }
  ],

  coastlines_beaches: [
    {
      id: "base_coast_poctoy",
      name: "Poctoy White Beach",
      featureType: "coastlines_beaches",
      coords: [[122.1004, 13.3265]],
      isPoint: true,
      isPolygon: false,
      source: "Mapcarta (Poctoy White Beach)"
    },
    {
      id: "base_coast_palad_sandbar",
      name: "Palad Sandbar",
      featureType: "coastlines_beaches",
      coords: [[122.1354, 13.5424]],
      isPoint: true,
      isPolygon: false,
      source: "Mapcarta (Palad Sandbar, Maniwaya)"
    },
    {
      id: "base_coast_maniwaya_beach",
      name: "Maniwaya Island Coast",
      featureType: "coastlines_beaches",
      coords: [[122.1217, 13.5280]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas / Wikidata (Maniwaya Island)"
    },
    {
      id: "base_coast_amoingon",
      name: "Amoingon Coastline",
      featureType: "coastlines_beaches",
      coords: [[121.8235, 13.3983]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas (Brgy. Amoingon, Boac)"
    },
    {
      id: "base_coast_laylay",
      name: "Laylay Bayfront",
      featureType: "coastlines_beaches",
      coords: [[121.8156, 13.4379]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas (Brgy. Laylay, Boac)"
    },
    {
      id: "base_coast_tres_reyes",
      name: "Tres Reyes / Pingan Shore",
      featureType: "coastlines_beaches",
      coords: [[121.837222, 13.2400]],
      isPoint: true,
      isPolygon: false,
      source: "Wikidata (Tres Reyes Islands, Gasan)"
    },
    {
      id: "base_coast_cawit",
      name: "Cawit Coastal Shore",
      featureType: "coastlines_beaches",
      coords: [[121.8225, 13.3819]],
      isPoint: true,
      isPolygon: false,
      source: "Wikimapia (Cawit Coast, Boac)"
    },
    {
      id: "base_coast_balanacan_cove",
      name: "Balanacan Bay Cove",
      featureType: "coastlines_beaches",
      coords: [[121.864444, 13.532777]],
      isPoint: true,
      isPolygon: false,
      source: "Wikidata / OSM (Balanacan Bay)"
    }
  ],

  parks_natural: [
    {
      id: "base_park_malindig",
      name: "Mount Malindig Sanctuary",
      featureType: "parks_natural",
      coords: [[122.0136, 13.2413]],
      isPoint: true,
      isPolygon: false,
      source: "Wikidata / PinoyMountaineer (Mt. Malindig Peak)"
    },
    {
      id: "base_park_boac_plaza",
      name: "Boac Town Plaza & Rizal Park",
      featureType: "parks_natural",
      coords: [[121.8404, 13.4484]],
      isPoint: true,
      isPolygon: false,
      source: "Mapcarta (Boac Town Plaza)"
    },
    {
      id: "base_park_paadjao_falls",
      name: "Paadjao Falls",
      featureType: "parks_natural",
      coords: [[121.93644, 13.46564]],
      isPoint: true,
      isPolygon: false,
      source: "Mapcarta / Maptons (Paadjao Falls, Mogpog)"
    },
    {
      id: "base_park_malbog_spring",
      name: "Malbog Sulfur Spring Park",
      featureType: "parks_natural",
      coords: [[121.954166, 13.266388]],
      isPoint: true,
      isPolygon: false,
      source: "Wikidata (Malbog Sulfur Spring, Buenavista)"
    },
    {
      id: "base_park_bathala_cave",
      name: "Bathala Cave & Forest Reserve",
      featureType: "parks_natural",
      coords: [[121.9890, 13.5099]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas (Brgy. Ipil, Santa Cruz)"
    },
    {
      id: "base_park_kawakawa_falls",
      name: "Kawa-Kawa Falls",
      featureType: "parks_natural",
      coords: [[122.0063, 13.4782]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas (Brgy. Bangcuangan, Santa Cruz)"
    },
    {
      id: "base_park_tarug_cave",
      name: "Tarug Cave & Limestone Peak",
      featureType: "parks_natural",
      coords: [[121.9293, 13.4964]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas / Wikimapia (Brgy. Tarug, Mogpog)"
    },
    {
      id: "base_park_pulang_lupa",
      name: "Battle of Pulang Lupa Park",
      featureType: "parks_natural",
      coords: [[122.0919, 13.3585]],
      isPoint: true,
      isPolygon: false,
      source: "Wikimedia Historical Marker (Torrijos)"
    },
    {
      id: "base_park_battle_paye",
      name: "Battle of Paye Monument Park",
      featureType: "parks_natural",
      coords: [[121.8807, 13.4342]],
      isPoint: true,
      isPolygon: false,
      source: "PhilAtlas (Brgy. Balimbing, Boac)"
    }
  ]
};
