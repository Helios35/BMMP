import type { RoleCode } from "@/domain/taxonomy/role";

/**
 * Who may fetch a tester reading — Rule 11.26; `TECHNICAL_SPEC.md` §7.3.
 *
 * P1, P4 and P6: the roles that intake a battery and re-assess it. **Every
 * role that can open the battery sees its readings**, so there is no map for
 * reading one.
 *
 * One map, read by the screen, the Server Action and the adapter, so the
 * button and the refusal behind it can never disagree.
 */
const FETCHING_ROLES: readonly RoleCode[] = [
  "compliance_handler",
  "mobility_supplier_technician",
  "platform_admin",
];

export function mayFetchTesterReading(role: RoleCode): boolean {
  return FETCHING_ROLES.includes(role);
}

/** For "ask a … to do this" copy. */
export function rolesForFetchingTesterReading(): readonly RoleCode[] {
  return FETCHING_ROLES;
}
