import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { sign, verify } from 'hono/jwt';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { composioRouter, parseDatePeriod } from './modules/composio/routes';
import { webhookRouter } from './modules/webhooks/routes';
import { mediaRouter } from './modules/media/routes';
import { handleSocialMediaSync } from './jobs/socialSyncJob';
import {
  bufferToHex,
  checkRateLimit,
  getJwtSecret,
  isLocalDevEnv,
  sanitizeInput,
  sha256Hex,
  timingSafeEqual,
  validateOwaspPassword,
} from './lib/security';
import { buildPasswordResetEmailContent, sendTransactionalEmail } from './modules/mail/service';

export type Bindings = {
  DB: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  JWT_SECRET?: string;
  COMPOSIO_API_KEY?: string;
  META_WEBHOOK_VERIFY_TOKEN?: string;
  META_APP_SECRET?: string;
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  ENVIRONMENT?: string;
};

export type Variables = {
  user?: {
    id: string;
    username: string;
    email: string;
  };
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// -------------------------------------------------------------
// Security & Utilities (Web Crypto PBKDF2 Password Hashing)
// -------------------------------------------------------------
const PBKDF2_ITERATIONS = 100000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function hexToBuffer(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    KEY_BYTES * 8
  );

  return `${bufferToHex(salt.buffer)}:${bufferToHex(derivedBits)}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [saltHex, originalHashHex] = parts;
    const salt = hexToBuffer(saltHex);

    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      KEY_BYTES * 8
    );

    const computedHashHex = bufferToHex(derivedBits);
    return timingSafeEqual(computedHashHex, originalHashHex);
  } catch {
    return false;
  }
}

// Anonymize IP address (GDPR / UU PDP compliance)
function anonymizeIp(ip: string | undefined | null): string {
  if (!ip) return '0.0.0.0';
  if (ip.includes('.')) {
    return ip.replace(/\.\d+$/, '.0');
  }
  if (ip.includes(':')) {
    const parts = ip.split(':');
    return parts.slice(0, 3).join(':') + '::';
  }
  return ip;
}

// Helper untuk mengekstrak hostname murni dari URL / Origin / Referer
function extractHostname(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const clean = input.trim();
    // Tambahkan protokol jika user hanya menginput "domain.com"
    const urlString = clean.startsWith('http://') || clean.startsWith('https://')
      ? clean
      : `https://${clean}`;
    const parsed = new URL(urlString);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

// Helper untuk memeriksa apakah origin diizinkan secara cerdas
function isOriginAllowed(originHeader: string | null, allowedOriginsJson: string | null | undefined): boolean {
  if (!originHeader) return true; // Beacon terkadang tidak mengirim origin tapi mengirim referer

  const incomingHost = extractHostname(originHeader);
  if (!incomingHost) return false;

  // 1. Selalu izinkan localhost, loopback, dan IP jaringan lokal privat (LAN/WiFi testing)
  if (
    incomingHost === 'localhost' ||
    incomingHost === '127.0.0.1' ||
    incomingHost.endsWith('.localhost') ||
    incomingHost.startsWith('192.168.') ||
    incomingHost.startsWith('10.') ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(incomingHost)
  ) {
    return true;
  }

  // 2. Cocokkan dengan whitelist domain project
  if (!allowedOriginsJson) return false;

  try {
    const list: string[] = JSON.parse(allowedOriginsJson);
    if (list.includes('*')) return true;

    return list.some((allowed) => {
      if (allowed === '*') return true;
      const allowedHost = extractHostname(allowed);
      if (!allowedHost) return false;

      // Izinkan host yang sama persis atau subdomain resmi
      if (
        incomingHost === allowedHost ||
        incomingHost.endsWith(`.${allowedHost}`)
      ) {
        return true;
      }

      // Dukung Vercel Preview Deployments (misal: projectname-xxx.vercel.app)
      if (allowedHost.endsWith('.vercel.app')) {
        const vercelPrefix = allowedHost.replace(/\.vercel\.app$/, '');
        if (incomingHost.endsWith('.vercel.app') && incomingHost.startsWith(vercelPrefix)) {
          return true;
        }
      }

      return false;
    });
  } catch {
    return false;
  }
}

// In-Memory Rate Limiters (Backed by namespaced shared checkRateLimit)
function isRateLimited(clientIp: string): boolean {
  return checkRateLimit('general', clientIp, 100, 60_000);
}

function isAuthRateLimited(clientIp: string): boolean {
  return checkRateLimit('auth', clientIp, 15, 60_000);
}

// Helper untuk memeriksa apakah origin terpercaya untuk request berkredensial (CORS Defense)
function isOriginTrusted(origin: string | null | undefined): boolean {
  if (!origin) return true;
  const host = extractHostname(origin);
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.localhost') ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.workers.dev')
  ) {
    return true;
  }
  return false;
}

// Helper validasi hak akses membaca analitik project (Owner, Member, atau Default Workspace)
async function hasProjectReadAccess(db: D1Database, projectId: string, userId?: string): Promise<boolean> {
  if (projectId === 'prj_default') return true;
  if (!userId) return false;
  const project: any = await db.prepare(`SELECT owner_id FROM projects WHERE id = ? LIMIT 1;`).bind(projectId).first();
  if (!project) return false;
  if (project.owner_id && project.owner_id === userId) return true;
  const member: any = await db.prepare(`SELECT role FROM project_members WHERE project_id = ? AND user_id = ? LIMIT 1;`).bind(projectId, userId).first();
  return !!member;
}

// Helper validasi hak akses administratif project (Strictly Project Owner, prj_default dilindungi)
async function hasProjectAdminAccess(db: D1Database, projectId: string, userId?: string): Promise<{ allowed: boolean; error?: string; status?: number }> {
  if (projectId === 'prj_default') {
    return { allowed: false, error: 'Forbidden: Proyek bawaan sistem (Default Workspace) dilindungi dan tidak dapat diubah atau dihapus.', status: 403 };
  }
  if (!userId) {
    return { allowed: false, error: 'Unauthorized: Sesi autentikasi tidak ditemukan. Silakan login terlebih dahulu.', status: 401 };
  }
  const project: any = await db.prepare(`SELECT owner_id FROM projects WHERE id = ? LIMIT 1;`).bind(projectId).first();
  if (!project) {
    return { allowed: false, error: 'Project tidak ditemukan.', status: 404 };
  }
  if (!project.owner_id || project.owner_id !== userId) {
    return { allowed: false, error: 'Forbidden: Hanya pemilik project yang memiliki wewenang untuk tindakan ini.', status: 403 };
  }
  return { allowed: true };
}

// Helper validasi hak akses memodifikasi data project/elemen (Owner atau Member dengan role 'editor')
async function hasProjectWriteAccess(db: D1Database, projectId: string, userId?: string): Promise<{ allowed: boolean; error?: string; status?: number }> {
  if (projectId === 'prj_default') {
    return { allowed: false, error: 'Forbidden: Elemen pada proyek bawaan sistem (Default Workspace) dilindungi dan tidak dapat diubah.', status: 403 };
  }
  if (!userId) {
    return { allowed: false, error: 'Unauthorized: Silakan login terlebih dahulu.', status: 401 };
  }
  const project: any = await db.prepare(`SELECT owner_id FROM projects WHERE id = ? LIMIT 1;`).bind(projectId).first();
  if (!project) {
    return { allowed: false, error: 'Project tidak ditemukan.', status: 404 };
  }
  if (project.owner_id && project.owner_id === userId) return { allowed: true };
  const member: any = await db.prepare(`SELECT role FROM project_members WHERE project_id = ? AND user_id = ? LIMIT 1;`).bind(projectId, userId).first();
  if (member && (member.role === 'editor' || member.role === 'owner')) {
    return { allowed: true };
  }
  return { allowed: false, error: 'Forbidden: Anda tidak memiliki wewenang untuk mengubah data project ini.', status: 403 };
}

// -------------------------------------------------------------
// Middleware: Global Security Headers (OWASP Defense)
// -------------------------------------------------------------
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), browsing-topics=()');
  if (c.req.url.startsWith('https://')) {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
});

// -------------------------------------------------------------
// Middleware: Payload Body Size Guard (Anti-DoS Protection)
// -------------------------------------------------------------
const MAX_PUBLIC_PAYLOAD_BYTES = 64 * 1024; // 64 KB untuk beacon, public lead, & auth
const MAX_STANDARD_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB untuk authenticated bulk payload

app.use('*', async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    const contentLength = parseInt(c.req.header('content-length') || '0', 10);
    const path = c.req.path;
    const isPublicIngest =
      path.startsWith('/api/track/click') ||
      path.startsWith('/api/track/leads') ||
      path.startsWith('/api/auth/');

    const limit = isPublicIngest ? MAX_PUBLIC_PAYLOAD_BYTES : MAX_STANDARD_PAYLOAD_BYTES;
    if (contentLength > limit) {
      return c.json(
        {
          success: false,
          error: `Payload Too Large: Ukuran payload melebihi batas aman (${limit / 1024} KB).`,
        },
        413
      );
    }
  }
  await next();
});

// -------------------------------------------------------------
// Middleware: CORS (Support Credentials for Cookies & Strict Isolation)
// -------------------------------------------------------------
app.use(
  '*',
  cors({
    origin: (origin, c) => {
      if (!origin) return '*';
      const path = c.req.path;
      // Ingestion beacon publik dan webhook pihak ketiga mengizinkan origin apa pun
      if (
        path.startsWith('/api/track/click') ||
        path.startsWith('/api/track/leads') ||
        path.startsWith('/api/webhooks/')
      ) {
        return origin;
      }
      // Rute sensitif & dashboard hanya mengizinkan origin aplikasi yang terpercaya
      if (isOriginTrusted(origin)) {
        return origin;
      }
      return null;
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'x-api-key',
      'x-project-id',
      'x-write-key',
      'x-requested-with',
    ],
  })
);

// -------------------------------------------------------------
// User Profile Schema Helper & Session Utilities
// -------------------------------------------------------------
let usersProfileColumnsEnsured = false;

async function ensureUsersProfileColumns(db: D1Database): Promise<void> {
  if (usersProfileColumnsEnsured) return;
  const statements = [
    `ALTER TABLE users ADD COLUMN job_title TEXT;`,
    `ALTER TABLE users ADD COLUMN avatar_color TEXT DEFAULT 'zinc';`,
    `ALTER TABLE users ADD COLUMN timezone TEXT DEFAULT 'Asia/Jakarta';`,
    `ALTER TABLE users ADD COLUMN preferences TEXT;`,
    `ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 1 NOT NULL;`,
    `ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0 NOT NULL;`,
    `ALTER TABLE users ADD COLUMN last_login_at TEXT;`,
    `ALTER TABLE users ADD COLUMN last_login_ip TEXT;`,
    `ALTER TABLE users ADD COLUMN updated_at TEXT;`,
  ];
  for (const sql of statements) {
    try {
      await db.prepare(sql).run();
    } catch {}
  }
  usersProfileColumnsEnsured = true;
}

export interface UserPreferences {
  defaultProjectId: string | null;
  defaultPeriod: '7d' | '30d' | '90d' | 'all';
  defaultLeadsView: 'kanban' | 'table';
  syncMode: 'realtime' | 'saver';
}

function parseUserPreferences(raw: unknown): UserPreferences {
  const defaults: UserPreferences = {
    defaultProjectId: null,
    defaultPeriod: '30d',
    defaultLeadsView: 'kanban',
    syncMode: 'realtime',
  };
  if (!raw || typeof raw !== 'string') return defaults;
  try {
    const parsed = JSON.parse(raw);
    return {
      defaultProjectId: typeof parsed.defaultProjectId === 'string' && parsed.defaultProjectId ? parsed.defaultProjectId : null,
      defaultPeriod: ['7d', '30d', '90d', 'all'].includes(parsed.defaultPeriod) ? parsed.defaultPeriod : '30d',
      defaultLeadsView: parsed.defaultLeadsView === 'table' ? 'table' : 'kanban',
      syncMode: parsed.syncMode === 'saver' ? 'saver' : 'realtime',
    };
  } catch {
    return defaults;
  }
}

function formatUserProfile(row: any) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    jobTitle: row.job_title || '',
    avatarColor: row.avatar_color || 'zinc',
    timezone: row.timezone || 'Asia/Jakarta',
    preferences: parseUserPreferences(row.preferences),
    emailVerified: Boolean(row.email_verified),
    lastLoginAt: row.last_login_at || null,
    lastLoginIp: row.last_login_ip || null,
    createdAt: row.created_at || null,
  };
}

async function issueUserSession(
  c: any,
  user: { id: string; username: string; email: string; name: string; token_version?: number },
  expirationSeconds = 24 * 60 * 60
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const token = await sign(
    {
      sub: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      tv: Number(user.token_version || 1),
      iat: now,
      exp: now + expirationSeconds,
    },
    getJwtSecret(c),
    'HS256'
  );

  const isHttps = c.req.url.startsWith('https://');
  setCookie(c, 'auth_token', token, {
    path: '/',
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    maxAge: expirationSeconds,
  });

  return token;
}

// -------------------------------------------------------------
// Auth Middleware: Check Cookie or Bearer Token + token_version
// -------------------------------------------------------------
async function extractCurrentUser(c: any): Promise<{ id: string; username: string; email: string } | null> {
  try {
    const token =
      getCookie(c, 'auth_token') ||
      c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;

    const payload = (await verify(token, getJwtSecret(c), 'HS256')) as any;
    if (!payload || !payload.sub) return null;

    // Validasi token_version di D1 agar Global Session Revocation & Account Deletion berlaku instan
    await ensureUsersProfileColumns(c.env.DB);
    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, username, email, token_version FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(payload.sub)
      .first();

    if (!dbUser) return null;
    if (Number(dbUser.token_version || 1) !== Number(payload.tv || 1)) {
      return null;
    }

    return {
      id: dbUser.id,
      username: dbUser.username,
      email: dbUser.email,
    };
  } catch {
    return null;
  }
}

