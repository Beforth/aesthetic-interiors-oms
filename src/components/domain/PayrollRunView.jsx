import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import payrollService from '../../services/payrollService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { PayslipSheet } from '../../pages/MyPayslipsPage';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Drawer from '../ui/Drawer';
import Select from '../ui/Select';
import TimeInput from '../ui/TimeInput';
import attendanceService from '../../services/attendanceService';
import ConfirmDialog from '../ui/ConfirmDialog';
import Input from '../ui/Input';
import Table from '../ui/Table';
import StatCard from '../ui/StatCard';
import { Badge } from '../ui/Badge';
import {
  ArrowLeftIcon,
  DownloadIcon,
  FileTextIcon,
  EditIcon,
  TrashIcon,
  IndianRupeeIcon,
  XCircleIcon,
} from '../ui/icons';
import FormDraft, { clearDraft } from './FormDraft';

const STATUS_VARIANT = { Draft: 'neutral', Calculated: 'warning', Approved: 'info', Paid: 'success' };

const number = (value) => Number(value) || 0;

function RowButton({ title, onClick, danger = false, children }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`cursor-pointer rounded p-1.5 text-muted-foreground transition-colors ${danger ? 'hover:bg-destructive/10 hover:text-destructive' : 'hover:bg-muted hover:text-foreground'}`}
    >
      {children}
    </button>
  );
}

const isShiftLine = (l) => ['Shift / Daily', 'Per Day'].includes(l?.payModel);

/** The fields each "change this employee" window asks for, and how they are turned into the request. */
const FORMS = {
  edit: {
    title: 'Edit pay for this run',
    fields: [
      ['monthlySalary', 'Monthly salary (₹)', 'Changes the salary on this run only.'],
      ['bonus', 'Bonus (₹)'],
      ['otherDeduction', 'Other deduction (₹)'],
      ['tds', 'TDS (₹)', 'Leave empty to use the salary template or settings.'],
    ],
    initial: (l) => ({ monthlySalary: l.monthlySalary, bonus: l.bonus, otherDeduction: l.otherDeduction, tds: l.tdsOverride ?? '' }),
    // only what actually changed is sent, so saving a bonus does not freeze the salary or TDS on this run
    payload: (v, l) => ({
      ...(number(v.monthlySalary) !== number(l.monthlySalary) ? { monthlySalary: number(v.monthlySalary) } : {}),
      bonus: number(v.bonus),
      otherDeduction: number(v.otherDeduction),
      ...(String(v.tds) !== String(l.tdsOverride ?? '') ? { tds: v.tds === '' ? null : number(v.tds) } : {}),
    }),
  },
};

/** Days from attendance alone (before the admin's adjustment). Lines calculated before adjustments existed have none. */
const attendanceDays = (line) => (number(line.daysAdjustment) ? number(line.calculatedDays) : number(line.payableDays));
const signed = (n) => `${n > 0 ? '+' : ''}${n}`;

const DAY_STATUS = {
  present: { label: 'Present', tone: 'success' },
  late: { label: 'Late', tone: 'warning' },
  overtime: { label: 'Present', tone: 'success' },
  'half-day': { label: 'Half day', tone: 'warning' },
  absent: { label: 'Absent', tone: 'danger' },
  leave: { label: 'Leave', tone: 'info' },
  'leave-approved': { label: 'Approved leave', tone: 'info' },
  'not-logged': { label: 'Not logged', tone: 'neutral' },
};
const DAY_CHOICES = [
  { value: 'present', label: 'Present (full day)' },
  { value: 'half-day', label: 'Half day' },
  { value: 'absent', label: 'Absent' },
  { value: 'leave', label: 'Leave' },
];
const FILTERS = [
  ['all', 'All days'],
  ['missing', 'Not logged'],
  ['off', 'Absent / leave / half'],
];
const dayLabel = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

/**
 * Right-hand sidebar for one person's payable days on a run. Every day of the run is listed with its attendance; the
 * admin picks a date and marks it present, half day, absent or leave (with check-in and check-out times). That saves a
 * real attendance record (it shows on the Attendance screens too) and the person's pay is worked out again.
 */
