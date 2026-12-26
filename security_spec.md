# Ayan Games Firestore Security Specification

## Data Invariants
1. A `/users/{userId}` document can only be read, created, updated, or deleted by its verified owner (`request.auth.uid == userId`). It holds PII (`email`) and never accepts client-assigned privilege fields (`role`, `isAdmin`, `isCreator`).
2. A `/globalRooms/{roomId}` document contains zero PII, must match document ID `roomId` (`^[A-Z0-9_\-]{3,20}$`), must be created by a verified user with `hostUid == request.auth.uid`, and can only be listed when `isPublic == true && status == 'open'`.
3. Once a `/globalRooms/{roomId}` document reaches terminal `status == 'closed'`, no subsequent updates are allowed.
4. A `/globalRooms/{roomId}` document can only be deleted by its `hostUid`.
5. A `/publicLeaderboard/{userId}` document contains zero PII, can be listed only when `isPublic == true`, and can only be written by its verified owner (`request.auth.uid == userId`).
6. All `createdAt` / `updatedAt` timestamps must strictly equal `request.time`.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing (User)**: Writing `/users/alice` with `uid: "bob"` or as `bob`.
2. **Privilege Escalation (User)**: Creating `/users/alice` with extra shadow field `"isAdmin": true` or `"role": "creator"`.
3. **PII Leak (User)**: Unauthenticated or other-user `get` / `list` on `/users/alice`.
4. **Unverified Admin Email Spoof**: Request where `token.email` matches creator email with `email_verified: false`.
5. **Host Spoofing (GlobalRoom)**: Creating `/globalRooms/ROOM_AB12` with `hostUid: "someone_else"`.
6. **Shadow Field Injection (GlobalRoom)**: Updating `/globalRooms/ROOM_AB12` with `"verified": true`.
7. **ID Poisoning (GlobalRoom)**: Creating `/globalRooms/bad$id with spaces` or 1.5KB room ID.
8. **Value Poisoning (GlobalRoom)**: Updating `playersCount: 999` or `hostName: "<1000 chars>"` or `serverOrigin: "javascript:alert(1)"`.
9. **Terminal State Bypass (GlobalRoom)**: Updating a room whose `existing().status == 'closed'` back to `'open'`.
10. **Forged Timestamp (GlobalRoom)**: Creating a room with client-supplied `createdAt: "2099-01-01T00:00:00Z"` instead of `request.time`.
11. **Broad List Scraping (GlobalRoom)**: Querying `/globalRooms` without `where('isPublic', '==', true)` and `where('status', '==', 'open')`.
12. **Cross-User Leaderboard Tampering**: Writing `/publicLeaderboard/alice` as `bob`.
