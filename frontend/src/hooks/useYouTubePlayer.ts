import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadYouTubeIframeApi,
  mapYouTubeErrorCode,
  mapYouTubePlayerState,
  type YTPlayerInstance,
  type YouTubePlaybackState,
} from '@/lib/youtubePlayerApi';

export interface SelectedTrackMetadata {
  videoId: string;
  title: string;
  channelTitle: string;
}

export interface PlayerStateSnapshot {
  videoId: string | null;
  title: string | null;
  channelTitle: string | null;
  isReady: boolean;
  playbackState: YouTubePlaybackState;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  error: string | null;
  playbackQuality: string | null;
}

export interface UseYouTubePlayerReturn extends PlayerStateSnapshot {
  containerRef: (node: HTMLDivElement | null) => void;
  loadVideo: (
    track: SelectedTrackMetadata,
    options?: { autoplay?: boolean; startSeconds?: number },
  ) => void;
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (nextVolume: number) => void;
  mute: () => void;
  unmute: () => void;
  getLiveCurrentTime: () => number;
  getLiveDuration: () => number;
  getLoadedVideoId?: () => string | null;
  getPlayerInstanceId?: () => number;
}

const PROGRESS_POLL_INTERVAL_MS = 250;

function logPlayerDebug(event: string, data?: Record<string, unknown>): void {
  if (import.meta.env.DEV) {
    console.debug(`[SyncRoom:YTPlayer] ${event}`, data ?? {});
  }
}

/**
 * Reusable YouTube IFrame Player state management hook.
 * - Uses `isReadyRef` and `loadedVideoIdRef` so async callbacks never read stale React state.
 * - Tags every `YT.Player` with a monotonic `playerInstanceIdRef` so events from a
 *   destroyed/outdated player instance are strictly ignored.
 * - Uses a single ref-tracked progress interval that runs ONLY during PLAYING.
 */
