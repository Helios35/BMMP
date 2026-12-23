import { expect, test, type Page } from "@playwright/test";

import { E2E_CRON_SECRET } from "./support/cron";
import { tap } from "./support/intake-flow";
import { fixtureIds, storageStateFor } from "./support/roles";

/**
 * Fire-code quantities and the evidence pack from the outside — `UX_SPEC.md`
 * §3.4, §3.9, §3.14, §3.17, §3.20; Rules 9.6–9.14; brief b1b-14.
 *
 * **Cascade's Tumwater site is an indoor storage area with its permit, so
 * nothing alerts by default.** The one describe that changes it runs serial
 * and **always switches it back**; every other spec asserts shapes, never an
 * alert count. Packs made here supersede the last pack of their scope and
 * period, so a retry is harmless. Olympic is never touched.
 */

const { DOCUMENT_RENDER } = fixtureIds;

/** How long an issue may take to render and store its PDF. */
const RENDER_WAIT = 60_000;

/** Nothing a fire-code screen or a pack prints may read as a chance of anything (Rule 9.13). */
const NO_CHANCE = /probab|likelihood|chance|premium|insurable|\bcompliant\b/iu;

const panel = (page: Page) => page.locator("[data-fire-code-panel]").first();

/** Record Tumwater's method through Settings — the dialog prefills the current entry. */
async function recordMethod(page: Page, method: string, note: string) {
  await page.goto("/settings/organization");
  const edit = page.locator("button[data-fire-code-edit]").first();
  await edit.scrollIntoViewIfNeeded();
  await tap(edit, "Record method and permit");
  const dialog = page.locator("[data-fire-code-dialog]");
  await expect(dialog).toBeVisible();
  await dialog.locator('[data-fire-code-method="true"]').click();
  await page.getByRole("option", { name: method }).click();
  await dialog.locator('[data-fire-code-note="true"]').fill(note);
  await dialog.locator('[data-fire-code-save="true"]').click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

test.describe
  .serial("P2 — Tumwater's method and permit, and a limit crossed", () => {
  test.use({ storageState: storageStateFor("p2") });

  test("records the method and permit, and the panel shows the version in force and its citation", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await recordMethod(
      page,
      "Indoor storage area",
      "e2e: confirmed from the permit on the wall.",
    );
    const site = page.locator("[data-site-fire-code]").first();
    await expect(site.locator("[data-site-fire-code-version]")).toContainText(
      "WAC 51-54A-0322",
    );
    await expect(site.locator("[data-site-fire-code-permit]")).toContainText(
      "TUM-FP-2026-0193",
    );

    await page.goto("/containers");
    await expect(panel(page)).toBeVisible();
    await expect(
      panel(page).locator('[data-fire-code-version="true"]'),
    ).toHaveText(/WAC 51-54A-0322 \(\d{4}-\d{2}-\d{2}\)/u);
    await expect(panel(page)).toContainText("Indoor storage area");
    // The permit threshold reads Permit on file, with the number (Rule 9.9).
    await expect(
      panel(page).locator('[data-fire-code-permit="permit_on_file"]'),
    ).toContainText("TUM-FP-2026-0193");
    await expect(
      panel(page).locator('[data-fire-code-not-checked="true"]'),
    ).toContainText("Not checked by the platform");
    await expect(
      panel(page).locator('[data-fire-code-taken-at="true"]'),
    ).not.toBeEmpty();
    await expect(panel(page)).not.toContainText(NO_CHANCE);
  });

  test("switches to limited containers, sees Over and a critical alert on /, then switches back", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    try {
      await recordMethod(
        page,
        "Limited indoor storage in containers",
        "e2e: checking the limited-containers reading.",
      );
      await page.goto("/containers");
      await expect(panel(page)).toContainText(
        "Limited indoor storage in containers",
      );
      const total = panel(page).locator('[data-fire-code-subject="site"]');
      await expect(total).toHaveAttribute("data-fire-code-state", "over");
      await expect(total).toContainText("cu ft");
      await expect(total).toContainText("WAC 51-54A-0322");

      await page.goto("/");
      const critical = page.locator(
        '[data-alert-type="storage_volume"][data-intent="critical"]',
      );
      await expect(critical.first()).toBeVisible();
      await expect(critical.first()).toContainText("over a fire-code limit");
      await expect(critical.first()).toContainText("Nothing is blocked");
      await expect(
        critical.first().getByRole("link", { name: "View containers" }),
      ).toHaveAttribute("href", "/containers");
    } finally {
      await recordMethod(
        page,
        "Indoor storage area",
        "e2e: back to the storage area.",
      );
    }
    await page.goto("/containers");
    await expect(panel(page)).toContainText("Indoor storage area");
    await expect(
      panel(page).locator('[data-fire-code-subject="site"]'),
    ).toHaveCount(0);
  });
});

