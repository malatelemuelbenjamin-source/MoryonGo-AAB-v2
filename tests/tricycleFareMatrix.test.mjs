import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_DEFAULT_SEED_RECORDS,
  DEFAULT_TRICYCLE_FARE_ZONES,
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_SEED_RECORDS,
  ILAYA_II_ZONE_ID,
  LOCATION_PENDING_LABEL,
  SEASIDE_DISCOUNT_COLUMN_LABEL,
  SEASIDE_ZONE_ID,
  SEASIDE_ZONE_SEED_RECORDS,
  computeZoneMapViewport,
  createTricycleFareRecord,
  deleteTricycleFareRecord,
  filterFareRecordsByStatus,
  filterFareRecordsByZoneAndQuery,
  findMatchingFareRecordForPoint,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getActiveFareZones,
  getActivePlottableFareRecords,
  getPendingVerificationRecords,
  getPlottableFareRecords,
  isRecordLocationPending,
  isRecordPlottableOnMap,
  migrateFareRecordsWithZoneSeeds,
  normalizeFareRecordsNonDestructive,
  normalizeZonesNonDestructive,
  updateTricycleFareRecord,
  validateFareCoordinates
} from "/tmp/tricycleFareMatrixService.bundle.mjs";

test("ILAYA II ZONE seed contains exact 8 destinations, regular fares, and Senior Citizen/PWD Student fares", () => {
  assert.equal(DEFAULT_TRICYCLE_FARE_ZONES.length, 2);
  const ilayaZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === ILAYA_II_ZONE_ID);
  assert.ok(ilayaZone);
  assert.equal(ilayaZone.name, "ILAYA II ZONE");
  assert.equal(ilayaZone.municipality, "Boac");
  assert.equal(ilayaZone.province, "Marinduque");
  assert.equal(ilayaZone.country, "Philippines");
  assert.equal(ilayaZone.isActive, true);
  assert.equal(
    ILAYA_II_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No ID No Discount)"
  );

  assert.equal(ILAYA_II_SEED_RECORDS.length, 8);
  const expected = [
    ["CROSSING", "₱78.00", "₱62.40", false],
    ["SITO BAHAY IGAT", "₱68.00", "₱54.40", false],
    ["UANG MILAN", "₱58.00", "₱46.40", false],
    ["SITO GUANG", "₱48.00", "₱38.40", false],
    ["MAYBO", "₱32.00", "₱25.60", true],
    ["MALBOG", "₱32.00", "₱25.60", true],
    ["TUMAPON", "₱32.00", "₱25.60", true],
    ["DAC", "₱32.00", "₱25.60", false]
  ];

  ILAYA_II_SEED_RECORDS.forEach((rec, idx) => {
    assert.equal(rec.zoneId, ILAYA_II_ZONE_ID);
    assert.equal(rec.destination, expected[idx][0]);
    assert.equal(formatMatrixPeso(rec.regularFare), expected[idx][1]);
    assert.equal(formatMatrixPeso(rec.discountedFare), expected[idx][2]);
    assert.equal(rec.locationVerified, expected[idx][3]);
    assert.equal(rec.mapVisibility, true);
    if (expected[idx][3]) {
      assert.equal(typeof rec.latitude, "number");
      assert.equal(typeof rec.longitude, "number");
    } else {
      assert.equal(rec.latitude, null);
      assert.equal(rec.longitude, null);
      assert.equal(formatRecordCoordLabel(rec), LOCATION_PENDING_LABEL);
    }
  });
});

