import React, { useEffect, useMemo, useRef, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { TricycleFareAdminPanel } from "../../components/fare/TricycleFareAdminPanel";
import { NightMapAdminPanel } from "../../components/night/NightMapAdminPanel";
import { SmartRideFareAdminPanel } from "../../components/smart-ride/SmartRideFareAdminPanel";
import { WeatherAdminPanel } from "../../components/weather/WeatherAdminPanel";
import {
  MANIWAYA_ISLAND,
  MARINDUQUE_COASTLINE,
  MUNI_CENTERS,
  VERIFICATION_STATUSES,
  audienceLabel,
  getPlaceCategoryDef,
  modeLabel,
  placeStatusLabel,
  statusLabel
} from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import type { AllowedOrAllMode, VerificationStatus } from "../../types/moryon";
import { formatPeso } from "../../utils/geoMath";
import {
  calculateLocationAccuracy,
  deriveCanonicalSessionState,
  formatCompassDirection,
  segmentJourneyPath,
  validateCoordinate
} from "../../utils/gpsEngine";
import type { CanonicalSessionState } from "../../utils/gpsEngine";

type DashTab =
  | "vehicles"
  | "trips"
  | "admin"
  | "fare_matrix"
  | "smart_ride_fares"
  | "places_qa"
  | "weather_admin"
  | "night_map"
  | "audit";
type DerivedSessionState = CanonicalSessionState;

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}m ${ss}s`;
}

export const LiveDashboardScreen: React.FC = () => {
  const {
    goBackFromSub,
    routes,
    mergedRoutes,
    terminalsAndPorts,
    mergedPlaces,
    adminPlaces,
    placeCorrections,
    auditLogs,
    liveMeter,
    smartRideSession,
    liveMonitorSessions,
    userLiveTelemetry,
    monitorRole,
    setMonitorRole,
    trackingHistory,
    recordedGpsTrips,
    purgeExpiredTrackingHistory,
    deleteTrackingHistoryRecord,
    deleteRecordedGpsTrip,
    setReplayedTripId,
    setActiveModal,
    openSmartRideWizard,
    locateUserOnMap,
    navigateTab,
    focusGeoPointOnMap,
    updateRouteVerification,
    deleteAdminRoute,
    deleteAdminTerminal,
    deleteAdminPlace,
    deduplicateAdminPlaces,
    resolvePlaceCorrection,
    isOffline,
    gpsPermissionState,
    isNativeAndroidGps,
    prefs,
    showToast
  } = useMoryon();

  const [dashTab, setDashTab] = useState<DashTab>("vehicles");
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState<AllowedOrAllMode>("all");
  const [muniFilter, setMuniFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState<"all" | VerificationStatus>("all");
  const [liveStatusFilter, setLiveStatusFilter] = useState<"all" | DerivedSessionState>("all");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isDesktopWide, setIsDesktopWide] = useState<boolean>(
    typeof window !== "undefined" ? window.innerWidth >= 860 : false
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsDesktopWide(window.innerWidth >= 860);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Live 1-second clock so elapsed times, fix ages, and stale/disconnected transitions stay accurate
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isMonitor = monitorRole === "authorized_monitor";
  const q = search.trim().toLowerCase();

  const filteredLiveSessions = useMemo(() => {
    return liveMonitorSessions.filter((s) => {
      const st = deriveCanonicalSessionState(s, nowMs);
      if (liveStatusFilter !== "all" && st !== liveStatusFilter) return false;
      if (modeFilter !== "all" && s.vehicleType !== modeFilter) return false;
      if (muniFilter !== "All" && (s.municipality || "Boac") !== muniFilter) return false;
      if (
        q &&
        !(s.displayName || "").toLowerCase().includes(q) &&
        !(s.originName || "").toLowerCase().includes(q) &&
        !(s.destinationName || "").toLowerCase().includes(q) &&
        !(s.municipality || "").toLowerCase().includes(q) &&
        !(s.areaLabel || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [liveMonitorSessions, liveStatusFilter, modeFilter, muniFilter, q, nowMs]);

  const activeLiveCount = useMemo(
    () => liveMonitorSessions.filter((s) => deriveCanonicalSessionState(s, nowMs) === "active").length,
    [liveMonitorSessions, nowMs]
  );

  const selectedSession = useMemo(() => {
    return (
      filteredLiveSessions.find((s) => s.sessionId === selectedSessionId) ||
      liveMonitorSessions.find((s) => s.sessionId === selectedSessionId) ||
      filteredLiveSessions[0] ||
      null
    );
  }, [filteredLiveSessions, liveMonitorSessions, selectedSessionId]);

  const filteredRoutes = useMemo(() => {
    return mergedRoutes.filter((r) => {
      if (modeFilter !== "all" && r.mode !== modeFilter) return false;
      if (muniFilter !== "All" && (r.municipality || "Boac") !== muniFilter) return false;
      if (statusFilter !== "all" && (r.verificationStatus || "verified") !== statusFilter)
        return false;
      if (q && !r.name.toLowerCase().includes(q) && !(r.code || "").toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [mergedRoutes, modeFilter, muniFilter, statusFilter, q]);

  const filteredTerminals = useMemo(() => {
    return terminalsAndPorts.filter((t) => {
      if (modeFilter !== "all" && t.mode !== modeFilter) return false;
      if (muniFilter !== "All" && t.municipality !== muniFilter) return false;
      if (statusFilter !== "all" && (t.verificationStatus || "verified") !== statusFilter)
        return false;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !(t.municipality || "").toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [terminalsAndPorts, modeFilter, muniFilter, statusFilter, q]);

  const filteredTrips = useMemo(() => {
    return recordedGpsTrips.filter((t) => {
      if (modeFilter !== "all" && t.mode !== modeFilter) return false;
      if (
        q &&
        !(t.originLabel || "").toLowerCase().includes(q) &&
        !(t.destinationLabel || "").toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [recordedGpsTrips, modeFilter, q]);

  const filteredHistory = useMemo(() => {
    return trackingHistory.filter((h) => {
      if (modeFilter !== "all" && h.vehicleType !== modeFilter) return false;
      if (muniFilter !== "All" && (h.municipality || "Boac") !== muniFilter) return false;
      if (
        q &&
        !(h.originName || "").toLowerCase().includes(q) &&
        !(h.destinationName || "").toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [trackingHistory, modeFilter, muniFilter, q]);

  const expiredHistoryCount = useMemo(
    () =>
      trackingHistory.filter(
        (h) => h.retentionExpiresAtMs && h.retentionExpiresAtMs > 0 && nowMs > h.retentionExpiresAtMs
      ).length,
    [trackingHistory, nowMs]
  );

  const pendingCorrections = useMemo(
    () => placeCorrections.filter((c) => c.status === "pending"),
    [placeCorrections]
  );

  // Draw live monitoring island map canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || canvas.clientWidth || 480));
      const h = Math.max(180, Math.round(rect.height || canvas.clientHeight || 220));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const sysDark =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark =
        prefs.themeMode === "dark" || (prefs.themeMode === "system" && sysDark);

      ctx.fillStyle = isDark ? "#0D1A26" : "#DCEEF5";
      ctx.fillRect(0, 0, w, h);

      const minLat = 13.16;
      const maxLat = 13.58;
      const minLng = 121.74;
      const maxLng = 122.19;
      const padX = 24;
      const padY = 18;
      const toXY = (lng: number, lat: number): [number, number] => [
        padX + ((lng - minLng) / (maxLng - minLng)) * (w - padX * 2),
        padY + ((maxLat - lat) / (maxLat - minLat)) * (h - padY * 2)
      ];

      const drawMiniPoly = (ring: [number, number][]) => {
        if (!ring || ring.length < 3) return;
        ctx.save();
        ctx.beginPath();
        ring.forEach(([lo, la], i) => {
          const [x, y] = toXY(lo, la);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = isDark ? "#1C2E24" : "#F3EFE1";
        ctx.fill();
        ctx.strokeStyle = isDark ? "#335444" : "#9E957F";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      };
      drawMiniPoly(MARINDUQUE_COASTLINE);
      drawMiniPoly(MANIWAYA_ISLAND);

      // Draw Marinduque highway routes via r.coords
      for (const r of routes) {
        if (!r.coords || r.coords.length < 2) continue;
        ctx.save();
        ctx.beginPath();
        r.coords.forEach(([lo, la], i) => {
          const [x, y] = toXY(lo, la);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = (r.color || "#B3122C") + "66";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // Draw 6 municipality labels
      ctx.save();
      ctx.font = "700 10px -apple-system, sans-serif";
      ctx.textAlign = "center";
      for (const [mName, mLat, mLng] of MUNI_CENTERS) {
        const [mx, my] = toXY(mLng, mLat);
        ctx.fillStyle = isDark ? "rgba(230,235,240,0.65)" : "rgba(48,38,29,0.68)";
        ctx.fillText(mName, mx, my + 3);
      }
      ctx.restore();

      // Gap-aware active GPS trail (Smart Ride or legacy Live Meter)
      const activeTrailPoints =
        smartRideSession && smartRideSession.points.length >= 2
          ? smartRideSession.points
          : liveMeter.points;
      if (activeTrailPoints.length >= 2) {
        const { segments, gaps } = segmentJourneyPath(activeTrailPoints);
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (gaps.length > 0) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = isDark ? "rgba(251,191,36,0.78)" : "rgba(180,83,9,0.72)";
          ctx.lineWidth = 1.8;
          for (const g of gaps) {
            const [gx1, gy1] = toXY(g.from.lng, g.from.lat);
            const [gx2, gy2] = toXY(g.to.lng, g.to.lat);
            ctx.beginPath();
            ctx.moveTo(gx1, gy1);
            ctx.lineTo(gx2, gy2);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
        ctx.strokeStyle = "#0D9488";
        ctx.lineWidth = 2.6;
        for (const seg of segments) {
          if (seg.length < 2) continue;
          ctx.beginPath();
          seg.forEach((p, idx) => {
            const [tx, ty] = toXY(p.lng, p.lat);
            if (idx === 0) ctx.moveTo(tx, ty);
            else ctx.lineTo(tx, ty);
          });
          ctx.stroke();
        }
        ctx.restore();
      }

      // Deduplicated live sessions (strictly validated WGS84 coords)
      const drawNow = Date.now();
      for (const s of liveMonitorSessions) {
        if (!validateCoordinate(s.latitude, s.longitude).valid) continue;
        const st = deriveCanonicalSessionState(s, drawNow);
        const accInfo = calculateLocationAccuracy(s.accuracy);
        const [sx, sy] = toXY(s.longitude, s.latitude);
        const isSel = selectedSession?.sessionId === s.sessionId;
        const col =
          st === "paused"
            ? "#D97706"
            : st === "ended"
              ? "#475569"
              : st === "stale" || st === "disconnected"
                ? "#6B7280"
                : s.outsideOperatingArea
                  ? "#DC2626"
                  : accInfo.color;
        ctx.save();
        if (st === "active" && typeof s.accuracy === "number" && s.accuracy > 0) {
          const accR = Math.max(9, Math.min(22, 8 + s.accuracy / 12));
          ctx.beginPath();
          ctx.arc(sx, sy, accR, 0, Math.PI * 2);
          ctx.globalAlpha = 0.18;
          ctx.fillStyle = col;
          ctx.fill();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = col;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        if (isSel) {
          ctx.beginPath();
          ctx.arc(sx, sy, 14, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(179,18,44,0.22)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(sx, sy, isSel ? 7.5 : 6, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = "700 10px -apple-system, sans-serif";
        ctx.fillStyle = isDark ? "#F7ECDB" : "#1D1611";
        ctx.textAlign = "left";
        ctx.fillText(s.displayName.slice(0, 18), sx + 9, sy + 3.5);
        ctx.restore();
      }
    };

    const raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [routes, liveMeter.points, smartRideSession, liveMonitorSessions, selectedSession, prefs.themeMode, isDesktopWide, nowMs]);

  const hasActiveLiveTracking = liveMeter.status !== "idle" || Boolean(smartRideSession);

  const vehiclesBlock = (
    <>
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between">
          <div>
            <div className="title-md">Live Monitoring Map</div>
            <div className="body-sm">
              Real consenting GPS coordinates across Marinduque · {filteredLiveSessions.length} matching session
              {filteredLiveSessions.length === 1 ? "" : "s"}
            </div>
          </div>
          <button
            className="crimson-btn"
            type="button"
            data-testid="dashboard_start_live_tracking_btn"
            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
            onClick={() => {
              if (!hasActiveLiveTracking) {
                openSmartRideWizard();
              } else {
                const focusLat =
                  smartRideSession?.displayLocation?.lat ??
                  selectedSession?.latitude ??
                  liveMeter.displayLocation?.lat ??
                  userLiveTelemetry.displayLocation?.lat ??
                  null;
                const focusLng =
                  smartRideSession?.displayLocation?.lng ??
                  selectedSession?.longitude ??
                  liveMeter.displayLocation?.lng ??
                  userLiveTelemetry.displayLocation?.lng ??
                  null;
                if (typeof focusLat === "number" && typeof focusLng === "number") {
                  focusGeoPointOnMap(focusLat, focusLng, 15.2);
                } else {
                  navigateTab("map");
                  locateUserOnMap({ openSmartRide: false });
                }
              }
            }}
          >
            {!hasActiveLiveTracking ? "Start Live Tracking" : "Open Full Map"}
          </button>
        </div>

        <div className="dash-live-map-wrap">
          <canvas ref={canvasRef} className="dash-live-map-canvas" />
        </div>

        <div className="chip-scroll">
          {(
            [
              ["all", "All Status"],
              ["active", "Active"],
              ["paused", "Paused"],
              ["ended", "Ended"],
              ["stale", "Stale"],
              ["disconnected", "Disconnected"]
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              className={`filter-chip${liveStatusFilter === k ? " active" : ""}`}
              type="button"
              onClick={() => setLiveStatusFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="moryon-card pad-14 stack-10">
        <div className="row-between">
          <div>
            <div className="title-md">Live Tracking Sessions ({filteredLiveSessions.length})</div>
            <div className="body-sm">
              Real device GPS fixes only · Zero fake or simulated markers
            </div>
          </div>
          <span className="label-xs" style={{ color: "#0d9488" }}>
            {liveMeter.syncWritesCount} writes · {liveMeter.queuedOfflineUpdates} queued
          </span>
        </div>

        {filteredLiveSessions.length === 0 ? (
          <div
            style={{
              borderRadius: 12,
              background: "var(--surface-2)",
              padding: 16,
              textAlign: "center"
            }}
          >
            <div className="title-sm">No matching live GPS tracking sessions</div>
            <p className="body-sm" style={{ marginTop: 4 }}>
              Start Live Tracking on the Map tab with explicit consent to monitor real GPS sessions here.
            </p>
          </div>
        ) : (
          filteredLiveSessions.map((s) => {
            const st = deriveCanonicalSessionState(s, nowMs);
            const accInfo = calculateLocationAccuracy(s.accuracy);
            const isSel = selectedSession?.sessionId === s.sessionId;
            return (
              <div
                key={s.sessionId}
                className={`dash-session-row${isSel ? " selected" : ""}`}
                onClick={() => setSelectedSessionId(s.sessionId)}
              >
                <div className="row-between">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className={`mode-badge ${s.vehicleType}`}>
                      {modeLabel(s.vehicleType)}
                    </span>
                    <span
                      className={`status-pill ${
                        st === "active" ? "active" : st === "paused" || st === "stale" ? "stale" : "draft"
                      }`}
                    >
                      {st.toUpperCase()}
                    </span>
                    <span className={`gps-quality-badge ${accInfo.tier}`}>
                      {accInfo.meters !== null ? `${accInfo.formattedMeters} · ${accInfo.label}` : "Acc N/A"}
                    </span>
                    <span className="label-xs">
                      {s.sharingEnabled ? audienceLabel(s.allowedAudience) : "Private"}
                    </span>
                  </div>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{
                      width: "auto",
                      minHeight: 30,
                      padding: "0 10px",
                      fontSize: "0.75rem"
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!validateCoordinate(s.latitude, s.longitude).valid) {
                        showToast("Session coordinates are invalid");
                        return;
                      }
                      focusGeoPointOnMap(s.latitude, s.longitude, 15.6);
                    }}
                  >
                    Zoom
                  </button>
                </div>
                <div className="title-sm" style={{ marginTop: 4 }}>
                  {s.displayName}
                </div>
                <div className="body-sm">
                  {s.originName || "GPS Start"} → {s.destinationName || "In transit"} ·{" "}
                  {Number(s.distanceKm || 0).toFixed(2)} km
                </div>
                <div className="body-sm">
                  {s.latitude.toFixed(5)}°N, {s.longitude.toFixed(5)}°E ·{" "}
                  {accInfo.meters !== null ? accInfo.formattedMeters : "Accuracy unavailable"} ·{" "}
                  {typeof s.speed === "number"
                    ? `${s.speed.toFixed(1)} km/h`
                    : "Speed unavailable"}
                  {s.areaLabel ? ` · ${s.areaLabel}` : ""}
                </div>
              </div>
            );
          })
        )}
      </div>

      {selectedSession ? (
        (() => {
          const st = deriveCanonicalSessionState(selectedSession, nowMs);
          const accInfo = calculateLocationAccuracy(selectedSession.accuracy);
          const compass = formatCompassDirection(selectedSession.heading);
          const hasRawDiff =
            typeof selectedSession.rawLatitude === "number" &&
            typeof selectedSession.rawLongitude === "number" &&
            (Math.abs(selectedSession.rawLatitude - selectedSession.latitude) > 0.000005 ||
              Math.abs(selectedSession.rawLongitude - selectedSession.longitude) > 0.000005);
          const fixAgeSec = selectedSession.lastUpdatedAtMs
            ? Math.max(0, Math.round((nowMs - selectedSession.lastUpdatedAtMs) / 1000))
            : null;
          const speedSrc =
            selectedSession.speedSource === "gps"
              ? "GPS"
              : selectedSession.speedSource === "calculated"
                ? "Est."
                : null;
          const elapsedSec = selectedSession.startedAtMs
            ? Math.max(
                0,
                Math.round(
                  ((st === "ended" ? selectedSession.lastUpdatedAtMs : nowMs) -
                    selectedSession.startedAtMs) /
                    1000
                )
              )
            : 0;
          return (
            <div
              className="moryon-card pad-14 stack-10"
              style={{ borderColor: "rgba(13,148,136,0.45)" }}
            >
              <div className="row-between">
                <div>
                  <div className="label-xs" style={{ color: "#0d9488" }}>
                    SESSION DETAILS INSPECTOR
                  </div>
                  <div className="title-md">{selectedSession.displayName}</div>
                </div>
                <span
                  className={`status-pill ${
                    st === "active" ? "active" : st === "paused" ? "stale" : "draft"
                  }`}
                >
                  {st.toUpperCase()}
                </span>
              </div>
              {selectedSession.outsideOperatingArea && (
                <div className="gps-warning-box danger">
                  Coordinates are outside Marinduque operating bounds. Raw WGS84 position preserved without relocation.
                </div>
              )}
              <div className="dash-kv">
                <div>
                  <div className="label-xs">COORDINATES (WGS84 · EPSG:4326)</div>
                  <div className="body-sm">
                    {selectedSession.latitude.toFixed(6)}, {selectedSession.longitude.toFixed(6)}
                    {hasRawDiff &&
                      typeof selectedSession.rawLatitude === "number" &&
                      typeof selectedSession.rawLongitude === "number" && (
                        <div style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
                          Raw: {selectedSession.rawLatitude.toFixed(6)},{" "}
                          {selectedSession.rawLongitude.toFixed(6)}
                        </div>
                      )}
                  </div>
                </div>
                <div>
                  <div className="label-xs">GPS QUALITY &amp; ACCURACY</div>
                  <div className="body-sm">
                    <span className={`gps-quality-badge ${accInfo.tier}`}>
                      {accInfo.meters !== null
                        ? `${accInfo.formattedMeters} · ${accInfo.label}`
                        : "Accuracy unavailable"}
                    </span>
                    {selectedSession.qualityStatus ? ` · ${selectedSession.qualityStatus}` : ""}
                  </div>
                </div>
                <div>
                  <div className="label-xs">AREA CONTEXT</div>
                  <div className="body-sm">
                    {selectedSession.areaLabel ||
                      selectedSession.municipality ||
                      "Location area unavailable"}
                  </div>
                </div>
                <div>
                  <div className="label-xs">SHARING SCOPE</div>
                  <div className="body-sm">
                    {selectedSession.sharingEnabled
                      ? audienceLabel(selectedSession.allowedAudience)
                      : "Private Only (Sharing Off)"}
                  </div>
                </div>
                <div>
                  <div className="label-xs">START TIME</div>
                  <div className="body-sm">
                    {selectedSession.startedAtMs
                      ? new Date(selectedSession.startedAtMs).toLocaleTimeString()
                      : "Unavailable"}
                  </div>
                </div>
                <div>
                  <div className="label-xs">LAST UPDATE</div>
                  <div className="body-sm">
                    {selectedSession.lastUpdatedAtMs
                      ? `${new Date(selectedSession.lastUpdatedAtMs).toLocaleTimeString()}${
                          fixAgeSec !== null ? ` (${fixAgeSec}s ago)` : ""
                        }`
                      : "Unavailable"}
                  </div>
                </div>
                <div>
                  <div className="label-xs">ELAPSED DURATION</div>
                  <div className="body-sm">{formatDuration(elapsedSec)}</div>
                </div>
                <div>
                  <div className="label-xs">DISTANCE</div>
                  <div className="body-sm">
                    {Number(selectedSession.distanceKm || 0).toFixed(2)} km (
                    {selectedSession.pointCount || 0} pts)
                  </div>
                </div>
                <div>
                  <div className="label-xs">SPEED / AVG / HEADING</div>
                  <div className="body-sm">
                    {typeof selectedSession.speed === "number"
                      ? `${selectedSession.speed.toFixed(1)} km/h${speedSrc ? ` (${speedSrc})` : ""}`
                      : "Unavailable"}
                    {typeof selectedSession.avgSpeed === "number"
                      ? ` · Avg ${selectedSession.avgSpeed.toFixed(1)}`
                      : ""}{" "}
                    ·{" "}
                    {typeof selectedSession.heading === "number"
                      ? `${compass ? `${compass} ` : ""}${Math.round(selectedSession.heading)}°`
                      : "Heading unavailable"}
                  </div>
                </div>
                <div>
                  <div className="label-xs">SYNC / TELEMETRY</div>
                  <div className="body-sm">
                    {typeof selectedSession.sequenceNumber === "number"
                      ? `Seq #${selectedSession.sequenceNumber}`
                      : "Seq —"}
                    {selectedSession.provider ? ` · ${selectedSession.provider}` : ""}
                    {typeof selectedSession.altitude === "number"
                      ? ` · Alt ${Math.round(selectedSession.altitude)} m`
                      : ""}
                    {` · Gaps ${selectedSession.gapCount ?? 0} · Jumps ${selectedSession.rejectedJumpCount ?? 0}`}
                  </div>
                </div>
                <div>
                  <div className="label-xs">ORIGIN → DESTINATION</div>
                  <div className="body-sm">
                    {selectedSession.originName || "GPS Origin"} →{" "}
                    {selectedSession.destinationName || "In transit"}
                  </div>
                </div>
                <div>
                  <div className="label-xs">NETWORK / PERMISSION</div>
                  <div className="body-sm">
                    {isOffline ? "Offline" : "Online"} · Perm:{" "}
                    {gpsPermissionState === "granted"
                      ? "Granted"
                      : gpsPermissionState === "denied"
                        ? "Denied"
                        : gpsPermissionState === "prompt"
                          ? "Prompt"
                          : "Unknown"}
                  </div>
                </div>
              </div>
              <button
                className="crimson-btn"
                type="button"
                style={{ minHeight: 38 }}
                onClick={() => {
                  if (!validateCoordinate(selectedSession.latitude, selectedSession.longitude).valid) {
                    showToast("Session coordinates are invalid");
                    return;
                  }
                  focusGeoPointOnMap(selectedSession.latitude, selectedSession.longitude, 15.6);
                }}
              >
                Zoom to Session on Full Map
              </button>
            </div>
          );
        })()
      ) : null}

      <div className="moryon-card pad-14 stack-6">
        <div className="title-sm">Usage &amp; Sync Guardrails</div>
        <p className="body-sm">
          Adaptive GPS throttling adjusts automatically (3s moving / 12s stationary / 20s low-battery) with duplicate-coordinate suppression, offline buffering, and automatic 30-day history expiration to manage backend read/write quotas responsibly.
        </p>
      </div>
    </>
  );

  const tripsBlock = (
    <>
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between">
          <div>
            <div className="title-md">Secure Journey History ({filteredHistory.length})</div>
            <div className="body-sm">
              30-day automatic retention · Owner-only access &amp; deletion
            </div>
          </div>
          {expiredHistoryCount > 0 ? (
            <button
              className="outline-btn"
              type="button"
              style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
              onClick={purgeExpiredTrackingHistory}
            >
              Purge Expired ({expiredHistoryCount})
            </button>
          ) : null}
        </div>
        {filteredHistory.length === 0 ? (
          <div className="body-sm">
            No completed journeys saved yet. End a Live Tracking session to store its journey summary and sampled path here.
          </div>
        ) : (
          filteredHistory.map((h) => (
            <div
              key={h.sessionId}
              style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px" }}
              className="stack-8"
            >
              <div className="row-between">
                <div className="row" style={{ gap: 6 }}>
                  <span className={`mode-badge ${h.vehicleType}`}>
                    {modeLabel(h.vehicleType)}
                  </span>
                  <span className={`status-pill ${h.distanceReliable ? "verified" : "draft"}`}>
                    {h.distanceReliable ? "Verified GPS" : "Unverified GPS"}
                  </span>
                </div>
                <span className="body-sm">
                  {Number(h.distanceKm || 0).toFixed(2)} km · {formatDuration(h.durationSeconds)}
                </span>
              </div>
              <div className="title-sm">
                {h.originName} → {h.destinationName}
              </div>
              <div className="body-sm">
                {new Date(h.endedAtMs || h.startedAtMs).toLocaleString()} · {h.pointCount || 0} GPS pts
                {typeof h.avgSpeedKmh === "number" ? ` · Avg ${h.avgSpeedKmh.toFixed(1)} km/h` : ""}
                {typeof h.medianAccuracyM === "number" ? ` · Med ±${Math.round(h.medianAccuracyM)} m` : ""}
                {typeof h.gapCount === "number" && h.gapCount > 0
                  ? ` · ${h.gapCount} gap${h.gapCount === 1 ? "" : "s"}`
                  : ""}{" "}
                · Expires{" "}
                {h.retentionExpiresAtMs
                  ? new Date(h.retentionExpiresAtMs).toLocaleDateString()
                  : "in 30 days"}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  className="outline-btn"
                  type="button"
                  style={{ minHeight: 36 }}
                  disabled={!(h.sampledPath && h.sampledPath.length >= 2)}
                  onClick={() => {
                    const first = h.sampledPath?.[0];
                    setReplayedTripId(h.sessionId);
                    if (first) {
                      focusGeoPointOnMap(first.lat, first.lng, 14.5);
                    } else {
                      showToast("No GPS trail points saved for this journey");
                    }
                  }}
                >
                  Replay Journey Trail
                </button>
                <button
                  className="outline-btn danger"
                  type="button"
                  style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                  onClick={() => deleteTrackingHistoryRecord(h.sessionId)}
                  aria-label="Delete journey record"
                >
                  🗑️
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="moryon-card pad-14 stack-10">
        <div className="title-md">Recorded GPS Fare Meter Trips ({filteredTrips.length})</div>
        {filteredTrips.length === 0 ? (
          <div className="body-sm">
            No recorded GPS fare meter trips yet. Use the Live GPS Meter on the Map tab to record distance, fare, and GPS trails.
          </div>
        ) : (
          filteredTrips.map((tr) => (
            <div
              key={tr.id}
              style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px" }}
              className="stack-8"
            >
              <div className="row-between">
                <div className="row" style={{ gap: 6 }}>
                  <span className={`mode-badge ${tr.mode}`}>{modeLabel(tr.mode)}</span>
                  <strong style={{ color: "#0d9488" }}>{formatPeso(tr.farePhp)}</strong>
                </div>
                <span className="body-sm">
                  {tr.distanceKm.toFixed(2)} km · {tr.points.length} pts
                </span>
              </div>
              <div className="title-sm">
                {tr.originLabel} → {tr.destinationLabel}
              </div>
              <div className="body-sm">{new Date(tr.endedAtMs || tr.startedAtMs).toLocaleString()}</div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  className="outline-btn"
                  type="button"
                  style={{ minHeight: 36 }}
                  onClick={() => {
                    setReplayedTripId(tr.id);
                    const first = tr.points[0];
                    if (first) focusGeoPointOnMap(first.lat, first.lng, 14.8);
                  }}
                >
                  View Trail on Map
                </button>
                <button
                  className="outline-btn danger"
                  type="button"
                  style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                  onClick={() => deleteRecordedGpsTrip(tr.id)}
                  aria-label="Delete recorded GPS trip"
                >
                  🗑️
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );

  const adminDbBlock = (
    <div className="moryon-card pad-14 stack-10">
      <div className="row-between">
        <div>
          <div className="title-md">Admin Transport Database</div>
          <div className="body-sm">
            Strict modes: Jeepney, Tricycle &amp; Ferry · Verification workflow enabled
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            className="crimson-btn"
            type="button"
            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
            onClick={() => setActiveModal({ type: "admin_add_route" })}
          >
            + Route
          </button>
          <button
            className="outline-btn"
            type="button"
            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
            onClick={() => setActiveModal({ type: "admin_add_terminal" })}
          >
            + Terminal
          </button>
        </div>
      </div>

      <div className="label-xs">ROUTES ({filteredRoutes.length})</div>
      {filteredRoutes.map((r) => (
        <div
          key={r.id}
          style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px" }}
          className="stack-8"
        >
          <div className="row-between">
            <div className="row" style={{ gap: 6 }}>
              <span className="route-pill" style={{ background: r.color || "#B3122C" }}>
                {r.code || "MRQ"}
              </span>
              <span className={`mode-badge ${r.mode}`}>{modeLabel(r.mode)}</span>
              <span className={`status-pill ${r.verificationStatus || "verified"}`}>
                {statusLabel(r.verificationStatus || "verified")}
              </span>
            </div>
            {r.isCustomAdmin ? (
              <button
                className="outline-btn danger"
                type="button"
                style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
                onClick={() => deleteAdminRoute(r.id)}
                aria-label="Delete route"
              >
                🗑️
              </button>
            ) : null}
          </div>
          <div className="title-sm">{r.name}</div>
          <div className="body-sm">
            {r.municipality || "Boac"} · {Number(r.distanceKm || 0).toFixed(1)} km ·{" "}
            {r.scheduleNote ? r.scheduleNote : "Schedule not yet verified"}
          </div>
          {r.isCustomAdmin ? (
            <div className="chip-scroll">
              {VERIFICATION_STATUSES.map(([sk, sl]) => (
                <button
                  key={sk}
                  className={`filter-chip${r.verificationStatus === sk ? " active" : ""}`}
                  type="button"
                  style={{ minHeight: 28, fontSize: "0.7rem" }}
                  onClick={() => updateRouteVerification(r.id, sk)}
                >
                  {sl}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}

      <div className="h-divider" />
      <div className="label-xs">TERMINALS &amp; PORTS ({filteredTerminals.length})</div>
      {filteredTerminals.map((t) => (
        <div
          key={t.id}
          style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "10px 12px" }}
          className="row-between"
        >
          <div className="grow">
            <div className="row" style={{ gap: 6 }}>
              <span className={`mode-badge ${t.mode}`}>{modeLabel(t.mode)}</span>
              <span className={`status-pill ${t.verificationStatus || "verified"}`}>
                {statusLabel(t.verificationStatus || "verified")}
              </span>
            </div>
            <div className="title-sm" style={{ marginTop: 3 }}>
              {t.name}
            </div>
            <div className="body-sm">
              {t.municipality} ·{" "}
              {t.operatingHours ? t.operatingHours : "Schedule not yet verified"}
            </div>
          </div>
          {t.isCustomAdmin ? (
            <button
              className="outline-btn danger"
              type="button"
              style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
              onClick={() => deleteAdminTerminal(t.id)}
              aria-label="Delete terminal"
            >
              🗑️
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );

  const placesQaBlock = (
    <div className="moryon-card pad-14 stack-10">
      <div className="row-between">
        <div>
          <div className="title-md">Marinduque Places &amp; Data QA</div>
          <div className="body-sm">
            {mergedPlaces.length} total places · {adminPlaces.length} admin verified ·{" "}
            {pendingCorrections.length} pending review
          </div>
        </div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button
          className="crimson-btn"
          type="button"
          style={{ minHeight: 38, flex: 1 }}
          onClick={() => setActiveModal({ type: "admin_add_place" })}
        >
          + Add Verified Place
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ minHeight: 38, width: "auto", padding: "0 12px" }}
          onClick={deduplicateAdminPlaces}
        >
          Deduplicate
        </button>
      </div>

      <div className="h-divider" />
      <div className="label-xs">COMMUTER PLACE CORRECTIONS ({placeCorrections.length})</div>
      {placeCorrections.length === 0 ? (
        <div className="body-sm">
          No commuter place corrections submitted yet. Commuters can report outdated info from any Place Details card on the map.
        </div>
      ) : (
        placeCorrections.slice(0, 20).map((c) => (
          <div
            key={c.id}
            style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8 }}
            className="stack-4"
          >
            <div className="row-between">
              <span className="title-sm">{c.placeName}</span>
              <span className={`status-pill ${c.status === "approved" ? "verified" : "draft"}`}>
                {c.status.toUpperCase()}
              </span>
            </div>
            <div className="body-sm">
              {c.issueType} · {c.notes || "No extra notes"}
            </div>
            <div className="label-xs">
              {c.municipality || "Marinduque"} · {new Date(c.createdAtMs).toLocaleString()}
            </div>
            {c.status === "pending" ? (
              <div className="row" style={{ gap: 6, marginTop: 4 }}>
                <button
                  className="crimson-btn"
                  type="button"
                  style={{ minHeight: 34, fontSize: "0.78rem" }}
                  onClick={() => resolvePlaceCorrection(c.id, "approved")}
                >
                  Approve
                </button>
                <button
                  className="outline-btn"
                  type="button"
                  style={{ minHeight: 34, fontSize: "0.78rem" }}
                  onClick={() => resolvePlaceCorrection(c.id, "rejected")}
                >
                  Reject
                </button>
              </div>
            ) : null}
          </div>
        ))
      )}

      <div className="h-divider" />
      <div className="label-xs">ADMIN VERIFIED PLACES ({adminPlaces.length})</div>
      {adminPlaces.length === 0 ? (
        <div className="body-sm">No custom verified public places added yet.</div>
      ) : (
        adminPlaces.slice(0, 20).map((p) => (
          <div
            key={p.id}
            className="row-between"
            style={{ borderBottom: "1px solid var(--line)", paddingBottom: 6 }}
          >
            <div>
              <div className="title-sm">{p.name}</div>
              <div className="body-sm">
                {getPlaceCategoryDef(p.category).titleEn} · {p.municipality} ·{" "}
                {placeStatusLabel(p.verificationStatus)}
              </div>
            </div>
            <button
              className="outline-btn"
              type="button"
              style={{ width: "auto", minHeight: 32, padding: "0 10px" }}
              onClick={() => deleteAdminPlace(p.id)}
            >
              Delete
            </button>
          </div>
        ))
      )}
    </div>
  );

  const auditBlock = (
    <div className="moryon-card pad-14 stack-10">
      <div className="title-md">Audit Trail ({auditLogs.length})</div>
      {auditLogs.length === 0 ? (
        <div className="body-sm">
          No admin changes recorded yet. Creating or updating routes/terminals appends an immutable audit log entry.
        </div>
      ) : (
        auditLogs.slice(0, 40).map((a) => (
          <div key={a.id} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
            <div className="row-between">
              <span className="label-xs" style={{ color: "var(--primary)" }}>
                {a.action} · {a.entityType}
              </span>
              <span className="body-sm">{new Date(a.createdAtMs).toLocaleTimeString()}</span>
            </div>
            <div className="body-sm" style={{ color: "var(--ink)" }}>
              {a.summary}
            </div>
            <div className="label-xs">By {a.actor}</div>
          </div>
        ))
      )}
    </div>
  );

  return (
    <>
      <SubHeader
        title="Live GPS Monitoring Dashboard"
        subtitle="Real-Time Journey Tracking · Desktop & Mobile · Jeepney, Tricycle & Ferry"
        onBack={goBackFromSub}
      />

      <div className="scroll-body stack-12">
        <div className="moryon-card pad-14 stack-8" style={{ borderColor: "rgba(13,148,136,0.35)" }}>
          <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
            <div>
              <div className="label-xs" style={{ color: "#0d9488" }}>
                ROLE-BASED LIVE MONITORING ACCESS
              </div>
              <div className="title-sm">
                {isMonitor ? "Authorized Monitor View" : "Commuter Privacy View"}
              </div>
              <div className="body-sm">
                {isMonitor
                  ? "Authorized monitors can inspect consenting Authorized Monitor & Community Live sessions. Private-only sessions stay restricted to their owner."
                  : "You only see your own active tracking session and explicitly shared Community Live sessions. Switch role if authorized."}
              </div>
            </div>
            <div className="chip-wrap">
              <button
                className={`filter-chip${!isMonitor ? " active" : ""}`}
                type="button"
                onClick={() => setMonitorRole("commuter")}
              >
                Commuter
              </button>
              <button
                className={`filter-chip${isMonitor ? " active" : ""}`}
                type="button"
                onClick={() => setMonitorRole("authorized_monitor")}
              >
                Authorized Monitor
              </button>
            </div>
          </div>
          <div
            className="body-sm"
            style={{ background: "var(--surface-2)", borderRadius: 10, padding: "8px 10px" }}
          >
            {isNativeAndroidGps
              ? "Android Foreground Tracking Scope: MoryonGo uses native Android LocationManager (GPS/Network/Fused) strictly while the app is open in the foreground to comply with privacy and battery policies. Background tracking while minimized or screen-locked is paused automatically. Real-time sync currently mirrors sessions locally across views/tabs with offline buffering."
              : "Browser Foreground Limitation: Web browsers only collect live GPS while this tab is open and active; background tracking when minimized or screen-locked is restricted by OS policies. Multi-device monitoring across separate physical devices requires connecting a remote real-time backend; within this device, cross-tab live sync and offline buffering are active."}
          </div>
        </div>

        <div className="dash-kpi-grid">
          <div className="dash-kpi-card">
            <div className="label-xs">ACTIVE LIVE SESSIONS</div>
            <div className="dash-kpi-num" style={{ color: "#0d9488" }}>
              {activeLiveCount}
            </div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">JOURNEY HISTORY</div>
            <div className="dash-kpi-num">{trackingHistory.length}</div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">TRANSPORT ROUTES</div>
            <div className="dash-kpi-num">{mergedRoutes.length}</div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">PLACES &amp; TERMINALS</div>
            <div className="dash-kpi-num">{mergedPlaces.length}</div>
          </div>
        </div>

        <div className="moryon-card pad-14 stack-10">
          <input
            className="field-input"
            type="search"
            placeholder="Filter live sessions, routes, terminals, history…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="chip-scroll">
            {(
              [
                ["all", "All Modes"],
                ["jeepney", "Jeepney"],
                ["tricycle", "Tricycle"],
                ["ferry", "Ferry"]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                className={`filter-chip secondary${modeFilter === k ? " active" : ""}`}
                type="button"
                onClick={() => setModeFilter(k)}
              >
                {lbl}
              </button>
            ))}
            {["All", ...MUNI_CENTERS.map(([m]) => m)].map((m) => (
              <button
                key={m}
                className={`filter-chip${muniFilter === m ? " active" : ""}`}
                type="button"
                onClick={() => setMuniFilter(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="chip-scroll">
            <button
              className={`filter-chip${statusFilter === "all" ? " active" : ""}`}
              type="button"
              onClick={() => setStatusFilter("all")}
            >
              All Data Status
            </button>
            {VERIFICATION_STATUSES.map(([k, lbl]) => (
              <button
                key={k}
                className={`filter-chip${statusFilter === k ? " active" : ""}`}
                type="button"
                onClick={() => setStatusFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="chip-scroll">
            {(
              [
                ["vehicles", `Live Sessions (${liveMonitorSessions.length})`],
                ["trips", `Journey History (${trackingHistory.length})`],
                ["admin", "Routes & Terminals"],
                ["fare_matrix", "🛺 Fare Matrix"],
                ["smart_ride_fares", "🧭 Smart Ride Fares"],
                ["places_qa", `Places & QA (${pendingCorrections.length})`],
                ["weather_admin", "🌤️ Weather Ops"],
                ["night_map", "🌙 Night Map"],
                ["audit", "Audit Log"]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                className={`filter-chip${dashTab === k ? " active" : ""}`}
                type="button"
                data-testid={`dash_tab_${k}`}
                onClick={() => setDashTab(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {dashTab === "fare_matrix" ? (
          <TricycleFareAdminPanel />
        ) : dashTab === "smart_ride_fares" ? (
          <SmartRideFareAdminPanel />
        ) : dashTab === "weather_admin" ? (
          <WeatherAdminPanel />
        ) : dashTab === "night_map" ? (
          <NightMapAdminPanel />
        ) : (
          <div className="dash-two-pane">
            <div className="stack-12">
              {vehiclesBlock}
              {dashTab === "trips" || isDesktopWide ? tripsBlock : null}
            </div>
            <div className="stack-12">
              {dashTab === "audit"
                ? auditBlock
                : dashTab === "places_qa"
                ? placesQaBlock
                : dashTab === "admin" || isDesktopWide
                ? adminDbBlock
                : dashTab === "trips"
                ? tripsBlock
                : adminDbBlock}
              {isDesktopWide && dashTab !== "places_qa" ? placesQaBlock : null}
              {isDesktopWide && dashTab !== "audit" ? auditBlock : null}
            </div>
          </div>
        )}
      </div>
    </>
  );
};
