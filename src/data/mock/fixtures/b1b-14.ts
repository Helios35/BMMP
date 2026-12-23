import type { JsonObject } from "@/types/common";
import type { SiteFireProfile } from "@/types/evidence";
import type { JurisdictionRule, RuleVersion } from "@/types/rules-as-data";

import * as ID from "./ids";

/**
 * The rows `b1b-14-evidence-firecode` adds — **added, never edited** (STATE
 * §7.1).
 *
 * **The fire code is rule data**, standing in for the reference-data
 * migrations unit 17 writes (`ERD.md` §4). Every edition, adopting law,
 * covered chemistry, threshold, limit, unit, requirement and citation below
 * is transcribed from `SPEC_evidence-firecode_2026-12-17.md` Appendix C, read
 * 17 Dec 2026 from the sources named there; a value Appendix C marks ⚑ is
 * checked against the official text again in unit 20, and each version says
 * which in its `sourceDocumentRef`. **No code reads a limit from anywhere but
 * these rows** (Rule 1.23).
 *
 * - One `fire_code.lithium_storage` rule (T-41 `fire_code`) for Washington,
 *   and two versions: `2024-03-15` **published**, and `2027-05-03` **draft**
 *   — it stays draft until the State Building Code Council files the adopted
 *   rule, and a draft never resolves (T-42; Rule 9.7).
 * - Cascade's Tumwater site profile, recorded by Marta: an indoor storage
 *   area, with its permit. **Nothing alerts by default** (brief, landmines).
 * - The seeded pack's specification — Cascade, all sites, 2026-01-01 to
 *   2026-09-30, issued 2026-10-05 by Marta, prepared for Sam's grant. The
 *   render, the pack row and their audit rows are computed in
 *   `../evidence-seed.ts` by the real domain from these values.
 */

const SPEC_READ = "2026-12-17T00:00:00.000Z";

// --- the fire code ------------------------------------------------------------------------------

/** Appendix C — "every lithium-ion and lithium metal value in T-01". */
const COVERED = [
  "li_nmc",
  "li_nca",
  "li_lfp",
  "li_lco",
  "li_lmo",
  "li_lto",
  "li_ion_unspecified",
  "lithium_metal",
];

const requirement = (text: string, citation: string): JsonObject => ({
  text,
  citation,
});

const WAC_0322 = "WAC 51-54A-0322";
const at0322 = (section: string): string => `${WAC_0322}, Section ${section}`;

const WAC_0320 = "WAC 51-54A-0320 (as proposed in WSR 26-10-069)";
const at0320 = (section: string): string => `${WAC_0320}, Section ${section}`;

const V2024_PAYLOAD: JsonObject = {
  edition:
    '2021 International Fire Code, Section 322 "Lithium batteries (storage)"',
  adoptedBy: `As adopted and amended in Washington, ${WAC_0322}`,
  coveredChemistries: COVERED,
  permitThreshold: {
    measure: "volume",
    value: "15",
    unit: "cu ft",
    citation: at0322("322.2"),
  },
  methods: {
    limited_indoor_containers: {
      citation: at0322("322.4.1"),
      limits: [
        {
          key: "site_total",
          scope: "site",
          measure: "volume",
          value: "15",
          unit: "cu ft",
          citation: at0322("322.4.1"),
        },
        {
          key: "container_or_group",
          scope: "container",
          measure: "volume",
          value: "7.5",
          unit: "cu ft",
          citation: at0322("322.4.1"),
        },
      ],
      notChecked: [
        requirement(
          "Open-top containers of noncombustible material or approved for battery collection",
          at0322("322.4.1"),
        ),
        requirement(
          "Container groups separated by 3 feet of open space, or 10 feet where combustibles are between them",
          at0322("322.4.1"),
        ),
        requirement(
          "Containers at least 5 feet from exits and exit access doors",
          at0322("322.4.1"),
        ),
      ],
    },
    indoor_storage_area: {
      citation: at0322("322.4.2"),
      limits: [],
      notChecked: [
        requirement(
          "Technical opinion and report when the fire code official asks",
          at0322("322.4.2.1"),
        ),
        requirement(
          "2-hour fire barriers or horizontal assemblies where the area shares a building with other uses",
          at0322("322.4.2.2"),
        ),
        requirement("Automatic sprinklers", at0322("322.4.2.3")),
        requirement(
          "Automatic smoke detection: air-aspirating, radiant energy-sensing, or both",
          at0322("322.4.2.4"),
        ),
        requirement(
          "Explosion control where the technical report recommends it",
          at0322("322.4.2.5"),
        ),
        requirement(
          "Batteries at no more than 30 percent state of charge, with approved procedures, in place of 322.4.2.1, .2 and .5",
          at0322("322.4.2.6"),
        ),
      ],
    },
    outdoor_storage: {
      citation: at0322("322.4.3"),
      limits: [],
      notChecked: [
        requirement(
          "20 feet from buildings, lot lines, streets, alleys, public ways and means of egress, or 3 feet behind a 2-hour assembly or in an approved 2-hour portable structure",
          at0322("322.4.3.1"),
        ),
        requirement(
          "Each area no larger than 900 square feet and no higher than 10 feet, areas 10 feet apart",
          at0322("322.4.3.2"),
        ),
        requirement(
          "Radiant energy-sensing fire detection",
          at0322("322.4.3.3"),
        ),
      ],
    },
  },
  notCheckedAll: [
    requirement(
      "A fire safety plan, including what to do in a fire or possible fire involving battery storage",
      `${WAC_0322}, Sections 322.3 and 403.10.6`,
    ),
    requirement(
      "The code does not apply to batteries installed in or packed with their device, batteries in retail packaging at or under 300 Wh (lithium-ion) or 25 g lithium metal, or temporary storage during manufacturing or vehicle repair. The platform counts every covered container and can't tell these apart.",
      at0322("322.1"),
    ),
  ],
  citation: WAC_0322,
  citationUrl: "https://app.leg.wa.gov",
};

