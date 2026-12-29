import { useCallback, useEffect, useState } from 'react';
import type { RealtimeContextValue } from '@/contexts/RealtimeContext';
import {
  addToRoomQueue,
  clearRoomQueueApi,
  fetchRoomQueue,
  promoteNextQueueItemApi,
  removeFromRoomQueue,
  reorderRoomQueueApi,
  type AddQueueItemInput,
  type QueueItem,
  type QueueSnapshot,
} from '@/services/queueApi';

function deduplicateAndSort(items: QueueItem[]): QueueItem[] {
  const byId = new Map<string, QueueItem>();
  for (const item of items) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => a.position - b.position);
}

interface UseRoomQueueOptions {
  roomCode: string | null;
  subscribeEvent?: RealtimeContextValue['subscribeEvent'];
  reconnectCount?: number;
  currentUsername?: string | null;
  isOwner?: boolean;
}

export function useRoomQueue({
  roomCode,
  subscribeEvent,
  reconnectCount = 0,
  currentUsername,
  isOwner = false,
}: UseRoomQueueOptions) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPromoted, setLastPromoted] = useState<QueueItem | null>(null);

  const applySnapshot = useCallback(
    (snapshot: QueueSnapshot) => {
      if (!roomCode || snapshot.roomCode.toUpperCase() !== roomCode.toUpperCase()) {
        return;
      }
      const normalized = deduplicateAndSort(snapshot.items).map((item) => ({
        ...item,
        canRemove:
          isOwner ||
          (Boolean(currentUsername) &&
            item.addedBy.username.toLowerCase() === currentUsername!.toLowerCase()),
      }));
      setItems(normalized);
      setError(null);
    },
    [roomCode, isOwner, currentUsername],
  );

  // Authoritative queue load from REST API on room load and Realtime reconnect
  useEffect(() => {
    if (!roomCode) {
      setItems([]);
      return;
    }

    let mounted = true;
    if (reconnectCount === 0) {
      setLoading(true);
    }
    setError(null);

    fetchRoomQueue(roomCode)
      .then((snapshot) => {
        if (mounted) applySnapshot(snapshot);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load queue.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [roomCode, reconnectCount, applySnapshot]);

  // Real-time Supabase Broadcast queue updates (deduplicated in RealtimeProvider)
  useEffect(() => {
    if (!subscribeEvent || !roomCode) {
      return;
    }

    const unsubs = [
      subscribeEvent<{ item: QueueItem; queue: QueueSnapshot }>(
        'queue:item-added',
        (envelope) => {
          applySnapshot(envelope.payload.queue);
        },
      ),
      subscribeEvent<{ removedItemId: string; queue: QueueSnapshot }>(
        'queue:item-removed',
        (envelope) => {
          applySnapshot(envelope.payload.queue);
        },
      ),
      subscribeEvent<QueueSnapshot>('queue:reordered', (envelope) => {
        applySnapshot(envelope.payload);
      }),
      subscribeEvent<QueueSnapshot>('queue:cleared', (envelope) => {
        applySnapshot(envelope.payload);
      }),
      subscribeEvent<{ nextItem: QueueItem | null; queue: QueueSnapshot }>(
        'queue:next-changed',
        (envelope) => {
          setLastPromoted(envelope.payload.nextItem);
          applySnapshot(envelope.payload.queue);
        },
      ),
    ];

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [subscribeEvent, roomCode, applySnapshot]);

  const addItem = useCallback(
    async (input: AddQueueItemInput) => {
      if (!roomCode) return;
      setMutating(true);
      setError(null);
      try {
        const result = await addToRoomQueue(roomCode, input);
        applySnapshot(result.queue);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to add song to queue.';
        setError(msg);
        throw err;
      } finally {
        setMutating(false);
      }
    },
    [roomCode, applySnapshot],
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!roomCode) return;
      setMutating(true);
      setError(null);
      try {
        const result = await removeFromRoomQueue(roomCode, itemId);
        applySnapshot(result.queue);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to remove song.');
      } finally {
        setMutating(false);
      }
    },
    [roomCode, applySnapshot],
  );

  const reorderItems = useCallback(
    async (orderedItemIds: string[]) => {
      if (!roomCode) return;
      setMutating(true);
      setError(null);
      try {
        const snapshot = await reorderRoomQueueApi(roomCode, orderedItemIds);
        applySnapshot(snapshot);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reorder queue.');
      } finally {
        setMutating(false);
      }
    },
    [roomCode, applySnapshot],
  );

  const clearQueue = useCallback(async () => {
    if (!roomCode) return;
    setMutating(true);
    setError(null);
    try {
      const snapshot = await clearRoomQueueApi(roomCode);
      applySnapshot(snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear queue.');
    } finally {
      setMutating(false);
    }
  }, [roomCode, applySnapshot]);

  const promoteNext = useCallback(async (): Promise<QueueItem | null> => {
    if (!roomCode) return null;
    setMutating(true);
    setError(null);
    try {
      const result = await promoteNextQueueItemApi(roomCode);
      setLastPromoted(result.nextItem);
      applySnapshot(result.queue);
      return result.nextItem;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to promote next song.');
      return null;
    } finally {
      setMutating(false);
    }
  }, [roomCode, applySnapshot]);

  return {
    items,
    loading,
    mutating,
    error,
    lastPromoted,
    addItem,
    removeItem,
    reorderItems,
    clearQueue,
    promoteNext,
  };
}
