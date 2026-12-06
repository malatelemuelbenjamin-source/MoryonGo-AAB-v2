import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { STORAGE_KEYS } from "../constants/marinduque";
import { useMoryon } from "./MoryonContext";
import { useWeather } from "./WeatherContext";
import {
  OSM_LAMPS_CACHE_TTL_MS,
  fetchOsmStreetLampsForMarinduque
} from "../services/nightLightingService";
import {
  DEFAULT_NIGHT_VISION_PREFS,
  analyzeRouteNightLighting,
  buildAmbientLightNodes,
  computeMunicipalityLightingCoverage,
  createPendingLightingRecord,
  evaluateSolarState,
  findDuplicateLightingRecord,
  resolveEffectiveNightFactor,
  sanitizeNightVisionPrefs,
  validateLightingRecordInput
} from "../services/nightVisionEngine";
import {
  computeSixMunicipalitySunrises,
  evaluateMorningAtmosphere
} from "../services/sunriseAtmosphereEngine";
import type {
  AmbientLightNode,
  LightingDataSourceInfo,
  LightingLocationRecord,
  LightingVerificationLogEntry,
  LightingVerificationStatus,
  MorningAtmosphereState,
  MunicipalityLightingCoverage,
  MunicipalitySunriseInfo,
  NewLightingRecordInput,
  NightVisionMode,
  NightVisionPrefs,
  OsmStreetLampCache,
  RouteNightLightingReport,
  SolarState
} from "../types/nightVision";
import { readJson, writeJson } from "../utils/storage";

const SOLAR_POLL_INTERVAL_MS = 30_000; // Re-evaluate Marinduque solar position every 30s
const MAX_VERIFICATION_LOGS = 200;

function detectSystemReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface NightVisionContextValue {
  nightPrefs: NightVisionPrefs;
  updateNightPrefs: (patch: Partial<NightVisionPrefs>) => void;
  setNightMode: (mode: NightVisionMode) => void;
  cycleNightMode: () => void;
  resetNightPrefs: () => void;
  solarState: SolarState;
  /** Accurate per-municipality sunrise & sunset schedule across all 6 Marinduque towns (PHT). */
  municipalitySunrises: MunicipalitySunriseInfo[];
  /** Coordinated Automatic Sunrise & Morning Atmosphere state (adapted strictly to real weather). */
  morningState: MorningAtmosphereState;
  /** Target 0..1 night factor from mode + solar engine (and sunrise curve in Auto mode). */
  targetNightFactor: number;
  /** Smoothly interpolated 0..1 factor used by the map canvas (zero reload). */
  displayNightFactor: number;
  /** True when dark nighttime styling is active (`displayNightFactor >= 0.45`). */
  isNightActive: boolean;
  /** True while transitioning smoothly between day and night. */
  isTransitioning: boolean;
  /** True when device reduced motion applies based on user pref. */
  effectiveReducedMotion: boolean;
  /** Pre-derived visible-eligible lighting nodes across Marinduque. */
  ambientLightNodes: AmbientLightNode[];
  /** Admin/community lighting records (strictly tagged with verification status). */
  lightingRecords: LightingLocationRecord[];
  /** Audit trail of lighting submissions, verifications, edits, and OSM syncs. */
  verificationLogs: LightingVerificationLogEntry[];
  /** Cached real OpenStreetMap `highway=street_lamp` / `lit=yes` payload (optional lazy sync). */
  osmLampsCache: OsmStreetLampCache | null;
  osmSyncLoading: boolean;
  syncOsmStreetLamps: (force?: boolean) => Promise<void>;
  /** Submit a new lighting record — ALWAYS enters `pending_review` (never auto-verified). */
  submitLightingRecord: (
    input: NewLightingRecordInput
  ) => { ok: true; record: LightingLocationRecord } | { ok: false; error: string };
  /** Explicitly verify/update status of a record (requires authorized_monitor role). */
  setLightingVerificationStatus: (
    recordId: string,
    status: LightingVerificationStatus,
    note?: string
  ) => boolean;
  updateLightingRecord: (
    recordId: string,
    patch: Partial<Pick<LightingLocationRecord, "name" | "source" | "lampCount" | "notes" | "barangay">>
  ) => boolean;
  deleteLightingRecord: (recordId: string) => boolean;
  municipalityCoverage: MunicipalityLightingCoverage[];
  routeLightingReport: RouteNightLightingReport | null;
  dataSources: LightingDataSourceInfo[];
}

