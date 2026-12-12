import { UI_LABELS } from "@/constants/ui-labels";
import type { BaseTableProps } from "@/types/base-components";

export function BaseTable<Row>({
  caption,
  rows,
  columns,
  getRowKey,
  emptyMessage = UI_LABELS.emptyTable,
}: BaseTableProps<Row>) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line bg-surface-muted/80">
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className="px-4 py-3 text-xs font-semibold tracking-wider text-muted uppercase"
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-4 py-8 text-center text-sm text-muted"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={getRowKey(row)}
                className="transition-colors hover:bg-surface-muted/50"
              >
                {columns.map((column) => (
                  <td key={column.id} className="px-4 py-3 text-ink">
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
