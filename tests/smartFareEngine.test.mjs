import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DistanceFareCalculator,
  EffectiveDateValidator,
  FARE_UNAVAILABLE_MESSAGE,
  FareCalculationAudit,
  FareRoundingHandler,
  FareRuleResolver,
  PassengerDiscountResolver,
  SmartFareEngine,
  calculateFromFrozenSnapshot,
  getManilaDateStr,
  getManilaHour,
  isManilaNightWindow,
  validateSmartFareRuleInput
} from "./.bundles/smartFareEngine.bundle.mjs";
import {
  DEFAULT_TRICYCLE_FARE_ZONES,
  ILAYA_II_SEED_RECORDS,
  ILAYA_II_ZONE_ID
} from "./.bundles/tricycleFareMatrixService.bundle.mjs";

const NOW_DAY_PHT = Date.parse("2026-06-15T10:00:00+08:00");
const NOW_NIGHT_PHT = Date.parse("2026-06-15T22:30:00+08:00");

function makeApprovedJeepneyDistanceRule(overrides = {}) {
  return {
    id: "rule_puj_1",
    version: 1,
    title: "Boac-Mogpog PUJ Approved Tariff",
    vehicleType: "jeepney",
    municipality: "All",
    calculationType: "distance_based",
    status: "approved",
    effectiveStartDate: "2026-01-01",
    effectiveEndDate: "2026-12-31",
    isActive: true,
    baseFareRegular: 13,
    baseDistanceKm: 4,
    additionalPerKmFare: 1.8,
    minimumFareRegular: 13,
    fareRoundingMode: "nearest_quarter",
    discountEligible: true,
    discountPercentage: 20,
    sourceReference: "Approved Test Tariff Order 2026-01",
    approvedBy: "Authorized Monitor",
    approvedAtMs: NOW_DAY_PHT - 86400000,
    createdBy: "Authorized Monitor",
    createdAtMs: NOW_DAY_PHT - 86400000,
    updatedAtMs: NOW_DAY_PHT - 86400000,
    ...overrides
  };
}

function makeApprovedTricycleRule(overrides = {}) {
  return {
    id: "rule_trike_1",
    version: 1,
    title: "Gasan Tricycle Ordinance",
    vehicleType: "tricycle",
    municipality: "Gasan",
    calculationType: "distance_based",
    status: "approved",
    effectiveStartDate: "2026-01-01",
    effectiveEndDate: null,
    isActive: true,
    tricycleTripType: "regular",
    baseFareRegular: 15,
    baseDistanceKm: 2,
    additionalPerKmFare: 5,
    minimumFareRegular: 15,
    fareRoundingMode: "nearest_peso",
    discountEligible: true,
    discountPercentage: 20,
    nightSurchargeEnabled: true,
    nightStartHourManila: 21,
    nightEndHourManila: 4,
    nightBaseFare: 25,
    nightBaseDistanceKm: 2,
    nightAdditionalPerKmFare: 8,
    perExtraPassengerFare: 5,
    sourceReference: "Gasan Municipal Ordinance Test",
    approvedBy: "Authorized Monitor",
    approvedAtMs: NOW_DAY_PHT - 86400000,
    createdBy: "Authorized Monitor",
    createdAtMs: NOW_DAY_PHT - 86400000,
    updatedAtMs: NOW_DAY_PHT - 86400000,
    ...overrides
  };
}

