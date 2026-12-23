import Link from "next/link";
import type { ReactElement } from "react";

import { ClassificationOutcome } from "@/components/classification/classification-outcome";
import { HazardRankingPanel } from "@/components/hazard/hazard-ranking-panel";
import { FieldList } from "@/components/page";
import { AiSuggestedTag } from "@/components/ai/ai-suggested-tag";
import {
  FieldSourceBadge,
  type FieldSource,
} from "@/components/provenance/field-source-badge";
import { StatusBadge } from "@/components/status/status-badge";
import { StorageClockMeter } from "@/components/storage/storage-clock-meter";
import { data } from "@/data";
import type { RequestContext } from "@/data/contracts";
import { canReadRoute } from "@/domain/access/route-capability";
import { APPLICATION_CLASS_LABELS } from "@/domain/taxonomy/application-class";
import { ASSEMBLY_LEVEL_LABELS } from "@/domain/taxonomy/assembly-level";
import {
  CELL_FORM_FACTORS,
  CELL_FORM_FACTOR_LABELS,
} from "@/domain/taxonomy/cell-form-factor";
import { CHEMISTRIES, CHEMISTRY_LABELS } from "@/domain/taxonomy/chemistry";
import { DATE_CODE_PRECISION_LABELS } from "@/domain/taxonomy/date-code-precision";
import { labelFor, readTaxonomyValue } from "@/domain/taxonomy/lookup";
import type { BatteryRecord } from "@/types/battery-record";
import type { IsoTimestamp } from "@/types/common";
import type { DateCodeDecode } from "@/types/intake";
import {
  chemistryFieldSource,
  fieldSourceFor,
  FORM_FACTOR_SOURCE,
  manufactureDateSource,
  type FieldSourceInput,
} from "./field-source";
import { readRankingView } from "@/features/hazard-ranking/server/read-rankings";
import { MeasuredConditionSection } from "@/features/health-tester/components/measured-condition-section";
import { readMeasuredCondition } from "@/features/health-tester/server/read-section";
import { RecallsSection } from "@/features/recalls/components/recalls-section";
import { readRecallSection } from "@/features/recalls/server/read-recalls";

import {
  absoluteInstant,
  civilDateLabel,
  UNPLACED_RECORD_TIME_ZONE,
} from "./format-instant";
import { jsonText } from "./json-text";
import {
  DetailCard,
  FieldRow,
  NotRecorded,
  TaxonomyText,
} from "./record-display";
import { resolveUserNames } from "./user-names";

/**
 * `/batteries/[id]` — Overview. `UX_SPEC.md` §3.7.
 *
 * **Every value shows where it came from, and the source is retained and
 * visible** — never behind a disclosure. On an audit this is the column that
 * answers *"how do you know that"*, and a provenance a reader has to open is a
 * provenance nobody reads.
 *
 * ## Two things this tab deliberately does not render
 *
 * **No `[B2]` hazard surface.** The slot is reserved and renders literally
 * nothing — no heading, no placeholder, no empty card, no "coming soon". A
 * reserved slot that renders a placeholder is a surface, and when the ranking
 * does arrive it is a relative ranking with a stated basis per factor and never
 * a probability, percentage, likelihood or chance of anything (Rule 1.25,
 * `_ANCHORS.md` §7.1).
 *
 * **No format band, and no single organisation-wide size or format value.**
 * `BATTERY.mobilityScooter` is `medium_format` under Washington and
 * `not_covered` under federal scope — the same battery, two answers — so any
 * single value rendered here would be false for one of them
 * (`SITE_ARCHITECTURE.md` §7.6b). `formatClassifications` is not called from
 * this route.
 */

