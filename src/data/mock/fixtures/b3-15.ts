import type { CatalogEntry } from "@/types/catalog";
import type { JsonObject } from "@/types/common";
import type { JurisdictionRule, RuleVersion } from "@/types/rules-as-data";
import type { Membership, User } from "@/types/tenancy";

import * as ID from "./ids";

/**
 * The rows `b3-15-mobility` adds — **added, never edited** (STATE §7.1).
 *
 * **The transport rules are rule data**, standing in for the reference-data
 * migrations unit 17 writes (`ERD.md` §4). Every limit, mark, condition,
 * shipping name and citation below is transcribed from
 * `SPEC_mobility_2026-12-23.md` Appendix D, read 23 Dec 2026 from the
 * sources it names; a value Appendix D marks ⚑ is checked against the
 * official text again in unit 20, and each version says which in its
 * `sourceDocumentRef`. **No code reads a limit from anywhere but these rows**
 * (Rules 1.23, 11.4).
 *
 * - `transport.identifiers` 2026.1 (D.4) — UN2800 for sealed lead-acid,
 *   **published**. It is rule data, never a T-17 value (D-20 RN-6).
 * - `transport.air_travel_mobility` 2024-05-10 (D.1) **published**, and the
 *   HM-215S proposal (D.2) **draft** — it never resolves until a final rule is
 *   published (T-42).
 * - `transport.work_vehicle` 2026-09-03 (D.3), **published**.
 * - A lead-acid family for `transport.ddr_packaging` (D.4), **draft**:
 *   publishing it lets leaking lead-acid depart, which needs its own decision
 *   (D-71, D-85 #4). Its payload is `transport.ddr_packaging.v3` — each family
 *   carries its own packaging — which no reader reads yet, so publishing it
 *   by mistake would refuse the rule rather than apply it.
 * - Appendix D.5's nine catalog entries. **The makers are fictional**: no
 *   company named "Larkfell Mobility" was found (searched 23 Dec 2026), and
 *   "Ridgeline Mobility" is the fixtures' own. Weights are typical, not from a
 *   datasheet, so each entry's source is `platform_curated`.
 * - Lena, P4 at Olympic, the zero-record organization with no terms accepted.
 * - The specifications of Omar's seeded swap record and air travel packet,
 *   both at Cascade and both dated after the seeded evidence pack (5 Oct
 *   2026); `../mobility-seed.ts` builds them with the real domain.
 */

const SPEC_READ = "2026-12-23T00:00:00.000Z";

const LITHIUM_ION = [
  "li_nmc",
  "li_nca",
  "li_lfp",
  "li_lco",
  "li_lmo",
  "li_lto",
  "li_ion_unspecified",
];

const line = (text: string, citation: string): JsonObject => ({
  text,
  citation,
});

const air = (
  text: string,
  citation: string,
  by: "traveller" | "airline",
): JsonObject => ({ text, citation, by });

// --- D.4 transport.identifiers -------------------------------------------------------------------

const IDENTIFIERS_PAYLOAD: JsonObject = {
  identifiers: [
    {
      value: "un2800",
      label: "UN2800",
      chemistries: ["lead_acid_sealed"],
      properShippingName: "Batteries, wet, non-spillable, electric storage",
      hazardClass: "8",
      packingGroup: "not_applicable",
      citation: "49 CFR 172.101",
    },
  ],
};

// --- D.1 transport.air_travel_mobility -----------------------------------------------------------

const A17 = "49 CFR 175.10(a)(17)";
const A15 = "49 CFR 175.10(a)(15)";