async function authMiddleware(c: any, next: any) {
  const currentUser = await extractCurrentUser(c);
  if (!currentUser) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan, kedaluwarsa, atau telah dicabut' }, 401);
  }
  c.set('user', currentUser);
  await next();
}

// -------------------------------------------------------------
// Health Check Endpoint
// -------------------------------------------------------------
app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    engine: 'cloudflare-workers-d1',
    auth_enabled: true,
    timestamp: new Date().toISOString(),
  });
});

// -------------------------------------------------------------
// Composio v3 Social Media Engine Sub-Router
// -------------------------------------------------------------
app.route('/api/composio', composioRouter);

// -------------------------------------------------------------
// Omni-Channel Real-Time Webhook Engine (Meta, WhatsApp, Forms)
// -------------------------------------------------------------
app.route('/api/webhooks', webhookRouter);

// -------------------------------------------------------------
// Cloudflare R2 Permanent Media & Thumbnails Storage Engine
// -------------------------------------------------------------
app.route('/api/media', mediaRouter);

// -------------------------------------------------------------
// GET /tracker.js (Edge-Served Universal Tracker Script)
// -------------------------------------------------------------
app.get('/tracker.js', (c) => {
  const trackerScript = `(function () {
  'use strict';

  // Dapatkan referensi elemen <script> tracker saat ini secara presisi
  var currentScript =
    document.currentScript ||
    document.querySelector('script[data-project-id]') ||
    document.querySelector('script[src*="tracker.js"]') ||
    (function () {
      var scripts = document.getElementsByTagName('script');
      for (var i = scripts.length - 1; i >= 0; i--) {
        if (scripts[i].getAttribute('data-project-id') || (scripts[i].src && scripts[i].src.indexOf('tracker.js') !== -1)) {
          return scripts[i];
        }
      }
      return scripts[scripts.length - 1];
    })();

  if (!currentScript) return;

  // Baca konfigurasi dari atribut HTML script tag
  var projectId =
    currentScript.getAttribute('data-project-id') ||
    currentScript.getAttribute('data-website-id') ||
    'prj_default';
  var writeKey = currentScript.getAttribute('data-write-key') || 'pk_live_demo12345';
  
  // Endpoint backend default ke Cloudflare Workers
  var endpoint =
    currentScript.getAttribute('data-endpoint') ||
    'https://traffic-analytics-api.fireup-dist.workers.dev/api/track/click';

  // Opsi Smart Auto-Capture (Aktif secara default)
  var autoCaptureEnabled = currentScript.getAttribute('data-auto-capture') !== 'false';

  // Sesi unik browser & atribusi media sosial (Link-in-Bio / UTM)
  var STORAGE_KEY = 'cta_session_id';
  var ATTR_KEY = 'cta_attr_data';

  function getSessionId() {
    try {
      var sess = window.sessionStorage.getItem(STORAGE_KEY);
      if (!sess) {
        sess = 'sess_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now().toString(36);
        window.sessionStorage.setItem(STORAGE_KEY, sess);
      }
      return sess;
    } catch (e) {
      return 'sess_' + Date.now();
    }
  }

  function getAttribution() {
    try {
      var cached = window.sessionStorage.getItem(ATTR_KEY);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (e) {}

    var params = new URLSearchParams(window.location.search || '');
    var utmSource = (params.get('utm_source') || '').toLowerCase().trim();
    var utmMedium = (params.get('utm_medium') || '').toLowerCase().trim();
    var utmCampaign = (params.get('utm_campaign') || '').toLowerCase().trim();
    var ref = document.referrer || '';
    var refLower = ref.toLowerCase();

    var platform = null;
    if (utmSource === 'tiktok' || refLower.indexOf('tiktok.com') !== -1) {
      platform = 'tiktok';
    } else if (utmSource === 'instagram' || refLower.indexOf('instagram.com') !== -1 || refLower.indexOf('l.instagram.com') !== -1) {
      platform = 'instagram';
    } else if (utmSource === 'youtube' || refLower.indexOf('youtube.com') !== -1 || refLower.indexOf('youtu.be') !== -1) {
      platform = 'youtube';
    } else if (utmSource === 'facebook' || refLower.indexOf('facebook.com') !== -1 || refLower.indexOf('fb.com') !== -1) {
      platform = 'facebook';
    } else if (utmSource === 'twitter' || utmSource === 'x' || refLower.indexOf('twitter.com') !== -1 || refLower.indexOf('t.co') !== -1 || refLower.indexOf('x.com') !== -1) {
      platform = 'twitter';
    } else if (utmSource === 'threads' || refLower.indexOf('threads.net') !== -1) {
      platform = 'threads';
    } else if (utmSource) {
      platform = utmSource;
    }

    var attrData = {
      referrer: ref ? ref.substring(0, 500) : '',
      utmSource: utmSource ? utmSource.substring(0, 100) : '',
      utmMedium: utmMedium ? utmMedium.substring(0, 100) : '',
      utmCampaign: utmCampaign ? utmCampaign.substring(0, 100) : '',
      socialPlatform: platform,
    };

    try {
      window.sessionStorage.setItem(ATTR_KEY, JSON.stringify(attrData));
    } catch (e) {}

    return attrData;
  }

  // Cooldown debouncing untuk mencegah klik ganda tak disengaja
  var cooldownMap = {};
  var COOLDOWN_MS = 600;

  function sendTracking(elementId) {
    if (!elementId) return;

    var now = Date.now();
    if (cooldownMap[elementId] && now - cooldownMap[elementId] < COOLDOWN_MS) {
      return;
    }
    cooldownMap[elementId] = now;

    var attr = getAttribution();
    var payload = JSON.stringify({
      projectId: projectId,
      writeKey: writeKey,
      elementId: elementId,
      pagePath: window.location.pathname || '/',
      sessionId: getSessionId(),
      referrer: attr.referrer,
      utmSource: attr.utmSource,
      utmMedium: attr.utmMedium,
      utmCampaign: attr.utmCampaign,
      socialPlatform: attr.socialPlatform,
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        var blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(endpoint, blob)) {
          return;
        }
      } catch (err) {}
    }

    // Fallback keepalive fetch
    try {
      fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-project-id': projectId,
          'x-write-key': writeKey,
        },
        body: payload,
        keepalive: true,
      }).catch(function () {});
    } catch (err) {}
  }

  // Helper untuk mengubah string menjadi slug bersih dan ramah metrik
  function cleanSlug(text) {
    if (!text) return '';
    return text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 32);
  }

  // Logika Smart Auto-Capture: mendeteksi konteks produk dan aksi tombol secara otomatis
  function resolveAutoCaptureId(clickable) {
    if (!clickable || clickable.hasAttribute('data-track-ignore')) return null;

    // 1. Ekstrak aksi dari teks tombol / link
    var actionText = (clickable.innerText || clickable.textContent || '').trim();

    // 2. Jika tidak ada teks (misal tombol logo brand), cari tag <img> di dalamnya
    if (!actionText || actionText.length === 0) {
      var img = clickable.querySelector('img');
      if (img) {
        actionText = img.getAttribute('alt') || img.getAttribute('title') || '';
        if (actionText) {
          actionText = 'brand-' + actionText;
        }
      }
    }

    // 3. Cek atribut fallback seperti aria-label, title, atau tautan href (mailto / sosmed)
    if (!actionText) {
      actionText = clickable.getAttribute('aria-label') || clickable.getAttribute('title') || '';
    }
    if (!actionText && clickable.tagName === 'A') {
      var href = clickable.getAttribute('href') || '';
      if (href.startsWith('mailto:')) {
        actionText = 'email';
      } else if (href.includes('instagram.com')) {
        actionText = 'instagram';
      } else if (href.includes('wa.me') || href.includes('whatsapp.com')) {
        actionText = 'whatsapp';
      } else if (href.includes('github.com')) {
        actionText = 'github';
      } else if (href.includes('linkedin.com')) {
        actionText = 'linkedin';
      }
    }

    // 4. Ekstrak konteks produk / item terdekat (misal kartu mobil)
    var contextText = '';
    var cardContainer = clickable.closest('[class*="card"], [class*="item"], [class*="product"], article, li');
    if (cardContainer) {
      // Cari elemen judul produk atau model mobil (h1-h4 atau kelas bertuliskan title/model/name)
      var heading = cardContainer.querySelector('h1, h2, h3, h4, [class*="model"], [class*="title"], [class*="name"]');
      if (heading && heading !== clickable && !heading.contains(clickable)) {
        contextText = (heading.innerText || heading.textContent || '').trim();
      }
    }

    var actionSlug = cleanSlug(actionText);
    var contextSlug = cleanSlug(contextText);

    if (contextSlug && actionSlug) {
      // Contoh: "812" + "explore" -> "812-explore"
      return contextSlug + '-' + actionSlug;
    } else if (contextSlug) {
      return contextSlug;
    } else if (actionSlug) {
      return actionSlug.startsWith('btn-') ? actionSlug : 'btn-' + actionSlug;
    }

    return null;
  }

  // Global Event Delegation listener
  document.addEventListener(
    'click',
    function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== 'function') return;

      // 1. Prioritas Utama: Elemen dengan atribut eksplisit data-track-cta
      var explicitCta = target.closest('[data-track-cta]');
      if (explicitCta) {
        var explicitId = explicitCta.getAttribute('data-track-cta');
        if (explicitId && explicitId.trim()) {
          sendTracking(explicitId.trim());
          return;
        }
      }

      // 2. Solusi 1: Smart Auto-Capture (jika tidak ada data-track-cta)
      if (autoCaptureEnabled) {
        var clickable = target.closest('button, a, input[type="submit"], input[type="button"], [role="button"]');
        if (clickable) {
          var autoId = resolveAutoCaptureId(clickable);
          if (autoId) {
            sendTracking(autoId);
          }
        }
      }
    },
    true
  );

  // Auto-Track Link-in-Bio Landing: otomatis rekam 1 klik saat tautan bio dibuka
  try {
    var initialAttr = getAttribution();
    if (initialAttr && initialAttr.utmCampaign) {
      var landingKey = 'tracked_bio_visit_' + initialAttr.utmCampaign;
      if (!window.sessionStorage.getItem(landingKey)) {
        window.sessionStorage.setItem(landingKey, 'true');
        sendTracking('tautan-bio-' + (initialAttr.socialPlatform || 'sosial'));
      }
    }
  } catch (errLanding) {}

  // Ekspos fungsi kustom jika user ingin tracking manual via JS: window.clickTracker.track('nama_event')
  window.clickTracker = {
    track: function (elementId) {
      sendTracking(elementId);
    },
  };
})();`;

  c.header('Content-Type', 'application/javascript; charset=utf-8');
  c.header('Cache-Control', 'public, max-age=1800, s-maxage=3600');
  c.header('Access-Control-Allow-Origin', '*');
  return c.body(trackerScript);
});

// -------------------------------------------------------------
// Auth Routes: Register, Login, Logout, Me
// -------------------------------------------------------------

