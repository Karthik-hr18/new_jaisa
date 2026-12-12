import { startSession } from "@/controllers/sessionsController";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = await startSession(body);
  return Response.json(result.body, { status: result.status });
}
