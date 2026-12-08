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
  selected: "#A31C34",
  selectedSoft: "rgba(163, 28, 52, 0.12)",
  selectedRing: "rgba(163, 28, 52, 0.36)",
  transitPrimary: "#1D7870",
  transitActive: "#258980",
  transitTerminal: "#A66A28",
  seaport: "#256E96",
  home: "#1D7870",
  work: "#3A5F9E",
  favorite: "#A66A28",
  caution: "#A66A28",
  danger: "#A82441",
  routeFallback: "#1D7870"
} as const;

/** Desaturated, harmonious 6-municipality boundary palette */
export const MUNI_BOUNDARY_PALETTE = [
  "#2F7C75", // Boac - Soft Maritime Teal
  "#4A6BA3", // Mogpog - Muted Slate Cobalt
  "#A97B42", // Santa Cruz - Soft Warm Ochre
  "#66659E", // Torrijos - Muted Indigo
  "#3F7D59", // Buenavista - Soft Botanical Sage
  "#964D60"  // Gasan - Soft Heritage Rose
] as const;

export const LIGHT_SURFACE_THEME: CartoSurfaceTheme = {
  ocean: "#D7E6EC",
  land: "#F4F0E7",
  shoreline: "#AABEC8",
  muniTitle: {
    font: `600 9.6px ${MAP_FONT_FAMILY}`,
    fill: "#334155",
    halo: "rgba(248, 250, 252, 0.90)",
    haloWidth: 2.2
  },
  tier1: {
    font: `600 9.6px ${MAP_FONT_FAMILY}`,
    fill: "#1E293B",
    halo: "rgba(255, 255, 255, 0.92)",
    haloWidth: 2.1
  },
  tier1Muted: {
    font: `500 8.8px ${MAP_FONT_FAMILY}`,
    fill: "#334155",
    halo: "rgba(255, 255, 255, 0.90)",
    haloWidth: 1.9
  },
  tier2: {
    font: `500 8.4px ${MAP_FONT_FAMILY}`,
    fill: "#475569",
    halo: "rgba(255, 255, 255, 0.88)",
    haloWidth: 1.8
  },
  tier3Primary: {
    font: `500 8px ${MAP_FONT_FAMILY}`,
    fill: "#5B6B7F",
    halo: "rgba(255, 255, 255, 0.88)",
    haloWidth: 1.7
  },
  tier3Secondary: {
    font: `500 7.6px ${MAP_FONT_FAMILY}`,
    fill: "#6F7F93",
    halo: "rgba(255, 255, 255, 0.85)",
    haloWidth: 1.6
  },
  cardBg: "rgba(255, 255, 255, 0.92)",
  cardBorder: "rgba(15, 23, 42, 0.12)",
  cardTitle: "#1E293B",
  cardSub: "#5B6B7F",
  cardAccent: "#1D7870",
  roadMajor: "rgba(168, 118, 62, 0.36)",
  roadSecondary: "rgba(100, 116, 139, 0.30)",
  roadLocal: "rgba(71, 85, 105, 0.26)",
  roadMinor: "rgba(100, 116, 139, 0.20)",
  buildingResFill: "rgba(148, 163, 184, 0.11)",
  buildingResStroke: "rgba(100, 116, 139, 0.20)",
  buildingCivicFill: "rgba(29, 120, 112, 0.10)",
  buildingCivicStroke: "rgba(29, 120, 112, 0.26)",
  buildingBizFill: "rgba(166, 106, 40, 0.09)",
  buildingBizStroke: "rgba(166, 106, 40, 0.22)",
  building3DRoofCivic: "#2F7267",
  building3DRoofBiz: "#A66250",
  building3DRoofRes: "#9EABB9",
  building3DRoofOther: "#8693A2",
  building3DWallLight: "#F1F5F9",
  building3DWallDark: "#D2DBE5",
  brgyBoundaryStroke: "rgba(71, 85, 105, 0.30)",
  brgyBoundaryFill: "rgba(71, 85, 105, 0.02)",
  sitioBoundaryStroke: "rgba(29, 120, 112, 0.18)",
  sitioBoundaryFill: "rgba(29, 120, 112, 0.018)",
  parksStroke: "rgba(47, 125, 83, 0.34)",
  parksFill: "rgba(47, 155, 105, 0.07)",
  coastStroke: "rgba(37, 110, 150, 0.42)",
  beachStroke: "rgba(166, 106, 40, 0.36)",
  beachFill: "rgba(217, 160, 74, 0.10)",
  riverStroke: "rgba(37, 110, 150, 0.40)",
  riverFill: "rgba(37, 110, 150, 0.07)"
};

