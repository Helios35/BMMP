import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { data } from "@/data";
import type { RequestContext } from "@/data/contracts";
import { mockStore, resetMockStore } from "@/data/mock";
import * as FIXTURES from "@/data/mock/fixtures";
import * as ID from "@/data/mock/fixtures/ids";
import type { RankingAssessmentInput } from "@/domain/hazard/readings";
import { currentAssessment } from "@/domain/hazard/readings";
import {
  readCurrentAssessment,
  recordDamageAssessmentFor,
} from "@/features/battery-record/server/condition";
import { readPackPreview } from "@/features/evidence/server/packs";
import { fetchTesterReadingFor } from "@/features/health-tester/server/fetch-reading";
import { readMeasuredCondition } from "@/features/health-tester/server/read-section";
import {
  MAX_WEBHOOK_BYTES,
  receiveHealthTesterWebhook,
} from "@/features/health-tester/server/receive-webhook";
import {
  admissionFacts,
  airSubject,
  readContainerScope,
} from "@/features/shipments/server/scope";
import { signWebhookBody } from "@/lib/auth/webhook-signature";
import {
  ConflictError,
  IntegrationError,
  NotFoundError,
  PermissionError,
} from "@/lib/errors";
import type { HealthTesterAdapter } from "@/lib/health-tester";
import {
  FIXTURE_TESTER_SERIAL_RAINIER,
  fixtureHealthTester,
  fixtureTesterPayload,
} from "@/lib/health-tester/providers/fixture";
import type { JsonObject, Uuid } from "@/types/common";

import { ctx, HANDLER, MANAGER, NO_ATTRIBUTION } from "./document-support";

/**
 * The health tester socket end to end — brief b3-16; Rules 11.21–11.26;
 * `TECHNICAL_SPEC.md` §12.4.
 *
 * The answer table with real signatures, the fetch through the same checks,
 * and a proof for every reader that **a reading never counts as the battery's
 * assessment**.
 */

const connected: { tester: HealthTesterAdapter | null } = {
  tester: fixtureHealthTester,
};
vi.mock("@/lib/health-tester", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/health-tester")>()),
  healthTester: () => connected.tester,
}));

const SECRET = "integration-test-secret";
const NOW = "2026-12-23T18:00:00.000Z";

/** BR-0001 at Cascade, which has no reading yet. */
const TRACTION_SERIAL = "NVTP4000000091447";
/** BR-0002 at Cascade, which has the seeded one. */
const SCOOTER_SERIAL = "RM24V50-FIXTURE-0043";
/** BR-0001 at Rainier. */
const RAINIER_SERIAL = "RM24V50-FIXTURE-0091";
/** BR-0003 at Cascade: swollen, quarantined, no air. */
const SWOLLEN_SERIAL = "HML58-FIXTURE-7781";

const TECHNICIAN = ctx({
  userId: ID.USER.omarTechnician,
  role: "mobility_supplier_technician",
});
const RAINIER = ctx({
  userId: ID.USER.joRainierHandler,
  organizationId: ID.ORG.rainier,
});

let warned: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetMockStore();
  connected.tester = fixtureHealthTester;
  vi.stubEnv("HEALTH_TESTER_WEBHOOK_SECRET", SECRET);
  warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function signed(
  payload: unknown,
  options: { readonly secret?: string; readonly sentAs?: string } = {},
): Request {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Request("https://bmmp.test/api/webhooks/health-tester", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-BMMP-Signature": signWebhookBody(
        new TextEncoder().encode(text),
        options.secret ?? SECRET,
      ),
    },
    body: options.sentAs ?? text,
  });
}