test("SEASIDE ZONE registration & seed contain exact 16 destinations, exact fares, and all 16 verified coordinates", () => {
  const seasideZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === SEASIDE_ZONE_ID);
  assert.ok(seasideZone);
  assert.equal(seasideZone.name, "SEASIDE ZONE");
  assert.equal(seasideZone.municipality, "Boac");
  assert.equal(seasideZone.province, "Marinduque");
  assert.equal(seasideZone.country, "Philippines");
  assert.equal(seasideZone.isActive, true);
  assert.equal(
    seasideZone.discountColumnLabel,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );
  assert.equal(
    SEASIDE_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );

  assert.equal(SEASIDE_ZONE_SEED_RECORDS.length, 16);
  const expected = [
    ["SANTOL", "₱23.00", "₱18.40", true],
    ["SANTOL (BRGY. ROAD)", "₱27.00", "₱21.60", true],
    ["CAPITOL", "₱23.00", "₱18.40", true],
    ["CAPITOL GOV. CENTER (CSC, COA, LTO, DOST, etc.)", "₱25.00", "₱20.00", true],
    ["BANGBANGALON LABAS/LOOB", "₱25.00", "₱20.00", true],
    ["LAYLAY (STO. NIÑO)", "₱32.00", "₱25.60", true],
    ["LAYLAY (CHURCH)", "₱25.00", "₱20.00", true],
    ["CAPALA (DAPDAP TREE)", "₱27.00", "₱21.60", true],
    ["IHATUB (HULO)", "₱67.00", "₱53.60", true],
    ["IHATUB (MARELCO)", "₱29.00", "₱23.20", true],
    ["BALARING/CAGANHAO (CUSTODIO RES.)", "₱31.00", "₱24.80", true],
    ["AMOINGON", "₱33.00", "₱26.40", true],
    ["AMOINGON (HIGHWAY – ILAYA)", "₱23.00", "₱18.40", true],
    ["BUNGANAY", "₱35.00", "₱28.00", true],
    ["BUNGANAY ILAYA", "₱61.00", "₱48.80", true],
    ["CAWIT", "₱37.00", "₱29.60", true]
  ];

  SEASIDE_ZONE_SEED_RECORDS.forEach((rec, idx) => {
    assert.equal(rec.zoneId, SEASIDE_ZONE_ID);
    assert.equal(rec.destination, expected[idx][0]);
    assert.equal(formatMatrixPeso(rec.regularFare), expected[idx][1]);
    assert.equal(formatMatrixPeso(rec.discountedFare), expected[idx][2]);
    assert.equal(rec.locationVerified, true);
    assert.equal(rec.mapVisibility, true);
    assert.equal(typeof rec.latitude, "number");
    assert.equal(typeof rec.longitude, "number");
    assert.equal(isRecordPlottableOnMap(rec), true);
    const check = validateFareCoordinates({
      latitude: rec.latitude,
      longitude: rec.longitude,
      locationVerified: rec.locationVerified
    });
    assert.equal(check.valid, true, `${rec.destination} coordinate validation failed`);
  });

  // Verify no coordinate collision (< 0.00015 deg) among all 16 SEASIDE ZONE records
  for (let i = 0; i < SEASIDE_ZONE_SEED_RECORDS.length; i++) {
    for (let j = i + 1; j < SEASIDE_ZONE_SEED_RECORDS.length; j++) {
      const a = SEASIDE_ZONE_SEED_RECORDS[i];
      const b = SEASIDE_ZONE_SEED_RECORDS[j];
      const collides =
        Math.abs(a.latitude - b.latitude) < 0.00015 &&
        Math.abs(a.longitude - b.longitude) < 0.00015;
      assert.equal(collides, false, `${a.destination} collides with ${b.destination}`);
    }
  }

  const plottable = getPlottableFareRecords(SEASIDE_ZONE_SEED_RECORDS, SEASIDE_ZONE_ID);
  assert.equal(plottable.length, 16);
  assert.deepEqual(
    plottable.map((r) => r.destination),
    expected.map((e) => e[0])
  );
  const coordKeys = new Set(plottable.map((r) => `${r.latitude},${r.longitude}`));
  assert.equal(coordKeys.size, 16);

  const vp = computeZoneMapViewport(SEASIDE_ZONE_SEED_RECORDS, SEASIDE_ZONE_ID);
  assert.ok(vp.lat > 13.38 && vp.lat < 13.45);
  assert.ok(vp.lng > 121.81 && vp.lng < 121.84);
});

