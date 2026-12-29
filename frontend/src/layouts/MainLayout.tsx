import type { ReactNode } from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[#111820] text-[#F1F3F5]">
      <Navbar />
      <main className="w-full min-w-0 flex-1">{children}</main>
      <Footer />
    </div>
  );
}
