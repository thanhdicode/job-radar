import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import type { Logger } from '@openjob/observability';

const LEADS_QUERY_SCHEMA = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  band: z.string().trim().min(1).max(20).optional(),
  source: z.string().trim().min(1).max(40).optional(),
  status: z.string().trim().min(1).max(20).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  sort: z.enum(['newest', 'score', 'band']).default('newest'),
  hideStoreOnly: z.string().trim().optional().transform((v) => v !== 'false' && v !== '0'),
});

const UUID_ID_SCHEMA = z.object({ id: z.string().uuid() });

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

/**
 * Salted scrypt password hashing (format: `scrypt$<saltB64>$<hashB64>`).
 * The bootstrap hash is recomputed from env at every boot, so no stored-hash
 * migration is needed; verifyPassword still accepts legacy unsalted SHA-256
 * hex for a graceful window.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scrypt(password.normalize('NFKC'), salt, 64);
  return `scrypt$${salt.toString('base64')}$${derived.toString('base64')}`;
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    if (!stored.startsWith('scrypt$')) {
      // Legacy unsalted SHA-256 hex — compare in constant time.
      const encoder = new TextEncoder();
      const data = encoder.encode(password);
      const hash = await crypto.subtle.digest('SHA-256', data);
      const computed = Array.from(new Uint8Array(hash))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return safeEqualHex(computed, stored);
    }
    const [, saltB64, hashB64] = stored.split('$');
    if (!saltB64 || !hashB64) return false;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    // Degenerate params (e.g. corrupt/empty fields) decode to tiny buffers —
    // scrypt with keylen 0 would "verify" anything via empty-vs-empty compare.
    if (salt.length < 8 || expected.length < 32) return false;
    const derived = await scrypt(password.normalize('NFKC'), salt, expected.length);
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Server-side API endpoints for the dashboard control plane.
 * These are READ-ONLY endpoints that query the database for dashboard data.
 * The dashboard never participates in the hot path.
 */

export interface DashboardApiContext {
  pool: Pool;
  workspaceId: string;
  logger: Logger;
  /** Admin session token for auth. */
  sessionSecret: string;
  /** Admin credentials for login. */
  adminEmail: string;
  adminPasswordHash: string;
}

interface SessionInfo {
  sessionId: string;
  expiresAt: number;
}

const SESSIONS = new Map<string, number>(); // sessionId -> expiry timestamp
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const LOGIN_RATE_LIMIT = new Map<string, number[]>(); // ip -> timestamps
const LOGIN_RATE_LIMIT_PER_MIN = 5;

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const arr = LOGIN_RATE_LIMIT.get(ip) ?? [];
  const recent = arr.filter((t) => t > windowStart);
  if (recent.length >= LOGIN_RATE_LIMIT_PER_MIN) {
    LOGIN_RATE_LIMIT.set(ip, recent);
    return false;
  }
  recent.push(now);
  LOGIN_RATE_LIMIT.set(ip, recent);
  return true;
}

function createSession(): SessionInfo {
  const sessionId = `sess_${crypto.randomUUID()}`;
  const expiresAt = Date.now() + SESSION_TTL_MS;
  SESSIONS.set(sessionId, expiresAt);
  return { sessionId, expiresAt };
}

function validateSession(sessionId: string | undefined): boolean {
  if (!sessionId) return false;
  const expiry = SESSIONS.get(sessionId);
  if (!expiry) return false;
  if (expiry < Date.now()) {
    SESSIONS.delete(sessionId);
    return false;
  }
  return true;
}

function getSessionFromRequest(req: FastifyRequest): string | undefined {
  const cookie = req.headers.cookie;
  if (typeof cookie !== 'string') return undefined;
  const match = cookie.match(/openjob_session=([^;]+)/);
  return match?.[1];
}

function requireAuth(req: FastifyRequest, reply: FastifyReply, _ctx: DashboardApiContext): boolean {
  const sessionId = getSessionFromRequest(req);
  if (!validateSession(sessionId)) {
    reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
    return false;
  }
  return true;
}

function setSessionCookie(reply: FastifyReply, sessionId: string): void {
  reply.header(
    'Set-Cookie',
    `openjob_session=${sessionId}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`,
  );
}

