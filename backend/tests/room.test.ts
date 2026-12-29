import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  mockGetUser,
  mockUserFindUnique,
  mockRoomCreate,
  mockRoomFindUnique,
  mockRoomFindMany,
  mockRoomUpdate,
  mockRoomUpdateMany,
  mockMemberFindUnique,
  mockMemberFindMany,
  mockMemberCount,
  mockMemberCreate,
  mockMemberDelete,
  mockMemberDeleteMany,
  mockProfileFindFirst,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockRoomCreate: vi.fn(),
  mockRoomFindUnique: vi.fn(),
  mockRoomFindMany: vi.fn(),
  mockRoomUpdate: vi.fn(),
  mockRoomUpdateMany: vi.fn(),
  mockMemberFindUnique: vi.fn(),
  mockMemberFindMany: vi.fn(),
  mockMemberCount: vi.fn(),
  mockMemberCreate: vi.fn(),
  mockMemberDelete: vi.fn(),
  mockMemberDeleteMany: vi.fn(),
  mockProfileFindFirst: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({ auth: { getUser: mockGetUser } }),
  getSupabaseAdminClient: vi.fn(),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => mockTransaction(cb),
    user: { findUnique: mockUserFindUnique },
    room: {
      create: mockRoomCreate,
      findUnique: mockRoomFindUnique,
      findMany: mockRoomFindMany,
      update: mockRoomUpdate,
      updateMany: mockRoomUpdateMany,
    },
    roomMember: {
      findUnique: mockMemberFindUnique,
      findMany: mockMemberFindMany,
      count: mockMemberCount,
      create: mockMemberCreate,
      delete: mockMemberDelete,
      deleteMany: mockMemberDeleteMany,
    },
    userProfile: { findFirst: mockProfileFindFirst },
  },
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

import { createApp } from '../src/app';
import { generateRoomCode, normalizeRoomCode } from '../src/utils/roomCode';
import { cleanupExpiredRooms } from '../src/services/room.service';

const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

const ownerUser = {
  id: 'owner-uuid',
  supabaseId: 'supa-owner',
  email: 'owner@syncroom.dev',
  profile: { username: 'owner_user', displayName: 'Owner', avatarUrl: null },
};

const memberUser = {
  id: 'member-uuid',
  supabaseId: 'supa-member',
  email: 'member@syncroom.dev',
  profile: { username: 'member_user', displayName: 'Member', avatarUrl: null },
};

const sampleRoom = {
  id: 'room-uuid-1',
  code: 'K7M2P9XQ',
  name: 'Late Night Synth',
  description: 'Ambient vibes',
  ownerId: 'owner-uuid',
  isPrivate: true,
  status: 'ACTIVE' as const,
  maxMembers: 10,
  expiresAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  owner: {
    profile: { username: 'owner_user', displayName: 'Owner', avatarUrl: null },
  },
  _count: { members: 1 },
  members: [],
};

describe('Room Code Generator', () => {
  it('generates 8-character ambiguous-free uppercase room codes', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect(normalizeRoomCode(' ab-cd 12 ')).toBe('ABCD12');
  });
});

