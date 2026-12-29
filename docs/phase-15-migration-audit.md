# SyncRoom — Phase 15 Migration Audit (Vercel Functions + Supabase Realtime)

> **Status:** STEP 1 COMPLETE — Audit only. No migration code has been implemented yet.  
> **Scope:** Eliminate the persistent Socket.IO server dependency so SyncRoom deploys 100% on **Vercel (Frontend + Functions)** and **Supabase (PostgreSQL + Auth + Storage + Realtime Broadcast & Presence)**.  
> **Intentionally skipped:** Phase 11 (Real-Time Chat) remains out of scope.

---

## 1. Current Architecture (As Inspected)

```text
Frontend (React 19 + Vite + TS, Vercel SPA)
  ├─ REST (Axios + Supabase Bearer JWT) ──► Express 5 (`backend/src/app.ts`)
  └─ WebSocket (socket.io-client)        ──► Socket.IO (`backend/src/server.ts`)
                                                ├─ In-memory presence (`sockets/presence.ts`)
                                                ├─ Room events (`sockets/roomEvents.ts`)
                                                ├─ Queue events (`sockets/queueEvents.ts`)
                                                └─ Playback events (`sockets/playbackEvents.ts`)
                                             │
                                             ▼
                               Prisma 6 ──► Supabase PostgreSQL
                               Supabase Auth (`getClaims` / `getUser` / optional HS256)
                               Supabase Storage (`avatars` bucket)
                               YouTube Data API v3 (backend proxy)
```

- **Backend entry:** `backend/src/server.ts` creates a persistent `http.Server`, attaches Socket.IO (`initializeSocketServer`), runs a `60s` `monitorEventLoopDelay` interval, and listens on `HOST:PORT`.
- **Express app:** `backend/src/app.ts` exports `createApp()` and `app` cleanly (already reusable inside a Vercel serverless handler).
- **Frontend:** `frontend/src/App.tsx` wraps `<AppRouter />` in `<ErrorBoundary> → <AuthProvider> → <SocketProvider>`. `frontend/vite.config.ts` splits `vendor-react`, `vendor-supabase`, and `vendor-socket`.
- **Existing deployment files:** `frontend/vercel.json` (exists), `backend/render.yaml` (exists, persistent server target), `backend/vercel.json` (**does not exist yet**).

---

## 2. Complete Inventory of Existing Socket.IO Events

Source files scanned: `backend/src/sockets/{index,presence,roomEvents,queueEvents,playbackEvents}.ts`, `backend/src/controllers/queue.controller.ts`, `frontend/src/{lib/socket.ts,contexts/SocketContext.tsx,hooks/useSocket.ts,hooks/useRoomQueue.ts,hooks/useRoomPlayback.ts,pages/RoomPage.tsx}`.

### A. Room & Presence Events
| Direction | Event | Purpose | Target Replacement |
| --- | --- | --- | --- |
| C → S | `room:join` | DB-verified room channel subscription + multi-tab presence | Supabase Realtime **private channel** (`room:<CODE>`) + RLS auth + Presence `.track()` |
| C → S | `room:leave` | Leave channel + decrement presence (keeps DB membership) | `channel.untrack()` + `supabase.removeChannel(channel)` |
| C → S | `room:ping` | Heartbeat/latency check | Handled natively by Supabase Realtime WebSocket heartbeats |
| S → C | `room:joined` | Join confirmation + `onlineCount` | Channel `SUBSCRIBED` callback + Presence `sync` count |
| S → C | `room:left` | Leave confirmation + `onlineCount` | Presence `leave` / `sync` |
| S → C | `room:member-count` | Broadcast unique online user count | Derived from Realtime Presence state (unique `userId` keys) |
| S → C | `room:pong` | Ping reply | Removed (no longer needed) |
| S → C | `room:error` | Auth/validation/rate-limit error | Channel `CHANNEL_ERROR` / `TIMED_OUT` + REST error handling |

