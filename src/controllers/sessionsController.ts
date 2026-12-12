import crypto from "node:crypto";
import { DURATION_MS, GRACE_MS, MAX_EVENTS_PER_BATCH, MAX_SNAPSHOT_BYTES } from "@/domain/constants";
import { validateEvent } from "@/domain/telemetry";
import { isLate } from "@/domain/timer";
import { EventDoc, getCollections } from "@/server/db";
import { extractBearerToken } from "@/server/request";

export interface ControllerResult {
  status: number;
  body: Record<string, unknown>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function startSession(body: unknown): Promise<ControllerResult> {
  if (typeof body !== "object" || body === null) {
    return { status: 400, body: { error: "Request body must be an object" } };
  }

  const { name, email, referencePhoto } = body as Record<string, unknown>;
  const trimmedName = typeof name === "string" ? name.trim() : "";
  const trimmedEmail = typeof email === "string" ? email.trim() : "";

  if (!trimmedName || !trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
    return {
      status: 400,
      body: { error: "Both non-empty name and valid email are required" },
    };
  }

  let validReferencePhoto: string | null = null;
  if (typeof referencePhoto === "string" && referencePhoto.startsWith("data:image/jpeg")) {
    const byteLength = new TextEncoder().encode(referencePhoto).length;
    if (byteLength <= MAX_SNAPSHOT_BYTES) {
      validReferencePhoto = referencePhoto;
    }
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
    referencePhoto: validReferencePhoto,
  });

  return {
    status: 201,
    body: { token, expiresAt: expiresAt.toISOString() },
  };
}

export async function ingestEvents(input: {
  authHeader: string | null;
  body: unknown;
}): Promise<ControllerResult> {
  const token = extractBearerToken(input.authHeader);
  if (!token) {
    return { status: 401, body: { error: "Unauthorized" } };
  }

  const { sessions, events } = await getCollections();
  const session = await sessions.findOne({ token });
  if (!session || !session._id) {
    return { status: 401, body: { error: "Unauthorized" } };
  }

  if (session.status !== "in_progress") {
    return { status: 409, body: { error: "Session is not in_progress" } };
  }

  const rawEvents = (input.body as { events?: unknown } | null)?.events;
  if (!Array.isArray(rawEvents)) {
    return { status: 400, body: { error: "events must be an array" } };
  }

  if (rawEvents.length > MAX_EVENTS_PER_BATCH) {
    return {
      status: 400,
      body: { error: `Maximum ${MAX_EVENTS_PER_BATCH} events allowed per batch` },
    };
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

  return {
    status: 200,
    body: { accepted: docsToInsert.length, dropped },
  };
}

export async function submitSession(input: {
  authHeader: string | null;
  body: unknown;
}): Promise<ControllerResult> {
  const token = extractBearerToken(input.authHeader);
  if (!token) {
    return { status: 401, body: { error: "Unauthorized" } };
  }

  const code = (input.body as { code?: unknown } | null)?.code;
  if (typeof code !== "string") {
    return { status: 400, body: { error: "code must be a string" } };
  }

  const { sessions } = await getCollections();
  const existing = await sessions.findOne({ token });
  if (!existing) {
    return { status: 401, body: { error: "Unauthorized" } };
  }

  if (existing.status !== "in_progress") {
    return { status: 409, body: { error: "Session already finalized" } };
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
    return { status: 409, body: { error: "Session already finalized" } };
  }

  return {
    status: 200,
    body: { status: updated.status, late: updated.late },
  };
}
