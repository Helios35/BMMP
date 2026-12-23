"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type ReactElement, type ReactNode } from "react";

import {
  InlineActionError,
  ReviewButton,
  useActionCall,
} from "@/components/extraction-review/review-controls";
import { HardBlockNotice } from "@/components/hard-block/hard-block-notice";
import { ACTION_BUTTON_CLASS } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type {
  AirTravelAnswers,
  AirTravelQuestion,
  PossibleRecallAnswer,
  YesNo,
  YesNoNotSure,
} from "@/domain/mobility/air-travel";
import type { AirTravelDeviceFacts } from "@/domain/mobility/build-air-travel-packet-payload";
import {
  DAMAGE_FINDING_TYPE_LABELS,
  DAMAGE_FINDING_TYPES,
  type DamageFindingType,
} from "@/domain/taxonomy/damage-finding-type";

import {
  makeAirTravelPacket,
  previewAirTravelPacket,
  readAirTravelPacketSheet,
} from "../actions";
import {
  ANSWER_FIRST,
  ANSWER_WORDS,
  BACK,
  CHECKING_OUTCOME,
  CHECKING_RECALLS,
  DEVICE_FIELDS,
  ENERGY_ROWS,
  GROUP_TITLES,
  INSTALLED,
  ISSUE_PACKET,
  ISSUING_PACKET,
  MAKE_PACKET,
  MISSING_CITATION,
  NEXT,
  NO_WAY_PAST,
  RECALL_CHECK_FAILED,
  SEE_OUTCOME,
  SHEET_BODY,
  SHEET_TITLE,
  SPARES,
  STOPPED_TITLE,
  TRY_AGAIN,
  WHAT_NEXT,
} from "../copy";
import type { PacketPreview, PacketSheetRead } from "../server/air-travel";

/**
 * **The packet sheet** — Rules 11.14–11.17; `UX_SPEC.md` §3.16. P1, P4, P6.
 *
 * Full screen on a phone. The entry's facts, read-only; then Rule 11.14's
 * questions **one group at a time, nothing preselected** — Next stays inert,
 * saying why, until the group is answered; then the outcome, the energy
 * calculation and its citation, **before Issue packet**. When something stops
 * it (Rule 11.17), a `HardBlockNotice` replaces the button: what stops it,
 * its citation, and what to do next. **There is no way past it**, and the
 * server re-evaluates every answer at commit anyway.
 *
 * No field asks for the traveller (Rule 11.19).
 */

type Step = "facts" | AirTravelQuestion | "device" | "outcome";

const EMPTY_ANSWERS: AirTravelAnswers = {
  damageFindings: [],
  recalledOrReturning: null,
  deviceProtectsBattery: null,
  installedCount: null,
  spareCount: null,
  markedNonSpillable: null,
  possibleRecall: null,
};

const EMPTY_DEVICE: AirTravelDeviceFacts = {
  makerAndModel: null,
  totalWeight: null,
  size: null,
  partsComeOff: null,
  disconnectPower: null,
  freewheel: null,
};

function stepsFor(asked: readonly AirTravelQuestion[]): readonly Step[] {
  return ["facts", ...asked, "device", "outcome"];
}

function answered(step: Step, answers: AirTravelAnswers): boolean {
  switch (step) {
    case "damage":
      return answers.damageFindings.length > 0;
    case "recalled":
      return answers.recalledOrReturning !== null;
    case "possible_recall":
      return answers.possibleRecall !== null;
    case "protects":
      return answers.deviceProtectsBattery !== null;
    case "counts":
      return (
        answers.installedCount !== null &&
        answers.installedCount >= 1 &&
        answers.spareCount !== null
      );
    case "non_spillable":
      return answers.markedNonSpillable !== null;
    default:
      return true;
  }
}

function count(text: string): number | null {
  if (!/^\d{1,2}$/u.test(text.trim())) return null;
  return Number(text.trim());
}

function Group({
  title,
  children,
  step,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly step: Step;
}): ReactElement {
  return (
    <fieldset className="flex flex-col gap-3" data-packet-step={step}>
      <legend className="text-h3 mb-2">{title}</legend>
      {children}
    </fieldset>
  );
}