const V2027_DRAFT_PAYLOAD: JsonObject = {
  edition:
    '2024 International Fire Code, Section 320 "Lithium-ion and lithium metal battery storage"',
  adoptedBy: `As adopted and amended in Washington, ${WAC_0320}`,
  coveredChemistries: COVERED,
  permitThreshold: {
    measure: "volume",
    value: "15",
    unit: "cu ft",
    citation: `${WAC_0320}, Sections 320.2 and 105.5.29`,
  },
  methods: {
    limited_indoor_containers: {
      citation: at0320("320.4.1"),
      limits: [
        {
          key: "fire_area_total",
          scope: "site",
          measure: "volume",
          value: "15",
          unit: "cu ft",
          citation: at0320("320.4.1"),
          note: "The code limits each fire area; the platform doesn't know fire areas and reads the whole site as one, which is never more lenient.",
        },
        {
          key: "container_or_group",
          scope: "container",
          measure: "volume",
          value: "7.5",
          unit: "cu ft",
          citation: at0320("320.4.1.1"),
        },
      ],
      notChecked: [
        requirement(
          "Group separation of 3 feet, or 10 feet with combustibles between; 5 feet from exits",
          at0320("320.4.1.1"),
        ),
        requirement(
          "Waste batteries packaged to DOT shipping requirements",
          at0320("320.4.1.2"),
        ),
      ],
    },
    indoor_storage_area: {
      citation: at0320("320.4.2"),
      limits: [],
      notChecked: [
        requirement(
          "Technical opinion and report when the fire code official asks, including deflagration and the sprinkler design basis",
          at0320("320.4.2.1"),
        ),
      ],
    },
    outdoor_storage: {
      citation: at0320("320.4.3"),
      limits: [],
      notChecked: [
        requirement(
          "20 feet to exposures, 3 feet with a 2-hour separation or enclosure, or 3 feet for up to 15 cubic feet in DOT packaging near noncombustible walls",
          at0320("320.4.3.2"),
        ),
        requirement(
          "Each area no larger than 900 square feet and no higher than 10 feet, areas 20 feet apart",
          at0320("320.4.3.3"),
        ),
        requirement(
          "Radiant energy-sensing detection for areas over 900 square feet",
          at0320("320.4.3.4"),
        ),
        requirement(
          "Weather protection: one side or 25 percent of the perimeter walled at most; overhead structure no larger than 3,600 square feet",
          at0320("320.4.3.6"),
        ),
      ],
    },
  },
  notCheckedAll: [],
  citation: WAC_0320,
  citationUrl: "https://lawfilesext.leg.wa.gov",
};

export const jurisdictionRules: readonly JurisdictionRule[] = [
  {
    id: ID.JURISDICTION_RULE.waFireCode,
    jurisdictionId: ID.JURISDICTION.washington,
    ruleKey: "fire_code.lithium_storage",
    domain: "fire_code",
    title: "Fire code — lithium battery storage",
    description:
      "What the fire code in force says about stored lithium batteries: the permit threshold, each storage method's limits, and what the platform does not measure, each with its citation (Rule 9.7).",
    isActive: true,
    appliesToApplicationClasses: null,
    createdAt: SPEC_READ,
    updatedAt: SPEC_READ,
    createdBy: ID.USER.platformAdmin,
    updatedBy: ID.USER.platformAdmin,
  },
];