const AIR_TRAVEL_PAYLOAD: JsonObject = {
  families: [
    {
      key: "lithium_ion",
      label: "Lithium ion batteries",
      chemistries: LITHIUM_ION,
      requiresTestSummary: true,
      testSummaryCitation: `${A17}(i); 49 CFR 173.185(a)`,
      requiresNonSpillableMark: false,
      nonSpillableDefinition: null,
      nonSpillableCitation: null,
      installed: {
        energyLimitWh: null,
        energyLimitCitation: `${A17}(ii)–(iv)`,
        conditions: [
          air("The battery has no obvious defects.", `${A17}(ii)`, "airline"),
          air(
            "The battery terminals are protected from short circuits.",
            `${A17}(ii)`,
            "airline",
          ),
          air(
            "The device protects the battery from damage and holds it securely.",
            `${A17}(ii)`,
            "airline",
          ),
          air("The electrical circuits are isolated.", `${A17}(ii)`, "airline"),
        ],
      },
      removed: {
        when: "The device doesn't protect the battery, so it comes out.",
        whenCitation: `${A17}(v)`,
        where: "cabin",
        energyLimitWh: "300",
        energyLimitCitation: `${A17}(v)(D)`,
        packageMark: null,
        packageMarkCitation: null,
        conditions: [
          air(
            "Take the battery out by the owner's or the maker's instructions.",
            `${A17}(v)(A)–(C)`,
            "traveller",
          ),
          air(
            "The battery travels in the cabin only.",
            `${A17}(v)(A)–(C)`,
            "traveller",
          ),
          air(
            "Protect the battery terminals from short circuits.",
            `${A17}(v)(A)–(C)`,
            "traveller",
          ),
        ],
      },
      spares: [
        { maxCount: 1, maxEnergyWh: "300" },
        { maxCount: 2, maxEnergyWh: "160" },
      ],
      sparesCitation: `${A17}(v)(E)`,
      citation: A17,
    },
    {
      key: "lead_acid_non_spillable",
      label: "Non-spillable wet batteries",
      chemistries: ["lead_acid_sealed"],
      requiresTestSummary: false,
      testSummaryCitation: null,
      requiresNonSpillableMark: true,
      nonSpillableDefinition:
        "No free liquid at 55 °C, and none flows from a cracked case.",
      nonSpillableCitation: `${A15}(i); 49 CFR 173.159a(d)(1)`,
      installed: {
        energyLimitWh: null,
        energyLimitCitation: A15,
        conditions: [
          air(
            "The battery has no obvious defects.",
            `${A15}(iii)–(v)(A)`,
            "airline",
          ),
          air(
            "The battery is disconnected with its terminals protected, unless the device's design prevents it turning on.",
            `${A15}(iii)–(v)(A)`,
            "airline",
          ),
          air(
            "The battery is protected and securely attached to the device.",
            `${A15}(iii)–(v)(A)`,
            "airline",
          ),
        ],
      },
      removed: {
        when: "The device doesn't protect the battery, so it comes out.",
        whenCitation: `${A15}(v)`,
        where: "checked",
        energyLimitWh: null,
        energyLimitCitation: A15,
        packageMark: "NONSPILLABLE BATTERY",
        packageMarkCitation: `${A15}(v)(B)`,
        conditions: [
          air(
            "Only qualified airline staff take the battery out.",
            `${A15}(iii)`,
            "airline",
          ),
          air(
            "The battery is packed in strong, rigid packaging, unless it is fully enclosed in a marked rigid housing.",
            `${A15}(v)(B)`,
            "airline",
          ),
        ],
      },
      spares: [{ maxCount: 1, maxEnergyWh: null }],
      sparesCitation: `${A15}(vii)`,
      citation: A15,
    },
  ],
  airlineExpectations: [
    air(
      "The airline may ask for up to 48 hours' notice for an electric wheelchair on an aircraft with fewer than 60 seats, or for time to supply battery packaging.",
      "14 CFR 382.27(c)(4), (5)",
      "airline",
    ),
    air(
      "The airline may ask you to check in an hour early.",
      "14 CFR 382.127(b)",
      "airline",
    ),
    air(
      "If the battery must come off, the airline supplies the packaging and packs it, on request.",
      "14 CFR 382.127(d)",
      "airline",
    ),
  ],
  airlineNotes: [
    {
      text: "With more than 300 Wh installed, the airline considers extra protection, such as a fire-resistant container or a lower charge.",
      source: "IATA mobility aid guidance, 2026",
      from: "2026-01-01",
      families: ["lithium_ion"],
    },
    {
      text: "Some airlines require the battery to be removed. Removed batteries are limited to 300 Wh in total.",
      source: "IATA mobility aid guidance, 2026",
      from: "2026-01-01",
      families: ["lithium_ion"],
    },
    {
      text: "Extra airline requirements apply over 300 Wh installed. Spares are limited to 300 Wh per device. Airline approval is needed.",
      source: "IATA rules, 68th edition, summary of changes",
      from: "2027-01-01",
      families: ["lithium_ion"],
    },
  ],
  citation: "49 CFR 175.10(a)(15), (a)(17)",
  citationUrl: "https://www.ecfr.gov/current/title-49/section-175.10",
};

