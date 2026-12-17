import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { portalService } from '../../services/portalService';
import { apiClient } from '../../services/apiClient';
import { agencyService } from '../../services/agencyService';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/formatters';
import Spinner from '../ui/Spinner';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import MoneyInput from '../ui/MoneyInput';
import DateInput from '../ui/DateInput';
import SelectField from '../ui/SelectField';
import Input from '../ui/Input';
import EmptyState from '../ui/EmptyState';
import ProjectExpenseBill from './ProjectExpenseBill';
import { BillFormModal, LabourFormModal, billDraftKey, labourDraftKey } from './PayoutForms';
import FormDraft, { clearDraft, useDraftOpener } from './FormDraft';

/**
 * The owner's "Client Expense Bill" tab on a project: every agency, vendor and labour cost (and the other expenses)
 * exactly as the client sees it, and where those bills are handled:
 *
 *  - "Add agency bill", "Add vendor bill", "Add labour" record a new cost;
 *  - each line has "Pay" / "Mark paid" and, for a bill, "Edit". A changed amount keeps the old one, so the client and
 *    the owner both see the history, and the owner can add the reason;
 *  - the eye hides a line from the client.
 *
 * Bills still waiting for approval are not on the client's bill yet; they are listed above it so they can be paid.
 * Money received from the client is on the Payments tab, never here.
 */

const MODES = ['Bank Transfer', 'UPI', 'Cheque', 'Cash'];
const today = () => new Date().toISOString().slice(0, 10);
const num = (value) => Number(value) || 0;

