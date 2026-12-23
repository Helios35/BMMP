import type { RequestContext } from "@/data/contracts/context";
import type { RoleCode } from "@/domain/taxonomy/role";
import { PermissionError } from "@/lib/errors";

/**
 * The policy matrix, in code — `TECHNICAL_SPEC.md` §9.3 and §9.5.
 *
 * **The mock adapter has no row-level security, so it must enforce tenant scope
 * and role in code, using the same role sets Postgres uses.** Without this, the
 * Playwright suite passes on mock and leaks on Supabase, and the seam's whole
 * claim — that the same suite passes both ways — is false.
 *
 * This is a mirror, not a second source of truth. **Postgres is the enforcement
 * in production**; the tables below exist so the prototype behaves the same way
 * the real thing will, and so a screen built against the mock does not discover
 * a denial for the first time after migration.
 */

/** The writer sets from `TECHNICAL_SPEC.md` §9.3, as role codes. */
export const WRITER_SETS = {
  /** P1, P4 — intake, photos, extractions, decodes, battery records, damage assessments. */
  W_INTAKE: ["compliance_handler", "mobility_supplier_technician"],
  /** P1, P2, P4 — containers, lots, clocks, storage events, container labels (Rule 11.7). */
  W_STORAGE: [
    "compliance_handler",
    "facility_manager",
    "mobility_supplier_technician",
  ],
  /** P1, P4 — shipments, shipping papers, classification decisions (Rule 11.7). */
  W_SHIP: ["compliance_handler", "mobility_supplier_technician"],
  /** P2 — organization, membership; site fire-code profiles and evidence packs (B1b, D-82). */
  W_ORG: ["facility_manager"],
  /** P3 — producer obligations, deadlines. */
  W_PRODUCER: ["producer_compliance_officer"],
  /** P2, P5 — `audit_event` read. */
  R_AUDIT: ["facility_manager", "auditor"],
} as const satisfies Readonly<Record<string, readonly RoleCode[]>>;

export type WriterSetName = keyof typeof WRITER_SETS;

/** Every table the B1a contract reaches. */
export type PolicyTable =
  | "organization"
  | "user"
  | "membership"
  | "tos_acceptance"
  | "jurisdiction"
  | "jurisdiction_rule"
  | "rule_version"
  | "format_classification"
  | "battery_record"
  | "catalog_entry"
  | "intake_session"
  | "intake_photo"
  | "label_extraction"
  | "date_code_decode"
  | "container"
  | "lot"
  | "storage_clock"
  | "storage_event"
  | "alert"
  | "classification_decision"
  | "shipment"
  | "shipping_paper"
  | "container_label"
  | "document_render"
  | "damage_assessment"
  | "health_tester"
  | "recall_match"
  | "recall_check"
  | "photo_check"
  | "catalog_reference_photo"
  | "hazard_ranking"
  | "producer_product"
  | "producer_obligation"
  | "obligation_deadline"
  | "producer_sales_record"
  | "site_fire_profile"
  | "evidence_pack"
  | "audit_event";

export type PolicyAction = "select" | "insert" | "update";

/**
 * `null` means "every member of the organization" — the `R` of the matrix.
 * A list means those roles only. `[]` means nobody but a platform admin.
 *
 * Every entry is implicitly `∨ app.is_platform_admin()`, exactly as every policy
 * in §9.5 is. **P5 appears in no writer set. That is the enforcement, not a
 * convention** (Rule 1.14).
 */
type PolicyRow = Readonly<Record<PolicyAction, readonly RoleCode[] | null>>;

const R: readonly RoleCode[] | null = null;

