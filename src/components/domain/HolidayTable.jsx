import React from 'react';
import Pagination from '../ui/Pagination';
import Table from '../ui/Table';
import { Badge } from '../ui/badge';
import { TrashIcon } from '../ui/icons';
import { usePagination } from '../../hooks/usePagination';
import { cn } from '../../lib/utils';
import { formatDate } from '../../utils/formatters';

const TYPES = {
  weekly_off: ['Weekly Off', 'bg-secondary text-secondary-foreground'],
  national: ['National', 'bg-primary/10 text-primary'],
};

/**
 * One list of days in the holiday editor.
 *
 * @param {Object} props
 * @param {string} props.title
 * @param {Array<Object>} props.rows - already sorted by date
 * @param {React.ReactNode} [props.actions] - buttons shown beside the title
 * @param {string} props.emptyText
 * @param {boolean} [props.showType]
 * @param {function(string): void} props.onRemove - takes the id of a row
 */
export default function HolidayTable({ title, rows, actions, emptyText, showType = false, onRemove }) {
  const pager = usePagination(rows);
  const removeButton = (item) => (
    <button
      type="button"
      onClick={() => onRemove(item.id)}
      className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
      title="Remove"
      data-tooltip="Remove"
      aria-label={`Remove ${item.name}`}
    >
      <TrashIcon className="size-3.5" />
    </button>
  );
  const typeChip = (item) => {
    const [typeLabel, typeClass] = TYPES[item.type] || ['Company', 'bg-muted text-muted-foreground'];
    return <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider', typeClass)}>{typeLabel}</span>;
  };
  // phone list: the holiday's name is the line, the rest opens on a tap
  const phoneColumns = [
    { key: 'name', header: 'Holiday' },
    { key: 'date', header: 'Date', render: (item) => formatDate(item.date) },
    { key: 'dayOfWeek', header: 'Day', render: (item) => item.dayOfWeek || '—' },
    ...(showType ? [{ key: 'type', header: 'Type', render: typeChip }] : []),
    { key: 'actions', header: 'Action', render: removeButton },
  ];


  return (
    <div className="bg-card border border-border rounded-xl shadow-2xs overflow-hidden">
      <div className="p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-2 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-foreground">{title}</span>
          <Badge variant="outline" className="px-2 py-0.5 text-xs font-mono font-bold">
            {rows.length}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>

      {rows.length === 0 ? (
        <p className="p-8 text-center text-xs text-muted-foreground">{emptyText}</p>
      ) : (
        <>
          {/* phones: the shared compact list (tap a holiday for its date and type) */}
          <Table className="md:hidden" variant="clean" columns={phoneColumns} data={pager.paginatedItems} pagination={false} />
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Day</th>
                  <th className="py-2.5 px-4">Holiday</th>
                  {showType && <th className="py-2.5 px-4">Type</th>}
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {pager.paginatedItems.map((item) => {
                  const [typeLabel, typeClass] = TYPES[item.type] || ['Company', 'bg-muted text-muted-foreground'];
                  return (
                    <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-4 font-mono font-medium text-foreground whitespace-nowrap">
                        {formatDate(item.date)}
                      </td>
                      <td className="py-2.5 px-4 text-muted-foreground whitespace-nowrap">{item.dayOfWeek || '—'}</td>
                      <td className="py-2.5 px-4 font-semibold text-foreground">{item.name}</td>
                      {showType && (
                        <td className="py-2.5 px-4">
                          <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider', typeClass)}>
                            {typeLabel}
                          </span>
                        </td>
                      )}
                      <td className="py-2.5 px-4 text-right">
                        {removeButton(item)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-border">
            <Pagination {...pager.pagination} />
          </div>
        </>
      )}
    </div>
  );
}
