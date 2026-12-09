import type {
  FareCalculationAuditEntry,
  FareCalculationResult,
  FareRuleSnapshot,
  JeepneyStageFareEntry,
  SmartFareRoundingMode,
  SmartFareRule,
  SmartFareRuleStatus,
  SmartRidePassengerType,
  SmartRideSessionStatus,
  SmartRideTricycleTripType,
  SmartRideVehicleType
} from "../types/smartRide";
import type { TricycleFareRecord, TricycleFareZone } from "../types/tricycleFareMatrix";
import { findMatchingFareRecordForPoint } from "./tricycleFareMatrixService";
import { calculateDistance } from "../utils/gpsEngine";

export const FARE_UNAVAILABLE_MESSAGE =
  "Fare information is currently unavailable. Please check with the appropriate transport operator or authorized administrator.";

export function formatManilaTimestamp(epochMs: number = Date.now()): string {
  try {
    const str = new Intl.DateTimeFormat("en-PH", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true
    }).format(new Date(epochMs));
    return `${str} PHT`;
  } catch {
    return new Date(epochMs).toISOString();
  }
}

export function getManilaDateStr(epochMs: number = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date(epochMs));
    const y = parts.find((p) => p.type === "year")?.value || "1970";
    const m = parts.find((p) => p.type === "month")?.value || "01";
    const d = parts.find((p) => p.type === "day")?.value || "01";
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(epochMs).toISOString().slice(0, 10);
  }
}

export function getManilaHour(epochMs: number = Date.now()): number {
  try {
    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      hour: "numeric",
      hour12: false
    }).format(new Date(epochMs));
    const h = Number(hourStr);
    return Number.isFinite(h) ? h % 24 : 12;
  } catch {
    return new Date(epochMs).getUTCHours();
  }
}

export function isManilaNightWindow(
  epochMs: number,
  startHour: number = 21,
  endHour: number = 4
): boolean {
  const hour = getManilaHour(epochMs);
  if (startHour > endHour) {
    return hour >= startHour || hour < endHour;
  }
  return hour >= startHour && hour < endHour;
}

/**
 * 1. EffectiveDateValidator — enforces effectiveStartDate / effectiveEndDate in Asia/Manila.
 */
export const EffectiveDateValidator = {
  isEffectiveAt(
    rule: Pick<SmartFareRule, "effectiveStartDate" | "effectiveEndDate">,
    atMs: number = Date.now()
  ): boolean {
    const todayManila = getManilaDateStr(atMs);
    if (!rule.effectiveStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(rule.effectiveStartDate)) {
      return false;
    }
    if (todayManila < rule.effectiveStartDate) {
      return false;
    }
    if (rule.effectiveEndDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.effectiveEndDate)) return false;
      if (todayManila > rule.effectiveEndDate) return false;
    }
    return true;
  }
};

/**
 * 2. FareRoundingHandler — deterministic fare rounding.
 */
export const FareRoundingHandler = {
  round(amount: number, mode: SmartFareRoundingMode = "nearest_quarter"): number {
    if (!Number.isFinite(amount) || amount < 0) return 0;
    switch (mode) {
      case "nearest_peso":
        return Math.round(amount);
      case "ceil_peso":
        return Math.ceil(amount);
      case "nearest_quarter":
        return Math.round(amount * 4) / 4;
      case "exact_centavos":
      default:
        return Math.round(amount * 100) / 100;
    }
  }
};

/**
 * 3. PassengerDiscountResolver — 20% Student / Senior Citizen / PWD discount.
 */
export const PassengerDiscountResolver = {
  resolve(params: {
    grossFarePhp: number;
    passengerType: SmartRidePassengerType;
    discountEligible: boolean;
    discountPercentage: number;
    roundingMode: SmartFareRoundingMode;
    explicitDiscountedFare?: number | null;
  }): {
    finalFarePhp: number;
    discountAmountPhp: number;
    discountApplied: boolean;
    discountRatePct: number;
  } {
    const gross = Math.max(0, Number(params.grossFarePhp) || 0);
    if (params.passengerType !== "discounted" || !params.discountEligible) {
      const rounded = FareRoundingHandler.round(gross, params.roundingMode);
      return {
        finalFarePhp: rounded,
        discountAmountPhp: 0,
        discountApplied: false,
        discountRatePct: 0
      };
    }

    if (
      typeof params.explicitDiscountedFare === "number" &&
      Number.isFinite(params.explicitDiscountedFare) &&
      params.explicitDiscountedFare >= 0
    ) {
      const finalExplicit = FareRoundingHandler.round(
        params.explicitDiscountedFare,
        params.roundingMode
      );
      const discAmt = Math.max(0, Math.round((gross - finalExplicit) * 100) / 100);
      const rate = gross > 0 ? Math.round((discAmt / gross) * 1000) / 10 : params.discountPercentage;
      return {
        finalFarePhp: finalExplicit,
        discountAmountPhp: discAmt,
        discountApplied: true,
        discountRatePct: rate
      };
    }

    const rawPct = Number(params.discountPercentage);
    const pct = Number.isFinite(rawPct) ? Math.min(100, Math.max(0, rawPct)) : 0;
    const discounted = FareRoundingHandler.round(gross * (1 - pct / 100), params.roundingMode);
    const discountAmountPhp = Math.max(0, Math.round((gross - discounted) * 100) / 100);
    return {
      finalFarePhp: discounted,
      discountAmountPhp,
      discountApplied: true,
      discountRatePct: pct
    };
  }
};

/**
 * 4. FareStageResolver — matches explicit stage ID or origin/destination coordinates/labels.
 */
