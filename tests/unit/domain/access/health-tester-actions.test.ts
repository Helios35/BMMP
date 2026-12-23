import { describe, expect, it } from "vitest";

import {
  mayFetchTesterReading,
  rolesForFetchingTesterReading,
} from "@/domain/access/health-tester-actions";
import { ROLE_CODES } from "@/domain/taxonomy/role";

/** Rule 11.26 — P1, P4 and P6 may fetch a reading. Nobody else. */
describe("mayFetchTesterReading", () => {
  it("lets P1, P4 and P6 fetch, and refuses P2, P3 and P5", () => {
    expect(ROLE_CODES.filter(mayFetchTesterReading).toSorted()).toEqual([
      "compliance_handler",
      "mobility_supplier_technician",
      "platform_admin",
    ]);
    expect(rolesForFetchingTesterReading().toSorted()).toEqual(
      ROLE_CODES.filter(mayFetchTesterReading).toSorted(),
    );
  });
});
