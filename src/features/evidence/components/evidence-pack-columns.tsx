import type { RecordTableColumn } from "@/components/record-table/record-table";
import { StatusBadge } from "@/components/status/status-badge";

import {
  COLUMN_ISSUED,
  COLUMN_PERIOD,
  COLUMN_PREPARED_FOR,
  COLUMN_SCOPE,
  COLUMN_STATUS,
} from "../copy";
import type { PackRowView } from "../server/read-packs";

/** The Evidence packs tab's columns — `UX_SPEC.md` §3.20. A row opens its pack at `/documents/[id]`. */
export function evidencePackColumns(): readonly RecordTableColumn<PackRowView>[] {
  return [
    {
      id: "period",
      header: COLUMN_PERIOD,
      primary: true,
      cell: (row) => <span data-evidence-pack-row={row.id}>{row.period}</span>,
    },
    {
      id: "scope",
      header: COLUMN_SCOPE,
      secondary: true,
      cell: (row) => row.scope,
    },
    {
      id: "preparedFor",
      header: COLUMN_PREPARED_FOR,
      cell: (row) => row.preparedFor,
    },
    { id: "issued", header: COLUMN_ISSUED, cell: (row) => row.issued },
    {
      id: "status",
      header: COLUMN_STATUS,
      status: true,
      cell: (row) => (
        <StatusBadge
          system="evidence_pack_status"
          value={row.status}
          size="sm"
        />
      ),
    },
  ];
}
