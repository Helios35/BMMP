import "server-only";

import { data } from "@/data";
import type {
  EvidencePackGrant,
  EvidencePackSource,
  IssuedEvidencePack,
  RequestContext,
  StorageWriteAttribution,
} from "@/data/contracts";
import {
  buildEvidencePackContent,
  evidencePackInputs,
  type EvidencePackContent,
  type EvidencePackRows,
} from "@/domain/evidence";
import type { RuleOutcome } from "@/domain/rules/outcome";
import { civilDateInZone } from "@/domain/storage/clock-display";
import { formatAddressLine, organizationSites } from "@/domain/storage/sites";
import { composeEvidencePack } from "@/features/documents/server/compose";
import { ValidationError } from "@/lib/errors";
import type {
  IsoDate,
  IsoTimestamp,
  PostalAddress,
  Uuid,
} from "@/types/common";

/**
 * Making an evidence pack — Rules 9.12–9.14; `UX_SPEC.md` §3.20.
 *
 * **The adapter fetches; the domain decides; the adapter writes.** One read
 * of what the organization's records are, the readings taken at the instant
 * asked for, and the one builder. The dialog previews exactly what Issue pack
 * would issue: both run this path, and issuing re-checks on the server that
 * nothing it read has changed. **Nothing is invented and no gap is filled**
 * (Rule 9.3).
 */

export interface PackChoices {
  /** A site by its key, or `null` for all of the organization's sites. */
  readonly siteKey: string | null;
  readonly startOn: IsoDate;
  readonly endOn: IsoDate;
  readonly preparedForMembershipId: Uuid | null;
}

export interface PackFormOptions {
  readonly sites: readonly { readonly key: string; readonly label: string }[];
  readonly grants: readonly EvidencePackGrant[];
  /** Today, in the organization's zone — the latest a period may end. */
  readonly today: IsoDate;
}

export type PackPreview =
  | { readonly kind: "refused"; readonly words: string }
  | { readonly kind: "ready"; readonly content: EvidencePackContent };

function rowsOf(source: EvidencePackSource): EvidencePackRows {
  return {
    organization: source.fireCode.organization,
    containers: source.fireCode.containers,
    records: source.fireCode.records,
    profiles: source.fireCode.profiles,
    candidates: source.fireCode.candidates,
    jurisdictionChain: source.fireCode.jurisdictionChain,
    clocks: source.clocks,
    alerts: source.alerts,
    damageAssessments: source.damageAssessments,
    recallMatches: source.recallMatches,
    rankings: source.rankings,
    shipments: source.shipments,
    documents: source.documents,
    users: source.users,
    grants: source.grants,
    emergencyIntervalMonths:
      source.emergencyConfiguration.reverificationIntervalMonths,
  };
}

/** The sites, grants and today the Make evidence pack dialog offers. P2, P6. */
export async function readPackFormOptions(
  ctx: RequestContext,
  at: IsoTimestamp,
): Promise<PackFormOptions> {
  const source = await data.evidencePacks.source(ctx, at);
  const organization = source.fireCode.organization;
  return {
    sites: organizationSites(organization, source.fireCode.containers).map(
      (site) => ({ key: site.key, label: formatAddressLine(site.address) }),
    ),
    grants: source.grants,
    today: civilDateInZone(at, organization.timeZone),
  };
}

type Built =
  | { readonly kind: "refused"; readonly words: string }
  | {
      readonly kind: "ready";
      readonly source: EvidencePackSource;
      readonly siteAddress: PostalAddress | null;
      readonly outcome: RuleOutcome<EvidencePackContent>;
    };

async function build(
  ctx: RequestContext,
  choices: PackChoices,
  at: IsoTimestamp,
): Promise<Built> {
  const source = await data.evidencePacks.source(ctx, at);
  const organization = source.fireCode.organization;
  const today = civilDateInZone(at, organization.timeZone);
  if (choices.startOn > choices.endOn) {
    return { kind: "refused", words: "The period starts after it ends." };
  }
  if (choices.endOn > today) {
    return {
      kind: "refused",
      words:
        "The period can't end after today — a pack lists records that exist.",
    };
  }
  const configuration = source.configuration;
  const inputs = evidencePackInputs(rowsOf(source), {
    siteKey: choices.siteKey,
    startOn: choices.startOn,
    endOn: choices.endOn,
    preparedForMembershipId: choices.preparedForMembershipId,
    madeByUserId: ctx.userId,
    issuedAt: at,
    configuration,
  });
  if (!inputs.ok) return { kind: "refused", words: inputs.words };
  const content = buildEvidencePackContent(inputs.inputs);
  if (!content.ok) return { kind: "refused", words: content.words };
  const site =
    choices.siteKey === null
      ? null
      : (organizationSites(organization, source.fireCode.containers).find(
          (candidate) => candidate.key === choices.siteKey,
        ) ?? null);
  return {
    kind: "ready",
    source,
    siteAddress: site?.address ?? null,
    outcome: content.outcome,
  };
}

/** What the dialog shows before issuing — each T-74 section, filled or a gap (Rule 9.12). */
export async function readPackPreview(
  ctx: RequestContext,
  choices: PackChoices,
  at: IsoTimestamp,
): Promise<PackPreview> {
  const built = await build(ctx, choices, at);
  return built.kind === "refused"
    ? built
    : { kind: "ready", content: built.outcome.result };
}

/** **Issue pack** — one deliberate act, no draft (Rule 9.12). */
export async function issuePackFor(
  ctx: RequestContext,
  choices: PackChoices,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
): Promise<IssuedEvidencePack> {
  const built = await build(ctx, choices, at);
  if (built.kind !== "ready") {
    throw new ValidationError({
      userMessage: built.words,
      correlationId: ctx.correlationId,
      context: { rule: "9.12" },
    });
  }
  return data.evidencePacks.issue(ctx, {
    siteKey: choices.siteKey,
    siteAddress: built.siteAddress,
    periodStartOn: choices.startOn,
    periodEndOn: choices.endOn,
    preparedForMembershipId: choices.preparedForMembershipId,
    pack: built.outcome,
    compose: composeEvidencePack({
      content: built.outcome,
      timeZone: built.source.fireCode.organization.timeZone,
    }),
    at,
    attribution,
  });
}
