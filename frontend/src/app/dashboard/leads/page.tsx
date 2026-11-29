"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useAdaptiveSync } from "@/hooks/useAdaptiveSync";
import { useAuth } from "@/context/AuthContext";
import {
  MessageSquare,
  RefreshCw,
  Search,
  Filter,
  Plus,
  Download,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Sparkles,
  UserCheck,
  Flame,
  X,
  Phone,
  Mail,
  Share2,
  Trash2,
  Layers,
  ArrowUpDown,
  Check,
  Send,
  HelpCircle,
  LayoutGrid,
  List,
  Calendar,
  DollarSign,
  Globe,
  ArrowRight,
  FileText,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Tag,
  GripVertical,
  User,
  ArrowUpRight,
  ArrowDownLeft,
  Copy,
  Smartphone,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { useProject } from "@/context/ProjectContext";

// Helper format angka rupiah dengan pemisah ribuan
const formatRupiahDisplay = (val: string | number | undefined) => {
  if (val === undefined || val === null || val === "") return "";
  const clean = String(val).replace(/\D/g, "");
  if (!clean) return "";
  return new Intl.NumberFormat("id-ID").format(Number(clean));
};

const parseRupiahRaw = (val: string) => {
  return val.replace(/\D/g, "");
};

const QUICK_NOTE_CHIPS = [
  "Telepon Tidak Diangkat",
  "Minta Proposal via WA",
  "Janji Telepon Ulang",
  "Tertarik Paket Promo",
  "Harga Belum Cocok",
  "Menunggu Keputusan Direksi",
];

const QUICK_REPLY_TEMPLATES = [
  {
    label: "👋 Salam Pembuka",
    text: "Halo Kak, terima kasih telah menghubungi kami. Ada yang bisa kami bantu seputar layanan FireUp?",
  },
  {
    label: "📅 Jadwal Diskusi",
    text: "Boleh kami tahu jadwal luang Kakak untuk diskusi singkat via call/Zoom?",
  },
  {
    label: "💼 Kirim Portofolio",
    text: "Berikut ringkasan profil layanan dan portofolio kami: fireup.id/portfolio",
  },
  {
    label: "💬 Lanjut WhatsApp",
    text: "Halo Kak, agar koordinasi lebih mudah dan responsif, bolehkah kami lanjutkan obrolan via WhatsApp?",
  },
];

const PRESET_LOST_REASONS = [
  "Harga Belum Cocok / Budget Kurang",
  "Memilih Kompetitor Lain",
  "Ghosting / Tidak Ada Respon",
  "Fitur / Spesifikasi Belum Sesuai",
  "Hanya Riset / Belum Butuh Sekarang",
  "Spam / Penawaran Iklan Luar",
  "Kontak / Nomor Tidak Valid",
];

const HOT_LEAD_KEYWORDS = [
  "harga",
  "biaya",
  "paket",
  "promo",
  "diskon",
  "pricelist",
  "price list",
  "katalog",
  "pesan",
  "order",
  "beli",
  "transfer",
  "rekening",
  "bayar",
  "langganan",
  "proposal",
  "quotation",
  "demo",
  "meeting",
  "konsultasi",
  "bisa kirim",
  "ongkir",
];

type LeadPlatform = "whatsapp" | "instagram" | "facebook" | "tiktok" | "gmail" | "website";
type LeadStatus =
  | "NEW"
  | "CONTACTED"
  | "QUALIFIED"
  | "NEGOTIATION"
  | "CONVERTED"
  | "LOST"
  | "SPAM";

export interface LeadNote {
  id: string;
  author: string;
  text: string;
  type?: "note" | "reply" | "chat";
  direction?: "inbound" | "outbound";
  channel?: string;
  apiSent?: boolean;
  createdAt: string;
}

interface InboundLead {
  id: string;
  projectId: string;
  userId: string;
  connectionId: string | null;
  recipientHandle?: string | null;
  recipientLabel?: string | null;
  platform: LeadPlatform;
  externalSenderId: string;
  senderName: string | null;
  senderHandle: string | null;
  lastMessage: string | null;
  threadId: string | null;
  status: LeadStatus;
  dealValue?: number;
  nextFollowUpAt?: string | null;
  notes?: string | null;
  sourceAttribution: string | null;
  unread: boolean;
  lastMessageDirection?: 'inbound' | 'outbound' | null;
  metadata?: any;
  firstContactAt: string;
  lastContactAt: string;
  createdAt: string;
}

// Menentukan apakah pesan terakhir adalah outbound oleh tim (untuk cuplikan kartu/tabel)
function isLatestMessageOutbound(lead: InboundLead | null | undefined): boolean {
  if (!lead) return false;
  if (!lead.lastMessage) {
    return lead.lastMessageDirection === 'outbound';
  }
  const msg = lead.lastMessage.toLowerCase();
  const hasOutboundPhrase = (
    msg.includes('dari tim gflowps') ||
    msg.includes('kenalin aku dari tim') ||
    msg.includes('kenalin kami dari tim') ||
    msg.includes('tim fireup') ||
    msg.includes('di tunggu kabar baik') ||
    msg.includes('ditunggu kabar baik') ||
    msg.includes('ada yang bisa di bantu') ||
    msg.includes('ada yang bisa dibantu') ||
    msg.includes('terima kasih telah menghubungi') ||
    msg.includes('halo kak, terima kasih') ||
    msg.includes('hallo kak, terima kasih') ||
    msg.includes('siap kak') ||
    msg.includes('baik kak') ||
    msg.includes('okei kak') ||
    msg.includes('oke kak')
  );
  if (hasOutboundPhrase) return true;
  if (lead.lastMessageDirection === 'outbound') return true;
  if (lead.lastMessageDirection === 'inbound') return false;
  return false;
}

// Kompatibilitas mundur
function isOutboundLeadMessage(lead: InboundLead | null | undefined): boolean {
  return isLatestMessageOutbound(lead);
}

// Menentukan apakah percakapan saat ini hanya memiliki pesan outbound dari tim admin
function isTeamInitiatedOutreach(lead: InboundLead | null | undefined): boolean {
  if (!lead) return false;
  // Jika tersimpan pesan awal customer atau catatan inbound yang valid, ini adalah inbound lead
  if (lead.metadata?.initialInquiry) return false;
  if (lead.notes) {
    try {
      const parsed = JSON.parse(lead.notes);
      if (
        Array.isArray(parsed) &&
        parsed.some(
          (n: any) =>
            (n.direction === 'inbound' || n.type === 'chat') &&
            !isLatestMessageOutbound({
              ...lead,
              lastMessage: n.text,
              lastMessageDirection: undefined,
            })
        )
      ) {
        return false;
      }
    } catch {}
  }
  // Jika arah pesan terakhir adalah outbound atau terdeteksi pola balasan/outreach admin,
  // dan belum ada pesan inbound customer yang tersimpan
  if (lead.lastMessageDirection === 'outbound' || isLatestMessageOutbound(lead)) {
    return true;
  }
  if (lead.metadata?.direction === 'outbound' || lead.sourceAttribution === 'outreach') {
    return true;
  }
  return false;
}

// Mendapatkan pesan awal prospek secara permanen (immutable context)
function getCustomerInquiry(lead: InboundLead | null | undefined): {
  text: string;
  senderName: string;
  senderHandle: string | null;
  time: string;
  isOutreach: boolean;
} {
  if (!lead) {
    return {
      text: "",
      senderName: "",
      senderHandle: null,
      time: "",
      isOutreach: false,
    };
  }

  const senderDisplay =
    lead.senderName && lead.senderName !== "Prospek Tanpa Nama"
      ? lead.senderName
      : lead.senderHandle || lead.externalSenderId || "Calon Pelanggan";

  // 1. Initial inquiry dari metadata (preservasi abadi)
  if (lead.metadata?.initialInquiry) {
    return {
      text: lead.metadata.initialInquiry,
      senderName: senderDisplay,
      senderHandle: lead.senderHandle || null,
      time: lead.firstContactAt || lead.createdAt,
      isOutreach: false,
    };
  }

  // 2. Preservasi inbound dalam notes
  if (lead.notes) {
    try {
      const parsed = JSON.parse(lead.notes);
      if (Array.isArray(parsed)) {
        const inboundEntry = parsed.find(
          (n: any) => n.direction === "inbound" || n.type === "chat"
        );
        if (inboundEntry && inboundEntry.text) {
          return {
            text: inboundEntry.text,
            senderName: inboundEntry.author || senderDisplay,
            senderHandle: lead.senderHandle || null,
            time: inboundEntry.createdAt || lead.firstContactAt,
            isOutreach: false,
          };
        }
      }
    } catch {}
  }

  // 3. Cek apakah outbound message (dikirim oleh tim admin)
  const isOutreach = isTeamInitiatedOutreach(lead);

  return {
    text: lead.lastMessage || "",
    senderName: isOutreach ? "Tim Anda (Akun Bisnis)" : senderDisplay,
    senderHandle: isOutreach ? null : (lead.senderHandle || null),
    time: lead.lastContactAt || lead.firstContactAt || lead.createdAt,
    isOutreach,
  };
}

// Mendapatkan seluruh riwayat balasan tim dari notes (kronologis)
function getLeadReplies(lead: InboundLead | null | undefined): LeadNote[] {
  if (!lead) return [];
  let replies: LeadNote[] = [];
  if (lead.notes) {
    try {
      const parsed = JSON.parse(lead.notes);
      if (Array.isArray(parsed)) {
        replies = parsed.filter(
          (n: any) => n.type === "reply" || n.direction === "outbound"
        );
      }
    } catch {}
  }

  // Jika ada pesan awal customer (inbound) dan pesan terakhir adalah outbound oleh tim,
  // namun belum tercatat di notes, sintesiskan pesan outbound tersebut ke riwayat respon tim
  const hasInboundInquiry = Boolean(
    lead.metadata?.initialInquiry ||
    (lead.notes && (() => {
      try {
        const p = JSON.parse(lead.notes);
        return Array.isArray(p) && p.some((n: any) => n.direction === 'inbound' || n.type === 'chat');
      } catch { return false; }
    })())
  );

  if (hasInboundInquiry && isLatestMessageOutbound(lead) && lead.lastMessage && replies.length === 0) {
    replies = [
      {
        id: `reply_last_${lead.id}`,
        author: "Tim Anda",
        type: "reply",
        direction: "outbound",
        channel: lead.platform,
        text: lead.lastMessage,
        createdAt: lead.lastContactAt || lead.createdAt,
      },
    ];
  }

  return replies;
}

// Mengecek apakah terdapat pertanyaan/inquiry dari customer yang tercatat di database
function hasCustomerInquirySaved(lead: InboundLead | null | undefined): boolean {
  if (!lead) return false;
  if (lead.metadata?.initialInquiry) return true;
  if (lead.notes) {
    try {
      const parsed = JSON.parse(lead.notes);
      if (
        Array.isArray(parsed) &&
        parsed.some(
          (n: any) =>
            (n.direction === 'inbound' || n.type === 'chat') &&
            !isLatestMessageOutbound({
              ...lead,
              lastMessage: n.text,
              lastMessageDirection: undefined,
            })
        )
      ) {
        return true;
      }
    } catch {}
  }
  // Jika pesan terakhir bukan teks pesan admin
  if (lead.lastMessage && !isLatestMessageOutbound(lead)) {
    return true;
  }
  return false;
}

// Mendapatkan seluruh alur percakapan (Thread History) secara runtut kronologis
function getConversationThread(lead: InboundLead | null | undefined): LeadNote[] {
  if (!lead) return [];
  let notes: LeadNote[] = [];
  if (lead.notes) {
    try {
      const parsed = JSON.parse(lead.notes);
      if (Array.isArray(parsed)) {
        notes = parsed.filter(
          (n: any) =>
            n.type === "chat" ||
            n.type === "reply" ||
            n.direction === "inbound" ||
            n.direction === "outbound",
        );
      }
    } catch {}
  }

  // Jika notes kosong tapi terdapat initialInquiry atau lastMessage
  if (notes.length === 0) {
    if (lead.metadata?.initialInquiry) {
      notes.push({
        id: `inquiry_${lead.id}`,
        author: lead.senderHandle || lead.senderName || "Prospek",
        type: "chat",
        direction: "inbound",
        text: lead.metadata.initialInquiry,
        createdAt: lead.firstContactAt || lead.createdAt,
      });
    }

    if (lead.lastMessage) {
      const isOut = isLatestMessageOutbound(lead);
      if (
        lead.metadata?.initialInquiry &&
        lead.metadata.initialInquiry !== lead.lastMessage &&
        isOut
      ) {
        notes.push({
          id: `last_${lead.id}`,
          author: "Tim Anda",
          type: "reply",
          direction: "outbound",
          text: lead.lastMessage,
          createdAt: lead.lastContactAt || lead.createdAt,
        });
      } else if (!lead.metadata?.initialInquiry) {
        notes.push({
          id: `single_${lead.id}`,
          author: isOut
            ? "Tim Anda"
            : lead.senderHandle || lead.senderName || "Prospek",
          type: isOut ? "reply" : "chat",
          direction: isOut ? "outbound" : "inbound",
          text: lead.lastMessage,
          createdAt: isOut
            ? lead.lastContactAt || lead.createdAt
            : lead.firstContactAt || lead.createdAt,
        });
      }
    }
  }

  // Urutkan kronologis dari pesan terlama ke terbaru
  return notes.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

interface LeadStats {
  totalLeads: number;
  unfilteredTotalLeads?: number;
  newToday: number;
  followUpDueToday?: number;
  totalRevenue?: number;
  qualifiedRate: string;
  byPlatform: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface ConnectedAccountItem {
  id: string;
  platform: string;
  accountHandle?: string | null;
  accountLabel?: string | null;
  status: string;
  leadCount?: number;
}

const KANBAN_STAGES: { status: LeadStatus; label: string; desc: string }[] = [
  { status: "NEW", label: "Baru", desc: "Pesan masuk belum direspons" },
  {
    status: "CONTACTED",
    label: "Dihubungi",
    desc: "Sudah dihubungi / chat aktif",
  },
  {
    status: "QUALIFIED",
    label: "Kualifikasi",
    desc: "Minat tinggi & sesuai target",
  },
  { status: "NEGOTIATION", label: "Negosiasi", desc: "Tahap penawaran harga" },
  { status: "CONVERTED", label: "Deal / Won", desc: "Closing berhasil" },
  { status: "LOST", label: "Lost / Batal", desc: "Tidak berminat / batal" },
];

function parseUtcDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  if (!s) return null;
  const normalized = s.includes("T")
    ? s.endsWith("Z") || s.includes("+") || (s.includes("-") && s.length > 19)
      ? s
      : `${s}Z`
    : `${s.replace(" ", "T")}Z`;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

function formatLocalDateTime(dateStr: string | null | undefined): string {
  const d = parseUtcDate(dateStr);
  return d
    ? d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) +
        " WIB"
    : "-";
}

function formatTimeOnly(dateStr: string | null | undefined): string {
  const d = parseUtcDate(dateStr);
  return d
    ? d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) +
        " WIB"
    : "";
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const clean = name.replace("@", "").trim();
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || "?";
}

function getAvatarColor(str: string): string {
  const colors = [
    "bg-blue-100 text-blue-700 border-blue-200",
    "bg-purple-100 text-purple-700 border-purple-200",
    "bg-amber-100 text-amber-700 border-amber-200",
    "bg-emerald-100 text-emerald-700 border-emerald-200",
    "bg-pink-100 text-pink-700 border-pink-200",
    "bg-indigo-100 text-indigo-700 border-indigo-200",
    "bg-teal-100 text-teal-700 border-teal-200",
    "bg-orange-100 text-orange-700 border-orange-200",
  ];
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

function formatRelativeTime(dateStr: string | null | undefined): string {
  const d = parseUtcDate(dateStr);
  if (!d) return "-";
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  if (diffMs < 0) return "Baru saja";
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffMs / (60 * 1000));
  const diffHours = Math.floor(diffMs / (60 * 60 * 1000));
  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));

  if (diffSecs < 45) return "Baru saja";
  if (diffMins < 60) return `${diffMins}m lalu`;
  if (diffHours < 24) return `${diffHours} jam lalu`;
  if (diffDays === 1) return "Kemarin";
  if (diffDays < 7) return `${diffDays} hari lalu`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} mgg lalu`;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

function isLeadInPeriod(
  dateStr: string | null | undefined,
  period: string,
  customStart?: string,
  customEnd?: string
): boolean {
  if (!period || period === "all") return true;
  if (!dateStr) return false;
  const target = new Date(dateStr).getTime();
  if (isNaN(target)) return true;
  const now = new Date();

  if (period === "24h") {
    return target >= now.getTime() - 24 * 60 * 60 * 1000;
  }
  if (period === "7d") {
    return target >= now.getTime() - 7 * 24 * 60 * 60 * 1000;
  }
  if (period === "30d") {
    return target >= now.getTime() - 30 * 24 * 60 * 60 * 1000;
  }
  if (period === "this_month") {
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).getTime();
    return target >= startOfMonth;
  }
  if (period === "last_month") {
    const startOfLastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).getTime();
    const endOfLastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999)).getTime();
    return target >= startOfLastMonth && target <= endOfLastMonth;
  }
  if (period === "custom") {
    const start = customStart ? new Date(`${customStart}T00:00:00Z`).getTime() : 0;
    const end = customEnd ? new Date(`${customEnd}T23:59:59Z`).getTime() : Infinity;
    return target >= start && target <= end;
  }
  return true;
}

function getNoteCount(notesJson: string | null | undefined): number {
  if (!notesJson) return 0;
  try {
    const parsed = JSON.parse(notesJson);
    if (Array.isArray(parsed)) return parsed.length;
    return 1;
  } catch {
    return notesJson.trim() ? 1 : 0;
  }
}

// Speed-to-Lead SLA Calculator for uncontacted leads
function getLeadSlaMeta(lead: InboundLead) {
  if (lead.status !== "NEW" || isOutboundLeadMessage(lead)) {
    return null;
  }
  const start = parseUtcDate(lead.firstContactAt || lead.createdAt);
  if (!start) return null;

  const now = new Date();
  const diffMinutes = Math.max(0, Math.floor((now.getTime() - start.getTime()) / (60 * 1000)));

  if (diffMinutes < 15) {
    return {
      level: "fresh",
      label: "< 15m Baru",
      fullText: "Respon Segar (<15m)",
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 font-medium",
      dotClass: "bg-emerald-500",
      isCritical: false,
    };
  } else if (diffMinutes < 60) {
    return {
      level: "pending",
      label: `${diffMinutes}m lalu`,
      fullText: `Menunggu Respon (${diffMinutes}m)`,
      badgeClass: "bg-amber-50 text-amber-700 border-amber-200 font-medium",
      dotClass: "bg-amber-500",
      isCritical: false,
    };
  } else {
    const hours = Math.floor(diffMinutes / 60);
    const timeDisplay = hours < 24 ? `${hours}j lalu` : `${Math.floor(hours / 24)}h lalu`;
    return {
      level: "critical",
      label: `> 1 jam (${timeDisplay})`,
      fullText: `SLA Kritis (>1 jam - ${timeDisplay})`,
      badgeClass: "bg-rose-50 text-rose-700 border-rose-200 font-semibold",
      dotClass: "bg-rose-500",
      isCritical: true,
    };
  }
}

function isHotLead(lead: InboundLead): boolean {
  if (Number(lead.dealValue) > 0) return true;

  const textToScan = [
    lead.lastMessage || "",
    lead.notes || "",
    lead.metadata?.initialInquiry || "",
  ].join(" ").toLowerCase();

  return HOT_LEAD_KEYWORDS.some((kw) => textToScan.includes(kw));
}

function getPlatformMeta(platform: string) {
  switch (platform.toLowerCase()) {
    case "whatsapp":
      return {
        name: "WhatsApp",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotColor: "bg-emerald-500",
        textColor: "text-emerald-600",
        icon: (
          <svg className="w-4 h-4 fill-[#25D366]" viewBox="0 0 24 24">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
          </svg>
        ),
      };
    case "instagram":
      return {
        name: "Instagram DM",
        badgeClass: "bg-pink-50 text-pink-700 border-pink-200",
        dotColor: "bg-pink-500",
        textColor: "text-pink-600",
        icon: (
          <svg className="w-4 h-4 fill-[#E1306C]" viewBox="0 0 24 24">
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
          </svg>
        ),
      };
    case "facebook":
      return {
        name: "Messenger",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
        dotColor: "bg-[#1877F2]",
        textColor: "text-[#1877F2]",
        icon: (
          <svg className="w-4 h-4 fill-[#1877F2]" viewBox="0 0 24 24">
            <path d="M12 2C6.477 2 2 6.145 2 11.258c0 2.91 1.455 5.512 3.736 7.18V22l3.435-1.884c.899.25 1.854.384 2.829.384 5.523 0 10-4.145 10-9.258C22 6.145 17.523 2 12 2zm1.066 12.434l-2.716-2.898-5.3 2.898 5.83-6.19 2.784 2.898 5.232-2.898-5.83 6.19z" />
          </svg>
        ),
      };
    case "tiktok":
      return {
        name: "TikTok",
        badgeClass: "bg-zinc-900 text-white border-zinc-800",
        dotColor: "bg-cyan-400",
        textColor: "text-zinc-900",
        icon: (
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
            <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.04-.1z" />
          </svg>
        ),
      };
    case "gmail":
      return {
        name: "Gmail",
        badgeClass: "bg-red-50 text-red-700 border-red-200",
        dotColor: "bg-red-500",
        textColor: "text-red-600",
        icon: (
          <svg className="w-4 h-4 fill-[#EA4335]" viewBox="0 0 24 24">
            <path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.272H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L12 9.49l8.073-5.997c1.618-1.214 3.927-.059 3.927 1.964z" />
          </svg>
        ),
      };
    case "website":
      return {
        name: "Formulir Web",
        badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
        dotColor: "bg-indigo-500",
        textColor: "text-indigo-600",
        icon: <Globe className="w-4 h-4 text-indigo-600" />,
      };
    default:
      return {
        name: platform,
        badgeClass: "bg-zinc-100 text-zinc-700 border-zinc-200",
        dotColor: "bg-zinc-400",
        textColor: "text-zinc-600",
        icon: <MessageSquare className="w-4 h-4 text-zinc-500" />,
      };
  }
}

function getStatusMeta(status: LeadStatus) {
  switch (status) {
    case "NEW":
      return {
        label: "Baru",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
        dotClass: "bg-blue-500",
        accentBorder: "border-t-blue-500",
        pillClass: "bg-blue-100 text-blue-800",
        dropZoneClass:
          "border-2 border-dashed border-blue-400 bg-blue-50/30 ring-2 ring-blue-300/30 ring-inset",
      };
    case "CONTACTED":
      return {
        label: "Dihubungi",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
        dotClass: "bg-amber-500",
        accentBorder: "border-t-amber-500",
        pillClass: "bg-amber-100 text-amber-800",
        dropZoneClass:
          "border-2 border-dashed border-amber-400 bg-amber-50/30 ring-2 ring-amber-300/30 ring-inset",
      };
    case "QUALIFIED":
      return {
        label: "Kualifikasi",
        badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
        dotClass: "bg-purple-500",
        accentBorder: "border-t-purple-500",
        pillClass: "bg-purple-100 text-purple-800",
        dropZoneClass:
          "border-2 border-dashed border-purple-400 bg-purple-50/30 ring-2 ring-purple-300/30 ring-inset",
      };
    case "NEGOTIATION":
      return {
        label: "Negosiasi",
        badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
        dotClass: "bg-orange-500",
        accentBorder: "border-t-orange-500",
        pillClass: "bg-orange-100 text-orange-800",
        dropZoneClass:
          "border-2 border-dashed border-orange-400 bg-orange-50/30 ring-2 ring-orange-300/30 ring-inset",
      };
    case "CONVERTED":
      return {
        label: "Deal / Won",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotClass: "bg-emerald-500",
        accentBorder: "border-t-emerald-500",
        pillClass: "bg-emerald-100 text-emerald-800",
        dropZoneClass:
          "border-2 border-dashed border-emerald-400 bg-emerald-50/30 ring-2 ring-emerald-300/30 ring-inset",
      };
    case "LOST":
      return {
        label: "Lost / Batal",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
        dotClass: "bg-rose-500",
        accentBorder: "border-t-rose-500",
        pillClass: "bg-rose-100 text-rose-800",
        dropZoneClass:
          "border-2 border-dashed border-rose-400 bg-rose-50/30 ring-2 ring-rose-300/30 ring-inset",
      };
    case "SPAM":
      return {
        label: "Spam",
        badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-300",
        dotClass: "bg-zinc-400",
        accentBorder: "border-t-zinc-400",
        pillClass: "bg-zinc-200 text-zinc-700",
        dropZoneClass:
          "border-2 border-dashed border-zinc-400 bg-zinc-100/40 ring-2 ring-zinc-300/30 ring-inset",
      };
    default:
      return {
        label: status,
        badgeClass: "bg-zinc-100 text-zinc-700 border-zinc-200",
        dotClass: "bg-zinc-400",
        accentBorder: "border-t-zinc-400",
        pillClass: "bg-zinc-200 text-zinc-700",
        dropZoneClass:
          "border-2 border-dashed border-zinc-400 bg-zinc-100/40 ring-2 ring-zinc-300/30 ring-inset",
      };
  }
}

function getChatLink(lead: InboundLead): string {
  switch (lead.platform) {
    case "whatsapp": {
      const cleanDigits = lead.externalSenderId.replace(/[^0-9]/g, "");
      const waPhone = cleanDigits.startsWith("0") ? "62" + cleanDigits.slice(1) : cleanDigits;
      const greeting = `Halo Kak ${lead.senderName || ""}, terima kasih telah menghubungi kami. Terkait inquiry Anda "${(lead.lastMessage || "").slice(0, 45)}...", ada yang bisa kami bantu?`;
      return `https://wa.me/${waPhone}?text=${encodeURIComponent(greeting.trim())}`;
    }
    case "instagram": {
      const cleanHandle = (lead.senderHandle || "").replace(/^@/, "").trim();
      if (cleanHandle) {
        return `https://ig.me/m/${encodeURIComponent(cleanHandle)}`;
      }
      if (lead.threadId) {
        const cleanThreadId = lead.threadId.replace(/^t_/, "").trim();
        if (cleanThreadId) {
          return `https://www.instagram.com/direct/t/${cleanThreadId}/`;
        }
      }
      const cleanExternalId = (lead.externalSenderId || "")
        .replace(/^@/, "")
        .trim();
      if (cleanExternalId && !/^\d+$/.test(cleanExternalId)) {
        return `https://ig.me/m/${encodeURIComponent(cleanExternalId)}`;
      }
      return "https://www.instagram.com/direct/inbox/";
    }
    case "facebook": {
      return `https://m.me/${lead.externalSenderId}`;
    }
    case "tiktok": {
      const cleanPhone = (lead.senderHandle || lead.externalSenderId || "").replace(/[^0-9]/g, "");
      if (cleanPhone.length >= 9) {
        const waPhone = cleanPhone.startsWith("0") ? "62" + cleanPhone.slice(1) : cleanPhone;
        const greeting = `Halo Kak ${lead.senderName || ""}, terima kasih telah menghubungi kami via TikTok. Terkait inquiry Anda "${(lead.lastMessage || "").slice(0, 45)}...", ada yang bisa kami bantu?`;
        return `https://wa.me/${waPhone}?text=${encodeURIComponent(greeting.trim())}`;
      }
      const cleanHandle = (lead.senderHandle || lead.externalSenderId || "").replace(/^@/, "").trim();
      if (cleanHandle && !/^\d+$/.test(cleanHandle)) {
        return `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}`;
      }
      return "https://www.tiktok.com/messages?lang=id";
    }
    case "gmail": {
      const email = lead.senderHandle || lead.externalSenderId;
      const subject = encodeURIComponent(
        `Tindak Lanjut Firenalytics - Halo ${lead.senderName || ""}`,
      );
      return `mailto:${email}?subject=${subject}`;
    }
    case "website": {
      if (lead.senderHandle && lead.senderHandle.includes("@")) {
        return `mailto:${lead.senderHandle}`;
      }
      const cleanPhone = (lead.senderHandle || lead.externalSenderId).replace(
        /[^0-9]/g,
        "",
      );
      if (cleanPhone.length >= 8) {
        return `https://wa.me/${cleanPhone}`;
      }
      return "#";
    }
    default:
      return "#";
  }
}

