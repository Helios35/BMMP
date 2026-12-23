import "server-only";

import { data } from "@/data";
import type {
  FireCodeSource,
  RequestContext,
  ScheduledJobContext,
  StorageWriteAttribution,
} from "@/data/contracts";
import {
  readFireCodeSites,
  wantedFireCodeAlerts,
  type FireCodeAlertConfiguration,
  type FireCodeAlertDraft,
  type SiteFireCodeReading,
} from "@/domain/fire-code";
import type { IsoTimestamp } from "@/types/common";

/**
 * A fire-code check — Rules 9.8–9.10; D-82.
 *
 * **The adapter fetches; the domain decides; the adapter writes.** One read
 * of what the organization's sites hold, each site read against the version
 * in force there **today in its own zone**, and the `storage_volume` alerts
 * the readings want raised and the rest resolved — through the existing
 * alert rows. A check is run:
 *
 * - by **Check now** (P2, P6) and on every profile change — {@link checkFireCodeFor}
 * - after every write that changes a counted container — {@link recheckFireCodeAfterWrite}
 * - by the scheduled job — {@link runFireCodeJob}
 *
 * **Nothing is blocked** (Rules 4.26, 9.10): a check only reads and raises.
 */

/** Every site's reading as of `at` — what the panels show. Writes nothing. */
export function readingsOf(
  source: FireCodeSource,
  at: IsoTimestamp,
  configuration: FireCodeAlertConfiguration,
): readonly SiteFireCodeReading[] {
  return readFireCodeSites(
    {
      organization: source.organization,
      containers: source.containers,
      records: source.records,
      profiles: source.profiles,
      candidates: source.candidates,
      jurisdictionChain: source.jurisdictionChain,
    },
    at,
    configuration,
  );
}

/** The alerts every site's reading wants open (Rule 9.10). */
export function wantedAlertsOf(
  readings: readonly SiteFireCodeReading[],
): readonly FireCodeAlertDraft[] {
  return readings.flatMap((entry) =>
    entry.build.ok ? wantedFireCodeAlerts(entry.build.outcome.result) : [],
  );
}

/** Read every site now, without writing — `/containers`, `/containers/[id]`, Settings. */
export async function readFireCodeReadings(
  ctx: RequestContext,
  at: IsoTimestamp,
): Promise<readonly SiteFireCodeReading[]> {
  const [source, configuration] = await Promise.all([
    data.fireCodeReadings.source(ctx),
    data.platformConfiguration.readFireCodeAlertConfiguration(ctx),
  ]);
  return readingsOf(source, at, configuration);
}

export interface FireCodeCheck {
  readonly readings: readonly SiteFireCodeReading[];
  readonly raised: number;
  readonly resolved: number;
}

/**
 * **Check now**, or the check a profile change sets off — every site of the
 * organization read, and its alerts raised and resolved. A site with no
 * reading wants no alert, so one it had resolves (Rule 9.6).
 */
export async function checkFireCodeFor(
  ctx: RequestContext,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
): Promise<FireCodeCheck> {
  const readings = await readFireCodeReadings(ctx, at);
  const recorded = await data.fireCodeReadings.recordAlerts(ctx, {
    siteKeys: readings.map((entry) => entry.site.key),
    wanted: wantedAlertsOf(readings),
    at,
    attribution,
  });
  return { readings, ...recorded };
}

/**
 * The re-check after a write that changed a counted container — placement,
 * removal, status, volume (Rule 9.10). **It never fails the write it
 * follows**: the write is already done, the batteries are already where they
 * are, and the nightly job re-checks anyway. A failure is logged with its
 * correlation id and the write's own result stands.
 */
export async function recheckFireCodeAfterWrite(
  ctx: RequestContext,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
): Promise<void> {
  try {
    await checkFireCodeFor(ctx, at, attribution);
  } catch (cause) {
    console.error(
      `[fire-code] the re-check after a write did not complete (correlationId=${ctx.correlationId})`,
      cause,
    );
  }
}

/**
 * The scheduled job — every organization with a profile, as T-60
 * `scheduled_job`: its sites read, and their alerts raised and resolved.
 * An organization with no profile has no reading, no alert and no row.
 */
export async function runFireCodeJob(
  job: ScheduledJobContext,
  at: IsoTimestamp,
): Promise<{ readonly checked: number; readonly raised: number }> {
  const plan = await data.jobs.fireCodePlan(job);
  let checked = 0;
  let raised = 0;
  for (const organization of plan.organizations) {
    const readings = readingsOf(organization.source, at, plan.configuration);
    const recorded = await data.jobs.recordFireCodeAlerts(
      job,
      organization.organizationId,
      {
        siteKeys: readings.map((entry) => entry.site.key),
        wanted: wantedAlertsOf(readings),
        at,
      },
    );
    checked += readings.length;
    raised += recorded.raised;
  }
  return { checked, raised };
}
