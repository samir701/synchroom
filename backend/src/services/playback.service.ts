import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/appError';
import { normalizeRoomCode } from '../utils/roomCode';
import { promoteNextQueueItemInTransaction } from './queue.service';
import type {
  AuthoritativePlaybackStatus,
  PlaybackCommandResult,
  PlaybackStateDTO,
} from '../types/playback.types';

const MAX_REMEMBERED_COMMANDS_PER_ROOM = 100;
const PLAYBACK_TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 };

interface RoomPlaybackMeta {
  queueItemId: string | null;
  title: string | null;
  channelTitle: string | null;
  lastCommandId: string | null;
  processedCommands: string[];
}

const roomPlaybackMeta = new Map<string, RoomPlaybackMeta>();

function getOrCreateMeta(roomCode: string): RoomPlaybackMeta {
  const key = roomCode.toUpperCase();
  let meta = roomPlaybackMeta.get(key);
  if (!meta) {
    meta = {
      queueItemId: null,
      title: null,
      channelTitle: null,
      lastCommandId: null,
      processedCommands: [],
    };
    roomPlaybackMeta.set(key, meta);
  }
  return meta;
}

function recordCommandId(meta: RoomPlaybackMeta, commandId: string | undefined): void {
  if (!commandId) return;
  meta.lastCommandId = commandId;
  meta.processedCommands.push(commandId);
  if (meta.processedCommands.length > MAX_REMEMBERED_COMMANDS_PER_ROOM) {
    meta.processedCommands.shift();
  }
}

function isDuplicateCommand(
  meta: RoomPlaybackMeta,
  commandId: string | undefined,
): boolean {
  if (!commandId) return false;
  return meta.processedCommands.includes(commandId);
}

export function resetPlaybackMemoryState(): void {
  roomPlaybackMeta.clear();
}

/**
 * Computes authoritative playback position from server state and server clock.
 * Never trusts client-provided clocks or timestamps.
 */
export function computeAuthoritativePosition(
  status: AuthoritativePlaybackStatus,
  positionSeconds: number,
  serverTimestamp: Date,
  nowMs = Date.now(),
): number {
  if (status !== 'PLAYING') {
    return Math.max(0, positionSeconds);
  }
  const elapsedSeconds = Math.max(0, (nowMs - serverTimestamp.getTime()) / 1000);
  return Math.max(0, Number((positionSeconds + elapsedSeconds).toFixed(3)));
}

function toPlaybackStateDTO(
  roomCode: string,
  row: {
    videoId: string | null;
    queueItemId?: string | null;
    trackTitle?: string | null;
    channelTitle?: string | null;
    lastCommandId?: string | null;
    status: AuthoritativePlaybackStatus;
    positionSeconds: number;
    serverTimestamp: Date;
    version: number;
  },
  meta: RoomPlaybackMeta,
  nowMs = Date.now(),
): PlaybackStateDTO {
  return {
    roomCode,
    videoId: row.videoId,
    queueItemId: row.queueItemId ?? meta.queueItemId,
    title: row.trackTitle ?? meta.title,
    channelTitle: row.channelTitle ?? meta.channelTitle,
    status: row.status,
    positionSeconds: row.positionSeconds,
    computedPositionSeconds: computeAuthoritativePosition(
      row.status,
      row.positionSeconds,
      row.serverTimestamp,
      nowMs,
    ),
    serverTimestamp: row.serverTimestamp.getTime(),
    serverNow: nowMs,
    version: row.version,
    lastCommandId: row.lastCommandId ?? meta.lastCommandId,
  };
}

async function lockRoomRow(tx: Prisma.TransactionClient, roomId: string): Promise<void> {
  if (typeof tx.$executeRaw === 'function') {
    await tx.$executeRaw`SELECT id FROM "rooms" WHERE id = ${roomId}::uuid FOR UPDATE`;
  }
}

async function resolveAuthorizedRoom(
  tx: Prisma.TransactionClient,
  rawRoomCode: string,
  userId: string,
  requireOwner: boolean,
) {
  const code = normalizeRoomCode(rawRoomCode);

  const room = await tx.room.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      ownerId: true,
      status: true,
      expiresAt: true,
      members: {
        where: { userId },
        select: { id: true },
      },
    },
  });

  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (room.status === 'CLOSED') {
    throw new AppError('This room has been closed.', 410);
  }
  if (room.expiresAt && room.expiresAt.getTime() <= Date.now()) {
    throw new AppError('This room has expired.', 410);
  }

  const isOwner = room.ownerId === userId;
  const isMember = isOwner || room.members.length > 0;

  if (!isMember) {
    throw new AppError('You must be a member of this room to access playback.', 403);
  }
  if (requireOwner && !isOwner) {
    throw new AppError('Only the room owner can control playback.', 403);
  }

  return { room, isOwner };
}

