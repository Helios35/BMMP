import { cookies } from "next/headers";

import { data } from "@/data";
import type { RequestContext } from "@/data/contracts";
import type { Alert } from "@/types/storage";
import {
  alertSeverityIntent,
  type StatusIntent,
} from "@/components/status/status-intent";
import {
  canReadRoute,
  canWriteRoute,
  readableRoutesFor,
} from "@/domain/access/route-capability";
import {
  APP_ROUTES,
  APP_ROUTE_NAMES,
  type AppRoute,
} from "@/domain/access/routes";
import { isOpenRematchRaise } from "@/domain/review/queue";
import { ALERT_TYPE_LABELS } from "@/domain/taxonomy/alert-type";
import { ROLE_LABELS } from "@/domain/taxonomy/role";
import { requireRoute } from "@/lib/auth/guard";
import { nowIso, requestPathAndQuery } from "@/lib/auth/session";

// Sign-out belongs to the auth feature, which owns every session write. There is
// exactly one `signOut` in the codebase and the shell renders it rather than
// carrying a second (spec 01 §C2).
import { signOut } from "@/features/auth/actions";
import { AppShell } from "@/features/shell/app-shell";
import { searchCommandPalette } from "@/features/shell/actions/search-command-palette";
import { switchOrganization } from "@/features/shell/actions/switch-organization";
import type { AlertBellItem } from "@/features/shell/chrome/alert-bell";
import { sortAlertsForBell } from "@/features/shell/chrome/alert-order";
import { relativeTimeLabel } from "@/features/shell/chrome/relative-time";
import type { PaletteResult } from "@/features/shell/command-palette/palette-types";
import {
  isNavCollapsed,
  NAV_COLLAPSE_COOKIE,
} from "@/features/shell/nav-collapse";
import { alertReachesRole } from "@/domain/access/alert-audience";
import { NAV_ITEMS } from "@/features/shell/navigation/nav-items";
import { reviewItemHref } from "@/features/review/review-hrefs";
import { readReviewQueueCount } from "@/features/review/server/queue";

/**
 * The authenticated shell — `SITE_ARCHITECTURE.md` §2.
 *
 * **It resolves the session once and hands the chrome what it needs, already
 * derived.** Nothing below this file sees a `RequestContext`, a role decision or
 * the capability map: access is resolved server-side, before rendering, against
 * the one `ROUTE_ACCESS` the guard, the navigation, the command palette and
 * every cross-route link read (§5.3(3), §7.2).
 *
 * **`requireRoute` is the first statement**, and it redirects rather than
 * returning on any denial.
 *
 * ## Why the layout guards `/` and not the route being served
 *
 * The layout guards the **group's floor** — an in-force membership, which is
 * what `/` requires and every role holds. The per-route capability decision
 * belongs to the segment, where §5.3(3) puts it, and every `(app)` segment opens
 * with its own `requireRoute`.
 *
 * Guarding the matched pattern here as well would look like defence in depth and
 * is not: Next.js renders a layout and its page in parallel, so a denied route
 * would call `recordRouteDenial` twice and put **two rows in an append-only log
 * for one attempt**. Denials are evidence (Rules 12.6, 1.16), and a doubled
 * count is a wrong record rather than a redundant one.
 *
 * Both calls read the same `ROUTE_ACCESS` through the same function, so there is
 * still exactly one route-access structure and no second list (§7.2).
 *
 * **No page data is read here.** The alert bell is the one chrome region with a
 * read of its own, and it is isolated: a failed alerts fetch renders the bell's
 * error state and never blanks the page (`UX_SPEC.md` §3.4).
 */

const ALERT_BELL_LIMIT = 5;

