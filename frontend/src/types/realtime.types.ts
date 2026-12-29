export type RealtimeEventType =
  | 'playback:started'
  | 'playback:paused'
  | 'playback:seeked'
  | 'playback:track-changed'
  | 'playback:state'
  | 'queue:item-added'
  | 'queue:item-removed'
  | 'queue:reordered'
  | 'queue:cleared'
  | 'queue:next-changed'
  | 'room:updated'
  | 'room:closed'
  | 'room:member-removed';

export interface RealtimeBroadcastEnvelope<TPayload = unknown> {
  eventId: string;
  roomCode: string;
  type: RealtimeEventType;
  senderId: string;
  timestamp: number;
  version?: number;
  payload: TPayload;
}

export type RealtimeConnectionStatus =
  | 'connected'
  | 'connecting'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export type RealtimeEventListener<TPayload = unknown> = (
  envelope: RealtimeBroadcastEnvelope<TPayload>,
) => void;
