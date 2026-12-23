#!/usr/bin/env node
/**
 * The contact sheet — every screen this product renders, in both themes, at
 * three widths, captured against a server this script built itself.
 *
 * ## Why it exists
 *
 * Unit 01 shipped twelve routes and every gate was green. Eight defects were
 * found by things that *measure* — a contrast calculation, a bounding-box sweep,
 * a `scrollWidth` check — and none by reading a diff. A measurement proves a
 * floor is cleared. It says nothing about whether twelve pages look like one
 * product, and nothing at all about how any of them renders in dark mode.
 *
 * **Reading a diff does not tell anyone whether a layout pass worked. Looking at
 * it does.** This is the artifact a reviewer opens first.
 *
 * ## Why it starts its own server, always
 *
 * `playwright.config.ts` carried `reuseExistingServer: !process.env.CI` through
 * unit 01, so a stray process on the port was silently adopted instead of the
 * suite building its own — and it happened. **Every image produced from such a
 * run is a picture of whatever that process was serving.** This script builds,
 * starts and stops its own server on a port it has proved is free, and refuses
 * to run when it cannot.
 *
 * ## Usage
 *
 *     pnpm contact-sheet                  # capture the `after` set + rebuild the index
 *     pnpm contact-sheet --set before     # capture the `before` set
 *     pnpm contact-sheet --index-only     # rebuild the index from what is on disk
 *     pnpm contact-sheet --only battery   # capture the screens whose id contains "battery"
 *     pnpm contact-sheet --port 3210      # move out of the way of a dev server
 *
 * Output lands in `contact-sheet/<set>/<screen>__<theme>__<width>.png` with a
 * single `contact-sheet/index.html` putting before and after side by side.
 */

import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { chromium } from "@playwright/test";

/* ------------------------------------------------------------------ people */

/**
 * The fixture identities, restated rather than imported.
 *
 * `tests/e2e/support/roles.ts` makes the same call for the same reason: an
 * import would pull `src/data/mock/index.ts` — and with it the whole in-memory
 * store — into this process, and this script must drive the product the way a
 * person does. The addresses come from the `users` array in
 * `src/data/mock/fixtures/index.ts` and the password from `MOCK_DEV_PASSWORD` in
 * `src/data/mock/identity.ts`.
 *
 * **The duplication cannot drift silently**: every value here is an input to a
 * real sign-in through the real form, so a changed fixture fails this script
 * loudly on its first screen.
 */
const PERSONAS = {
  p1: {
    email: "dana.okafor@cascade-recyclers.example",
    label: "P1 · Compliance Handler, Cascade",
  },
  p2: {
    email: "marta.bellini@cascade-recyclers.example",
    label: "P2 · Facility Manager, Cascade",
  },
  p3: {
    email: "priya.narang@cascade-recyclers.example",
    label: "P3 · Producer Compliance Officer, Cascade",
  },
  p4: {
    email: "omar.haddad@cascade-recyclers.example",
    label: "P4 · Mobility Supplier Technician, Cascade",
  },
  p5: {
    email: "s.reyes@northbeam-underwriting.example",
    label: "P5 · Auditor, Cascade",
  },
  p6: {
    email: "admin@nextsketch.example",
    label: "P6 · Platform Admin, Cascade support grant",
  },
  p1Olympic: {
    email: "tom.ashby@olympic-mobility.example",
    label: "P1 · Compliance Handler, Olympic — no Terms of Service in force",
  },
};

const FIXTURE_PASSWORD = "bmmp-dev-password";

/** b3-15's fixed rows the mobility screens open — `src/data/mock/fixtures/ids.ts`. */
const BR_0002 = "0a000009-0000-4000-8000-000000000002";
const LM_26V50_LFP = "0a000008-0000-4000-8000-000000000010";
const RM_12V12_AGM = "0a000008-0000-4000-8000-000000000008";
const SEEDED_PACKET = "0a000013-0000-4000-8000-000000000007";

/** The packet sheet answered as a swollen battery, up to its stopped outcome. */
const SWOLLEN_PACKET_STEPS = [
  { click: "[data-make-air-travel-packet]" },
  { click: '[data-packet-next="true"]', after: '[data-packet-step="facts"]' },
  { click: '[data-packet-finding="swelling"]' },
  { click: '[data-packet-next="true"]' },
  { click: '[data-packet-answer="recalled:no"]' },
  { click: '[data-packet-next="true"]' },
  { click: '[data-packet-answer="protects:yes"]' },
  { click: '[data-packet-next="true"]' },
  { fill: '[data-packet-installed="true"]', value: "1" },
  { fill: '[data-packet-spares="true"]', value: "0" },
  { click: '[data-packet-next="true"]' },
  { click: '[data-packet-next="true"]', after: '[data-packet-step="device"]' },
  { click: '[data-packet-see-outcome="true"]' },
];

/**
 * A live invitation token — `INVITE_TOKENS.pendingHandler` in
 * `src/data/mock/fixtures/invite-tokens.ts`, which is readable precisely so a
 * person can type it into an address bar.
 */
const PENDING_INVITE_TOKEN = "inv-pending-handler-7c1f4a9d20b6e358";

/* ----------------------------------------------------------------- screens */

/**
 * Records, sessions and one catalog entry are resolved from the running
 * product rather than restated as identifiers: the script opens the list,
 * finds the row by the number a warehouse reads, and takes the href off it. A
 * UUID copied into this file would be a second copy of a fixture; a record
 * number is what the screen already shows.
 *
 * A spec resolves in one of three ways. `from` is a list route whose row
 * matching `match` carries the anchor. `fromResolved` names an earlier entry —
 * a record page — on which an anchor matching `selector` and `match` is read,
 * which is how an intake session's URL is found: the **Resume intake** link
 * on the record, as the person who would tap it (`as`) — with an optional
 * `path` that reaches the tab the anchor sits on. `on` is a route whose
 * first anchor matching `selector` carries the href — a queue item on
 * `/review`, found by the record number it shows. Entries resolve in the
 * order written, so a second hop follows the record it hops from.
 */
