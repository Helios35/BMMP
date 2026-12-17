"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type ReactElement } from "react";

import {
  InlineActionError,
  ReviewButton,
  useActionCall,
} from "@/components/extraction-review/review-controls";
import { ACTION_BUTTON_CLASS } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";

import { recordFireCodeProfile } from "../actions";
import {
  EDIT_PROFILE,
  HOLDS_PERMIT,
  METHOD_LABEL,
  METHOD_PLACEHOLDER,
  PERMIT_EXPIRES_ON,
  PERMIT_ISSUED_BY,
  PERMIT_ISSUED_ON,
  PERMIT_NUMBER,
  PROFILE_BODY,
  PROFILE_METHOD_REQUIRED,
  PROFILE_NOTE,
  PROFILE_NOTE_HINT,
  PROFILE_NOTE_REQUIRED,
  PROFILE_PERMIT_REQUIRED,
  REPLACES,
  SAVING,
} from "../copy";

/**
 * **Record method and permit** — Rule 9.6; `UX_SPEC.md` §3.17. P2 and P6.
 *
 * The storage method (T-72) and, where one is held, the permit — number,
 * issued by, issued on, expires on — with a **required note**. The code
 * edition is never typed: it is read from the rule in force. Saving adds a
 * new entry (the old one is kept and shown as replaced) and **re-checks the
 * site** (Rule 9.10). The server validates again.
 */

export interface FireCodeProfileDefaults {
  readonly method: string;
  readonly permit: {
    readonly number: string;
    readonly issuedBy: string;
    readonly issuedOn: string;
    readonly expiresOn: string;
  } | null;
}

export function FireCodeProfileDialog({
  siteKey,
  siteLabel,
  methods,
  defaults,
}: {
  readonly siteKey: string;
  readonly siteLabel: string;
  /** T-72's values and labels, in order. */
  readonly methods: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly defaults: FireCodeProfileDefaults | null;
}): ReactElement {
  const router = useRouter();
  const call = useActionCall();
  const methodId = useId();
  const permitId = useId();
  const numberId = useId();
  const byId = useId();
  const onId = useId();
  const expiresId = useId();
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState(defaults?.method ?? "");
  const [holdsPermit, setHoldsPermit] = useState(
    defaults?.permit !== null && defaults !== null,
  );
  const [number, setNumber] = useState(defaults?.permit?.number ?? "");
  const [issuedBy, setIssuedBy] = useState(defaults?.permit?.issuedBy ?? "");
  const [issuedOn, setIssuedOn] = useState(defaults?.permit?.issuedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(defaults?.permit?.expiresOn ?? "");
  const [note, setNote] = useState("");

  const gated =
    method === ""
      ? PROFILE_METHOD_REQUIRED
      : holdsPermit &&
          (number.trim() === "" ||
            issuedBy.trim() === "" ||
            issuedOn.trim() === "")
        ? PROFILE_PERMIT_REQUIRED
        : note.trim() === ""
          ? PROFILE_NOTE_REQUIRED
          : null;

  async function save(): Promise<void> {
    if (gated !== null) return;
    const result = await call.run(() =>
      recordFireCodeProfile({
        siteKey,
        storageMethod: method,
        permit: holdsPermit
          ? {
              number: number.trim(),
              issuedBy: issuedBy.trim(),
              issuedOn: issuedOn.trim(),
              expiresOn: expiresOn.trim() === "" ? null : expiresOn.trim(),
            }
          : null,
        note: note.trim(),
      }),
    );
    if (result?.ok === true) {
      setOpen(false);
      setNote("");
      router.refresh();
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className={ACTION_BUTTON_CLASS}
        onClick={() => setOpen(true)}
        data-fire-code-edit={siteKey}
      >
        {EDIT_PROFILE}
      </Button>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-lg"
        data-fire-code-dialog="true"
      >
        <DialogHeader>
          <DialogTitle className="text-h2">{EDIT_PROFILE}</DialogTitle>
          <DialogDescription className="text-body">
            {`${siteLabel}. ${PROFILE_BODY}`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={methodId} className="text-label text-foreground">
              {METHOD_LABEL}
            </Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger
                id={methodId}
                className="min-h-11 w-full rounded-md text-body"
                data-fire-code-method="true"
              >
                <SelectValue placeholder={METHOD_PLACEHOLDER} />
              </SelectTrigger>
              <SelectContent>
                {methods.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    className="min-h-11 text-body"
                    data-fire-code-method-option={option.value}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-h-11 items-center gap-3">
            <Checkbox
              id={permitId}
              checked={holdsPermit}
              onCheckedChange={(checked) => setHoldsPermit(checked === true)}
              className="size-5"
              data-fire-code-holds-permit="true"
            />
            <Label htmlFor={permitId} className="text-body text-foreground">
              {HOLDS_PERMIT}
            </Label>
          </div>
          {holdsPermit ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id={numberId}
                label={PERMIT_NUMBER}
                value={number}
                onChange={setNumber}
                data="number"
              />
              <Field
                id={byId}
                label={PERMIT_ISSUED_BY}
                value={issuedBy}
                onChange={setIssuedBy}
                data="issued-by"
              />
              <Field
                id={onId}
                label={PERMIT_ISSUED_ON}
                value={issuedOn}
                onChange={setIssuedOn}
                data="issued-on"
                type="date"
              />
              <Field
                id={expiresId}
                label={PERMIT_EXPIRES_ON}
                value={expiresOn}
                onChange={setExpiresOn}
                data="expires-on"
                type="date"
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label htmlFor={noteId} className="text-label text-foreground">
              {PROFILE_NOTE}
            </Label>
            <Textarea
              id={noteId}
              required
              aria-required="true"
              value={note}
              onChange={(event) => setNote(event.currentTarget.value)}
              className="min-h-16 rounded-md text-body"
              data-fire-code-note="true"
            />
            <p className="text-caption text-muted-foreground">
              {PROFILE_NOTE_HINT}
            </p>
          </div>
          {defaults === null ? null : (
            <p className="text-caption text-muted-foreground">{REPLACES}</p>
          )}
        </div>
        {call.error === null ? null : (
          <InlineActionError
            dataAttribute="data-dialog-error"
            message={call.error}
          />
        )}
        <DialogFooter className="rounded-b-lg">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setOpen(false)}
            className={ACTION_BUTTON_CLASS}
          >
            Cancel
          </Button>
          <ReviewButton
            variant="default"
            pending={call.pending}
            pendingLabel={SAVING}
            gatedReason={gated}
            onPress={() => void save()}
            data-fire-code-save="true"
          >
            {EDIT_PROFILE}
          </ReviewButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  data,
  type = "text",
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly data: string;
  readonly type?: "text" | "date";
}): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-label text-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type={type}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="min-h-11 rounded-md text-body"
        data-fire-code-permit-field={data}
      />
    </div>
  );
}
