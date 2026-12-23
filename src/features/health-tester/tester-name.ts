import type { TesterReading } from "@/data/contracts";

/** The tester a reading names, everywhere one is shown: maker, model, serial number (Rule 11.21). */
export function testerName(
  reading: Pick<
    TesterReading,
    "makerName" | "instrumentModel" | "instrumentSerial"
  >,
): string {
  return `${reading.makerName} ${reading.instrumentModel}, serial number ${reading.instrumentSerial}`;
}
