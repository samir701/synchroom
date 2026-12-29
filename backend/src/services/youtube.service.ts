import { env } from '../config/env';
import { AppError } from '../utils/appError';
import {
  formatDurationSeconds,
  parseIsoDurationToSeconds,
} from '../utils/youtube';
import type {
  YouTubeSearchResponse,
  YouTubeSearchResultItem,
} from '../types/youtube.types';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MAX_RESULTS = 10;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes to conserve API quota

const searchCache = new Map<
  string,
  { expiresAt: number; data: Omit<YouTubeSearchResponse, 'cached'> }
>();

interface YouTubeSearchApiPayload {
  nextPageToken?: string;
  prevPageToken?: string;
  pageInfo?: { totalResults?: number };
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      description?: string;
      publishedAt?: string;
      thumbnails?: {
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{ reason?: string }>;
  };
}

interface YouTubeVideosApiPayload {
  items?: Array<{
    id?: string;
    contentDetails?: { duration?: string };
  }>;
}

function getCacheKey(query: string, pageToken?: string): string {
  return `${query.trim().toLowerCase()}::${pageToken ?? ''}`;
}

export function clearYouTubeSearchCache(): void {
  searchCache.clear();
}

function mapYouTubeError(status: number, payload: YouTubeSearchApiPayload): AppError {
  const reason = payload.error?.errors?.[0]?.reason ?? '';
  if (status === 403 && (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')) {
    return new AppError('YouTube search quota has been temporarily exhausted.', 429);
  }
  if (status === 400 && reason === 'invalidPageToken') {
    return new AppError('Invalid pagination token provided.', 400);
  }
  if (status === 400 || status === 403) {
    return new AppError('YouTube search request could not be authorized.', 502);
  }
  return new AppError('YouTube search service is temporarily unavailable.', 502);
}

/**
 * Searches YouTube Data API v3 for embeddable videos and enriches each result
 * with its ISO-8601 duration using a single batched `videos` lookup.
 */
export async function searchYouTubeVideos(
  query: string,
  pageToken?: string,
): Promise<YouTubeSearchResponse> {
  if (!env.YOUTUBE_API_KEY) {
    throw new AppError(
      'YouTube search is not configured on the server. Missing YOUTUBE_API_KEY.',
      503,
    );
  }

  const cacheKey = getCacheKey(query, pageToken);
  const now = Date.now();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: String(MAX_RESULTS),
    q: query,
    key: env.YOUTUBE_API_KEY,
  });

  if (pageToken) {
    searchParams.set('pageToken', pageToken);
  }

  const searchRes = await fetch(`${YOUTUBE_API_BASE}/search?${searchParams.toString()}`);
  const searchPayload = (await searchRes.json()) as YouTubeSearchApiPayload;

  if (!searchRes.ok) {
    throw mapYouTubeError(searchRes.status, searchPayload);
  }

  const rawItems = (searchPayload.items ?? []).filter(
    (item): item is typeof item & { id: { videoId: string } } =>
      Boolean(item.id?.videoId),
  );

  const videoIds = rawItems.map((item) => item.id.videoId);
  const durationMap = new Map<string, number | null>();

  if (videoIds.length > 0) {
    const videosParams = new URLSearchParams({
      part: 'contentDetails',
      id: videoIds.join(','),
      key: env.YOUTUBE_API_KEY,
    });

    const videosRes = await fetch(`${YOUTUBE_API_BASE}/videos?${videosParams.toString()}`);
    if (videosRes.ok) {
      const videosPayload = (await videosRes.json()) as YouTubeVideosApiPayload;
      for (const video of videosPayload.items ?? []) {
        if (video.id) {
          durationMap.set(
            video.id,
            parseIsoDurationToSeconds(video.contentDetails?.duration),
          );
        }
      }
    }
  }

  const items: YouTubeSearchResultItem[] = rawItems.map((item) => {
    const videoId = item.id.videoId;
    const snippet = item.snippet ?? {};
    const durationSeconds = durationMap.get(videoId) ?? null;
    const thumbnailUrl =
      snippet.thumbnails?.high?.url ??
      snippet.thumbnails?.medium?.url ??
      snippet.thumbnails?.default?.url ??
      '';

    return {
      videoId,
      title: snippet.title ?? 'Untitled video',
      channelTitle: snippet.channelTitle ?? 'Unknown channel',
      thumbnailUrl,
      durationSeconds,
      durationFormatted: formatDurationSeconds(durationSeconds),
      publishedAt: snippet.publishedAt ?? null,
      description: snippet.description ?? '',
    };
  });

  const result: Omit<YouTubeSearchResponse, 'cached'> = {
    query,
    items,
    nextPageToken: searchPayload.nextPageToken ?? null,
    prevPageToken: searchPayload.prevPageToken ?? null,
    totalResults: searchPayload.pageInfo?.totalResults ?? items.length,
  };

  if (env.NODE_ENV !== 'test') {
    searchCache.set(cacheKey, { expiresAt: now + SEARCH_CACHE_TTL_MS, data: result });
  }

  return { ...result, cached: false };
}
