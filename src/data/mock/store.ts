import { PlatformTable, TenantTable } from "./table";
import * as FIXTURES from "./fixtures";
import { resetIdSequence, resetSequenceNumbers } from "./ids";
import type {
  Alert,
  Container,
  Lot,
  StorageClock,
  StorageEvent,
} from "@/types/storage";
import type { AuditEvent } from "@/types/audit";
import type { BatteryRecord } from "@/types/battery-record";
import type { CatalogEntry } from "@/types/catalog";
import type {
  DamageAssessment,
  HazardRanking,
  RecallCheckRun,
  RecallMatch,
} from "@/types/condition";
import type {
  ClassificationDecision,
  ContainerLabel,
  DocumentRender,
  Shipment,
  ShippingPaper,
} from "@/types/documents";
import type {
  DateCodeDecode,
  IntakePhoto,
  IntakeSession,
  LabelExtraction,
} from "@/types/intake";
import type {
  FormatClassification,
  Jurisdiction,
  JurisdictionRule,
  RuleVersion,
} from "@/types/rules-as-data";
import type {
  Membership,
  Organization,
  TosAcceptance,
  User,
} from "@/types/tenancy";
import type { Uuid } from "@/types/common";
import type { CatalogReferencePhoto, PhotoCheck } from "@/types/photo-check";
import type { HealthTesterRegistration } from "@/types/health-tester";

import { HAZARD_RANKING_SEED } from "./hazard-ranking-seed";
import { PRODUCER_SEED } from "./producer-seed";
import { EVIDENCE_SEED } from "./evidence-seed";
import { MOBILITY_SEED } from "./mobility-seed";
import type { EvidencePack, SiteFireProfile } from "@/types/evidence";
import type {
  ObligationDeadline,
  ProducerObligation,
  ProducerProduct,
  ProducerSalesRecord,
} from "@/types/producer";

/**
 * The in-memory database.
 *
 * One table per B1a entity, seeded from `./fixtures`.
 *
 * `organization`, `user` and the three platform rule tables are `PlatformTable`
 * because they carry no `organization_id` column — four of the thirty-two
 * (`ERD.md` §12.1). `organization` is scoped by its own `id`, which the
 * repository narrows itself. `catalog_entry` is a platform table whose rows may
 * carry a tenant id: `null` is a global entry visible to everyone, and a set
 * value is a proposal visible only to that tenant and to P6.
 */

/** An `audit_event` always has an organization in the mock; only platform events do not. */
export type TenantAuditEvent = AuditEvent & { readonly organizationId: Uuid };

export interface MockStore {
  readonly organizations: PlatformTable<Organization>;
  readonly users: PlatformTable<User>;
  readonly memberships: TenantTable<Membership>;
  readonly tosAcceptances: TenantTable<TosAcceptance>;

  readonly jurisdictions: PlatformTable<Jurisdiction>;
  readonly jurisdictionRules: PlatformTable<JurisdictionRule>;
  readonly ruleVersions: PlatformTable<RuleVersion>;
  readonly formatClassifications: TenantTable<FormatClassification>;

  readonly batteryRecords: TenantTable<BatteryRecord>;
  readonly catalogEntries: PlatformTable<CatalogEntry>;
  readonly intakeSessions: TenantTable<IntakeSession>;
  readonly intakePhotos: TenantTable<IntakePhoto>;
  readonly labelExtractions: TenantTable<LabelExtraction>;
  readonly dateCodeDecodes: TenantTable<DateCodeDecode>;

  readonly containers: TenantTable<Container>;
  readonly lots: TenantTable<Lot>;
  readonly storageClocks: TenantTable<StorageClock>;
  readonly storageEvents: TenantTable<StorageEvent>;
  readonly alerts: TenantTable<Alert>;

  readonly classificationDecisions: TenantTable<ClassificationDecision>;
  readonly shipments: TenantTable<Shipment>;
  readonly shippingPapers: TenantTable<ShippingPaper>;
  readonly containerLabels: TenantTable<ContainerLabel>;
  readonly documentRenders: TenantTable<DocumentRender>;

