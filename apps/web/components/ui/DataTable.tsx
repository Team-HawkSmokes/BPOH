import type { ReactNode } from 'react'

export type DataTableColumn<T> = {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  /** Visually hidden header text for action columns. */
  srOnlyHeader?: boolean
}

type DataTableProps<T> = {
  columns: Array<DataTableColumn<T>>
  rows: T[]
  rowKey: (row: T) => string
  /** Describes the table for screen readers (rendered visually hidden). */
  caption: string
  /** Shown instead of the table when there are no rows. */
  emptyState?: ReactNode
}

/** Data table in a horizontal scroll container (export: .table-wrap table). */
export function DataTable<T>({ columns, rows, rowKey, caption, emptyState }: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) return <>{emptyState}</>
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={caption}>
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.srOnlyHeader ? <span className="sr-only">{c.header}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.key}>{c.cell(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
