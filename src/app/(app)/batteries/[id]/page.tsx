import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReadOnlyBanner } from "@/components/access/read-only-banner";
import { PageShell } from "@/components/page";
import {
  decodeListQuery,
  encodeListQuery,
} from "@/components/record-table/list-url";
import { data } from "@/data";
import { showsReadOnlyBanner } from "@/domain/access/control-treatment";
import { mayTakeMobilityAction } from "@/domain/access/mobility-actions";
import { SwapRecordButton } from "@/features/mobility/components/swap-record-button";
import { readSwapRecordState } from "@/features/mobility/server/swap-records";
import { canWriteRoute } from "@/domain/access/route-capability";
import { APP_ROUTE_NAMES } from "@/domain/access/routes";
import { resolveIntakeStep } from "@/domain/intake/steps";
import {
  DdrBlockNotice,
  RECORD_ACTIONS_ANCHOR,
} from "@/features/battery-record/ddr-block-notice";
import { DocumentsTab } from "@/features/battery-record/documents-tab";
import { UNPLACED_RECORD_TIME_ZONE } from "@/features/battery-record/format-instant";
import { HistoryTab } from "@/features/battery-record/history-tab";
import { OverviewTab } from "@/features/battery-record/overview-tab";
import { PhotosTab } from "@/features/battery-record/photos-tab";
import { readReassessmentSuggestions } from "@/features/photo-checks/server/suggestions";
import { suggestionsView } from "@/features/photo-checks/suggestion-view";
import { RecordActions } from "@/features/battery-record/record-actions";
import { RecordHeader } from "@/features/battery-record/record-header";
import {
  activeRecordTab,
  RECORD_TAB_SPEC,
  RecordTabs,
} from "@/features/battery-record/record-tabs";
import { intakeStepHref } from "@/features/intake/components/intake-hrefs";
import { LoggedToast } from "@/features/intake/components/logged-toast";
import { Breadcrumbs } from "@/features/shell/chrome/breadcrumbs";
import { breadcrumbTrail } from "@/features/shell/navigation/breadcrumb-ancestors";
import type { RequestContext } from "@/data/contracts";
import { requireRoute } from "@/lib/auth/guard";
import { recordNotFound } from "@/lib/auth/record-denial";
import { nowIso, resolveRequestContext } from "@/lib/auth/session";
import type { BatteryRecord } from "@/types/battery-record";

/**
 * `/batteries/[id]` — `UX_SPEC.md` §3.7.
 *
 * **All four tabs render, and the four write paths are live for P1 and P6**
 * through `RecordActions`: edit assessed condition, re-run catalog matching,
 * attach a photo, void. Each is a dialog over a Server Action in
 * `src/features/battery-record/actions.ts`; the page passes the record and its
 * current assessment and makes no write decision itself. E-8a's auditor
 * branch is unchanged — a disabled control has no handler to call.
 *
 * ## The cross-tenant path
 *
 * A record belonging to another organisation returns `null` from the adapter,
 * exactly as an absent one does, and this page calls `notFound()` for both.
 * **There is no organisation comparison anywhere in this file**: the seam has
 * already made the decision, and a screen that repeated it would eventually
 * drift from it. That is what makes Rule 1.2 structural rather than a habit —
 * another tenant's record is byte-identical to one that never existed, and
 * existence is never disclosed.
 *
 * ## What this route never renders
 *
 * No format band and no single organisation-wide size or format value
 * (`SITE_ARCHITECTURE.md` §7.6b). No `[B2]` hazard surface: the slot is reserved
 * on the Overview tab and renders literally nothing. **No probability,
 * percentage, likelihood or chance of anything, anywhere** (Rule 1.25).
 */

/**
 * The browser tab carries the record number, and nothing else.
 *
 * **It resolves the session rather than calling the guard.** Next renders
 * `generateMetadata` and the page in parallel, and a second `requireRoute` on
 * one request would write a second denial `audit_event` for a single attempt —
 * denials are evidence, and a doubled count is a wrong record rather than a
 * redundant one (Rules 12.6, 1.16). The page's own guard is the access decision;
 * this only needs a context to read with, and it has none when the caller is
 * signed out. `resolveRequestContext` is request-cached, so this costs nothing.
 *
 * **A title is not an existence oracle**: an id that resolves to nothing gets
 * the route's own name and discloses nothing about the record (Rule 1.2).
 */
