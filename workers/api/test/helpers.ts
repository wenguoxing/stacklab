import { FakeD1 } from './fakeD1';
import type { Env } from '../src/types';

/** Fake live API key — the prefix is what getConfig cross-checks against PADDLE_ENV. */
export const LIVE_KEY = 'pdl_live_apikey_00000000000000000000000000000000';
/** Fake notification signing secret (never the API key). */
export const WEBHOOK_SECRET = 'whsec_fake_signing_secret_for_tests_only';

/** Environment with every variable set to a plausible production value. */
export function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: overrides.DB ?? new FakeD1(),
    PADDLE_ENV: 'production',
    PADDLE_API_KEY: LIVE_KEY,
    PADDLE_NOTIFICATION_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ALLOWED_ORIGIN: 'https://wenguoxing.github.io',
    ...overrides,
  };
}