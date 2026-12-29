-- SyncRoom — Supabase Realtime Private Channel RLS Policies (Phase 15)
-- Run in Supabase Dashboard -> SQL Editor (as default `postgres` role).
-- Non-destructive: does NOT drop, reset, or modify existing public tables or data.
--
-- Why SECURITY DEFINER helper?
-- `public.rooms`, `public.users`, and `public.room_members` may have RLS enabled or
-- restricted SELECT permissions for the `authenticated` role. A SECURITY DEFINER
-- function with a fixed `search_path` safely checks membership against `auth.uid()`
-- without exposing those tables to direct client PostgREST reads.
--
-- RLS is already enabled on realtime.messages by default in Supabase managed Postgres.
-- Do NOT run `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;` as `postgres`
-- (ERROR 42501: owned by `supabase_realtime_admin`).

CREATE OR REPLACE FUNCTION public.can_access_syncroom_channel(channel_topic text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND channel_topic ~ '^room:[A-Z0-9]{4,16}$'
    AND EXISTS (
      SELECT 1
      FROM public.rooms r
      JOIN public.users u
        ON u.supabase_id = auth.uid()::text
      WHERE r.code = split_part(channel_topic, ':', 2)
        AND r.status = 'ACTIVE'
        AND (r.expires_at IS NULL OR r.expires_at > NOW())
        AND u.account_status = 'ACTIVE'
        AND (
          r.owner_id = u.id
          OR EXISTS (
            SELECT 1
            FROM public.room_members rm
            WHERE rm.room_id = r.id
              AND rm.user_id = u.id
          )
        )
    );
$$;

REVOKE ALL ON FUNCTION public.can_access_syncroom_channel(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_syncroom_channel(text) TO authenticated;

-- Remove old policies safely if re-running this script
DROP POLICY IF EXISTS "syncroom_room_realtime_select" ON realtime.messages;
DROP POLICY IF EXISTS "syncroom_room_presence_insert" ON realtime.messages;

-- Allow authenticated active room owners/members to subscribe to private room channels
CREATE POLICY "syncroom_room_realtime_select"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  public.can_access_syncroom_channel(realtime.topic())
);

-- Allow authenticated active room owners/members to publish PRESENCE updates only.
-- Client-originated BROADCAST events are intentionally blocked to prevent spoofing.
CREATE POLICY "syncroom_room_presence_insert"
ON realtime.messages
FOR INSERT
TO authenticated
WITH CHECK (
  realtime.messages.extension = 'presence'
  AND public.can_access_syncroom_channel(realtime.topic())
);
