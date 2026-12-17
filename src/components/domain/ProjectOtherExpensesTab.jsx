import React, { useCallback, useEffect, useState } from 'react';
import { portalService } from '../../services/portalService';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../lib/utils';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { compressImage } from '../../utils/dsr';
import { openDataUrl } from '../../utils/openDataUrl';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Input from '../ui/Input';
import MoneyInput from '../ui/MoneyInput';
import FileDrop from '../ui/FileDrop';
import Spinner from '../ui/Spinner';
import EmptyState from '../ui/EmptyState';
import ConfirmDialog from '../ui/ConfirmDialog';
import { EditIcon, TrashIcon, ReceiptIcon, HistoryIcon } from '../ui/icons';
import FormDraft, { clearDraft, useDraftOpener } from './FormDraft';

/**
 * A project's "Other Expenses" tab: any cost that is not a stage, an agency or vendor bill or labour (transport,
 * permits, cleaning, a small purchase...). Record one with a name, an amount and, if there is one, a receipt or photo.
 *
 * Each one goes on the client's expense bill at once, as "Other expenses". Changing an amount keeps the old amount,
 * with the reason, so the client and the owner both see what changed. Deleting takes it off the bill.
 */

const MAX_RECEIPT_BYTES = 1.8 * 1024 * 1024; // the server takes requests up to 2.5 MB
const empty = { name: '', amount: '', receipt: '', receiptName: '', reason: '' };

function ExpenseModal({ isOpen, editing, projectId, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [receiptTouched, setReceiptTouched] = useState(false);
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    if (!isOpen) return;
    setReceiptTouched(false);
    setForm(editing ? { ...empty, name: editing.name, amount: String(editing.amount), receiptName: editing.receiptName } : empty);
  }, [isOpen, editing]);

  const draftKey = editing ? `edit-project-expense-${editing.id}` : `new-project-expense-${projectId}`;
  const amountChanged = editing && Number(form.amount) !== Number(editing.amount);
  const hasReceipt = form.receipt || (editing?.hasReceipt && !receiptTouched);

  const attach = async ([file]) => {
    if (!file) return;
    try {
      const done = await compressImage(file);
      if (done.size > MAX_RECEIPT_BYTES) {
        toast.error('That file is too large. Use a photo or a PDF under 1.8 MB.');
        return;
      }
      setReceiptTouched(true);
      set({ receipt: done.url, receiptName: file.name });
    } catch {
      toast.error('Could not read that file.');
    }
  };

  const save = async () => {
    const amount = Number(form.amount) || 0;
    if (!form.name.trim()) return toast.error('Give the expense a name.');
    if (amount <= 0) return toast.error('Enter the amount spent.');
    const body = { name: form.name.trim(), amount };
    if (!editing || receiptTouched) Object.assign(body, { receipt: form.receipt, receiptName: form.receiptName });
    if (amountChanged && form.reason.trim()) body.reason = form.reason.trim();
    setSaving(true);
    try {
      if (editing) await portalService.updateOtherExpense(editing.id, body);
      else await portalService.addOtherExpense(projectId, body);
      clearDraft(draftKey);
      toast.success(editing ? 'Expense updated. The client sees the change.' : 'Expense recorded. The client can see it now.');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Could not save the expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={editing ? 'Edit expense' : 'Record expense'}
      subtitle="It shows on the client's expense bill."
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Record'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormDraft formKey={draftKey} data={{ name: form.name, amount: form.amount, reason: form.reason }} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
        <Input
          label="Expense name"
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="e.g. Transport of material"
          maxLength={150}
          autoFocus
        />
        <MoneyInput label="Amount (₹)" value={form.amount} onChange={(e) => set({ amount: e.target.value })} min="0" />
        {amountChanged && (
          <Input
            label="Why did the amount change? (optional)"
            value={form.reason}
            onChange={(e) => set({ reason: e.target.value })}
            placeholder="The client sees this next to the old amount"
            maxLength={255}
          />
        )}
        <div>
          <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">Receipt or photo (optional)</p>
          {hasReceipt ? (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-2">
              {form.receipt?.startsWith('data:image/') ? (
                <img src={form.receipt} alt="Receipt" className="size-9 rounded object-cover" />
              ) : (
                <span className="grid size-9 place-items-center rounded bg-muted text-muted-foreground">
                  <ReceiptIcon className="size-4" />
                </span>
              )}
              <span className="flex-1 truncate text-xs font-medium text-foreground">{form.receiptName || 'Receipt attached'}</span>
              <button
                type="button"
                aria-label="Remove receipt"
                onClick={() => {
                  setReceiptTouched(true);
                  set({ receipt: '', receiptName: '' });
                }}
                className="cursor-pointer p-1.5 text-muted-foreground hover:text-destructive"
              >
                <TrashIcon className="size-4" />
              </button>
            </div>
          ) : (
            <FileDrop accept="image/*,application/pdf" hint="Take a photo or choose the receipt (image or PDF)" onFile={attach} />
          )}
        </div>
      </div>
    </Modal>
  );
}

