import { expect, test, type Page } from "@playwright/test";

import { createContainer, expectDrawnPdf } from "./support/documents-flow";
import { logCleanBattery, tap } from "./support/intake-flow";
import { fixtureIds, storageStateFor } from "./support/roles";

const { BATTERY, CATALOG, DOCUMENT_RENDER } = fixtureIds;

/**
 * Mobility, driven the way a technician drives it — brief 15's e2e; Rules
 * 11.7, 11.10, 11.13–11.20; `UX_SPEC.md` §3.7, §3.16.
 *
 * Everything is a click on what the product renders. A packet a spec issues
 * is its own and supersedes nothing; a battery a spec logs goes into a
 * container the spec made, never a fixture drum (STATE §6).
 */

const PHONE = { width: 375, height: 812 } as const;

/** Rule 11.14's questions, one group at a time — every answer chosen, none preselected. */
async function answerPacket(
  page: Page,
  answers: {
    readonly finding: string;
    readonly protects: "yes" | "no" | "not_sure";
    readonly nonSpillable?: "yes" | "no";
  },
): Promise<void> {
  const sheet = page.locator('[data-packet-sheet="true"]');
  const next = sheet.locator('[data-packet-next="true"]');
  await expect(sheet.locator('[data-packet-step="facts"]')).toBeVisible();
  await next.click();

  await expect(sheet.locator('[data-packet-step="damage"]')).toBeVisible();
  // Nothing preselected (Rule 11.14): no finding is checked yet.
  await expect(
    sheet.locator('[data-packet-finding][data-state="checked"]'),
  ).toHaveCount(0);
  await sheet.locator(`[data-packet-finding="${answers.finding}"]`).click();
  await next.click();

  await sheet.locator('[data-packet-answer="recalled:no"]').click();
  await next.click();

  await sheet
    .locator(`[data-packet-answer="protects:${answers.protects}"]`)
    .click();
  await next.click();

  await sheet.locator('[data-packet-installed="true"]').fill("1");
  await sheet.locator('[data-packet-spares="true"]').fill("0");
  await next.click();

  if (answers.nonSpillable !== undefined) {
    await sheet
      .locator(`[data-packet-answer="non_spillable:${answers.nonSpillable}"]`)
      .click();
    await next.click();
  }

  await expect(sheet.locator('[data-packet-step="device"]')).toBeVisible();
  await next.click();
  await expect(sheet.locator('[data-packet-step="outcome"]')).toBeVisible();
  await sheet.locator('[data-packet-see-outcome="true"]').click();
}

async function openPacketSheet(page: Page, entryId: string): Promise<void> {
  await page.goto(`/catalog/${entryId}`);
  await expect(page.locator("#page-title")).toBeVisible();
  await tap(
    page.locator(`[data-make-air-travel-packet="${entryId}"]`),
    "Make air travel packet",
  );
  await expect(page.locator('[data-packet-sheet="true"]')).toBeVisible();
}