// --- D.3 transport.work_vehicle --------------------------------------------------------------------

const WORK_VEHICLE_PAYLOAD: JsonObject = {
  families: [
    {
      key: "lithium_ion",
      label: "Lithium ion batteries",
      chemistries: LITHIUM_ION,
      maxMassKg: "30",
      maxMassCitation: "49 CFR 173.6(a)(7)(iii)",
      requiresTestSummary: true,
      testSummaryCitation: "49 CFR 173.6(a)(7)(iii)",
      conditions: [
        line(
          "No more than 500 kg of lithium batteries in the vehicle.",
          "49 CFR 173.6(a)(7)(iii)",
        ),
        line(
          "A package over 30 kg net carries the Class 9 label and the UN number.",
          "49 CFR 173.6(c)(4)",
        ),
      ],
      // D.3: "If damaged or leaking — Not addressed: Can't tell." Rule 11.11.
      whenDamaged: null,
    },
    {
      key: "lead_acid_non_spillable",
      label: "Sealed lead-acid batteries",
      chemistries: ["lead_acid_sealed"],
      maxMassKg: "30",
      maxMassCitation: "49 CFR 173.6(a)(1)(ii), (a)(7)(i)",
      requiresTestSummary: false,
      testSummaryCitation: null,
      conditions: [
        line(
          "The package, packaging included, weighs no more than 30 kg.",
          "49 CFR 173.6(a)(1)(ii), (a)(7)(i)",
        ),
        line(
          "No more than 200 kg of all such materials in the vehicle, lithium batteries not counted.",
          "49 CFR 173.6(d)",
        ),
      ],
      whenDamaged: {
        citation: "49 CFR 173.159(k), (e)",
        conditions: [
          line(
            "The battery is drained; or in a leakproof inner package with absorbent inside a leakproof outer one; or in salvage packaging.",
            "49 CFR 173.159(k)(1)",
          ),
          line(
            "No other hazardous material is in the vehicle.",
            "49 CFR 173.159(e)(1)",
          ),
          line(
            "The battery is braced against damage and short circuits, with everything else secured away from it.",
            "49 CFR 173.159(e)(2), (3)",
          ),
          line(
            "Nothing from another shipper is aboard, except when consolidating batteries for recycling.",
            "49 CFR 173.159(e)(4)",
          ),
        ],
      },
    },
  ],
  excludesFullHazardous: true,
  excludesFullHazardousCitation: "49 CFR 171.8; 49 CFR 173.6(a)(5)",
  conditions: [
    line(
      "The vehicle belongs to a business whose main work isn't transport, and the trip supports that work.",
      "49 CFR 171.8",
    ),
    line(
      "The terminals can't short, and the pack can't shift or be damaged.",
      "49 CFR 173.6(b)(6)",
    ),
    line(
      "The package is marked with a common name or the proper shipping name.",
      "49 CFR 173.6(c)(1)",
    ),
    line(
      "The driver knows the pack is aboard and knows these conditions.",
      "49 CFR 173.6(c)(5)",
    ),
  ],
  citation: '49 CFR 173.6; 49 CFR 171.8 "Material of trade"',
  citationUrl: "https://www.ecfr.gov/current/title-49/section-173.6",
};