export const FareStageResolver = {
  resolveStage(params: {
    stages: JeepneyStageFareEntry[] | undefined;
    selectedStageId?: string | null;
    originName?: string;
    destinationName?: string;
    originLat?: number | null;
    originLng?: number | null;
    destinationLat?: number | null;
    destinationLng?: number | null;
  }): JeepneyStageFareEntry | null {
    const stages = params.stages || [];
    if (stages.length === 0) return null;

    if (params.selectedStageId) {
      const byId = stages.find((s) => s.id === params.selectedStageId);
      if (byId) return byId;
    }

    const origNorm = (params.originName || "").trim().toLowerCase();
    const destNorm = (params.destinationName || "").trim().toLowerCase();

    for (const st of stages) {
      const sOrig = st.originStopName.trim().toLowerCase();
      const sDest = st.destinationStopName.trim().toLowerCase();
      const nameMatch =
        (origNorm && destNorm && (origNorm.includes(sOrig) || sOrig.includes(origNorm)) && (destNorm.includes(sDest) || sDest.includes(destNorm))) ||
        (origNorm && destNorm && (origNorm.includes(sDest) || sDest.includes(origNorm)) && (destNorm.includes(sOrig) || sOrig.includes(destNorm)));
      if (nameMatch) return st;

      if (
        typeof params.originLat === "number" &&
        typeof params.originLng === "number" &&
        typeof params.destinationLat === "number" &&
        typeof params.destinationLng === "number" &&
        typeof st.originLat === "number" &&
        typeof st.originLng === "number" &&
        typeof st.destinationLat === "number" &&
        typeof st.destinationLng === "number"
      ) {
        const d1 = calculateDistance(params.originLat, params.originLng, st.originLat, st.originLng);
        const d2 = calculateDistance(
          params.destinationLat,
          params.destinationLng,
          st.destinationLat,
          st.destinationLng
        );
        const d1Rev = calculateDistance(
          params.originLat,
          params.originLng,
          st.destinationLat,
          st.destinationLng
        );
        const d2Rev = calculateDistance(
          params.destinationLat,
          params.destinationLng,
          st.originLat,
          st.originLng
        );
        if (
          (d1 !== null && d2 !== null && d1 <= 400 && d2 <= 400) ||
          (d1Rev !== null && d2Rev !== null && d1Rev <= 400 && d2Rev <= 400)
        ) {
          return st;
        }
      }
    }

    return null;
  }
};

/**
 * 5. DistanceFareCalculator — base distance + per-km excess + minimum fare + optional night schedule.
 */
export const DistanceFareCalculator = {
  computeGross(params: {
    rule: Pick<
      SmartFareRule,
      | "baseFareRegular"
      | "baseDistanceKm"
      | "additionalPerKmFare"
      | "minimumFareRegular"
      | "distanceRoundingStepKm"
      | "nightSurchargeEnabled"
      | "nightStartHourManila"
      | "nightEndHourManila"
      | "nightBaseFare"
      | "nightBaseDistanceKm"
      | "nightAdditionalPerKmFare"
      | "specialTripMultiplier"
      | "perExtraPassengerFare"
    >;
    distanceKm: number;
    atMs: number;
    tricycleTripType?: SmartRideTricycleTripType;
    passengerCount?: number;
  }): {
    grossFarePhp: number;
    baseFarePhp: number;
    distanceFarePhp: number;
    extraPassengerFarePhp: number;
    nightSurchargePhp: number;
    nightApplied: boolean;
  } {
    const rawDistKm = Math.max(0, Number(params.distanceKm) || 0);
    const stepKm = Number(params.rule.distanceRoundingStepKm) || 0;
    const effectiveDistKm =
      stepKm > 0 ? Math.ceil(rawDistKm / stepKm) * stepKm : rawDistKm;

    const nightApplied = Boolean(
      params.rule.nightSurchargeEnabled &&
        isManilaNightWindow(
          params.atMs,
          params.rule.nightStartHourManila ?? 21,
          params.rule.nightEndHourManila ?? 4
        )
    );

    const regularBase = Math.max(0, Number(params.rule.baseFareRegular) || 0);
    const regularBaseKm = Math.max(0, Number(params.rule.baseDistanceKm) || 0);
    const regularPerKm = Math.max(0, Number(params.rule.additionalPerKmFare) || 0);

    const activeBase =
      nightApplied &&
      typeof params.rule.nightBaseFare === "number" &&
      params.rule.nightBaseFare >= 0
        ? params.rule.nightBaseFare
        : regularBase;
    const activeBaseKm =
      nightApplied &&
      typeof params.rule.nightBaseDistanceKm === "number" &&
      params.rule.nightBaseDistanceKm >= 0
        ? params.rule.nightBaseDistanceKm
        : regularBaseKm;
    const activePerKm =
      nightApplied &&
      typeof params.rule.nightAdditionalPerKmFare === "number" &&
      params.rule.nightAdditionalPerKmFare >= 0
        ? params.rule.nightAdditionalPerKmFare
        : regularPerKm;

    const excessKm = Math.max(0, effectiveDistKm - activeBaseKm);
    const distanceFarePhp = Math.round(excessKm * activePerKm * 100) / 100;

    const regularSub =
      regularBase + Math.max(0, effectiveDistKm - regularBaseKm) * regularPerKm;
    const activeSub = Math.max(
      Number(params.rule.minimumFareRegular) || 0,
      activeBase + distanceFarePhp
    );
    const nightSurchargePhp = nightApplied
      ? Math.max(0, Math.round((activeSub - regularSub) * 100) / 100)
      : 0;

    let multipliedSub = activeSub;
    if (
      params.tricycleTripType === "special" &&
      typeof params.rule.specialTripMultiplier === "number" &&
      params.rule.specialTripMultiplier > 0
    ) {
      multipliedSub = activeSub * params.rule.specialTripMultiplier;
    }

    const extraPax = Math.max(0, (params.passengerCount ?? 1) - 1);
    const extraPassengerFarePhp =
      extraPax > 0 &&
      typeof params.rule.perExtraPassengerFare === "number" &&
      params.rule.perExtraPassengerFare > 0
        ? Math.round(extraPax * params.rule.perExtraPassengerFare * 100) / 100
        : 0;

    const grossFarePhp = Math.max(
      Number(params.rule.minimumFareRegular) || 0,
      Math.round((multipliedSub + extraPassengerFarePhp) * 100) / 100
    );

    return {
      grossFarePhp,
      baseFarePhp: activeBase,
      distanceFarePhp,
      extraPassengerFarePhp,
      nightSurchargePhp,
      nightApplied
    };
  }
};

export interface SmartFareQueryInput {
  vehicleType: SmartRideVehicleType;
  municipality: string;
  distanceKm: number;
  passengerType: SmartRidePassengerType;
  tricycleTripType?: SmartRideTricycleTripType;
  passengerCount?: number;
  routeId?: string | null;
  selectedStageId?: string | null;
  originName?: string;
  destinationName?: string;
  originLat?: number | null;
  originLng?: number | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  destinationFareRecordId?: string | null;
  destinationFareZoneId?: string | null;
  rules: SmartFareRule[];
  tricycleFareZones?: TricycleFareZone[];
  tricycleFareRecords?: TricycleFareRecord[];
  frozenSnapshot?: FareRuleSnapshot | null;
  isEstimated?: boolean;
  atMs?: number;
}

function normalizeMuniName(m?: string | null): string {
  return (m || "").trim().toLowerCase();
}

export interface ResolvedFareSource {
  kind: "smart_fare_rule" | "official_tricycle_matrix";
  rule?: SmartFareRule;
  matrixRecord?: TricycleFareRecord;
  matrixZone?: TricycleFareZone;
}

/**
 * 6. FareRuleResolver — resolves strictly approved, active, in-date rules.
 */
