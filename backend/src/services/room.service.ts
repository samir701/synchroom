import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { AppError } from '../utils/appError';
import { generateRoomCode, normalizeRoomCode } from '../utils/roomCode';
import type { VerifiedSupabaseIdentity } from '../types/auth.types';
import type {
  RoomLifecycleStatus,
  RoomMemberDTO,
  RoomSummaryDTO,
} from '../types/room.types';

const MAX_CODE_RETRIES = 5;

function buildInviteUrl(code: string): string {
  const base = env.CLIENT_URL.replace(/\/$/, '');
  return `${base}/join/${encodeURIComponent(code)}`;
}

function resolveRoomLifecycleStatus(
  status: 'ACTIVE' | 'CLOSED',
  expiresAt: Date | null,
): RoomLifecycleStatus {
  if (status === 'CLOSED') {
    return 'CLOSED';
  }
  if (expiresAt && expiresAt.getTime() <= Date.now()) {
    return 'EXPIRED';
  }
  return 'ACTIVE';
}

async function resolveAuthenticatedAppUser(identity: VerifiedSupabaseIdentity) {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: { profile: true },
  });

  if (!user) {
    throw new AppError('User account not found. Please synchronize your account first.', 404);
  }

  return user;
}

const roomInclude = {
  owner: {
    include: {
      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },
  _count: {
    select: {
      members: true,
    },
  },
} satisfies Prisma.RoomInclude;

type RoomWithDetails = Prisma.RoomGetPayload<{ include: typeof roomInclude }>;

function toRoomSummaryDTO(
  room: RoomWithDetails,
  currentUserId: string,
  isMember: boolean,
): RoomSummaryDTO {
  return {
    code: room.code,
    name: room.name,
    description: room.description,
    privacy: room.isPrivate ? 'PRIVATE' : 'PUBLIC',
    status: resolveRoomLifecycleStatus(room.status, room.expiresAt),
    maxMembers: room.maxMembers,
    memberCount: room._count.members,
    isOwner: room.ownerId === currentUserId,
    isMember,
    inviteUrl: buildInviteUrl(room.code),
    owner: {
      username: room.owner.profile?.username ?? 'owner',
      displayName: room.owner.profile?.displayName ?? 'Room Owner',
      avatarUrl: room.owner.profile?.avatarUrl ?? null,
    },
    expiresAt: room.expiresAt,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

/**
 * Atomically creates a listening room and inserts the creator as OWNER member.
 * Retries safely on unique room-code collision.
 */
export async function createRoom(
  identity: VerifiedSupabaseIdentity,
  input: {
    name: string;
    description?: string | null;
    privacy: 'PUBLIC' | 'PRIVATE';
    maxMembers: number;
    expiresInHours?: number | null;
  },
): Promise<RoomSummaryDTO> {
  const user = await resolveAuthenticatedAppUser(identity);
  const expiresAt =
    input.expiresInHours != null
      ? new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000)
      : null;

  for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt += 1) {
    const code = generateRoomCode();
    try {
      const createdRoom = await prisma.$transaction(async (tx) => {
        const room = await tx.room.create({
          data: {
            name: input.name,
            code,
            description: input.description ?? null,
            ownerId: user.id,
            isPrivate: input.privacy === 'PRIVATE',
            status: 'ACTIVE',
            maxMembers: input.maxMembers,
            expiresAt,
            members: {
              create: {
                userId: user.id,
                role: 'OWNER',
              },
            },
          },
          include: roomInclude,
        });
        return room;
      });

      return toRoomSummaryDTO(createdRoom, user.id, true);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        attempt < MAX_CODE_RETRIES - 1
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new AppError('Could not generate a unique room code. Please try again.', 503);
}

/**
 * Returns rooms owned by and joined by the authenticated user.
 */
export async function listUserRooms(identity: VerifiedSupabaseIdentity): Promise<{
  ownedRooms: RoomSummaryDTO[];
  joinedRooms: RoomSummaryDTO[];
}> {
  const user = await resolveAuthenticatedAppUser(identity);

  const [owned, memberships] = await Promise.all([
    prisma.room.findMany({
      where: {
        ownerId: user.id,
        status: 'ACTIVE',
      },
      include: roomInclude,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.roomMember.findMany({
      where: {
        userId: user.id,
        room: {
          status: 'ACTIVE',
          ownerId: { not: user.id },
        },
      },
      include: {
        room: {
          include: roomInclude,
        },
      },
      orderBy: { joinedAt: 'desc' },
    }),
  ]);

  return {
    ownedRooms: owned.map((room) => toRoomSummaryDTO(room, user.id, true)),
    joinedRooms: memberships.map((membership) =>
      toRoomSummaryDTO(membership.room, user.id, true),
    ),
  };
}

/**
 * Retrieves room details by code. Private rooms require active membership or ownership.
 */
export async function getRoomByCode(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
): Promise<RoomSummaryDTO> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  const room = await prisma.room.findUnique({
    where: { code },
    include: {
      ...roomInclude,
      members: {
        where: { userId: user.id },
        select: { id: true },
      },
    },
  });

  if (!room) {
    throw new AppError('Room not found.', 404);
  }

  const lifecycle = resolveRoomLifecycleStatus(room.status, room.expiresAt);
  if (lifecycle === 'CLOSED') {
    throw new AppError('This room has been closed.', 410);
  }

  const isMember = room.members.length > 0 || room.ownerId === user.id;
  if (room.isPrivate && !isMember) {
    throw new AppError('You do not have access to this private room.', 403);
  }

  return toRoomSummaryDTO(room, user.id, isMember);
}

/**
 * Joins an active, non-expired room by invitation code inside a transaction
 * to enforce capacity limits safely under concurrent requests.
 */
export async function joinRoomByCode(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
): Promise<{ room: RoomSummaryDTO; alreadyMember: boolean }> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  return prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { code },
      include: roomInclude,
    });

    if (!room) {
      throw new AppError('Room not found. Please check the invitation code.', 404);
    }

    const lifecycle = resolveRoomLifecycleStatus(room.status, room.expiresAt);
    if (lifecycle === 'CLOSED') {
      throw new AppError('This room has been closed and cannot be joined.', 410);
    }
    if (lifecycle === 'EXPIRED') {
      throw new AppError('This room has expired and cannot be joined.', 410);
    }

    const existingMembership = await tx.roomMember.findUnique({
      where: {
        roomId_userId: {
          roomId: room.id,
          userId: user.id,
        },
      },
      select: { id: true },
    });

    if (existingMembership) {
      return {
        room: toRoomSummaryDTO(room, user.id, true),
        alreadyMember: true,
      };
    }

    const currentMemberCount = await tx.roomMember.count({
      where: { roomId: room.id },
    });

    if (currentMemberCount >= room.maxMembers) {
      throw new AppError('This room has reached its maximum member capacity.', 409);
    }

    await tx.roomMember.create({
      data: {
        roomId: room.id,
        userId: user.id,
        role: room.ownerId === user.id ? 'OWNER' : 'MEMBER',
      },
    });

    const refreshed = await tx.room.findUnique({
      where: { id: room.id },
      include: roomInclude,
    });

    if (!refreshed) {
      throw new AppError('Room not found.', 404);
    }

    return {
      room: toRoomSummaryDTO(refreshed, user.id, true),
      alreadyMember: false,
    };
  });
}