test.describe("P4 — Omar, the technician", () => {
  test.use({ storageState: storageStateFor("p4") });

  test("on a phone, logs a battery into a container, issues its swap record and opens it", async ({
    page,
  }) => {
    test.slow();
    const containerId = await createContainer(page, "swap");
    await page.setViewportSize(PHONE);
    const logged = await logCleanBattery(page, {
      containerId,
      image: "label-scooter.png",
    });
    await expect(page).toHaveURL(new RegExp(`/batteries/${logged.recordId}`));

    // Right after logging, in the header (UX §3.7).
    const button = page.locator(
      `[data-swap-record-slot="header"] [data-swap-record-button="${logged.recordId}"]`,
    );
    await expect(button).toBeVisible();
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
    await tap(button, "Swap record");
    await page.waitForURL(/\/documents\/[^/]+$/);
    await expect(page.locator("#page-title")).toContainText("Swap record");
    // The battery and its work-vehicle answer fill page 1; the lines filled
    // in by hand move whole to page 2.
    await expectDrawnPdf(page, { pageCount: 2 });
  });

  test("makes an air travel packet and issues it", async ({ page }) => {
    await openPacketSheet(page, CATALOG.lm26v50Lfp);
    await answerPacket(page, { finding: "none_observed", protects: "yes" });
    const outcome = page.locator("[data-packet-outcome]");
    await expect(outcome).toHaveAttribute(
      "data-packet-outcome",
      "travels_installed",
    );
    await expect(outcome).toContainText("Travels installed");
    await expect(page.locator('[data-packet-energy="true"]')).toContainText(
      "25.6 V × 50 Ah = 1280 Wh",
    );
    await tap(page.locator('[data-packet-issue="true"]'), "Issue packet");
    await page.waitForURL(/\/documents\/[^/]+$/);
    await expect(page.locator("#page-title")).toContainText(
      "Air travel packet",
    );
    await expectDrawnPdf(page, { pageCount: 2 });
  });

  test("says the battery is swollen: the packet stops, and there is no way past it", async ({
    page,
  }) => {
    await openPacketSheet(page, CATALOG.lm26v50Lfp);
    await answerPacket(page, { finding: "swelling", protects: "yes" });
    const stopped = page.locator('[data-packet-stopped="true"]');
    await expect(stopped).toBeVisible();
    await expect(stopped).toContainText(
      "A damaged battery can't fly, even inside the device.",
    );
    await expect(page.locator('[data-packet-stop="damage"]')).toBeVisible();
    await expect(
      page.locator('[data-packet-no-way-past="true"]'),
    ).toBeVisible();
    // A HardBlockNotice replaces the button: there is nothing to press.
    await expect(page.locator('[data-packet-issue="true"]')).toHaveCount(0);
    await expect(
      page.locator('[data-hard-block-notice="air-travel-packet"]'),
    ).toBeVisible();
  });

  test("stops LM-25V17 taken out of the device: Not allowed under this rule", async ({
    page,
  }) => {
    await openPacketSheet(page, CATALOG.lm25v17Li);
    await answerPacket(page, { finding: "none_observed", protects: "no" });
    await expect(page.locator("[data-packet-outcome]")).toHaveAttribute(
      "data-packet-outcome",
      "not_allowed",
    );
    await expect(page.locator('[data-packet-issue="true"]')).toHaveCount(0);
  });

  test("is still refused /audit and /obligations", async ({ page }) => {
    for (const route of ["/audit", "/obligations"]) {
      await page.goto(route);
      await expect(page).toHaveURL((url) => url.pathname === "/");
    }
  });
});

test.describe("P2 — Marta reads both documents and makes neither", () => {
  test.use({ storageState: storageStateFor("p2") });

  test("opens the swap record and the air travel packet", async ({ page }) => {
    await page.goto(`/documents/${DOCUMENT_RENDER.cascadeSwapRecord}`);
    await expect(page.locator("#page-title")).toContainText("Swap record");
    await expect(page.locator('[data-swap-record-page="true"]')).toContainText(
      "This is not a shipping paper.",
    );

    await page.goto(`/documents/${DOCUMENT_RENDER.cascadeAirTravelPacket}`);
    await expect(page.locator("#page-title")).toContainText(
      "Air travel packet",
    );
    await expect(
      page.locator('[data-air-travel-packet-page="true"]'),
    ).toContainText("Travels installed");
  });

  test("has no control to make either", async ({ page }) => {
    await page.goto(`/batteries/${BATTERY.mobilityScooter}?tab=documents`);
    await expect(page.locator("#page-title")).toBeVisible();
    await expect(page.locator("[data-swap-record-button]")).toHaveCount(0);

    await page.goto(`/catalog/${CATALOG.lm26v50Lfp}`);
    await expect(page.locator("#page-title")).toBeVisible();
    await expect(
      page.locator(`[data-air-travel-section="${CATALOG.lm26v50Lfp}"]`),
    ).toBeVisible();
    await expect(page.locator("[data-make-air-travel-packet]")).toHaveCount(0);
  });
});
