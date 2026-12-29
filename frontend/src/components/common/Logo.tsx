import { Radio } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function Logo({ className, showWordmark = true }: LogoProps) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 shadow-lg shadow-blue-600/25">
        <Radio className="h-5 w-5 text-white" strokeWidth={2.25} />
      </div>
      {showWordmark && (
        <span className="text-lg font-bold tracking-tight text-white">
          Sync<span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">Room</span>
        </span>
      )}
    </div>
  );
}