  readonly damageAssessments: TenantTable<DamageAssessment>;
  readonly healthTesters: TenantTable<HealthTesterRegistration>;
  readonly recallMatches: TenantTable<RecallMatch>;
  readonly recallCheckRuns: TenantTable<RecallCheckRun>;
  readonly photoChecks: TenantTable<PhotoCheck>;
  readonly catalogReferencePhotos: PlatformTable<CatalogReferencePhoto>;
  readonly hazardRankings: TenantTable<HazardRanking>;
  readonly producerProducts: TenantTable<ProducerProduct>;
  readonly producerObligations: TenantTable<ProducerObligation>;
  readonly obligationDeadlines: TenantTable<ObligationDeadline>;
  readonly producerSalesRecords: TenantTable<ProducerSalesRecord>;
  readonly siteFireProfiles: TenantTable<SiteFireProfile>;
  readonly evidencePacks: TenantTable<EvidencePack>;
  readonly auditEvents: TenantTable<TenantAuditEvent>;

  /** Object bytes, keyed `bucket:path`. */
  readonly objects: Map<string, { bytes: Uint8Array; contentType: string }>;
}

/**
 * The fixtures' audit rows, and b2-11's seeded ranking run's one row after
 * them (Rule 10.26) — computed with the run, so the two always agree.
 */
const seededAuditEvents: readonly TenantAuditEvent[] = [
  ...FIXTURES.auditEvents,
  HAZARD_RANKING_SEED.auditEvent,
  ...PRODUCER_SEED.auditEvents,
  ...EVIDENCE_SEED.auditEvents,
  ...MOBILITY_SEED.auditEvents,
  {
    ...FIXTURES.SEEDED_READING_AUDIT,
    sequenceNo:
      Math.max(...MOBILITY_SEED.auditEvents.map((row) => row.sequenceNo)) + 1,
  },
].map((event) => ({ ...event, organizationId: event.organizationId as Uuid }));

/**
 * The fixtures' renders, and b1b-13's seeded California notice after them —
 * built by the real domain with the seeded run it belongs to (Rule 8.19).
 */
const seededDocumentRenders: readonly DocumentRender[] = [
  ...FIXTURES.documentRenders,
  ...PRODUCER_SEED.documentRenders,
  EVIDENCE_SEED.documentRender,
  ...MOBILITY_SEED.documentRenders,
];

/**
 * Built once, per process, and **re-seeded in place** by
 * {@link resetMockStore}.
 *
 * The tables are constructed once and never replaced, because every repository
 * closes over its table. Swapping the store object on reset would leave the
 * repositories pointing at the old tables — a reset that silently does nothing
 * is worse than no reset at all.
 *
 * **Per process, not per module instance.** The built app loads this file
 * twice: Turbopack gives an `app/api/*` route handler and the Server
 * Component / Server Action graph separate module graphs
 * (`.next/server/chunks/src_data_index_ts_*.js` beside
 * `.next/server/chunks/ssr/*.js`), and each would otherwise construct its own
 * database. `POST /api/intake/photos` then could not find the session
 * `startIntakeSession` had just created — the mock behaving like two
 * databases that share nothing, which no real adapter does. The one instance
 * therefore lives on `globalThis` under a namespaced symbol, exactly as a
 * development-mode database client does; the first graph to load builds it and
 * every later one adopts it. Nothing else about the store changes.
 */
/** The fixtures' alerts, and the deadline alerts b1b-12's seeded run raised (Rule 8.13). */
const seededAlerts: readonly Alert[] = [
  ...FIXTURES.alerts,
  ...PRODUCER_SEED.alerts,
];

const STORE_SLOT: unique symbol = Symbol.for("bmmp.data.mock.store");

interface StoreHost {
  [STORE_SLOT]?: MockStore;
}

