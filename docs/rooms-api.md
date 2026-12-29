# SyncRoom — Listening Room Management API (Phase 05)

All `/api/rooms` endpoints require a valid Supabase Bearer JWT (`Authorization: Bearer <token>`). Internal database IDs are never exposed in invitation URLs or responses; rooms are addressed by their cryptographically generated unique `code`.

## Endpoints

| Method | Path | Role / Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/rooms` | Authenticated | Atomically creates a room and inserts the creator as `OWNER` member |
| `GET` | `/api/rooms` | Authenticated | Lists active `ownedRooms` and `joinedRooms` for the caller |
| `POST` | `/api/rooms/join` | Authenticated | Joins an active, non-expired room by `{ "code": "..." }` (transaction-safe capacity check) |
| `GET` | `/api/rooms/:roomCode` | Member/Owner (private) or Auth (public) | Retrieves room details (`410` if closed, `403` if private non-member) |
| `PATCH` | `/api/rooms/:roomCode` | Owner only | Updates `name`, `description`, `privacy`, `maxMembers`, or `expiresInHours` |
| `DELETE` | `/api/rooms/:roomCode` | Owner only | Closes the room (`status = CLOSED`) |
| `POST` | `/api/rooms/:roomCode/leave` | Member only | Leaves the room (`409` if owner tries to leave without transfer/closure) |
| `GET` | `/api/rooms/:roomCode/members` | Member/Owner (private) or Auth (public) | Lists room members ordered by role and join date |
| `DELETE` | `/api/rooms/:roomCode/members/:username` | Owner only | Removes a non-owner member |
| `POST` | `/api/rooms/:roomCode/transfer-ownership` | Owner only | Explicitly transfers ownership to an existing member inside a transaction |

## Room Lifecycle & Cleanup

- `status` uses the PostgreSQL `RoomStatus` enum (`ACTIVE`, `CLOSED`).
- If `expiresAt` is in the past, the API treats the room as `EXPIRED` and prevents joining (`410 Gone`).
- `cleanupExpiredRooms()` in `backend/src/services/room.service.ts` is a reusable service function that transitions expired `ACTIVE` rooms to `CLOSED` and can be wired to any future scheduler.

## Ownership & Departure Policy

- Owners cannot silently leave a room (`409 Conflict`).
- They must either transfer ownership explicitly via `POST /api/rooms/:roomCode/transfer-ownership` or close the room via `DELETE /api/rooms/:roomCode`.