export const FareRuleResolver = {
  isRuleEligible(rule: SmartFareRule, atMs: number): boolean {
    if (!rule) return false;
    if (rule.status !== "approved") return false;
    if (!rule.isActive) return false;
    return EffectiveDateValidator.isEffectiveAt(rule, atMs);
  },

  resolve(query: SmartFareQueryInput): ResolvedFareSource | null {
    const atMs = query.atMs ?? Date.now();
    const qMuni = normalizeMuniName(query.municipality);

    const eligibleRules = (query.rules || []).filter((r) => {
      if (r.vehicleType !== query.vehicleType) return false;
      if (!FareRuleResolver.isRuleEligible(r, atMs)) return false;

      const rMuni = normalizeMuniName(r.municipality);
      if (rMuni && rMuni !== "all" && qMuni && rMuni !== qMuni) {
        return false;
      }

      if (query.vehicleType === "jeepney") {
        if (r.routeId && query.routeId && r.routeId !== query.routeId) {
          return false;
        }
        if (r.routeId && !query.routeId) {
          return false;
        }
      }

      if (query.vehicleType === "tricycle") {
        const tripType = query.tricycleTripType || "regular";
        if (
          r.tricycleTripType &&
          r.tricycleTripType !== "all" &&
          r.tricycleTripType !== tripType
        ) {
          return false;
        }
        if (
          r.tricycleZoneId &&
          query.destinationFareZoneId &&
          r.tricycleZoneId !== query.destinationFareZoneId
        ) {
          return false;
        }
        if (r.tricycleZoneId && !query.destinationFareZoneId) {
          return false;
        }
      }

      return true;
    });

    if (eligibleRules.length > 0) {
      const scored = eligibleRules
        .map((r) => {
          let score = 0;
          const rMuni = normalizeMuniName(r.municipality);
          if (rMuni && rMuni !== "all" && rMuni === qMuni) score += 40;
          if (query.vehicleType === "jeepney" && r.routeId && r.routeId === query.routeId) {
            score += 60;
          }
          if (r.calculationType === "stage_matrix") score += 20;
          if (
            query.vehicleType === "tricycle" &&
            r.tricycleZoneId &&
            r.tricycleZoneId === query.destinationFareZoneId
          ) {
            score += 50;
          }
          if (
            query.vehicleType === "tricycle" &&
            r.tricycleTripType &&
            r.tricycleTripType !== "all"
          ) {
            score += 30;
          }
          score += (r.version || 1) * 0.01;
          return { rule: r, score, updatedAtMs: r.updatedAtMs || 0 };
        })
        .sort((a, b) => b.score - a.score || b.updatedAtMs - a.updatedAtMs);

      return { kind: "smart_fare_rule", rule: scored[0].rule };
    }

    // Fallback to official signed Boac MTRB Tricycle Fare Matrix ONLY when
    // trip is Tricycle Regular (or active night notice) and matches an active verified MTRB record.
    if (
      query.vehicleType === "tricycle" &&
      (query.tricycleTripType || "regular") === "regular" &&
      Array.isArray(query.tricycleFareRecords) &&
      Array.isArray(query.tricycleFareZones)
    ) {
      const activeZones = query.tricycleFareZones.filter((z) => z.isActive);
      if (query.destinationFareRecordId) {
        const rec = query.tricycleFareRecords.find(
          (r) => r.id === query.destinationFareRecordId
        );
        const zone = rec ? activeZones.find((z) => z.id === rec.zoneId) : undefined;
        if (rec && zone) {
          return { kind: "official_tricycle_matrix", matrixRecord: rec, matrixZone: zone };
        }
      }
      if (
        typeof query.destinationLat === "number" &&
        typeof query.destinationLng === "number"
      ) {
        const matched = findMatchingFareRecordForPoint(
          query.tricycleFareRecords,
          activeZones,
          query.destinationLat,
          query.destinationLng,
          0.35
        );
        if (matched) {
          return {
            kind: "official_tricycle_matrix",
            matrixRecord: matched.record,
            matrixZone: matched.zone
          };
        }
      }
    }

    return null;
  }
};

function makeUnavailableResult(
  atMs: number,
  isEstimated: boolean
): FareCalculationResult {
  return {
    available: false,
    isEstimated,
    finalFarePhp: null,
    baseFarePhp: null,
    distanceFarePhp: null,
    extraPassengerFarePhp: 0,
    nightSurchargePhp: 0,
    discountAmountPhp: 0,
    discountApplied: false,
    discountRatePct: 0,
    fareBasisLabel: "Approved fare unavailable",
    unavailableReason: FARE_UNAVAILABLE_MESSAGE,
    ruleSnapshot: null,
    calculatedAtMs: atMs,
    manilaTimestamp: formatManilaTimestamp(atMs)
  };
}

function buildSnapshotFromRule(
  rule: SmartFareRule,
  atMs: number,
  nightApplied: boolean,
  stage?: JeepneyStageFareEntry | null
): FareRuleSnapshot {
  return {
    sourceKind: "smart_fare_rule",
    ruleId: rule.id,
    version: rule.version,
    title: rule.title,
    vehicleType: rule.vehicleType,
    municipality: rule.municipality,
    calculationType: rule.calculationType,
    effectiveStartDate: rule.effectiveStartDate,
    effectiveEndDate: rule.effectiveEndDate,
    baseFareRegular: rule.baseFareRegular,
    baseDistanceKm: rule.baseDistanceKm,
    additionalPerKmFare: rule.additionalPerKmFare,
    minimumFareRegular: rule.minimumFareRegular,
    fareRoundingMode: rule.fareRoundingMode,
    discountEligible: rule.discountEligible,
    discountPercentage: rule.discountPercentage,
    nightSurchargeApplied: nightApplied,
    sourceReference: rule.sourceReference,
    approvedBy: rule.approvedBy ?? null,
    approvedAtMs: rule.approvedAtMs ?? null,
    stageId: stage?.id ?? null,
    stageLabel: stage ? `${stage.originStopName} → ${stage.destinationStopName}` : null,
    capturedAtMs: atMs
  };
}

/**
 * 7. JeepneyFareCalculator
 */
