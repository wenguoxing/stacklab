import { describe, expect, it } from 'vitest';
import { ApiError, resolveLicence } from '../src/licence';
import { upsertCustomer, upsertSubscription, upsertTransaction } from '../src/store';
import type { D1Database } from '../src/types';
import { makeEnv } from './helpers';

const T1 = '2026-06-01T10:00:00.000Z';
const T2 = '2026-06-02T10:00:00.000Z';
const NOW = new Date('2026-06-05T10:00:00.000Z'); // 3 days after T2
const TXN = 'txn_01m8wexample000000000000';

interface SeedOptions {
  /** Mirrored `transactions.status`. Default: completed. */
  status?: string;
  /** Mirrored `subscriptions.status`; `null` = the transaction belongs to no subscription. */
  subscription?: string | null;
  subscriptionUpdatedAt?: string;
  email?: string;
  updatedAt?: string;
}

/** Mirrors what the webhook layer writes for one purchase (transaction + optional subscription + customer). */
async function seed(db: D1Database, over: SeedOptions = {}): Promise<void> {
  const subscription = over.subscription === undefined ? 'active' : over.subscription;
  await upsertTransaction(db, {
    transactionId: TXN,
    customerId: 'ctm_buyer',
    status: over.status ?? 'completed',
    origin: 'web',
    grandTotal: '1000',
    currencyCode: 'USD',
    invoiceId: 'inv_0001',
    invoiceNumber: 'INV-1001',
    subscriptionId: subscription === null ? null : 'sub_monthly',
    createdAt: T1,
    updatedAt: over.updatedAt ?? T2,
  });
  if (subscription !== null) {
    await upsertSubscription(db, {
      subscriptionId: 'sub_monthly',
      customerId: 'ctm_buyer',
      status: subscription,
      priceId: 'pri_01m8wywd2b5wrren3x5d6z7kpa',
      productId: 'pro_01m8wxfv9n2jd288qzve07xc7m',
      scheduledChangeAction: null,
      scheduledChangeAt: null,
      currencyCode: 'USD',
      createdAt: T1,
      updatedAt: over.subscriptionUpdatedAt ?? T2,
    });
  }
  await upsertCustomer(db, {
    customerId: 'ctm_buyer',
    email: over.email ?? 'buyer@example.com',
    createdAt: T1,
    updatedAt: T2,
  });
}

/** Awaits the rejection and asserts it is an ApiError with exactly this status and message. */
async function expectApiError(promise: Promise<unknown>, status: number, message: string): Promise<void> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to reject');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status, message });
}

describe('resolveLicence', () => {
  it('rejects malformed transaction ids with 400 before touching the database', async () => {
    const db = makeEnv().DB;
    const malformed = [
      '',
      'abc',
      'txn_12345', // one character too short
      'txn_',
      `txn_${'a'.repeat(81)}`, // one character too long
      'txn_abc def',
      'txn_abc;drop table transactions',
      'TXN_ABCDEF',
      ' txn_abcdef',
      'txn_abcdef ',
      42,
      null,
      undefined,
    ];
    for (const bad of malformed) {
      await expectApiError(resolveLicence(db, bad as string, { now: NOW }), 400, 'invalid_txn');
    }
  });

  it('returns 404 for a well-formed but unknown transaction id', async () => {
    await expectApiError(resolveLicence(makeEnv().DB, 'txn_unknown000000000', { now: NOW }), 404, 'not_found');
  });

  it('maps a completed purchase to a licence: date from updated_at, email from the mirrored customer', async () => {
    const db = makeEnv().DB;
    await seed(db);

    await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toEqual({
      tx: TXN,
      customerId: 'ctm_buyer',
      email: 'buyer@example.com',
      at: '2026-06-02',
      subscriptionId: 'sub_monthly',
    });
  });

  it('keeps granting a completed purchase after its subscription was canceled', async () => {
    const db = makeEnv().DB;
    await seed(db, { subscription: 'canceled', subscriptionUpdatedAt: '2026-06-04T00:00:00.000Z' });

    await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toMatchObject({ tx: TXN, at: '2026-06-02' });
  });

  it('keeps granting a completed purchase that belongs to no subscription', async () => {
    const db = makeEnv().DB;
    await seed(db, { subscription: null });

    await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toMatchObject({ subscriptionId: null });
  });

  it('falls back to created_at when updated_at is empty', async () => {
    const db = makeEnv().DB;
    await seed(db, { updatedAt: '' });

    await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toMatchObject({ at: '2026-06-01' });
  });

  it('returns an empty email while the customer row is still a key-only placeholder', async () => {
    const db = makeEnv().DB;
    await seed(db, { email: '' });

    await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toMatchObject({ email: '', customerId: 'ctm_buyer' });
  });

  describe('a transaction that has not completed', () => {
    it('is granted while its subscription is active', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'billed' });

      await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toMatchObject({ tx: TXN });
    });

    it('is granted while its subscription is past_due inside the default grace window', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'past_due', subscription: 'past_due' }); // past_due on June 2, now June 5

      await expect(resolveLicence(db, TXN, { now: NOW })).resolves.toMatchObject({ tx: TXN });
    });

    it('is refused once the grace window passed in options has elapsed', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'past_due', subscription: 'past_due' });

      await expectApiError(resolveLicence(db, TXN, { now: NOW, graceDays: 2 }), 404, 'not_found');
    });

    it('is granted with graceDays 0 while the subscription is trialing (status alone is enough)', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'billed', subscription: 'trialing' });

      await expect(resolveLicence(db, TXN, { now: NOW, graceDays: 0 })).resolves.toMatchObject({ tx: TXN });
    });

    it('is refused when the subscription is canceled', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'past_due', subscription: 'canceled' });

      await expectApiError(resolveLicence(db, TXN, { now: NOW }), 404, 'not_found');
    });

    it('is refused when the subscription is paused', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'past_due', subscription: 'paused' });

      await expectApiError(resolveLicence(db, TXN, { now: NOW }), 404, 'not_found');
    });

    it('is refused when it belongs to no subscription', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'billed', subscription: null });

      await expectApiError(resolveLicence(db, TXN, { now: NOW }), 404, 'not_found');
    });

    it('is refused when the mirrored subscription row is missing', async () => {
      const db = makeEnv().DB;
      await seed(db, { status: 'billed', subscription: 'active' });
      await db.prepare('DELETE FROM subscriptions WHERE subscription_id = ?').bind('sub_monthly').run();

      await expectApiError(resolveLicence(db, TXN, { now: NOW }), 404, 'not_found');
    });
  });

  it('is refused for a manually revoked transaction whose subscription is gone', async () => {
    const db = makeEnv().DB;
    await seed(db, { status: 'revoked', subscription: 'canceled' });

    await expectApiError(resolveLicence(db, TXN, { now: NOW }), 404, 'not_found');
  });
});