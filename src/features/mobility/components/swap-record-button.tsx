"use client";

import { useRouter } from "next/navigation";
import type { ReactElement } from "react";

import {
  InlineActionError,
  ReviewButton,
  useActionCall,
} from "@/components/extraction-review/review-controls";

import { issueSwapRecord } from "../actions";
import { ISSUING_SWAP_RECORD, SWAP_RECORD } from "../copy";

/**
 * **Swap record** — Rule 11.10; `UX_SPEC.md` §3.7. P1, P4, P6.
 *
 * Beside **Log another** right after logging, and on the Documents tab. It
 * issues the record and opens it at `/documents/[id]`. **While
 * identification or classification is unfinished it is disabled and says
 * which** — the same question the builder asks, answered on the server.
 */
export function SwapRecordButton({
  batteryRecordId,
  blockedReason,
  variant = "default",
}: {
  readonly batteryRecordId: string;
  /** What is unfinished, in words; `null` when one can issue. */
  readonly blockedReason: string | null;
  readonly variant?: "default" | "outline";
}): ReactElement {
  const router = useRouter();
  const call = useActionCall();

  async function issue(): Promise<void> {
    let id: string | null = null;
    const result = await call.run(async () => {
      const issued = await issueSwapRecord({ batteryRecordId });
      if (issued.ok) id = issued.data.documentRenderId;
      return issued;
    });
    if (result?.ok === true && id !== null) {
      router.push(`/documents/${id}`);
    }
  }

  // Full width on a phone and its own width from `sm` up, as the record's
  // other header actions are (`record-actions.tsx`).
  return (
    <div className="flex flex-col gap-2 sm:items-start">
      <ReviewButton
        variant={variant}
        pending={call.pending}
        pendingLabel={ISSUING_SWAP_RECORD}
        gatedReason={blockedReason}
        onPress={() => void issue()}
        data-swap-record-button={batteryRecordId}
      >
        {SWAP_RECORD}
      </ReviewButton>
      {call.error === null ? null : (
        <InlineActionError
          dataAttribute="data-swap-record-error"
          message={call.error}
        />
      )}
    </div>
  );
}
