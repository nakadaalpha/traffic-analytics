'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Layers,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  RotateCw,
  ArrowUpRight,
  Trash2,
  Tag,
  Pencil,
  Check,
  X,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { useProject } from '@/context/ProjectContext';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Input,
  Modal,
  useToast,
} from '@/components/ui';

export interface SocialConnection {
  id: string;
  platform: string;
  account_handle?: string | null;
  account_label?: string | null;
  status: string;
  last_synced_at?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
}

interface PlatformDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  borderColor: string;
  primaryMetric: string;
  iconSvg: React.ReactNode;
  isComingSoon?: boolean;
}

const SUPPORTED_PLATFORMS: PlatformDefinition[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'Video & Streaming',
    description: 'Tarik subscriber, total penayangan video, dan engagement channel secara otomatis.',
    borderColor: 'border-red-200 hover:border-red-300',
    primaryMetric: 'Subscribers & Views',
    iconSvg: (
      <svg className="w-5 h-5 fill-red-600" viewBox="0 0 24 24">
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    category: 'Short-form Video',
    description: 'Pantau pertumbuhan followers, total penayangan video (views), likes, komentar, dan shares secara otomatis.',
    borderColor: 'border-zinc-200 hover:border-zinc-300',
    primaryMetric: 'Views, Likes & Shares',
    iconSvg: (
      <svg className="w-5 h-5 fill-black" viewBox="0 0 24 24">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.47 6.27 6.27 0 0 0 1.88-4.47V8.58a8.28 8.28 0 0 0 4.84 1.56V6.69h-.95z" />
      </svg>
    ),
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'Visual & Media',
    description: 'Pantau perkembangan followers, reach akun profesional, dan performa konten visual.',
    borderColor: 'border-pink-200 hover:border-pink-300',
    primaryMetric: 'Followers & Reach',
    iconSvg: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="url(#ig-grad-mgr)">
        <defs>
          <linearGradient id="ig-grad-mgr" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f09433" />
            <stop offset="50%" stopColor="#dc2743" />
            <stop offset="100%" stopColor="#bc1888" />
          </linearGradient>
        </defs>
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
      </svg>
    ),
  },
  {
    id: 'facebook',
    name: 'Facebook',
    category: 'Social Network & Page',
    description: 'Pantau penayangan video, reaksi suka (likes), komentar, shares, dan jangkauan konten halaman.',
    borderColor: 'border-blue-200 hover:border-blue-300',
    primaryMetric: 'Views, Likes & Comments',
    iconSvg: (
      <svg className="w-5 h-5 fill-[#1877F2]" viewBox="0 0 24 24">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
];

function formatLocalDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  try {
    const norm = dateStr.includes('T')
      ? dateStr.endsWith('Z') || dateStr.includes('+')
        ? dateStr
        : `${dateStr}Z`
      : `${dateStr.replace(' ', 'T')}Z`;
    const d = new Date(norm);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
}

function formatLocalDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  try {
    const norm = dateStr.includes('T')
      ? dateStr.endsWith('Z') || dateStr.includes('+')
        ? dateStr
        : `${dateStr}Z`
      : `${dateStr.replace(' ', 'T')}Z`;
    const d = new Date(norm);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '-';
  }
}

