/**
 * Pro licence — a tiny JSON record kept in localStorage only. No account: the
 * licence is the activation key, and the key is the customer's proof of purchase
 * (transaction id). Activation keys restore Pro offline. When VITE_API_ENDPOINT
 * is configured, a bare transaction id (txn_…) can instead be resolved against
 * the first-party purchase-record API — see src/lib/api.ts and
 * docs/zh/FULFILLMENT.md. See docs/zh/ROADMAP.md §5.
 */
export const PRO_KEY = 'stacklab.pro.v1';
export const KEY_PREFIX = 'STACKLAB-PRO-1-';

export interface ProLicense {
  /** Paddle transaction id — the proof of purchase shown on the receipt. */
  tx: string;
  customerId: string;
  email: string;
  /** Activation date, YYYY-MM-DD. */
  at: string;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isLicense(v: unknown): v is ProLicense {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as Record<string, unknown>).tx === 'string' &&
    ((v as Record<string, unknown>).tx as string).trim() !== ''
  );
}

/** localStorage is unavailable in some private modes and throws on access — never let that break the tool. */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Coerces unknown input into a clean licence; null when there is no transaction id. */
export function normalizeLicense(v: unknown): ProLicense | null {
  if (!isLicense(v)) return null;
  const o = v as unknown as Record<string, unknown>;
  return {
    tx: (o.tx as string).trim(),
    customerId: typeof o.customerId === 'string' ? o.customerId.trim() : '',
    email: typeof o.email === 'string' ? o.email.trim() : '',
    at: typeof o.at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.at) ? o.at : today(),
  };
}

/** Reads the stored licence. Never throws; returns null for anything unusable. */
export function getPro(): ProLicense | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(PRO_KEY);
    if (!raw) return null;
    return normalizeLicense(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function activatePro(l: ProLicense): boolean {
  const s = storage();
  if (!s) return false;
  const n = normalizeLicense(l);
  if (!n) return false;
  try {
    s.setItem(PRO_KEY, JSON.stringify(n));
    return true;
  } catch {
    return false;
  }
}

export function deactivatePro(): void {
  const s = storage();
  if (!s) return;
  try {
    s.removeItem(PRO_KEY);
  } catch {
    /* ignore */
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Encodes a licence as a shareable activation key. The same key restores Pro on
 * every machine the engineer uses — there is no server to talk to.
 */
export function encodeActivationKey(l: ProLicense): string {
  const n = normalizeLicense(l);
  if (!n) throw new Error('Cannot encode a licence without a transaction id.');
  return KEY_PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(n)));
}

/** Parses an activation key typed or pasted by the user. Throws a user-facing message when malformed. */
export function parseActivationKey(key: string): ProLicense {
  const k = key.trim();
  const invalid = () => new Error('That activation key is not valid.');
  if (!k.startsWith(KEY_PREFIX)) throw invalid();
  const body = k.slice(KEY_PREFIX.length);
  if (!body || !/^[A-Za-z0-9_-]+$/.test(body)) throw invalid();
  let l: ProLicense | null = null;
  try {
    l = normalizeLicense(JSON.parse(new TextDecoder().decode(fromBase64Url(body))));
  } catch {
    throw invalid();
  }
  if (!l) throw invalid();
  return l;
}
