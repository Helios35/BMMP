import type { FireCodeAlertConfiguration } from "@/domain/fire-code/configuration";
import {
  currentProfileFor,
  permitOf,
  readFireCodeSites,
  type FireCodeContainerRow,
  type FireCodeRecordRow,
  type FireCodeRows,
} from "@/domain/fire-code/site-inputs";
import {
  siteKeyOfContainer,
  type SiteOrganization,
} from "@/domain/storage/sites";
import {
  HELD_BATTERY_STATUSES,
  HELD_CONTAINER_STATUSES,
} from "@/domain/hazard/run";
import { basisDay } from "@/domain/hazard/words";
import { withoutTesterReadings } from "@/domain/health-tester/reading";
import {
  ALERT_SEVERITY_LABELS,
  type AlertSeverity,
} from "@/domain/taxonomy/alert-severity";
import {
  CONTAINER_STATUS_LABELS,
  type ContainerStatus,
} from "@/domain/taxonomy/container-status";
import {
  CONTAINER_TYPE_LABELS,
  type ContainerType,
} from "@/domain/taxonomy/container-type";
import { DDR_FLAG_LABELS, type DdrFlag } from "@/domain/taxonomy/ddr-flag";
import {
  HAZARD_RANKING_BAND_LABELS,
  type HazardRankingBand,
} from "@/domain/taxonomy/hazard-ranking-band";
import {
  STORAGE_CLOCK_STATUS_LABELS,
  type StorageClockStatus,
} from "@/domain/taxonomy/storage-clock-status";
import { emergencyVerification } from "@/domain/transport/emergency-verification";
import type {
  IsoDate,
  IsoTimestamp,
  JsonObject,
  TimeZone,
  Uuid,
} from "@/types/common";

import type {
  EvidenceDocumentRef,
  EvidencePackInputs,
} from "./build-evidence-pack-payload";

/**
 * From the rows a pack reads to the builder's inputs — Rules 9.12, 9.14;
 * T-74.
 *
 * **One mapping**, read by the Make evidence pack dialog, **Issue pack** and
 * the mock's seeded pack, so a pack says the same thing wherever it is made.
 * The sites are the one derivation's; the readings are taken **at the issue
 * instant** (Rule 9.12). Declares the small shapes it reads, so entity rows
 * satisfy them. Nothing here decides a section's words — the builder does.
 */

export interface EvidenceOrganizationRow extends SiteOrganization {
  readonly id: Uuid;
  readonly name: string;
  readonly legalName: string | null;
  readonly timeZone: TimeZone;
  readonly emergencyResponsePhone: string | null;
  readonly emergencyResponseContractRef: string | null;
  readonly emergencyVerifiedAt: IsoTimestamp | null;
  readonly emergencyVerifiedBy: Uuid | null;
  readonly emergencyReverificationIntervalMonths: number | null;
}

export interface EvidenceContainerRow extends FireCodeContainerRow {
  readonly containerType: string;
}

export interface EvidenceRecordRow extends FireCodeRecordRow {
  readonly recordNumber: string;
  /** T-22. */
  readonly status: string;
  readonly ddrFlags: readonly string[];
}

