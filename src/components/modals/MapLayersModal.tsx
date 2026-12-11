import React, { useMemo, useState } from "react";
import {
  MAP_BASE_STYLES,
  MAP_LAYER_DEFS,
  MUNI_CENTERS,
  getMapBaseStyleDef,
  getPlaceCategoryDef
} from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { useNightVision } from "../../context/NightVisionContext";
import { useWeather, type EnvAnimationIntensity } from "../../context/WeatherContext";
import { findBaselineBarangayCoord } from "../../data/marinduqueSettlements";
import {
  ENV_ANIMATION_CATALOG,
  evaluateCoordinatedEnvironment
} from "../../services/environmentalAnimationEngine";
import { describeSolarPhase } from "../../services/nightVisionEngine";
import { getOfflineAvailabilityInfo } from "../../services/offlineService";
import {
  describeMorningStage,
  describeMorningWeatherProfile
} from "../../services/sunriseAtmosphereEngine";
import { getActivePlottableFareRecords } from "../../services/tricycleFareMatrixService";
import { describeSolarCondition } from "../../services/solarVisionValidation";
import { formatManilaTime, formatRelativeAge } from "../../services/weatherValidation";
import type { MarinduquePlace } from "../../types/moryon";
import { SOLAR_INTENSITY_LEGEND } from "../../types/solarVision";
import type {
  NightVisionMode,
  SunriseAnimationIntensity,
  SunriseTimingPreset
} from "../../types/nightVision";
import type { WeatherLayerState } from "../../types/weather";
import { deriveLiveSessionState, formatCoordPair, normalizeSearchToken } from "../../utils/geoMath";
import { MAP_ACCENTS } from "../../utils/mapTheme";
import { ModalHeader, ModalSheet } from "../ModalSheet";

