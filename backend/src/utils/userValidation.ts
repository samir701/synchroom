import { z } from 'zod';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN_LENGTH, `Username must be at least ${USERNAME_MIN_LENGTH} characters.`)
  .max(USERNAME_MAX_LENGTH, `Username must be at most ${USERNAME_MAX_LENGTH} characters.`)
  .regex(USERNAME_REGEX, 'Username may only contain letters, numbers, and underscores.');

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name cannot be empty.')
  .max(64, 'Display name must be at most 64 characters.');

export const bioSchema = z
  .string()
  .trim()
  .max(500, 'Bio must be at most 500 characters.')
  .nullable();

export const avatarUrlSchema = z
  .string()
  .trim()
  .url('Avatar URL must be a valid URL.')
  .refine(
    (url) => url.startsWith('https://') || url.startsWith('http://'),
    'Avatar URL must use http or https protocol.',
  )
  .nullable();

export const updateProfileSchema = z
  .object({
    username: usernameSchema.optional(),
    displayName: displayNameSchema.optional(),
    bio: bioSchema.optional(),
    avatarUrl: avatarUrlSchema.optional(),
  })
  .strict();

export const updatePreferencesSchema = z
  .object({
    theme: z.enum(['dark', 'system']).optional(),
    notificationsEnabled: z.boolean().optional(),
    profileVisibility: z.enum(['PUBLIC', 'MEMBERS_ONLY', 'PRIVATE']).optional(),
    compactMode: z.boolean().optional(),
  })
  .strict();

export const deleteAccountSchema = z
  .object({
    confirmation: z.literal('DELETE MY ACCOUNT', {
      errorMap: () => ({
        message: 'Type DELETE MY ACCOUNT to confirm account deletion.',
      }),
    }),
  })
  .strict();
