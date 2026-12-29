# SyncRoom — Playback Autoplay & Synchronization Fix

> **Status:** Implemented & verified via automated frontend tests, typecheck, lint, and production build.  
> **Scope:** Frontend playback synchronization, browser autoplay authorization, YouTube IFrame readiness/lifecycle, and accurate local playback status reporting. No changes to Supabase Realtime architecture, room authorization, or backend APIs.

---

## 1. Root Cause Analysis

Inspection of `YouTubePlayerPanel.tsx`, `useRoomPlayback.ts`, and `useYouTubePlayer.ts` identified five compounding defects:

1. **False `PLAYING` UI badge:** `YouTubePlayerPanel.tsx` previously computed:
   ```ts
   const displayStatus =
     playbackState === 'BUFFERING'
       ? 'BUFFERING'
       : authoritativeStatus ?? playbackState;
   ```
   This displayed `PLAYING` whenever Supabase Realtime delivered a `PLAYING` event — even when the member's actual YouTube iframe was stopped in `UNSTARTED`, `CUED`, or blocked by browser autoplay policy (showing `0:01 / 5:08` with the red YouTube play button).
2. **No first-time autoplay authorization flow:** Modern browsers block audible `loadVideoById()` / `playVideo()` calls initiated from asynchronous Realtime callbacks before the member interacts with the page. Clicking the **Sync** button worked because a button click supplies a genuine user activation gesture — unlocking playback for subsequent commands.
3. **Stale `isReady` closure & player-instance races:** `useYouTubePlayer.ts` previously read React state `isReady` inside `loadVideo`, and lacked an instance ID guard. Commands arriving right around `onReady`, React StrictMode remounts, or iframe teardown could miss execution or run against an outdated player instance.
4. **No authoritative command queue or duplicate-command guard:** When an event arrived before player initialization, only a partial track payload was stored in `pendingTrackRef`, without tracking the full authoritative state (`version`, `videoId`, `status`, `instanceId`) to prevent duplicate dispatch.
5. **No autoplay-block detection:** When a video failed to transition to `PLAYING`, retry logic previously either gave up silently or showed `PLAYING` instead of surfacing `AUTOPLAY_BLOCKED` with a user-controlled action.

---

## 2. Files Changed

- `frontend/src/types/playback.types.ts` — added `LocalPlaybackDisplayStatus` (`IDLE`, `WAITING_FOR_PLAYER`, `SYNCING`, `PLAYING`, `PAUSED`, `BUFFERING`, `ENDED`, `AUTOPLAY_BLOCKED`, `ERROR`).
- `frontend/src/hooks/useYouTubePlayer.ts` — added `isReadyRef`, `loadedVideoIdRef`, `playerInstanceIdRef`, `executeLoad`, `getLoadedVideoId`, `getPlayerInstanceId`, and bounded `CUED` nudge (`max 2`, throttled `400ms`).
- `frontend/src/hooks/useRoomPlayback.ts` — implemented session autoplay authorization, authoritative pending-state queue, duplicate-command deduplication, bounded autoplay verification (`1000ms` nudge → `2500ms` `AUTOPLAY_BLOCKED` detection), honest `displayStatus` derivation, and `enableSynchronizedPlayback()`.
- `frontend/src/components/youtube/YouTubePlayerPanel.tsx` — renders accurate `displayStatus` badge (never fakes `PLAYING`), displays the **"Enable Synchronized Playback"** overlay when `showEnablePlaybackOverlay` is true, and **preserves the Sync button**.
- `frontend/src/pages/RoomPage.tsx` — wires `displayStatus`, `showEnablePlaybackOverlay`, and `onEnablePlayback` into `YouTubePlayerPanel`.
- `frontend/src/test/playback.test.tsx` — expanded from 10 to 15 tests covering autoplay authorization, command queueing, pause/resume, forward/backward seek, reconnect recovery, `AUTOPLAY_BLOCKED` detection, and overlay rendering.

---

## 3. Autoplay Authorization Mechanism

- Session state key: `sessionStorage['syncroom:playback-authorized'] = '1'`.
- Room owners (`isOwner === true`) are automatically treated as authorized because they initiate playback via direct clicks.
- Before a member enables playback:
  - Incoming `PLAYING` tracks are still **cued** (`autoplay: false`) so the member sees the exact video thumbnail, title, and duration immediately.
  - `displayStatus` reports **`AUTOPLAY_BLOCKED`**, and a non-intrusive overlay prompts the member to click **"Enable Synchronized Playback"**.
- Clicking **"Enable Synchronized Playback"** (or **Sync**):
  - Persists authorization for the current session.
  - Invokes `applyAuthoritativeState(current, 'enable-playback')` **synchronously inside the click handler's user-activation call stack** so the browser unlocks audible YouTube playback and jumps immediately to the authoritative elapsed position.
