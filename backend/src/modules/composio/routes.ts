import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { verify } from 'hono/jwt';
import { getComposioClient } from './client';
import { handleSocialMediaSync, syncSocialPostsForConnection } from '../../jobs/socialSyncJob';
import { mirrorThumbnailToR2 } from '../media/service';
import { getJwtSecret } from '../../lib/security';
import {
  analyzeSentiment,
  analyzePostingPatterns,
  generateActionableRecommendations,
} from './intelligence';

export type ComposioEnv = {
  Bindings: {
    DB: D1Database;
    MEDIA_BUCKET?: R2Bucket;
    JWT_SECRET?: string;
    COMPOSIO_API_KEY?: string;
    ENVIRONMENT?: string;
  };
};

const composioRouter = new Hono<ComposioEnv>();

/**
 * Normalizes SQLite UTC timestamps (YYYY-MM-DD HH:MM:SS) to ISO-8601 UTC string ending with Z
 * so client browsers correctly parse them in the user's local timezone (e.g. WIB / UTC+7).
 */
export function formatIsoUtc(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  if (!s) return null;
  if (s.includes('T')) {
    return s.endsWith('Z') || s.includes('+') ? s : `${s}Z`;
  }
  return `${s.replace(' ', 'T')}Z`;
}

/**
 * Memeriksa apakah URL CDN Instagram bertanda tangan (&oe=...) telah kedaluwarsa.
 * Parameter 'oe' adalah timestamp unix dalam format hexadecimal (detik).
 * Path lokal permanen R2 (/api/media/...) tidak akan pernah kedaluwarsa.
 */
export function isInstagramUrlExpired(url: string | null | undefined): boolean {
  if (!url) return true;
  if (url.startsWith('/api/media/')) return false;
  const match = url.match(/[?&]oe=([0-9a-fA-F]+)/);
  if (!match) return false;
  try {
    const expSec = parseInt(match[1], 16);
    const nowSec = Math.floor(Date.now() / 1000);
    return expSec <= nowSec;
  } catch {
    return false;
  }
}

export async function resolveComposioAccountHandle(
  composio: any,
  platform: string,
  connectedAccountId: string,
  userId: string,
  accInfo?: any
): Promise<string | null> {
  const directHandle =
    accInfo?.userIdentifier ||
    accInfo?.accountName ||
    accInfo?.data?.username ||
    accInfo?.data?.handle ||
    accInfo?.data?.name ||
    accInfo?.params?.username ||
    accInfo?.params?.name ||
    null;

  if (directHandle && String(directHandle).trim()) {
    return String(directHandle).trim();
  }

  if (platform.toLowerCase() === 'youtube' && composio && connectedAccountId) {
    try {
      const ytRes: any = await composio.tools
        .execute('YOUTUBE_LIST_CHANNELS', {
          connectedAccountId,
          userId,
          arguments: {
            part: 'snippet',
            mine: true,
          },
        })
        .catch(() => null);
      const ch = ytRes?.data?.items?.[0];
      const ytHandle =
        ch?.snippet?.customUrl ||
        (ch?.snippet?.title
          ? ch.snippet.title.startsWith('@')
            ? ch.snippet.title
            : `@${ch.snippet.title}`
          : null);
      if (ytHandle && String(ytHandle).trim()) {
        return String(ytHandle).trim();
      }
    } catch {
      // Ignore transient YouTube channel lookup errors
    }
  }

  if (platform.toLowerCase() === 'facebook' && composio && connectedAccountId) {
    const fbTools = ['FACEBOOK_GET_USER_PAGES', 'FACEBOOK_GET_MY_PAGES', 'FACEBOOK_GET_USER_INFO'];
    for (const toolName of fbTools) {
      try {
        const res: any = await composio.tools
          .execute(toolName, {
            connectedAccountId,
            userId,
            arguments: {},
          })
          .catch(() => null);
        const pageOrUserName =
          res?.data?.data?.[0]?.name ||
          res?.data?.pages?.[0]?.name ||
          res?.data?.name ||
          res?.data?.username ||
          null;
        if (pageOrUserName && String(pageOrUserName).trim()) {
          return String(pageOrUserName).trim();
        }
      } catch {
        // Continue to next fallback tool
      }
    }
  }

  return null;
}

/**
 * Helper untuk mengonversi kode periode ('7d', '30d', 'this_month', 'last_month', 'all', 'custom')
 * menjadi rentang timestamp ISO 8601 (startIso & endIso).
 */
export function parseDatePeriod(
  period?: string | null,
  customStart?: string | null,
  customEnd?: string | null
): { startIso?: string; endIso?: string } {
  if (customStart || customEnd) {
    const startIso = customStart ? `${customStart}T00:00:00Z` : undefined;
    const endIso = customEnd ? `${customEnd}T23:59:59Z` : undefined;
    return { startIso, endIso };
  }
  if (!period || period === 'all') return {};

  const now = new Date();
  let start = new Date(now);

  if (period === '24h' || period === 'today') {
    start.setHours(0, 0, 0, 0);
  } else if (period === '7d') {
    start.setDate(now.getDate() - 7);
  } else if (period === '30d') {
    start.setDate(now.getDate() - 30);
  } else if (period === '90d') {
    start.setDate(now.getDate() - 90);
  } else if (period === 'this_month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else if (period === 'last_month') {
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return {
      startIso: prevMonthStart.toISOString(),
      endIso: prevMonthEnd.toISOString(),
    };
  }

  return {
    startIso: start.toISOString(),
    endIso: now.toISOString(),
  };
}

let socialTablesInitialized = false;

/**
 * Ensures D1 social_connections and social_metrics_history tables exist.
 */
export async function ensureSocialTables(db: D1Database) {
  if (socialTablesInitialized) return;
  try {
    await db.batch([
      db.prepare(`
        CREATE TABLE IF NOT EXISTS social_connections (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          composio_connection_id TEXT NOT NULL,
          account_handle TEXT,
          status TEXT DEFAULT 'ACTIVE' NOT NULL,
          last_synced_at TEXT,
          created_at TEXT DEFAULT (datetime('now')) NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_conn_user 
        ON social_connections (user_id);
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_conn_platform 
        ON social_connections (platform);
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS social_metrics_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          connection_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          metric_type TEXT NOT NULL,
          metric_value REAL NOT NULL,
          snapshot_date TEXT NOT NULL,
          raw_payload TEXT,
          recorded_at TEXT DEFAULT (datetime('now')) NOT NULL,
          FOREIGN KEY (connection_id) REFERENCES social_connections(id) ON DELETE CASCADE
        );
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_metrics_conn_time 
        ON social_metrics_history (connection_id, recorded_at DESC);
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS social_posts (
          id TEXT PRIMARY KEY,
          connection_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          platform_post_id TEXT NOT NULL,
          title_or_caption TEXT,
          thumbnail_url TEXT,
          permalink TEXT,
          published_at TEXT,
          views_count REAL DEFAULT 0,
          likes_count REAL DEFAULT 0,
          comments_count REAL DEFAULT 0,
          shares_count REAL DEFAULT 0,
          additional_metrics TEXT,
          last_synced_at TEXT DEFAULT (datetime('now')) NOT NULL,
          FOREIGN KEY (connection_id) REFERENCES social_connections(id) ON DELETE CASCADE
        );
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_posts_conn 
        ON social_posts (connection_id);
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_posts_platform 
        ON social_posts (platform);
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_posts_published 
        ON social_posts (published_at DESC);
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS social_campaign_links (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          project_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          title TEXT NOT NULL,
          target_url TEXT NOT NULL,
          utm_source TEXT NOT NULL,
          utm_medium TEXT DEFAULT 'bio' NOT NULL,
          utm_campaign TEXT NOT NULL,
          tracked_url TEXT NOT NULL,
          clicks_count INTEGER DEFAULT 0 NOT NULL,
          created_at TEXT DEFAULT (datetime('now')) NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_links_user 
        ON social_campaign_links (user_id);
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_links_project 
        ON social_campaign_links (project_id);
      `),
      db.prepare(`
        CREATE INDEX IF NOT EXISTS idx_social_links_platform 
        ON social_campaign_links (platform);
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS inbound_leads (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          connection_id TEXT,
          platform TEXT NOT NULL,
          external_sender_id TEXT NOT NULL,
          sender_name TEXT,
          sender_handle TEXT,
          last_message TEXT,
          thread_id TEXT,
          status TEXT NOT NULL DEFAULT 'NEW',
          source_attribution TEXT,
          unread INTEGER NOT NULL DEFAULT 1,
          raw_metadata TEXT,
          first_contact_at TEXT NOT NULL DEFAULT (datetime('now')),
          last_contact_at TEXT NOT NULL DEFAULT (datetime('now')),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
      `),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_leads_project_time ON inbound_leads (project_id, last_contact_at DESC);`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_leads_platform ON inbound_leads (project_id, platform);`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_leads_status ON inbound_leads (project_id, status);`),
      db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_dedupe ON inbound_leads (project_id, platform, external_sender_id);`),
    ]);

    // Tambahkan kolom atribusi ke click_events secara aman (idempotent)
    try { await db.prepare("ALTER TABLE click_events ADD COLUMN referrer TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE click_events ADD COLUMN utm_source TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE click_events ADD COLUMN utm_medium TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE click_events ADD COLUMN utm_campaign TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE click_events ADD COLUMN social_platform TEXT;").run(); } catch {}
    try {
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_click_events_social ON click_events (project_id, social_platform, created_at DESC);").run();
    } catch {}

    // Multi-Account & Workspace Support (Idempotent)
    try { await db.prepare("ALTER TABLE social_connections ADD COLUMN project_id TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE social_connections ADD COLUMN account_label TEXT DEFAULT 'Akun Utama';").run(); } catch {}
    try {
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_conn_project ON social_connections (project_id, platform);").run();
    } catch {}
    try {
      await db.prepare(`
        UPDATE social_connections 
        SET project_id = COALESCE(
          (SELECT id FROM projects WHERE owner_id = social_connections.user_id ORDER BY created_at ASC LIMIT 1),
          'prj_default'
        ) 
        WHERE project_id IS NULL OR project_id = 'prj_default';
      `).run();
    } catch {}

    // Inbound Leads CRM Extensions (deal_value, next_follow_up_at, notes, last_message_direction) (Idempotent)
    try { await db.prepare("ALTER TABLE inbound_leads ADD COLUMN deal_value REAL DEFAULT 0;").run(); } catch {}
    try { await db.prepare("ALTER TABLE inbound_leads ADD COLUMN next_follow_up_at TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE inbound_leads ADD COLUMN notes TEXT;").run(); } catch {}
    try { await db.prepare("ALTER TABLE inbound_leads ADD COLUMN last_message_direction TEXT DEFAULT 'inbound';").run(); } catch {}
    try {
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON inbound_leads (project_id, next_follow_up_at);").run();
    } catch {}

    // Migrasi cerdas: Otomatis pisahkan prospek outreach outbound ke status 'CONTACTED'
    try {
      await db.prepare(`
        UPDATE inbound_leads 
        SET status = 'CONTACTED' 
        WHERE status = 'NEW' 
          AND (
            last_message_direction = 'outbound' 
            OR last_message LIKE '%dari tim gflowps%' 
            OR last_message LIKE '%kenalin aku dari tim%'
            OR last_message LIKE '%kenalin kami dari tim%'
            OR last_message LIKE '%tim fireup%'
          );
      `).run();
    } catch {}

    // Normalisasi defensif: Bersihkan prefix ganda '/api/media/thumbnails/thumbnails/' jika ada dari data legasi
    try {
      await db.prepare(`
        UPDATE social_posts 
        SET thumbnail_url = replace(thumbnail_url, '/api/media/thumbnails/thumbnails/', '/api/media/thumbnails/')
        WHERE thumbnail_url LIKE '/api/media/thumbnails/thumbnails/%';
      `).run();
    } catch {}

    // Tabel Anggota Proyek / RBAC
    try {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS project_members (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role TEXT DEFAULT 'viewer' NOT NULL,
          invited_by TEXT,
          created_at TEXT DEFAULT (datetime('now')) NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          UNIQUE(project_id, user_id)
        );
      `).run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members (user_id);").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_project_members_project ON project_members (project_id);").run();
    } catch {}

    socialTablesInitialized = true;
  } catch (err: any) {
    console.warn('[DB] Failed to ensure social tables:', err.message);
  }
}

/**
 * Helper to extract the authenticated user from JWT cookie or Authorization header.
 */
export async function extractUser(c: any): Promise<{ id: string; username: string; email: string } | null> {
  try {
    const token =
      getCookie(c, 'auth_token') ||
      c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;

    const secret = getJwtSecret(c);
    const payload = (await verify(token, secret, 'HS256')) as any;

    if (!payload || !payload.sub) return null;

    // Validasi token_version & is_suspended terhadap database (Global Session Revocation & Suspension)
    if (c.env?.DB) {
      try {
        const row: any = await c.env.DB.prepare(
          `SELECT token_version, is_suspended FROM users WHERE id = ? LIMIT 1;`
        ).bind(payload.sub).first();
        if (!row) return null;
        if (Number(row.is_suspended || 0) === 1) return null;
        if (Number(row.token_version || 1) !== Number(payload.tv || 1)) {
          return null;
        }
      } catch {}
    }

    return {
      id: payload.sub,
      username: payload.username,
      email: payload.email,
    };
  } catch {
    return null;
  }
}

/**
 * Resolves a valid project_id that strictly exists in the database
 * to satisfy SQLite foreign key constraints:
 * FOREIGN KEY (project_id) REFERENCES projects(id)
 */
async function resolveValidProject(
  db: D1Database,
  preferredProjectId?: string | null,
  userId?: string | null
): Promise<string> {
  // 1. Try finding the preferred project
  if (preferredProjectId && preferredProjectId !== 'prj_default') {
    const row: any = await db.prepare(
      'SELECT id FROM projects WHERE id = ? LIMIT 1;'
    ).bind(preferredProjectId).first();
    if (row?.id) return row.id;
  }

  // 2. Try finding any project owned by the user
  if (userId) {
    const row: any = await db.prepare(
      'SELECT id FROM projects WHERE owner_id = ? ORDER BY created_at ASC LIMIT 1;'
    ).bind(userId).first();
    if (row?.id) return row.id;
  }

  // 3. Fallback to any project in the database
  const anyProject: any = await db.prepare(
    'SELECT id FROM projects ORDER BY created_at ASC LIMIT 1;'
  ).first();
  if (anyProject?.id) return anyProject.id;

  // 4. Guarantee project existence if table was empty (resolving owner dynamically)
  const fallbackProjectId = 'prj_default';
  let validOwnerId: string | null = userId || null;
  if (!validOwnerId) {
    const firstUser: any = await db.prepare('SELECT id FROM users ORDER BY created_at ASC LIMIT 1;').first();
    validOwnerId = firstUser?.id || null;
  }
  await db.prepare(
    `INSERT OR IGNORE INTO projects (id, name, owner_id, public_write_key, is_active)
     VALUES (?, 'Default Web Project', ?, 'pk_live_demo12345', 1);`
  ).bind(fallbackProjectId, validOwnerId).run();

  return fallbackProjectId;
}

// -------------------------------------------------------------
// POST /api/composio/connect
// Initiates OAuth connection session via Composio v3 and returns redirect URL
// -------------------------------------------------------------
composioRouter.post('/connect', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const body = await c.req.json().catch(() => ({}));
  const platform = String(body.platform || '').trim().toLowerCase();
  const validPlatforms = ['youtube', 'instagram', 'tiktok', 'facebook', 'whatsapp', 'gmail'];

  if (!platform || !validPlatforms.includes(platform)) {
    return c.json(
      {
        success: false,
        error: `Parameter "platform" tidak valid. Platform yang didukung: ${validPlatforms.join(', ')}`,
      },
      400
    );
  }

  try {
    const composioApiKey = (c.env.COMPOSIO_API_KEY || '').trim();
    if (!composioApiKey) {
      return c.json(
        {
          success: false,
          error:
            'Kunci API Composio belum diatur. Silakan tambahkan COMPOSIO_API_KEY="ak_live_..." di file backend/.env atau Cloudflare secrets.',
        },
        400
      );
    }
    const composio = getComposioClient(composioApiKey);

    // Composio v3: Create user session bound to existing stable users.id
    const sessionPayload: any = {};
    if (body.authConfigId) {
      sessionPayload.authConfigs = { [platform]: body.authConfigId };
    }
    const session = await composio.create(user.id, sessionPayload);

    // Call session.authorize with platform toolkit name
    const connectionRequest = await session.authorize(platform, {
      callbackUrl: body.callbackUrl,
    });

    const redirectUrl =
      (connectionRequest as any).redirectUrl ||
      (connectionRequest as any).redirect_url ||
      null;

    const connectedAccountId =
      (connectionRequest as any).id ||
      (connectionRequest as any).connectedAccountId ||
      (connectionRequest as any).connected_account_id ||
      `conn_${Date.now().toString(36)}`;

    const connId = `sc_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
    const projectId = String(body.projectId || body.project_id || 'prj_default').trim();
    const accountLabel = String(body.accountLabel || body.account_label || 'Akun Utama').trim();

    await ensureSocialTables(c.env.DB);

    // Store initiated connection in Cloudflare D1
    await c.env.DB.prepare(
      `INSERT INTO social_connections (id, user_id, project_id, platform, account_label, composio_connection_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'INITIATED', datetime('now'));`
    )
      .bind(connId, user.id, projectId, platform, accountLabel, connectedAccountId)
      .run();

    return c.json({
      success: true,
      data: {
        connectionId: connId,
        composioConnectionId: connectedAccountId,
        platform,
        redirectUrl,
      },
    });
  } catch (err: any) {
    console.error('[Composio Connect Error]', err.message);
    let userFriendlyError = err.message || 'Gagal memulai koneksi Composio';
    if (err.message && (err.message.includes('NoManagedAuth') || err.message.includes('no auth config'))) {
      userFriendlyError = `Konfigurasi Auth Config untuk ${platform.toUpperCase()} belum disimpan di dashboard Composio. Silakan pastikan Anda sudah memasukkan Client Key & Client Secret pada form Auth Config TikTok di dashboard Composio, lalu klik Create/Save.`;
    }
    return c.json(
      {
        success: false,
        error: userFriendlyError,
      },
      500
    );
  }
});

