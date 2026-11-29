'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { AuthShell } from '@/components/auth/AuthShell';
import { Badge, Button, Input } from '@/components/ui';
import {
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';

const REMEMBERED_KEY = 'firenalytics_remembered_identifier';

export default function LoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Status notifikasi query params
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [resetSuccessNotice, setResetSuccessNotice] = useState(false);
  const [registeredNotice, setRegisteredNotice] = useState(false);

  const router = useRouter();
  const { login } = useAuth();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('expired') === 'true') {
        setSessionExpiredNotice(true);
      }
      if (params.get('reset') === 'success') {
        setResetSuccessNotice(true);
      }
      if (params.get('registered') === '1') {
        setRegisteredNotice(true);
      }

      // Prefill email/username yang diingat
      const savedIdentifier = localStorage.getItem(REMEMBERED_KEY);
      if (savedIdentifier) {
        setIdentifier(savedIdentifier);
      }
    }
  }, []);

  const handleKeyEvent = (e: React.KeyboardEvent) => {
    setCapsLockActive(e.getModifierState('CapsLock'));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          rememberMe,
        }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (res.ok && data?.success) {
        // Kelola penyimpanan identitas jika "Ingat Saya" dicentang
        if (typeof window !== 'undefined') {
          if (rememberMe) {
            localStorage.setItem(REMEMBERED_KEY, identifier.trim());
          } else {
            localStorage.removeItem(REMEMBERED_KEY);
          }
        }

        login({ token: data.token, user: data.data });

        // Smart Deep-Link Redirect: Arahkan ke halaman asal jika ada parameter ?from=...
        const params = new URLSearchParams(window.location.search);
        const fromUrl = params.get('from');
        const target = fromUrl && fromUrl.startsWith('/dashboard') ? fromUrl : '/dashboard';
        window.location.href = target;
      } else {
        if (!res.ok && !data) {
          setError('Server backend (port 5000) sedang offline atau tidak dapat dijangkau. Pastikan backend telah dijalankan.');
        } else {
          setError(data?.error || 'Email/username atau kata sandi tidak valid');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Masuk ke Platform"
      subtitle="Kelola proyek tracking dan amati performa konversi CTA secara real-time"
    >
      {sessionExpiredNotice && (
        <div role="alert" className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Sesi Anda telah berakhir demi keamanan. Silakan masuk kembali untuk melanjutkan.</span>
        </div>
      )}

      {resetSuccessNotice && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>Kata sandi Anda berhasil diperbarui! Silakan masuk dengan kata sandi baru.</span>
        </div>
      )}

      {registeredNotice && (
        <div role="status" className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600" />
          <span>Registrasi akun baru berhasil! Silakan masuk untuk memulai.</span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <Input
          label="Email atau Username"
          type="text"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="name@example.com atau username"
          required
          autoFocus={!identifier}
          className="font-mono text-xs"
        />

        <Input
          label={
            <span className="flex items-center justify-between w-full gap-2">
              <span>Kata Sandi</span>
              <span className="flex items-center gap-2">
                {capsLockActive && (
                  <Badge variant="warning" size="sm" className="rounded px-1.5 py-0.5 text-[10px] animate-pulse">
                    ⇪ Caps Lock Aktif
                  </Badge>
                )}
                <Link
                  href="/forgot-password"
                  className="text-[11px] text-zinc-500 hover:text-zinc-900 transition-colors font-medium"
                >
                  Lupa kata sandi?
                </Link>
              </span>
            </span>
          }
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyUp={handleKeyEvent}
          onKeyDown={handleKeyEvent}
          placeholder="••••••••"
          required
          autoFocus={Boolean(identifier)}
          className="text-xs"
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="text-zinc-400 hover:text-zinc-700 p-1 cursor-pointer"
              title={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
              aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          }
        />

        <div className="flex items-center justify-between text-xs pt-1">
          <label className="flex items-center gap-2 text-zinc-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900 w-3.5 h-3.5"
            />
            <span>Ingat saya di perangkat ini</span>
          </label>
        </div>

        <Button
          type="submit"
          fullWidth
          size="md"
          isLoading={loading}
          loadingText="Memverifikasi..."
          rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
          className="h-10 mt-2"
        >
          Masuk Sekarang
        </Button>
      </form>

      <div className="pt-4 text-center border-t border-zinc-100 text-xs text-zinc-500">
        Belum memiliki akun?{' '}
        <Link href="/register" className="text-zinc-900 hover:underline font-semibold">
          Daftar akun baru
        </Link>
      </div>
    </AuthShell>
  );
}
