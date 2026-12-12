import { NextRequest, NextResponse } from "next/server";
import { GRACE_MS } from "@/lib/constants";
import { getCollections } from "@/lib/db";
import { extractBearerToken } from "@/lib/request";
import { isLate } from "@/lib/timer";

export async function POST(req: NextRequest) {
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