function Choice<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  readonly name: string;
  readonly value: T | null;
  readonly options: readonly T[];
  readonly onChange: (value: T) => void;
}): ReactElement {
  const id = useId();
  return (
    <RadioGroup
      // Nothing preselected (Rule 11.14): an empty value, never a default.
      value={value ?? ""}
      onValueChange={(next) => onChange(next as T)}
      className="flex flex-col gap-2"
      data-packet-choice={name}
    >
      {options.map((option) => (
        <div key={option} className="flex min-h-11 items-center gap-3">
          <RadioGroupItem
            id={`${id}-${option}`}
            value={option}
            data-packet-answer={`${name}:${option}`}
          />
          <Label htmlFor={`${id}-${option}`} className="text-body">
            {ANSWER_WORDS[option as keyof typeof ANSWER_WORDS]}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}

export function PacketSheet({
  catalogEntryId,
  facts,
}: {
  readonly catalogEntryId: string;
  /** The entry's facts, read-only, as the route reads them (Rule 11.14). */
  readonly facts: readonly { readonly label: string; readonly value: string }[];
}): ReactElement {
  const router = useRouter();
  const opening = useActionCall();
  const previewing = useActionCall();
  const issuing = useActionCall();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<PacketSheetRead | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<AirTravelAnswers>(EMPTY_ANSWERS);
  const [device, setDevice] = useState<AirTravelDeviceFacts>(EMPTY_DEVICE);
  const [installedText, setInstalledText] = useState("");
  const [spareText, setSpareText] = useState("");
  const [preview, setPreview] = useState<PacketPreview | null>(null);

  const steps = sheet === null ? (["facts"] as const) : stepsFor(sheet.asked);
  const step: Step = steps[Math.min(index, steps.length - 1)] ?? "facts";

  async function load(): Promise<void> {
    setSheet(null);
    setPreview(null);
    let read: PacketSheetRead | null = null;
    await opening.run(async () => {
      const result = await readAirTravelPacketSheet({ catalogEntryId });
      if (result.ok) read = result.data;
      return result;
    });
    setSheet(read);
  }

  function reset(): void {
    setIndex(0);
    setAnswers(EMPTY_ANSWERS);
    setDevice(EMPTY_DEVICE);
    setInstalledText("");
    setSpareText("");
    setPreview(null);
    setSheet(null);
  }

  function answer(next: Partial<AirTravelAnswers>): void {
    setAnswers((current) => ({ ...current, ...next }));
    setPreview(null);
  }

  function toggleFinding(finding: DamageFindingType, checked: boolean): void {
    // "None observed" stands alone (T-29); a finding clears it.
    const current = answers.damageFindings.filter((value) => value !== finding);
    const next = checked
      ? finding === "none_observed"
        ? ["none_observed"]
        : [...current.filter((value) => value !== "none_observed"), finding]
      : current;
    answer({ damageFindings: next });
  }

  async function seeOutcome(): Promise<void> {
    let read: PacketPreview | null = null;
    await previewing.run(async () => {
      const result = await previewAirTravelPacket({
        catalogEntryId,
        answers,
        device,
      });
      if (result.ok) read = result.data;
      return result;
    });
    setPreview(read);
  }

  async function issue(): Promise<void> {
    let id: string | null = null;
    const result = await issuing.run(async () => {
      const made = await makeAirTravelPacket({
        catalogEntryId,
        answers,
        device,
      });
      if (made.ok) id = made.data.documentRenderId;
      return made;
    });
    if (result?.ok === true && id !== null) router.push(`/documents/${id}`);
  }

  const failedCheck = sheet?.recallCheck.kind === "failed";
  const canGoOn = answered(step, answers);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button
        type="button"
        size="lg"
        className={ACTION_BUTTON_CLASS}
        onClick={() => {
          setOpen(true);
          void load();
        }}
        data-make-air-travel-packet={catalogEntryId}
      >
        {MAKE_PACKET}
      </Button>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto p-4 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        data-packet-sheet="true"
      >
        <SheetHeader className="px-0">
          <SheetTitle className="text-h2">{SHEET_TITLE}</SheetTitle>
          <SheetDescription className="text-body">
            {SHEET_BODY}
          </SheetDescription>
        </SheetHeader>

        {opening.pending ? (
          <p className="text-body" data-packet-loading="true">
            {CHECKING_RECALLS}
          </p>
        ) : null}
        {opening.error === null ? null : (
          <InlineActionError
            dataAttribute="data-packet-error"
            message={opening.error}
          />
        )}
        {failedCheck ? (
          <div className="flex flex-col gap-3" data-packet-recall-failed="true">
            <HardBlockNotice
              state="blocked"
              title={STOPPED_TITLE}
              statement={RECALL_CHECK_FAILED}
              citations={[]}
              missingCitation={MISSING_CITATION}
              items={[]}
              paths={[]}
              dataAttribute="air-travel-packet"
            />
            <Button
              type="button"
              variant="outline"
              size="lg"
              className={ACTION_BUTTON_CLASS}
              onClick={() => void load()}
              data-packet-try-again="true"
            >
              {TRY_AGAIN}
            </Button>
          </div>
        ) : null}

        {sheet === null || failedCheck ? null : (
          <div className="flex flex-col gap-6">
            {step === "facts" ? (
              <Group title={GROUP_TITLES.facts} step="facts">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                  {facts.map((fact) => (
                    <div key={fact.label} className="contents">
                      <dt className="text-label text-muted-foreground">
                        {fact.label}
                      </dt>
                      <dd className="text-body">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              </Group>
            ) : null}

            {step === "damage" ? (
              <Group title={GROUP_TITLES.damage} step="damage">
                {DAMAGE_FINDING_TYPES.map((finding) => (
                  <div
                    key={finding}
                    className="flex min-h-11 items-center gap-3"
                  >
                    <Checkbox
                      id={`${fieldId}-${finding}`}
                      checked={answers.damageFindings.includes(finding)}
                      onCheckedChange={(checked) =>
                        toggleFinding(finding, checked === true)
                      }
                      data-packet-finding={finding}
                    />
                    <Label
                      htmlFor={`${fieldId}-${finding}`}
                      className="text-body"
                    >
                      {DAMAGE_FINDING_TYPE_LABELS[finding]}
                    </Label>
                  </div>
                ))}
              </Group>
            ) : null}

            {step === "recalled" ? (
              <Group title={GROUP_TITLES.recalled} step="recalled">
                <Choice<YesNo>
                  name="recalled"
                  value={answers.recalledOrReturning}
                  options={["yes", "no"]}
                  onChange={(value) => answer({ recalledOrReturning: value })}
                />
              </Group>
            ) : null}

            {step === "possible_recall" ? (
              <Group title={GROUP_TITLES.possibleRecall} step="possible_recall">
                <ul className="grid gap-1">
                  {(sheet.recallCheck.kind === "possible_match"
                    ? sheet.recallCheck.recalls
                    : []
                  ).map((recall) => (
                    <li key={recall.recallNumber} className="text-body">
                      {`${recall.recallNumber} — ${recall.title}`}
                    </li>
                  ))}
                </ul>
                <Choice<PossibleRecallAnswer>
                  name="possible_recall"
                  value={answers.possibleRecall}
                  options={["not_part_of_it", "part_of_it", "not_sure"]}
                  onChange={(value) => answer({ possibleRecall: value })}
                />
              </Group>
            ) : null}

            {step === "protects" ? (
              <Group title={GROUP_TITLES.protects} step="protects">
                <Choice<YesNoNotSure>
                  name="protects"
                  value={answers.deviceProtectsBattery}
                  options={["yes", "no", "not_sure"]}
                  onChange={(value) => answer({ deviceProtectsBattery: value })}
                />
              </Group>
            ) : null}

            {step === "counts" ? (
              <Group title={GROUP_TITLES.counts} step="counts">
                <Label htmlFor={`${fieldId}-installed`} className="text-label">
                  {INSTALLED}
                </Label>
                <Input
                  id={`${fieldId}-installed`}
                  inputMode="numeric"
                  value={installedText}
                  onChange={(event) => {
                    const text = event.currentTarget.value;
                    setInstalledText(text);
                    answer({ installedCount: count(text) });
                  }}
                  className="min-h-11 rounded-md text-body"
                  data-packet-installed="true"
                />
                <Label htmlFor={`${fieldId}-spares`} className="text-label">
                  {SPARES}
                </Label>
                <Input
                  id={`${fieldId}-spares`}
                  inputMode="numeric"
                  value={spareText}
                  onChange={(event) => {
                    const text = event.currentTarget.value;
                    setSpareText(text);
                    answer({ spareCount: count(text) });
                  }}
                  className="min-h-11 rounded-md text-body"
                  data-packet-spares="true"
                />
              </Group>
            ) : null}

            {step === "non_spillable" ? (
              <Group title={GROUP_TITLES.nonSpillable} step="non_spillable">
                <Choice<YesNo>
                  name="non_spillable"
                  value={answers.markedNonSpillable}
                  options={["yes", "no"]}
                  onChange={(value) => answer({ markedNonSpillable: value })}
                />
              </Group>
            ) : null}

            {step === "device" ? (
              <Group title={GROUP_TITLES.device} step="device">
                {(
                  Object.keys(DEVICE_FIELDS) as (keyof AirTravelDeviceFacts)[]
                ).map((key) => (
                  <div key={key} className="flex flex-col gap-1">
                    <Label htmlFor={`${fieldId}-${key}`} className="text-label">
                      {DEVICE_FIELDS[key]}
                    </Label>
                    <Input
                      id={`${fieldId}-${key}`}
                      value={device[key] ?? ""}
                      maxLength={160}
                      onChange={(event) => {
                        const text = event.currentTarget.value;
                        setDevice((current) => ({
                          ...current,
                          [key]: text === "" ? null : text,
                        }));
                        setPreview(null);
                      }}
                      className="min-h-11 rounded-md text-body"
                      data-packet-device={key}
                    />
                  </div>
                ))}
              </Group>
            ) : null}

            {step === "outcome" ? (
              <Group title={GROUP_TITLES.outcome} step="outcome">
                {preview === null ? (
                  <ReviewButton
                    variant="outline"
                    pending={previewing.pending}
                    pendingLabel={CHECKING_OUTCOME}
                    onPress={() => void seeOutcome()}
                    data-packet-see-outcome="true"
                  >
                    {SEE_OUTCOME}
                  </ReviewButton>
                ) : (
                  <PacketOutcome
                    preview={preview}
                    issuing={issuing.pending}
                    onIssue={() => void issue()}
                    onTryAgain={() => void load()}
                  />
                )}
                {previewing.error === null ? null : (
                  <InlineActionError
                    dataAttribute="data-packet-error"
                    message={previewing.error}
                  />
                )}
                {issuing.error === null ? null : (
                  <InlineActionError
                    dataAttribute="data-packet-error"
                    message={issuing.error}
                  />
                )}
              </Group>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {index === 0 ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className={ACTION_BUTTON_CLASS}
                  onClick={() => {
                    setIndex((current) => Math.max(0, current - 1));
                    setPreview(null);
                  }}
                  data-packet-back="true"
                >
                  {BACK}
                </Button>
              )}
              {step === "outcome" ? null : (
                <ReviewButton
                  variant="default"
                  gatedReason={canGoOn ? null : ANSWER_FIRST}
                  onPress={() =>
                    setIndex((current) =>
                      Math.min(steps.length - 1, current + 1),
                    )
                  }
                  data-packet-next="true"
                >
                  {NEXT}
                </ReviewButton>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function PacketOutcome({
  preview,
  issuing,
  onIssue,
  onTryAgain,
}: {
  readonly preview: PacketPreview;
  readonly issuing: boolean;
  readonly onIssue: () => void;
  readonly onTryAgain: () => void;
}): ReactElement {
  const citations = [
    ...new Set(
      preview.stops
        .map((stop) => stop.citation)
        .filter((citation): citation is string => citation !== null),
    ),
  ];
  const prohibition = preview.stops.some(
    (stop) => stop.code === "damage" || stop.code === "recall",
  );
  return (
    <div className="flex flex-col gap-3" data-packet-outcome={preview.outcome}>
      <p className="text-h2" data-packet-outcome-label="true">
        {preview.outcomeLabel}
      </p>
      <dl
        className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1"
        data-packet-energy="true"
      >
        <dt className="text-label text-muted-foreground">
          {ENERGY_ROWS.calculation}
        </dt>
        <dd className="text-body">{preview.energy.calculation}</dd>
        <dt className="text-label text-muted-foreground">
          {ENERGY_ROWS.rated}
        </dt>
        <dd className="text-body">{preview.energy.rated}</dd>
        <dt className="text-label text-muted-foreground">{ENERGY_ROWS.used}</dt>
        <dd className="text-body">{`${preview.energy.used}. ${preview.energy.basis}`}</dd>
        <dt className="text-label text-muted-foreground">
          {ENERGY_ROWS.limit}
        </dt>
        <dd className="text-body">
          {preview.energy.limit}
          {preview.energy.limitCitation === "" ? null : (
            <span className="block text-muted-foreground italic">
              {preview.energy.limitCitation}
            </span>
          )}
        </dd>
      </dl>
      {preview.mayIssue ? (
        <ReviewButton
          variant="default"
          pending={issuing}
          pendingLabel={ISSUING_PACKET}
          onPress={onIssue}
          data-packet-issue="true"
        >
          {ISSUE_PACKET}
        </ReviewButton>
      ) : (
        <div className="flex flex-col gap-3" data-packet-stopped="true">
          <HardBlockNotice
            state="blocked"
            title={STOPPED_TITLE}
            statement={preview.stops.map((stop) => stop.words).join(" ")}
            citations={citations}
            missingCitation={MISSING_CITATION}
            items={[]}
            paths={[]}
            dataAttribute="air-travel-packet"
          />
          <div>
            <p className="text-body-strong">{WHAT_NEXT}</p>
            <ul className="list-disc pl-6" data-packet-next-steps="true">
              {preview.stops.map((stop) => (
                <li
                  key={`${stop.code}|${stop.words}`}
                  className="text-body"
                  data-packet-stop={stop.code}
                >
                  {stop.nextStep}
                </li>
              ))}
            </ul>
          </div>
          {prohibition ? (
            <p className="text-body-strong" data-packet-no-way-past="true">
              {NO_WAY_PAST}
            </p>
          ) : null}
          {preview.stops.some((stop) => stop.canTryAgain) ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className={ACTION_BUTTON_CLASS}
              onClick={onTryAgain}
              data-packet-try-again="true"
            >
              {TRY_AGAIN}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
