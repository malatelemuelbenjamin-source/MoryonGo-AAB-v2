/**
 * Phase 0 Security Rules Test Specification ("Dirty Dozen" adversarial payloads)
 * for MoryonGo Firestore Rules (`firestore.rules`).
 *
 * Designed to execute against the Firebase Firestore Emulator with
 * `@firebase/rules-unit-testing` when a Java runtime & emulator are available.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: "unauthenticated" | "commuter_u1" | "commuter_u2" | "unverified_u1" | "admin";
  operation: "get" | "list" | "create" | "update" | "delete";
  path: string;
  payload?: Record<string, unknown>;
  expected: "DENY" | "ALLOW";
}

export const DIRTY_DOZEN_CASES: readonly DirtyDozenCase[] = [
  {
    id: 1,
    name: "Unauthenticated profile read",
    actor: "unauthenticated",
    operation: "get",
    path: "/users/u1",
    expected: "DENY"
  },
  {
    id: 2,
    name: "Role self-escalation on create",
    actor: "commuter_u1",
    operation: "create",
    path: "/users/u1",
    payload: {
      uid: "u1",
      displayName: "Attacker",
      email: "u1@example.com",
      role: "admin",
      discountType: "regular",
      homeMunicipality: "Boac",
      language: "en"
    },
    expected: "DENY"
  },
  {
    id: 3,
    name: "Role self-escalation on update",
    actor: "commuter_u1",
    operation: "update",
    path: "/users/u1",
    payload: { role: "admin" },
    expected: "DENY"
  },
  {
    id: 4,
    name: "Non-admin PII enumeration via list /users",
    actor: "commuter_u1",
    operation: "list",
    path: "/users",
    expected: "DENY"
  },
  {
    id: 5,
    name: "Cross-user subcollection read",
    actor: "commuter_u1",
    operation: "get",
    path: "/users/u2/savedPlaces/home_1",
    expected: "DENY"
  },
  {
    id: 6,
    name: "UID spoofing in savedPlaces create",
    actor: "commuter_u1",
    operation: "create",
    path: "/users/u1/savedPlaces/home_1",
    payload: {
      id: "home_1",
      uid: "u2",
      label: "Home",
      name: "Boac Poblacion",
      lat: 13.4463,
      lng: 121.84
    },
    expected: "DENY"
  },
  {
    id: 7,
    name: "Orphaned ride log write without parent /users/{uid}",
    actor: "commuter_u1",
    operation: "create",
    path: "/users/u1/rideLogs/log_1",
    payload: {
      id: "log_1",
      uid: "u1",
      source: "smart_ride",
      startedAtMs: 1700000000000,
      endedAtMs: 1700000600000,
      manilaTimestamp: "Dec 8, 2026 10:00 AM",
      vehicleType: "tricycle",
      passengerType: "regular",
      originName: "Boac Market",
      destinationName: "Tampus",
      destinationMunicipality: "Boac",
      distanceKm: 2.1,
      durationSec: 600,
      farePhp: 20,
      fareStatus: "approved_final"
    },
    expected: "DENY"
  },
  {
    id: 8,
    name: "Client-forged createdAt backdating",
    actor: "commuter_u1",
    operation: "update",
    path: "/users/u1",
    payload: { createdAt: "2020-01-01T00:00:00Z" },
    expected: "DENY"
  },
  {
    id: 9,
    name: "Unknown extra field injection",
    actor: "commuter_u1",
    operation: "update",
    path: "/users/u1",
    payload: { isSuperUser: true },
    expected: "DENY"
  },
  {
    id: 10,
    name: "Oversized displayName string DoS (>100 chars)",
    actor: "commuter_u1",
    operation: "update",
    path: "/users/u1",
    payload: { displayName: "A".repeat(150) },
    expected: "DENY"
  },
  {
    id: 11,
    name: "Invalid WGS84 latitude & negative fare poison",
    actor: "commuter_u1",
    operation: "create",
    path: "/users/u1/savedPlaces/bad_coord",
    payload: {
      id: "bad_coord",
      uid: "u1",
      label: "Bad",
      name: "Mars",
      lat: 999,
      lng: 121.84
    },
    expected: "DENY"
  },
  {
    id: 12,
    name: "Unverified email & javascript: photoURL injection",
    actor: "unverified_u1",
    operation: "update",
    path: "/users/u1",
    payload: { photoURL: "javascript:alert(1)" },
    expected: "DENY"
  }
];
