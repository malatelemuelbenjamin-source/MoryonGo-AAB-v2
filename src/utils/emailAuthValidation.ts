export type EmailAuthFieldErrorCode =
  | "email_required"
  | "email_invalid"
  | "name_required"
  | "name_length"
  | "password_required"
  | "password_short"
  | "password_long"
  | "password_weak"
  | "confirm_required"
  | "confirm_mismatch";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MIN_DISPLAY_NAME_LENGTH = 2;
export const MAX_DISPLAY_NAME_LENGTH = 60;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trim and lowercase an email so Firebase and profile comparisons stay consistent. */
export function normalizeAuthEmail(raw: string): string {
  return (raw || "").trim().toLowerCase();
}

export function normalizeDisplayName(raw: string): string {
  return (raw || "").replace(/\s+/g, " ").trim();
}

export function validateAuthEmail(raw: string): EmailAuthFieldErrorCode | null {
  const email = normalizeAuthEmail(raw);
  if (!email) return "email_required";
  if (email.length > 200 || !EMAIL_PATTERN.test(email)) return "email_invalid";
  return null;
}

export function validateDisplayName(raw: string): EmailAuthFieldErrorCode | null {
  const name = normalizeDisplayName(raw);
  if (!name) return "name_required";
  if (name.length < MIN_DISPLAY_NAME_LENGTH || name.length > MAX_DISPLAY_NAME_LENGTH) {
    return "name_length";
  }
  return null;
}

/** Passwords need 8+ characters with at least one letter and one number. */
export function validateAuthPassword(raw: string): EmailAuthFieldErrorCode | null {
  const password = raw || "";
  if (!password) return "password_required";
  if (password.length < MIN_PASSWORD_LENGTH) return "password_short";
  if (password.length > MAX_PASSWORD_LENGTH) return "password_long";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "password_weak";
  return null;
}

export function validatePasswordConfirmation(
  password: string,
  confirmation: string
): EmailAuthFieldErrorCode | null {
  if (!confirmation) return "confirm_required";
  if (password !== confirmation) return "confirm_mismatch";
  return null;
}

export interface PasswordStrength {
  /** 0 = empty, 1 = weak, 2 = fair, 3 = good, 4 = strong */
  level: 0 | 1 | 2 | 3 | 4;
  score: 0 | 1 | 2 | 3 | 4;
}

/** Lightweight strength meter for the sign-up form (guidance only, not a gate). */
export function evaluatePasswordStrength(raw: string): PasswordStrength {
  const password = raw || "";
  if (!password) return { level: 0, score: 0 };
  let points = 0;
  if (password.length >= MIN_PASSWORD_LENGTH) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/[0-9]/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;
  const level = points >= 5 ? 4 : points >= 4 ? 3 : points >= 3 ? 2 : 1;
  return { level, score: level };
}
