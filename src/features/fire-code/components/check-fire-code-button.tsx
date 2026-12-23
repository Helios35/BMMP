"use client";

import { useRouter } from "next/navigation";
import type { ReactElement } from "react";

import {
  InlineActionError,
  ReviewButton,
  useActionCall,
} from "@/components/extraction-review/review-controls";

import { checkFireCodeNow } from "../actions";
import { CHECK_NOW, CHECKING } from "../copy";

/**
 * **Check now** — P2 and P6 (Rule 9.10). Re-reads every site and raises or
 * resolves its alerts, then the page re-renders from `src/data`. Rendered
 * only for the roles the fire-code action map lets act; the Server Action
 * asks again. A refusal renders beside the button.
 */
export function CheckFireCodeButton(): ReactElement {
  const router = useRouter();
  const call = useActionCall();

  async function check(): Promise<void> {
    const result = await call.run(() => checkFireCodeNow({}));
    if (result?.ok === true) router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <ReviewButton
        variant="outline"
        size="lg"
        pending={call.pending}
        pendingLabel={CHECKING}
        onPress={() => void check()}
        data-fire-code-check-now="true"
      >
        {CHECK_NOW}
      </ReviewButton>
      {call.error === null ? null : (
        <InlineActionError
          dataAttribute="data-fire-code-check-error"
          message={call.error}
        />
      )}
    </div>
  );
}
