import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { paymentService } from '../../services/paymentService';
import { isDebug } from '../../config/env';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../lib/utils';
import { formatCurrency, formatDate } from '../../utils/formatters';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import DateInput from '../ui/DateInput';
import SelectField from '../ui/SelectField';
import Select from '../ui/Select';
import MobileFilters from '../ui/MobileFilters';
import Input from '../ui/Input';
import Spinner from '../ui/Spinner';
import EmptyState from '../ui/EmptyState';
import ConfirmDialog from '../ui/ConfirmDialog';
import Pagination from '../ui/Pagination';
import Table from '../ui/Table';
import { usePagedRows } from '../../hooks/usePagedRows';
import { PAYMENT_MODES } from './PayoutForms';

/**
 * Payments → Pay → Labour: every labour payout, with its own filters. Approve one, mark it paid, or delete a mistake.
 * New payouts come from the page's "Record labour payout" button (LabourFormModal); `reloadKey` refreshes the list.
 */

const STATUS = {
  pending: ['To approve', 'bg-muted text-muted-foreground border-border'],
  approved: ['To pay', 'bg-warning/10 text-warning border-warning/20'],
  paid: ['Paid', 'bg-success/10 text-success border-success/20'],
  rejected: ['Rejected', 'bg-destructive/10 text-destructive border-destructive/20'],
};
const today = () => new Date().toISOString().slice(0, 10);
const plainId = (value) => String(value ?? '').replace(/^[a-z]/i, '');

