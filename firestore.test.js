const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_commuter_1";
const BOB_UID = "bob_commuter_2";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

function pastDate(msAgo = 5000) {
  return new Date(Date.now() - msAgo);
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

// 1. Unauthenticated bounds
test("Unauthenticated users cannot read or write any collection", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).get());
  await assertFails(
    unauthDb
      .collection("community_posts")
      .where("status", "==", "published")
      .get()
  );
  await assertFails(
    unauthDb.collection("users").doc(ALICE_UID).collection("saved_places").get()
  );
});

// 2. Owner-only UserProfile (PII isolated, shadow update & future timestamp blocked)
test("User profile: owner create/update succeeds; cross-user PII read & ghost fields fail", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = pastDate(10000);

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      displayName: "Alice Commuter",
      email: "alice@example.com",
      themeMode: "system",
      language: "en",
      fareType: "regular",
      textSize: "normal",
      highContrast: false,
      mapStyle: "parchment",
      savedRouteIds: [],
      createdAt: created,
      updatedAt: created,
    })
  );

  // Owner read & partial preference update succeed
  await assertSucceeds(aliceDb.collection("users").doc(ALICE_UID).get());
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      fareType: "discounted",
      savedRouteIds: ["mrq-j01"],
      updatedAt: pastDate(1000),
    })
  );

  // Cross-user PII read fails
  await assertFails(bobDb.collection("users").doc(ALICE_UID).get());
  // Listing /users fails
  await assertFails(aliceDb.collection("users").get());
  // Ghost field (shadow update) fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      isAdmin: true,
      updatedAt: pastDate(500),
    })
  );
  // Tampered createdAt fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      createdAt: pastDate(500),
      updatedAt: pastDate(500),
    })
  );
  // Future timestamp fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      displayName: "Future Alice",
      updatedAt: new Date(Date.now() + 60000),
    })
  );
});

// 3. User-scoped subcollections: saved_places, saved_trips, ride_reports, route_issues
test("User subcollections: owner CRUD succeeds; cross-user access & @DocumentId 'id' key fail", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = pastDate(5000);

  // Empty subcollection list succeeds for owner
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("saved_places").get()
  );

  // Create saved place
  await assertSucceeds(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("saved_places")
      .doc("place_1")
      .set({
        label: "Port",
        name: "Balanacan Port",
        lat: 13.5293,
        lng: 121.8606,
        createdAt: ts,
      })
  );

  // Extra @DocumentId "id" key fails
  await assertFails(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("saved_places")
      .doc("place_2")
      .set({
        id: "place_2",
        label: "Bad",
        name: "Boac",
        lat: 13.44,
        lng: 121.84,
        createdAt: ts,
      })
  );

  // Saved trip WITH observed fare and WITHOUT observed fare (null omitted)
  await assertSucceeds(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("saved_trips")
      .doc("trip_obs")
      .set({
        title: "Boac → Balanacan Port",
        fromName: "Boac Town Center",
        fromLat: 13.4466,
        fromLng: 121.8417,
        toName: "Balanacan Port",
        toLat: 13.5293,
        toLng: 121.8606,
        totalMinutes: 48.0,
        observedFare: 50.0,
        hasUnverifiedFare: false,
        transfers: 0,
        fareType: "regular",
        createdAt: ts,
      })
  );

  await assertSucceeds(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("saved_trips")
      .doc("trip_ask")
      .set({
        title: "Boac → Torrijos",
        fromName: "Boac Town Center",
        fromLat: 13.4466,
        fromLng: 121.8417,
        toName: "Torrijos Town Center",
        toLat: 13.3212,
        toLng: 122.0835,
        totalMinutes: 125.0,
        hasUnverifiedFare: true,
        transfers: 0,
        fareType: "regular",
        createdAt: ts,
      })
  );

  // Ride report & route issue
  await assertSucceeds(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("ride_reports")
      .doc("rep_1")
      .set({
        kind: "overcharging",
        bodyNumber: "MRQ-102",
        routeName: "Boac - Gasan",
        location: "Boac Terminal",
        description: "Charged 40 pesos instead of observed 25 pesos.",
        createdAt: ts,
      })
  );

  await assertSucceeds(
    aliceDb
      .collection("users")
      .doc(ALICE_UID)
      .collection("route_issues")
      .doc("iss_1")
      .set({
        routeId: "mrq-j08",
        routeName: "Boac – Santa Cruz",
        category: "fare_update",
        message: "Observed fare was 50 pesos regular today.",
        status: "submitted",
        createdAt: ts,
      })
  );

  // Cross-user isolation
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("saved_places").get()
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("saved_trips").get()
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("ride_reports").get()
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("route_issues").get()
  );
});

