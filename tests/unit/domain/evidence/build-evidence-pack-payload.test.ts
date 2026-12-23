import { describe, expect, it } from "vitest";

import { EVIDENCE_SEED } from "@/data/mock/evidence-seed";
import { DOCUMENT_RENDER, MEMBERSHIP } from "@/data/mock/fixtures/ids";
import {
  EVIDENCE_PACK_DOCUMENT_RULE,
  mayOpenDocumentType,
  mayOpenEvidencePack,
} from "@/domain/access/document-access";
import { mayTakeFireCodeAction } from "@/domain/access/fire-code-actions";
import { documentIdentity } from "@/domain/documents/document-identity";
import {
  EVIDENCE_PACK_OPENING,
  NONE_IN_THIS_PERIOD,
  NOT_HELD_HERE,
  PROHIBITED_PACK_PATTERNS,
  buildEvidencePackContent,
  buildEvidencePackPayload,
  evidencePackText,
  readStoredEvidencePack,
  type EvidencePackContent,
  type EvidencePackInputs,
} from "@/domain/evidence";
import type { FireCodeReadingBuild } from "@/domain/fire-code";
import { ruleOutcome } from "@/domain/rules/outcome";
import { EVIDENCE_PACK_SECTIONS } from "@/domain/taxonomy/evidence-pack-section";
import { EVIDENCE_PACK_TEMPLATE } from "@/features/documents/templates/evidence-pack-template";
import type { JsonObject } from "@/types/common";

/**
 * The evidence pack — Rules 9.3, 9.12–9.15; T-74; spec §6's unit tests.
 * Every date is pinned: the pack prints the snapshot's, never the clock's.
 */

const ISSUED_AT = "2026-10-05T16:30:00.000Z";
const ZONE = "America/Los_Angeles";

const READING: FireCodeReadingBuild = {
  ok: true,
  outcome: ruleOutcome({
    result: {
      siteKey: "site-a",
      siteLabel: "1 Test Way",
      takenAt: ISSUED_AT,
      takenOn: "2026-10-05",
      version: {
        jurisdictionRuleId: "rule",
        ruleVersionId: "version",
        ruleKey: "fire_code.lithium_storage",
        versionLabel: "2024-03-15",
        effectiveOn: "2024-03-15",
        citation: "Test Code",
        citationUrl: null,
        jurisdiction: {
          id: "j",
          code: "US-XX",
          name: "Testland",
          level: "state",
        },
        edition: "Test edition",
        adoptedBy: "Test adoption",
      },
      method: "limited_indoor_containers",
      methodLabel: "Limited indoor storage in containers",
      methodCitation: "Test Code § 2",
      share: { configurationVersion: "v", words: "80%" },
      counted: { containerIds: ["c1"], containerCodes: ["C-1"] },
      gaps: {
        containersWithoutVolume: 0,
        batteriesWithoutEnergy: 0,
        containersUnconfirmed: 0,
      },
      limits: [
        {
          key: "site_total",
          scope: "site",
          measure: "volume",
          unit: "cu ft",
          limit: "15",
          citation: "Test Code § 2.1",
          note: null,
          subject: { kind: "site" },
          reading: "20.000000",
          missing: 0,
          state: "over",
        },
      ],
      permit: null,
      noLimitsForMethod: false,
      hasContainerLimit: false,
      notChecked: [{ text: "Sprinklers", citation: "Test Code § 3" }],
      state: "over",
    },
    reasoning: "test",
    ruleVersionsApplied: [
      {
        jurisdictionRuleId: "rule",
        ruleVersionId: "version",
        ruleKey: "fire_code.lithium_storage",
        versionLabel: "2024-03-15",
        citation: "Test Code",
        inputs: {},
        outcome: "over",
      },
    ],
    inputsSnapshot: {},
  }),
};

