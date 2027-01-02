import test from "node:test";
import assert from "node:assert/strict";
import { parseOsmCellData } from "./.bundles/osmService.bundle.mjs";

test("parseOsmCellData extracts named and unnamed roads, sitios, relation barangays, POIs, and strips residential PII", () => {
  const sample = {
    elements: [
      { type: "node", id: 1, lat: 13.4480, lon: 121.8410 },
      { type: "node", id: 2, lat: 13.4485, lon: 121.8416 },
      { type: "node", id: 3, lat: 13.4490, lon: 121.8422 },
      {
        type: "node",
        id: 4,
        lat: 13.4482,
        lon: 121.8412,
        tags: { place: "locality", name: "Sitio Kalamias" }
      },
      {
        type: "node",
        id: 5,
        lat: 13.4484,
        lon: 121.8414,
        tags: { amenity: "school", name: "Santol Elementary School" }
      },
      {
        type: "node",
        id: 6,
        lat: 13.4486,
        lon: 121.8415,
        tags: { building: "house", name: "Juan Dela Cruz Residence", phone: "+639171234567" }
      },
      // Named highway
      {
        type: "way",
        id: 101,
        nodes: [1, 2],
        tags: { highway: "residential", name: "Quezon Street" }
      },
      // Unnamed barangay/service road (must be extracted too!)
      {
        type: "way",
        id: 102,
        nodes: [2, 3],
        tags: { highway: "unclassified" }
      },
      // Boundary way for relation
      { type: "node", id: 10, lat: 13.4470, lon: 121.8400 },
      { type: "node", id: 11, lat: 13.4470, lon: 121.8420 },
      { type: "node", id: 12, lat: 13.4495, lon: 121.8420 },
      { type: "node", id: 13, lat: 13.4495, lon: 121.8400 },
      {
        type: "way",
        id: 201,
        nodes: [10, 11, 12, 13, 10]
      },
      {
        type: "relation",
        id: 301,
        members: [{ type: "way", ref: 201, role: "outer" }],
        tags: { boundary: "administrative", admin_level: "10", name: "Santol" }
      }
    ]
  };

  const parsed = parseOsmCellData(sample);

  assert.equal(parsed.streets.length, 2);
  const namedRoad = parsed.streets.find((s) => s.id === "str_101");
  const unnamedRoad = parsed.streets.find((s) => s.id === "str_102");
  assert.ok(namedRoad);
  assert.equal(namedRoad.name, "Quezon Street");
  assert.ok(unnamedRoad);
  assert.equal(unnamedRoad.name, "");
  assert.equal(unnamedRoad.highway, "unclassified");

  const sitio = parsed.settlements.find((s) => s.id === "osm_node_4");
  assert.ok(sitio);
  assert.equal(sitio.kind, "sitio");
  assert.equal(sitio.name, "Sitio Kalamias");

  const relBrgy = parsed.settlements.find((s) => s.id === "osm_rel_301");
  assert.ok(relBrgy);
  assert.equal(relBrgy.kind, "barangay");
  assert.equal(relBrgy.name, "Santol");
  assert.ok(Array.isArray(relBrgy.polygon) && relBrgy.polygon.length >= 4);

  // Public POI extracted, private house NOT exposed in places
  assert.ok(parsed.places.some((p) => p.name === "Santol Elementary School"));
  assert.equal(parsed.places.some((p) => p.name.includes("Dela Cruz")), false);

  // Building privacy guard strips phone/personal name on private houses
  const houseBld = parsed.buildings.find((b) => b.id === "node/6");
  if (houseBld) {
    assert.equal(houseBld.phone ?? null, null);
  }
});
