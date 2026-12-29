import { apiClient } from '@/services/apiClient';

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

interface SyncResponse {
  success: true;
  message: string;
  data: {
    user: AppUser;
  };
}

interface MeResponse {
  success: true;
  message: string;
  data: {
    identity: {
      supabaseId: string;
      email: string;
      emailVerified: boolean;
    };
    user: AppUser | null;
  };
}

export async function syncAuthenticatedUser(payload?: {
  displayName?: string;
  username?: string;
}): Promise<AppUser> {
  const { data } = await apiClient.post<SyncResponse>('/auth/sync', payload);
  return data.data.user;
}

export async function fetchCurrentUser(): Promise<MeResponse['data']> {
  const { data } = await apiClient.get<MeResponse>('/auth/me');
  return data.data;
}