function inputs(
  overrides: Partial<EvidencePackInputs> = {},
): EvidencePackInputs {
  return {
    organization: {
      id: "org",
      name: "Org",
      legalName: "Org LLC",
      timeZone: ZONE,
    },
    scope: { kind: "all_sites" },
    sites: [
      {
        key: "site-a",
        label: "1 Test Way",
        profile: {
          method: "limited_indoor_containers",
          permit: null,
          recordedAt: "2026-10-01T17:00:00.000Z",
          recordedByName: "Marta",
        },
        reading: READING,
      },
    ],
    period: { startOn: "2026-01-01", endOn: "2026-09-30" },
    issuedAt: ISSUED_AT,
    madeBy: { userId: "u", name: "Marta", email: "marta@example.test" },
    preparedFor: null,
    emergencyContact: {
      phone: "+1-800-555-0100",
      contractRef: null,
      verificationCurrent: true,
      verificationWords: "verified 1 Sept 2026 by Marta",
    },
    alerts: [],
    containers: [
      {
        id: "c1",
        code: "C-1",
        siteKey: "site-a",
        typeLabel: "Light waste — sound",
        status: "open",
        statusLabel: "Open",
        capacityVolumeM3: "0.5",
        clockStatusLabel: "Running",
        isRankable: true,
      },
    ],
    overdueClocks: [],
    damagedAndRecalled: [],
    rankings: [
      {
        containerCode: "C-1",
        siteKey: "site-a",
        bandLabel: "Band 1",
        basisStatement: "Ranked by damage, then recall.",
        computedAt: "2026-09-01T10:00:00.000Z",
      },
    ],
    shipments: [],
    ...overrides,
  };
}

function content(
  overrides: Partial<EvidencePackInputs> = {},
): EvidencePackContent {
  const build = buildEvidencePackContent(inputs(overrides));
  if (!build.ok) throw new Error(build.words);
  return build.outcome.result;
}

describe("every T-74 section, in order (Rule 9.12)", () => {
  it("holds the thirteen sections in T-74's order", () => {
    expect(content().sections.map((section) => section.section)).toEqual([
      ...EVIDENCE_PACK_SECTIONS,
    ]);
  });

  it("prints an empty section as None in this period, and never leaves one out", () => {
    const pack = content();
    const alerts = pack.sections.find(
      (section) => section.section === "quantity_alerts",
    );
    expect(alerts?.status).toBe("none");
    expect(alerts?.lines).toEqual([
      { kind: "none", text: NONE_IN_THIS_PERIOD },
    ]);
    const shipments = pack.sections.find(
      (section) => section.section === "shipments_out",
    );
    expect(shipments?.lines[0]?.kind).toBe("none");
  });

  it("names training, the emergency plan and the inspection log Not held here", () => {
    const notHeld = content().sections.filter(
      (section) => section.status === "not_held",
    );
    expect(notHeld.map((section) => section.section)).toEqual([
      "training",
      "emergency_plan",
      "inspections",
    ]);
    for (const section of notHeld) {
      expect(section.lines).toEqual([
        { kind: "not_held", text: NOT_HELD_HERE },
      ]);
    }
  });

  it("opens with Rule 9.13's sentence", () => {
    expect(content().opening).toBe(EVIDENCE_PACK_OPENING);
  });
});

