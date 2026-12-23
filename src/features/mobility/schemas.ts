import { z } from "zod";

import {
  POSSIBLE_RECALL_ANSWERS,
  YES_NO,
  YES_NO_NOT_SURE,
} from "@/domain/mobility/air-travel";
import { DAMAGE_FINDING_TYPES } from "@/domain/taxonomy/damage-finding-type";

/**
 * The shapes the mobility actions accept — shape only; the server decides
 * the rest (Rules 11.14, 11.19).
 *
 * **Nothing asks for a person.** No field takes a traveller's or customer's
 * name, contact details, flight or health (Rule 11.19); the optional device
 * facts are short, about the device, and printed as blank lines when empty.
 * An unanswered question is `null`, never a default (Rule 11.14).
 */

/** A shape limit on typed text — not a regulatory figure (Rule 1.23). */
const MAX_DEVICE_TEXT = 160;
/** A shape limit on a count a person types. */
const MAX_COUNT = 99;

const deviceText = z
  .string()
  .trim()
  .max(MAX_DEVICE_TEXT)
  .nullable()
  .transform((value) => (value === null || value === "" ? null : value));

export const swapRecordInputSchema = z.strictObject({
  batteryRecordId: z.uuid(),
});

export const packetSheetInputSchema = z.strictObject({
  catalogEntryId: z.uuid(),
});

export const packetChoicesSchema = z.strictObject({
  catalogEntryId: z.uuid(),
  answers: z.strictObject({
    damageFindings: z.array(z.enum(DAMAGE_FINDING_TYPES)).max(9),
    recalledOrReturning: z.enum(YES_NO).nullable(),
    deviceProtectsBattery: z.enum(YES_NO_NOT_SURE).nullable(),
    installedCount: z.number().int().min(0).max(MAX_COUNT).nullable(),
    spareCount: z.number().int().min(0).max(MAX_COUNT).nullable(),
    markedNonSpillable: z.enum(YES_NO).nullable(),
    possibleRecall: z.enum(POSSIBLE_RECALL_ANSWERS).nullable(),
  }),
  device: z.strictObject({
    makerAndModel: deviceText,
    totalWeight: deviceText,
    size: deviceText,
    partsComeOff: deviceText,
    disconnectPower: deviceText,
    freewheel: deviceText,
  }),
});

export type PacketChoicesInput = z.infer<typeof packetChoicesSchema>;
