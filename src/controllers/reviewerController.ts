import { ObjectId } from "mongodb";
import { computeFlags, getFlagReasons } from "@/domain/flags";
import { getCollections } from "@/server/db";
import { getEffectiveStatus, sanitizeEventDocs } from "@/server/reviewer";
import type { ControllerResult } from "./sessionsController";

export async function listSessions(): Promise<ControllerResult> {
  const { sessions, events } = await getCollections();
  const allSessions = await sessions.find({}).sort({ startedAt: -1 }).toArray();
  const allEvents = await events.find({}).toArray();

  const eventsBySession = new Map<string, Array<Record<string, unknown>>>();
  for (const ev of allEvents) {
    const key = String(ev.sessionId);
    const list = eventsBySession.get(key) ?? [];
    list.push(ev as unknown as Record<string, unknown>);
    eventsBySession.set(key, list);
  }

  const now = new Date();
  const result = allSessions.map((session) => {
    const id = String(session._id);
    const rawList = eventsBySession.get(id) ?? [];
    const { events: validEvents } = sanitizeEventDocs(rawList);
    const { flagCount } = computeFlags(validEvents);
    const flagReasons = getFlagReasons(validEvents);

    return {
      id,
      candidate: session.candidate,
      status: getEffectiveStatus(session, now),
      flagCount,
      flagReasons,
      startedAt: session.startedAt.toISOString(),
      submittedAt: session.submittedAt ? session.submittedAt.toISOString() : null,
    };
  });

  return { status: 200, body: { sessions: result } };
}

export async function getSessionDetail(input: {
  id: string;
}): Promise<ControllerResult> {
  const { id } = input;
  if (!ObjectId.isValid(id)) {
    return { status: 404, body: { error: "Session not found" } };
  }

  const objectId = new ObjectId(id);
  const { sessions, events } = await getCollections();

  const session = await sessions.findOne({ _id: objectId });
  if (!session) {
    return { status: 404, body: { error: "Session not found" } };
  }

  const rawEvents = await events
    .find({ sessionId: objectId })
    .sort({ serverTime: 1 })
    .toArray();

  const { events: validEvents, telemetryWarnings } = sanitizeEventDocs(
    rawEvents as unknown as Array<Record<string, unknown>>
  );
  const flags = computeFlags(validEvents);
  const flagReasons = getFlagReasons(validEvents);

  return {
    status: 200,
    body: {
      session: {
        id: String(session._id),
        candidate: session.candidate,
        status: getEffectiveStatus(session, new Date()),
        startedAt: session.startedAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        submittedAt: session.submittedAt ? session.submittedAt.toISOString() : null,
        code: session.code,
        late: session.late,
        referencePhoto: session.referencePhoto ?? null,
      },
      events: validEvents,
      flags,
      flagReasons,
      telemetryWarnings,
    },
  };
}