export function registerDashboardApiRoutes(app: FastifyInstance, ctx: DashboardApiContext): void {
  // --- Auth ---

  app.post('/api/auth/login', async (req: FastifyRequest, reply: FastifyReply) => {
    const ip = req.ip;
    if (!checkLoginRateLimit(ip)) {
      reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many login attempts' } });
      return;
    }
    const body = req.body as { email?: string; password?: string };
    if (!body?.email || !body?.password) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Email and password required' } });
      return;
    }
    if (body.email !== ctx.adminEmail) {
      reply.code(401).send({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
      return;
    }
    const valid = await verifyPassword(body.password, ctx.adminPasswordHash);
    if (!valid) {
      reply.code(401).send({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
      return;
    }
    const session = createSession();
    setSessionCookie(reply, session.sessionId);
    reply.code(200).send({ ok: true });
  });

  app.post('/api/auth/logout', async (req: FastifyRequest, reply: FastifyReply) => {
    const sessionId = getSessionFromRequest(req);
    if (sessionId) SESSIONS.delete(sessionId);
    reply.header('Set-Cookie', 'openjob_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    reply.code(200).send({ ok: true });
  });

  app.get('/api/auth/status', async (req: FastifyRequest, reply: FastifyReply) => {
    const sessionId = getSessionFromRequest(req);
    const authenticated = validateSession(sessionId);
    reply.code(200).send({ authenticated });
  });

  // --- Overview ---

  app.get('/api/overview', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    try {
      // HOT/CRITICAL last 24h
      const hotCount = await ctx.pool.query(
        `SELECT COUNT(*) as count FROM opportunities
         WHERE workspace_id = $1 AND current_band IN ('HOT', 'CRITICAL')
         AND first_detected_at > now() - interval '24 hours'`,
        [ctx.workspaceId],
      );
      // Total counts by band
      const bandCounts = await ctx.pool.query(
        `SELECT current_band, COUNT(*) as count FROM opportunities
         WHERE workspace_id = $1 AND first_detected_at > now() - interval '24 hours'
         GROUP BY current_band`,
        [ctx.workspaceId],
      );
      // Top sources
      const topSources = await ctx.pool.query(
        `SELECT o.connector_type, COUNT(*) as count FROM observations o
         JOIN opportunities op ON o.opportunity_id = op.id
         WHERE op.workspace_id = $1 AND op.first_detected_at > now() - interval '24 hours'
         GROUP BY o.connector_type ORDER BY count DESC LIMIT 10`,
        [ctx.workspaceId],
      );
      // Notification stats
      const notifStats = await ctx.pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE n.status = 'SENT') as sent,
           COUNT(*) FILTER (WHERE n.status = 'FAILED') as failed,
           COUNT(*) as total
         FROM notifications n
         JOIN opportunities op ON n.opportunity_id = op.id
         WHERE op.workspace_id = $1 AND n.created_at > now() - interval '24 hours'`,
        [ctx.workspaceId],
      );
      reply.code(200).send({
        hotCritical24h: Number(hotCount.rows[0]?.count ?? 0),
        bands: bandCounts.rows.map((r) => ({ band: r.current_band, count: Number(r.count) })),
        topSources: topSources.rows.map((r) => ({ source: r.connector_type, count: Number(r.count) })),
        notifications: {
          sent: Number(notifStats.rows[0]?.sent ?? 0),
          failed: Number(notifStats.rows[0]?.failed ?? 0),
          total: Number(notifStats.rows[0]?.total ?? 0),
        },
      });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard overview error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  // --- Leads (paginated) ---

  app.get('/api/leads', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    try {
      const parsedQuery = LEADS_QUERY_SCHEMA.safeParse(req.query ?? {});
      if (!parsedQuery.success) {
        reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters' } });
        return;
      }
      const { page, limit, band, source, status, q, sort, hideStoreOnly } = parsedQuery.data;
      const offset = (page - 1) * limit;

      const conditions: string[] = ['workspace_id = $1'];
      const params: unknown[] = [ctx.workspaceId];
      let paramIdx = 2;

      if (band) {
        conditions.push(`current_band = $${paramIdx++}`);
        params.push(band);
      } else if (hideStoreOnly) {
        conditions.push(`current_band <> 'STORE_ONLY'`);
      }
      if (source === 'facebook_browser') {
        // Facebook feed is an operational realtime view, not a history view.
        conditions.push(`first_detected_at > now() - interval '24 hours'`);
      }
      if (source) {
        conditions.push(`EXISTS (
          SELECT 1 FROM observations o WHERE o.opportunity_id = opportunities.id
          AND o.connector_type = $${paramIdx++})`);
        params.push(source);
      }
      if (status) {
        conditions.push(`status = $${paramIdx++}`);
        params.push(status);
      }
      if (q) {
        // Escape LIKE wildcards so % / _ in user input stay literal.
        const pattern = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
        conditions.push(`canonical_text ILIKE $${paramIdx++} ESCAPE '\\'`);
        params.push(pattern);
      }

      const where = conditions.join(' AND ');
      const countRes = await ctx.pool.query(
        `SELECT COUNT(*) as count FROM opportunities WHERE ${where}`,
        params,
      );
      const total = Number(countRes.rows[0]?.count ?? 0);

      params.push(limit);
      params.push(offset);
      // Portal fields: deep link (canonical_url from latest observation that has one)
      // and the set of boards this job was seen on (source_refs/observations).
      const orderBy =
        sort === 'score'
          ? 'ORDER BY current_fast_score DESC NULLS LAST, first_detected_at DESC'
          : sort === 'band'
            ? "ORDER BY CASE current_band WHEN 'CRITICAL' THEN 0 WHEN 'HOT' THEN 1 WHEN 'REVIEW' THEN 2 ELSE 3 END, first_detected_at DESC"
            : 'ORDER BY first_detected_at DESC';
      const dataRes = await ctx.pool.query(
        `SELECT id, status, current_fast_score, current_band, title, canonical_text,
                first_published_at, first_detected_at, alerted_at, viewed_at, saved, created_at,
                dedup_key, source_refs,
                (SELECT o.canonical_url FROM observations o
                  WHERE o.opportunity_id = opportunities.id AND o.canonical_url IS NOT NULL
                  ORDER BY o.connector_received_at DESC LIMIT 1) AS canonical_url,
                (SELECT json_agg(DISTINCT o.connector_type) FROM observations o
                  WHERE o.opportunity_id = opportunities.id) AS sources
         FROM opportunities WHERE ${where}
         ${orderBy} LIMIT $${paramIdx++} OFFSET $${paramIdx++}`,
        params,
      );

      reply.code(200).send({
        leads: dataRes.rows,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard leads error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  app.post('/api/leads/:id/viewed', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    const parsedId = UUID_ID_SCHEMA.safeParse(req.params);
    if (!parsedId.success) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid lead id' } });
      return;
    }
    try {
      const viewed = await ctx.pool.query(
        `UPDATE opportunities
            SET viewed_at = COALESCE(viewed_at, now()), updated_at = now()
          WHERE id = $1 AND workspace_id = $2
          RETURNING viewed_at`,
        [parsedId.data.id, ctx.workspaceId],
      );
      if (viewed.rows.length === 0) {
        reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' } });
        return;
      }
      reply.code(200).send({ ok: true, viewedAt: viewed.rows[0].viewed_at });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard mark viewed error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  // --- Lead detail ---
  app.get('/api/leads/:id', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    try {
      const parsedId = UUID_ID_SCHEMA.safeParse(req.params);
      if (!parsedId.success) {
        reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid lead id' } });
        return;
      }
      const { id } = parsedId.data;
      const oppRes = await ctx.pool.query(
        `SELECT * FROM opportunities WHERE id = $1 AND workspace_id = $2`,
        [id, ctx.workspaceId],
      );
      if (oppRes.rows.length === 0) {
        reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' } });
        return;
      }
      const obsRes = await ctx.pool.query(
        `SELECT id, opportunity_id, connector_type, source_event_id,
                canonical_url AS source_url, text_original AS raw_text,
                text_normalized AS canonical_text, author_json, community_json,
                source_published_at, connector_received_at, created_at
         FROM observations
         WHERE opportunity_id = $1
         ORDER BY connector_received_at DESC`,
        [id],
      );
      const scoreRes = await ctx.pool.query(
        `SELECT id, observation_id, opportunity_id, kind, scoring_version,
                relevance_score, freshness_score, total_score AS fast_score,
                total_score, band, suppressed, detail_json AS components, created_at
         FROM score_results
         WHERE observation_id IN (SELECT id FROM observations WHERE opportunity_id = $1)
         ORDER BY created_at DESC LIMIT 10`,
        [id],
      );
      const notifRes = await ctx.pool.query(
        `SELECT * FROM notifications WHERE opportunity_id = $1 ORDER BY created_at DESC`,
        [id],
      );
      const observations = obsRes.rows.map((row) => {
        const author = row.author_json && typeof row.author_json === 'object' ? row.author_json as Record<string, unknown> : null;
        return {
          ...row,
          author_name: typeof author?.displayName === 'string' ? author.displayName : null,
          author_handle: typeof author?.username === 'string' ? author.username : null,
        };
      });
      reply.code(200).send({
        opportunity: oppRes.rows[0],
        observations,
        scores: scoreRes.rows,
        notifications: notifRes.rows,
      });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard lead detail error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  // --- Sources ---

  app.get('/api/sources', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    try {
      const res = await ctx.pool.query(
        `SELECT id, connector_type, name, enabled, status, access_basis, access_reviewed_at,
                last_event_at, last_success_at, last_error_at, created_at
         FROM sources WHERE workspace_id = $1 ORDER BY connector_type`,
        [ctx.workspaceId],
      );
      // Never return config_json or credentials
      reply.code(200).send({
        sources: res.rows.map((r) => ({
          id: r.id,
          connectorType: r.connector_type,
          name: r.name,
          enabled: r.enabled,
          status: r.status,
          accessBasis: r.access_basis,
          accessReviewedAt: r.access_reviewed_at,
          lastEventAt: r.last_event_at,
          lastSuccessAt: r.last_success_at,
          lastErrorAt: r.last_error_at,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard sources error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  // --- Analytics ---

  app.get('/api/analytics', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    try {
      const parsedDays = z.coerce.number().int().min(1).max(90).default(30).safeParse(
        (req.query as { days?: string } | undefined)?.days,
      );
      if (!parsedDays.success) {
        reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid days parameter' } });
        return;
      }
      const days = parsedDays.data;
      // Funnel
      const funnel = await ctx.pool.query(
        `SELECT
           COUNT(*) as detected,
           COUNT(*) FILTER (WHERE alerted_at IS NOT NULL) as alerted,
           COUNT(*) FILTER (WHERE saved = true) as saved,
           COUNT(*) FILTER (WHERE status = 'CONTACTED') as contacted,
           COUNT(*) FILTER (WHERE status = 'WON') as won,
           COUNT(*) FILTER (WHERE status = 'LOST') as lost
         FROM opportunities
         WHERE workspace_id = $1 AND first_detected_at > now() - ($2 || ' days')::interval`,
        [ctx.workspaceId, String(days)],
      );
      // By source
      const bySource = await ctx.pool.query(
        `SELECT o.connector_type, COUNT(*) as count
         FROM observations o
         JOIN opportunities op ON o.opportunity_id = op.id
         WHERE op.workspace_id = $1 AND op.first_detected_at > now() - ($2 || ' days')::interval
         GROUP BY o.connector_type ORDER BY count DESC`,
        [ctx.workspaceId, String(days)],
      );
      // By band
      const byBand = await ctx.pool.query(
        `SELECT current_band, COUNT(*) as count
         FROM opportunities
         WHERE workspace_id = $1 AND first_detected_at > now() - ($2 || ' days')::interval
         GROUP BY current_band`,
        [ctx.workspaceId, String(days)],
      );
      reply.code(200).send({
        funnel: funnel.rows[0],
        bySource: bySource.rows.map((r) => ({ source: r.connector_type, count: Number(r.count) })),
        byBand: byBand.rows.map((r) => ({ band: r.current_band, count: Number(r.count) })),
      });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard analytics error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  // --- Devices ---

  app.get('/api/devices', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    try {
      const res = await ctx.pool.query(
        `SELECT id, device_name, credential_prefix, app_version, android_version, device_model,
                capability_level, enabled, last_seen_at, last_event_at, notification_count,
                revoked_at, created_at
         FROM android_devices WHERE workspace_id = $1 ORDER BY created_at DESC`,
        [ctx.workspaceId],
      );
      reply.code(200).send({ devices: res.rows });
    } catch (err) {
      ctx.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'dashboard devices error');
      reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  });

  // --- SSE for live updates ---

  app.get('/api/events/stream', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!requireAuth(req, reply, ctx)) return;
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    let lastSeenIso = new Date().toISOString();
    const send = (event: string, data: unknown): void => {
      raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    send('hello', { ok: true });

    // Emit a 'leads' event whenever new opportunities land after connection.
    // Single-VM deployment keeps this DB-poll design simple and correct.
    const interval = setInterval(() => {
      void (async () => {
        try {
          const res = await ctx.pool.query(
            `SELECT count(*)::int AS c FROM opportunities
              WHERE workspace_id = $1 AND created_at > $2`,
            [ctx.workspaceId, lastSeenIso],
          );
          const newCount: number = res.rows[0]?.c ?? 0;
          if (newCount > 0) {
            lastSeenIso = new Date().toISOString();
            send('leads', { newCount });
          } else {
            send('ping', {});
          }
        } catch {
          send('ping', {});
        }
      })();
    }, 10000);

    req.raw.on('close', () => {
      clearInterval(interval);
    });
  });
}
