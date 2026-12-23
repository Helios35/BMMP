import type { ReactElement } from "react";
import {
  StyleSheet,
  Text,
  View,
  type DocumentProps,
} from "@react-pdf/renderer";

import type { AirTravelPacketPayload } from "@/domain/mobility/build-air-travel-packet-payload";

import { Caption, DocumentFrame, PDF_COLOR } from "./document-frame";
import { CAPTIONS } from "./template-copy";

/**
 * The air travel packet — Rules 11.13–11.19; T-38 `air_travel_packet`; T-75;
 * `TECHNICAL_SPEC.md` §8.7.
 *
 * **It prints the payload and decides nothing**, in Rule 11.18's order: the
 * outcome with its citation; what the traveller and the airline do; the
 * battery and device facts; the energy calculation; the test summary or the
 * non-spillable mark; **the package mark at full size**, alone on its block
 * so it can be cut out; a device card; airline notes under their heading,
 * each with its source and start date, **never the outcome**; and the rule
 * version. **A device fact nobody gave prints as a line to write on** (Rule
 * 11.14). Every limit, mark and citation is the rule data's (Rule 11.4). It
 * holds no traveller's name, contact, flight or health (Rule 11.19). Every
 * date comes from the snapshot (§8.1).
 */

export const AIR_TRAVEL_PACKET_TEMPLATE = {
  templateKey: "air_travel_packet",
  templateVersion: "2",
} as const;

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: 700, marginBottom: 6 },
  scope: { fontSize: 9, color: PDF_COLOR.muted, marginBottom: 10 },
  outcome: {
    borderWidth: 2,
    borderColor: PDF_COLOR.rule,
    padding: 10,
    marginBottom: 12,
  },
  outcomeLabel: { fontSize: 18, fontWeight: 700, marginBottom: 4 },
  outcomeSentence: { fontSize: 11, marginBottom: 4 },
  block: {
    borderTopWidth: 0.75,
    borderTopColor: PDF_COLOR.rule,
    paddingTop: 6,
    marginBottom: 8,
  },
  row: { flexDirection: "row", gap: 8, marginBottom: 2 },
  term: { width: 150, fontSize: 9, color: PDF_COLOR.muted },
  value: { flex: 1, fontSize: 9, lineHeight: 1.3 },
  handRow: { marginTop: 8 },
  handRule: {
    flex: 1,
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLOR.rule,
  },
  line: { fontSize: 9, lineHeight: 1.3, marginBottom: 1 },
  citation: { fontSize: 8, color: PDF_COLOR.muted, marginBottom: 3 },
  mark: {
    borderWidth: 3,
    borderColor: PDF_COLOR.rule,
    paddingVertical: 28,
    paddingHorizontal: 12,
    alignItems: "center",
    marginBottom: 4,
  },
  markText: { fontSize: 34, fontWeight: 700, letterSpacing: 1 },
  card: {
    borderWidth: 1.5,
    borderColor: PDF_COLOR.rule,
    borderStyle: "dashed",
    padding: 10,
    marginBottom: 8,
  },
  notesHeading: { fontSize: 11, fontWeight: 700, marginBottom: 2 },
  noteCaption: { fontSize: 8, color: PDF_COLOR.muted, marginBottom: 4 },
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

/** A device fact, or a ruled line to fill in by hand where it wasn't given (Rule 11.14). */
function DeviceFact({
  term,
  value,
}: {
  readonly term: string;
  readonly value: string | null;
}): ReactElement {
  if (value !== null) return <Row term={term}>{value}</Row>;
  return (
    <View style={[styles.row, styles.handRow]}>
      <Text style={styles.term}>{term}</Text>
      <View style={styles.handRule} />
    </View>
  );
}

function Cited({
  text,
  citation,
}: {
  readonly text: string;
  readonly citation: string;
}): ReactElement {
  return (
    <View wrap={false}>
      <Text style={styles.line}>{text}</Text>
      <Text style={styles.citation}>{citation}</Text>
    </View>
  );
}

