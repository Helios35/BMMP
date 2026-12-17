import type { ReactElement } from "react";

import { INTENT_SURFACE_CLASSES } from "@/components/status/intent-classes";
import { StatusBadge } from "@/components/status/status-badge";
import {
  evidenceGapText,
  type EvidenceDocumentRef,
  type EvidenceLine,
  type EvidencePackSectionContent,
} from "@/domain/evidence/build-evidence-pack-payload";
import { LIMIT_STATE_LABELS } from "@/domain/fire-code/words";
import { cn } from "@/lib/utils";

/**
 * An evidence pack's content as a person reads it on screen — the Make
 * evidence pack dialog before issuing, and `/documents/[id]` beside the
 * stored PDF. Rules 9.3, 9.12, 9.13; T-74; `UX_SPEC.md` §3.14, §3.20.
 *
 * **Every T-74 section, in order, each marked filled or a gap**, and every
 * line where it falls: "Can't tell" with who can supply it, "None in this
 * period", "Not held here" by name, each fire-code limit with its state and
 * citation, and what is "Not checked by the platform". It prints what the
 * payload holds and decides nothing.
 */

function Line({ line }: { readonly line: EvidenceLine }): ReactElement {
  switch (line.kind) {
    case "value":
      return (
        <li className="text-body break-words" data-pack-line="value">
          {line.text}
        </li>
      );
    case "gap":
      return (
        <li
          className={cn(
            "rounded-md px-2 py-1 text-body-strong",
            INTENT_SURFACE_CLASSES.attention,
          )}
          data-pack-line="gap"
        >
          {evidenceGapText(line)}
        </li>
      );
    case "none":
    case "not_held":
      return (
        <li
          className="rounded-md border border-border px-2 py-1 text-body-strong"
          data-pack-line={line.kind}
        >
          {line.text}
        </li>
      );
    case "reading":
      return (
        <li
          className="flex flex-col gap-1"
          data-pack-line="reading"
          data-pack-reading-state={line.state}
        >
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-body break-words">{line.text}</span>
            <StatusBadge
              system="fire_code_limit_state"
              value={line.state}
              size="sm"
            />
          </span>
          {line.stateLabel === LIMIT_STATE_LABELS[line.state] ? null : (
            <span className="text-body-strong">{line.stateLabel}</span>
          )}
          <span className="text-caption text-muted-foreground">
            {line.citation}
          </span>
        </li>
      );
    case "not_checked":
      return (
        <li className="flex flex-col gap-0.5" data-pack-line="not_checked">
          <span className="text-body break-words">{line.text}</span>
          <span className="text-caption text-muted-foreground">
            {line.citation}
          </span>
        </li>
      );
  }
}

export function EvidencePackSummary({
  opening,
  gapsWords,
  sections,
  manifest = null,
}: {
  /** Rule 9.13's opening sentence. */
  readonly opening: string;
  readonly gapsWords: string;
  readonly sections: readonly EvidencePackSectionContent[];
  /** The documents the pack includes — shown on the documents page. */
  readonly manifest?: readonly EvidenceDocumentRef[] | null;
}): ReactElement {
  return (
    <div className="flex flex-col gap-4" data-evidence-pack-summary="true">
      <p
        className="rounded-md border border-border p-3 text-body-strong"
        data-evidence-pack-opening="true"
      >
        {opening}
      </p>
      <p className="text-body" data-evidence-pack-gaps="true">
        {gapsWords}
      </p>
      <ol className="flex list-none flex-col gap-4">
        {sections.map((section) => (
          <li
            key={section.section}
            className="flex flex-col gap-2 border-t border-border pt-3"
            data-pack-section={section.section}
            data-pack-section-status={section.status}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-body-strong">{section.label}</h3>
              <StatusBadge
                system="evidence_section_status"
                value={section.status}
                size="sm"
              />
            </div>
            <ul className="flex list-none flex-col gap-1">
              {section.lines.map((line, index) => (
                <Line key={String(index)} line={line} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {manifest === null ? null : (
        <div
          className="flex flex-col gap-1 border-t border-border pt-3"
          data-pack-manifest="true"
        >
          <h3 className="text-body-strong">Documents this pack includes</h3>
          {manifest.length === 0 ? (
            <p className="text-body">None in this period</p>
          ) : (
            <ul className="flex list-none flex-col gap-1">
              {manifest.map((document) => (
                <li
                  key={document.documentRenderId}
                  className="text-mono break-all"
                >
                  {`${document.documentType} · ${document.documentRenderId} · ${document.contentHash}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
