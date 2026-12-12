export const DURATION_MS = 15 * 60 * 1000;
export const GRACE_MS = 30 * 1000;
export const SNAPSHOT_INTERVAL_MS = 30 * 1000;
export const FLUSH_INTERVAL_MS = 5 * 1000;

export const BLUR_FLAG_THRESHOLD = 3;
export const PASTE_CHAR_FLAG_THRESHOLD = 100;
export const FULLSCREEN_EXIT_FLAG_THRESHOLD = 3;
export const NO_FACE_FLAG_THRESHOLD = 3;

export const MAX_EVENTS_PER_BATCH = 100;
export const MAX_SNAPSHOT_BYTES = 100 * 1024;

export const ALLOWED_EVENT_TYPES = [
  "integrity_blur",
  "integrity_focus",
  "clipboard_paste",
  "snapshot",
  "camera_revoked",
  "fullscreen_exit",
] as const;

export type EventType = (typeof ALLOWED_EVENT_TYPES)[number];
