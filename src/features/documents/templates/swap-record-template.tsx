import type { ReactElement } from "react";
import {
  StyleSheet,
  Text,
  View,
  type DocumentProps,
} from "@react-pdf/renderer";

import type { SwapRecordPayload } from "@/domain/mobility/build-swap-record-payload";

import { Caption, DocumentFrame, PDF_COLOR } from "./document-frame";
import { CAPTIONS } from "./template-copy";

/**
 * The swap record — Rules 11.10, 11.11; T-38 `swap_record`; T-76;
 * `TECHNICAL_SPEC.md` §8.7.
 *
 * **It prints the payload and decides nothing.** "This is not a shipping
 * paper." heads it; then the battery as confirmed, its classification with
 * every rule version and citation, its condition, its container and clock
 * start, and the work-vehicle answer — every condition with its citation and
 * "You check", or the reason it doesn't fit, or what is missing. **It holds
 * no customer's name**: the lines for who handed it over are blank, filled in
 * by hand (Rule 11.9). Every date comes from the snapshot (§8.1).
 */

export const SWAP_RECORD_TEMPLATE = {
  templateKey: "swap_record",
  templateVersion: "1",
} as const;

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: 700, marginBottom: 8 },
  notice: {
    borderWidth: 1.5,
    borderColor: PDF_COLOR.rule,
    padding: 8,
    marginBottom: 12,
  },
  noticeText: { fontSize: 11, fontWeight: 700 },
  block: {
    borderTopWidth: 0.75,
    borderTopColor: PDF_COLOR.rule,
    paddingTop: 6,
    marginBottom: 8,
  },
  row: { flexDirection: "row", gap: 8, marginBottom: 2 },
  term: { width: 120, fontSize: 9, color: PDF_COLOR.muted },
  value: { flex: 1, fontSize: 9, lineHeight: 1.3 },
  answer: { fontSize: 13, fontWeight: 700, marginBottom: 4 },
  line: { fontSize: 9, lineHeight: 1.3, marginBottom: 1 },
  check: { fontSize: 9, fontWeight: 700 },
  citation: { fontSize: 8, color: PDF_COLOR.muted, marginBottom: 3 },
  strong: {
    fontSize: 9,
    fontWeight: 700,
    borderWidth: 1,
    borderColor: PDF_COLOR.rule,
    padding: 3,
    marginBottom: 4,
  },
  handLine: { flexDirection: "row", gap: 8, marginTop: 14 },
  handTerm: { width: 120, fontSize: 9 },
  handRule: {
    flex: 1,
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLOR.rule,
  },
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

function Cited({
  text,
  citation,
  check,
}: {
  readonly text: string;
  readonly citation: string;
  readonly check?: string;
}): ReactElement {
  return (
    <View wrap={false}>
      <Text style={styles.line}>
        {check === undefined ? null : (
          <Text style={styles.check}>{`${check}: `}</Text>
        )}
        {text}
      </Text>
      {citation === "" ? null : <Text style={styles.citation}>{citation}</Text>}
    </View>
  );
}

