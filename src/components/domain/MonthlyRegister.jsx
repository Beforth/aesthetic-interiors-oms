import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Input from '../ui/Input';
import { Select } from '../ui/Select';
import Spinner from '../ui/Spinner';
import { PrinterIcon } from '../ui/icons';
import { useAuth } from '../../context/AuthContext';
import { reportService } from '../../services/reportService';
import { cn } from '../../lib/utils';

/** 95 -> "1:35" */
const hours = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
const orBlank = (minutes) => (minutes ? hours(minutes) : '');

// what stands in the Check in line of a day without times
const MARK = {
  absent: { text: 'A', className: 'font-semibold text-destructive' },
  leave: { text: 'L', className: 'font-semibold text-primary' },
  holiday: { text: 'H', className: 'text-muted-foreground' },
};

const LINES = [
  { key: 'checkIn', label: 'Check in', value: (day) => day.checkIn || '' },
  { key: 'checkOut', label: 'Check out', value: (day) => day.checkOut || '' },
  { key: 'worked', label: 'Hours', value: (day) => (day.worked === null ? '' : hours(day.worked)), className: 'font-semibold' },
  { key: 'late', label: 'Late', value: (day) => orBlank(day.late), className: 'text-warning' },
  { key: 'grace', label: 'Grace used', value: (day) => orBlank(day.grace), className: 'text-muted-foreground' },
  { key: 'early', label: 'Left early', value: (day) => orBlank(day.early), className: 'text-warning' },
  { key: 'overtime', label: 'Overtime', value: (day) => orBlank(day.overtime), className: 'text-success' },
  { key: 'short', label: 'Short hours', value: (day) => orBlank(day.short), className: 'text-destructive' },
];

const weekday = (date, style) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: style });
};

function PersonHeading({ row }) {
  const t = row.totals;
  const extras = [
    ['Late', t.lateDays ? `${t.lateDays} day${t.lateDays === 1 ? '' : 's'} (${hours(t.late)})` : '0'],
    ['Grace used', hours(t.grace)],
    ['Left early', hours(t.early)],
    ['Overtime', hours(t.overtime)],
    ['Short', hours(t.short)],
    ['Half day', t.halfDay],
    ['Not marked', t.notMarked],
  ];
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
      <div>
        <div className="text-[13px]">
          <span className="font-semibold text-foreground">{row.name}</span>
          <span className="ml-3 text-muted-foreground">Employee code: {row.employeeCode || '—'}</span>
        </div>
        <div className="text-[11px] text-muted-foreground">
          {[row.department, row.shift, `${row.graceMinutes} min grace`].filter(Boolean).join(' · ')}
        </div>
      </div>
      <div className="text-xs text-muted-foreground sm:ml-auto sm:text-right">
        <div className="font-medium tabular-nums text-foreground">
          {hours(t.worked)} h · Present {t.present} · Absent {t.absent} · Leave {t.leave}
        </div>
        <div className="text-[11px] tabular-nums">{extras.map(([label, value]) => `${label} ${value}`).join(' · ')}</div>
      </div>
    </div>
  );
}

