# SyncRoom — Development Setup

## Prerequisites

- **Node.js** 20+ (LTS recommended; tested with Node v26.13.1)
- **npm** 10+
- **Git**
- **PostgreSQL** (optional for Phase 01 foundation verification; required once live database operations begin)

## 1. Install Dependencies

Install frontend and backend dependencies independently:

```bash
cd backend
npm install

cd ../frontend
npm install
```

## 2. Configure Environment Variables

Copy the example environment files and update placeholder values:

### Backend (`backend/.env`)

```bash
cp backend/.env.example backend/.env
```

On Windows PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env
```

| Variable | Description | Placeholder / Example |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | `development` |
| `PORT` | Port the Express/Socket.IO server listens on | `5000` |
| `CLIENT_URL` | Allowed frontend origin for CORS and Socket.IO | `http://localhost:5173` |
| `DATABASE_URL` | PostgreSQL connection URL (pooled/primary) | `postgresql://USER:PASSWORD@HOST:5432/DATABASE` |
| `DIRECT_URL` | PostgreSQL direct connection URL for migrations | `postgresql://USER:PASSWORD@HOST:5432/DATABASE` |

> **Security:** Never commit `.env` files containing real credentials. All `.env` files (except `.env.example`) are ignored by Git.

### Frontend (`frontend/.env`)

```bash
cp frontend/.env.example frontend/.env
```

On Windows PowerShell:

```powershell
Copy-Item frontend/.env.example frontend/.env
```

| Variable | Description | Default / Example |
| --- | --- | --- |
| `VITE_API_URL` | Base URL for backend API requests | `http://localhost:5000/api` |

> **Security:** Only non-sensitive public configuration prefixed with `VITE_` may exist in `frontend/.env`. Vite bundles `VITE_*` variables into client-side JavaScript.

## 3. Generate & Validate Prisma Client

From the `backend/` directory:

```bash
npm run prisma:validate
npm run prisma:generate
```

Both commands work without a live database connection as long as `DATABASE_URL` and `DIRECT_URL` are present in `.env` or have placeholder defaults.

## 4. Run the Application Locally

Start the backend in one terminal:

```bash
cd backend
npm run dev
```

Verify the backend health endpoint:

```bash
curl http://localhost:5000/api/health
```

Expected response:

```json
{
  "success": true,
  "message": "SyncRoom API is running",
  "environment": "development"
}
```

Start the frontend in a second terminal:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

## 5. Verification Commands

### Backend

```bash
cd backend
npm run typecheck
npm run lint
npm run build
npm run test
npm run prisma:validate
npm run prisma:generate
```

### Frontend

```bash
cd frontend
npm run typecheck
npm run lint
npm run build
```
