import { z } from 'zod';
import { roomCodeSchema } from './roomValidation';

const commandIdSchema = z
  .string()
  .trim()
  .min(1, 'commandId is required.')
  .max(80, 'commandId is too long.')
  .optional();

const expectedVersionSchema = z.coerce.number().int().min(0).optional();

export const playbackRoomOnlySchema = z
  .object({
    roomCode: roomCodeSchema,
    commandId: commandIdSchema,
    expectedVersion: expectedVersionSchema,
  })
  .strict();

export const playbackPlaySchema = z
  .object({
    roomCode: roomCodeSchema,
    videoId: z
      .string()
      .trim()
      .min(6)
      .max(32)
      .regex(/^[a-zA-Z0-9_-]+$/)
      .optional(),
    queueItemId: z.string().uuid().nullable().optional(),
    title: z.string().trim().max(255).nullable().optional(),
    channelTitle: z.string().trim().max(255).nullable().optional(),
    positionSeconds: z.coerce.number().finite().min(0).max(86400).optional(),
    commandId: commandIdSchema,
    expectedVersion: expectedVersionSchema,
  })
  .strict();

export const playbackPauseSchema = z
  .object({
    roomCode: roomCodeSchema,
    positionSeconds: z.coerce.number().finite().min(0).max(86400).optional(),
    commandId: commandIdSchema,
    expectedVersion: expectedVersionSchema,
  })
  .strict();

export const playbackSeekSchema = z
  .object({
    roomCode: roomCodeSchema,
    positionSeconds: z.coerce.number().finite().min(0).max(86400),
    commandId: commandIdSchema,
    expectedVersion: expectedVersionSchema,
  })
  .strict();

export const playbackNextSchema = z
  .object({
    roomCode: roomCodeSchema,
    reason: z.enum(['manual', 'ended']).default('manual'),
    commandId: commandIdSchema,
    expectedVersion: expectedVersionSchema,
  })
  .strict();