// --- D.4 (draft) a lead-acid family for transport.ddr_packaging ----------------------------------

const LITHIUM_DDR_PACKAGING = [
  {
    item: "Inner packaging",
    requirement:
      "Each battery in its own non-metallic inner packaging that completely encloses it",
    citation: "49 CFR 173.185(f)(1)",
  },
  {
    item: "Cushioning",
    requirement:
      "The inner packaging is surrounded by cushioning that is non-combustible and non-conductive",
    citation: "49 CFR 173.185(f)(2)",
  },
  {
    item: "Per package",
    requirement:
      "One battery per inner packaging, one inner packaging per outer packaging",
    citation: "49 CFR 173.185(f); PHMSA DDR brochure (Mar 2023)",
  },
  {
    item: "Outer packaging",
    requirement: "Outer packaging meeting 49 CFR 173.185(f)(3)",
    citation: "49 CFR 173.185(f)(3)",
  },
];

const DDR_LEAD_ACID_DRAFT_PAYLOAD: JsonObject = {
  families: [
    {
      familyKey: "lithium_ion",
      chemistries: LITHIUM_ION,
      markingText: "Damaged/defective lithium ion battery",
      packaging: LITHIUM_DDR_PACKAGING,
    },
    {
      familyKey: "lithium_metal",
      chemistries: ["lithium_metal"],
      markingText: "Damaged/defective lithium metal battery",
      packaging: LITHIUM_DDR_PACKAGING,
    },
    {
      familyKey: "lead_acid_sealed",
      chemistries: ["lead_acid_sealed"],
      // 173.159(k) states no marking text; none is invented.
      markingText: null,
      packaging: [
        {
          item: "Damaged or leaking",
          requirement:
            "Drained; or in a leakproof inner package with absorbent inside a leakproof outer one; or in salvage packaging",
          citation: "49 CFR 173.159(k)(1)",
        },
      ],
    },
  ],
  packingLevel: {
    text: "Packing Group I performance level",
    citation: "49 CFR 173.185(f)(3)",
  },
  marking: {
    citation: "49 CFR 173.185(f)(4)",
    minimumHeight: "12 mm (0.47 in)",
    minimumHeightCitation: "49 CFR 173.185(f)(4)",
  },
  air: { requirement: "Forbidden", citation: "49 CFR 173.185(f)" },
};

// --- rules and versions ----------------------------------------------------------------------------

function federalRule(
  id: string,
  ruleKey: string,
  title: string,
  description: string,
): JurisdictionRule {
  return {
    id,
    jurisdictionId: ID.JURISDICTION.federal,
    ruleKey,
    domain: "transport",
    title,
    description,
    appliesToApplicationClasses: null,
    isActive: true,
    createdAt: SPEC_READ,
    updatedAt: SPEC_READ,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  };
}

export const jurisdictionRules: readonly JurisdictionRule[] = [
  federalRule(
    ID.JURISDICTION_RULE.federalTransportIdentifiers,
    "transport.identifiers",
    "Shipping identifiers outside T-17",
    "Identification numbers a catalog entry may carry beyond T-17's lithium list, with each one's proper shipping name, class, packing group and citation (D-85 #4).",
  ),
  federalRule(
    ID.JURISDICTION_RULE.federalAirTravelMobility,
    "transport.air_travel_mobility",
    "Air travel with a personal mobility device",
    "What a person flying with their own wheelchair or scooter may do with its battery, by chemistry family: energy limits, marks, spares and what the airline checks (Rules 11.13–11.19).",
  ),
  federalRule(
    ID.JURISDICTION_RULE.federalWorkVehicle,
    "transport.work_vehicle",
    "Carrying a pack in a work vehicle",
    "Whether one pack fits the exception for materials carried in a work vehicle, by chemistry family, and the conditions a person checks (Rule 11.11).",
  ),
];