// POST /api/auth/register
app.post('/api/auth/register', async (c) => {
  try {
    const rawIp =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    if (isAuthRateLimited(rawIp)) {
      return c.json(
        { success: false, error: 'Terlalu banyak percobaan registrasi dari perangkat ini. Silakan tunggu 1 menit.' },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');

    // 1. Validasi Input
    if (!name || name.length < 2) {
      return c.json({ success: false, error: 'Nama lengkap minimal 2 karakter' }, 400);
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return c.json({ success: false, error: 'Format alamat email tidak valid' }, 400);
    }

    const usernameRegex = /^[a-zA-Z0-9_]{3,30}$/;
    if (!username || !usernameRegex.test(username)) {
      return c.json(
        {
          success: false,
          error: 'Username harus alfanumerik (huruf, angka, garis bawah) 3-30 karakter',
        },
        400
      );
    }

    const passwordError = validateOwaspPassword(password);
    if (passwordError) {
      return c.json({ success: false, error: passwordError }, 400);
    }

    // 2. Cek duplikasi email atau username
    const existing = await c.env.DB.prepare(
      `SELECT id, email, username FROM users WHERE email = ? OR username = ? LIMIT 1;`
    )
      .bind(email, username)
      .first<any>();

    if (existing) {
      if (existing.email === email) {
        return c.json({ success: false, error: 'Alamat email sudah terdaftar' }, 409);
      }
      return c.json({ success: false, error: 'Username sudah digunakan orang lain' }, 409);
    }

    // 3. Hash Password dengan Web Crypto PBKDF2
    const passwordHash = await hashPassword(password);
    const userId = `usr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;

    await ensureUsersProfileColumns(c.env.DB);
    const maskedIp = anonymizeIp(rawIp);

    await c.env.DB.prepare(
      `INSERT INTO users (id, name, email, username, password_hash, token_version, last_login_at, last_login_ip, created_at)
       VALUES (?, ?, ?, ?, ?, 1, datetime('now'), ?, datetime('now'));`
    )
      .bind(userId, name, email, username, passwordHash, maskedIp)
      .run();

    // 3b. Buat 3 Backup Recovery Codes sekali pakai (aman di-hash SHA-256)
    let recoveryCodes: string[] = [];
    try {
      await ensureRecoveryCodesTable(c.env.DB);
      recoveryCodes = await generateRecoveryCodesForUser(c.env.DB, userId);
    } catch (rcErr: any) {
      console.warn('[Register Recovery Codes Notice]', rcErr?.message);
    }

    // 4. Terbitkan Token Sesi Otomatis (Auto-Login untuk Onboarding Tanpa Friksi)
    const token = await issueUserSession(
      c,
      { id: userId, username, email, name, token_version: 1 },
      24 * 60 * 60
    );

    return c.json(
      {
        success: true,
        message: 'Registrasi berhasil. Selamat datang di Firenalytics!',
        token,
        recoveryCodes,
        data: {
          id: userId,
          name,
          email,
          username,
          avatarColor: 'zinc',
          timezone: 'Asia/Jakarta',
          preferences: parseUserPreferences(null),
          emailVerified: false,
        },
      },
      201
    );
  } catch (error: any) {
    console.error('[Register Error]', error.message);
    return c.json({ success: false, error: 'Gagal melakukan registrasi' }, 500);
  }
});

// POST /api/auth/login
app.post('/api/auth/login', async (c) => {
  try {
    const rawIp =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    if (isAuthRateLimited(rawIp)) {
      return c.json(
        { success: false, error: 'Terlalu banyak percobaan masuk dari perangkat ini. Silakan tunggu 1 menit sebelum mencoba lagi.' },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const identifier = String(body.identifier || body.username || body.email || '')
      .trim()
      .toLowerCase();
    const password = String(body.password || '');
    const rememberMe = Boolean(body.rememberMe);

    if (!identifier || !password) {
      return c.json(
        { success: false, error: 'Email/username dan kata sandi wajib diisi' },
        400
      );
    }

    await ensureUsersProfileColumns(c.env.DB);

    // Cari user berdasarkan email ATAU username
    const user = await c.env.DB.prepare(
      `SELECT id, name, email, username, password_hash, job_title, avatar_color, timezone, preferences, token_version, email_verified, created_at
       FROM users WHERE email = ? OR username = ? LIMIT 1;`
    )
      .bind(identifier, identifier)
      .first<any>();

    const GENERIC_ERROR = 'Email/username atau kata sandi tidak valid';

    if (!user || !user.password_hash) {
      return c.json({ success: false, error: GENERIC_ERROR }, 401);
    }

    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      return c.json({ success: false, error: GENERIC_ERROR }, 401);
    }

    // Catat jejak login terakhir dengan IP tersamarkan (UU PDP compliant)
    const maskedIp = anonymizeIp(rawIp);
    await c.env.DB.prepare(
      `UPDATE users SET last_login_at = datetime('now'), last_login_ip = ? WHERE id = ?;`
    )
      .bind(maskedIp, user.id)
      .run()
      .catch(() => {});

    // Masa berlaku token: 30 hari jika Remember Me, 1 hari jika standar
    const expirationSeconds = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60;
    const token = await issueUserSession(c, user, expirationSeconds);

    return c.json({
      success: true,
      message: 'Login berhasil',
      token,
      data: formatUserProfile({ ...user, last_login_at: new Date().toISOString(), last_login_ip: maskedIp }),
    });
  } catch (error: any) {
    console.error('[Login Error]', error.message);
    return c.json({ success: false, error: 'Gagal melakukan login' }, 500);
  }
});

// POST /api/auth/logout
app.post('/api/auth/logout', (c) => {
  deleteCookie(c, 'auth_token', {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
  });
  return c.json({ success: true, message: 'Berhasil keluar (logout)' });
});

// GET /api/auth/me (Profil lengkap real-time dari D1 + ringkasan akses workspace)
app.get('/api/auth/me', authMiddleware, async (c) => {
  try {
    const authUser = c.get('user');
    if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    await ensureUsersProfileColumns(c.env.DB);
    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, name, email, username, job_title, avatar_color, timezone, preferences, email_verified, last_login_at, last_login_ip, created_at
       FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(authUser.id)
      .first();

    if (!dbUser) {
      return c.json({ success: false, error: 'Akun tidak ditemukan' }, 404);
    }

    const { results: workspaceRows } = await c.env.DB.prepare(`
      SELECT p.id, p.name, p.is_active,
        CASE
          WHEN p.owner_id = ? THEN 'owner'
          ELSE COALESCE(pm.role, 'viewer')
        END AS role
      FROM projects p
      LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = ?
      WHERE p.owner_id = ? OR pm.user_id = ? OR p.id = 'prj_default'
      ORDER BY p.created_at ASC;
    `)
      .bind(authUser.id, authUser.id, authUser.id, authUser.id)
      .all<any>()
      .catch(() => ({ results: [] }));

    return c.json({
      success: true,
      data: {
        ...formatUserProfile(dbUser),
        workspaces: (workspaceRows || []).map((w: any) => ({
          id: w.id,
          name: w.name,
          role: w.role,
          isActive: Boolean(w.is_active),
        })),
      },
    });
  } catch (err: any) {
    console.error('[Auth Me Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat profil pengguna' }, 500);
  }
});

// PATCH /api/auth/profile (Perbarui identitas profil user)
app.patch('/api/auth/profile', authMiddleware, async (c) => {
  try {
    const authUser = c.get('user');
    if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    await ensureUsersProfileColumns(c.env.DB);
    const body = await c.req.json().catch(() => ({}));

    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, name, email, username, password_hash, job_title, avatar_color, timezone, preferences, token_version, email_verified, last_login_at, last_login_ip, created_at
       FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(authUser.id)
      .first();

    if (!dbUser) return c.json({ success: false, error: 'Akun tidak ditemukan' }, 404);

    const newName = body.name !== undefined ? sanitizeInput(body.name, 100) : dbUser.name;
    const newJobTitle = body.jobTitle !== undefined ? sanitizeInput(body.jobTitle, 80) : (dbUser.job_title || '');
    const allowedColors = ['zinc', 'indigo', 'emerald', 'amber', 'rose', 'sky'];
    const newAvatarColor =
      body.avatarColor !== undefined && allowedColors.includes(String(body.avatarColor))
        ? String(body.avatarColor)
        : dbUser.avatar_color || 'zinc';
    const newTimezone =
      body.timezone !== undefined ? sanitizeInput(body.timezone, 60) || 'Asia/Jakarta' : dbUser.timezone || 'Asia/Jakarta';

    if (!newName || newName.length < 2) {
      return c.json({ success: false, error: 'Nama lengkap minimal 2 karakter' }, 400);
    }

    const requestedEmail =
      body.email !== undefined ? sanitizeInput(body.email, 120).toLowerCase() : dbUser.email;
    const requestedUsername =
      body.username !== undefined ? sanitizeInput(body.username, 30).toLowerCase() : dbUser.username;

    const emailChanged = requestedEmail !== dbUser.email;
    const usernameChanged = requestedUsername !== dbUser.username;

    if (emailChanged || usernameChanged) {
      const currentPassword = String(body.currentPassword || '');
      if (!currentPassword || !(await verifyPassword(currentPassword, dbUser.password_hash))) {
        return c.json(
          { success: false, error: 'Konfirmasi kata sandi saat ini wajib valid untuk mengubah email atau username.' },
          401
        );
      }

      if (emailChanged && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)) {
        return c.json({ success: false, error: 'Format alamat email tidak valid' }, 400);
      }
      if (usernameChanged && !/^[a-zA-Z0-9_]{3,30}$/.test(requestedUsername)) {
        return c.json({ success: false, error: 'Username harus alfanumerik (3-30 karakter)' }, 400);
      }

      const conflict = await c.env.DB.prepare(
        `SELECT id, email, username FROM users WHERE (email = ? OR username = ?) AND id != ? LIMIT 1;`
      )
        .bind(requestedEmail, requestedUsername, authUser.id)
        .first<any>();

      if (conflict) {
        return c.json(
          {
            success: false,
            error: conflict.email === requestedEmail ? 'Email sudah digunakan akun lain' : 'Username sudah digunakan akun lain',
          },
          409
        );
      }
    }

    const emailVerifiedVal = emailChanged ? 0 : Number(dbUser.email_verified || 0);

    await c.env.DB.prepare(`
      UPDATE users
      SET name = ?, email = ?, username = ?, job_title = ?, avatar_color = ?, timezone = ?, email_verified = ?, updated_at = datetime('now')
      WHERE id = ?;
    `)
      .bind(newName, requestedEmail, requestedUsername, newJobTitle, newAvatarColor, newTimezone, emailVerifiedVal, authUser.id)
      .run();

    const updatedUserRow = {
      ...dbUser,
      name: newName,
      email: requestedEmail,
      username: requestedUsername,
      job_title: newJobTitle,
      avatar_color: newAvatarColor,
      timezone: newTimezone,
      email_verified: emailVerifiedVal,
    };

    // Terbitkan ulang token JWT agar klaim nama/username/email di sesi tetap sinkron
    const token = await issueUserSession(c, updatedUserRow, 24 * 60 * 60);

    return c.json({
      success: true,
      message: 'Profil akun berhasil diperbarui.',
      token,
      data: formatUserProfile(updatedUserRow),
    });
  } catch (err: any) {
    console.error('[Profile Update Error]', err.message);
    return c.json({ success: false, error: 'Gagal memperbarui profil akun' }, 500);
  }
});

// PATCH /api/auth/preferences (Simpan preferensi alur kerja analitik & CRM user)
app.patch('/api/auth/preferences', authMiddleware, async (c) => {
  try {
    const authUser = c.get('user');
    if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    await ensureUsersProfileColumns(c.env.DB);
    const body = await c.req.json().catch(() => ({}));

    const sanitizedPrefs: UserPreferences = {
      defaultProjectId:
        typeof body.defaultProjectId === 'string' && body.defaultProjectId.trim()
          ? sanitizeInput(body.defaultProjectId, 80)
          : null,
      defaultPeriod: ['7d', '30d', '90d', 'all'].includes(body.defaultPeriod) ? body.defaultPeriod : '30d',
      defaultLeadsView: body.defaultLeadsView === 'table' ? 'table' : 'kanban',
      syncMode: body.syncMode === 'saver' ? 'saver' : 'realtime',
    };

    await c.env.DB.prepare(`
      UPDATE users SET preferences = ?, updated_at = datetime('now') WHERE id = ?;
    `)
      .bind(JSON.stringify(sanitizedPrefs), authUser.id)
      .run();

    return c.json({
      success: true,
      message: 'Preferensi kerja berhasil disimpan.',
      data: sanitizedPrefs,
    });
  } catch (err: any) {
    console.error('[Preferences Update Error]', err.message);
    return c.json({ success: false, error: 'Gagal menyimpan preferensi' }, 500);
  }
});

// POST /api/auth/revoke-sessions (Putus semua sesi aktif di perangkat lain via token_version)
app.post('/api/auth/revoke-sessions', authMiddleware, async (c) => {
  try {
    const authUser = c.get('user');
    if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    await ensureUsersProfileColumns(c.env.DB);

    await c.env.DB.prepare(
      `UPDATE users SET token_version = COALESCE(token_version, 1) + 1, updated_at = datetime('now') WHERE id = ?;`
    )
      .bind(authUser.id)
      .run();

    const updatedUser: any = await c.env.DB.prepare(
      `SELECT id, name, email, username, token_version FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(authUser.id)
      .first();

    if (!updatedUser) return c.json({ success: false, error: 'Akun tidak ditemukan' }, 404);

    // Terbitkan ulang token baru khusus untuk sesi perangkat saat ini
    const newToken = await issueUserSession(c, updatedUser, 24 * 60 * 60);

    return c.json({
      success: true,
      message: 'Seluruh sesi login di perangkat lain telah diputus secara instan.',
      token: newToken,
    });
  } catch (err: any) {
    console.error('[Revoke Sessions Error]', err.message);
    return c.json({ success: false, error: 'Gagal memutus sesi perangkat lain' }, 500);
  }
});

// GET /api/auth/export-data (UU PDP / GDPR Right to Data Portability)
app.get('/api/auth/export-data', authMiddleware, async (c) => {
  try {
    const authUser = c.get('user');
    if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    await ensureUsersProfileColumns(c.env.DB);
    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, name, email, username, job_title, avatar_color, timezone, preferences, email_verified, last_login_at, last_login_ip, created_at, updated_at
       FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(authUser.id)
      .first();

    if (!dbUser) return c.json({ success: false, error: 'Akun tidak ditemukan' }, 404);

    const { results: ownedProjects } = await c.env.DB.prepare(
      `SELECT id, name, allowed_origins, is_active, created_at FROM projects WHERE owner_id = ?;`
    )
      .bind(authUser.id)
      .all<any>()
      .catch(() => ({ results: [] }));

    const { results: memberProjects } = await c.env.DB.prepare(
      `SELECT p.id, p.name, pm.role, pm.created_at AS joined_at
       FROM project_members pm JOIN projects p ON p.id = pm.project_id
       WHERE pm.user_id = ?;`
    )
      .bind(authUser.id)
      .all<any>()
      .catch(() => ({ results: [] }));

    return c.json({
      exportedAt: new Date().toISOString(),
      compliance: 'UU PDP No. 27/2022 & GDPR Art. 20 Data Portability Export',
      account: formatUserProfile(dbUser),
      ownedWorkspaces: ownedProjects || [],
      memberWorkspaces: memberProjects || [],
    });
  } catch (err: any) {
    console.error('[Export Data Error]', err.message);
    return c.json({ success: false, error: 'Gagal mengekspor data akun' }, 500);
  }
});

// DELETE /api/auth/account (UU PDP / GDPR Right to Erasure dengan Guardrail Tim)
app.delete('/api/auth/account', authMiddleware, async (c) => {
  try {
    const authUser = c.get('user');
    if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const body = await c.req.json().catch(() => ({}));
    const confirmUsername = sanitizeInput(body.confirmUsername || '', 60).toLowerCase();
    const currentPassword = String(body.currentPassword || '');

    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, username, password_hash FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(authUser.id)
      .first();

    if (!dbUser) return c.json({ success: false, error: 'Akun tidak ditemukan' }, 404);

    if (confirmUsername !== String(dbUser.username).toLowerCase()) {
      return c.json({ success: false, error: 'Konfirmasi username tidak cocok.' }, 400);
    }

    if (!currentPassword || !(await verifyPassword(currentPassword, dbUser.password_hash))) {
      return c.json({ success: false, error: 'Kata sandi saat ini tidak valid.' }, 401);
    }

    // Proteksi Bisnis: Tolak hapus akun jika masih menjadi Owner workspace yang memiliki anggota tim lain
    const sharedOwnedWorkspace: any = await c.env.DB.prepare(`
      SELECT p.id, p.name
      FROM projects p
      JOIN project_members pm ON p.id = pm.project_id
      WHERE p.owner_id = ? AND pm.user_id != ?
      LIMIT 1;
    `)
      .bind(authUser.id, authUser.id)
      .first()
      .catch(() => null);

    if (sharedOwnedWorkspace) {
      return c.json(
        {
          success: false,
          error: `Workspace "${sharedOwnedWorkspace.name}" masih memiliki anggota tim aktif. Hapus anggota tim atau bersihkan workspace tersebut di Manajemen Proyek sebelum menghapus akun.`,
        },
        409
      );
    }

    await c.env.DB.prepare(`DELETE FROM users WHERE id = ?;`).bind(authUser.id).run();

    deleteCookie(c, 'auth_token', {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    });

    return c.json({
      success: true,
      message: 'Akun dan seluruh data personal Anda telah dihapus secara permanen.',
    });
  } catch (err: any) {
    console.error('[Delete Account Error]', err.message);
    return c.json({ success: false, error: 'Gagal menghapus akun' }, 500);
  }
});

// -------------------------------------------------------------
// Account Recovery & Password Reset Engine (Self-Service)
// -------------------------------------------------------------
async function ensurePasswordResetsTable(db: D1Database): Promise<void> {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0 NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `).run();
}

async function ensureRecoveryCodesTable(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS user_recovery_codes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        used INTEGER DEFAULT 0 NOT NULL,
        used_at TEXT,
        created_at TEXT DEFAULT (datetime('now')) NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_recovery_codes_user ON user_recovery_codes (user_id, used);`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_recovery_codes_hash ON user_recovery_codes (code_hash);`),
  ]);
}

function normalizeRecoveryCode(rawCode: string): string {
  return rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function generateRecoveryCodesForUser(db: D1Database, userId: string): Promise<string[]> {
  // Hanguskan seluruh kode lama yang belum terpakai
  await db.prepare(`UPDATE user_recovery_codes SET used = 1, used_at = datetime('now') WHERE user_id = ? AND used = 0;`)
    .bind(userId)
    .run();

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plainCodes: string[] = [];
  const insertStatements: any[] = [];

  for (let i = 0; i < 3; i++) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    let chars = '';
    for (let j = 0; j < 12; j++) {
      chars += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `FA-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
    const codeHash = await sha256Hex(normalizeRecoveryCode(formatted));
    const codeId = `rc_${Date.now().toString(36)}_${i}_${Math.random().toString(36).substring(2, 6)}`;

    plainCodes.push(formatted);
    insertStatements.push(
      db.prepare(
        `INSERT INTO user_recovery_codes (id, user_id, code_hash, used, created_at)
         VALUES (?, ?, ?, 0, datetime('now'));`
      ).bind(codeId, userId, codeHash)
    );
  }

  await db.batch(insertStatements);
  return plainCodes;
}

// POST /api/auth/forgot-password (Ajukan tautan pemulihan kata sandi)
app.post('/api/auth/forgot-password', async (c) => {
  try {
    const rawIp =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    if (isAuthRateLimited(rawIp)) {
      return c.json(
        { success: false, error: 'Terlalu banyak permintaan pemulihan akun dari perangkat ini. Silakan tunggu 1 menit.' },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const identifier = sanitizeInput(body.identifier || body.email || body.username || '', 120).toLowerCase();

    if (!identifier) {
      return c.json({ success: false, error: 'Alamat email atau username wajib diisi' }, 400);
    }

    await ensurePasswordResetsTable(c.env.DB);

    const user: any = await c.env.DB.prepare(
      `SELECT id, name, email, username FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1;`
    )
      .bind(identifier, identifier)
      .first();

    // Anti-User Enumeration: Respons identik terlepas dari ada/tidaknya akun
    const GENERIC_SUCCESS_MESSAGE =
      'Jika akun dengan email/username tersebut terdaftar di sistem kami, instruksi pemulihan kata sandi telah dikirimkan ke email terkait.';

    if (!user) {
      return c.json({ success: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    // Buat token acak berkekuatan 32 byte
    const rawBytes = crypto.getRandomValues(new Uint8Array(32));
    const rawToken = bufferToHex(rawBytes.buffer);
    const tokenHash = await sha256Hex(rawToken);

    const resetId = `reset_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // Berlaku 15 menit

    // Hanguskan token lama yang belum terpakai untuk akun ini
    await c.env.DB.prepare(`UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0;`).bind(user.id).run();

    // Simpan token reset baru ter-hash
    await c.env.DB.prepare(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at)
       VALUES (?, ?, ?, ?, 0, datetime('now'));`
    )
      .bind(resetId, user.id, tokenHash, expiresAt)
      .run();

    const originHeader = c.req.header('origin');
    const origin = originHeader && originHeader.startsWith('http') ? originHeader : 'https://firenalytics.vercel.app';
    const resetUrl = `${origin}/reset-password?token=${rawToken}`;

    const hasEmailProvider = Boolean(
      (c.env.RESEND_API_KEY && c.env.RESEND_API_KEY.trim()) ||
      (c.env.BREVO_API_KEY && c.env.BREVO_API_KEY.trim())
    );

    if (hasEmailProvider) {
      const emailPayload = buildPasswordResetEmailContent(user.username, resetUrl);
      const sendTask = sendTransactionalEmail(c.env, {
        to: user.email,
        toName: user.name,
        ...emailPayload,
      }).then((res) => {
        if (!res.sent) {
          console.warn(`[Password Recovery] Pengiriman via ${res.provider} gagal: ${res.error}`);
        }
      });

      if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
        c.executionCtx.waitUntil(sendTask);
      } else {
        await sendTask;
      }

      return c.json({
        success: true,
        message: GENERIC_SUCCESS_MESSAGE,
        emailDispatched: true,
      });
    }

    // Hanya pada development lokal (localhost/127.0.0.1) dan tanpa email provider:
    // tampilkan tautan pratinjau agar developer bisa menguji secara lokal tanpa SMTP
    if (isLocalDevEnv(c)) {
      console.log(`[Password Recovery DEV] Tautan pemulihan untuk @${user.username}: ${resetUrl}`);
      return c.json({
        success: true,
        message: GENERIC_SUCCESS_MESSAGE,
        demoResetUrl: resetUrl,
      });
    }

    // Produksi tanpa email provider: JANGAN pernah bocorkan tautan reset ke HTTP response
    console.warn('[Password Recovery] RESEND_API_KEY / BREVO_API_KEY belum terkonfigurasi di produksi.');
    return c.json({
      success: true,
      message: GENERIC_SUCCESS_MESSAGE,
    });
  } catch (err: any) {
    console.error('[Forgot Password Error]', err.message);
    return c.json({ success: false, error: 'Gagal memproses permohonan pemulihan kata sandi' }, 500);
  }
});

// GET /api/auth/verify-reset-token (Verifikasi validitas token pemulihan)
app.get('/api/auth/verify-reset-token', async (c) => {
  try {
    const token = String(c.req.query('token') || '').trim();
    if (!token || token.length < 32) {
      return c.json({ success: false, valid: false, error: 'Token pemulihan tidak valid atau tidak lengkap.' }, 400);
    }

    await ensurePasswordResetsTable(c.env.DB);
    const tokenHash = await sha256Hex(token);

    const resetRecord: any = await c.env.DB.prepare(`
      SELECT pr.id, pr.user_id, pr.expires_at, pr.used, u.email, u.username
      FROM password_resets pr
      JOIN users u ON u.id = pr.user_id
      WHERE pr.token_hash = ?
      LIMIT 1;
    `).bind(tokenHash).first();

    if (!resetRecord) {
      return c.json({ success: false, valid: false, error: 'Tautan pemulihan tidak ditemukan atau tidak sah.' }, 404);
    }

    if (resetRecord.used === 1) {
      return c.json({ success: false, valid: false, error: 'Tautan pemulihan ini sudah pernah digunakan. Silakan ajukan tautan baru.' }, 410);
    }

    const now = new Date();
    const exp = new Date(resetRecord.expires_at);
    if (now > exp) {
      return c.json({ success: false, valid: false, error: 'Tautan pemulihan telah kedaluwarsa (masa berlaku 15 menit). Silakan ajukan tautan baru.' }, 410);
    }

    const maskedEmail = resetRecord.email.replace(
      /^(.)(.*)(@.*)$/,
      (_: string, a: string, b: string, c: string) => `${a}${'*'.repeat(Math.max(1, b.length))}${c}`
    );

    return c.json({
      success: true,
      valid: true,
      data: {
        username: resetRecord.username,
        maskedEmail,
      },
    });
  } catch (err: any) {
    console.error('[Verify Reset Token Error]', err.message);
    return c.json({ success: false, valid: false, error: 'Gagal memverifikasi token pemulihan.' }, 500);
  }
});

// POST /api/auth/reset-password (Perbarui kata sandi dengan token sah)
app.post('/api/auth/reset-password', async (c) => {
  try {
    const rawIp =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    if (isAuthRateLimited(rawIp)) {
      return c.json(
        { success: false, error: 'Terlalu banyak percobaan reset kata sandi. Silakan tunggu 1 menit.' },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const token = String(body.token || '').trim();
    const newPassword = String(body.newPassword || body.password || '');

    if (!token || token.length < 32) {
      return c.json({ success: false, error: 'Token pemulihan tidak valid atau tidak lengkap' }, 400);
    }

    const passwordError = validateOwaspPassword(newPassword);
    if (passwordError) {
      return c.json({ success: false, error: passwordError }, 400);
    }

    await ensurePasswordResetsTable(c.env.DB);
    const tokenHash = await sha256Hex(token);

    const resetRecord: any = await c.env.DB.prepare(`
      SELECT pr.id, pr.user_id, pr.expires_at, pr.used, u.email, u.username
      FROM password_resets pr
      JOIN users u ON u.id = pr.user_id
      WHERE pr.token_hash = ?
      LIMIT 1;
    `).bind(tokenHash).first();

    if (!resetRecord || resetRecord.used === 1) {
      return c.json({ success: false, error: 'Tautan pemulihan tidak sah atau sudah digunakan sebelumnya.' }, 400);
    }

    const now = new Date();
    const exp = new Date(resetRecord.expires_at);
    if (now > exp) {
      return c.json({ success: false, error: 'Tautan pemulihan telah kedaluwarsa. Silakan ajukan tautan baru.' }, 400);
    }

    // Hash kata sandi baru dengan PBKDF2 Web Crypto
    const newPasswordHash = await hashPassword(newPassword);

    // Eksekusi atomik pembaruan kata sandi & penandaan token
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ?;`).bind(newPasswordHash, resetRecord.user_id),
      c.env.DB.prepare(`UPDATE password_resets SET used = 1 WHERE id = ?;`).bind(resetRecord.id),
    ]);

    return c.json({
      success: true,
      message: 'Kata sandi Anda berhasil diperbarui! Silakan masuk dengan kata sandi baru Anda.',
    });
  } catch (err: any) {
    console.error('[Reset Password Error]', err.message);
    return c.json({ success: false, error: 'Gagal memperbarui kata sandi' }, 500);
  }
});

// POST /api/auth/recover-with-code (Pemulihan sandi mandiri menggunakan Backup Recovery Code)
app.post('/api/auth/recover-with-code', async (c) => {
  try {
    const rawIp =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    if (isAuthRateLimited(rawIp)) {
      return c.json(
        { success: false, error: 'Terlalu banyak percobaan pemulihan. Silakan tunggu 1 menit.' },
        429
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const identifier = sanitizeInput(body.identifier || body.email || body.username || '', 120).toLowerCase();
    const rawCode = sanitizeInput(body.recoveryCode || body.code || '', 64);
    const newPassword = String(body.newPassword || body.password || '');

    if (!identifier || !rawCode) {
      return c.json({ success: false, error: 'Identitas akun dan kode pemulihan wajib diisi' }, 400);
    }

    const passwordError = validateOwaspPassword(newPassword);
    if (passwordError) {
      return c.json({ success: false, error: passwordError }, 400);
    }

    await ensureRecoveryCodesTable(c.env.DB);

    const user: any = await c.env.DB.prepare(
      `SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1;`
    )
      .bind(identifier, identifier)
      .first();

    const normalizedCode = normalizeRecoveryCode(rawCode);
    const GENERIC_INVALID = 'Identitas akun atau kode pemulihan darurat tidak valid atau sudah terpakai.';

    if (!user || normalizedCode.length < 10) {
      return c.json({ success: false, error: GENERIC_INVALID }, 400);
    }

    const codeHash = await sha256Hex(normalizedCode);
    const codeRecord: any = await c.env.DB.prepare(
      `SELECT id FROM user_recovery_codes WHERE user_id = ? AND code_hash = ? AND used = 0 LIMIT 1;`
    )
      .bind(user.id, codeHash)
      .first();

    if (!codeRecord) {
      return c.json({ success: false, error: GENERIC_INVALID }, 400);
    }

    const newPasswordHash = await hashPassword(newPassword);

    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ?;`).bind(newPasswordHash, user.id),
      c.env.DB.prepare(`UPDATE user_recovery_codes SET used = 1, used_at = datetime('now') WHERE id = ?;`).bind(codeRecord.id),
    ]);

    return c.json({
      success: true,
      message: 'Kata sandi berhasil diatur ulang menggunakan Kode Pemulihan Darurat! Silakan masuk dengan sandi baru.',
    });
  } catch (err: any) {
    console.error('[Recover With Code Error]', err.message);
    return c.json({ success: false, error: 'Gagal memproses pemulihan dengan kode darurat' }, 500);
  }
});

// GET /api/auth/recovery-codes/status (Cek status sisa kode pemulihan user login)
app.get('/api/auth/recovery-codes/status', authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    if (!user) return c.json({ success: false, error: 'Unauthorized' }, 401);

    await ensureRecoveryCodesTable(c.env.DB);

    const stats: any = await c.env.DB.prepare(`
      SELECT 
        SUM(CASE WHEN used = 0 THEN 1 ELSE 0 END) AS remainingCount,
        COUNT(*) AS totalCount,
        MAX(created_at) AS lastGeneratedAt
      FROM user_recovery_codes
      WHERE user_id = ?;
    `)
      .bind(user.id)
      .first();

    return c.json({
      success: true,
      data: {
        remainingCount: Number(stats?.remainingCount || 0),
        totalCount: Number(stats?.totalCount || 0),
        lastGeneratedAt: stats?.lastGeneratedAt || null,
      },
    });
  } catch (err: any) {
    console.error('[Recovery Codes Status Error]', err.message);
    return c.json({ success: false, error: 'Gagal memeriksa status kode pemulihan' }, 500);
  }
});

// POST /api/auth/recovery-codes/regenerate (Buat ulang 3 kode darurat baru dengan verifikasi sandi)
app.post('/api/auth/recovery-codes/regenerate', authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    if (!user) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const body = await c.req.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || body.password || '');

    if (!currentPassword) {
      return c.json({ success: false, error: 'Kata sandi saat ini wajib diisi untuk membuat ulang kode pemulihan' }, 400);
    }

    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, password_hash FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(user.id)
      .first();

    if (!dbUser || !(await verifyPassword(currentPassword, dbUser.password_hash))) {
      return c.json({ success: false, error: 'Kata sandi saat ini tidak sesuai' }, 401);
    }

    await ensureRecoveryCodesTable(c.env.DB);
    const recoveryCodes = await generateRecoveryCodesForUser(c.env.DB, user.id);

    return c.json({
      success: true,
      message: '3 Kode Pemulihan Darurat baru berhasil dibuat. Simpan di tempat aman sekarang.',
      recoveryCodes,
    });
  } catch (err: any) {
    console.error('[Regenerate Recovery Codes Error]', err.message);
    return c.json({ success: false, error: 'Gagal membuat ulang kode pemulihan' }, 500);
  }
});