export function SwapRecordTemplate({
  payload,
  verificationCode,
}: {
  readonly payload: SwapRecordPayload;
  readonly verificationCode: string;
}): ReactElement<DocumentProps> {
  const work = payload.workVehicle;
  const packaging = work.damagedPackaging;
  return DocumentFrame({
    identity: payload.document,
    verificationCode,
    title: payload.title,
    children: (
      <>
        <Text style={styles.title}>{payload.title}</Text>
        <View style={styles.notice} wrap={false}>
          <Text style={styles.noticeText}>{payload.notAShippingPaper}</Text>
        </View>

        <View style={styles.block}>
          <Row term={CAPTIONS.swapRecord}>{payload.record.recordNumber}</Row>
          <Row term={CAPTIONS.swapSite}>{payload.site}</Row>
          <Row term={CAPTIONS.issuedAt}>{payload.issuedAtText}</Row>
          <Row term={CAPTIONS.swapIssuedBy}>{payload.issuedBy.name}</Row>
        </View>

        <View style={styles.block}>
          <Caption>{CAPTIONS.swapBattery}</Caption>
          <Row term={CAPTIONS.swapMaker}>{payload.battery.maker}</Row>
          <Row term={CAPTIONS.swapModel}>{payload.battery.model}</Row>
          <Row term={CAPTIONS.swapPartNumber}>{payload.battery.partNumber}</Row>
          <Row term={CAPTIONS.swapChemistry}>{payload.battery.chemistry}</Row>
          <Row term={CAPTIONS.swapVoltage}>{payload.battery.voltage}</Row>
          <Row term={CAPTIONS.swapCapacity}>{payload.battery.capacity}</Row>
          <Row term={CAPTIONS.swapEnergy}>{payload.battery.energy}</Row>
          <Row term={CAPTIONS.swapWeight}>{payload.battery.weight}</Row>
          <Row term={CAPTIONS.swapSource}>{payload.sourceReference}</Row>
        </View>

        <View style={styles.block}>
          <Row term={CAPTIONS.swapClassification}>
            {payload.classification.label}
          </Row>
          <Text style={styles.line}>{payload.classification.reasoning}</Text>
          {payload.classification.versions.map((version) => (
            <Cited
              key={`${version.text}|${version.citation}`}
              text={version.text}
              citation={version.citation}
            />
          ))}
          <Row term={CAPTIONS.swapCondition}>{payload.condition.label}</Row>
          <Row term={CAPTIONS.swapFlags}>
            {payload.condition.flags.length === 0
              ? CAPTIONS.swapNone
              : payload.condition.flags.join(", ")}
          </Row>
          <Row term={CAPTIONS.swapContainer}>
            {payload.container?.code ?? payload.containerWords ?? ""}
          </Row>
          {payload.container === null ? null : (
            <Row term={CAPTIONS.swapClockStart}>
              {payload.container.clockStart}
            </Row>
          )}
        </View>

        <View style={styles.block}>
          <Caption>{CAPTIONS.swapWorkVehicle}</Caption>
          <Text style={styles.answer}>{work.answerLabel}</Text>
          {work.rule === null ? null : (
            <Row term={CAPTIONS.swapRule}>{work.rule}</Row>
          )}
          {work.reasons.map((reason) => (
            <Cited
              key={`${reason.text}|${reason.citation}`}
              text={reason.text}
              citation={reason.citation}
            />
          ))}
          {work.needsShipment === null ? null : (
            <Text style={styles.strong}>{work.needsShipment}</Text>
          )}
          {work.conditions.map((condition) => (
            <Cited
              key={`${condition.text}|${condition.citation}`}
              text={condition.text}
              citation={condition.citation}
              check={condition.check}
            />
          ))}
          {work.doNotRely === null ? null : (
            <Text style={styles.strong}>{work.doNotRely}</Text>
          )}
          {packaging === null ? null : packaging.kind === "not_on_file" ? (
            <Text style={styles.strong}>{packaging.words}</Text>
          ) : (
            <View>
              <Caption>{CAPTIONS.swapPackaging}</Caption>
              {packaging.items.map((item) => (
                <Cited
                  key={item.item}
                  text={`${item.item}: ${item.requirement}`}
                  citation={item.citation}
                />
              ))}
              <Cited
                text={`${CAPTIONS.swapMarking}: ${packaging.markingText}`}
                citation={packaging.markingCitation}
              />
            </View>
          )}
        </View>

        <View style={styles.block} wrap={false}>
          <Caption>{CAPTIONS.swapByHand}</Caption>
          {payload.handLines.map((line) => (
            <View key={line} style={styles.handLine}>
              <Text style={styles.handTerm}>{line}</Text>
              <View style={styles.handRule} />
            </View>
          ))}
        </View>
      </>
    ),
  });
}