function buildStore(): MockStore {
  return {
    organizations: new PlatformTable(
      "organization",
      "organizations",
      FIXTURES.organizations,
    ),
    users: new PlatformTable("user", "users", FIXTURES.users),
    memberships: new TenantTable(
      "membership",
      "memberships",
      FIXTURES.memberships,
    ),
    tosAcceptances: new TenantTable(
      "tos_acceptance",
      "tosAcceptances",
      FIXTURES.tosAcceptances,
    ),

    jurisdictions: new PlatformTable(
      "jurisdiction",
      "jurisdictions",
      FIXTURES.jurisdictions,
    ),
    jurisdictionRules: new PlatformTable(
      "jurisdiction_rule",
      "jurisdictionRules",
      FIXTURES.jurisdictionRules,
    ),
    ruleVersions: new PlatformTable(
      "rule_version",
      "ruleVersions",
      FIXTURES.ruleVersions,
    ),
    formatClassifications: new TenantTable(
      "format_classification",
      "formatClassifications",
      FIXTURES.formatClassifications,
    ),

    batteryRecords: new TenantTable(
      "battery_record",
      "batteryRecords",
      FIXTURES.batteryRecords,
    ),
    catalogEntries: new PlatformTable(
      "catalog_entry",
      "catalogEntries",
      FIXTURES.catalogEntries,
    ),
    intakeSessions: new TenantTable(
      "intake_session",
      "intakeSessions",
      FIXTURES.intakeSessions,
    ),
    intakePhotos: new TenantTable(
      "intake_photo",
      "intakePhotos",
      FIXTURES.intakePhotos,
    ),
    labelExtractions: new TenantTable(
      "label_extraction",
      "labelExtractions",
      FIXTURES.labelExtractions,
    ),
    dateCodeDecodes: new TenantTable(
      "date_code_decode",
      "dateCodeDecodes",
      FIXTURES.dateCodeDecodes,
    ),

    containers: new TenantTable("container", "containers", FIXTURES.containers),
    lots: new TenantTable("lot", "lots", FIXTURES.lots),
    storageClocks: new TenantTable(
      "storage_clock",
      "storageClocks",
      FIXTURES.storageClocks,
    ),
    storageEvents: new TenantTable(
      "storage_event",
      "storageEvents",
      FIXTURES.storageEvents,
    ),
    alerts: new TenantTable("alert", "alerts", seededAlerts),

    classificationDecisions: new TenantTable(
      "classification_decision",
      "classificationDecisions",
      FIXTURES.classificationDecisions,
    ),
    shipments: new TenantTable("shipment", "shipments", FIXTURES.shipments),
    shippingPapers: new TenantTable(
      "shipping_paper",
      "shippingPapers",
      FIXTURES.shippingPapers,
    ),
    containerLabels: new TenantTable(
      "container_label",
      "containerLabels",
      FIXTURES.containerLabels,
    ),
    documentRenders: new TenantTable(
      "document_render",
      "documentRenders",
      seededDocumentRenders,
    ),

    damageAssessments: new TenantTable(
      "damage_assessment",
      "damageAssessments",
      FIXTURES.damageAssessments,
    ),
    healthTesters: new TenantTable(
      "health_tester",
      "healthTesters",
      FIXTURES.healthTesters,
    ),
    recallMatches: new TenantTable(
      "recall_match",
      "recallMatches",
      FIXTURES.recallMatches,
    ),
    recallCheckRuns: new TenantTable(
      "recall_check",
      "recallCheckRuns",
      FIXTURES.recallCheckRuns,
    ),
    photoChecks: new TenantTable(
      "photo_check",
      "photoChecks",
      FIXTURES.photoChecks,
    ),
    catalogReferencePhotos: new PlatformTable(
      "catalog_reference_photo",
      "catalogReferencePhotos",
      FIXTURES.catalogReferencePhotos,
    ),
    hazardRankings: new TenantTable(
      "hazard_ranking",
      "hazardRankings",
      HAZARD_RANKING_SEED.rankings,
    ),
    producerProducts: new TenantTable(
      "producer_product",
      "producerProducts",
      FIXTURES.producerProducts,
    ),
    producerObligations: new TenantTable(
      "producer_obligation",
      "producerObligations",
      PRODUCER_SEED.obligations,
    ),
    obligationDeadlines: new TenantTable(
      "obligation_deadline",
      "obligationDeadlines",
      PRODUCER_SEED.deadlines,
    ),
    producerSalesRecords: new TenantTable(
      "producer_sales_record",
      "producerSalesRecords",
      FIXTURES.producerSalesRecords,
    ),
    siteFireProfiles: new TenantTable(
      "site_fire_profile",
      "siteFireProfiles",
      FIXTURES.siteFireProfiles,
    ),
    evidencePacks: new TenantTable("evidence_pack", "evidencePacks", [
      EVIDENCE_SEED.pack,
    ]),
    auditEvents: new TenantTable(
      "audit_event",
      "auditEvents",
      seededAuditEvents,
    ),

    objects: new Map(FIXTURES.seededObjects()),
  };
}

