'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  PageHeader,
  Select,
  Tabs,
  useToast,
} from '@/components/ui';
import {
  User as UserIcon,
  ShieldCheck,
  SlidersHorizontal,
  AlertTriangle,
  KeyRound,
  Lock,
  Copy,
  Check,
  Download,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  RefreshCw,
  LogOut,
  Globe,
  Layers,
  Trash2,
  Briefcase,
  Clock,
  ExternalLink,
  Share2,
} from 'lucide-react';
import { SocialConnectionsManager } from '@/components/social/SocialConnectionsManager';

type SettingsTab = 'profile' | 'security' | 'connections' | 'preferences' | 'privacy';

interface FeedbackMessage {
  type: 'success' | 'error';
  text: string;
}

function FeedbackBanner({ feedback }: { feedback: FeedbackMessage | null }) {
  if (!feedback) return null;
  const isSuccess = feedback.type === 'success';
  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      className={`p-3 rounded-xl text-xs font-medium border flex items-center gap-2 ${
        isSuccess
          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
          : 'bg-rose-50 border-rose-200 text-rose-700'
      }`}
    >
      {isSuccess ? (
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" />
      ) : (
        <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" aria-hidden="true" />
      )}
      <span>{feedback.text}</span>
    </div>
  );
}

const AVATAR_COLOR_MAP: Record<string, { label: string; bg: string; ring: string }> = {
  zinc: { label: 'Obsidian', bg: 'bg-zinc-900', ring: 'ring-zinc-900' },
  indigo: { label: 'Indigo', bg: 'bg-indigo-600', ring: 'ring-indigo-600' },
  emerald: { label: 'Emerald', bg: 'bg-emerald-600', ring: 'ring-emerald-600' },
  amber: { label: 'Amber', bg: 'bg-amber-600', ring: 'ring-amber-600' },
  rose: { label: 'Rose', bg: 'bg-rose-600', ring: 'ring-rose-600' },
  sky: { label: 'Sky', bg: 'bg-sky-600', ring: 'ring-sky-600' },
};

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Jakarta', label: 'WIB — Asia/Jakarta (UTC+7)' },
  { value: 'Asia/Makassar', label: 'WITA — Asia/Makassar (UTC+8)' },
  { value: 'Asia/Jayapura', label: 'WIT — Asia/Jayapura (UTC+9)' },
  { value: 'Asia/Singapore', label: 'SGT — Asia/Singapore (UTC+8)' },
  { value: 'UTC', label: 'UTC — Coordinated Universal Time (UTC+0)' },
];

