# SyncRoom — Deployment Configuration Guide (Vercel + Supabase)

This guide documents every required environment variable, database step, Supabase Realtime configuration, and Vercel project setting for deploying SyncRoom in serverless production mode.

> **Important:** Do not commit real credentials, service-role keys, or database URLs. Replace all placeholders (`YOUR_PROJECT_REF`, `YOUR_FRONTEND_PROJECT`, `YOUR_BACKEND_PROJECT`, etc.) with values from your own Supabase and Vercel dashboards.

---

## 1. Target Architecture

```text
Browser (Users)
  ├─ HTTPS Static SPA ──────────────► Vercel Frontend (`frontend/`)
  ├─ HTTPS REST + Bearer JWT ───────► Vercel Functions Backend (`backend/api/index.ts`)
  │                                     ├─ Prisma 6 ──► Supabase PostgreSQL (Pooler :6543)
  │                                     ├─ YouTube Data API v3 (server-side proxy)
  │                                     └─ HTTP Broadcast (service_role) ──┐
  ├─ Supabase Auth & Storage ───────► Supabase Project                     │
  └─ Supabase Realtime (WSS) ───────► Private Channels `room:<CODE>` ◄─────┘
                                        ├─ Broadcast (server-only publish)
                                        └─ Presence (authenticated members)
```

---

## 2. Supabase Project Configuration

### A. PostgreSQL Connection Strings
In **Supabase Dashboard → Connect** (or **Settings → Database**):
- **`DATABASE_URL` (Runtime / Vercel Functions):**
  Use the **Transaction Pooler** URI (port `6543`) and append:
  ```text
  ?pgbouncer=true&connection_limit=1
  ```
  Example placeholder:
  ```text
  postgresql://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-YOUR_REGION.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1
  ```
  *(Prevents exhausting PostgreSQL connections across concurrent Vercel Function isolates.)*
- **`DIRECT_URL` (Migrations only):**
  Use the **Direct** or **Session Pooler** URI (port `5432`) without `pgbouncer=true`:
  ```text
  postgresql://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-YOUR_REGION.pooler.supabase.com:5432/postgres
  ```

### B. Apply Pending Additive Database Migration
Before deploying the updated backend, review and apply the pending non-destructive migration:
- File: `backend/prisma/migrations/20261228125000_add_playback_metadata_columns/migration.sql`
- Adds 4 nullable columns on `playback_states`: `queue_item_id`, `track_title`, `channel_title`, `last_command_id`.
- Run from `backend/` (with your own `DIRECT_URL` / `.env` configured):
  ```bash
  npx prisma migrate deploy
  npm run prisma:generate
  ```
  *(Never run `prisma migrate reset` on production.)*

### C. Enable Private Realtime Channels & Apply RLS Policies
1. In **Supabase Dashboard → Realtime → Settings**:
   - Disable **Allow public access** if you want to enforce private channels globally (recommended; SyncRoom already connects with `{ config: { private: true } }`).
2. In **Supabase Dashboard → SQL Editor**, review and execute:
   - `docs/supabase-realtime-policies.sql`
   - What it enforces:
     - `SELECT` on `realtime.messages`: allowed only for active room owners/members joining `public.users.supabase_id = auth.uid()::text`.
     - `INSERT` on `realtime.messages`: allowed only when `extension = 'presence'` (blocks client-originated `broadcast` spoofing; only the backend using `SUPABASE_SERVICE_ROLE_KEY` publishes authoritative `playback:*` and `queue:*` events).

### D. Supabase Auth Redirect URLs
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://YOUR_FRONTEND_PROJECT.vercel.app`
- **Additional Redirect URLs:**
  - `https://YOUR_FRONTEND_PROJECT.vercel.app/verify-email`
  - `https://YOUR_FRONTEND_PROJECT.vercel.app/reset-password`
  - `http://localhost:5173/verify-email` *(for local development)*
  - `http://localhost:5173/reset-password` *(for local development)*

### E. Supabase Storage (`avatars` Bucket)
Confirm the `avatars` bucket and its owner-scoped upload policies (from Phase 04) remain active.

---

## 3. Vercel Backend Project (`backend/`)

