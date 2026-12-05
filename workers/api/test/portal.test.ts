import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/licence';
import { createPortalUrl } from '../src/portal';
import { upsertCustomer, upsertTransaction } from '../src/store';
import type { D1Database, PaddleClient } from '../src/types';
import { makeEnv } from './helpers';

const T1 = '2026-06-01T10:00:00.000Z';
const T2 = '2026-06-02T10:00:00.000Z';
const TXN = 'txn_01m8wexample000000000000';
const PORTAL_URL = 'https://customer-portal.paddle.com/ps_01m8wexample';

/** Paddle double: records the portal-session call and answers with `overview` (or throws it when it is an Error). */
function fakePaddle(overview: string | Error = PORTAL_URL) {
  const create = vi.fn(async (_customerId: string, _subscriptionIds?: string[]) => {
    if (overview instanceof Error) throw overview;
    return { urls: { general: { overview } } };
  });
  const paddle: PaddleClient = { webhooks: { unmarshal: vi.fn() }, customerPortalSessions: { create } };
  return { paddle, create };
}

/** One completed purchase whose customer id is known to the mirror only. */
async function seededDb(): Promise<D1Database> {
  const db = makeEnv().DB;
  await upsertTransaction(db, {
    transactionId: TXN,
    customerId: 'ctm_buyer',
    status: 'completed',
    origin: 'web',
    grandTotal: '1000',
    currencyCode: 'USD',
    invoiceId: 'inv_0001',
    invoiceNumber: 'INV-1001',
    subscriptionId: 'sub_monthly',
    createdAt: T1,
    updatedAt: T2,
  });
  await upsertCustomer(db, { customerId: 'ctm_buyer', email: 'buyer@example.com', createdAt: T1, updatedAt: T2 });
  return db;
}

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

describe('createPortalUrl', () => {
  it('mints a portal session for the customer resolved server-side from the transaction', async () => {
    const db = await seededDb();
    const { paddle, create } = fakePaddle();

    await expect(createPortalUrl(paddle, db, TXN)).resolves.toBe(PORTAL_URL);
    expect(create).toHaveBeenCalledTimes(1);
    // Exactly one argument — the mirrored customer id. Never the client-supplied txn, never a client-chosen customer.
    expect(create).toHaveBeenCalledWith('ctm_buyer');
    expect(create.mock.calls[0]).toHaveLength(1);
  });

  it('refuses an unknown transaction before calling Paddle', async () => {
    const db = await seededDb();
    const { paddle, create } = fakePaddle();

    await expectApiError(createPortalUrl(paddle, db, 'txn_unknown000000000'), 404, 'not_found');
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a malformed transaction id before calling Paddle', async () => {
    const db = await seededDb();
    const { paddle, create } = fakePaddle();

    await expectApiError(createPortalUrl(paddle, db, 'ctm_buyer'), 400, 'invalid_txn');
    await expectApiError(createPortalUrl(paddle, db, "txn_abc'; DROP TABLE customers; --"), 400, 'invalid_txn');
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a purchase whose subscription no longer grants access', async () => {
    const db = await seededDb();
    await db.prepare("UPDATE transactions SET status = 'past_due' WHERE transaction_id = ?").bind(TXN).run();
    const { paddle, create } = fakePaddle();

    await expectApiError(createPortalUrl(paddle, db, TXN), 404, 'not_found');
    expect(create).not.toHaveBeenCalled();
  });

  it('maps a Paddle failure to 502 without echoing the upstream message', async () => {
    const db = await seededDb();
    const { paddle, create } = fakePaddle(new Error('401 Unauthorized for key pdl_live_apikey_DO_NOT_ECHO'));

    await expectApiError(createPortalUrl(paddle, db, TXN), 502, 'portal_unavailable');
    expect(create).toHaveBeenCalledWith('ctm_buyer');
  });

  it('refuses a portal URL that is not https', async () => {
    const db = await seededDb();
    for (const bad of ['http://customer-portal.paddle.com/ps_1', 'javascript:alert(1)', '//customer-portal.paddle.com/ps_1', '']) {
      const { paddle } = fakePaddle(bad);
      await expectApiError(createPortalUrl(paddle, db, TXN), 502, 'portal_unavailable');
    }
  });

  it('refuses a portal response that is not a string', async () => {
    const db = await seededDb();
    const { paddle } = fakePaddle();
    (paddle.customerPortalSessions.create as ReturnType<typeof vi.fn>).mockResolvedValue({
      urls: { general: { overview: { nested: 'https://customer-portal.paddle.com/ps_1' } } },
    });

    await expectApiError(createPortalUrl(paddle, db, TXN), 502, 'portal_unavailable');
  });
});