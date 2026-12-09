import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { EnvAnimationEngine } from "../../components/map/EnvAnimationEngine";
import { MANIWAYA_ISLAND, MARINDUQUE_COASTLINE, TRES_REYES } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { useNightVision } from "../../context/NightVisionContext";
import {
  useWeather,
  type EnvAnimationIntensity,
  type EnvTourSpeed
} from "../../context/WeatherContext";
import {
  ENV_ANIMATION_CATALOG,
  type EnvironmentalAnimationCatalogItem,
  type EnvironmentalAnimationId,
  type RainTransitionMemory,
  buildEnvironmentalPreviewState,
  evaluateCoordinatedEnvironment,
  formatDataBasisBadge,
  getEnvAnimationCatalogItem,
  updateRainTransitionMemory
} from "../../services/environmentalAnimationEngine";
import { describeHeatVisionDataKind, isValidTemperatureC } from "../../services/heatVisionEngine";
import {
  MARINDUQUE_MUNICIPALITY_COORDS,
  formatManilaTime,
  formatRelativeAge
} from "../../services/weatherValidation";
import type { MapStyleId } from "../../types/moryon";
import type { HourlyForecastPoint, MunicipalityName } from "../../types/weather";
import { latToWorldY, lngToWorldX } from "../../utils/geoMath";
import { drawHeatVisionOverlay } from "../../utils/heatVisionRenderer";
import { worldDeltaToScreen } from "../../utils/mapCameraMath";

type PortalTab = "heatvision" | "effects" | "studio";

const PORTAL_CAMERA = {
  lat: 13.412,
  lng: 121.958,
  zoom: 9.75,
  bearing: 0,
  tilt: 0
} as const;

const EFFECT_GROUPS: ReadonlyArray<{
  key: string;
  titleEn: string;
  titleFil: string;
  ids: readonly EnvironmentalAnimationId[];
}> = [
  {
    key: "sky",
    titleEn: "Sky & Diurnal Lighting",
    titleFil: "Langit at Oras ng Araw",
    ids: ["sunrise", "sunny", "sunset", "night_sky"]
  },
  {
    key: "weather",
    titleEn: "Clouds, Fog, Rain & Storms",
    titleFil: "Ulap, Hamog, Ulan at Kidlat",
    ids: ["clouds", "fog", "rainfall", "thunderstorm"]
  },
  {
    key: "coastal",
    titleEn: "Coast, Wind & Smart Accents",
    titleFil: "Dagat, Hangin at Ilaw",
    ids: ["ocean_waves", "wind", "rainbow", "night_lights"]
  }
];

