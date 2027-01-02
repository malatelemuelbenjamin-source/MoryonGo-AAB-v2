import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_DEFAULT_SEED_RECORDS,
  DEFAULT_TRICYCLE_FARE_ZONES,
  ILAYA_I_DISCOUNT_COLUMN_LABEL,
  ILAYA_I_ZONE_ID,
  ILAYA_I_ZONE_SEED_RECORDS,
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_NIGHT_TRIP_NOTICE,
  ILAYA_II_PAGE2_SEED_KEY,
  ILAYA_II_PAGE2_SEED_RECORDS,
  ILAYA_II_PASSENGER_CAPACITY_NOTICE,
  ILAYA_II_SEED_RECORDS,
  ILAYA_II_ZONE_ID,
  LOCATION_PENDING_LABEL,
  OFFICIAL_MAX_CAPACITY_LABEL,
  POBLACION_DISCOUNT_COLUMN_LABEL,
  POBLACION_ZONE_ID,
  POBLACION_ZONE_SEED_RECORDS,
  PUBLIC_FARE_LIST_LABEL,
  RIVERSIDE_DISCOUNT_COLUMN_LABEL,
  RIVERSIDE_ZONE_ID,
  RIVERSIDE_ZONE_SEED_RECORDS,
  SEASIDE_DISCOUNT_COLUMN_LABEL,
  SEASIDE_ZONE_ID,
  SEASIDE_ZONE_SEED_RECORDS,
  SPECIAL_ZONE_I_DISCOUNT_COLUMN_LABEL,
  SPECIAL_ZONE_I_ID,
  SPECIAL_ZONE_I_NIGHT_TRIP_NOTICE,
  SPECIAL_ZONE_I_ORIGIN,
  SPECIAL_ZONE_I_PASSENGER_CAPACITY_NOTICE,
  SPECIAL_ZONE_I_SEED_RECORDS,
  SPECIAL_ZONE_II_BAYAN_COORD,
  SPECIAL_ZONE_II_DISCOUNT_COLUMN_LABEL,
  SPECIAL_ZONE_II_ID,
  SPECIAL_ZONE_II_MANSIWAT_COORD,
  SPECIAL_ZONE_II_NIGHT_TRIP_NOTICE,
  SPECIAL_ZONE_II_PASSENGER_CAPACITY_NOTICE,
  SPECIAL_ZONE_II_SEED_RECORDS,
  computeZoneMapViewport,
  createTricycleFareRecord,
  deleteTricycleFareRecord,
  filterFareRecordsByStatus,
  filterFareRecordsByZoneAndQuery,
  findMatchingFareRecordForPoint,
  findMatchingSublocation,
  formatMatrixPeso,
  formatPublicRecordCoordLabel,
  formatRecordCoordLabel,
  getActiveFareZones,
  getActivePlottableFareRecords,
  getDirectionalRouteInfo,
  getPendingVerificationRecords,
  getPlottableFareRecords,
  getZoneCorridorSegments,
  getZoneMapMarkers,
  getZoneOriginRoutePath,
  isRecordLocationPending,
  isRecordPlottableOnMap,
  migrateFareRecordsWithZoneSeeds,
  normalizeFareRecordsNonDestructive,
  normalizeZonesNonDestructive,
  searchActiveFareRecords,
  stripOriginPrefix,
  updateTricycleFareRecord,
  updateTricycleFareZone,
  validateFareCoordinates
} from "./.bundles/tricycleFareMatrixService.bundle.mjs";

test("ILAYA II ZONE seed contains exact 13 destinations, regular fares, Senior Citizen/PWD Student fares, and official notices", () => {
  assert.equal(DEFAULT_TRICYCLE_FARE_ZONES.length, 7);
  const ilayaZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === ILAYA_II_ZONE_ID);
  assert.ok(ilayaZone);
  assert.equal(ilayaZone.name, "ILAYA II ZONE");
  assert.equal(ilayaZone.municipality, "Boac");
  assert.equal(ilayaZone.province, "Marinduque");
  assert.equal(ilayaZone.country, "Philippines");
  assert.equal(ilayaZone.isActive, true);
  assert.deepEqual(ilayaZone.nightTripNotice, ILAYA_II_NIGHT_TRIP_NOTICE);
  assert.equal(ilayaZone.passengerCapacityNotice, ILAYA_II_PASSENGER_CAPACITY_NOTICE);
  assert.equal(
    ILAYA_II_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No ID No Discount)"
  );

  assert.equal(ILAYA_II_SEED_RECORDS.length, 13);
  const expected = [
    ["CROSSING", "₱78.00", "₱62.40", false],
    ["SITO BAHAY IGAT", "₱68.00", "₱54.40", false],
    ["UANG MILAN", "₱58.00", "₱46.40", false],
    ["SITO GUANG", "₱48.00", "₱38.40", false],
    ["MAYBO", "₱32.00", "₱25.60", true],
    ["MALBOG", "₱32.00", "₱25.60", true],
    ["TUMAPON", "₱32.00", "₱25.60", true],
    ["DAIG", "₱32.00", "₱25.60", true],
    ["POCTOY", "₱37.00", "₱29.60", true],
    ["BAMBAN", "₱41.00", "₱32.80", true],
    ["CATUBUGAN", "₱43.00", "₱34.40", true],
    ["BALAGASAN", "₱47.00", "₱37.60", true],
    ["MAINIT", "₱53.00", "₱42.40", true]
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

test("verified PhilAtlas coordinates for all 9 confirmed ILAYA II barangays are distinct and plottable", () => {
  const plottable = getPlottableFareRecords(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID);
  assert.deepEqual(
    plottable.map((r) => r.destination),
    ["MAYBO", "MALBOG", "TUMAPON", "DAIG", "POCTOY", "BAMBAN", "CATUBUGAN", "BALAGASAN", "MAINIT"]
  );
  const coordKeys = new Set(plottable.map((r) => `${r.latitude},${r.longitude}`));
  assert.equal(coordKeys.size, 9);

  const maybo = plottable.find((r) => r.destination === "MAYBO");
  assert.equal(maybo.latitude, 13.4192);
  assert.equal(maybo.longitude, 121.8545);

  const daig = plottable.find((r) => r.destination === "DAIG");
  assert.ok(daig);
  assert.equal(daig.latitude, 13.4427);
  assert.equal(daig.longitude, 121.8485);
  assert.equal(daig.locationVerified, true);

  const poctoy = plottable.find((r) => r.destination === "POCTOY");
  assert.equal(poctoy.latitude, 13.4326);
  assert.equal(poctoy.longitude, 121.8593);

  const mainit = plottable.find((r) => r.destination === "MAINIT");
  assert.equal(mainit.latitude, 13.4148);
  assert.equal(mainit.longitude, 121.8966);

  const vp = computeZoneMapViewport(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID);
  assert.ok(vp.lat > 13.41 && vp.lat < 13.44);
  assert.ok(vp.lng > 121.85 && vp.lng < 121.90);
  assert.ok(vp.zoom >= 12.5 && vp.zoom <= 16);
});

test("filterFareRecordsByZoneAndQuery performs case-insensitive destination search", () => {
  const all = filterFareRecordsByZoneAndQuery(ILAYA_II_SEED_RECORDS, ILAYA_II_ZONE_ID, "");
  assert.equal(all.length, 13);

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

test("multi-zone support activates all 5 Boac zones by default and preserves future zones", () => {
  const futureZone = {
    id: "highway_future_zone",
    code: "HWY",
    name: "HIGHWAY FUTURE ZONE",
    subtitle: "Future Zone",
    discountColumnLabel: ILAYA_II_DISCOUNT_COLUMN_LABEL,
    isActive: false,
    sortOrder: 6,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const zones = normalizeZonesNonDestructive([...DEFAULT_TRICYCLE_FARE_ZONES, futureZone]);
  assert.equal(zones.length, 8);
  const active = getActiveFareZones(zones);
  assert.equal(active.length, 7);
  assert.deepEqual(
    active.map((z) => z.name),
    [
      "ILAYA II ZONE",
      "SEASIDE ZONE",
      "ILAYA I ZONE",
      "RIVERSIDE ZONE",
      "POBLACION ZONE",
      "SPECIAL ZONE I",
      "SPECIAL ZONE II"
    ]
  );
});

test("Phase 2/3/4/5/6 incremental migration adds SEASIDE, ILAYA I, RIVERSIDE, POBLACION, and SPECIAL ZONE I without overwriting Phase 1 ILAYA II ZONE edits", () => {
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
  assert.equal(migratedZones.length, 7);
  assert.equal(migratedZones[0].municipality, "Boac");
  assert.equal(migratedZones[1].id, SEASIDE_ZONE_ID);
  assert.equal(migratedZones[1].isActive, true);
  assert.equal(migratedZones[2].id, ILAYA_I_ZONE_ID);
  assert.equal(migratedZones[2].isActive, true);
  assert.equal(migratedZones[3].id, RIVERSIDE_ZONE_ID);
  assert.equal(migratedZones[3].isActive, true);
  assert.equal(migratedZones[4].id, POBLACION_ZONE_ID);
  assert.equal(migratedZones[4].isActive, true);
  assert.equal(migratedZones[5].id, SPECIAL_ZONE_I_ID);
  assert.equal(migratedZones[5].isActive, true);
  assert.equal(migratedZones[5].origin?.name, "CAWIT CROSSING");
  assert.equal(migratedZones[6].id, SPECIAL_ZONE_II_ID);
  assert.equal(migratedZones[6].isActive, true);

  const phase1SavedRecords = ILAYA_II_SEED_RECORDS.map((r) =>
    r.destination === "MAYBO" ? { ...r, regularFare: 36.0, discountedFare: 28.8 } : { ...r }
  );
  const migrated = migrateFareRecordsWithZoneSeeds(phase1SavedRecords, null);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID).length, 13);
  assert.equal(migrated.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 16);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_I_ZONE_ID).length, 19);
  assert.equal(migrated.records.filter((r) => r.zoneId === RIVERSIDE_ZONE_ID).length, 23);
  assert.equal(migrated.records.filter((r) => r.zoneId === POBLACION_ZONE_ID).length, 4);
  assert.equal(migrated.records.filter((r) => r.zoneId === SPECIAL_ZONE_I_ID).length, 9);
  assert.equal(migrated.records.filter((r) => r.zoneId === SPECIAL_ZONE_II_ID).length, 2);
  const mayboAfter = migrated.records.find(
    (r) => r.zoneId === ILAYA_II_ZONE_ID && r.destination === "MAYBO"
  );
  assert.equal(mayboAfter.regularFare, 36.0);
  assert.equal(mayboAfter.discountedFare, 28.8);
  assert.ok(migrated.seededZoneIds.includes(ILAYA_II_ZONE_ID));
  assert.ok(migrated.seededZoneIds.includes(SEASIDE_ZONE_ID));
  assert.ok(migrated.seededZoneIds.includes(ILAYA_I_ZONE_ID));
  assert.ok(migrated.seededZoneIds.includes(RIVERSIDE_ZONE_ID));
  assert.ok(migrated.seededZoneIds.includes(POBLACION_ZONE_ID));
  assert.ok(migrated.seededZoneIds.includes(SPECIAL_ZONE_I_ID));
  assert.ok(migrated.seededZoneIds.includes(SPECIAL_ZONE_II_ID));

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
  assert.equal(getPlottableFareRecords(verifiedCrossing.nextRecords, ILAYA_II_ZONE_ID).length, 10);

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
  assert.equal(getPlottableFareRecords(hiddenCrossing.nextRecords, ILAYA_II_ZONE_ID).length, 9);
  assert.equal(hiddenCrossing.nextRecords.length, 13);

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
  assert.equal(created.nextRecords.length, 14);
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
  assert.equal(deleted.nextRecords.length, 13);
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
  assert.equal(pins.length, 9);
  assert.deepEqual(
    pins.map((p) => p.record.destination),
    ["MAYBO", "MALBOG", "TUMAPON", "DAIG", "POCTOY", "BAMBAN", "CATUBUGAN", "BALAGASAN", "MAINIT"]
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

  // Multi-zone active pins across all seven zones: 4 Ilaya II + 16 Seaside + 19 Ilaya I + 23 Riverside + 8 Poblacion + 9 Special Zone I + 2 Special Zone II = 81 pins
  const allPins = getActivePlottableFareRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES
  );
  assert.equal(allPins.length, 86);
  for (let i = 0; i < allPins.length; i++) {
    for (let j = i + 1; j < allPins.length; j++) {
      const aLat = allPins[i].latitude ?? allPins[i].record.latitude;
      const aLng = allPins[i].longitude ?? allPins[i].record.longitude;
      const bLat = allPins[j].latitude ?? allPins[j].record.latitude;
      const bLng = allPins[j].longitude ?? allPins[j].record.longitude;
      const collides =
        Math.abs(aLat - bLat) < 0.00015 &&
        Math.abs(aLng - bLng) < 0.00015;
      assert.equal(
        collides,
        false,
        `${allPins[i].label || allPins[i].record.destination} collides with ${allPins[j].label || allPins[j].record.destination}`
      );
    }
  }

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
  assert.equal(getPlottableFareRecords(updatedLaylayChurch.nextRecords, ILAYA_II_ZONE_ID).length, 9);
  assert.deepEqual(
    updatedLaylayChurch.nextRecords.filter((r) => r.zoneId === ILAYA_II_ZONE_ID),
    ILAYA_II_SEED_RECORDS
  );
});