export const ruleVersions: readonly RuleVersion[] = [
  {
    id: ID.RULE_VERSION.waFireCode2024,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waFireCode,
    versionLabel: "2024-03-15",
    effectiveOn: "2024-03-15",
    expiresOn: null,
    citation: WAC_0322,
    citationUrl: "https://app.leg.wa.gov",
    sourceDocumentRef:
      "Read 17 Dec 2026 from: app.leg.wa.gov / lawfilesext.leg.wa.gov, WAC 51-54A-0322 (effective 15 Mar 2024). Cubic feet are the code's own unit.",
    payload: V2024_PAYLOAD,
    payloadSchemaKey: "fire_code.lithium_storage.v1",
    supersedesRuleVersionId: null,
    status: "active",
    publishedAt: SPEC_READ,
    publishedBy: ID.USER.platformAdmin,
    createdAt: SPEC_READ,
    createdBy: ID.USER.platformAdmin,
  },
  {
    id: ID.RULE_VERSION.waFireCode2027Draft,
    jurisdictionRuleId: ID.JURISDICTION_RULE.waFireCode,
    versionLabel: "2027-05-03",
    effectiveOn: "2027-05-03",
    expiresOn: null,
    citation: WAC_0320,
    citationUrl: "https://lawfilesext.leg.wa.gov",
    sourceDocumentRef:
      'Read 17 Dec 2026 from: WSR 26-10-069, proposed amendments to chapter 51-54A WAC adopting the 2024 IFC, effective date proposed 3 May 2027; sbcc.wa.gov, 2024 code adoption cycle page (adoption date "tbd"). ⚑ To check against the official text in unit 20: a proposal — publish only when the CR-103 is filed, and check every value against the adopted text; the proposal\'s 320.4.3.6 prints "20 feet (4572 mm)", and 4572 mm is 15 feet; the proposal drops 322.1\'s exceptions and 322.3\'s fire safety plan, so read the model 2024 IFC Section 320 before publishing.',
    payload: V2027_DRAFT_PAYLOAD,
    payloadSchemaKey: "fire_code.lithium_storage.v1",
    supersedesRuleVersionId: ID.RULE_VERSION.waFireCode2024,
    status: "draft",
    publishedAt: null,
    publishedBy: null,
    createdAt: SPEC_READ,
    createdBy: ID.USER.platformAdmin,
  },
];

// --- Cascade's Tumwater site ---------------------------------------------------------------------

/** When Marta recorded the profile — before the seeded pack it stands in (build-notes §4). */
export const TUMWATER_PROFILE_RECORDED_AT = "2026-10-02T17:00:00.000Z";

/** The address every Cascade container sits at — `organization.primaryAddress` (no container names its own). */
const CASCADE_TUMWATER = {
  line1: "1420 Industrial Way SW",
  line2: null,
  city: "Tumwater",
  region: "WA",
  postalCode: "98512",
  country: "US",
} as const;

/** The site derivation's key for the address — a test holds the two together. */
export const CASCADE_TUMWATER_SITE_KEY = [
  CASCADE_TUMWATER.line1,
  CASCADE_TUMWATER.line2 ?? "",
  CASCADE_TUMWATER.city,
  CASCADE_TUMWATER.region,
  CASCADE_TUMWATER.postalCode,
  CASCADE_TUMWATER.country,
].join("\u001f");

export const siteFireProfiles: readonly SiteFireProfile[] = [
  {
    id: ID.SITE_FIRE_PROFILE.cascadeTumwater,
    organizationId: ID.ORG.cascade,
    siteAddress: { ...CASCADE_TUMWATER },
    siteKey: CASCADE_TUMWATER_SITE_KEY,
    storageMethod: "indoor_storage_area",
    permitNumber: "TUM-FP-2026-0193",
    permitIssuedBy: "City of Tumwater Fire Department",
    permitIssuedOn: "2026-02-02",
    permitExpiresOn: null,
    note: "Recorded from the operational permit on the storage room wall.",
    recordedBy: ID.USER.martaManager,
    recordedAt: TUMWATER_PROFILE_RECORDED_AT,
    supersededById: null,
    supersededAt: null,
    createdAt: TUMWATER_PROFILE_RECORDED_AT,
    updatedAt: TUMWATER_PROFILE_RECORDED_AT,
  },
];

// --- the seeded pack -------------------------------------------------------------------------------

export const SEEDED_EVIDENCE_PACK = {
  /** Cascade, all sites. */
  siteKey: null,
  periodStartOn: "2026-01-01",
  periodEndOn: "2026-09-30",
  issuedAt: "2026-10-05T16:30:00.000Z",
  issuedBy: ID.USER.martaManager,
  preparedForMembershipId: ID.MEMBERSHIP.samCascade,
} as const;
