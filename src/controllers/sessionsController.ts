import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { DURATION_MS, GRACE_MS, MAX_EVENTS_PER_BATCH } from "@/lib/constants";
import { EventDoc, getCollections } from "@/lib/db";
import { extractBearerToken } from "@/lib/request";
import { validateEvent } from "@/lib/telemetry";
import { isLate } from "@/lib/timer";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function startSession(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Request body must be an object" }, { status: 400 });
  }

  const { name, email } = body as Record<string, unknown>;
  const trimmedName = typeof name === "string" ? name.trim() : "";
  const trimmedEmail = typeof email === "string" ? email.trim() : "";

  if (!trimmedName || !trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
    return NextResponse.json(
      { error: "Both non-empty name and valid email are required" },
      { status: 400 }
    );
  }

  const token = crypto.randomUUID();
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + DURATION_MS);

  const { sessions } = await getCollections();
  await sessions.insertOne({
    token,
    candidate: {
      name: trimmedName,
      email: trimmedEmail,
    },
    status: "in_progress",
    startedAt,
    expiresAt,
    submittedAt: null,
    code: "",
    late: false,
  });

  return NextResponse.json({ token, expiresAt: expiresAt.toISOString() }, { status: 201 });
}

export async function ingestEvents(req: NextRequest): Promise<NextResponse> {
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

export async function submitSession(req: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const code = (body as { code?: unknown })?.code;
  if (typeof code !== "string") {
    return NextResponse.json({ error: "code must be a string" }, { status: 400 });
  }

  const { sessions } = await getCollections();
  const existing = await sessions.findOne({ token });
  if (!existing) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (existing.status !== "in_progress") {
    return NextResponse.json({ error: "Session already finalized" }, { status: 409 });
  }

  const now = new Date();
  const late = isLate(existing.expiresAt, now, GRACE_MS);
  const newStatus = late ? "expired" : "submitted";

  const updated = await sessions.findOneAndUpdate(
    { token, status: "in_progress" },
    {
      $set: {
        status: newStatus,
        late,
        code,
        submittedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Session already finalized" }, { status: 409 });
  }

  return NextResponse.json({ status: updated.status, late: updated.late }, { status: 200 });
}
