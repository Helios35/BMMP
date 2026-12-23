import "server-only";

import { data } from "@/data";
import type { Page, RequestContext } from "@/data/contracts";
import {
  toPageRequest,
  type ListQuery,
} from "@/components/record-table/list-url";
import { basisCivilDate, basisDay } from "@/domain/hazard/words";
import { formatAddressLine } from "@/domain/storage/sites";
import { EVIDENCE_PACK_STATUS_LABELS } from "@/domain/taxonomy/evidence-pack-status";
import { isAppError } from "@/lib/errors";
import type { EvidencePack } from "@/types/evidence";
import type { TimeZone } from "@/types/common";

import { ALL_SITES, NO_GRANT } from "../copy";

/**
 * The Evidence packs tab — `UX_SPEC.md` §3.20; Rules 9.12, 9.14.
 *
 * The organization's packs, newest first: scope, period, prepared for,
 * issued by and when, status. **P5 sees only the packs prepared for their
 * grant** — the adapter holds that line, not this reader (Rule 9.14).
 */

/** A search reads every pack at once — an organization makes a handful a year. */
const SEARCH_LIMIT = 500;

export interface PackRowView {
  readonly id: string;
  readonly documentRenderId: string;
  readonly scope: string;
  readonly period: string;
  readonly preparedFor: string;
  readonly issued: string;
  readonly status: EvidencePack["status"];
}

export interface PacksTab {
  readonly rows: readonly PackRowView[];
  readonly total: number;
  readonly error?: { readonly message: string; readonly correlationId: string };
}

/** A search matches what the row shows, and nothing the reader can't see. */
function matches(row: PackRowView, search: string): boolean {
  return [
    row.scope,
    row.period,
    row.preparedFor,
    row.issued,
    EVIDENCE_PACK_STATUS_LABELS[row.status],
  ].some((text) => text.toLowerCase().includes(search));
}

async function nameOf(
  ctx: RequestContext,
  userId: string | null,
): Promise<string | null> {
  if (userId === null) return null;
  const user = await data.users.get(ctx, userId);
  return user?.fullName ?? user?.email ?? null;
}

export async function readPacksTab(
  ctx: RequestContext,
  query: ListQuery,
  timeZone: TimeZone,
): Promise<PacksTab> {
  const page = toPageRequest(query);
  const search = query.q?.trim().toLowerCase() ?? "";
  let result: Page<EvidencePack>;
  try {
    result = await data.evidencePacks.list(
      ctx,
      search === "" ? page : { limit: SEARCH_LIMIT },
    );
  } catch (error) {
    if (!isAppError(error) || error.code !== "INTEGRATION") throw error;
    return {
      rows: [],
      total: 0,
      error: {
        message: error.userMessage,
        correlationId: error.correlationId ?? ctx.correlationId,
      },
    };
  }
  const rows: PackRowView[] = [];
  for (const pack of result.items) {
    const membership =
      pack.preparedForMembershipId === null
        ? null
        : await data.memberships.get(ctx, pack.preparedForMembershipId);
    const preparedFor =
      membership === null
        ? NO_GRANT
        : ((await nameOf(ctx, membership.userId)) ??
          membership.invitedEmail ??
          NO_GRANT);
    const issuedBy = (await nameOf(ctx, pack.requestedBy)) ?? "Not recorded";
    rows.push({
      id: pack.id,
      documentRenderId: pack.documentRenderId,
      scope:
        pack.siteAddress === null
          ? ALL_SITES
          : formatAddressLine(pack.siteAddress),
      period: `${basisCivilDate(pack.periodStartOn)} to ${basisCivilDate(pack.periodEndOn)}`,
      preparedFor,
      issued: `${issuedBy}, ${basisDay(pack.requestedAt, timeZone)}`,
      status: pack.status,
    });
  }
  if (search === "") return { rows, total: result.total };
  const found = rows.filter((row) => matches(row, search));
  const offset = page.offset ?? 0;
  return {
    rows: found.slice(offset, offset + page.limit),
    total: found.length,
  };
}
