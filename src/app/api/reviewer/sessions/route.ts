import { listSessions } from "@/controllers/reviewerController";

export async function GET() {
  const result = await listSessions();
  return Response.json(result.body, { status: result.status });
}