test("verified PhilAtlas coordinates for MAYBO, MALBOG, and TUMAPON are distinct and plottable", () => {
  const plottable = getPlottableFareRecords(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID);
  assert.deepEqual(
    plottable.map((r) => r.destination),
    ["MAYBO", "MALBOG", "TUMAPON"]
  );
  const coordKeys = new Set(plottable.map((r) => `${r.latitude},${r.longitude}`));
  assert.equal(coordKeys.size, 3);

  const maybo = plottable.find((r) => r.destination === "MAYBO");
  assert.equal(maybo.latitude, 13.4192);
  assert.equal(maybo.longitude, 121.8545);

  const vp = computeZoneMapViewport(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID);
  assert.ok(vp.lat > 13.41 && vp.lat < 13.44);
  assert.ok(vp.lng > 121.85 && vp.lng < 121.86);
  assert.ok(vp.zoom >= 13.5 && vp.zoom <= 16);
});

test("filterFareRecordsByZoneAndQuery performs case-insensitive destination search", () => {
  const all = filterFareRecordsByZoneAndQuery(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID, "");
  assert.equal(all.length, 8);

  const sitoMatches = filterFareRecordsByZoneAndQuery(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID, "sito");
  assert.deepEqual(
    sitoMatches.map((r) => r.destination),
    ["SITO BAHAY IGAT", "SITO GUANG"]
  );

  const mayboMatches = filterFareRecordsByZoneAndQuery(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID, "maybo");
  assert.equal(mayboMatches.length, 1);
  assert.equal(mayboMatches[0].destination, "MAYBO");
});

test("non-destructive migration backfills seed coordinates on legacy stored records without overwriting custom edits", () => {
  const legacyStored = [
    {
      id: "tf_ilaya2_maybo",
      zoneId: ILAYA_II_ZONE_ID,
      destination: "MAYBO",
      regularFare: 35.0,
      discountedFare: 28.0,
      sortOrder: 5,
      createdAtMs: 1735689600000,
      updatedAtMs: 1735699999000
    },
    {
      id: "tf_custom_stop",
      zoneId: ILAYA_II_ZONE_ID,
      destination: "SITIO TEST",
      regularFare: 40.0,
      discountedFare: 32.0,
      sortOrder: 9,
      createdAtMs: 1735689600000,
      updatedAtMs: 1735699999000
    }
  ];

  const migrated = normalizeFareRecordsNonDestructive(legacyStored);
  assert.equal(migrated.length, 2);
  assert.equal(migrated[0].regularFare, 35.0);
  assert.equal(migrated[0].latitude, 13.4192);
  assert.equal(migrated[0].longitude, 121.8545);
  assert.equal(migrated[0].locationVerified, true);

  assert.equal(migrated[1].latitude, null);
  assert.equal(migrated[1].longitude, null);
  assert.equal(migrated[1].locationVerified, false);

  // If explicit coordinates were already stored (e.g., admin verified custom point), keep them intact
  const alreadyUpdated = normalizeFareRecordsNonDestructive([
    {
      ...migrated[1],
      latitude: 13.441,
      longitude: 121.845,
      locationVerified: true,
      mapVisibility: false
    }
  ]);
  assert.equal(alreadyUpdated[0].latitude, 13.441);
  assert.equal(alreadyUpdated[0].longitude, 121.845);
  assert.equal(alreadyUpdated[0].locationVerified, true);
  assert.equal(alreadyUpdated[0].mapVisibility, false);
});

