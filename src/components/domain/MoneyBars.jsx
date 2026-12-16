import React, { useState } from 'react';
import { ChevronDownIcon } from '../ui/icons';
import { useChartIn } from '../ui/charts';
import { cn } from '../../lib/utils';
import { formatRupees } from '../../utils/money';

/**
 * "Where the money went": one line per category, largest first, with its amount and a bar drawn against the largest.
 * A line with `payees` opens to show who received the money.
 * `wastage` is shown under the list and never counted in it: wasted material was already paid for.
 * @param {{ wastage?: {amount: number, count: number, withoutCost: number}, rows: Array<{category: string, amount: number, payees?: Array<{name: string, amount: number}>, count?: number}> }} props
 */
export function MoneyBars({ rows, wastage }) {
  const [ref, on] = useChartIn();
  const [open, setOpen] = useState(null);
  const max = Math.max(...rows.map((row) => row.amount), 1);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <div ref={ref}>
      <ul className="space-y-1">
        {rows.map((row) => {
          const canOpen = row.payees?.length > 0;
          const isOpen = canOpen && open === row.category;
          const share = total ? Math.round((row.amount / total) * 100) : 0;
          return (
            <li key={row.category}>
              <button
                type="button"
                disabled={!canOpen}
                aria-expanded={canOpen ? isOpen : undefined}
                onClick={() => setOpen(isOpen ? null : row.category)}
                className={cn('w-full rounded-lg px-2 py-2 text-left', canOpen && 'cursor-pointer transition-colors hover:bg-muted/60')}
              >
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className={cn('flex min-w-0 items-center gap-1', row.amount ? 'text-foreground' : 'text-muted-foreground')}>
                    <span className="truncate">{row.category}</span>
                    {canOpen && <ChevronDownIcon className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {row.amount > 0 && <span className="mr-2 text-[11px] text-muted-foreground">{share < 1 ? '<1' : share}%</span>}
                    <span className={row.amount ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{formatRupees(row.amount)}</span>
                  </span>
                </span>
                <span className="mt-1.5 block h-1.5 w-3/4 overflow-hidden rounded-full bg-secondary">
                  <span
                    className="block h-full rounded-full bg-primary transition-[width] duration-700 ease-out"
                    style={{ width: on ? `${(row.amount / max) * 100}%` : 0, minWidth: row.amount ? 4 : 0 }}
                  />
                </span>
              </button>
              {isOpen && (
                <ul className="mx-2 mb-2 mt-1 space-y-1.5 border-l-2 border-primary/20 pl-3">
                  {row.payees.map((payee) => (
                    <li key={payee.name} className="flex justify-between gap-3 text-xs text-muted-foreground">
                      <span className="truncate">{payee.name}</span>
                      <span className="shrink-0 tabular-nums text-foreground">{formatRupees(payee.amount)}</span>
                    </li>
                  ))}
                  {row.count > row.payees.length && (
                    <li className="text-[11px] text-muted-foreground">and {row.count - row.payees.length} more</li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {wastage && (
        <div className="mx-2 mt-3 border-t border-border pt-3">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="text-foreground">Material wasted</span>
            <span className={cn('tabular-nums', wastage.amount ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{formatRupees(wastage.amount)}</span>
          </div>
          <div className="mt-1.5 h-1.5 w-3/4 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-destructive transition-[width] duration-700 ease-out"
              style={{ width: on ? `${Math.min(100, (wastage.amount / max) * 100)}%` : 0, minWidth: wastage.amount ? 4 : 0 }}
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {wastage.count === 0
              ? 'No wastage recorded'
              : `${wastage.count} record${wastage.count === 1 ? '' : 's'}${wastage.withoutCost ? `, ${wastage.withoutCost} without a cost` : ''}. Already part of the payments above.`}
          </p>
        </div>
      )}
    </div>
  );
}

export default MoneyBars;
