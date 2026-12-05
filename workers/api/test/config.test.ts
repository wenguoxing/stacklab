import { describe, expect, it } from 'vitest';
import { ConfigError, getConfig, getPaddle, parseAllowedOrigins } from '../src/config';
import { LIVE_KEY, makeEnv } from './helpers';

function expectConfigError(fn: () => unknown, variable: string): ConfigError {
  let caught: unknown;
  try {
    fn();
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(ConfigError);
  const err = caught as ConfigError;
  expect(err.variable).toBe(variable);
  return err;
}

describe('getConfig — fail loud, no defaults', () => {
  it('rejects a missing PADDLE_ENV instead of silently defaulting', () => {
    expectConfigError(() => getConfig(makeEnv({ PADDLE_ENV: undefined })), 'PADDLE_ENV');
    expectConfigError(() => getConfig(makeEnv({ PADDLE_ENV: '  ' })), 'PADDLE_ENV');
  });

  it('rejects any value other than production / sandbox', () => {
    for (const value of ['live', 'PRODUCTION', 'prod', 'test']) {
      expectConfigError(() => getConfig(makeEnv({ PADDLE_ENV: value })), 'PADDLE_ENV');
    }
  });

  it('requires PADDLE_API_KEY', () => {
    expectConfigError(() => getConfig(makeEnv({ PADDLE_API_KEY: undefined })), 'PADDLE_API_KEY');
    expectConfigError(() => getConfig(makeEnv({ PADDLE_API_KEY: '   ' })), 'PADDLE_API_KEY');
  });

  it('requires PADDLE_NOTIFICATION_WEBHOOK_SECRET (signing secret, not the API key)', () => {
    expectConfigError(
      () => getConfig(makeEnv({ PADDLE_NOTIFICATION_WEBHOOK_SECRET: undefined })),
      'PADDLE_NOTIFICATION_WEBHOOK_SECRET',
    );
    expectConfigError(
      () => getConfig(makeEnv({ PADDLE_NOTIFICATION_WEBHOOK_SECRET: '' })),
      'PADDLE_NOTIFICATION_WEBHOOK_SECRET',
    );
  });

  it('returns the parsed config when everything is present', () => {
    expect(getConfig(makeEnv())).toEqual({
      environment: 'production',
      apiKey: LIVE_KEY,
      webhookSecret: 'whsec_fake_signing_secret_for_tests_only',
      allowedOrigins: ['https://wenguoxing.github.io'],
      pastDueGraceDays: 7,
    });
  });
});

describe('getConfig — API key / environment cross-check', () => {
  it('rejects a live key paired with PADDLE_ENV=sandbox and never echoes the key', () => {
    const err = expectConfigError(() => getConfig(makeEnv({ PADDLE_ENV: 'sandbox' })), 'PADDLE_API_KEY');
    expect(err.message).not.toContain(LIVE_KEY);
    expect(err.message).not.toContain('pdl_live_');
  });

  it('rejects sandbox / test keys paired with PADDLE_ENV=production', () => {
    for (const key of ['pdl_sandbox_apikey_abc', 'pdl_test_abc']) {
      const err = expectConfigError(() => getConfig(makeEnv({ PADDLE_API_KEY: key })), 'PADDLE_API_KEY');
      expect(err.message).not.toContain(key);
    }
  });

  it('accepts a sandbox key with PADDLE_ENV=sandbox', () => {
    const cfg = getConfig(
      makeEnv({ PADDLE_ENV: 'sandbox', PADDLE_API_KEY: 'pdl_sandbox_apikey_abc' }),
    );
    expect(cfg.environment).toBe('sandbox');
  });

  it('lets an unrecognised prefix through (Paddle may mint new key formats)', () => {
    expect(() => getConfig(makeEnv({ PADDLE_API_KEY: 'custom_key_format' }))).not.toThrow();
  });
});

describe('ALLOWED_ORIGIN', () => {
  it('empty → [] (no browser origin allowed; curl / same-origin still work)', () => {
    expect(getConfig(makeEnv({ ALLOWED_ORIGIN: undefined })).allowedOrigins).toEqual([]);
    expect(parseAllowedOrigins('')).toEqual([]);
    expect(parseAllowedOrigins(' , ')).toEqual([]);
  });

  it('accepts https origins: comma separated, trimmed, de-duplicated', () => {
    expect(parseAllowedOrigins('https://a.example, https://b.example ,https://a.example')).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it('accepts http://localhost and http://127.0.0.1 (any port) for local development', () => {
    expect(
      parseAllowedOrigins('http://localhost:5173,http://127.0.0.1:8788,http://localhost'),
    ).toEqual(['http://localhost:5173', 'http://127.0.0.1:8788', 'http://localhost']);
  });

  it('rejects anything that is not a bare allowed origin', () => {
    const bad = [
      'http://example.com',
      'https://example.com/',
      'https://example.com/path',
      'https://example.com?x=1',
      'https://example.com#frag',
      'ftp://example.com',
      'not a url',
      'http://evil.localhost',
      'http://localhost.example.com',
      'https://user@example.com',
      'https://a.example,http://b.example',
    ];
    for (const value of bad) {
      const err = expectConfigError(() => parseAllowedOrigins(value), 'ALLOWED_ORIGIN');
      expect(err.message).not.toContain('example.com');
    }
  });
});

describe('PAST_DUE_GRACE_DAYS', () => {
  it('defaults to 7 when unset or blank', () => {
    expect(getConfig(makeEnv({ PAST_DUE_GRACE_DAYS: undefined })).pastDueGraceDays).toBe(7);
    expect(getConfig(makeEnv({ PAST_DUE_GRACE_DAYS: '  ' })).pastDueGraceDays).toBe(7);
  });

  it('accepts integers from 0 to 90', () => {
    expect(getConfig(makeEnv({ PAST_DUE_GRACE_DAYS: '0' })).pastDueGraceDays).toBe(0);
    expect(getConfig(makeEnv({ PAST_DUE_GRACE_DAYS: '90' })).pastDueGraceDays).toBe(90);
    expect(getConfig(makeEnv({ PAST_DUE_GRACE_DAYS: ' 14 ' })).pastDueGraceDays).toBe(14);
  });

  it('rejects anything outside 0–90', () => {
    for (const value of ['91', '-1', 'abc', '7.5', '1e3', 'NaN']) {
      expectConfigError(() => getConfig(makeEnv({ PAST_DUE_GRACE_DAYS: value })), 'PAST_DUE_GRACE_DAYS');
    }
  });
});

describe('getPaddle', () => {
  it('returns the same client for the same config and a fresh one per config', () => {
    const a = getConfig(makeEnv());
    const b = getConfig(makeEnv());
    expect(getPaddle(a)).toBe(getPaddle(a));
    expect(getPaddle(a)).not.toBe(getPaddle(b));
  });
});