test("multi-zone support activates ILAYA II ZONE and SEASIDE ZONE by default and preserves future zones", () => {
  const futureZone = {
    id: "poblacion_zone",
    code: "POB",
    name: "POBLACION ZONE",
    subtitle: "Future Zone",
    discountColumnLabel: ILAYA_II_DISCOUNT_COLUMN_LABEL,
    isActive: false,
    sortOrder: 3,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const zones = normalizeZonesNonDestructive([...DEFAULT_TRICYCLE_FARE_ZONES, futureZone]);
  assert.equal(zones.length, 3);
  const active = getActiveFareZones(zones);
  assert.equal(active.length, 2);
  assert.deepEqual(
    active.map((z) => z.name),
    ["ILAYA II ZONE", "SEASIDE ZONE"]
  );
});

test("Phase 2 incremental migration adds SEASIDE ZONE without overwriting Phase 1 ILAYA II ZONE edits", () => {
  const phase1SavedZones = [
    {
      id: ILAYA_II_ZONE_ID,
      code: "ILAYA-II",
      name: "ILAYA II ZONE",
      subtitle: "Official Tricycle Fare Matrix",
      discountColumnLabel: ILAYA_II_DISCOUNT_COLUMN_LABEL,
      isActive: true,
      sortOrder: 1,
      createdAtMs: 1735689600000,
      updatedAtMs: 1735699999000
    }
  ];
  const migratedZones = normalizeZonesNonDestructive(phase1SavedZones);
  assert.equal(migratedZones.length, 2);
  assert.equal(migratedZones[0].municipality, "Boac");
  assert.equal(migratedZones[1].id, SEASIDE_ZONE_ID);
  assert.equal(migratedZones[1].isActive, true);

  const phase1SavedRecords = ILAYA_II_SEED_RECORDS.map((r) =>
    r.destination === "MAYBO" ? { ...r, regularFare: 36.0, discountedFare: 28.8 } : { ...r }
  );
  const migrated = migrateFareRecordsWithZoneSeeds(phase1SavedRecords, null);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID).length, 8);
  assert.equal(migrated.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 16);
  const mayboAfter = migrated.records.find(
    (r) => r.zoneId === ILAYA_II_ZONE_ID && r.destination === "MAYBO"
  );
  assert.equal(mayboAfter.regularFare, 36.0);
  assert.equal(mayboAfter.discountedFare, 28.8);
  assert.ok(migrated.seededZoneIds.includes(ILAYA_II_ZONE_ID));
  assert.ok(migrated.seededZoneIds.includes(SEASIDE_ZONE_ID));

  // If admin intentionally removes all SEASIDE ZONE records later, subsequent loads do not re-seed
  const afterAdminClear = migrateFareRecordsWithZoneSeeds(
    migrated.records.filter((r) => r.zoneId !== SEASIDE_ZONE_ID),
    migrated.seededZoneIds
  );
  assert.equal(afterAdminClear.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 0);
});

test("coordinate validation rejects half-specified, unverified-without-coords, and out-of-Marinduque coordinates", () => {
  const half = validateFareCoordinates({ latitude: 13.42, longitude: null, locationVerified: false });
  assert.equal(half.valid, false);

  const verifiedNoCoords = validateFareCoordinates({
    latitude: null,
    longitude: null,
    locationVerified: true
  });
  assert.equal(verifiedNoCoords.valid, false);

  const outside = validateFareCoordinates({
    latitude: 14.5995,
    longitude: 120.9842,
    locationVerified: true
  });
  assert.equal(outside.valid, false);

  const validBoac = validateFareCoordinates({
    latitude: 13.4215,
    longitude: 121.8582,
    locationVerified: true
  });
  assert.equal(validBoac.valid, true);
  assert.equal(validBoac.locationVerified, true);
});

