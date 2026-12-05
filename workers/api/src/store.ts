/**
 * D1 mirror of Paddle customers / subscriptions / transactions.
 *
 * Every write is an upsert keyed on the Paddle id, guarded by
 * `WHERE excluded.updated_at >= <table>.updated_at`:
 *   - replaying an event leaves the row as it was (idempotent);
 *   - an older event that arrives late is rejected (out-of-order tolerance).
 * Timestamps are ISO-8601 TEXT, so lexical order is chronological order.
 *
 * Nothing here is ever deleted: rows are live state mirrored from Paddle.
 */
import type { D1Database, D1Result } from './types';

// ---------------------------------------------------------------------------
// Records (camelCase, what the webhook layer builds) and rows (snake_case, D1)
// ---------------------------------------------------------------------------

export interface CustomerRecord {
  customerId: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionRecord {
  subscriptionId: string;
  customerId: string;
  status: string;
  priceId: string;
  productId: string;
  /** `cancel` | `pause` while a change is scheduled, else null. */
  scheduledChangeAction: string | null;
  scheduledChangeAt: string | null;
  currencyCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionRecord {
  transactionId: string;
  customerId: string;
  status: string;
  origin: string;
  /** `details.totals.grand_total` once Paddle reports it, else null. */
  grandTotal: string | null;
  currencyCode: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  subscriptionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerRow {
  customer_id: string;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionRow {
  subscription_id: string;
  customer_id: string;
  status: string;
  price_id: string;
  product_id: string;
  scheduled_change_action: string | null;
  scheduled_change_at: string | null;
  currency_code: string;
  created_at: string;
  updated_at: string;
}

export interface TransactionRow {
  transaction_id: string;
  customer_id: string;
  status: string;
  origin: string;
  grand_total: string | null;
  currency_code: string;
  invoice_id: string | null;
  invoice_number: string | null;
  subscription_id: string | null;
  created_at: string;
  updated_at: string;
}

/** NOT NULL text columns: never let undefined/null slip through from a sparse payload. */
function text(value: string | null | undefined): string {
  return value ?? '';
}

/** Nullable text columns: undefined and null both mean SQL NULL. */
function nullable(value: string | null | undefined): string | null {
  return value ?? null;
}

function applied(result: D1Result): boolean {
  return Number(result?.meta?.changes ?? 0) > 0;
}

/** Key-only customer row so subscription/transaction events satisfy the FK when they arrive first. */
function placeholderCustomer(db: D1Database, customerId: string) {
  return db.prepare('INSERT OR IGNORE INTO customers (customer_id) VALUES (?)').bind(customerId);
}

// ---------------------------------------------------------------------------
// customers
// ---------------------------------------------------------------------------

const CUSTOMER_UPSERT = `
INSERT INTO customers (customer_id, email, created_at, updated_at)
VALUES (?, ?, ?, ?)
ON CONFLICT(customer_id) DO UPDATE SET
  email      = excluded.email,
  created_at = CASE WHEN customers.created_at = '' THEN excluded.created_at ELSE customers.created_at END,
  updated_at = excluded.updated_at
WHERE excluded.updated_at >= customers.updated_at
`;

/**
 * Upsert one customer. Resolves `true` when the row was applied, `false` when
 * the event was rejected as older than the stored state.
 */
export async function upsertCustomer(db: D1Database, record: CustomerRecord): Promise<boolean> {
  const result = await db
    .prepare(CUSTOMER_UPSERT)
    .bind(
      record.customerId,
      text(record.email),
      text(record.createdAt),
      text(record.updatedAt),
    )
    .run();
  return applied(result);
}

export function getCustomer(db: D1Database, customerId: string): Promise<CustomerRow | null> {
  return db
    .prepare('SELECT customer_id, email, created_at, updated_at FROM customers WHERE customer_id = ?')
    .bind(customerId)
    .first<CustomerRow>();
}

// ---------------------------------------------------------------------------
// subscriptions
// ---------------------------------------------------------------------------

const SUBSCRIPTION_UPSERT = `
INSERT INTO subscriptions (
  subscription_id, customer_id, status, price_id, product_id,
  scheduled_change_action, scheduled_change_at, currency_code, created_at, updated_at
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(subscription_id) DO UPDATE SET
  customer_id             = excluded.customer_id,
  status                  = excluded.status,
  price_id                = CASE WHEN excluded.price_id = '' THEN subscriptions.price_id ELSE excluded.price_id END,
  product_id              = CASE WHEN excluded.product_id = '' THEN subscriptions.product_id ELSE excluded.product_id END,
  scheduled_change_action = excluded.scheduled_change_action,
  scheduled_change_at     = excluded.scheduled_change_at,
  currency_code           = excluded.currency_code,
  created_at              = CASE WHEN subscriptions.created_at = '' THEN excluded.created_at ELSE subscriptions.created_at END,
  updated_at              = excluded.updated_at
WHERE excluded.updated_at >= subscriptions.updated_at
`;

/**
 * Upsert one subscription in a single D1 transaction together with a
 * key-only placeholder for its customer (the `customer.created` event often
 * arrives later and fills the placeholder). Resolves `false` when the event
 * was rejected as older than the stored state.
 */
export async function upsertSubscription(db: D1Database, record: SubscriptionRecord): Promise<boolean> {
  const results = await db.batch([
    placeholderCustomer(db, record.customerId),
    db
      .prepare(SUBSCRIPTION_UPSERT)
      .bind(
        record.subscriptionId,
        record.customerId,
        text(record.status),
        text(record.priceId),
        text(record.productId),
        nullable(record.scheduledChangeAction),
        nullable(record.scheduledChangeAt),
        text(record.currencyCode),
        text(record.createdAt),
        text(record.updatedAt),
      ),
  ]);
  return applied(results[1] as D1Result);
}

export function getSubscription(db: D1Database, subscriptionId: string): Promise<SubscriptionRow | null> {
  return db
    .prepare(
      `SELECT subscription_id, customer_id, status, price_id, product_id,
              scheduled_change_action, scheduled_change_at, currency_code, created_at, updated_at
       FROM subscriptions WHERE subscription_id = ?`,
    )
    .bind(subscriptionId)
    .first<SubscriptionRow>();
}

// ---------------------------------------------------------------------------
// transactions
// ---------------------------------------------------------------------------

const TRANSACTION_UPSERT = `
INSERT INTO transactions (
  transaction_id, customer_id, status, origin, grand_total, currency_code,
  invoice_id, invoice_number, subscription_id, created_at, updated_at
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(transaction_id) DO UPDATE SET
  customer_id      = excluded.customer_id,
  status           = excluded.status,
  origin           = excluded.origin,
  grand_total      = excluded.grand_total,
  currency_code    = excluded.currency_code,
  invoice_id       = excluded.invoice_id,
  invoice_number   = excluded.invoice_number,
  subscription_id  = excluded.subscription_id,
  created_at       = CASE WHEN transactions.created_at = '' THEN excluded.created_at ELSE transactions.created_at END,
  updated_at       = excluded.updated_at
WHERE excluded.updated_at >= transactions.updated_at
`;

/** Same contract as {@link upsertSubscription}. */
export async function upsertTransaction(db: D1Database, record: TransactionRecord): Promise<boolean> {
  const results = await db.batch([
    placeholderCustomer(db, record.customerId),
    db
      .prepare(TRANSACTION_UPSERT)
      .bind(
        record.transactionId,
        record.customerId,
        text(record.status),
        text(record.origin),
        nullable(record.grandTotal),
        text(record.currencyCode),
        nullable(record.invoiceId),
        nullable(record.invoiceNumber),
        nullable(record.subscriptionId),
        text(record.createdAt),
        text(record.updatedAt),
      ),
  ]);
  return applied(results[1] as D1Result);
}

export function getTransaction(db: D1Database, transactionId: string): Promise<TransactionRow | null> {
  return db
    .prepare(
      `SELECT transaction_id, customer_id, status, origin, grand_total, currency_code,
              invoice_id, invoice_number, subscription_id, created_at, updated_at
       FROM transactions WHERE transaction_id = ?`,
    )
    .bind(transactionId)
    .first<TransactionRow>();
}