### B. Queue Events
| Direction | Event | Purpose | Target Replacement |
| --- | --- | --- | --- |
| C → S | `queue:request` | Fetch queue snapshot on join/reconnect | `GET /api/rooms/:roomCode/queue` |
| C → S | `queue:add` | Add track (validated, transactional) | `POST /api/rooms/:roomCode/queue` → backend Broadcast |
| C → S | `queue:remove` | Remove track (owner or adder) | `DELETE /api/rooms/:roomCode/queue/:itemId` → backend Broadcast |
| C → S | `queue:reorder` | Reorder queue (owner only, 2-phase negative offset) | `PATCH /api/rooms/:roomCode/queue/reorder` → backend Broadcast |
| C → S | `queue:clear` | Clear queue (owner only) | `DELETE /api/rooms/:roomCode/queue` → backend Broadcast |
| C → S | `queue:next` | Promote next track (owner only) | `POST /api/rooms/:roomCode/queue/next` → backend Broadcast |
| S → C | `queue:updated` | Full snapshot to requester | Returned directly by `GET /api/rooms/:roomCode/queue` |
| S → C | `queue:item-added` | Broadcast added item + snapshot | Broadcast event `queue:item-added` |
| S → C | `queue:item-removed` | Broadcast removed item ID + snapshot | Broadcast event `queue:item-removed` |
| S → C | `queue:reordered` | Broadcast reordered snapshot | Broadcast event `queue:reordered` |
| S → C | `queue:cleared` | Broadcast empty snapshot | Broadcast event `queue:cleared` |
| S → C | `queue:next-changed` | Broadcast promoted item + snapshot | Broadcast event `queue:next-changed` |
| S → C | `queue:error` | Mutation/auth error | HTTP `4xx`/`5xx` JSON response via `apiClient` |

### C. Playback Events (**Critical finding: no REST equivalents exist today!**)
| Direction | Event | Purpose | Target Replacement |
| --- | --- | --- | --- |
| C → S | `playback:request` | Initial/late-join state fetch | **NEW** `GET /api/rooms/:roomCode/playback` |
| C → S | `playback:sync` | Manual resync request | **NEW** `GET /api/rooms/:roomCode/playback` |
| C → S | `playback:play` | Owner play/resume/load track | **NEW** `POST /api/rooms/:roomCode/playback/play` → Broadcast |
| C → S | `playback:pause` | Owner pause preserving server position | **NEW** `POST /api/rooms/:roomCode/playback/pause` → Broadcast |
| C → S | `playback:seek` | Owner seek to `positionSeconds` | **NEW** `POST /api/rooms/:roomCode/playback/seek` → Broadcast |
| C → S | `playback:next` | Manual next (owner) or auto-ended (member, version-guarded) | **NEW** `POST /api/rooms/:roomCode/playback/next` → Broadcast |
| S → C | `playback:state` | Authoritative state snapshot | Returned by `GET /api/rooms/:roomCode/playback` |
| S → C | `playback:started` | Broadcast playing state | Broadcast event `playback:started` |
| S → C | `playback:paused` | Broadcast paused state | Broadcast event `playback:paused` |
| S → C | `playback:seeked` | Broadcast seeked state | Broadcast event `playback:seeked` |
| S → C | `playback:track-changed` | Broadcast next track / `ENDED` state | Broadcast event `playback:track-changed` |
| S → C | `playback:sync-required` | Stale `expectedVersion` latest state | HTTP `409` JSON containing latest `state` |
| S → C | `playback:error` | Playback error | HTTP `4xx`/`5xx` JSON response via `apiClient` |

---

## 3. Existing REST API Endpoints (All Mounted Under `/api`)

