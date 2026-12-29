export interface VerifiedSupabaseIdentity {
  supabaseId: string;
  email: string;
  emailVerified: boolean;
  userMetadata: Record<string, unknown>;
}

export interface SyncedUserDTO {
  id: string;
  supabaseId: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
  profile: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
  } | null;
}
