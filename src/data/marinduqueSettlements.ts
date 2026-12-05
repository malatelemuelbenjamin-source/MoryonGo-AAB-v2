import { MARINDUQUE_BOUNDS, MUNI_CENTERS } from "../constants/marinduque";
import type { IslandSettlement, MunicipalityData, StopData } from "../types/moryon";
import { haversineKm, normalizeSearchToken } from "../utils/geoMath";

export interface SeedSettlement {
  name: string;
  kind: IslandSettlement["kind"];
  municipality: string;
  lat: number;
  lng: number;
}

/**
 * Complete verified baseline coordinates for all 218 PSGC barangays across all 6 municipalities
 * of Marinduque (Boac: 61, Buenavista: 15, Gasan: 25, Mogpog: 37, Santa Cruz: 55, Torrijos: 25).
 * Sourced from PhilAtlas geographic centroid profiles (WGS84 decimal degrees).
 * Live OpenStreetMap Overpass settlements enrich polygon footprints and only override
 * centroids when strictly within Marinduque and consistent with the verified barangay location.
 */
export const BASELINE_MARINDUQUE_SETTLEMENTS: SeedSettlement[] = [
  // ==================== BOAC (61 barangays) ====================
  { name: "Agot", kind: "barangay", municipality: "Boac", lat: 13.4503, lng: 121.8600 },
  { name: "Agumaymayan", kind: "barangay", municipality: "Boac", lat: 13.4403, lng: 121.8881 },
  { name: "Amoingon", kind: "barangay", municipality: "Boac", lat: 13.3983, lng: 121.8266 },
  { name: "Apitong", kind: "barangay", municipality: "Boac", lat: 13.4563, lng: 121.8612 },
  { name: "Balagasan", kind: "barangay", municipality: "Boac", lat: 13.4213, lng: 121.8848 },
  { name: "Balaring", kind: "barangay", municipality: "Boac", lat: 13.4142, lng: 121.8230 },
  { name: "Balimbing", kind: "barangay", municipality: "Boac", lat: 13.4342, lng: 121.8807 },
  { name: "Balogo", kind: "barangay", municipality: "Boac", lat: 13.4645, lng: 121.8283 },
  { name: "Bamban", kind: "barangay", municipality: "Boac", lat: 13.4325, lng: 121.8692 },
  { name: "Bangbangalon", kind: "barangay", municipality: "Boac", lat: 13.4423, lng: 121.8258 },
  { name: "Bantad", kind: "barangay", municipality: "Boac", lat: 13.4614, lng: 121.8507 },
  { name: "Bantay", kind: "barangay", municipality: "Boac", lat: 13.4256, lng: 121.9002 },
  { name: "Bayuti", kind: "barangay", municipality: "Boac", lat: 13.3344, lng: 121.9477 },
  { name: "Binunga", kind: "barangay", municipality: "Boac", lat: 13.3993, lng: 121.9112 },
  { name: "Boi", kind: "barangay", municipality: "Boac", lat: 13.3645, lng: 121.9367 },
  { name: "Boton", kind: "barangay", municipality: "Boac", lat: 13.4424, lng: 121.8674 },
  { name: "Buliasnin", kind: "barangay", municipality: "Boac", lat: 13.4700, lng: 121.8357 },
  { name: "Bunganay", kind: "barangay", municipality: "Boac", lat: 13.3909, lng: 121.8270 },
  { name: "Caganhao", kind: "barangay", municipality: "Boac", lat: 13.4087, lng: 121.8245 },
  { name: "Canat", kind: "barangay", municipality: "Boac", lat: 13.3808, lng: 121.9296 },
  { name: "Catubugan", kind: "barangay", municipality: "Boac", lat: 13.4236, lng: 121.8769 },
  { name: "Cawit", kind: "barangay", municipality: "Boac", lat: 13.3820, lng: 121.8250 },
  { name: "Daig", kind: "barangay", municipality: "Boac", lat: 13.4427, lng: 121.8485 },
  { name: "Daypay", kind: "barangay", municipality: "Boac", lat: 13.4521, lng: 121.8540 },
  { name: "Duyay", kind: "barangay", municipality: "Boac", lat: 13.3733, lng: 121.8745 },
  { name: "Hinapulan", kind: "barangay", municipality: "Boac", lat: 13.4119, lng: 121.9470 },
  { name: "Ihatub", kind: "barangay", municipality: "Boac", lat: 13.4251, lng: 121.8219 },
  { name: "Isok I (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4454, lng: 121.8423 },
  { name: "Isok II Poblacion (Kalamias)", kind: "barangay", municipality: "Boac", lat: 13.4417, lng: 121.8388 },
  { name: "Laylay", kind: "barangay", municipality: "Boac", lat: 13.4379, lng: 121.8184 },
  { name: "Lupac", kind: "barangay", municipality: "Boac", lat: 13.4562, lng: 121.8250 },
  { name: "Mahinhin", kind: "barangay", municipality: "Boac", lat: 13.4422, lng: 121.9431 },
  { name: "Mainit", kind: "barangay", municipality: "Boac", lat: 13.4148, lng: 121.8966 },
  { name: "Malbog", kind: "barangay", municipality: "Boac", lat: 13.4258, lng: 121.8556 },
  { name: "Maligaya", kind: "barangay", municipality: "Boac", lat: 13.4766, lng: 121.8406 },
  { name: "Malusak (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4472, lng: 121.8402 },
  { name: "Mansiwat", kind: "barangay", municipality: "Boac", lat: 13.4296, lng: 121.8466 },
  { name: "Mataas na Bayan (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4486, lng: 121.8426 },
  { name: "Maybo", kind: "barangay", municipality: "Boac", lat: 13.4192, lng: 121.8545 },
  { name: "Mercado (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4470, lng: 121.8373 },
  { name: "Murallon (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4491, lng: 121.8378 },
  { name: "Ogbac", kind: "barangay", municipality: "Boac", lat: 13.4164, lng: 121.9033 },
  { name: "Pawa", kind: "barangay", municipality: "Boac", lat: 13.4519, lng: 121.8786 },
  { name: "Pili", kind: "barangay", municipality: "Boac", lat: 13.4643, lng: 121.8224 },
  { name: "Poctoy", kind: "barangay", municipality: "Boac", lat: 13.4326, lng: 121.8593 },
  { name: "Poras", kind: "barangay", municipality: "Boac", lat: 13.4580, lng: 121.8316 },
  { name: "Puting Buhangin", kind: "barangay", municipality: "Boac", lat: 13.4457, lng: 121.9593 },
  { name: "Puyog", kind: "barangay", municipality: "Boac", lat: 13.4439, lng: 121.9060 },
  { name: "Sabong", kind: "barangay", municipality: "Boac", lat: 13.3329, lng: 121.9745 },
  { name: "San Miguel (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4488, lng: 121.8400 },
  { name: "Santol", kind: "barangay", municipality: "Boac", lat: 13.4459, lng: 121.8300 },
  { name: "Sawi", kind: "barangay", municipality: "Boac", lat: 13.4425, lng: 121.8569 },
  { name: "Tabi", kind: "barangay", municipality: "Boac", lat: 13.4551, lng: 121.8370 },
  { name: "Tabigue", kind: "barangay", municipality: "Boac", lat: 13.4531, lng: 121.8225 },
  { name: "Tagwak", kind: "barangay", municipality: "Boac", lat: 13.4444, lng: 121.8754 },
  { name: "Tambunan", kind: "barangay", municipality: "Boac", lat: 13.3076, lng: 121.9867 },
  { name: "Tampus (Pob.)", kind: "barangay", municipality: "Boac", lat: 13.4474, lng: 121.8478 },
  { name: "Tanza", kind: "barangay", municipality: "Boac", lat: 13.4567, lng: 121.8435 },
  { name: "Tugos", kind: "barangay", municipality: "Boac", lat: 13.3817, lng: 121.8601 },
  { name: "Tumagabok", kind: "barangay", municipality: "Boac", lat: 13.3593, lng: 121.9975 },
  { name: "Tumapon", kind: "barangay", municipality: "Boac", lat: 13.4323, lng: 121.8539 },

  // ==================== BUENAVISTA (15 barangays) ====================
  { name: "Bagacay", kind: "barangay", municipality: "Buenavista", lat: 13.2507, lng: 121.9735 },
  { name: "Bagtingon", kind: "barangay", municipality: "Buenavista", lat: 13.2872, lng: 121.9376 },
  { name: "Barangay I (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2555, lng: 121.9408 },
  { name: "Barangay II (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2544, lng: 121.9427 },
  { name: "Barangay III (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2542, lng: 121.9439 },
  { name: "Barangay IV (Pob.)", kind: "barangay", municipality: "Buenavista", lat: 13.2531, lng: 121.9461 },
  { name: "Bicas-bicas", kind: "barangay", municipality: "Buenavista", lat: 13.2397, lng: 121.9751 },
  { name: "Caigangan", kind: "barangay", municipality: "Buenavista", lat: 13.2585, lng: 121.9312 },
  { name: "Daykitin", kind: "barangay", municipality: "Buenavista", lat: 13.2709, lng: 121.9116 },
  { name: "Libas", kind: "barangay", municipality: "Buenavista", lat: 13.2424, lng: 121.9551 },
  { name: "Malbog", kind: "barangay", municipality: "Buenavista", lat: 13.2668, lng: 121.9501 },
  { name: "Sihi", kind: "barangay", municipality: "Buenavista", lat: 13.2650, lng: 121.9973 },
  { name: "Timbo (Sanggulong)", kind: "barangay", municipality: "Buenavista", lat: 13.2663, lng: 121.9755 },
  { name: "Tungib-Lipata", kind: "barangay", municipality: "Buenavista", lat: 13.2055, lng: 122.0000 },
  { name: "Yook", kind: "barangay", municipality: "Buenavista", lat: 13.2207, lng: 121.9685 },

  // ==================== GASAN (25 barangays) ====================
  { name: "Antipolo", kind: "barangay", municipality: "Gasan", lat: 13.2748, lng: 121.9032 },
  { name: "Bachao Ibaba", kind: "barangay", municipality: "Gasan", lat: 13.2986, lng: 121.8591 },
  { name: "Bachao Ilaya", kind: "barangay", municipality: "Gasan", lat: 13.3070, lng: 121.8721 },
  { name: "Bacong-bacong", kind: "barangay", municipality: "Gasan", lat: 13.2891, lng: 121.8642 },
  { name: "Bahi", kind: "barangay", municipality: "Gasan", lat: 13.3710, lng: 121.8360 },
  { name: "Bangbang", kind: "barangay", municipality: "Gasan", lat: 13.3409, lng: 121.8355 },
  { name: "Banot", kind: "barangay", municipality: "Gasan", lat: 13.3083, lng: 121.8543 },
  { name: "Banuyo", kind: "barangay", municipality: "Gasan", lat: 13.2754, lng: 121.8933 },
  { name: "Barangay I (Pob.)", kind: "barangay", municipality: "Gasan", lat: 13.3267, lng: 121.8476 },
  { name: "Barangay II (Pob.)", kind: "barangay", municipality: "Gasan", lat: 13.3237, lng: 121.8469 },
  { name: "Barangay III (Pob.)", kind: "barangay", municipality: "Gasan", lat: 13.3211, lng: 121.8471 },
  { name: "Bognuyan", kind: "barangay", municipality: "Gasan", lat: 13.2938, lng: 121.8618 },
  { name: "Cabugao", kind: "barangay", municipality: "Gasan", lat: 13.3529, lng: 121.8408 },
  { name: "Dawis", kind: "barangay", municipality: "Gasan", lat: 13.2848, lng: 121.8897 },
  { name: "Dili", kind: "barangay", municipality: "Gasan", lat: 13.3283, lng: 121.8458 },
  { name: "Libtangin", kind: "barangay", municipality: "Gasan", lat: 13.3473, lng: 121.8329 },
  { name: "Mahunig", kind: "barangay", municipality: "Gasan", lat: 13.3148, lng: 121.8519 },
  { name: "Mangiliol", kind: "barangay", municipality: "Gasan", lat: 13.3540, lng: 121.8348 },
  { name: "Masiga", kind: "barangay", municipality: "Gasan", lat: 13.3586, lng: 121.8283 },
  { name: "Matandang Gasan", kind: "barangay", municipality: "Gasan", lat: 13.3221, lng: 121.8567 },
  { name: "Pangi", kind: "barangay", municipality: "Gasan", lat: 13.3392, lng: 121.8428 },
  { name: "Pingan", kind: "barangay", municipality: "Gasan", lat: 13.2810, lng: 121.8791 },
  { name: "Tabionan", kind: "barangay", municipality: "Gasan", lat: 13.3204, lng: 121.8994 },
  { name: "Tapuyan", kind: "barangay", municipality: "Gasan", lat: 13.3664, lng: 121.8522 },
  { name: "Tiguion", kind: "barangay", municipality: "Gasan", lat: 13.3349, lng: 121.8607 },

  // ==================== MOGPOG (37 barangays) ====================
  { name: "Anapog-Sibucao", kind: "barangay", municipality: "Mogpog", lat: 13.4688, lng: 121.8570 },
  { name: "Argao", kind: "barangay", municipality: "Mogpog", lat: 13.5515, lng: 121.8661 },
  { name: "Balanacan", kind: "barangay", municipality: "Mogpog", lat: 13.5283, lng: 121.8681 },
  { name: "Banto", kind: "barangay", municipality: "Mogpog", lat: 13.4754, lng: 121.9059 },
  { name: "Bintakay", kind: "barangay", municipality: "Mogpog", lat: 13.4976, lng: 121.8762 },
  { name: "Bocboc", kind: "barangay", municipality: "Mogpog", lat: 13.4713, lng: 121.9333 },
  { name: "Butansapa", kind: "barangay", municipality: "Mogpog", lat: 13.4783, lng: 121.9138 },
  { name: "Candahon", kind: "barangay", municipality: "Mogpog", lat: 13.4820, lng: 121.8669 },
  { name: "Capayang", kind: "barangay", municipality: "Mogpog", lat: 13.5019, lng: 121.8566 },
  { name: "Danao", kind: "barangay", municipality: "Mogpog", lat: 13.4649, lng: 121.8658 },
  { name: "Dulong Bayan (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4743, lng: 121.8645 },
  { name: "Gitnang Bayan (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4742, lng: 121.8618 },
  { name: "Guisian", kind: "barangay", municipality: "Mogpog", lat: 13.5482, lng: 121.8892 },
  { name: "Hinadharan", kind: "barangay", municipality: "Mogpog", lat: 13.5155, lng: 121.9269 },
  { name: "Hinanggayon", kind: "barangay", municipality: "Mogpog", lat: 13.5562, lng: 121.8606 },
  { name: "Ino", kind: "barangay", municipality: "Mogpog", lat: 13.5076, lng: 121.8554 },
  { name: "Janagdong", kind: "barangay", municipality: "Mogpog", lat: 13.4745, lng: 121.8460 },
  { name: "Lamesa", kind: "barangay", municipality: "Mogpog", lat: 13.4898, lng: 121.9518 },
  { name: "Laon", kind: "barangay", municipality: "Mogpog", lat: 13.4869, lng: 121.8560 },
  { name: "Magapua", kind: "barangay", municipality: "Mogpog", lat: 13.4744, lng: 121.8874 },
  { name: "Malayak", kind: "barangay", municipality: "Mogpog", lat: 13.4594, lng: 121.9092 },
  { name: "Malusak", kind: "barangay", municipality: "Mogpog", lat: 13.4752, lng: 121.9005 },
  { name: "Mampaitan", kind: "barangay", municipality: "Mogpog", lat: 13.4569, lng: 121.8856 },
  { name: "Mangyan-Mababad", kind: "barangay", municipality: "Mogpog", lat: 13.4764, lng: 121.8810 },
  { name: "Market Site (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4745, lng: 121.8592 },
  { name: "Mataas na Bayan", kind: "barangay", municipality: "Mogpog", lat: 13.4701, lng: 121.8637 },
  { name: "Mendez", kind: "barangay", municipality: "Mogpog", lat: 13.5069, lng: 121.9072 },
  { name: "Nangka I", kind: "barangay", municipality: "Mogpog", lat: 13.4777, lng: 121.8572 },
  { name: "Nangka II", kind: "barangay", municipality: "Mogpog", lat: 13.4795, lng: 121.8504 },
  { name: "Paye", kind: "barangay", municipality: "Mogpog", lat: 13.5321, lng: 121.8986 },
  { name: "Pili", kind: "barangay", municipality: "Mogpog", lat: 13.4893, lng: 121.9016 },
  { name: "Puting Buhangin", kind: "barangay", municipality: "Mogpog", lat: 13.4560, lng: 121.9531 },
  { name: "Sayao", kind: "barangay", municipality: "Mogpog", lat: 13.5231, lng: 121.9182 },
  { name: "Silangan", kind: "barangay", municipality: "Mogpog", lat: 13.5640, lng: 121.8602 },
  { name: "Sumangga", kind: "barangay", municipality: "Mogpog", lat: 13.4744, lng: 121.8713 },
  { name: "Tarug", kind: "barangay", municipality: "Mogpog", lat: 13.4964, lng: 121.9293 },
  { name: "Villa Mendez (Pob.)", kind: "barangay", municipality: "Mogpog", lat: 13.4766, lng: 121.8612 },

  // ==================== SANTA CRUZ (55 barangays) ====================
  { name: "Alobo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4766, lng: 122.0960 },
  { name: "Angas", kind: "barangay", municipality: "Santa Cruz", lat: 13.4379, lng: 122.1075 },
  { name: "Aturan", kind: "barangay", municipality: "Santa Cruz", lat: 13.4906, lng: 121.9928 },
  { name: "Bagong Silang Poblacion (2nd Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4792, lng: 122.0282 },
  { name: "Baguidbirin", kind: "barangay", municipality: "Santa Cruz", lat: 13.4520, lng: 122.0469 },
  { name: "Baliis", kind: "barangay", municipality: "Santa Cruz", lat: 13.4985, lng: 122.0123 },
  { name: "Balogo", kind: "barangay", municipality: "Santa Cruz", lat: 13.5011, lng: 122.0456 },
  { name: "Banahaw Poblacion (3rd Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4768, lng: 122.0249 },
  { name: "Bangcuangan", kind: "barangay", municipality: "Santa Cruz", lat: 13.4782, lng: 122.0063 },
  { name: "Banogbog", kind: "barangay", municipality: "Santa Cruz", lat: 13.4360, lng: 122.0403 },
  { name: "Biga", kind: "barangay", municipality: "Santa Cruz", lat: 13.4787, lng: 122.0782 },
  { name: "Botilao", kind: "barangay", municipality: "Santa Cruz", lat: 13.5340, lng: 121.9380 },
  { name: "Buyabod", kind: "barangay", municipality: "Santa Cruz", lat: 13.4667, lng: 122.0519 },
  { name: "Dating Bayan", kind: "barangay", municipality: "Santa Cruz", lat: 13.5067, lng: 121.9612 },
  { name: "Devilla", kind: "barangay", municipality: "Santa Cruz", lat: 13.4126, lng: 122.0316 },
  { name: "Dolores", kind: "barangay", municipality: "Santa Cruz", lat: 13.4917, lng: 121.9734 },
  { name: "Haguimit", kind: "barangay", municipality: "Santa Cruz", lat: 13.4003, lng: 122.0684 },
  { name: "Hupi", kind: "barangay", municipality: "Santa Cruz", lat: 13.5020, lng: 122.0283 },
  { name: "Ipil", kind: "barangay", municipality: "Santa Cruz", lat: 13.5099, lng: 121.9890 },
  { name: "Jolo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4271, lng: 122.0542 },
  { name: "Kaganhao", kind: "barangay", municipality: "Santa Cruz", lat: 13.4453, lng: 122.0249 },
  { name: "Kalangkang", kind: "barangay", municipality: "Santa Cruz", lat: 13.5331, lng: 122.0211 },
  { name: "Kamandugan", kind: "barangay", municipality: "Santa Cruz", lat: 13.5124, lng: 121.9958 },
  { name: "Kasily", kind: "barangay", municipality: "Santa Cruz", lat: 13.5176, lng: 122.0158 },
  { name: "Kilo-kilo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4372, lng: 121.9894 },
  { name: "Kinyaman", kind: "barangay", municipality: "Santa Cruz", lat: 13.4600, lng: 122.0270 },
  { name: "Labo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4367, lng: 121.9706 },
  { name: "Lamesa", kind: "barangay", municipality: "Santa Cruz", lat: 13.4899, lng: 121.9515 },
  { name: "Landy", kind: "barangay", municipality: "Santa Cruz", lat: 13.4905, lng: 122.0087 },
  { name: "Lapu-lapu Poblacion (5th Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4785, lng: 122.0326 },
  { name: "Libjo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4640, lng: 122.0154 },
  { name: "Lipa", kind: "barangay", municipality: "Santa Cruz", lat: 13.4841, lng: 122.0187 },
  { name: "Lusok", kind: "barangay", municipality: "Santa Cruz", lat: 13.4914, lng: 121.9897 },
  { name: "Maharlika Poblacion (1st Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4763, lng: 122.0291 },
  { name: "Makulapnit", kind: "barangay", municipality: "Santa Cruz", lat: 13.4067, lng: 121.9997 },
  { name: "Maniwaya", kind: "barangay", municipality: "Santa Cruz", lat: 13.5272, lng: 122.1194 },
  { name: "Manlibunan", kind: "barangay", municipality: "Santa Cruz", lat: 13.4682, lng: 122.0373 },
  { name: "Masaguisi", kind: "barangay", municipality: "Santa Cruz", lat: 13.4090, lng: 122.0956 },
  { name: "Masalukot", kind: "barangay", municipality: "Santa Cruz", lat: 13.4114, lng: 122.0438 },
  { name: "Matalaba", kind: "barangay", municipality: "Santa Cruz", lat: 13.4605, lng: 122.0605 },
  { name: "Mongpong", kind: "barangay", municipality: "Santa Cruz", lat: 13.5189, lng: 122.1701 },
  { name: "Morales", kind: "barangay", municipality: "Santa Cruz", lat: 13.4589, lng: 122.1027 },
  { name: "Napo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4366, lng: 122.0754 },
  { name: "Pag-asa Poblacion (4th Zone)", kind: "barangay", municipality: "Santa Cruz", lat: 13.4749, lng: 122.0278 },
  { name: "Pantayin", kind: "barangay", municipality: "Santa Cruz", lat: 13.4421, lng: 122.0622 },
  { name: "Polo", kind: "barangay", municipality: "Santa Cruz", lat: 13.5021, lng: 122.0888 },
  { name: "Pulong-Parang", kind: "barangay", municipality: "Santa Cruz", lat: 13.4235, lng: 122.0602 },
  { name: "Punong", kind: "barangay", municipality: "Santa Cruz", lat: 13.5054, lng: 121.9457 },
  { name: "San Antonio", kind: "barangay", municipality: "Santa Cruz", lat: 13.4477, lng: 121.9816 },
  { name: "San Isidro", kind: "barangay", municipality: "Santa Cruz", lat: 13.5169, lng: 121.9404 },
  { name: "Tagum", kind: "barangay", municipality: "Santa Cruz", lat: 13.4502, lng: 122.1144 },
  { name: "Tamayo", kind: "barangay", municipality: "Santa Cruz", lat: 13.4495, lng: 122.0916 },
  { name: "Tambangan", kind: "barangay", municipality: "Santa Cruz", lat: 13.3873, lng: 122.0530 },
  { name: "Tawiran", kind: "barangay", municipality: "Santa Cruz", lat: 13.4507, lng: 122.0714 },
  { name: "Taytay", kind: "barangay", municipality: "Santa Cruz", lat: 13.4225, lng: 122.0878 },

  // ==================== TORRIJOS (25 barangays) ====================
  { name: "Bangwayin", kind: "barangay", municipality: "Torrijos", lat: 13.3646, lng: 122.0709 },
  { name: "Bayakbakin", kind: "barangay", municipality: "Torrijos", lat: 13.3273, lng: 122.0521 },
  { name: "Bolo", kind: "barangay", municipality: "Torrijos", lat: 13.3796, lng: 122.0944 },
  { name: "Bonliw", kind: "barangay", municipality: "Torrijos", lat: 13.3724, lng: 122.1155 },
  { name: "Buangan", kind: "barangay", municipality: "Torrijos", lat: 13.3132, lng: 122.0693 },
  { name: "Cabuyo", kind: "barangay", municipality: "Torrijos", lat: 13.2838, lng: 122.0543 },
  { name: "Cagpo", kind: "barangay", municipality: "Torrijos", lat: 13.3399, lng: 122.1138 },
  { name: "Dampulan", kind: "barangay", municipality: "Torrijos", lat: 13.2380, lng: 122.0505 },
  { name: "Kay Duke", kind: "barangay", municipality: "Torrijos", lat: 13.3741, lng: 122.1309 },
  { name: "Mabuhay", kind: "barangay", municipality: "Torrijos", lat: 13.4015, lng: 122.0984 },
  { name: "Makawayan", kind: "barangay", municipality: "Torrijos", lat: 13.2618, lng: 122.0447 },
  { name: "Malibago", kind: "barangay", municipality: "Torrijos", lat: 13.2720, lng: 122.0073 },
  { name: "Malinao", kind: "barangay", municipality: "Torrijos", lat: 13.3843, lng: 122.1127 },
  { name: "Maranlig", kind: "barangay", municipality: "Torrijos", lat: 13.3450, lng: 122.0628 },
  { name: "Marlangga", kind: "barangay", municipality: "Torrijos", lat: 13.3317, lng: 122.0859 },
  { name: "Matuyatuya", kind: "barangay", municipality: "Torrijos", lat: 13.3931, lng: 122.1042 },
  { name: "Nangka", kind: "barangay", municipality: "Torrijos", lat: 13.3693, lng: 122.0482 },
  { name: "Pakaskasan", kind: "barangay", municipality: "Torrijos", lat: 13.3869, lng: 122.0797 },
  { name: "Payanas", kind: "barangay", municipality: "Torrijos", lat: 13.3213, lng: 122.0392 },
  { name: "Poblacion", kind: "barangay", municipality: "Torrijos", lat: 13.3209, lng: 122.0857 },
  { name: "Poctoy", kind: "barangay", municipality: "Torrijos", lat: 13.3316, lng: 122.0990 },
  { name: "Sibuyao", kind: "barangay", municipality: "Torrijos", lat: 13.3400, lng: 122.0093 },
  { name: "Suha", kind: "barangay", municipality: "Torrijos", lat: 13.3970, lng: 122.1170 },
  { name: "Talawan", kind: "barangay", municipality: "Torrijos", lat: 13.3076, lng: 122.0038 },
  { name: "Tigwi", kind: "barangay", municipality: "Torrijos", lat: 13.2686, lng: 122.0420 }
];

function canonicalBarangayBase(raw: string): string {
  return normalizeSearchToken(
    (raw || "")
      .replace(/\((?:pob\.?|poblacion|\d+(?:st|nd|rd|th)\s+zone|kalamias|sanggulong)\)/gi, " ")
      .replace(/\bpoblacion\b/gi, " ")
      .replace(/\bbrgy\.?\b/gi, " ")
      .replace(/\bbarangay\b(?!\s+[ivx0-9]+\b)/gi, " ")
  ).replace(/\s+/g, "");
}

function isValidIslandCoord(lat: number, lng: number): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MARINDUQUE_BOUNDS.minLat &&
    lat <= MARINDUQUE_BOUNDS.maxLat &&
    lng >= MARINDUQUE_BOUNDS.minLng &&
    lng <= MARINDUQUE_BOUNDS.maxLng
  );
}

export function findBaselineBarangayCoord(
  barangayName: string,
  municipalityName?: string
): SeedSettlement | null {
  const targetExact = normalizeSearchToken(barangayName);
  const targetBase = canonicalBarangayBase(barangayName);
  const targetMuni = normalizeSearchToken(municipalityName || "");

  const exact = BASELINE_MARINDUQUE_SETTLEMENTS.find((s) => {
    if (s.kind !== "barangay") return false;
    if (targetMuni && normalizeSearchToken(s.municipality) !== targetMuni) return false;
    return normalizeSearchToken(s.name) === targetExact;
  });
  if (exact) return exact;

  if (!targetBase) return null;
  return (
    BASELINE_MARINDUQUE_SETTLEMENTS.find((s) => {
      if (s.kind !== "barangay") return false;
      if (targetMuni && normalizeSearchToken(s.municipality) !== targetMuni) return false;
      return canonicalBarangayBase(s.name) === targetBase;
    }) || null
  );
}

export function buildMergedIslandSettlements(params: {
  osmSettlements: IslandSettlement[];
  cellSettlements: IslandSettlement[];
  municipalities: MunicipalityData[];
  stops: StopData[];
}): IslandSettlement[] {
  const { osmSettlements, cellSettlements, municipalities, stops } = params;
  const byKey = new Map<string, IslandSettlement>();

  const makeKey = (name: string, muni: string, kind: string) =>
    `${kind}:${kind === "barangay" ? canonicalBarangayBase(name) || normalizeSearchToken(name) : normalizeSearchToken(name)}:${normalizeSearchToken(muni)}`;

  // 1. Seed all 218 verified PSGC barangays with exact PhilAtlas coordinates
  for (const s of BASELINE_MARINDUQUE_SETTLEMENTS) {
    const id = `seed_${normalizeSearchToken(s.municipality)}_${normalizeSearchToken(s.name)}`.replace(/\s+/g, "_");
    byKey.set(makeKey(s.name, s.municipality, s.kind), {
      id,
      name: s.name,
      kind: s.kind,
      municipality: s.municipality,
      barangay: s.kind === "barangay" ? s.name : undefined,
      lat: s.lat,
      lng: s.lng,
      source: "Verified PSGC · PhilAtlas"
    });
  }

  // 2. Ensure any PSGC barangay record from barangays.json keeps canonical name & verified coordinates
  for (const m of municipalities || []) {
    const mCenter = MUNI_CENTERS.find(([nm]) => nm.toLowerCase() === m.name.toLowerCase());
    for (const b of m.barangays || []) {
      const bName = typeof b === "string" ? b : b?.name || "";
      if (!bName) continue;
      const key = makeKey(bName, m.name, "barangay");
      const existing = byKey.get(key);
      if (existing) {
        if (existing.name !== bName) {
          byKey.set(key, { ...existing, name: bName, barangay: bName });
        }
        continue;
      }
      const bLat = typeof b !== "string" ? b.lat : undefined;
      const bLng = typeof b !== "string" ? b.lng : undefined;
      const hasFileCoord = typeof bLat === "number" && typeof bLng === "number" && isValidIslandCoord(bLat, bLng);
      const stopMatch = (stops || []).find((st) => {
        if (!st.barangay || !isValidIslandCoord(st.lat, st.lng)) return false;
        const stBrgyBase = canonicalBarangayBase(st.barangay.split(",")[0] || st.barangay);
        const stMuni = normalizeSearchToken(st.municipality || st.barangay.split(",")[1] || "");
        return stBrgyBase === canonicalBarangayBase(bName) && (!stMuni || stMuni === normalizeSearchToken(m.name));
      });
      byKey.set(key, {
        id: (typeof b !== "string" && b.id) || `psgc_${m.name}_${bName}`,
        name: bName,
        kind: "barangay",
        municipality: m.name,
        barangay: bName,
        lat: hasFileCoord ? bLat! : stopMatch ? stopMatch.lat : mCenter ? mCenter[1] : 13.4483,
        lng: hasFileCoord ? bLng! : stopMatch ? stopMatch.lng : mCenter ? mCenter[2] : 121.8418,
        source: hasFileCoord ? "Verified PSGC · PhilAtlas" : stopMatch ? "MoryonGo Verified Stop" : "PSGC Marinduque Directory"
      });
    }
  }

  // 3. Merge live OSM settlements (subdivisions, sitios, puroks, neighborhoods, and barangay polygons)
  // Guard: never let a misassigned cross-municipality or far-off OSM node corrupt a verified barangay coordinate.
  for (const live of [...(osmSettlements || []), ...(cellSettlements || [])]) {
    if (!live?.name || !isValidIslandCoord(live.lat, live.lng)) continue;

    if (live.kind === "barangay") {
      const base = canonicalBarangayBase(live.name);
      // Match the closest verified barangay with the same canonical base (handles duplicate names across towns accurately)
      let bestKey: string | null = null;
      let bestDist = Infinity;
      for (const [k, existing] of byKey.entries()) {
        if (existing.kind !== "barangay") continue;
        if (canonicalBarangayBase(existing.name) !== base) continue;
        const d = haversineKm(existing.lat, existing.lng, live.lat, live.lng);
        if (d < bestDist) {
          bestDist = d;
          bestKey = k;
        }
      }
      if (bestKey && bestDist <= 2.5) {
        const prev = byKey.get(bestKey)!;
        // Preserve verified PSGC barangay name & municipality; attach OSM polygon & refine only when close (< 1.2 km)
        byKey.set(bestKey, {
          ...prev,
          lat: bestDist <= 1.2 && live.polygon?.length ? live.lat : prev.lat,
          lng: bestDist <= 1.2 && live.polygon?.length ? live.lng : prev.lng,
          polygon: live.polygon?.length ? live.polygon : prev.polygon,
          source: live.polygon?.length ? "Verified PSGC · OpenStreetMap" : prev.source
        });
        continue;
      }
      if (bestKey && bestDist > 2.5) {
        // Likely an OSM node tagged far from its real PSGC barangay centroid — keep verified coordinate
        continue;
      }
    }

    const key = makeKey(live.name, live.municipality, live.kind);
    const prev = byKey.get(key);
    byKey.set(key, {
      ...live,
      polygon: live.polygon?.length ? live.polygon : prev?.polygon
    });
  }

  return Array.from(byKey.values());
}
