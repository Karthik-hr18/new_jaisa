import {
  BLUR_FLAG_THRESHOLD,
  FULLSCREEN_EXIT_FLAG_THRESHOLD,
  NO_FACE_FLAG_THRESHOLD,
  PASTE_CHAR_FLAG_THRESHOLD,
} from "./constants";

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
  let fullscreenExitCount = 0;
  let noFaceCount = 0;
  let multipleFaceCount = 0;

  for (const event of events) {
    if (event.type === "integrity_blur") {
      blurCount += 1;
    } else if (event.type === "fullscreen_exit") {
      fullscreenExitCount += 1;
    } else if (event.type === "clipboard_paste") {
      const charCount = event.data?.charCount;
      if (typeof charCount === "number" && charCount > PASTE_CHAR_FLAG_THRESHOLD) {
        largePasteCount += 1;
      }
    } else if (event.type === "snapshot") {
      snapshotCount += 1;
      const faceCount = event.data?.faceCount;
      if (typeof faceCount === "number") {
        if (faceCount === 0) noFaceCount += 1;
        else if (faceCount > 1) multipleFaceCount += 1;
      }
    }
  }

  const flagCount =
    (blurCount > BLUR_FLAG_THRESHOLD ? 1 : 0) +
    largePasteCount +
    (fullscreenExitCount > FULLSCREEN_EXIT_FLAG_THRESHOLD ? 1 : 0) +
    multipleFaceCount +
    (noFaceCount > NO_FACE_FLAG_THRESHOLD ? 1 : 0);

  return {
    blurCount,
    largePasteCount,
    snapshotCount,
    flagCount,
  };
}

/**
 * Returns human-readable reasons why a session was flagged.
 */
export function getFlagReasons(events: EventLike[]): string[] {
  let blurCount = 0;
  let largePasteCount = 0;
  let fullscreenExitCount = 0;
  let noFaceCount = 0;
  let multipleFaceCount = 0;

  for (const event of events) {
    if (event.type === "integrity_blur") {
      blurCount += 1;
    } else if (event.type === "fullscreen_exit") {
      fullscreenExitCount += 1;
    } else if (event.type === "clipboard_paste") {
      const charCount = event.data?.charCount;
      if (typeof charCount === "number" && charCount > PASTE_CHAR_FLAG_THRESHOLD) {
        largePasteCount += 1;
      }
    } else if (event.type === "snapshot") {
      const faceCount = event.data?.faceCount;
      if (typeof faceCount === "number") {
        if (faceCount === 0) noFaceCount += 1;
        else if (faceCount > 1) multipleFaceCount += 1;
      }
    }
  }

  const reasons: string[] = [];
  if (blurCount > BLUR_FLAG_THRESHOLD) reasons.push(`blur > ${BLUR_FLAG_THRESHOLD} (${blurCount})`);
  if (largePasteCount > 0) reasons.push(`large paste (${largePasteCount})`);
  if (fullscreenExitCount > FULLSCREEN_EXIT_FLAG_THRESHOLD) {
    reasons.push(`fullscreen > ${FULLSCREEN_EXIT_FLAG_THRESHOLD} (${fullscreenExitCount})`);
  }
  if (multipleFaceCount > 0) reasons.push(`multiple faces (${multipleFaceCount})`);
  if (noFaceCount > NO_FACE_FLAG_THRESHOLD) reasons.push(`no face > ${NO_FACE_FLAG_THRESHOLD} (${noFaceCount})`);
  return reasons;
}

/**
 * Counts fullscreen_exit events recorded during a session.
 */
export function countFullscreenExits(events: EventLike[]): number {
  let count = 0;
  for (const event of events) {
    if (event.type === "fullscreen_exit") count += 1;
  }
  return count;
}

export interface FaceAlertSummary {
  noFaceCount: number;
  multipleFaceCount: number;
  faceMismatchCount: number;
}

/**
 * Counts face-verification anomalies recorded on snapshot events.
 */
export function computeFaceAlerts(events: EventLike[]): FaceAlertSummary {
  let noFaceCount = 0;
  let multipleFaceCount = 0;
  let faceMismatchCount = 0;

  for (const event of events) {
    if (event.type !== "snapshot") continue;
    const faceCount = event.data?.faceCount;
    if (typeof faceCount === "number") {
      if (faceCount === 0) noFaceCount += 1;
      else if (faceCount > 1) multipleFaceCount += 1;
    }
    if (event.data?.faceMatch === false) {
      faceMismatchCount += 1;
    }
  }

  return {
    noFaceCount,
    multipleFaceCount,
    faceMismatchCount,
  };
}

/**
 * Counts camera revocation/loss events recorded during a session.
 */
export function countCameraRevoked(events: EventLike[]): number {
  let count = 0;
  for (const event of events) {
    if (event.type === "camera_revoked") count += 1;
  }
  return count;
}

/**
 * Counts snapshot events where prohibited objects (e.g., cell phone, laptop, book) were detected.
 */
export function countProhibitedObjectFrames(events: EventLike[]): number {
  let count = 0;
  for (const event of events) {
    if (event.type !== "snapshot") continue;
    const objects = event.data?.detectedObjects;
    if (Array.isArray(objects) && objects.length > 0) count += 1;
  }
  return count;
}
