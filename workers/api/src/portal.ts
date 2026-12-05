/**
 * Paddle customer portal session (docs/zh/superpowers/specs/2026-12-05-paddle-fulfillment-design.md §2.5).
 *
 * There is no login: the holder of a granting transaction id is the buyer. The
 * customer id is resolved server-side from the D1 mirror — the browser never
 * supplies one — and only that id reaches Paddle. The returned URL is validated
 * (https only) before it is handed back, and upstream error text is never echoed.
 */
import { ApiError, resolveLicence, type LicenceOptions } from './licence';
import type { D1Database, PaddleClient } from './types';

export async function createPortalUrl(
  paddle: PaddleClient,
  db: D1Database,
  txn: string,
  options: LicenceOptions = {},
): Promise<string> {
  // Outside the try on purpose: 400 / 404 from the licence check must pass through untouched.
  const licence = await resolveLicence(db, txn, options);

  let overview: unknown;
  try {
    const session = await paddle.customerPortalSessions.create(licence.customerId);
    overview = session?.urls?.general?.overview;
  } catch {
    throw new ApiError(502, 'portal_unavailable');
  }

  if (typeof overview !== 'string' || !overview.startsWith('https://')) {
    throw new ApiError(502, 'portal_unavailable');
  }
  return overview;
}