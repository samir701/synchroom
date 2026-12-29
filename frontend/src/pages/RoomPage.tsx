import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Globe,
  Loader2,
  Lock,
  LogOut,
  Settings,
  Trash2,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useRealtime } from '@/hooks/useRealtime';
import { useAuth } from '@/hooks/useAuth';
import { useYouTubePlayer } from '@/hooks/useYouTubePlayer';
import { useRoomQueue } from '@/hooks/useRoomQueue';
import { useRoomPlayback } from '@/hooks/useRoomPlayback';
import { YouTubePlayerPanel } from '@/components/youtube/YouTubePlayerPanel';
import { YouTubeSearchPanel } from '@/components/youtube/YouTubeSearchPanel';
import type { YouTubeSearchResultItem } from '@/services/youtubeApi';
import { QueuePanel } from '@/components/queue/QueuePanel';
import {
  closeRoom,
  getRoomByCode,
  leaveRoomByCode,
  listRoomMembers,
  removeRoomMember,
  updateRoom,
  type RoomMember,
  type RoomPrivacy,
  type RoomSummary,
} from '@/services/roomApi';

export function RoomPage() {
  const { roomCode = '' } = useParams();
  const navigate = useNavigate();
  const realtime = useRealtime();
  const {
    status: realtimeStatus,
    lastError: realtimeError,
    onlineCount,
    reconnectCount,
    joinRoom,
    leaveRoom,
    subscribeEvent,
  } = realtime;
  const { appUser } = useAuth();
  const player = useYouTubePlayer();

  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const queue = useRoomQueue({
    roomCode: room?.code ?? null,
    subscribeEvent,
    reconnectCount,
    currentUsername: appUser?.profile?.username ?? null,
    isOwner: room?.isOwner ?? false,
  });

  const playback = useRoomPlayback({
    roomCode: room?.code ?? null,
    subscribeEvent,
    reconnectCount,
    isOwner: room?.isOwner ?? false,
    player,
  });
  const addQueueItem = queue.addItem;
  const loadVideo = player.loadVideo;
  const playTrack = playback.play;
  const nextTrack = playback.next;
  const handleAddToQueue = useCallback((item: YouTubeSearchResultItem) => {
    void addQueueItem({
      videoId: item.videoId,
      title: item.title,
      channelTitle: item.channelTitle,
      thumbnailUrl: item.thumbnailUrl,
      durationSeconds: item.durationSeconds,
    });
  }, [addQueueItem]);

  const handleSelectVideo = useCallback((item: YouTubeSearchResultItem) => {
    loadVideo({ videoId: item.videoId, title: item.title, channelTitle: item.channelTitle });
    if (room?.isOwner) {
      playTrack({ videoId: item.videoId, title: item.title, channelTitle: item.channelTitle, positionSeconds: 0 });
    }
  }, [loadVideo, playTrack, room?.isOwner]);

  const handlePlayNext = useCallback(() => {
    if (room?.isOwner) nextTrack();
  }, [room?.isOwner, nextTrack]);

  // Settings form (owner only)
  const [showSettings, setShowSettings] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<RoomPrivacy>('PRIVATE');
  const [editMaxMembers, setEditMaxMembers] = useState(50);
  const [savingSettings, setSavingSettings] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [roomData, memberData] = await Promise.all([
          getRoomByCode(roomCode),
          listRoomMembers(roomCode),
        ]);
        if (!mounted) return;
        setRoom(roomData);
        setMembers(memberData);
        setEditName(roomData.name);
        setEditDescription(roomData.description ?? '');
        setEditPrivacy(roomData.privacy);
        setEditMaxMembers(roomData.maxMembers);
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load room.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [roomCode]);

  // Subscribe to private Supabase Realtime room channel ONCE per activeRoomCode
  // so updating room settings never triggers unnecessary leave/rejoin cycles.
  const activeRoomCode = room?.code ?? null;
  useEffect(() => {
    if (!activeRoomCode) {
      return;
    }

    joinRoom(activeRoomCode);

    const unsubClosed = subscribeEvent('room:closed', () => {
      setError('This room has been closed by the owner.');
      navigate('/dashboard', { replace: true });
    });

    const unsubRemoved = subscribeEvent<{ username?: string }>(
      'room:member-removed',
      (envelope) => {
        const myUsername = appUser?.profile?.username;
        if (
          myUsername &&
          envelope.payload.username &&
          envelope.payload.username.toLowerCase() === myUsername.toLowerCase()
        ) {
          navigate('/dashboard', { replace: true });
        }
      },
    );

    return () => {
      unsubClosed();
      unsubRemoved();
      leaveRoom(activeRoomCode);
    };
  }, [
    activeRoomCode,
    joinRoom,
    leaveRoom,
    subscribeEvent,
    navigate,
    appUser?.profile?.username,
  ]);

  async function handleCopyInvite() {
    if (!room) return;
    await navigator.clipboard.writeText(room.inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!room) return;
    setActionMessage(null);
    setSavingSettings(true);
    try {
      const updated = await updateRoom(room.code, {
        name: editName.trim(),
        description: editDescription.trim() ? editDescription.trim() : null,
        privacy: editPrivacy,
        maxMembers: Number(editMaxMembers),
      });
      setRoom(updated);
      setShowSettings(false);
      setActionMessage('Room settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update room settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleRemoveMember(username: string) {
    if (!room) return;
    if (!window.confirm(`Remove @${username} from this room?`)) return;
    try {
      await removeRoomMember(room.code, username);
      setMembers((prev) => prev.filter((m) => m.username !== username));
      setRoom((prev) => (prev ? { ...prev, memberCount: Math.max(0, prev.memberCount - 1) } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.');
    }
  }

  async function handleLeaveRoom() {
    if (!room) return;
    if (!window.confirm(`Leave "${room.name}"?`)) return;
    try {
      await leaveRoomByCode(room.code);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to leave room.');
    }
  }

  async function handleCloseRoom() {
    if (!room) return;
    if (!window.confirm(`Permanently close "${room.name}"? Members will no longer be able to access or join it.`)) {
      return;
    }
    try {
      await closeRoom(room.code);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to close room.');
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
        Loading room...
      </div>
    );
  }

  if (!room) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <Card className="p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-400" />
          <h1 className="text-xl font-semibold text-white">Room unavailable</h1>
          <p className="mt-2 text-sm text-slate-400">{error ?? 'Room not found.'}</p>
          <Button asChild className="mt-6">
            <Link to="/dashboard">Back to Dashboard</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[96rem] space-y-5 px-3 py-6 sm:px-6 lg:px-8 lg:py-8 2xl:px-12">
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Dashboard
      </Link>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {actionMessage && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
          {actionMessage}
        </div>
      )}

      <Card className="border-white/5 bg-[#19232D] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-white sm:text-3xl">{room.name}</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  room.privacy === 'PRIVATE'
                    ? 'border border-violet-500/30 bg-violet-500/10 text-violet-300'
                    : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                }`}
              >
                {room.privacy === 'PRIVATE' ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Globe className="h-3 w-3" />
                )}
                {room.privacy}
              </span>
            </div>
            {room.description && (
              <p className="mt-2 max-w-2xl text-sm text-slate-400">{room.description}</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span>
                Owned by{' '}
                <span className="font-medium text-blue-300">@{room.owner.username}</span>
                {' · '}
                {room.memberCount} / {room.maxMembers} members
              </span>

              <span
                title={realtimeError ?? undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  realtimeStatus === 'connected'
                    ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : realtimeStatus === 'reconnecting' || realtimeStatus === 'connecting'
                      ? 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                      : 'border border-slate-700 bg-slate-800/70 text-slate-400'
                }`}
              >
                {realtimeStatus === 'connected' ? (
                  <Wifi className="h-3 w-3" />
                ) : (
                  <WifiOff className="h-3 w-3" />
                )}
                {realtimeStatus === 'connected'
                  ? 'Connected'
                  : realtimeStatus === 'connecting'
                    ? 'Connecting'
                    : realtimeStatus === 'reconnecting'
                      ? 'Reconnecting'
                      : realtimeStatus === 'error'
                        ? 'Error'
                        : 'Disconnected'}
              </span>

              {onlineCount !== null && (
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {onlineCount} online
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {room.isOwner ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowSettings((prev) => !prev)}
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCloseRoom}
                  className="bg-red-600 text-white hover:bg-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                  Close Room
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={handleLeaveRoom}>
                <LogOut className="h-4 w-4" />
                Leave Room
              </Button>
            )}
          </div>
        </div>

        {/* Invite Link */}
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#060a18]/80 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Invitation Code & Link
            </p>
            <p className="mt-1 break-all font-mono text-xs text-blue-300 sm:truncate sm:text-sm">
              {room.inviteUrl}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleCopyInvite}
            className="w-full shrink-0 sm:w-auto"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Link ({room.code})
              </>
            )}
          </Button>
        </div>

        {/* Owner Settings Panel */}
        {room.isOwner && showSettings && (
          <form
            onSubmit={handleSaveSettings}
            className="mt-6 space-y-4 rounded-xl border border-slate-800 bg-[#060a18]/60 p-5"
          >
            <h2 className="text-base font-semibold text-white">Room Settings</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-room-name">Name</Label>
                <Input
                  id="edit-room-name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={100}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-room-privacy">Privacy</Label>
                  <select
                    id="edit-room-privacy"
                    value={editPrivacy}
                    onChange={(e) => setEditPrivacy(e.target.value as RoomPrivacy)}
                    className="flex h-11 w-full rounded-xl border border-slate-700/80 bg-[#060a18]/90 px-3 text-sm text-slate-100"
                  >
                    <option value="PRIVATE">Private</option>
                    <option value="PUBLIC">Public</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-room-capacity">Capacity</Label>
                  <Input
                    id="edit-room-capacity"
                    type="number"
                    min={Math.max(2, room.memberCount)}
                    max={100}
                    value={editMaxMembers}
                    onChange={(e) => setEditMaxMembers(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-room-desc">Description</Label>
              <Input
                id="edit-room-desc"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                maxLength={500}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowSettings(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={savingSettings}>
                {savingSettings ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Embedded YouTube Player, Queue & Search */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(22rem,0.85fr)] 2xl:grid-cols-[minmax(0,1.65fr)_minmax(24rem,0.9fr)]">
        <div className="min-w-0 space-y-5">
          <YouTubePlayerPanel
            player={player}
            isOwner={room.isOwner}
            displayStatus={playback.displayStatus}
            authoritativeStatus={playback.state?.status ?? null}
            showEnablePlaybackOverlay={
              !room.isOwner && playback.displayStatus === 'AUTOPLAY_BLOCKED'
            }
            onEnablePlayback={playback.enableSynchronizedPlayback}
            syncError={playback.syncError}
            onSyncPlay={() => playback.play()}
            onSyncPause={() => playback.pause()}
            onSyncSeek={(seconds) => playback.seek(seconds)}
            onSyncRequest={() => playback.requestSync()}
          />
          <QueuePanel
            items={queue.items}
            loading={queue.loading}
            mutating={queue.mutating}
            error={queue.error}
            isOwner={room.isOwner}
            lastPromoted={queue.lastPromoted}
            onRemove={queue.removeItem}
            onReorder={queue.reorderItems}
            onClear={queue.clearQueue}
            onPlayNext={handlePlayNext}
          />
        </div>
        <div className="min-w-0">
          <YouTubeSearchPanel
            activeVideoId={player.videoId}
            queueBusy={queue.mutating}
            onAddToQueue={handleAddToQueue}
            onSelectVideo={handleSelectVideo}
          />
        </div>
      </div>

      {/* Member List */}
      <Card className="border-white/5 bg-[#19232D] p-5 sm:p-7">
        <div className="mb-5 flex items-center gap-2">
          <Users className="h-5 w-5 text-[#78A9E8]" />
          <h2 className="text-lg font-semibold text-white">Members ({members.length})</h2>
        </div>

        <ul className="divide-y divide-slate-800/80">
          {members.map((member) => (
            <li
              key={member.username}
              className="flex items-center justify-between gap-4 py-3.5"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-[#293844] text-sm font-semibold text-white">
                  {member.avatarUrl ? (
                    <img
                      src={member.avatarUrl}
                      alt={member.displayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    member.displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-white">{member.displayName}</p>
                    {member.role === 'OWNER' && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                        <Crown className="h-2.5 w-2.5" />
                        Owner
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">@{member.username}</p>
                </div>
              </div>

              {room.isOwner && member.role !== 'OWNER' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveMember(member.username)}
                  className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
                >
                  <UserMinus className="h-4 w-4" />
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <p className="text-center text-xs text-slate-500">
        Synchronized playback and collaborative queue powered by Supabase Realtime.
      </p>
    </div>
  );
}



