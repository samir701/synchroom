import { apiClient } from '@/services/apiClient';

export interface YouTubeSearchResultItem {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number | null;
  durationFormatted: string | null;
  publishedAt: string | null;
  description: string;
}

export interface YouTubeSearchResponse {
  query: string;
  items: YouTubeSearchResultItem[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  cached: boolean;
}

export async function searchYouTube(
  query: string,
  pageToken?: string,
): Promise<YouTubeSearchResponse> {
  const { data } = await apiClient.get<{
    success: true;
    data: YouTubeSearchResponse;
  }>('/youtube/search', {
    params: {
      q: query,
      ...(pageToken ? { pageToken } : {}),
    },
  });

  return data.data;
}
