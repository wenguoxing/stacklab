// StackLab anonymous event counter: Cloudflare Worker + KV.
// Accepts POST {"event":"<name>"}; keeps one counter per event per UTC day.
// Never reads the IP, never logs, never sets cookies. See docs/zh/METRICS.md §5.
const EVENT_OK = /^[a-z_]{1,32}$/;
const MAX_BODY = 256;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Cache-Control': 'no-store',
};
const reply = (status, body = null) => new Response(body, { status, headers: CORS });

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return reply(204);
    if (request.method !== 'POST') return reply(405, 'Method Not Allowed');
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return reply(204);

    const raw = await request.text(); // string body from sendBeacon / fetch
    if (raw.length > MAX_BODY) return reply(204);
    let event = '';
    try { event = String(JSON.parse(raw)?.event ?? ''); } catch { /* not JSON: drop */ }
    if (!EVENT_OK.test(event)) return reply(204);

    const key = `${event}:${new Date().toISOString().slice(0, 10)}`; // <event>:<UTC date>
    const n = Number((await env.COUNTER.get(key)) ?? 0);
    await env.COUNTER.put(key, String(Number.isFinite(n) ? n + 1 : 1));
    return reply(204);
  },
};
