import { describe, expect, it } from "vitest";

import * as FIXTURES from "@/data/mock/fixtures";
import { JURISDICTION, RULE_VERSION } from "@/data/mock/fixtures/ids";
import { PLATFORM_FIRE_CODE_ALERT_CONFIGURATION } from "@/data/mock/fixtures/platform-configuration";
import {
  FIRE_CODE_RULE_KEY,
  FIRE_CODE_SCHEMA_KEY,
  fireCodeAlertKey,
  fireCodeVersionFor,
  limitStateOf,
  parseFireCodePayload,
  permitInForce,
  quantityText,
  readFireCodeSite,
  shareWords,
  stateWithGaps,
  statedText,
  validateFireCodeAlertConfiguration,
  validateFireCodeProfileEntry,
  wantedFireCodeAlerts,
  type FireCodeAlertConfiguration,
  type FireCodeContainerInput,
  type FireCodeProfileInput,
  type FireCodeReading,
  type FireCodeSiteInput,
} from "@/domain/fire-code";
import type {
  JurisdictionRef,
  RuleVersionCandidate,
} from "@/domain/rules/resolve";
import { siteKeyOf } from "@/domain/storage/sites";
import {
  atOrAboveShare,
  ceilDecimal,
  cubicMetresTo,
  isEnergyUnit,
  isVolumeUnit,
  wattHoursTo,
} from "@/domain/units";
import type { JsonObject } from "@/types/common";

/**
 * Fire-code quantities — Rules 9.6–9.11; spec §6's unit tests; Appendix C.
 * "Today" is pinned: dates move, and e2e asserts only shapes.
 */

const TODAY = "2026-12-17";
const TAKEN_AT = "2026-12-17T20:00:00.000Z";

const CONFIGURATION: FireCodeAlertConfiguration = {
  configurationVersion: "test-share",
  approachingShare: 0.8,
};

const WA: JurisdictionRef = {
  id: JURISDICTION.washington,
  code: "US-WA",
  name: "Washington",
  level: "state",
};
const LOCAL: JurisdictionRef = {
  id: "local-jurisdiction",
  code: "US-WA-tumwater",
  name: "Tumwater",
  level: "local",
};

function fireCodeVersions() {
  const rules = new Map(
    FIXTURES.jurisdictionRules
      .filter((rule) => rule.ruleKey === FIRE_CODE_RULE_KEY)
      .map((rule) => [rule.id, rule]),
  );
  return FIXTURES.ruleVersions.flatMap((version) => {
    const rule = rules.get(version.jurisdictionRuleId);
    return rule === undefined ? [] : [{ rule, version }];
  });
}

function candidate(
  overrides: Partial<RuleVersionCandidate> & { readonly payload: JsonObject },
): RuleVersionCandidate {
  return {
    ruleVersionId: "version-1",
    jurisdictionRuleId: "rule-1",
    jurisdictionId: WA.id,
    ruleKey: FIRE_CODE_RULE_KEY,
    domain: "fire_code",
    title: "Fire code",
    versionLabel: "test",
    effectiveOn: "2024-01-01",
    expiresOn: null,
    citation: "Test Code § 1",
    citationUrl: null,
    payloadSchemaKey: FIRE_CODE_SCHEMA_KEY,
    appliesToApplicationClasses: null,
    publishedAt: "2024-01-01T00:00:00.000Z",
    isRuleActive: true,
    supersedesRuleVersionId: null,
    ...overrides,
  };
}

const WA_CANDIDATES: readonly RuleVersionCandidate[] = fireCodeVersions().map(
  ({ rule, version }) =>
    candidate({
      ruleVersionId: version.id,
      jurisdictionRuleId: rule.id,
      jurisdictionId: rule.jurisdictionId,
      versionLabel: version.versionLabel,
      effectiveOn: version.effectiveOn,
      expiresOn: version.expiresOn,
      citation: version.citation,
      citationUrl: version.citationUrl,
      payload: version.payload,
      payloadSchemaKey: version.payloadSchemaKey,
      publishedAt: version.publishedAt,
      supersedesRuleVersionId: version.supersedesRuleVersionId,
    }),
);

