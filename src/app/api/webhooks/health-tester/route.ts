import { receiveHealthTesterWebhook } from "@/features/health-tester/server/receive-webhook";

/**
 * `POST /api/webhooks/health-tester` — `TECHNICAL_SPEC.md` §7.2, §12.4. The
 * battery-health tester socket: a signature and no session.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return receiveHealthTesterWebhook(request);
}
