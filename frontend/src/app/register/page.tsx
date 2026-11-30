'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { AuthShell } from '@/components/auth/AuthShell';
import { Badge, Button, Input, useToast } from '@/components/ui';
import { Eye, EyeOff, AlertCircle, ArrowRight, CheckCircle2, Check, KeyRound, Copy, Download } from 'lucide-react';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [redirectTarget, setRedirectTarget] = useState('/dashboard');
  const [copiedCodes, setCopiedCodes] = useState(false);

  const router = useRouter();
  const { login } = useAuth();
  const toast = useToast();

  const handleKeyEvent = (e: React.KeyboardEvent) => {
    setCapsLockActive(e.getModifierState('CapsLock'));
  };

  // Evaluasi kriteria spesifik kata sandi
  const passwordCriteria = useMemo(() => {
    return {
      minLength: password.length >= 8,
      hasUpper: /[A-Z]/.test(password),
      hasLower: /[a-z]/.test(password),
      hasNumber: /[0-9]/.test(password),
      hasSpecial: /[^A-Za-z0-9]/.test(password),
    };
  }, [password]);

  // Syarat mutlak: seluruh kriteria wajib terpenuhi
  const isPasswordStrong = useMemo(() => {
    return (
      passwordCriteria.minLength &&
      passwordCriteria.hasUpper &&
      passwordCriteria.hasLower &&
      passwordCriteria.hasNumber &&
      passwordCriteria.hasSpecial
    );
  }, [passwordCriteria]);

  // Validasi kecocokan konfirmasi sandi
  const isConfirmMatch = useMemo(() => {
    if (!confirmPassword) return null;
    return confirmPassword === password;
  }, [password, confirmPassword]);

  // Meteran visual kekuatan kata sandi
  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, label: '', color: '' };
    let count = 0;
    if (passwordCriteria.minLength) count += 1;
    if (passwordCriteria.hasUpper && passwordCriteria.hasLower) count += 1;
    if (passwordCriteria.hasNumber) count += 1;
    if (passwordCriteria.hasSpecial) count += 1;

    if (count <= 2) return { score: 1, label: 'Kurang Kuat', color: 'bg-rose-500' };
    if (count === 3) return { score: 2, label: 'Cukup', color: 'bg-amber-500' };
    return { score: 3, label: 'Sangat Kuat', color: 'bg-emerald-600' };
  }, [password, passwordCriteria]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isPasswordStrong) {
      setError('Kata sandi harus minimal 8 karakter dan memuat huruf besar, huruf kecil, angka, serta simbol');
      return;
    }

    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          username: username.trim(),
          password,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        // Auto-login seamless onboarding: terbitkan sesi lokal secara instan
        if (data.token && data.data) {
          login({ token: data.token, user: data.data });
        }
        const params = new URLSearchParams(window.location.search);
        const fromUrl = params.get('from');
        const target = fromUrl && fromUrl.startsWith('/dashboard') ? fromUrl : '/dashboard';

        if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length > 0) {
          setRedirectTarget(target);
          setRecoveryCodes(data.recoveryCodes);
        } else {
          window.location.href = target;
        }
      } else {
        setError(data?.error || 'Gagal melakukan pendaftaran');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Buat Akun Pengelola"
      subtitle="Daftarkan akun untuk mengelola proyek website dan dasbor analitik"
    >
      {recoveryCodes ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Akun Berhasil Dibuat &amp; Sudah Masuk!</span>
            </div>
            <p className="text-[11px] text-emerald-700 leading-relaxed">
              Simpan <strong>3 Kode Pemulihan Darurat</strong> di bawah ini di tempat yang aman. Setiap kode dapat digunakan satu kali untuk mengatur ulang kata sandi jika Anda lupa akses akun.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-900 text-zinc-100 space-y-2 border border-zinc-800">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                Kode Pemulihan Sekali Pakai
              </span>
              <span className="text-amber-300">Ditampilkan Sekali Saja</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 font-mono text-xs">
              {recoveryCodes.map((code) => (
                <div
                  key={code}
                  className="px-3 py-2 rounded-lg bg-zinc-800/90 border border-zinc-700 text-center tracking-widest font-semibold text-white select-all"
                >
                  {code}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                navigator.clipboard.writeText(recoveryCodes.join('\n'));
                setCopiedCodes(true);
                toast.success('Semua kode pemulihan disalin.');
                setTimeout(() => setCopiedCodes(false), 2000);
              }}
              leftIcon={copiedCodes ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            >
              {copiedCodes ? 'Tersalin!' : 'Salin Semua'}
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                const blob = new Blob(
                  [
                    `Firenalytics - Kode Pemulihan Darurat Akun (@${username})\n` +
                      `Simpan file ini di tempat aman. Setiap kode hanya berlaku 1 kali:\n\n` +
                      recoveryCodes.join('\n') +
                      '\n',
                  ],
                  { type: 'text/plain;charset=utf-8' }
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `firenalytics-recovery-${username || 'account'}.txt`;
                a.click();
                URL.revokeObjectURL(url);
                toast.success('File kode pemulihan (.txt) diunduh.');
              }}
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              Unduh .txt
            </Button>
          </div>

          <Button
            fullWidth
            size="md"
            onClick={() => {
              window.location.href = redirectTarget;
            }}
            rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
            className="h-10"
          >
            Saya Sudah Menyimpan — Masuk ke Dashboard
          </Button>
        </div>
      ) : (
        <>
          {error && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4">
            <Input
              label="Nama Lengkap"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama Lengkap Anda"
              required
              className="text-xs"
            />

            <Input
              label="Alamat Email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
              className="font-mono text-xs"
            />

            <Input
              label="Username (Alfanumerik)"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              placeholder="yourname"
              required
              minLength={3}
              className="font-mono text-xs"
            />

            <div>
              <Input
                label="Kata Sandi"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={handleKeyEvent}
                onKeyDown={handleKeyEvent}
                placeholder="••••••••"
                required
                className="text-xs"
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-zinc-500 hover:text-zinc-800 p-1 cursor-pointer rounded-md"
                    title={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />

              {capsLockActive && (
                <div className="mt-1.5 flex items-center">
                  <Badge variant="warning" size="sm" className="rounded px-1.5 py-0.5 text-[10px] animate-pulse">
                    ⇪ Caps Lock Aktif
                  </Badge>
                </div>
              )}

              {/* Password strength meter */}
              {password && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex gap-1.5 h-1">
                    {[1, 2, 3].map((level) => {
                      const isMet = passwordStrength.score >= level;
                      const activeColor = passwordStrength.color;
                      const barColor = isMet ? activeColor : 'bg-zinc-200';
                      return (
                        <div
                          key={level}
                          className={`flex-1 rounded-full transition-colors ${barColor}`}
                        />
                      );
                    })}
                  </div>
                  <div className="text-[10px] text-zinc-500 flex justify-between">
                    <span>Kekuatan kata sandi</span>
                    <span className="font-semibold text-zinc-700">{passwordStrength.label}</span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5 text-[11px] mt-1.5">
                    <div className="font-semibold text-zinc-700 text-[10px] uppercase tracking-wider">
                      Syarat Keamanan Kata Sandi:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-zinc-600">
                      <div className={`flex items-center gap-1.5 ${passwordCriteria.minLength ? 'text-emerald-700 font-medium' : 'text-zinc-500'}`}>
                        <Check className={`w-3 h-3 ${passwordCriteria.minLength ? 'text-emerald-600' : 'text-zinc-400'}`} />
                        <span>Min. 8 Karakter</span>
                      </div>
                      <div className={`flex items-center gap-1.5 ${passwordCriteria.hasUpper && passwordCriteria.hasLower ? 'text-emerald-700 font-medium' : 'text-zinc-500'}`}>
                        <Check className={`w-3 h-3 ${passwordCriteria.hasUpper && passwordCriteria.hasLower ? 'text-emerald-600' : 'text-zinc-400'}`} />
                        <span>Huruf Besar &amp; Kecil</span>
                      </div>
                      <div className={`flex items-center gap-1.5 ${passwordCriteria.hasNumber ? 'text-emerald-700 font-medium' : 'text-zinc-500'}`}>
                        <Check className={`w-3 h-3 ${passwordCriteria.hasNumber ? 'text-emerald-600' : 'text-zinc-400'}`} />
                        <span>Angka (0-9)</span>
                      </div>
                      <div className={`flex items-center gap-1.5 ${passwordCriteria.hasSpecial ? 'text-emerald-700 font-medium' : 'text-zinc-500'}`}>
                        <Check className={`w-3 h-3 ${passwordCriteria.hasSpecial ? 'text-emerald-600' : 'text-zinc-400'}`} />
                        <span>Simbol (@, #, $, %, dll)</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div>
              <Input
                label="Konfirmasi Kata Sandi"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onKeyUp={handleKeyEvent}
                onKeyDown={handleKeyEvent}
                placeholder="Ketik ulang kata sandi..."
                required
                className={`text-xs ${
                  confirmPassword
                    ? isConfirmMatch
                      ? 'border-emerald-300 focus:border-emerald-600 focus:ring-emerald-600/15'
                      : 'border-rose-300 focus:border-rose-600 focus:ring-rose-600/15'
                    : ''
                }`}
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="text-zinc-500 hover:text-zinc-800 p-1 cursor-pointer rounded-md"
                    title={showConfirmPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    aria-label={showConfirmPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />
              {confirmPassword && (
                <div className={`mt-1.5 text-[11px] font-medium flex items-center gap-1 ${isConfirmMatch ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {isConfirmMatch ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Kata sandi cocok</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span>Kata sandi belum cocok</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <Button
              type="submit"
              fullWidth
              size="md"
              isLoading={loading}
              loadingText="Mendaftarkan..."
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
              className="h-10 mt-4"
            >
              Daftar Akun Baru
            </Button>
          </form>

          <div className="pt-4 text-center border-t border-zinc-100 text-xs text-zinc-500">
            Sudah memiliki akun?{' '}
            <Link href="/login" className="text-zinc-900 hover:underline font-semibold">
              Masuk di sini
            </Link>
          </div>
        </>
      )}
    </AuthShell>
  );
}