const RESOLVE = {
  vehiclePack: {
    from: "/batteries",
    as: "p2",
    match: "BR-0001",
    label: "the vehicle traction pack",
  },
  swollenPack: {
    from: "/batteries",
    as: "p2",
    match: "BR-0003",
    label: "the swollen pack, air transport hard-blocked",
  },
  scuffedPack: {
    from: "/batteries",
    as: "p2",
    match: "BR-0004",
    label: "the scuffed pack, read as nothing and unmatched",
  },
  spreadPack: {
    from: "/batteries",
    as: "p2",
    match: "BR-0005",
    label: "the record mid-review with confidence spread across every band",
  },
  scuffedResume: {
    fromResolved: "scuffedPack",
    as: "p1",
    selector: 'a[data-resume-intake="true"]',
    match: "Resume intake",
    label: "the scuffed pack's open intake session, at its review step",
  },
  spreadResume: {
    fromResolved: "spreadPack",
    as: "p1",
    selector: 'a[data-resume-intake="true"]',
    match: "Resume intake",
    label: "the spread record's open intake session, at its review step",
  },
  spreadReview: {
    on: "/review",
    as: "p1",
    selector: '[data-queue-item][data-record-number="BR-0005"]',
    label: "the spread record's item on the review queue",
  },
  catalogEntry: {
    from: "/catalog",
    as: "p2",
    match: "NV-TP400",
    label: "the vehicle traction catalog entry",
  },
  soundDrum: {
    from: "/containers",
    as: "p2",
    match: "C-0001",
    label: "the sound drum holding the vehicle and the mobility pack",
  },
  overdueDrum: {
    from: "/containers",
    as: "p2",
    match: "C-0003",
    label: "the drum past its accumulation period",
  },
  soundDrumLabel: {
    fromResolved: "soundDrum",
    path: (href) => `${href}?tab=label`,
    as: "p2",
    selector: 'a[data-open-label="true"]',
    match: "Open the label",
    label: "the sound drum's printed label",
  },
  shipThisContainer: {
    fromResolved: "soundDrum",
    as: "p1",
    selector: 'a[data-ship-this-container="true"]',
    match: "Ship this container",
    label: "Build a shipment, the sound drum pre-selected",
  },
  julyShipment: {
    from: "/shipments",
    as: "p2",
    match: "SH-0001",
    label: "the July shipment, delivered and closed",
  },
  augustDraft: {
    from: "/shipments",
    as: "p2",
    match: "SH-0002",
    label: "the August draft, no paper yet",
  },
  julyPaper: {
    fromResolved: "julyShipment",
    as: "p2",
    selector: 'a[data-open-paper="true"]',
    match: "Open the document",
    label: "the July shipping paper",
  },
  quarantineDrum: {
    from: "/containers",
    as: "p2",
    match: "C-0002",
    label: "the quarantine drum, holding the swollen pack, unlabelled",
  },
  // b1a-06 — the two documents the sheet makes for itself. Each is an act a
  // person takes on the screen, so the sheet takes it the same way.
  quarantineLabel: {
    act: {
      fromResolved: "quarantineDrum",
      path: (href) => `${href}?tab=label`,
      clicks: [
        '[data-generate-label="true"]',
        '[data-generate-label-confirm="true"]',
      ],
      landsOn: /\/documents\/[^/]+$/,
    },
    as: "p1",
    label: "the quarantine drum's label, generated for the sheet",
  },
  // b1b-13 — California's seeded notice, read off the deadline it is filed
  // under, and the first declared product's plan, off its Plan link.
  caNoticePacket: {
    on: "/obligations?state=US-CA",
    as: "p3",
    selector: "a[data-deadline-packet]",
    label: "California's notice, issued and linked as its deadline's evidence",
  },
  productPlan: {
    on: "/obligations?tab=products",
    as: "p3",
    selector: "a[data-product-plan-link]",
    label: "a declared product's plan",
  },
  draftPaper: {
    act: {
      fromResolved: "augustDraft",
      path: (href) =>
        `/shipments/new?shipment=${href.replace("/shipments/", "")}&step=3`,
      clicks: ['[data-print-draft="true"]'],
      landsOn: /\/documents\/[^/]+$/,
    },
    as: "p1",
    label: "a draft of the August shipment's paper, stored by printing it",
  },
  // b3-15 — the two mobility documents, issued the way Omar issues them, so
  // the sheet photographs the stored PDF and not a composed summary.
  issuedSwapRecord: {
    act: {
      from: `/batteries/${BR_0002}`,
      clicks: ['[data-swap-record-slot="header"] [data-swap-record-button]'],
      landsOn: /\/documents\/[^/]+$/,
    },
    as: "p4",
    label: "BR-0002's swap record, issued for the sheet",
  },
  issuedRemovedPacket: {
    act: {
      from: `/catalog/${RM_12V12_AGM}`,
      clicks: [
        "[data-make-air-travel-packet]",
        {
          click: '[data-packet-next="true"]',
          after: '[data-packet-step="facts"]',
        },
        '[data-packet-finding="none_observed"]',
        '[data-packet-next="true"]',
        '[data-packet-answer="recalled:no"]',
        '[data-packet-next="true"]',
        '[data-packet-answer="protects:no"]',
        '[data-packet-next="true"]',
        { fill: '[data-packet-installed="true"]', value: "1" },
        { fill: '[data-packet-spares="true"]', value: "0" },
        '[data-packet-next="true"]',
        '[data-packet-answer="non_spillable:yes"]',
        '[data-packet-next="true"]',
        {
          click: '[data-packet-next="true"]',
          after: '[data-packet-step="device"]',
        },
        '[data-packet-see-outcome="true"]',
        '[data-packet-issue="true"]',
      ],
      landsOn: /\/documents\/[^/]+$/,
    },
    as: "p4",
    label: "an RM-12V12-AGM packet, removed and packed, issued for the sheet",
  },
};

/**
 * Every screen the sheet carries.
 *
 * The twelve routes unit 01 built, plus the states that change what renders:
 * a populated list, a zero-records empty, a filtered empty, a search empty, a
 * route denial, a detail page on two tabs, the two E-8a auditor compositions,
 * the hard block, and both screens where E-12 removes an affordance.
 *
 * `group` orders the index. `path` is either a string or a function of the
 * resolved hrefs.
 */
