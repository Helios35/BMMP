import type { RoleCode } from "@/domain/taxonomy/role";

/**
 * Who may issue the mobility documents — Rule 11.20; `TECHNICAL_SPEC.md`
 * §7.3 (`issueSwapRecord`, `makeAirTravelPacket`).
 *
 * **P1, P4 and P6 issue swap records and make air travel packets.** Any
 * member reads, prints and downloads one (Rule 5.27) — that is the document
 * route's, not this map's. P2, P3 and P5 make neither.
 *
 * One map, read by the screen, the Server Action and the adapter, so a button
 * and the refusal behind it can never disagree.
 */

export const MOBILITY_ACTIONS = [
  /** Rule 11.10 — from `/batteries/[id]`. */
  "issue_swap_record",
  /** Rules 11.13–11.18 — from `/catalog/[id]`. */
  "make_air_travel_packet",
] as const;

export type MobilityAction = (typeof MOBILITY_ACTIONS)[number];

const BY_ROLE: Readonly<Partial<Record<RoleCode, readonly MobilityAction[]>>> =
  {
    compliance_handler: [...MOBILITY_ACTIONS],
    mobility_supplier_technician: [...MOBILITY_ACTIONS],
    platform_admin: [...MOBILITY_ACTIONS],
  };

export function mayTakeMobilityAction(
  role: RoleCode,
  action: MobilityAction,
): boolean {
  return BY_ROLE[role]?.includes(action) ?? false;
}

/** The roles that may take an action — for "ask a … to do this" copy. */
export function rolesForMobilityAction(
  action: MobilityAction,
): readonly RoleCode[] {
  return (Object.keys(BY_ROLE) as RoleCode[]).filter((role) =>
    mayTakeMobilityAction(role, action),
  );
}

/** The rule a refusal names (Rule 1.26). */
export const MOBILITY_RULE = "11.20";