function version(input: {
  readonly id: string;
  readonly ruleId: string;
  readonly versionLabel: string;
  readonly effectiveOn: string;
  readonly citation: string;
  readonly citationUrl: string | null;
  readonly sourceDocumentRef: string;
  readonly payload: JsonObject;
  readonly payloadSchemaKey: string;
  readonly supersedes: string | null;
  readonly draft: boolean;
}): RuleVersion {
  return {
    id: input.id,
    jurisdictionRuleId: input.ruleId,
    versionLabel: input.versionLabel,
    effectiveOn: input.effectiveOn,
    expiresOn: null,
    citation: input.citation,
    citationUrl: input.citationUrl,
    sourceDocumentRef: input.sourceDocumentRef,
    payload: input.payload,
    payloadSchemaKey: input.payloadSchemaKey,
    supersedesRuleVersionId: input.supersedes,
    status: input.draft ? "draft" : "active",
    publishedAt: input.draft ? null : SPEC_READ,
    publishedBy: input.draft ? null : ID.USER.platformAdmin,
    createdAt: SPEC_READ,
    createdBy: ID.USER.platformAdmin,
  };
}

export const ruleVersions: readonly RuleVersion[] = [
  version({
    id: ID.RULE_VERSION.transportIdentifiers2026,
    ruleId: ID.JURISDICTION_RULE.federalTransportIdentifiers,
    versionLabel: "2026.1",
    effectiveOn: "2026-01-01",
    citation: "49 CFR 172.101",
    citationUrl: "https://www.ecfr.gov/current/title-49/section-172.101",
    sourceDocumentRef:
      "SPEC_mobility_2026-12-23.md Appendix D.4, read 23 Dec 2026 from ecfr.gov, 49 CFR 172.101. Dated to the start of the year the list was read.",
    payload: IDENTIFIERS_PAYLOAD,
    payloadSchemaKey: "transport.identifiers.v1",
    supersedes: null,
    draft: false,
  }),
  version({
    id: ID.RULE_VERSION.airTravelMobility2024,
    ruleId: ID.JURISDICTION_RULE.federalAirTravelMobility,
    versionLabel: "2024-05-10",
    effectiveOn: "2024-05-10",
    citation: "49 CFR 175.10(a)(15), (a)(17)",
    citationUrl: "https://www.ecfr.gov/current/title-49/section-175.10",
    sourceDocumentRef:
      "SPEC_mobility_2026-12-23.md Appendix D.1, read 23 Dec 2026 from ecfr.gov (49 CFR 175.10; 14 CFR 382.27, 382.127) and FAA PackSafe. ⚑ To check against the official text in unit 20: the effective date, and whether the spares in (a)(17)(v)(E) also apply when the lithium battery stays installed. Airline notes are IATA's, not law.",
    payload: AIR_TRAVEL_PAYLOAD,
    payloadSchemaKey: "transport.air_travel_mobility.v1",
    supersedes: null,
    draft: false,
  }),
  version({
    id: ID.RULE_VERSION.airTravelMobilityHm215sDraft,
    ruleId: ID.JURISDICTION_RULE.federalAirTravelMobility,
    versionLabel: "HM-215S-proposed",
    // A proposal has no effective date; the proposal's publication date
    // stands in, and a draft never resolves (T-42).
    effectiveOn: "2026-10-27",
    citation: "Proposed rule HM-215S, 91 FR 67720 (27 October 2026)",
    citationUrl:
      "https://www.federalregister.gov/documents/full_text/html/2026/10/27/2026-21922.html",
    sourceDocumentRef:
      "SPEC_mobility_2026-12-23.md Appendix D.2. Rewords 175.10(a)(17)(v)–(vi) and keeps the 300 and 160 Wh limits. Comments close 28 December 2026. ⚑ Stays a draft until a final rule is published; publish then, with the final rule's wording and date.",
    payload: AIR_TRAVEL_PAYLOAD,
    payloadSchemaKey: "transport.air_travel_mobility.v1",
    supersedes: ID.RULE_VERSION.airTravelMobility2024,
    draft: true,
  }),
  version({
    id: ID.RULE_VERSION.workVehicle2026,
    ruleId: ID.JURISDICTION_RULE.federalWorkVehicle,
    versionLabel: "2026-09-03",
    effectiveOn: "2026-09-03",
    citation:
      '49 CFR 173.6; 49 CFR 171.8 "Material of trade"; last amended by 91 FR 49345 (§ 173.6 at 49349), effective 2026-09-03',
    citationUrl: "https://www.ecfr.gov/current/title-49/section-173.6",
    sourceDocumentRef:
      "SPEC_mobility_2026-12-23.md Appendix D.3, read 23 Dec 2026 from ecfr.gov and the HM-268C final rule, 91 FR 49345. ⚑ To check in unit 20: 173.159(k) and (e) for a damaged sealed battery carried by a technician; whether any federal guidance addresses damaged lithium batteries under 173.6.",
    payload: WORK_VEHICLE_PAYLOAD,
    payloadSchemaKey: "transport.work_vehicle.v1",
    supersedes: null,
    draft: false,
  }),
  version({
    id: ID.RULE_VERSION.ddrPackagingLeadAcidDraft,
    ruleId: ID.JURISDICTION_RULE.federalDdrPackaging,
    versionLabel: "2026.3-draft",
    effectiveOn: "2026-12-23",
    citation: "49 CFR 173.185(f); 49 CFR 173.159(k)",
    citationUrl: null,
    sourceDocumentRef:
      "SPEC_mobility_2026-12-23.md Appendix D.4, draft only. ⚑ Publishing it lets leaking lead-acid depart, so it needs its own decision (D-71, D-85 #4); unit 20 checks 173.159(k), and whether UN2800 or UN2794 applies once a battery leaks. Schema v3 carries packaging per family; no reader reads v3 yet.",
    payload: DDR_LEAD_ACID_DRAFT_PAYLOAD,
    payloadSchemaKey: "transport.ddr_packaging.v3",
    supersedes: ID.RULE_VERSION.federalDdrPackaging2026v2,
    draft: true,
  }),
];

