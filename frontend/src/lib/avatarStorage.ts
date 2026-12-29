import { requireSupabaseClient } from '@/lib/supabase';

export const AVATAR_BUCKET = 'avatars';
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function validateAvatarFile(file: File): string | null {
  if (!(ALLOWED_AVATAR_TYPES as readonly string[]).includes(file.type)) {
    return 'Only JPEG, PNG, and WebP images are allowed.';
  }

  if (file.size <= 0) {
    return 'Selected file is empty.';
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return 'Avatar image must be 5 MB or smaller.';
  }

  return null;
}

export function extractStoragePathFromUrl(publicUrl: string | null): string | null {
  if (!publicUrl) return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const index = publicUrl.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(publicUrl.slice(index + marker.length));
}

export async function uploadAvatarFile(
  supabaseUserId: string,
  file: File,
  previousAvatarUrl: string | null,
): Promise<string> {
  const validationError = validateAvatarFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const supabase = requireSupabaseClient();
  const ext = MIME_TO_EXT[file.type] ?? 'jpg';
  const filePath = `${supabaseUserId}/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message || 'Failed to upload avatar image.');
  }

  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(filePath);

  // Best-effort cleanup of previous avatar inside the same user's folder
  const oldPath = extractStoragePathFromUrl(previousAvatarUrl);
  if (oldPath && oldPath.startsWith(`${supabaseUserId}/`)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
  }

  return data.publicUrl;
}

export async function removeAvatarFile(
  supabaseUserId: string,
  avatarUrl: string | null,
): Promise<void> {
  const oldPath = extractStoragePathFromUrl(avatarUrl);
  if (!oldPath || !oldPath.startsWith(`${supabaseUserId}/`)) {
    return;
  }

  const supabase = requireSupabaseClient();
  await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
}
