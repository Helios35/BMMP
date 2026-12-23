import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  authorizeWebhook,
  signWebhookBody,
} from "@/lib/auth/webhook-signature";

/**
 * The health tester's signature — `TECHNICAL_SPEC.md` §7.2, §12.4: HMAC-SHA256
 * over the raw bytes, `sha256=<64 lower-case hex digits>`. Unset is not open.
 */

const SECRET = "unit-test-secret";
const body = (text: string) => new TextEncoder().encode(text);
const BODY = body('{"battery":"SERIAL-1"}');

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("authorizeWebhook", () => {
  it("accepts HMAC-SHA256 of the raw bytes", () => {
    const digest = createHmac("sha256", SECRET).update(BODY).digest("hex");
    expect(signWebhookBody(BODY, SECRET)).toBe(`sha256=${digest}`);
    expect(authorizeWebhook(BODY, `sha256=${digest}`, SECRET)).toBe(
      "authorized",
    );
  });

  it("refuses one changed byte, even where the JSON means the same", () => {
    const signature = signWebhookBody(BODY, SECRET);
    for (const changed of [
      '{"battery":"SERIAL-2"}',
      '{"battery": "SERIAL-1"}',
    ]) {
      expect(authorizeWebhook(body(changed), signature, SECRET)).toBe(
        "refused",
      );
    }
  });

  it("refuses a missing, unprefixed, upper-case, short or wrongly keyed signature", () => {
    const signature = signWebhookBody(BODY, SECRET);
    const digest = signature.slice("sha256=".length);
    for (const presented of [
      null,
      "",
      digest,
      `sha256=${digest.toUpperCase()}`,
      signature.slice(0, -1),
      `${signature}0`,
      `sha1=${digest}`,
      signWebhookBody(BODY, "another-secret"),
    ]) {
      expect(authorizeWebhook(BODY, presented, SECRET), String(presented)).toBe(
        "refused",
      );
    }
  });

  it("is unconfigured with no secret, whatever is presented", () => {
    vi.stubEnv("HEALTH_TESTER_WEBHOOK_SECRET", "");
    expect(authorizeWebhook(BODY, signWebhookBody(BODY, SECRET))).toBe(
      "unconfigured",
    );
    // Signed with the empty string an unset secret would be.
    expect(authorizeWebhook(BODY, signWebhookBody(BODY, ""), "  ")).toBe(
      "unconfigured",
    );
  });
});
