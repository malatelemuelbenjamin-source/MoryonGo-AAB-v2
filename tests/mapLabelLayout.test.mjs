import test from "node:test";
import assert from "node:assert/strict";
import {
  computeMarkerLabelLayouts,
  formatMapDestinationLabel,
  rectsOverlap
} from "./.bundles/mapLabelLayout.bundle.mjs";

test("formatMapDestinationLabel formats uppercase destinations cleanly without truncating important acronyms", () => {
  assert.equal(formatMapDestinationLabel("CAPITOL"), "Capitol");
  assert.equal(formatMapDestinationLabel("DAIG"), "Daig");
  assert.equal(
    formatMapDestinationLabel("CAPITOL GOV. CENTER (CSC, COA, LTO, DOST, etc.)"),
    "Capitol Gov. Center"
  );
  assert.equal(formatMapDestinationLabel("IHATUB (MARELCO)"), "Ihatub · MARELCO");
  assert.equal(formatMapDestinationLabel("BANTAD (DAR)"), "Bantad · DAR");
  assert.equal(formatMapDestinationLabel("LAYLAY (STO. NIÑO)"), "Laylay · Sto. Niño");
  assert.equal(formatMapDestinationLabel("BANGBANGALON LABAS/LOOB", { maxLen: 30 }), "Bangbangalon Labas/Loob");
  assert.equal(
    formatMapDestinationLabel("CAPITOL GOV. CENTER (CSC, COA, LTO, DOST, etc.)", { full: true }),
    "Capitol Gov. Center (CSC, COA, LTO, DOST, etc.)"
  );
  assert.equal(formatMapDestinationLabel("Isok I"), "Isok I");
  assert.equal(formatMapDestinationLabel("Isok II"), "Isok II");
  assert.equal(formatMapDestinationLabel("Poblacion – High Town"), "Poblacion – High Town");
  assert.equal(
    formatMapDestinationLabel("Poblacion (Mercado, Murallon, Isok I & Isok II, Tampus)"),
    "Poblacion · 5 Areas"
  );
});

test("computeMarkerLabelLayouts prevents overlapping visible labels and preserves selected marker visibility", () => {
  const layouts = computeMarkerLabelLayouts(
    [
      {
        id: "a",
        x: 200,
        y: 180,
        destination: "CAPITOL",
        fareText: "₱23.00",
        isSelected: true,
        priority: 1
      },
      {
        id: "b",
        x: 204,
        y: 182,
        destination: "CAPITOL GOV. CENTER (CSC, COA, LTO, DOST, etc.)",
        fareText: "₱25.00",
        isSelected: false,
        priority: 2
      },
      {
        id: "c",
        x: 208,
        y: 184,
        destination: "BANGBANGALON LABAS/LOOB",
        fareText: "₱25.00",
        isSelected: false,
        priority: 3
      },
      {
        id: "d",
        x: 420,
        y: 260,
        destination: "CAWIT",
        fareText: "₱37.00",
        isSelected: false,
        priority: 4
      }
    ],
    640,
    390,
    13.2
  );

  assert.equal(layouts.get("a")?.compact, false);
  assert.equal(layouts.get("d")?.compact, false);

  const visibleBoxes = Array.from(layouts.values())
    .filter((v) => !v.compact && v.labelBox)
    .map((v) => v.labelBox);

  for (let i = 0; i < visibleBoxes.length; i++) {
    for (let j = i + 1; j < visibleBoxes.length; j++) {
      assert.equal(rectsOverlap(visibleBoxes[i], visibleBoxes[j], 4), false);
    }
  }
});
