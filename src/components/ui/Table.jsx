import React from 'react';
import EmptyState from './EmptyState';
import Skeleton from './Skeleton';
import Pagination from './Pagination';
import { cn } from '../../lib/utils';
import { ChevronRightIcon } from './icons';
import { usePagedRows } from '../../hooks/usePagedRows';

/**
 * Renders a table cell using the column's render function or raw property value.
 * Supports row-first signature (render(row, val, rIdx)) as well as val-first fallback,
 * ensuring no unhandled TypeError can crash the table.
 */
function renderTableCell(col, row, rIdx) {
  if (!col.render) {
    const val = col.key ? row?.[col.key] : undefined;
    return val !== undefined && val !== null ? val : '—';
  }
  if (typeof col.render !== 'function') {
    return col.render;
  }
  const cellVal = col.key ? row?.[col.key] : undefined;
  try {
    // 1. Standard BefUI signature: render(row, cellVal, rIdx)
    return col.render(row, cellVal, rIdx);
  } catch (err1) {
    try {
      // 2. Alternative signature: render(cellVal, row, rIdx)
      return col.render(cellVal, row, rIdx);
    } catch (err2) {
      console.error('Table cell render error for col:', col.key, err2);
      return cellVal !== undefined && cellVal !== null ? cellVal : '—';
    }
  }
}