Create a Vercel project pointing to this repository with:
- **Root Directory:** `backend`
- **Config file:** `backend/vercel.json` (already configured)
  - `installCommand`: `npm ci`
  - `buildCommand`: `npm run prisma:generate && npm run build`
  - Serverless entry: `backend/api/index.ts` (Node.js runtime, `maxDuration: 30`)
  - Catch-all rewrite: `/((?!api/index$).*)` → `/api/index`

### Required Backend Environment Variables (Vercel → Project → Settings → Environment Variables)

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `CLIENT_URL` | Yes | Exact frontend origin, e.g. `https://YOUR_FRONTEND_PROJECT.vercel.app` (no trailing slash) |
| `TRUST_PROXY` | Recommended | `true` (auto-enabled on Vercel as well) |
| `DATABASE_URL` | Yes | Supabase Transaction Pooler URI (`:6543`, `?pgbouncer=true&connection_limit=1`) |
| `DIRECT_URL` | Yes (build/migrations) | Supabase Direct / Session Pooler URI (`:5432`) |
| `SUPABASE_URL` | Yes | `https://YOUR_PROJECT_REF.supabase.co` |
| `SUPABASE_ANON_KEY` | Yes | Supabase project anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase `service_role` key (**server-side only** — powers Realtime HTTP Broadcast & admin ops) |
| `SUPABASE_AUTH_TIMEOUT_MS` | Optional | Default `3000` |
| `SUPABASE_JWT_SECRET` | Optional | Only if your project uses legacy HS256 JWTs |
| `YOUTUBE_API_KEY` | Yes | YouTube Data API v3 key (**server-side only**) |
| `RATE_LIMIT_WINDOW_MS` | Optional | Default `60000` |
| `RATE_LIMIT_MAX_REQUESTS` | Optional | Default `120` |

> Do **not** set `PORT`, `HOST`, or `SOCKET_CORS_ORIGIN` for Vercel Functions.

---

## 4. Vercel Frontend Project (`frontend/`)

Create a second Vercel project pointing to this repository with:
- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Config file:** `frontend/vercel.json` (SPA fallback rewrite to `/index.html` + security headers)

### Required Frontend Environment Variables

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `VITE_API_URL` | Yes | `https://YOUR_BACKEND_PROJECT.vercel.app/api` (include `/api`) |
| `VITE_SUPABASE_URL` | Yes | `https://YOUR_PROJECT_REF.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Yes | Public Supabase anon/publishable key |

> **Security Rule:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_JWT_SECRET`, or `YOUTUBE_API_KEY` in `frontend/` or any `VITE_*` variable.

---

## 5. Known Serverless Limitations & Operational Notes

- **In-memory caches/limiters are per warm isolate:**
  - `rateLimit.middleware.ts` enforces limits per IP inside each warm Vercel isolate (best-effort; use a shared store such as Upstash Redis later if global rate limiting is required).
  - `auth.middleware.ts` `tokenCache` and `youtube.service.ts` 5-minute `searchCache` reset harmlessly on cold starts.
- **Broadcast delivery is best-effort after DB commit:**
  - `broadcastRoomEvent` times out after `3s` and logs a warning without rolling back the committed PostgreSQL state. Clients automatically recover fresh state via `GET /api/rooms/:roomCode/queue` and `GET /api/rooms/:roomCode/playback` upon reconnect.
- **Legacy rollback reference:**
  - `backend/render.yaml` and `backend/src/server.ts` remain untouched until live Vercel + Supabase Realtime verification passes.

---

## 6. Post-Deployment Verification Checklist

1. `GET https://YOUR_BACKEND_PROJECT.vercel.app/api/health` returns `200` with `success: true`.
2. Sign up / sign in on the frontend and confirm email verification redirect works.
3. Open a room in **two separate accounts / browser sessions**:
   - Confirm connection badge shows **Connected** and **2 online** (and opening a second tab for the same user stays **2 online**).
   - Search YouTube, add tracks to queue, reorder/remove/clear — verify real-time updates on both clients.
   - Owner plays, pauses, seeks, and clicks Next — verify member player & UI sync without refresh.
   - Late-joiner opens the room while playing — verify player jumps to the elapsed server position.
   - Disconnect/reconnect or refresh browser — verify queue and playback state recover cleanly.
4. Confirm direct browser reload works on `/dashboard`, `/profile`, `/settings`, `/rooms/CODE`, and `/join/CODE`.
5. Confirm browser DevTools **Network** and **Sources** contain zero references to `service_role`, `DATABASE_URL`, or `YOUTUBE_API_KEY`.