/**
 * Where an alert points, for this role, or `null`.
 *
 * A row whose target this role cannot reach renders informationally with no link
 * — never a dead link and never a redirect (§5.3(7), Rule 1.26).
 *
 * A `review_queue` alert opens its item on `/review` (§3.8a: *"a dashboard
 * alert deep-links to it"*) — the intake session it names, or, for a Flow F
 * raise, the raise itself. `b1a-04` adds the `/containers/[id]` target for
 * `container_capacity` and `storage_clock`, and `b1a-05` the `/shipments/[id]`
 * target. Until each page exists, its alerts render as text: an alert linking to
 * a 404 is worse than an alert that does not link.
 */
function alertHref(alert: Alert, role: Parameters<typeof canReadRoute>[0]) {
  if (alert.alertType === "review_queue" && canReadRoute(role, "/review")) {
    return reviewItemHref(
      alert.intakeSessionId ?? (isOpenRematchRaise(alert) ? alert.id : null),
    );
  }
  // A container's alert opens the container, for the roles that may; the
  // others reach the alerting list, which every member reads (§5.4).
  if (alert.containerId !== null) {
    if (canReadRoute(role, "/containers/[id]")) {
      return `/containers/${alert.containerId}`;
    }
    if (canReadRoute(role, "/containers")) {
      return "/containers?filter=alerting";
    }
  }
  if (alert.batteryRecordId !== null && canReadRoute(role, "/batteries/[id]")) {
    return `/batteries/${alert.batteryRecordId}`;
  }
  return null;
}

/**
 * The open alerts, read **once** for the bell and for the Containers badge.
 *
 * §2.1 gives `/containers` a count — the containers carrying an open alert,
 * the same rows `/containers?filter=alerting` lists. Deriving it from the
 * bell's own read keeps the shell at one alert read per request rather than
 * two; the bell then keeps its routing (T-44 audience) in memory, exactly as
 * the query filtered it before. The scan is bounded, so a tenant with more
 * open alerts than it reads undercounts the badge rather than slowing every
 * page — reported in the build-notes.
 */
const OPEN_ALERT_SCAN = 200;

async function readAlertsForBell(
  ctx: RequestContext,
  asOf: string,
): Promise<{
  readonly items: readonly AlertBellItem[];
  readonly total: number;
  readonly state: "ready" | "error";
  /** Distinct containers with an open alert; null when the read failed. */
  readonly alertingContainers: number | null;
}> {
  try {
    const page = await data.alerts.list(ctx, {
      isOpen: true,
      limit: OPEN_ALERT_SCAN,
    });
    // Rule 11.7 — an alert routed to P1 reaches P4 too.
    const routed = page.items.filter((alert) =>
      alertReachesRole(alert.audienceRoles, ctx.role),
    );

    const items = sortAlertsForBell(routed)
      .slice(0, ALERT_BELL_LIMIT)
      .map((alert) => {
        // T-48. An unrecognised severity resolves to `neutral` and is never
        // guessed upward into `critical` (`TAXONOMY.md` §5.8).
        const intent: StatusIntent = alertSeverityIntent(alert.severity);

        return {
          id: alert.id,
          intent,
          title: alert.title,
          body: alert.body,
          typeLabel: ALERT_TYPE_LABELS[alert.alertType],
          raisedAt: alert.raisedAt,
          raisedAtLabel: relativeTimeLabel(alert.raisedAt, asOf),
          href: alertHref(alert, ctx.role),
        } satisfies AlertBellItem;
      });

    const alertingContainers = new Set(
      page.items
        .map((alert) => alert.containerId)
        .filter((id): id is string => id !== null),
    ).size;

    // Every routed alert is counted — one whose severity this build does not
    // recognise included.
    return {
      items,
      total: routed.length,
      state: "ready",
      alertingContainers,
    };
  } catch (error) {
    // Nothing is swallowed: the failure is logged and the bell says so.
    console.error("[shell] alerts could not be loaded", error);
    return { items: [], total: 0, state: "error", alertingContainers: null };
  }
}

