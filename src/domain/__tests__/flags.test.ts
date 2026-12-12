import { describe, expect, it } from "vitest";
import {
  computeFaceAlerts,
  computeFlags,
  countCameraRevoked,
  countFullscreenExits,
  countProhibitedObjectFrames,
  getFlagReasons,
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

  it("flags fullscreen exits > 3, any multiple faces, and no face > 3", () => {
    const underThreshold = [
      { type: "fullscreen_exit" },
      { type: "fullscreen_exit" },
      { type: "fullscreen_exit" },
      { type: "snapshot", data: { faceCount: 0 } },
      { type: "snapshot", data: { faceCount: 0 } },
      { type: "snapshot", data: { faceCount: 0 } },
    ];
    expect(computeFlags(underThreshold).flagCount).toBe(0);
    expect(countFullscreenExits(underThreshold)).toBe(3);

    const overThreshold = [
      ...underThreshold,
      { type: "fullscreen_exit" }, // 4th -> +1 flag
      { type: "snapshot", data: { faceCount: 0 } }, // 4th -> +1 flag
      { type: "snapshot", data: { faceCount: 2 } }, // multiple -> +1 flag
      { type: "snapshot", data: { faceCount: 3 } }, // multiple -> +1 flag
    ];
    expect(computeFlags(overThreshold).flagCount).toBe(4);
    expect(countFullscreenExits(overThreshold)).toBe(4);
    expect(getFlagReasons(overThreshold)).toEqual([
      "fullscreen > 3 (4)",
      "multiple faces (2)",
      "no face > 3 (4)",
    ]);
  });
});
