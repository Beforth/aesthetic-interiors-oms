import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { paymentService } from '../../services/paymentService';
import { agencyService } from '../../services/agencyService';
import { isDebug } from '../../config/env';
import { useToast } from '../../context/ToastContext';
import Button from '../ui/Button';
import Drawer from '../ui/Drawer';
import MoneyInput from '../ui/MoneyInput';
import DateInput from '../ui/DateInput';
import SelectField from '../ui/SelectField';
import Input from '../ui/Input';
import FileDrop from '../ui/FileDrop';
import { TrashIcon } from '../ui/icons';
import { compressImage } from '../../utils/dsr';
import FormDraft, { clearDraft } from './FormDraft';

/**
 * The forms that put money owed to people on record, shared by Payments → Pay and a project's Payments tab:
 *
 *  - BillFormModal: a bill from an agency (stage work) or a vendor (material), optionally with what is paid now;
 *  - LabourFormModal: a payout to an employee (daily wage or piece rate).
 *
 * They start empty: nothing is filled in for the person, so no made-up amount can be saved by accident. In live mode
 * they talk to the server directly and report its errors; nothing falls back to sample data.
 */

export const PAYMENT_MODES = ['Bank Transfer', 'UPI', 'Cheque', 'Cash'];
const today = () => new Date().toISOString().slice(0, 10);
const plainId = (value) => String(value ?? '').replace(/^[a-z]/i, '');

const labelClass = 'block text-[11px] font-bold uppercase tracking-wider text-muted-foreground';

