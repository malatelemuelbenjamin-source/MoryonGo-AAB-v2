package com.example.data

data class MarinduqueBarangay(
    val id: String,
    val name: String,
    val municipality: String,
    val municipalityCode: String,
    val accentHex: String
)

data class MarinduqueMunicipality(
    val name: String,
    val code: String,
    val accentHex: String,
    val barangays: List<MarinduqueBarangay>
)

/**
 * Official Philippine Standard Geographic Code (PSGC) registry of all 218 barangays
 * across the 6 municipalities of Marinduque (Boac, Buenavista, Gasan, Mogpog,
 * Santa Cruz, and Torrijos).
 *
 * Intentionally contains ZERO fares — all fares must come exclusively from
 * real commuter submissions stored in Cloud Firestore.
 */
object MarinduqueDirectory {

    private fun slug(input: String): String =
        input.lowercase()
            .replace("ñ", "n")
            .replace(Regex("[^a-z0-9]+"), "_")
            .trim('_')

    private fun buildMunicipality(
        name: String,
        code: String,
        accentHex: String,
        barangayNames: List<String>
    ): MarinduqueMunicipality {
        val mSlug = slug(name)
        val items = barangayNames.map { brgyName ->
            val rawId = "brgy_${mSlug}_${slug(brgyName)}".take(64)
            MarinduqueBarangay(
                id = rawId,
                name = brgyName,
                municipality = name,
                municipalityCode = code,
                accentHex = accentHex
            )
        }
        return MarinduqueMunicipality(
            name = name,
            code = code,
            accentHex = accentHex,
            barangays = items
        )
    }

