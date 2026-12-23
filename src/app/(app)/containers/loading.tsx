import { PageHeaderSkeleton, PageShell } from "@/components/page";
import { RecordTableSkeleton } from "@/components/record-table/record-table";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * `/containers` while it loads — `UX_SPEC.md` §6.3.
 *
 * The header block carries no action — §2.7 puts New container in the table's
 * own toolbar — and eight skeleton columns stand where the eight columns land,
 * the Ranking column (b2-11) last. Above them stand the tab row and one
 * site's Fire code panel (b1b-14), so the table lands where it was drawn.
 * `tests/e2e/layout-shift.spec.ts` measures `[data-page-header]` in both
 * states.
 */
export default function ContainersLoading() {
  return (
    <PageShell>
      <PageHeaderSkeleton />
      <Skeleton className="h-11 w-full max-w-md rounded-md" />
      <Skeleton className="h-128 w-full rounded-lg" />
      <RecordTableSkeleton columns={8} />
    </PageShell>
  );
}