async function push(payload: unknown): Promise<{
  readonly status: number;
  readonly body: Record<string, unknown>;
}> {
  const response = await receiveHealthTesterWebhook(signed(payload), NOW);
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

function readingRows(batteryRecordId?: Uuid) {
  return mockStore()
    .damageAssessments.all()
    .filter(
      (row) =>
        row.assessmentMethod === "instrument_reading" &&
        (batteryRecordId === undefined ||
          row.batteryRecordId === batteryRecordId),
    );
}

function audits(eventType: string) {
  return mockStore()
    .auditEvents.all()
    .filter((row) => row.eventType === `damage_assessment.${eventType}`);
}

/** Every table but the two a reading may write to. */
function everythingElse(): string {
  return JSON.stringify(
    Object.entries(mockStore())
      .filter(
        ([name]) => name !== "damageAssessments" && name !== "auditEvents",
      )
      .map(([name, table]) => [
        name,
        typeof table === "object" && table !== null && "all" in table
          ? (table as { all(): unknown }).all()
          : null,
      ]),
  );
}

async function recordOf(ctxOf: RequestContext, id: Uuid) {
  const record = await data.batteryRecords.get(ctxOf, id);
  if (record === null) throw new Error(`no record ${id}`);
  return record;
}

describe("a pushed reading — the answer table", () => {
  it("202: records it on the battery, measured, with nobody's name on it", async () => {
    const before = everythingElse();
    const { status, body } = await push(fixtureTesterPayload(TRACTION_SERIAL));
    expect(status).toBe(202);
    const [row, ...others] = readingRows(ID.BATTERY.vehicleTraction);
    expect(others).toEqual([]);
    expect(body).toEqual({ accepted: true, damageAssessmentId: row?.id });
    expect(row).toMatchObject({
      organizationId: ID.ORG.cascade,
      status: "not_assessed",
      assessedCondition: "not_assessed",
      findingTypes: [],
      isAirTransportProhibited: false,
      assessedBy: null,
      confirmedBy: null,
      confirmedAt: null,
      supersedesDamageAssessmentId: null,
      instrumentVendor: "fixture_instruments",
      instrumentModel: "FI-200",
      instrumentSerial: "FI200-FIXTURE-0017",
    });
    // The payload is kept as received, in its own field.
    expect(row?.instrumentReading).toMatchObject({
      received: fixtureTesterPayload(TRACTION_SERIAL),
    });
    // Nothing else in the store moved: no flag, quarantine, clock or ranking.
    expect(everythingElse()).toBe(before);

    const [audit] = audits("reading_recorded").filter(
      (event) => event.entityId === row?.id,
    );
    expect(audit).toMatchObject({
      organizationId: ID.ORG.cascade,
      actorType: "integration",
      actorUserId: null,
      actorLabel: "health-tester",
      entityTable: "damage_assessment",
    });
    expect(JSON.stringify(audit)).not.toMatch(/fire_risk|grade/);
  });

  it("202: the same reading again returns the first row's id and writes nothing", async () => {
    const first = await push(fixtureTesterPayload(TRACTION_SERIAL));
    const rows = mockStore().damageAssessments.all().length;
    const events = mockStore().auditEvents.all().length;
    const again = await push(fixtureTesterPayload(TRACTION_SERIAL));
    expect(again).toEqual(first);
    expect(mockStore().damageAssessments.all()).toHaveLength(rows);
    expect(mockStore().auditEvents.all()).toHaveLength(events);
  });

  it("202: two copies arriving together are one row", async () => {
    const payload = fixtureTesterPayload(TRACTION_SERIAL);
    const [one, two] = await Promise.all([push(payload), push(payload)]);
    expect(one).toEqual(two);
    expect(readingRows(ID.BATTERY.vehicleTraction)).toHaveLength(1);
  });

  it("409: the same tester and time with different content; the first reading stays", async () => {
    await push(fixtureTesterPayload(TRACTION_SERIAL));
    const first = readingRows(ID.BATTERY.vehicleTraction);
    const { status } = await push(
      fixtureTesterPayload(TRACTION_SERIAL, {
        measurements: { state_of_health_percent: 99 },
      }),
    );
    expect(status).toBe(409);
    expect(readingRows(ID.BATTERY.vehicleTraction)).toEqual(first);
    expect(audits("reading_refused")).toHaveLength(1);
  });

  it("422: no battery, and more than one, each saying which", async () => {
    const none = await push(fixtureTesterPayload("NO-SUCH-SERIAL"));
    expect(none.status).toBe(422);
    expect(none.body.detail).toContain("No battery");

    const twin = mockStore()
      .batteryRecords.all()
      .find((row) => row.id === ID.BATTERY.vehicleTraction);
    if (twin === undefined) throw new Error("no BR-0001");
    mockStore().batteryRecords.replaceAll([
      ...mockStore().batteryRecords.all(),
      { ...twin, id: "twin", recordNumber: "BR-9999" },
    ]);
    const several = await push(fixtureTesterPayload(TRACTION_SERIAL));
    expect(several.status).toBe(422);
    expect(several.body.detail).toContain("More than one battery");

    expect(readingRows()).toHaveLength(1);
    const refusals = audits("reading_refused");
    expect(refusals).toHaveLength(2);
    for (const refusal of refusals) {
      expect(refusal).toMatchObject({
        organizationId: ID.ORG.cascade,
        actorType: "integration",
        actorUserId: null,
        entityTable: "health_tester",
        entityId: ID.HEALTH_TESTER.cascade,
      });
      expect(refusal.reason).not.toBeNull();
    }
  });

  it("422: another organization's battery, or the source device's identifier, is no battery", async () => {
    const cascadeTester = {
      tester: { model: "FI-200", serial: "FI200-FIXTURE-0017" },
    };
    for (const identifier of [
      RAINIER_SERIAL,
      "RIDGELINE-SCOOTER-FIXTURE-118",
    ]) {
      const { status, body } = await push(
        fixtureTesterPayload(identifier, cascadeTester),
      );
      expect(status, identifier).toBe(422);
      expect(JSON.stringify(body)).not.toContain(identifier);
    }
  });

  it("settles the organization first: Rainier's tester reads Rainier's BR-0001", async () => {
    const { status } = await push(
      fixtureTesterPayload("BR-0001", {
        tester: { model: "FI-200", serial: FIXTURE_TESTER_SERIAL_RAINIER },
      }),
    );
    expect(status).toBe(202);
    expect(readingRows(ID.BATTERY.rainierScooter)).toHaveLength(1);
    expect(readingRows(ID.BATTERY.vehicleTraction)).toHaveLength(0);
  });

  it("403: a tester nobody registered, in the server log only", async () => {
    const events = mockStore().auditEvents.all().length;
    const { status } = await push(
      fixtureTesterPayload(TRACTION_SERIAL, {
        tester: { model: "FI-200", serial: "FI200-UNKNOWN" },
      }),
    );
    expect(status).toBe(403);
    expect(mockStore().auditEvents.all()).toHaveLength(events);
    expect(warned).toHaveBeenCalledOnce();
  });

  it("401: no signature, the wrong key, or one changed byte", async () => {
    const payload = JSON.stringify(fixtureTesterPayload(TRACTION_SERIAL));
    const unsigned = signed(payload);
    unsigned.headers.delete("X-BMMP-Signature");
    for (const request of [
      unsigned,
      signed(payload, { secret: "another-secret" }),
      signed(payload, { sentAs: payload.replace("91447", "91448") }),
      signed(payload, { sentAs: `${payload} ` }),
    ]) {
      const response = await receiveHealthTesterWebhook(request, NOW);
      expect(response.status).toBe(401);
      expect(response.headers.get("content-type")).toContain(
        "application/problem+json",
      );
      expect(await response.text()).not.toContain(SECRET);
    }
    expect(readingRows()).toHaveLength(1);
  });

  it("400: signed but unreadable, or read in the future", async () => {
    for (const payload of [
      "not json",
      "null",
      "{}",
      fixtureTesterPayload(TRACTION_SERIAL, { readAt: "last Tuesday" }),
      fixtureTesterPayload(TRACTION_SERIAL, {
        measurements: { fire_risk_percent: 3 },
      }),
      fixtureTesterPayload(TRACTION_SERIAL, {
        readAt: "2026-12-23T18:06:00.000Z",
      }),
    ]) {
      expect((await push(payload)).status, JSON.stringify(payload)).toBe(400);
    }
    expect(readingRows()).toHaveLength(1);
  });

  it("413: a body over 64 KB, declared or not", async () => {
    const large = signed("x".repeat(MAX_WEBHOOK_BYTES + 1));
    expect((await receiveHealthTesterWebhook(large, NOW)).status).toBe(413);
    // No content-length, as a chunked body arrives.
    expect(large.headers.get("content-length")).toBeNull();
    const declared = signed("{}");
    declared.headers.set("content-length", String(MAX_WEBHOOK_BYTES + 1));
    expect((await receiveHealthTesterWebhook(declared, NOW)).status).toBe(413);
  });

  it("503: no secret, or no tester connected — it refuses everyone, never accepts everyone", async () => {
    vi.stubEnv("HEALTH_TESTER_WEBHOOK_SECRET", "");
    expect((await push(fixtureTesterPayload(TRACTION_SERIAL))).status).toBe(
      503,
    );
    vi.stubEnv("HEALTH_TESTER_WEBHOOK_SECRET", SECRET);
    connected.tester = null;
    expect((await push(fixtureTesterPayload(TRACTION_SERIAL))).status).toBe(
      503,
    );
    expect(readingRows()).toHaveLength(1);
  });

  it("500: a write that fails part-way leaves no reading behind", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const rows = mockStore().damageAssessments.all().length;
    vi.spyOn(mockStore().auditEvents, "insertAsDefiner").mockRejectedValue(
      new Error("the audit row could not be written"),
    );
    const { status, body } = await push(fixtureTesterPayload(TRACTION_SERIAL));
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("audit row");
    expect(mockStore().damageAssessments.all()).toHaveLength(rows);
  });
});

