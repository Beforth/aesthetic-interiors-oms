import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { agencyService } from '../../services/agencyService';
import { apiClient } from '../../services/apiClient';
import { isDebug } from '../../config/env';
import { useToast } from '../../context/ToastContext';
import { usePermission } from '../../hooks/usePermission';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { cn } from '../../lib/utils';
import Table from '../ui/Table';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Drawer from '../ui/Drawer';
import Input from '../ui/Input';
import Textarea from '../ui/Textarea';
import Select from '../ui/Select';
import SearchInput from '../ui/SearchInput';
import Spinner from '../ui/Spinner';
import ConfirmDialog from '../ui/ConfirmDialog';
import { EditIcon, TrashIcon, PhoneIcon, MailIcon, MapPinIcon } from '../ui/icons';
import FormDraft, { clearDraft, useDraftOpener } from './FormDraft';

/**
 * Agencies → Vendors: the shops and suppliers who sell material to the sites.
 * Add, edit and delete a vendor here; click one to see its records: every bill recorded against it, on which project,
 * what was paid and what is still owed. Vendor bills themselves are recorded on a project's Client Expense Bill tab
 * (or Payments → Pay → Vendors).
 *
 * A vendor is an agency with `kind: 'vendor'`, so the same server records and bills are used.
 */

const EMPTY = {
  name: '',
  trade: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  gstin: '',
  bankDetails: '',
  status: 'active',
  notes: '',
};
const STATUS = {
  active: ['bg-success/10 text-success ring-success/20', 'Active'],
  on_hold: ['bg-warning/10 text-warning ring-warning/20', 'On hold'],
  inactive: ['bg-muted text-muted-foreground ring-border', 'Inactive'],
};
const num = (v) => Number(v) || 0;

function StatusPill({ status }) {
  const [tone, label] = STATUS[status] || STATUS.active;
  return <span className={cn('inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', tone)}>{label}</span>;
}

