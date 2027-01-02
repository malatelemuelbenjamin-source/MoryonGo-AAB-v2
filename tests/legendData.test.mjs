import test from "node:test";
import assert from "node:assert/strict";
import {
  BASELINE_VERIFIED_HUBS,
  BASELINE_VERIFIED_PLACES,
  BASELINE_ENV_FEATURES
} from "./.bundles/legendData.bundle.mjs";
import {
  collectVerifiedHubs,
  getMergedPlaces,
  mergeEnvFeatureLists
} from "./.bundles/osmService.bundle.mjs";

const MARINDUQUE_BOUNDS = {
  minLat: 13.15,
  maxLat: 13.60,
  minLng: 121.77,
  maxLng: 122.22
};

function assertInsideMarinduque(lat, lng, label) {
  assert.ok(Number.isFinite(lat) && Number.isFinite(lng), `${label} must have finite coordinates`);
  assert.ok(
    lat >= MARINDUQUE_BOUNDS.minLat &&
      lat <= MARINDUQUE_BOUNDS.maxLat &&
      lng >= MARINDUQUE_BOUNDS.minLng &&
      lng <= MARINDUQUE_BOUNDS.maxLng,
    `${label} (${lat}, ${lng}) is outside Marinduque bounds`
  );
}

test("All baseline legend hubs, places, and environmental features sit strictly within Marinduque bounds", () => {
  assert.ok(BASELINE_VERIFIED_HUBS.length >= 18);
  for (const h of BASELINE_VERIFIED_HUBS) {
    assertInsideMarinduque(h.lat, h.lng, `Hub ${h.id}`);
    assert.equal(h.verificationStatus, "verified");
  }

  assert.ok(BASELINE_VERIFIED_PLACES.length >= 25);
  for (const p of BASELINE_VERIFIED_PLACES) {
    assertInsideMarinduque(p.lat, p.lng, `Place ${p.id}`);
    assert.equal(p.verificationStatus, "verified");
  }

  for (const envKey of ["rivers_waterways", "coastlines_beaches", "parks_natural"]) {
    const list = BASELINE_ENV_FEATURES[envKey];
    assert.ok(Array.isArray(list) && list.length >= 6, `${envKey} must have baseline entries`);
    for (const f of list) {
      assert.ok(Array.isArray(f.coords) && f.coords.length >= 1, `${f.id} must have coords`);
      for (const [lng, lat] of f.coords) {
        assertInsideMarinduque(lat, lng, `Env ${f.id}`);
      }
    }
  }
});

test("collectVerifiedHubs populates seaports, jeepney terminals, and tricycle TODA hubs with tappable stop records", () => {
  const hubs = collectVerifiedHubs([], []);
  const seaports = hubs.filter((h) => h.category === "seaport");
  const jeepneys = hubs.filter((h) => h.category === "jeepney");
  const tricycles = hubs.filter((h) => h.category === "tricycle");

  assert.ok(seaports.length >= 3, `Expected >= 3 seaports, got ${seaports.length}`);
  assert.ok(jeepneys.length >= 6, `Expected >= 6 jeepney terminals, got ${jeepneys.length}`);
  assert.ok(tricycles.length >= 6, `Expected >= 6 tricycle TODA hubs, got ${tricycles.length}`);

  for (const hub of hubs) {
    assert.ok(hub.stop !== null, `Hub ${hub.id} should attach a tappable stop record`);
    assert.equal(hub.stop.lat, hub.lat);
    assert.equal(hub.stop.lng, hub.lng);
  }
});

test("getMergedPlaces populates hospitals, schools, government offices, and restaurants cleanly", () => {
  const places = getMergedPlaces([], [], []);
  for (const cat of ["hospitals_health", "schools_education", "government_offices", "restaurants_food"]) {
    const matching = places.filter((p) => p.category === cat && p.verificationStatus === "verified");
    assert.ok(matching.length >= 5, `Category ${cat} expected >= 5 verified places, got ${matching.length}`);
  }
});

test("mergeEnvFeatureLists preserves baseline items and deduplicates live OSM additions", () => {
  const baseBeaches = BASELINE_ENV_FEATURES.coastlines_beaches;
  const liveAdditions = [
    {
      id: "coastlines_beaches_node_99901",
      name: "Poctoy White Beach",
      featureType: "coastlines_beaches",
      coords: [[122.1005, 13.3266]],
      isPoint: true,
      isPolygon: false,
      source: "OpenStreetMap"
    },
    {
      id: "coastlines_beaches_node_99902",
      name: "Ulong Beach",
      featureType: "coastlines_beaches",
      coords: [[121.8421, 13.4892]],
      isPoint: true,
      isPolygon: false,
      source: "OpenStreetMap"
    }
  ];

  const merged = mergeEnvFeatureLists(baseBeaches, liveAdditions);
  assert.equal(merged.length, baseBeaches.length + 1);
  assert.ok(merged.some((f) => f.id === "base_coast_poctoy"));
  assert.ok(merged.some((f) => f.id === "coastlines_beaches_node_99902"));
});
