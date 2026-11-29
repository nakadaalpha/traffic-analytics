'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { ProjectProvider } from '@/context/ProjectContext';
import { CommandPaletteProvider } from '@/context/CommandPaletteContext';
import CommandPalette from '@/components/layout/CommandPalette';
import Sidebar from '@/components/layout/Sidebar';
import { Loader2 } from 'lucide-react';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-zinc-50 flex flex-col items-center justify-center p-6"
      >
        <div className="flex flex-col items-center space-y-3 px-6 py-5 rounded-2xl bg-white border border-zinc-200 shadow-card">
          <Loader2 className="w-6 h-6 text-zinc-900 animate-spin" aria-hidden="true" />
          <span className="text-xs text-zinc-500 font-mono">Memverifikasi sesi keamanan...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <ProjectProvider>
      <CommandPaletteProvider>
        <div className="min-h-screen bg-zinc-50 text-zinc-900">
          {/* Universal Quick-Action Command Palette */}
          <CommandPalette />

          {/* Unified Sidebar Navigation (with Workspace Switcher & User Footer) */}
          <Sidebar />

          {/* Main Content Canvas (Clean Full-Width, Topbar & Footer Eliminated) */}
          <div className="lg:pl-64 flex flex-col min-h-screen pt-14 lg:pt-0">
            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
              {children}
            </main>
          </div>
        </div>
      </CommandPaletteProvider>
    </ProjectProvider>
  );
}