// -------------------------------------------------------------
// POST /api/composio/callback
// Auto-activates OAuth connection and triggers initial background sync
// -------------------------------------------------------------
composioRouter.post('/callback', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const body = await c.req.json().catch(() => ({}));
  const connectedAccountId = String(body.connectedAccountId || body.connected_account_id || '').trim();
  const platform = String(body.platform || 'youtube').trim().toLowerCase();
  const projectId = String(body.projectId || body.project_id || '').trim();
  const accountLabel = String(body.accountLabel || body.account_label || '').trim();

  try {
    await ensureSocialTables(c.env.DB);

    let accountHandle: string | null = null;
    if (c.env.COMPOSIO_API_KEY && connectedAccountId) {
      try {
        const composio = getComposioClient(c.env.COMPOSIO_API_KEY);
        const accInfo: any = await composio.connectedAccounts.get(connectedAccountId);
        accountHandle = accInfo?.userIdentifier || accInfo?.accountName || null;
      } catch (e: any) {
        console.warn('[Composio Callback] Notice: could not fetch account details:', e.message);
      }
    }

    // 1. Update status koneksi terbaru yang INITIATED menjadi ACTIVE (scoped by platform)
    await c.env.DB.prepare(
      `UPDATE social_connections 
       SET status = 'ACTIVE',
           composio_connection_id = CASE WHEN ? != '' THEN ? ELSE composio_connection_id END,
           account_handle = COALESCE(?, account_handle),
           project_id = CASE WHEN ? != '' THEN ? ELSE project_id END,
           account_label = CASE WHEN ? != '' THEN ? ELSE account_label END,
           last_synced_at = datetime('now')
       WHERE id IN (
         SELECT id FROM social_connections 
         WHERE user_id = ? 
           AND (composio_connection_id = ? OR (platform = ? AND status = 'INITIATED'))
         ORDER BY created_at DESC LIMIT 1
       );`
    )
      .bind(
        connectedAccountId,
        connectedAccountId,
        accountHandle,
        projectId,
        projectId,
        accountLabel,
        accountLabel,
        user.id,
        connectedAccountId,
        platform
      )
      .run();

    // 2. Bersihkan koneksi INITIATED duplikat yang belum selesai
    await c.env.DB.prepare(
      `DELETE FROM social_connections 
       WHERE user_id = ? AND platform = ? AND status = 'INITIATED';`
    )
      .bind(user.id, platform)
      .run();

    // 3. Jalankan sinkronisasi metrik pertama secara instan
    await handleSocialMediaSync({
      DB: c.env.DB,
      COMPOSIO_API_KEY: c.env.COMPOSIO_API_KEY,
    });

    return c.json({
      success: true,
      message: 'Koneksi akun media sosial berhasil diverifikasi dan disinkronkan secara otomatis!',
      data: {
        status: 'ACTIVE',
        connectedAccountId,
        accountHandle,
      },
    });
  } catch (err: any) {
    console.error('[Composio Callback Error]', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

// -------------------------------------------------------------
// GET /api/composio/status
// Returns all active / connected social media accounts for authenticated user
// -------------------------------------------------------------
composioRouter.get('/status', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  try {
    await ensureSocialTables(c.env.DB);

    const reqProjectId = c.req.query('projectId');
    let query = `
      SELECT id, user_id, project_id, platform, account_label, composio_connection_id, account_handle, status, last_synced_at, created_at
      FROM social_connections
      WHERE user_id = ?
    `;
    const params: any[] = [user.id];

    if (reqProjectId) {
      query += ` AND (project_id = ? OR project_id IS NULL)`;
      params.push(reqProjectId);
    }

    query += ` ORDER BY created_at DESC;`;

    const { results } = await c.env.DB.prepare(query)
      .bind(...params)
      .all();

    // Auto-reconcile any INITIATED connections against Composio in case OAuth completed in another tab
    const initiatedRows = (results || []).filter(
      (r: any) => r.status === 'INITIATED' && r.composio_connection_id
    );
    if (initiatedRows.length > 0 && c.env.COMPOSIO_API_KEY) {
      try {
        const composio = getComposioClient(c.env.COMPOSIO_API_KEY);
        let listedAccounts: any[] | null = null;

        await Promise.all(
          initiatedRows.map(async (row: any) => {
            try {
              let matchedAccount: any = null;
              if (!String(row.composio_connection_id).startsWith('conn_')) {
                const accInfo: any = await composio.connectedAccounts
                  .get(row.composio_connection_id)
                  .catch(() => null);
                if (String(accInfo?.status || '').toUpperCase() === 'ACTIVE') {
                  matchedAccount = accInfo;
                }
              }

              // Fallback: if stored ID was a synthetic conn_... placeholder, match via user's active Composio accounts
              if (!matchedAccount) {
                if (listedAccounts === null) {
                  const listRes: any = await composio.connectedAccounts
                    .list({ userIds: [user.id] })
                    .catch(() => null);
                  listedAccounts = Array.isArray(listRes?.items)
                    ? listRes.items
                    : Array.isArray(listRes)
                    ? listRes
                    : [];
                }
                const targetPlat = String(row.platform || '').toLowerCase();
                matchedAccount = (listedAccounts || []).find((acc: any) => {
                  const accPlat = String(
                    acc?.toolkit?.slug ||
                      acc?.toolkitSlug ||
                      acc?.authConfig?.toolkit?.slug ||
                      acc?.appName ||
                      acc?.appUniqueId ||
                      ''
                  ).toLowerCase();
                  return (
                    (accPlat === targetPlat || accPlat.includes(targetPlat)) &&
                    String(acc?.status || '').toUpperCase() === 'ACTIVE'
                  );
                });
              }

              if (matchedAccount) {
                const realConnId = matchedAccount.id || row.composio_connection_id;
                const resolvedHandle =
                  (await resolveComposioAccountHandle(
                    composio,
                    row.platform,
                    realConnId,
                    user.id,
                    matchedAccount
                  )) ||
                  row.account_handle ||
                  null;
                await c.env.DB.prepare(
                  `UPDATE social_connections
                   SET status = 'ACTIVE',
                       composio_connection_id = ?,
                       account_handle = COALESCE(?, account_handle),
                       last_synced_at = datetime('now')
                   WHERE id = ?;`
                )
                  .bind(realConnId, resolvedHandle, row.id)
                  .run();
                row.status = 'ACTIVE';
                row.composio_connection_id = realConnId;
                row.account_handle = resolvedHandle;
                row.last_synced_at = new Date().toISOString();
              }
            } catch {
              // Ignore transient lookup errors for incomplete OAuth attempts
            }
          })
        );
      } catch {}
    }

    // Backfill missing account_handle for already-ACTIVE connections (e.g. Facebook Page/User name)
    const missingHandleActive = (results || []).filter(
      (r: any) => r.status === 'ACTIVE' && !r.account_handle && r.composio_connection_id
    );
    if (missingHandleActive.length > 0 && c.env.COMPOSIO_API_KEY) {
      try {
        const composio = getComposioClient(c.env.COMPOSIO_API_KEY);
        await Promise.all(
          missingHandleActive.map(async (row: any) => {
            try {
              const accInfo: any = !String(row.composio_connection_id).startsWith('conn_')
                ? await composio.connectedAccounts.get(row.composio_connection_id).catch(() => null)
                : null;
              const resolved = await resolveComposioAccountHandle(
                composio,
                row.platform,
                row.composio_connection_id,
                user.id,
                accInfo
              );
              if (resolved) {
                await c.env.DB.prepare(
                  `UPDATE social_connections SET account_handle = ? WHERE id = ?;`
                )
                  .bind(resolved, row.id)
                  .run();
                row.account_handle = resolved;
              }
            } catch {}
          })
        );
      } catch {}
    }

    return c.json({
      success: true,
      count: results.length,
      data: results.map((r: any) => ({
        ...r,
        last_synced_at: formatIsoUtc(r.last_synced_at),
        created_at: formatIsoUtc(r.created_at),
      })),
    });
  } catch (err: any) {
    console.error('[Composio Status Error]', err.message);
    return c.json(
      {
        success: false,
        error: err.message || 'Gagal memuat status koneksi media sosial',
      },
      500
    );
  }
});

// -------------------------------------------------------------
// GET /api/composio/metrics
// Returns aggregated metrics and time-series history for all active connections
// -------------------------------------------------------------
composioRouter.get('/metrics', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  try {
    await ensureSocialTables(c.env.DB);

    // 1. Ambil seluruh akun media sosial aktif milik user ini
    const reqProjectId = c.req.query('projectId');
    let connQuery = `
      SELECT id, user_id, project_id, platform, account_label, composio_connection_id, account_handle, status, last_synced_at, created_at
      FROM social_connections
      WHERE user_id = ? AND status = 'ACTIVE'
    `;
    const connParams: any[] = [user.id];
    if (reqProjectId) {
      connQuery += ` AND (project_id = ? OR project_id IS NULL)`;
      connParams.push(reqProjectId);
    }
    connQuery += ` ORDER BY created_at DESC;`;

    const { results: connections } = await c.env.DB.prepare(connQuery)
      .bind(...connParams)
      .all<any>();

    if (!connections || connections.length === 0) {
      return c.json({
        success: true,
        hasConnections: false,
        summary: null,
        history: [],
      });
    }

    const reqConnectionId = c.req.query('connectionId');
    const reqPlatform = c.req.query('platform');

    let primaryAccount = connections[0];
    if (reqConnectionId) {
      const match = connections.find((c: any) => c.id === reqConnectionId);
      if (match) primaryAccount = match;
    } else if (reqPlatform) {
      const match = connections.find((c: any) => c.platform.toLowerCase() === reqPlatform.toLowerCase());
      if (match) primaryAccount = match;
    }

    // 2. Filter periode dan ambil data metrik time-series terfokus untuk akun yang dipilih
    const reqPeriod = c.req.query('period');
    const reqStartDate = c.req.query('startDate');
    const reqEndDate = c.req.query('endDate');
    const { startIso, endIso } = parseDatePeriod(reqPeriod, reqStartDate, reqEndDate);

    let histQuery = `
      SELECT h.connection_id, h.platform, h.metric_type, h.metric_value, h.snapshot_date, h.recorded_at
      FROM social_metrics_history h
      WHERE h.connection_id = ?
    `;
    const histParams: any[] = [primaryAccount.id];
    if (startIso) {
      histQuery += ` AND h.snapshot_date >= ?`;
      histParams.push(startIso.split('T')[0]);
    }
    if (endIso) {
      histQuery += ` AND h.snapshot_date <= ?`;
      histParams.push(endIso.split('T')[0]);
    }
    histQuery += ` ORDER BY h.snapshot_date ASC, h.id ASC;`;

    const { results: historyRows } = await c.env.DB.prepare(histQuery)
      .bind(...histParams)
      .all<any>();

    // 3. Ekstrak nilai metrik terbaru
    let latestSubscribers = 0;
    let latestViews = 0;
    let latestVideos = 0;

    historyRows.forEach((row: any) => {
      if (row.metric_type === 'subscribers') latestSubscribers = Number(row.metric_value);
      if (row.metric_type === 'views') latestViews = Number(row.metric_value);
      if (row.metric_type === 'videos_count') latestVideos = Number(row.metric_value);
    });

    // Fallback defensif: Jika latestViews bernilai 0 di history, ambil akumulasi views riil dari tabel social_posts
    if (latestViews === 0 && primaryAccount?.id) {
      const aggRes: any = await c.env.DB.prepare(
        `SELECT COALESCE(SUM(views_count), 0) as total_views, COUNT(*) as total_posts FROM social_posts WHERE connection_id = ?;`
      ).bind(primaryAccount.id).first().catch(() => null);
      if (aggRes && Number(aggRes.total_views || 0) > 0) {
        latestViews = Number(aggRes.total_views);
      }
      if (latestVideos === 0 && aggRes && Number(aggRes.total_posts || 0) > 0) {
        latestVideos = Number(aggRes.total_posts);
      }
    }

    // Format data time-series per tanggal untuk konsumsi grafik Chart.js
    const dailyMap: Record<string, { date: string; subscribers: number; views: number }> = {};
    historyRows.forEach((row: any) => {
      const d = row.snapshot_date;
      if (!dailyMap[d]) {
        dailyMap[d] = { date: d, subscribers: 0, views: 0 };
      }
      if (row.metric_type === 'subscribers') {
        dailyMap[d].subscribers = Number(row.metric_value);
      }
      if (row.metric_type === 'views') {
        dailyMap[d].views = Number(row.metric_value);
      }
    });

    const timeSeries = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date));

    // Fallback timeSeries: jika entri hari terakhir memiliki views 0 tapi latestViews > 0, selaraskan dengan latestViews
    if (timeSeries.length > 0 && timeSeries[timeSeries.length - 1].views === 0 && latestViews > 0) {
      timeSeries[timeSeries.length - 1].views = latestViews;
    }

    // Hitung pertumbuhan subscriber/follower (growth delta) dari data riil yang terekam
    let growthDelta = 'Hari ke-1 (Mulai Pelacakan)';
    if (timeSeries.length >= 2) {
      const first = timeSeries[0].subscribers;
      const last = timeSeries[timeSeries.length - 1].subscribers;
      if (first > 0) {
        const diff = last - first;
        const pct = ((diff / first) * 100).toFixed(1);
        growthDelta = diff >= 0 ? `+${pct}% (${timeSeries.length} hari)` : `${pct}% (${timeSeries.length} hari)`;
      } else {
        growthDelta = `+${last} baru`;
      }
    }

    return c.json({
      success: true,
      hasConnections: true,
      connectionsCount: connections.length,
      connections: connections.map((conn: any) => ({
        id: conn.id,
        platform: conn.platform,
        accountHandle: conn.account_handle || null,
        accountLabel: conn.account_label || 'Akun Utama',
        projectId: conn.project_id || null,
        lastSyncedAt: formatIsoUtc(conn.last_synced_at),
        createdAt: formatIsoUtc(conn.created_at),
      })),
      primaryAccount: {
        ...primaryAccount,
        accountLabel: primaryAccount.account_label || 'Akun Utama',
        last_synced_at: formatIsoUtc(primaryAccount.last_synced_at),
        created_at: formatIsoUtc(primaryAccount.created_at),
      },
      summary: {
        connectionId: primaryAccount.id,
        subscribers: latestSubscribers,
        views: latestViews,
        videos: latestVideos,
        growthRate: growthDelta,
        lastSyncedAt: formatIsoUtc(primaryAccount?.last_synced_at),
        platform: primaryAccount?.platform,
        accountHandle: primaryAccount?.account_handle || null,
        accountLabel: primaryAccount?.account_label || 'Akun Utama',
      },
      timeSeries,
    });
  } catch (err: any) {
    console.error('[Composio Metrics Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal memuat metrik media sosial' },
      500
    );
  }
});