export function ProjectOtherExpensesTab({ projectId }) {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // { editing: row | null }
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [openHistory, setOpenHistory] = useState(null);
  useDraftOpener(`new-project-expense-${projectId}`, 'Record expense', () => setModal({ editing: null }));

  const load = useCallback(async () => {
    setError('');
    try {
      const list = await portalService.listOtherExpenses(projectId);
      setRows(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err?.message || 'Could not load the expenses.');
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const viewReceipt = async (row) => {
    try {
      const { receipt } = await portalService.getOtherExpenseReceipt(row.id);
      openDataUrl(receipt);
    } catch (err) {
      toast.error(err?.message || 'Could not open the receipt.');
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await portalService.deleteOtherExpense(deleting.id);
      toast.success(`${deleting.name} deleted. It is off the client's bill.`);
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err?.message || 'Could not delete the expense.');
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <EmptyState
        icon="warning"
        title="Expenses unavailable"
        description={error}
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Try again
          </Button>
        }
      />
    );
  }
  if (!rows) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  const total = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
        <div>
          <p className="text-xs text-muted-foreground">Other expenses on this project</p>
          <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {formatCurrency(total)}
            <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">
              {rows.length} {rows.length === 1 ? 'expense' : 'expenses'}
            </span>
          </p>
        </div>
        <Button size="md" leadingIcon="plus" onClick={() => setModal({ editing: null })}>
          Record expense
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
            <ReceiptIcon className="size-6" />
          </span>
          <p className="mt-3 text-sm font-semibold text-foreground">No other expenses yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Transport, permits, cleaning, a small purchase: anything not paid through a stage, a bill or labour. The client sees
            each one on their expense bill.
          </p>
          <Button size="sm" className="mt-4" leadingIcon="plus" onClick={() => setModal({ editing: null })}>
            Record the first one
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {rows.map((row) => {
            const revised = row.revisions?.length > 0;
            const open = openHistory === row.id;
            return (
              <li key={row.id} className="px-4 py-3.5 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground sm:grid">
                    <ReceiptIcon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{row.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDate(row.date)}
                      {row.recordedBy ? ` · by ${row.recordedBy}` : ''}
                      {revised && (
                        <button
                          type="button"
                          onClick={() => setOpenHistory(open ? null : row.id)}
                          className="ml-2 inline-flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline"
                        >
                          <HistoryIcon className="size-3" />
                          {open ? 'Hide changes' : `Changed ${row.revisions.length}×`}
                        </button>
                      )}
                    </p>
                  </div>
                  <p className="font-mono text-base font-semibold tabular-nums text-foreground">{formatCurrency(row.amount)}</p>
                  <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                    {row.hasReceipt ? (
                      <Button variant="outline" size="xs" leadingIcon="eye" onClick={() => viewReceipt(row)}>
                        Receipt
                      </Button>
                    ) : (
                      <span className="px-2 text-[11px] text-muted-foreground">No receipt</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setModal({ editing: row })}
                      aria-label={`Edit ${row.name}`}
                      title="Edit"
                      className="grid size-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <EditIcon className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(row)}
                      aria-label={`Delete ${row.name}`}
                      title="Delete"
                      className="grid size-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </div>
                </div>
                {open && (
                  <ul className="mt-2.5 space-y-1 rounded-lg bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground sm:ml-14">
                    {row.revisions.map((rev) => (
                      <li key={rev.id}>
                        <span className="font-mono line-through">{formatCurrency(rev.oldAmount)}</span> →{' '}
                        <span className={cn('font-mono font-semibold text-foreground')}>{formatCurrency(rev.newAmount)}</span> on{' '}
                        {formatDate(rev.date)}
                        {rev.byName ? ` by ${rev.byName}` : ''}
                        {rev.reason ? <span className="text-foreground"> · “{rev.reason}”</span> : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ExpenseModal
        isOpen={Boolean(modal)}
        editing={modal?.editing || null}
        projectId={projectId}
        onClose={() => setModal(null)}
        onSaved={load}
      />
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        title="Delete this expense?"
        message={deleting ? `${deleting.name} (${formatCurrency(deleting.amount)}) will be taken off the client's bill.` : ''}
        confirmText="Delete"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

export default ProjectOtherExpensesTab;
