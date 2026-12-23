import type { ReactElement } from "react";

import type { AirTravelPacketContent } from "@/domain/mobility/build-air-travel-packet-payload";
import type { SwapRecordContent } from "@/domain/mobility/build-swap-record-payload";

/**
 * A swap record or an air travel packet, composed from its render's stored
 * input — for a render with no stored file (the seeded ones). **It is not the
 * issued document**, and the page says so above it; it prints only what the
 * snapshot holds (Rules 11.10, 11.18).
 */

function Rows({
  rows,
}: {
  readonly rows: readonly (readonly [string, string])[];
}): ReactElement {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[minmax(10rem,auto)_1fr]">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-label text-muted-foreground">{term}</dt>
          <dd className="text-body">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Cited({
  lines,
  check,
}: {
  readonly lines: readonly {
    readonly text: string;
    readonly citation: string;
  }[];
  readonly check?: string;
}): ReactElement {
  return (
    <ul className="grid gap-2">
      {lines.map((line) => (
        <li key={`${line.text}|${line.citation}`} className="text-body">
          {check === undefined ? null : (
            <span className="text-body-strong">{`${check}: `}</span>
          )}
          {line.text}
          {line.citation === "" ? null : (
            <span className="block text-muted-foreground italic">
              {line.citation}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function SwapRecordSummary({
  content,
}: {
  readonly content: SwapRecordContent;
}): ReactElement {
  const work = content.workVehicle;
  return (
    <div className="flex flex-col gap-6" data-swap-record-summary="true">
      <p className="text-body-strong">{content.notAShippingPaper}</p>
      <Rows
        rows={[
          ["Record", content.record.recordNumber],
          ["Going back to", content.site],
          ["Issued", content.issuedAtText],
          ["Issued by", content.issuedBy.name],
          ["Maker", content.battery.maker],
          ["Model", content.battery.model],
          ["Part number", content.battery.partNumber],
          ["Chemistry", content.battery.chemistry],
          ["Energy", content.battery.energy],
          ["Weight", content.battery.weight],
          ["Source reference", content.sourceReference],
          ["Waste classification", content.classification.label],
          ["Assessed condition", content.condition.label],
          [
            "Container",
            content.container === null
              ? (content.containerWords ?? "")
              : `${content.container.code} — clock start ${content.container.clockStart}`,
          ],
        ]}
      />
      <div className="flex flex-col gap-2">
        <p className="text-label">Carrying it back in a work vehicle</p>
        <p className="text-h3" data-work-vehicle-answer={work.answer}>
          {work.answerLabel}
        </p>
        <Cited lines={work.reasons} />
        {work.needsShipment === null ? null : (
          <p className="text-body-strong">{work.needsShipment}</p>
        )}
        <Cited
          lines={work.conditions}
          check={work.conditions[0]?.check ?? undefined}
        />
        {work.doNotRely === null ? null : (
          <p className="text-body-strong">{work.doNotRely}</p>
        )}
      </div>
    </div>
  );
}

export function AirTravelPacketSummary({
  content,
}: {
  readonly content: AirTravelPacketContent;
}): ReactElement {
  return (
    <div className="flex flex-col gap-6" data-air-travel-packet-summary="true">
      <p className="text-body">{content.scope}</p>
      <div>
        <p className="text-h2" data-packet-outcome={content.outcome.value}>
          {content.outcome.label}
        </p>
        <p className="text-body">{content.outcome.sentence}</p>
        <p className="text-muted-foreground italic">
          {content.outcome.citation}
        </p>
      </div>
      <Rows
        rows={[
          ["Maker", content.battery.maker],
          ["Model", content.battery.model],
          ["Chemistry", content.battery.chemistry],
          ["Volts × amp-hours", content.energy.calculation],
          ["Rated energy", content.energy.rated],
          ["Energy compared", content.energy.used],
          ["Limit", content.energy.limit],
          ["Made", content.madeAtText],
          ["Made by", content.madeBy.name],
        ]}
      />
      <div className="flex flex-col gap-2">
        <p className="text-label">What the traveller does</p>
        <Cited lines={content.traveller} />
        <p className="text-label">What the airline does</p>
        <Cited lines={content.airline} />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-body-strong">{content.airlineNotes.heading}</p>
        {content.airlineNotes.caption === null ? null : (
          <>
            <p className="text-body text-muted-foreground">
              {content.airlineNotes.caption}
            </p>
            <Cited
              lines={content.airlineNotes.notes.map((note) => ({
                text: note.text,
                citation: `${note.source} · From ${note.from}`,
              }))}
            />
          </>
        )}
      </div>
    </div>
  );
}