describe("a gap is a gap (Rule 9.3)", () => {
  it("names a container with no volume, a lapsed verification and a missing ranking as gaps", () => {
    const pack = content({
      containers: [
        {
          id: "c1",
          code: "C-1",
          siteKey: "site-a",
          typeLabel: "Light waste — sound",
          status: "open",
          statusLabel: "Open",
          capacityVolumeM3: null,
          clockStatusLabel: null,
          isRankable: true,
        },
      ],
      emergencyContact: {
        phone: "+1-800-555-0100",
        contractRef: null,
        verificationCurrent: false,
        verificationWords:
          "verified 1 Mar 2025 — the verification lapsed 1 Mar 2026",
      },
      rankings: [],
    });
    const gapped = pack.sections.filter((section) => section.status === "gap");
    expect(gapped.map((section) => section.section)).toEqual([
      "emergency_contact",
      "containers",
      "hazard_ranking",
    ]);
    expect(pack.gaps.records).toBe(3);
  });

  it("prints a site with no reading as a gap that says which input is missing", () => {
    const pack = content({
      sites: [
        {
          key: "site-a",
          label: "1 Test Way",
          profile: null,
          reading: {
            ok: false,
            reason: "no_method",
            words: "No storage method recorded for this site",
            fixer: "A Facility Manager or an Admin records it in Settings.",
            version: READING.ok ? READING.outcome.result.version : null,
          },
        },
      ],
    });
    const reading = pack.sections.find(
      (section) => section.section === "fire_code_reading",
    );
    expect(reading?.status).toBe("gap");
    const profile = pack.sections.find(
      (section) => section.section === "site_profile",
    );
    expect(profile?.status).toBe("gap");
  });

  // D-84 #11 (b3-15) — this test asserted the refusal; the pack now issues
  // and prints the missing rule as a gap. It fails only with no site in scope.
  it("issues where no site in scope has a fire-code rule, printing the missing rule as a gap", () => {
    const build = buildEvidencePackContent(
      inputs({
        sites: [
          {
            key: "site-a",
            label: "1 Test Way",
            profile: null,
            reading: {
              ok: false,
              reason: "no_rule_on_file",
              words: "No fire-code rule on file for this site's jurisdiction",
              fixer: "An Admin adds the fire-code rule for this jurisdiction.",
              version: null,
            },
          },
        ],
      }),
    );
    expect(build.ok).toBe(true);
    if (!build.ok) return;
    // TECHNICAL_SPEC.md §6.3's one exception: the list is empty.
    expect(build.outcome.ruleVersionsApplied).toEqual([]);
    const profile = build.outcome.result.sections.find(
      (section) => section.section === "site_profile",
    );
    expect(profile?.status).toBe("gap");
    expect(
      profile?.lines.some(
        (line) =>
          line.kind === "gap" &&
          line.what === "1 Test Way: fire code in force" &&
          line.why === "No fire-code rule on file for this site's jurisdiction",
      ),
    ).toBe(true);
    const reading = build.outcome.result.sections.find(
      (section) => section.section === "fire_code_reading",
    );
    expect(reading?.status).toBe("gap");
  });

  it("prints every limit with its state and citation, and what isn't checked", () => {
    const reading = content().sections.find(
      (section) => section.section === "fire_code_reading",
    );
    const limit = reading?.lines.find((line) => line.kind === "reading");
    expect(limit).toMatchObject({
      state: "over",
      stateLabel: "Over",
      citation: "Test Code § 2.1",
    });
    const notChecked = reading?.lines.find(
      (line) => line.kind === "not_checked",
    );
    expect(notChecked).toMatchObject({
      text: "Sprinklers — Not checked by the platform",
    });
    expect(
      reading?.lines.some(
        (line) =>
          line.kind === "value" &&
          /taken when this pack was issued/u.test(line.text),
      ),
    ).toBe(true);
  });

  it("keeps only the period's alerts and shipments, and lists each included document once", () => {
    const paper = {
      documentRenderId: "doc-1",
      documentType: "shipping_paper",
      contentHash: "a".repeat(64),
      status: "issued",
    };
    const pack = content({
      alerts: [
        {
          id: "in",
          siteKey: "site-a",
          raisedAt: "2026-05-01T17:00:00.000Z",
          title: "1 Test Way: over a fire-code limit",
          severityLabel: "Critical",
          resolvedAt: null,
          resolutionReason: null,
        },
        {
          id: "out",
          siteKey: "site-a",
          raisedAt: "2026-11-01T17:00:00.000Z",
          title: "later",
          severityLabel: "Critical",
          resolvedAt: null,
          resolutionReason: null,
        },
      ],
      shipments: [
        {
          shipmentNumber: "SH-1",
          shippedAt: "2026-07-30T17:00:00.000Z",
          destinationFacilityName: "Recovery",
          papers: [paper],
        },
        {
          shipmentNumber: "SH-2",
          shippedAt: "2026-12-01T17:00:00.000Z",
          destinationFacilityName: "Recovery",
          papers: [{ ...paper, documentRenderId: "doc-2" }],
        },
      ],
      damagedAndRecalled: [
        {
          id: "r1",
          recordNumber: "BR-1",
          isInContainer: true,
          ddrFlagLabels: ["Damaged"],
          flaggedAt: "2026-04-01T17:00:00.000Z",
          recall: null,
          ddrPackets: [
            { ...paper, documentRenderId: "doc-1", documentType: "ddr_packet" },
          ],
        },
      ],
    });
    const alerts = pack.sections.find(
      (section) => section.section === "quantity_alerts",
    );
    expect(alerts?.lines).toHaveLength(1);
    const shipments = pack.sections.find(
      (section) => section.section === "shipments_out",
    );
    expect(shipments?.lines).toHaveLength(1);
    expect(
      pack.manifest.documents.map((document) => document.documentRenderId),
    ).toEqual(["doc-1"]);
  });

  it("names a held container a ranking run hasn't reached, and not an empty one", () => {
    const base = inputs().containers[0];
    if (base === undefined) throw new Error("no container");
    const pack = content({
      containers: [
        base,
        { ...base, id: "c2", code: "C-2", isRankable: true },
        { ...base, id: "c3", code: "C-3", isRankable: false },
      ],
    });
    const lines =
      pack.sections.find((section) => section.section === "hazard_ranking")
        ?.lines ?? [];
    expect(lines.map((line) => line.kind)).toEqual(["value", "gap"]);
    expect(JSON.stringify(lines[1])).toContain("C-2");
    expect(JSON.stringify(lines)).not.toContain("C-3");
  });

  it("counts a voided paper or packet as none, and still lists it as voided", () => {
    const voided = {
      documentRenderId: "doc-void",
      documentType: "shipping_paper",
      contentHash: "b".repeat(64),
      status: "voided",
    };
    const pack = content({
      shipments: [
        {
          shipmentNumber: "SH-1",
          shippedAt: "2026-07-30T17:00:00.000Z",
          destinationFacilityName: "Recovery",
          papers: [voided],
        },
      ],
      damagedAndRecalled: [
        {
          id: "r1",
          recordNumber: "BR-1",
          isInContainer: false,
          ddrFlagLabels: ["Damaged"],
          flaggedAt: "2026-04-01T17:00:00.000Z",
          recall: null,
          ddrPackets: [{ ...voided, documentType: "ddr_packet" }],
        },
      ],
    });
    const shipped = pack.sections.find(
      (section) => section.section === "shipments_out",
    );
    expect(shipped?.status).toBe("gap");
    const damaged = JSON.stringify(
      pack.sections.find(
        (section) => section.section === "damaged_and_recalled",
      )?.lines,
    );
    expect(damaged).toContain("no DDR packet issued for it yet");
    expect(damaged).toContain("voided");
    expect(damaged).toContain("not in a container");
  });

  it("lists in the manifest only what a section names", () => {
    const packet = {
      documentRenderId: "doc-late",
      documentType: "ddr_packet",
      contentHash: "c".repeat(64),
      status: "issued",
    };
    const pack = content({
      damagedAndRecalled: [
        {
          id: "r1",
          recordNumber: "BR-1",
          isInContainer: true,
          ddrFlagLabels: ["Damaged"],
          // Flagged after the period ended: no section lists it.
          flaggedAt: "2026-10-02T17:00:00.000Z",
          recall: null,
          ddrPackets: [packet],
        },
      ],
    });
    expect(pack.manifest.documents).toEqual([]);
    expect(evidencePackText(pack)).not.toContain("BR-1");
  });

  it("fails only when the scope holds no site", () => {
    const build = buildEvidencePackContent(inputs({ sites: [] }));
    expect(build.ok).toBe(false);
    if (!build.ok) expect(build.reason).toBe("no_site");
  });
});

