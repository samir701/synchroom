import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError';
import {
  createRoomSchema,
  joinRoomSchema,
  roomCodeSchema,
  transferOwnershipSchema,
  updateRoomSchema,
} from '../utils/roomValidation';
import {
  closeRoomByCode,
  createRoom,
  getRoomByCode,
  joinRoomByCode,
  leaveRoomByCode,
  listRoomMembers,
  listUserRooms,
  removeRoomMember,
  transferRoomOwnership,
  updateRoomByCode,
} from '../services/room.service';

function getRoomCodeParam(req: Request): string {
  const raw = req.params.roomCode;
  const code = Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
  const parsed = roomCodeSchema.safeParse(code);
  if (!parsed.success) {
    throw new AppError('Invalid room code.', 400);
  }
  return parsed.data;
}

export async function createRoomHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid room data: ${details}`, 400);
    }

    const room = await createRoom(req.auth, parsed.data);
    res.status(201).json({
      success: true,
      message: 'Room created successfully',
      data: { room },
    });
  } catch (error) {
    next(error);
  }
}

export async function listRoomsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const rooms = await listUserRooms(req.auth);
    res.status(200).json({
      success: true,
      message: 'Rooms retrieved',
      data: rooms,
    });
  } catch (error) {
    next(error);
  }
}

export async function getRoomHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    const room = await getRoomByCode(req.auth, code);
    res.status(200).json({
      success: true,
      message: 'Room retrieved',
      data: { room },
    });
  } catch (error) {
    next(error);
  }
}

export async function joinRoomHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const parsed = joinRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid room code: ${details}`, 400);
    }

    const result = await joinRoomByCode(req.auth, parsed.data.code);
    res.status(200).json({
      success: true,
      message: result.alreadyMember ? 'Already a member of this room' : 'Joined room successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function leaveRoomHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    await leaveRoomByCode(req.auth, code);
    res.status(200).json({
      success: true,
      message: 'Left room successfully',
    });
  } catch (error) {
    next(error);
  }
}

export async function listRoomMembersHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    const members = await listRoomMembers(req.auth, code);
    res.status(200).json({
      success: true,
      message: 'Room members retrieved',
      data: { members },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateRoomHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    const parsed = updateRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid room update: ${details}`, 400);
    }

    const room = await updateRoomByCode(req.auth, code, parsed.data);
    res.status(200).json({
      success: true,
      message: 'Room updated successfully',
      data: { room },
    });
  } catch (error) {
    next(error);
  }
}

export async function removeRoomMemberHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    const rawUsername = req.params.username;
    const username = Array.isArray(rawUsername) ? (rawUsername[0] ?? '') : (rawUsername ?? '');
    if (!username.trim()) {
      throw new AppError('Username is required.', 400);
    }

    await removeRoomMember(req.auth, code, username);
    res.status(200).json({
      success: true,
      message: 'Member removed from room',
    });
  } catch (error) {
    next(error);
  }
}

export async function transferOwnershipHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    const parsed = transferOwnershipSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid ownership transfer request: ${details}`, 400);
    }

    const room = await transferRoomOwnership(req.auth, code, parsed.data.newOwnerUsername);
    res.status(200).json({
      success: true,
      message: 'Room ownership transferred',
      data: { room },
    });
  } catch (error) {
    next(error);
  }
}

export async function closeRoomHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) throw new AppError('Authentication required.', 401);

    const code = getRoomCodeParam(req);
    await closeRoomByCode(req.auth, code);
    res.status(200).json({
      success: true,
      message: 'Room closed successfully',
    });
  } catch (error) {
    next(error);
  }
}