export const JeepneyFareCalculator = {
  calculate(params: {
    rule: SmartFareRule;
    query: SmartFareQueryInput;
    atMs: number;
  }): FareCalculationResult {
    const { rule, query, atMs } = params;
    const isEstimated = Boolean(query.isEstimated);

    if (rule.calculationType === "stage_matrix") {
      const stage = FareStageResolver.resolveStage({
        stages: rule.stages,
        selectedStageId: query.selectedStageId,
        originName: query.originName,
        destinationName: query.destinationName,
        originLat: query.originLat,
        originLng: query.originLng,
        destinationLat: query.destinationLat,
        destinationLng: query.destinationLng
      });
      if (!stage) {
        return {
          ...makeUnavailableResult(atMs, isEstimated),
          fareBasisLabel: `${rule.title} — Stage verification required`,
          unavailableReason: `Route boarding/alighting stage could not be matched confidently. Select an approved stage or verify manually. ${FARE_UNAVAILABLE_MESSAGE}`
        };
      }

      const disc = PassengerDiscountResolver.resolve({
        grossFarePhp: stage.regularFare,
        passengerType: query.passengerType,
        discountEligible: rule.discountEligible,
        discountPercentage: rule.discountPercentage,
        roundingMode: rule.fareRoundingMode,
        explicitDiscountedFare: stage.discountedFare
      });

      const snapshot = buildSnapshotFromRule(rule, atMs, false, stage);
      return {
        available: true,
        isEstimated,
        finalFarePhp: disc.finalFarePhp,
        baseFarePhp: stage.regularFare,
        distanceFarePhp: 0,
        extraPassengerFarePhp: 0,
        nightSurchargePhp: 0,
        discountAmountPhp: disc.discountAmountPhp,
        discountApplied: disc.discountApplied,
        discountRatePct: disc.discountRatePct,
        fareBasisLabel: `${rule.title} (Stage: ${stage.originStopName} → ${stage.destinationStopName})`,
        unavailableReason: null,
        ruleSnapshot: snapshot,
        calculatedAtMs: atMs,
        manilaTimestamp: formatManilaTimestamp(atMs)
      };
    }

    if (rule.calculationType === "zone_flat") {
      const gross = Math.max(rule.minimumFareRegular, rule.baseFareRegular);
      const disc = PassengerDiscountResolver.resolve({
        grossFarePhp: gross,
        passengerType: query.passengerType,
        discountEligible: rule.discountEligible,
        discountPercentage: rule.discountPercentage,
        roundingMode: rule.fareRoundingMode
      });
      return {
        available: true,
        isEstimated,
        finalFarePhp: disc.finalFarePhp,
        baseFarePhp: gross,
        distanceFarePhp: 0,
        extraPassengerFarePhp: 0,
        nightSurchargePhp: 0,
        discountAmountPhp: disc.discountAmountPhp,
        discountApplied: disc.discountApplied,
        discountRatePct: disc.discountRatePct,
        fareBasisLabel: `${rule.title} · Flat Approved Fare`,
        unavailableReason: null,
        ruleSnapshot: buildSnapshotFromRule(rule, atMs, false, null),
        calculatedAtMs: atMs,
        manilaTimestamp: formatManilaTimestamp(atMs)
      };
    }

    const distComp = DistanceFareCalculator.computeGross({
      rule,
      distanceKm: query.distanceKm,
      atMs
    });
    const disc = PassengerDiscountResolver.resolve({
      grossFarePhp: distComp.grossFarePhp,
      passengerType: query.passengerType,
      discountEligible: rule.discountEligible,
      discountPercentage: rule.discountPercentage,
      roundingMode: rule.fareRoundingMode
    });

    return {
      available: true,
      isEstimated,
      finalFarePhp: disc.finalFarePhp,
      baseFarePhp: distComp.baseFarePhp,
      distanceFarePhp: distComp.distanceFarePhp,
      extraPassengerFarePhp: 0,
      nightSurchargePhp: distComp.nightSurchargePhp,
      discountAmountPhp: disc.discountAmountPhp,
      discountApplied: disc.discountApplied,
      discountRatePct: disc.discountRatePct,
      fareBasisLabel: `${rule.title} (₱${distComp.baseFarePhp.toFixed(2)}/${rule.baseDistanceKm}km + ₱${rule.additionalPerKmFare.toFixed(2)}/km)`,
      unavailableReason: null,
      ruleSnapshot: buildSnapshotFromRule(rule, atMs, distComp.nightApplied, null),
      calculatedAtMs: atMs,
      manilaTimestamp: formatManilaTimestamp(atMs)
    };
  }
};

/**
 * 8. TricycleFareCalculator
 */
