import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  mockGetUser,
  mockUserFindUnique,
  mockRoomFindUnique,
  mockQueueFindMany,
  mockQueueFindFirst,
  mockQueueCreate,
  mockQueueUpdate,
  mockQueueDelete,
  mockQueueDeleteMany,
  mockTransaction,
  mockExecuteRaw,
  mockBroadcastRoomEvent,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockRoomFindUnique: vi.fn(),
  mockQueueFindMany: vi.fn(),
  mockQueueFindFirst: vi.fn(),
  mockQueueCreate: vi.fn(),
  mockQueueUpdate: vi.fn(),
  mockQueueDelete: vi.fn(),
  mockQueueDeleteMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockBroadcastRoomEvent: vi.fn().mockResolvedValue(true),
}));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({ auth: { getUser: mockGetUser } }),
  getSupabaseAdminClient: vi.fn(),
}));

vi.mock('../src/services/realtime.service', () => ({
  broadcastRoomEvent: mockBroadcastRoomEvent,
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => mockTransaction(cb),
    user: { findUnique: mockUserFindUnique },
    room: { findUnique: mockRoomFindUnique },
    queueItem: {
      findMany: mockQueueFindMany,
      findFirst: mockQueueFindFirst,
      create: mockQueueCreate,
      update: mockQueueUpdate,
      delete: mockQueueDelete,
      deleteMany: mockQueueDeleteMany,
    },
  },
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

import { createApp } from '../src/app';

const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';
const ITEM_1_ID = '11111111-1111-4111-8111-111111111111';
const ITEM_2_ID = '22222222-2222-4222-8222-222222222222';

const baseRoom = {
  id: 'room-1',
  code: 'K7M2P9XQ',
  ownerId: 'owner-id',
  status: 'ACTIVE' as const,
  expiresAt: null,
  members: [{ id: 'mem-1' }],
};

const item1 = {
  id: ITEM_1_ID,
  roomId: 'room-1',
  videoId: 'vid-aaa111',
  title: 'Track One',
  channelTitle: 'Artist A',
  thumbnailUrl: 'https://img.example/1.jpg',
  durationSeconds: 180,
  position: 0,
  addedById: 'owner-id',
  addedAt: new Date('2026-01-01T00:00:00.000Z'),
  addedBy: {
    id: 'owner-id',
    profile: { username: 'owner_user', displayName: 'Owner', avatarUrl: null },
  },
};

const item2 = {
  id: ITEM_2_ID,
  roomId: 'room-1',
  videoId: 'vid-bbb222',
  title: 'Track Two',
  channelTitle: 'Artist B',
  thumbnailUrl: null,
  durationSeconds: 200,
  position: 1,
  addedById: 'member-id',
  addedAt: new Date('2026-01-01T00:01:00.000Z'),
  addedBy: {
    id: 'member-id',
    profile: { username: 'member_user', displayName: 'Member', avatarUrl: null },
  },
};

describe('Collaborative Music Queue — Phase 09 Backend', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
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
    mockUserFindUnique.mockResolvedValue({ id: 'owner-id' });
    mockRoomFindUnique.mockResolvedValue(baseRoom);
    mockTransaction.mockImplementation((cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        $executeRaw: mockExecuteRaw,
        room: { findUnique: mockRoomFindUnique },
        queueItem: {
          findMany: mockQueueFindMany,
          findFirst: mockQueueFindFirst,
          create: mockQueueCreate,
          update: mockQueueUpdate,
          delete: mockQueueDelete,
          deleteMany: mockQueueDeleteMany,
        },
      }),
    );
  });

  it('returns an empty queue snapshot cleanly', async () => {
    mockQueueFindMany.mockResolvedValue([]);

    const res = await request(app)
      .get('/api/rooms/K7M2P9XQ/queue')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      roomCode: 'K7M2P9XQ',
      items: [],
      totalCount: 0,
    });
  });

  it('adds a validated item at next position and broadcasts queue:item-added', async () => {
    mockQueueFindFirst.mockResolvedValue({ position: 0 });
    mockQueueCreate.mockResolvedValue(item2);
    mockQueueFindMany.mockResolvedValue([item1, item2]);

    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/queue')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({
        videoId: 'vid-bbb222',
        title: 'Track Two',
        channelTitle: 'Artist B',
        durationSeconds: 200,
      });

    expect(res.status).toBe(201);
    expect(mockExecuteRaw).toHaveBeenCalled();
    expect(mockQueueCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ position: 1, addedById: 'owner-id' }),
      }),
    );
    expect(mockBroadcastRoomEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: 'K7M2P9XQ',
        type: 'queue:item-added',
        senderId: 'owner-id',
      }),
    );
  });

  it('rejects invalid video metadata with 400', async () => {
    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/queue')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ videoId: 'x', title: '' });

    expect(res.status).toBe(400);
  });

  it('rejects non-member queue access with 403', async () => {
    mockUserFindUnique.mockResolvedValue({ id: 'stranger-id' });
    mockRoomFindUnique.mockResolvedValue({ ...baseRoom, members: [] });

    const res = await request(app)
      .get('/api/rooms/K7M2P9XQ/queue')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(403);
  });

  it('prevents a member from removing another member item (403)', async () => {
    mockUserFindUnique.mockResolvedValue({ id: 'member-id' });
    mockRoomFindUnique.mockResolvedValue(baseRoom);
    mockQueueFindFirst.mockResolvedValue({ id: ITEM_1_ID, addedById: 'owner-id' });

    const res = await request(app)
      .delete(`/api/rooms/K7M2P9XQ/queue/${ITEM_1_ID}`)
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(403);
    expect(mockQueueDelete).not.toHaveBeenCalled();
  });

  it('allows owner to remove any item and compacts positions safely', async () => {
    mockQueueFindFirst.mockResolvedValue({ id: ITEM_1_ID, addedById: 'member-id' });
    mockQueueDelete.mockResolvedValue(item1);
    mockQueueFindMany
      .mockResolvedValueOnce([{ id: ITEM_2_ID }])
      .mockResolvedValueOnce([{ ...item2, position: 0 }]);

    const res = await request(app)
      .delete(`/api/rooms/K7M2P9XQ/queue/${ITEM_1_ID}`)
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(mockQueueUpdate).toHaveBeenCalledWith({
      where: { id: ITEM_2_ID },
      data: { position: -1 },
    });
    expect(mockQueueUpdate).toHaveBeenCalledWith({
      where: { id: ITEM_2_ID },
      data: { position: 0 },
    });
    expect(mockBroadcastRoomEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: 'K7M2P9XQ',
        type: 'queue:item-removed',
        senderId: 'owner-id',
      }),
    );
  });

  it('reorders queue atomically using negative temporary positions', async () => {
    mockQueueFindMany
      .mockResolvedValueOnce([{ id: ITEM_1_ID }, { id: ITEM_2_ID }])
      .mockResolvedValueOnce([
        { ...item2, position: 0 },
        { ...item1, position: 1 },
      ]);

    const res = await request(app)
      .patch('/api/rooms/K7M2P9XQ/queue/reorder')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ orderedItemIds: [ITEM_2_ID, ITEM_1_ID] });

    expect(res.status).toBe(200);
    expect(mockBroadcastRoomEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: 'K7M2P9XQ',
        type: 'queue:reordered',
        senderId: 'owner-id',
      }),
    );
  });

  it('rejects duplicate IDs in reorder payload', async () => {
    mockQueueFindMany.mockResolvedValueOnce([{ id: ITEM_1_ID }, { id: ITEM_2_ID }]);

    const res = await request(app)
      .patch('/api/rooms/K7M2P9XQ/queue/reorder')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ orderedItemIds: [ITEM_1_ID, ITEM_1_ID] });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Duplicate');
  });

  it('prevents non-owner from clearing queue (403)', async () => {
    mockUserFindUnique.mockResolvedValue({ id: 'member-id' });

    const res = await request(app)
      .delete('/api/rooms/K7M2P9XQ/queue')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(403);
  });

  it('allows owner to clear queue and broadcast queue:cleared', async () => {
    mockQueueDeleteMany.mockResolvedValue({ count: 2 });

    const res = await request(app)
      .delete('/api/rooms/K7M2P9XQ/queue')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
    expect(mockBroadcastRoomEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: 'K7M2P9XQ',
        type: 'queue:cleared',
        senderId: 'owner-id',
      }),
    );
  });

  it('allows owner to promote next song and broadcasts queue:next-changed', async () => {
    mockQueueFindFirst.mockResolvedValue(item1);
    mockQueueDelete.mockResolvedValue(item1);
    mockQueueFindMany.mockResolvedValueOnce([{ ...item2, position: 0 }]);

    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/queue/next')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.data.nextItem.videoId).toBe('vid-aaa111');
    expect(mockBroadcastRoomEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: 'K7M2P9XQ',
        type: 'queue:next-changed',
        senderId: 'owner-id',
      }),
    );
  });
});