const SCREENS = [
  // --- public ------------------------------------------------------------
  {
    id: "sign-in",
    group: "Public",
    route: "/sign-in",
    title: "Sign in",
    path: "/sign-in",
    as: null,
    note: "The product's front door. No app chrome.",
  },
  {
    id: "sign-up",
    group: "Public",
    route: "/sign-up",
    title: "Sign up",
    path: "/sign-up",
    as: null,
    note: "Founds an organization, and carries the Terms of Service grant in the visible label.",
  },
  {
    id: "invite-token",
    group: "Public",
    route: "/invite/[token]",
    title: "Accept invitation",
    path: `/invite/${PENDING_INVITE_TOKEN}`,
    as: null,
    note: "A live token. No tenant data before authentication.",
  },

  // --- dashboard ---------------------------------------------------------
  {
    id: "dashboard",
    group: "Dashboard",
    route: "/",
    title: "Dashboard — populated",
    path: "/",
    as: "p2",
    note: "Every region present: alerts, storage summary, review queue, recent activity, quick actions.",
  },
  {
    id: "dashboard-consent-blocked",
    group: "Dashboard",
    route: "/",
    title: "Dashboard — E-12, no acceptance in force",
    path: "/",
    as: "p1Olympic",
    note: "E-12 and E-1 together: intake blocked organization-wide, and no records at all.",
  },

  // --- batteries ---------------------------------------------------------
  {
    id: "batteries-list",
    group: "Batteries",
    route: "/batteries",
    title: "Batteries — populated list",
    path: "/batteries",
    as: "p2",
    note: "A 480 kg vehicle pack and a 24.5 kg mobility-scooter pack as adjacent rows, one set of cells.",
  },
  {
    id: "batteries-empty",
    group: "Batteries",
    route: "/batteries",
    title: "Batteries — E-1, zero records",
    path: "/batteries",
    as: "p1Olympic",
    note: "The zero-records onboarding state, with the intake action absent under E-12.",
  },
  {
    id: "batteries-filtered-empty",
    group: "Batteries",
    route: "/batteries",
    title: "Batteries — filters exclude everything",
    path: "/batteries?from=2099-01-01",
    as: "p2",
    note: "Distinct from zero records: different sentence, different action.",
  },
  {
    id: "batteries-search-empty",
    group: "Batteries",
    route: "/batteries",
    title: "Batteries — search matches nothing",
    path: "/batteries?q=zzzz-no-such-record",
    as: "p2",
    note: "The third empty. A search that misses is not a filter that excludes.",
  },
  {
    id: "batteries-new-capture",
    group: "Batteries",
    route: "/batteries/new",
    title: "Log a battery — step 1, capture",
    path: "/batteries/new",
    as: "p1",
    note: "The gate is open and the flow starts: breadcrumbs, the stepper at step 1, the resume notice for Dana's two unfinished intakes, and the capture step with its own pinned action bar. Was `batteries-new-open`, the gate plus scaffolding.",
  },
  {
    id: "batteries-new-review",
    group: "Batteries",
    route: "/batteries/new",
    title: "Log a battery — step 2, extraction review",
    path: (r) => r.spreadResume,
    as: "p1",
    note: "The extraction review card on the spread session: every confidence band, the gate banner, the catalog panel, and the page's action bar carrying the primary with its outstanding checklist. Two columns from 1440.",
  },
  {
    id: "batteries-new-review-unreadable",
    group: "Batteries",
    route: "/batteries/new",
    title: "Log a battery — step 2, E-4 nothing read",
    path: (r) => r.scuffedResume,
    as: "p1",
    note: "The same card on the scuffed session, where the read produced nothing: E-4's no-read state with its three actions, distinct from low confidence.",
  },
  // `batteries-new-place` — step 3 of the spread session — is deliberately
  // absent. Step 3 opens only once model and chemistry are confirmed on step
  // 2, and a URL cannot move the pipeline: `?step=3` on that session redirects
  // to step 2 (Rule 2.2). A captured image would be a picture of the redirect.
  {
    id: "batteries-new-blocked",
    group: "Batteries",
    route: "/batteries/new",
    title: "Log a battery — E-12, blocked",
    path: "/batteries/new",
    as: "p1Olympic",
    note: "Names who can accept, and offers no link P1 would be redirected away from.",
  },

  // --- battery record ----------------------------------------------------
  {
    id: "battery-record",
    group: "Battery record",
    route: "/batteries/[id]",
    title: "Battery record — Overview",
    path: (r) => r.vehiclePack,
    as: "p2",
    note: "The detail page with tabs. Every value carries where it came from.",
  },
  {
    id: "battery-record-history",
    group: "Battery record",
    route: "/batteries/[id]",
    title: "Battery record — History tab",
    path: (r) => `${r.vehiclePack}?tab=history`,
    as: "p2",
    note: "The second tab, so the tab row is seen in both states.",
  },
  {
    id: "battery-record-auditor",
    group: "Battery record",
    route: "/batteries/[id]",
    title: "Battery record — E-8a, auditor",
    path: (r) => r.vehiclePack,
    as: "p5",
    note: "Read-only banner, mutating controls disabled with a stated reason, destructive ones absent.",
  },
  {
    id: "battery-record-hard-block",
    group: "Battery record",
    route: "/batteries/[id]",
    title: "Battery record — damaged-or-defective block",
    path: (r) => r.swollenPack,
    as: "p2",
    note: "A persistent, non-dismissible block above every tab.",
  },

  // --- review ------------------------------------------------------------
  {
    id: "review-queue",
    group: "Review",
    route: "/review",
    title: "Review queue — P1's work queue",
    path: "/review",
    as: "p1",
    note: "Two panes from lg: the queue oldest first with why each item is here, and the oldest item open in the same card as step 2, with condition, placement and Confirm and commit. Below lg, the list alone.",
  },
  {
    id: "review-queue-item",
    group: "Review",
    route: "/review",
    title: "Review queue — an item open (?item=)",
    path: (r) => r.spreadReview,
    as: "p1",
    note: "The spread record's item selected by URL — full-screen with Previous and Next on a phone.",
  },
  {
    id: "review-unidentified",
    group: "Review",
    route: "/review",
    title: "Review queue — P2's unidentified inventory",
    path: "/review",
    as: "p2",
    note: "A different screen, not a disabled copy: the neutral alert saying what it is for, grouped by container with roll-up rows, clock tier and segregation class. No card, no Confirm, no Void, no banner (E-8b).",
  },
  {
    id: "review-unidentified-filtered",
    group: "Review",
    route: "/review",
    title: "Review queue — P2, filters exclude everything",
    // The sheet runs against a server it just built, so every queued item is
    // a fixture weeks old and this span excludes them all.
    path: "/review?age=under_a_day",
    as: "p2",
    note: "E-15's filtered empty, never the all-identified copy.",
  },

  // --- containers --------------------------------------------------------
  {
    id: "containers-list",
    group: "Containers",
    route: "/containers",
    title: "Containers — populated list",
    path: "/containers",
    as: "p2",
    note: "A clock meter and a fill meter on every row; New container in the toolbar; no quantity limit invented.",
  },
  {
    id: "containers-alerting",
    group: "Containers",
    route: "/containers",
    title: "Containers — ?filter=alerting",
    path: "/containers?filter=alerting",
    as: "p2",
    note: "The deep link the dashboard and /review send, narrowed by the alert rows themselves.",
  },
  {
    id: "containers-auditor",
    group: "Containers",
    route: "/containers",
    title: "Containers — E-8a, auditor",
    path: "/containers",
    as: "p5",
    note: "Rows are not links and say who can open them (§5.4); New container disabled with its reason.",
  },
  {
    id: "container-overdue",
    group: "Containers",
    route: "/containers/[id]",
    title: "Container — overdue, as the facility manager",
    path: (r) => r.overdueDrum,
    as: "p2",
    note: "The pinned alert, the critical meter, and P2's remediation. No re-date control for any role.",
  },
  {
    id: "container-contents",
    group: "Containers",
    route: "/containers/[id]",
    title: "Container — contents, as the handler",
    path: (r) => r.soundDrum,
    as: "p1",
    note: "Ship this container, and Move / Split / Consolidate over the contents.",
  },
  {
    id: "container-label",
    group: "Containers",
    route: "/containers/[id]",
    title: "Container — Label tab",
    path: (r) => `${r.soundDrum}?tab=label`,
    as: "p2",
    note: "The printed label through DocumentViewer: the phrase, contents and start date as printed.",
  },
  {
    id: "container-label-blocked",
    group: "Containers",
    route: "/containers/[id]",
    title: "Container — Label tab, nothing to label",
    path: (r) => `${r.overdueDrum}?tab=label`,
    as: "p2",
    note: "Generate label inert with its reason, and every missing input named beneath it (Rule 4.18).",
  },
  {
    id: "container-label-issued",
    group: "Containers",
    route: "/containers/[id]",
    title: "Container — Label tab, a generated label",
    path: (r) => `${r.quarantineDrum}?tab=label`,
    as: "p2",
    ready: '[data-pdf-pages="ready"]',
    note: "The issued PDF, drawn from its stored bytes; Generate a new label supersedes it (Rules 4.20, 4.21).",
  },
  {
    id: "container-history",
    group: "Containers",
    route: "/containers/[id]",
    title: "Container — History",
    path: (r) => `${r.overdueDrum}?tab=history`,
    as: "p2",
    note: "Storage events for every role; the audit trail for the roles that read it.",
  },

  // --- shipments ---------------------------------------------------------
  {
    id: "shipments-list",
    group: "Shipments",
    route: "/shipments",
    title: "Shipments — the ledger",
    path: "/shipments",
    as: "p1",
    note: "Build a shipment in the toolbar; the paper's state and the departure date per row.",
  },
  {
    id: "shipments-auditor",
    group: "Shipments",
    route: "/shipments",
    title: "Shipments — E-8a, auditor",
    path: "/shipments",
    as: "p5",
    note: "Build a shipment disabled with its reason; the read-only banner.",
  },
  {
    id: "shipment-new-contents",
    group: "Shipments",
    route: "/shipments/new",
    title: "Build a shipment — step 1, contents",
    path: (r) => r.shipThisContainer,
    as: "p1",
    note: "Ship this container arrives pre-selected; the unlabeled drum and the empty one say why they cannot ship.",
  },
  {
    id: "shipment-new-transport",
    group: "Shipments",
    route: "/shipments/new",
    title: "Build a shipment — step 2, transport",
    path: (r) =>
      r.shipThisContainer.replace("?containers=", "?step=2&containers="),
    as: "p1",
    note: "Mode, carrier, destination. Air is available: nothing in scope is damaged.",
  },
  {
    id: "shipment-delivered",
    group: "Shipments",
    route: "/shipments/[id]",
    title: "Shipment — delivered, its paper",
    path: (r) => r.julyShipment,
    as: "p2",
    note: "The issued paper through DocumentViewer, and the retention date the rule stamped.",
  },
  {
    id: "shipment-draft",
    group: "Shipments",
    route: "/shipments/[id]",
    title: "Shipment — a draft with no paper",
    path: (r) => r.augustDraft,
    as: "p1",
    note: "No shipping paper: it cannot depart without one. Continue building and Change contents for P1.",
  },
  {
    id: "shipment-history",
    group: "Shipments",
    route: "/shipments/[id]",
    title: "Shipment — History",
    path: (r) => `${r.julyShipment}?tab=history`,
    as: "p2",
    note: "Every render, and the audit trail for the roles that read it.",
  },

  // --- documents ---------------------------------------------------------
  {
    id: "document-label",
    group: "Documents",
    route: "/documents/[id]",
    title: "Document — container label, as the auditor",
    path: (r) => r.soundDrumLabel,
    as: "p5",
    note: "Print and Download never disabled (Rule 5.27).",
  },
  {
    id: "document-label-issued",
    group: "Documents",
    route: "/documents/[id]",
    title: "Document — a generated label, as the auditor",
    path: (r) => r.quarantineLabel,
    as: "p5",
    ready: '[data-pdf-pages="ready"]',
    note: "The stored PDF itself; render id and verification code in the strip; a paper copy's code checks here (§8.4).",
  },
  {
    id: "document-draft",
    group: "Documents",
    route: "/documents/[id]",
    title: "Document — a draft paper",
    path: (r) => r.draftPaper,
    as: "p1",
    ready: '[data-pdf-pages="ready"]',
    note: "Stored only because it was printed; NOT VALID on every page, marked above (Rule 5.28).",
  },
  {
    id: "document-shipping-paper",
    group: "Documents",
    route: "/documents/[id]",
    title: "Document — shipping paper, as the auditor",
    path: (r) => r.julyPaper,
    as: "p5",
    note: "The paper's own stored lines, number and certification — never today's catalog.",
  },

  // --- catalog -----------------------------------------------------------
  {
    id: "catalog-list",
    group: "Catalog",
    route: "/catalog",
    title: "Catalog — populated list",
    path: "/catalog",
    as: "p2",
    note: "Search is the primary action. No create affordance on this route.",
  },
  {
    id: "catalog-entry",
    group: "Catalog",
    route: "/catalog/[id]",
    title: "Catalog entry",
    path: (r) => r.catalogEntry,
    as: "p2",
    note: "One page, no tabs. Carries the unrecognised source-type treatment.",
  },
  {
    id: "catalog-entry-auditor",
    group: "Catalog",
    route: "/catalog/[id]",
    title: "Catalog entry — E-8a, auditor",
    path: (r) => r.catalogEntry,
    as: "p5",
    note: "The banner plus the one disabled mutating control.",
  },

  // --- settings ----------------------------------------------------------
  {
    id: "settings-organization",
    group: "Settings",
    route: "/settings/organization",
    title: "Organization",
    path: "/settings/organization",
    as: "p2",
    note: "The longest page in the product: five sections behind a section nav.",
  },
  {
    id: "settings-users",
    group: "Settings",
    route: "/settings/users",
    title: "Members and roles",
    path: "/settings/users",
    as: "p2",
    note: "A table inside a section, plus two summary sections.",
  },

  {
    id: "settings-catalog",
    group: "Settings",
    route: "/settings/catalog",
    title: "Catalog administration",
    path: "/settings/catalog",
    as: "p6",
    note: "P6 only. Proposals beside the photo and crop they came from, each approved or rejected with a reason; all entries below.",
  },

  // --- audit -------------------------------------------------------------
  {
    id: "audit-log",
    group: "Audit log",
    route: "/audit",
    title: "Audit log — populated",
    path: "/audit",
    as: "p2",
    note: "Every row non-navigable, each stating why. The 44px reason trigger lives here.",
  },
  {
    id: "audit-log-auditor",
    group: "Audit log",
    route: "/audit",
    title: "Audit log — auditor",
    path: "/audit",
    as: "p5",
    note: "P5's primary destination. The banner is fixed on this route and export is never disabled.",
  },
  {
    id: "audit-filtered-empty",
    group: "Audit log",
    route: "/audit",
    title: "Audit log — no activity in range",
    path: "/audit?from=2099-01-01",
    as: "p2",
    note: "The route's own filtered-empty copy rather than the generic sentence.",
  },

  // --- obligations (b1b-12) ----------------------------------------------
  {
    id: "obligations-deadlines",
    group: "Obligations",
    route: "/obligations",
    title: "Obligations — deadlines",
    path: "/obligations",
    as: "p3",
    note: "The default tab. Overdue reads critical, inside the first notice attention, the rest neutral. Rule 8.12's Mark done on each open row.",
  },
  {
    id: "obligations-states",
    group: "Obligations",
    route: "/obligations",
    title: "Obligations — a state's panel",
    path: "/obligations?tab=states&state=US-CA",
    as: "p3",
    note: "California: the obligations, their deadlines and 'No date yet', and the coverage version that takes effect later (Rule 8.14).",
  },
  {
    id: "obligations-products",
    group: "Obligations",
    route: "/obligations",
    title: "Obligations — products",
    path: "/obligations?tab=products",
    as: "p3",
    note: "Each product's band in each state, in the law's terms; a missing weight names who can fix it.",
  },
  {
    id: "obligations-auditor",
    group: "Obligations",
    route: "/obligations",
    title: "Obligations — auditor",
    path: "/obligations",
    as: "p5",
    note: "Read-only: the banner, Check now and Mark done shown disabled with the reason, Export enabled.",
  },
  // --- filings (b1b-13) --------------------------------------------------
  {
    id: "obligations-sales",
    group: "Filings",
    route: "/obligations",
    title: "Obligations — sales",
    path: "/obligations?tab=sales",
    as: "p3",
    note: "The latest full year by default: every product and state, a number or Not on file; Illinois' first entry kept, marked replaced (Rule 8.17).",
  },
  {
    id: "obligations-plan",
    group: "Filings",
    route: "/obligations",
    title: "Obligations — a product's plan",
    path: (r) => r.productPlan,
    as: "p3",
    note: "Every duty the product carries across its states, earliest first, marking with the rest (Rule 8.23).",
  },
  {
    id: "document-filing-packet",
    group: "Filings",
    route: "/documents/[id]",
    title: "Document — California's notice",
    path: (r) => r.caNoticePacket,
    as: "p3",
    note: "A packet is not the filing, and where to send it; each item filled or a gap (Rules 8.19, 8.20). The seeded packet has no stored file, and says so.",
  },

  // --- fire code and evidence (b1b-14) ------------------------------------
  {
    id: "containers-fire-code",
    group: "Fire code and evidence",
    route: "/containers",
    title: "Containers — the Fire code panel",
    path: "/containers",
    as: "p2",
    note: "Tumwater against WAC 51-54A-0322: indoor storage area, so no quantity limit; the permit threshold reads Permit on file; Not checked by the platform collapsed; Check now (Rules 9.8–9.11).",
  },
  {
    id: "containers-fire-code-handler",
    group: "Fire code and evidence",
    route: "/containers",
    title: "Containers — the Fire code panel, as the handler",
    path: "/containers",
    as: "p1",
    note: "P1 reads the reading; no live controls (Rule 9.14).",
  },
  {
    id: "audit-evidence-packs",
    group: "Fire code and evidence",
    route: "/audit",
    title: "Audit — Evidence packs",
    path: "/audit?tab=packs",
    as: "p2",
    note: "Scope, period, prepared for, issued by and when, status; Make evidence pack (Rule 9.12).",
  },
  {
    id: "audit-evidence-packs-auditor",
    group: "Fire code and evidence",
    route: "/audit",
    title: "Audit — Evidence packs, as the auditor",
    path: "/audit?tab=packs",
    as: "p5",
    note: "Only the pack prepared for this grant; Make evidence pack disabled with the reason (E-8a).",
  },
  {
    id: "document-evidence-pack",
    group: "Fire code and evidence",
    route: "/documents/[id]",
    title: "Document — the evidence pack prepared for Sam's grant",
    path: "/documents/0a000013-0000-4000-8000-000000000005",
    as: "p5",
    note: "Rule 9.13's opening; every T-74 section in order, training, the plan and the inspection log Not held here. The seeded pack has no stored file, and says so.",
  },

  // --- health tester (b3-16) ----------------------------------------------
  {
    id: "health-tester-measured-condition",
    group: "Health tester",
    route: "/batteries/[id]",
    title: "Battery record — Measured condition, as the technician",
    path: `/batteries/${BR_0002}`,
    as: "p4",
    note: "What a health tester reported, in its own section, never beside Assessed condition: the measurements, the tester and the time, with no colour and no verdict. Get reading is P1's, P4's and P6's (Rules 11.21, 11.22, 11.26).",
  },
  {
    id: "health-tester-history",
    group: "Health tester",
    route: "/batteries/[id]",
    title: "Battery record — History, with a tester's reading",
    path: `/batteries/${BR_0002}?tab=history`,
    as: "p2",
    note: "Tester reading recorded, under the tester's name. Never Condition assessed (Rule 11.21).",
  },

  // --- mobility (b3-15) ----------------------------------------------------
  {
    id: "mobility-swap-record-button",
    group: "Mobility",
    route: "/batteries/[id]",
    title: "Battery record — Swap record, as the technician",
    path: `/batteries/${BR_0002}`,
    as: "p4",
    note: "P4 acts as P1 (Rule 11.7): Swap record in the header, beside where Log another lands (UX §3.7).",
  },
  {
    id: "mobility-swap-record",
    group: "Mobility",
    route: "/documents/[id]",
    title: "Document — a swap record",
    path: (resolved) => resolved.issuedSwapRecord,
    as: "p4",
    ready: '[data-pdf-pages="ready"]',
    note: "This is not a shipping paper. The battery as confirmed, its waste class with its rule version, the container and clock start, and the work-vehicle answer with every condition marked You check (Rules 11.10, 11.11).",
  },
  {
    id: "mobility-air-travel",
    group: "Mobility",
    route: "/catalog/[id]",
    title: "Catalog entry — Air travel, with this organization's packets",
    path: `/catalog/${LM_26V50_LFP}`,
    as: "p4",
    note: "Published small_mobility entries only; Make air travel packet; Omar's seeded packet listed (Rule 11.13; UX §3.16).",
  },
  {
    id: "mobility-packet-sheet",
    group: "Mobility",
    route: "/catalog/[id]",
    title: "The packet sheet — the entry's facts, read-only",
    path: `/catalog/${LM_26V50_LFP}`,
    as: "p4",
    steps: [{ click: "[data-make-air-travel-packet]" }],
    waitFor: '[data-packet-step="facts"]',
    note: "Full screen on a phone; the questions of Rule 11.14 follow one group at a time, nothing preselected.",
  },
  {
    id: "mobility-packet-sheet-stopped",
    group: "Mobility",
    route: "/catalog/[id]",
    title: "The packet sheet — stopped: a swollen battery",
    path: `/catalog/${LM_26V50_LFP}`,
    as: "p4",
    steps: SWOLLEN_PACKET_STEPS,
    waitFor: '[data-packet-stopped="true"]',
    note: "A HardBlockNotice replaces Issue packet: A damaged battery can't fly, even inside the device. There is no way past it (Rules 6.7, 6.8, 11.17).",
  },
  {
    id: "mobility-air-travel-packet",
    group: "Mobility",
    route: "/documents/[id]",
    title: "Document — an air travel packet, removed and packed",
    path: (resolved) => resolved.issuedRemovedPacket,
    as: "p4",
    ready: '[data-pdf-pages="ready"]',
    note: "Rule 11.18's order; the energy calculation; NONSPILLABLE BATTERY at full size; airline notes under their heading, never the outcome.",
  },
  {
    id: "mobility-air-travel-packet-seeded",
    group: "Mobility",
    route: "/documents/[id]",
    title: "Document — Omar's seeded packet, as the facility manager",
    path: `/documents/${SEEDED_PACKET}`,
    as: "p2",
    note: "Any member reads one (Rule 11.20). The seeded packet has no stored file, and says so.",
  },

  // --- denial ------------------------------------------------------------
  {
    id: "route-denial",
    group: "Denial",
    route: "/",
    title: "Route denial — P1 reaching for the audit log",
    path: "/audit",
    as: "p1",
    landsOn: "/",
    note: "Redirected to the dashboard with a toast naming the restriction. Rule 12.8.",
  },
];

