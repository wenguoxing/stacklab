/**
 * Dispatch a *verified* Paddle event into the D1 mirror.
 *
 * `handleVerifiedEvent` is only ever called with the object returned by
 * `paddle.webhooks.unmarshal()` — signature checking happens before this point
 * and is the caller's responsibility (see index.ts). Dispatch is by
 * `instanceof` on the SDK's notification classes, never on `constructor.name`
 * (wrangler minification renames classes) and never on `event_type` strings
 * alone (Paddle adds new subscription.* types; every one of them carries the
 * same SubscriptionNotification shape and must keep the mirror current).
 *
 * Anything we do not mirror is reported as `handled: false` so the route can
 * still answer 2xx — Paddle would otherwise retry forever.
 */
import {
  CustomerNotification,
  SubscriptionCreatedNotification,
  SubscriptionNotification,
  TransactionNotification,
} from '@paddle/paddle-node-sdk';
import type { D1Database, PaddleEvent } from './types';
import { upsertCustomer, upsertSubscription, upsertTransaction } from './store';

export interface HandleResult {
  /** true when the event mapped onto a mirrored entity (even if an older copy was already stored). */
  handled: boolean;
  /** For handled events: whether this delivery changed the row (false = replay / stale). */
  applied?: boolean;
  /** For unhandled events: a stable reason code for the logs. */
  reason?: string;
}

export interface HandleDeps {
  db: D1Database;
}

/** NOT NULL columns must never receive undefined from a sparse payload. */
function text(value: string | null | undefined): string {
  return value ?? '';
}

/** Nullable columns: undefined and null both mean SQL NULL. */
function nullable(value: string | null | undefined): string | null {
  return value ?? null;
}

export async function handleVerifiedEvent(event: PaddleEvent, deps: HandleDeps): Promise<HandleResult> {
  const data = event.data;

  // `subscription.created` is its own SDK class (it adds `transactionId`) and
  // does NOT extend SubscriptionNotification — both must be listed explicitly.
  if (data instanceof SubscriptionCreatedNotification || data instanceof SubscriptionNotification) {
    const firstItem = Array.isArray(data.items) ? data.items[0] : undefined;
    const applied = await upsertSubscription(deps.db, {
      subscriptionId: data.id,
      customerId: data.customerId,
      status: text(data.status),
      // May legitimately be '' (no items) — the store keeps the last known values.
      priceId: firstItem?.price?.id ?? '',
      productId: firstItem?.price?.productId ?? '',
      // Recorded for visibility only; access is decided by `status` (access.ts).
      scheduledChangeAction: data.scheduledChange?.action ?? null,
      scheduledChangeAt: data.scheduledChange?.effectiveAt ?? null,
      currencyCode: text(data.currencyCode),
      createdAt: text(data.createdAt),
      updatedAt: text(data.updatedAt),
    });
    return { handled: true, applied };
  }

  if (data instanceof TransactionNotification) {
    // A transaction with no customer attached (e.g. an unattributed refund or a
    // pre-checkout preview) cannot be tied to a licence holder — nothing to mirror.
    if (!data.customerId) return { handled: false, reason: 'transaction_without_customer' };
    const applied = await upsertTransaction(deps.db, {
      transactionId: data.id,
      customerId: data.customerId,
      status: text(data.status),
      origin: text(data.origin),
      grandTotal: data.details?.totals?.grandTotal ?? null,
      currencyCode: text(data.currencyCode),
      invoiceId: nullable(data.invoiceId),
      invoiceNumber: nullable(data.invoiceNumber),
      subscriptionId: nullable(data.subscriptionId),
      createdAt: text(data.createdAt),
      updatedAt: text(data.updatedAt),
    });
    return { handled: true, applied };
  }

  if (data instanceof CustomerNotification) {
    const applied = await upsertCustomer(deps.db, {
      customerId: data.id,
      email: text(data.email),
      createdAt: text(data.createdAt),
      updatedAt: text(data.updatedAt),
    });
    return { handled: true, applied };
  }

  return { handled: false, reason: 'unhandled_event_type' };
}