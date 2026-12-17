import {
  EVIDENCE_PACK_SECTIONS,
  type EvidencePackSection,
} from "@/domain/taxonomy/evidence-pack-section";
import type { JsonObject, JsonValue } from "@/types/common";

import type {
  EvidenceDocumentRef,
  EvidenceLine,
  EvidencePackContent,
  EvidencePackSectionContent,
  EvidenceSectionStatus,
} from "./build-evidence-pack-payload";

/**
 * An evidence pack read back from its render's stored input —
 * `TECHNICAL_SPEC.md` §8.2, §8.6; Rule 9.12.
 *
 * `/documents/[id]` shows what the pack says from **the snapshot it was
 * issued with**, never from today's records or today's rule data. A snapshot
 * that does not read as a pack is `null`, and the page falls back to the
 * render's own record — it never invents a line.
 */

export type StoredEvidencePack = Pick<
  EvidencePackContent,
  "title" | "opening" | "issuedAtText" | "sections" | "gaps" | "manifest"
> & {
  readonly scopeWords: string;
  readonly periodWords: string;
  readonly preparedForMembershipId: string | null;
};

function text(value: JsonValue | undefined): string | null {
  return typeof value === "string" ? value : null;
}

function object(value: JsonValue | undefined): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function lineOf(value: JsonValue): EvidenceLine | null {
  const line = object(value);
  if (line === null) return null;
  switch (line.kind) {
    case "value":
    case "none":
    case "not_held": {
      const words = text(line.text);
      return words === null ? null : { kind: line.kind, text: words };
    }
    case "gap": {
      const what = text(line.what);
      const why = text(line.why);
      const fixer = text(line.fixer);
      return what === null || why === null || fixer === null
        ? null
        : { kind: "gap", what, why, fixer };
    }
    case "reading": {
      const words = text(line.text);
      const state = text(line.state);
      const stateLabel = text(line.stateLabel);
      const citation = text(line.citation);
      return words === null ||
        state === null ||
        stateLabel === null ||
        citation === null
        ? null
        : {
            kind: "reading",
            text: words,
            state: state as Extract<EvidenceLine, { kind: "reading" }>["state"],
            stateLabel,
            citation,
          };
    }
    case "not_checked": {
      const words = text(line.text);
      const citation = text(line.citation);
      return words === null || citation === null
        ? null
        : { kind: "not_checked", text: words, citation };
    }
    default:
      return null;
  }
}

const STATUSES: readonly EvidenceSectionStatus[] = [
  "filled",
  "gap",
  "none",
  "not_held",
];

function sectionOf(value: JsonValue): EvidencePackSectionContent | null {
  const section = object(value);
  if (section === null || !Array.isArray(section.lines)) return null;
  const key = text(section.section);
  const label = text(section.label);
  const status = text(section.status);
  const lines = section.lines.map(lineOf);
  if (
    key === null ||
    !(EVIDENCE_PACK_SECTIONS as readonly string[]).includes(key) ||
    label === null ||
    status === null ||
    !(STATUSES as readonly string[]).includes(status) ||
    lines.some((line) => line === null)
  ) {
    return null;
  }
  return {
    section: key as EvidencePackSection,
    label,
    lines: lines as EvidenceLine[],
    gaps: typeof section.gaps === "number" ? section.gaps : 0,
    status: status as EvidenceSectionStatus,
  };
}

function documentOf(value: JsonValue): EvidenceDocumentRef | null {
  const document = object(value);
  if (document === null) return null;
  const documentRenderId = text(document.documentRenderId);
  const documentType = text(document.documentType);
  const contentHash = text(document.contentHash);
  const status = text(document.status);
  return documentRenderId === null ||
    documentType === null ||
    contentHash === null ||
    status === null
    ? null
    : { documentRenderId, documentType, contentHash, status };
}

export function readStoredEvidencePack(
  snapshot: JsonObject,
): StoredEvidencePack | null {
  const title = text(snapshot.title);
  const opening = text(snapshot.opening);
  const issuedAtText = text(snapshot.issuedAtText);
  const scope = object(snapshot.scope);
  const period = object(snapshot.period);
  const gaps = object(snapshot.gaps);
  const manifest = object(snapshot.manifest);
  const preparedFor = object(snapshot.preparedFor);
  if (
    snapshot.documentType !== "evidence_pack" ||
    title === null ||
    opening === null ||
    issuedAtText === null ||
    scope === null ||
    period === null ||
    gaps === null ||
    manifest === null ||
    !Array.isArray(snapshot.sections) ||
    !Array.isArray(manifest.documents)
  ) {
    return null;
  }
  const sections = snapshot.sections.map(sectionOf);
  const documents = manifest.documents.map(documentOf);
  if (
    sections.some((section) => section === null) ||
    documents.some((document) => document === null)
  ) {
    return null;
  }
  return {
    title,
    opening,
    issuedAtText,
    scopeWords: text(scope.words) ?? "",
    periodWords: text(period.words) ?? "",
    preparedForMembershipId: text(preparedFor?.membershipId),
    sections: sections as EvidencePackSectionContent[],
    gaps: {
      records: typeof gaps.records === "number" ? gaps.records : 0,
      notHeld: typeof gaps.notHeld === "number" ? gaps.notHeld : 0,
      words: text(gaps.words) ?? "",
    },
    manifest: { documents: documents as EvidenceDocumentRef[] },
  };
}
