import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../utils/appError';
import {
  getUserBySupabaseIdentity,
  syncUserWithDatabase,
} from '../services/auth.service';

const syncBodySchema = z
  .object({
    displayName: z.string().trim().min(1).max(64).optional(),
    username: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores')
      .optional(),
  })
  .strict()
  .optional();

/**
 * POST /api/auth/sync
 * Synchronizes the verified Supabase Auth user into the application's PostgreSQL User table.
 */
export async function syncAuthUser(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const parsed = syncBodySchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid request payload: ${details}`, 400);
    }

    const user = await syncUserWithDatabase(req.auth, parsed.data);

    res.status(200).json({
      success: true,
      message: 'User synchronized successfully',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 * Returns the currently authenticated user's verified identity and application record.
 */
export async function getMe(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const user = await getUserBySupabaseIdentity(req.auth);

    res.status(200).json({
      success: true,
      message: 'Authenticated user retrieved',
      data: {
        identity: {
          supabaseId: req.auth.supabaseId,
          email: req.auth.email,
          emailVerified: req.auth.emailVerified,
        },
        user,
      },
    });
  } catch (error) {
    next(error);
  }
}
