import "server-only";
import { GRACE_MS } from "@/domain/constants";
import { validateEvent } from "@/domain/telemetry";
import { isLate } from "@/domain/timer";
import { SessionDoc } from "./db";

export interface SanitizedEvent {
  id: string;
  type: string;
  clientTime: string;
  serverTime: string;
  data: Record<string, unknown>;
}

/**
 * Returns "expired" if an in_progress session is past expiresAt + GRACE_MS.
 */
export function getEffectiveStatus(
  session: Pick<SessionDoc, "status" | "expiresAt">,
  now: Date = new Date()
): SessionDoc["status"] {
  if (session.status === "in_progress" && isLate(session.expiresAt, now, GRACE_MS)) {
    return "expired";
  }
  return session.status;
}

/**
 * Filters out malformed event documents and counts warnings.
 */
export function sanitizeEventDocs(rawDocs: Array<Record<string, unknown>>): {
  events: SanitizedEvent[];
  telemetryWarnings: number;
} {
  const events: SanitizedEvent[] = [];
  let telemetryWarnings = 0;

  for (const doc of rawDocs) {
    const validation = validateEvent({
      type: doc.type,
      clientTime: doc.clientTime,
      data: doc.data,
    });

    const serverTimeRaw = doc.serverTime;
    const serverTime =
      serverTimeRaw instanceof Date
        ? serverTimeRaw
        : typeof serverTimeRaw === "string" || typeof serverTimeRaw === "number"
          ? new Date(serverTimeRaw)
          : null;

    if (!validation.valid || !serverTime || Number.isNaN(serverTime.getTime())) {
      telemetryWarnings += 1;
      continue;
    }

    events.push({
      id: String(doc._id ?? ""),
      type: validation.event.type,
      clientTime: validation.event.clientTime.toISOString(),
      serverTime: serverTime.toISOString(),
      data: validation.event.data,
    });
  }

  return { events, telemetryWarnings };
}
