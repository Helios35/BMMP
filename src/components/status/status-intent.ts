import {
  ASSESSED_CONDITION_LABELS,
  BATTERY_RECORD_STATUS_LABELS,
  CATALOG_ENTRY_STATUS_LABELS,
  CLASSIFICATION_DECISION_STATUS_LABELS,
  CONTAINER_STATUS_LABELS,
  CONTAINER_TYPE_LABELS,
  DAMAGE_ASSESSMENT_STATUS_LABELS,
  DATA_USE_ELIGIBILITY_LABELS,
  DDR_FLAG_LABELS,
  DOCUMENT_RENDER_STATUS_LABELS,
  FORMAT_CATEGORY_LABELS,
  HANDLER_SIZE_CLASS_LABELS,
  HAZARD_RANKING_BAND_LABELS,
  INTAKE_SESSION_STATUS_LABELS,
  LOT_STATUS_LABELS,
  PRODUCER_OBLIGATION_STATUS_LABELS,
  RECALL_MATCH_STATUS_LABELS,
  ROLE_LABELS,
  RULE_VERSION_STATUS_LABELS,
  SHIPMENT_STATUS_LABELS,
  STATE_OF_CHARGE_BAND_LABELS,
  STORAGE_CLOCK_ALERT_BAND_LABELS,
  STORAGE_CLOCK_STATUS_LABELS,
  TOS_ACCEPTANCE_STATUS_LABELS,
  TRANSPORT_MODE_LABELS,
  WASTE_CLASSIFICATION_LABELS,
} from "@/domain/taxonomy";
import {
  ALERT_SEVERITIES,
  type AlertSeverity,
} from "@/domain/taxonomy/alert-severity";
import { isTaxonomyValue } from "@/domain/taxonomy/lookup";
import { DEADLINE_STANDING_LABELS } from "@/domain/producer/deadlines";
import { LIMIT_STATE_LABELS } from "@/domain/fire-code/words";
import { EVIDENCE_SECTION_STATUS_LABELS } from "@/domain/evidence/words";
import { EVIDENCE_PACK_STATUS_LABELS } from "@/domain/taxonomy/evidence-pack-status";

/**
 * The five status intents, and the single map from a stored status value to one
 * of them — `UX_SPEC.md` §1.2 Rule 2.
 *
 * **Statuses are named in `TAXONOMY.md`; the intent each maps to is defined
 * here, once. A component never picks a colour for a status.**
 *
 * The map is keyed on `(system, value)` rather than on the value alone, and that
 * is not incidental: `draft` is neutral on a battery record and on a shipment,
 * but on a `document_render` it means *watermarked, not valid, satisfies no
 * documentation obligation* (Rule 5.28) — the same word, a different weight.
 * `open` appears on both `container` and `lot`. A value-keyed map would have to
 * choose, and would choose wrong somewhere.
 */

export const STATUS_INTENTS_BY_NAME = [
  "neutral",
  "ok",
  "attention",
  "critical",
  "pending",
] as const;

export type StatusIntent = (typeof STATUS_INTENTS_BY_NAME)[number];

/**
 * The taxonomy systems a `StatusBadge` can render.
 *
 * Every one is a `T-` system in `TAXONOMY.md`. T-10 (extraction confidence) is
 * deliberately **absent**: confidence is a property of a text extraction from an
 * image and is never placed near, combined with, or styled like a condition,
 * damage or hazard signal (`UX_SPEC.md` §0). It has its own component.
 */
