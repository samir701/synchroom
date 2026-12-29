import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, renderHook, screen, act, waitFor, fireEvent } from '@testing-library/react';
import {
  calculateExpectedPosition,
  classifyPlaybackDrift,
  generateCommandId,
} from '@/utils/playbackSync';
import { useRoomPlayback } from '@/hooks/useRoomPlayback';
import { YouTubePlayerPanel } from '@/components/youtube/YouTubePlayerPanel';
import type { AuthoritativePlaybackState } from '@/types/playback.types';
import type {
  RealtimeBroadcastEnvelope,
  RealtimeEventListener,
  RealtimeEventType,
} from '@/types/realtime.types';
import type { UseYouTubePlayerReturn } from '@/hooks/useYouTubePlayer';

const {
  mockFetchPlayback,
  mockPlayApi,
  mockPauseApi,
  mockSeekApi,
  mockNextApi,
} = vi.hoisted(() => ({
  mockFetchPlayback: vi.fn(),
  mockPlayApi: vi.fn(),
  mockPauseApi: vi.fn(),
  mockSeekApi: vi.fn(),
  mockNextApi: vi.fn(),
}));

vi.mock('@/services/playbackApi', () => ({
  fetchRoomPlaybackState: mockFetchPlayback,
  playRoomPlaybackApi: mockPlayApi,
  pauseRoomPlaybackApi: mockPauseApi,
  seekRoomPlaybackApi: mockSeekApi,
  nextRoomPlaybackApi: mockNextApi,
}));

const baseState: AuthoritativePlaybackState = {
  roomCode: 'K7M2P9XQ',
  videoId: 'vid-123456',
  queueItemId: null,
  title: 'Test Track',
  channelTitle: 'Test Channel',
  status: 'PLAYING',
  positionSeconds: 30,
  computedPositionSeconds: 30,
  serverTimestamp: 1_000_000,
  version: 2,
  lastCommandId: 'cmd-1',
};

function createMockBus() {
  const listeners = new Map<RealtimeEventType, Set<RealtimeEventListener>>();
  const subscribeEvent = <TPayload = unknown>(
    type: RealtimeEventType,
    listener: RealtimeEventListener<TPayload>,
  ) => {
    let set = listeners.get(type);
    if (!set) {
      set = new Set();
      listeners.set(type, set);
    }
    const typed = listener as RealtimeEventListener;
    set.add(typed);
    return () => {
      set?.delete(typed);
    };
  };
  const emit = <TPayload = unknown>(
    type: RealtimeEventType,
    payload: TPayload,
  ) => {
    const envelope: RealtimeBroadcastEnvelope<TPayload> = {
      eventId: generateCommandId(),
      roomCode: 'K7M2P9XQ',
      type,
      senderId: 'owner-id',
      timestamp: Date.now(),
      payload,
    };
    listeners.get(type)?.forEach((fn) => fn(envelope));
  };
  return { subscribeEvent, emit };
}

function createMockPlayer(
  overrides: Partial<UseYouTubePlayerReturn> = {},
): UseYouTubePlayerReturn {
  return {
    containerRef: vi.fn(),
    videoId: 'vid-123456',
    title: 'Test Track',
    channelTitle: 'Test Channel',
    isReady: true,
    playbackState: 'PLAYING',
    currentTime: 30,
    duration: 200,
    volume: 80,
    isMuted: false,
    error: null,
    playbackQuality: null,
    loadVideo: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    seekTo: vi.fn(),
    setVolume: vi.fn(),
    mute: vi.fn(),
    unmute: vi.fn(),
    getLiveCurrentTime: vi.fn(() => 30),
    getLiveDuration: vi.fn(() => 200),
    getLoadedVideoId: vi.fn(() => overrides.videoId ?? 'vid-123456'),
    getPlayerInstanceId: vi.fn(() => 1),
    ...overrides,
  };
}

describe('Playback Sync Utilities (Phase 10 Frontend)', () => {
  it('calculates expected playback position using server timestamp and clock offset', () => {
    expect(calculateExpectedPosition(baseState, 1_005_000, 0)).toBe(35);
    expect(calculateExpectedPosition(baseState, 1_004_000, 1_000)).toBe(35);
    expect(
      calculateExpectedPosition({ ...baseState, status: 'PAUSED' }, 1_010_000, 0),
    ).toBe(30);
  });

  it('classifies drift into none, soft-seek, and hard-seek thresholds', () => {
    expect(classifyPlaybackDrift(30.3, 30).action).toBe('none');
    expect(classifyPlaybackDrift(31.2, 30).action).toBe('soft-seek');
    expect(classifyPlaybackDrift(27.5, 30).action).toBe('hard-seek');
  });

  it('generates unique command IDs', () => {
    const a = generateCommandId();
    const b = generateCommandId();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(5);
  });
});