export interface EvidencePackRows extends FireCodeRows {
  readonly organization: EvidenceOrganizationRow;
  readonly containers: readonly EvidenceContainerRow[];
  readonly records: readonly EvidenceRecordRow[];
  readonly clocks: readonly {
    readonly containerId: Uuid | null;
    readonly status: string;
    readonly dueAt: IsoTimestamp;
    readonly stoppedAt: IsoTimestamp | null;
    readonly stopReason: string | null;
  }[];
  /** `storage_volume` alerts. */
  readonly alerts: readonly {
    readonly id: Uuid;
    readonly siteIdRef: string | null;
    readonly raisedAt: IsoTimestamp;
    readonly title: string;
    readonly severity: string;
    readonly resolvedAt: IsoTimestamp | null;
    readonly resolutionReason: string | null;
  }[];
  readonly damageAssessments: readonly {
    readonly batteryRecordId: Uuid;
    /** T-59. A tester reading is never counted (Rule 11.22). */
    readonly assessmentMethod: string;
    readonly status: string;
    readonly assessedAt: IsoTimestamp;
  }[];
  readonly recallMatches: readonly {
    readonly batteryRecordId: Uuid;
    readonly status: string;
    readonly recallNumber: string | null;
    readonly recallTitle: string | null;
    readonly confirmedAt: IsoTimestamp | null;
  }[];
  /** Current container ranking rows. */
  readonly rankings: readonly {
    readonly containerId: Uuid | null;
    readonly band: string;
    readonly basisStatement: string;
    readonly computedAt: IsoTimestamp;
  }[];
  readonly shipments: readonly {
    readonly id: Uuid;
    readonly shipmentNumber: string;
    readonly shippedAt: IsoTimestamp | null;
    readonly destinationFacilityName: string;
  }[];
  /** The shipments' shipping papers, and every DDR packet — never a draft (Rule 5.28). */
  readonly documents: readonly {
    readonly id: Uuid;
    readonly documentType: string;
    readonly shipmentId: Uuid | null;
    readonly contentHash: string;
    readonly status: string;
    readonly inputSnapshot: JsonObject;
  }[];
  readonly users: readonly {
    readonly id: Uuid;
    readonly fullName: string | null;
    readonly email: string;
  }[];
  /** The organization's auditor grants (Rule 1.15). */
  readonly grants: readonly {
    readonly membershipId: Uuid;
    readonly userId: Uuid;
    readonly grantScope: string | null;
    readonly grantExpiresAt: IsoTimestamp | null;
  }[];
  /** The platform default for the 24-hour number's verification (D-32). */
  readonly emergencyIntervalMonths: number | null;
}

export interface EvidencePackChoices {
  /** One site by its key, or `null` for all of the organization's sites. */
  readonly siteKey: string | null;
  readonly startOn: IsoDate;
  readonly endOn: IsoDate;
  readonly preparedForMembershipId: Uuid | null;
  readonly madeByUserId: Uuid;
  readonly issuedAt: IsoTimestamp;
  readonly configuration: FireCodeAlertConfiguration;
}

export type EvidencePackInputsBuild =
  | { readonly ok: true; readonly inputs: EvidencePackInputs }
  | {
      readonly ok: false;
      readonly reason: "unknown_site" | "unknown_grant" | "unknown_person";
      readonly words: string;
    };

function label<T extends string>(
  labels: Readonly<Record<T, string>>,
  value: string,
): string {
  return value in labels ? labels[value as T] : value;
}

function documentRef(
  document: EvidencePackRows["documents"][number],
): EvidenceDocumentRef {
  return {
    documentRenderId: document.id,
    documentType: document.documentType,
    contentHash: document.contentHash,
    status: document.status,
  };
}

function recordIdsOf(snapshot: JsonObject): readonly string[] {
  const ids = snapshot.recordIds;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];
}