export const TricycleFareCalculator = {
  calculateFromRule(params: {
    rule: SmartFareRule;
    query: SmartFareQueryInput;
    atMs: number;
  }): FareCalculationResult {
    const { rule, query, atMs } = params;
    const isEstimated = Boolean(query.isEstimated);
    const tripType = query.tricycleTripType || "regular";

    if (rule.calculationType === "zone_flat") {
      const extraPax = Math.max(0, (query.passengerCount ?? 1) - 1);
      const extraPhp =
        extraPax > 0 && rule.perExtraPassengerFare
          ? Math.round(extraPax * rule.perExtraPassengerFare * 100) / 100
          : 0;
      const gross = Math.max(rule.minimumFareRegular, rule.baseFareRegular + extraPhp);
      const disc = PassengerDiscountResolver.resolve({
        grossFarePhp: gross,
        passengerType: query.passengerType,
        discountEligible: rule.discountEligible,
        discountPercentage: rule.discountPercentage,
        roundingMode: rule.fareRoundingMode
      });
      return {
        available: true,
        isEstimated,
        finalFarePhp: disc.finalFarePhp,
        baseFarePhp: rule.baseFareRegular,
        distanceFarePhp: 0,
        extraPassengerFarePhp: extraPhp,
        nightSurchargePhp: 0,
        discountAmountPhp: disc.discountAmountPhp,
        discountApplied: disc.discountApplied,
        discountRatePct: disc.discountRatePct,
        fareBasisLabel: `${rule.title} · ${tripType === "special" ? "Special Trip" : "Regular Trip"}`,
        unavailableReason: null,
        ruleSnapshot: buildSnapshotFromRule(rule, atMs, false, null),
        calculatedAtMs: atMs,
        manilaTimestamp: formatManilaTimestamp(atMs)
      };
    }

    const distComp = DistanceFareCalculator.computeGross({
      rule,
      distanceKm: query.distanceKm,
      atMs,
      tricycleTripType: tripType,
      passengerCount: query.passengerCount
    });
    const disc = PassengerDiscountResolver.resolve({
      grossFarePhp: distComp.grossFarePhp,
      passengerType: query.passengerType,
      discountEligible: rule.discountEligible,
      discountPercentage: rule.discountPercentage,
      roundingMode: rule.fareRoundingMode
    });

    return {
      available: true,
      isEstimated,
      finalFarePhp: disc.finalFarePhp,
      baseFarePhp: distComp.baseFarePhp,
      distanceFarePhp: distComp.distanceFarePhp,
      extraPassengerFarePhp: distComp.extraPassengerFarePhp,
      nightSurchargePhp: distComp.nightSurchargePhp,
      discountAmountPhp: disc.discountAmountPhp,
      discountApplied: disc.discountApplied,
      discountRatePct: disc.discountRatePct,
      fareBasisLabel: `${rule.title} · ${tripType === "special" ? "Special" : "Regular"} (₱${distComp.baseFarePhp.toFixed(2)}/${rule.baseDistanceKm}km + ₱${rule.additionalPerKmFare.toFixed(2)}/km)`,
      unavailableReason: null,
      ruleSnapshot: buildSnapshotFromRule(rule, atMs, distComp.nightApplied, null),
      calculatedAtMs: atMs,
      manilaTimestamp: formatManilaTimestamp(atMs)
    };
  },

  calculateFromOfficialMatrix(params: {
    record: TricycleFareRecord;
    zone: TricycleFareZone;
    query: SmartFareQueryInput;
    atMs: number;
  }): FareCalculationResult {
    const { record, zone, query, atMs } = params;
    const isEstimated = Boolean(query.isEstimated);
    const nightNotice = zone.nightTripNotice || null;
    const isNight = nightNotice ? isManilaNightWindow(atMs, 21, 4) : false;

    if (isNight && nightNotice) {
      const rawBaseKm = Number(nightNotice.baseDistanceKm);
      const rawBaseFare = Number(nightNotice.baseFare);
      const rawPerKm = Number(nightNotice.additionalPerKmFare);
      if (
        !Number.isFinite(rawBaseKm) ||
        rawBaseKm < 0 ||
        !Number.isFinite(rawBaseFare) ||
        rawBaseFare <= 0 ||
        !Number.isFinite(rawPerKm) ||
        rawPerKm < 0
      ) {
        return makeUnavailableResult(atMs, isEstimated);
      }
      const baseKm = rawBaseKm;
      const baseFare = rawBaseFare;
      const perKm = rawPerKm;
      const excessKm = Math.max(0, (Number(query.distanceKm) || 0) - baseKm);
      const distFare = Math.round(excessKm * perKm * 100) / 100;
      const gross = baseFare + distFare;
      const disc = PassengerDiscountResolver.resolve({
        grossFarePhp: gross,
        passengerType: query.passengerType,
        discountEligible: true,
        discountPercentage: 20,
        roundingMode: "nearest_peso"
      });
      const snapshot: FareRuleSnapshot = {
        sourceKind: "official_tricycle_matrix",
        ruleId: `mtrb_night_${zone.id}`,
        version: 1,
        title: `${zone.name} Night Tariff (${nightNotice.operatingPeriod})`,
        vehicleType: "tricycle",
        municipality: zone.municipality || "Boac",
        calculationType: "official_zone_matrix",
        effectiveStartDate: "2024-01-01",
        effectiveEndDate: null,
        baseFareRegular: baseFare,
        baseDistanceKm: baseKm,
        additionalPerKmFare: perKm,
        minimumFareRegular: baseFare,
        fareRoundingMode: "nearest_peso",
        discountEligible: true,
        discountPercentage: 20,
        nightSurchargeApplied: true,
        sourceReference: `Official Boac MTRB Matrix · ${zone.name}`,
        approvedBy: "Boac MTRB Ordinance",
        approvedAtMs: zone.updatedAtMs,
        zoneId: zone.id,
        zoneName: zone.name,
        fareRecordId: record.id,
        capturedAtMs: atMs
      };
      return {
        available: true,
        isEstimated,
        finalFarePhp: disc.finalFarePhp,
        baseFarePhp: baseFare,
        distanceFarePhp: distFare,
        extraPassengerFarePhp: 0,
        nightSurchargePhp: Math.max(0, gross - record.regularFare),
        discountAmountPhp: disc.discountAmountPhp,
        discountApplied: disc.discountApplied,
        discountRatePct: disc.discountRatePct,
        fareBasisLabel: `${zone.name} Night Special (${nightNotice.operatingPeriod})`,
        unavailableReason: null,
        ruleSnapshot: snapshot,
        calculatedAtMs: atMs,
        manilaTimestamp: formatManilaTimestamp(atMs)
      };
    }

    if (!Number.isFinite(record.regularFare) || record.regularFare <= 0) {
      return makeUnavailableResult(atMs, isEstimated);
    }

    const disc = PassengerDiscountResolver.resolve({
      grossFarePhp: record.regularFare,
      passengerType: query.passengerType,
      discountEligible: true,
      discountPercentage: 20,
      roundingMode: "exact_centavos",
      explicitDiscountedFare:
        typeof record.discountedFare === "number" &&
        Number.isFinite(record.discountedFare) &&
        record.discountedFare >= 0
          ? record.discountedFare
          : null
    });

    const snapshot: FareRuleSnapshot = {
      sourceKind: "official_tricycle_matrix",
      ruleId: `mtrb_${zone.id}_${record.id}`,
      version: 1,
      title: `${zone.name} · ${record.destination}`,
      vehicleType: "tricycle",
      municipality: zone.municipality || "Boac",
      calculationType: "official_zone_matrix",
      effectiveStartDate: "2024-01-01",
      effectiveEndDate: null,
      baseFareRegular: record.regularFare,
      baseDistanceKm: 0,
      additionalPerKmFare: 0,
      minimumFareRegular: record.regularFare,
      fareRoundingMode: "exact_centavos",
      discountEligible: true,
      discountPercentage: 20,
      nightSurchargeApplied: false,
      sourceReference: `Official Boac MTRB Matrix · ${zone.name}`,
      approvedBy: "Boac MTRB Ordinance",
      approvedAtMs: record.updatedAtMs,
      zoneId: zone.id,
      zoneName: zone.name,
      fareRecordId: record.id,
      capturedAtMs: atMs
    };

    return {
      available: true,
      isEstimated,
      finalFarePhp: disc.finalFarePhp,
      baseFarePhp: record.regularFare,
      distanceFarePhp: 0,
      extraPassengerFarePhp: 0,
      nightSurchargePhp: 0,
      discountAmountPhp: disc.discountAmountPhp,
      discountApplied: disc.discountApplied,
      discountRatePct: disc.discountRatePct,
      fareBasisLabel: `Official MTRB Matrix · ${zone.name} (${record.destination})`,
      unavailableReason: null,
      ruleSnapshot: snapshot,
      calculatedAtMs: atMs,
      manilaTimestamp: formatManilaTimestamp(atMs)
    };
  }
};

/**
 * 9. FareCalculationAudit — builds immutable fare calculation audit log records.
 */