const host = globalThis as typeof globalThis & StoreHost;
const store: MockStore = (host[STORE_SLOT] ??= buildStore());

export function mockStore(): MockStore {
  return store;
}

/**
 * Restore the fixtures.
 *
 * Every test that writes calls this first. Without it, a test that appends a
 * record changes what the next test reads, which is how a suite starts passing
 * only in the order it happens to run in.
 */
export function resetMockStore(): MockStore {
  store.organizations.replaceAll(FIXTURES.organizations);
  store.users.replaceAll(FIXTURES.users);
  store.memberships.replaceAll(FIXTURES.memberships);
  store.tosAcceptances.replaceAll(FIXTURES.tosAcceptances);

  store.jurisdictions.replaceAll(FIXTURES.jurisdictions);
  store.jurisdictionRules.replaceAll(FIXTURES.jurisdictionRules);
  store.ruleVersions.replaceAll(FIXTURES.ruleVersions);
  store.formatClassifications.replaceAll(FIXTURES.formatClassifications);

  store.batteryRecords.replaceAll(FIXTURES.batteryRecords);
  store.catalogEntries.replaceAll(FIXTURES.catalogEntries);
  store.intakeSessions.replaceAll(FIXTURES.intakeSessions);
  store.intakePhotos.replaceAll(FIXTURES.intakePhotos);
  store.labelExtractions.replaceAll(FIXTURES.labelExtractions);
  store.dateCodeDecodes.replaceAll(FIXTURES.dateCodeDecodes);

  store.containers.replaceAll(FIXTURES.containers);
  store.lots.replaceAll(FIXTURES.lots);
  store.storageClocks.replaceAll(FIXTURES.storageClocks);
  store.storageEvents.replaceAll(FIXTURES.storageEvents);
  store.alerts.replaceAll(seededAlerts);

  store.classificationDecisions.replaceAll(FIXTURES.classificationDecisions);
  store.shipments.replaceAll(FIXTURES.shipments);
  store.shippingPapers.replaceAll(FIXTURES.shippingPapers);
  store.containerLabels.replaceAll(FIXTURES.containerLabels);
  store.documentRenders.replaceAll(seededDocumentRenders);

  store.damageAssessments.replaceAll(FIXTURES.damageAssessments);
  store.healthTesters.replaceAll(FIXTURES.healthTesters);
  store.recallMatches.replaceAll(FIXTURES.recallMatches);
  store.recallCheckRuns.replaceAll(FIXTURES.recallCheckRuns);
  store.photoChecks.replaceAll(FIXTURES.photoChecks);
  store.catalogReferencePhotos.replaceAll(FIXTURES.catalogReferencePhotos);
  store.hazardRankings.replaceAll(HAZARD_RANKING_SEED.rankings);
  store.producerProducts.replaceAll(FIXTURES.producerProducts);
  store.producerObligations.replaceAll(PRODUCER_SEED.obligations);
  store.obligationDeadlines.replaceAll(PRODUCER_SEED.deadlines);
  store.producerSalesRecords.replaceAll(FIXTURES.producerSalesRecords);
  store.siteFireProfiles.replaceAll(FIXTURES.siteFireProfiles);
  store.evidencePacks.replaceAll([EVIDENCE_SEED.pack]);
  store.auditEvents.replaceAll(seededAuditEvents);

  store.objects.clear();
  for (const [stored, object] of FIXTURES.seededObjects()) {
    store.objects.set(stored, object);
  }

  resetIdSequence();
  resetSequenceNumbers();

  return store;
}