function traceMarinduqueIslandPath(
  ctx: CanvasRenderingContext2D,
  toScreen: (lng: number, lat: number) => [number, number],
  zoom: number
): void {
  const traceRing = (ring: [number, number][]) => {
    for (let i = 0; i < ring.length; i++) {
      const [sx, sy] = toScreen(ring[i][0], ring[i][1]);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
  };
  ctx.beginPath();
  traceRing(MARINDUQUE_COASTLINE);
  traceRing(MANIWAYA_ISLAND);
  const tresR = Math.max(3, Math.min(12, Math.pow(2, zoom - 10) * 2.1));
  for (const [lo, la] of TRES_REYES) {
    const [sx, sy] = toScreen(lo, la);
    ctx.moveTo(sx + tresR, sy);
    ctx.arc(sx, sy, tresR, 0, Math.PI * 2);
  }
}

function drawSafePill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export const HeatEffectsPortalScreen: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    isOffline,
    goBackFromSub,
    focusGeoPointOnMap,
    navigateTab,
    municipalityBoundaries,
    showToast
  } = useMoryon();

  const {
    municipalityWeather,
    marineWeather,
    selectedTarget,
    selectMunicipality,
    weatherLayers,
    setWeatherLayer,
    envPreviewId,
    setEnvPreviewId,
    envPreviewTour,
    setEnvPreviewTour,
    stopEnvPreview,
    envIntensity,
    setEnvIntensity,
    envIntensityScale,
    envTourSpeed,
    setEnvTourSpeed,
    radar,
    solarPrefs,
    setSolarVisionEnabled,
    activeSolarSample,
    isLoadingMunicipalities,
    lastMunicipalSyncMs,
    municipalError,
    refreshAllWeather,
    heatVisionPrefs,
    heatVisionThresholds,
    heatVisionMunicipalSamples,
    activeHeatVisionSample,
    heatVisionLoading,
    heatVisionLastSyncMs,
    setHeatVisionEnabled,
    setHeatVisionOpacity,
    setHeatVisionMeasurementMode,
    setHeatVisionFocusTarget,
    setHeatVisionTimeIso
  } = useWeather();

  const {
    nightPrefs,
    updateNightPrefs,
    solarState,
    morningState,
    displayNightFactor,
    ambientLightNodes,
    lightingRecords,
    osmLampsCache
  } = useNightVision();

  const fil = prefs.language === "fil";
  const isDarkUi =
    prefs.themeMode === "dark" ||
    (prefs.themeMode === "system" &&
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches));

  const [portalTab, setPortalTab] = useState<PortalTab>(() =>
    envPreviewId ? "effects" : "heatvision"
  );
  const [effectsCategoryFilter, setEffectsCategoryFilter] = useState<
    "all" | "sky" | "weather" | "coastal"
  >("all");
  const [isStageExpanded, setIsStageExpanded] = useState(false);
  const [envClockMs, setEnvClockMs] = useState<number>(() => Date.now());
  const rainMemoryRef = useRef<RainTransitionMemory>({});

  useEffect(() => {
    const id = window.setInterval(() => setEnvClockMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    rainMemoryRef.current = updateRainTransitionMemory(
      rainMemoryRef.current,
      municipalityWeather,
      Date.now()
    );
  }, [municipalityWeather]);

  // Ensure live Open-Meteo 6-town weather is available as soon as Portal opens
  useEffect(() => {
    const hasAllSix = MARINDUQUE_MUNICIPALITY_COORDS.every((m) =>
      Boolean(municipalityWeather[m.name])
    );
    if (!hasAllSix && !isOffline && !isLoadingMunicipalities) {
      void refreshAllWeather(false);
    }
  }, [municipalityWeather, isOffline, isLoadingMunicipalities, refreshAllWeather]);

  // Auto-Tour timer lives centrally in WeatherContext so it never double-ticks.

  const verifiedLightNodeCount = useMemo(
    () =>
      lightingRecords.filter((r) => r.verificationStatus === "verified").length +
      (osmLampsCache?.lampNodes.length ?? 0),
    [lightingRecords, osmLampsCache]
  );

  const liveCoordinatedEnv = useMemo(
    () =>
      evaluateCoordinatedEnvironment({
        nowMs: envClockMs,
        solarState,
        morningState,
        nightPrefs,
        displayNightFactor,
        weatherLayers,
        municipalityWeather,
        marineWeather,
        activeMunicipality: selectedTarget.municipality ?? "Boac",
        rainMemory: rainMemoryRef.current,
        verifiedLightCount: verifiedLightNodeCount,
        estimatedLightNodeCount: ambientLightNodes.length,
        mapStyle: prefs.mapStyle
      }),
    [
      envClockMs,
      solarState,
      morningState,
      nightPrefs,
      displayNightFactor,
      weatherLayers,
      municipalityWeather,
      marineWeather,
      selectedTarget.municipality,
      verifiedLightNodeCount,
      ambientLightNodes.length,
      prefs.mapStyle
    ]
  );

  const activeEnvPreviewItem = useMemo(
    () => (envPreviewId ? getEnvAnimationCatalogItem(envPreviewId) : null),
    [envPreviewId]
  );

  const effectivePortalEnv = useMemo(
    () =>
      envPreviewId
        ? buildEnvironmentalPreviewState(envPreviewId, liveCoordinatedEnv)
        : liveCoordinatedEnv,
    [envPreviewId, liveCoordinatedEnv]
  );

  // Selected municipality for HeatVision inspection inside Portal
  const focusedMuni: MunicipalityName = useMemo(() => {
    if (
      heatVisionPrefs.focusTarget !== "gps" &&
      heatVisionPrefs.focusTarget !== "tapped"
    ) {
      return heatVisionPrefs.focusTarget;
    }
    return selectedTarget.municipality;
  }, [heatVisionPrefs.focusTarget, selectedTarget.municipality]);

  const focusedSample =
    heatVisionMunicipalSamples[focusedMuni] ?? activeHeatVisionSample;

  const activeHourlyList = useMemo(
    () => municipalityWeather[focusedMuni]?.hourly ?? municipalityWeather.Boac?.hourly ?? [],
    [municipalityWeather, focusedMuni]
  );

  // Dynamically identify real Open-Meteo coolest & peak hours in the fetched window (no fake data)
  const { coolestRealHour, warmestRealHour } = useMemo(() => {
    let coolest: HourlyForecastPoint | null = null;
    let warmest: HourlyForecastPoint | null = null;
    for (const h of activeHourlyList) {
      if (!isValidTemperatureC(h.temperatureC)) continue;
      if (!coolest || h.temperatureC < (coolest.temperatureC ?? Infinity)) {
        coolest = h;
      }
      if (!warmest || h.temperatureC > (warmest.temperatureC ?? -Infinity)) {
        warmest = h;
      }
    }
    return { coolestRealHour: coolest, warmestRealHour: warmest };
  }, [activeHourlyList]);

  const activeHourIndex = useMemo(() => {
    if (!activeHourlyList.length) return -1;
    if (heatVisionPrefs.selectedTimeIso) {
      const idx = activeHourlyList.findIndex(
        (h) => h.timeIso === heatVisionPrefs.selectedTimeIso
      );
      if (idx >= 0) return idx;
    }
    const targetMs = focusedSample.timestampMs;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < activeHourlyList.length; i++) {
      const d = Math.abs(activeHourlyList[i].timeMs - targetMs);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [activeHourlyList, heatVisionPrefs.selectedTimeIso, focusedSample.timestampMs]);

  // Canvas 1: HeatVision Interactive Preview Map inside Tab 1
  const heatCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const renderHeatPreviewCanvas = useCallback(() => {
    const canvas = heatCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const rect = (parent || canvas).getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Adaptive zoom so full Marinduque fits comfortably inside preview container
    const fitZoom = Math.min(10.05, Math.max(9.05, 9.2 + Math.min(w, h) / 700));
    const cx = lngToWorldX(PORTAL_CAMERA.lng, fitZoom);
    const cy = latToWorldY(PORTAL_CAMERA.lat, fitZoom);
    const worldSize = 256 * Math.pow(2, fitZoom);
    const toScreen = (lo: number, la: number): [number, number] =>
      worldDeltaToScreen(
        lngToWorldX(lo, fitZoom) - cx,
        latToWorldY(la, fitZoom) - cy,
        w,
        h,
        0,
        0
      );

    // Rich maritime backdrop
    const seaGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (isDarkUi) {
      seaGrad.addColorStop(0, "#0b192c");
      seaGrad.addColorStop(1, "#102840");
    } else {
      seaGrad.addColorStop(0, "#cce7f6");
      seaGrad.addColorStop(1, "#aad5ee");
    }
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle latitude/longitude gridlines
    ctx.strokeStyle = isDarkUi ? "rgba(148,163,184,0.1)" : "rgba(14,116,144,0.09)";
    ctx.lineWidth = 1;
    for (let la = 13.15; la <= 13.65; la += 0.1) {
      const [, gy] = toScreen(PORTAL_CAMERA.lng, la);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    for (let lo = 121.75; lo <= 122.25; lo += 0.1) {
      const [gx] = toScreen(lo, PORTAL_CAMERA.lat);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }

    // Island base surface
    ctx.save();
    traceMarinduqueIslandPath(ctx, toScreen, fitZoom);
    ctx.fillStyle = isDarkUi ? "#1e293b" : "#f5f2e6";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isDarkUi ? "#475569" : "#94a3b8";
    ctx.stroke();
    ctx.restore();

    // Render real HeatVision IDW thermal heatmap (forced visible in portal preview stage)
    drawHeatVisionOverlay({
      ctx,
      w,
      h,
      cx,
      cy,
      zoom: fitZoom,
      bearing: 0,
      tilt: 0,
      worldSize,
      isDarkSurface: isDarkUi,
      heatVisionPrefs: { ...heatVisionPrefs, enabled: true },
      heatVisionSamples: heatVisionMunicipalSamples,
      heatVisionThresholds,
      showMunicipalHalos: true
    });

    // Crisp municipal labels + numeric temperature pills
    ctx.font = "700 10.5px system-ui, -apple-system, sans-serif";
    for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
      const s = heatVisionMunicipalSamples[def.name];
      const [sx, sy] = toScreen(def.lng, def.lat);
      const isSelected = def.name === focusedMuni;
      const tempTxt =
        s?.isAvailable && s.activeMetricC !== null ? `${s.activeMetricC.toFixed(1)}°` : "—";
      const label = `${def.name} ${tempTxt}`;
      const tw = ctx.measureText(label).width;
      const pw = tw + 12;
      const ph = 18;
      const px = sx - pw * 0.5;
      const py = sy - ph * 0.5;

      drawSafePill(ctx, px, py, pw, ph, 9);
      ctx.fillStyle = isSelected
        ? "#0f172a"
        : isDarkUi
          ? "rgba(15, 23, 42, 0.88)"
          : "rgba(255, 255, 255, 0.92)";
      ctx.fill();
      ctx.lineWidth = isSelected ? 2 : 1.25;
      ctx.strokeStyle = s?.levelDef?.hexColor ?? (isSelected ? "#f97316" : "#64748b");
      ctx.stroke();

      ctx.fillStyle = isSelected
        ? "#ffffff"
        : isDarkUi
          ? "#f8fafc"
          : "#0f172a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, sx, py + ph * 0.5 + 0.5);
    }
  }, [
    isDarkUi,
    heatVisionPrefs,
    heatVisionMunicipalSamples,
    heatVisionThresholds,
    focusedMuni
  ]);

  useEffect(() => {
    if (portalTab !== "heatvision") return;
    renderHeatPreviewCanvas();
    const onResize = () => renderHeatPreviewCanvas();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [portalTab, renderHeatPreviewCanvas]);

  const handleHeatCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = heatCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      const fitZoom = Math.min(10.05, Math.max(9.05, 9.2 + Math.min(w, h) / 700));
      const cx = lngToWorldX(PORTAL_CAMERA.lng, fitZoom);
      const cy = latToWorldY(PORTAL_CAMERA.lat, fitZoom);

      let nearest: MunicipalityName = focusedMuni;
      let bestDist = Infinity;
      for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
        const [sx, sy] = worldDeltaToScreen(
          lngToWorldX(def.lng, fitZoom) - cx,
          latToWorldY(def.lat, fitZoom) - cy,
          w,
          h,
          0,
          0
        );
        const d = Math.hypot(clickX - sx, clickY - sy);
        if (d < bestDist) {
          bestDist = d;
          nearest = def.name;
        }
      }
      setHeatVisionFocusTarget(nearest);
      selectMunicipality(nearest);
    },
    [focusedMuni, setHeatVisionFocusTarget, selectMunicipality]
  );

  // Canvas 2: Backdrop for the 12 Environmental Effects Preview Stage inside Tab 2
  const effectsBackdropRef = useRef<HTMLCanvasElement | null>(null);
  const effectsFallbackCam = useMemo(
    () => ({
      lat: PORTAL_CAMERA.lat,
      lng: PORTAL_CAMERA.lng,
      zoom: 9.55,
      bearing: 0,
      tilt: 0
    }),
    []
  );

  const renderEffectsBackdrop = useCallback(() => {
    const canvas = effectsBackdropRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const rect = (parent || canvas).getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const z = effectsFallbackCam.zoom;
    const cx = lngToWorldX(effectsFallbackCam.lng, z);
    const cy = latToWorldY(effectsFallbackCam.lat, z);
    const toScreen = (lo: number, la: number): [number, number] =>
      worldDeltaToScreen(
        lngToWorldX(lo, z) - cx,
        latToWorldY(la, z) - cy,
        w,
        h,
        0,
        0
      );

    const isNightStage = effectivePortalEnv.effectiveIsNight;
    const isSunriseStage = effectivePortalEnv.morning.isActive;
    const isSunsetStage = effectivePortalEnv.sunset.isActive && !isSunriseStage;
    const isStormStage = effectivePortalEnv.thunderstormMunicipalities.length > 0;
    const isRainStage = effectivePortalEnv.rainyMunicipalities.length > 0;

    // 1. Calm maritime gradient coordinated cleanly to diurnal/weather mood
    const sea = ctx.createLinearGradient(0, 0, 0, h);
    if (isNightStage) {
      sea.addColorStop(0, "#091527");
      sea.addColorStop(1, "#0f233c");
    } else if (isStormStage) {
      sea.addColorStop(0, "#384b62");
      sea.addColorStop(1, "#273b52");
    } else if (isSunsetStage) {
      sea.addColorStop(0, "#3b2f58");
      sea.addColorStop(0.54, "#675478");
      sea.addColorStop(1, "#234066");
    } else if (isSunriseStage) {
      sea.addColorStop(0, "#688cb5");
      sea.addColorStop(0.65, "#42739e");
      sea.addColorStop(1, "#2c5a82");
    } else if (isRainStage) {
      sea.addColorStop(0, "#5e85a3");
      sea.addColorStop(1, "#446e8e");
    } else {
      sea.addColorStop(0, "#a7d8f0");
      sea.addColorStop(1, "#79badf");
    }
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);

    // 2. Soft coastal bathymetry shelf contour around the island
    ctx.save();
    traceMarinduqueIslandPath(ctx, toScreen, z);
    ctx.lineJoin = "round";
    ctx.lineWidth = 18;
    ctx.strokeStyle = isNightStage
      ? "rgba(56, 189, 248, 0.08)"
      : isSunsetStage
        ? "rgba(253, 186, 116, 0.14)"
        : "rgba(224, 247, 250, 0.24)";
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.strokeStyle = isNightStage
      ? "rgba(56, 189, 248, 0.15)"
      : "rgba(255, 255, 255, 0.26)";
    ctx.stroke();
    ctx.restore();

    // 3. Island landmass & Mount Malindig relief shading
    ctx.save();
    traceMarinduqueIslandPath(ctx, toScreen, z);
    ctx.fillStyle = isNightStage
      ? "#1a2639"
      : isStormStage
        ? "#cad2d9"
        : isSunsetStage
          ? "#dfd0be"
          : isSunriseStage
            ? "#eae2d3"
            : isRainStage
              ? "#d7e1d7"
              : "#eaf0e1";
    ctx.fill();
    ctx.clip();

    // Soft Mount Malindig volcanic relief shading
    const [malX, malY] = toScreen(122.018, 13.241);
    const malR = Math.max(24, w * 0.13);
    const relief = ctx.createRadialGradient(malX, malY, 2, malX, malY, malR);
    relief.addColorStop(0, isNightStage ? "rgba(15, 23, 42, 0.45)" : "rgba(74, 107, 82, 0.22)");
    relief.addColorStop(0.55, isNightStage ? "rgba(30, 41, 59, 0.2)" : "rgba(104, 138, 108, 0.11)");
    relief.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = relief;
    ctx.fillRect(0, 0, w, h);

    // Subtle Marinduque circumferential highway spine connecting all 6 towns
    const highwayOrder: MunicipalityName[] = [
      "Boac",
      "Mogpog",
      "Santa Cruz",
      "Torrijos",
      "Buenavista",
      "Gasan",
      "Boac"
    ];
    ctx.beginPath();
    highwayOrder.forEach((muniName, idx) => {
      const m = MARINDUQUE_MUNICIPALITY_COORDS.find((c) => c.name === muniName);
      if (!m) return;
      const [hx, hy] = toScreen(m.lng, m.lat);
      if (idx === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    });
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isNightStage
      ? "rgba(226, 232, 240, 0.18)"
      : "rgba(100, 116, 139, 0.28)";
    ctx.stroke();
    ctx.restore();

    // Clean island shoreline border
    ctx.save();
    traceMarinduqueIslandPath(ctx, toScreen, z);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = isNightStage ? "rgba(100, 116, 139, 0.72)" : "rgba(71, 85, 105, 0.46)";
    ctx.stroke();
    ctx.restore();

    // 4. Soft glowing streetlights in Night / Sunset preview
    if (isNightStage || isSunsetStage) {
      for (const node of ambientLightNodes.slice(0, 28)) {
        const [sx, sy] = toScreen(node.lng, node.lat);
        if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
        const r = node.classification === "verified" ? 7 : 10;
        const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, r);
        g.addColorStop(0, "rgba(255, 224, 130, 0.85)");
        g.addColorStop(1, "rgba(255, 196, 80, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Crisp halo-stroked town typography (unboxed so effects stay uninterrupted)
    ctx.font = "700 10.5px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const def of MARINDUQUE_MUNICIPALITY_COORDS) {
      const [sx, sy] = toScreen(def.lng, def.lat);
      ctx.beginPath();
      ctx.arc(sx, sy - 9, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = isNightStage ? "rgba(248, 250, 252, 0.8)" : "rgba(15, 23, 42, 0.65)";
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = isNightStage ? "rgba(15, 23, 42, 0.82)" : "rgba(255, 255, 255, 0.86)";
      ctx.strokeText(def.name, sx, sy + 2);
      ctx.fillStyle = isNightStage ? "#e2e8f0" : "#1e293b";
      ctx.fillText(def.name, sx, sy + 2);
    }
  }, [effectsFallbackCam, effectivePortalEnv, ambientLightNodes]);

  useEffect(() => {
    if (portalTab !== "effects") return;
    renderEffectsBackdrop();
    const canvas = effectsBackdropRef.current;
    const host = canvas?.parentElement;
    let ro: ResizeObserver | null = null;
    if (host && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => renderEffectsBackdrop());
      ro.observe(host);
    }
    const onResize = () => renderEffectsBackdrop();
    window.addEventListener("resize", onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [portalTab, isStageExpanded, renderEffectsBackdrop]);

  const stepEffectsPreview = useCallback(
    (delta: 1 | -1) => {
      const curIdx = envPreviewId
        ? ENV_ANIMATION_CATALOG.findIndex((i) => i.id === envPreviewId)
        : -1;
      const nextIdx =
        curIdx < 0
          ? 0
          : (curIdx + delta + ENV_ANIMATION_CATALOG.length) %
            ENV_ANIMATION_CATALOG.length;
      setEnvPreviewId(ENV_ANIMATION_CATALOG[nextIdx].id);
    },
    [envPreviewId, setEnvPreviewId]
  );

  // Smooth keyboard navigation inside 12 Effects Studio tab
  useEffect(() => {
    if (portalTab !== "effects") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepEffectsPreview(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepEffectsPreview(1);
      } else if (e.key === "Escape" && envPreviewId) {
        e.preventDefault();
        stopEnvPreview();
      } else if (e.key === " " && tag !== "BUTTON" && tag !== "A") {
        e.preventDefault();
        if (!weatherLayers.animatedEffects) {
          setWeatherLayer("animatedEffects", true);
        }
        if (!envPreviewId) {
          setEnvPreviewId(ENV_ANIMATION_CATALOG[0].id);
          setEnvPreviewTour(true);
        } else {
          setEnvPreviewTour(!envPreviewTour);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    portalTab,
    envPreviewId,
    envPreviewTour,
    weatherLayers.animatedEffects,
    setWeatherLayer,
    setEnvPreviewId,
    setEnvPreviewTour,
    stopEnvPreview,
    stepEffectsPreview
  ]);

  const openHeatVisionOnLiveMap = useCallback(() => {
    if (!heatVisionPrefs.enabled) {
      setHeatVisionEnabled(true);
    }
    const muniDef =
      MARINDUQUE_MUNICIPALITY_COORDS.find((m) => m.name === focusedMuni) ??
      MARINDUQUE_MUNICIPALITY_COORDS[0];
    focusGeoPointOnMap(muniDef.lat, muniDef.lng, 10.3);
  }, [heatVisionPrefs.enabled, setHeatVisionEnabled, focusedMuni, focusGeoPointOnMap]);

  const openEffectOnLiveMap = useCallback(
    (effectId?: EnvironmentalAnimationId) => {
      if (!weatherLayers.animatedEffects) {
        setWeatherLayer("animatedEffects", true);
      }
      if (effectId) {
        setEnvPreviewId(effectId);
      }
      navigateTab("map");
    },
    [weatherLayers.animatedEffects, setWeatherLayer, setEnvPreviewId, navigateTab]
  );

  const resetAllPreviews = useCallback(() => {
    stopEnvPreview();
    showToast(
      fil
        ? "Bumalik sa totoong Automatic effects mode"
        : "Exited effects preview — displaying Automatic mode"
    );
  }, [stopEnvPreview, showToast, fil]);

  const activeAutoEffectsCount = useMemo(
    () => liveCoordinatedEnv.effects.filter((e) => e.active).length,
    [liveCoordinatedEnv.effects]
  );

  const anyPreviewActive = Boolean(envPreviewId);

  return (
    <div className="subscreen" data-testid="heat_effects_portal_screen">
      <SubHeader
        title={fil ? "HeatVision & Effects Portal" : "HeatVision & Effects Portal"}
        subtitle={
          fil
            ? "Pinag-isang studio para sa totoong Thermal Map at 12 Effects"
            : "Organized Live Thermal Heatmap & 12 Environmental Effects Studio"
        }
        onBack={goBackFromSub}
        rightSlot={
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
            onClick={() => navigateTab("map")}
          >
            🗺️ {fil ? "Mapa" : "Live Map"}
          </button>
        }
      />

      <div className="subscreen-scroll portal-scroll-inner stack-12">
        {/* Live Telemetry & Active Preview Status Strip */}
        <div
          className="moryon-card pad-12 stack-8"
          style={{
            borderColor: anyPreviewActive ? "var(--primary)" : "var(--line)",
            background: anyPreviewActive
              ? "color-mix(in srgb, var(--primary) 7%, var(--surface))"
              : "var(--surface)"
          }}
        >
          <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
            <div className="portal-telemetry-strip">
              <span className="portal-telemetry-item is-strong">
                🕒 {liveCoordinatedEnv.manilaTimeLabel} PHT
              </span>
              <span className="portal-telemetry-sep" aria-hidden="true">·</span>
              <span className="portal-telemetry-item">
                🌡️ {focusedMuni}{" "}
                <strong>
                  {focusedSample.isAvailable && focusedSample.activeMetricC !== null
                    ? `${focusedSample.activeMetricC.toFixed(1)}°C`
                    : heatVisionLoading
                      ? "Syncing…"
                      : "Unavailable"}
                </strong>
              </span>
              <span className="portal-telemetry-sep" aria-hidden="true">·</span>
              <span className="portal-telemetry-item">
                ✨ {activeAutoEffectsCount}/12 Auto Active
              </span>
              {isOffline && (
                <>
                  <span className="portal-telemetry-sep" aria-hidden="true">·</span>
                  <span className="portal-telemetry-item is-warn">Offline Cache</span>
                </>
              )}
            </div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {anyPreviewActive && (
                <button
                  type="button"
                  className="crimson-btn"
                  data-testid="portal_reset_all_previews_btn"
                  style={{ width: "auto", minHeight: 30, padding: "0 11px", fontSize: "0.73rem" }}
                  onClick={resetAllPreviews}
                >
                  ✕ {fil ? "Balik Live Data" : "Exit All Previews"}
                </button>
              )}
              <button
                type="button"
                className="outline-btn"
                disabled={isLoadingMunicipalities || isOffline}
                style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.73rem" }}
                onClick={() => void refreshAllWeather(true)}
              >
                {isLoadingMunicipalities ? "Syncing…" : "↻ Sync Weather"}
              </button>
            </div>
          </div>

          {anyPreviewActive && activeEnvPreviewItem && (
            <div
              className="hv-preview-banner"
              style={{ marginTop: 2 }}
              data-testid="portal_active_preview_notice"
            >
              <strong>✨ {fil ? "EFFECTS PREVIEW AKTIBO:" : "EFFECTS PREVIEW ACTIVE:"}</strong>{" "}
              <span>
                {`${activeEnvPreviewItem.code}. ${activeEnvPreviewItem.labelEn} — `}
                {fil
                  ? "Visual preview lamang ng shader effect; hindi nito binabago ang HeatVision o Open-Meteo cache."
                  : "Visual animation preview only; HeatVision and live Open-Meteo telemetry stay untouched."}
              </span>
            </div>
          )}

          {municipalError && (
            <div className="label-xs" style={{ color: "#b91c1c" }}>
              {municipalError}
            </div>
          )}
        </div>

        {/* Organized 3-Tab Studio Switcher */}
        <div className="wx-section-tabs" role="tablist" aria-label="Portal sections">
          <button
            type="button"
            role="tab"
            aria-selected={portalTab === "heatvision"}
            data-testid="portal_tab_heatvision"
            className={`wx-sec-tab${portalTab === "heatvision" ? " active" : ""}`}
            onClick={() => setPortalTab("heatvision")}
          >
            <span>🌡️</span>
            <span>{fil ? "HeatVision (Live Data)" : "HeatVision Studio"}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={portalTab === "effects"}
            data-testid="portal_tab_effects"
            className={`wx-sec-tab${portalTab === "effects" ? " active" : ""}`}
            onClick={() => setPortalTab("effects")}
          >
            <span>✨</span>
            <span>{fil ? "12 Effects Studio" : "12 Environmental Effects"}</span>
            {envPreviewId && <span className="wx-sec-badge">PRE</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={portalTab === "studio"}
            data-testid="portal_tab_studio"
            className={`wx-sec-tab${portalTab === "studio" ? " active" : ""}`}
            onClick={() => setPortalTab("studio")}
          >
            <span>🧭</span>
            <span>{fil ? "Map Studio at Kalusugan" : "Combined Map Studio"}</span>
          </button>
        </div>

        {/* ================================================================
            TAB 1: HEATVISION STUDIO (100% REAL OPEN-METEO TELEMETRY)
           ================================================================ */}
        {portalTab === "heatvision" && (
          <div className="stack-12" data-testid="portal_heatvision_section">
            <div className="portal-studio-grid">
              {/* Interactive Thermal Map Card */}
              <div className="moryon-card pad-12 stack-10">
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <div className="title-md">
                      🌡️ {fil ? "Marinduque Thermal Map" : "Marinduque HeatVision (Real Data)"}
                    </div>
                    <div className="body-sm">
                      {fil
                        ? "Totoong datos mula sa Open-Meteo across 6 municipalities. Pindutin ang bayan upang suriin."
                        : "Real Open-Meteo 2m thermal interpolation across Marinduque. Tap any town to inspect."}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`sv-mini-btn${heatVisionPrefs.enabled ? " active" : ""}`}
                      data-testid="portal_hv_layer_toggle"
                      onClick={() => setHeatVisionEnabled(!heatVisionPrefs.enabled)}
                    >
                      {heatVisionPrefs.enabled ? "Map Layer ON" : "Map Layer OFF"}
                    </button>
                    <button
                      type="button"
                      className="crimson-btn"
                      data-testid="portal_hv_open_map_btn"
                      style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.73rem" }}
                      onClick={openHeatVisionOnLiveMap}
                    >
                      🗺️ {fil ? "Buksan sa Mapa" : "Open on Map ›"}
                    </button>
                  </div>
                </div>

                {/* Real Open-Meteo Time Slot Quick Picks (Zero Fabricated Temperatures) */}
                <div className="stack-6">
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {fil
                      ? "TOTOONG ORAS NG OPEN-METEO (48H MODEL):"
                      : "REAL OPEN-METEO TIME WINDOW (LIVE / 48H HOURLY):"}
                  </div>
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      data-testid="portal_hv_time_live"
                      className={`pref-pill${!heatVisionPrefs.selectedTimeIso ? " active" : ""}`}
                      onClick={() => setHeatVisionTimeIso(null)}
                    >
                      🟢 {fil ? "Live Ngayon" : "Live Current Model"}
                    </button>
                    {coolestRealHour && coolestRealHour.temperatureC !== null && (
                      <button
                        type="button"
                        data-testid="portal_hv_time_coolest"
                        className={`pref-pill${heatVisionPrefs.selectedTimeIso === coolestRealHour.timeIso ? " active" : ""}`}
                        onClick={() => setHeatVisionTimeIso(coolestRealHour.timeIso)}
                      >
                        ❄️{" "}
                        {fil ? "Pinakamalamig" : "Coolest Real Hour"} (
                        {coolestRealHour.temperatureC.toFixed(1)}°C ·{" "}
                        {formatManilaTime(coolestRealHour.timeMs, true)})
                      </button>
                    )}
                    {warmestRealHour && warmestRealHour.temperatureC !== null && (
                      <button
                        type="button"
                        data-testid="portal_hv_time_warmest"
                        className={`pref-pill${heatVisionPrefs.selectedTimeIso === warmestRealHour.timeIso ? " active" : ""}`}
                        onClick={() => setHeatVisionTimeIso(warmestRealHour.timeIso)}
                      >
                        🔥{" "}
                        {fil ? "Pinakamainit" : "Peak Real Hour"} (
                        {warmestRealHour.temperatureC.toFixed(1)}°C ·{" "}
                        {formatManilaTime(warmestRealHour.timeMs, true)})
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Interactive Canvas Container */}
                <div className="portal-preview-stage" style={{ position: "relative" }}>
                  <canvas
                    ref={heatCanvasRef}
                    onClick={handleHeatCanvasClick}
                    style={{ width: "100%", height: "100%", display: "block", cursor: "pointer" }}
                    aria-label="Interactive HeatVision Marinduque map"
                  />
                  <div className="portal-stage-badge">
                    {focusedSample.isAvailable ? (
                      <span className="status-pill verified" style={{ fontSize: "0.66rem" }}>
                        {describeHeatVisionDataKind(focusedSample.dataKind, fil).toUpperCase()} ·{" "}
                        {heatVisionPrefs.measurementMode === "heat_index" ? "HEAT INDEX" : "2M AIR"}
                      </span>
                    ) : (
                      <span className="status-pill stale" style={{ fontSize: "0.66rem" }}>
                        {heatVisionLoading
                          ? fil
                            ? "KUMUKUHA NG TOTOONG DATOS…"
                            : "SYNCING REAL OPEN-METEO DATA…"
                          : isOffline
                            ? fil
                              ? "OFFLINE · WALANG TOTOONG DATOS"
                              : "OFFLINE · TEMPERATURE UNAVAILABLE"
                            : fil
                              ? "WALANG TOTOONG DATOS"
                              : "REAL DATA UNAVAILABLE"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Controls: Air Temp vs Heat Index + Opacity + Timeline */}
                <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`sv-mini-btn${heatVisionPrefs.measurementMode === "air_temperature" ? " active" : ""}`}
                      onClick={() => setHeatVisionMeasurementMode("air_temperature")}
                    >
                      🌡️ Air Temp (2m °C)
                    </button>
                    <button
                      type="button"
                      className={`sv-mini-btn${heatVisionPrefs.measurementMode === "heat_index" ? " active" : ""}`}
                      onClick={() => setHeatVisionMeasurementMode("heat_index")}
                    >
                      🔥 Heat Index (°C)
                    </button>
                  </div>
                  <label className="row" style={{ gap: 6, flex: 1, minWidth: 160 }}>
                    <span className="label-xs">
                      Opacity ({Math.round(heatVisionPrefs.opacity * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      value={Math.round(heatVisionPrefs.opacity * 100)}
                      style={{ flex: 1, accentColor: "#F4511E" }}
                      onChange={(e) => setHeatVisionOpacity(Number(e.target.value) / 100)}
                    />
                  </label>
                </div>

                {activeHourlyList.length > 2 && (
                  <div className="sv-timeline-box">
                    <div className="row-between" style={{ gap: 6 }}>
                      <span className="label-xs">
                        ⏱️ {fil ? "Oras-oras na Timeline" : "Hourly Temperature Scrub"} (
                        {activeHourlyList.length}h)
                      </span>
                      {heatVisionPrefs.selectedTimeIso ? (
                        <button
                          type="button"
                          className="sv-mini-btn active"
                          onClick={() => setHeatVisionTimeIso(null)}
                        >
                          ● Back to Current
                        </button>
                      ) : (
                        <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                          Current Estimate
                        </span>
                      )}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={activeHourlyList.length - 1}
                      value={Math.max(0, activeHourIndex)}
                      onChange={(e) => {
                        const pt = activeHourlyList[Number(e.target.value)];
                        if (pt) setHeatVisionTimeIso(pt.timeIso);
                      }}
                    />
                    <div className="row-between label-xs" style={{ color: "var(--ink-soft)" }}>
                      <span>{formatManilaTime(activeHourlyList[0].timeMs, true)}</span>
                      <strong>
                        {activeHourIndex >= 0
                          ? formatManilaTime(activeHourlyList[activeHourIndex].timeMs, true)
                          : "Current"}
                      </strong>
                      <span>
                        {formatManilaTime(
                          activeHourlyList[activeHourlyList.length - 1].timeMs,
                          true
                        )}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Selected Town Telemetry + 6-Municipality Grid + 5-Level Thresholds */}
              <div className="stack-10">
                <div className="moryon-card pad-12 stack-8">
                  <div className="row-between" style={{ gap: 6 }}>
                    <div>
                      <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        FOCUSED MUNICIPALITY
                      </div>
                      <div className="title-md">
                        {focusedSample.municipality} ·{" "}
                        {focusedSample.isAvailable && focusedSample.activeMetricC !== null
                          ? `${focusedSample.activeMetricC.toFixed(1)}°C`
                          : "Unavailable"}
                      </div>
                    </div>
                    <span
                      className="sv-kind-tag"
                      style={{
                        background: focusedSample.levelDef
                          ? `${focusedSample.levelDef.hexColor}33`
                          : undefined,
                        borderColor: focusedSample.levelDef?.hexColor ?? "#64748b",
                        color: "var(--ink)"
                      }}
                    >
                      {focusedSample.levelDef
                        ? `L${focusedSample.levelDef.level} · ${
                            fil ? focusedSample.levelDef.labelFil : focusedSample.levelDef.labelEn
                          }`
                        : "UNAVAILABLE"}
                    </span>
                  </div>

                  <div className="sv-metrics-grid">
                    <div className="sv-metric-box">
                      <div className="sv-metric-label">Air Temp (2m)</div>
                      <div className="sv-metric-value">
                        {focusedSample.airTempC !== null
                          ? `${focusedSample.airTempC.toFixed(1)}°C`
                          : "—"}
                      </div>
                    </div>
                    <div className="sv-metric-box">
                      <div className="sv-metric-label">Apparent Temp</div>
                      <div className="sv-metric-value">
                        {focusedSample.apparentTempC !== null
                          ? `${focusedSample.apparentTempC.toFixed(1)}°C`
                          : "—"}
                      </div>
                    </div>
                    <div className="sv-metric-box">
                      <div className="sv-metric-label">Humidity</div>
                      <div className="sv-metric-value">
                        {focusedSample.humidityPct !== null
                          ? `${Math.round(focusedSample.humidityPct)}%`
                          : "—"}
                      </div>
                    </div>
                    <div className="sv-metric-box">
                      <div className="sv-metric-label">Calc Heat Index</div>
                      <div className="sv-metric-value">
                        {focusedSample.heatIndexC !== null
                          ? `${focusedSample.heatIndexC.toFixed(1)}°C`
                          : "—"}
                      </div>
                    </div>
                    <div className="sv-metric-box">
                      <div className="sv-metric-label">High / Low</div>
                      <div className="sv-metric-value">
                        {focusedSample.dailyMaxC !== null && focusedSample.dailyMinC !== null
                          ? `${focusedSample.dailyMaxC.toFixed(0)}° / ${focusedSample.dailyMinC.toFixed(0)}°`
                          : "—"}
                      </div>
                    </div>
                    <div className="sv-metric-box">
                      <div className="sv-metric-label">Classification</div>
                      <div className="sv-metric-value" style={{ fontSize: "0.73rem" }}>
                        {describeHeatVisionDataKind(focusedSample.dataKind, fil)}
                      </div>
                    </div>
                  </div>

                  <div className="label-xs" style={{ color: "var(--ink-soft)", lineHeight: 1.38 }}>
                    {focusedSample.source} · {focusedSample.spatialResolutionNote}
                    {heatVisionLastSyncMs
                      ? ` · Updated ${formatManilaTime(heatVisionLastSyncMs, false)} (${formatRelativeAge(heatVisionLastSyncMs)})`
                      : ""}
                  </div>
                </div>

                {/* 6 Municipalities Thermal Cards */}
                <div className="moryon-card pad-12 stack-8">
                  <div className="label-xs">
                    {fil ? "6 NA BAYAN SA MARINDUQUE" : "ALL 6 MARINDUQUE MUNICIPALITIES"}
                  </div>
                  <div className="portal-muni-grid">
                    {MARINDUQUE_MUNICIPALITY_COORDS.map((def) => {
                      const s = heatVisionMunicipalSamples[def.name];
                      const active = def.name === focusedMuni;
                      return (
                        <button
                          key={def.name}
                          type="button"
                          className={`portal-muni-tile${active ? " active" : ""}`}
                          onClick={() => {
                            setHeatVisionFocusTarget(def.name);
                            selectMunicipality(def.name);
                          }}
                        >
                          <div className="row-between" style={{ width: "100%" }}>
                            <strong style={{ fontSize: "0.78rem" }}>{def.name}</strong>
                            <span
                              className="hv-legend-dot"
                              style={{ background: s?.levelDef?.hexColor ?? "#94a3b8" }}
                            />
                          </div>
                          <div style={{ fontSize: "0.96rem", fontWeight: 800 }}>
                            {s?.isAvailable && s.activeMetricC !== null
                              ? `${s.activeMetricC.toFixed(1)}°C`
                              : "—"}
                          </div>
                          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                            {s?.levelDef
                              ? fil
                                ? s.levelDef.labelFil
                                : s.levelDef.labelEn
                              : "Unavailable"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5-Level Configurable Heat Intensity Reference */}
                <div className="moryon-card pad-12 stack-6">
                  <div className="row-between">
                    <span className="label-xs">
                      5-LEVEL CLASSIFICATION ({heatVisionPrefs.measurementMode === "heat_index" ? "HEAT INDEX" : "2M AIR TEMP"})
                    </span>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {heatVisionThresholds.configId}
                    </span>
                  </div>
                  {heatVisionThresholds.levels.map((lvl) => (
                    <div
                      key={lvl.id}
                      className="row"
                      style={{
                        gap: 8,
                        padding: "5px 7px",
                        borderRadius: 8,
                        background:
                          focusedSample.levelId === lvl.id
                            ? `${lvl.hexColor}26`
                            : "var(--surface-2)",
                        border:
                          focusedSample.levelId === lvl.id
                            ? `1px solid ${lvl.hexColor}`
                            : "1px solid var(--line)"
                      }}
                    >
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 4,
                          background: lvl.hexColor,
                          border: "1px solid rgba(15,23,42,0.22)",
                          flexShrink: 0
                        }}
                      />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="row-between" style={{ gap: 6 }}>
                          <strong style={{ fontSize: "0.74rem" }}>
                            L{lvl.level} · {fil ? lvl.labelFil : lvl.labelEn}
                          </strong>
                          <span className="label-xs" style={{ fontWeight: 700 }}>
                            {lvl.rangeLabel}
                          </span>
                        </div>
                        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                          {fil ? lvl.meaningFil : lvl.meaningEn}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="label-xs" style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                    {fil ? heatVisionThresholds.basisNoteFil : heatVisionThresholds.basisNoteEn}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 2: 12 ENVIRONMENTAL EFFECTS STUDIO & PREVIEW STAGE
           ================================================================ */}
        {portalTab === "effects" && (
          <div className="effects-studio-grid" data-testid="portal_effects_section">
            {/* LEFT COLUMN: STICKY INTERACTIVE EFFECTS STAGE & TRANSPORT DOCK */}
            <div className="effects-sticky-stage stack-10">
              <div className="moryon-card pad-12 stack-10">
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <div
                    key={activeEnvPreviewItem?.id ?? "auto-header"}
                    className="effects-caption-swap"
                    style={{ minWidth: 0, flex: "1 1 200px" }}
                  >
                    <div className="title-md">
                      {activeEnvPreviewItem
                        ? `${activeEnvPreviewItem.icon} ${activeEnvPreviewItem.code}. ${
                            fil ? activeEnvPreviewItem.labelFil : activeEnvPreviewItem.labelEn
                          }`
                        : fil
                          ? "✨ Live Automatic Effects Stage"
                          : "✨ Live Automatic Atmospheric Stage"}
                    </div>
                    <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                      {activeEnvPreviewItem
                        ? fil
                          ? activeEnvPreviewItem.previewSummaryFil
                          : activeEnvPreviewItem.previewSummaryEn
                        : fil
                          ? liveCoordinatedEnv.combinationLabelFil
                          : liveCoordinatedEnv.combinationLabelEn}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className={`outline-btn effects-expand-btn${isStageExpanded ? " active" : ""}`}
                      aria-pressed={isStageExpanded}
                      title={isStageExpanded ? "Compact stage height" : "Expand stage view"}
                      onClick={() => setIsStageExpanded((prev) => !prev)}
                    >
                      {isStageExpanded ? "⤡ Compact" : "⤢ Expand"}
                    </button>
                    <button
                      type="button"
                      className="crimson-btn"
                      data-testid="portal_effects_open_map_btn"
                      style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.74rem" }}
                      onClick={() => openEffectOnLiveMap(envPreviewId ?? undefined)}
                    >
                      🗺️ {fil ? "Buksan sa Mapa" : "View on Map ›"}
                    </button>
                  </div>
                </div>

                {/* Live Interactive Island Stage */}
                <div className={`effects-stage-frame${isStageExpanded ? " expanded" : ""}`}>
                  <canvas
                    ref={effectsBackdropRef}
                    style={{ width: "100%", height: "100%", display: "block" }}
                    aria-hidden="true"
                  />
                  <EnvAnimationEngine
                    environment={effectivePortalEnv}
                    enabled={Boolean(envPreviewId) || weatherLayers.animatedEffects}
                    showWindFlow={
                      envPreviewId === "wind" ||
                      envPreviewId === "thunderstorm" ||
                      weatherLayers.windDirection ||
                      weatherLayers.windSpeed
                    }
                    visible={portalTab === "effects"}
                    effectiveIsNight={effectivePortalEnv.effectiveIsNight}
                    morningAtmosphere={effectivePortalEnv.morning}
                    reducedMotionOverride={false}
                    municipalityBoundaries={municipalityBoundaries}
                    lightNodes={ambientLightNodes}
                    nightLightsEnabled={
                      envPreviewId === "night_lights" ? true : nightPrefs.lightingEnabled
                    }
                    fallbackCamera={effectsFallbackCam}
                    intensityScale={envIntensityScale}
                  />
                  <div className="effects-stage-hud">
                    <span className="effects-stage-chip">
                      {activeEnvPreviewItem
                        ? `Preview ${String(
                            Math.max(
                              1,
                              ENV_ANIMATION_CATALOG.findIndex((c) => c.id === activeEnvPreviewItem.id) +
                                1
                            )
                          ).padStart(2, "0")}/12 · ${
                            fil ? activeEnvPreviewItem.labelFil : activeEnvPreviewItem.labelEn
                          }`
                        : `Live Auto · ${activeAutoEffectsCount}/12 active`}
                    </span>
                    <span className="effects-stage-chip">
                      {envIntensity === "gentle"
                        ? fil
                          ? "Banayad"
                          : "Soft Comfort"
                        : envIntensity === "vivid"
                          ? fil
                            ? "Malinaw"
                            : "Vivid"
                          : fil
                            ? "Sakto"
                            : "Balanced"}
                    </span>
                  </div>
                  {envPreviewTour && activeEnvPreviewItem && (
                    <div className="effects-tour-track" aria-hidden="true">
                      <div
                        key={`${activeEnvPreviewItem.id}-${envTourSpeed}`}
                        className={`effects-tour-fill tour-${envTourSpeed}`}
                      />
                    </div>
                  )}
                </div>

                {/* 12-Step Interactive Scrubber Rail (A–L) */}
                <div
                  className="effects-scrubber-rail"
                  role="group"
                  aria-label={fil ? "Mabilisang pili sa 12 effects" : "Quick jump across 12 effects"}
                >
                  {ENV_ANIMATION_CATALOG.map((item) => {
                    const isPreviewing = envPreviewId === item.id;
                    const desc = liveCoordinatedEnv.effects.find((e) => e.id === item.id);
                    const isAutoActive = !isPreviewing && Boolean(desc?.active);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isPreviewing}
                        aria-label={`${item.code}. ${fil ? item.labelFil : item.labelEn}`}
                        title={`${item.code}. ${fil ? item.labelFil : item.labelEn}`}
                        className={`effects-scrubber-btn${
                          isPreviewing ? " is-previewing" : isAutoActive ? " is-auto-on" : ""
                        }`}
                        onClick={() => {
                          setEnvPreviewTour(false);
                          setEnvPreviewId(item.id);
                        }}
                      >
                        <span className="effects-scrubber-icon" aria-hidden="true">
                          {item.icon}
                        </span>
                        <span className="effects-scrubber-code">{item.code}</span>
                        {isAutoActive && <span className="effects-scrubber-dot" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>

                {/* Transport & Comfort / Tour Pace Controls */}
                <div className="effects-controls-stack">
                  <div className="effects-transport-row">
                    <button
                      type="button"
                      className="outline-btn effects-transport-btn"
                      onClick={() => stepEffectsPreview(-1)}
                    >
                      ‹ {fil ? "Bago" : "Prev"}
                    </button>
                    <button
                      type="button"
                      className={`${envPreviewTour ? "crimson-btn" : "outline-btn"} effects-transport-btn effects-tour-primary`}
                      data-testid="portal_effects_tour_btn"
                      onClick={() => {
                        if (!weatherLayers.animatedEffects) {
                          setWeatherLayer("animatedEffects", true);
                        }
                        if (!envPreviewId) {
                          setEnvPreviewId(ENV_ANIMATION_CATALOG[0].id);
                          setEnvPreviewTour(true);
                        } else {
                          setEnvPreviewTour(!envPreviewTour);
                        }
                      }}
                    >
                      {envPreviewTour ? "⏸ Pause Tour" : "▶ Auto Tour 12"}
                    </button>
                    <button
                      type="button"
                      className="outline-btn effects-transport-btn"
                      onClick={() => stepEffectsPreview(1)}
                    >
                      {fil ? "Sunod" : "Next"} ›
                    </button>
                    {envPreviewId && (
                      <button
                        type="button"
                        className="outline-btn danger effects-transport-btn"
                        data-testid="portal_effects_exit_preview_btn"
                        onClick={stopEnvPreview}
                      >
                        ✕ {fil ? "Balik Auto" : "Live Auto"}
                      </button>
                    )}
                  </div>

                  <div className="effects-tuning-bar">
                    {/* Eye-Comfort Intensity Selector */}
                    <div className="effects-tuning-item">
                      <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        {fil ? "Lakas:" : "Intensity:"}
                      </span>
                      <div
                        className="effects-comfort-group"
                        role="group"
                        aria-label="Animation visual comfort level"
                      >
                        {(
                          [
                            ["gentle", fil ? "Banayad" : "Soft"],
                            ["balanced", fil ? "Sakto" : "Balanced"],
                            ["vivid", fil ? "Linaw" : "Vivid"]
                          ] as readonly [EnvAnimationIntensity, string][]
                        ).map(([lvl, label]) => (
                          <button
                            key={lvl}
                            type="button"
                            className={`effects-comfort-btn${envIntensity === lvl ? " active" : ""}`}
                            onClick={() => setEnvIntensity(lvl)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Auto Tour Pace Selector */}
                    <div className="effects-tuning-item">
                      <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        {fil ? "Bilis ng Tour:" : "Tour Pace:"}
                      </span>
                      <div
                        className="effects-comfort-group"
                        role="group"
                        aria-label="Auto tour pacing speed"
                      >
                        {(
                          [
                            ["brisk", fil ? "Mabilis" : "3s"],
                            ["normal", fil ? "Sakto" : "5s"],
                            ["relaxed", fil ? "Mabagal" : "7s"]
                          ] as readonly [EnvTourSpeed, string][]
                        ).map(([spd, label]) => (
                          <button
                            key={spd}
                            type="button"
                            className={`effects-comfort-btn${envTourSpeed === spd ? " active" : ""}`}
                            onClick={() => setEnvTourSpeed(spd)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quiet 2-Cell Atmospheric Inspector */}
                <div
                  key={activeEnvPreviewItem?.id ?? "auto-inspector"}
                  className="effects-inspector-row effects-caption-swap"
                >
                  <div className="stack-4">
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {activeEnvPreviewItem
                        ? fil
                          ? "HALIMBAWANG EKSENA"
                          : "PREVIEW SCENE"
                        : fil
                          ? "KASALUKUYANG ATMOSPERA"
                          : "LIVE ATMOSPHERE"}
                    </div>
                    <div className="body-sm" style={{ fontSize: "0.75rem", lineHeight: 1.38 }}>
                      {activeEnvPreviewItem
                        ? fil
                          ? activeEnvPreviewItem.previewSummaryFil
                          : activeEnvPreviewItem.previewSummaryEn
                        : fil
                          ? liveCoordinatedEnv.combinationLabelFil
                          : liveCoordinatedEnv.combinationLabelEn}
                    </div>
                  </div>
                  <div className="stack-4">
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {fil ? "KAILAN KUSANG LUMALABAS" : "AUTO-TRIGGER RULE"}
                    </div>
                    <div className="body-sm" style={{ fontSize: "0.75rem", lineHeight: 1.38 }}>
                      {activeEnvPreviewItem
                        ? fil
                          ? activeEnvPreviewItem.autoRuleFil
                          : activeEnvPreviewItem.autoRuleEn
                        : fil
                          ? "Awtomatikong inaayos batay sa oras ng araw at live na datos ng Open-Meteo at Marine."
                          : "Automatically orchestrated by local solar phase and verified Open-Meteo & Marine readings."}
                    </div>
                  </div>
                </div>

                {/* Master Atmospheric Switches + Desktop Keyboard Hint */}
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`sv-mini-btn${weatherLayers.animatedEffects ? " active" : ""}`}
                      onClick={() =>
                        setWeatherLayer("animatedEffects", !weatherLayers.animatedEffects)
                      }
                    >
                      ✨ Master Effects {weatherLayers.animatedEffects ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      className={`sv-mini-btn${weatherLayers.windSpeed ? " active" : ""}`}
                      onClick={() => setWeatherLayer("windSpeed", !weatherLayers.windSpeed)}
                    >
                      💨 Wind Flow {weatherLayers.windSpeed ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      className={`sv-mini-btn${nightPrefs.lightingEnabled ? " active" : ""}`}
                      onClick={() =>
                        updateNightPrefs({ lightingEnabled: !nightPrefs.lightingEnabled })
                      }
                    >
                      💡 Night Lights {nightPrefs.lightingEnabled ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      className={`sv-mini-btn${nightPrefs.sunriseAnimationEnabled ? " active" : ""}`}
                      onClick={() =>
                        updateNightPrefs({
                          sunriseAnimationEnabled: !nightPrefs.sunriseAnimationEnabled
                        })
                      }
                    >
                      🌅 Sunrise Glow {nightPrefs.sunriseAnimationEnabled ? "ON" : "OFF"}
                    </button>
                  </div>
                  <span className="effects-kbd-hint">← / → step · Space tour · Esc live</span>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: SEGMENTED FILTER + ORGANIZED 12 EFFECTS SELECTOR */}
            <div className="stack-10">
              <div className="effects-segmented" role="tablist" aria-label="Filter effects by group">
                {(
                  [
                    ["all", fil ? "Lahat (12)" : "All (12)"],
                    ["sky", fil ? "Langit (4)" : "Sky & Sun (4)"],
                    ["weather", fil ? "Panahon (4)" : "Weather (4)"],
                    ["coastal", fil ? "Baybayin (4)" : "Coast & Accents (4)"]
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={effectsCategoryFilter === key}
                    className={`effects-seg-btn${effectsCategoryFilter === key ? " active" : ""}`}
                    onClick={() => setEffectsCategoryFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {EFFECT_GROUPS.filter(
                (group) => effectsCategoryFilter === "all" || group.key === effectsCategoryFilter
              ).map((group) => (
                <div key={group.key} className="stack-8">
                  <div className="label-xs" style={{ paddingLeft: 2, color: "var(--ink-soft)" }}>
                    {fil ? group.titleFil.toUpperCase() : group.titleEn.toUpperCase()}
                  </div>
                  <div className="portal-effects-grid">
                    {group.ids.map((effId) => {
                      const item: EnvironmentalAnimationCatalogItem =
                        getEnvAnimationCatalogItem(effId);
                      const desc = liveCoordinatedEnv.effects.find((e) => e.id === effId);
                      const isPreviewing = envPreviewId === effId;
                      const isAutoActive = !isPreviewing && Boolean(desc?.active);
                      const isDisabled = !isPreviewing && desc?.status === "disabled";

                      return (
                        <div
                          key={item.id}
                          data-testid={`portal_effect_card_${item.id}`}
                          className={`effect-studio-card${
                            isPreviewing ? " is-previewing" : isAutoActive ? " is-auto-on" : ""
                          }`}
                        >
                          <div className="row-between" style={{ gap: 8, alignItems: "flex-start" }}>
                            <div className="row" style={{ gap: 8, minWidth: 0 }}>
                              <span style={{ fontSize: "1.15rem", lineHeight: 1 }} aria-hidden="true">
                                {item.icon}
                              </span>
                              <div style={{ minWidth: 0 }}>
                                <div className="title-sm" style={{ fontSize: "0.84rem" }}>
                                  {item.code}. {fil ? item.labelFil : item.labelEn}
                                </div>
                                <div
                                  className="label-xs"
                                  style={{ color: "var(--ink-soft)", marginTop: 1 }}
                                >
                                  {desc ? formatDataBasisBadge(desc.dataBasis, fil) : "Auto"}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`effect-state-label ${
                                isPreviewing ? "preview" : isAutoActive ? "auto" : "standby"
                              }`}
                            >
                              {isPreviewing
                                ? "● Previewing"
                                : isAutoActive
                                  ? "● Auto Active"
                                  : isDisabled
                                    ? "Layer Off"
                                    : "Standby"}
                            </span>
                          </div>

                          <div
                            className="body-sm"
                            style={{ fontSize: "0.74rem", lineHeight: 1.38, color: "var(--ink-soft)" }}
                          >
                            {fil ? item.autoRuleFil : item.autoRuleEn}
                          </div>

                          {desc && (
                            <div
                              className="label-xs"
                              style={{
                                color: isAutoActive ? "var(--ink)" : "var(--ink-soft)",
                                fontSize: "0.7rem"
                              }}
                            >
                              {fil ? desc.detailFil : desc.detailEn}
                            </div>
                          )}

                          <div className="row" style={{ gap: 6, marginTop: "auto", paddingTop: 2 }}>
                            <button
                              type="button"
                              className={isPreviewing ? "crimson-btn" : "outline-btn"}
                              data-testid={`portal_effect_preview_${item.id}`}
                              style={{ minHeight: 34, padding: "0 10px", fontSize: "0.73rem", flex: 1 }}
                              onClick={() => {
                                setEnvPreviewTour(false);
                                setEnvPreviewId(isPreviewing ? null : item.id);
                              }}
                            >
                              {isPreviewing
                                ? fil
                                  ? "✓ Itigil ang Preview"
                                  : "✓ Stop Preview"
                                : fil
                                  ? "👁️ I-preview Dito"
                                  : "👁️ Preview Here"}
                            </button>
                            <button
                              type="button"
                              className="outline-btn"
                              style={{
                                width: "auto",
                                minHeight: 34,
                                padding: "0 10px",
                                fontSize: "0.73rem"
                              }}
                              onClick={() => openEffectOnLiveMap(item.id)}
                            >
                              Map ›
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 3: COMBINED MAP COMPOSER & SOURCE INTEGRITY
           ================================================================ */}
        {portalTab === "studio" && (
          <div className="stack-12" data-testid="portal_studio_section">
            <div className="moryon-card pad-14 stack-10">
              <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                <div>
                  <div className="title-md">
                    🧭 {fil ? "Pinagsamang Layer Composer" : "Combined Map Layer Composer"}
                  </div>
                  <div className="body-sm">
                    {fil
                      ? "I-configure ang basemap, HeatVision, SolarVision, at Effects bago buksan ang mapa."
                      : "Combine HeatVision, Environmental Effects, Radar & Basemap style cleanly without breaking routes or GPS."}
                  </div>
                </div>
                <button
                  type="button"
                  className="crimson-btn"
                  style={{ width: "auto", minHeight: 34, padding: "0 14px", fontSize: "0.78rem" }}
                  onClick={() => navigateTab("map")}
                >
                  🗺️ {fil ? "Buksan ang Buong Mapa" : "Apply & Open Full Map ›"}
                </button>
              </div>

              <div className="label-xs">BASEMAP STYLE</div>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    ["osm", "🗺️ Street Map"],
                    ["satellite", "🛰️ Satellite"],
                    ["night", "🌙 Night Basemap"],
                    ["parchment", "📜 Classic Paper"]
                  ] as readonly [MapStyleId, string][]
                ).map(([styleId, label]) => (
                  <button
                    key={styleId}
                    type="button"
                    className={`pref-pill${prefs.mapStyle === styleId ? " active" : ""}`}
                    onClick={() => updatePrefs({ mapStyle: styleId })}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="label-xs" style={{ marginTop: 4 }}>
                ATMOSPHERIC & THERMAL OVERLAYS
              </div>
              <div className="portal-muni-grid">
                <button
                  type="button"
                  className={`portal-muni-tile${heatVisionPrefs.enabled ? " active" : ""}`}
                  onClick={() => setHeatVisionEnabled(!heatVisionPrefs.enabled)}
                >
                  <div className="row-between" style={{ width: "100%" }}>
                    <strong>🌡️ HeatVision</strong>
                    <span className="label-xs">{heatVisionPrefs.enabled ? "ON" : "OFF"}</span>
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {activeHeatVisionSample.isAvailable && activeHeatVisionSample.activeMetricC !== null
                      ? `${activeHeatVisionSample.activeMetricC.toFixed(1)}°C (Live)`
                      : "5-Level Thermal Map"}
                  </div>
                </button>

                <button
                  type="button"
                  className={`portal-muni-tile${weatherLayers.animatedEffects ? " active" : ""}`}
                  onClick={() => setWeatherLayer("animatedEffects", !weatherLayers.animatedEffects)}
                >
                  <div className="row-between" style={{ width: "100%" }}>
                    <strong>✨ 12 Effects</strong>
                    <span className="label-xs">
                      {weatherLayers.animatedEffects ? "ON" : "OFF"}
                    </span>
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {activeEnvPreviewItem
                      ? `Preview: ${activeEnvPreviewItem.labelEn}`
                      : `${activeAutoEffectsCount}/12 auto active`}
                  </div>
                </button>

                <button
                  type="button"
                  className={`portal-muni-tile${solarPrefs.enabled ? " active" : ""}`}
                  onClick={() => setSolarVisionEnabled(!solarPrefs.enabled)}
                >
                  <div className="row-between" style={{ width: "100%" }}>
                    <strong>☀️ SolarVision</strong>
                    <span className="label-xs">{solarPrefs.enabled ? "ON" : "OFF"}</span>
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {activeSolarSample.ghiWm2 !== null
                      ? `${Math.round(activeSolarSample.ghiWm2)} W/m²`
                      : "Irradiance Overlay"}
                  </div>
                </button>

                <button
                  type="button"
                  className={`portal-muni-tile${weatherLayers.rainfallRadar ? " active" : ""}`}
                  onClick={() => setWeatherLayer("rainfallRadar", !weatherLayers.rainfallRadar)}
                >
                  <div className="row-between" style={{ width: "100%" }}>
                    <strong>📡 Radar Tiles</strong>
                    <span className="label-xs">{weatherLayers.rainfallRadar ? "ON" : "OFF"}</span>
                  </div>
                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    RainViewer ({radar.pastFrames.length} frames)
                  </div>
                </button>
              </div>
            </div>

            <div className="moryon-card pad-14 stack-6">
              <div className="title-sm">
                🔒 {fil ? "Integridad ng Datos at Transparensya" : "Data Integrity & Sync Status"}
              </div>
              <div className="body-sm">
                {fil
                  ? "Walang hinuhulaan o pekeng temperatura sa Live Mode. Lahat ng preview ay nakahiwalay at may malinaw na PREVIEW badge."
                  : "Zero fabricated telemetry in Live Mode. All previews stay isolated in memory with explicit PREVIEW labels and never overwrite Open-Meteo or Marine caches."}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Last Open-Meteo 6-town sync:{" "}
                {lastMunicipalSyncMs
                  ? `${formatManilaTime(lastMunicipalSyncMs, false)} (${formatRelativeAge(lastMunicipalSyncMs)})`
                  : isLoadingMunicipalities
                    ? "Fetching…"
                    : "Pending sync"}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
