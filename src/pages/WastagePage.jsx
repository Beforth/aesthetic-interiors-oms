import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Alert from '../components/ui/Alert';
import Button from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { DetailList } from '../components/ui/DetailList';
import Drawer from '../components/ui/Drawer';
import FileDrop from '../components/ui/FileDrop';
import Input from '../components/ui/Input';
import PageHeader from '../components/ui/PageHeader';
import { Select } from '../components/ui/Select';
import SearchInput from '../components/ui/SearchInput';
import Spinner from '../components/ui/Spinner';
import Table from '../components/ui/Table';
import Tabs from '../components/ui/Tabs';
import Textarea from '../components/ui/Textarea';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePagination } from '../hooks/usePagination';
import { wastageService } from '../services/wastageService';
import { compressImage } from '../utils/dsr';
import { formatDate } from '../utils/formatters';
import { formatRupees } from '../utils/money';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';

// who can have wasted it; there is no site labour (the company has none). Older records may still say 'labour'.
const WASTED_BY = [
  { value: 'employee', label: 'Employee' },
  { value: 'agency', label: 'Agency' },
];
const byLabel = (value) => WASTED_BY.find((option) => option.value === value)?.label || (value === 'labour' ? 'Site labour' : value);
const quantityText = (row) => `${row.quantity} ${row.unit}`;
const timeText = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const EMPTY = {
  item: '', quantity: '', unit: 'pieces', wastedByType: 'employee', projectId: '', cost: '', reason: '', photo: '', photoName: '',
};