export function useYouTubePlayer(): UseYouTubePlayerReturn {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const isReadyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const playerInstanceIdRef = useRef(0);
  const progressTimerRef = useRef<number | null>(null);
  const desiredAutoplayRef = useRef(false);
  const desiredStateRef = useRef<'PLAYING' | 'PAUSED' | null>(null);
  const enforceUntilRef = useRef(0);
  const autoplayAttemptsRef = useRef(0);
  const lastAutoplayAttemptAtRef = useRef(0);
  const pendingTrackRef = useRef<{
    track: SelectedTrackMetadata;
    autoplay: boolean;
    startSeconds: number;
  } | null>(null);

  const [videoId, setVideoId] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [channelTitle, setChannelTitle] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [playbackState, setPlaybackState] = useState<YouTubePlaybackState>('UNSTARTED');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playbackQuality, setPlaybackQuality] = useState<string | null>(null);

  const stopProgressTimer = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const syncProgressFromPlayer = useCallback((instance?: YTPlayerInstance | null) => {
    const target = instance ?? playerRef.current;
    if (!target) return;
    const t = target.getCurrentTime?.() ?? 0;
    const d = target.getDuration?.() ?? 0;
    if (Number.isFinite(t) && t >= 0) {
      setCurrentTime(t);
    }
    if (Number.isFinite(d) && d > 0) {
      setDuration(d);
    }
  }, []);

  const startProgressTimer = useCallback(() => {
    stopProgressTimer();
    progressTimerRef.current = window.setInterval(() => {
      syncProgressFromPlayer();
    }, PROGRESS_POLL_INTERVAL_MS);
  }, [stopProgressTimer, syncProgressFromPlayer]);

  const executeLoad = useCallback(
    (
      instance: YTPlayerInstance,
      track: SelectedTrackMetadata,
      autoplay: boolean,
      startSeconds: number,
    ) => {
      const loadArg =
        startSeconds > 0
          ? { videoId: track.videoId, startSeconds: Math.max(0, startSeconds) }
          : track.videoId;

      loadedVideoIdRef.current = track.videoId;
      desiredAutoplayRef.current = autoplay;
      desiredStateRef.current = autoplay ? 'PLAYING' : 'PAUSED';
      enforceUntilRef.current = Date.now() + 2500;
      autoplayAttemptsRef.current = 0;
      lastAutoplayAttemptAtRef.current = Date.now();

      if (autoplay) {
        instance.loadVideoById(loadArg);
      } else {
        instance.cueVideoById(loadArg);
      }
    },
    [],
  );

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setContainerEl(node);
  }, []);

  useEffect(() => {
    if (!containerEl) {
      return;
    }

    let cancelled = false;
    const instanceId = ++playerInstanceIdRef.current;
    const isCurrentInstance = () => !cancelled && playerInstanceIdRef.current === instanceId;

    async function initPlayer(targetContainer: HTMLDivElement) {
      try {
        const YT = await loadYouTubeIframeApi();
        if (!isCurrentInstance()) return;

        stopProgressTimer();
        isReadyRef.current = false;
        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch {
            // Ignore teardown errors
          }
          playerRef.current = null;
        }

        const mountTarget = document.createElement('div');
        targetContainer.innerHTML = '';
        targetContainer.appendChild(mountTarget);

        const createdPlayer = new YT.Player(mountTarget, {
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (!isCurrentInstance()) return;
              event.target.setVolume(80);
              isReadyRef.current = true;
              setIsReady(true);
              setError(null);
              logPlayerDebug('onReady', { instanceId });

              if (pendingTrackRef.current) {
                const { track, autoplay, startSeconds } = pendingTrackRef.current;
                pendingTrackRef.current = null;
                logPlayerDebug('flushing pending track onReady', {
                  instanceId,
                  videoId: track.videoId,
                  autoplay,
                  startSeconds,
                });
                setVideoId(track.videoId);
                setTitle(track.title);
                setChannelTitle(track.channelTitle);
                setCurrentTime(startSeconds);
                setDuration(0);
                setPlaybackState('CUED');
                executeLoad(event.target, track, autoplay, startSeconds);
              }
            },
            onStateChange: (event) => {
              if (!isCurrentInstance()) return;
              const nextState = mapYouTubePlayerState(event.data);
              // Re-enforce recent programmatic pause/play if YouTube briefly fires the opposite during buffering
              if (Date.now() < enforceUntilRef.current && desiredStateRef.current) {
                if (desiredStateRef.current === 'PAUSED' && nextState === 'PLAYING') {
                  event.target.pauseVideo();
                  return;
                }
              } else {
                desiredStateRef.current = null;
              }
              logPlayerDebug('onStateChange', {
                instanceId,
                rawCode: event.data,
                state: nextState,
                time: event.target.getCurrentTime?.() ?? 0,
                duration: event.target.getDuration?.() ?? 0,
              });

              setPlaybackState(nextState);
              syncProgressFromPlayer(event.target);

              if (nextState === 'PLAYING') {
                desiredAutoplayRef.current = false;
                autoplayAttemptsRef.current = 0;
                startProgressTimer();
                return;
              }

              // Immediately freeze progress on PAUSED, BUFFERING, ENDED, CUED, UNSTARTED
              stopProgressTimer();

              // Single clean nudge if YouTube settles into CUED after loadVideoById({ autoplay: true })
              if (
                nextState === 'CUED' &&
                desiredAutoplayRef.current &&
                autoplayAttemptsRef.current < 2
              ) {
                const now = Date.now();
                if (now - lastAutoplayAttemptAtRef.current >= 400) {
                  autoplayAttemptsRef.current += 1;
                  lastAutoplayAttemptAtRef.current = now;
                  logPlayerDebug('nudging CUED video', {
                    instanceId,
                    attempt: autoplayAttemptsRef.current,
                  });
                  event.target.playVideo();
                }
              }
            },
            onError: (event) => {
              if (!isCurrentInstance()) return;
              stopProgressTimer();
              desiredAutoplayRef.current = false;
              autoplayAttemptsRef.current = 0;
              const message = mapYouTubeErrorCode(event.data);
              logPlayerDebug('onError', { instanceId, errorCode: event.data, message });
              setError(message);
              setPlaybackState('UNSTARTED');
            },
            onPlaybackQualityChange: (event) => {
              if (!isCurrentInstance()) return;
              setPlaybackQuality(event.data || null);
            },
          },
        });

        playerRef.current = createdPlayer;
      } catch (err) {
        if (isCurrentInstance()) {
          stopProgressTimer();
          isReadyRef.current = false;
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to initialize the YouTube player.',
          );
        }
      }
    }

    void initPlayer(containerEl);

    return () => {
      cancelled = true;
      stopProgressTimer();
      isReadyRef.current = false;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors if iframe was already detached
        }
        playerRef.current = null;
      }
      setIsReady(false);
    };
  }, [containerEl, executeLoad, startProgressTimer, stopProgressTimer, syncProgressFromPlayer]);

  const loadVideo = useCallback(
    (
      track: SelectedTrackMetadata,
      options?: { autoplay?: boolean; startSeconds?: number },
    ) => {
      const autoplay = options?.autoplay ?? true;
      const startSeconds = Math.max(0, options?.startSeconds ?? 0);

      stopProgressTimer();
      loadedVideoIdRef.current = track.videoId;
      desiredAutoplayRef.current = autoplay;
      autoplayAttemptsRef.current = 0;
      lastAutoplayAttemptAtRef.current = 0;
      setVideoId(track.videoId);
      setTitle(track.title);
      setChannelTitle(track.channelTitle);
      setCurrentTime(startSeconds);
      setDuration(0);
      setError(null);
      setPlaybackState('CUED');

      logPlayerDebug('loadVideo', {
        videoId: track.videoId,
        autoplay,
        startSeconds,
        isReady: isReadyRef.current,
      });

      if (playerRef.current && isReadyRef.current) {
        pendingTrackRef.current = null;
        executeLoad(playerRef.current, track, autoplay, startSeconds);
      } else {
        // Queue latest track command until onReady fires
        pendingTrackRef.current = { track, autoplay, startSeconds };
      }
    },
    [executeLoad, stopProgressTimer],
  );

  const play = useCallback(() => {
    if (!playerRef.current || !isReadyRef.current || !loadedVideoIdRef.current) return;
    desiredAutoplayRef.current = true;
    desiredStateRef.current = 'PLAYING';
    enforceUntilRef.current = Date.now() + 1800;
    autoplayAttemptsRef.current = 0;
    lastAutoplayAttemptAtRef.current = Date.now();
    logPlayerDebug('play()', { videoId: loadedVideoIdRef.current });
    playerRef.current.playVideo();
  }, []);

  const pause = useCallback(() => {
    desiredAutoplayRef.current = false;
    desiredStateRef.current = 'PAUSED';
    enforceUntilRef.current = Date.now() + 1800;
    autoplayAttemptsRef.current = 0;
    stopProgressTimer();
    if (!playerRef.current || !isReadyRef.current || !loadedVideoIdRef.current) return;
    logPlayerDebug('pause()', { videoId: loadedVideoIdRef.current });
    playerRef.current.pauseVideo();
    syncProgressFromPlayer();
  }, [stopProgressTimer, syncProgressFromPlayer]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!playerRef.current || !isReadyRef.current || !loadedVideoIdRef.current) return;
      const liveDuration = playerRef.current.getDuration?.() || duration;
      const clamped = Math.max(
        0,
        liveDuration > 0 ? Math.min(seconds, liveDuration) : seconds,
      );
      logPlayerDebug('seekTo()', { videoId: loadedVideoIdRef.current, targetSeconds: clamped });
      playerRef.current.seekTo(clamped, true);
      setCurrentTime(clamped);
    },
    [duration],
  );

  const setVolume = useCallback(
    (nextVolume: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(nextVolume)));
      setVolumeState(clamped);
      if (playerRef.current && isReadyRef.current) {
        playerRef.current.setVolume(clamped);
        if (clamped > 0 && isMuted) {
          playerRef.current.unMute();
          setIsMuted(false);
        }
      }
    },
    [isMuted],
  );

  const mute = useCallback(() => {
    if (playerRef.current && isReadyRef.current) {
      playerRef.current.mute();
    }
    setIsMuted(true);
  }, []);

  const unmute = useCallback(() => {
    if (playerRef.current && isReadyRef.current) {
      playerRef.current.unMute();
    }
    setIsMuted(false);
  }, []);

  const getLiveCurrentTime = useCallback((): number => {
    if (!playerRef.current) return currentTime;
    const live = playerRef.current.getCurrentTime?.();
    return typeof live === 'number' && Number.isFinite(live) ? live : currentTime;
  }, [currentTime]);

  const getLiveDuration = useCallback((): number => {
    if (!playerRef.current) return duration;
    const live = playerRef.current.getDuration?.();
    return typeof live === 'number' && Number.isFinite(live) ? live : duration;
  }, [duration]);

  const getLoadedVideoId = useCallback((): string | null => {
    return loadedVideoIdRef.current ?? videoId;
  }, [videoId]);

  const getPlayerInstanceId = useCallback((): number => {
    return playerInstanceIdRef.current;
  }, []);

  return {
    containerRef,
    videoId,
    title,
    channelTitle,
    isReady,
    playbackState,
    currentTime,
    duration,
    volume,
    isMuted,
    error,
    playbackQuality,
    loadVideo,
    play,
    pause,
    seekTo,
    setVolume,
    mute,
    unmute,
    getLiveCurrentTime,
    getLiveDuration,
    getLoadedVideoId,
    getPlayerInstanceId,
  };
}
