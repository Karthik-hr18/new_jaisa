import { ALLOWED_EVENT_TYPES, EventType, MAX_SNAPSHOT_BYTES } from "./constants";

export interface TelemetryEvent {
  type: EventType;
  clientTime: Date;
  data: Record<string, unknown>;
}

export type ValidationResult =
  | { valid: true; event: TelemetryEvent }
  | { valid: false; reason: string };

const ALLOWED_SET = new Set<string>(ALLOWED_EVENT_TYPES);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/**
 * Validates a raw telemetry event payload.
 * Rejects unknown types, invalid timestamps, non-object data, and snapshot frames > 100KB.
 */
export function validateEvent(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) {
    return { valid: false, reason: "Event must be an object" };
  }

  if (typeof raw.type !== "string" || !ALLOWED_SET.has(raw.type)) {
    return { valid: false, reason: "Invalid event type" };
  }

  const clientTime = parseDate(raw.clientTime);
  if (!clientTime) {
    return { valid: false, reason: "Invalid clientTime" };
  }

  const data = raw.data === undefined ? {} : raw.data;
  if (!isPlainObject(data)) {
    return { valid: false, reason: "Event data must be a plain object" };
  }

  if (raw.type === "snapshot") {
    const dataUrl = typeof data.dataUrl === "string" ? data.dataUrl : "";
    if (!dataUrl.startsWith("data:image/jpeg")) {
      return { valid: false, reason: "Snapshot must include a JPEG dataUrl" };
    }
    const byteLength = new TextEncoder().encode(dataUrl).length;
    if (byteLength > MAX_SNAPSHOT_BYTES) {
      return { valid: false, reason: "Snapshot exceeds 100KB limit" };
    }
  }

  if (raw.type === "clipboard_paste") {
    if (
      typeof data.charCount !== "number" ||
      !Number.isFinite(data.charCount) ||
      data.charCount < 0
    ) {
      return { valid: false, reason: "clipboard_paste requires non-negative charCount" };
    }
  }

  return {
    valid: true,
    event: {
      type: raw.type as EventType,
      clientTime,
      data,
    },
  };
}

/**
 * Drops consecutive duplicate integrity_blur or integrity_focus events.
 */
export function dedupeBlurFocus<T extends { type: string }>(events: T[]): T[] {
  const result: T[] = [];
  let lastVisibilityType: "integrity_blur" | "integrity_focus" | null = null;

  for (const event of events) {
    if (event.type === "integrity_blur" || event.type === "integrity_focus") {
      if (event.type === lastVisibilityType) {
        continue;
      }
      lastVisibilityType = event.type;
    }
    result.push(event);
  }

  return result;
}
