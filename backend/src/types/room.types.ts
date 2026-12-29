export type RoomPrivacy = 'PUBLIC' | 'PRIVATE';
export type RoomLifecycleStatus = 'ACTIVE' | 'CLOSED' | 'EXPIRED';

export interface RoomOwnerSummary {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface RoomSummaryDTO {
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
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoomMemberDTO {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'OWNER' | 'MEMBER';
  joinedAt: Date;
  lastActiveAt: Date | null;
}
