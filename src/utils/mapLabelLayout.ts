export type MarkerLabelPlacement = "top" | "right" | "bottom" | "left";

export interface LabelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const UPPER_ACRONYMS = new Set([
  "CSC",
  "COA",
  "LTO",
  "DOST",
  "MARELCO",
  "PH",
  "I",
  "II",
  "III",
  "IV",
  "MSC",
  "DAR",
  "PNP",
  "BFP",
  "RHU",
  "DOT",
  "DPWH",
  "ATM",
  "GPS"
]);

function toTitleWord(word: string): string {
  if (!word) return word;
  const cleaned = word.replace(/^[^A-Za-z0-9Ññ]+|[^A-Za-z0-9Ññ.]+$/g, "");
  if (cleaned.toLowerCase() === "etc.") {
    return word.toLowerCase();
  }
  if (UPPER_ACRONYMS.has(cleaned.toUpperCase())) {
    return word.toUpperCase();
  }
  // Preserve slash-separated tokens like "LABAS/LOOB" -> "Labas/Loob"
  if (word.includes("/")) {
    return word
      .split("/")
      .map((part) => toTitleWord(part))
      .join("/");
  }
  const lower = word.toLowerCase();
  // Capitalize first letter (including Ñ/ñ)
  return lower.replace(/[a-zñ]/i, (ch) => ch.toUpperCase());
}

/**
 * Formats official uppercase tricycle fare destinations into clean, legible cartographic
 * Title Case labels for map pins without altering official stored names in tables/popups.
 */
