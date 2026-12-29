import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

const AUTH_NAV_LINKS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/profile', label: 'Profile' },
  { to: '/settings', label: 'Settings' },
] as const;

export function Navbar() {
  const { isAuthenticated, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleSignOut() {
    setMobileOpen(false);
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <header className="sticky top-3 z-50 w-full px-3 sm:top-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl xl:max-w-6xl 2xl:max-w-7xl">
        {/* Floating glassmorphism notch pill */}
        <div className="flex h-14 items-center justify-between gap-2 rounded-full border border-white/15 bg-[#121c26]/65 px-3 shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/10 backdrop-blur-xl sm:h-[3.75rem] sm:px-4 md:px-5">
          <Link
            to={isAuthenticated ? '/dashboard' : '/'}
            onClick={() => setMobileOpen(false)}
            className="shrink-0 rounded-full px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo className="scale-90 origin-left sm:scale-100" />
          </Link>

          {/* Desktop / Tablet navigation */}
          <nav
            aria-label="Primary actions"
            className="hidden items-center gap-1 md:flex lg:gap-1.5"
          >
            {isAuthenticated ? (
              <>
                {AUTH_NAV_LINKS.map((link) => {
                  const active = location.pathname.startsWith(link.to);
                  return (
                    <Button
                      key={link.to}
                      asChild
                      variant="ghost"
                      size="sm"
                      className={cn(
                        'rounded-full px-3.5 transition-colors',
                        active
                          ? 'bg-white/12 text-white shadow-inner ring-1 ring-white/10'
                          : 'text-[#C2CDD8] hover:bg-white/8 hover:text-white',
                      )}
                    >
                      <Link to={link.to}>{link.label}</Link>
                    </Button>
                  );
                })}
                <div className="mx-1 h-5 w-px bg-white/15" aria-hidden="true" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSignOut}
                  className="rounded-full border-white/15 bg-white/5 px-3.5 backdrop-blur-md hover:bg-white/12"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </>
            ) : (
              <>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="rounded-full px-4 text-[#C2CDD8] hover:bg-white/8 hover:text-white"
                >
                  <Link to="/login">Sign In</Link>
                </Button>
                <Button
                  asChild
                  size="sm"
                  className="rounded-full px-4 shadow-md shadow-[#4B8DE8]/25"
                >
                  <Link to="/register">Get Started</Link>
                </Button>
              </>
            )}
          </nav>

          {/* Mobile quick actions + menu toggle */}
          <div className="flex items-center gap-1.5 md:hidden">
            {!isAuthenticated && (
              <Button
                asChild
                size="sm"
                className="h-8 rounded-full px-3 text-xs shadow-md shadow-[#4B8DE8]/20"
              >
                <Link to="/register" onClick={() => setMobileOpen(false)}>
                  Start
                </Link>
              </Button>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-[#F1F3F5] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile frosted glass drawer */}
        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="mt-2 flex flex-col gap-1.5 rounded-2xl border border-white/15 bg-[#121c26]/85 p-3 shadow-[0_16px_48px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/10 backdrop-blur-2xl md:hidden"
          >
            {isAuthenticated ? (
              <>
                {AUTH_NAV_LINKS.map((link) => {
                  const active = location.pathname.startsWith(link.to);
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'rounded-xl px-4 py-2.5 text-sm font-medium transition-colors',
                        active
                          ? 'bg-white/12 text-white'
                          : 'text-[#C2CDD8] hover:bg-white/8 hover:text-white',
                      )}
                    >
                      {link.label}
                    </Link>
                  );
                })}
                <div className="my-1 h-px bg-white/10" aria-hidden="true" />
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-left text-sm font-medium text-red-300 transition-colors hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-sm font-medium text-[#C2CDD8] transition-colors hover:bg-white/8 hover:text-white"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl bg-[#4B8DE8] px-4 py-2.5 text-center text-sm font-medium text-[#111820] transition-colors hover:bg-[#5E9BF0]"
                >
                  Get Started
                </Link>
              </>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
