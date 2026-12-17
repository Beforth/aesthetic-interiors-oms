import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../lib/utils';
import { formatCurrency, formatDate } from '../../utils/formatters';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import MoneyInput from '../ui/MoneyInput';
import DateInput from '../ui/DateInput';
import SelectField from '../ui/SelectField';
import Input from '../ui/Input';
import Spinner from '../ui/Spinner';
import EmptyState from '../ui/EmptyState';
import FormDraft, { clearDraft } from './FormDraft';

/**
 * A project's Payments tab: only the money received from this project's client, instalment by instalment.
 * "Record" enters a payment the client made.
 *
 * What the project costs (agency, vendor and labour bills and other expenses) lives on the "Client Expense Bill" and
 * "Other Expenses" tabs, so the same money is never shown in two places.
 */

const MODES = ['Bank Transfer', 'UPI', 'Cheque', 'Cash'];
const today = () => new Date().toISOString().slice(0, 10);
const num = (value) => Number(value) || 0;

const STATUS = {
  paid: ['bg-success/10 text-success ring-success/20', 'Received'],
  partially_paid: ['bg-warning/10 text-warning ring-warning/20', 'Part received'],
  overdue: ['bg-destructive/10 text-destructive ring-destructive/20', 'Overdue'],
};
function StatusPill({ status }) {
  const [tone, label] = STATUS[status] || ['bg-muted text-muted-foreground ring-border', 'Due'];
  return <span className={cn('inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1', tone)}>{label}</span>;
}

export function ProjectPaymentsTab({ projectId }) {
  const toast = useToast();
  const apiId = String(projectId).replace(/^P/i, '');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const schedule = await apiClient.get(`/payments/schedules/${apiId}/`).catch(() => null);
      setData({
        installments: Array.isArray(schedule?.installments) ? schedule.installments : [],
        contract: num(schedule?.totalCost),
        received: num(schedule?.totalPaid),
      });
    } catch (err) {
      setError(err?.message || 'Could not load the payments of this project.');
    } finally {
      setLoading(false);
    }
  }, [apiId]);

  useEffect(() => {
    load();
  }, [load]);

  const openPay = (row) => {
    setPaying(row);
    setForm({ amount: String(Math.max(0, num(row.amount) - num(row.paidAmount))), date: today(), mode: MODES[0], reference: '' });
  };

  const savePayment = async () => {
    const amount = num(form.amount);
    if (amount <= 0) return toast.error('Enter the amount received.');
    setSaving(true);
    try {
      await apiClient.post(`/payments/installments/${paying.id}/payment/`, {
        amount,
        paidDate: form.date,
        paymentMode: form.mode,
        receiptNumber: form.reference,
      });
      clearDraft(`client-payment-tab-${paying.id}`);
      toast.success('Payment recorded. The client sees it on their payments.');
      setPaying(null);
      await load();
    } catch (err) {
      toast.error(err?.message || 'Could not record the payment.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (error) {
    return (
      <EmptyState
        icon="warning"
        title="Payments unavailable"
        description={error}
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Try again
          </Button>
        }
      />
    );
  }

  const pending = Math.max(0, data.contract - data.received);
  const share = data.contract > 0 ? Math.min(100, Math.round((data.received / data.contract) * 100)) : 0;

  return (
    <div className="space-y-4">
      {/* how much of the contract the client has paid */}
      <div className="rounded-2xl border border-border bg-card px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground">Received from the client</p>
            <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCurrency(data.received)}
              {data.contract > 0 && <span className="ml-1.5 font-sans text-sm font-normal text-muted-foreground">of {formatCurrency(data.contract)}</span>}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {data.contract > 0 && (
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Still to receive</p>
                <p className={cn('font-mono text-base font-semibold tabular-nums', pending > 0 ? 'text-warning' : 'text-success')}>{formatCurrency(pending)}</p>
              </div>
            )}
          </div>
        </div>
        {data.contract > 0 && (
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" title={`${share}% received`}>
            <div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${share}%` }} />
          </div>
        )}
      </div>

      {data.installments.length === 0 ? (
        <EmptyState
          icon="wallet"
          title="No payment schedule yet"
          description="Set the project budget and its instalments on Payments → Received. They show here once set."
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {data.installments.map((row, index) => {
            const left = Math.max(0, num(row.amount) - num(row.paidAmount));
            return (
              <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                    {row.title}
                    <StatusPill status={row.status} />
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {row.paidDate ? `Received on ${formatDate(row.paidDate)}` : `Due ${formatDate(row.dueDate)}`}
                    {num(row.paidAmount) > 0 && left > 0 ? ` · ${formatCurrency(row.paidAmount)} received, ${formatCurrency(left)} left` : ''}
                  </p>
                </div>
                <p className="font-mono text-base font-semibold tabular-nums text-foreground">{formatCurrency(row.amount)}</p>
                {!row.paidDate && (
                  <Button size="sm" onClick={() => openPay(row)}>
                    Record
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        isOpen={Boolean(paying)}
        onClose={() => !saving && setPaying(null)}
        title="Record payment from client"
        subtitle={paying ? `${paying.title} · ${formatCurrency(paying.amount)} due ${formatDate(paying.dueDate)}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPaying(null)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={savePayment} disabled={saving}>
              {saving ? 'Saving…' : 'Save payment'}
            </Button>
          </>
        }
      >
        {paying && (
          <div className="space-y-3">
            <FormDraft formKey={`client-payment-tab-${paying.id}`} data={form} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
            <MoneyInput label="Amount received (₹)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} min="0" />
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Payment date</label>
              <DateInput value={form.date} max={today()} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Payment mode</label>
              <SelectField value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="w-full">
                {MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Receipt number (optional, made up when empty)</label>
              <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="w-full" />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default ProjectPaymentsTab;