async function ensurePlaybackRow(tx: Prisma.TransactionClient, roomId: string) {
  const existing = await tx.playbackState.findUnique({
    where: { roomId },
  });
  if (existing) {
    return existing;
  }
  try {
    return await tx.playbackState.create({
      data: {
        roomId,
        videoId: null,
        status: 'PAUSED',
        positionSeconds: 0,
        serverTimestamp: new Date(),
        version: 0,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const concurrent = await tx.playbackState.findUnique({
        where: { roomId },
      });
      if (concurrent) {
        return concurrent;
      }
    }
    throw error;
  }
}

export class StalePlaybackVersionError extends AppError {
  public readonly latestState: PlaybackStateDTO;

  constructor(latestState: PlaybackStateDTO) {
    super('Playback state is out of date. Please resynchronize.', 409);
    this.latestState = latestState;
  }
}

function assertVersion(
  expectedVersion: number | undefined,
  actualVersion: number,
  latestState: PlaybackStateDTO,
): void {
  if (expectedVersion !== undefined && expectedVersion !== actualVersion) {
    throw new StalePlaybackVersionError(latestState);
  }
}

export async function getRoomPlaybackState(
  rawRoomCode: string,
  userId: string,
): Promise<PlaybackStateDTO> {
  const { room } = await resolveAuthorizedRoom(prisma, rawRoomCode, userId, false);
  const row = await ensurePlaybackRow(prisma, room.id);
  const meta = getOrCreateMeta(room.code);
  return toPlaybackStateDTO(room.code, row, meta);
}

export async function playRoomPlayback(
  rawRoomCode: string,
  userId: string,
  input: {
    videoId?: string;
    queueItemId?: string | null;
    title?: string | null;
    channelTitle?: string | null;
    positionSeconds?: number;
    commandId?: string;
    expectedVersion?: number;
  },
): Promise<PlaybackCommandResult> {
  return prisma.$transaction(
    async (tx) => {
    const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, true);
    await lockRoomRow(tx, room.id);

    const meta = getOrCreateMeta(room.code);
    const current = await ensurePlaybackRow(tx, room.id);
    const now = new Date();

    if (
      isDuplicateCommand(meta, input.commandId) ||
      (input.commandId && current.lastCommandId === input.commandId)
    ) {
      return {
        state: toPlaybackStateDTO(room.code, current, meta, now.getTime()),
        duplicate: true,
      };
    }

    assertVersion(
      input.expectedVersion,
      current.version,
      toPlaybackStateDTO(room.code, current, meta, now.getTime()),
    );

    const isChangingVideo =
      input.videoId !== undefined && input.videoId !== current.videoId;
    const nextVideoId = input.videoId ?? current.videoId;

    if (!nextVideoId) {
      throw new AppError('No video is selected for playback.', 400);
    }

    const nextPosition =
      input.positionSeconds !== undefined
        ? Math.max(0, input.positionSeconds)
        : isChangingVideo
          ? 0
          : computeAuthoritativePosition(
              current.status,
              current.positionSeconds,
              current.serverTimestamp,
              now.getTime(),
            );

    const nextQueueItemId =
      input.queueItemId !== undefined
        ? input.queueItemId
        : isChangingVideo
          ? null
          : (current.queueItemId ?? meta.queueItemId);
    const nextTitle =
      input.title !== undefined
        ? input.title
        : isChangingVideo
          ? null
          : (current.trackTitle ?? meta.title);
    const nextChannelTitle =
      input.channelTitle !== undefined
        ? input.channelTitle
        : isChangingVideo
          ? null
          : (current.channelTitle ?? meta.channelTitle);

    const updated = await tx.playbackState.update({
      where: { roomId: room.id },
      data: {
        videoId: nextVideoId,
        queueItemId: nextQueueItemId,
        trackTitle: nextTitle,
        channelTitle: nextChannelTitle,
        lastCommandId: input.commandId ?? current.lastCommandId,
        status: 'PLAYING',
        positionSeconds: nextPosition,
        serverTimestamp: now,
        version: current.version + 1,
        updatedById: userId,
      },
    });

    meta.queueItemId = nextQueueItemId;
    meta.title = nextTitle;
    meta.channelTitle = nextChannelTitle;
    recordCommandId(meta, input.commandId);

    return {
      state: toPlaybackStateDTO(room.code, updated, meta, now.getTime()),
      duplicate: false,
    };
  }, PLAYBACK_TX_OPTIONS);
}

export async function pauseRoomPlayback(
  rawRoomCode: string,
  userId: string,
  input: {
    positionSeconds?: number;
    commandId?: string;
    expectedVersion?: number;
  },
): Promise<PlaybackCommandResult> {
  return prisma.$transaction(
    async (tx) => {
      const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, true);
      await lockRoomRow(tx, room.id);

      const meta = getOrCreateMeta(room.code);
      const current = await ensurePlaybackRow(tx, room.id);
      const now = new Date();

      if (isDuplicateCommand(meta, input.commandId)) {
        return {
          state: toPlaybackStateDTO(room.code, current, meta, now.getTime()),
          duplicate: true,
        };
      }

      assertVersion(
        input.expectedVersion,
        current.version,
        toPlaybackStateDTO(room.code, current, meta, now.getTime()),
      );

      const nextPosition =
        input.positionSeconds !== undefined
          ? Math.max(0, input.positionSeconds)
          : computeAuthoritativePosition(
              current.status,
              current.positionSeconds,
              current.serverTimestamp,
              now.getTime(),
            );

      const updated = await tx.playbackState.update({
        where: { roomId: room.id },
        data: {
          status: 'PAUSED',
          positionSeconds: nextPosition,
          serverTimestamp: now,
          version: current.version + 1,
          lastCommandId: input.commandId ?? current.lastCommandId,
          updatedById: userId,
        },
      });

      recordCommandId(meta, input.commandId);

      return {
        state: toPlaybackStateDTO(room.code, updated, meta, now.getTime()),
        duplicate: false,
      };
    },
    PLAYBACK_TX_OPTIONS,
  );
}

