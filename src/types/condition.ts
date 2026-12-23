import type {
  Created,
  Decimal,
  IsoDate,
  IsoTimestamp,
  JsonObject,
  JsonValue,
  TenantScoped,
  Timestamped,
  Uuid,
} from "@/types/common";
import type { DamageProposalDecision } from "@/domain/photo-checks/damage-proposals";
import type { ConditionGrade } from "@/domain/taxonomy/condition-grade";
import type { DamageAssessmentStatus } from "@/domain/taxonomy/damage-assessment-status";
import type { DamageFindingType } from "@/domain/taxonomy/damage-finding-type";
import type { HazardFactorCode } from "@/domain/taxonomy/hazard-factor-code";
import type { HazardRankingBand } from "@/domain/taxonomy/hazard-ranking-band";
import type { HazardRankingScope } from "@/domain/taxonomy/hazard-ranking-scope";
import type { HazardRankingWhy } from "@/domain/hazard/order";
import type {
  ComparisonSet,
  HazardRankingFactorEntry,
} from "@/domain/hazard/run";
import type { RecallMatchStatus } from "@/domain/taxonomy/recall-match-status";
import type { RecallSource } from "@/domain/taxonomy/recall-source";
import type { AppliedRuleVersion } from "@/domain/rules/outcome";
import type { RecallSearchSource } from "@/domain/recalls/hit";
import type { RecallIdentityKind } from "@/domain/recalls/identity";
import type {
  RecallCheckOutcome,
  RecallCheckTrigger,
} from "@/domain/recalls/standing";

/**
 * Condition — `ERD.md` §8.
 *
 * `damage_assessment` (B1a) · `grade`, `hazard_ranking`, `recall_match` (B2).
 *
 * The three B2 entities are typed here from B1a so a later phase adds behaviour
 * rather than migrating types — **and they get no `DataAdapter` method, no mock
 * implementation and no fixture in this unit** (D-24). Adding a method at the
 * phase that needs it is normal; carrying unused ones through 32 weeks of
 * prototype churn is not.
 */

/**
 * Visible damage indicators and the resulting assessed condition —
 * **APPEND-ONLY**. Also the landing place for a third-party battery-health
 * tester reading (the B3 socket).
 *
 * **Neither assessed state is terminal.** Rule 6.11 provides exactly one
 * clearing path — a superseding human assessment finding no indicator present,
 * with a stated reason and **at least one supporting photograph**, which the
 * schema enforces with a CHECK rather than trusting the form. Both assessments
 * stay visible side by side, permanently and in every export (Rule 6.12).
 *
 * This transition is the only thing that clears an air-transport block.
 */
export interface DamageAssessment extends TenantScoped, Created {
  readonly id: Uuid;
  readonly batteryRecordId: Uuid;
  /** The damage photo, when there is one. */
  readonly intakePhotoId: Uuid | null;
  /**
   * How the assessment was produced. An instrument-sourced row also carries the
   * `instrument*` fields below.
   *
   * T-59 governs this column (D-38), and its module is
   * `src/domain/taxonomy/damage-assessment-method`. **The field stays `string`
   * pending a fixture migration** — the fixtures store
   * `human_visual_inspection` where T-59 authors `visual_inspection`. Reported
   * in this unit's build-notes.
   */
  readonly assessmentMethod: string;
  /** T-46. */
  readonly status: DamageAssessmentStatus;
  /** T-29. Minimum one; **`none_observed` is a real finding, not an empty array** (Rule 6.3). */
  readonly findingTypes: readonly DamageFindingType[];
  /** Per finding: severity, note, photo reference. */
  readonly findingDetail: JsonValue | null;
  /**
   * **Assessed**, never *measured* (`_ANCHORS.md` §7.5). Assessed and measured
   * are never merged into one field (Rule 11.5).
   *
   * T-49 governs this column (D-38), and its module is
   * `src/domain/taxonomy/assessed-condition`. **The field stays `string`
   * pending a fixture migration** — the fixtures store `damaged` where T-49
   * authors `damaged_or_defective`. Reported in this unit's build-notes.
   */
  readonly assessedCondition: string;
  /** Read by the shipment trigger. */
  readonly isAirTransportProhibited: boolean;
  readonly governingRuleVersionId: Uuid | null;
  readonly evaluationTrace: readonly AppliedRuleVersion[] | null;
  /** B2 model-assisted triage. **A model proposes, a human sets** (Rules 6.2, 6.6). */
  readonly modelProvider: string | null;
  readonly modelIdentifier: string | null;
  readonly modelConfidence: Decimal | null;
  /** **The B3 health-tester socket.** Vendor open at Gate 3. */
  readonly instrumentVendor: string | null;
  readonly instrumentModel: string | null;
  readonly instrumentSerial: string | null;
  readonly instrumentReadAt: IsoTimestamp | null;
  /**
   * What a health tester reported: the identifier it sent, its T-77
   * measurements and the payload as received (`src/domain/health-tester/stored.ts`
   * writes and reads the shape). **BMMP records what the instrument reported; it
   * does not present it as its own measurement**, and never shows the payload
   * (Rule 11.25).
   */
  readonly instrumentReading: JsonObject | null;
  readonly assessedAt: IsoTimestamp;
  /** Null when the source is an instrument webhook. */
  readonly assessedBy: Uuid | null;
  readonly confirmedBy: Uuid | null;
  readonly confirmedAt: IsoTimestamp | null;
  /** **Rule 6.11's supporting photograph.** Required in effect on a clearing transition. */
  readonly clearingPhotoIntakePhotoId: Uuid | null;
  /** Corrections insert. Both stay visible side by side, permanently (Rule 6.12). */
  readonly supersedesDamageAssessmentId: Uuid | null;
  /**
   * Every AI-suggested finding shown to the person who confirmed, with their
   * decision on it — rejected ones included (Rules 6.12, 6.25, 7.25). Empty or
   * absent means none was shown, and the method is `visual_inspection`. The
   * labeled damage set takes the decision, never the proposal (Rule 7.25).
   * Optional so no fixture row has to change; argued for unit 17.
   */
  readonly proposalDecisions?: readonly DamageProposalDecision[] | null;
}