// --- D.5 the mobility catalog ----------------------------------------------------------------------

function entry(input: {
  readonly id: string;
  readonly maker: "Ridgeline Mobility" | "Larkfell Mobility";
  readonly partNumber: string;
  readonly chemistry: CatalogEntry["chemistry"];
  readonly volts: string;
  readonly ampHours: string;
  readonly wattHours: string;
  readonly kg: string;
  readonly removability: CatalogEntry["removability"];
  /** The UN 38.3 test summary reference — `null` is "not on file" (Rule 11.12). */
  readonly testSummary: string | null;
}): CatalogEntry {
  const leadAcid = input.chemistry === "lead_acid_sealed";
  const model = input.partNumber.replace(/-(AGM|GEL|LI|LFP)$/u, "");
  return {
    id: input.id,
    organizationId: null,
    manufacturerName: input.maker,
    brandName: input.maker.replace(" Mobility", ""),
    modelName: model,
    partNumber: input.partNumber,
    partNumberNormalized: input.partNumber.replace(/[^A-Za-z0-9]/gu, ""),
    gtin: null,
    applicationClass: "small_mobility",
    removability: input.removability,
    chemistry: input.chemistry,
    cellFormFactor: leadAcid ? "not_applicable" : null,
    nominalVoltageV: input.volts,
    ratedCapacityAh: input.ampHours,
    ratedEnergyWh: input.wattHours,
    massKg: input.kg,
    // Lead-acid entries use D.4's UN2800; lithium entries UN3480 (D.5).
    unIdentifier: leadAcid ? "un2800" : "un3480",
    properShippingName: leadAcid
      ? "Batteries, wet, non-spillable, electric storage"
      : "Lithium ion batteries",
    hazardClass: leadAcid ? "8" : "9",
    packingGroup: "not_applicable",
    un383SummaryUrl: input.testSummary,
    labelTextPatterns: { model: [model, model.replace(/-/gu, "")] },
    dateCodeFormatKey: null,
    sourceType: "platform_curated",
    sourceUrl: null,
    status: "published",
    verifiedBy: ID.USER.platformAdmin,
    verifiedAt: SPEC_READ,
    createdAt: SPEC_READ,
    updatedAt: SPEC_READ,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  };
}

