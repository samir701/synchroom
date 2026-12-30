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
import { Alert, AppState, StyleSheet, View } from 'react-native';
import {
  enterPipMode,
  isCurrentlyInPipMode,
  isPipSupported,
  setPipAutoEnterEnabled,
  subscribePipModeChanged,
} from '../../modules/syncroom-pip';
import {
  YouTubePlayerView,
  type YouTubePlayerHandle,
  type YTLocalState,
} from '../components/YouTubePlayerView';
import {
  addToRoomQueue,
  calculateExpectedPosition,
  clearRoomQueueApi,
  closeRoom,
  fetchRoomPlaybackState,
  fetchRoomQueue,
  generateCommandId,
  getRoomByCode,
  leaveRoomByCode,
  listRoomMembers,
  nextRoomPlaybackApi,
  pauseRoomPlaybackApi,
  playRoomPlaybackApi,
  removeFromRoomQueue,
  reorderRoomQueueApi,
  seekRoomPlaybackApi,
  type PlaybackCommandResult,
} from '../services/api';
import { colors } from '../theme';
import type {
  AuthoritativePlaybackState,
  LocalPlaybackDisplayStatus,
  QueueItem,
  QueueSnapshot,
  RoomMember,
  RoomSummary,
  YouTubeSearchResultItem,
} from '../types';
import { useAuth } from './AuthContext';
import { useRealtime } from './RealtimeContext';

export interface PlayerSlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ActiveSessionContextValue {
  room: RoomSummary | null;
  members: RoomMember[];
  queueItems: QueueItem[];
  authState: AuthoritativePlaybackState | null;
  localState: YTLocalState;
  displayStatus: LocalPlaybackDisplayStatus;
  playerReady: boolean;
  currentTime: number;
  duration: number;
  playbackError: string | null;
  playbackEnabled: boolean;
  isOwner: boolean;
  isInPipMode: boolean;
  pipSupported: boolean;
  enterPip: () => boolean;
  loadingRoom: boolean;
  roomError: string | null;
  queueBusy: boolean;
  realtimeStatus: ReturnType<typeof useRealtime>['status'];
  onlineCount: number | null;
  openRoom: (roomCode: string) => Promise<void>;
  leaveOrClearSession: (action: 'leave' | 'close') => Promise<void>;
  clearSession: () => void;
  setPlayerSlot: (rect: PlayerSlotRect | null) => void;
  togglePlay: () => Promise<void>;
  seekBy: (delta: number) => Promise<void>;
  skipNext: () => Promise<void>;
  selectTrack: (item: YouTubeSearchResultItem) => Promise<void>;
  syncNow: () => Promise<void>;
  addQueueItem: (item: YouTubeSearchResultItem) => Promise<boolean>;
  removeQueueItem: (itemId: string) => Promise<void>;
  moveQueueItem: (index: number, delta: -1 | 1) => Promise<void>;
  clearQueue: () => Promise<void>;
  setRoomClosedListener: (listener: (() => void) | null) => void;
}

const ActiveSessionContext = createContext<ActiveSessionContextValue | null>(null);

