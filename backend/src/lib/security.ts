/**
 * Shared Edge Security Utilities
 * Digunakan bersama oleh worker.ts, modul composio, dan modul webhooks
 * guna menjaga konsistensi validasi token, rate limiting, sanitasi, dan verifikasi HMAC.
 */

export function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(raw: string): Promise<string> {
  const enc = new TextEncoder();
  const hashBuf = await crypto.subtle.digest('SHA-256', enc.encode(raw));
  return bufferToHex(hashBuf);
}

/**
 * Constant-time string comparison to prevent timing attacks on password hashes/HMAC tokens.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Strips ASCII control characters (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F, 0x7F) and trims string.
 * Prevents log injection, null-byte poisoning, and memory buffer attacks.
 */
export function sanitizeInput(val: unknown, maxLength = 500): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Deteksi deterministik lingkungan development lokal berdasarkan hostname URL worker aktual
 * (tidak dapat dipalsukan via header Origin/Host buatan klien).
 */
export function isLocalDevEnv(c: any): boolean {
  if (c?.env?.ENVIRONMENT === 'production') return false;
  try {
    const hostname = new URL(c.req.url).hostname;
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

/**
 * Mengambil JWT_SECRET dari binding worker.
 * Di lingkungan non-lokal (produksi/staging), wajib terkonfigurasi tanpa fallback hardcoded.
 */
export function getJwtSecret(c: any): string {
  const secret = c?.env?.JWT_SECRET;
  if (!secret) {
    if (!isLocalDevEnv(c)) {
      throw new Error(
        '[Security Exception] JWT_SECRET wajib dikonfigurasi di Cloudflare Secrets untuk lingkungan produksi.'
      );
    }
    return 'traffic_analytics_super_secret_jwt_key_2026';
  }
  return secret;
}

/**
 * Verifikasi tanda tangan HMAC-SHA256 Meta Webhook (header X-Hub-Signature-256).
 */
export async function verifyMetaHmacSha256(
  rawBody: string,
  signatureHeader: string | undefined,
  appSecret: string
): Promise<boolean> {
  if (!signatureHeader || !appSecret) return false;
  const expectedPrefix = 'sha256=';
  if (!signatureHeader.startsWith(expectedPrefix)) return false;

  const receivedHex = signatureHeader.slice(expectedPrefix.length).toLowerCase();
  if (!receivedHex || receivedHex.length !== 64) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const computedHex = bufferToHex(sigBuf);

  return timingSafeEqual(receivedHex, computedHex);
}

// Namespaced in-memory rate limiters per edge isolate
const limitBuckets = new Map<string, { count: number; resetTime: number }>();

export function checkRateLimit(
  namespace: 'general' | 'auth' | 'webhook',
  clientIp: string,
  maxRequests: number,
  windowMs = 60_000
): boolean {
  const now = Date.now();
  const key = `${namespace}:${clientIp}`;

  // Housekeeping ringan agar Map tidak tumbuh tanpa batas pada traffic tinggi
  if (limitBuckets.size > 2000) {
    for (const [k, v] of limitBuckets.entries()) {
      if (now > v.resetTime) limitBuckets.delete(k);
    }
  }

  const record = limitBuckets.get(key);
  if (!record || now > record.resetTime) {
    limitBuckets.set(key, { count: 1, resetTime: now + windowMs });
    return false;
  }
  record.count += 1;
  return record.count > maxRequests;
}

/**
 * Validasi terpadu kekuatan kata sandi (Kriteria OWASP).
 */
export function validateOwaspPassword(password: string): string | null {
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  if (!password || password.length < 8 || !hasUpper || !hasLower || !hasNumber || !hasSpecial) {
    return 'Kata sandi minimal 8 karakter dan wajib memuat huruf besar, huruf kecil, angka, serta simbol khusus';
  }
  return null;
}