const THEMES = ["light", "dark"];

/** §4.1's phone, tablet and desk. */
const VIEWPORTS = [
  { width: 375, height: 812, label: "375 · phone in a storage room" },
  { width: 768, height: 1024, label: "768 · tablet" },
  { width: 1440, height: 900, label: "1440 · desk" },
];

/* -------------------------------------------------------------------- args */

function parseArgs(argv) {
  const args = {
    set: "after",
    port: 3210,
    only: null,
    indexOnly: false,
    keepServer: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--set") args.set = argv[(i += 1)];
    else if (flag === "--port") args.port = Number(argv[(i += 1)]);
    else if (flag === "--only") args.only = argv[(i += 1)];
    else if (flag === "--index-only") args.indexOnly = true;
    else if (flag === "--keep-server") args.keepServer = true;
    else throw new Error(`Unknown flag: ${flag}`);
  }
  if (args.set !== "before" && args.set !== "after") {
    throw new Error(`--set takes "before" or "after", not "${args.set}"`);
  }
  return args;
}

/* ------------------------------------------------------------------ server */

function isPortFree(port) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, "127.0.0.1");
  });
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: process.platform === "win32",
      ...options,
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(" ")} exited ${code}`)),
    );
  });
}

async function waitForHealth(baseUrl, deadlineMs = 120_000) {
  const started = Date.now();
  for (;;) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) {
        const body = await response.json();
        if (body.status === "ok") return body;
      }
    } catch {
      // not listening yet
    }
    if (Date.now() - started > deadlineMs) {
      throw new Error(`${baseUrl}/api/health never answered`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/**
 * Build, then start, on a port proved free.
 *
 * Every switch the server reads is stated here rather than inherited, for the
 * reason `playwright.config.ts` states: a `MOCK_LATENCY_MS` leaking out of a
 * developer's shell would change what is captured without changing a line of
 * this file.
 */
async function startOwnServer(port) {
  if (!(await isPortFree(port))) {
    throw new Error(
      `Port ${port} is already in use.\n` +
        `The contact sheet always builds and starts its own server — a picture ` +
        `of someone else's process is worse than no picture.\n` +
        `Stop whatever is on ${port}, or pass --port <n>.`,
    );
  }

  const env = {
    ...process.env,
    DATA_ADAPTER: process.env.DATA_ADAPTER ?? "mock",
    MOCK_LATENCY_MS: "",
    MOCK_SEEDED_FAILURES: "",
    NEXT_PUBLIC_APP_URL: `http://localhost:${port}`,
    PORT: String(port),
  };

  // **A clean build, every time.**
  //
  // Turbopack's cache survives a failed build, and a build that reuses it can
  // emit HTML referencing a CSS chunk that is not on disk. The whole `before`
  // set was captured that way once — a hundred and forty-four screenshots of
  // completely unstyled HTML, produced by a run that reported success in a
  // second. It is the same failure as reusing someone else's server: **the
  // images were not of the build this script made.**
  console.log("→ clearing .next");
  await rm(".next", { recursive: true, force: true });

  console.log("→ building");
  await run("pnpm", ["build"], { env });

  console.log(`→ starting on ${port}`);
  const server = spawn("pnpm", ["start"], {
    stdio: ["ignore", "inherit", "inherit"],
    shell: process.platform === "win32",
    env,
    detached: process.platform !== "win32",
  });

  const baseUrl = `http://localhost:${port}`;
  const health = await waitForHealth(baseUrl);
  console.log(`→ health ok — adapter ${health.activeAdapterName}`);

  return {
    baseUrl,
    async stop() {
      if (server.exitCode !== null) return;
      if (process.platform === "win32") {
        await run("taskkill", ["/pid", String(server.pid), "/t", "/f"], {
          stdio: "ignore",
        }).catch(() => {});
      } else {
        try {
          process.kill(-server.pid, "SIGTERM");
        } catch {
          /* already gone */
        }
      }
    },
  };
}

