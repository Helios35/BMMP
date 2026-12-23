import { createHmac } from "node:crypto";

import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "@playwright/test";

import { E2E_HEALTH_TESTER_SECRET } from "./support/health-tester";
import { tap } from "./support/intake-flow";
import { fixtureIds, storageStateFor } from "./support/roles";

const { BATTERY } = fixtureIds;

/**
 * The health tester socket on the built server — brief b3-16's e2e; Rules
 * 11.21–11.26; `UX_SPEC.md` §3.7; `TECHNICAL_SPEC.md` §12.4.
 *
 * A push here is what a tester sends: a signed body and nothing else. The whole
 * answer table is in `tests/integration/health-tester.test.ts`.
 */

const WEBHOOK = "/api/webhooks/health-tester";
const PHONE = { width: 375, height: 812 } as const;

/** Registered to Cascade in the seeded data. */
const CASCADE_TESTER = { model: "FI-200", serial: "FI200-FIXTURE-0017" };

/**
 * One reading as the fixture tester words it. **It always carries a fire-risk
 * percentage and a grade**, and no page may ever show either (Rule 10.3).
 */
function payload(
  battery: string,
  readAt: string,
  stateOfHealth: number,
): string {
  return JSON.stringify({
    tester: CASCADE_TESTER,
    battery,
    readAt,
    measurements: {
      state_of_health_percent: stateOfHealth,
      cycle_count: 77,
      fire_risk_percent: 1,
      grade: "A",
    },
  });
}

function push(
  request: APIRequestContext,
  body: string,
  secret: string = E2E_HEALTH_TESTER_SECRET,
): Promise<APIResponse> {
  return request.post(WEBHOOK, {
    headers: {
      "content-type": "application/json",
      "x-bmmp-signature": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
    },
    data: Buffer.from(body),
  });
}

const section = (page: Page) =>
  page.locator('[data-measured-condition="true"]');
const readings = (page: Page) => page.locator("[data-tester-reading]");
/** The Identity card's row, a person's judgment (Rule 2.27). */
const assessedCondition = (page: Page) =>
  page
    .locator("dt", { hasText: /^Assessed condition/ })
    .locator("xpath=following-sibling::dd[1]");

async function openBattery(page: Page, id: string): Promise<void> {
  await page.goto(`/batteries/${id}`);
  await expect(page.locator("#page-title")).toBeVisible();
}

async function expectNoGradeOrRisk(page: Page): Promise<void> {
  const html = await page.content();
  expect(html).not.toMatch(/fire_risk|"grade"|\\"grade\\"/);
}

test.describe("a reading the tester sends", () => {
  test.use({ storageState: storageStateFor("p2") });

  test("lands on the battery as measured condition, with the tester named, and P2 has no button", async ({
    page,
    request,
  }) => {
    const id = BATTERY.rankingAlkaline;
    await openBattery(page, id);
    const assessed = await assessedCondition(page).innerText();

    const body = payload("BC-AA24-23-0218", "2026-12-18T15:30:00Z", 64);
    const sent = await push(request, body);
    expect(sent.status()).toBe(202);
    const receipt = (await sent.json()) as { damageAssessmentId: string };
    // Sent again, it is the same reading.
    expect(await (await push(request, body)).json()).toEqual(receipt);

    await openBattery(page, id);
    const reading = page.locator(
      `[data-tester-reading="${receipt.damageAssessmentId}"]`,
    );
    await expect(reading).toHaveCount(1);
    await expect(section(page)).toContainText("Measured condition");
    await expect(section(page)).toContainText(
      "It doesn't change the assessed condition.",
    );
    await expect(
      reading.locator('[data-measurement="state_of_health_percent"]'),
    ).toHaveText("64");
    await expect(reading).toContainText("State of health (%)");
    await expect(reading).toContainText(
      "Fixture Instruments FI-200, serial number FI200-FIXTURE-0017",
    );
    expect(await assessedCondition(page).innerText()).toBe(assessed);
    await expect(page.locator("[data-get-reading]")).toHaveCount(0);
    await expectNoGradeOrRisk(page);

    // History names it as a tester's reading, once, never as an assessment.
    await page.goto(`/batteries/${id}?tab=history`);
    const entry = page.locator("[data-trail-source] > li", {
      hasText: "Tester reading recorded",
    });
    await expect(entry).toHaveCount(1);
    await expect(entry).toContainText("Fixture Instruments FI-200");
    await expect(entry).not.toContainText("Condition assessed");
    await expectNoGradeOrRisk(page);
  });

  test("is refused without its signature, or with one byte changed", async ({
    request,
  }) => {
    const body = payload("BC-AA24-23-0218", "2026-12-18T16:30:00Z", 64);
    const unsigned = await request.post(WEBHOOK, { data: Buffer.from(body) });
    expect(unsigned.status()).toBe(401);
    expect((await push(request, body, "not-the-secret")).status()).toBe(401);

    const signature = createHmac("sha256", E2E_HEALTH_TESTER_SECRET)
      .update(body)
      .digest("hex");
    const changed = await request.post(WEBHOOK, {
      headers: { "x-bmmp-signature": `sha256=${signature}` },
      data: Buffer.from(body.replace(":64", ":65")),
    });
    expect(changed.status()).toBe(401);
    expect(changed.headers()["content-type"]).toContain(
      "application/problem+json",
    );
    expect((await request.get(WEBHOOK)).status()).toBe(405);
  });

  test("a damaged battery with a perfect reading is still blocked from air", async ({
    page,
    request,
  }) => {
    const sent = await push(
      request,
      payload("HML58-FIXTURE-7781", "2026-12-18T17:30:00Z", 100),
    );
    expect(sent.status()).toBe(202);
    await openBattery(page, BATTERY.swollenLaptop);
    await expect(readings(page).first()).toBeVisible();
    await expect(page.locator("main").first()).toContainText(
      "barred from air transport",
    );
    await expect(assessedCondition(page)).not.toContainText("Not assessed");
  });
});

