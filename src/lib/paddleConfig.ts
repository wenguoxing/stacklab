export type PaddleEnvironment = 'production' | 'sandbox';

export interface PaddleConfig {
  environment: PaddleEnvironment;
  token: string;
  priceId: string;
}

function required(name: string, value: string | undefined): string {
  const v = (value ?? '').trim();
  if (!v) throw new Error(`${name} is required. Set it before building or running checkout.`);
  return v;
}

export function getPaddleConfig(): PaddleConfig {
  const environment = required('VITE_PADDLE_ENV', import.meta.env.VITE_PADDLE_ENV);
  const token = required('VITE_PADDLE_CLIENT_TOKEN', import.meta.env.VITE_PADDLE_CLIENT_TOKEN);
  const priceId = required('VITE_PADDLE_PRICE_ID', import.meta.env.VITE_PADDLE_PRICE_ID);

  if (environment !== 'production' && environment !== 'sandbox') {
    throw new Error('VITE_PADDLE_ENV must be "production" or "sandbox".');
  }
  if (environment === 'production' && !token.startsWith('live_')) {
    throw new Error('VITE_PADDLE_CLIENT_TOKEN must be a live client token in production.');
  }
  if (environment === 'sandbox' && !token.startsWith('test_')) {
    throw new Error('VITE_PADDLE_CLIENT_TOKEN must be a test client token in sandbox.');
  }

  return { environment, token, priceId };
}
