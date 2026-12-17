import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import paymentService from '../../services/paymentService';
import { cn } from '../../lib/utils';
import { formatCurrency, formatDate } from '../../utils/formatters';
import Drawer from '../ui/Drawer';
import Button from '../ui/Button';
import Input from '../ui/Input';
import MoneyInput from '../ui/MoneyInput';
import DateInput from '../ui/DateInput';
import Select from '../ui/Select';
import { Badge } from '../ui/Badge';
import { EditIcon, ReceiptIcon, SaveIcon } from '../ui/icons';
import FormDraft, { clearDraft } from './FormDraft';

/**
 * One client installment: what it is, what has been paid towards it (each payment on its own line), the rest of the
 * project's schedule, and a form to record a payment, in full or in part. Opened by clicking a row on
 * Payments > Received, or from "Record Payment" (then `choices` lists the installments still owed).
 */

const MODES = ['Bank Transfer', 'UPI', 'Cheque', 'Cash'];
const today = () => new Date().toLocaleDateString('en-CA');

export const CLIENT_STATUS = {
  paid: { variant: 'success', label: 'Paid' },
  partially_paid: { variant: 'info', label: 'Partially paid' },
  overdue: { variant: 'danger', label: 'Overdue' },
  pending: { variant: 'warning', label: 'Pending' },
};

export function ClientStatusBadge({ status, size }) {
  const meta = CLIENT_STATUS[status] || CLIENT_STATUS.pending;
  return <Badge variant={meta.variant} size={size}>{meta.label}</Badge>;
}

/** 1 -> '1st', 2 -> '2nd', 11 -> '11th' */
export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th'}`;
}

/** "1st payment ₹X on <date>" lines; an older total kept without its date says so. */
export function PaymentLines({ payments, referenceLabel = 'Receipt' }) {
  if (!payments?.length) {
    return <p className="text-xs text-muted-foreground">No payment has been recorded yet.</p>;
  }
  return (
    <ol className="space-y-1.5">
      {payments.map((line, index) => (
        <li key={`${index}-${line.date}`} className="flex items-start justify-between gap-3 text-xs">
          <span className="min-w-0">
            <span className="font-semibold text-foreground">
              {line.earlier && payments.length > 1 ? 'Earlier payments' : `${ordinal(index + 1)} payment`}
            </span>
            <span className="text-muted-foreground">
              {' '}on {line.date ? formatDate(line.date) : 'a date not recorded'}
              {line.paymentMode ? ` · ${line.paymentMode}` : ''}
            </span>
            {line.reference && (
              <span className="block text-[11px] text-muted-foreground font-mono truncate">
                {referenceLabel} {line.reference}
              </span>
            )}
          </span>
          <span className="shrink-0 font-mono font-semibold text-foreground">{formatCurrency(line.amount)}</span>
        </li>
      ))}
    </ol>
  );
}

function Row({ label, children, className }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-[11px] text-muted-foreground shrink-0">{label}</span>
      <span className={cn('text-xs font-semibold text-foreground text-right truncate', className)}>{children}</span>
    </div>
  );
}

