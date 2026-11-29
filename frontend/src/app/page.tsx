"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Zap,
  ArrowRight,
  BarChart3,
  Check,
  Share2,
  Sparkles,
  Users,
  ExternalLink,
  MousePointerClick,
  TrendingUp,
  Clock,
  CheckCircle2,
  ChevronDown,
  Building2,
  MessageSquare,
  PlaySquare,
  ShieldCheck,
  Command,
  Search,
  Calendar,
  AlertCircle,
  HelpCircle,
  XCircle,
  Flame,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

// Hook ringan IntersectionObserver untuk animasi reveal scroll
function useInView(options?: IntersectionObserverInit) {
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.unobserve(el);
        }
      },
      {
        threshold: 0.12,
        ...options,
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [options]);

  return { ref, inView };
}

// Wrapper komponen untuk efek transisi fade-in & slide-up saat scroll
function RevealOnScroll({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const { ref, inView } = useInView();

  return (
    <div
      ref={ref}
      style={{
        transitionDelay: `${delay}ms`,
      }}
      className={`transition-all duration-700 ease-out transform ${
        inView
          ? "opacity-100 translate-y-0"
          : "opacity-0 translate-y-8 pointer-events-none"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export default function LandingPage() {
  const { user, loading } = useAuth();

  // Scroll Spy untuk highlight section aktif di Navbar
  const [activeSection, setActiveSection] = useState<string>("");

  // Tab interaktif untuk simulasi UI Showcase per divisi
  const [mockupTab, setMockupTab] = useState<"executive" | "leads" | "social">("executive");

  // State untuk FAQ Accordion Interaktif
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    const sections = ["overview", "problem", "solutions", "how-it-works", "faq"];
    const handleScroll = () => {
      const scrollY = window.scrollY;
      const navOffset = 220;

      for (const sectionId of [...sections].reverse()) {
        const el = document.getElementById(sectionId);
        if (el) {
          const top = el.offsetTop - navOffset;
          if (scrollY >= top) {
            setActiveSection(sectionId);
            return;
          }
        }
      }
      setActiveSection("");
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navLinks = [
    { id: "solutions", label: "Solusi Divisi" },
    { id: "problem", label: "Tantangan Bisnis" },
    { id: "how-it-works", label: "Cara Kerja" },
    { id: "faq", label: "Pertanyaan (FAQ)" },
  ];

  const handleSmoothScroll = (e: React.MouseEvent<HTMLAnchorElement>, targetId: string) => {
    e.preventDefault();
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  const faqItems = [
    {
      q: "Apakah Firenalytics memerlukan akses kata sandi (password) akun media sosial saya?",
      a: "Sama sekali tidak. Firenalytics menggunakan protokol OAuth 2.0 resmi langsung dari masing-masing penyedia (Google untuk YouTube, Meta untuk Instagram & Facebook, dan TikTok for Business). Anda melakukan otorisasi aman di halaman resmi platform tersebut tanpa pernah membagikan password ke sistem kami.",
    },
    {
      q: "Bagaimana cara kerja kotak masuk prospek terpadu (Omnichannel Leads)?",
      a: "Setiap pesan prospek yang masuk dari pesan langsung Instagram DM, WhatsApp Bisnis, Facebook Messenger, TikTok Leads, maupun formulir pendaftaran website Anda akan otomatis dialirkan ke satu konsol CRM terpadu. Tim penjualan Anda dapat memantau waktu respons (Speed-to-Lead SLA), memberi label prospek prioritas (Hot Lead), dan menghubungi kembali dalam sekali klik.",
    },
    {
      q: "Apakah script pelacak Firenalytics akan memperlambat waktu muat website saya?",
      a: "Tidak. Script pelacak Firenalytics berukuran kurang dari 5 KB dan berjalan secara asinkron (non-blocking) menggunakan teknologi Browser Beacon API. Pengunjung website Anda tidak akan merasakan jeda loading sekecil apa pun.",
    },
    {
      q: "Apakah saya bisa mengelola lebih dari satu brand atau bisnis klien?",
      a: "Tentu saja. Firenalytics memiliki fitur Workspace & Brand Switcher bawaan. Anda dapat memisahkan data analitik, akun media sosial, dan daftar prospek untuk setiap brand atau klien agensi dengan hak akses tim yang terisolasi aman.",
    },
    {
      q: "Apakah saya memerlukan kartu kredit untuk mulai menggunakan Firenalytics?",
      a: "Tidak perlu kartu kredit. Anda dapat langsung membuat akun gratis, memasang pelacak, dan menghubungkan media sosial Anda dalam waktu kurang dari dua menit.",
    },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col selection:bg-zinc-900 selection:text-white">
      {/* 1. Public Minimal Header dengan Active Section Tracker */}
      <nav className="w-full border-b border-zinc-200/80 bg-white/90 backdrop-blur-md sticky top-0 z-50 transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Logo & Brand */}
          <Link href="/" className="flex items-center space-x-3 group cursor-pointer">
            <span className="p-1.5 rounded-lg bg-zinc-900 text-white shadow-xs group-hover:scale-105 transition-transform duration-200">
              <Zap className="w-5 h-5" />
            </span>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-zinc-900">
                Firenalytics
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600 border border-zinc-200">
                v2.0
              </span>
            </div>
          </Link>

          {/* Navigation Links (Desktop) */}
          <div className="hidden md:flex items-center space-x-1 text-xs font-semibold text-zinc-600">
            {navLinks.map((link) => {
              const isActive = activeSection === link.id;
              return (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  onClick={(e) => handleSmoothScroll(e, link.id)}
                  className={`px-3 py-1.5 rounded-lg transition-all duration-200 relative ${
                    isActive
                      ? "text-zinc-900 bg-zinc-100 font-bold shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50"
                  }`}
                >
                  <span>{link.label}</span>
                  {isActive && (
                    <span className="absolute -bottom-1 left-3 right-3 h-0.5 bg-zinc-900 rounded-full animate-in fade-in zoom-in-95 duration-200" />
                  )}
                </a>
              );
            })}
          </div>

          {/* User Auth Action Buttons */}
          <div className="flex items-center gap-2.5">
            {!loading && user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-flex text-xs text-zinc-500 font-medium">
                  Halo, <strong className="text-zinc-800 font-semibold">{user.name || user.username}</strong>
                </span>
                <Link
                  href="/dashboard"
                  className="px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98]"
                >
                  <span>Buka Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-zinc-700 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
                >
                  Masuk
                </Link>
                <Link
                  href="/register"
                  className="px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98]"
                >
                  <span>Daftar Gratis</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </nav>

      {/* 2. Hero Section (Value Proposition Berbasis Hasil Nyata) */}
      <section id="overview" className="pt-14 sm:pt-20 pb-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full text-center">
        <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-700">
          {/* Eyebrow Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-700 text-xs font-semibold shadow-2xs hover:border-zinc-300 transition-colors">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>Platform Analitik Omni-Channel &amp; Inbound Leads CRM Terpadu</span>
          </div>

          {/* Primary Outcome-Driven Headline */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-zinc-900 leading-[1.12]">
            Hubungkan Trafik Web, Jangkauan Media Sosial, dan Closing Prospek Bisnis Anda
          </h1>

          {/* Subheadline Berorientasi Solusi Bisnis */}
          <p className="text-zinc-600 text-sm sm:text-base lg:text-lg max-w-2xl mx-auto leading-relaxed">
            Hilangkan data tercecer dan pesan pelanggan yang terabaikan. Pantau konversi tombol aksi website, bandingkan performa konten di 4 platform sosial, dan kelola prospek inbound hingga closing dalam satu konsol kerja.
          </p>

          {/* Action CTAs */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href={user ? "/dashboard" : "/register"}
              className="px-6 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-2 shadow-sm active:scale-[0.98] hover:shadow-md"
            >
              <span>{user ? "Masuk ke Dashboard" : "Mulai Gratis — Tanpa Kartu Kredit"}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="#how-it-works"
              onClick={(e) => handleSmoothScroll(e, "how-it-works")}
              className="px-5 py-3 rounded-xl bg-white hover:bg-zinc-100 text-zinc-800 font-semibold text-xs sm:text-sm border border-zinc-200 transition-all flex items-center gap-2 shadow-2xs cursor-pointer active:scale-[0.98]"
            >
              <span>Pelajari Cara Kerja</span>
            </a>
          </div>

          {/* Trust & Friction Reversal Highlights */}
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3 text-xs font-medium text-zinc-500">
            <div className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>Setup Kurang dari 2 Menit</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>4 Platform Sosial Resmi</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>Multi-Brand &amp; Multi-Tenant Workspace</span>
            </div>
          </div>
        </div>

        {/* 3. Interactive Persona-Driven UI Showcase (3 Tab Divisi) */}
        <div className="mt-12 max-w-5xl mx-auto rounded-2xl border border-zinc-200 bg-white p-3 sm:p-5 shadow-xl text-left transition-all duration-300 hover:shadow-2xl">
          {/* Header Bar Simulasi Aplikasi */}
          <div className="flex flex-wrap items-center justify-between pb-3 mb-4 border-b border-zinc-100 text-xs gap-3">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
              </div>
              <span className="text-zinc-300 mx-1">|</span>
              <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 font-medium text-zinc-700">
                <Building2 className="w-3 h-3 text-zinc-500" />
                <span>Nusantara Retail</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1 rounded font-bold">Owner</span>
              </div>
            </div>

            {/* Tab Persona Switcher */}
            <div className="flex items-center bg-zinc-100 p-0.5 rounded-lg border border-zinc-200 text-xs">
              <button
                type="button"
                onClick={() => setMockupTab("executive")}
                className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  mockupTab === "executive"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Divisi Manajemen (Executive)
              </button>
              <button
                type="button"
                onClick={() => setMockupTab("leads")}
                className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  mockupTab === "leads"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Divisi Penjualan (CRM Leads)
              </button>
              <button
                type="button"
                onClick={() => setMockupTab("social")}
                className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  mockupTab === "social"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Divisi Pemasaran (Media Sosial)
              </button>
            </div>

            <div className="flex items-center gap-2 text-zinc-500 text-[11px]">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="hidden sm:inline font-mono">Live Sync</span>
            </div>
          </div>

          {/* Tab 1: Divisi Manajemen (Executive Cockpit) */}
          {mockupTab === "executive" && (
            <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1">
                  <div className="flex items-center justify-between text-zinc-500 text-xs">
                    <span>Total Konversi Web</span>
                    <MousePointerClick className="w-3.5 h-3.5 text-zinc-400" />
                  </div>
                  <div className="text-2xl font-black text-zinc-900 tracking-tight">3,842</div>
                  <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    <span>+24.6% dari bulan lalu</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1">
                  <div className="flex items-center justify-between text-zinc-500 text-xs">
                    <span>Audiens 4 Platform</span>
                    <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                  </div>
                  <div className="text-2xl font-black text-zinc-900 tracking-tight">42,680</div>
                  <div className="text-[11px] text-zinc-500">YouTube, IG, TikTok, FB</div>
                </div>

                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1">
                  <div className="flex items-center justify-between text-zinc-500 text-xs">
                    <span>Prospek Masuk (Leads)</span>
                    <MessageSquare className="w-3.5 h-3.5 text-blue-500" />
                  </div>
                  <div className="text-2xl font-black text-zinc-900 tracking-tight">128 Prospek</div>
                  <div className="text-[11px] text-emerald-600 font-medium">85% Sudah Dihubungi</div>
                </div>

                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1">
                  <div className="flex items-center justify-between text-zinc-500 text-xs">
                    <span>Potensi Nilai Pipeline</span>
                    <Flame className="w-3.5 h-3.5 text-amber-500" />
                  </div>
                  <div className="text-xl font-black text-zinc-900 tracking-tight">Rp 185.000.000</div>
                  <div className="text-[11px] text-zinc-500">Estimasi deal closing</div>
                </div>
              </div>

              {/* Multi-Period Strip Preview */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-zinc-600">
                  <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                  <span className="font-medium">Periode Analisis:</span>
                  <span className="px-2 py-0.5 rounded bg-zinc-100 font-semibold text-zinc-800">30 Hari Terakhir</span>
                </div>
                <div className="text-[11px] text-zinc-400 font-mono">
                  Multi-Period Engine &bull; Resolusi 0ms
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Divisi Penjualan (CRM Leads) */}
          {mockupTab === "leads" && (
            <div className="space-y-3 animate-in fade-in zoom-in-95 duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                  <div className="text-xs text-zinc-500">Prospek Belum Dihubungi</div>
                  <div className="text-xl font-black text-amber-600">6 Prospek Baru</div>
                  <div className="text-[10px] text-zinc-400">Butuh respon segera</div>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                  <div className="text-xs text-zinc-500">Speed-to-Lead Rata-Rata</div>
                  <div className="text-xl font-black text-emerald-600">8 Menit</div>
                  <div className="text-[10px] text-emerald-600 font-medium">Sesuai SLA Perusahaan</div>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                  <div className="text-xs text-zinc-500">Tingkat Kualifikasi (Qualified)</div>
                  <div className="text-xl font-black text-zinc-900">74.2%</div>
                  <div className="text-[10px] text-zinc-400">Niat transaksi tinggi</div>
                </div>
              </div>

              {/* Feed Cuplikan Prospek */}
              <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100 bg-white overflow-hidden text-xs">
                <div className="p-3 flex items-center justify-between bg-zinc-50/50">
                  <div className="flex items-center gap-2.5">
                    <span className="px-1.5 py-0.5 rounded bg-pink-100 text-pink-700 font-bold text-[10px]">Instagram</span>
                    <span className="font-bold text-zinc-900">@mitra.bisnis</span>
                    <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">🔥 Hot Lead</span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">4 menit lalu</span>
                </div>
                <div className="p-3 flex items-center justify-between">
                  <p className="text-zinc-600 italic truncate max-w-md">
                    &quot;Halo kak, untuk paket layanan konsultasi bisnis dan implementasi sistem berapa estimasi biayanya? Boleh kirimkan proposal penawarannya?&quot;
                  </p>
                  <span className="text-[11px] font-bold text-emerald-600 shrink-0 ml-2">Rp 45.000.000</span>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Divisi Pemasaran (Media Sosial) */}
          {mockupTab === "social" && (
            <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl border border-zinc-200 bg-zinc-50">
                  <div className="text-xs font-bold text-red-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-600" />
                    <span>YouTube</span>
                  </div>
                  <div className="text-lg font-black text-zinc-900 mt-1">18.4K Subs</div>
                  <div className="text-[10px] text-zinc-400">240K total views</div>
                </div>

                <div className="p-3 rounded-xl border border-zinc-200 bg-zinc-50">
                  <div className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-zinc-900" />
                    <span>TikTok</span>
                  </div>
                  <div className="text-lg font-black text-zinc-900 mt-1">26.2K Followers</div>
                  <div className="text-[10px] text-zinc-400">8.4% engagement</div>
                </div>

                <div className="p-3 rounded-xl border border-zinc-200 bg-zinc-50">
                  <div className="text-xs font-bold text-pink-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-pink-600" />
                    <span>Instagram</span>
                  </div>
                  <div className="text-lg font-black text-zinc-900 mt-1">14.1K Followers</div>
                  <div className="text-[10px] text-zinc-400">488 postingan feed</div>
                </div>

                <div className="p-3 rounded-xl border border-zinc-200 bg-zinc-50">
                  <div className="text-xs font-bold text-blue-600 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    <span>Facebook</span>
                  </div>
                  <div className="text-lg font-black text-zinc-900 mt-1">8.9K Likes</div>
                  <div className="text-[10px] text-zinc-400">Halaman terverifikasi</div>
                </div>
              </div>

              {/* AI Golden Posting Hours Preview */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-zinc-700">
                    <strong>Jadwal Unggahan Emas:</strong> Kamis &amp; Jumat pukul 06:00 - 09:00 WIB terbukti memicu interaksi 35% lebih tinggi.
                  </span>
                </div>
                <span className="text-[10px] font-mono text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-bold shrink-0">
                  Rekomendasi AI
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Solusi Fitur Unggulan Berdasarkan 3 Divisi Kunci */}
      <section
        id="solutions"
        className="scroll-mt-24 py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-12"
      >
        <RevealOnScroll>
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Dirancang untuk Kolaborasi Tim
            </div>
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-zinc-900">
              Satu Platform, Solusi Tuntas untuk 3 Divisi Kunci Perusahaan
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 leading-relaxed">
              Setiap divisi mendapatkan metrik dan alat kerja yang relevan langsung dengan target operasional mereka.
            </p>
          </div>
        </RevealOnScroll>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Pilar 1: Divisi Penjualan & Tim CRM */}
          <RevealOnScroll delay={100}>
            <div className="p-6 sm:p-7 rounded-2xl bg-white border border-zinc-200 shadow-xs flex flex-col justify-between hover:border-zinc-300 hover:shadow-lg transition-all duration-300 h-full space-y-5">
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-amber-50 text-amber-700 w-fit border border-amber-200">
                  <MessageSquare className="w-6 h-6 text-amber-600" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">Untuk Tim Penjualan &amp; CS</span>
                  <h3 className="text-lg font-bold text-zinc-900 mt-1">
                    Omnichannel Inbound Leads CRM
                  </h3>
                </div>
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Semua pesan calon pelanggan dari WhatsApp, Instagram, Facebook, TikTok, dan Web Form otomatis terpusat di satu antarmuka kerja tanpa perlu berpindah-pindah aplikasi smartphone.
                </p>
                <ul className="space-y-2 text-xs text-zinc-600 pt-2 border-t border-zinc-100">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Speed-to-Lead SLA Timer:</strong> Pantau kecepatan respon agar prospek panas tidak direbut kompetitor.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Pipeline Closing &amp; Deal Value:</strong> Catat estimasi nilai transaksi dalam Rupiah hingga kesepakatan tercapai.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>1-Click Quick Chat Launcher:</strong> Hubungi kembali prospek seketika dengan pesan pembuka resmi yang otomatis terisi.</span>
                  </li>
                </ul>
              </div>
            </div>
          </RevealOnScroll>

          {/* Pilar 2: Divisi Pemasaran & Tim Konten */}
          <RevealOnScroll delay={200}>
            <div className="p-6 sm:p-7 rounded-2xl bg-white border border-zinc-200 shadow-xs flex flex-col justify-between hover:border-zinc-300 hover:shadow-lg transition-all duration-300 h-full space-y-5">
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-indigo-50 text-indigo-700 w-fit border border-indigo-200">
                  <PlaySquare className="w-6 h-6 text-indigo-600" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">Untuk Tim Pemasaran &amp; Kreator</span>
                  <h3 className="text-lg font-bold text-zinc-900 mt-1">
                    Intelijensi Konten 4 Platform Resmi
                  </h3>
                </div>
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Sinkronisasi metrik akun dan performa postingan video di YouTube, TikTok, Instagram, dan Facebook secara otomatis. Ketahui konten mana yang benar-benar menghasilkan penjualan.
                </p>
                <ul className="space-y-2 text-xs text-zinc-600 pt-2 border-t border-zinc-100">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>AI Golden Posting Hours:</strong> Rekomendasi jam tayang terbaik saat audiens Anda paling aktif berinteraksi.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Bilingual Sentiment Analysis:</strong> Pahami komentar dan sentimen audiens secara otomatis tanpa membaca ratusan chat manual.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Link-in-Bio Traffic Attribution:</strong> Lacak video mana yang menyumbang klik tombol order di website Anda.</span>
                  </li>
                </ul>
              </div>
            </div>
          </RevealOnScroll>

          {/* Pilar 3: Divisi Manajemen & Pemilik Bisnis */}
          <RevealOnScroll delay={300}>
            <div className="p-6 sm:p-7 rounded-2xl bg-white border border-zinc-200 shadow-xs flex flex-col justify-between hover:border-zinc-300 hover:shadow-lg transition-all duration-300 h-full space-y-5">
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 w-fit border border-emerald-200">
                  <BarChart3 className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Untuk Pemilik Bisnis &amp; Eksekutif</span>
                  <h3 className="text-lg font-bold text-zinc-900 mt-1">
                    Unified Executive Cockpit
                  </h3>
                </div>
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Dapatkan visibilitas 360 derajat terhadap seluruh saluran pertumbuhan bisnis. Pantau konversi website, pertumbuhan pengikut, dan potensi omset dalam satu layar.
                </p>
                <ul className="space-y-2 text-xs text-zinc-600 pt-2 border-t border-zinc-100">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Multi-Period Time Travel:</strong> Bandingkan performa hari ini, 7 hari, 30 hari, atau bulan ini secara instan tanpa jeda loading.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Multi-Brand Workspace Switcher:</strong> Kelola portofolio brand atau klien agensi terpisah dalam satu akun terpusat.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Universal Command Palette (⌘K):</strong> Navigasi kilat berbasis keyboard untuk beralih workspace atau memeriksa data.</span>
                  </li>
                </ul>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* 5. Agitasi Masalah: Sebelum vs Sesudah Firenalytics */}
      <section id="problem" className="scroll-mt-24 py-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        <RevealOnScroll>
          <div className="text-center max-w-2xl mx-auto space-y-2 mb-12">
            <div className="text-xs font-bold uppercase tracking-wider text-rose-600">
              Transformasi Operasional
            </div>
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-zinc-900">
              Mengapa Perusahaan Beralih ke Firenalytics?
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 leading-relaxed">
              Bandingkan beban operasional manual tim Anda dengan alur kerja modern yang serba terotomasi.
            </p>
          </div>
        </RevealOnScroll>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Kolom Sebelum */}
          <RevealOnScroll delay={100}>
            <div className="p-6 rounded-2xl bg-white border border-rose-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm border-b border-rose-100 pb-3">
                <XCircle className="w-5 h-5 text-rose-600" />
                <span>Tanpa Firenalytics (Cara Lama yang Melelahkan)</span>
              </div>
              <ul className="space-y-3 text-xs text-zinc-600">
                <li className="flex items-start gap-2">
                  <span className="text-rose-500 font-bold">✕</span>
                  <span>Membuka 4 aplikasi sosial media satu per satu setiap hari untuk merekap angka penayangan dan followers ke spreadsheet.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-rose-500 font-bold">✕</span>
                  <span>Pesan prospek di Instagram DM dan WhatsApp terlambat dibalas berjam-jam karena admin tidak menyadari notifikasi masuk.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-rose-500 font-bold">✕</span>
                  <span>Tim pemasaran tidak tahu apakah konten video yang viral benar-benar mendatangkan pembeli di website utama.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-rose-500 font-bold">✕</span>
                  <span>Manajemen tidak memiliki data terpadu untuk mengevaluasi apakah anggaran iklan sebanding dengan closing penjualan.</span>
                </li>
              </ul>
            </div>
          </RevealOnScroll>

          {/* Kolom Sesudah */}
          <RevealOnScroll delay={200}>
            <div className="p-6 rounded-2xl bg-emerald-50/50 border border-emerald-200 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm border-b border-emerald-100 pb-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Dengan Firenalytics (Ekosistem Terintegrasi)</span>
              </div>
              <ul className="space-y-3 text-xs text-zinc-700">
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Seluruh metrik 4 saluran sosial tersinkronisasi otomatis setiap hari dengan analisis waktu unggahan emas dari AI.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Satu kotak masuk terpadu dengan SLA timer visual, memastikan setiap prospek baru langsung dihubungi dalam hitungan menit.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Pelacakan tautan bio membuktikan dengan pasti video mana yang mendatangkan klik tombol checkout di website.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Pemilik bisnis memantau performa trafik, pertumbuhan audiens, dan pipeline nilai transaksi dalam satu layar Cockpit.</span>
                </li>
              </ul>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* 6. Alur Kerja 3 Langkah Mudah */}
      <section
        id="how-it-works"
        className="scroll-mt-24 py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full border-t border-zinc-200"
      >
        <RevealOnScroll>
          <div className="text-center max-w-2xl mx-auto space-y-2 mb-12">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Implementasi Cepat
            </div>
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-zinc-900">
              Mulai dalam 3 Langkah Sederhana
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 leading-relaxed">
              Tidak membutuhkan keahlian teknis khusus. Platform Anda siap beroperasi dalam hitungan menit.
            </p>
          </div>
        </RevealOnScroll>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <RevealOnScroll delay={100}>
            <div className="p-6 rounded-2xl bg-white border border-zinc-200 shadow-xs space-y-3 hover:border-zinc-300 hover:shadow-md transition-all duration-300 h-full">
              <div className="w-8 h-8 rounded-full bg-zinc-900 text-white font-bold text-xs flex items-center justify-center">
                1
              </div>
              <h3 className="text-sm font-bold text-zinc-900">
                Daftarkan Website &amp; Brand
              </h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Buat workspace bisnis Anda, daftarkan domain website, dan dapatkan satu baris kode pelacak ringan yang siap dipasang.
              </p>
            </div>
          </RevealOnScroll>

          <RevealOnScroll delay={200}>
            <div className="p-6 rounded-2xl bg-white border border-zinc-200 shadow-xs space-y-3 hover:border-zinc-300 hover:shadow-md transition-all duration-300 h-full">
              <div className="w-8 h-8 rounded-full bg-zinc-900 text-white font-bold text-xs flex items-center justify-center">
                2
              </div>
              <h3 className="text-sm font-bold text-zinc-900">
                Hubungkan 4 Saluran Sosial Media
              </h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Otorisasi akun YouTube, TikTok, Instagram, dan Facebook Anda secara aman melalui integrasi resmi tanpa membagikan password.
              </p>
            </div>
          </RevealOnScroll>

          <RevealOnScroll delay={300}>
            <div className="p-6 rounded-2xl bg-white border border-zinc-200 shadow-xs space-y-3 hover:border-zinc-300 hover:shadow-md transition-all duration-300 h-full">
              <div className="w-8 h-8 rounded-full bg-zinc-900 text-white font-bold text-xs flex items-center justify-center">
                3
              </div>
              <h3 className="text-sm font-bold text-zinc-900">
                Kelola Analitik &amp; Closing Prospek
              </h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Buka dashboard untuk memantau trafik website, mengamati rekomendasi postingan AI, dan merespons pesan prospek hingga closing.
              </p>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* 7. Pertanyaan yang Sering Diajukan (FAQ Accordion) */}
      <section id="faq" className="scroll-mt-24 py-16 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full border-t border-zinc-200">
        <RevealOnScroll>
          <div className="text-center max-w-2xl mx-auto space-y-2 mb-10">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Transparansi &amp; Keamanan
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
              Pertanyaan yang Sering Diajukan
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 leading-relaxed">
              Semua hal yang perlu Anda ketahui mengenai keamanan data dan kemudahan integrasi Firenalytics.
            </p>
          </div>
        </RevealOnScroll>

        <div className="space-y-3">
          {faqItems.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <RevealOnScroll key={idx} delay={idx * 50}>
                <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden transition-colors">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-4 font-semibold text-xs sm:text-sm text-zinc-900 hover:bg-zinc-50 transition-colors cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-zinc-900" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 sm:px-5 sm:pb-5 text-xs text-zinc-600 leading-relaxed border-t border-zinc-100 pt-3 animate-in fade-in duration-200">
                      {item.a}
                    </div>
                  )}
                </div>
              </RevealOnScroll>
            );
          })}
        </div>
      </section>

      {/* 8. Call To Action Banner (Anchor Konversi Akhir) */}
      <RevealOnScroll>
        <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full">
          <div className="rounded-3xl bg-zinc-900 text-white p-8 sm:p-14 text-center space-y-6 shadow-xl relative overflow-hidden">
            <div className="max-w-2xl mx-auto space-y-3">
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
                Mulai Hubungkan Trafik, Konten, dan Penjualan Bisnis Anda Hari Ini
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Bergabunglah dengan tim pemasaran dan penjualan modern yang mengelola seluruh pertumbuhan bisnis dalam satu ekosistem terpadu. Tanpa kartu kredit.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href={user ? "/dashboard" : "/register"}
                className="px-6 py-3 rounded-xl bg-white text-zinc-900 font-bold text-xs sm:text-sm hover:bg-zinc-100 transition-all cursor-pointer shadow-sm active:scale-[0.98]"
              >
                <span>{user ? "Buka Dashboard Saya" : "Daftar Akun Baru — Gratis"}</span>
              </Link>
              <a
                href="#how-it-works"
                onClick={(e) => handleSmoothScroll(e, "how-it-works")}
                className="px-5 py-3 rounded-xl bg-zinc-800 text-zinc-200 font-semibold text-xs sm:text-sm hover:bg-zinc-700 transition-all border border-zinc-700 cursor-pointer active:scale-[0.98]"
              >
                <span>Lihat Alur Kerja</span>
              </a>
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* 9. Minimal Clean Footer */}
      <footer className="w-full border-t border-zinc-200 bg-white py-10 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
            <div className="flex items-center space-x-2.5">
              <span className="p-1 rounded-md bg-zinc-900 text-white">
                <Zap className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-zinc-900 tracking-tight">
                Firenalytics
              </span>
              <span className="text-zinc-400">&bull;</span>
              <span>Platform Analitik Terpadu &amp; Inbound Leads CRM</span>
            </div>

            <div className="flex items-center gap-6">
              <Link href="/privacy" className="hover:text-zinc-900 transition-colors">
                Kebijakan Privasi
              </Link>
              <Link href="/terms" className="hover:text-zinc-900 transition-colors">
                Syarat &amp; Ketentuan
              </Link>
              <Link href="/login" className="hover:text-zinc-900 transition-colors">
                Masuk
              </Link>
            </div>
          </div>

          <div className="text-[11px] text-zinc-400 text-center sm:text-left border-t border-zinc-100 pt-4">
            &copy; {new Date().getFullYear()} Firenalytics. Hak Cipta Dilindungi Undang-Undang.
          </div>
        </div>
      </footer>
    </div>
  );
}
