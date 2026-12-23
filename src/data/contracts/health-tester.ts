import type {
  AcceptedReading,
  ReadingRefusalReason,
  TesterMeasurements,
} from "@/domain/health-tester";
import type { IsoTimestamp, Uuid } from "@/types/common";

import type { RequestContext } from "./context";
import type { Page, PageRequest } from "./repository";
import type { StorageWriteAttribution } from "./storage";

/**
 * Readings from a third-party battery-health tester — `TECHNICAL_SPEC.md`
 * §12.4; Rules 11.21–11.26.
 *
 * **No entity of its own (D-20).** A reading is a row on `damage_assessment`,
 * and this is the only door to it: `damageAssessments` never returns one, so
 * nothing that reads a battery's condition can mistake a tester's number for a
 * person's judgment.
 */

/**
 * The context a push acts in. Like `ScheduledJobContext`, it is its own shape
 * rather than a `RequestContext` with an invented user: nobody pressed
 * anything. What it writes is T-60 `integration` with no person, inside the
 * organization the tester is registered to.
 *
 * Under Supabase each receive is one `security definer` function.
 */
export interface IntegrationContext {
  /** T-60 `actor_label` on every row it writes. */
  readonly integration: "health-tester";
  readonly correlationId: string;
}

/**
 * One reading, as it may be shown. **The payload as received is not here** and
 * no method returns it (Rule 11.25).
 */
export interface TesterReading {
  readonly id: Uuid;
  readonly batteryRecordId: Uuid;
  readonly makerName: string;
  readonly instrumentModel: string;
  readonly instrumentSerial: string;
  readonly readAt: IsoTimestamp;
  readonly receivedAt: IsoTimestamp;
  readonly measurements: TesterMeasurements;
}

export interface TesterReadingQuery {
  readonly batteryRecordId?: Uuid;
  /**
   * One reading per battery, its newest. A list of batteries asks for this, so
   * what it reads grows with the batteries and not with how often each is
   * tested.
   */
  readonly isNewestForBattery?: boolean;
}

/** What became of a reading. */
export type ReadingReceipt =
  | {
      readonly kind: "recorded" | "already_recorded";
      readonly damageAssessmentId: Uuid;
    }
  | { readonly kind: "refused"; readonly reason: ReadingRefusalReason }
  | { readonly kind: "not_registered" };

export interface TesterReadingRepository {
  /** Whether the caller's organization has a tester. No tester's details. */
  hasRegisteredTester(ctx: RequestContext): Promise<boolean>;

  /** Newest first, by when the tester read the battery. */
  list(
    ctx: RequestContext,
    query: TesterReadingQuery & PageRequest,
  ): Promise<Page<TesterReading>>;

  /**
   * A reading a tester sent. One operation: whose it is, whether it is on file,
   * which battery, the row and its audit row. A refusal is audited too, when a
   * registration says whose log it belongs in.
   */
  receivePush(
    context: IntegrationContext,
    reading: AcceptedReading,
    receivedAt: IsoTimestamp,
  ): Promise<ReadingReceipt>;

  /**
   * A reading a person fetched for one battery. The same operation, with two
   * more refusals: the tester must be their own organization's, and the reading
   * must be for that battery. Refuses a role Rule 11.26 doesn't name.
   */
  receiveFetch(
    ctx: RequestContext,
    input: {
      readonly batteryRecordId: Uuid;
      readonly reading: AcceptedReading;
      readonly receivedAt: IsoTimestamp;
      readonly attribution: StorageWriteAttribution;
    },
  ): Promise<ReadingReceipt>;
}
