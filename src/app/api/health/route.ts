import { databaseAnswers } from "@/db/client";

export const dynamic = "force-dynamic";

/**
 * /api/health        the process is up (liveness: restart it when this fails)
 * /api/health?ready  it can also reach the database (readiness: send it no
 *                    traffic while this fails, but do not restart it)
 */
export async function GET(request: Request) {
  const ready = !new URL(request.url).searchParams.has("ready") || (await databaseAnswers());
  return Response.json({ ok: ready }, { status: ready ? 200 : 503, headers: { "cache-control": "no-store" } });
}