test("public commuter role cannot create, edit, verify coordinates, toggle visibility, or delete fare records", () => {
  const createRes = createTricycleFareRecord({
    role: "commuter",
    actor: "Commuter",
    input: {
      zoneId: ILAYA_II_ZONE_ID,
      destination: "NEW STOP",
      regularFare: 40,
      discountedFare: 32,
      latitude: 13.421,
      longitude: 121.855,
      locationVerified: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ILAYA_II_SEED_RECORDS
  });
  assert.equal(createRes.ok, false);

  const updateRes = updateTricycleFareRecord({
    role: "commuter",
    actor: "Commuter",
    recordId: ILAYA_II_SEED_RECORDS[0].id,
    patch: {
      destination: "CROSSING",
      regularFare: 78,
      discountedFare: 62.4,
      latitude: 13.421,
      longitude: 121.855,
      locationVerified: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ILAYA_II_SEED_RECORDS
  });
  assert.equal(updateRes.ok, false);

  const deleteRes = deleteTricycleFareRecord({
    role: "commuter",
    actor: "Commuter",
    recordId: ILAYA_II_SEED_RECORDS[0].id,
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ILAYA_II_SEED_RECORDS
  });
  assert.equal(deleteRes.ok, false);
});

test("authorized monitor can verify coordinates, update fares, toggle marker visibility, and delete records with audit logs", () => {
  const crossing = ILAYA_II_SEED_RECORDS.find((r) => r.destination === "CROSSING");
  assert.equal(isRecordPlottableOnMap(crossing), false);

  // Admin verifies coordinates & updates fare for CROSSING
  const verifiedCrossing = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: crossing.id,
    patch: {
      destination: "CROSSING",
      regularFare: 80.0,
      discountedFare: 64.0,
      latitude: 13.4165,
      longitude: 121.8521,
      locationVerified: true,
      mapVisibility: true,
      coordinateSource: "Field GPS Survey"
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ILAYA_II_SEED_RECORDS,
    nowMs: 1735700001000
  });
  assert.equal(verifiedCrossing.ok, true);
  assert.equal(isRecordPlottableOnMap(verifiedCrossing.record), true);
  assert.equal(formatMatrixPeso(verifiedCrossing.record.regularFare), "₱80.00");
  assert.equal(verifiedCrossing.auditEntry.newLocationVerified, true);
  assert.equal(getPlottableFareRecords(verifiedCrossing.nextRecords, ILAYA_II_ZONE_ID).length, 4);

  // Admin disables marker visibility without deleting the fare record
  const hiddenCrossing = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: crossing.id,
    patch: {
      destination: "CROSSING",
      regularFare: 80.0,
      discountedFare: 64.0,
      mapVisibility: false
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: verifiedCrossing.nextRecords,
    nowMs: 1735700002000
  });
  assert.equal(hiddenCrossing.ok, true);
  assert.equal(isRecordPlottableOnMap(hiddenCrossing.record), false);
  assert.equal(getPlottableFareRecords(hiddenCrossing.nextRecords, ILAYA_II_ZONE_ID).length, 3);
  assert.equal(hiddenCrossing.nextRecords.length, 8);

  // Admin adds a new verified destination and deletes it cleanly
  const created = createTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    input: {
      zoneId: ILAYA_II_ZONE_ID,
      destination: "PUROK 3",
      regularFare: 35,
      discountedFare: 28,
      latitude: 13.429,
      longitude: 121.856,
      locationVerified: true,
      mapVisibility: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: hiddenCrossing.nextRecords,
    nowMs: 1735700003000
  });
  assert.equal(created.ok, true);
  assert.equal(created.nextRecords.length, 9);
  assert.equal(isRecordPlottableOnMap(created.record), true);

  const deleted = deleteTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: created.record.id,
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: created.nextRecords,
    nowMs: 1735700004000
  });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.nextRecords.length, 8);
  assert.equal(deleted.auditEntry.action, "DELETE");
});

