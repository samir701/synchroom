import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          'flex h-11 w-full rounded-lg border border-white/10 bg-[#19232D] px-3.5 py-2 text-sm text-[#F1F3F5] placeholder:text-[#7D8994] transition-colors focus-visible:border-[#4B8DE8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8DE8]/30 disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export { Input };