- **Health:** `GET /api/health` (public)
- **Auth:** `GET /api/auth/me`, `POST /api/auth/sync` (Bearer JWT)
- **Users:** `GET /api/users/me`, `PATCH /api/users/me`, `DELETE /api/users/me`, `GET /api/users/me/preferences`, `PATCH /api/users/me/preferences`, `GET /api/users/check-username`, `GET /api/users/:username`
- **Rooms:** `POST /api/rooms`, `GET /api/rooms`, `POST /api/rooms/join`, `GET /api/rooms/:roomCode`, `PATCH /api/rooms/:roomCode`, `DELETE /api/rooms/:roomCode`, `POST /api/rooms/:roomCode/leave`, `GET /api/rooms/:roomCode/members`, `DELETE /api/rooms/:roomCode/members/:username`, `POST /api/rooms/:roomCode/transfer-ownership`
- **Queue:** `GET /api/rooms/:roomCode/queue`, `POST /api/rooms/:roomCode/queue`, `DELETE /api/rooms/:roomCode/queue/:itemId`, `PATCH /api/rooms/:roomCode/queue/reorder`, `DELETE /api/rooms/:roomCode/queue`, `POST /api/rooms/:roomCode/queue/next`
- **YouTube:** `GET /api/youtube/search?q=...&pageToken=...`
- **Playback:** **Missing today** — must be added in Step 5 before removing Socket.IO.

---

## 4. Database Dependencies & Serverless Findings

Existing Prisma schema (`backend/prisma/schema.prisma`, 3 applied migrations, **intact**):
1. `20261228054100_init_syncroom_database`
2. `20261228063500_add_profile_preferences_and_presence`
3. `20261228064000_add_room_status_lifecycle`

All 8 models (`User`, `UserProfile`, `Room`, `RoomMember`, `QueueItem`, `PlaybackState`, `ChatMessage`, `UserFriend`) and constraints are live on Supabase PostgreSQL.

**Critical serverless finding on `PlaybackState`:**
- Currently `backend/src/services/playback.service.ts` stores `queueItemId`, `title`, `channelTitle`, `lastCommandId`, and `processedCommands` in an **in-memory `Map<string, RoomPlaybackMeta>`**.
- On Vercel Functions, separate invocations do not share memory — a late joiner or reconnect hitting a cold/different container would receive `title: null`, `channelTitle: null`, `queueItemId: null`, and miss `commandId` deduplication.
- **Recommended additive (non-destructive) migration:** Add nullable columns to `playback_states`:
  - `queue_item_id` (`UUID NULL`)
  - `track_title` (`VARCHAR(255) NULL`)
  - `channel_title` (`VARCHAR(255) NULL`)
  - `last_command_id` (`VARCHAR(80) NULL`)
  *(No data loss, zero dropped columns, no FK break if queue item is popped.)*

**Prisma connection pooling on Vercel:**
- `DATABASE_URL` must use Supabase **Transaction Pooler (port `6543`)** with `?pgbouncer=true&connection_limit=1` in serverless production to avoid exhausting Postgres connection limits across concurrent Vercel Function instances.
- `DIRECT_URL` (port `5432`) is used strictly at build/migration time (`prisma migrate deploy`), never at request time.

---

## 5. Authentication Flow Audit

1. Frontend authenticates via Supabase Auth (`frontend/src/lib/supabase.ts`, `persistSession: true`, `autoRefreshToken: true`).
2. `apiClient.ts` attaches `Authorization: Bearer <access_token>` to every REST call.
3. Backend `authenticateUser` (`backend/src/middleware/auth.middleware.ts`) checks:
   - JWT format & `exp` locally (`<1ms` fast-fail for expired tokens).
   - Optional local HS256 verification (`SUPABASE_JWT_SECRET`) with `crypto.timingSafeEqual`.
   - Fallback to `supabase.auth.getClaims(token)` (or `getUser(token)` for HS256 without secret) with 3s timeout (`SUPABASE_AUTH_TIMEOUT_MS`).
   - Validates `sub`, `email`, `aud: 'authenticated'`, and `iss`.