function VendorForm({ isOpen, editing, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    if (!isOpen) return;
    setForm(editing ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, editing[k] ?? EMPTY[k]])) } : EMPTY);
  }, [isOpen, editing]);

  const draftKey = editing ? `edit-vendor-${editing.id}` : 'new-vendor';
  const save = async () => {
    if (!form.name.trim()) return toast.error('Enter the vendor name.');
    if (form.phone && !/^[0-9+\-\s]{7,20}$/.test(form.phone.trim())) return toast.error('Enter a valid phone number.');
    setSaving(true);
    try {
      const body = { ...form, name: form.name.trim(), kind: 'vendor', ownerName: form.contactPerson };
      if (editing) await agencyService.updateAgency(editing.id, body);
      else await agencyService.createAgency(body);
      clearDraft(draftKey);
      toast.success(editing ? `${body.name} updated` : `${body.name} added to vendors`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Could not save the vendor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={editing ? 'Edit vendor' : 'Add vendor'}
      subtitle="A shop or supplier who sells material to the sites."
      size="md"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add vendor'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormDraft formKey={draftKey} className="sm:col-span-2" data={form} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
        <Input label="Vendor name" value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Shree Plywood Traders" autoFocus />
        <Input label="What they supply" value={form.trade} onChange={(e) => set({ trade: e.target.value })} placeholder="e.g. Plywood, hardware" />
        <Input label="Contact person" value={form.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} />
        <Input label="Phone" value={form.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" />
        <Input label="Email (optional)" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
        <Input label="City" value={form.city} onChange={(e) => set({ city: e.target.value })} />
        <div className="sm:col-span-2">
          <Input label="Address" value={form.address} onChange={(e) => set({ address: e.target.value })} />
        </div>
        <Input label="GSTIN (optional)" value={form.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} maxLength={15} />
        <Select
          label="Status"
          value={form.status}
          onChange={(e) => set({ status: e.target.value })}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'on_hold', label: 'On hold' },
            { value: 'inactive', label: 'Inactive' },
          ]}
        />
        <div className="sm:col-span-2">
          <Textarea label="Bank details (optional)" rows={2} value={form.bankDetails} onChange={(e) => set({ bankDetails: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <Textarea label="Notes (optional)" rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </div>
      </div>
    </Modal>
  );
}

/** One vendor's details and every bill recorded against it. */
function VendorRecords({ vendor, onClose, onEdit }) {
  const [bills, setBills] = useState(null);

  useEffect(() => {
    if (!vendor) return;
    setBills(null);
    if (isDebug) {
      setBills([]);
      return;
    }
    apiClient
      .getAll('/payments/agency-payouts/', { agency: vendor.id })
      .then((rows) => setBills(Array.isArray(rows) ? rows : []))
      .catch(() => setBills([]));
  }, [vendor]);

  const live = (bills || []).filter((b) => b.approvalStatus !== 'rejected');
  const total = live.reduce((s, b) => s + num(b.billAmount), 0);
  const paid = live.reduce((s, b) => s + num(b.paidAmount), 0);

  return (
    <Drawer
      isOpen={Boolean(vendor)}
      onClose={onClose}
      size="half"
      title={vendor?.name}
      subtitle={vendor?.trade || 'Vendor'}
      footer={
        <Button size="sm" variant="outline" leadingIcon="edit" onClick={() => onEdit(vendor)}>
          Edit vendor
        </Button>
      }
    >
      {vendor && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-foreground">
            {vendor.contactPerson && <span>{vendor.contactPerson}</span>}
            {vendor.phone && (
              <a href={`tel:${vendor.phone}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                <PhoneIcon className="size-4" />
                {vendor.phone}
              </a>
            )}
            {vendor.email && (
              <a href={`mailto:${vendor.email}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                <MailIcon className="size-4" />
                {vendor.email}
              </a>
            )}
            {(vendor.address || vendor.city) && (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <MapPinIcon className="size-4" />
                {[vendor.address, vendor.city].filter(Boolean).join(', ')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              ['Billed', total, 'text-foreground'],
              ['Paid', paid, 'text-success'],
              ['Still owed', Math.max(0, total - paid), total - paid > 0 ? 'text-warning' : 'text-foreground'],
            ].map(([label, value, tone]) => (
              <div key={label} className="rounded-xl border border-border bg-card px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">{label}</p>
                <p className={cn('font-mono text-base font-semibold tabular-nums', tone)}>{formatCurrency(value)}</p>
              </div>
            ))}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-foreground">Records</h3>
            {bills === null ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : (
              <Table
                variant="clean"
                data={bills}
                keyField="id"
                emptyTitle="No bills yet"
                emptyDescription="Bills from this vendor are recorded on a project's Client Expense Bill tab, or on Payments → Pay → Vendors."
                columns={[
                  {
                    key: 'workStage',
                    header: 'Material / work',
                    render: (b) => (
                      <span>
                        <span className="block font-medium text-foreground">{b.workStage || 'Material'}</span>
                        <span className="block text-[11px] text-muted-foreground">{b.projectName || '—'}</span>
                      </span>
                    ),
                  },
                  { key: 'createdAt', header: 'Date', render: (b) => formatDate(b.paymentDate || b.createdAt) },
                  { key: 'invoiceNumber', header: 'Invoice', render: (b) => b.invoiceNumber || '—' },
                  { key: 'billAmount', header: 'Bill', align: 'right', render: (b) => <span className="font-mono">{formatCurrency(b.billAmount)}</span> },
                  { key: 'paidAmount', header: 'Paid', align: 'right', render: (b) => <span className="font-mono text-success">{formatCurrency(b.paidAmount)}</span> },
                  {
                    key: 'pendingBalance',
                    header: 'Owed',
                    align: 'right',
                    render: (b) => <span className="font-mono font-semibold">{formatCurrency(b.approvalStatus === 'rejected' ? 0 : b.pendingBalance)}</span>,
                  },
                ]}
              />
            )}
          </div>
          {vendor.notes && <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{vendor.notes}</p>}
        </div>
      )}
    </Drawer>
  );
}

export function VendorsPanel() {
  const toast = useToast();
  const canManage = usePermission('agencies.manage');
  const [vendors, setVendors] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [form, setForm] = useState(null); // { editing: vendor | null }
  useDraftOpener('new-vendor', 'Add vendor', () => setForm({ editing: null }));
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const all = await agencyService.getAllAgencies();
      setVendors((Array.isArray(all) ? all : []).filter((a) => a.kind === 'vendor'));
    } catch (err) {
      toast.error(err?.message || 'Could not load the vendors.');
      setVendors([]);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (vendors || [])
      .filter((v) => status === 'all' || (v.status || 'active') === status)
      .filter((v) => !q || [v.name, v.trade, v.contactPerson, v.phone, v.city].some((t) => String(t || '').toLowerCase().includes(q)))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [vendors, search, status]);

  const remove = async () => {
    setBusy(true);
    try {
      await agencyService.deleteAgency(deleting.id);
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err?.message || 'Could not delete the vendor.');
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Vendor',
      render: (v) => (
        <button type="button" onClick={() => setViewing(v)} className="cursor-pointer text-left">
          <span className="block font-semibold text-foreground hover:text-primary hover:underline">{v.name}</span>
          <span className="block text-xs text-muted-foreground">{v.trade || 'Material supplier'}</span>
        </button>
      ),
    },
    { key: 'contactPerson', header: 'Contact', render: (v) => v.contactPerson || v.ownerName || '—' },
    { key: 'phone', header: 'Phone', render: (v) => (v.phone ? <a href={`tel:${v.phone}`} className="text-primary hover:underline">{v.phone}</a> : '—') },
    { key: 'city', header: 'City', render: (v) => v.city || '—' },
    { key: 'status', header: 'Status', render: (v) => <StatusPill status={v.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (v) => (
        <div className="inline-flex items-center gap-1">
          <Button size="xs" variant="outline" onClick={() => setViewing(v)}>
            Records
          </Button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setForm({ editing: v })}
                aria-label={`Edit ${v.name}`}
                title="Edit"
                className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <EditIcon className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleting(v)}
                aria-label={`Delete ${v.name}`}
                title="Delete"
                className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <TrashIcon className="size-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sm:w-80">
          <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} onClear={() => setSearch('')} placeholder="Search vendor, material, phone…" />
        </div>
        <div className="w-40">
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'on_hold', label: 'On hold' },
              { value: 'inactive', label: 'Inactive' },
            ]}
          />
        </div>
        {canManage && (
          <Button size="sm" leadingIcon="plus" className="sm:ml-auto" onClick={() => setForm({ editing: null })}>
            Add vendor
          </Button>
        )}
      </div>

      <Table
        variant="clean"
        columns={columns}
        data={rows}
        keyField="id"
        loading={vendors === null}
        emptyTitle={search || status !== 'all' ? 'No vendor matches' : 'No vendors yet'}
        emptyDescription={search || status !== 'all' ? 'Try another search or status.' : 'Add the shops and suppliers you buy material from.'}
      />

      <VendorForm isOpen={Boolean(form)} editing={form?.editing || null} onClose={() => setForm(null)} onSaved={load} />
      <VendorRecords
        vendor={viewing}
        onClose={() => setViewing(null)}
        onEdit={(v) => {
          setViewing(null);
          setForm({ editing: v });
        }}
      />
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        title="Delete this vendor?"
        message={deleting ? `${deleting.name} will be removed from the vendor list. Bills already recorded stay on their projects.` : ''}
        confirmText="Delete"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

export default VendorsPanel;
