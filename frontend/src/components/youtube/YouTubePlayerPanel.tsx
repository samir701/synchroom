import {
  AlertCircle,
  Loader2,
  Music2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatTimeSeconds } from '@/lib/youtubePlayerApi';
import type { UseYouTubePlayerReturn } from '@/hooks/useYouTubePlayer';
import type { LocalPlaybackDisplayStatus } from '@/types/playback.types';

interface YouTubePlayerPanelProps {
  player: UseYouTubePlayerReturn;
  isOwner?: boolean;
  displayStatus?: LocalPlaybackDisplayStatus;
  authoritativeStatus?: 'PLAYING' | 'PAUSED' | 'BUFFERING' | 'ENDED' | null;
  showEnablePlaybackOverlay?: boolean;
  onEnablePlayback?: () => void;
  onSyncPlay?: () => void;
  onSyncPause?: () => void;
  onSyncSeek?: (seconds: number) => void;
  onSyncRequest?: () => void;
  syncError?: string | null;
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  PLAYING: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  BUFFERING: 'border-blue-500/30 bg-blue-500/10 text-blue-300',
  SYNCING: 'border-blue-500/30 bg-blue-500/10 text-blue-300',
  AUTOPLAY_BLOCKED: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  WAITING_FOR_PLAYER: 'border-slate-700 bg-slate-800/70 text-slate-300',
  ERROR: 'border-red-500/30 bg-red-500/10 text-red-300',
  PAUSED: 'border-slate-800 bg-slate-900/70 text-slate-300',
  ENDED: 'border-slate-800 bg-slate-900/70 text-slate-300',
  IDLE: 'border-slate-800 bg-slate-900/70 text-slate-400',
};

export function YouTubePlayerPanel({
  player,
  isOwner = true,
  displayStatus: displayStatusProp,
  authoritativeStatus = null,
  showEnablePlaybackOverlay = false,
  onEnablePlayback,
  onSyncPlay,
  onSyncPause,
  onSyncSeek,
  onSyncRequest,
  syncError,
}: YouTubePlayerPanelProps) {
  const {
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
    play,
    pause,
    seekTo,
    setVolume,
    mute,
    unmute,
  } = player;

  const hasVideo = Boolean(videoId);
  // Prefer accurate local displayStatus derived from actual YouTube player state.
  // Never claim PLAYING when the iframe has not confirmed playback.
  const displayStatus =
    displayStatusProp ??
    (error
      ? 'ERROR'
      : !hasVideo
        ? 'IDLE'
        : !isReady
          ? 'WAITING_FOR_PLAYER'
          : playbackState === 'BUFFERING'
            ? 'BUFFERING'
            : authoritativeStatus === 'PAUSED'
              ? 'PAUSED'
              : authoritativeStatus === 'ENDED'
                ? 'ENDED'
                : playbackState === 'PLAYING'
                  ? 'PLAYING'
                  : authoritativeStatus === 'PLAYING'
                    ? 'SYNCING'
                    : playbackState);

  const isPlaying = displayStatus === 'PLAYING';
  const isSpinning = displayStatus === 'BUFFERING' || displayStatus === 'SYNCING';
  const controlsDisabled = !hasVideo || !isReady;
  const badgeClass =
    STATUS_BADGE_CLASSES[displayStatus] ??
    'border-slate-800 bg-slate-900/70 text-slate-300';

  return (
    <Card className="overflow-hidden border-white/5 bg-[#202D38] p-4 sm:p-6">
      {/* Official YouTube Player container (min 200x200 compliant, never hidden) */}
      <div className="relative aspect-video min-h-[220px] w-full overflow-hidden rounded-lg border border-white/10 bg-[#111820]">
        <div ref={containerRef} className="h-full w-full" />

        {!hasVideo && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#060a18]/95 px-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#4B8DE8]/15 text-[#78A9E8] ring-1 ring-[#4B8DE8]/25">
              <Music2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-white">No track selected</p>
            <p className="mt-1 text-xs text-slate-400">
              Search for a song below and click a result to load it in the player.
            </p>
          </div>
        )}

        {hasVideo && showEnablePlaybackOverlay && onEnablePlayback && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#060a18]/80 px-6 text-center backdrop-blur-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/40">
              <Play className="h-5 w-5 fill-current" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">
                Host is playing a song
              </p>
              <p className="max-w-xs text-xs text-slate-300">
                Your browser requires one click to allow synchronized audio playback in this session.
              </p>
            </div>
            <Button type="button" size="sm" onClick={onEnablePlayback}>
              <Play className="h-4 w-4 fill-current" />
              Enable Synchronized Playback
            </Button>
          </div>
        )}
      </div>

      {(error || syncError) && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{syncError ?? error}</span>
        </div>
      )}

      {/* Selected Track Info */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-white">
            {title ?? 'Ready to listen'}
          </h3>
          <p className="truncate text-xs text-slate-400">
            {channelTitle ?? (isReady ? 'YouTube player ready' : 'Loading YouTube player...')}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badgeClass}`}
        >
          {isSpinning && <Loader2 className="h-3 w-3 animate-spin text-blue-400" />}
          {displayStatus}
        </span>
      </div>

      {/* Progress & Seek Bar */}
      <div className="mt-4 space-y-1.5">
        <input
          type="range"
          aria-label="Seek playback position"
          min={0}
          max={duration > 0 ? duration : 100}
          step={0.5}
          value={Math.min(currentTime, duration > 0 ? duration : 100)}
          disabled={!isOwner || controlsDisabled || duration <= 0}
          onChange={(e) => {
            const target = Number(e.target.value);
            seekTo(target);
            onSyncSeek?.(target);
          }}
          className="h-1.5 w-full cursor-pointer accent-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
        />
        <div className="flex justify-between text-[11px] text-slate-400">
          <span>{formatTimeSeconds(currentTime)}</span>
          <span>{formatTimeSeconds(duration)}</span>
        </div>
      </div>

      {/* Playback & Volume Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          {isOwner ? (
            <Button
              type="button"
              size="sm"
              disabled={controlsDisabled}
              onClick={() => {
                if (isPlaying) {
                  pause();
                  onSyncPause?.();
                } else {
                  play();
                  onSyncPlay?.();
                }
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-4 w-4" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  Play
                </>
              )}
            </Button>
          ) : (
            <span className="text-xs text-slate-400">Host controls playback</span>
          )}
          {onSyncRequest && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onSyncRequest}
            >
              Sync
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={controlsDisabled}
            onClick={isMuted ? unmute : mute}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="h-4 w-4 text-slate-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-blue-300" />
            )}
          </Button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={100}
            value={isMuted ? 0 : volume}
            disabled={controlsDisabled}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="h-1.5 w-24 cursor-pointer accent-[#E8AA78] disabled:cursor-not-allowed disabled:opacity-40"
          />
        </div>
      </div>
    </Card>
  );
}