describe("SmartFareEngine — Approved Rule Enforcement & No-Fabrication Policy", () => {
  it("returns unavailable notice when no approved active rules exist (never invents sample prices)", () => {
    const res = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 6.4,
      passengerType: "regular",
      rules: [],
      atMs: NOW_DAY_PHT
    });
    assert.equal(res.available, false);
    assert.equal(res.finalFarePhp, null);
    assert.equal(res.unavailableReason, FARE_UNAVAILABLE_MESSAGE);
    assert.equal(res.ruleSnapshot, null);
  });

  it("ignores draft, pending_approval, inactive, expired, and future-dated rules", () => {
    const draftRule = makeApprovedJeepneyDistanceRule({ id: "r_draft", status: "draft" });
    const pendingRule = makeApprovedJeepneyDistanceRule({
      id: "r_pend",
      status: "pending_approval"
    });
    const inactiveRule = makeApprovedJeepneyDistanceRule({ id: "r_inact", isActive: false });
    const expiredRule = makeApprovedJeepneyDistanceRule({
      id: "r_exp",
      effectiveEndDate: "2026-06-14"
    });
    const futureRule = makeApprovedJeepneyDistanceRule({
      id: "r_fut",
      effectiveStartDate: "2026-06-16"
    });

    const res = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 5,
      passengerType: "regular",
      rules: [draftRule, pendingRule, inactiveRule, expiredRule, futureRule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(res.available, false);
    assert.equal(res.finalFarePhp, null);
  });

  it("validates Asia/Manila effective date boundaries and night window (21:00–04:00 PHT)", () => {
    assert.equal(getManilaDateStr(NOW_DAY_PHT), "2026-06-15");
    assert.equal(getManilaHour(NOW_DAY_PHT), 10);
    assert.equal(getManilaHour(NOW_NIGHT_PHT), 22);
    assert.equal(isManilaNightWindow(NOW_DAY_PHT, 21, 4), false);
    assert.equal(isManilaNightWindow(NOW_NIGHT_PHT, 21, 4), true);
    assert.equal(
      isManilaNightWindow(Date.parse("2026-06-15T03:45:00+08:00"), 21, 4),
      true
    );

    const rule = makeApprovedJeepneyDistanceRule({
      effectiveStartDate: "2026-06-15",
      effectiveEndDate: "2026-06-15"
    });
    assert.equal(EffectiveDateValidator.isEffectiveAt(rule, NOW_DAY_PHT), true);
  });
});

