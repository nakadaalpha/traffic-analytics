'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  FormField,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  SegmentedControl,
  SkeletonCard,
  Tabs,
  useToast,
} from '@/components/ui';
import {
  Activity,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Share2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';

interface AdminOverview {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  superadminCount: number;
  totalProjects: number;
  activeProjects: number;
  totalConnections: number;
  activeConnections: number;
  totalLeads: number;
  auditEvents24h: number;
}

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  username: string;
  jobTitle: string;
  avatarColor: string;
  systemRole: 'user' | 'superadmin';
  isSuspended: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  createdAt: string | null;
  workspaceCount: number;
}

interface AdminProjectRow {
  id: string;
  name: string;
  domain: string;
  isActive: boolean;
  ownerId: string | null;
  ownerName: string;
  ownerEmail: string;
  membersCount: number;
  connectionsCount: number;
  createdAt: string | null;
}

interface AdminConnectionRow {
  id: string;
  projectId: string;
  projectName: string;
  ownerEmail: string;
  platform: string;
  accountName: string;
  accountHandle: string;
  status: string;
  followersCount: number;
  lastSyncedAt: string | null;
  createdAt: string | null;
}

interface AdminAuditLogRow {
  id: string;
  adminUserId: string;
  adminName: string;
  adminUsername: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string;
  createdAt: string;
}

type AdminTab = 'users' | 'projects' | 'connections' | 'audit';

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('auth_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  return headers;
}

