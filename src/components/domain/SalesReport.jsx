import React, { useEffect, useMemo, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { Select } from '../ui/Select';
import Spinner from '../ui/Spinner';
import StarRating from '../ui/StarRating';
import Table from '../ui/Table';
import Tabs from '../ui/Tabs';
import { useChartIn } from '../ui/charts';
import { useAuth } from '../../context/AuthContext';
import { usePagination } from '../../hooks/usePagination';
import { reportService } from '../../services/reportService';
import { cn } from '../../lib/utils';
import { formatRupees, formatRupeesShort } from '../../utils/money';
import { formatDate } from '../../utils/formatters';
import MoneyBars from './MoneyBars';

const pad = (n) => String(n).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parse = (text) => {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** This month and the five before it day by day, then longer periods month by month. */
function periods() {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return {
      value: iso(first).slice(0, 7),
      label: first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      from: iso(first),
      to: iso(last),
    };
  });
  return [
    ...months,
    { value: 'half', label: 'Last 6 months', from: months[5].from, to: months[0].to, byMonth: true },
    { value: 'all', label: 'All time', byMonth: true },
  ];
}

/** One bar for every day (or month) of the period, the empty ones included, so gaps are visible. */
function toBars(rows, period) {
  const amounts = new Map();
  rows.forEach(({ date, amount }) => {
    const key = period.byMonth ? date.slice(0, 7) : date;
    amounts.set(key, (amounts.get(key) || 0) + amount);
  });
  if (period.byMonth) {
    const start = period.from || rows[0]?.date;
    const end = period.to || rows[rows.length - 1]?.date;
    if (!start) return [];
    const bars = [];
    for (let d = new Date(parse(start).getFullYear(), parse(start).getMonth(), 1); d <= parse(end); d.setMonth(d.getMonth() + 1)) {
      bars.push({
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        title: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
        amount: amounts.get(iso(d).slice(0, 7)) || 0,
      });
    }
    return bars;
  }
  const last = parse(period.to).getDate();
  return Array.from({ length: last }, (_, i) => {
    const key = `${period.value}-${pad(i + 1)}`;
    return {
      label: String(i + 1),
      title: parse(key).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
      amount: amounts.get(key) || 0,
    };
  });
}

