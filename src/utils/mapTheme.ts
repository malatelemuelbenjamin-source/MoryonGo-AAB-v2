export const MAP_FONT_FAMILY =
  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

export interface CartoLabelStyle {
  font: string;
  fill: string;
  halo: string;
  haloWidth: number;
}

export interface CartoSurfaceTheme {
  ocean: string;
  land: string;
  shoreline: string;
  muniTitle: CartoLabelStyle;
  tier1: CartoLabelStyle; // Primary stops, selected stops, active terminals
  tier1Muted: CartoLabelStyle; // Major towns / secondary transit stops
  tier2: CartoLabelStyle; // POIs, official buildings
  tier3Primary: CartoLabelStyle; // Barangays & towns
  tier3Secondary: CartoLabelStyle; // Sitios, subdivisions, street names
  cardBg: string;
  cardBorder: string;
  cardTitle: string;
  cardSub: string;
  cardAccent: string;
  roadMajor: string;
  roadSecondary: string;
  roadLocal: string;
  roadMinor: string;
  buildingResFill: string;
  buildingResStroke: string;
  buildingCivicFill: string;
  buildingCivicStroke: string;
  buildingBizFill: string;
  buildingBizStroke: string;
  building3DRoofCivic: string;
  building3DRoofBiz: string;
  building3DRoofRes: string;
  building3DRoofOther: string;
  building3DWallLight: string;
  building3DWallDark: string;
  brgyBoundaryStroke: string;
  brgyBoundaryFill: string;
  sitioBoundaryStroke: string;
  sitioBoundaryFill: string;
  parksStroke: string;
  parksFill: string;
  coastStroke: string;
  beachStroke: string;
  beachFill: string;
  riverStroke: string;
  riverFill: string;
}

export const MAP_ACCENTS = {
  selected: "#B3122C",
  selectedSoft: "rgba(179, 18, 44, 0.16)",
  selectedRing: "rgba(179, 18, 44, 0.48)",
  transitPrimary: "#0F766E",
  transitActive: "#0D9488",
  transitTerminal: "#B45309",
  seaport: "#0369A1",
  home: "#0F766E",
  work: "#1D4ED8",
  favorite: "#B45309",
  caution: "#B45309",
  danger: "#BE123C",
  routeFallback: "#0F766E"
} as const;

/** Desaturated, harmonious 6-municipality boundary palette */
export const MUNI_BOUNDARY_PALETTE = [
  "#0F766E", // Boac - Deep Maritime Teal
  "#1D4ED8", // Mogpog - Slate Cobalt
  "#B45309", // Santa Cruz - Warm Ochre
  "#4F46E5", // Torrijos - Muted Indigo
  "#15803D", // Buenavista - Botanical Sage
  "#9F1239"  // Gasan - Heritage Rose
] as const;

export const LIGHT_SURFACE_THEME: CartoSurfaceTheme = {
  ocean: "#D3E4EB",
  land: "#F4EFE4",
  shoreline: "#9CB3BE",
  muniTitle: {
    font: `700 11.5px ${MAP_FONT_FAMILY}`,
    fill: "#1E293B",
    halo: "rgba(248, 250, 252, 0.94)",
    haloWidth: 3.0
  },
  tier1: {
    font: `700 11.5px ${MAP_FONT_FAMILY}`,
    fill: "#0F172A",
    halo: "rgba(255, 255, 255, 0.95)",
    haloWidth: 2.8
  },
  tier1Muted: {
    font: `600 10.5px ${MAP_FONT_FAMILY}`,
    fill: "#1E293B",
    halo: "rgba(255, 255, 255, 0.94)",
    haloWidth: 2.6
  },
  tier2: {
    font: `600 10px ${MAP_FONT_FAMILY}`,
    fill: "#334155",
    halo: "rgba(255, 255, 255, 0.92)",
    haloWidth: 2.4
  },
  tier3Primary: {
    font: `600 9.5px ${MAP_FONT_FAMILY}`,
    fill: "#475569",
    halo: "rgba(255, 255, 255, 0.92)",
    haloWidth: 2.4
  },
  tier3Secondary: {
    font: `500 9px ${MAP_FONT_FAMILY}`,
    fill: "#64748B",
    halo: "rgba(255, 255, 255, 0.9)",
    haloWidth: 2.2
  },
  cardBg: "rgba(255, 255, 255, 0.95)",
  cardBorder: "rgba(15, 23, 42, 0.16)",
  cardTitle: "#0F172A",
  cardSub: "#475569",
  cardAccent: "#0F766E",
  roadMajor: "rgba(180, 114, 42, 0.54)",
  roadSecondary: "rgba(100, 116, 139, 0.46)",
  roadLocal: "rgba(71, 85, 105, 0.40)",
  roadMinor: "rgba(100, 116, 139, 0.32)",
  buildingResFill: "rgba(148, 163, 184, 0.16)",
  buildingResStroke: "rgba(100, 116, 139, 0.30)",
  buildingCivicFill: "rgba(15, 118, 110, 0.16)",
  buildingCivicStroke: "rgba(15, 118, 110, 0.42)",
  buildingBizFill: "rgba(180, 83, 9, 0.13)",
  buildingBizStroke: "rgba(180, 83, 9, 0.34)",
  building3DRoofCivic: "#1E6B5E",
  building3DRoofBiz: "#B4533C",
  building3DRoofRes: "#94A3B8",
  building3DRoofOther: "#788596",
  building3DWallLight: "#F1F5F9",
  building3DWallDark: "#CBD5E1",
  brgyBoundaryStroke: "rgba(71, 85, 105, 0.50)",
  brgyBoundaryFill: "rgba(71, 85, 105, 0.04)",
  sitioBoundaryStroke: "rgba(15, 118, 110, 0.30)",
  sitioBoundaryFill: "rgba(15, 118, 110, 0.035)",
  parksStroke: "rgba(21, 128, 61, 0.56)",
  parksFill: "rgba(16, 185, 129, 0.12)",
  coastStroke: "rgba(14, 116, 144, 0.72)",
  beachStroke: "rgba(180, 83, 9, 0.62)",
  beachFill: "rgba(245, 158, 11, 0.18)",
  riverStroke: "rgba(14, 116, 144, 0.65)",
  riverFill: "rgba(14, 116, 144, 0.12)"
};