/**
 * The `reviewOpenItems` badge — the same derivation `/review` and the dashboard
 * card read (`features/review/server/queue.ts`).
 *
 * **A badge that failed to load is absent, never 0** (`nav-items.ts`): "nothing
 * waits" and "we could not count" are different facts. `null` also for a role
 * that holds nothing on `/review`, which renders no item to badge.
 */
async function readReviewBadge(ctx: RequestContext): Promise<number | null> {
  try {
    return await readReviewQueueCount(ctx);
  } catch (error) {
    console.error(
      `[shell] review queue count could not be read (correlationId=${ctx.correlationId})`,
      error,
    );
    return null;
  }
}

/**
 * The palette's `pages` group — `NAV_ITEMS ∩ readableRoutesFor(role)`, plus
 * `/batteries/new` where the role may perform it.
 *
 * Labels come from `APP_ROUTE_NAMES` rather than the nav labels: a searcher
 * types "audit log", not "audit" (`SITE_ARCHITECTURE.md` §4).
 */
function palettePages(
  visibleRoutes: readonly AppRoute[],
  role: Parameters<typeof canWriteRoute>[0],
): readonly PaletteResult[] {
  const pages: PaletteResult[] = NAV_ITEMS.filter((item) =>
    visibleRoutes.includes(item.route),
  ).map((item) => ({
    id: item.route,
    group: "pages" as const,
    label: APP_ROUTE_NAMES[item.route],
    href: item.route,
  }));

  // An action route rather than a nav destination (§4.4), and it belongs in the
  // palette for the roles that can perform it.
  if (canWriteRoute(role, "/batteries/new")) {
    pages.push({
      id: "/batteries/new",
      group: "pages",
      label: APP_ROUTE_NAMES["/batteries/new"],
      href: "/batteries/new",
    });
  }

  return pages;
}

export default async function AppLayout({
  children,
}: {
  readonly children: React.ReactNode;
}) {
  const { ctx, identity, membership } = await requireRoute("/");

  const asOf = nowIso();
  const cookieStore = await cookies();

  const visibleRoutes = readableRoutesFor(ctx.role);
  const writableRoutes = APP_ROUTES.filter((candidate) =>
    canWriteRoute(ctx.role, candidate),
  );

  const [alerts, reviewBadge] = await Promise.all([
    readAlertsForBell(ctx, asOf),
    readReviewBadge(ctx),
  ]);
  const retryHref = (await requestPathAndQuery()) ?? "/";

  const displayName = identity.fullName ?? identity.email;

  return (
    <AppShell
      renderedAt={asOf}
      role={ctx.role}
      visibleRoutes={visibleRoutes}
      writableRoutes={writableRoutes}
      // §2.1 gives counts to `/review` and `/containers`. Absent — never 0 —
      // when the read behind one failed.
      badges={{
        ...(reviewBadge === null ? {} : { "/review": reviewBadge }),
        ...(alerts.alertingContainers === null
          ? {}
          : { "/containers": alerts.alertingContainers }),
      }}
      defaultCollapsed={isNavCollapsed(
        cookieStore.get(NAV_COLLAPSE_COOKIE)?.value,
      )}
      organizationSwitcher={{
        activeOrganizationId: ctx.organizationId,
        // The in-force list, resolved on this request (Rule 1.28). One read, and
        // it is the same one the guard already made.
        organizations: identity.memberships.map((candidate) => ({
          organizationId: candidate.organizationId,
          name: candidate.organizationName,
          roleLabel: ROLE_LABELS[candidate.role],
        })),
        switchOrganization,
      }}
      alertBell={{
        items: alerts.items,
        total: alerts.total,
        state: alerts.state,
        retryHref,
      }}
      userMenu={{
        displayName,
        email: identity.email,
        roleInOrganization: `${ROLE_LABELS[ctx.role]} at ${membership.organizationName}`,
        signOut,
      }}
      commandPalette={{
        pages: palettePages(visibleRoutes, ctx.role),
        search: searchCommandPalette,
      }}
    >
      {children}
    </AppShell>
  );
}