// -------------------------------------------------------------
// POST /api/composio/sync
// Manually triggers social media metrics synchronization for testing
// -------------------------------------------------------------
composioRouter.post('/sync', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  try {
    const body = await c.req.json().catch(() => ({}));
    const targetConnectionId = c.req.query('connectionId') || body.connectionId;

    await handleSocialMediaSync({
      DB: c.env.DB,
      COMPOSIO_API_KEY: c.env.COMPOSIO_API_KEY,
    }, targetConnectionId, true);

    return c.json({
      success: true,
      message: 'Sinkronisasi metrik media sosial berhasil dijalankan',
    });
  } catch (err: any) {
    console.error('[Composio Manual Sync Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal menjalankan sinkronisasi' },
      500
    );
  }
});

// -------------------------------------------------------------
// GET /api/composio/posts
// Mengambil daftar analisa per video / postingan dengan metrik minimal: views, likes, comments
// -------------------------------------------------------------
composioRouter.get('/posts', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const filterPlatform = c.req.query('platform');
  const sortBy = c.req.query('sort') || 'recent';

  try {
    await ensureSocialTables(c.env.DB);

    // Ambil koneksi akun aktif pengguna
    const { results: connections } = await c.env.DB.prepare(
      `SELECT id, platform, account_handle, composio_connection_id, user_id 
       FROM social_connections 
       WHERE user_id = ? AND status IN ('ACTIVE', 'INITIATED');`
    )
      .bind(user.id)
      .all<any>();

    if (!connections || connections.length === 0) {
      return c.json({
        success: true,
        hasConnections: false,
        posts: [],
        summary: {
          totalPosts: 0,
          totalViews: 0,
          totalLikes: 0,
          totalComments: 0,
          totalShares: 0,
          avgEngagementRate: '0%',
        },
      });
    }

    let composio = null;
    if (c.env.COMPOSIO_API_KEY) {
      try {
        composio = getComposioClient(c.env.COMPOSIO_API_KEY);
      } catch (err: any) {
        console.warn('[Composio Client Init Notice]:', err.message);
      }
    }

    const reqProjectId = c.req.query('projectId');
    const reqConnectionId = c.req.query('connectionId');

    // Sinkronisasi inisial cerdas: Hanya jalankan sinkronisasi background jika koneksi belum memiliki postingan sama sekali
    const targetConns = reqConnectionId
      ? connections.filter((conn: any) => conn.id === reqConnectionId)
      : connections;

    for (const conn of targetConns) {
      const existingCountRes: any = await c.env.DB.prepare(
        `SELECT COUNT(*) as count FROM social_posts WHERE connection_id = ?;`
      ).bind(conn.id).first().catch(() => null);
      if (!existingCountRes || Number(existingCountRes.count || 0) === 0) {
        await syncSocialPostsForConnection(c.env, conn, composio, false);
      }
    }

    // Susun query pengambilan data
    let query = `
      SELECT p.id, p.connection_id, p.platform, p.platform_post_id, p.title_or_caption,
             p.thumbnail_url, p.permalink, p.published_at, p.views_count, p.likes_count,
             p.comments_count, p.shares_count, p.additional_metrics, p.last_synced_at,
             c.account_handle, c.account_label, c.project_id
      FROM social_posts p
      JOIN social_connections c ON p.connection_id = c.id
      WHERE c.user_id = ?
    `;
    const params: any[] = [user.id];

    if (reqProjectId) {
      query += ` AND (c.project_id = ? OR c.project_id IS NULL)`;
      params.push(reqProjectId);
    }

    if (reqConnectionId) {
      const targetConn = connections.find((conn: any) => conn.id === reqConnectionId);
      // Jika ada filterPlatform spesifik (misal 'youtube') tapi targetConn platformnya berbeda (misal 'instagram'),
      // jangan kunci connection_id agar postingan platform yang dipilih tetap dapat tampil di workspace!
      if (!filterPlatform || filterPlatform === 'all' || (targetConn && targetConn.platform?.toLowerCase() === filterPlatform.toLowerCase())) {
        query += ` AND p.connection_id = ?`;
        params.push(reqConnectionId);
      }
    }

    if (filterPlatform && filterPlatform !== 'all') {
      query += ` AND p.platform = ?`;
      params.push(filterPlatform.toLowerCase());
    }

    // Penyaringan Rentang Waktu / Periode Unggahan Konten (published_at)
    const reqPeriod = c.req.query('period');
    const reqStartDate = c.req.query('startDate');
    const reqEndDate = c.req.query('endDate');
    const { startIso, endIso } = parseDatePeriod(reqPeriod, reqStartDate, reqEndDate);

    if (startIso) {
      query += ` AND p.published_at >= ?`;
      params.push(startIso);
    }
    if (endIso) {
      query += ` AND p.published_at <= ?`;
      params.push(endIso);
    }

    if (sortBy === 'views') {
      query += ` ORDER BY p.views_count DESC, p.published_at DESC`;
    } else if (sortBy === 'likes') {
      query += ` ORDER BY p.likes_count DESC, p.published_at DESC`;
    } else if (sortBy === 'comments') {
      query += ` ORDER BY p.comments_count DESC, p.published_at DESC`;
    } else {
      query += ` ORDER BY p.published_at DESC, p.views_count DESC`;
    }

    const { results: rows } = await c.env.DB.prepare(query)
      .bind(...params)
      .all<any>();

    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;

    const posts = (rows || []).map((r: any) => {
      const views = Number(r.views_count || 0);
      const likes = Number(r.likes_count || 0);
      const comments = Number(r.comments_count || 0);
      const shares = Number(r.shares_count || 0);

      totalViews += views;
      totalLikes += likes;
      totalComments += comments;
      totalShares += shares;

      let extras: any = {};
      if (r.additional_metrics) {
        try {
          extras = typeof r.additional_metrics === 'string' ? JSON.parse(r.additional_metrics) : r.additional_metrics;
        } catch {}
      }

      const calculatedRate = views > 0 ? (((likes + comments) / views) * 100).toFixed(1) + '%' : '0%';

      return {
        id: r.id,
        connectionId: r.connection_id,
        platform: r.platform,
        platformPostId: r.platform_post_id,
        titleOrCaption: r.title_or_caption,
        thumbnailUrl: r.thumbnail_url,
        permalink: r.permalink,
        publishedAt: formatIsoUtc(r.published_at) || r.published_at,
        viewsCount: views,
        likesCount: likes,
        commentsCount: comments,
        sharesCount: shares,
        engagementRate: extras.engagement_rate || calculatedRate,
        additionalMetrics: extras,
        accountHandle: r.account_handle,
        accountLabel: r.account_label || 'Akun Utama',
        projectId: r.project_id || null,
        lastSyncedAt: formatIsoUtc(r.last_synced_at),
      };
    });

    const avgEngagementRate =
      totalViews > 0
        ? (((totalLikes + totalComments) / totalViews) * 100).toFixed(1) + '%'
        : '0%';

    return c.json({
      success: true,
      hasConnections: true,
      posts,
      summary: {
        totalPosts: posts.length,
        totalViews,
        totalLikes,
        totalComments,
        totalShares,
        avgEngagementRate,
      },
    });
  } catch (err: any) {
    console.error('[Composio Posts Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal memuat analitik postingan' },
      500
    );
  }
});

// -------------------------------------------------------------
// POST /api/composio/posts/sync
// Force sync konten video dan postingan media sosial
// -------------------------------------------------------------
composioRouter.post('/posts/sync', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  try {
    await ensureSocialTables(c.env.DB);

    const body = await c.req.json().catch(() => ({}));
    const targetConnectionId = c.req.query('connectionId') || body.connectionId;
    const targetProjectId = c.req.query('projectId') || body.projectId;

    let query = `SELECT id, platform, account_handle, composio_connection_id, user_id, project_id 
                 FROM social_connections 
                 WHERE user_id = ? AND status IN ('ACTIVE', 'INITIATED')`;
    const params: any[] = [user.id];
    if (targetConnectionId && targetConnectionId !== 'all') {
      query += ` AND id = ?;`;
      params.push(targetConnectionId);
    } else if (targetProjectId && targetProjectId !== 'all') {
      query += ` AND (project_id = ? OR project_id IS NULL OR project_id = 'prj_default');`;
      params.push(targetProjectId);
    } else {
      query += `;`;
    }

    const { results: connections } = await c.env.DB.prepare(query)
      .bind(...params)
      .all<any>();

    if (!connections || connections.length === 0) {
      return c.json({
        success: false,
        error: 'Tidak ditemukan akun media sosial aktif di workspace ini. Silakan hubungkan akun di menu Manajemen & Integrasi.',
      }, 404);
    }

    let composio = null;
    if (c.env.COMPOSIO_API_KEY) {
      try {
        composio = getComposioClient(c.env.COMPOSIO_API_KEY);
      } catch (err: any) {
        console.warn('[Composio Client Init Notice]:', err.message);
      }
    }

    let totalSynced = 0;
    const warnings: string[] = [];

    for (const conn of connections) {
      const syncRes = await syncSocialPostsForConnection(c.env, conn, composio, true);
      if (syncRes && syncRes.count) totalSynced += syncRes.count;
      if (syncRes && syncRes.warning) warnings.push(syncRes.warning);

      // Auto-heal: Segarkan thumbnail kadaluarsa untuk postingan lama Instagram dalam 1 panggilan batch efisien
      if (conn.platform === 'instagram' && composio) {
        try {
          const { results: existingPosts } = await c.env.DB.prepare(
            `SELECT id, platform_post_id, thumbnail_url FROM social_posts 
             WHERE connection_id = ? 
             ORDER BY published_at DESC 
             LIMIT 100;`
          ).bind(conn.id).all<any>();

          if (existingPosts && existingPosts.length > 0) {
            const needRefresh = existingPosts.filter((p: any) => isInstagramUrlExpired(p.thumbnail_url)).slice(0, 50);
            if (needRefresh.length > 0) {
              const objectIds = needRefresh.map((p: any) => p.platform_post_id);
              const nodeRes: any = await composio.tools.execute('INSTAGRAM_GET_MULTIPLE_NODES', {
                connectedAccountId: conn.composio_connection_id,
                userId: conn.user_id,
                arguments: {
                  object_ids: objectIds,
                  fields: 'id,thumbnail_url,media_url',
                },
              }).catch(() => null);

              const objects = nodeRes?.data?.objects || {};
              const updateStatements: any[] = [];
              for (const post of needRefresh) {
                const node = objects[post.platform_post_id];
                let freshUrl = node?.thumbnail_url || node?.media_url;
                if (freshUrl) {
                  // Simpan permanen ke Cloudflare R2 jika tersedia
                  if (c.env.MEDIA_BUCKET) {
                    try {
                      const r2Url = await mirrorThumbnailToR2(c.env, conn.platform, post.platform_post_id, freshUrl);
                      if (r2Url) freshUrl = r2Url;
                    } catch {}
                  }
                  updateStatements.push(
                    c.env.DB.prepare(
                      `UPDATE social_posts SET thumbnail_url = ?, last_synced_at = datetime('now') WHERE id = ?;`
                    ).bind(freshUrl, post.id)
                  );
                }
              }
              if (updateStatements.length > 0) {
                await c.env.DB.batch(updateStatements);
                console.log(`[Posts Sync] Auto-healed ${updateStatements.length} expired thumbnails for ${conn.account_handle}`);
              }
            }
          }
        } catch (healErr: any) {
          console.warn('[Posts Sync Auto-Heal Notice]:', healErr.message);
        }
      }
    }

    // Jika terjadi penolakan dari API upstream (misal token expired) dan tidak ada konten baru terambil
    if (warnings.length > 0 && totalSynced === 0) {
      return c.json({
        success: false,
        error: warnings.join('; '),
      }, 400);
    }

    return c.json({
      success: true,
      message: totalSynced > 0
        ? `Performa video dan postingan berhasil disinkronkan (${totalSynced} konten diproses).`
        : 'Performa postingan telah diselaraskan dengan database.',
      warning: warnings.length > 0 ? warnings.join('; ') : undefined,
    });
  } catch (err: any) {
    console.error('[Composio Posts Sync Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal menyinkronkan postingan' },
      500
    );
  }
});

// -------------------------------------------------------------
// POST /api/composio/posts/:postId/refresh-thumbnail
// Menyegarkan URL thumbnail/media yang kedaluwarsa untuk postingan spesifik (On-Demand)
// -------------------------------------------------------------
composioRouter.post('/posts/:postId/refresh-thumbnail', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const postId = c.req.param('postId');

  try {
    await ensureSocialTables(c.env.DB);

    // Cari postingan berdasarkan id internal atau platform_post_id
    const post: any = await c.env.DB.prepare(
      `SELECT p.id, p.connection_id, p.platform, p.platform_post_id, p.thumbnail_url, p.permalink,
              c.composio_connection_id, c.account_handle, c.user_id
       FROM social_posts p
       JOIN social_connections c ON p.connection_id = c.id
       WHERE (p.id = ? OR p.platform_post_id = ?) AND c.user_id = ?;`
    )
      .bind(postId, postId, user.id)
      .first();

    if (!post) {
      return c.json({ success: false, error: 'Postingan tidak ditemukan' }, 404);
    }

    let freshThumbnailUrl: string | null = null;

    if (post.platform === 'youtube') {
      freshThumbnailUrl = `https://i.ytimg.com/vi/${post.platform_post_id}/hqdefault.jpg`;
    } else if (post.platform === 'instagram') {
      if (!c.env.COMPOSIO_API_KEY) {
        return c.json({ success: false, error: 'COMPOSIO_API_KEY belum dikonfigurasi' }, 500);
      }
      const composio = getComposioClient(c.env.COMPOSIO_API_KEY);
      const res: any = await composio.tools.execute('INSTAGRAM_GET_MULTIPLE_NODES', {
        connectedAccountId: post.composio_connection_id,
        userId: post.user_id,
        arguments: {
          object_ids: [post.platform_post_id],
          fields: 'id,thumbnail_url,media_url,permalink,caption',
        },
      });

      const node = res?.data?.objects?.[post.platform_post_id];
      freshThumbnailUrl = node?.thumbnail_url || node?.media_url || null;
    }

    if (!freshThumbnailUrl) {
      return c.json({
        success: false,
        error: 'Media URL tidak dapat disegarkan dari platform saat ini',
        postId: post.id,
      }, 200);
    }

    // Simpan permanen ke Cloudflare R2 jika tersedia
    if (c.env.MEDIA_BUCKET) {
      try {
        const r2Url = await mirrorThumbnailToR2(c.env, post.platform, post.platform_post_id, freshThumbnailUrl);
        if (r2Url) freshThumbnailUrl = r2Url;
      } catch (err: any) {
        console.warn('[Refresh Thumbnail] R2 mirror notice:', err.message);
      }
    }

    await c.env.DB.prepare(
      `UPDATE social_posts SET thumbnail_url = ?, last_synced_at = datetime('now') WHERE id = ?;`
    ).bind(freshThumbnailUrl, post.id).run();

    return c.json({
      success: true,
      postId: post.id,
      thumbnailUrl: freshThumbnailUrl,
      message: 'Thumbnail berhasil disegarkan',
    });
  } catch (err: any) {
    console.error('[Refresh Thumbnail Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal menyegarkan thumbnail' },
      500
    );
  }
});