describe("a fetched reading (Rule 11.26)", () => {
  const get = (who: RequestContext, id: Uuid) =>
    fetchTesterReadingFor(who, id, NO_ATTRIBUTION);

  it("is recorded under the person who pressed the button, once", async () => {
    expect(await get(TECHNICIAN, ID.BATTERY.vehicleTraction)).toEqual({
      outcome: "recorded",
    });
    expect(await get(TECHNICIAN, ID.BATTERY.vehicleTraction)).toEqual({
      outcome: "already_recorded",
    });
    const [row, ...others] = readingRows(ID.BATTERY.vehicleTraction);
    expect(others).toEqual([]);
    // The person fetched it. They did not assess anything.
    expect(row).toMatchObject({ assessedBy: null, confirmedBy: null });
    expect(
      audits("reading_recorded").filter((event) => event.entityId === row?.id),
    ).toMatchObject([
      { actorType: "user", actorUserId: ID.USER.omarTechnician },
    ]);
  });

  it("is the same reading whether it was sent or fetched", async () => {
    await push(fixtureTesterPayload(TRACTION_SERIAL));
    expect(await get(HANDLER, ID.BATTERY.vehicleTraction)).toEqual({
      outcome: "already_recorded",
    });
  });

  it("stores nothing when the tester has nothing, or does not answer", async () => {
    const rows = mockStore().damageAssessments.all().length;
    const events = mockStore().auditEvents.all().length;
    const byNumber = (recordNumber: string) => {
      const row = mockStore()
        .batteryRecords.all()
        .find(
          (record) =>
            record.recordNumber === recordNumber &&
            record.organizationId === ID.ORG.cascade,
        );
      if (row === undefined) throw new Error(`no ${recordNumber}`);
      return row.id;
    };
    expect(await get(HANDLER, byNumber("BR-0009"))).toEqual({
      outcome: "no_reading",
    });
    await expect(get(HANDLER, byNumber("BR-0011"))).rejects.toThrow(
      IntegrationError,
    );
    expect(mockStore().damageAssessments.all()).toHaveLength(rows);
    expect(mockStore().auditEvents.all()).toHaveLength(events);
  });

  it("refuses P2 at the adapter, whatever a screen allowed", async () => {
    await expect(get(MANAGER, ID.BATTERY.vehicleTraction)).rejects.toThrow(
      PermissionError,
    );
    expect(readingRows(ID.BATTERY.vehicleTraction)).toHaveLength(0);
  });

  it("says another organization's battery does not exist", async () => {
    await expect(get(HANDLER, ID.BATTERY.rainierScooter)).rejects.toThrow(
      NotFoundError,
    );
  });

  it("refuses without a tester, for an organization with none, and for a battery not held", async () => {
    const inReview = ID.BATTERY.scuffedNoMatch;
    await expect(get(HANDLER, inReview)).rejects.toThrow(ConflictError);
    mockStore().healthTesters.replaceAll(
      FIXTURES.healthTesters.filter(
        (row) => row.organizationId !== ID.ORG.cascade,
      ),
    );
    await expect(get(HANDLER, ID.BATTERY.vehicleTraction)).rejects.toThrow(
      ConflictError,
    );
    resetMockStore();
    connected.tester = null;
    await expect(get(HANDLER, ID.BATTERY.vehicleTraction)).rejects.toThrow(
      ConflictError,
    );
  });

  function testerAnswering(payload: JsonObject): HealthTesterAdapter {
    return {
      ...fixtureHealthTester,
      fetchReading: () =>
        Promise.resolve(
          fixtureHealthTester.parseWebhook(payload, new Headers()),
        ),
    };
  }

  it("refuses a reading for a different battery, and the battery's own trail says so", async () => {
    connected.tester = testerAnswering(fixtureTesterPayload(SWOLLEN_SERIAL));
    await expect(get(HANDLER, ID.BATTERY.vehicleTraction)).rejects.toThrow(
      "The tester sent a reading for a different battery",
    );
    expect(readingRows(ID.BATTERY.swollenLaptop)).toHaveLength(0);
    expect(audits("reading_refused")).toMatchObject([
      {
        actorUserId: HANDLER.userId,
        entityTable: "battery_record",
        entityId: ID.BATTERY.vehicleTraction,
      },
    ]);
  });

  it("refuses another organization's tester without naming it in this one's log", async () => {
    connected.tester = testerAnswering(
      fixtureTesterPayload(TRACTION_SERIAL, {
        tester: { model: "FI-200", serial: FIXTURE_TESTER_SERIAL_RAINIER },
      }),
    );
    await expect(get(HANDLER, ID.BATTERY.vehicleTraction)).rejects.toThrow(
      "isn't registered to your organization",
    );
    const [refusal] = audits("reading_refused");
    expect(refusal?.organizationId).toBe(ID.ORG.cascade);
    expect(JSON.stringify(refusal)).not.toContain(
      FIXTURE_TESTER_SERIAL_RAINIER,
    );
  });

  it("audits an answer it could not read", async () => {
    connected.tester = testerAnswering(
      fixtureTesterPayload(TRACTION_SERIAL, { measurements: { grade: "A" } }),
    );
    await expect(get(HANDLER, ID.BATTERY.vehicleTraction)).rejects.toThrow(
      IntegrationError,
    );
    expect(audits("reading_refused")).toHaveLength(1);
  });
});