describe("SmartFareEngine — Distance, Stage Matrix, Tricycle & Discount Calculations", () => {
  it("computes Jeepney minimum fare within base km and succeeding per-km charge beyond base km", () => {
    const rule = makeApprovedJeepneyDistanceRule();
    const shortTrip = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 2.5,
      passengerType: "regular",
      rules: [rule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(shortTrip.available, true);
    assert.equal(shortTrip.finalFarePhp, 13);
    assert.equal(shortTrip.distanceFarePhp, 0);

    // 7 km = 13 + (3 * 1.8) = 18.4 -> nearest_quarter = 18.5
    const longTrip = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 7,
      passengerType: "regular",
      rules: [rule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(longTrip.available, true);
    assert.equal(longTrip.finalFarePhp, 18.5);

    // 20% Student / Senior / PWD discount on 18.4 = 14.72 -> nearest_quarter = 14.75
    const discTrip = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 7,
      passengerType: "discounted",
      rules: [rule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(discTrip.available, true);
    assert.equal(discTrip.discountApplied, true);
    assert.equal(discTrip.discountRatePct, 20);
    assert.equal(discTrip.finalFarePhp, 14.75);
  });

  it("computes Jeepney stage_matrix fares and honors explicit stage discount", () => {
    const stageRule = makeApprovedJeepneyDistanceRule({
      id: "rule_stage_1",
      calculationType: "stage_matrix",
      stages: [
        {
          id: "stg_boac_gasan",
          originStopName: "Boac Town",
          destinationStopName: "Gasan Public Market",
          regularFare: 25,
          discountedFare: 20
        }
      ]
    });
    const res = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Gasan",
      distanceKm: 12,
      passengerType: "discounted",
      selectedStageId: "stg_boac_gasan",
      rules: [stageRule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(res.available, true);
    assert.equal(res.finalFarePhp, 20);
    assert.equal(res.ruleSnapshot?.stageId, "stg_boac_gasan");

    const unmatchedStage = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Gasan",
      distanceKm: 12,
      passengerType: "regular",
      originName: "Unknown Stop A",
      destinationName: "Unknown Stop B",
      rules: [stageRule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(unmatchedStage.available, false);
    assert.equal(unmatchedStage.finalFarePhp, null);
    assert.ok(unmatchedStage.unavailableReason?.includes("stage"));
    assert.ok(unmatchedStage.unavailableReason?.includes(FARE_UNAVAILABLE_MESSAGE));
  });

  it("computes Tricycle daytime, nighttime, extra passenger, special multiplier, and discount fares from approved rules", () => {
    const trikeRule = makeApprovedTricycleRule();
    // Day 4 km regular + 2 pax (1 extra * 5): 15 + 2*5 + 5 = 30
    const dayRes = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Gasan",
      distanceKm: 4,
      passengerType: "regular",
      tricycleTripType: "regular",
      passengerCount: 2,
      rules: [trikeRule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(dayRes.available, true);
    assert.equal(dayRes.finalFarePhp, 30);
    assert.equal(dayRes.extraPassengerFarePhp, 5);

    // Night 4 km regular 1 pax: night base 25 + 2*8 = 41
    const nightRes = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Gasan",
      distanceKm: 4,
      passengerType: "regular",
      tricycleTripType: "regular",
      passengerCount: 1,
      rules: [trikeRule],
      atMs: NOW_NIGHT_PHT
    });
    assert.equal(nightRes.available, true);
    assert.equal(nightRes.finalFarePhp, 41);
    assert.equal(nightRes.ruleSnapshot?.nightSurchargeApplied, true);

    // Special trip without a special-trip approved rule -> unavailable
    const specRes = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Gasan",
      distanceKm: 4,
      passengerType: "regular",
      tricycleTripType: "special",
      rules: [trikeRule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(specRes.available, false);

    // Special trip with an approved specialTripMultiplier rule -> 2.0x base/distance
    const specApprovedRule = makeApprovedTricycleRule({
      id: "rule_trike_spec",
      tricycleTripType: "special",
      specialTripMultiplier: 2
    });
    const specValidRes = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Gasan",
      distanceKm: 4,
      passengerType: "regular",
      tricycleTripType: "special",
      rules: [specApprovedRule],
      atMs: NOW_DAY_PHT
    });
    assert.equal(specValidRes.available, true);
    assert.equal(specValidRes.finalFarePhp, 50);
  });

  it("uses active verified Boac MTRB Tricycle Matrix ONLY for regular Tricycle trips", () => {
    const sampleRec = ILAYA_II_SEED_RECORDS[0];
    const reg = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Boac",
      distanceKm: 2,
      passengerType: "regular",
      tricycleTripType: "regular",
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: DEFAULT_TRICYCLE_FARE_ZONES,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: NOW_DAY_PHT
    });
    assert.equal(reg.available, true);
    assert.equal(reg.finalFarePhp, sampleRec.regularFare);
    assert.equal(reg.ruleSnapshot?.sourceKind, "official_tricycle_matrix");

    const disc = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Boac",
      distanceKm: 2,
      passengerType: "discounted",
      tricycleTripType: "regular",
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: DEFAULT_TRICYCLE_FARE_ZONES,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: NOW_DAY_PHT
    });
    assert.equal(disc.available, true);
    assert.equal(disc.finalFarePhp, sampleRec.discountedFare);

    // Special trip should NOT fall back to regular MTRB matrix
    const special = SmartFareEngine.calculateFare({
      vehicleType: "tricycle",
      municipality: "Boac",
      distanceKm: 2,
      passengerType: "regular",
      tricycleTripType: "special",
      destinationFareRecordId: sampleRec.id,
      destinationFareZoneId: ILAYA_II_ZONE_ID,
      rules: [],
      tricycleFareZones: DEFAULT_TRICYCLE_FARE_ZONES,
      tricycleFareRecords: ILAYA_II_SEED_RECORDS,
      atMs: NOW_DAY_PHT
    });
    assert.equal(special.available, false);
  });
});

