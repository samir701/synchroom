import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useAuth } from '@/hooks/useAuth';
import { getSupabaseClient, refreshSupabaseSession } from '@/lib/supabase';
import type {
  RealtimeBroadcastEnvelope,
  RealtimeConnectionStatus,
  RealtimeEventListener,
  RealtimeEventType,
} from '@/types/realtime.types';

const REALTIME_EVENTS: readonly RealtimeEventType[] = [
  'playback:started',
  'playback:paused',
  'playback:seeked',
  'playback:track-changed',
  'playback:state',
  'queue:item-added',
  'queue:item-removed',
  'queue:reordered',
  'queue:cleared',
  'queue:next-changed',
  'room:updated',
  'room:closed',
  'room:member-removed',
];

const MAX_SEEN_EVENT_IDS = 500;

function formatRealtimeChannelTopic(roomCode: string): string {
  return `room:${roomCode.trim().toUpperCase()}`;
}

export interface RealtimeContextValue {
  status: RealtimeConnectionStatus;
  lastError: string | null;
  activeRoomCode: string | null;
  onlineCount: number | null;
  reconnectCount: number;
  joinRoom: (roomCode: string) => void;
  leaveRoom: (roomCode?: string) => void;
  subscribeEvent: <TPayload = unknown>(
    type: RealtimeEventType,
    listener: RealtimeEventListener<TPayload>,
  ) => () => void;
}

// eslint-disable-next-line react-refresh/only-export-components
export const RealtimeContext = createContext<RealtimeContextValue | null>(null);

interface RealtimeProviderProps {
  children: ReactNode;
}