export function ClientPaymentDrawer({
  isOpen,
  onClose,
  installment,
  schedule,
  choices = [],
  canManage = false,
  onRecorded,
  onViewReceipt,
  onEditSchedule,
}) {
  const toast = useToast();
  const [pickedId, setPickedId] = useState('');
  const [form, setForm] = useState({ amount: '', paidDate: today(), paymentMode: MODES[0], receiptNumber: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const item = installment || choices.find((row) => row.id === pickedId) || null;
  const owed = item ? Math.max(0, Number(item.amount || 0) - Number(item.paidAmount || 0)) : 0;

  // a new installment starts with the amount still owed on it
  useEffect(() => {
    setForm({ amount: owed ? String(owed) : '', paidDate: today(), paymentMode: MODES[0], receiptNumber: '', notes: '' });
  }, [item?.id, owed]);

  useEffect(() => {
    if (!isOpen) setPickedId('');
  }, [isOpen]);

  const projectRows = useMemo(() => {
    if (!item) return [];
    const rows = schedule?.installments || [];
    return rows.length ? rows : [item];
  }, [item, schedule]);

  const save = async (e) => {
    e?.preventDefault?.();
    const amount = Number(form.amount) || 0;
    if (amount <= 0) return toast.error('Enter the amount received.');
    if (amount > owed) return toast.error(`Only ${formatCurrency(owed)} is still owed on this installment.`);
    setSaving(true);
    try {
      const saved = await paymentService.recordInstallmentPayment(item.id, form);
      clearDraft(`client-payment-${item.id}`);
      const label = CLIENT_STATUS[saved?.status]?.label || 'Recorded';
      toast.success(`Payment of ${formatCurrency(amount)} recorded. ${item.title} is now ${label.toLowerCase()}.`);
      await onRecorded?.(saved);
      if (!installment) setPickedId(String(saved?.id || item.id));
    } catch (err) {
      toast.error(err?.message || 'Could not record the payment.');
    } finally {
      setSaving(false);
    }
  };

  const projectTotal = schedule?.totalCost || 0;
  const projectPaid = schedule?.totalPaid ?? projectRows.reduce((sum, row) => sum + Number(row.paidAmount || 0), 0);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={item ? item.title : 'Record a client payment'}
      subtitle={item ? `${item.projectName} · ${item.clientName}` : 'Choose the installment the client paid'}
      size="half"
      footer={
        <>
          {item && item.payments?.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => onViewReceipt?.(item)}>
              <ReceiptIcon className="size-3.5" />
              View receipt
            </Button>
          )}
          {item && canManage && (
            <Button variant="outline" size="sm" onClick={() => onEditSchedule?.(item.projectId)}>
              <EditIcon className="size-3.5" />
              Edit schedule
            </Button>
          )}
          {item && canManage && owed > 0 && (
            <Button variant="primary" size="sm" onClick={save} disabled={saving}>
              <SaveIcon className="size-3.5" />
              {saving ? 'Saving...' : 'Save payment'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        {!installment && (
          <Select
            label="Installment"
            value={pickedId}
            onChange={(e) => setPickedId(e.target.value)}
            placeholder="Choose an installment"
            options={choices.map((row) => ({
              value: row.id,
              label: `${row.projectName} · ${row.title} · ${formatCurrency(Math.max(0, row.amount - row.paidAmount))} owed`,
            }))}
          />
        )}

        {!item && !choices.length && (
          <p className="text-xs text-muted-foreground">Every installment has been paid in full.</p>
        )}

        {item && (
          <>
            <section className="rounded-lg border border-border bg-card px-4 py-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">Installment</h3>
                <ClientStatusBadge status={item.status} />
              </div>
              <div className="pt-1">
                <Row label="Amount" className="font-mono">{formatCurrency(item.amount)}</Row>
                <Row label="Paid so far" className="font-mono text-success">{formatCurrency(item.paidAmount || 0)}</Row>
                <Row label="Still owed" className={cn('font-mono', owed > 0 ? 'text-warning' : 'text-foreground')}>
                  {formatCurrency(owed)}
                </Row>
                <Row label="Due date">{item.dueDate ? formatDate(item.dueDate) : '—'}</Row>
                {item.status === 'overdue' && (
                  <p className="mt-1 text-[11px] text-destructive">
                    The due date has passed and {formatCurrency(owed)} is still owed.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-border bg-card px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground pb-2 mb-2 border-b border-border">Payments made</h3>
              <PaymentLines payments={item.payments} />
            </section>

            {canManage && owed > 0 && (
              <form onSubmit={save} className="rounded-lg border border-border bg-card px-4 py-3 space-y-3">
                <FormDraft formKey={`client-payment-${item.id}`} data={form} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Record a payment</h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Enter what the client paid. A part payment keeps the rest owed on this installment.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <MoneyInput
                    label="Amount received (₹)"
                    required
                    value={form.amount}
                    onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
                    helperText={`Up to ${formatCurrency(owed)}`}
                  />
                  <DateInput
                    label="Payment date"
                    required
                    max={today()}
                    value={form.paidDate}
                    onChange={(e) => setForm((prev) => ({ ...prev, paidDate: e.target.value }))}
                  />
                  <Select
                    label="Payment mode"
                    value={form.paymentMode}
                    onChange={(e) => setForm((prev) => ({ ...prev, paymentMode: e.target.value }))}
                    options={MODES.map((mode) => ({ value: mode, label: mode }))}
                  />
                  <Input
                    label="Receipt number (optional)"
                    value={form.receiptNumber}
                    onChange={(e) => setForm((prev) => ({ ...prev, receiptNumber: e.target.value }))}
                    placeholder="Made for you when left blank"
                  />
                </div>
                <Input
                  label="Notes (optional)"
                  value={form.notes}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                />
              </form>
            )}

            <section className="rounded-lg border border-border bg-card px-4 py-3">
              <div className="flex items-center justify-between gap-2 pb-2 mb-1 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">Project schedule</h3>
                <ClientStatusBadge status={schedule?.status} />
              </div>
              <ul className="divide-y divide-border">
                {projectRows.map((row) => (
                  <li
                    key={row.id}
                    className={cn('flex items-center justify-between gap-3 py-2 text-xs', row.id === item.id && 'font-semibold')}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-foreground">{row.title}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        Due {row.dueDate ? formatDate(row.dueDate) : '—'}
                        {Number(row.paidAmount) > 0 && Number(row.paidAmount) < Number(row.amount)
                          ? ` · ${formatCurrency(row.paidAmount)} paid`
                          : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-foreground">{formatCurrency(row.amount)}</span>
                      <ClientStatusBadge status={row.status} size="sm" />
                    </span>
                  </li>
                ))}
              </ul>
              {schedule && (
                <div className="mt-2 pt-2 border-t border-border">
                  <Row label="Contract value" className="font-mono">{formatCurrency(projectTotal)}</Row>
                  <Row label="Received" className="font-mono text-success">{formatCurrency(projectPaid)}</Row>
                  <Row label="Balance" className="font-mono text-warning">
                    {formatCurrency(Math.max(0, projectTotal - projectPaid))}
                  </Row>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Drawer>
  );
}

export default ClientPaymentDrawer;
