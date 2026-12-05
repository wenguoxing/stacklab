/**
 * StackLab purchase-record API — the HTTP surface of the Cloudflare Worker.
 *
 *   GET  /healthz              liveness + D1 reachability (no rate limit, no CORS)
 *   POST /webhooks/paddle      Paddle → D1 mirror (signature verified, 60/min per IP)
 *   POST /api/licence          transaction id → licence        (10/min per IP and path)
 *   POST /api/account/portal   transaction id → Paddle customer-portal session URL
 *
 * Pipeline for /api/*: Origin check → OPTIONS → rate limit → method → body size
 * → JSON → configuration → handler. Nothing is cached (Cache-Control: no-store)
 * and no text from the environment, the database or the Paddle SDK ever reaches
 * a response body — only stable error codes plus, for a ConfigError, the
 * variable *name*.
 */
import { ConfigError, getConfig, getPaddle, type Config } from './config';
import { ApiError, resolveLicence } from './licence';
import { createPortalUrl } from './portal';
import { rateLimit } from './ratelimit';
import type { D1Database, Env, PaddleClient, PaddleEvent } from './types';
import { handleVerifiedEvent } from './webhooks';

export interface HandleDeps {
  /** Overrides `env.DB` (tests). */
  db?: D1Database;
  /** Overrides the real Paddle SDK client (tests). */
  getPaddle?: (config: Config) => PaddleClient;
  /** Overrides the clock (tests). */
  now?: () => Date;
}

interface RouteResult {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

/** Paddle's deliveries are far smaller; the cap only bounds what one request can buffer. */
const WEBHOOK_MAX_BYTES = 200 * 1024;
/** The API carries a single transaction id — anything bigger is not one of ours. */
const API_MAX_BYTES = 16 * 1024;
const WEBHOOK_RATE_LIMIT = 60;
const API_RATE_LIMIT = 10;
const API_ROUTES = new Set(['/api/licence', '/api/account/portal']);

function json(status: number, body: unknown, headers: Record<string, string> = {}): RouteResult {
  return { status, body, headers };
}

/** Base headers (set by the router, e.g. CORS) are merged first, then the route's own. */
function toResponse(result: RouteResult, base: Record<string, string>): Response {
  const headers = new Headers(base);
  for (const [name, value] of Object.entries(result.headers ?? {})) headers.set(name, value);
  if (result.status === 204) return new Response(null, { status: 204, headers });
  headers.set('cache-control', 'no-store');
  headers.set('content-type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(result.body ?? null), { status: result.status, headers });
}

function errorResult(error: unknown): RouteResult {
  if (error instanceof ConfigError) return json(500, { error: 'server_misconfigured', detail: error.variable });
  if (error instanceof ApiError) return json(error.status, { error: error.message });
  // Name + message only (server-side log): enough to debug, never an environment value.
  console.error('unhandled error:', error instanceof Error ? `${error.name}: ${error.message}` : typeof error);
  return json(500, { error: 'store_failed' });
}

function requireDb(db: D1Database | undefined): D1Database {
  if (!db) throw new ConfigError('DB');
  return db;
}

/** Raw text body, or null when it exceeds `max` (by declared Content-Length or measured bytes). */
async function readBody(request: Request, max: number): Promise<string | null> {
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > max) return null;
  const text = await request.text();
  return new TextEncoder().encode(text).length > max ? null : text;
}

function parseJsonObject(raw: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'invalid_json');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ApiError(400, 'invalid_json');
  }
  return parsed as Record<string, unknown>;
}

function rateLimitGuard(request: Request, path: string, limit: number): RouteResult | null {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const verdict = rateLimit(`${ip}:${path}`, limit);
  if (verdict.ok) return null;
  return json(429, { error: 'rate_limited' }, { 'retry-after': String(verdict.retryAfter) });
}