export const STATUS_SYSTEMS = {
  catalog_entry_status: CATALOG_ENTRY_STATUS_LABELS,
  intake_session_status: INTAKE_SESSION_STATUS_LABELS,
  data_use_eligibility: DATA_USE_ELIGIBILITY_LABELS,
  waste_classification: WASTE_CLASSIFICATION_LABELS,
  handler_size_class: HANDLER_SIZE_CLASS_LABELS,
  transport_mode: TRANSPORT_MODE_LABELS,
  state_of_charge_band: STATE_OF_CHARGE_BAND_LABELS,
  battery_record_status: BATTERY_RECORD_STATUS_LABELS,
  container_type: CONTAINER_TYPE_LABELS,
  container_status: CONTAINER_STATUS_LABELS,
  lot_status: LOT_STATUS_LABELS,
  hazard_ranking_band: HAZARD_RANKING_BAND_LABELS,
  producer_obligation_status: PRODUCER_OBLIGATION_STATUS_LABELS,
  obligation_deadline_standing: DEADLINE_STANDING_LABELS,
  fire_code_limit_state: LIMIT_STATE_LABELS,
  evidence_pack_status: EVIDENCE_PACK_STATUS_LABELS,
  evidence_section_status: EVIDENCE_SECTION_STATUS_LABELS,
  storage_clock_status: STORAGE_CLOCK_STATUS_LABELS,
  storage_clock_alert_band: STORAGE_CLOCK_ALERT_BAND_LABELS,
  shipment_status: SHIPMENT_STATUS_LABELS,
  ddr_flag: DDR_FLAG_LABELS,
  recall_match_status: RECALL_MATCH_STATUS_LABELS,
  document_render_status: DOCUMENT_RENDER_STATUS_LABELS,
  rule_version_status: RULE_VERSION_STATUS_LABELS,
  classification_decision_status: CLASSIFICATION_DECISION_STATUS_LABELS,
  damage_assessment_status: DAMAGE_ASSESSMENT_STATUS_LABELS,
  tos_acceptance_status: TOS_ACCEPTANCE_STATUS_LABELS,
  assessed_condition: ASSESSED_CONDITION_LABELS,
  format_category: FORMAT_CATEGORY_LABELS,
  role: ROLE_LABELS,
} as const satisfies Readonly<Record<string, Readonly<Record<string, string>>>>;

export type StatusSystem = keyof typeof STATUS_SYSTEMS;

type IntentMap = Readonly<Record<string, StatusIntent>>;

/**
 * The single `statusIntent` map.
 *
 * Rule 5 governs `critical`: it is reserved for an overdue storage clock, a
 * damaged-or-defective or recalled condition, a hard block, and a destructive
 * confirmation. **If red appears where nothing is wrong, red stops meaning
 * anything** — so a validation hint, a required-field marker or a count badge
 * never gets it.
 */
