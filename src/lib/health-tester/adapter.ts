import type { HealthTesterReading } from "@/domain/health-tester";

/**
 * The health tester's contract — `TECHNICAL_SPEC.md` §12.4; Rules 11.21–11.26.
 *
 * Two directions, one shape: `parseWebhook` reads what a tester sent, and
 * `fetchReading` asks the tester for one battery's reading. An adapter reports
 * what the tester said. Whose reading it is and which battery it belongs to
 * are the domain's questions, never the adapter's.
 *
 * One file per tester under `providers/` and one entry in the selector.
 * **Nothing outside this folder names a tester's maker**, and none is chosen
 * until Gate 3.
 */

export type { HealthTesterReading };

export interface HealthTesterAdapter {
  readonly code: string;
  /** Throws `malformed` for a body that isn't this tester's reading. */
  parseWebhook(body: unknown, headers: Headers): HealthTesterReading;
  /** Throws `no_reading` when the tester has none for the identifier. */
  fetchReading(deviceIdentifier: string): Promise<HealthTesterReading>;
}

export const HEALTH_TESTER_ERROR_CODES = [
  "no_reading",
  "malformed",
  "source_unavailable",
  "timeout",
] as const;

export type HealthTesterErrorCode = (typeof HEALTH_TESTER_ERROR_CODES)[number];

/** The one error an adapter throws. */
export class HealthTesterError extends Error {
  readonly code: HealthTesterErrorCode;

  constructor(
    code: HealthTesterErrorCode,
    message: string,
    options: { readonly cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
  }
}

export function isHealthTesterError(
  value: unknown,
): value is HealthTesterError {
  return value instanceof HealthTesterError;
}
