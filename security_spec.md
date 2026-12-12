# Security Specification — Welding Store Inventory

## 1. Data Invariants
1. **Verified Google Identity Gate**: Only authenticated users with `request.auth.token.email_verified == true` and `request.auth.token.firebase.sign_in_provider == 'google.com'` may access their own `/users/{userId}/...` documents.
2. **Strict Tenant, Member & PII Isolation**: A user with UID `A` can never read, list, create, update, or delete any document under `/users/{B}/...` unless `B == A` or `A` holds a verified `/users/{B}/members/{A}` record atomically linked to an accepted `/invites/{inviteId}` for `A`'s verified email. PII (`/users/{userId}/private/profile`) stays strictly owner-only.
3. **No Privilege Escalation / Shadow Fields**: Every write must match `keys().hasAll(...) && keys().hasOnly(...)` and every update must pass `affectedKeys().hasOnly(...)` alongside full schema and numeric range validation (`0 <= val <= 10,000,000` for stock/balance; `0 < val <= 10,000,000` for quantity). Co-managers can add new items, adjust `currentStock` via Stock In/Out transactions, and append logs; they cannot edit existing product metadata, delete items/logs, or alter owner membership/invites.
4. **Immutable Ownership & Server Timestamps**: `ownerId` and `createdAt` cannot be forged on create (`ownerId == userId`, `createdAt == request.time`) and cannot be altered on update.
5. **Audit Log Integrity**: Transaction logs (`/users/{userId}/logs/{logId}`) must reference a valid existing or batch-created item owned by the store (`getAfter(...).data.ownerId == userId`). Co-managers may only read and append logs; only the verified owner may update editable transaction details (`quantity`, `balanceAfter`, `supplier`, `challanNo`, `traineeName`, `batch`, `booth`, `note`) or delete logs, while `ownerId`, `type`, `itemId`, `itemName`, `itemSpec`, `unit`, `performedBy`, and `createdAt` remain strictly immutable.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read**: Unauthenticated client attempts `get` on `/users/u1/items/item-1`.
2. **Unverified email write**: Authenticated user with `email_verified: false` attempts `create` on `/users/u1/private/profile`.
3. **Cross-user read/list**: User `u2` (`email_verified: true`) attempts `list` on `/users/u1/items`.
4. **Cross-user write**: User `u2` attempts `create` on `/users/u1/items/item-x` with `ownerId: 'u2'`.
5. **Owner spoofing**: User `u1` attempts `create` on `/users/u1/items/item-x` with `ownerId: 'u2'`.
6. **Self-assigned admin role**: User `u1` attempts `create` on `/users/u1/private/profile` with `role: 'admin'`.
7. **Shadow / ghost field injection**: User `u1` adds `isVerified: true` to `/users/u1/items/item-x`.
8. **Invalid path ID poisoning**: User `u1` writes to `/users/user1/items/bad..id$1` (fails `isValidId`).
9. **Client timestamp forgery**: User `u1` sets `createdAt` to a client string instead of `request.time`.
10. **Negative stock / invalid quantity**: User `u1` sets `currentStock: -5` on an item or `quantity: 0` on a log.
11. **Value poisoning / oversized string**: User `u1` updates `name` to a 500-char string (exceeds `120`).
12. **Audit log tampering / co-manager escalation**: Authorized co-manager `u2` attempts `update` or `delete` on `/users/u1/logs/log-1`, OR owner `u1` attempts to mutate `type`/`itemId`/`createdAt` on `/users/u1/logs/log-1`, OR creates an orphan log referencing a non-existent `itemId`.