export function ProjectExpenseBillTab({ projectId, onOpenStages }) {
  const toast = useToast();
  const apiId = String(projectId).replace(/^P/i, '');
  const [bill, setBill] = useState(null);
  const [payouts, setPayouts] = useState({ bills: [], labour: [] });
  const [agencies, setAgencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [billKind, setBillKind] = useState(null); // 'agency' | 'vendor' while adding a bill
  const [editingBill, setEditingBill] = useState(null);
  const [addingLabour, setAddingLabour] = useState(false);
  const [paying, setPaying] = useState(null); // { kind: 'agency' | 'labour', row }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [costBill, bills, labour] = await Promise.all([
        portalService.getCostBill(projectId),
        apiClient.getAll('/payments/agency-payouts/', { project: apiId }).catch(() => []),
        apiClient.getAll('/payments/labour/', { project: apiId }).catch(() => []),
      ]);
      setBill(costBill);
      setPayouts({ bills: Array.isArray(bills) ? bills : [], labour: Array.isArray(labour) ? labour : [] });
    } catch (err) {
      setError(err?.message || 'Could not load the expense bill.');
    } finally {
      setLoading(false);
    }
  }, [projectId, apiId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    Promise.resolve(agencyService.getAllAgencies())
      .then((rows) => setAgencies(Array.isArray(rows) ? rows : []))
      .catch(() => setAgencies([]));
  }, []);

  // the record behind each line of the bill, so the line can be paid or edited
  const lookup = useMemo(() => {
    const byStage = new Map(payouts.bills.filter((b) => b.stageId).map((b) => [String(b.stageId), b]));
    const byBill = new Map(payouts.bills.map((b) => [String(b.id), b]));
    const byLabour = new Map(payouts.labour.map((l) => [String(l.id), l]));
    return { byStage, byBill, byLabour };
  }, [payouts]);

  // costs not on the client's bill yet: waiting for approval and nothing paid
  const waiting = useMemo(
    () => [
      ...payouts.bills
        .filter((b) => !b.stageId && b.approvalStatus !== 'approved' && b.approvalStatus !== 'rejected' && num(b.paidAmount) === 0)
        .map((row) => ({ kind: 'agency', row, label: row.workStage || 'Contract work', who: row.agencyName, amount: row.billAmount })),
      ...payouts.labour
        .filter((l) => !['approved', 'paid', 'rejected'].includes(l.status))
        .map((row) => ({ kind: 'labour', row, label: row.trade || 'Labour', who: row.employeeName, amount: row.amount })),
    ],
    [payouts]
  );

  useDraftOpener(billDraftKey('agency', apiId), 'Agency bill', () => setBillKind('agency'));
  useDraftOpener(billDraftKey('vendor', apiId), 'Vendor bill', () => setBillKind('vendor'));
  useDraftOpener(labourDraftKey(apiId), 'Labour payout', () => setAddingLabour(true));

  const openPay = (kind, row) => {
    setPaying({ kind, row });
    setForm({ amount: kind === 'agency' ? String(num(row.pendingBalance)) : '', date: today(), mode: MODES[0], reference: '' });
  };

  const savePayment = async () => {
    const { kind, row } = paying;
    setSaving(true);
    try {
      if (kind === 'agency') {
        const amount = num(form.amount);
        if (amount <= 0) throw new Error('Enter the amount paid.');
        if (amount > num(row.pendingBalance)) throw new Error(`Only ${formatCurrency(row.pendingBalance)} is still owed on this bill.`);
        await apiClient.post(`/payments/agency-payouts/${row.id}/payment/`, {
          amount,
          paymentDate: form.date,
          paymentMode: form.mode,
          transactionRef: form.reference,
        });
      } else {
        await apiClient.post(`/payments/labour/${row.id}/pay/`, { paidDate: form.date, paymentMode: form.mode });
      }
      clearDraft(`pay-${kind}-${row.id}`);
      toast.success('Payment recorded. The client sees it on the bill.');
      setPaying(null);
      await load();
    } catch (err) {
      toast.error(err?.message || 'Could not record the payment.');
    } finally {
      setSaving(false);
    }
  };

  const toggleHidden = async (item) => {
    setBusyId(item.id);
    try {
      setBill(await portalService.setCostHidden(projectId, item.source, item.sourceId, !item.hidden));
      toast.success(item.hidden ? `${item.label} is shown to the client again` : `${item.label} is hidden from the client`);
    } catch (err) {
      toast.error(err?.message || 'Could not change what the client sees.');
    } finally {
      setBusyId(null);
    }
  };

  const saveReason = async (revisionId, reason) => {
    try {
      await portalService.setRevisionReason(revisionId, reason);
      setBill(
        (previous) =>
          previous && {
            ...previous,
            sections: previous.sections.map((section) => ({
              ...section,
              items: section.items.map((item) => ({
                ...item,
                revisions: item.revisions.map((rev) => (rev.id === revisionId ? { ...rev, reason } : rev)),
              })),
            })),
          }
      );
      toast.success('Reason saved. The client can see it now.');
    } catch (err) {
      toast.error(err?.message || 'Could not save the reason.');
      throw err;
    }
  };

  // the buttons on one line of the bill
  const renderActions = (item) => {
    const buttons = [];
    if (item.source === 'stage' || item.source === 'agency_bill') {
      const row = item.source === 'stage' ? lookup.byStage.get(String(item.sourceId)) : lookup.byBill.get(String(item.sourceId));
      if (row && num(row.pendingBalance) > 0 && row.approvalStatus !== 'rejected') {
        buttons.push(
          <Button key="pay" size="xs" onClick={() => openPay('agency', row)}>
            Pay
          </Button>
        );
      }
      if (item.source === 'agency_bill' && row) {
        buttons.push(
          <Button key="edit" size="xs" variant="outline" leadingIcon="edit" onClick={() => setEditingBill(row)}>
            Edit
          </Button>
        );
      }
      if (item.source === 'stage' && onOpenStages) {
        buttons.push(
          <Button key="stage" size="xs" variant="ghost" onClick={onOpenStages} title="The amount of a stage is changed on Stages & Timeline">
            Change
          </Button>
        );
      }
    }
    if (item.source === 'labour') {
      const row = lookup.byLabour.get(String(item.sourceId));
      if (row && row.status !== 'paid') {
        buttons.push(
          <Button key="paid" size="xs" onClick={() => openPay('labour', row)}>
            Mark paid
          </Button>
        );
      }
    }
    return buttons.length ? <div className="inline-flex items-center gap-1.5">{buttons}</div> : null;
  };

  if (loading && !bill) {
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
        title="Expense bill unavailable"
        description={error}
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-xs text-muted-foreground">
          This is the bill the client sees. Agency and employee names are never shown to them. Use the eye to hide a line, and add a
          reason under any changed amount.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" leadingIcon="plus" onClick={() => setBillKind('agency')}>
            Agency bill
          </Button>
          <Button variant="outline" size="sm" leadingIcon="plus" onClick={() => setBillKind('vendor')}>
            Vendor bill
          </Button>
          <Button variant="outline" size="sm" leadingIcon="plus" onClick={() => setAddingLabour(true)}>
            Labour
          </Button>
        </div>
      </div>

      {waiting.length > 0 && (
        <section className="rounded-2xl border border-warning/30 bg-warning/5 px-4 py-3">
          <p className="text-xs font-semibold text-foreground">
            Waiting for approval · not on the client's bill yet ({waiting.length})
          </p>
          <ul className="mt-2 divide-y divide-warning/20">
            {waiting.map(({ kind, row, label, who, amount }) => (
              <li key={`${kind}-${row.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                <span className="min-w-0 flex-1 text-[13px] text-foreground">
                  <span className="font-medium">{label}</span>
                  <span className="text-muted-foreground"> · {who}</span>
                </span>
                <span className="font-mono text-[13px] font-semibold tabular-nums">{formatCurrency(amount)}</span>
                {kind === 'agency' ? (
                  <span className="inline-flex gap-1.5">
                    <Button size="xs" onClick={() => openPay('agency', row)}>
                      Pay
                    </Button>
                    <Button size="xs" variant="outline" leadingIcon="edit" onClick={() => setEditingBill(row)}>
                      Edit
                    </Button>
                  </span>
                ) : (
                  <Button size="xs" onClick={() => openPay('labour', row)}>
                    Mark paid
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ProjectExpenseBill
        bill={bill}
        editable
        busyId={busyId}
        onToggleHidden={toggleHidden}
        onSaveReason={saveReason}
        renderActions={renderActions}
      />

      <BillFormModal
        isOpen={Boolean(billKind) || Boolean(editingBill)}
        kind={editingBill ? (editingBill.agencyKind === 'vendor' ? 'vendor' : 'agency') : billKind || 'agency'}
        bill={editingBill}
        agencies={agencies}
        projectId={apiId}
        onClose={() => {
          setBillKind(null);
          setEditingBill(null);
        }}
        onSaved={load}
      />
      <LabourFormModal isOpen={addingLabour} projectId={apiId} onClose={() => setAddingLabour(false)} onSaved={load} />

      <Modal
        isOpen={Boolean(paying)}
        onClose={() => !saving && setPaying(null)}
        title={paying?.kind === 'agency' ? 'Record a payment' : 'Mark labour paid'}
        subtitle={
          paying
            ? paying.kind === 'agency'
              ? `${paying.row.workStage || 'Contract work'} · ${paying.row.agencyName} · ${formatCurrency(paying.row.pendingBalance)} still owed`
              : `${paying.row.employeeName} · ${formatCurrency(paying.row.amount)}`
            : ''
        }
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
            <FormDraft formKey={`pay-${paying.kind}-${paying.row.id}`} data={form} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
            {paying.kind === 'agency' && (
              <MoneyInput label="Amount paid now (₹)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} min="0" />
            )}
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
            {paying.kind === 'agency' && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Transaction / cheque reference (optional)</label>
                <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="w-full" />
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default ProjectExpenseBillTab;
