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

console.log(`check:paddle OK (${environment})`);
