'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from './cn';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  title?: string;
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends ToastOptions {
  id: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  pushToast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
  success: (message: string, title?: string) => string;
  error: (message: string, title?: string) => string;
  warning: (message: string, title?: string) => string;
  info: (message: string, title?: string) => string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_CONFIG: Record<
  ToastVariant,
  { icon: React.ComponentType<{ className?: string }>; container: string; iconColor: string }
> = {
  success: {
    icon: CheckCircle2,
    container: 'bg-white border-emerald-200 text-zinc-900',
    iconColor: 'text-emerald-600',
  },
  error: {
    icon: AlertCircle,
    container: 'bg-white border-rose-200 text-zinc-900',
    iconColor: 'text-rose-600',
  },
  warning: {
    icon: AlertTriangle,
    container: 'bg-white border-amber-200 text-zinc-900',
    iconColor: 'text-amber-600',
  },
  info: {
    icon: Info,
    container: 'bg-white border-zinc-200 text-zinc-900',
    iconColor: 'text-indigo-600',
  },
};

const MAX_VISIBLE_TOASTS = 4;
const DEFAULT_DURATION_MS = 4500;

/**
 * Global toast notification provider rendering stacked bottom-right feedback banners.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const pushToast = useCallback(
    ({ title, message, variant = 'info', durationMs = DEFAULT_DURATION_MS }: ToastOptions) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), { id, title, message, variant }]);

      if (durationMs > 0 && typeof window !== 'undefined') {
        const timerId = window.setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timerId);
      }

      return id;
    },
    [dismissToast]
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      pushToast,
      dismissToast,
      success: (message, title) => pushToast({ variant: 'success', message, title }),
      error: (message, title) => pushToast({ variant: 'error', message, title, durationMs: 6000 }),
      warning: (message, title) => pushToast({ variant: 'warning', message, title }),
      info: (message, title) => pushToast({ variant: 'info', message, title }),
    }),
    [pushToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifikasi sistem"
        className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const config = VARIANT_CONFIG[item.variant];
          const Icon = config.icon;

          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                'pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-modal animate-ui-slide-up',
                config.container
              )}
            >
              <Icon className={cn('w-4 h-4 mt-0.5 shrink-0', config.iconColor)} aria-hidden="true" />
              <div className="flex-1 min-w-0 space-y-0.5">
                {item.title && (
                  <p className="text-xs font-semibold text-zinc-900 leading-tight">{item.title}</p>
                )}
                <p className="text-xs text-zinc-600 leading-relaxed break-words">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Tutup notifikasi"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Hook for triggering standardized toast notifications inside ToastProvider.
 */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
