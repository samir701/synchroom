# SyncRoom — YouTube Integration & Embedded Player (Phase 07–08)

## 1. YouTube Data API v3 Setup (Backend Only)

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project.
3. Navigate to **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
4. Navigate to **APIs & Services → Credentials → Create Credentials → API key**.
5. Optionally restrict the key to **YouTube Data API v3** only.
6. Add the key to `backend/.env`:

```env
YOUTUBE_API_KEY=YOUR_YOUTUBE_DATA_API_V3_KEY
```

> **Security:** Never expose `YOUTUBE_API_KEY` in `frontend/.env` or client bundles. All searches are proxied through the authenticated backend.

## 2. Backend Search Endpoint

```http
GET /api/youtube/search?q=<query>&pageToken=<optional_token>
Authorization: Bearer <supabase_access_token>
```

### Response Structure (`200 OK`)

```json
{
  "success": true,
  "message": "YouTube search completed",
  "data": {
    "query": "synthwave",
    "items": [
      {
        "videoId": "dQw4w9WgXcQ",
        "title": "Track Title",
        "channelTitle": "Artist Channel",
        "thumbnailUrl": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        "durationSeconds": 213,
        "durationFormatted": "3:33",
        "publishedAt": "2020-01-01T00:00:00Z",
        "description": "Track description..."
      }
    ],
    "nextPageToken": "CAoQAA",
    "prevPageToken": null,
    "totalResults": 100000,
    "cached": false
  }
}
```

### Error Handling
- `400` — Empty query, too long (>120 chars), or invalid `pageToken`.
- `401` — Missing/invalid Supabase JWT.
- `429` — YouTube API daily quota exhausted.
- `502` — Upstream YouTube API failure.
- `503` — `YOUTUBE_API_KEY` not configured on backend.

Results are cached in memory for 5 minutes to conserve API quota.

## 3. YouTube IFrame Player API Architecture

- **Loader (`frontend/src/lib/youtubePlayerApi.ts`)**: Loads `https://www.youtube.com/iframe_api` once via a singleton Promise (safe under React StrictMode). Maps YouTube state codes (`UNSTARTED`, `ENDED`, `PLAYING`, `PAUSED`, `BUFFERING`, `CUED`) and error codes (`2`, `5`, `100`, `101`, `150`).
- **State Hook (`frontend/src/hooks/useYouTubePlayer.ts`)**: Tracks `videoId`, `title`, `channelTitle`, `isReady`, `playbackState`, `currentTime`, `duration`, `volume`, `isMuted`, `error`, and `playbackQuality`. Exposes `loadVideo`, `play`, `pause`, `seekTo`, `setVolume`, `mute`, and `unmute` — designed cleanly for future Phase 10 playback synchronization.
- **Compliance**: Official YouTube embed with visible controls/branding, minimum 200×200+ responsive frame, no hidden players, no audio extraction, no proxied media streams.

## 4. Browser Autoplay Restrictions

- The player initializes with `autoplay: 0` so audio never starts unexpectedly when entering a room.
- Browsers allow playback after a direct user gesture (clicking a search result or pressing Play).
