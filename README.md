# SyncRoom

**Listen together. Anywhere.**

SyncRoom is a collaborative real-time music listening web application where multiple users join shared listening rooms, search music via YouTube, manage a common queue, and listen in sync.

## Features

- **Authentication & Accounts** — Email/password signup, login, email verification, password reset, user profiles, avatars, and preferences powered by Supabase Auth & Storage.
- **Listening Rooms** — Create public or private rooms with unique invite codes, shareable join links, member capacity limits, and owner management controls.
- **YouTube Search & Player** — Backend-proxied YouTube Data API v3 search with pagination and the official YouTube IFrame Player API.
- **Collaborative Music Queue** — Shared room queue with add, remove, owner reorder, clear, and atomic next-track promotion.
- **Synchronized Playback** — Server-authoritative playback state, owner-controlled play/pause/seek/next, drift correction, late-join catch-up, automatic next track, and browser autoplay authorization.
- **Real-Time Updates** — Powered by private **Supabase Realtime** Broadcast & Presence channels (no persistent Socket.IO server required).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **Backend:** Node.js, Express 5, TypeScript, Prisma 6, Zod, Helmet, CORS (Vercel Functions compatible)
- **Database / Auth / Realtime:** Supabase PostgreSQL, Supabase Auth, Supabase Storage, Supabase Realtime
- **Music:** YouTube Data API v3 & YouTube IFrame Player API
- **Deployment:** Vercel (Frontend SPA + Backend Serverless Functions)

## Project Structure

```text
synchroom/
├── frontend/     # React + Vite SPA
├── backend/      # Express API + Prisma + Vercel Functions entry (api/index.ts)
├── docs/         # Setup, security, RLS SQL, and migration docs
├── .env.example
└── README.md
```

## Local Setup

### 1. Install dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure environment variables

Copy the templates and fill in your own credentials (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

See [docs/deployment-configuration.md](./docs/deployment-configuration.md) for the full list of variables, Supabase SQL policies, and Vercel setup steps.

### 3. Database migration

From `backend/`:

```bash
npx prisma migrate deploy
npm run prisma:generate
```

### 4. Run locally

```bash
# Terminal 1 — Backend (http://localhost:5000)
cd backend && npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend && npm run dev
```

## Scripts

### Backend (`backend/`)
- `npm run dev` — Start development server
- `npm run build` — Compile TypeScript
- `npm run lint` — Run ESLint
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run test` — Run Vitest test suite

### Frontend (`frontend/`)
- `npm run dev` — Start Vite dev server
- `npm run build` — Type check and build production bundle
- `npm run lint` — Run ESLint
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run test` — Run Vitest test suite

## Documentation

- [Deployment Configuration (Supabase + Vercel)](./docs/deployment-configuration.md)
- [Supabase Realtime RLS Policies](./docs/supabase-realtime-policies.sql)
- [Phase 15 Migration Report](./docs/phase-15-migration-report.md)
- [Playback Autoplay & Sync Fix](./docs/playback-autoplay-fix.md)