const testSummary = (partNumber: string): string =>
  `https://larkfell-mobility.example/un38-3/${partNumber}.pdf`;

export const catalogEntries: readonly CatalogEntry[] = [
  entry({
    id: ID.CATALOG.rm12v12Agm,
    maker: "Ridgeline Mobility",
    partNumber: "RM-12V12-AGM",
    chemistry: "lead_acid_sealed",
    volts: "12.000",
    ampHours: "12.000",
    wattHours: "144.000",
    kg: "3.800",
    removability: "tool_removable",
    testSummary: null,
  }),
  entry({
    id: ID.CATALOG.rm12v35Agm,
    maker: "Ridgeline Mobility",
    partNumber: "RM-12V35-AGM",
    chemistry: "lead_acid_sealed",
    volts: "12.000",
    ampHours: "35.000",
    wattHours: "420.000",
    kg: "10.400",
    removability: "tool_removable",
    testSummary: null,
  }),
  entry({
    id: ID.CATALOG.rm12v55Gel,
    maker: "Ridgeline Mobility",
    partNumber: "RM-12V55-GEL",
    chemistry: "lead_acid_sealed",
    volts: "12.000",
    ampHours: "55.000",
    wattHours: "660.000",
    kg: "17.300",
    removability: "tool_removable",
    testSummary: null,
  }),
  entry({
    id: ID.CATALOG.rm12v75Gel,
    maker: "Ridgeline Mobility",
    partNumber: "RM-12V75-GEL",
    chemistry: "lead_acid_sealed",
    volts: "12.000",
    ampHours: "75.000",
    wattHours: "900.000",
    kg: "23.600",
    removability: "tool_removable",
    testSummary: null,
  }),
  entry({
    id: ID.CATALOG.lm25v6Li,
    maker: "Larkfell Mobility",
    partNumber: "LM-25V6-LI",
    chemistry: "li_nmc",
    volts: "25.200",
    ampHours: "6.000",
    wattHours: "151.200",
    kg: "1.100",
    removability: "user_removable",
    testSummary: testSummary("LM-25V6-LI"),
  }),
  entry({
    id: ID.CATALOG.lm25v10Li,
    maker: "Larkfell Mobility",
    partNumber: "LM-25V10-LI",
    chemistry: "li_nmc",
    volts: "25.200",
    ampHours: "10.000",
    wattHours: "252.000",
    kg: "1.800",
    removability: "user_removable",
    // D.5 — "not on file". Allowed, and it stops a packet (Rule 11.17).
    testSummary: null,
  }),
  entry({
    id: ID.CATALOG.lm25v11Li,
    maker: "Larkfell Mobility",
    partNumber: "LM-25V11-LI",
    chemistry: "li_nmc",
    volts: "25.200",
    ampHours: "11.600",
    wattHours: "292.320",
    kg: "2.000",
    removability: "user_removable",
    testSummary: testSummary("LM-25V11-LI"),
  }),
  entry({
    id: ID.CATALOG.lm25v17Li,
    maker: "Larkfell Mobility",
    partNumber: "LM-25V17-LI",
    chemistry: "li_nmc",
    volts: "25.200",
    ampHours: "17.400",
    wattHours: "438.480",
    kg: "3.000",
    removability: "user_removable",
    testSummary: testSummary("LM-25V17-LI"),
  }),
  entry({
    id: ID.CATALOG.lm26v50Lfp,
    maker: "Larkfell Mobility",
    partNumber: "LM-26V50-LFP",
    chemistry: "li_lfp",
    volts: "25.600",
    ampHours: "50.000",
    wattHours: "1280.000",
    kg: "11.300",
    removability: "tool_removable",
    testSummary: testSummary("LM-26V50-LFP"),
  }),
];

