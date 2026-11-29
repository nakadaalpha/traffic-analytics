'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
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
  X,
} from 'lucide-react';

type SettingsTab = 'profile' | 'security' | 'preferences' | 'privacy';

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

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  const getHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    const storedToken = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
    if (storedToken) h['Authorization'] = `Bearer ${storedToken}`;
    return h;
  }, []);

  // Refresh profil lengkap saat masuk ke /dashboard/settings
  useEffect(() => {
    refreshUser();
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
        setProfileFeedback({ type: 'success', text: json.message || 'Profil berhasil diperbarui.' });
      } else {
        setProfileFeedback({ type: 'error', text: json?.error || 'Gagal memperbarui profil.' });
      }
    } catch (err: any) {
      setProfileFeedback({ type: 'error', text: err.message || 'Gagal terhubung ke server.' });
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
      } else {
        setRegenError(json?.error || 'Gagal membuat ulang kode pemulihan.');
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
        setPwdFeedback({ type: 'success', text: json.message || 'Kata sandi berhasil diperbarui.' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPwdFeedback({ type: 'error', text: json?.error || 'Gagal memperbarui kata sandi.' });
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
        setRevokeFeedback({
          type: 'success',
          text: json.message || 'Semua sesi di perangkat lain berhasil diputus.',
        });
      } else {
        setRevokeFeedback({ type: 'error', text: json?.error || 'Gagal memutus sesi perangkat lain.' });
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
        setPrefFeedback({ type: 'success', text: json.message || 'Preferensi kerja berhasil disimpan.' });
      } else {
        setPrefFeedback({ type: 'error', text: json?.error || 'Gagal menyimpan preferensi.' });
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

  useEffect(() => {
    if (!isDeleteModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingAccount) {
        setIsDeleteModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDeleteModalOpen, deletingAccount]);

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 tracking-tight">Profil User &amp; Pengaturan Akun</h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Kelola identitas personal, keamanan sesi, kode darurat, preferensi analitik, dan privasi data Anda
          </p>
        </div>
        <Link
          href="/dashboard/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900 bg-white border border-zinc-200 px-3 py-1.5 rounded-lg shadow-2xs transition-colors self-start sm:self-auto"
        >
          <Layers className="w-3.5 h-3.5 text-zinc-500" />
          <span>Pengaturan Workspace &amp; API Keys</span>
          <ExternalLink className="w-3 h-3 text-zinc-400" />
        </Link>
      </div>

      {/* User Identity Banner */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-2xs flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`w-12 h-12 rounded-full ${currentAvatarTheme.bg} text-white font-bold text-lg flex items-center justify-center shrink-0 shadow-xs`}
          >
            {user?.username ? user.username.charAt(0).toUpperCase() : <UserIcon className="w-5 h-5" />}
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-zinc-900">{user?.name || user?.username || 'Pengelola'}</h2>
              {user?.jobTitle && (
                <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 border border-zinc-200 text-[10px] font-medium inline-flex items-center gap-1">
                  <Briefcase className="w-2.5 h-2.5 text-zinc-500" />
                  {user.jobTitle}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  user?.emailVerified
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {user?.emailVerified ? 'Email Terverifikasi' : 'Belum Verifikasi Email'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 font-mono">
              @{user?.username} · {user?.email}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-zinc-500 bg-zinc-50 border border-zinc-200 px-3 py-1.5 rounded-lg">
          <Clock className="w-3.5 h-3.5 text-zinc-400" />
          <span>Zona Waktu: <strong className="text-zinc-800">{user?.timezone || 'Asia/Jakarta'}</strong></span>
        </div>
      </div>

      {/* Tab Navigation Bar */}
      <div className="border-b border-zinc-200 flex items-center gap-1 overflow-x-auto">
        {[
          { id: 'profile' as const, label: 'Profil & Workspace', icon: UserIcon },
          { id: 'security' as const, label: 'Keamanan & Sesi', icon: ShieldCheck },
          { id: 'preferences' as const, label: 'Preferensi Analitik', icon: SlidersHorizontal },
          { id: 'privacy' as const, label: 'Privasi & Hapus Akun', icon: AlertTriangle },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'border-zinc-900 text-zinc-900 font-semibold'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 hover:border-zinc-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROFIL & WORKSPACE */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-5">
            <div>
              <h3 className="text-sm font-bold text-zinc-900">Informasi Identitas Personal</h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Informasi ini ditampilkan di dashboard kolaborasi tim Anda.
              </p>
            </div>

            {profileFeedback && (
              <div
                className={`p-3 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                  profileFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {profileFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                )}
                <span>{profileFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} autoComplete="off" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    name="profile_display_name"
                    autoComplete="off"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Jabatan / Peran Tim</label>
                  <input
                    type="text"
                    name="profile_job_title"
                    autoComplete="off"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Contoh: Growth Lead, Sales Admin, Founder"
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Username</label>
                  <input
                    type="text"
                    name="profile_handle_edit"
                    autoComplete="off"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    required
                    minLength={3}
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Alamat Email</label>
                  <input
                    type="email"
                    name="profile_email_edit"
                    autoComplete="off"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                </div>
              </div>

              {isIdentitySensitiveChanged && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-[11px] font-semibold text-amber-800">
                    Konfirmasi Keamanan: Mengubah email atau username memerlukan kata sandi saat ini
                  </p>
                  <input
                    type="password"
                    name="identity_confirm_secret"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={identityConfirmPassword}
                    onChange={(e) => setIdentityConfirmPassword(e.target.value)}
                    placeholder="Masukkan kata sandi saat ini..."
                    required
                    className="w-full bg-white border border-amber-300 rounded-lg px-3.5 py-2 text-xs focus:outline-none focus:border-zinc-900"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Zona Waktu Pelaporan</label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Warna Aksen Avatar Inisial</label>
                  <div className="flex items-center gap-2 pt-1">
                    {Object.entries(AVATAR_COLOR_MAP).map(([key, theme]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAvatarColor(key)}
                        title={theme.label}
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
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs px-5 py-2.5 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  {profileSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Perubahan Profil</span>
                </button>
              </div>
            </form>
          </div>

          {/* Ringkasan Keanggotaan Workspace */}
          <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-zinc-600" />
                <span>Akses Workspace</span>
              </h3>
              <span className="text-[11px] font-mono text-zinc-500">
                {(user?.workspaces || projects).length} proyek
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Daftar workspace tempat akun Anda terdaftar beserta peran RBAC aktif.
            </p>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(user?.workspaces || projects.map((p) => ({ id: p.id, name: p.name, role: p.role, isActive: p.isActive }))).map(
                (ws) => (
                  <div
                    key={ws.id}
                    className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 truncate">{ws.name}</div>
                      <div className="text-[10px] font-mono text-zinc-400 truncate">{ws.id}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase border shrink-0 ${
                        ws.role === 'owner'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : ws.role === 'editor'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-zinc-100 text-zinc-600 border-zinc-200'
                      }`}
                    >
                      {ws.role}
                    </span>
                  </div>
                )
              )}
            </div>
            <Link
              href="/dashboard/projects"
              className="w-full border border-zinc-200 hover:bg-zinc-50 text-zinc-700 font-medium text-xs py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Kelola Semua Workspace</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}

      {/* TAB 2: KEAMANAN & SESI */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Global Session Revocation & Audit Card */}
          <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-4">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-zinc-700" />
                  <span>Tata Kelola Sesi &amp; Jejak Masuk</span>
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Pantau aktivitas masuk terakhir dan putuskan akses di seluruh perangkat lain kapan saja.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRevokeOtherSessions}
                disabled={revokingSessions}
                className="bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs px-4 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                {revokingSessions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                <span>Keluar dari Semua Perangkat Lain</span>
              </button>
            </div>

            {revokeFeedback && (
              <div
                className={`p-3 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                  revokeFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{revokeFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Login Terakhir</div>
                <div className="font-mono text-zinc-800 mt-1">
                  {user?.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('id-ID') : 'Sesi saat ini'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Subnet IP Tersamarkan</div>
                <div className="font-mono text-zinc-800 mt-1">{user?.lastLoginIp || 'Anonim (UU PDP)'}</div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">Enkripsi Sandi</div>
                <div className="font-mono text-zinc-800 mt-1">PBKDF2 SHA-256 (100k)</div>
              </div>
            </div>
          </div>

          {/* Backup Recovery Codes Management */}
          <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-4">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  <span>Kode Pemulihan Darurat (*Backup Recovery Codes*)</span>
                </h3>
                <p className="text-xs text-zinc-500 leading-relaxed max-w-xl">
                  Kode sekali pakai untuk memulihkan akun di <code className="font-mono text-zinc-700">/forgot-password</code> tanpa ketergantungan pada SMTP/email.
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-700">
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
            </div>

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
                      className="px-3 py-2 rounded bg-zinc-800 border border-zinc-700 text-center tracking-wider font-semibold select-all"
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
                    }}
                    className="bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-medium px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh .txt</span>
                  </button>
                </div>
              </div>
            )}

            {regenError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{regenError}</span>
              </div>
            )}

            <form onSubmit={handleRegenerateCodes} autoComplete="off" className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <input
                type="password"
                name="regen_recovery_secret"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={regenPassword}
                onChange={(e) => setRegenPassword(e.target.value)}
                placeholder="Konfirmasi kata sandi saat ini untuk buat 3 kode baru..."
                required
                className="flex-1 bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
              />
              <button
                type="submit"
                disabled={regenLoading || !regenPassword}
                className="bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs px-4 py-2 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {regenLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>Buat Ulang 3 Kode Baru</span>
              </button>
            </form>
          </div>

          {/* Change Password Card */}
          <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-zinc-700" />
                <span>Ubah Kata Sandi</span>
              </h3>
              {capsLockActive && (
                <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded animate-pulse">
                  ⇪ Caps Lock Aktif
                </span>
              )}
            </div>

            {pwdFeedback && (
              <div
                className={`p-3 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                  pwdFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {pwdFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                )}
                <span>{pwdFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} autoComplete="off" className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Kata Sandi Saat Ini</label>
                <div className="relative">
                  <input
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
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs pr-10 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords(!showPasswords)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Kata Sandi Baru</label>
                  <input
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
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Konfirmasi Sandi Baru</label>
                  <input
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
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
                  />
                </div>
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

              <button
                type="submit"
                disabled={pwdLoading}
                className="bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs px-4 py-2.5 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                {pwdLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Kata Sandi Baru</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: PREFERENSI ANALITIK & CRM */}
      {activeTab === 'preferences' && (
        <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-5 max-w-3xl">
          <div>
            <h3 className="text-sm font-bold text-zinc-900">Preferensi Alur Kerja Analitik &amp; CRM</h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Pengaturan tersimpan di database agar konsisten saat Anda masuk dari perangkat mana pun.
            </p>
          </div>

          {prefFeedback && (
            <div
              className={`p-3 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                prefFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {prefFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{prefFeedback.text}</span>
            </div>
          )}

          <form onSubmit={handleSavePreferences} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Default Workspace Saat Login</label>
                <select
                  value={defaultProjectId}
                  onChange={(e) => setDefaultProjectId(e.target.value)}
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-zinc-900"
                >
                  <option value="">Otomatis (Workspace Terakhir / Pertama)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Default Periode Analitik</label>
                <select
                  value={defaultPeriod}
                  onChange={(e) => setDefaultPeriod(e.target.value as any)}
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-zinc-900"
                >
                  <option value="7d">7 Hari Terakhir</option>
                  <option value="30d">30 Hari Terakhir (Direkomendasikan)</option>
                  <option value="90d">90 Hari Terakhir</option>
                  <option value="all">Semua Waktu</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Tampilan Default CRM Leads</label>
                <select
                  value={defaultLeadsView}
                  onChange={(e) => setDefaultLeadsView(e.target.value as any)}
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-zinc-900"
                >
                  <option value="kanban">Papan Pipeline Kanban</option>
                  <option value="table">Tabel Kompak 5-Kolom</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Mode Sinkronisasi Real-Time</label>
                <select
                  value={syncMode}
                  onChange={(e) => setSyncMode(e.target.value as any)}
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-zinc-900"
                >
                  <option value="realtime">Standar Real-Time (Interval 12d, HTTP 304)</option>
                  <option value="saver">Mode Hemat Bandwidth (Interval 60d)</option>
                </select>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={prefSaving}
                className="bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs px-5 py-2.5 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                {prefSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Preferensi</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: PRIVASI & ZONA BERBAHAYA */}
      {activeTab === 'privacy' && (
        <div className="space-y-6 max-w-3xl">
          {/* UU PDP / GDPR Data Portability Export */}
          <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-zinc-900">Portabilitas Data Pribadi (UU PDP &amp; GDPR)</h3>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Sesuai regulasi UU PDP No. 27/2022 &amp; GDPR Pasal 20, Anda berhak mengunduh salinan lengkap data profil pribadi, preferensi, serta keanggotaan workspace akun Anda dalam format JSON.
            </p>
            <button
              type="button"
              onClick={handleExportAccountData}
              disabled={exportingData}
              className="border border-zinc-300 hover:bg-zinc-50 text-zinc-800 font-medium text-xs px-4 py-2 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              {exportingData ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>Unduh Arsip Data Akun (.json)</span>
            </button>
          </div>

          {/* Account Deletion Danger Zone (Pola GitHub/Vercel Confirmation Modal) */}
          <div className="bg-rose-50/40 border border-rose-200 rounded-xl p-6 space-y-4">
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
              <button
                type="button"
                onClick={openDeleteModal}
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs px-4 py-2.5 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 shrink-0 self-start sm:self-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Akun Saya...</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal untuk Hapus Akun Permanen (Mencegah Browser Password Manager Autofill) */}
      {isDeleteModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4"
          onClick={() => {
            if (!deletingAccount) setIsDeleteModalOpen(false);
          }}
        >
          <div
            className="bg-white border border-zinc-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-rose-100 text-rose-600">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-zinc-900">Konfirmasi Penghapusan Akun</h3>
                  <p className="text-[11px] text-zinc-500">Tindakan ini permanen dan tidak dapat dibatalkan</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !deletingAccount && setIsDeleteModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 p-1 rounded-md cursor-pointer"
                aria-label="Tutup modal konfirmasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{deleteError}</span>
              </div>
            )}

            <form onSubmit={handleDeleteAccount} autoComplete="off" className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  Ketik Username Anda (<span className="font-mono text-rose-700">{user?.username}</span>)
                </label>
                <input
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
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">Kata Sandi Saat Ini</label>
                <input
                  type="password"
                  name="danger_confirm_secret"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={deletePasswordConfirm}
                  onChange={(e) => setDeletePasswordConfirm(e.target.value)}
                  placeholder="Masukkan kata sandi saat ini..."
                  required
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2 text-xs focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="border border-zinc-200 hover:bg-zinc-50 text-zinc-700 font-medium text-xs px-4 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    deletingAccount ||
                    !deletePasswordConfirm ||
                    deleteUsernameConfirm.trim().toLowerCase() !== (user?.username || '').toLowerCase()
                  }
                  className="bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-semibold text-xs px-4 py-2 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  {deletingAccount ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>Hapus Permanen</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