// POST /api/auth/change-password (Ubah kata sandi dari halaman profil)
app.post('/api/auth/change-password', authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    if (!user) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const body = await c.req.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    if (!currentPassword) {
      return c.json({ success: false, error: 'Kata sandi saat ini wajib diisi' }, 400);
    }

    const passwordError = validateOwaspPassword(newPassword);
    if (passwordError) {
      return c.json({ success: false, error: passwordError }, 400);
    }

    const dbUser: any = await c.env.DB.prepare(
      `SELECT id, password_hash FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(user.id)
      .first();

    if (!dbUser || !(await verifyPassword(currentPassword, dbUser.password_hash))) {
      return c.json({ success: false, error: 'Kata sandi saat ini tidak sesuai' }, 401);
    }

    const newHash = await hashPassword(newPassword);
    await c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ?;`).bind(newHash, user.id).run();

    return c.json({
      success: true,
      message: 'Kata sandi Anda berhasil diperbarui.',
    });
  } catch (err: any) {
    console.error('[Change Password Error]', err.message);
    return c.json({ success: false, error: 'Gagal memperbarui kata sandi' }, 500);
  }
});

// -------------------------------------------------------------
// Project & Metrics Endpoints (Protected & User-Isolated)
// -------------------------------------------------------------

// GET /api/track/projects (Ketat: HANYA menampilkan project milik user yang sedang login)
app.get('/api/track/projects', async (c) => {
  try {
    const currentUser = await extractCurrentUser(c);

    if (!currentUser) {
      return c.json({ success: true, count: 0, data: [] });
    }

    const query = `
      SELECT p.id, p.name, p.public_write_key, p.allowed_origins, p.is_active, p.owner_id, p.created_at,
             CASE 
               WHEN p.owner_id = ? THEN 'owner'
               ELSE COALESCE(pm.role, 'viewer')
             END as user_role
      FROM projects p
      LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = ?
      WHERE p.owner_id = ? OR pm.user_id = ?
      ORDER BY p.created_at DESC;
    `;

    const { results } = await c.env.DB.prepare(query)
      .bind(currentUser.id, currentUser.id, currentUser.id, currentUser.id)
      .all();

    const formatted = results.map((row: any) => {
      let origins = [];
      try {
        origins = JSON.parse(row.allowed_origins || '[]');
      } catch {
        origins = [row.allowed_origins];
      }
      return {
        id: row.id,
        name: row.name,
        writeKey: row.public_write_key,
        allowedOrigins: origins,
        isActive: Boolean(row.is_active),
        ownerId: row.owner_id,
        role: row.user_role || 'viewer',
        createdAt: row.created_at,
      };
    });

    return c.json({ success: true, count: formatted.length, data: formatted });
  } catch (error: any) {
    console.error('[Get Projects Error]', error.message);
    return c.json({ success: false, error: 'Failed to fetch projects' }, 500);
  }
});