/* ---------------------------------------------------------------- capture */

/** Sign in through the real form, the way a person does. */
async function signIn(page, baseUrl, persona) {
  await page.goto(`${baseUrl}/sign-in`);
  await page.getByLabel("Email").fill(persona.email);
  await page.getByLabel("Password").fill(FIXTURE_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/sign-in")),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
}

/**
 * The href of the row a warehouse would point at.
 *
 * Matched on the whole row rather than on the primary cell: `/batteries` makes
 * the record number the link target and `/catalog` makes the manufacturer one,
 * so the value a person recognises is not always the one carrying the anchor.
 */
/**
 * Clicks and fills, in order — a selector string is a click, `{ fill, value }`
 * types, `{ click, after }` waits for `after` first. Each waits for its
 * target, so a sheet that opens on a server read is photographed opened.
 */
async function runSteps(page, steps) {
  for (const step of steps) {
    if (typeof step === "string") {
      await page.locator(step).first().click();
      continue;
    }
    if (step.after !== undefined) {
      await page.locator(step.after).first().waitFor({ state: "visible" });
    }
    if (step.fill !== undefined) {
      await page.locator(step.fill).first().fill(step.value);
    } else {
      await page.locator(step.click).first().click();
    }
  }
}

async function resolveHref(page, baseUrl, spec, resolved) {
  if (spec.act !== undefined && spec.act.from !== undefined) {
    await page.goto(`${baseUrl}${spec.act.from}`);
    await runSteps(page, spec.act.clicks);
    await page.waitForURL(spec.act.landsOn);
    return new URL(page.url()).pathname;
  }
  if (spec.act !== undefined) {
    const from = resolved[spec.act.fromResolved];
    if (from === undefined) {
      throw new Error(
        `Could not resolve ${spec.label}: "${spec.act.fromResolved}" has not been resolved yet`,
      );
    }
    await page.goto(`${baseUrl}${spec.act.path(from)}`);
    await runSteps(page, spec.act.clicks);
    await page.waitForURL(spec.act.landsOn);
    return new URL(page.url()).pathname;
  }
  if (spec.on !== undefined) {
    await page.goto(`${baseUrl}${spec.on}`);
    const href = await page.locator(spec.selector).first().getAttribute("href");
    if (href === null) {
      throw new Error(
        `Could not resolve ${spec.label}: nothing matching on ${spec.on}`,
      );
    }
    return href;
  }
  if (spec.fromResolved !== undefined) {
    const from = resolved[spec.fromResolved];
    if (from === undefined) {
      throw new Error(
        `Could not resolve ${spec.label}: "${spec.fromResolved}" has not been resolved yet — order the RESOLVE entries so it comes first`,
      );
    }
    // `path` reaches a section of the resolved page — a tab — where the
    // anchor lives; without one, the page itself.
    const on = spec.path === undefined ? from : spec.path(from);
    await page.goto(`${baseUrl}${on}`);
    const anchor = page.locator(spec.selector, { hasText: spec.match }).first();
    const href = await anchor.getAttribute("href");
    if (href === null) {
      throw new Error(
        `Could not resolve ${spec.label}: no "${spec.match}" link on ${on}`,
      );
    }
    return href;
  }

  await page.goto(`${baseUrl}${spec.from}`);
  const anchor = page
    .locator("tr", { hasText: spec.match })
    .locator('a[data-row-anchor="true"]')
    .first();
  const href = await anchor.getAttribute("href");
  if (href === null) {
    throw new Error(
      `Could not resolve ${spec.label}: no row for "${spec.match}" on ${spec.from}`,
    );
  }
  return href;
}

/**
 * Wait for the page to be worth photographing.
 *
 * **Deliberately not `networkidle`.** Next prefetches every `<Link>` that enters
 * the viewport, and a `fullPage` screenshot puts the whole page in the viewport
 * — so a long route never reaches idle and every capture pays the full timeout.
 * That cost twenty seconds an image on the first run of this script.
 *
 * What is actually needed is: the route rendered, the fonts are resolved so no
 * text reflows after the shutter, and one animation frame has passed. All three
 * are conditions rather than durations.
 */
async function settle(page, screen) {
  const landed = screen.landsOn ?? null;
  if (landed !== null) {
    await page.waitForURL((url) => url.pathname === landed);
  }
  const marker = screen.as === null ? "text=BMMP" : "#page-title";
  await page.locator(marker).first().waitFor({ state: "visible" });
  // A stored PDF is drawn after the page renders; photograph it drawn.
  if (screen.ready !== undefined) {
    await page.locator(screen.ready).first().waitFor({ state: "visible" });
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("[data-pdf-page] canvas")).every(
        (canvas) => canvas.width > 0,
      ),
    );
  }
  await page.waitForLoadState("load");
  await page.evaluate(() =>
    document.fonts.ready.then(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    ),
  );
}

