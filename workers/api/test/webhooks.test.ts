import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getConfig, getPaddle } from '../src/config';
import { getCustomer, getSubscription, getTransaction } from '../src/store';
import { handleVerifiedEvent } from '../src/webhooks';
import type { PaddleEvent } from '../src/types';
import { makeEnv, WEBHOOK_SECRET } from './helpers';

const T1 = '2026-06-01T10:00:00.000Z';
const T2 = '2026-06-02T10:00:00.000Z';
const PRICE_ID = 'pri_01m8wywd2b5wrren3x5d6z7kpa';
const PRODUCT_ID = 'pro_01m8wxfv9n2jd288qzve07xc7m';

/** `paddle-signature: ts=<unix seconds>;h1=<hmac-sha256(ts + ':' + body)>` — the SDK allows ±5 s. */
function sign(body: string, ts = Math.floor(Date.now() / 1000)): string {
  const h1 = createHmac('sha256', WEBHOOK_SECRET).update(`${ts}:${body}`).digest('hex');
  return `ts=${ts};h1=${h1}`;
}

/** Run a raw delivery through the REAL SDK verifier so the dispatch sees exactly what production sees. */
async function verify(eventType: string, data: unknown, eventId = 'evt_test'): Promise<PaddleEvent> {
  const body = JSON.stringify({ event_id: eventId, event_type: eventType, occurred_at: T2, data });
  const paddle = getPaddle(getConfig(makeEnv()));
  return paddle.webhooks.unmarshal(body, WEBHOOK_SECRET, sign(body));
}

const item = (over: Record<string, unknown> = {}) => ({
  status: 'active',
  quantity: 1,
  recurring: true,
  created_at: T1,
  updated_at: T2,
  price: { id: PRICE_ID, product_id: PRODUCT_ID, description: 'StackLab Pro', tax_mode: 'external' },
  product: { id: PRODUCT_ID, name: 'StackLab Pro', status: 'active', created_at: T1, updated_at: T2 },
  ...over,
});

const subscriptionData = (over: Record<string, unknown> = {}) => ({
  id: 'sub_monthly',
  status: 'active',
  customer_id: 'ctm_buyer',
  currency_code: 'USD',
  billing_cycle: { interval: 'month', frequency: 1 },
  scheduled_change: null,
  items: [item()],
  created_at: T1,
  updated_at: T2,
  ...over,
});

const transactionData = (over: Record<string, unknown> = {}) => ({
  id: 'txn_purchase',
  status: 'completed',
  customer_id: 'ctm_buyer',
  currency_code: 'USD',
  origin: 'web',
  subscription_id: 'sub_monthly',
  invoice_id: 'inv_0001',
  invoice_number: 'INV-1001',
  details: {
    tax_rates_used: [],
    line_items: [],
    totals: {
      subtotal: '1000',
      discount: '0',
      tax: '0',
      total: '1000',
      credit: '0',
      credit_to_balance: '0',
      balance: '0',
      grand_total: '1000',
      grand_total_tax: '0',
      fee: null,
      earnings: null,
      currency_code: 'USD',
    },
    adjusted_totals: null,
    payout_totals: null,
    adjusted_payout_totals: null,
  },
  items: [],
  payments: [],
  checkout: null,
  created_at: T1,
  updated_at: T2,
  ...over,
});

const customerData = (over: Record<string, unknown> = {}) => ({
  id: 'ctm_buyer',
  name: null,
  email: 'buyer@example.com',
  marketing_consent: false,
  status: 'active',
  custom_data: null,
  locale: '',
  created_at: T1,
  updated_at: T2,
  ...over,
});

const productData = () => ({
  id: PRODUCT_ID,
  name: 'StackLab Pro',
  type: 'standard',
  description: 'Pro licence',
  tax_category: 'standard',
  image_url: null,
  custom_data: null,
  status: 'active',
  created_at: T1,
  updated_at: T2,
});

