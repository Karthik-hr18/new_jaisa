import { getSessionDetail } from "@/controllers/reviewerController";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = await getSessionDetail({ id });
  return Response.json(result.body, { status: result.status });
}
