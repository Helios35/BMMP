/**
 * The fire-code screens' own words — `UX_SPEC.md` §3.9, §3.10, §3.17, E-7.
 * **Captions and actions only.** Every limit, unit, edition and citation is
 * the rule's (Rule 1.23); every state and gap word is
 * `src/domain/fire-code/words.ts`'s.
 */

export const FIRE_CODE = "Fire code";
export const CHECK_NOW = "Check now";
export const CHECKING = "Checking…";
export const PANEL_DESCRIPTION =
  "Each site's stored quantity against the fire code in force there, read from rule data. Alerts come before a limit is crossed. Nothing is blocked.";
export const TAKEN_AT = "Reading taken";
export const VERSION_IN_FORCE = "Version in force";
export const STORAGE_METHOD = "Storage method";
export const PERMIT = "Permit";
export const PERMIT_THRESHOLD = "Permit threshold";
export const LIMIT = "Limit";
export const READING = "Reading";
export const STATE = "State";
export const CITATION = "Citation";
export const NOT_CHECKED_SUMMARY = (count: number): string =>
  `Not checked by the platform (${String(count)})`;
export const NO_PERMIT_RECORDED = "None recorded";
export const NOT_RECORDED_METHOD = "Not recorded";
export const PERMIT_NO_EXPIRY = "No expiry stated";
export const PERMIT_NOT_IN_FORCE = "Recorded, but not in force on this date";
export const AT_LEAST = "at least";
export const MISSING_SUFFIX = (count: number): string =>
  `${String(count)} not on file`;

export const EDIT_PROFILE = "Record method and permit";
export const SAVING = "Saving…";
export const PROFILE_BODY =
  "How this site stores lithium batteries, and its fire permit if it holds one. The code edition is never typed — it is read from the rule in force. Saving re-checks the site.";
export const METHOD_LABEL = "Storage method";
export const METHOD_PLACEHOLDER = "Choose a storage method";
export const HOLDS_PERMIT = "This site holds a fire permit";
export const PERMIT_NUMBER = "Permit number";
export const PERMIT_ISSUED_BY = "Issued by";
export const PERMIT_ISSUED_ON = "Issued on";
export const PERMIT_EXPIRES_ON = "Expires on (leave blank if none)";
export const PROFILE_NOTE = "Note";
export const PROFILE_NOTE_HINT =
  "Why this is changing, and where it was read from. Required.";
export const PROFILE_NOTE_REQUIRED = "Write a note first.";
export const PROFILE_METHOD_REQUIRED = "Choose a storage method first.";
export const PROFILE_PERMIT_REQUIRED =
  "Give the permit's number, who issued it and the date, or untick the permit.";
export const REPLACES =
  "Saving adds a new entry. The current one is kept and shown as replaced.";
export const CONTAINER_LIMIT_SOURCE = (citation: string): string =>
  `per your site's fire-code profile — ${citation}`;
export const CONTAINER_NOT_COUNTED =
  "This container isn't counted against the fire code: it holds no battery the code covers.";
export const CONTAINER_CANT_TELL =
  "Can't tell against the container limit — this container has no volume on file.";