describe("SmartFareEngine — Frozen Snapshot Reproducibility, Validation & Audit", () => {
  it("preserves frozen rule snapshot mid-trip even if admin deactivates or changes rules later", () => {
    const origRule = makeApprovedJeepneyDistanceRule({ baseFareRegular: 13 });
    const startCalc = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 0,
      passengerType: "regular",
      rules: [origRule],
      isEstimated: true,
      atMs: NOW_DAY_PHT
    });
    assert.ok(startCalc.ruleSnapshot);

    // Admin deactivates rule mid-trip and raises new rule to ₱99
    const laterRule = makeApprovedJeepneyDistanceRule({
      id: "rule_new_99",
      baseFareRegular: 99,
      version: 2
    });
    const endCalc = SmartFareEngine.calculateFare({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 6, // 13 + 2*1.8 = 16.6 -> 16.50
      passengerType: "regular",
      rules: [laterRule],
      frozenSnapshot: startCalc.ruleSnapshot,
      isEstimated: false,
      atMs: NOW_DAY_PHT + 600_000
    });
    assert.equal(endCalc.available, true);
    assert.equal(endCalc.ruleSnapshot?.ruleId, origRule.id);
    assert.equal(endCalc.finalFarePhp, 16.5);

    const directFrozen = calculateFromFrozenSnapshot({
      snapshot: startCalc.ruleSnapshot,
      distanceKm: 6,
      passengerType: "regular",
      atMs: NOW_DAY_PHT + 600_000
    });
    assert.equal(directFrozen.finalFarePhp, 16.5);
  });

  it("validates admin fare rule inputs and produces immutable calculation audit entries", () => {
    const bad = validateSmartFareRuleInput(
      {
        title: " ",
        baseFareRegular: -5,
        minimumFareRegular: 0,
        effectiveStartDate: "2026-10-01",
        effectiveEndDate: "2026-09-01",
        sourceReference: ""
      },
      "approved"
    );
    assert.equal(bad.valid, false);

    const good = validateSmartFareRuleInput(makeApprovedJeepneyDistanceRule(), "approved");
    assert.equal(good.valid, true);

    assert.equal(FareRoundingHandler.round(14.62, "nearest_quarter"), 14.5);
    assert.equal(FareRoundingHandler.round(14.62, "nearest_peso"), 15);
    assert.equal(FareRoundingHandler.round(14.12, "ceil_peso"), 15);

    const discOnly = PassengerDiscountResolver.resolve({
      grossFarePhp: 20,
      passengerType: "discounted",
      discountEligible: true,
      discountPercentage: 20,
      roundingMode: "exact_centavos"
    });
    assert.equal(discOnly.finalFarePhp, 16);

    const resolved = FareRuleResolver.resolve({
      vehicleType: "jeepney",
      municipality: "Boac",
      distanceKm: 4,
      passengerType: "regular",
      rules: [makeApprovedJeepneyDistanceRule()],
      atMs: NOW_DAY_PHT
    });
    assert.equal(resolved?.kind, "smart_fare_rule");

    const audit = FareCalculationAudit.buildEntry({
      sessionId: "sr_1",
      tripCode: "SR-1001",
      vehicleType: "jeepney",
      municipality: "Boac",
      originName: "Boac Town",
      destinationName: "Laylay Port",
      distanceKm: 4.1,
      passengerType: "regular",
      completionStatus: "completed",
      result: SmartFareEngine.calculateFare({
        vehicleType: "jeepney",
        municipality: "Boac",
        distanceKm: 4.1,
        passengerType: "regular",
        rules: [makeApprovedJeepneyDistanceRule()],
        atMs: NOW_DAY_PHT
      }),
      atMs: NOW_DAY_PHT
    });
    assert.equal(audit.available, true);
    assert.ok(audit.manilaTimestamp.includes("PHT"));
  });
});
