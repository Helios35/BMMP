import type { IsoTimestamp, TenantScoped, Uuid } from "./common";

/**
 * One battery-health tester, registered by P6 to the one organization that
 * uses it — Rule 11.23. Where the table lives is argued for unit 17; no screen
 * writes one yet.
 */
export interface HealthTesterRegistration extends TenantScoped {
  readonly id: Uuid;
  /** The adapter's code for the maker, as it stamps every reading. */
  readonly vendorCode: string;
  /** The maker's name as a person reads it. */
  readonly makerName: string;
  readonly instrumentSerial: string;
  readonly registeredAt: IsoTimestamp;
  readonly registeredBy: Uuid;
}