describe("what a pack never says (Rule 9.13)", () => {
  it("never says premium, compliant, insurable, probability, likelihood or chance — nor safe or cheaper", () => {
    for (const pack of [
      content(),
      EVIDENCE_SEED.documentRender
        .inputSnapshot as unknown as EvidencePackContent,
    ]) {
      for (const text of evidencePackText(pack)) {
        for (const pattern of PROHIBITED_PACK_PATTERNS) {
          expect(text, `${pattern.source} in "${text}"`).not.toMatch(pattern);
        }
      }
    }
    for (const word of [
      "premium",
      "compliant",
      "insurable",
      "probability",
      "likelihood",
      "chance",
    ]) {
      expect(
        PROHIBITED_PACK_PATTERNS.some((pattern) => pattern.test(word)),
      ).toBe(true);
    }
  });
});

describe("the render payload", () => {
  const identity = documentIdentity({
    documentRenderId: "render",
    documentType: "evidence_pack",
    status: "issued",
    templateKey: EVIDENCE_PACK_TEMPLATE.templateKey,
    templateVersion: EVIDENCE_PACK_TEMPLATE.templateVersion,
    renderedAt: ISSUED_AT,
    timeZone: ZONE,
    producer: "test",
    draftNotice: "",
  });

  it("refuses a pack whose sections are out of order or whose opening is not Rule 9.13's", () => {
    const build = buildEvidencePackContent(inputs());
    if (!build.ok) throw new Error(build.words);
    const shuffled = ruleOutcome({
      ...build.outcome,
      result: {
        ...build.outcome.result,
        opening: "Something else",
        sections: [...build.outcome.result.sections].reverse(),
      },
    });
    const payload = buildEvidencePackPayload({
      content: shuffled,
      document: identity,
    });
    expect(payload.ok).toBe(false);
    if (!payload.ok) expect(payload.missing).toEqual(["opening", "sections"]);
  });

  it("stamps the render's identity, and reads back from its snapshot", () => {
    const build = buildEvidencePackContent(inputs());
    if (!build.ok) throw new Error(build.words);
    const payload = buildEvidencePackPayload({
      content: build.outcome,
      document: identity,
    });
    expect(payload.ok).toBe(true);
    if (!payload.ok) return;
    const stored = readStoredEvidencePack(
      payload.outcome.result as unknown as JsonObject,
    );
    expect(stored?.sections.map((section) => section.section)).toEqual([
      ...EVIDENCE_PACK_SECTIONS,
    ]);
    expect(stored?.opening).toBe(EVIDENCE_PACK_OPENING);
  });

  it("is the same snapshot for the same inputs — every date on the page comes from it", () => {
    const first = buildEvidencePackContent(inputs());
    const second = buildEvidencePackContent(inputs());
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});

describe("the seeded pack (spec §6)", () => {
  it("is Cascade's, all sites, Jan–Sep 2026, issued 5 Oct by Marta for Sam's grant", () => {
    const pack = EVIDENCE_SEED.pack;
    expect(pack.siteKey).toBeNull();
    expect([pack.periodStartOn, pack.periodEndOn]).toEqual([
      "2026-01-01",
      "2026-09-30",
    ]);
    expect(pack.preparedForMembershipId).toBe(MEMBERSHIP.samCascade);
    expect(pack.status).toBe("issued");
    expect(EVIDENCE_SEED.documentRender.id).toBe(
      DOCUMENT_RENDER.cascadeEvidencePack,
    );
    expect(EVIDENCE_SEED.documentRender.evidencePackId).toBe(pack.id);
    expect(EVIDENCE_SEED.auditEvents.map((event) => event.eventType)).toEqual([
      "site_fire_profile.changed",
      "evidence_pack.issued",
    ]);
  });

  it("names the template the documents engine renders packs with", () => {
    expect(EVIDENCE_SEED.documentRender.templateKey).toBe(
      EVIDENCE_PACK_TEMPLATE.templateKey,
    );
    expect(EVIDENCE_SEED.documentRender.templateVersion).toBe(
      EVIDENCE_PACK_TEMPLATE.templateVersion,
    );
  });

  it("reads Tumwater as Permit on file, and names the three sections not held here", () => {
    const stored = readStoredEvidencePack(
      EVIDENCE_SEED.documentRender.inputSnapshot,
    );
    const reading = stored?.sections.find(
      (section) => section.section === "fire_code_reading",
    );
    expect(
      reading?.lines.some(
        (line) => line.kind === "reading" && line.state === "permit_on_file",
      ),
    ).toBe(true);
    expect(
      stored?.sections
        .filter((section) => section.status === "not_held")
        .map((section) => section.section),
    ).toEqual(["training", "emergency_plan", "inspections"]);
  });
});

describe("who (Rule 9.14)", () => {
  it("lets P2 and P6 make packs, and nobody else", () => {
    expect(mayTakeFireCodeAction("facility_manager", "make_packs")).toBe(true);
    expect(mayTakeFireCodeAction("platform_admin", "make_packs")).toBe(true);
    for (const role of [
      "compliance_handler",
      "producer_compliance_officer",
      "mobility_supplier_technician",
      "auditor",
    ] as const) {
      expect(mayTakeFireCodeAction(role, "make_packs")).toBe(false);
      expect(mayTakeFireCodeAction(role, "record_profile")).toBe(false);
    }
  });

  it("refuses a pack to P1, P3 and P4, and to a P5 whose grant it doesn't name", () => {
    expect(EVIDENCE_PACK_DOCUMENT_RULE).toBe("9.14");
    for (const role of [
      "compliance_handler",
      "producer_compliance_officer",
      "mobility_supplier_technician",
    ] as const) {
      expect(mayOpenDocumentType(role, "evidence_pack")).toBe(false);
    }
    expect(
      mayOpenEvidencePack({
        role: "auditor",
        readerMembershipId: "m-sam",
        preparedForMembershipId: "m-sam",
      }),
    ).toBe(true);
    expect(
      mayOpenEvidencePack({
        role: "auditor",
        readerMembershipId: "m-lee",
        preparedForMembershipId: "m-sam",
      }),
    ).toBe(false);
    expect(
      mayOpenEvidencePack({
        role: "auditor",
        readerMembershipId: "m-sam",
        preparedForMembershipId: null,
      }),
    ).toBe(false);
    expect(
      mayOpenEvidencePack({
        role: "facility_manager",
        readerMembershipId: "m",
        preparedForMembershipId: null,
      }),
    ).toBe(true);
  });
});
