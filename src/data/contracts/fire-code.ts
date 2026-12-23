import type { FireCodeAlertDraft } from "@/domain/fire-code/alerts";
import type { FireCodeAlertConfiguration } from "@/domain/fire-code/configuration";
import type { EvidencePackContent } from "@/domain/evidence/build-evidence-pack-payload";
import type { RuleOutcome } from "@/domain/rules/outcome";
import type {
  JurisdictionRef,
  RuleVersionCandidate,
} from "@/domain/rules/resolve";
import type { EmergencyContactConfiguration } from "@/domain/transport/emergency-verification";
import type {
  IsoDate,
  IsoTimestamp,
  PostalAddress,
  Uuid,
} from "@/types/common";
import type { BatteryRecord } from "@/types/battery-record";
import type {
  DamageAssessment,
  HazardRanking,
  RecallMatch,
} from "@/types/condition";
import type { DocumentRender, Shipment } from "@/types/documents";
import type { EvidencePack, SiteFireProfile } from "@/types/evidence";
import type { Alert, Container, StorageClock } from "@/types/storage";
import type { Organization } from "@/types/tenancy";

import type { RequestContext } from "./context";
import type { DocumentComposer } from "./documents";
import type { Page, PageRequest } from "./repository";
import type { StorageWriteAttribution } from "./storage";

/**
 * Fire-code quantities and the evidence pack — Rules 9.6–9.14; D-82;
 * `TECHNICAL_SPEC.md` §8.6, §9.5.
 *
 * Three repositories, each **mock first**, each with a Supabase twin that
 * refuses until unit 17:
 *
 * - `siteFireProfiles` — a site's storage method and permit (Rule 9.6)
 * - `fireCodeReadings` — what a check reads, and the `storage_volume` alerts
 *   it raises and resolves (Rules 9.8–9.10)
 * - `evidencePacks` — the packs, what one reads, and issuing one (Rule 9.12)
 *
 * **The adapter fetches; `src/domain` decides; the adapter writes.** Nothing
 * here computes a reading or decides what a pack says. A site is keyed by the
 * one site derivation (`src/domain/storage/sites.ts`) — there is no site
 * entity — and alerts go through the existing `alert` rows.
 */

// --- site_fire_profile -----------------------------------------------------------------------

export interface SiteFireProfileQuery extends PageRequest {
  /** Replaced entries too — the history (Rule 9.6). Default: current only. */
  readonly includeReplaced?: boolean;
  readonly siteKey?: string;
}

export interface RecordSiteFireProfile {
  /** The site derivation's key for `siteAddress`. */
  readonly siteKey: string;
  readonly siteAddress: PostalAddress;
  /** T-72, validated by `validateFireCodeProfileEntry`. */
  readonly storageMethod: string;
  readonly permit: {
    readonly number: string;
    readonly issuedBy: string;
    readonly issuedOn: IsoDate;
    readonly expiresOn: IsoDate | null;
  } | null;
  readonly note: string;
  readonly at: IsoTimestamp;
  readonly attribution: StorageWriteAttribution;
}

export interface SiteFireProfileRecorded {
  readonly profile: SiteFireProfile;
  /** The entry it replaced, kept and marked (Rule 9.6), or `null` for the site's first. */
  readonly replaced: SiteFireProfile | null;
}

export interface SiteFireProfileRepository {
  list(
    ctx: RequestContext,
    query: SiteFireProfileQuery,
  ): Promise<Page<SiteFireProfile>>;
  /**
   * P2 or P6 (Rule 9.14). A new entry; the site's current one is kept and
   * marked replaced by the supersede trigger, never edited. Writes
   * `site_fire_profile.changed` with old and new. **It does not re-check the
   * site** — the caller does, through `fireCodeReadings` (Rule 9.10).
   */
  record(
    ctx: RequestContext,
    input: RecordSiteFireProfile,
  ): Promise<SiteFireProfileRecorded>;
}

// --- the reading's inputs, and its alerts ----------------------------------------------------

/** Everything a fire-code check reads for one organization (Rule 9.8). */
export interface FireCodeSource {
  readonly organization: Organization;
  /** Every container of the organization. */
  readonly containers: readonly Container[];
  /** Every battery record placed in one of them — draft and voided records are outside every count (Rule 12.12). */
  readonly records: readonly BatteryRecord[];
  /** The current profile entries. */
  readonly profiles: readonly SiteFireProfile[];
  /** Every `fire_code.lithium_storage` version on the chain, unfiltered by date. */
  readonly candidates: readonly RuleVersionCandidate[];
  /** The organization's jurisdiction chain, most specific first. Empty where it has none. */
  readonly jurisdictionChain: readonly JurisdictionRef[];
}

export interface RecordFireCodeAlerts {
  /** The sites checked — an open alert on another site is left alone. */
  readonly siteKeys: readonly string[];
  /** The alerts the readings want open (`wantedFireCodeAlerts`). */
  readonly wanted: readonly FireCodeAlertDraft[];
  readonly at: IsoTimestamp;
  readonly attribution: StorageWriteAttribution;
}

export interface FireCodeAlertsRecorded {
  readonly raised: number;
  readonly resolved: number;
}

