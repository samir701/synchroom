# Real-Time Performance and Reliability Optimization

## Findings

The reported 10-21 second authentication delays could not be reproduced from this checkout. No production request traces or seeded production-like database were available, so the numbers below are treated as reports rather than measured baselines.

The code path did expose two credible sources of avoidable delay. Backend JWT validation could call Supabase Auth for every new request and wait for that remote service. On sign-in, the frontend also performed app-user synchronization directly while the auth-state callback updated state, which made duplicate `/api/auth/me` calls possible. A slow Auth response could therefore hold up multiple requests.

## Changes

- Added a configurable timeout (`SUPABASE_AUTH_TIMEOUT_MS`, default 3000 ms) to backend Supabase Auth HTTP requests. Auth service timeouts are reported as `503`, while invalid and expired tokens remain `401`.
- Added same-token verification single-flight and a bounded 30-second verified-identity cache. The cache key is a SHA-256 digest of the token, cache entries expire no later than the JWT, and cache use is disabled in tests.
- Added optional local HS256 verification through the server-only `SUPABASE_JWT_SECRET`. Use this only for projects whose access tokens are HS256 signed. For asymmetric signing keys, the backend uses Supabase `getClaims` so signatures are verified from the project JWKS. Keep the secret out of frontend variables and source control.
- Coalesced app-user sync requests in the frontend and removed network work from Supabase's auth-state callback.
- Added one retry for HTTP `401` responses after a shared Supabase session refresh. Socket authentication failures use the same refresh operation before reconnecting.
- Added request IDs, `X-Request-ID` response headers, structured HTTP duration/status logs, auth verification duration logs, and a periodic event-loop delay metric.
- Made automatic next-track advancement lock the room row and update queue and playback state within one transaction. Concurrent end events cannot promote multiple tracks against the same playback version.
- Added a Socket.IO playback request acknowledgment for client/server clock offset estimation. Playback applies hard drift corrections only and rate-limits periodic correction seeks to once per eight seconds.
- Avoided a duplicate initial queue HTTP snapshot when the room socket is already connected, and stabilized RoomPage queue/player callbacks to reduce unnecessary child renders.

## Database and socket notes

The current Prisma schema already defines indexes for room lookup, queue ordering, and playback state. No new index was added without production query plans. Room presence remains in process memory; multi-instance deployments need a Socket.IO adapter for cross-instance room broadcasts. If HTTP long-polling is enabled behind a load balancer, configure session affinity and forward WebSocket upgrade headers. Keep the polling fallback enabled unless the deployment environment has been validated for WebSocket-only transport.

## Verification

TypeScript checks and ESLint passed for both backend and frontend. Backend Vitest passed all 72 tests; frontend Vitest passed all 42 tests. The frontend lint has one pre-existing warning in the shared button component; the queue and RoomPage callback warnings introduced in this work were removed. Backend and frontend production builds completed. No real Supabase or PostgreSQL load test was possible without a seeded production-like environment. Do not interpret local unit checks as a production latency benchmark.

After deployment, compare `http.request` durations by route and status, `auth.verify` duration/mode, and event-loop delay. Add Supabase and database spans or provider-side traces if `/api/auth/me` still has high latency; the request log intentionally avoids logging tokens, user identifiers, or error messages.

## Rollout configuration

1. Set `SUPABASE_AUTH_TIMEOUT_MS` to a value appropriate for the region and network, keeping it within 250-15000 ms.
2. Set `SUPABASE_JWT_SECRET` only for legacy HS256 signing. Leave it unset for asymmetric signing keys.
3. Set `CLIENT_URL` and `SOCKET_CORS_ORIGIN` to the deployed frontend origin and configure the reverse proxy for Socket.IO polling and WebSocket upgrades.
4. Watch 401/503 rates, auth verification durations, request duration percentiles, event-loop delay, and socket reconnect frequency after rollout.