export function RealtimeProvider({ children }: RealtimeProviderProps) {
  const { session, user, appUser, isAuthenticated, loading } = useAuth();
  const accessToken = session?.access_token ?? null;
  const presenceKey = appUser?.id ?? user?.id ?? null;

  const [status, setStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [lastError, setLastError] = useState<string | null>(null);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [reconnectCount, setReconnectCount] = useState(0);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelRoomCodeRef = useRef<string | null>(null);
  const joinSeqRef = useRef(0);
  const hasSubscribedOnceRef = useRef(false);
  const authRefreshAttemptedTokenRef = useRef<string | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const listenersRef = useRef<Map<RealtimeEventType, Set<RealtimeEventListener>>>(
    new Map(),
  );
  const accessTokenRef = useRef<string | null>(accessToken);
  const presenceKeyRef = useRef<string | null>(presenceKey);

  accessTokenRef.current = accessToken;
  presenceKeyRef.current = presenceKey;

  const cleanupChannel = useCallback(() => {
    joinSeqRef.current += 1;
    const existing = channelRef.current;
    channelRef.current = null;
    channelRoomCodeRef.current = null;
    hasSubscribedOnceRef.current = false;
    setOnlineCount(null);

    if (existing) {
      void existing.untrack().catch(() => undefined);
      const supabase = getSupabaseClient();
      if (supabase) {
        void supabase.removeChannel(existing).catch(() => undefined);
      }
    }
  }, []);

  const dispatchEnvelope = useCallback((envelope: RealtimeBroadcastEnvelope) => {
    const currentRoom = channelRoomCodeRef.current;
    if (!currentRoom || !envelope?.eventId || !envelope?.type || !envelope?.roomCode) {
      return;
    }

    // Strict room-code isolation guard
    if (envelope.roomCode.trim().toUpperCase() !== currentRoom) {
      return;
    }

    // Bounded eventId deduplication
    const seen = seenEventIdsRef.current;
    if (seen.has(envelope.eventId)) {
      return;
    }
    if (seen.size >= MAX_SEEN_EVENT_IDS) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) {
        seen.delete(oldest);
      }
    }
    seen.add(envelope.eventId);

    const listeners = listenersRef.current.get(envelope.type);
    if (!listeners || listeners.size === 0) {
      return;
    }
    for (const listener of listeners) {
      listener(envelope);
    }
  }, []);

  // Keep Supabase Realtime WebSocket JWT synchronized across token refreshes
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !accessToken) {
      return;
    }
    void supabase.realtime.setAuth(accessToken);
  }, [accessToken]);

  // Clean up channel immediately on logout or unauthenticated state
  useEffect(() => {
    if (loading) {
      return;
    }
    if (!isAuthenticated || !accessToken) {
      cleanupChannel();
      seenEventIdsRef.current.clear();
      setActiveRoomCode(null);
      setStatus('disconnected');
      setLastError(null);
    }
  }, [loading, isAuthenticated, accessToken, cleanupChannel]);

  // Cleanup on provider unmount
  useEffect(() => {
    return () => {
      cleanupChannel();
    };
  }, [cleanupChannel]);

  const joinRoom = useCallback(
    (rawRoomCode: string) => {
      const normalized = rawRoomCode.trim().toUpperCase();
      if (!normalized) return;

      const supabase = getSupabaseClient();
      const token = accessTokenRef.current;
      const key = presenceKeyRef.current;

      if (!supabase || !token || !key) {
        setActiveRoomCode(normalized);
        setStatus('disconnected');
        return;
      }

      // Idempotent guard (React StrictMode safe)
      if (channelRef.current && channelRoomCodeRef.current === normalized) {
        return;
      }

      cleanupChannel();
      seenEventIdsRef.current.clear();
      channelRoomCodeRef.current = normalized;
      setActiveRoomCode(normalized);
      setStatus('connecting');
      setLastError(null);

      const joinSeq = ++joinSeqRef.current;

      const subscribeChannel = () => {
        if (joinSeqRef.current !== joinSeq || channelRoomCodeRef.current !== normalized) {
          return;
        }

        const topic = formatRealtimeChannelTopic(normalized);
        const channel = supabase.channel(topic, {
          config: {
            private: true,
            presence: { key },
          },
        });

        for (const eventType of REALTIME_EVENTS) {
          channel.on('broadcast', { event: eventType }, (msg) => {
            const envelope = msg.payload as RealtimeBroadcastEnvelope | undefined;
            if (envelope) {
              dispatchEnvelope(envelope);
            }
          });
        }

        const updatePresenceCount = () => {
          if (channelRef.current !== channel) return;
          const state = channel.presenceState();
          // Keys equal presenceKey (unique user ID), deduplicating multiple tabs automatically.
          setOnlineCount(Object.keys(state).length);
        };

        channel.on('presence', { event: 'sync' }, updatePresenceCount);
        channel.on('presence', { event: 'join' }, updatePresenceCount);
        channel.on('presence', { event: 'leave' }, updatePresenceCount);

        channel.subscribe((subscribeStatus, err) => {
          if (channelRef.current !== channel) return;

          if (import.meta.env.DEV) {
            if (err) {
              console.warn(`[SyncRoom:Realtime] ${topic} -> ${subscribeStatus}`, err);
            } else {
              console.debug(`[SyncRoom:Realtime] ${topic} -> ${subscribeStatus}`);
            }
          }

          if (subscribeStatus === 'SUBSCRIBED') {
            authRefreshAttemptedTokenRef.current = null;
            setStatus('connected');
            setLastError(null);
            void channel
              .track({
                userId: key,
                joinedAt: new Date().toISOString(),
              })
              .catch(() => undefined);

            if (hasSubscribedOnceRef.current) {
              setReconnectCount((prev) => prev + 1);
            } else {
              hasSubscribedOnceRef.current = true;
            }
            return;
          }

          if (subscribeStatus === 'TIMED_OUT') {
            setStatus('reconnecting');
            setLastError('Real-time connection timed out. Retrying...');
            return;
          }

          if (subscribeStatus === 'CHANNEL_ERROR') {
            const errDetail = err instanceof Error ? err.message : undefined;
            const currentToken = accessTokenRef.current;
            if (
              currentToken &&
              authRefreshAttemptedTokenRef.current !== currentToken
            ) {
              authRefreshAttemptedTokenRef.current = currentToken;
              setStatus('reconnecting');
              setLastError(errDetail ?? 'Refreshing real-time authentication…');
              void refreshSupabaseSession().then((refreshed) => {
                if (channelRef.current !== channel) return;
                if (!refreshed) {
                  setStatus('error');
                  setLastError('Real-time authentication failed. Please sign in again.');
                  return;
                }
                void Promise.resolve(supabase.realtime.setAuth(refreshed.access_token)).then(() => {
                  if (channelRef.current === channel) {
                    setStatus('error');
                    setLastError(
                      errDetail ?? 'Unable to authorize private room channel.',
                    );
                  }
                });
              });
              return;
            }

            setStatus('error');
            setLastError(errDetail ?? 'Unable to join real-time room channel.');
            return;
          }

          if (subscribeStatus === 'CLOSED') {
            setStatus('disconnected');
          }
        });

        channelRef.current = channel;
      };

      const authResult = supabase.realtime.setAuth(token);
      if (authResult && typeof (authResult as Promise<void>).then === 'function') {
        void (authResult as Promise<void>)
          .catch(() => undefined)
          .finally(() => {
            subscribeChannel();
          });
      } else {
        subscribeChannel();
      }
    },
    [cleanupChannel, dispatchEnvelope],
  );

  // If user finishes signing in after RoomPage called joinRoom, join automatically
  useEffect(() => {
    if (
      !loading &&
      isAuthenticated &&
      accessToken &&
      presenceKey &&
      activeRoomCode &&
      !channelRef.current
    ) {
      joinRoom(activeRoomCode);
    }
  }, [loading, isAuthenticated, accessToken, presenceKey, activeRoomCode, joinRoom]);

  const leaveRoom = useCallback(
    (roomCode?: string) => {
      if (roomCode && channelRoomCodeRef.current) {
        if (roomCode.trim().toUpperCase() !== channelRoomCodeRef.current) {
          return;
        }
      }
      cleanupChannel();
      seenEventIdsRef.current.clear();
      setActiveRoomCode(null);
      setStatus('disconnected');
      setLastError(null);
    },
    [cleanupChannel],
  );

  const subscribeEvent = useCallback(
    <TPayload = unknown>(
      type: RealtimeEventType,
      listener: RealtimeEventListener<TPayload>,
    ) => {
      let set = listenersRef.current.get(type);
      if (!set) {
        set = new Set();
        listenersRef.current.set(type, set);
      }
      const typedListener = listener as RealtimeEventListener;
      set.add(typedListener);

      return () => {
        const current = listenersRef.current.get(type);
        if (!current) return;
        current.delete(typedListener);
        if (current.size === 0) {
          listenersRef.current.delete(type);
        }
      };
    },
    [],
  );

  const value = useMemo<RealtimeContextValue>(
    () => ({
      status,
      lastError,
      activeRoomCode,
      onlineCount,
      reconnectCount,
      joinRoom,
      leaveRoom,
      subscribeEvent,
    }),
    [
      status,
      lastError,
      activeRoomCode,
      onlineCount,
      reconnectCount,
      joinRoom,
      leaveRoom,
      subscribeEvent,
    ],
  );

  return (
    <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
  );
}
