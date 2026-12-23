# Security Spec — IALY 500 kV GIS Real-Time Shared Workspace

## 1. Data Invariants
1. All read/write operations on shared workspace collections require a verified Google account (`request.auth != null && request.auth.token.email_verified == true`).
2. Every document belongs to the canonical workspace `ialy_500kv_shared` (`workspaceId == 'ialy_500kv_shared'`).
3. Every document ID matches `^[a-zA-Z0-9_\-]+$` and is at most 128 characters.
4. Every write records `updatedByUid == request.auth.uid` and `serverUpdatedAt == request.time`.
5. `createdAt` is set strictly to `request.time` on create and is immutable on update.
6. No arbitrary shadow fields are allowed (`keys().hasOnly(...)` on create, `diff().affectedKeys().hasOnly(...)` on update).
7. Every string field and array field has an explicit maximum size guard (including `dataUrl <= 750000` chars on `photos` so documents remain under Firestore's 1 MB cap).
8. `workspace/ialy_500kv_shared` cannot be deleted via client SDKs.
9. Zero email/phone PII is stored in shared collections.

## 2. Dirty Dozen Adversarial Payloads (must return PERMISSION_DENIED)
1. Unauthenticated read of `/towers/1L1`.
2. Verified user spoofing `updatedByUid` to another user's UID on `/inspections/insp-1`.
3. Creating `/routes/route-x` with `email_verified: false`.
4. Injecting a shadow field (`isAdmin: true`) into `/towers/1L1`.
5. Using an invalid 200-char or special-char document ID (`/towers/bad$id`).
6. Creating a `/photos/p-1` document with a `dataUrl` exceeding `750000` characters.
7. Submitting a forged client timestamp for `createdAt` or `serverUpdatedAt` (not equal to `request.time`).
8. Mutating `createdAt` during an update on `/inspections/insp-1`.
9. Setting `workspaceId` to `'other_workspace'` on `/routes/1L`.
10. Setting `status` on `/towers/1L1` to an arbitrary string outside the allowed enum.
11. Attempting to delete `/workspace/ialy_500kv_shared`.
12. Passing an unbounded array (> 50 items) in `defects` on `/towers/1L1`.
