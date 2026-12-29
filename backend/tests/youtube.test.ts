import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

const { mockGetUser, mockEnv } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockEnv: {
    NODE_ENV: 'test',
    PORT: 5000,
    CLIENT_URL: 'http://localhost:5173',
    YOUTUBE_API_KEY: 'test-youtube-key' as string | undefined,
  },
}));

vi.mock('../src/config/env', () => ({ env: mockEnv }));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({ auth: { getUser: mockGetUser } }),
  getSupabaseAdminClient: vi.fn(),
}));

import { createApp } from '../src/app';
import { clearYouTubeSearchCache } from '../src/services/youtube.service';
import { formatDurationSeconds, parseIsoDurationToSeconds } from '../src/utils/youtube';

const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

describe('YouTube Duration Utilities', () => {
  it('parses ISO-8601 durations and formats them cleanly', () => {
    expect(parseIsoDurationToSeconds('PT3M42S')).toBe(222);
    expect(parseIsoDurationToSeconds('PT1H2M5S')).toBe(3725);
    expect(formatDurationSeconds(222)).toBe('3:42');
    expect(formatDurationSeconds(3725)).toBe('1:02:05');
    expect(formatDurationSeconds(null)).toBeNull();
  });
});

describe('YouTube Search API — Phase 07', () => {
  const app = createApp();
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    clearYouTubeSearchCache();
    mockEnv.YOUTUBE_API_KEY = 'test-youtube-key';
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-user-1',
          email: 'listener@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: {},
        },
      },
      error: null,
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/youtube/search?q=lofi');
    expect(res.status).toBe(401);
  });

  it('rejects empty query and invalid pageToken with 400', async () => {
    const emptyRes = await request(app)
      .get('/api/youtube/search?q=%20%20')
      .set('Authorization', `Bearer ${VALID_JWT}`);
    expect(emptyRes.status).toBe(400);

    const badTokenRes = await request(app)
      .get('/api/youtube/search?q=lofi&pageToken=bad!token')
      .set('Authorization', `Bearer ${VALID_JWT}`);
    expect(badTokenRes.status).toBe(400);
  });

  it('returns 503 when YOUTUBE_API_KEY is missing', async () => {
    mockEnv.YOUTUBE_API_KEY = undefined;
    const res = await request(app)
      .get('/api/youtube/search?q=lofi')
      .set('Authorization', `Bearer ${VALID_JWT}`);
    expect(res.status).toBe(503);
  });

  it('returns enriched search results with duration and pagination tokens', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          nextPageToken: 'NEXT_PAGE_123',
          pageInfo: { totalResults: 42 },
          items: [
            {
              id: { videoId: 'vid-abc' },
              snippet: {
                title: 'Midnight Drive',
                channelTitle: 'Synthwave FM',
                description: 'Retro vibes',
                publishedAt: '2025-06-01T00:00:00Z',
                thumbnails: { high: { url: 'https://img.example/hq.jpg' } },
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'vid-abc',
              contentDetails: { duration: 'PT4M15S' },
            },
          ],
        }),
      }) as unknown as typeof fetch;

    const res = await request(app)
      .get('/api/youtube/search?q=midnight')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      query: 'midnight',
      nextPageToken: 'NEXT_PAGE_123',
      totalResults: 42,
      cached: false,
    });
    expect(res.body.data.items[0]).toEqual({
      videoId: 'vid-abc',
      title: 'Midnight Drive',
      channelTitle: 'Synthwave FM',
      thumbnailUrl: 'https://img.example/hq.jpg',
      durationSeconds: 255,
      durationFormatted: '4:15',
      publishedAt: '2025-06-01T00:00:00Z',
      description: 'Retro vibes',
    });
  });

  it('maps YouTube quota exhaustion to HTTP 429', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({
        error: { errors: [{ reason: 'quotaExceeded' }] },
      }),
    }) as unknown as typeof fetch;

    const res = await request(app)
      .get('/api/youtube/search?q=synth')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(429);
    expect(res.body.message).toContain('quota');
  });
});