export const FareCalculationAudit = {
  buildEntry(params: {
    sessionId: string;
    tripCode: string;
    vehicleType: SmartRideVehicleType;
    municipality: string;
    originName: string;
    destinationName: string;
    distanceKm: number;
    passengerType: SmartRidePassengerType;
    tricycleTripType?: SmartRideTricycleTripType;
    completionStatus: SmartRideSessionStatus;
    result: FareCalculationResult;
    atMs?: number;
  }): FareCalculationAuditEntry {
    const atMs = params.atMs ?? Date.now();
    return {
      id: `fcalc_${atMs}_${Math.random().toString(36).slice(2, 7)}`,
      sessionId: params.sessionId,
      tripCode: params.tripCode,
      vehicleType: params.vehicleType,
      municipality: params.municipality,
      originName: params.originName,
      destinationName: params.destinationName,
      distanceKm: Math.round(Math.max(0, params.distanceKm) * 1000) / 1000,
      passengerType: params.passengerType,
      tricycleTripType: params.tricycleTripType,
      available: params.result.available,
      finalFarePhp: params.result.finalFarePhp,
      unavailableReason: params.result.unavailableReason,
      ruleId: params.result.ruleSnapshot?.ruleId ?? null,
      ruleVersion: params.result.ruleSnapshot?.version ?? null,
      ruleTitle: params.result.ruleSnapshot?.title ?? null,
      completionStatus: params.completionStatus,
      manilaTimestamp: formatManilaTimestamp(atMs),
      createdAtMs: atMs
    };
  }
};

/**
 * Re-evaluate using an already-frozen rule snapshot (ensures mid-trip admin edits
 * never break an active session's pricing basis and historical rides stay reproducible).
 */
export function calculateFromFrozenSnapshot(params: {
  snapshot: FareRuleSnapshot;
  distanceKm: number;
  passengerType: SmartRidePassengerType;
  tricycleTripType?: SmartRideTricycleTripType;
  passengerCount?: number;
  isEstimated: boolean;
  atMs: number;
  rules?: SmartFareRule[];
  tricycleFareZones?: TricycleFareZone[];
  tricycleFareRecords?: TricycleFareRecord[];
}): FareCalculationResult {
  const { snapshot, distanceKm, passengerType, isEstimated, atMs } = params;

  if (snapshot.sourceKind === "official_tricycle_matrix") {
    const rec = params.tricycleFareRecords?.find((r) => r.id === snapshot.fareRecordId);
    const zone = params.tricycleFareZones?.find((z) => z.id === snapshot.zoneId);
    if (rec && zone) {
      return TricycleFareCalculator.calculateFromOfficialMatrix({
        record: rec,
        zone,
        query: {
          vehicleType: "tricycle",
          municipality: snapshot.municipality,
          distanceKm,
          passengerType,
          tricycleTripType: params.tricycleTripType || "regular",
          passengerCount: params.passengerCount,
          rules: params.rules ?? [],
          isEstimated,
          atMs
        },
        atMs
      });
    }
    const disc = PassengerDiscountResolver.resolve({
      grossFarePhp: snapshot.baseFareRegular,
      passengerType,
      discountEligible: snapshot.discountEligible,
      discountPercentage: snapshot.discountPercentage,
      roundingMode: snapshot.fareRoundingMode
    });
    return {
      available: true,
      isEstimated,
      finalFarePhp: disc.finalFarePhp,
      baseFarePhp: snapshot.baseFareRegular,
      distanceFarePhp: 0,
      extraPassengerFarePhp: 0,
      nightSurchargePhp: 0,
      discountAmountPhp: disc.discountAmountPhp,
      discountApplied: disc.discountApplied,
      discountRatePct: disc.discountRatePct,
      fareBasisLabel: snapshot.title,
      unavailableReason: null,
      ruleSnapshot: snapshot,
      calculatedAtMs: atMs,
      manilaTimestamp: formatManilaTimestamp(atMs)
    };
  }

  if (snapshot.calculationType === "stage_matrix") {
    const matchedRule = params.rules?.find(
      (r) => r.id === snapshot.ruleId && r.version === snapshot.version
    );
    const stage = matchedRule?.stages?.find((s) => s.id === snapshot.stageId);
    const regularFare = stage?.regularFare ?? snapshot.baseFareRegular;
    const disc = PassengerDiscountResolver.resolve({
      grossFarePhp: regularFare,
      passengerType,
      discountEligible: snapshot.discountEligible,
      discountPercentage: snapshot.discountPercentage,
      roundingMode: snapshot.fareRoundingMode,
      explicitDiscountedFare: stage?.discountedFare ?? null
    });
    return {
      available: true,
      isEstimated,
      finalFarePhp: disc.finalFarePhp,
      baseFarePhp: regularFare,
      distanceFarePhp: 0,
      extraPassengerFarePhp: 0,
      nightSurchargePhp: 0,
      discountAmountPhp: disc.discountAmountPhp,
      discountApplied: disc.discountApplied,
      discountRatePct: disc.discountRatePct,
      fareBasisLabel: `${snapshot.title}${snapshot.stageLabel ? ` (${snapshot.stageLabel})` : ""}`,
      unavailableReason: null,
      ruleSnapshot: snapshot,
      calculatedAtMs: atMs,
      manilaTimestamp: formatManilaTimestamp(atMs)
    };
  }

  if (snapshot.calculationType === "zone_flat") {
    const matchedRule = params.rules?.find(
      (r) => r.id === snapshot.ruleId && r.version === snapshot.version
    );
    const extraPax = Math.max(0, (params.passengerCount ?? 1) - 1);
    const extraPhp =
      extraPax > 0 && matchedRule?.perExtraPassengerFare && matchedRule.perExtraPassengerFare > 0
        ? Math.round(extraPax * matchedRule.perExtraPassengerFare * 100) / 100
        : 0;
    const gross = Math.max(snapshot.minimumFareRegular, snapshot.baseFareRegular + extraPhp);
    const disc = PassengerDiscountResolver.resolve({
      grossFarePhp: gross,
      passengerType,
      discountEligible: snapshot.discountEligible,
      discountPercentage: snapshot.discountPercentage,
      roundingMode: snapshot.fareRoundingMode
    });
    return {
      available: true,
      isEstimated,
      finalFarePhp: disc.finalFarePhp,
      baseFarePhp: snapshot.baseFareRegular,
      distanceFarePhp: 0,
      extraPassengerFarePhp: extraPhp,
      nightSurchargePhp: 0,
      discountAmountPhp: disc.discountAmountPhp,
      discountApplied: disc.discountApplied,
      discountRatePct: disc.discountRatePct,
      fareBasisLabel: `${snapshot.title} · Flat Approved Fare`,
      unavailableReason: null,
      ruleSnapshot: snapshot,
      calculatedAtMs: atMs,
      manilaTimestamp: formatManilaTimestamp(atMs)
    };
  }

  const matchedRule = params.rules?.find(
    (r) => r.id === snapshot.ruleId && r.version === snapshot.version
  );
  const distComp = DistanceFareCalculator.computeGross({
    rule: matchedRule || {
      baseFareRegular: snapshot.baseFareRegular,
      baseDistanceKm: snapshot.baseDistanceKm,
      additionalPerKmFare: snapshot.additionalPerKmFare,
      minimumFareRegular: snapshot.minimumFareRegular,
      distanceRoundingStepKm: 0,
      nightSurchargeEnabled: snapshot.nightSurchargeApplied,
      nightStartHourManila: 21,
      nightEndHourManila: 4,
      nightBaseFare: null,
      nightBaseDistanceKm: null,
      nightAdditionalPerKmFare: null,
      specialTripMultiplier: null,
      perExtraPassengerFare: null
    },
    distanceKm,
    atMs,
    tricycleTripType: params.tricycleTripType,
    passengerCount: params.passengerCount
  });
  const disc = PassengerDiscountResolver.resolve({
    grossFarePhp: distComp.grossFarePhp,
    passengerType,
    discountEligible: snapshot.discountEligible,
    discountPercentage: snapshot.discountPercentage,
    roundingMode: snapshot.fareRoundingMode
  });
  return {
    available: true,
    isEstimated,
    finalFarePhp: disc.finalFarePhp,
    baseFarePhp: distComp.baseFarePhp,
    distanceFarePhp: distComp.distanceFarePhp,
    extraPassengerFarePhp: distComp.extraPassengerFarePhp,
    nightSurchargePhp: distComp.nightSurchargePhp,
    discountAmountPhp: disc.discountAmountPhp,
    discountApplied: disc.discountApplied,
    discountRatePct: disc.discountRatePct,
    fareBasisLabel: `${snapshot.title} (₱${distComp.baseFarePhp.toFixed(2)}/${snapshot.baseDistanceKm}km + ₱${snapshot.additionalPerKmFare.toFixed(2)}/km)`,
    unavailableReason: null,
    ruleSnapshot: snapshot,
    calculatedAtMs: atMs,
    manilaTimestamp: formatManilaTimestamp(atMs)
  };
}

