import { z } from 'zod';

export const youtubeSearchQuerySchema = z.object({
  q: z
    .string({ required_error: 'Search query is required.' })
    .trim()
    .min(1, 'Search query cannot be empty.')
    .max(120, 'Search query must be at most 120 characters.'),
  pageToken: z
    .string()
    .trim()
    .min(1, 'Invalid page token.')
    .max(64, 'Invalid page token.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid page token format.')
    .optional(),
});

/**
 * Parses an ISO-8601 YouTube duration string (e.g. "PT3M42S", "PT1H2M5S") into seconds.
 */
export function parseIsoDurationToSeconds(iso: string | undefined): number | null {
  if (!iso) return null;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return null;

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Formats seconds as M:SS or H:MM:SS.
 */
export function formatDurationSeconds(totalSeconds: number | null): string | null {
  if (totalSeconds === null || totalSeconds < 0) return null;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
