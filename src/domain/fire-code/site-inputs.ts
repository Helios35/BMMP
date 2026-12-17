import type {
  JurisdictionRef,
  RuleVersionCandidate,
} from "@/domain/rules/resolve";
import { civilDateInZone } from "@/domain/storage/clock-display";
import {
  formatAddressLine,
  organizationSites,
  siteKeyOfContainer,
  type OrganizationSite,
  type SiteContainer,
  type SiteOrganization,
} from "@/domain/storage/sites";
import type { Chemistry } from "@/domain/taxonomy/chemistry";
import type { FireCodeStorageMethod } from "@/domain/taxonomy/fire-code-storage-method";
import type { Decimal, IsoDate, IsoTimestamp, Uuid } from "@/types/common";

import type { FireCodeAlertConfiguration } from "./configuration";
import type { FireCodePermit } from "./profile";
import {
  readFireCodeSite,
  type FireCodeProfileInput,
  type FireCodeReadingBuild,
  type FireCodeSiteInput,
} from "./reading";

/**
 * From the rows a check reads to each site's reading — Rules 9.6, 9.8; spec
 * §6.
 *
 * **One mapping**, read by **Check now**, the re-check after a write, the
 * nightly job, the evidence pack and the mock's seed, so a site is read the
 * same way wherever it is read. Sites come from the one derivation
 * (`src/domain/storage/sites.ts`) and a profile is keyed on the same address
 * key, so two screens never disagree about a site. Declares the small shapes
 * it reads, so entity rows satisfy them.
 */

export interface FireCodeContainerRow extends SiteContainer {
  readonly id: Uuid;
  readonly containerCode: string;
  readonly status: string;
  readonly capacityVolumeM3: Decimal | null;
}

export interface FireCodeRecordRow {
  readonly id: Uuid;
  readonly containerId: Uuid | null;
  readonly chemistry: Chemistry | null;
  readonly ratedEnergyWh: Decimal | null;
}

export interface FireCodeProfileRow {
  readonly id: Uuid;
  readonly siteKey: string;
  readonly storageMethod: FireCodeStorageMethod;
  readonly permitNumber: string | null;
  readonly permitIssuedBy: string | null;
  readonly permitIssuedOn: IsoDate | null;
  readonly permitExpiresOn: IsoDate | null;
  readonly note: string;
  readonly recordedBy: Uuid;
  readonly recordedAt: IsoTimestamp;
  readonly supersededById: Uuid | null;
}

export interface FireCodeRows {
  readonly organization: SiteOrganization;
  readonly containers: readonly FireCodeContainerRow[];
  readonly records: readonly FireCodeRecordRow[];
  readonly profiles: readonly FireCodeProfileRow[];
  /** Every `fire_code.lithium_storage` version for the chain, unfiltered by date. */
  readonly candidates: readonly RuleVersionCandidate[];
  /** The organization's jurisdiction chain, most specific first — every site inherits it today. */
  readonly jurisdictionChain: readonly JurisdictionRef[];
}

/** A site's current profile entry — the one no later entry replaced (Rule 9.6). */
export function currentProfileFor(
  rows: Pick<FireCodeRows, "profiles">,
  siteKey: string,
): FireCodeProfileRow | null {
  return (
    rows.profiles.find(
      (row) => row.siteKey === siteKey && row.supersededById === null,
    ) ?? null
  );
}

/** A profile row's permit, where one is recorded. */
export function permitOf(row: FireCodeProfileRow): FireCodePermit | null {
  if (
    row.permitNumber === null ||
    row.permitIssuedBy === null ||
    row.permitIssuedOn === null
  ) {
    return null;
  }
  return {
    number: row.permitNumber,
    issuedBy: row.permitIssuedBy,
    issuedOn: row.permitIssuedOn,
    expiresOn: row.permitExpiresOn,
  };
}

function profileInputOf(
  row: FireCodeProfileRow | null,
): FireCodeProfileInput | null {
  return row === null
    ? null
    : { method: row.storageMethod, permit: permitOf(row) };
}

/** One site's input to {@link readFireCodeSite}, as of an instant, in the site's zone. */
export function fireCodeSiteInput(
  rows: FireCodeRows,
  site: OrganizationSite,
  at: IsoTimestamp,
  configuration: FireCodeAlertConfiguration,
): FireCodeSiteInput {
  const here = rows.containers.filter(
    (container) =>
      siteKeyOfContainer(rows.organization, container) === site.key,
  );
  const byContainer = new Map<Uuid, FireCodeRecordRow[]>();
  for (const record of rows.records) {
    if (record.containerId === null) continue;
    byContainer.set(record.containerId, [
      ...(byContainer.get(record.containerId) ?? []),
      record,
    ]);
  }
  return {
    siteKey: site.key,
    siteLabel: formatAddressLine(site.address),
    jurisdictionChain:
      site.jurisdictionId === null ? [] : rows.jurisdictionChain,
    candidates: rows.candidates,
    profile: profileInputOf(currentProfileFor(rows, site.key)),
    containers: here.map((container) => ({
      id: container.id,
      code: container.containerCode,
      status: container.status,
      capacityVolumeM3: container.capacityVolumeM3,
      records: (byContainer.get(container.id) ?? []).map((record) => ({
        id: record.id,
        chemistry: record.chemistry,
        ratedEnergyWh: record.ratedEnergyWh,
      })),
    })),
    asOf: civilDateInZone(at, site.timeZone),
    takenAt: at,
    configuration,
  };
}

export interface SiteFireCodeReading {
  readonly site: OrganizationSite;
  readonly label: string;
  readonly profile: FireCodeProfileRow | null;
  readonly build: FireCodeReadingBuild;
}

/** Every site of the organization, read — the order is the site derivation's. */
export function readFireCodeSites(
  rows: FireCodeRows,
  at: IsoTimestamp,
  configuration: FireCodeAlertConfiguration,
): readonly SiteFireCodeReading[] {
  return organizationSites(rows.organization, rows.containers).map((site) => ({
    site,
    label: formatAddressLine(site.address),
    profile: currentProfileFor(rows, site.key),
    build: readFireCodeSite(fireCodeSiteInput(rows, site, at, configuration)),
  }));
}
