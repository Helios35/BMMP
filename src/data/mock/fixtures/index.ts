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
import type { AppliedRuleVersion } from "@/domain/rules/outcome";
import type { CatalogReferencePhoto, PhotoCheck } from "@/types/photo-check";
import type { ProducerProduct, ProducerSalesRecord } from "@/types/producer";
import type { SiteFireProfile } from "@/types/evidence";
import * as B1A_08 from "./b1a-08";
import * as B1B_12 from "./b1b-12";
import * as B1B_13 from "./b1b-13";
import * as B1B_14 from "./b1b-14";
import * as B3_15 from "./b3-15";
import * as B3_16 from "./b3-16";
import * as B2_09 from "./b2-09";
import * as B2_10 from "./b2-10";
import * as B2_11 from "./b2-11";
import * as ID from "./ids";
import { INVITE_TOKEN_HASHES } from "./invite-tokens";

/**
 * The mock data set.
 *
 * **Deliberately unfriendly.** `PROJECT_SETUP_BMMP.md` §3.2 and this unit's
 * brief name the cases that break naive screens, and every one of them is here:
 *
 * | Case | Where |
 * | --- | --- |
 * | A scuffed label the extraction reads poorly | `BATTERY.scuffedNoMatch`, `EXTRACTION_RUN.scuffed` |
 * | A battery with no catalog match | `BATTERY.scuffedNoMatch` — `catalogEntryId` is null |
 * | A small mobility-scooter pack beside a vehicle pack | `BATTERY.mobilityScooter` and `BATTERY.vehicleTraction`, same container |
 * | A swollen pack that sets the damaged-or-defective flag | `BATTERY.swollenLaptop`, `DAMAGE.swollenDamaged` |
 * | A container past its accumulation period, hard `overdue` | `CONTAINER.overdueDrum`, `CLOCK.overdueDrum` |
 * | A record mid-review with confidence across bands | `BATTERY.midReviewSpread`, `EXTRACTION_RUN.spread` |
 *
 * Two more, because a screen built against one tenant is a screen that has never
 * been asked the isolation question: **a second organization** (`ORG.rainier`)
 * with its own records, and **a membership invited but not accepted**.
 *
 * The identity set is unfriendly in the same way, and for the same reason — the
 * guard, the gate and the switcher all have branches no happy-path fixture ever
 * reaches:
 *
 * | Case | Where |
 * | --- | --- |
 * | A user for each of the six roles | `USER.*`, one membership each |
 * | A user in exactly one organization, and one in two | every user but `USER.martaManager`; `MEMBERSHIP.martaCascade` + `martaOlympic` |
 * | An organization with **no acceptance in force** | `ORG.olympic`, `TOS.olympicNotAccepted` |
 * | A grant in force and a grant expired | `MEMBERSHIP.samCascade` / `leeCascadeExpired` |
 * | A platform-admin grant in force and one expired | `MEMBERSHIP.platformAdminCascadeGrant` / `platformAdminRainierExpired` |
 * | An invitation in each of its four states | `MEMBERSHIP.pendingInvite`, `expiredInvite`, `revokedInvite`, `danaCascade` |
 * | A membership holding binding authority | `MEMBERSHIP.martaCascade`, `rosaOlympic` |
 * | An emergency number whose verification has lapsed | `ORG.cascade` |
 *
 * **Timestamps are fixed, not relative.** The overdue container is overdue
 * because its clock's `dueAt` sits in the B1a build window's past, not because a
 * test computed an offset from `Date.now()` — a fixture that drifts with the
 * wall clock is a fixture that passes today and fails in March.
 *
 * **No real battery photograph and no real serial number, ever**
 * (`PROJECT_SETUP_BMMP.md` §1). Every image path points at a synthetic fixture.
 */

const T = {
  orgCreated: "2026-06-01T09:00:00.000Z",
  overdueAccumulationStart: "2025-06-12T15:30:00.000Z",
  overdueDue: "2026-06-12T06:59:59.999Z",
  soundAccumulationStart: "2026-07-28T13:05:00.000Z",
  soundDue: "2027-07-28T06:59:59.999Z",
  quarantineAccumulationStart: "2026-08-11T10:20:00.000Z",
  quarantineDue: "2027-08-11T06:59:59.999Z",
  vehicleIntake: "2026-08-11T13:02:11.000Z",
  mobilityIntake: "2026-08-12T09:41:03.000Z",
  swollenIntake: "2026-08-11T10:18:44.000Z",
  scuffedIntake: "2026-08-18T16:44:02.000Z",
  spreadIntake: "2026-08-19T08:12:35.000Z",
  julyShipped: "2026-07-30T15:10:00.000Z",
  julyDelivered: "2026-08-03T11:22:00.000Z",
  olympicCreated: "2026-08-10T08:00:00.000Z",
} as const;

/**
 * The expiry a fixture carries when it must **stay** in force.
 *
 * §8.2 fixes fixture timestamps rather than computing them from `now`, so a
 * grant or an invitation that has to remain live cannot use a plausible
 * near-future date: it would lapse quietly and turn the suite red on a Tuesday
 * in 2027, in a test that has nothing to do with grants. Pointing far forward is
 * stable in the direction that matters. An expired fixture points backwards,
 * which is stable in the other direction, and **Rule 1.28's mid-session
 * behaviour is proven by passing `at` forward in a unit test, never by waiting.**
 */
const STAYS_IN_FORCE = "2099-12-31T23:59:59.000Z";

/** When the two rule versions b1a-06 adds were authored and published. */
const RULES_AUTHORED_B1A_06 = "2026-10-09T00:00:00.000Z";
/** When planning authored the DDR packaging rule (`SPEC_ddr-packaging-rule-data_2026-10-22.md`). */
const RULES_AUTHORED_B1A_08 = "2026-10-22T00:00:00.000Z";

/** The Washington accumulation-period rule as it applied to the running clocks. */
const WA_ACCUMULATION_APPLIED: AppliedRuleVersion = {
  jurisdictionRuleId: ID.JURISDICTION_RULE.waAccumulationPeriod,
  ruleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
  ruleKey: "storage.accumulation_period",
  versionLabel: "2026",
  citation:
    "WA universal waste accumulation period — see rule_version.citation",
  inputs: { containerType: "light_category_sound" },
  outcome: "max_duration_days=365",
};

const WA_CLASSIFICATION_APPLIED: AppliedRuleVersion = {
  jurisdictionRuleId: ID.JURISDICTION_RULE.waWasteClassification,
  ruleVersionId: ID.RULE_VERSION.waWasteClassification2026,
  ruleKey: "classification.waste_stream",
  versionLabel: "2026",
  citation: "WA waste classification — see rule_version.citation",
  inputs: { chemistry: "li_nmc", applicationClass: "vehicle" },
  outcome: "light_category",
};

const FEDERAL_TRANSPORT_APPLIED: AppliedRuleVersion = {
  jurisdictionRuleId: ID.JURISDICTION_RULE.federalTransport,
  ruleVersionId: ID.RULE_VERSION.federalTransport2026,
  ruleKey: "transport.basic_description",
  versionLabel: "2026",
  citation: "Federal transport documentation — see rule_version.citation",
  inputs: { unIdentifier: "un3480" },
  outcome: "basic_description_sequence",
};

// ---------------------------------------------------------------------------
// Tenancy and identity
// ---------------------------------------------------------------------------

export const organizations: readonly Organization[] = [
  {
    id: ID.ORG.cascade,
    name: "Cascade Auto Recyclers",
    legalName: "Cascade Auto Recyclers LLC",
    slug: "cascade-auto-recyclers",
    handlerIdentifier: "WA-HANDLER-004182",
    handlerSizeClass: "small_handler",
    primaryAddress: {
      line1: "1420 Industrial Way SW",
      line2: null,
      city: "Tumwater",
      region: "WA",
      postalCode: "98512",
      country: "US",
    },
    mailingAddress: null,
    timeZone: "America/Los_Angeles",
    primaryJurisdictionId: ID.JURISDICTION.washington,
    jurisdictionProfile: null,
    emergencyResponsePhone: "+1-800-555-0142",
    emergencyResponseContractRef: "ERI-CASCADE-2026-0117",
    // D-32. Verified once, by a person, and the verification has since lapsed.
    // **A lapsed verification is treated exactly as an absent one** — one state,
    // not two — so this row and Rainier's reach the same screen state from
    // opposite directions, which is the pair worth having. It points backwards,
    // so it stays lapsed rather than drifting (§8.2).
    emergencyVerifiedAt: "2025-03-14T17:40:00.000Z",
    emergencyVerifiedBy: ID.USER.martaManager,
    // Organization configuration, not a rule and not a threshold: the tenant
    // chose this interval. Null on the other two means the platform default
    // applies, and nothing in `src/` holds that default yet — see the
    // build-notes.
    emergencyReverificationIntervalMonths: 12,
    defaultTransportMode: "ground",
    status: "active",
    batteryRecordSeq: 5,
    containerSeq: 3,
    lotSeq: 1,
    shipmentSeq: 2,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
    createdBy: null,
    updatedBy: null,
  },
  {
    id: ID.ORG.rainier,
    name: "Rainier Mobility Services",
    legalName: "Rainier Mobility Services Inc.",
    slug: "rainier-mobility-services",
    handlerIdentifier: "WA-HANDLER-009907",
    handlerSizeClass: "undetermined",
    primaryAddress: {
      line1: "88 Puyallup Avenue",
      line2: "Suite 3",
      city: "Tacoma",
      region: "WA",
      postalCode: "98421",
      country: "US",
    },
    mailingAddress: null,
    timeZone: "America/Los_Angeles",
    primaryJurisdictionId: ID.JURISDICTION.washington,
    jurisdictionProfile: null,
    // No emergency number on file. E-11 blocks shipment document generation for
    // this tenant until P2 or P6 supplies one — a real state, seeded.
    emergencyResponsePhone: null,
    emergencyResponseContractRef: null,
    // Never verified, because there is nothing to verify. D-32's other entry
    // point into the single unverified state.
    emergencyVerifiedAt: null,
    emergencyVerifiedBy: null,
    emergencyReverificationIntervalMonths: null,
    defaultTransportMode: "ground",
    status: "active",
    batteryRecordSeq: 1,
    containerSeq: 0,
    lotSeq: 0,
    shipmentSeq: 0,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
    createdBy: null,
    updatedBy: null,
  },
  {
    // The third tenant, and it exists for one reason: **no Terms of Service
    // acceptance in force** (E-12, Rules 7.1, 7.2). Intake is blocked
    // organization-wide here and every read-only route stays reachable, which is
    // the behaviour that cannot be demonstrated against the other two.
    //
    // It also holds no battery record, no container and no catalog proposal, so
    // E-1's five role variants render against a genuinely empty tenant rather
    // than against a table a test emptied.
    id: ID.ORG.olympic,
    name: "Olympic Mobility Supply",
    legalName: "Olympic Mobility Supply LLC",
    slug: "olympic-mobility-supply",
    handlerIdentifier: null,
    handlerSizeClass: "undetermined",
    primaryAddress: {
      line1: "312 Marine Drive",
      line2: null,
      city: "Port Angeles",
      region: "WA",
      postalCode: "98362",
      country: "US",
    },
    mailingAddress: null,
    timeZone: "America/Los_Angeles",
    primaryJurisdictionId: ID.JURISDICTION.washington,
    jurisdictionProfile: null,
    // A number on file that nobody has verified — the third shape of D-32's one
    // unverified state, and the one a screen is most likely to render as
    // "verified" by mistake.
    emergencyResponsePhone: "+1-800-555-0197",
    emergencyResponseContractRef: null,
    emergencyVerifiedAt: null,
    emergencyVerifiedBy: null,
    emergencyReverificationIntervalMonths: null,
    defaultTransportMode: "ground",
    status: "active",
    batteryRecordSeq: 0,
    containerSeq: 0,
    lotSeq: 0,
    shipmentSeq: 0,
    createdAt: T.olympicCreated,
    updatedAt: T.olympicCreated,
    createdBy: null,
    updatedBy: null,
  },
];