4. **Supabase Realtime auth advantage:** Realtime natively authenticates WebSocket subscriptions using the user's Supabase JWT and evaluates PostgreSQL RLS on `realtime.messages` (`auth.uid()`).

---

## 6. Features Depending on Persistent In-Memory State

| Module | Current In-Memory State | Impact on Vercel Functions | Mitigation |
| --- | --- | --- | --- |
| `sockets/index.ts` & `server.ts` | Persistent `http.Server` + Socket.IO server | **Incompatible** with Vercel serverless | Replace with Supabase Realtime Broadcast + Presence |
| `sockets/presence.ts` | `userSockets`, `roomUsers`, `socketRooms` Maps | **Broken** on serverless | Replace with Supabase Realtime Presence (keyed by `appUserId` / `supabaseId`) |
| `services/playback.service.ts` | `roomPlaybackMeta` Map (`title`, `channelTitle`, `queueItemId`, `processedCommands`) | **Data loss** across invocations | Persist `queueItemId`, `trackTitle`, `channelTitle`, `lastCommandId` in `playback_states` (additive migration) |
| `middleware/rateLimit.middleware.ts` | In-memory IP bucket `Map` | Best-effort per warm isolate only | Keep as lightweight guard + document limitation (shared store e.g. Upstash Redis optional later) |
| `middleware/auth.middleware.ts` | `tokenCache` + `pendingVerifications` | Benign (re-verifies cleanly on cold start) | Keep as-is |
| `services/youtube.service.ts` | 5-min `searchCache` Map | Benign (re-fetches on cold start) | Keep as-is |
| `server.ts` | `monitorEventLoopDelay` `setInterval` | Not applicable in serverless | Only used in legacy `server.ts`, not imported by Vercel entry |

---

## 7. Security Risks & Required Supabase Realtime Policies

1. **Identity mismatch trap (`auth.uid()` vs `users.id`):**
   - `auth.uid()` in Supabase returns the **Supabase Auth UUID** (`public.users.supabase_id` stored as `TEXT`), **NOT** `public.users.id` (`UUID`).
   - RLS policies on `realtime.messages` **must** join `public.users u ON u.supabase_id = auth.uid()::text`.
2. **Prevent client event spoofing:**
   - **SELECT policy** on `realtime.messages`: Allow `authenticated` users to subscribe (`SELECT`) to private channel `room:<CODE>` **only** if `public.rooms` has `code = split_part(realtime.topic(), ':', 2)`, `status = 'ACTIVE'`, not expired, and the user is `owner_id` OR exists in `public.room_members`.
   - **INSERT policy** on `realtime.messages`: Allow `authenticated` users to send **only `extension = 'presence'`** on authorized `room:<CODE>` topics. **Block client-side `extension = 'broadcast'`** completely — only the backend (via `SUPABASE_SERVICE_ROLE_KEY` REST/Realtime Broadcast) may publish authoritative `playback:*` and `queue:*` events!
3. **Private channels mandatory:** Clients must initialize channels with `{ config: { private: true, presence: { key: authUser.id } } }`.
4. **Revoked access:** When a member is removed or a room is closed, backend can broadcast `room:closed` / `room:member-removed` so clients cleanly unsubscribe, and subsequent REST calls + RLS checks immediately deny access.
5. **Service-role key isolation:** `SUPABASE_SERVICE_ROLE_KEY` stays strictly server-side in Vercel Backend env vars, never prefixed with `VITE_`.
6. **Minor hygiene item spotted:** `backend/.env.example` line 37 contains a mojibake dash (`â€”`) to fix during Step 7.

---

## 8. Potential Breaking Changes

