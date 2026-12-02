# Security Summary

## Reviewed Files
- `/firestore.rules`
- `/index.html`
- `/src/App.tsx`
- `/src/services/firestoreInventory.ts`
- `/src/utils/exportUtils.ts`
- `/src/components/SettingsModal.tsx`
- `/src/services/sheetsSync.ts`

## Issues Resolved
| Area | Issue | Resolution |
| :--- | :--- | :--- |
| Authentication & Provider Lock | Auth checks only verified `emailVerified` without enforcing Google OAuth provider identity at both UI and database rule layers. | Enforced `request.auth.token.firebase.sign_in_provider == 'google.com'` in `firestore.rules` (`isEmailVerified`) and `isVerifiedGoogleUser` / `ensureUserProfile` in `src/App.tsx` and `src/services/firestoreInventory.ts`. |
| Browser Session & Cross-Account Cache Leak | Google Sheets Web App URL and sync timestamp were stored under global `localStorage` keys (`weldstore_sheets_url_v1`), allowing a subsequent user on a shared browser to read or overwrite the prior account's sync endpoint. | Scoped sync URL and local cache keys per `uid` (`weldstore_sheets_url_user_${uid}`, `weldstore_last_sync_user_${uid}`), and added `clearUserLocalCache` on sign-out, failed verification, and auto-logout. |
| Unattended Session & Bulk Overwrite Risk | Signed-in sessions remained open indefinitely on shared workshop devices and permitted bulk replacement (`syncPull`, JSON restore, reset) without recent authentication. | Added a 30-minute inactivity auto-logout timer in `src/App.tsx` and `verifyRecentSession` (`reauthenticateWithPopup`) requiring Google verification within the last 15 minutes before bulk-destructive actions. |
| Firestore Ownership & Numeric Bounds | `isNonNegativeNumber` and `isPositiveNumber` lacked an upper ceiling, and `isVerifiedOwner` did not explicitly validate `userId` format or verify `existing().ownerId == request.auth.uid` on every `get`/`list`/`update`/`delete` match block. | Bounded stock/quantity numbers to `<= 10,000,000` in `firestore.rules`, `firestoreInventory.ts`, and `exportUtils.ts`; added `isValidId(userId)` and explicit `existing().ownerId == request.auth.uid` checks on all user-scoped read/write rules. |
| CSV Formula Injection & Oversized Backup Imports | Spreadsheet exports did not neutralize leading formula characters (`=`, `+`, `-`, `@`), and JSON backup import lacked file-size and record-count caps. | Added formula prefix quoting (`'`) in `escapeCsvCell`, enforced a 5 MB file limit in `SettingsModal.tsx` and `parseJsonBackup`, and capped backup imports at 1,000 items and 5,000 logs with field clamping. |
| Referrer Leakage & Async Error Handling | Missing referrer policy meta tag and unawaited bulk restore/reset handlers could leak page referrers or mask re-authentication failures. | Added `<meta name="referrer" content="strict-origin-when-cross-origin" />` in `/index.html` and converted `onRestoreJson` / `onResetSampleData` to awaited promises with user-visible error feedback. |

## Safeguards Verified
| Safeguard | Mechanism | Scope & Notes |
| :--- | :--- | :--- |
| Default-Deny Database Rules | `match /{document=**} { allow read, write: if false; }` | All collections outside explicit user-owned subcollections are denied. |
| Strict Per-UID Tenant Isolation | `isVerifiedOwner(userId)` + `ownerId == request.auth.uid` + `where('ownerId', '==', userId)` | Prevents cross-user document reads, listings, and writes across `/users/{userId}/...`. |
| Append-Only Audit Logs | `allow update: if false;` + `getAfter(...)` item ownership check | Prevents historical transaction tampering and orphan log creation. |
| Safe Apps Script URL Validation | `validateAppsScriptUrl` enforces HTTPS `script.google.com/macros/s/.../exec` | Blocks non-HTTPS or arbitrary third-party webhook destinations. |
| Dependency Audit | `bun audit` checked transitive packages | Flagged only `@grpc/grpc-js` (Node/compat transitive) and `cross-spawn` (ESLint dev CLI); neither runs in the Vite browser bundle. |

