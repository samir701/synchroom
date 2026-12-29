import { apiClient } from '@/services/apiClient';

export type ThemePreference = 'dark' | 'system';
export type ProfileVisibility = 'PUBLIC' | 'MEMBERS_ONLY' | 'PRIVATE';
export type PresenceStatus = 'ONLINE' | 'OFFLINE';

export interface UserPreferences {
  theme: ThemePreference;
  notificationsEnabled: boolean;
  profileVisibility: ProfileVisibility;
  compactMode: boolean;
}

export interface PresenceInfo {
  status: PresenceStatus;
  lastSeenAt: string | null;
}

export interface UserAccount {
  id: string;
  supabaseId: string;
  email: string;
  emailVerified: boolean;
  accountStatus: 'ACTIVE' | 'DISABLED' | 'DELETED';
  createdAt: string;
  updatedAt: string;
  presence: PresenceInfo;
  profile: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
    preferences: UserPreferences;
    createdAt: string;
    updatedAt: string;
  } | null;
}

export interface PublicProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  presence: PresenceInfo;
  createdAt: string;
}

export async function getMyAccount(): Promise<UserAccount> {
  const { data } = await apiClient.get<{ success: true; data: { user: UserAccount } }>(
    '/users/me',
  );
  return data.data.user;
}

export async function updateMyProfile(payload: {
  username?: string;
  displayName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
}): Promise<UserAccount> {
  const { data } = await apiClient.patch<{ success: true; data: { user: UserAccount } }>(
    '/users/me',
    payload,
  );
  return data.data.user;
}

export async function checkUsernameAvailability(
  username: string,
): Promise<{ available: boolean; username: string }> {
  const { data } = await apiClient.get<{
    success: true;
    data: { available: boolean; username: string };
  }>('/users/check-username', { params: { username } });
  return data.data;
}

export async function getMyPreferences(): Promise<UserPreferences> {
  const { data } = await apiClient.get<{
    success: true;
    data: { preferences: UserPreferences };
  }>('/users/me/preferences');
  return data.data.preferences;
}

export async function updateMyPreferences(
  payload: Partial<UserPreferences>,
): Promise<UserPreferences> {
  const { data } = await apiClient.patch<{
    success: true;
    data: { preferences: UserPreferences };
  }>('/users/me/preferences', payload);
  return data.data.preferences;
}

export async function deleteMyAccount(confirmation: 'DELETE MY ACCOUNT'): Promise<{
  avatarCleanupSucceeded: boolean;
  authAccountDeleted: boolean;
}> {
  const { data } = await apiClient.delete<{
    success: true;
    data: { avatarCleanupSucceeded: boolean; authAccountDeleted: boolean };
  }>('/users/me', { data: { confirmation } });
  return data.data;
}