function PersonTable({ row, onPickDay, print }) {
  return (
    <div className={cn('border border-border bg-card', !print && 'overflow-x-auto rounded-lg')}>
      <table className={cn('w-full border-collapse text-center tabular-nums text-foreground', print ? 'table-fixed text-[7.5px]' : 'text-[11px]')}>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={cn('border-r border-border bg-card', print ? 'w-14' : 'sticky left-0 z-10 min-w-24')}>
              <span className="sr-only">Date</span>
            </th>
            {row.days.map((day) => {
              const number = Number(day.date.slice(8));
              const face = (
                <>
                  <span className="block font-semibold">{number}</span>
                  <span className={cn('block font-normal text-muted-foreground', print ? '!text-[6.5px]' : 'text-[9px]')}>{weekday(day.date, 'narrow')}</span>
                </>
              );
              return (
                <th key={day.date} scope="col" className={cn('p-0', day.off && 'bg-muted/60')}>
                  {onPickDay && day.canEdit ? (
                    <button
                      type="button"
                      onClick={() => onPickDay(row, day)}
                      aria-label={`Change ${row.name}, ${weekday(day.date, 'long')} ${number}`}
                      className="w-full min-w-10 cursor-pointer py-1.5 hover:bg-primary/10 focus-visible:bg-primary/10"
                    >
                      {face}
                    </button>
                  ) : (
                    <span className={cn('block', print ? 'py-0.5' : 'min-w-10 py-1.5')}>{face}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {LINES.map((line) => (
            <tr key={line.key} className="border-b border-border/70 last:border-b-0">
              <th
                scope="row"
                className={cn(
                  'whitespace-nowrap border-r border-border bg-card text-right font-normal',
                  print ? 'px-1 py-[3px]' : 'sticky left-0 z-10 px-2.5 py-2 text-xs'
                )}
              >
                {line.label}
              </th>
              {row.days.map((day) => {
                const mark = line.key === 'checkIn' && !day.checkIn ? MARK[day.status] : null;
                const canPick = onPickDay && day.canEdit;
                return (
                  <td
                    key={day.date}
                    onClick={canPick ? () => onPickDay(row, day) : undefined}
                    title={mark ? day.status : undefined}
                    className={cn(
                      'whitespace-nowrap',
                      print ? 'py-[3px]' : 'px-1 py-2',
                      day.off && 'bg-muted/60',
                      canPick && 'cursor-pointer hover:bg-primary/10',
                      mark ? mark.className : line.className
                    )}
                  >
                    {mark ? mark.text : line.value(day)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The A4 landscape copy. It lives outside the app while printing, so every page prints and nothing is cut off. */
function PrintCopy({ rows, perPage, title }) {
  const pages = [];
  for (let i = 0; i < rows.length; i += perPage) pages.push(rows.slice(i, i + perPage));
  return createPortal(
    <div className="print-register">
      <style>{'@media print { @page { size: A4 landscape; margin: 8mm; } }'}</style>
      {pages.map((page, i) => (
        <section key={page[0].userId} className="print-register-page">
          <div className="mb-3 flex items-baseline justify-between text-foreground">
            <h1 className="text-sm font-semibold">Aesthetic Interiors · Monthly attendance register · {title}</h1>
            <span className="text-[10px] text-muted-foreground">
              Page {i + 1} of {pages.length}
            </span>
          </div>
          <div className="space-y-4">
            {page.map((row) => (
              <div key={row.userId}>
                <PersonHeading row={row} />
                <PersonTable row={row} print />
              </div>
            ))}
          </div>
          <p className="mt-2 text-[9px] text-muted-foreground">
            A absent · L leave · H holiday · shaded days are weekly offs and holidays
          </p>
        </section>
      ))}
    </div>,
    document.body
  );
}

/**
 * Reports > Monthly register: every date of the month for each employee.
 * @param {{ monthOptions: Array<{value: string, label: string}>, refreshKey: number,
 *   onPickDay: (row: object, day: object) => void, exportRef: React.MutableRefObject<any> }} props
 */
export function MonthlyRegister({ monthOptions, refreshKey, onPickDay, exportRef }) {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('attendance.correct');
  const [month, setMonth] = useState(monthOptions[0].value);
  const [department, setDepartment] = useState('ALL');
  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState('2');
  const [printing, setPrinting] = useState(false);
  const [state, setState] = useState({ month: null, rows: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    // after an edit the same month stays on screen while it reloads
    setState((old) => (old.month === month ? { ...old, error: '' } : { month, rows: null, error: '' }));
    reportService
      .getMonthlyRegister({ month })
      .then((rows) => alive && setState({ month, rows, error: '' }))
      .catch((cause) => alive && setState({ month, rows: null, error: cause?.message || 'Unable to load this report.' }));
    return () => {
      alive = false;
    };
  }, [month, refreshKey, attempt]);

  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    window.print();
    return () => window.removeEventListener('afterprint', done);
  }, [printing]);

  const { rows, error } = state;
  const departments = useMemo(() => [...new Set((rows || []).map((row) => row.department).filter(Boolean))].sort(), [rows]);
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return (rows || []).filter(
      (row) =>
        (department === 'ALL' || row.department === department) &&
        (!text || `${row.name} ${row.employeeCode}`.toLowerCase().includes(text))
    );
  }, [rows, department, search]);
  const title = monthOptions.find((option) => option.value === month)?.label || month;

  exportRef.current = () =>
    shown.length > 0 && {
      filename: `monthly-register-${month}.csv`,
      headers: ['Employee', 'Employee code', 'Department', 'Date', 'Status', ...LINES.map((line) => line.label)],
      rows: shown.flatMap((row) =>
        row.days
          .filter((day) => day.status !== 'upcoming')
          .map((day) => [row.name, row.employeeCode, row.department, day.date, day.status, ...LINES.map((line) => line.value(day))])
      ),
    };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <div className="sm:w-44">
          <Select aria-label="Month" value={month} onChange={(event) => setMonth(event.target.value)} options={monthOptions} className="h-9 text-xs" />
        </div>
        <div className="sm:w-44">
          <Select
            aria-label="Department"
            value={department}
            onChange={(event) => setDepartment(event.target.value)}
            options={[{ value: 'ALL', label: 'All departments' }, ...departments.map((name) => ({ value: name, label: name }))]}
            className="h-9 text-xs"
          />
        </div>
        <div className="col-span-2 sm:w-56">
          <Input
            aria-label="Search employees"
            placeholder="Search name or employee code"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <div className="sm:w-40">
          <Select
            aria-label="Employees on each printed page"
            value={perPage}
            onChange={(event) => setPerPage(event.target.value)}
            options={['1', '2', '3'].map((value) => ({ value, label: `Print ${value} per page` }))}
            className="h-9 text-xs"
          />
        </div>
        <Button size="sm" className="h-9" disabled={!shown.length || printing} onClick={() => setPrinting(true)}>
          <PrinterIcon className="size-4" />
          Print
        </Button>
      </div>

      {error ? (
        <Alert
          type="danger"
          title="Unable to load report"
          action={
            <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : !rows ? (
        <div className="grid min-h-60 place-items-center">
          <Spinner size="lg" />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState icon="users" title="No employees found" description="Try another name, code or department." />
      ) : (
        <>
          {shown.map((row) => (
            <section key={row.userId} aria-label={row.name}>
              <PersonHeading row={row} />
              <PersonTable row={row} onPickDay={canEdit ? onPickDay : undefined} />
            </section>
          ))}
        </>
      )}

      {printing && shown.length > 0 && <PrintCopy rows={shown} perPage={Number(perPage)} title={title} />}
    </div>
  );
}

export default MonthlyRegister;
