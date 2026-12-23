import type { RequestContext } from "./context";
import type { DocumentComposer } from "./documents";
import type { StorageWriteAttribution } from "./storage";
import type { AirTravelPacketContent } from "@/domain/mobility/build-air-travel-packet-payload";
import type { SwapRecordContent } from "@/domain/mobility/build-swap-record-payload";
import type { RuleOutcome } from "@/domain/rules/outcome";
import type { DocumentRender } from "@/types/documents";
import type { IsoTimestamp, Uuid } from "@/types/common";

/**
 * Mobility documents — BR §11; `TECHNICAL_SPEC.md` §8.7; D-85.
 *
 * **Two documents, no new table.** A swap record is a `document_render` whose
 * source is one battery record (Rule 11.10); an air travel packet is one whose
 * source is a catalog entry (Rule 11.13) — `document_render.catalog_entry_id`,
 * argued for the first migration in this unit's build-notes. Both are read
 * through `documentRenders.list` by their source, **always inside the
 * reader's own organization**: a catalog entry is shared by every tenant, its
 * packets never are.
 *
 * The content is the domain builder's, computed on the server at commit; the
 * adapter renders, hashes, stores and appends as one operation (§8.2), and
 * every issue and every refusal writes an `audit_event`.
 */

export interface SwapRecordIssue {
  readonly batteryRecordId: Uuid;
  /** `buildSwapRecordContent`'s outcome, computed at commit from the rows. */
  readonly record: RuleOutcome<SwapRecordContent>;
  /** Renders exactly that content, for the render id the adapter mints. */
  readonly compose: DocumentComposer;
  readonly at: IsoTimestamp;
  readonly attribution: StorageWriteAttribution;
}

export interface IssuedSwapRecord {
  readonly documentRender: DocumentRender;
  /** The swap record this one superseded, where one was in force (Rule 5.15). */
  readonly supersededDocumentRenderId: Uuid | null;
}

export interface SwapRecordRepository {
  /**
   * **Issue a swap record** — one operation: render it, store the bytes at
   * `org/{org}/swap_record/{render_id}.pdf` with overwrite disabled, append
   * the `document_render` against the battery record, **mark the swap record
   * it replaces superseded** (Rules 5.12, 5.15, 11.10), and write
   * `document_render.issued`. Refuses a record that isn't this
   * organization's, is voided, or whose content names another record; and a
   * role outside P1, P4 and P6 (Rule 11.20).
   */
  issue(ctx: RequestContext, input: SwapRecordIssue): Promise<IssuedSwapRecord>;
}

export interface AirTravelPacketIssue {
  readonly catalogEntryId: Uuid;
  /** `buildAirTravelPacketContent`'s outcome, computed at commit. */
  readonly packet: RuleOutcome<AirTravelPacketContent>;
  readonly compose: DocumentComposer;
  readonly at: IsoTimestamp;
  readonly attribution: StorageWriteAttribution;
}

export interface IssuedAirTravelPacket {
  readonly documentRender: DocumentRender;
}

/** A packet that stopped (Rule 11.17) — each stop by code and in words. */
export interface AirTravelPacketRefusal {
  readonly catalogEntryId: Uuid;
  readonly stops: readonly { readonly code: string; readonly words: string }[];
  readonly at: IsoTimestamp;
  readonly attribution: StorageWriteAttribution;
}

export interface AirTravelPacketRepository {
  /**
   * **Issue an air travel packet** — one operation, as a swap record is, its
   * render's source the catalog entry. Refuses an entry that isn't a
   * published `small_mobility` entry this organization can see, content that
   * names another entry, an outcome that issues no packet (Rule 11.17), and a
   * role outside P1, P4 and P6 (Rule 11.20). **No packet supersedes another**:
   * each is one trip, and the packet keeps no traveller to tell two apart.
   */
  issue(
    ctx: RequestContext,
    input: AirTravelPacketIssue,
  ): Promise<IssuedAirTravelPacket>;

  /**
   * A stopped packet is a denial (Rules 11.17, 12.6): written as
   * `denial.recorded` against the catalog entry, naming each stop. Nothing
   * else is written, and no traveller's detail is kept (Rule 11.19).
   */
  recordRefusal(
    ctx: RequestContext,
    input: AirTravelPacketRefusal,
  ): Promise<void>;
}