/**
 * The published transparent grading scheme's output — **APPEND-ONLY** · B2.
 *
 * There is no external letter-grade standard to conform to; **BMMP publishes its
 * own scheme and says so** (Rule 10.6). A grade is a commercial and safety claim
 * and is confirmed by a person before it leaves the system.
 */
export interface Grade extends TenantScoped, Created {
  readonly id: Uuid;
  readonly batteryRecordId: Uuid;
  readonly schemeKey: string;
  /** Published schemes are versioned; **an old grade keeps its old scheme**. */
  readonly schemeVersion: string;
  /** T-31. */
  readonly gradeValue: ConditionGrade;
  /** Per-criterion contribution with a stated basis. */
  readonly basis: JsonObject;
  readonly inputsSnapshot: JsonObject;
  /** Stated confidence, per Gate 3. */
  readonly confidence: Decimal | null;
  /** Fan-in inputs — the three run independently and grading consumes all three. */
  readonly damageAssessmentId: Uuid | null;
  readonly hazardRankingId: Uuid | null;
  readonly recallMatchId: Uuid | null;
  readonly governingRuleVersionId: Uuid | null;
  readonly decidedAt: IsoTimestamp;
  /** Null until the human gate. */
  readonly decidedBy: Uuid | null;
  /** **A grade is a commercial claim; a person confirms it.** */
  readonly confirmedBy: Uuid | null;
  readonly confirmedAt: IsoTimestamp | null;
  readonly isCurrent: boolean;
  readonly supersedesGradeId: Uuid | null;
}

/**
 * A **relative ranking with a stated basis per factor** — **APPEND-ONLY** · B2.
 *
 * **There is no field named `probability`, `likelihood`, `riskScore`,
 * `ignitionProbability` or any equivalent, and none may be added.** Per
 * `_ANCHORS.md` §7.1, `PROJECT_SETUP_BMMP.md` §8.3 and Roadmap Principle 4, this
 * product never outputs a probability of ignition — in a column, an API
 * response, an export or a PDF. **The absence of that field is the enforcement**,
 * here and in the schema.
 *
 * Built by `b2-11-risk-ranking` (Rules 10.19–10.26). Wider than `ERD.md` §8.3
 * by five fields, argued for unit 17 in that unit's build-notes §3:
 * `runId`, `comparisonSet`, `levelWithCount`, `why` and `inputsSignature`;
 * and `factors` holds `{ code, order, level, value, basis }` — **`order` in
 * place of the ERD's "weight", because there is no weight** (Rule 10.21).
 */
export interface HazardRanking extends TenantScoped, Created {
  readonly id: Uuid;
  /** One run's rows share it (Rule 10.26). */
  readonly runId: Uuid;
  /** T-67. What was ranked; matches whichever id below is non-null. */
  readonly scopeType: HazardRankingScope;
  readonly batteryRecordId: Uuid | null;
  readonly containerId: Uuid | null;
  readonly lotId: Uuid | null;
  /** What the item was ranked against — the organization's held inventory of its kind (Rule 10.19). */
  readonly comparisonSet: ComparisonSet;
  /** Position within the ranked set — **relative, not absolute**. Level items share the best one. */
  readonly rankPosition: number;
  /** **Ranking is meaningless without its denominator.** */
  readonly rankedSetSize: number;
  /** How many items are level with this one (Rule 10.23). */
  readonly levelWithCount: number;
  /** T-33. */
  readonly band: HazardRankingBand;
  /** Plain language, printed wherever the ranking is shown. */
  readonly basisStatement: string;
  /** T-34. Minimum one. */
  readonly factorCodes: readonly HazardFactorCode[];
  /** Per factor: its place in the order, its level and **its stated basis** (Rules 10.4, 10.25). */
  readonly factors: readonly HazardRankingFactorEntry[];
  /** Against the item just above and just below, and who it is level with (Rule 10.25). */
  readonly why: HazardRankingWhy;
  /** What the ranking read, so a later change reads "Changed since" (Rule 10.24). Never shown. */
  readonly inputsSignature: string;
  readonly schemeVersion: string;
  readonly governingRuleVersionId: Uuid | null;
  readonly computedAt: IsoTimestamp;
  readonly isCurrent: boolean;
  readonly supersedesHazardRankingId: Uuid | null;
}

