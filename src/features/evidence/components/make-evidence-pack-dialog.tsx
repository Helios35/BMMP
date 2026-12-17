"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type ReactElement } from "react";

import { EvidencePackSummary } from "@/components/documents/evidence-pack-summary";
import {
  InlineActionError,
  ReviewButton,
  useActionCall,
} from "@/components/extraction-review/review-controls";
import { ACTION_BUTTON_CLASS } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { EvidencePackContent } from "@/domain/evidence/build-evidence-pack-payload";

import {
  issueEvidencePack,
  previewEvidencePack,
  type PackPreviewResult,
} from "../actions";
import {
  ALL_SITES,
  CHECK_PACK,
  CHECKING_PACK,
  ISSUE_PACK,
  ISSUED_OPEN,
  ISSUING,
  MAKE_PACK,
  NO_GRANT,
  PACK_BODY,
  PERIOD_END,
  PERIOD_REQUIRED,
  PERIOD_START,
  PREPARED_FOR,
  PREVIEW_FIRST,
  SCOPE,
} from "../copy";

/**
 * **Make evidence pack** — Rule 9.12; `UX_SPEC.md` §3.20. P2 and P6.
 *
 * Site or all sites, a start and end date, and optionally the P5 grant it is
 * prepared for; then **each T-74 section as filled or a gap**, read on the
 * server exactly as Issue would read it; then **Issue pack** — one deliberate
 * act, no draft. Changing a choice clears what was shown, so nothing is
 * issued that the person didn't see.
 */

const ALL = "__all__";
const NONE = "__none__";

export interface PackGrantOption {
  readonly membershipId: string;
  readonly label: string;
}

