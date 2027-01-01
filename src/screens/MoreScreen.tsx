import React from "react";
import { MUNI_CENTERS, OFFLINE_REGIONS_DEF, modeLabel } from "../constants/marinduque";
import { useAuth } from "../context/AuthContext";
import { useMoryon } from "../context/MoryonContext";
import { useNightVision } from "../context/NightVisionContext";
import { SavedDataSyncBanner } from "../components/SavedDataSyncBanner";
import { useWeather } from "../context/WeatherContext";
import { describeSolarPhase } from "../services/nightVisionEngine";
import { describeMorningStage } from "../services/sunriseAtmosphereEngine";
import {
  ILAYA_I_ZONE_ID,
  ILAYA_II_ZONE_ID,
  POBLACION_ZONE_ID,
  RIVERSIDE_ZONE_ID,
  SEASIDE_ZONE_ID,
  SPECIAL_ZONE_I_ID,
  SPECIAL_ZONE_II_ID
} from "../services/tricycleFareMatrixService";
import type { UserPrefs } from "../types/moryon";
import type {
  NightAnimationIntensity,
  NightVisionMode,
  SunriseAnimationIntensity,
  SunriseTimingPreset
} from "../types/nightVision";

export const MoreScreen: React.FC = () => {
  const {
    driverProfile,
    prefs,
    updatePrefs,
    liveMeter,
    smartRideSession,
    pendingSmartRideCheckpoint,
    openSmartRideWizard,
    rideLogs,
    offlineRegionState,
    isOffline,
    openSubScreen,
    openTricycleZonePortal,
    setActiveModal
  } = useMoryon();
  const { user: authUser, profile: authProfile, isSyncing, syncCloudData, updateProfileSettings, isAdmin } = useAuth();
  const {
    activeBundle,
    selectedTarget,
    pagasa,
    unreadNotificationCount,
    heatVisionPrefs,
    activeHeatVisionSample,
    weatherLayers,
    envPreviewId
  } = useWeather();
  const {
    nightPrefs,
    setNightMode,
    updateNightPrefs,
    resetNightPrefs,
    solarState,
    morningState
  } = useNightVision();
  const activeCur = activeBundle?.current ?? null;
  const activeAlertCount = pagasa.alerts.filter((a) => a.affectsMarinduque).length;
  const fil = prefs.language === "fil";

  const downloadedCount = OFFLINE_REGIONS_DEF.filter(
    (r) => offlineRegionState[r.id]?.status === "downloaded"
  ).length;
  const totalBytes = Object.values(offlineRegionState || {}).reduce(
    (acc, x) => acc + (x?.bytes || 0),
    0
  );
  const totalLoggedFares = rideLogs.reduce(
    (sum, r) => sum + (typeof r.farePhp === "number" && Number.isFinite(r.farePhp) ? r.farePhp : 0),
    0
  );

  const handlePreferenceSelect = <K extends keyof UserPrefs>(prefKey: K, val: UserPrefs[K]) => {
    updatePrefs({ [prefKey]: val } as Partial<UserPrefs>);
    if (!authUser) return;
    // Mirror the supported account preferences to the signed-in Firestore profile
    // right away, without opening Manage Account. Guests stay local-only.
    if (prefKey === "language") {
      void updateProfileSettings({ language: val === "fil" ? "fil" : "en" });
    } else if (prefKey === "fareType") {
      const currentDiscount = authProfile?.discountType ?? "regular";
      const nextDiscount =
        val === "regular"
          ? ("regular" as const)
          : currentDiscount !== "regular"
            ? currentDiscount
            : ("student" as const);
      void updateProfileSettings({ discountType: nextDiscount });
    }
  };

  const renderPillGroup = <K extends keyof UserPrefs>(
    label: string,
    prefKey: K,
    opts: readonly [UserPrefs[K], string][]
  ) => (
    <div className="stack-8">
      <div className="label-xs">{label}</div>
      <div className="pref-pill-group">
        {opts.map(([val, title]) => (
          <button
            key={String(val)}
            className={`pref-pill${prefs[prefKey] === val ? " active" : ""}`}
            type="button"
            onClick={() => handlePreferenceSelect(prefKey, val)}
          >
            {title}
          </button>
        ))}
      </div>
    </div>
  );

  const toggleFavMuni = (muni: string) => {
    const cur = prefs.favoriteMunicipalities || [];
    const next = cur.includes(muni) ? cur.filter((x) => x !== muni) : [...cur, muni];
    updatePrefs({ favoriteMunicipalities: next });
  };

  return (
    <>
      <header className="tab-header stack-12">
        <h1>More</h1>
        <div
          style={{
            borderRadius: 16,
            background: "var(--surface-2)",
            border: "1px solid var(--line)",
            padding: 14
          }}
        >
          <div className="row" style={{ gap: 12, alignItems: "center" }}>
            {authProfile?.avatarDataUrl || authProfile?.photoURL ? (
              <img
                src={authProfile.avatarDataUrl || authProfile.photoURL || undefined}
                alt={authProfile.displayName}
                referrerPolicy={authProfile.avatarDataUrl ? undefined : "no-referrer"}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: "50%",
                  objectFit: "cover",
                  border: "2px solid #10b981",
                  flexShrink: 0
                }}
              />
            ) : (
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: "50%",
                  background: "var(--primary)",
                  color: "var(--on-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  fontSize: "1.15rem",
                  flexShrink: 0
                }}
              >
                {authUser
                  ? (authProfile?.displayName || authUser.email || "M").slice(0, 1).toUpperCase()
                  : driverProfile
                    ? driverProfile.driverName.slice(0, 1).toUpperCase()
                    : "M"}
              </div>
            )}
            <div className="grow" style={{ minWidth: 0 }}>
              <div
                className="title-md"
                style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {authUser
                  ? authProfile?.displayName || authUser.displayName || "Marinduque Commuter"
                  : driverProfile
                    ? driverProfile.driverName
                    : "Marinduque Commuter"}
              </div>
              <div
                className="body-sm"
                style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {authUser
                  ? authProfile?.email || authUser.email || ""
                  : driverProfile
                    ? `Registered ${modeLabel(driverProfile.vehicleType)} Operator · #${driverProfile.bodyNumber}`
                    : fil
                      ? "Guest mode · Mag-sign in para sa cloud backup"
                      : "Guest mode · Sign in to back up places & rides"}
              </div>
              <div className="row" style={{ marginTop: 4, gap: 6, flexWrap: "wrap" }}>
                <span className="mode-badge tricycle">
                  {authUser
                    ? `● ${authProfile?.homeBarangay ? `Brgy. ${authProfile.homeBarangay}, ` : ""}${authProfile?.homeMunicipality || "Boac"} · ${(authProfile?.discountType || "regular").toUpperCase()}`
                    : "● MoryonGo Marinduque"}
                </span>
              </div>
            </div>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            {authUser ? (
              <>
                <button
                  type="button"
                  className="outline-btn grow"
                  data-testid="more_account_manage_btn"
                  style={{ minHeight: 34, fontSize: "0.78rem" }}
                  onClick={() => setActiveModal({ type: "auth" })}
                >
                  {fil ? "Account & Profile" : "Manage Account"}
                </button>
                <button
                  type="button"
                  className="crimson-btn"
                  data-testid="more_account_sync_btn"
                  disabled={isSyncing}
                  style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                  onClick={() => void syncCloudData(false)}
                >
                  {isSyncing ? (fil ? "Syncing…" : "Syncing…") : (fil ? "↻ Sync" : "↻ Sync Cloud")}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="crimson-btn"
                data-testid="more_google_signin_btn"
                style={{ minHeight: 36, fontSize: "0.82rem" }}
                onClick={() => setActiveModal({ type: "auth" })}
              >
                {fil ? "🔐 Mag-sign in gamit ang Google" : "🔐 Sign in with Google"}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="scroll-body">
        {isAdmin && (
          <div
            className="moryon-card clickable pad-14"
            data-testid="more_admin_dashboard_card"
            style={{ border: "1.5px solid rgba(179,18,44,0.7)", marginBottom: 12 }}
            onClick={() => openSubScreen("admin_dashboard")}
          >
            <div className="row">
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "var(--primary-soft)",
                  color: "var(--primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.3rem",
                  flexShrink: 0
                }}
              >
                🛡️
              </div>
              <div className="grow">
                <div className="title-md">Admin Dashboard</div>
                <div className="body-sm">
                  {fil ? "Pribadong panel ng administrator." : "Private administrator panel."}
                </div>
              </div>
              <span style={{ color: "var(--primary)", fontSize: "1.2rem" }}>›</span>
            </div>
          </div>
        )}
        <SavedDataSyncBanner context="preferences" />
        <div className="moryon-card pad-14 stack-12" data-testid="more_preferences_card">
          <div className="title-md">Preferences</div>
          {renderPillGroup("THEME", "themeMode", [
            ["system", "System"],
            ["light", "Light"],
            ["dark", "Dark"]
          ])}
          {renderPillGroup("LANGUAGE", "language", [
            ["en", "English"],
            ["fil", "Filipino"]
          ])}
          {renderPillGroup("FARE TYPE", "fareType", [
            ["regular", "Regular"],
            ["discounted", "Student / Senior / PWD"]
          ])}

          <div className="h-divider" />
          <div className="label-xs">COMFORT &amp; READING</div>
          {renderPillGroup("TEXT SIZE", "textSize", [
            ["normal", "Normal"],
            ["large", "Large"],
            ["xlarge", "Extra large"]
          ])}
          <div className="row-between">
            <span style={{ fontSize: "0.9rem" }}>High contrast</span>
            <button
              className={`switch${prefs.highContrast ? " on" : ""}`}
              type="button"
              aria-label="High contrast"
              onClick={() => updatePrefs({ highContrast: !prefs.highContrast })}
            />
          </div>

          <div className="h-divider" />
          <div className="label-xs">COMMUTER NAVIGATION &amp; GPS</div>
          {renderPillGroup("PREFERRED MODE", "preferredMode", [
            ["all", "All"],
            ["jeepney", "Jeepney"],
            ["tricycle", "Tricycle"],
            ["ferry", "Ferry"]
          ])}
          {renderPillGroup("ROUTE PRIORITY", "routePreference", [
            ["fastest", "Fastest"],
            ["cheapest", "Lowest Fare"],
            ["fewer_transfers", "Direct"],
            ["least_walking", "Less Walk"]
          ])}
          {renderPillGroup("MAX WALKING DISTANCE", "maxWalkKm", [
            ["0.8", "0.8 km"],
            ["1.5", "1.5 km"],
            ["2.8", "2.8 km"]
          ])}

          <div className="stack-8">
            <div className="label-xs">FAVORITE MUNICIPALITIES</div>
            <div className="chip-wrap">
              {MUNI_CENTERS.map(([m]) => {
                const active = (prefs.favoriteMunicipalities || []).includes(m);
                return (
                  <button
                    key={m}
                    className={`filter-chip${active ? " active" : ""}`}
                    type="button"
                    onClick={() => toggleFavMuni(m)}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {renderPillGroup("GPS BATTERY PROFILE", "gpsBatteryProfile", [
            ["high_accuracy", "High"],
            ["balanced", "Balanced"],
            ["battery_saver", "Saver"]
          ])}

          <div className="row-between">
            <div>
              <div style={{ fontSize: "0.9rem" }}>Record recent destinations</div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                Planned trips only — never passive GPS
              </div>
            </div>
            <button
              className={`switch${prefs.recordRecentDestinations !== false ? " on" : ""}`}
              type="button"
              aria-label="Record recent destinations"
              onClick={() =>
                updatePrefs({ recordRecentDestinations: !(prefs.recordRecentDestinations !== false) })
              }
            />
          </div>

          <div className="h-divider" />
          <div className="row-between">
            <div className="label-xs">
              {fil ? "NIGHT VISION AT SMART NIGHT MAP" : "NIGHT VISION & SMART NIGHT MAP"}
            </div>
            <button
              type="button"
              className="outline-btn"
              data-testid="more_night_vision_reset_btn"
              style={{ width: "auto", minHeight: 28, padding: "0 10px", fontSize: "0.7rem" }}
              onClick={resetNightPrefs}
            >
              {fil ? "I-reset" : "Reset"}
            </button>
          </div>

          <div className="stack-8">
            <div className="label-xs">{fil ? "NIGHT MAP MODE" : "NIGHT MAP MODE"}</div>
            <div className="pref-pill-group">
              {(
                [
                  ["auto", fil ? "Auto" : "Auto"],
                  ["night", fil ? "Gabi" : "Night"],
                  ["day", fil ? "Araw" : "Day"]
                ] as readonly [NightVisionMode, string][]
              ).map(([val, title]) => (
                <button
                  key={val}
                  data-testid={`more_night_mode_${val}`}
                  className={`pref-pill${nightPrefs.mode === val ? " active" : ""}`}
                  type="button"
                  onClick={() => setNightMode(val)}
                >
                  {title}
                </button>
              ))}
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
              {describeSolarPhase(solarState.phase, fil)} · 🌅 {solarState.sunriseLabelPht} · 🌇{" "}
              {solarState.sunsetLabelPht} PHT (
              {solarState.source === "open_meteo_daily" ? "Open-Meteo" : "NOAA offline"})
            </div>
          </div>

          <div className="row-between">
            <div>
              <div style={{ fontSize: "0.9rem" }}>
                {fil ? "Gamitin ang live sunrise/sunset" : "Use live sunrise & sunset"}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                {fil
                  ? "May offline NOAA fallback kapag walang internet"
                  : "Falls back automatically to offline NOAA solar calculation"}
              </div>
            </div>
            <button
              className={`switch${nightPrefs.useLiveSunriseSunset ? " on" : ""}`}
              type="button"
              aria-label="Use live sunrise and sunset"
              onClick={() =>
                updateNightPrefs({ useLiveSunriseSunset: !nightPrefs.useLiveSunriseSunset })
              }
            />
          </div>

          <div className="row-between">
            <div>
              <div style={{ fontSize: "0.9rem" }}>
                {fil ? "Smart lighting layer" : "Smart lighting layer"}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                {fil
                  ? "Verified streetlights at estimated ambient glow ng barangay"
                  : "Verified streetlights & estimated ambient barangay glow"}
              </div>
            </div>
            <button
              className={`switch${nightPrefs.lightingEnabled ? " on" : ""}`}
              type="button"
              aria-label="Smart lighting layer"
              onClick={() => updateNightPrefs({ lightingEnabled: !nightPrefs.lightingEnabled })}
            />
          </div>

          <div className="stack-8">
            <div className="label-xs">
              {fil ? "LAKAS NG NIGHT ANIMATION" : "NIGHT ANIMATION INTENSITY"}
            </div>
            <div className="pref-pill-group">
              {(
                [
                  ["off", fil ? "Off" : "Off"],
                  ["subtle", fil ? "Pino" : "Subtle"],
                  ["standard", fil ? "Standard" : "Standard"]
                ] as readonly [NightAnimationIntensity, string][]
              ).map(([val, title]) => {
                const isSelected =
                  val === "off"
                    ? !nightPrefs.animationsEnabled || nightPrefs.animationIntensity === "off"
                    : nightPrefs.animationsEnabled && nightPrefs.animationIntensity === val;
                return (
                  <button
                    key={val}
                    className={`pref-pill${isSelected ? " active" : ""}`}
                    type="button"
                    onClick={() =>
                      updateNightPrefs(
                        val === "off"
                          ? { animationsEnabled: false, animationIntensity: "off" }
                          : { animationsEnabled: true, animationIntensity: val }
                      )
                    }
                  >
                    {title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="row-between">
            <div>
              <div style={{ fontSize: "0.9rem" }}>
                {fil ? "Igalang ang Reduced Motion" : "Respect system reduced motion"}
              </div>
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                {fil
                  ? "Walang ambient breathing kapag naka-on sa device"
                  : "Disables breathing glow when OS accessibility requests less motion"}
              </div>
            </div>
            <button
              className={`switch${nightPrefs.respectReducedMotion ? " on" : ""}`}
              type="button"
              aria-label="Respect system reduced motion"
              onClick={() =>
                updateNightPrefs({ respectReducedMotion: !nightPrefs.respectReducedMotion })
              }
            />
          </div>

          <div className="nv-brightness-row">
            <div className="row-between">
              <span style={{ fontSize: "0.88rem" }}>
                {fil ? "Liwanag ng night map" : "Night map brightness"}
              </span>
              <strong style={{ fontSize: "0.82rem", color: "var(--primary)" }}>
                {Math.round(nightPrefs.nightBrightness * 100)}%
              </strong>
            </div>
            <input
              type="range"
              min={75}
              max={130}
              step={5}
              value={Math.round(nightPrefs.nightBrightness * 100)}
              aria-label="Night map brightness"
              data-testid="more_night_brightness_slider"
              onChange={(e) => {
                const pct = Number(e.target.value);
                if (Number.isFinite(pct)) {
                  updateNightPrefs({ nightBrightness: Math.min(1.3, Math.max(0.75, pct / 100)) });
                }
              }}
            />
          </div>

          <div className="h-divider" />

          <div className="stack-10" data-testid="more_morning_atmosphere_section">
            <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="label-xs">
                🌅 {fil ? "AUTOMATIC SUNRISE AT UMAGA" : "AUTOMATIC SUNRISE & MORNING ATMOSPHERE"}
              </div>
              <span className="layer-count-pill">
                {describeMorningStage(morningState.stage, fil)}
              </span>
            </div>
            <div className="label-xs" style={{ color: "var(--ink-soft)", lineHeight: 1.4 }}>
              {fil ? morningState.statusSummaryFil : morningState.statusSummaryEn}
            </div>

            <div className="row-between">
              <div>
                <div style={{ fontSize: "0.9rem" }}>
                  {fil ? "Automatic Sunrise" : "Automatic Sunrise"}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  {fil
                    ? `Banayad na pagliwanag sa umaga (${morningState.activeMunicipality}: ${morningState.activeSunriseLabelPht} PHT)`
                    : `Smooth dawn-to-daylight curve in Auto mode (${morningState.activeMunicipality}: ${morningState.activeSunriseLabelPht} PHT)`}
                </div>
              </div>
              <button
                className={`switch${nightPrefs.autoSunriseEnabled ? " on" : ""}`}
                type="button"
                data-testid="more_auto_sunrise_switch"
                aria-label="Automatic Sunrise"
                onClick={() =>
                  updateNightPrefs({ autoSunriseEnabled: !nightPrefs.autoSunriseEnabled })
                }
              />
            </div>

            {nightPrefs.autoSunriseEnabled && (
              <>
                <div className="row-between">
                  <div>
                    <div style={{ fontSize: "0.88rem" }}>
                      {fil ? "Morning Atmosphere" : "Morning atmosphere"}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {fil
                        ? "Mainit na kulay ng umaga na nakabase sa live weather"
                        : "Weather-adapted dawn & golden morning tint"}
                    </div>
                  </div>
                  <button
                    className={`switch${nightPrefs.morningAtmosphereEnabled ? " on" : ""}`}
                    type="button"
                    data-testid="more_morning_atmosphere_switch"
                    aria-label="Morning atmosphere"
                    onClick={() =>
                      updateNightPrefs({
                        morningAtmosphereEnabled: !nightPrefs.morningAtmosphereEnabled
                      })
                    }
                  />
                </div>

                <div className="row-between">
                  <div>
                    <div style={{ fontSize: "0.88rem" }}>
                      {fil ? "Sunrise Animation" : "Sunrise animation"}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {fil
                        ? "Banayad na liwanag sa silangan (off kapag maulap/maulan)"
                        : "Subtle eastern-horizon glow (auto-muted when overcast/rainy)"}
                    </div>
                  </div>
                  <button
                    className={`switch${nightPrefs.sunriseAnimationEnabled ? " on" : ""}`}
                    type="button"
                    data-testid="more_sunrise_anim_switch"
                    aria-label="Sunrise animation"
                    onClick={() =>
                      updateNightPrefs({
                        sunriseAnimationEnabled: !nightPrefs.sunriseAnimationEnabled
                      })
                    }
                  />
                </div>

                <div className="row-between">
                  <div>
                    <div style={{ fontSize: "0.88rem" }}>
                      {fil ? "Soft Morning Light" : "Soft morning light"}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {fil
                        ? "Malinaw pa rin ang kalsada at mga label"
                        : "Low-glare ambient illumination keeping map labels sharp"}
                    </div>
                  </div>
                  <button
                    className={`switch${nightPrefs.softMorningLightEnabled ? " on" : ""}`}
                    type="button"
                    data-testid="more_soft_morning_light_switch"
                    aria-label="Soft morning light"
                    onClick={() =>
                      updateNightPrefs({
                        softMorningLightEnabled: !nightPrefs.softMorningLightEnabled
                      })
                    }
                  />
                </div>

                <div className="row-between">
                  <div>
                    <div style={{ fontSize: "0.88rem" }}>
                      {fil ? "Morning Mist (Weather-Gated)" : "Morning mist (weather-gated)"}
                    </div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {morningState.mistSupportedByWeather
                        ? fil
                          ? "Suportado ngayon ng live visibility/fog data"
                          : "Supported now by live fog/visibility data"
                        : fil
                          ? "Maaliwalas ngayon · lalabas lang kung fog o visibility ≤ 5 km"
                          : "Clear right now · only shown when fog or visibility ≤ 5 km"}
                    </div>
                  </div>
                  <button
                    className={`switch${nightPrefs.morningMistEnabled ? " on" : ""}`}
                    type="button"
                    data-testid="more_morning_mist_switch"
                    aria-label="Morning mist"
                    onClick={() =>
                      updateNightPrefs({ morningMistEnabled: !nightPrefs.morningMistEnabled })
                    }
                  />
                </div>

                <div className="stack-6">
                  <div className="label-xs">
                    {fil ? "TINDI NG SUNRISE ANIMATION" : "SUNRISE INTENSITY"}
                  </div>
                  <div className="pref-pill-group">
                    {(
                      [
                        ["low", fil ? "Mahina" : "Low"],
                        ["normal", fil ? "Normal" : "Normal"],
                        ["high", fil ? "Mataas" : "High"]
                      ] as readonly [SunriseAnimationIntensity, string][]
                    ).map(([val, title]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`more_sunrise_intensity_${val}`}
                        className={`pref-pill${nightPrefs.sunriseIntensity === val ? " active" : ""}`}
                        onClick={() => updateNightPrefs({ sunriseIntensity: val })}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="stack-6">
                  <div className="label-xs">
                    {fil ? "HABA NG SUNRISE TRANSITION" : "TRANSITION WINDOW"}
                  </div>
                  <div className="pref-pill-group">
                    {(
                      [
                        ["compact", fil ? "Compact 60m" : "Compact 60m"],
                        ["standard", fil ? "Standard 97m" : "Standard 97m"],
                        ["extended", fil ? "Extended 130m" : "Extended 130m"]
                      ] as readonly [SunriseTimingPreset, string][]
                    ).map(([val, title]) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`more_sunrise_timing_${val}`}
                        className={`pref-pill${nightPrefs.sunriseTimingPreset === val ? " active" : ""}`}
                        onClick={() => updateNightPrefs({ sunriseTimingPreset: val })}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(3,105,161,0.48)" }}
          data-testid="more_weather_dashboard_card"
          onClick={() => openSubScreen("weather_dashboard")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(3,105,161,0.14)",
                color: "#0369a1",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.3rem",
                flexShrink: 0
              }}
            >
              {activeCur?.icon || "🌤️"}
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-md">
                  {fil ? "Panahon sa Marinduque" : "Weather Intelligence"}
                </span>
                {activeAlertCount > 0 ? (
                  <span className="status-pill rejected">
                    {activeAlertCount} PAGASA ALERT{activeAlertCount === 1 ? "" : "S"}
                  </span>
                ) : unreadNotificationCount > 0 ? (
                  <span className="status-pill stale">{unreadNotificationCount} NEW</span>
                ) : activeCur?.temperatureC !== null && activeCur?.temperatureC !== undefined ? (
                  <span className="status-pill verified">
                    {Math.round(activeCur.temperatureC)}°C
                  </span>
                ) : null}
              </div>
              <div className="body-sm">
                {activeCur
                  ? `${selectedTarget.municipality}: ${fil ? activeCur.conditionFil : activeCur.conditionEn} · 6-town forecast, RainViewer radar & PAGASA advisories`
                  : "Live 6-municipality forecast, animated weather map, RainViewer radar & PAGASA advisories"}
              </div>
            </div>
            <span style={{ color: "#0369a1", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          data-testid="more_heat_effects_portal_card"
          style={{
            border: "1.5px solid rgba(244,81,30,0.42)",
            background:
              "linear-gradient(135deg, rgba(244,81,30,0.07) 0%, rgba(2,132,199,0.06) 100%)"
          }}
          onClick={() => openSubScreen("heat_effects_portal")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(244,81,30,0.14)",
                color: "#F4511E",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.3rem",
                flexShrink: 0
              }}
            >
              🌡️
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-md">
                  {fil ? "HeatVision at Effects Portal" : "HeatVision & Effects Portal"}
                </span>
                {envPreviewId && <span className="hv-preview-pill">EFFECT PREVIEW</span>}
                {heatVisionPrefs.enabled && activeHeatVisionSample.activeMetricC !== null ? (
                  <span
                    className="status-pill verified"
                    style={{
                      background: activeHeatVisionSample.levelDef
                        ? `${activeHeatVisionSample.levelDef.hexColor}33`
                        : undefined,
                      color: "var(--ink)"
                    }}
                  >
                    {activeHeatVisionSample.activeMetricC.toFixed(1)}°C{" "}
                    {activeHeatVisionSample.levelDef
                      ? `· L${activeHeatVisionSample.levelDef.level}`
                      : ""}
                  </span>
                ) : weatherLayers.animatedEffects ? (
                  <span className="status-pill verified">Effects Auto</span>
                ) : null}
              </div>
              <div className="body-sm">
                {fil
                  ? "Organisadong studio para sa totoong 5-level HeatVision heatmap at 12 environmental effects."
                  : "Dedicated studio for live Open-Meteo 5-level HeatVision thermal map & 12 environmental effects."}
              </div>
            </div>
            <span style={{ color: "#F4511E", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          data-testid="more_smart_ride_card"
          style={{ border: "1.5px solid rgba(179,18,44,0.55)" }}
          onClick={() => openSmartRideWizard()}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "var(--primary-soft)",
                color: "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.3rem",
                flexShrink: 0
              }}
            >
              🧭
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-md">SMART RIDE TRACKING</span>
                {smartRideSession ? (
                  <span className="status-pill active">ACTIVE</span>
                ) : pendingSmartRideCheckpoint ? (
                  <span className="status-pill stale">INTERRUPTED</span>
                ) : (
                  <span className="status-pill verified">GPS + FARE</span>
                )}
              </div>
              <div className="body-sm">
                {smartRideSession
                  ? `${smartRideSession.vehicleType === "jeepney" ? "Jeepney" : "Tricycle"} to ${smartRideSession.destination.name} · ${(smartRideSession.distanceMeters / 1000).toFixed(2)} km`
                  : "Track your jeepney or tricycle journey, automatically calculate your traveled distance, and receive your fare when you reach your destination."}
              </div>
            </div>
            <span style={{ color: "var(--primary)", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          data-testid="more_ride_logs_card"
          style={{ border: "1.5px solid rgba(47,111,78,0.48)" }}
          onClick={() => openSubScreen("ride_logs")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "var(--leaf-soft)",
                color: "var(--leaf)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              📒
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-md">Ride Logs</span>
                <span className="status-pill verified">{rideLogs.length} LOGGED</span>
              </div>
              <div className="body-sm">
                {rideLogs.length > 0
                  ? `${rideLogs.length} saved trip(s) · Historical fares ₱${totalLoggedFares.toFixed(2)} · Routes & GPS trails`
                  : "View previous trips, routes taken & historical fare costs saved on this device"}
              </div>
            </div>
            <span style={{ color: "var(--leaf)", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(13,148,136,0.5)" }}
          onClick={() => openSubScreen("live_dashboard")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "rgba(13,148,136,0.14)",
                color: "#0d9488",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              📡
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6 }}>
                <span className="title-md">Live Transport Dashboard</span>
                <span
                  className={`status-pill ${
                    liveMeter.status === "tracking" || Boolean(smartRideSession) ? "active" : "draft"
                  }`}
                >
                  {liveMeter.status === "tracking" || Boolean(smartRideSession) ? "LIVE" : "READY"}
                </span>
              </div>
              <div className="body-sm">
                Desktop &amp; mobile GPS monitor, trip history, routes &amp; terminals database
              </div>
            </div>
            <span style={{ color: "#0d9488", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(47,111,78,0.5)" }}
          onClick={() => openSubScreen("offline_maps")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "var(--leaf-soft)",
                color: "var(--leaf)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              {isOffline ? "📴" : "🗺️"}
            </div>
            <div className="grow">
              <div className="row" style={{ gap: 6 }}>
                <span className="title-md">Offline Maps &amp; Sync</span>
                <span className={`status-pill ${isOffline ? "stale" : "verified"}`}>
                  {isOffline ? "OFFLINE" : "ONLINE"}
                </span>
              </div>
              <div className="body-sm">
                {downloadedCount}/{OFFLINE_REGIONS_DEF.length} regions cached ·{" "}
                {(totalBytes / (1024 * 1024)).toFixed(1)} MB · Marinduque directory
              </div>
            </div>
            <span style={{ color: "var(--leaf)", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div
          className="moryon-card clickable pad-14"
          style={{ border: "1.5px solid rgba(179,18,44,0.45)" }}
          onClick={() => openSubScreen("driver_portal")}
        >
          <div className="row">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: driverProfile ? "var(--leaf-soft)" : "rgba(179,18,44,0.12)",
                color: driverProfile ? "var(--leaf)" : "var(--primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.25rem",
                flexShrink: 0
              }}
            >
              🪪
            </div>
            <div className="grow">
              <div className="row">
                <span className="title-md">Driver Portal</span>
                {driverProfile ? (
                  <span className={`mode-badge ${driverProfile.vehicleType}`}>
                    {modeLabel(driverProfile.vehicleType)}
                  </span>
                ) : null}
              </div>
              <div className="body-sm">
                {driverProfile
                  ? `Active #${driverProfile.bodyNumber} · ${driverProfile.municipality} · Publish & manage official fares`
                  : "Jeepney, Tricycle & Ferry operators — register to publish official fares"}
              </div>
            </div>
            <span style={{ color: "var(--primary)", fontSize: "1.2rem" }}>›</span>
          </div>
        </div>

        <div className="moryon-card" style={{ overflow: "hidden" }}>
          <button
            className="more-row"
            type="button"
            data-testid="more_fare_calculator_btn"
            onClick={() => setActiveModal({ type: "fare_calculator" })}
          >
            <span className="more-row-icon">🧮</span>
            <div className="grow">
              <div className="title-sm">Fare Calculator</div>
              <div className="body-sm">
                Estimate ride cost from real-time GPS distance, active route &amp; approved rules
              </div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("fare_guide")}>
            <span className="more-row-icon">💳</span>
            <div className="grow">
              <div className="title-sm">Fare guide</div>
              <div className="body-sm">Jeepney, Tricycle &amp; Ferry fares across Marinduque</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_tricycle_fare_matrix_btn"
            onClick={() => openTricycleZonePortal(ILAYA_II_ZONE_ID)}
          >
            <span className="more-row-icon">🛺</span>
            <div className="grow">
              <div className="title-sm">Tricycle Fare Matrix (ILAYA II ZONE)</div>
              <div className="body-sm">Boac, Marinduque · Official regular &amp; Senior Citizen/PWD Student fares</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_seaside_zone_btn"
            onClick={() => openTricycleZonePortal(SEASIDE_ZONE_ID)}
          >
            <span className="more-row-icon">🌊</span>
            <div className="grow">
              <div className="title-sm">SEASIDE ZONE Fare Matrix</div>
              <div className="body-sm">Boac, Marinduque · 16 destinations · Interactive Map &amp; Matrix</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_ilaya_i_zone_btn"
            onClick={() => openTricycleZonePortal(ILAYA_I_ZONE_ID)}
          >
            <span className="more-row-icon">⛰️</span>
            <div className="grow">
              <div className="title-sm">ILAYA I ZONE Fare Matrix</div>
              <div className="body-sm">Boac, Marinduque · 19 destinations · Interactive Map &amp; Matrix</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_riverside_zone_btn"
            onClick={() => openTricycleZonePortal(RIVERSIDE_ZONE_ID)}
          >
            <span className="more-row-icon">🏞️</span>
            <div className="grow">
              <div className="title-sm">RIVERSIDE ZONE Fare Matrix</div>
              <div className="body-sm">Boac, Marinduque · 23 destinations · Interactive Map &amp; Matrix</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_poblacion_zone_btn"
            onClick={() => openTricycleZonePortal(POBLACION_ZONE_ID)}
          >
            <span className="more-row-icon">🏛️</span>
            <div className="grow">
              <div className="title-sm">POBLACION ZONE Fare Matrix</div>
              <div className="body-sm">Boac, Marinduque · 4 entries (8 mapped stops) · Interactive Map &amp; Matrix</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_special_zone_i_btn"
            onClick={() => openTricycleZonePortal(SPECIAL_ZONE_I_ID)}
          >
            <span className="more-row-icon">★</span>
            <div className="grow">
              <div className="title-sm">SPECIAL ZONE I Fare Matrix (Cawit Crossing)</div>
              <div className="body-sm">Boac, Marinduque · Origin: Cawit Crossing · 9 verified destinations &amp; routes</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button
            className="more-row"
            type="button"
            data-testid="more_special_zone_ii_btn"
            onClick={() => openTricycleZonePortal(SPECIAL_ZONE_II_ID)}
          >
            <span className="more-row-icon">⇄</span>
            <div className="grow">
              <div className="title-sm">SPECIAL ZONE II Fare Matrix (Bayan ↔ Mansiwat)</div>
              <div className="body-sm">Boac, Marinduque · 2 directional fares (₱33.00 / ₱23.00) &amp; mapped routes</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("sani")}>
            <span className="more-row-icon">🤖</span>
            <div className="grow">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="title-sm">SANI assistant</span>
                <span
                  className="status-pill"
                  style={{
                    fontSize: "0.62rem",
                    background: "rgba(251,191,36,0.18)",
                    color: "#92400e",
                    border: "1px solid rgba(180,83,9,0.28)"
                  }}
                >
                  Coming soon
                </span>
              </div>
              <div className="body-sm">In maintenance · Lalabas sa susunod na update (v2.9)</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("report_ride")}>
            <span className="more-row-icon">⚠️</span>
            <div className="grow">
              <div className="title-sm">Report a ride</div>
              <div className="body-sm">Overcharging, harassment, or reckless Jeepney/Tricycle driving</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("report_issue")}>
            <span className="more-row-icon">🗺️</span>
            <div className="grow">
              <div className="title-sm">Report a route issue</div>
              <div className="body-sm">Missing Jeepney route, wrong stop, or app issue</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
        </div>

        <div className="moryon-card" style={{ overflow: "hidden" }}>
          <button
            className="more-row"
            type="button"
            data-testid="more_open_welcome_guide_btn"
            onClick={() => setActiveModal({ type: "welcome_guide" })}
          >
            <span className="more-row-icon">📘</span>
            <div className="grow">
              <div className="title-sm">Mga Poster at Gabay (Tagalog)</div>
              <div className="body-sm" style={{ fontSize: "0.72rem" }}>
                Welcome posters, starting point, profile photo at privacy guide
              </div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "about")}>
            <span className="more-row-icon">ℹ️</span>
            <div className="grow">
              <div className="title-sm">About MoryonGo</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "guidelines")}>
            <span className="more-row-icon">💬</span>
            <div className="grow">
              <div className="title-sm">Community guidelines</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "privacy")}>
            <span className="more-row-icon">🛡️</span>
            <div className="grow">
              <div className="title-sm">Privacy &amp; Terms</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
          <div className="h-divider" />
          <button className="more-row" type="button" onClick={() => openSubScreen("info", "support")}>
            <span className="more-row-icon">❓</span>
            <div className="grow">
              <div className="title-sm">Support &amp; Contact</div>
            </div>
            <span style={{ color: "var(--ink-soft)" }}>›</span>
          </button>
        </div>

        <button
          type="button"
          className="moryon-card pad-12 row"
          data-testid="more_developer_credit"
          onClick={() => openSubScreen("info", "about")}
          style={{
            width: "100%",
            gap: 12,
            alignItems: "center",
            textAlign: "left",
            cursor: "pointer"
          }}
        >
          <img
            src="/assets/aistudio/IMG_20240729_165704_8e3c819d.png"
            alt="Lemuel Benjamin O. Malate"
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              objectFit: "cover",
              objectPosition: "top center",
              background: "var(--surface-2)",
              border: "2px solid var(--primary)",
              flexShrink: 0
            }}
          />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="label-xs" style={{ color: "var(--primary)" }}>
              Developed by
            </div>
            <div className="title-sm">Lemuel Benjamin O. Malate</div>
          </div>
          <span style={{ color: "var(--ink-soft)" }}>›</span>
        </button>

        <p className="body-sm" style={{ textAlign: "center", padding: "8px 0" }}>
          MoryonGo Version 2.9 (8) · Built for Marinduque commuters
          <br />
          Developed by Lemuel Benjamin O. Malate
          <br />
          Barangay &amp; road data © OpenStreetMap contributors
        </p>
      </div>
    </>
  );
};
