import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { verify } from 'hono/jwt';
import type { Bindings } from '../../worker';
import {
  anonymizeIp,
  checkRateLimit,
  ensureUsersProfileColumns,
  getJwtSecret,
  sanitizeInput,
  verifyPassword,
} from '../../lib/security';
import { handleSocialMediaSync } from '../../jobs/socialSyncJob';

type AdminVariables = {
  adminUser: {
    id: string;
    username: string;
    email: string;
    name: string;
  };
};

export const adminRouter = new Hono<{ Bindings: Bindings; Variables: AdminVariables }>();

function getClientIp(c: any): string {
  return (
    c.req.header('CF-Connecting-IP') ||
    c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

async function writeAdminAuditLog(
  db: D1Database,
  params: {
    adminUserId: string;
    action: string;
    targetType: 'user' | 'project' | 'connection' | 'system';
    targetId: string;
    metadata?: Record<string, unknown>;
    ipAddress?: string;
  }
): Promise<void> {
  const id = `aud_${crypto.randomUUID()}`;
  const metadataJson = params.metadata ? JSON.stringify(params.metadata) : null;
  const maskedIp = anonymizeIp(params.ipAddress);

  await db
    .prepare(
      `INSERT INTO admin_audit_logs (id, admin_user_id, action, target_type, target_id, metadata_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?);`
    )
    .bind(
      id,
      params.adminUserId,
      params.action,
      params.targetType,
      params.targetId,
      metadataJson,
      maskedIp
    )
    .run();
}

async function requireStepUpPassword(
  db: D1Database,
  adminUserId: string,
  adminPassword: string
): Promise<boolean> {
  if (!adminPassword || typeof adminPassword !== 'string') return false;
  const row = await db
    .prepare(`SELECT password_hash FROM users WHERE id = ? LIMIT 1;`)
    .bind(adminUserId)
    .first<{ password_hash: string }>();
  if (!row?.password_hash) return false;
  return verifyPassword(adminPassword, row.password_hash);
}

/**
 * Middleware ketat Superadmin:
 * 1. Rate-limit khusus endpoint admin
 * 2. Verifikasi JWT + token_version
 * 3. Verifikasi langsung ke D1 bahwa system_role === 'superadmin' dan is_suspended === 0
 */
adminRouter.use('*', async (c, next) => {
  const rawIp = getClientIp(c);
  if (checkRateLimit('auth', `admin:${rawIp}`, 120, 60_000)) {
    return c.json(
      { success: false, error: 'Terlalu banyak permintaan ke konsol admin. Coba lagi sebentar.' },
      429
    );
  }

  try {
    const token =
      getCookie(c, 'auth_token') ||
      c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return c.json({ success: false, error: 'Unauthorized: Sesi tidak ditemukan' }, 401);
    }

    const payload = (await verify(token, getJwtSecret(c), 'HS256')) as any;
    if (!payload?.sub) {
      return c.json({ success: false, error: 'Unauthorized: Token tidak valid' }, 401);
    }

    await ensureUsersProfileColumns(c.env.DB);
    const dbUser = await c.env.DB.prepare(
      `SELECT id, username, email, name, token_version, system_role, is_suspended
       FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(payload.sub)
      .first<any>();

    if (!dbUser) {
      return c.json({ success: false, error: 'Unauthorized: Akun tidak ditemukan' }, 401);
    }
    if (Number(dbUser.is_suspended || 0) === 1) {
      return c.json({ success: false, error: 'Forbidden: Akun Anda sedang ditangguhkan' }, 403);
    }
    if (Number(dbUser.token_version || 1) !== Number(payload.tv || 1)) {
      return c.json({ success: false, error: 'Unauthorized: Sesi telah dicabut' }, 401);
    }
    if (dbUser.system_role !== 'superadmin') {
      return c.json(
        { success: false, error: 'Forbidden: Akses khusus Superadmin diperlukan' },
        403
      );
    }

    c.set('adminUser', {
      id: dbUser.id,
      username: dbUser.username,
      email: dbUser.email,
      name: dbUser.name,
    });
    await next();
  } catch {
    return c.json({ success: false, error: 'Unauthorized: Gagal memverifikasi sesi' }, 401);
  }
});

// GET /api/admin/overview
adminRouter.get('/overview', async (c) => {
  try {
    const [
      userStats,
      projectStats,
      connStats,
      leadsStats,
      auditStats,
    ] = await Promise.all([
      c.env.DB.prepare(
        `SELECT
          COUNT(*) AS total_users,
          SUM(CASE WHEN COALESCE(is_suspended, 0) = 0 THEN 1 ELSE 0 END) AS active_users,
          SUM(CASE WHEN COALESCE(is_suspended, 0) = 1 THEN 1 ELSE 0 END) AS suspended_users,
          SUM(CASE WHEN system_role = 'superadmin' THEN 1 ELSE 0 END) AS superadmin_count
         FROM users;`
      ).first<any>(),
      c.env.DB.prepare(
        `SELECT
          COUNT(*) AS total_projects,
          SUM(CASE WHEN COALESCE(is_active, 1) = 1 THEN 1 ELSE 0 END) AS active_projects
         FROM projects;`
      ).first<any>(),
      c.env.DB.prepare(
        `SELECT
          COUNT(*) AS total_connections,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_connections
         FROM social_connections;`
      ).first<any>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS total_leads FROM inbound_leads;`).first<any>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS audit_24h FROM admin_audit_logs WHERE created_at >= datetime('now', '-1 day');`
      ).first<any>(),
    ]);

    return c.json({
      success: true,
      data: {
        totalUsers: Number(userStats?.total_users || 0),
        activeUsers: Number(userStats?.active_users || 0),
        suspendedUsers: Number(userStats?.suspended_users || 0),
        superadminCount: Number(userStats?.superadmin_count || 0),
        totalProjects: Number(projectStats?.total_projects || 0),
        activeProjects: Number(projectStats?.active_projects || 0),
        totalConnections: Number(connStats?.total_connections || 0),
        activeConnections: Number(connStats?.active_connections || 0),
        totalLeads: Number(leadsStats?.total_leads || 0),
        auditEvents24h: Number(auditStats?.audit_24h || 0),
      },
    });
  } catch (err: any) {
    console.error('[Admin Overview Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat ringkasan platform' }, 500);
  }
});

// GET /api/admin/users
adminRouter.get('/users', async (c) => {
  try {
    const q = sanitizeInput(c.req.query('q') || '', 100).toLowerCase();
    const status = sanitizeInput(c.req.query('status') || 'all', 20);
    const role = sanitizeInput(c.req.query('role') || 'all', 20);
    const limit = Math.min(Math.max(Number(c.req.query('limit') || 50), 1), 100);
    const offset = Math.max(Number(c.req.query('offset') || 0), 0);

    const conditions: string[] = [];
    const bindings: unknown[] = [];

    if (q) {
      conditions.push(`(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(u.username) LIKE ?)`);
      const like = `%${q}%`;
      bindings.push(like, like, like);
    }
    if (status === 'active') {
      conditions.push(`COALESCE(u.is_suspended, 0) = 0`);
    } else if (status === 'suspended') {
      conditions.push(`COALESCE(u.is_suspended, 0) = 1`);
    }
    if (role === 'superadmin' || role === 'user') {
      conditions.push(`COALESCE(u.system_role, 'user') = ?`);
      bindings.push(role);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { results } = await c.env.DB.prepare(
      `SELECT
        u.id,
        u.name,
        u.email,
        u.username,
        u.job_title,
        u.avatar_color,
        COALESCE(u.system_role, 'user') AS system_role,
        COALESCE(u.is_suspended, 0) AS is_suspended,
        COALESCE(u.email_verified, 0) AS email_verified,
        u.last_login_at,
        u.last_login_ip,
        u.created_at,
        (
          SELECT COUNT(DISTINCT p.id)
          FROM projects p
          LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = u.id
          WHERE p.owner_id = u.id OR pm.user_id = u.id
        ) AS workspace_count
       FROM users u
       ${whereClause}
       ORDER BY
         CASE WHEN COALESCE(u.system_role, 'user') = 'superadmin' THEN 0 ELSE 1 END,
         u.created_at DESC
       LIMIT ? OFFSET ?;`
    )
      .bind(...bindings, limit, offset)
      .all<any>();

    return c.json({
      success: true,
      data: (results || []).map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        username: row.username,
        jobTitle: row.job_title || '',
        avatarColor: row.avatar_color || 'zinc',
        systemRole: row.system_role === 'superadmin' ? 'superadmin' : 'user',
        isSuspended: Boolean(row.is_suspended),
        emailVerified: Boolean(row.email_verified),
        lastLoginAt: row.last_login_at || null,
        lastLoginIp: row.last_login_ip || null,
        createdAt: row.created_at || null,
        workspaceCount: Number(row.workspace_count || 0),
      })),
    });
  } catch (err: any) {
    console.error('[Admin Users Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat daftar pengguna' }, 500);
  }
});

// PATCH /api/admin/users/:id (Step-Up Password Required)
adminRouter.patch('/users/:id', async (c) => {
  try {
    const adminUser = c.get('adminUser');
    const targetId = sanitizeInput(c.req.param('id'), 100);
    const body = await c.req.json().catch(() => ({}));

    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
    const hasSuspendedUpdate = typeof body.isSuspended === 'boolean';
    const hasRoleUpdate = body.systemRole === 'user' || body.systemRole === 'superadmin';
    const reason = sanitizeInput(body.reason || '', 250);

    if (!hasSuspendedUpdate && !hasRoleUpdate) {
      return c.json({ success: false, error: 'Tidak ada perubahan yang dikirimkan' }, 400);
    }

    const passwordValid = await requireStepUpPassword(c.env.DB, adminUser.id, adminPassword);
    if (!passwordValid) {
      return c.json(
        { success: false, error: 'Verifikasi kata sandi Superadmin gagal atau tidak valid' },
        403
      );
    }

    if (targetId === adminUser.id) {
      if (hasSuspendedUpdate && body.isSuspended === true) {
        return c.json(
          { success: false, error: 'Tidak dapat menangguhkan akun Superadmin Anda sendiri' },
          400
        );
      }
      if (hasRoleUpdate && body.systemRole !== 'superadmin') {
        return c.json(
          { success: false, error: 'Tidak dapat menurunkan peran Superadmin Anda sendiri' },
          400
        );
      }
    }

    const targetUser = await c.env.DB.prepare(
      `SELECT id, username, email, system_role, is_suspended FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(targetId)
      .first<any>();

    if (!targetUser) {
      return c.json({ success: false, error: 'Pengguna tidak ditemukan' }, 404);
    }

    const nextSuspended = hasSuspendedUpdate
      ? body.isSuspended
        ? 1
        : 0
      : Number(targetUser.is_suspended || 0);
    const nextRole = hasRoleUpdate ? body.systemRole : targetUser.system_role || 'user';
    const shouldRevokeSessions =
      nextSuspended === 1 ||
      (targetUser.system_role === 'superadmin' && nextRole !== 'superadmin');

    await c.env.DB.prepare(
      `UPDATE users
       SET is_suspended = ?,
           system_role = ?,
           token_version = CASE WHEN ? = 1 THEN COALESCE(token_version, 1) + 1 ELSE token_version END,
           updated_at = datetime('now')
       WHERE id = ?;`
    )
      .bind(nextSuspended, nextRole, shouldRevokeSessions ? 1 : 0, targetId)
      .run();

    await writeAdminAuditLog(c.env.DB, {
      adminUserId: adminUser.id,
      action: hasRoleUpdate ? 'USER_ROLE_UPDATED' : 'USER_STATUS_UPDATED',
      targetType: 'user',
      targetId,
      metadata: {
        targetUsername: targetUser.username,
        previousRole: targetUser.system_role || 'user',
        nextRole,
        previousSuspended: Boolean(targetUser.is_suspended),
        nextSuspended: Boolean(nextSuspended),
        sessionsRevoked: shouldRevokeSessions,
        reason: reason || undefined,
      },
      ipAddress: getClientIp(c),
    });

    return c.json({
      success: true,
      data: {
        id: targetId,
        systemRole: nextRole,
        isSuspended: Boolean(nextSuspended),
        sessionsRevoked: shouldRevokeSessions,
      },
    });
  } catch (err: any) {
    console.error('[Admin Update User Error]', err.message);
    return c.json({ success: false, error: 'Gagal memperbarui status pengguna' }, 500);
  }
});

// POST /api/admin/users/:id/revoke-sessions
adminRouter.post('/users/:id/revoke-sessions', async (c) => {
  try {
    const adminUser = c.get('adminUser');
    const targetId = sanitizeInput(c.req.param('id'), 100);

    const targetUser = await c.env.DB.prepare(
      `SELECT id, username FROM users WHERE id = ? LIMIT 1;`
    )
      .bind(targetId)
      .first<any>();

    if (!targetUser) {
      return c.json({ success: false, error: 'Pengguna tidak ditemukan' }, 404);
    }

    await c.env.DB.prepare(
      `UPDATE users SET token_version = COALESCE(token_version, 1) + 1, updated_at = datetime('now') WHERE id = ?;`
    )
      .bind(targetId)
      .run();

    await writeAdminAuditLog(c.env.DB, {
      adminUserId: adminUser.id,
      action: 'USER_SESSIONS_REVOKED',
      targetType: 'user',
      targetId,
      metadata: { targetUsername: targetUser.username },
      ipAddress: getClientIp(c),
    });

    return c.json({ success: true, message: 'Seluruh sesi pengguna berhasil dicabut' });
  } catch (err: any) {
    console.error('[Admin Revoke Sessions Error]', err.message);
    return c.json({ success: false, error: 'Gagal mencabut sesi pengguna' }, 500);
  }
});

// GET /api/admin/projects
adminRouter.get('/projects', async (c) => {
  try {
    const q = sanitizeInput(c.req.query('q') || '', 100).toLowerCase();
    const status = sanitizeInput(c.req.query('status') || 'all', 20);
    const limit = Math.min(Math.max(Number(c.req.query('limit') || 50), 1), 100);
    const offset = Math.max(Number(c.req.query('offset') || 0), 0);

    const conditions: string[] = [];
    const bindings: unknown[] = [];

    if (q) {
      conditions.push(`(LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.domain, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)`);
      const like = `%${q}%`;
      bindings.push(like, like, like);
    }
    if (status === 'active') {
      conditions.push(`COALESCE(p.is_active, 1) = 1`);
    } else if (status === 'inactive') {
      conditions.push(`COALESCE(p.is_active, 1) = 0`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { results } = await c.env.DB.prepare(
      `SELECT
        p.id,
        p.name,
        p.domain,
        COALESCE(p.is_active, 1) AS is_active,
        p.owner_id,
        p.created_at,
        u.name AS owner_name,
        u.email AS owner_email,
        (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS members_count,
        (SELECT COUNT(*) FROM social_connections sc WHERE sc.project_id = p.id) AS connections_count
       FROM projects p
       LEFT JOIN users u ON p.owner_id = u.id
       ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?;`
    )
      .bind(...bindings, limit, offset)
      .all<any>();

    return c.json({
      success: true,
      data: (results || []).map((row) => ({
        id: row.id,
        name: row.name,
        domain: row.domain || '',
        isActive: Boolean(row.is_active),
        ownerId: row.owner_id || null,
        ownerName: row.owner_name || 'System',
        ownerEmail: row.owner_email || '-',
        membersCount: Number(row.members_count || 0),
        connectionsCount: Number(row.connections_count || 0),
        createdAt: row.created_at || null,
      })),
    });
  } catch (err: any) {
    console.error('[Admin Projects Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat daftar workspace' }, 500);
  }
});

// PATCH /api/admin/projects/:id
adminRouter.patch('/projects/:id', async (c) => {
  try {
    const adminUser = c.get('adminUser');
    const projectId = sanitizeInput(c.req.param('id'), 100);
    const body = await c.req.json().catch(() => ({}));

    if (typeof body.isActive !== 'boolean') {
      return c.json({ success: false, error: 'Status isActive wajib berupa boolean' }, 400);
    }

    const project = await c.env.DB.prepare(
      `SELECT id, name, is_active FROM projects WHERE id = ? LIMIT 1;`
    )
      .bind(projectId)
      .first<any>();

    if (!project) {
      return c.json({ success: false, error: 'Workspace tidak ditemukan' }, 404);
    }

    const nextActive = body.isActive ? 1 : 0;
    await c.env.DB.prepare(`UPDATE projects SET is_active = ? WHERE id = ?;`)
      .bind(nextActive, projectId)
      .run();

    await writeAdminAuditLog(c.env.DB, {
      adminUserId: adminUser.id,
      action: 'PROJECT_STATUS_UPDATED',
      targetType: 'project',
      targetId: projectId,
      metadata: {
        projectName: project.name,
        previousActive: Boolean(project.is_active),
        nextActive: Boolean(nextActive),
      },
      ipAddress: getClientIp(c),
    });

    return c.json({
      success: true,
      data: {
        id: projectId,
        isActive: Boolean(nextActive),
      },
    });
  } catch (err: any) {
    console.error('[Admin Update Project Error]', err.message);
    return c.json({ success: false, error: 'Gagal memperbarui status workspace' }, 500);
  }
});

// GET /api/admin/connections (Metadata non-sensitif saja)
adminRouter.get('/connections', async (c) => {
  try {
    const q = sanitizeInput(c.req.query('q') || '', 100).toLowerCase();
    const platform = sanitizeInput(c.req.query('platform') || 'all', 30);
    const limit = Math.min(Math.max(Number(c.req.query('limit') || 50), 1), 100);
    const offset = Math.max(Number(c.req.query('offset') || 0), 0);

    const conditions: string[] = [];
    const bindings: unknown[] = [];

    if (q) {
      conditions.push(
        `(LOWER(COALESCE(sc.account_name, '')) LIKE ? OR LOWER(COALESCE(sc.account_handle, '')) LIKE ? OR LOWER(COALESCE(p.name, '')) LIKE ?)`
      );
      const like = `%${q}%`;
      bindings.push(like, like, like);
    }
    if (platform !== 'all') {
      conditions.push(`sc.platform = ?`);
      bindings.push(platform);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { results } = await c.env.DB.prepare(
      `SELECT
        sc.id,
        sc.project_id,
        sc.platform,
        sc.account_name,
        sc.account_handle,
        sc.status,
        sc.followers_count,
        sc.last_synced_at,
        sc.created_at,
        p.name AS project_name,
        u.email AS owner_email
       FROM social_connections sc
       LEFT JOIN projects p ON sc.project_id = p.id
       LEFT JOIN users u ON sc.user_id = u.id
       ${whereClause}
       ORDER BY sc.created_at DESC
       LIMIT ? OFFSET ?;`
    )
      .bind(...bindings, limit, offset)
      .all<any>();

    return c.json({
      success: true,
      data: (results || []).map((row) => ({
        id: row.id,
        projectId: row.project_id,
        projectName: row.project_name || '-',
        ownerEmail: row.owner_email || '-',
        platform: row.platform,
        accountName: row.account_name || '-',
        accountHandle: row.account_handle || '',
        status: row.status,
        followersCount: Number(row.followers_count || 0),
        lastSyncedAt: row.last_synced_at || null,
        createdAt: row.created_at || null,
      })),
    });
  } catch (err: any) {
    console.error('[Admin Connections Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat kesehatan integrasi' }, 500);
  }
});

// POST /api/admin/sync/trigger
adminRouter.post('/sync/trigger', async (c) => {
  try {
    const adminUser = c.get('adminUser');
    await handleSocialMediaSync(c.env);

    await writeAdminAuditLog(c.env.DB, {
      adminUserId: adminUser.id,
      action: 'GLOBAL_SYNC_TRIGGERED',
      targetType: 'system',
      targetId: 'social_sync_job',
      metadata: { triggeredBy: adminUser.username },
      ipAddress: getClientIp(c),
    });

    return c.json({
      success: true,
      message: 'Sinkronisasi sosial media global berhasil dijalankan',
    });
  } catch (err: any) {
    console.error('[Admin Sync Trigger Error]', err.message);
    return c.json({ success: false, error: 'Gagal menjalankan sinkronisasi global' }, 500);
  }
});

// GET /api/admin/audit-logs
adminRouter.get('/audit-logs', async (c) => {
  try {
    const action = sanitizeInput(c.req.query('action') || 'all', 60);
    const limit = Math.min(Math.max(Number(c.req.query('limit') || 50), 1), 100);
    const offset = Math.max(Number(c.req.query('offset') || 0), 0);

    const conditions: string[] = [];
    const bindings: unknown[] = [];

    if (action !== 'all') {
      conditions.push(`a.action = ?`);
      bindings.push(action);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { results } = await c.env.DB.prepare(
      `SELECT
        a.id,
        a.admin_user_id,
        a.action,
        a.target_type,
        a.target_id,
        a.metadata_json,
        a.ip_address,
        a.created_at,
        u.name AS admin_name,
        u.username AS admin_username,
        u.email AS admin_email
       FROM admin_audit_logs a
       LEFT JOIN users u ON a.admin_user_id = u.id
       ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT ? OFFSET ?;`
    )
      .bind(...bindings, limit, offset)
      .all<any>();

    return c.json({
      success: true,
      data: (results || []).map((row) => {
        let metadata: Record<string, unknown> | null = null;
        if (row.metadata_json) {
          try {
            metadata = JSON.parse(row.metadata_json);
          } catch {
            metadata = null;
          }
        }
        return {
          id: row.id,
          adminUserId: row.admin_user_id,
          adminName: row.admin_name || 'Superadmin',
          adminUsername: row.admin_username || '-',
          adminEmail: row.admin_email || '-',
          action: row.action,
          targetType: row.target_type,
          targetId: row.target_id,
          metadata,
          ipAddress: row.ip_address || '0.0.0.0',
          createdAt: row.created_at,
        };
      }),
    });
  } catch (err: any) {
    console.error('[Admin Audit Logs Error]', err.message);
    return c.json({ success: false, error: 'Gagal memuat audit log' }, 500);
  }
});
