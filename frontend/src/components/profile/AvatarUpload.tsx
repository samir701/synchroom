import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, Loader2, Trash2, User as UserIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  removeAvatarFile,
  uploadAvatarFile,
  validateAvatarFile,
} from '@/lib/avatarStorage';

interface AvatarUploadProps {
  supabaseUserId: string;
  avatarUrl: string | null;
  displayName: string;
  onAvatarChange: (nextUrl: string | null) => Promise<void>;
}

export function AvatarUpload({
  supabaseUserId,
  avatarUrl,
  displayName,
  onAvatarChange,
}: AvatarUploadProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    const validationError = validateAvatarFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const publicUrl = await uploadAvatarFile(supabaseUserId, file, avatarUrl);
      await onAvatarChange(publicUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload avatar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (!avatarUrl) return;
    setError(null);
    setBusy(true);
    try {
      await removeAvatarFile(supabaseUserId, avatarUrl);
      await onAvatarChange(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove avatar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-blue-500/40 bg-gradient-to-br from-blue-600/20 to-violet-600/20">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={`${displayName}'s avatar`}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-blue-300">
            <UserIcon className="h-9 w-9" />
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#050816]/70">
            <Loader2 className="h-5 w-5 animate-spin text-white" />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileSelect}
            aria-label="Upload avatar image"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera className="h-4 w-4" />
            {avatarUrl ? 'Change Photo' : 'Upload Photo'}
          </Button>
          {avatarUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={handleRemove}
              className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
            >
              <Trash2 className="h-4 w-4" />
              Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-slate-400">JPEG, PNG, or WebP. Maximum size 5 MB.</p>
        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
