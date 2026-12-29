import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/appError';
import { normalizeRoomCode } from '../utils/roomCode';
import { formatDurationSeconds } from '../utils/youtube';
import type {
  QueueItemAddedResult,
  QueueItemDTO,
  QueueItemRemovedResult,
  QueueNextResult,
  QueueSnapshotDTO,
} from '../types/queue.types';

const queueItemInclude = {
  addedBy: {
    select: {
      id: true,
      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },
} satisfies Prisma.QueueItemInclude;

type QueueItemWithUser = Prisma.QueueItemGetPayload<{ include: typeof queueItemInclude }>;

function toQueueItemDTO(
  item: QueueItemWithUser,
  viewerUserId: string | null,
  roomOwnerId: string,
): QueueItemDTO {
  const canRemove =
    viewerUserId !== null &&
    (viewerUserId === roomOwnerId || item.addedById === viewerUserId);

  return {
    id: item.id,
    videoId: item.videoId,
    title: item.title,
    channelTitle: item.channelTitle,
    thumbnailUrl: item.thumbnailUrl,
    durationSeconds: item.durationSeconds,
    durationFormatted: formatDurationSeconds(item.durationSeconds),
    position: item.position,
    addedBy: {
      username: item.addedBy.profile?.username ?? 'listener',
      displayName: item.addedBy.profile?.displayName ?? 'SyncRoom User',
      avatarUrl: item.addedBy.profile?.avatarUrl ?? null,
    },
    addedAt: item.addedAt,
    canRemove,
  };
}

function toQueueSnapshot(
  roomCode: string,
  items: QueueItemWithUser[],
  viewerUserId: string | null,
  roomOwnerId: string,
): QueueSnapshotDTO {
  return {
    roomCode,
    items: items.map((item) => toQueueItemDTO(item, viewerUserId, roomOwnerId)),
    totalCount: items.length,
  };
}

export async function resolveUserIdFromSupabase(supabaseId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { supabaseId },
    select: { id: true },
  });
  if (!user) {
    throw new AppError('User account not found. Please synchronize your account first.', 404);
  }
  return user.id;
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
  options?: { requireOwner?: boolean },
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
    throw new AppError('You must be a member of this room to access its queue.', 403);
  }
  if (options?.requireOwner && !isOwner) {
    throw new AppError('Only the room owner can perform this queue action.', 403);
  }

  return { room, isOwner };
}

/**
 * Rewrites queue positions cleanly to contiguous 0..N-1 inside a transaction
 * using a negative temporary phase so `UNIQUE(room_id, position)` is never violated.
 */
async function compactPositions(
  tx: Prisma.TransactionClient,
  orderedIds: string[],
): Promise<void> {
  for (let i = 0; i < orderedIds.length; i += 1) {
    const id = orderedIds[i];
    if (!id) continue;
    await tx.queueItem.update({
      where: { id },
      data: { position: -(i + 1) },
    });
  }

  for (let i = 0; i < orderedIds.length; i += 1) {
    const id = orderedIds[i];
    if (!id) continue;
    await tx.queueItem.update({
      where: { id },
      data: { position: i },
    });
  }
}

export async function getRoomQueue(
  rawRoomCode: string,
  userId: string,
): Promise<QueueSnapshotDTO> {
  const { room } = await resolveAuthorizedRoom(prisma, rawRoomCode, userId);

  const items = await prisma.queueItem.findMany({
    where: { roomId: room.id },
    include: queueItemInclude,
    orderBy: { position: 'asc' },
  });

  return toQueueSnapshot(room.code, items, userId, room.ownerId);
}

