import React, { useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { useMoryon } from "../../context/MoryonContext";
import type { InfoTopic, RideReport, RouteIssue } from "../../types/moryon";

export const SaniScreen: React.FC = () => {
  const { goBackFromSub, navigateTab, openSubScreen } = useMoryon();

  return (
    <div className="sani-wrap">
      <SubHeader
        title="SANI Assistant"
        subtitle="Coming soon · In maintenance · Version 2.8 (7)"
        onBack={goBackFromSub}
      />
      <div className="scroll-body">
        <div
          className="moryon-card pad-14 stack-12"
          data-testid="sani_coming_soon_card"
          style={{ textAlign: "center", padding: "30px 18px" }}
        >
          <div style={{ fontSize: "2.4rem" }} aria-hidden="true">
            🤖🛠️
          </div>
          <div className="title-md">SANI Assistant — Coming Soon</div>
          <p className="body-sm" style={{ lineHeight: 1.55, maxWidth: 400, margin: "0 auto" }}>
            Inaayos pa ang feature na ito. Sa ngayon, gamitin muna ang Mapa, Mga Ruta, at Fare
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
    </div>
  );
};

export const ReportRideScreen: React.FC = () => {
  const { rideReports, addRideReport, goBackFromSub } = useMoryon();
  const [kind, setKind] = useState<RideReport["kind"]>("overcharging");
  const [bodyNumber, setBodyNumber] = useState("");
  const [routeName, setRouteName] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 5) return;
    addRideReport({
      kind,
      bodyNumber: bodyNumber.trim(),
      routeName: routeName.trim(),
      location: location.trim(),
      description: description.trim()
    });
    setBodyNumber("");
    setRouteName("");
    setLocation("");
    setDescription("");
  };

  return (
    <>
      <SubHeader
        title="Report a ride"
        subtitle="Overcharging, harassment, or unsafe driving"
        onBack={goBackFromSub}
      />
      <div className="scroll-body">
        <div
          className="moryon-card pad-14 stack-10"
          style={{ background: "var(--primary-soft)", borderColor: "rgba(179,18,44,0.3)" }}
        >
          <p className="body-sm" style={{ color: "var(--primary-deep)" }}>
            ⚠️ MoryonGo stores this report for review. For immediate danger or emergency, call 911 right away.
          </p>
          <a
            href="tel:911"
            className="crimson-btn"
            style={{ textDecoration: "none", minHeight: 44 }}
          >
            📞 Emergency? Call 911
          </a>
        </div>

        <form className="moryon-card pad-14 stack-10" onSubmit={handleSubmit}>
          <div className="title-md">What happened?</div>
          <select
            className="field-select"
            value={kind}
            onChange={(e) => setKind(e.target.value as RideReport["kind"])}
          >
            <option value="overcharging">Overcharging</option>
            <option value="harassment">Harassment</option>
            <option value="reckless">Reckless driving</option>
          </select>
          <input
            className="field-input"
            placeholder="Jeepney or Tricycle body / plate number"
            value={bodyNumber}
            onChange={(e) => setBodyNumber(e.target.value)}
          />
          <input
            className="field-input"
            placeholder="Route or signboard (e.g. Balanacan – Boac)"
            value={routeName}
            onChange={(e) => setRouteName(e.target.value)}
          />
          <input
            className="field-input"
            placeholder="Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <textarea
            className="field-textarea"
            rows={3}
            required
            minLength={5}
            placeholder="Details (required)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <button className="crimson-btn" type="submit">
            Submit ride report
          </button>
        </form>

        {rideReports.map((r) => (
          <div key={r.id} className="moryon-card pad-14">
            <div className="title-sm" style={{ color: "var(--primary)" }}>
              {r.kind} · {r.routeName || "General"}
            </div>
            <p className="body-sm">{r.description}</p>
          </div>
        ))}
      </div>
    </>
  );
};

export const ReportIssueScreen: React.FC = () => {
  const { routes, routeIssues, addRouteIssue, goBackFromSub } = useMoryon();
  const [routeId, setRouteId] = useState("");
  const [category, setCategory] = useState<RouteIssue["category"]>("wrong_route");
  const [message, setMessage] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 5) return;
    const foundRoute = routes.find((r) => r.id === routeId);
    addRouteIssue({
      routeId: foundRoute ? foundRoute.id : null,
      routeName: foundRoute ? `${foundRoute.code} — ${foundRoute.name}` : "General",
      category,
      message: message.trim()
    });
    setMessage("");
  };

  return (
    <>
      <SubHeader
        title="Report a route issue"
        subtitle="Help keep Marinduque Jeepney & Tricycle route info accurate"
        onBack={goBackFromSub}
      />
      <div className="scroll-body">
        <form className="moryon-card pad-14 stack-10" onSubmit={handleSubmit}>
          <select
            className="field-select"
            value={routeId}
            onChange={(e) => setRouteId(e.target.value)}
          >
            <option value="">General</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </select>
          <select
            className="field-select"
            value={category}
            onChange={(e) => setCategory(e.target.value as RouteIssue["category"])}
          >
            <option value="wrong_route">Wrong route</option>
            <option value="missing_route">Missing route</option>
            <option value="suggestion">Suggestion</option>
            <option value="bug">App bug</option>
            <option value="other">Other</option>
          </select>
          <textarea
            className="field-textarea"
            rows={3}
            required
            minLength={5}
            placeholder="Describe the route change, stop correction, or issue…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <button className="crimson-btn" type="submit">
            Send report
          </button>
        </form>

        {routeIssues.map((r) => (
          <div key={r.id} className="moryon-card pad-14">
            <div className="title-sm" style={{ color: "var(--primary)" }}>
              {r.routeName} · {r.category}
            </div>
            <p className="body-sm">{r.message}</p>
          </div>
        ))}
      </div>
    </>
  );
};