async function capturePage(page, screen, url, file) {
  await page.goto(url);
  await settle(page, screen);
  if (screen.steps !== undefined) {
    await runSteps(page, screen.steps);
    await page.locator(screen.waitFor).first().waitFor({ state: "visible" });
  }
  await page.screenshot({
    path: file,
    fullPage: true,
    animations: "disabled",
    caret: "hide",
  });
}

async function withRetries(attempts, label, run) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await run();
      return;
    } catch (error) {
      if (attempt >= attempts) {
        throw new Error(`${label} failed after ${attempts} attempts`, {
          cause: error,
        });
      }
      console.log(
        `  retrying ${label} (${attempt}/${attempts - 1}): ${
          error instanceof Error ? error.message.split("\n")[0] : error
        }`,
      );
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

async function capture(args, baseUrl) {
  const browser = await chromium.launch();
  const outDir = path.join("contact-sheet", args.set);
  await mkdir(outDir, { recursive: true });

  // Sign in once per persona; the cookie is the same in both themes.
  const states = {};
  for (const [key, persona] of Object.entries(PERSONAS)) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signIn(page, baseUrl, persona);
    states[key] = await context.storageState();
    await context.close();
    console.log(`→ signed in as ${key}`);
  }

  // Resolve the detail hrefs from the product, each as the persona its spec
  // names — a **Resume intake** link renders only for a role holding write on
  // the intake route, so P2's page carries none to read.
  const resolvers = {};
  const resolved = {};
  for (const [key, spec] of Object.entries(RESOLVE)) {
    if (resolvers[spec.as] === undefined) {
      const context = await browser.newContext({
        storageState: states[spec.as],
      });
      resolvers[spec.as] = { context, page: await context.newPage() };
    }
    resolved[key] = await resolveHref(
      resolvers[spec.as].page,
      baseUrl,
      spec,
      resolved,
    );
    console.log(`→ resolved ${key} → ${resolved[key]}`);
  }
  for (const resolver of Object.values(resolvers)) {
    await resolver.context.close();
  }

  const screens = SCREENS.filter(
    (screen) => args.only === null || screen.id.includes(args.only),
  );

  let count = 0;
  for (const theme of THEMES) {
    for (const [personaKey, persona] of [
      [null, null],
      ...Object.entries(PERSONAS),
    ]) {
      const forThisPersona = screens.filter(
        (screen) => screen.as === personaKey,
      );
      if (forThisPersona.length === 0) continue;

      const context = await browser.newContext({
        colorScheme: theme,
        ...(personaKey === null ? {} : { storageState: states[personaKey] }),
      });
      const page = await context.newPage();

      for (const screen of forThisPersona) {
        const target =
          typeof screen.path === "function"
            ? screen.path(resolved)
            : screen.path;

        for (const viewport of VIEWPORTS) {
          await page.setViewportSize({
            width: viewport.width,
            height: viewport.height,
          });
          // A hundred-and-forty-four navigations against a local server take
          // long enough that a laptop can suspend its network stack part-way
          // through — which is what `ERR_NETWORK_IO_SUSPENDED` is. Three tries,
          // then fail loudly: **a missing image is better than a wrong one**,
          // and a half-captured set is exactly the artifact this script exists
          // to make trustworthy.
          await withRetries(3, `${screen.id} ${theme} ${viewport.width}`, () =>
            capturePage(
              page,
              screen,
              `${baseUrl}${target}`,
              path.join(
                outDir,
                `${screen.id}__${theme}__${viewport.width}.png`,
              ),
            ),
          );
          count += 1;
        }
        console.log(`  ${theme.padEnd(5)} ${screen.id}`);
      }

      await context.close();
      void persona;
    }
  }

  await browser.close();
  console.log(`→ ${count} images into ${outDir}`);
}

