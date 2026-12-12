import { GRACE_MS } from "./constants";

function toMs(value: Date | number | string): number {
  if (typeof value === "number") return value;
  return new Date(value).getTime();
}

/**
 * Returns remaining milliseconds until expiresAt, clamped to 0.
 */
export function remainingMs(
  expiresAt: Date | number | string,
  now: Date | number | string = Date.now()
): number {
  return Math.max(0, toMs(expiresAt) - toMs(now));
}

/**
 * Returns true when now is at or past expiresAt.
 */
export function isExpired(
  expiresAt: Date | number | string,
  now: Date | number | string = Date.now()
): boolean {
  return toMs(now) >= toMs(expiresAt);
}

/**
 * Returns true when now is strictly past expiresAt + graceMs.
 */
export function isLate(
  expiresAt: Date | number | string,
  now: Date | number | string = Date.now(),
  graceMs: number = GRACE_MS
): boolean {
  return toMs(now) > toMs(expiresAt) + graceMs;
}