/**
 * Recall associations — candidates from the government sources and recalls a
 * person recorded by hand · B2 (`b2-09-recalls`; Rules 10.13–10.16, 6.23,
 * 6.24; D-73).
 *
 * Mutable, because a human confirms, dismisses or withdraws. **A match is a
 * candidate, not a fact** (Rule 10.7). **One row per record, source and
 * recall**: a recall found again on a later run makes no second row (Rule
 * 10.18). Rows hold `possible_match`, `confirmed_match` or `dismissed` only —
 * `not_checked` and `no_match` are a record's standing, derived from its
 * check runs (`RecallCheckRun`), never a row; a failed check is a failed run.
 *
 * A withdrawn recall is a `dismissed` row that still carries its confirmation,
 * so both stay visible (Rule 6.24).
 */
export interface RecallMatch extends TenantScoped, Timestamped {
  readonly id: Uuid;
  readonly batteryRecordId: Uuid;
  /** T-36. */
  readonly source: RecallSource;
  /** The recall's own identifier. */
  readonly providerRecordId: string;
  /**
   * Which fields agreed — `{ identity, fields }`, rendered in words by
   * `matchedOnWords` (Rule 10.13). Empty for a recall recorded by hand.
   */
  readonly matchedOn: JsonObject;
  /** **Never written** (Rule 10.13). Kept so the type reads as `ERD.md` §8.4 until unit 17 drops the column. */
  readonly matchConfidence: Decimal | null;
  /** The identity a check matched on; null for a recall recorded by hand (Rule 10.15). */
  readonly identity: RecallIdentityKind | null;
  /** T-35. */
  readonly status: RecallMatchStatus;
  readonly recallNumber: string | null;
  readonly recallTitle: string | null;
  readonly recallUrl: string | null;
  readonly recallPublishedOn: IsoDate | null;
  readonly remedySummary: string | null;
  readonly checkedAt: IsoTimestamp;
  /** **Source unavailable is recorded, not swallowed.** */
  readonly checkErrorCode: string | null;
  /**
   * Recording an association is open to P1, P2 or P6 — the handler receives the
   * notice and the effect is safety-increasing (Rule 6.23). **Removing one is
   * held to Rule 6.11's discipline**, so clearing a recall flag cannot become a
   * route around the air prohibition (Rule 6.24).
   */
  readonly confirmedBy: Uuid | null;
  readonly confirmedAt: IsoTimestamp | null;
  readonly dismissedBy: Uuid | null;
  readonly dismissedReason: string | null;
  /** Not in `ERD.md` §8.4 — argued in `b2-09`'s build-notes. */
  readonly dismissedAt: IsoTimestamp | null;
}

/**
 * One recall check run — Rules 10.17, 10.18; D-73 #3. **Append-only.**
 *
 * Not in `ERD.md`: the `recall_check` table is argued in `b2-09`'s
 * build-notes for unit 17. Every run is kept — when, which source, which
 * identity, why it ran and what it concluded — and a failed run carries its
 * reason code, so a failure is never read as "no match". **No number**: a run
 * names the match rows it found rather than counting them.
 */
export interface RecallCheckRun extends TenantScoped, Created {
  readonly id: Uuid;
  readonly batteryRecordId: Uuid;
  /** Null on a run that found nothing to match against. */
  readonly source: RecallSearchSource | null;
  readonly identity: RecallIdentityKind | null;
  readonly trigger: RecallCheckTrigger;
  readonly outcome: RecallCheckOutcome;
  /** Set only on `failed` (Rule 10.17). */
  readonly checkErrorCode: string | null;
  /** The match rows this run found — new ones and ones found again. */
  readonly matchIds: readonly Uuid[];
  /** The recall-match configuration the run applied (Rule 12.15). */
  readonly configurationVersion: string | null;
  readonly ranAt: IsoTimestamp;
  /** The person whose act ran it; null for the nightly job. */
  readonly ranBy: Uuid | null;
}
