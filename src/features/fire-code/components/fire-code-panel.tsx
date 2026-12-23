import type { ReactElement, ReactNode } from "react";

import { GatedControl } from "@/components/access/gated-control";
import { formatInstant } from "@/components/extraction-review";
import { ACTION_BUTTON_CLASS, SectionCard } from "@/components/page";
import { StatusBadge } from "@/components/status/status-badge";
import { Button } from "@/components/ui/button";
import {
  controlTreatment,
  controlTreatmentReason,
} from "@/domain/access/control-treatment";
import { mayTakeFireCodeAction } from "@/domain/access/fire-code-actions";
import { capabilityFor } from "@/domain/access/route-capability";
import {
  NO_LIMITS_FOR_METHOD,
  NOT_CHECKED_BY_THE_PLATFORM,
  PERMIT_ON_FILE,
  SITE_SUBJECT,
  noPermitWords,
  quantityText,
  shareStatement,
  statedText,
  type FireCodeLimitLine,
  type FireCodePermitLine,
  type SiteFireCodeReading,
} from "@/domain/fire-code";
import { basisCivilDate } from "@/domain/hazard/words";
import type { RoleCode } from "@/domain/taxonomy/role";
import { cn } from "@/lib/utils";

import {
  AT_LEAST,
  CHECK_NOW,
  FIRE_CODE,
  MISSING_SUFFIX,
  NOT_CHECKED_SUMMARY,
  PANEL_DESCRIPTION,
  PERMIT_THRESHOLD,
  STORAGE_METHOD,
  TAKEN_AT,
  VERSION_IN_FORCE,
} from "../copy";
import { CheckFireCodeButton } from "./check-fire-code-button";

/**
 * The **Fire code** panel — `UX_SPEC.md` §3.9, E-7; Rules 9.8–9.11.
 *
 * One card per site, above the containers table: each limit with the
 * reading, the limit and its unit, the state and the citation; the permit
 * threshold and "Permit on file" or its state; the "Not checked by the
 * platform" items, collapsed; **Check now** (P2, P6) and when the reading was
 * taken. **Every number, unit and citation is the rule's** (Rule 1.23) — this
 * component renders what the reading carries and decides nothing. A gap reads
 * "Can't tell", never "Within". A site with no reading says which input is
 * missing and who can supply it — **never a default number**.
 *
 * P1 reads it. P3, P4 and P5 see it with no live controls: the auditor sees
 * Check now disabled with the reason (E-8a); everyone else sees none.
 */

function checkNowControl(role: RoleCode): ReactNode {
  if (mayTakeFireCodeAction(role, "check_now")) return <CheckFireCodeButton />;
  const reason = controlTreatmentReason(
    controlTreatment({
      role,
      capability: capabilityFor(role, "/containers"),
      isDestructive: false,
      isExportOrPrint: false,
    }),
  );
  if (reason === null) return null;
  return (
    <GatedControl reason={reason}>
      <Button
        type="button"
        variant="outline"
        size="lg"
        aria-disabled="true"
        data-disabled="true"
        data-mutating="true"
        data-fire-code-check-now="true"
        className={cn(ACTION_BUTTON_CLASS, "opacity-60")}
      >
        {CHECK_NOW}
      </Button>
    </GatedControl>
  );
}

function readingText(line: {
  readonly reading: string;
  readonly unit: string;
  readonly missing: number;
  readonly state: string;
}): string {
  const figure = `${quantityText(line.reading)} ${line.unit}`;
  const missing =
    line.missing === 0 ? "" : ` (${MISSING_SUFFIX(line.missing)})`;
  return line.state === "cant_tell"
    ? `${AT_LEAST} ${figure}${missing}`
    : `${figure}${missing}`;
}

function LimitRow({
  line,
}: {
  readonly line: FireCodeLimitLine;
}): ReactElement {
  const subject =
    line.subject.kind === "site" ? SITE_SUBJECT : line.subject.containerCode;
  return (
    <li
      className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0"
      data-fire-code-limit={line.key}
      data-fire-code-subject={
        line.subject.kind === "site" ? "site" : line.subject.containerCode
      }
      data-fire-code-state={line.state}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-strong">{subject}</span>
        <StatusBadge
          system="fire_code_limit_state"
          value={line.state}
          size="sm"
        />
      </div>
      <span className="tabular text-body">
        {`${readingText(line)} against the ${statedText(line.limit)} ${line.unit} limit`}
      </span>
      <span className="text-caption text-muted-foreground">
        {line.citation}
      </span>
      {line.note === null ? null : (
        <span className="text-caption text-muted-foreground">{line.note}</span>
      )}
    </li>
  );
}

