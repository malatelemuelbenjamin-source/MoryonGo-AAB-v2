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

// 6. Phase 2: Live GPS vehicle beacons & owner-only recorded GPS trips (Jeepney, Tricycle, Ferry ONLY)
test("Phase 2 GPS Tracking: owner beacon/trip CRUD succeeds; bus/van rejected; cross-user trip isolation enforced", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = pastDate(5000);

  // Unauthenticated access denied
  await assertFails(unauthDb.collection("gps_vehicles").where("status", "in", ["active", "paused"]).get());

  // Valid Ferry GPS beacon by owner succeeds
  await assertSucceeds(
    aliceDb.collection("gps_vehicles").doc(ALICE_UID).set({
      userId: ALICE_UID,
      displayName: "MV Balanacan Ferry",
      vehicleType: "ferry",
      bodyNumber: "FERRY-01",
      routeCode: "MRQ-F01",
      routeName: "Balanacan Port – Dalahican Port",
      municipality: "Mogpog",
      lat: 13.5293,
      lng: 121.8606,
      speedKmh: 24.5,
      accuracyM: 8.0,
      heading: 350.0,
      tripId: "trip_live_01",
      status: "active",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Bus vehicle type rejected on gps_vehicles
  await assertFails(
    bobDb.collection("gps_vehicles").doc(BOB_UID).set({
      userId: BOB_UID,
      displayName: "Invalid Bus",
      vehicleType: "bus",
      bodyNumber: "BUS-99",
      routeCode: "BUS-01",
      routeName: "Invalid Bus Route",
      municipality: "Boac",
      lat: 13.4466,
      lng: 121.8417,
      speedKmh: 30.0,
      accuracyM: 10.0,
      heading: 90.0,
      tripId: "",
      status: "active",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Signed-in commuter Bob can list active/paused beacons (filtered), cannot list unfiltered or overwrite Alice's beacon
  await assertSucceeds(
    bobDb.collection("gps_vehicles").where("status", "in", ["active", "paused"]).get()
  );
  await assertFails(bobDb.collection("gps_vehicles").get());
  await assertFails(
    bobDb.collection("gps_vehicles").doc(ALICE_UID).update({
      lat: 13.40,
      updatedAt: pastDate(1000),
    })
  );

  // Owner updates own GPS beacon position
  await assertSucceeds(
    aliceDb.collection("gps_vehicles").doc(ALICE_UID).update({
      lat: 13.5310,
      lng: 121.8599,
      speedKmh: 26.0,
      updatedAt: pastDate(1000),
    })
  );

  // Owner saves recorded GPS trip (digital fare meter)
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("gps_trips").doc("gpstrip_1").set({
      tripCode: "GPS-1001",
      vehicleType: "jeepney",
      originName: "Boac Town Center",
      destinationName: "Gasan Public Market",
      municipality: "Boac",
      distanceKm: 14.2,
      durationSeconds: 1620,
      calculatedFare: 38.0,
      fareType: "regular",
      pointCount: 84,
      trailEncoded: "13.4466,121.8417;13.3268,121.8466",
      status: "completed",
      createdAt: ts,
    })
  );

  // Cross-user read of gps_trips fails
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("gps_trips").get()
  );
});

// 7. Phase 3 & Phase 4: Zero-trust Admin Transport Routes, Terminals, Audit Logs & Bus/Van Rejection
test("Phase 3 & 4 Transport DB: commuter blocked from admin writes & self-promotion; admin CRUD & verified reads succeed; bus/van rejected", async () => {
  const ADMIN_UID = "admin_mrq_1";
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const commuterDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const ts = pastDate(5000);

  // Seed admin role via server-side context (client cannot write /transport_admins)
  await assertFails(
    commuterDb.collection("transport_admins").doc(ALICE_UID).set({
      userId: ALICE_UID,
      role: "admin",
      status: "active",
      createdAt: ts,
    })
  );

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("transport_admins").doc(ADMIN_UID).set({
      userId: ADMIN_UID,
      role: "admin",
      status: "active",
      createdAt: ts,
    });
  });

  // Unauthenticated user cannot read transport_routes or transport_terminals
  await assertFails(
    unauthDb.collection("transport_routes").where("verificationStatus", "==", "verified").get()
  );
  await assertFails(
    unauthDb.collection("transport_terminals").where("verificationStatus", "==", "verified").get()
  );

  // Ordinary commuter cannot create a transport route or terminal or audit log
  await assertFails(
    commuterDb.collection("transport_routes").doc("rt_commuter_fail").set({
      routeCode: "MRQ-J99",
      routeName: "Unauthorized Route",
      transportType: "jeepney",
      municipality: "Boac",
      originLocation: "Boac",
      destinationLocation: "Gasan",
      stopSequence: ["Boac", "Gasan"],
      estimatedDistanceKm: 14.0,
      estimatedDurationMin: 30,
      operatingSchedule: "",
      operatingStatus: "active",
      verificationStatus: "verified",
      sourceDocumentation: "None",
      colorHex: "#B3122C",
      createdBy: ALICE_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Admin CANNOT create a bus or van route (strictly jeepney, tricycle, ferry only)
  await assertFails(
    adminDb.collection("transport_routes").doc("rt_bus_rejected").set({
      routeCode: "MRQ-B01",
      routeName: "Invalid Bus Line",
      transportType: "bus",
      municipality: "Boac",
      originLocation: "Boac",
      destinationLocation: "Santa Cruz",
      stopSequence: ["Boac", "Santa Cruz"],
      estimatedDistanceKm: 32.0,
      estimatedDurationMin: 60,
      operatingSchedule: "",
      operatingStatus: "active",
      verificationStatus: "draft",
      sourceDocumentation: "Test",
      colorHex: "#B3122C",
      createdBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Admin creates a verified Ferry route and a draft Tricycle route
  await assertSucceeds(
    adminDb.collection("transport_routes").doc("rt_ferry_balanacan").set({
      routeCode: "MRQ-F01",
      routeName: "Balanacan Port – Dalahican Port (RoRo Ferry)",
      transportType: "ferry",
      municipality: "Mogpog",
      originLocation: "Balanacan Port, Mogpog",
      destinationLocation: "Dalahican Port, Lucena",
      stopSequence: ["Balanacan Port Terminal", "Tayabas Bay Crossing", "Dalahican Port"],
      estimatedDistanceKm: 52.0,
      estimatedDurationMin: 180,
      operatingSchedule: "",
      operatingStatus: "active",
      verificationStatus: "verified",
      sourceDocumentation: "PPA Balanacan Port manifest check",
      colorHex: "#1D4ED8",
      lastVerifiedAt: ts,
      createdBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    adminDb.collection("transport_routes").doc("rt_trike_draft").set({
      routeCode: "MRQ-T01",
      routeName: "Boac Poblacion – Laylay TODA",
      transportType: "tricycle",
      municipality: "Boac",
      originLocation: "Boac Poblacion",
      destinationLocation: "Laylay Port",
      stopSequence: ["Boac Public Market", "Laylay Crossing", "Laylay Beach"],
      estimatedDistanceKm: 3.8,
      estimatedDurationMin: 12,
      operatingSchedule: "",
      operatingStatus: "active",
      verificationStatus: "draft",
      sourceDocumentation: "Pending TODA officer confirmation",
      colorHex: "#D97706",
      createdBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Commuter CAN list verified transport_routes, CANNOT list unfiltered (which includes drafts)
  await assertSucceeds(
    commuterDb.collection("transport_routes").where("verificationStatus", "==", "verified").get()
  );
  await assertFails(commuterDb.collection("transport_routes").get());
  await assertFails(commuterDb.collection("transport_routes").doc("rt_trike_draft").get());

  // Admin CAN list all transport_routes (including drafts) and transition status to verified
  await assertSucceeds(adminDb.collection("transport_routes").get());
  await assertSucceeds(
    adminDb.collection("transport_routes").doc("rt_trike_draft").update({
      verificationStatus: "verified",
      lastVerifiedAt: pastDate(1000),
      updatedAt: pastDate(1000),
    })
  );

  // Admin creates a verified Ferry Port terminal; commuter can read verified terminals
  await assertSucceeds(
    adminDb.collection("transport_terminals").doc("term_balanacan").set({
      terminalName: "Balanacan Port RoRo Terminal",
      terminalType: "ferry_port",
      municipality: "Mogpog",
      barangay: "Balanacan",
      lat: 13.5293,
      lng: 121.8606,
      description: "Primary Marinduque RoRo ferry terminal and jeepney staging area.",
      operatingHours: "",
      verificationStatus: "verified",
      sourceDocumentation: "Field survey",
      lastVerifiedAt: ts,
      createdBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    commuterDb.collection("transport_terminals").where("verificationStatus", "==", "verified").get()
  );
  await assertFails(commuterDb.collection("transport_terminals").get());

  // Admin appends immutable audit log; commuter denied; admin cannot edit/delete audit log
  await assertSucceeds(
    adminDb.collection("transport_audit_logs").doc("log_1").set({
      action: "verify",
      entityType: "route",
      entityId: "rt_trike_draft",
      summary: "Verified Boac Poblacion – Laylay TODA tricycle route.",
      actorId: ADMIN_UID,
      actorName: "MoryonGo Admin",
      createdAt: ts,
    })
  );
  await assertFails(commuterDb.collection("transport_audit_logs").get());
  await assertFails(adminDb.collection("transport_audit_logs").doc("log_1").delete());
});

// 8. Phase 5: Commuter Preferences, Saved Trip Rename, Route Aliases & Private Recent Destinations
test("Phase 5 Personalization: preferences, saved trip rename, and private recent destinations enforce owner isolation and valid modes", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = pastDate(8000);

  // Create Alice's profile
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
      mapStyle: "osm",
      savedRouteIds: ["mrq-j01"],
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Valid Phase 5 commuter preferences & saved route aliases update succeeds
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      preferredMode: "jeepney",
      routePreference: "cheapest",
      maxWalkKm: 1.5,
      favoriteMunicipalities: ["Boac", "Mogpog"],
      recordRecentDestinations: true,
      gpsBatteryProfile: "battery_saver",
      savedRouteAliases: { "mrq-j01": "Morning Port Jeep" },
      updatedAt: pastDate(1000),
    })
  );

  // Invalid preferredMode ("bus") fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      preferredMode: "bus",
      updatedAt: pastDate(500),
    })
  );

  // Create saved trip, then owner renames title (allowed), cannot tamper totalMinutes
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("saved_trips").doc("trip_rename_1").set({
      title: "Boac → Balanacan Port",
      fromName: "Boac Town Center",
      fromLat: 13.4466,
      fromLng: 121.8417,
      toName: "Balanacan Port",
      toLat: 13.5293,
      toLng: 121.8606,
      totalMinutes: 45.0,
      observedFare: 50.0,
      hasUnverifiedFare: false,
      transfers: 0,
      fareType: "regular",
      createdAt: ts,
    })
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("saved_trips").doc("trip_rename_1").update({
      title: "Daily Pier Commute",
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("saved_trips").doc("trip_rename_1").update({
      title: "Tampered",
      totalMinutes: 5.0,
    })
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("saved_trips").doc("trip_rename_1").update({
      title: "Bob Hijack",
    })
  );

  // Recent destinations: owner CRUD succeeds, cross-user blocked
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("recent_destinations").doc("dest_1").set({
      name: "Balanacan Port",
      barangay: "Balanacan, Mogpog",
      lat: 13.5293,
      lng: 121.8606,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("recent_destinations").get()
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("recent_destinations").get()
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("recent_destinations").doc("dest_1").delete()
  );
});

// 9. Live GPS Tracking Sessions, Tracking Permissions & Private Tracking History (RBAC + Privacy)
test("Live GPS Tracking Sessions: owner CRUD, role-based audience isolation, private session protection & tracking history", async () => {
  const ADMIN_UID = "admin_monitor_1";
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const ts = pastDate(6000);
  const nowMs = Date.now();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("transport_admins").doc(ADMIN_UID).set({
      userId: ADMIN_UID,
      role: "admin",
      status: "active",
      createdAt: ts,
    });
  });

  // Unauthenticated access denied
  await assertFails(
    unauthDb
      .collection("live_tracking_sessions")
      .where("sharingEnabled", "==", true)
      .where("allowedAudience", "==", "community_live")
      .where("status", "in", ["active", "paused"])
      .get()
  );

  // Alice saves explicit tracking_permissions consent (owner-only)
  await assertSucceeds(
    aliceDb.collection("tracking_permissions").doc(ALICE_UID).set({
      userId: ALICE_UID,
      sharingEnabled: true,
      allowedAudience: "authorized_monitors",
      recordJourneyPath: true,
      retentionDays: 30,
      consentAcceptedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertFails(bobDb.collection("tracking_permissions").doc(ALICE_UID).get());
  await assertFails(aliceDb.collection("tracking_permissions").get());

  // 1) Alice creates a PRIVATE session (sharingEnabled: false, private_only)
  await assertSucceeds(
    aliceDb.collection("live_tracking_sessions").doc("sess_private_1").set({
      userId: ALICE_UID,
      displayName: "Alice Commuter",
      status: "active",
      sharingEnabled: false,
      allowedAudience: "private_only",
      startedAt: ts,
      lastUpdatedAt: ts,
      originName: "Boac Town Center",
      destinationName: "Gasan Public Market",
      journeyId: "jrn_001",
      municipality: "Boac",
      vehicleType: "jeepney",
      latitude: 13.4466,
      longitude: 121.8417,
      accuracy: 8.5,
      heading: 182.0,
      speed: 28.0,
      locationTimestampMs: nowMs - 2000,
      pointCount: 4,
      distanceKm: 1.2,
      expiresAtMs: nowMs + 14400000,
      createdAt: ts,
    })
  );

  // Neither ordinary commuter Bob NOR admin can read Alice's private_only session!
  await assertFails(bobDb.collection("live_tracking_sessions").doc("sess_private_1").get());
  await assertFails(adminDb.collection("live_tracking_sessions").doc("sess_private_1").get());
  // Owner Alice can read & list her own sessions
  await assertSucceeds(aliceDb.collection("live_tracking_sessions").doc("sess_private_1").get());
  await assertSucceeds(
    aliceDb.collection("live_tracking_sessions").where("userId", "==", ALICE_UID).get()
  );

  // 2) Alice creates an AUTHORIZED_MONITORS shared session
  await assertSucceeds(
    aliceDb.collection("live_tracking_sessions").doc("sess_monitor_1").set({
      userId: ALICE_UID,
      displayName: "Alice Commuter",
      status: "active",
      sharingEnabled: true,
      allowedAudience: "authorized_monitors",
      startedAt: ts,
      lastUpdatedAt: ts,
      destinationId: "balanacan",
      originName: "Boac Terminal",
      destinationName: "Balanacan Port",
      journeyId: "jrn_002",
      municipality: "Mogpog",
      vehicleType: "jeepney",
      routeName: "Balanacan Port – Boac",
      latitude: 13.4744,
      longitude: 121.8606,
      accuracy: -1.0, // accuracy unavailable supported safely
      heading: -1.0,
      speed: -1.0,
      locationTimestampMs: nowMs - 1000,
      pointCount: 12,
      distanceKm: 5.4,
      expiresAtMs: nowMs + 14400000,
      createdAt: ts,
    })
  );

  // Admin CAN read/list authorized_monitors sessions; ordinary commuter Bob CANNOT!
  await assertSucceeds(adminDb.collection("live_tracking_sessions").doc("sess_monitor_1").get());
  await assertSucceeds(
    adminDb
      .collection("live_tracking_sessions")
      .where("sharingEnabled", "==", true)
      .where("allowedAudience", "in", ["authorized_monitors", "community_live"])
      .get()
  );
  await assertFails(bobDb.collection("live_tracking_sessions").doc("sess_monitor_1").get());

  // 3) Alice updates session to community_live; Bob can list active/paused community_live, cannot modify or hijack
  await assertSucceeds(
    aliceDb.collection("live_tracking_sessions").doc("sess_monitor_1").update({
      allowedAudience: "community_live",
      latitude: 13.4820,
      longitude: 121.8612,
      lastUpdatedAt: pastDate(500),
    })
  );
  await assertSucceeds(
    bobDb
      .collection("live_tracking_sessions")
      .where("sharingEnabled", "==", true)
      .where("allowedAudience", "==", "community_live")
      .where("status", "in", ["active", "paused"])
      .get()
  );
  // Bob cannot list unfiltered sessions or tamper with Alice's coordinates
  await assertFails(bobDb.collection("live_tracking_sessions").get());
  await assertFails(
    bobDb.collection("live_tracking_sessions").doc("sess_monitor_1").update({
      latitude: 13.0,
      lastUpdatedAt: pastDate(500),
    })
  );

  // Invalid coordinates (> 90 deg) rejected even for owner
  await assertFails(
    aliceDb.collection("live_tracking_sessions").doc("sess_monitor_1").update({
      latitude: 99.5,
      lastUpdatedAt: pastDate(500),
    })
  );

  // Revoking sharing immediately blocks Bob & Admin from reading
  await assertSucceeds(
    aliceDb.collection("live_tracking_sessions").doc("sess_monitor_1").update({
      sharingEnabled: false,
      allowedAudience: "private_only",
      status: "ended",
      lastUpdatedAt: pastDate(200),
    })
  );
  await assertFails(bobDb.collection("live_tracking_sessions").doc("sess_monitor_1").get());
  await assertFails(adminDb.collection("live_tracking_sessions").doc("sess_monitor_1").get());

  // 4) Private tracking history under /users/{userId}/tracking_history/{sessionId}
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("tracking_history").doc("sess_monitor_1").set({
      sessionId: "sess_monitor_1",
      journeyDate: "2026-12-04",
      startedAtMs: nowMs - 1800000,
      endedAtMs: nowMs - 1000,
      originName: "Boac Terminal",
      destinationName: "Balanacan Port",
      destinationId: "balanacan",
      municipality: "Mogpog",
      vehicleType: "jeepney",
      routeName: "Balanacan Port – Boac",
      distanceKm: 18.4,
      distanceReliable: true,
      durationSeconds: 1799,
      pointCount: 48,
      trailEncoded: "13.44661,121.84173;13.52930,121.86060",
      status: "completed",
      retentionExpiresAtMs: nowMs + 30 * 86400000,
      createdAt: ts,
    })
  );

  // Owner can list & delete own history; Bob and Admin cannot access Alice's private history
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("tracking_history").get()
  );
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("tracking_history").get()
  );
  await assertFails(
    adminDb.collection("users").doc(ALICE_UID).collection("tracking_history").get()
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("tracking_history").doc("sess_monitor_1").delete()
  );
});




