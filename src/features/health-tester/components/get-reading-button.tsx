"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactElement } from "react";

import {
  InlineActionError,
  ReviewButton,
  useActionCall,
} from "@/components/extraction-review/review-controls";

import { fetchTesterReading } from "../actions";
import { FETCH_OUTCOME_WORDS, GET_READING, GETTING_READING } from "../copy";

/**
 * **Get reading** — Rule 11.26; `UX_SPEC.md` §3.7. P1, P4, P6.
 *
 * Every ending says something: a reading recorded, one already on file, none to
 * give, or why it was refused. A press that changed nothing must not look like
 * one that did.
 */
export function GetReadingButton({
  batteryRecordId,
}: {
  readonly batteryRecordId: string;
}): ReactElement {
  const router = useRouter();
  const call = useActionCall();
  const [outcome, setOutcome] = useState<
    keyof typeof FETCH_OUTCOME_WORDS | null
  >(null);

  async function getReading(): Promise<void> {
    setOutcome(null);
    await call.run(async () => {
      const result = await fetchTesterReading({ batteryRecordId });
      if (result.ok) {
        setOutcome(result.data.outcome);
        router.refresh();
      }
      return result;
    });
  }

  return (
    <div className="flex flex-col gap-2 sm:items-start">
      <ReviewButton
        variant="outline"
        pending={call.pending}
        pendingLabel={GETTING_READING}
        onPress={() => void getReading()}
        data-get-reading="true"
      >
        {GET_READING}
      </ReviewButton>
      <p
        role="status"
        data-get-reading-outcome={outcome ?? undefined}
        className={outcome === null ? "sr-only" : "max-w-[40ch] text-body"}
      >
        {outcome === null ? "" : FETCH_OUTCOME_WORDS[outcome]}
      </p>
      {call.error === null ? null : (
        <InlineActionError
          dataAttribute="data-get-reading-error"
          message={call.error}
        />
      )}
    </div>
  );
}
