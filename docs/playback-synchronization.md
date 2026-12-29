# SyncRoom — Playback Synchronization (Phase 10)

SyncRoom uses a **server-authoritative playback engine** backed by the existing PostgreSQL `playback_states` table (no schema migration required).

## 1. Authoritative State & Position Calculation

Stored in `playback_states`:
- `videoId`, `status` (`PLAYING`, `PAUSED`, `BUFFERING`, `ENDED`), `positionSeconds`, `serverTimestamp`, `version`, `updatedById`.

Computed position (`computeAuthoritativePosition`):
- When `PAUSED` or `ENDED`: returns `positionSeconds`.
- When `PLAYING`: returns `positionSeconds + max(0, (serverNow - serverTimestamp) / 1000)`.
- Clients never dictate authoritative timestamps or permissions.

## 2. Socket.IO Playback Events

### Client → Server
| Event | Permission | Purpose |
| --- | --- | --- |
| `playback:request` | Room member | Fetch authoritative state (late join / reconnect) |
| `playback:sync` | Room member | Manual resynchronization request |
| `playback:play` | Owner only | Start or resume playback (optionally changing video) |
| `playback:pause` | Owner only | Pause playback and preserve server position |
| `playback:seek` | Owner only | Seek to target position in seconds |
| `playback:next` | Owner (`manual`) / Member (`ended`) | Advance to next queued track via Phase 09 `promoteNextQueueItem` |

### Server → Client
- `playback:state`, `playback:started`, `playback:paused`, `playback:seeked`, `playback:track-changed`, `playback:sync-required`, `playback:error`.

## 3. Concurrency, Revision & Deduplication

- Every mutation locks the room row inside `prisma.$transaction` (`FOR UPDATE`).
- Commands support optional `commandId` for duplicate rejection (bounded per-room history).
- Commands support optional `expectedVersion`; stale revisions are rejected with `playback:sync-required` carrying the latest authoritative snapshot.
- Simultaneous `playback:next` (`reason: "ended"`) events from multiple clients cannot skip multiple tracks because only the first request matches `expectedVersion`.

## 4. Drift Detection & Autoplay

- `useRoomPlayback` checks drift every **5 seconds** while playing (no 1s server spam).
- Thresholds: `< 0.75s` none, `0.75–2.0s` soft seek, `>= 2.0s` hard seek.
- YouTube IFrame API restrictions and browser autoplay policies are respected.

## 5. Stabilization Fixes (Phase 10 Bug Fix)

- **Eliminated infinite `playback:request` loop**: `useRoomPlayback` stores `player` in a ref so `applyAuthoritativeState` stays stable across renders (prevented Prisma connection pool exhaustion).
- **Single ref-tracked progress timer**: `useYouTubePlayer` runs a 250ms poll interval strictly while `playbackState === 'PLAYING'` and clears it immediately on `PAUSED`, `BUFFERING`, `ENDED`, `CUED`, `loadVideo`, and unmount.
- **Late-join catch-up**: When `player.isReady` flips from `false` → `true` after `playback:state` already arrived, `useRoomPlayback` immediately applies the latest authoritative state.
- **Safe video transitions**: When loading a new track, `loadVideo` receives `{ autoplay, startSeconds }` directly instead of calling `seekTo`/`play` on the previous video.
- **False `ENDED` prevention**: Automatic `playback:next` (`reason: "ended"`) only fires when `liveDuration > 0 && liveTime >= liveDuration - 2` and `player.videoId === state.videoId`.
- **Consistent UI status**: `YouTubePlayerPanel` reflects authoritative server status when available so member UI never stays stuck in `PLAYING` after the host pauses.