test("findMatchingFareRecordForPoint strictly matches by coordinates so Boac Malbog never collides with Buenavista Malbog", () => {
  // Brgy. Malbog, Boac (verified Ilaya II Zone coordinate)
  const boacMatch = findMatchingFareRecordForPoint(
    ILAYA_II_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.4258,
    121.8556,
    0.45
  );
  assert.ok(boacMatch);
  assert.equal(boacMatch.record.destination, "MALBOG");
  assert.equal(boacMatch.zone.name, "ILAYA II ZONE");

  // Brgy. Malbog, Buenavista (~20.4 km south near Malbog Sulfur Spring)
  const buenavistaMalbogMatch = findMatchingFareRecordForPoint(
    ILAYA_II_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.2668,
    121.9501,
    0.45
  );
  assert.equal(buenavistaMalbogMatch, null);
});

test("getActivePlottableFareRecords deduplicates duplicate destinations or exact duplicate coordinates", () => {
  const duplicateRecords = [
    ...ILAYA_II_SEED_RECORDS,
    {
      ...ILAYA_II_SEED_RECORDS.find((r) => r.destination === "MAYBO"),
      id: "tf_ilaya2_maybo_dup"
    },
    {
      ...ILAYA_II_SEED_RECORDS.find((r) => r.destination === "MALBOG"),
      id: "tf_ilaya2_other_same_coord",
      destination: "OTHER AT MALBOG COORD"
    }
  ];

  const pins = getActivePlottableFareRecords(duplicateRecords, DEFAULT_TRICYCLE_FARE_ZONES);
  assert.equal(pins.length, 3);
  assert.deepEqual(
    pins.map((p) => p.record.destination),
    ["MAYBO", "MALBOG", "TUMAPON"]
  );
});

test("admin create/update rejects duplicate coordinates already assigned to another destination in the same zone", () => {
  const duplicateCoordCreate = createTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    input: {
      zoneId: ILAYA_II_ZONE_ID,
      destination: "DUPLICATE COORD TEST",
      regularFare: 32,
      discountedFare: 25.6,
      latitude: 13.4192,
      longitude: 121.8545,
      locationVerified: true,
      mapVisibility: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ILAYA_II_SEED_RECORDS
  });
  assert.equal(duplicateCoordCreate.ok, false);
  assert.match(duplicateCoordCreate.error, /distinct coordinates/i);

  const crossing = ILAYA_II_SEED_RECORDS.find((r) => r.destination === "CROSSING");
  const duplicateCoordUpdate = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: crossing.id,
    patch: {
      destination: "CROSSING",
      regularFare: 78,
      discountedFare: 62.4,
      latitude: 13.4258,
      longitude: 121.8556,
      locationVerified: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ILAYA_II_SEED_RECORDS
  });
  assert.equal(duplicateCoordUpdate.ok, false);
  assert.match(duplicateCoordUpdate.error, /distinct coordinates/i);
});

