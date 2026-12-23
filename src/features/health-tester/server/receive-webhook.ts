import "server-only";

import { data } from "@/data";
import { acceptReading, READING_REFUSAL_REASONS } from "@/domain/health-tester";
import {
  authorizeWebhook,
  WEBHOOK_SIGNATURE_HEADER,
} from "@/lib/auth/webhook-signature";
import {
  healthTester,
  isHealthTesterError,
  type HealthTesterReading,
} from "@/lib/health-tester";

/**
 * `POST /api/webhooks/health-tester`, served — `TECHNICAL_SPEC.md` §7.2,
 * §12.4; Rules 11.21–11.25.
 *
 * No session reaches this route and `src/proxy.ts` skips `/api`, so **its own
 * signature check is the only guard there is**. It runs on the raw bytes,
 * before anything is parsed.
 *
 * A refusal says what was wrong with the reading and never describes a
 * battery, an organization or another reading. The 4xx answers are errors the
 * sender can act on, so none is a `500` a tester would retry forever.
 */

export const WEBHOOK_PATH = "/api/webhooks/health-tester";

/** `TECHNICAL_SPEC.md` §12.4. A reading is a few hundred bytes. */
export const MAX_WEBHOOK_BYTES = 64 * 1024;

type WebhookProblemCode =
  | "NOT_CONFIGURED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "CONFLICT"
  | "UNMATCHED"
  | "TOO_LARGE"
  | "INTEGRATION";

/** RFC 9457. No stack, no hint of the secret, and a reference only where there is one to look up. */
function problem(
  status: number,
  code: WebhookProblemCode,
  title: string,
  detail: string,
  correlationId: string,
): Response {
  return new Response(
    JSON.stringify({
      type: "about:blank",
      title,
      status,
      code,
      detail,
      instance: WEBHOOK_PATH,
      ...(status >= 500 ? { correlationId } : {}),
    }),
    {
      status,
      headers: {
        "content-type": "application/problem+json; charset=utf-8",
        "cache-control": "no-store",
      },
    },
  );
}

/** The body's bytes, or null once there are more than the route takes. */
async function readBody(request: Request): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_WEBHOOK_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (reader !== undefined) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_WEBHOOK_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export async function receiveHealthTesterWebhook(
  request: Request,
  now: string = new Date().toISOString(),
): Promise<Response> {
  const correlationId = crypto.randomUUID();
  /** Where no organization is known, the server log is the only record (§12.4). */
  const log = (reason: string, details: Record<string, unknown> = {}) =>
    console.warn(
      `[health-tester] refused: ${reason} (correlationId=${correlationId})`,
      details,
    );

  const tester = healthTester();
  if (tester === null) {
    return problem(
      503,
      "NOT_CONFIGURED",
      "No health tester is connected",
      "This deployment has no health tester connected, so no reading is accepted.",
      correlationId,
    );
  }

  const body = await readBody(request);
  if (body === null) {
    log("body too large");
    return problem(
      413,
      "TOO_LARGE",
      "The reading is too large",
      `A reading may be up to ${MAX_WEBHOOK_BYTES / 1024} KB. Nothing was recorded.`,
      correlationId,
    );
  }

  const authorization = authorizeWebhook(
    body,
    request.headers.get(WEBHOOK_SIGNATURE_HEADER),
  );
  if (authorization === "unconfigured") {
    return problem(
      503,
      "NOT_CONFIGURED",
      "The health tester is not configured",
      "This deployment has no webhook secret, so it accepts readings from nobody.",
      correlationId,
    );
  }
  if (authorization === "refused") {
    log("signature");
    return problem(
      401,
      "UNAUTHENTICATED",
      "Not authorized",
      "The signature was missing or did not match the body.",
      correlationId,
    );
  }

  let sent: HealthTesterReading;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    sent = tester.parseWebhook(JSON.parse(text), request.headers);
  } catch (error) {
    // `JSON.parse` throws SyntaxError and a bad encoding throws TypeError.
    // Anything else is a defect here, not a bad reading.
    if (
      !(error instanceof SyntaxError) &&
      !(error instanceof TypeError) &&
      !(isHealthTesterError(error) && error.code === "malformed")
    ) {
      return failed(error, correlationId);
    }
    log("unreadable");
    return unreadable(correlationId);
  }

  const accepted = acceptReading(sent, now);
  if (!accepted.ok) {
    log(accepted.reason);
    return accepted.reason === "read_in_future"
      ? problem(
          400,
          "VALIDATION",
          "The read time is in the future",
          "Check the tester's clock and send the reading again. Nothing was recorded.",
          correlationId,
        )
      : unreadable(correlationId);
  }

  try {
    const receipt = await data.testerReadings.receivePush(
      { integration: "health-tester", correlationId },
      accepted.reading,
      now,
    );
    switch (receipt.kind) {
      case "recorded":
      case "already_recorded":
        return Response.json(
          { accepted: true, damageAssessmentId: receipt.damageAssessmentId },
          { status: 202, headers: { "cache-control": "no-store" } },
        );
      case "not_registered":
        log("tester not registered", {
          vendorCode: accepted.reading.vendorCode,
          instrumentSerial: accepted.reading.instrumentSerial,
        });
        return problem(
          403,
          "FORBIDDEN",
          "The tester is not registered",
          "This tester isn't registered to an organization. Nothing was recorded.",
          correlationId,
        );
      case "refused":
        return receipt.reason === "different_reading"
          ? problem(
              409,
              "CONFLICT",
              "A different reading is already on file",
              READING_REFUSAL_REASONS.different_reading,
              correlationId,
            )
          : problem(
              422,
              "UNMATCHED",
              "The reading matches no single battery",
              READING_REFUSAL_REASONS[receipt.reason],
              correlationId,
            );
    }
  } catch (error) {
    return failed(error, correlationId);
  }
}

function unreadable(correlationId: string): Response {
  return problem(
    400,
    "VALIDATION",
    "The reading could not be read",
    "It must name the tester, its serial number, the battery and the time it was read, and carry at least one measurement this product records. Nothing was recorded.",
    correlationId,
  );
}

function failed(error: unknown, correlationId: string): Response {
  console.error(
    `[health-tester] the reading was not recorded (correlationId=${correlationId})`,
    error,
  );
  return problem(
    500,
    "INTEGRATION",
    "The reading was not recorded",
    "Something went wrong on our side. Send the reading again; a reading already recorded is not recorded twice.",
    correlationId,
  );
}
