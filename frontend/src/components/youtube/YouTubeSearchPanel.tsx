import { memo, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, ListPlus, Play, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  searchYouTube,
  type YouTubeSearchResultItem,
} from '@/services/youtubeApi';

interface YouTubeSearchPanelProps {
  activeVideoId: string | null;
  onSelectVideo: (item: YouTubeSearchResultItem) => void;
  onAddToQueue?: (item: YouTubeSearchResultItem) => void;
  queueBusy?: boolean;
}

function YouTubeSearchPanelView({
  activeVideoId,
  onSelectVideo,
  onAddToQueue,
  queueBusy = false,
}: YouTubeSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [results, setResults] = useState<YouTubeSearchResultItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runSearch(searchTerm: string, pageToken?: string) {
    const isLoadMore = Boolean(pageToken);
    if (isLoadMore) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const response = await searchYouTube(searchTerm, pageToken);
      setActiveQuery(searchTerm);
      setHasSearched(true);
      setNextPageToken(response.nextPageToken);
      setResults((prev) =>
        isLoadMore ? [...prev, ...response.items] : response.items,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to search YouTube right now. Please try again.',
      );
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError('Please enter a song title, artist, or keyword.');
      return;
    }
    await runSearch(trimmed);
  }

  async function handleLoadMore() {
    if (!activeQuery || !nextPageToken || loadingMore) return;
    await runSearch(activeQuery, nextPageToken);
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-white">Search Music</h2>
        <p className="text-xs text-slate-400">
          Search YouTube and select a track to load it into the player.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row" noValidate>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            aria-label="Search YouTube songs"
            placeholder="Search songs, artists, or albums..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
            disabled={loading}
          />
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching
            </>
          ) : (
            'Search'
          )}
        </Button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="mt-5 space-y-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-xl bg-slate-800/50"
            />
          ))}
        </div>
      )}

      {!loading && hasSearched && results.length === 0 && !error && (
        <div className="mt-6 rounded-xl border border-slate-800 bg-[#060a18]/60 p-6 text-center text-sm text-slate-400">
          No embeddable videos found for &ldquo;{activeQuery}&rdquo;. Try another search.
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="mt-5 space-y-2.5">
          {results.map((item) => {
            const isActive = item.videoId === activeVideoId;
            return (
              <div
                key={item.videoId}
                className={`group flex w-full flex-wrap items-center gap-2.5 rounded-xl border p-2.5 transition-all sm:flex-nowrap ${
                  isActive
                    ? 'border-blue-500/60 bg-blue-500/10'
                    : 'border-slate-800/80 bg-[#060a18]/70 hover:border-slate-700 hover:bg-slate-800/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectVideo(item)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-900 sm:h-14 sm:w-24">
                    {item.thumbnailUrl && (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    )}
                    {item.durationFormatted && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        {item.durationFormatted}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-medium text-white group-hover:text-blue-300">
                      {item.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-400">
                      {item.channelTitle}
                    </p>
                  </div>
                </button>

                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {onAddToQueue && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={queueBusy}
                      onClick={() => onAddToQueue(item)}
                      aria-label={`Add ${item.title} to queue`}
                    >
                      <ListPlus className="h-3.5 w-3.5" />
                      Queue
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectVideo(item)}
                    aria-label={`Load ${item.title}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-500/15 text-blue-300 hover:bg-blue-500 hover:text-white"
                  >
                    <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                  </button>
                </div>
              </div>
            );
          })}

          {nextPageToken && (
            <div className="pt-2 text-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading more...
                  </>
                ) : (
                  'Load More Results'
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export const YouTubeSearchPanel = memo(YouTubeSearchPanelView);