export const STATUS_INTENTS: Readonly<Record<StatusSystem, IntentMap>> = {
  // T-07
  catalog_entry_status: {
    proposed: "pending",
    published: "ok",
    deprecated: "neutral",
    rejected: "neutral",
  },
  // T-08
  intake_session_status: {
    open: "pending",
    extracting: "pending",
    awaiting_confirmation: "pending",
    completed: "ok",
    failed: "attention",
    abandoned: "neutral",
  },
  // T-12. `training_excluded` is terminal but it is not a fault — an ineligible
  // record is still fully usable (Rule 7.8), so it reads neutral, not critical.
  data_use_eligibility: {
    training_eligible: "ok",
    training_excluded: "neutral",
    pending_determination: "pending",
  },
  // T-13. `undetermined` blocks every downstream document (Rule 3.12), which is
  // a hard stop and reads as one.
  waste_classification: {
    light_category: "ok",
    fully_regulated: "attention",
    undetermined: "critical",
  },
  // T-15
  handler_size_class: {
    small_handler: "neutral",
    large_handler: "attention",
    undetermined: "neutral",
  },
  // T-18. `air` is not itself wrong — it is unavailable for a DDR record, and
  // that block is expressed by the block, not by colouring the mode red.
  transport_mode: {
    ground: "neutral",
    rail: "neutral",
    vessel: "neutral",
    air: "neutral",
  },
  // T-21
  state_of_charge_band: {
    at_or_below_storage_limit: "ok",
    above_storage_limit: "attention",
    not_captured: "neutral",
  },
  // T-22
  battery_record_status: {
    draft: "neutral",
    pending_review: "pending",
    confirmed: "ok",
    classified: "ok",
    reclassifying: "pending",
    stored: "ok",
    quarantined: "critical",
    staged: "pending",
    shipped: "ok",
    closed: "neutral",
    voided: "neutral",
  },
  // T-23. A `*_hold` container issues no documents, and a `*_ddr` container is
  // holding damaged material — both are conditions a facility manager acts on.
  container_type: {
    light_category_sound: "neutral",
    light_category_ddr: "critical",
    light_category_hold: "attention",
    fully_regulated_sound: "neutral",
    fully_regulated_ddr: "critical",
    fully_regulated_hold: "attention",
  },
  // T-24. `overdue` is a hard state, not a warning (Rule 4.15).
  container_status: {
    open: "ok",
    full: "attention",
    overdue: "critical",
    closed: "neutral",
    staged: "pending",
    shipped: "neutral",
    retired: "neutral",
  },
  // T-25
  // T-33 — **one neutral colour for every band**, never red, amber or green
  // (Rule 10.25). A band is a place in a set, not a condition; colouring it
  // would read as a traffic light, which T-33 prohibits outright.
  hazard_ranking_band: {
    band_1: "neutral",
    band_2: "neutral",
    band_3: "neutral",
    band_4: "neutral",
    not_ranked: "neutral",
  },
  // T-68 (Rule 8.9). The words carry it; "Can't tell yet" is never coloured as
  // settled, and "Doesn't apply" never as an all-clear.
  producer_obligation_status: {
    applies: "neutral",
    not_applicable: "neutral",
    undetermined: "neutral",
  },
  // T-69 as read on a date (UX_SPEC.md §3.21): overdue is `critical`; inside
  // the first configured offset escalates to `attention` at the call site,
  // because that depends on today, not on the value; the rest are neutral.
  // Rule 9.9 — a reading's state against a limit. Derived, not a T-
  // system: a gap reads Can't tell, never Within (Rule 9.8).
  fire_code_limit_state: {
    within: "ok",
    approaching: "attention",
    over: "critical",
    cant_tell: "attention",
    permit_on_file: "ok",
  },
  // T-73
  evidence_pack_status: {
    issued: "ok",
    superseded: "neutral",
  },
  // Rule 9.12 — what the dialog shows before issuing. Derived.
  evidence_section_status: {
    filled: "ok",
    gap: "attention",
    none: "neutral",
    not_held: "neutral",
  },
  obligation_deadline_standing: {
    open: "neutral",
    overdue: "critical",
    completed: "neutral",
    withdrawn: "neutral",
  },
  lot_status: {
    open: "ok",
    closed: "neutral",
    allocated: "pending",
    shipped: "neutral",
    dissolved: "neutral",
  },
  // T-26
  storage_clock_status: {
    not_started: "neutral",
    running: "ok",
    approaching_limit: "attention",
    overdue: "critical",
    stopped: "neutral",
  },
  // T-27. The labels carry no number — the configured offset is rendered
  // alongside them, never read out of the stored value (TAXONOMY.md §5.4).
  storage_clock_alert_band: {
    none: "neutral",
    early: "attention",
    mid: "attention",
    final: "attention",
    overdue: "critical",
  },
  // T-28
  shipment_status: {
    draft: "neutral",
    ready: "ok",
    documents_issued: "ok",
    dispatched: "ok",
    delivered: "ok",
    exception: "critical",
    closed: "neutral",
    cancelled: "neutral",
  },
  // T-30. Any DDR flag removes air transport as an option and routes the record
  // to quarantine. All three are critical.
  ddr_flag: {
    damaged: "critical",
    defective: "critical",
    recalled: "critical",
  },
  // T-35
  recall_match_status: {
    not_checked: "neutral",
    no_match: "ok",
    possible_match: "attention",
    confirmed_match: "critical",
    dismissed: "neutral",
  },
  // T-39. A draft is watermarked not-valid and closes no precondition
  // (Rule 5.28) — `attention`, so it is never mistaken for an issued document.
  document_render_status: {
    draft: "attention",
    issued: "ok",
    superseded: "neutral",
    voided: "neutral",
  },
  // T-42. `withdrawn` was published in error and pulled; anything produced under
  // it has to be findable.
  rule_version_status: {
    draft: "neutral",
    scheduled: "pending",
    active: "ok",
    superseded: "neutral",
    withdrawn: "critical",
  },
  // T-45. `blocked` produces no downstream document (Rule 3.12).
  classification_decision_status: {
    pending: "pending",
    blocked: "critical",
    active: "ok",
    superseded: "neutral",
  },
  // T-46. `not_assessed` blocks a shipment (Rule 6.1) — a stop, not a nicety.
  damage_assessment_status: {
    not_assessed: "attention",
    assessed_sound: "ok",
    assessed_damaged: "critical",
    superseded: "neutral",
  },
  // T-47. `not_accepted` and `lapsed` both block intake organisation-wide.
  tos_acceptance_status: {
    not_accepted: "critical",
    in_force: "ok",
    grace: "attention",
    lapsed: "critical",
    superseded: "neutral",
    revoked: "attention",
  },
  // T-49. `critical` is reserved (§1.2 Rule 5) and a damaged-or-defective
  // finding is one of the four things that earn it: it sets the DDR flags and
  // the air-transport prohibition (Rules 6.4, 6.5), which is a hard stop rather
  // than a warning.
  assessed_condition: {
    not_assessed: "pending",
    sound: "ok",
    cosmetic_wear_only: "ok",
    damaged_or_defective: "critical",
  },
  // T-37. **Every role reads `neutral`.** Intent carries urgency, and a role
  // carries none — colouring one role differently from another is an editorial
  // claim this product does not make. The badge still renders icon plus text
  // plus colour, so the role is never carried by colour alone (§1.2 Rule 4).
  role: {
    compliance_handler: "neutral",
    facility_manager: "neutral",
    producer_compliance_officer: "neutral",
    mobility_supplier_technician: "neutral",
    auditor: "neutral",
    platform_admin: "neutral",
  },
  // T-06. `not_covered` is a real, meaningful result — not an error.
  format_category: {
    portable: "neutral",
    medium_format: "neutral",
    large_format: "neutral",
    not_covered: "neutral",
    undetermined: "attention",
  },
};

