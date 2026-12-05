import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { ApiError, createPortalUrl, describeApiError, fetchLicence, getApiEndpoint } from '../lib/api';
import { SUPPORT_EMAIL } from '../lib/site';

const OK_LICENCE = {
  ok: true,
  licence: { tx: 'txn_01ABCDEF', customerId: 'ctm_1', email: 'a@b.co', at: '2026-12-05' },
};

const fetchMock = vi.fn();

function respond(body: unknown, status = 200): void {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

beforeEach(() => {
  vi.stubEnv('VITE_API_ENDPOINT', 'https://stacklab-api.example.workers.dev');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getApiEndpoint', () => {
  it('returns null when unset or blank', () => {
    vi.stubEnv('VITE_API_ENDPOINT', '');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', '   ');
    expect(getApiEndpoint()).toBeNull();
  });

  it('accepts an https origin and strips a trailing slash', () => {
    vi.stubEnv('VITE_API_ENDPOINT', 'https://stacklab-api.example.workers.dev/');
    expect(getApiEndpoint()).toBe('https://stacklab-api.example.workers.dev');
    vi.stubEnv('VITE_API_ENDPOINT', '  https://stacklab-api.example.workers.dev  ');
    expect(getApiEndpoint()).toBe('https://stacklab-api.example.workers.dev');
  });

  it('rejects plain http unless it is loopback', () => {
    vi.stubEnv('VITE_API_ENDPOINT', 'http://api.example.com');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', 'http://localhost:8787');
    expect(getApiEndpoint()).toBe('http://localhost:8787');
    vi.stubEnv('VITE_API_ENDPOINT', 'http://127.0.0.1:8787');
    expect(getApiEndpoint()).toBe('http://127.0.0.1:8787');
  });

  it('rejects anything that is not a bare origin', () => {
    vi.stubEnv('VITE_API_ENDPOINT', 'https://api.example.com/v1');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', 'https://api.example.com/?x=1');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', 'https://api.example.com/#frag');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', 'https://user:pw@api.example.com');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', 'not a url');
    expect(getApiEndpoint()).toBeNull();
    vi.stubEnv('VITE_API_ENDPOINT', 'ftp://api.example.com');
    expect(getApiEndpoint()).toBeNull();
  });
});

describe('fetchLicence', () => {
  it('POSTs the transaction id as JSON and returns the licence', async () => {
    respond(OK_LICENCE);

    const l = await fetchLicence('  txn_01ABCDEF  ');

    expect(l).toEqual({ tx: 'txn_01ABCDEF', customerId: 'ctm_1', email: 'a@b.co', at: '2026-12-05' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://stacklab-api.example.workers.dev/api/licence');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ txn: 'txn_01ABCDEF' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('throws ApiError(0) without calling fetch when the API is not configured', async () => {
    vi.stubEnv('VITE_API_ENDPOINT', '');

    await expect(fetchLicence('txn_01ABCDEF')).rejects.toMatchObject({ name: 'ApiError', status: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws ApiError with the server status on a non-2xx response', async () => {
    respond({ error: 'not_found' }, 404);
    await expect(fetchLicence('txn_unknown1')).rejects.toMatchObject({ name: 'ApiError', status: 404 });

    respond({ error: 'rate_limited' }, 429);
    await expect(fetchLicence('txn_unknown1')).rejects.toMatchObject({ name: 'ApiError', status: 429 });
  });

  it('throws ApiError(0) on a network failure or timeout', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await fetchLicence('txn_01ABCDEF').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0 });

    fetchMock.mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    await expect(fetchLicence('txn_01ABCDEF')).rejects.toMatchObject({ status: 0 });
  });

  it('throws ApiError(0) when the response is not a valid licence for this transaction', async () => {
    const bad = [
      { ok: true },
      { ok: true, licence: null },
      { ok: true, licence: { ...OK_LICENCE.licence, tx: 'not-a-txn' } },
      { ok: true, licence: { ...OK_LICENCE.licence, tx: 'txn_SOMEBODYELSE' } },
      { ok: true, licence: { ...OK_LICENCE.licence, at: '05/12/2026' } },
      { ok: true, licence: { ...OK_LICENCE.licence, at: '2026-12-5' } },
    ];
    for (const body of bad) {
      respond(body);
      await expect(fetchLicence('txn_01ABCDEF')).rejects.toMatchObject({ name: 'ApiError', status: 0 });
    }
  });

  it('throws ApiError(0) when the body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>gateway</html>', { status: 200 }));
    await expect(fetchLicence('txn_01ABCDEF')).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  });

  it('fills missing customer fields with empty strings', async () => {
    respond({ ok: true, licence: { tx: 'txn_01ABCDEF', at: '2026-12-05' } });
    await expect(fetchLicence('txn_01ABCDEF')).resolves.toEqual({ tx: 'txn_01ABCDEF', customerId: '', email: '', at: '2026-12-05' });
  });
});

