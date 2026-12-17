import React, { useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/formatters';
import { compressImage } from '../../utils/dsr';
import { Button } from '../ui/Button';
import { PlusIcon, SaveIcon, ArrowLeftIcon } from '../ui/icons';
import DateInput from '../ui/DateInput';
import MoneyInput from '../ui/MoneyInput';
import SelectField from '../ui/SelectField';
import FileDrop from '../ui/FileDrop';
import Input from '../ui/Input';
import FormDraft, { clearDraft } from './FormDraft';

export const PAYMENT_OPTIONS = ['Cash', 'Card', 'UPI', 'Net Banking', 'Cheque'];

export const CATEGORY_OPTIONS = ['Software', 'Office', 'Travel', 'Subscriptions', 'Site Materials', 'Food & Welfare', 'Other'];

const newPayment = () => ({
  title: '',
  paymentMethod: 'Cash',
  category: 'Software',
  amount: '',
  otherCategory: '',
  receiptName: '',
  receiptUrl: '',
});

const labelClass = 'block text-[11px] font-medium text-muted-foreground mb-1';

/**
 * The "Add Expense" form: who and when, then one or more payments (title, amount, method, category and a
 * receipt). The same screen for every role, so it lives here once; who the expense can be for is passed in.
 * Choosing the category "Other" asks for it in words, and those words are saved as the category.
 *
 * The project is optional: an expense tagged to a project appears on that project's client expense bill once approved.
 *
 * `onSubmit({ employee, date, project, payments })` does the saving and throws if it fails (`project` is an id or '').
 */
export function AddExpenseView({ employeeOptions, projectOptions = [], onBack, onSubmit }) {
  const toast = useToast();
  const [form, setForm] = useState({
    employee: employeeOptions[0]?.value || '',
    date: new Date().toISOString().split('T')[0],
    project: '',
  });
  const [payments, setPayments] = useState([newPayment()]);
  const [saving, setSaving] = useState(false);

  const total = useMemo(() => payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0), [payments]);

  const update = (index, field, value) =>
    setPayments((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });

  const attachReceipt = async (index, files) => {
    if (!files || files.length === 0) return;
    try {
      const processed = await compressImage(files[0], 1200, 0.85);
      setPayments((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], receiptName: processed.name, receiptUrl: processed.url };
        return next;
      });
      toast.success(`Attached receipt: ${processed.name}`);
    } catch {
      toast.error('Could not process receipt file');
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (payments.length === 0 || !payments.some((p) => Number(p.amount) > 0)) {
      toast.error('Please enter at least one valid payment amount');
      return;
    }
    if (payments.some((p) => p.category === 'Other' && !p.otherCategory.trim())) {
      toast.error('Please write the category for "Other"');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        ...form,
        payments: payments.map((p) => {
          const category = p.category === 'Other' ? p.otherCategory.trim() : p.category;
          // Title is optional: a blank one falls back to the category, since the backend stores a non-empty title.
          return { ...p, category, title: p.title.trim() || category || 'Expense' };
        }),
      });
      clearDraft('new-expense');
    } catch (err) {
      toast.error(err?.message || 'Failed to save expense claim');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-16 animate-in fade-in duration-200">
      {/* Back navigation header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-page-back onClick={onBack}
          className="p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <ArrowLeftIcon className="size-4" />
        </button>
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Add Expense</h1>
          <p className="text-xs text-muted-foreground">Log a new team expense</p>
        </div>
      </div>

      <form onSubmit={save} className="space-y-4">
        <FormDraft
          formKey="new-expense"
          data={{ form, payments: payments.map(({ receiptName, receiptUrl, ...payment }) => payment) }}
          onRestore={(saved) => {
            setForm((prev) => ({ ...prev, ...saved.form }));
            setPayments(saved.payments.map((payment) => ({ ...newPayment(), ...payment })));
          }}
        />
        <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Employee</label>
              <SelectField
                value={form.employee}
                onChange={(e) => setForm({ ...form, employee: e.target.value })}
                disabled={employeeOptions.length === 1}
                className="w-full"
              >
                {employeeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label className={labelClass}>Date *</label>
              <DateInput required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full" />
            </div>
            <div>
              <label className={labelClass}>Project</label>
              <SelectField value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })} className="w-full">
                <option value="">No project (office / general)</option>
                {projectOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
              <p className="mt-1 text-[10px] text-muted-foreground">Shown on that project's expense bill to the client once approved.</p>
            </div>
          </div>

          {payments.map((p, idx) => (
            <div key={idx} className="border-t border-border pt-4 space-y-3">
              {payments.length > 1 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Payment {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-xs text-destructive hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className={labelClass}>Title</label>
                  <Input
                    type="text"
                    placeholder="e.g. Client dinner"
                    value={p.title}
                    onChange={(e) => update(idx, 'title', e.target.value)}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className={labelClass}>Amount (₹) *</label>
                  <MoneyInput min="0" placeholder="0" value={p.amount} onChange={(e) => update(idx, 'amount', e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Payment Method *</label>
                  <SelectField value={p.paymentMethod} onChange={(e) => update(idx, 'paymentMethod', e.target.value)} className="w-full">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <div>
                  <label className={labelClass}>Category *</label>
                  <SelectField value={p.category} onChange={(e) => update(idx, 'category', e.target.value)} className="w-full">
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </SelectField>
                </div>
                {p.category === 'Other' && (
                  <div>
                    <label className={labelClass}>Write the category *</label>
                    <Input
                      type="text"
                      autoFocus
                      maxLength={120}
                      placeholder="e.g. Courier charges"
                      value={p.otherCategory}
                      onChange={(e) => update(idx, 'otherCategory', e.target.value)}
                      className="w-full"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className={labelClass}>Receipt / Proof</label>
                <FileDrop accept="image/*" hint="Drop the receipt here or click to choose" onFile={(files) => attachReceipt(idx, files)} />
                {p.receiptName ? <p className="mt-1 text-[11px] text-muted-foreground">Attached: {p.receiptName}</p> : null}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPayments((prev) => [...prev, newPayment()])}
              className="flex items-center gap-1.5"
            >
              <PlusIcon className="size-3.5" />
              <span>Add another payment</span>
            </Button>
            <div className="flex items-center gap-4">
              <span className="text-xs text-muted-foreground">
                Total <span className="ml-1 font-mono text-base font-bold text-foreground">{formatCurrency(total)}</span>
              </span>
              <Button type="submit" variant="primary" size="sm" loading={saving} className="flex items-center gap-1.5">
                <SaveIcon className="size-4" />
                <span>Save Expense</span>
              </Button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export default AddExpenseView;
