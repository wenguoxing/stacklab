import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { isPaddleConfigured, licenseFromEvent, type PaddleCheckoutEvent } from '../lib/paddle';

const ev = (data: unknown): PaddleCheckoutEvent => ({ name: 'checkout.completed', data });

beforeEach(() => {
  // Vite loads .env.local before tests. Clear the Paddle variables so local
  // credentials cannot make these unit tests environment-dependent.
  vi.stubEnv('VITE_PADDLE_ENV', '');
  vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', '');
  vi.stubEnv('VITE_PADDLE_PRICE_ID', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('licenseFromEvent', () => {
  it('reads the documented shape: data.transaction_id + data.customer.{id,email}', () => {
    const l = licenseFromEvent(ev({ transaction_id: 'txn_1', status: 'completed', customer: { id: 'ctm_1', email: 'a@b.co' } }));
    expect(l).toEqual({ tx: 'txn_1', customerId: 'ctm_1', email: 'a@b.co', at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it('accepts snake_case flat fields on the root', () => {
    const l = licenseFromEvent(ev({ transaction_id: 'txn_2', customer_id: 'ctm_2', customer_email: 'c@d.co' }));
    expect(l).toMatchObject({ tx: 'txn_2', customerId: 'ctm_2', email: 'c@d.co' });
  });

  it('accepts camelCase flat fields on the root', () => {
    const l = licenseFromEvent(ev({ transactionId: 'txn_3', customerId: 'ctm_3', customerEmail: 'e@f.co' }));
    expect(l).toMatchObject({ tx: 'txn_3', customerId: 'ctm_3', email: 'e@f.co' });
  });

  it('walks nested payloads (data.transaction.id, items[].transaction_id)', () => {
    const nested = licenseFromEvent(ev({ transaction: { id: 'txn_4', customer: { id: 'ctm_4', email: 'g@h.co' } } }));
    expect(nested).toMatchObject({ tx: 'txn_4', customerId: 'ctm_4', email: 'g@h.co' });
    const deep = licenseFromEvent(ev({ data: { transaction: { id: 'txn_5' }, customer: { email: 'i@j.co' } } }));
    expect(deep).toMatchObject({ tx: 'txn_5', email: 'i@j.co' });
  });

  it('falls back to a root id only when the root is not itself a customer record', () => {
    expect(licenseFromEvent(ev({ id: 'txn_6' }))?.tx).toBe('txn_6');
    // a customer-looking object must never be mistaken for the transaction
    expect(licenseFromEvent(ev({ id: 'ctm_7', email: 'k@l.co' }))).toBeNull();
  });

  it('returns null when no transaction id can be found', () => {
    expect(licenseFromEvent(null)).toBeNull();
    expect(licenseFromEvent(undefined)).toBeNull();
    expect(licenseFromEvent({ name: 'checkout.completed' })).toBeNull();
    expect(licenseFromEvent(ev(null))).toBeNull();
    expect(licenseFromEvent(ev('string'))).toBeNull();
    expect(licenseFromEvent(ev([1, 2]))).toBeNull();
    expect(licenseFromEvent(ev({ customer: { id: 'ctm_8', email: 'm@n.co' } }))).toBeNull();
    expect(licenseFromEvent(ev({ transaction_id: '', customer_id: 'ctm_9' }))).toBeNull();
  });

  it('leaves customer fields empty rather than inventing them', () => {
    expect(licenseFromEvent(ev({ transaction_id: 'txn_10' }))).toEqual({ tx: 'txn_10', customerId: '', email: '', at: expect.any(String) });
  });
});

describe('isPaddleConfigured', () => {
  it('is false by default (nothing configured)', () => {
    expect(isPaddleConfigured()).toBe(false);
  });

  it('requires env + token + price together', () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'sandbox');
    expect(isPaddleConfigured()).toBe(false);
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'test_abc');
    expect(isPaddleConfigured()).toBe(false);
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_abc');
    expect(isPaddleConfigured()).toBe(true);
    vi.stubEnv('VITE_PADDLE_ENV', 'live'); // not a known environment
    expect(isPaddleConfigured()).toBe(false);
    vi.stubEnv('VITE_PADDLE_ENV', ' production ');
    expect(isPaddleConfigured()).toBe(false); // production needs a live_ token
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_abc');
    expect(isPaddleConfigured()).toBe(true);
  });
});
