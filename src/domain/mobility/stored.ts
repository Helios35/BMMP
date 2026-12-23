import type { JsonObject } from "@/types/common";

import type { AirTravelPacketContent } from "./build-air-travel-packet-payload";
import type { SwapRecordContent } from "./build-swap-record-payload";

/**
 * The two documents, read back from a render's stored input — so
 * `/documents/[id]` can show one composed from its frozen snapshot, never
 * today's record, entry or rule data (Rules 5.12, 11.10, 11.18). A snapshot
 * that isn't the shape reads as `null`, and the page falls back to the
 * render's own record rather than guessing.
 */

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasStrings(
  value: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): boolean {
  return keys.every((key) => typeof value[key] === "string");
}

export function readStoredSwapRecord(
  snapshot: JsonObject,
): SwapRecordContent | null {
  const value: unknown = snapshot;
  if (!isObject(value) || value.documentType !== "swap_record") return null;
  if (
    !hasStrings(value, ["title", "notAShippingPaper", "site", "issuedAtText"])
  ) {
    return null;
  }
  const work = value.workVehicle;
  if (
    !isObject(work) ||
    !hasStrings(work, ["answer", "answerLabel"]) ||
    !Array.isArray(work.conditions) ||
    !Array.isArray(work.reasons)
  ) {
    return null;
  }
  if (!isObject(value.battery) || !isObject(value.classification)) return null;
  return value as unknown as SwapRecordContent;
}

export function readStoredAirTravelPacket(
  snapshot: JsonObject,
): AirTravelPacketContent | null {
  const value: unknown = snapshot;
  if (!isObject(value) || value.documentType !== "air_travel_packet") {
    return null;
  }
  if (!hasStrings(value, ["title", "scope", "madeAtText", "catalogEntryId"])) {
    return null;
  }
  const outcome = value.outcome;
  if (
    !isObject(outcome) ||
    !hasStrings(outcome, ["label", "sentence", "citation"])
  ) {
    return null;
  }
  if (!isObject(value.energy) || !isObject(value.battery)) return null;
  return value as unknown as AirTravelPacketContent;
}