/** A round number at or above `max`, for the top of the axis. */
function niceTop(max) {
  if (max <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((step) => step * unit).find((value) => value >= max);
}

function DayBars({ bars, what }) {
  const [ref, on] = useChartIn();
  const [active, setActive] = useState(null);
  const top = niceTop(Math.max(...bars.map((bar) => bar.amount), 0));
  const shown = active === null ? null : bars[active];
  // every label when there is room, else the 1st, 5th, 10th...
  const showLabel = (i) => bars.length <= 12 || i === 0 || (i + 1) % 5 === 0;

  return (
    <div ref={ref} className="flex gap-2" onMouseLeave={() => setActive(null)}>
      <div className="relative h-48 w-11 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground" aria-hidden="true">
        {[1, 0.5, 0].map((part) => (
          <span key={part} className="absolute right-0 translate-y-1/2" style={{ bottom: `${part * 100}%` }}>
            {formatRupeesShort(top * part)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-48 border-b border-border">
          {[1, 0.5].map((part) => (
            <span key={part} className="absolute inset-x-0 border-t border-border/60" style={{ bottom: `${part * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {bars.map((bar, i) => (
              <button
                key={bar.title}
                type="button"
                aria-label={`${bar.title}: ${formatRupees(bar.amount)} ${what}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                onBlur={() => setActive(null)}
                className={cn('flex h-full min-w-0 flex-1 items-end justify-center rounded-t focus:outline-none', active === i && 'bg-primary/5')}
              >
                <span
                  className={cn('w-full max-w-6 rounded-t bg-primary transition-[height,opacity] duration-500 ease-out', active !== null && active !== i && 'opacity-40')}
                  style={{ height: on ? `${(bar.amount / top) * 100}%` : 0, minHeight: bar.amount ? 3 : 0 }}
                />
              </button>
            ))}
          </div>
          {shown && (
            <div
              className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-lg"
              style={active < bars.length / 2 ? { left: `${((active + 1) / bars.length) * 100}%` } : { right: `${(1 - active / bars.length) * 100}%` }}
            >
              <div className="font-semibold tabular-nums text-foreground">{formatRupees(shown.amount)}</div>
              <div className="text-[11px] text-muted-foreground">{shown.title}</div>
            </div>
          )}
        </div>
        <div className="mt-1 flex gap-0.5 text-[10px] tabular-nums text-muted-foreground" aria-hidden="true">
          {bars.map((bar, i) => (
            <span key={bar.title} className="min-w-0 flex-1 whitespace-nowrap text-center">
              {showLabel(i) ? bar.label : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Panel({ title, hint, action, children, className }) {
  return (
    <section className={cn('rounded-xl border border-border bg-card p-4', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3.5 last:odd:max-xl:col-span-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tracking-tight text-foreground">{value}</div>
      {note && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{note}</div>}
    </div>
  );
}

/**
 * Reports > Sales: money received day by day, where the money went and the best rated agencies.
 * @param {{ exportRef: React.MutableRefObject<null | (() => null | {filename: string, headers: string[], rows: any[][]})> }} props
 *   `exportRef` is filled with what the page's "Export CSV" button saves.
 */
export function SalesReport({ exportRef }) {
  const seesProfit = useAuth().hasPermission('reports.profitLoss');
  const options = useMemo(periods, []);
  const [periodId, setPeriodId] = useState(options[0].value);
  const period = options.find((option) => option.value === periodId);
  const [flow, setFlow] = useState('received');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    reportService
      .getSales({ from: period.from, to: period.to })
      .then((result) => alive && setData(result))
      .catch((cause) => alive && setError(cause?.message || 'Unable to load this report.'));
    return () => {
      alive = false;
    };
  }, [period, attempt]);

  exportRef.current = () =>
    data && {
      filename: `sales-${periodId}.csv`,
      headers: ['Type', 'Date', 'Project / category', 'Client / paid to', 'Detail', 'Amount'],
      rows: [
        ...data.receipts.map((row) => ['Received', row.date, row.project, row.client, row.title, row.amount]),
        ...data.spending.filter((row) => row.amount).map((row) => ['Spent', '', row.category, '', 'Total', row.amount]),
      ],
    };

  const receiptsPager = usePagination(data?.receipts || []);
  const bars = useMemo(
    () => (data ? toBars(flow === 'received' ? data.receivedByDay : data.spentByDay, period) : []),
    [data, flow, period]
  );
  const best = data?.receivedByDay.reduce((top, day) => (!top || day.amount > top.amount ? day : top), null);
  const undated = data && period.from ? data.undated.received + data.undated.spent : 0;

  let body;
  if (error) {
    body = (
      <Alert type="danger" title="Unable to load report" action={<Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>}>
        {error}
      </Alert>
    );
  } else if (!data) {
    body = <div className="grid min-h-60 place-items-center"><Spinner size="lg" /></div>;
  } else {
    body = (
      <>
        <div className={cn('grid grid-cols-2 gap-3', seesProfit ? 'xl:grid-cols-4' : 'xl:grid-cols-3')}>
          <Tile label="Revenue received" value={formatRupees(data.received)} note={`${data.receipts.length} payment${data.receipts.length === 1 ? '' : 's'}`} />
          <Tile label="Money spent" value={formatRupees(data.spent)} note={data.spending[0]?.amount ? `Most on ${data.spending[0].category.toLowerCase()}` : 'Nothing paid out'} />
          {seesProfit && (
            <Tile label="Left after spending" value={formatRupees(data.received - data.spent).replace('₹-', '−₹')} note="Received minus spent" />
          )}
          <Tile label="Best day" value={best ? formatRupees(best.amount) : '—'} note={best ? formatDate(best.date) : 'No payments received'} />
        </div>

        {undated > 0 && (
          <p className="text-xs text-muted-foreground">
            {formatRupees(undated)} was saved without a payment date, so it only shows under All time.
          </p>
        )}

        <Panel
          title={`${flow === 'received' ? 'Revenue' : 'Spending'} ${period.byMonth ? 'month by month' : 'day by day'}`}
          hint={flow === 'received' ? 'Client payments on the day they were received' : 'Payments out on the day they were made'}
          action={
            <Tabs
              tabs={[{ id: 'received', label: 'Revenue' }, { id: 'spent', label: 'Spending' }]}
              activeTab={flow}
              onChange={setFlow}
            />
          }
        >
          {bars.some((bar) => bar.amount) ? (
            <DayBars bars={bars} what={flow} />
          ) : (
            <EmptyState icon="wallet" title={flow === 'received' ? 'No payments received' : 'Nothing spent'} description={`Nothing was recorded for ${period.label}.`} />
          )}
        </Panel>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <Panel title="Where the money went" hint="Paid out in this period. Open a line to see who received it.">
            <div className="-mx-2">
              <MoneyBars rows={data.spending} wastage={data.wastage} />
            </div>
          </Panel>

          <Panel title="Best agencies" hint="By star rating, then stages finished">
            {data.agencies.length === 0 ? (
              <EmptyState icon="users" title="No ratings yet" description="Rate an agency on the Agencies page." />
            ) : (
              <ol className="divide-y divide-border">
                {data.agencies.slice(0, 8).map((agency, i) => (
                  <li key={agency.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold', i < 3 ? 'surface-brand text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-foreground">{agency.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {[agency.trade, agency.stagesTotal ? `${agency.stagesDone} of ${agency.stagesTotal} stages done` : 'No stages yet'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <StarRating value={agency.rating} readOnly size="xs" className="shrink-0" />
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        {data.receipts.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Payments received</h3>
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <Table
                variant="clean"
                keyField="key"
                data={receiptsPager.paginatedItems.map((row, i) => ({ ...row, key: i }))}
                pagination={receiptsPager.pagination}
                columns={[
                  { key: 'project', header: 'Project', cellClassName: 'font-medium text-foreground' },
                  { key: 'client', header: 'Client' },
                  { key: 'title', header: 'Instalment' },
                  { key: 'date', header: 'Received on', render: (row) => (row.date ? formatDate(row.date) : 'No date') },
                  { key: 'mode', header: 'Mode', render: (row) => row.mode || '—' },
                  { key: 'amount', header: 'Amount', align: 'right', cellClassName: 'font-semibold text-foreground tabular-nums', render: (row) => formatRupees(row.amount) },
                ]}
              />
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="w-full sm:w-52">
        <Select aria-label="Period" value={periodId} onChange={(event) => setPeriodId(event.target.value)} options={options.map(({ value, label }) => ({ value, label }))} className="h-9 text-xs" />
      </div>
      {body}
    </div>
  );
}

export default SalesReport;