/**
 * Leaves a room. Room owners cannot silently leave; they must transfer ownership
 * or close the room explicitly.
 */
export async function leaveRoomByCode(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
): Promise<void> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  const room = await prisma.room.findUnique({
    where: { code },
    select: { id: true, ownerId: true, status: true },
  });

  if (!room || room.status === 'CLOSED') {
    throw new AppError('Room not found.', 404);
  }

  if (room.ownerId === user.id) {
    throw new AppError(
      'Room owners cannot leave without transferring ownership or closing the room.',
      409,
    );
  }

  const membership = await prisma.roomMember.findUnique({
    where: {
      roomId_userId: {
        roomId: room.id,
        userId: user.id,
      },
    },
    select: { id: true },
  });

  if (!membership) {
    throw new AppError('You are not a member of this room.', 404);
  }

  await prisma.roomMember.delete({
    where: { id: membership.id },
  });
}

/**
 * Lists members of a room. Private rooms require membership or ownership.
 */
export async function listRoomMembers(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
): Promise<RoomMemberDTO[]> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  const room = await prisma.room.findUnique({
    where: { code },
    select: {
      id: true,
      ownerId: true,
      isPrivate: true,
      status: true,
      members: {
        include: {
          user: {
            include: {
              profile: {
                select: {
                  username: true,
                  displayName: true,
                  avatarUrl: true,
                },
              },
            },
          },
        },
        orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
      },
    },
  });

  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (room.status === 'CLOSED') {
    throw new AppError('This room has been closed.', 410);
  }

  const isMember =
    room.ownerId === user.id || room.members.some((m) => m.userId === user.id);
  if (room.isPrivate && !isMember) {
    throw new AppError('You do not have access to this private room.', 403);
  }

  return room.members.map((member) => ({
    username: member.user.profile?.username ?? 'listener',
    displayName: member.user.profile?.displayName ?? 'SyncRoom User',
    avatarUrl: member.user.profile?.avatarUrl ?? null,
    role: member.role,
    joinedAt: member.joinedAt,
    lastActiveAt: member.lastActiveAt,
  }));
}

/**
 * Updates room settings. Only the room owner is authorized.
 */