describe('SyncRoom Listening Rooms — Phase 05 Backend', () => {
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
    mockUserFindUnique.mockResolvedValue(ownerUser);
    mockTransaction.mockImplementation((cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        room: {
          create: mockRoomCreate,
          findUnique: mockRoomFindUnique,
          update: mockRoomUpdate,
        },
        roomMember: {
          findUnique: mockMemberFindUnique,
          count: mockMemberCount,
          create: mockMemberCreate,
          update: vi.fn(),
          updateMany: vi.fn(),
        },
        userProfile: { findFirst: mockProfileFindFirst },
      }),
    );
  });

  it('rejects unauthenticated requests to /api/rooms', async () => {
    const res = await request(app).get('/api/rooms');
    expect(res.status).toBe(401);
  });

  it('creates a room atomically with creator as owner', async () => {
    mockRoomCreate.mockResolvedValue(sampleRoom);

    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ name: 'Late Night Synth', privacy: 'PRIVATE', maxMembers: 10 });

    expect(res.status).toBe(201);
    expect(res.body.data.room.code).toBe('K7M2P9XQ');
    expect(res.body.data.room.isOwner).toBe(true);
    expect(res.body.data.room.inviteUrl).toContain('/join/K7M2P9XQ');
  });

  it('rejects mass assignment of ownerId on room creation', async () => {
    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ name: 'Hack', ownerId: 'someone-else' });

    expect(res.status).toBe(400);
  });

  it('returns alreadyMember=true when joining a room already joined', async () => {
    mockRoomFindUnique.mockResolvedValue(sampleRoom);
    mockMemberFindUnique.mockResolvedValue({ id: 'membership-1' });

    const res = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ code: 'K7M2P9XQ' });

    expect(res.status).toBe(200);
    expect(res.body.data.alreadyMember).toBe(true);
    expect(mockMemberCreate).not.toHaveBeenCalled();
  });

  it('enforces room capacity limit with 409 Conflict', async () => {
    mockUserFindUnique.mockResolvedValue(memberUser);
    mockRoomFindUnique.mockResolvedValue({ ...sampleRoom, maxMembers: 2 });
    mockMemberFindUnique.mockResolvedValue(null);
    mockMemberCount.mockResolvedValue(2);

    const res = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ code: 'K7M2P9XQ' });

    expect(res.status).toBe(409);
    expect(res.body.message).toContain('capacity');
  });

  it('rejects joining an expired room with 410 Gone', async () => {
    mockRoomFindUnique.mockResolvedValue({
      ...sampleRoom,
      expiresAt: new Date(Date.now() - 60_000),
    });

    const res = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ code: 'K7M2P9XQ' });

    expect(res.status).toBe(410);
    expect(res.body.message).toContain('expired');
  });

  it('denies non-member access to a private room with 403', async () => {
    mockUserFindUnique.mockResolvedValue(memberUser);
    mockRoomFindUnique.mockResolvedValue({ ...sampleRoom, members: [] });

    const res = await request(app)
      .get('/api/rooms/K7M2P9XQ')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(403);
  });

  it('prevents room owner from silently leaving without transfer or closure', async () => {
    mockRoomFindUnique.mockResolvedValue({
      id: 'room-uuid-1',
      ownerId: 'owner-uuid',
      status: 'ACTIVE',
    });

    const res = await request(app)
      .post('/api/rooms/K7M2P9XQ/leave')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(409);
    expect(res.body.message).toContain('transferring ownership');
  });

  it('prevents non-owner from updating room settings', async () => {
    mockUserFindUnique.mockResolvedValue(memberUser);
    mockRoomFindUnique.mockResolvedValue(sampleRoom);

    const res = await request(app)
      .patch('/api/rooms/K7M2P9XQ')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ name: 'Hijacked' });

    expect(res.status).toBe(403);
  });

  it('closes a room when requested by owner', async () => {
    mockRoomFindUnique.mockResolvedValue({
      id: 'room-uuid-1',
      ownerId: 'owner-uuid',
      status: 'ACTIVE',
    });
    mockRoomUpdate.mockResolvedValue({ ...sampleRoom, status: 'CLOSED' });

    const res = await request(app)
      .delete('/api/rooms/K7M2P9XQ')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(mockRoomUpdate).toHaveBeenCalledWith({
      where: { id: 'room-uuid-1' },
      data: { status: 'CLOSED' },
    });
  });

  it('cleans up expired rooms via reusable cleanup service', async () => {
    mockRoomUpdateMany.mockResolvedValue({ count: 3 });

    const result = await cleanupExpiredRooms();
    expect(result).toEqual({ closedCount: 3 });
  });
});