/**
 * Centralized SmartFareEngine entry point.
 */
export const SmartFareEngine = {
  calculateFare(query: SmartFareQueryInput): FareCalculationResult {
    const atMs = query.atMs ?? Date.now();
    const isEstimated = Boolean(query.isEstimated);

    if (query.frozenSnapshot) {
      return calculateFromFrozenSnapshot({
        snapshot: query.frozenSnapshot,
        distanceKm: query.distanceKm,
        passengerType: query.passengerType,
        tricycleTripType: query.tricycleTripType,
        passengerCount: query.passengerCount,
        isEstimated,
        atMs,
        rules: query.rules,
        tricycleFareZones: query.tricycleFareZones,
        tricycleFareRecords: query.tricycleFareRecords
      });
    }

    const resolved = FareRuleResolver.resolve(query);
    if (!resolved) {
      return makeUnavailableResult(atMs, isEstimated);
    }

    if (resolved.kind === "official_tricycle_matrix" && resolved.matrixRecord && resolved.matrixZone) {
      return TricycleFareCalculator.calculateFromOfficialMatrix({
        record: resolved.matrixRecord,
        zone: resolved.matrixZone,
        query,
        atMs
      });
    }

    if (!resolved.rule) {
      return makeUnavailableResult(atMs, isEstimated);
    }

    if (query.vehicleType === "jeepney") {
      return JeepneyFareCalculator.calculate({
        rule: resolved.rule,
        query,
        atMs
      });
    }

    return TricycleFareCalculator.calculateFromRule({
      rule: resolved.rule,
      query,
      atMs
    });
  }
};

/**
 * Returns true if the resolved approved fare result depends on actual traveled distance km
 * (including distance-based smart rules AND official Boac MTRB 9 PM–4 AM night distance tariffs).
 * When true, preview estimation MUST NOT guess a price without the passenger's real phone GPS fix.
 */
export function isFareResultDistanceDependent(
  result: FareCalculationResult | null | undefined
): boolean {
  if (!result?.available || !result.ruleSnapshot) return false;
  const snap = result.ruleSnapshot;
  if (snap.calculationType === "distance_based") {
    return true;
  }
  if (
    snap.sourceKind === "official_tricycle_matrix" &&
    snap.nightSurchargeApplied &&
    snap.additionalPerKmFare > 0
  ) {
    return true;
  }
  return false;
}

export interface VehicleFareEligibility {
  vehicleType: SmartRideVehicleType;
  status: "approved_rule" | "official_matrix" | "stage_required" | "unavailable";
  badgeText: string;
  detailText: string;
  ruleTitle: string | null;
  ruleVersion: number | null;
  sourceReference: string | null;
  requiresRealGpsForPreview: boolean;
  nightTariffActive: boolean;
  matchedZoneName: string | null;
  matchedZoneOrigin: { name: string; lat: number; lng: number } | null;
  matchedMaxCapacityNotice: string | null;
}

/**
 * Evaluates verified, approved, active, in-date fare coverage for a vehicle option at a destination.
 * Never invents or hardcodes pricing; reflects strictly what is approved in smartFareRules or active MTRB matrices.
 */
