/**
 * The words on the battery page's **Measured condition** section —
 * `UX_SPEC.md` §3.7; Rules 2.27, 11.21–11.26.
 *
 * **Measured, never assessed**, and never a chance of anything (Rule 10.3).
 * The measurements' own names are T-77's labels, not written here.
 */

export const MEASURED_CONDITION = "Measured condition";
export const MEASURED_CONDITION_DESCRIPTION =
  "Reported by a battery health tester, not by a person. It doesn't change the assessed condition.";
export const NO_READINGS = "No tester reading is on file for this battery.";
export const MEASURED_BY = "Measured by";
export const READ_AT = "Read";

export const GET_READING = "Get reading";
export const GETTING_READING = "Getting reading…";

/** What the button says when it finishes without an error. */
export const FETCH_OUTCOME_WORDS = {
  recorded: "Reading recorded.",
  already_recorded: "The tester's latest reading is already on file.",
  no_reading:
    "The tester has no reading for this battery. Nothing was recorded.",
} as const;

export const FETCH_REFUSED = "Your role cannot get a tester reading.";
export const NO_TESTER =
  "No health tester is connected for your organization, so there is no reading to get.";
export const NOT_HELD =
  "This battery is no longer held here, so no new reading can be recorded on it.";
export const TESTER_UNAVAILABLE =
  "The health tester didn't answer, so nothing was recorded. Try again in a few minutes.";
export const TESTER_UNREADABLE =
  "The health tester's answer couldn't be read, so nothing was recorded.";
export const TESTER_NOT_REGISTERED =
  "The tester that answered isn't registered to your organization, so its reading wasn't recorded. Ask an Admin to register it.";

/** Why a fetched reading wasn't recorded, said to the person who pressed the button. */
export const REFUSAL_WORDS = {
  no_battery:
    "The reading doesn't match this battery's serial number or record number, so it wasn't recorded.",
  several_batteries:
    "More than one battery here has that serial number, so the reading wasn't recorded. Correct the serial number on the wrong record, then try again.",
  different_reading:
    "A different reading from this tester at the same time is already on file. The first one stays, and this one wasn't recorded.",
  different_battery:
    "The tester sent a reading for a different battery, so it wasn't recorded.",
} as const;

export function showingNewest(shown: number, total: number): string {
  return `The newest ${shown} of ${total} readings.`;
}
