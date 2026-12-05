#!/usr/bin/env node
// Pre-deploy guard: Paddle configuration must be valid before a production artifact is built.
function required(name, value) {
  const v = (value ?? '').trim();
  if (!v) {
    console.error(`check:paddle FAILED: ${name} is required.`);
    process.exit(1);
  }
  return v;
}

const environment = required('VITE_PADDLE_ENV', process.env.VITE_PADDLE_ENV);
required('VITE_PADDLE_CLIENT_TOKEN', process.env.VITE_PADDLE_CLIENT_TOKEN);
required('VITE_PADDLE_PRICE_ID', process.env.VITE_PADDLE_PRICE_ID);

if (environment !== 'production' && environment !== 'sandbox') {
  console.error('check:paddle FAILED: VITE_PADDLE_ENV must be "production" or "sandbox".');
  process.exit(1);
}
if (environment === 'production' && !process.env.VITE_PADDLE_CLIENT_TOKEN.trim().startsWith('live_')) {
  console.error('check:paddle FAILED: VITE_PADDLE_CLIENT_TOKEN must be a live client token in production.');
  process.exit(1);
}
if (environment === 'sandbox' && !process.env.VITE_PADDLE_CLIENT_TOKEN.trim().startsWith('test_')) {
  console.error('check:paddle FAILED: VITE_PADDLE_CLIENT_TOKEN must be a test client token in sandbox.');
  process.exit(1);
}

// The purchase-record API is optional, but when it is set it must be a bare origin.
// getApiEndpoint() (src/lib/api.ts) silently ignores anything else, so a typo here would
// hide the feature instead of failing the build. Same acceptance rule: https anywhere,
// http only on loopback, no credentials, path, query or fragment.
const apiEndpoint = (process.env.VITE_API_ENDPOINT ?? '').trim();
if (apiEndpoint) {
  let u = null;
  try {
    u = new URL(apiEndpoint);
  } catch {
    u = null;
  }
  const loopback = u !== null && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  const valid =
    u !== null &&
    (u.protocol === 'https:' || (u.protocol === 'http:' && loopback)) &&
    !u.username &&
    !u.password &&
    u.pathname === '/' &&
    !u.search &&
    !u.hash;
  if (!valid) {
    console.error(
      'check:paddle FAILED: VITE_API_ENDPOINT must be a bare origin such as https://stacklab-api.<account>.workers.dev ' +
        '(https only in production; no path, query or fragment). Unset it to disable the purchase-record API.',
    );
    process.exit(1);
  }
}

console.log(`check:paddle OK (${environment})`);
