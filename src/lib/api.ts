/**
 * Client for the first-party purchase-record API (the Cloudflare Worker in
 * workers/api). Two calls, both POST with the Paddle transaction id in the
 * body; the server resolves the customer from its own mirror of Paddle state,
 * so nothing but the transaction id ever leaves the browser.
 *
 * The API origin comes from VITE_API_ENDPOINT at build time. When it is unset
 * every server-backed feature is disabled and the tool works exactly as before.
 */
import type { ProLicense } from './pro';
import { SUPPORT_EMAIL } from './site';

const TXN_PATTERN = /^txn_[A-Za-z0-9]{6,80}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const REQUEST_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  /** HTTP status from the API, or 0 when the request never produced a usable response. */
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? (status > 0 ? `The purchase-record service answered with ${status}.` : 'Could not reach the purchase-record service.'));
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * The API origin, or null when the API is not configured. Only a bare origin is
 * accepted: https anywhere, or http on loopback for local development. Anything
 * with a path, query, fragment or credentials is treated as misconfiguration.
 */
export function getApiEndpoint(): string | null {
  const raw = (import.meta.env.VITE_API_ENDPOINT ?? '').trim();
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const loopback = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  const schemeOk = u.protocol === 'https:' || (u.protocol === 'http:' && loopback);
  if (!schemeOk) return null;
  if (u.username || u.password) return null;
  if (u.pathname !== '/' || u.search || u.hash) return null;
  return u.origin;
}

async function postJson<T>(path: string, txn: string): Promise<T> {
  const base = getApiEndpoint();
  if (!base) throw new ApiError(0, 'The purchase-record service is not configured.');

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ txn }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new ApiError(0, err instanceof Error ? err.message : undefined);
  }
  if (!res.ok) throw new ApiError(res.status);

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(0, 'The purchase-record service returned an unreadable response.');
  }
  return data as T;
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function invalidResponse(): ApiError {
  return new ApiError(0, 'The purchase-record service returned an unexpected response.');
}

/**
 * Turns a failed purchase-record call into one short, user-facing sentence.
 * Only the status code is trusted: nothing the server or the network layer said
 * is ever echoed into the page, so internal details cannot leak through it.
 */
export function describeApiError(err: unknown): string {
  const support = `email ${SUPPORT_EMAIL}`;
  if (err instanceof ApiError) {
    if (err.status === 404) {
      return `No active purchase was found for that transaction id. Check it against your Paddle receipt, or ${support}.`;
    }
    if (err.status === 429) return 'Too many attempts — wait a minute and try again.';
    if (err.status === 502) return `Paddle's customer portal is not answering right now. Try again in a few minutes, or ${support}.`;
    if (err.status === 0) return 'Could not reach the purchase-record service. Check your connection and try again.';
  }
  return `The purchase-record service could not process that request. Please try again later, or ${support}.`;
}
/**
 * Resolves a transaction id (from a receipt or an activation key) into the
 * licence the server has on record for it. Rejects with ApiError(404) when the
 * transaction is unknown or no longer grants access.
 */
export async function fetchLicence(txn: string): Promise<ProLicense> {
  const id = txn.trim();
  const data = await postJson<{ licence?: unknown }>('/api/licence', id);
  const o = data?.licence;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw invalidResponse();
  const r = o as Record<string, unknown>;
  if (typeof r.tx !== 'string' || !TXN_PATTERN.test(r.tx) || r.tx !== id) throw invalidResponse();
  if (typeof r.at !== 'string' || !DATE_PATTERN.test(r.at)) throw invalidResponse();
  return { tx: r.tx, customerId: text(r.customerId), email: text(r.email), at: r.at };
}

/**
 * Asks the server to mint a Paddle customer-portal session for the purchase and
 * returns the hosted URL. Only https URLs are ever handed back to the page.
 */
export async function createPortalUrl(txn: string): Promise<string> {
  const data = await postJson<{ url?: unknown }>('/api/account/portal', txn.trim());
  const url = data?.url;
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw invalidResponse();
  return url;
}
