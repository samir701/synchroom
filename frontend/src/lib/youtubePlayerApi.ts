export type YouTubePlaybackState =
  | 'UNSTARTED'
  | 'ENDED'
  | 'PLAYING'
  | 'PAUSED'
  | 'BUFFERING'
  | 'CUED';

export interface YTPlayerInstance {
  loadVideoById(video: string | { videoId: string; startSeconds?: number }): void;
  cueVideoById(video: string | { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(volume: number): void;
  getVolume(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}

export interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
        onError?: (event: { target: YTPlayerInstance; data: number }) => void;
        onPlaybackQualityChange?: (event: { target: YTPlayerInstance; data: string }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

let apiLoadPromise: Promise<YTNamespace> | null = null;

/**
 * Loads the official YouTube IFrame Player API once (safe across StrictMode and re-renders).
 */
export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube Player API requires a browser environment.'));
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        apiLoadPromise = null;
        reject(new Error('YouTube Player API initialized without YT.Player.'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`,
    );

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = YOUTUBE_IFRAME_API_SRC;
      script.async = true;
      script.onerror = () => {
        apiLoadPromise = null;
        reject(new Error('Failed to load YouTube IFrame Player API script.'));
      };
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

export function resetYouTubeIframeApiLoader(): void {
  apiLoadPromise = null;
}

export function mapYouTubePlayerState(stateCode: number): YouTubePlaybackState {
  switch (stateCode) {
    case 0:
      return 'ENDED';
    case 1:
      return 'PLAYING';
    case 2:
      return 'PAUSED';
    case 3:
      return 'BUFFERING';
    case 5:
      return 'CUED';
    case -1:
    default:
      return 'UNSTARTED';
  }
}

export function mapYouTubeErrorCode(errorCode: number): string {
  switch (errorCode) {
    case 2:
      return 'Invalid YouTube video ID.';
    case 5:
      return 'This video cannot be played in an HTML5 player.';
    case 100:
      return 'This video is unavailable or has been removed.';
    case 101:
    case 150:
      return 'Embedding has been disabled by the video owner or restricted in your region.';
    default:
      return 'An error occurred while playing this video.';
  }
}

export function formatTimeSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