/* ------------------------------------------------------------------ index */

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function listSet(set) {
  try {
    return new Set(await readdir(path.join("contact-sheet", set)));
  } catch {
    return new Set();
  }
}

async function writeIndex() {
  const before = await listSet("before");
  const after = await listSet("after");

  const groups = [];
  for (const screen of SCREENS) {
    let group = groups.find((candidate) => candidate.name === screen.group);
    if (group === undefined) {
      group = { name: screen.group, screens: [] };
      groups.push(group);
    }
    group.screens.push(screen);
  }

  const cell = (set, file, label) => {
    const present = (set === "before" ? before : after).has(file);
    if (!present) {
      return `<div class="cell missing"><span>${label} — not captured</span></div>`;
    }
    return `<figure class="cell"><figcaption>${label}</figcaption><a href="${set}/${file}" target="_blank" rel="noreferrer"><img loading="lazy" src="${set}/${file}" alt="${escapeHtml(label)}"></a></figure>`;
  };

  const sections = groups
    .map(
      (group) => `
<section class="group">
  <h2 id="group-${escapeHtml(group.name.toLowerCase().replaceAll(" ", "-"))}">${escapeHtml(group.name)}</h2>
  ${group.screens
    .map(
      (screen) => `
  <article class="screen" id="${screen.id}">
    <header>
      <h3>${escapeHtml(screen.title)}</h3>
      <p class="meta"><code>${escapeHtml(screen.route)}</code>${
        screen.as === null
          ? " · public"
          : ` · ${escapeHtml(PERSONAS[screen.as].label)}`
      }</p>
      <p class="note">${escapeHtml(screen.note)}</p>
    </header>
    ${THEMES.map(
      (theme) => `
    <div class="theme">
      <h4>${theme}</h4>
      ${VIEWPORTS.map(
        (viewport) => `
      <div class="pair">
        <p class="width">${escapeHtml(viewport.label)}</p>
        <div class="cells">
          ${cell("before", `${screen.id}__${theme}__${viewport.width}.png`, "before")}
          ${cell("after", `${screen.id}__${theme}__${viewport.width}.png`, "after")}
        </div>
      </div>`,
      ).join("")}
    </div>`,
    ).join("")}
  </article>`,
    )
    .join("")}
</section>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BMMP contact sheet — b1a-01x-ui-pass</title>
<style>
  :root { color-scheme: light dark; --bg:#fff; --fg:#111; --muted:#555; --line:#d8d8d8; --panel:#f6f6f6; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111; --fg:#f2f2f2; --muted:#a6a6a6; --line:#333; --panel:#1b1b1b; } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.5 ui-sans-serif, system-ui, sans-serif; }
  header.page { padding:32px 24px; border-bottom:1px solid var(--line); }
  h1 { margin:0 0 8px; font-size:28px; }
  .lede { margin:0; max-width:72ch; color:var(--muted); }
  nav { padding:16px 24px; border-bottom:1px solid var(--line); display:flex; flex-wrap:wrap; gap:12px; position:sticky; top:0; background:var(--bg); z-index:2; }
  nav a { color:inherit; font-size:14px; }
  .group { padding:24px; border-bottom:1px solid var(--line); }
  .group > h2 { font-size:22px; margin:0 0 16px; }
  .screen { border:1px solid var(--line); border-radius:8px; padding:16px; margin-bottom:24px; background:var(--panel); }
  .screen h3 { margin:0 0 4px; font-size:18px; }
  .meta, .note { margin:0 0 4px; font-size:14px; color:var(--muted); }
  .theme { margin-top:16px; }
  .theme h4 { margin:0 0 8px; font-size:14px; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); }
  .pair { margin-bottom:16px; }
  .width { margin:0 0 4px; font-size:13px; color:var(--muted); }
  .cells { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  .cell { margin:0; border:1px solid var(--line); border-radius:6px; overflow:hidden; background:var(--bg); }
  figcaption { padding:4px 8px; font-size:12px; color:var(--muted); border-bottom:1px solid var(--line); }
  .cell img { display:block; width:100%; height:auto; }
  .missing { display:flex; align-items:center; justify-content:center; min-height:120px; font-size:13px; color:var(--muted); }
  @media (max-width: 800px) { .cells { grid-template-columns:1fr; } }
</style>
</head>
<body>
<header class="page">
  <h1>BMMP contact sheet</h1>
  <p class="lede">Every screen unit 01 built, in both themes, at 375px, 768px and 1440px, before and after the
  <code>b1a-01x-ui-pass</code> layout pass. Regenerate with <code>pnpm contact-sheet</code>. Click any image for it full size.</p>
</header>
<nav>${groups.map((group) => `<a href="#group-${escapeHtml(group.name.toLowerCase().replaceAll(" ", "-"))}">${escapeHtml(group.name)}</a>`).join("")}</nav>
${sections}
</body>
</html>
`;

  await writeFile(path.join("contact-sheet", "index.html"), html, "utf8");
  console.log(
    `→ contact-sheet/index.html — ${before.size} before, ${after.size} after`,
  );
}

/* ------------------------------------------------------------------- main */

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await mkdir("contact-sheet", { recursive: true });

  if (!args.indexOnly) {
    if (args.only === null) {
      await rm(path.join("contact-sheet", args.set), {
        recursive: true,
        force: true,
      });
    }
    const server = await startOwnServer(args.port);
    try {
      await capture(args, server.baseUrl);
    } finally {
      if (!args.keepServer) await server.stop();
    }
  }

  await writeIndex();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
