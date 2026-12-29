import crypto from 'crypto';
import { prisma } from '../config/database';
import { AppError } from '../utils/appError';
import type { SyncedUserDTO, VerifiedSupabaseIdentity } from '../types/auth.types';

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  return (cleaned || 'listener').slice(0, 22);
}

function deriveDefaultUsername(email: string, metadata: Record<string, unknown>): string {
  const candidate =
    typeof metadata.username === 'string' && metadata.username.trim().length > 0
      ? metadata.username
      : (email.split('@')[0] ?? 'listener');

  const base = sanitizeUsernameBase(candidate);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}_${suffix}`.slice(0, 32);
}

function deriveDefaultDisplayName(
  email: string,
  metadata: Record<string, unknown>,
  override?: string,
): string {
  if (override && override.trim().length > 0) {
    return override.trim().slice(0, 64);
  }

  if (typeof metadata.displayName === 'string' && metadata.displayName.trim().length > 0) {
    return metadata.displayName.trim().slice(0, 64);
  }

  if (typeof metadata.full_name === 'string' && metadata.full_name.trim().length > 0) {
    return metadata.full_name.trim().slice(0, 64);
  }

  return (email.split('@')[0] ?? 'SyncRoom User').slice(0, 64);
}

/**
 * Synchronizes a verified Supabase Auth identity with the internal Prisma User
 * and UserProfile tables without creating duplicates.
 */
export async function syncUserWithDatabase(
  identity: VerifiedSupabaseIdentity,
  options?: { displayName?: string; username?: string },
): Promise<SyncedUserDTO> {
  return prisma.$transaction(async (tx) => {
    const existingBySupabase = await tx.user.findUnique({
      where: { supabaseId: identity.supabaseId },
      include: { profile: true },
    });

    if (existingBySupabase) {
      const updatedUser =
        existingBySupabase.email !== identity.email
          ? await tx.user.update({
              where: { id: existingBySupabase.id },
              data: { email: identity.email },
              include: { profile: true },
            })
          : existingBySupabase;

      return {
        id: updatedUser.id,
        supabaseId: updatedUser.supabaseId,
        email: updatedUser.email,
        emailVerified: identity.emailVerified,
        createdAt: updatedUser.createdAt,
        updatedAt: updatedUser.updatedAt,
        profile: updatedUser.profile
          ? {
              id: updatedUser.profile.id,
              username: updatedUser.profile.username,
              displayName: updatedUser.profile.displayName,
              avatarUrl: updatedUser.profile.avatarUrl,
              bio: updatedUser.profile.bio,
            }
          : null,
      };
    }

    const existingByEmail = await tx.user.findUnique({
      where: { email: identity.email },
    });

    if (existingByEmail) {
      throw new AppError(
        'An account with this email is already linked to a different identity.',
        409,
      );
    }

    const requestedUsername = options?.username
      ? sanitizeUsernameBase(options.username)
      : deriveDefaultUsername(identity.email, identity.userMetadata);

    const usernameConflict = await tx.userProfile.findUnique({
      where: { username: requestedUsername },
      select: { id: true },
    });

    const finalUsername = usernameConflict
      ? deriveDefaultUsername(identity.email, identity.userMetadata)
      : requestedUsername;

    const displayName = deriveDefaultDisplayName(
      identity.email,
      identity.userMetadata,
      options?.displayName,
    );

    const createdUser = await tx.user.create({
      data: {
        supabaseId: identity.supabaseId,
        email: identity.email,
        profile: {
          create: {
            username: finalUsername,
            displayName,
          },
        },
      },
      include: { profile: true },
    });

    return {
      id: createdUser.id,
      supabaseId: createdUser.supabaseId,
      email: createdUser.email,
      emailVerified: identity.emailVerified,
      createdAt: createdUser.createdAt,
      updatedAt: createdUser.updatedAt,
      profile: createdUser.profile
        ? {
            id: createdUser.profile.id,
            username: createdUser.profile.username,
            displayName: createdUser.profile.displayName,
            avatarUrl: createdUser.profile.avatarUrl,
            bio: createdUser.profile.bio,
          }
        : null,
    };
  });
}

/**
 * Looks up the internal Prisma User linked to a verified Supabase Auth identity.
 */
export async function getUserBySupabaseIdentity(
  identity: VerifiedSupabaseIdentity,
): Promise<SyncedUserDTO | null> {
  const user = await prisma.user.findUnique({
    where: { supabaseId: identity.supabaseId },
    include: { profile: true },
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    supabaseId: user.supabaseId,
    email: user.email,
    emailVerified: identity.emailVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    profile: user.profile
      ? {
          id: user.profile.id,
          username: user.profile.username,
          displayName: user.profile.displayName,
          avatarUrl: user.profile.avatarUrl,
          bio: user.profile.bio,
        }
      : null,
  };
}