export function ActiveSessionProvider({ children }: { children: ReactNode }) {
  const { appUser, isAuthenticated } = useAuth();
  const {
    status: realtimeStatus,
    onlineCount,
    reconnectCount,
    joinRoom,
    leaveRoom,
    subscribeEvent,
  } = useRealtime();

  const playerRef = useRef<YouTubePlayerHandle | null>(null);
  const playerReadyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const currentTitleRef = useRef<string | null>(null);
  const currentChannelRef = useRef<string | null>(null);
  const latestStateRef = useRef<AuthoritativePlaybackState | null>(null);
  const clockOffsetRef = useRef(0);
  const lastEndedVersionRef = useRef<number | null>(null);
  const activeCodeRef = useRef<string | null>(null);
  const isOwnerRef = useRef(false);
  const playbackEnabledRef = useRef(false);
  const currentTimeRef = useRef(0);
  const localStateRef = useRef<YTLocalState>('UNSTARTED');
  const lastProgrammaticCmdAtRef = useRef(0);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const commandInFlightRef = useRef(false);
  const queuedPlayActionRef = useRef<'PLAYING' | 'PAUSED' | null>(null);
  const onRoomClosedRef = useRef<(() => void) | null>(null);

  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [authState, setAuthState] = useState<AuthoritativePlaybackState | null>(null);
  const [localState, setLocalState] = useState<YTLocalState>('UNSTARTED');
  const [playerReady, setPlayerReady] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playbackEnabled, setPlaybackEnabled] = useState(false);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [playerSlot, setPlayerSlotState] = useState<PlayerSlotRect | null>(null);
  const [isInPipMode, setIsInPipMode] = useState<boolean>(() => isCurrentlyInPipMode());
  const pipSupported = useMemo(() => isPipSupported(), []);
  const isInPipModeRef = useRef(isInPipMode);
  isInPipModeRef.current = isInPipMode;

  const isOwner = room?.isOwner ?? false;
  isOwnerRef.current = isOwner;
  playbackEnabledRef.current = playbackEnabled;
  currentTimeRef.current = currentTime;

  const setPlayerSlot = useCallback((rect: PlayerSlotRect | null) => {
    setPlayerSlotState((prev) => {
      if (!rect && !prev) return prev;
      if (
        rect &&
        prev &&
        Math.abs(prev.x - rect.x) < 1 &&
        Math.abs(prev.y - rect.y) < 1 &&
        Math.abs(prev.width - rect.width) < 1 &&
        Math.abs(prev.height - rect.height) < 1
      ) {
        return prev;
      }
      return rect;
    });
  }, []);

  const setRoomClosedListener = useCallback((listener: (() => void) | null) => {
    onRoomClosedRef.current = listener;
  }, []);

  const clearSession = useCallback(() => {
    const prevCode = activeCodeRef.current;
    if (prevCode) leaveRoom(prevCode);
    activeCodeRef.current = null;
    playerReadyRef.current = false;
    loadedVideoIdRef.current = null;
    latestStateRef.current = null;
    lastEndedVersionRef.current = null;
    clockOffsetRef.current = 0;
    localStateRef.current = 'UNSTARTED';
    commandInFlightRef.current = false;
    queuedPlayActionRef.current = null;
    lastProgrammaticCmdAtRef.current = 0;

    setRoom(null);
    setMembers([]);
    setQueueItems([]);
    setAuthState(null);
    setLocalState('UNSTARTED');
    setPlayerReady(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(null);
    setPlaybackEnabled(false);
    setRoomError(null);
    setPlayerSlotState(null);
  }, [leaveRoom]);

  // Reset cleanly on sign-out
  useEffect(() => {
    if (!isAuthenticated) {
      clearSession();
    }
  }, [isAuthenticated, clearSession]);

  const applyQueueSnapshot = useCallback(
    (snapshot: QueueSnapshot) => {
      const activeCode = activeCodeRef.current;
      if (!activeCode || snapshot.roomCode.toUpperCase() !== activeCode.toUpperCase()) return;
      const myUsername = appUser?.profile?.username?.toLowerCase();
      const sorted = [...snapshot.items]
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          ...item,
          canRemove:
            isOwnerRef.current ||
            (Boolean(myUsername) && item.addedBy.username.toLowerCase() === myUsername),
        }));
      setQueueItems(sorted);
    },
    [appUser?.profile?.username],
  );

  const applyPlaybackState = useCallback(
    (incoming: AuthoritativePlaybackState, force = false) => {
      const activeCode = activeCodeRef.current;
      if (!activeCode || incoming.roomCode.toUpperCase() !== activeCode.toUpperCase()) return;
      // If user already tapped a newer opposite play/pause while an older command is in flight,
      // absorb the server version without reverting their local player back.
      if (
        commandInFlightRef.current &&
        queuedPlayActionRef.current &&
        incoming.status !== queuedPlayActionRef.current
      ) {
        if (latestStateRef.current) {
          latestStateRef.current = {
            ...latestStateRef.current,
            version: Math.max(latestStateRef.current.version, incoming.version),
          };
        }
        return;
      }
      if (
        latestStateRef.current &&
        (incoming.version < latestStateRef.current.version ||
          (incoming.version === latestStateRef.current.version && !force))
      ) {
        // Even on same version, re-align player if local playback state drifted from authoritative state
        if (
          incoming.videoId &&
          playerReadyRef.current &&
          incoming.videoId === loadedVideoIdRef.current &&
          Date.now() - lastProgrammaticCmdAtRef.current > 1200
        ) {
          const canPlayNow = isOwnerRef.current || playbackEnabledRef.current;
          if (
            (incoming.status === 'PAUSED' || incoming.status === 'ENDED') &&
            localStateRef.current === 'PLAYING'
          ) {
            lastProgrammaticCmdAtRef.current = Date.now();
            playerRef.current?.pause();
          } else if (
            incoming.status === 'PLAYING' &&
            canPlayNow &&
            (localStateRef.current === 'PAUSED' || localStateRef.current === 'CUED')
          ) {
            lastProgrammaticCmdAtRef.current = Date.now();
            playerRef.current?.play();
          }
        }
        return;
      }
      if (typeof incoming.serverNow === 'number') {
        clockOffsetRef.current = incoming.serverNow - Date.now();
      }
      latestStateRef.current = incoming;
      setAuthState(incoming);
      setPlaybackError(null);

      if (!incoming.videoId) return;

      const expectedPos = calculateExpectedPosition(
        incoming,
        Date.now(),
        clockOffsetRef.current,
      );
      const canPlay = isOwnerRef.current || playbackEnabledRef.current;

      // Always forward loadVideo to YouTubePlayerView even if not ready yet — its RN-side queue
      // guarantees the song loads the instant the WebView finishes initializing.
      if (!playerReadyRef.current) {
        playerRef.current?.loadVideo(incoming.videoId, {
          autoplay: incoming.status === 'PLAYING' && canPlay,
          startSeconds: expectedPos,
        });
        return;
      }

      if (incoming.videoId !== loadedVideoIdRef.current) {
        loadedVideoIdRef.current = incoming.videoId;
        currentTitleRef.current = incoming.title ?? null;
        currentChannelRef.current = incoming.channelTitle ?? null;
        lastEndedVersionRef.current = null;
        lastProgrammaticCmdAtRef.current = Date.now();
        playerRef.current?.loadVideo(incoming.videoId, {
          autoplay: incoming.status === 'PLAYING' && canPlay,
          startSeconds: expectedPos,
        });
        return;
      }

      if (incoming.status === 'PAUSED' || incoming.status === 'ENDED') {
        lastProgrammaticCmdAtRef.current = Date.now();
        playerRef.current?.pause();
        if (Math.abs(currentTimeRef.current - expectedPos) >= 0.6) {
          playerRef.current?.seekTo(expectedPos);
        }
      } else if (incoming.status === 'PLAYING') {
        lastProgrammaticCmdAtRef.current = Date.now();
        if (Math.abs(currentTimeRef.current - expectedPos) >= 2.0) {
          playerRef.current?.seekTo(expectedPos);
        }
        if (canPlay) playerRef.current?.play();
      }
    },
    [],
  );

  const openRoom = useCallback(
    async (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!normalized) return;

      // Already live in this exact room — keep playback uninterrupted!
      if (activeCodeRef.current === normalized && room?.code.toUpperCase() === normalized) {
        return;
      }

      // Switching rooms: cleanly detach previous room first
      if (activeCodeRef.current && activeCodeRef.current !== normalized) {
        leaveRoom(activeCodeRef.current);
        loadedVideoIdRef.current = null;
        latestStateRef.current = null;
        lastEndedVersionRef.current = null;
        setAuthState(null);
        setQueueItems([]);
        setMembers([]);
        setCurrentTime(0);
        setDuration(0);
      }

      activeCodeRef.current = normalized;
      setLoadingRoom(true);
      setRoomError(null);
      try {
        const sentAt = Date.now();
        const [roomData, memberData, queueData, playbackData] = await Promise.all([
          getRoomByCode(normalized),
          listRoomMembers(normalized),
          fetchRoomQueue(normalized),
          fetchRoomPlaybackState(normalized),
        ]);
        if (activeCodeRef.current !== normalized) return;

        const receivedAt = Date.now();
        if (typeof playbackData.serverNow === 'number' && receivedAt - sentAt < 3000) {
          clockOffsetRef.current = playbackData.serverNow - (sentAt + receivedAt) / 2;
        }
        setRoom(roomData);
        isOwnerRef.current = roomData.isOwner;
        if (roomData.isOwner) {
          setPlaybackEnabled(true);
          playbackEnabledRef.current = true;
        }
        setMembers(memberData);
        applyQueueSnapshot(queueData);
        applyPlaybackState(playbackData, true);
      } catch (err) {
        if (activeCodeRef.current === normalized) {
          setRoomError(err instanceof Error ? err.message : 'Unable to load room.');
        }
      } finally {
        if (activeCodeRef.current === normalized) {
          setLoadingRoom(false);
        }
      }
    },
    [room?.code, leaveRoom, applyQueueSnapshot, applyPlaybackState],
  );

  // Persistent Realtime subscription for the active room (survives back-to-dashboard!)
  useEffect(() => {
    const activeCode = room?.code;
    if (!activeCode) return;
    joinRoom(activeCode);

    const unsubs = [
      subscribeEvent<{ item: QueueItem; queue: QueueSnapshot }>('queue:item-added', (e) =>
        applyQueueSnapshot(e.payload.queue),
      ),
      subscribeEvent<{ removedItemId: string; queue: QueueSnapshot }>('queue:item-removed', (e) =>
        applyQueueSnapshot(e.payload.queue),
      ),
      subscribeEvent<QueueSnapshot>('queue:reordered', (e) => applyQueueSnapshot(e.payload)),
      subscribeEvent<QueueSnapshot>('queue:cleared', (e) => applyQueueSnapshot(e.payload)),
      subscribeEvent<{ nextItem: QueueItem | null; queue: QueueSnapshot }>(
        'queue:next-changed',
        (e) => applyQueueSnapshot(e.payload.queue),
      ),
      subscribeEvent<AuthoritativePlaybackState>('playback:state', (e) =>
        applyPlaybackState(e.payload),
      ),
      subscribeEvent<AuthoritativePlaybackState>('playback:started', (e) =>
        applyPlaybackState(e.payload),
      ),
      subscribeEvent<AuthoritativePlaybackState>('playback:paused', (e) =>
        applyPlaybackState(e.payload),
      ),
      subscribeEvent<AuthoritativePlaybackState>('playback:seeked', (e) =>
        applyPlaybackState(e.payload),
      ),
      subscribeEvent<AuthoritativePlaybackState>('playback:track-changed', (e) =>
        applyPlaybackState(e.payload),
      ),
      subscribeEvent('room:closed', () => {
        clearSession();
        Alert.alert('Room Closed', 'This room was closed by the owner.');
        onRoomClosedRef.current?.();
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [room?.code, joinRoom, subscribeEvent, applyQueueSnapshot, applyPlaybackState, clearSession]);

  // Re-fetch on reconnect
  useEffect(() => {
    if (reconnectCount === 0 || !room?.code) return;
    void Promise.all([fetchRoomQueue(room.code), fetchRoomPlaybackState(room.code)])
      .then(([q, p]) => {
        applyQueueSnapshot(q);
        applyPlaybackState(p, true);
      })
      .catch(() => undefined);
  }, [reconnectCount, room?.code, applyQueueSnapshot, applyPlaybackState]);

  // Subscribe to native Android PiP mode changes
  useEffect(() => {
    return subscribePipModeChanged((inPip) => {
      setIsInPipMode(inPip);
    });
  }, []);

  // Automatically enable Android 12+ auto-PiP (and Android 8-11 leave-hint PiP)
  // whenever a room track is actively playing.
  useEffect(() => {
    const shouldAutoEnter = Boolean(room && authState?.videoId && authState.status === 'PLAYING');
    setPipAutoEnterEnabled(shouldAutoEnter);
    return () => {
      setPipAutoEnterEnabled(false);
    };
  }, [room, authState?.videoId, authState?.status]);

  const enterPip = useCallback((): boolean => {
    if (!room) return false;
    return enterPipMode();
  }, [room]);

  // Track AppState so background OS suspension never triggers a false room pause,
  // and automatically resync playback + queue when returning to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      // Don't interrupt/seek unnecessarily when simply expanding back from active PiP
      if (isInPipModeRef.current) return;

      if (prevState !== 'active' && nextState === 'active') {
        const activeCode = activeCodeRef.current;
        if (!activeCode) return;
        const sentAt = Date.now();
        void Promise.all([
          fetchRoomQueue(activeCode),
          fetchRoomPlaybackState(activeCode),
        ])
          .then(([q, p]) => {
            const receivedAt = Date.now();
            if (typeof p.serverNow === 'number' && receivedAt - sentAt < 3000) {
              clockOffsetRef.current = p.serverNow - (sentAt + receivedAt) / 2;
            }
            applyQueueSnapshot(q);
            applyPlaybackState(p, true);
          })
          .catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, [applyQueueSnapshot, applyPlaybackState]);

  // Fallback catch-up poll only when Realtime isn't healthy or playback is stuck syncing
  useEffect(() => {
    const activeCode = room?.code;
    if (!activeCode) return;
    if (realtimeStatus === 'connected' && (!authState?.videoId || localState === authState.status)) {
      return;
    }
    const timer = setInterval(() => {
      void fetchRoomPlaybackState(activeCode)
        .then((fresh) => {
          applyPlaybackState(fresh, false);
        })
        .catch(() => undefined);
    }, realtimeStatus === 'connected' ? 5000 : 3500);
    return () => clearInterval(timer);
  }, [room?.code, realtimeStatus, authState?.videoId, authState?.status, localState, applyPlaybackState]);

  const handlePlayerReady = useCallback(() => {
    playerReadyRef.current = true;
    // Clear loadedVideoIdRef so the authoritative current track is guaranteed to load into this ready player
    loadedVideoIdRef.current = null;
    setPlayerReady(true);
    if (latestStateRef.current) {
      applyPlaybackState(latestStateRef.current, true);
    }
  }, [applyPlaybackState]);

  const handlePlayerReset = useCallback(() => {
    playerReadyRef.current = false;
    loadedVideoIdRef.current = null;
    setPlayerReady(false);
  }, []);

  const handleNeedsReload = useCallback(() => {
    loadedVideoIdRef.current = null;
    if (latestStateRef.current?.videoId) {
      applyPlaybackState(latestStateRef.current, true);
    }
  }, [applyPlaybackState]);

  const flushPlayPauseAction = useCallback(
    async (desired: 'PLAYING' | 'PAUSED', posSeconds?: number) => {
      const code = activeCodeRef.current;
      if (!code || !isOwnerRef.current || !latestStateRef.current) return;

      // Apply immediately to local player + UI for instant zero-lag feedback
      const targetPos = Number.isFinite(posSeconds) ? (posSeconds as number) : currentTimeRef.current;
      const current = latestStateRef.current;
      lastProgrammaticCmdAtRef.current = Date.now();
      if (desired === 'PAUSED') {
        playerRef.current?.pause();
      } else if (current.videoId && loadedVideoIdRef.current !== current.videoId) {
        if (playerReadyRef.current) loadedVideoIdRef.current = current.videoId;
        playerRef.current?.loadVideo(current.videoId, {
          autoplay: true,
          startSeconds: targetPos,
        });
      } else {
        playerRef.current?.play();
      }

      const optimistic: AuthoritativePlaybackState = {
        ...latestStateRef.current,
        status: desired,
        positionSeconds: targetPos,
        computedPositionSeconds: targetPos,
        serverTimestamp: Date.now() + clockOffsetRef.current,
      };
      latestStateRef.current = optimistic;
      setAuthState(optimistic);
      setPlaybackError(null);

      // Serialize rapid Play/Pause taps so expectedVersion never conflicts with HTTP 409
      if (commandInFlightRef.current) {
        queuedPlayActionRef.current = desired;
        return;
      }

      commandInFlightRef.current = true;
      let nextAction: 'PLAYING' | 'PAUSED' | null = desired;
      try {
        while (nextAction) {
          const actionToSend = nextAction;
          queuedPlayActionRef.current = null;
          const ver: number | undefined = latestStateRef.current?.version;
          const sendPos = currentTimeRef.current;
          const res: PlaybackCommandResult =
            actionToSend === 'PAUSED'
              ? await pauseRoomPlaybackApi(code, {
                  positionSeconds: sendPos,
                  commandId: generateCommandId(),
                  expectedVersion: ver,
                })
              : await playRoomPlaybackApi(code, {
                  positionSeconds: sendPos,
                  commandId: generateCommandId(),
                  expectedVersion: ver,
                });

          // Only apply server state if user didn't already queue a newer opposite toggle
          if (!queuedPlayActionRef.current) {
            applyPlaybackState(res.state, res.conflict);
          } else if (latestStateRef.current) {
            latestStateRef.current = {
              ...latestStateRef.current,
              version: Math.max(latestStateRef.current.version, res.state.version),
            };
          }
          nextAction = queuedPlayActionRef.current;
        }
      } catch (err) {
        setPlaybackError(err instanceof Error ? err.message : 'Playback command failed.');
        // Reconcile cleanly back to authoritative server state on failure
        void fetchRoomPlaybackState(code)
          .then((fresh) => applyPlaybackState(fresh, true))
          .catch(() => undefined);
      } finally {
        commandInFlightRef.current = false;
      }
    },
    [applyPlaybackState],
  );

  const handleStateChange = useCallback(
    (next: YTLocalState, time: number, dur: number) => {
      localStateRef.current = next;
      setLocalState(next);
      if (Number.isFinite(time) && time >= 0) {
        currentTimeRef.current = time;
        setCurrentTime(time);
      }
      if (Number.isFinite(dur) && dur > 0) setDuration(dur);

      const activeCode = activeCodeRef.current;
      const current = latestStateRef.current;

      // Owner auto-advances when the song genuinely finishes
      if (
        activeCode &&
        isOwnerRef.current &&
        next === 'ENDED' &&
        current &&
        current.status === 'PLAYING' &&
        dur > 0 &&
        time >= dur - 2.0 &&
        lastEndedVersionRef.current !== current.version
      ) {
        lastEndedVersionRef.current = current.version;
        void nextRoomPlaybackApi(activeCode, {
          reason: 'ended',
          commandId: generateCommandId(),
          expectedVersion: current.version,
        })
          .then((res) => applyPlaybackState(res.state, res.conflict))
          .catch(() => undefined);
        return;
      }

      // If the owner tapped play/pause directly inside the YouTube iframe UI (while app is foregrounded),
      // sync it to the room. Ignore OS-initiated pauses triggered when minimizing the app.
      if (
        activeCode &&
        isOwnerRef.current &&
        appStateRef.current === 'active' &&
        current &&
        current.videoId &&
        Date.now() - lastProgrammaticCmdAtRef.current > 1200 &&
        !commandInFlightRef.current
      ) {
        if (next === 'PAUSED' && current.status === 'PLAYING') {
          void flushPlayPauseAction('PAUSED', time);
        } else if (next === 'PLAYING' && current.status === 'PAUSED') {
          void flushPlayPauseAction('PLAYING', time);
        }
      }
    },
    [applyPlaybackState, flushPlayPauseAction],
  );

  const syncNow = useCallback(async () => {
    const code = activeCodeRef.current;
    if (!code) return;
    setPlaybackEnabled(true);
    playbackEnabledRef.current = true;
    try {
      const sentAt = Date.now();
      const fetched = await fetchRoomPlaybackState(code);
      const receivedAt = Date.now();
      if (typeof fetched.serverNow === 'number' && receivedAt - sentAt < 3000) {
        clockOffsetRef.current = fetched.serverNow - (sentAt + receivedAt) / 2;
      }
      applyPlaybackState(fetched, true);
    } catch (err) {
      setPlaybackError(err instanceof Error ? err.message : 'Sync failed.');
    }
  }, [applyPlaybackState]);

  const togglePlay = useCallback(async () => {
    if (!isOwnerRef.current || !latestStateRef.current) return;
    const nextDesired: 'PLAYING' | 'PAUSED' =
      latestStateRef.current.status === 'PLAYING' ? 'PAUSED' : 'PLAYING';
    await flushPlayPauseAction(nextDesired);
  }, [flushPlayPauseAction]);

  const seekBy = useCallback(
    async (delta: number) => {
      const code = activeCodeRef.current;
      if (!code || !isOwnerRef.current || !latestStateRef.current) return;
      const target = Math.max(
        0,
        Math.min(duration > 0 ? duration : 9999, currentTimeRef.current + delta),
      );
      playerRef.current?.seekTo(target);
      try {
        const res = await seekRoomPlaybackApi(code, {
          positionSeconds: target,
          commandId: generateCommandId(),
          expectedVersion: latestStateRef.current.version,
        });
        applyPlaybackState(res.state, res.conflict);
      } catch (err) {
        setPlaybackError(err instanceof Error ? err.message : 'Seek failed.');
      }
    },
    [duration, applyPlaybackState],
  );

  const skipNext = useCallback(async () => {
    const code = activeCodeRef.current;
    if (!code || !isOwnerRef.current) return;
    try {
      const res = await nextRoomPlaybackApi(code, {
        reason: 'manual',
        commandId: generateCommandId(),
        expectedVersion: latestStateRef.current?.version,
      });
      applyPlaybackState(res.state, res.conflict);
    } catch (err) {
      setPlaybackError(err instanceof Error ? err.message : 'Unable to skip track.');
    }
  }, [applyPlaybackState]);

  const selectTrack = useCallback(
    async (item: YouTubeSearchResultItem) => {
      const code = activeCodeRef.current;
      if (!code) return;
      if (!isOwnerRef.current) {
        Alert.alert('Host Only', 'Only the room owner can start a song directly. Tap Queue to add it!');
        return;
      }
      // Only mark loadedVideoIdRef once the WebView player is genuinely ready;
      // otherwise YouTubePlayerView queues the load and handlePlayerReady flushes it.
      if (playerReadyRef.current) {
        loadedVideoIdRef.current = item.videoId;
      } else {
        loadedVideoIdRef.current = null;
      }
      currentTitleRef.current = item.title;
      currentChannelRef.current = item.channelTitle;
      lastEndedVersionRef.current = null;
      lastProgrammaticCmdAtRef.current = Date.now();

      const optimisticTrack: AuthoritativePlaybackState = {
        roomCode: code,
        videoId: item.videoId,
        queueItemId: null,
        title: item.title,
        channelTitle: item.channelTitle,
        status: 'PLAYING',
        positionSeconds: 0,
        computedPositionSeconds: 0,
        serverTimestamp: Date.now() + clockOffsetRef.current,
        version: latestStateRef.current?.version ?? 0,
        lastCommandId: null,
      };
      latestStateRef.current = optimisticTrack;
      setAuthState(optimisticTrack);
      setCurrentTime(0);
      setDuration(item.durationSeconds ?? 0);
      setPlaybackError(null);

      playerRef.current?.loadVideo(item.videoId, { autoplay: true, startSeconds: 0 });
      try {
        const res = await playRoomPlaybackApi(code, {
          videoId: item.videoId,
          title: item.title,
          channelTitle: item.channelTitle,
          positionSeconds: 0,
          commandId: generateCommandId(),
          expectedVersion: latestStateRef.current?.version,
        });
        applyPlaybackState(res.state, res.conflict);
      } catch (err) {
        setPlaybackError(err instanceof Error ? err.message : 'Unable to load track.');
      }
    },
    [applyPlaybackState],
  );

  const addQueueItem = useCallback(
    async (item: YouTubeSearchResultItem): Promise<boolean> => {
      const code = activeCodeRef.current;
      if (!code) return false;
      setQueueBusy(true);
      try {
        const res = await addToRoomQueue(code, {
          videoId: item.videoId,
          title: item.title,
          channelTitle: item.channelTitle,
          thumbnailUrl: item.thumbnailUrl,
          durationSeconds: item.durationSeconds,
        });
        applyQueueSnapshot(res.queue);
        return true;
      } catch (err) {
        Alert.alert('Queue Error', err instanceof Error ? err.message : 'Unable to add song.');
        return false;
      } finally {
        setQueueBusy(false);
      }
    },
    [applyQueueSnapshot],
  );

  const removeQueueItem = useCallback(
    async (itemId: string) => {
      const code = activeCodeRef.current;
      if (!code) return;
      setQueueBusy(true);
      try {
        const res = await removeFromRoomQueue(code, itemId);
        applyQueueSnapshot(res.queue);
      } catch (err) {
        Alert.alert('Queue Error', err instanceof Error ? err.message : 'Unable to remove.');
      } finally {
        setQueueBusy(false);
      }
    },
    [applyQueueSnapshot],
  );

  const moveQueueItem = useCallback(
    async (index: number, delta: -1 | 1) => {
      const code = activeCodeRef.current;
      if (!code) return;
      const target = index + delta;
      if (target < 0 || target >= queueItems.length) return;
      const nextOrder = queueItems.map((i) => i.id);
      const [moved] = nextOrder.splice(index, 1);
      if (!moved) return;
      nextOrder.splice(target, 0, moved);
      setQueueBusy(true);
      try {
        const snapshot = await reorderRoomQueueApi(code, nextOrder);
        applyQueueSnapshot(snapshot);
      } catch (err) {
        Alert.alert('Reorder Error', err instanceof Error ? err.message : 'Unable to reorder.');
      } finally {
        setQueueBusy(false);
      }
    },
    [queueItems, applyQueueSnapshot],
  );

  const clearQueue = useCallback(async () => {
    const code = activeCodeRef.current;
    if (!code) return;
    await clearRoomQueueApi(code).then(applyQueueSnapshot).catch(() => undefined);
  }, [applyQueueSnapshot]);

  const leaveOrClearSession = useCallback(
    async (action: 'leave' | 'close') => {
      const code = activeCodeRef.current;
      if (!code) return;
      if (action === 'close') await closeRoom(code);
      else await leaveRoomByCode(code);
      clearSession();
    },
    [clearSession],
  );

  const displayStatus = useMemo<LocalPlaybackDisplayStatus>(() => {
    if (playbackError) return 'ERROR';
    if (!authState?.videoId) return 'IDLE';
    if (!playerReady) return 'WAITING_FOR_PLAYER';
    if (authState.status === 'PAUSED') return 'PAUSED';
    if (authState.status === 'ENDED') return 'ENDED';
    if (localState === 'BUFFERING') return 'BUFFERING';
    if (localState === 'PLAYING') return 'PLAYING';
    if (!isOwner && !playbackEnabled) return 'AUTOPLAY_BLOCKED';
    return 'SYNCING';
  }, [playbackError, authState, playerReady, localState, isOwner, playbackEnabled]);

  const value = useMemo<ActiveSessionContextValue>(
    () => ({
      room,
      members,
      queueItems,
      authState,
      localState,
      displayStatus,
      playerReady,
      currentTime,
      duration,
      playbackError,
      playbackEnabled,
      isOwner,
      isInPipMode,
      pipSupported,
      enterPip,
      loadingRoom,
      roomError,
      queueBusy,
      realtimeStatus,
      onlineCount,
      openRoom,
      leaveOrClearSession,
      clearSession,
      setPlayerSlot,
      togglePlay,
      seekBy,
      skipNext,
      selectTrack,
      syncNow,
      addQueueItem,
      removeQueueItem,
      moveQueueItem,
      clearQueue,
      setRoomClosedListener,
    }),
    [
      room,
      members,
      queueItems,
      authState,
      localState,
      displayStatus,
      playerReady,
      currentTime,
      duration,
      playbackError,
      playbackEnabled,
      isOwner,
      isInPipMode,
      pipSupported,
      enterPip,
      loadingRoom,
      roomError,
      queueBusy,
      realtimeStatus,
      onlineCount,
      openRoom,
      leaveOrClearSession,
      clearSession,
      setPlayerSlot,
      togglePlay,
      seekBy,
      skipNext,
      selectTrack,
      syncNow,
      addQueueItem,
      removeQueueItem,
      moveQueueItem,
      clearQueue,
      setRoomClosedListener,
    ],
  );

  return (
    <ActiveSessionContext.Provider value={value}>
      {children}

      {/* Single persistent YouTube WebView: full window in PiP, visible slot in Room, 1x1 hidden elsewhere */}
      {room ? (
        <View
          pointerEvents={isInPipMode || playerSlot ? 'auto' : 'none'}
          style={
            isInPipMode
              ? styles.pipFullscreenSlot
              : playerSlot
                ? [
                    styles.visibleSlot,
                    {
                      top: playerSlot.y,
                      left: playerSlot.x,
                      width: playerSlot.width,
                      height: playerSlot.height,
                    },
                  ]
                : styles.hiddenKeepAlive
          }
        >
          <YouTubePlayerView
            ref={playerRef}
            fullscreen={isInPipMode}
            onReady={handlePlayerReady}
            onReset={handlePlayerReset}
            onNeedsReload={handleNeedsReload}
            onStateChange={handleStateChange}
            onProgress={(t, d) => {
              setCurrentTime(t);
              if (d > 0) setDuration(d);
            }}
            onError={(code) => setPlaybackError(`YouTube player error (${code}).`)}
          />
        </View>
      ) : null}
    </ActiveSessionContext.Provider>
  );
}

export function useActiveSession(): ActiveSessionContextValue {
  const ctx = useContext(ActiveSessionContext);
  if (!ctx) throw new Error('useActiveSession must be used within ActiveSessionProvider');
  return ctx;
}

const styles = StyleSheet.create({
  pipFullscreenSlot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  visibleSlot: {
    position: 'absolute',
    zIndex: 30,
    borderRadius: 22,
    padding: 3,
    backgroundColor: 'rgba(124, 92, 255, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
    overflow: 'hidden',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  hiddenKeepAlive: {
    position: 'absolute',
    width: 1,
    height: 1,
    left: -10,
    bottom: -10,
    opacity: 0.01,
    overflow: 'hidden',
  },
});
