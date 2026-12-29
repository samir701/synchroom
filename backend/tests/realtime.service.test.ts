import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockEnv } = vi.hoisted(() => ({
  mockEnv: {
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://test.supabase.co' as string | undefined,
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key' as string | undefined,
  },
}));

vi.mock('../src/config/env', () => ({ env: mockEnv }));

import {
  broadcastRoomEvent,
  createRealtimeEnvelope,
  formatRealtimeChannelTopic,
} from '../src/services/realtime.service';

describe('Supabase Realtime Broadcaster — Phase 15 Step 2', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.SUPABASE_URL = 'https://test.supabase.co';
    mockEnv.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('formats private room channel topics consistently in uppercase', () => {
    expect(formatRealtimeChannelTopic(' k7m2p9xq ')).toBe('room:K7M2P9XQ');
  });

  it('creates structured Broadcast envelopes with unique eventId and timestamp', () => {
    const a = createRealtimeEnvelope({
      roomCode: 'k7m2p9xq',
      type: 'playback:started',
      senderId: 'owner-1',
      version: 3,
      payload: { videoId: 'vid-123' },
    });
    const b = createRealtimeEnvelope({
      roomCode: 'k7m2p9xq',
      type: 'playback:started',
      senderId: 'owner-1',
      version: 3,
      payload: { videoId: 'vid-123' },
    });

    expect(a.eventId).not.toBe(b.eventId);
    expect(a.roomCode).toBe('K7M2P9XQ');
    expect(a.version).toBe(3);
    expect(typeof a.timestamp).toBe('number');
  });

  it('no-ops cleanly when Supabase service-role credentials are missing', async () => {
    mockEnv.SUPABASE_SERVICE_ROLE_KEY = undefined;
    const result = await broadcastRoomEvent({
      roomCode: 'ABCD1234',
      type: 'queue:cleared',
      senderId: 'owner-1',
      payload: { items: [] },
    });

    expect(result.sent).toBe(false);
    expect(result.envelope.roomCode).toBe('ABCD1234');
  });

  it('posts private broadcast message to Supabase Realtime HTTP API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await broadcastRoomEvent({
      roomCode: 'ABCD1234',
      type: 'playback:paused',
      senderId: 'owner-1',
      version: 5,
      payload: { status: 'PAUSED' },
    });

    expect(result.sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://test.supabase.co/realtime/v1/api/broadcast');
    expect(init.method).toBe('POST');

    const body = JSON.parse(init.body as string) as {
      messages: Array<{ topic: string; event: string; private: boolean; payload: { version: number } }>;
    };
    expect(body.messages[0]).toMatchObject({
      topic: 'room:ABCD1234',
      event: 'playback:paused',
      private: true,
      payload: { version: 5 },
    });
  });

  it('handles upstream network failure non-fatally without throwing', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch;

    const result = await broadcastRoomEvent({
      roomCode: 'ABCD1234',
      type: 'queue:item-added',
      senderId: 'member-1',
      payload: { id: 'q-1' },
    });

    expect(result.sent).toBe(false);
  });
});
