import React from "react";
import { useMoryon } from "../context/MoryonContext";

export const CommunityScreen: React.FC = () => {
  const { navigateTab, openSubScreen } = useMoryon();

  return (
    <>
      <header className="tab-header stack-10">
        <div className="row-between">
          <div>
            <h1>Community · E-Tanong</h1>
            <p className="body-sm">Community Portal · Coming soon</p>
          </div>
          <span
            className="status-pill"
            data-testid="community_coming_soon_badge"
            style={{
              background: "rgba(251,191,36,0.18)",
              color: "#92400e",
              border: "1px solid rgba(180,83,9,0.3)",
              fontWeight: 800,
              fontSize: "0.7rem",
              whiteSpace: "nowrap"
            }}
          >
            COMING SOON
          </span>
        </div>
      </header>

      <div className="scroll-body">
        <div
          className="moryon-card pad-14 stack-12"
          data-testid="community_coming_soon_card"
          style={{ textAlign: "center", padding: "30px 18px" }}
        >
          <div style={{ fontSize: "2.4rem" }} aria-hidden="true">
            🛠️💬
          </div>
          <div className="title-md">Community / E-Tanong — Coming Soon</div>
          <p className="body-sm" style={{ lineHeight: 1.55, maxWidth: 400, margin: "0 auto" }}>
            Inaayos pa ang section na ito. Sa ngayon, gamitin muna ang Mapa, Mga Ruta, at Fare
            Guide.
          </p>
          <div className="row" style={{ justifyContent: "center", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
            <button
              type="button"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 38, padding: "0 16px" }}
              onClick={() => navigateTab("map")}
            >
              🗺️ Buksan ang Mapa
            </button>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 38, padding: "0 16px" }}
              onClick={() => openSubScreen("fare_guide")}
            >
              🧾 Fare Guide
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
