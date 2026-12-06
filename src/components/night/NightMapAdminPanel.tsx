import React, { useMemo, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import { useNightVision } from "../../context/NightVisionContext";
import { BASELINE_MARINDUQUE_SETTLEMENTS } from "../../data/marinduqueSettlements";
import {
  LIGHTING_TYPE_LABELS,
  MARINDUQUE_LIGHTING_BOUNDS,
  describeSolarPhase
} from "../../services/nightVisionEngine";
import {
  describeMorningStage,
  describeMorningWeatherProfile
} from "../../services/sunriseAtmosphereEngine";
import { formatManilaTime } from "../../services/weatherValidation";
import type {
  LightingFacilityType,
  LightingVerificationStatus,
  NightVisionMode
} from "../../types/nightVision";
import type { MunicipalityName } from "../../types/weather";

const MUNICIPALITIES: MunicipalityName[] = [
  "Boac",
  "Buenavista",
  "Gasan",
  "Mogpog",
  "Santa Cruz",
  "Torrijos"
];

const FACILITY_TYPES = Object.keys(LIGHTING_TYPE_LABELS) as LightingFacilityType[];

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function formatDateTimePht(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return "—";
  try {
    return new Date(ms).toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  } catch {
    return formatManilaTime(ms);
  }
}

export const NightMapAdminPanel: React.FC = () => {
  const { prefs, monitorRole, focusGeoPointOnMap, driverProfile, isOffline } = useMoryon();
  const {
    nightPrefs,
    setNightMode,
    updateNightPrefs,
    solarState,
    municipalitySunrises,
    morningState,
    displayNightFactor,
    isNightActive,
    ambientLightNodes,
    lightingRecords,
    verificationLogs,
    osmLampsCache,
    osmSyncLoading,
    syncOsmStreetLamps,
    submitLightingRecord,
    setLightingVerificationStatus,
    deleteLightingRecord,
    municipalityCoverage,
    dataSources
  } = useNightVision();

  const fil = prefs.language === "fil";
  const isMonitor = monitorRole === "authorized_monitor";

  // Form state for new lighting record (strictly enters pending_review)
  const [formMuni, setFormMuni] = useState<MunicipalityName>("Boac");
  const [formBarangay, setFormBarangay] = useState<string>("Murallon (Pob.)");
  const [formName, setFormName] = useState<string>("");
  const [formType, setFormType] = useState<LightingFacilityType>("streetlight");
  const [formLat, setFormLat] = useState<string>("13.4463");
  const [formLng, setFormLng] = useState<string>("121.8400");
  const [formSource, setFormSource] = useState<string>("");
  const [formSourceUrl, setFormSourceUrl] = useState<string>("");
  const [formLampCount, setFormLampCount] = useState<string>("1");
  const [formNotes, setFormNotes] = useState<string>("");
  const [formFeedback, setFormFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  // Queue filters
  const [queueStatus, setQueueStatus] = useState<"all" | LightingVerificationStatus>("all");
  const [queueMuni, setQueueMuni] = useState<"All" | MunicipalityName>("All");
  const [queueSearch, setQueueSearch] = useState<string>("");

  const barangaysForFormMuni = useMemo(() => {
    return BASELINE_MARINDUQUE_SETTLEMENTS.filter(
      (s) => s.kind === "barangay" && s.municipality === formMuni
    )
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [formMuni]);

  const handleMuniChange = (nextMuni: MunicipalityName) => {
    setFormMuni(nextMuni);
    const list = BASELINE_MARINDUQUE_SETTLEMENTS.filter(
      (s) => s.kind === "barangay" && s.municipality === nextMuni
    ).sort((a, b) => a.name.localeCompare(b.name));
    if (list[0]) {
      setFormBarangay(list[0].name);
      setFormLat(list[0].lat.toFixed(5));
      setFormLng(list[0].lng.toFixed(5));
    }
  };

  const applyBarangayCentroid = (brgyName: string) => {
    const match = barangaysForFormMuni.find((b) => b.name === brgyName);
    if (match) {
      setFormLat(match.lat.toFixed(5));
      setFormLng(match.lng.toFixed(5));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    const latNum = Number(formLat.trim());
    const lngNum = Number(formLng.trim());
    const lampNum = formLampCount.trim() ? Number(formLampCount.trim()) : undefined;

    const result = submitLightingRecord({
      name: formName.trim(),
      municipality: formMuni,
      barangay: formBarangay.trim(),
      lat: latNum,
      lng: lngNum,
      lightingType: formType,
      source: formSource.trim(),
      sourceUrl: formSourceUrl.trim() || undefined,
      lampCount: lampNum,
      notes: formNotes.trim() || undefined,
      submittedBy: driverProfile?.driverName || (isMonitor ? "Authorized Monitor" : "Operator")
    });

    if (!result.ok) {
      setFormFeedback({ kind: "err", text: result.error });
      return;
    }

    setFormName("");
    setFormSourceUrl("");
    setFormNotes("");
    setFormLampCount("1");
    setFormFeedback({
      kind: "ok",
      text: fil
        ? `Naisumite ang "${result.record.name}" bilang PENDING REVIEW. Hindi ito lilitaw na verified hanggang kumpirmahin ng Authorized Monitor.`
        : `Submitted "${result.record.name}" as PENDING REVIEW. It will NOT appear as verified lighting until explicitly approved by an Authorized Monitor.`
    });
  };

  const kpis = useMemo(() => {
    const verified = lightingRecords.filter((r) => r.verificationStatus === "verified").length;
    const pending = lightingRecords.filter((r) => r.verificationStatus === "pending_review").length;
    const recheck = lightingRecords.filter((r) => r.verificationStatus === "needs_recheck").length;
    const osmCount = osmLampsCache?.lampNodes.length ?? 0;
    const totalBrgy = municipalityCoverage.reduce((acc, m) => acc + m.totalBarangays, 0);
    const verifiedBrgy = municipalityCoverage.reduce(
      (acc, m) => acc + m.barangaysWithVerifiedData,
      0
    );
    return { verified, pending, recheck, osmCount, totalBrgy, verifiedBrgy };
  }, [lightingRecords, osmLampsCache, municipalityCoverage]);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return lightingRecords
      .filter((r) => {
        if (queueStatus !== "all" && r.verificationStatus !== queueStatus) return false;
        if (queueMuni !== "All" && r.municipality !== queueMuni) return false;
        if (
          q &&
          !r.name.toLowerCase().includes(q) &&
          !r.barangay.toLowerCase().includes(q) &&
          !r.source.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [lightingRecords, queueStatus, queueMuni, queueSearch]);

  return (
    <div className="stack-12" data-testid="night_map_admin_panel">
      {/* KPI strip */}
      <div className="nv-admin-grid">
        <div className="nv-admin-kpi">
          <span className="label-xs">{fil ? "NIGHT STATUS" : "NIGHT STATUS"}</span>
          <span className="nv-admin-kpi-val">
            {morningState.isActive
              ? "🌅 Sunrise"
              : isNightActive
                ? "🌙 Night"
                : displayNightFactor > 0.02
                  ? "🌇 Dusk"
                  : "☀️ Day"}
          </span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Mode: {nightPrefs.mode.toUpperCase()} · {Math.round(displayNightFactor * 100)}%
          </span>
        </div>
        <div className="nv-admin-kpi">
          <span className="label-xs">VERIFIED ADMIN</span>
          <span className="nv-admin-kpi-val">{kpis.verified}</span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Explicitly approved
          </span>
        </div>
        <div className="nv-admin-kpi">
          <span className="label-xs">PENDING REVIEW</span>
          <span className="nv-admin-kpi-val">{kpis.pending}</span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {kpis.recheck} need recheck
          </span>
        </div>
        <div className="nv-admin-kpi">
          <span className="label-xs">OSM STREET LAMPS</span>
          <span className="nv-admin-kpi-val">{kpis.osmCount}</span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            {osmLampsCache ? osmLampsCache.status.toUpperCase() : "Not synced yet"}
          </span>
        </div>
        <div className="nv-admin-kpi">
          <span className="label-xs">ACTIVE MAP NODES</span>
          <span className="nv-admin-kpi-val">{ambientLightNodes.length}</span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Zoom-culled on canvas
          </span>
        </div>
        <div className="nv-admin-kpi">
          <span className="label-xs">BRGY W/ VERIFIED</span>
          <span className="nv-admin-kpi-val">
            {kpis.verifiedBrgy}/{kpis.totalBrgy || 218}
          </span>
          <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
            PSGC barangays
          </span>
        </div>
      </div>

      {/* Solar Engine Diagnostics & OSM Sync */}
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="title-md">
              {fil ? "Solar Day-Night Engine (Marinduque)" : "Solar Day-Night Engine (Marinduque)"}
            </div>
            <div className="body-sm">
              {describeSolarPhase(solarState.phase, fil)} · Altitude{" "}
              <strong>{solarState.solarAltitudeDeg.toFixed(1)}°</strong> · Timezone{" "}
              <code>Asia/Manila</code> ({solarState.manilaTimeLabel})
            </div>
          </div>
          <span className="status-pill verified">
            {solarState.source === "open_meteo_daily" ? "OPEN-METEO LIVE" : "NOAA OFFLINE"}
          </span>
        </div>

        <div className="nv-mini-stats">
          <span>
            🌅 Sunrise (PHT): <strong>{solarState.sunriseLabelPht}</strong>
          </span>
          <span>
            🌇 Sunset (PHT): <strong>{solarState.sunsetLabelPht}</strong>
          </span>
          <span>
            ⏭ Next transition: <strong>{solarState.nextTransitionLabelPht}</strong>
          </span>
          <span>
            💡 Brightness balance: <strong>{Math.round(nightPrefs.nightBrightness * 100)}%</strong>
          </span>
        </div>

        <div className="pref-pill-group">
          {(
            [
              ["auto", "Auto (Solar)"],
              ["night", "Preview Night"],
              ["day", "Preview Day"]
            ] as readonly [NightVisionMode, string][]
          ).map(([modeVal, lbl]) => (
            <button
              key={modeVal}
              type="button"
              className={`pref-pill${nightPrefs.mode === modeVal ? " active" : ""}`}
              onClick={() => setNightMode(modeVal)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="outline-btn"
            data-testid="admin_sync_osm_lamps_btn"
            disabled={osmSyncLoading || isOffline}
            style={{ minHeight: 38, flex: 1 }}
            onClick={() => void syncOsmStreetLamps(true)}
          >
            {osmSyncLoading
              ? "Syncing OSM Overpass mirrors…"
              : isOffline
                ? "Offline — OSM Sync Unavailable"
                : "🗺️ Sync OpenStreetMap Streetlights (Overpass)"}
          </button>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
            onClick={() =>
              updateNightPrefs({ showEstimatedAmbient: !nightPrefs.showEstimatedAmbient })
            }
          >
            {nightPrefs.showEstimatedAmbient ? "Est. Ambient: ON" : "Est. Ambient: OFF"}
          </button>
        </div>

        {osmLampsCache && (
          <div
            className="body-sm"
            style={{
              padding: "8px 10px",
              borderRadius: 10,
              background: "var(--surface-2)",
              border: "1px solid var(--line)"
            }}
          >
            <strong>OSM Overpass last sync:</strong> {formatDateTimePht(osmLampsCache.fetchedAtMs)}{" "}
            · Status: <code>{osmLampsCache.status}</code> · {osmLampsCache.lampNodes.length} nodes /{" "}
            {osmLampsCache.litWayCount} lit ways
            {osmLampsCache.endpointUsed ? ` · Mirror: ${osmLampsCache.endpointUsed}` : ""}
            {osmLampsCache.errorMessage ? ` — ${osmLampsCache.errorMessage}` : ""}
          </div>
        )}
      </div>

      {/* Automatic Sunrise & 6-Municipality Schedule (Read-only, zero simulated overrides) */}
      <div className="moryon-card pad-14 stack-10" data-testid="admin_sunrise_schedule_card">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="title-md">
              🌅{" "}
              {fil
                ? "Automatic Sunrise & Iskedyul sa 6 na Munisipalidad (PHT)"
                : "Automatic Sunrise & 6-Municipality Schedule (PHT)"}
            </div>
            <div className="body-sm">
              {describeMorningStage(morningState.stage, fil)} ·{" "}
              {describeMorningWeatherProfile(morningState.weatherProfile, fil)} ·{" "}
              {fil ? "Preset" : "Window"}:{" "}
              <strong>{nightPrefs.sunriseTimingPreset}</strong> ·{" "}
              {fil ? "Intensity" : "Intensity"}: <strong>{nightPrefs.sunriseIntensity}</strong>
            </div>
          </div>
          <span
            className={`nv-status-badge ${morningState.isActive ? "pending_review" : "verified"}`}
          >
            {morningState.isActive
              ? "MORNING ACTIVE"
              : nightPrefs.autoSunriseEnabled
                ? "AUTO READY"
                : "DISABLED"}
          </span>
        </div>

        <div className="nv-mini-stats">
          <span>
            💡 Streetlight fade:{" "}
            <strong>{Math.round(morningState.streetlightFadeFactor * 100)}%</strong>
          </span>
          <span>
            ✨ Warm glow: <strong>{Math.round(morningState.warmGlowStrength * 100)}%</strong>
          </span>
          <span>
            🌫️ Verified mist:{" "}
            <strong>
              {morningState.mistSupportedByWeather
                ? `Eligible (${Math.round(morningState.mistStrength * 100)}%)`
                : "Not supported"}
            </strong>
          </span>
          <span>
            🌧️ Localized rain:{" "}
            <strong>
              {morningState.rainyMunicipalities.length > 0
                ? morningState.rainyMunicipalities.join(", ")
                : "None detected"}
            </strong>
          </span>
        </div>

        <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
          {fil ? morningState.statusSummaryFil : morningState.statusSummaryEn}
        </div>

        <div className="nv-table-wrap">
          <table className="wx-table">
            <thead>
              <tr>
                <th>Municipality</th>
                <th>Sunrise (PHT)</th>
                <th>Sunset (PHT)</th>
                <th>Altitude</th>
                <th>Source</th>
                <th>Cloud %</th>
                <th>Visibility</th>
                <th>Mist</th>
                <th>Rain</th>
              </tr>
            </thead>
            <tbody>
              {municipalitySunrises.map((row) => (
                <tr key={row.municipality}>
                  <td>
                    <strong>{row.municipality}</strong>
                  </td>
                  <td>{row.sunriseLabelPht}</td>
                  <td>{row.sunsetLabelPht}</td>
                  <td>{row.solarAltitudeDeg.toFixed(1)}°</td>
                  <td>{row.source === "open_meteo_daily" ? "Open-Meteo" : "NOAA"}</td>
                  <td>{row.cloudCoverPct !== null ? `${Math.round(row.cloudCoverPct)}%` : "—"}</td>
                  <td>
                    {row.visibilityMeters !== null
                      ? `${(row.visibilityMeters / 1000).toFixed(1)} km`
                      : "—"}
                  </td>
                  <td>
                    <span
                      className={`nv-status-badge ${row.hasVerifiedMist ? "pending_review" : ""}`}
                    >
                      {row.hasVerifiedMist ? "Verified" : "Clear"}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`nv-status-badge ${row.hasLocalizedRain ? "needs_recheck" : ""}`}
                    >
                      {row.hasLocalizedRain ? "Rain" : "Dry"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Six-Municipality Coverage Matrix */}
      <div className="moryon-card pad-14 stack-10">
        <div>
          <div className="title-md">
            {fil
              ? "Saklaw ng Ilaw sa 6 na Munisipalidad (218 PSGC Barangays)"
              : "6-Municipality Lighting Coverage (218 PSGC Barangays)"}
          </div>
          <div className="body-sm">
            {fil
              ? "Tapat na paghahati ng verified streetlights laban sa estimated ambient glow."
              : "Strict separation between verified lighting records/OSM tags and estimated ambient settlement glow."}
          </div>
        </div>
        <div className="nv-table-wrap">
          <table className="wx-table">
            <thead>
              <tr>
                <th>Municipality</th>
                <th>PSGC Brgys</th>
                <th>Verified Recs</th>
                <th>Pending</th>
                <th>OSM Lamps</th>
                <th>Est. Facilities</th>
                <th>Verified Brgys</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {municipalityCoverage.map((row) => (
                <tr key={row.municipality}>
                  <td>
                    <strong>{row.municipality}</strong>
                  </td>
                  <td>{row.totalBarangays}</td>
                  <td>{row.verifiedRecords}</td>
                  <td>{row.pendingReview}</td>
                  <td>{row.osmStreetLamps}</td>
                  <td>{row.mappedFacilities}</td>
                  <td>
                    {row.barangaysWithVerifiedData}/{row.totalBarangays}
                  </td>
                  <td>
                    <span
                      className={`nv-status-badge ${
                        row.coverageStatus === "verified_partial" ? "verified" : "pending_review"
                      }`}
                    >
                      {row.coverageStatus === "verified_partial"
                        ? "Partial verified"
                        : row.coverageStatus === "estimated_only"
                          ? "Est. only"
                          : "Unavailable"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Submit New Lighting Location (strictly pending_review) */}
      <form className="moryon-card pad-14 stack-10" onSubmit={handleSubmit}>
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div>
            <div className="title-md">
              {fil ? "Magdagdag ng Lighting Record" : "Submit Lighting Location Record"}
            </div>
            <div className="body-sm">
              {fil
                ? "Ang lahat ng bagong tala ay papasok muna sa PENDING REVIEW (walang auto-verify)."
                : "Strict verification rule: every submission enters PENDING REVIEW and requires explicit Authorized Monitor approval."}
            </div>
          </div>
          <span className="nv-status-badge pending_review">ALWAYS PENDING FIRST</span>
        </div>

        <div className="nv-admin-form-grid">
          <label className="stack-6">
            <span className="label-xs">LOCATION / LANDMARK NAME *</span>
            <input
              className="text-input"
              type="text"
              required
              placeholder="e.g., Boac Public Market Corner Lamp"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              data-testid="nv_form_name"
            />
          </label>

          <label className="stack-6">
            <span className="label-xs">LIGHTING TYPE *</span>
            <select
              className="text-input"
              value={formType}
              onChange={(e) => setFormType(e.target.value as LightingFacilityType)}
              data-testid="nv_form_type"
            >
              {FACILITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LIGHTING_TYPE_LABELS[t].icon}{" "}
                  {fil ? LIGHTING_TYPE_LABELS[t].fil : LIGHTING_TYPE_LABELS[t].en}
                </option>
              ))}
            </select>
          </label>

          <label className="stack-6">
            <span className="label-xs">MUNICIPALITY *</span>
            <select
              className="text-input"
              value={formMuni}
              onChange={(e) => handleMuniChange(e.target.value as MunicipalityName)}
              data-testid="nv_form_muni"
            >
              {MUNICIPALITIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="stack-6">
            <span className="label-xs">BARANGAY (PSGC) *</span>
            <select
              className="text-input"
              value={formBarangay}
              onChange={(e) => {
                setFormBarangay(e.target.value);
                applyBarangayCentroid(e.target.value);
              }}
              data-testid="nv_form_barangay"
            >
              {barangaysForFormMuni.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>

          <label className="stack-6">
            <span className="label-xs">
              LATITUDE ({MARINDUQUE_LIGHTING_BOUNDS.minLat}–{MARINDUQUE_LIGHTING_BOUNDS.maxLat}) *
            </span>
            <input
              className="text-input"
              type="number"
              step="0.00001"
              required
              value={formLat}
              onChange={(e) => setFormLat(e.target.value)}
              data-testid="nv_form_lat"
            />
          </label>

          <label className="stack-6">
            <span className="label-xs">
              LONGITUDE ({MARINDUQUE_LIGHTING_BOUNDS.minLng}–{MARINDUQUE_LIGHTING_BOUNDS.maxLng}) *
            </span>
            <input
              className="text-input"
              type="number"
              step="0.00001"
              required
              value={formLng}
              onChange={(e) => setFormLng(e.target.value)}
              data-testid="nv_form_lng"
            />
          </label>

          <label className="stack-6">
            <span className="label-xs">VERIFICATION SOURCE / SURVEY *</span>
            <input
              className="text-input"
              type="text"
              required
              placeholder="e.g., LGU Boac LED inventory 2026 / field GPS check"
              value={formSource}
              onChange={(e) => setFormSource(e.target.value)}
              data-testid="nv_form_source"
            />
          </label>

          <label className="stack-6">
            <span className="label-xs">LAMP COUNT (1–500)</span>
            <input
              className="text-input"
              type="number"
              min={1}
              max={500}
              value={formLampCount}
              onChange={(e) => setFormLampCount(e.target.value)}
              data-testid="nv_form_lamp_count"
            />
          </label>

          <label className="stack-6">
            <span className="label-xs">REFERENCE URL (HTTPS ONLY, OPTIONAL)</span>
            <input
              className="text-input"
              type="url"
              placeholder="https://..."
              value={formSourceUrl}
              onChange={(e) => setFormSourceUrl(e.target.value)}
            />
          </label>

          <label className="stack-6">
            <span className="label-xs">NOTES (OPTIONAL)</span>
            <input
              className="text-input"
              type="text"
              placeholder="Solar LED pole, operational 6 PM–5 AM"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
            />
          </label>
        </div>

        {formFeedback && (
          <div
            className="body-sm"
            style={{
              padding: "8px 10px",
              borderRadius: 10,
              background:
                formFeedback.kind === "ok"
                  ? "rgba(22, 163, 74, 0.12)"
                  : "rgba(220, 38, 38, 0.12)",
              border: `1px solid ${
                formFeedback.kind === "ok"
                  ? "rgba(22, 163, 74, 0.35)"
                  : "rgba(220, 38, 38, 0.35)"
              }`
            }}
          >
            {formFeedback.text}
          </div>
        )}

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            type="submit"
            className="crimson-btn"
            style={{ width: "auto", minHeight: 40, padding: "0 16px" }}
            data-testid="nv_form_submit_btn"
          >
            + Submit as Pending Review
          </button>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 40, padding: "0 12px" }}
            onClick={() => applyBarangayCentroid(formBarangay)}
          >
            Use {formBarangay} centroid
          </button>
        </div>
      </form>

      {/* Inventory & Verification Queue */}
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div>
            <div className="title-md">
              Lighting Inventory &amp; Verification Queue ({filteredQueue.length})
            </div>
            <div className="body-sm">
              {isMonitor
                ? "Authorized Monitor role active — you can verify, flag for recheck, reject, or delete records."
                : "Read-only queue — switch to Authorized Monitor role at the top of the dashboard to approve records."}
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input
            className="text-input"
            type="search"
            placeholder="Search landmark, barangay, source…"
            value={queueSearch}
            onChange={(e) => setQueueSearch(e.target.value)}
            style={{ flex: "1 1 180px" }}
          />
          <select
            className="text-input"
            value={queueMuni}
            onChange={(e) => setQueueMuni(e.target.value as "All" | MunicipalityName)}
            style={{ width: "auto", minWidth: 130 }}
          >
            <option value="All">All towns</option>
            {MUNICIPALITIES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="chip-scroll">
          {(
            [
              ["all", "All"],
              ["pending_review", `Pending (${kpis.pending})`],
              ["verified", `Verified (${kpis.verified})`],
              ["needs_recheck", `Recheck (${kpis.recheck})`],
              ["rejected", "Rejected"]
            ] as const
          ).map(([st, lbl]) => (
            <button
              key={st}
              type="button"
              className={`filter-chip${queueStatus === st ? " active" : ""}`}
              onClick={() => setQueueStatus(st)}
            >
              {lbl}
            </button>
          ))}
        </div>

        {filteredQueue.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)", padding: "8px 0" }}>
            No administrator or community lighting records match the current filter. No synthetic
            streetlight points are pre-seeded.
          </div>
        ) : (
          <div className="stack-8">
            {filteredQueue.map((rec) => {
              const typeMeta = LIGHTING_TYPE_LABELS[rec.lightingType];
              return (
                <div
                  key={rec.id}
                  className="moryon-card pad-12 stack-8"
                  style={{ background: "var(--surface-2)" }}
                >
                  <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span aria-hidden="true">{typeMeta?.icon || "💡"}</span>
                      <strong style={{ fontSize: "0.88rem" }}>{rec.name}</strong>
                      <span className={`nv-status-badge ${rec.verificationStatus}`}>
                        {rec.verificationStatus.replace("_", " ")}
                      </span>
                    </div>
                    <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {rec.barangay}, {rec.municipality} · {rec.lat.toFixed(5)},{" "}
                      {rec.lng.toFixed(5)}
                    </span>
                  </div>

                  <div className="body-sm" style={{ fontSize: "0.76rem" }}>
                    Source: <strong>{rec.source}</strong>
                    {rec.lampCount ? ` · ${rec.lampCount} lamp(s)` : ""}
                    {rec.verifiedBy ? ` · Verified by ${rec.verifiedBy}` : ""}
                    {rec.notes ? ` · ${rec.notes}` : ""}
                    {isSafeHttpsUrl(rec.sourceUrl) && (
                      <>
                        {" · "}
                        <a
                          href={rec.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: "var(--primary)" }}
                        >
                          Source link ↗
                        </a>
                      </>
                    )}
                  </div>

                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.72rem" }}
                      onClick={() => focusGeoPointOnMap(rec.lat, rec.lng, 16)}
                    >
                      📍 Map
                    </button>
                    {isMonitor && (
                      <>
                        {rec.verificationStatus !== "verified" && (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{
                              width: "auto",
                              minHeight: 32,
                              padding: "0 10px",
                              fontSize: "0.72rem"
                            }}
                            onClick={() =>
                              setLightingVerificationStatus(
                                rec.id,
                                "verified",
                                "Verified by monitor"
                              )
                            }
                          >
                            ✓ Verify
                          </button>
                        )}
                        {rec.verificationStatus !== "needs_recheck" && (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{
                              width: "auto",
                              minHeight: 32,
                              padding: "0 10px",
                              fontSize: "0.72rem"
                            }}
                            onClick={() =>
                              setLightingVerificationStatus(
                                rec.id,
                                "needs_recheck",
                                "Flagged for field recheck"
                              )
                            }
                          >
                            ↻ Recheck
                          </button>
                        )}
                        {rec.verificationStatus !== "rejected" && (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{
                              width: "auto",
                              minHeight: 32,
                              padding: "0 10px",
                              fontSize: "0.72rem"
                            }}
                            onClick={() =>
                              setLightingVerificationStatus(rec.id, "rejected", "Rejected in QA")
                            }
                          >
                            ✕ Reject
                          </button>
                        )}
                        <button
                          type="button"
                          className="outline-btn"
                          style={{
                            width: "auto",
                            minHeight: 32,
                            padding: "0 10px",
                            fontSize: "0.72rem"
                          }}
                          onClick={() => deleteLightingRecord(rec.id)}
                        >
                          🗑 Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Data Sources Registry */}
      <div className="moryon-card pad-14 stack-8">
        <div className="title-md">Night Map Data Sources Registry</div>
        <div className="stack-8">
          {dataSources.map((src) => (
            <div
              key={src.id}
              className="row-between"
              style={{
                padding: "8px 10px",
                borderRadius: 10,
                background: "var(--surface-2)",
                border: "1px solid var(--line)",
                gap: 8,
                flexWrap: "wrap"
              }}
            >
              <div className="grow">
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.82rem" }}>{src.name}</strong>
                  <span
                    className={`nv-status-badge ${
                      src.classification === "verified" ? "verified" : "pending_review"
                    }`}
                  >
                    {src.classification.replace("_", " ")}
                  </span>
                </div>
                <div className="body-sm" style={{ fontSize: "0.74rem" }}>
                  {src.provider} · {src.description}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "0.8rem", fontWeight: 700 }}>{src.recordCount} pts</div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {src.status.replace("_", " ")}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Verification Audit Log */}
      <div className="moryon-card pad-14 stack-8">
        <div className="title-md">
          Lighting Verification Audit Log ({verificationLogs.length})
        </div>
        {verificationLogs.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No lighting verification events recorded yet.
          </div>
        ) : (
          <div className="stack-6">
            {verificationLogs.slice(0, 20).map((log) => (
              <div
                key={log.id}
                className="row-between"
                style={{
                  fontSize: "0.75rem",
                  padding: "6px 8px",
                  borderBottom: "1px solid var(--line)",
                  gap: 8
                }}
              >
                <div>
                  <strong>{log.action.toUpperCase()}</strong> · {log.recordName} ({log.municipality})
                  {log.note ? ` — ${log.note}` : ""}
                </div>
                <span className="label-xs" style={{ color: "var(--ink-soft)", flexShrink: 0 }}>
                  {formatDateTimePht(log.timestampMs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