/**
 * The intents for `alert.severity` — T-48, three values, three intents (D-30).
 *
 * Keyed on T-48's own union, so a fourth severity is a type error here rather
 * than a colour someone guessed.
 *
 * `ok` and `pending` are deliberately unmapped — an alert is never a success
 * state, and an alert waiting on something is `attention` with a body that says
 * what it is waiting on.
 *
 * A severity never expresses a probability of ignition (Rules 1.25, 10.3).
 */
export const ALERT_SEVERITY_INTENTS: Readonly<
  Record<AlertSeverity, StatusIntent>
> = {
  critical: "critical",
  attention: "attention",
  informational: "neutral",
};

/**
 * The intent for a stored severity — read through T-48, never indexed blind.
 *
 * **An unrecognised severity resolves to `neutral` and is surfaced rather than
 * guessed**, exactly as an unrecognised status is (`TAXONOMY.md` §5.8). It is
 * never guessed upward into `critical`: inventing an urgency in a compliance
 * product is worse than showing none.
 */
export function alertSeverityIntent(severity: string): StatusIntent {
  return isTaxonomyValue(ALERT_SEVERITIES, severity)
    ? ALERT_SEVERITY_INTENTS[severity]
    : "neutral";
}

/**
 * The intent for one stored value, or `null` when the value is not one this
 * build knows.
 *
 * `null` is not an error. `TAXONOMY.md` §5.8: **render it, do not crash; never
 * coerce it to a default; never filter it out of a count.** The badge renders an
 * unrecognised value neutrally, with the raw value visible — a missing status is
 * more dangerous than an ugly one (`UX_SPEC.md` §2.3).
 */
export function statusIntent(
  system: StatusSystem,
  value: string,
): StatusIntent | null {
  return STATUS_INTENTS[system][value] ?? null;
}

/** The display label for one stored value, or `null` when it is unrecognised. */
export function statusLabel(
  system: StatusSystem,
  value: string,
): string | null {
  const labels: Readonly<Record<string, string>> = STATUS_SYSTEMS[system];
  return labels[value] ?? null;
}