export async function seekRoomPlayback(
  rawRoomCode: string,
  userId: string,
  input: {
    positionSeconds: number;
    commandId?: string;
    expectedVersion?: number;
  },
): Promise<PlaybackCommandResult> {
  return prisma.$transaction(
    async (tx) => {
      const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, true);
      await lockRoomRow(tx, room.id);

      const meta = getOrCreateMeta(room.code);
      const current = await ensurePlaybackRow(tx, room.id);
      const now = new Date();

      if (isDuplicateCommand(meta, input.commandId)) {
        return {
          state: toPlaybackStateDTO(room.code, current, meta, now.getTime()),
          duplicate: true,
        };
      }

      assertVersion(
        input.expectedVersion,
        current.version,
        toPlaybackStateDTO(room.code, current, meta, now.getTime()),
      );

      if (!current.videoId) {
        throw new AppError('No video is currently loaded to seek.', 400);
      }

      const updated = await tx.playbackState.update({
        where: { roomId: room.id },
        data: {
          positionSeconds: Math.max(0, input.positionSeconds),
          serverTimestamp: now,
          version: current.version + 1,
          lastCommandId: input.commandId ?? current.lastCommandId,
          updatedById: userId,
        },
      });

      recordCommandId(meta, input.commandId);

      return {
        state: toPlaybackStateDTO(room.code, updated, meta, now.getTime()),
        duplicate: false,
      };
    },
    PLAYBACK_TX_OPTIONS,
  );
}

/**
 * Shared concurrency-safe handler for manual Next (owner only) and automatic
 * track-ended advancement (any member, protected by `expectedVersion` so
 * simultaneous end events cannot skip multiple tracks).
 */
export async function advanceToNextTrack(
  rawRoomCode: string,
  userId: string,
  input: {
    reason: 'manual' | 'ended';
    commandId?: string;
    expectedVersion?: number;
  },
): Promise<PlaybackCommandResult & { queueUpdated?: unknown }> {
  const isManual = input.reason === 'manual';
  return prisma.$transaction(
    async (tx) => {
      const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, isManual);
      await lockRoomRow(tx, room.id);

      const meta = getOrCreateMeta(room.code);
      const current = await ensurePlaybackRow(tx, room.id);
      const now = new Date();
      const currentState = toPlaybackStateDTO(room.code, current, meta, now.getTime());
      if (
        isDuplicateCommand(meta, input.commandId) ||
        (input.commandId && current.lastCommandId === input.commandId)
      ) {
        return { state: currentState, duplicate: true };
      }
      assertVersion(input.expectedVersion, current.version, currentState);

      const promoted = await promoteNextQueueItemInTransaction(tx, room, userId);
      const updated = await tx.playbackState.update({
        where: { roomId: room.id },
        data: {
          videoId: promoted.nextItem?.videoId ?? current.videoId,
          queueItemId: promoted.nextItem?.id ?? null,
          trackTitle: promoted.nextItem?.title ?? null,
          channelTitle: promoted.nextItem?.channelTitle ?? null,
          lastCommandId: input.commandId ?? current.lastCommandId,
          status: promoted.nextItem ? 'PLAYING' : 'ENDED',
          positionSeconds: 0,
          serverTimestamp: now,
          version: current.version + 1,
          updatedById: userId,
        },
      });

      if (promoted.nextItem) {
        meta.queueItemId = promoted.nextItem.id;
        meta.title = promoted.nextItem.title;
        meta.channelTitle = promoted.nextItem.channelTitle;
      } else {
        meta.queueItemId = null;
        meta.title = null;
        meta.channelTitle = null;
      }
      recordCommandId(meta, input.commandId);
      return {
        state: toPlaybackStateDTO(room.code, updated, meta, now.getTime()),
        duplicate: false,
        queueUpdated: promoted,
      };
    },
    PLAYBACK_TX_OPTIONS,
  );
}