describe('createPortalUrl', () => {
  it('POSTs the transaction id and returns an https portal URL', async () => {
    respond({ ok: true, url: 'https://customer-portal.paddle.com/example' });

    await expect(createPortalUrl('txn_01ABCDEF')).resolves.toBe('https://customer-portal.paddle.com/example');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://stacklab-api.example.workers.dev/api/account/portal');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ txn: 'txn_01ABCDEF' });
  });

  it('refuses anything that is not an https URL', async () => {
    for (const body of [{ ok: true, url: 'http://customer-portal.paddle.com/x' }, { ok: true, url: 'javascript:alert(1)' }, { ok: true }, { ok: true, url: 42 }]) {
      respond(body);
      await expect(createPortalUrl('txn_01ABCDEF')).rejects.toMatchObject({ name: 'ApiError', status: 0 });
    }
  });

  it('passes the server status through on failure', async () => {
    respond({ error: 'not_found' }, 404);
    await expect(createPortalUrl('txn_unknown1')).rejects.toMatchObject({ name: 'ApiError', status: 404 });

    respond({ error: 'portal_unavailable' }, 502);
    await expect(createPortalUrl('txn_01ABCDEF')).rejects.toMatchObject({ name: 'ApiError', status: 502 });
  });
});

describe('ApiError', () => {
  it('carries the status and a readable message', () => {
    const e = new ApiError(404);
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('ApiError');
    expect(e.status).toBe(404);
    expect(e.message).toMatch(/404/);

    const custom = new ApiError(0, 'offline');
    expect(custom.message).toBe('offline');
  });
});

describe('describeApiError', () => {
  it('maps the statuses the ProPanel can act on to specific guidance', () => {
    expect(describeApiError(new ApiError(404))).toMatch(/No active purchase.*transaction id.*Paddle receipt/);
    expect(describeApiError(new ApiError(404))).toContain(SUPPORT_EMAIL);
    expect(describeApiError(new ApiError(429))).toMatch(/Too many attempts/);
    expect(describeApiError(new ApiError(502))).toMatch(/portal/i);
    expect(describeApiError(new ApiError(0))).toMatch(/Could not reach/);
  });

  it('falls back to a generic message that never echoes server or network text', () => {
    const leaked = 'pdl_live_secret internal detail from the server';
    // Every path — including the specific ones — must stay silent about what the server or network said.
    for (const err of [new ApiError(500, leaked), new ApiError(403, leaked), new ApiError(0, leaked), new ApiError(404, leaked), new ApiError(429, leaked), new ApiError(502, leaked), new Error(leaked), 'boom', null, undefined]) {
      const msg = describeApiError(err);
      expect(msg).not.toContain('pdl_live_secret');
      expect(msg).not.toContain('internal detail');
      expect(msg).not.toContain('boom');
    }
    // Unknown statuses and non-ApiError values share one generic message that points at support.
    for (const err of [new ApiError(500, leaked), new ApiError(403, leaked), new Error(leaked), 'boom', null, undefined]) {
      expect(describeApiError(err)).toContain(SUPPORT_EMAIL);
    }
    expect(describeApiError(new ApiError(500, leaked))).toBe(describeApiError(new Error(leaked)));
  });
});
