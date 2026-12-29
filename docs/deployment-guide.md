# SyncRoom — Production Deployment Guide (Phase 15)

## 1. Hosting Architecture & Provider Selection

| Layer | Recommended Provider | Why | Free-Tier Limitations |
| --- | --- | --- | --- |
| **Frontend (React SPA)** | **Vercel** | Global CDN, automatic HTTPS, zero-config Vite builds, native SPA rewrites (`frontend/vercel.json`) | Generous hobby bandwidth; non-commercial hobby plan |
| **Backend (Express + Socket.IO)** | **Render** (Blueprint: `backend/render.yaml`) | Persistent Node.js process, full WebSocket upgrades for Socket.IO, HTTPS, health checks (`/api/health`), graceful restarts | Free tier sleeps after ~15 min inactivity (~30–50s cold start); single instance only |
| **Database, Auth & Storage** | **Supabase** (already provisioned) | Managed PostgreSQL (SSL), Supabase Auth (JWT + email flows), and `avatars` Storage bucket in one dashboard | Free tier pauses after 7 days of inactivity; daily backups require Pro plan |

> **Important:** Do **not** deploy the backend to serverless functions (e.g., Vercel Functions), because Socket.IO requires a persistent process for WebSocket connections and in-memory presence state.

## 2. Frontend Deployment (Vercel)

1. Push the repository to GitHub/GitLab.
2. In Vercel, click **Add New → Project** and select the repo.
3. Set **Root Directory** to `frontend`.
4. Confirm build settings:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
5. Add **Environment Variables**:
   - `VITE_API_URL=https://<your-backend-domain>/api`
   - `VITE_SOCKET_URL=https://<your-backend-domain>`
   - `VITE_SUPABASE_URL=https://qbzkaeyiifraeyrevrau.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<your_supabase_anon_key>`
6. Deploy. [vercel.json](file:///c:/Users/Samir/Desktop/synchroom/frontend/vercel.json) handles SPA fallback routing for direct refreshes on `/dashboard`, `/profile`, `/settings`, `/rooms/:code`, and `/join/:code`.

> **Security:** Never add `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DIRECT_URL`, or `YOUTUBE_API_KEY` to Vercel frontend env vars.

## 3. Backend Deployment (Render)

1. In Render, click **New → Blueprint** (or **New → Web Service**) and select the repo.
2. If creating manually:
   - **Root Directory**: `backend`
   - **Build Command**: `npm ci && npx prisma generate && npm run build`
   - **Start Command**: `npx prisma migrate deploy && npm run start`
   - **Health Check Path**: `/api/health`
3. Set **Environment Variables** in Render dashboard:
   - `NODE_ENV=production`
   - `HOST=0.0.0.0`
   - `TRUST_PROXY=true`
   - `CLIENT_URL=https://<your-vercel-domain>`
   - `SOCKET_CORS_ORIGIN=https://<your-vercel-domain>`
   - `DATABASE_URL=<supabase_transaction_pooler_6543_uri>`
   - `DIRECT_URL=<supabase_direct_or_session_pooler_5432_uri>`
   - `SUPABASE_URL=https://qbzkaeyiifraeyrevrau.supabase.co`
   - `SUPABASE_ANON_KEY=<your_supabase_anon_key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<your_supabase_service_role_key>`
   - `YOUTUBE_API_KEY=<your_youtube_data_api_v3_key>`
4. Verify `GET https://<your-backend-domain>/api/health` returns HTTP `200`.

## 4. Supabase Production Configuration

1. In **Authentication → URL Configuration**:
   - **Site URL**: `https://<your-vercel-domain>`
   - **Redirect URLs**:
     - `https://<your-vercel-domain>/verify-email`
     - `https://<your-vercel-domain>/reset-password`
2. In **Storage → `avatars` bucket**: ensure the 4 RLS policies from [supabase-storage-setup.md](./supabase-storage-setup.md) are applied.
3. Database migrations run safely on startup via `npx prisma migrate deploy`. **Never run `prisma migrate reset` in production.**

## 5. Socket.IO Production Notes

- WebSocket upgrades are supported out of the box on Render.
- `SOCKET_CORS_ORIGIN` must match the exact HTTPS frontend origin (no trailing slash).
- **Single-Instance Limitation:** Current rate-limit buckets and Socket.IO presence state live in memory inside a single Node.js process. Scaling to multiple backend instances requires adding a shared store (e.g., Redis + `@socket.io/redis-adapter`) and sticky sessions.

## 6. Monitoring, Logs, Rollbacks & Backups

- **Logs**: View structured JSON logs (`http.request`, `http.error`, `runtime.event_loop`) in Render → Logs.
- **Health Check**: Poll `GET /api/health` (returns `{ success: true, message: "SyncRoom API is running", environment: "production" }`).
- **Rollbacks**: Use Vercel **Instant Rollback** or Render **Deploy History → Rollback** to revert to the previous green build.
- **Backups**: Supabase Pro provides automated daily backups; on Free tier, export periodic backups via `pg_dump`.

## 7. Production Smoke-Test Checklist (Run After Deploying)

1. Frontend loads over HTTPS (`https://<vercel-domain>`).
2. `GET https://<backend-domain>/api/health` returns `200 OK`.
3. Registration & login succeed; refreshing `/dashboard` preserves session.
4. Create a room → shows `Connected` and `1 online`.
5. Open `/join/:code` in an incognito window as a second user → auto-joins (`2 online`).
6. Search YouTube → click **Queue** → updates appear on both screens.
7. Play, pause, seek, and **Next** as owner → member follows accurately.
8. Sign out → `/dashboard` redirects to `/login`.
9. Restart backend → rooms, users, and queued songs persist in PostgreSQL.