export function formatMapDestinationLabel(
  raw: string,
  options?: { full?: boolean; maxLen?: number }
): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  let working = trimmed;
  if (!options?.full) {
    // Simplify long parenthetical suffixes on dense map labels while keeping short disambiguators
    working = working
      .replace(/\s*\(CSC,\s*COA,\s*LTO,\s*DOST,\s*etc\.?\)/i, "")
      .replace(/\s*\(CUSTODIO RES\.?\)/i, "")
      .replace(/\s*\(DAPDAP TREE\)/i, "")
      .replace(/\s*\(HIGHWAY\s*[–-]\s*ILAYA\)/i, " Ilaya")
      .replace(/\s*\(Mercado,\s*Murallon,\s*Isok\s*I\s*&\s*Isok\s*II,\s*Tampus\)/i, " (5 Areas)")
      .replace(/\s*\(([^)]{1,18})\)/g, " · $1");
  }

  const titleCased = working
    .split(/\s+/)
    .map((token) => toTitleWord(token))
    .join(" ")
    .replace(/\s+·\s+/g, " · ")
    .trim();

  const maxLen = options?.maxLen ?? 22;
  if (!options?.full && titleCased.length > maxLen) {
    return `${titleCased.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return titleCased;
}

export function rectsOverlap(a: LabelRect, b: LabelRect, pad = 4): boolean {
  return !(
    a.right + pad <= b.left ||
    a.left - pad >= b.right ||
    a.bottom + pad <= b.top ||
    a.top - pad >= b.bottom
  );
}

export function isInsideViewport(
  r: LabelRect,
  viewportW: number,
  viewportH: number,
  margin = 6
): boolean {
  return (
    r.left >= margin &&
    r.top >= margin &&
    r.right <= viewportW - margin &&
    r.bottom <= viewportH - margin
  );
}

export function tryPlaceCanvasRect(
  placed: LabelRect[],
  candidate: LabelRect,
  viewportW: number,
  viewportH: number,
  pad = 5
): boolean {
  if (!isInsideViewport(candidate, viewportW, viewportH, 4)) return false;
  for (const box of placed) {
    if (rectsOverlap(candidate, box, pad)) return false;
  }
  placed.push(candidate);
  return true;
}

export interface MarkerLayoutInput {
  id: string;
  x: number;
  y: number;
  destination: string;
  fareText: string;
  discountedFareText?: string;
  stacked?: boolean;
  isSelected: boolean;
  priority: number;
}

export type MarkerLabelMode = "full" | "mini" | "dot";

export interface MarkerLayoutResult {
  placement: MarkerLabelPlacement;
  compact: boolean;
  mode: MarkerLabelMode;
  displayName: string;
  labelBox: LabelRect | null;
}

function estimateLabelSize(
  displayName: string,
  fareText: string,
  discountedFareText?: string,
  stacked?: boolean
): { w: number; h: number } {
  if (stacked && discountedFareText) {
    const regLine = `REGULAR: ${fareText}`;
    const discLine = `DISCOUNTED: ${discountedFareText}`;
    const maxChars = Math.max(displayName.length, regLine.length, discLine.length);
    const w = Math.max(106, Math.min(188, Math.round(maxChars * 5.8 + 18)));
    const h = 42;
    return { w, h };
  }
  if (discountedFareText) {
    const priceLine = `${fareText} · ${discountedFareText}`;
    const maxChars = Math.max(displayName.length, priceLine.length);
    const w = Math.max(82, Math.min(164, Math.round(maxChars * 5.9 + 16)));
    const h = 30;
    return { w, h };
  }
  // Approximate width for 11px Plus Jakarta Sans + fare text + padding
  const chars = displayName.length + fareText.length + 2;
  const w = Math.max(66, Math.min(182, Math.round(chars * 6.3 + 20)));
  const h = 23;
  return { w, h };
}

function estimateMiniFareSize(fareText: string): { w: number; h: number } {
  const w = Math.max(40, Math.round(fareText.length * 6.0 + 12));
  return { w, h: 18 };
}

function rectForPlacement(
  x: number,
  y: number,
  w: number,
  h: number,
  placement: MarkerLabelPlacement
): LabelRect {
  const pinGap = 10;
  if (placement === "top") {
    return { left: x - w / 2, top: y - pinGap - h, right: x + w / 2, bottom: y - pinGap };
  }
  if (placement === "bottom") {
    return { left: x - w / 2, top: y + pinGap, right: x + w / 2, bottom: y + pinGap + h };
  }
  if (placement === "right") {
    return { left: x + pinGap, top: y - h / 2, right: x + pinGap + w, bottom: y + h / 2 };
  }
  return { left: x - pinGap - w, top: y - h / 2, right: x - pinGap, bottom: y + h / 2 };
}

/**
 * Computes non-overlapping screen-space label placements for HTML fare markers.
 * Selected markers always show full stacked labels; crowded unselected markers gracefully
 * degrade from full fare card -> mini fare price chip -> clean pin dot (revealing full card on hover/tap).
 */
export function computeMarkerLabelLayouts(
  items: MarkerLayoutInput[],
  viewportW: number,
  viewportH: number,
  zoom: number
): Map<string, MarkerLayoutResult> {
  const result = new Map<string, MarkerLayoutResult>();
  if (items.length === 0) return result;

  // Reserve small exclusion boxes around every visible pin dot so no label covers another pin
  const pinBoxes: LabelRect[] = items.map((m) => ({
    left: m.x - 6,
    top: m.y - 6,
    right: m.x + 6,
    bottom: m.y + 6
  }));

  const placedLabels: LabelRect[] = [];
  const sorted = items.slice().sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    return a.priority - b.priority;
  });

  const maxNameLen = zoom >= 14.5 ? 24 : viewportW < 560 ? 15 : 19;
  const dirs: MarkerLabelPlacement[] = ["top", "right", "left", "bottom"];

  const fitsBox = (candidate: LabelRect, selfId: string, pad = 4): boolean => {
    if (!isInsideViewport(candidate, viewportW, viewportH, 4)) return false;
    for (const existing of placedLabels) {
      if (rectsOverlap(candidate, existing, pad)) return false;
    }
    for (let i = 0; i < items.length; i++) {
      if (items[i].id === selfId) continue;
      if (rectsOverlap(candidate, pinBoxes[i], 2)) return false;
    }
    return true;
  };

  for (const item of sorted) {
    const displayName = formatMapDestinationLabel(item.destination, {
      full: item.isSelected,
      maxLen: maxNameLen
    });
    const { w, h } = estimateLabelSize(
      displayName,
      item.fareText,
      item.discountedFareText,
      item.stacked || item.isSelected
    );

    if (item.isSelected) {
      const box = rectForPlacement(item.x, item.y, w, h, "top");
      placedLabels.push(box);
      result.set(item.id, {
        placement: "top",
        compact: false,
        mode: "full",
        displayName,
        labelBox: box
      });
      continue;
    }

    let chosenPlacement: MarkerLabelPlacement | null = null;
    let chosenBox: LabelRect | null = null;

    for (const dir of dirs) {
      const candidate = rectForPlacement(item.x, item.y, w, h, dir);
      if (fitsBox(candidate, item.id, 4)) {
        chosenPlacement = dir;
        chosenBox = candidate;
        break;
      }
    }

    if (chosenPlacement && chosenBox) {
      placedLabels.push(chosenBox);
      result.set(item.id, {
        placement: chosenPlacement,
        compact: false,
        mode: "full",
        displayName,
        labelBox: chosenBox
      });
      continue;
    }

    // Fallback 1: sleek compact fare price pill (e.g., ₱32.00) so passengers still see prices directly
    const mini = estimateMiniFareSize(item.fareText);
    for (const dir of dirs) {
      const candidate = rectForPlacement(item.x, item.y, mini.w, mini.h, dir);
      if (fitsBox(candidate, item.id, 3)) {
        chosenPlacement = dir;
        chosenBox = candidate;
        break;
      }
    }

    if (chosenPlacement && chosenBox) {
      placedLabels.push(chosenBox);
      result.set(item.id, {
        placement: chosenPlacement,
        compact: false,
        mode: "mini",
        displayName,
        labelBox: chosenBox
      });
    } else {
      // Fallback 2: extremely crowded cluster — sleek pin dot; full stacked card reveals on hover/focus/tap
      result.set(item.id, {
        placement: "top",
        compact: true,
        mode: "dot",
        displayName,
        labelBox: null
      });
    }
  }

  return result;
}
