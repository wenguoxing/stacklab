import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { getPaddleConfig } from '../lib/paddleConfig';
import { buildCheckoutOptions } from '../lib/paddle';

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

describe('getPaddleConfig', () => {
  it('accepts a live production configuration', () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_token');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    expect(getPaddleConfig()).toEqual({
      environment: 'production',
      token: 'live_token',
      priceId: 'pri_live',
    });
  });

  it('accepts a sandbox configuration with a test token', () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'sandbox');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'test_token');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_test');

    expect(getPaddleConfig()).toEqual({
      environment: 'sandbox',
      token: 'test_token',
      priceId: 'pri_test',
    });
  });

  it('rejects a production token that is not live', () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'test_token');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    expect(() => getPaddleConfig()).toThrow(/live client token/i);
  });

  it('rejects a missing environment instead of defaulting', () => {
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_token');
    vi.stubEnv('VITE_PADDLE_PRICE_ID', 'pri_live');

    expect(() => getPaddleConfig()).toThrow(/VITE_PADDLE_ENV/i);
  });

  it('rejects a missing price id', () => {
    vi.stubEnv('VITE_PADDLE_ENV', 'production');
    vi.stubEnv('VITE_PADDLE_CLIENT_TOKEN', 'live_token');

    expect(() => getPaddleConfig()).toThrow(/VITE_PADDLE_PRICE_ID/i);
  });
});

describe('buildCheckoutOptions', () => {
  it('opens the exact one-time price as a one-page overlay', () => {
    const config = {
      environment: 'production' as const,
      token: 'live_token',
      priceId: 'pri_live',
    };

    expect(buildCheckoutOptions(config, 'https://example.com/welcome/')).toEqual({
      items: [{ priceId: 'pri_live', quantity: 1 }],
      settings: {
        displayMode: 'overlay',
        variant: 'one-page',
        theme: 'light',
        locale: 'en',
        successUrl: 'https://example.com/welcome/',
      },
    });
  });
});
