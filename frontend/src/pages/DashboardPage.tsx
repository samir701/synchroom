import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Globe, Headphones, Loader2, Lock, Plus, Search, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createRoom, joinRoomByCode, listMyRooms, type RoomPrivacy, type RoomSummary } from '@/services/roomApi';

function RoomCard({ room }: { room: RoomSummary }) {
  return <Link to={`/rooms/${encodeURIComponent(room.code)}`} className="group block"><Card className="h-full border-white/5 bg-[#202D38] p-5 transition-colors hover:border-[#4B8DE8]/40 hover:bg-[#293844]"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-base font-medium text-[#F1F3F5] group-hover:text-[#78A9E8]">{room.name}</h3><p className="mt-1 font-mono text-xs text-[#7D8994]">Code: {room.code}</p></div><span className={`inline-flex shrink-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider ${room.privacy === 'PRIVATE' ? 'text-[#E8AA78]' : 'text-emerald-300'}`}>{room.privacy === 'PRIVATE' ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}{room.privacy}</span></div>{room.description && <p className="mt-3 line-clamp-2 text-xs leading-5 text-[#A5B1BC]">{room.description}</p>}<div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-[#7D8994]"><span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-[#78A9E8]" />{room.memberCount} / {room.maxMembers}</span><span className="truncate">@{room.owner.username}</span></div></Card></Link>;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [ownedRooms, setOwnedRooms] = useState<RoomSummary[]>([]);
  const [joinedRooms, setJoinedRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<RoomPrivacy>('PRIVATE');
  const [maxMembers, setMaxMembers] = useState(50);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const data = await listMyRooms();
        if (mounted) { setOwnedRooms(data.ownedRooms); setJoinedRooms(data.joinedRooms); }
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : 'Unable to load rooms.');
      } finally { if (mounted) setLoading(false); }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  async function handleCreateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setCreateError(null);
    if (name.trim().length < 2) { setCreateError('Room name must be at least 2 characters.'); return; }
    setCreating(true);
    try {
      const room = await createRoom({ name: name.trim(), description: description.trim() || null, privacy, maxMembers: Number(maxMembers) || 50 });
      navigate(`/rooms/${encodeURIComponent(room.code)}`);
    } catch (err) { setCreateError(err instanceof Error ? err.message : 'Unable to create room.'); }
    finally { setCreating(false); }
  }

  async function handleJoinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setJoinError(null);
    const cleaned = joinCode.trim();
    if (cleaned.length < 4) { setJoinError('Please enter a valid room invitation code.'); return; }
    setJoining(true);
    try { const result = await joinRoomByCode(cleaned); navigate(`/rooms/${encodeURIComponent(result.room.code)}`); }
    catch (err) { setJoinError(err instanceof Error ? err.message : 'Unable to join room.'); }
    finally { setJoining(false); }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-7 sm:px-6 sm:pt-9 lg:px-8 lg:pt-12 2xl:max-w-[92rem]">
      <header className="mb-10 flex flex-wrap items-end justify-between gap-5 border-b border-white/10 pb-7"><div><p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#E8AA78]">Your listening space</p><h1 className="text-3xl font-medium tracking-tight text-[#F1F3F5] sm:text-4xl">Listening Rooms</h1><p className="mt-2 text-sm text-[#A5B1BC]">Pick up where your people are listening, or start a room of your own.</p></div><div className="text-right"><span className="block text-2xl font-medium tabular-nums">{ownedRooms.length + joinedRooms.length}</span><span className="text-xs uppercase tracking-wider text-[#7D8994]">your rooms</span></div></header>
      <div className="grid gap-6 sm:gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:items-start">
        <section className="relative min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#19232D] p-5 sm:p-8"><div className="absolute right-6 top-6 hidden text-[#293844] sm:block"><Headphones className="h-20 w-20 stroke-[1.2]" /></div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#78A9E8]">Start the next set</p><h2 className="mt-3 max-w-md text-2xl font-medium tracking-tight sm:text-3xl">A room, your people, one shared queue.</h2><p className="mt-3 max-w-lg text-sm leading-6 text-[#A5B1BC]">Create a listening room and invite friends to choose what plays next.</p><Button type="button" className="mt-6" onClick={() => setShowCreateForm((prev) => !prev)}><Plus className="h-4 w-4" />{showCreateForm ? 'Close room setup' : 'Create Room'}</Button>
          {showCreateForm && <form onSubmit={handleCreateRoom} className="mt-7 space-y-4 border-t border-white/10 pt-6" noValidate>{createError && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{createError}</span></div>}<div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="room-name">Room name</Label><Input id="room-name" placeholder="Late Night Listening" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} disabled={creating} /></div><div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label htmlFor="room-privacy">Privacy</Label><select id="room-privacy" value={privacy} onChange={(e) => setPrivacy(e.target.value as RoomPrivacy)} className="flex h-11 w-full rounded-lg border border-white/10 bg-[#111820] px-3 text-sm text-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><option value="PRIVATE">Private</option><option value="PUBLIC">Public</option></select></div><div className="space-y-1.5"><Label htmlFor="room-capacity">Max members</Label><Input id="room-capacity" type="number" min={2} max={100} value={maxMembers} onChange={(e) => setMaxMembers(Number(e.target.value))} disabled={creating} /></div></div></div><div className="space-y-1.5"><Label htmlFor="room-description">Description <span className="text-[#7D8994]">(optional)</span></Label><Input id="room-description" placeholder="A little context for the room" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} disabled={creating} /></div><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setShowCreateForm(false)}>Cancel</Button><Button type="submit" disabled={creating}>{creating ? <><Loader2 className="h-4 w-4 animate-spin" />Creating…</> : 'Create room'}</Button></div></form>}
        </section>
        <section className="min-w-0 rounded-2xl border border-white/10 bg-[#202D38] p-5 sm:p-8"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E8AA78]">Have an invite?</p><h2 className="mt-3 text-2xl font-medium tracking-tight">Join a room</h2><p className="mt-2 text-sm leading-6 text-[#A5B1BC]">Enter the room code your friend shared with you.</p><form onSubmit={handleJoinRoom} className="mt-6 space-y-3" noValidate><div className="relative"><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D8994]" /><Input aria-label="Room invitation code" placeholder="Enter room code (e.g. K7M2P9XQ)" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} className="h-12 pl-10 font-mono uppercase tracking-wider" disabled={joining} /></div>{joinError && <p role="alert" className="text-xs text-red-400">{joinError}</p>}<Button type="submit" variant="secondary" className="w-full" disabled={joining}>{joining ? 'Joining…' : 'Join listening room'}</Button></form></section>
      </div>
      {error && <div role="alert" className="mt-8 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}
      <section className="mt-12"><div className="mb-5 flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#7D8994]">Your collection</p><h2 className="mt-1 text-xl font-medium">Your Owned Rooms</h2></div><span className="text-sm tabular-nums text-[#7D8994]">{loading ? 'Loading…' : `${ownedRooms.length} rooms`}</span></div>{loading ? <div className="grid gap-px overflow-hidden border border-white/10 bg-white/10 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3].map((item)=><div key={item} className="h-36 animate-pulse bg-[#19232D]" />)}</div> : ownedRooms.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{ownedRooms.map((room)=><RoomCard key={room.code} room={room} />)}</div> : <div className="border-y border-white/10 py-7"><p className="text-sm text-[#A5B1BC]">You haven’t started a room yet. When you do, it’ll show up here.</p><button type="button" onClick={() => setShowCreateForm(true)} className="mt-3 text-sm font-medium text-[#78A9E8] hover:text-white">Set up your first room <span aria-hidden="true">↗</span></button></div>}</section>
      <section className="mt-10"><div className="mb-5 flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#7D8994]">Shared with you</p><h2 className="mt-1 text-xl font-medium">Rooms you’ve joined</h2></div><span className="text-sm tabular-nums text-[#7D8994]">{loading ? 'Loading…' : `${joinedRooms.length} rooms`}</span></div>{loading ? <div className="grid gap-px overflow-hidden border border-white/10 bg-white/10 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3].map((item)=><div key={item} className="h-36 animate-pulse bg-[#19232D]" />)}</div> : joinedRooms.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{joinedRooms.map((room)=><RoomCard key={room.code} room={room} />)}</div> : <div className="border-y border-white/10 py-7"><p className="text-sm text-[#A5B1BC]">No invites yet. A room code from a friend will bring their session here.</p></div>}</section>
    </div>
  );
}


