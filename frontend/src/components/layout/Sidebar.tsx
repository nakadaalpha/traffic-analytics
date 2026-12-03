'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import { useCommandPalette } from '@/context/CommandPaletteContext';
import { 
  BarChart3, 
  FileText, 
  Layers, 
  Zap, 
  ChevronRight, 
  ChevronDown,
  ArrowUpRight,
  Menu,
  X,
  Share2,
  MessageSquare,
  PlaySquare,
  Search,
  Command,
  Activity,
  Building2,
  Check,
  Plus,
  LogOut,
  User as UserIcon,
  Users,
  ShieldAlert,
} from 'lucide-react';

export function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { currentProject, projects, selectProject, userRole } = useProject();
  const { openCommandPalette } = useCommandPalette();

  const [isOpen, setIsOpen] = useState(false);
  const [isWorkspaceDropdownOpen, setIsWorkspaceDropdownOpen] = useState(false);
  const workspaceDropdownRef = useRef<HTMLDivElement>(null);

  const [leadsBadge, setLeadsBadge] = useState<{ text: string; isAlert: boolean }>({
    text: 'Baru',
    isAlert: false,
  });

  // Dynamic counter badge for due-today follow-ups or new inbound leads
  useEffect(() => {
    fetch('/api/composio/leads?limit=1')
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data?.data?.summary) {
          const due = data.data.summary.followUpDueToday || 0;
          const newToday = data.data.summary.newToday || 0;
          if (due > 0) {
            setLeadsBadge({ text: `${due} Tugas`, isAlert: true });
          } else if (newToday > 0) {
            setLeadsBadge({ text: `${newToday} Baru`, isAlert: false });
          } else {
            setLeadsBadge({ text: 'Baru', isAlert: false });
          }
        }
      })
      .catch(() => {});
  }, [pathname]);

  // Tutup dropdown workspace & drawer mobile saat klik di luar atau tekan Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        workspaceDropdownRef.current &&
        !workspaceDropdownRef.current.contains(event.target as Node)
      ) {
        setIsWorkspaceDropdownOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsWorkspaceDropdownOpen(false);
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const roleBadgeStyle = {
    owner: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    editor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    viewer: 'bg-zinc-100 text-zinc-600 border-zinc-200',
  }[userRole] || 'bg-zinc-100 text-zinc-600 border-zinc-200';

  const roleLabel = {
    owner: 'Owner',
    editor: 'Editor',
    viewer: 'Viewer',
  }[userRole] || 'Viewer';

  const navigation = [
    {
      name: 'Ringkasan Metrik',
      href: '/dashboard',
      icon: BarChart3,
    },
    {
      name: 'Event Logs',
      href: '/dashboard/events',
      icon: FileText,
    },
    {
      name: 'Analitik Media Sosial',
      href: '/dashboard/social',
      icon: Share2,
    },
    {
      name: 'Konten & Postingan',
      href: '/dashboard/social/posts',
      icon: PlaySquare,
    },
    {
      name: 'Leads & Pesan Masuk',
      href: '/dashboard/leads',
      icon: MessageSquare,
      badge: leadsBadge.text,
      isAlert: leadsBadge.isAlert,
    },
    {
      name: 'Manajemen & Integrasi',
      href: '/dashboard/projects',
      icon: Layers,
    },
    {
      name: 'Anggota Tim & RBAC',
      href: '/dashboard/team',
      icon: Users,
    },
    ...(user?.systemRole === 'superadmin'
      ? [
          {
            name: 'Superadmin Console',
            href: '/dashboard/admin',
            icon: ShieldAlert,
            badge: 'ROOT',
            isAlert: true,
          },
        ]
      : []),
  ];

  return (
    <>
      {/* 1. Sleek Mobile Header Strip (< 1024px) */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-14 z-40 bg-white/95 backdrop-blur-md border-b border-zinc-200 px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="p-1.5 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 shadow-card cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
            aria-label="Buka menu navigasi"
          >
            <Menu className="w-5 h-5" />
          </button>

          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-zinc-900 text-white flex items-center justify-center">
              <Zap className="w-3.5 h-3.5 fill-white" />
            </div>
            <span className="font-bold text-sm text-zinc-900 tracking-tight">Firenalytics</span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          {currentProject && (
            <span className="text-[11px] font-semibold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-md truncate max-w-[120px] border border-zinc-200">
              {currentProject.name}
            </span>
          )}

          <button
            type="button"
            onClick={openCommandPalette}
            className="p-1.5 rounded-lg border border-zinc-200 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 transition-colors cursor-pointer"
            aria-label="Pencarian Cepat (⌘K)"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          onClick={() => {
            setIsOpen(false);
            setIsWorkspaceDropdownOpen(false);
          }}
          className="lg:hidden fixed inset-0 z-50 bg-zinc-950/35 backdrop-blur-[2px] animate-ui-fade-in"
        />
      )}

      {/* 3. Main Modern Sidebar (Desktop & Mobile Drawer) */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-white border-r border-zinc-200 flex flex-col transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header Zona Atas: Brand & Keluar ke Landing */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-200/80">
          <Link
            href="/dashboard"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2 font-bold text-sm text-zinc-900 tracking-tight group"
          >
            <div className="w-6 h-6 rounded-md bg-zinc-900 text-white flex items-center justify-center shadow-card group-hover:scale-105 transition-transform">
              <Zap className="w-3.5 h-3.5 fill-white" />
            </div>
            <span>Firenalytics</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-zinc-100 text-zinc-600 border border-zinc-200 leading-none">
              v2.0
            </span>
          </Link>

          <div className="flex items-center gap-1">
            <Link
              href="/"
              className="text-[11px] text-zinc-400 hover:text-zinc-900 flex items-center gap-0.5 px-2 py-1 rounded hover:bg-zinc-100 transition-colors"
              title="Kunjungi Halaman Depan"
            >
              <span>Landing</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>

            {/* Tombol Tutup Mobile */}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="lg:hidden p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
              aria-label="Tutup navigasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Zona Kontrol: Workspace Switcher & Command Palette */}
        <div className="p-3 space-y-2 border-b border-zinc-100 bg-zinc-50/50">
          {/* Workspace / Brand Switcher */}
          {user && (
            <div className="relative" ref={workspaceDropdownRef}>
              <button
                type="button"
                onClick={() => setIsWorkspaceDropdownOpen(!isWorkspaceDropdownOpen)}
                aria-expanded={isWorkspaceDropdownOpen}
                aria-haspopup="listbox"
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-900 transition-all cursor-pointer shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 group"
                title="Pilih Workspace Aktif"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-5 h-5 rounded bg-zinc-100 border border-zinc-200 flex items-center justify-center text-zinc-700 shrink-0 group-hover:bg-zinc-200 transition-colors">
                    <Building2 className="w-3 h-3" />
                  </div>
                  <span className="truncate text-left text-xs font-semibold text-zinc-900">
                    {currentProject?.name || 'Pilih Workspace'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-1">
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border leading-none ${roleBadgeStyle}`}>
                    {roleLabel}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                </div>
              </button>

              {/* Workspace Popover Dropdown */}
              {isWorkspaceDropdownOpen && (
                <div
                  role="listbox"
                  aria-label="Daftar Workspace"
                  className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white border border-zinc-200 shadow-modal py-1.5 z-50 animate-ui-scale-in"
                >
                  <div className="px-3 py-1.5 border-b border-zinc-100 text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">
                    Daftar Workspace / Brand
                  </div>
                  <div className="max-h-52 overflow-y-auto py-1">
                    {projects.map((p) => {
                      const isSelected = p.id === currentProject?.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            selectProject(p.id);
                            setIsWorkspaceDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-zinc-50 transition-colors cursor-pointer ${
                            isSelected ? 'bg-zinc-50 font-bold text-zinc-900' : 'text-zinc-600'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            <span className="truncate">{p.name}</span>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="border-t border-zinc-100 p-1">
                    <Link
                      href="/dashboard/projects"
                      onClick={() => {
                        setIsWorkspaceDropdownOpen(false);
                        setIsOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-zinc-700 hover:text-zinc-900 hover:bg-zinc-100 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-zinc-500" />
                      <span>Kelola / Buat Workspace</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick-Action Command Palette Trigger */}
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              openCommandPalette();
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:border-zinc-300 bg-white hover:bg-zinc-100 text-xs text-zinc-500 hover:text-zinc-800 transition-all cursor-pointer shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 group"
            title="Cari aksi, halaman, atau workspace (⌘K)"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-600 shrink-0" />
              <span className="font-normal text-zinc-500 truncate text-[11px]">Cari aksi...</span>
            </div>
            <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-mono font-medium text-zinc-400 bg-zinc-50 border border-zinc-200 rounded shadow-card shrink-0 leading-none">
              <Command className="w-2.5 h-2.5" /> K
            </kbd>
          </button>
        </div>

        {/* Zona Tengah: Navigasi Menu Dashboard (Scrollable) */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <div className="px-2 pb-1.5 text-[10px] font-semibold tracking-wider uppercase text-zinc-400">
            Analytics &amp; Operasional
          </div>

          {navigation.map((item) => {
            const isActive = pathname === item.href;
            const IconComponent = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsOpen(false)}
                className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-zinc-900 text-white shadow-sm font-semibold'
                    : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <IconComponent className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-zinc-500'}`} />
                  <span className="truncate">{item.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-1">
                  {'badge' in item && item.badge && (
                    <span className={`px-1.5 py-0.5 text-[9px] font-bold tracking-wide rounded ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : (item as any).isAlert
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-blue-100 text-blue-700'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                  {isActive && <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />}
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Zona Bawah (Sticky Footer): Real-Time Status + User Profile + Logout */}
        <div className="p-3 border-t border-zinc-200 bg-zinc-50/70 space-y-2 mt-auto">
          {/* Status Pelacakan Real-Time */}
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-zinc-200/80 text-[11px] font-medium text-zinc-600">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>Pelacakan Real-Time</span>
            </div>
            <span className="text-[10px] font-mono text-zinc-400">Aktif</span>
          </div>

          {/* User Account Card & Logout */}
          {user && (
            <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white border border-zinc-200/80">
              <Link
                href="/dashboard/settings"
                onClick={() => setIsOpen(false)}
                className="flex items-center gap-2 min-w-0 pr-1 flex-1 rounded-md hover:bg-zinc-50 py-0.5 transition-colors cursor-pointer"
                title="Profil User & Pengaturan Akun"
              >
                <div
                  className={`w-7 h-7 rounded-full text-white font-bold flex items-center justify-center text-xs shrink-0 shadow-card ${
                    user.avatarColor === 'indigo'
                      ? 'bg-indigo-600'
                      : user.avatarColor === 'emerald'
                      ? 'bg-emerald-600'
                      : user.avatarColor === 'amber'
                      ? 'bg-amber-600'
                      : user.avatarColor === 'rose'
                      ? 'bg-rose-600'
                      : user.avatarColor === 'sky'
                      ? 'bg-sky-600'
                      : 'bg-zinc-900'
                  }`}
                >
                  {user.username.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 text-left">
                  <div className="font-semibold text-xs text-zinc-900 truncate leading-tight">
                    {user.name || user.username}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono truncate">
                    @{user.username} · Pengaturan
                  </div>
                </div>
              </Link>

              <button
                type="button"
                onClick={() => logout()}
                className="p-1.5 rounded-md hover:bg-rose-50 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer shrink-0"
                title="Keluar dari sesi"
                aria-label="Keluar dari sesi"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
