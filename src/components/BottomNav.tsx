import React from "react";
import { useMoryon } from "../context/MoryonContext";
import type { MainTab } from "../types/moryon";

interface NavDef {
  id: MainTab;
  label: string;
  labelFil: string;
  path: string;
}

const NAV_ITEMS: NavDef[] = [
  {
    id: "map",
    label: "Map",
    labelFil: "Mapa",
    path: "M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5zM15 19l-6-2.11V5l6 2.11V19z"
  },
  {
    id: "routes",
    label: "Routes",
    labelFil: "Mga Ruta",
    path: "M19 15.18V7c0-2.21-1.79-4-4-4s-4 1.79-4 4v10c0 1.1-.9 2-2 2s-2-.9-2-2V8.82C8.16 8.4 9 7.3 9 6c0-1.66-1.34-3-3-3S3 4.34 3 6c0 1.3.84 2.4 2 2.82V17c0 2.21 1.79 4 4 4s4-1.79 4-4V7c0-1.1.9-2 2-2s2 .9 2 2v8.18c-1.16.41-2 1.51-2 2.82 0 1.66 1.34 3 3 3s3-1.34 3-3c0-1.3-.84-2.4-2-2.82z"
  },
  {
    id: "community",
    label: "Community",
    labelFil: "Komunidad",
    path: "M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z"
  },
  {
    id: "saved",
    label: "Saved",
    labelFil: "Naka-save",
    path: "M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"
  },
  {
    id: "more",
    label: "More",
    labelFil: "Iba Pa",
    path: "M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"
  }
];

export const BottomNav: React.FC<{ hidden: boolean }> = ({ hidden }) => {
  const { tab, navigateTab, prefs } = useMoryon();
  const fil = prefs.language === "fil";

  return (
    <nav className={`bottom-nav${hidden ? " hidden" : ""}`} aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const active = tab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item${active ? " active" : ""}`}
            onClick={() => navigateTab(item.id)}
          >
            <span className="nav-pill" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d={item.path} />
              </svg>
            </span>
            <span className="nav-label">{fil ? item.labelFil : item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
