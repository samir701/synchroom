# SyncRoom — Real-Time Socket.IO Architecture (Phase 06)

SyncRoom runs **Socket.IO** attached directly to the existing Express `http.Server` instance (`backend/src/server.ts`). No second HTTP server is created.

## 1. Authentication Flow

1. Frontend retrieves the active Supabase `access_token` from `AuthContext` and sends it in the Socket.IO handshake (`auth: { token }`).
2. Backend middleware (`backend/src/sockets/index.ts`) validates JWT format (`validateJwtFormat`) and verifies the token using `verifyTokenWithSupabase` (reusing the SHA-256 short-TTL JWT cache from `auth.middleware.ts`).
3. The server looks up the corresponding active Prisma `User` record and attaches `identity` and `appUserId` to `socket.data`.
4. Missing, malformed, invalid, or expired tokens are rejected immediately with `AUTH_REQUIRED`, `AUTH_INVALID`, `AUTH_EXPIRED`, or `AUTH_FORBIDDEN`. Access tokens are never logged.
5. On auth failures, the frontend disables automatic reconnection so it never loops with a bad token.

## 2. Events & Payload Contracts

Room naming convention: `room:<ROOM_CODE>` (uppercase).

### Client → Server

| Event | Payload | Authorization / Notes |
| --- | --- | --- |
| `room:join` | `{ roomCode: string }` | Verifies room exists, is `ACTIVE`, not expired, and caller is an owner or `RoomMember` in PostgreSQL. Rate-limited. |
| `room:leave` | `{ roomCode: string }` | Leaves Socket.IO room and updates presence. Does **not** delete database membership. Rate-limited. |
| `room:ping` | `{ roomCode?: string }` | Lightweight heartbeat/diagnostics event. Rate-limited. |

### Server → Client

| Event | Payload | Meaning |
| --- | --- | --- |
| `room:joined` | `{ roomCode: string, onlineCount: number, alreadyJoined: boolean }` | Confirms subscription to the requesting socket |
| `room:left` | `{ roomCode: string, onlineCount: number }` | Confirms unsubscription |
| `room:member-count` | `{ roomCode: string, onlineCount: number }` | Broadcast to all sockets in `room:<CODE>` when unique online users change |
| `room:pong` | `{ timestamp: number, roomCode?: string }` | Response to `room:ping` |
| `room:error` | `{ code: string, message: string }` | Structured non-sensitive error (`INVALID_PAYLOAD`, `ROOM_NOT_FOUND`, `ROOM_CLOSED`, `ROOM_EXPIRED`, `FORBIDDEN`, `RATE_LIMITED`, `SERVER_ERROR`) |

## 3. In-Memory Presence Management

Implemented in `backend/src/sockets/presence.ts`:
- Tracks connected sockets per authenticated `userId` (`Map<string, Set<string>>`), supporting multiple tabs/devices.
- A user stays online while at least one socket is connected.
- `lastSeenAt` in PostgreSQL is updated when the user's first socket connects and when their final socket disconnects.
- Room online counts count **unique online users** per room, not raw tab count.

### Limitations (Phase 06)

- In-memory state is local to a single Node.js process and is **not** shared across horizontally scaled instances.
- Redis / `@socket.io/redis-adapter` is intentionally deferred until multi-instance scaling is needed.
- On server restart, in-memory presence resets and rebuilds naturally as authenticated clients reconnect.
