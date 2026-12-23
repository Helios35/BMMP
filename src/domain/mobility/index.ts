/**
 * Mobility and small-battery coverage — BR §11; `TECHNICAL_SPEC.md` §8.7;
 * D-85.
 *
 * Two pure builders, each returning `RuleOutcome` content or a refusal
 * naming the rule: the swap record (Rules 11.10, 11.11) and the air travel
 * packet (Rules 11.13–11.19). The rule data they read — `transport.work_vehicle`
 * and `transport.air_travel_mobility` — is parsed here and nowhere else.
 */

export * from "./schema";
export * from "./energy";
export * from "./air-travel";
export * from "./work-vehicle";
export * from "./words";
export * from "./build-swap-record-payload";
export * from "./build-air-travel-packet-payload";
export * from "./rows";
export * from "./stored";
