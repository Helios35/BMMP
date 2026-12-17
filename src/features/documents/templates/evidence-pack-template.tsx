import type { ReactElement } from "react";
import {
  StyleSheet,
  Text,
  View,
  type DocumentProps,
} from "@react-pdf/renderer";

import {
  evidenceGapText,
  type EvidenceLine,
  type EvidencePackPayload,
} from "@/domain/evidence/build-evidence-pack-payload";

import { Caption, DocumentFrame, PDF_COLOR } from "./document-frame";
import { CAPTIONS } from "./template-copy";

/**
 * The insurer evidence pack — Rules 9.12, 9.13; T-38 `evidence_pack`; T-74;
 * `TECHNICAL_SPEC.md` §8.6.
 *
 * **It prints the payload and decides nothing.** It opens with Rule 9.13's
 * sentence, then every T-74 section in order: what exists, and **every gap
 * where it falls** — "Can't tell", "None in this period", "Not held here" by
 * name. Every limit, unit, edition and citation is the rule data's, verbatim
 * (Rule 1.23); everything not checked reads "Not checked by the platform".
 * Every date on the page comes from the snapshot, the reading's included, so
 * the same snapshot makes the same bytes (§8.1). The manifest closes it.
 */

export const EVIDENCE_PACK_TEMPLATE = {
  templateKey: "evidence_pack",
  templateVersion: "1",
} as const;

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: 700, marginBottom: 8 },
  notice: {
    borderWidth: 1.5,
    borderColor: PDF_COLOR.rule,
    padding: 8,
    marginBottom: 14,
  },
  noticeText: { fontSize: 10, fontWeight: 700, lineHeight: 1.35 },
  section: { marginBottom: 12 },
  row: { flexDirection: "row", gap: 8, marginBottom: 2 },
  term: { width: 110, fontSize: 9, color: PDF_COLOR.muted },
  value: { flex: 1, fontSize: 9, lineHeight: 1.3 },
  block: {
    borderTopWidth: 0.75,
    borderTopColor: PDF_COLOR.rule,
    paddingTop: 6,
    marginBottom: 8,
  },
  blockLabel: { fontSize: 11, fontWeight: 700, marginBottom: 3 },
  line: { fontSize: 9, lineHeight: 1.3, marginBottom: 2 },
  reading: { fontSize: 9, lineHeight: 1.3, marginBottom: 1 },
  readingState: { fontSize: 9, fontWeight: 700 },
  citation: { fontSize: 8, color: PDF_COLOR.muted, marginBottom: 3 },
  gap: {
    fontSize: 9,
    fontWeight: 700,
    borderWidth: 1,
    borderColor: PDF_COLOR.rule,
    padding: 3,
    marginBottom: 2,
  },
  manifest: { fontSize: 8, lineHeight: 1.3, marginBottom: 1 },
});

function Row({
  term,
  children,
}: {
  readonly term: string;
  readonly children: string;
}): ReactElement {
  return (
    <View style={styles.row}>
      <Text style={styles.term}>{term}</Text>
      <Text style={styles.value}>{children}</Text>
    </View>
  );
}

function Line({ line }: { readonly line: EvidenceLine }): ReactElement {
  switch (line.kind) {
    case "value":
      return <Text style={styles.line}>{line.text}</Text>;
    case "gap":
      return <Text style={styles.gap}>{evidenceGapText(line)}</Text>;
    case "none":
    case "not_held":
      return <Text style={styles.gap}>{line.text}</Text>;
    case "reading":
      return (
        <View wrap={false}>
          <Text style={styles.reading}>
            {`${line.text} — `}
            <Text style={styles.readingState}>{line.stateLabel}</Text>
          </Text>
          <Text style={styles.citation}>{line.citation}</Text>
        </View>
      );
    case "not_checked":
      return (
        <View wrap={false}>
          <Text style={styles.reading}>{line.text}</Text>
          <Text style={styles.citation}>{line.citation}</Text>
        </View>
      );
  }
}

export function EvidencePackTemplate({
  payload,
  verificationCode,
}: {
  readonly payload: EvidencePackPayload;
  readonly verificationCode: string;
}): ReactElement<DocumentProps> {
  return DocumentFrame({
    identity: payload.document,
    verificationCode,
    title: payload.title,
    children: (
      <>
        <Text style={styles.title}>{payload.title}</Text>
        <View style={styles.notice} wrap={false}>
          <Text style={styles.noticeText}>{payload.opening}</Text>
        </View>

        <View style={styles.section}>
          <Row term={CAPTIONS.packScope}>{payload.scope.words}</Row>
          <Row term={CAPTIONS.packPeriod}>{payload.period.words}</Row>
          <Row term={CAPTIONS.packGaps}>{payload.gaps.words}</Row>
          <Row term={CAPTIONS.issuedAt}>{payload.issuedAtText}</Row>
        </View>

        {payload.sections.map((section) => (
          <View key={section.section} style={styles.block}>
            <Text style={styles.blockLabel}>{section.label}</Text>
            {section.lines.map((line, index) => (
              <Line key={String(index)} line={line} />
            ))}
          </View>
        ))}

        <View style={styles.block}>
          <Caption>{CAPTIONS.packManifest}</Caption>
          {payload.manifest.documents.length === 0 ? (
            <Text style={styles.manifest}>{CAPTIONS.packManifestNone}</Text>
          ) : (
            payload.manifest.documents.map((document) => (
              <Text key={document.documentRenderId} style={styles.manifest}>
                {`${document.documentType} · ${document.documentRenderId} · ${document.contentHash} · ${document.status}`}
              </Text>
            ))
          )}
        </View>
      </>
    ),
  });
}
