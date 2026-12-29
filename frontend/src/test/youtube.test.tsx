import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { YouTubeSearchPanel } from '@/components/youtube/YouTubeSearchPanel';
import {
  formatTimeSeconds,
  mapYouTubeErrorCode,
  mapYouTubePlayerState,
} from '@/lib/youtubePlayerApi';

const mockSearchYouTube = vi.fn();

vi.mock('@/services/youtubeApi', () => ({
  searchYouTube: (...args: unknown[]) => mockSearchYouTube(...args),
}));

describe('YouTube Player API Helpers (Phase 08)', () => {
  it('maps YouTube state codes and error codes accurately', () => {
    expect(mapYouTubePlayerState(-1)).toBe('UNSTARTED');
    expect(mapYouTubePlayerState(0)).toBe('ENDED');
    expect(mapYouTubePlayerState(1)).toBe('PLAYING');
    expect(mapYouTubePlayerState(2)).toBe('PAUSED');
    expect(mapYouTubePlayerState(3)).toBe('BUFFERING');
    expect(mapYouTubePlayerState(5)).toBe('CUED');

    expect(mapYouTubeErrorCode(2)).toContain('Invalid');
    expect(mapYouTubeErrorCode(100)).toContain('unavailable');
    expect(mapYouTubeErrorCode(101)).toContain('Embedding');
    expect(mapYouTubeErrorCode(150)).toContain('restricted');

    expect(formatTimeSeconds(125)).toBe('2:05');
    expect(formatTimeSeconds(3661)).toBe('1:01:01');
  });
});

describe('YouTubeSearchPanel (Phase 07 Frontend)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates empty search query before calling API', async () => {
    render(<YouTubeSearchPanel activeVideoId={null} onSelectVideo={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /search/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/enter a song title/i);
    expect(mockSearchYouTube).not.toHaveBeenCalled();
  });

  it('displays search results and invokes onSelectVideo when clicked', async () => {
    const onSelectVideo = vi.fn();
    mockSearchYouTube.mockResolvedValue({
      query: 'synthwave',
      items: [
        {
          videoId: 'vid-1',
          title: 'Nightcall',
          channelTitle: 'Kavinsky',
          thumbnailUrl: 'https://img.example/1.jpg',
          durationSeconds: 258,
          durationFormatted: '4:18',
          publishedAt: null,
          description: '',
        },
      ],
      nextPageToken: 'PAGE2',
      prevPageToken: null,
      totalResults: 1,
      cached: false,
    });

    render(<YouTubeSearchPanel activeVideoId={null} onSelectVideo={onSelectVideo} />);

    fireEvent.change(screen.getByLabelText(/search youtube songs/i), {
      target: { value: 'synthwave' },
    });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));

    expect(await screen.findByText('Nightcall')).toBeInTheDocument();
    expect(screen.getByText('Kavinsky')).toBeInTheDocument();
    expect(screen.getByText('4:18')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /load more/i })).toBeInTheDocument();

    fireEvent.click(screen.getByText('Nightcall'));
    expect(onSelectVideo).toHaveBeenCalledWith(
      expect.objectContaining({ videoId: 'vid-1', title: 'Nightcall' }),
    );
  });

  it('renders empty state when no videos match', async () => {
    mockSearchYouTube.mockResolvedValue({
      query: 'zzzznothing',
      items: [],
      nextPageToken: null,
      prevPageToken: null,
      totalResults: 0,
      cached: false,
    });

    render(<YouTubeSearchPanel activeVideoId={null} onSelectVideo={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/search youtube songs/i), {
      target: { value: 'zzzznothing' },
    });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));

    await waitFor(() => {
      expect(screen.getByText(/no embeddable videos found/i)).toBeInTheDocument();
    });
  });

  it('renders error state on API failure', async () => {
    mockSearchYouTube.mockRejectedValue(new Error('YouTube quota exceeded'));

    render(<YouTubeSearchPanel activeVideoId={null} onSelectVideo={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/search youtube songs/i), {
      target: { value: 'lofi' },
    });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/quota exceeded/i);
  });
});
