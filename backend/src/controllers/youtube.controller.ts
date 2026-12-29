import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/appError';
import { youtubeSearchQuerySchema } from '../utils/youtube';
import { searchYouTubeVideos } from '../services/youtube.service';

/**
 * GET /api/youtube/search?q=...&pageToken=...
 */
export async function searchYouTubeHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = youtubeSearchQuerySchema.safeParse({
      q: req.query.q,
      pageToken: req.query.pageToken,
    });

    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => issue.message).join(', ');
      throw new AppError(`Invalid search parameters: ${details}`, 400);
    }

    const data = await searchYouTubeVideos(parsed.data.q, parsed.data.pageToken);

    res.status(200).json({
      success: true,
      message: 'YouTube search completed',
      data,
    });
  } catch (error) {
    next(error);
  }
}
