import { describe, expect, it } from "vitest";
import { GRACE_MS } from "../constants";
import { isExpired, isLate, remainingMs } from "../timer";

describe("timer", () => {
  const expiresAt = new Date("2026-01-01T00:15:00.000Z");

  it("computes remainingMs before expiry", () => {
    const now = new Date("2026-01-01T00:10:00.000Z");
    expect(remainingMs(expiresAt, now)).toBe(5 * 60 * 1000);
  });

  it("clamps remainingMs to 0 at and after expiry", () => {
    expect(remainingMs(expiresAt, expiresAt)).toBe(0);
    expect(remainingMs(expiresAt, expiresAt.getTime() + 5000)).toBe(0);
  });

  it("isExpired is false before expiry and true at exact expiry", () => {
    expect(isExpired(expiresAt, expiresAt.getTime() - 1)).toBe(false);
    expect(isExpired(expiresAt, expiresAt)).toBe(true);
    expect(isExpired(expiresAt, expiresAt.getTime() + 1)).toBe(true);
  });

  it("isLate respects grace period boundary", () => {
    const atGraceEnd = expiresAt.getTime() + GRACE_MS;
    expect(isLate(expiresAt, expiresAt)).toBe(false);
    expect(isLate(expiresAt, atGraceEnd)).toBe(false);
    expect(isLate(expiresAt, atGraceEnd + 1)).toBe(true);
  });
});
