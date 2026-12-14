# Security Specification — CineMetric Watch Journal & Factual RAG Corpus

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read or written by the verified owner (`request.auth.uid == userId` and `request.auth.token.email_verified == true`), with `uid` immutable and matching `userId`.
2. A `WatchedEntry` document at `/users/{userId}/watched/{itemId}` cannot exist without an initialized parent `/users/{userId}` profile owned by `request.auth.uid`, and its `ownerId` and `itemId` fields must remain immutable and equal to `userId` and `{itemId}` respectively.
3. A `RagWork` document at `/users/{userId}/ragWorks/{workId}` cannot exist without a verified parent `/users/{userId}` profile owned by `request.auth.uid`, enforces strict key allowlists, bounded arrays (`<= 6` items, string element check), numeric score bounds (`0 <= popularityIndex, funScore <= 100`), and immutable `ownerId`/`workId`/`createdAt`.
4. A `DailySnapshot` document at `/users/{userId}/dailySnapshots/{snapshotId}` cannot exist without a verified parent `/users/{userId}` profile owned by `request.auth.uid`, requires `YYYY-MM-DD` `snapshotDate`, non-negative audience counts, bounded scores (`0..100`), and immutable `ownerId`/`snapshotId`/`workId`/`snapshotDate`/`createdAt`.
5. All writes enforce strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), server-verified timestamps (`request.time`), regex-hardened IDs (`^[a-zA-Z0-9_\-]+$`), and bounded string sizes.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/{uid}`, `/users/{uid}/ragWorks/{workId}`, or `/users/{uid}/dailySnapshots/{id}` (`auth == null`).
2. Unverified email user (`email_verified == false`) attempting to create `/users/{uid}` or subcollection records.
3. Cross-user read (`auth.uid == "attacker"` reading `/users/victim/watched/exhuma` or `/users/victim/ragWorks/exhuma`).
4. Cross-user list query without matching `ownerId == request.auth.uid` on `/users/victim/watched`, `/ragWorks`, or `/dailySnapshots`.
5. Identity spoofing on create: `{ ownerId: "other-uid", ... }` under `/users/{auth.uid}/ragWorks/{workId}`.
6. Shadow/ghost field injection on create: `/users/{uid}/ragWorks/{workId}` containing extra `{ role: "admin" }` or `{ verifiedByAdmin: true }`.
7. Orphan subcollection write: writing `/users/{uid}/ragWorks/w1` or `/users/{uid}/dailySnapshots/s1` when parent `/users/{uid}` does not exist.
8. Oversized ID / ID poisoning: creating `/users/{uid}/ragWorks/` with a 300-character or punctuation-containing `workId`.
9. Client-forged timestamp: creating `RagWork` or `DailySnapshot` with `createdAt` set to a past client timestamp instead of `request.time`.
10. Score/array abuse: `funScore: 999`, `platforms: [1,2,3,4,5,6,7,8]`, or non-string array element in `sourceUrls`.
11. Immutable field tampering on update: changing `ownerId`, `workId`, `snapshotDate`, or `createdAt` during update.
12. Oversized string DoS: setting `criticSummary` > 800 chars, `title` > 140 chars, or `sourceLabel` > 80 chars.
