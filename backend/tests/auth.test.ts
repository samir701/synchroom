import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const {
  mockGetUser,
  mockTransaction,
  mockUserFindUnique,
  mockUserCreate,
  mockUserUpdate,
  mockProfileFindUnique,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockTransaction: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserCreate: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockProfileFindUnique: vi.fn(),
}));

vi.mock('../src/config/supabase', () => ({
  getSupabaseAuthClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
  getSupabaseAdminClient: vi.fn(),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => mockTransaction(cb),
    user: {
      findUnique: mockUserFindUnique,
      create: mockUserCreate,
      update: mockUserUpdate,
    },
    userProfile: {
      findUnique: mockProfileFindUnique,
    },
  },
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

import { createApp } from '../src/app';

const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

const baseTx = {
  user: {
    findUnique: mockUserFindUnique,
    create: mockUserCreate,
    update: mockUserUpdate,
  },
  userProfile: {
    findUnique: mockProfileFindUnique,
  },
};

describe('SyncRoom Authentication — Phase 03 Backend', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation((cb: (tx: typeof baseTx) => Promise<unknown>) =>
      cb(baseTx),
    );
  });

  it('rejects GET /api/auth/me with 401 when authorization token is missing', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 401,
      message: expect.stringContaining('required'),
    });
  });

  it('rejects malformed authorization headers with 401', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Basic abc123');

    expect(res.status).toBe(401);
    expect(res.body.message).toContain('Malformed');
  });

  it('rejects invalid JWT format with 401', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-jwt');

    expect(res.status).toBe(401);
    expect(res.body.message).toContain('Invalid authentication token format');
  });

  it('rejects expired JWT verified by Supabase with 401', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'JWT expired' },
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(401);
    expect(res.body.message).toContain('expired');
  });

  it('rejects invalid JWT verified by Supabase with 401', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'invalid claim: missing sub claim' },
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(401);
    expect(res.body.message).toContain('Invalid or unauthorized');
  });

  it('returns verified identity and synced user on GET /api/auth/me with valid JWT', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-uuid-123',
          email: 'listener@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: { displayName: 'Alex' },
        },
      },
      error: null,
    });

    mockUserFindUnique.mockResolvedValue({
      id: 'app-uuid-456',
      supabaseId: 'supa-uuid-123',
      email: 'listener@syncroom.dev',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      profile: {
        id: 'prof-1',
        username: 'alex_123',
        displayName: 'Alex',
        avatarUrl: null,
        bio: null,
      },
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${VALID_JWT}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.identity).toEqual({
      supabaseId: 'supa-uuid-123',
      email: 'listener@syncroom.dev',
      emailVerified: true,
    });
    expect(res.body.data.user.id).toBe('app-uuid-456');
  });

  it('coalesces concurrent verification of the same JWT', async () => {
    mockGetUser.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return {
        data: {
          user: {
            id: 'supa-concurrent-1',
            email: 'concurrent@syncroom.dev',
            email_confirmed_at: null,
            user_metadata: {},
          },
        },
        error: null,
      };
    });
    mockUserFindUnique.mockResolvedValue({
      id: 'app-concurrent-1',
      supabaseId: 'supa-concurrent-1',
      email: 'concurrent@syncroom.dev',
      createdAt: new Date(),
      updatedAt: new Date(),
      profile: { id: 'prof-concurrent-1', username: 'concurrent', displayName: 'Concurrent', avatarUrl: null, bio: null },
    });

    const authHeader = `Bearer ${VALID_JWT}`;
    const [first, second] = await Promise.all([
      request(app).get('/api/auth/me').set('Authorization', authHeader),
      request(app).get('/api/auth/me').set('Authorization', authHeader),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });

  it('synchronizes a new user on POST /api/auth/sync', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-new-1',
          email: 'newuser@syncroom.dev',
          email_confirmed_at: null,
          user_metadata: {},
        },
      },
      error: null,
    });

    mockUserFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    mockProfileFindUnique.mockResolvedValue(null);
    mockUserCreate.mockResolvedValue({
      id: 'app-new-1',
      supabaseId: 'supa-new-1',
      email: 'newuser@syncroom.dev',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      profile: {
        id: 'prof-new-1',
        username: 'new_listener',
        displayName: 'New Listener',
        avatarUrl: null,
        bio: null,
      },
    });

    const res = await request(app)
      .post('/api/auth/sync')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ displayName: 'New Listener', username: 'new_listener' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.supabaseId).toBe('supa-new-1');
    expect(mockUserCreate).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate user records on repeated POST /api/auth/sync', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-dup-1',
          email: 'dup@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: {},
        },
      },
      error: null,
    });

    mockUserFindUnique.mockResolvedValue({
      id: 'app-dup-1',
      supabaseId: 'supa-dup-1',
      email: 'dup@syncroom.dev',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      profile: {
        id: 'prof-dup-1',
        username: 'dup_user',
        displayName: 'Dup User',
        avatarUrl: null,
        bio: null,
      },
    });

    const res = await request(app)
      .post('/api/auth/sync')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe('app-dup-1');
    expect(mockUserCreate).not.toHaveBeenCalled();
  });

  it('rejects invalid POST /api/auth/sync payloads with 400', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-val-1',
          email: 'val@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: {},
        },
      },
      error: null,
    });

    const res = await request(app)
      .post('/api/auth/sync')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ username: 'bad username!' });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Invalid request payload');
  });

  it('rejects untrusted userId injection in POST /api/auth/sync body', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'supa-val-2',
          email: 'val2@syncroom.dev',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: {},
        },
      },
      error: null,
    });

    const res = await request(app)
      .post('/api/auth/sync')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ userId: 'forged-user-id' });

    expect(res.status).toBe(400);
  });
});
