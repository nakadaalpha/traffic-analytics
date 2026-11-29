'use client';

import React, { useState, useMemo } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Doughnut, Bar } from 'react-chartjs-2';
import {
  TrendingUp,
  Smartphone,
  BarChart2,
  Sparkles,
  Info,
  CheckCircle2,
  AlertCircle,
  MousePointerClick,
  MapPin,
  Filter,
  ArrowDownUp,
  Share2,
} from 'lucide-react';
import { resolveElementName } from '@/lib/elementNaming';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export interface MetricRow {
  project_id: string;
  element_id: string;
  page_path: string;
  total_clicks: string | number;
  last_clicked_at: string;
  display_name?: string | null;
}

export interface ClickEventRow {
  id: string;
  project_id: string;
  element_id: string;
  page_path: string;
  session_id: string;
  user_id: number | null;
  user_agent: string | null;
  ip_address: string;
  country?: string;
  city?: string;
  created_at: string;
  display_name?: string | null;
}

interface AnalyticsChartJsDemoProps {
  projectId?: string;
  projectName?: string;
  metrics?: MetricRow[];
  events?: ClickEventRow[];
  loading?: boolean;
}

// Helper deteksi warna brand resmi untuk CTA sosial media & platform
function getCtaBrandColor(elementId: string): { bg: string; hover: string; label: string } {
  const lower = elementId.toLowerCase();
  if (lower.includes('whatsapp') || lower.includes('wa')) {
    return { bg: '#25D366', hover: '#1ebe5d', label: 'WhatsApp' };
  }
  if (lower.includes('gmail') || lower.includes('email') || lower.includes('mailto')) {
    return { bg: '#EA4335', hover: '#c5221f', label: 'Gmail' };
  }
  if (lower.includes('instagram') || lower.includes('ig')) {
    return { bg: '#C13584', hover: '#a82c71', label: 'Instagram' };
  }
  if (lower.includes('linkedin')) {
    return { bg: '#0077B5', hover: '#005f93', label: 'LinkedIn' };
  }
  if (lower.includes('github') || lower.includes('git')) {
    return { bg: '#24292E', hover: '#1b1f23', label: 'GitHub' };
  }
  if (lower.includes('youtube') || lower.includes('yt')) {
    return { bg: '#EF4444', hover: '#dc2626', label: 'YouTube' };
  }
  if (lower.includes('twitter') || lower.includes('x.com')) {
    return { bg: '#0F1419', hover: '#000000', label: 'X / Twitter' };
  }
  if (lower.includes('telegram') || lower.includes('t.me')) {
    return { bg: '#229ED9', hover: '#1d8bc0', label: 'Telegram' };
  }
  if (lower.includes('facebook') || lower.includes('fb')) {
    return { bg: '#1877F2', hover: '#1464cc', label: 'Facebook' };
  }
  if (lower.includes('tiktok')) {
    return { bg: '#000000', hover: '#18181b', label: 'TikTok' };
  }
  return { bg: '#18181b', hover: '#27272a', label: '' };
}

// Helper deteksi Sistem Operasi (OS) dari User-Agent
function parseOs(ua: string | null | undefined): string {
  if (!ua) return 'Lainnya';
  const lower = ua.toLowerCase();
  if (lower.includes('ipad')) return 'iPadOS';
  if (lower.includes('iphone') || lower.includes('ios')) return 'iOS';
  if (lower.includes('android')) return 'Android';
  if (lower.includes('macintosh') || lower.includes('mac os')) return 'macOS';
  if (lower.includes('windows')) return 'Windows';
  if (lower.includes('linux') || lower.includes('x11') || lower.includes('ubuntu')) return 'Linux';
  return 'Lainnya';
}