export function evidencePackInputs(
  rows: EvidencePackRows,
  choices: EvidencePackChoices,
): EvidencePackInputsBuild {
  const organization = rows.organization;
  const zone = organization.timeZone;
  const readings = readFireCodeSites(
    rows,
    choices.issuedAt,
    choices.configuration,
  );
  const inScope =
    choices.siteKey === null
      ? readings
      : readings.filter((entry) => entry.site.key === choices.siteKey);
  if (choices.siteKey !== null && inScope.length === 0) {
    return {
      ok: false,
      reason: "unknown_site",
      words:
        "That site isn't one of this organization's sites. Choose a site from the list.",
    };
  }
  const siteKeys = new Set(inScope.map((entry) => entry.site.key));
  const users = new Map(rows.users.map((user) => [user.id, user]));
  const madeBy = users.get(choices.madeByUserId);
  if (madeBy === undefined) {
    return {
      ok: false,
      reason: "unknown_person",
      words: "The person making the pack isn't on file.",
    };
  }
  let preparedFor: EvidencePackInputs["preparedFor"] = null;
  if (choices.preparedForMembershipId !== null) {
    const grant = rows.grants.find(
      (row) => row.membershipId === choices.preparedForMembershipId,
    );
    const person = grant === undefined ? undefined : users.get(grant.userId);
    if (grant === undefined || person === undefined) {
      return {
        ok: false,
        reason: "unknown_grant",
        words:
          "That auditor's grant isn't in force here. Choose a grant from the list, or none.",
      };
    }
    preparedFor = {
      membershipId: grant.membershipId,
      name: person.fullName,
      email: person.email,
      grantScope: grant.grantScope,
      grantExpiresAt: grant.grantExpiresAt,
    };
  }

  const verification = emergencyVerification(
    {
      phone: organization.emergencyResponsePhone,
      verifiedAt: organization.emergencyVerifiedAt,
      verifiedBy: organization.emergencyVerifiedBy,
      reverificationIntervalMonths:
        organization.emergencyReverificationIntervalMonths,
      platformDefaultIntervalMonths: rows.emergencyIntervalMonths,
    },
    choices.issuedAt,
  );
  const verifier =
    organization.emergencyVerifiedBy === null
      ? null
      : (users.get(organization.emergencyVerifiedBy)?.fullName ?? null);
  const verifiedOn =
    organization.emergencyVerifiedAt === null
      ? null
      : basisDay(organization.emergencyVerifiedAt, zone);
  const verificationWords =
    verifiedOn === null
      ? "never verified"
      : `verified ${verifiedOn}${verifier === null ? "" : ` by ${verifier}`}${
          verification.isInForce
            ? verification.lapsesAt === null
              ? ""
              : `, stands until ${basisDay(verification.lapsesAt, zone)}`
            : verification.notInForceReason === "lapsed"
              ? verification.lapsesAt === null
                ? " — the verification has lapsed"
                : ` — the verification lapsed ${basisDay(verification.lapsesAt, zone)}`
              : " — the verification can't be shown to stand"
        }`;

  const siteOf = (container: EvidenceContainerRow): string =>
    siteKeyOfContainer(organization, container);
  const containersById = new Map(rows.containers.map((row) => [row.id, row]));
  const containerSite = (containerId: Uuid | null): string | null => {
    if (containerId === null) return null;
    const container = containersById.get(containerId);
    return container === undefined ? null : siteOf(container);
  };

  // A container's clock is its running one; a container emptied and refilled
  // has an ended clock beside it, which must not be printed in its place.
  const clocksByContainer = new Map<Uuid, EvidencePackRows["clocks"][number]>();
  for (const clock of rows.clocks) {
    if (clock.containerId === null) continue;
    const seen = clocksByContainer.get(clock.containerId);
    const isLater =
      seen === undefined ||
      (seen.stoppedAt !== null &&
        (clock.stoppedAt === null || clock.stoppedAt > seen.stoppedAt));
    if (isLater) clocksByContainer.set(clock.containerId, clock);
  }
  // What a ranking run compares: a held container holding a held battery
  // (Rule 10.19). Only those can be missing a ranking.
  const holdingContainers = new Set(
    rows.records.flatMap((record) =>
      record.containerId !== null &&
      (HELD_BATTERY_STATUSES as readonly string[]).includes(record.status)
        ? [record.containerId]
        : [],
    ),
  );

  const containers = rows.containers.map((container) => {
    const clock = clocksByContainer.get(container.id);
    return {
      id: container.id,
      code: container.containerCode,
      siteKey: siteOf(container),
      typeLabel: label<ContainerType>(
        CONTAINER_TYPE_LABELS,
        container.containerType,
      ),
      status: container.status,
      statusLabel: label<ContainerStatus>(
        CONTAINER_STATUS_LABELS,
        container.status,
      ),
      capacityVolumeM3: container.capacityVolumeM3,
      clockStatusLabel:
        clock === undefined
          ? null
          : label<StorageClockStatus>(
              STORAGE_CLOCK_STATUS_LABELS,
              clock.status,
            ),
      isRankable:
        (HELD_CONTAINER_STATUSES as readonly string[]).includes(
          container.status,
        ) && holdingContainers.has(container.id),
    };
  });

  const overdueClocks = rows.clocks.flatMap((clock) => {
    const site = containerSite(clock.containerId);
    const container =
      clock.containerId === null
        ? undefined
        : containersById.get(clock.containerId);
    if (site === null || container === undefined) return [];
    // A running clock is overdue when its status says so; an ended one was
    // overdue if it ended after `dueAt`, the last instant inside its period.
    const passed =
      clock.status === "overdue" ||
      (clock.stoppedAt !== null &&
        Date.parse(clock.stoppedAt) > Date.parse(clock.dueAt));
    if (!passed) return [];
    return [
      {
        containerCode: container.containerCode,
        siteKey: site,
        dueAt: clock.dueAt,
        stoppedAt: clock.stoppedAt,
        stopReason: clock.stopReason,
      },
    ];
  });

  const packetsByRecord = new Map<string, EvidenceDocumentRef[]>();
  for (const document of rows.documents) {
    if (document.documentType !== "ddr_packet") continue;
    for (const recordId of recordIdsOf(document.inputSnapshot)) {
      packetsByRecord.set(recordId, [
        ...(packetsByRecord.get(recordId) ?? []),
        documentRef(document),
      ]);
    }
  }
  const latestAssessment = new Map<string, IsoTimestamp>();
  for (const assessment of withoutTesterReadings(rows.damageAssessments)) {
    if (assessment.status === "superseded") continue;
    const seen = latestAssessment.get(assessment.batteryRecordId);
    if (seen === undefined || assessment.assessedAt > seen) {
      latestAssessment.set(assessment.batteryRecordId, assessment.assessedAt);
    }
  }
  const confirmedRecalls = new Map(
    rows.recallMatches
      .filter(
        (match) =>
          match.status === "confirmed_match" && match.confirmedAt !== null,
      )
      .map((match) => [match.batteryRecordId, match]),
  );
  const damagedAndRecalled = rows.records.flatMap((record) => {
    const site = containerSite(record.containerId);
    const recall = confirmedRecalls.get(record.id);
    if (record.ddrFlags.length === 0 && recall === undefined) return [];
    // A record at another site is that site's. A record in no container has no
    // site on file, so every pack lists it and says so — never left out.
    if (site !== null && !siteKeys.has(site)) return [];
    return [
      {
        id: record.id,
        recordNumber: record.recordNumber,
        isInContainer: site !== null,
        ddrFlagLabels: record.ddrFlags.map((flag) =>
          label<DdrFlag>(DDR_FLAG_LABELS, flag),
        ),
        flaggedAt: latestAssessment.get(record.id) ?? null,
        recall:
          recall === undefined || recall.confirmedAt === null
            ? null
            : {
                recallNumber: recall.recallNumber,
                recallTitle: recall.recallTitle,
                confirmedAt: recall.confirmedAt,
              },
        ddrPackets: packetsByRecord.get(record.id) ?? [],
      },
    ];
  });

  const rankings = rows.rankings.flatMap((row) => {
    const site = containerSite(row.containerId);
    const container =
      row.containerId === null
        ? undefined
        : containersById.get(row.containerId);
    if (site === null || container === undefined) return [];
    return [
      {
        containerCode: container.containerCode,
        siteKey: site,
        bandLabel: label<HazardRankingBand>(
          HAZARD_RANKING_BAND_LABELS,
          row.band,
        ),
        basisStatement: row.basisStatement,
        computedAt: row.computedAt,
      },
    ];
  });

  const shipments = rows.shipments.flatMap((shipment) =>
    shipment.shippedAt === null
      ? []
      : [
          {
            shipmentNumber: shipment.shipmentNumber,
            shippedAt: shipment.shippedAt,
            destinationFacilityName: shipment.destinationFacilityName,
            papers: rows.documents
              .filter((document) => document.shipmentId === shipment.id)
              .map(documentRef),
          },
        ],
  );

  const inputs: EvidencePackInputs = {
    organization: {
      id: organization.id,
      name: organization.name,
      legalName: organization.legalName,
      timeZone: zone,
    },
    scope:
      choices.siteKey === null
        ? { kind: "all_sites" }
        : { kind: "site", siteKey: choices.siteKey },
    sites: inScope.map((entry) => {
      const profile = currentProfileFor(rows, entry.site.key);
      return {
        key: entry.site.key,
        label: entry.label,
        profile:
          profile === null
            ? null
            : {
                method: profile.storageMethod,
                permit: permitOf(profile),
                recordedAt: profile.recordedAt,
                recordedByName: users.get(profile.recordedBy)?.fullName ?? null,
              },
        reading: entry.build,
      };
    }),
    period: { startOn: choices.startOn, endOn: choices.endOn },
    issuedAt: choices.issuedAt,
    madeBy: { userId: madeBy.id, name: madeBy.fullName, email: madeBy.email },
    preparedFor,
    emergencyContact: {
      phone: organization.emergencyResponsePhone,
      contractRef: organization.emergencyResponseContractRef,
      verificationCurrent: verification.isInForce,
      verificationWords,
    },
    alerts: rows.alerts.map((alert) => ({
      id: alert.id,
      siteKey: alert.siteIdRef,
      raisedAt: alert.raisedAt,
      title: alert.title,
      severityLabel: label<AlertSeverity>(
        ALERT_SEVERITY_LABELS,
        alert.severity,
      ),
      resolvedAt: alert.resolvedAt,
      resolutionReason: alert.resolutionReason,
    })),
    containers,
    overdueClocks,
    damagedAndRecalled,
    rankings,
    shipments,
  };
  return { ok: true, inputs };
}