function DaysDrawer({ line, cycleId, editable, onClose, onChanged }) {
  const toast = useToast();
  const [days, setDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [picked, setPicked] = useState(null); // the date being edited
  const [form, setForm] = useState({ status: 'present', checkInTime: '09:30', checkOutTime: '18:30', place: '', note: '' });
  const [places, setPlaces] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const lineId = line?.id;
  const userId = line?.userId;

  const load = useCallback(async () => {
    if (!lineId) return;
    setLoading(true);
    try {
      setDays((await payrollService.getLineDays(cycleId, lineId)) || []);
    } catch (err) {
      toast.error(err?.message || 'Could not load the days');
    } finally {
      setLoading(false);
    }
  }, [cycleId, lineId, toast]);

  useEffect(() => {
    setPicked(null);
    setFilter('all');
    load();
  }, [load]);

  useEffect(() => {
    if (!userId || !editable) return;
    attendanceService.getPlaces(userId).then(setPlaces).catch(() => setPlaces([]));
  }, [userId, editable]);

  if (!line) return null;
  const shift = isShiftLine(line);
  const counts = {
    missing: days.filter((d) => d.kind === 'working' && d.status === 'not-logged' && !d.future).length,
    off: days.filter((d) => ['absent', 'leave', 'half-day', 'leave-approved'].includes(d.status)).length,
  };
  const shown = days.filter((d) =>
    filter === 'missing' ? d.kind === 'working' && d.status === 'not-logged' && !d.future
      : filter === 'off' ? ['absent', 'leave', 'half-day', 'leave-approved'].includes(d.status)
      : true
  );

  const pick = (d) => {
    if (!editable || d.future) return;
    setError('');
    setPicked(d.date);
    const status = ['present', 'half-day', 'absent', 'leave'].includes(d.status) ? d.status
      : ['late', 'overtime'].includes(d.status) ? 'present' : 'present';
    setForm({
      status,
      checkInTime: d.checkIn || '09:30',
      checkOutTime: d.checkOut || (status === 'half-day' ? '13:30' : '18:30'),
      place: places[0] ? String(places[0].id) : '',
      note: '',
    });
  };

  const save = async () => {
    const timed = form.status === 'present' || form.status === 'half-day';
    if (timed && !form.checkInTime) return setError('Enter the check-in time.');
    if (timed && form.checkOutTime && form.checkOutTime <= form.checkInTime) return setError('Check-out must be after check-in.');
    setSaving(true);
    setError('');
    try {
      await payrollService.setLineDay(cycleId, line.id, {
        date: picked,
        status: form.status,
        ...(timed ? { checkInTime: form.checkInTime, checkOutTime: form.checkOutTime || null, place: form.place || undefined } : {}),
        note: form.note.trim(),
      });
      toast.success(`${dayLabel(picked)} saved as ${DAY_STATUS[form.status].label.toLowerCase()} for ${line.employeeName}`);
      setPicked(null);
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      setError(err?.message || 'Could not save this day');
    } finally {
      setSaving(false);
    }
  };

  const timed = form.status === 'present' || form.status === 'half-day';
  return (
    <Drawer isOpen onClose={onClose} title={shift ? 'Days worked' : 'Payable days'} subtitle={`${line.employeeName} · pick a date to change it`} size="md">
      <div className="space-y-4 text-xs">
        {/* summary */}
        <div className="grid grid-cols-3 gap-2">
          {[
            [shift ? 'Days worked' : 'Payable days', number(line.payableDays), 'text-primary'],
            ['Leave / absence', number(line.leaveDays), 'text-foreground'],
            ['Not logged', number(line.unloggedDays), number(line.unloggedDays) ? 'text-warning' : 'text-foreground'],
          ].map(([label, value, tone]) => (
            <div key={label} className="rounded-lg border border-border bg-card px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
              <p className={`text-lg font-bold ${tone}`}>{value}</p>
            </div>
          ))}
        </div>
        {!shift && (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Payable = {number(line.daysInMonth)} days − {number(line.weeklyOffDays)} weekly offs
            {number(line.offDaysWorked) ? ` + ${number(line.offDaysWorked)} worked on an off day` : ''} − {number(line.unpaidLeaveDays)} unpaid leave
            {number(line.unloggedDays) ? ` − ${number(line.unloggedDays)} not logged` : ''}. One leave day per run is paid.
          </p>
        )}
        {number(line.daysAdjustment) !== 0 && editable && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-info/30 bg-info/5 px-3 py-2">
            <span className="text-info">{signed(number(line.daysAdjustment))} day(s) were added by hand{line.daysNote ? ` (${line.daysNote})` : ''}.</span>
            <Button size="sm" variant="outline" onClick={async () => {
              await payrollService.editLine(cycleId, line.id, { daysAdjustment: 0, daysNote: '' });
              await onChanged();
            }}>Remove</Button>
          </div>
        )}

        {/* filters */}
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium ${filter === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-muted'}`}
            >
              {label}{key !== 'all' && counts[key] ? ` (${counts[key]})` : ''}
            </button>
          ))}
        </div>

        {/* the days */}
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {loading ? (
            <p className="p-4 text-center text-muted-foreground">Loading days…</p>
          ) : shown.length === 0 ? (
            <p className="p-4 text-center text-muted-foreground">No days here.</p>
          ) : shown.map((d) => {
            const meta = DAY_STATUS[d.status] || { label: d.status, tone: 'neutral' };
            const open = picked === d.date;
            const clickable = editable && !d.future;
            return (
              <div key={d.date} className={open ? 'bg-primary/5' : ''}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => (open ? setPicked(null) : pick(d))}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left ${clickable ? 'hover:bg-muted/60' : 'cursor-default'} ${d.future ? 'opacity-50' : ''}`}
                >
                  <span className="w-16 shrink-0">
                    <span className="block font-semibold text-foreground">{dayLabel(d.date)}</span>
                    <span className="block text-[10px] text-muted-foreground">{d.weekday}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    {d.kind !== 'working' && (
                      <Badge variant="neutral" size="sm">{d.kind === 'holiday' ? 'Holiday' : 'Weekly off'}</Badge>
                    )}
                    {!(d.kind !== 'working' && d.status === 'not-logged') && <Badge variant={meta.tone} size="sm">{meta.label}</Badge>}
                    {d.checkIn && <span className="font-mono text-[11px] text-muted-foreground">{d.checkIn}{d.checkOut ? `–${d.checkOut}` : ''}</span>}
                    {d.site && <span className="truncate text-[11px] text-muted-foreground">· {d.site}</span>}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={`block font-mono font-semibold ${number(d.pays) ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {d.kind === 'weekly-off' && !number(d.pays) ? '—' : number(d.pays)}
                    </span>
                    {clickable && <span className="block text-[10px] text-primary">{open ? 'Close' : 'Change'}</span>}
                  </span>
                </button>

                {open && (
                  <div className="space-y-3 border-t border-border px-3 py-3">
                    <Select
                      label={`Mark ${dayLabel(d.date)} as`}
                      value={form.status}
                      options={DAY_CHOICES}
                      onChange={(e) => setForm({ ...form, status: e.target.value, ...(e.target.value === 'half-day' && form.checkOutTime === '18:30' ? { checkOutTime: '13:30' } : {}) })}
                    />
                    {timed && (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="space-y-1">
                          <span className="block text-[11px] font-medium text-foreground">Check-in *</span>
                          <TimeInput value={form.checkInTime} onChange={(e) => setForm({ ...form, checkInTime: e.target.value })} className="w-full h-9 text-xs" />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-[11px] font-medium text-foreground">Check-out</span>
                          <TimeInput value={form.checkOutTime} onChange={(e) => setForm({ ...form, checkOutTime: e.target.value })} className="w-full h-9 text-xs" />
                        </label>
                      </div>
                    )}
                    {timed && places.length > 0 && (
                      <Select
                        label="Location"
                        value={form.place}
                        options={places.map((p) => ({ value: String(p.id), label: p.type === 'office' ? `${p.name} (office)` : p.name }))}
                        onChange={(e) => setForm({ ...form, place: e.target.value })}
                      />
                    )}
                    <Input label="Reason (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Was at site, forgot to check in" />
                    {error && <p className="font-medium text-destructive">{error}</p>}
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>Cancel</Button>
                      <Button size="sm" loading={saving} disabled={saving} onClick={save}>Save day</Button>
                    </div>
                    <p className="text-[10px] text-muted-foreground">This saves the person's attendance for the day (it shows on Attendance too) and works out their pay again.</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!editable && (
          <p className="text-[11px] text-muted-foreground">
            {line && 'Days can be changed while the run is Calculated. Approved and paid runs are frozen.'}
          </p>
        )}
      </div>
    </Drawer>
  );
}

function LineForm({ target, onClose, onSave, onEditDays }) {
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const base = target ? FORMS[target.kind] : null;
  // a shift / daily employee has no monthly salary to edit
  const spec = base && isShiftLine(target.line) ? { ...base, fields: base.fields.filter(([key]) => key !== 'monthlySalary') } : base;

  useEffect(() => {
    if (target) {
      setValues(FORMS[target.kind].initial(target.line));
      setErrors({});
    }
  }, [target]);

  if (!target) return null;

  const submit = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      await onSave(target.line, spec.payload(values, target.line));
      clearDraft(`payroll-line-${target.line.id}`);
    } catch (err) {
      const found = {};
      Object.entries(err?.errors || {}).forEach(([key, messages]) => {
        found[key] = Array.isArray(messages) ? messages[0] : String(messages);
      });
      const shown = spec.fields.some(([key]) => found[key]);
      setErrors(shown ? found : { [spec.fields[0][0]]: err?.message || 'Could not save' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={spec.title}
      subtitle={`${target.line.employeeName} · net pay ${formatCurrency(target.line.netPay)}`}
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" loading={saving} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <FormDraft formKey={`payroll-line-${target.line.id}`} data={values} onRestore={(saved) => setValues((prev) => ({ ...prev, ...saved }))} />
        {/* payable days are changed date by date, in the sidebar */}
        {onEditDays && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
            <div>
              <p className="text-xs font-medium text-foreground">{isShiftLine(target.line) ? 'Days worked' : 'Payable days'}</p>
              <p className="text-lg font-bold text-primary leading-tight">
                {number(target.line.payableDays)}
                <span className="ml-1 text-[11px] font-medium text-muted-foreground">of {number(target.line.daysInMonth)}</span>
              </p>
              {number(target.line.unloggedDays) > 0 && (
                <p className="text-[11px] font-medium text-warning">{number(target.line.unloggedDays)} day(s) not logged</p>
              )}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => onEditDays(target.line)}>
              Edit days by date
            </Button>
          </div>
        )}
        {spec.fields.map(([key, label, help]) => (
          <Input
            key={key}
            label={label}
            helperText={help}
            error={errors[key]}
            type={key.endsWith('Note') ? 'text' : 'number'}
            min={key.endsWith('Note') ? undefined : '0'}
            step={key.endsWith('Note') ? undefined : '0.01'}
            value={values[key] ?? ''}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
          />
        ))}
        <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}

/** How one person's figures came about, shown under their payslip. */
function Working({ line }) {
  // joined or left during the month: only those days are paid
  const partMonth = line.employedFrom
    ? [['Employed this month', `${formatDate(line.employedFrom)} to ${formatDate(line.employedTo)} (joined or left in the month)`]]
    : [];
  const rows = [...partMonth, ...(isShiftLine(line)
    ? [
        ['Rate per day (shift)', formatCurrency(line.dailyRate)],
        ['Days worked', `${number(line.payableDays)} (a half day counts as 0.5)`],
        ['Pay for days worked', `${formatCurrency(line.dailyRate)} × ${number(line.payableDays)}`],
        // only on runs made before overtime was switched off
        ...(number(line.overtimePay) ? [['Overtime', `${number(line.overtimeHours)} hr × ${formatCurrency(line.overtimeRate)} = ${formatCurrency(line.overtimePay)}`]] : []),
      ]
    : [
    ['Monthly salary', formatCurrency(line.monthlySalary)],
    ['Daily rate', `${formatCurrency(line.dailyRate)} (salary ÷ ${line.daysInMonth} days)`],
    ['Weekly off days in the month', `${number(line.weeklyOffDays)}${number(line.offDaysWorked) ? `, worked ${number(line.offDaysWorked)}` : ''}`],
    ['Leave and absence', `${number(line.leaveDays)} day(s): ${number(line.paidLeaveDays)} paid, ${number(line.unpaidLeaveDays)} unpaid`],
    // working days nobody logged: not paid until the attendance is entered and the run is calculated again
    ...(Number(line.unloggedDays) ? [['No attendance logged (not paid)', `${number(line.unloggedDays)} day(s)`]] : []),
    // runs made before unused leave started to lapse still show what was paid out
    ...(Number(line.encashedLeaveDays) ? [['Unused paid leave paid out', `${number(line.encashedLeaveDays)} day(s)`]] : []),
    ['Payable days', `${number(line.payableDays)} of ${line.daysInMonth}`],
  ]), ...(number(line.daysAdjustment) ? [['Days changed by hand', `${signed(number(line.daysAdjustment))}${line.daysNote ? ` — ${line.daysNote}` : ''}`]] : [])];
  return (
    <div className="no-print mx-auto max-w-3xl rounded-xl border border-border bg-card p-5">
      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">How it was calculated</p>
      <dl className="divide-y divide-border text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * One payroll run: its employees and everything that can be done with them. The server calculates the figures and
 * decides what each status allows; this screen only shows the actions that are allowed right now.
 */
export function PayrollRunView({ cycle, company, onBack, onChanged }) {
  const toast = useToast();
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState(null); // { kind: 'edit', line }
  const [confirm, setConfirm] = useState(null); // { title, message, text, run }
  const [slipLine, setSlipLine] = useState(null);
  const [daysLine, setDaysLine] = useState(null); // the line whose payable days are open in the sidebar

  const status = cycle.status;
  const open = status === 'Draft' || status === 'Calculated';
  const calculated = status !== 'Draft';

  const reload = useCallback(async () => {
    const [fresh, rows] = await Promise.all([payrollService.getCycle(cycle.id), payrollService.getLines(cycle.id)]);
    setLines(rows || []);
    if (fresh) onChanged(fresh);
  }, [cycle.id, onChanged]);

  useEffect(() => {
    let active = true;
    payrollService
      .getLines(cycle.id)
      .then((rows) => active && setLines(rows || []))
      .catch((err) => active && toast.error(err?.message || 'Could not load the employees'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [cycle.id, toast]);

  const perform = async (key, work, done) => {
    setBusy(key);
    try {
      const result = await work();
      await reload();
      toast.success(typeof done === 'function' ? done(result) : done);
    } catch (err) {
      toast.error(err?.message || 'That action could not be done');
    } finally {
      setBusy('');
      setConfirm(null);
    }
  };

  const action = (name, done) => perform(name, () => payrollService.runAction(cycle.id, name), done);

  const sync = () =>
    perform(
      'sync',
      () => payrollService.syncEmployees(cycle.id),
      (result) => {
        const parts = [];
        if (result.added.length) parts.push(`added ${result.added.join(', ')}`);
        if (result.removed.length) parts.push(`removed ${result.removed.join(', ')}`);
        return parts.length ? `Employees synced: ${parts.join('; ')}` : 'Employees are already up to date';
      }
    );

  const saveLine = async (line, changes) => {
    await payrollService.editLine(cycle.id, line.id, changes);
    await reload();
    setForm(null);
    toast.success(`${line.employeeName} updated`);
  };

  const remove = async () => {
    setBusy('delete');
    try {
      await payrollService.deleteCycle(cycle.id);
      toast.success('Payroll run removed');
      onBack();
    } catch (err) {
      toast.error(err?.message || 'Could not delete the run');
      setBusy('');
      setConfirm(null);
    }
  };

  if (slipLine) {
    const line = lines.find((l) => l.id === slipLine) || null;
    if (line) {
      // the sheet reads the payslip's name for basic pay, which differs from the run line's
      const slip = { ...line, period: cycle.period, basicPay: line.basic };
      return (
        <div className="space-y-4 pb-16">
          <div className="no-print flex items-center justify-between gap-3">
            <button type="button" data-page-back onClick={() => setSlipLine(null)} className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
              <ArrowLeftIcon className="size-4" />
              Back to {cycle.period}
            </button>
            <Button variant="primary" size="sm" onClick={() => window.print()} className="flex items-center gap-1.5 font-semibold">
              <DownloadIcon className="size-4" />
              <span>Download / Print</span>
            </Button>
          </div>
          <PayslipSheet slip={slip} company={company} statusText={status} />
          <Working line={line} />
        </div>
      );
    }
  }

  const money = (value) => (calculated ? formatCurrency(value) : '—');

  const columns = [
    {
      key: 'employee',
      header: 'Employee',
      render: (l) => (
        <div>
          <p className="font-semibold text-foreground">{l.employeeName}</p>
          <p className="text-[11px] text-muted-foreground">{l.role}</p>
        </div>
      ),
    },
    {
      key: 'salary',
      header: 'Monthly salary',
      render: (l) => (
        <div className="font-mono text-foreground">
          {isShiftLine(l) ? `${formatCurrency(l.dailyRate)} / day` : formatCurrency(l.monthlySalary)}
          {l.salaryOverridden && <span className="block text-[10px] text-muted-foreground">edited</span>}
        </div>
      ),
    },
    {
      key: 'days',
      header: 'Attendance',
      render: (l) =>
        calculated ? (
          <button
            type="button"
            onClick={() => setDaysLine(l.id)}
            title={open ? 'Click to add or take off days' : 'Click to see how the days were worked out'}
            className="group -m-1 block rounded-md p-1 text-left text-xs text-foreground hover:bg-primary/5 focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <span className="font-medium text-primary underline decoration-dotted underline-offset-2 group-hover:decoration-solid">
              {number(l.payableDays)} {isShiftLine(l) ? 'days worked' : 'payable days'}
            </span>
            {number(l.daysAdjustment) !== 0 && (
              <span className="ml-1 rounded bg-info/10 px-1 text-[10px] font-semibold text-info">{signed(number(l.daysAdjustment))} by hand</span>
            )}
            {l.employedFrom && <span className="block text-[11px] font-medium text-info">From {formatDate(l.employedFrom)} to {formatDate(l.employedTo)}</span>}
            <span className="block text-[11px] text-muted-foreground">
              {number(l.leaveDays)} leave · {number(l.unpaidLeaveDays)} unpaid
            </span>
            {Number(l.unloggedDays) > 0 && (
              <span className="block text-[11px] font-medium text-warning">
                {number(l.unloggedDays)} day(s) not logged
              </span>
            )}
          </button>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: 'gross', header: 'Gross', render: (l) => <span className="font-mono text-foreground">{money(l.gross)}</span> },
    { key: 'deductions', header: 'Deductions', render: (l) => <span className="font-mono text-destructive">{money(l.totalDeductions)}</span> },
    {
      key: 'net',
      header: 'Net pay',
      render: (l) => (
        <div>
          <span className="font-mono font-bold text-success">{money(l.netPay)}</span>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (l) => (
        <div className="flex items-center justify-end gap-0.5">
          {calculated && (
            <RowButton title="Payslip" onClick={() => setSlipLine(l.id)}>
              <FileTextIcon className="size-3.5" />
            </RowButton>
          )}
          {open && (
            <RowButton title="Edit" onClick={() => setForm({ kind: 'edit', line: l })}>
              <EditIcon className="size-3.5" />
            </RowButton>
          )}
          {open && (
            <RowButton
              danger
              title="Remove from run"
              onClick={() =>
                setConfirm({
                  title: 'Remove from this run?',
                  message: `${l.employeeName} will not be paid in this run. Sync employees adds them back.`,
                  text: 'Remove',
                  run: () => perform('remove', () => payrollService.removeLine(cycle.id, l.id), `${l.employeeName} removed from the run`),
                })
              }
            >
              <TrashIcon className="size-3.5" />
            </RowButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-16 animate-in fade-in duration-200">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">{cycle.period}</h1>
          <div className="mt-1 flex items-center gap-2">
            <button type="button" data-page-back onClick={onBack} className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
              ← Payroll runs
            </button>
            <Badge variant={STATUS_VARIANT[status] || 'neutral'}>{status}</Badge>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {open && (
            <>
              <Button variant="outline" size="sm" leadingIcon="refresh" loading={busy === 'sync'} onClick={sync}>
                Sync employees
              </Button>
              <Button variant={status === 'Draft' ? 'primary' : 'outline'} size="sm" loading={busy === 'calculate'} onClick={() => action('calculate', 'Payroll run calculated')}>
                {status === 'Draft' ? 'Calculate' : 'Recalculate'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setConfirm({
                    title: 'Regenerate this run?',
                    message: 'The run is built again from the staff list. Your edits and removals on this run are discarded.',
                    text: 'Regenerate',
                    run: () => action('regenerate', 'Payroll run regenerated'),
                  })
                }
              >
                Regenerate
              </Button>
            </>
          )}
          {status === 'Calculated' && (
            <Button variant="primary" size="sm" loading={busy === 'approve'} onClick={() => action('approve', 'Run approved. Payslips are now visible to staff.')}>
              Approve Run
            </Button>
          )}
          {status === 'Approved' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                setConfirm({
                  title: 'Mark this run as paid?',
                  message: 'Payslips are marked paid and salary advances are recovered. A paid run can no longer be changed or deleted.',
                  text: 'Mark Paid',
                  run: () => action('pay', 'Payroll run marked as paid'),
                })
              }
            >
              Mark Paid
            </Button>
          )}
          {status !== 'Paid' && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => setConfirm({ title: 'Delete this payroll run?', message: 'The run and its payslips are removed.', text: 'Delete', run: remove })}
            >
              Delete
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard variant="inline" label="Employees" value={cycle.employeesCount} icon={<FileTextIcon className="size-5" />} />
        <StatCard variant="inline" label="Gross" value={money(cycle.gross)} tone="primary" icon={<IndianRupeeIcon className="size-5" />} />
        <StatCard variant="inline" label="Deductions" value={money(cycle.deductions)} tone="danger" icon={<XCircleIcon className="size-5" />} />
        <StatCard variant="inline" label="Net pay" value={money(cycle.netPay)} tone="success" icon={<IndianRupeeIcon className="size-5" />} />
      </div>

      <Table
        variant="clean"
        loading={loading}
        columns={columns}
        data={lines}
        keyField="id"
        emptyTitle="No employees on this run"
        emptyDescription={open ? "Set a monthly salary in Settings > Users (the pencil icon), then use 'Sync employees'." : 'This run has no employee records.'}
      />

      <p className="text-[11px] text-muted-foreground">
        Pay = daily rate × (days in the run − weekly offs + weekly offs worked − unpaid leave − days not logged) + bonus. One leave day per run is paid and lapses if unused. Holidays in the active holiday list are paid. A working
        day with no attendance logged is not paid until it is logged. Click anyone's payable days to change a date.
      </p>

      <LineForm
        target={form}
        onClose={() => setForm(null)}
        onSave={saveLine}
        onEditDays={status === 'Calculated' ? (line) => { setForm(null); setDaysLine(line.id); } : undefined}
      />
      <DaysDrawer
        line={lines.find((l) => l.id === daysLine) || null}
        cycleId={cycle.id}
        editable={status === 'Calculated'}
        onClose={() => setDaysLine(null)}
        onChanged={reload}
      />
      <ConfirmDialog
        isOpen={Boolean(confirm)}
        title={confirm?.title}
        message={confirm?.message}
        confirmText={confirm?.text}
        loading={Boolean(busy)}
        onConfirm={() => confirm?.run()}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default PayrollRunView;
