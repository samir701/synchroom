export type ThemePreference = 'dark' | 'system';
export type ProfileVisibility = 'PUBLIC' | 'MEMBERS_ONLY' | 'PRIVATE';
export type PresenceStatus = 'ONLINE' | 'OFFLINE';

export interface UserPreferences {
  theme: ThemePreference;
  notificationsEnabled: boolean;
  profileVisibility: ProfileVisibility;
  compactMode: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'dark',
  notificationsEnabled: true,
  profileVisibility: 'PUBLIC',
  compactMode: false,
};

export interface PresenceInfo {
  status: PresenceStatus;
  lastSeenAt: Date | null;
}

export interface UserAccountDTO {
  id: string;
  supabaseId: string;
  email: string;
  emailVerified: boolean;
  accountStatus: 'ACTIVE' | 'DISABLED' | 'DELETED';
  createdAt: Date;
  updatedAt: Date;
  presence: PresenceInfo;
  profile: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
    preferences: UserPreferences;
    createdAt: Date;
    updatedAt: Date;
  } | null;
}

export interface PublicUserProfileDTO {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  presence: PresenceInfo;
  createdAt: Date;
}