export function MakeEvidencePackDialog({
  sites,
  grants,
  today,
  defaultStart,
}: {
  readonly sites: readonly { readonly key: string; readonly label: string }[];
  readonly grants: readonly PackGrantOption[];
  readonly today: string;
  readonly defaultStart: string;
}): ReactElement {
  const router = useRouter();
  const preview = useActionCall();
  const issue = useActionCall();
  const scopeId = useId();
  const startId = useId();
  const endId = useId();
  const grantId = useId();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState(ALL);
  const [startOn, setStartOn] = useState(defaultStart);
  const [endOn, setEndOn] = useState(today);
  const [grant, setGrant] = useState(NONE);
  const [content, setContent] = useState<EvidencePackContent | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [issuedId, setIssuedId] = useState<string | null>(null);

  const choices = {
    siteKey: scope === ALL ? null : scope,
    startOn,
    endOn,
    preparedForMembershipId: grant === NONE ? null : grant,
  };
  const periodGate = startOn === "" || endOn === "" ? PERIOD_REQUIRED : null;

  function changed(apply: () => void): void {
    apply();
    setContent(null);
    setRefusal(null);
    setIssuedId(null);
  }

  async function show(): Promise<void> {
    if (periodGate !== null) return;
    let read: PackPreviewResult | null = null;
    await preview.run(async () => {
      const result = await previewEvidencePack(choices);
      if (result.ok) read = result.data;
      return result;
    });
    const shown = read as PackPreviewResult | null;
    if (shown === null) return;
    if (shown.kind === "refused") {
      setContent(null);
      setRefusal(shown.words);
    } else {
      setRefusal(null);
      setContent(shown.content);
    }
  }

  async function confirm(): Promise<void> {
    if (content === null) return;
    let id: string | null = null;
    const result = await issue.run(async () => {
      const issued = await issueEvidencePack(choices);
      if (issued.ok) id = issued.data.documentRenderId;
      return issued;
    });
    if (result?.ok === true) {
      setIssuedId(id);
      router.refresh();
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) changed(() => undefined);
      }}
    >
      <Button
        type="button"
        size="lg"
        className={ACTION_BUTTON_CLASS}
        onClick={() => setOpen(true)}
        data-make-evidence-pack="true"
      >
        {MAKE_PACK}
      </Button>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-lg sm:max-w-2xl"
        data-evidence-pack-dialog="true"
      >
        <DialogHeader>
          <DialogTitle className="text-h2">{MAKE_PACK}</DialogTitle>
          <DialogDescription className="text-body">
            {PACK_BODY}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={scopeId} className="text-label text-foreground">
              {SCOPE}
            </Label>
            <Select
              value={scope}
              onValueChange={(value) => changed(() => setScope(value))}
            >
              <SelectTrigger
                id={scopeId}
                className="min-h-11 w-full rounded-md text-body"
                data-evidence-pack-scope="true"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL} className="min-h-11 text-body">
                  {ALL_SITES}
                </SelectItem>
                {sites.map((site) => (
                  <SelectItem
                    key={site.key}
                    value={site.key}
                    className="min-h-11 text-body"
                  >
                    {site.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={startId} className="text-label text-foreground">
              {PERIOD_START}
            </Label>
            <Input
              id={startId}
              type="date"
              max={today}
              value={startOn}
              onChange={(event) => {
                const next = event.currentTarget.value;
                changed(() => setStartOn(next));
              }}
              className="min-h-11 rounded-md text-body"
              data-evidence-pack-start="true"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={endId} className="text-label text-foreground">
              {PERIOD_END}
            </Label>
            <Input
              id={endId}
              type="date"
              max={today}
              value={endOn}
              onChange={(event) => {
                const next = event.currentTarget.value;
                changed(() => setEndOn(next));
              }}
              className="min-h-11 rounded-md text-body"
              data-evidence-pack-end="true"
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={grantId} className="text-label text-foreground">
              {PREPARED_FOR}
            </Label>
            <Select
              value={grant}
              onValueChange={(value) => changed(() => setGrant(value))}
            >
              <SelectTrigger
                id={grantId}
                className="min-h-11 w-full rounded-md text-body"
                data-evidence-pack-grant="true"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE} className="min-h-11 text-body">
                  {NO_GRANT}
                </SelectItem>
                {grants.map((option) => (
                  <SelectItem
                    key={option.membershipId}
                    value={option.membershipId}
                    className="min-h-11 text-body"
                    data-evidence-pack-grant-option={option.membershipId}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <ReviewButton
            variant="outline"
            pending={preview.pending}
            pendingLabel={CHECKING_PACK}
            gatedReason={periodGate}
            onPress={() => void show()}
            data-evidence-pack-preview="true"
          >
            {CHECK_PACK}
          </ReviewButton>
        </div>
        {preview.error === null ? null : (
          <InlineActionError
            dataAttribute="data-dialog-error"
            message={preview.error}
          />
        )}
        {refusal === null ? null : (
          <p
            className="rounded-md border border-border p-3 text-body-strong"
            data-evidence-pack-refused="true"
          >
            {refusal}
          </p>
        )}
        {content === null ? null : (
          <EvidencePackSummary
            opening={content.opening}
            gapsWords={content.gaps.words}
            sections={content.sections}
          />
        )}
        {issue.error === null ? null : (
          <InlineActionError
            dataAttribute="data-dialog-error"
            message={issue.error}
          />
        )}
        {issuedId === null ? null : (
          <Link
            href={`/documents/${issuedId}`}
            className="min-h-11 content-center text-label underline underline-offset-4"
            data-evidence-pack-issued={issuedId}
          >
            {ISSUED_OPEN}
          </Link>
        )}
        <DialogFooter className="rounded-b-lg">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setOpen(false)}
            className={ACTION_BUTTON_CLASS}
          >
            {issuedId === null ? "Cancel" : "Close"}
          </Button>
          {issuedId !== null ? null : (
            <ReviewButton
              variant="default"
              pending={issue.pending}
              pendingLabel={ISSUING}
              gatedReason={content === null ? PREVIEW_FIRST : null}
              onPress={() => void confirm()}
              data-evidence-pack-issue="true"
            >
              {ISSUE_PACK}
            </ReviewButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