## PoC Verification

### 1. Non-Google Provider or Cross-Account Firestore Access Blocked
1. **Scenario**: An unverified account, non-Google auth token, or signed-in user `uidB` attempts to `get`, `list`, `create`, or `update` documents under `/users/uidA/items/{itemId}` or `/users/uidA/private/profile`.
2. **Trace**:
   - In `/firestore.rules`, `isEmailVerified()` (lines 27–33) requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.token.firebase.sign_in_provider == 'google.com'`.
   - `isVerifiedOwner(userId)` (lines 35–37) enforces `isValidId(userId)` and `request.auth.uid == userId`, and every `get`, `list`, `update`, and `delete` rule additionally checks `existing().ownerId == request.auth.uid`.
   - Client-side, `isVerifiedGoogleUser()` (`src/App.tsx:88-91`) signs out and clears local cache (`clearUserLocalCache`) for any non-verified or non-Google session before subscribing.
3. **Result**: Cross-account or non-Google access is rejected with `PERMISSION_DENIED` on Firestore and signed out at the client auth gate.

### 2. Cross-Account Sync URL Leak & Idle Session Persistence Blocked
1. **Scenario**: User A connects a private Google Sheets Web App URL, signs out (or leaves the browser idle for 30+ minutes), and User B signs in on the same device.
2. **Trace**:
   - Sync settings are stored strictly under `weldstore_sheets_url_user_${uid}` and `weldstore_last_sync_user_${uid}` (`src/App.tsx:65-71`).
   - On manual sign-out (`handleSignOut`, `src/App.tsx:392-410`) or 30-minute inactivity (`INACTIVITY_TIMEOUT_MS`, `src/App.tsx:263-299`), `clearUserLocalCache(uid)` deletes User A's cached items, logs, and sync URLs from `localStorage`, resets React state, and invokes `signOut(auth)`.
3. **Result**: User B starts with clean state and cannot see or trigger User A's Google Sheets endpoint.

### 3. Stale Session Blocked From Bulk Data Overwrite
1. **Scenario**: An unattended browser session older than 15 minutes attempts a bulk destructive replacement (`syncPull`, JSON backup restore, or sample-data reset).
2. **Trace**:
   - `syncPull`, `handleRestoreJson`, and `handleResetSampleData` (`src/App.tsx`) invoke `verifyRecentSession(currentUser)` (`src/App.tsx:413-428`).
   - When `Date.now() - lastSignInMs > 15 * 60 * 1000`, `reauthenticateWithPopup(user, googleProvider)` is required and verified against `user.uid` before `replaceAllStoreData` executes.
   - `SettingsModal.tsx` awaits the promise and renders an error banner if re-authentication is cancelled or mismatches.
4. **Result**: Bulk overwrites cannot succeed from a stale session without fresh Google OAuth confirmation.

### 4. CSV Formula Injection & Oversized JSON Backup Blocked
1. **Scenario**: A malicious or malformed item name (`=CMD|' /C calc'!A0`) is exported to CSV, or a backup file larger than 5 MB / containing > 1,000 items or out-of-range stock (`> 10,000,000`) is uploaded.
2. **Trace**:
   - `escapeCsvCell()` (`src/utils/exportUtils.ts:3-12`) prefixes any value matching `/^[=+\-@\t\r]/` with a single quote (`'`) and wraps special characters in escaped double quotes.
   - `SettingsModal.tsx` (`handleFileChange`) rejects files over 5 MB prior to reading, and `parseJsonBackup()` (`src/utils/exportUtils.ts:138-203`) enforces the 5 MB limit, max 1,000 items / 5,000 logs, string length clamping, and numeric clamping (`0` to `10,000,000`), matching `firestore.rules` (`isNonNegativeNumber`, `isPositiveNumber`).
3. **Result**: Exported spreadsheets evaluate cells as literal text, and oversized or poisoned JSON payloads are rejected before reaching Firestore.