export function AirTravelPacketTemplate({
  payload,
  verificationCode,
}: {
  readonly payload: AirTravelPacketPayload;
  readonly verificationCode: string;
}): ReactElement<DocumentProps> {
  return DocumentFrame({
    identity: payload.document,
    verificationCode,
    title: payload.title,
    children: (
      <>
        <Text style={styles.title}>{payload.title}</Text>
        <Text style={styles.scope}>{payload.scope}</Text>

        {/* 1. The outcome, in one sentence, with its citation. */}
        <View style={styles.outcome} wrap={false}>
          <Caption>{CAPTIONS.packetOutcome}</Caption>
          <Text style={styles.outcomeLabel}>{payload.outcome.label}</Text>
          <Text style={styles.outcomeSentence}>{payload.outcome.sentence}</Text>
          <Text style={styles.citation}>{payload.outcome.citation}</Text>
        </View>

        {/* 2. What the traveller does, and what the airline does. */}
        <View style={styles.block}>
          <Caption>{CAPTIONS.packetTraveller}</Caption>
          {payload.traveller.length === 0 ? (
            <Text style={styles.line}>{CAPTIONS.packetNothingListed}</Text>
          ) : (
            payload.traveller.map((line) => (
              <Cited
                key={`${line.text}|${line.citation}`}
                text={line.text}
                citation={line.citation}
              />
            ))
          )}
          <Caption>{CAPTIONS.packetAirline}</Caption>
          {payload.airline.map((line) => (
            <Cited
              key={`${line.text}|${line.citation}`}
              text={line.text}
              citation={line.citation}
            />
          ))}
        </View>

        {/* 3. The battery and device facts of Rule 11.14. */}
        <View style={styles.block}>
          <Caption>{CAPTIONS.packetBattery}</Caption>
          <Row term={CAPTIONS.swapMaker}>{payload.battery.maker}</Row>
          <Row term={CAPTIONS.swapModel}>{payload.battery.model}</Row>
          <Row term={CAPTIONS.swapPartNumber}>{payload.battery.partNumber}</Row>
          <Row term={CAPTIONS.swapChemistry}>{payload.battery.chemistry}</Row>
          <Row term={CAPTIONS.packetFamily}>{payload.battery.family}</Row>
          <Row term={CAPTIONS.swapVoltage}>{payload.battery.voltage}</Row>
          <Row term={CAPTIONS.swapCapacity}>{payload.battery.capacity}</Row>
          <Row term={CAPTIONS.swapEnergy}>{payload.battery.energy}</Row>
          <Row term={CAPTIONS.swapWeight}>{payload.battery.weight}</Row>
          <Caption>{CAPTIONS.packetAnswers}</Caption>
          {payload.answers.map((answer) => (
            <Row key={answer.question} term={answer.question}>
              {answer.answer}
            </Row>
          ))}
          <Caption>{CAPTIONS.packetDevice}</Caption>
          {payload.device.map((fact) => (
            <DeviceFact key={fact.fact} term={fact.fact} value={fact.value} />
          ))}
        </View>

        {/* 4. The energy calculation (Rule 11.15). */}
        <View style={styles.block} wrap={false}>
          <Caption>{CAPTIONS.packetEnergy}</Caption>
          <Row term={CAPTIONS.packetCalculation}>
            {payload.energy.calculation}
          </Row>
          <Row term={CAPTIONS.packetRated}>{payload.energy.rated}</Row>
          <Row term={CAPTIONS.packetUsed}>{payload.energy.used}</Row>
          <Text style={styles.line}>{payload.energy.basis}</Text>
          <Row term={CAPTIONS.packetLimit}>{payload.energy.limit}</Row>
          <Text style={styles.citation}>{payload.energy.limitCitation}</Text>
        </View>

        {/* 5. The UN 38.3 test summary reference, or the non-spillable mark. */}
        <View style={styles.block} wrap={false}>
          <Caption>{payload.testOrMark.heading}</Caption>
          <Cited
            text={payload.testOrMark.text}
            citation={payload.testOrMark.citation}
          />
        </View>

        {/* 6. The package mark, at full size, where a removed battery needs one. */}
        {payload.packageMark === null ? null : (
          <View style={styles.block} wrap={false}>
            <Caption>{CAPTIONS.packetMark}</Caption>
            <View style={styles.mark}>
              <Text style={styles.markText}>{payload.packageMark.text}</Text>
            </View>
            <Text style={styles.citation}>{payload.packageMark.citation}</Text>
          </View>
        )}

        {/* 7. A device card. */}
        <View style={styles.card} wrap={false}>
          <Caption>{CAPTIONS.packetDeviceCard}</Caption>
          <Row term={CAPTIONS.packetBatteryType}>
            {payload.deviceCard.batteryType}
          </Row>
          <Row term={CAPTIONS.swapEnergy}>{payload.deviceCard.energy}</Row>
          <DeviceFact
            term={CAPTIONS.packetDisconnect}
            value={payload.deviceCard.disconnectPower}
          />
          <DeviceFact
            term={CAPTIONS.packetFreewheel}
            value={payload.deviceCard.freewheel}
          />
        </View>

        {/* 8. Airline notes — never law, never the outcome (Rule 11.19). */}
        <View style={styles.block}>
          <Text style={styles.notesHeading}>
            {payload.airlineNotes.heading}
          </Text>
          {payload.airlineNotes.caption === null ? null : (
            <Text style={styles.noteCaption}>
              {payload.airlineNotes.caption}
            </Text>
          )}
          {payload.airlineNotes.notes.map((note) => (
            <Cited
              key={`${note.text}|${note.source}`}
              text={note.text}
              citation={`${note.source} · ${CAPTIONS.packetNoteFrom} ${note.from}`}
            />
          ))}
        </View>

        {/* 9. The rule version, its citation and the date made. */}
        <View style={styles.block} wrap={false}>
          <Row term={CAPTIONS.packetRuleVersion}>
            {`${payload.rule.citation} (version ${payload.rule.versionLabel})`}
          </Row>
          <Row term={CAPTIONS.packetMade}>{payload.madeAtText}</Row>
          <Row term={CAPTIONS.packetMadeBy}>{payload.madeBy.name}</Row>
        </View>
      </>
    ),
  });
}
