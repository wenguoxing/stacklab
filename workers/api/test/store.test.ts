import { describe, expect, it } from 'vitest';
import { FakeD1 } from './fakeD1';
import {
  getCustomer,
  getSubscription,
  getTransaction,
  upsertCustomer,
  upsertSubscription,
  upsertTransaction,
} from '../src/store';

const T1 = '2026-06-01T10:00:00.000Z';
const T1_5 = '2026-06-01T10:30:00.000Z';
const T2 = '2026-06-02T10:00:00.000Z';

const customer = (over: Record<string, unknown> = {}) => ({
  customerId: 'ctm_buyer',
  email: 'buyer@example.com',
  createdAt: T1,
  updatedAt: T1,
  ...over,
});

const subscription = (over: Record<string, unknown> = {}) => ({
  subscriptionId: 'sub_monthly',
  customerId: 'ctm_buyer',
  status: 'active',
  priceId: 'pri_01m8wywd2b5wrren3x5d6z7kpa',
  productId: 'pro_01m8wxfv9n2jd288qzve07xc7m',
  scheduledChangeAction: null,
  scheduledChangeAt: null,
  currencyCode: 'USD',
  createdAt: T1,
  updatedAt: T1,
  ...over,
});

const transaction = (over: Record<string, unknown> = {}) => ({
  transactionId: 'txn_purchase',
  customerId: 'ctm_buyer',
  status: 'completed',
  origin: 'web',
  grandTotal: '19.00',
  currencyCode: 'USD',
  invoiceId: 'inv_0001',
  invoiceNumber: 'INV-1001',
  subscriptionId: null,
  createdAt: T1,
  updatedAt: T1,
  ...over,
});

