import React, { useEffect, useRef, useState } from "react";
import { SubHeader } from "../../components/SubHeader";
import { useMoryon } from "../../context/MoryonContext";
import type { GeoPoint, InfoTopic, RideReport, RouteIssue, TripPlan } from "../../types/moryon";
import { formatPeso } from "../../utils/geoMath";

export const SaniScreen: React.FC = () => {
  const { saniMessages, stops, sendSaniMessage, planAndFocusTrip, goBackFromSub } = useMoryon();
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [saniMessages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendSaniMessage(input);
    setInput("");
  };

  return (
    <div className="sani-wrap">
      <SubHeader
        title="SANI Assistant"
        subtitle="Marinduque commute helper · Jeepney & Tricycle"
        onBack={goBackFromSub}
      />
      <div ref={listRef} className="sani-messages">
        {saniMessages.map((m) => (
          <React.Fragment key={m.id}>
            <div className={`bubble ${m.fromUser ? "user" : "bot"}`}>
              <div style={{ whiteSpace: "pre-line" }}>{m.text}</div>
              {m.plan ? (() => {
                const p: TripPlan = m.plan;
                const firstCoord = p.geometry?.[0];
                const lastCoord = p.geometry?.[p.geometry.length - 1];
                const fromStop = stops.find((s) => s.name === p.fromName);
                const toStop = stops.find((s) => s.name === p.toName);
                const fromPt: GeoPoint | null = fromStop
                  ? { name: fromStop.name, lat: fromStop.lat, lng: fromStop.lng }
                  : firstCoord
                    ? { name: p.fromName, lat: firstCoord[1], lng: firstCoord[0] }
                    : null;
                const toPt: GeoPoint | null = toStop
                  ? { name: toStop.name, lat: toStop.lat, lng: toStop.lng }
                  : lastCoord
                    ? { name: p.toName, lat: lastCoord[1], lng: lastCoord[0] }
                    : null;
                if (!fromPt || !toPt) return null;
                return (
                  <button
                    className="outline-btn"
                    type="button"
                    style={{
                      marginTop: 8,
                      minHeight: 38,
                      borderColor: "var(--leaf)",
                      color: "var(--leaf)",
                      background: "var(--leaf-soft)"
                    }}
                    onClick={() => planAndFocusTrip(fromPt, toPt)}
                  >
                    Show this route on Map (
                    {p.totalFare ? formatPeso(p.totalFare) : "Ask driver"})
                  </button>
                );
              })() : null}
            </div>
            {!m.fromUser && m.suggestions && m.suggestions.length > 0 ? (
              <div className="chip-scroll">
                {m.suggestions.map((s) => (
                  <button
                    key={s}
                    className="filter-chip"
                    type="button"
                    onClick={() => sendSaniMessage(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
          </React.Fragment>
        ))}
      </div>
      <form className="sani-composer" onSubmit={handleSubmit}>
        <input
          className="field-input grow"
          placeholder="Ask SANI in English or Filipino…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="crimson-btn" type="submit" style={{ width: 48, padding: 0 }}>
          ➤
        </button>
      </form>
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
        "Device GPS is read only when you activate Live GPS Tracking or Smart Ride Tracking after signing in, and never uses simulated coordinates."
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
        "Ask SANI first",
        "Use the built-in SANI assistant on the Map or More tab for Jeepney & Tricycle guidance in English or Filipino."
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