export async function addQueueItem(
  rawRoomCode: string,
  userId: string,
  input: {
    videoId: string;
    title: string;
    channelTitle: string;
    thumbnailUrl?: string | null;
    durationSeconds?: number | null;
  },
): Promise<QueueItemAddedResult> {
  return prisma.$transaction(async (tx) => {
    const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId);
    await lockRoomRow(tx, room.id);

    const lastItem = await tx.queueItem.findFirst({
      where: { roomId: room.id },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const nextPosition = lastItem ? lastItem.position + 1 : 0;

    const created = await tx.queueItem.create({
      data: {
        roomId: room.id,
        videoId: input.videoId,
        title: input.title,
        channelTitle: input.channelTitle,
        thumbnailUrl: input.thumbnailUrl ?? null,
        durationSeconds: input.durationSeconds ?? null,
        position: nextPosition,
        addedById: userId,
      },
      include: queueItemInclude,
    });

    const items = await tx.queueItem.findMany({
      where: { roomId: room.id },
      include: queueItemInclude,
      orderBy: { position: 'asc' },
    });

    return {
      item: toQueueItemDTO(created, userId, room.ownerId),
      queue: toQueueSnapshot(room.code, items, userId, room.ownerId),
    };
  });
}

export async function removeQueueItem(
  rawRoomCode: string,
  userId: string,
  itemId: string,
): Promise<QueueItemRemovedResult> {
  return prisma.$transaction(async (tx) => {
    const { room, isOwner } = await resolveAuthorizedRoom(tx, rawRoomCode, userId);
    await lockRoomRow(tx, room.id);

    const target = await tx.queueItem.findFirst({
      where: { id: itemId, roomId: room.id },
      select: { id: true, addedById: true },
    });

    if (!target) {
      throw new AppError('Queue item not found in this room.', 404);
    }

    if (!isOwner && target.addedById !== userId) {
      throw new AppError('You can only remove songs that you added to the queue.', 403);
    }

    await tx.queueItem.delete({ where: { id: target.id } });

    const remaining = await tx.queueItem.findMany({
      where: { roomId: room.id },
      orderBy: { position: 'asc' },
      select: { id: true },
    });

    await compactPositions(
      tx,
      remaining.map((r) => r.id),
    );

    const items = await tx.queueItem.findMany({
      where: { roomId: room.id },
      include: queueItemInclude,
      orderBy: { position: 'asc' },
    });

    return {
      removedItemId: target.id,
      queue: toQueueSnapshot(room.code, items, userId, room.ownerId),
    };
  });
}

export async function reorderRoomQueue(
  rawRoomCode: string,
  userId: string,
  orderedItemIds: string[],
): Promise<QueueSnapshotDTO> {
  return prisma.$transaction(async (tx) => {
    const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, {
      requireOwner: true,
    });
    await lockRoomRow(tx, room.id);

    const currentItems = await tx.queueItem.findMany({
      where: { roomId: room.id },
      select: { id: true },
      orderBy: { position: 'asc' },
    });

    const uniqueRequested = new Set(orderedItemIds);
    if (uniqueRequested.size !== orderedItemIds.length) {
      throw new AppError('Duplicate queue item IDs are not allowed.', 400);
    }

    if (orderedItemIds.length !== currentItems.length) {
      throw new AppError(
        'Reorder list must include every item currently in the room queue.',
        400,
      );
    }

    const currentIdSet = new Set(currentItems.map((i) => i.id));
    for (const id of orderedItemIds) {
      if (!currentIdSet.has(id)) {
        throw new AppError('Reorder list contains an item not belonging to this room.', 400);
      }
    }

    await compactPositions(tx, orderedItemIds);

    const items = await tx.queueItem.findMany({
      where: { roomId: room.id },
      include: queueItemInclude,
      orderBy: { position: 'asc' },
    });

    return toQueueSnapshot(room.code, items, userId, room.ownerId);
  });
}

export async function clearRoomQueue(
  rawRoomCode: string,
  userId: string,
): Promise<QueueSnapshotDTO> {
  return prisma.$transaction(async (tx) => {
    const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, {
      requireOwner: true,
    });
    await lockRoomRow(tx, room.id);

    await tx.queueItem.deleteMany({
      where: { roomId: room.id },
    });

    return {
      roomCode: room.code,
      items: [],
      totalCount: 0,
    };
  });
}

const QUEUE_TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 };

/**
 * Identifies and promotes (pops) the next queue item for the room owner.
 * Uses a single remaining-items query to minimize cross-region round-trips.
 */
export async function promoteNextQueueItemInTransaction(
  tx: Prisma.TransactionClient,
  room: { id: string; code: string; ownerId: string },
  viewerUserId: string,
): Promise<QueueNextResult> {
  const first = await tx.queueItem.findFirst({
    where: { roomId: room.id },
    include: queueItemInclude,
    orderBy: { position: 'asc' },
  });

  if (!first) {
    return { nextItem: null, queue: { roomCode: room.code, items: [], totalCount: 0 } };
  }

  await tx.queueItem.delete({ where: { id: first.id } });
  const remaining = await tx.queueItem.findMany({
    where: { roomId: room.id },
    include: queueItemInclude,
    orderBy: { position: 'asc' },
  });

  if (remaining.length > 0) {
    await compactPositions(tx, remaining.map((item) => item.id));
  }

  const normalizedRemaining = remaining.map((item, idx) => ({
    ...item,
    position: idx,
  }));

  return {
    nextItem: toQueueItemDTO(first, viewerUserId, room.ownerId),
    queue: toQueueSnapshot(room.code, normalizedRemaining, viewerUserId, room.ownerId),
  };
}

export async function promoteNextQueueItem(
  rawRoomCode: string,
  userId: string,
): Promise<QueueNextResult> {
  return prisma.$transaction(
    async (tx) => {
      const { room } = await resolveAuthorizedRoom(tx, rawRoomCode, userId, {
        requireOwner: true,
      });
      await lockRoomRow(tx, room.id);
      return promoteNextQueueItemInTransaction(tx, room, userId);
    },
    QUEUE_TX_OPTIONS,
  );
}
