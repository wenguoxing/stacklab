import { initializePaddle, type CheckoutOpenOptions, type Paddle, type PaddleEventData } from '@paddle/paddle-js';
import { getPaddleConfig, type PaddleConfig } from './paddleConfig';
import { today, type ProLicense } from './pro';
import { SITE_URL } from './site';

export interface PaddleCheckoutEvent {
  name: string;
  data?: unknown;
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
  via: string;
}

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

export function licenseFromEvent(e: PaddleCheckoutEvent | null | undefined): ProLicense | null {
  const data = e?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const root = data as Rec;
  const nodes = walk(root);
  const customerLike = (o: Rec) => 'email' in o || 'customer_email' in o;
  const nested = (o: Rec | null, k: string): Rec | null =>
    o && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? (o[k] as Rec) : null;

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

export function isPaddleConfigured(): boolean {
  try {
    getPaddleConfig();
    return true;
  } catch {
    return false;
  }
}

export function buildCheckoutOptions(config: PaddleConfig, successUrl: string): CheckoutOpenOptions {
  return {
    items: [{ priceId: config.priceId, quantity: 1 }],
    settings: {
      displayMode: 'overlay',
      variant: 'one-page',
      theme: 'light',
      locale: 'en',
      successUrl,
    },
  };
}

let paddlePromise: Promise<Paddle> | null = null;
let currentHandler: ((e: PaddleEventData) => void) | undefined;

function initializationError(message: string): Error {
  const err = new Error(`${message} Refresh this page and try again.`);
  err.name = 'PaddleInitializationError';
  return err;
}

function ensurePaddle(config: PaddleConfig): Promise<Paddle> {
  if (!paddlePromise) {
    paddlePromise = initializePaddle({
      environment: config.environment,
      token: config.token,
      eventCallback: (e) => currentHandler?.(e),
    }).then((p) => {
      if (!p || !p.Initialized) throw initializationError('Paddle checkout did not initialize.');
      return p;
    }).catch((err: unknown) => {
      if (err instanceof Error && err.name === 'PaddleInitializationError') throw err;
      throw initializationError('Paddle checkout could not load.');
    });
  }
  return paddlePromise;
}

export interface CheckoutHandlers {
  onCompleted(l: ProLicense): void;
  onClosed?(): void;
  onError(message: string): void;
}

export function openCheckout(h: CheckoutHandlers): Promise<void> {
  let config: PaddleConfig;
  try {
    config = getPaddleConfig();
  } catch (err) {
    h.onError(err instanceof Error ? err.message : 'Checkout is not configured.');
    return Promise.resolve();
  }

  currentHandler = (e: PaddleEventData) => {
    const event = e as unknown as PaddleCheckoutEvent;
    if (event.name === 'checkout.completed') {
      const l = licenseFromEvent(event);
      if (l) h.onCompleted(l);
      else h.onError('Payment received, but the transaction id could not be read. Forward your Paddle receipt to support and we will send your key.');
    } else if (event.name === 'checkout.closed') {
      h.onClosed?.();
    } else if (event.name === 'checkout.error' || event.name === 'checkout.failed') {
      h.onError('The checkout could not be completed. Nothing was charged — please try again.');
    }
  };

  const successUrl = `${SITE_URL}/welcome/`;
  return ensurePaddle(config)
    .then((paddle) => {
      paddle.Checkout.open(buildCheckoutOptions(config, successUrl));
    })
    .catch((err: unknown) => {
      h.onError(err instanceof Error ? err.message : 'Could not open the Paddle checkout.');
    });
}