test("getPendingVerificationRecords and filterFareRecordsByStatus confirm 0 pending in SEASIDE, ILAYA I, RIVERSIDE, and POBLACION ZONE, and 4 in ILAYA II ZONE", () => {
  const allPending = getPendingVerificationRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES
  );
  // 4 pending in ILAYA II ZONE + 0 pending in SEASIDE, ILAYA I, RIVERSIDE, and POBLACION ZONE = 4 total
  assert.equal(allPending.length, 4);
  assert.equal(allPending.filter((x) => x.zone.id === ILAYA_II_ZONE_ID).length, 4);
  assert.equal(allPending.filter((x) => x.zone.id === SEASIDE_ZONE_ID).length, 0);
  assert.equal(allPending.filter((x) => x.zone.id === ILAYA_I_ZONE_ID).length, 0);
  assert.equal(allPending.filter((x) => x.zone.id === RIVERSIDE_ZONE_ID).length, 0);
  assert.equal(allPending.filter((x) => x.zone.id === POBLACION_ZONE_ID).length, 0);

  allPending.forEach(({ record }) => {
    assert.equal(isRecordLocationPending(record), true);
    assert.equal(formatRecordCoordLabel(record), LOCATION_PENDING_LABEL);
  });

  const seasidePendingOnly = filterFareRecordsByStatus(SEASIDE_ZONE_SEED_RECORDS, "pending");
  assert.equal(seasidePendingOnly.length, 0);

  const seasideVerifiedOnly = filterFareRecordsByStatus(SEASIDE_ZONE_SEED_RECORDS, "verified");
  assert.equal(seasideVerifiedOnly.length, 16);

  const ilayaIPendingOnly = filterFareRecordsByStatus(ILAYA_I_ZONE_SEED_RECORDS, "pending");
  assert.equal(ilayaIPendingOnly.length, 0);

  const ilayaIVerifiedOnly = filterFareRecordsByStatus(ILAYA_I_ZONE_SEED_RECORDS, "verified");
  assert.equal(ilayaIVerifiedOnly.length, 19);

  const riversidePendingOnly = filterFareRecordsByStatus(RIVERSIDE_ZONE_SEED_RECORDS, "pending");
  assert.equal(riversidePendingOnly.length, 0);

  const riversideVerifiedOnly = filterFareRecordsByStatus(RIVERSIDE_ZONE_SEED_RECORDS, "verified");
  assert.equal(riversideVerifiedOnly.length, 23);

  // Verifying CROSSING in ILAYA II ZONE updates pending count from 4 to 3 without affecting other zones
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
    3
  );
  assert.equal(
    getPendingVerificationRecords(
      verifiedCrossing.nextRecords,
      DEFAULT_TRICYCLE_FARE_ZONES,
      SEASIDE_ZONE_ID
    ).length,
    0
  );
  assert.equal(
    getPendingVerificationRecords(
      verifiedCrossing.nextRecords,
      DEFAULT_TRICYCLE_FARE_ZONES,
      ILAYA_I_ZONE_ID
    ).length,
    0
  );
  assert.equal(
    getPendingVerificationRecords(
      verifiedCrossing.nextRecords,
      DEFAULT_TRICYCLE_FARE_ZONES,
      RIVERSIDE_ZONE_ID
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

  // Untouched legacy DAC seed in ILAYA II ZONE auto-upgrades to DAIG with verified PhilAtlas coordinates
  const untouchedLegacyDac = {
    id: "tf_ilaya2_dac",
    zoneId: ILAYA_II_ZONE_ID,
    destination: "DAC",
    regularFare: 32.0,
    discountedFare: 25.6,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 8,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const dacUpgraded = migrateFareRecordsWithZoneSeeds([untouchedLegacyDac], [ILAYA_II_ZONE_ID]);
  assert.equal(dacUpgraded.changed, true);
  const upgradedDaig = dacUpgraded.records.find((r) => r.id === "tf_ilaya2_dac");
  assert.equal(upgradedDaig.destination, "DAIG");
  assert.equal(upgradedDaig.regularFare, 32.0);
  assert.equal(upgradedDaig.discountedFare, 25.6);
  assert.equal(upgradedDaig.latitude, 13.4427);
  assert.equal(upgradedDaig.longitude, 121.8485);
  assert.equal(upgradedDaig.locationVerified, true);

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

test("ILAYA I ZONE registration & seed contain exact 19 destinations, exact fares, and all 19 verified coordinates with zero pending", () => {
  const ilayaIZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === ILAYA_I_ZONE_ID);
  assert.ok(ilayaIZone);
  assert.equal(ilayaIZone.name, "ILAYA I ZONE");
  assert.equal(ilayaIZone.municipality, "Boac");
  assert.equal(ilayaIZone.province, "Marinduque");
  assert.equal(ilayaIZone.country, "Philippines");
  assert.equal(ilayaIZone.isActive, true);
  assert.equal(
    ilayaIZone.discountColumnLabel,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );
  assert.equal(
    ILAYA_I_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );

  assert.equal(ILAYA_I_ZONE_SEED_RECORDS.length, 19);
  const expected = [
    ["DAYPAY BRGY. HALL", "₱29.00", "₱23.20"],
    ["AGOT (PROPER)", "₱29.00", "₱23.20"],
    ["APITONG (DULO)", "₱31.00", "₱24.80"],
    ["SAWI (CROSSING)", "₱29.00", "₱23.20"],
    ["SAWI (TABERNA)", "₱31.00", "₱24.80"],
    ["BOTON (TONY MACAPUGAY)", "₱31.00", "₱24.80"],
    ["BALIMBING (TAGWAK CROSSING)", "₱33.00", "₱26.40"],
    ["TAGWAK-PAWA-BOUNDARY", "₱35.00", "₱28.00"],
    ["BALIMBING ROTONDA", "₱35.00", "₱28.00"],
    ["PAWA", "₱37.00", "₱29.60"],
    ["AGUMAYMAYAN (WAITING SHED)", "₱37.00", "₱29.60"],
    ["AGUMAYMAYAN (PROPER)", "₱53.00", "₱42.40"],
    ["BANTAY", "₱43.00", "₱34.40"],
    ["BANTAY (SITIO INGAS TAAS)", "₱53.00", "₱42.40"],
    ["PUYOG", "₱43.00", "₱34.40"],
    ["PUYOG (SITIO INGAS BABA)", "₱63.00", "₱50.40"],
    ["PANUGDUAN", "₱53.00", "₱42.40"],
    ["OGBAC", "₱53.00", "₱42.40"],
    ["PATAK-PATAK", "₱63.00", "₱50.40"]
  ];

  ILAYA_I_ZONE_SEED_RECORDS.forEach((rec, idx) => {
    assert.equal(rec.zoneId, ILAYA_I_ZONE_ID);
    assert.equal(rec.destination, expected[idx][0]);
    assert.equal(formatMatrixPeso(rec.regularFare), expected[idx][1]);
    assert.equal(formatMatrixPeso(rec.discountedFare), expected[idx][2]);
    assert.equal(rec.locationVerified, true);
    assert.equal(rec.mapVisibility, true);
    assert.equal(typeof rec.latitude, "number");
    assert.equal(typeof rec.longitude, "number");
    assert.equal(isRecordPlottableOnMap(rec), true);
    assert.equal(isRecordLocationPending(rec), false);
    const check = validateFareCoordinates({
      latitude: rec.latitude,
      longitude: rec.longitude,
      locationVerified: rec.locationVerified
    });
    assert.equal(check.valid, true, `${rec.destination} coordinate validation failed`);
  });

  // Verify no coordinate collision (< 0.00015 deg) among all 19 ILAYA I ZONE records
  for (let i = 0; i < ILAYA_I_ZONE_SEED_RECORDS.length; i++) {
    for (let j = i + 1; j < ILAYA_I_ZONE_SEED_RECORDS.length; j++) {
      const a = ILAYA_I_ZONE_SEED_RECORDS[i];
      const b = ILAYA_I_ZONE_SEED_RECORDS[j];
      const collides =
        Math.abs(a.latitude - b.latitude) < 0.00015 &&
        Math.abs(a.longitude - b.longitude) < 0.00015;
      assert.equal(collides, false, `${a.destination} collides with ${b.destination}`);
    }
  }

  const plottable = getPlottableFareRecords(ILAYA_I_ZONE_SEED_RECORDS, ILAYA_I_ZONE_ID);
  assert.equal(plottable.length, 19);
  assert.deepEqual(
    plottable.map((r) => r.destination),
    expected.map((e) => e[0])
  );
  const coordKeys = new Set(plottable.map((r) => `${r.latitude},${r.longitude}`));
  assert.equal(coordKeys.size, 19);

  const pending = filterFareRecordsByStatus(ILAYA_I_ZONE_SEED_RECORDS, "pending");
  assert.equal(pending.length, 0);

  const vp = computeZoneMapViewport(ILAYA_I_ZONE_SEED_RECORDS, ILAYA_I_ZONE_ID);
  assert.ok(vp.lat > 13.40 && vp.lat < 13.46);
  assert.ok(vp.lng > 121.85 && vp.lng < 121.92);
});

test("ILAYA I ZONE partial search, coordinate matching, Phase 3 upgrade migration, and zone-scoped admin CRUD work without affecting Phase 1 or Phase 2", () => {
  const ingasMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    ILAYA_I_ZONE_ID,
    "ingas"
  );
  assert.deepEqual(
    ingasMatches.map((r) => r.destination),
    ["BANTAY (SITIO INGAS TAAS)", "PUYOG (SITIO INGAS BABA)"]
  );

  const sawiMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    ILAYA_I_ZONE_ID,
    "sawi"
  );
  assert.deepEqual(
    sawiMatches.map((r) => r.destination),
    ["SAWI (CROSSING)", "SAWI (TABERNA)"]
  );

  // Zero cross-zone leakage
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SEASIDE_ZONE_ID, "patak").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, ILAYA_II_ZONE_ID, "panugduan").length,
    0
  );

  const daypayPin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.4521,
    121.854,
    0.1
  );
  assert.ok(daypayPin);
  assert.equal(daypayPin.zone.id, ILAYA_I_ZONE_ID);
  assert.equal(daypayPin.record.destination, "DAYPAY BRGY. HALL");

  const sawiCrossingPin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.445168,
    121.855394,
    0.1
  );
  assert.ok(sawiCrossingPin);
  assert.equal(sawiCrossingPin.zone.id, ILAYA_I_ZONE_ID);
  assert.equal(sawiCrossingPin.record.destination, "SAWI (CROSSING)");

  const pawaPin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.4519,
    121.8786,
    0.15
  );
  assert.ok(pawaPin);
  assert.equal(pawaPin.zone.id, ILAYA_I_ZONE_ID);
  assert.equal(pawaPin.record.destination, "PAWA");

  // Incremental migration from Phase 1 + Phase 2 persisted DB adds all 19 ILAYA I and 23 RIVERSIDE records safely
  const phase2Persisted = [...ILAYA_II_SEED_RECORDS, ...SEASIDE_ZONE_SEED_RECORDS].map((r) =>
    r.destination === "CAPITOL" ? { ...r, regularFare: 24.0, discountedFare: 19.2 } : { ...r }
  );
  const migrated = migrateFareRecordsWithZoneSeeds(phase2Persisted, [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID
  ]);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID).length, 13);
  assert.equal(migrated.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 16);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_I_ZONE_ID).length, 19);
  assert.equal(migrated.records.filter((r) => r.zoneId === RIVERSIDE_ZONE_ID).length, 23);
  const preservedCapitol = migrated.records.find(
    (r) => r.zoneId === SEASIDE_ZONE_ID && r.destination === "CAPITOL"
  );
  assert.equal(preservedCapitol.regularFare, 24.0);

  // Untouched earlier Phase 3 pending seed records in localStorage auto-upgrade to verified coordinates cleanly
  const untouchedIlayaIPending = {
    id: "tf_ilaya1_daypay_brgy_hall",
    zoneId: ILAYA_I_ZONE_ID,
    destination: "DAYPAY BRGY. HALL",
    regularFare: 29.0,
    discountedFare: 23.2,
    latitude: null,
    longitude: null,
    locationVerified: false,
    mapVisibility: true,
    coordinateSource: null,
    sortOrder: 1,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const upgradedIlayaI = migrateFareRecordsWithZoneSeeds(
    [untouchedIlayaIPending],
    [ILAYA_I_ZONE_ID]
  );
  assert.equal(upgradedIlayaI.changed, true);
  const upgradedDaypay = upgradedIlayaI.records.find((r) => r.id === "tf_ilaya1_daypay_brgy_hall");
  assert.equal(upgradedDaypay.locationVerified, true);
  assert.equal(upgradedDaypay.latitude, 13.4521);
  assert.equal(upgradedDaypay.longitude, 121.854);

  // Commuter cannot mutate ILAYA I ZONE records
  const daypay = ILAYA_I_ZONE_SEED_RECORDS.find((r) => r.destination === "DAYPAY BRGY. HALL");
  const commuterAttempt = updateTricycleFareRecord({
    role: "commuter",
    actor: "Commuter",
    recordId: daypay.id,
    patch: {
      destination: "DAYPAY BRGY. HALL",
      regularFare: 30,
      discountedFare: 24,
      latitude: 13.4522,
      longitude: 121.8541,
      locationVerified: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS
  });
  assert.equal(commuterAttempt.ok, false);

  // Authorized administrator updates DAYPAY BRGY. HALL fare & GPS without modifying Phase 1 or Phase 2
  const adminUpdate = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: daypay.id,
    patch: {
      destination: "DAYPAY BRGY. HALL",
      regularFare: 30.0,
      discountedFare: 24.0,
      latitude: 13.451929,
      longitude: 121.854087,
      locationVerified: true,
      mapVisibility: true,
      coordinateSource: "Verified Field Survey"
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS,
    nowMs: 1735702000000
  });
  assert.equal(adminUpdate.ok, true);
  assert.equal(adminUpdate.auditEntry.zoneId, ILAYA_I_ZONE_ID);
  assert.equal(adminUpdate.auditEntry.zoneName, "ILAYA I ZONE");
  assert.equal(getPlottableFareRecords(adminUpdate.nextRecords, ILAYA_I_ZONE_ID).length, 19);
  assert.deepEqual(
    adminUpdate.nextRecords.filter((r) => r.zoneId === ILAYA_II_ZONE_ID),
    ILAYA_II_SEED_RECORDS
  );
  assert.deepEqual(
    adminUpdate.nextRecords.filter((r) => r.zoneId === SEASIDE_ZONE_ID),
    SEASIDE_ZONE_SEED_RECORDS
  );
});