// Helper warna brand resmi untuk Sistem Operasi
function getOsColor(os: string): { bg: string; hover: string } {
  switch (os) {
    case 'macOS':
      return { bg: '#18181b', hover: '#09090b' }; // Apple Slate Black
    case 'Windows':
      return { bg: '#0284c7', hover: '#0369a1' }; // Windows Sky Blue
    case 'Android':
      return { bg: '#16a34a', hover: '#15803d' }; // Android Emerald Green
    case 'iOS':
      return { bg: '#6366f1', hover: '#4f46e5' }; // Apple iOS Indigo
    case 'iPadOS':
      return { bg: '#8b5cf6', hover: '#7c3aed' }; // iPadOS Purple
    case 'Linux':
      return { bg: '#ea580c', hover: '#c2410c' }; // Linux Ubuntu Orange
    default:
      return { bg: '#71717a', hover: '#52525b' }; // Neutral Zinc
  }
}

export default function AnalyticsChartJsDemo({
  projectId = '',
  projectName = '',
  metrics = [],
  events = [],
  loading = false,
}: AnalyticsChartJsDemoProps) {
  const [timeRange, setTimeRange] = useState<'24h' | '7d' | '30d'>('7d');
  
  // State Filter & Sorting untuk Horizontal Bar Chart CTA
  const [ctaFilter, setCtaFilter] = useState<'all' | 'social'>('all');
  const [ctaSort, setCtaSort] = useState<'desc' | 'asc' | 'alpha-asc' | 'alpha-desc'>('desc');
  const [ctaLimit, setCtaLimit] = useState<number | 'all'>(5);

  // 1. Total Klik Nyata
  const totalClicks = useMemo(() => {
    return metrics.reduce((sum, item) => sum + (Number(item.total_clicks) || 0), 0);
  }, [metrics]);

  // Hitung berapa tombol sosial media yang terdaftar
  const socialCtaCount = useMemo(() => {
    return metrics.filter((m) => Boolean(getCtaBrandColor(m.element_id).label)).length;
  }, [metrics]);

  // Top CTA absolut untuk smart insights (tidak terpengaruh visual filter)
  const sortedCtaList = useMemo(() => {
    return [...metrics]
      .map((m) => {
        const resolved = resolveElementName(m.element_id, m.display_name);
        return {
          element_id: m.element_id,
          display_name: m.display_name,
          resolvedName: resolved.displayName,
          clicks: Number(m.total_clicks) || 0,
          page_path: m.page_path,
        };
      })
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 5);
  }, [metrics]);

  // 2. Data Tombol CTA (Horizontal Bar Chart) dengan Dukungan Filter Kategori & Sorting Lengkap
  const processedCtaList = useMemo(() => {
    let list = [...metrics].map((m) => {
      const brand = getCtaBrandColor(m.element_id);
      const resolved = resolveElementName(m.element_id, m.display_name);
      return {
        element_id: m.element_id,
        display_name: m.display_name,
        resolvedName: resolved.displayName,
        isCustom: resolved.isCustom,
        isAutoNamed: resolved.isAutoNamed,
        clicks: Number(m.total_clicks) || 0,
        page_path: m.page_path,
        isSocial: Boolean(brand.label) || resolved.isAutoNamed,
        socialLabel: brand.label || resolved.brandLabel,
      };
    });

    // Filter sosial media jika diaktifkan
    if (ctaFilter === 'social') {
      list = list.filter((item) => item.isSocial);
    }

    // Sorting sesuai pilihan user
    if (ctaSort === 'desc') {
      list.sort((a, b) => b.clicks - a.clicks);
    } else if (ctaSort === 'asc') {
      list.sort((a, b) => a.clicks - b.clicks);
    } else if (ctaSort === 'alpha-asc') {
      list.sort((a, b) => a.resolvedName.localeCompare(b.resolvedName));
    } else if (ctaSort === 'alpha-desc') {
      list.sort((a, b) => b.resolvedName.localeCompare(a.resolvedName));
    }

    // Pemotongan limit tampilan
    if (ctaLimit !== 'all') {
      list = list.slice(0, ctaLimit);
    }

    return list;
  }, [metrics, ctaFilter, ctaSort, ctaLimit]);

  const barData = useMemo(() => {
    if (processedCtaList.length === 0) {
      return {
        labels: ['Tidak ada data'],
        datasets: [
          {
            label: 'Jumlah Klik',
            data: [0],
            backgroundColor: ['#e4e4e7'],
            borderRadius: 4,
            barPercentage: 0.5,
          },
        ],
      };
    }

    const defaultColor = '#27272a'; // zinc-800
    const backgroundColors = processedCtaList.map((item) => {
      const brand = getCtaBrandColor(item.element_id);
      if (brand.label) return brand.bg;
      return defaultColor;
    });

    const hoverColors = processedCtaList.map((item) => {
      const brand = getCtaBrandColor(item.element_id);
      if (brand.label) return brand.hover;
      return '#09090b';
    });

    return {
      labels: processedCtaList.map((item) => item.resolvedName),
      datasets: [
        {
          label: 'Jumlah Klik',
          data: processedCtaList.map((item) => item.clicks),
          backgroundColor: backgroundColors,
          hoverBackgroundColor: hoverColors,
          borderRadius: 4,
          barPercentage: processedCtaList.length === 1 ? 0.35 : 0.6,
        },
      ],
    };
  }, [processedCtaList]);

  const maxClickVal = Math.max(...processedCtaList.map((i) => i.clicks), 5);
  const barOptions: any = {
    indexAxis: 'y' as const,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#18181b',
        titleColor: '#ffffff',
        bodyColor: '#ffffff',
        padding: 10,
        cornerRadius: 8,
        displayColors: false,
        callbacks: {
          label: (context: any) => {
            const item = processedCtaList[context.dataIndex];
            const rawId = item?.element_id || '';
            const brand = getCtaBrandColor(rawId);
            const tag = item?.isCustom
              ? ' (Kustom)'
              : item?.isAutoNamed
              ? ' (Auto)'
              : brand.label
              ? ` (${brand.label})`
              : '';
            const aliasTag = item?.resolvedName !== rawId ? ` [ID: #${rawId}]` : '';
            return ` ${context.parsed.x} total klik tercatat${tag}${aliasTag}`;
          },
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        max: Math.max(10, Math.ceil(maxClickVal * 1.3)),
        grid: { color: '#f4f4f5' },
        ticks: { color: '#71717a', font: { size: 10 }, stepSize: Math.max(1, Math.ceil(maxClickVal / 5)) },
      },
      y: {
        grid: { display: false },
        ticks: { color: '#18181b', font: { size: 11, weight: '500' } },
      },
    },
  };

  // 3. Data Distribusi Sistem Operasi & Perangkat (Doughnut Chart) Nyata dari user_agent
  const osStats = useMemo(() => {
    const counts: Record<string, number> = {};
    events.forEach((ev) => {
      const os = parseOs(ev.user_agent);
      counts[os] = (counts[os] || 0) + 1;
    });

    const total = events.length;
    if (total === 0) {
      return { list: [], total: 0, dominant: 'No Data', dominantPct: 0 };
    }

    const list = Object.entries(counts)
      .map(([name, count]) => {
        const pct = Math.round((count / total) * 100);
        return {
          name,
          count,
          pct,
          color: getOsColor(name),
        };
      })
      .sort((a, b) => b.count - a.count);

    return {
      list,
      total,
      dominant: list[0]?.name || 'Unknown',
      dominantPct: list[0]?.pct || 0,
    };
  }, [events]);

  const doughnutData = useMemo(() => {
    if (osStats.total === 0) {
      return {
        labels: ['Belum Ada Pengunjung'],
        datasets: [
          {
            data: [100],
            backgroundColor: ['#e4e4e7'],
            borderColor: '#ffffff',
            borderWidth: 2,
          },
        ],
      };
    }

    return {
      labels: osStats.list.map((item) => item.name),
      datasets: [
        {
          data: osStats.list.map((item) => item.pct),
          backgroundColor: osStats.list.map((item) => item.color.bg),
          hoverBackgroundColor: osStats.list.map((item) => item.color.hover),
          borderColor: '#ffffff',
          borderWidth: 2,
          hoverOffset: 4,
        },
      ],
    };
  }, [osStats]);

  const doughnutOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '72%',
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#18181b',
        titleColor: '#ffffff',
        bodyColor: '#ffffff',
        padding: 10,
        cornerRadius: 8,
        displayColors: true,
        callbacks: {
          label: (context: any) => {
            const item = osStats.list[context.dataIndex];
            if (!item) return ` ${context.parsed}%`;
            return ` ${item.name}: ${context.parsed}% (${item.count} klik)`;
          },
        },
      },
    },
  };

  // 4. Data Tren Fluktuasi Waktu (Line Chart) Nyata dari created_at
  const lineChartData = useMemo(() => {
    if (timeRange === '24h') {
      const labels = ['00-03', '03-06', '06-09', '09-12', '12-15', '15-18', '18-21', '21-24'];
      const counts = [0, 0, 0, 0, 0, 0, 0, 0];

      events.forEach((ev) => {
        try {
          const d = new Date(ev.created_at);
          const hr = d.getHours();
          const bucketIndex = Math.floor(hr / 3);
          if (bucketIndex >= 0 && bucketIndex < 8) {
            counts[bucketIndex]++;
          }
        } catch {
          // ignore date parse errors
        }
      });

      return {
        labels,
        datasets: [
          {
            label: 'Total Klik CTA',
            data: counts,
            borderColor: '#18181b',
            backgroundColor: 'rgba(24, 24, 27, 0.04)',
            fill: true,
            tension: 0.25,
            borderWidth: 2,
            pointBackgroundColor: '#18181b',
            pointBorderColor: '#ffffff',
            pointBorderWidth: 1.5,
            pointRadius: 3.5,
            pointHoverRadius: 5,
          },
        ],
      };
    }

    if (timeRange === '7d') {
      const days = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
      const counts = [0, 0, 0, 0, 0, 0, 0];

      events.forEach((ev) => {
        try {
          const d = new Date(ev.created_at);
          const dayIndex = d.getDay();
          counts[dayIndex]++;
        } catch {
          // ignore
        }
      });

      return {
        labels: days,
        datasets: [
          {
            label: 'Total Klik CTA',
            data: counts,
            borderColor: '#18181b',
            backgroundColor: 'rgba(24, 24, 27, 0.04)',
            fill: true,
            tension: 0.25,
            borderWidth: 2,
            pointBackgroundColor: '#18181b',
            pointBorderColor: '#ffffff',
            pointBorderWidth: 1.5,
            pointRadius: 3.5,
            pointHoverRadius: 5,
          },
        ],
      };
    }

    // 30 hari
    const labels = ['Minggu 1', 'Minggu 2', 'Minggu 3', 'Minggu 4'];
    const counts = [0, 0, 0, 0];
    const now = Date.now();

    events.forEach((ev) => {
      try {
        const diffDays = Math.floor((now - new Date(ev.created_at).getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays <= 7) counts[3]++;
        else if (diffDays <= 14) counts[2]++;
        else if (diffDays <= 21) counts[1]++;
        else counts[0]++;
      } catch {
        counts[3]++;
      }
    });

    return {
      labels,
      datasets: [
        {
          label: 'Total Klik CTA',
          data: counts,
          borderColor: '#18181b',
          backgroundColor: 'rgba(24, 24, 27, 0.04)',
          fill: true,
          tension: 0.25,
          borderWidth: 2,
          pointBackgroundColor: '#18181b',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          pointRadius: 3.5,
          pointHoverRadius: 5,
        },
      ],
    };
  }, [events, timeRange]);

  const maxTimelineCount = Math.max(...(lineChartData.datasets[0]?.data || [5]), 5);
  const lineOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#18181b',
        titleColor: '#ffffff',
        bodyColor: '#ffffff',
        padding: 10,
        cornerRadius: 8,
        displayColors: false,
        callbacks: {
          label: (context: any) => `${context.parsed.y} klik pada periode ini`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#71717a', font: { size: 11 } },
      },
      y: {
        beginAtZero: true,
        max: Math.max(5, Math.ceil(maxTimelineCount * 1.3)),
        grid: { color: '#f4f4f5' },
        ticks: { color: '#71717a', font: { size: 11 }, stepSize: Math.max(1, Math.ceil(maxTimelineCount / 4)) },
      },
    },
  };

  // 5. Wawasan & Rekomendasi Tindakan Dinamis
  const dynamicInsights = useMemo(() => {
    const topCta = sortedCtaList[0];
    const topShare = totalClicks > 0 && topCta ? Math.round((topCta.clicks / totalClicks) * 100) : 0;
    const uniqueSessions = new Set(events.map((e) => e.session_id).filter(Boolean)).size || 1;
    const sessionRatio = totalClicks > 0 ? (totalClicks / uniqueSessions).toFixed(2) : '0.00';

    let ctaTitle = 'Belum Ada Aktivitas CTA';
    let ctaDesc = 'Belum ada tombol CTA yang diklik pada proyek terpilih.';

    if (topCta && totalClicks > 0) {
      const topLabel = topCta.resolvedName;
      ctaTitle = `Tombol "${topLabel}" Mendominasi Konversi (${topShare}%)`;
      if (sortedCtaList.length > 1) {
        const secondLabel = sortedCtaList[1].resolvedName;
        ctaDesc = `Tombol ini telah menerima ${topCta.clicks} klik dari total ${totalClicks} klik pada proyek ini. Pengunjung lebih dominan berinteraksi lewat "${topLabel}" dibandingkan "${secondLabel}" (${sortedCtaList[1].clicks} klik).`;
      } else {
        ctaDesc = `Tombol ini menyumbang seluruh konversi klik (${topCta.clicks} klik) yang tercatat pada proyek saat ini.`;
      }
    }

    let devTitle = 'Belum Ada Data Sistem Operasi';
    let devDesc = 'Menunggu klik dari pengunjung untuk memetakan jenis perangkat.';

    if (osStats.total > 0) {
      devTitle = `Mayoritas Pengguna Menggunakan ${osStats.dominant} (${osStats.dominantPct}%)`;
      devDesc = `Interaksi didominasi oleh pengguna ${osStats.dominant} (${osStats.list[0]?.count} dari ${osStats.total} klik). Tampilan halaman dan tombol CTA terbukti berjalan optimal di platform tersebut.`;
    }

    const isHealthy = Number(sessionRatio) <= 3.0;

    // Hitung konsentrasi geolokasi pengunjung
    const cityCounts: Record<string, number> = {};
    events.forEach((ev) => {
      const city = ev.city && ev.city !== 'Unknown' ? ev.city : null;
      if (city) {
        cityCounts[city] = (cityCounts[city] || 0) + 1;
      }
    });
    const topCities = Object.entries(cityCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    return {
      ctaTitle,
      ctaDesc,
      devTitle,
      devDesc,
      uniqueSessions,
      sessionRatio,
      isHealthy,
      topCities,
    };
  }, [sortedCtaList, totalClicks, events, osStats]);

  return (
    <div className="space-y-6">
      {/* Header Bar Analitik dengan Filter Waktu */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-zinc-700 text-[11px] font-medium mb-1.5">
            <Sparkles className="w-3.5 h-3.5 text-zinc-600" />
            <span>Real-Time D1 Analytics &bull; Proyek: {projectName || projectId}</span>
          </div>
          <h2 className="text-base font-bold text-zinc-900 tracking-tight">
            Visualisasi &amp; Wawasan Analitik CTA
          </h2>
          <p className="text-xs text-zinc-500">
            Data analitik teragregasi langsung dari {events.length} riwayat klik nyata dan {metrics.length} elemen aktif
          </p>
        </div>

        {/* Filter Rentang Waktu (24 Jam / 7 Hari / 30 Hari) */}
        <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-lg border border-zinc-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTimeRange('24h')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              timeRange === '24h'
                ? 'bg-white text-zinc-900 shadow-sm border border-zinc-200/60'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            24 Jam
          </button>
          <button
            type="button"
            onClick={() => setTimeRange('7d')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              timeRange === '7d'
                ? 'bg-white text-zinc-900 shadow-sm border border-zinc-200/60'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            7 Hari
          </button>
          <button
            type="button"
            onClick={() => setTimeRange('30d')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              timeRange === '30d'
                ? 'bg-white text-zinc-900 shadow-sm border border-zinc-200/60'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            30 Hari
          </button>
        </div>
      </div>

      {/* Grid Grafik Utama */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Kolom Kiri: Tren Waktu (Line Chart) - Span 2 */}
        <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-zinc-100 text-zinc-800">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-900">Tren Fluktuasi Klik CTA</h3>
                <p className="text-[11px] text-zinc-500">
                  Total {events.length} event klik nyata dipetakan pada periode {timeRange}
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs font-semibold text-zinc-900 bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200">
                {events.length} Klik Terpetakan
              </span>
            </div>
          </div>

          <div className="h-64 w-full pt-2">
            <Line data={lineChartData} options={lineOptions} />
          </div>
        </div>

        {/* Kolom Kanan: Distribusi Perangkat (Doughnut Chart) */}
        <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-800">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900">Sistem Operasi (OS)</h3>
              <p className="text-[11px] text-zinc-500">Berdasarkan Perangkat Nyata Pengunjung</p>
            </div>
          </div>

          {/* Donut Chart Canvas with Center Stat */}
          <div className="h-44 relative flex items-center justify-center my-1">
            <Doughnut data={doughnutData} options={doughnutOptions} />
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-black text-zinc-900">
                {osStats.total > 0 ? `${osStats.dominantPct}%` : '0%'}
              </span>
              <span className="text-[10px] text-zinc-500 font-medium uppercase tracking-wider">
                {osStats.total > 0 ? osStats.dominant : 'No Data'}
              </span>
            </div>
          </div>

          {/* Legend Items Dinamis per OS */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2.5 border-t border-zinc-100 text-center">
            {osStats.total === 0 ? (
              <span className="text-xs text-zinc-400 py-1">Belum ada data OS terdeteksi</span>
            ) : (
              osStats.list.map((item) => (
                <div key={item.name} className="space-y-0.5 px-2">
                  <div className="text-xs font-bold text-zinc-900">{item.pct}%</div>
                  <div className="text-[10px] text-zinc-500 flex items-center justify-center gap-1 font-medium">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.color.bg }}
                    />
                    <span>{item.name} ({item.count})</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Grid Bawah: Performa CTA Teratas & Kotak Wawasan Otomatis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Performa CTA (Horizontal Bar) dengan Filter & Sorting */}
        <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-zinc-100 text-zinc-800">
                <BarChart2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-900">Peringkat &amp; Distribusi Tombol (CTA)</h3>
                <p className="text-[11px] text-zinc-500">
                  {processedCtaList.length} dari {metrics.length} tombol ditampilkan
                </p>
              </div>
            </div>
            <span className="text-xs text-zinc-600 font-mono bg-zinc-50 px-2 py-0.5 rounded border border-zinc-200">
              Total {totalClicks} Klik
            </span>
          </div>

          {/* Controls Bar: Filter Kategori & Opsi Sorting */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-zinc-100">
            {/* Filter Pill: Semua vs Sosial Media */}
            <div className="flex items-center bg-zinc-100 p-0.5 rounded-lg border border-zinc-200 text-xs">
              <button
                type="button"
                onClick={() => setCtaFilter('all')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  ctaFilter === 'all'
                    ? 'bg-white text-zinc-900 shadow-card border border-zinc-200/60 font-semibold'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <span>Semua</span>
                <span className="text-[10px] px-1.5 py-0.5 leading-none rounded-full bg-zinc-200/60 text-zinc-700">
                  {metrics.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setCtaFilter('social')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  ctaFilter === 'social'
                    ? 'bg-white text-zinc-900 shadow-card border border-zinc-200/60 font-semibold'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Share2 className="w-3 h-3 text-zinc-600" />
                <span>Hanya Sosmed</span>
                <span className="text-[10px] px-1.5 py-0.5 leading-none rounded-full bg-zinc-200/60 text-zinc-700">
                  {socialCtaCount}
                </span>
              </button>
            </div>

            {/* Sort & Limit Controls */}
            <div className="flex items-center gap-2">
              {/* Dropdown Sorting */}
              <div className="flex items-center gap-1 bg-white border border-zinc-200 rounded-lg px-2 py-1 text-xs shadow-card">
                <ArrowDownUp className="w-3 h-3 text-zinc-400 shrink-0" />
                <select
                  value={ctaSort}
                  onChange={(e) => setCtaSort(e.target.value as any)}
                  className="bg-transparent text-xs font-medium text-zinc-800 focus:outline-none cursor-pointer"
                >
                  <option value="desc">Klik Terbanyak</option>
                  <option value="asc">Klik Tersedikit</option>
                  <option value="alpha-asc">Nama (A - Z)</option>
                  <option value="alpha-desc">Nama (Z - A)</option>
                </select>
              </div>

              {/* Limit Pill: 5 / 10 / Semua */}
              <div className="flex items-center bg-zinc-100 p-0.5 rounded-lg border border-zinc-200 text-xs">
                <button
                  type="button"
                  onClick={() => setCtaLimit(5)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    ctaLimit === 5
                      ? 'bg-white text-zinc-900 shadow-card font-semibold'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Top 5
                </button>
                <button
                  type="button"
                  onClick={() => setCtaLimit(10)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    ctaLimit === 10
                      ? 'bg-white text-zinc-900 shadow-card font-semibold'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Top 10
                </button>
                <button
                  type="button"
                  onClick={() => setCtaLimit('all')}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    ctaLimit === 'all'
                      ? 'bg-white text-zinc-900 shadow-card font-semibold'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Semua
                </button>
              </div>
            </div>
          </div>

          {/* Chart Display / Empty State */}
          {processedCtaList.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center p-4 rounded-lg bg-zinc-50 border border-dashed border-zinc-200">
              <Share2 className="w-6 h-6 text-zinc-400 mb-2" />
              <p className="text-xs font-semibold text-zinc-700">
                {ctaFilter === 'social'
                  ? 'Tidak ada tombol media sosial yang terdeteksi pada proyek ini'
                  : 'Belum ada data interaksi tombol'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1 max-w-xs">
                {ctaFilter === 'social'
                  ? 'Tombol media sosial seperti WhatsApp, Instagram, Gmail, dll belum menerima klik.'
                  : 'Klik tombol di website untuk mulai merekam distribusi interaksi.'}
              </p>
              {ctaFilter === 'social' && (
                <button
                  type="button"
                  onClick={() => setCtaFilter('all')}
                  className="mt-3 px-3 py-1 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 cursor-pointer shadow-card"
                >
                  Tampilkan Semua Tombol
                </button>
              )}
            </div>
          ) : (
            <div
              className="w-full pt-2 transition-all duration-300"
              style={{
                height: `${Math.max(192, Math.min(360, processedCtaList.length * 34 + 40))}px`,
              }}
            >
              <Bar data={barData} options={barOptions} />
            </div>
          )}
        </div>

        {/* Wawasan Analisa Otomatis (Smart Insights) */}
        <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-3 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-800">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900">Wawasan &amp; Rekomendasi Tindakan</h3>
              <p className="text-[11px] text-zinc-500">Temuan otomatis dari data klik terkumpul</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" />
              <div>
                <strong className="text-zinc-900 block font-semibold">
                  {dynamicInsights.ctaTitle}
                </strong>
                <span className="text-zinc-600">{dynamicInsights.ctaDesc}</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" />
              <div>
                <strong className="text-zinc-900 block font-semibold">
                  {dynamicInsights.devTitle}
                </strong>
                <span className="text-zinc-600">{dynamicInsights.devDesc}</span>
              </div>
            </div>

            {dynamicInsights.topCities && dynamicInsights.topCities.length > 0 && (
              <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-zinc-900 block font-semibold">
                    Konsentrasi Wilayah Pengunjung
                  </strong>
                  <span className="text-zinc-600">
                    Interaksi klik terdeteksi berasal dari {dynamicInsights.topCities.map((c: any) => `${c.name} (${c.count} klik)`).join(', ')}.
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
            <span>
              Rasio Sesi Unik: <strong>{dynamicInsights.sessionRatio} klik / sesi</strong> ({dynamicInsights.uniqueSessions} sesi pengunjung)
            </span>
            <span
              className={`font-medium ${
                dynamicInsights.isHealthy ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {dynamicInsights.isHealthy ? 'Organik Sehat' : 'Intensitas Tinggi'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
