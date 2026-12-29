import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError';
import { roomCodeSchema } from '../utils/roomValidation';
import {
  playbackNextSchema,
  playbackPauseSchema,
  playbackPlaySchema,
  playbackSeekSchema,
} from '../utils/playbackValidation';
import {
  advanceToNextTrack,
  getRoomPlaybackState,
  pauseRoomPlayback,
  playRoomPlayback,
  seekRoomPlayback,
  StalePlaybackVersionError,
} from '../services/playback.service';
import { resolveUserIdFromSupabase } from '../services/queue.service';
import { broadcastRoomEvent } from '../services/realtime.service';
import type { RealtimeEventType } from '../types/realtime.types';

function getRoomCodeParam(req: Request): string {
  const raw = req.params.roomCode;
  const code = Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
  const parsed = roomCodeSchema.safeParse(code);
  if (!parsed.success) {
    throw new AppError('Invalid room code.', 400);
  }
  return parsed.data;
}

function respondPlaybackError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof StalePlaybackVersionError) {
    res.status(409).json({
      success: false,
      statusCode: 409,
      message: error.message,
      data: error.latestState,
    });
    return;
  }
  next(error);
}

async function emitPlaybackUpdate(
  type: RealtimeEventType,
  senderId: string,
  state: { roomCode: string; version: number },
): Promise<void> {
  await broadcastRoomEvent({
    roomCode: state.roomCode,
    type,
    senderId,
    version: state.version,
    payload: state,
  });
}

export async function getPlaybackStateHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const state = await getRoomPlaybackState(roomCode, userId);

    res.status(200).json({
      success: true,
      message: 'Playback state retrieved',
      data: state,
    });
  } catch (error) {
    respondPlaybackError(error, res, next);
  }
}

export async function playPlaybackHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const parsed = playbackPlaySchema.safeParse({ ...req.body, roomCode });
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => i.message).join(', ');
      throw new AppError(`Invalid play command: ${details}`, 400);
    }

    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const { roomCode: parsedCode, ...input } = parsed.data;
    const result = await playRoomPlayback(parsedCode, userId, input);

    if (!result.duplicate) {
      await emitPlaybackUpdate('playback:started', userId, result.state);
    }

    res.status(200).json({
      success: true,
      message: result.duplicate ? 'Duplicate command ignored' : 'Playback started',
      data: result.state,
    });
  } catch (error) {
    respondPlaybackError(error, res, next);
  }
}

export async function pausePlaybackHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const parsed = playbackPauseSchema.safeParse({ ...req.body, roomCode });
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => i.message).join(', ');
      throw new AppError(`Invalid pause command: ${details}`, 400);
    }

    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const { roomCode: parsedCode, ...input } = parsed.data;
    const result = await pauseRoomPlayback(parsedCode, userId, input);

    if (!result.duplicate) {
      await emitPlaybackUpdate('playback:paused', userId, result.state);
    }

    res.status(200).json({
      success: true,
      message: result.duplicate ? 'Duplicate command ignored' : 'Playback paused',
      data: result.state,
    });
  } catch (error) {
    respondPlaybackError(error, res, next);
  }
}

export async function seekPlaybackHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const parsed = playbackSeekSchema.safeParse({ ...req.body, roomCode });
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => i.message).join(', ');
      throw new AppError(`Invalid seek command: ${details}`, 400);
    }

    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const { roomCode: parsedCode, ...input } = parsed.data;
    const result = await seekRoomPlayback(parsedCode, userId, input);

    if (!result.duplicate) {
      await emitPlaybackUpdate('playback:seeked', userId, result.state);
    }

    res.status(200).json({
      success: true,
      message: result.duplicate ? 'Duplicate command ignored' : 'Playback seeked',
      data: result.state,
    });
  } catch (error) {
    respondPlaybackError(error, res, next);
  }
}

export async function nextPlaybackHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);
    const roomCode = getRoomCodeParam(req);
    const parsed = playbackNextSchema.safeParse({ ...req.body, roomCode });
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => i.message).join(', ');
      throw new AppError(`Invalid next command: ${details}`, 400);
    }

    const userId = await resolveUserIdFromSupabase(req.auth.supabaseId);
    const { roomCode: parsedCode, ...input } = parsed.data;
    const result = await advanceToNextTrack(parsedCode, userId, input);

    if (!result.duplicate) {
      if (result.queueUpdated) {
        await broadcastRoomEvent({
          roomCode: result.state.roomCode,
          type: 'queue:next-changed',
          senderId: userId,
          version: result.state.version,
          payload: result.queueUpdated,
        });
      }
      await emitPlaybackUpdate('playback:track-changed', userId, result.state);
    }

    res.status(200).json({
      success: true,
      message: result.duplicate ? 'Duplicate command ignored' : 'Track updated',
      data: result.state,
    });
  } catch (error) {
    respondPlaybackError(error, res, next);
  }
}