test("RIVERSIDE ZONE registration & seed contain exact 23 destinations, exact fares, and all 23 verified coordinates with zero pending", () => {
  const riversideZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === RIVERSIDE_ZONE_ID);
  assert.ok(riversideZone);
  assert.equal(riversideZone.name, "RIVERSIDE ZONE");
  assert.equal(riversideZone.municipality, "Boac");
  assert.equal(riversideZone.province, "Marinduque");
  assert.equal(riversideZone.country, "Philippines");
  assert.equal(riversideZone.isActive, true);
  assert.equal(
    riversideZone.discountColumnLabel,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );
  assert.equal(
    RIVERSIDE_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );

  assert.equal(RIVERSIDE_ZONE_SEED_RECORDS.length, 23);
  const expected = [
    ["BANTAD (LEANOS HOUSE)", "₱23.00", "₱18.40"],
    ["BANTAD (TRIVIO CROSSING)", "₱25.00", "₱20.00"],
    ["BANTAD (DAR)", "₱25.00", "₱20.00"],
    ["BANTAUYAN (ST. CLAIRE)", "₱27.00", "₱21.60"],
    ["TANZA (MSC BULIASNIN BOUNDARY)", "₱25.00", "₱20.00"],
    ["MALIGAYA", "₱35.00", "₱28.00"],
    ["TABI (LABAS/LOOB)", "₱23.00", "₱18.40"],
    ["PORAS (CHURCH)", "₱23.00", "₱18.40"],
    ["PORAS (PILI BOUNDARY)", "₱25.00", "₱20.00"],
    ["LUPAC (BRIDGE)", "₱25.00", "₱20.00"],
    ["LUPAC (BAYANA/CHAPEL/CENTRO)", "₱27.00", "₱21.60"],
    ["TABIGUE LABAS", "₱27.00", "₱21.60"],
    ["TABIGUE (DULO)", "₱29.00", "₱23.20"],
    ["LUPAC (APLAYA)", "₱29.00", "₱23.20"],
    ["LUPAC (MAMULO)", "₱31.00", "₱24.80"],
    ["BALOGO (OLIVAR)", "₱25.00", "₱20.00"],
    ["BALOGO (APLAYA)", "₱27.00", "₱21.60"],
    ["PILI", "₱27.00", "₱21.60"],
    ["BALOGO BRGY. ROAD (APLAYA)", "₱29.00", "₱23.20"],
    ["BULIASNIN CHAPEL", "₱23.00", "₱18.40"],
    ["BULIASNIN (GUNZING LEAL)", "₱25.00", "₱20.00"],
    ["BULIASNIN – MABOLO", "₱27.00", "₱21.60"],
    ["BULIASNIN APLAYA", "₱29.00", "₱23.20"]
  ];

  RIVERSIDE_ZONE_SEED_RECORDS.forEach((rec, idx) => {
    assert.equal(rec.zoneId, RIVERSIDE_ZONE_ID);
    assert.equal(rec.destination, expected[idx][0]);
    assert.equal(formatMatrixPeso(rec.regularFare), expected[idx][1]);
    assert.equal(formatMatrixPeso(rec.discountedFare), expected[idx][2]);
    assert.equal(rec.locationVerified, true);
    assert.equal(rec.mapVisibility, true);
    assert.equal(typeof rec.latitude, "number");
    assert.equal(typeof rec.longitude, "number");
    assert.equal(isRecordPlottableOnMap(rec), true);
    assert.equal(isRecordLocationPending(rec), false);
    const check = validateFareCoordinates({
      latitude: rec.latitude,
      longitude: rec.longitude,
      locationVerified: rec.locationVerified
    });
    assert.equal(check.valid, true, `${rec.destination} coordinate validation failed`);
  });

  // Verify no coordinate collision (< 0.00015 deg) among all 23 RIVERSIDE ZONE records
  for (let i = 0; i < RIVERSIDE_ZONE_SEED_RECORDS.length; i++) {
    for (let j = i + 1; j < RIVERSIDE_ZONE_SEED_RECORDS.length; j++) {
      const a = RIVERSIDE_ZONE_SEED_RECORDS[i];
      const b = RIVERSIDE_ZONE_SEED_RECORDS[j];
      const collides =
        Math.abs(a.latitude - b.latitude) < 0.00015 &&
        Math.abs(a.longitude - b.longitude) < 0.00015;
      assert.equal(collides, false, `${a.destination} collides with ${b.destination}`);
    }
  }

  const plottable = getPlottableFareRecords(RIVERSIDE_ZONE_SEED_RECORDS, RIVERSIDE_ZONE_ID);
  assert.equal(plottable.length, 23);
  assert.deepEqual(
    plottable.map((r) => r.destination),
    expected.map((e) => e[0])
  );
  const coordKeys = new Set(plottable.map((r) => `${r.latitude},${r.longitude}`));
  assert.equal(coordKeys.size, 23);

  const pending = filterFareRecordsByStatus(RIVERSIDE_ZONE_SEED_RECORDS, "pending");
  assert.equal(pending.length, 0);

  const vp = computeZoneMapViewport(RIVERSIDE_ZONE_SEED_RECORDS, RIVERSIDE_ZONE_ID);
  assert.ok(vp.lat > 13.45 && vp.lat < 13.48);
  assert.ok(vp.lng > 121.81 && vp.lng < 121.85);
});

