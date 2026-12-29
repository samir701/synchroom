import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  mockGetUser,
  mockUserFindUnique,
  mockRoomFindUnique,
  mockPlaybackFindUnique,
  mockPlaybackUpdate,
  mockTransaction,
  mockBroadcast,
  mockPromoteNext,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockRoomFindUnique: vi.fn(),
  mockPlaybackFindUnique: vi.fn(),
  mockPlaybackUpdate: vi.fn(),
  mockTransaction: vi.fn(),
  mockBroadcast: vi.fn(),
  mockPromoteNext: vi.fn(),
}));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({ auth: { getUser: mockGetUser } }),
  getSupabaseAdminClient: vi.fn(),
}));

vi.mock('../src/services/realtime.service', () => ({
  broadcastRoomEvent: (...args: unknown[]) => mockBroadcast(...args),
  formatRealtimeChannelTopic: (code: string) => `room:${code.toUpperCase()}`,
}));

vi.mock('../src/services/queue.service', () => ({
  resolveUserIdFromSupabase: async () => (await mockUserFindUnique()).id,
  promoteNextQueueItemInTransaction: (...args: unknown[]) => mockPromoteNext(...args),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => mockTransaction(cb),
    user: { findUnique: mockUserFindUnique },
    room: { findUnique: mockRoomFindUnique },
    playbackState: {
      findUnique: mockPlaybackFindUnique,
      update: mockPlaybackUpdate,
    },
  },
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

import { createApp } from '../src/app';
import { resetPlaybackMemoryState } from '../src/services/playback.service';

const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

const baseRoom = {
  id: 'room-1',
  code: 'K7M2P9XQ',
  ownerId: 'owner-1',
  status: 'ACTIVE' as const,
  expiresAt: null,
  members: [{ id: 'm-1' }],
};

const baseRow = {
  id: 'pb-1',
  roomId: 'room-1',
  videoId: 'vid-abc123',
  queueItemId: null,
  trackTitle: 'Song A',
  channelTitle: 'Artist A',
  lastCommandId: null,
  status: 'PAUSED' as const,
  positionSeconds: 15,
  serverTimestamp: new Date(),
  version: 2,
  updatedById: 'owner-1',
  updatedAt: new Date(),
};

describe('Playback REST API — Phase 15 Steps 3 & 4', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
    resetPlaybackMemoryState();
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-owner',
          email: 'owner@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: {},
        },
      },
      error: null,
    });
    mockUserFindUnique.mockResolvedValue({ id: 'owner-1' });
    mockRoomFindUnique.mockResolvedValue(baseRoom);
    mockPlaybackFindUnique.mockResolvedValue(baseRow);
    mockBroadcast.mockResolvedValue({ sent: true });
    mockTransaction.mockImplementation((cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        $executeRaw: vi.fn(),
        room: { findUnique: mockRoomFindUnique },
        playbackState: {
          findUnique: mockPlaybackFindUnique,
          update: mockPlaybackUpdate,
        },
      }),
    );
  });

  it('rejects unauthenticated GET /api/rooms/K7M2P9XQ/playback with 401', async () => {
    const res = await request(app).get('/api/rooms/K7M2P9XQ/playback');
    expect(res.status).toBe(401);
  });

  it('returns authoritative playback state with persisted metadata', async () => {
    const res = await request(app)
      .get('/api/rooms/K7M2P9XQ/playback')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      roomCode: 'K7M2P9XQ',
      videoId: 'vid-abc123',
      title: 'Song A',
      channelTitle: 'Artist A',
      version: 2,
    });
    expect(typeof res.body.data.serverNow).toBe('number');
  });

  it('plays via REST and broadcasts playback:started via Supabase Realtime', async () => {
    mockPlaybackUpdate.mockResolvedValue({
      ...baseRow,
      status: 'PLAYING',
      version: 3,
    });

    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/playback/play')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ commandId: 'cmd-play-1', expectedVersion: 2 });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('PLAYING');
    expect(mockBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: 'K7M2P9XQ',
        type: 'playback:started',
        senderId: 'owner-1',
        version: 3,
      }),
    );
  });

  it('returns 409 with latestState on stale expectedVersion without broadcasting', async () => {
    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/playback/pause')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ expectedVersion: 1 });

    expect(res.status).toBe(409);
    expect(res.body.data.version).toBe(2);
    expect(mockBroadcast).not.toHaveBeenCalled();
  });

  it('rejects non-owner seek with 403', async () => {
    mockUserFindUnique.mockResolvedValue({ id: 'member-1' });

    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/playback/seek')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ positionSeconds: 45 });

    expect(res.status).toBe(403);
    expect(mockBroadcast).not.toHaveBeenCalled();
  });

  it('advances track via POST /next and broadcasts queue + playback events', async () => {
    mockPromoteNext.mockResolvedValue({
      nextItem: {
        id: 'q-2',
        videoId: 'vid-next22',
        title: 'Next Song',
        channelTitle: 'Artist Next',
      },
      queue: { roomCode: 'K7M2P9XQ', items: [], totalCount: 0 },
    });
    mockPlaybackUpdate.mockResolvedValue({
      ...baseRow,
      videoId: 'vid-next22',
      trackTitle: 'Next Song',
      channelTitle: 'Artist Next',
      status: 'PLAYING',
      positionSeconds: 0,
      version: 3,
    });

    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/playback/next')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ reason: 'manual', expectedVersion: 2 });

    expect(res.status).toBe(200);
    expect(res.body.data.videoId).toBe('vid-next22');
    expect(mockBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'queue:next-changed' }),
    );
    expect(mockBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'playback:track-changed' }),
    );
  });
});
