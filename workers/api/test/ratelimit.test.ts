import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_BUCKETS, rateLimit, resetRateLimiter } from '../src/ratelimit';

const MINUTE = 60_000;
const T0 = 1_700_000_000_000;

describe('rateLimit (fixed window, isolate memory)', () => {
  beforeEach(() => resetRateLimiter());

  it('allows exactly `limit` calls per window and refuses the next one with Retry-After', () => {
    expect(rateLimit('k', 2, T0, MINUTE)).toEqual({ ok: true, retryAfter: 0 });
    expect(rateLimit('k', 2, T0 + 1, MINUTE)).toEqual({ ok: true, retryAfter: 0 });
    expect(rateLimit('k', 2, T0 + 2, MINUTE)).toEqual({ ok: false, retryAfter: 60 });
    // Still refused later in the same window, with the remaining time shrinking.
    expect(rateLimit('k', 2, T0 + 30_000, MINUTE)).toEqual({ ok: false, retryAfter: 30 });
  });

  it('recovers once the window has elapsed', () => {
    rateLimit('k', 1, T0, MINUTE);
    expect(rateLimit('k', 1, T0 + MINUTE - 1, MINUTE).ok).toBe(false);
    expect(rateLimit('k', 1, T0 + MINUTE, MINUTE)).toEqual({ ok: true, retryAfter: 0 });
  });

  it('counts keys independently and honours a custom window', () => {
    expect(rateLimit('a', 1, T0, 10_000).ok).toBe(true);
    expect(rateLimit('b', 1, T0, 10_000).ok).toBe(true);
    expect(rateLimit('a', 1, T0 + 1, 10_000)).toEqual({ ok: false, retryAfter: 10 });
    expect(rateLimit('a', 1, T0 + 10_000, 10_000).ok).toBe(true);
  });

  it('resetRateLimiter forgets every bucket', () => {
    expect(rateLimit('k', 1, T0, MINUTE).ok).toBe(true);
    expect(rateLimit('k', 1, T0 + 1, MINUTE).ok).toBe(false);
    resetRateLimiter();
    expect(rateLimit('k', 1, T0 + 1, MINUTE).ok).toBe(true);
  });

  it('never reports a Retry-After below one second', () => {
    rateLimit('k', 1, T0, 1000);
    expect(rateLimit('k', 1, T0 + 999, 1000).retryAfter).toBe(1);
  });

  it('forgets the oldest bucket once the map is full (memory stays bounded)', () => {
    for (let i = 0; i < MAX_BUCKETS; i++) expect(rateLimit(`k${i}`, 1, T0, MINUTE).ok).toBe(true);
    expect(rateLimit('k10000', 1, T0 + 1, MINUTE).ok).toBe(true); // evicts k0 (oldest)
    expect(rateLimit('k1', 1, T0 + 1, MINUTE).ok).toBe(false); // still tracked → refused
    expect(rateLimit('k0', 1, T0 + 1, MINUTE)).toEqual({ ok: true, retryAfter: 0 }); // forgotten → fresh window
  });
});