// -------------------------------------------------------------
// POST /api/composio/posts/refresh-thumbnails-batch
// Menyegarkan hingga 50 thumbnail sekaligus dalam 1 panggilan API efisien
// -------------------------------------------------------------
composioRouter.post('/posts/refresh-thumbnails-batch', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  try {
    await ensureSocialTables(c.env.DB);
    const body = await c.req.json().catch(() => ({}));
    const postIds: string[] = Array.isArray(body.postIds) ? body.postIds.slice(0, 50) : [];

    if (postIds.length === 0) {
      return c.json({ success: false, error: 'Daftar postIds tidak boleh kosong' }, 400);
    }

    const placeholders = postIds.map(() => '?').join(',');
    const { results: posts } = await c.env.DB.prepare(
      `SELECT p.id, p.connection_id, p.platform, p.platform_post_id, p.thumbnail_url,
              c.composio_connection_id, c.account_handle, c.user_id
       FROM social_posts p
       JOIN social_connections c ON p.connection_id = c.id
       WHERE (p.id IN (${placeholders}) OR p.platform_post_id IN (${placeholders}))
         AND c.user_id = ?;`
    )
      .bind(...postIds, ...postIds, user.id)
      .all<any>();

    if (!posts || posts.length === 0) {
      return c.json({ success: true, updatedCount: 0, updatedMap: {} });
    }

    let composio = null;
    if (c.env.COMPOSIO_API_KEY) {
      composio = getComposioClient(c.env.COMPOSIO_API_KEY);
    }

    const updatedMap: Record<string, string> = {};
    const updateStatements: any[] = [];

    const byConn: Record<string, any[]> = {};
    for (const post of posts) {
      if (!byConn[post.connection_id]) byConn[post.connection_id] = [];
      byConn[post.connection_id].push(post);
    }

    for (const connPosts of Object.values(byConn)) {
      const sample = connPosts[0];
      if (sample.platform === 'instagram' && composio) {
        const objectIds = connPosts.map((p: any) => p.platform_post_id);
        const res: any = await composio.tools.execute('INSTAGRAM_GET_MULTIPLE_NODES', {
          connectedAccountId: sample.composio_connection_id,
          userId: sample.user_id,
          arguments: {
            object_ids: objectIds,
            fields: 'id,thumbnail_url,media_url,permalink,caption',
          },
        }).catch((err: any) => {
          console.warn('[Batch Refresh] Instagram node fetch notice:', err.message);
          return null;
        });

        const objects = res?.data?.objects || {};
        for (const post of connPosts) {
          const node = objects[post.platform_post_id];
          let freshUrl = node?.thumbnail_url || node?.media_url;
          if (freshUrl) {
            if (c.env.MEDIA_BUCKET) {
              try {
                const r2Url = await mirrorThumbnailToR2(c.env, sample.platform, post.platform_post_id, freshUrl);
                if (r2Url) freshUrl = r2Url;
              } catch {}
            }
            updatedMap[post.id] = freshUrl;
            updateStatements.push(
              c.env.DB.prepare(
                `UPDATE social_posts SET thumbnail_url = ?, last_synced_at = datetime('now') WHERE id = ?;`
              ).bind(freshUrl, post.id)
            );
          }
        }
      } else if (sample.platform === 'youtube') {
        for (const post of connPosts) {
          const ytUrl = `https://i.ytimg.com/vi/${post.platform_post_id}/hqdefault.jpg`;
          updatedMap[post.id] = ytUrl;
          updateStatements.push(
            c.env.DB.prepare(
              `UPDATE social_posts SET thumbnail_url = ?, last_synced_at = datetime('now') WHERE id = ?;`
            ).bind(ytUrl, post.id)
          );
        }
      }
    }

    if (updateStatements.length > 0) {
      await c.env.DB.batch(updateStatements);
    }

    return c.json({
      success: true,
      updatedCount: Object.keys(updatedMap).length,
      updatedMap,
    });
  } catch (err: any) {
    console.error('[Batch Refresh Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal menyegarkan batch thumbnail' },
      500
    );
  }
});