/** The "Record wastage" form. The date, the time and who recorded it are added by the server. */
function WastageForm({ isOpen, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [options, setOptions] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((old) => ({ ...old, ...patch }));

  useEffect(() => {
    if (!isOpen) return undefined;
    let alive = true;
    setForm(EMPTY);
    setError('');
    wastageService
      .options()
      .then((data) => alive && setOptions(data))
      .catch((cause) => alive && setError(cause?.message || 'Could not load the form.'));
    return () => {
      alive = false;
    };
  }, [isOpen]);

  const attach = async (files) => {
    if (!files?.length) return;
    try {
      // a data URL of at most 1.5 MB is accepted, so a photo straight from the phone's camera is made smaller first
      let photo = await compressImage(files[0], 1200, 0.8);
      if (photo.url.length > 1_400_000) photo = await compressImage(files[0], 800, 0.6);
      if (!/^data:image\/(jpeg|png|webp);/.test(photo.url)) throw new Error('not a picture');
      set({ photo: photo.url, photoName: photo.name });
    } catch {
      toast.error('Choose a photo (JPG, PNG or WebP).');
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.item.trim()) return setError('Write what was wasted.');
    if (!(Number(form.quantity) > 0)) return setError('Enter the quantity that was wasted.');
    setError('');
    setSaving(true);
    try {
      await wastageService.create({
        item: form.item.trim(),
        quantity: form.quantity,
        unit: form.unit,
        wastedByType: form.wastedByType,
        projectId: form.projectId || null,
        cost: form.cost === '' ? null : form.cost,
        reason: form.reason.trim(),
        photo: form.photo,
      });
      clearDraft('new-wastage');
      toast.success('Wastage recorded');
      onSaved();
    } catch (cause) {
      setError(cause?.message || 'Could not save this record.');
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const toOptions = (values) => (values || []).map((value) => ({ value, label: value }));

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Record wastage"
      subtitle="The date and time are saved automatically"
      size="half"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="wastage-form" disabled={saving || !options}>{saving ? 'Saving…' : 'Save'}</Button>
        </>
      }
    >
      <form id="wastage-form" onSubmit={save} noValidate className="space-y-4 py-1">
        <FormDraft formKey="new-wastage" data={{ ...form, photo: undefined, photoName: undefined }} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
        {error && <Alert type="danger" title="Please check">{error}</Alert>}
        <Input label="What was wasted?" required value={form.item} maxLength={255} placeholder="For example: floor tiles" onChange={(e) => set({ item: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Quantity" required type="number" inputMode="decimal" min="0" step="any" value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} />
          <Select label="Unit" value={form.unit} onChange={(e) => set({ unit: e.target.value })} options={toOptions(options?.units || [form.unit])} />
        </div>
        <Select label="Wasted by" required value={form.wastedByType} onChange={(e) => set({ wastedByType: e.target.value })} options={WASTED_BY} />
        <Select
          label="Project (optional)"
          value={form.projectId}
          placeholder="No project"
          onChange={(e) => set({ projectId: e.target.value })}
          options={[{ value: '', label: 'No project' }, ...(options?.projects || []).map((project) => ({ value: project.id, label: project.name }))]}
        />
        <Input label="Approximate cost in ₹ (optional)" type="number" inputMode="decimal" min="0" step="any" value={form.cost} onChange={(e) => set({ cost: e.target.value })} />
        <Textarea label="Reason (optional)" rows={3} maxLength={2000} value={form.reason} onChange={(e) => set({ reason: e.target.value })} />
        <div>
          <p className="mb-1.5 text-sm font-medium text-foreground">Photo (optional)</p>
          {form.photo ? (
            <div className="flex items-center gap-3 rounded-lg border border-border p-2">
              <img src={form.photo} alt="Wasted material" className="size-16 rounded-md object-cover" />
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{form.photoName}</span>
              <Button variant="outline" size="sm" onClick={() => set({ photo: '', photoName: '' })}>Remove</Button>
            </div>
          ) : (
            <FileDrop accept="image/*" hint="JPG, PNG or WebP" onFile={attach} />
          )}
        </div>
      </form>
    </Drawer>
  );
}

/** One record with everything that was filled in; the photo is loaded when it opens. */
function WastageDetails({ row, onClose, onDelete }) {
  const [photo, setPhoto] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setPhoto('');
    setFailed(false);
    if (!row?.hasPhoto) return undefined;
    let alive = true;
    wastageService
      .get(row.id)
      .then((data) => alive && setPhoto(data.photo))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [row]);

  return (
    <Drawer
      isOpen={Boolean(row)}
      onClose={onClose}
      title={row?.item}
      subtitle={row ? `${formatDate(row.recordedAt)}, ${timeText(row.recordedAt)}` : ''}
      size="half"
      footer={onDelete && row ? <Button variant="danger" onClick={() => onDelete(row)}>Delete</Button> : undefined}
    >
      {row && (
        <div className="space-y-4 py-1">
          <DetailList
            items={[
              { label: 'Quantity', value: quantityText(row) },
              { label: 'Wasted by', value: byLabel(row.wastedByType) },
              { label: 'Project', value: row.projectName || '—' },
              { label: 'Approximate cost', value: row.cost === null ? '—' : formatRupees(row.cost) },
              { label: 'Reason', value: row.reason || '—' },
              { label: 'Recorded by', value: row.recordedBy },
            ]}
          />
          {row.hasPhoto &&
            (photo ? (
              <img src={photo} alt={`Wasted: ${row.item}`} className="w-full rounded-lg border border-border" />
            ) : failed ? (
              <p className="text-xs text-destructive">The photo could not be loaded.</p>
            ) : (
              <div className="grid h-32 place-items-center"><Spinner /></div>
            ))}
        </div>
      )}
    </Drawer>
  );
}

/** Expenses > Wastage. Every staff role records wastage; the owner and managers see all of it, others their own records. */
export function WastagePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const seesAll = useAuth().hasPermission('payments.labour.manage');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  useDraftOpener('new-wastage', 'Record wastage', () => setAdding(true));

  const load = useCallback(() => {
    setError('');
    return wastageService
      .list()
      .then(setRows)
      .catch((cause) => setError(cause?.message || 'Could not load the wastage records.'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const text = search.trim().toLowerCase();
    return rows.filter((row) => !text || `${row.item} ${byLabel(row.wastedByType)} ${row.projectName} ${row.recordedBy}`.toLowerCase().includes(text));
  }, [rows, search]);
  const pager = usePagination(shown);

  const remove = async () => {
    setBusy(true);
    try {
      await wastageService.remove(deleting.id);
      toast.success('Wastage record deleted');
      setDeleting(null);
      setViewing(null);
      await load();
    } catch (cause) {
      toast.error(cause?.message || 'Could not delete this record.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-16 animate-in fade-in duration-200">
      <Tabs
        activeTab="wastage"
        onChange={(id) => navigate(`/expenses/${id}`)}
        tabs={[
          { id: 'claims', label: 'Claims' },
          { id: 'advances', label: 'Salary advances' },
          { id: 'wastage', label: 'Wastage' },
        ]}
      />
      <PageHeader
        title="Wastage"
        subtitle={seesAll ? 'Material wasted by an employee or an agency' : 'Record wasted material and see what you recorded'}
        actions={
          <Button size="sm" leadingIcon="plus" onClick={() => setAdding(true)}>
            Record wastage
          </Button>
        }
      />
      {rows.length > 0 && (
        <div className="sm:w-72">
          <SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search material or project" />
        </div>
      )}
      {error ? (
        <Alert type="danger" title="Unable to load wastage" action={<Button variant="outline" size="sm" onClick={load}>Retry</Button>}>
          {error}
        </Alert>
      ) : (
        <Table
          variant="clean"
          keyField="id"
          loading={loading}
          data={pager.paginatedItems}
          pagination={pager.pagination}
          onRowClick={setViewing}
          emptyTitle={search ? 'Nothing found' : 'No wastage recorded'}
          emptyDescription={search ? 'Try another word.' : "Use 'Record wastage' when material is wasted."}
          columns={[
            { key: 'item', header: 'Material', cellClassName: 'font-semibold text-foreground' },
            { key: 'quantity', header: 'Quantity', render: quantityText },
            { key: 'wastedByType', header: 'Wasted by', render: (row) => byLabel(row.wastedByType) },
            { key: 'projectName', header: 'Project', render: (row) => row.projectName || '—' },
            { key: 'cost', header: 'Approx. cost', render: (row) => (row.cost === null ? '—' : formatRupees(row.cost)) },
            {
              key: 'recordedAt',
              header: 'Recorded',
              render: (row) => (
                <div>
                  <p className="whitespace-nowrap">{formatDate(row.recordedAt)}, {timeText(row.recordedAt)}</p>
                  {seesAll && <p className="text-xs text-muted-foreground">by {row.recordedBy}</p>}
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (row) => (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    setViewing(row);
                  }}
                >
                  {row.hasPhoto ? 'View photo' : 'View'}
                </Button>
              ),
            },
          ]}
        />
      )}

      <WastageForm
        isOpen={adding}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false);
          load();
        }}
      />
      <WastageDetails row={viewing} onClose={() => setViewing(null)} onDelete={seesAll ? setDeleting : undefined} />
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        title="Delete this record?"
        message={deleting ? `${deleting.item}, ${quantityText(deleting)}. This cannot be undone.` : ''}
        confirmText="Delete"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

export default WastagePage;
