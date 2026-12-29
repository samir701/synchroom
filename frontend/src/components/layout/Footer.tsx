import { Logo } from '@/components/common/Logo';

export function Footer() {
  return (
    <footer className="w-full border-t border-slate-800/60 bg-[#050816]/90">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-center text-xs text-slate-400 sm:flex-row sm:px-6 sm:py-8 sm:text-left sm:text-sm 2xl:max-w-[92rem]">
        <Logo className="origin-center scale-90 sm:origin-left" />
        <p>© {new Date().getFullYear()} SyncRoom. Listen together. Anywhere.</p>
      </div>
    </footer>
  );
}
