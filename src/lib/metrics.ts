/**
 * Anonymous, first-party usage counter (docs/zh/METRICS.md §5, option B).
 * Sends nothing but the event name — no ids, no dimensions, no referrer — and
 * only when VITE_METRICS_ENDPOINT points at our own Cloudflare Worker.
 * Never throws and never blocks the UI.
 */
export type MetricEvent = 'print' | 'pro_click' | 'pro_checkout' | 'pro_activated';

const NAME_OK = /^[a-z_]{1,32}$/;

export function track(event: MetricEvent): void {
  try {
    const url = (import.meta.env.VITE_METRICS_ENDPOINT ?? '').trim();
    if (!/^https?:\/\//i.test(url) || !NAME_OK.test(event)) return;
    const body = JSON.stringify({ event });
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      if (navigator.sendBeacon(url, body)) return; // text/plain body → no CORS preflight
    }
    void fetch(url, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {
      /* offline / blocked — fine */
    });
  } catch {
    /* metrics must never break the tool */
  }
}