test("RIVERSIDE ZONE partial search, coordinate matching, Phase 4 upgrade migration, and zone-scoped admin CRUD work without affecting Phases 1-3", () => {
  const lupacMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    RIVERSIDE_ZONE_ID,
    "lupac"
  );
  assert.deepEqual(
    lupacMatches.map((r) => r.destination),
    ["LUPAC (BRIDGE)", "LUPAC (BAYANA/CHAPEL/CENTRO)", "LUPAC (APLAYA)", "LUPAC (MAMULO)"]
  );

  const aplayaMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    RIVERSIDE_ZONE_ID,
    "aplaya"
  );
  assert.deepEqual(
    aplayaMatches.map((r) => r.destination),
    [
      "LUPAC (APLAYA)",
      "BALOGO (APLAYA)",
      "BALOGO BRGY. ROAD (APLAYA)",
      "BULIASNIN APLAYA"
    ]
  );

  const buliasninMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    RIVERSIDE_ZONE_ID,
    "buliasnin"
  );
  assert.equal(buliasninMatches.length, 5);

  const bantadMatches = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    RIVERSIDE_ZONE_ID,
    "bantad"
  );
  assert.deepEqual(
    bantadMatches.map((r) => r.destination),
    ["BANTAD (LEANOS HOUSE)", "BANTAD (TRIVIO CROSSING)", "BANTAD (DAR)"]
  );

  // Zero cross-zone leakage across all 4 zones
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, ILAYA_I_ZONE_ID, "lupac").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SEASIDE_ZONE_ID, "buliasnin").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, ILAYA_II_ZONE_ID, "poras").length,
    0
  );

  const trivioPin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.456603,
    121.847829,
    0.1
  );
  assert.ok(trivioPin);
  assert.equal(trivioPin.zone.id, RIVERSIDE_ZONE_ID);
  assert.equal(trivioPin.record.destination, "BANTAD (TRIVIO CROSSING)");

  const stClairePin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.467014,
    121.851584,
    0.1
  );
  assert.ok(stClairePin);
  assert.equal(stClairePin.zone.id, RIVERSIDE_ZONE_ID);
  assert.equal(stClairePin.record.destination, "BANTAUYAN (ST. CLAIRE)");

  const lupacBridgePin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.457266,
    121.826076,
    0.1
  );
  assert.ok(lupacBridgePin);
  assert.equal(lupacBridgePin.zone.id, RIVERSIDE_ZONE_ID);
  assert.equal(lupacBridgePin.record.destination, "LUPAC (BRIDGE)");

  const porasChurchPin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.458106,
    121.831866,
    0.1
  );
  assert.ok(porasChurchPin);
  assert.equal(porasChurchPin.zone.id, RIVERSIDE_ZONE_ID);
  assert.equal(porasChurchPin.record.destination, "PORAS (CHURCH)");

  const buliasninChapelPin = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.459939,
    121.83747,
    0.1
  );
  assert.ok(buliasninChapelPin);
  assert.equal(buliasninChapelPin.zone.id, RIVERSIDE_ZONE_ID);
  assert.equal(buliasninChapelPin.record.destination, "BULIASNIN CHAPEL");

  // Incremental migration from Phase 1 + Phase 2 + Phase 3 persisted DB adds all 23 RIVERSIDE ZONE records safely
  const phase3Persisted = [
    ...ILAYA_II_SEED_RECORDS,
    ...SEASIDE_ZONE_SEED_RECORDS,
    ...ILAYA_I_ZONE_SEED_RECORDS
  ].map((r) =>
    r.destination === "PAWA" ? { ...r, regularFare: 39.0, discountedFare: 31.2 } : { ...r }
  );
  const migrated = migrateFareRecordsWithZoneSeeds(phase3Persisted, [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID,
    ILAYA_I_ZONE_ID
  ]);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID).length, 13);
  assert.equal(migrated.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 16);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_I_ZONE_ID).length, 19);
  assert.equal(migrated.records.filter((r) => r.zoneId === RIVERSIDE_ZONE_ID).length, 23);
  const preservedPawa = migrated.records.find(
    (r) => r.zoneId === ILAYA_I_ZONE_ID && r.destination === "PAWA"
  );
  assert.equal(preservedPawa.regularFare, 39.0);

  // Commuter cannot mutate RIVERSIDE ZONE records
  const bantad = RIVERSIDE_ZONE_SEED_RECORDS.find(
    (r) => r.destination === "BANTAD (LEANOS HOUSE)"
  );
  const commuterAttempt = updateTricycleFareRecord({
    role: "commuter",
    actor: "Commuter",
    recordId: bantad.id,
    patch: {
      destination: "BANTAD (LEANOS HOUSE)",
      regularFare: 25,
      discountedFare: 20,
      latitude: 13.4522,
      longitude: 121.8458,
      locationVerified: true
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS
  });
  assert.equal(commuterAttempt.ok, false);

  // Authorized administrator updates BANTAD (LEANOS HOUSE) without modifying Phases 1-3
  const adminUpdate = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: bantad.id,
    patch: {
      destination: "BANTAD (LEANOS HOUSE)",
      regularFare: 24.0,
      discountedFare: 19.2,
      latitude: 13.45221,
      longitude: 121.84576,
      locationVerified: true,
      mapVisibility: true,
      coordinateSource: "Verified Field Survey"
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS,
    nowMs: 1735703000000
  });
  assert.equal(adminUpdate.ok, true);
  assert.equal(adminUpdate.auditEntry.zoneId, RIVERSIDE_ZONE_ID);
  assert.equal(adminUpdate.auditEntry.zoneName, "RIVERSIDE ZONE");
  assert.equal(getPlottableFareRecords(adminUpdate.nextRecords, RIVERSIDE_ZONE_ID).length, 23);
  assert.deepEqual(
    adminUpdate.nextRecords.filter((r) => r.zoneId === ILAYA_II_ZONE_ID),
    ILAYA_II_SEED_RECORDS
  );
  assert.deepEqual(
    adminUpdate.nextRecords.filter((r) => r.zoneId === SEASIDE_ZONE_ID),
    SEASIDE_ZONE_SEED_RECORDS
  );
  assert.deepEqual(
    adminUpdate.nextRecords.filter((r) => r.zoneId === ILAYA_I_ZONE_ID),
    ILAYA_I_ZONE_SEED_RECORDS
  );
});

test("POBLACION ZONE registration & seed contain exact 4 official fare entries, 5 grouped sublocations (8 map pins), and zero pending", () => {
  const poblacionZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === POBLACION_ZONE_ID);
  assert.ok(poblacionZone);
  assert.equal(poblacionZone.name, "POBLACION ZONE");
  assert.equal(poblacionZone.municipality, "Boac");
  assert.equal(poblacionZone.province, "Marinduque");
  assert.equal(poblacionZone.country, "Philippines");
  assert.equal(poblacionZone.isActive, true);
  assert.equal(poblacionZone.sortOrder, 5);
  assert.equal(
    poblacionZone.discountColumnLabel,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );
  assert.equal(
    POBLACION_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );

  assert.equal(POBLACION_ZONE_SEED_RECORDS.length, 4);
  const expected = [
    ["Poblacion (Mercado, Murallon, Isok I & Isok II, Tampus)", "₱23.00", "₱18.40"],
    ["Poblacion – High Town", "₱37.00", "₱29.60"],
    ["High Town - Poblacion", "₱23.00", "₱18.40"],
    ["Maygayo", "₱25.00", "₱20.00"]
  ];

  POBLACION_ZONE_SEED_RECORDS.forEach((rec, idx) => {
    assert.equal(rec.zoneId, POBLACION_ZONE_ID);
    assert.equal(rec.destination, expected[idx][0]);
    assert.equal(formatMatrixPeso(rec.regularFare), expected[idx][1]);
    assert.equal(formatMatrixPeso(rec.discountedFare), expected[idx][2]);
    assert.equal(rec.locationVerified, true);
    assert.equal(rec.mapVisibility, true);
    assert.equal(typeof rec.latitude, "number");
    assert.equal(typeof rec.longitude, "number");
    assert.equal(isRecordPlottableOnMap(rec), true);
    assert.equal(isRecordLocationPending(rec), false);
    const check = validateFareCoordinates({
      latitude: rec.latitude,
      longitude: rec.longitude,
      locationVerified: rec.locationVerified
    });
    assert.equal(check.valid, true, `${rec.destination} coordinate validation failed`);
  });

  // Grouped first entry stays 1 official fare record covering 5 distinct sublocations on map
  const grouped = POBLACION_ZONE_SEED_RECORDS[0];
  assert.ok(Array.isArray(grouped.sublocations));
  assert.deepEqual(
    grouped.sublocations.map((s) => s.name),
    ["Mercado", "Murallon", "Isok I", "Isok II", "Tampus"]
  );

  const plottable = getPlottableFareRecords(POBLACION_ZONE_SEED_RECORDS, POBLACION_ZONE_ID);
  assert.equal(plottable.length, 4);

  const markers = getZoneMapMarkers(POBLACION_ZONE_SEED_RECORDS, POBLACION_ZONE_ID);
  assert.equal(markers.length, 8);
  assert.deepEqual(
    markers.map((m) => m.label),
    [
      "Mercado",
      "Murallon",
      "Isok I",
      "Isok II",
      "Tampus",
      "Poblacion – High Town",
      "High Town - Poblacion",
      "Maygayo"
    ]
  );

  // Every marker linked to the grouped entry points back to ₱23.00 / ₱18.40
  markers.slice(0, 5).forEach((m) => {
    assert.equal(m.record.id, grouped.id);
    assert.equal(formatMatrixPeso(m.record.regularFare), "₱23.00");
    assert.equal(formatMatrixPeso(m.record.discountedFare), "₱18.40");
  });

  // Verify no coordinate collision (< 0.00015 deg) among all 8 POBLACION ZONE map pins
  for (let i = 0; i < markers.length; i++) {
    for (let j = i + 1; j < markers.length; j++) {
      const a = markers[i];
      const b = markers[j];
      const collides =
        Math.abs(a.latitude - b.latitude) < 0.00015 &&
        Math.abs(a.longitude - b.longitude) < 0.00015;
      assert.equal(collides, false, `${a.label} collides with ${b.label}`);
    }
  }

  assert.equal(filterFareRecordsByStatus(POBLACION_ZONE_SEED_RECORDS, "pending").length, 0);

  const vp = computeZoneMapViewport(POBLACION_ZONE_SEED_RECORDS, POBLACION_ZONE_ID);
  assert.ok(vp.lat > 13.435 && vp.lat < 13.455);
  assert.ok(vp.lng > 121.83 && vp.lng < 121.855);
});

