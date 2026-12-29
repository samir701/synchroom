import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockRoomFindUnique,
  mockPlaybackFindUnique,
  mockPlaybackCreate,
  mockPlaybackUpdate,
  mockTransaction,
  mockExecuteRaw,
  mockPromoteNextQueueItem,
} = vi.hoisted(() => ({
  mockRoomFindUnique: vi.fn(),
  mockPlaybackFindUnique: vi.fn(),
  mockPlaybackCreate: vi.fn(),
  mockPlaybackUpdate: vi.fn(),
  mockTransaction: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockPromoteNextQueueItem: vi.fn(),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => mockTransaction(cb),
    room: { findUnique: mockRoomFindUnique },
    playbackState: {
      findUnique: mockPlaybackFindUnique,
      create: mockPlaybackCreate,
      update: mockPlaybackUpdate,
    },
  },
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

vi.mock('../src/services/queue.service', () => ({
  promoteNextQueueItem: (...args: unknown[]) => mockPromoteNextQueueItem(...args),
  promoteNextQueueItemInTransaction: (...args: unknown[]) => mockPromoteNextQueueItem(...args),
}));

import {
  advanceToNextTrack,
  computeAuthoritativePosition,
  getRoomPlaybackState,
  pauseRoomPlayback,
  playRoomPlayback,
  resetPlaybackMemoryState,
  seekRoomPlayback,
  StalePlaybackVersionError,
} from '../src/services/playback.service';

const baseRoom = {
  id: 'room-1',
  code: 'K7M2P9XQ',
  ownerId: 'owner-1',
  status: 'ACTIVE' as const,
  expiresAt: null,
  members: [{ id: 'mem-1' }],
};

describe('Playback Synchronization Engine — Phase 10 Backend', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPlaybackMemoryState();
    mockRoomFindUnique.mockResolvedValue(baseRoom);
    mockTransaction.mockImplementation((cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        $executeRaw: mockExecuteRaw,
        room: { findUnique: mockRoomFindUnique },
        playbackState: {
          findUnique: mockPlaybackFindUnique,
          create: mockPlaybackCreate,
          update: mockPlaybackUpdate,
        },
      }),
    );
  });

  it('computes authoritative elapsed position only when PLAYING', () => {
    const t0 = new Date(1_000_000);
    expect(computeAuthoritativePosition('PLAYING', 10, t0, 1_005_500)).toBe(15.5);
    expect(computeAuthoritativePosition('PAUSED', 10, t0, 1_005_500)).toBe(10);
    expect(computeAuthoritativePosition('ENDED', 10, t0, 1_005_500)).toBe(10);
  });

  it('rejects non-member access to playback state (403)', async () => {
    mockRoomFindUnique.mockResolvedValue({ ...baseRoom, members: [] });
    await expect(getRoomPlaybackState('K7M2P9XQ', 'stranger-1')).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('rejects member play/pause/seek commands (owner-only 403)', async () => {
    await expect(
      playRoomPlayback('K7M2P9XQ', 'member-1', { videoId: 'vid-123456' }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(pauseRoomPlayback('K7M2P9XQ', 'member-1', {})).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(
      seekRoomPlayback('K7M2P9XQ', 'member-1', { positionSeconds: 30 }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('plays, pauses, and seeks with incrementing version numbers', async () => {
    const initialRow = {
      id: 'pb-1',
      roomId: 'room-1',
      videoId: null,
      status: 'PAUSED' as const,
      positionSeconds: 0,
      serverTimestamp: new Date(),
      version: 0,
      updatedById: null,
      updatedAt: new Date(),
    };

    mockPlaybackFindUnique.mockResolvedValue(initialRow);
    mockPlaybackUpdate.mockResolvedValueOnce({
      ...initialRow,
      videoId: 'vid-abc123',
      status: 'PLAYING',
      positionSeconds: 0,
      version: 1,
    });

    const played = await playRoomPlayback('K7M2P9XQ', 'owner-1', {
      videoId: 'vid-abc123',
      title: 'Song A',
      commandId: 'cmd-1',
      expectedVersion: 0,
    });
    expect(played.duplicate).toBe(false);
    expect(played.state.status).toBe('PLAYING');
    expect(played.state.version).toBe(1);
    expect(played.state.title).toBe('Song A');

    // Duplicate commandId is ignored safely
    const dup = await playRoomPlayback('K7M2P9XQ', 'owner-1', {
      videoId: 'vid-abc123',
      commandId: 'cmd-1',
    });
    expect(dup.duplicate).toBe(true);

    // Pause updates status & version
    mockPlaybackFindUnique.mockResolvedValue({
      ...initialRow,
      videoId: 'vid-abc123',
      status: 'PLAYING',
      version: 1,
    });
    mockPlaybackUpdate.mockResolvedValueOnce({
      ...initialRow,
      videoId: 'vid-abc123',
      status: 'PAUSED',
      positionSeconds: 25,
      version: 2,
    });
    const paused = await pauseRoomPlayback('K7M2P9XQ', 'owner-1', {
      positionSeconds: 25,
      expectedVersion: 1,
    });
    expect(paused.state.status).toBe('PAUSED');
    expect(paused.state.positionSeconds).toBe(25);
    expect(paused.state.version).toBe(2);

    // Seek updates position & version
    mockPlaybackFindUnique.mockResolvedValue({
      ...initialRow,
      videoId: 'vid-abc123',
      status: 'PAUSED',
      positionSeconds: 25,
      version: 2,
    });
    mockPlaybackUpdate.mockResolvedValueOnce({
      ...initialRow,
      videoId: 'vid-abc123',
      status: 'PAUSED',
      positionSeconds: 90,
      version: 3,
    });
    const sought = await seekRoomPlayback('K7M2P9XQ', 'owner-1', {
      positionSeconds: 90,
      expectedVersion: 2,
    });
    expect(sought.state.positionSeconds).toBe(90);
    expect(sought.state.version).toBe(3);
  });

  it('rejects stale revision with StalePlaybackVersionError', async () => {
    mockPlaybackFindUnique.mockResolvedValue({
      id: 'pb-1',
      roomId: 'room-1',
      videoId: 'vid-abc123',
      status: 'PLAYING',
      positionSeconds: 10,
      serverTimestamp: new Date(),
      version: 5,
      updatedById: 'owner-1',
      updatedAt: new Date(),
    });

    await expect(
      pauseRoomPlayback('K7M2P9XQ', 'owner-1', { expectedVersion: 4 }),
    ).rejects.toBeInstanceOf(StalePlaybackVersionError);
  });

  it('advances to next queue track and handles empty queue gracefully', async () => {
    mockPlaybackFindUnique.mockResolvedValue({
      id: 'pb-1',
      roomId: 'room-1',
      videoId: 'vid-old',
      status: 'PLAYING',
      positionSeconds: 120,
      serverTimestamp: new Date(),
      version: 2,
      updatedById: 'owner-1',
      updatedAt: new Date(),
    });

    mockPromoteNextQueueItem.mockResolvedValueOnce({
      nextItem: {
        id: 'q-next',
        videoId: 'vid-next',
        title: 'Next Song',
        channelTitle: 'Artist Next',
      },
      queue: { roomCode: 'K7M2P9XQ', items: [], totalCount: 0 },
    });

    mockPlaybackUpdate.mockResolvedValueOnce({
      id: 'pb-1',
      roomId: 'room-1',
      videoId: 'vid-next',
      status: 'PLAYING',
      positionSeconds: 0,
      serverTimestamp: new Date(),
      version: 3,
      updatedById: 'member-1',
      updatedAt: new Date(),
    });

    // Automatic next triggered by a member succeeds when expectedVersion matches
    const advanced = await advanceToNextTrack('K7M2P9XQ', 'member-1', {
      reason: 'ended',
      expectedVersion: 2,
    });
    expect(advanced.state.videoId).toBe('vid-next');
    expect(advanced.state.title).toBe('Next Song');
    expect(advanced.state.version).toBe(3);

    // Empty queue sets status to ENDED
    mockPlaybackFindUnique.mockResolvedValue({
      id: 'pb-1',
      roomId: 'room-1',
      videoId: 'vid-next',
      status: 'PLAYING',
      positionSeconds: 100,
      serverTimestamp: new Date(),
      version: 3,
      updatedById: 'owner-1',
      updatedAt: new Date(),
    });
    mockPromoteNextQueueItem.mockResolvedValueOnce({
      nextItem: null,
      queue: { roomCode: 'K7M2P9XQ', items: [], totalCount: 0 },
    });
    mockPlaybackUpdate.mockResolvedValueOnce({
      id: 'pb-1',
      roomId: 'room-1',
      videoId: 'vid-next',
      status: 'ENDED',
      positionSeconds: 0,
      serverTimestamp: new Date(),
      version: 4,
      updatedById: 'owner-1',
      updatedAt: new Date(),
    });

    const ended = await advanceToNextTrack('K7M2P9XQ', 'owner-1', {
      reason: 'manual',
      expectedVersion: 3,
    });
    expect(ended.state.status).toBe('ENDED');
  });
});
