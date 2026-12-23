import { isFilingDocumentType } from "@/domain/producer/filings";
import type { RoleCode } from "@/domain/taxonomy/role";

import { canReadRoute } from "./route-capability";

/**
 * Who may open a document of a type — Rules 5.27, 8.22, 9.14;
 * `SITE_ARCHITECTURE.md` §5.2's notes under the matrix.
 *
 * Every member reads documents (Rule 5.27), **except a filing packet or an
 * annual report, which follows `/obligations` access**: P2, P3, P5 and P6
 * read one; P1 and P4 can't. One test, read by `/documents/[id]` and both
 * document route handlers, so the page and the bytes can never disagree.
 */

/** The rule a refusal names (Rule 1.26). */
export const FILING_DOCUMENT_RULE = "8.22";

/** The rule an evidence pack's refusal names (Rule 1.26; UX §3.14). */
export const EVIDENCE_PACK_DOCUMENT_RULE = "9.14";

/**
 * Rule 9.14 — P2 and P6 read packs, and P5 reads one **prepared for their
 * grant**; P1, P3 and P4 can't open one. The role is decided here; whether a
 * P5's grant is the one the pack names is the pack's, and the documents page
 * and both route handlers ask {@link mayOpenEvidencePack} for it.
 */
const EVIDENCE_PACK_READERS: readonly RoleCode[] = [
  "facility_manager",
  "auditor",
  "platform_admin",
];

export function mayOpenDocumentType(
  role: RoleCode,
  documentType: string,
): boolean {
  if (documentType === "evidence_pack") {
    return EVIDENCE_PACK_READERS.includes(role);
  }
  return (
    !isFilingDocumentType(documentType) || canReadRoute(role, "/obligations")
  );
}

/**
 * Whether this reader may open this pack (Rule 9.14): P2 and P6 any pack of
 * their organization; P5 only one prepared for their own grant. The grant's
 * own expiry is the guard's — an expired grant never reaches here (Rule
 * 1.28).
 */
export function mayOpenEvidencePack(input: {
  readonly role: RoleCode;
  /** The reader's own membership in the pack's organization. */
  readonly readerMembershipId: string | null;
  /** The grant the pack names, or `null` for a pack prepared for no one. */
  readonly preparedForMembershipId: string | null;
}): boolean {
  if (!mayOpenDocumentType(input.role, "evidence_pack")) return false;
  if (input.role !== "auditor") return true;
  return (
    input.readerMembershipId !== null &&
    input.preparedForMembershipId === input.readerMembershipId
  );
}

/** The refusal's words, citing the rule (Rule 1.26; UX §3.14). */
export const FILING_DOCUMENT_REFUSAL =
  "Your role can't open a filing packet or an annual report (Rule 8.22). A Facility Manager, a Producer Compliance Officer, an Auditor or an Admin can.";

/** The refusal's words, citing the rule (Rule 1.26; UX §3.14). */
export const EVIDENCE_PACK_DOCUMENT_REFUSAL =
  "Your role can't open an evidence pack (Rule 9.14). A Facility Manager or an Admin can, and an Auditor can open one prepared for their grant.";
