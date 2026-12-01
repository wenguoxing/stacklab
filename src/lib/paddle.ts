import { today, type ProLicense } from './pro';

/**
 * Thin wrapper around the Paddle Billing JS SDK (window.Paddle, loaded on
 * demand from cdn.paddle.com). Only the public client token lives in the
 * bundle; the secret key is used by the webhook worker only (docs/zh/METRICS.md).
 */
export interface PaddleCheckoutEvent {
  name: string;
  data?: unknown;
}

export interface PaddleSdk {
  Environment: { set(env: 'sandbox' | 'production'): void };
  Initialize(opts: { token: string }): void;
  Checkout: { open(opts: Record<string, unknown>): void };
}

declare global {
  interface Window {
    Paddle?: PaddleSdk;
  }
}

const CDN = 'https://cdn.paddle.com/paddle/v2/paddle.js';
const LOAD_TIMEOUT_MS = 15_000;

/** Reads the env at call time so tests (and HMR) can stub it. */
export function isPaddleConfigured(): boolean {
  const env = (import.meta.env.VITE_PADDLE_ENV ?? '').trim();
  const token = (import.meta.env.VITE_PADDLE_CLIENT_TOKEN ?? '').trim();
  const price = (import.meta.env.VITE_PADDLE_PRICE_ID ?? '').trim();
  return (env === 'sandbox' || env === 'production') && token !== '' && price !== '';
}

let loading: Promise<PaddleSdk> | null = null;
let initialized = false;

/** Injects the Paddle script once and resolves with the SDK. */
export function loadPaddle(): Promise<PaddleSdk> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Checkout is only available in the browser.'));
  }
  if (window.Paddle) return Promise.resolve(window.Paddle);
  if (loading) return loading;
  loading = new Promise<PaddleSdk>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CDN;
    script.async = true;
    script.onerror = () => {
      loading = null;
      reject(new Error('Could not load the Paddle checkout. Check your connection and try again.'));
    };
    document.head.appendChild(script);
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    const poll = () => {
      if (window.Paddle) {
        resolve(window.Paddle);
        return;
      }
      if (Date.now() > deadline) {
        loading = null;
        reject(new Error('The Paddle checkout did not load in time. Please try again.'));
        return;
      }
      window.setTimeout(poll, 50);
    };
    poll();
  });
  return loading;
}

type Rec = Record<string, unknown>;
const TX_KEYS = ['transaction_id', 'transactionId', 'txn_id'];
const CUSTOMER_KEYS = ['customer_id', 'customerId'];
const EMAIL_KEYS = ['customer_email', 'customerEmail', 'email'];

function pick(o: Rec, keys: string[]): string {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
}

interface Walked {
  o: Rec;
  /** Property name the node was reached through (array items inherit the array's key). */
  via: string;
}

/** Breadth-first walk (depth ≤ 4, ≤ 400 nodes) over the event payload, root first. */
function walk(root: Rec): Walked[] {
  const seen = new Set<Rec>([root]);
  const out: Walked[] = [];
  const queue: Array<[Rec, number, string]> = [[root, 0, '']];
  while (queue.length && out.length < 400) {
    const [o, depth, via] = queue.shift()!;
    out.push({ o, via });
    if (depth >= 4) continue;
    for (const [k, v] of Object.entries(o)) {
      if (!v || typeof v !== 'object') continue;
      const children = Array.isArray(v) ? (v as unknown[]) : [v];
      for (const c of children) {
        if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
        const r = c as Rec;
        if (!seen.has(r)) {
          seen.add(r);
          queue.push([r, depth + 1, k]);
        }
      }
    }
  }
  return out;
}

/**
 * Pulls {tx, customerId, email} out of a `checkout.completed` event. Paddle
 * documents `data.transaction_id` and `data.customer.{id,email}`; the fallbacks
 * tolerate the camelCase / nested shapes the SDK has used over time. Returns
 * null when no transaction id can be found.
 */
export function licenseFromEvent(e: PaddleCheckoutEvent | null | undefined): ProLicense | null {
  const data = e?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const root = data as Rec;
  const nodes = walk(root);
  const customerLike = (o: Rec) => 'email' in o || 'customer_email' in o;
  const nested = (o: Rec | null, k: string): Rec | null =>
    o && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? (o[k] as Rec) : null;

  // Transaction id, most explicit first: a documented *_id field on the root,
  // then an id on a root-level `transaction` object, then a bare root id (only
  // when the root is not itself a customer record). Deeper down, accept an
  // explicit transaction_id anywhere, or a bare `id` only on a node reached
  // through a `transaction` key — items and addresses carry ids too.
  const txNode = nested(root, 'transaction');
  let tx = pick(root, TX_KEYS);
  if (!tx && txNode) tx = pick(txNode, ['id', ...TX_KEYS]);
  if (!tx && !customerLike(root)) tx = pick(root, ['id']);
  if (!tx) {
    for (const { o, via } of nodes) {
      if (customerLike(o)) continue;
      const t = pick(o, TX_KEYS) || (/^transaction$/i.test(via) ? pick(o, ['id']) : '');
      if (t) {
        tx = t;
        break;
      }
    }
  }
  if (!tx) return null;

  // Customer: documented `data.customer.{id,email}`; then the same object
  // nested next to the transaction; then the first email-bearing node.
  const customer = nested(root, 'customer') ?? nested(txNode, 'customer');
  const walked = customer ? null : nodes.find(({ o }) => customerLike(o))?.o ?? null;
  const c = customer ?? walked ?? {};
  return {
    tx,
    customerId: pick(root, CUSTOMER_KEYS) || pick(c, ['id']),
    email: pick(root, EMAIL_KEYS) || pick(c, ['email']),
    at: today(),
  };
}

export interface CheckoutHandlers {
  onCompleted(l: ProLicense): void;
  onClosed?(): void;
  onError(message: string): void;
}

/**
 * Opens the Paddle overlay checkout for the single Pro price. Nothing is charged
 * here; Paddle handles payment and calls back with `checkout.completed`.
 */
export function openCheckout(h: CheckoutHandlers): Promise<void> {
  if (!isPaddleConfigured()) {
    h.onError('Checkout is not configured yet in this build.');
    return Promise.resolve();
  }
  const env = (import.meta.env.VITE_PADDLE_ENV ?? '').trim() as 'sandbox' | 'production';
  const token = (import.meta.env.VITE_PADDLE_CLIENT_TOKEN ?? '').trim();
  const priceId = (import.meta.env.VITE_PADDLE_PRICE_ID ?? '').trim();
  return loadPaddle()
    .then((sdk) => {
      if (!initialized) {
        sdk.Environment.set(env);
        sdk.Initialize({ token });
        initialized = true;
      }
      sdk.Checkout.open({
        items: [{ priceId, quantity: 1 }],
        settings: { displayMode: 'overlay', theme: 'light', locale: 'en' },
        eventCallback: (e: PaddleCheckoutEvent) => {
          if (e.name === 'checkout.completed') {
            const l = licenseFromEvent(e);
            if (l) h.onCompleted(l);
            else h.onError('Payment received, but the transaction id could not be read. Forward your Paddle receipt to support and we will send your key.');
          } else if (e.name === 'checkout.closed') {
            h.onClosed?.();
          } else if (e.name === 'checkout.error' || e.name === 'checkout.failed') {
            h.onError('The checkout could not be completed. Nothing was charged — please try again.');
          }
        },
      });
    })
    .catch((err: unknown) => {
      h.onError(err instanceof Error ? err.message : 'Could not open the Paddle checkout.');
    });
}
