# SyncRoom — Security & Reliability (Phase 13)

## 1. Security Audit Summary

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| SEC-01 | High | Missing HTTP rate limiting on API, auth, and YouTube endpoints | **Fixed** (`rateLimit.middleware.ts`) |
| SEC-02 | Medium | Oversized `1mb` JSON limit & unconfigured `trust proxy` | **Fixed** (`100kb` limit, `TRUST_PROXY` env flag, clean `413`/`400` errors) |
| SEC-03 | Medium | Default Helmet CSP not tailored for YouTube IFrame embedding & production HSTS | **Fixed** (explicit CSP + production HSTS + `referrerPolicy`) |
| SEC-04 | Medium | Missing HTTP timeouts and `unhandledRejection` / `uncaughtException` handlers | **Fixed** (`requestTimeout`, `headersTimeout`, `keepAliveTimeout`, graceful shutdown) |
| SEC-05 | Medium | Slow/remote `401` rejections on expired JWTs & bounded token cache | **Verified / Hardened** (local JWT decode + `timingSafeEqual` HS256 check + bounded cache + request coalescing) |
| SEC-06 | Low | Permissive default CORS methods/headers | **Fixed** (explicit allowed methods & headers, `credentials: true`, single configured origin) |

Git secret audit confirmed **no `.env` files are tracked**, and static scanning found **zero** `$executeRawUnsafe`, `$queryRawUnsafe`, `dangerouslySetInnerHTML`, `eval`, or `new Function` usages.

## 2. Authentication & Authorization Protections

- Strict JWT structure decoding (`decodeJwt`) with explicit `sub`, `email`, `aud: "authenticated"`, and `iss` claim verification.
- Optional local HS256 signature verification using `crypto.timingSafeEqual` (explicitly restricted to `alg === 'HS256'`).
- Bounded SHA-256 token cache (`MAX_TOKEN_CACHE_ENTRIES = 10_000`, 30s TTL) + in-flight request coalescing to prevent Supabase rate-limit storms.
- Every protected REST endpoint and Socket.IO event derives identity exclusively from the verified token and checks PostgreSQL room membership / ownership server-side.

## 3. API Security & Rate Limiting

- Zero-dependency in-memory sliding-window rate limiter (`backend/src/middleware/rateLimit.middleware.ts`) emitting `Retry-After` and `X-RateLimit-*` headers and returning `429`:
  - `/api` global: `RATE_LIMIT_MAX_REQUESTS` (default `120` / `60s`)
  - `/api/auth`: `30` / `60s`
  - `/api/youtube`: `30` / `60s`
- Body size limited to `100kb` (`413` on overflow, `400` on malformed JSON).
- `x-powered-by` disabled.
- `trust proxy` explicitly controlled by `TRUST_PROXY` (`false` by default).

## 4. Web Security (Helmet & CORS)

- Explicit Content Security Policy allowing `frameSrc` for `https://www.youtube.com` and `https://www.youtube-nocookie.com`, `scriptSrc` for YouTube IFrame API (`https://www.youtube.com`, `https://s.ytimg.com`), and `connectSrc` restricted to `'self'`, `CLIENT_URL`, and `SUPABASE_URL`.
- `Referrer-Policy: strict-origin-when-cross-origin`.
- HSTS enabled when `NODE_ENV === 'production'`.
- CORS restricted to `env.CLIENT_URL` with explicit `methods` and `allowedHeaders`.

## 5. Reliability & Error Handling

- Structured JSON request/error logging with `X-Request-ID` correlation header.
- HTTP server timeouts configured (`requestTimeout: 30s`, `headersTimeout: 35s`, `keepAliveTimeout: 65s`).
- Safe `unhandledRejection` logging and `uncaughtException` graceful shutdown (closes Socket.IO, HTTP server, metrics timer, event-loop monitor, and Prisma client).
- Stack traces and internal errors are never returned when `NODE_ENV === 'production'`.

## 6. Known Limitations

- In-memory rate-limit store and Socket.IO presence state are single-process. Horizontal multi-instance scaling will require a shared store (e.g., Redis) during deployment.
- Live production penetration testing and HTTPS reverse-proxy verification belong to Phase 15 Deployment.
