import { NextRequest, NextResponse } from "next/server";
import { MAX_EVENTS_PER_BATCH } from "@/lib/constants";
import { EventDoc, getCollections } from "@/lib/db";
import { extractBearerToken } from "@/lib/request";
import { validateEvent } from "@/lib/telemetry";

export async function POST(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { sessions, events } = await getCollections();
  const session = await sessions.findOne({ token });
  if (!session || !session._id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.status !== "in_progress") {
    return NextResponse.json({ error: "Session is not in_progress" }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawEvents = (body as { events?: unknown })?.events;
  if (!Array.isArray(rawEvents)) {
    return NextResponse.json({ error: "events must be an array" }, { status: 400 });
  }

  if (rawEvents.length > MAX_EVENTS_PER_BATCH) {
    return NextResponse.json(
      { error: `Maximum ${MAX_EVENTS_PER_BATCH} events allowed per batch` },
      { status: 400 }
    );
  }

  const serverTime = new Date();
  const docsToInsert: EventDoc[] = [];
  let dropped = 0;

  for (const raw of rawEvents) {
    const result = validateEvent(raw);
    if (!result.valid) {
      dropped += 1;
      continue;
    }
    docsToInsert.push({
      sessionId: session._id,
      type: result.event.type,
      clientTime: result.event.clientTime,
      serverTime,
      data: result.event.data,
    });
  }

  if (docsToInsert.length > 0) {
    await events.insertMany(docsToInsert);
  }

  return NextResponse.json({ accepted: docsToInsert.length, dropped }, { status: 200 });
}
