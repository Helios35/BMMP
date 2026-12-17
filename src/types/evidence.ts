import type {
  IsoDate,
  IsoTimestamp,
  JsonObject,
  PostalAddress,
  Sha256,
  TenantScoped,
  Timestamped,
  Uuid,
} from "@/types/common";
import type { EvidencePackStatus } from "@/domain/taxonomy/evidence-pack-status";
import type { FireCodeStorageMethod } from "@/domain/taxonomy/fire-code-storage-method";

/**
 * Fire-code quantities and the evidence pack — B1b, `b1b-14` (Rules
 * 9.6–9.14; D-82).
 *
 * `site_fire_profile` · `evidence_pack`.
 *
 * **There is no site entity** (`ERD.md` §6.1): a profile is keyed on the
 * address the site derivation uses (`src/domain/storage/sites.ts`), so two
 * screens never disagree about a site. Both shapes are argued for the first
 * migration in `BUILD_NOTES_b1b-14-evidence-firecode.md` §3; `ERD.md` is not
 * edited until unit 17.
 */

/**
 * A site's fire-code profile entry — Rule 9.6; T-72; `_ANCHORS.md` §3.
 *
 * The storage method and, where one is held, the permit, **recorded by P2 or
 * P6 with a note**. The jurisdiction is the site's and the edition is read
 * from the rule in force — **neither is stored here**. A change is a new
 * entry; the old one is kept, marked replaced by the supersede trigger.
 */
export interface SiteFireProfile extends TenantScoped, Timestamped {
  readonly id: Uuid;
  /** The site's address, as containers key it (`container.site_address`, falling back to the organization's). */
  readonly siteAddress: PostalAddress;
  /** The key the site derivation gives that address — the mock's lookup, never parsed. */
  readonly siteKey: string;
  /** T-72. */
  readonly storageMethod: FireCodeStorageMethod;
  readonly permitNumber: string | null;
  readonly permitIssuedBy: string | null;
  readonly permitIssuedOn: IsoDate | null;
  readonly permitExpiresOn: IsoDate | null;
  /** Why it changed. Required. */
  readonly note: string;
  readonly recordedBy: Uuid;
  readonly recordedAt: IsoTimestamp;
  /** Set on the old entry when a new one replaces it — kept, shown as replaced. */
  readonly supersededById: Uuid | null;
  readonly supersededAt: IsoTimestamp | null;
}

/**
 * The underwriter/auditor export · B1b — Rules 9.3, 9.12–9.14; T-73.
 *
 * **It contains records that already exist; it never creates new
 * assertions**, and a gap appears in the pack as a gap (Rule 9.3). It never
 * expresses a probability of ignition (Rule 9.4). Issued once and never
 * edited: a new pack for the same scope and period supersedes it (Rule 9.12).
 */
export interface EvidencePack extends TenantScoped, Timestamped {
  readonly id: Uuid;
  /** The site in scope, or `null` for all of the organization's sites. */
  readonly siteAddress: PostalAddress | null;
  /** The site derivation's key for `siteAddress`, or `null` for all sites. */
  readonly siteKey: string | null;
  readonly periodStartOn: IsoDate;
  readonly periodEndOn: IsoDate;
  /** The P5 grant it was prepared for, or `null` — the grant's own expiry governs (Rule 1.28). */
  readonly preparedForMembershipId: Uuid | null;
  /**
   * Every included document with its `documentRenderId` and `contentHash` —
   * **the pack proves what it contained.**
   */
  readonly manifest: JsonObject;
  /** SHA-256 over the manifest (Rule 9.12). */
  readonly contentHash: Sha256;
  /** The pack as a document. */
  readonly documentRenderId: Uuid;
  /** T-73. */
  readonly status: EvidencePackStatus;
  readonly supersedesEvidencePackId: Uuid | null;
  readonly supersededAt: IsoTimestamp | null;
  readonly requestedBy: Uuid;
  readonly requestedAt: IsoTimestamp;
  readonly generatedAt: IsoTimestamp;
}
