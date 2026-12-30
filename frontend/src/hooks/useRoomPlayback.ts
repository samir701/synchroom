import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeContextValue } from '@/contexts/RealtimeContext';
import type { UseYouTubePlayerReturn } from '@/hooks/useYouTubePlayer';
import {
  fetchRoomPlaybackState,
  nextRoomPlaybackApi,
  pauseRoomPlaybackApi,
  playRoomPlaybackApi,
  seekRoomPlaybackApi,
} from '@/services/playbackApi';
import type {
  AuthoritativePlaybackState,
  LocalPlaybackDisplayStatus,
} from '@/types/playback.types';
import {
  calculateExpectedPosition,
  classifyPlaybackDrift,
  generateCommandId,
} from '@/utils/playbackSync';

const DRIFT_CHECK_INTERVAL_MS = 5000;
const REAL_END_TOLERANCE_SECONDS = 2.0;
const AUTOPLAY_NUDGE_DELAY_MS = 1000;
const AUTOPLAY_BLOCK_CHECK_DELAY_MS = 2500;
const SESSION_AUTH_STORAGE_KEY = 'syncroom:playback-authorized';

function readSessionPlaybackAuthorized(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_AUTH_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionPlaybackAuthorized(): void {
  try {
    window.sessionStorage.setItem(SESSION_AUTH_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

interface UseRoomPlaybackOptions {
  roomCode: string | null;
  subscribeEvent?: RealtimeContextValue['subscribeEvent'];
  reconnectCount?: number;
  isOwner: boolean;
  player: UseYouTubePlayerReturn;
}

function logSyncDebug(event: string, data?: Record<string, unknown>): void {
  if (import.meta.env.DEV) {
    console.debug(`[SyncRoom:PlaybackSync] ${event}`, data ?? {});
  }
}

export function useRoomPlayback({
  roomCode,
  subscribeEvent,
  reconnectCount = 0,
  isOwner,
  player,
}: UseRoomPlaybackOptions) {
  const [state, setState] = useState<AuthoritativePlaybackState | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isPlaybackEnabled, setIsPlaybackEnabled] = useState<boolean>(
    () => isOwner || readSessionPlaybackAuthorized(),
  );
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  // Owners control playback via direct user interactions, so treat them as enabled
  useEffect(() => {
    if (isOwner) {
      setIsPlaybackEnabled(true);
      setAutoplayBlocked(false);
    }
  }, [isOwner]);

  // Keep latest player & auth flags in refs so Realtime listeners remain stable
  const playerRef = useRef<UseYouTubePlayerReturn>(player);
  playerRef.current = player;

  const isPlaybackEnabledRef = useRef(isPlaybackEnabled);
  isPlaybackEnabledRef.current = isPlaybackEnabled;

  const isOwnerRef = useRef(isOwner);
  isOwnerRef.current = isOwner;

  const serverClockOffsetRef = useRef(0);
  const latestStateRef = useRef<AuthoritativePlaybackState | null>(null);
  const pendingStateRef = useRef<AuthoritativePlaybackState | null>(null);
  const lastAppliedCommandRef = useRef<{
    version: number;
    videoId: string | null;
    status: string;
    instanceId: number;
  } | null>(null);
  const lastEndedVersionRef = useRef<number | null>(null);
  const lastDriftCorrectionAtRef = useRef(0);
  const applyingRemoteRef = useRef(false);
  const lastProgrammaticCmdAtRef = useRef(0);
  const commandInFlightRef = useRef(false);
  const queuedPlayActionRef = useRef<'PLAYING' | 'PAUSED' | null>(null);

  const recordClockOffsetSample = useCallback(
    (serverNow: number | undefined, sentAt: number, receivedAt: number) => {
      if (typeof serverNow === 'number' && receivedAt - sentAt < 3000) {
        const sampleOffset = serverNow - (sentAt + receivedAt) / 2;
        serverClockOffsetRef.current =
          serverClockOffsetRef.current === 0
            ? sampleOffset
            : serverClockOffsetRef.current * 0.75 + sampleOffset * 0.25;
      }
    },
    [],
  );

  const applyAuthoritativeState = useCallback(
    (incoming: AuthoritativePlaybackState, sourceEvent = 'unknown') => {
      if (!roomCode || incoming.roomCode.toUpperCase() !== roomCode.toUpperCase()) {
        return;
      }

      const forceApply =
        sourceEvent === 'player-became-ready' ||
        sourceEvent === 'manual-sync' ||
        sourceEvent === 'conflict-sync' ||
        sourceEvent === 'enable-playback';

      // If owner already tapped a newer opposite play/pause while an older command is in flight,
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

      // Reject strictly older revisions so out-of-order packets never revert UI
      if (
        latestStateRef.current &&
        (incoming.version < latestStateRef.current.version ||
          (incoming.version === latestStateRef.current.version && !forceApply))
      ) {
        // On equal version, still re-align the local YouTube player if it drifted out of sync
        const activePlayerCheck = playerRef.current;
        if (
          incoming.version === latestStateRef.current.version &&
          incoming.videoId &&
          activePlayerCheck.isReady &&
          (activePlayerCheck.getLoadedVideoId?.() ?? activePlayerCheck.videoId) ===
            incoming.videoId &&
          Date.now() - lastProgrammaticCmdAtRef.current > 1200
        ) {
          const canPlayNow = isOwnerRef.current || isPlaybackEnabledRef.current;
          if (
            (incoming.status === 'PAUSED' || incoming.status === 'ENDED') &&
            activePlayerCheck.playbackState === 'PLAYING'
          ) {
            lastProgrammaticCmdAtRef.current = Date.now();
            activePlayerCheck.pause();
          } else if (
            incoming.status === 'PLAYING' &&
            canPlayNow &&
            (activePlayerCheck.playbackState === 'PAUSED' ||
              activePlayerCheck.playbackState === 'CUED')
          ) {
            lastProgrammaticCmdAtRef.current = Date.now();
            activePlayerCheck.play();
          }
        }
        logSyncDebug('ignored stale revision', {
          roomCode,
          sourceEvent,
          incomingVersion: incoming.version,
          currentVersion: latestStateRef.current.version,
        });
        return;
      }

      const activePlayer = playerRef.current;
      const instanceId = activePlayer.getPlayerInstanceId?.() ?? 0;
      const receivedAt = Date.now();

      latestStateRef.current = incoming;
      setState(incoming);
      setSyncError(null);

      // Deduplicate identical command applied to the same player instance
      const last = lastAppliedCommandRef.current;
      if (
        !forceApply &&
        last &&
        last.version === incoming.version &&
        last.videoId === incoming.videoId &&
        last.status === incoming.status &&
        last.instanceId === instanceId
      ) {
        return;
      }

      const expectedPos = calculateExpectedPosition(
        incoming,
        receivedAt,
        serverClockOffsetRef.current,
      );

      const canAutoplay = isOwnerRef.current || isPlaybackEnabledRef.current;
      const shouldPlay = incoming.status === 'PLAYING' && canAutoplay;

      if (incoming.status !== 'PLAYING') {
        setAutoplayBlocked(false);
      }

      // If YouTube player is not ready yet, store ONLY the latest valid command
      // and execute it immediately when `onReady` flips `player.isReady` to true.
      if (!activePlayer.isReady && incoming.videoId) {
        pendingStateRef.current = incoming;
        logSyncDebug('queued pending state until player ready', {
          roomCode: incoming.roomCode,
          sourceEvent,
          videoId: incoming.videoId,
          status: incoming.status,
          version: incoming.version,
        });

        // Pre-populate metadata/video cue request in player hook so onReady loads immediately
        const loadedVideoId = activePlayer.getLoadedVideoId?.() ?? activePlayer.videoId;
        if (incoming.videoId !== loadedVideoId) {
          activePlayer.loadVideo(
            {
              videoId: incoming.videoId,
              title: incoming.title ?? 'Synchronized Track',
              channelTitle: incoming.channelTitle ?? 'SyncRoom',
            },
            {
              autoplay: shouldPlay,
              startSeconds: expectedPos,
            },
          );
        }
        return;
      }

      pendingStateRef.current = null;
      lastAppliedCommandRef.current = {
        version: incoming.version,
        videoId: incoming.videoId,
        status: incoming.status,
        instanceId,
      };

      const loadedVideoId = activePlayer.getLoadedVideoId?.() ?? activePlayer.videoId;

      logSyncDebug(`apply:${sourceEvent}`, {
        roomCode: incoming.roomCode,
        videoId: incoming.videoId,
        status: incoming.status,
        version: incoming.version,
        expectedPos: Number(expectedPos.toFixed(2)),
        playerReady: activePlayer.isReady,
        loadedVideoId,
        canAutoplay,
      });

      applyingRemoteRef.current = true;
      lastProgrammaticCmdAtRef.current = Date.now();
      try {
        // Case 1: New video needs to be loaded
        if (incoming.videoId && incoming.videoId !== loadedVideoId) {
          lastEndedVersionRef.current = null;
          setAutoplayBlocked(false);
          activePlayer.loadVideo(
            {
              videoId: incoming.videoId,
              title: incoming.title ?? 'Synchronized Track',
              channelTitle: incoming.channelTitle ?? 'SyncRoom',
            },
            {
              autoplay: shouldPlay,
              startSeconds: expectedPos,
            },
          );
          return;
        }

        // Case 2: Same video already loaded and player is ready
        if (activePlayer.isReady && incoming.videoId) {
          const liveTime = activePlayer.getLiveCurrentTime();

          if (incoming.status === 'PAUSED' || incoming.status === 'ENDED') {
            activePlayer.pause();
            if (Math.abs(liveTime - expectedPos) >= 0.75) {
              activePlayer.seekTo(expectedPos);
            }
          } else if (incoming.status === 'PLAYING') {
            const { action } = classifyPlaybackDrift(liveTime, expectedPos);
            if (action === 'hard-seek') {
              activePlayer.seekTo(expectedPos);
              lastDriftCorrectionAtRef.current = Date.now();
            }
            if (shouldPlay) {
              activePlayer.play();
            }
          }
        }
      } finally {
        applyingRemoteRef.current = false;
      }
    },
    [roomCode],
  );

  // Flush queued authoritative state immediately once YouTube player finishes initializing
  useEffect(() => {
    if (!player.isReady) {
      return;
    }

    const queued = pendingStateRef.current ?? latestStateRef.current;
    if (queued) {
      pendingStateRef.current = null;
      applyAuthoritativeState(queued, 'player-became-ready');
    }
  }, [player.isReady, applyAuthoritativeState]);

  // Fetch authoritative playback state on mount and on Realtime reconnect
  useEffect(() => {
    if (!roomCode) {
      latestStateRef.current = null;
      pendingStateRef.current = null;
      commandInFlightRef.current = false;
      queuedPlayActionRef.current = null;
      lastProgrammaticCmdAtRef.current = 0;
      setState(null);
      setAutoplayBlocked(false);
      return;
    }

    let mounted = true;
    const sentAt = Date.now();
    logSyncDebug('GET playback state', { roomCode, reconnectCount });

    fetchRoomPlaybackState(roomCode)
      .then((fetched) => {
        if (!mounted) return;
        recordClockOffsetSample(fetched.serverNow, sentAt, Date.now());
        applyAuthoritativeState(
          fetched,
          reconnectCount > 0 ? 'manual-sync' : 'playback:state',
        );
      })
      .catch((err) => {
        if (!mounted) return;
        setSyncError(
          err instanceof Error ? err.message : 'Unable to synchronize playback state.',
        );
      });

    return () => {
      mounted = false;
    };
  }, [roomCode, reconnectCount, applyAuthoritativeState, recordClockOffsetSample]);

  // Subscribe to Supabase Realtime Broadcast playback events ONCE per (subscribeEvent, roomCode)
  useEffect(() => {
    if (!subscribeEvent || !roomCode) {
      return;
    }

    const events = [
      'playback:state',
      'playback:started',
      'playback:paused',
      'playback:seeked',
      'playback:track-changed',
    ] as const;

    const unsubs = events.map((eventName) =>
      subscribeEvent<AuthoritativePlaybackState>(eventName, (envelope) => {
        applyAuthoritativeState(envelope.payload, eventName);
      }),
    );

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [subscribeEvent, roomCode, applyAuthoritativeState]);

  // Verify actual YouTube player starts PLAYING when authorized & server says PLAYING.
  // If still stuck after one gentle nudge + verification window, report AUTOPLAY_BLOCKED
  // honestly instead of faking PLAYING or looping forever.
  useEffect(() => {
    if (
      !state ||
      state.status !== 'PLAYING' ||
      !state.videoId ||
      !player.isReady ||
      player.videoId !== state.videoId
    ) {
      return;
    }

    if (player.playbackState === 'PLAYING' || player.playbackState === 'BUFFERING') {
      setAutoplayBlocked(false);
      return;
    }

    if (player.playbackState === 'ENDED' || player.error) {
      return;
    }

    if (!isOwner && !isPlaybackEnabled) {
      setAutoplayBlocked(true);
      return;
    }

    if (autoplayBlocked) {
      return;
    }

    const targetVersion = state.version;
    const nudgeTimer = window.setTimeout(() => {
      const current = latestStateRef.current;
      const activePlayer = playerRef.current;
      if (
        !current ||
        current.version !== targetVersion ||
        current.status !== 'PLAYING' ||
        !activePlayer.isReady ||
        (activePlayer.getLoadedVideoId?.() ?? activePlayer.videoId) !== current.videoId ||
        activePlayer.playbackState === 'PLAYING' ||
        activePlayer.playbackState === 'BUFFERING' ||
        activePlayer.playbackState === 'ENDED'
      ) {
        return;
      }

      logSyncDebug('autoplay verification nudge', {
        roomCode,
        videoId: current.videoId,
        version: current.version,
        localState: activePlayer.playbackState,
      });

      applyingRemoteRef.current = true;
      lastProgrammaticCmdAtRef.current = Date.now();
      try {
        activePlayer.play();
      } finally {
        applyingRemoteRef.current = false;
      }
    }, AUTOPLAY_NUDGE_DELAY_MS);

    const verifyTimer = window.setTimeout(() => {
      const current = latestStateRef.current;
      const activePlayer = playerRef.current;
      if (
        !current ||
        current.version !== targetVersion ||
        current.status !== 'PLAYING' ||
        !activePlayer.isReady ||
        (activePlayer.getLoadedVideoId?.() ?? activePlayer.videoId) !== current.videoId
      ) {
        return;
      }

      if (
        activePlayer.playbackState !== 'PLAYING' &&
        activePlayer.playbackState !== 'BUFFERING'
      ) {
        logSyncDebug('detected autoplay blocked by browser', {
          roomCode,
          videoId: current.videoId,
          version: current.version,
          localState: activePlayer.playbackState,
        });
        setAutoplayBlocked(true);
      }
    }, AUTOPLAY_BLOCK_CHECK_DELAY_MS);

    return () => {
      window.clearTimeout(nudgeTimer);
      window.clearTimeout(verifyTimer);
    };
  }, [
    roomCode,
    state,
    isOwner,
    isPlaybackEnabled,
    autoplayBlocked,
    player.isReady,
    player.videoId,
    player.playbackState,
    player.error,
  ]);

  // Periodic drift correction ONLY while actually PLAYING
  useEffect(() => {
    if (state?.status !== 'PLAYING') {
      return;
    }

    const interval = window.setInterval(() => {
      const current = latestStateRef.current;
      const activePlayer = playerRef.current;
      if (
        !current ||
        current.status !== 'PLAYING' ||
        !current.videoId ||
        !activePlayer.isReady ||
        activePlayer.playbackState !== 'PLAYING'
      ) {
        return;
      }

      const expected = calculateExpectedPosition(
        current,
        Date.now(),
        serverClockOffsetRef.current,
      );
      const liveTime = activePlayer.getLiveCurrentTime();
      const { driftSeconds, action } = classifyPlaybackDrift(liveTime, expected);

      if (action === 'hard-seek' && Date.now() - lastDriftCorrectionAtRef.current >= 8000) {
        lastDriftCorrectionAtRef.current = Date.now();
        logSyncDebug('drift correction', {
          roomCode,
          videoId: current.videoId,
          version: current.version,
          liveTime: Number(liveTime.toFixed(2)),
          expected: Number(expected.toFixed(2)),
          driftSeconds: Number(driftSeconds.toFixed(2)),
          action,
        });
        applyingRemoteRef.current = true;
        activePlayer.seekTo(expected);
        applyingRemoteRef.current = false;
      }
    }, DRIFT_CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
    };
  }, [state?.status, roomCode]);

  // Automatic next-track request ONLY when the video genuinely reached the end
  useEffect(() => {
    if (
      !roomCode ||
      !state ||
      state.status !== 'PLAYING' ||
      player.playbackState !== 'ENDED' ||
      applyingRemoteRef.current
    ) {
      return;
    }

    if (!state.videoId || player.videoId !== state.videoId) {
      return;
    }

    const liveDuration = player.getLiveDuration();
    const liveTime = player.getLiveCurrentTime();

    if (liveDuration <= 0 || liveTime < liveDuration - REAL_END_TOLERANCE_SECONDS) {
      logSyncDebug('ignored premature ENDED event', {
        roomCode,
        videoId: player.videoId,
        liveTime,
        liveDuration,
      });
      return;
    }

    const endedVersion = state.version;
    const endedVideoId = state.videoId;

    const sendAutoNext = () => {
      const current = latestStateRef.current;
      if (!current || current.version !== endedVersion || current.status !== 'PLAYING') {
        return;
      }
      if (lastEndedVersionRef.current === endedVersion) {
        return;
      }
      lastEndedVersionRef.current = endedVersion;

      logSyncDebug('POST playback/next (ended)', {
        roomCode,
        videoId: endedVideoId,
        version: endedVersion,
      });

      void nextRoomPlaybackApi(roomCode, {
        reason: 'ended',
        commandId: generateCommandId(),
        expectedVersion: endedVersion,
      })
        .then((result) => {
          applyAuthoritativeState(
            result.state,
            result.conflict ? 'conflict-sync' : 'playback:track-changed',
          );
        })
        .catch((err) => {
          setSyncError(
            err instanceof Error ? err.message : 'Unable to advance to next track.',
          );
        });
    };

    // Owner advances immediately; members wait 1500ms as a fallback to avoid
    // simultaneous DB row-lock contention when the track finishes for everyone at once.
    if (isOwner) {
      sendAutoNext();
      return;
    }

    const timer = window.setTimeout(sendAutoNext, 1500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [roomCode, state, isOwner, player, applyAuthoritativeState]);

  /**
   * Called directly from a genuine user click ("Enable Synchronized Playback" or Sync).
   * Unlocks browser autoplay for this session and synchronously invokes play()/loadVideo()
   * inside the click handler's user-activation call stack.
   */
  const enableSynchronizedPlayback = useCallback(() => {
    writeSessionPlaybackAuthorized();
    isPlaybackEnabledRef.current = true;
    setIsPlaybackEnabled(true);
    setAutoplayBlocked(false);

    const current = latestStateRef.current;
    if (current && current.videoId) {
      applyAuthoritativeState(current, 'enable-playback');
    }
  }, [applyAuthoritativeState]);

  const requestSync = useCallback(() => {
    if (!roomCode) return;
    // Clicking Sync is a genuine user gesture — also authorize session playback
    writeSessionPlaybackAuthorized();
    isPlaybackEnabledRef.current = true;
    setIsPlaybackEnabled(true);
    setAutoplayBlocked(false);

    const sentAt = Date.now();
    logSyncDebug('manual sync GET playback', { roomCode });

    void fetchRoomPlaybackState(roomCode)
      .then((fetched) => {
        recordClockOffsetSample(fetched.serverNow, sentAt, Date.now());
        applyAuthoritativeState(fetched, 'manual-sync');
      })
      .catch((err) => {
        setSyncError(
          err instanceof Error ? err.message : 'Unable to refresh playback state.',
        );
      });
  }, [roomCode, applyAuthoritativeState, recordClockOffsetSample]);

  const flushPlayPauseAction = useCallback(
    async (desired: 'PLAYING' | 'PAUSED', explicitPosSeconds?: number) => {
      if (!roomCode || !isOwnerRef.current) return;
      const activePlayer = playerRef.current;
      const positionSeconds =
        typeof explicitPosSeconds === 'number' && Number.isFinite(explicitPosSeconds)
          ? explicitPosSeconds
          : activePlayer.getLiveCurrentTime();

      // Instant zero-lag local feedback for owner
      lastProgrammaticCmdAtRef.current = Date.now();
      applyingRemoteRef.current = true;
      try {
        if (desired === 'PAUSED') {
          activePlayer.pause();
        } else {
          activePlayer.play();
        }
      } finally {
        applyingRemoteRef.current = false;
      }

      if (latestStateRef.current) {
        const optimistic: AuthoritativePlaybackState = {
          ...latestStateRef.current,
          status: desired,
          positionSeconds,
          computedPositionSeconds: positionSeconds,
          serverTimestamp: Date.now() + serverClockOffsetRef.current,
        };
        latestStateRef.current = optimistic;
        setState(optimistic);
        setSyncError(null);
      }

      // Serialize rapid Play/Pause taps so expectedVersion never races into HTTP 409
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
          const sendPos = playerRef.current.getLiveCurrentTime();
          const expectedVersion: number | undefined = latestStateRef.current?.version;

          logSyncDebug(
            actionToSend === 'PAUSED' ? 'POST playback/pause' : 'POST playback/play',
            {
              roomCode,
              videoId: latestStateRef.current?.videoId,
              positionSeconds: sendPos,
              expectedVersion,
            },
          );

          const result =
            actionToSend === 'PAUSED'
              ? await pauseRoomPlaybackApi(roomCode, {
                  positionSeconds: sendPos,
                  commandId: generateCommandId(),
                  expectedVersion,
                })
              : await playRoomPlaybackApi(roomCode, {
                  positionSeconds: sendPos,
                  commandId: generateCommandId(),
                  expectedVersion,
                });

          if (!queuedPlayActionRef.current) {
            applyAuthoritativeState(
              result.state,
              result.conflict
                ? 'conflict-sync'
                : actionToSend === 'PAUSED'
                  ? 'playback:paused'
                  : 'playback:started',
            );
          } else if (latestStateRef.current) {
            latestStateRef.current = {
              ...latestStateRef.current,
              version: Math.max(latestStateRef.current.version, result.state.version),
            };
          }

          nextAction = queuedPlayActionRef.current;
        }
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? err.message
            : desired === 'PAUSED'
              ? 'Unable to pause playback.'
              : 'Unable to start playback.',
        );
        // Reconcile back to authoritative server state on failure
        void fetchRoomPlaybackState(roomCode)
          .then((fresh) => applyAuthoritativeState(fresh, 'conflict-sync'))
          .catch(() => undefined);
      } finally {
        commandInFlightRef.current = false;
      }
    },
    [roomCode, applyAuthoritativeState],
  );

  // Sync direct YouTube iframe play/pause taps by the owner to the room
  useEffect(() => {
    if (!roomCode || !isOwner || !player.isReady || applyingRemoteRef.current) {
      return;
    }
    const current = latestStateRef.current;
    if (
      !current ||
      !current.videoId ||
      (player.getLoadedVideoId?.() ?? player.videoId) !== current.videoId ||
      commandInFlightRef.current ||
      Date.now() - lastProgrammaticCmdAtRef.current <= 1200
    ) {
      return;
    }

    if (player.playbackState === 'PAUSED' && current.status === 'PLAYING') {
      void flushPlayPauseAction('PAUSED', player.getLiveCurrentTime());
    } else if (player.playbackState === 'PLAYING' && current.status === 'PAUSED') {
      void flushPlayPauseAction('PLAYING', player.getLiveCurrentTime());
    }
  }, [roomCode, isOwner, player, flushPlayPauseAction]);

  const play = useCallback(
    (track?: {
      videoId: string;
      title?: string | null;
      channelTitle?: string | null;
      queueItemId?: string | null;
      positionSeconds?: number;
    }) => {
      if (!roomCode || !isOwner) return;

      // Resume current track through instant optimistic serialized queue
      if (!track?.videoId) {
        void flushPlayPauseAction('PLAYING', track?.positionSeconds);
        return;
      }

      const positionSeconds = track.positionSeconds ?? 0;
      lastProgrammaticCmdAtRef.current = Date.now();
      applyingRemoteRef.current = true;
      try {
        playerRef.current.loadVideo(
          {
            videoId: track.videoId,
            title: track.title ?? 'Synchronized Track',
            channelTitle: track.channelTitle ?? 'SyncRoom',
          },
          { autoplay: true, startSeconds: positionSeconds },
        );
      } finally {
        applyingRemoteRef.current = false;
      }

      logSyncDebug('POST playback/play', {
        roomCode,
        videoId: track.videoId,
        positionSeconds,
        expectedVersion: latestStateRef.current?.version,
      });

      void playRoomPlaybackApi(roomCode, {
        ...track,
        commandId: generateCommandId(),
        expectedVersion: latestStateRef.current?.version,
      })
        .then((result) => {
          applyAuthoritativeState(
            result.state,
            result.conflict ? 'conflict-sync' : 'playback:started',
          );
        })
        .catch((err) => {
          setSyncError(err instanceof Error ? err.message : 'Unable to start playback.');
        });
    },
    [roomCode, isOwner, applyAuthoritativeState, flushPlayPauseAction],
  );

  const pause = useCallback(() => {
    if (!roomCode || !isOwner) return;
    void flushPlayPauseAction('PAUSED');
  }, [roomCode, isOwner, flushPlayPauseAction]);

  const seek = useCallback(
    (seconds: number) => {
      if (!roomCode || !isOwner) return;
      logSyncDebug('POST playback/seek', {
        roomCode,
        videoId: latestStateRef.current?.videoId,
        positionSeconds: seconds,
        expectedVersion: latestStateRef.current?.version,
      });

      void seekRoomPlaybackApi(roomCode, {
        positionSeconds: seconds,
        commandId: generateCommandId(),
        expectedVersion: latestStateRef.current?.version,
      })
        .then((result) => {
          applyAuthoritativeState(
            result.state,
            result.conflict ? 'conflict-sync' : 'playback:seeked',
          );
        })
        .catch((err) => {
          setSyncError(err instanceof Error ? err.message : 'Unable to seek playback.');
        });
    },
    [roomCode, isOwner, applyAuthoritativeState],
  );

  const next = useCallback(() => {
    if (!roomCode || !isOwner) return;
    logSyncDebug('POST playback/next (manual)', {
      roomCode,
      expectedVersion: latestStateRef.current?.version,
    });

    void nextRoomPlaybackApi(roomCode, {
      reason: 'manual',
      commandId: generateCommandId(),
      expectedVersion: latestStateRef.current?.version,
    })
      .then((result) => {
        applyAuthoritativeState(
          result.state,
          result.conflict ? 'conflict-sync' : 'playback:track-changed',
        );
      })
      .catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Unable to skip to next track.');
      });
  }, [roomCode, isOwner, applyAuthoritativeState]);

  // Honest local display status derived from actual YouTube player state
  const displayStatus = useMemo<LocalPlaybackDisplayStatus>(() => {
    if (player.error) {
      return 'ERROR';
    }
    if (!state?.videoId && !player.videoId) {
      return 'IDLE';
    }
    if (!player.isReady) {
      return 'WAITING_FOR_PLAYER';
    }
    if (state?.status === 'PAUSED') {
      return 'PAUSED';
    }
    if (state?.status === 'ENDED') {
      return 'ENDED';
    }
    if (player.playbackState === 'BUFFERING') {
      return 'BUFFERING';
    }
    if (player.playbackState === 'PLAYING') {
      return 'PLAYING';
    }
    if (state?.status === 'PLAYING') {
      if (autoplayBlocked || (!isOwner && !isPlaybackEnabled)) {
        return 'AUTOPLAY_BLOCKED';
      }
      return 'SYNCING';
    }
    return player.playbackState === 'ENDED' ? 'ENDED' : 'PAUSED';
  }, [
    player.error,
    player.isReady,
    player.videoId,
    player.playbackState,
    state?.videoId,
    state?.status,
    autoplayBlocked,
    isOwner,
    isPlaybackEnabled,
  ]);

  return {
    state,
    displayStatus,
    isPlaybackEnabled,
    autoplayBlocked,
    syncError,
    isSyncedOwner: isOwner,
    enableSynchronizedPlayback,
    play,
    pause,
    seek,
    next,
    requestSync,
    applyingRemoteRef,
  };
}
