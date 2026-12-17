import {
  FIRE_CODE_STORAGE_METHODS,
  type FireCodeStorageMethod,
} from "@/domain/taxonomy/fire-code-storage-method";
import type { IsoDate } from "@/types/common";

/**
 * The site's fire-code profile — Rule 9.6; T-72.
 *
 * Each site holds one: its storage method and, where one is held, its permit,
 * **recorded by P2 or P6, never inferred**. The jurisdiction is the site's
 * (T-40 order) and the code edition is read from the rule version in force —
 * **neither is typed**. A change is a new entry; the old one is kept.
 */

export interface FireCodePermit {
  readonly number: string;
  readonly issuedBy: string;
  readonly issuedOn: IsoDate;
  /** `null` where the permit states no expiry. */
  readonly expiresOn: IsoDate | null;
}

/** What a person records (Rule 9.6) — a note is required, as for every recorded entry. */
export interface FireCodeProfileEntryInput {
  readonly method: string;
  readonly permit: {
    readonly number: string;
    readonly issuedBy: string;
    readonly issuedOn: string;
    readonly expiresOn: string | null;
  } | null;
  readonly note: string;
}

export interface ValidFireCodeProfileEntry {
  readonly method: FireCodeStorageMethod;
  readonly permit: FireCodePermit | null;
  readonly note: string;
}

export type FireCodeProfileValidation =
  | { readonly ok: true; readonly entry: ValidFireCodeProfileEntry }
  | {
      readonly ok: false;
      /** The first problem, in words — field-level validation (UX §3.17). */
      readonly message: string;
      readonly field:
        | "method"
        | "permitNumber"
        | "issuedBy"
        | "issuedOn"
        | "expiresOn"
        | "note";
    };

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isFireCodeStorageMethod(
  value: string,
): value is FireCodeStorageMethod {
  return (FIRE_CODE_STORAGE_METHODS as readonly string[]).includes(value);
}

/**
 * Validate an entry before it is recorded. A permit is all-or-nothing: a
 * number with no issuer or no date is not a permit on file, and an expiry
 * before the issue date is refused rather than guessed at.
 */
export function validateFireCodeProfileEntry(
  input: FireCodeProfileEntryInput,
): FireCodeProfileValidation {
  if (!isFireCodeStorageMethod(input.method)) {
    return {
      ok: false,
      message: "Choose how this site stores lithium batteries.",
      field: "method",
    };
  }
  const note = input.note.trim();
  let permit: FireCodePermit | null = null;
  if (input.permit !== null) {
    const number = input.permit.number.trim();
    const issuedBy = input.permit.issuedBy.trim();
    const issuedOn = input.permit.issuedOn.trim();
    const expiresOn =
      input.permit.expiresOn === null || input.permit.expiresOn.trim() === ""
        ? null
        : input.permit.expiresOn.trim();
    if (number === "") {
      return {
        ok: false,
        message: "Give the permit number, or record no permit.",
        field: "permitNumber",
      };
    }
    if (issuedBy === "") {
      return {
        ok: false,
        message: "Say who issued the permit.",
        field: "issuedBy",
      };
    }
    if (!isCalendarDate(issuedOn)) {
      return {
        ok: false,
        message: "Give the date the permit was issued.",
        field: "issuedOn",
      };
    }
    if (expiresOn !== null && !isCalendarDate(expiresOn)) {
      return {
        ok: false,
        message:
          "The expiry date isn't a date. Leave it blank if the permit has none.",
        field: "expiresOn",
      };
    }
    if (expiresOn !== null && expiresOn < issuedOn) {
      return {
        ok: false,
        message: "The permit can't expire before it was issued.",
        field: "expiresOn",
      };
    }
    permit = { number, issuedBy, issuedOn, expiresOn };
  }
  if (note === "") {
    return {
      ok: false,
      message: "Say why this changed — the note is required.",
      field: "note",
    };
  }
  return { ok: true, entry: { method: input.method, permit, note } };
}

/**
 * Whether a permit is in force on a calendar day: issued on or before it, and
 * not yet past its expiry. **The expiry day itself is in force** — a permit
 * "expires on" the last day it covers.
 */
export function permitInForce(permit: FireCodePermit, asOf: IsoDate): boolean {
  if (permit.issuedOn > asOf) return false;
  return permit.expiresOn === null || asOf <= permit.expiresOn;
}
