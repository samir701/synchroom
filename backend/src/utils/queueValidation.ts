import { z } from 'zod';
import { roomCodeSchema } from './roomValidation';

export const uuidSchema = z.string().uuid('Invalid queue item ID.');

export const addQueueItemSchema = z
  .object({
    videoId: z
      .string()
      .trim()
      .min(6, 'Invalid YouTube video ID.')
      .max(32, 'Invalid YouTube video ID.')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid YouTube video ID format.'),
    title: z
      .string()
      .trim()
      .min(1, 'Video title is required.')
      .max(255, 'Video title must be at most 255 characters.'),
    channelTitle: z
      .string()
      .trim()
      .min(1, 'Channel name is required.')
      .max(255, 'Channel name must be at most 255 characters.'),
    thumbnailUrl: z
      .string()
      .trim()
      .url('Invalid thumbnail URL.')
      .refine(
        (url) => url.startsWith('https://') || url.startsWith('http://'),
        'Thumbnail URL must use http or https.',
      )
      .nullable()
      .optional(),
    durationSeconds: z.coerce
      .number()
      .int()
      .min(0)
      .max(60 * 60 * 24)
      .nullable()
      .optional(),
  })
  .strict();

export const reorderQueueSchema = z
  .object({
    orderedItemIds: z
      .array(uuidSchema)
      .min(1, 'orderedItemIds must contain at least one item.')
      .max(500, 'Too many queue items.'),
  })
  .strict();

export const socketQueueAddSchema = addQueueItemSchema.extend({
  roomCode: roomCodeSchema,
});

export const socketQueueRemoveSchema = z
  .object({
    roomCode: roomCodeSchema,
    itemId: uuidSchema,
  })
  .strict();

export const socketQueueReorderSchema = reorderQueueSchema.extend({
  roomCode: roomCodeSchema,
});

export const socketQueueRoomOnlySchema = z
  .object({
    roomCode: roomCodeSchema,
  })
  .strict();
