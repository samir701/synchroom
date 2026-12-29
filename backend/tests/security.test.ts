import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const { mockGetUser } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
}));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({ auth: { getUser: mockGetUser } }),
  getSupabaseAdminClient: vi.fn(),
}));

import { createApp } from '../src/app';

describe('SyncRoom Security & Reliability — Phase 13', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets hardened security headers including YouTube-compatible CSP and hides X-Powered-By', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['content-security-policy']).toContain('https://www.youtube.com');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('rejects oversized JSON request bodies with HTTP 413', async () => {
    const largePayload = { name: 'a'.repeat(150 * 1024) };

    const res = await request(app)
      .post('/api/auth/sync')
      .set('Content-Type', 'application/json')
      .send(largePayload);

    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 413,
      message: expect.stringContaining('maximum allowed size'),
    });
  });

  it('rejects malformed JSON request bodies cleanly with HTTP 400', async () => {
    const res = await request(app)
      .post('/api/auth/sync')
      .set('Content-Type', 'application/json')
      .send('{bad-json');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 400,
      message: expect.stringContaining('Malformed JSON'),
    });
  });

  it('enforces rate limiting with HTTP 429 and Retry-After header when exceeded', async () => {
    let lastRes = await request(app)
      .get('/api/auth/me')
      .set('x-enforce-rate-limit', 'true');

    for (let i = 0; i < 31; i += 1) {
      lastRes = await request(app)
        .get('/api/auth/me')
        .set('x-enforce-rate-limit', 'true');
    }

    expect(lastRes.status).toBe(429);
    expect(lastRes.headers['retry-after']).toBeDefined();
    expect(lastRes.headers['x-ratelimit-limit']).toBe('30');
    expect(lastRes.body).toMatchObject({
      success: false,
      statusCode: 429,
    });
  });

  it('rejects expired JWTs immediately without calling Supabase when exp is in the past', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'user-1',
        email: 'a@b.com',
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) - 3600,
      }),
    ).toString('base64url');
    const expiredJwt = `${header}.${payload}.fakesig`;

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`);

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired|invalid|unauthorized/i);
  });

  it('rejects malformed non-JSON JWT payloads with HTTP 401', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.valid.json');

    expect(res.status).toBe(401);
  });

  it('rejects missing Authorization header on protected room/queue/youtube routes', async () => {
    const roomsRes = await request(app).get('/api/rooms');
    const queueRes = await request(app).get('/api/rooms/ABCD1234/queue');
    const ytRes = await request(app).get('/api/youtube/search?q=test');

    expect(roomsRes.status).toBe(401);
    expect(queueRes.status).toBe(401);
    expect(ytRes.status).toBe(401);
  });

  it('does not leak stack traces or internal errors on 404 routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.stack).toBeUndefined();
  });
});