// -------------------------------------------------------------
// GET /api/composio/posts/:postId/comments
// Mengambil daftar komentar riil untuk postingan atau video spesifik
// -------------------------------------------------------------
composioRouter.get('/posts/:postId/comments', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const postId = c.req.param('postId');

  try {
    await ensureSocialTables(c.env.DB);

    // Ambil data postingan dan koneksi terkait
    const post: any = await c.env.DB.prepare(
      `SELECT p.id, p.connection_id, p.platform, p.platform_post_id, p.title_or_caption,
              p.thumbnail_url, p.permalink, p.comments_count,
              c.composio_connection_id, c.account_handle, c.user_id
       FROM social_posts p
       JOIN social_connections c ON p.connection_id = c.id
       WHERE p.id = ? AND c.user_id = ?;`
    )
      .bind(postId, user.id)
      .first();

    if (!post) {
      return c.json(
        { success: false, error: 'Postingan tidak ditemukan atau tidak memiliki akses' },
        404
      );
    }

    let comments: any[] = [];
    const platform = (post.platform || '').toLowerCase();

    if (c.env.COMPOSIO_API_KEY && post.composio_connection_id) {
      const composio = getComposioClient(c.env.COMPOSIO_API_KEY);

      if (platform === 'instagram') {
        const res: any = await composio.tools.execute('INSTAGRAM_GET_IG_MEDIA_COMMENTS', {
          connectedAccountId: post.composio_connection_id,
          userId: post.user_id,
          arguments: {
            ig_media_id: post.platform_post_id,
            fields: 'id,text,username,from,timestamp,like_count',
          },
        }).catch((err: any) => {
          console.warn('[Composio Comments Error]', err.message);
          return null;
        });

        if (res && res.data && Array.isArray(res.data.data)) {
          comments = res.data.data.map((item: any) => {
            const rawUsername =
              item.from?.username ||
              item.username ||
              item.user?.username ||
              null;

            return {
              id: item.id,
              text: item.text || '',
              username: rawUsername || 'Pengguna Instagram',
              timestamp: item.timestamp,
              likeCount: Number(item.like_count || 0),
            };
          });
        }
      } else if (platform === 'youtube') {
        const res: any = await composio.tools.execute('YOUTUBE_LIST_COMMENT_THREADS', {
          connectedAccountId: post.composio_connection_id,
          userId: post.user_id,
          arguments: {
            part: 'snippet',
            videoId: post.platform_post_id,
            maxResults: 50,
          },
        }).catch((err: any) => {
          console.warn('[Composio YouTube Comments Error]', err.message);
          return null;
        });

        if (res && res.data && Array.isArray(res.data.items)) {
          comments = res.data.items.map((item: any) => {
            const snip = item.snippet?.topLevelComment?.snippet || {};
            return {
              id: item.id || snip.id,
              text: snip.textDisplay || snip.textOriginal || '',
              username: snip.authorDisplayName || 'Pengguna YouTube',
              timestamp: snip.publishedAt,
              likeCount: Number(snip.likeCount || 0),
            };
          });
        }
      } else if (platform === 'tiktok') {
        try {
          const proxyRes: any = await composio.tools.proxyExecute({
            connectedAccountId: post.composio_connection_id,
            userId: post.user_id,
            endpoint: '/v2/video/comment/list/?fields=id,text,create_time,like_count,reply_count',
            method: 'POST',
            body: {
              video_id: post.platform_post_id,
              max_count: 30,
            },
          }).catch((err: any) => {
            console.warn('[Composio TikTok Comments Notice]', err.message);
            return null;
          });

          const ttComments = proxyRes?.data?.data?.comments || proxyRes?.data?.comments || [];
          if (Array.isArray(ttComments)) {
            comments = ttComments.map((item: any) => {
              const rawUsername =
                item.user?.display_name ||
                item.user?.username ||
                item.user_name ||
                null;
              const dateIso = item.create_time
                ? new Date(Number(item.create_time) * 1000).toISOString()
                : new Date().toISOString();

              return {
                id: item.id || `tt_cmt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                text: item.text || '',
                username: rawUsername || 'Pengguna TikTok',
                timestamp: dateIso,
                likeCount: Number(item.like_count || 0),
              };
            });
          }
        } catch (ttErr: any) {
          console.warn('[TikTok Comments Exception]', ttErr.message);
        }
      }
    }

    // Analisis Sentimen untuk Setiap Komentar
    let positiveCount = 0;
    let neutralCount = 0;
    let negativeCount = 0;
    let scoreSum = 0;

    const enrichedComments = comments.map((item: any) => {
      const sentiment = analyzeSentiment(item.text);
      if (sentiment.sentiment === 'positive') positiveCount++;
      else if (sentiment.sentiment === 'negative') negativeCount++;
      else neutralCount++;
      scoreSum += sentiment.score;

      return {
        ...item,
        sentiment: sentiment.sentiment,
        sentimentScore: sentiment.score,
        sentimentScorePct: sentiment.scorePct,
        sentimentLabel: sentiment.label,
        matchedKeywords: sentiment.matchedKeywords,
      };
    });

    const totalCount = enrichedComments.length;
    const avgScore = totalCount > 0 ? Number((scoreSum / totalCount).toFixed(2)) : 0;
    const avgScorePct = totalCount > 0 ? Math.round(((avgScore + 1) / 2) * 100) : 50;

    let postSentimentLabel = 'Netral';
    if (avgScore > 0.15) postSentimentLabel = avgScore > 0.5 ? 'Sangat Positif' : 'Positif';
    else if (avgScore < -0.15) postSentimentLabel = avgScore < -0.5 ? 'Perlu Perhatian' : 'Kritik';

    return c.json({
      success: true,
      postId: post.id,
      platform: post.platform,
      titleOrCaption: post.title_or_caption,
      thumbnailUrl: post.thumbnail_url,
      totalComments: enrichedComments.length,
      postSentiment: {
        score: avgScore,
        scorePct: avgScorePct,
        label: postSentimentLabel,
        positiveCount,
        neutralCount,
        negativeCount,
        positivePct: totalCount > 0 ? Math.round((positiveCount / totalCount) * 100) : 0,
        neutralPct: totalCount > 0 ? Math.round((neutralCount / totalCount) * 100) : 0,
        negativePct: totalCount > 0 ? Math.round((negativeCount / totalCount) * 100) : 0,
      },
      comments: enrichedComments,
    });
  } catch (err: any) {
    console.error('[Get Post Comments Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal mengambil komentar postingan' },
      500
    );
  }
});

// -------------------------------------------------------------
// GET /api/composio/insights
// Intelijensi Konten Berbasis AI: Analisis Sentimen Komentar,
// Pola Waktu Unggah Terbaik (Timing Matrix), dan Rekomendasi Taktis
// -------------------------------------------------------------
composioRouter.get('/insights', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const reqPlatform = c.req.query('platform');
  const reqConnectionId = c.req.query('connectionId');

  try {
    await ensureSocialTables(c.env.DB);

    // 1. Ambil seluruh postingan media sosial milik user ini
    let query = `
      SELECT p.id, p.connection_id, p.platform, p.platform_post_id, p.title_or_caption,
             p.thumbnail_url, p.permalink, p.published_at, p.views_count, p.likes_count,
             p.comments_count, p.shares_count, p.additional_metrics,
             c.account_handle, c.composio_connection_id, c.user_id
      FROM social_posts p
      JOIN social_connections c ON p.connection_id = c.id
      WHERE c.user_id = ?
    `;
    const params: any[] = [user.id];

    const reqProjectId = c.req.query('projectId');
    if (reqProjectId) {
      query += ` AND (c.project_id = ? OR c.project_id IS NULL)`;
      params.push(reqProjectId);
    }
    if (reqPlatform && reqPlatform.toLowerCase() !== 'all') {
      query += ` AND LOWER(p.platform) = ?`;
      params.push(reqPlatform.toLowerCase());
    }
    if (reqConnectionId) {
      query += ` AND p.connection_id = ?`;
      params.push(reqConnectionId);
    }

    // Penyaringan Rentang Waktu / Periode untuk Analisis Insight AI
    const reqPeriod = c.req.query('period');
    const reqStartDate = c.req.query('startDate');
    const reqEndDate = c.req.query('endDate');
    const { startIso, endIso } = parseDatePeriod(reqPeriod, reqStartDate, reqEndDate);

    if (startIso) {
      query += ` AND p.published_at >= ?`;
      params.push(startIso);
    }
    if (endIso) {
      query += ` AND p.published_at <= ?`;
      params.push(endIso);
    }

    query += ` ORDER BY p.published_at DESC;`;

    const { results: posts } = await c.env.DB.prepare(query).bind(...params).all<any>();

    if (!posts || posts.length === 0) {
      return c.json({
        success: true,
        hasData: false,
        message: 'Belum ada konten tersinkronisasi untuk dianalisis oleh AI.',
        summary: null,
        sentiment: null,
        timing: null,
        recommendations: [],
      });
    }

    // 2. Analisis Metrik Agregat
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;

    posts.forEach((p) => {
      totalViews += Number(p.views_count || 0);
      totalLikes += Number(p.likes_count || 0);
      totalComments += Number(p.comments_count || 0);
      totalShares += Number(p.shares_count || 0);
    });

    const avgEngagementRate =
      totalViews > 0
        ? Number((((totalLikes + totalComments + totalShares) / totalViews) * 100).toFixed(1))
        : 0;

    // 3. Analisis Pola Waktu Unggah Terbaik (Timing Insight)
    const timingInsight = analyzePostingPatterns(posts);

    // 4. Analisis Sentimen Komentar Riil
    const postWithComments = posts.filter((p) => Number(p.comments_count || 0) > 0);
    let allAnalyzedComments: any[] = [];
    const positiveKeywordsSet = new Set<string>();
    const feedbackKeywordsSet = new Set<string>();

    if (c.env.COMPOSIO_API_KEY && postWithComments.length > 0) {
      const composio = getComposioClient(c.env.COMPOSIO_API_KEY);
      for (const p of postWithComments.slice(0, 3)) {
        const plat = (p.platform || '').toLowerCase();
        let fetched: any[] = [];

        if (plat === 'instagram' && p.composio_connection_id) {
          const res: any = await composio.tools.execute('INSTAGRAM_GET_IG_MEDIA_COMMENTS', {
            connectedAccountId: p.composio_connection_id,
            userId: p.user_id,
            arguments: {
              ig_media_id: p.platform_post_id,
              fields: 'id,text,username,timestamp,like_count',
            },
          }).catch(() => null);

          if (res?.data?.data && Array.isArray(res.data.data)) {
            fetched = res.data.data.map((item: any) => ({
              text: item.text || '',
            }));
          }
        }

        fetched.forEach((f) => {
          if (!f.text) return;
          const sent = analyzeSentiment(f.text);
          allAnalyzedComments.push(sent);
          if (sent.sentiment === 'positive') {
            sent.matchedKeywords.forEach((kw) => positiveKeywordsSet.add(kw));
          } else if (sent.sentiment === 'negative') {
            sent.matchedKeywords.forEach((kw) => feedbackKeywordsSet.add(kw));
          }
        });
      }
    }

    // Hitung ringkasan sentimen
    let positivePct = 0;
    let neutralPct = 100;
    let negativePct = 0;
    let overallSentimentScore = 50;
    let sentimentLabel = 'Menunggu Komentar Audiens';

    if (allAnalyzedComments.length > 0) {
      const posCount = allAnalyzedComments.filter((c) => c.sentiment === 'positive').length;
      const negCount = allAnalyzedComments.filter((c) => c.sentiment === 'negative').length;
      const neuCount = allAnalyzedComments.length - posCount - negCount;

      positivePct = Math.round((posCount / allAnalyzedComments.length) * 100);
      negativePct = Math.round((negCount / allAnalyzedComments.length) * 100);
      neutralPct = 100 - positivePct - negativePct;

      const avgRawScore =
        allAnalyzedComments.reduce((acc, c) => acc + c.score, 0) / allAnalyzedComments.length;
      overallSentimentScore = Math.round(((avgRawScore + 1) / 2) * 100);

      if (avgRawScore > 0.4) sentimentLabel = 'Sangat Mengapresiasi (Positif Kuat)';
      else if (avgRawScore > 0.1) sentimentLabel = 'Respons Positif';
      else if (avgRawScore < -0.2) sentimentLabel = 'Memerlukan Evaluasi';
      else sentimentLabel = 'Netral & Wajar';
    }

    const topPositiveKeywords = Array.from(positiveKeywordsSet).slice(0, 5);
    const topFeedbackKeywords = Array.from(feedbackKeywordsSet).slice(0, 5);

    // 5. Performa Berdasarkan Platform (Breakdown)
    const platformMap: Record<string, { count: number; views: number; likes: number; comments: number }> = {};
    posts.forEach((p) => {
      const plat = (p.platform || 'other').toLowerCase();
      if (!platformMap[plat]) platformMap[plat] = { count: 0, views: 0, likes: 0, comments: 0 };
      platformMap[plat].count++;
      platformMap[plat].views += Number(p.views_count || 0);
      platformMap[plat].likes += Number(p.likes_count || 0);
      platformMap[plat].comments += Number(p.comments_count || 0);
    });

    const platformBreakdown = Object.entries(platformMap).map(([plat, s]) => {
      const rate = s.views > 0 ? (((s.likes + s.comments) / s.views) * 100).toFixed(1) + '%' : '0.0%';
      return {
        platform: plat,
        postsCount: s.count,
        totalViews: s.views,
        totalLikes: s.likes,
        totalComments: s.comments,
        engagementRate: rate,
      };
    });

    // 6. Buat Rekomendasi Taktis Berbasis AI
    const recommendations = generateActionableRecommendations(
      posts,
      {
        positivePct,
        negativePct,
        neutralPct,
        topPositiveKeywords,
        topFeedbackKeywords,
      },
      timingInsight,
      '0.0%'
    );

    return c.json({
      success: true,
      hasData: true,
      analyzedAt: new Date().toISOString(),
      summary: {
        totalPosts: posts.length,
        totalViews,
        totalLikes,
        totalComments,
        totalShares,
        avgEngagementRate: `${avgEngagementRate}%`,
        industryBenchmarkRate: '3.5% - 5.0%',
        relativePerformance: avgEngagementRate >= 4.0 ? 'Di Atas Rata-rata Industri (+)' : 'Sesuai Rata-rata Industri',
      },
      sentiment: {
        overallScore: overallSentimentScore,
        sentimentLabel,
        totalCommentsAnalyzed: allAnalyzedComments.length,
        positivePct,
        neutralPct,
        negativePct,
        topPositiveKeywords,
        topFeedbackKeywords,
      },
      timing: timingInsight,
      platformBreakdown,
      recommendations,
    });
  } catch (err: any) {
    console.error('[AI Insights Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal memproses analisis intelijensi AI' },
      500
    );
  }
});

// -------------------------------------------------------------
// POST /api/composio/insights/refresh
// Memaksa kalkulasi ulang analisis intelijensi AI
// -------------------------------------------------------------
composioRouter.post('/insights/refresh', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  return c.json({
    success: true,
    message: 'Analisis intelijensi AI berhasil diperbarui.',
  });
});

// -------------------------------------------------------------
// PATCH /api/composio/connections/:id
// Update label akun media sosial (misal: "Channel Utama", "Channel Shorts")
// -------------------------------------------------------------
composioRouter.patch('/connections/:id', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' }, 401);
  }

  const connectionId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const accountLabel = String(body.accountLabel || body.account_label || '').trim();

  if (!accountLabel) {
    return c.json({ success: false, error: 'Label akun tidak boleh kosong' }, 400);
  }

  try {
    await ensureSocialTables(c.env.DB);
    await c.env.DB.prepare(
      `UPDATE social_connections SET account_label = ? WHERE id = ? AND user_id = ?;`
    )
      .bind(accountLabel, connectionId, user.id)
      .run();

    return c.json({
      success: true,
      message: 'Label akun berhasil diperbarui',
      accountLabel,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Gagal memperbarui label akun' }, 500);
  }
});

// -------------------------------------------------------------
// DELETE /api/composio/connections/:id
// Disconnects / removes social media account
// -------------------------------------------------------------
composioRouter.delete('/connections/:id', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json(
      { success: false, error: 'Unauthorized: Sesi tidak ditemukan atau kedaluwarsa' },
      401
    );
  }

  const connectionId = c.req.param('id');

  try {
    await ensureSocialTables(c.env.DB);

    await c.env.DB.batch([
      c.env.DB.prepare(
        `DELETE FROM social_posts WHERE connection_id = ?;`
      ).bind(connectionId),
      c.env.DB.prepare(
        `DELETE FROM social_metrics_history WHERE connection_id = ?;`
      ).bind(connectionId),
      c.env.DB.prepare(
        `DELETE FROM social_connections WHERE id = ? AND user_id = ?;`
      ).bind(connectionId, user.id),
    ]);

    return c.json({
      success: true,
      message: 'Koneksi akun media sosial berhasil diputuskan',
    });
  } catch (err: any) {
    console.error('[Composio Disconnect Error]', err.message);
    return c.json(
      { success: false, error: err.message || 'Gagal memutuskan koneksi' },
      500
    );
  }
});

// -------------------------------------------------------------
// GET /api/composio/attribution
// Aggregates cross-platform social media click & conversion stats
// -------------------------------------------------------------
composioRouter.get('/attribution', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  try {
    await ensureSocialTables(c.env.DB);

    const reqProjectId = c.req.query('projectId');
    const reqPeriod = c.req.query('period');
    const reqStartDate = c.req.query('startDate');
    const reqEndDate = c.req.query('endDate');
    const { startIso, endIso } = parseDatePeriod(reqPeriod, reqStartDate, reqEndDate);

    let dateClause = '';
    const dateParams: any[] = [];
    if (startIso) {
      dateClause += ` AND created_at >= ?`;
      dateParams.push(startIso);
    }
    if (endIso) {
      dateClause += ` AND created_at <= ?`;
      dateParams.push(endIso);
    }

    // Dapatkan project ID milik user atau filter per project spesifik jika diminta
    let projectIds: string[] = [];
    if (reqProjectId) {
      projectIds = [reqProjectId];
    } else {
      const projects = await c.env.DB.prepare(
        `SELECT id, name FROM projects WHERE owner_id = ? OR id = 'prj_default';`
      ).bind(user.id).all<any>();

      projectIds = (projects.results || []).map((p: any) => p.id);
      if (projectIds.length === 0) {
        projectIds.push('prj_default');
      }
    }

    const placeholders = projectIds.map(() => '?').join(',');

    // 1. Total Klik Web yang Berasal dari Media Sosial
    const socialClicksRes: any = await c.env.DB.prepare(
      `SELECT COUNT(*) as total FROM click_events 
       WHERE project_id IN (${placeholders}) 
         AND (social_platform IS NOT NULL OR utm_source IS NOT NULL OR referrer LIKE '%instagram.com%' OR referrer LIKE '%tiktok.com%' OR referrer LIKE '%youtube.com%' OR referrer LIKE '%facebook.com%')
         ${dateClause};`
    ).bind(...projectIds, ...dateParams).first();

    const totalSocialClicks = Number(socialClicksRes?.total || 0);

    // 2. Total Semua Klik Web (untuk menghitung rasio kontribusi sosial)
    const allClicksRes: any = await c.env.DB.prepare(
      `SELECT COUNT(*) as total FROM click_events WHERE project_id IN (${placeholders}) ${dateClause};`
    ).bind(...projectIds, ...dateParams).first();
    const totalWebClicks = Number(allClicksRes?.total || 0);

    // 3. Breakdown per Platform Media Sosial
    const breakdownRes = await c.env.DB.prepare(
      `SELECT 
         LOWER(COALESCE(social_platform, utm_source, 
           CASE 
             WHEN referrer LIKE '%instagram%' THEN 'instagram'
             WHEN referrer LIKE '%tiktok%' THEN 'tiktok'
             WHEN referrer LIKE '%youtube%' OR referrer LIKE '%youtu.be%' THEN 'youtube'
             WHEN referrer LIKE '%facebook%' OR referrer LIKE '%fb.com%' THEN 'facebook'
             WHEN referrer LIKE '%twitter%' OR referrer LIKE '%t.co%' OR referrer LIKE '%x.com%' THEN 'twitter'
             ELSE 'lainnya'
           END
         )) as platform,
         COUNT(*) as clicks,
         COUNT(DISTINCT session_id) as sessions
       FROM click_events
       WHERE project_id IN (${placeholders})
         AND (social_platform IS NOT NULL OR utm_source IS NOT NULL OR referrer LIKE '%instagram.com%' OR referrer LIKE '%tiktok.com%' OR referrer LIKE '%youtube.com%' OR referrer LIKE '%facebook.com%')
         ${dateClause}
       GROUP BY platform
       ORDER BY clicks DESC;`
    ).bind(...projectIds, ...dateParams).all<any>();

    const platformBreakdown = (breakdownRes.results || []).map((row: any) => ({
      platform: row.platform,
      clicks: Number(row.clicks || 0),
      sessions: Number(row.sessions || 0),
      percentage: totalSocialClicks > 0 ? Math.round((Number(row.clicks) / totalSocialClicks) * 100) : 0,
    }));

    // 4. CTA Paling Banyak Diklik oleh Pengunjung Media Sosial
    const topCtasRes = await c.env.DB.prepare(
      `SELECT 
         c.element_id,
         c.page_path,
         COUNT(*) as clicks,
         MAX(c.created_at) as last_clicked,
         COALESCE(a.display_name, c.element_id) as friendly_name
       FROM click_events c
       LEFT JOIN element_aliases a ON a.project_id = c.project_id AND a.element_id = c.element_id
       WHERE c.project_id IN (${placeholders})
         AND (c.social_platform IS NOT NULL OR c.utm_source IS NOT NULL OR c.referrer LIKE '%instagram.com%' OR c.referrer LIKE '%tiktok.com%' OR c.referrer LIKE '%youtube.com%' OR c.referrer LIKE '%facebook.com%')
         ${dateClause}
       GROUP BY c.element_id, c.page_path
       ORDER BY clicks DESC
       LIMIT 5;`
    ).bind(...projectIds, ...dateParams).all<any>();

    // 5. 10 Log Konversi Terakhir dari Media Sosial
    const recentConversionsRes = await c.env.DB.prepare(
      `SELECT 
         c.id,
         c.element_id,
         c.page_path,
         c.country,
         c.city,
         c.created_at,
         COALESCE(c.social_platform, c.utm_source, 
           CASE 
             WHEN c.referrer LIKE '%instagram%' THEN 'instagram'
             WHEN c.referrer LIKE '%tiktok%' THEN 'tiktok'
             WHEN c.referrer LIKE '%youtube%' OR c.referrer LIKE '%youtu.be%' THEN 'youtube'
             ELSE 'social'
           END
         ) as platform,
         c.utm_campaign,
         COALESCE(a.display_name, c.element_id) as friendly_name
       FROM click_events c
       LEFT JOIN element_aliases a ON a.project_id = c.project_id AND a.element_id = c.element_id
       WHERE c.project_id IN (${placeholders})
         AND (c.social_platform IS NOT NULL OR c.utm_source IS NOT NULL OR c.referrer LIKE '%instagram.com%' OR c.referrer LIKE '%tiktok.com%' OR c.referrer LIKE '%youtube.com%' OR c.referrer LIKE '%facebook.com%')
         ${dateClause}
       ORDER BY c.id DESC
       LIMIT 10;`
    ).bind(...projectIds, ...dateParams).all<any>();

    const conversionRate = totalWebClicks > 0 
      ? ((totalSocialClicks / totalWebClicks) * 100).toFixed(1) + '%' 
      : '0.0%';

    return c.json({
      success: true,
      data: {
        summary: {
          totalSocialClicks,
          totalWebClicks,
          socialContributionRate: conversionRate,
          topPlatform: platformBreakdown[0]?.platform || '-',
          topCtaName: (topCtasRes.results?.[0] as any)?.friendly_name || '-',
        },
        breakdown: platformBreakdown,
        topCtas: topCtasRes.results || [],
        recentConversions: recentConversionsRes.results || [],
      },
    });
  } catch (err: any) {
    console.error('[Social Attribution Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal memuat atribusi sosial' }, 500);
  }
});

// -------------------------------------------------------------
// GET /api/composio/links
// Fetches tracked Link-in-Bio / Campaign links
// -------------------------------------------------------------
composioRouter.get('/links', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  try {
    await ensureSocialTables(c.env.DB);

    const reqProjectId = c.req.query('projectId');
    let query = `SELECT * FROM social_campaign_links WHERE user_id = ?`;
    const bindings: any[] = [user.id];
    if (reqProjectId) {
      query += ` AND project_id = ?`;
      bindings.push(reqProjectId);
    }
    query += ` ORDER BY created_at DESC;`;

    const links = await c.env.DB.prepare(query).bind(...bindings).all<any>();

    return c.json({
      success: true,
      data: links.results || [],
    });
  } catch (err: any) {
    console.error('[Get Campaign Links Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal mengambil tautan kampanye' }, 500);
  }
});

// -------------------------------------------------------------
// POST /api/composio/links
// Creates a new tracked Link-in-Bio / Campaign link
// -------------------------------------------------------------
composioRouter.post('/links', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  try {
    await ensureSocialTables(c.env.DB);

    const body = await c.req.json().catch(() => ({}));
    const platform = String(body.platform || 'instagram').toLowerCase().trim();
    const title = String(body.title || '').trim();
    const targetUrlRaw = String(body.targetUrl || '').trim();
    const campaignRaw = String(body.campaignName || '').trim();

    if (!title || !targetUrlRaw) {
      return c.json({ success: false, error: 'Judul tautan dan URL tujuan wajib diisi' }, 400);
    }

    // Normalisasi URL tujuan
    let targetUrl = targetUrlRaw;
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      targetUrl = 'https://' + targetUrl;
    }

    // Format slug campaign
    const utmCampaign = campaignRaw
      ? campaignRaw.toLowerCase().replace(/[^a-z0-9_-]/g, '_')
      : 'bio_' + platform + '_' + Math.random().toString(36).substring(2, 6);

    const utmSource = platform;
    const utmMedium = 'bio';

    const separator = targetUrl.includes('?') ? '&' : '?';
    const trackedUrl = `${targetUrl}${separator}utm_source=${encodeURIComponent(utmSource)}&utm_medium=${encodeURIComponent(utmMedium)}&utm_campaign=${encodeURIComponent(utmCampaign)}`;

    const defaultProject = await c.env.DB.prepare(
      `SELECT id FROM projects WHERE owner_id = ? ORDER BY created_at ASC LIMIT 1;`
    ).bind(user.id).first<any>();
    const projectId = String(body.projectId || defaultProject?.id || 'prj_default').trim();

    const id = 'link_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

    await c.env.DB.prepare(
      `INSERT INTO social_campaign_links (
        id, user_id, project_id, platform, title, target_url, utm_source, utm_medium, utm_campaign, tracked_url, clicks_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'));`
    ).bind(
      id,
      user.id,
      projectId,
      platform,
      title,
      targetUrl,
      utmSource,
      utmMedium,
      utmCampaign,
      trackedUrl
    ).run();

    return c.json({
      success: true,
      message: 'Tautan pelacak Link-in-Bio berhasil dibuat',
      data: {
        id,
        platform,
        title,
        target_url: targetUrl,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        tracked_url: trackedUrl,
        clicks_count: 0,
        created_at: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.error('[Create Link Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal membuat tautan pelacak' }, 500);
  }
});

// -------------------------------------------------------------
// DELETE /api/composio/links/:id
// Deletes a tracked Link-in-Bio
// -------------------------------------------------------------
composioRouter.delete('/links/:id', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  const linkId = c.req.param('id');

  try {
    await ensureSocialTables(c.env.DB);

    await c.env.DB.prepare(
      `DELETE FROM social_campaign_links WHERE id = ? AND user_id = ?;`
    ).bind(linkId, user.id).run();

    return c.json({
      success: true,
      message: 'Tautan pelacak berhasil dihapus',
    });
  } catch (err: any) {
    console.error('[Delete Link Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal menghapus tautan' }, 500);
  }
});

// -------------------------------------------------------------
// GET /api/composio/leads
// Retrieves multi-channel inbound leads (WhatsApp, Instagram, Facebook, Gmail)
// -------------------------------------------------------------
composioRouter.get('/leads', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  try {
    await ensureSocialTables(c.env.DB);

    const projectId = c.req.query('projectId');
    const connectionId = c.req.query('connectionId');
    const platform = c.req.query('platform'); // 'all' or specific
    const status = c.req.query('status'); // 'all' or specific
    const search = c.req.query('search');
    const dueToday = c.req.query('dueToday') === 'true' || c.req.query('dueToday') === '1';
    const period = c.req.query('period');
    const customStart = c.req.query('startDate');
    const customEnd = c.req.query('endDate');
    const dateRange = parseDatePeriod(period, customStart, customEnd);

    let whereClauses: string[] = ['l.user_id = ?'];
    let params: any[] = [user.id];

    if (dateRange.startIso) {
      whereClauses.push('(COALESCE(l.last_contact_at, l.created_at) >= ?)');
      params.push(dateRange.startIso);
    }
    if (dateRange.endIso) {
      whereClauses.push('(COALESCE(l.last_contact_at, l.created_at) <= ?)');
      params.push(dateRange.endIso);
    }

    if (projectId) {
      whereClauses.push('(l.project_id = ? OR l.project_id IS NULL)');
      params.push(projectId);
    }

    if (connectionId && connectionId !== 'all') {
      whereClauses.push('(l.connection_id = ?)');
      params.push(connectionId);
    }

    if (platform && platform !== 'all') {
      whereClauses.push('l.platform = ?');
      params.push(platform.toLowerCase());
    }

    if (status && status !== 'all') {
      whereClauses.push('l.status = ?');
      params.push(status.toUpperCase());
    }

    if (dueToday) {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);
      whereClauses.push('l.next_follow_up_at IS NOT NULL AND l.next_follow_up_at <= ? AND l.status NOT IN (\'CONVERTED\', \'LOST\', \'SPAM\')');
      params.push(endOfToday.toISOString());
    }

    if (search && search.trim()) {
      whereClauses.push('(l.sender_name LIKE ? OR l.sender_handle LIKE ? OR l.last_message LIKE ?)');
      const s = `%${search.trim()}%`;
      params.push(s, s, s);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Fetch leads with CRM fields and connected account identity
    const { results: rawLeads } = await c.env.DB.prepare(
      `SELECT l.id, l.project_id, l.user_id, l.connection_id, l.platform, l.external_sender_id,
              l.sender_name, l.sender_handle, l.last_message, l.thread_id, l.status,
              l.source_attribution, l.deal_value, l.next_follow_up_at, l.notes, l.unread,
              COALESCE(l.last_message_direction, 'inbound') as last_message_direction,
              l.raw_metadata, l.first_contact_at,
              l.last_contact_at, l.created_at,
              c.account_handle as recipient_handle,
              c.account_label as recipient_label
       FROM inbound_leads l
       LEFT JOIN social_connections c ON l.connection_id = c.id
       ${whereSql}
       ORDER BY l.last_contact_at DESC
       LIMIT 100;`
    )
      .bind(...params)
      .all<any>();

    // Fetch summary metrics for active workspace
    let summaryWhere = 'WHERE user_id = ?';
    let summaryParams: any[] = [user.id];
    if (projectId) {
      summaryWhere += ' AND (project_id = ? OR project_id IS NULL)';
      summaryParams.push(projectId);
    }
    if (dateRange.startIso) {
      summaryWhere += ' AND (COALESCE(last_contact_at, created_at) >= ?)';
      summaryParams.push(dateRange.startIso);
    }
    if (dateRange.endIso) {
      summaryWhere += ' AND (COALESCE(last_contact_at, created_at) <= ?)';
      summaryParams.push(dateRange.endIso);
    }

    // Capture unfiltered summary parameters for workspace global count
    const unfilteredWhere = summaryWhere;
    const unfilteredParams = [...summaryParams];

    if (connectionId && connectionId !== 'all') {
      summaryWhere += ' AND (connection_id = ?)';
      summaryParams.push(connectionId);
    }

    // Fetch available connected accounts with per-account lead count
    let connWhere = 'WHERE c.user_id = ?';
    let connParams: any[] = [user.id];
    if (projectId) {
      connWhere += ' AND (c.project_id = ? OR c.project_id IS NULL)';
      connParams.push(projectId);
    }
    const { results: availableConnections } = await c.env.DB.prepare(
      `SELECT c.id, c.platform, c.account_handle, c.account_label, c.status,
              COUNT(l.id) as lead_count
       FROM social_connections c
       LEFT JOIN inbound_leads l ON l.connection_id = c.id
       ${connWhere}
       GROUP BY c.id
       ORDER BY c.created_at DESC;`
    )
      .bind(...connParams)
      .all<any>();

    let unfilteredTotalLeads = 0;
    if (connectionId && connectionId !== 'all') {
      const { results: countRows } = await c.env.DB.prepare(
        `SELECT COUNT(*) as count FROM inbound_leads ${unfilteredWhere};`
      )
        .bind(...unfilteredParams)
        .all<any>();
      unfilteredTotalLeads = Number(countRows?.[0]?.count || 0);
    }

    const { results: allSummaryRows } = await c.env.DB.prepare(
      `SELECT platform, status, last_contact_at, deal_value, next_follow_up_at, last_message_direction, last_message FROM inbound_leads ${summaryWhere};`
    )
      .bind(...summaryParams)
      .all<any>();

    const totalLeads = allSummaryRows.length;
    const nowIso = new Date().toISOString();
    const todayStr = nowIso.split('T')[0];
    const endOfTodayIso = new Date(new Date().setHours(23, 59, 59, 999)).toISOString();

    let newToday = 0;
    let qualifiedCount = 0;
    let totalRevenue = 0;
    let followUpDueToday = 0;

    const byPlatform: Record<string, number> = {
      whatsapp: 0,
      instagram: 0,
      facebook: 0,
      tiktok: 0,
      gmail: 0,
      website: 0,
    };

    const byStatus: Record<string, number> = {
      NEW: 0,
      CONTACTED: 0,
      QUALIFIED: 0,
      NEGOTIATION: 0,
      CONVERTED: 0,
      LOST: 0,
      SPAM: 0,
    };

    allSummaryRows.forEach((row: any) => {
      const p = (row.platform || '').toLowerCase();
      if (byPlatform[p] !== undefined) byPlatform[p]++;
      else byPlatform[p] = 1;

      let st = (row.status || 'NEW').toUpperCase();
      const isOutboundMsg = 
        row.last_message_direction === 'outbound' ||
        (row.last_message && (
          row.last_message.toLowerCase().includes('dari tim gflowps') ||
          row.last_message.toLowerCase().includes('kenalin aku dari tim') ||
          row.last_message.toLowerCase().includes('kenalin kami dari tim') ||
          row.last_message.toLowerCase().includes('tim fireup') ||
          row.last_message.toLowerCase().includes('di tunggu kabar baik') ||
          row.last_message.toLowerCase().includes('ditunggu kabar baik') ||
          row.last_message.toLowerCase().includes('ada yang bisa di bantu') ||
          row.last_message.toLowerCase().includes('ada yang bisa dibantu') ||
          row.last_message.toLowerCase().includes('terima kasih telah menghubungi') ||
          row.last_message.toLowerCase().includes('halo kak, terima kasih') ||
          row.last_message.toLowerCase().includes('hallo kak, terima kasih') ||
          row.last_message.toLowerCase().includes('siap kak') ||
          row.last_message.toLowerCase().includes('baik kak') ||
          row.last_message.toLowerCase().includes('okei kak') ||
          row.last_message.toLowerCase().includes('oke kak')
        ));

      // Otomatis pisahkan prospek outreach yang sudah dikirimi pesan ke status 'CONTACTED'
      if (st === 'NEW' && isOutboundMsg) {
        st = 'CONTACTED';
      }

      if (byStatus[st] !== undefined) byStatus[st]++;
      else byStatus[st] = 1;

      if (st === 'QUALIFIED' || st === 'NEGOTIATION' || st === 'CONVERTED') {
        qualifiedCount++;
      }

      if (st === 'CONVERTED') {
        totalRevenue += Number(row.deal_value) || 0;
      }

      if (
        row.next_follow_up_at &&
        row.next_follow_up_at <= endOfTodayIso &&
        !['CONVERTED', 'LOST', 'SPAM'].includes(st)
      ) {
        followUpDueToday++;
      }

      if (row.last_contact_at && row.last_contact_at.startsWith(todayStr)) {
        newToday++;
      }
    });

    const qualifiedRate = totalLeads > 0 ? `${((qualifiedCount / totalLeads) * 100).toFixed(1)}%` : '0.0%';

    const leads = (rawLeads || []).map((r: any) => {
      let meta: any = {};
      try {
        meta = r.raw_metadata ? JSON.parse(r.raw_metadata) : {};
      } catch {}

      let direction: 'inbound' | 'outbound' = 
        r.last_message_direction === 'outbound' || meta.direction === 'outbound'
          ? 'outbound'
          : 'inbound';

      // Cerdas mendeteksi pesan outreach outbound jika data historis belum tersinkronisasi ulang
      if (direction === 'inbound' && r.last_message) {
        const lowerMsg = r.last_message.toLowerCase();
        if (
          lowerMsg.includes('dari tim gflowps') ||
          lowerMsg.includes('kenalin aku dari tim') ||
          lowerMsg.includes('kenalin kami dari tim') ||
          lowerMsg.includes('tim fireup') ||
          lowerMsg.includes('di tunggu kabar baik') ||
          lowerMsg.includes('ditunggu kabar baik') ||
          lowerMsg.includes('ada yang bisa di bantu') ||
          lowerMsg.includes('ada yang bisa dibantu') ||
          lowerMsg.includes('terima kasih telah menghubungi') ||
          lowerMsg.includes('halo kak, terima kasih') ||
          lowerMsg.includes('hallo kak, terima kasih') ||
          lowerMsg.includes('siap kak') ||
          lowerMsg.includes('baik kak') ||
          lowerMsg.includes('okei kak') ||
          lowerMsg.includes('oke kak')
        ) {
          direction = 'outbound';
        }
      }

      return {
        id: r.id,
        projectId: r.project_id,
        connectionId: r.connection_id,
        recipientHandle: r.recipient_handle || null,
        recipientLabel: r.recipient_label || null,
        platform: r.platform,
        externalSenderId: r.external_sender_id,
        senderName: r.sender_name || 'Prospek Tanpa Nama',
        senderHandle: r.sender_handle || null,
        lastMessage: r.last_message || '',
        threadId: r.thread_id,
        status: (r.status === 'NEW' && direction === 'outbound') ? 'CONTACTED' : (r.status || 'NEW'),
        dealValue: Number(r.deal_value) || 0,
        nextFollowUpAt: r.next_follow_up_at ? formatIsoUtc(r.next_follow_up_at) : null,
        notes: r.notes || null,
        sourceAttribution: r.source_attribution || 'direct',
        unread: Boolean(r.unread),
        lastMessageDirection: direction,
        metadata: meta,
        firstContactAt: formatIsoUtc(r.first_contact_at),
        lastContactAt: formatIsoUtc(r.last_contact_at),
        createdAt: formatIsoUtc(r.created_at),
      };
    });

    const formattedConnections = (availableConnections || []).map((conn: any) => ({
      id: conn.id,
      platform: conn.platform,
      accountHandle: conn.account_handle,
      accountLabel: conn.account_label,
      status: conn.status,
      leadCount: Number(conn.lead_count || 0),
    }));

    return c.json({
      success: true,
      data: {
        leads,
        connections: formattedConnections,
        summary: {
          totalLeads,
          unfilteredTotalLeads: unfilteredTotalLeads || totalLeads,
          newToday,
          followUpDueToday,
          totalRevenue,
          qualifiedCount,
          qualifiedRate,
          byPlatform,
          byStatus,
        },
        stats: {
          totalLeads,
          unfilteredTotalLeads: unfilteredTotalLeads || totalLeads,
          newToday,
          followUpDueToday,
          totalRevenue,
          qualifiedCount,
          qualifiedRate,
          byPlatform,
          byStatus,
        },
      },
    });
  } catch (err: any) {
    console.error('[Get Leads Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal memuat daftar leads' }, 500);
  }
});

// -------------------------------------------------------------
// POST /api/composio/leads/sync
// Synchronizes inbound conversations and leads from Composio tools
// -------------------------------------------------------------
composioRouter.post('/leads/sync', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  try {
    await ensureSocialTables(c.env.DB);
    const body = await c.req.json().catch(() => ({}));
    const projectId = String(body.projectId || c.req.query('projectId') || 'prj_default').trim();

    // Check active connections for messaging platforms (scoped by projectId when provided)
    const hasExplicitProject = Boolean(projectId && projectId !== 'prj_default');
    const connsQuery = hasExplicitProject
      ? `SELECT id, platform, composio_connection_id, account_handle, user_id, project_id
         FROM social_connections
         WHERE user_id = ? AND project_id = ? AND status = 'ACTIVE' AND platform IN ('whatsapp', 'instagram', 'facebook', 'gmail');`
      : `SELECT id, platform, composio_connection_id, account_handle, user_id, project_id
         FROM social_connections
         WHERE user_id = ? AND status = 'ACTIVE' AND platform IN ('whatsapp', 'instagram', 'facebook', 'gmail');`;

    const stmt = c.env.DB.prepare(connsQuery);
    const { results: conns } = hasExplicitProject
      ? await stmt.bind(user.id, projectId).all<any>()
      : await stmt.bind(user.id).all<any>();

    let composio = null;
    if (c.env.COMPOSIO_API_KEY) {
      try {
        composio = getComposioClient(c.env.COMPOSIO_API_KEY);
      } catch (e: any) {
        console.warn('[Leads Sync] Composio client init notice:', e.message);
      }
    }

    let syncedCount = 0;
    const syncWarnings: string[] = [];

    if (composio && conns && conns.length > 0) {
      for (const conn of conns) {
        const plat = conn.platform.toLowerCase();
        const preferredProj = (projectId && projectId !== 'prj_default') ? projectId : conn.project_id;
        const effectiveProjectId = await resolveValidProject(c.env.DB, preferredProj, user.id);
        try {
          if (plat === 'instagram') {
            const res: any = await composio.tools.execute('INSTAGRAM_LIST_ALL_CONVERSATIONS', {
              connectedAccountId: conn.composio_connection_id,
              userId: conn.user_id,
              arguments: { fields: 'id,updated_time,unread_count,snippet,participants,messages{id,created_time,from,message,attachments,shares,story}' },
              version: '20261014_00',
            }).catch((err: any) => {
              console.warn('[Leads Sync] Instagram execution notice:', err.message);
              return null;
            });

            if (res?.successful === false || res?.data?.status_code === 403 || res?.data?.http_error) {
              const errMsg = String(res?.data?.message || res?.error || '');
              if (errMsg.includes('does not have permission') || errMsg.includes('code":10') || res?.data?.status_code === 403) {
                syncWarnings.push(
                  `Akun ${conn.account_handle || 'Instagram'} ditolak oleh Meta API (Error 403: Belum memiliki izin akses pesan). Pastikan akun berstatus Profesional (Creator/Bisnis), aktifkan toggle 'Izinkan akses ke pesan' di menu Pengaturan Instagram HP, lalu hubungkan ulang akun.`
                );
              } else {
                syncWarnings.push(`Akun ${conn.account_handle || conn.platform}: ${errMsg || 'Gagal memuat pesan'}`);
              }
            }

            const convList = res?.data?.data || res?.data?.conversations || [];
            if (Array.isArray(convList)) {
              for (const conv of convList) {
                const myHandle = (conn.account_handle || '').replace('@', '').toLowerCase();
                const participants: any[] = conv.participants?.data || [];
                const partner = participants.find((p: any) => (p.username || '').toLowerCase() !== myHandle) || participants[0];
                if (partner) {
                  const leadId = `lead_ig_${conn.id}_${partner.id || Date.now()}`;
                  const sName = partner.name || (partner.username ? `@${partner.username}` : 'Pengguna Instagram');
                  const sHandle = partner.username ? (partner.username.startsWith('@') ? partner.username : `@${partner.username}`) : null;
                  
                  // Helper ekstraksi konten pesan (Teks, Media, Reels, Story, Reaction)
                  const extractMessageContent = (m: any): string | null => {
                    if (!m) return null;

                    // 1. Ekstraksi teks dari berbagai kemungkinan payload Meta Graph API & Webhook normalizer
                    const rawText = (
                      (typeof m.message === 'string' && m.message.trim()) ||
                      (typeof m.text === 'string' && m.text.trim()) ||
                      (m.story && typeof m.story === 'object' && typeof m.story.message === 'string' && m.story.message.trim()) ||
                      (m.story && typeof m.story === 'object' && typeof m.story.text === 'string' && m.story.text.trim()) ||
                      ''
                    );

                    // 2. Deteksi apakah pesan ini terkait Instagram Story (Balasan, Mention, atau Quick Reaction)
                    const hasStory = Boolean(
                      m.story ||
                      (m.reply_to && m.reply_to.story) ||
                      (m.attachments?.data && Array.isArray(m.attachments.data) && m.attachments.data.some((att: any) => {
                        const t = String(att.type || '').toLowerCase();
                        return t.includes('story') || t.includes('story_mention') || t.includes('story_reply');
                      }))
                    );

                    if (hasStory) {
                      // Jika user mengetik teks balasan pada story
                      if (rawText) {
                        return `Membalas Story: "${rawText}"`;
                      }

                      // Jika ada emoji reaksi cepat
                      const reactionEmoji = 
                        (typeof m.reaction === 'string' && m.reaction.trim()) ||
                        (m.reactions?.data && m.reactions.data[0]?.reaction) ||
                        (m.reactions?.data && m.reactions.data[0]?.emoji) ||
                        null;

                      if (reactionEmoji) {
                        return `Reaksi Story: ${reactionEmoji}`;
                      }

                      // Cek jika snippet dari Meta menyediakan rangkuman
                      if (conv.snippet && typeof conv.snippet === 'string' && conv.snippet.trim()) {
                        return conv.snippet.trim();
                      }

                      // Evaluasi umur story (>24 jam = kadaluarsa di Meta)
                      const msgTime = m.created_time ? new Date(m.created_time).getTime() : 0;
                      const isExpired = msgTime > 0 && (Date.now() - msgTime > 24 * 60 * 60 * 1000);
                      if (isExpired) {
                        return 'Balasan Story Instagram (Story Telah Berakhir)';
                      }

                      return 'Reaksi Cepat Story Instagram (Emoji / Stiker)';
                    }

                    // 3. Teks DM biasa
                    if (rawText) {
                      return rawText;
                    }

                    // 4. Reels atau Postingan yang dibagikan
                    if (m.shares?.data && Array.isArray(m.shares.data) && m.shares.data.length > 0) {
                      return 'Membagikan Reels/Postingan Instagram';
                    }

                    // 5. Lampiran Media (Foto, Video, Voice Note)
                    if (m.attachments?.data && Array.isArray(m.attachments.data) && m.attachments.data.length > 0) {
                      const firstAtt = m.attachments.data[0];
                      const attType = String(firstAtt?.type || '').toLowerCase();
                      if (attType.includes('image') || attType.includes('photo')) return '[Foto/Gambar]';
                      if (attType.includes('video')) return '[Video/Reels]';
                      if (attType.includes('audio')) return '[Voice Note/Audio]';
                      return '[Lampiran Media]';
                    }

                    return null;
                  };

                  // Cari pesan terakhir dari pengirim atau percakapan
                  const msgs: any[] = conv.messages?.data || [];
                  
                  // Urutkan pesan dari yang paling baru ke paling lama berdasarkan created_time
                  const sortedMsgs = [...msgs].sort((a: any, b: any) => {
                    const tA = a.created_time ? new Date(a.created_time).getTime() : 0;
                    const tB = b.created_time ? new Date(b.created_time).getTime() : 0;
                    return tB - tA;
                  });
                  const latestMsgObj = sortedMsgs[0] || null;

                  const partnerId = partner.id ? String(partner.id) : '';
                  const partnerUser = (partner.username || '').toLowerCase();

                  // 1. Cek apakah latestMsgObj berasal dari lawan bicara (partner) atau akun internal (outbound)
                  let messageDirection: 'inbound' | 'outbound' = 'inbound';
                  let candidateMsg: string | null = null;
                  let rawMsgTime: string | null = null;

                  // Prioritas cari pesan dari lawan bicara (partner) via ID pengirim atau username
                  const partnerMsgObj = sortedMsgs.find((m: any) => {
                    const isFromPartner = 
                      (m.from?.id && partnerId && String(m.from.id) === partnerId) ||
                      (m.from?.username && partnerUser && (m.from.username || '').toLowerCase() === partnerUser);
                    return isFromPartner && extractMessageContent(m);
                  });

                  if (latestMsgObj) {
                    const latestContent = extractMessageContent(latestMsgObj);
                    const senderId = latestMsgObj.from?.id ? String(latestMsgObj.from.id) : '';
                    const senderUser = (latestMsgObj.from?.username || '').toLowerCase();

                    const isLatestFromPartner = Boolean(
                      (partnerId && senderId && senderId === partnerId) ||
                      (partnerUser && senderUser && senderUser === partnerUser)
                    );

                    messageDirection = isLatestFromPartner ? 'inbound' : 'outbound';
                    candidateMsg = latestContent;
                    rawMsgTime = latestMsgObj.created_time || null;
                  }

                  // Jika latestMsgObj tidak memiliki teks terurai, fallback ke partnerMsgObj
                  if (!candidateMsg && partnerMsgObj) {
                    candidateMsg = extractMessageContent(partnerMsgObj);
                    rawMsgTime = partnerMsgObj.created_time || rawMsgTime;
                    messageDirection = 'inbound';
                  }

                  // 2. Jika masih kosong, ambil pesan apapun yang memiliki isi konten
                  if (!candidateMsg) {
                    for (const m of sortedMsgs) {
                      const c = extractMessageContent(m);
                      if (c) {
                        candidateMsg = c;
                        rawMsgTime = m.created_time || rawMsgTime;
                        break;
                      }
                    }
                  }

                  // Jika candidateMsg hanya notifikasi generik, utamakan conv.snippet resmi dari Meta
                  if (
                    (!candidateMsg || 
                     candidateMsg === 'Membalas Cerita / Story Instagram' || 
                     candidateMsg.startsWith('Percakapan DM Instagram')) &&
                    conv.snippet &&
                    typeof conv.snippet === 'string' &&
                    conv.snippet.trim()
                  ) {
                    candidateMsg = conv.snippet.trim();
                  }

                  // Ekstrak riwayat lengkap pesan (Thread History) dan preservasi pesan awal customer
                  const threadNotes: any[] = [];
                  let customerInitialInquiry: string | null = null;
                  let customerInquiryTime: string | null = null;

                  // sortedMsgs: dari terbaru ke terlama
                  // Urutkan terlama ke terbaru untuk menyusun riwayat percakapan yang kronologis
                  const chronologicalMsgs = [...sortedMsgs].reverse();
                  for (const m of chronologicalMsgs) {
                    const content = extractMessageContent(m);
                    if (!content) continue;

                    const senderId = m.from?.id ? String(m.from.id) : '';
                    const senderUser = (m.from?.username || '').toLowerCase();
                    const isFromPartner = Boolean(
                      (partnerId && senderId && senderId === partnerId) ||
                      (partnerUser && senderUser && senderUser === partnerUser)
                    );

                    const dir: 'inbound' | 'outbound' = isFromPartner ? 'inbound' : 'outbound';
                    const authorName = isFromPartner ? (sHandle || sName) : 'Tim Anda';

                    threadNotes.unshift({
                      id: m.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                      author: authorName,
                      type: dir === 'inbound' ? 'chat' : 'reply',
                      direction: dir,
                      text: content,
                      createdAt: m.created_time ? formatIsoUtc(m.created_time) : new Date().toISOString(),
                    });

                    if (isFromPartner && !customerInitialInquiry) {
                      customerInitialInquiry = content;
                      customerInquiryTime = m.created_time ? formatIsoUtc(m.created_time) : null;
                    }
                  }

                  // Fallback: jika customerInitialInquiry belum terisi tapi partnerMsgObj ada
                  if (!customerInitialInquiry && partnerMsgObj) {
                    customerInitialInquiry = extractMessageContent(partnerMsgObj);
                    customerInquiryTime = partnerMsgObj.created_time ? formatIsoUtc(partnerMsgObj.created_time) : null;
                  }

                  const lastMsg = candidateMsg || `Percakapan DM Instagram dari ${sName}`;
                  // Prioritas timestamp riil: waktu pengiriman pesan lawan bicara / pesan terakhir -> updated_time percakapan
                  const effectiveTime = rawMsgTime || (msgs.length > 0 ? msgs[0]?.created_time : null) || conv.updated_time;
                  const lastTime = effectiveTime ? formatIsoUtc(effectiveTime) : new Date().toISOString();

                  // Status keterbacaan admin dari aplikasi Instagram (unread_count > 0 = belum dibaca)
                  const isUnread = (conv.unread_count !== undefined && conv.unread_count !== null)
                    ? (Number(conv.unread_count) > 0 ? 1 : 0)
                    : 1;

                  const initialStatus = messageDirection === 'outbound' ? 'CONTACTED' : 'NEW';

                  const metaPayload: any = {
                    partner,
                    unreadCount: conv.unread_count,
                    lastMessagePreview: lastMsg,
                    messageCreatedAt: effectiveTime || null,
                    direction: messageDirection,
                  };
                  if (customerInitialInquiry) {
                    metaPayload.initialInquiry = customerInitialInquiry;
                  }

                  await c.env.DB.prepare(
                    `INSERT INTO inbound_leads (
                      id, project_id, user_id, connection_id, platform, external_sender_id,
                      sender_name, sender_handle, last_message, thread_id, status, source_attribution,
                      unread, last_message_direction, raw_metadata, notes, first_contact_at, last_contact_at, created_at
                    ) VALUES (?, ?, ?, ?, 'instagram', ?, ?, ?, ?, ?, ?, 'bio_link', ?, ?, ?, ?, ?, ?, datetime('now'))
                    ON CONFLICT(project_id, platform, external_sender_id) DO UPDATE SET
                      last_message = CASE 
                        WHEN excluded.last_message IS NOT NULL 
                             AND excluded.last_message != '' 
                             AND excluded.last_message NOT LIKE 'Percakapan DM Instagram%'
                             AND excluded.last_message NOT LIKE 'Percakapan Instagram%'
                             AND excluded.last_message != 'Membalas Cerita / Story Instagram'
                        THEN excluded.last_message 
                        ELSE inbound_leads.last_message 
                      END,
                      last_contact_at = excluded.last_contact_at,
                      last_message_direction = excluded.last_message_direction,
                      sender_name = COALESCE(excluded.sender_name, inbound_leads.sender_name),
                      sender_handle = COALESCE(excluded.sender_handle, inbound_leads.sender_handle),
                      status = CASE
                        WHEN inbound_leads.status = 'NEW' AND excluded.last_message_direction = 'outbound'
                        THEN 'CONTACTED'
                        ELSE inbound_leads.status
                      END,
                      notes = CASE 
                        WHEN excluded.notes IS NOT NULL AND excluded.notes != '[]' THEN excluded.notes 
                        ELSE inbound_leads.notes 
                      END,
                      raw_metadata = excluded.raw_metadata,
                      unread = excluded.unread;`
                  ).bind(
                    leadId, effectiveProjectId, user.id, conn.id, partner.id || sHandle,
                    sName, sHandle, lastMsg, conv.id || null, initialStatus, isUnread, messageDirection,
                    JSON.stringify(metaPayload), JSON.stringify(threadNotes),
                    customerInquiryTime || lastTime, lastTime
                  ).run();
                  syncedCount++;
                }
              }
            }
          } else if (plat === 'gmail') {
            const res: any = await composio.tools.execute('GMAIL_LIST_MESSAGES', {
              connectedAccountId: conn.composio_connection_id,
              userId: conn.user_id,
              arguments: { q: 'is:inbox', maxResults: 10 },
            }).catch(() => null);

            const msgList = res?.data?.messages || [];
            if (Array.isArray(msgList) && msgList.length > 0) {
              for (const m of msgList.slice(0, 5)) {
                const leadId = `lead_gm_${conn.id}_${m.id}`;
                const leadEmail = m.from || m.sender || 'lead@client.com';
                const subject = m.subject || m.snippet || 'Pertanyaan Layanan';
                
                // Native Read Status Sync: Detect UNREAD label from Gmail
                const labelList: string[] = Array.isArray(m.labelIds) ? m.labelIds : (Array.isArray(m.labels) ? m.labels : []);
                const isUnread = labelList.includes('UNREAD') ? 1 : 0;

                await c.env.DB.prepare(
                  `INSERT INTO inbound_leads (
                    id, project_id, user_id, connection_id, platform, external_sender_id,
                    sender_name, sender_handle, last_message, thread_id, status, source_attribution,
                    unread, raw_metadata, first_contact_at, last_contact_at, created_at
                  ) VALUES (?, ?, ?, ?, 'gmail', ?, ?, ?, ?, ?, 'NEW', 'cta_button', ?, ?, datetime('now'), datetime('now'), datetime('now'))
                  ON CONFLICT(project_id, platform, external_sender_id) DO UPDATE SET
                    last_message = excluded.last_message,
                    unread = excluded.unread,
                    last_contact_at = excluded.last_contact_at;`
                ).bind(
                  leadId, projectId, user.id, conn.id, leadEmail,
                  leadEmail.split('@')[0], leadEmail, subject, m.threadId || m.id,
                  isUnread,
                  JSON.stringify(m)
                ).run();
                syncedCount++;
              }
            }
          }
        } catch (itemErr: any) {
          console.warn(`[Leads Sync] Notice for ${plat}:`, itemErr.message);
        }
      }
    }

    let responseMessage = '';
    if (syncedCount > 0) {
      responseMessage = `${syncedCount} percakapan leads berhasil disinkronkan ke database.`;
      if (syncWarnings.length > 0) {
        responseMessage += ` (${syncWarnings.join('; ')})`;
      }
    } else if (syncWarnings.length > 0) {
      responseMessage = syncWarnings.join('; ');
    } else {
      responseMessage = 'Sinkronisasi selesai. Tidak ada pesan prospek baru.';
    }

    return c.json({
      success: syncWarnings.length === 0 || syncedCount > 0,
      message: responseMessage,
      warnings: syncWarnings.length > 0 ? syncWarnings : undefined,
      syncedCount,
    });
  } catch (err: any) {
    console.error('[Leads Sync Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal menyinkronkan leads' }, 500);
  }
});

// -------------------------------------------------------------
// POST /api/composio/leads
// Manually registers a new inbound lead (from phone, custom form, or manual entry)
// -------------------------------------------------------------
composioRouter.post('/leads', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  try {
    await ensureSocialTables(c.env.DB);
    const body = await c.req.json().catch(() => ({}));

    const rawProjectId = body.projectId;
    const projectId = await resolveValidProject(c.env.DB, rawProjectId, user.id);
    const platform = String(body.platform || 'whatsapp').trim().toLowerCase();
    const senderName = String(body.senderName || 'Calon Prospek').trim();
    const senderHandle = String(body.senderHandle || body.externalSenderId || '').trim();
    const lastMessage = String(body.lastMessage || 'Halo, saya tertarik dengan layanan Anda.').trim();
    const validStatuses = ['NEW', 'CONTACTED', 'QUALIFIED', 'NEGOTIATION', 'CONVERTED', 'LOST', 'SPAM'];
    const rawStatus = String(body.status || 'NEW').trim().toUpperCase();
    const status = validStatuses.includes(rawStatus) ? rawStatus : 'NEW';
    const sourceAttribution = String(body.sourceAttribution || 'manual_entry').trim();
    const dealValue = Number(body.dealValue) || 0;
    const nextFollowUpAt = body.nextFollowUpAt ? String(body.nextFollowUpAt).trim() : null;

    let initialNotes: string | null = null;
    if (body.notes && typeof body.notes === 'string') {
      try {
        JSON.parse(body.notes);
        initialNotes = body.notes;
      } catch {
        initialNotes = JSON.stringify([
          {
            id: `note_${Date.now().toString(36)}`,
            author: user.username || 'User',
            text: body.notes.trim(),
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    }

    // Gunakan externalSenderId dari form, fallback ke senderHandle, atau fallback id unik
    let externalSenderId = String(body.externalSenderId || senderHandle || `manual_${Date.now()}`).trim();
    // Normalisasi format nomor WhatsApp jika berawalan 08... ke 628...
    if (platform === 'whatsapp') {
      const cleanDigits = externalSenderId.replace(/[^0-9]/g, '');
      if (cleanDigits.startsWith('0')) {
        externalSenderId = '62' + cleanDigits.slice(1);
      } else if (cleanDigits.length > 0) {
        externalSenderId = cleanDigits;
      }
    }

    const leadId = `lead_${platform}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

    const metaPayload = {
      initialInquiry: lastMessage,
      direction: 'inbound',
      creator: user.username || user.email || 'Admin',
      channelSource: 'manual_entry',
    };

    await c.env.DB.prepare(
      `INSERT INTO inbound_leads (
        id, project_id, user_id, connection_id, platform, external_sender_id,
        sender_name, sender_handle, last_message, thread_id, status, source_attribution,
        deal_value, next_follow_up_at, notes, unread, last_message_direction, raw_metadata, first_contact_at, last_contact_at, created_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 1, 'inbound', ?, datetime('now'), datetime('now'), datetime('now'))
      ON CONFLICT(project_id, platform, external_sender_id) DO UPDATE SET
        last_message = excluded.last_message,
        last_contact_at = datetime('now'),
        status = excluded.status,
        deal_value = CASE WHEN excluded.deal_value > 0 THEN excluded.deal_value ELSE inbound_leads.deal_value END,
        next_follow_up_at = COALESCE(excluded.next_follow_up_at, inbound_leads.next_follow_up_at),
        notes = COALESCE(excluded.notes, inbound_leads.notes);`
    )
      .bind(
        leadId, projectId, user.id, platform, externalSenderId,
        senderName, senderHandle, lastMessage, status, sourceAttribution,
        dealValue, nextFollowUpAt, initialNotes, JSON.stringify(metaPayload)
      )
      .run();

    return c.json({
      success: true,
      message: 'Prospek berhasil ditambahkan',
      leadId,
    });
  } catch (err: any) {
    console.error('[Add Lead Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal menambahkan prospek' }, 500);
  }
});

// -------------------------------------------------------------
// POST /api/composio/leads/bulk-update
// Atomically updates status or deal value for multiple leads via D1 batch
// -------------------------------------------------------------
composioRouter.post('/leads/bulk-update', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  const body = await c.req.json().catch(() => ({}));
  const { leadIds, status, dealValue } = body;

  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    return c.json({ success: false, error: 'Daftar ID prospek tidak boleh kosong' }, 400);
  }

  try {
    await ensureSocialTables(c.env.DB);

    const validStatuses = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'CONVERTED', 'LOST', 'SPAM'];
    const updateClauses: string[] = ['updated_at = CURRENT_TIMESTAMP'];
    const clauseParams: any[] = [];

    if (status) {
      const st = String(status).toUpperCase();
      if (validStatuses.includes(st)) {
        updateClauses.push('status = ?');
        clauseParams.push(st);
      }
    }

    if (dealValue !== undefined && !isNaN(Number(dealValue))) {
      updateClauses.push('deal_value = ?');
      clauseParams.push(Number(dealValue));
    }

    if (clauseParams.length === 0) {
      return c.json({ success: false, error: 'Tidak ada data pembaruan yang valid' }, 400);
    }

    const sql = `UPDATE inbound_leads SET ${updateClauses.join(', ')} WHERE id = ? AND user_id = ?;`;
    const batchStatements = leadIds.map((id: string) => {
      return c.env.DB.prepare(sql).bind(...clauseParams, id, user.id);
    });

    // Cloudflare D1 batching: chunk to max 100 per call for bulletproof scalability
    const BATCH_CHUNK_SIZE = 100;
    for (let i = 0; i < batchStatements.length; i += BATCH_CHUNK_SIZE) {
      const chunk = batchStatements.slice(i, i + BATCH_CHUNK_SIZE);
      await c.env.DB.batch(chunk);
    }

    return c.json({
      success: true,
      message: `${leadIds.length} prospek berhasil diperbarui secara massal`,
      updatedCount: leadIds.length,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Gagal memperbarui prospek secara massal' }, 500);
  }
});

// -------------------------------------------------------------
// PATCH /api/composio/leads/:id
// Updates lead pipeline status, deal value, follow-up schedule, notes, or marks as read
// -------------------------------------------------------------
composioRouter.patch('/leads/:id', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  const leadId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  try {
    await ensureSocialTables(c.env.DB);

    const validStatuses = ['NEW', 'CONTACTED', 'QUALIFIED', 'NEGOTIATION', 'CONVERTED', 'LOST', 'SPAM'];
    let updateSql: string[] = [];
    let params: any[] = [];

    if (body.status) {
      const st = String(body.status).toUpperCase();
      if (validStatuses.includes(st)) {
        updateSql.push('status = ?');
        params.push(st);
      }
    }

    if (body.unread !== undefined) {
      updateSql.push('unread = ?');
      params.push(body.unread ? 1 : 0);

      // Native Read Status Sync: When user marks as read in CRM, perform best-effort native sync
      if (!body.unread && c.env.COMPOSIO_API_KEY) {
        const syncNativeRead = async () => {
          try {
            const comp = getComposioClient(c.env.COMPOSIO_API_KEY);
            if (!comp) return;

            const targetLead: any = await c.env.DB.prepare(
              'SELECT platform, external_sender_id, thread_id, connection_id FROM inbound_leads WHERE id = ? AND user_id = ? LIMIT 1;'
            ).bind(leadId, user.id).first();

            if (!targetLead) return;

            let conn: any = null;
            if (targetLead.connection_id) {
              conn = await c.env.DB.prepare(
                'SELECT composio_connection_id, user_id FROM social_connections WHERE composio_connection_id = ? AND user_id = ? LIMIT 1;'
              ).bind(targetLead.connection_id, user.id).first();
            }
            if (!conn) {
              conn = await c.env.DB.prepare(
                'SELECT composio_connection_id, user_id FROM social_connections WHERE platform = ? AND user_id = ? AND status = \'ACTIVE\' LIMIT 1;'
              ).bind(targetLead.platform, user.id).first();
            }

            if (conn && conn.composio_connection_id) {
              const plat = String(targetLead.platform).toLowerCase();
              if (plat === 'gmail' && targetLead.thread_id) {
                await comp.tools.execute('GMAIL_MODIFY_THREAD', {
                  connectedAccountId: conn.composio_connection_id,
                  userId: conn.user_id,
                  arguments: {
                    id: targetLead.thread_id,
                    removeLabelIds: ['UNREAD'],
                  },
                }).catch(() => null);
              }
            }
          } catch (syncErr: any) {
            console.warn('[Native Read Sync Notice]', syncErr.message);
          }
        };

        if (c.executionCtx?.waitUntil) {
          c.executionCtx.waitUntil(syncNativeRead());
        } else {
          syncNativeRead().catch(() => null);
        }
      }
    }

    if (body.lastMessage) {
      updateSql.push('last_message = ?');
      params.push(String(body.lastMessage));
    }

    if (body.dealValue !== undefined) {
      updateSql.push('deal_value = ?');
      params.push(Math.max(0, Number(body.dealValue) || 0));
    }

    if (body.nextFollowUpAt !== undefined) {
      updateSql.push('next_follow_up_at = ?');
      params.push(body.nextFollowUpAt ? String(body.nextFollowUpAt).trim() : null);
    }

    if (body.notes !== undefined) {
      updateSql.push('notes = ?');
      params.push(body.notes ? String(body.notes) : null);
    }

    // Append internal sales note / activity log
    if (body.appendNote && String(body.appendNote).trim()) {
      const existingLead: any = await c.env.DB.prepare(
        'SELECT notes FROM inbound_leads WHERE id = ? AND user_id = ? LIMIT 1;'
      )
        .bind(leadId, user.id)
        .first();

      let notesList: any[] = [];
      if (existingLead && existingLead.notes) {
        try {
          const parsed = JSON.parse(existingLead.notes);
          if (Array.isArray(parsed)) {
            notesList = parsed;
          } else {
            notesList = [{ id: 'n_prev', author: 'Sistem', text: existingLead.notes, createdAt: new Date().toISOString() }];
          }
        } catch {
          notesList = [{ id: 'n_prev', author: 'Sistem', text: existingLead.notes, createdAt: new Date().toISOString() }];
        }
      }

      notesList.unshift({
        id: `note_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`,
        author: user.username || 'User',
        text: String(body.appendNote).trim(),
        createdAt: new Date().toISOString(),
      });

      updateSql.push('notes = ?');
      params.push(JSON.stringify(notesList));
    }

    // Capture structured Lost Reason when transitioning to LOST
    if (body.lostReason && String(body.lostReason).trim()) {
      const reasonText = String(body.lostReason).trim();
      const existingLead: any = await c.env.DB.prepare(
        'SELECT notes, raw_metadata FROM inbound_leads WHERE id = ? AND user_id = ? LIMIT 1;'
      )
        .bind(leadId, user.id)
        .first();

      let notesList: any[] = [];
      if (existingLead && existingLead.notes) {
        try {
          const parsed = JSON.parse(existingLead.notes);
          if (Array.isArray(parsed)) {
            notesList = parsed;
          } else {
            notesList = [{ id: 'n_prev', author: 'Sistem', text: existingLead.notes, createdAt: new Date().toISOString() }];
          }
        } catch {
          notesList = [{ id: 'n_prev', author: 'Sistem', text: existingLead.notes, createdAt: new Date().toISOString() }];
        }
      }

      notesList.unshift({
        id: `lost_${Date.now().toString(36)}`,
        author: user.username || 'Admin',
        text: `[Alasan Batal / Lost]: ${reasonText}`,
        createdAt: new Date().toISOString(),
      });

      updateSql.push('notes = ?');
      params.push(JSON.stringify(notesList));

      let metaObj: any = {};
      if (existingLead && existingLead.raw_metadata) {
        try {
          metaObj = JSON.parse(existingLead.raw_metadata);
        } catch {}
      }
      metaObj.lostReason = reasonText;
      metaObj.lostAt = new Date().toISOString();
      updateSql.push('raw_metadata = ?');
      params.push(JSON.stringify(metaObj));
    }

    if (updateSql.length === 0) {
      return c.json({ success: false, error: 'Tidak ada data pembaruan' }, 400);
    }

    updateSql.push("last_contact_at = datetime('now')");
    params.push(leadId, user.id);

    await c.env.DB.prepare(
      `UPDATE inbound_leads SET ${updateSql.join(', ')} WHERE id = ? AND user_id = ?;`
    )
      .bind(...params)
      .run();

    return c.json({
      success: true,
      message: 'Status dan data prospek berhasil diperbarui',
    });
  } catch (err: any) {
    console.error('[Patch Lead Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal memperbarui prospek' }, 500);
  }
});

// -------------------------------------------------------------
// POST /api/composio/leads/:id/reply
// Sends an in-app reply via Composio API or logs an outbound app dispatch
// -------------------------------------------------------------
composioRouter.post('/leads/:id/reply', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  const leadId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const replyMessage = String(body.message || '').trim();
  const directSend = Boolean(body.directSend);

  if (!replyMessage) {
    return c.json({ success: false, error: 'Isi balasan tidak boleh kosong' }, 400);
  }

  try {
    await ensureSocialTables(c.env.DB);

    const lead: any = await c.env.DB.prepare(
      'SELECT * FROM inbound_leads WHERE id = ? AND user_id = ? LIMIT 1;'
    )
      .bind(leadId, user.id)
      .first();

    if (!lead) {
      return c.json({ success: false, error: 'Prospek tidak ditemukan' }, 404);
    }

    let apiSent = false;
    let directSendError: string | null = null;

    if (directSend) {
      // Attempt sending via Composio / Platform API
      try {
        let composio = null;
        if (c.env.COMPOSIO_API_KEY) {
          composio = getComposioClient(c.env.COMPOSIO_API_KEY);
        }

        if (composio) {
          // Find matching connection
          let conn: any = null;
          if (lead.connection_id) {
            conn = await c.env.DB.prepare(
              'SELECT * FROM social_connections WHERE composio_connection_id = ? AND user_id = ? LIMIT 1;'
            )
              .bind(lead.connection_id, user.id)
              .first();
          }
          if (!conn) {
            conn = await c.env.DB.prepare(
              'SELECT * FROM social_connections WHERE platform = ? AND user_id = ? AND status = \'ACTIVE\' LIMIT 1;'
            )
              .bind(lead.platform, user.id)
              .first();
          }

          if (conn && conn.composio_connection_id) {
            const plat = lead.platform.toLowerCase();
            if (plat === 'instagram') {
              const res: any = await composio.tools.execute('INSTAGRAM_SEND_DIRECT_MESSAGE', {
                connectedAccountId: conn.composio_connection_id,
                userId: conn.user_id,
                arguments: {
                  recipient_id: lead.external_sender_id,
                  message: replyMessage,
                },
                version: '20261014_00',
              }).catch((e: any) => ({ successful: false, error: e.message }));

              if (res && res.successful !== false && !res.error && !res.data?.http_error) {
                apiSent = true;
              } else {
                const msg = res?.error || res?.data?.message || 'Gagal mengirim langsung via Meta API';
                directSendError = String(msg);
                console.warn('[Chat Reply] Instagram API send note:', directSendError);
              }
            } else if (plat === 'gmail') {
              const res: any = await composio.tools.execute('GMAIL_SEND_MESSAGE', {
                connectedAccountId: conn.composio_connection_id,
                userId: conn.user_id,
                arguments: {
                  to: lead.sender_handle || lead.external_sender_id,
                  subject: `Re: Respon CRM Firenalytics`,
                  body: replyMessage,
                },
              }).catch((e: any) => ({ successful: false, error: e.message }));

              if (res && res.successful !== false && !res.error) {
                apiSent = true;
              } else {
                directSendError = res?.error || 'Gagal mengirim email langsung';
              }
            } else {
              directSendError = `Pengiriman API langsung belum didukung untuk platform ${lead.platform}. Pesan dicatat sebagai outbound dispatch.`;
            }
          } else {
            directSendError = 'Koneksi akun platform aktif tidak ditemukan. Balasan dicatat ke riwayat prospek.';
          }
        } else {
          directSendError = 'Composio API key belum terkonfigurasi. Balasan dicatat ke riwayat prospek.';
        }
      } catch (err: any) {
        directSendError = err.message || 'Terjadi kendala saat menghubungi API platform';
        console.warn('[Chat Reply Exception]', directSendError);
      }
    }

    // Append outbound reply into notes JSON structure
    let notesList: any[] = [];
    if (lead.notes) {
      try {
        const parsed = JSON.parse(lead.notes);
        if (Array.isArray(parsed)) {
          notesList = parsed;
        } else {
          notesList = [{
            id: 'n_prev',
            author: 'Sistem',
            text: lead.notes,
            createdAt: lead.last_contact_at || new Date().toISOString(),
          }];
        }
      } catch {
        notesList = [{
          id: 'n_prev',
          author: 'Sistem',
          text: lead.notes,
          createdAt: lead.last_contact_at || new Date().toISOString(),
        }];
      }
    }

    // Preservasi pesan asli customer agar tidak hilang saat admin mengirim balasan
    const hasInboundMessage = notesList.some((n: any) => n.direction === 'inbound');
    if (!hasInboundMessage && lead.last_message && lead.last_message_direction !== 'outbound') {
      notesList.push({
        id: `inbound_${lead.id}`,
        author: lead.sender_handle || lead.sender_name || 'Customer',
        type: 'chat',
        text: lead.last_message,
        direction: 'inbound',
        createdAt: lead.first_contact_at || lead.created_at || new Date().toISOString(),
      });
    }

    const replyEntry = {
      id: `reply_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`,
      author: user.username || user.email || 'Admin',
      type: 'reply',
      text: replyMessage,
      direction: 'outbound',
      channel: lead.platform,
      apiSent: apiSent,
      createdAt: new Date().toISOString(),
    };

    notesList.unshift(replyEntry);

    // Amankan pesan awal di raw_metadata
    let metaObj: any = {};
    if (lead.raw_metadata) {
      try { metaObj = JSON.parse(lead.raw_metadata); } catch {}
    }
    if (!metaObj.initialInquiry && lead.last_message && lead.last_message_direction !== 'outbound') {
      metaObj.initialInquiry = lead.last_message;
    }

    const nowIso = new Date().toISOString();
    await c.env.DB.prepare(`
      UPDATE inbound_leads 
      SET last_message = ?,
          last_message_direction = 'outbound',
          status = CASE WHEN status = 'NEW' THEN 'CONTACTED' ELSE status END,
          unread = 0,
          raw_metadata = ?,
          last_contact_at = ?,
          notes = ?
      WHERE id = ? AND user_id = ?;
    `)
      .bind(replyMessage, JSON.stringify(metaObj), nowIso, JSON.stringify(notesList), leadId, user.id)
      .run();

    const updatedLead: any = await c.env.DB.prepare(
      'SELECT * FROM inbound_leads WHERE id = ? AND user_id = ? LIMIT 1;'
    )
      .bind(leadId, user.id)
      .first();

    return c.json({
      success: true,
      message: apiSent
        ? 'Balasan berhasil terkirim langsung ke customer'
        : (directSendError
            ? `Pesan dicatat di riwayat internal (${directSendError})`
            : 'Balasan berhasil dicatat di riwayat prospek'),
      apiSent,
      directSendError,
      data: updatedLead,
    });
  } catch (err: any) {
    console.error('[Leads Reply Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal memproses balasan pesan' }, 500);
  }
});

// -------------------------------------------------------------
// DELETE /api/composio/leads/:id
// Deletes an inbound lead
// -------------------------------------------------------------
composioRouter.delete('/leads/:id', async (c) => {
  const user = await extractUser(c);
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
  }

  const leadId = c.req.param('id');

  try {
    await ensureSocialTables(c.env.DB);

    await c.env.DB.prepare(
      `DELETE FROM inbound_leads WHERE id = ? AND user_id = ?;`
    ).bind(leadId, user.id).run();

    return c.json({
      success: true,
      message: 'Prospek berhasil dihapus',
    });
  } catch (err: any) {
    console.error('[Delete Lead Error]', err.message);
    return c.json({ success: false, error: err.message || 'Gagal menghapus prospek' }, 500);
  }
});

export { composioRouter };

