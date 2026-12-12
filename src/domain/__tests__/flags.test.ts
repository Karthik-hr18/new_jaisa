import { describe, expect, it } from "vitest";
import {
  computeFaceAlerts,
  computeFlags,
  countCameraRevoked,
  countProhibitedObjectFrames,
} from "../flags";

describe("flags", () => {
  it("returns zero counts for empty events", () => {
    expect(computeFlags([])).toEqual({
      blurCount: 0,
      largePasteCount: 0,
      snapshotCount: 0,
      flagCount: 0,
    });
  });

  it("flags blur count > 3 and paste charCount > 100", () => {
    const events = [
      { type: "integrity_blur" },
      { type: "integrity_blur" },
      { type: "integrity_blur" },
      { type: "clipboard_paste", data: { charCount: 100 } },
      { type: "snapshot" },
    ];
    expect(computeFlags(events)).toEqual({
      blurCount: 3,
      largePasteCount: 0,
      snapshotCount: 1,
      flagCount: 0,
    });

    const flaggedEvents = [
      ...events,
      { type: "integrity_blur" },
      { type: "clipboard_paste", data: { charCount: 101 } },
      { type: "clipboard_paste", data: { charCount: 250 } },
    ];
    expect(computeFlags(flaggedEvents)).toEqual({
      blurCount: 4,
      largePasteCount: 2,
      snapshotCount: 1,
      flagCount: 3,
    });
  });

  it("counts face-verification alerts from snapshot events", () => {
    const events = [
      { type: "snapshot", data: { faceCount: 0 } },
      { type: "snapshot", data: { faceCount: 2 } },
      { type: "snapshot", data: { faceCount: 1, faceMatch: false, faceDistance: 0.78 } },
      { type: "snapshot", data: { faceCount: 1, faceMatch: true, faceDistance: 0.31 } },
      { type: "integrity_blur", data: {} },
    ];
    expect(computeFaceAlerts(events)).toEqual({
      noFaceCount: 1,
      multipleFaceCount: 1,
      faceMismatchCount: 1,
    });
  });

  it("counts camera_revoked events", () => {
    const events = [
      { type: "camera_revoked", data: { reason: "track_ended" } },
      { type: "integrity_blur", data: {} },
      { type: "camera_revoked", data: { reason: "permission_denied" } },
    ];
    expect(countCameraRevoked(events)).toBe(2);
  });

  it("counts snapshot frames with detected prohibited objects", () => {
    const events = [
      { type: "snapshot", data: { detectedObjects: ["cell phone"] } },
      { type: "snapshot", data: { detectedObjects: [] } },
      { type: "snapshot", data: { detectedObjects: ["book", "remote"] } },
      { type: "integrity_blur", data: {} },
    ];
    expect(countProhibitedObjectFrames(events)).toBe(2);
  });
});
