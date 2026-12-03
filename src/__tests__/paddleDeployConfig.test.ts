import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

function runDeployCheck(values: Record<string, string>) {
  return spawnSync(process.execPath, ['scripts/check-paddle-config.mjs'], {
    env: { ...process.env, ...values },
    encoding: 'utf8',
  });
}

describe('check-paddle-config deployment guard', () => {
  it('accepts a production build with a live client token', () => {
    const result = runDeployCheck({
      VITE_PADDLE_ENV: 'production',
      VITE_PADDLE_CLIENT_TOKEN: 'live_client',
      VITE_PADDLE_PRICE_ID: 'pri_live',
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it('rejects a production build without a client token', () => {
    const result = runDeployCheck({
      VITE_PADDLE_ENV: 'production',
      VITE_PADDLE_CLIENT_TOKEN: '',
      VITE_PADDLE_PRICE_ID: 'pri_live',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/VITE_PADDLE_CLIENT_TOKEN/);
  });

  it('rejects a production build with a sandbox token', () => {
    const result = runDeployCheck({
      VITE_PADDLE_ENV: 'production',
      VITE_PADDLE_CLIENT_TOKEN: 'test_client',
      VITE_PADDLE_PRICE_ID: 'pri_live',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/live client token/i);
  });

  it('rejects a missing environment before deployment', () => {
    const result = runDeployCheck({
      VITE_PADDLE_ENV: '',
      VITE_PADDLE_CLIENT_TOKEN: 'live_client',
      VITE_PADDLE_PRICE_ID: 'pri_live',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/VITE_PADDLE_ENV/);
  });
});