/** A synthetic payload — limits in its own units, so no Appendix C value is load-bearing here. */
function syntheticPayload(input: {
  readonly limits?: readonly JsonObject[];
  readonly permitThreshold?: JsonObject | null;
}): JsonObject {
  const method = (limits: readonly JsonObject[]): JsonObject => ({
    citation: "Test Code § 2",
    limits: [...limits],
    notChecked: [
      {
        text: "Something the platform doesn't measure",
        citation: "Test Code § 3",
      },
    ],
  });
  return {
    edition: "Test edition",
    adoptedBy: "Test adoption",
    coveredChemistries: ["li_nmc", "li_lfp"],
    permitThreshold: input.permitThreshold ?? null,
    methods: {
      limited_indoor_containers: method(input.limits ?? []),
      indoor_storage_area: method([]),
      outdoor_storage: method([]),
    },
    notCheckedAll: [],
    citation: "Test Code",
    citationUrl: null,
  };
}

function container(
  code: string,
  volume: string | null,
  records: FireCodeContainerInput["records"] = [
    { id: `${code}-r1`, chemistry: "li_nmc", ratedEnergyWh: "1000" },
  ],
  status = "open",
): FireCodeContainerInput {
  return { id: `${code}-id`, code, status, capacityVolumeM3: volume, records };
}

function site(input: {
  readonly payload?: JsonObject;
  readonly candidates?: readonly RuleVersionCandidate[];
  readonly chain?: readonly JurisdictionRef[];
  readonly profile?: FireCodeProfileInput | null;
  readonly containers?: readonly FireCodeContainerInput[];
}): FireCodeSiteInput {
  return {
    siteKey: "site-key",
    siteLabel: "1 Test Way",
    jurisdictionChain: input.chain ?? [WA],
    candidates:
      input.candidates ??
      (input.payload === undefined
        ? WA_CANDIDATES
        : [candidate({ payload: input.payload })]),
    profile:
      input.profile === undefined
        ? { method: "limited_indoor_containers", permit: null }
        : input.profile,
    containers: input.containers ?? [],
    asOf: TODAY,
    takenAt: TAKEN_AT,
    configuration: CONFIGURATION,
  };
}

function reading(input: FireCodeSiteInput): FireCodeReading {
  const build = readFireCodeSite(input);
  if (!build.ok) throw new Error(`no reading: ${build.words}`);
  return build.outcome.result;
}

const VOLUME_LIMIT = (
  value: string,
  scope: "site" | "container" = "site",
): JsonObject => ({
  key: scope === "site" ? "site_total" : "each_container",
  scope,
  measure: "volume",
  value,
  unit: "m3",
  citation: "Test Code § 2.1",
});

// --- the rule data ------------------------------------------------------------------------------

describe("every Appendix C version parses (Rule 9.7)", () => {
  it("holds Washington's two versions: 2024-03-15 published, 2027-05-03 draft", () => {
    const versions = fireCodeVersions();
    expect(versions.map(({ version }) => version.versionLabel).sort()).toEqual([
      "2024-03-15",
      "2027-05-03",
    ]);
    for (const { rule } of versions) {
      expect(rule.jurisdictionId).toBe(JURISDICTION.washington);
      expect(rule.domain).toBe("fire_code");
    }
    const draft = versions.find(
      ({ version }) => version.id === RULE_VERSION.waFireCode2027Draft,
    );
    expect(draft?.version.publishedAt).toBeNull();
    expect(draft?.version.status).toBe("draft");
  });

  it("parses each, with a citation on every limit, threshold and requirement", () => {
    for (const { version } of fireCodeVersions()) {
      expect(version.payloadSchemaKey).toBe(FIRE_CODE_SCHEMA_KEY);
      const parsed = parseFireCodePayload(version.payload);
      if (!parsed.ok) throw new Error(parsed.issues.join("; "));
      const payload = parsed.payload;
      expect(payload.coveredChemistries).toContain("li_nmc");
      expect(payload.permitThreshold?.citation).toMatch(/\S/u);
      for (const method of Object.values(payload.methods)) {
        expect(method.citation).toMatch(/\S/u);
        for (const limit of method.limits)
          expect(limit.citation).toMatch(/\S/u);
        for (const item of method.notChecked)
          expect(item.citation).toMatch(/\S/u);
      }
    }
  });

  it("refuses a unit the platform can't convert, a second limit with the same key, and a missing method", () => {
    const badUnit = parseFireCodePayload(
      syntheticPayload({ limits: [{ ...VOLUME_LIMIT("1"), unit: "gallons" }] }),
    );
    expect(badUnit.ok).toBe(false);
    const energyAsVolume = parseFireCodePayload(
      syntheticPayload({
        limits: [{ ...VOLUME_LIMIT("1"), measure: "energy" }],
      }),
    );
    expect(energyAsVolume.ok).toBe(false);
    const twice = parseFireCodePayload(
      syntheticPayload({ limits: [VOLUME_LIMIT("1"), VOLUME_LIMIT("2")] }),
    );
    expect(twice.ok).toBe(false);
    const payload = syntheticPayload({});
    const methods = payload.methods as JsonObject;
    const missing = parseFireCodePayload({
      ...payload,
      methods: { indoor_storage_area: methods.indoor_storage_area ?? null },
    });
    expect(missing.ok).toBe(false);
  });
});