async function route(
  request: Request,
  env: Env,
  deps: HandleDeps,
  headers: Record<string, string>,
): Promise<RouteResult> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const db: D1Database | undefined = deps.db ?? env.DB;
  const now = (): Date => deps.now?.() ?? new Date();
  // Parsed at most once per request, and only on paths that actually need it.
  let config: Config | undefined;

  if (path === '/api' || path.startsWith('/api/')) {
    headers.vary = 'Origin';
    const origin = request.headers.get('origin');
    if (origin !== null) {
      // Configuration is validated BEFORE anything is echoed: a misconfigured Worker
      // must never hand out a CORS grant.
      config ??= getConfig(env);
      if (!config.allowedOrigins.includes(origin)) return json(403, { error: 'origin_not_allowed' });
      headers['access-control-allow-origin'] = origin;
    }
    if (method === 'OPTIONS') {
      if (!API_ROUTES.has(path)) return json(404, { error: 'not_found' });
      return {
        status: 204,
        headers: {
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'content-type',
          'access-control-max-age': '86400',
        },
      };
    }
  }

  if (path === '/healthz') {
    if (method !== 'GET') return json(405, { error: 'method_not_allowed' }, { allow: 'GET' });
    let ok = false;
    if (db) {
      try {
        await db.prepare('SELECT 1').first();
        ok = true;
      } catch {
        ok = false;
      }
    }
    return ok ? json(200, { ok: true, db: 'ok' }) : json(503, { ok: false, db: 'error' });
  }

  if (path === '/webhooks/paddle') {
    const limited = rateLimitGuard(request, path, WEBHOOK_RATE_LIMIT);
    if (limited) return limited;
    if (method !== 'POST') return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
    const raw = await readBody(request, WEBHOOK_MAX_BYTES);
    if (raw === null) return json(413, { error: 'payload_too_large' });

    const cfg = (config ??= getConfig(env));
    const signature = request.headers.get('paddle-signature');
    if (!signature) return json(400, { error: 'invalid_signature' });

    // The SDK verifies the signature FIRST (±5 s tolerance) and only then parses.
    // It must receive the raw text — a re-serialised body would fail verification.
    let event: PaddleEvent;
    try {
      event = await (deps.getPaddle ?? getPaddle)(cfg).webhooks.unmarshal(raw, cfg.webhookSecret, signature);
    } catch {
      // Never log the body or the signature: both are attacker-controlled input.
      console.warn('paddle webhook: signature verification failed');
      return json(400, { error: 'invalid_signature' });
    }

    // Store failures propagate → 500 → Paddle retries. A 2xx here would stop retries.
    const result = await handleVerifiedEvent(event, { db: requireDb(db) });
    return json(200, { received: true, eventType: event.eventType ?? null, handled: result.handled });
  }

  if (API_ROUTES.has(path)) {
    const limited = rateLimitGuard(request, path, API_RATE_LIMIT);
    if (limited) return limited;
    if (method !== 'POST') return json(405, { error: 'method_not_allowed' }, { allow: 'POST, OPTIONS' });
    const raw = await readBody(request, API_MAX_BYTES);
    if (raw === null) return json(413, { error: 'payload_too_large' });
    const body = parseJsonObject(raw);
    const txn: unknown = typeof body.txn === 'string' ? body.txn.trim() : body.txn;

    const cfg = (config ??= getConfig(env));
    const database = requireDb(db);
    const options = { now: now(), graceDays: cfg.pastDueGraceDays };

    if (path === '/api/licence') {
      const licence = await resolveLicence(database, txn as string, options);
      // Built field by field on purpose: the wire format must not change just
      // because the Licence type grows (subscriptionId stays server-side).
      return json(200, {
        ok: true,
        licence: { tx: licence.tx, customerId: licence.customerId, email: licence.email, at: licence.at },
      });
    }

    const paddle = (deps.getPaddle ?? getPaddle)(cfg);
    const portalUrl = await createPortalUrl(paddle, database, txn as string, options);
    return json(200, { ok: true, url: portalUrl });
  }

  return json(404, { error: 'not_found' });
}

export async function handleRequest(request: Request, env: Env, deps: HandleDeps = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  let result: RouteResult;
  try {
    result = await route(request, env, deps, headers);
  } catch (error) {
    result = errorResult(error);
  }
  return toResponse(result, headers);
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    // The third Workers argument (ExecutionContext) is deliberately NOT accepted here:
    // it is not HandleDeps and must never be mistaken for one.
    return handleRequest(request, env);
  },
};