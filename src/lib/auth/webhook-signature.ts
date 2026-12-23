import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The HMAC on `POST /api/webhooks/health-tester` — `TECHNICAL_SPEC.md` §7.2,
 * §12.4.
 *
 * HMAC-SHA256 over the **raw bytes** of the body, sent as
 * `X-BMMP-Signature: sha256=<64 lower-case hex digits>`. It is checked before
 * anything is parsed. As with `CRON_SECRET`, **unset is not open**: with no
 * secret configured the route refuses everyone.
 */
export type WebhookAuthorization = "unconfigured" | "refused" | "authorized";

export const WEBHOOK_SIGNATURE_HEADER = "x-bmmp-signature";

const SIGNATURE = /^sha256=([0-9a-f]{64})$/;

export function signWebhookBody(body: Uint8Array, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

export function authorizeWebhook(
  body: Uint8Array,
  signatureHeader: string | null,
  secret: string | undefined = process.env.HEALTH_TESTER_WEBHOOK_SECRET,
): WebhookAuthorization {
  const configured = secret?.trim() ?? "";
  if (configured === "") return "unconfigured";
  const presented = (signatureHeader ?? "").trim();
  if (!SIGNATURE.test(presented)) return "refused";
  return timingSafeEqual(
    Buffer.from(presented),
    Buffer.from(signWebhookBody(body, configured)),
  )
    ? "authorized"
    : "refused";
}