function PermitRow({
  permit,
}: {
  readonly permit: FireCodePermitLine;
}): ReactElement {
  return (
    <li
      className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0"
      data-fire-code-permit={permit.state}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-strong">{PERMIT_THRESHOLD}</span>
        <StatusBadge
          system="fire_code_limit_state"
          value={permit.state}
          size="sm"
        />
      </div>
      <span className="tabular text-body">
        {`${readingText({ ...permit, state: permit.measuredState })} against ${statedText(permit.threshold)} ${permit.unit}`}
        <span className="text-caption text-muted-foreground">{` · ${permit.citation}`}</span>
      </span>
      {permit.permitNotInForce === null ? null : (
        <span className="text-body" data-fire-code-permit-not-in-force="true">
          {`Recorded: ${noPermitWords(permit.permitNotInForce)}`}
        </span>
      )}
      {permit.permit === null ? null : (
        <span className="text-body" data-fire-code-permit-number="true">
          {`${PERMIT_ON_FILE}: ${permit.permit.number}, issued by ${permit.permit.issuedBy} on ${basisCivilDate(permit.permit.issuedOn)}`}
        </span>
      )}
    </li>
  );
}

function SiteReadingCard({
  entry,
  control,
}: {
  readonly entry: SiteFireCodeReading;
  readonly control: ReactNode;
}): ReactElement {
  const build = entry.build;
  return (
    <SectionCard
      title={
        <span className="break-words">{`${FIRE_CODE} — ${entry.label}`}</span>
      }
      description={PANEL_DESCRIPTION}
      // Check now sits in the card's header, not in a row of its own: the
      // table starts below this panel, so every row here pushes it down.
      {...(control === null ? {} : { action: <div>{control}</div> })}
      dataAttributes={{
        "data-fire-code-panel": entry.site.key,
        "data-fire-code-reading": build.ok
          ? build.outcome.result.state
          : build.reason,
      }}
    >
      {!build.ok ? (
        <div
          className="flex flex-col gap-2"
          data-fire-code-missing={build.reason}
        >
          {build.version === null ? null : (
            <p className="text-body">
              {`${VERSION_IN_FORCE}: ${build.version.citation} (${build.version.versionLabel})`}
            </p>
          )}
          <p className="text-body-strong">{build.words}</p>
          <p className="text-body text-muted-foreground">{build.fixer}</p>
        </div>
      ) : (
        <ReadingBody entry={entry} />
      )}
    </SectionCard>
  );
}

function ReadingBody({
  entry,
}: {
  readonly entry: SiteFireCodeReading;
}): ReactElement | null {
  if (!entry.build.ok) return null;
  const reading = entry.build.outcome.result;
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="text-label text-foreground">{VERSION_IN_FORCE}</dt>
          <dd
            className="text-body-strong break-words"
            data-fire-code-version="true"
          >
            {`${reading.version.citation} (${reading.version.versionLabel})`}
          </dd>
          <dd className="text-caption text-muted-foreground">
            {reading.version.edition}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-label text-foreground">{STORAGE_METHOD}</dt>
          <dd className="text-body-strong">{reading.methodLabel}</dd>
          <dd className="text-caption text-muted-foreground">
            {reading.methodCitation}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-label text-foreground">{TAKEN_AT}</dt>
          <dd
            className="tabular text-body-strong"
            data-fire-code-taken-at="true"
          >
            {/* In the site's own zone (Rule 4.29). */}
            {formatInstant(reading.takenAt, entry.site.timeZone)}
          </dd>
          <dd className="text-caption text-muted-foreground">
            {shareStatement(reading.share.words)}
          </dd>
        </div>
      </dl>
      <ul className="flex list-none flex-col gap-3">
        {reading.limits.map((line) => (
          <LimitRow
            key={`${line.key}-${line.subject.kind === "site" ? "site" : line.subject.containerId}`}
            line={line}
          />
        ))}
        {reading.permit === null ? null : <PermitRow permit={reading.permit} />}
      </ul>
      {reading.noLimitsForMethod ? (
        <p className="max-w-[72ch] text-body" data-fire-code-no-limits="true">
          {`${NO_LIMITS_FOR_METHOD} (${reading.methodCitation})`}
        </p>
      ) : null}
      <details
        className="rounded-md border border-border p-3"
        data-fire-code-not-checked="true"
      >
        <summary className="min-h-11 cursor-pointer content-center text-label">
          {NOT_CHECKED_SUMMARY(reading.notChecked.length)}
        </summary>
        <ul className="mt-2 flex list-none flex-col gap-2">
          {reading.notChecked.map((item, index) => (
            <li key={String(index)} className="flex flex-col gap-1">
              <span className="text-body">{item.text}</span>
              <span className="text-caption text-muted-foreground">
                {`${NOT_CHECKED_BY_THE_PLATFORM} · ${item.citation}`}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function FireCodePanel({
  readings,
  role,
}: {
  readonly readings: readonly SiteFireCodeReading[];
  readonly role: RoleCode;
}): ReactElement {
  const control = checkNowControl(role);
  return (
    <section
      aria-label={FIRE_CODE}
      className="flex flex-col gap-3"
      data-fire-code="true"
    >
      {readings.map((entry) => (
        <SiteReadingCard key={entry.site.key} entry={entry} control={control} />
      ))}
    </section>
  );
}
