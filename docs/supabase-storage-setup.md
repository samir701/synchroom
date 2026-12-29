# SyncRoom — Supabase Storage Setup (`avatars` Bucket)

Phase 04 uses **Supabase Storage** for user profile pictures inside a dedicated bucket named `avatars`.

## 1. Create the Bucket

In your Supabase Dashboard:
1. Navigate to **Storage** → **New bucket**.
2. Name: **`avatars`**
3. Set **Public bucket**: **Enabled** (so profile avatars can render directly via public URLs).
4. Set **File size limit**: `5242880` (5 MB).
5. Set **Allowed MIME types**: `image/jpeg`, `image/png`, `image/webp`.

## 2. Configure Row-Level Security (RLS) Policies

Run the following SQL in **Supabase Dashboard → SQL Editor** so authenticated users can only upload, overwrite, or delete files inside their own `<supabase_user_id>/` folder:

```sql
-- Allow anyone to view avatar images in the public avatars bucket
CREATE POLICY "Public avatar read access"
ON storage.objects FOR SELECT
USING (bucket_id = 'avatars');

-- Allow authenticated users to upload only into their own user ID folder
CREATE POLICY "Users can upload own avatars"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'avatars'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow authenticated users to update only their own avatars
CREATE POLICY "Users can update own avatars"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'avatars'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow authenticated users to delete only their own avatars
CREATE POLICY "Users can delete own avatars"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
```

## 3. Profile API Endpoints (Phase 04)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/users/me` | Required | Retrieve authenticated user account, profile, preferences, and presence |
| `PATCH` | `/api/users/me` | Required | Update own `username`, `displayName`, `bio`, or `avatarUrl` |
| `GET` | `/api/users/me/preferences` | Required | Retrieve structured user preferences |
| `PATCH` | `/api/users/me/preferences` | Required | Update user preferences |
| `GET` | `/api/users/check-username?username=` | Optional | Check case-insensitive username availability |
| `GET` | `/api/users/:username` | Optional | View public profile (respects `PRIVATE` visibility) |
| `DELETE` | `/api/users/me` | Required | Delete own account (`{ "confirmation": "DELETE MY ACCOUNT" }`) |

## 4. Account Deletion Behavior

When a user confirms deletion:
1. Checks for owned active rooms (`Room.owner` uses `onDelete: Restrict`). If the user owns rooms, deletion is rejected with `409 Conflict`.
2. Removes avatar files inside `<supabaseId>/` in Supabase Storage (best-effort; reported in response).
3. Deletes the Prisma `User` record inside a transaction (cascading `UserProfile`, `RoomMember`, `QueueItem`, `ChatMessage`, and `UserFriend`, while setting `PlaybackState.updatedById` to `NULL`).
4. Deletes the Supabase Auth account using the backend-only service role key (reported in response).
