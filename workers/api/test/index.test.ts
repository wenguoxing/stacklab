import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { handleRequest, type HandleDeps } from '../src/index';
import { resetRateLimiter } from '../src/ratelimit';
import type { D1Database, Env, PaddleClient } from '../src/types';
import {
  customerData,
  jsonRequest,
  productData,
  subscriptionData,
  transactionData,
  webhookRequest,
  T2,
} from './paddleFixtures';
import { LIVE_KEY, makeEnv, WEBHOOK_SECRET } from './helpers';

const NOW = new Date('2026-06-05T10:00:00.000Z');
const DAY = 86_400_000;
const ORIGIN = 'https://wenguoxing.github.io';
const PORTAL_URL = 'https://customer-portal.paddle.com/ps_01m8wexample';
const IP = { 'cf-connecting-ip': '203.0.113.1' };
/** Any call throws — and the message must never reach the response body. */
const BROKEN_DB = {
  prepare(): never {
    throw new Error('secret-detail: disk on fire');
  },
} as unknown as D1Database;

type DeliveryOptions = NonNullable<Parameters<typeof webhookRequest>[2]>;
type JsonBody = Record<string, unknown>;

async function readJson(res: Response) {
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: text ? (JSON.parse(text) as JsonBody) : null };
}

function deliver(env: Env, eventType: string, data: unknown, options: DeliveryOptions = {}, deps: HandleDeps = {}) {
  return handleRequest(webhookRequest(eventType, data, options), env, deps);
}

function licenceRequest(txn: unknown, headers: Record<string, string> = {}): Request {
  return jsonRequest('/api/licence', { txn }, headers);
}

/** Paddle double: records the portal-session call and answers with `overview` (or throws it when it is an Error). */
function portalPaddle(overview: string | Error = PORTAL_URL) {
  const create = vi.fn(async (_customerId: string, _subscriptionIds?: string[]) => {
    if (overview instanceof Error) throw overview;
    return { urls: { general: { overview } } };
  });
  const paddle: PaddleClient = { webhooks: { unmarshal: vi.fn() }, customerPortalSessions: { create } };
  return { paddle, create };
}

async function transactionCount(db: D1Database): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM transactions').first<number>('n')) ?? 0;
}

function transactionRow(db: D1Database, id: string): Promise<Record<string, unknown> | null> {
  return db.prepare('SELECT * FROM transactions WHERE transaction_id = ?').bind(id).first<Record<string, unknown>>();
}

beforeEach(() => resetRateLimiter());

describe('GET /healthz', () => {
  it('reports db ok', async () => {
    const res = await readJson(await handleRequest(new Request('https://api.stacklab.example/healthz'), makeEnv()));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: 'ok' });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('ignores the Workers execution context (third fetch argument) — it is not HandleDeps', async () => {
    const fetch = worker.fetch as unknown as (req: Request, env: Env, ctx: unknown) => Promise<Response>;
    const ctx = { waitUntil() {}, db: BROKEN_DB };
    const res = await fetch(new Request('https://api.stacklab.example/healthz'), makeEnv(), ctx);
    expect(res.status).toBe(200);
  });

  it('reports 503 when the database is unreachable', async () => {
    const res = await readJson(
      await handleRequest(new Request('https://api.stacklab.example/healthz'), makeEnv(), { db: BROKEN_DB }),
    );
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ ok: false, db: 'error' });
  });

  it('reports 503 when no DB binding exists', async () => {
    const env = { ...makeEnv(), DB: undefined } as unknown as Env;
    const res = await readJson(await handleRequest(new Request('https://api.stacklab.example/healthz'), env));
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ ok: false, db: 'error' });
  });

  it('rejects non-GET with 405 + Allow', async () => {
    const res = await readJson(
      await handleRequest(new Request('https://api.stacklab.example/healthz', { method: 'POST' }), makeEnv()),
    );
    expect(res.status).toBe(405);
    expect(res.body).toEqual({ error: 'method_not_allowed' });
    expect(res.headers.get('allow')).toBe('GET');
  });
});

