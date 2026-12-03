# Security Specification — 네모 세기 (Nemo Segi)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is strictly denied for both read and write.
2. **Owner-Only Profiles & Run History**: `/users/{userId}` and `/users/{userId}/runs/{runId}` are readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`. Subcollection `/runs/{runId}` enforces the Master Gate via `get(/databases/$(database)/documents/users/$(userId))`.
3. **Zero PII on Leaderboard**: `/leaderboard/{entryId}` stores only public gameplay metrics (`nickname`, `mode`, `score`, `solvedCount`, `accuracy`, `elapsedMs`, `isPublic: true`) and never stores email, phone, or private account data.
4. **Deterministic Leaderboard Keys**: Every `/leaderboard/{entryId}` document ID must equal `{uid}_{mode}`, preventing multi-entry leaderboard flooding by a single user.
5. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on both create and update. `uid`, `mode`, and `isPublic` are immutable after creation.
6. **Strict Bounds & Anti-Shadow Fields**: Every write passes `isValid[Entity](incoming())` enforcing exact allowed/required keys (`hasAll` + `hasOnly`), string lengths (`nickname` 1..24 chars), numeric ranges (`score` 0..100000, `accuracy` 0..100), and regex ID guards (`^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Profile**: Authenticated user `alice` tries to create `/users/bob` with `{ uid: "bob", ... }`.
2. **Shadow / Ghost Field Injection**: User `alice` tries to write `/leaderboard/alice_speed` including an extra key `{ isAdmin: true }`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create a leaderboard entry.
4. **Deterministic Key Bypass**: User `alice` tries to create `/leaderboard/alice_fake_2` to occupy multiple leaderboard ranks.
5. **Score Downgrade / Value Poisoning**: User `alice` tries to update `/leaderboard/alice_speed` with `score: "999999"` (string) or `score: 999999999` (out of range).
6. **Nickname Length Overflow**: User `alice` submits a 500-character nickname on `/users/alice` or `/leaderboard/alice_speed`.
7. **Timestamp Forgery**: User `alice` submits a backdated client timestamp for `createdAt` or `updatedAt` instead of `request.time`.
8. **Immutable Field Tampering**: User `alice` tries to change `mode` from `"speed"` to `"survival"` or alter `createdAt` during an update.
9. **Orphaned Leaderboard Write**: User `alice` tries to create `/leaderboard/alice_speed` before creating `/users/alice`.
10. **Cross-User Profile Read**: Authenticated user `bob` attempts `get` on `/users/alice` or `list` on `/users/alice/runs`.
11. **Mutable Run History Tampering**: User `alice` attempts to `update` an existing `/users/alice/runs/run_1` record.
12. **Path ID Poisoning**: Attacker attempts `create` with a 200-character or special-character document ID like `alice$../admin`.
