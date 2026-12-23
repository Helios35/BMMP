import type { RoleCode } from "@/domain/taxonomy/role";

/**
 * Who an alert reaches — T-44's audience column, and Rule 11.7.
 *
 * An alert carries the roles T-44 routes it to (`alert.audience_roles`).
 * **Rule 11.7: where a rule names P1 as someone who is alerted, it includes
 * P4** — so an alert routed to the Compliance Handler also reaches the
 * Mobility Supplier Technician. Decided here, once, at read time: every
 * stored alert, seeded or raised, reads the same way, and the bell, the
 * dashboard and the adapter's audience filter can't disagree.
 *
 * Routing, never permission: what a role may open is still the route map's.
 */

/** The roles whose alerts a role also reads (Rule 11.7). */
const READS_ALERTS_OF: Readonly<
  Partial<Record<RoleCode, readonly RoleCode[]>>
> = {
  mobility_supplier_technician: ["compliance_handler"],
};

export function alertReachesRole(
  audienceRoles: readonly string[],
  role: RoleCode | string,
): boolean {
  if (audienceRoles.includes(role)) return true;
  const also = Object.entries(READS_ALERTS_OF).find(([key]) => key === role);
  return (also?.[1] ?? []).some((other) => audienceRoles.includes(other));
}
