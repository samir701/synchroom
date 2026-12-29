import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError';
import { roomCodeSchema } from '../utils/roomValidation';
import {
  addQueueItemSchema,
  reorderQueueSchema,
  uuidSchema,
} from '../utils/queueValidation';
import {
  addQueueItem,
  clearRoomQueue,
  getRoomQueue,
  promoteNextQueueItem,
  removeQueueItem,
  reorderRoomQueue,
  resolveUserIdFromSupabase,
} from '../services/queue.service';
import { broadcastRoomEvent } from '../services/realtime.service';

function getRoomCodeParam(req: Request): string {
  const raw = req.params.roomCode;
  const code = Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
  const parsed = roomCodeSchema.safeParse(code);
  if (!parsed.success) {
    throw new AppError('Invalid room code.', 400);
  }
  return parsed.data;
}

function getItemIdParam(req: Request): string {
  const raw = req.params.itemId;
  const id = Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) {
    throw new AppError('Invalid queue item ID.', 400);
  }
  return parsed.data;
}

export async function getQueueHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const queue = await getRoomQueue(roomCode, userId);

    res.status(200).json({
      success: true,
      message: 'Queue retrieved',
      data: queue,
    });
  } catch (error) {
    next(error);
  }
}

export async function addQueueItemHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const parsed = addQueueItemSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => i.message).join(', ');
      throw new AppError(`Invalid queue item: ${details}`, 400);
    }

    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const result = await addQueueItem(roomCode, userId, parsed.data);

    await broadcastRoomEvent({
      roomCode: result.queue.roomCode,
      type: 'queue:item-added',
      senderId: userId,
      payload: result,
    });

    res.status(201).json({
      success: true,
      message: 'Song added to queue',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function removeQueueItemHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const itemId = getItemIdParam(req);
    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);

    const result = await removeQueueItem(roomCode, userId, itemId);

    await broadcastRoomEvent({
      roomCode: result.queue.roomCode,
      type: 'queue:item-removed',
      senderId: userId,
      payload: result,
    });

    res.status(200).json({
      success: true,
      message: 'Song removed from queue',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function reorderQueueHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const parsed = reorderQueueSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => i.message).join(', ');
      throw new AppError(`Invalid reorder request: ${details}`, 400);
    }

    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const queue = await reorderRoomQueue(roomCode, userId, parsed.data.orderedItemIds);

    await broadcastRoomEvent({
      roomCode: queue.roomCode,
      type: 'queue:reordered',
      senderId: userId,
      payload: queue,
    });

    res.status(200).json({
      success: true,
      message: 'Queue reordered',
      data: queue,
    });
  } catch (error) {
    next(error);
  }
}

export async function clearQueueHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);

    const queue = await clearRoomQueue(roomCode, userId);

    await broadcastRoomEvent({
      roomCode: queue.roomCode,
      type: 'queue:cleared',
      senderId: userId,
      payload: queue,
    });

    res.status(200).json({
      success: true,
      message: 'Queue cleared',
      data: queue,
    });
  } catch (error) {
    next(error);
  }
}

export async function promoteNextQueueItemHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);

    const result = await promoteNextQueueItem(roomCode, userId);

    await broadcastRoomEvent({
      roomCode: result.queue.roomCode,
      type: 'queue:next-changed',
      senderId: userId,
      payload: result,
    });

    res.status(200).json({
      success: true,
      message: result.nextItem ? 'Next song promoted' : 'Queue is empty',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
