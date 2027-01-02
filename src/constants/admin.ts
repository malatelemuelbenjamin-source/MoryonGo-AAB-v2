/**
 * Admin allowlist shared by auth checks and Firestore service helpers.
 * Access is limited to these two verified email addresses.
 */
export const ADMIN_EMAILS = ["lemuelbenjamin.malate@gmail.com", "malate.lemuelbenjamin@marsu.edu.ph"];

export function isAdminEmail(email: string | null | undefined): boolean {
  return ADMIN_EMAILS.includes((email || "").toLowerCase().trim());
}