    val municipalities: List<MarinduqueMunicipality> = listOf(
        // 1. Boac — 61 barangays
        buildMunicipality(
            name = "Boac",
            code = "BOAC",
            accentHex = "#B3122C",
            barangayNames = listOf(
                "Agot",
                "Agumaymayan",
                "Amoingon",
                "Apitong",
                "Balagasan",
                "Balaring",
                "Balimbing",
                "Balogo",
                "Bamban",
                "Bangbangalon",
                "Bantad",
                "Bantay",
                "Bayuti",
                "Binunga",
                "Boi",
                "Boton",
                "Buliasnin",
                "Bunganay",
                "Caganhao",
                "Canat",
                "Catubugan",
                "Cawit",
                "Daig",
                "Daypay",
                "Duyay",
                "Hinapulan",
                "Ihatub",
                "Isok I (Pob.)",
                "Isok II Poblacion (Kalamias)",
                "Laylay",
                "Lupac",
                "Mahinhin",
                "Mainit",
                "Malbog",
                "Maligaya",
                "Malusak (Pob.)",
                "Mansiwat",
                "Mataas na Bayan (Pob.)",
                "Maybo",
                "Mercado (Pob.)",
                "Murallon (Pob.)",
                "Ogbac",
                "Pawa",
                "Pili",
                "Poctoy",
                "Poras",
                "Puting Buhangin",
                "Puyog",
                "Sabong",
                "San Miguel (Pob.)",
                "Santol",
                "Sawi",
                "Tabi",
                "Tabigue",
                "Tagwak",
                "Tambunan",
                "Tampus (Pob.)",
                "Tanza",
                "Tugos",
                "Tumagabok",
                "Tumapon"
            )
        ),
        // 2. Buenavista — 15 barangays
        buildMunicipality(
            name = "Buenavista",
            code = "BUEN",
            accentHex = "#1B7A56",
            barangayNames = listOf(
                "Bagacay",
                "Bagtingon",
                "Barangay I (Pob.)",
                "Barangay II (Pob.)",
                "Barangay III (Pob.)",
                "Barangay IV (Pob.)",
                "Bicas-bicas",
                "Caigangan",
                "Daykitin",
                "Libas",
                "Malbog",
                "Sihi",
                "Timbo (Sanggulong)",
                "Tungib-Lipata",
                "Yook"
            )
        ),
        // 3. Gasan — 25 barangays
        buildMunicipality(
            name = "Gasan",
            code = "GASN",
            accentHex = "#C27D1A",
            barangayNames = listOf(
                "Antipolo",
                "Bachao Ibaba",
                "Bachao Ilaya",
                "Bacong-bacong",
                "Bahi",
                "Bangbang",
                "Banot",
                "Banuyo",
                "Barangay I (Pob.)",
                "Barangay II (Pob.)",
                "Barangay III (Pob.)",
                "Bognuyan",
                "Cabugao",
                "Dawis",
                "Dili",
                "Libtangin",
                "Mahunig",
                "Mangiliol",
                "Masiga",
                "Matandang Gasan",
                "Pangi",
                "Pingan",
                "Tabionan",
                "Tapuyan",
                "Tiguion"
            )
        ),
        // 4. Mogpog — 37 barangays
        buildMunicipality(
            name = "Mogpog",
            code = "MOGP",
            accentHex = "#1E6B94",
            barangayNames = listOf(
                "Anapog-Sibucao",
                "Argao",
                "Balanacan",
                "Banto",
                "Bintakay",
                "Bocboc",
                "Butansapa",
                "Candahon",
                "Capayang",
                "Danao",
                "Dulong Bayan (Pob.)",
                "Gitnang Bayan (Pob.)",
                "Guisian",
                "Hinadharan",
                "Hinanggayon",
                "Ino",
                "Janagdong",
                "Lamesa",
                "Laon",
                "Magapua",
                "Malayak",
                "Malusak",
                "Mampaitan",
                "Mangyan-Mababad",
                "Market Site (Pob.)",
                "Mataas na Bayan",
                "Mendez",
                "Nangka I",
                "Nangka II",
                "Paye",
                "Pili",
                "Puting Buhangin",
                "Sayao",
                "Silangan",
                "Sumangga",
                "Tarug",
                "Villa Mendez (Pob.)"
            )
        ),
        // 5. Santa Cruz — 55 barangays
        buildMunicipality(
            name = "Santa Cruz",
            code = "SCRZ",
            accentHex = "#6D3D99",
            barangayNames = listOf(
                "Alobo",
                "Angas",
                "Aturan",
                "Bagong Silang Poblacion (2nd Zone)",
                "Baguidbirin",
                "Baliis",
                "Balogo",
                "Banahaw Poblacion (3rd Zone)",
                "Bangcuangan",
                "Banogbog",
                "Biga",
                "Botilao",
                "Buyabod",
                "Dating Bayan",
                "Devilla",
                "Dolores",
                "Haguimit",
                "Hupi",
                "Ipil",
                "Jolo",
                "Kaganhao",
                "Kalangkang",
                "Kamandugan",
                "Kasily",
                "Kilo-kilo",
                "Kinyaman",
                "Labo",
                "Lamesa",
                "Landy",
                "Lapu-lapu Poblacion (5th Zone)",
                "Libjo",
                "Lipa",
                "Lusok",
                "Maharlika Poblacion (1st Zone)",
                "Makulapnit",
                "Maniwaya",
                "Manlibunan",
                "Masaguisi",
                "Masalukot",
                "Matalaba",
                "Mongpong",
                "Morales",
                "Napo",
                "Pag-asa Poblacion (4th Zone)",
                "Pantayin",
                "Polo",
                "Pulong-Parang",
                "Punong",
                "San Antonio",
                "San Isidro",
                "Tagum",
                "Tamayo",
                "Tambangan",
                "Tawiran",
                "Taytay"
            )
        ),
        // 6. Torrijos — 25 barangays
        buildMunicipality(
            name = "Torrijos",
            code = "TORR",
            accentHex = "#B34A12",
            barangayNames = listOf(
                "Bangwayin",
                "Bayakbakin",
                "Bolo",
                "Bonliw",
                "Buangan",
                "Cabuyo",
                "Cagpo",
                "Dampulan",
                "Kay Duke",
                "Mabuhay",
                "Makawayan",
                "Malibago",
                "Malinao",
                "Maranlig",
                "Marlangga",
                "Matuyatuya",
                "Nangka",
                "Pakaskasan",
                "Payanas",
                "Poblacion",
                "Poctoy",
                "Sibuyao",
                "Suha",
                "Talawan",
                "Tigwi"
            )
        )
    )

    val allBarangays: List<MarinduqueBarangay> = municipalities.flatMap { it.barangays }

    fun findBarangayById(id: String): MarinduqueBarangay? = allBarangays.firstOrNull { it.id == id }
}
