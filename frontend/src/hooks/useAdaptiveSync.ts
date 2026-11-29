'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';

export interface UseAdaptiveSyncOptions {
  projectId?: string | null;
  enabled?: boolean;
  /** Interval polling saat user aktif dalam ms (default: 12.000ms = 12 detik) */
  activeIntervalMs?: number;
  /** Interval polling saat user diam >1 menit dalam ms (default: 30.000ms = 30 detik) */
  idleIntervalMs?: number;
  /** Interval polling saat user diam >5 menit dalam ms (default: 60.000ms = 60 detik) */
  deepIdleIntervalMs?: number;
  /** Callback yang dipanggil hanya jika server mendeteksi perubahan data baru atau saat tab kembali aktif */
  onSync: () => void | Promise<void>;
}

/**
 * useAdaptiveSync
 * Hook sinkronisasi real-time cerdas dengan efisiensi sumber daya maksimal:
 * 1. 0 request saat tab tidak aktif / di-minimize (Page Visibility API)
 * 2. 0 byte respons via HTTP 304 Not Modified jika tidak ada data baru (ETag)
 * 3. Pemulihan instan saat tab dibuka kembali (Instant Catch-Up on Focus)
 * 4. Relaksasi interval otomatis saat pengguna diam (Exponential Idle Backoff)
 */
export function useAdaptiveSync({
  projectId,
  enabled = true,
  activeIntervalMs = 12000,
  idleIntervalMs = 30000,
  deepIdleIntervalMs = 60000,
  onSync,
}: UseAdaptiveSyncOptions) {
  const { user } = useAuth();
  const isSaverMode = user?.preferences?.syncMode === 'saver';
  const effectiveActiveMs = isSaverMode ? Math.max(activeIntervalMs, 60000) : activeIntervalMs;
  const effectiveIdleMs = isSaverMode ? Math.max(idleIntervalMs, 120000) : idleIntervalMs;
  const effectiveDeepIdleMs = isSaverMode ? Math.max(deepIdleIntervalMs, 180000) : deepIdleIntervalMs;

  const lastEtagRef = useRef<string | null>(null);
  const lastActiveTimeRef = useRef<number>(Date.now());
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isCheckingRef = useRef<boolean>(false);
  const onSyncRef = useRef(onSync);

  // Selalu gunakan referensi onSync terbaru
  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  // Pantau aktivitas pengguna untuk menghitung durasi waktu diam (idle detection)
  useEffect(() => {
    const markActive = () => {
      lastActiveTimeRef.current = Date.now();
    };

    window.addEventListener('mousemove', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('scroll', markActive, { passive: true });
    window.addEventListener('touchstart', markActive, { passive: true });

    return () => {
      window.removeEventListener('mousemove', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('scroll', markActive);
      window.removeEventListener('touchstart', markActive);
    };
  }, []);

  const checkSyncState = useCallback(async () => {
    if (!enabled || !projectId || isCheckingRef.current) return;

    // Bekukan request sepenuhnya jika tab sedang tidak dilihat pengguna
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }

    // Hindari request jika koneksi internet klien sedang offline
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    isCheckingRef.current = true;
    try {
      const headers: Record<string, string> = {};
      if (lastEtagRef.current) {
        headers['If-None-Match'] = lastEtagRef.current;
      }

      const res = await fetch(`/api/track/sync-state?projectId=${encodeURIComponent(projectId)}`, {
        headers,
        credentials: 'include',
      });

      // 304 Not Modified: Data server sama persis dengan browser (0 byte bandwidth, 0 re-render)
      if (res.status === 304) {
        return;
      }

      if (res.ok) {
        const etag = res.headers.get('ETag');
        if (etag) {
          lastEtagRef.current = etag;
        }
        // Server mendeteksi data baru (klik atau prospek masuk) -> Segarkan data komponen
        await onSyncRef.current();
      }
    } catch {
      // Tangani anomali jaringan sementara secara senyap tanpa merusak UI
    } finally {
      isCheckingRef.current = false;
    }
  }, [enabled, projectId]);

  // Penjadwal Polling Adaptif Otomatis
  useEffect(() => {
    if (!enabled || !projectId) return;

    let isSubscribed = true;

    const scheduleNext = () => {
      if (!isSubscribed) return;

      const idleDuration = Date.now() - lastActiveTimeRef.current;
      let delay = effectiveActiveMs;

      if (idleDuration > 5 * 60 * 1000) {
        delay = effectiveDeepIdleMs; // 60 detik (atau 180 detik pada saver mode) jika user diam > 5 menit
      } else if (idleDuration > 60 * 1000) {
        delay = effectiveIdleMs; // 30 detik (atau 120 detik pada saver mode) jika user diam > 1 menit
      }

      timerRef.current = setTimeout(async () => {
        await checkSyncState();
        scheduleNext();
      }, delay);
    };

    // Segarkan seketika saat tab kembali dibuka atau jendela difokuskan
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        lastActiveTimeRef.current = Date.now();
        checkSyncState();
      }
    };

    const handleWindowFocus = () => {
      lastActiveTimeRef.current = Date.now();
      checkSyncState();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    // Jalankan scheduler
    scheduleNext();

    return () => {
      isSubscribed = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [
    enabled,
    projectId,
    activeIntervalMs,
    idleIntervalMs,
    deepIdleIntervalMs,
    checkSyncState,
  ]);

  return {
    forceCheck: checkSyncState,
  };
}