const NightVisionContext = createContext<NightVisionContextValue | null>(null);

export const NightVisionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    stops,
    mergedPlaces,
    activePlan,
    monitorRole,
    driverProfile,
    isOffline,
    showToast,
    prefs
  } = useMoryon();
  const { activeBundle, municipalityWeather, selectedTarget } = useWeather();

  const [nightPrefs, setNightPrefs] = useState<NightVisionPrefs>(() =>
    sanitizeNightVisionPrefs(readJson<unknown>(STORAGE_KEYS.nightVisionPrefs, null))
  );

  const [lightingRecords, setLightingRecords] = useState<LightingLocationRecord[]>(() => {
    const raw = readJson<unknown>(STORAGE_KEYS.nightLightingRecords, []);
    return Array.isArray(raw) ? (raw as LightingLocationRecord[]) : [];
  });

  const [verificationLogs, setVerificationLogs] = useState<LightingVerificationLogEntry[]>(() => {
    const raw = readJson<unknown>(STORAGE_KEYS.nightLightingLogs, []);
    return Array.isArray(raw) ? (raw as LightingVerificationLogEntry[]).slice(0, MAX_VERIFICATION_LOGS) : [];
  });

  const [osmLampsCache, setOsmLampsCache] = useState<OsmStreetLampCache | null>(() => {
    const raw = readJson<OsmStreetLampCache | null>(STORAGE_KEYS.nightOsmLampsCache, null);
    return raw && Array.isArray(raw.lampNodes) ? raw : null;
  });
  const [osmSyncLoading, setOsmSyncLoading] = useState(false);

  const [clockMs, setClockMs] = useState<number>(() => Date.now());
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(detectSystemReducedMotion);

  // Respect system prefers-reduced-motion live changes
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setSystemReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // Automatic local time clock + foreground resume detection (zero restart needed)
  useEffect(() => {
    const tick = () => setClockMs(Date.now());
    const id = window.setInterval(tick, SOLAR_POLL_INTERVAL_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", tick);
    };
  }, []);

  const effectiveReducedMotion = nightPrefs.respectReducedMotion && systemReducedMotion;

  // Prefer live Open-Meteo sunrise/sunset from Boac or active bundle when enabled
  const boacDaily = municipalityWeather.Boac?.daily?.[0] ?? activeBundle?.daily?.[0] ?? null;
  const openMeteoSunriseIso = boacDaily?.sunriseIso ?? null;
  const openMeteoSunsetIso = boacDaily?.sunsetIso ?? null;

  const solarState = useMemo(
    () =>
      evaluateSolarState(clockMs, {
        openMeteoSunriseIso,
        openMeteoSunsetIso,
        useLiveProvider: nightPrefs.useLiveSunriseSunset
      }),
    [clockMs, openMeteoSunriseIso, openMeteoSunsetIso, nightPrefs.useLiveSunriseSunset]
  );

  const municipalitySunrises = useMemo(
    () =>
      computeSixMunicipalitySunrises({
        nowMs: clockMs,
        municipalityWeather,
        useLiveProvider: nightPrefs.useLiveSunriseSunset
      }),
    [clockMs, municipalityWeather, nightPrefs.useLiveSunriseSunset]
  );

  const activeMunicipality = selectedTarget.municipality ?? "Boac";

  const morningState = useMemo(
    () =>
      evaluateMorningAtmosphere({
        nowMs: clockMs,
        prefs: nightPrefs,
        solarState,
        activeMunicipality,
        activeWeather: activeBundle?.current ?? null,
        municipalitySunrises,
        reducedMotion: effectiveReducedMotion
      }),
    [
      clockMs,
      nightPrefs,
      solarState,
      activeMunicipality,
      activeBundle,
      municipalitySunrises,
      effectiveReducedMotion
    ]
  );

  const targetNightFactor = useMemo(() => {
    if (nightPrefs.mode === "auto" && nightPrefs.autoSunriseEnabled) {
      return morningState.coordinatedNightFactor;
    }
    return resolveEffectiveNightFactor(nightPrefs.mode, solarState);
  }, [nightPrefs.mode, nightPrefs.autoSunriseEnabled, morningState.coordinatedNightFactor, solarState]);

  // Smooth RAF transition between day and night without reloading the map
  const [displayNightFactor, setDisplayNightFactor] = useState<number>(() => targetNightFactor);
  const displayRef = useRef<number>(targetNightFactor);

  useEffect(() => {
    const target = targetNightFactor;
    const current = displayRef.current;
    if (Math.abs(target - current) <= 0.004) {
      if (current !== target) {
        displayRef.current = target;
        setDisplayNightFactor(target);
      }
      return;
    }

    // Snap immediately when animations are off or reduced-motion is enabled
    if (effectiveReducedMotion || !nightPrefs.animationsEnabled || nightPrefs.animationIntensity === "off") {
      displayRef.current = target;
      setDisplayNightFactor(target);
      return;
    }

    let rafId = 0;
    const startVal = current;
    const durationMs = 680; // Smooth, crisp ~0.68s transition on manual toggle or step
    let startTime = 0;
    let lastEmit = 0;

    const step = (ts: number) => {
      if (!startTime) startTime = ts;
      const elapsed = ts - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-in-out
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const next = startVal + (target - startVal) * eased;

      if (t >= 1) {
        displayRef.current = target;
        setDisplayNightFactor(target);
        return;
      }

      // Throttle state emits (~24 fps max) so mobile canvas repaints stay silky smooth
      if (ts - lastEmit >= 40) {
        lastEmit = ts;
        displayRef.current = next;
        setDisplayNightFactor(Math.round(next * 1000) / 1000);
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [targetNightFactor, effectiveReducedMotion, nightPrefs.animationsEnabled, nightPrefs.animationIntensity]);

  const updateNightPrefs = useCallback((patch: Partial<NightVisionPrefs>) => {
    setNightPrefs((prev) => {
      const next = sanitizeNightVisionPrefs({ ...prev, ...patch });
      writeJson(STORAGE_KEYS.nightVisionPrefs, next);
      return next;
    });
  }, []);

  const setNightMode = useCallback(
    (mode: NightVisionMode) => {
      updateNightPrefs({ mode });
      const fil = prefs.language === "fil";
      if (mode === "auto") {
        showToast(fil ? "Night Vision: Auto (araw/gabi)" : "Night Vision: Auto (local sun)");
      } else if (mode === "night") {
        showToast(fil ? "Night Vision: Naka-ON (Manual)" : "Night Vision: Night Mode");
      } else {
        showToast(fil ? "Night Vision: Day Mode (Manual)" : "Night Vision: Day Mode");
      }
    },
    [prefs.language, showToast, updateNightPrefs]
  );

  const cycleNightMode = useCallback(() => {
    const order: NightVisionMode[] = ["auto", "night", "day"];
    const next = order[(order.indexOf(nightPrefs.mode) + 1) % order.length];
    setNightMode(next);
  }, [nightPrefs.mode, setNightMode]);

  const resetNightPrefs = useCallback(() => {
    const next = { ...DEFAULT_NIGHT_VISION_PREFS };
    setNightPrefs(next);
    writeJson(STORAGE_KEYS.nightVisionPrefs, next);
    showToast("Night Vision settings restored to defaults");
  }, [showToast]);

  const appendLog = useCallback((entry: Omit<LightingVerificationLogEntry, "id" | "timestampMs">) => {
    const full: LightingVerificationLogEntry = {
      ...entry,
      id: `nlog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestampMs: Date.now()
    };
    setVerificationLogs((prev) => {
      const next = [full, ...prev].slice(0, MAX_VERIFICATION_LOGS);
      writeJson(STORAGE_KEYS.nightLightingLogs, next);
      return next;
    });
  }, []);

  const actorLabel = useMemo(() => {
    if (monitorRole === "authorized_monitor") {
      return driverProfile?.driverName
        ? `Admin (${driverProfile.driverName})`
        : "Authorized Admin";
    }
    return driverProfile?.driverName || "Field Reporter";
  }, [driverProfile?.driverName, monitorRole]);

  const submitLightingRecord = useCallback(
    (input: NewLightingRecordInput) => {
      const check = validateLightingRecordInput(input);
      if (!check.valid) return { ok: false as const, error: check.reason };
      const dup = findDuplicateLightingRecord(
        lightingRecords,
        input.lat,
        input.lng,
        input.lightingType
      );
      if (dup) {
        return {
          ok: false as const,
          error: `Duplicate detected within 15 m of "${dup.name}" (${dup.verificationStatus}).`
        };
      }
      const record = createPendingLightingRecord({
        ...input,
        sourceUrl: check.safeSourceUrl,
        submittedBy: input.submittedBy || actorLabel
      });
      const next = [record, ...lightingRecords];
      setLightingRecords(next);
      writeJson(STORAGE_KEYS.nightLightingRecords, next);
      appendLog({
        recordId: record.id,
        recordName: record.name,
        municipality: record.municipality,
        action: "submitted",
        actor: record.submittedBy || actorLabel,
        note: `Submitted as pending_review (source: ${record.source})`
      });
      showToast(`Lighting record "${record.name}" queued for verification`);
      return { ok: true as const, record };
    },
    [actorLabel, appendLog, lightingRecords, showToast]
  );

  const setLightingVerificationStatus = useCallback(
    (recordId: string, status: LightingVerificationStatus, note?: string): boolean => {
      if (monitorRole !== "authorized_monitor") {
        showToast("Switch to Authorized Monitor role to verify lighting records");
        return false;
      }
      const target = lightingRecords.find((r) => r.id === recordId);
      if (!target) return false;
      const now = Date.now();
      const updated: LightingLocationRecord = {
        ...target,
        verificationStatus: status,
        classification: status === "verified" ? "verified" : "unavailable",
        updatedAtMs: now,
        verifiedAtMs: status === "verified" ? now : target.verifiedAtMs ?? null,
        verifiedBy: status === "verified" ? actorLabel : target.verifiedBy ?? null
      };
      const next = lightingRecords.map((r) => (r.id === recordId ? updated : r));
      setLightingRecords(next);
      writeJson(STORAGE_KEYS.nightLightingRecords, next);
      const action: LightingVerificationLogEntry["action"] =
        status === "verified"
          ? "verified"
          : status === "needs_recheck"
            ? "marked_recheck"
            : status === "rejected"
              ? "rejected"
              : "updated";
      appendLog({
        recordId,
        recordName: target.name,
        municipality: target.municipality,
        action,
        actor: actorLabel,
        note: note?.trim() || `Status updated to ${status}`
      });
      showToast(`"${target.name}" marked as ${status.replace("_", " ")}`);
      return true;
    },
    [actorLabel, appendLog, lightingRecords, monitorRole, showToast]
  );

  const updateLightingRecord = useCallback(
    (
      recordId: string,
      patch: Partial<Pick<LightingLocationRecord, "name" | "source" | "lampCount" | "notes" | "barangay">>
    ): boolean => {
      if (monitorRole !== "authorized_monitor") {
        showToast("Authorized Monitor role required to edit records");
        return false;
      }
      const target = lightingRecords.find((r) => r.id === recordId);
      if (!target) return false;
      const updated: LightingLocationRecord = {
        ...target,
        name: patch.name !== undefined ? patch.name.trim().slice(0, 100) || target.name : target.name,
        source: patch.source !== undefined ? patch.source.trim().slice(0, 120) || target.source : target.source,
        barangay: patch.barangay !== undefined ? patch.barangay.trim().slice(0, 80) || target.barangay : target.barangay,
        lampCount:
          patch.lampCount !== undefined
            ? Math.max(1, Math.min(500, Math.round(patch.lampCount)))
            : target.lampCount,
        notes: patch.notes !== undefined ? patch.notes.trim().slice(0, 280) : target.notes,
        updatedAtMs: Date.now()
      };
      const next = lightingRecords.map((r) => (r.id === recordId ? updated : r));
      setLightingRecords(next);
      writeJson(STORAGE_KEYS.nightLightingRecords, next);
      appendLog({
        recordId,
        recordName: updated.name,
        municipality: updated.municipality,
        action: "updated",
        actor: actorLabel,
        note: "Updated lighting metadata"
      });
      return true;
    },
    [actorLabel, appendLog, lightingRecords, monitorRole, showToast]
  );

  const deleteLightingRecord = useCallback(
    (recordId: string): boolean => {
      if (monitorRole !== "authorized_monitor") {
        showToast("Authorized Monitor role required to delete records");
        return false;
      }
      const target = lightingRecords.find((r) => r.id === recordId);
      if (!target) return false;
      const next = lightingRecords.filter((r) => r.id !== recordId);
      setLightingRecords(next);
      writeJson(STORAGE_KEYS.nightLightingRecords, next);
      appendLog({
        recordId,
        recordName: target.name,
        municipality: target.municipality,
        action: "deleted",
        actor: actorLabel,
        note: "Removed lighting inventory record"
      });
      showToast(`Deleted "${target.name}"`);
      return true;
    },
    [actorLabel, appendLog, lightingRecords, monitorRole, showToast]
  );

  const syncOsmStreetLamps = useCallback(
    async (force = false) => {
      if (osmSyncLoading) return;
      if (isOffline) {
        showToast("Offline — OpenStreetMap Overpass sync requires internet");
        return;
      }
      if (
        !force &&
        osmLampsCache &&
        osmLampsCache.status !== "error" &&
        Date.now() - osmLampsCache.fetchedAtMs < OSM_LAMPS_CACHE_TTL_MS
      ) {
        return;
      }
      setOsmSyncLoading(true);
      try {
        const res = await fetchOsmStreetLampsForMarinduque();
        setOsmLampsCache(res);
        writeJson(STORAGE_KEYS.nightOsmLampsCache, res);
        appendLog({
          recordId: "osm_overpass",
          recordName: "OpenStreetMap Streetlights Sync",
          municipality: "Province-wide",
          action: "osm_sync",
          actor: actorLabel,
          note:
            res.status === "ok"
              ? `Synced ${res.lampNodes.length} real OSM nodes (${res.litWayCount} lit=yes roads)`
              : res.status === "empty"
                ? "Overpass returned 0 mapped street_lamp / lit=yes nodes in Marinduque"
                : `Sync unavailable: ${res.errorMessage || "timeout"}`
        });
        if (force) {
          if (res.status === "ok") {
            showToast(`Loaded ${res.lampNodes.length} real OSM streetlight points`);
          } else if (res.status === "empty") {
            showToast("OSM currently has 0 mapped streetlights in Marinduque");
          } else {
            showToast("Overpass sync timed out — try again later");
          }
        }
      } finally {
        setOsmSyncLoading(false);
      }
    },
    [actorLabel, appendLog, isOffline, osmLampsCache, osmSyncLoading, showToast]
  );

  const osmStreetLamps = useMemo(() => osmLampsCache?.lampNodes ?? [], [osmLampsCache]);

  const ambientLightNodes = useMemo(
    () =>
      buildAmbientLightNodes({
        prefs: nightPrefs,
        verifiedRecords: lightingRecords,
        osmStreetLamps,
        stops,
        places: mergedPlaces
      }),
    [nightPrefs, lightingRecords, osmStreetLamps, stops, mergedPlaces]
  );

  const municipalityCoverage = useMemo(
    () =>
      computeMunicipalityLightingCoverage({
        records: lightingRecords,
        osmStreetLamps,
        places: mergedPlaces
      }),
    [lightingRecords, osmStreetLamps, mergedPlaces]
  );

  const routeLightingReport = useMemo(
    () =>
      analyzeRouteNightLighting({
        plan: activePlan,
        verifiedRecords: lightingRecords,
        osmStreetLamps,
        places: mergedPlaces
      }),
    [activePlan, lightingRecords, osmStreetLamps, mergedPlaces]
  );

  const dataSources = useMemo<LightingDataSourceInfo[]>(() => {
    const verifiedCount = lightingRecords.filter((r) => r.verificationStatus === "verified").length;
    return [
      {
        id: "admin_inventory",
        name: "MoryonGo Verified Lighting Inventory",
        classification: "verified",
        provider: "Local Admin / LGU Field Verification",
        status: verifiedCount > 0 ? "active" : "on_demand",
        recordCount: verifiedCount,
        lastUpdatedMs:
          lightingRecords.length > 0
            ? Math.max(...lightingRecords.map((r) => r.updatedAtMs))
            : null,
        description:
          "Administrator-verified streetlight poles, barangay halls, terminals, and public facilities. Records require explicit verification before appearing as verified."
      },
      {
        id: "osm_overpass_lamps",
        name: "OpenStreetMap Streetlights (Overpass)",
        classification: "verified",
        provider: "OpenStreetMap Contributors (highway=street_lamp, lit=yes)",
        status:
          osmLampsCache?.status === "ok"
            ? "active"
            : osmLampsCache?.status === "error"
              ? "unavailable"
              : "on_demand",
        recordCount: osmStreetLamps.length,
        lastUpdatedMs: osmLampsCache?.fetchedAtMs ?? null,
        description:
          "Optional on-demand query of real crowdsourced OSM streetlight nodes and lit=yes highway tags inside Marinduque (6-hour cache)."
      },
      {
        id: "psgc_settlements",
        name: "218 PSGC Barangay & 6 Town Centers",
        classification: "estimated_ambient",
        provider: "Bundled Marinduque PSGC Coordinate Dataset",
        status: "active",
        recordCount: 224,
        lastUpdatedMs: null,
        description:
          "Used strictly for soft estimated ambient glow around verified poblacion, coastal, and barangay centers — never shown as confirmed working streetlights."
      },
      {
        id: "mapped_facilities",
        name: "Mapped Public Facilities, Ports & Terminals",
        classification: "estimated_ambient",
        provider: "MoryonGo Verified Stops (15) & OSM Places",
        status: "active",
        recordCount: stops.length + mergedPlaces.length,
        lastUpdatedMs: null,
        description:
          "Provides subtle ambient illumination at barangay/street zoom around mapped halls, markets, schools, churches, hospitals, and coastal ports."
      },
      {
        id: "solar_engine",
        name: "Sunrise / Sunset Solar Engine (Asia/Manila)",
        classification: "verified",
        provider:
          solarState.source === "open_meteo_daily"
            ? "Open-Meteo Daily API + NOAA Verification"
            : "NOAA General Solar Position Algorithm (Offline-ready)",
        status: "active",
        recordCount: 1,
        lastUpdatedMs: solarState.nowMs,
        description:
          "Computes actual local Marinduque sunrise, sunset, civil twilight transitions, and solar altitude angle year-round without hardcoded 6 PM/6 AM switches."
      }
    ];
  }, [lightingRecords, mergedPlaces.length, osmLampsCache, osmStreetLamps.length, solarState.nowMs, solarState.source, stops.length]);

  const value = useMemo<NightVisionContextValue>(
    () => ({
      nightPrefs,
      updateNightPrefs,
      setNightMode,
      cycleNightMode,
      resetNightPrefs,
      solarState,
      municipalitySunrises,
      morningState,
      targetNightFactor,
      displayNightFactor,
      isNightActive: displayNightFactor >= 0.45,
      isTransitioning:
        (displayNightFactor > 0.01 && displayNightFactor < 0.99) ||
        Math.abs(targetNightFactor - displayNightFactor) > 0.01 ||
        morningState.isActive,
      effectiveReducedMotion,
      ambientLightNodes,
      lightingRecords,
      verificationLogs,
      osmLampsCache,
      osmSyncLoading,
      syncOsmStreetLamps,
      submitLightingRecord,
      setLightingVerificationStatus,
      updateLightingRecord,
      deleteLightingRecord,
      municipalityCoverage,
      routeLightingReport,
      dataSources
    }),
    [
      nightPrefs,
      updateNightPrefs,
      setNightMode,
      cycleNightMode,
      resetNightPrefs,
      solarState,
      municipalitySunrises,
      morningState,
      targetNightFactor,
      displayNightFactor,
      effectiveReducedMotion,
      ambientLightNodes,
      lightingRecords,
      verificationLogs,
      osmLampsCache,
      osmSyncLoading,
      syncOsmStreetLamps,
      submitLightingRecord,
      setLightingVerificationStatus,
      updateLightingRecord,
      deleteLightingRecord,
      municipalityCoverage,
      routeLightingReport,
      dataSources
    ]
  );

  return <NightVisionContext.Provider value={value}>{children}</NightVisionContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useNightVision(): NightVisionContextValue {
  const ctx = useContext(NightVisionContext);
  if (!ctx) throw new Error("useNightVision must be used inside NightVisionProvider");
  return ctx;
}
