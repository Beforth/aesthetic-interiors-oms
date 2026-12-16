import React, { useEffect, useMemo, useState } from 'react';
import { Drawer } from '../ui/Drawer';
import { EmptyState } from '../ui/EmptyState';
import { Spinner } from '../ui/Spinner';
import { useChartIn } from '../ui/charts';
import { reportService } from '../../services/reportService';
import { cn } from '../../lib/utils';
import { formatDate } from '../../utils/formatters';
import { formatRupees } from '../../utils/money';
import MoneyBars from './MoneyBars';

/*
 * Budget vs collection for one project, opened from a row of the Reports table:
 * how much of the contract is in, what each instalment still owes, and where this project's money went.
 */

const num = (value) => Number(value) || 0;
const owed = (item) => Math.max(0, num(item.amount) - num(item.paidAmount));
const STATUS = { paid: 'Paid', overdue: 'Overdue', partially_paid: 'Part paid', pending: 'Not due yet' };

function Section({ title, hint, children }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Figure({ swatch, label, value }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={cn('size-2.5 shrink-0 rounded-full', swatch)} />
        {label}
      </div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">{formatRupees(value)}</div>
    </div>
  );
}

function Collected({ contract, collected, overdue, upcoming }) {
  const total = Math.max(contract, collected + overdue + upcoming) || 1;
  const parts = [
    { key: 'in', value: collected, className: 'bg-primary' },
    { key: 'late', value: overdue, className: 'bg-destructive' },
  ].filter((part) => part.value > 0);
  return (
    <section className="rounded-xl border border-border bg-primary/5 p-4">
      <div className="text-3xl font-semibold tracking-tight text-foreground">
        {Math.round((collected / total) * 100)}% <span className="text-base font-medium text-muted-foreground">collected</span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {formatRupees(collected)} of {formatRupees(contract)}
      </p>
      <div className="mt-3 flex h-2.5 w-3/4 gap-0.5 overflow-hidden rounded-full bg-secondary">
        {parts.map((part) => (
          <span key={part.key} className={cn('rounded-full', part.className)} style={{ width: `${(part.value / total) * 100}%` }} />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Figure swatch="bg-primary" label="Collected" value={collected} />
        <Figure swatch="bg-destructive" label="Overdue" value={overdue} />
        <Figure swatch="border border-border bg-secondary" label="Not due yet" value={upcoming} />
      </div>
    </section>
  );
}

function Instalments({ rows }) {
  const [ref, on] = useChartIn();
  return (
    <ol ref={ref} className="space-y-4">
      {rows.map((row, i) => {
        const left = owed(row);
        const share = num(row.amount) ? Math.min(100, (num(row.paidAmount) / num(row.amount)) * 100) : 0;
        return (
          <li key={row.id || i}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate font-medium text-foreground">{row.title || `Instalment ${i + 1}`}</span>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatRupees(row.amount)}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-3/4 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out" style={{ width: on ? `${share}%` : 0 }} />
            </div>
            <div className="mt-1 flex justify-between gap-3 text-[11px] text-muted-foreground">
              <span className={cn(row.status === 'overdue' && 'font-semibold text-destructive')}>
                {STATUS[row.status] || 'Not due yet'}
                {row.dueDate && ` · due ${formatDate(row.dueDate)}`}
              </span>
              <span className="tabular-nums">{left > 0 ? `${formatRupees(left)} left` : 'Nothing left'}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** What was paid out for this project. Salaries and advances belong to the company, so they are not here. */
function ProjectSpending({ projectId }) {
  const [state, setState] = useState({});
  useEffect(() => {
    let alive = true;
    setState({});
    reportService
      .getSales({ project: projectId })
      .then((data) => alive && setState({ data }))
      .catch((cause) => alive && setState({ error: cause?.message || 'Unable to load the spending.' }));
    return () => {
      alive = false;
    };
  }, [projectId]);

  if (state.error) return <p className="text-xs text-destructive">{state.error}</p>;
  if (!state.data) return <div className="grid h-24 place-items-center"><Spinner /></div>;
  return (
    <>
      <div className="-mx-2"><MoneyBars rows={state.data.spending} wastage={state.data.wastage} /></div>
      <div className="mt-3 flex justify-between border-t border-border pt-3 text-[13px] font-semibold text-foreground">
        <span>Total spent</span>
        <span className="tabular-nums">{formatRupees(state.data.spent)}</span>
      </div>
    </>
  );
}

export function CollectionChartsDrawer({ record, onClose }) {
  const installments = useMemo(
    () => (Array.isArray(record?.installments) ? [...record.installments].sort((a, b) => num(a.order) - num(b.order)) : []),
    [record]
  );

  const totals = useMemo(() => {
    const collected = num(record?.totalPaid);
    const contract = num(record?.totalCost) || installments.reduce((sum, row) => sum + num(row.amount), 0);
    const overdue = installments.filter((row) => row.status === 'overdue').reduce((sum, row) => sum + owed(row), 0);
    const pending = num(record?.totalPending) || Math.max(0, contract - collected);
    return { contract, collected, overdue, upcoming: Math.max(0, pending - overdue) };
  }, [record, installments]);

  return (
    <Drawer
      isOpen={Boolean(record)}
      onClose={onClose}
      title={record?.projectName || 'Project'}
      subtitle={record ? `${record.clientName || '—'} · Budget vs collection` : ''}
      placement="right"
      size="lg"
    >
      {record && (
        <div className="space-y-4 py-1">
          <Collected {...totals} />
          <Section title="Instalments" hint="The blue part is what the client has paid">
            {installments.length === 0 ? (
              <EmptyState icon="folder" title="No instalments" description="This project has no payment schedule yet." />
            ) : (
              <Instalments rows={installments} />
            )}
          </Section>
          <Section title="Where the money went" hint="Paid out for this project. Open a line to see who received it.">
            <ProjectSpending projectId={record.projectId} />
          </Section>
        </div>
      )}
    </Drawer>
  );
}

export default CollectionChartsDrawer;
