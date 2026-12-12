import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as startRoute } from "@/app/api/sessions/start/route";
import { POST as eventsRoute } from "@/app/api/sessions/events/route";
import { POST as submitRoute } from "@/app/api/sessions/submit/route";
import { GET as listSessionsRoute } from "@/app/api/reviewer/sessions/route";
import { GET as sessionDetailRoute } from "@/app/api/reviewer/sessions/[id]/route";
import { GRACE_MS } from "@/domain/constants";
import { closeDb, getCollections } from "@/server/db";

function loadEnvLocal() {
  if (process.env.MONGODB_URI) return;
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function makeJsonRequest(url: string, body: unknown, token?: string): NextRequest {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("API integration tests (assessment_app_test)", () => {
  beforeAll(async () => {
    loadEnvLocal();
    process.env.MONGODB_DB = "assessment_app_test";
    await getCollections();
  });

  beforeEach(async () => {
    const { sessions, events } = await getCollections();
    await sessions.deleteMany({});
    await events.deleteMany({});
  });

  afterAll(async () => {
    await closeDb();
  });

  it("validates start input and creates a session", async () => {
    const badRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", { name: "", email: "bad" })
    );
    expect(badRes.status).toBe(400);

    const okRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", {
        name: "Alice",
        email: "alice@example.com",
      })
    );
    expect(okRes.status).toBe(201);
    const data = await okRes.json();
    expect(typeof data.token).toBe("string");
    expect(typeof data.expiresAt).toBe("string");
  });

  it("enforces 401 on missing/unknown token and filters invalid events", async () => {
    const unauth = await eventsRoute(
      makeJsonRequest("http://localhost/api/sessions/events", { events: [] })
    );
    expect(unauth.status).toBe(401);

    const unknown = await eventsRoute(
      makeJsonRequest("http://localhost/api/sessions/events", { events: [] }, "nonexistent")
    );
    expect(unknown.status).toBe(401);

    const startRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", {
        name: "Bob",
        email: "bob@example.com",
      })
    );
    const { token } = await startRes.json();

    const batchRes = await eventsRoute(
      makeJsonRequest(
        "http://localhost/api/sessions/events",
        {
          events: [
            { type: "integrity_blur", clientTime: new Date().toISOString(), data: {} },
            { type: "bogus_event", clientTime: new Date().toISOString(), data: {} },
          ],
        },
        token
      )
    );
    expect(batchRes.status).toBe(200);
    expect(await batchRes.json()).toEqual({ accepted: 1, dropped: 1 });
  });

  it("returns 200 with { accepted: 0, dropped: 0 } for empty batch and 400 for 101 events", async () => {
    const startRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", {
        name: "Frank",
        email: "frank@example.com",
      })
    );
    const { token } = await startRes.json();

    const emptyRes = await eventsRoute(
      makeJsonRequest("http://localhost/api/sessions/events", { events: [] }, token)
    );
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ accepted: 0, dropped: 0 });

    const oversizedBatch = Array.from({ length: 101 }, () => ({
      type: "integrity_blur",
      clientTime: new Date().toISOString(),
      data: {},
    }));
    const overLimitRes = await eventsRoute(
      makeJsonRequest("http://localhost/api/sessions/events", { events: oversizedBatch }, token)
    );
    expect(overLimitRes.status).toBe(400);
  });

  it("enforces atomic submit (one 200, concurrent second gets 409) and 409 on events after submit", async () => {
    const startRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", {
        name: "Carol",
        email: "carol@example.com",
      })
    );
    const { token } = await startRes.json();

    const [resA, resB] = await Promise.all([
      submitRoute(
        makeJsonRequest("http://localhost/api/sessions/submit", { code: "return [0,1];" }, token)
      ),
      submitRoute(
        makeJsonRequest("http://localhost/api/sessions/submit", { code: "return [1,2];" }, token)
      ),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    const lateEventRes = await eventsRoute(
      makeJsonRequest(
        "http://localhost/api/sessions/events",
        { events: [{ type: "integrity_blur", clientTime: new Date().toISOString(), data: {} }] },
        token
      )
    );
    expect(lateEventRes.status).toBe(409);
  });

  it("marks submission past expiresAt + GRACE_MS as expired and late while saving code", async () => {
    const startRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", {
        name: "Dave",
        email: "dave@example.com",
      })
    );
    const { token } = await startRes.json();

    const { sessions } = await getCollections();
    await sessions.updateOne(
      { token },
      { $set: { expiresAt: new Date(Date.now() - GRACE_MS - 5000) } }
    );

    const submitRes = await submitRoute(
      makeJsonRequest("http://localhost/api/sessions/submit", { code: "const x = 1;" }, token)
    );
    expect(submitRes.status).toBe(200);
    expect(await submitRes.json()).toEqual({ status: "expired", late: true });

    const saved = await sessions.findOne({ token });
    expect(saved?.code).toBe("const x = 1;");
  });

  it("returns 404 for missing session and skips malformed events with telemetryWarnings", async () => {
    const missingId = new ObjectId().toString();
    const notFound = await sessionDetailRoute(
      new NextRequest(`http://localhost/api/reviewer/sessions/${missingId}`),
      { params: Promise.resolve({ id: missingId }) }
    );
    expect(notFound.status).toBe(404);

    const startRes = await startRoute(
      makeJsonRequest("http://localhost/api/sessions/start", {
        name: "Eve",
        email: "eve@example.com",
      })
    );
    const { token } = await startRes.json();

    const { sessions, events } = await getCollections();
    const session = await sessions.findOne({ token });
    await events.insertMany([
      {
        sessionId: session!._id!,
        type: "integrity_blur",
        clientTime: new Date(),
        serverTime: new Date(),
        data: {},
      },
      {
        sessionId: session!._id!,
        type: "corrupted_type" as never,
        clientTime: new Date(),
        serverTime: new Date(),
        data: {},
      },
    ]);

    const listRes = await listSessionsRoute();
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.sessions).toHaveLength(1);

    const detailRes = await sessionDetailRoute(
      new NextRequest(`http://localhost/api/reviewer/sessions/${session!._id!.toString()}`),
      { params: Promise.resolve({ id: session!._id!.toString() }) }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.events).toHaveLength(1);
    expect(detailData.telemetryWarnings).toBe(1);
  });
});