const INFO_PAGES: Record<InfoTopic, { title: string; sub: string; sections: [string, string][] }> = {
  guidelines: {
    title: "Community guidelines",
    sub: "Keeping Marinduque commuter updates helpful and trustworthy",
    sections: [
      [
        "Share first-hand updates",
        "Post real Jeepney & Tricycle route updates and terminal conditions across Boac, Mogpog, Gasan, Buenavista, Santa Cruz, and Torrijos."
      ],
      [
        "Official fares come from drivers",
        "Only registered Jeepney and Tricycle drivers can publish official fares through the Driver Portal."
      ],
      [
        "Protect privacy",
        "Do not post personal phone numbers, home addresses, or unverified accusations against individuals."
      ]
    ]
  },
  privacy: {
    title: "Privacy & Terms",
    sub: "How MoryonGo handles your data",
    sections: [
      [
        "Live GPS & Smart Ride",
        "Device GPS is used only when you turn on tracking or set your starting point, and stays private to your account."
      ],
      [
        "Approved fares & weather layers",
        "MoryonGo displays only official fares published by authorized operators/authorities and real Open-Meteo, PAGASA, RainViewer, and Himawari solar/weather datasets."
      ]
    ]
  },
  support: {
    title: "Support & Contact",
    sub: "Need help navigating Marinduque?",
    sections: [
      [
        "SANI Assistant (Coming soon)",
        "SANI Assistant and the Community / E-Tanong Portal are currently in maintenance and will return in a future update. For now, use the Map, Routes, and Fare Guide portals."
      ],
      [
        "Drivers publishing fares",
        "Registered Marinduque Jeepney and Tricycle drivers can manage official barangay and route fares in the Driver Portal under the More tab."
      ],
      [
        "Emergencies",
        "MoryonGo is an informational commuter guide, not an emergency hotline. For urgent assistance in the Philippines, dial 911."
      ]
    ]
  },
  about: {
    title: "About MoryonGo",
    sub: "Jeepney & Tricycle commuter navigation for Marinduque",
    sections: [
      [
        "Built for Marinduque",
        "MoryonGo connects commuters and registered Jeepney & Tricycle drivers across all 6 municipalities and 218 barangays of Marinduque."
      ],
      [
        "Open road geometry",
        "Place coordinates and road paths are built on OpenStreetMap and OSRM road geometry."
      ],
      [
        "Version",
        "MoryonGo 2.8 (7)"
      ],
      [
        "Independence notice",
        "MoryonGo is an independent commuter navigation app and is not affiliated with the Provincial Government of Marinduque or the LTFRB."
      ]
    ]
  }
};

export const InfoPageScreen: React.FC = () => {
  const { infoTopic, goBackFromSub } = useMoryon();
  const page = INFO_PAGES[infoTopic] || INFO_PAGES.about;

  return (
    <>
      <SubHeader title={page.title} subtitle={page.sub} onBack={goBackFromSub} />
      <div className="scroll-body">
        {infoTopic === "about" && (
          <div
            className="moryon-card pad-14 row"
            data-testid="about_developer_card"
            style={{ gap: 14, alignItems: "center" }}
          >
            <img
              src="/assets/aistudio/IMG_20240729_165704_8e3c819d.png"
              alt="Lemuel Benjamin O. Malate"
              style={{
                width: 68,
                height: 68,
                borderRadius: "50%",
                objectFit: "cover",
                objectPosition: "top center",
                background: "var(--surface-2)",
                border: "2px solid var(--primary)",
                flexShrink: 0
              }}
            />
            <div className="grow stack-4" style={{ minWidth: 0 }}>
              <div className="label-xs" style={{ color: "var(--primary)" }}>
                DEVELOPED BY
              </div>
              <div className="title-md">Lemuel Benjamin O. Malate</div>
              <p className="body-sm">
                Creator &amp; Developer of MoryonGo for Marinduque commuters
              </p>
            </div>
          </div>
        )}
        {page.sections.map(([heading, body]) => (
          <div key={heading} className="moryon-card pad-14 stack-8">
            <div className="title-md">{heading}</div>
            <p className="body-sm">{body}</p>
          </div>
        ))}
      </div>
    </>
  );
};