// more detail lines than this, and a record opens on its own page (when the page has one) instead of below its line
const INLINE_DETAIL_LIMIT = 6;
const isActionCol = (col) => col.key === 'actions' || /^actions?$/i.test(String(col.header || ''));
// a running number ("Sr No", "#") says nothing on its own, so a phone line is never titled by it
const isSerialCol = (col) => /^(sr\.?\s*no\.?|s\.?\s*no\.?|#|no\.?|serial( no\.?)?)$/i.test(String(col.header || '').trim()) || /^(sr|srno|serial|index)$/i.test(String(col.key || ''));
const isStatusCol = (col) => /status/i.test(String(col.key || '')) || /^status$/i.test(String(col.header || ''));

function MobileRows({ rows, columns, keyField, onRowClick, isClean }) {
  const [openKey, setOpenKey] = React.useState(null);
  const [first, ...rest] = columns.filter((col) => !isActionCol(col) && !isSerialCol(col));
  const status = rest.find(isStatusCol);
  const details = rest.filter((col) => col !== status);
  const actions = columns.filter(isActionCol);
  const bigRecord = details.length > INLINE_DETAIL_LIMIT && Boolean(onRowClick);

  return (
    <ul className={cn('divide-y divide-border overflow-hidden', isClean ? 'rounded-xl border border-border bg-card' : '')}>
      {rows.map((row, rIdx) => {
        const key = row[keyField] ?? rIdx;
        const open = openKey === key;
        const tap = () => (bigRecord ? onRowClick(row) : setOpenKey(open ? null : key));
        return (
          <li key={key} className={cn(open && 'bg-muted/30')}>
            {/* a div, not a button: cells may hold their own buttons and links */}
            <div
              role="button"
              tabIndex={0}
              onClick={tap}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  tap();
                }
              }}
              aria-expanded={bigRecord ? undefined : open}
              className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-muted/60"
            >
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-foreground [&_*]:truncate">
                {first ? renderTableCell(first, row, rIdx) : null}
              </span>
              {status && <span className="shrink-0 text-xs">{renderTableCell(status, row, rIdx)}</span>}
              <ChevronRightIcon
                aria-hidden="true"
                className={cn('size-4 shrink-0 text-muted-foreground transition-transform', bigRecord ? '' : open ? 'rotate-90' : '')}
              />
            </div>
            {open && !bigRecord && (
              <div className="px-3.5 pb-3">
                {details.length > 0 && (
                  <dl className="divide-y divide-border/60 rounded-lg bg-muted/40 px-3">
                    {details.map((col, cIdx) => (
                      <div key={col.key || cIdx} className="flex min-h-10 items-center justify-between gap-3 py-2 text-[14px]">
                        <dt className="shrink-0 text-[13px] text-muted-foreground">{typeof col.header === 'string' ? col.header : ''}</dt>
                        <dd className="min-w-0 text-right font-medium text-foreground [&>*]:ml-auto">{renderTableCell(col, row, rIdx)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {(actions.length > 0 || onRowClick) && (
                  // every page's buttons get one shape here: the same height, outline and corners, side by side
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3 [&>div]:contents [&_a]:min-h-11 [&_button]:inline-flex [&_button]:h-11 [&_button]:min-w-11 [&_button]:items-center [&_button]:justify-center [&_button]:gap-1.5 [&_button]:rounded-lg [&_button]:border [&_button]:border-border [&_button]:px-3 [&_button]:text-sm [&_button]:font-medium [&_button_svg]:size-[18px]">
                    {actions.map((col, cIdx) => (
                      <React.Fragment key={col.key || cIdx}>{renderTableCell(col, row, rIdx)}</React.Fragment>
                    ))}
                    {onRowClick && (
                      <button
                        type="button"
                        onClick={() => onRowClick(row)}
                        className="cursor-pointer bg-card text-primary"
                      >
                        Open
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * BefUI Table component conforming to https://befui.vercel.app/
 *
 * variant="default" — bordered card with a header band and row dividers.
 * variant="clean"   — open table with one muted header band, horizontal-only
 *                     row dividers and no outer box/shadow (reference style).
 */
export function Table({
  columns = [],
  data = [],
  keyField = 'id',
  onRowClick,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'There are no entries to display at this moment.',
  pagination,
  variant = 'default',
  className = '',
}) {
  const isClean = variant === 'clean';
  // A page that pages on the server passes `pagination`. Otherwise long lists are paged here, 10 rows at a time,
  // so no table grows into an endless scroll. `pagination={false}` turns it off (an import preview, for example).
  const local = usePagedRows(data);
  const autoPaged = pagination === undefined && local.needed;
  const rows = autoPaged ? local.pageRows : data;
  const footer = autoPaged ? local.pagination : pagination || null;

  return (
    <div
      className={cn(
        'w-full',
        isClean
          ? 'text-card-foreground'
          : 'rounded-xl border border-border overflow-hidden bg-card text-card-foreground soft-card',
        className
      )}
    >
      {/* Phones: a compact list, one line per record (its name, and its status if it has one). A tap opens the
          details right below the line and a second tap closes them. A record with a lot to show opens on its own
          page instead, when the page offers one (onRowClick). */}
      <div className="md:hidden">
        {loading ? (
          <div className="space-y-2 p-1">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <div className="py-8">
            <EmptyState title={emptyTitle} description={emptyDescription} variant={isClean ? 'bare' : 'default'} />
          </div>
        ) : (
          <MobileRows rows={rows} columns={columns} keyField={keyField} onRowClick={onRowClick} isClean={isClean} />
        )}
      </div>

      <div className="relative hidden w-full overflow-x-auto md:block">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead
            className={cn(
              'sticky top-0 z-10',
              isClean
                ? 'bg-muted/40 border-b border-border'
                : 'bg-muted/95 backdrop-blur-xs border-b border-border/80'
            )}
          >
            <tr>
              {columns.map((col, idx) => (
                <th
                  key={col.key || idx}
                  style={{ width: col.width }}
                  className={`h-9 whitespace-nowrap px-4 text-left align-middle text-[11px] font-medium uppercase tracking-wider text-muted-foreground select-none
                    ${col.align === 'center' ? 'text-center' : col.align === 'right' ? 'text-right' : 'text-left'}
                    ${col.className || ''}
                  `}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={cn(isClean ? 'divide-y divide-border/70' : 'divide-y divide-border/60')}>
            {loading ? (
              Array.from({ length: 4 }).map((_, rIdx) => (
                <tr key={`skel-${rIdx}`} className={isClean ? '' : 'border-b border-border/60'}>
                  {columns.map((_, cIdx) => (
                    <td key={`skel-c-${cIdx}`} className="px-4 py-3">
                      <Skeleton className="h-4 w-3/4 rounded-md" />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10">
                  <EmptyState
                    title={emptyTitle}
                    description={emptyDescription}
                    variant={isClean ? 'bare' : 'default'}
                  />
                </td>
              </tr>
            ) : (
              rows.map((row, rIdx) => (
                <tr
                  key={row[keyField] || rIdx}
                  onClick={() => onRowClick?.(row)}
                  className={cn(
                    'transition-colors',
                    isClean ? 'hover:bg-muted/60' : 'border-b border-border/60 hover:bg-muted/70',
                    onRowClick ? 'cursor-pointer' : ''
                  )}
                >
                  {columns.map((col, cIdx) => (
                    <td
                      key={col.key || cIdx}
                      className={`px-4 py-3 align-middle text-[13px] ${
                        col.align === 'center' ? 'text-center' : col.align === 'right' ? 'text-right' : 'text-left'
                      } ${col.cellClassName || ''}`}
                    >
                      {renderTableCell(col, row, rIdx)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {footer && !loading && data.length > 0 && (
        <div className={cn(isClean ? 'p-3' : 'border-t border-border/70 p-3 bg-muted/10')}>
          <Pagination {...footer} />
        </div>
      )}
    </div>
  );
}

export default Table;