// POST /api/track/projects (Wajib terikat ke owner_id user yang sedang login)
app.post('/api/track/projects', async (c) => {
  try {
    const currentUser = await extractCurrentUser(c);
    const ownerId = currentUser ? currentUser.id : null;

    const body = await c.req.json().catch(() => ({}));
    const name = (body.name || '').trim();
    let rawDomain = (body.domain || '').trim();
    if (!rawDomain && Array.isArray(body.allowedOrigins) && body.allowedOrigins.length > 0) {
      rawDomain = String(body.allowedOrigins[0] || '').trim();
    } else if (!rawDomain && typeof body.allowedOrigins === 'string') {
      rawDomain = body.allowedOrigins.trim();
    }

    if (!name) {
      return c.json({ success: false, error: 'Nama workspace wajib diisi' }, 400);
    }

    const idSlug = name.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 30) || 'workspace';
    const projectId = `prj_${idSlug}_${Math.random().toString(36).substring(2, 6)}`;
    const writeKey = `pk_live_${Math.random().toString(36).substring(2, 10)}${Date.now().toString(36)}`;

    // Normalisasi domain input jika diisi (opsional)
    let allowedOrigins: string[] = [];
    if (Array.isArray(body.allowedOrigins) && body.allowedOrigins.length > 0) {
      allowedOrigins = body.allowedOrigins
        .map((d: string) => extractHostname(d) || String(d).trim().replace(/\/+$/, ''))
        .filter(Boolean);
    } else if (rawDomain) {
      const normalizedDomain = extractHostname(rawDomain) || rawDomain.replace(/\/+$/, '');
      if (normalizedDomain) allowedOrigins = [normalizedDomain];
    }

    await c.env.DB.prepare(
      `INSERT INTO projects (id, name, public_write_key, allowed_origins, is_active, owner_id)
       VALUES (?, ?, ?, ?, 1, ?);`
    )
      .bind(projectId, name, writeKey, JSON.stringify(allowedOrigins), ownerId)
      .run();

    // Pastikan owner terdaftar juga di project_members
    if (ownerId) {
      const pmId = `pm_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO project_members (id, project_id, user_id, role, invited_by, created_at)
         VALUES (?, ?, ?, 'owner', ?, datetime('now'));`
      )
        .bind(pmId, projectId, ownerId, ownerId)
        .run()
        .catch((err: any) => console.warn('[Auto Member Insert Warning]', err.message));
    }

    return c.json(
      {
        success: true,
        message: 'Project berhasil didaftarkan',
        data: {
          id: projectId,
          name,
          writeKey,
          allowedOrigins,
          isActive: true,
          ownerId,
        },
      },
      201
    );
  } catch (error: any) {
    console.error('[Create Project Error]', error.message);
    return c.json({ success: false, error: error.message || 'Failed to create project' }, 500);
  }
});

