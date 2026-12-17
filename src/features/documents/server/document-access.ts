import "server-only";

import { data } from "@/data";
import type { RequestContext } from "@/data/contracts";
import {
  EVIDENCE_PACK_DOCUMENT_REFUSAL,
  EVIDENCE_PACK_DOCUMENT_RULE,
  FILING_DOCUMENT_REFUSAL,
  FILING_DOCUMENT_RULE,
  mayOpenDocumentType,
} from "@/domain/access/document-access";
import type { DocumentRender } from "@/types/documents";

/**
 * Whether this reader may open this render, and if not, the rule and the
 * words — Rules 5.27, 8.22, 9.14; `UX_SPEC.md` §3.14.
 *
 * **One test, read by `/documents/[id]` and both document route handlers**,
 * so the page and the bytes can never disagree. Every member reads
 * documents, except a filing (P1 and P4 refused, Rule 8.22) and an evidence
 * pack (P1, P3 and P4 refused; P5 only one prepared for their own grant,
 * Rule 9.14). The caller records the refusal — attempts are evidence.
 */
export async function documentRefusal(
  ctx: RequestContext,
  render: DocumentRender,
): Promise<{ readonly rule: string; readonly words: string } | null> {
  if (render.documentType === "evidence_pack") {
    const refused = {
      rule: EVIDENCE_PACK_DOCUMENT_RULE,
      words: EVIDENCE_PACK_DOCUMENT_REFUSAL,
    };
    if (!mayOpenDocumentType(ctx.role, render.documentType)) return refused;
    // P5 — only a pack naming their own grant (the adapter holds the line).
    const pack = await data.evidencePacks.forDocument(ctx, render.id);
    return pack === null ? refused : null;
  }
  if (!mayOpenDocumentType(ctx.role, render.documentType)) {
    return { rule: FILING_DOCUMENT_RULE, words: FILING_DOCUMENT_REFUSAL };
  }
  return null;
}
