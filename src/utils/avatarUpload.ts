export const MAX_AVATAR_DATA_URL_LENGTH = 28000;
export const MAX_RAW_AVATAR_FILE_BYTES = 10 * 1024 * 1024;
export const AVATAR_SIZE_PX = 160;
export const ALLOWED_AVATAR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp"
] as const;

const AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidAvatarDataUrl(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    raw.length > 0 &&
    raw.length <= MAX_AVATAR_DATA_URL_LENGTH &&
    AVATAR_DATA_URL_REGEX.test(raw)
  );
}

export function sanitizeAvatarDataUrl(raw: unknown): string | null {
  return isValidAvatarDataUrl(raw) ? raw : null;
}

const AVATAR_STORAGE_PREFIX = "moryongo.avatar.v1.";

function getAvatarStorageKey(uid: string): string {
  const safe = (uid || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return `${AVATAR_STORAGE_PREFIX}${safe || "guest"}`;
}

export function readStoredCustomAvatar(uid: string | null | undefined): string | null {
  if (!uid || typeof window === "undefined") return null;
  try {
    return sanitizeAvatarDataUrl(window.localStorage.getItem(getAvatarStorageKey(uid)));
  } catch {
    return null;
  }
}

export function writeStoredCustomAvatar(uid: string | null | undefined, dataUrl: string | null): void {
  if (!uid || typeof window === "undefined") return;
  try {
    if (dataUrl === null) {
      window.localStorage.removeItem(getAvatarStorageKey(uid));
      return;
    }
    const safe = sanitizeAvatarDataUrl(dataUrl);
    if (safe) {
      window.localStorage.setItem(getAvatarStorageKey(uid), safe);
    }
  } catch {
    // ignore storage errors
  }
}

export function validateAvatarFile(file: {
  type: string;
  size: number;
  name?: string;
}): { ok: true } | { ok: false; errorEn: string; errorFil: string } {
  const normalizedType = (file.type || "").toLowerCase().trim();
  const normalizedName = (file.name || "").toLowerCase().trim();
  const blockedTypes = new Set(["image/svg+xml", "text/html", "application/javascript", "text/xml"]);
  const allowedExtraMimes = new Set([
    "image/jpg",
    "image/pjpeg",
    "image/x-png",
    "image/gif",
    "image/heic",
    "image/heif"
  ]);
  const hasAllowedExt = /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(normalizedName);
  const isAllowedMime =
    ALLOWED_AVATAR_MIME_TYPES.includes(
      normalizedType as (typeof ALLOWED_AVATAR_MIME_TYPES)[number]
    ) || allowedExtraMimes.has(normalizedType);

  if (blockedTypes.has(normalizedType) || (!isAllowedMime && !(normalizedType === "" && hasAllowedExt))) {
    return {
      ok: false,
      errorEn: "Please choose a JPG, PNG, or WebP image file.",
      errorFil: "Pumili ng JPG, PNG, o WebP na larawan."
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      errorEn: "The selected image file is empty.",
      errorFil: "Walang laman ang napiling larawan."
    };
  }
  if (file.size > MAX_RAW_AVATAR_FILE_BYTES) {
    return {
      ok: false,
      errorEn: "Image is too large. Please pick a photo under 10 MB.",
      errorFil: "Masyadong malaki ang larawan. Pumili ng mas mababa sa 10 MB."
    };
  }
  return { ok: true };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read file."));
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function encodeSquareCanvas(sourceCanvas: HTMLCanvasElement, size: number, qualities: number[]): string | null {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(sourceCanvas, 0, 0, size, size);
  for (const quality of qualities) {
    const candidate = c.toDataURL("image/jpeg", quality);
    if (isValidAvatarDataUrl(candidate)) return candidate;
  }
  return null;
}

export async function processAvatarImageFile(
  file: File
): Promise<
  { ok: true; dataUrl: string } | { ok: false; errorEn: string; errorFil: string }
> {
  const check = validateAvatarFile({ type: file.type, size: file.size, name: file.name });
  if (!check.ok) return check;

  if (typeof document === "undefined" || typeof URL === "undefined") {
    return {
      ok: false,
      errorEn: "Photo upload is only available inside the browser or app.",
      errorFil: "Sa browser o app lang puwede mag-upload ng larawan."
    };
  }

  let objectUrl: string | null = null;
  try {
    let img: HTMLImageElement;
    try {
      objectUrl = URL.createObjectURL(file);
      img = await loadImageElement(objectUrl);
    } catch {
      const rawDataUrl = await readFileAsDataUrl(file);
      img = await loadImageElement(rawDataUrl);
    }
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width <= 0 || height <= 0) {
      return {
        ok: false,
        errorEn: "Invalid image dimensions.",
        errorFil: "Hindi valid ang sukat ng larawan."
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        ok: false,
        errorEn: "Could not prepare photo encoder on this device.",
        errorFil: "Hindi maihanda ang photo uploader sa device na ito."
      };
    }

    // Center-crop to a square so portrait/landscape photos look balanced
    const side = Math.min(width, height);
    const sx = Math.max(0, (width - side) / 2);
    const sy = Math.max(0, (height - side) / 2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

    const qualities = [0.78, 0.68, 0.58, 0.48, 0.38];
    for (const quality of qualities) {
      const candidate = canvas.toDataURL("image/jpeg", quality);
      if (isValidAvatarDataUrl(candidate)) {
        return { ok: true, dataUrl: candidate };
      }
    }

    // Fallback: smaller 128px or 96px avatar for unusually high-entropy photos
    const small128 = encodeSquareCanvas(canvas, 128, [0.55, 0.42]);
    if (small128) return { ok: true, dataUrl: small128 };
    const small96 = encodeSquareCanvas(canvas, 96, [0.55, 0.4]);
    if (small96) return { ok: true, dataUrl: small96 };

    return {
      ok: false,
      errorEn: "Could not compress this image small enough for safe cloud sync.",
      errorFil: "Hindi mapaliit nang sapat ang larawan para ligtas na ma-save."
    };
  } catch {
    return {
      ok: false,
      errorEn: "Failed to read the selected image. Try another JPG/PNG photo.",
      errorFil: "Hindi mabasa ang napiling larawan. Subukan ang ibang JPG/PNG na photo."
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