// PUT /api/track/projects/:id (Ubah data project)
app.put('/api/track/projects/:id?', async (c) => {
  try {
    const currentUser = await extractCurrentUser(c);
    const projectId = c.req.param('id') || c.req.query('id');
    if (!projectId) {
      return c.json({ success: false, error: 'Project ID wajib disertakan' }, 400);
    }

    // Verifikasi hak akses admin/owner project
    const adminCheck = await hasProjectAdminAccess(c.env.DB, projectId, currentUser?.id);
    if (!adminCheck.allowed) {
      return c.json({ success: false, error: adminCheck.error }, (adminCheck.status as any) || 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const name = (body.name || '').trim();
    const domainInput = (body.domain || '').trim();

    if (!name) {
      return c.json({ success: false, error: 'Nama project tidak boleh kosong' }, 400);
    }

    let allowedOrigins: string[] = [];
    if (domainInput) {
      allowedOrigins = domainInput
        .split(/[,\n]/)
        .map((d: string) => extractHostname(d) || d.trim().replace(/\/+$/, ''))
        .filter(Boolean);
    } else if (Array.isArray(body.allowedOrigins)) {
      allowedOrigins = body.allowedOrigins;
    }

    await c.env.DB.prepare(
      `UPDATE projects 
       SET name = ?, allowed_origins = ? 
       WHERE id = ?;`
    )
      .bind(name, JSON.stringify(allowedOrigins), projectId)
      .run();

    return c.json({
      success: true,
      message: 'Project berhasil diperbarui',
      data: {
        id: projectId,
        name,
        allowedOrigins,
      },
    });
  } catch (error: any) {
    console.error('[Update Project Error]', error.message);
    return c.json({ success: false, error: error.message || 'Gagal memperbarui project' }, 500);
  }
});

// DELETE /api/track/projects/:id (Hapus project dan seluruh data tracking terkait)
app.delete('/api/track/projects/:id?', async (c) => {
  try {
    const currentUser = await extractCurrentUser(c);
    const projectId = c.req.param('id') || c.req.query('id');
    if (!projectId) {
      return c.json({ success: false, error: 'Project ID wajib disertakan' }, 400);
    }

    // Verifikasi hak akses admin/owner project
    const adminCheck = await hasProjectAdminAccess(c.env.DB, projectId, currentUser?.id);
    if (!adminCheck.allowed) {
      return c.json({ success: false, error: adminCheck.error }, (adminCheck.status as any) || 403);
    }

    // Hapus metrics, events, aliases, api keys, dan project secara bersih
    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM cta_metrics WHERE project_id = ?;`).bind(projectId),
      c.env.DB.prepare(`DELETE FROM click_events WHERE project_id = ?;`).bind(projectId),
      c.env.DB.prepare(`DELETE FROM element_aliases WHERE project_id = ?;`).bind(projectId),
      c.env.DB.prepare(`DELETE FROM project_api_keys WHERE project_id = ?;`).bind(projectId),
      c.env.DB.prepare(`DELETE FROM projects WHERE id = ?;`).bind(projectId),
    ]);

    return c.json({
      success: true,
      message: 'Project dan seluruh data analitik berhasil dihapus',
      deletedProjectId: projectId,
    });
  } catch (error: any) {
    console.error('[Delete Project Error]', error.message);
    return c.json({ success: false, error: error.message || 'Gagal menghapus project' }, 500);
  }
});

// Helper inisialisasi tabel element_aliases jika belum tersedia di D1
let aliasesTableInitialized = false;
async function ensureAliasesTable(db: D1Database) {
  if (aliasesTableInitialized) return;
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS element_aliases (
        project_id TEXT NOT NULL,
        element_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now')) NOT NULL,
        PRIMARY KEY (project_id, element_id),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );
    `).run();
    await db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_element_aliases_project 
      ON element_aliases (project_id);
    `).run();
    aliasesTableInitialized = true;
  } catch (err: any) {
    console.warn('[DB] Failed to ensure element_aliases table:', err.message);
  }
}

// -------------------------------------------------------------
// GET /api/track/sync-state (Ultra-lightweight state check with ETag / HTTP 304 for zero-cost real-time sync)
// -------------------------------------------------------------
app.get('/api/track/sync-state', async (c) => {
  try {
    const projectId = (c.req.query('projectId') || 'prj_default').trim();
    const currentUser = await extractCurrentUser(c);

    // Verifikasi hak akses membaca project
    const canRead = await hasProjectReadAccess(c.env.DB, projectId, currentUser?.id);
    if (!canRead) {
      return c.json({ success: false, error: 'Forbidden' }, 403);
    }

    // Ambil timestamp event terakhir dan lead terakhir secara efisien via index D1
    const [lastEventRow, lastLeadRow]: any = await c.env.DB.batch([
      c.env.DB.prepare(`SELECT MAX(created_at) as latest FROM click_events WHERE project_id = ?;`).bind(projectId),
      c.env.DB.prepare(`SELECT MAX(last_contact_at) as latest FROM inbound_leads WHERE project_id = ?;`).bind(projectId),
    ]);

    const latestEvent = lastEventRow?.results?.[0]?.latest || '';
    const latestLead = lastLeadRow?.results?.[0]?.latest || '';

    // Bentuk ETag deterministik berbasis timestamp mutasi
    const stateSignature = `${projectId}:${latestEvent}:${latestLead}`;
    const clientEtag = c.req.header('if-none-match');
    const etag = `W/"${stateSignature.replace(/[^a-zA-Z0-9_:-]/g, '')}"`;

    if (clientEtag && clientEtag === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          'ETag': etag,
          'Cache-Control': 'no-cache, must-revalidate',
        },
      });
    }

    return c.json(
      {
        success: true,
        projectId,
        latestEventAt: latestEvent,
        latestLeadAt: latestLead,
        hasUpdates: true,
      },
      200,
      {
        'ETag': etag,
        'Cache-Control': 'no-cache, must-revalidate',
      }
    );
  } catch (err: any) {
    console.error('[Sync State Error]', err.message);
    return c.json({ success: false, error: 'Failed to check sync state' }, 500);
  }
});

// GET /api/track/metrics (Cek kepemilikan project sebelum menampilkan)
app.get('/api/track/metrics', async (c) => {
  try {
    const projectId = c.req.query('projectId') || 'prj_default';
    const currentUser = await extractCurrentUser(c);

    // Verifikasi hak akses membaca project
    const canRead = await hasProjectReadAccess(c.env.DB, projectId, currentUser?.id);
    if (!canRead) {
      return c.json({ success: false, error: 'Forbidden: Anda tidak memiliki akses ke project ini' }, 403);
    }

    await ensureAliasesTable(c.env.DB);

    const period = c.req.query('period');
    const customStart = c.req.query('startDate');
    const customEnd = c.req.query('endDate');
    const dateRange = parseDatePeriod(period, customStart, customEnd);

    let query: string;
    let params: any[];

    if (dateRange.startIso || dateRange.endIso) {
      query = `SELECT e.project_id, e.element_id, e.page_path, CAST(COUNT(*) AS TEXT) as total_clicks,
                      MAX(e.created_at) as last_clicked_at, a.display_name
               FROM click_events e
               LEFT JOIN element_aliases a ON a.project_id = e.project_id AND a.element_id = e.element_id
               WHERE e.project_id = ?`;
      params = [projectId];
      if (dateRange.startIso) {
        query += ` AND e.created_at >= ?`;
        params.push(dateRange.startIso);
      }
      if (dateRange.endIso) {
        query += ` AND e.created_at <= ?`;
        params.push(dateRange.endIso);
      }
      query += ` GROUP BY e.project_id, e.element_id, e.page_path
                 ORDER BY COUNT(*) DESC, last_clicked_at DESC
                 LIMIT 100;`;
    } else {
      query = `SELECT m.project_id, m.element_id, m.page_path, CAST(m.total_clicks AS TEXT) as total_clicks, m.last_clicked_at,
                      a.display_name
               FROM cta_metrics m
               LEFT JOIN element_aliases a ON a.project_id = m.project_id AND a.element_id = m.element_id
               WHERE m.project_id = ?
               ORDER BY m.total_clicks DESC, m.last_clicked_at DESC 
               LIMIT 100;`;
      params = [projectId];
    }

    const { results } = await c.env.DB.prepare(query)
      .bind(...params)
      .all();

    return c.json({ success: true, projectId, count: results.length, data: results });
  } catch (error: any) {
    console.error('[Get Metrics Error]', error.message);
    return c.json({ success: false, error: 'Failed to fetch CTA metrics' }, 500);
  }
});

// GET /api/track/events (Cek kepemilikan project sebelum menampilkan)
app.get('/api/track/events', async (c) => {
  try {
    const projectId = c.req.query('projectId') || 'prj_default';
    const currentUser = await extractCurrentUser(c);

    // Verifikasi hak akses membaca project
    const canRead = await hasProjectReadAccess(c.env.DB, projectId, currentUser?.id);
    if (!canRead) {
      return c.json({ success: false, error: 'Forbidden: Anda tidak memiliki akses ke project ini' }, 403);
    }

    await ensureAliasesTable(c.env.DB);

    const limitParam = parseInt(c.req.query('limit') || '200', 10);
    const limit = isNaN(limitParam) ? 200 : Math.min(Math.max(limitParam, 1), 1000);

    const period = c.req.query('period');
    const customStart = c.req.query('startDate');
    const customEnd = c.req.query('endDate');
    const dateRange = parseDatePeriod(period, customStart, customEnd);

    let query = `SELECT CAST(e.id AS TEXT) as id, e.project_id, e.element_id, e.page_path, e.session_id, e.user_id, e.user_agent, e.ip_address, e.country, e.city, e.created_at,
               a.display_name
        FROM click_events e
        LEFT JOIN element_aliases a ON a.project_id = e.project_id AND a.element_id = e.element_id
        WHERE e.project_id = ?`;
    const params: any[] = [projectId];

    if (dateRange.startIso) {
      query += ` AND e.created_at >= ?`;
      params.push(dateRange.startIso);
    }
    if (dateRange.endIso) {
      query += ` AND e.created_at <= ?`;
      params.push(dateRange.endIso);
    }

    query += ` ORDER BY e.created_at DESC LIMIT ?;`;
    params.push(limit);

    const { results } = await c.env.DB.prepare(query)
      .bind(...params)
      .all();

    return c.json({ success: true, projectId, count: results.length, data: results });
  } catch (error: any) {
    console.error('[Get Events Error]', error.message);
    return c.json({ success: false, error: 'Failed to fetch click events' }, 500);
  }
});

// -------------------------------------------------------------
// Element Alias Endpoints (Friendly Custom Display Name)
// -------------------------------------------------------------

// GET /api/track/aliases (Daftar nama kustom/alias tombol untuk project)
app.get('/api/track/aliases', async (c) => {
  try {
    const projectId = c.req.query('projectId') || 'prj_default';
    const currentUser = await extractCurrentUser(c);

    // Verifikasi hak akses membaca project
    const canRead = await hasProjectReadAccess(c.env.DB, projectId, currentUser?.id);
    if (!canRead) {
      return c.json({ success: false, error: 'Forbidden: Anda tidak memiliki akses ke project ini' }, 403);
    }

    await ensureAliasesTable(c.env.DB);

    const { results } = await c.env.DB.prepare(
      `SELECT project_id, element_id, display_name, updated_at 
       FROM element_aliases 
       WHERE project_id = ?
       ORDER BY updated_at DESC;`
    )
      .bind(projectId)
      .all();

    return c.json({ success: true, projectId, count: results.length, data: results });
  } catch (error: any) {
    console.error('[Get Aliases Error]', error.message);
    return c.json({ success: false, error: 'Failed to fetch element aliases' }, 500);
  }
});

// POST /api/track/aliases (Simpan atau perbarui alias nama tombol)
app.post('/api/track/aliases', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const projectId = (body.projectId || c.req.query('projectId') || 'prj_default').trim();
    const elementId = (body.elementId || '').trim();
    const displayName = (body.displayName !== undefined ? String(body.displayName) : '').trim();

    if (!projectId || !elementId) {
      return c.json({ success: false, error: 'Project ID dan Element ID wajib disertakan' }, 400);
    }

    const currentUser = await extractCurrentUser(c);
    const writeCheck = await hasProjectWriteAccess(c.env.DB, projectId, currentUser?.id);
    if (!writeCheck.allowed) {
      return c.json({ success: false, error: writeCheck.error }, (writeCheck.status as any) || 403);
    }

    await ensureAliasesTable(c.env.DB);

    if (!displayName) {
      // Jika dikosongkan, reset/hapus alias
      await c.env.DB.prepare(
        `DELETE FROM element_aliases WHERE project_id = ? AND element_id = ?;`
      )
        .bind(projectId, elementId)
        .run();

      return c.json({
        success: true,
        message: 'Nama elemen berhasil direset ke default',
        data: { projectId, elementId, displayName: null },
      });
    }

    // UPSERT alias
    await c.env.DB.prepare(
      `INSERT INTO element_aliases (project_id, element_id, display_name, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(project_id, element_id)
       DO UPDATE SET display_name = excluded.display_name, updated_at = datetime('now');`
    )
      .bind(projectId, elementId, displayName.slice(0, 100))
      .run();

    return c.json({
      success: true,
      message: 'Nama tampilan elemen berhasil disimpan',
      data: {
        projectId,
        elementId,
        displayName: displayName.slice(0, 100),
      },
    });
  } catch (error: any) {
    console.error('[Save Alias Error]', error.message);
    return c.json({ success: false, error: error.message || 'Gagal menyimpan alias elemen' }, 500);
  }
});

// DELETE /api/track/aliases (Hapus nama alias elemen tombol)
app.delete('/api/track/aliases', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const projectId = (c.req.query('projectId') || body.projectId || 'prj_default').trim();
    const elementId = (c.req.query('elementId') || body.elementId || '').trim();

    if (!projectId || !elementId) {
      return c.json({ success: false, error: 'Project ID dan Element ID wajib disertakan' }, 400);
    }

    const currentUser = await extractCurrentUser(c);
    const writeCheck = await hasProjectWriteAccess(c.env.DB, projectId, currentUser?.id);
    if (!writeCheck.allowed) {
      return c.json({ success: false, error: writeCheck.error }, (writeCheck.status as any) || 403);
    }

    await ensureAliasesTable(c.env.DB);

    await c.env.DB.prepare(
      `DELETE FROM element_aliases WHERE project_id = ? AND element_id = ?;`
    )
      .bind(projectId, elementId)
      .run();

    return c.json({
      success: true,
      message: 'Nama elemen berhasil direset ke default',
      data: { projectId, elementId, displayName: null },
    });
  } catch (error: any) {
    console.error('[Delete Alias Error]', error.message);
    return c.json({ success: false, error: error.message || 'Gagal mereset alias elemen' }, 500);
  }
});

// -------------------------------------------------------------
// Secret API Keys & Headless External Analytics Endpoints (v1)
// -------------------------------------------------------------

let apiKeysTableInitialized = false;
async function ensureApiKeysTable(db: D1Database) {
  if (apiKeysTableInitialized) return;
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS project_api_keys (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        key_hash TEXT UNIQUE NOT NULL,
        key_prefix TEXT NOT NULL,
        name TEXT DEFAULT 'Default Secret Key' NOT NULL,
        scopes TEXT DEFAULT '["metrics:read"]' NOT NULL,
        is_active INTEGER DEFAULT 1 NOT NULL,
        created_at TEXT DEFAULT (datetime('now')) NOT NULL,
        last_used_at TEXT,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );
    `).run();
    await db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_api_keys_hash 
      ON project_api_keys (key_hash);
    `).run();
    await db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_api_keys_project 
      ON project_api_keys (project_id);
    `).run();
    apiKeysTableInitialized = true;
  } catch (err: any) {
    console.warn('[DB] Failed to ensure project_api_keys table:', err.message);
  }
}

async function hashApiKey(key: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(key.trim()));
  return bufferToHex(digest);
}

function generateSecretKey(): { rawKey: string; keyPrefix: string } {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  const randomHex = bufferToHex(bytes.buffer);
  const rawKey = `sk_live_${randomHex}`;
  const keyPrefix = `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`;
  return { rawKey, keyPrefix };
}

async function authenticateApiKey(c: any, requiredProjectId?: string): Promise<{ success: boolean; projectId?: string; error?: string; status?: number }> {
  const authHeader = c.req.header('authorization') || '';
  const headerKey = (c.req.header('x-api-key') || (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '')).trim();

  if (!headerKey || !headerKey.startsWith('sk_live_')) {
    return {
      success: false,
      error: 'Unauthorized: Header "x-api-key" atau "Authorization: Bearer sk_live_..." wajib disertakan',
      status: 401,
    };
  }

  await ensureApiKeysTable(c.env.DB);

  const hashed = await hashApiKey(headerKey);
  const record: any = await c.env.DB.prepare(
    `SELECT id, project_id, is_active FROM project_api_keys WHERE key_hash = ? LIMIT 1;`
  )
    .bind(hashed)
    .first();

  if (!record || !record.is_active) {
    return {
      success: false,
      error: 'Unauthorized: Secret API Key tidak valid atau telah dinonaktifkan',
      status: 401,
    };
  }

  if (requiredProjectId && record.project_id !== requiredProjectId) {
    return {
      success: false,
      error: 'Forbidden: Secret API Key ini tidak memiliki akses ke project yang diminta',
      status: 403,
    };
  }

  // Update last_used_at secara non-blocking
  if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
    c.executionCtx.waitUntil(
      c.env.DB.prepare(`UPDATE project_api_keys SET last_used_at = datetime('now') WHERE id = ?;`).bind(record.id).run().catch(() => {})
    );
  }

  return { success: true, projectId: record.project_id };
}

// 1. Management: GET /api/track/projects/:id/keys (Daftar API Key milik project)
app.get('/api/track/projects/:id/keys', async (c) => {
  try {
    const projectId = c.req.param('id');
    const currentUser = await extractCurrentUser(c);

    const adminCheck = await hasProjectAdminAccess(c.env.DB, projectId, currentUser?.id);
    if (!adminCheck.allowed) {
      return c.json({ success: false, error: adminCheck.error }, (adminCheck.status as any) || 403);
    }

    await ensureApiKeysTable(c.env.DB);

    const { results } = await c.env.DB.prepare(
      `SELECT id, project_id, key_prefix, name, scopes, is_active, created_at, last_used_at
       FROM project_api_keys 
       WHERE project_id = ? 
       ORDER BY created_at DESC;`
    )
      .bind(projectId)
      .all();

    return c.json({ success: true, projectId, count: results.length, data: results });
  } catch (err: any) {
    console.error('[Get API Keys Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat API Keys' }, 500);
  }
});

