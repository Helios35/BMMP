"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { mayFetchTesterReading } from "@/domain/access/health-tester-actions";
import { requestAttribution } from "@/features/intake/server/session-action";
import {
  actionFailed,
  actionFailedFrom,
  actionSucceeded,
  type ActionResult,
} from "@/lib/action-result";
import { requireActionOn } from "@/lib/auth/guard";
import { recordNotFound } from "@/lib/auth/record-denial";
import { NotFoundError } from "@/lib/errors";

import { FETCH_REFUSED } from "./copy";
import {
  fetchTesterReadingFor,
  type FetchOutcome,
} from "./server/fetch-reading";

/**
 * `fetchTesterReading` — `TECHNICAL_SPEC.md` §7.3; Rule 11.26. P1, P4, P6.
 *
 * Thin, as every action here is: the guard on the one role map, zod, the work
 * in `./server`, an `ActionResult`, and a revalidation of the record.
 */

const inputSchema = z.object({
  batteryRecordId: z
    .string()
    .trim()
    .min(1, "This battery record could not be found."),
});

export async function fetchTesterReading(
  input: unknown,
): Promise<ActionResult<{ readonly outcome: FetchOutcome }>> {
  const guard = await requireActionOn(
    "/batteries/[id]",
    "fetchTesterReading",
    mayFetchTesterReading,
    FETCH_REFUSED,
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message:
        parsed.error.issues[0]?.message ??
        "This battery record could not be found.",
      correlationId: ctx.correlationId,
    });
  }

  const { batteryRecordId } = parsed.data;
  try {
    const result = await fetchTesterReadingFor(
      ctx,
      batteryRecordId,
      await requestAttribution(),
    );
    if (result.outcome === "recorded") {
      revalidatePath(`/batteries/${batteryRecordId}`);
    }
    return actionSucceeded(result);
  } catch (error) {
    if (error instanceof NotFoundError) {
      await recordNotFound(ctx, "battery_record", batteryRecordId);
    }
    return actionFailedFrom(error, ctx.correlationId);
  }
}
