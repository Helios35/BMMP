/**
 * The key the e2e server checks a tester's signature with
 * (`playwright.config.ts`) and `health-tester.spec.ts` signs with. A test value
 * for a server this suite builds and owns — never a deployment's.
 */
export const E2E_HEALTH_TESTER_SECRET =
  "e2e-health-tester-secret-not-a-real-secret";
