# SyncRoom — Collaborative Music Queue (Phase 09)

The collaborative queue reuses the existing PostgreSQL `queue_items` table (`@@unique([roomId, position])`) with **no schema migration required**. PostgreSQL is the single source of truth; Socket.IO only distributes committed updates to `room:<ROOM_CODE>`.

## 1. Concurrency & Ordering Strategy

Every queue mutation (`add`, `remove`, `reorder`, `clear`, `next`) runs inside `prisma.$transaction`:
1. Locks the room row (`SELECT id FROM "rooms" WHERE id = $1::uuid FOR UPDATE`) to serialize concurrent mutations on the same room.
2. When reordering or compacting after a removal/pop, positions are rewritten in two phases:
   - Temporary negative values (`-(index + 1)`)
   - Final contiguous values (`0, 1, 2, ...`)
3. This guarantees zero `UNIQUE(room_id, position)` conflicts and no lost songs under concurrent operations.

## 2. Permissions

| Action | Member | Owner |
| --- | --- | --- |
| View queue | Yes | Yes |
| Add song | Yes | Yes |
| Remove own song | Yes | Yes |
| Remove another user's song | No (`403`) | Yes |
| Reorder queue | No (`403`) | Yes |
| Clear queue | No (`403`) | Yes |
| Promote next song (`next`) | No (`403`) | Yes |

## 3. REST API Endpoints (`/api/rooms/:roomCode/queue`)

- `GET /api/rooms/:roomCode/queue` — Ordered queue snapshot
- `POST /api/rooms/:roomCode/queue` — Add validated YouTube item to end of queue
- `DELETE /api/rooms/:roomCode/queue/:itemId` — Remove permitted item and compact positions
- `PATCH /api/rooms/:roomCode/queue/reorder` — Atomically reorder (`{ orderedItemIds: string[] }`)
- `DELETE /api/rooms/:roomCode/queue` — Owner clears queue
- `POST /api/rooms/:roomCode/queue/next` — Owner promotes (pops) the next item (does not auto-sync playback)

## 4. Socket.IO Events

- **Client → Server**: `queue:request`, `queue:add`, `queue:remove`, `queue:reorder`, `queue:clear`, `queue:next`
- **Server → Client**: `queue:updated`, `queue:item-added`, `queue:item-removed`, `queue:reordered`, `queue:cleared`, `queue:next-changed`, `queue:error`

Both REST controllers and Socket.IO handlers delegate to `backend/src/services/queue.service.ts` so validation, authorization, and broadcasts stay identical.

## 5. Reconnection Recovery

When a client socket reconnects (`connect` event), `useRoomQueue` emits `queue:request` to fetch the latest committed database snapshot and deduplicates items by `id`.
