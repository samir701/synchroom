export interface AppUserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
}

export interface AppUser {
  id: string;
  supabaseId: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  profile: AppUserProfile | null;
}

export type RoomPrivacy = 'PUBLIC' | 'PRIVATE';
export type RoomLifecycleStatus = 'ACTIVE' | 'CLOSED' | 'EXPIRED';

export interface RoomOwnerSummary {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface RoomSummary {
  code: string;
  name: string;
  description: string | null;
  privacy: RoomPrivacy;
  status: RoomLifecycleStatus;
  maxMembers: number;
  memberCount: number;
  isOwner: boolean;
  isMember: boolean;
  inviteUrl: string;
  owner: RoomOwnerSummary;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMember {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'OWNER' | 'MEMBER';
  joinedAt: string;
  lastActiveAt: string | null;
}

export interface YouTubeSearchResultItem {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number | null;
  durationFormatted: string | null;
  publishedAt: string | null;
  description: string;
}

export interface YouTubeSearchResponse {
  query: string;
  items: YouTubeSearchResultItem[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  cached: boolean;
}

export interface QueueAddedBy {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  durationFormatted: string | null;
  position: number;
  addedBy: QueueAddedBy;
  addedAt: string;
  canRemove: boolean;
}

export interface QueueSnapshot {
  roomCode: string;
  items: QueueItem[];
  totalCount: number;
}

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