test("POBLACION ZONE alias search, sublocation matching, Phase 5 migration, and admin CRUD preserve Phases 1-4", () => {
  // Individual search terms for Mercado, Murallon, Isok I, Isok II, Tampus return the single grouped entry
  for (const term of ["mercado", "murallon", "isok i", "isok ii", "tampus", "isok 1", "isok 2"]) {
    const hits = filterFareRecordsByZoneAndQuery(
      ALL_DEFAULT_SEED_RECORDS,
      POBLACION_ZONE_ID,
      term
    );
    assert.equal(hits.length, 1, `Expected 1 grouped hit for "${term}"`);
    assert.equal(
      hits[0].destination,
      "Poblacion (Mercado, Murallon, Isok I & Isok II, Tampus)"
    );
    const sub = findMatchingSublocation(hits[0], term);
    assert.ok(sub, `Expected sublocation match for "${term}"`);
  }

  // Exact sublocation disambiguation for Isok I vs Isok II & Tampus
  const grouped = POBLACION_ZONE_SEED_RECORDS[0];
  assert.equal(findMatchingSublocation(grouped, "Isok I")?.name, "Isok I");
  assert.equal(findMatchingSublocation(grouped, "isok ii")?.name, "Isok II");
  assert.equal(findMatchingSublocation(grouped, "tampus")?.name, "Tampus");

  // Search High Town & Maygayo
  const highTownHits = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    POBLACION_ZONE_ID,
    "high town"
  );
  assert.deepEqual(
    highTownHits.map((r) => r.destination),
    ["Poblacion – High Town", "High Town - Poblacion"]
  );
  const maygayoHits = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    POBLACION_ZONE_ID,
    "maygayo"
  );
  assert.deepEqual(
    maygayoHits.map((r) => r.destination),
    ["Maygayo"]
  );

  // Zero cross-zone leakage into Phases 1-4
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, RIVERSIDE_ZONE_ID, "maygayo").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, ILAYA_I_ZONE_ID, "murallon").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SEASIDE_ZONE_ID, "tampus").length,
    0
  );

  // Coordinate matching resolves Tampus, Isok II, High Town, and Maygayo accurately
  const tampusMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.4474,
    121.8478,
    0.1
  );
  assert.ok(tampusMatch);
  assert.equal(tampusMatch.zone.id, POBLACION_ZONE_ID);
  assert.equal(tampusMatch.sublocationName, "Tampus");
  assert.equal(tampusMatch.record.destination, grouped.destination);

  const maygayoMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.438606,
    121.847648,
    0.1
  );
  assert.ok(maygayoMatch);
  assert.equal(maygayoMatch.zone.id, POBLACION_ZONE_ID);
  assert.equal(maygayoMatch.record.destination, "Maygayo");

  // Phase 4 -> Phase 5 non-destructive upgrade migration preserves Phase 1-4 records and adds 4 Poblacion entries
  const phase4Persisted = [
    ...ILAYA_II_SEED_RECORDS,
    ...SEASIDE_ZONE_SEED_RECORDS,
    ...ILAYA_I_ZONE_SEED_RECORDS,
    ...RIVERSIDE_ZONE_SEED_RECORDS
  ].map((r) =>
    r.destination === "PORAS (CHURCH)" ? { ...r, regularFare: 25.0, discountedFare: 20.0 } : { ...r }
  );
  const migrated = migrateFareRecordsWithZoneSeeds(phase4Persisted, [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID,
    ILAYA_I_ZONE_ID,
    RIVERSIDE_ZONE_ID
  ]);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID).length, 13);
  assert.equal(migrated.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 16);
  assert.equal(migrated.records.filter((r) => r.zoneId === ILAYA_I_ZONE_ID).length, 19);
  assert.equal(migrated.records.filter((r) => r.zoneId === RIVERSIDE_ZONE_ID).length, 23);
  assert.equal(migrated.records.filter((r) => r.zoneId === POBLACION_ZONE_ID).length, 4);
  assert.equal(
    migrated.records.find((r) => r.destination === "PORAS (CHURCH)")?.regularFare,
    25.0
  );

  // Admin alias & fare update scoped cleanly to POBLACION ZONE
  const maygayo = POBLACION_ZONE_SEED_RECORDS.find((r) => r.destination === "Maygayo");
  const commuterAttempt = updateTricycleFareRecord({
    role: "commuter",
    actor: "Commuter",
    recordId: maygayo.id,
    patch: { destination: "Maygayo", regularFare: 30, discountedFare: 24 },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS
  });
  assert.equal(commuterAttempt.ok, false);

  const adminUpdate = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Admin Monitor",
    recordId: maygayo.id,
    patch: {
      destination: "Maygayo",
      regularFare: 26.0,
      discountedFare: 20.8,
      aliases: ["Sitio Maygayo", "Daig-Maygayo", "Maygayo Court"]
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS,
    nowMs: 1735704000000
  });
  assert.equal(adminUpdate.ok, true);
  assert.equal(adminUpdate.auditEntry.zoneId, POBLACION_ZONE_ID);
  assert.equal(adminUpdate.auditEntry.zoneName, "POBLACION ZONE");
  assert.match(adminUpdate.auditEntry.summary, /Aliases set/i);
  assert.equal(
    filterFareRecordsByZoneAndQuery(adminUpdate.nextRecords, POBLACION_ZONE_ID, "maygayo court").length,
    1
  );
  assert.deepEqual(
    adminUpdate.nextRecords.filter((r) => r.zoneId === RIVERSIDE_ZONE_ID),
    RIVERSIDE_ZONE_SEED_RECORDS
  );
});