export function assessVehicleFareEligibility(params: {
  vehicleType: SmartRideVehicleType;
  municipality: string;
  destinationLat: number;
  destinationLng: number;
  destinationFareRecordId?: string | null;
  destinationFareZoneId?: string | null;
  routeId?: string | null;
  tricycleTripType?: SmartRideTricycleTripType;
  rules: SmartFareRule[];
  tricycleFareZones?: TricycleFareZone[];
  tricycleFareRecords?: TricycleFareRecord[];
  atMs?: number;
}): VehicleFareEligibility {
  const atMs = params.atMs ?? Date.now();
  const resolved = FareRuleResolver.resolve({
    vehicleType: params.vehicleType,
    municipality: params.municipality,
    distanceKm: 0,
    passengerType: "regular",
    tricycleTripType: params.tricycleTripType || "regular",
    routeId: params.routeId ?? null,
    destinationLat: params.destinationLat,
    destinationLng: params.destinationLng,
    destinationFareRecordId: params.destinationFareRecordId ?? null,
    destinationFareZoneId: params.destinationFareZoneId ?? null,
    rules: params.rules,
    tricycleFareZones: params.tricycleFareZones,
    tricycleFareRecords: params.tricycleFareRecords,
    atMs
  });

  if (!resolved) {
    return {
      vehicleType: params.vehicleType,
      status: "unavailable",
      badgeText: "No Approved Rule",
      detailText: "GPS distance & arrival tracking active (no guessed fare)",
      ruleTitle: null,
      ruleVersion: null,
      sourceReference: null,
      requiresRealGpsForPreview: false,
      nightTariffActive: false,
      matchedZoneName: null,
      matchedZoneOrigin: null,
      matchedMaxCapacityNotice: null
    };
  }

  if (resolved.kind === "official_tricycle_matrix" && resolved.matrixRecord && resolved.matrixZone) {
    const zone = resolved.matrixZone;
    const isNight = Boolean(zone.nightTripNotice && isManilaNightWindow(atMs, 21, 4));
    const hasValidNight = Boolean(
      isNight &&
        zone.nightTripNotice &&
        Number.isFinite(Number(zone.nightTripNotice.baseFare)) &&
        Number(zone.nightTripNotice.baseFare) > 0 &&
        Number.isFinite(Number(zone.nightTripNotice.baseDistanceKm)) &&
        Number.isFinite(Number(zone.nightTripNotice.additionalPerKmFare))
    );
    return {
      vehicleType: "tricycle",
      status: "official_matrix",
      badgeText: hasValidNight ? "Official MTRB Night Tariff" : "Official Boac MTRB",
      detailText: hasValidNight
        ? `${zone.name} · Distance tariff (${zone.nightTripNotice?.operatingPeriod})`
        : `${zone.name} · ${resolved.matrixRecord.destination}`,
      ruleTitle: `${zone.name} · ${resolved.matrixRecord.destination}`,
      ruleVersion: 1,
      sourceReference: `Official Boac MTRB Matrix · ${zone.name}`,
      requiresRealGpsForPreview: hasValidNight && (zone.nightTripNotice?.additionalPerKmFare ?? 0) > 0,
      nightTariffActive: hasValidNight,
      matchedZoneName: zone.name,
      matchedZoneOrigin:
        zone.origin &&
        typeof zone.origin.latitude === "number" &&
        typeof zone.origin.longitude === "number"
          ? {
              name: zone.origin.name,
              lat: zone.origin.latitude,
              lng: zone.origin.longitude
            }
          : null,
      matchedMaxCapacityNotice: zone.passengerCapacityNotice ?? null
    };
  }

  if (resolved.rule) {
    const r = resolved.rule;
    const isNight = Boolean(
      r.nightSurchargeEnabled &&
        isManilaNightWindow(atMs, r.nightStartHourManila ?? 21, r.nightEndHourManila ?? 4)
    );
    if (r.calculationType === "stage_matrix") {
      return {
        vehicleType: params.vehicleType,
        status: "stage_required",
        badgeText: `Approved v${r.version} · Stage`,
        detailText: `${r.title} (${(r.stages || []).length} approved stage${(r.stages || []).length === 1 ? "" : "s"})`,
        ruleTitle: r.title,
        ruleVersion: r.version,
        sourceReference: r.sourceReference,
        requiresRealGpsForPreview: false,
        nightTariffActive: false,
        matchedZoneName: null,
        matchedZoneOrigin: null,
        matchedMaxCapacityNotice: null
      };
    }
    return {
      vehicleType: params.vehicleType,
      status: "approved_rule",
      badgeText: `Approved v${r.version}`,
      detailText:
        r.calculationType === "zone_flat"
          ? `${r.title} · Flat tariff`
          : `${r.title} · Distance-based`,
      ruleTitle: r.title,
      ruleVersion: r.version,
      sourceReference: r.sourceReference,
      requiresRealGpsForPreview: r.calculationType === "distance_based",
      nightTariffActive: isNight,
      matchedZoneName: null,
      matchedZoneOrigin: null,
      matchedMaxCapacityNotice: null
    };
  }

  return {
    vehicleType: params.vehicleType,
    status: "unavailable",
    badgeText: "No Approved Rule",
    detailText: "GPS distance & arrival tracking active (no guessed fare)",
    ruleTitle: null,
    ruleVersion: null,
    sourceReference: null,
    requiresRealGpsForPreview: false,
    nightTariffActive: false,
    matchedZoneName: null,
    matchedZoneOrigin: null,
    matchedMaxCapacityNotice: null
  };
}

export interface SmartFareRuleValidationResult {
  valid: boolean;
  error?: string;
}

export function validateSmartFareRuleInput(
  input: Partial<SmartFareRule>,
  targetStatus?: SmartFareRuleStatus
): SmartFareRuleValidationResult {
  if (!input.title || !input.title.trim()) {
    return { valid: false, error: "Rule title is required." };
  }
  if (input.vehicleType !== "jeepney" && input.vehicleType !== "tricycle") {
    return { valid: false, error: "Vehicle type must be Jeepney or Tricycle." };
  }
  if (!input.municipality || !input.municipality.trim()) {
    return { valid: false, error: "Municipality scope is required." };
  }
  if (!input.effectiveStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveStartDate)) {
    return { valid: false, error: "Valid effective start date (YYYY-MM-DD) is required." };
  }
  if (input.effectiveEndDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveEndDate)) {
      return { valid: false, error: "Effective end date must use YYYY-MM-DD." };
    }
    if (input.effectiveEndDate < input.effectiveStartDate) {
      return { valid: false, error: "Effective end date cannot be earlier than start date." };
    }
  }
  if (Number(input.baseFareRegular) < 0 || !Number.isFinite(Number(input.baseFareRegular))) {
    return { valid: false, error: "Base fare must be zero or greater." };
  }
  if (Number(input.baseDistanceKm) < 0 || !Number.isFinite(Number(input.baseDistanceKm))) {
    return { valid: false, error: "Base distance km must be zero or greater." };
  }
  if (
    Number(input.additionalPerKmFare) < 0 ||
    !Number.isFinite(Number(input.additionalPerKmFare))
  ) {
    return { valid: false, error: "Additional per-km fare must be zero or greater." };
  }
  if (
    Number(input.minimumFareRegular) < 0 ||
    !Number.isFinite(Number(input.minimumFareRegular))
  ) {
    return { valid: false, error: "Minimum fare must be zero or greater." };
  }
  const discPct = Number(input.discountPercentage ?? 20);
  if (!Number.isFinite(discPct) || discPct < 0 || discPct > 100) {
    return { valid: false, error: "Discount percentage must be between 0 and 100." };
  }
  if (input.calculationType === "stage_matrix") {
    const stages = input.stages || [];
    if (stages.length === 0) {
      return { valid: false, error: "Stage matrix rules require at least one stage entry." };
    }
    for (const st of stages) {
      if (!st.originStopName.trim() || !st.destinationStopName.trim()) {
        return { valid: false, error: "Every stage entry must specify origin and destination stops." };
      }
      if (!Number.isFinite(st.regularFare) || st.regularFare <= 0) {
        return { valid: false, error: "Every stage entry must have a positive regular fare." };
      }
    }
  }
  if (targetStatus === "approved" && (!input.sourceReference || !input.sourceReference.trim())) {
    return {
      valid: false,
      error: "Approved fare rules require an official ordinance, LTFRB, or MTRB source reference."
    };
  }
  return { valid: true };
}