export function LabourPayoutsPanel({ projects = [], reloadKey = 0, initialProject = 'all' }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [project, setProject] = useState(initialProject === 'all' ? 'all' : plainId(initialProject));
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [paying, setPaying] = useState(null);
  const [payForm, setPayForm] = useState({ date: today(), mode: 'Cash' });
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = isDebug() ? await paymentService.getLabourPayouts() : await apiClient.getAll('/payments/labour/');
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || 'Could not load labour payouts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => project === 'all' || plainId(r.projectId) === project)
      .filter((r) => status === 'all' || r.status === status)
      .filter((r) => !q || `${r.employeeName} ${r.trade} ${r.projectName} ${r.voucherNumber}`.toLowerCase().includes(q));
  }, [rows, project, status, search]);
  const { pageRows, pagination, needed } = usePagedRows(shown);
  const payoutActions = (row) => (
    <div className="flex justify-end gap-1.5">
      {row.status === 'pending' && (
        <Button size="sm" variant="outline" onClick={() => approve(row)} disabled={busy}>
          Approve
        </Button>
      )}
      {(row.status === 'pending' || row.status === 'approved') && (
        <Button
          size="sm"
          onClick={() => {
            setPaying(row);
            setPayForm({ date: today(), mode: 'Cash' });
          }}
          disabled={busy}
        >
          Mark paid
        </Button>
      )}
      {row.status !== 'paid' && (
        <Button size="sm" variant="ghost" onClick={() => setDeleting(row)} disabled={busy}>
          Delete
        </Button>
      )}
    </div>
  );
  // phone list: the person paid is the line, the status beside it, the rest opens on a tap
  const phoneColumns = [
    { key: 'employeeName', header: 'Employee' },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const [label, tone] = STATUS[row.status] || STATUS.pending;
        return <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold', tone)}>{label}</span>;
      },
    },
    { key: 'trade', header: 'Trade', render: (row) => `${row.trade || 'Labour'}${row.voucherNumber ? ` · ${row.voucherNumber}` : ''}` },
    { key: 'projectName', header: 'Project' },
    { key: 'work', header: 'Work', render: (row) => `${Number(row.units) || 0} ${row.unitLabel} × ${formatCurrency(row.rate)}` },
    { key: 'amount', header: 'Amount', render: (row) => formatCurrency(row.amount) },
    { key: 'paidDate', header: 'Paid on', render: (row) => (row.paidDate ? formatDate(row.paidDate) : '—') },
    { key: 'actions', header: 'Actions', render: payoutActions },
  ];

  const totals = useMemo(() => {
    const live = shown.filter((r) => r.status !== 'rejected');
    const total = live.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const paid = live.filter((r) => r.status === 'paid').reduce((s, r) => s + (Number(r.amount) || 0), 0);
    return { total, paid, due: total - paid, employees: new Set(live.map((r) => r.employeeName)).size };
  }, [shown]);

  const act = async (work, message) => {
    setBusy(true);
    try {
      await work();
      toast.success(message);
      await load();
      return true;
    } catch (err) {
      toast.error(err?.message || 'That did not work.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const approve = (row) =>
    act(
      () => (isDebug() ? paymentService.updateLabourPayout(row.id, { status: 'approved' }) : apiClient.patch(`/payments/labour/${row.id}/`, { status: 'approved' })),
      `${row.employeeName}'s payout approved`
    );

  const pay = async () => {
    const ok = await act(
      () =>
        isDebug()
          ? paymentService.payLabourPayout(paying.id, { paidDate: payForm.date, paymentMode: payForm.mode })
          : apiClient.post(`/payments/labour/${paying.id}/pay/`, { paidDate: payForm.date, paymentMode: payForm.mode }),
      `Paid ${paying.employeeName}`
    );
    if (ok) setPaying(null);
  };

  const remove = async () => {
    const ok = await act(
      () => (isDebug() ? paymentService.deleteLabourPayout(deleting.id) : apiClient.delete(`/payments/labour/${deleting.id}/`)),
      'Payout deleted'
    );
    if (ok) setDeleting(null);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Total labour', formatCurrency(totals.total), ''],
          ['Paid', formatCurrency(totals.paid), 'text-success'],
          ['Still to pay', formatCurrency(totals.due), 'text-warning'],
          ['Employees', totals.employees, ''],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground">{label}</p>
            <p className={cn('font-mono text-lg font-semibold text-foreground', tone)}>{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 lg:flex-none">
          <Input placeholder="Search employee, trade or voucher…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 w-full text-xs lg:w-60" />
        </div>
        <MobileFilters active={(project !== 'all' ? 1 : 0) + (status !== 'all' ? 1 : 0)}>
        <div className="w-48">
          <Select
            aria-label="Project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            options={[{ value: 'all', label: 'All Project Sites' }, ...projects.map((p) => ({ value: plainId(p.id), label: p.name }))]}
            className="h-9 text-xs"
          />
        </div>
        <div className="w-40">
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'pending', label: 'To approve' },
              { value: 'approved', label: 'To pay' },
              { value: 'paid', label: 'Paid' },
              { value: 'rejected', label: 'Rejected' },
            ]}
            className="h-9 text-xs"
          />
        </div>
        </MobileFilters>
        <span className="w-full text-right text-xs text-muted-foreground lg:ml-auto lg:w-auto lg:text-left">{shown.length} payouts</span>

      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {loading && rows.length === 0 ? (
          <div className="flex justify-center py-14">
            <Spinner />
          </div>
        ) : error ? (
          <div className="p-5">
            <EmptyState icon="warning" title="Labour payouts unavailable" description={error} action={<Button variant="outline" size="sm" onClick={load}>Try again</Button>} />
          </div>
        ) : shown.length === 0 ? (
          <div className="p-5">
            <EmptyState icon="folder" title="No labour payouts" description="Record one with “Record labour payout”." />
          </div>
        ) : (
          <>
          {/* phones: the shared compact list (tap a payout for its details) */}
          <Table className="md:hidden" variant="clean" columns={phoneColumns} data={pageRows} pagination={false} />
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border text-left text-[11px] font-medium text-muted-foreground">
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Work</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {pageRows.map((row) => {
                  const [label, tone] = STATUS[row.status] || STATUS.pending;
                  return (
                    <tr key={row.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-foreground">{row.employeeName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {row.trade || 'Labour'}
                          {row.voucherNumber ? ` · ${row.voucherNumber}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{row.projectName}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {Number(row.units) || 0} {row.unitLabel} × {formatCurrency(row.rate)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-foreground">{formatCurrency(row.amount)}</td>
                      <td className="px-4 py-2.5">
                        <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold', tone)}>{label}</span>
                        {row.paidDate && <p className="mt-0.5 text-[10px] text-muted-foreground">{formatDate(row.paidDate)}</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        {payoutActions(row)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {needed && (
            <div className="border-t border-border p-3">
              <Pagination {...pagination} />
            </div>
          )}
          </>
        )}
      </div>

      <Modal
        isOpen={Boolean(paying)}
        onClose={() => !busy && setPaying(null)}
        title="Mark labour payout paid"
        size="sm"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPaying(null)} disabled={busy}>
              Cancel
            </Button>
            <Button size="sm" onClick={pay} disabled={busy}>
              {busy ? 'Saving…' : 'Save payment'}
            </Button>
          </>
        }
      >
        {paying && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              {paying.employeeName} · {paying.projectName} · <span className="font-mono text-foreground">{formatCurrency(paying.amount)}</span>
            </p>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Paid on</label>
              <DateInput value={payForm.date} max={today()} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} className="w-full" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Mode</label>
              <SelectField value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })} className="w-full">
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
        title="Delete labour payout"
        message={deleting ? `Delete ${deleting.employeeName}'s payout of ${formatCurrency(deleting.amount)}?` : ''}
        confirmText="Delete"
        loading={busy}
      />
    </div>
  );
}

export default LabourPayoutsPanel;
