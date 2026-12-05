import { describe, expect, it } from 'vitest';
import { grantsPaidAccess } from '../src/access';

const DAY = 86_400_000;
const NOW = new Date('2026-06-15T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

describe('grantsPaidAccess — does this subscription status grant paid access right now?', () => {
  it('active and trialing always grant access, whatever updated_at says', () => {
    expect(grantsPaidAccess('active', '', NOW)).toBe(true);
    expect(grantsPaidAccess('trialing', 'not even a date', NOW)).toBe(true);
    expect(grantsPaidAccess('active', daysAgo(400), NOW)).toBe(true);
  });

  it('past_due keeps access through day 7 of the grace window and loses it on day 8', () => {
    expect(grantsPaidAccess('past_due', daysAgo(0), NOW)).toBe(true);
    expect(grantsPaidAccess('past_due', daysAgo(7), NOW)).toBe(true);
    expect(grantsPaidAccess('past_due', daysAgo(8), NOW)).toBe(false);
  });

  it('honours a custom grace window and treats 0 as "no grace"', () => {
    expect(grantsPaidAccess('past_due', daysAgo(8), NOW, 14)).toBe(true);
    expect(grantsPaidAccess('past_due', daysAgo(30), NOW, 14)).toBe(false);
    expect(grantsPaidAccess('past_due', daysAgo(0), NOW, 0)).toBe(false);
  });

  it('canceled, paused and anything unknown never grant access', () => {
    for (const status of ['canceled', 'paused', '', 'unknown', 'completed', undefined, null]) {
      expect(grantsPaidAccess(status, daysAgo(0), NOW)).toBe(false);
    }
  });

  it('a past_due subscription with an unparsable updated_at does not grant access', () => {
    for (const bad of ['', 'yesterday', 'not-a-date', null, undefined]) {
      expect(grantsPaidAccess('past_due', bad, NOW)).toBe(false);
    }
  });

  it('defaults to now and a 7-day grace', () => {
    expect(grantsPaidAccess('past_due', new Date().toISOString())).toBe(true);
    expect(grantsPaidAccess('active', '')).toBe(true);
  });
});