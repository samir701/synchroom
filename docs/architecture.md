# SyncRoom — Architecture Overview

## Phase Status

This document reflects **Phase 01 — Project Foundation**. Business features (authentication, rooms, YouTube playback, collaborative queue, chat) are intentionally deferred to subsequent phases.

## High-Level System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React + Vite + TypeScript)"]
        UI["UI Layer (Tailwind CSS + shadcn/ui)"]
        Router["React Router"]
        API["Axios API Client"]
    end

    subgraph Server["Backend (Node.js + Express + TypeScript)"]
        HTTP["HTTP Server"]
        Express["Express Middleware Pipeline"]
        Routes["REST API (/api/health)"]
        SocketIO["Socket.IO Server (ready)"]
        Prisma["Prisma Client Module"]
    end

    DB[("PostgreSQL (Supabase / Postgres)")]

    UI --> Router
    UI --> API
    API -- "HTTP/JSON" --> Express
    HTTP --> Express
    HTTP --> SocketIO
    Express --> Routes
    Express --> Prisma
    Prisma --> DB
```

## Repository Layout

```text
synchroom/
├── frontend/               # React + TypeScript + Vite SPA
│   └── src/
│       ├── assets/         # Static visual assets
│       ├── components/
│       │   ├── common/     # Shared reusable components (ErrorBoundary, Logo)
│       │   ├── layout/     # Layout chrome (Navbar, Footer)
│       │   └── ui/         # shadcn/ui primitives (Button, Card, etc.)
│       ├── contexts/       # React contexts (future phases)
│       ├── hooks/          # Custom hooks (future phases)
│       ├── layouts/        # Page layout wrappers (MainLayout)
│       ├── pages/          # Route-level pages (LandingPage, NotFoundPage)
│       ├── routes/         # Application routing table
│       ├── services/       # Axios HTTP client and API modules
│       ├── types/          # Shared frontend TypeScript types
│       └── utils/          # Environment config and utility helpers
├── backend/                # Node.js + Express + TypeScript API
│   ├── prisma/             # Prisma schema (PostgreSQL, no business models yet)
│   ├── tests/              # Automated backend tests
│   └── src/
│       ├── config/         # Validated env config and Prisma database client
│       ├── controllers/    # HTTP request handlers
│       ├── middleware/     # 404 handler, error handler
│       ├── repositories/   # Data-access layer (future phases)
│       ├── routes/         # Express routers
│       ├── services/       # Business-logic layer (future phases)
│       ├── sockets/        # Socket.IO server initialization
│       ├── types/          # Shared backend TypeScript types
│       ├── utils/          # Shared utilities (AppError, asyncHandler)
│       ├── app.ts          # Express application factory
│       └── server.ts       # HTTP + Socket.IO server entrypoint & shutdown
└── docs/                   # Project documentation
```

## Architectural Decisions (Phase 01)

1. **Separated Frontend & Backend**: `frontend/` and `backend/` maintain independent `package.json`, `tsconfig.json`, and ESLint configurations so each side can evolve, build, and deploy cleanly.
2. **Fail-Fast Environment Validation**: Backend environment variables are parsed and validated with `zod` on startup (`src/config/env.ts`).
3. **Coexisting HTTP and Socket.IO Server**: `server.ts` attaches Express and Socket.IO to the same Node `http.Server` instance with shared CORS configuration, keeping real-time capabilities ready for future phases without premature event logic.
4. **Centralized Error Handling**: Operational errors use `AppError` and flow through a single Express error-handling middleware that returns consistent JSON responses and hides stack traces in production.
5. **Graceful Shutdown**: `SIGINT` and `SIGTERM` cleanly close Socket.IO connections, the HTTP server, and the Prisma client before exiting.
6. **Database Access Readiness**: Prisma is configured for PostgreSQL (`prisma/schema.prisma`) with a singleton client wrapper (`src/config/database.ts`). No business tables are defined in Phase 01.
7. **Frontend Resilience**: A React `ErrorBoundary` wraps the router, and unknown paths resolve to a styled `NotFoundPage`. API calls go through a configured Axios instance using `VITE_API_URL`.