test.describe("P4 — Omar, the technician", () => {
  test.use({ storageState: storageStateFor("p4") });

  test("on a phone, gets a reading for the scooter pack, and the assessed condition doesn't change", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openBattery(page, BATTERY.mobilityScooter);
    const assessed = await assessedCondition(page).innerText();
    const before = await readings(page).count();
    expect(before).toBeGreaterThanOrEqual(1);

    await tap(page.locator("[data-get-reading]"), "Get reading");
    const outcome = page.locator("[data-get-reading-outcome]");
    await expect(outcome).toBeVisible();
    // The server keeps the first attempt's reading, so a retry finds it on file.
    if (testInfo.retry === 0) {
      await expect(outcome).toHaveText("Reading recorded.");
      await expect(readings(page)).toHaveCount(before + 1);
    }
    expect(await assessedCondition(page).innerText()).toBe(assessed);

    // The tester gives the same reading until it reads the battery again.
    await tap(page.locator("[data-get-reading]"), "Get reading");
    await expect(outcome).toHaveText(
      "The tester's latest reading is already on file.",
    );
    // Nothing runs off the side of a phone.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expectNoGradeOrRisk(page);
  });

  test("is told why when the tester has nothing, and when it doesn't answer", async ({
    page,
  }) => {
    await openBattery(page, BATTERY.recallBrandModel);
    await expect(readings(page)).toHaveCount(0);
    await tap(page.locator("[data-get-reading]"), "Get reading");
    await expect(page.locator("[data-get-reading-outcome]")).toHaveText(
      "The tester has no reading for this battery. Nothing was recorded.",
    );
    await expect(readings(page)).toHaveCount(0);

    await openBattery(page, BATTERY.recalledQuarantined);
    await tap(page.locator("[data-get-reading]"), "Get reading");
    await expect(page.locator("[data-get-reading-error]")).toContainText(
      "The health tester didn't answer",
    );
    await expect(readings(page)).toHaveCount(0);
  });
});

test.describe("P1 at Rainier", () => {
  test.use({ storageState: storageStateFor("p1Rainier") });

  test("never sees Cascade's readings, on the same record number or by address", async ({
    page,
    request,
  }) => {
    // Cascade's tester names a record number both organizations have.
    const sent = await push(
      request,
      payload("BR-0001", "2026-12-18T18:30:00Z", 88),
    );
    expect(sent.status()).toBe(202);

    await openBattery(page, BATTERY.rainierScooter);
    await expect(section(page)).toBeVisible();
    await expect(
      page.locator('[data-measurement="state_of_health_percent"]', {
        hasText: "88",
      }),
    ).toHaveCount(0);
    await expect(section(page)).not.toContainText("FI200-FIXTURE-0017");

    await page.goto(`/batteries/${BATTERY.mobilityScooter}`);
    await expect(section(page)).toHaveCount(0);
    expect(await page.content()).not.toContain("FI200-FIXTURE-0017");
  });
});