describe('store — mirroring Paddle state into D1', () => {
  it('writes a customer on first sight and reads it back by id', async () => {
    const db = new FakeD1();

    expect(await getCustomer(db, 'ctm_buyer')).toBeNull();
    await expect(upsertCustomer(db, customer())).resolves.toBe(true);

    expect(await getCustomer(db, 'ctm_buyer')).toEqual({
      customer_id: 'ctm_buyer',
      email: 'buyer@example.com',
      created_at: T1,
      updated_at: T1,
    });
  });

  it('replaying the same event changes nothing', async () => {
    const db = new FakeD1();
    await upsertCustomer(db, customer());
    const before = await getCustomer(db, 'ctm_buyer');

    await upsertCustomer(db, customer());

    expect(await getCustomer(db, 'ctm_buyer')).toEqual(before);
  });

  it('an older event arriving late does not overwrite newer state (and reports applied=false)', async () => {
    const db = new FakeD1();
    await upsertCustomer(db, customer({ updatedAt: T2, email: 'new@example.com' }));

    await expect(upsertCustomer(db, customer({ updatedAt: T1, email: 'old@example.com' }))).resolves.toBe(false);

    const row = await getCustomer(db, 'ctm_buyer');
    expect(row?.email).toBe('new@example.com');
    expect(row?.updated_at).toBe(T2);
    // created_at stays whatever the first write set — it is immutable in Paddle.
    expect(row?.created_at).toBe(T1);
  });

  it('a subscription that arrives before its customer gets a placeholder customer row (FK satisfied)', async () => {
    const db = new FakeD1();

    await expect(upsertSubscription(db, subscription())).resolves.toBe(true);

    expect(await getSubscription(db, 'sub_monthly')).toEqual({
      subscription_id: 'sub_monthly',
      customer_id: 'ctm_buyer',
      status: 'active',
      price_id: 'pri_01m8wywd2b5wrren3x5d6z7kpa',
      product_id: 'pro_01m8wxfv9n2jd288qzve07xc7m',
      scheduled_change_action: null,
      scheduled_change_at: null,
      currency_code: 'USD',
      created_at: T1,
      updated_at: T1,
    });
    // Placeholder: key only, everything else the column default.
    expect(await getCustomer(db, 'ctm_buyer')).toEqual({
      customer_id: 'ctm_buyer',
      email: '',
      created_at: '',
      updated_at: '',
    });
  });

  it('customer.created arriving later fills the placeholder without touching the subscription', async () => {
    const db = new FakeD1();
    await upsertSubscription(db, subscription());
    const subBefore = await getSubscription(db, 'sub_monthly');

    await expect(upsertCustomer(db, customer())).resolves.toBe(true);

    expect(await getCustomer(db, 'ctm_buyer')).toEqual({
      customer_id: 'ctm_buyer',
      email: 'buyer@example.com',
      created_at: T1,
      updated_at: T1,
    });
    expect(await getSubscription(db, 'sub_monthly')).toEqual(subBefore);
  });

  it('a placeholder never blanks an existing customer', async () => {
    const db = new FakeD1();
    await upsertCustomer(db, customer());

    await upsertSubscription(db, subscription({ updatedAt: T2 }));
    await upsertTransaction(db, transaction({ updatedAt: T2 }));

    expect((await getCustomer(db, 'ctm_buyer'))?.email).toBe('buyer@example.com');
  });

  it('subscriptions: replay is a no-op, stale events are rejected, scheduled_change columns round-trip', async () => {
    const db = new FakeD1();
    await upsertSubscription(db, subscription({ updatedAt: T2, status: 'active', scheduledChangeAction: 'cancel', scheduledChangeAt: T2 }));

    // Stale: an older "past_due" must not replace the newer "active".
    await expect(upsertSubscription(db, subscription({ updatedAt: T1_5, status: 'past_due' }))).resolves.toBe(false);
    let row = await getSubscription(db, 'sub_monthly');
    expect(row?.status).toBe('active');
    expect(row?.scheduled_change_action).toBe('cancel');
    expect(row?.scheduled_change_at).toBe(T2);

    // Newer event applying the cancellation clears the scheduled change.
    await expect(upsertSubscription(db, subscription({ updatedAt: '2026-06-03T10:00:00.000Z', status: 'canceled' }))).resolves.toBe(true);
    row = await getSubscription(db, 'sub_monthly');
    expect(row?.status).toBe('canceled');
    expect(row?.scheduled_change_action).toBeNull();
    expect(row?.scheduled_change_at).toBeNull();
  });

  it('transactions: first write, replay, stale rejection, nullable grand_total / subscription_id', async () => {
    const db = new FakeD1();
    await upsertTransaction(db, transaction({ updatedAt: T2 }));
    const first = await getTransaction(db, 'txn_purchase');

    expect(first).toEqual({
      transaction_id: 'txn_purchase',
      customer_id: 'ctm_buyer',
      status: 'completed',
      origin: 'web',
      grand_total: '19.00',
      currency_code: 'USD',
      invoice_id: 'inv_0001',
      invoice_number: 'INV-1001',
      subscription_id: null,
      created_at: T1,
      updated_at: T2,
    });

    await upsertTransaction(db, transaction({ updatedAt: T2 }));
    expect(await getTransaction(db, 'txn_purchase')).toEqual(first);

    // Stale "billed" must not overwrite "completed".
    await expect(upsertTransaction(db, transaction({ status: 'billed', updatedAt: T1_5 }))).resolves.toBe(false);
    expect((await getTransaction(db, 'txn_purchase'))?.status).toBe('completed');

    // A transaction with no grand total yet and a linked subscription.
    await upsertTransaction(
      db,
      transaction({ transactionId: 'txn_pending', status: 'billed', grandTotal: null, subscriptionId: 'sub_monthly', updatedAt: T2 }),
    );
    const pending = await getTransaction(db, 'txn_pending');
    expect(pending?.grand_total).toBeNull();
    expect(pending?.subscription_id).toBe('sub_monthly');
  });

  it('a later subscription event without items keeps the last known price and product', async () => {
    const db = new FakeD1();
    await upsertSubscription(db, subscription());

    // Events like subscription.canceled may carry an empty `items` array; status must
    // still update while price_id / product_id fall back to the stored values.
    await expect(
      upsertSubscription(
        db,
        subscription({ status: 'canceled', priceId: '', productId: '', updatedAt: T2 }),
      ),
    ).resolves.toBe(true);

    expect(await getSubscription(db, 'sub_monthly')).toMatchObject({
      status: 'canceled',
      price_id: 'pri_01m8wywd2b5wrren3x5d6z7kpa',
      product_id: 'pro_01m8wxfv9n2jd288qzve07xc7m',
      updated_at: T2,
    });

    // A first-ever write with no items stores empty strings (nothing to fall back to).
    await upsertSubscription(db, subscription({ subscriptionId: 'sub_bare', priceId: '', productId: '' }));
    expect(await getSubscription(db, 'sub_bare')).toMatchObject({ price_id: '', product_id: '' });
  });
  it('getters return null for unknown ids', async () => {
    const db = new FakeD1();
    expect(await getCustomer(db, 'ctm_nope')).toBeNull();
    expect(await getSubscription(db, 'sub_nope')).toBeNull();
    expect(await getTransaction(db, 'txn_nope')).toBeNull();
  });
});