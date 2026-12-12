import { describe, expect, it } from "vitest";
import { MAX_SNAPSHOT_BYTES } from "../constants";
import { dedupeBlurFocus, validateEvent } from "../telemetry";

describe("telemetry", () => {
  const nowIso = "2026-01-01T00:05:00.000Z";

  it("validates valid blur, focus, paste, and snapshot events", () => {
    expect(
      validateEvent({ type: "integrity_blur", clientTime: nowIso, data: {} }).valid
    ).toBe(true);
    expect(
      validateEvent({
        type: "clipboard_paste",
        clientTime: nowIso,
        data: { charCount: 42 },
      }).valid
    ).toBe(true);
    expect(
      validateEvent({
        type: "snapshot",
        clientTime: nowIso,
        data: { dataUrl: "data:image/jpeg;base64,/9j/4AAQ" },
      }).valid
    ).toBe(true);
    expect(
      validateEvent({
        type: "camera_revoked",
        clientTime: nowIso,
        data: { reason: "track_ended" },
      }).valid
    ).toBe(true);
  });

  it("rejects invalid event types, bad timestamps, and oversized snapshots", () => {
    expect(
      validateEvent({ type: "unknown_event", clientTime: nowIso, data: {} }).valid
    ).toBe(false);
    expect(
      validateEvent({ type: "integrity_blur", clientTime: "not-a-date", data: {} }).valid
    ).toBe(false);
    expect(
      validateEvent({
        type: "clipboard_paste",
        clientTime: nowIso,
        data: { charCount: -1 },
      }).valid
    ).toBe(false);

    const oversized = "data:image/jpeg;base64," + "a".repeat(MAX_SNAPSHOT_BYTES + 1);
    expect(
      validateEvent({
        type: "snapshot",
        clientTime: nowIso,
        data: { dataUrl: oversized },
      }).valid
    ).toBe(false);
  });

  it("dedupes consecutive blur and focus events", () => {
    const input = [
      { type: "integrity_blur", id: 1 },
      { type: "integrity_blur", id: 2 },
      { type: "clipboard_paste", id: 3 },
      { type: "integrity_blur", id: 4 },
      { type: "integrity_focus", id: 5 },
      { type: "integrity_focus", id: 6 },
      { type: "integrity_blur", id: 7 },
    ];
    const deduped = dedupeBlurFocus(input);
    expect(deduped.map((e) => e.id)).toEqual([1, 3, 5, 7]);
  });
});