describe("which version applies (Rule 9.7; T-42)", () => {
  it("never applies a draft — on and after its proposed date, the 2024 version is still in force", () => {
    for (const asOf of ["2027-05-03", "2027-12-31"]) {
      const resolution = fireCodeVersionFor({
        jurisdictionChain: [WA],
        candidates: WA_CANDIDATES,
        asOf,
      });
      expect(resolution.ok && resolution.version.ruleVersionId).toBe(
        RULE_VERSION.waFireCode2024,
      );
    }
  });

  it("has no rule before the first version takes effect, and says which input is missing", () => {
    const resolution = fireCodeVersionFor({
      jurisdictionChain: [WA],
      candidates: WA_CANDIDATES,
      asOf: "2024-03-14",
    });
    expect(resolution.ok).toBe(false);
    if (!resolution.ok) {
      expect(resolution.words).toBe(
        "No fire-code rule on file for this site's jurisdiction",
      );
    }
  });

  it("applies a local version over a state one", () => {
    const local = candidate({
      ruleVersionId: "local-version",
      jurisdictionRuleId: "local-rule",
      jurisdictionId: LOCAL.id,
      citation: "Local amendment",
      payload: syntheticPayload({}),
    });
    const resolution = fireCodeVersionFor({
      jurisdictionChain: [LOCAL, WA],
      candidates: [...WA_CANDIDATES, local],
      asOf: TODAY,
    });
    expect(resolution.ok && resolution.version.ruleVersionId).toBe(
      "local-version",
    );
    expect(resolution.ok && resolution.version.jurisdiction.level).toBe(
      "local",
    );
  });

  it("gives no reading without a method recorded, and still names the version in force", () => {
    const build = readFireCodeSite(site({ profile: null }));
    expect(build.ok).toBe(false);
    if (!build.ok) {
      expect(build.reason).toBe("no_method");
      expect(build.version?.ruleVersionId).toBe(RULE_VERSION.waFireCode2024);
      expect(build.fixer).toMatch(/Facility Manager or an Admin/u);
    }
  });

  it("gives no reading for a site with no jurisdiction, and never a default", () => {
    const build = readFireCodeSite(site({ chain: [] }));
    expect(build.ok).toBe(false);
    if (!build.ok) expect(build.reason).toBe("no_jurisdiction");
  });
});

// --- the reading --------------------------------------------------------------------------------

