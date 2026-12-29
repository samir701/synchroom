export type AuthoritativePlaybackStatus = 'PLAYING' | 'PAUSED' | 'BUFFERING' | 'ENDED';

export interface PlaybackStateDTO {
  roomCode: string;
  videoId: string | null;
  queueItemId: string | null;
  title: string | null;
  channelTitle: string | null;
  status: AuthoritativePlaybackStatus;
  positionSeconds: number;
  computedPositionSeconds: number;
  serverTimestamp: number;
  serverNow: number;
  version: number;
  lastCommandId: string | null;
}

export interface PlaybackCommandResult {
  state: PlaybackStateDTO;
  duplicate: boolean;
}