export const users: readonly User[] = [
  {
    id: ID.USER.danaHandler,
    email: "dana.okafor@cascade-recyclers.example",
    fullName: "Dana Okafor",
    phone: "+1-360-555-0113",
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: T.spreadIntake,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.USER.martaManager,
    email: "marta.bellini@cascade-recyclers.example",
    fullName: "Marta Bellini",
    phone: "+1-360-555-0128",
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: T.scuffedIntake,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.USER.samAuditor,
    email: "s.reyes@northbeam-underwriting.example",
    fullName: "Sam Reyes",
    phone: null,
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.USER.platformAdmin,
    email: "admin@nextsketch.example",
    fullName: "Platform Admin",
    phone: null,
    avatarUrl: null,
    isPlatformAdmin: true,
    locale: "en-US",
    status: "active",
    lastSeenAt: T.spreadIntake,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.USER.joRainierHandler,
    email: "jo.mensah@rainier-mobility.example",
    fullName: "Jo Mensah",
    phone: null,
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  // The four roles that had no fixture identity, so that a developer and a
  // Playwright setup project can sign in as **each of the six** through the real
  // form (D-39). Without them the guard's matrix is asserted rather than walked.
  {
    id: ID.USER.priyaProducer,
    email: "priya.narang@cascade-recyclers.example",
    fullName: "Priya Narang",
    phone: "+1-360-555-0164",
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: T.scuffedIntake,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.USER.omarTechnician,
    email: "omar.haddad@cascade-recyclers.example",
    fullName: "Omar Haddad",
    phone: "+1-360-555-0171",
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: T.mobilityIntake,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    // A second external auditor whose grant has run out. The user row is
    // untouched by that — **access ends, the person does not** (Rule 1.13).
    id: ID.USER.leeAuditorExpired,
    email: "l.novak@northbeam-underwriting.example",
    fullName: "Lee Novak",
    phone: null,
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: "2026-07-30T09:05:00.000Z",
    createdAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-07-01T10:00:00.000Z",
  },
  {
    id: ID.USER.rosaOlympicManager,
    email: "rosa.delgado@olympic-mobility.example",
    fullName: "Rosa Delgado",
    phone: "+1-360-555-0188",
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: null,
    createdAt: T.olympicCreated,
    updatedAt: T.olympicCreated,
  },
  {
    id: ID.USER.tomOlympicHandler,
    email: "tom.ashby@olympic-mobility.example",
    fullName: "Tom Ashby",
    phone: null,
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: null,
    createdAt: T.olympicCreated,
    updatedAt: T.olympicCreated,
  },
  // b3-15 — Lena, P4 at Olympic (spec §6).
  ...B3_15.users,
];

export const memberships: readonly Membership[] = [
  {
    id: ID.MEMBERSHIP.danaCascade,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.danaHandler,
    invitedEmail: null,
    role: "compliance_handler",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: T.orgCreated,
    // Retained after acceptance so `/invite/[token]` has a subject for the
    // `used` state. The token is spent; the hash is what proves it was this one.
    inviteTokenHash: INVITE_TOKEN_HASHES.usedHandler,
    inviteExpiresAt: null,
    acceptedAt: T.orgCreated,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.MEMBERSHIP.martaCascade,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.martaManager,
    invitedEmail: null,
    role: "facility_manager",
    // D-35. Cascade's **only** holder, which is what makes Rule 1.12's "an
    // organization always retains at least one" a state a screen can be tested
    // against rather than a sentence in a document.
    holdsBindingAuthority: true,
    invitedBy: null,
    invitedAt: null,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: T.orgCreated,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.MEMBERSHIP.samCascade,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.samAuditor,
    invitedEmail: null,
    role: "auditor",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-08-01T12:00:00.000Z",
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-08-02T08:14:00.000Z",
    revokedAt: null,
    revokedBy: null,
    // Rules 1.15, 1.18 — a grant carries a stated reason, a stated scope and an
    // expiry, and it cannot be created without one. See `STAYS_IN_FORCE`.
    grantReason: "Annual insurance underwriting review",
    grantScope: "Full audit scope — Cascade Auto Recyclers",
    grantExpiresAt: STAYS_IN_FORCE,
    createdAt: "2026-08-01T12:00:00.000Z",
    updatedAt: "2026-08-02T08:14:00.000Z",
  },
  {
    id: ID.MEMBERSHIP.joRainier,
    organizationId: ID.ORG.rainier,
    userId: ID.USER.joRainierHandler,
    invitedEmail: null,
    role: "compliance_handler",
    // **False, and this is a judgment call recorded in the build-notes.** D-35
    // makes binding authority an attribute of a *facility manager* membership,
    // and Jo is a compliance handler — so `true` here would produce a row whose
    // flag every consumer of Rule 7.3 must then ignore, and a
    // "Binding authority: yes" cell beside a role that cannot sign. Rainier
    // therefore holds none, which is itself a state D-35 names a remedy for.
    holdsBindingAuthority: false,
    invitedBy: null,
    invitedAt: null,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: T.orgCreated,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    // Invited, not accepted. `userId` is null and `invitedEmail` carries the
    // invitation until it is — a real intermediate state, seeded.
    id: ID.MEMBERSHIP.pendingInvite,
    organizationId: ID.ORG.cascade,
    userId: null,
    invitedEmail: "new.handler@cascade-recyclers.example",
    role: "compliance_handler",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-08-17T14:30:00.000Z",
    inviteTokenHash: INVITE_TOKEN_HASHES.pendingHandler,
    // Was 2026-08-24, which had already passed before this unit merged — the
    // one live invitation in the set was expired, so the `valid` branch of
    // `/invite/[token]` was unreachable. See `STAYS_IN_FORCE`.
    inviteExpiresAt: STAYS_IN_FORCE,
    acceptedAt: null,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: "2026-08-17T14:30:00.000Z",
    updatedAt: "2026-08-17T14:30:00.000Z",
  },
  {
    id: ID.MEMBERSHIP.priyaCascade,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.priyaProducer,
    invitedEmail: null,
    role: "producer_compliance_officer",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-06-02T09:00:00.000Z",
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-06-02T15:41:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: "2026-06-02T09:00:00.000Z",
    updatedAt: "2026-06-02T15:41:00.000Z",
  },
  {
    id: ID.MEMBERSHIP.omarCascade,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.omarTechnician,
    invitedEmail: null,
    role: "mobility_supplier_technician",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-06-02T09:00:00.000Z",
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-06-03T07:22:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: "2026-06-02T09:00:00.000Z",
    updatedAt: "2026-06-03T07:22:00.000Z",
  },
  {
    // P6 acting **inside** a tenant. Rule 1.17 — platform scope alone confers no
    // tenant data access; this row is the access, and it is the row that makes
    // `actorType: "platform_admin"` true of everything done under it (Rules
    // 1.18, 12.7). Without a grant row, P6 resolves no context here at all.
    id: ID.MEMBERSHIP.platformAdminCascadeGrant,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.platformAdmin,
    invitedEmail: null,
    role: "platform_admin",
    // Rules 1.19, 7.4 — never, under any grant. A platform admin accepting a
    // customer's terms is not consent.
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-08-14T11:00:00.000Z",
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-08-14T11:02:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: "Support request 4471 — intake photos not attaching",
    grantScope: "Cascade Auto Recyclers — intake and battery records",
    grantExpiresAt: STAYS_IN_FORCE,
    createdAt: "2026-08-14T11:00:00.000Z",
    updatedAt: "2026-08-14T11:02:00.000Z",
  },
  {
    // The same platform admin, at Rainier, **expired**. Rule 1.17 is not a claim
    // in a document while this row exists: the identical user resolves a context
    // at Cascade and none here, and the only difference is the grant.
    id: ID.MEMBERSHIP.platformAdminRainierExpired,
    organizationId: ID.ORG.rainier,
    userId: ID.USER.platformAdmin,
    invitedEmail: null,
    role: "platform_admin",
    holdsBindingAuthority: false,
    invitedBy: null,
    invitedAt: "2026-06-01T09:00:00.000Z",
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-06-01T09:05:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: "Migration assistance during onboarding",
    grantScope: "Rainier Mobility Services — battery records",
    grantExpiresAt: "2026-06-30T23:59:59.000Z",
    createdAt: "2026-06-01T09:00:00.000Z",
    updatedAt: "2026-06-01T09:05:00.000Z",
  },
  {
    // Rule 1.28 — an expired grant ends access **inside an already-open
    // session**, not at the next sign-in. The row is accepted and unrevoked, so
    // the expiry is the only thing standing between Lee and the records: exactly
    // the case a `revokedAt`-only check would get wrong.
    id: ID.MEMBERSHIP.leeCascadeExpired,
    organizationId: ID.ORG.cascade,
    userId: ID.USER.leeAuditorExpired,
    invitedEmail: null,
    role: "auditor",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-07-01T10:00:00.000Z",
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-07-01T12:30:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: "Quarterly coverage review",
    grantScope: "Cascade Auto Recyclers — July shipment records",
    grantExpiresAt: "2026-07-31T17:00:00.000Z",
    createdAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-07-01T12:30:00.000Z",
  },
  {
    id: ID.MEMBERSHIP.rosaOlympic,
    organizationId: ID.ORG.olympic,
    userId: ID.USER.rosaOlympicManager,
    invitedEmail: null,
    role: "facility_manager",
    // Olympic's acceptor. E-12's block names **a person**, and this is who it
    // names — a block that can only refuse is the failure D-35 forbids.
    holdsBindingAuthority: true,
    invitedBy: null,
    invitedAt: null,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: T.olympicCreated,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: T.olympicCreated,
    updatedAt: T.olympicCreated,
  },
  {
    id: ID.MEMBERSHIP.tomOlympic,
    organizationId: ID.ORG.olympic,
    userId: ID.USER.tomOlympicHandler,
    invitedEmail: null,
    role: "compliance_handler",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.rosaOlympicManager,
    invitedAt: T.olympicCreated,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-08-10T09:15:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: T.olympicCreated,
    updatedAt: "2026-08-10T09:15:00.000Z",
  },
  {
    // The **second** membership for a user who already has one, and the only
    // reason the organization switcher is reachable at all: E-16 says the
    // control is absent on one membership, so proving the absence needs someone
    // who has two. Rules 1.4, 1.5 — one role per organization, and the roles do
    // not combine: Marta signs Cascade's terms and cannot sign Olympic's.
    id: ID.MEMBERSHIP.martaOlympic,
    organizationId: ID.ORG.olympic,
    userId: ID.USER.martaManager,
    invitedEmail: null,
    role: "facility_manager",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.rosaOlympicManager,
    invitedAt: T.olympicCreated,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: "2026-08-10T10:40:00.000Z",
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: T.olympicCreated,
    updatedAt: "2026-08-10T10:40:00.000Z",
  },
  {
    // Token state `expired` — never accepted, never withdrawn, simply past its
    // window. Seven days from `invitedAt`.
    id: ID.MEMBERSHIP.expiredInvite,
    organizationId: ID.ORG.cascade,
    userId: null,
    invitedEmail: "ops.lead@cascade-recyclers.example",
    role: "facility_manager",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-07-25T09:00:00.000Z",
    inviteTokenHash: INVITE_TOKEN_HASHES.expiredManager,
    inviteExpiresAt: "2026-08-01T09:00:00.000Z",
    acceptedAt: null,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: "2026-07-25T09:00:00.000Z",
    updatedAt: "2026-07-25T09:00:00.000Z",
  },
  {
    // Token state `revoked`. Its window is still open on purpose, so the state
    // under test is the withdrawal and not an expiry that would have masked it —
    // `revoked` outranks `expired` in the precedence, and a fixture that holds
    // both proves nothing about which one the adapter read.
    id: ID.MEMBERSHIP.revokedInvite,
    organizationId: ID.ORG.cascade,
    userId: null,
    invitedEmail: "coverage.review@northbeam-underwriting.example",
    role: "auditor",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.martaManager,
    invitedAt: "2026-08-05T13:00:00.000Z",
    inviteTokenHash: INVITE_TOKEN_HASHES.revokedAuditor,
    inviteExpiresAt: STAYS_IN_FORCE,
    acceptedAt: null,
    // **Revocation is never a delete** (Rule 1.13). The row stays, and so does
    // the record of who withdrew it.
    revokedAt: "2026-08-08T16:20:00.000Z",
    revokedBy: ID.USER.martaManager,
    // Rule 1.15 — the grant carried an expiry from the moment it was issued,
    // because one that could be created without an expiry is the defect.
    grantReason: "Coverage review — withdrawn before acceptance",
    grantScope: "Cascade Auto Recyclers — shipment records",
    grantExpiresAt: STAYS_IN_FORCE,
    createdAt: "2026-08-05T13:00:00.000Z",
    updatedAt: "2026-08-08T16:20:00.000Z",
  },
  // b3-15 — Lena's P4 membership at Olympic (spec §6).
  ...B3_15.memberships,
];

export const tosAcceptances: readonly TosAcceptance[] = [
  {
    id: ID.TOS.cascadeInForce,
    organizationId: ID.ORG.cascade,
    status: "in_force",
    userId: ID.USER.martaManager,
    documentKey: "terms_of_service",
    documentVersion: "2026-06",
    documentContentHash:
      "3b1a7e4c8d29f05b6a1c3e7d9f2b48a05c6d1e7f3a9b2c4d5e6f7089abcdef01",
    trainingRightsGranted: true,
    grants: { modelTraining: true, aggregateBenchmarking: false },
    acceptedAt: "2026-06-01T09:12:00.000Z",
    inForceOn: "2026-06-01",
    reacceptanceDeadlineOn: null,
    supersedesTosAcceptanceId: null,
    revokedAt: null,
    revokedBy: null,
    revocationReason: null,
    ipAddress: "198.51.100.24",
    userAgent: "Mozilla/5.0",
    createdAt: "2026-06-01T09:12:00.000Z",
    updatedAt: "2026-06-01T09:12:00.000Z",
  },
  {
    id: ID.TOS.rainierInForce,
    organizationId: ID.ORG.rainier,
    status: "in_force",
    userId: ID.USER.joRainierHandler,
    documentKey: "terms_of_service",
    documentVersion: "2026-06",
    documentContentHash:
      "3b1a7e4c8d29f05b6a1c3e7d9f2b48a05c6d1e7f3a9b2c4d5e6f7089abcdef01",
    trainingRightsGranted: true,
    grants: { modelTraining: true, aggregateBenchmarking: false },
    acceptedAt: "2026-06-04T16:41:00.000Z",
    inForceOn: "2026-06-04",
    reacceptanceDeadlineOn: null,
    supersedesTosAcceptanceId: null,
    revokedAt: null,
    revokedBy: null,
    revocationReason: null,
    ipAddress: "198.51.100.77",
    userAgent: "Mozilla/5.0",
    createdAt: "2026-06-04T16:41:00.000Z",
    updatedAt: "2026-06-04T16:41:00.000Z",
  },
  {
    // **E-12, and T-47's whole point: `not_accepted` is a real row, not an
    // absent one.** Intake is blocked organization-wide at Olympic (Rules 7.1,
    // 7.2) and every read-only route stays reachable, so the organization can be
    // set up while consent is pending. Nothing here may be read as a partial
    // acceptance: no user, no instant, and **no training-rights grant** — D-2
    // makes that grant the thing that has to be in force before the first
    // battery is logged, so `false` is the only honest value.
    id: ID.TOS.olympicNotAccepted,
    organizationId: ID.ORG.olympic,
    status: "not_accepted",
    userId: null,
    documentKey: "terms_of_service",
    documentVersion: "2026-06",
    documentContentHash:
      "3b1a7e4c8d29f05b6a1c3e7d9f2b48a05c6d1e7f3a9b2c4d5e6f7089abcdef01",
    trainingRightsGranted: false,
    grants: {},
    acceptedAt: null,
    inForceOn: null,
    reacceptanceDeadlineOn: null,
    supersedesTosAcceptanceId: null,
    revokedAt: null,
    revokedBy: null,
    revocationReason: null,
    ipAddress: null,
    userAgent: null,
    createdAt: T.olympicCreated,
    updatedAt: T.olympicCreated,
  },
];

// ---------------------------------------------------------------------------
// Rules as data
// ---------------------------------------------------------------------------

export const jurisdictions: readonly Jurisdiction[] = [
  {
    id: ID.JURISDICTION.federal,
    code: "US",
    name: "United States",
    level: "federal",
    parentJurisdictionId: null,
    countryCode: "US",
    subdivisionCode: null,
    effectiveOn: null,
    expiresOn: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  {
    id: ID.JURISDICTION.washington,
    code: "US-WA",
    name: "Washington",
    level: "state",
    parentJurisdictionId: ID.JURISDICTION.federal,
    countryCode: "US",
    subdivisionCode: "WA",
    effectiveOn: null,
    expiresOn: null,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
  },
  // b1b-12 — every other state and DC (spec §6).
  ...B1B_12.jurisdictions,
];

export const jurisdictionRules: readonly JurisdictionRule[] = [
  {
    id: ID.JURISDICTION_RULE.waAccumulationPeriod,
    jurisdictionId: ID.JURISDICTION.washington,
    ruleKey: "storage.accumulation_period",
    domain: "storage_accumulation",
    title: "Accumulation period and alert ladder",
    description:
      "How long material may accumulate before it must move, and when the handler is warned.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  {
    id: ID.JURISDICTION_RULE.waWasteClassification,
    jurisdictionId: ID.JURISDICTION.washington,
    ruleKey: "classification.waste_stream",
    domain: "waste_classification",
    title: "Waste stream by chemistry and condition",
    description:
      "Which stream a confirmed chemistry falls into in this jurisdiction, and what displaces the federal baseline.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  {
    id: ID.JURISDICTION_RULE.federalTransport,
    jurisdictionId: ID.JURISDICTION.federal,
    ruleKey: "transport.basic_description",
    domain: "transport",
    title: "Basic description sequence and emergency response information",
    description:
      "The required field sequence on a shipping paper line, and the emergency response information that must accompany it.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  {
    id: ID.JURISDICTION_RULE.federalRetention,
    jurisdictionId: ID.JURISDICTION.federal,
    ruleKey: "retention.shipment_record",
    domain: "retention",
    title: "Shipment record retention period",
    description:
      "How long a shipment record and its documents are retained. Read at ship time and stamped on the shipment.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: T.orgCreated,
    updatedAt: T.orgCreated,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  // Added in b1a-06, never edited into an existing row (D-58 item 2).
  {
    id: ID.JURISDICTION_RULE.federalShipperCertification,
    jurisdictionId: ID.JURISDICTION.federal,
    ruleKey: "transport.shipper_certification",
    domain: "transport",
    title: "Shipper certification statement",
    description:
      "The certification the shipper signs on every shipping paper, printed verbatim.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: RULES_AUTHORED_B1A_06,
    updatedAt: RULES_AUTHORED_B1A_06,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  // Added in b1a-08, never edited into an existing row — planning's
  // SPEC_ddr-packaging-rule-data_2026-10-22.md (Rule 6.15, D-71). Beside
  // transport.basic_description, on the same jurisdiction.
  {
    id: ID.JURISDICTION_RULE.federalDdrPackaging,
    jurisdictionId: ID.JURISDICTION.federal,
    ruleKey: "transport.ddr_packaging",
    domain: "transport",
    title: "Damaged/defective packaging and marking",
    description:
      "How a damaged, defective or recalled battery is packed and marked for transport, by chemistry family, and the air prohibition.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: RULES_AUTHORED_B1A_08,
    updatedAt: RULES_AUTHORED_B1A_08,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  // Added in b1a-06 — the owner's call: the label wording is rule data (Rule 4.18).
  {
    id: ID.JURISDICTION_RULE.waContainerLabel,
    jurisdictionId: ID.JURISDICTION.washington,
    ruleKey: "storage.container_label",
    domain: "labeling_marking",
    title: "Container label wording",
    description:
      "The phrase a battery accumulation container must carry, printed verbatim on its label.",
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: RULES_AUTHORED_B1A_06,
    updatedAt: RULES_AUTHORED_B1A_06,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  // b1b-12 — each Appendix A state's two producer rules.
  ...B1B_12.jurisdictionRules,
  // b1b-13 — each Appendix B state's filings rule (Rule 8.18).
  ...B1B_13.jurisdictionRules,
  // b1b-14 — Washington's fire code for stored lithium batteries (Rule 9.7).
  ...B1B_14.jurisdictionRules,
  // b3-15 — three federal transport rules: identifiers, air travel, work vehicle.
  ...B3_15.jurisdictionRules,
];

export const ruleVersions: readonly RuleVersion[] = [
  {
    id: ID.RULE_VERSION.waAccumulationPeriod2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waAccumulationPeriod,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation:
      "WAC universal waste accumulation — fixture citation, not legal text",
    citationUrl: null,
    sourceDocumentRef: "fixture",
    payload: {
      maxDurationDays: 365,
      alertOffsetsDays: { early: 90, mid: 60, final: 30 },
      measure: "days",
    },
    payloadSchemaKey: "storage.accumulation_period.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: "2025-12-15T00:00:00.000Z",
    publishedBy: ID.USER.platformAdmin,
    createdAt: "2025-12-01T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
  },
  {
    // Drafted, never published. A decision must not be able to resolve it (T-42),
    // and a test asserts exactly that.
    id: ID.RULE_VERSION.waAccumulationPeriodDraft2027,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waAccumulationPeriod,
    versionLabel: "2027-draft",
    effectiveOn: "2027-01-01",
    expiresOn: null,
    citation: "WAC universal waste accumulation, proposed — fixture citation",
    citationUrl: null,
    sourceDocumentRef: "fixture",
    payload: {
      maxDurationDays: 270,
      alertOffsetsDays: { early: 90, mid: 60, final: 30 },
      measure: "days",
    },
    payloadSchemaKey: "storage.accumulation_period.v1",
    supersedesRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    status: "draft",
    publishedAt: null,
    publishedBy: null,
    createdAt: "2026-08-10T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
  },
  {
    id: ID.RULE_VERSION.waWasteClassification2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waWasteClassification,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation: "WAC waste classification — fixture citation, not legal text",
    citationUrl: null,
    sourceDocumentRef: "fixture",
    payload: {
      lightCategoryChemistries: [
        "li_nmc",
        "li_nca",
        "li_lfp",
        "li_lco",
        "li_lmo",
        "li_lto",
        "li_ion_unspecified",
        "lead_acid_sealed",
        "lead_acid_flooded",
        "nimh",
      ],
      ddrForcesFullyRegulated: false,
    },
    payloadSchemaKey: "classification.waste_stream.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: "2025-12-15T00:00:00.000Z",
    publishedBy: ID.USER.platformAdmin,
    createdAt: "2025-12-01T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
  },
  {
    id: ID.RULE_VERSION.federalTransport2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.federalTransport,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation:
      "Federal transport documentation — fixture citation, not legal text",
    citationUrl: null,
    sourceDocumentRef: "fixture",
    payload: {
      descriptionSequence: [
        "un_identifier",
        "proper_shipping_name",
        "hazard_class",
        "packing_group",
      ],
      requiresTwentyFourHourNumber: true,
    },
    payloadSchemaKey: "transport.basic_description.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: "2025-12-15T00:00:00.000Z",
    publishedBy: ID.USER.platformAdmin,
    createdAt: "2025-12-01T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
  },
  {
    id: ID.RULE_VERSION.federalRetention2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.federalRetention,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation: "Federal record retention — fixture citation, not legal text",
    citationUrl: null,
    sourceDocumentRef: "fixture",
    // Three-year retention is a rule payload, never a literal in code.
    payload: { retentionYears: 3 },
    payloadSchemaKey: "retention.shipment_record.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: "2025-12-15T00:00:00.000Z",
    publishedBy: ID.USER.platformAdmin,
    createdAt: "2025-12-01T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
  },
  {
    // Authored by planning in brief 06 (D-58 item 2). The statement is the
    // version's payload, verbatim — it is written nowhere in application code.
    id: ID.RULE_VERSION.federalShipperCertification2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.federalShipperCertification,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation: "49 CFR 172.204(a)",
    citationUrl: null,
    sourceDocumentRef: "BRIEF_b1a-06-documents.md, outcome 9",
    payload: {
      statement:
        "This is to certify that the above-named materials are properly classified, described, packaged, marked and labeled, and are in proper condition for transportation according to the applicable regulations of the Department of Transportation.",
    },
    payloadSchemaKey: "transport.shipper_certification.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: RULES_AUTHORED_B1A_06,
    publishedBy: ID.USER.platformAdmin,
    createdAt: RULES_AUTHORED_B1A_06,
    createdBy: ID.USER.platformAdmin,
  },
  {
    // The owner's call in b1a-06: the wording the sound drum's label already
    // carries, as data. Printed verbatim, its own casing included.
    id: ID.RULE_VERSION.waContainerLabel2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waContainerLabel,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation: "40 CFR 273.14(a), as adopted by WAC 173-303-573",
    citationUrl: null,
    sourceDocumentRef: "b1a-06 owner decision (container label wording)",
    payload: { phrase: "UNIVERSAL WASTE — BATTERIES" },
    payloadSchemaKey: "storage.container_label.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: RULES_AUTHORED_B1A_06,
    publishedBy: ID.USER.platformAdmin,
    createdAt: RULES_AUTHORED_B1A_06,
    createdBy: ID.USER.platformAdmin,
  },
  {
    // Authored by planning in SPEC_ddr-packaging-rule-data_2026-10-22.md
    // (Rule 6.15; D-58 #5, #12; D-71). Every item carries its own citation and
    // the packet prints each beside it (Rule 12.15). Lithium ion and lithium
    // metal only: federal DDR packaging covers lithium, and a chemistry with
    // no family here has no rule on file. The packing level is not on file
    // (D-58 #12) and the packet says so. The air block cites the same row.
    id: ID.RULE_VERSION.federalDdrPackaging2026,
    jurisdictionRuleId: ID.JURISDICTION_RULE.federalDdrPackaging,
    versionLabel: "2026",
    effectiveOn: "2026-01-01",
    expiresOn: null,
    citation: "49 CFR 173.185(f)",
    citationUrl: null,
    sourceDocumentRef: "SPEC_ddr-packaging-rule-data_2026-10-22.md",
    payload: {
      families: [
        {
          familyKey: "lithium_ion",
          chemistries: [
            "li_nmc",
            "li_nca",
            "li_lfp",
            "li_lco",
            "li_lmo",
            "li_lto",
            "li_ion_unspecified",
          ],
          markingText: "Damaged/defective lithium ion battery",
        },
        {
          familyKey: "lithium_metal",
          chemistries: ["lithium_metal"],
          markingText: "Damaged/defective lithium metal battery",
        },
      ],
      packaging: [
        {
          item: "Inner packaging",
          requirement:
            "Each battery in its own non-metallic inner packaging that completely encloses it",
          citation: "49 CFR 173.185(f)(1)",
        },
        {
          item: "Cushioning",
          requirement:
            "The inner packaging is surrounded by cushioning that is non-combustible and non-conductive",
          citation: "49 CFR 173.185(f)(2)",
        },
        {
          item: "Per package",
          requirement:
            "One battery per inner packaging, one inner packaging per outer packaging",
          citation: "49 CFR 173.185(f); PHMSA DDR brochure (Mar 2023)",
        },
        {
          item: "Outer packaging",
          requirement: "Outer packaging meeting 49 CFR 173.185(f)(3)",
          citation: "49 CFR 173.185(f)(3)",
        },
      ],
      packingLevel: null,
      marking: {
        citation: "49 CFR 173.185(f)(4)",
        minimumHeight: "12 mm (0.47 in)",
        minimumHeightCitation: "49 CFR 173.185(f)(4)",
      },
      air: {
        requirement: "Forbidden",
        citation: "49 CFR 173.185(f)",
      },
    },
    payloadSchemaKey: "transport.ddr_packaging.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: RULES_AUTHORED_B1A_08,
    publishedBy: ID.USER.platformAdmin,
    createdAt: RULES_AUTHORED_B1A_08,
    createdBy: ID.USER.platformAdmin,
  },
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.ruleVersions,
  // b1b-12 — Appendix A, transcribed (Rule 8.7).
  ...B1B_12.ruleVersions,
  // b1b-13 — Appendix B, transcribed (Rule 8.18).
  ...B1B_13.ruleVersions,
  // b1b-14 — Appendix C, transcribed: one published, one draft (Rule 9.7).
  ...B1B_14.ruleVersions,
  // b3-15 — Appendix D.1–D.4: three published, two draft (Rules 11.4, 11.11).
  ...B3_15.ruleVersions,
];

/**
 * The same mobility pack, two jurisdictions, two answers.
 *
 * This is the whole reason `format_classification` is a table and not a column
 * on `battery_record` (`ERD.md` §4.4).
 */
export const formatClassifications: readonly FormatClassification[] = [
  {
    id: ID.FORMAT_CLASSIFICATION.mobilityScooterWa,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.mobilityScooter,
    jurisdictionId: ID.JURISDICTION.washington,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waWasteClassification,
    ruleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    formatCategory: "medium_format",
    inputsSnapshot: {
      chemistry: "lead_acid_sealed",
      batteryMassKg: "24.500",
      ratedEnergyWh: "1200.000",
      removability: "tool_removable",
    },
    evaluationTrace: [WA_CLASSIFICATION_APPLIED],
    citation: "WAC waste classification — fixture citation, not legal text",
    isOverride: false,
    overrideReason: null,
    determinedAt: T.mobilityIntake,
    determinedBy: null,
    isCurrent: true,
    supersedesFormatClassificationId: null,
    createdAt: T.mobilityIntake,
  },
  {
    id: ID.FORMAT_CLASSIFICATION.mobilityScooterFederal,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.mobilityScooter,
    jurisdictionId: ID.JURISDICTION.federal,
    jurisdictionRuleId: ID.JURISDICTION_RULE.federalTransport,
    ruleVersionId: ID.RULE_VERSION.federalTransport2026,
    formatCategory: "not_covered",
    inputsSnapshot: {
      chemistry: "lead_acid_sealed",
      batteryMassKg: "24.500",
      ratedEnergyWh: "1200.000",
      removability: "tool_removable",
    },
    evaluationTrace: [FEDERAL_TRANSPORT_APPLIED],
    citation:
      "Federal transport documentation — fixture citation, not legal text",
    isOverride: false,
    overrideReason: null,
    determinedAt: T.mobilityIntake,
    determinedBy: null,
    isCurrent: true,
    supersedesFormatClassificationId: null,
    createdAt: T.mobilityIntake,
  },
];

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const catalogEntries: readonly CatalogEntry[] = [
  {
    id: ID.CATALOG.vehicleTractionNmc,
    organizationId: null,
    manufacturerName: "Northvale Cell Systems",
    brandName: "Northvale",
    modelName: "NV-TP400",
    partNumber: "NV-TP400-96S",
    partNumberNormalized: "NVTP40096S",
    gtin: null,
    applicationClass: "vehicle",
    removability: "tool_removable",
    chemistry: "li_nmc",
    cellFormFactor: "prismatic",
    nominalVoltageV: "355.200",
    ratedCapacityAh: "220.000",
    ratedEnergyWh: "78100.000",
    massKg: "480.000",
    unIdentifier: "un3480",
    properShippingName: "Lithium ion batteries",
    hazardClass: "9",
    packingGroup: "not_applicable",
    un383SummaryUrl: null,
    labelTextPatterns: { model: ["NV-TP400", "NVTP400"] },
    dateCodeFormatKey: "northvale_yyww",
    sourceType: "manufacturer_datasheet",
    sourceUrl: null,
    status: "published",
    verifiedBy: ID.USER.platformAdmin,
    verifiedAt: "2026-06-15T00:00:00.000Z",
    createdAt: "2026-06-15T00:00:00.000Z",
    updatedAt: "2026-06-15T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  {
    // A small mobility pack, described as completely as a vehicle module.
    // FR-4.4 — same fields, same completeness expectations.
    id: ID.CATALOG.mobilityScooterSla,
    organizationId: null,
    manufacturerName: "Ridgeline Mobility",
    brandName: "Ridgeline",
    modelName: "RM-24V50",
    partNumber: "RM-24V50-AGM",
    partNumberNormalized: "RM24V50AGM",
    gtin: null,
    applicationClass: "small_mobility",
    removability: "tool_removable",
    chemistry: "lead_acid_sealed",
    cellFormFactor: "not_applicable",
    nominalVoltageV: "24.000",
    ratedCapacityAh: "50.000",
    ratedEnergyWh: "1200.000",
    massKg: "24.500",
    unIdentifier: null,
    properShippingName: null,
    hazardClass: null,
    packingGroup: "not_applicable",
    un383SummaryUrl: null,
    labelTextPatterns: { model: ["RM-24V50", "RM24V50"] },
    dateCodeFormatKey: "ridgeline_mmyy",
    sourceType: "manufacturer_datasheet",
    sourceUrl: null,
    status: "published",
    verifiedBy: ID.USER.platformAdmin,
    verifiedAt: "2026-06-20T00:00:00.000Z",
    createdAt: "2026-06-20T00:00:00.000Z",
    updatedAt: "2026-06-20T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  {
    id: ID.CATALOG.laptopCellLco,
    organizationId: null,
    manufacturerName: "Halden Micro",
    brandName: "Halden",
    modelName: "HM-L58",
    partNumber: "HM-L58-6C",
    partNumberNormalized: "HML586C",
    gtin: null,
    applicationClass: "consumer_electronics",
    removability: "non_removable",
    chemistry: "li_lco",
    cellFormFactor: "pouch",
    nominalVoltageV: "11.400",
    ratedCapacityAh: "5.200",
    ratedEnergyWh: "59.280",
    massKg: "0.310",
    unIdentifier: "un3481",
    properShippingName: "Lithium ion batteries contained in equipment",
    hazardClass: "9",
    packingGroup: "not_applicable",
    un383SummaryUrl: null,
    labelTextPatterns: null,
    dateCodeFormatKey: null,
    sourceType: "manufacturer_datasheet",
    sourceUrl: null,
    status: "published",
    verifiedBy: ID.USER.platformAdmin,
    verifiedAt: "2026-06-22T00:00:00.000Z",
    createdAt: "2026-06-22T00:00:00.000Z",
    updatedAt: "2026-06-22T00:00:00.000Z",
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
  // b1b-12 — four entries Priya declares (spec §6).
  ...B1B_12.catalogEntries,
  // b3-15 — Appendix D.5's nine mobility entries (Rule 11.12).
  ...B3_15.catalogEntries,
];

// ---------------------------------------------------------------------------
// Battery records
// ---------------------------------------------------------------------------

const EMPTY_PASSPORT = {
  materialComposition: null,
  hazardousSubstances: null,
  criticalRawMaterials: null,
  recycledContent: null,
  carbonFootprint: null,
  dismantlingInformation: null,
  safetyInformation: null,
  extinguishingAgent: null,
  certificationMarks: null,
  un383TestSummaryRef: null,
  hasUn383Summary: null,
  hasSeparateCollectionSymbol: null,
  passportExtension: null,
} as const;

export const batteryRecords: readonly BatteryRecord[] = [
  {
    ...EMPTY_PASSPORT,
    id: ID.BATTERY.vehicleTraction,
    organizationId: ID.ORG.cascade,
    recordNumber: "BR-0001",
    batteryPassportIdentifier: null,
    status: "stored",
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    catalogEntryId: ID.CATALOG.vehicleTractionNmc,
    containerId: ID.CONTAINER.soundDrum,
    archivedAt: null,
    batteryStatus: "waste",
    manufacturerName: "Northvale Cell Systems",
    manufacturerIdentifier: null,
    manufacturingPlace: null,
    manufacturedOn: "2021-11-01",
    brandName: "Northvale",
    modelName: "NV-TP400",
    partNumber: "NV-TP400-96S",
    serialNumber: "NVTP4000000091447",
    batteryMassKg: "480.000",
    chemistry: "li_nmc",
    cellFormFactor: "prismatic",
    assemblyLevel: "pack",
    applicationClass: "vehicle",
    cellCount: 288,
    moduleCount: 24,
    nominalVoltageV: "355.200",
    minVoltageV: "268.800",
    maxVoltageV: "403.200",
    ratedCapacityAh: "220.000",
    ratedEnergyWh: "78100.000",
    originalPowerW: null,
    expectedLifetimeCycles: 1500,
    operatingTempMinC: "-20.00",
    operatingTempMaxC: "55.00",
    internalResistanceMohm: null,
    cRateMax: null,
    certificationMarks: ["UN38.3", "CE"],
    stateOfChargeBand: "at_or_below_storage_limit",
    stateOfChargePercentAtIntake: "22.00",
    socSource: "vehicle_diagnostic_readout",
    socAssessedAt: T.vehicleIntake,
    dispositionRoute: "pending",
    assessedCondition: "sound",
    conditionConfirmedBy: ID.USER.danaHandler,
    conditionConfirmedAt: T.vehicleIntake,
    chemistrySource: "catalog_match_confirmed",
    chemistryConfirmedBy: ID.USER.danaHandler,
    chemistryConfirmedAt: T.vehicleIntake,
    ddrFlags: [],
    isAirTransportProhibited: false,
    conditionRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    dateCodeRaw: "2144",
    dateCodeDecodeId: ID.DATE_CODE.vehicle,
    sourceDeviceType: "passenger_vehicle",
    sourceDeviceIdentifier: "1FMFIXTURE00000147",
    sourceDeviceMake: "Fixture Motors",
    sourceDeviceModel: "Vector",
    sourceDeviceModelYear: 2021,
    provenanceSourceType: "vehicle_vin",
    provenanceRecordedAt: T.vehicleIntake,
    createdAt: T.vehicleIntake,
    updatedAt: T.vehicleIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    // A small mobility-scooter pack sitting next to a vehicle pack, in the same
    // list and the same container. PROJECT_SETUP_BMMP.md §3.2 asks for exactly
    // this, and SITE_ARCHITECTURE.md §7.8 says these screens are where the wide
    // record shows.
    ...EMPTY_PASSPORT,
    id: ID.BATTERY.mobilityScooter,
    organizationId: ID.ORG.cascade,
    recordNumber: "BR-0002",
    batteryPassportIdentifier: null,
    status: "stored",
    intakeSessionId: null,
    catalogEntryId: ID.CATALOG.mobilityScooterSla,
    containerId: ID.CONTAINER.soundDrum,
    archivedAt: null,
    batteryStatus: "waste",
    manufacturerName: "Ridgeline Mobility",
    manufacturerIdentifier: null,
    manufacturingPlace: null,
    manufacturedOn: "2022-03-01",
    brandName: "Ridgeline",
    modelName: "RM-24V50",
    partNumber: "RM-24V50-AGM",
    serialNumber: "RM24V50-FIXTURE-0043",
    batteryMassKg: "24.500",
    chemistry: "lead_acid_sealed",
    cellFormFactor: "not_applicable",
    assemblyLevel: "pack",
    applicationClass: "small_mobility",
    // A mobility pack rarely publishes cell or module counts. Nullable rather
    // than required, so nothing here is invented to satisfy a NOT NULL.
    cellCount: null,
    moduleCount: null,
    nominalVoltageV: "24.000",
    minVoltageV: null,
    maxVoltageV: null,
    ratedCapacityAh: "50.000",
    ratedEnergyWh: "1200.000",
    originalPowerW: null,
    expectedLifetimeCycles: null,
    operatingTempMinC: null,
    operatingTempMaxC: null,
    internalResistanceMohm: null,
    cRateMax: null,
    certificationMarks: null,
    stateOfChargeBand: "not_captured",
    stateOfChargePercentAtIntake: null,
    socSource: null,
    socAssessedAt: null,
    dispositionRoute: "pending",
    assessedCondition: "sound",
    conditionConfirmedBy: ID.USER.danaHandler,
    conditionConfirmedAt: T.mobilityIntake,
    chemistrySource: "catalog_match_confirmed",
    chemistryConfirmedBy: ID.USER.danaHandler,
    chemistryConfirmedAt: T.mobilityIntake,
    ddrFlags: [],
    isAirTransportProhibited: false,
    conditionRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    dateCodeRaw: "0322",
    dateCodeDecodeId: null,
    sourceDeviceType: "mobility_scooter",
    // Not a VIN. The field is deliberately not named `vin`.
    sourceDeviceIdentifier: "RIDGELINE-SCOOTER-FIXTURE-118",
    sourceDeviceMake: "Ridgeline",
    sourceDeviceModel: "Trailmate 4",
    sourceDeviceModelYear: 2022,
    provenanceSourceType: "device_serial",
    provenanceRecordedAt: T.mobilityIntake,
    createdAt: T.mobilityIntake,
    updatedAt: T.mobilityIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    // A swollen pack. `damaged` is set from the confirmed assessment, air
    // transport is prohibited, and the record is quarantined — Rules 6.4, 6.7,
    // 6.17. There is no path in this data set that clears it except a
    // superseding assessment with a photograph (Rule 6.11).
    ...EMPTY_PASSPORT,
    id: ID.BATTERY.swollenLaptop,
    organizationId: ID.ORG.cascade,
    recordNumber: "BR-0003",
    batteryPassportIdentifier: null,
    status: "quarantined",
    intakeSessionId: null,
    catalogEntryId: ID.CATALOG.laptopCellLco,
    containerId: ID.CONTAINER.quarantineDrum,
    archivedAt: null,
    batteryStatus: "waste",
    manufacturerName: "Halden Micro",
    manufacturerIdentifier: null,
    manufacturingPlace: null,
    manufacturedOn: "2019-08-01",
    brandName: "Halden",
    modelName: "HM-L58",
    partNumber: "HM-L58-6C",
    serialNumber: "HML58-FIXTURE-7781",
    batteryMassKg: "0.310",
    chemistry: "li_lco",
    cellFormFactor: "pouch",
    assemblyLevel: "pack",
    applicationClass: "consumer_electronics",
    cellCount: 6,
    moduleCount: null,
    nominalVoltageV: "11.400",
    minVoltageV: null,
    maxVoltageV: null,
    ratedCapacityAh: "5.200",
    ratedEnergyWh: "59.280",
    originalPowerW: null,
    expectedLifetimeCycles: null,
    operatingTempMinC: null,
    operatingTempMaxC: null,
    internalResistanceMohm: null,
    cRateMax: null,
    certificationMarks: null,
    stateOfChargeBand: "above_storage_limit",
    stateOfChargePercentAtIntake: "68.00",
    socSource: "handler_observation",
    socAssessedAt: T.swollenIntake,
    dispositionRoute: "pending",
    assessedCondition: "damaged",
    conditionConfirmedBy: ID.USER.danaHandler,
    conditionConfirmedAt: T.swollenIntake,
    chemistrySource: "catalog_match_confirmed",
    chemistryConfirmedBy: ID.USER.danaHandler,
    chemistryConfirmedAt: T.swollenIntake,
    ddrFlags: ["damaged"],
    isAirTransportProhibited: true,
    conditionRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    dateCodeRaw: null,
    dateCodeDecodeId: null,
    sourceDeviceType: "laptop",
    sourceDeviceIdentifier: "HALDEN-LAPTOP-FIXTURE-0092",
    sourceDeviceMake: "Halden",
    sourceDeviceModel: "Studio 14",
    sourceDeviceModelYear: 2019,
    provenanceSourceType: "device_serial",
    provenanceRecordedAt: T.swollenIntake,
    createdAt: T.swollenIntake,
    updatedAt: T.swollenIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    // Scuffed label, no catalog match. Chemistry is unconfirmed, so the record
    // cannot be classified, shipped or documented — and the classification
    // decision sits at `blocked` rather than defaulting to anything.
    ...EMPTY_PASSPORT,
    id: ID.BATTERY.scuffedNoMatch,
    organizationId: ID.ORG.cascade,
    recordNumber: "BR-0004",
    batteryPassportIdentifier: null,
    status: "pending_review",
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    catalogEntryId: null,
    containerId: null,
    archivedAt: null,
    batteryStatus: null,
    manufacturerName: null,
    manufacturerIdentifier: null,
    manufacturingPlace: null,
    manufacturedOn: null,
    brandName: null,
    modelName: null,
    partNumber: null,
    serialNumber: null,
    batteryMassKg: "7.900",
    chemistry: null,
    cellFormFactor: "cylindrical",
    assemblyLevel: "pack",
    applicationClass: "unknown",
    cellCount: null,
    moduleCount: null,
    nominalVoltageV: null,
    minVoltageV: null,
    maxVoltageV: null,
    ratedCapacityAh: null,
    ratedEnergyWh: null,
    originalPowerW: null,
    expectedLifetimeCycles: null,
    operatingTempMinC: null,
    operatingTempMaxC: null,
    internalResistanceMohm: null,
    cRateMax: null,
    certificationMarks: null,
    stateOfChargeBand: "not_captured",
    stateOfChargePercentAtIntake: null,
    socSource: null,
    socAssessedAt: null,
    dispositionRoute: "pending",
    assessedCondition: null,
    conditionConfirmedBy: null,
    conditionConfirmedAt: null,
    chemistrySource: null,
    chemistryConfirmedBy: null,
    chemistryConfirmedAt: null,
    ddrFlags: [],
    isAirTransportProhibited: false,
    conditionRuleVersionId: null,
    dateCodeRaw: "K2##7",
    dateCodeDecodeId: ID.DATE_CODE.scuffed,
    sourceDeviceType: null,
    sourceDeviceIdentifier: null,
    sourceDeviceMake: null,
    sourceDeviceModel: null,
    sourceDeviceModelYear: null,
    provenanceSourceType: "unknown_provenance",
    provenanceRecordedAt: null,
    createdAt: T.scuffedIntake,
    updatedAt: T.scuffedIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    // Mid-review, with per-field confidence spread across all four bands — the
    // record the review queue exists for.
    ...EMPTY_PASSPORT,
    id: ID.BATTERY.midReviewSpread,
    organizationId: ID.ORG.cascade,
    recordNumber: "BR-0005",
    batteryPassportIdentifier: null,
    status: "pending_review",
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    catalogEntryId: null,
    containerId: null,
    archivedAt: null,
    batteryStatus: null,
    manufacturerName: "Northvale Cell Systems",
    manufacturerIdentifier: null,
    manufacturingPlace: null,
    manufacturedOn: null,
    brandName: null,
    modelName: null,
    partNumber: null,
    serialNumber: null,
    batteryMassKg: null,
    chemistry: null,
    cellFormFactor: "prismatic",
    assemblyLevel: "module",
    applicationClass: "unknown",
    cellCount: null,
    moduleCount: null,
    nominalVoltageV: "51.800",
    minVoltageV: null,
    maxVoltageV: null,
    ratedCapacityAh: null,
    ratedEnergyWh: null,
    originalPowerW: null,
    expectedLifetimeCycles: null,
    operatingTempMinC: null,
    operatingTempMaxC: null,
    internalResistanceMohm: null,
    cRateMax: null,
    certificationMarks: null,
    stateOfChargeBand: "not_captured",
    stateOfChargePercentAtIntake: null,
    socSource: null,
    socAssessedAt: null,
    dispositionRoute: "pending",
    assessedCondition: null,
    conditionConfirmedBy: null,
    conditionConfirmedAt: null,
    chemistrySource: null,
    chemistryConfirmedBy: null,
    chemistryConfirmedAt: null,
    ddrFlags: [],
    isAirTransportProhibited: false,
    conditionRuleVersionId: null,
    dateCodeRaw: "2312",
    dateCodeDecodeId: null,
    sourceDeviceType: null,
    sourceDeviceIdentifier: null,
    sourceDeviceMake: null,
    sourceDeviceModel: null,
    sourceDeviceModelYear: null,
    provenanceSourceType: "unknown_provenance",
    provenanceRecordedAt: null,
    createdAt: T.spreadIntake,
    updatedAt: T.spreadIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    // Rainier's. Cascade must never see it, and an integration test asserts so.
    ...EMPTY_PASSPORT,
    id: ID.BATTERY.rainierScooter,
    organizationId: ID.ORG.rainier,
    recordNumber: "BR-0001",
    batteryPassportIdentifier: null,
    status: "confirmed",
    intakeSessionId: null,
    catalogEntryId: ID.CATALOG.mobilityScooterSla,
    containerId: null,
    archivedAt: null,
    batteryStatus: "waste",
    manufacturerName: "Ridgeline Mobility",
    manufacturerIdentifier: null,
    manufacturingPlace: null,
    manufacturedOn: "2023-05-01",
    brandName: "Ridgeline",
    modelName: "RM-24V50",
    partNumber: "RM-24V50-AGM",
    serialNumber: "RM24V50-FIXTURE-0091",
    batteryMassKg: "24.500",
    chemistry: "lead_acid_sealed",
    cellFormFactor: "not_applicable",
    assemblyLevel: "pack",
    applicationClass: "small_mobility",
    cellCount: null,
    moduleCount: null,
    nominalVoltageV: "24.000",
    minVoltageV: null,
    maxVoltageV: null,
    ratedCapacityAh: "50.000",
    ratedEnergyWh: "1200.000",
    originalPowerW: null,
    expectedLifetimeCycles: null,
    operatingTempMinC: null,
    operatingTempMaxC: null,
    internalResistanceMohm: null,
    cRateMax: null,
    certificationMarks: null,
    stateOfChargeBand: "not_captured",
    stateOfChargePercentAtIntake: null,
    socSource: null,
    socAssessedAt: null,
    dispositionRoute: "pending",
    assessedCondition: "sound",
    conditionConfirmedBy: ID.USER.joRainierHandler,
    conditionConfirmedAt: "2026-08-14T11:00:00.000Z",
    chemistrySource: "catalog_match_confirmed",
    chemistryConfirmedBy: ID.USER.joRainierHandler,
    chemistryConfirmedAt: "2026-08-14T11:00:00.000Z",
    ddrFlags: [],
    isAirTransportProhibited: false,
    conditionRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    dateCodeRaw: null,
    dateCodeDecodeId: null,
    sourceDeviceType: "mobility_scooter",
    sourceDeviceIdentifier: "RIDGELINE-SCOOTER-FIXTURE-402",
    sourceDeviceMake: "Ridgeline",
    sourceDeviceModel: "Trailmate 4",
    sourceDeviceModelYear: 2023,
    provenanceSourceType: "device_serial",
    provenanceRecordedAt: "2026-08-14T11:00:00.000Z",
    createdAt: "2026-08-14T11:00:00.000Z",
    updatedAt: "2026-08-14T11:00:00.000Z",
    createdBy: ID.USER.joRainierHandler,
    updatedBy: ID.USER.joRainierHandler,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.batteryRecords,
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.batteryRecords,
  ...B2_10.batteryRecords,
  // Added by b2-11 — never an edit to a row above (STATE §7.1).
  ...B2_11.batteryRecords,
];

// ---------------------------------------------------------------------------
// Intake
// ---------------------------------------------------------------------------

export const intakeSessions: readonly IntakeSession[] = [
  {
    id: ID.INTAKE_SESSION.vehicleCompleted,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.vehicleTraction,
    status: "completed",
    currentStep: "completed",
    isReviewRequired: false,
    reviewReasonCodes: null,
    gateThresholdsApplied: {
      minFieldConfidence: 0.9,
      minMatchScore: 0.82,
      minMatchSeparation: 0.12,
    },
    reviewedBy: null,
    reviewedAt: null,
    reviewOutcome: null,
    correlationId: "corr-vehicle-0001",
    deviceContext: { app: "bmmp-web", version: "0.1.0", device: "handheld" },
    startedBy: ID.USER.danaHandler,
    startedAt: T.vehicleIntake,
    completedAt: T.vehicleIntake,
    abandonedAt: null,
    createdAt: T.vehicleIntake,
    updatedAt: T.vehicleIntake,
  },
  {
    id: ID.INTAKE_SESSION.scuffedInReview,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.scuffedNoMatch,
    status: "awaiting_confirmation",
    currentStep: "human_confirmation",
    isReviewRequired: true,
    reviewReasonCodes: ["hard_gated_field_not_extracted", "no_catalog_match"],
    gateThresholdsApplied: {
      minFieldConfidence: 0.9,
      minMatchScore: 0.82,
      minMatchSeparation: 0.12,
    },
    reviewedBy: null,
    reviewedAt: null,
    reviewOutcome: null,
    correlationId: "corr-scuffed-0004",
    deviceContext: { app: "bmmp-web", version: "0.1.0", device: "handheld" },
    startedBy: ID.USER.danaHandler,
    startedAt: T.scuffedIntake,
    completedAt: null,
    abandonedAt: null,
    createdAt: T.scuffedIntake,
    updatedAt: T.scuffedIntake,
  },
  {
    id: ID.INTAKE_SESSION.spreadInReview,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.midReviewSpread,
    status: "awaiting_confirmation",
    currentStep: "human_confirmation",
    isReviewRequired: true,
    reviewReasonCodes: [
      "field_below_confidence_threshold",
      "ambiguous_catalog_match",
    ],
    gateThresholdsApplied: {
      minFieldConfidence: 0.9,
      minMatchScore: 0.82,
      minMatchSeparation: 0.12,
    },
    reviewedBy: null,
    reviewedAt: null,
    reviewOutcome: null,
    correlationId: "corr-spread-0005",
    deviceContext: { app: "bmmp-web", version: "0.1.0", device: "handheld" },
    startedBy: ID.USER.danaHandler,
    startedAt: T.spreadIntake,
    completedAt: null,
    abandonedAt: null,
    createdAt: T.spreadIntake,
    updatedAt: T.spreadIntake,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.intakeSessions,
  ...B2_10.intakeSessions,
];

export const intakePhotos: readonly IntakePhoto[] = [
  {
    id: ID.PHOTO.vehicleOriginal,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    parentIntakePhotoId: null,
    photoType: "label",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.vehicleCompleted}/${ID.PHOTO.vehicleOriginal}.jpg`,
    contentHash:
      "11a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f80",
    byteSize: 1_842_113,
    mimeType: "image/jpeg",
    widthPx: 2048,
    heightPx: 1536,
    cropGeometry: null,
    cropMethod: null,
    capturedAt: T.vehicleIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.vehicleIntake,
  },
  {
    id: ID.PHOTO.vehicleCrop,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    parentIntakePhotoId: ID.PHOTO.vehicleOriginal,
    photoType: "label_crop",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.vehicleCompleted}/${ID.PHOTO.vehicleCrop}.jpg`,
    contentHash:
      "22b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8011",
    byteSize: 214_882,
    mimeType: "image/jpeg",
    widthPx: 812,
    heightPx: 384,
    cropGeometry: {
      x: 604,
      y: 512,
      width: 812,
      height: 384,
      sourceWidth: 2048,
      sourceHeight: 1536,
    },
    cropMethod: "region_detection",
    capturedAt: T.vehicleIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.vehicleIntake,
  },
  {
    id: ID.PHOTO.scuffedOriginal,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    parentIntakePhotoId: null,
    photoType: "label",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.scuffedInReview}/${ID.PHOTO.scuffedOriginal}.jpg`,
    contentHash:
      "33c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f801122",
    byteSize: 1_402_774,
    mimeType: "image/jpeg",
    widthPx: 2048,
    heightPx: 1536,
    cropGeometry: null,
    cropMethod: null,
    capturedAt: T.scuffedIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.scuffedIntake,
  },
  {
    // Region detection failed on the scuffing, so a person drew the box. Both
    // paths are ordinary outcomes; neither is an error state.
    id: ID.PHOTO.scuffedCrop,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    parentIntakePhotoId: ID.PHOTO.scuffedOriginal,
    photoType: "label_crop",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.scuffedInReview}/${ID.PHOTO.scuffedCrop}.jpg`,
    contentHash:
      "44d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f80112233",
    byteSize: 188_301,
    mimeType: "image/jpeg",
    widthPx: 744,
    heightPx: 402,
    cropGeometry: {
      x: 512,
      y: 640,
      width: 744,
      height: 402,
      sourceWidth: 2048,
      sourceHeight: 1536,
    },
    cropMethod: "manual_selection",
    capturedAt: T.scuffedIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.scuffedIntake,
  },
  {
    id: ID.PHOTO.spreadOriginal,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    parentIntakePhotoId: null,
    photoType: "label",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.spreadInReview}/${ID.PHOTO.spreadOriginal}.jpg`,
    contentHash:
      "55e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8011223344",
    byteSize: 1_611_009,
    mimeType: "image/jpeg",
    widthPx: 2048,
    heightPx: 1536,
    cropGeometry: null,
    cropMethod: null,
    capturedAt: T.spreadIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.spreadIntake,
  },
  {
    id: ID.PHOTO.spreadCrop,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    parentIntakePhotoId: ID.PHOTO.spreadOriginal,
    photoType: "label_crop",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.spreadInReview}/${ID.PHOTO.spreadCrop}.jpg`,
    contentHash:
      "66f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f801122334455",
    byteSize: 202_446,
    mimeType: "image/jpeg",
    widthPx: 790,
    heightPx: 370,
    cropGeometry: {
      x: 580,
      y: 498,
      width: 790,
      height: 370,
      sourceWidth: 2048,
      sourceHeight: 1536,
    },
    cropMethod: "region_detection",
    capturedAt: T.spreadIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.spreadIntake,
  },
  {
    id: ID.PHOTO.swollenDamage,
    organizationId: ID.ORG.cascade,
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    parentIntakePhotoId: null,
    photoType: "damage",
    storageObjectPath: `org/${ID.ORG.cascade}/${ID.INTAKE_SESSION.vehicleCompleted}/${ID.PHOTO.swollenDamage}.jpg`,
    contentHash:
      "7708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f80112233445566",
    byteSize: 1_204_887,
    mimeType: "image/jpeg",
    widthPx: 2048,
    heightPx: 1536,
    cropGeometry: null,
    cropMethod: null,
    capturedAt: T.swollenIntake,
    dataUseEligibility: "training_eligible",
    isExifStripped: true,
    takenBy: ID.USER.danaHandler,
    createdAt: T.swollenIntake,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.intakePhotos,
  ...B2_10.intakePhotos,
];

const BAND_CUTOFFS = { high: 0.9, medium: 0.7, low: 0.4 } as const;

function extraction(
  input: Pick<
    LabelExtraction,
    | "id"
    | "intakeSessionId"
    | "intakePhotoId"
    | "extractionRunId"
    | "fieldCode"
    | "fieldValue"
    | "confidenceBand"
    | "rawConfidence"
    | "isHardGated"
    | "rawText"
    | "createdAt"
  >,
): LabelExtraction {
  return {
    organizationId: ID.ORG.cascade,
    bandCutoffsApplied: BAND_CUTOFFS,
    evidenceBbox: null,
    provider: "fixture",
    modelIdentifier: "fixture-label-reader",
    promptVersion: "2026-08-01",
    schemaVersion: "label-extraction.v1",
    rawResponse: null,
    latencyMs: 1_840,
    tokenUsage: null,
    costUsd: null,
    errorCode: null,
    requestedAt: input.createdAt,
    respondedAt: input.createdAt,
    ...input,
  };
}

const ex = (n: number): string =>
  `0a00001b-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/**
 * One row per field per extraction (T-09).
 *
 * The scuffed run reads almost nothing and hard-gates on what it does read; the
 * spread run puts a field in every one of T-10's four bands, so a review screen
 * built against it has to render all four.
 */
export const labelExtractions: readonly LabelExtraction[] = [
  // --- The clean read that passed the gate ---------------------------------
  extraction({
    id: ex(1),
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    intakePhotoId: ID.PHOTO.vehicleCrop,
    extractionRunId: ID.EXTRACTION_RUN.vehicle,
    fieldCode: "manufacturer",
    fieldValue: "Northvale Cell Systems",
    confidenceBand: "high",
    rawConfidence: "0.97412",
    isHardGated: false,
    rawText: "NORTHVALE CELL SYSTEMS",
    createdAt: T.vehicleIntake,
  }),
  extraction({
    id: ex(2),
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    intakePhotoId: ID.PHOTO.vehicleCrop,
    extractionRunId: ID.EXTRACTION_RUN.vehicle,
    fieldCode: "model",
    fieldValue: "NV-TP400-96S",
    confidenceBand: "high",
    rawConfidence: "0.96108",
    isHardGated: true,
    rawText: "NV-TP400-96S",
    createdAt: T.vehicleIntake,
  }),
  extraction({
    id: ex(3),
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    intakePhotoId: ID.PHOTO.vehicleCrop,
    extractionRunId: ID.EXTRACTION_RUN.vehicle,
    fieldCode: "voltage",
    fieldValue: "355.2 V",
    confidenceBand: "high",
    rawConfidence: "0.95003",
    isHardGated: false,
    rawText: "355.2V",
    createdAt: T.vehicleIntake,
  }),

  // --- The scuffed label: almost nothing legible ---------------------------
  extraction({
    id: ex(10),
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    intakePhotoId: ID.PHOTO.scuffedCrop,
    extractionRunId: ID.EXTRACTION_RUN.scuffed,
    fieldCode: "manufacturer",
    fieldValue: null,
    confidenceBand: "not_extracted",
    rawConfidence: null,
    isHardGated: false,
    rawText: null,
    createdAt: T.scuffedIntake,
  }),
  extraction({
    id: ex(11),
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    intakePhotoId: ID.PHOTO.scuffedCrop,
    extractionRunId: ID.EXTRACTION_RUN.scuffed,
    fieldCode: "model",
    fieldValue: null,
    confidenceBand: "not_extracted",
    rawConfidence: null,
    isHardGated: true,
    // Unread beats guessed (Rule 2.11). The characters the model reported are
    // retained for the reviewer to judge (Rule 2.12).
    rawText: "K2##7 ▮▮ 4",
    createdAt: T.scuffedIntake,
  }),
  extraction({
    id: ex(12),
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    intakePhotoId: ID.PHOTO.scuffedCrop,
    extractionRunId: ID.EXTRACTION_RUN.scuffed,
    fieldCode: "chemistry_code",
    fieldValue: null,
    confidenceBand: "not_extracted",
    rawConfidence: null,
    isHardGated: true,
    rawText: null,
    createdAt: T.scuffedIntake,
  }),
  extraction({
    id: ex(13),
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    intakePhotoId: ID.PHOTO.scuffedCrop,
    extractionRunId: ID.EXTRACTION_RUN.scuffed,
    fieldCode: "date_code",
    fieldValue: "K2##7",
    confidenceBand: "low",
    rawConfidence: "0.31220",
    isHardGated: false,
    rawText: "K2##7",
    createdAt: T.scuffedIntake,
  }),

  // --- The spread: one field in each of T-10's four bands ------------------
  extraction({
    id: ex(20),
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    intakePhotoId: ID.PHOTO.spreadCrop,
    extractionRunId: ID.EXTRACTION_RUN.spread,
    fieldCode: "manufacturer",
    fieldValue: "Northvale Cell Systems",
    confidenceBand: "high",
    rawConfidence: "0.94180",
    isHardGated: false,
    rawText: "NORTHVALE CELL SYSTEMS",
    createdAt: T.spreadIntake,
  }),
  extraction({
    id: ex(21),
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    intakePhotoId: ID.PHOTO.spreadCrop,
    extractionRunId: ID.EXTRACTION_RUN.spread,
    fieldCode: "voltage",
    fieldValue: "51.8 V",
    confidenceBand: "medium",
    rawConfidence: "0.78440",
    isHardGated: false,
    rawText: "51.8V",
    createdAt: T.spreadIntake,
  }),
  extraction({
    id: ex(22),
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    intakePhotoId: ID.PHOTO.spreadCrop,
    extractionRunId: ID.EXTRACTION_RUN.spread,
    fieldCode: "model",
    fieldValue: "NV-M52-14S",
    confidenceBand: "low",
    rawConfidence: "0.52907",
    isHardGated: true,
    rawText: "NV-M52-l4S",
    createdAt: T.spreadIntake,
  }),
  extraction({
    id: ex(23),
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    intakePhotoId: ID.PHOTO.spreadCrop,
    extractionRunId: ID.EXTRACTION_RUN.spread,
    fieldCode: "chemistry_code",
    fieldValue: null,
    confidenceBand: "not_extracted",
    rawConfidence: null,
    isHardGated: true,
    rawText: null,
    createdAt: T.spreadIntake,
  }),
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.labelExtractions,
];

export const dateCodeDecodes: readonly DateCodeDecode[] = [
  {
    id: ID.DATE_CODE.vehicle,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.vehicleTraction,
    intakeSessionId: ID.INTAKE_SESSION.vehicleCompleted,
    sourceLabelExtractionId: null,
    rawCode: "2144",
    formatKey: "northvale_yyww",
    decodedManufacturedOn: "2021-11-01",
    decodedPrecision: "month",
    decoderVersion: "1.0.0",
    confidence: "1.000",
    decodedByMethod: "deterministic_decoder",
    decodedBy: null,
    createdAt: T.vehicleIntake,
  },
  {
    // Undecodable. An honest null, never an approximate date (Rule 2.24).
    id: ID.DATE_CODE.scuffed,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.scuffedNoMatch,
    intakeSessionId: ID.INTAKE_SESSION.scuffedInReview,
    sourceLabelExtractionId: ex(13),
    rawCode: "K2##7",
    formatKey: "unknown",
    decodedManufacturedOn: null,
    decodedPrecision: null,
    decoderVersion: "1.0.0",
    confidence: null,
    decodedByMethod: "deterministic_decoder",
    decodedBy: null,
    createdAt: T.scuffedIntake,
  },
];

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

export const containers: readonly Container[] = [
  {
    id: ID.CONTAINER.soundDrum,
    organizationId: ID.ORG.cascade,
    containerCode: "C-0001",
    containerType: "light_category_sound",
    lotId: ID.LOT.augustConsolidation,
    shipmentId: null,
    capacityKg: "900.000",
    capacityVolumeM3: "0.2080",
    currentNetMassKg: "504.500",
    accumulationStartedAt: T.soundAccumulationStart,
    accumulationStartSource: "first_placement",
    siteAddress: null,
    siteTimeZone: "America/Los_Angeles",
    storageLocation: "Bay 2 · Rack A",
    status: "open",
    sealedAt: null,
    closedAt: null,
    currentContainerLabelId: ID.CONTAINER_LABEL.soundDrum,
    createdAt: T.soundAccumulationStart,
    updatedAt: T.mobilityIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    id: ID.CONTAINER.quarantineDrum,
    organizationId: ID.ORG.cascade,
    containerType: "light_category_ddr",
    containerCode: "C-0002",
    lotId: null,
    shipmentId: null,
    capacityKg: "120.000",
    capacityVolumeM3: "0.0900",
    currentNetMassKg: "0.310",
    accumulationStartedAt: T.quarantineAccumulationStart,
    accumulationStartSource: "first_placement",
    siteAddress: null,
    siteTimeZone: "America/Los_Angeles",
    storageLocation: "Bay 4 · Quarantine cage",
    status: "open",
    sealedAt: null,
    closedAt: null,
    currentContainerLabelId: null,
    createdAt: T.quarantineAccumulationStart,
    updatedAt: T.swollenIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    // Past its accumulation period. `overdue` is a hard state, not a warning:
    // this container accepts no new items, and its contents leave only on a
    // shipment or by a remediation recorded by P2 (Rules 4.15–4.17).
    id: ID.CONTAINER.overdueDrum,
    organizationId: ID.ORG.cascade,
    containerCode: "C-0003",
    containerType: "light_category_sound",
    lotId: null,
    shipmentId: null,
    capacityKg: "900.000",
    capacityVolumeM3: "0.2080",
    currentNetMassKg: "612.000",
    accumulationStartedAt: T.overdueAccumulationStart,
    accumulationStartSource: "inherited_on_receipt",
    siteAddress: null,
    siteTimeZone: "America/Los_Angeles",
    storageLocation: "Bay 1 · Rack C",
    status: "overdue",
    sealedAt: null,
    closedAt: null,
    currentContainerLabelId: null,
    createdAt: T.overdueAccumulationStart,
    updatedAt: "2026-06-12T07:00:00.000Z",
    createdBy: ID.USER.danaHandler,
    updatedBy: null,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.containers,
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.containers,
  // Added by b2-11 — never an edit to a row above (STATE §7.1).
  ...B2_11.containers,
];

export const lots: readonly Lot[] = [
  {
    id: ID.LOT.augustConsolidation,
    organizationId: ID.ORG.cascade,
    lotCode: "L-0001",
    description: "August light-category consolidation",
    chemistryMix: { li_nmc: 1, lead_acid_sealed: 1 },
    totalMassKg: "504.500",
    totalEnergyWh: "79300.000",
    status: "open",
    createdAt: T.soundAccumulationStart,
    updatedAt: T.mobilityIntake,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.lots,
];

export const storageClocks: readonly StorageClock[] = [
  {
    id: ID.CLOCK.soundDrum,
    organizationId: ID.ORG.cascade,
    subjectType: "container",
    batteryRecordId: null,
    containerId: ID.CONTAINER.soundDrum,
    clockStartAt: T.soundAccumulationStart,
    clockStartBasis: "first_placement",
    timeZone: "America/Los_Angeles",
    maxDurationDays: 365,
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    evaluationTrace: [WA_ACCUMULATION_APPLIED],
    dueAt: T.soundDue,
    alertSchedule: {
      early: "2027-04-29",
      mid: "2027-05-29",
      final: "2027-06-28",
    },
    alertBand: "none",
    nextAlertAt: "2027-04-29T07:00:00.000Z",
    stoppedAt: null,
    stopReason: null,
    status: "running",
    createdAt: T.soundAccumulationStart,
    updatedAt: T.soundAccumulationStart,
  },
  {
    id: ID.CLOCK.quarantineDrum,
    organizationId: ID.ORG.cascade,
    subjectType: "container",
    batteryRecordId: null,
    containerId: ID.CONTAINER.quarantineDrum,
    clockStartAt: T.quarantineAccumulationStart,
    clockStartBasis: "first_placement",
    timeZone: "America/Los_Angeles",
    maxDurationDays: 365,
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    evaluationTrace: [WA_ACCUMULATION_APPLIED],
    dueAt: T.quarantineDue,
    alertSchedule: {
      early: "2027-05-13",
      mid: "2027-06-12",
      final: "2027-07-12",
    },
    alertBand: "none",
    nextAlertAt: "2027-05-13T07:00:00.000Z",
    stoppedAt: null,
    stopReason: null,
    // Quarantine gives no clock relief (Rule 6.19). The clock runs exactly as
    // it does on sound stock.
    status: "running",
    createdAt: T.quarantineAccumulationStart,
    updatedAt: T.quarantineAccumulationStart,
  },
  {
    id: ID.CLOCK.overdueDrum,
    organizationId: ID.ORG.cascade,
    subjectType: "container",
    batteryRecordId: null,
    containerId: ID.CONTAINER.overdueDrum,
    clockStartAt: T.overdueAccumulationStart,
    clockStartBasis: "inherited_on_receipt",
    timeZone: "America/Los_Angeles",
    maxDurationDays: 365,
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    evaluationTrace: [WA_ACCUMULATION_APPLIED],
    dueAt: T.overdueDue,
    alertSchedule: {
      early: "2026-03-14",
      mid: "2026-04-13",
      final: "2026-05-13",
    },
    alertBand: "overdue",
    nextAlertAt: null,
    stoppedAt: null,
    stopReason: null,
    status: "overdue",
    createdAt: T.overdueAccumulationStart,
    updatedAt: "2026-06-12T07:00:00.000Z",
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.storageClocks,
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.storageClocks,
  // Added by b2-11 — never an edit to a row above (STATE §7.1).
  ...B2_11.storageClocks,
];

export const storageEvents: readonly StorageEvent[] = [
  {
    id: ID.STORAGE_EVENT.vehiclePlaced,
    organizationId: ID.ORG.cascade,
    activityType: "repackage",
    storageClockId: ID.CLOCK.soundDrum,
    containerId: ID.CONTAINER.soundDrum,
    batteryRecordId: ID.BATTERY.vehicleTraction,
    lotId: ID.LOT.augustConsolidation,
    occurredAt: T.vehicleIntake,
    recordedAt: T.vehicleIntake,
    recordedBy: ID.USER.danaHandler,
    payload: { placement: "first" },
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    createdAt: T.vehicleIntake,
  },
  {
    id: ID.STORAGE_EVENT.mobilityPlaced,
    organizationId: ID.ORG.cascade,
    activityType: "repackage",
    storageClockId: ID.CLOCK.soundDrum,
    containerId: ID.CONTAINER.soundDrum,
    batteryRecordId: ID.BATTERY.mobilityScooter,
    lotId: ID.LOT.augustConsolidation,
    occurredAt: T.mobilityIntake,
    recordedAt: T.mobilityIntake,
    recordedBy: ID.USER.danaHandler,
    payload: null,
    governingRuleVersionId: null,
    createdAt: T.mobilityIntake,
  },
  {
    id: ID.STORAGE_EVENT.swollenQuarantined,
    organizationId: ID.ORG.cascade,
    activityType: "repackage",
    storageClockId: ID.CLOCK.quarantineDrum,
    containerId: ID.CONTAINER.quarantineDrum,
    batteryRecordId: ID.BATTERY.swollenLaptop,
    lotId: null,
    occurredAt: T.swollenIntake,
    recordedAt: T.swollenIntake,
    recordedBy: ID.USER.danaHandler,
    payload: { reason: "ddr_quarantine_routing" },
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    createdAt: T.swollenIntake,
  },
  {
    id: ID.STORAGE_EVENT.overdueInspected,
    organizationId: ID.ORG.cascade,
    activityType: "inspect",
    storageClockId: ID.CLOCK.overdueDrum,
    containerId: ID.CONTAINER.overdueDrum,
    batteryRecordId: null,
    lotId: null,
    occurredAt: "2026-08-05T16:00:00.000Z",
    recordedAt: "2026-08-05T16:04:00.000Z",
    recordedBy: ID.USER.martaManager,
    payload: { finding: "no_visible_change" },
    governingRuleVersionId: null,
    createdAt: "2026-08-05T16:04:00.000Z",
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.storageEvents,
];

export const alerts: readonly Alert[] = [
  {
    id: ID.ALERT.overdueDrum,
    organizationId: ID.ORG.cascade,
    alertType: "storage_clock",
    severity: "critical",
    title: "Container C-0003 accumulation period has elapsed",
    // States the condition and the required handling. Never a chance of anything.
    body:
      "The accumulation period for C-0003 elapsed on 12 June 2026. The container accepts no new items. " +
      "Its contents leave only on a shipment, or by a remediation recorded by a Facility Manager.",
    storageClockId: ID.CLOCK.overdueDrum,
    containerId: ID.CONTAINER.overdueDrum,
    batteryRecordId: null,
    shipmentId: null,
    intakeSessionId: null,
    recallMatchId: null,
    obligationDeadlineId: null,
    siteIdRef: "tumwater",
    audienceRoles: ["compliance_handler", "facility_manager"],
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    triggerSnapshot: {
      dueAt: T.overdueDue,
      maxDurationDays: 365,
      accumulationStartedAt: T.overdueAccumulationStart,
    },
    raisedAt: "2026-06-12T07:00:00.000Z",
    dedupeKey: `storage_clock:${ID.CLOCK.overdueDrum}:overdue`,
    acknowledgedAt: null,
    acknowledgedBy: null,
    resolvedAt: null,
    resolutionReason: null,
    deliveredChannels: null,
    createdAt: "2026-06-12T07:00:00.000Z",
    updatedAt: "2026-06-12T07:00:00.000Z",
  },
  {
    id: ID.ALERT.reviewQueue,
    organizationId: ID.ORG.cascade,
    alertType: "review_queue",
    severity: "attention",
    title: "2 records are waiting in the review queue",
    body: "Two intake sessions were held at the confidence gate and need a person to confirm identification.",
    storageClockId: null,
    containerId: null,
    batteryRecordId: null,
    shipmentId: null,
    intakeSessionId: ID.INTAKE_SESSION.spreadInReview,
    recallMatchId: null,
    obligationDeadlineId: null,
    siteIdRef: "tumwater",
    audienceRoles: ["compliance_handler"],
    governingRuleVersionId: null,
    triggerSnapshot: { queueDepth: 2 },
    raisedAt: T.spreadIntake,
    dedupeKey: "review_queue:cascade:open",
    acknowledgedAt: null,
    acknowledgedBy: null,
    resolvedAt: null,
    resolutionReason: null,
    deliveredChannels: null,
    createdAt: T.spreadIntake,
    updatedAt: T.spreadIntake,
  },
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.alerts,
];

// ---------------------------------------------------------------------------
// Classification and documents
// ---------------------------------------------------------------------------

const NO_OVERRIDE = {
  isOverride: false,
  overrideReason: null,
  overriddenBy: null,
  derivedWasteClassification: null,
  isLessRegulatedThanDerived: false,
  ruleGapReportedAt: null,
  ruleGapClosedByRuleVersionId: null,
} as const;

export const classificationDecisions: readonly ClassificationDecision[] = [
  {
    ...NO_OVERRIDE,
    id: ID.CLASSIFICATION.vehicleTraction,
    organizationId: ID.ORG.cascade,
    decisionScope: "battery_record",
    batteryRecordId: ID.BATTERY.vehicleTraction,
    containerId: null,
    shipmentId: null,
    jurisdictionId: ID.JURISDICTION.washington,
    status: "active",
    wasteClassification: "light_category",
    basisCodes: ["federal_default"],
    reasoning:
      "Confirmed lithium-ion NMC chemistry falls within the light waste category in this jurisdiction, " +
      "with no state rule displacing the federal baseline and no damage indicator present.",
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: [WA_CLASSIFICATION_APPLIED],
    inputsSnapshot: {
      chemistry: "li_nmc",
      applicationClass: "vehicle",
      ddrFlags: [],
      jurisdiction: "US-WA",
    },
    decidedAt: T.vehicleIntake,
    decidedBy: null,
    supersedesClassificationDecisionId: null,
    createdAt: T.vehicleIntake,
  },
  {
    ...NO_OVERRIDE,
    id: ID.CLASSIFICATION.mobilityScooter,
    organizationId: ID.ORG.cascade,
    decisionScope: "battery_record",
    batteryRecordId: ID.BATTERY.mobilityScooter,
    containerId: null,
    shipmentId: null,
    jurisdictionId: ID.JURISDICTION.washington,
    status: "active",
    wasteClassification: "light_category",
    basisCodes: ["federal_default"],
    reasoning:
      "Confirmed sealed lead-acid chemistry falls within the light waste category in this jurisdiction, " +
      "with no damage indicator present.",
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: [
      {
        ...WA_CLASSIFICATION_APPLIED,
        inputs: { chemistry: "lead_acid_sealed" },
      },
    ],
    inputsSnapshot: {
      chemistry: "lead_acid_sealed",
      applicationClass: "small_mobility",
      ddrFlags: [],
      jurisdiction: "US-WA",
    },
    decidedAt: T.mobilityIntake,
    decidedBy: null,
    supersedesClassificationDecisionId: null,
    createdAt: T.mobilityIntake,
  },
  {
    ...NO_OVERRIDE,
    id: ID.CLASSIFICATION.swollenLaptop,
    organizationId: ID.ORG.cascade,
    decisionScope: "battery_record",
    batteryRecordId: ID.BATTERY.swollenLaptop,
    containerId: null,
    shipmentId: null,
    jurisdictionId: ID.JURISDICTION.washington,
    status: "active",
    wasteClassification: "light_category",
    basisCodes: ["federal_default", "damage_state"],
    reasoning:
      "Confirmed lithium-ion LCO chemistry falls within the light waste category in this jurisdiction. " +
      "A confirmed swelling finding sets the damaged flag, which changes handling and packaging and removes " +
      "air transport as an option; it does not move the record out of the light category here.",
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: [
      {
        ...WA_CLASSIFICATION_APPLIED,
        inputs: { chemistry: "li_lco", ddrFlags: ["damaged"] },
      },
    ],
    inputsSnapshot: {
      chemistry: "li_lco",
      applicationClass: "consumer_electronics",
      ddrFlags: ["damaged"],
      jurisdiction: "US-WA",
    },
    decidedAt: T.swollenIntake,
    decidedBy: null,
    supersedesClassificationDecisionId: null,
    createdAt: T.swollenIntake,
  },
  {
    // Blocked, not defaulted. Chemistry is unconfirmed, so no classification can
    // be derived and no downstream document may be generated
    // (Rules 3.4, 3.10, 3.12).
    ...NO_OVERRIDE,
    id: ID.CLASSIFICATION.scuffedBlocked,
    organizationId: ID.ORG.cascade,
    decisionScope: "battery_record",
    batteryRecordId: ID.BATTERY.scuffedNoMatch,
    containerId: null,
    shipmentId: null,
    jurisdictionId: ID.JURISDICTION.washington,
    status: "blocked",
    wasteClassification: "undetermined",
    basisCodes: ["chemistry_unconfirmed"],
    reasoning:
      "Chemistry has not been human-confirmed, so no waste classification can be derived. " +
      "A Compliance Handler or an Admin must confirm chemistry before this record can be classified, " +
      "placed in a container or documented.",
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: [
      {
        ...WA_CLASSIFICATION_APPLIED,
        inputs: { chemistry: null },
        outcome: "blocked",
      },
    ],
    inputsSnapshot: { chemistry: null, jurisdiction: "US-WA" },
    decidedAt: T.scuffedIntake,
    decidedBy: null,
    supersedesClassificationDecisionId: null,
    createdAt: T.scuffedIntake,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.classificationDecisions,
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.classificationDecisions,
];

export const documentRenders: readonly DocumentRender[] = [
  {
    id: ID.DOCUMENT_RENDER.julyShippingPaper,
    organizationId: ID.ORG.cascade,
    documentType: "shipping_paper",
    shipmentId: ID.SHIPMENT.julyDelivered,
    containerId: null,
    batteryRecordId: null,
    evidencePackId: null,
    obligationDeadlineId: null,
    catalogEntryId: null,
    templateKey: "shipping_paper.us.ground",
    templateVersion: "2026.07",
    rendererName: "react-pdf",
    rendererVersion: "4.x",
    inputSnapshot: { shipmentNumber: "SH-0001", lineCount: 1 },
    inputSnapshotHash:
      "a1c9f4e7b23d508691f0a2c4e6b8d0f2a4c6e8b0d2f4a6c8e0b2d4f6a8c0e2b4",
    verificationCode: "a1c9f4e7b23d",
    ruleVersionsApplied: [FEDERAL_TRANSPORT_APPLIED],
    storageObjectPath: `org/${ID.ORG.cascade}/documents/${ID.DOCUMENT_RENDER.julyShippingPaper}.pdf`,
    contentHash:
      "b2d0a5f8c34e619702a1b3d5f7c9e1a3b5d7f9c1e3a5b7d9f1c3e5a7b9d1f3c5",
    byteSize: 84_112,
    pageCount: 1,
    renderedAt: T.julyShipped,
    renderedBy: ID.USER.danaHandler,
    renderDurationMs: 1_206,
    status: "issued",
    supersedesDocumentRenderId: null,
    supersededAt: null,
    createdAt: T.julyShipped,
  },
  {
    id: ID.DOCUMENT_RENDER.soundDrumLabel,
    organizationId: ID.ORG.cascade,
    documentType: "container_label",
    shipmentId: null,
    containerId: ID.CONTAINER.soundDrum,
    batteryRecordId: null,
    evidencePackId: null,
    obligationDeadlineId: null,
    catalogEntryId: null,
    templateKey: "container_label.us-wa",
    templateVersion: "2026.06",
    rendererName: "react-pdf",
    rendererVersion: "4.x",
    inputSnapshot: {
      containerCode: "C-0001",
      accumulationStartedAt: T.soundAccumulationStart,
    },
    inputSnapshotHash:
      "c3e1b6a9d45f72a813b2c4e6f8a0c2e4b6d8f0a2c4e6b8d0f2a4c6e8b0d2f4a6",
    verificationCode: "c3e1b6a9d45f",
    ruleVersionsApplied: [WA_ACCUMULATION_APPLIED],
    storageObjectPath: `org/${ID.ORG.cascade}/documents/${ID.DOCUMENT_RENDER.soundDrumLabel}.pdf`,
    contentHash:
      "d4f2c7b0e56a83b924c3d5f7a9b1d3f5c7e9a1b3d5f7c9e1a3b5d7f9c1e3a5b7",
    byteSize: 21_446,
    pageCount: 1,
    renderedAt: T.soundAccumulationStart,
    renderedBy: ID.USER.danaHandler,
    renderDurationMs: 604,
    status: "issued",
    supersedesDocumentRenderId: null,
    supersededAt: null,
    createdAt: T.soundAccumulationStart,
  },
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.documentRenders,
];

export const shipments: readonly Shipment[] = [
  {
    id: ID.SHIPMENT.julyDelivered,
    organizationId: ID.ORG.cascade,
    shipmentNumber: "SH-0001",
    status: "closed",
    originAddress: {
      line1: "1420 Industrial Way SW",
      line2: null,
      city: "Tumwater",
      region: "WA",
      postalCode: "98512",
      country: "US",
    },
    destinationFacilityName: "Basin Materials Recovery",
    destinationAddress: {
      line1: "77 Terminal Road",
      line2: null,
      city: "Moses Lake",
      region: "WA",
      postalCode: "98837",
      country: "US",
    },
    destinationIdentifier: "WA-RECV-000318",
    transporterName: "Coleridge Hauling",
    transporterIdentifier: "USDOT-FIXTURE-441290",
    carrierName: "Coleridge Hauling",
    packagingExceptions: ["recycling_disposal_ground"],
    transportMode: "ground",
    airTransportBlockedReason: null,
    classificationDecisionId: null,
    totalMassKg: "1120.000",
    totalEnergyWh: "156200.000",
    offeredAt: T.julyShipped,
    shippedAt: T.julyShipped,
    receivedAt: T.julyDelivered,
    receivedConfirmationRef: "BMR-RCPT-2026-0731",
    // Computed from the resolved retention rule version at ship time. Three
    // years is a rule payload, never a literal.
    retentionExpiresOn: "2029-07-30",
    retentionRuleVersionId: ID.RULE_VERSION.federalRetention2026,
    createdAt: "2026-07-27T09:00:00.000Z",
    updatedAt: T.julyDelivered,
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  {
    id: ID.SHIPMENT.augustDraft,
    organizationId: ID.ORG.cascade,
    shipmentNumber: "SH-0002",
    status: "draft",
    originAddress: {
      line1: "1420 Industrial Way SW",
      line2: null,
      city: "Tumwater",
      region: "WA",
      postalCode: "98512",
      country: "US",
    },
    destinationFacilityName: "Basin Materials Recovery",
    destinationAddress: {
      line1: "77 Terminal Road",
      line2: null,
      city: "Moses Lake",
      region: "WA",
      postalCode: "98837",
      country: "US",
    },
    destinationIdentifier: "WA-RECV-000318",
    transporterName: null,
    transporterIdentifier: null,
    carrierName: null,
    packagingExceptions: ["none"],
    transportMode: "ground",
    airTransportBlockedReason: null,
    classificationDecisionId: null,
    totalMassKg: null,
    totalEnergyWh: null,
    offeredAt: null,
    shippedAt: null,
    receivedAt: null,
    receivedConfirmationRef: null,
    retentionExpiresOn: null,
    retentionRuleVersionId: null,
    createdAt: "2026-08-18T09:15:00.000Z",
    updatedAt: "2026-08-18T09:15:00.000Z",
    createdBy: ID.USER.danaHandler,
    updatedBy: ID.USER.danaHandler,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.shipments,
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.shipments,
];

export const shippingPapers: readonly ShippingPaper[] = [
  {
    id: ID.SHIPPING_PAPER.july,
    organizationId: ID.ORG.cascade,
    shipmentId: ID.SHIPMENT.julyDelivered,
    documentRenderId: ID.DOCUMENT_RENDER.julyShippingPaper,
    unIdentifier: "un3480",
    properShippingName: "Lithium ion batteries",
    hazardClass: "9",
    packingGroup: "not_applicable",
    basicDescription: "UN3480, Lithium ion batteries, 9",
    numberAndTypeOfPackages: "2 fibreboard boxes",
    totalQuantityDescription: "1120 kg",
    // Mandatory. No render happens without either of these two.
    emergencyResponsePhone: "+1-800-555-0142",
    emergencyResponseContractRef: "ERI-CASCADE-2026-0117",
    emergencyResponseGuideNumber: "147",
    shipperCertificationText:
      "This is to certify that the above-named materials are properly classified, described, packaged, marked and labelled, and are in proper condition for transportation according to the applicable regulations.",
    shipperSignatureName: "Dana Okafor",
    shipperSignedAt: T.julyShipped,
    specialPermitRefs: null,
    governingRuleVersionId: ID.RULE_VERSION.federalTransport2026,
    evaluationTrace: [FEDERAL_TRANSPORT_APPLIED],
    supersedesShippingPaperId: null,
    generatedAt: T.julyShipped,
    generatedBy: ID.USER.danaHandler,
    createdAt: T.julyShipped,
  },
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.shippingPapers,
];

export const containerLabels: readonly ContainerLabel[] = [
  {
    id: ID.CONTAINER_LABEL.soundDrum,
    organizationId: ID.ORG.cascade,
    containerId: ID.CONTAINER.soundDrum,
    documentRenderId: ID.DOCUMENT_RENDER.soundDrumLabel,
    // Rule-version data, reproduced verbatim including its own casing.
    labelText: "UNIVERSAL WASTE — BATTERIES",
    contentsDescription: "Lithium-ion and sealed lead-acid batteries",
    accumulationStartedAt: T.soundAccumulationStart,
    handlerIdentifier: "WA-HANDLER-004182",
    qrPayloadUrl: `https://app.bmmp.example/containers/${ID.CONTAINER.soundDrum}`,
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    evaluationTrace: [WA_ACCUMULATION_APPLIED],
    supersedesContainerLabelId: null,
    generatedAt: T.soundAccumulationStart,
    generatedBy: ID.USER.danaHandler,
    createdAt: T.soundAccumulationStart,
  },
];

// ---------------------------------------------------------------------------
// Condition
// ---------------------------------------------------------------------------

export const damageAssessments: readonly DamageAssessment[] = [
  {
    id: ID.DAMAGE.vehicleSound,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.vehicleTraction,
    intakePhotoId: null,
    assessmentMethod: "human_visual_inspection",
    status: "assessed_sound",
    // `none_observed` is a real finding, not an empty array (Rule 6.3).
    findingTypes: ["none_observed"],
    findingDetail: null,
    assessedCondition: "sound",
    isAirTransportProhibited: false,
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: null,
    modelProvider: null,
    modelIdentifier: null,
    modelConfidence: null,
    instrumentVendor: null,
    instrumentModel: null,
    instrumentSerial: null,
    instrumentReadAt: null,
    instrumentReading: null,
    assessedAt: T.vehicleIntake,
    assessedBy: ID.USER.danaHandler,
    confirmedBy: ID.USER.danaHandler,
    confirmedAt: T.vehicleIntake,
    clearingPhotoIntakePhotoId: null,
    supersedesDamageAssessmentId: null,
    createdAt: T.vehicleIntake,
  },
  {
    id: ID.DAMAGE.mobilitySound,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.mobilityScooter,
    intakePhotoId: null,
    assessmentMethod: "human_visual_inspection",
    status: "assessed_sound",
    findingTypes: ["surface_marking"],
    findingDetail: {
      surface_marking: {
        severity: "light",
        note: "Scuffing on the case corner",
      },
    },
    assessedCondition: "sound",
    isAirTransportProhibited: false,
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: null,
    modelProvider: null,
    modelIdentifier: null,
    modelConfidence: null,
    instrumentVendor: null,
    instrumentModel: null,
    instrumentSerial: null,
    instrumentReadAt: null,
    instrumentReading: null,
    assessedAt: T.mobilityIntake,
    assessedBy: ID.USER.danaHandler,
    confirmedBy: ID.USER.danaHandler,
    confirmedAt: T.mobilityIntake,
    clearingPhotoIntakePhotoId: null,
    supersedesDamageAssessmentId: null,
    createdAt: T.mobilityIntake,
  },
  {
    id: ID.DAMAGE.swollenDamaged,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.swollenLaptop,
    intakePhotoId: ID.PHOTO.swollenDamage,
    assessmentMethod: "human_visual_inspection",
    status: "assessed_damaged",
    findingTypes: ["swelling"],
    findingDetail: {
      swelling: {
        severity: "pronounced",
        note: "Case parted along the seam; pouch visibly distended",
        photo: ID.PHOTO.swollenDamage,
      },
    },
    assessedCondition: "damaged",
    isAirTransportProhibited: true,
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    evaluationTrace: null,
    modelProvider: null,
    modelIdentifier: null,
    modelConfidence: null,
    instrumentVendor: null,
    instrumentModel: null,
    instrumentSerial: null,
    instrumentReadAt: null,
    instrumentReading: null,
    assessedAt: T.swollenIntake,
    assessedBy: ID.USER.danaHandler,
    confirmedBy: ID.USER.danaHandler,
    confirmedAt: T.swollenIntake,
    clearingPhotoIntakePhotoId: null,
    supersedesDamageAssessmentId: null,
    createdAt: T.swollenIntake,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.damageAssessments,
  // Added by b2-09 — never an edit to a row above (STATE §7.1).
  ...B2_09.damageAssessments,
  ...B2_10.damageAssessments,
  // Added by b2-11 — never an edit to a row above (STATE §7.1).
  ...B2_11.damageAssessments,
  // Added by b3-16 — a tester's reading, not an assessment (Rule 11.21).
  ...B3_16.damageAssessments,
];

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export const auditEvents: readonly AuditEvent[] = [
  {
    id: ID.AUDIT.vehicleConfirmed,
    sequenceNo: 1,
    organizationId: ID.ORG.cascade,
    actorUserId: ID.USER.danaHandler,
    actorType: "user",
    actorLabel: null,
    eventType: "battery_record.confirmed",
    entityTable: "battery_record",
    entityId: ID.BATTERY.vehicleTraction,
    occurredAt: T.vehicleIntake,
    recordedAt: T.vehicleIntake,
    beforeState: { status: "pending_review", chemistry: null },
    afterState: { status: "confirmed", chemistry: "li_nmc" },
    changedFields: ["status", "chemistry", "chemistryConfirmedBy"],
    governingRuleVersionId: null,
    ruleVersionsApplied: null,
    correlationId: "corr-vehicle-0001",
    requestId: null,
    ipAddress: null,
    userAgent: null,
    reason: null,
    createdAt: T.vehicleIntake,
  },
  {
    id: ID.AUDIT.swollenDdrSet,
    sequenceNo: 2,
    organizationId: ID.ORG.cascade,
    actorUserId: ID.USER.danaHandler,
    actorType: "user",
    actorLabel: null,
    eventType: "battery_record.ddr_flag_set",
    entityTable: "battery_record",
    entityId: ID.BATTERY.swollenLaptop,
    occurredAt: T.swollenIntake,
    recordedAt: T.swollenIntake,
    beforeState: { ddrFlags: [], isAirTransportProhibited: false },
    afterState: { ddrFlags: ["damaged"], isAirTransportProhibited: true },
    changedFields: ["ddrFlags", "isAirTransportProhibited", "status"],
    governingRuleVersionId: ID.RULE_VERSION.waWasteClassification2026,
    ruleVersionsApplied: null,
    correlationId: "corr-swollen-0003",
    requestId: null,
    ipAddress: null,
    userAgent: null,
    reason: "Confirmed swelling finding on human assessment",
    createdAt: T.swollenIntake,
  },
  {
    id: ID.AUDIT.overdueClockChanged,
    sequenceNo: 3,
    organizationId: ID.ORG.cascade,
    // The alert job, not a person. Automated steps write events exactly as
    // human actions do, identified as the step that ran (Rule 12.5).
    actorUserId: null,
    actorType: "scheduled_job",
    actorLabel: "storage-clock-alerts",
    eventType: "storage_clock.status_changed",
    entityTable: "storage_clock",
    entityId: ID.CLOCK.overdueDrum,
    occurredAt: "2026-06-12T07:00:00.000Z",
    recordedAt: "2026-06-12T07:00:00.000Z",
    beforeState: { status: "approaching_limit", alertBand: "final" },
    afterState: { status: "overdue", alertBand: "overdue" },
    changedFields: ["status", "alertBand", "nextAlertAt"],
    governingRuleVersionId: ID.RULE_VERSION.waAccumulationPeriod2026,
    ruleVersionsApplied: [WA_ACCUMULATION_APPLIED],
    correlationId: "corr-clock-job-20260612",
    requestId: null,
    ipAddress: null,
    userAgent: null,
    reason: null,
    createdAt: "2026-06-12T07:00:00.000Z",
  },
  {
    id: ID.AUDIT.julyPaperIssued,
    sequenceNo: 4,
    organizationId: ID.ORG.cascade,
    actorUserId: ID.USER.danaHandler,
    actorType: "user",
    actorLabel: null,
    eventType: "document_render.issued",
    entityTable: "document_render",
    entityId: ID.DOCUMENT_RENDER.julyShippingPaper,
    occurredAt: T.julyShipped,
    recordedAt: T.julyShipped,
    beforeState: null,
    afterState: { status: "issued", documentType: "shipping_paper" },
    changedFields: null,
    governingRuleVersionId: ID.RULE_VERSION.federalTransport2026,
    ruleVersionsApplied: [FEDERAL_TRANSPORT_APPLIED],
    correlationId: "corr-shipment-0001",
    requestId: null,
    ipAddress: null,
    userAgent: null,
    reason: null,
    createdAt: T.julyShipped,
  },
  // Added by b1a-08 — never an edit to a row above (STATE §7.1).
  ...B1A_08.auditEvents,
];

// --- b2-09: recall matching — every row here is new (STATE §7.1) ------------

export const recallMatches: readonly RecallMatch[] = [...B2_09.recallMatches];

export const recallCheckRuns: readonly RecallCheckRun[] = [
  ...B2_09.recallCheckRuns,
  // Added by b2-11 — never an edit to a row above (STATE §7.1).
  ...B2_11.recallCheckRuns,
];

/** b2-10 — photo check runs (Rules 2.36, 2.37, 6.25). */
export const photoChecks: readonly PhotoCheck[] = [...B2_10.photoChecks];

/** b2-10 — catalog reference label photos, platform rows (Rule 2.36). */
export const catalogReferencePhotos: readonly CatalogReferencePhoto[] = [
  ...B2_10.catalogReferencePhotos,
];

/** b2-10 — the bytes the seeded rows point at, so a check can read them. */
export const seededObjects = B2_10.seededObjects;

/**
 * b2-11 — when Cascade's seeded ranking ran. The rows themselves are computed
 * from the fixtures above by the real domain at that instant
 * (`../hazard-ranking-seed.ts`), so the screens show a ranking before anyone
 * presses Rank now and it can never disagree with the records it read.
 */
export const SEEDED_RANKING_AT = B2_11.SEEDED_RANKING_AT;

// ---------------------------------------------------------------------------
// Producer obligations — b1b-12 (Rules 8.6–8.16; D-78)
// ---------------------------------------------------------------------------

/** Priya's declared products. The run's rows are seeded from them (`../producer-seed.ts`). */
export const producerProducts: readonly ProducerProduct[] = [
  ...B1B_12.producerProducts,
];
export const SEEDED_OBLIGATIONS_AT = B1B_12.SEEDED_OBLIGATIONS_AT;
export const SEEDED_COMPLETION = B1B_12.SEEDED_COMPLETION;

// ---------------------------------------------------------------------------
// Filings — b1b-13 (Rules 8.17–8.23; D-81)
// ---------------------------------------------------------------------------

/** Priya's sales dataset (Rule 8.17): 2025 everywhere, Vermont's 2024, one correction. */
export const producerSalesRecords: readonly ProducerSalesRecord[] = [
  ...B1B_13.producerSalesRecords,
];
/** California's notice and its completion — computed in `../producer-seed.ts`. */
export const SEEDED_PACKET = B1B_13.SEEDED_PACKET;

// ---------------------------------------------------------------------------
// Fire-code quantities and the evidence pack — b1b-14 (Rules 9.6–9.14; D-82)
// ---------------------------------------------------------------------------

/** Cascade's Tumwater site profile (Rule 9.6): an indoor storage area, permit on file. */
export const siteFireProfiles: readonly SiteFireProfile[] = [
  ...B1B_14.siteFireProfiles,
];
/** The seeded pack's specification — computed in `../evidence-seed.ts`. */
export const SEEDED_EVIDENCE_PACK = B1B_14.SEEDED_EVIDENCE_PACK;
export const SEEDED_SWAP_RECORD = B3_15.SEEDED_SWAP_RECORD;
export const SEEDED_AIR_TRAVEL_PACKET = B3_15.SEEDED_AIR_TRAVEL_PACKET;
/** b3-16 — registered health testers (Rule 11.23), and the seeded reading's audit row. */
export const healthTesters = B3_16.healthTesters;
export const SEEDED_READING_AUDIT = B3_16.SEEDED_READING_AUDIT;
export const CASCADE_TUMWATER_SITE_KEY = B1B_14.CASCADE_TUMWATER_SITE_KEY;