// --- Olympic's technician --------------------------------------------------------------------------

/** When Rosa invited Lena — after every row the zero-record tests read. */
const LENA_INVITED = "2026-12-21T16:00:00.000Z";
const LENA_ACCEPTED = "2026-12-21T17:05:00.000Z";

export const users: readonly User[] = [
  {
    id: ID.USER.lenaOlympicTechnician,
    email: "lena.ortiz@olympic-mobility.example",
    fullName: "Lena Ortiz",
    phone: null,
    avatarUrl: null,
    isPlatformAdmin: false,
    locale: "en-US",
    status: "active",
    lastSeenAt: null,
    createdAt: LENA_INVITED,
    updatedAt: LENA_ACCEPTED,
  },
];

export const memberships: readonly Membership[] = [
  {
    // Rule 11.8 — P2 invites technicians as P4. Olympic has no terms
    // accepted, so Lena sees Log a battery and then the E-12 block (Rule 11.7).
    id: ID.MEMBERSHIP.lenaOlympic,
    organizationId: ID.ORG.olympic,
    userId: ID.USER.lenaOlympicTechnician,
    invitedEmail: null,
    role: "mobility_supplier_technician",
    holdsBindingAuthority: false,
    invitedBy: ID.USER.rosaOlympicManager,
    invitedAt: LENA_INVITED,
    inviteTokenHash: null,
    inviteExpiresAt: null,
    acceptedAt: LENA_ACCEPTED,
    revokedAt: null,
    revokedBy: null,
    grantReason: null,
    grantScope: null,
    grantExpiresAt: null,
    createdAt: LENA_INVITED,
    updatedAt: LENA_ACCEPTED,
  },
];

// --- the seeded documents ----------------------------------------------------------------------------

/**
 * Omar's swap record for BR-0002, the Ridgeline RM-24V50 sealed lead-acid
 * pack in the sound drum — after the seeded pack (5 Oct 2026) and after the
 * work-vehicle rule came into force (3 Sep 2026).
 */
export const SEEDED_SWAP_RECORD = {
  batteryRecordId: ID.BATTERY.mobilityScooter,
  issuedAt: "2026-11-18T19:40:00.000Z",
  issuedBy: ID.USER.omarTechnician,
} as const;

/**
 * Omar's air travel packet for LM-26V50-LFP: undamaged, not recalled, held
 * and protected by the device, one installed, no spares — Travels installed.
 */
export const SEEDED_AIR_TRAVEL_PACKET = {
  catalogEntryId: ID.CATALOG.lm26v50Lfp,
  madeAt: "2026-12-01T17:15:00.000Z",
  madeBy: ID.USER.omarTechnician,
  answers: {
    damageFindings: ["none_observed"],
    recalledOrReturning: "no",
    deviceProtectsBattery: "yes",
    installedCount: 1,
    spareCount: 0,
    markedNonSpillable: null,
    possibleRecall: null,
  },
  device: {
    makerAndModel: "Larkfell Strider 6 power wheelchair",
    totalWeight: null,
    size: null,
    partsComeOff: "Seat and armrests",
    disconnectPower:
      "Turn the key switch off and pull the red battery isolator under the seat.",
    freewheel: "Push both brake-release levers by the rear wheels down.",
  },
} as const;