describe("the reading (Rule 9.8)", () => {
  it("counts only containers in a counted status that hold a covered battery", () => {
    const result = reading(
      site({
        payload: syntheticPayload({ limits: [VOLUME_LIMIT("10")] }),
        containers: [
          container("C-1", "1"),
          container("C-2", "1", [], "open"),
          container("C-3", "1", [
            { id: "r", chemistry: "lead_acid_sealed", ratedEnergyWh: "1" },
          ]),
          container("C-4", "1", undefined, "shipped"),
          container("C-5", "1", undefined, "staged"),
        ],
      }),
    );
    expect(result.counted.containerCodes).toEqual(["C-1", "C-5"]);
    expect(result.limits[0]?.reading).toBe("2.000000");
  });

  it("reads a container with no volume as Can't tell — never Within, never zero", () => {
    const result = reading(
      site({
        payload: syntheticPayload({
          limits: [VOLUME_LIMIT("10"), VOLUME_LIMIT("10", "container")],
        }),
        containers: [container("C-1", "1"), container("C-2", null)],
      }),
    );
    const total = result.limits.find((line) => line.scope === "site");
    expect(total?.state).toBe("cant_tell");
    expect(total?.missing).toBe(1);
    const blank = result.limits.find(
      (line) =>
        line.subject.kind === "container" &&
        line.subject.containerCode === "C-2",
    );
    expect(blank?.state).toBe("cant_tell");
    expect(result.state).toBe("cant_tell");
    expect(result.gaps.containersWithoutVolume).toBe(1);
  });

  it("reads Over where the known part alone is over the limit, whatever is missing", () => {
    const result = reading(
      site({
        payload: syntheticPayload({ limits: [VOLUME_LIMIT("1")] }),
        containers: [container("C-1", "2"), container("C-2", null)],
      }),
    );
    expect(result.limits[0]?.state).toBe("over");
  });

  it("treats a container of batteries whose chemistry isn't confirmed as a gap, never as not counted", () => {
    const result = reading(
      site({
        payload: syntheticPayload({ limits: [VOLUME_LIMIT("10")] }),
        containers: [
          container("C-1", "1"),
          container("C-2", "1", [
            { id: "u", chemistry: "unknown", ratedEnergyWh: null },
          ]),
        ],
      }),
    );
    expect(result.limits[0]?.state).toBe("cant_tell");
    expect(result.gaps.containersUnconfirmed).toBe(1);
  });

  it("converts the container's m³ into the limit's own unit, once", () => {
    // Washington's limited-containers method: cubic feet, read from Appendix C.
    const result = reading(site({ containers: [container("C-1", "0.2080")] }));
    const each = result.limits.find((line) => line.scope === "container");
    expect(each?.unit).toBe("cu ft");
    expect(each?.reading).toBe(cubicMetresTo("0.2080", "cu ft"));
    expect(result.version.citation).toBe("WAC 51-54A-0322");
  });

  it("names the version and the day it was taken", () => {
    const result = reading(site({ containers: [container("C-1", "0.1")] }));
    expect(result.version.versionLabel).toBe("2024-03-15");
    expect(result.takenOn).toBe(TODAY);
    expect(result.takenAt).toBe(TAKEN_AT);
    expect(result.share.words).toBe("80%");
  });

  it("says when the method has no limit, and lists what isn't checked", () => {
    const result = reading(
      site({
        profile: { method: "indoor_storage_area", permit: null },
        containers: [container("C-1", "0.1")],
      }),
    );
    expect(result.noLimitsForMethod).toBe(true);
    expect(result.hasContainerLimit).toBe(false);
    expect(result.limits).toHaveLength(0);
    expect(result.notChecked.length).toBeGreaterThan(0);
  });

  it("reads an energy limit as the rated energy of the covered batteries, in the limit's unit", () => {
    const energy: JsonObject = {
      key: "site_energy",
      scope: "site",
      measure: "energy",
      value: "10",
      unit: "kWh",
      citation: "Test Code § 9",
    };
    const result = reading(
      site({
        payload: syntheticPayload({ limits: [energy] }),
        containers: [
          container("C-1", "1", [
            { id: "a", chemistry: "li_nmc", ratedEnergyWh: "4000" },
            { id: "b", chemistry: "lead_acid_sealed", ratedEnergyWh: "9000" },
          ]),
          container("C-2", "1", [
            { id: "c", chemistry: "li_lfp", ratedEnergyWh: "4500" },
          ]),
        ],
      }),
    );
    expect(result.limits[0]?.reading).toBe("8.500000");
    expect(result.limits[0]?.state).toBe("approaching");

    const gap = reading(
      site({
        payload: syntheticPayload({ limits: [energy] }),
        containers: [
          container("C-1", "1", [
            { id: "a", chemistry: "li_nmc", ratedEnergyWh: null },
          ]),
        ],
      }),
    );
    expect(gap.limits[0]?.state).toBe("cant_tell");
    expect(gap.gaps.batteriesWithoutEnergy).toBe(1);
  });
});