test("SEASIDE ZONE search, cross-zone pin matching, and admin zone isolation work without impacting ILAYA II ZONE", () => {
  const santolMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    SEASIDE_ZONE_ID,
    "santol"
  );
  assert.deepEqual(
    santolMatches.map((r) => r.destination),
    ["SANTOL", "SANTOL (BRGY. ROAD)"]
  );

  const marelcoMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    SEASIDE_ZONE_ID,
    "marelco"
  );
  assert.deepEqual(
    marelcoMatches.map((r) => r.destination),
    ["IHATUB (MARELCO)"]
  );

  const stoNinoMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    SEASIDE_ZONE_ID,
    "sto. niño"
  );
  assert.deepEqual(
    stoNinoMatches.map((r) => r.destination),
    ["LAYLAY (STO. NIÑO)"]
  );

  // Zero leakage from SEASIDE ZONE into ILAYA II ZONE
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, ILAYA_II_ZONE_ID, "santol").length,
    0
  );

  // Multi-zone active pins across both zones: 3 Ilaya II + 16 Seaside = 19 pins
  const allPins = getActivePlottableFareRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES
  );
  assert.equal(allPins.length, 19);

  const santolMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.4459,
    121.83,
    0.45
  );
  assert.ok(santolMatch);
  assert.equal(santolMatch.zone.id, SEASIDE_ZONE_ID);
  assert.equal(santolMatch.record.destination, "SANTOL");

  const santolBrgyRoadMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.448322,
    121.82849,
    0.45
  );
  assert.ok(santolBrgyRoadMatch);
  assert.equal(santolBrgyRoadMatch.zone.id, SEASIDE_ZONE_ID);
  assert.equal(santolBrgyRoadMatch.record.destination, "SANTOL (BRGY. ROAD)");

  const capitolMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.441984,
    121.827713,
    0.1
  );
  assert.ok(capitolMatch);
  assert.equal(capitolMatch.zone.id, SEASIDE_ZONE_ID);
  assert.equal(capitolMatch.record.destination, "CAPITOL");

  const capitolGovMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.440402,
    121.828392,
    0.1
  );
  assert.ok(capitolGovMatch);
  assert.equal(capitolGovMatch.zone.id, SEASIDE_ZONE_ID);
  assert.equal(capitolGovMatch.record.destination, "CAPITOL GOV. CENTER (CSC, COA, LTO, DOST, etc.)");

  const laylayChurchMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.438745,
    121.818017,
    0.1
  );
  assert.ok(laylayChurchMatch);
  assert.equal(laylayChurchMatch.zone.id, SEASIDE_ZONE_ID);
  assert.equal(laylayChurchMatch.record.destination, "LAYLAY (CHURCH)");

  const marelcoMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.42296,
    121.822252,
    0.1
  );
  assert.ok(marelcoMatch);
  assert.equal(marelcoMatch.zone.id, SEASIDE_ZONE_ID);
  assert.equal(marelcoMatch.record.destination, "IHATUB (MARELCO)");

  // Admin updates LAYLAY (CHURCH) fare & coordinates in SEASIDE ZONE: ILAYA II remains untouched
  const laylayChurch = SEASIDE_ZONE_SEED_RECORDS.find((r) => r.destination === "LAYLAY (CHURCH)");
  const updatedLaylayChurch = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: laylayChurch.id,
    patch: {
      destination: "LAYLAY (CHURCH)",
      regularFare: 26.0,
      discountedFare: 20.8,
      latitude: 13.43872,
      longitude: 121.81802,
      locationVerified: true,
      mapVisibility: true,
      coordinateSource: "Admin GPS Survey"
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS,
    nowMs: 1735701000000
  });
  assert.equal(updatedLaylayChurch.ok, true);
  assert.equal(updatedLaylayChurch.auditEntry.zoneName, "SEASIDE ZONE");
  assert.equal(getPlottableFareRecords(updatedLaylayChurch.nextRecords, SEASIDE_ZONE_ID).length, 16);
  assert.equal(getPlottableFareRecords(updatedLaylayChurch.nextRecords, ILAYA_II_ZONE_ID).length, 3);
  assert.deepEqual(
    updatedLaylayChurch.nextRecords.filter((r) => r.zoneId === ILAYA_II_ZONE_ID),
    ILAYA_II_SEED_RECORDS
  );
});

