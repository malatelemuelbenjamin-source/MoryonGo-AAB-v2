import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePasswordStrength,
  normalizeAuthEmail,
  normalizeDisplayName,
  validateAuthEmail,
  validateAuthPassword,
  validateDisplayName,
  validatePasswordConfirmation
} from "./.bundles/emailAuthValidation.bundle.mjs";

test("email auth: email is normalized and validated", () => {
  assert.equal(normalizeAuthEmail("  User@Example.COM "), "user@example.com");
  assert.equal(validateAuthEmail(""), "email_required");
  assert.equal(validateAuthEmail("   "), "email_required");
  assert.equal(validateAuthEmail("not-an-email"), "email_invalid");
  assert.equal(validateAuthEmail("a@b"), "email_invalid");
  assert.equal(validateAuthEmail("a b@example.com"), "email_invalid");
  assert.equal(validateAuthEmail("  User@Example.com "), null);
});

test("email auth: display name is trimmed and length-limited", () => {
  assert.equal(normalizeDisplayName("  Juan   Dela  Cruz "), "Juan Dela Cruz");
  assert.equal(validateDisplayName(""), "name_required");
  assert.equal(validateDisplayName("A"), "name_length");
  assert.equal(validateDisplayName("A".repeat(61)), "name_length");
  assert.equal(validateDisplayName("Juan Dela Cruz"), null);
});

test("email auth: password needs 8+ characters with a letter and a number", () => {
  assert.equal(validateAuthPassword(""), "password_required");
  assert.equal(validateAuthPassword("Ab1"), "password_short");
  assert.equal(validateAuthPassword("abcdefgh"), "password_weak");
  assert.equal(validateAuthPassword("12345678"), "password_weak");
  assert.equal(validateAuthPassword("Passw0rdx"), null);
  assert.equal(validateAuthPassword("a1" + "x".repeat(127)), "password_long");
});

test("email auth: password confirmation must match", () => {
  assert.equal(validatePasswordConfirmation("Passw0rd", ""), "confirm_required");
  assert.equal(validatePasswordConfirmation("Passw0rd", "Passw0rd2"), "confirm_mismatch");
  assert.equal(validatePasswordConfirmation("Passw0rd", "Passw0rd"), null);
});

test("email auth: password strength meter is bounded 0-4", () => {
  assert.equal(evaluatePasswordStrength("").level, 0);
  assert.equal(evaluatePasswordStrength("abcdefgh").level, 1);
  assert.equal(evaluatePasswordStrength("Passw0rd").level, 2);
  assert.equal(evaluatePasswordStrength("Passw0rd!2026").level, 4);
  for (const sample of ["", "abc", "Passw0rd", "Passw0rd!2026Strong"]) {
    const result = evaluatePasswordStrength(sample);
    assert.ok(result.level >= 0 && result.level <= 4);
    assert.equal(result.score, result.level);
  }
});