export async function OverviewTab({
  ctx,
  record,
  asOf,
}: {
  readonly ctx: RequestContext;
  readonly record: BatteryRecord;
  readonly asOf: IsoTimestamp;
}): Promise<ReactElement> {
  const [catalog, decisions, decodes, container, extractions] =
    await Promise.all([
      record.catalogEntryId === null
        ? Promise.resolve(null)
        : data.catalogEntries.get(ctx, record.catalogEntryId),
      data.classificationDecisions.list(ctx, {
        batteryRecordId: record.id,
        status: "active",
        limit: 5,
      }),
      record.dateCodeDecodeId === null
        ? Promise.resolve([])
        : data.dateCodeDecodes
            .list(ctx, { batteryRecordId: record.id, limit: 5 })
            .then((page) => page.items),
      record.containerId === null
        ? Promise.resolve(null)
        : data.containers.get(ctx, record.containerId),
      // The field sources need to know which label fields were actually read.
      record.intakeSessionId === null
        ? Promise.resolve([])
        : data.labelExtractions
            .list(ctx, {
              intakeSessionId: record.intakeSessionId,
              limit: 100,
            })
            .then((page) => page.items),
    ]);

  const clock =
    container === null
      ? undefined
      : (
          await data.storageClocks.list(ctx, {
            containerId: container.id,
            limit: 1,
          })
        ).items[0];

  // Rule 1.29 — a value the label read is the model's, confirmed by the
  // person who committed the record; that person is named beside it.
  const session =
    record.intakeSessionId === null
      ? null
      : await data.intakeSessions.get(ctx, record.intakeSessionId);
  const identifiedBy = session?.reviewedBy ?? record.createdBy ?? null;
  const names = await resolveUserNames(ctx, [
    record.conditionConfirmedBy,
    identifiedBy,
  ]);
  const identifiedByName =
    identifiedBy === null ? null : (names.get(identifiedBy) ?? null);
  // Rules 10.13–10.18 — the Recalls section, in the record's own zone.
  const recalls = await readRecallSection(
    ctx,
    record,
    container?.siteTimeZone ?? UNPLACED_RECORD_TIME_ZONE,
  );
  // Rules 11.21–11.26 — what a health tester reported, or null when there is
  // no reading and no tester.
  const measured = await readMeasuredCondition(
    ctx,
    record,
    container?.siteTimeZone ?? UNPLACED_RECORD_TIME_ZONE,
  );
  // Rules 10.19–10.26 — the record's place in its organization's held
  // batteries, from the last run; never computed on render.
  const ranking = await readRankingView(ctx, "battery_record", record.id, asOf);

  const sourceInput: FieldSourceInput = {
    extractedFieldCodes: new Set(
      extractions
        .filter((row) => row.fieldValue !== null)
        .map((row) => row.fieldCode),
    ),
    hasCatalogMatch: catalog !== null,
  };

  const decode = decodes.find((row) => row.id === record.dateCodeDecodeId);

  return (
    <div className="flex flex-col gap-6">
      <DetailCard title="Identity">
        <FieldList>
          <FieldRow
            label="Manufacturer"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("manufacturerName", sourceInput)}
              />
            }
          >
            {record.manufacturerName ?? <NotRecorded />}
          </FieldRow>

          <FieldRow
            label="Model"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("modelName", sourceInput)}
              />
            }
          >
            {record.modelName ?? <NotRecorded />}
          </FieldRow>

          <FieldRow
            label="Part number"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("partNumber", sourceInput)}
              />
            }
          >
            {record.partNumber === null ? (
              <NotRecorded />
            ) : (
              <span className="text-mono">{record.partNumber}</span>
            )}
          </FieldRow>

          <FieldRow
            label="Serial number"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("serialNumber", sourceInput)}
              />
            }
          >
            {record.serialNumber === null ? (
              <NotRecorded />
            ) : (
              <span className="text-mono break-all">{record.serialNumber}</span>
            )}
          </FieldRow>

          <ChemistryRow record={record} />

          <FieldRow
            label="Form factor"
            source={<FieldSourceBadge source={FORM_FACTOR_SOURCE} />}
          >
            <TaxonomyText
              system="cell_form_factor"
              read={readTaxonomyValue(
                CELL_FORM_FACTORS,
                CELL_FORM_FACTOR_LABELS,
                record.cellFormFactor,
              )}
            />
          </FieldRow>

          <ManufactureDateRow record={record} decode={decode} />

          <FieldRow
            label="Assessed condition"
            source={
              <FieldSourceBadge
                source="entered_by"
                enteredByName={
                  record.conditionConfirmedBy === null
                    ? undefined
                    : names.get(record.conditionConfirmedBy)
                }
              />
            }
            note={
              record.conditionConfirmedAt === null || container === null
                ? undefined
                : absoluteInstant(
                    record.conditionConfirmedAt,
                    container.siteTimeZone,
                  )
            }
          >
            <StatusBadge
              system="assessed_condition"
              value={record.assessedCondition}
            />
          </FieldRow>
        </FieldList>
      </DetailCard>

      <DetailCard
        title="Specification"
        description="Units are the field's own. Nothing here is inferred from a number."
      >
        <FieldList>
          <FieldRow
            label="Nominal voltage"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("nominalVoltageV", sourceInput)}
              />
            }
          >
            <Measure value={record.nominalVoltageV} unit="V" />
          </FieldRow>
          <FieldRow
            label="Rated capacity"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("ratedCapacityAh", sourceInput)}
              />
            }
          >
            <Measure value={record.ratedCapacityAh} unit="Ah" />
          </FieldRow>
          <FieldRow
            label="Rated energy"
            source={
              <IdentitySource
                confirmedByName={identifiedByName}
                source={fieldSourceFor("ratedEnergyWh", sourceInput)}
              />
            }
          >
            <Measure value={record.ratedEnergyWh} unit="Wh" />
          </FieldRow>
          <FieldRow label="Mass">
            <Measure value={record.batteryMassKg} unit="kg" />
          </FieldRow>
          <FieldRow label="Application class">
            {labelFor(APPLICATION_CLASS_LABELS, record.applicationClass)}
          </FieldRow>
          <FieldRow label="Assembly level">
            {labelFor(ASSEMBLY_LEVEL_LABELS, record.assemblyLevel)}
          </FieldRow>
          <FieldRow label="Cell count">
            <Count value={record.cellCount} />
          </FieldRow>
          <FieldRow label="Module count">
            <Count value={record.moduleCount} />
          </FieldRow>
          <FieldRow label="Certification marks">
            {record.certificationMarks === null ? (
              <NotRecorded />
            ) : (
              jsonText(record.certificationMarks)
            )}
          </FieldRow>
          <FieldRow label="UN 38.3 test summary">
            <Un383 record={record} />
          </FieldRow>
        </FieldList>
      </DetailCard>

      {/* Beside the rated numbers it compares with, and apart from Assessed
          condition, which is a person's (Rule 2.27). */}
      {measured === null ? null : <MeasuredConditionSection view={measured} />}

      <ClassificationOutcome decisions={decisions.items} />

      <DetailCard title="Placement and clock">
        <FieldList>
          <FieldRow label="Container">
            {container === null ? (
              <NotRecorded />
            ) : canReadRoute(ctx.role, "/containers/[id]") ? (
              <Link
                href={`/containers/${container.id}`}
                data-inline-target="true"
                className="rounded-md underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
              >
                {container.containerCode}
              </Link>
            ) : (
              container.containerCode
            )}
          </FieldRow>
          <FieldRow label="Storage location">
            {container?.storageLocation ?? <NotRecorded />}
          </FieldRow>
          {clock !== undefined && container !== null ? null : (
            <FieldRow label="Storage clock">
              <NotRecorded />
            </FieldRow>
          )}
        </FieldList>
        {/* Outside the field list rather than inside it: a `<dl>` holds
            label-and-value pairs, and the meter is neither. */}
        {clock !== undefined && container !== null ? (
          <StorageClockMeter
            clock={clock}
            asOf={asOf}
            label={`Storage clock for container ${container.containerCode}`}
          />
        ) : null}
      </DetailCard>

      {/* Rules 10.19–10.26 — a relative ranking with a stated basis per
          factor, never a probability or percentage (Rule 1.25, _ANCHORS.md
          §7.1). The shared panel, as on a container and a lot (§3.7). */}
      <HazardRankingPanel view={ranking} />

      <RecallsSection view={recalls} />
    </div>
  );
}