test("PHASE 6 — SPECIAL ZONE I registration, exact 9 Cawit Crossing records, notices, verified coords, and zero pending", () => {
  const specialZone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === SPECIAL_ZONE_I_ID);
  assert.ok(specialZone);
  assert.equal(specialZone.name, "SPECIAL ZONE I");
  assert.equal(specialZone.code, "SPECIAL-I");
  assert.equal(specialZone.municipality, "Boac");
  assert.equal(specialZone.province, "Marinduque");
  assert.equal(specialZone.country, "Philippines");
  assert.equal(specialZone.isActive, true);
  assert.equal(
    SPECIAL_ZONE_I_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );
  assert.equal(specialZone.discountColumnLabel, SPECIAL_ZONE_I_DISCOUNT_COLUMN_LABEL);

  // Origin CAWIT CROSSING verified
  assert.ok(specialZone.origin);
  assert.equal(specialZone.origin.name, "CAWIT CROSSING");
  assert.equal(specialZone.origin.latitude, SPECIAL_ZONE_I_ORIGIN.latitude);
  assert.equal(specialZone.origin.longitude, SPECIAL_ZONE_I_ORIGIN.longitude);
  assert.equal(
    validateFareCoordinates({
      latitude: specialZone.origin.latitude,
      longitude: specialZone.origin.longitude,
      locationVerified: true
    }).valid,
    true
  );

  // Official Separate Night Trip Fare Notice
  assert.ok(specialZone.nightTripNotice);
  assert.equal(specialZone.nightTripNotice.title, "SPECIAL NIGHT TRIP FARE");
  assert.equal(specialZone.nightTripNotice.operatingPeriod, "9:00 PM – 4:00 AM");
  assert.equal(specialZone.nightTripNotice.baseDistanceKm, 3);
  assert.equal(specialZone.nightTripNotice.baseFare, 135.0);
  assert.equal(specialZone.nightTripNotice.additionalPerKmFare, 10.0);
  assert.equal(
    specialZone.nightTripNotice.additionalLabel,
    "₱10.00 for every kilometer thereafter."
  );
  assert.equal(SPECIAL_ZONE_I_NIGHT_TRIP_NOTICE.baseFare, 135.0);

  // Official Passenger Capacity Notice (scoped only to Special Zone I)
  assert.equal(
    specialZone.passengerCapacityNotice,
    "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS."
  );
  assert.equal(
    SPECIAL_ZONE_I_PASSENGER_CAPACITY_NOTICE,
    "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS."
  );
  for (const other of DEFAULT_TRICYCLE_FARE_ZONES.filter((z) => z.id !== SPECIAL_ZONE_I_ID)) {
    assert.equal(other.origin, undefined);
    if (other.id !== SPECIAL_ZONE_II_ID && other.id !== ILAYA_II_ZONE_ID) {
      assert.equal(other.nightTripNotice, undefined);
      assert.equal(other.passengerCapacityNotice, undefined);
    }
  }

  // Exact 9 official destination records and fares (verbatim names & exact amounts)
  assert.equal(SPECIAL_ZONE_I_SEED_RECORDS.length, 9);
  const expected = [
    ["Cawit Crossing to Cawit Ilaya", 19.0, 15.2],
    ["Cawit Crossing to Purok 7", 29.0, 23.2],
    ["Cawit Crossing to Cawit Sitio Mangyan", 29.0, 23.2],
    ["Cawit Crossing to Brgy. Tugos", 49.0, 39.2],
    ["Cawit Crossing to Sitio Kansurok", 99.0, 79.2],
    ["Cawit Crossing to Bundok Duyay", 59.0, 47.2],
    ["Cawit Crossing to Duyay Brgy. Hall", 59.0, 47.2],
    ["Cawit Crossing to Sitio Alulod", 69.0, 55.2],
    ["Cawit Crossing to Sitio Banhigan", 99.0, 79.2]
  ];
  assert.deepEqual(
    SPECIAL_ZONE_I_SEED_RECORDS.map((r) => [r.destination, r.regularFare, r.discountedFare]),
    expected
  );

  // Zero pending verification — all 9 verified, visible, inside Marinduque bounds, and distinct from origin
  for (const rec of SPECIAL_ZONE_I_SEED_RECORDS) {
    assert.equal(rec.zoneId, SPECIAL_ZONE_I_ID);
    assert.equal(rec.locationVerified, true);
    assert.equal(rec.mapVisibility, true);
    assert.equal(isRecordLocationPending(rec), false);
    assert.equal(isRecordPlottableOnMap(rec), true);
    assert.ok(typeof rec.latitude === "number" && typeof rec.longitude === "number");
    assert.ok(rec.coordinateSource && rec.coordinateSource.length > 8);
    const notOnOrigin =
      Math.abs(rec.latitude - SPECIAL_ZONE_I_ORIGIN.latitude) >= 0.00015 ||
      Math.abs(rec.longitude - SPECIAL_ZONE_I_ORIGIN.longitude) >= 0.00015;
    assert.equal(notOnOrigin, true, `${rec.destination} collides with origin`);
  }

  assert.equal(filterFareRecordsByStatus(SPECIAL_ZONE_I_SEED_RECORDS, "pending").length, 0);
  const markers = getZoneMapMarkers(SPECIAL_ZONE_I_SEED_RECORDS, SPECIAL_ZONE_I_ID);
  assert.equal(markers.length, 9);

  // Real OSM corridor & origin-to-destination route paths exist for all 9 seeded destinations
  const corridors = getZoneCorridorSegments(SPECIAL_ZONE_I_ID);
  assert.equal(corridors.length, 3);
  for (const rec of SPECIAL_ZONE_I_SEED_RECORDS) {
    const path = getZoneOriginRoutePath(SPECIAL_ZONE_I_ID, rec, SPECIAL_ZONE_I_ORIGIN);
    assert.ok(Array.isArray(path) && path.length >= 6, `Expected OSM road path for ${rec.destination}`);
    assert.deepEqual(path[0], [SPECIAL_ZONE_I_ORIGIN.latitude, SPECIAL_ZONE_I_ORIGIN.longitude]);
    assert.deepEqual(path[path.length - 1], [rec.latitude, rec.longitude]);
  }

  // Graceful route fallback for custom added destinations & stripOriginPrefix check
  const customPath = getZoneOriginRoutePath(
    SPECIAL_ZONE_I_ID,
    { id: "tf_custom_stop", latitude: 13.385, longitude: 121.85 },
    SPECIAL_ZONE_I_ORIGIN
  );
  assert.equal(customPath.length, 2);
  assert.equal(
    stripOriginPrefix("Cawit Crossing to Sitio Kansurok", "CAWIT CROSSING"),
    "Sitio Kansurok"
  );
  assert.equal(stripOriginPrefix("Cawit Crossing to Purok 7", "CAWIT CROSSING"), "Purok 7");

  // Viewport includes origin Cawit Crossing and easternmost Duyay/Tugos destinations
  const vp = computeZoneMapViewport(
    SPECIAL_ZONE_I_SEED_RECORDS,
    SPECIAL_ZONE_I_ID,
    SPECIAL_ZONE_I_ORIGIN
  );
  assert.ok(vp.lat > 13.37 && vp.lat < 13.39);
  assert.ok(vp.lng > 121.845 && vp.lng < 121.865);
});

test("PHASE 6 — SPECIAL ZONE I search isolation, Phase 5->6 migration, and admin zone/record mutations", () => {
  // Partial search checks across all 9 destinations
  const queries = [
    ["cawit ilaya", ["Cawit Crossing to Cawit Ilaya"]],
    ["purok 7", ["Cawit Crossing to Purok 7"]],
    ["mangyan", ["Cawit Crossing to Cawit Sitio Mangyan"]],
    ["tugos", ["Cawit Crossing to Brgy. Tugos"]],
    ["kansurok", ["Cawit Crossing to Sitio Kansurok"]],
    ["bundok", ["Cawit Crossing to Bundok Duyay"]],
    ["brgy. hall", ["Cawit Crossing to Duyay Brgy. Hall"]],
    ["duyay", ["Cawit Crossing to Bundok Duyay", "Cawit Crossing to Duyay Brgy. Hall"]],
    ["alulod", ["Cawit Crossing to Sitio Alulod"]],
    ["banhigan", ["Cawit Crossing to Sitio Banhigan"]],
    ["ginaras", ["Cawit Crossing to Sitio Banhigan"]]
  ];
  for (const [q, expectedDests] of queries) {
    const hits = filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SPECIAL_ZONE_I_ID, q);
    assert.deepEqual(
      hits.map((h) => h.destination),
      expectedDests,
      `Mismatch for query "${q}"`
    );
  }

  // Zero cross-zone leakage into Phases 1-5
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SEASIDE_ZONE_ID, "kansurok").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, POBLACION_ZONE_ID, "banhigan").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SPECIAL_ZONE_I_ID, "murallon").length,
    0
  );
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SPECIAL_ZONE_I_ID, "santol").length,
    0
  );

  // Total pending verification remains strictly 4 (all in ILAYA II ZONE, 0 in Special Zone I)
  const pendingAll = getPendingVerificationRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES
  );
  assert.equal(pendingAll.length, 4);
  assert.equal(pendingAll.filter((p) => p.zone.id === SPECIAL_ZONE_I_ID).length, 0);

  // Phase 5 -> Phase 6 non-destructive migration preserves existing edits across all 5 zones
  const phase5Persisted = [
    ...ILAYA_II_SEED_RECORDS,
    ...SEASIDE_ZONE_SEED_RECORDS,
    ...ILAYA_I_ZONE_SEED_RECORDS,
    ...RIVERSIDE_ZONE_SEED_RECORDS,
    ...POBLACION_ZONE_SEED_RECORDS
  ].map((r) =>
    r.destination === "Maygayo" ? { ...r, regularFare: 27.0, discountedFare: 21.6 } : { ...r }
  );
  const migrated = migrateFareRecordsWithZoneSeeds(phase5Persisted, [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID,
    ILAYA_I_ZONE_ID,
    RIVERSIDE_ZONE_ID,
    POBLACION_ZONE_ID
  ]);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === SPECIAL_ZONE_I_ID).length, 9);
  assert.equal(migrated.records.find((r) => r.destination === "Maygayo")?.regularFare, 27.0);
  assert.equal(migrated.records.filter((r) => r.zoneId === SEASIDE_ZONE_ID).length, 16);

  // Admin role enforcement on zone settings update
  const deniedZoneEdit = updateTricycleFareZone({
    role: "commuter",
    actor: "Guest",
    zoneId: SPECIAL_ZONE_I_ID,
    patch: { isActive: false },
    zones: DEFAULT_TRICYCLE_FARE_ZONES
  });
  assert.equal(deniedZoneEdit.ok, false);

  // Validation rejects invalid night-trip fare & out-of-bounds origin
  const badNight = updateTricycleFareZone({
    role: "authorized_monitor",
    actor: "Admin",
    zoneId: SPECIAL_ZONE_I_ID,
    patch: {
      nightTripNotice: {
        ...SPECIAL_ZONE_I_NIGHT_TRIP_NOTICE,
        baseFare: 0
      }
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES
  });
  assert.equal(badNight.ok, false);

  const badOrigin = updateTricycleFareZone({
    role: "authorized_monitor",
    actor: "Admin",
    zoneId: SPECIAL_ZONE_I_ID,
    patch: {
      origin: { name: "CAWIT CROSSING", latitude: 14.5995, longitude: 120.9842 }
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES
  });
  assert.equal(badOrigin.ok, false);

  // Valid admin update to Special Zone I origin, night-trip notice, capacity, & publish status is isolated
  const okZoneEdit = updateTricycleFareZone({
    role: "authorized_monitor",
    actor: "Boac Admin",
    zoneId: SPECIAL_ZONE_I_ID,
    patch: {
      isActive: false,
      origin: {
        name: "CAWIT CROSSING",
        latitude: 13.3788,
        longitude: 121.8263,
        coordinateSource: "Verified Field GPS"
      },
      nightTripNotice: {
        ...SPECIAL_ZONE_I_NIGHT_TRIP_NOTICE,
        baseFare: 140.0
      },
      passengerCapacityNotice: "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS."
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    nowMs: 1735705000000
  });
  assert.equal(okZoneEdit.ok, true);
  assert.equal(okZoneEdit.zone.isActive, false);
  assert.equal(okZoneEdit.zone.nightTripNotice.baseFare, 140.0);
  assert.equal(okZoneEdit.auditEntry.action, "ZONE_UPDATE");
  assert.equal(okZoneEdit.auditEntry.zoneId, SPECIAL_ZONE_I_ID);
  assert.equal(getActiveFareZones(okZoneEdit.nextZones).length, 6);
  assert.deepEqual(
    okZoneEdit.nextZones.filter((z) => z.id !== SPECIAL_ZONE_I_ID),
    DEFAULT_TRICYCLE_FARE_ZONES.filter((z) => z.id !== SPECIAL_ZONE_I_ID)
  );
  // Confirm regular destination fare rows remain untouched by night trip notice change
  assert.equal(
    SPECIAL_ZONE_I_SEED_RECORDS.find((r) => r.destination === "Cawit Crossing to Sitio Kansurok")
      ?.regularFare,
    99.0
  );

  // Scoped admin destination fare update inside Special Zone I does not alter other zones
  const kansurok = SPECIAL_ZONE_I_SEED_RECORDS.find(
    (r) => r.destination === "Cawit Crossing to Sitio Kansurok"
  );
  const okRecEdit = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Boac Admin",
    recordId: kansurok.id,
    patch: {
      destination: kansurok.destination,
      regularFare: 100.0,
      discountedFare: 80.0
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS,
    nowMs: 1735705001000
  });
  assert.equal(okRecEdit.ok, true);
  assert.equal(okRecEdit.auditEntry.zoneId, SPECIAL_ZONE_I_ID);
  assert.equal(okRecEdit.auditEntry.zoneName, "SPECIAL ZONE I");
  assert.deepEqual(
    okRecEdit.nextRecords.filter((r) => r.zoneId === POBLACION_ZONE_ID),
    POBLACION_ZONE_SEED_RECORDS
  );
});