test("getPendingVerificationRecords and filterFareRecordsByStatus confirm 0 pending in SEASIDE ZONE and 5 in ILAYA II ZONE", () => {
  const allPending = getPendingVerificationRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES
  );
  // 5 pending in ILAYA II ZONE + 0 pending in SEASIDE ZONE = 5 total
  assert.equal(allPending.length, 5);
  assert.equal(allPending.filter((x) => x.zone.id === ILAYA_II_ZONE_ID).length, 5);
  assert.equal(allPending.filter((x) => x.zone.id === SEASIDE_ZONE_ID).length, 0);

  allPending.forEach(({ record }) => {
    assert.equal(isRecordLocationPending(record), true);
    assert.equal(formatRecordCoordLabel(record), LOCATION_PENDING_LABEL);
  });

  const seasidePendingOnly = filterFareRecordsByStatus(SEASIDE_ZONE_SEED_RECORDS, "pending");
  assert.equal(seasidePendingOnly.length, 0);

  const seasideVerifiedOnly = filterFareRecordsByStatus(SEASIDE_ZONE_SEED_RECORDS, "verified");
  assert.equal(seasideVerifiedOnly.length, 16);

  // Verifying CROSSING in ILAYA II ZONE updates pending count from 5 to 4 without affecting SEASIDE ZONE
  const crossing = ILAYA_II_SEED_RECORDS.find((r) => r.destination === "CROSSING");
  const verifiedCrossing = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: crossing.id,
    patch: {
      destination: "CROSSING",
      regularFare: 78,
      discountedFare: 62.4,
      latitude: 13.4165,
      longitude: 121.8521,
      locationVerified: true,
      mapVisibility: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS
  });
  assert.equal(verifiedCrossing.ok, true);
  assert.equal(
    getPendingVerificationRecords(verifiedCrossing.nextRecords, DEFAULT_TRICYCLE_FARE_ZONES).length,
    4
  );
  assert.equal(
    getPendingVerificationRecords(
      verifiedCrossing.nextRecords,
      DEFAULT_TRICYCLE_FARE_ZONES,
      SEASIDE_ZONE_ID
    ).length,
    0
  );
});

test("migrateFareRecordsWithZoneSeeds upgrades untouched unverified SEASIDE ZONE records without overriding admin-cleared edits", () => {
  const untouchedSeed = {
    id: "tf_seaside_santol_brgy_road",
    zoneId: SEASIDE_ZONE_ID,
    destination: "SANTOL (BRGY. ROAD)",
    regularFare: 27.0,
    discountedFare: 21.6,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 2,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const untouchedCapitol = {
    id: "tf_seaside_capitol",
    zoneId: SEASIDE_ZONE_ID,
    destination: "CAPITOL",
    regularFare: 23.0,
    discountedFare: 18.4,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 3,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const untouchedMarelco = {
    id: "tf_seaside_ihatub_marelco",
    zoneId: SEASIDE_ZONE_ID,
    destination: "IHATUB (MARELCO)",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 10,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const upgraded = migrateFareRecordsWithZoneSeeds(
    [untouchedSeed, untouchedCapitol, untouchedMarelco],
    [SEASIDE_ZONE_ID]
  );
  assert.equal(upgraded.changed, true);
  const upgradedSantolRoad = upgraded.records.find((r) => r.id === "tf_seaside_santol_brgy_road");
  assert.equal(upgradedSantolRoad.locationVerified, true);
  assert.equal(upgradedSantolRoad.latitude, 13.448322);
  assert.equal(upgradedSantolRoad.longitude, 121.82849);

  const upgradedCapitol = upgraded.records.find((r) => r.id === "tf_seaside_capitol");
  assert.equal(upgradedCapitol.locationVerified, true);
  assert.equal(upgradedCapitol.latitude, 13.441984);
  assert.equal(upgradedCapitol.longitude, 121.827713);

  const upgradedMarelco = upgraded.records.find((r) => r.id === "tf_seaside_ihatub_marelco");
  assert.equal(upgradedMarelco.locationVerified, true);
  assert.equal(upgradedMarelco.latitude, 13.42296);
  assert.equal(upgradedMarelco.longitude, 121.822252);

  // If an admin explicitly cleared coordinates later (updatedAtMs newer than seed), preserve it
  const adminCleared = {
    ...untouchedSeed,
    updatedAtMs: 1735799999000
  };
  const preserved = migrateFareRecordsWithZoneSeeds([adminCleared], [SEASIDE_ZONE_ID]);
  const keptSantolRoad = preserved.records.find((r) => r.id === "tf_seaside_santol_brgy_road");
  assert.equal(keptSantolRoad.locationVerified, false);
  assert.equal(keptSantolRoad.latitude, null);
});