describe("limit states at their edges (Rule 9.9)", () => {
  it("is Within just under the share, Approaching at it and at the limit, Over just over", () => {
    expect(limitStateOf("7.999999", "10", CONFIGURATION)).toBe("within");
    expect(limitStateOf("8", "10", CONFIGURATION)).toBe("approaching");
    expect(limitStateOf("9.999999", "10", CONFIGURATION)).toBe("approaching");
    expect(limitStateOf("10", "10", CONFIGURATION)).toBe("approaching");
    expect(limitStateOf("10.000001", "10", CONFIGURATION)).toBe("over");
  });

  it("decides the share in whole parts per million, exactly", () => {
    expect(atOrAboveShare("12", "15", 800_000)).toBe(true);
    expect(atOrAboveShare("11.999999", "15", 800_000)).toBe(false);
    expect(stateWithGaps("0", 0, "15", CONFIGURATION)).toBe("within");
    expect(stateWithGaps("0", 1, "15", CONFIGURATION)).toBe("cant_tell");
  });

  it("holds Washington's 7.5 cu ft container limit at its edges, from m³", () => {
    // 0.1699 m³ is just under 6 cu ft (80% of 7.5); 0.2123 m³ just under 7.5; 0.2124 m³ just over.
    const states = ["0.1698", "0.1700", "0.2123", "0.2124"].map(
      (volume) =>
        reading(site({ containers: [container("C-1", volume)] })).limits.find(
          (line) => line.scope === "container",
        )?.state,
    );
    expect(states).toEqual(["within", "approaching", "approaching", "over"]);
  });
});

describe("the permit threshold (Rule 9.9)", () => {
  const permit = {
    number: "P-1",
    issuedBy: "Test Fire Department",
    issuedOn: "2026-01-01",
    expiresOn: null,
  };
  const threshold: JsonObject = {
    measure: "volume",
    value: "1",
    unit: "m3",
    citation: "Test Code § 4",
  };

  it("reads Over with no permit on file, and raises a critical alert", () => {
    const result = reading(
      site({
        payload: syntheticPayload({ permitThreshold: threshold }),
        containers: [container("C-1", "2")],
      }),
    );
    expect(result.permit?.state).toBe("over");
    expect(result.state).toBe("over");
    const alerts = wantedFireCodeAlerts(result);
    expect(alerts.map((alert) => [alert.severity, alert.state])).toEqual([
      ["critical", "over"],
    ]);
  });

  it("reads Permit on file, with its number, when one is in force — not a breach", () => {
    const result = reading(
      site({
        payload: syntheticPayload({ permitThreshold: threshold }),
        profile: { method: "limited_indoor_containers", permit },
        containers: [container("C-1", "2")],
      }),
    );
    expect(result.permit?.state).toBe("permit_on_file");
    expect(result.permit?.permit?.number).toBe("P-1");
    expect(result.permit?.measuredState).toBe("over");
    expect(result.state).toBe("within");
    expect(wantedFireCodeAlerts(result)).toHaveLength(0);
  });

  it("does not count a permit that has expired by the date", () => {
    const result = reading(
      site({
        payload: syntheticPayload({ permitThreshold: threshold }),
        profile: {
          method: "limited_indoor_containers",
          permit: { ...permit, expiresOn: "2026-06-30" },
        },
        containers: [container("C-1", "2")],
      }),
    );
    expect(result.permit?.state).toBe("over");
    expect(result.permit?.permitNotInForce?.number).toBe("P-1");
    // It says the permit exists and isn't in force — never that none is on file.
    const [alert] = wantedFireCodeAlerts(result);
    expect(alert?.title).toContain("permit P-1 on file but not in force");
    expect(alert?.title).not.toContain("no permit on file");
    expect(permitInForce({ ...permit, expiresOn: TODAY }, TODAY)).toBe(true);
    expect(permitInForce({ ...permit, issuedOn: "2027-01-01" }, TODAY)).toBe(
      false,
    );
  });

  it("reads Washington's seeded Tumwater profile as Permit on file, with nothing to alert", () => {
    const result = reading(
      site({
        profile: {
          method: "indoor_storage_area",
          permit: {
            ...permit,
            number: "TUM-FP-2026-0193",
            issuedOn: "2026-02-02",
          },
        },
        containers: [container("C-1", "1.2")],
      }),
    );
    expect(result.permit?.state).toBe("permit_on_file");
    expect(wantedFireCodeAlerts(result)).toHaveLength(0);
  });
});

