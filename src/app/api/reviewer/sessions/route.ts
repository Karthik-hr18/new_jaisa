import { NextResponse } from "next/server";
import { getCollections } from "@/lib/db";
import { computeFlags } from "@/lib/flags";
import { getEffectiveStatus, sanitizeEventDocs } from "@/lib/reviewer";

export async function GET() {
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
