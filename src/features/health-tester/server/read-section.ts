import "server-only";

import { data } from "@/data";
import type { RequestContext } from "@/data/contracts";
import { mayFetchTesterReading } from "@/domain/access/health-tester-actions";
import { isHeldBattery, measurementRows } from "@/domain/health-tester";
import { absoluteInstant } from "@/features/battery-record/format-instant";
import { healthTester } from "@/lib/health-tester";
import type { BatteryRecord } from "@/types/battery-record";
import type { TimeZone } from "@/types/common";

import { testerName } from "../tester-name";

/** Newest readings shown on the page. The rest are counted, never hidden silently. */
const READINGS_SHOWN = 20;

export interface MeasuredReadingView {
  readonly id: string;
  readonly measurements: ReturnType<typeof measurementRows>;
  readonly tester: string;
  readonly readAt: string;
}

export interface MeasuredConditionView {
  readonly batteryRecordId: string;
  readonly readings: readonly MeasuredReadingView[];
  readonly total: number;
  readonly canFetch: boolean;
}

/**
 * The **Measured condition** section, or null when there is nothing to say: no
 * reading on file and no tester registered (`UX_SPEC.md` §3.7).
 */
export async function readMeasuredCondition(
  ctx: RequestContext,
  record: BatteryRecord,
  timeZone: TimeZone,
): Promise<MeasuredConditionView | null> {
  const [page, isRegistered] = await Promise.all([
    data.testerReadings.list(ctx, {
      batteryRecordId: record.id,
      limit: READINGS_SHOWN,
    }),
    data.testerReadings.hasRegisteredTester(ctx),
  ]);
  if (page.total === 0 && !isRegistered) return null;
  return {
    batteryRecordId: record.id,
    readings: page.items.map((reading) => ({
      id: reading.id,
      measurements: measurementRows(reading.measurements),
      tester: testerName(reading),
      readAt: absoluteInstant(reading.readAt, timeZone),
    })),
    total: page.total,
    canFetch:
      mayFetchTesterReading(ctx.role) &&
      isRegistered &&
      healthTester() !== null &&
      isHeldBattery(record),
  };
}