/** `TECHNICAL_SPEC.md` §9.5, transcribed. `delete` is absent everywhere by design. */
export const POLICY_MATRIX: Readonly<Record<PolicyTable, PolicyRow>> = {
  organization: { select: R, insert: [], update: WRITER_SETS.W_ORG },
  user: { select: R, insert: [], update: [] },
  membership: {
    select: R,
    insert: WRITER_SETS.W_ORG,
    update: WRITER_SETS.W_ORG,
  },
  // "self, any authenticated" on insert; no UPDATE and no DELETE policy. The
  // narrow lifecycle move lives behind setStatus() and is checked there.
  tos_acceptance: { select: R, insert: R, update: [] },

  // Platform tables: readable by every authenticated user, writable only by P6.
  jurisdiction: { select: R, insert: [], update: [] },
  jurisdiction_rule: { select: R, insert: [], update: [] },
  rule_version: { select: R, insert: [], update: [] },

  format_classification: {
    select: R,
    insert: [...WRITER_SETS.W_INTAKE, ...WRITER_SETS.W_PRODUCER],
    update: [],
  },
  battery_record: {
    select: R,
    insert: WRITER_SETS.W_INTAKE,
    update: WRITER_SETS.W_INTAKE,
  },
  catalog_entry: {
    select: R,
    insert: [...WRITER_SETS.W_INTAKE, ...WRITER_SETS.W_STORAGE],
    update: [...WRITER_SETS.W_INTAKE, ...WRITER_SETS.W_STORAGE],
  },
  intake_session: {
    select: R,
    insert: WRITER_SETS.W_INTAKE,
    update: WRITER_SETS.W_INTAKE,
  },
  intake_photo: { select: R, insert: WRITER_SETS.W_INTAKE, update: [] },
  label_extraction: { select: R, insert: WRITER_SETS.W_INTAKE, update: [] },
  date_code_decode: { select: R, insert: WRITER_SETS.W_INTAKE, update: [] },

  container: {
    select: R,
    insert: WRITER_SETS.W_STORAGE,
    update: WRITER_SETS.W_STORAGE,
  },
  lot: {
    select: R,
    insert: WRITER_SETS.W_STORAGE,
    update: WRITER_SETS.W_STORAGE,
  },
  storage_clock: {
    select: R,
    insert: WRITER_SETS.W_STORAGE,
    update: WRITER_SETS.W_STORAGE,
  },
  storage_event: { select: R, insert: WRITER_SETS.W_STORAGE, update: [] },
  // Raised by the evaluation job and by triggers, not typed by a user. The
  // update is acknowledge/resolve only; the rest is frozen after insert.
  alert: {
    select: R,
    insert: [],
    update: [...WRITER_SETS.W_STORAGE, ...WRITER_SETS.W_PRODUCER],
  },

  classification_decision: {
    select: R,
    insert: [...WRITER_SETS.W_SHIP, ...WRITER_SETS.W_INTAKE],
    update: [],
  },
  shipment: {
    select: R,
    insert: WRITER_SETS.W_SHIP,
    update: WRITER_SETS.W_SHIP,
  },
  shipping_paper: { select: R, insert: WRITER_SETS.W_SHIP, update: [] },
  container_label: { select: R, insert: WRITER_SETS.W_STORAGE, update: [] },
  // `W_PRODUCER` joins for the filing packet and annual report (T-38: P3 or
  // P6; Rule 8.19). TECH §9.5's row still reads `W_SHIP` ∨ `W_STORAGE` ∨
  // `PA` — raised in BUILD_NOTES_b1b-13-filings.md §4, not changed there.
  // The one insert path is `writeRender`, and every caller also holds its
  // own table's insert, so P3 reaches no other document type through this.
  document_render: {
    select: R,
    insert: [
      ...WRITER_SETS.W_SHIP,
      ...WRITER_SETS.W_STORAGE,
      ...WRITER_SETS.W_PRODUCER,
    ],
    update: [],
  },
  damage_assessment: {
    select: R,
    insert: [...WRITER_SETS.W_INTAKE, ...WRITER_SETS.W_STORAGE],
    update: [],
  },
  // B3 — a registration is P6's to write (Rule 11.23). §9.5 has no row for
  // it; argued for unit 17 in BUILD_NOTES_b3-16-tester-socket.md §3.
  health_tester: { select: R, insert: [], update: [] },
  // `TECHNICAL_SPEC.md` §9.5 as D-73 #4 reads it: a check's rows are the
  // system's (the definer door); a person records one by hand and confirms one
  // as W_STORAGE; dismissing and withdrawing are P1's alone, which no writer
  // set says — `mayTakeRecallAction` holds that finer line.
  recall_match: {
    select: R,
    insert: WRITER_SETS.W_STORAGE,
    update: WRITER_SETS.W_STORAGE,
  },
  // Check runs are append-only and written by the check, never typed.
  recall_check: { select: R, insert: [], update: [] },
  // Photo check runs are the check's, through the definer door, never typed
  // (Rule 12.5); the door itself refuses a role that cannot set one running.
  photo_check: { select: R, insert: [], update: [] },
  // A platform table: every member reads, only P6 writes (Rule 2.36; D-75).
  catalog_reference_photo: { select: R, insert: [], update: [] },
  // Written by a ranking run through the definer door, never typed; the
  // superseded row's `is_current` is the trigger's one update (§9.5; Rule
  // 10.26). The door refuses a role that cannot set a run going (Rule 10.24).
  hazard_ranking: { select: R, insert: [], update: [] },
  // B1b, D-78 — §9.5: INSERT and UPDATE `W_PRODUCER` ∨ `PA`; no DELETE (a
  // product's removal is a dated update). A run's rows are written through
  // the definer door, after the action map has let the person run it.
  producer_product: {
    select: R,
    insert: WRITER_SETS.W_PRODUCER,
    update: WRITER_SETS.W_PRODUCER,
  },
  producer_obligation: {
    select: R,
    insert: WRITER_SETS.W_PRODUCER,
    update: WRITER_SETS.W_PRODUCER,
  },
  obligation_deadline: {
    select: R,
    insert: WRITER_SETS.W_PRODUCER,
    update: WRITER_SETS.W_PRODUCER,
  },
  // B1b, D-81 — §9.5: INSERT `W_PRODUCER` ∨ `PA`; UPDATE only by the
  // supersede trigger (the definer door), so no role holds it; no DELETE.
  producer_sales_record: {
    select: R,
    insert: WRITER_SETS.W_PRODUCER,
    update: [],
  },
  // B1b, D-82 — §9.5: INSERT `W_ORG` ∨ `PA`; UPDATE only by the supersede
  // trigger (the definer door), so no role holds it; no DELETE.
  site_fire_profile: { select: R, insert: WRITER_SETS.W_ORG, update: [] },
  // B1b, D-82 — §9.5: SELECT `R` ∧ (`W_ORG` ∨ `PA` ∨ (`R_AUDIT` ∧ the pack
  // names the reader's grant)). The role half is here; "names the reader's
  // grant" is a row test the repository holds (`mayOpenEvidencePack`).
  evidence_pack: {
    select: [...WRITER_SETS.W_ORG, ...WRITER_SETS.R_AUDIT],
    insert: WRITER_SETS.W_ORG,
    update: [],
  },

  // Read is P2, P5, P6 only — P1 cannot read the audit log (Rule 12.8).
  // Written by trigger under security definer, never by a user statement, which
  // is why `insert` is empty here and stays empty: the application-originated
  // rows — a denial, an export, a view — go through `auditEvents.write` and
  // `TenantTable.insertAsDefiner`, not through this matrix (Rules 12.3, 12.6).
  audit_event: { select: WRITER_SETS.R_AUDIT, insert: [], update: [] },
};