export default function SettingsPage() {
  const { user, login, refreshUser, logout } = useAuth();
  const { projects } = useProject();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  const getHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    const storedToken = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
    if (storedToken) h['Authorization'] = `Bearer ${storedToken}`;
    return h;
  }, []);

  // Refresh profil lengkap saat masuk ke /dashboard/settings & dukung deep-link ?tab=connections
  useEffect(() => {
    refreshUser();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (
        tabParam === 'connections' ||
        params.get('status') === 'success' ||
        params.get('connected_account_id') ||
        params.get('connectedAccountId')
      ) {
        setActiveTab('connections');
      } else if (tabParam === 'security' || tabParam === 'preferences' || tabParam === 'privacy') {
        setActiveTab(tabParam);
      }
    }
  }, [refreshUser]);

  // -------------------------------------------------------------
  // Tab 1: General Profile State
  // -------------------------------------------------------------
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [avatarColor, setAvatarColor] = useState('zinc');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [identityConfirmPassword, setIdentityConfirmPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setUsername(user.username || '');
      setEmail(user.email || '');
      setJobTitle(user.jobTitle || '');
      setAvatarColor(user.avatarColor || 'zinc');
      setTimezone(user.timezone || 'Asia/Jakarta');
    }
  }, [user]);

  const isIdentitySensitiveChanged =
    Boolean(user) &&
    (email.trim().toLowerCase() !== (user?.email || '').toLowerCase() ||
      username.trim().toLowerCase() !== (user?.username || '').toLowerCase());

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);
    setProfileSaving(true);

    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: getHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          jobTitle: jobTitle.trim(),
          avatarColor,
          timezone,
          currentPassword: isIdentitySensitiveChanged ? identityConfirmPassword : undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.data) {
        login({ token: json.token, user: { ...user, ...json.data } });
        setIdentityConfirmPassword('');
        const msg = json.message || 'Profil berhasil diperbarui.';
        setProfileFeedback({ type: 'success', text: msg });
        toast.success(msg);
      } else {
        const errText = json?.error || 'Gagal memperbarui profil.';
        setProfileFeedback({ type: 'error', text: errText });
        toast.error(errText);
      }
    } catch (err: any) {
      const errText = err.message || 'Gagal terhubung ke server.';
      setProfileFeedback({ type: 'error', text: errText });
      toast.error(errText);
    } finally {
      setProfileSaving(false);
    }
  };

  // -------------------------------------------------------------
  // Tab 2: Security, Sessions & Backup Recovery Codes State
  // -------------------------------------------------------------
  const [rcStatus, setRcStatus] = useState<{
    remainingCount: number;
    totalCount: number;
    lastGeneratedAt: string | null;
  } | null>(null);
  const [loadingRcStatus, setLoadingRcStatus] = useState(true);
  const [regenPassword, setRegenPassword] = useState('');
  const [regenLoading, setRegenLoading] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [revokingSessions, setRevokingSessions] = useState(false);
  const [revokeFeedback, setRevokeFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleKeyEvent = (e: React.KeyboardEvent) => {
    setCapsLockActive(e.getModifierState('CapsLock'));
  };

  const passwordCriteria = useMemo(
    () => ({
      minLength: newPassword.length >= 8,
      hasUpper: /[A-Z]/.test(newPassword),
      hasLower: /[a-z]/.test(newPassword),
      hasNumber: /[0-9]/.test(newPassword),
      hasSpecial: /[^A-Za-z0-9]/.test(newPassword),
    }),
    [newPassword]
  );

  const isPasswordStrong =
    passwordCriteria.minLength &&
    passwordCriteria.hasUpper &&
    passwordCriteria.hasLower &&
    passwordCriteria.hasNumber &&
    passwordCriteria.hasSpecial;

  const fetchRecoveryStatus = useCallback(async () => {
    try {
      setLoadingRcStatus(true);
      const res = await fetch('/api/auth/recovery-codes/status', {
        headers: getHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setRcStatus(json.data);
      }
    } catch {
    } finally {
      setLoadingRcStatus(false);
    }
  }, [getHeaders]);

  useEffect(() => {
    fetchRecoveryStatus();
  }, [fetchRecoveryStatus]);

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegenError(null);
    setRegenLoading(true);
    try {
      const res = await fetch('/api/auth/recovery-codes/regenerate', {
        method: 'POST',
        headers: getHeaders(),
        credentials: 'include',
        body: JSON.stringify({ currentPassword: regenPassword }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && Array.isArray(json.recoveryCodes)) {
        setNewRecoveryCodes(json.recoveryCodes);
        setRegenPassword('');
        fetchRecoveryStatus();
        toast.success('3 kode pemulihan baru berhasil dibuat. Segera simpan di tempat aman.');
      } else {
        const errText = json?.error || 'Gagal membuat ulang kode pemulihan.';
        setRegenError(errText);
        toast.error(errText);
      }
    } catch (err: any) {
      setRegenError(err.message || 'Gagal terhubung ke server.');
    } finally {
      setRegenLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (!isPasswordStrong) {
      setPwdFeedback({
        type: 'error',
        text: 'Kata sandi baru minimal 8 karakter dan wajib memuat huruf besar, kecil, angka, serta simbol.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'error', text: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }

    setPwdLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: getHeaders(),
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const msg = json.message || 'Kata sandi berhasil diperbarui.';
        setPwdFeedback({ type: 'success', text: msg });
        toast.success(msg);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        const errText = json?.error || 'Gagal memperbarui kata sandi.';
        setPwdFeedback({ type: 'error', text: errText });
        toast.error(errText);
      }
    } catch (err: any) {
      setPwdFeedback({ type: 'error', text: err.message || 'Gagal terhubung ke server.' });
    } finally {
      setPwdLoading(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingSessions(true);
    setRevokeFeedback(null);
    try {
      const res = await fetch('/api/auth/revoke-sessions', {
        method: 'POST',
        headers: getHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        if (json.token && user) {
          login({ token: json.token, user });
        }
        const msg = json.message || 'Semua sesi di perangkat lain berhasil diputus.';
        setRevokeFeedback({ type: 'success', text: msg });
        toast.success(msg);
      } else {
        const errText = json?.error || 'Gagal memutus sesi perangkat lain.';
        setRevokeFeedback({ type: 'error', text: errText });
        toast.error(errText);
      }
    } catch (err: any) {
      setRevokeFeedback({ type: 'error', text: err.message || 'Gagal terhubung ke server.' });
    } finally {
      setRevokingSessions(false);
    }
  };

  // -------------------------------------------------------------
  // Tab 3: Workflow & Analytics Preferences State
  // -------------------------------------------------------------
  const [defaultProjectId, setDefaultProjectId] = useState<string>('');
  const [defaultPeriod, setDefaultPeriod] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [defaultLeadsView, setDefaultLeadsView] = useState<'kanban' | 'table'>('kanban');
  const [syncMode, setSyncMode] = useState<'realtime' | 'saver'>('realtime');
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefFeedback, setPrefFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (user?.preferences) {
      setDefaultProjectId(user.preferences.defaultProjectId || '');
      setDefaultPeriod(user.preferences.defaultPeriod || '30d');
      setDefaultLeadsView(user.preferences.defaultLeadsView || 'kanban');
      setSyncMode(user.preferences.syncMode || 'realtime');
    }
  }, [user]);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefFeedback(null);
    setPrefSaving(true);
    try {
      const res = await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: getHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          defaultProjectId: defaultProjectId || null,
          defaultPeriod,
          defaultLeadsView,
          syncMode,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.data) {
        if (user) {
          login({ user: { ...user, preferences: json.data } });
        }
        const msg = json.message || 'Preferensi kerja berhasil disimpan.';
        setPrefFeedback({ type: 'success', text: msg });
        toast.success(msg);
      } else {
        const errText = json?.error || 'Gagal menyimpan preferensi.';
        setPrefFeedback({ type: 'error', text: errText });
        toast.error(errText);
      }
    } catch (err: any) {
      setPrefFeedback({ type: 'error', text: err.message || 'Gagal terhubung ke server.' });
    } finally {
      setPrefSaving(false);
    }
  };

  // -------------------------------------------------------------
  // Tab 4: Privacy Export & Account Deletion State
  // -------------------------------------------------------------
  const [exportingData, setExportingData] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteUsernameConfirm, setDeleteUsernameConfirm] = useState('');
  const [deletePasswordConfirm, setDeletePasswordConfirm] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openDeleteModal = () => {
    setDeleteUsernameConfirm('');
    setDeletePasswordConfirm('');
    setDeleteError(null);
    setIsDeleteModalOpen(true);
  };

  const handleExportAccountData = async () => {
    setExportingData(true);
    try {
      const res = await fetch('/api/auth/export-data', {
        headers: getHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json) {
        const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `firenalytics-account-data-${user?.username || 'user'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success('Arsip data akun (.json) berhasil diunduh.');
      } else {
        toast.error(json?.error || 'Gagal mengekspor data akun.');
      }
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeletingAccount(true);
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        headers: getHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          confirmUsername: deleteUsernameConfirm.trim(),
          currentPassword: deletePasswordConfirm,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        await logout();
      } else {
        setDeleteError(json?.error || 'Gagal menghapus akun.');
      }
    } catch (err: any) {
      setDeleteError(err.message || 'Gagal terhubung ke server.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const currentAvatarTheme = AVATAR_COLOR_MAP[avatarColor] || AVATAR_COLOR_MAP.zinc;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <PageHeader
        title="Profil User & Pengaturan Akun"
        description="Kelola identitas personal, keamanan sesi, kode darurat, preferensi analitik, dan privasi data Anda"
        actions={
          <Link
            href="/dashboard/projects"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-zinc-700 hover:text-zinc-900 bg-white border border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50 shadow-card transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-zinc-500" />
            <span>Pengaturan Workspace &amp; API Keys</span>
            <ExternalLink className="w-3 h-3 text-zinc-400" />
          </Link>
        }
      />

      {/* User Identity Banner */}
      <Card padding="md" className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`w-12 h-12 rounded-full ${currentAvatarTheme.bg} text-white font-bold text-lg flex items-center justify-center shrink-0 shadow-sm`}
          >
            {user?.username ? user.username.charAt(0).toUpperCase() : <UserIcon className="w-5 h-5" />}
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-zinc-900">{user?.name || user?.username || 'Pengelola'}</h2>
              {user?.jobTitle && (
                <Badge variant="neutral" size="sm" className="rounded-md">
                  <Briefcase className="w-2.5 h-2.5 text-zinc-500" />
                  {user.jobTitle}
                </Badge>
              )}
              <Badge variant={user?.emailVerified ? 'success' : 'warning'} size="sm" dot>
                {user?.emailVerified ? 'Email Terverifikasi' : 'Belum Verifikasi Email'}
              </Badge>
            </div>
            <p className="text-xs text-zinc-500 font-mono">
              @{user?.username} · {user?.email}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-zinc-500 bg-zinc-50 border border-zinc-200 px-3 py-1.5 rounded-xl">
          <Clock className="w-3.5 h-3.5 text-zinc-400" />
          <span>Zona Waktu: <strong className="text-zinc-800">{user?.timezone || 'Asia/Jakarta'}</strong></span>
        </div>
      </Card>

      {/* Tab Navigation Bar */}
      <Tabs
        ariaLabel="Kategori pengaturan akun"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'profile', label: 'Profil & Workspace', icon: <UserIcon className="w-3.5 h-3.5" /> },
          { id: 'security', label: 'Keamanan & Sesi', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { id: 'connections', label: 'Koneksi Media Sosial', icon: <Share2 className="w-3.5 h-3.5" /> },
          { id: 'preferences', label: 'Preferensi Analitik', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
          { id: 'privacy', label: 'Privasi & Hapus Akun', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
        ]}
      />

      {/* TAB 3: KONEKSI MEDIA SOSIAL */}
      {activeTab === 'connections' && <SocialConnectionsManager />}

      {/* TAB 1: PROFIL & WORKSPACE */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card padding="md" className="lg:col-span-2 space-y-5">
            <CardHeader>
              <div>
                <CardTitle>Informasi Identitas Personal</CardTitle>
                <CardDescription>
                  Informasi ini ditampilkan di dashboard kolaborasi tim Anda.
                </CardDescription>
              </div>
            </CardHeader>

            <FeedbackBanner feedback={profileFeedback} />

            <form onSubmit={handleSaveProfile} autoComplete="off" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Nama Lengkap"
                  type="text"
                  name="profile_display_name"
                  autoComplete="off"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
                <Input
                  label="Jabatan / Peran Tim"
                  type="text"
                  name="profile_job_title"
                  autoComplete="off"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Contoh: Growth Lead, Sales Admin, Founder"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Username"
                  type="text"
                  name="profile_handle_edit"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  required
                  minLength={3}
                  className="font-mono text-xs"
                />
                <Input
                  label="Alamat Email"
                  type="email"
                  name="profile_email_edit"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="font-mono text-xs"
                />
              </div>

              {isIdentitySensitiveChanged && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-[11px] font-semibold text-amber-800">
                    Konfirmasi Keamanan: Mengubah email atau username memerlukan kata sandi saat ini
                  </p>
                  <Input
                    type="password"
                    name="identity_confirm_secret"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={identityConfirmPassword}
                    onChange={(e) => setIdentityConfirmPassword(e.target.value)}
                    placeholder="Masukkan kata sandi saat ini..."
                    required
                    className="border-amber-300 text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <Select
                  label="Zona Waktu Pelaporan"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  options={TIMEZONE_OPTIONS}
                  className="text-xs"
                />

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-700 leading-tight">
                    Warna Aksen Avatar Inisial
                  </label>
                  <div className="flex items-center gap-2 pt-1.5">
                    {Object.entries(AVATAR_COLOR_MAP).map(([key, theme]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAvatarColor(key)}
                        title={theme.label}
                        aria-label={`Pilih warna ${theme.label}`}
                        className={`w-7 h-7 rounded-full ${theme.bg} transition-all cursor-pointer flex items-center justify-center ${
                          avatarColor === key ? `ring-2 ring-offset-2 ${theme.ring}` : 'opacity-75 hover:opacity-100'
                        }`}
                      >
                        {avatarColor === key && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <Button type="submit" isLoading={profileSaving} loadingText="Menyimpan...">
                  Simpan Perubahan Profil
                </Button>
              </div>
            </form>
          </Card>

          {/* Ringkasan Keanggotaan Workspace */}
          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-zinc-600" />
                <span>Akses Workspace</span>
              </CardTitle>
              <span className="text-[11px] font-mono text-zinc-500">
                {(user?.workspaces || projects).length} proyek
              </span>
            </div>
            <CardDescription className="mt-0">
              Daftar workspace tempat akun Anda terdaftar beserta peran RBAC aktif.
            </CardDescription>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(user?.workspaces || projects.map((p) => ({ id: p.id, name: p.name, role: p.role, isActive: p.isActive }))).map(
                (ws) => (
                  <div
                    key={ws.id}
                    className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 truncate">{ws.name}</div>
                      <div className="text-[10px] font-mono text-zinc-400 truncate">{ws.id}</div>
                    </div>
                    <Badge
                      variant={
                        ws.role === 'owner' ? 'success' : ws.role === 'editor' ? 'info' : 'neutral'
                      }
                      size="sm"
                      className="uppercase shrink-0"
                    >
                      {ws.role}
                    </Badge>
                  </div>
                )
              )}
            </div>
            <Link
              href="/dashboard/projects"
              className="w-full border border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300 text-zinc-700 font-medium text-xs h-9 px-3 rounded-xl shadow-card transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Kelola Semua Workspace</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </Card>
        </div>
      )}

      {/* TAB 2: KEAMANAN & SESI */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Global Session Revocation & Audit Card */}
          <Card padding="md" className="space-y-4">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-zinc-700" />
                  <span>Tata Kelola Sesi &amp; Jejak Masuk</span>
                </CardTitle>
                <CardDescription>
                  Pantau aktivitas masuk terakhir dan putuskan akses di seluruh perangkat lain kapan saja.
                </CardDescription>
              </div>
              <Button
                onClick={handleRevokeOtherSessions}
                isLoading={revokingSessions}
                loadingText="Memutus sesi..."
                leftIcon={<LogOut className="w-3.5 h-3.5" />}
                size="sm"
              >
                Keluar dari Semua Perangkat Lain
              </Button>
            </CardHeader>

            <FeedbackBanner feedback={revokeFeedback} />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Login Terakhir</div>
                <div className="font-mono text-zinc-800 mt-1">
                  {user?.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('id-ID') : 'Sesi saat ini'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Subnet IP Tersamarkan</div>
                <div className="font-mono text-zinc-800 mt-1">{user?.lastLoginIp || 'Anonim (UU PDP)'}</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Enkripsi Sandi</div>
                <div className="font-mono text-zinc-800 mt-1">PBKDF2 SHA-256 (100k)</div>
              </div>
            </div>
          </Card>

          {/* Backup Recovery Codes Management */}
          <Card padding="md" className="space-y-4">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  <span>Kode Pemulihan Darurat (*Backup Recovery Codes*)</span>
                </CardTitle>
                <CardDescription className="max-w-xl">
                  Kode sekali pakai untuk memulihkan akun di <code className="font-mono text-zinc-700">/forgot-password</code> tanpa ketergantungan pada SMTP/email.
                </CardDescription>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-700 shrink-0">
                {loadingRcStatus ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
                ) : (
                  <>
                    Sisa Aktif:{' '}
                    <strong className={rcStatus?.remainingCount ? 'text-emerald-700' : 'text-amber-600'}>
                      {rcStatus?.remainingCount ?? 0} / {rcStatus?.totalCount ?? 0}
                    </strong>
                  </>
                )}
              </div>
            </CardHeader>

            {newRecoveryCodes && (
              <div className="p-4 rounded-xl bg-zinc-900 text-zinc-100 space-y-3 border border-zinc-800">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    Kode Baru Dibuat — Simpan Sekarang (Hanya Ditampilkan Sekali)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs">
                  {newRecoveryCodes.map((code) => (
                    <div
                      key={code}
                      className="px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-center tracking-wider font-semibold select-all"
                    >
                      {code}
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(newRecoveryCodes.join('\n'));
                      setCopiedCodes(true);
                      toast.success('Kode pemulihan berhasil disalin.');
                      setTimeout(() => setCopiedCodes(false), 2000);
                    }}
                    className="bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-medium px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCodes ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCodes ? 'Tersalin!' : 'Salin Semua'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob(
                        [
                          `Firenalytics - Kode Pemulihan Darurat (@${user?.username || 'account'})\n` +
                            newRecoveryCodes.join('\n') +
                            '\n',
                        ],
                        { type: 'text/plain;charset=utf-8' }
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `firenalytics-recovery-${user?.username || 'account'}.txt`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast.success('File kode pemulihan (.txt) diunduh.');
                    }}
                    className="bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-medium px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh .txt</span>
                  </button>
                </div>
              </div>
            )}

            {regenError && <FeedbackBanner feedback={{ type: 'error', text: regenError }} />}

            <form onSubmit={handleRegenerateCodes} autoComplete="off" className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Input
                type="password"
                name="regen_recovery_secret"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={regenPassword}
                onChange={(e) => setRegenPassword(e.target.value)}
                placeholder="Konfirmasi kata sandi saat ini untuk buat 3 kode baru..."
                required
                wrapperClassName="flex-1"
                className="text-xs h-9"
              />
              <Button
                type="submit"
                isLoading={regenLoading}
                disabled={!regenPassword}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                size="md"
              >
                Buat Ulang 3 Kode Baru
              </Button>
            </form>
          </Card>

          {/* Change Password Card */}
          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-zinc-700" />
                <span>Ubah Kata Sandi</span>
              </CardTitle>
              {capsLockActive && (
                <Badge variant="warning" size="sm" className="animate-pulse">
                  ⇪ Caps Lock Aktif
                </Badge>
              )}
            </div>

            <FeedbackBanner feedback={pwdFeedback} />

            <form onSubmit={handleChangePassword} autoComplete="off" className="space-y-3.5">
              <Input
                label="Kata Sandi Saat Ini"
                type={showPasswords ? 'text' : 'password'}
                name="change_pwd_current"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                onKeyUp={handleKeyEvent}
                onKeyDown={handleKeyEvent}
                required
                className="text-xs"
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPasswords(!showPasswords)}
                    aria-label={showPasswords ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="text-zinc-400 hover:text-zinc-700 cursor-pointer p-1"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Kata Sandi Baru"
                  type={showPasswords ? 'text' : 'password'}
                  name="change_pwd_new"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onKeyUp={handleKeyEvent}
                  onKeyDown={handleKeyEvent}
                  required
                  className="text-xs"
                />
                <Input
                  label="Konfirmasi Sandi Baru"
                  type={showPasswords ? 'text' : 'password'}
                  name="change_pwd_confirm"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyUp={handleKeyEvent}
                  onKeyDown={handleKeyEvent}
                  required
                  className="text-xs"
                />
              </div>

              {newPassword && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] pt-1">
                  <span className={passwordCriteria.minLength ? 'text-emerald-700 font-medium' : 'text-zinc-400'}>
                    ✓ Min. 8 Karakter
                  </span>
                  <span
                    className={
                      passwordCriteria.hasUpper && passwordCriteria.hasLower ? 'text-emerald-700 font-medium' : 'text-zinc-400'
                    }
                  >
                    ✓ Besar &amp; Kecil
                  </span>
                  <span className={passwordCriteria.hasNumber ? 'text-emerald-700 font-medium' : 'text-zinc-400'}>
                    ✓ Angka (0-9)
                  </span>
                  <span className={passwordCriteria.hasSpecial ? 'text-emerald-700 font-medium' : 'text-zinc-400'}>
                    ✓ Simbol Khusus
                  </span>
                </div>
              )}

              <Button type="submit" isLoading={pwdLoading} loadingText="Menyimpan...">
                Simpan Kata Sandi Baru
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* TAB 3: PREFERENSI ANALITIK & CRM */}
      {activeTab === 'preferences' && (
        <Card padding="md" className="space-y-5 max-w-3xl">
          <CardHeader>
            <div>
              <CardTitle>Preferensi Alur Kerja Analitik &amp; CRM</CardTitle>
              <CardDescription>
                Pengaturan tersimpan di database agar konsisten saat Anda masuk dari perangkat mana pun.
              </CardDescription>
            </div>
          </CardHeader>

          <FeedbackBanner feedback={prefFeedback} />

          <form onSubmit={handleSavePreferences} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Default Workspace Saat Login"
                value={defaultProjectId}
                onChange={(e) => setDefaultProjectId(e.target.value)}
                options={[
                  { value: '', label: 'Otomatis (Workspace Terakhir / Pertama)' },
                  ...projects.map((p) => ({ value: p.id, label: p.name })),
                ]}
                className="text-xs"
              />

              <Select
                label="Default Periode Analitik"
                value={defaultPeriod}
                onChange={(e) => setDefaultPeriod(e.target.value as any)}
                options={[
                  { value: '7d', label: '7 Hari Terakhir' },
                  { value: '30d', label: '30 Hari Terakhir (Direkomendasikan)' },
                  { value: '90d', label: '90 Hari Terakhir' },
                  { value: 'all', label: 'Semua Waktu' },
                ]}
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Tampilan Default CRM Leads"
                value={defaultLeadsView}
                onChange={(e) => setDefaultLeadsView(e.target.value as any)}
                options={[
                  { value: 'kanban', label: 'Papan Pipeline Kanban' },
                  { value: 'table', label: 'Tabel Kompak 5-Kolom' },
                ]}
                className="text-xs"
              />

              <Select
                label="Mode Sinkronisasi Real-Time"
                value={syncMode}
                onChange={(e) => setSyncMode(e.target.value as any)}
                options={[
                  { value: 'realtime', label: 'Standar Real-Time (Interval 12d, HTTP 304)' },
                  { value: 'saver', label: 'Mode Hemat Bandwidth (Interval 60d)' },
                ]}
                className="text-xs"
              />
            </div>

            <div className="pt-2">
              <Button type="submit" isLoading={prefSaving} loadingText="Menyimpan...">
                Simpan Preferensi
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* TAB 4: PRIVASI & ZONA BERBAHAYA */}
      {activeTab === 'privacy' && (
        <div className="space-y-6 max-w-3xl">
          {/* UU PDP / GDPR Data Portability Export */}
          <Card padding="md" className="space-y-3">
            <CardTitle>Portabilitas Data Pribadi (UU PDP &amp; GDPR)</CardTitle>
            <CardDescription>
              Sesuai regulasi UU PDP No. 27/2022 &amp; GDPR Pasal 20, Anda berhak mengunduh salinan lengkap data profil pribadi, preferensi, serta keanggotaan workspace akun Anda dalam format JSON.
            </CardDescription>
            <div>
              <Button
                variant="outline"
                onClick={handleExportAccountData}
                isLoading={exportingData}
                loadingText="Menyiapkan arsip..."
                leftIcon={<Download className="w-3.5 h-3.5" />}
              >
                Unduh Arsip Data Akun (.json)
              </Button>
            </div>
          </Card>

          {/* Account Deletion Danger Zone (Pola GitHub/Vercel Confirmation Modal) */}
          <Card variant="danger" padding="md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-rose-900 flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  <span>Zona Berbahaya: Hapus Akun Permanen</span>
                </h3>
                <p className="text-xs text-rose-700 leading-relaxed max-w-xl">
                  Penghapusan akun bersifat permanen dan akan menghapus token sesi serta kode pemulihan Anda. Demi menjaga data tim lain, akun tidak dapat dihapus apabila Anda masih menjadi pemilik workspace yang memiliki anggota tim aktif.
                </p>
              </div>
              <Button
                variant="danger"
                onClick={openDeleteModal}
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                className="shrink-0 self-start sm:self-center"
              >
                Hapus Akun Saya...
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Confirmation Modal untuk Hapus Akun Permanen (Mencegah Browser Password Manager Autofill) */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (!deletingAccount) setIsDeleteModalOpen(false);
        }}
        closeOnBackdrop={!deletingAccount}
        closeOnEsc={!deletingAccount}
        hideCloseButton={deletingAccount}
        size="md"
        title={
          <span className="flex items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-rose-100 text-rose-600 inline-flex">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <span>Konfirmasi Penghapusan Akun</span>
          </span>
        }
        description="Tindakan ini permanen dan tidak dapat dibatalkan"
        footer={
          <>
            <Button
              variant="outline"
              disabled={deletingAccount}
              onClick={() => setIsDeleteModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              form="delete-account-form"
              variant="danger"
              isLoading={deletingAccount}
              loadingText="Menghapus..."
              disabled={
                !deletePasswordConfirm ||
                deleteUsernameConfirm.trim().toLowerCase() !== (user?.username || '').toLowerCase()
              }
              leftIcon={<Trash2 className="w-3.5 h-3.5" />}
            >
              Hapus Permanen
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {deleteError && <FeedbackBanner feedback={{ type: 'error', text: deleteError }} />}

          <form id="delete-account-form" onSubmit={handleDeleteAccount} autoComplete="off" className="space-y-3.5">
            <Input
              label={
                <>
                  Ketik Username Anda (<span className="font-mono text-rose-700">{user?.username}</span>)
                </>
              }
              type="text"
              name="danger_confirm_handle"
              autoComplete="off"
              data-lpignore="true"
              data-1p-ignore="true"
              value={deleteUsernameConfirm}
              onChange={(e) => setDeleteUsernameConfirm(e.target.value)}
              placeholder={user?.username || 'username'}
              autoFocus
              required
              className="font-mono text-xs focus:border-rose-600 focus:ring-rose-500/15"
            />

            <Input
              label="Kata Sandi Saat Ini"
              type="password"
              name="danger_confirm_secret"
              autoComplete="new-password"
              data-lpignore="true"
              data-1p-ignore="true"
              value={deletePasswordConfirm}
              onChange={(e) => setDeletePasswordConfirm(e.target.value)}
              placeholder="Masukkan kata sandi saat ini..."
              required
              className="text-xs focus:border-rose-600 focus:ring-rose-500/15"
            />
          </form>
        </div>
      </Modal>
    </div>
  );
}
