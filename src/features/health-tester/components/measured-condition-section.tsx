import type { ReactElement } from "react";

import { FieldList, SectionCard } from "@/components/page";
import { FieldRow } from "@/features/battery-record/record-display";

import {
  MEASURED_BY,
  MEASURED_CONDITION,
  MEASURED_CONDITION_DESCRIPTION,
  NO_READINGS,
  READ_AT,
  showingNewest,
} from "../copy";
import type { MeasuredConditionView } from "../server/read-section";
import { GetReadingButton } from "./get-reading-button";

/**
 * **Measured condition** — `UX_SPEC.md` §3.7; Rules 2.27, 11.21–11.26.
 *
 * Its own section, never a row beside **Assessed condition**. Each reading
 * names the tester and the time. **No colour, badge or verdict**: a number a
 * reader is told is good is a grade, and nothing here grades (Rule 11.22).
 */
export function MeasuredConditionSection({
  view,
}: {
  readonly view: MeasuredConditionView;
}): ReactElement {
  return (
    <SectionCard
      title={MEASURED_CONDITION}
      description={MEASURED_CONDITION_DESCRIPTION}
      action={
        view.canFetch ? (
          <GetReadingButton batteryRecordId={view.batteryRecordId} />
        ) : undefined
      }
      dataAttributes={{ "data-measured-condition": "true" }}
    >
      {view.readings.length === 0 ? (
        <p className="text-body text-muted-foreground">{NO_READINGS}</p>
      ) : (
        <ul className="flex flex-col gap-6" data-tester-readings="true">
          {view.readings.map((reading) => (
            <li
              key={reading.id}
              data-tester-reading={reading.id}
              className="border-b border-border pb-6 last:border-b-0 last:pb-0"
            >
              <FieldList>
                {reading.measurements.map((row) => (
                  <FieldRow key={row.key} label={row.label}>
                    <span className="tabular" data-measurement={row.key}>
                      {row.text}
                    </span>
                  </FieldRow>
                ))}
                <FieldRow label={MEASURED_BY}>{reading.tester}</FieldRow>
                <FieldRow label={READ_AT}>{reading.readAt}</FieldRow>
              </FieldList>
            </li>
          ))}
        </ul>
      )}
      {view.total > view.readings.length ? (
        <p className="text-caption text-muted-foreground">
          {showingNewest(view.readings.length, view.total)}
        </p>
      ) : null}
    </SectionCard>
  );
}
