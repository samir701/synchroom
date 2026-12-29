import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { getSupabaseAdminClient } from '../config/supabase';
import { AppError } from '../utils/appError';
import type { VerifiedSupabaseIdentity } from '../types/auth.types';
import {
  DEFAULT_USER_PREFERENCES,
  type PresenceInfo,
  type PublicUserProfileDTO,
  type UserAccountDTO,
  type UserPreferences,
} from '../types/user.types';

const AVATAR_BUCKET = 'avatars';
const ONLINE_THRESHOLD_MS = 2 * 60 * 1000;

export function normalizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_USER_PREFERENCES };
  }

  const obj = raw as Record<string, unknown>;
  return {
    theme: obj.theme === 'system' ? 'system' : 'dark',
    notificationsEnabled:
      typeof obj.notificationsEnabled === 'boolean'
        ? obj.notificationsEnabled
        : DEFAULT_USER_PREFERENCES.notificationsEnabled,
    profileVisibility:
      obj.profileVisibility === 'MEMBERS_ONLY' || obj.profileVisibility === 'PRIVATE'
        ? obj.profileVisibility
        : 'PUBLIC',
    compactMode:
      typeof obj.compactMode === 'boolean'
        ? obj.compactMode
        : DEFAULT_USER_PREFERENCES.compactMode,
  };
}

/**
 * Presence foundation helper (Phase 04).
 * Real-time room presence is handled by Supabase Realtime Presence.
 */
export function buildPresenceInfo(lastSeenAt: Date | null): PresenceInfo {
  const isRecentlyActive =
    lastSeenAt !== null && Date.now() - lastSeenAt.getTime() <= ONLINE_THRESHOLD_MS;

  return {
    status: isRecentlyActive ? 'ONLINE' : 'OFFLINE',
    lastSeenAt,
  };
}

export async function touchUserLastSeen(userId: string): Promise<Date> {
  const now = new Date();
  await prisma.user.update({
    where: { id: userId },
    data: { lastSeenAt: now },
  });
  return now;
}

function toUserAccountDTO(
  user: {
    id: string;
    supabaseId: string;
    email: string;
    accountStatus: 'ACTIVE' | 'DISABLED' | 'DELETED';
    lastSeenAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    profile: {
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
      bio: string | null;
      preferences: unknown;
      createdAt: Date;
      updatedAt: Date;
    } | null;
  },
  emailVerified: boolean,
): UserAccountDTO {
  return {
    id: user.id,
    supabaseId: user.supabaseId,
    email: user.email,
    emailVerified,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    presence: buildPresenceInfo(user.lastSeenAt),
    profile: user.profile
      ? {
          id: user.profile.id,
          username: user.profile.username,
          displayName: user.profile.displayName,
          avatarUrl: user.profile.avatarUrl,
          bio: user.profile.bio,
          preferences: normalizePreferences(user.profile.preferences),
          createdAt: user.profile.createdAt,
          updatedAt: user.profile.updatedAt,
        }
      : null,
  };
}

export async function getOwnAccount(
  identity: VerifiedSupabaseIdentity,
): Promise<UserAccountDTO> {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: { profile: true },
  });

  if (!user) {
    throw new AppError('User account not found. Please synchronize your account first.', 404);
  }

  return toUserAccountDTO(user, identity.emailVerified);
}

export async function checkUsernameAvailability(
  rawUsername: string,
  excludeSupabaseId?: string,
): Promise<{ available: boolean; username: string }> {
  const normalized = rawUsername.trim().toLowerCase();

  const existing = await prisma.userProfile.findFirst({
    where: {
      username: {
        equals: normalized,
        mode: 'insensitive',
      },
    },
    include: {
      user: {
        select: { supabaseId: true },
      },
    },
  });

  const isOwnUsername =
    existing !== null &&
    excludeSupabaseId !== undefined &&
    existing.user.supabaseId === excludeSupabaseId;

  return {
    username: normalized,
    available: existing === null || isOwnUsername,
  };
}

export async function getPublicProfileByUsername(
  username: string,
): Promise<PublicUserProfileDTO> {
  const profile = await prisma.userProfile.findFirst({
    where: {
      username: {
        equals: username.trim().toLowerCase(),
        mode: 'insensitive',
      },
    },
    include: {
      user: {
        select: {
          accountStatus: true,
          lastSeenAt: true,
        },
      },
    },
  });

  if (!profile || profile.user.accountStatus !== 'ACTIVE') {
    throw new AppError('Profile not found.', 404);
  }

  const preferences = normalizePreferences(profile.preferences);
  if (preferences.profileVisibility === 'PRIVATE') {
    throw new AppError('This profile is private.', 403);
  }

  return {
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    bio: profile.bio,
    presence: buildPresenceInfo(profile.user.lastSeenAt),
    createdAt: profile.createdAt,
  };
}

