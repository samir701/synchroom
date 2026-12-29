import { Link } from 'react-router-dom';
import { ArrowUpRight, Headphones, ListMusic, Music2, Play, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

const bars = [24, 43, 32, 68, 45, 82, 58, 37, 74, 51, 92, 46, 66, 34, 78, 53, 88, 42, 61, 30, 72, 48, 84, 38];

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const action = isAuthenticated ? '/dashboard' : '/register';
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-8 sm:px-6 sm:pt-14 md:pb-20 md:pt-20 lg:px-8 2xl:max-w-[92rem] 2xl:pt-24">
      <section className="grid items-center gap-10 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16">
        <div className="relative z-10 min-w-0">
          <p className="mb-5 flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E8AA78] sm:mb-7 sm:gap-3 sm:text-xs sm:tracking-[0.2em]">
            <span className="h-px w-6 shrink-0 bg-[#E8AA78] sm:w-8" />
            <span>A room for every kind of listening</span>
          </p>
          <h1 className="max-w-2xl text-[2rem] font-medium leading-[1.08] tracking-[-0.045em] text-[#F1F3F5] sm:text-5xl sm:leading-[1.05] lg:text-[4rem] xl:text-[4.5rem] 2xl:text-[5rem]">
            Good music gets <span className="text-[#78A9E8]">better</span> when it’s shared.
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-6 text-[#A5B1BC] sm:mt-7 sm:text-base sm:leading-7 lg:text-lg">
            Make a listening room, invite your people, and build a queue together. Everyone hears the same moment, wherever they are.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row sm:flex-wrap sm:items-center">
            <Button asChild size="lg" className="h-11 w-full rounded-full px-6 sm:h-12 sm:w-auto">
              <Link to={action}>
                {isAuthenticated ? 'Open Dashboard' : 'Start a listening room'}
                <ArrowUpRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            {!isAuthenticated && (
              <Button asChild variant="outline" size="lg" className="h-11 w-full rounded-full px-6 sm:h-12 sm:w-auto">
                <Link to="/login">Sign in</Link>
              </Button>
            )}
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-5 text-xs text-[#A5B1BC] sm:mt-12 sm:text-sm">
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-[#78A9E8]" />
              Listen as a group
            </span>
            <span className="hidden h-1 w-1 rounded-full bg-[#E8AA78] sm:inline-block" />
            <span className="flex items-center gap-2">
              <ListMusic className="h-4 w-4 shrink-0 text-[#78A9E8]" />
              Build the queue together
            </span>
          </div>
        </div>

        <div className="relative min-w-0 lg:pl-4">
          <div className="absolute -right-5 top-8 hidden h-48 w-48 rounded-full border border-[#E8AA78]/15 sm:block" />
          <div className="relative overflow-hidden rounded-[1.35rem] border border-white/10 bg-[#19232D] p-4 shadow-2xl shadow-black/20 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#4B8DE8]/15 text-[#78A9E8]">
                  <Headphones className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">Sunday listening club</p>
                  <p className="mt-0.5 text-xs text-[#7D8994]">4 people in this room</p>
                </div>
              </div>
              <span className="flex shrink-0 items-center gap-2 text-xs text-[#A5B1BC]">
                <i className="h-2 w-2 rounded-full bg-emerald-400" />
                Live
              </span>
            </div>
            <div className="grid gap-5 sm:grid-cols-[minmax(140px,0.85fr)_1.15fr] sm:items-center">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-[#293844] sm:aspect-square">
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_68%_20%,rgba(232,170,120,.72),transparent_30%),radial-gradient(ellipse_at_25%_80%,rgba(75,141,232,.62),transparent_42%),linear-gradient(145deg,#293844,#121b23_72%)]" />
                <div className="absolute bottom-4 left-4">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-white/65">On repeat</p>
                  <p className="mt-1 text-sm font-medium">The late set</p>
                </div>
                <div className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-black/20 text-white">
                  <Music2 className="h-4 w-4" />
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-[0.17em] text-[#E8AA78]">Now playing</p>
                <h2 className="mt-2 text-xl font-medium tracking-tight sm:mt-3 sm:text-2xl">A shared soundtrack</h2>
                <p className="mt-2 text-sm leading-6 text-[#A5B1BC]">
                  Take turns adding a song. The room stays in sync while the queue grows.
                </p>
                <div className="mt-5 flex items-center gap-3 sm:mt-6">
                  <button
                    aria-label="Preview play button"
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#4B8DE8] text-white"
                  >
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </button>
                  <div className="flex h-8 min-w-0 flex-1 items-end gap-0.5 sm:gap-1">
                    {bars.map((height, i) => (
                      <span
                        key={i}
                        className={`flex-1 rounded-t-sm ${i < 13 ? 'bg-[#78A9E8]' : 'bg-white/15'}`}
                        style={{ height: `${height}%` }}
                      />
                    ))}
                  </div>
                </div>
                <div className="mt-2 flex justify-between text-[10px] text-[#7D8994]">
                  <span>01:24</span>
                  <span>03:48</span>
                </div>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
              <div className="flex -space-x-2">
                <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#19232D] bg-[#385d71] text-[10px]">M</span>
                <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#19232D] bg-[#805d4d] text-[10px]">J</span>
                <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#19232D] bg-[#4b6783] text-[10px]">A</span>
                <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#19232D] bg-[#34454f] text-[10px]">+1</span>
              </div>
              <span className="text-xs text-[#A5B1BC]">Playing together, in real time</span>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-16 border-t border-white/10 pt-9 sm:mt-24">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E8AA78]">Made for the group chat</p>
            <h2 className="mt-3 text-xl font-medium tracking-tight sm:text-2xl md:text-3xl">
              The little things that make a listening room work.
            </h2>
          </div>
          <Link to={action} className="inline-flex shrink-0 items-center gap-2 text-sm text-[#78A9E8] hover:text-white">
            Explore SyncRoom <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid gap-6 sm:gap-8 md:grid-cols-3">
          {[
            { n: '01', icon: Users, title: 'Bring everyone in', body: 'Start a room and share an invite. Friends can join from wherever the night finds them.' },
            { n: '02', icon: Music2, title: 'Stay on the same beat', body: 'Playback follows the room, so a pause or a new track lands for everyone together.' },
            { n: '03', icon: ListMusic, title: 'Make it a group pick', body: 'Search and add tracks to one shared queue. The next song is everyone’s call.' },
          ].map(({ n, icon: Icon, title, body }) => (
            <article key={n} className="min-w-0 border-t border-white/15 pt-5">
              <div className="flex items-center justify-between text-xs text-[#7D8994]">
                <span>{n}</span>
                <Icon className="h-4 w-4 text-[#78A9E8]" />
              </div>
              <h3 className="mt-5 text-lg font-medium sm:mt-7">{title}</h3>
              <p className="mt-2 max-w-sm text-sm leading-6 text-[#A5B1BC]">{body}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
