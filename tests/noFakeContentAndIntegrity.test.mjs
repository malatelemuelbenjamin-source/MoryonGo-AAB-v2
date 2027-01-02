import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { computeRegionTileCoords, downloadOfflineRegion } from "./.bundles/offlineService.bundle.mjs";
import { nearestStops } from "./.bundles/tripPlanner.bundle.mjs";
import { resolveFareCalculatorDistanceKm } from "./.bundles/smartRideEngine.bundle.mjs";
import { haversineKm, isWithinMarinduqueBounds } from "./.bundles/geoMath.bundle.mjs";
import { BASELINE_MARINDUQUE_SETTLEMENTS } from "./.bundles/marinduqueSettlements.bundle.mjs";

describe("Zero fake content & coordinate integrity", () => {
  it("downloadOfflineRegion never fabricates bytes or marks failed fetches downloaded", async () => {
    const prevFetch = globalThis.fetch;
    const prevWindow = globalThis.window;
    globalThis.window = {};
    globalThis.fetch = async () => {
      throw new Error("Network offline");
    };

    const updates = [];
    let completedName = null;
    try {
      await downloadOfflineRegion({
        regionId: "boac",
        onProgress: (st) => updates.push(st),
        onComplete: (name) => {
          completedName = name;
        }
      });
    } finally {
      globalThis.fetch = prevFetch;
      globalThis.window = prevWindow;
    }

    assert.equal(completedName, null);
    assert.ok(updates.length >= 2);
    const last = updates[updates.length - 1];
    assert.equal(last.downloadedTiles, 0);
    assert.equal(last.bytes, 0);
    assert.equal(last.status, "paused");
  });

  it("downloadOfflineRegion counts actual blob bytes only for successful tile responses", async () => {
    const prevFetch = globalThis.fetch;
    const prevWindow = globalThis.window;
    globalThis.window = {};
    globalThis.fetch = async () => ({
      ok: true,
      clone() {
        return this;
      },
      async blob() {
        return new Blob([new Uint8Array(4321)]);
      }
    });

    const updates = [];
    let completedName = null;
    try {
      await downloadOfflineRegion({
        regionId: "boac",
        onProgress: (st) => updates.push(st),
        onComplete: (name) => {
          completedName = name;
        }
      });
    } finally {
      globalThis.fetch = prevFetch;
      globalThis.window = prevWindow;
    }

    const expectedTiles = computeRegionTileCoords({
      id: "boac",
      nameEn: "Boac (Provincial Capital)",
      nameFil: "Boac (Kabisera)",
      subtitle: "",
      minLat: 13.40,
      maxLat: 13.48,
      minLng: 121.80,
      maxLng: 121.88,
      minZoom: 12,
      maxZoom: 14
    }).length;
    assert.equal(completedName, "Boac (Provincial Capital)");
    const last = updates[updates.length - 1];
    assert.equal(last.status, "downloaded");
    assert.equal(last.downloadedTiles, expectedTiles);
    assert.equal(last.bytes, expectedTiles * 4321);
  });

  it("nearestStops computes direct geodesic haversineKm without synthetic 1.24x inflation", () => {
    const origin = { lat: 13.4483, lng: 121.8418 };
    const stops = [
      { id: "mogpog", name: "Mogpog Town Center", lat: 13.4748, lng: 121.8606 },
      { id: "gasan", name: "Gasan Town Center", lat: 13.3266, lng: 121.8458 }
    ];
    const ranked = nearestStops(origin, stops, 2);
    assert.equal(ranked[0].stop.id, "mogpog");
    const direct = haversineKm(origin.lat, origin.lng, stops[0].lat, stops[0].lng);
    assert.ok(Math.abs(ranked[0].km - direct) < 1e-9);
  });

  it("resolveFareCalculatorDistanceKm handles empty manual entry without hardcoded 4.0 km", () => {
    const emptyManual = resolveFareCalculatorDistanceKm({
      sourceMode: "manual",
      manualDistanceKm: Number("")
    });
    assert.equal(emptyManual.distanceKm, 0);
    assert.equal(emptyManual.resolvedSource, "manual");
  });

  it("all 218 PSGC barangays map to valid coordinates inside Marinduque bounds", () => {
    const raw = JSON.parse(readFileSync("public/data/barangays.json", "utf8"));
    const munis = raw.municipalities || raw;
    let total = 0;
    const settlementNames = new Set(
      BASELINE_MARINDUQUE_SETTLEMENTS.map((s) =>
        s.name.toLowerCase().replace(/\s*\([^)]*\)/g, "").trim()
      )
    );
    for (const entry of Array.isArray(munis) ? munis : Object.entries(munis)) {
      const list = Array.isArray(entry) ? entry[1] : entry.barangays || [];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        total++;
        const n = (typeof item === "string" ? item : item.name)
          .toLowerCase()
          .replace(/\s*\([^)]*\)/g, "")
          .trim();
        assert.ok(settlementNames.has(n), `Missing verified coordinates for barangay ${n}`);
      }
    }
    assert.equal(total, 218);
    for (const s of BASELINE_MARINDUQUE_SETTLEMENTS) {
      assert.ok(isWithinMarinduqueBounds(s.lat, s.lng), `Out of bounds: ${s.name}`);
    }
  });
});