// 4. Shared community_posts & comments
test("Community posts: filtered query succeeds, unfiltered fails, upvote +/-1 allowed, score stuffing blocked", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = pastDate(10000);

  // Create published post
  await assertSucceeds(
    aliceDb.collection("community_posts").doc("post_1").set({
      authorId: ALICE_UID,
      authorName: "Alice Commuter",
      kind: "route",
      title: "Morning jeepney at Balanacan Port",
      body: "First Boac jeepney departed right after the 6:30 AM ferry docked, fare was 50 pesos.",
      status: "published",
      score: 0,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Filtered query matching Kotlin repository succeeds
  await assertSucceeds(
    bobDb
      .collection("community_posts")
      .where("status", "==", "published")
      .get()
  );

  // Unfiltered query on top-level collection fails
  await assertFails(bobDb.collection("community_posts").get());

  // Bob can upvote by +1
  await assertSucceeds(
    bobDb.collection("community_posts").doc("post_1").update({
      score: 1,
      updatedAt: pastDate(1000),
    })
  );

  // Score stuffing (+10) fails
  await assertFails(
    bobDb.collection("community_posts").doc("post_1").update({
      score: 11,
      updatedAt: pastDate(500),
    })
  );

  // Bob cannot edit Alice's title or delete Alice's post
  await assertFails(
    bobDb.collection("community_posts").doc("post_1").update({
      title: "Hijacked headline",
      updatedAt: pastDate(500),
    })
  );
  await assertFails(bobDb.collection("community_posts").doc("post_1").delete());

  // Bob can comment on existing published post
  await assertSucceeds(
    bobDb
      .collection("community_posts")
      .doc("post_1")
      .collection("comments")
      .doc("cmt_1")
      .set({
        authorId: BOB_UID,
        authorName: "Bob Commuter",
        body: "Thanks for the observed fare update!",
        status: "published",
        createdAt: pastDate(1000),
      })
  );

  // Filtered comments query succeeds
  await assertSucceeds(
    aliceDb
      .collection("community_posts")
      .doc("post_1")
      .collection("comments")
      .where("status", "==", "published")
      .get()
  );

  // Commenting on non-existent parent post fails (Parent Gate)
  await assertFails(
    bobDb
      .collection("community_posts")
      .doc("ghost_post")
      .collection("comments")
      .doc("cmt_orphan")
      .set({
        authorId: BOB_UID,
        authorName: "Bob Commuter",
        body: "Orphan comment",
        status: "published",
        createdAt: pastDate(1000),
      })
  );
});

// 5. Driver profiles & Driver-only Jeepney/Tricycle fare_reports
test("Driver Portal & Fare reports: commuters blocked from saving fares; registered Jeepney/Tricycle drivers can publish & delete", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = pastDate(5000);

  // Unauthenticated read fails
  await assertFails(
    unauthDb.collection("fare_reports").where("status", "==", "published").get()
  );

  // Commuter (NOT a registered driver) CANNOT save a fare report
  await assertFails(
    aliceDb.collection("fare_reports").doc("commuter_blocked").set({
      routeId: "brgy_boac_poblacion",
      routeCode: "BOAC",
      routeName: "Poblacion, Boac",
      vehicleType: "jeepney",
      driverBodyNumber: "JEEP-01",
      fareRegular: 15.0,
      note: "Commuter trying to save fare",
      authorId: ALICE_UID,
      authorName: "Alice Commuter",
      status: "published",
      createdAt: ts,
    })
  );

  // Invalid vehicle type (e.g. "bus" or "van") is rejected in driver registration
  await assertFails(
    aliceDb.collection("driver_profiles").doc(ALICE_UID).set({
      userId: ALICE_UID,
      driverName: "Alice Driver",
      vehicleType: "bus",
      bodyNumber: "BUS-01",
      plateNumber: "ABC-123",
      municipality: "Boac",
      routeOrToda: "Boac Terminal",
      status: "active",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Alice registers as an active Jeepney driver
  await assertSucceeds(
    aliceDb.collection("driver_profiles").doc(ALICE_UID).set({
      userId: ALICE_UID,
      driverName: "Kuya Alice",
      vehicleType: "jeepney",
      bodyNumber: "MRQ-J104",
      plateNumber: "NAA-4210",
      municipality: "Boac",
      routeOrToda: "Balanacan Port – Boac",
      status: "active",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Cross-user read of driver profile fails
  await assertFails(bobDb.collection("driver_profiles").doc(ALICE_UID).get());

  // Registered driver Alice publishes an official Jeepney fare
  await assertSucceeds(
    aliceDb.collection("fare_reports").doc("fare_jeep_1").set({
      routeId: "cmwq5x5al000003a2bzhki9hy",
      routeCode: "MRQ-J01",
      routeName: "Balanacan Port – Boac",
      vehicleType: "jeepney",
      driverBodyNumber: "MRQ-J104",
      fareRegular: 55.0,
      note: "Official terminal dispatch rate.",
      authorId: ALICE_UID,
      authorName: "Kuya Alice",
      status: "published",
      createdAt: ts,
    })
  );

  // Registered driver Alice publishes a Tricycle fare for a barangay
  await assertSucceeds(
    aliceDb.collection("fare_reports").doc("fare_trike_1").set({
      routeId: "boac_laylay",
      routeCode: "BOAC",
      routeName: "Laylay, Boac",
      vehicleType: "tricycle",
      driverBodyNumber: "TODA-22",
      fareRegular: 25.0,
      note: "From Boac Poblacion TODA.",
      authorId: ALICE_UID,
      authorName: "Kuya Alice",
      status: "published",
      createdAt: ts,
    })
  );

  // Invalid vehicleType on fare report ("van") fails
  await assertFails(
    aliceDb.collection("fare_reports").doc("fare_van_bad").set({
      routeId: "boac_laylay",
      routeCode: "BOAC",
      routeName: "Laylay, Boac",
      vehicleType: "van",
      driverBodyNumber: "VAN-01",
      fareRegular: 50.0,
      note: "Not allowed",
      authorId: ALICE_UID,
      authorName: "Kuya Alice",
      status: "published",
      createdAt: ts,
    })
  );

  // Commuter Bob CAN read published fares (filtered), CANNOT list unfiltered
  await assertSucceeds(
    bobDb.collection("fare_reports").where("status", "==", "published").get()
  );
  await assertFails(bobDb.collection("fare_reports").get());

  // Zero or negative fare fails even for a driver
  await assertFails(
    aliceDb.collection("fare_reports").doc("fare_zero").set({
      routeId: "cmwq5x5al000003a2bzhki9hy",
      routeCode: "MRQ-J01",
      routeName: "Balanacan Port – Boac",
      vehicleType: "jeepney",
      driverBodyNumber: "MRQ-J104",
      fareRegular: 0,
      note: "Invalid zero fare",
      authorId: ALICE_UID,
      authorName: "Kuya Alice",
      status: "published",
      createdAt: ts,
    })
  );

  // Bob registers as Tricycle driver, still CANNOT delete Alice's fare or spoof authorId
  await assertSucceeds(
    bobDb.collection("driver_profiles").doc(BOB_UID).set({
      userId: BOB_UID,
      driverName: "Kuya Bob",
      vehicleType: "tricycle",
      bodyNumber: "GASAN-TODA-09",
      plateNumber: "",
      municipality: "Gasan",
      routeOrToda: "Gasan Public Market TODA",
      status: "active",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertFails(
    bobDb.collection("fare_reports").doc("fare_spoof").set({
      routeId: "cmwq5x5al000003a2bzhki9hy",
      routeCode: "MRQ-J01",
      routeName: "Balanacan Port – Boac",
      vehicleType: "tricycle",
      driverBodyNumber: "GASAN-TODA-09",
      fareRegular: 45.0,
      note: "Spoofed author",
      authorId: ALICE_UID,
      authorName: "Kuya Alice",
      status: "published",
      createdAt: ts,
    })
  );

  // Cross-driver delete fails; owner driver delete succeeds
  await assertFails(bobDb.collection("fare_reports").doc("fare_jeep_1").delete());
  await assertSucceeds(aliceDb.collection("fare_reports").doc("fare_jeep_1").delete());
});