/** Bounded read — a record carries a handful of recalls. */
const CONFIRMED_RECALL_LIMIT = 50;

export async function generateMetadata({
  params,
}: PageProps<"/batteries/[id]">): Promise<Metadata> {
  const fallback: Metadata = { title: APP_ROUTE_NAMES["/batteries/[id]"] };

  const resolution = await resolveRequestContext();
  if (resolution.kind !== "resolved") return fallback;

  const { id } = await params;
  const record = await data.batteryRecords.get(resolution.session.ctx, id);
  return record === null ? fallback : { title: record.recordNumber };
}

export default async function BatteryRecordPage({
  params,
  searchParams,
}: PageProps<"/batteries/[id]">) {
  const { ctx, capability } = await requireRoute("/batteries/[id]");
  const { id } = await params;

  const record = await data.batteryRecords.get(ctx, id);
  if (record === null) {
    // Denials are evidence (Rules 1.16, 12.6), and this row is deliberately
    // identical whether the record is absent or belongs to another tenant.
    await recordNotFound(ctx, "battery_record", id);
    notFound();
  }

  const asOf = nowIso();
  const basePath = `/batteries/${record.id}`;
  const query = decodeListQuery(await searchParams, RECORD_TAB_SPEC);
  const tab = activeRecordTab(query);

  const container =
    record.containerId === null
      ? null
      : await data.containers.get(ctx, record.containerId);

  const clock =
    container === null
      ? undefined
      : (
          await data.storageClocks.list(ctx, {
            containerId: container.id,
            limit: 1,
          })
        ).items[0];

  // The zone every absolute instant on this screen is read in (Rule 4.29). A
  // record with no placement has no site, and the fallback is stated beside the
  // value rather than assumed.
  const timeZone = container?.siteTimeZone ?? UNPLACED_RECORD_TIME_ZONE;

  const assessments = await data.damageAssessments.list(ctx, {
    batteryRecordId: record.id,
    limit: 50,
  });
  const currentAssessment = [...assessments.items]
    .filter((assessment) => assessment.status !== "superseded")
    .sort((a, b) => b.assessedAt.localeCompare(a.assessedAt))[0];

  // Rule 6.9 — the citation the record's condition rule version carries, read
  // only where there is a block to cite it on.
  const blocked = record.ddrFlags.length > 0 || record.isAirTransportProhibited;
  const conditionCitation =
    blocked && record.conditionRuleVersionId !== null
      ? ((await data.ruleVersions.get(ctx, record.conditionRuleVersionId))
          ?.citation ?? null)
      : null;

  const canReassess = canWriteRoute(ctx.role, "/batteries/[id]");
  // Rule 6.25 — what a re-assessment would show: proposals on photos attached
  // since, which no assessment on the record has decided.
  const reassessmentSuggestions = canReassess
    ? suggestionsView(
        await readReassessmentSuggestions(ctx, {
          intakeSessionId: record.intakeSessionId,
          assessments: assessments.items,
          decisions: [],
        }),
        new Map(),
      )
    : undefined;
  // §2.6 — a recall is named as a recall, by its number.
  const confirmedRecalls = record.ddrFlags.includes("recalled")
    ? (
        await data.recalls.listMatches(ctx, {
          batteryRecordId: record.id,
          status: "confirmed_match",
          limit: CONFIRMED_RECALL_LIMIT,
        })
      ).items.map((match) => match.recallNumber ?? match.providerRecordId)
    : [];
  const recordActions = (
    <RecordActions
      role={ctx.role}
      capability={capability}
      recordId={record.id}
      record={record}
      {...(currentAssessment === undefined ? {} : { currentAssessment })}
      {...(reassessmentSuggestions === undefined
        ? {}
        : { suggestions: reassessmentSuggestions })}
    />
  );

  const documentsHref = encodeListQuery(
    basePath,
    query,
    { tab: "documents" },
    RECORD_TAB_SPEC,
  );

  const resumeIntakeHref = await resumeIntakeHrefFor(ctx, record);

  // Rule 11.10; UX §3.7 — the swap record, for P1, P4 and P6, in the header
  // a person lands on right after logging (beside the toast's Log another)
  // and on the Documents tab. It says which input is unfinished, if one is.
  const swapRecord = mayTakeMobilityAction(ctx.role, "issue_swap_record")
    ? await readSwapRecordState(ctx, record.id)
    : null;

  return (
    <PageShell>
      {/* "Battery logged" with **Log another**, fired once from `?logged=1`
          after `confirmIntake` redirects here; the parameter is stripped
          (`UX_SPEC.md` §6.1 puts a toast on the destination). */}
      <LoggedToast containerId={record.containerId} />
      <RecordHeader
        record={record}
        container={container}
        clock={clock}
        role={ctx.role}
        documentsHref={documentsHref}
        resumeIntakeHref={resumeIntakeHref}
        breadcrumbs={
          <Breadcrumbs
            crumbs={breadcrumbTrail(
              "/batteries/[id]",
              ctx.role,
              record.recordNumber,
            )}
          />
        }
        notice={
          <>
            {/* Pinned directly below the title, in §2.9's slot. The decision is
                the domain's, not this page's. */}
            {showsReadOnlyBanner({
              role: ctx.role,
              routeHasMutatingControls: true,
            }) ? (
              <ReadOnlyBanner />
            ) : null}

            {/* Persistent on every tab, and non-dismissible for every role
                including P6 (Rules 6.8, 6.17). */}
            <DdrBlockNotice
              record={record}
              assessment={currentAssessment}
              citation={conditionCitation}
              canReassess={canReassess}
              confirmedRecalls={confirmedRecalls}
            />

            {/* E-8a's disabled controls sit inside the header rather than in a
                row of their own between the block and the tabs. Every mutating
                affordance on this record is then in one place, which is what an
                auditor is on this screen to find. */}
            {canReassess ? (
              // The DDR notice's re-assess path scrolls here (P1, P6).
              <div id={RECORD_ACTIONS_ANCHOR} className="scroll-mt-24">
                {recordActions}
              </div>
            ) : (
              recordActions
            )}
            {swapRecord === null ? null : (
              <div data-swap-record-slot="header">
                <SwapRecordButton
                  batteryRecordId={record.id}
                  blockedReason={swapRecord.blockerWords}
                  variant="outline"
                />
              </div>
            )}
          </>
        }
      />

      <RecordTabs basePath={basePath} query={query} active={tab} />

      {tab === "overview" ? (
        <OverviewTab ctx={ctx} record={record} asOf={asOf} />
      ) : null}
      {tab === "photos" ? (
        <PhotosTab ctx={ctx} record={record} timeZone={timeZone} />
      ) : null}
      {tab === "documents" ? (
        <DocumentsTab ctx={ctx} record={record} timeZone={timeZone} />
      ) : null}
      {tab === "history" ? (
        <HistoryTab ctx={ctx} record={record} timeZone={timeZone} />
      ) : null}
    </PageShell>
  );
}

/**
 * **Resume intake** — Flow A-a, from the record side.
 *
 * A record still `draft` or `pending_review` whose intake session is open is
 * an intake a person can pick up, and the link goes to the step the session
 * is actually on (`resolveIntakeStep`, T-53) — never ahead of it. Rendered
 * only for a role holding `write` on `/batteries/new` (P1, P6): no other role
 * is offered a link it would be redirected away from (§5.3(7), E-11).
 */
async function resumeIntakeHrefFor(
  ctx: RequestContext,
  record: BatteryRecord,
): Promise<string | null> {
  if (!canWriteRoute(ctx.role, "/batteries/new")) return null;
  if (record.status !== "draft" && record.status !== "pending_review")
    return null;
  if (record.intakeSessionId === null) return null;

  const session = await data.intakeSessions.get(ctx, record.intakeSessionId);
  if (
    session === null ||
    session.status === "completed" ||
    session.status === "abandoned"
  ) {
    return null;
  }
  const step = resolveIntakeStep(session);
  return step === "complete" ? null : intakeStepHref(session.id, step);
}
