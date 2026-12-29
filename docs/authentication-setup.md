# SyncRoom — Authentication Setup (Phase 03)

SyncRoom uses **Supabase Auth** for identity management (registration, login, logout, email verification, password recovery, and JWT issuance). The Express backend independently verifies every protected request's Bearer JWT using Supabase Auth and synchronizes verified identities with the PostgreSQL `users` and `user_profiles` tables via Prisma.

## 1. Create a Supabase Project

1. Sign in to [https://supabase.com/dashboard](https://supabase.com/dashboard) and click **New project**.
2. Choose an organization, project name, database password, and region.
3. Wait for the project to finish provisioning.

## 2. Obtain Supabase Credentials

In the Supabase Dashboard, navigate to **Project Settings → API**:

- **Project URL** → `SUPABASE_URL` (backend) and `VITE_SUPABASE_URL` (frontend)
- **anon / public key** → `SUPABASE_ANON_KEY` (backend) and `VITE_SUPABASE_ANON_KEY` (frontend)
- **service_role / secret key** → `SUPABASE_SERVICE_ROLE_KEY` (**backend ONLY — never expose to the frontend**)

## 3. Configure Environment Variables

### Backend (`backend/.env`)

```powershell
Copy-Item backend/.env.example backend/.env
```

Fill in:

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
```

### Frontend (`frontend/.env`)

```powershell
Copy-Item frontend/.env.example frontend/.env
```

Fill in:

```env
VITE_API_URL=http://localhost:5000/api
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

> **Security:** Never commit `.env` files. Never place `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env`.

## 4. Configure Redirect URLs in Supabase

In the Supabase Dashboard, go to **Authentication → URL Configuration**:

1. **Site URL**: `http://localhost:5173` (update to your production origin when deploying).
2. **Additional Redirect URLs**:
   - `http://localhost:5173/verify-email`
   - `http://localhost:5173/reset-password`

In **Authentication → Providers → Email**:
- Ensure **Email** provider is enabled.
- Enable **Confirm email** for full email verification flow.

## 5. Backend Auth Endpoints

| Method | Path | Auth Required | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/sync` | Yes (Bearer JWT) | Idempotently creates/updates the Prisma `User` and default `UserProfile` for the verified Supabase identity |
| `GET` | `/api/auth/me` | Yes (Bearer JWT) | Returns the verified Supabase identity and linked Prisma user record |

## 6. Frontend Auth Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/login` | Public-only | Email/password sign-in |
| `/register` | Public-only | Account creation with strong password validation |
| `/forgot-password` | Public-only | Request password reset email |
| `/reset-password` | Open (requires recovery session) | Set new password from recovery link |
| `/verify-email` | Open | Email verification status and resend form |
| `/dashboard` | Protected | Authenticated session confirmation page |

## 7. Running & Testing Authentication

```powershell
# Terminal 1 — Backend
cd backend
npm run dev

# Terminal 2 — Frontend
cd frontend
npm run dev
```

Automated test suites (using mocks for external Supabase/email delivery):

```powershell
cd backend && npm run test
cd frontend && npm run test
```
