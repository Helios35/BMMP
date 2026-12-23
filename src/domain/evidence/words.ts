/**
 * The words an evidence pack prints — Rules 9.3, 9.12, 9.13, 9.15; T-74.
 * **One place**, read by the builder, the dialog and the documents page, so
 * the pack never says the same thing two ways.
 *
 * **Nothing here says compliant, insurable, safe or cheaper to insure, and
 * nothing expresses a probability, likelihood or chance of fire** (Rule 9.13;
 * D-20; Rules 1.25, 10.3). A test holds every word the pack prints to that.
 */

/** Rule 9.13 — every pack opens with this, word for word. */
export const EVIDENCE_PACK_OPENING =
  "This pack lists records held in this platform for the scope and period shown. It is not a certificate of compliance, and every gap is shown as a gap.";

/** T-74 — a section with nothing in it. Never left out. */
export const NONE_IN_THIS_PERIOD = "None in this period";

/** T-74, Rule 9.15 — a section the platform doesn't keep, by name. */
export const NOT_HELD_HERE = "Not held here";

/** A record the platform should hold and doesn't — a gap, printed as one (Rule 9.3). */
export const NOT_ON_FILE = "Can't tell — not on file";

/** A damaged or recalled record in no container — no site is on file for it. */
export const NOT_IN_A_CONTAINER = "not in a container";

/** Rule 9.12 — the reading in a pack is the one taken when it was issued, and says so. */
export const READING_TAKEN_AT_ISSUE =
  "This is the reading taken when this pack was issued.";

/** The builder's one failure (`TECHNICAL_SPEC.md` §8.6). */
export const NO_SITE_IN_SCOPE =
  "The scope holds no site, so there is nothing to put in a pack.";

/** Who supplies each kind of missing record. */
export const VOLUME_FIXER =
  "A Handler, a Facility Manager or an Admin records the container's volume.";
export const EMERGENCY_FIXER =
  "A Facility Manager or an Admin records and verifies the number in Settings.";
export const RANKING_FIXER =
  "A Facility Manager or an Admin presses Rank now on Containers.";
export const PAPER_FIXER =
  "The shipment's paper is not on file; a Handler or an Admin issues it from the shipment.";

/** "3 gaps", "no gaps" — the dialog's and the page's summary line. */
export function gapCountWords(gaps: number, notHeld: number): string {
  const gapPart =
    gaps === 0
      ? "No record is missing"
      : gaps === 1
        ? "1 record is missing and shown as a gap"
        : `${String(gaps)} records are missing and shown as gaps`;
  const heldPart =
    notHeld === 0
      ? ""
      : notHeld === 1
        ? "; 1 section is not held here"
        : `; ${String(notHeld)} sections are not held here`;
  return `${gapPart}${heldPart}.`;
}

/**
 * Words a pack must never contain (Rule 9.13; D-20; Rules 1.25, 10.3). The
 * pack's own test reads every printed string against this list.
 */
export const PROHIBITED_PACK_PATTERNS: readonly RegExp[] = [
  /\bpremium/iu,
  /\bcompliant\b/iu,
  /\binsurable\b/iu,
  /\bprobabilit/iu,
  /\blikelihood\b/iu,
  /\bchance\b/iu,
  /\bsafe\b/iu,
  /\bcheaper\b/iu,
];

/** How the dialog marks a section before issuing (Rule 9.12) — "filled or a gap". */
export const EVIDENCE_SECTION_STATUS_LABELS = {
  filled: "Filled",
  gap: "Has a gap",
  none: NONE_IN_THIS_PERIOD,
  not_held: NOT_HELD_HERE,
} as const;
