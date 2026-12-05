// Paid-access policy for mirrored Paddle subscriptions.
//
// Rules (docs/zh/superpowers/specs/2026-12-05-paddle-fulfillment-design.md §2.2):
//   active / trialing            → access
//   past_due                     → access for a grace window counted from updated_at, then none
//   everything else (canceled,
//   paused, completed, unknown)  → no access
// A scheduled_change (cancel / pause at period end) NEVER revokes access on its
// own: the status only flips to canceled/paused when Paddle actually applies it.

const DAY_MS = 86_400_000;
export const DEFAULT_PAST_DUE_GRACE_DAYS = 7;

export function grantsPaidAccess(
  status: string | null | undefined,
  updatedAt: string | null | undefined,
  now: Date = new Date(),
  graceDays: number = DEFAULT_PAST_DUE_GRACE_DAYS,
): boolean {
  if (status === 'active' || status === 'trialing') return true;
  if (status !== 'past_due' || graceDays <= 0) return false;
  if (typeof updatedAt !== 'string') return false;

  const changedAt = Date.parse(updatedAt);
  if (Number.isNaN(changedAt)) return false;

  return now.getTime() - changedAt <= graceDays * DAY_MS;
}