test("SPECIAL ZONE II registration, exact 2 asymmetric directional fare records, notices, verified coords, and real OSM directional routes", () => {
  const zone = DEFAULT_TRICYCLE_FARE_ZONES.find((z) => z.id === SPECIAL_ZONE_II_ID);
  assert.ok(zone);
  assert.equal(zone.name, "SPECIAL ZONE II");
  assert.equal(zone.code, "SPECIAL-II");
  assert.equal(zone.municipality, "Boac");
  assert.equal(zone.province, "Marinduque");
  assert.equal(zone.country, "Philippines");
  assert.equal(zone.isActive, true);
  assert.equal(zone.sortOrder, 7);
  assert.equal(
    zone.discountColumnLabel,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );
  assert.equal(
    SPECIAL_ZONE_II_DISCOUNT_COLUMN_LABEL,
    "Senior Citizen/PWD Student Fare (No I.D No Discount)"
  );

  // Separate Night Trip Fare & Passenger Capacity notices (never merged into regular fares)
  assert.ok(zone.nightTripNotice);
  assert.deepEqual(zone.nightTripNotice, SPECIAL_ZONE_II_NIGHT_TRIP_NOTICE);
  assert.equal(zone.nightTripNotice.title, "SPECIAL NIGHT TRIP FARE");
  assert.equal(zone.nightTripNotice.operatingPeriod, "9:00 PM – 4:00 AM");
  assert.equal(zone.nightTripNotice.baseDistanceKm, 3);
  assert.equal(zone.nightTripNotice.baseDistanceLabel, "First three (3) kilometers");
  assert.equal(zone.nightTripNotice.baseFare, 135.0);
  assert.equal(zone.nightTripNotice.additionalPerKmFare, 10.0);
  assert.equal(
    zone.nightTripNotice.additionalLabel,
    "₱10.00 for every kilometer thereafter."
  );
  assert.equal(
    zone.passengerCapacityNotice,
    "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS."
  );
  assert.equal(
    SPECIAL_ZONE_II_PASSENGER_CAPACITY_NOTICE,
    "MAXIMUM CAPACITY OF FIVE (5) PASSENGERS."
  );

  // Exact 2 official asymmetric directional fare records (no duplicate records, no invented destinations)
  assert.equal(SPECIAL_ZONE_II_SEED_RECORDS.length, 2);
  const outbound = SPECIAL_ZONE_II_SEED_RECORDS.find((r) => r.destination === "BAYAN - MANSIWAT");
  const inbound = SPECIAL_ZONE_II_SEED_RECORDS.find((r) => r.destination === "MANSIWAT - BAYAN");
  assert.ok(outbound);
  assert.ok(inbound);
  assert.equal(formatMatrixPeso(outbound.regularFare), "₱33.00");
  assert.equal(formatMatrixPeso(outbound.discountedFare), "₱26.40");
  assert.equal(formatMatrixPeso(inbound.regularFare), "₱23.00");
  assert.equal(formatMatrixPeso(inbound.discountedFare), "₱18.40");
  assert.notEqual(outbound.regularFare, inbound.regularFare);
  assert.notEqual(outbound.discountedFare, inbound.discountedFare);

  // Verified geography, zero pending verification, exact 2 plottable map markers
  assert.equal(outbound.latitude, SPECIAL_ZONE_II_MANSIWAT_COORD.latitude);
  assert.equal(outbound.longitude, SPECIAL_ZONE_II_MANSIWAT_COORD.longitude);
  assert.equal(inbound.latitude, SPECIAL_ZONE_II_BAYAN_COORD.latitude);
  assert.equal(inbound.longitude, SPECIAL_ZONE_II_BAYAN_COORD.longitude);
  for (const rec of SPECIAL_ZONE_II_SEED_RECORDS) {
    assert.equal(rec.zoneId, SPECIAL_ZONE_II_ID);
    assert.equal(rec.locationVerified, true);
    assert.equal(rec.mapVisibility, true);
    assert.equal(isRecordLocationPending(rec), false);
    assert.equal(isRecordPlottableOnMap(rec), true);
    assert.equal(
      validateFareCoordinates({
        latitude: rec.latitude,
        longitude: rec.longitude,
        locationVerified: rec.locationVerified
      }).valid,
      true
    );
  }
  assert.equal(filterFareRecordsByStatus(SPECIAL_ZONE_II_SEED_RECORDS, "pending").length, 0);
  assert.equal(filterFareRecordsByStatus(SPECIAL_ZONE_II_SEED_RECORDS, "verified").length, 2);
  const markers = getZoneMapMarkers(SPECIAL_ZONE_II_SEED_RECORDS, SPECIAL_ZONE_II_ID);
  assert.equal(markers.length, 2);

  // Ambient corridor segment & directional OSM road routes
  const corridors = getZoneCorridorSegments(SPECIAL_ZONE_II_ID);
  assert.equal(corridors.length, 1);
  assert.equal(corridors[0].length, 25);

  const outRoute = getDirectionalRouteInfo(
    SPECIAL_ZONE_II_ID,
    outbound,
    SPECIAL_ZONE_II_SEED_RECORDS
  );
  const inRoute = getDirectionalRouteInfo(
    SPECIAL_ZONE_II_ID,
    inbound,
    SPECIAL_ZONE_II_SEED_RECORDS
  );
  assert.ok(outRoute);
  assert.ok(inRoute);
  assert.equal(outRoute.isReturn, false);
  assert.equal(inRoute.isReturn, true);
  assert.equal(outRoute.fromLabel, "BAYAN");
  assert.equal(outRoute.toLabel, "MANSIWAT");
  assert.equal(inRoute.fromLabel, "MANSIWAT");
  assert.equal(inRoute.toLabel, "BAYAN");
  assert.equal(outRoute.reverseRecord?.id, inbound.id);
  assert.equal(inRoute.reverseRecord?.id, outbound.id);
  assert.equal(outRoute.path.length, 25);
  assert.equal(inRoute.path.length, 25);
  assert.deepEqual(outRoute.path[0], [
    SPECIAL_ZONE_II_BAYAN_COORD.latitude,
    SPECIAL_ZONE_II_BAYAN_COORD.longitude
  ]);
  assert.deepEqual(outRoute.path[outRoute.path.length - 1], [
    SPECIAL_ZONE_II_MANSIWAT_COORD.latitude,
    SPECIAL_ZONE_II_MANSIWAT_COORD.longitude
  ]);
  assert.deepEqual(inRoute.path[0], [
    SPECIAL_ZONE_II_MANSIWAT_COORD.latitude,
    SPECIAL_ZONE_II_MANSIWAT_COORD.longitude
  ]);
  assert.deepEqual(inRoute.path[inRoute.path.length - 1], [
    SPECIAL_ZONE_II_BAYAN_COORD.latitude,
    SPECIAL_ZONE_II_BAYAN_COORD.longitude
  ]);

  // Non-Special-Zone-II returns null
  assert.equal(
    getDirectionalRouteInfo(SPECIAL_ZONE_I_ID, SPECIAL_ZONE_I_SEED_RECORDS[0], SPECIAL_ZONE_I_SEED_RECORDS),
    null
  );

  // Admin coordinate adjustment dynamically updates route endpoints for both directions
  const adjustedRecords = SPECIAL_ZONE_II_SEED_RECORDS.map((r) =>
    r.id === outbound.id ? { ...r, latitude: 13.4301, longitude: 121.8471 } : r
  );
  const adjOut = getDirectionalRouteInfo(
    SPECIAL_ZONE_II_ID,
    adjustedRecords.find((r) => r.id === outbound.id),
    adjustedRecords
  );
  const adjIn = getDirectionalRouteInfo(
    SPECIAL_ZONE_II_ID,
    adjustedRecords.find((r) => r.id === inbound.id),
    adjustedRecords
  );
  assert.deepEqual(adjOut.path[adjOut.path.length - 1], [13.4301, 121.8471]);
  assert.deepEqual(adjIn.path[0], [13.4301, 121.8471]);
  assert.equal(adjOut.toCoord[0], 13.4301);
  assert.equal(adjIn.fromCoord[0], 13.4301);

  const vp = computeZoneMapViewport(SPECIAL_ZONE_II_SEED_RECORDS, SPECIAL_ZONE_II_ID);
  assert.ok(vp.lat > 13.425 && vp.lat < 13.455);
  assert.ok(vp.lng > 121.835 && vp.lng < 121.855);
});

