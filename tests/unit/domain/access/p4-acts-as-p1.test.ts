import { describe, expect, it } from "vitest";

import { POLICY_MATRIX, type PolicyAction } from "@/data/mock/policy";
import { alertReachesRole } from "@/domain/access/alert-audience";
import {
  CONTAINER_ACTIONS,
  mayTakeContainerAction,
} from "@/domain/access/container-actions";
import { mayOpenDocumentType } from "@/domain/access/document-access";
import { mayExportList } from "@/domain/access/export";
import {
  FIRE_CODE_ACTIONS,
  mayTakeFireCodeAction,
} from "@/domain/access/fire-code-actions";
import {
  HAZARD_RANKING_ACTIONS,
  mayTakeHazardRankingAction,
} from "@/domain/access/hazard-ranking-actions";
import {
  MOBILITY_ACTIONS,
  mayTakeMobilityAction,
} from "@/domain/access/mobility-actions";
import {
  PHOTO_CHECK_ACTIONS,
  mayTakePhotoCheckAction,
} from "@/domain/access/photo-check-actions";
import {
  PRODUCER_ACTIONS,
  mayTakeProducerAction,
} from "@/domain/access/producer-actions";
import {
  RECALL_ACTIONS,
  mayTakeRecallAction,
} from "@/domain/access/recall-actions";
import { capabilityFor } from "@/domain/access/route-capability";
import { APP_ROUTES } from "@/domain/access/routes";
import { DOCUMENT_TYPES } from "@/domain/taxonomy/document-type";

/**
 * **Rule 11.7 — P4 acts as P1.** Spec §6: "P4 gets P1's answer in every
 * permission test". Every map in `src/domain/access`, and the mock's policy
 * matrix, asked the same question for both roles — the answer is the same,
 * and no permission belongs to P4 alone.
 */

const P1 = "compliance_handler" as const;
const P4 = "mobility_supplier_technician" as const;

describe("Rule 11.7 — P4 gets P1's answer, everywhere", () => {
  it.each(APP_ROUTES)("route %s", (route) => {
    expect(capabilityFor(P4, route)).toBe(capabilityFor(P1, route));
  });

  it("every container action", () => {
    for (const action of CONTAINER_ACTIONS) {
      expect(mayTakeContainerAction(P4, action), action).toBe(
        mayTakeContainerAction(P1, action),
      );
    }
  });

  it("every recall, photo-check, hazard, fire-code and producer action", () => {
    for (const action of RECALL_ACTIONS) {
      expect(mayTakeRecallAction(P4, action)).toBe(
        mayTakeRecallAction(P1, action),
      );
    }
    for (const action of PHOTO_CHECK_ACTIONS) {
      expect(mayTakePhotoCheckAction(P4, action)).toBe(
        mayTakePhotoCheckAction(P1, action),
      );
    }
    for (const action of HAZARD_RANKING_ACTIONS) {
      expect(mayTakeHazardRankingAction(P4, action)).toBe(
        mayTakeHazardRankingAction(P1, action),
      );
    }
    for (const action of FIRE_CODE_ACTIONS) {
      expect(mayTakeFireCodeAction(P4, action)).toBe(
        mayTakeFireCodeAction(P1, action),
      );
    }
    for (const action of PRODUCER_ACTIONS) {
      expect(mayTakeProducerAction(P4, action)).toBe(
        mayTakeProducerAction(P1, action),
      );
    }
  });

  it("every mobility action — both hold them (Rule 11.20)", () => {
    for (const action of MOBILITY_ACTIONS) {
      expect(mayTakeMobilityAction(P4, action)).toBe(true);
      expect(mayTakeMobilityAction(P1, action)).toBe(true);
    }
  });

  it("every document type it may open — filing packets and evidence packs refused to both", () => {
    for (const type of DOCUMENT_TYPES) {
      expect(mayOpenDocumentType(P4, type), type).toBe(
        mayOpenDocumentType(P1, type),
      );
    }
    expect(mayOpenDocumentType(P4, "filing_packet")).toBe(false);
    expect(mayOpenDocumentType(P4, "evidence_pack")).toBe(false);
    expect(mayOpenDocumentType(P4, "swap_record")).toBe(true);
    expect(mayOpenDocumentType(P4, "air_travel_packet")).toBe(true);
  });

  it("every list export", () => {
    for (const list of [
      "/audit",
      "/batteries",
      "/shipments",
      "/review",
    ] as const) {
      expect(mayExportList(P4, list)).toBe(mayExportList(P1, list));
    }
  });

  it("every table and action in the policy matrix (TECH §9.3, §9.5)", () => {
    for (const [table, row] of Object.entries(POLICY_MATRIX)) {
      for (const action of ["select", "insert", "update"] as PolicyAction[]) {
        const allowed = row[action];
        const p1 = allowed === null || allowed.includes(P1);
        const p4 = allowed === null || allowed.includes(P4);
        expect(p4, `${table}.${action}`).toBe(p1);
      }
    }
  });

  it("every alert routed to P1 reaches P4, and no other role gains one", () => {
    expect(alertReachesRole(["compliance_handler"], P4)).toBe(true);
    expect(alertReachesRole(["facility_manager"], P4)).toBe(false);
    expect(alertReachesRole(["compliance_handler"], "auditor")).toBe(false);
    expect(alertReachesRole(["compliance_handler"], P1)).toBe(true);
  });

  it("stays refused the audit log, settings and obligations (brief 15)", () => {
    for (const route of [
      "/audit",
      "/obligations",
      "/settings/organization",
      "/settings/users",
      "/settings/catalog",
    ] as const) {
      expect(capabilityFor(P4, route), route).toBe("none");
    }
  });
});
