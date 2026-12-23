import type { ReactElement, ReactNode } from "react";
import { FileCheck } from "lucide-react";

import { GatedControl } from "@/components/access/gated-control";
import { ACTION_BUTTON_CLASS, EmptyState } from "@/components/page";
import type { ListQuery } from "@/components/record-table/list-url";
import { RecordTable } from "@/components/record-table/record-table";
import { Button } from "@/components/ui/button";
import type { RequestContext } from "@/data/contracts";
import {
  controlTreatment,
  controlTreatmentReason,
} from "@/domain/access/control-treatment";
import { mayTakeFireCodeAction } from "@/domain/access/fire-code-actions";
import { capabilityFor } from "@/domain/access/route-capability";
import { AUDIT_LIST_SPEC } from "@/features/audit/audit-query";
import { nowIso } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import type { TimeZone } from "@/types/common";

import {
  MAKE_PACK,
  PACKS_CAPTION,
  PACKS_SEARCH_PLACEHOLDER,
  ZERO_PACKS_BODY,
  ZERO_PACKS_FOR_AUDITOR,
  ZERO_PACKS_TITLE,
} from "../copy";
import { readPackFormOptions } from "../server/packs";
import { readPacksTab } from "../server/read-packs";
import { evidencePackColumns } from "./evidence-pack-columns";
import { MakeEvidencePackDialog } from "./make-evidence-pack-dialog";

/**
 * The **Evidence packs** tab on `/audit` — `UX_SPEC.md` §3.20; Rules
 * 9.12–9.14.
 *
 * `RecordTable` of the packs: scope, period, prepared for, issued by and
 * when, status; a row opens its pack at `/documents/[id]`. **Make evidence
 * pack** for P2 and P6; **P5 sees only packs prepared for their grant, with
 * no live controls** — the button disabled with the reason (E-8a).
 */

async function makeControl(ctx: RequestContext): Promise<ReactNode> {
  if (mayTakeFireCodeAction(ctx.role, "make_packs")) {
    const at = nowIso();
    const options = await readPackFormOptions(ctx, at);
    return (
      <MakeEvidencePackDialog
        sites={options.sites}
        grants={options.grants.map((grant) => ({
          membershipId: grant.membershipId,
          label: `${grant.name ?? grant.email}${
            grant.grantScope === null ? "" : ` — ${grant.grantScope}`
          }`,
        }))}
        today={options.today}
        defaultStart={`${options.today.slice(0, 4)}-01-01`}
      />
    );
  }
  const reason = controlTreatmentReason(
    controlTreatment({
      role: ctx.role,
      capability: capabilityFor(ctx.role, "/audit"),
      isDestructive: false,
      isExportOrPrint: false,
    }),
  );
  if (reason === null) return undefined;
  return (
    <GatedControl reason={reason}>
      <Button
        type="button"
        size="lg"
        aria-disabled="true"
        data-disabled="true"
        data-mutating="true"
        data-make-evidence-pack="true"
        className={cn(ACTION_BUTTON_CLASS, "opacity-60")}
      >
        {MAKE_PACK}
      </Button>
    </GatedControl>
  );
}

export async function EvidencePacksTab({
  ctx,
  query,
  timeZone,
}: {
  readonly ctx: RequestContext;
  readonly query: ListQuery;
  readonly timeZone: TimeZone;
}): Promise<ReactElement> {
  const [tab, toolbar] = await Promise.all([
    readPacksTab(ctx, query, timeZone),
    makeControl(ctx),
  ]);
  return (
    <RecordTable
      caption={PACKS_CAPTION}
      columns={evidencePackColumns()}
      rows={tab.rows}
      rowKey={(row) => row.id}
      rowLink={(row) => ({
        kind: "link",
        href: `/documents/${row.documentRenderId}`,
      })}
      total={tab.total}
      query={query}
      querySpec={AUDIT_LIST_SPEC}
      basePath="/audit"
      searchPlaceholder={PACKS_SEARCH_PLACEHOLDER}
      filteredEmpty={{ noun: "evidence packs" }}
      emptyState={
        <EmptyState
          icon={FileCheck}
          title={ZERO_PACKS_TITLE}
          description={
            ctx.role === "auditor" ? ZERO_PACKS_FOR_AUDITOR : ZERO_PACKS_BODY
          }
          dataAttributes={{ "data-evidence-packs-empty": "true" }}
        />
      }
      {...(tab.error === undefined ? {} : { error: tab.error })}
      toolbar={toolbar}
    />
  );
}
