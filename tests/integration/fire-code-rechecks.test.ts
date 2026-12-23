import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RequestContext } from "@/data/contracts/context";
import * as ID from "@/data/mock/fixtures/ids";

import { NO_ATTRIBUTION, ctx } from "./document-support";

/**
 * The re-check after a container write, through the Server Action itself —
 * Rule 9.10. Only what needs a live request is replaced: the guard, the
 * denial writer and Next's own `headers` and `revalidatePath`.
 * (The void's and the departure's re-checks are asserted beside those writes,
 * in `intake-actions` and `document-engine`.)
 */

const MANAGER = ctx({ userId: ID.USER.martaManager, role: "facility_manager" });
const guardState: { ctx: RequestContext } = { ctx: MANAGER };

vi.mock("@/lib/auth/guard", () => ({
  requireWrite: () => Promise.resolve({ ok: true, ctx: guardState.ctx }),
}));
vi.mock("@/lib/auth/record-denial", () => ({
  recordNotFound: () => Promise.resolve(),
  recordRouteDenial: () => Promise.resolve(),
  recordWriteDenial: () => Promise.resolve(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
}));

const actions = await import("@/features/containers/actions");
const { data } = await import("@/data");
const { mockStore, resetMockStore } = await import("@/data/mock");
const { siteKeyOf } = await import("@/domain/storage/sites");

beforeEach(() => {
  resetMockStore();
});

function storageVolumeAlerts() {
  return mockStore()
    .alerts.all()
    .filter(
      (row) =>
        row.organizationId === ID.ORG.cascade &&
        row.alertType === "storage_volume",
    );
}

async function switchToLimitedContainers() {
  const address = (await data.organizations.get(MANAGER, ID.ORG.cascade))
    ?.primaryAddress;
  if (address === undefined) throw new Error("no Cascade");
  await data.siteFireProfiles.record(MANAGER, {
    siteKey: siteKeyOf(address),
    siteAddress: address,
    storageMethod: "limited_indoor_containers",
    permit: null,
    note: "Test switch.",
    at: new Date().toISOString(),
    attribution: NO_ATTRIBUTION,
  });
}

describe("a container write re-checks the fire-code reading (Rule 9.10)", () => {
  it("raises the site's alerts after a write that succeeded", async () => {
    await switchToLimitedContainers();
    expect(storageVolumeAlerts()).toHaveLength(0);
    const created = await actions.createContainer({
      containerType: "light_category_sound",
      storageLocation: "Bay 9",
    });
    expect(created.ok).toBe(true);
    expect(storageVolumeAlerts().length).toBeGreaterThan(0);
  });

  it("checks nothing after a write that was refused", async () => {
    await switchToLimitedContainers();
    const refused = await actions.createContainer({
      containerType: "light_category_sound",
      storageLocation: "",
    });
    expect(refused.ok).toBe(false);
    expect(storageVolumeAlerts()).toHaveLength(0);
  });
});
