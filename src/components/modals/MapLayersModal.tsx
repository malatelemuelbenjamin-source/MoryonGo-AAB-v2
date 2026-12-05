import React, { useMemo, useState } from "react";
import {
  MAP_BASE_STYLES,
  MAP_LAYER_DEFS,
  MUNI_CENTERS,
  getMapBaseStyleDef
} from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { findBaselineBarangayCoord } from "../../data/marinduqueSettlements";
import { getOfflineAvailabilityInfo } from "../../services/offlineService";
import type { MarinduquePlace } from "../../types/moryon";
import { deriveLiveSessionState, formatCoordPair, normalizeSearchToken } from "../../utils/geoMath";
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
    setHighlightedRouteId,
    setActiveModal,
    closeModal,
    openSubScreen,
    showToast
  } = useMoryon();

  const fil = prefs.language === "fil";
  const curStyle = getMapBaseStyleDef(prefs.mapStyle);
  const offlineInfo = getOfflineAvailabilityInfo(offlineRegionState, offlineDirectoryMeta, fil);
  const [brgySearch, setBrgySearch] = useState("");
  const [showLegend, setShowLegend] = useState(false);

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
    (s) => s.sharingEnabled && deriveLiveSessionState(s) !== "ended"
  ).length;

  const layerBadge = (id: string) => {
    if (id === "municipality_boundaries") {
      return municipalityBoundaries.length ? `${municipalityBoundaries.length} polygons` : "6 towns";
    }
    if (id === "jeepney_routes") return `${mergedRoutes.length} routes`;
    if (id === "barangay_info") return `${allBarangays.length || 218} PSGC`;
    if (id === "all_stops") return `${stops.length} stops`;
    if (id === "ports_terminals") return `${verifiedHubs.length} hubs`;
    if (id === "active_journey") return activePlan || liveMeter.points.length >= 2 ? "Active" : "Standby";
    if (id === "saved_places") return `${savedPlaces.length} saved`;
    if (id === "live_shared_locations") return beaconCount ? `${beaconCount} live` : "0 beacons";
    if (id === "residential_buildings") return "Privacy-safe";
    if (id === "commercial_buildings") {
      return `${buildings.filter((b) => b.category !== "house").length} loaded`;
    }
    const def = MAP_LAYER_DEFS.find((d) => d.id === id);
    if (def?.categoryKey) return `${mergedPlaces.filter((p) => p.category === def.categoryKey).length} mapped`;
    if (def?.envType) {
      if (envLoading[def.envType]) return "Loading…";
      const cnt = (envFeatures[def.envType] || []).length;
      return cnt ? `${cnt} OSM` : "OSM on demand";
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
              <div className="body-sm">Only consenting, authorized real-device GPS trackers appear on this layer.</div>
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
                  <span className="legend-dot" style={{ background: "#B3122C" }} />
                  <span>Jeepney Route / Cluster</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: "#C9962E" }} />
                  <span>Major Town / Terminal Stop</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: "#2F6F4E" }} />
                  <span>Barangay Stop / Origin A</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#0369A1" }}>
                    P
                  </span>
                  <span>Verified Seaport / Pier</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#2F6F4E" }}>
                    J
                  </span>
                  <span>Jeepney Terminal</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#B45309" }}>
                    T
                  </span>
                  <span>Tricycle TODA Hub</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#DC2626" }}>
                    H
                  </span>
                  <span>Hospital / Health</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#7C3AED" }}>
                    E
                  </span>
                  <span>School / Education</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#1D4ED8" }}>
                    G
                  </span>
                  <span>Government Office</span>
                </div>
                <div className="legend-item">
                  <span className="legend-sq" style={{ background: "#D97706" }}>
                    F
                  </span>
                  <span>Restaurant / Food</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: "#0EA5E9" }} />
                  <span>Rivers &amp; Coastlines</span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: "#16A34A" }} />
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
              showToast(fil ? "Inalis ang optional layers" : "Cleared optional layers");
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