function getProfileLink(lead: InboundLead): string | null {
  switch (lead.platform) {
    case "instagram": {
      const handle = (lead.senderHandle || lead.externalSenderId || "")
        .replace(/^@/, "")
        .trim();
      if (handle && !/^\d+$/.test(handle)) {
        return `https://instagram.com/${encodeURIComponent(handle)}`;
      }
      return null;
    }
    case "facebook": {
      const id = (lead.externalSenderId || "").trim();
      if (id) {
        return `https://facebook.com/${id}`;
      }
      return null;
    }
    case "tiktok": {
      const handle = (lead.senderHandle || lead.externalSenderId || "")
        .replace(/^@/, "")
        .trim();
      if (handle && !/^\d+$/.test(handle)) {
        return `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
      }
      return null;
    }
    case "website": {
      if (lead.senderHandle && lead.senderHandle.includes("@")) {
        return `mailto:${lead.senderHandle}`;
      }
      return null;
    }
    default:
      return null;
  }
}

// -------------------------------------------------------------
// Component: Reusable Table Pagination Bar (Top & Bottom Sandwich)
// -------------------------------------------------------------
function LeadTablePaginationBar({
  position,
  totalItems,
  startIndex,
  endIndex,
  limit,
  setLimit,
  currentPage,
  setCurrentPage,
  totalPages,
  onNavigateTop,
}: {
  position: "top" | "bottom";
  totalItems: number;
  startIndex: number;
  endIndex: number;
  limit: number;
  setLimit: (val: number) => void;
  currentPage: number;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  totalPages: number;
  onNavigateTop?: () => void;
}) {
  return (
    <div
      className={`${
        position === "top"
          ? "border-b border-zinc-200/90 bg-zinc-50/40"
          : "border-t border-zinc-200 bg-white"
      } px-4 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs`}
    >
      {/* Kiri: Ringkasan Data */}
      <div className="text-zinc-500 font-medium text-center sm:text-left">
        Menampilkan{" "}
        <span className="font-semibold text-zinc-900">
          {totalItems === 0 ? 0 : startIndex + 1}
        </span>{" "}
        -{" "}
        <span className="font-semibold text-zinc-900">{endIndex}</span> dari{" "}
        <span className="font-semibold text-zinc-900">{totalItems}</span> prospek
      </div>

      {/* Kanan: Pilihan Baris per Halaman + Navigasi Halaman */}
      <div className="flex items-center gap-3 sm:gap-4 flex-wrap justify-center">
        {/* Selector Limit per Page */}
        <div className="flex items-center gap-2">
          <span className="text-zinc-500 text-[11px] whitespace-nowrap">
            Baris per halaman:
          </span>
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setCurrentPage(1);
              if (position === "bottom") {
                onNavigateTop?.();
              }
            }}
            className="text-xs font-semibold px-2 py-1 rounded-md border border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 focus:outline-none focus:ring-1 focus:ring-zinc-900 cursor-pointer shadow-2xs transition-colors"
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>

        <div className="h-4 w-px bg-zinc-200 hidden sm:block" />

        {/* Navigasi Prev / Page Indicator / Next */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setCurrentPage((p) => Math.max(1, p - 1));
              if (position === "bottom") {
                onNavigateTop?.();
              }
            }}
            disabled={currentPage <= 1}
            className="px-2.5 py-1 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium flex items-center gap-1 shadow-2xs cursor-pointer"
            title="Halaman Sebelumnya"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sebelumnya</span>
          </button>

          <div className="px-2.5 py-1 text-xs font-semibold text-zinc-700 bg-zinc-100 rounded-md border border-zinc-200/80">
            Hal {currentPage} dari {totalPages}
          </div>

          <button
            type="button"
            onClick={() => {
              setCurrentPage((p) => Math.min(totalPages, p + 1));
              if (position === "bottom") {
                onNavigateTop?.();
              }
            }}
            disabled={currentPage >= totalPages}
            className="px-2.5 py-1 rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium flex items-center gap-1 shadow-2xs cursor-pointer"
            title="Halaman Berikutnya"
          >
            <span className="hidden sm:inline">Berikutnya</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LeadsPage() {
  const { currentProject } = useProject();

  const tableContainerRef = useRef<HTMLDivElement>(null);
  const tableScrollContainerRef = useRef<HTMLDivElement>(null);

  const scrollToTableTop = () => {
    if (tableContainerRef.current) {
      const yOffset = -85; // 64px header + 21px buffer
      const y = tableContainerRef.current.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  };

  const [leads, setLeads] = useState<InboundLead[]>([]);
  const [stats, setStats] = useState<LeadStats>({
    totalLeads: 0,
    newToday: 0,
    followUpDueToday: 0,
    totalRevenue: 0,
    qualifiedRate: "0.0%",
    byPlatform: {},
    byStatus: {},
  });
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<string>("all");
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>("all");
  const [connections, setConnections] = useState<ConnectedAccountItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedLead, setSelectedLead] = useState<InboundLead | null>(null);

  // Filter Rentang Waktu (Multi-Period Filter)
  const [periodFilter, setPeriodFilter] = useState<string>("all");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");
  const lastSyncTimeRef = useRef<number>(0);

  const { user } = useAuth();

  // View Switcher (Kanban vs Table, default mengikuti preferensi akun user)
  const [viewMode, setViewMode] = useState<"kanban" | "table">(() =>
    user?.preferences?.defaultLeadsView === "table" ? "table" : "kanban"
  );
  const [filterDueToday, setFilterDueToday] = useState(false);

  // Table Pagination State (Paginasi Data Mode Tabel)
  const [tablePage, setTablePage] = useState(1);
  const [tableLimit, setTableLimit] = useState(10);

  // Bulk Multi-Select State (Pilar D)
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  // Filter Cepat SLA Kritis (> 1 Jam Belum Dihubungi)
  const [filterSlaCritical, setFilterSlaCritical] = useState(false);

  // Filter Cockpit Cepat dari Kartu KPI Atas
  const [filterNewToday, setFilterNewToday] = useState(false);
  const [filterQualifiedOnly, setFilterQualifiedOnly] = useState(false);

  // Lost Reason Modal State
  const [pendingLostLead, setPendingLostLead] = useState<InboundLead | null>(null);
  const [selectedLostReason, setSelectedLostReason] = useState<string>(PRESET_LOST_REASONS[0]);
  const [customLostReason, setCustomLostReason] = useState<string>("");
  const [isSubmittingLost, setIsSubmittingLost] = useState<boolean>(false);

  // Debounce search input untuk sinkronisasi data latar belakang tanpa memblokir UI
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Kanban Drag and Drop Pipeline State
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<LeadStatus | null>(null);

  // CRM Detail Modal State (Notes & Deal Value & Follow-Up)
  const [editDealValue, setEditDealValue] = useState<string>("");
  const [editFollowUpDate, setEditFollowUpDate] = useState<string>("");
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [newNoteText, setNewNoteText] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);

  // In-App Omni-Channel Chat Composer State
  const [replyMessage, setReplyMessage] = useState("");
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  // Dynamic Meta 24-Hour Policy Window calculation
  const isWithin24Hours = useMemo(() => {
    if (!selectedLead) return false;
    // Meta 24-Hour policy berlaku jika ada pesan masuk dari prospek (Inbound)
    if (isTeamInitiatedOutreach(selectedLead)) return false;
    const inquiry = getCustomerInquiry(selectedLead);
    const rawTime = inquiry.time || selectedLead.firstContactAt || selectedLead.lastContactAt;
    const d = parseUtcDate(rawTime);
    if (!d) return false;
    const diffHours = (Date.now() - d.getTime()) / (1000 * 60 * 60);
    return diffHours >= 0 && diffHours <= 24;
  }, [selectedLead]);

  const selectedLeadInquiry = useMemo(
    () => getCustomerInquiry(selectedLead),
    [selectedLead],
  );
  const selectedLeadReplies = useMemo(
    () => getLeadReplies(selectedLead),
    [selectedLead],
  );
  const selectedLeadPlatMeta = useMemo(
    () => (selectedLead ? getPlatformMeta(selectedLead.platform) : null),
    [selectedLead],
  );
  const selectedLeadThread = useMemo(
    () => getConversationThread(selectedLead),
    [selectedLead],
  );
  const selectedLeadHasInquiry = useMemo(
    () => hasCustomerInquirySaved(selectedLead),
    [selectedLead],
  );

  // Modal State Tambah Lead Manual
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addPlatform, setAddPlatform] = useState<LeadPlatform>("whatsapp");
  const [addSenderName, setAddSenderName] = useState("");
  const [addSenderId, setAddSenderId] = useState("");
  const [addSenderHandle, setAddSenderHandle] = useState("");
  const [addMessage, setAddMessage] = useState("");
  const [addStatus, setAddStatus] = useState<LeadStatus>("NEW");
  const [addDealValue, setAddDealValue] = useState("");
  const [addFollowUpDate, setAddFollowUpDate] = useState("");
  const [addNotes, setAddNotes] = useState("");
  const [addAttribution, setAddAttribution] = useState("");
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Notification State
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showNotification = useCallback(
    (type: "success" | "error", message: string) => {
      setNotification({ type, message });
      setTimeout(() => setNotification(null), 4500);
    },
    [],
  );

  // Sync selected lead CRM form fields
  useEffect(() => {
    if (selectedLead) {
      setEditDealValue(
        selectedLead.dealValue ? String(selectedLead.dealValue) : "",
      );
      setEditFollowUpDate(
        selectedLead.nextFollowUpAt
          ? new Date(selectedLead.nextFollowUpAt).toISOString().slice(0, 16)
          : "",
      );
      setNewNoteText("");
      setReplyMessage("");
      setReplyFeedback(null);
    }
  }, [selectedLead?.id]);

  // Fetch Leads (dengan mode silent untuk pencarian di latar belakang)
  const fetchLeads = useCallback(
    async (isSilent = false) => {
      try {
        if (!isSilent) {
          setLoading(true);
        } else {
          setIsSearching(true);
        }

        const params = new URLSearchParams();
        if (currentProject?.id) params.set("projectId", currentProject.id);
        if (selectedPlatform && selectedPlatform !== "all")
          params.set("platform", selectedPlatform);
        if (selectedConnectionId && selectedConnectionId !== "all")
          params.set("connectionId", selectedConnectionId);
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (periodFilter && periodFilter !== "all") params.set("period", periodFilter);
        if (periodFilter === "custom") {
          if (customStartDate) params.set("startDate", customStartDate);
          if (customEndDate) params.set("endDate", customEndDate);
        }

        const res = await fetch(`/api/composio/leads?${params.toString()}`, {
          credentials: "include",
        });
        const data = await res.json().catch(() => ({}));

        if (data.success && data.data) {
          setLeads(data.data.leads || []);
          if (data.data.stats || data.data.summary) {
            setStats(data.data.stats || data.data.summary);
          }
          if (Array.isArray(data.data.connections)) {
            setConnections(data.data.connections);
          }
        }
      } catch (err: any) {
        console.error("Error fetching leads:", err);
      } finally {
        setLoading(false);
        setIsSearching(false);
      }
    },
    [
      currentProject?.id,
      selectedPlatform,
      selectedConnectionId,
      debouncedSearch,
      periodFilter,
      customStartDate,
      customEndDate,
    ],
  );

  useEffect(() => {
    // Jalankan secara silent jika data awal sudah ada agar tidak memicu layar loading berkedip
    const isSilent = leads.length > 0;
    fetchLeads(isSilent);
  }, [fetchLeads]);

  // Real-Time Adaptive Sync (0 resource overhead when idle/hidden, silent update on changes)
  useAdaptiveSync({
    projectId: currentProject?.id || null,
    enabled: !!currentProject?.id,
    onSync: () => {
      fetchLeads(true);
    },
  });

  // Sync Multi-Channel Leads via Composio
  const handleSyncLeads = async () => {
    // Cooldown Debounce 15 detik untuk mencegah spam upstream API
    const now = Date.now();
    if (now - lastSyncTimeRef.current < 15000) {
      const waitSec = Math.ceil((15000 - (now - lastSyncTimeRef.current)) / 1000);
      showNotification("error", `Harap tunggu ${waitSec} detik sebelum menyinkronkan ulang prospek.`);
      return;
    }
    lastSyncTimeRef.current = now;

    try {
      setIsSyncing(true);
      const res = await fetch("/api/composio/leads/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ projectId: currentProject?.id }),
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = {
          error:
            res.status === 504
              ? "Proses sinkronisasi pesan membutuhkan waktu lebih lama dan sedang dilanjutkan di latar belakang."
              : res.status === 502
              ? "Server backend sedang memulai ulang. Silakan coba kembali dalam beberapa saat."
              : res.status === 401
              ? "Sesi login telah kedaluwarsa. Silakan muat ulang halaman."
              : `Gagal menyinkronkan prospek (Status HTTP ${res.status}).`,
        };
      }

      if (data?.success) {
        let successMsg = data.message || "Sinkronisasi prospek multi-channel berhasil!";
        if (selectedConnectionId !== "all") {
          const activeConn = connections.find((c) => c.id === selectedConnectionId);
          const activeLabel =
            activeConn?.accountHandle ||
            activeConn?.accountLabel ||
            "akun terpilih";
          if (data.syncedCount !== undefined) {
            successMsg = `${data.syncedCount} percakapan berhasil disinkronkan ke database (Filter aktif: ${activeLabel})`;
          } else {
            successMsg += ` (Filter aktif: ${activeLabel})`;
          }
        }
        showNotification("success", successMsg);
        await fetchLeads();
      } else {
        showNotification(
          "error",
          data?.error || data?.message || "Gagal menyinkronkan leads dari platform terhubung",
        );
      }
    } catch (err: any) {
      showNotification("error", "Terjadi gangguan jaringan saat sinkronisasi");
    } finally {
      setIsSyncing(false);
    }
  };

  // Quick Status Change with Optimistic UI Update & Lost Reason Interception
  const handleStatusChange = async (
    leadId: string,
    nextStatus: LeadStatus,
    lostReason?: string,
  ) => {
    // Intersepsi: Jika status diubah ke LOST tanpa alasan, buka modal konfirmasi alasan batal
    if (nextStatus === "LOST" && !lostReason) {
      const target = leads.find((l) => l.id === leadId);
      if (target) {
        setPendingLostLead(target);
        setSelectedLostReason(PRESET_LOST_REASONS[0]);
        setCustomLostReason("");
        return;
      }
    }

    const prevLeads = [...leads];
    setLeads((prev) =>
      prev.map((lead) =>
        lead.id === leadId
          ? {
              ...lead,
              status: nextStatus,
              unread: false,
              metadata: lostReason
                ? {
                    ...lead.metadata,
                    lostReason,
                    lostAt: new Date().toISOString(),
                  }
                : lead.metadata,
            }
          : lead,
      ),
    );

    try {
      const res = await fetch(`/api/composio/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          status: nextStatus,
          unread: false,
          lostReason: lostReason || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!data.success) {
        setLeads(prevLeads);
        showNotification("error", data.error || "Gagal memperbarui status");
      } else {
        if (selectedLead?.id === leadId) {
          setSelectedLead((curr) =>
            curr
              ? {
                  ...curr,
                  status: nextStatus,
                  unread: false,
                  metadata: lostReason
                    ? {
                        ...curr.metadata,
                        lostReason,
                        lostAt: new Date().toISOString(),
                      }
                    : curr.metadata,
                }
              : null,
          );
        }
        showNotification(
          "success",
          lostReason
            ? `Prospek ditandai Batal (${lostReason})`
            : `Status diperbarui ke ${getStatusMeta(nextStatus).label}`,
        );
      }
    } catch {
      setLeads(prevLeads);
      showNotification("error", "Gagal terhubung ke server");
    } finally {
      setPendingLostLead(null);
    }
  };

  // Toggle Unread State with Native Status Synchronization feedback
  const handleToggleUnread = async (lead: InboundLead) => {
    const nextUnread = !lead.unread;
    setLeads((prev) =>
      prev.map((l) => (l.id === lead.id ? { ...l, unread: nextUnread } : l)),
    );

    try {
      await fetch(`/api/composio/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ unread: nextUnread }),
      });
      if (selectedLead?.id === lead.id) {
        setSelectedLead((curr) =>
          curr ? { ...curr, unread: nextUnread } : null,
        );
      }
      showNotification(
        "success",
        nextUnread
          ? "Pesan ditandai sebagai 'Belum Dibaca'."
          : "Pesan ditandai sebagai 'Sudah Dibaca' dan disinkronkan ke platform native.",
      );
    } catch {
      // Revert if error
      setLeads((prev) =>
        prev.map((l) => (l.id === lead.id ? { ...l, unread: lead.unread } : l)),
      );
      showNotification("error", "Gagal memperbarui status baca prospek.");
    }
  };

  // Otomasi Kontak: Buka Chat Langsung & Otomatis Pindahkan Status ke 'Dihubungi' jika masih 'NEW'
  const handleOpenChat = (lead: InboundLead) => {
    if (lead.unread) {
      handleToggleUnread(lead);
    }
    if (lead.status === "NEW") {
      handleStatusChange(lead.id, "CONTACTED");
      showNotification(
        "success",
        `Prospek ${lead.senderHandle || lead.senderName || "klien"} otomatis dipindahkan ke status 'Dihubungi'.`,
      );
    }
  };

  // Delete Lead
  const handleDeleteLead = async (leadId: string) => {
    if (!confirm("Apakah Anda yakin ingin menghapus data prospek ini?")) return;

    try {
      const res = await fetch(`/api/composio/leads/${leadId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));

      if (data.success) {
        showNotification("success", "Lead berhasil dihapus");
        setLeads((prev) => prev.filter((l) => l.id !== leadId));
        if (selectedLead?.id === leadId) setSelectedLead(null);
      } else {
        showNotification("error", data.error || "Gagal menghapus lead");
      }
    } catch {
      showNotification("error", "Gangguan saat menghubungi server");
    }
  };

  // Submit Manual Lead
  const handleCreateManualLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSenderId.trim()) {
      alert("Mohon masukkan nomor HP, username, atau email pengirim.");
      return;
    }

    let senderIdToSubmit = addSenderId.trim();
    if (addPlatform === "whatsapp") {
      const cleanDigits = senderIdToSubmit.replace(/[^0-9]/g, "");
      if (cleanDigits.startsWith("0")) {
        senderIdToSubmit = "62" + cleanDigits.slice(1);
      } else if (cleanDigits.length > 0) {
        senderIdToSubmit = cleanDigits;
      }
    } else if (addPlatform === "tiktok") {
      const cleanDigits = senderIdToSubmit.replace(/[^0-9]/g, "");
      if (cleanDigits.length >= 9 && cleanDigits.startsWith("0")) {
        senderIdToSubmit = "62" + cleanDigits.slice(1);
      }
    }

    try {
      setSubmittingAdd(true);
      const res = await fetch("/api/composio/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId: currentProject?.id || "prj_default",
          platform: addPlatform,
          externalSenderId: senderIdToSubmit,
          senderName: addSenderName.trim() || undefined,
          senderHandle: addSenderHandle.trim() || undefined,
          lastMessage: addMessage.trim() || undefined,
          status: addStatus,
          dealValue: Number(addDealValue) || 0,
          nextFollowUpAt: addFollowUpDate
            ? new Date(addFollowUpDate).toISOString()
            : undefined,
          notes: addNotes.trim() || undefined,
          sourceAttribution: addAttribution.trim() || "Manual Input",
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (data.success) {
        showNotification("success", "Prospek baru berhasil dicatat!");
        setIsAddModalOpen(false);
        // Reset form
        setAddSenderName("");
        setAddSenderId("");
        setAddSenderHandle("");
        setAddMessage("");
        setAddStatus("NEW");
        setAddDealValue("");
        setAddFollowUpDate("");
        setAddNotes("");
        setAddAttribution("");
        await fetchLeads();
      } else {
        showNotification("error", data.error || "Gagal menyimpan prospek");
      }
    } catch {
      showNotification("error", "Terjadi kesalahan sistem");
    } finally {
      setSubmittingAdd(false);
    }
  };

  // Append Internal Sales Note to Lead
  const handleAddNote = async (leadId: string) => {
    if (!newNoteText.trim()) return;
    try {
      setSubmittingNote(true);
      const res = await fetch(`/api/composio/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ appendNote: newNoteText.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        showNotification(
          "success",
          "Catatan aktivitas penjualan berhasil disimpan",
        );
        const textSaved = newNoteText.trim();
        setNewNoteText("");
        await fetchLeads();
        // Optimistic update on selectedLead
        setSelectedLead((prev) => {
          if (!prev) return null;
          let parsed: LeadNote[] = [];
          try {
            if (prev.notes) parsed = JSON.parse(prev.notes);
            if (!Array.isArray(parsed)) parsed = [];
          } catch {
            parsed = [];
          }
          parsed.unshift({
            id: `note_${Date.now()}`,
            author: "Saya",
            text: textSaved,
            createdAt: new Date().toISOString(),
          });
          return { ...prev, notes: JSON.stringify(parsed) };
        });
      } else {
        showNotification("error", data.error || "Gagal menyimpan catatan");
      }
    } catch {
      showNotification("error", "Gangguan saat menghubungi server");
    } finally {
      setSubmittingNote(false);
    }
  };

  // In-App Omni-Channel Reply Dispatcher (Direct API & Smart App Fallback)
  const handleSendReply = async (directSend: boolean) => {
    if (!selectedLead || !replyMessage.trim() || isSendingReply) return;
    const msgToSend = replyMessage.trim();
    setIsSendingReply(true);
    setReplyFeedback(null);

    // If dispatching via App (Deep Link):
    if (!directSend) {
      if (selectedLead.platform === "whatsapp") {
        const cleanDigits = selectedLead.externalSenderId.replace(/[^0-9]/g, "");
        const waPhone = cleanDigits.startsWith("0") ? "62" + cleanDigits.slice(1) : cleanDigits;
        const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(msgToSend)}`;
        window.open(waUrl, "_blank", "noopener,noreferrer");
      } else if (selectedLead.platform === "gmail") {
        const email = selectedLead.senderHandle || selectedLead.externalSenderId;
        const mailUrl = `mailto:${email}?subject=${encodeURIComponent("Tindak Lanjut Firenalytics")}&body=${encodeURIComponent(msgToSend)}`;
        window.open(mailUrl, "_blank", "noopener,noreferrer");
      } else {
        // Instagram / Facebook / Web: copy text to clipboard and open deep link
        try {
          if (typeof navigator !== "undefined" && navigator.clipboard) {
            await navigator.clipboard.writeText(msgToSend);
            setReplyFeedback({
              type: "info",
              message: "Teks balasan telah disalin ke clipboard! Mengalihkan ke obrolan...",
            });
          }
        } catch {
          // ignore clipboard errors
        }
        const appUrl = getChatLink(selectedLead);
        window.open(appUrl, "_blank", "noopener,noreferrer");
      }
    }

    try {
      const res = await fetch(`/api/composio/leads/${selectedLead.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          message: msgToSend,
          directSend: directSend,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (data.success) {
        setReplyMessage("");
        const successMsg = directSend
          ? "Balasan berhasil dikirim langsung ke customer!"
          : "Pesan terisi & riwayat outbound berhasil dicatat.";
        setReplyFeedback({ type: "success", message: successMsg });
        showNotification("success", successMsg);

        // Optimistic update of selectedLead & leads state
        let meta: any = {};
        if (data.data) {
          try {
            meta = data.data.raw_metadata
              ? JSON.parse(data.data.raw_metadata)
              : selectedLead.metadata || {};
          } catch {
            meta = selectedLead.metadata || {};
          }
        } else {
          meta = { ...(selectedLead.metadata || {}) };
          if (
            !meta.initialInquiry &&
            selectedLead.lastMessage &&
            selectedLead.lastMessageDirection !== "outbound"
          ) {
            meta.initialInquiry = selectedLead.lastMessage;
          }
        }

        let fallbackNotes = selectedLead.notes;
        if (!data.data) {
          let existingNotes: LeadNote[] = [];
          try {
            if (selectedLead.notes) existingNotes = JSON.parse(selectedLead.notes);
            if (!Array.isArray(existingNotes)) existingNotes = [];
          } catch {
            existingNotes = [];
          }

          const hasInbound = existingNotes.some((n) => n.direction === "inbound" || n.type === "chat");
          if (!hasInbound && selectedLead.lastMessage && selectedLead.lastMessageDirection !== "outbound") {
            existingNotes.push({
              id: `inbound_${selectedLead.id}`,
              author: selectedLead.senderHandle || selectedLead.senderName || "Customer",
              type: "chat",
              text: selectedLead.lastMessage,
              direction: "inbound",
              createdAt: selectedLead.firstContactAt || selectedLead.createdAt,
            });
          }

          existingNotes.unshift({
            id: `reply_${Date.now()}`,
            author: "Saya",
            type: "reply",
            text: msgToSend,
            direction: "outbound",
            channel: selectedLead.platform,
            apiSent: directSend,
            createdAt: new Date().toISOString(),
          });
          fallbackNotes = JSON.stringify(existingNotes);
        }

        const updatedLead: InboundLead = data.data
          ? {
              id: data.data.id,
              projectId: data.data.project_id || selectedLead.projectId,
              userId: data.data.user_id || selectedLead.userId,
              connectionId: data.data.connection_id,
              platform: data.data.platform,
              externalSenderId: data.data.external_sender_id,
              senderName: data.data.sender_name,
              senderHandle: data.data.sender_handle,
              lastMessage: data.data.last_message,
              threadId: data.data.thread_id,
              status: data.data.status,
              dealValue: data.data.deal_value,
              nextFollowUpAt: data.data.next_follow_up_at,
              notes: data.data.notes,
              sourceAttribution: data.data.source_attribution,
              unread: Boolean(data.data.unread),
              lastMessageDirection: data.data.last_message_direction || "outbound",
              metadata: meta,
              firstContactAt: data.data.first_contact_at,
              lastContactAt: data.data.last_contact_at,
              createdAt: data.data.created_at,
            }
          : {
              ...selectedLead,
              lastMessage: msgToSend,
              lastMessageDirection: "outbound",
              status: selectedLead.status === "NEW" ? "CONTACTED" : selectedLead.status,
              unread: false,
              notes: fallbackNotes,
              metadata: meta,
              lastContactAt: new Date().toISOString(),
            };

        setSelectedLead(updatedLead);
        setLeads((prev) =>
          prev.map((item) => (item.id === selectedLead.id ? updatedLead : item)),
        );
      } else {
        const errorMsg = data.error || "Gagal memproses balasan";
        setReplyFeedback({ type: "error", message: errorMsg });
        showNotification("error", errorMsg);
      }
    } catch (err: any) {
      const errorMsg = err.message || "Terjadi kesalahan jaringan";
      setReplyFeedback({ type: "error", message: errorMsg });
      showNotification("error", errorMsg);
    } finally {
      setIsSendingReply(false);
    }
  };

  // Save Deal Value & Follow-Up Date in Detail Modal
  const handleSaveLeadCrmDetails = async (leadId: string) => {
    try {
      setIsSavingDetails(true);
      const res = await fetch(`/api/composio/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          dealValue: Number(editDealValue) || 0,
          nextFollowUpAt: editFollowUpDate
            ? new Date(editFollowUpDate).toISOString()
            : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        showNotification("success", "Rincian CRM prospek berhasil disimpan");
        await fetchLeads();
        setSelectedLead((prev) =>
          prev
            ? {
                ...prev,
                dealValue: Number(editDealValue) || 0,
                nextFollowUpAt: editFollowUpDate
                  ? new Date(editFollowUpDate).toISOString()
                  : null,
              }
            : null,
        );
      } else {
        showNotification("error", data.error || "Gagal menyimpan pembaruan");
      }
    } catch {
      showNotification("error", "Gangguan saat menghubungi server");
    } finally {
      setIsSavingDetails(false);
    }
  };

  // Filtered Leads by Due Today, normal status, and instant client-side search query
  const filteredLeads = useMemo(() => {
    let result = leads;

    // Filter Akun Tertentu (Multi-Account Scoping)
    if (selectedConnectionId !== "all") {
      result = result.filter((l) => l.connectionId === selectedConnectionId);
    }

    // Filter Status Terpadu (Unified Status Segmented Filter)
    if (statusFilter === "uncontacted") {
      result = result.filter(
        (l) => l.status === "NEW" && !isOutboundLeadMessage(l),
      );
    } else if (statusFilter === "contacted") {
      result = result.filter(
        (l) => l.status === "CONTACTED" || isOutboundLeadMessage(l),
      );
    } else if (statusFilter === "LOST") {
      result = result.filter((l) => l.status === "LOST" || l.status === "SPAM");
    } else if (statusFilter !== "all") {
      result = result.filter((l) => l.status === statusFilter);
    }

    // Filter Tugas Follow-up Hari Ini
    if (filterDueToday) {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);
      result = result.filter((l) => {
        if (!l.nextFollowUpAt) return false;
        if (["CONVERTED", "LOST", "SPAM"].includes(l.status)) return false;
        return new Date(l.nextFollowUpAt) <= endOfToday;
      });
    }

    // Filter Cepat: SLA Kritis (> 1 Jam Belum Dihubungi)
    if (filterSlaCritical) {
      result = result.filter((l) => {
        const sla = getLeadSlaMeta(l);
        return sla?.isCritical === true;
      });
    }

    // Filter Cockpit: Prospek Baru Hari Ini (24 Jam Terakhir)
    if (filterNewToday) {
      const todayStr = new Date().toISOString().split("T")[0];
      result = result.filter((l) => {
        const d = l.lastContactAt || l.firstContactAt || l.createdAt;
        return d && d.startsWith(todayStr);
      });
    }

    // Filter Cockpit: Tingkat Kualifikasi (Qualified, Negotiation, Converted)
    if (filterQualifiedOnly) {
      result = result.filter((l) =>
        ["QUALIFIED", "NEGOTIATION", "CONVERTED"].includes(l.status),
      );
    }

    // Filter Rentang Waktu (Instant In-Memory Slicing)
    if (periodFilter !== "all") {
      result = result.filter((l) =>
        isLeadInPeriod(
          l.lastContactAt || l.firstContactAt || l.createdAt,
          periodFilter,
          customStartDate,
          customEndDate,
        ),
      );
    }

    // Filter Pencarian Klien Instan (Respons 60fps seketika tanpa loading yang mengganggu)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((l) => {
        const name = (l.senderName || "").toLowerCase();
        const handle = (l.senderHandle || "").toLowerCase();
        const extId = (l.externalSenderId || "").toLowerCase();
        const msg = (l.lastMessage || "").toLowerCase();
        const notes = (l.notes || "").toLowerCase();
        return (
          name.includes(q) ||
          handle.includes(q) ||
          extId.includes(q) ||
          msg.includes(q) ||
          notes.includes(q)
        );
      });
    }

    return result;
  }, [
    leads,
    filterDueToday,
    filterSlaCritical,
    filterNewToday,
    filterQualifiedOnly,
    searchQuery,
    statusFilter,
    selectedConnectionId,
    periodFilter,
    customStartDate,
    customEndDate,
  ]);

  // Auto-reset halaman tabel ke 1 dan reset seleksi setiap kali filter atau pencarian diubah
  useEffect(() => {
    setTablePage(1);
    setSelectedLeadIds(new Set());
    if (tableScrollContainerRef.current) {
      tableScrollContainerRef.current.scrollLeft = 0;
    }
  }, [
    selectedPlatform,
    selectedConnectionId,
    statusFilter,
    filterDueToday,
    filterSlaCritical,
    filterNewToday,
    filterQualifiedOnly,
    searchQuery,
    viewMode,
    periodFilter,
    customStartDate,
    customEndDate,
  ]);

  // Pastikan posisi scroll horizontal tabel selalu di paling kiri saat berganti halaman tabel
  useEffect(() => {
    if (tableScrollContainerRef.current) {
      tableScrollContainerRef.current.scrollLeft = 0;
    }
  }, [tablePage]);

  // Kalkulasi Paginasi untuk Mode Tabel
  const totalTableItems = filteredLeads.length;
  const totalTablePages = Math.max(1, Math.ceil(totalTableItems / tableLimit));
  const validTablePage = Math.min(tablePage, totalTablePages);
  const tableStartIndex = (validTablePage - 1) * tableLimit;
  const tableEndIndex = Math.min(tableStartIndex + tableLimit, totalTableItems);

  const paginatedTableLeads = useMemo(() => {
    return filteredLeads.slice(tableStartIndex, tableEndIndex);
  }, [filteredLeads, tableStartIndex, tableEndIndex]);

  // Available connected accounts for currently selected platform
  const availableConnections = useMemo(() => {
    if (selectedPlatform === "all") return connections;
    return connections.filter(
      (c) => (c.platform || "").toLowerCase() === selectedPlatform.toLowerCase(),
    );
  }, [connections, selectedPlatform]);

  // Format Notes string/JSON for clean single-line CSV output
  const formatNotesForCsv = (notesStr: string | null | undefined): string => {
    if (!notesStr) return "";
    try {
      const parsed = JSON.parse(notesStr);
      if (Array.isArray(parsed)) {
        return parsed
          .map((n: any) =>
            n.text
              ? `[${n.createdAt ? n.createdAt.slice(0, 10) : ""}] ${n.text}`
              : String(n),
          )
          .join(" | ");
      }
      return String(notesStr);
    } catch {
      return String(notesStr);
    }
  };

  // Bulk Multi-Select Helpers (Pilar D)
  const toggleLeadSelection = (leadId: string) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) {
        next.delete(leadId);
      } else {
        next.add(leadId);
      }
      return next;
    });
  };

  const isAllCurrentPageSelected =
    paginatedTableLeads.length > 0 &&
    paginatedTableLeads.every((l) => selectedLeadIds.has(l.id));

  const isSomeCurrentPageSelected =
    paginatedTableLeads.some((l) => selectedLeadIds.has(l.id));

  const toggleSelectAllCurrentPage = () => {
    if (isAllCurrentPageSelected) {
      setSelectedLeadIds((prev) => {
        const next = new Set(prev);
        paginatedTableLeads.forEach((l) => next.delete(l.id));
        return next;
      });
    } else {
      setSelectedLeadIds((prev) => {
        const next = new Set(prev);
        paginatedTableLeads.forEach((l) => next.add(l.id));
        return next;
      });
    }
  };

  const handleBulkStatusUpdate = async (newStatus: string) => {
    if (selectedLeadIds.size === 0) return;
    try {
      setIsBulkUpdating(true);
      const res = await fetch("/api/composio/leads/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          leadIds: Array.from(selectedLeadIds),
          status: newStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showNotification(
          "success",
          `${selectedLeadIds.size} prospek berhasil diperbarui ke status ${newStatus}`
        );
        setSelectedLeadIds(new Set());
        await fetchLeads();
      } else {
        showNotification("error", data.error || "Gagal memperbarui status secara massal");
      }
    } catch (err: any) {
      showNotification("error", err.message || "Terjadi gangguan koneksi");
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleBulkExportCsv = () => {
    if (selectedLeadIds.size === 0) return;
    const targetData = leads.filter((l) => selectedLeadIds.has(l.id));
    if (targetData.length === 0) return;

    const headers = [
      "ID",
      "Platform",
      "Sender Name",
      "Contact/Handle",
      "Akun Penerima (Handle)",
      "Last Message",
      "Status Pipeline",
      "Nilai Deal (IDR)",
      "Jadwal Follow-up",
      "Attribution",
      "Catatan Tim",
      "First Contact",
      "Last Contact",
    ];
    const rows = targetData.map((l) => [
      `"${l.id}"`,
      `"${l.platform}"`,
      `"${(l.senderName || "").replace(/"/g, '""')}"`,
      `"${(l.senderHandle || l.externalSenderId || "").replace(/"/g, '""')}"`,
      `"${(l.recipientHandle || l.recipientLabel || "-").replace(/"/g, '""')}"`,
      `"${(l.lastMessage || "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`,
      `"${l.status}"`,
      `"${l.dealValue ? Number(l.dealValue) : 0}"`,
      `"${l.nextFollowUpAt || "-"}"`,
      `"${(l.sourceAttribution || "").replace(/"/g, '""')}"`,
      `"${formatNotesForCsv(l.notes).replace(/"/g, '""').replace(/\r?\n/g, " ")}"`,
      `"${l.firstContactAt || "-"}"`,
      `"${l.lastContactAt || "-"}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `crm-leads-selected-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification("success", `${targetData.length} prospek terpilih berhasil diekspor`);
  };

  // Export to CSV with full CRM fields (Nilai Deal, Follow-up, Notes, Akun Penerima)
  const handleExportCsv = () => {
    const targetData = filteredLeads.length > 0 ? filteredLeads : leads;
    if (targetData.length === 0) {
      alert("Tidak ada data leads untuk diekspor.");
      return;
    }

    const headers = [
      "ID",
      "Platform",
      "Sender Name",
      "Contact/Handle",
      "Akun Penerima (Handle)",
      "Last Message",
      "Status Pipeline",
      "Nilai Deal (IDR)",
      "Jadwal Follow-up",
      "Attribution",
      "Catatan Tim",
      "First Contact",
      "Last Contact",
    ];
    const rows = targetData.map((l) => [
      `"${l.id}"`,
      `"${l.platform}"`,
      `"${(l.senderName || "").replace(/"/g, '""')}"`,
      `"${(l.senderHandle || l.externalSenderId || "").replace(/"/g, '""')}"`,
      `"${(l.recipientHandle || l.recipientLabel || "-").replace(/"/g, '""')}"`,
      `"${(l.lastMessage || "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`,
      `"${l.status}"`,
      `"${l.dealValue ? Number(l.dealValue) : 0}"`,
      `"${l.nextFollowUpAt || "-"}"`,
      `"${(l.sourceAttribution || "").replace(/"/g, '""')}"`,
      `"${formatNotesForCsv(l.notes).replace(/"/g, '""').replace(/\r?\n/g, " ")}"`,
      `"${l.firstContactAt || "-"}"`,
      `"${l.lastContactAt || "-"}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `firenalytics_leads_${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Top Channel Calculation
  const topPlatformInfo = useMemo(() => {
    const counts = stats.byPlatform || {};
    let max = 0;
    let top = "whatsapp";
    Object.entries(counts).forEach(([plat, count]) => {
      if (count > max) {
        max = count;
        top = plat;
      }
    });
    return { platform: top, count: max };
  }, [stats.byPlatform]);

  // Statistik Pemisahan Prospek: Belum Dihubungi vs Sudah Dihubungi
  const uncontactedCount = useMemo(() => {
    return leads.filter(
      (l) => l.status === "NEW" && !isOutboundLeadMessage(l),
    ).length;
  }, [leads]);

  const contactedCount = useMemo(() => {
    return leads.filter(
      (l) => l.status !== "NEW" || isOutboundLeadMessage(l),
    ).length;
  }, [leads]);

  // Statistik Prospek SLA Kritis (> 1 Jam Belum Dihubungi)
  const criticalUncontactedCount = useMemo(() => {
    return leads.filter((l) => {
      const sla = getLeadSlaMeta(l);
      return sla?.isCritical === true;
    }).length;
  }, [leads]);

  // Statistik Prospek Hot Lead
  const hotLeadsCount = useMemo(() => {
    return leads.filter((l) => isHotLead(l)).length;
  }, [leads]);

  // Deteksi status filter aktif di tingkat halaman untuk sinkronisasi Cockpit KPI dan Toolbar
  const hasActiveFilters = useMemo(() => {
    return (
      selectedPlatform !== "all" ||
      selectedConnectionId !== "all" ||
      statusFilter !== "all" ||
      filterDueToday ||
      filterSlaCritical ||
      filterNewToday ||
      filterQualifiedOnly ||
      periodFilter !== "all" ||
      Boolean(searchQuery.trim())
    );
  }, [
    selectedPlatform,
    selectedConnectionId,
    statusFilter,
    filterDueToday,
    filterSlaCritical,
    filterNewToday,
    filterQualifiedOnly,
    periodFilter,
    searchQuery,
  ]);

  // Handler Reset Seluruh Filter ke Tampilan Awal
  const handleResetAllFilters = useCallback(() => {
    setSelectedPlatform("all");
    setSelectedConnectionId("all");
    setStatusFilter("all");
    setPeriodFilter("all");
    setCustomStartDate("");
    setCustomEndDate("");
    setFilterDueToday(false);
    setFilterSlaCritical(false);
    setFilterNewToday(false);
    setFilterQualifiedOnly(false);
    setSearchQuery("");
  }, []);

  // Option A: Modular SaaS Filter Bar (Single Consolidated Responsive Row)
  const renderToolbar = () => {
    const activeConn = connections.find((c) => c.id === selectedConnectionId);
    const activeConnLabel =
      activeConn?.accountHandle || activeConn?.accountLabel || "Akun Terpilih";

    return (
      <div className="flex flex-col bg-white">
        <div className="p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left Section: View Mode Switcher + Modular Filter Dropdown Pills */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* View Mode Segmented Switcher (Kanban | Tabel) */}
          <div className="flex items-center p-0.5 rounded-lg border border-zinc-200 bg-zinc-100 text-xs shadow-2xs shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`px-2.5 py-1.5 rounded-md font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === "kanban"
                  ? "bg-white text-zinc-900 shadow-xs font-semibold"
                  : "text-zinc-500 hover:text-zinc-900"
              }`}
              title="Tampilan Papan Kanban"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-2.5 py-1.5 rounded-md font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === "table"
                  ? "bg-white text-zinc-900 shadow-xs font-semibold"
                  : "text-zinc-500 hover:text-zinc-900"
              }`}
              title="Tampilan Daftar Tabel"
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tabel</span>
            </button>
          </div>

          <div className="h-4 w-px bg-zinc-200 mx-0.5 hidden sm:block" />

          {/* 1. Saluran Filter Dropdown Pill */}
          <div className="relative inline-flex items-center">
            <Globe className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
            <select
              value={selectedPlatform}
              onChange={(e) => setSelectedPlatform(e.target.value)}
              className={`appearance-none pl-8 pr-7 py-1.5 text-xs rounded-lg border cursor-pointer shadow-2xs transition-colors focus:outline-none focus:ring-1 focus:ring-zinc-900 ${
                selectedPlatform !== "all"
                  ? "border-zinc-900 bg-zinc-50 text-zinc-900 font-semibold"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300 font-medium"
              }`}
              title="Saring berdasarkan saluran prospek (WhatsApp, Instagram, TikTok, dll)"
            >
              <option value="all">Semua Saluran ({stats.totalLeads})</option>
              <option value="whatsapp">WhatsApp ({stats.byPlatform?.whatsapp || 0})</option>
              <option value="instagram">Instagram DM ({stats.byPlatform?.instagram || 0})</option>
              <option value="tiktok">TikTok ({stats.byPlatform?.tiktok || 0})</option>
              <option value="facebook">Messenger ({stats.byPlatform?.facebook || 0})</option>
              <option value="gmail">Gmail ({stats.byPlatform?.gmail || 0})</option>
              <option value="website">Formulir Web ({stats.byPlatform?.website || 0})</option>
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 absolute right-2.5 pointer-events-none" />
          </div>

          {/* 2. Akun Filter Dropdown Pill (Multi-Account Scoping) */}
          <div className="relative inline-flex items-center">
            <User className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
            <select
              value={selectedConnectionId}
              onChange={(e) => setSelectedConnectionId(e.target.value)}
              className={`appearance-none pl-8 pr-7 py-1.5 text-xs rounded-lg border cursor-pointer shadow-2xs transition-colors focus:outline-none focus:ring-1 focus:ring-zinc-900 max-w-[240px] truncate ${
                selectedConnectionId !== "all"
                  ? "border-zinc-900 bg-zinc-50 text-zinc-900 font-semibold"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300 font-medium"
              }`}
              title="Saring prospek berdasarkan akun media sosial penerima"
            >
              <option value="all">
                Semua Akun ({stats.unfilteredTotalLeads ?? stats.totalLeads})
              </option>
              {availableConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {(c.platform || "").toUpperCase()}: {c.accountHandle || c.accountLabel || "Akun Terhubung"}
                  {c.leadCount !== undefined ? ` (${c.leadCount})` : ""}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 absolute right-2.5 pointer-events-none" />
          </div>

          {/* 3. Status Pipeline CRM Dropdown Pill */}
          <div className="relative inline-flex items-center">
            <Tag className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`appearance-none pl-8 pr-7 py-1.5 text-xs rounded-lg border cursor-pointer shadow-2xs transition-colors focus:outline-none focus:ring-1 focus:ring-zinc-900 ${
                statusFilter !== "all"
                  ? "border-zinc-900 bg-zinc-50 text-zinc-900 font-semibold"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300 font-medium"
              }`}
              title="Saring prospek berdasarkan tahapan komunikasi atau pipeline CRM"
            >
              <option value="all">Semua Status ({stats.totalLeads})</option>
              <option value="uncontacted">⏳ Belum Dihubungi ({uncontactedCount})</option>
              <option value="contacted">💬 Sudah Dihubungi ({contactedCount})</option>
              <option value="QUALIFIED">🟣 Terkualifikasi ({stats.byStatus?.QUALIFIED || 0})</option>
              <option value="NEGOTIATION">🟠 Negosiasi ({stats.byStatus?.NEGOTIATION || 0})</option>
              <option value="CONVERTED">🟢 Closing / Deal ({stats.byStatus?.CONVERTED || 0})</option>
              <option value="LOST">⚪ Lost / Spam ({(stats.byStatus?.LOST || 0) + (stats.byStatus?.SPAM || 0)})</option>
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 absolute right-2.5 pointer-events-none" />
          </div>

          {/* 4. Filter Rentang Waktu (Multi-Period Dropdown Pill) */}
          <div className="relative inline-flex items-center">
            <Calendar className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className={`appearance-none pl-8 pr-7 py-1.5 text-xs rounded-lg border cursor-pointer shadow-2xs transition-colors focus:outline-none focus:ring-1 focus:ring-zinc-900 ${
                periodFilter !== "all"
                  ? "border-zinc-900 bg-zinc-50 text-zinc-900 font-semibold"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300 font-medium"
              }`}
              title="Saring prospek berdasarkan rentang waktu komunikasi"
            >
              <option value="all">Semua Waktu</option>
              <option value="24h">24 Jam Terakhir</option>
              <option value="7d">7 Hari Terakhir</option>
              <option value="30d">30 Hari Terakhir</option>
              <option value="this_month">Bulan Ini</option>
              <option value="last_month">Bulan Lalu</option>
              <option value="custom">Kustom Rentang...</option>
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 absolute right-2.5 pointer-events-none" />
          </div>

          {/* 5. Quick Filter: Prioritas Follow-up Jatuh Tempo (Hanya muncul jika ada prospek jatuh tempo) */}
          {Boolean((stats.followUpDueToday || 0) > 0) && (
            <button
              type="button"
              onClick={() => setFilterDueToday((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-xs border flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs ${
                filterDueToday
                  ? "bg-amber-500 border-amber-600 text-white font-semibold"
                  : "bg-white border-amber-200 text-amber-700 hover:bg-amber-50 font-medium"
              }`}
              title="Tampilkan hanya prospek yang jadwal follow-up jatuh tempo hari ini"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Jatuh Tempo</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  filterDueToday
                    ? "bg-white/20 text-white"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {stats.followUpDueToday}
              </span>
            </button>
          )}

          {/* 5. Quick Filter: Prospek Belum Dihubungi > 1 Jam (SLA Kritis) */}
          {Boolean((criticalUncontactedCount || 0) > 0) && (
            <button
              type="button"
              onClick={() => setFilterSlaCritical((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-xs border flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs ${
                filterSlaCritical
                  ? "bg-rose-600 border-rose-700 text-white font-semibold"
                  : "bg-white border-rose-200 text-rose-700 hover:bg-rose-50 font-medium"
              }`}
              title="Tampilkan hanya prospek baru yang belum dihubungi lebih dari 1 jam (SLA Kritis)"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
              <span>SLA Kritis</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  filterSlaCritical
                    ? "bg-white/20 text-white"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {criticalUncontactedCount}
              </span>
            </button>
          )}

          {/* 6. Reset All Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="px-2 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors flex items-center gap-1 cursor-pointer"
              title="Hapus semua filter dan kembalikan ke tampilan default"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Right Section: Compact High-Performance Search Input */}
        <div className="relative flex-1 sm:flex-initial min-w-[200px] sm:min-w-[260px] max-w-sm">
          {isSearching ? (
            <RefreshCw className="w-3.5 h-3.5 text-blue-500 animate-spin absolute left-3 top-1/2 -translate-y-1/2" />
          ) : (
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          )}
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, handle, atau pesan..."
            className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-zinc-200 bg-zinc-50/50 hover:bg-zinc-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-zinc-900 focus:border-zinc-900 transition-colors shadow-2xs text-zinc-800 placeholder-zinc-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer p-0.5"
              title="Hapus pencarian"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Strip Rentang Tanggal Kustom */}
      {periodFilter === "custom" && (
        <div className="flex flex-wrap items-center gap-3 px-3 sm:px-4 py-2.5 bg-zinc-50 border-t border-zinc-200 text-xs">
          <span className="font-semibold text-zinc-700 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-zinc-500" />
            Rentang Waktu Kustom:
          </span>
          <div className="flex items-center gap-1.5">
            <label className="text-zinc-500 text-[11px]">Dari:</label>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="px-2.5 py-1 text-xs bg-white border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-zinc-900"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-zinc-500 text-[11px]">Sampai:</label>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="px-2.5 py-1 text-xs bg-white border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-zinc-900"
            />
          </div>
          <button
            type="button"
            onClick={() => fetchLeads(false)}
            className="px-3 py-1 bg-zinc-900 hover:bg-zinc-800 text-white font-medium rounded-md text-xs transition-colors cursor-pointer"
          >
            Terapkan
          </button>
        </div>
      )}

      {/* Active Filter Helper Strip (Menampilkan informasi transparansi filter aktif) */}
      {hasActiveFilters && (
        <div className="px-3 sm:px-4 py-2 bg-zinc-50/90 border-t border-zinc-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-zinc-700">Filter Aktif:</span>
            {periodFilter !== "all" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-semibold text-[11px]">
                <Calendar className="w-3 h-3 text-blue-600" />
                Periode:{" "}
                {periodFilter === "24h"
                  ? "24 Jam"
                  : periodFilter === "7d"
                  ? "7 Hari"
                  : periodFilter === "30d"
                  ? "30 Hari"
                  : periodFilter === "this_month"
                  ? "Bulan Ini"
                  : periodFilter === "last_month"
                  ? "Bulan Lalu"
                  : "Kustom"}
              </span>
            )}
            {selectedConnectionId !== "all" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-200/90 text-zinc-900 font-medium text-[11px]">
                Akun: {activeConnLabel}
              </span>
            )}
            {selectedPlatform !== "all" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-200/90 text-zinc-900 font-medium text-[11px]">
                Saluran: {selectedPlatform.toUpperCase()}
              </span>
            )}
            {statusFilter !== "all" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-200/90 text-zinc-900 font-medium text-[11px]">
                Status:{" "}
                {statusFilter === "uncontacted"
                  ? "Belum Dihubungi"
                  : statusFilter === "contacted"
                  ? "Sudah Dihubungi"
                  : statusFilter === "CONVERTED"
                  ? "Deal / Won"
                  : statusFilter}
              </span>
            )}
            {filterNewToday && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                Baru Hari Ini (24 Jam)
              </span>
            )}
            {filterDueToday && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold text-[11px]">
                Follow-up Hari Ini
              </span>
            )}
            {filterQualifiedOnly && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 font-semibold text-[11px]">
                Pipeline Potensial (Kualifikasi+)
              </span>
            )}
            {filterSlaCritical && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-semibold text-[11px]">
                SLA Kritis (&gt; 1 jam)
              </span>
            )}
            {searchQuery && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-200/90 text-zinc-900 font-medium text-[11px]">
                Pencarian: &ldquo;{searchQuery}&rdquo;
              </span>
            )}
            <span className="text-zinc-500 text-[11px] ml-1">
              — Menampilkan <strong className="text-zinc-800">{filteredLeads.length}</strong> dari{" "}
              <strong className="text-zinc-800">
                {stats.unfilteredTotalLeads ?? stats.totalLeads}
              </strong>{" "}
              total prospek
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetAllFilters}
            className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 cursor-pointer ml-auto"
            title="Kembalikan semua filter ke tampilan penuh"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Tampilkan Semua Prospek</span>
          </button>
        </div>
      )}
    </div>
    );
  };

  // Reusable Empty State Box
  const renderEmptyState = () => (
    <div className="p-16 text-center space-y-3">
      <div className="w-12 h-12 rounded-full bg-zinc-100 text-zinc-400 mx-auto flex items-center justify-center">
        {searchQuery ? (
          <Search className="w-6 h-6 text-zinc-400" />
        ) : (
          <MessageSquare className="w-6 h-6" />
        )}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">
          {filterDueToday
            ? "Tidak Ada Tugas Follow-up Hari Ini"
            : searchQuery
            ? `Tidak Ada Hasil untuk "${searchQuery}"`
            : "Belum Ada Prospek Terlacak"}
        </h3>
        <p className="text-xs text-zinc-500 max-w-md mx-auto mt-1">
          {filterDueToday
            ? "Seluruh prospek yang dijadwalkan hari ini telah selesai ditindaklanjuti atau belum ada jadwal yang lewat tenggat."
            : searchQuery
            ? "Coba gunakan kata kunci pencarian yang lain atau periksa kembali ejaan nama atau pesan."
            : "Pesan dari WhatsApp, Instagram DM, Facebook Messenger, Gmail, dan formulir website akan muncul otomatis di sini."}
        </p>
      </div>
      <div className="pt-2 flex items-center justify-center gap-2">
        {filterDueToday ? (
          <button
            type="button"
            onClick={() => setFilterDueToday(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <span>Tampilkan Seluruh Prospek</span>
          </button>
        ) : searchQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Hapus Kata Kunci Pencarian</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Prospek Manual</span>
            </button>
            <Link
              href="/dashboard/social"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-zinc-700 text-xs font-medium hover:bg-zinc-50 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Cek Koneksi Akun</span>
            </Link>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-medium transition-all ${
            notification.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-red-50 text-red-800 border-red-200"
          }`}
        >
          {notification.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-zinc-900 tracking-tight">
              Leads & Pesan Masuk
            </h1>
            {currentProject && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-100 text-zinc-700 border border-zinc-200">
                <Layers className="w-3 h-3 text-zinc-500" />
                {currentProject.name}
              </span>
            )}
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              Omni-Channel Inbox
            </span>
          </div>
          <p className="text-xs text-zinc-500">
            Pelacakan prospek dan pesan privat otomatis dari WhatsApp Business,
            Instagram DM, Facebook Messenger, dan Gmail.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={handleSyncLeads}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-60 cursor-pointer active:scale-[0.98]"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
            />
            <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan Leads"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-zinc-500" />
            <span>Tambah Prospek</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={leads.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            title="Ekspor CSV"
          >
            <Download className="w-3.5 h-3.5 text-zinc-500" />
            <span>Ekspor CSV</span>
          </button>
        </div>
      </div>

      {/* Prioritas Follow-up Hari Ini Alert Banner */}
      {((stats.followUpDueToday || 0) > 0 || filterDueToday) && (
        <div className="bg-gradient-to-r from-amber-50 via-amber-50 to-orange-50 border border-amber-200/90 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-amber-950">
                  Prioritas Follow-up Hari Ini: {stats.followUpDueToday || 0}{" "}
                  Prospek Menunggu Respon
                </h4>
                <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-200 text-amber-900 uppercase tracking-wide">
                  Action Required
                </span>
              </div>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Respon prospek yang terjadwal hari ini agar alur penjualan tetap
                aktif dan tidak beralih ke alternatif lain.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFilterDueToday((prev) => !prev)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 shadow-xs ${
              filterDueToday
                ? "bg-zinc-900 text-white hover:bg-zinc-800"
                : "bg-amber-600 hover:bg-amber-700 text-white"
            }`}
          >
            {filterDueToday
              ? "Tampilkan Semua Prospek"
              : "Fokus Tugas Hari Ini"}
          </button>
        </div>
      )}

      {/* KPI Highlight Summary Cards (Interactive Cockpit: Klik kartu langsung memfilter data) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card 1: Total Leads (Click-to-Reset to All) */}
        <div
          onClick={handleResetAllFilters}
          className={`p-4 rounded-xl border shadow-sm cursor-pointer transition-all ${
            !hasActiveFilters
              ? "bg-blue-50/30 border-blue-200 ring-2 ring-blue-200/70"
              : "bg-white border-zinc-200 hover:border-blue-300 hover:shadow-xs"
          }`}
          title="Klik untuk tampilkan seluruh prospek tanpa filter"
        >
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-xs font-medium">Total Prospek Masuk</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <MessageSquare className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-zinc-900 tracking-tight">
            {stats.totalLeads.toLocaleString("id-ID")}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span
              className={
                !hasActiveFilters
                  ? "text-blue-700 font-semibold"
                  : "text-emerald-600 font-medium"
              }
            >
              {!hasActiveFilters ? "● Semua Prospek Aktif" : "Klik untuk tampilkan semua"}
            </span>
          </div>
        </div>

        {/* Card 2: Leads Baru Hari Ini (Click-to-Filter New Today) */}
        <div
          onClick={() => {
            setFilterNewToday((prev) => !prev);
            setFilterQualifiedOnly(false);
            if (statusFilter === "CONVERTED") setStatusFilter("all");
          }}
          className={`p-4 rounded-xl border shadow-sm cursor-pointer transition-all ${
            filterNewToday
              ? "bg-emerald-50/50 border-emerald-300 ring-2 ring-emerald-300/80"
              : "bg-white border-zinc-200 hover:border-emerald-300 hover:shadow-xs"
          }`}
          title="Klik untuk menyaring prospek baru yang masuk 24 jam terakhir"
        >
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-xs font-medium">Leads Baru Hari Ini</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-zinc-900 tracking-tight">
            +{stats.newToday}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Clock className="w-3 h-3 text-zinc-400" />
            <span className={filterNewToday ? "text-emerald-700 font-semibold" : ""}>
              {filterNewToday ? "● Filter 24 jam aktif" : "Klik untuk filter hari ini"}
            </span>
          </div>
        </div>

        {/* Card 3: Prioritas Follow-up Hari Ini */}
        <div
          onClick={() => setFilterDueToday((prev) => !prev)}
          className={`p-4 rounded-xl border shadow-sm cursor-pointer transition-all ${
            filterDueToday
              ? "bg-amber-50/60 border-amber-300 ring-2 ring-amber-300/80"
              : "bg-white border-zinc-200 hover:border-amber-300 hover:shadow-xs"
          }`}
          title="Klik untuk filter tugas follow-up hari ini"
        >
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-xs font-medium">Follow-up Hari Ini</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-amber-600 tracking-tight">
            {stats.followUpDueToday || 0}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-700 font-medium">
            <span>
              {filterDueToday
                ? "● Filter tugas aktif"
                : "Klik untuk filter tugas"}
            </span>
          </div>
        </div>

        {/* Card 4: Total Revenue Won (Click-to-Filter Converted) */}
        <div
          onClick={() => {
            if (statusFilter === "CONVERTED") {
              setStatusFilter("all");
            } else {
              setStatusFilter("CONVERTED");
              setFilterNewToday(false);
              setFilterQualifiedOnly(false);
            }
          }}
          className={`p-4 rounded-xl border shadow-sm cursor-pointer transition-all ${
            statusFilter === "CONVERTED"
              ? "bg-emerald-50/60 border-emerald-300 ring-2 ring-emerald-300/80"
              : "bg-white border-zinc-200 hover:border-emerald-300 hover:shadow-xs"
          }`}
          title="Klik untuk menyaring prospek berstatus Deal / Won (Closing)"
        >
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-xs font-medium">Pendapatan Deal Closing</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div
            className="text-2xl font-bold text-emerald-600 tracking-tight truncate"
            title={`Rp ${(stats.totalRevenue || 0).toLocaleString("id-ID")}`}
          >
            Rp {((stats.totalRevenue || 0) / 1000000).toFixed(1)} jt
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span className={statusFilter === "CONVERTED" ? "text-emerald-700 font-semibold" : ""}>
              {statusFilter === "CONVERTED" ? "● Filter Deal/Won aktif" : "Klik untuk saring closing"}
            </span>
          </div>
        </div>

        {/* Card 5: Qualified Rate (Click-to-Filter Pipeline Potensial) */}
        <div
          onClick={() => {
            setFilterQualifiedOnly((prev) => !prev);
            setFilterNewToday(false);
            if (statusFilter === "CONVERTED") setStatusFilter("all");
          }}
          className={`p-4 rounded-xl border shadow-sm cursor-pointer transition-all ${
            filterQualifiedOnly
              ? "bg-purple-50/60 border-purple-300 ring-2 ring-purple-300/80"
              : "bg-white border-zinc-200 hover:border-purple-300 hover:shadow-xs"
          }`}
          title="Klik untuk menyaring prospek potensial (Kualifikasi, Negosiasi, Deal)"
        >
          <div className="flex items-center justify-between text-zinc-500 mb-2">
            <span className="text-xs font-medium">Tingkat Kualifikasi</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-zinc-900 tracking-tight">
            {stats.qualifiedRate}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span className={filterQualifiedOnly ? "text-purple-700 font-semibold" : ""}>
              {filterQualifiedOnly
                ? "● Filter prospek potensial aktif"
                : `${(stats.byStatus?.QUALIFIED || 0) + (stats.byStatus?.NEGOTIATION || 0) + (stats.byStatus?.CONVERTED || 0)} prospek potensial`}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Enterprise Workspace Card (Kanban & Table) */}
      <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
        {/* Card Header: Unified Toolbar (Identik & Seamless untuk Kanban dan Tabel) */}
        <div className="border-b border-zinc-200">
          {renderToolbar()}
        </div>

        {/* Card Body: Loading / Empty / Kanban / Table */}
        {loading ? (
          <div className="p-16 text-center text-zinc-500 space-y-2">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto text-zinc-400" />
            <p className="text-xs font-medium">Memuat data prospek masuk...</p>
          </div>
        ) : filteredLeads.length === 0 ? (
          renderEmptyState()
        ) : viewMode === "kanban" ? (
          /* ================= KANBAN MODE: UNIFIED FRAMED CANVAS ================= */
          <div className="bg-zinc-100/40 p-4 sm:p-5 overflow-x-auto scrollbar-thin min-h-[720px]">
            <div className="flex gap-4 items-start min-w-max pb-2">
          {KANBAN_STAGES.map((col) => {
            const colLeads = filteredLeads.filter(
              (l) => l.status === col.status,
            );
            const colRevenue = colLeads.reduce(
              (acc, l) => acc + (Number(l.dealValue) || 0),
              0,
            );
            const statusMeta = getStatusMeta(col.status);

            return (
              <div
                key={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverCol !== col.status) setDragOverCol(col.status);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                  setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const targetLeadId =
                    e.dataTransfer.getData("text/plain") || draggedLeadId;
                  if (targetLeadId)
                    handleStatusChange(targetLeadId, col.status);
                }}
                className={`w-[308px] shrink-0 bg-zinc-50/95 border rounded-2xl flex flex-col h-[720px] shadow-xs transition-all duration-200 border-t-4 ${statusMeta.accentBorder} ${
                  dragOverCol === col.status
                    ? statusMeta.dropZoneClass
                    : "border-zinc-200/90 hover:border-zinc-300"
                }`}
              >
                {/* Sticky Column Header with Metrics & Fast Add */}
                <div className="sticky top-0 bg-zinc-50/98 backdrop-blur-md z-30 px-3.5 pt-3.5 pb-2.5 border-b border-zinc-200/90 shrink-0 rounded-t-2xl shadow-2xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${statusMeta.dotClass} shadow-xs`}
                      />
                      <div>
                        <h3 className="text-xs font-bold text-zinc-900">
                          {col.label}
                        </h3>
                        <p className="text-[10px] text-zinc-400 line-clamp-1">
                          {col.desc}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusMeta.pillClass}`}
                      >
                        {colLeads.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAddStatus(col.status);
                          setIsAddModalOpen(true);
                        }}
                        className="p-1 rounded-md text-zinc-400 hover:text-zinc-800 hover:bg-zinc-200/60 transition-colors"
                        title={`Tambah Prospek ke tahap ${col.label}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {colRevenue > 0 && (
                    <div className="text-[11px] font-semibold text-emerald-700 mt-1.5 pt-1.5 border-t border-dashed border-zinc-200/80 flex items-center justify-between">
                      <span className="text-[10px] font-medium text-zinc-500">
                        Nilai Pipeline:
                      </span>
                      <span>Rp {colRevenue.toLocaleString("id-ID")}</span>
                    </div>
                  )}
                </div>

                {/* Independent Scrollable Cards Container with Buffer Padding Zone */}
                <div className="space-y-3 flex-1 overflow-y-auto px-2.5 py-2.5 scrollbar-thin">
                  {colLeads.length === 0 ? (
                    <div className="h-36 border-2 border-dashed border-zinc-200 bg-white/60 rounded-xl flex flex-col items-center justify-center text-zinc-400 text-xs gap-1.5 p-4 text-center transition-colors">
                      <Inbox className="w-6 h-6 text-zinc-300" />
                      <span className="font-semibold text-zinc-600">
                        Belum ada prospek
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        Tarik kartu ke sini atau klik + untuk menambah
                      </span>
                    </div>
                  ) : (
                    colLeads.map((lead) => {
                      const platMeta = getPlatformMeta(lead.platform);
                      const chatUrl = getChatLink(lead);
                      const profileUrl = getProfileLink(lead);
                      const noteCount = getNoteCount(lead.notes);
                      const primaryHandle =
                        lead.senderHandle ||
                        lead.senderName ||
                        lead.externalSenderId;
                      const slaMeta = getLeadSlaMeta(lead);
                      const hotLead = isHotLead(lead);
                      const lostReason = lead.metadata?.lostReason;

                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", lead.id);
                            e.dataTransfer.effectAllowed = "move";
                            setDraggedLeadId(lead.id);
                          }}
                          onDragEnd={() => {
                            setDraggedLeadId(null);
                            setDragOverCol(null);
                          }}
                          className={`group relative bg-white rounded-xl border p-3.5 shadow-xs hover:shadow-lg hover:-translate-y-1 hover:scale-[1.015] hover:z-20 transform-gpu backface-hidden transition-all duration-200 ease-out space-y-2.5 text-xs cursor-grab active:cursor-grabbing ${
                            draggedLeadId === lead.id
                              ? "opacity-40 scale-[0.98]"
                              : ""
                          } ${
                            lead.unread
                              ? "border-blue-300 ring-1 ring-blue-100 bg-blue-50/15"
                              : "border-zinc-200/90 hover:border-zinc-300"
                          }`}
                        >
                          {/* Card Header: Avatar Initial with Platform Badge, Single Username/Handle, Recency & Grip */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {/* Avatar Circle with initials */}
                              <div className="relative shrink-0">
                                <div
                                  className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-[11px] border shadow-2xs ${getAvatarColor(
                                    primaryHandle,
                                  )}`}
                                >
                                  {getInitials(primaryHandle)}
                                </div>
                                {/* Platform Icon Badge on Avatar Corner */}
                                <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white shadow-xs border border-zinc-100 flex items-center justify-center">
                                  <div className="scale-75 origin-center">
                                    {platMeta.icon}
                                  </div>
                                </div>
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {profileUrl ? (
                                    <a
                                      href={profileUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="font-bold text-zinc-900 hover:text-blue-600 truncate text-xs inline-flex items-center gap-1 transition-colors group/link"
                                      title={`Lihat Profil Publik ${platMeta.name} (${primaryHandle})`}
                                    >
                                      <span className="truncate">
                                        {primaryHandle}
                                      </span>
                                      <ExternalLink className="w-2.5 h-2.5 opacity-40 group-hover/link:opacity-100 transition-opacity shrink-0" />
                                    </a>
                                  ) : (
                                    <span
                                      className="font-bold text-zinc-900 truncate text-xs hover:text-blue-600 cursor-pointer"
                                      onClick={() => setSelectedLead(lead)}
                                      title={primaryHandle}
                                    >
                                      {primaryHandle}
                                    </span>
                                  )}
                                  {hotLead && (
                                    <span
                                      className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-orange-100 text-orange-800 border border-orange-200 inline-flex items-center gap-0.5 shadow-2xs shrink-0"
                                      title="Prospek berpotensi transaksi tinggi (Hot Lead)"
                                    >
                                      <Flame className="w-2.5 h-2.5 text-orange-600" />
                                      <span>Hot</span>
                                    </span>
                                  )}
                                  {lead.unread && (
                                    <span
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleUnread(lead);
                                      }}
                                      className="w-2 h-2 rounded-full bg-blue-500 shrink-0 cursor-pointer hover:ring-2 hover:ring-blue-300"
                                      title="Pesan baru / belum dibaca (klik untuk tandai dibaca)"
                                    />
                                  )}
                                </div>
                                {slaMeta && (
                                  <div className="mt-0.5">
                                    <span
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] border ${slaMeta.badgeClass}`}
                                      title={slaMeta.fullText}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${slaMeta.dotClass} ${slaMeta.isCritical ? "animate-ping" : ""}`}
                                      />
                                      <span>{slaMeta.label}</span>
                                    </span>
                                  </div>
                                )}
                                {lead.recipientHandle && (
                                  <div className="flex items-center gap-1 mt-0.5">
                                    <span
                                      className="inline-flex items-center gap-0.5 text-[9px] text-zinc-500 bg-zinc-100 px-1.5 py-0.2 rounded border border-zinc-200/60 font-mono truncate max-w-[130px]"
                                      title={`Diterima via akun: ${lead.recipientHandle}${lead.recipientLabel ? ` (${lead.recipientLabel})` : ""}`}
                                    >
                                      <span className="text-zinc-400">ke</span> {lead.recipientHandle}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center shrink-0">
                              <GripVertical className="w-3.5 h-3.5 text-zinc-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </div>

                          {/* Message Bubble Snippet (Instagram DM Style) */}
                          {lead.lastMessage && (
                            <div
                              onClick={() => setSelectedLead(lead)}
                              className="text-[11px] text-zinc-700 bg-zinc-50/90 hover:bg-zinc-100/90 p-2.5 rounded-lg border border-zinc-100 cursor-pointer transition-colors leading-relaxed space-y-1.5"
                              title={`${isOutboundLeadMessage(lead) ? "Pesan Terakhir Dikirim oleh Tim" : "Pesan Diterima"}: ${formatLocalDateTime(lead.lastContactAt || lead.firstContactAt)} (Klik untuk melihat rincian)`}
                            >
                              <div className="line-clamp-2">
                                {lead.lastMessage.startsWith(
                                  "Membalas Story:",
                                ) ? (
                                  <span className="font-medium text-pink-700">
                                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-pink-500 mr-1.5 align-middle" />
                                    {lead.lastMessage}
                                  </span>
                                ) : lead.lastMessage.includes(
                                    "Story Telah Berakhir",
                                  ) ? (
                                  <span className="text-zinc-400 italic">
                                    {lead.lastMessage}
                                  </span>
                                ) : lead.lastMessage.includes(
                                    "Reaksi Cepat Story",
                                  ) ? (
                                  <span className="text-zinc-600">
                                    🔥 {lead.lastMessage}
                                  </span>
                                ) : (
                                  <span>
                                    {isOutboundLeadMessage(lead) && (
                                      <span className="font-semibold text-zinc-900 mr-1 not-italic">
                                        Anda:
                                      </span>
                                    )}
                                    <span className="italic">
                                      "{lead.lastMessage}"
                                    </span>
                                    <span className="text-zinc-400 font-normal ml-1.5 text-[10px]">
                                      ·{" "}
                                      {formatRelativeTime(
                                        lead.lastContactAt ||
                                          lead.firstContactAt,
                                      )}
                                    </span>
                                  </span>
                                )}
                              </div>

                              {/* Instagram DM Meta Bar */}
                              <div className="flex items-center justify-between text-[10px] pt-1 border-t border-zinc-200/50">
                                {isOutboundLeadMessage(lead) ? (
                                  <span
                                    className="flex items-center gap-1 text-blue-600 font-sans font-medium"
                                    title="Pesan terakhir dikirim oleh akun internal Anda (Menunggu respons prospek)"
                                  >
                                    <ArrowUpRight className="w-3 h-3 text-blue-500 shrink-0" />
                                    <span>Dikirim</span>
                                    <span className="text-zinc-400 font-normal font-mono text-[9.5px]">
                                      · Menunggu respon (
                                      {formatRelativeTime(
                                        lead.lastContactAt || lead.firstContactAt,
                                      )}
                                      )
                                    </span>
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1 text-zinc-500 font-mono">
                                    <Clock className="w-2.5 h-2.5 text-zinc-400" />
                                    <span>
                                      Diterima{" "}
                                      {formatRelativeTime(
                                        lead.lastContactAt || lead.firstContactAt,
                                      )}
                                    </span>
                                  </span>
                                )}
                                {formatTimeOnly(
                                  lead.lastContactAt || lead.firstContactAt,
                                ) && (
                                  <span className="text-[9px] text-zinc-400 font-mono">
                                    {formatTimeOnly(
                                      lead.lastContactAt || lead.firstContactAt,
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Badges: Deal Value, Follow-up & Notes */}
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {Number(lead.dealValue) > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <DollarSign className="w-3 h-3" />
                                Rp{" "}
                                {Number(lead.dealValue).toLocaleString("id-ID")}
                              </span>
                            )}

                            {lead.nextFollowUpAt &&
                              (() => {
                                const fDate = new Date(lead.nextFollowUpAt);
                                const now = new Date();
                                const isOverdue = fDate < now;
                                const isToday =
                                  fDate.toDateString() === now.toDateString();
                                return (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                      isOverdue
                                        ? "bg-red-50 text-red-700 border-red-200 animate-pulse"
                                        : isToday
                                          ? "bg-amber-50 text-amber-700 border-amber-200"
                                          : "bg-zinc-100 text-zinc-600 border-zinc-200"
                                    }`}
                                    title={`Jadwal Follow-up: ${fDate.toLocaleString("id-ID")}`}
                                  >
                                    <Clock className="w-2.5 h-2.5" />
                                    {isOverdue
                                      ? "Lewat: "
                                      : isToday
                                        ? "Hari ini "
                                        : ""}
                                    {fDate.toLocaleDateString("id-ID", {
                                      day: "numeric",
                                      month: "short",
                                    })}
                                  </span>
                                );
                              })()}

                            {noteCount > 0 && (
                              <span
                                onClick={() => setSelectedLead(lead)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-zinc-100 text-zinc-600 border border-zinc-200 hover:bg-zinc-200 cursor-pointer"
                                title={`${noteCount} Catatan Aktivitas Internal`}
                              >
                                <FileText className="w-2.5 h-2.5" />
                                {noteCount}
                              </span>
                            )}

                            {lostReason && lead.status === "LOST" && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-red-50 text-red-700 border border-red-200 truncate max-w-[180px]"
                                title={`Alasan Batal / Lost: ${lostReason}`}
                              >
                                <X className="w-2.5 h-2.5 text-red-500 shrink-0" />
                                <span className="truncate">{lostReason}</span>
                              </span>
                            )}
                          </div>

                          {/* Card Actions Footer */}
                          <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-1.5">
                            {/* Quick Stage Mover */}
                            <select
                              value={lead.status}
                              onChange={(e) =>
                                handleStatusChange(
                                  lead.id,
                                  e.target.value as LeadStatus,
                                )
                              }
                              className="text-[10px] font-semibold rounded-md px-2 py-1 border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-white hover:border-zinc-300 focus:outline-none focus:ring-1 focus:ring-zinc-900 cursor-pointer transition-colors"
                              title="Pindahkan status pipeline"
                            >
                              {KANBAN_STAGES.map((s) => (
                                <option key={s.status} value={s.status}>
                                  {s.label}
                                </option>
                              ))}
                              <option value="SPAM">Spam</option>
                            </select>

                            <div className="flex items-center gap-1">
                              <a
                                href={chatUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => handleOpenChat(lead)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-zinc-900 hover:bg-zinc-800 text-white transition-colors shadow-2xs cursor-pointer"
                                title={`Buka Chat DM ${platMeta.name}`}
                              >
                                <span>Chat</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => setSelectedLead(lead)}
                                className="p-1 rounded-md hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
                                title="Buka Detail Prospek"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
            </div>
          </div>
        ) : (
          /* ================= TABLE MODE: UNIFIED TABLE BODY + SANDWICH PAGINATION ================= */
          <div ref={tableContainerRef} className="flex flex-col">
            {/* Top Table Pagination Toolbar (Sandwich Header) */}
            {totalTableItems > 0 && (
              <LeadTablePaginationBar
                position="top"
                totalItems={totalTableItems}
                startIndex={tableStartIndex}
                endIndex={tableEndIndex}
                limit={tableLimit}
                setLimit={setTableLimit}
                currentPage={validTablePage}
                setCurrentPage={setTablePage}
                totalPages={totalTablePages}
                onNavigateTop={scrollToTableTop}
              />
            )}

            <div ref={tableScrollContainerRef} className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left border-collapse table-fixed min-w-[880px]">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/90 text-[11px] font-bold text-zinc-500 uppercase tracking-wider h-10 select-none">
                    <th className="py-2.5 px-3 w-[4%] min-w-[36px] text-center whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={isAllCurrentPageSelected}
                        ref={(input) => {
                          if (input) {
                            input.indeterminate = !isAllCurrentPageSelected && isSomeCurrentPageSelected;
                          }
                        }}
                        onChange={toggleSelectAllCurrentPage}
                        className="w-4 h-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                        title={isAllCurrentPageSelected ? "Batalkan pilih semua" : "Pilih semua di halaman ini"}
                      />
                    </th>
                    <th className="py-2.5 px-4 w-[24%] whitespace-nowrap">Saluran & Kontak</th>
                    <th className="py-2.5 px-4 w-[30%] whitespace-nowrap">Pesan Terakhir</th>
                    <th className="py-2.5 px-4 w-[15%] whitespace-nowrap">Status Pipeline</th>
                    <th className="py-2.5 px-4 w-[15%] whitespace-nowrap">Deal & Follow-up</th>
                    <th className="py-2.5 px-4 w-[12%] text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 text-xs">
                  {paginatedTableLeads.map((lead) => {
                    const platMeta = getPlatformMeta(lead.platform);
                    const statusMeta = getStatusMeta(lead.status);
                    const chatUrl = getChatLink(lead);
                    const profileUrl = getProfileLink(lead);
                    const slaMeta = getLeadSlaMeta(lead);
                    const hotLead = isHotLead(lead);
                    const lostReason = lead.metadata?.lostReason;

                    return (
                      <tr
                        key={lead.id}
                        className={`transition-colors h-14 ${
                          selectedLeadIds.has(lead.id)
                            ? "bg-indigo-50/70 font-medium"
                            : lead.unread
                            ? "bg-blue-50/20 font-medium hover:bg-zinc-50/80"
                            : "hover:bg-zinc-50/80"
                        }`}
                      >
                        {/* 0. Checkbox Seleksi Prospek */}
                        <td className="py-2.5 px-3 align-middle text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedLeadIds.has(lead.id)}
                            onChange={() => toggleLeadSelection(lead.id)}
                            className="w-4 h-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                          />
                        </td>
                        {/* 1. Kolom Saluran & Kontak */}
                        <td className="py-2.5 px-4 align-middle">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {/* Platform Avatar */}
                            <div className="relative shrink-0">
                              <div className="p-1.5 rounded-lg border border-zinc-200 bg-white shadow-2xs">
                                {platMeta.icon}
                              </div>
                              {lead.unread && (
                                <span
                                  className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-blue-600 ring-2 ring-white"
                                  title="Pesan Belum Dibaca"
                                />
                              )}
                            </div>

                            {/* Sender Info & Badges */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {profileUrl ? (
                                  <a
                                    href={profileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono font-semibold text-zinc-900 hover:text-blue-600 truncate inline-flex items-center gap-1 transition-colors group/link shrink"
                                    title={`Buka Profil ${platMeta.name} (${lead.senderHandle || lead.senderName || lead.externalSenderId})`}
                                  >
                                    <span className="truncate">{lead.senderHandle || lead.senderName || lead.externalSenderId}</span>
                                    <ExternalLink className="w-2.5 h-2.5 opacity-40 group-hover/link:opacity-100 shrink-0" />
                                  </a>
                                ) : (
                                  <span className="font-mono font-semibold text-zinc-900 truncate shrink" title={lead.senderHandle || lead.senderName || lead.externalSenderId}>
                                    {lead.senderHandle || lead.senderName || lead.externalSenderId}
                                  </span>
                                )}

                                <span
                                  className={`text-[9.5px] px-1.5 py-0.2 rounded border font-medium whitespace-nowrap shrink-0 ${platMeta.badgeClass}`}
                                >
                                  {platMeta.name}
                                </span>

                                {hotLead && (
                                  <span
                                    className="text-[9px] px-1 py-0.2 rounded font-bold bg-orange-100 text-orange-800 border border-orange-200 inline-flex items-center gap-0.5 shadow-2xs whitespace-nowrap shrink-0"
                                    title="Prospek berpotensi transaksi tinggi (Hot Lead)"
                                  >
                                    <Flame className="w-2.5 h-2.5 text-orange-600" />
                                    <span>Hot</span>
                                  </span>
                                )}
                              </div>

                              {/* Sub-line: Target Account, SLA, or Referral Attribution */}
                              <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mt-0.5 min-w-0">
                                {lead.recipientHandle && (
                                  <span
                                    className="font-mono text-zinc-600 truncate"
                                    title={`Diterima via akun: ${lead.recipientHandle}${lead.recipientLabel ? ` (${lead.recipientLabel})` : ""}`}
                                  >
                                    ke @{lead.recipientHandle.replace(/^@/, '')}
                                  </span>
                                )}
                                {lead.recipientHandle && (slaMeta || lead.sourceAttribution) && <span>•</span>}
                                {slaMeta && (
                                  <span
                                    className={`px-1 py-0.2 rounded border inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 text-[9px] ${slaMeta.badgeClass}`}
                                    title={slaMeta.fullText}
                                  >
                                    <span className={`w-1 h-1 rounded-full ${slaMeta.dotClass} ${slaMeta.isCritical ? "animate-ping" : ""}`} />
                                    <span>{slaMeta.label}</span>
                                  </span>
                                )}
                                {slaMeta && lead.sourceAttribution && <span>•</span>}
                                {lead.sourceAttribution && (
                                  <span className="font-mono text-zinc-400 truncate" title={`Ref: ${lead.sourceAttribution}`}>
                                    Ref: {lead.sourceAttribution}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 2. Kolom Pesan Masuk & Waktu */}
                        <td className="py-2.5 px-4 align-middle min-w-0">
                          <div
                            onClick={() => setSelectedLead(lead)}
                            className="group/msg cursor-pointer text-xs space-y-0.5 min-w-0"
                            title="Klik untuk detail percakapan"
                          >
                            {/* Line 1: Message Text (Single Line Truncate) */}
                            <div className="text-zinc-800 group-hover/msg:text-indigo-600 transition-colors font-medium truncate leading-relaxed">
                              {lead.lastMessage ? (
                                lead.lastMessage.startsWith("Membalas Story:") ? (
                                  <span className="text-pink-700 font-semibold">{lead.lastMessage}</span>
                                ) : lead.lastMessage.includes("Story Telah Berakhir") ? (
                                  <span className="text-zinc-400 italic">{lead.lastMessage}</span>
                                ) : lead.lastMessage.includes("Reaksi Cepat Story") ? (
                                  <span className="text-zinc-700">🔥 {lead.lastMessage}</span>
                                ) : (
                                  <span>
                                    {isOutboundLeadMessage(lead) && (
                                      <span className="font-bold text-zinc-900 mr-1">Anda:</span>
                                    )}
                                    <span>{lead.lastMessage}</span>
                                  </span>
                                )
                              ) : (
                                <span className="text-zinc-400 italic">Tidak ada pesan teks</span>
                              )}
                            </div>

                            {/* Line 2: Compact Direction + Relative Elapsed Time + Hour */}
                            <div className="flex items-center gap-1.5 text-[10.5px] font-mono text-zinc-400 truncate">
                              {isOutboundLeadMessage(lead) ? (
                                <span className="inline-flex items-center gap-1 text-blue-600 font-sans font-medium whitespace-nowrap shrink-0">
                                  <ArrowUpRight className="w-2.5 h-2.5 shrink-0" />
                                  <span>Dikirim</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-zinc-500 whitespace-nowrap shrink-0">
                                  <Clock className="w-2.5 h-2.5 text-zinc-400 shrink-0" />
                                  <span>Diterima</span>
                                </span>
                              )}
                              <span>·</span>
                              <span className="font-sans font-medium text-zinc-600 whitespace-nowrap shrink-0">
                                {formatRelativeTime(lead.lastContactAt || lead.firstContactAt)}
                              </span>
                              <span>·</span>
                              <span className="text-zinc-400 truncate">
                                {formatTimeOnly(lead.lastContactAt || lead.firstContactAt) ? `${formatTimeOnly(lead.lastContactAt || lead.firstContactAt)} WIB` : formatLocalDateTime(lead.lastContactAt || lead.firstContactAt)}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 3. Kolom Status Pipeline (Interactive Dropdown) */}
                        <td className="py-2.5 px-4 align-middle whitespace-nowrap">
                          <div className="relative inline-block w-[118px]">
                            <select
                              value={lead.status}
                              onChange={(e) =>
                                handleStatusChange(
                                  lead.id,
                                  e.target.value as LeadStatus,
                                )
                              }
                              className={`text-[11px] font-semibold rounded-lg pl-2 pr-5 py-1 border cursor-pointer focus:outline-none transition-colors appearance-none w-full shadow-2xs ${statusMeta.badgeClass}`}
                            >
                              <option value="NEW">Baru</option>
                              <option value="CONTACTED">Dihubungi</option>
                              <option value="QUALIFIED">Kualifikasi</option>
                              <option value="NEGOTIATION">Negosiasi</option>
                              <option value="CONVERTED">Deal / Won</option>
                              <option value="LOST">Lost / Batal</option>
                              <option value="SPAM">Spam</option>
                            </select>
                            <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] text-zinc-500">
                              ▼
                            </span>
                          </div>
                          {lostReason && lead.status === "LOST" && (
                            <div
                              className="text-[9.5px] text-zinc-500 mt-1 truncate max-w-[118px] flex items-center gap-0.5"
                              title={`Alasan Batal / Lost: ${lostReason}`}
                            >
                              <X className="w-2.5 h-2.5 text-red-500 shrink-0" />
                              <span className="truncate">{lostReason}</span>
                            </div>
                          )}
                        </td>

                        {/* 4. Kolom Nilai & Follow-up */}
                        <td className="py-2.5 px-4 align-middle whitespace-nowrap text-xs">
                          {Number(lead.dealValue) > 0 ? (
                            <div>
                              <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-[11px] shadow-2xs">
                                Rp {Number(lead.dealValue).toLocaleString("id-ID")}
                              </span>
                              {lead.nextFollowUpAt && (
                                <div className="text-[10px] text-zinc-400 mt-0.5 flex items-center gap-1 font-mono">
                                  <Calendar className="w-2.5 h-2.5" />
                                  <span>{new Date(lead.nextFollowUpAt).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span>
                                </div>
                              )}
                            </div>
                          ) : lead.nextFollowUpAt ? (
                            (() => {
                              const fDate = new Date(lead.nextFollowUpAt);
                              const now = new Date();
                              const isOverdue = fDate < now;
                              const isToday = fDate.toDateString() === now.toDateString();
                              return (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium shadow-2xs ${
                                    isOverdue
                                      ? "bg-red-50 text-red-700 border-red-200 font-semibold"
                                      : isToday
                                        ? "bg-amber-50 text-amber-700 border-amber-200 font-semibold"
                                        : "bg-zinc-100 text-zinc-600 border-zinc-200"
                                  }`}
                                >
                                  <Clock className="w-3 h-3" />
                                  {isOverdue ? "Lewat: " : isToday ? "Hari ini " : ""}
                                  {fDate.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
                                </span>
                              );
                            })()
                          ) : (
                            <span className="text-zinc-300 text-xs">-</span>
                          )}
                        </td>

                        {/* 5. Kolom Aksi */}
                        <td className="py-2.5 px-4 align-middle text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Quick Chat Link */}
                            <a
                              href={chatUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleOpenChat(lead)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-white transition-colors shadow-2xs cursor-pointer"
                              title={`Buka Chat di ${platMeta.name}`}
                            >
                              <span>Chat</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>

                            {/* Detail View */}
                            <button
                              type="button"
                              onClick={() => setSelectedLead(lead)}
                              className="px-2.5 py-1 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium transition-colors shadow-2xs cursor-pointer"
                              title="Buka Detail Prospek"
                            >
                              Detail
                            </button>

                            {/* Delete Lead */}
                            <button
                              type="button"
                              onClick={() => handleDeleteLead(lead.id)}
                              className="p-1 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              title="Hapus Lead"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

          {/* Bottom Table Pagination Footer (Sandwich Footer) */}
          {totalTableItems > 0 && (
            <LeadTablePaginationBar
              position="bottom"
              totalItems={totalTableItems}
              startIndex={tableStartIndex}
              endIndex={tableEndIndex}
              limit={tableLimit}
              setLimit={setTableLimit}
              currentPage={validTablePage}
              setCurrentPage={setTablePage}
              totalPages={totalTablePages}
              onNavigateTop={scrollToTableTop}
            />
          )}
        </div>
      )}
    </div>

      {/* Floating Action Bar untuk Bulk Selection (Pilar D) */}
      {selectedLeadIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-zinc-900 text-white rounded-2xl shadow-2xl border border-zinc-800 px-4 py-2.5 flex items-center gap-3 animate-in slide-in-from-bottom-5 duration-200 backdrop-blur-md">
          <div className="flex items-center gap-2 pr-3 border-r border-zinc-700/80 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{selectedLeadIds.size} Terpilih</span>
          </div>

          {/* Bulk Status Update Dropdown */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-zinc-400 hidden sm:inline">Ubah Status:</span>
            <select
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkStatusUpdate(e.target.value);
                  e.target.value = "";
                }
              }}
              disabled={isBulkUpdating}
              className="bg-zinc-800 text-white text-xs font-medium rounded-lg px-2.5 py-1.5 border border-zinc-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer disabled:opacity-50"
              defaultValue=""
            >
              <option value="" disabled>Pilih Status Pipeline ▾</option>
              <option value="CONTACTED">Telah Dihubungi (CONTACTED)</option>
              <option value="QUALIFIED">Kualifikasi Prospek (QUALIFIED)</option>
              <option value="PROPOSAL">Kirim Proposal (PROPOSAL)</option>
              <option value="NEGOTIATION">Tahap Negosiasi (NEGOTIATION)</option>
              <option value="CONVERTED">Deal Closing (CONVERTED)</option>
              <option value="LOST">Gagal / Dibatalkan (LOST)</option>
              <option value="SPAM">Tandai Spam (SPAM)</option>
            </select>
          </div>

          {/* Bulk Export CSV */}
          <button
            type="button"
            onClick={handleBulkExportCsv}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-medium border border-zinc-700 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Ekspor hanya prospek terpilih ke CSV"
          >
            <Download className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Ekspor CSV</span>
          </button>

          {/* Deselect All Button */}
          <button
            type="button"
            onClick={() => setSelectedLeadIds(new Set())}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Batal pilih semua"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Detail Modal & CRM Sales Activity Timeline */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-xs">
          <div className="bg-white w-full max-w-2xl rounded-2xl border border-zinc-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="p-5 border-b border-zinc-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg border border-zinc-200 bg-zinc-50">
                  {getPlatformMeta(selectedLead.platform).icon}
                </div>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm font-bold text-zinc-900">
                      {selectedLead.senderHandle ||
                        selectedLead.senderName ||
                        selectedLead.externalSenderId}
                    </h3>
                    {isHotLead(selectedLead) && (
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200 inline-flex items-center gap-0.5 shadow-2xs">
                        <Flame className="w-2.5 h-2.5 text-orange-600" />
                        <span>Hot Lead</span>
                      </span>
                    )}
                    {getLeadSlaMeta(selectedLead) && (
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] border inline-flex items-center gap-1 ${
                          getLeadSlaMeta(selectedLead)!.badgeClass
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            getLeadSlaMeta(selectedLead)!.dotClass
                          }`}
                        />
                        <span>{getLeadSlaMeta(selectedLead)!.fullText}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-500 mt-0.5 flex-wrap">
                    <span>{getPlatformMeta(selectedLead.platform).name}</span>
                    {selectedLead.recipientHandle && (
                      <>
                        <span>•</span>
                        <span
                          className="font-mono text-zinc-600 bg-zinc-100 px-1.5 py-0.5 rounded text-[10px] border border-zinc-200/60"
                          title={`Diterima di akun: ${selectedLead.recipientHandle}${selectedLead.recipientLabel ? ` (${selectedLead.recipientLabel})` : ""}`}
                        >
                          Akun Penerima: {selectedLead.recipientHandle}
                        </span>
                      </>
                    )}
                    {getProfileLink(selectedLead) && (
                      <>
                        <span>•</span>
                        <a
                          href={getProfileLink(selectedLead)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:text-blue-700 hover:underline inline-flex items-center gap-1 font-mono transition-colors"
                          title={`Kunjungi Profil Publik ${getPlatformMeta(selectedLead.platform).name}`}
                        >
                          <span>Lihat Profil</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </>
                    )}
                  </div>
                  {selectedLead.status === "LOST" &&
                    selectedLead.metadata?.lostReason && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md font-medium">
                        <X className="w-3.5 h-3.5 shrink-0 text-red-500" />
                        <span>
                          Alasan Batal: {selectedLead.metadata.lostReason}
                        </span>
                      </div>
                    )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto text-xs">
              {/* CARD 1 & 2: Percakapan & Balas Chat Langsung (Unified Conversation Thread & Quick Reply Console) */}
              <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-2xs">
                {/* Header Percakapan */}
                <div className="p-3.5 bg-zinc-50/90 border-b border-zinc-200 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-zinc-900 shrink-0" />
                    <span className="font-semibold text-zinc-900 text-xs">
                      Percakapan & Balas Chat Langsung
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                        selectedLeadHasInquiry
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          selectedLeadHasInquiry ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      {selectedLeadHasInquiry
                        ? `Konteks Prospek Tersimpan (${selectedLeadThread.length} pesan)`
                        : "Perlu Cek Riwayat Lengkap"}
                    </span>
                  </div>

                  {/* Policy & Status Badges */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedLead.platform === "instagram" || selectedLead.platform === "facebook" ? (
                      isWithin24Hours ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"
                          title="Pesan pelanggan diterima kurang dari 24 jam lalu. Pengiriman langsung via Meta API aktif."
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Jendela 24 Jam Meta Aktif (API Siap)
                        </span>
                      ) : !selectedLeadHasInquiry ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200"
                          title="Prospek belum membalas pesan outreach tim Anda. Disarankan gunakan tombol 'Buka Chat di Platform'."
                        >
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          Menunggu Balasan Prospek (Gunakan via App)
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200"
                          title="Lebih dari 24 jam sejak pesan pelanggan terakhir. Kebijakan Meta membatasi API langsung; disarankan gunakan tombol 'Buka Chat di Platform'."
                        >
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          Lewat 24 Jam Meta (Disarankan via App)
                        </span>
                      )
                    ) : selectedLead.platform === "whatsapp" ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        WhatsApp Direct Dispatch
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-600 border border-zinc-200">
                        Multi-Channel Dispatch
                      </span>
                    )}

                    {/* Platform Badge */}
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 text-zinc-700 border border-zinc-200">
                      <span className={selectedLeadPlatMeta?.textColor}>{selectedLeadPlatMeta?.icon}</span>
                      <span>{selectedLeadPlatMeta?.name}</span>
                    </span>
                  </div>
                </div>

                {/* Body: Thread Messages & Context Alert */}
                <div className="p-4 space-y-3.5 bg-zinc-50/40">
                  {/* Context Guard Banner: Muncul jika pertanyaan awal belum tersimpan di CRM */}
                  {!selectedLeadHasInquiry ? (
                    <div className="p-3 rounded-lg bg-amber-50/90 border border-amber-200 text-amber-900 space-y-2 shadow-2xs">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-xs text-amber-900">
                            Pertanyaan Awal Prospek Belum Tersimpan di CRM
                          </p>
                          <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                            Data lokal CRM mencatat pesan terakhir berasal dari akun tim Anda. Agar admin tidak kehilangan konteks pertanyaan atau kebutuhan awal customer sebelum membalas, silakan baca obrolan aslinya langsung di aplikasi resmi.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-1.5 border-t border-amber-200/70 flex-wrap">
                        <a
                          href={getChatLink(selectedLead)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium text-[11px] transition-colors cursor-pointer shadow-2xs"
                        >
                          <ExternalLink className="w-3 h-3 text-white" />
                          <span>Buka Riwayat Lengkap di {selectedLeadPlatMeta?.name} ↗</span>
                        </a>
                        <span className="text-[10px] text-amber-700">
                          Riwayat multi-pesan otomatis tersimpan utuh pada sinkronisasi pesan baru berikutnya.
                        </span>
                      </div>
                    </div>
                  ) : (
                    /* Blue Informational Banner jika pesan pembuka dikirim ke prospek (Outreach) */
                    selectedLeadInquiry.isOutreach && (
                      <div className="p-2.5 rounded-lg bg-blue-50/80 border border-blue-200 text-blue-900 flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <ArrowUpRight className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="text-[11px] font-medium text-blue-900">
                            Pesan pembuka dikirim oleh tim Anda ke {selectedLead.senderHandle || selectedLead.senderName}
                          </span>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-medium border border-blue-200">
                          Menunggu Respon Prospek
                        </span>
                      </div>
                    )
                  )}

                  {/* Thread Viewport */}
                  <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                    {/* Placeholder pesan customer jika belum tersimpan */}
                    {!selectedLeadHasInquiry && (
                      <div className="flex items-start gap-2.5 max-w-[85%]">
                        <div className="w-7 h-7 rounded-full bg-zinc-200 text-zinc-500 flex items-center justify-center shrink-0 text-[10px] font-medium border border-zinc-300">
                          {getInitials(selectedLead.senderHandle || selectedLead.senderName || "Prospek")}
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-dashed border-zinc-300 text-zinc-500 text-[11px] italic leading-relaxed">
                          Pertanyaan awal customer tidak terekam saat sinkronisasi awal. Klik tombol di atas untuk melihat riwayat obrolan di {selectedLeadPlatMeta?.name}.
                        </div>
                      </div>
                    )}

                    {/* Mapping Chronological Thread Messages */}
                    {selectedLeadThread.map((msg, idx) => {
                      const isOut = msg.direction === 'outbound' || msg.type === 'reply';
                      return (
                        <div
                          key={msg.id || idx}
                          className={`flex items-start gap-2.5 ${isOut ? 'justify-end' : 'justify-start'}`}
                        >
                          {!isOut && (
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[10px] font-semibold uppercase border ${getAvatarColor(
                                msg.author || selectedLead.senderHandle || "Prospek"
                              )}`}
                            >
                              {getInitials(msg.author || selectedLead.senderHandle)}
                            </div>
                          )}

                          <div className={`space-y-1 max-w-[82%] ${isOut ? 'items-end text-right' : 'items-start text-left'}`}>
                            <div className={`flex items-center gap-1.5 text-[10px] text-zinc-400 ${isOut ? 'justify-end' : 'justify-start'}`}>
                              {isOut ? (
                                <>
                                  <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 font-medium text-[9px]">
                                    {msg.apiSent ? 'via API' : 'Outreach Tim'}
                                  </span>
                                  <span>•</span>
                                  <span>{formatRelativeTime(msg.createdAt)}</span>
                                  <span>•</span>
                                  <span className="font-semibold text-zinc-800">Tim Anda</span>
                                </>
                              ) : (
                                <>
                                  <span className="font-semibold text-zinc-800">
                                    {msg.author || selectedLead.senderHandle || selectedLead.senderName || "Prospek"}
                                  </span>
                                  {selectedLead.senderHandle && (
                                    <span className="font-mono text-zinc-400">
                                      {selectedLead.senderHandle.startsWith('@') ? selectedLead.senderHandle : `@${selectedLead.senderHandle}`}
                                    </span>
                                  )}
                                  <span>•</span>
                                  <span>{formatRelativeTime(msg.createdAt)}</span>
                                </>
                              )}
                            </div>

                            <div
                              className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                                isOut
                                  ? 'bg-zinc-900 text-white border border-zinc-800 shadow-2xs rounded-tr-xs'
                                  : 'bg-white text-zinc-800 border border-zinc-200/90 shadow-2xs rounded-tl-xs'
                              }`}
                            >
                              {msg.text}
                            </div>

                            {isOut && (
                              <div className="flex items-center justify-end gap-1 text-[10px] text-zinc-400">
                                <ArrowUpRight className="w-3 h-3 text-blue-500" />
                                <span>Pesan Terkirim dari Akun Anda</span>
                              </div>
                            )}
                          </div>

                          {isOut && (
                            <div className="w-7 h-7 rounded-full bg-zinc-900 text-white flex items-center justify-center shrink-0 text-[10px] font-semibold border border-zinc-800">
                              T
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Reply Template Chips */}
                <div className="px-3.5 py-2 bg-zinc-50 border-t border-b border-zinc-200 flex items-center flex-wrap gap-1.5">
                  <span className="text-[10px] text-zinc-500 font-medium flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    Template Balas:
                  </span>
                  {QUICK_REPLY_TEMPLATES.map((tmpl) => (
                    <button
                      key={tmpl.label}
                      type="button"
                      onClick={() => setReplyMessage(tmpl.text)}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-white hover:bg-zinc-100 text-zinc-700 border border-zinc-200 transition-colors cursor-pointer shadow-2xs"
                    >
                      {tmpl.label}
                    </button>
                  ))}
                </div>

                {/* Composer Textarea & Action Buttons */}
                <div className="p-3.5 bg-white space-y-2.5">
                  <div className="relative">
                    <textarea
                      rows={2}
                      value={replyMessage}
                      onChange={(e) => setReplyMessage(e.target.value)}
                      placeholder={`Ketik balasan untuk ${
                        selectedLead.senderHandle ||
                        selectedLead.senderName ||
                        "prospek"
                      }...`}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 resize-none leading-relaxed"
                    />
                  </div>

                  {replyFeedback && (
                    <div
                      className={`p-2 rounded-lg text-xs flex items-center gap-2 ${
                        replyFeedback.type === "success"
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : replyFeedback.type === "error"
                          ? "bg-red-50 text-red-800 border border-red-200"
                          : "bg-blue-50 text-blue-800 border border-blue-200"
                      }`}
                    >
                      {replyFeedback.type === "success" ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : replyFeedback.type === "error" ? (
                        <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      )}
                      <span>{replyFeedback.message}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] text-zinc-400">
                      {replyMessage.length > 0
                        ? `${replyMessage.length} karakter`
                        : "Pilih template cepat di atas atau ketik langsung balasan"}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSendingReply || !replyMessage.trim()}
                        onClick={() => handleSendReply(false)}
                        className="px-3.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
                        title={`Buka aplikasi ${selectedLeadPlatMeta?.name || 'resmi'} dengan pesan otomatis terisi dan catat status kontak ke CRM`}
                      >
                        <ExternalLink className="w-3 h-3 text-zinc-300" />
                        <span>Kirim via App (Terisi Otomatis)</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSendingReply || !replyMessage.trim()}
                        onClick={() => handleSendReply(true)}
                        className="px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        title="Kirim pesan langsung ke inbox pelanggan menggunakan API integrasi"
                      >
                        <Send className="w-3 h-3 text-zinc-500" />
                        <span>
                          {isSendingReply ? "Mengirim..." : "Kirim Langsung (API)"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Status Pipeline & Status Baca */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block mb-1.5">
                    Status Pipeline
                  </label>
                  <select
                    value={selectedLead.status}
                    onChange={(e) =>
                      handleStatusChange(
                        selectedLead.id,
                        e.target.value as LeadStatus,
                      )
                    }
                    className="w-full text-xs font-medium rounded-lg px-3 py-2 border border-zinc-200 bg-white focus:outline-none focus:ring-1 focus:ring-zinc-900 cursor-pointer"
                  >
                    <option value="NEW">Baru</option>
                    <option value="CONTACTED">Sedang Dihubungi</option>
                    <option value="QUALIFIED">Terkualifikasi</option>
                    <option value="NEGOTIATION">Negosiasi / Proposal</option>
                    <option value="CONVERTED">Deal / Closing (Won)</option>
                    <option value="LOST">Lost (Gagal Closing)</option>
                    <option value="SPAM">Spam</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block mb-1.5">
                    Status Baca
                  </label>
                  <button
                    type="button"
                    onClick={() => handleToggleUnread(selectedLead)}
                    className={`w-full py-2 px-3 rounded-lg border text-xs font-medium transition-colors text-center cursor-pointer ${
                      selectedLead.unread
                        ? "bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100"
                        : "bg-zinc-100 border-zinc-200 text-zinc-700 hover:bg-zinc-200"
                    }`}
                  >
                    {selectedLead.unread ? "● Belum Dibaca" : "✓ Sudah Dibaca"}
                  </button>

                  {/* Native Read Status Synchronization Indicator */}
                  <div className="mt-1.5 text-[10px] flex items-center gap-1">
                    {selectedLead.metadata?.nativeReadSynced || selectedLead.metadata?.unreadCount === 0 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80">
                        <Smartphone className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                        <span className="truncate">Tersinkron: Terbaca di HP</span>
                      </span>
                    ) : typeof selectedLead.metadata?.unreadCount === "number" && selectedLead.metadata.unreadCount > 0 ? (
                      <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/80">
                        <Smartphone className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                        <span className="truncate">Belum dibuka di HP ({selectedLead.metadata.unreadCount})</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-zinc-500 bg-zinc-50 px-1.5 py-0.5 rounded border border-zinc-200/60">
                        <Smartphone className="w-2.5 h-2.5 text-zinc-400 shrink-0" />
                        <span className="truncate">Sinkron dua arah via Meta/WA</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* CRM Opportunity & Follow-up Scheduler Box */}
              <div className="p-4 rounded-xl bg-emerald-50/40 border border-emerald-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-semibold text-xs">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    <span>Peluang Transaksi & Jadwal Follow-up</span>
                  </div>
                  {selectedLead.nextFollowUpAt && (
                    <span className="text-[10px] text-zinc-500">
                      Tenggat:{" "}
                      {formatLocalDateTime(selectedLead.nextFollowUpAt)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-600 block mb-1">
                      Potensi Nilai Deal (Rp)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-medium text-xs">
                        Rp
                      </span>
                      <input
                        type="text"
                        value={formatRupiahDisplay(editDealValue)}
                        onChange={(e) =>
                          setEditDealValue(parseRupiahRaw(e.target.value))
                        }
                        placeholder="Contoh: 1.500.000"
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-zinc-600 block mb-1">
                      Jadwal Follow-up Berikutnya
                    </label>
                    <input
                      type="datetime-local"
                      value={editFollowUpDate}
                      onChange={(e) => setEditFollowUpDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={isSavingDetails}
                    onClick={() => handleSaveLeadCrmDetails(selectedLead.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs transition-colors disabled:opacity-60 cursor-pointer flex items-center gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {isSavingDetails
                        ? "Menyimpan..."
                        : "Simpan Nilai & Jadwal"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Internal Sales Notes & Activity Timeline */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-zinc-500" />
                    <span>
                      Catatan Aktivitas Penjualan (
                      {(() => {
                        if (!selectedLead.notes) return 0;
                        try {
                          const p = JSON.parse(selectedLead.notes);
                          return Array.isArray(p)
                            ? p.filter(
                                (n: any) =>
                                  n.type !== "reply" &&
                                  n.direction !== "inbound",
                              ).length
                            : 1;
                        } catch {
                          return 1;
                        }
                      })()}
                      )
                    </span>
                  </label>
                </div>

                {/* Quick Note Chips */}
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="text-[10px] text-zinc-400 font-medium flex items-center gap-1">
                    <Tag className="w-3 h-3" />
                    Template Cepat:
                  </span>
                  {QUICK_NOTE_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setNewNoteText((prev) =>
                          prev ? `${prev} • ${chip}` : chip,
                        )
                      }
                      className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border border-zinc-200/80 transition-colors cursor-pointer"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                {/* Add Note Form */}
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="Tulis catatan panggilan, negosiasi harga, atau klik salah satu template di atas..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs resize-none"
                  />
                  <button
                    type="button"
                    disabled={submittingNote || !newNoteText.trim()}
                    onClick={() => handleAddNote(selectedLead.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white font-medium text-xs hover:bg-zinc-800 disabled:opacity-50 transition-colors shrink-0 self-end cursor-pointer"
                  >
                    {submittingNote ? "Menyimpan..." : "Kirim"}
                  </button>
                </div>

                {/* Activity Log Chronological List */}
                <div className="space-y-2 max-h-48 overflow-y-auto mt-2">
                  {(() => {
                    let notesList: LeadNote[] = [];
                    if (selectedLead.notes) {
                      try {
                        const parsed = JSON.parse(selectedLead.notes);
                        if (Array.isArray(parsed)) {
                          notesList = parsed.filter(
                            (n: any) =>
                              n.type !== "reply" &&
                              n.direction !== "inbound",
                          );
                        } else {
                          notesList = [
                            {
                              id: "note_legacy",
                              author: "Catatan Awal",
                              text: String(selectedLead.notes),
                              createdAt: selectedLead.firstContactAt,
                            },
                          ];
                        }
                      } catch {
                        notesList = [
                          {
                            id: "note_raw",
                            author: "Catatan Awal",
                            text: String(selectedLead.notes),
                            createdAt: selectedLead.firstContactAt,
                          },
                        ];
                      }
                    }

                    if (notesList.length === 0) {
                      return (
                        <div className="p-3 text-center text-zinc-400 bg-zinc-50/50 rounded-lg border border-dashed border-zinc-200 text-[11px]">
                          Belum ada catatan aktivitas internal untuk prospek
                          ini.
                        </div>
                      );
                    }

                    return notesList.map((note, idx) => (
                      <div
                        key={note.id || idx}
                        className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200 text-zinc-800 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-zinc-400">
                          <span className="font-semibold text-zinc-700">
                            {note.author || "Tim Penjualan"}
                          </span>
                          <span>{formatLocalDateTime(note.createdAt)}</span>
                        </div>
                        <p className="text-xs whitespace-pre-wrap leading-relaxed">
                          {note.text}
                        </p>
                      </div>
                    ));
                  })()}
                </div>
              </div>

              {/* Metadata Info */}
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Sumber Atribusi:</span>
                  <span className="font-medium text-zinc-800">
                    {selectedLead.sourceAttribution || "Direct Inbound"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Kontak Pertama:</span>
                  <span className="font-medium text-zinc-800">
                    {formatLocalDateTime(selectedLead.firstContactAt)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Kontak Terakhir:</span>
                  <span className="font-medium text-zinc-800">
                    {formatLocalDateTime(selectedLead.lastContactAt)}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-zinc-200 bg-zinc-50/50 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleDeleteLead(selectedLead.id)}
                className="text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1.5 rounded transition-colors cursor-pointer"
              >
                Hapus Prospek
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-zinc-700 text-xs font-medium hover:bg-zinc-100 transition-colors cursor-pointer"
                >
                  Tutup
                </button>
                {getProfileLink(selectedLead) && (
                  <a
                    href={getProfileLink(selectedLead)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-700 text-xs font-medium hover:bg-zinc-50 flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    title={`Kunjungi Profil Publik ${getPlatformMeta(selectedLead.platform).name}`}
                  >
                    <User className="w-3.5 h-3.5 text-zinc-500" />
                    <span>Lihat Profil</span>
                    <ExternalLink className="w-3 h-3 text-zinc-400" />
                  </a>
                )}
                <a
                  href={getChatLink(selectedLead)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleOpenChat(selectedLead)}
                  className="px-4 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <span>Buka Chat di {selectedLeadPlatMeta?.name || "App"}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Prospek Manual */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-2xl border border-zinc-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-zinc-900">
                  Tambah Prospek Manual
                </h3>
                <p className="text-xs text-zinc-500">
                  Catat prospek dari telepon, walk-in, atau jalur kontak manual
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateManualLead}
              className="p-5 space-y-3.5 text-xs"
            >
              <div>
                <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                  Pilih Saluran Komunikasi{" "}
                  <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-6 gap-1.5">
                  {(
                    [
                      "whatsapp",
                      "instagram",
                      "tiktok",
                      "facebook",
                      "gmail",
                      "website",
                    ] as LeadPlatform[]
                  ).map((p) => {
                    const m = getPlatformMeta(p);
                    const isSel = addPlatform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setAddPlatform(p)}
                        className={`p-2 rounded-lg border text-center flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                          isSel
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-zinc-200 bg-white hover:bg-zinc-50"
                        }`}
                      >
                        {m.icon}
                        <span className="text-[10px] font-medium truncate max-w-full">
                          {m.name.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                  Nomor HP / Email / ID Pengirim{" "}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={addSenderId}
                  onChange={(e) => setAddSenderId(e.target.value)}
                  placeholder={
                    addPlatform === "whatsapp"
                      ? "6281234567890"
                      : addPlatform === "tiktok"
                        ? "@username TikTok / Nomor HP Iklan"
                        : addPlatform === "gmail"
                          ? "client@company.com"
                          : addPlatform === "website"
                            ? "Formulir Kontak Web / Email Prospek"
                            : "@username"
                  }
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                    Nama Kontak / Pengirim
                  </label>
                  <input
                    type="text"
                    value={addSenderName}
                    onChange={(e) => setAddSenderName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                    Handle / Perusahaan
                  </label>
                  <input
                    type="text"
                    value={addSenderHandle}
                    onChange={(e) => setAddSenderHandle(e.target.value)}
                    placeholder="@budis / PT Solusi Digital"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                  Pesan / Catatan Permintaan Awal
                </label>
                <textarea
                  rows={2}
                  value={addMessage}
                  onChange={(e) => setAddMessage(e.target.value)}
                  placeholder="Isi pesan awal, kebutuhan produk, atau pertanyaan prospek..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs resize-none"
                />
              </div>

              {/* Potensi Deal & Jadwal Follow Up */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                    Potensi Nilai Deal (Rp)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-medium text-xs">
                      Rp
                    </span>
                    <input
                      type="text"
                      value={formatRupiahDisplay(addDealValue)}
                      onChange={(e) =>
                        setAddDealValue(parseRupiahRaw(e.target.value))
                      }
                      placeholder="Contoh: 2.500.000"
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                    Jadwal Follow-up
                  </label>
                  <input
                    type="datetime-local"
                    value={addFollowUpDate}
                    onChange={(e) => setAddFollowUpDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                    Status Pipeline
                  </label>
                  <select
                    value={addStatus}
                    onChange={(e) => setAddStatus(e.target.value as LeadStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs cursor-pointer"
                  >
                    <option value="NEW">Baru</option>
                    <option value="CONTACTED">Sedang Dihubungi</option>
                    <option value="QUALIFIED">Terkualifikasi</option>
                    <option value="NEGOTIATION">Negosiasi / Proposal</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                    Sumber Atribusi
                  </label>
                  <input
                    type="text"
                    value={addAttribution}
                    onChange={(e) => setAddAttribution(e.target.value)}
                    placeholder="Walk-in / Event / Web"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-600 block mb-1">
                  Catatan Internal Awal Tim
                </label>
                <textarea
                  rows={2}
                  value={addNotes}
                  onChange={(e) => setAddNotes(e.target.value)}
                  placeholder="Catatan internal awal untuk tim sales mengenai prospek ini..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs resize-none"
                />
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-zinc-200 text-zinc-700 text-xs font-medium hover:bg-zinc-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingAdd}
                  className="px-4 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submittingAdd ? "Menyimpan..." : "Simpan Prospek"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lost Reason Confirmation Modal */}
      {pendingLostLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl border border-zinc-200 shadow-xl overflow-hidden p-5 space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center shrink-0">
                  <X className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-900">
                    Tandai Prospek Batal / Lost
                  </h3>
                  <p className="text-xs text-zinc-500 font-mono">
                    {pendingLostLead.senderHandle ||
                      pendingLostLead.senderName ||
                      pendingLostLead.externalSenderId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingLostLead(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body: Reason Selection Chips */}
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-700 block">
                Pilih alasan utama prospek ini batal:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_LOST_REASONS.map((reason) => {
                  const isSel = selectedLostReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedLostReason(reason)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer text-left ${
                        isSel
                          ? "bg-zinc-900 border-zinc-900 text-white font-semibold shadow-2xs"
                          : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>

              {/* Custom Note Input */}
              <div>
                <label className="text-[11px] font-medium text-zinc-500 block mb-1">
                  Catatan evaluasi tambahan (opsional):
                </label>
                <input
                  type="text"
                  value={customLostReason}
                  onChange={(e) => setCustomLostReason(e.target.value)}
                  placeholder="Contoh: Mengharapkan diskon 40%, budget tidak mencukupi"
                  className="w-full text-xs px-3 py-2 rounded-lg border border-zinc-200 bg-white focus:outline-none focus:ring-1 focus:ring-zinc-900 shadow-2xs"
                />
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setPendingLostLead(null)}
                className="px-3.5 py-1.5 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-medium transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!pendingLostLead) return;
                  setIsSubmittingLost(true);
                  const finalReason = customLostReason.trim()
                    ? `${selectedLostReason} - ${customLostReason.trim()}`
                    : selectedLostReason;
                  await handleStatusChange(
                    pendingLostLead.id,
                    "LOST",
                    finalReason,
                  );
                  setIsSubmittingLost(false);
                }}
                disabled={isSubmittingLost || !selectedLostReason}
                className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingLost ? "Menyimpan..." : "Konfirmasi Batal"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