/**
 * Chemistry, and its two permitted sources.
 *
 * Where the stored `chemistry_source` is not a value T-54 defines, **no source
 * badge renders at all** and the stored string is shown beside the field. That
 * is the deliberate choice: guessing a chemistry provenance is the exact failure
 * `_ANCHORS.md` §7.2 exists to stop, and every battery fixture takes this path
 * today.
 */
function ChemistryRow({ record }: { readonly record: BatteryRecord }) {
  const source = chemistryFieldSource(record.chemistrySource);
  return (
    <FieldRow
      label="Chemistry"
      source={
        source === null ? undefined : <FieldSourceBadge source={source} />
      }
      note={
        source === null && record.chemistrySource !== null ? (
          <span className="text-mono">{record.chemistrySource}</span>
        ) : undefined
      }
    >
      <TaxonomyText
        system="chemistry"
        read={
          record.chemistry === null
            ? null
            : readTaxonomyValue(CHEMISTRIES, CHEMISTRY_LABELS, record.chemistry)
        }
      />
    </FieldRow>
  );
}

/**
 * The manufacture date, with the raw code beside it.
 *
 * A decode that produced nothing renders **Undecodable** and never an
 * approximate date (Rule 2.24). The raw characters stay visible so a person can
 * judge them, which is the whole reason the raw code is stored.
 */