function Field({ label, required, children, hint }) {
  return (
    <div className="space-y-1.5">
      <label className={labelClass}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ProjectField({ projects, value, onChange, fixed }) {
  if (fixed) return null;
  return (
    <Field label="Project" required>
      <SelectField value={value} onChange={(e) => onChange(e.target.value)} className="w-full">
        <option value="">Choose a project…</option>
        {projects.map((p) => (
          <option key={p.id} value={plainId(p.id)}>
            {p.name}
          </option>
        ))}
      </SelectField>
    </Field>
  );
}

// --------------------------------------------------------------------------- agency / vendor bill

const emptyBill = (projectId = '') => ({
  agencyId: '',
  projectId,
  workStage: '',
  invoiceNumber: '',
  billAmount: '',
  paidAmount: '',
  dueDate: '',
  paymentDate: today(),
  paymentMode: PAYMENT_MODES[0],
  transactionRef: '',
  proof: '',
  proofName: '',
  newName: '',
  newTrade: '',
  newPhone: '',
});
const NEW_PARTY = '__new__';

// Same look as the original "Record Agency Bill / Clearance" pop-up.
const billLabel = 'block text-[11px] font-bold uppercase tracking-wider text-muted-foreground';
const MAX_PROOF_BYTES = 1.8 * 1024 * 1024; // the server takes requests up to 2.5 MB

function BillField({ label, required, hint, children }) {
  return (
    <div className="space-y-1.5">
      <label className={billLabel}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>
      {children}
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** One draft per kind of bill, and apart for each project's own tab. */
export const billDraftKey = (kind, projectId = '') => `new-bill-${kind}${projectId ? `-p${plainId(projectId)}` : ''}`;
export const labourDraftKey = (projectId = '') => `new-labour${projectId ? `-p${plainId(projectId)}` : ''}`;

export function BillFormModal({ isOpen, onClose, onSaved, kind = 'agency', agencies = [], projects = [], projectId = '', bill: editing = null }) {
  const toast = useToast();
  const [form, setForm] = useState(emptyBill(projectId));
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(editing);
  const draftKey = isEdit ? `edit-bill-${editing.id}` : billDraftKey(kind, projectId);
  // a bill made from a project stage takes its agency, project and amount from that stage
  const fromStage = Boolean(editing?.stageId);
  const fixedProject = Boolean(projectId) || fromStage;
  const isVendor = kind === 'vendor';
  const word = isVendor ? 'vendor' : 'agency';
  const choices = agencies.filter((a) => (a.kind || 'agency') === kind && a.status !== 'inactive');
  const fixedProjectName = fromStage
    ? editing.projectName
    : fixedProject ? projects.find((p) => plainId(p.id) === plainId(projectId))?.name : '';

  useEffect(() => {
    if (!isOpen) return;
    if (editing) {
      setForm({
        ...emptyBill(plainId(editing.projectId || '')),
        agencyId: editing.agencyId ? String(editing.agencyId) : '',
        workStage: editing.workStage || '',
        invoiceNumber: editing.invoiceNumber || '',
        billAmount: editing.billAmount ? String(editing.billAmount) : '',
        dueDate: editing.dueDate || '',
        proof: editing.proof || '',
        proofName: editing.proofName || '',
      });
    } else {
      setForm(emptyBill(projectId ? plainId(projectId) : ''));
    }
  }, [isOpen, projectId, editing]);

  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const attach = async ([file]) => {
    if (!file) return;
    try {
      const done = await compressImage(file);
      if (done.size > MAX_PROOF_BYTES) {
        toast.error('That file is too large. Attach a photo or a PDF under 1.8 MB.');
        return;
      }
      set({ proof: done.url, proofName: file.name });
    } catch {
      toast.error('Could not read that file.');
    }
  };

  const saveEdit = async () => {
    const amount = Number(form.billAmount) || 0;
    const paidSoFar = Number(editing.paidAmount) || 0;
    if (!fromStage) {
      if (!form.agencyId || form.agencyId === NEW_PARTY) return toast.error(`Choose the ${word}.`);
      if (!form.projectId) return toast.error('Choose the project site.');
      if (amount <= 0) return toast.error('Enter the bill amount.');
      if (amount < paidSoFar) return toast.error('The bill cannot be less than what has already been paid.');
    }
    const body = {
      workStage: form.workStage.trim(),
      invoiceNumber: form.invoiceNumber.trim(),
      dueDate: form.dueDate || null,
      proof: form.proof || '',
      proofName: form.proofName || '',
      ...(fromStage ? {} : { agencyId: form.agencyId, projectId: form.projectId, billAmount: amount }),
    };
    setSaving(true);
    try {
      await paymentService.updateAgencyPayout(editing.id, body);
      clearDraft(draftKey);
      toast.success(`${isVendor ? 'Vendor' : 'Agency'} bill updated`);
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Could not update the bill.');
    } finally {
      setSaving(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (isEdit) return saveEdit();
    const bill = Number(form.billAmount) || 0;
    const paid = Number(form.paidAmount) || 0;
    if (!form.agencyId) return toast.error(`Choose the ${word}.`);
    if (form.agencyId === NEW_PARTY && !form.newName.trim()) return toast.error(`Enter the new ${word}'s name.`);
    if (!form.projectId) return toast.error('Choose the project site.');
    if (bill <= 0) return toast.error('Enter the bill amount.');
    if (paid > bill) return toast.error('The amount paying now cannot be more than the bill.');
    const body = {
      projectId: Number(plainId(form.projectId)),
      workStage: form.workStage.trim(),
      invoiceNumber: form.invoiceNumber.trim(),
      billAmount: bill,
      paidAmount: paid,
      paymentMode: form.paymentMode,
      transactionRef: form.transactionRef.trim(),
      dueDate: form.dueDate || null,
      proof: form.proof,
      proofName: form.proofName,
      ...(paid > 0 ? { paymentDate: form.paymentDate } : {}),
    };
    setSaving(true);
    try {
      // A new vendor/agency typed in here is added to the Agencies list first, then billed.
      let partyId = form.agencyId;
      if (partyId === NEW_PARTY) {
        const created = await agencyService.createAgency({
          name: form.newName.trim(),
          trade: form.newTrade.trim(),
          phone: form.newPhone.trim(),
          kind,
        });
        partyId = created?.id;
        if (!partyId) throw new Error(`Could not add the new ${word}.`);
        set({ agencyId: String(partyId) });
      }
      if (isDebug()) await paymentService.createAgencyPayout({ ...body, agencyId: partyId, projectId: form.projectId });
      else await apiClient.post('/payments/agency-payouts/', { ...body, agencyId: Number(plainId(partyId)) });
      clearDraft(draftKey);
      toast.success(`${isVendor ? 'Vendor' : 'Agency'} bill recorded`);
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Could not record the bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? (isVendor ? 'Edit Vendor Bill' : 'Edit Agency Bill') : isVendor ? 'Record Vendor Bill / Clearance' : 'Record Agency Bill / Clearance'}
      subtitle={
        isEdit
          ? fromStage
            ? 'This bill comes from a project stage: change its agency or amount on the project page.'
            : 'Add the invoice number or fix the bill details. Payments are made with Pay.'
          : isVendor ? 'Record and clear bills for material and supplies.' : 'Record and clear subcontractor contractor bills.'
      }
      size="wide"
      bodyClassName="p-6 sm:p-8"
      footer={
        <>
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="bill-form" size="sm" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save Changes' : isVendor ? 'Save Vendor Bill' : 'Save Agency Bill'}
          </Button>
        </>
      }
    >
      <form id="bill-form" onSubmit={save} className="space-y-6">
        <FormDraft formKey={draftKey} data={{ ...form, proof: undefined, proofName: undefined }} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
        <BillField
          label={isVendor ? 'Vendor' : 'Subcontractor Agency'}
          required
          hint={choices.length === 0 ? `No ${word} yet: choose “+ Add a new ${word}…” to add one here.` : undefined}
        >
          <SelectField value={form.agencyId} onChange={(e) => set({ agencyId: e.target.value })} disabled={fromStage} className="w-full">
            <option value="">Choose {isVendor ? 'a vendor' : 'an agency'}…</option>
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.trade ? ` (${a.trade})` : ''}
              </option>
            ))}
            {!isEdit && <option value={NEW_PARTY}>+ Add a new {word}…</option>}
          </SelectField>
        </BillField>

        {form.agencyId === NEW_PARTY && (
          <div className="grid grid-cols-1 gap-5 rounded-lg border border-primary/20 bg-primary/5 p-4 sm:grid-cols-3">
            <BillField label={isVendor ? 'Vendor name' : 'Agency name'} required>
              <Input value={form.newName} onChange={(e) => set({ newName: e.target.value })} placeholder={isVendor ? 'e.g. Sharma Hardware' : 'e.g. Apex Ceilings'} className="w-full" />
            </BillField>
            <BillField label={isVendor ? 'Supplies' : 'Trade'}>
              <Input value={form.newTrade} onChange={(e) => set({ newTrade: e.target.value })} placeholder={isVendor ? 'e.g. Plywood' : 'e.g. Ceiling'} className="w-full" />
            </BillField>
            <BillField label="Phone">
              <Input value={form.newPhone} onChange={(e) => set({ newPhone: e.target.value })} placeholder="Optional" className="w-full" />
            </BillField>
            <p className="text-[10px] text-muted-foreground sm:col-span-3">
              Saved to the Agencies page as {isVendor ? 'a Vendor' : 'an Agency'} when you save this bill.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">
          <BillField label="Project Site" required>
            {fixedProject ? (
              <Input value={fixedProjectName || 'This project'} disabled className="w-full" />
            ) : (
              <SelectField value={form.projectId} onChange={(e) => set({ projectId: e.target.value })} className="w-full">
                <option value="">Choose a project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={plainId(p.id)}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
            )}
          </BillField>
          <BillField label="Invoice Number" hint={isEdit ? undefined : 'Leave blank if there is none yet; you can add it later with Edit.'}>
            <Input
              placeholder="As printed on the bill (optional)"
              value={form.invoiceNumber}
              onChange={(e) => set({ invoiceNumber: e.target.value })}
              className="w-full font-mono"
            />
          </BillField>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">
          <MoneyInput label="Bill Amount (₹)" required min="1" placeholder="e.g. 1,20,000" value={form.billAmount} disabled={fromStage} onChange={(e) => set({ billAmount: e.target.value })} />
          {isEdit ? (
            <BillField label="Bill Due Date">
              <DateInput value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} className="w-full" />
            </BillField>
          ) : (
            <MoneyInput label="Amount Paying Now (₹)" min="0" placeholder="0 if nothing is paid yet" value={form.paidAmount} onChange={(e) => set({ paidAmount: e.target.value })} />
          )}
        </div>

        {!isEdit && (
        <>

        <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">
          <BillField label="Bill Due Date">
            <DateInput value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} className="w-full" />
          </BillField>
          <BillField label="Payment Date">
            <DateInput value={form.paymentDate} max={today()} onChange={(e) => set({ paymentDate: e.target.value })} className="w-full" />
          </BillField>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">
          <BillField label="Payment Mode">
            <SelectField value={form.paymentMode} onChange={(e) => set({ paymentMode: e.target.value })} className="w-full">
              {PAYMENT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </SelectField>
          </BillField>
          <BillField label="Transaction / Cheque Ref">
            <Input placeholder="Optional" value={form.transactionRef} onChange={(e) => set({ transactionRef: e.target.value })} className="w-full" />
          </BillField>
        </div>
        </>
        )}

        <BillField label={isVendor ? 'Material / Description' : 'Work Stage / Description'} hint="Shown on the client's expense bill.">
          <Input
            placeholder={isVendor ? 'e.g. Plywood & laminates' : 'e.g. Framing & Boarding Stage Bill'}
            value={form.workStage}
            onChange={(e) => set({ workStage: e.target.value })}
            className="w-full"
          />
        </BillField>

        <BillField label="Bill Proof / Slip (Optional)">
          {form.proof ? (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-2">
              {form.proof.startsWith('data:image/') ? (
                <img src={form.proof} alt="Bill proof" className="size-8 rounded object-cover" />
              ) : (
                <span className="grid size-8 place-items-center rounded bg-muted text-[9px] font-bold text-muted-foreground">PDF</span>
              )}
              <span className="flex-1 truncate text-xs font-medium text-foreground">{form.proofName || 'Attached bill slip'}</span>
              <button
                type="button"
                aria-label="Remove attachment"
                onClick={() => set({ proof: '', proofName: '' })}
                className="cursor-pointer p-1 text-muted-foreground hover:text-destructive"
              >
                <TrashIcon className="size-3.5" />
              </button>
            </div>
          ) : (
            <FileDrop accept="image/*,application/pdf" hint="Drop the invoice or payment slip here, or click to choose" onFile={attach} />
          )}
        </BillField>

      </form>
    </Drawer>
  );
}

// --------------------------------------------------------------------------- labour payout

const emptyLabour = (projectId = '') => ({
  employeeName: '',
  trade: '',
  projectId,
  wageType: 'Daily Wage',
  rate: '',
  units: '1',
  unitLabel: 'Days',
  status: 'approved',
  paidDate: today(),
  paymentMode: 'Cash',
  notes: '',
});

export function LabourFormModal({ isOpen, onClose, onSaved, projects = [], projectId = '' }) {
  const toast = useToast();
  const [form, setForm] = useState(emptyLabour(projectId));
  const [saving, setSaving] = useState(false);
  const fixedProject = Boolean(projectId);

  useEffect(() => {
    if (isOpen) setForm(emptyLabour(projectId ? plainId(projectId) : ''));
  }, [isOpen, projectId]);

  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));
  const amount = Math.round((Number(form.rate) || 0) * (Number(form.units) || 0) * 100) / 100;

  const save = async (event) => {
    event.preventDefault();
    if (!form.employeeName.trim()) return toast.error('Enter the employee name.');
    if (!form.projectId) return toast.error('Choose the project.');
    if (amount <= 0) return toast.error('Enter the rate and the number of days or pieces.');
    const body = {
      employeeName: form.employeeName.trim(),
      trade: form.trade.trim(),
      projectId: Number(plainId(form.projectId)),
      wageType: form.wageType,
      rate: Number(form.rate),
      units: Number(form.units),
      unitLabel: form.unitLabel,
      amount,
      status: form.status,
      notes: form.notes.trim(),
      ...(form.status === 'paid' ? { paidDate: form.paidDate, paymentMode: form.paymentMode } : {}),
    };
    setSaving(true);
    try {
      if (isDebug()) await paymentService.createLabourPayout({ ...body, projectId: form.projectId });
      else await apiClient.post('/payments/labour/', body);
      clearDraft(labourDraftKey(projectId));
      toast.success('Labour payout recorded');
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Could not record the labour payout.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title="Record labour payout"
      subtitle="Money owed or paid to an employee for work on a project."
      size="wide"
      bodyClassName="p-6 sm:p-8"
      footer={
        <>
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="labour-form" size="sm" disabled={saving}>
            {saving ? 'Saving…' : 'Save payout'}
          </Button>
        </>
      }
    >
      <form id="labour-form" onSubmit={save} className="space-y-6">
        <FormDraft formKey={labourDraftKey(projectId)} data={form} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
        <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">
          <Field label="Employee name" required>
            <Input value={form.employeeName} onChange={(e) => set({ employeeName: e.target.value })} className="w-full" />
          </Field>
          <Field label="Trade" hint="Shown on the client's bill instead of the name.">
            <Input value={form.trade} onChange={(e) => set({ trade: e.target.value })} placeholder="e.g. Painter" className="w-full" />
          </Field>
          <ProjectField projects={projects} value={form.projectId} onChange={(projectValue) => set({ projectId: projectValue })} fixed={fixedProject} />
          <Field label="Wage type">
            <SelectField
              value={form.wageType}
              onChange={(e) => set({ wageType: e.target.value, unitLabel: e.target.value === 'Daily Wage' ? 'Days' : 'Pieces' })}
              className="w-full"
            >
              <option value="Daily Wage">Daily wage</option>
              <option value="Piece-Rate">Piece rate</option>
            </SelectField>
          </Field>
          <MoneyInput label={form.wageType === 'Daily Wage' ? 'Rate per day (₹)' : 'Rate per piece (₹)'} required min="0" value={form.rate} onChange={(e) => set({ rate: e.target.value })} />
          <Field label={form.wageType === 'Daily Wage' ? 'Days' : 'Pieces'} required>
            <Input type="number" min="0" step="0.5" value={form.units} onChange={(e) => set({ units: e.target.value })} className="w-full" />
          </Field>
          <Field label="Status">
            <SelectField value={form.status} onChange={(e) => set({ status: e.target.value })} className="w-full">
              <option value="pending">To approve</option>
              <option value="approved">Approved, to pay</option>
              <option value="paid">Paid now</option>
            </SelectField>
          </Field>
          {form.status === 'paid' && (
            <Field label="Paid on / mode">
              <div className="flex gap-2">
                <DateInput value={form.paidDate} max={today()} onChange={(e) => set({ paidDate: e.target.value })} className="w-full" />
                <SelectField value={form.paymentMode} onChange={(e) => set({ paymentMode: e.target.value })} className="w-32">
                  {PAYMENT_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </SelectField>
              </div>
            </Field>
          )}
        </div>
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Amount: <span className="font-mono font-semibold text-foreground">₹{amount.toLocaleString('en-IN')}</span>
        </p>
      </form>
    </Drawer>
  );
}