// 2. Management: POST /api/track/projects/:id/keys (Generate Secret Key baru)
app.post('/api/track/projects/:id/keys', async (c) => {
  try {
    const projectId = c.req.param('id');
    const currentUser = await extractCurrentUser(c);

    const adminCheck = await hasProjectAdminAccess(c.env.DB, projectId, currentUser?.id);
    if (!adminCheck.allowed) {
      return c.json({ success: false, error: adminCheck.error }, (adminCheck.status as any) || 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const keyName = (body.name || 'Secret Key').trim().slice(0, 50);

    await ensureApiKeysTable(c.env.DB);

    const { rawKey, keyPrefix } = generateSecretKey();
    const hashed = await hashApiKey(rawKey);
    const keyId = 'key_' + Math.random().toString(36).substring(2, 10);

    await c.env.DB.prepare(
      `INSERT INTO project_api_keys (id, project_id, key_hash, key_prefix, name, scopes, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, '["metrics:read"]', 1, datetime('now'));`
    )
      .bind(keyId, projectId, hashed, keyPrefix, keyName)
      .run();

    return c.json({
      success: true,
      message: 'Secret API Key berhasil dibuat. Salin sekarang karena kunci ini tidak akan ditampilkan lagi!',
      key: {
        id: keyId,
        projectId,
        name: keyName,
        rawKey, // Hanya tampil sekali saat dibuat!
        keyPrefix,
        createdAt: new Date().toISOString(),
      },
    }, 201);
  } catch (err: any) {
    console.error('[Create API Key Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal membuat API Key' }, 500);
  }
});

// 3. Management: DELETE /api/track/projects/:id/keys/:keyId (Revoke / Hapus API Key)
app.delete('/api/track/projects/:id/keys/:keyId', async (c) => {
  try {
    const projectId = c.req.param('id');
    const keyId = c.req.param('keyId');
    const currentUser = await extractCurrentUser(c);

    const adminCheck = await hasProjectAdminAccess(c.env.DB, projectId, currentUser?.id);
    if (!adminCheck.allowed) {
      return c.json({ success: false, error: adminCheck.error }, (adminCheck.status as any) || 403);
    }

    await ensureApiKeysTable(c.env.DB);

    await c.env.DB.prepare(
      `DELETE FROM project_api_keys WHERE id = ? AND project_id = ?;`
    )
      .bind(keyId, projectId)
      .run();

    return c.json({
      success: true,
      message: 'API Key berhasil dihapus/dicabut secara permanen',
      deletedKeyId: keyId,
    });
  } catch (err: any) {
    console.error('[Delete API Key Error]', err.message);
    return c.json({ success: false, error: 'Gagal mencabut API Key' }, 500);
  }
});

// -------------------------------------------------------------
// Team / Members RBAC Endpoints (Multi-Account & Workspace Support)
// -------------------------------------------------------------

// 1. GET /api/track/projects/:id/members (Daftar anggota tim workspace)
app.get('/api/track/projects/:id/members', async (c) => {
  try {
    const projectId = c.req.param('id');
    const currentUser = await extractCurrentUser(c);
    if (!currentUser) {
      return c.json({ success: false, error: 'Unauthorized' }, 401);
    }

    const project: any = await c.env.DB.prepare(
      `SELECT id, name, owner_id, created_at FROM projects WHERE id = ? LIMIT 1;`
    ).bind(projectId).first();

    if (!project) {
      return c.json({ success: false, error: 'Project tidak ditemukan' }, 404);
    }

    const isOwner = project.owner_id === currentUser.id;
    const memberCheck: any = await c.env.DB.prepare(
      `SELECT id, role FROM project_members WHERE project_id = ? AND user_id = ? LIMIT 1;`
    ).bind(projectId, currentUser.id).first();

    if (!isOwner && !memberCheck) {
      return c.json({ success: false, error: 'Forbidden: Anda tidak memiliki akses ke project ini' }, 403);
    }

    // Ambil data owner
    const ownerUser: any = await c.env.DB.prepare(
      `SELECT id, name, email, username, created_at FROM users WHERE id = ? LIMIT 1;`
    ).bind(project.owner_id || '').first();

    // Ambil anggota yang diundang
    const { results: memberRows } = await c.env.DB.prepare(
      `SELECT pm.id, pm.project_id, pm.user_id, pm.role, pm.created_at,
              u.name, u.email, u.username
       FROM project_members pm
       JOIN users u ON pm.user_id = u.id
       WHERE pm.project_id = ?
       ORDER BY pm.created_at ASC;`
    ).bind(projectId).all<any>();

    const members: any[] = [];
    if (ownerUser) {
      members.push({
        id: `owner_${ownerUser.id}`,
        userId: ownerUser.id,
        name: ownerUser.name,
        email: ownerUser.email,
        username: ownerUser.username,
        role: 'owner',
        isOwner: true,
        createdAt: project.created_at || ownerUser.created_at,
      });
    }

    memberRows.forEach((row: any) => {
      if (row.user_id !== project.owner_id) {
        members.push({
          id: row.id,
          userId: row.user_id,
          name: row.name,
          email: row.email,
          username: row.username,
          role: row.role,
          isOwner: false,
          createdAt: row.created_at,
        });
      }
    });

    const userRole = isOwner ? 'owner' : (memberCheck?.role || 'viewer');

    return c.json({
      success: true,
      projectId,
      projectName: project.name,
      userRole,
      count: members.length,
      data: members,
    });
  } catch (err: any) {
    console.error('[Get Members Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat anggota tim' }, 500);
  }
});

// 2. POST /api/track/projects/:id/members (Undang anggota baru ke workspace)
app.post('/api/track/projects/:id/members', async (c) => {
  try {
    const projectId = c.req.param('id');
    const currentUser = await extractCurrentUser(c);
    if (!currentUser) {
      return c.json({ success: false, error: 'Unauthorized' }, 401);
    }

    const project: any = await c.env.DB.prepare(
      `SELECT id, name, owner_id FROM projects WHERE id = ? LIMIT 1;`
    ).bind(projectId).first();

    if (!project) {
      return c.json({ success: false, error: 'Project tidak ditemukan' }, 404);
    }

    if (project.owner_id !== currentUser.id) {
      return c.json({ success: false, error: 'Forbidden: Hanya pemilik project yang dapat mengundang anggota' }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const emailOrUsername = String(body.emailOrUsername || body.email || '').trim().toLowerCase();
    const role = ['editor', 'viewer'].includes(String(body.role || '').toLowerCase())
      ? String(body.role).toLowerCase()
      : 'viewer';

    if (!emailOrUsername) {
      return c.json({ success: false, error: 'Email atau username wajib diisi' }, 400);
    }

    const targetUser: any = await c.env.DB.prepare(
      `SELECT id, name, email, username FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1;`
    ).bind(emailOrUsername, emailOrUsername).first();

    if (!targetUser) {
      return c.json({
        success: false,
        error: `Pengguna dengan email/username "${emailOrUsername}" belum terdaftar di Firenalytics`,
      }, 404);
    }

    if (targetUser.id === project.owner_id) {
      return c.json({ success: false, error: 'Pengguna ini sudah menjadi pemilik project' }, 400);
    }

    const memberId = `pm_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

    await c.env.DB.prepare(
      `INSERT INTO project_members (id, project_id, user_id, role, invited_by, created_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role;`
    ).bind(memberId, projectId, targetUser.id, role, currentUser.id).run();

    return c.json({
      success: true,
      message: `Berhasil menambahkan ${targetUser.name} sebagai ${role}`,
      data: {
        id: memberId,
        userId: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        username: targetUser.username,
        role,
      },
    });
  } catch (err: any) {
    console.error('[Add Member Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal menambahkan anggota' }, 500);
  }
});

// 3. PATCH /api/track/projects/:id/members/:memberId (Ubah peran anggota)
app.patch('/api/track/projects/:id/members/:memberId', async (c) => {
  try {
    const projectId = c.req.param('id');
    const memberId = c.req.param('memberId');
    const currentUser = await extractCurrentUser(c);
    if (!currentUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const project: any = await c.env.DB.prepare(`SELECT owner_id FROM projects WHERE id = ?;`).bind(projectId).first();
    if (!project || project.owner_id !== currentUser.id) {
      return c.json({ success: false, error: 'Forbidden: Hanya owner yang dapat mengubah peran' }, 403);
    }

    const body = await c.req.json().catch(() => ({}));
    const role = ['editor', 'viewer'].includes(String(body.role || '').toLowerCase())
      ? String(body.role).toLowerCase()
      : 'viewer';

    await c.env.DB.prepare(
      `UPDATE project_members SET role = ? WHERE id = ? AND project_id = ?;`
    ).bind(role, memberId, projectId).run();

    return c.json({ success: true, message: `Peran anggota berhasil diubah menjadi ${role}` });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// 4. DELETE /api/track/projects/:id/members/:memberId (Hapus akses anggota)
app.delete('/api/track/projects/:id/members/:memberId', async (c) => {
  try {
    const projectId = c.req.param('id');
    const memberId = c.req.param('memberId');
    const currentUser = await extractCurrentUser(c);
    if (!currentUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const project: any = await c.env.DB.prepare(`SELECT owner_id FROM projects WHERE id = ?;`).bind(projectId).first();
    if (!project || project.owner_id !== currentUser.id) {
      return c.json({ success: false, error: 'Forbidden: Hanya owner yang dapat menghapus anggota' }, 403);
    }

    await c.env.DB.prepare(
      `DELETE FROM project_members WHERE id = ? AND project_id = ?;`
    ).bind(memberId, projectId).run();

    return c.json({ success: true, message: 'Akses anggota tim berhasil dicabut' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// Helper deteksi Sistem Operasi (OS) dari User-Agent
function parseOsFromUa(ua: string | null | undefined): string {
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

// 4. External REST API v1: GET /api/v1/stats (Ringkasan Metrik Cepat untuk Dashboard Luar)
app.get('/api/v1/stats', async (c) => {
  try {
    const requestedProject = c.req.query('projectId');
    const auth = await authenticateApiKey(c, requestedProject);
    if (!auth.success) {
      return c.json({ success: false, error: auth.error }, (auth.status || 401) as any);
    }
    const projectId = auth.projectId!;

    await ensureAliasesTable(c.env.DB);

    const stats = await c.env.DB.prepare(
      `SELECT 
         COALESCE(SUM(total_clicks), 0) as total_clicks,
         COUNT(DISTINCT element_id) as total_elements,
         MAX(last_clicked_at) as last_clicked_at
       FROM cta_metrics
       WHERE project_id = ?;`
    )
      .bind(projectId)
      .first<any>();

    const topCta = await c.env.DB.prepare(
      `SELECT m.element_id, m.page_path, m.total_clicks, m.last_clicked_at, a.display_name
       FROM cta_metrics m
       LEFT JOIN element_aliases a ON a.project_id = m.project_id AND a.element_id = m.element_id
       WHERE m.project_id = ?
       ORDER BY m.total_clicks DESC
       LIMIT 1;`
    )
      .bind(projectId)
      .first<any>();

    // Ambil statistik sesi unik & total event klik
    const eventStats = await c.env.DB.prepare(
      `SELECT 
         COUNT(DISTINCT session_id) as unique_sessions,
         COUNT(id) as total_events
       FROM click_events
       WHERE project_id = ?;`
    )
      .bind(projectId)
      .first<any>();

    // Ambil riwayat event terbaru untuk menghitung agregasi OS, Kota, dan Tren 7 hari
    const { results: recentEvents } = await c.env.DB.prepare(
      `SELECT user_agent, city, created_at
       FROM click_events
       WHERE project_id = ?
       ORDER BY created_at DESC
       LIMIT 1000;`
    )
      .bind(projectId)
      .all();

    const osCounts: Record<string, number> = {};
    const cityCounts: Record<string, number> = {};
    const days7Counts = [0, 0, 0, 0, 0, 0, 0]; // 0: Min, 1: Sen, 2: Sel, 3: Rab, 4: Kam, 5: Jum, 6: Sab

    recentEvents.forEach((ev: any) => {
      const os = parseOsFromUa(ev.user_agent);
      osCounts[os] = (osCounts[os] || 0) + 1;

      if (ev.city && ev.city !== 'Unknown') {
        cityCounts[ev.city] = (cityCounts[ev.city] || 0) + 1;
      }

      try {
        const d = new Date(ev.created_at);
        const day = d.getDay();
        if (!isNaN(day)) {
          days7Counts[day]++;
        }
      } catch {}
    });

    const totalEventsCount = recentEvents.length;
    const osBreakdown = Object.entries(osCounts)
      .map(([name, count]) => ({
        name,
        count,
        percentage: totalEventsCount > 0 ? Math.round((count / totalEventsCount) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const topCities = Object.entries(cityCounts)
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const trend7Days = {
      labels: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
      data: days7Counts,
    };

    c.header('Cache-Control', 'public, max-age=10, s-maxage=15');

    return c.json({
      success: true,
      projectId,
      data: {
        totalClicks: Number(stats?.total_clicks || 0),
        uniqueSessions: Number(eventStats?.unique_sessions || 0),
        activeElements: Number(stats?.total_elements || 0),
        lastActivity: stats?.last_clicked_at || null,
        topPerformingCta: topCta ? {
          elementId: topCta.element_id,
          displayName: topCta.display_name || null,
          totalClicks: Number(topCta.total_clicks || 0),
          pagePath: topCta.page_path,
          lastClickedAt: topCta.last_clicked_at,
        } : null,
        osBreakdown,
        topCities,
        trend7Days,
      },
      meta: {
        version: 'v1',
        serverTime: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.error('[API v1 Stats Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat ringkasan stats proyek' }, 500);
  }
});

// 5. External REST API v1: GET /api/v1/metrics (Daftar Metrik Tombol Lengkap)
app.get('/api/v1/metrics', async (c) => {
  try {
    const requestedProject = c.req.query('projectId');
    const auth = await authenticateApiKey(c, requestedProject);
    if (!auth.success) {
      return c.json({ success: false, error: auth.error }, (auth.status || 401) as any);
    }
    const projectId = auth.projectId!;

    const limitParam = parseInt(c.req.query('limit') || '100', 10);
    const limit = isNaN(limitParam) ? 100 : Math.min(Math.max(limitParam, 1), 200);

    await ensureAliasesTable(c.env.DB);

    const { results } = await c.env.DB.prepare(
      `SELECT m.element_id, m.page_path, m.total_clicks, m.last_clicked_at, a.display_name
       FROM cta_metrics m
       LEFT JOIN element_aliases a ON a.project_id = m.project_id AND a.element_id = m.element_id
       WHERE m.project_id = ?
       ORDER BY m.total_clicks DESC, m.last_clicked_at DESC
       LIMIT ?;`
    )
      .bind(projectId, limit)
      .all();

    c.header('Cache-Control', 'public, max-age=10, s-maxage=15');

    const formatted = results.map((row: any) => ({
      elementId: row.element_id,
      displayName: row.display_name || null,
      pagePath: row.page_path,
      totalClicks: Number(row.total_clicks || 0),
      lastClickedAt: row.last_clicked_at,
    }));

    return c.json({
      success: true,
      projectId,
      count: formatted.length,
      data: formatted,
    });
  } catch (err: any) {
    console.error('[API v1 Metrics Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat metrik tombol' }, 500);
  }
});

// 6. External REST API v1: GET /api/v1/events (Log Event Mentah)
app.get('/api/v1/events', async (c) => {
  try {
    const requestedProject = c.req.query('projectId');
    const auth = await authenticateApiKey(c, requestedProject);
    if (!auth.success) {
      return c.json({ success: false, error: auth.error }, (auth.status || 401) as any);
    }
    const projectId = auth.projectId!;

    const limitParam = parseInt(c.req.query('limit') || '50', 10);
    const limit = isNaN(limitParam) ? 50 : Math.min(Math.max(limitParam, 1), 100);

    await ensureAliasesTable(c.env.DB);

    const { results } = await c.env.DB.prepare(
      `SELECT CAST(e.id AS TEXT) as id, e.element_id, e.page_path, e.session_id, e.user_agent, e.country, e.city, e.created_at, a.display_name
       FROM click_events e
       LEFT JOIN element_aliases a ON a.project_id = e.project_id AND a.element_id = e.element_id
       WHERE e.project_id = ?
       ORDER BY e.created_at DESC
       LIMIT ?;`
    )
      .bind(projectId, limit)
      .all();

    const formatted = results.map((row: any) => ({
      id: row.id,
      elementId: row.element_id,
      displayName: row.display_name || null,
      pagePath: row.page_path,
      sessionId: row.session_id || null,
      os: parseOsFromUa(row.user_agent),
      geo: {
        country: row.country || 'ID',
        city: row.city || 'Unknown',
      },
      createdAt: row.created_at,
    }));

    return c.json({
      success: true,
      projectId,
      count: formatted.length,
      data: formatted,
    });
  } catch (err: any) {
    console.error('[API v1 Events Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat log events' }, 500);
  }
});

// 7. External REST API v1: GET /api/v1/export (Ekspor CSV / JSON)
app.get('/api/v1/export', async (c) => {
  try {
    const requestedProject = c.req.query('projectId');
    const auth = await authenticateApiKey(c, requestedProject);
    if (!auth.success) {
      return c.json({ success: false, error: auth.error }, (auth.status || 401) as any);
    }
    const projectId = auth.projectId!;

    await ensureAliasesTable(c.env.DB);

    const { results } = await c.env.DB.prepare(
      `SELECT m.element_id, m.page_path, m.total_clicks, m.last_clicked_at, a.display_name
       FROM cta_metrics m
       LEFT JOIN element_aliases a ON a.project_id = m.project_id AND a.element_id = m.element_id
       WHERE m.project_id = ?
       ORDER BY m.total_clicks DESC;`
    )
      .bind(projectId)
      .all();

    const format = (c.req.query('format') || 'csv').toLowerCase();

    if (format === 'json') {
      return c.json({ success: true, projectId, data: results });
    }

    const headers = ['element_id', 'display_name', 'page_path', 'total_clicks', 'last_clicked_at'];
    const rows = results.map((r: any) => [
      `"${String(r.element_id).replace(/"/g, '""')}"`,
      `"${String(r.display_name || '').replace(/"/g, '""')}"`,
      `"${String(r.page_path).replace(/"/g, '""')}"`,
      r.total_clicks,
      `"${String(r.last_clicked_at)}"`,
    ].join(','));

    const csvContent = [headers.join(','), ...rows].join('\n');

    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="firenalytics_${projectId}_metrics.csv"`);
    return c.body(csvContent);
  } catch (err: any) {
    console.error('[API v1 Export Error]', err.message);
    return c.json({ success: false, error: 'Gagal mengekspor data' }, 500);
  }
});

// -------------------------------------------------------------
// POST /api/track/click (Public High-Performance Ingestion)
// -------------------------------------------------------------
app.post('/api/track/click', async (c) => {
  const rawIp =
    c.req.header('cf-connecting-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
    '127.0.0.1';

  let body: any = {};
  try {
    const contentType = c.req.header('content-type') || '';
    if (contentType.includes('application/json')) {
      body = await c.req.json();
    } else {
      const text = await c.req.text();
      try {
        body = JSON.parse(text);
      } catch {
        body = {};
      }
    }
  } catch {
    body = {};
  }

  const elementId = body.elementId || body.element_id;
  const pagePath = body.pagePath || body.page_path;
  const sessionId = body.sessionId || body.session_id || `sess_anon_${Date.now()}`;
  const projectId =
    c.req.header('x-project-id') || body.projectId || body.project_id || 'prj_default';
  const writeKey = c.req.header('x-write-key') || body.writeKey || body.write_key;
  const originHeader = c.req.header('origin') || c.req.header('referer') || null;

  // Atribusi Trafik Media Sosial & UTM
  const referrer = body.referrer || c.req.header('referer') || null;
  const utmSource = body.utmSource || body.utm_source || null;
  const utmMedium = body.utmMedium || body.utm_medium || null;
  const utmCampaign = body.utmCampaign || body.utm_campaign || null;
  let socialPlatform = body.socialPlatform || body.social_platform || null;

  if (!socialPlatform && (utmSource || referrer)) {
    const s = String(utmSource || '').toLowerCase();
    const r = String(referrer || '').toLowerCase();
    if (s === 'tiktok' || r.includes('tiktok.com')) socialPlatform = 'tiktok';
    else if (s === 'instagram' || r.includes('instagram.com')) socialPlatform = 'instagram';
    else if (s === 'youtube' || r.includes('youtube.com') || r.includes('youtu.be')) socialPlatform = 'youtube';
    else if (s === 'facebook' || r.includes('facebook.com') || r.includes('fb.com')) socialPlatform = 'facebook';
    else if (s === 'twitter' || s === 'x' || r.includes('twitter.com') || r.includes('t.co') || r.includes('x.com')) socialPlatform = 'twitter';
    else if (s === 'threads' || r.includes('threads.net')) socialPlatform = 'threads';
    else if (s) socialPlatform = s;
  }

  const task = (async () => {
    try {
      if (isRateLimited(rawIp)) {
        console.warn(`[Security] Rate limit exceeded for IP: ${rawIp}`);
        return;
      }

      // Validasi Project & Write Key
      const project = await c.env.DB.prepare(
        `SELECT id, name, public_write_key, allowed_origins, is_active FROM projects WHERE id = ?`
      )
        .bind(projectId)
        .first<any>();

      if (!project || !project.is_active) {
        console.warn(`[Security Rejected] Project "${projectId}" inactive or not found`);
        return;
      }

      if (!writeKey || !project.public_write_key || !timingSafeEqual(String(writeKey), String(project.public_write_key))) {
        console.warn(`[Security Rejected] Missing or invalid write key for project "${projectId}"`);
        return;
      }

      // Check allowed origin dengan cerdas (Abaikan trailing slash, port, dan auto-allow localhost)
      if (originHeader && project.allowed_origins) {
        const allowed = isOriginAllowed(originHeader, project.allowed_origins);
        if (!allowed) {
          console.warn(`[Security Rejected] Origin "${originHeader}" not whitelisted for project "${projectId}"`);
          return;
        }
      }

      if (!elementId || !pagePath) {
        return;
      }

      const anonymized = anonymizeIp(rawIp);
      const userAgent = c.req.header('user-agent') || null;

      // Ekstraksi data geolokasi otomatis dari Cloudflare Edge (Legal & UU PDP / GDPR Compliant)
      const cf = (c.req.raw as any)?.cf || {};
      const country = String(cf.country || c.req.header('cf-ipcountry') || 'ID').toUpperCase().slice(0, 8);
      const city = String(cf.city || c.req.header('cf-ipcity') || 'Unknown').slice(0, 64);

      // Atomic batch statement D1 dengan atribusi kampanye
      const batchStatements: any[] = [
        c.env.DB.prepare(
          `INSERT INTO click_events (
            project_id, element_id, page_path, session_id, user_id, user_agent, ip_address, country, city,
            referrer, utm_source, utm_medium, utm_campaign, social_platform, created_at
          ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'));`
        ).bind(
          projectId,
          String(elementId).slice(0, 100),
          String(pagePath).slice(0, 255),
          String(sessionId).slice(0, 100),
          userAgent,
          anonymized,
          country,
          city,
          referrer ? String(referrer).slice(0, 500) : null,
          utmSource ? String(utmSource).slice(0, 100) : null,
          utmMedium ? String(utmMedium).slice(0, 100) : null,
          utmCampaign ? String(utmCampaign).slice(0, 100) : null,
          socialPlatform ? String(socialPlatform).slice(0, 50) : null
        ),
        c.env.DB.prepare(
          `INSERT INTO cta_metrics (project_id, element_id, page_path, total_clicks, last_clicked_at)
           VALUES (?, ?, ?, 1, datetime('now'))
           ON CONFLICT (project_id, element_id, page_path)
           DO UPDATE SET 
             total_clicks = cta_metrics.total_clicks + 1,
             last_clicked_at = datetime('now');`
        ).bind(
          projectId,
          String(elementId).slice(0, 100),
          String(pagePath).slice(0, 255)
        ),
      ];

      if (utmCampaign) {
        batchStatements.push(
          c.env.DB.prepare(
            `UPDATE social_campaign_links SET clicks_count = clicks_count + 1 WHERE utm_campaign = ?;`
          ).bind(String(utmCampaign))
        );
      }

      await c.env.DB.batch(batchStatements);
    } catch (err: any) {
      console.error('[Track Click D1 Error]', err.message);
    }
  })();

  if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
    c.executionCtx.waitUntil(task);
  } else {
    task.catch(() => {});
  }

  return c.body(null, 204);
});