describe('useRoomPlayback — Autoplay Auth, Command Queue & Accurate Status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockFetchPlayback.mockResolvedValue({
      ...baseState,
      status: 'PAUSED',
      positionSeconds: 0,
      serverTimestamp: Date.now(),
      serverNow: Date.now(),
      version: 0,
    });
  });

  it('cues track with autoplay=false and shows AUTOPLAY_BLOCKED before member enables playback', async () => {
    const bus = createMockBus();
    const player = createMockPlayer({
      isReady: true,
      videoId: null,
      playbackState: 'CUED',
      getLoadedVideoId: vi.fn(() => null),
    });

    const { result } = renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: false,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:started', {
        ...baseState,
        videoId: 'vid-new',
        status: 'PLAYING',
        positionSeconds: 10,
        serverTimestamp: Date.now(),
        version: 3,
      });
    });

    expect(player.loadVideo).toHaveBeenCalledWith(
      expect.objectContaining({ videoId: 'vid-new' }),
      expect.objectContaining({ autoplay: false }),
    );
    expect(result.current.isPlaybackEnabled).toBe(false);
    expect(result.current.displayStatus).toBe('AUTOPLAY_BLOCKED');

    // Enabling playback authorizes the session and immediately triggers play()
    act(() => {
      result.current.enableSynchronizedPlayback();
    });

    expect(result.current.isPlaybackEnabled).toBe(true);
    expect(window.sessionStorage.getItem('syncroom:playback-authorized')).toBe('1');
    expect(player.loadVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({ videoId: 'vid-new' }),
      expect.objectContaining({ autoplay: true }),
    );
  });

  it('auto-plays new tracks immediately once member has authorized synchronized playback', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const player = createMockPlayer({
      isReady: true,
      videoId: 'vid-old',
      playbackState: 'PLAYING',
      getLoadedVideoId: vi.fn(() => 'vid-old'),
    });

    renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: false,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:track-changed', {
        ...baseState,
        videoId: 'vid-next-song',
        status: 'PLAYING',
        positionSeconds: 0,
        serverTimestamp: Date.now(),
        version: 4,
      });
    });

    expect(player.loadVideo).toHaveBeenCalledWith(
      expect.objectContaining({ videoId: 'vid-next-song' }),
      expect.objectContaining({ autoplay: true }),
    );
  });

  it('pauses actual member player on PAUSE and resumes on PLAY', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const player = createMockPlayer({
      getLiveCurrentTime: vi.fn(() => 42),
    });

    const { result } = renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: false,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:paused', {
        ...baseState,
        status: 'PAUSED',
        positionSeconds: 42,
        serverTimestamp: Date.now(),
        version: 3,
      });
    });

    expect(player.pause).toHaveBeenCalled();
    expect(result.current.displayStatus).toBe('PAUSED');

    act(() => {
      bus.emit('playback:started', {
        ...baseState,
        status: 'PLAYING',
        positionSeconds: 42,
        serverTimestamp: Date.now(),
        version: 4,
      });
    });

    expect(player.play).toHaveBeenCalled();
    expect(result.current.displayStatus).toBe('PLAYING');
  });

  it('seeks forward and backward on playback:seeked broadcast', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const player = createMockPlayer({
      getLiveCurrentTime: vi.fn(() => 30),
    });

    renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: false,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:seeked', {
        ...baseState,
        status: 'PLAYING',
        positionSeconds: 95,
        serverTimestamp: Date.now(),
        version: 5,
      });
    });

    expect(player.seekTo).toHaveBeenCalledWith(expect.any(Number));
    const seekFwd = (player.seekTo as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as number;
    expect(seekFwd).toBeGreaterThanOrEqual(94);

    act(() => {
      bus.emit('playback:seeked', {
        ...baseState,
        status: 'PLAYING',
        positionSeconds: 10,
        serverTimestamp: Date.now(),
        version: 6,
      });
    });

    const seekBack = (player.seekTo as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as number;
    expect(seekBack).toBeLessThanOrEqual(12);
  });

  it('ignores strictly older playback revisions from Broadcast', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const player = createMockPlayer();

    const { result } = renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: false,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:started', {
        ...baseState,
        version: 5,
        status: 'PLAYING',
        serverTimestamp: Date.now(),
      });
    });

    player.pause = vi.fn();

    act(() => {
      bus.emit('playback:paused', {
        ...baseState,
        version: 4,
        status: 'PAUSED',
        serverTimestamp: Date.now(),
      });
    });

    expect(result.current.state?.version).toBe(5);
    expect(result.current.state?.status).toBe('PLAYING');
    expect(player.pause).not.toHaveBeenCalled();
  });

  it('queues latest event while player is not ready and flushes immediately on onReady', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const initialPlayer = createMockPlayer({
      isReady: false,
      videoId: null,
      playbackState: 'UNSTARTED',
      getLoadedVideoId: vi.fn(() => null),
      getLiveCurrentTime: vi.fn(() => 0),
    });

    const { result, rerender } = renderHook(
      ({ p }) =>
        useRoomPlayback({
          roomCode: 'K7M2P9XQ',
          subscribeEvent: bus.subscribeEvent,
          reconnectCount: 0,
          isOwner: false,
          player: p,
        }),
      { initialProps: { p: initialPlayer } },
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:state', {
        ...baseState,
        videoId: 'vid-late',
        status: 'PLAYING',
        positionSeconds: 65,
        serverTimestamp: Date.now(),
        version: 2,
      });
    });

    expect(result.current.displayStatus).toBe('WAITING_FOR_PLAYER');

    const readyPlayer = createMockPlayer({
      isReady: true,
      videoId: 'vid-late',
      playbackState: 'CUED',
      getLoadedVideoId: vi.fn(() => 'vid-late'),
      getLiveCurrentTime: vi.fn(() => 0),
    });

    rerender({ p: readyPlayer });

    expect(readyPlayer.seekTo).toHaveBeenCalled();
    expect(readyPlayer.play).toHaveBeenCalled();
  });

  it('re-fetches and resynchronizes automatically on Realtime reconnect', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const player = createMockPlayer();

    const { rerender } = renderHook(
      ({ reconnectCount }) =>
        useRoomPlayback({
          roomCode: 'K7M2P9XQ',
          subscribeEvent: bus.subscribeEvent,
          reconnectCount,
          isOwner: false,
          player,
        }),
      { initialProps: { reconnectCount: 0 } },
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    mockFetchPlayback.mockResolvedValue({
      ...baseState,
      status: 'PLAYING',
      positionSeconds: 88,
      serverTimestamp: Date.now(),
      serverNow: Date.now(),
      version: 9,
    });

    rerender({ reconnectCount: 1 });

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(2);
      expect(player.seekTo).toHaveBeenCalled();
    });
  });

  it('detects browser autoplay block after verification window instead of faking PLAYING', async () => {
    vi.useFakeTimers();
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    try {
      const bus = createMockBus();
      const player = createMockPlayer({
        isReady: true,
        videoId: 'vid-blocked',
        playbackState: 'CUED',
        getLoadedVideoId: vi.fn(() => 'vid-blocked'),
        getLiveCurrentTime: vi.fn(() => 0),
      });

      mockFetchPlayback.mockResolvedValue({
        ...baseState,
        videoId: 'vid-blocked',
        status: 'PLAYING',
        positionSeconds: 15,
        serverTimestamp: Date.now(),
        serverNow: Date.now(),
        version: 7,
      });

      const { result } = renderHook(() =>
        useRoomPlayback({
          roomCode: 'K7M2P9XQ',
          subscribeEvent: bus.subscribeEvent,
          reconnectCount: 0,
          isOwner: false,
          player,
        }),
      );

      await act(async () => {
        await Promise.resolve();
      });

      // During verification window, status is SYNCING (never fake PLAYING)
      expect(result.current.displayStatus).toBe('SYNCING');

      // Advance past nudge (1000ms) + verification (2500ms)
      await act(async () => {
        vi.advanceTimersByTime(3000);
      });

      expect(player.play).toHaveBeenCalled();
      expect(result.current.autoplayBlocked).toBe(true);
      expect(result.current.displayStatus).toBe('AUTOPLAY_BLOCKED');
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores premature ENDED events and calls nextRoomPlaybackApi on genuine end', async () => {
    const bus = createMockBus();
    const prematurePlayer = createMockPlayer({
      playbackState: 'ENDED',
      getLiveCurrentTime: vi.fn(() => 10),
      getLiveDuration: vi.fn(() => 200),
    });

    const { rerender } = renderHook(
      ({ p }) =>
        useRoomPlayback({
          roomCode: 'K7M2P9XQ',
          subscribeEvent: bus.subscribeEvent,
          reconnectCount: 0,
          isOwner: false,
          player: p,
        }),
      { initialProps: { p: prematurePlayer } },
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      bus.emit('playback:state', {
        ...baseState,
        status: 'PLAYING',
        version: 2,
        serverTimestamp: Date.now(),
      });
    });

    expect(mockNextApi).not.toHaveBeenCalled();

    mockNextApi.mockResolvedValue({
      conflict: false,
      state: { ...baseState, videoId: 'vid-next', version: 3, serverTimestamp: Date.now() },
    });

    const endedPlayer = createMockPlayer({
      playbackState: 'ENDED',
      getLiveCurrentTime: vi.fn(() => 199),
      getLiveDuration: vi.fn(() => 200),
    });

    rerender({ p: endedPlayer });

    await waitFor(
      () => {
        expect(mockNextApi).toHaveBeenCalledWith(
          'K7M2P9XQ',
          expect.objectContaining({ reason: 'ended', expectedVersion: 2 }),
        );
      },
      { timeout: 2500 },
    );
  });

  it('reconciles authoritative state on HTTP 409 version conflict', async () => {
    const bus = createMockBus();
    const player = createMockPlayer();
    mockPauseApi.mockResolvedValue({
      conflict: true,
      state: {
        ...baseState,
        status: 'PAUSED',
        positionSeconds: 77,
        version: 9,
        serverTimestamp: Date.now(),
      },
      message: 'Playback state has changed. Please resynchronize.',
    });

    const { result } = renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: true,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    act(() => {
      result.current.pause();
    });

    await waitFor(() => {
      expect(result.current.state?.version).toBe(9);
      expect(result.current.state?.status).toBe('PAUSED');
      expect(player.pause).toHaveBeenCalled();
    });
  });

  it('syncs late joiner to elapsed position when track started 60s ago', async () => {
    window.sessionStorage.setItem('syncroom:playback-authorized', '1');
    const bus = createMockBus();
    const player = createMockPlayer({
      isReady: false,
      videoId: null,
      getLoadedVideoId: vi.fn(() => null),
      getLiveCurrentTime: vi.fn(() => 0),
    });

    renderHook(() =>
      useRoomPlayback({
        roomCode: 'K7M2P9XQ',
        subscribeEvent: bus.subscribeEvent,
        reconnectCount: 0,
        isOwner: false,
        player,
      }),
    );

    await waitFor(() => {
      expect(mockFetchPlayback).toHaveBeenCalledTimes(1);
    });

    const now = Date.now();
    act(() => {
      bus.emit('playback:state', {
        ...baseState,
        videoId: 'vid-running',
        status: 'PLAYING',
        positionSeconds: 10,
        serverTimestamp: now - 60_000,
        serverNow: now,
        version: 4,
      });
    });

    const mockLoadVideo = player.loadVideo as ReturnType<typeof vi.fn>;
    const callArg = mockLoadVideo.mock.calls.at(-1)?.[1] as {
      autoplay: boolean;
      startSeconds: number;
    };
    expect(callArg.autoplay).toBe(true);
    expect(callArg.startSeconds).toBeGreaterThanOrEqual(69);
    expect(callArg.startSeconds).toBeLessThanOrEqual(71);
  });

  it('renders Enable Synchronized Playback overlay and keeps Sync button when AUTOPLAY_BLOCKED', () => {
    const onEnable = vi.fn();
    const onSync = vi.fn();
    const player = createMockPlayer({ playbackState: 'CUED' });

    render(
      <YouTubePlayerPanel
        player={player}
        isOwner={false}
        displayStatus="AUTOPLAY_BLOCKED"
        authoritativeStatus="PLAYING"
        showEnablePlaybackOverlay={true}
        onEnablePlayback={onEnable}
        onSyncRequest={onSync}
      />,
    );

    expect(screen.getByText('AUTOPLAY_BLOCKED')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sync$/i })).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /enable synchronized playback/i }),
    );
    expect(onEnable).toHaveBeenCalledTimes(1);
  });
});
