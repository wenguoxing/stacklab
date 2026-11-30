import { describe, it, expect, afterEach, vi } from 'vitest';
import { track } from '../lib/metrics';

const URL_ = 'https://counter.example.workers.dev/track';

function stubBrowser(beacon: ReturnType<typeof vi.fn> | undefined) {
  vi.stubGlobal('navigator', beacon ? { sendBeacon: beacon } : {});
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('track', () => {
  it('sends nothing when no endpoint is configured', () => {
    const beacon = vi.fn(() => true);
    stubBrowser(beacon);
    track('print');
    expect(beacon).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends nothing for a non-http endpoint', () => {
    const beacon = vi.fn(() => true);
    stubBrowser(beacon);
    vi.stubEnv('VITE_METRICS_ENDPOINT', 'javascript:alert(1)');
    track('print');
    expect(beacon).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('prefers sendBeacon and skips fetch when the beacon is queued', () => {
    const beacon = vi.fn(() => true);
    stubBrowser(beacon);
    vi.stubEnv('VITE_METRICS_ENDPOINT', URL_);
    track('pro_checkout');
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon).toHaveBeenCalledWith(URL_, JSON.stringify({ event: 'pro_checkout' }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('falls back to a keepalive, no-cors fetch when sendBeacon is unavailable or refuses', () => {
    const beacon = vi.fn(() => false);
    stubBrowser(beacon);
    vi.stubEnv('VITE_METRICS_ENDPOINT', URL_);
    track('print');
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(URL_, { method: 'POST', body: JSON.stringify({ event: 'print' }), keepalive: true, mode: 'no-cors' });

    vi.clearAllMocks();
    stubBrowser(undefined); // old browser, no sendBeacon at all
    track('pro_click');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never throws — even when the beacon or fetch explodes', () => {
    vi.stubGlobal('navigator', {
      sendBeacon: () => {
        throw new Error('boom');
      },
    });
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    vi.stubEnv('VITE_METRICS_ENDPOINT', URL_);
    expect(() => track('pro_activated')).not.toThrow();
  });

  it('only ever sends the event name — no ids, no dimensions, no referrer', () => {
    const beacon = vi.fn((_url: string, _body: string) => true);
    stubBrowser(beacon);
    vi.stubEnv('VITE_METRICS_ENDPOINT', URL_);
    track('print');
    const body = beacon.mock.calls[0][1];
    expect(JSON.parse(body)).toEqual({ event: 'print' });
    expect(body.length).toBeLessThan(40);
  });
});