export const MapLayersModal: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    satelliteLabelsEnabled,
    setSatelliteLabelsEnabled,
    mapLayers,
    setMapLayerEnabled,
    clearOptionalMapLayers,
    restoreDefaultMapSettings,
    offlineRegionState,
    offlineDirectoryMeta,
    municipalityBoundaries,
    isLoadingMunicipalityBoundaries,
    municipalities,
    stops,
    mergedRoutes,
    allBarangays,
    mergedPlaces,
    verifiedHubs,
    savedPlaces,
    liveMonitorSessions,
    activePlan,
    liveMeter,
    buildings,
    envFeatures,
    envLoading,
    isLoadingPlaces,
    placesError,
    loadOsmPlaces,
    camera,
    setCamera,
    setFollowUserLocation,
    settlements,
    setSelectedStop,
    setSelectedPlace,
    setSelectedBuilding,
    setSelectedFareRecordId,
    setHighlightedRouteId,
    tricycleFareRecords,
    activeTricycleFareZones,
    setActiveModal,
    closeModal,
    openSubScreen,
    showToast
  } = useMoryon();
  const {
    weatherLayers,
    setWeatherLayer,
    clearOptionalWeatherLayers,
    activeWeatherLayerCount,
    radar,
    activeRadarFrame,
    toggleRadarPlayback,
    refreshRadarNow,
    pagasa,
    municipalityWeather,
    marineWeather,
    selectedTarget,
    envPreviewId,
    setEnvPreviewId,
    envPreviewTour,
    setEnvPreviewTour,
    stopEnvPreview,
    envIntensity,
    setEnvIntensity,
    solarPrefs,
    solarLoading,
    solarError,
    solarLastSyncMs,
    activeSolarSample,
    setSolarVisionEnabled,
    setSolarVisionOpacity,
    setSolarVisionAutoHideAtNight,
    refreshSolarVision,
    heatVisionPrefs,
    heatVisionThresholds,
    activeHeatVisionSample,
    heatVisionLoading,
    heatVisionError,
    heatVisionLastSyncMs,
    setHeatVisionEnabled,
    setHeatVisionOpacity,
    setHeatVisionMeasurementMode,
    refreshHeatVision
  } = useWeather();
  const {
    nightPrefs,
    setNightMode,
    updateNightPrefs,
    solarState,
    morningState,
    isNightActive,
    displayNightFactor,
    lightingRecords,
    osmLampsCache,
    osmSyncLoading,
    syncOsmStreetLamps
  } = useNightVision();

  const fil = prefs.language === "fil";
  const verifiedAdminLightsCount = useMemo(
    () => lightingRecords.filter((r) => r.verificationStatus === "verified").length,
    [lightingRecords]
  );
  const osmLampCount = osmLampsCache?.lampNodes.length ?? 0;
  const loadedMuniCount = Object.keys(municipalityWeather).length;
  const marinduqueAlertCount = pagasa.alerts.filter((a) => a.affectsMarinduque).length;
  const [showAllEnvRules, setShowAllEnvRules] = useState(true);

  const liveEnvSummary = useMemo(
    () =>
      evaluateCoordinatedEnvironment({
        nowMs: Date.now(),
        solarState,
        morningState,
        nightPrefs,
        displayNightFactor,
        weatherLayers,
        municipalityWeather,
        marineWeather,
        activeMunicipality: selectedTarget.municipality ?? "Boac",
        verifiedLightCount: verifiedAdminLightsCount + osmLampCount,
        mapStyle: prefs.mapStyle
      }),
    [
      solarState,
      morningState,
      nightPrefs,
      displayNightFactor,
      weatherLayers,
      municipalityWeather,
      marineWeather,
      selectedTarget.municipality,
      verifiedAdminLightsCount,
      osmLampCount,
      prefs.mapStyle
    ]
  );

  const weatherLayerDefs: {
    key: keyof WeatherLayerState;
    icon: string;
    titleEn: string;
    titleFil: string;
    subEn: string;
    subFil: string;
    badge: string;
  }[] = [
    {
      key: "animatedEffects",
      icon: "✨",
      titleEn: "Animated Weather Effects",
      titleFil: "Animated na Panahon",
      subEn: "Live real-data sun, cloud, fog, wind & rain overlay (throttled for mobile battery)",
      subFil: "Araw, ulap, hamog, hangin at ulan batay sa totoong datos",
      badge: "GPU-light"
    },
    {
      key: "rainfallRadar",
      icon: "📡",
      titleEn: "Rainfall Radar (RainViewer)",
      titleFil: "Rainfall Radar (RainViewer)",
      subEn: "Observed past 2h precipitation radar tiles (free tier max zoom z7, Scheme 2)",
      subFil: "Aktwal na radar ng ulan sa nakalipas na 2 oras (max zoom z7)",
      badge:
        radar.status === "loading"
          ? "Loading…"
          : radar.pastFrames.length
            ? `${radar.pastFrames.length} frames`
            : "Live obs"
    },
    {
      key: "satelliteCloud",
      icon: "🛰️",
      titleEn: "Satellite IR Clouds (Himawari-9)",
      titleFil: "Satellite Ulap (Himawari-9 IR)",
      subEn: "NASA GIBS / JMA geostationary Band 13 Clean Infrared imagery (max zoom z6)",
      subFil: "Larawan ng ulap mula sa satellite (Himawari-9 IR, max zoom z6)",
      badge: "Satellite"
    },
    {
      key: "precipitationIntensity",
      icon: "🌧️",
      titleEn: "Precipitation Intensity",
      titleFil: "Lakas ng Ulan",
      subEn: "6-municipality rain rate (mm/h) & probability halos",
      subFil: "Antas ng ulan (mm/h) at tsansa sa 6 na bayan",
      badge: `${loadedMuniCount}/6 towns`
    },
    {
      key: "cloudCoverage",
      icon: "☁️",
      titleEn: "Cloud Coverage",
      titleFil: "Dami ng Ulap",
      subEn: "Soft translucent cloud cover shading (%) per municipality",
      subFil: "Lawak ng ulap (%) sa bawat bayan",
      badge: `${loadedMuniCount}/6 towns`
    },
    {
      key: "temperature",
      icon: "🌡️",
      titleEn: "Temperature Layer",
      titleFil: "Temperatura",
      subEn: "Color-coded current temperature pills (°C) at each town center",
      subFil: "Kasalukuyang temperatura (°C) sa bawat bayan",
      badge: `${loadedMuniCount}/6 towns`
    },
    {
      key: "windDirection",
      icon: "🧭",
      titleEn: "Wind Direction Arrows",
      titleFil: "Direksyon ng Hangin",
      subEn: "Compass-aligned wind vectors & flow streamlines",
      subFil: "Direksyon ng ihip ng hangin sa mapa",
      badge: "Blow-to"
    },
    {
      key: "windSpeed",
      icon: "💨",
      titleEn: "Wind Speed Layer",
      titleFil: "Bilis ng Hangin",
      subEn: "Live wind speed readouts (km/h) for all 6 municipalities",
      subFil: "Bilis ng hangin (km/h) sa 6 na bayan",
      badge: "km/h"
    },
    {
      key: "weatherAlerts",
      icon: "⚠️",
      titleEn: "Weather Alerts & PAGASA",
      titleFil: "Mga Babala ng Panahon",
      subEn: "Highlights active DOST-PAGASA warnings & severe WMO cells only",
      subFil: "Aktibong babala mula sa DOST-PAGASA at malakas na ulan",
      badge: marinduqueAlertCount > 0 ? `${marinduqueAlertCount} active` : "Official"
    }
  ];
  const curStyle = getMapBaseStyleDef(prefs.mapStyle);
  const offlineInfo = getOfflineAvailabilityInfo(offlineRegionState, offlineDirectoryMeta, fil);
  const [brgySearch, setBrgySearch] = useState("");
  const [showLegend, setShowLegend] = useState(true);

  const brgyMatches = useMemo(() => {
    const q = brgySearch.trim().toLowerCase();
    if (!q) return [];
    const matches: { barangay: string; municipality: string }[] = [];
    for (const m of municipalities) {
      for (const b of m.barangays || []) {
        const bName = typeof b === "string" ? b : b?.name || "";
        if (bName && (bName.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))) {
          matches.push({ barangay: bName, municipality: m.name });
        }
      }
    }
    return matches.slice(0, 6);
  }, [brgySearch, municipalities]);

  const beaconCount = liveMonitorSessions.filter(
    (s) => s.isOwnSession && deriveLiveSessionState(s) !== "ended"
  ).length;

  const plottableFarePins = useMemo(
    () => getActivePlottableFareRecords(tricycleFareRecords, activeTricycleFareZones),
    [tricycleFareRecords, activeTricycleFareZones]
  );

  const layerBadge = (id: string) => {
    if (id === "municipality_boundaries") {
      return municipalityBoundaries.length ? `${municipalityBoundaries.length} polygons` : "6 towns";
    }
    if (id === "jeepney_routes") return `${mergedRoutes.length} routes`;
    if (id === "tricycle_fare_pins") return `${plottableFarePins.length} pins`;
    if (id === "barangay_info") return `${allBarangays.length || 218} PSGC`;
    if (id === "all_stops") return `${stops.length} stops`;
    if (id === "ports_terminals") return `${verifiedHubs.length} hubs`;
    if (id === "active_journey") return activePlan || liveMeter.points.length >= 2 ? "Active" : "Standby";
    if (id === "saved_places") return `${savedPlaces.length} saved`;
    if (id === "live_shared_locations") return beaconCount ? `${beaconCount} private` : "Private";
    if (id === "residential_buildings") return "Privacy-safe";
    if (id === "commercial_buildings") {
      return `${buildings.filter((b) => b.category !== "house").length} loaded`;
    }
    const def = MAP_LAYER_DEFS.find((d) => d.id === id);
    if (def?.categoryKey) return `${mergedPlaces.filter((p) => p.category === def.categoryKey).length} mapped`;
    if (def?.envType) {
      if (envLoading[def.envType]) return "Loading…";
      const cnt = (envFeatures[def.envType] || []).length;
      return cnt ? `${cnt} mapped` : "OSM on demand";
    }
    return "";
  };

  const renderLayerGroup = (group: "commuter" | "places" | "geography") =>
    MAP_LAYER_DEFS.filter((d) => d.group === group).map((def) => {
      const on = !!mapLayers[def.id];
      return (
        <label key={def.id} className={`layer-toggle-row ${on ? "on" : ""}`}>
          <span className="layer-toggle-icon">{def.icon}</span>
          <div className="grow">
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="title-sm">{fil ? def.titleFil : def.titleEn}</span>
              <span className="layer-count-pill">{layerBadge(def.id)}</span>
            </div>
            <div className="body-sm">{fil ? def.subFil : def.subEn}</div>
          </div>
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => setMapLayerEnabled(def.id, e.target.checked)}
          />
        </label>
      );
    });

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title={fil ? "Uri ng Mapa at Mga Layer" : "Map Type & Layers"}
        subtitle={curStyle.attribution}
        onClose={closeModal}
      />

      <div className="layer-modal-scroll stack-12">
        <div className="stack-8">
          <div className="label-xs">{fil ? "URI NG MAPA (BASE STYLE)" : "MAP STYLE"}</div>
          <div className="layer-grid">
            {MAP_BASE_STYLES.map((st) => {
              const active = prefs.mapStyle === st.id;
              return (
                <button
                  key={st.id}
                  className={`layer-card${active ? " active" : ""}`}
                  type="button"
                  onClick={() => updatePrefs({ mapStyle: st.id })}
                >
                  <div className="layer-swatch" style={{ background: st.swatch }}>
                    <span>{st.icon}</span>
                    {active ? <span className="layer-active-pill">✓ Active</span> : null}
                  </div>
                  <div className="title-sm">{fil ? st.titleFil : st.titleEn}</div>
                  <div className="body-sm">{fil ? st.subFil : st.subEn}</div>
                </button>
              );
            })}
          </div>

          {curStyle.id === "satellite" && (
            <div className="moryon-card pad-12 row-between" style={{ background: "var(--surface-2)" }}>
              <div>
                <div className="title-sm">
                  {fil ? "Mga Pangalan ng Kalsada at Lugar" : "Road & Place Reference Labels"}
                </div>
                <div className="body-sm">
                  {fil
                    ? "Ipatong ang pangalan ng bayan at kalsada sa satellite"
                    : "Overlay Esri place & road names above aerial imagery"}
                </div>
              </div>
              <input
                type="checkbox"
                checked={satelliteLabelsEnabled}
                onChange={(e) => setSatelliteLabelsEnabled(e.target.checked)}
                style={{ width: 20, height: 20, accentColor: "var(--primary)" }}
              />
            </div>
          )}

          {curStyle.id === "parchment" && (
            <div
              className="moryon-card pad-12 stack-8"
              style={{ background: offlineInfo.hasOfflineTiles ? "var(--leaf-soft)" : "var(--surface-2)" }}
            >
              <div className="row-between">
                <div className="title-sm" style={{ color: offlineInfo.hasOfflineTiles ? "var(--leaf)" : "var(--ink)" }}>
                  {offlineInfo.headline}
                </div>
                <span className={`status-pill ${offlineInfo.hasOfflineTiles ? "verified" : "draft"}`}>
                  {offlineInfo.hasOfflineTiles ? "OFFLINE READY" : "VECTOR ONLY"}
                </span>
              </div>
              <div className="body-sm">{offlineInfo.detail}</div>
              <button
                type="button"
                className="outline-btn"
                style={{ minHeight: 36 }}
                onClick={() => {
                  closeModal();
                  openSubScreen("offline_maps");
                }}
              >
                {fil ? "Buksan ang Offline Maps" : "Manage Offline Map Regions"}
              </button>
            </div>
          )}

          {curStyle.id === "night" && (
            <div className="moryon-card pad-12" style={{ background: "var(--surface-2)" }}>
              <div className="title-sm">
                {fil ? "Low-Glare Night Tiles" : "Dedicated Low-Glare Night Basemap"}
              </div>
              <div className="body-sm">
                {fil
                  ? "Gumagamit ng madilim na tile para sa biyaheng gabi kahit light mode ang app."
                  : "Uses dedicated dark CARTO tiles with high-contrast route casings, independent of your app UI theme."}
              </div>
            </div>
          )}

          {curStyle.id === "osm" && (
            <div className="moryon-card pad-12" style={{ background: "var(--surface-2)" }}>
              <div className="title-sm">{fil ? "Enhanced Street Navigation" : "Enhanced Street Navigation"}</div>
              <div className="body-sm">
                {fil
                  ? "Malinaw na kalsada, sakayan, at 3D na gusali kapag naka-zoom in (z ≥ 14.8)."
                  : "Clear road hierarchy, clustered stops, and OSM 3D buildings when zoomed in (z ≥ 14.8)."}
              </div>
            </div>
          )}
        </div>

        <div className="h-divider" />

        <div className="stack-8" data-testid="map_layers_night_vision_section">
          <div className="row-between">
            <div className="label-xs">
              {fil ? "NIGHT VISION AT SMART LIGHTING" : "NIGHT VISION & SMART LIGHTING"}
            </div>
            <span className={`status-pill ${isNightActive ? "verified" : "draft"}`}>
              {isNightActive
                ? fil
                  ? "GABI AKTIBO"
                  : "NIGHT ACTIVE"
                : displayNightFactor > 0.02
                  ? fil
                    ? "TAKIPSILIM"
                    : "TRANSITION"
                  : fil
                    ? "ARAW"
                    : "DAY"}
            </span>
          </div>

          <div className="nv-solar-banner">
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="row" style={{ gap: 6 }}>
                <span aria-hidden="true">
                  {solarState.phase === "night"
                    ? "🌙"
                    : solarState.phase === "day"
                      ? "☀️"
                      : "🌇"}
                </span>
                <strong style={{ fontSize: "0.82rem" }}>
                  {describeSolarPhase(solarState.phase, fil)}
                </strong>
              </div>
              <span className="layer-count-pill">
                {solarState.source === "open_meteo_daily" ? "Open-Meteo live" : "NOAA offline"}
              </span>
            </div>
            <div className="body-sm" style={{ fontSize: "0.75rem" }}>
              Marinduque (PHT): 🌅 {solarState.sunriseLabelPht} · 🌇 {solarState.sunsetLabelPht} ·{" "}
              {fil ? "Oras:" : "Now:"} {solarState.manilaTimeLabel}
            </div>
            <div className="pref-pill-group">
              {(
                [
                  ["auto", fil ? "Auto (Araw/Gabi)" : "Auto (Solar)"],
                  ["night", fil ? "Gabi" : "Force Night"],
                  ["day", fil ? "Araw" : "Force Day"]
                ] as readonly [NightVisionMode, string][]
              ).map(([modeVal, label]) => (
                <button
                  key={modeVal}
                  type="button"
                  data-testid={`night_mode_pill_${modeVal}`}
                  className={`pref-pill${nightPrefs.mode === modeVal ? " active" : ""}`}
                  onClick={() => setNightMode(modeVal)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label
            className={`layer-toggle-row ${nightPrefs.lightingEnabled ? "on" : ""}`}
            data-testid="night_toggle_lighting_master"
          >
            <span className="layer-toggle-icon">💡</span>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">
                  {fil ? "Smart Night Lighting Layer" : "Smart Night Lighting Layer"}
                </span>
                <span className="layer-count-pill">
                  {nightPrefs.lightingEnabled ? "ON" : "OFF"}
                </span>
              </div>
              <div className="body-sm">
                {fil
                  ? "Zoom-adaptive na glow ng bayan, barangay, at verified streetlights sa gabi"
                  : "Zoom-adaptive nighttime town, barangay, facility & verified streetlight glow"}
              </div>
            </div>
            <input
              type="checkbox"
              checked={nightPrefs.lightingEnabled}
              onChange={(e) => updateNightPrefs({ lightingEnabled: e.target.checked })}
            />
          </label>

          {nightPrefs.lightingEnabled && (
            <>
              <label className={`layer-toggle-row ${nightPrefs.showStreetlights ? "on" : ""}`}>
                <span className="layer-toggle-icon">🔆</span>
                <div className="grow">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">
                      {fil ? "Verified Streetlights" : "Verified Streetlights"}
                    </span>
                    <span className="layer-count-pill">
                      {verifiedAdminLightsCount + osmLampCount} verified
                    </span>
                  </div>
                  <div className="body-sm">
                    {fil
                      ? "Kumpirmadong tala ng admin at totoong OpenStreetMap street_lamp data"
                      : "Admin-verified records + real OpenStreetMap street_lamp tags (never invented)"}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={nightPrefs.showStreetlights}
                  onChange={(e) => updateNightPrefs({ showStreetlights: e.target.checked })}
                />
              </label>

              <label className={`layer-toggle-row ${nightPrefs.showBarangayLighting ? "on" : ""}`}>
                <span className="layer-toggle-icon">🏘️</span>
                <div className="grow">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">
                      {fil ? "Barangay Ambient Lighting" : "Barangay Ambient Lighting"}
                    </span>
                    <span className="layer-count-pill">Est. · 218 PSGC</span>
                  </div>
                  <div className="body-sm">
                    {fil
                      ? "Tinatayang liwanag sa poblacion, baybayin, at sentro ng 6 na bayan"
                      : "Estimated ambient glow from 6 town centers & PSGC barangays (not lamp pins)"}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={nightPrefs.showBarangayLighting}
                  onChange={(e) => updateNightPrefs({ showBarangayLighting: e.target.checked })}
                />
              </label>

              <label className={`layer-toggle-row ${nightPrefs.showFacilityLighting ? "on" : ""}`}>
                <span className="layer-toggle-icon">🏛️</span>
                <div className="grow">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">
                      {fil ? "Pampublikong Pasilidad at Port" : "Public Facilities & Ports"}
                    </span>
                    <span className="layer-count-pill">Est. · {stops.length} hubs</span>
                  </div>
                  <div className="body-sm">
                    {fil
                      ? "Hospital, munisipyo, palengke, terminal, simbahan at pantalan (z ≥ 12.9)"
                      : "Mapped hospitals, halls, markets, churches, terminals & ports (z ≥ 12.9)"}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={nightPrefs.showFacilityLighting}
                  onChange={(e) => updateNightPrefs({ showFacilityLighting: e.target.checked })}
                />
              </label>

              <label className={`layer-toggle-row ${nightPrefs.showEstimatedAmbient ? "on" : ""}`}>
                <span className="layer-toggle-icon">✨</span>
                <div className="grow">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">
                      {fil ? "Ipakita ang Estimated Ambient" : "Show Estimated Ambient Glow"}
                    </span>
                    <span className="layer-count-pill">
                      {nightPrefs.showEstimatedAmbient ? "Est. + Verified" : "Verified only"}
                    </span>
                  </div>
                  <div className="body-sm">
                    {fil
                      ? "I-off para verified streetlights at admin records lang ang makita"
                      : "Turn off to show strictly verified streetlight & survey points only"}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={nightPrefs.showEstimatedAmbient}
                  onChange={(e) => updateNightPrefs({ showEstimatedAmbient: e.target.checked })}
                />
              </label>
            </>
          )}

          <label className={`layer-toggle-row ${nightPrefs.animationsEnabled ? "on" : ""}`}>
            <span className="layer-toggle-icon">🌌</span>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">
                  {fil ? "Banayad na Night Animations" : "Subtle Nighttime Animations"}
                </span>
                <span className="layer-count-pill">
                  {nightPrefs.animationsEnabled ? nightPrefs.animationIntensity : "Static"}
                </span>
              </div>
              <div className="body-sm">
                {fil
                  ? "Pino at tipid sa baterya (hihinto kapag ginagalaw ang mapa)"
                  : "Smooth sunset fade & gentle glow breathing (pauses during pan/zoom & background)"}
              </div>
            </div>
            <input
              type="checkbox"
              checked={nightPrefs.animationsEnabled}
              onChange={(e) => updateNightPrefs({ animationsEnabled: e.target.checked })}
            />
          </label>

          {/* Automatic Sunrise & Morning Atmosphere subsection */}
          <div className="nv-morning-banner" data-testid="map_layers_morning_section">
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <span className="label-xs">
                🌅 {fil ? "AUTOMATIC SUNRISE AT UMAGA" : "AUTOMATIC SUNRISE & MORNING"}
              </span>
              <span className="layer-count-pill">
                {describeMorningStage(morningState.stage, fil)} ·{" "}
                {describeMorningWeatherProfile(morningState.weatherProfile, fil)}
              </span>
            </div>
            <div className="body-sm" style={{ fontSize: "0.74rem" }}>
              {fil ? morningState.statusSummaryFil : morningState.statusSummaryEn}
            </div>

            <label className={`layer-toggle-row ${nightPrefs.autoSunriseEnabled ? "on" : ""}`}>
              <span className="layer-toggle-icon">🌅</span>
              <div className="grow">
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className="title-sm">
                    {fil ? "Automatic Sunrise" : "Automatic Sunrise"}
                  </span>
                  <span className="layer-count-pill">
                    {morningState.activeMunicipality} · {morningState.activeSunriseLabelPht} PHT
                  </span>
                </div>
                <div className="body-sm">
                  {fil
                    ? "Awtomatikong paglipat mula gabi patungong umaga sa Auto mode"
                    : "Gradual 4-stage dawn-to-daylight transition (active in Auto mode only)"}
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="map_layers_auto_sunrise_toggle"
                checked={nightPrefs.autoSunriseEnabled}
                onChange={(e) => updateNightPrefs({ autoSunriseEnabled: e.target.checked })}
              />
            </label>

            {nightPrefs.autoSunriseEnabled && (
              <>
                <label
                  className={`layer-toggle-row ${nightPrefs.morningAtmosphereEnabled ? "on" : ""}`}
                >
                  <span className="layer-toggle-icon">🌤️</span>
                  <div className="grow">
                    <span className="title-sm">
                      {fil ? "Morning Atmosphere" : "Morning Atmosphere"}
                    </span>
                    <div className="body-sm">
                      {fil
                        ? "Mainit na kulay ng umaga na nakabase sa totoong panahon"
                        : "East-to-west dawn wash adapted to live weather conditions"}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="map_layers_morning_atmosphere_toggle"
                    checked={nightPrefs.morningAtmosphereEnabled}
                    onChange={(e) =>
                      updateNightPrefs({ morningAtmosphereEnabled: e.target.checked })
                    }
                  />
                </label>

                <label
                  className={`layer-toggle-row ${nightPrefs.sunriseAnimationEnabled ? "on" : ""}`}
                >
                  <span className="layer-toggle-icon">✨</span>
                  <div className="grow">
                    <span className="title-sm">
                      {fil ? "Sunrise Animation" : "Sunrise Glow Animation"}
                    </span>
                    <div className="body-sm">
                      {fil
                        ? "Banayad na liwanag mula silangan (kusang off kapag maulap/maulan)"
                        : "Restrained eastern-horizon rising glow (auto-muted when overcast/rainy)"}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="map_layers_sunrise_anim_toggle"
                    checked={nightPrefs.sunriseAnimationEnabled}
                    onChange={(e) =>
                      updateNightPrefs({ sunriseAnimationEnabled: e.target.checked })
                    }
                  />
                </label>

                <label
                  className={`layer-toggle-row ${nightPrefs.softMorningLightEnabled ? "on" : ""}`}
                >
                  <span className="layer-toggle-icon">🔆</span>
                  <div className="grow">
                    <span className="title-sm">
                      {fil ? "Soft Morning Light" : "Soft Morning Light"}
                    </span>
                    <div className="body-sm">
                      {fil
                        ? "Dahan-dahang liwanag nang hindi nakakasilaw sa mga label"
                        : "Low-glare ambient illumination preserving map & road readability"}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="map_layers_soft_morning_light_toggle"
                    checked={nightPrefs.softMorningLightEnabled}
                    onChange={(e) =>
                      updateNightPrefs({ softMorningLightEnabled: e.target.checked })
                    }
                  />
                </label>

                <label className={`layer-toggle-row ${nightPrefs.morningMistEnabled ? "on" : ""}`}>
                  <span className="layer-toggle-icon">🌫️</span>
                  <div className="grow">
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span className="title-sm">
                        {fil ? "Morning Mist (Weather-Gated)" : "Morning Mist (Weather-Gated)"}
                      </span>
                      <span className="layer-count-pill">
                        {morningState.mistSupportedByWeather
                          ? fil
                            ? "Napatunayang may hamog"
                            : "Supported"
                          : fil
                            ? "Maaliwalas ngayon"
                            : "Clear right now"}
                      </span>
                    </div>
                    <div className="body-sm">
                      {fil
                        ? "Lalabas lamang kung may totoong fog o visibility ≤ 5 km"
                        : "Shown strictly when live weather reports fog or visibility ≤ 5 km"}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="map_layers_morning_mist_toggle"
                    checked={nightPrefs.morningMistEnabled}
                    onChange={(e) => updateNightPrefs({ morningMistEnabled: e.target.checked })}
                  />
                </label>

                <div className="stack-6">
                  <div className="label-xs">
                    {fil ? "TINDI NG SUNRISE ANIMATION" : "ANIMATION INTENSITY"}
                  </div>
                  <div className="pref-pill-group">
                    {(
                      [
                        ["low", fil ? "Mahina" : "Low"],
                        ["normal", fil ? "Normal" : "Normal"],
                        ["high", fil ? "Mataas" : "High"]
                      ] as readonly [SunriseAnimationIntensity, string][]
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`map_layers_sunrise_intensity_${val}`}
                        className={`pref-pill${nightPrefs.sunriseIntensity === val ? " active" : ""}`}
                        onClick={() => updateNightPrefs({ sunriseIntensity: val })}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="stack-6">
                  <div className="label-xs">
                    {fil ? "HABA NG TRANSISYON SA UMAGA" : "TRANSITION DURATION"}
                  </div>
                  <div className="pref-pill-group">
                    {(
                      [
                        ["compact", fil ? "Maikli (60m)" : "Compact (60m)"],
                        ["standard", fil ? "Standard (97m)" : "Standard (97m)"],
                        ["extended", fil ? "Mahaba (130m)" : "Extended (130m)"]
                      ] as readonly [SunriseTimingPreset, string][]
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`map_layers_sunrise_timing_${val}`}
                        className={`pref-pill${nightPrefs.sunriseTimingPreset === val ? " active" : ""}`}
                        onClick={() => updateNightPrefs({ sunriseTimingPreset: val })}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="nv-legend-row">
            <span className="nv-legend-item">
              <span className="nv-legend-dot verified" />
              {fil ? "Verified (OSM/Admin)" : "Verified (OSM/Admin)"}
            </span>
            <span className="nv-legend-item">
              <span className="nv-legend-dot estimated" />
              {fil ? "Est. Ambient" : "Est. Ambient"}
            </span>
            <span className="nv-legend-item">
              <span className="nv-legend-dot coastal" />
              {fil ? "Port/Coastal" : "Port/Coastal"}
            </span>
            <span className="nv-legend-item">
              <span className="nv-legend-dot unavailable" />
              {fil ? "Walang data" : "No lamp data"}
            </span>
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="outline-btn"
              data-testid="map_layers_sync_osm_lamps_btn"
              disabled={osmSyncLoading}
              style={{ minHeight: 36, flex: 1, fontSize: "0.78rem" }}
              onClick={() => void syncOsmStreetLamps(true)}
            >
              {osmSyncLoading
                ? fil
                  ? "Kinukuha sa OSM…"
                  : "Syncing OSM lamps…"
                : osmLampCount > 0
                  ? fil
                    ? `↻ I-sync ang OSM Streetlights (${osmLampCount})`
                    : `↻ Refresh OSM Streetlights (${osmLampCount})`
                  : fil
                    ? "🗺️ Kunin ang OSM Streetlights (On-demand)"
                    : "🗺️ Sync OSM Streetlights (On-demand)"}
            </button>
          </div>
          {osmLampsCache?.status === "error" && osmLampsCache.errorMessage && (
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              OSM Overpass: {osmLampsCache.errorMessage}
            </div>
          )}
        </div>

        <div className="h-divider" />

        <div className="stack-8">
          <div className="row-between">
            <div className="label-xs">
              {fil ? "PANAHON AT RADAR OVERLAYS" : "WEATHER & RADAR OVERLAYS"}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <span className="body-sm">
                {activeWeatherLayerCount + (solarPrefs.enabled ? 1 : 0) + (heatVisionPrefs.enabled ? 1 : 0)}/
                {weatherLayerDefs.length + 2} on
              </span>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 28, padding: "0 9px", fontSize: "0.7rem" }}
                onClick={() => {
                  closeModal();
                  openSubScreen("heat_effects_portal");
                }}
              >
                🎛️ {fil ? "Portal" : "Portal ›"}
              </button>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 28, padding: "0 9px", fontSize: "0.7rem" }}
                onClick={() => {
                  closeModal();
                  openSubScreen("weather_dashboard");
                }}
              >
                {fil ? "Dashboard" : "Dashboard ›"}
              </button>
            </div>
          </div>

          {/* MoryonGo HeatVision Layer Control Card */}
          <div
            className="moryon-card pad-12 stack-8"
            data-testid="map_layers_heat_vision_card"
            style={{
              background: heatVisionPrefs.enabled ? "rgba(254, 215, 170, 0.22)" : "var(--surface-2)",
              borderColor: heatVisionPrefs.enabled ? "rgba(244, 81, 30, 0.55)" : "var(--line)"
            }}
          >
            <label
              className={`layer-toggle-row ${heatVisionPrefs.enabled ? "on" : ""}`}
              data-testid="map_layers_heat_vision_toggle"
              style={{ margin: 0, border: "none", padding: 0, background: "transparent" }}
            >
              <span className="layer-toggle-icon">🌡️</span>
              <div className="grow">
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className="title-sm">HeatVision</span>
                  <span
                    className="layer-count-pill"
                    style={{
                      background: activeHeatVisionSample.levelDef
                        ? `${activeHeatVisionSample.levelDef.hexColor}44`
                        : "rgba(244,81,30,0.14)",
                      color: "var(--ink)"
                    }}
                  >
                    {heatVisionLoading && !activeHeatVisionSample.isAvailable
                      ? "Syncing…"
                      : activeHeatVisionSample.isAvailable && activeHeatVisionSample.activeMetricC !== null
                        ? `${activeHeatVisionSample.activeMetricC.toFixed(1)}°C · ${
                            activeHeatVisionSample.levelDef?.labelEn ?? "Active"
                          }`
                        : "Unavailable"}
                  </span>
                </div>
                <div className="body-sm">
                  {fil
                    ? "Mapa ng tindi ng temperatura sa buong Marinduque gamit ang totoong datos ng panahon"
                    : "Real-data-driven geographic temperature intensity heatmap across Marinduque"}
                </div>
              </div>
              <input
                type="checkbox"
                checked={heatVisionPrefs.enabled}
                onChange={(e) => setHeatVisionEnabled(e.target.checked)}
              />
            </label>

            {heatVisionPrefs.enabled && (
              <div className="stack-6" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <label className="row" style={{ gap: 6, flex: 1, minWidth: 150 }}>
                    <span className="label-xs">Opacity ({Math.round(heatVisionPrefs.opacity * 100)}%)</span>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      value={Math.round(heatVisionPrefs.opacity * 100)}
                      style={{ flex: 1, accentColor: "#F4511E" }}
                      onChange={(e) => setHeatVisionOpacity(Number(e.target.value) / 100)}
                    />
                  </label>
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className={`sv-mini-btn${heatVisionPrefs.measurementMode === "air_temperature" ? " active" : ""}`}
                      onClick={() => setHeatVisionMeasurementMode("air_temperature")}
                    >
                      Air °C
                    </button>
                    <button
                      type="button"
                      className={`sv-mini-btn${heatVisionPrefs.measurementMode === "heat_index" ? " active" : ""}`}
                      onClick={() => setHeatVisionMeasurementMode("heat_index")}
                    >
                      Heat Index
                    </button>
                  </div>
                </div>

                <div className="sv-legend-box">
                  <div className="sv-legend-bar">
                    {heatVisionThresholds.levels.map((lvl) => (
                      <div
                        key={lvl.id}
                        className="sv-legend-seg"
                        style={{ background: lvl.hexColor }}
                        title={`${lvl.labelEn}: ${lvl.rangeLabel}`}
                      />
                    ))}
                  </div>
                  <div className="hv-legend-chips">
                    {heatVisionThresholds.levels.map((lvl) => (
                      <span key={lvl.id} className="hv-legend-chip">
                        <span className="hv-legend-dot" style={{ background: lvl.hexColor }} />
                        <span>
                          {fil ? lvl.labelFil : lvl.labelEn} ({lvl.rangeLabel})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {activeHeatVisionSample.municipality}:{" "}
                    {activeHeatVisionSample.airTempC !== null
                      ? `${activeHeatVisionSample.airTempC.toFixed(1)}°C`
                      : "Unavailable"}{" "}
                    ·{" "}
                    {heatVisionLastSyncMs
                      ? `${formatManilaTime(heatVisionLastSyncMs, false)} (${formatRelativeAge(heatVisionLastSyncMs)})`
                      : heatVisionLoading
                        ? "Loading…"
                        : "Pending"}
                  </span>
                  <div className="row" style={{ gap: 5 }}>
                    <button
                      type="button"
                      className="outline-btn"
                      data-testid="map_layers_heatvision_portal_btn"
                      style={{ width: "auto", minHeight: 26, padding: "0 8px", fontSize: "0.68rem" }}
                      onClick={() => {
                        closeModal();
                        openSubScreen("heat_effects_portal");
                      }}
                    >
                      🎛️ {fil ? "HeatVision Portal ›" : "HeatVision Portal ›"}
                    </button>
                    <button
                      type="button"
                      className="outline-btn"
                      disabled={heatVisionLoading}
                      style={{ width: "auto", minHeight: 26, padding: "0 8px", fontSize: "0.68rem" }}
                      onClick={() => void refreshHeatVision(true)}
                    >
                      {heatVisionLoading ? "Syncing…" : "↻ Refresh"}
                    </button>
                  </div>
                </div>

                {heatVisionError && (
                  <div className="label-xs" style={{ color: "#b91c1c" }}>
                    {heatVisionError}
                  </div>
                )}

                <div className="label-xs" style={{ color: "var(--ink-soft)", lineHeight: 1.35 }}>
                  Source: © Open-Meteo Forecast API (`temperature_2m`, `relative_humidity_2m`, `apparent_temperature`, ~9–11 km NWP model grid across 6 municipalities) ·{" "}
                  {fil ? heatVisionThresholds.basisNoteFil : heatVisionThresholds.basisNoteEn}
                </div>
              </div>
            )}
          </div>

          {/* MoryonGo SolarVision Layer Control Card */}
          <div
            className="moryon-card pad-12 stack-8"
            data-testid="map_layers_solar_vision_card"
            style={{
              background: solarPrefs.enabled ? "rgba(254, 243, 199, 0.25)" : "var(--surface-2)",
              borderColor: solarPrefs.enabled ? "rgba(245, 158, 11, 0.55)" : "var(--line)"
            }}
          >
            <label
              className={`layer-toggle-row ${solarPrefs.enabled ? "on" : ""}`}
              data-testid="map_layers_solar_vision_toggle"
              style={{ margin: 0, border: "none", padding: 0, background: "transparent" }}
            >
              <span className="layer-toggle-icon">☀️</span>
              <div className="grow">
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className="title-sm">SolarVision</span>
                  <span className="layer-count-pill" style={{ background: "rgba(249,115,22,0.14)", color: "#c2410c" }}>
                    W/m² · {solarLoading ? "Syncing…" : activeSolarSample.ghiWm2 !== null ? `${Math.round(activeSolarSample.ghiWm2)} W/m²` : "6 Towns"}
                  </span>
                </div>
                <div className="body-sm">
                  {fil
                    ? "Nakikitang distribusyon ng sikat ng araw (GHI W/m²) sa buong Marinduque"
                    : "Geographic visualization of sunlight availability & solar irradiance (W/m²) across Marinduque"}
                </div>
              </div>
              <input
                type="checkbox"
                checked={solarPrefs.enabled}
                onChange={(e) => setSolarVisionEnabled(e.target.checked)}
              />
            </label>

            {solarPrefs.enabled && (
              <div className="stack-6" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <label className="row" style={{ gap: 6, flex: 1, minWidth: 150 }}>
                    <span className="label-xs">Opacity ({Math.round(solarPrefs.opacity * 100)}%)</span>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      value={Math.round(solarPrefs.opacity * 100)}
                      style={{ flex: 1, accentColor: "#ea580c" }}
                      onChange={(e) => setSolarVisionOpacity(Number(e.target.value) / 100)}
                    />
                  </label>
                  <label className="row" style={{ gap: 5, fontSize: "0.72rem", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={solarPrefs.autoHideAtNight}
                      onChange={(e) => setSolarVisionAutoHideAtNight(e.target.checked)}
                    />
                    <span>{fil ? "Itago sa gabi" : "Auto-hide night"}</span>
                  </label>
                </div>

                <div className="sv-legend-box">
                  <div className="sv-legend-bar">
                    {SOLAR_INTENSITY_LEGEND.map((stop) => (
                      <div
                        key={stop.tier}
                        className="sv-legend-seg"
                        style={{ background: stop.hexColor }}
                        title={`${stop.labelEn}: ${stop.rangeLabel}`}
                      />
                    ))}
                  </div>
                  <div className="sv-legend-labels">
                    <span>1–199 W/m²</span>
                    <span>400–599</span>
                    <span>≥800 W/m²</span>
                  </div>
                </div>

                <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {describeSolarCondition(activeSolarSample.condition, fil).icon}{" "}
                    {describeSolarCondition(activeSolarSample.condition, fil).label} ·{" "}
                    {solarLastSyncMs
                      ? `${formatManilaTime(solarLastSyncMs, false)} (${formatRelativeAge(solarLastSyncMs)})`
                      : solarLoading
                        ? "Loading…"
                        : "Pending"}
                  </span>
                  <button
                    type="button"
                    className="outline-btn"
                    disabled={solarLoading}
                    style={{ width: "auto", minHeight: 26, padding: "0 8px", fontSize: "0.68rem" }}
                    onClick={() => void refreshSolarVision(true)}
                  >
                    {solarLoading ? "Syncing…" : "↻ Refresh"}
                  </button>
                </div>

                {solarError && (
                  <div className="label-xs" style={{ color: "#b91c1c" }}>
                    {solarError}
                  </div>
                )}

                <div className="label-xs" style={{ color: "var(--ink-soft)", lineHeight: 1.35 }}>
                  Source: © Open-Meteo Solar Radiation API (`shortwave_radiation`, ~9–11 km NWP grid cell) &amp; NOAA Solar Position · Model estimate, not ground pyranometer telemetry.
                </div>
              </div>
            )}
          </div>

          {weatherLayerDefs.map((def) => {
            const on = !!weatherLayers[def.key];
            return (
              <label
                key={def.key}
                className={`layer-toggle-row ${on ? "on" : ""}`}
                data-testid={`weather_layer_toggle_${def.key}`}
              >
                <span className="layer-toggle-icon">{def.icon}</span>
                <div className="grow">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">{fil ? def.titleFil : def.titleEn}</span>
                    <span className="layer-count-pill">{def.badge}</span>
                  </div>
                  <div className="body-sm">{fil ? def.subFil : def.subEn}</div>
                </div>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => setWeatherLayer(def.key, e.target.checked)}
                />
              </label>
            );
          })}

          <div
            className="moryon-card pad-12 stack-8"
            data-testid="env_animations_preview_studio"
            style={{ background: "var(--surface-2)", borderColor: envPreviewId ? "var(--primary)" : "var(--line)" }}
          >
            <div className="row-between" style={{ gap: 6 }}>
              <div style={{ minWidth: 0 }}>
                <div className="label-xs" style={{ color: "var(--primary)" }}>
                  ✨ 12 SMART ENVIRONMENTAL ANIMATIONS
                </div>
                <div className="body-sm" style={{ fontSize: "0.72rem" }}>
                  {envPreviewId
                    ? fil
                      ? "Naka-sample preview ngayon — hindi binabago ang totoong weather data."
                      : "Sample preview active — real weather data is untouched."
                    : fil
                      ? `Live Auto: ${liveEnvSummary.combinationLabelFil}`
                      : `Live Auto: ${liveEnvSummary.combinationLabelEn}`}
                </div>
              </div>
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 28, padding: "0 9px", fontSize: "0.7rem", flexShrink: 0 }}
                onClick={() => setShowAllEnvRules((v) => !v)}
              >
                {showAllEnvRules ? (fil ? "Itago" : "Hide") : (fil ? "Ipakita 12" : "Show 12")}
              </button>
            </div>

            <div className="row-between" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                {fil ? "Lakas ng Animation:" : "Visual Comfort:"}
              </span>
              <div className="effects-comfort-group" role="group" aria-label="Visual comfort level">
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

            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="crimson-btn"
                data-testid="env_preview_tour_btn"
                style={{ minHeight: 32, padding: "0 10px", fontSize: "0.72rem", flex: 1 }}
                onClick={() => {
                  if (!weatherLayers.animatedEffects) setWeatherLayer("animatedEffects", true);
                  setEnvPreviewId(ENV_ANIMATION_CATALOG[0].id);
                  setEnvPreviewTour(true);
                  closeModal();
                  showToast(
                    fil
                      ? "Sinimulan ang Auto Tour ng 12 environmental animations"
                      : "Started Auto Tour of all 12 environmental animations"
                  );
                }}
              >
                {envPreviewTour
                  ? "▶ Touring 12 Effects…"
                  : fil
                    ? "▶ Auto Tour (Lahat ng 12)"
                    : "▶ Auto Tour All 12"}
              </button>
              {envPreviewId && (
                <button
                  type="button"
                  className="outline-btn danger"
                  data-testid="env_preview_reset_btn"
                  style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.72rem" }}
                  onClick={() => {
                    stopEnvPreview();
                    showToast(fil ? "Bumalik sa totoong Automatic mode" : "Returned to real Automatic mode");
                  }}
                >
                  ✕ {fil ? "Balik Auto" : "Exit Preview"}
                </button>
              )}
              <button
                type="button"
                className="outline-btn"
                data-testid="map_layers_effects_portal_btn"
                style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.72rem" }}
                onClick={() => {
                  closeModal();
                  openSubScreen("heat_effects_portal");
                }}
              >
                🎛️ {fil ? "Effects Studio ›" : "Effects Studio ›"}
              </button>
            </div>

            {showAllEnvRules && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr",
                  gap: 6,
                  maxHeight: 300,
                  overflowY: "auto",
                  paddingRight: 2
                }}
              >
                {ENV_ANIMATION_CATALOG.map((item) => {
                  const desc = liveEnvSummary.effects.find((e) => e.id === item.id);
                  const isPreviewing = envPreviewId === item.id;
                  const isAutoOn = !isPreviewing && Boolean(desc?.active);
                  const isDisabled = !isPreviewing && desc?.status === "disabled";

                  return (
                    <div
                      key={item.id}
                      data-testid={`env_anim_card_${item.id}`}
                      style={{
                        borderRadius: 11,
                        padding: "8px 10px",
                        background: isPreviewing
                          ? "color-mix(in srgb, var(--primary) 6%, var(--surface))"
                          : "var(--surface)",
                        border: `1px solid ${
                          isPreviewing
                            ? "var(--primary)"
                            : isAutoOn
                              ? "rgba(5,150,105,0.42)"
                              : "var(--line)"
                        }`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row" style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          <span style={{ fontSize: "0.96rem" }}>{item.icon}</span>
                          <span className="title-sm" style={{ fontSize: "0.77rem" }}>
                            {item.code}. {fil ? item.labelFil : item.labelEn}
                          </span>
                          <span
                            className={`effect-state-label ${
                              isPreviewing ? "preview" : isAutoOn ? "auto" : "standby"
                            }`}
                          >
                            {isPreviewing
                              ? "● Preview"
                              : isAutoOn
                                ? "● Auto"
                                : isDisabled
                                  ? "Off"
                                  : "Standby"}
                          </span>
                        </div>
                        <div className="body-sm" style={{ fontSize: "0.69rem", marginTop: 2, lineHeight: 1.32, color: "var(--ink-soft)" }}>
                          {fil ? item.autoRuleFil : item.autoRuleEn}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={isPreviewing ? "outline-btn danger" : "outline-btn"}
                        data-testid={`env_preview_btn_${item.id}`}
                        style={{
                          width: "auto",
                          minHeight: 30,
                          padding: "0 10px",
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          flexShrink: 0
                        }}
                        onClick={() => {
                          if (isPreviewing) {
                            stopEnvPreview();
                            showToast(fil ? "Bumalik sa Auto mode" : "Exited preview (Auto mode)");
                            return;
                          }
                          if (!weatherLayers.animatedEffects) {
                            setWeatherLayer("animatedEffects", true);
                          }
                          setEnvPreviewTour(false);
                          setEnvPreviewId(item.id);
                          closeModal();
                          showToast(
                            fil
                              ? `Preview: ${item.code}. ${item.labelFil}`
                              : `Previewing ${item.code}. ${item.labelEn}`
                          );
                        }}
                      >
                        {isPreviewing ? "✕ Stop" : "▶ Preview"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {weatherLayers.rainfallRadar && (
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div className="row-between">
                <div className="label-xs">RAINVIEWER RADAR OBSERVATION</div>
                <span className="body-sm">
                  {activeRadarFrame
                    ? formatManilaTime(activeRadarFrame.timeSec * 1000)
                    : radar.status === "loading"
                      ? "Loading…"
                      : "Unavailable"}
                </span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ minHeight: 34, flex: 1 }}
                  disabled={radar.pastFrames.length < 2}
                  onClick={toggleRadarPlayback}
                >
                  {radar.playing ? "⏸ Pause Loop" : "▶ Play Radar Loop"}
                </button>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ minHeight: 34, width: "auto", padding: "0 12px" }}
                  onClick={() => void refreshRadarNow()}
                >
                  ↻ Sync
                </button>
              </div>
              {radar.error ? (
                <div className="body-sm" style={{ color: "var(--primary)" }}>
                  {radar.error}
                </div>
              ) : (
                <div className="body-sm">
                  Real observed radar echoes (Universal Blue, max zoom z7 oversampled smoothly). Light blue = light rain; dark blue/purple = heavy precipitation.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="h-divider" />

        <div className="stack-8">
          <div className="row-between">
            <div className="label-xs">{fil ? "MGA COMMUTER LAYER" : "COMMUTER OVERLAYS"}</div>
            <span className="body-sm">
              {MAP_LAYER_DEFS.filter((d) => mapLayers[d.id]).length}/{MAP_LAYER_DEFS.length} on
            </span>
          </div>
          {renderLayerGroup("commuter")}

          {mapLayers.live_shared_locations && (
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div className="label-xs">LIVE GPS MARKER LEGEND</div>
              <div className="row" style={{ gap: 10, flexWrap: "wrap", fontSize: "0.74rem" }}>
                <span>
                  <strong style={{ color: "#0d9488" }}>●</strong> Active Live GPS
                </span>
                <span>
                  <strong style={{ color: "#d97706" }}>●</strong> Paused
                </span>
                <span>
                  <strong style={{ color: "#6b7280" }}>◌</strong> Stale / Disconnected
                </span>
              </div>
              <div className="body-sm">
                {fil
                  ? "Ikaw lang (ang naka-sign in) ang makakakita ng iyong live GPS at direksyon. Hindi ito nakikita ng ibang user."
                  : "Strictly private: only your signed-in account can view your own live GPS and travel direction."}
              </div>
            </div>
          )}

          {mapLayers.municipality_boundaries && (
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div className="label-xs">{fil ? "MABILIS NA ZOOM SA BAYAN" : "QUICK ZOOM TO MUNICIPALITY"}</div>
              <div className="chip-wrap">
                {MUNI_CENTERS.map(([mName, mLat, mLng]) => (
                  <button
                    key={mName}
                    type="button"
                    className="filter-chip"
                    onClick={() => {
                      setFollowUserLocation(false);
                      window.dispatchEvent(
                        new CustomEvent("moryongo:flyto", { detail: { lat: mLat, lng: mLng, zoom: 12.6 } })
                      );
                      setCamera({ lat: mLat, lng: mLng, zoom: 12.6 });
                      closeModal();
                      showToast(`Centered on ${mName} · ${formatCoordPair(mLat, mLng, 4)}`);
                    }}
                  >
                    {mName}
                  </button>
                ))}
              </div>
              <div className="body-sm">
                {isLoadingMunicipalityBoundaries
                  ? "Loading OSM administrative boundaries…"
                  : municipalityBoundaries.length
                    ? `Loaded ${municipalityBoundaries.length} OSM boundary polygons.`
                    : "Showing verified municipality centers & PSGC counts (OSM boundary polygons load when online)."}
              </div>
            </div>
          )}

          {mapLayers.barangay_info && (
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div className="label-xs">{fil ? "HANAPIN ANG BARANGAY (218 PSGC)" : "SEARCH 218 PSGC BARANGAYS"}</div>
              <input
                className="field-input"
                type="search"
                placeholder={fil ? "Mag-type ng barangay o bayan..." : "Type a barangay or municipality..."}
                value={brgySearch}
                onChange={(e) => setBrgySearch(e.target.value)}
              />
              {brgyMatches.length > 0 ? (
                <div className="stack-8">
                  {brgyMatches.map((m) => {
                    const normBrgy = normalizeSearchToken(m.barangay);
                    const normMuni = normalizeSearchToken(m.municipality);
                    const matchedSettlement =
                      settlements.find(
                        (s) =>
                          s.kind === "barangay" &&
                          normalizeSearchToken(s.name) === normBrgy &&
                          normalizeSearchToken(s.municipality) === normMuni
                      ) || null;
                    const baseline = matchedSettlement
                      ? null
                      : findBaselineBarangayCoord(m.barangay, m.municipality);
                    const exactLat = matchedSettlement?.lat ?? baseline?.lat;
                    const exactLng = matchedSettlement?.lng ?? baseline?.lng;
                    const hasExactCoord =
                      typeof exactLat === "number" &&
                      typeof exactLng === "number" &&
                      Number.isFinite(exactLat) &&
                      Number.isFinite(exactLng);
                    return (
                      <button
                        key={`${m.municipality}-${m.barangay}`}
                        type="button"
                        className="search-hit"
                        style={{ borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)" }}
                        onClick={() => {
                          setFollowUserLocation(false);
                          setHighlightedRouteId(null);
                          setSelectedBuilding(null);
                          setSelectedFareRecordId(null);
                          const matchedStop =
                            stops.find(
                              (s) =>
                                normalizeSearchToken(s.barangay || "") === normBrgy &&
                                (!s.municipality || normalizeSearchToken(s.municipality) === normMuni)
                            ) || null;
                          const muni = MUNI_CENTERS.find(([nm]) => nm === m.municipality);
                          if (hasExactCoord) {
                            const targetZoom = Math.max(camera.zoom, 15.0);
                            const synthesized: MarinduquePlace = {
                              id: matchedSettlement ? `set_${matchedSettlement.id}` : `brgy_${normMuni}_${normBrgy}`,
                              name: `Brgy. ${m.barangay}`,
                              category: "other_public_services",
                              subCategory: "Barangay",
                              municipality: m.municipality,
                              barangay: m.barangay,
                              address: `Brgy. ${m.barangay}, ${m.municipality}, Marinduque`,
                              lat: exactLat,
                              lng: exactLng,
                              verificationStatus: "verified",
                              source: matchedSettlement?.source || "Verified PSGC · PhilAtlas",
                              lastVerifiedDate: "Verified Coordinate"
                            };
                            setSelectedStop(null);
                            setSelectedPlace(synthesized);
                            window.dispatchEvent(
                              new CustomEvent("moryongo:flyto", {
                                detail: { lat: exactLat, lng: exactLng, zoom: targetZoom }
                              })
                            );
                            setCamera({ lat: exactLat, lng: exactLng, zoom: targetZoom });
                            showToast(`Brgy. ${m.barangay}, ${m.municipality} · ${formatCoordPair(exactLat, exactLng, 4)}`);
                          } else if (matchedStop) {
                            const targetZoom = Math.max(camera.zoom, 14.8);
                            setSelectedPlace(null);
                            setSelectedStop(matchedStop);
                            window.dispatchEvent(
                              new CustomEvent("moryongo:flyto", {
                                detail: { lat: matchedStop.lat, lng: matchedStop.lng, zoom: targetZoom }
                              })
                            );
                            setCamera({ lat: matchedStop.lat, lng: matchedStop.lng, zoom: targetZoom });
                            showToast(`Brgy. ${m.barangay}, ${m.municipality}`);
                          } else if (muni) {
                            window.dispatchEvent(
                              new CustomEvent("moryongo:flyto", {
                                detail: { lat: muni[1], lng: muni[2], zoom: 13.0 }
                              })
                            );
                            setCamera({ lat: muni[1], lng: muni[2], zoom: 13.0 });
                            showToast(`Brgy. ${m.barangay}, ${m.municipality}`);
                          }
                          closeModal();
                        }}
                      >
                        <span>🏘️</span>
                        <div className="grow">
                          <div className="title-sm">{m.barangay}</div>
                          <div className="body-sm">
                            {m.municipality}, Marinduque
                            {hasExactCoord ? ` · ${formatCoordPair(exactLat, exactLng, 4)}` : ""}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="body-sm">
                  {fil
                    ? "Lahat ng 218 PSGC barangay ay may eksaktong verified na coordinate (hindi gawa-gawa ang boundary polygons)."
                    : "All 218 PSGC barangays jump directly to their verified center coordinates (boundary polygons are never fabricated)."}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="h-divider" />

        <div className="stack-8">
          <div className="row-between">
            <div className="label-xs">
              {fil ? "MGA LUGAR AT ESTABLISYIMENTO SA MARINDUQUE" : "MARINDUQUE PLACES & ESTABLISHMENTS"}
            </div>
            <span className="body-sm">{mergedPlaces.length} total</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="crimson-btn"
              style={{ minHeight: 38, flex: 1 }}
              onClick={() => setActiveModal({ type: "places_directory" })}
            >
              {fil ? "Buksan ang Places Directory" : "Browse Places Directory"}
            </button>
            <button
              type="button"
              className="outline-btn"
              style={{ minHeight: 38, width: "auto", padding: "0 12px" }}
              onClick={() => loadOsmPlaces(camera.lat, camera.lng, false)}
            >
              {isLoadingPlaces ? "Loading…" : "Load Area OSM"}
            </button>
          </div>
          {placesError ? (
            <div className="body-sm" style={{ color: "var(--primary)" }}>
              {placesError}
            </div>
          ) : null}
          {renderLayerGroup("places")}
        </div>

        <div className="h-divider" />

        <div className="stack-8">
          <div className="label-xs">{fil ? "MGA GUSALI AT HEOGRAPIYA NG ISLA" : "BUILDINGS & ISLAND GEOGRAPHY"}</div>
          <div className="moryon-card pad-12" style={{ background: "var(--surface-2)" }}>
            <div className="body-sm">
              🔒 <strong>Residential Privacy:</strong> Residential building footprints are strictly anonymous — homeowner names, phones, emails, and occupancy are never shown or indexed.
            </div>
          </div>
          {renderLayerGroup("geography")}
        </div>

        <div className="h-divider" />

        <div className="stack-8">
          <button
            type="button"
            className="outline-btn"
            style={{ minHeight: 38 }}
            onClick={() => setShowLegend((v) => !v)}
          >
            {showLegend ? "▾ Hide Map Legend" : "▸ Show Map Legend"}
          </button>
          {showLegend && (
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div className="legend-grid">
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: MAP_ACCENTS.selected }} />
                  <span>Jeepney Route / Cluster</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: MAP_ACCENTS.transitTerminal }} />
                  <span>Major Town / Terminal Stop</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: MAP_ACCENTS.transitPrimary }} />
                  <span>Barangay Stop / Origin A</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: MAP_ACCENTS.seaport }}>
                    P
                  </span>
                  <span>Verified Seaport / Pier</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: MAP_ACCENTS.transitPrimary }}>
                    J
                  </span>
                  <span>Jeepney Terminal</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: MAP_ACCENTS.transitTerminal }}>
                    T
                  </span>
                  <span>Tricycle TODA Hub</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: getPlaceCategoryDef("hospitals_health").color }}>
                    H
                  </span>
                  <span>Hospital / Health</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: getPlaceCategoryDef("schools_education").color }}>
                    E
                  </span>
                  <span>School / Education</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: getPlaceCategoryDef("government_offices").color }}>
                    G
                  </span>
                  <span>Government Office</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: getPlaceCategoryDef("restaurants_food").color }}>
                    F
                  </span>
                  <span>Restaurant / Food</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: "#0E7490" }} />
                  <span>Rivers &amp; Coastlines</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: "#15803D" }} />
                  <span>Parks &amp; Natural Features</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ minHeight: 40 }}
            onClick={() => {
              clearOptionalMapLayers();
              clearOptionalWeatherLayers();
              showToast(fil ? "Inalis ang optional layers" : "Cleared optional & weather layers");
            }}
          >
            {fil ? "Alisin ang Optional" : "Clear Optional"}
          </button>
          <button
            type="button"
            className="crimson-btn"
            style={{ minHeight: 40 }}
            onClick={() => {
              restoreDefaultMapSettings();
              showToast(fil ? "Ibinalik sa default" : "Restored default map & layers");
            }}
          >
            {fil ? "Ibalik sa Default" : "Restore Defaults"}
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};