describe("a stated figure (Rule 1.23)", () => {
  it("prints a limit exactly as it was recorded, and rounds only a reading", () => {
    expect(statedText("0.21237634")).toBe("0.21237634");
    expect(statedText("1234.50")).toBe("1,234.5");
    expect(statedText("900.00")).toBe("900");
    expect(quantityText("0.21237634")).toBe("0.22");
  });
});

describe("alerts (Rule 9.10)", () => {
  const payload = syntheticPayload({
    limits: [VOLUME_LIMIT("10"), VOLUME_LIMIT("1", "container")],
  });

  it("raises one alert per site, limit and state — three containers over one limit is one alert", () => {
    const result = reading(
      site({
        payload,
        containers: [
          container("C-1", "2"),
          container("C-2", "3"),
          container("C-3", "4"),
        ],
      }),
    );
    const alerts = wantedFireCodeAlerts(result);
    const keys = alerts.map((alert) => alert.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
    const containerAlert = alerts.find((alert) =>
      alert.dedupeKey.includes("limit:each_container"),
    );
    expect(containerAlert?.severity).toBe("critical");
    expect(containerAlert?.body).toMatch(
      /Containers C-1, C-2 and C-3: each over/u,
    );
    expect(containerAlert?.containerId).toBeNull();
  });

  it("wants the same keys on a re-check of the same reading, so nothing is duplicated", () => {
    const input = site({ payload, containers: [container("C-1", "9")] });
    const first = wantedFireCodeAlerts(reading(input)).map(
      (alert) => alert.dedupeKey,
    );
    const second = wantedFireCodeAlerts(
      reading({ ...input, takenAt: "2026-12-18T20:00:00.000Z" }),
    ).map((alert) => alert.dedupeKey);
    expect(second).toEqual(first);
  });

  it("keys by state, so a move from Approaching to Over is a new alert", () => {
    expect(
      fireCodeAlertKey("s", { kind: "limit", key: "k" }, "approaching"),
    ).not.toBe(fireCodeAlertKey("s", { kind: "limit", key: "k" }, "over"));
  });

  it("raises attention for Approaching and Can't tell, and states the share as configuration", () => {
    const approaching = wantedFireCodeAlerts(
      reading(site({ payload, containers: [container("C-1", "0.9")] })),
    );
    expect(approaching.every((alert) => alert.severity === "attention")).toBe(
      true,
    );
    expect(approaching[0]?.body).toMatch(/platform setting, not law/u);
    const cantTell = wantedFireCodeAlerts(
      reading(site({ payload, containers: [container("C-1", null)] })),
    );
    expect(cantTell.map((alert) => alert.state)).toEqual([
      "cant_tell",
      "cant_tell",
    ]);
    expect(cantTell.every((alert) => alert.severity === "attention")).toBe(
      true,
    );
  });

  it("says nothing is blocked, and never a chance of anything", () => {
    for (const alert of wantedFireCodeAlerts(
      reading(site({ payload, containers: [container("C-1", "20")] })),
    )) {
      expect(alert.body).toMatch(/Nothing is blocked/u);
      expect(`${alert.title} ${alert.body}`).not.toMatch(
        /probab|likelihood|chance|risk|safe\b/iu,
      );
    }
  });
});

// --- configuration, profile, units ------------------------------------------------------------------

describe("the Approaching share is configuration (Rule 9.9)", () => {
  it("validates the platform row and states it as a share", () => {
    const validation = validateFireCodeAlertConfiguration(
      PLATFORM_FIRE_CODE_ALERT_CONFIGURATION,
    );
    expect(validation.ok).toBe(true);
    if (validation.ok) expect(shareWords(validation.configuration)).toBe("80%");
  });

  it("refuses a missing, zero or over-one share — never a default", () => {
    for (const bad of [
      null,
      {},
      { configurationVersion: "v", approachingShare: 0 },
      { configurationVersion: "v", approachingShare: 1.2 },
      { configurationVersion: "", approachingShare: 0.8 },
    ]) {
      expect(validateFireCodeAlertConfiguration(bad).ok).toBe(false);
    }
  });
});

describe("a profile entry (Rule 9.6)", () => {
  it("needs a T-72 method and a note; a permit is all or nothing", () => {
    expect(
      validateFireCodeProfileEntry({ method: "nope", permit: null, note: "x" })
        .ok,
    ).toBe(false);
    expect(
      validateFireCodeProfileEntry({
        method: "outdoor_storage",
        permit: null,
        note: " ",
      }).ok,
    ).toBe(false);
    expect(
      validateFireCodeProfileEntry({
        method: "indoor_storage_area",
        permit: {
          number: "P",
          issuedBy: "",
          issuedOn: "2026-01-01",
          expiresOn: null,
        },
        note: "x",
      }).ok,
    ).toBe(false);
    expect(
      validateFireCodeProfileEntry({
        method: "indoor_storage_area",
        permit: {
          number: "P",
          issuedBy: "FD",
          issuedOn: "2026-02-01",
          expiresOn: "2026-01-01",
        },
        note: "x",
      }).ok,
    ).toBe(false);
    const ok = validateFireCodeProfileEntry({
      method: "indoor_storage_area",
      permit: {
        number: " P ",
        issuedBy: "FD",
        issuedOn: "2026-02-01",
        expiresOn: "",
      },
      note: " from the wall ",
    });
    expect(ok.ok && ok.entry).toEqual({
      method: "indoor_storage_area",
      permit: {
        number: "P",
        issuedBy: "FD",
        issuedOn: "2026-02-01",
        expiresOn: null,
      },
      note: "from the wall",
    });
  });

  it("keys Cascade's seeded profile exactly as the site derivation keys its address", () => {
    const cascade = FIXTURES.organizations.find(
      (row) => row.name === "Cascade Auto Recyclers",
    );
    expect(cascade).toBeDefined();
    if (cascade === undefined) return;
    expect(FIXTURES.CASCADE_TUMWATER_SITE_KEY).toBe(
      siteKeyOf(cascade.primaryAddress),
    );
    expect(FIXTURES.siteFireProfiles[0]?.siteKey).toBe(
      siteKeyOf(cascade.primaryAddress),
    );
  });
});

describe("volume units (spec §6)", () => {
  it("converts m³ into cubic feet once, rounding up so a reading never reads low", () => {
    expect(isVolumeUnit("cu ft")).toBe(true);
    expect(isVolumeUnit("FT3")).toBe(true);
    expect(isVolumeUnit("kWh")).toBe(false);
    expect(isEnergyUnit("kWh")).toBe(true);
    // One cubic foot is exactly 0.028316846592 m³.
    expect(cubicMetresTo("0.028316846592", "cu ft")).toBe("1.000000");
    expect(cubicMetresTo("1", "m³")).toBe("1.000000");
    // 0.2080 ÷ 0.028316846592 = 7.34545067…, rounded up at six places.
    expect(cubicMetresTo("0.2080", "cu ft")).toBe("7.345451");
    expect(cubicMetresTo("1", "gallons")).toBeNull();
    expect(wattHoursTo("2500", "kWh")).toBe("2.500000");
    expect(ceilDecimal("7.345451", 2)).toBe("7.35");
    expect(ceilDecimal("7.300000", 2)).toBe("7.30");
  });
});