function formatDateTime(val: string | null | undefined): string {
  if (!val) return '-';
  const d = new Date(val.includes('T') ? val : val.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function SuperadminConsolePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [projects, setProjects] = useState<AdminProjectRow[]>([]);
  const [connections, setConnections] = useState<AdminConnectionRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);

  // Filters
  const [userQuery, setUserQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [projectQuery, setProjectQuery] = useState('');
  const [projectStatusFilter, setProjectStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [connQuery, setConnQuery] = useState('');
  const [connPlatformFilter, setConnPlatformFilter] = useState<'all' | 'youtube' | 'instagram' | 'facebook' | 'tiktok'>('all');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');

  // Step-Up Password Modal state for critical user mutations
  const [stepUpTarget, setStepUpTarget] = useState<{
    user: AdminUserRow;
    mode: 'suspend' | 'unsuspend' | 'promote' | 'demote';
  } | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [mutationReason, setMutationReason] = useState('');
  const [submittingStepUp, setSubmittingStepUp] = useState(false);

  // Confirm Dialog states
  const [revokeTarget, setRevokeTarget] = useState<AdminUserRow | null>(null);
  const [projectToggleTarget, setProjectToggleTarget] = useState<AdminProjectRow | null>(null);
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const fetchAllAdminData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const headers = getAuthHeaders();
      const [ovRes, uRes, pRes, cRes, aRes] = await Promise.all([
        fetch('/api/admin/overview', { headers, credentials: 'include' }),
        fetch(
          `/api/admin/users?q=${encodeURIComponent(userQuery)}&status=${userStatusFilter}&limit=100`,
          { headers, credentials: 'include' }
        ),
        fetch(
          `/api/admin/projects?q=${encodeURIComponent(projectQuery)}&status=${projectStatusFilter}&limit=100`,
          { headers, credentials: 'include' }
        ),
        fetch(
          `/api/admin/connections?q=${encodeURIComponent(connQuery)}&platform=${connPlatformFilter}&limit=100`,
          { headers, credentials: 'include' }
        ),
        fetch(
          `/api/admin/audit-logs?action=${encodeURIComponent(auditActionFilter)}&limit=100`,
          { headers, credentials: 'include' }
        ),
      ]);

      const [ovJson, uJson, pJson, cJson, aJson] = await Promise.all([
        ovRes.json().catch(() => null),
        uRes.json().catch(() => null),
        pRes.json().catch(() => null),
        cRes.json().catch(() => null),
        aRes.json().catch(() => null),
      ]);

      if (ovJson?.success) setOverview(ovJson.data);
      if (uJson?.success) setUsers(uJson.data || []);
      if (pJson?.success) setProjects(pJson.data || []);
      if (cJson?.success) setConnections(cJson.data || []);
      if (aJson?.success) setAuditLogs(aJson.data || []);
    } catch {
      toast.error('Gagal memuat data Superadmin Console');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    userQuery,
    userStatusFilter,
    projectQuery,
    projectStatusFilter,
    connQuery,
    connPlatformFilter,
    auditActionFilter,
    toast,
  ]);

  useEffect(() => {
    if (!authLoading && user?.systemRole === 'superadmin') {
      fetchAllAdminData(false);
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user?.systemRole, fetchAllAdminData]);

  const handleStepUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepUpTarget || !adminPassword) return;
    setSubmittingStepUp(true);
    try {
      const payload: Record<string, unknown> = {
        adminPassword,
        reason: mutationReason.trim() || undefined,
      };
      if (stepUpTarget.mode === 'suspend') payload.isSuspended = true;
      if (stepUpTarget.mode === 'unsuspend') payload.isSuspended = false;
      if (stepUpTarget.mode === 'promote') payload.systemRole = 'superadmin';
      if (stepUpTarget.mode === 'demote') payload.systemRole = 'user';

      const res = await fetch(`/api/admin/users/${stepUpTarget.user.id}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || 'Gagal memperbarui pengguna');
        return;
      }

      toast.success('Perubahan akun pengguna berhasil diterapkan dan dicatat di Audit Log');
      setStepUpTarget(null);
      setAdminPassword('');
      setMutationReason('');
      await fetchAllAdminData(true);
    } catch {
      toast.error('Terjadi kesalahan jaringan saat memperbarui pengguna');
    } finally {
      setSubmittingStepUp(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!revokeTarget) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${revokeTarget.id}/revoke-sessions`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || 'Gagal mencabut sesi pengguna');
        return;
      }
      toast.success(`Seluruh sesi ${revokeTarget.username} berhasil dicabut`);
      setRevokeTarget(null);
      await fetchAllAdminData(true);
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleProject = async () => {
    if (!projectToggleTarget) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/projects/${projectToggleTarget.id}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ isActive: !projectToggleTarget.isActive }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || 'Gagal memperbarui status workspace');
        return;
      }
      toast.success(
        `Workspace "${projectToggleTarget.name}" ${!projectToggleTarget.isActive ? 'diaktifkan' : 'dinonaktifkan'}`
      );
      setProjectToggleTarget(null);
      await fetchAllAdminData(true);
    } finally {
      setActionBusy(false);
    }
  };

  const handleGlobalSync = async () => {
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/sync/trigger', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || 'Gagal menjalankan sinkronisasi global');
        return;
      }
      toast.success('Sinkronisasi sosial media global berhasil dijalankan');
      setSyncConfirmOpen(false);
      await fetchAllAdminData(true);
    } finally {
      setActionBusy(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Superadmin Console"
          description="Memuat panel kontrol makro platform..."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <SkeletonCard />
      </div>
    );
  }

  if (!user || user.systemRole !== 'superadmin') {
    return (
      <div className="py-12">
        <EmptyState
          icon={<ShieldAlert className="w-6 h-6 text-rose-600" />}
          title="Akses Ditolak (403 Forbidden)"
          description="Halaman Superadmin Console hanya dapat diakses oleh akun dengan hak akses root system_role = 'superadmin'."
          action={
            <Button variant="primary" onClick={() => router.push('/dashboard')}>
              Kembali ke Dashboard
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Superadmin Console"
        description="Kontrol makro pengguna, tata kelola workspace, kesehatan integrasi sosial, dan audit log keamanan."
        badge={
          <Badge variant="danger" size="sm">
            <ShieldAlert className="w-3 h-3 mr-1 inline" />
            ROOT ACCESS
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => fetchAllAdminData(true)}
              isLoading={refreshing}
              leftIcon={<RefreshCw className="w-4 h-4" />}
            >
              Muat Ulang
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => setSyncConfirmOpen(true)}
              leftIcon={<Activity className="w-4 h-4" />}
            >
              Sync Global
            </Button>
          </div>
        }
      />

      {/* Platform KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-medium text-zinc-500 flex items-center justify-between">
              <span>Total Pengguna</span>
              <Users className="w-4 h-4 text-zinc-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-zinc-900 tabular-nums">
              {overview?.totalUsers ?? 0}
            </div>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              {overview?.activeUsers ?? 0} aktif · {overview?.suspendedUsers ?? 0} ditangguhkan
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-medium text-zinc-500 flex items-center justify-between">
              <span>Total Workspace</span>
              <Building2 className="w-4 h-4 text-zinc-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-zinc-900 tabular-nums">
              {overview?.totalProjects ?? 0}
            </div>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              {overview?.activeProjects ?? 0} workspace aktif
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-medium text-zinc-500 flex items-center justify-between">
              <span>Integrasi Sosial</span>
              <Share2 className="w-4 h-4 text-zinc-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-zinc-900 tabular-nums">
              {overview?.totalConnections ?? 0}
            </div>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              {overview?.activeConnections ?? 0} koneksi aktif
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-medium text-zinc-500 flex items-center justify-between">
              <span>Prospek & Audit (24j)</span>
              <ScrollText className="w-4 h-4 text-zinc-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-zinc-900 tabular-nums">
              {overview?.totalLeads ?? 0}
            </div>
            <p className="text-xs text-zinc-500 mt-1 tabular-nums">
              {overview?.auditEvents24h ?? 0} aktivitas admin dalam 24 jam
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Control Tabs */}
      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'users', label: 'Pengguna', icon: <Users className="w-3.5 h-3.5" />, count: users.length },
          { id: 'projects', label: 'Workspace', icon: <Building2 className="w-3.5 h-3.5" />, count: projects.length },
          { id: 'connections', label: 'Kesehatan Integrasi', icon: <Share2 className="w-3.5 h-3.5" />, count: connections.length },
          { id: 'audit', label: 'Audit Log', icon: <ScrollText className="w-3.5 h-3.5" />, count: auditLogs.length },
        ]}
      />

      {/* TAB 1: USERS */}
      {activeTab === 'users' && (
        <Card padding="none">
          <div className="p-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <SearchInput
              value={userQuery}
              onChange={setUserQuery}
              onClear={() => setUserQuery('')}
              placeholder="Cari nama, username, atau email pengguna..."
              className="w-full sm:w-80"
            />
            <SegmentedControl
              value={userStatusFilter}
              onChange={setUserStatusFilter}
              items={[
                { id: 'all', label: 'Semua' },
                { id: 'active', label: 'Aktif' },
                { id: 'suspended', label: 'Ditangguhkan' },
              ]}
            />
          </div>

          {users.length === 0 ? (
            <EmptyState
              title="Tidak ada pengguna ditemukan"
              description="Coba ubah kata kunci pencarian atau filter status pengguna."
              className="border-none rounded-none"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4">Pengguna</th>
                    <th className="py-3 px-4">Role Sistem</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-4">Login Terakhir</th>
                    <th className="py-3 px-4 text-right">Kontrol Keamanan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-xs">
                  {users.map((u) => {
                    const isSelf = u.id === user.id;
                    return (
                      <tr key={u.id} className="hover:bg-zinc-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-zinc-900">
                            {u.name}{' '}
                            {isSelf && (
                              <span className="text-[10px] font-medium text-zinc-400">(Anda)</span>
                            )}
                          </div>
                          <div className="text-zinc-500">
                            @{u.username} · {u.email}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {u.systemRole === 'superadmin' ? (
                            <Badge variant="danger" size="sm">
                              <ShieldCheck className="w-3 h-3 mr-1 inline" />
                              Superadmin
                            </Badge>
                          ) : (
                            <Badge variant="neutral" size="sm">
                              User
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {u.isSuspended ? (
                            <Badge variant="warning" size="sm">
                              Ditangguhkan
                            </Badge>
                          ) : (
                            <Badge variant="success" size="sm">
                              Aktif
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-zinc-700">
                          {u.workspaceCount}
                        </td>
                        <td className="py-3 px-4 text-zinc-600">
                          <div>{formatDateTime(u.lastLoginAt)}</div>
                          {u.lastLoginIp && (
                            <div className="text-[11px] font-mono text-zinc-400">{u.lastLoginIp}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setRevokeTarget(u)}
                              leftIcon={<KeyRound className="w-3.5 h-3.5" />}
                              title="Cabut seluruh sesi aktif pengguna"
                            >
                              Cabut Sesi
                            </Button>
                            {!isSelf && (
                              <>
                                <Button
                                  variant={u.isSuspended ? 'secondary' : 'danger'}
                                  size="sm"
                                  onClick={() =>
                                    setStepUpTarget({
                                      user: u,
                                      mode: u.isSuspended ? 'unsuspend' : 'suspend',
                                    })
                                  }
                                  leftIcon={
                                    u.isSuspended ? (
                                      <UserCheck className="w-3.5 h-3.5" />
                                    ) : (
                                      <UserX className="w-3.5 h-3.5" />
                                    )
                                  }
                                >
                                  {u.isSuspended ? 'Aktifkan' : 'Tangguhkan'}
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() =>
                                    setStepUpTarget({
                                      user: u,
                                      mode: u.systemRole === 'superadmin' ? 'demote' : 'promote',
                                    })
                                  }
                                >
                                  {u.systemRole === 'superadmin' ? 'Turunkan' : 'Promosi'}
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 2: PROJECTS */}
      {activeTab === 'projects' && (
        <Card padding="none">
          <div className="p-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <SearchInput
              value={projectQuery}
              onChange={setProjectQuery}
              onClear={() => setProjectQuery('')}
              placeholder="Cari nama workspace, domain, atau email pemilik..."
              className="w-full sm:w-80"
            />
            <SegmentedControl
              value={projectStatusFilter}
              onChange={setProjectStatusFilter}
              items={[
                { id: 'all', label: 'Semua' },
                { id: 'active', label: 'Aktif' },
                { id: 'inactive', label: 'Nonaktif' },
              ]}
            />
          </div>

          {projects.length === 0 ? (
            <EmptyState
              title="Tidak ada workspace ditemukan"
              description="Belum ada workspace yang cocok dengan filter saat ini."
              className="border-none rounded-none"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-4">Pemilik</th>
                    <th className="py-3 px-4">Anggota</th>
                    <th className="py-3 px-4">Koneksi Sosial</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-xs">
                  {projects.map((p) => (
                    <tr key={p.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900">{p.name}</div>
                        <div className="text-zinc-500 font-mono text-[11px]">
                          {p.domain || p.id}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-zinc-900 font-medium">{p.ownerName}</div>
                        <div className="text-zinc-500">{p.ownerEmail}</div>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-zinc-700">{p.membersCount}</td>
                      <td className="py-3 px-4 tabular-nums text-zinc-700">{p.connectionsCount}</td>
                      <td className="py-3 px-4">
                        {p.isActive ? (
                          <Badge variant="success" size="sm">Aktif</Badge>
                        ) : (
                          <Badge variant="neutral" size="sm">Nonaktif</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          variant={p.isActive ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => setProjectToggleTarget(p)}
                        >
                          {p.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: CONNECTIONS */}
      {activeTab === 'connections' && (
        <Card padding="none">
          <div className="p-4 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <SearchInput
              value={connQuery}
              onChange={setConnQuery}
              onClear={() => setConnQuery('')}
              placeholder="Cari akun sosial, handle, atau nama workspace..."
              className="w-full lg:w-80"
            />
            <SegmentedControl
              value={connPlatformFilter}
              onChange={setConnPlatformFilter}
              items={[
                { id: 'all', label: 'Semua' },
                { id: 'youtube', label: 'YouTube' },
                { id: 'instagram', label: 'Instagram' },
                { id: 'facebook', label: 'Facebook' },
                { id: 'tiktok', label: 'TikTok' },
              ]}
            />
          </div>

          {connections.length === 0 ? (
            <EmptyState
              title="Tidak ada integrasi sosial"
              description="Belum ada koneksi sosial media yang terdaftar pada filter ini."
              className="border-none rounded-none"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4">Platform & Akun</th>
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-4">Followers / Subs</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Sinkronisasi Terakhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-xs">
                  {connections.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <Badge variant="info" size="sm" className="uppercase">
                            {c.platform}
                          </Badge>
                          <span className="font-semibold text-zinc-900">{c.accountName}</span>
                        </div>
                        {c.accountHandle && (
                          <div className="text-zinc-500 mt-0.5">@{c.accountHandle}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-zinc-900 font-medium">{c.projectName}</div>
                        <div className="text-zinc-500">{c.ownerEmail}</div>
                      </td>
                      <td className="py-3 px-4 tabular-nums font-medium text-zinc-900">
                        {c.followersCount.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4">
                        {c.status === 'active' ? (
                          <Badge variant="success" size="sm">
                            <CheckCircle2 className="w-3 h-3 mr-1 inline" />
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="warning" size="sm">{c.status}</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-600">
                        {formatDateTime(c.lastSyncedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <Card padding="none">
          <div className="p-4 border-b border-zinc-200 flex items-center justify-between gap-3 overflow-x-auto">
            <SegmentedControl
              value={auditActionFilter}
              onChange={setAuditActionFilter}
              items={[
                { id: 'all', label: 'Semua Aksi' },
                { id: 'USER_STATUS_UPDATED', label: 'Suspend/Aktif' },
                { id: 'USER_ROLE_UPDATED', label: 'Ubah Role' },
                { id: 'USER_SESSIONS_REVOKED', label: 'Cabut Sesi' },
                { id: 'PROJECT_STATUS_UPDATED', label: 'Workspace' },
                { id: 'GLOBAL_SYNC_TRIGGERED', label: 'Global Sync' },
              ]}
            />
          </div>

          {auditLogs.length === 0 ? (
            <EmptyState
              title="Belum ada catatan audit"
              description="Seluruh tindakan kritis Superadmin akan tercatat secara permanen di sini."
              className="border-none rounded-none"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4">Waktu</th>
                    <th className="py-3 px-4">Superadmin</th>
                    <th className="py-3 px-4">Aksi</th>
                    <th className="py-3 px-4">Target</th>
                    <th className="py-3 px-4">Metadata</th>
                    <th className="py-3 px-4">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap text-zinc-600">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-zinc-900">{log.adminName}</div>
                        <div className="text-zinc-500">@{log.adminUsername}</div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="neutral" size="sm" className="font-mono">
                          {log.action}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-700">
                        {log.targetType}:{log.targetId}
                      </td>
                      <td className="py-3 px-4 max-w-xs truncate text-zinc-500 font-mono text-[11px]">
                        {log.metadata ? JSON.stringify(log.metadata) : '-'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-500">
                        {log.ipAddress}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Step-Up Password Modal for Critical User Mutations */}
      <Modal
        isOpen={Boolean(stepUpTarget)}
        onClose={() => {
          setStepUpTarget(null);
          setAdminPassword('');
          setMutationReason('');
        }}
        title="Verifikasi Step-Up Superadmin"
        description={
          stepUpTarget
            ? `Konfirmasi kata sandi Superadmin Anda untuk ${
                stepUpTarget.mode === 'suspend'
                  ? `menangguhkan akun @${stepUpTarget.user.username}`
                  : stepUpTarget.mode === 'unsuspend'
                  ? `mengaktifkan kembali akun @${stepUpTarget.user.username}`
                  : stepUpTarget.mode === 'promote'
                  ? `mempromosikan @${stepUpTarget.user.username} menjadi Superadmin`
                  : `menurunkan @${stepUpTarget.user.username} menjadi User biasa`
              }.`
            : undefined
        }
        size="md"
      >
        <form onSubmit={handleStepUpSubmit} className="space-y-4">
          <FormField label="Alasan Perubahan (Opsional)" id="stepup-reason">
            <Input
              id="stepup-reason"
              value={mutationReason}
              onChange={(e) => setMutationReason(e.target.value)}
              placeholder="Contoh: Pelanggaran kebijakan atau rotasi akses tim"
            />
          </FormField>

          <FormField
            label="Kata Sandi Superadmin Anda"
            id="stepup-password"
            required
            hint="Wajib diisi sebagai verifikasi ulang sebelum eksekusi hak akses root."
          >
            <Input
              id="stepup-password"
              type="password"
              required
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Masukkan kata sandi akun Anda"
              leftIcon={<Lock className="w-4 h-4" />}
            />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setStepUpTarget(null);
                setAdminPassword('');
                setMutationReason('');
              }}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant={
                stepUpTarget?.mode === 'suspend' || stepUpTarget?.mode === 'demote'
                  ? 'danger'
                  : 'primary'
              }
              isLoading={submittingStepUp}
            >
              Konfirmasi & Eksekusi
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Revoke Sessions */}
      <ConfirmDialog
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={handleRevokeSessions}
        title="Cabut Seluruh Sesi Pengguna?"
        description={
          revokeTarget
            ? `Semua token sesi aktif milik @${revokeTarget.username} akan langsung tidak berlaku dan pengguna harus login ulang.`
            : ''
        }
        confirmLabel="Cabut Semua Sesi"
        variant="danger"
        isLoading={actionBusy}
      />

      {/* Confirm Toggle Workspace Status */}
      <ConfirmDialog
        isOpen={Boolean(projectToggleTarget)}
        onClose={() => setProjectToggleTarget(null)}
        onConfirm={handleToggleProject}
        title={
          projectToggleTarget?.isActive ? 'Nonaktifkan Workspace?' : 'Aktifkan Workspace?'
        }
        description={
          projectToggleTarget
            ? `Status workspace "${projectToggleTarget.name}" akan diubah dan dicatat ke Audit Log.`
            : ''
        }
        confirmLabel={projectToggleTarget?.isActive ? 'Nonaktifkan' : 'Aktifkan'}
        variant={projectToggleTarget?.isActive ? 'danger' : 'primary'}
        isLoading={actionBusy}
      />

      {/* Confirm Global Sync */}
      <ConfirmDialog
        isOpen={syncConfirmOpen}
        onClose={() => setSyncConfirmOpen(false)}
        onConfirm={handleGlobalSync}
        title="Jalankan Sinkronisasi Sosial Global?"
        description="Sistem akan memicu job sinkronisasi metrik sosial media untuk seluruh koneksi aktif di platform."
        confirmLabel="Jalankan Sync"
        variant="primary"
        isLoading={actionBusy}
      />
    </div>
  );
}