function permits(
  ctx: RequestContext,
  table: PolicyTable,
  action: PolicyAction,
): boolean {
  if (ctx.isPlatformAdmin) return true;
  const allowed = POLICY_MATRIX[table][action];
  if (allowed === null) return true;
  return allowed.includes(ctx.role);
}

/**
 * Refuse an action this role's Postgres policy would refuse.
 *
 * The message names the role and what was attempted, because **every denial
 * states its reason in plain language and a silently disabled control is a
 * defect** (Rule 1.26). The caller writes the accompanying `audit_event` —
 * attempts are evidence (Rules 1.16, 12.6).
 */
export function assertPolicy(
  ctx: RequestContext,
  table: PolicyTable,
  action: PolicyAction,
): void {
  if (permits(ctx, table, action)) return;
  throw new PermissionError({
    userMessage:
      `Your role cannot ${action === "select" ? "read" : action} ${table} records. ` +
      "Ask a Facility Manager or an Admin if you need this.",
    correlationId: ctx.correlationId,
    context: { table, action, role: ctx.role },
  });
}

/**
 * Whether the caller may act at all in this organization.
 *
 * In the mock this is the whole of tenancy. In Postgres it is
 * `app.is_member(organization_id)`, and a row belonging to another organization
 * is invisible rather than forbidden — which is why the read path returns
 * not-found rather than calling this (Rule 1.2).
 */
export function isMemberOf(
  ctx: RequestContext,
  organizationId: string,
): boolean {
  return ctx.isPlatformAdmin || ctx.organizationId === organizationId;
}