export async function updateRoomByCode(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
  updates: {
    name?: string;
    description?: string | null;
    privacy?: 'PUBLIC' | 'PRIVATE';
    maxMembers?: number;
    expiresInHours?: number | null;
  },
): Promise<RoomSummaryDTO> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  const room = await prisma.room.findUnique({
    where: { code },
    include: {
      _count: { select: { members: true } },
    },
  });

  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (room.status === 'CLOSED') {
    throw new AppError('Cannot update a closed room.', 410);
  }
  if (room.ownerId !== user.id) {
    throw new AppError('Only the room owner can update room settings.', 403);
  }
  if (updates.maxMembers !== undefined && updates.maxMembers < room._count.members) {
    throw new AppError(
      `Capacity cannot be lower than the current member count (${room._count.members}).`,
      409,
    );
  }

  const expiresAt =
    updates.expiresInHours === undefined
      ? undefined
      : updates.expiresInHours === null
        ? null
        : new Date(Date.now() + updates.expiresInHours * 60 * 60 * 1000);

  const updated = await prisma.room.update({
    where: { id: room.id },
    data: {
      ...(updates.name !== undefined ? { name: updates.name } : {}),
      ...(updates.description !== undefined ? { description: updates.description } : {}),
      ...(updates.privacy !== undefined ? { isPrivate: updates.privacy === 'PRIVATE' } : {}),
      ...(updates.maxMembers !== undefined ? { maxMembers: updates.maxMembers } : {}),
      ...(expiresAt !== undefined ? { expiresAt } : {}),
    },
    include: roomInclude,
  });

  return toRoomSummaryDTO(updated, user.id, true);
}

/**
 * Removes a member from a room. Only the room owner can remove other members.
 */
export async function removeRoomMember(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
  targetUsername: string,
): Promise<void> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  const room = await prisma.room.findUnique({
    where: { code },
    select: { id: true, ownerId: true, status: true },
  });

  if (!room || room.status === 'CLOSED') {
    throw new AppError('Room not found.', 404);
  }
  if (room.ownerId !== user.id) {
    throw new AppError('Only the room owner can remove members.', 403);
  }

  const targetProfile = await prisma.userProfile.findFirst({
    where: {
      username: { equals: targetUsername.trim(), mode: 'insensitive' },
    },
    select: { userId: true },
  });

  if (!targetProfile) {
    throw new AppError('Member not found.', 404);
  }
  if (targetProfile.userId === room.ownerId) {
    throw new AppError('The room owner cannot be removed from their own room.', 409);
  }

  const deleted = await prisma.roomMember.deleteMany({
    where: {
      roomId: room.id,
      userId: targetProfile.userId,
    },
  });

  if (deleted.count === 0) {
    throw new AppError('User is not a member of this room.', 404);
  }
}

/**
 * Explicitly transfers room ownership to an existing member inside a transaction.
 */
export async function transferRoomOwnership(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
  newOwnerUsername: string,
): Promise<RoomSummaryDTO> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  return prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { code },
      select: { id: true, ownerId: true, status: true },
    });

    if (!room || room.status === 'CLOSED') {
      throw new AppError('Room not found.', 404);
    }
    if (room.ownerId !== user.id) {
      throw new AppError('Only the current room owner can transfer ownership.', 403);
    }

    const targetProfile = await tx.userProfile.findFirst({
      where: { username: { equals: newOwnerUsername.trim(), mode: 'insensitive' } },
      select: { userId: true },
    });

    if (!targetProfile) {
      throw new AppError('Target user not found.', 404);
    }
    if (targetProfile.userId === user.id) {
      throw new AppError('You are already the owner of this room.', 400);
    }

    const targetMembership = await tx.roomMember.findUnique({
      where: {
        roomId_userId: {
          roomId: room.id,
          userId: targetProfile.userId,
        },
      },
      select: { id: true },
    });

    if (!targetMembership) {
      throw new AppError('Target user must be a member of the room first.', 400);
    }

    await tx.roomMember.update({
      where: { id: targetMembership.id },
      data: { role: 'OWNER' },
    });

    await tx.roomMember.updateMany({
      where: { roomId: room.id, userId: user.id },
      data: { role: 'MEMBER' },
    });

    const updated = await tx.room.update({
      where: { id: room.id },
      data: { ownerId: targetProfile.userId },
      include: roomInclude,
    });

    return toRoomSummaryDTO(updated, user.id, true);
  });
}

/**
 * Closes a room. Only the room owner is authorized.
 * Marks status CLOSED to preserve audit/lifecycle clarity and prevent rejoining.
 */
export async function closeRoomByCode(
  identity: VerifiedSupabaseIdentity,
  rawCode: string,
): Promise<void> {
  const user = await resolveAuthenticatedAppUser(identity);
  const code = normalizeRoomCode(rawCode);

  const room = await prisma.room.findUnique({
    where: { code },
    select: { id: true, ownerId: true, status: true },
  });

  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (room.ownerId !== user.id) {
    throw new AppError('Only the room owner can close this room.', 403);
  }
  if (room.status === 'CLOSED') {
    return;
  }

  await prisma.room.update({
    where: { id: room.id },
    data: { status: 'CLOSED' },
  });
}

/**
 * Reusable room cleanup service (can be scheduled in production).
 * Closes active rooms whose `expiresAt` timestamp has passed.
 */
export async function cleanupExpiredRooms(now = new Date()): Promise<{ closedCount: number }> {
  const result = await prisma.room.updateMany({
    where: {
      status: 'ACTIVE',
      expiresAt: {
        lte: now,
      },
    },
    data: {
      status: 'CLOSED',
    },
  });

  return { closedCount: result.count };
}
