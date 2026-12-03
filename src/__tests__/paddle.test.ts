import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import type { Paddle } from '@paddle/paddle-js';
import { licenseFromEvent, type PaddleCheckoutEvent } from '../lib/paddle';

const paddleMocks = vi.hoisted(() => ({
  initializePaddle: vi.fn(),
}));

vi.mock('@paddle/paddle-js', () => ({
  initializePaddle: paddleMocks.initializePaddle,
}));

const ev = (data: unknown): PaddleCheckoutEvent => ({ name: 'checkout.completed', data });

beforeEach(() => {
  // Vite loads .env.local before tests. Clear the Paddle variables so local
  // credentials cannot make these unit tests environment-dependent.
  vi.stubEnv('VITE_PADDLE_ENV', '');
  vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', '');
  vi.stubEnv('VITE_PADDLE_PRICE_ID', '');
  vi.resetModules();
  paddleMocks.initializePaddle.mockReset();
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

describe('openCheckout', () => {
  it('initializes Paddle and opens the exact configured one-time price', async () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_client');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    const open = vi.fn();
    paddleMocks.initializePaddle.mockResolvedValue({ Initialized: true, Checkout: { open } } as unknown as Paddle);
    const { openCheckout } = await import('../lib/paddle');

    await openCheckout({ onCompleted: vi.fn(), onError: vi.fn() });

    expect(paddleMocks.initializePaddle).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'production',
        token: 'live_client',
        eventCallback: expect.any(Function),
      }),
    );
    expect(open).toHaveBeenCalledWith({
      items: [{ priceId: 'pri_live', quantity: 1 }],
      settings: expect.objectContaining({
        displayMode: 'overlay',
        variant: 'one-page',
        successUrl: expect.stringMatching(/\/welcome\/$/),
      }),
    });
  });

  it('routes checkout.completed through the license parser', async () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_client');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    paddleMocks.initializePaddle.mockResolvedValue({
      Initialized: true,
      Checkout: { open: vi.fn() },
    } as unknown as Paddle);
    const { openCheckout } = await import('../lib/paddle');
    const onCompleted = vi.fn();
    await openCheckout({ onCompleted, onError: vi.fn() });

    const { eventCallback } = paddleMocks.initializePaddle.mock.calls[0][0] as { eventCallback: (e: unknown) => void };
    eventCallback({ name: 'checkout.completed', data: { transaction_id: 'txn_1', customer: { id: 'ctm_1' } } });

    expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ tx: 'txn_1', customerId: 'ctm_1' }));
  });

  it('reports a load failure and tells the visitor to refresh instead of opening checkout', async () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_client');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    const open = vi.fn();
    paddleMocks.initializePaddle.mockResolvedValue({ Initialized: false, Checkout: { open } } as unknown as Paddle);
    const { openCheckout } = await import('../lib/paddle');
    const onError = vi.fn();

    await openCheckout({ onCompleted: vi.fn(), onError });

    expect(open).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/refresh/i));
  });

  it('reports a CDN rejection and tells the visitor to refresh', async () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_client');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    paddleMocks.initializePaddle.mockRejectedValue(new Error('Paddle script failed to load'));
    const { openCheckout } = await import('../lib/paddle');
    const onError = vi.fn();

    await openCheckout({ onCompleted: vi.fn(), onError });

    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/refresh/i));
  });
});
