import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  KEY_PREFIX,
  PRO_KEY,
  activatePro,
  deactivatePro,
  encodeActivationKey,
  getPro,
  isLicense,
  normalizeLicense,
  parseActivationKey,
  type ProLicense,
} from '../lib/pro';

const LICENCE: ProLicense = { tx: 'txn_01ABC', customerId: 'ctm_9', email: 'peng@example.com', at: '2026-11-30' };

/** Minimal Storage built on a Map — what the browser gives us, minus the quota theatre. */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  } as Storage;
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('activatePro / getPro / deactivatePro', () => {
  it('stores, reads back and removes a licence', () => {
    expect(getPro()).toBeNull();
    expect(activatePro(LICENCE)).toBe(true);
    expect(getPro()).toEqual(LICENCE);
    deactivatePro();
    expect(getPro()).toBeNull();
  });

  it('normalises on write (trims, fills the date) and ignores junk on read', () => {
    activatePro({ ...LICENCE, tx: '  txn_x  ', customerId: ' c1 ', email: undefined as unknown as string, at: 'garbage' });
    const stored = getPro()!;
    expect(stored.tx).toBe('txn_x');
    expect(stored.customerId).toBe('c1');
    expect(stored.email).toBe('');
    expect(stored.at).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    localStorage.setItem(PRO_KEY, '{broken json');
    expect(getPro()).toBeNull();
    localStorage.setItem(PRO_KEY, JSON.stringify({ customerId: 'no tx' }));
    expect(getPro()).toBeNull();
  });

  it('returns false and never throws when storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(activatePro(LICENCE)).toBe(false);
    expect(getPro()).toBeNull();
    expect(() => deactivatePro()).not.toThrow();
  });

  it('survives a storage that throws on access (private mode)', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    });
    expect(activatePro(LICENCE)).toBe(false);
    expect(getPro()).toBeNull();
    expect(() => deactivatePro()).not.toThrow();
  });
});

describe('isLicense / normalizeLicense', () => {
  it('requires a non-empty string transaction id', () => {
    expect(isLicense(LICENCE)).toBe(true);
    expect(isLicense({ ...LICENCE, tx: '   ' })).toBe(false);
    expect(isLicense({ tx: 123 })).toBe(false);
    expect(isLicense(null)).toBe(false);
    expect(isLicense('txn')).toBe(false);
  });

  it('coerces unknown input into a clean record or null', () => {
    expect(normalizeLicense({ tx: 't', customerId: 5, email: null, at: '2026-01-02' })).toEqual({
      tx: 't',
      customerId: '',
      email: '',
      at: '2026-01-02',
    });
    expect(normalizeLicense({})).toBeNull();
  });
});

describe('activation key round-trip', () => {
  it('encodes with the versioned prefix and parses back to the same licence', () => {
    const key = encodeActivationKey(LICENCE);
    expect(key.startsWith(KEY_PREFIX)).toBe(true);
    expect(key.slice(KEY_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]+$/); // URL-safe, pasteable
    expect(parseActivationKey(key)).toEqual(LICENCE);
  });

  it('tolerates surrounding whitespace and pasted newlines', () => {
    const key = encodeActivationKey(LICENCE);
    expect(parseActivationKey(`  ${key}\n`)).toEqual(LICENCE);
  });

  it('rejects malformed keys with a user-facing message', () => {
    const bad = (k: string) => expect(() => parseActivationKey(k)).toThrow(/not valid/);
    bad('');
    bad('STACKLAB-PRO-1-');
    bad('STACKLAB-PRO-2-abc');
    bad('STACKLAB-PRO-1-not base64!!');
    // valid base64url, but not a licence
    bad(KEY_PREFIX + Buffer.from('hello').toString('base64url'));
    bad(KEY_PREFIX + Buffer.from(JSON.stringify({ tx: '' })).toString('base64url'));
    bad(KEY_PREFIX + Buffer.from(JSON.stringify({ tx: 42 })).toString('base64url'));
  });

  it('refuses to encode a licence without a transaction id', () => {
    expect(() => encodeActivationKey({ ...LICENCE, tx: '' })).toThrow(/transaction id/);
  });

  it('is byte-compatible with the Node re-issue tool (Buffer base64url of the same JSON)', () => {
    // scripts/make-key.mjs emits exactly this; the browser must accept it.
    const fromNode = KEY_PREFIX + Buffer.from(JSON.stringify(LICENCE), 'utf8').toString('base64url');
    expect(parseActivationKey(fromNode)).toEqual(LICENCE);
    // ...and the browser key must decode to the same JSON in Node
    const fromBrowser = encodeActivationKey(LICENCE).slice(KEY_PREFIX.length);
    expect(JSON.parse(Buffer.from(fromBrowser, 'base64url').toString('utf8'))).toEqual(LICENCE);
  });

  it('handles non-ASCII emails through the UTF-8 round trip', () => {
    const l: ProLicense = { ...LICENCE, email: '用户@例子.中国' };
    expect(parseActivationKey(encodeActivationKey(l))).toEqual(l);
  });
});