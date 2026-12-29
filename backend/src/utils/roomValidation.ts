import { z } from 'zod';

export const ROOM_NAME_MIN = 2;
export const ROOM_NAME_MAX = 100;
export const ROOM_DESC_MAX = 500;
export const ROOM_MIN_MEMBERS = 2;
export const ROOM_MAX_MEMBERS = 100;

export const roomCodeSchema = z
  .string()
  .trim()
  .min(4, 'Room code is too short.')
  .max(16, 'Room code is too long.')
  .regex(/^[a-zA-Z0-9-]+$/, 'Room code may only contain letters and numbers.');

export const createRoomSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(ROOM_NAME_MIN, `Room name must be at least ${ROOM_NAME_MIN} characters.`)
      .max(ROOM_NAME_MAX, `Room name must be at most ${ROOM_NAME_MAX} characters.`),
    description: z
      .string()
      .trim()
      .max(ROOM_DESC_MAX, `Description must be at most ${ROOM_DESC_MAX} characters.`)
      .nullable()
      .optional(),
    privacy: z.enum(['PUBLIC', 'PRIVATE']).default('PRIVATE'),
    maxMembers: z.coerce
      .number()
      .int()
      .min(ROOM_MIN_MEMBERS, `Minimum capacity is ${ROOM_MIN_MEMBERS} members.`)
      .max(ROOM_MAX_MEMBERS, `Maximum capacity is ${ROOM_MAX_MEMBERS} members.`)
      .default(50),
    expiresInHours: z.coerce
      .number()
      .int()
      .min(1, 'Expiration must be at least 1 hour.')
      .max(24 * 30, 'Expiration cannot exceed 30 days.')
      .nullable()
      .optional(),
  })
  .strict();

export const joinRoomSchema = z
  .object({
    code: roomCodeSchema,
  })
  .strict();

export const updateRoomSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(ROOM_NAME_MIN)
      .max(ROOM_NAME_MAX)
      .optional(),
    description: z.string().trim().max(ROOM_DESC_MAX).nullable().optional(),
    privacy: z.enum(['PUBLIC', 'PRIVATE']).optional(),
    maxMembers: z.coerce
      .number()
      .int()
      .min(ROOM_MIN_MEMBERS)
      .max(ROOM_MAX_MEMBERS)
      .optional(),
    expiresInHours: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .nullable()
      .optional(),
  })
  .strict();

export const transferOwnershipSchema = z
  .object({
    newOwnerUsername: z.string().trim().min(3).max(32),
  })
  .strict();
