import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  mockGetUser,
  mockUserFindUnique,
  mockUserUpdate,
  mockUserDelete,
  mockProfileFindFirst,
  mockProfileUpdate,
  mockTransaction,
  mockStorageList,
  mockStorageRemove,
  mockAdminDeleteUser,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockUserDelete: vi.fn(),
  mockProfileFindFirst: vi.fn(),
  mockProfileUpdate: vi.fn(),
  mockTransaction: vi.fn(),
  mockStorageList: vi.fn(),
  mockStorageRemove: vi.fn(),
  mockAdminDeleteUser: vi.fn(),
}));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({
    auth: { getUser: mockGetUser },
  }),
  getSupabaseAdminClient: () => ({
    storage: {
      from: () => ({
        list: mockStorageList,
        remove: mockStorageRemove,
      }),
    },
    auth: {
      admin: {
        deleteUser: mockAdminDeleteUser,
      },
    },
  }),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => mockTransaction(cb),
    user: {
      findUnique: mockUserFindUnique,
      update: mockUserUpdate,
      delete: mockUserDelete,
    },
    userProfile: {
      findFirst: mockProfileFindFirst,
      update: mockProfileUpdate,
    },
  },
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

import { createApp } from '../src/app';

const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

const sampleUser = {
  id: 'app-user-1',
  supabaseId: 'supa-user-1',
  email: 'alex@syncroom.dev',
  accountStatus: 'ACTIVE' as const,
  lastSeenAt: new Date(),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  ownedRooms: [],
  profile: {
    id: 'prof-1',
    username: 'alex_beats',
    displayName: 'Alex',
    avatarUrl: null,
    bio: 'Music fan',
    preferences: {
      theme: 'dark',
      notificationsEnabled: true,
      profileVisibility: 'PUBLIC',
      compactMode: false,
    },
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  },
};

describe('SyncRoom User Profile & Account — Phase 04 Backend', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-user-1',
          email: 'alex@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: {},
        },
      },
      error: null,
    });
    mockTransaction.mockImplementation((cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        user: { delete: mockUserDelete },
      }),
    );
  });

  it('rejects unauthenticated GET /api/users/me with 401', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
  });

  it('retrieves authenticated user profile with presence info', async () => {
    mockUserFindUnique.mockResolvedValue(sampleUser);

    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.data.user.profile.username).toBe('alex_beats');
    expect(res.body.data.user.presence.status).toBe('ONLINE');
  });

  it('updates own profile and normalizes username to lowercase', async () => {
    mockUserFindUnique.mockResolvedValue(sampleUser);
    mockProfileFindFirst.mockResolvedValue(null);
    mockUserUpdate.mockResolvedValue({
      ...sampleUser,
      profile: {
        ...sampleUser.profile,
        username: 'alex_new',
        displayName: 'Alex Rivera',
      },
    });

    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ username: 'Alex_New', displayName: 'Alex Rivera' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.profile.username).toBe('alex_new');
    expect(res.body.data.user.profile.displayName).toBe('Alex Rivera');
  });

  it('rejects mass assignment of protected fields on PATCH /api/users/me', async () => {
    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ supabaseId: 'hacked-id' });

    expect(res.status).toBe(400);
  });

  it('returns 409 when updating to an already taken username', async () => {
    mockUserFindUnique.mockResolvedValue(sampleUser);
    mockProfileFindFirst.mockResolvedValue({ id: 'other-prof' });

    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ username: 'taken_name' });

    expect(res.status).toBe(409);
    expect(res.body.message).toContain('already taken');
  });

  it('checks username availability (case-insensitive)', async () => {
    mockProfileFindFirst.mockResolvedValue(null);

    const res = await request(app).get('/api/users/check-username?username=FreshUser');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ username: 'freshuser', available: true });
  });

  it('retrieves and updates user preferences', async () => {
    mockUserFindUnique.mockResolvedValue(sampleUser);
    mockProfileUpdate.mockResolvedValue({});

    const getRes = await request(app)
      .get('/api/users/me/preferences')
      .set('Authorization', `Bearer ${VALID_JWT}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.preferences.theme).toBe('dark');

    const patchRes = await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ theme: 'system', compactMode: true });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.preferences).toMatchObject({
      theme: 'system',
      compactMode: true,
      notificationsEnabled: true,
    });
  });

  it('rejects account deletion without exact confirmation phrase', async () => {
    const res = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ confirmation: 'yes' });

    expect(res.status).toBe(400);
  });

  it('blocks account deletion when user still owns active rooms', async () => {
    mockUserFindUnique.mockResolvedValue({
      ...sampleUser,
      ownedRooms: [{ id: 'room-1' }],
    });

    const res = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ confirmation: 'DELETE MY ACCOUNT' });

    expect(res.status).toBe(409);
    expect(mockUserDelete).not.toHaveBeenCalled();
  });

  it('deletes account, cleans up avatars, and deletes Supabase auth user', async () => {
    mockUserFindUnique.mockResolvedValue(sampleUser);
    mockStorageList.mockResolvedValue({
      data: [{ name: 'avatar.png' }],
      error: null,
    });
    mockStorageRemove.mockResolvedValue({ error: null });
    mockUserDelete.mockResolvedValue(sampleUser);
    mockAdminDeleteUser.mockResolvedValue({ error: null });

    const res = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ confirmation: 'DELETE MY ACCOUNT' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      avatarCleanupSucceeded: true,
      authAccountDeleted: true,
    });
    expect(mockUserDelete).toHaveBeenCalledTimes(1);
    expect(mockAdminDeleteUser).toHaveBeenCalledWith('supa-user-1');
  });
});
