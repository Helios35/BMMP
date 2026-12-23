"use server";

import { revalidatePath } from "next/cache";

import {
  mayTakeMobilityAction,
  rolesForMobilityAction,
  type MobilityAction,
} from "@/domain/access/mobility-actions";
import type { AppRoute } from "@/domain/access/routes";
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

import {
  packetChoicesSchema,
  packetSheetInputSchema,
  swapRecordInputSchema,
} from "./schemas";
import {
  issuePacketFor,
  previewPacketFor,
  readPacketSheet,
  type PacketPreview,
  type PacketSheetRead,
} from "./server/air-travel";
import { issueSwapRecordFor } from "./server/swap-records";

/**
 * **Swap record** on `/batteries/[id]` and **Make air travel packet** on
 * `/catalog/[id]` — Rules 11.10, 11.13–11.20; `TECHNICAL_SPEC.md` §7.3
 * (`issueSwapRecord`, `makeAirTravelPacket`; P1, P4, P6).
 *
 * `/catalog/[id]` is a read route for every role, so making a packet is a
 * write on a read route — `requireActionOn` and the mobility action map,
 * never a new route capability. Every refusal is audited, and so is every
 * packet that stops (Rules 11.17, 12.6).
 */

function refusal(action: MobilityAction, what: string): string {
  const names = rolesForMobilityAction(action).map((role) => ROLE_LABELS[role]);
  return `Your role can't ${what} (Rule 11.20). ${names.join(", ")} can.`;
}

async function guarded(
  route: AppRoute,
  action: MobilityAction,
  attempted: string,
  what: string,
) {
  return requireActionOn(
    route,
    attempted,
    (role) => mayTakeMobilityAction(role, action),
    refusal(action, what),
  );
}

/** **Swap record** — issue it and open it (Rule 11.10; UX §3.7). */
export async function issueSwapRecord(
  input: unknown,
): Promise<ActionResult<{ readonly documentRenderId: string }>> {
  const guard = await guarded(
    "/batteries/[id]",
    "issue_swap_record",
    "issueSwapRecord",
    "issue a swap record",
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = swapRecordInputSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The record could not be read.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    const issued = await issueSwapRecordFor(
      ctx,
      parsed.data.batteryRecordId,
      nowIso(),
      await requestAttribution(),
    );
    revalidatePath(`/batteries/${parsed.data.batteryRecordId}`);
    return actionSucceeded({ documentRenderId: issued.documentRender.id });
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}

/** The packet sheet opens on this: the recall check and the questions asked. */
export async function readAirTravelPacketSheet(
  input: unknown,
): Promise<ActionResult<PacketSheetRead>> {
  const guard = await guarded(
    "/catalog/[id]",
    "make_air_travel_packet",
    "readAirTravelPacketSheet",
    "make an air travel packet",
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = packetSheetInputSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The catalog entry could not be read.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    return actionSucceeded(
      await readPacketSheet(ctx, parsed.data.catalogEntryId, nowIso()),
    );
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}

/** The outcome, the energy calculation and what stops it — before Issue packet. */
export async function previewAirTravelPacket(
  input: unknown,
): Promise<ActionResult<PacketPreview>> {
  const guard = await guarded(
    "/catalog/[id]",
    "make_air_travel_packet",
    "previewAirTravelPacket",
    "make an air travel packet",
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = packetChoicesSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The answers could not be read.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    const { catalogEntryId, ...choices } = parsed.data;
    return actionSucceeded(
      await previewPacketFor(
        ctx,
        catalogEntryId,
        choices,
        nowIso(),
        await requestAttribution(),
      ),
    );
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}

/** **Issue packet** — one deliberate act, no draft (Rule 11.18). */
export async function makeAirTravelPacket(
  input: unknown,
): Promise<ActionResult<{ readonly documentRenderId: string }>> {
  const guard = await guarded(
    "/catalog/[id]",
    "make_air_travel_packet",
    "makeAirTravelPacket",
    "make an air travel packet",
  );
  if (!guard.ok) return guard;
  const { ctx } = guard;
  const parsed = packetChoicesSchema.safeParse(input);
  if (!parsed.success) {
    return actionFailed({
      code: "VALIDATION",
      message: "The answers could not be read.",
      correlationId: ctx.correlationId,
    });
  }
  try {
    const { catalogEntryId, ...choices } = parsed.data;
    const issued = await issuePacketFor(
      ctx,
      catalogEntryId,
      choices,
      nowIso(),
      await requestAttribution(),
    );
    revalidatePath(`/catalog/${catalogEntryId}`);
    return actionSucceeded({ documentRenderId: issued.documentRender.id });
  } catch (error) {
    return actionFailedFrom(error, ctx.correlationId);
  }
}
