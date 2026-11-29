'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Zap,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  Loader2,
  CheckCircle2,
  Check,
  ShieldCheck,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);

  const [verifying, setVerifying] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [accountInfo, setAccountInfo] = useState<{ username: string; maskedEmail: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState(false);

  const router = useRouter();

  const handleKeyEvent = (e: React.KeyboardEvent) => {
    setCapsLockActive(e.getModifierState('CapsLock'));
  };

  // 1. Ekstraksi token dari URL dan verifikasi keabsahan
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const rawToken = params.get('token') || '';
      setToken(rawToken);

      if (!rawToken || rawToken.length < 32) {
        setVerifying(false);
        setTokenValid(false);
        setTokenError('Tautan pemulihan tidak memiliki token yang valid.');
        return;
      }

      fetch(`/api/auth/verify-reset-token?token=${encodeURIComponent(rawToken)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data?.success && data?.valid) {
            setTokenValid(true);
            setAccountInfo(data.data);
          } else {
            setTokenValid(false);
            setTokenError(data?.error || 'Tautan pemulihan tidak sah atau telah kedaluwarsa.');
          }
        })
        .catch(() => {
          setTokenValid(false);
          setTokenError('Gagal memverifikasi tautan pemulihan. Silakan periksa koneksi internet Anda.');
        })
        .finally(() => {
          setVerifying(false);
        });
    }
  }, []);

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

  const isPasswordStrong = useMemo(() => {
    return (
      passwordCriteria.minLength &&
      passwordCriteria.hasUpper &&
      passwordCriteria.hasLower &&
      passwordCriteria.hasNumber &&
      passwordCriteria.hasSpecial
    );
  }, [passwordCriteria]);

  const isConfirmMatch = useMemo(() => {
    if (!confirmPassword) return null;
    return confirmPassword === password;
  }, [password, confirmPassword]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isPasswordStrong) {
      setFormError('Kata sandi harus minimal 8 karakter dan memuat huruf besar, huruf kecil, angka, serta simbol');
      return;
    }

    if (password !== confirmPassword) {
      setFormError('Konfirmasi kata sandi tidak cocok');
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          newPassword: password,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setResetSuccess(true);
        setTimeout(() => {
          router.push('/login?reset=success');
        }, 1800);
      } else {
        setFormError(data?.error || 'Gagal mengatur ulang kata sandi');
      }
    } catch (err: any) {
      setFormError(err.message || 'Gagal terhubung ke server');
    } finally {
      setSubmitting(false);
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
            <span className="text-2xl font-bold text-zinc-900 tracking-tight">
              Firenalytics
            </span>
          </Link>
          <h1 className="text-xl font-bold text-zinc-900 tracking-tight">Atur Ulang Kata Sandi</h1>
          <p className="text-xs text-zinc-500">
            Perbarui kata sandi akun Anda untuk mengamankan akses ke dasbor
          </p>
        </div>

        {/* Card Form */}
        <div className="bg-white border border-zinc-200 rounded-xl p-7 shadow-sm space-y-5">
          {verifying ? (
            <div className="py-8 flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-6 h-6 text-zinc-900 animate-spin" />
              <span className="text-xs text-zinc-500 font-mono">Memverifikasi keabsahan tautan pemulihan...</span>
            </div>
          ) : !tokenValid ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Tautan Pemulihan Tidak Sah</span>
                </div>
                <p className="text-xs text-rose-700 leading-relaxed">
                  {tokenError || 'Tautan pemulihan ini tidak sah atau masa berlakunya (15 menit) telah habis.'}
                </p>
              </div>

              <div className="pt-2 space-y-2">
                <Link
                  href="/forgot-password"
                  className="w-full bg-zinc-900 hover:bg-zinc-800 text-white font-medium text-xs py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Ajukan Tautan Pemulihan Baru</span>
                </Link>
                <Link
                  href="/login"
                  className="w-full border border-zinc-200 hover:bg-zinc-50 text-zinc-700 font-medium text-xs py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </div>
          ) : resetSuccess ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <h2 className="text-sm font-bold text-emerald-800">Kata Sandi Berhasil Diperbarui!</h2>
              <p className="text-xs text-emerald-700">
                Mengarahkan Anda kembali ke halaman masuk secara otomatis...
              </p>
              <div className="pt-2">
                <Loader2 className="w-4 h-4 text-emerald-600 animate-spin mx-auto" />
              </div>
            </div>
          ) : (
            <>
              {accountInfo && (
                <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-600 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Mengatur sandi untuk: <strong>@{accountInfo.username}</strong> ({accountInfo.maskedEmail})
                  </span>
                </div>
              )}

              {formError && (
                <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Kata Sandi Baru */}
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
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={handleKeyEvent}
                      onKeyDown={handleKeyEvent}
                      placeholder="••••••••"
                      required
                      autoFocus
                      className="w-full bg-white border border-zinc-300 rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 transition-colors pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 text-xs font-medium cursor-pointer"
                      title={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Meteran kekuatan kata sandi */}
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

                      {/* Syarat kata sandi */}
                      <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-1.5 text-[11px] mt-1.5">
                        <div className="font-semibold text-zinc-700 text-[10px] uppercase tracking-wider">
                          Syarat Keamanan Kata Sandi:
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-zinc-600">
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.minLength ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                            <Check className={`w-3 h-3 ${passwordCriteria.minLength ? 'text-emerald-600' : 'text-zinc-300'}`} />
                            <span>Min. 8 Karakter</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.hasUpper && passwordCriteria.hasLower ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                            <Check className={`w-3 h-3 ${passwordCriteria.hasUpper && passwordCriteria.hasLower ? 'text-emerald-600' : 'text-zinc-300'}`} />
                            <span>Huruf Besar &amp; Kecil</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.hasNumber ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                            <Check className={`w-3 h-3 ${passwordCriteria.hasNumber ? 'text-emerald-600' : 'text-zinc-300'}`} />
                            <span>Angka (0-9)</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.hasSpecial ? 'text-emerald-700 font-medium' : 'text-zinc-400'}`}>
                            <Check className={`w-3 h-3 ${passwordCriteria.hasSpecial ? 'text-emerald-600' : 'text-zinc-300'}`} />
                            <span>Simbol (@, #, $, %, dll)</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Konfirmasi Kata Sandi */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-zinc-700">Konfirmasi Kata Sandi Baru</label>
                    {confirmPassword && (
                      <span className={`text-[10px] font-medium flex items-center gap-1 ${isConfirmMatch ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {isConfirmMatch ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Cocok</span>
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3 text-rose-500" />
                            <span>Belum cocok</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      onKeyUp={handleKeyEvent}
                      onKeyDown={handleKeyEvent}
                      placeholder="Ketik ulang kata sandi baru..."
                      required
                      className={`w-full bg-white border rounded-lg px-3.5 py-2.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-1 transition-colors pr-10 ${
                        confirmPassword
                          ? isConfirmMatch
                            ? 'border-emerald-300 focus:border-emerald-600 focus:ring-emerald-600'
                            : 'border-rose-300 focus:border-rose-600 focus:ring-rose-600'
                          : 'border-zinc-300 focus:border-zinc-900 focus:ring-zinc-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 text-xs font-medium cursor-pointer"
                      title={showConfirmPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || !isPasswordStrong || !isConfirmMatch}
                  className="w-full bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-medium text-xs py-2.5 px-4 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 mt-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan Sandi Baru...</span>
                    </>
                  ) : (
                    <>
                      <span>Simpan &amp; Perbarui Kata Sandi</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

