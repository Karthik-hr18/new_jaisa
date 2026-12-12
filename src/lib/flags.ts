import { BLUR_FLAG_THRESHOLD, PASTE_CHAR_FLAG_THRESHOLD } from "./constants";

export interface FlagSummary {
  blurCount: number;
  largePasteCount: number;
  snapshotCount: number;
  flagCount: number;
}

export interface EventLike {
  type: string;
  data?: Record<string, unknown>;
}

/**
 * Computes integrity counts and total flagged items from telemetry events.
 */
export function computeFlags(events: EventLike[]): FlagSummary {
  let blurCount = 0;
  let largePasteCount = 0;
  let snapshotCount = 0;

  for (const event of events) {
    if (event.type === "integrity_blur") {
      blurCount += 1;
    } else if (event.type === "clipboard_paste") {
      const charCount = event.data?.charCount;
      if (typeof charCount === "number" && charCount > PASTE_CHAR_FLAG_THRESHOLD) {
        largePasteCount += 1;
      }
    } else if (event.type === "snapshot") {
      snapshotCount += 1;
    }
  }

  const flagCount = (blurCount > BLUR_FLAG_THRESHOLD ? 1 : 0) + largePasteCount;

  return {
    blurCount,
    largePasteCount,
    snapshotCount,
    flagCount,
  };
}
