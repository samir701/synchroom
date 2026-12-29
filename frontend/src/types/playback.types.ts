export type AuthoritativePlaybackStatus = 'PLAYING' | 'PAUSED' | 'BUFFERING' | 'ENDED';

export type LocalPlaybackDisplayStatus =
  | 'IDLE'
  | 'WAITING_FOR_PLAYER'
  | 'SYNCING'
  | 'PLAYING'
  | 'PAUSED'
  | 'BUFFERING'
  | 'ENDED'
  | 'AUTOPLAY_BLOCKED'
  | 'ERROR';

export interface AuthoritativePlaybackState {
  roomCode: string;
  videoId: string | null;
  queueItemId: string | null;
  title: string | null;
  channelTitle: string | null;
  status: AuthoritativePlaybackStatus;
  positionSeconds: number;
  computedPositionSeconds: number;
  serverTimestamp: number;
  serverNow?: number;
  version: number;
  lastCommandId: string | null;
}