function ManufactureDateRow({
  record,
  decode,
}: {
  readonly record: BatteryRecord;
  readonly decode: DateCodeDecode | undefined;
}) {
  const decoded = decode?.decodedManufacturedOn ?? record.manufacturedOn;
  const precision = decode?.decodedPrecision ?? null;

  return (
    <FieldRow
      label="Manufacture date"
      source={<FieldSourceBadge source={manufactureDateSource(record)} />}
      note={
        record.dateCodeRaw === null ? undefined : (
          <span>
            Date code <span className="text-mono">{record.dateCodeRaw}</span>
            {precision === null
              ? null
              : ` · ${labelFor(DATE_CODE_PRECISION_LABELS, precision)}`}
          </span>
        )
      }
    >
      {decoded === null ? (
        decode === undefined ? (
          <NotRecorded />
        ) : (
          <span data-decode-state="undecodable">Undecodable</span>
        )
      ) : (
        civilDateLabel(decoded)
      )}
    </FieldRow>
  );
}

/**
 * A stored measurement and the unit its own column names.
 *
 * **The unit comes from the field, never from the value.** `rated_energy_wh` is
 * watt-hours because the column says so; nothing here infers a unit from a
 * magnitude, and no threshold, period or limit is a literal anywhere on this
 * screen (Rule 1.23).
 */
function Measure({
  value,
  unit,
}: {
  readonly value: string | null;
  readonly unit: string;
}) {
  if (value === null) return <NotRecorded />;
  return (
    <span className="tabular">
      {value} {unit}
    </span>
  );
}

function Count({ value }: { readonly value: number | null }) {
  if (value === null) return <NotRecorded />;
  return <span className="tabular">{value}</span>;
}

function Un383({ record }: { readonly record: BatteryRecord }) {
  if (record.un383TestSummaryRef !== null) {
    return <span className="text-mono">{record.un383TestSummaryRef}</span>;
  }
  if (record.hasUn383Summary === null) return <NotRecorded />;
  return <span>{record.hasUn383Summary ? "On file" : "Not on file"}</span>;
}

/**
 * An identity value's source, and — where the label read supplied it — the
 * **AI suggested** tag with who confirmed it (Rule 1.29). Never on chemistry,
 * which no read supplies (Rules 2.9, 2.10): `ChemistryRow` does not use this.
 */
function IdentitySource({
  source,
  confirmedByName,
}: {
  readonly source: FieldSource;
  readonly confirmedByName: string | null;
}) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <FieldSourceBadge source={source} />
      {source === "read_from_label" ? (
        <AiSuggestedTag
          decision={
            confirmedByName === null
              ? null
              : { verb: "confirmed", byName: confirmedByName }
          }
        />
      ) : null}
    </span>
  );
}
