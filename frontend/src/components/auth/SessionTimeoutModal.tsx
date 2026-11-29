'use client';

import React from 'react';
import { ShieldAlert, Clock, LogOut, ShieldCheck } from 'lucide-react';
import { Button, Modal } from '@/components/ui';

interface SessionTimeoutModalProps {
  isOpen: boolean;
  remainingSeconds: number;
  totalWarningSeconds?: number;
  onStayLoggedIn: () => void;
  onLogoutNow: () => void;
  isExtending?: boolean;
}

/**
 * Security idle warning modal prompting the user to extend or end their session.
 */
export default function SessionTimeoutModal({
  isOpen,
  remainingSeconds,
  totalWarningSeconds = 60,
  onStayLoggedIn,
  onLogoutNow,
  isExtending = false,
}: SessionTimeoutModalProps) {
  const pct = Math.max(0, Math.min(100, (remainingSeconds / totalWarningSeconds) * 100));
  const isUrgent = remainingSeconds <= 15;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isExtending ? () => {} : onStayLoggedIn}
      closeOnBackdrop={false}
      closeOnEsc={!isExtending}
      hideCloseButton
      size="md"
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5">
          <Button
            variant="ghost"
            onClick={onLogoutNow}
            disabled={isExtending}
            leftIcon={<LogOut className="w-3.5 h-3.5" />}
            className="w-full sm:w-auto"
          >
            Keluar Sekarang
          </Button>
          <Button
            variant="primary"
            onClick={onStayLoggedIn}
            isLoading={isExtending}
            loadingText="Memperpanjang..."
            leftIcon={<ShieldCheck className="w-4 h-4 text-emerald-400" />}
            className="w-full sm:w-auto"
          >
            Tetap Masuk
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Header Icon & Title */}
        <div className="flex items-start gap-3.5">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
              isUrgent
                ? 'bg-rose-50 border-rose-200 text-rose-600 animate-pulse'
                : 'bg-amber-50 border-amber-200 text-amber-600'
            }`}
          >
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-zinc-900 tracking-tight">
              Sesi Anda Akan Berakhir
            </h3>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Tidak ada aktivitas terdeteksi selama beberapa waktu. Demi keamanan data prospek dan akun Anda, sistem akan keluar secara otomatis.
            </p>
          </div>
        </div>

        {/* Countdown Timer Display */}
        <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-600 flex items-center gap-1.5">
              <Clock className={`w-3.5 h-3.5 ${isUrgent ? 'text-rose-600 animate-spin' : 'text-zinc-400'}`} />
              Sisa Waktu Sesi:
            </span>
            <span
              className={`font-mono font-bold text-sm px-2.5 py-0.5 rounded-md ${
                isUrgent
                  ? 'bg-rose-100 text-rose-700 animate-pulse'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {remainingSeconds} detik
            </span>
          </div>

          {/* Shrinking Progress Bar */}
          <div className="w-full h-1.5 bg-zinc-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-1000 ease-linear rounded-full ${
                isUrgent ? 'bg-rose-500' : 'bg-amber-500'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}

