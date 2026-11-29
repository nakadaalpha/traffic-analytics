'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Zap,
  AlertCircle,
  ArrowRight,
  Loader2,
  CheckCircle2,
  ArrowLeft,
  KeyRound,
  ExternalLink,
  Mail,
  ShieldCheck,
  Eye,
  EyeOff,
  Check,
} from 'lucide-react';

export default function ForgotPasswordPage() {
  const [mode, setMode] = useState<'email' | 'code'>('email');
  const [identifier, setIdentifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [demoResetUrl, setDemoResetUrl] = useState<string | null>(null);

  // State khusus mode Kode Pemulihan Darurat
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [codeSuccess, setCodeSuccess] = useState(false);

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

  const handleEmailRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setSubmitted(true);
        if (data.demoResetUrl) {
          setDemoResetUrl(data.demoResetUrl);
        }
      } else {
        setError(data?.error || 'Gagal memproses permohonan pemulihan');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  };

  const handleCodeRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isPasswordStrong) {
      setError('Kata sandi minimal 8 karakter dan wajib memuat huruf besar, huruf kecil, angka, serta simbol');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/recover-with-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          recoveryCode: recoveryCode.trim(),
          newPassword,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setCodeSuccess(true);
      } else {
        setError(data?.error || 'Kode pemulihan atau identitas akun tidak valid');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Header Branding */}
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="p-2 rounded-lg bg-zinc-900 text-white">
              <Zap className="w-5 h-5" />
            </span>
            <span className="text-2xl font-bold text-zinc-900 tracking-tight">Firenalytics</span>
          </Link>
          <h1 className="text-xl font-bold text-zinc-900 tracking-tight">Pemulihan Akun</h1>
          <p className="text-xs text-zinc-500">
            Pulihkan akses akun Anda melalui tautan email atau Kode Pemulihan Darurat
          </p>
        </div>

        {/* Card Form */}
        <div className="bg-white border border-zinc-200 rounded-xl p-7 shadow-sm space-y-5">
          {!submitted && !codeSuccess && (
            <div className="grid grid-cols-2 p-1 rounded-lg bg-zinc-100 border border-zinc-200 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('email');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-md flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'email'
                    ? 'bg-white text-zinc-900 shadow-xs font-semibold'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Via Email</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('code');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-md flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'code'
                    ? 'bg-white text-zinc-900 shadow-xs font-semibold'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Kode Darurat</span>
              </button>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {codeSuccess ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-xs text-emerald-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Kata Sandi Berhasil Diperbarui</span>
                </div>
                <p className="text-xs text-emerald-700 leading-relaxed">
                  Kata sandi Anda telah diatur ulang menggunakan Kode Pemulihan Darurat (kode tersebut otomatis hangus).
                </p>
              </div>
              <Link
                href="/login"
                className="w-full bg-zinc-900 hover:bg-zinc-800 text-white font-medium text-xs py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <span>Masuk dengan Kata Sandi Baru</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : submitted ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Permohonan Pemulihan Diterima</span>
                </div>
                <p className="text-xs text-emerald-700 leading-relaxed">
                  Jika akun dengan email atau username tersebut terdaftar di sistem kami, tautan pemulihan telah dikirimkan ke alamat email akun terkait.
                </p>
                <p className="text-[11px] text-emerald-600/90 pt-1">
                  Masa berlaku tautan adalah <strong>15 menit</strong>. Periksa juga folder Spam/Promosi, atau gunakan tab <strong>Kode Darurat</strong> jika Anda menyimpannya.
                </p>
              </div>

              {/* Tombol pintasan HANYA aktif pada mode lokal dev tanpa provider email */}
              {demoResetUrl && (
                <div className="p-3.5 rounded-lg bg-amber-50/80 border border-amber-200 text-amber-900 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-amber-800">
                    <span className="flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      Mode Development Lokal (localhost)
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-700 leading-relaxed">
                    Server berjalan di localhost tanpa API key email terpasang. Gunakan tautan pratinjau lokal berikut untuk pengujian:
                  </p>
                  <a
                    href={demoResetUrl}
                    className="inline-flex items-center justify-center gap-1.5 w-full bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs py-2 px-3 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Lanjutkan Reset Kata Sandi Lokal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              <div className="pt-2">
                <Link
                  href="/login"
                  className="w-full border border-zinc-200 hover:bg-zinc-50 text-zinc-700 font-medium text-xs py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </div>
          ) : mode === 'email' ? (
            <form onSubmit={handleEmailRecovery} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Email atau Username Terdaftar
                </label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@example.com atau username"
                  required
                  autoFocus
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 transition-colors font-mono"
                />
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  Tautan reset akan dikirim ke alamat email terdaftar tanpa membocorkan informasi akun di peramban.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading || !identifier.trim()}
                className="w-full bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs py-2.5 px-4 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <span>Kirim Tautan Pemulihan</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>

              <div className="pt-3 text-center border-t border-zinc-100">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-600 hover:text-zinc-900 font-medium transition-colors"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Mengingat kata sandi? Masuk di sini</span>
                </Link>
              </div>
            </form>
          ) : (
            <form onSubmit={handleCodeRecovery} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Email atau Username Terdaftar
                </label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@example.com atau username"
                  required
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 transition-colors font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Kode Pemulihan Darurat
                </label>
                <input
                  type="text"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                  placeholder="FA-XXXX-XXXX-XXXX"
                  required
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 transition-colors font-mono tracking-wider"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-zinc-700">Kata Sandi Baru</label>
                  {capsLockActive && (
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded animate-pulse">
                      ⇪ Caps Lock Aktif
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    onKeyUp={handleKeyEvent}
                    onKeyDown={handleKeyEvent}
                    placeholder="••••••••"
                    required
                    className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 transition-colors pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {newPassword && (
                  <div className="mt-2 grid grid-cols-2 gap-1 text-[10px]">
                    <div className={`flex items-center gap-1 ${passwordCriteria.minLength ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                      <Check className="w-3 h-3" /> <span>Min. 8 Karakter</span>
                    </div>
                    <div className={`flex items-center gap-1 ${passwordCriteria.hasUpper && passwordCriteria.hasLower ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                      <Check className="w-3 h-3" /> <span>Besar &amp; Kecil</span>
                    </div>
                    <div className={`flex items-center gap-1 ${passwordCriteria.hasNumber ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                      <Check className="w-3 h-3" /> <span>Angka (0-9)</span>
                    </div>
                    <div className={`flex items-center gap-1 ${passwordCriteria.hasSpecial ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                      <Check className="w-3 h-3" /> <span>Simbol Khusus</span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyUp={handleKeyEvent}
                  onKeyDown={handleKeyEvent}
                  placeholder="Ketik ulang kata sandi baru..."
                  required
                  className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !identifier.trim() || !recoveryCode.trim()}
                className="w-full bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs py-2.5 px-4 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Memverifikasi Kode...</span>
                  </>
                ) : (
                  <>
                    <span>Reset Kata Sandi dengan Kode</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>

              <div className="pt-3 text-center border-t border-zinc-100">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-600 hover:text-zinc-900 font-medium transition-colors"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
