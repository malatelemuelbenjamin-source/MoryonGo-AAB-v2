import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TRICYCLE_FARE_ZONES,
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_SEED_RECORDS,
  ILAYA_II_ZONE_ID,
  computeZoneMapViewport,
  createTricycleFareRecord,
  deleteTricycleFareRecord,
  filterFareRecordsByZoneAndQuery,
  findMatchingFareRecordForPoint,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getActiveFareZones,
  getActivePlottableFareRecords,
  getPlottableFareRecords,
  isRecordPlottableOnMap,
  normalizeFareRecordsNonDestructive,
  normalizeZonesNonDestructive,
  updateTricycleFareRecord,
  validateFareCoordinates
} from "/tmp/tricycleFareMatrixService.bundle.mjs";

test("ILAYA II ZONE seed contains exact 8 destinations, regular fares, and Senior Citizen/PWD Student fares", () => {
  assert.equal(DEFAULT_TRICYCLE_FARE_ZONES.length, 1);
  assert.equal(DEFAULT_TRICYCLE_FARE_ZONES[0].id, ILAYA_II_ZONE_ID);
  assert.equal(DEFAULT_TRICYCLE_FARE_ZONES[0].name, "ILAYA II ZONE");
  assert.equal(DEFAULT_TRICYCLE_FARE_ZONES[0].isActive, true);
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
      assert.equal(formatRecordCoordLabel(rec), "Awaiting Location Verification");
    }
  });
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

test("multi-zone support activates only ILAYA II ZONE by default and preserves future zones", () => {
  const futureZone = {
    id: "poblacion_zone",
    code: "POB",
    name: "POBLACION ZONE",
    subtitle: "Future Zone",
    discountColumnLabel: ILAYA_II_DISCOUNT_COLUMN_LABEL,
    isActive: false,
    sortOrder: 2,
    createdAtMs: 1735689600000,
    updatedAtMs: 1735689600000
  };
  const zones = normalizeZonesNonDestructive([...DEFAULT_TRICYCLE_FARE_ZONES, futureZone]);
  assert.equal(zones.length, 2);
  const active = getActiveFareZones(zones);
  assert.equal(active.length, 1);
  assert.equal(active[0].name, "ILAYA II ZONE");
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

