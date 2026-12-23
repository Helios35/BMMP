/**
 * The words on the mobility controls — `UX_SPEC.md` §3.7, §3.16.
 *
 * One file, so a sentence a test asserts on is the sentence the screen
 * shows. No limit, mark or citation is written here: those arrive from rule
 * data (Rule 1.23). Nothing here asks for a person's name (Rule 11.19).
 */

export const SWAP_RECORD = "Swap record";
export const ISSUING_SWAP_RECORD = "Issuing…";
export const SWAP_RECORDS_HEADING = "Swap records";
export const SWAP_RECORD_IN_FORCE = "In force";

export const AIR_TRAVEL = "Air travel";
export const AIR_TRAVEL_BODY =
  "A packet for a person flying with their own wheelchair or scooter. It is made from this entry, never from a logged battery, and covers United States federal rules only.";
export const MAKE_PACKET = "Make air travel packet";
export const NO_PACKETS = "No air travel packets yet for this entry.";
export const PACKET_COLUMNS = {
  made: "Made",
  outcome: "Outcome",
  madeBy: "Made by",
  status: "Status",
} as const;

export const SHEET_TITLE = "Make an air travel packet";
export const SHEET_BODY =
  "Answer each question looking at the device. Nothing is chosen for you. Don't enter the traveller's name, contact details, flight or health.";
export const CHECKING_RECALLS = "Checking this model for recalls…";
export const RECALL_CHECK_FAILED =
  "The recall check couldn't reach its source, so no packet can be made yet.";
export const TRY_AGAIN = "Try again";
export const NEXT = "Next";
export const BACK = "Back";
export const ANSWER_FIRST = "Answer this question first.";
export const SEE_OUTCOME = "See the outcome";
export const CHECKING_OUTCOME = "Checking…";
export const ISSUE_PACKET = "Issue packet";
export const ISSUING_PACKET = "Issuing…";
export const OPEN_PACKET = "Open the packet";
export const NO_WAY_PAST =
  "There is no way past this. No role or setting can override it.";
export const STOPPED_TITLE = "No air travel packet can be made.";
export const MISSING_CITATION =
  "No citation is on file for this stop. It holds regardless.";
export const WHAT_NEXT = "What to do next";

export const GROUP_TITLES = {
  facts: "The battery, from the catalog",
  damage: "Is there any damage?",
  recalled:
    "Is the battery recalled, or going back to the maker for a safety problem?",
  possibleRecall: "This model may be part of a recall",
  protects:
    "Does the device hold the battery securely and protect it from damage?",
  counts: "How many batteries?",
  nonSpillable: "Is the battery marked non-spillable?",
  device: "About the device (optional)",
  outcome: "The outcome",
} as const;

export const ANSWER_WORDS = {
  yes: "Yes",
  no: "No",
  not_sure: "Not sure",
  not_part_of_it: "This battery isn't part of it",
  part_of_it: "This battery is part of it",
} as const;

export const INSTALLED = "Installed in the device";
export const SPARES = "Spares";

export const DEVICE_FIELDS = {
  makerAndModel: "Device maker and model",
  totalWeight: "Total weight",
  size: "Size",
  partsComeOff: "Parts that come off",
  disconnectPower: "How to disconnect the power",
  freewheel: "How to put it in freewheel",
} as const;

export const ENERGY_ROWS = {
  calculation: "Volts × amp-hours",
  rated: "Rated energy",
  used: "Energy compared",
  limit: "Limit",
} as const;