describe('POST /webhooks/paddle', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('rejects an unsigned delivery and writes nothing', async () => {
    const env = makeEnv();
    const res = await readJson(await deliver(env, 'transaction.completed', transactionData(), { unsigned: true }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_signature' });
    expect(await transactionCount(env.DB)).toBe(0);
  });

  it('rejects a delivery signed with another secret', async () => {
    const env = makeEnv();
    const res = await readJson(await deliver(env, 'transaction.completed', transactionData(), { secret: 'whsec_other' }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_signature' });
    expect(await transactionCount(env.DB)).toBe(0);
  });

  it('accepts a signed transaction.completed, mirrors it and answers 2xx', async () => {
    const env = makeEnv();
    const res = await readJson(await deliver(env, 'transaction.completed', transactionData()));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, eventType: 'transaction.completed', handled: true });
    expect(await transactionRow(env.DB, 'txn_purchase')).toMatchObject({ status: 'completed', customer_id: 'ctm_buyer' });
  });

  it('answers 2xx with handled:false for events it does not mirror', async () => {
    const res = await readJson(await deliver(makeEnv(), 'product.updated', productData()));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, eventType: 'product.updated', handled: false });
  });

  it('maps a store failure to 500 store_failed without echoing internals', async () => {
    const res = await readJson(await deliver(makeEnv(), 'transaction.completed', transactionData(), {}, { db: BROKEN_DB }));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'store_failed' });
    expect(res.text).not.toContain('secret-detail');
  });

  it('rejects an oversized body (413) by measured bytes and by Content-Length', async () => {
    const measured = await readJson(await deliver(makeEnv(), 'transaction.completed', { pad: 'x'.repeat(200 * 1024 + 1) }));
    expect(measured.status).toBe(413);
    expect(measured.body).toEqual({ error: 'payload_too_large' });
    const declared = await readJson(
      await deliver(makeEnv(), 'transaction.completed', transactionData(), { headers: { 'content-length': '204801' } }),
    );
    expect(declared.status).toBe(413);
  });

  it('fails loud (500 server_misconfigured, variable name only) when a variable is missing', async () => {
    const res = await readJson(await deliver(makeEnv({ PADDLE_API_KEY: undefined }), 'transaction.completed', transactionData()));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'server_misconfigured', detail: 'PADDLE_API_KEY' });
    expect(res.text).not.toContain(WEBHOOK_SECRET);
    expect(res.text).not.toContain(LIVE_KEY);
  });

  it('never emits CORS headers (webhooks are server-to-server)', async () => {
    const res = await readJson(
      await deliver(makeEnv(), 'transaction.completed', transactionData(), { headers: { origin: 'https://evil.example' } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('vary')).toBeNull();
  });

  it('rejects GET with 405 + Allow: POST', async () => {
    const res = await readJson(await handleRequest(new Request('https://api.stacklab.example/webhooks/paddle'), makeEnv()));
    expect(res.status).toBe(405);
    expect(res.body).toEqual({ error: 'method_not_allowed' });
    expect(res.headers.get('allow')).toBe('POST');
  });

  it('throttles the 61st delivery from one IP with 429 + Retry-After', async () => {
    const env = makeEnv();
    for (let i = 0; i < 60; i++) {
      const res = await deliver(env, 'transaction.completed', transactionData(), { unsigned: true, headers: IP });
      expect(res.status).toBe(400);
    }
    const res = await readJson(await deliver(env, 'transaction.completed', transactionData(), { unsigned: true, headers: IP }));
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: 'rate_limited' });
    const retryAfter = Number(res.headers.get('retry-after'));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });
});

describe('/api/* CORS', () => {
  const preflight = (path: string, origin?: string) =>
    new Request(`https://api.stacklab.example${path}`, {
      method: 'OPTIONS',
      headers: origin ? { origin, 'access-control-request-method': 'POST' } : {},
    });

  it('echoes an allowed Origin on real requests', async () => {
    const res = await readJson(await handleRequest(licenceRequest('txn_unknown1', { origin: ORIGIN }), makeEnv()));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found' });
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(res.headers.get('vary')).toContain('Origin');
  });

  it('refuses a foreign Origin with 403 and no ACAO', async () => {
    const res = await readJson(await handleRequest(licenceRequest('txn_purchase', { origin: 'https://evil.example' }), makeEnv()));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'origin_not_allowed' });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('serves requests without an Origin (same-origin / curl) and still sends Vary', async () => {
    const res = await readJson(await handleRequest(licenceRequest('txn_unknown1'), makeEnv()));
    expect(res.status).toBe(404);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('vary')).toBe('Origin');
  });

  it('answers preflight for known API paths with 204 + the echo', async () => {
    const res = await handleRequest(preflight('/api/account/portal', ORIGIN), makeEnv());
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(res.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type');
    expect(res.headers.get('access-control-max-age')).toBe('86400');
  });

  it('refuses preflight from a foreign Origin', async () => {
    const res = await readJson(await handleRequest(preflight('/api/account/portal', 'https://evil.example'), makeEnv()));
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('404s preflight for unknown paths', async () => {
    const res = await readJson(await handleRequest(preflight('/api/nope', ORIGIN), makeEnv()));
    expect(res.status).toBe(404);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  });

  it('answers preflight without an Origin with 204 and no ACAO', async () => {
    const res = await handleRequest(preflight('/api/account/portal'), makeEnv());
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('does not emit ACAO before the configuration has been validated', async () => {
    const res = await readJson(
      await handleRequest(licenceRequest('txn_purchase', { origin: ORIGIN }), makeEnv({ PADDLE_API_KEY: undefined })),
    );
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'server_misconfigured', detail: 'PADDLE_API_KEY' });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('carries the echo on unknown API paths too', async () => {
    const res = await readJson(await handleRequest(jsonRequest('/api/nope', {}, { origin: ORIGIN }), makeEnv()));
    expect(res.status).toBe(404);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  });
});

describe('POST /api/licence', () => {
  it('end-to-end: webhook → licence; customer.updated later fills in the email (trailing slash tolerated)', async () => {
    const env = makeEnv();
    await deliver(env, 'transaction.completed', transactionData());

    const res = await readJson(await handleRequest(licenceRequest('txn_purchase'), env, { now: () => NOW }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      licence: { tx: 'txn_purchase', customerId: 'ctm_buyer', email: '', at: '2026-06-02' },
    });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');

    await deliver(env, 'customer.updated', customerData());
    const later = await readJson(await handleRequest(jsonRequest('/api/licence/', { txn: 'txn_purchase' }), env, { now: () => NOW }));
    expect(later.status).toBe(200);
    expect(later.body).toMatchObject({ ok: true, licence: { email: 'buyer@example.com' } });
  });

  it('404s for an unknown transaction', async () => {
    const res = await readJson(await handleRequest(licenceRequest('txn_unknown1'), makeEnv()));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found' });
  });

  it('400s for a malformed transaction id', async () => {
    for (const txn of ['ctm_buyer', undefined]) {
      const res = await readJson(await handleRequest(licenceRequest({ txn }), makeEnv()));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'invalid_txn' });
    }
  });

  it('400s for a body that is not a JSON object', async () => {
    for (const raw of ['  {not json', '', '"str"', 'null', '[1]']) {
      const res = await readJson(await handleRequest(jsonRequest('/api/licence', raw), makeEnv()));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'invalid_json' });
    }
  });

  it('trims surrounding whitespace from the transaction id', async () => {
    const env = makeEnv();
    await deliver(env, 'transaction.completed', transactionData());
    const res = await readJson(await handleRequest(licenceRequest('  txn_purchase  '), env));
    expect(res.status).toBe(200);
  });

  it('413s for an oversized body', async () => {
    const res = await readJson(await handleRequest(licenceRequest('x'.repeat(16_385)), makeEnv()));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'payload_too_large' });
  });

  it('rejects GET with 405 + Allow: POST, OPTIONS', async () => {
    const res = await readJson(await handleRequest(new Request('https://api.stacklab.example/api/licence'), makeEnv()));
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST, OPTIONS');
  });
});