export const DARK_SURFACE_THEME: CartoSurfaceTheme = {
  ocean: "#0B1523",
  land: "#172333",
  shoreline: "#2E435D",
  muniTitle: {
    font: `700 11.5px ${MAP_FONT_FAMILY}`,
    fill: "#F1F5F9",
    halo: "rgba(11, 21, 35, 0.92)",
    haloWidth: 3.0
  },
  tier1: {
    font: `700 11.5px ${MAP_FONT_FAMILY}`,
    fill: "#F8FAFC",
    halo: "rgba(10, 15, 25, 0.92)",
    haloWidth: 2.8
  },
  tier1Muted: {
    font: `600 10.5px ${MAP_FONT_FAMILY}`,
    fill: "#E2E8F0",
    halo: "rgba(10, 15, 25, 0.90)",
    haloWidth: 2.6
  },
  tier2: {
    font: `600 10px ${MAP_FONT_FAMILY}`,
    fill: "#E2E8F0",
    halo: "rgba(10, 15, 25, 0.88)",
    haloWidth: 2.4
  },
  tier3Primary: {
    font: `600 9.5px ${MAP_FONT_FAMILY}`,
    fill: "#94A3B8",
    halo: "rgba(10, 15, 25, 0.88)",
    haloWidth: 2.4
  },
  tier3Secondary: {
    font: `500 9px ${MAP_FONT_FAMILY}`,
    fill: "#94A3B8",
    halo: "rgba(10, 15, 25, 0.86)",
    haloWidth: 2.2
  },
  cardBg: "rgba(15, 23, 42, 0.93)",
  cardBorder: "rgba(148, 163, 184, 0.32)",
  cardTitle: "#F8FAFC",
  cardSub: "#CBD5E1",
  cardAccent: "#5EEAD4",
  roadMajor: "rgba(251, 191, 36, 0.56)",
  roadSecondary: "rgba(203, 213, 225, 0.44)",
  roadLocal: "rgba(148, 163, 184, 0.40)",
  roadMinor: "rgba(148, 163, 184, 0.30)",
  buildingResFill: "rgba(148, 163, 184, 0.16)",
  buildingResStroke: "rgba(148, 163, 184, 0.32)",
  buildingCivicFill: "rgba(45, 212, 191, 0.20)",
  buildingCivicStroke: "rgba(45, 212, 191, 0.46)",
  buildingBizFill: "rgba(251, 191, 36, 0.16)",
  buildingBizStroke: "rgba(251, 191, 36, 0.40)",
  building3DRoofCivic: "#1E5F54",
  building3DRoofBiz: "#8C423B",
  building3DRoofRes: "#475569",
  building3DRoofOther: "#3B4A5E",
  building3DWallLight: "#334155",
  building3DWallDark: "#1E293B",
  brgyBoundaryStroke: "rgba(148, 163, 184, 0.50)",
  brgyBoundaryFill: "rgba(148, 163, 184, 0.045)",
  sitioBoundaryStroke: "rgba(94, 234, 212, 0.32)",
  sitioBoundaryFill: "rgba(45, 212, 191, 0.04)",
  parksStroke: "rgba(74, 222, 128, 0.52)",
  parksFill: "rgba(16, 185, 129, 0.14)",
  coastStroke: "rgba(56, 189, 248, 0.65)",
  beachStroke: "rgba(251, 191, 36, 0.60)",
  beachFill: "rgba(251, 191, 36, 0.16)",
  riverStroke: "rgba(56, 189, 248, 0.60)",
  riverFill: "rgba(56, 189, 248, 0.14)"
};

export function getMapSurfaceTheme(isDarkSurface: boolean): CartoSurfaceTheme {
  return isDarkSurface ? DARK_SURFACE_THEME : LIGHT_SURFACE_THEME;
}

export function getOceanBackdropColor(style: string, isNight: boolean): string {
  if (style === "satellite") return "#081A2A";
  if (isNight) return DARK_SURFACE_THEME.ocean;
  if (style === "osm") return "#CBE0E9";
  return LIGHT_SURFACE_THEME.ocean;
}

/**
 * Draws crisp cartographic text with rounded stroke halo so letters ("M", "W", "A")
 * never develop spiky stroke artifacts on Canvas 2D.
 */
export function drawCartoHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  style: CartoLabelStyle,
  align: CanvasTextAlign = "left",
  overrideFill?: string
): void {
  ctx.font = style.font;
  ctx.textAlign = align;
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.strokeStyle = style.halo;
  ctx.lineWidth = style.haloWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = overrideFill ?? style.fill;
  ctx.fillText(text, x, y);
}
