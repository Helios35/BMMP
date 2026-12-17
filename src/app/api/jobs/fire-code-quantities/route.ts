import { runFireCodeJob } from "@/features/fire-code/server/check";
import { serveJob } from "@/lib/jobs/serve-job";

/**
 * `POST /api/jobs/fire-code-quantities` — `TECHNICAL_SPEC.md` §7.2; Rules
 * 9.8–9.10; D-82.
 *
 * Re-checks every site with a fire-code profile as T-60 `scheduled_job`,
 * then raises and resolves its `storage_volume` alerts. **A route only**
 * until go-live, as the other jobs are (D-63 #6). `CRON_SECRET` bearer, and
 * nothing else (`serveJob`). A second run over the same readings raises
 * nothing — one alert per site, limit and state.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return serveJob(request, {
    instance: "/api/jobs/fire-code-quantities",
    name: "fire-code-quantities",
    failureDetail:
      "The organizations checked before the failure keep their new alerts; the rest keep their last ones. Run the job again.",
    run: async (correlationId) => {
      const run = await runFireCodeJob(
        { job: "fire-code-quantities", correlationId },
        new Date().toISOString(),
      );
      return { checked: run.checked, raised: run.raised };
    },
  });
}