export interface FireCodeReadingRepository {
  /** What a check reads. Any member — the reading is shown on `/containers` (Rule 9.14). */
  source(ctx: RequestContext): Promise<FireCodeSource>;
  /**
   * Raise the wanted alerts not already open and resolve the open ones on the
   * checked sites no longer wanted (Rule 9.10), **through the trigger's door**
   * — an alert is never typed by a person. Idempotent on the dedupe key, so a
   * re-check never duplicates one. A resolution is audited as the person whose
   * act cleared it (`alert.resolved`).
   */
  recordAlerts(
    ctx: RequestContext,
    input: RecordFireCodeAlerts,
  ): Promise<FireCodeAlertsRecorded>;
}

// --- evidence_pack --------------------------------------------------------------------------

export interface EvidencePackQuery extends PageRequest {
  readonly status?: EvidencePack["status"];
}

/** An auditor grant a pack may be prepared for (Rules 1.15, 9.12). */
export interface EvidencePackGrant {
  readonly membershipId: Uuid;
  readonly userId: Uuid;
  readonly name: string | null;
  readonly email: string;
  readonly grantScope: string | null;
  readonly grantExpiresAt: IsoTimestamp | null;
}

/**
 * Everything one pack reads, for the request's organization — **the adapter
 * fetches; `src/domain/evidence` decides** (`TECHNICAL_SPEC.md` §8.6).
 */
export interface EvidencePackSource {
  readonly fireCode: FireCodeSource;
  readonly configuration: FireCodeAlertConfiguration;
  readonly emergencyConfiguration: EmergencyContactConfiguration;
  /** Every record of the organization, **in a container or not** — a damaged one outside every container is still in the pack. */
  readonly records: readonly BatteryRecord[];
  readonly clocks: readonly StorageClock[];
  /** Every `storage_volume` alert, open or resolved. */
  readonly alerts: readonly Alert[];
  readonly damageAssessments: readonly DamageAssessment[];
  readonly recallMatches: readonly RecallMatch[];
  /** Current container ranking rows. */
  readonly rankings: readonly HazardRanking[];
  /** Shipments that have departed. */
  readonly shipments: readonly Shipment[];
  /**
   * Their shipping papers, and **every DDR packet of the organization** —
   * a packet is issued before its shipment departs. Drafts are not
   * documents and are not here (Rule 5.28).
   */
  readonly documents: readonly DocumentRender[];
  readonly users: readonly {
    readonly id: Uuid;
    readonly fullName: string | null;
    readonly email: string;
  }[];
  /** Auditor grants in force at the instant asked for (Rule 1.28). */
  readonly grants: readonly EvidencePackGrant[];
  /** The organization's packs, newest first. */
  readonly packs: readonly EvidencePack[];
}

export interface EvidencePackIssue {
  /** The site's key and address, or both `null` for all sites. */
  readonly siteKey: string | null;
  readonly siteAddress: PostalAddress | null;
  readonly periodStartOn: IsoDate;
  readonly periodEndOn: IsoDate;
  readonly preparedForMembershipId: Uuid | null;
  /** What the pack says, as the domain builder decided it at `at`. */
  readonly pack: RuleOutcome<EvidencePackContent>;
  readonly compose: DocumentComposer;
  readonly at: IsoTimestamp;
  readonly attribution: StorageWriteAttribution;
}

export interface IssuedEvidencePack {
  readonly evidencePack: EvidencePack;
  readonly documentRender: DocumentRender;
  /** The pack it replaced (Rule 9.12), or `null` for the first of its scope and period. */
  readonly supersededEvidencePackId: Uuid | null;
}

export interface EvidencePackRepository {
  /**
   * The organization's packs, newest first. **P5 sees only packs prepared for
   * their own grant**; P2 and P6 see all; any other role is refused (Rule
   * 9.14).
   */
  list(
    ctx: RequestContext,
    query: EvidencePackQuery,
  ): Promise<Page<EvidencePack>>;
  /** One pack, by the same rule as `list`; another tenant's or another grant's is not found. */
  get(ctx: RequestContext, id: Uuid): Promise<EvidencePack | null>;
  /** The pack whose document this is, by the same rule. */
  forDocument(
    ctx: RequestContext,
    documentRenderId: Uuid,
  ): Promise<EvidencePack | null>;
  /** What a pack reads, as of `at`. P2 or P6 (Rule 9.14). */
  source(ctx: RequestContext, at: IsoTimestamp): Promise<EvidencePackSource>;
  /**
   * Issue a pack — P2 or P6, **one deliberate act, no draft** (Rule 9.12):
   * compose, hash, store, append the `evidence_pack` and its
   * `document_render`, and supersede the issued pack of the same scope and
   * period, as one operation. Writes `evidence_pack.issued`.
   */
  issue(
    ctx: RequestContext,
    input: EvidencePackIssue,
  ): Promise<IssuedEvidencePack>;
}

// --- the nightly job ------------------------------------------------------------------------

export interface FireCodeJobPlan {
  readonly configuration: FireCodeAlertConfiguration;
  /** Every organization with at least one profile entry (Rule 9.10). */
  readonly organizations: readonly {
    readonly organizationId: Uuid;
    readonly source: FireCodeSource;
  }[];
}
