import "server-only";

import type { HealthTesterAdapter } from "./adapter";
import { fixtureHealthTester } from "./providers/fixture";

export type {
  HealthTesterAdapter,
  HealthTesterErrorCode,
  HealthTesterReading,
} from "./adapter";
export {
  HEALTH_TESTER_ERROR_CODES,
  HealthTesterError,
  isHealthTesterError,
} from "./adapter";

/**
 * Every adapter, keyed by the code `HEALTH_TESTER_PROVIDER` selects it with.
 * The chosen tester is one file under `providers/` and one entry here.
 */
const PROVIDERS = { fixture: fixtureHealthTester } as const;

/** The variables the selector reads. A test hands it exactly the keys it needs. */
export interface HealthTesterEnvironment {
  HEALTH_TESTER_PROVIDER?: string | undefined;
  DATA_ADAPTER?: string | undefined;
  VERCEL_ENV?: string | undefined;
  [key: string]: string | undefined;
}

/**
 * Resolve the health tester, or say there is none — `TECHNICAL_SPEC.md` §12.4.
 *
 * **Unset is not a failure here**, unlike `RECALL_PROVIDER` and
 * `VISION_PROVIDER`. No tester is chosen until Gate 3, so production starts
 * without one: the webhook refuses everyone and no button shows. Under
 * `DATA_ADAPTER=mock` the fixture is the default.
 *
 * A misspelled value always fails at boot, and the fixture is refused in
 * production: a made-up reading on a customer's battery would be believed.
 */
export function resolveHealthTester(
  env: HealthTesterEnvironment = process.env,
): HealthTesterAdapter | null {
  const set = (env.HEALTH_TESTER_PROVIDER ?? "").trim();
  if (set === "" && (env.DATA_ADAPTER ?? "").trim() !== "mock") return null;
  const code = set === "" ? "fixture" : set;

  if (!Object.hasOwn(PROVIDERS, code)) {
    throw new Error(
      `HEALTH_TESTER_PROVIDER must be 'fixture' or unset; got ${JSON.stringify(env.HEALTH_TESTER_PROVIDER)}`,
    );
  }
  if (code === "fixture" && env.VERCEL_ENV === "production") {
    throw new Error("HEALTH_TESTER_PROVIDER=fixture is refused in production.");
  }
  return PROVIDERS[code as keyof typeof PROVIDERS];
}

// Read once, at module load, like every other provider: a misspelling fails
// here, where the boot log sees it, not on the first reading.
const resolved = resolveHealthTester();

/** The tester this process is connected to, or null when there is none. */
export function healthTester(): HealthTesterAdapter | null {
  return resolved;
}
