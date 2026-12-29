import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError';
import {
  deleteAccountSchema,
  updatePreferencesSchema,
  updateProfileSchema,
  usernameSchema,
} from '../utils/userValidation';
import {
  checkUsernameAvailability,
  deleteOwnAccount,
  getOwnAccount,
  getOwnPreferences,
  getPublicProfileByUsername,
  updateOwnPreferences,
  updateOwnProfile,
} from '../services/user.service';

/**
 * GET /api/users/me
 */
export async function getCurrentUserProfile(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const user = await getOwnAccount(req.auth);

    res.status(200).json({
      success: true,
      message: 'User profile retrieved',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/users/me
 */
export async function patchCurrentUserProfile(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid profile data: ${details}`, 400);
    }

    const user = await updateOwnProfile(req.auth, parsed.data);

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/users/me/preferences
 */
export async function getCurrentUserPreferences(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const preferences = await getOwnPreferences(req.auth);

    res.status(200).json({
      success: true,
      message: 'Preferences retrieved',
      data: { preferences },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/users/me/preferences
 */
export async function patchCurrentUserPreferences(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const parsed = updatePreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid preferences data: ${details}`, 400);
    }

    const preferences = await updateOwnPreferences(req.auth, parsed.data);

    res.status(200).json({
      success: true,
      message: 'Preferences updated successfully',
      data: { preferences },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/users/check-username?username=...
 */
export async function checkUsername(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const raw = typeof req.query.username === 'string' ? req.query.username : '';
    const parsed = usernameSchema.safeParse(raw);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message ?? 'Invalid username format.',
        statusCode: 400,
      });
      return;
    }

    const result = await checkUsernameAvailability(parsed.data, req.auth?.supabaseId);

    res.status(200).json({
      success: true,
      message: result.available ? 'Username is available' : 'Username is already taken',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/users/:username
 */
export async function getUserProfileByUsername(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rawUsername = req.params.username;
    const usernameParam = Array.isArray(rawUsername) ? (rawUsername[0] ?? '') : (rawUsername ?? '');
    const parsed = usernameSchema.safeParse(usernameParam);

    if (!parsed.success) {
      throw new AppError('Invalid username.', 400);
    }

    const profile = await getPublicProfileByUsername(parsed.data);

    res.status(200).json({
      success: true,
      message: 'Profile retrieved',
      data: { profile },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/users/me
 */
export async function deleteCurrentUserAccount(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError('Authentication required.', 401);
    }

    const parsed = deleteAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(details, 400);
    }

    const result = await deleteOwnAccount(req.auth);

    res.status(200).json({
      success: true,
      message: 'Account deleted successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
