import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, refreshSupabaseSession } from '../lib/supabase';
import { useAuth } from './AuthContext';
import type {
  RealtimeBroadcastEnvelope,
  RealtimeConnectionStatus,
  RealtimeEventListener,
  RealtimeEventType,
} from '../types';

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

export interface RealtimeContextValue {
  status: RealtimeConnectionStatus;
  lastError: string | null;
  onlineCount: number | null;
  reconnectCount: number;
  joinRoom: (roomCode: string) => void;
  leaveRoom: (roomCode?: string) => void;
  subscribeEvent: <TPayload = unknown>(
    type: RealtimeEventType,
    listener: RealtimeEventListener<TPayload>,
  ) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { session, user, appUser, isAuthenticated, loading } = useAuth();
  const accessToken = session?.access_token ?? null;
  const presenceKey = appUser?.id ?? user?.id ?? null;

  const [status, setStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [lastError, setLastError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [reconnectCount, setReconnectCount] = useState(0);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelRoomCodeRef = useRef<string | null>(null);
  const joinSeqRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptsRef = useRef(0);
  const hasSubscribedOnceRef = useRef(false);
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
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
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
    if (envelope.roomCode.trim().toUpperCase() !== currentRoom) {
      return;
    }
    const seen = seenEventIdsRef.current;
    if (seen.has(envelope.eventId)) return;
    if (seen.size >= MAX_SEEN_EVENT_IDS) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    seen.add(envelope.eventId);

    const listeners = listenersRef.current.get(envelope.type);
    if (!listeners) return;
    for (const fn of listeners) {
      fn(envelope);
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !accessToken) return;
    void supabase.realtime.setAuth(accessToken);
  }, [accessToken]);

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated || !accessToken) {
      cleanupChannel();
      seenEventIdsRef.current.clear();
      setStatus('disconnected');
      setLastError(null);
    }
  }, [loading, isAuthenticated, accessToken, cleanupChannel]);

  useEffect(() => () => cleanupChannel(), [cleanupChannel]);

  const joinRoom = useCallback(
    (rawRoomCode: string) => {
      const normalized = rawRoomCode.trim().toUpperCase();
      if (!normalized) return;

      const supabase = getSupabaseClient();
      const token = accessTokenRef.current;
      const key = presenceKeyRef.current;
      if (!supabase || !token || !key) {
        setStatus('disconnected');
        return;
      }

      if (channelRef.current && channelRoomCodeRef.current === normalized) {
        return;
      }

      cleanupChannel();
      seenEventIdsRef.current.clear();
      channelRoomCodeRef.current = normalized;
      setStatus('connecting');
      setLastError(null);

      const joinSeq = ++joinSeqRef.current;

      const subscribeChannel = () => {
        if (joinSeqRef.current !== joinSeq || channelRoomCodeRef.current !== normalized) {
          return;
        }
        const topic = `room:${normalized}`;
        const channel = supabase.channel(topic, {
          config: {
            private: true,
            presence: { key },
          },
        });

        for (const eventType of REALTIME_EVENTS) {
          channel.on('broadcast', { event: eventType }, (msg) => {
            const envelope = msg.payload as RealtimeBroadcastEnvelope | undefined;
            if (envelope) dispatchEnvelope(envelope);
          });
        }

        const updatePresence = () => {
          if (channelRef.current !== channel) return;
          setOnlineCount(Object.keys(channel.presenceState()).length);
        };
        channel.on('presence', { event: 'sync' }, updatePresence);
        channel.on('presence', { event: 'join' }, updatePresence);
        channel.on('presence', { event: 'leave' }, updatePresence);

        channel.subscribe((subscribeStatus, err) => {
          if (channelRef.current !== channel) return;
          if (subscribeStatus === 'SUBSCRIBED') {
            retryAttemptsRef.current = 0;
            setStatus('connected');
            setLastError(null);
            void channel
              .track({ userId: key, joinedAt: new Date().toISOString() })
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
            setLastError('Connection timed out. Retrying...');
            if (retryAttemptsRef.current < 5 && channelRoomCodeRef.current === normalized) {
              const attempt = ++retryAttemptsRef.current;
              if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
              retryTimerRef.current = setTimeout(() => {
                if (channelRoomCodeRef.current !== normalized) return;
                const old = channelRef.current;
                channelRef.current = null;
                if (old) void supabase.removeChannel(old).catch(() => undefined);
                subscribeChannel();
              }, Math.min(8000, 1500 * attempt));
            }
            return;
          }
          if (subscribeStatus === 'CHANNEL_ERROR') {
            setStatus('reconnecting');
            setLastError(err instanceof Error ? err.message : 'Unable to join room.');
            void refreshSupabaseSession().then((refreshed) => {
              if (refreshed) {
                accessTokenRef.current = refreshed.access_token;
                void supabase.realtime.setAuth(refreshed.access_token);
              }
              if (retryAttemptsRef.current < 5 && channelRoomCodeRef.current === normalized) {
                const attempt = ++retryAttemptsRef.current;
                if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
                retryTimerRef.current = setTimeout(() => {
                  if (channelRoomCodeRef.current !== normalized) return;
                  const old = channelRef.current;
                  channelRef.current = null;
                  if (old) void supabase.removeChannel(old).catch(() => undefined);
                  subscribeChannel();
                }, Math.min(8000, 1500 * attempt));
              } else {
                setStatus('error');
              }
            });
            return;
          }
          if (subscribeStatus === 'CLOSED') {
            setStatus('disconnected');
          }
        });

        channelRef.current = channel;
      };

      void Promise.resolve(supabase.realtime.setAuth(token))
        .catch(() => undefined)
        .finally(subscribeChannel);
    },
    [cleanupChannel, dispatchEnvelope],
  );

  const leaveRoom = useCallback(
    (roomCode?: string) => {
      if (roomCode && channelRoomCodeRef.current) {
        if (roomCode.trim().toUpperCase() !== channelRoomCodeRef.current) return;
      }
      cleanupChannel();
      seenEventIdsRef.current.clear();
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
      const typed = listener as RealtimeEventListener;
      set.add(typed);
      return () => {
        const current = listenersRef.current.get(type);
        if (!current) return;
        current.delete(typed);
        if (current.size === 0) listenersRef.current.delete(type);
      };
    },
    [],
  );

  const value = useMemo<RealtimeContextValue>(
    () => ({
      status,
      lastError,
      onlineCount,
      reconnectCount,
      joinRoom,
      leaveRoom,
      subscribeEvent,
    }),
    [status, lastError, onlineCount, reconnectCount, joinRoom, leaveRoom, subscribeEvent],
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used within RealtimeProvider');
  }
  return ctx;
}
