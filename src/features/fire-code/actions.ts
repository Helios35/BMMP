"use server";

import { revalidatePath } from "next/cache";

import { data } from "@/data";
import {
  mayTakeFireCodeAction,
  rolesForFireCodeAction,
  type FireCodeAction,
} from "@/domain/access/fire-code-actions";
import { organizationSites } from "@/domain/storage/sites";
import { ROLE_LABELS } from "@/domain/taxonomy/role";
import { requestAttribution } from "@/features/intake/server/session-action";
import {
  actionFailed,
  actionFailedFrom,
  actionSucceeded,
  type ActionResult,
} from "@/lib/action-result";
import { requireActionOn } from "@/lib/auth/guard";
import { nowIso } from "@/lib/auth/session";

import { checkNowSchema, recordProfileSchema } from "./schemas";
import { checkFireCodeFor } from "./server/check";

/**
 * The fire-code Server Actions — Rules 9.6, 9.10, 9.14; `UX_SPEC.md` §3.9,
 * §3.17.
 *
 * Thin, as every action is: (1) the guard — the route the control sits on is
 * one the role reads, and the fire-code action map lets it act, and a refusal
 * is audited (Rule 9.14); (2) zod; (3) the write through `src/data` and the
 * check in `./server/check.ts`; (4) `ActionResult`, never a throw across the
 * boundary; (5) revalidate. **Nothing is optimistic.**
 */

function refusal(action: FireCodeAction): string {
  const names = rolesForFireCodeAction(action).map((role) => ROLE_LABELS[role]);
  return action === "check_now"
    ? `Your role cannot run a fire-code check (Rule 9.14). ${names.join(" or ")} can.`
    : `Your role cannot record a site's fire-code profile (Rule 9.14). ${names.join(" or ")} can.`;
}

/** Record a site's storage method and permit, then re-check the site (Rules 9.6, 9.10). */
export async function recordFireCodeProfile(
  input: unknown,
): Promise<ActionResult<{ readonly profileId: string }>> {
  const guard = await requireActionOn(
    "/settings/organization",
    "recordFireCodeProfile",
    (role) => mayTakeFireCodeAction(role, "record_profile"),
    refusal("record_profile"),
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = recordProfileSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The profile could not be read. Nothing was saved.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    const organization = await data.organizations.get(ctx, ctx.organizationId);
    const containers = await data.containers.list(ctx, { limit: 200 });
    const site =
      organization === null
        ? undefined
        : organizationSites(organization, containers.items).find(
            (candidate) => candidate.key === parsed.data.siteKey,
          );
    if (site === undefined) {
      return actionFailed({
        code: "VALIDATION",
        message:
          "That isn't one of this organization's sites. Reload and try again.",
        correlationId: ctx.correlationId,
      });
    }
    const at = nowIso();
    const attribution = await requestAttribution();
    const permit = parsed.data.permit;
    const recorded = await data.siteFireProfiles.record(ctx, {
      siteKey: site.key,
      siteAddress: site.address,
      storageMethod: parsed.data.storageMethod,
      permit:
        permit === null
          ? null
          : {
              number: permit.number,
              issuedBy: permit.issuedBy,
              issuedOn: permit.issuedOn,
              expiresOn:
                permit.expiresOn === null || permit.expiresOn === ""
                  ? null
                  : permit.expiresOn,
            },
      note: parsed.data.note,
      at,
      attribution,
    });
    // Rule 9.10 — every profile change re-checks the site.
    await checkFireCodeFor(ctx, at, attribution);
    revalidatePath("/", "layout");
    return actionSucceeded({ profileId: recorded.profile.id });
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}

/** **Check now** on `/containers` — P2 and P6 (Rule 9.10). */
export async function checkFireCodeNow(
  input: unknown,
): Promise<
  ActionResult<{ readonly raised: number; readonly resolved: number }>
> {
  const guard = await requireActionOn(
    "/containers",
    "checkFireCodeNow",
    (role) => mayTakeFireCodeAction(role, "check_now"),
    refusal("check_now"),
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;
  if (!checkNowSchema.safeParse(input).success) {
    return actionFailed({
      code: "VALIDATION",
      message: "Check now could not be started.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    const checked = await checkFireCodeFor(
      ctx,
      nowIso(),
      await requestAttribution(),
    );
    revalidatePath("/", "layout");
    return actionSucceeded({
      raised: checked.raised,
      resolved: checked.resolved,
    });
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}
