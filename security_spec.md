# MoryonGo Firestore Security Specification

## 1. Roles & Authorization Model
- **Unauthenticated**: Zero read/write access across the entire database (global default-deny).
- **Verified Commuter (`isOwner(userId)` + `email_verified == true`)**:
  - `get`, `create`, `update`, `delete` own `/users/{userId}` document.
  - `create` strictly locks `role == 'commuter'`, `uid == request.auth.uid`, and `email == request.auth.token.email`.
  - `update` restricted to profile preference keys (`displayName`, `photoURL`, `discountType`, `homeMunicipality`, `language`, `updatedAt`); `uid`, `email`, `role`, and `createdAt` are strictly immutable.
  - `list` on `/users` is FORBIDDEN for non-admins (prevents PII/email enumeration).
  - Full CRUD on own `/users/{userId}/savedPlaces/{placeId}` and `/users/{userId}/rideLogs/{logId}`, gated behind parent `/users/{userId}` document existence & UID match (Master Gate).
- **Verified Admin (`isAdmin()`)**:
  - Either has document `/admins/{request.auth.uid}` OR matches the bootstrapped app owner email (`lemuelbenjamin.malate@gmail.com`) with `request.auth.token.email_verified == true`.
  - May read/manage `/admins/{userId}` and inspect `/users/{userId}` for support.

## 2. Entity Data Invariants
- **`/users/{userId}` (`UserProfile`)**:
  - `uid`: string, `== userId == request.auth.uid`, length `1..128`.
  - `displayName`: string, trimmed non-empty, length `1..100`.
  - `email`: string, valid email format, length `3..200`, equals `request.auth.token.email` on self-create.
  - `photoURL` (optional): `null` or `https://` URL string, length `<= 500`.
  - `role`: enum `['commuter', 'driver', 'admin']`; must equal `'commuter'` on non-admin create and immutable on non-admin update.
  - `discountType`: enum `['regular', 'student', 'senior', 'pwd']`.
  - `homeMunicipality`: enum `['Boac', 'Mogpog', 'Gasan', 'Buenavista', 'Torrijos', 'Santa Cruz']`.
  - `language`: enum `['en', 'fil']`.
  - `createdAt`: Firestore timestamp `== request.time` on create; immutable on update.
  - `updatedAt`: Firestore timestamp `== request.time` on create and update.
- **`/users/{userId}/savedPlaces/{placeId}` (`SavedPlaceDoc`)**:
  - Valid `placeId` (`^[a-zA-Z0-9_-]{1,120}$`), `id == placeId`, `uid == userId`.
  - `label` (`1..60`), `name` (`1..160`), `lat` (`-90..90`), `lng` (`-180..180`).
  - `createdAt == request.time` (immutable on update), `updatedAt == request.time`.
- **`/users/{userId}/rideLogs/{logId}` (`RideLogDoc`)**:
  - Valid `logId` (`^[a-zA-Z0-9_-]{1,120}$`), `id == logId`, `uid == userId`.
  - `distanceKm` (`0..2000`), `durationSec` (`0..604800`), `farePhp` (optional `null` or `0..100000`).
  - `startedAtMs` (`> 0`), `endedAtMs` (`>= startedAtMs`).
  - Enum constraints on `source`, `vehicleType`, `passengerType`, `fareStatus`.
  - Bounded string sizes on `originName`, `destinationName`, `destinationMunicipality`, `manilaTimestamp`, optional `tripCode`, optional `notes`.
  - Strict `request.time` timestamps.

## 3. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated read/write probe**: Unauthenticated `get`/`list`/`create` on `/users/u1` → **DENY**.
2. **Self-escalation on create**: User `u1` creates `/users/u1` with `role: "admin"` → **DENY**.
3. **Self-escalation on update**: User `u1` updates `/users/u1` changing `role` from `"commuter"` to `"admin"` → **DENY**.
4. **PII enumeration (`list` on `/users`)**: Non-admin authenticated user calls `list` on `/users` → **DENY**.
5. **Cross-user read/write**: User `u1` reads or writes `/users/u2` or `/users/u2/savedPlaces/p1` → **DENY**.
6. **UID spoofing in subcollection**: User `u1` creates `/users/u1/savedPlaces/p1` with `uid: "u2"` or `id: "other"` → **DENY**.
7. **Orphaned subcollection write**: User `u1` writes `/users/u1/rideLogs/r1` when parent `/users/u1` does not exist → **DENY**.
8. **Timestamp spoofing / backdating**: User `u1` creates `/users/u1` with client-forged `createdAt` or alters `createdAt` on update → **DENY**.
9. **Unknown extra field injection**: User `u1` includes unexpected key `isSuperUser: true` on `/users/u1` or `/savedPlaces/p1` → **DENY**.
10. **Storage DoS / oversized string**: User `u1` submits `displayName` > 100 chars or `notes` > 400 chars → **DENY**.
11. **Out-of-range coordinate / fare poison**: User `u1` writes `savedPlaces` with `lat: 999` or `rideLogs` with `farePhp: -50` or `endedAtMs < startedAtMs` → **DENY**.
12. **Unverified email & XSS URI scheme**: Unverified auth token writes profile, or verified user sets `photoURL: "javascript:alert(1)"` → **DENY**.