- Subsequent host playback events (`PLAY`, `TRACK_CHANGE`, `SEEK`, `PAUSE`) execute automatically without requiring the member to click **Sync** again.
- If the member refreshes the page and the browser resets `userActivation` and still blocks `playVideo()`, the verification window detects that the iframe is not `PLAYING` / `BUFFERING` and cleanly reverts to `AUTOPLAY_BLOCKED` (showing the button again instead of faking `PLAYING`).

---

## 4. Player Readiness & Command Queue Handling

- **`isReadyRef` & `loadedVideoIdRef`:** Eliminate stale React closure bugs in `loadVideo`, `play`, `pause`, `seekTo`, and `useRoomPlayback`.
- **`playerInstanceIdRef`:** Incremented every time a new `YT.Player` is created; `onReady`, `onStateChange`, `onError`, and `onPlaybackQualityChange` ignore events from destroyed/outdated instances.
- **Pending state queue (`pendingStateRef`):** If a Realtime event or initial REST state arrives before `onReady`, only the latest valid (highest-version) authoritative state is queued — stale events are never replayed.
- **Flush on `onReady`:** Once `player.isReady` flips `true`, `useRoomPlayback` flushes `pendingStateRef` immediately.
- **Duplicate-command guard (`lastAppliedCommandRef`):** Ignores repeated `(version, videoId, status, instanceId)` dispatches unless explicitly forced (`manual-sync`, `enable-playback`, `conflict-sync`, `player-became-ready`).

---

## 5. Playback State Accuracy

`displayStatus` now accurately reflects local reality instead of blindly mirroring the server event:

| State | Condition |
| --- | --- |
| `ERROR` | YouTube iframe reported an error |
| `IDLE` | No track selected on server or local player |
| `WAITING_FOR_PLAYER` | Track received, YouTube iframe not ready yet |
| `PAUSED` | Authoritative state is `PAUSED` (actual player paused) |
| `ENDED` | Authoritative state is `ENDED` |
| `BUFFERING` | Local YouTube player confirmed `BUFFERING` |
| `PLAYING` | **Local YouTube player confirmed `PLAYING`** |
| `AUTOPLAY_BLOCKED` | Member hasn't authorized playback yet, or browser blocked `playVideo()` after verification window |
| `SYNCING` | Authorized `PLAYING` command sent; awaiting iframe confirmation |

---

## 6. Automated Tests & Verification Results

Run in `frontend/`:

| Command | Result |
| --- | --- |
| `npm run typecheck` | **PASS** (0 errors) |
| `npm run lint` | **PASS** (0 errors, 1 pre-existing shadcn warning in `button.tsx`) |
| `npm run test` | **PASS** (**8/8 test files, 44/44 tests**, including **15/15** in `playback.test.tsx`) |
| `npm run build` | **PASS** (`7.45s`) |

Scenarios covered in `frontend/src/test/playback.test.tsx`:
1. Member has not enabled synchronized playback → cues with `autoplay: false`, displays `AUTOPLAY_BLOCKED`, unlocks & plays immediately on `enableSynchronizedPlayback()`.
2. Member has already enabled playback → new tracks trigger `loadVideo` with `autoplay: true`.
3. Host pauses & resumes → member calls `pause()` / `play()` and transitions `PAUSED` ↔ `PLAYING`.
4. Host seeks forward and backward → member calls `seekTo()` to accurate target position.
5. Stale revisions rejected (never revert newer version).
6. Event arrives before player is ready → displays `WAITING_FOR_PLAYER`, queues latest state, flushes on `onReady`.
7. Reconnect (`reconnectCount` increment) → re-fetches `GET /playback` and resyncs automatically.
8. Browser blocks autoplay → shows `SYNCING` during window, transitions to `AUTOPLAY_BLOCKED` (never fakes `PLAYING`).
9. Premature `ENDED` ignored; genuine end calls `nextRoomPlaybackApi`.
10. HTTP `409` version conflict reconciles authoritative server state.
11. Late joiner catches up to elapsed server position (`serverNow` clock offset).
12. `YouTubePlayerPanel` renders **"Enable Synchronized Playback"** overlay and preserves the **Sync** button.

---

## 7. Remaining Browser Limitations (Cannot Be Bypassed)

- **Fresh tab / hard refresh autoplay policy:** Browsers reset document user activation on page reload. Even when `sessionStorage` remembers authorization, strict browser policies (especially Safari, Firefox, and Chrome incognito without prior media engagement) may require one click per fresh tab before audible video playback begins. SyncRoom handles this transparently with `AUTOPLAY_BLOCKED` and the **"Enable Synchronized Playback"** button.
- **Unmuted background tabs:** Some browsers throttle timers or suspend background-tab audio playback until the tab is focused once.
- **Live two-browser verification pending:** Automated tests verify all hook/state/UI transitions; please confirm the fix live across two browser windows (normal + incognito) before deploying to Vercel.
