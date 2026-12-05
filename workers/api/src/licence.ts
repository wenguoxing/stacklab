/**
 * Licence resolution: a Paddle transaction id (`txn_…`) is the bearer credential
 * that unlocks Pro (docs/zh/superpowers/specs/2026-12-05-paddle-fulfillment-design.md §2.2).
 *
 * The id never leaves the buyer's browser except to call `/api/licence`, and the
 * decision is made purely from the D1 mirror — no Paddle API call on this path:
 *
 *   completed transaction            → access (even if its subscription was later canceled:
 *                                      the buyer paid, and refunds are handled by
 *                                      flipping the mirrored status, see §4)
 *   non-completed transaction        → access only while its subscription grants it
 *                                      (active / trialing / past_due inside the grace window)
 *   everything else / unknown id     → 404, indistinguishable from "never existed"
 *
 * `ApiError` carries the HTTP status so the router can map it 1:1 without
 * string-matching messages.
 */
import { grantsPaidAccess } from './access';
import { getCustomer, getSubscription, getTransaction } from './store';
import type { D1Database } from './types';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** `txn_` + 6–80 base62 characters: the shape Paddle issues, nothing wider. */
export const TXN_PATTERN = /^txn_[A-Za-z0-9]{6,80}$/;

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}$/;

export interface Licence {
  /** The transaction id, echoed back so the browser can store exactly what worked. */
  tx: string;
  customerId: string;
  /** Mirrored customer email; `''` while the customer row is still a key-only placeholder. */
  email: string;
  /** `YYYY-MM-DD` the access was granted (transaction's last update), for display only. */
  at: string;
  /** Mirrored subscription id when the purchase renews, else null (one-off purchase). */
  subscriptionId: string | null;
}

export interface LicenceOptions {
  now?: Date;
  graceDays?: number;
}

/**
 * Resolve a transaction id to a licence, or reject with `ApiError` (400 malformed,
 * 404 unknown / not granting access). Never throws for a *known* but refused id —
 * the two are deliberately the same 404.
 */
export async function resolveLicence(
  db: D1Database,
  txn: string,
  options: LicenceOptions = {},
): Promise<Licence> {
  if (typeof txn !== 'string' || !TXN_PATTERN.test(txn)) {
    throw new ApiError(400, 'invalid_txn');
  }

  const transaction = await getTransaction(db, txn);
  if (!transaction) {
    throw new ApiError(404, 'not_found');
  }

  const subscriptionId = transaction.subscription_id || null;
  if (transaction.status !== 'completed') {
    const subscription = subscriptionId ? await getSubscription(db, subscriptionId) : null;
    const granted =
      subscription !== null &&
      grantsPaidAccess(subscription.status, subscription.updated_at, options.now, options.graceDays);
    if (!granted) {
      throw new ApiError(404, 'not_found');
    }
  }

  const customer = await getCustomer(db, transaction.customer_id);
  const now = options.now ?? new Date();

  return {
    tx: transaction.transaction_id,
    customerId: transaction.customer_id,
    email: customer?.email ?? '',
    at: displayDate(transaction.updated_at, transaction.created_at, now),
    subscriptionId,
  };
}

/** `updated_at` day → `created_at` day → today (UTC); always a strict `YYYY-MM-DD`. */
function displayDate(updatedAt: string, createdAt: string, now: Date): string {
  for (const candidate of [updatedAt, createdAt]) {
    const day = typeof candidate === 'string' ? candidate.slice(0, 10) : '';
    if (DATE_PREFIX.test(day)) return day;
  }
  return now.toISOString().slice(0, 10);
}