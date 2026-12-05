/**
 * Fail-loud configuration for the Worker.
 *
 * Nothing here has a default on purpose: a missing `PADDLE_ENV` must stop the
 * request, never silently fall back to sandbox (or worse, to live). Error
 * messages carry the variable name only — never the value — so a thrown
 * `ConfigError` is safe to log and to echo to the caller.
 */
import { Environment, Paddle } from '@paddle/paddle-node-sdk';
import type { Env, PaddleClient } from './types';

export type PaddleEnvironment = 'production' | 'sandbox';

export class ConfigError extends Error {
  readonly variable: string;

  constructor(variable: string, detail = 'is missing or invalid') {
    // `variable` is one of our own identifiers; `detail` is a literal from this
    // module. Neither ever contains an environment value.
    super(`${variable} ${detail}`);
    this.name = 'ConfigError';
    this.variable = variable;
  }
}

export interface Config {
  environment: PaddleEnvironment;
  /** Server-side API key. Lives only in the Worker (wrangler secret). */
  apiKey: string;
  /** Webhook *signing* secret (paddle-signature). Not the API key. */
  webhookSecret: string;
  /** Browser origins allowed to call /api/*. Empty = no cross-origin callers. */
  allowedOrigins: string[];
  /** Days a `past_due` subscription keeps paid access. */
  pastDueGraceDays: number;
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Comma-separated origins → de-duplicated list. Only bare origins are accepted:
 * `https://anything` or, for local development only, `http://localhost[:port]` /
 * `http://127.0.0.1[:port]`. Paths, queries, fragments, credentials and any
 * other plain-http host are rejected as a whole (one bad entry fails the list).
 */
export function parseAllowedOrigins(raw: string): string[] {
  const origins: string[] = [];
  for (const part of raw.split(',')) {
    const candidate = part.trim();
    if (!candidate) continue;
    const origin = normaliseOrigin(candidate);
    if (!origins.includes(origin)) origins.push(origin);
  }
  return origins;
}

function normaliseOrigin(candidate: string): string {
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new ConfigError('ALLOWED_ORIGIN');
  }
  const isBareOrigin = url.origin === candidate;
  const isLocalHttp =
    url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (!isBareOrigin || (url.protocol !== 'https:' && !isLocalHttp)) {
    throw new ConfigError('ALLOWED_ORIGIN');
  }
  return url.origin;
}

function parseGraceDays(raw: string): number {
  if (raw === '') return 7;
  if (!/^\d{1,2}$/.test(raw)) throw new ConfigError('PAST_DUE_GRACE_DAYS');
  const days = Number(raw);
  if (days > 90) throw new ConfigError('PAST_DUE_GRACE_DAYS');
  return days;
}

/**
 * Guard against pointing the Worker at the wrong Paddle account. Live keys are
 * minted as `pdl_live_apikey_…`; sandbox/test keys start with `pdl_sandbox_` /
 * `pdl_test_`. Unknown prefixes pass (Paddle may introduce new formats).
 */
function assertKeyMatchesEnvironment(environment: PaddleEnvironment, apiKey: string): void {
  const isLive = apiKey.startsWith('pdl_live_');
  const isNonLive = apiKey.startsWith('pdl_sandbox_') || apiKey.startsWith('pdl_test_');
  if ((environment === 'sandbox' && isLive) || (environment === 'production' && isNonLive)) {
    throw new ConfigError('PADDLE_API_KEY', 'does not match PADDLE_ENV (live vs sandbox)');
  }
}

export function getConfig(env: Env): Config {
  const environment = readString(env.PADDLE_ENV);
  if (environment !== 'production' && environment !== 'sandbox') {
    throw new ConfigError('PADDLE_ENV', 'must be "production" or "sandbox" (no default)');
  }

  const apiKey = readString(env.PADDLE_API_KEY);
  if (!apiKey) throw new ConfigError('PADDLE_API_KEY');

  const webhookSecret = readString(env.PADDLE_NOTIFICATION_WEBHOOK_SECRET);
  if (!webhookSecret) throw new ConfigError('PADDLE_NOTIFICATION_WEBHOOK_SECRET');

  assertKeyMatchesEnvironment(environment, apiKey);

  return {
    environment,
    apiKey,
    webhookSecret,
    allowedOrigins: parseAllowedOrigins(readString(env.ALLOWED_ORIGIN)),
    pastDueGraceDays: parseGraceDays(readString(env.PAST_DUE_GRACE_DAYS)),
  };
}

// One SDK client per Config object: constructing a Paddle instance is cheap but
// not free, and every request in an isolate reuses the same parsed config.
const clients = new WeakMap<Config, PaddleClient>();

export function getPaddle(config: Config): PaddleClient {
  let client = clients.get(config);
  if (!client) {
    client = new Paddle(config.apiKey, {
      environment: config.environment === 'production' ? Environment.production : Environment.sandbox,
    });
    clients.set(config, client);
  }
  return client;
}