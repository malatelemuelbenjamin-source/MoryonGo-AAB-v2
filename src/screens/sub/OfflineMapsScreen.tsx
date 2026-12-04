import React from "react";
import { SubHeader } from "../../components/SubHeader";
import { OFFLINE_REGIONS_DEF } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import { computeRegionTileCoords } from "../../services/offlineService";

export const OfflineMapsScreen: React.FC = () => {
  const {
    isOffline,
    offlineDirectoryMeta,
    offlineRegionState,
    syncPublicOfflineDirectory,
    startOfflineDownload,
    pauseOfflineDownload,
    deleteOfflineRegion,
    setActiveModal,
    goBackFromSub
  } = useMoryon();

  const totalBytes = Object.values(offlineRegionState || {}).reduce(
    (acc, x) => acc + (x?.bytes || 0),
    0
  );

  return (
    <>
      <SubHeader
        title="Offline Maps & Sync"
        subtitle="Marinduque tile packs & public commuter directory"
        onBack={goBackFromSub}
      />

      <div className="scroll-body">
        <div className="moryon-card pad-14 stack-10">
          <div className="row-between">
            <div>
              <div className="title-md">{isOffline ? "Offline Mode" : "Online & Ready"}</div>
              <div className="body-sm">
                {offlineDirectoryMeta
                  ? `Public directory synced: ${offlineDirectoryMeta.routesCount} routes · ${offlineDirectoryMeta.stopsCount} stops · ${offlineDirectoryMeta.barangaysCount} barangays`
                  : "Public directory will sync automatically when online"}
              </div>
            </div>
            <span className={`status-pill ${isOffline ? "stale" : "verified"}`}>
              {isOffline ? "OFFLINE" : "ONLINE"}
            </span>
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              className="outline-btn"
              type="button"
              style={{ minHeight: 40 }}
              onClick={syncPublicOfflineDirectory}
            >
              ↻ Refresh Directory
            </button>
            <button
              className="outline-btn danger"
              type="button"
              style={{ minHeight: 40 }}
              onClick={() => setActiveModal({ type: "confirm_clear_offline" })}
            >
              Clear Offline &amp; Local Data
            </button>
          </div>
          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
            Cached map storage: {(totalBytes / (1024 * 1024)).toFixed(2)} MB · Public transit data only (never admin audit logs or private PII).
          </div>
        </div>

        <div className="moryon-card pad-14 stack-8">
          <div className="label-xs" style={{ color: "var(--primary)" }}>
            TILE USAGE &amp; COMPLIANCE
          </div>
          <p className="body-sm">
            Offline regions cache strictly bounded Esri ArcGIS map tiles with polite rate pacing — never bulk-scraping volunteer tile.openstreetmap.org servers. For high-volume offline deployment, configure a self-hosted PMTiles/MBTiles server.
          </p>
        </div>

        {OFFLINE_REGIONS_DEF.map((reg) => {
          const defaultTotal = computeRegionTileCoords(reg).length;
          const st = offlineRegionState[reg.id] || {
            status: "idle" as const,
            totalTiles: defaultTotal,
            downloadedTiles: 0,
            bytes: 0
          };
          const pct = st.totalTiles ? Math.round((st.downloadedTiles / st.totalTiles) * 100) : 0;
          return (
            <div key={reg.id} className="moryon-card pad-14 stack-8">
              <div className="row-between">
                <div className="grow">
                  <div className="title-sm">{reg.nameEn}</div>
                  <div className="body-sm">{reg.subtitle}</div>
                </div>
                <span
                  className={`status-pill ${
                    st.status === "downloaded"
                      ? "verified"
                      : st.status === "downloading"
                      ? "active"
                      : "draft"
                  }`}
                >
                  {st.status.toUpperCase()}
                </span>
              </div>
              <div className="journey-progress-track">
                <div className="journey-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="row-between">
                <span className="label-xs">
                  {st.downloadedTiles}/{st.totalTiles} tiles ·{" "}
                  {(st.bytes / (1024 * 1024)).toFixed(2)} MB
                </span>
                <div className="row" style={{ gap: 6 }}>
                  {st.status === "downloading" ? (
                    <button
                      className="outline-btn"
                      type="button"
                      style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                      onClick={() => pauseOfflineDownload(reg.id)}
                    >
                      ⏸ Pause
                    </button>
                  ) : (
                    <button
                      className="crimson-btn"
                      type="button"
                      style={{ width: "auto", minHeight: 34, padding: "0 12px" }}
                      onClick={() => startOfflineDownload(reg.id)}
                    >
                      {st.status === "paused"
                        ? "▶ Resume"
                        : st.status === "downloaded"
                        ? "↻ Refresh"
                        : "⬇ Download"}
                    </button>
                  )}
                  {st.downloadedTiles > 0 ? (
                    <button
                      className="outline-btn danger"
                      type="button"
                      style={{ width: "auto", minHeight: 34, padding: "0 10px" }}
                      onClick={() => deleteOfflineRegion(reg.id)}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};
