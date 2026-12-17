"use server";

import { revalidatePath } from "next/cache";

import {
  mayTakeFireCodeAction,
  rolesForFireCodeAction,
} from "@/domain/access/fire-code-actions";
import type { EvidencePackContent } from "@/domain/evidence";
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

import { packChoicesSchema } from "./schemas";
import { issuePackFor, readPackPreview } from "./server/packs";

/**
 * **Make evidence pack** and **Issue pack** on `/audit` — Rules 9.12, 9.14;
 * `UX_SPEC.md` §3.20; `SITE_ARCHITECTURE.md` §5.2's note.
 *
 * `/audit` is a read route for P2, **but P2 and P6 make packs there**: a
 * write on a read route, through `requireActionOn` and the fire-code action
 * map — not a new route capability. A refusal is audited (Rule 9.14).
 */

function refusal(): string {
  const names = rolesForFireCodeAction("make_packs").map(
    (role) => ROLE_LABELS[role],
  );
  return `Your role cannot make evidence packs (Rule 9.14). ${names.join(" or ")} can.`;
}

async function guarded(attempted: string) {
  return requireActionOn(
    "/audit",
    attempted,
    (role) => mayTakeFireCodeAction(role, "make_packs"),
    refusal(),
  );
}

export type PackPreviewResult =
  | { readonly kind: "refused"; readonly words: string }
  | { readonly kind: "ready"; readonly content: EvidencePackContent };

/** What the pack would hold, section by section, before issuing (Rule 9.12). */
export async function previewEvidencePack(
  input: unknown,
): Promise<ActionResult<PackPreviewResult>> {
  const guard = await guarded("previewEvidencePack");
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = packChoicesSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The pack's scope and period could not be read.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    return actionSucceeded(await readPackPreview(ctx, parsed.data, nowIso()));
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}

/** **Issue pack** — one deliberate act, no draft (Rule 9.12). */
export async function issueEvidencePack(
  input: unknown,
): Promise<ActionResult<{ readonly documentRenderId: string }>> {
  const guard = await guarded("issueEvidencePack");
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = packChoicesSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The pack's scope and period could not be read.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    const issued = await issuePackFor(
      ctx,
      parsed.data,
      nowIso(),
      await requestAttribution(),
    );
    revalidatePath("/audit");
    return actionSucceeded({ documentRenderId: issued.documentRender.id });
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}
