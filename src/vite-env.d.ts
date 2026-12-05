/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Deployed origin, no trailing slash. */
  readonly VITE_SITE_URL?: string;
  /** 'sandbox' | 'production' | '' */
  readonly VITE_PADDLE_ENV?: string;
  /** Public Paddle client token (test_… / live_…). */
  readonly VITE_PADDLE_CLIENT_TOKEN?: string;
  /** Paddle price id (pri_…). */
  readonly VITE_PADDLE_PRICE_ID?: string;
  /** First-party metrics endpoint; empty disables counting. */
  readonly VITE_METRICS_ENDPOINT?: string;
  /** Origin of the purchase-record API (Cloudflare Worker); empty disables server-backed restore and portal. */
  readonly VITE_API_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