export const DARK_SURFACE_THEME: CartoSurfaceTheme = {
  ocean: "#0B1523",
  land: "#172333",
  shoreline: "#2E435D",
  muniTitle: {
    font: `600 9.6px ${MAP_FONT_FAMILY}`,
    fill: "#E2E8F0",
    halo: "rgba(11, 21, 35, 0.88)",
    haloWidth: 2.2
  },
  tier1: {
    font: `600 9.6px ${MAP_FONT_FAMILY}`,
    fill: "#F1F5F9",
    halo: "rgba(10, 15, 25, 0.88)",
    haloWidth: 2.1
  },
  tier1Muted: {
    font: `500 8.8px ${MAP_FONT_FAMILY}`,
    fill: "#CBD5E1",
    halo: "rgba(10, 15, 25, 0.86)",
    haloWidth: 1.9
  },
  tier2: {
    font: `500 8.4px ${MAP_FONT_FAMILY}`,
    fill: "#CBD5E1",
    halo: "rgba(10, 15, 25, 0.84)",
    haloWidth: 1.8
  },
  tier3Primary: {
    font: `500 8px ${MAP_FONT_FAMILY}`,
    fill: "#94A3B8",
    halo: "rgba(10, 15, 25, 0.84)",
    haloWidth: 1.7
  },
  tier3Secondary: {
    font: `500 7.6px ${MAP_FONT_FAMILY}`,
    fill: "#8596AB",
    halo: "rgba(10, 15, 25, 0.82)",
    haloWidth: 1.6
  },
  cardBg: "rgba(15, 23, 42, 0.88)",
  cardBorder: "rgba(148, 163, 184, 0.24)",
  cardTitle: "#F1F5F9",
  cardSub: "#CBD5E1",
  cardAccent: "#6EE7DC",
  roadMajor: "rgba(240, 188, 76, 0.36)",
  roadSecondary: "rgba(186, 198, 214, 0.28)",
  roadLocal: "rgba(148, 163, 184, 0.24)",
  roadMinor: "rgba(148, 163, 184, 0.18)",
  buildingResFill: "rgba(148, 163, 184, 0.10)",
  buildingResStroke: "rgba(148, 163, 184, 0.20)",
  buildingCivicFill: "rgba(45, 212, 191, 0.12)",
  buildingCivicStroke: "rgba(45, 212, 191, 0.28)",
  buildingBizFill: "rgba(251, 191, 36, 0.10)",
  buildingBizStroke: "rgba(251, 191, 36, 0.24)",
  building3DRoofCivic: "#276157",
  building3DRoofBiz: "#844A43",
  building3DRoofRes: "#475569",
  building3DRoofOther: "#3B4A5E",
  building3DWallLight: "#334155",
  building3DWallDark: "#1E293B",
  brgyBoundaryStroke: "rgba(148, 163, 184, 0.28)",
  brgyBoundaryFill: "rgba(148, 163, 184, 0.02)",
  sitioBoundaryStroke: "rgba(94, 234, 212, 0.18)",
  sitioBoundaryFill: "rgba(45, 212, 191, 0.02)",
  parksStroke: "rgba(74, 222, 128, 0.30)",
  parksFill: "rgba(16, 185, 129, 0.07)",
  coastStroke: "rgba(56, 189, 248, 0.38)",
  beachStroke: "rgba(251, 191, 36, 0.34)",
  beachFill: "rgba(251, 191, 36, 0.08)",
  riverStroke: "rgba(56, 189, 248, 0.36)",
  riverFill: "rgba(56, 189, 248, 0.07)"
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