describe('webhooks — verified event dispatch into the D1 mirror', () => {
  it('subscription.created writes the subscription with price, product and no scheduled change', async () => {
    const db = makeEnv().DB;
    const event = await verify('subscription.created', subscriptionData({ transaction_id: 'txn_initial' }));

    await expect(handleVerifiedEvent(event, { db })).resolves.toMatchObject({ handled: true, applied: true });
    expect(await getSubscription(db, 'sub_monthly')).toEqual({
      subscription_id: 'sub_monthly',
      customer_id: 'ctm_buyer',
      status: 'active',
      price_id: PRICE_ID,
      product_id: PRODUCT_ID,
      scheduled_change_action: null,
      scheduled_change_at: null,
      currency_code: 'USD',
      created_at: T1,
      updated_at: T2,
    });
  });

  it('subscription.activated then a scheduled cancel keeps access while recording the pending change', async () => {
    const db = makeEnv().DB;
    await handleVerifiedEvent(await verify('subscription.created', subscriptionData()), { db });

    const activatedAt = '2026-06-02T12:00:00.000Z';
    await handleVerifiedEvent(
      await verify('subscription.activated', subscriptionData({ updated_at: activatedAt })),
      { db },
    );
    expect(await getSubscription(db, 'sub_monthly')).toMatchObject({ status: 'active', updated_at: activatedAt });

    const scheduledAt = '2026-06-03T09:00:00.000Z';
    await handleVerifiedEvent(
      await verify(
        'subscription.updated',
        subscriptionData({
          updated_at: scheduledAt,
          scheduled_change: { action: 'cancel', effective_at: '2026-06-10T00:00:00.000Z', resume_at: null },
        }),
      ),
      { db },
    );
    expect(await getSubscription(db, 'sub_monthly')).toMatchObject({
      status: 'active',
      scheduled_change_action: 'cancel',
      scheduled_change_at: '2026-06-10T00:00:00.000Z',
    });
  });

  it('subscription.canceled flips the status and clears the now-applied scheduled change', async () => {
    const db = makeEnv().DB;
    await handleVerifiedEvent(
      await verify(
        'subscription.updated',
        subscriptionData({
          scheduled_change: { action: 'cancel', effective_at: '2026-06-10T00:00:00.000Z', resume_at: null },
        }),
      ),
      { db },
    );

    const canceledAt = '2026-06-10T00:00:00.000Z';
    await handleVerifiedEvent(
      await verify('subscription.canceled', subscriptionData({ status: 'canceled', updated_at: canceledAt })),
      { db },
    );
    expect(await getSubscription(db, 'sub_monthly')).toMatchObject({
      status: 'canceled',
      scheduled_change_action: null,
      scheduled_change_at: null,
      updated_at: canceledAt,
    });
  });

  it('subscription events without items keep the previously mirrored price and product', async () => {
    const db = makeEnv().DB;
    await handleVerifiedEvent(await verify('subscription.created', subscriptionData()), { db });

    await handleVerifiedEvent(
      await verify('subscription.updated', subscriptionData({ items: [], updated_at: '2026-06-05T00:00:00.000Z' })),
      { db },
    );
    expect(await getSubscription(db, 'sub_monthly')).toMatchObject({ price_id: PRICE_ID, product_id: PRODUCT_ID });
  });

  it('transaction.completed mirrors the transaction with grand_total from details.totals', async () => {
    const db = makeEnv().DB;
    const event = await verify('transaction.completed', transactionData());

    await expect(handleVerifiedEvent(event, { db })).resolves.toMatchObject({ handled: true, applied: true });
    expect(await getTransaction(db, 'txn_purchase')).toEqual({
      transaction_id: 'txn_purchase',
      customer_id: 'ctm_buyer',
      status: 'completed',
      origin: 'web',
      grand_total: '1000',
      currency_code: 'USD',
      invoice_id: 'inv_0001',
      invoice_number: 'INV-1001',
      subscription_id: 'sub_monthly',
      created_at: T1,
      updated_at: T2,
    });
    // The customer is unknown so far: a key-only row keeps the FK satisfied until customer.created lands.
    expect(await getCustomer(db, 'ctm_buyer')).toEqual({
      customer_id: 'ctm_buyer',
      email: '',
      created_at: '',
      updated_at: '',
    });
  });

  it('a transaction without a customer is ignored, not stored', async () => {
    const db = makeEnv().DB;
    const event = await verify('transaction.completed', transactionData({ customer_id: null, subscription_id: null }));

    await expect(handleVerifiedEvent(event, { db })).resolves.toEqual({
      handled: false,
      reason: 'transaction_without_customer',
    });
    expect(await getTransaction(db, 'txn_purchase')).toBeNull();
  });

  it('customer.updated mirrors the email into a pre-existing placeholder row', async () => {
    const db = makeEnv().DB;
    await handleVerifiedEvent(await verify('transaction.completed', transactionData()), { db });

    await expect(
      handleVerifiedEvent(await verify('customer.updated', customerData(), 'evt_customer'), { db }),
    ).resolves.toMatchObject({ handled: true, applied: true });
    expect(await getCustomer(db, 'ctm_buyer')).toEqual({
      customer_id: 'ctm_buyer',
      email: 'buyer@example.com',
      created_at: T1,
      updated_at: T2,
    });
  });

  it('ignores events that carry no state we mirror (product.updated)', async () => {
    const db = makeEnv().DB;
    const event = await verify('product.updated', productData(), 'evt_product');

    await expect(handleVerifiedEvent(event, { db })).resolves.toEqual({
      handled: false,
      reason: 'unhandled_event_type',
    });
  });

  it('ignores event types the SDK does not know', async () => {
    const db = makeEnv().DB;
    const event = await verify('custom.foo', { id: 'x' }, 'evt_custom');

    await expect(handleVerifiedEvent(event, { db })).resolves.toEqual({
      handled: false,
      reason: 'unhandled_event_type',
    });
  });
});