// -------------------------------------------------------------
// POST /api/track/leads (Public Ingestion Webhook for Website Forms)
// -------------------------------------------------------------
app.post('/api/track/leads', async (c) => {
  try {
    const rawIp =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    if (isRateLimited(rawIp)) {
      return c.json(
        { success: false, error: 'Terlalu banyak permintaan formulir. Silakan coba beberapa saat lagi.' },
        429
      );
    }

    let body: any = {};
    const contentType = c.req.header('content-type') || '';
    if (contentType.includes('application/json')) {
      body = await c.req.json().catch(() => ({}));
    } else {
      const form = await c.req.parseBody().catch(() => ({}));
      body = form || {};
    }

    const projectId =
      c.req.header('x-project-id') || body.projectId || body.project_id || 'prj_default';
    const writeKey = c.req.header('x-write-key') || body.writeKey || body.write_key;

    // Resolve project & periksa status aktif
    const project: any = await c.env.DB.prepare(
      `SELECT id, owner_id, public_write_key, allowed_origins, is_active FROM projects WHERE id = ? LIMIT 1;`
    )
      .bind(projectId)
      .first();

    if (!project || !project.is_active) {
      return c.json({ success: false, error: 'Project tidak ditemukan atau dinonaktifkan.' }, 404);
    }

    // Validasi origin terhadap allowed_origins project
    const originHeader = c.req.header('origin') || c.req.header('referer') || null;
    if (!isOriginAllowed(originHeader, project.allowed_origins)) {
      return c.json(
        { success: false, error: 'Forbidden: Domain pengirim formulir tidak terdaftar dalam whitelist proyek ini.' },
        403
      );
    }

    // Jika write-key disertakan, verifikasi kesesuaiannya
    if (writeKey && project.public_write_key && writeKey !== project.public_write_key) {
      return c.json({ success: false, error: 'Unauthorized: Public write key tidak valid.' }, 401);
    }

    let userId: string = 'usr_default';
    if (project.owner_id) {
      userId = project.owner_id;
    } else {
      const firstUser: any = await c.env.DB.prepare(
        `SELECT id FROM users ORDER BY created_at ASC LIMIT 1;`
      ).first();
      if (firstUser && firstUser.id) {
        userId = firstUser.id;
      }
    }

    // Sanitasi input teks secara ketat guna menangkal XSS & karakter kontrol tersembunyi
    const name = sanitizeInput(body.name || body.senderName || body.fullName || 'Prospek Web', 100);
    const email = sanitizeInput(body.email || body.senderEmail || '', 120).toLowerCase();
    const phone = sanitizeInput(body.phone || body.phoneNumber || body.whatsapp || '', 40);
    const handle = phone || email || `@web_${Date.now().toString(36)}`;
    const externalSenderId = phone || email || `form_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const message = sanitizeInput(body.message || body.lastMessage || body.notes || 'Inquiry formulir website', 2000);
    const source = sanitizeInput(body.source || body.sourceAttribution || 'website_form', 60);
    const dealValue = Math.max(0, Number(body.dealValue || body.value) || 0);
    const leadId = `lead_website_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

    await c.env.DB.prepare(
      `INSERT INTO inbound_leads (
        id, project_id, user_id, connection_id, platform, external_sender_id,
        sender_name, sender_handle, last_message, thread_id, status, source_attribution,
        deal_value, next_follow_up_at, notes, unread, raw_metadata, first_contact_at, last_contact_at, created_at
      ) VALUES (?, ?, ?, NULL, 'website', ?, ?, ?, ?, NULL, 'NEW', ?, ?, NULL, NULL, 1, ?, datetime('now'), datetime('now'), datetime('now'))
      ON CONFLICT(project_id, platform, external_sender_id) DO UPDATE SET
        last_message = excluded.last_message,
        last_contact_at = datetime('now'),
        sender_name = excluded.sender_name,
        deal_value = CASE WHEN excluded.deal_value > 0 THEN excluded.deal_value ELSE inbound_leads.deal_value END,
        unread = 1;`
    )
      .bind(
        leadId,
        project ? project.id : projectId,
        userId,
        externalSenderId,
        name,
        handle,
        message,
        source,
        dealValue,
        JSON.stringify({ ip: c.req.header('cf-connecting-ip') || '127.0.0.1', ...body })
      )
      .run();

    return c.json(
      {
        success: true,
        message: 'Prospek formulir berhasil dicatat.',
        leadId,
      },
      201
    );
  } catch (err: any) {
    console.error('[Public Lead Ingestion Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal menyimpan prospek' }, 500);
  }
});

// Export Edge Worker Handlers (HTTP Router + Cloudflare Cron Trigger)
export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    console.log(`[Cloudflare Cron] Event triggered: ${event.cron} at ${new Date().toISOString()}`);
    ctx.waitUntil(handleSocialMediaSync(env));
  },
};