export function SocialConnectionsManager() {
  const { currentProject, projects, selectProject, userRole, loading: projectLoading } = useProject();
  const toast = useToast();
  const isViewer = userRole === 'viewer';

  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [pendingDisconnectConnId, setPendingDisconnectConnId] = useState<string | null>(null);

  const [editingConnId, setEditingConnId] = useState<string | null>(null);
  const [editingLabelValue, setEditingLabelValue] = useState('');
  const [savingLabel, setSavingLabel] = useState(false);

  const [connectModalPlatform, setConnectModalPlatform] = useState<PlatformDefinition | null>(null);
  const [connectAccountLabel, setConnectAccountLabel] = useState('Akun Utama');
  const [connectError, setConnectError] = useState<string | null>(null);
  const [authFallbackUrl, setAuthFallbackUrl] = useState<string | null>(null);

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('auth_token');
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }, []);

  const fetchConnections = useCallback(async () => {
    try {
      const q = currentProject?.id ? `?projectId=${encodeURIComponent(currentProject.id)}` : '';
      const res = await fetch(`/api/composio/status${q}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json?.success && Array.isArray(json.data)) {
          setConnections(json.data);
        }
      }
    } catch (err: any) {
      console.warn('Gagal memuat status akun media sosial:', err.message);
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, currentProject?.id]);

  useEffect(() => {
    if (projectLoading) return;
    fetchConnections();
  }, [projectLoading, fetchConnections]);

  // Auto-reconcile saat user kembali ke tab ini setelah menyelesaikan OAuth di tab baru
  useEffect(() => {
    const hasPending = connections.some((c) => c.status !== 'ACTIVE');
    if (!hasPending) return;

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchConnections();
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [connections, fetchConnections]);

  // Handle OAuth return callback params
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const statusParam = params.get('status');
    const connectedAccountId =
      params.get('connected_account_id') || params.get('connectedAccountId');

    if (statusParam === 'success' || connectedAccountId) {
      const handleOAuthReturn = async () => {
        const storedPlatform = sessionStorage.getItem('connecting_platform');
        const storedLabel = sessionStorage.getItem('connecting_account_label');
        const storedProjectId = sessionStorage.getItem('connecting_project_id');
        const detectedPlatform = (params.get('platform') || storedPlatform || 'instagram').toLowerCase();
        const detectedProjectId = params.get('project_id') || storedProjectId || currentProject?.id || 'prj_default';
        const detectedLabel = storedLabel || 'Akun Utama';

        const platformObj = SUPPORTED_PLATFORMS.find((p) => p.id === detectedPlatform);
        const platformName = platformObj?.name || detectedPlatform.toUpperCase();

        try {
          const res = await fetch('/api/composio/callback', {
            method: 'POST',
            headers: getAuthHeaders(),
            credentials: 'include',
            body: JSON.stringify({
              connectedAccountId: connectedAccountId || '',
              status: statusParam || 'success',
              platform: detectedPlatform,
              projectId: detectedProjectId,
              accountLabel: detectedLabel,
            }),
          });
          const json = await res.json().catch(() => null);
          if (res.ok && json?.success) {
            toast.success(`Akun ${platformName} ("${detectedLabel}") berhasil terhubung.`);
          } else {
            toast.info(`Koneksi ${platformName} sedang diverifikasi.`);
          }
        } catch {
          toast.info(`Koneksi akun ${platformName} selesai.`);
        } finally {
          sessionStorage.removeItem('connecting_platform');
          sessionStorage.removeItem('connecting_account_label');
          sessionStorage.removeItem('connecting_project_id');
          await fetchConnections();
          window.history.replaceState({}, '', `${window.location.pathname}?tab=connections`);
        }
      };
      handleOAuthReturn();
    }
  }, [getAuthHeaders, fetchConnections, currentProject?.id, toast]);

  const handleConnect = async (platformId: string, customLabel?: string) => {
    setConnectingPlatform(platformId);
    setConnectError(null);
    setAuthFallbackUrl(null);

    const labelToUse = customLabel || connectAccountLabel || 'Akun Utama';
    const targetProjectId = currentProject?.id || 'prj_default';

    if (typeof window !== 'undefined') {
      sessionStorage.setItem('connecting_platform', platformId);
      sessionStorage.setItem('connecting_account_label', labelToUse);
      sessionStorage.setItem('connecting_project_id', targetProjectId);
    }

    try {
      const res = await fetch('/api/composio/connect', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          platform: platformId,
          projectId: targetProjectId,
          accountLabel: labelToUse,
          callbackUrl: `${window.location.origin}/dashboard/settings?tab=connections&platform=${platformId}&project_id=${targetProjectId}`,
        }),
      });

      const rawText = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(rawText || `Server mengembalikan HTTP ${res.status}`);
      }

      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menghubungkan akun media sosial');
      }

      if (json.data?.redirectUrl) {
        const popup = window.open(json.data.redirectUrl, '_blank', 'noopener,noreferrer');
        if (!popup) {
          setAuthFallbackUrl(json.data.redirectUrl);
          toast.info('Browser memblokir jendela baru. Klik tombol "Buka Halaman Otorisasi" di modal untuk melanjutkan.');
        } else {
          toast.success(`Membuka halaman otorisasi ${platformId.toUpperCase()} ("${labelToUse}")...`);
          setConnectModalPlatform(null);
        }
        setTimeout(() => fetchConnections(), 2000);
      } else {
        throw new Error('URL otorisasi tidak diterima dari server');
      }
    } catch (err: any) {
      const errMsg = err.message || 'Terjadi kesalahan saat menghubungkan akun.';
      setConnectError(errMsg);
      toast.error(errMsg);
    } finally {
      setConnectingPlatform(null);
    }
  };

  const handleUpdateLabel = async (connId: string) => {
    if (!editingLabelValue.trim()) return;
    setSavingLabel(true);
    try {
      const res = await fetch(`/api/composio/connections/${connId}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ accountLabel: editingLabelValue.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Gagal memperbarui label');
      toast.success('Label akun berhasil diperbarui.');
      setEditingConnId(null);
      await fetchConnections();
    } catch (err: any) {
      toast.error(err.message || 'Gagal memperbarui label');
    } finally {
      setSavingLabel(false);
    }
  };

  const confirmDisconnect = async () => {
    if (!pendingDisconnectConnId) return;
    setDisconnectingId(pendingDisconnectConnId);
    try {
      const res = await fetch(`/api/composio/connections/${pendingDisconnectConnId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Gagal memutuskan koneksi');
      toast.success('Koneksi akun media sosial berhasil diputuskan.');
      setPendingDisconnectConnId(null);
      await fetchConnections();
    } catch (err: any) {
      toast.error(err.message || 'Gagal memutuskan koneksi.');
    } finally {
      setDisconnectingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner Konteks Workspace Aktif */}
      <Card padding="md" className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-zinc-50/70">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-900">
            <Building2 className="w-4 h-4 text-zinc-700" />
            <span>Koneksi Terisolasi per Workspace</span>
            {currentProject && (
              <Badge variant="neutral" size="sm">
                {currentProject.name}
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-zinc-600">
            Akun media sosial yang dihubungkan di tab ini berlaku eksklusif untuk workspace yang dipilih di bawah.
          </p>
        </div>

        {projects.length > 0 && currentProject && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-zinc-600 font-medium">Workspace:</span>
            <select
              value={currentProject.id}
              onChange={(e) => selectProject(e.target.value)}
              aria-label="Pilih workspace untuk koneksi media sosial"
              className="h-9 px-3 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 shadow-card focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </Card>

      {/* Bagian 1: Platform Media Sosial Tersedia */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-card overflow-hidden">
        <div className="p-5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-zinc-800" />
              <h2 className="text-base font-bold text-zinc-900">
                Platform Media Sosial Tersedia
              </h2>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Hubungkan channel atau akun media sosial Anda untuk memulai sinkronisasi metrik dan konten secara otomatis.
            </p>
          </div>
          <span className="text-xs text-zinc-500 font-medium">
            Integrasi Resmi API Media Sosial
          </span>
        </div>

        <div className="p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SUPPORTED_PLATFORMS.map((platform) => {
              const platformConns = connections.filter(
                (c) => c.platform.toLowerCase() === platform.id.toLowerCase() && c.status === 'ACTIVE'
              );
              const hasActiveConn = platformConns.length > 0;
              const hasInitiatedConn = connections.some(
                (c) => c.platform.toLowerCase() === platform.id.toLowerCase() && c.status === 'INITIATED'
              );
              const isConnecting = connectingPlatform === platform.id;

              return (
                <div
                  key={platform.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-all shadow-card ${platform.borderColor}`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-10 h-10 rounded-lg bg-zinc-50 border border-zinc-100 flex items-center justify-center shadow-card">
                        {platform.iconSvg}
                      </div>

                      {platform.isComingSoon ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          Segera Hadir
                        </span>
                      ) : loading || projectLoading ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-600 inline-flex items-center gap-1">
                          <RotateCw className="w-2.5 h-2.5 animate-spin text-zinc-500" />
                          Memeriksa...
                        </span>
                      ) : hasActiveConn ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          {platformConns.length} Terhubung
                        </span>
                      ) : hasInitiatedConn ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-500" />
                          Menunggu Otorisasi
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-600">
                          Belum Terhubung
                        </span>
                      )}
                    </div>

                    <h3 className="font-bold text-sm text-zinc-900">{platform.name}</h3>
                    <span className="text-[11px] text-zinc-500 font-medium block mb-2">
                      {platform.category}
                    </span>
                    <p className="text-xs text-zinc-500 leading-relaxed mb-4">
                      {platform.description}
                    </p>

                    <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-100 text-[11px] text-zinc-600 mb-4 flex items-center justify-between">
                      <span className="text-zinc-500">Metrik Utama:</span>
                      <span className="font-semibold text-zinc-800">{platform.primaryMetric}</span>
                    </div>
                  </div>

                  <div>
                    {platform.isComingSoon ? (
                      <button
                        type="button"
                        disabled
                        className="w-full h-9 px-3 rounded-xl bg-zinc-100 text-zinc-400 text-xs font-semibold cursor-not-allowed border border-zinc-200 flex items-center justify-center gap-1.5"
                      >
                        <Clock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Segera Hadir</span>
                      </button>
                    ) : loading || projectLoading ? (
                      <div className="h-9 rounded-xl bg-zinc-100 border border-zinc-200/80 animate-pulse" />
                    ) : isViewer ? (
                      <div className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-center text-xs text-zinc-500 flex items-center justify-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Akses Viewer (Hanya Baca)</span>
                      </div>
                    ) : hasActiveConn ? (
                      <div className="space-y-2">
                        <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
                          {platformConns.map((c) => (
                            <div
                              key={c.id}
                              className="flex items-center justify-between text-xs py-1.5 px-2 rounded-lg bg-zinc-50 border border-zinc-200/80"
                            >
                              <div className="min-w-0 pr-1">
                                <div className="font-semibold text-zinc-900 truncate text-[11px] flex items-center gap-1.5">
                                  <span>{c.account_handle || 'Akun'}</span>
                                  <span className="text-[10px] font-medium text-zinc-600 bg-white px-1.5 py-0.5 rounded border border-zinc-200 shrink-0">
                                    {c.account_label || 'Utama'}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPendingDisconnectConnId(c.id)}
                                disabled={disconnectingId === c.id}
                                className="text-red-500 hover:text-red-700 p-1 cursor-pointer disabled:opacity-50 shrink-0"
                                title="Putuskan akun ini"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setConnectError(null);
                            setAuthFallbackUrl(null);
                            setConnectAccountLabel(`Akun ${platform.name} #${platformConns.length + 1}`);
                            setConnectModalPlatform(platform);
                          }}
                          disabled={isConnecting}
                          className="w-full h-9 px-3 rounded-xl border border-dashed border-zinc-300 hover:border-zinc-400 bg-zinc-50/50 hover:bg-zinc-100 text-zinc-800 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah Akun {platform.name} Lain</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConnectError(null);
                          setAuthFallbackUrl(null);
                          setConnectAccountLabel('Akun Utama');
                          setConnectModalPlatform(platform);
                        }}
                        disabled={isConnecting}
                        className={`w-full h-9 px-3 rounded-xl text-white text-xs font-semibold transition-all shadow-card flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 active:scale-[0.98] ${
                          platform.id === 'youtube'
                            ? 'bg-red-600 hover:bg-red-700'
                            : platform.id === 'facebook'
                            ? 'bg-[#1877F2] hover:bg-blue-700'
                            : platform.id === 'instagram'
                            ? 'bg-pink-600 hover:bg-pink-700'
                            : 'bg-zinc-900 hover:bg-zinc-800'
                        }`}
                      >
                        {isConnecting ? (
                          <RotateCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        <span>{isConnecting ? 'Menghubungkan...' : `Hubungkan ${platform.name}`}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bagian 2: Daftar Akun Terhubung */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-card overflow-hidden">
        <div className="p-5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <h2 className="text-base font-bold text-zinc-900">
                Daftar Akun Terhubung
              </h2>
            </div>
            <p className="text-xs text-zinc-500">
              Kelola seluruh channel media sosial yang terhubung maupun yang sedang menunggu otorisasi pada workspace <strong>{currentProject?.name}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 tabular-nums">
            <span>
              Aktif: <strong className="text-zinc-900">{connections.filter((c) => c.status === 'ACTIVE').length} Akun</strong>
            </span>
            {connections.some((c) => c.status !== 'ACTIVE') && (
              <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                {connections.filter((c) => c.status !== 'ACTIVE').length} Menunggu Otorisasi
              </span>
            )}
          </div>
        </div>

        {loading || projectLoading ? (
          <div className="p-12 text-center text-xs text-zinc-500 flex flex-col items-center gap-2">
            <RotateCw className="w-5 h-5 animate-spin text-zinc-400" />
            <span>Memeriksa status koneksi media sosial...</span>
          </div>
        ) : connections.length === 0 ? (
          <div className="p-12 text-center text-xs text-zinc-500">
            Belum ada akun media sosial yang terhubung pada workspace ini. Klik salah satu tombol platform di atas untuk menghubungkan akun.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/50 text-zinc-500 font-semibold">
                  <th className="py-3 px-6">Platform</th>
                  <th className="py-3 px-6">Label / Brand</th>
                  <th className="py-3 px-6">Akun / Pengguna</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6">Sinkronisasi Terakhir</th>
                  <th className="py-3 px-6">Waktu Terdaftar</th>
                  <th className="py-3 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-zinc-700">
                {connections.map((conn) => (
                  <tr key={conn.id} className="hover:bg-zinc-50/60 transition-colors">
                    <td className="py-3.5 px-6 font-semibold uppercase tracking-wider text-[11px] text-zinc-900">
                      {conn.platform}
                    </td>
                    <td className="py-3.5 px-6">
                      {editingConnId === conn.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingLabelValue}
                            onChange={(e) => setEditingLabelValue(e.target.value)}
                            className="w-32 h-8 px-2 text-xs border border-zinc-300 rounded-lg focus:border-zinc-900 focus:outline-none bg-white"
                            placeholder="Label akun"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateLabel(conn.id)}
                            disabled={savingLabel}
                            className="p-1.5 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                            title="Simpan label"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingConnId(null)}
                            disabled={savingLabel}
                            className="p-1.5 rounded-lg bg-zinc-100 text-zinc-600 hover:bg-zinc-200 cursor-pointer"
                            title="Batal"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 group">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 border border-zinc-200 text-zinc-800">
                            <Tag className="w-2.5 h-2.5 text-zinc-400" />
                            {conn.account_label || 'Akun Utama'}
                          </span>
                          {!isViewer && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingConnId(conn.id);
                                setEditingLabelValue(conn.account_label || 'Akun Utama');
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-zinc-700 transition-opacity cursor-pointer"
                              title="Ubah label akun"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-6 font-medium text-xs text-zinc-900">
                      {conn.account_handle ? (
                        <span className="font-semibold text-zinc-800">{conn.account_handle}</span>
                      ) : conn.status === 'ACTIVE' ? (
                        <span className="text-zinc-500 italic">Akun Terhubung</span>
                      ) : (
                        <span className="text-amber-700/90 italic">Menunggu Otorisasi OAuth</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6">
                      <Badge
                        variant={conn.status === 'ACTIVE' ? 'success' : 'warning'}
                        size="sm"
                        dot
                      >
                        {conn.status === 'ACTIVE'
                          ? 'Aktif'
                          : conn.status === 'INITIATED' || !conn.status
                          ? 'Menunggu Otorisasi'
                          : conn.status}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-6 text-zinc-500 tabular-nums">
                      {conn.last_synced_at ? (
                        <div className="flex items-center gap-1.5 text-zinc-600">
                          <Clock className="w-3 h-3 text-zinc-400" />
                          <span>{formatLocalDateTime(conn.last_synced_at)}</span>
                        </div>
                      ) : (
                        <span className="text-zinc-400 italic">Belum disinkron</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-zinc-500 tabular-nums">
                      {formatLocalDate(conn.created_at || conn.createdAt)}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {isViewer ? (
                        <span className="text-zinc-400 text-[11px] italic">Hanya Baca</span>
                      ) : (
                        <div className="inline-flex items-center gap-3">
                          {conn.status !== 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => {
                                const platDef = SUPPORTED_PLATFORMS.find(
                                  (p) => p.id.toLowerCase() === (conn.platform || '').toLowerCase()
                                );
                                if (platDef) {
                                  setConnectError(null);
                                  setAuthFallbackUrl(null);
                                  setConnectAccountLabel(conn.account_label || 'Akun Utama');
                                  setConnectModalPlatform(platDef);
                                }
                              }}
                              className="text-zinc-800 hover:text-zinc-950 font-semibold text-xs hover:underline cursor-pointer"
                            >
                              Lanjutkan
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingDisconnectConnId(conn.id)}
                            disabled={disconnectingId === conn.id}
                            className="text-red-600 hover:text-red-700 font-semibold text-xs hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {disconnectingId === conn.id ? 'Memproses...' : 'Hapus'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Hubungkan Akun Media Sosial Baru */}
      <Modal
        isOpen={Boolean(connectModalPlatform)}
        onClose={() => {
          if (!connectingPlatform) {
            setConnectModalPlatform(null);
            setConnectError(null);
            setAuthFallbackUrl(null);
          }
        }}
        closeOnBackdrop={!connectingPlatform}
        closeOnEsc={!connectingPlatform}
        hideCloseButton={Boolean(connectingPlatform)}
        size="md"
        title={
          connectModalPlatform ? (
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-lg bg-white border border-zinc-200 flex items-center justify-center shadow-card shrink-0">
                {connectModalPlatform.iconSvg}
              </span>
              <span>Hubungkan Akun {connectModalPlatform.name}</span>
            </span>
          ) : undefined
        }
        description={
          <>
            Workspace: <strong className="text-zinc-800">{currentProject?.name || 'Default Project'}</strong>
          </>
        }
        footer={
          connectModalPlatform ? (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={Boolean(connectingPlatform)}
                onClick={() => {
                  setConnectModalPlatform(null);
                  setConnectError(null);
                  setAuthFallbackUrl(null);
                }}
              >
                Batal
              </Button>
              {authFallbackUrl ? (
                <a
                  href={authFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setConnectModalPlatform(null)}
                  className="h-9 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-card"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Halaman Otorisasi {connectModalPlatform.name}</span>
                </a>
              ) : (
                <Button
                  type="submit"
                  form="connect-social-form-settings"
                  size="sm"
                  isLoading={connectingPlatform === connectModalPlatform.id}
                  loadingText="Membuka Otorisasi..."
                  leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
                >
                  Lanjutkan ke {connectModalPlatform.name}
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {connectModalPlatform && (
          <form
            id="connect-social-form-settings"
            onSubmit={(e) => {
              e.preventDefault();
              handleConnect(connectModalPlatform.id, connectAccountLabel);
            }}
            className="space-y-4 text-xs"
          >
            {connectError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{connectError}</span>
              </div>
            )}

            {authFallbackUrl && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  Popup otomatis diblokir oleh browser Anda. Klik tombol <strong>Buka Halaman Otorisasi {connectModalPlatform.name}</strong> di bawah untuk melanjutkan login OAuth.
                </span>
              </div>
            )}

            <Input
              label="Label Akun / Identitas Brand"
              type="text"
              value={connectAccountLabel}
              onChange={(e) => setConnectAccountLabel(e.target.value)}
              placeholder="Contoh: Akun Utama, Channel Shorts, Toko Online..."
              hint={`Gunakan label ini untuk membedakan channel atau akun jika Anda mengelola beberapa akun ${connectModalPlatform.name} dalam satu brand/agensi.`}
              className="text-xs h-9"
              required
            />

            <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600 space-y-1">
              <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Otorisasi Terisolasi
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Koneksi ini akan dihubungkan secara eksklusif ke workspace <strong>{currentProject?.name}</strong>. Anda dapat memutuskan akun ini kapan saja.
              </p>
            </div>
          </form>
        )}
      </Modal>

      {/* Confirm Dialog: Putuskan Koneksi Akun Media Sosial */}
      <ConfirmDialog
        isOpen={Boolean(pendingDisconnectConnId)}
        onClose={() => setPendingDisconnectConnId(null)}
        onConfirm={confirmDisconnect}
        variant="danger"
        isLoading={Boolean(disconnectingId)}
        title="Putuskan Koneksi Akun?"
        description="Apakah Anda yakin ingin memutuskan koneksi akun media sosial ini? Riwayat metrik terkait akan dihapus."
        confirmLabel="Ya, Putuskan Koneksi"
      />
    </div>
  );
}
