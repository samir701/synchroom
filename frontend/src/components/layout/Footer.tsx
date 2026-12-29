import { Logo } from '@/components/common/Logo';

export function Footer() {
  return (
    <footer className="border-t border-slate-800/60 bg-[#050816]/90">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-slate-400 sm:flex-row">
        <Logo className="scale-90 origin-left" />
        <p>© {new Date().getFullYear()} SyncRoom. Listen together. Anywhere.</p>
      </div>
    </footer>
  );
}