export async function updateOwnProfile(
  identity: VerifiedSupabaseIdentity,
  updates: {
    username?: string;
    displayName?: string;
    bio?: string | null;
    avatarUrl?: string | null;
  },
): Promise<UserAccountDTO> {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: { profile: true },
  });

  if (!user || !user.profile) {
    throw new AppError('User profile not found.', 404);
  }

  let normalizedUsername: string | undefined;
  if (updates.username !== undefined) {
    normalizedUsername = updates.username.trim().toLowerCase();
    if (normalizedUsername !== user.profile.username.toLowerCase()) {
      const conflict = await prisma.userProfile.findFirst({
        where: {
          username: {
            equals: normalizedUsername,
            mode: 'insensitive',
          },
          NOT: { userId: user.id },
        },
        select: { id: true },
      });

      if (conflict) {
        throw new AppError('Username is already taken.', 409);
      }
    }
  }

  try {
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        profile: {
          update: {
            ...(normalizedUsername !== undefined ? { username: normalizedUsername } : {}),
            ...(updates.displayName !== undefined
              ? { displayName: updates.displayName.trim() }
              : {}),
            ...(updates.bio !== undefined ? { bio: updates.bio } : {}),
            ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl } : {}),
          },
        },
      },
      include: { profile: true },
    });

    return toUserAccountDTO(updatedUser, identity.emailVerified);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new AppError('Username is already taken.', 409);
    }
    throw error;
  }
}

export async function getOwnPreferences(
  identity: VerifiedSupabaseIdentity,
): Promise<UserPreferences> {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: { profile: { select: { preferences: true } } },
  });

  if (!user || !user.profile) {
    throw new AppError('User profile not found.', 404);
  }

  return normalizePreferences(user.profile.preferences);
}

export async function updateOwnPreferences(
  identity: VerifiedSupabaseIdentity,
  updates: Partial<UserPreferences>,
): Promise<UserPreferences> {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: { profile: { select: { id: true, preferences: true } } },
  });

  if (!user || !user.profile) {
    throw new AppError('User profile not found.', 404);
  }

  const current = normalizePreferences(user.profile.preferences);
  const next: UserPreferences = {
    theme: updates.theme ?? current.theme,
    notificationsEnabled: updates.notificationsEnabled ?? current.notificationsEnabled,
    profileVisibility: updates.profileVisibility ?? current.profileVisibility,
    compactMode: updates.compactMode ?? current.compactMode,
  };

  await prisma.userProfile.update({
    where: { id: user.profile.id },
    data: { preferences: next as unknown as Prisma.InputJsonValue },
  });

  return next;
}

/**
 * Deletes avatar objects inside the authenticated user's folder in Supabase Storage.
 * Non-fatal if storage cleanup fails so callers can handle partial failures explicitly.
 */
async function deleteUserAvatarsFromStorage(supabaseId: string): Promise<boolean> {
  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: files, error: listError } = await supabaseAdmin.storage
      .from(AVATAR_BUCKET)
      .list(supabaseId);

    if (listError || !files || files.length === 0) {
      return !listError;
    }

    const paths = files.map((file) => `${supabaseId}/${file.name}`);
    const { error: removeError } = await supabaseAdmin.storage
      .from(AVATAR_BUCKET)
      .remove(paths);

    return !removeError;
  } catch {
    return false;
  }
}

/**
 * Secure account deletion workflow:
 * 1. Verifies the user owns no active rooms (respects Phase 02 `Room.owner` `Restrict` policy).
 * 2. Deletes avatar files under `<supabaseId>/` in Supabase Storage (best-effort).
 * 3. Deletes the application `User` record inside a transaction (cascades profile, memberships,
 *    queue items added, chat messages, friendships; sets `PlaybackState.updatedById` to null).
 * 4. Deletes the Supabase Auth account using the backend-only service role key.
 */
export async function deleteOwnAccount(
  identity: VerifiedSupabaseIdentity,
): Promise<{ avatarCleanupSucceeded: boolean; authAccountDeleted: boolean }> {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: {
      ownedRooms: { select: { id: true } },
    },
  });

  if (!user) {
    throw new AppError('User account not found.', 404);
  }

  if (user.ownedRooms.length > 0) {
    throw new AppError(
      'You still own active listening rooms. Transfer ownership or delete them before deleting your account.',
      409,
    );
  }

  const avatarCleanupSucceeded = await deleteUserAvatarsFromStorage(identity.supabaseId);

  await prisma.$transaction(async (tx) => {
    await tx.user.delete({
      where: { id: user.id },
    });
  });

  let authAccountDeleted = false;
  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const { error } = await supabaseAdmin.auth.admin.deleteUser(identity.supabaseId);
    if (!error) {
      authAccountDeleted = true;
    }
  } catch {
    authAccountDeleted = false;
  }

  return {
    avatarCleanupSucceeded,
    authAccountDeleted,
  };
}
