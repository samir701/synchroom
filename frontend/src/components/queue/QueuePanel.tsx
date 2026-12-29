import { memo } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ListMusic,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { QueueItem } from '@/services/queueApi';

interface QueuePanelProps {
  items: QueueItem[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  isOwner: boolean;
  lastPromoted: QueueItem | null;
  onRemove: (itemId: string) => void;
  onReorder: (orderedItemIds: string[]) => void;
  onClear: () => void;
  onPlayNext: () => void;
}

function QueuePanelView({
  items,
  loading,
  mutating,
  error,
  isOwner,
  lastPromoted,
  onRemove,
  onReorder,
  onClear,
  onPlayNext,
}: QueuePanelProps) {
  function moveItem(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= items.length) return;
    const nextOrder = items.map((item) => item.id);
    const [moved] = nextOrder.splice(index, 1);
    if (!moved) return;
    nextOrder.splice(targetIndex, 0, moved);
    onReorder(nextOrder);
  }

  function handleClearClick() {
    if (items.length === 0) return;
    if (!window.confirm('Clear all songs from the room queue?')) return;
    onClear();
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ListMusic className="h-5 w-5 text-blue-400" />
          <h2 className="text-lg font-semibold text-white">
            Up Next ({items.length})
          </h2>
        </div>

        {isOwner && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={mutating || items.length === 0}
              onClick={onPlayNext}
            >
              <SkipForward className="h-4 w-4" />
              Next
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={mutating || items.length === 0}
              onClick={handleClearClick}
              className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
            >
              <Trash2 className="h-4 w-4" />
              Clear
            </Button>
          </div>
        )}
      </div>

      {lastPromoted && (
        <div className="mb-4 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-200">
          Last promoted: <strong className="text-white">{lastPromoted.title}</strong>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-800/50" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#060a18]/60 p-8 text-center">
          <ListMusic className="mx-auto mb-2.5 h-7 w-7 text-slate-500" />
          <p className="text-sm font-medium text-slate-300">The queue is empty</p>
          <p className="mt-1 text-xs text-slate-500">
            Search YouTube and click &ldquo;+ Queue&rdquo; to add songs for everyone.
          </p>
        </div>
      ) : (
        <ol className="space-y-2.5">
          {items.map((item, index) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-800/80 bg-[#060a18]/75 p-2.5 sm:flex-nowrap sm:gap-3"
            >
              <span className="w-5 shrink-0 text-center font-mono text-xs text-slate-500 sm:w-6">
                {index + 1}
              </span>

              <div className="relative h-11 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-900 sm:h-12 sm:w-20">
                {item.thumbnailUrl && (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                )}
                {item.durationFormatted && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 py-0.5 text-[10px] font-medium text-white">
                    {item.durationFormatted}
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="line-clamp-1 text-sm font-medium text-white">{item.title}</p>
                <p className="mt-0.5 truncate text-xs text-slate-400">
                  {item.channelTitle} · added by @{item.addedBy.username}
                </p>
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-1">
                {isOwner && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-slate-400 hover:text-white"
                      disabled={mutating || index === 0}
                      onClick={() => moveItem(index, -1)}
                      aria-label={`Move ${item.title} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-slate-400 hover:text-white"
                      disabled={mutating || index === items.length - 1}
                      onClick={() => moveItem(index, 1)}
                      aria-label={`Move ${item.title} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}

                {item.canRemove && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                    disabled={mutating}
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.title}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export const QueuePanel = memo(QueuePanelView);


