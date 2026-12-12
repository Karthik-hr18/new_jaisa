import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { DURATION_MS } from "@/lib/constants";
import { getCollections } from "@/lib/db";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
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