- Clients currently connecting directly to `VITE_SOCKET_URL` will switch to Supabase Realtime (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`) — `VITE_SOCKET_URL` and `SOCKET_CORS_ORIGIN` become obsolete once Socket.IO is removed.
- Playback commands move from Socket.IO ack events to REST endpoints (`/api/rooms/:roomCode/playback/*`), returning HTTP `409` with `{ latestState }` on stale `expectedVersion` instead of `playback:sync-required`.
- `RoomPage` presence count changes from backend-tracked `onlineCount` to Supabase Realtime Presence keys (multi-tab deduplicated via Presence key = `user.id`).
- Existing `backend/render.yaml` remains untouched as a rollback reference until Vercel deployment is verified.

---

## 9. Recommended Migration Sequence (Sub-Phases)

1. **Step 2 — Additive DB & Realtime Contract (No breaking changes):**
   - Optional additive migration adding `queue_item_id`, `track_title`, `channel_title`, `last_command_id` to `playback_states`.
   - Create reviewable SQL migration/script for `realtime.messages` RLS policies (`docs/supabase-realtime-policies.sql`).
   - Define shared versioned Broadcast event envelope (`eventId`, `roomCode`, `type`, `senderId`, `timestamp`, `version`, `payload`).
   - Build server-side broadcaster helper (`backend/src/services/realtime.service.ts`) using Supabase Broadcast API (no-op gracefully when unconfigured in tests).
2. **Step 3 & 4 — Playback REST API + Queue Broadcast Adapter:**
   - Add `GET /api/rooms/:roomCode/playback` and `POST /api/rooms/:roomCode/playback/{play,pause,seek,next}` reusing `playback.service.ts`.
   - Broadcast queue and playback events through `realtime.service.ts` (keep Socket.IO temporarily side-by-side behind safe null check until Step 6/10).
3. **Step 5 — Vercel Serverless Backend Entry:**
   - Add `backend/api/index.ts` (or `backend/src/vercel.ts` + `backend/vercel.json`) exporting the Express `app` cleanly with zero `httpServer.listen()` / Socket.IO init / `setInterval` startup.
   - Verify Prisma pooler configuration documentation (`connection_limit=1`).
4. **Step 6 — Frontend Migration to Supabase Realtime:**
   - Create `frontend/src/contexts/RealtimeContext.tsx` / `useRealtime.ts` & `frontend/src/services/playbackApi.ts`.
   - Migrate `useRoomQueue.ts`, `useRoomPlayback.ts`, and `RoomPage.tsx` (Broadcast + Presence + reconnect snapshot recovery + dedup by `eventId`/`version`).
   - Keep `SocketContext.tsx` unused until Step 10 verification passes.
5. **Step 7 — Environment & Configuration Docs:**
   - Update `.env.example` files and write `docs/deployment-configuration.md`.
6. **Step 8 & 9 — Security Review & Full Test Suite:**
   - Add unit/integration tests for Broadcast event envelope, dedup, stale rejection, Presence multi-tab dedup, playback REST routes, and serverless entry compatibility.
   - Run all backend & frontend checks (`typecheck`, `lint`, `build`, `test`).
7. **Step 10 — Cleanup & Final Report:**
   - Verify zero remaining active Socket.IO references, remove obsolete Socket.IO code and `socket.io` / `socket.io-client` deps (if approved), write `docs/phase-15-migration-report.md`.

---

## 10. Decisions / User Action Needed Before Implementation

Before starting Step 2, please confirm:
1. **Approval of the additive `playback_states` columns** (`queue_item_id`, `track_title`, `channel_title`, `last_command_id`) so track metadata & idempotency survive Vercel serverless cold starts (zero data loss, non-destructive migration).
2. **Approval to keep client-side `broadcast` blocked via RLS** (clients only use `presence`; all authoritative `playback:*` and `queue:*` broadcasts are sent by the backend after validation & DB commit).
3. **Approval to add the 5 new REST endpoints** under `/api/rooms/:roomCode/playback/*` (matching existing `/api/rooms/:roomCode/queue/*` conventions).
4. Note: Live Supabase RLS SQL execution will require running the generated SQL in your **Supabase SQL Editor** (or via `prisma migrate deploy` if permitted on `realtime.messages`), and live Vercel deployment will wait for your explicit approval.