describe('past_due grace window', () => {
  async function pastDueEnv(): Promise<Env> {
    const env = makeEnv();
    await deliver(env, 'transaction.updated', transactionData({ id: 'txn_pastdue', status: 'past_due' }));
    await deliver(env, 'subscription.updated', subscriptionData({ status: 'past_due' }));
    return env;
  }

  it('grants inside the window and refuses after it', async () => {
    const env = await pastDueEnv();
    const inside = await handleRequest(licenceRequest('txn_pastdue'), env, {
      now: () => new Date(Date.parse(T2) + 6 * DAY),
    });
    expect(inside.status).toBe(200);
    const outside = await handleRequest(licenceRequest('txn_pastdue'), env, {
      now: () => new Date(Date.parse(T2) + 8 * DAY),
    });
    expect(outside.status).toBe(404);
  });
});

describe('POST /api/account/portal', () => {
  it('mints a portal session for the mirrored customer and returns the URL', async () => {
    const env = makeEnv();
    await deliver(env, 'transaction.completed', transactionData());
    const { paddle, create } = portalPaddle();
    const res = await readJson(
      await handleRequest(jsonRequest('/api/account/portal', { txn: 'txn_purchase' }), env, { getPaddle: () => paddle }),
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, url: PORTAL_URL });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]).toEqual(['ctm_buyer']);
  });

  it('maps an upstream failure to 502 without echoing upstream text', async () => {
    const env = makeEnv();
    await deliver(env, 'transaction.completed', transactionData());
    const { paddle } = portalPaddle(new Error('DO_NOT_ECHO'));
    const res = await readJson(
      await handleRequest(jsonRequest('/api/account/portal', { txn: 'txn_purchase' }), env, { getPaddle: () => paddle }),
    );
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: 'portal_unavailable' });
    expect(res.text).not.toContain('DO_NOT_ECHO');
  });

  it('404s for an unknown transaction without calling Paddle', async () => {
    const { paddle, create } = portalPaddle();
    const res = await readJson(
      await handleRequest(jsonRequest('/api/account/portal', { txn: 'txn_unknown1' }), makeEnv(), { getPaddle: () => paddle }),
    );
    expect(res.status).toBe(404);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('routing and rate limits', () => {
  it('404s unknown paths without CORS headers', async () => {
    const res = await readJson(await handleRequest(new Request('https://api.stacklab.example/nope'), makeEnv()));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found' });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('throttles the 11th licence call from one IP, but not another IP or another path', async () => {
    const env = makeEnv();
    for (let i = 0; i < 10; i++) {
      const res = await handleRequest(licenceRequest('txn_unknown1', IP), env);
      expect(res.status).toBe(404);
    }
    const limited = await readJson(await handleRequest(licenceRequest('txn_unknown1', IP), env));
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: 'rate_limited' });
    const retryAfter = Number(limited.headers.get('retry-after'));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);

    const otherIp = await handleRequest(licenceRequest('txn_unknown1', { 'cf-connecting-ip': '203.0.113.2' }), env);
    expect(otherIp.status).toBe(404);
    const otherPath = await handleRequest(jsonRequest('/api/account/portal', { txn: 'txn_unknown1' }, IP), env);
    expect(otherPath.status).toBe(404);
  });
});