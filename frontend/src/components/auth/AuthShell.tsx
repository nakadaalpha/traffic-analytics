import React from 'react';
import Link from 'next/link';
import { Zap } from 'lucide-react';
import { Card } from '@/components/ui';

export interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

/**
 * Shared centered layout shell for public authentication and account recovery pages.
 */
export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2 group">
            <span className="p-2 rounded-xl bg-zinc-900 text-white shadow-card group-hover:scale-105 transition-transform">
              <Zap className="w-5 h-5" />
            </span>
            <span className="text-2xl font-bold text-zinc-900 tracking-tight">
              Firenalytics
            </span>
          </Link>
          <h1 className="text-xl font-bold text-zinc-900 tracking-tight">{title}</h1>
          <p className="text-xs text-zinc-600 leading-relaxed">{subtitle}</p>
        </div>

        <Card padding="lg" className="space-y-5">
          {children}
        </Card>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-500">
          <Link href="/" className="hover:text-zinc-900 transition-colors font-medium">
            &larr; Kembali ke Beranda
          </Link>
          <span aria-hidden="true">&bull;</span>
          <Link href="/privacy" className="hover:text-zinc-900 transition-colors">
            Kebijakan Privasi
          </Link>
          <span aria-hidden="true">&bull;</span>
          <Link href="/terms" className="hover:text-zinc-900 transition-colors">
            Syarat &amp; Ketentuan
          </Link>
        </div>
      </div>
    </div>
  );
}