describe("the Measured condition section", () => {
  const section = async (who: RequestContext, id: Uuid) =>
    readMeasuredCondition(who, await recordOf(who, id), "UTC");

  it("shows the seeded reading, the tester and the time — and never the payload", async () => {
    const view = await section(MANAGER, ID.BATTERY.mobilityScooter);
    expect(view?.readings).toHaveLength(1);
    expect(view?.readings[0]?.tester).toBe(
      "Fixture Instruments FI-200, serial number FI200-FIXTURE-0017",
    );
    expect(view?.readings[0]?.measurements.map((row) => row.key)).toEqual([
      "state_of_health_percent",
      "remaining_capacity_ah",
      "internal_resistance_mohm",
      "open_circuit_voltage_v",
      "cycle_count",
    ]);
    expect(JSON.stringify(view)).not.toMatch(/fire_risk|grade|received/);
  });

  it("gives the button to P1, P4 and P6 on a held battery, and to nobody else", async () => {
    const id = ID.BATTERY.mobilityScooter;
    expect((await section(HANDLER, id))?.canFetch).toBe(true);
    expect((await section(TECHNICIAN, id))?.canFetch).toBe(true);
    expect((await section(MANAGER, id))?.canFetch).toBe(false);
    expect(
      (await section(ctx({ userId: ID.USER.samAuditor, role: "auditor" }), id))
        ?.canFetch,
    ).toBe(false);
    expect((await section(HANDLER, ID.BATTERY.scuffedNoMatch))?.canFetch).toBe(
      false,
    );
    connected.tester = null;
    expect((await section(HANDLER, id))?.canFetch).toBe(false);
  });

  it("is not there with no reading and no tester, and stays once there is a reading", async () => {
    mockStore().healthTesters.replaceAll([]);
    expect(await section(HANDLER, ID.BATTERY.vehicleTraction)).toBeNull();
    expect(await section(HANDLER, ID.BATTERY.mobilityScooter)).not.toBeNull();
  });

  it("is newest first, and says how many it is not showing", async () => {
    await pushMany(ID.BATTERY.vehicleTraction, TRACTION_SERIAL, 23);
    const view = await section(HANDLER, ID.BATTERY.vehicleTraction);
    expect(view?.readings).toHaveLength(20);
    expect(view?.total).toBe(23);
    const page = await data.testerReadings.list(HANDLER, {
      batteryRecordId: ID.BATTERY.vehicleTraction,
      limit: 100,
    });
    const times = page.items.map((reading) => reading.readAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("never shows Rainier what Cascade's tester read", async () => {
    const page = await data.testerReadings.list(RAINIER, { limit: 100 });
    expect(page.total).toBe(0);
    await expect(
      recordOf(RAINIER, ID.BATTERY.mobilityScooter),
    ).rejects.toThrow();
  });
});

/** More readings than any reader's page, each newer than every assessment. */
async function pushMany(
  id: Uuid,
  serial: string,
  count: number,
  from = "2026-12-22T00:00:00Z",
) {
  const before = readingRows(id).length;
  for (let index = 0; index < count; index += 1) {
    const { status } = await push(
      fixtureTesterPayload(serial, {
        readAt: new Date(Date.parse(from) + index * 60_000).toISOString(),
        // Every one of them as good as a battery can be.
        measurements: { state_of_health_percent: 100, fire_risk_percent: 0 },
      }),
    );
    expect(status).toBe(202);
  }
  expect(readingRows(id)).toHaveLength(before + count);
}

const MORE_THAN_A_PAGE = 60;

describe("every reader ignores a reading (Rules 11.21, 11.22)", () => {
  it("the assessments contract: never listed, never got, never written, never superseded", async () => {
    const [reading] = readingRows(ID.BATTERY.mobilityScooter);
    if (reading === undefined) throw new Error("no seeded reading");
    const page = await data.damageAssessments.list(MANAGER, { limit: 500 });
    expect(page.items.map((row) => row.id)).not.toContain(reading.id);
    expect(page.total).toBe(page.items.length);
    expect(await data.damageAssessments.get(MANAGER, reading.id)).toBeNull();

    const human = await readCurrentAssessment(
      HANDLER,
      ID.BATTERY.vehicleTraction,
    );
    if (human === null) throw new Error("BR-0001 is assessed");
    await expect(
      data.damageAssessments.append(HANDLER, {
        ...human,
        assessmentMethod: "instrument_reading",
      }),
    ).rejects.toThrow();
    await expect(
      data.damageAssessments.markSuperseded(HANDLER, human.id, reading.id),
    ).rejects.toThrow(NotFoundError);
    await expect(
      data.damageAssessments.markSuperseded(HANDLER, reading.id, human.id),
    ).rejects.toThrow(NotFoundError);
  });

  it("the page and the next re-assessment still see the person's, past a page of readings", async () => {
    const id = ID.BATTERY.vehicleTraction;
    const human = await readCurrentAssessment(HANDLER, id);
    if (human === null) throw new Error("BR-0001 is assessed");
    await pushMany(id, TRACTION_SERIAL, MORE_THAN_A_PAGE);

    expect(await readCurrentAssessment(HANDLER, id)).toEqual(human);
    await recordDamageAssessmentFor(
      HANDLER,
      {
        recordId: id,
        findingTypes: ["swelling"],
        isDefective: false,
        reason: "Case bulging since it was stored.",
        clearingPhotoIntakePhotoId: null,
      },
      NOW,
    );
    const rows = mockStore()
      .damageAssessments.all()
      .filter((row) => row.batteryRecordId === id);
    expect(rows.find((row) => row.id === human.id)?.status).toBe("superseded");
    expect(
      rows.find((row) => row.supersedesDamageAssessmentId === human.id)
        ?.findingTypes,
    ).toEqual(["swelling"]);
    // Append-only: not one reading changed.
    expect(
      readingRows(id).every(
        (row) =>
          row.status === "not_assessed" &&
          row.supersedesDamageAssessmentId === null,
      ),
    ).toBe(true);
  });

  it("the shipment check: a damaged battery with perfect readings is still blocked from air", async () => {
    const record = await recordOf(HANDLER, ID.BATTERY.swollenLaptop);
    const scopeOf = async (containerId: Uuid | null, id: Uuid) => {
      if (containerId === null) throw new Error("not in a container");
      const [scope] = await readContainerScope(MANAGER, [
        await mockStore().containers.getOrThrow(MANAGER, containerId),
      ]);
      const entry = scope?.records.find((row) => row.record.id === id);
      if (scope === undefined || entry === undefined)
        throw new Error("no scope");
      return { facts: admissionFacts(scope, null), air: airSubject(entry) };
    };
    const before = await scopeOf(record.containerId, record.id);
    expect(before.air).toMatchObject({
      isAirTransportProhibited: true,
      ddrFlags: ["damaged"],
    });
    await pushMany(record.id, SWOLLEN_SERIAL, MORE_THAN_A_PAGE);
    expect(await scopeOf(record.containerId, record.id)).toEqual(before);
    expect(await recordOf(HANDLER, record.id)).toEqual(record);
  });

  it("the shipment check: a reading is not an assessment, so the battery still can't ship (Rule 6.1)", async () => {
    const record = await recordOf(HANDLER, ID.BATTERY.rankingLithiumMetal);
    await pushMany(record.id, "CV-LM9-14-0617", 2);
    if (record.containerId === null) throw new Error("BR-0017 is stored");
    const [scope] = await readContainerScope(MANAGER, [
      await mockStore().containers.getOrThrow(MANAGER, record.containerId),
    ]);
    if (scope === undefined) throw new Error("no scope");
    expect(
      admissionFacts(scope, null).contents.find(
        (row) => row.recordId === record.id,
      )?.hasDamageAssessment,
    ).toBe(false);
  });

  it("the ranking and the evidence pack: the same inputs and the same content", async () => {
    const pack = {
      siteKey: null,
      startOn: "2026-01-01",
      endOn: "2026-12-23",
      preparedForMembershipId: null,
    } as const;
    const inputs = await data.hazardRankings.inputs(MANAGER);
    const preview = await readPackPreview(MANAGER, pack, NOW);
    expect(preview.kind).toBe("ready");
    expect(
      inputs.damageAssessments.some(
        (row) => row.assessmentMethod === "instrument_reading",
      ),
    ).toBe(false);

    await pushMany(ID.BATTERY.swollenLaptop, SWOLLEN_SERIAL, MORE_THAN_A_PAGE);
    // Another hour: one tester can't read two batteries at one instant.
    await pushMany(
      ID.BATTERY.mobilityScooter,
      SCOOTER_SERIAL,
      2,
      "2026-12-22T12:00:00Z",
    );
    expect(await data.hazardRankings.inputs(MANAGER)).toEqual(inputs);
    expect(await readPackPreview(MANAGER, pack, NOW)).toEqual(preview);
  });

  it("the domain guards it too, whatever a source hands over", () => {
    const row = (
      overrides: Partial<RankingAssessmentInput>,
    ): RankingAssessmentInput => ({
      id: "human",
      batteryRecordId: "b",
      assessmentMethod: "visual_inspection",
      status: "assessed_damaged",
      findingTypes: ["swelling"],
      assessedAt: "2026-11-01T00:00:00.000Z",
      assessedBy: "u",
      createdAt: "2026-11-01T00:00:00.000Z",
      supersedesDamageAssessmentId: null,
      ...overrides,
    });
    const reading = row({
      id: "reading",
      assessmentMethod: "instrument_reading",
      status: "not_assessed",
      findingTypes: [],
      assessedAt: "2026-12-01T00:00:00.000Z",
    });
    expect(currentAssessment([row({}), reading])?.id).toBe("human");
    expect(currentAssessment([reading])).toBeNull();
  });
});

describe("the seeded pack and ranking", () => {
  afterEach(() => {
    vi.doUnmock("@/data/mock/fixtures/b3-16");
    vi.resetModules();
  });

  it("are the same without the seeded reading, and with one dated before them", async () => {
    const seeds = async (
      readAt: string | null,
    ): Promise<readonly [unknown, unknown]> => {
      vi.resetModules();
      vi.doMock("@/data/mock/fixtures/b3-16", async (importOriginal) => {
        const actual =
          await importOriginal<typeof import("@/data/mock/fixtures/b3-16")>();
        return {
          ...actual,
          damageAssessments:
            readAt === null
              ? []
              : actual.damageAssessments.map((row) => ({
                  ...row,
                  assessedAt: readAt,
                  createdAt: readAt,
                })),
        };
      });
      const evidence = await import("@/data/mock/evidence-seed");
      const ranking = await import("@/data/mock/hazard-ranking-seed");
      return [evidence.EVIDENCE_SEED, ranking.HAZARD_RANKING_SEED];
    };
    const [pack, ranking] = await seeds(null);
    for (const readAt of [
      "2026-12-02T18:20:00.000Z",
      "2026-08-01T00:00:00.000Z",
    ]) {
      const [packWith, rankingWith] = await seeds(readAt);
      expect(packWith).toEqual(pack);
      expect(rankingWith).toEqual(ranking);
    }
  });
});
