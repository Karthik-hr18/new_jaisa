import { describe, expect, it } from "vitest";
import { computeFlags } from "../flags";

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
});
