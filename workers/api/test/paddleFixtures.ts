import { createHmac } from 'node:crypto';
import type { PaddleEvent } from '../src/types';
import { getConfig, getPaddle } from '../src/config';
import { makeEnv, WEBHOOK_SECRET } from './helpers';

export const T1 = '2026-06-01T10:00:00.000Z';
export const T2 = '2026-06-02T10:00:00.000Z';
export const PRICE_ID = 'pri_01m8wywd2b5wrren3x5d6z7kpa';
export const PRODUCT_ID = 'pro_01m8wxfv9n2jd288qzve07xc7m';

/** `paddle-signature: ts=<unix seconds>;h1=<hmac-sha256(ts + ':' + body)>` — the SDK allows ±5 s. */
export function sign(body: string, ts = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET): string {
  const h1 = createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex');
  return `ts=${ts};h1=${h1}`;
}

export function webhookBody(eventType: string, data: unknown, eventId = 'evt_test'): string {
  return JSON.stringify({ event_id: eventId, event_type: eventType, occurred_at: T2, data });
}

/** Raw Paddle delivery as the Worker will see it (POST + paddle-signature header). */
export interface WebhookRequestOptions {
  /** Sign with another secret (wrong-secret tests). */
  secret?: string;
  /** Leave the paddle-signature header out entirely. */
  unsigned?: boolean;
  /** Extra request headers, e.g. `cf-connecting-ip` for the rate-limit tests. */
  headers?: Record<string, string>;
}

export function webhookRequest(eventType: string, data: unknown, options: WebhookRequestOptions = {}): Request {
  const body = webhookBody(eventType, data);
  const headers: Record<string, string> = { 'content-type': 'application/json', ...options.headers };
  if (!options.unsigned) headers['paddle-signature'] = sign(body, undefined, options.secret);
  return new Request('https://api.stacklab.example/webhooks/paddle', { method: 'POST', headers, body });
}

export function jsonRequest(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`https://api.stacklab.example${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** Run a raw delivery through the REAL SDK verifier (used where a test needs the parsed event itself). */
export async function verify(eventType: string, data: unknown): Promise<PaddleEvent> {
  const body = webhookBody(eventType, data);
  const paddle = getPaddle(getConfig(makeEnv()));
  return paddle.webhooks.unmarshal(body, WEBHOOK_SECRET, sign(body));
}

export const item = (over: Record<string, unknown> = {}) => ({
  status: 'active',
  quantity: 1,
  recurring: true,
  created_at: T1,
  updated_at: T2,
  price: { id: PRICE_ID, product_id: PRODUCT_ID, description: 'StackLab Pro', tax_mode: 'external' },
  product: { id: PRODUCT_ID, name: 'StackLab Pro', status: 'active', created_at: T1, updated_at: T2 },
  ...over,
});

export const subscriptionData = (over: Record<string, unknown> = {}) => ({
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

export const transactionData = (over: Record<string, unknown> = {}) => ({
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
  // The SDK's TransactionNotification constructor maps over items / payments and
  // tax_rates_used / line_items unconditionally — these MUST be present in the raw payload.
  items: [],
  payments: [],
  checkout: null,
  created_at: T1,
  updated_at: T2,
  ...over,
});

export const customerData = (over: Record<string, unknown> = {}) => ({
  id: 'ctm_buyer',
  status: 'active',
  email: 'buyer@example.com',
  name: '',
  marketing_consent: false,
  locale: 'en',
  created_at: T1,
  updated_at: T2,
  ...over,
});

export const productData = () => ({
  id: PRODUCT_ID,
  name: 'StackLab Pro',
  status: 'active',
  description: 'Pro',
  tax_category: 'standard',
  type: 'standard',
  image_url: '',
  custom_data: {},
  created_at: T1,
  updated_at: T2,
});