/**
 * Structural types for the Cloudflare surface this Worker touches.
 *
 * We deliberately do not pull in `@cloudflare/workers-types`: Request / Response /
 * crypto.subtle already come from the DOM lib in tsconfig, and D1 is the only
 * Workers-specific API used here. Keeping D1 structural also lets the tests pass a
 * `node:sqlite` stand-in (`../test/fakeD1.ts`) without casting.
 */

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: Record<string, unknown>;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<D1Result>;
}

/** Bindings declared in wrangler.toml ([vars], [[d1_databases]]) plus secrets. */
export interface Env {
  DB: D1Database;
  /** `production` | `sandbox` — no default, on purpose (fail loud). */
  PADDLE_ENV?: string;
  /** Server-side API key (wrangler secret). Never exposed to the browser. */
  PADDLE_API_KEY?: string;
  /** Webhook *signing* secret — not the API key. */
  PADDLE_NOTIFICATION_WEBHOOK_SECRET?: string;
  /** Comma-separated list of browser origins allowed to call /api/*. */
  ALLOWED_ORIGIN?: string;
  /** Days a `past_due` subscription keeps paid access. Default 7. */
  PAST_DUE_GRACE_DAYS?: string;
}

/** Shape of the event returned by `Paddle.webhooks.unmarshal()`. */
export interface PaddleEvent {
  eventId?: string;
  notificationId?: string | null;
  eventType?: string;
  occurredAt?: string;
  data?: unknown;
}

/** The slice of the Paddle SDK this Worker depends on (real client or a test double). */
export interface PaddleClient {
  webhooks: {
    unmarshal(body: string, secret: string, signature: string): Promise<PaddleEvent>;
  };
  customerPortalSessions: {
    create(
      customerId: string,
      subscriptionIds?: string[],
    ): Promise<{ urls: { general: { overview: string } } }>;
  };
}
