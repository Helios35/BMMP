import Link from "next/link";
import type { ReactElement } from "react";

import { StatusBadge } from "@/components";
import { GatedControl } from "@/components/access/gated-control";
import { ACTION_BUTTON_CLASS, SectionCard } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { printedInstant } from "@/domain/documents/document-identity";
import { printedDecimal } from "@/domain/mobility/energy";
import { CHEMISTRIES, CHEMISTRY_LABELS } from "@/domain/taxonomy/chemistry";
import { readTaxonomyValue } from "@/domain/taxonomy/lookup";
import type { CatalogEntry } from "@/types/catalog";
import type { TimeZone } from "@/types/common";

import {
  AIR_TRAVEL,
  AIR_TRAVEL_BODY,
  MAKE_PACKET,
  NO_PACKETS,
  PACKET_COLUMNS,
} from "../copy";
import type { EntryPacketRow } from "../server/air-travel";
import { PacketSheet } from "./packet-sheet";

/**
 * **Air travel** on `/catalog/[id]` — Rule 11.13; `UX_SPEC.md` §3.16.
 *
 * On **published `small_mobility` entries only**. **Make air travel packet**
 * for P1, P4 and P6 (Rule 11.20); for P5 it is present and disabled with its
 * reason (E-8a); for P2 and P3 it is absent — not their job. Below it, **this
 * organization's packets for the entry**: date, outcome, made by, status,
 * each linking to `/documents/[id]`. The list arrives tenant-scoped from the
 * seam; another organization's packet for the same shared entry never
 * arrives.
 */

const NOT_ON_FILE = "Not on file";

function measured(value: string | null, unit: string): string {
  return value === null ? NOT_ON_FILE : `${printedDecimal(value)} ${unit}`;
}

/** The entry's facts as the sheet shows them, read-only (Rule 11.14). */
export function packetFacts(
  entry: CatalogEntry,
): readonly { readonly label: string; readonly value: string }[] {
  const chemistry = readTaxonomyValue(
    CHEMISTRIES,
    CHEMISTRY_LABELS,
    entry.chemistry,
  );
  return [
    { label: "Maker", value: entry.manufacturerName },
    { label: "Model", value: entry.modelName ?? NOT_ON_FILE },
    { label: "Part number", value: entry.partNumber ?? NOT_ON_FILE },
    {
      label: "Chemistry",
      value: chemistry.recognised ? chemistry.label : chemistry.storedValue,
    },
    { label: "Voltage", value: measured(entry.nominalVoltageV, "V") },
    { label: "Capacity", value: measured(entry.ratedCapacityAh, "Ah") },
    { label: "Energy", value: measured(entry.ratedEnergyWh, "Wh") },
    { label: "Weight", value: measured(entry.massKg, "kg") },
    {
      label: "UN 38.3 test summary",
      value: entry.un383SummaryUrl ?? NOT_ON_FILE,
    },
  ];
}

export function AirTravelSection({
  entry,
  control,
  disabledReason,
  packets,
  timeZone,
}: {
  readonly entry: CatalogEntry;
  /** `enabled` for P1, P4, P6; `disabled_with_reason` for P5; `absent` otherwise. */
  readonly control: "enabled" | "disabled_with_reason" | "absent";
  readonly disabledReason: string | null;
  readonly packets: readonly EntryPacketRow[];
  readonly timeZone: TimeZone;
}): ReactElement {
  return (
    <SectionCard title={AIR_TRAVEL}>
      <div className="flex flex-col gap-4" data-air-travel-section={entry.id}>
        <p className="max-w-[72ch] text-body">{AIR_TRAVEL_BODY}</p>
        {control === "enabled" ? (
          <div>
            <PacketSheet catalogEntryId={entry.id} facts={packetFacts(entry)} />
          </div>
        ) : control === "disabled_with_reason" ? (
          <GatedControl reason={disabledReason ?? ""}>
            <Button
              type="button"
              size="lg"
              aria-disabled="true"
              className={`${ACTION_BUTTON_CLASS} opacity-60`}
              data-make-air-travel-packet="disabled"
            >
              {MAKE_PACKET}
            </Button>
          </GatedControl>
        ) : null}
        {packets.length === 0 ? (
          <p className="text-body" data-air-travel-packets="empty">
            {NO_PACKETS}
          </p>
        ) : (
          <Table data-air-travel-packets="default">
            <TableCaption className="sr-only">
              This organization&apos;s air travel packets for this entry
            </TableCaption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className="h-11 px-3 text-label">
                  {PACKET_COLUMNS.made}
                </TableHead>
                <TableHead scope="col" className="h-11 px-3 text-label">
                  {PACKET_COLUMNS.outcome}
                </TableHead>
                <TableHead scope="col" className="h-11 px-3 text-label">
                  {PACKET_COLUMNS.madeBy}
                </TableHead>
                <TableHead scope="col" className="h-11 px-3 text-label">
                  {PACKET_COLUMNS.status}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {packets.map((packet) => (
                <TableRow
                  key={packet.documentRenderId}
                  className="h-14 border-border lg:h-12"
                  data-air-travel-packet={packet.documentRenderId}
                >
                  <TableCell className="px-3 py-2 text-body">
                    <Link
                      href={`/documents/${packet.documentRenderId}`}
                      className="inline-flex min-h-11 items-center rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
                    >
                      {printedInstant(packet.madeAt, timeZone)}
                    </Link>
                  </TableCell>
                  <TableCell className="px-3 py-2 text-body">
                    {packet.outcomeLabel}
                  </TableCell>
                  <TableCell className="px-3 py-2 text-body">
                    {packet.madeBy}
                  </TableCell>
                  <TableCell className="px-3 py-2">
                    <StatusBadge
                      system="document_render_status"
                      value={packet.status}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </SectionCard>
  );
}
