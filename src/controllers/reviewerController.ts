import { ObjectId } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { getCollections } from "@/lib/db";
import { computeFlags } from "@/lib/flags";
import { getEffectiveStatus, sanitizeEventDocs } from "@/lib/reviewer";

export async function listSessions(): Promise<NextResponse> {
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

    return {
      id,
      candidate: session.candidate,
      status: getEffectiveStatus(session, now),
      flagCount,
      startedAt: session.startedAt.toISOString(),
      submittedAt: session.submittedAt ? session.submittedAt.toISOString() : null,
    };
  });

  return NextResponse.json({ sessions: result }, { status: 200 });
}

export async function getSessionDetail(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const objectId = new ObjectId(id);
  const { sessions, events } = await getCollections();

  const session = await sessions.findOne({ _id: objectId });
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const rawEvents = await events
    .find({ sessionId: objectId })
    .sort({ serverTime: 1 })
    .toArray();

  const { events: validEvents, telemetryWarnings } = sanitizeEventDocs(
    rawEvents as unknown as Array<Record<string, unknown>>
  );
  const flags = computeFlags(validEvents);

  return NextResponse.json(
    {
      session: {
        id: String(session._id),
        candidate: session.candidate,
        status: getEffectiveStatus(session, new Date()),
        startedAt: session.startedAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        submittedAt: session.submittedAt ? session.submittedAt.toISOString() : null,
        code: session.code,
        late: session.late,
      },
      events: validEvents,
      flags,
      telemetryWarnings,
    },
    { status: 200 }
  );
}