test("SPECIAL ZONE II search, zero cross-zone leakage, Phase 6 to Phase 7 migration, and admin RBAC/isolation", () => {
  // All required query keywords find both directional records without duplicates
  for (const q of ["Special Zone II", "Bayan", "Mansiwat", "Mansiwa"]) {
    const matches = filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SPECIAL_ZONE_II_ID, q);
    assert.equal(matches.length, 2, `Expected 2 records for query "${q}"`);
    assert.deepEqual(
      matches.map((r) => r.destination),
      ["BAYAN - MANSIWAT", "MANSIWAT - BAYAN"]
    );
  }

  const outExact = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    SPECIAL_ZONE_II_ID,
    "Bayan - Mansiwat"
  );
  assert.deepEqual(
    outExact.map((r) => r.destination),
    ["BAYAN - MANSIWAT"]
  );

  const inExact = filterFareRecordsByZoneAndQuery(
    ALL_DEFAULT_SEED_RECORDS,
    SPECIAL_ZONE_II_ID,
    "Mansiwat - Bayan"
  );
  assert.deepEqual(
    inExact.map((r) => r.destination),
    ["MANSIWAT - BAYAN"]
  );

  // Zero cross-zone leakage into Special Zone I or Phases 1-5
  for (const otherZoneId of [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID,
    ILAYA_I_ZONE_ID,
    RIVERSIDE_ZONE_ID,
    POBLACION_ZONE_ID,
    SPECIAL_ZONE_I_ID
  ]) {
    assert.equal(
      filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, otherZoneId, "mansiwat").length,
      0,
      `Unexpected mansiwat leakage into ${otherZoneId}`
    );
  }
  assert.equal(
    filterFareRecordsByZoneAndQuery(ALL_DEFAULT_SEED_RECORDS, SPECIAL_ZONE_II_ID, "cawit").length,
    0
  );

  // Total pending verification remains strictly 4 (0 in Special Zone II)
  const allPending = getPendingVerificationRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES
  );
  assert.equal(allPending.length, 4);
  assert.equal(allPending.filter((p) => p.zone.id === SPECIAL_ZONE_II_ID).length, 0);

  // Non-destructive Phase 6 -> Phase 7 migration preserves Special Zone I custom edits
  const phase6Records = ALL_DEFAULT_SEED_RECORDS.filter((r) => r.zoneId !== SPECIAL_ZONE_II_ID).map(
    (r) =>
      r.id === "tf_spec1_cawit_ilaya"
        ? { ...r, regularFare: 21.0, discountedFare: 16.8 }
        : { ...r }
  );
  const phase6Seeded = [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID,
    ILAYA_I_ZONE_ID,
    RIVERSIDE_ZONE_ID,
    POBLACION_ZONE_ID,
    SPECIAL_ZONE_I_ID
  ];
  const migrated = migrateFareRecordsWithZoneSeeds(phase6Records, phase6Seeded);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.records.filter((r) => r.zoneId === SPECIAL_ZONE_II_ID).length, 2);
  assert.equal(migrated.records.filter((r) => r.zoneId === SPECIAL_ZONE_I_ID).length, 9);
  assert.equal(
    migrated.records.find((r) => r.id === "tf_spec1_cawit_ilaya")?.regularFare,
    21.0
  );
  assert.ok(migrated.seededZoneIds.includes(SPECIAL_ZONE_II_ID));

  // Commuter role cannot modify Special Zone II records or zone settings
  const outbound = SPECIAL_ZONE_II_SEED_RECORDS[0];
  assert.equal(
    updateTricycleFareRecord({
      role: "commuter",
      actor: "Commuter",
      recordId: outbound.id,
      patch: { destination: outbound.destination, regularFare: 50, discountedFare: 40 },
      zones: DEFAULT_TRICYCLE_FARE_ZONES,
      records: ALL_DEFAULT_SEED_RECORDS
    }).ok,
    false
  );
  assert.equal(
    updateTricycleFareZone({
      role: "commuter",
      actor: "Commuter",
      zoneId: SPECIAL_ZONE_II_ID,
      patch: { isActive: false },
      zones: DEFAULT_TRICYCLE_FARE_ZONES
    }).ok,
    false
  );

  // Authorized admin edits Special Zone II record & zone settings with audit logs and zero impact on other zones
  const recEdit = updateTricycleFareRecord({
    role: "authorized_monitor",
    actor: "Boac Admin",
    recordId: outbound.id,
    patch: {
      destination: outbound.destination,
      regularFare: 34.0,
      discountedFare: 27.2,
      latitude: 13.4297,
      longitude: 121.8467,
      locationVerified: true,
      coordinateSource: "Verified Admin Field GPS"
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    records: ALL_DEFAULT_SEED_RECORDS,
    nowMs: 1735706000000
  });
  assert.equal(recEdit.ok, true);
  assert.equal(recEdit.auditEntry.zoneId, SPECIAL_ZONE_II_ID);
  assert.equal(recEdit.auditEntry.zoneName, "SPECIAL ZONE II");
  assert.deepEqual(
    recEdit.nextRecords.filter((r) => r.zoneId === SPECIAL_ZONE_I_ID),
    SPECIAL_ZONE_I_SEED_RECORDS
  );
  // Return direction fare stays untouched when outbound fare is updated
  const inboundAfter = recEdit.nextRecords.find((r) => r.destination === "MANSIWAT - BAYAN");
  assert.equal(inboundAfter.regularFare, 23.0);
  assert.equal(inboundAfter.discountedFare, 18.4);

  const zoneEdit = updateTricycleFareZone({
    role: "authorized_monitor",
    actor: "Boac Admin",
    zoneId: SPECIAL_ZONE_II_ID,
    patch: {
      isActive: false,
      nightTripNotice: {
        ...SPECIAL_ZONE_II_NIGHT_TRIP_NOTICE,
        baseFare: 140.0
      }
    },
    zones: DEFAULT_TRICYCLE_FARE_ZONES,
    nowMs: 1735706001000
  });
  assert.equal(zoneEdit.ok, true);
  assert.equal(zoneEdit.auditEntry.action, "ZONE_UPDATE");
  assert.equal(zoneEdit.auditEntry.zoneId, SPECIAL_ZONE_II_ID);
  assert.equal(getActiveFareZones(zoneEdit.nextZones).length, 6);
  assert.deepEqual(
    zoneEdit.nextZones.filter((z) => z.id !== SPECIAL_ZONE_II_ID),
    DEFAULT_TRICYCLE_FARE_ZONES.filter((z) => z.id !== SPECIAL_ZONE_II_ID)
  );
});

test("Direct map fare display helpers omit Pending Verification text in public labels and search all 7 Boac zones independently", () => {
  const forbidden = /pending|awaiting|unverified|approval/i;
  assert.equal(forbidden.test(PUBLIC_FARE_LIST_LABEL), false);
  assert.equal(OFFICIAL_MAX_CAPACITY_LABEL, "Maximum capacity: Five (5) passengers");

  for (const rec of ALL_DEFAULT_SEED_RECORDS) {
    const publicLabel = formatPublicRecordCoordLabel(rec);
    assert.equal(
      forbidden.test(publicLabel),
      false,
      `Forbidden wording leaked into public label for ${rec.destination}: ${publicLabel}`
    );
  }

  // Unpositioned official ILAYA II records stay unverified internally (no fake GPS) yet return clean public label
  const crossing = ILAYA_II_SEED_RECORDS.find((r) => r.destination === "CROSSING");
  assert.equal(crossing.locationVerified, false);
  assert.equal(crossing.latitude, null);
  assert.equal(formatPublicRecordCoordLabel(crossing), PUBLIC_FARE_LIST_LABEL);

  // Confirmed pins render degree coordinates publicly
  const maybo = ILAYA_II_SEED_RECORDS.find((r) => r.destination === "MAYBO");
  assert.match(formatPublicRecordCoordLabel(maybo), /13\.4192° N, 121\.8545° E/);

  // Main-map cross-zone search finds both pinned and list-only official MTRB destinations without mixing zones
  const mayboHits = searchActiveFareRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    "maybo"
  );
  assert.ok(mayboHits.some((h) => h.zone.id === ILAYA_II_ZONE_ID && h.record.destination === "MAYBO"));

  const bahayIgatHits = searchActiveFareRecords(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    "bahay igat"
  );
  assert.equal(bahayIgatHits.length, 1);
  assert.equal(bahayIgatHits[0].zone.id, ILAYA_II_ZONE_ID);
  assert.equal(bahayIgatHits[0].record.regularFare, 68.0);
  assert.equal(bahayIgatHits[0].record.discountedFare, 54.4);

  // Search works across all 7 active Boac zones with exact zone attribution
  const sampleChecks = [
    ["tumapon", ILAYA_II_ZONE_ID],
    ["capitol", SEASIDE_ZONE_ID],
    ["pawa", ILAYA_I_ZONE_ID],
    ["lupac", RIVERSIDE_ZONE_ID],
    ["murallon", POBLACION_ZONE_ID],
    ["kansurok", SPECIAL_ZONE_I_ID],
    ["mansiwat", SPECIAL_ZONE_II_ID]
  ];
  for (const [query, expectedZoneId] of sampleChecks) {
    const hits = searchActiveFareRecords(
      ALL_DEFAULT_SEED_RECORDS,
      DEFAULT_TRICYCLE_FARE_ZONES,
      query
    );
    assert.ok(
      hits.some((h) => h.zone.id === expectedZoneId),
      `Expected search "${query}" to return a hit in ${expectedZoneId}`
    );
  }
});

test("ILAYA II ZONE Page 2 (POCTOY, BAMBAN, CATUBUGAN, BALAGASAN, MAINIT) migrates once without duplicates or Torrijos collision", () => {
  assert.equal(ILAYA_II_PAGE2_SEED_RECORDS.length, 5);
  const legacyEight = ILAYA_II_SEED_RECORDS.slice(0, 8).map((r) =>
    r.destination === "MAYBO" ? { ...r, regularFare: 34.0 } : { ...r }
  );

  // Legacy user with ilaya_ii_zone already seeded gets the 5 Page 2 records appended once
  const upgraded = migrateFareRecordsWithZoneSeeds(legacyEight, [
    ILAYA_II_ZONE_ID,
    SEASIDE_ZONE_ID,
    ILAYA_I_ZONE_ID,
    RIVERSIDE_ZONE_ID,
    POBLACION_ZONE_ID,
    SPECIAL_ZONE_I_ID,
    SPECIAL_ZONE_II_ID
  ]);
  assert.equal(upgraded.changed, true);
  assert.ok(upgraded.seededZoneIds.includes(ILAYA_II_PAGE2_SEED_KEY));
  const ilayaAfter = upgraded.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID);
  assert.equal(ilayaAfter.length, 13);
  assert.equal(ilayaAfter.find((r) => r.destination === "MAYBO").regularFare, 34.0);
  assert.equal(ilayaAfter.find((r) => r.destination === "POCTOY").regularFare, 37.0);
  assert.equal(ilayaAfter.find((r) => r.destination === "POCTOY").discountedFare, 29.6);
  assert.equal(ilayaAfter.find((r) => r.destination === "MAINIT").regularFare, 53.0);
  assert.equal(ilayaAfter.find((r) => r.destination === "MAINIT").discountedFare, 42.4);

  // Subsequent deletion by admin stays deleted once ILAYA_II_PAGE2_SEED_KEY is recorded
  const withoutMainit = upgraded.records.filter((r) => r.destination !== "MAINIT");
  const rerun = migrateFareRecordsWithZoneSeeds(withoutMainit, upgraded.seededZoneIds);
  assert.equal(rerun.records.filter((r) => r.zoneId === ILAYA_II_ZONE_ID).length, 12);

  // Boac Poctoy matches ILAYA II ZONE; Torrijos Poctoy White Beach (13.3316, 122.0990) must NOT match
  const boacMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.4326,
    121.8593,
    0.45
  );
  assert.ok(boacMatch);
  assert.equal(boacMatch.zone.id, ILAYA_II_ZONE_ID);
  assert.equal(boacMatch.record.destination, "POCTOY");

  const torrijosMatch = findMatchingFareRecordForPoint(
    ALL_DEFAULT_SEED_RECORDS,
    DEFAULT_TRICYCLE_FARE_ZONES,
    13.3316,
    122.099,
    0.45
  );
  assert.equal(torrijosMatch, null);
});