test.describe("P2 — the evidence pack", () => {
  test.use({ storageState: storageStateFor("p2") });

  test('makes and issues a pack, and it shows "Not held here" for the plan, inspections and training', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto("/audit?tab=packs");
    await tap(
      page.locator('button[data-make-evidence-pack="true"]'),
      "Make evidence pack",
    );
    const dialog = page.locator("[data-evidence-pack-dialog]");
    await expect(dialog).toBeVisible();
    await dialog
      .locator('[data-evidence-pack-start="true"]')
      .fill("2026-02-01");
    await dialog.locator('[data-evidence-pack-end="true"]').fill("2026-03-31");
    await dialog.locator('[data-evidence-pack-preview="true"]').click();
    // Every T-74 section, as filled or a gap, before anything is issued.
    await expect(dialog.locator("[data-pack-section]")).toHaveCount(13, {
      timeout: 30_000,
    });
    for (const section of ["training", "emergency_plan", "inspections"]) {
      await expect(
        dialog.locator(`[data-pack-section="${section}"]`),
      ).toHaveAttribute("data-pack-section-status", "not_held");
    }
    await expect(
      dialog.locator('[data-evidence-pack-opening="true"]'),
    ).toContainText("It is not a certificate of compliance");
    await dialog.locator('[data-evidence-pack-issue="true"]').click();
    const issued = dialog.locator("[data-evidence-pack-issued]");
    await expect(issued).toBeVisible({ timeout: RENDER_WAIT });
    await issued.click();
    await page.waitForURL(/\/documents\//u);

    const content = page.locator("[data-evidence-pack-content]");
    await expect(content).toBeVisible();
    for (const section of ["training", "emergency_plan", "inspections"]) {
      await expect(
        content.locator(`[data-pack-section="${section}"]`),
      ).toContainText("Not held here");
    }
    await expect(content).not.toContainText(NO_CHANCE);
  });
});

test.describe("P5 — the pack prepared for Sam's grant", () => {
  test.use({ storageState: storageStateFor("p5") });

  test("opens it from Evidence packs, with no live control", async ({
    page,
  }) => {
    await page.goto("/audit?tab=packs");
    // Make evidence pack renders, disabled with the reason (E-8a).
    await expect(
      page.locator('button[data-make-evidence-pack="true"]'),
    ).toHaveAttribute("aria-disabled", "true");
    await page.goto(`/documents/${DOCUMENT_RENDER.cascadeEvidencePack}`);
    await expect(page.locator("[data-document-refused]")).toHaveCount(0);
    await expect(page.locator("[data-evidence-pack-page]")).toBeVisible();
    await expect(page.locator("[data-evidence-pack-page]")).toContainText(
      "This pack lists records held in this platform",
    );
    await expect(
      page.locator('[data-pack-section="inspections"]'),
    ).toContainText("Not held here");
  });
});

test.describe("P1 — the reading, and no pack", () => {
  test.use({ storageState: storageStateFor("p1") });

  test("sees the Fire code panel on /containers with no live controls", async ({
    page,
  }) => {
    await page.goto("/containers");
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).toContainText("WAC 51-54A-0322");
    await expect(page.locator('[data-fire-code-check-now="true"]')).toHaveCount(
      0,
    );
  });

  test("is refused a pack, citing Rule 9.14", async ({ page }) => {
    await page.goto(`/documents/${DOCUMENT_RENDER.cascadeEvidencePack}`);
    await expect(page.locator('[data-document-refused="9.14"]')).toBeVisible();
    await expect(page.locator("[data-evidence-pack-page]")).toHaveCount(0);
    const pdf = await page.request.get(
      `/api/documents/${DOCUMENT_RENDER.cascadeEvidencePack}/pdf`,
    );
    expect(pdf.status()).toBe(403);
  });
});

test.describe("the fire-code-quantities job", () => {
  test("refuses without the job secret, as problem+json", async ({
    request,
  }) => {
    const attempts: readonly Record<string, string>[] = [
      {},
      { authorization: "Bearer not-the-secret" },
      { authorization: E2E_CRON_SECRET },
    ];
    for (const headers of attempts) {
      const response = await request.post("/api/jobs/fire-code-quantities", {
        headers,
      });
      expect(response.status()).toBe(401);
      expect(response.headers()["content-type"]).toContain(
        "application/problem+json",
      );
    }
  });
});
