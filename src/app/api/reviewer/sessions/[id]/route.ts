import { ObjectId } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { getCollections } from "@/lib/db";
import { computeFlags } from "@/lib/flags";
import { getEffectiveStatus, sanitizeEventDocs } from "@/lib/reviewer";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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
