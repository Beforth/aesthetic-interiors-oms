import React, { useEffect, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Drawer from '../ui/Drawer';
import Input from '../ui/Input';
import MoneyInput from '../ui/MoneyInput';
import NumberInput from '../ui/NumberInput';
import Select from '../ui/Select';
import Switch from '../ui/Switch';
import Tabs from '../ui/Tabs';
import { formatCurrency } from '../../utils/formatters';
import FormDraft, { clearDraft } from './FormDraft';

export const isPerDay = (template) => ['Shift / Daily', 'Per Day'].includes(template?.payModel);

const num = (value) => Number(value) || 0;
const PARTS = [
  ['basic', 'Basic'],
  ['hra', 'HRA'],
  ['conveyance', 'Conveyance'],
  ['specialAllowance', 'Special allowance'],
];
const partsTotal = (form) => PARTS.reduce((sum, [key]) => sum + num(form[key]), 0);

/** A new template starts from the company's deductions on the Settings tab. */
function emptyForm(settings) {
  return {
    name: '', note: '', roleId: '', roleName: '', isRoleDefault: true, payModel: 'Monthly Salary', ctc: '', shiftRate: '',
    basic: '', hra: '', conveyance: '', specialAllowance: '',
    pfEnabled: true, pfRate: settings.pfPercent,
    esicEnabled: true, esicRate: settings.esicPercent, esicThreshold: settings.esicCap,
    ptEnabled: true, ptAmount: settings.ptAmount, tdsAmount: settings.defaultTds,
  };
}

/** The four earnings for a CTC: in the edited template's own proportions, else by the rules on the Settings tab. */
function splitCtc(ctc, template, settings) {
  if (ctc === '') return { basic: '', hra: '', conveyance: '', specialAllowance: '' };
  const total = num(ctc);
  const saved = template ? partsTotal(template) : 0;
  const share = (key) => (total * num(template[key])) / saved;
  const basic = Math.round(saved ? share('basic') : (total * num(settings.basicPercent)) / 100);
  const hra = Math.round(saved ? share('hra') : (basic * num(settings.hraPercent)) / 100);
  const conveyance = Math.round(saved ? share('conveyance') : (basic * num(settings.conveyancePercent)) / 100);
  return { basic, hra, conveyance, specialAllowance: Math.max(0, Math.round((total - basic - hra - conveyance) * 100) / 100) };
}

function Deduction({ label, checked, onToggle, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
      <Switch label={label} checked={checked} onChange={onToggle} />
      {checked && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}

const Small = ({ text, children }) => (
  <div className="flex items-center gap-2 text-xs text-muted-foreground">
    {text}
    <span className="block w-28">{children}</span>
  </div>
);

/**
 * Create or edit a salary template. `template` is the one being edited, or null for a new one.
 * `roles` come from payrollService.getTemplateRoles(). A role may have several templates (Junior, Senior, ...): the one
 * marked as the role's default pays everyone in it; the others pay only the people they are chosen for in
 * Settings → Users. A role that is not in the list can be typed: it is created when the template is saved.
 */
const NEW_ROLE = '__new__';

export default function SalaryTemplateDrawer({ isOpen, template, roles, settings, onClose, onSave }) {
  const [form, setForm] = useState(() => emptyForm(settings));
  const [taxOn, setTaxOn] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const start = template
      ? { ...template, roleId: template.roleId || '', roleName: '', isRoleDefault: Boolean(template.isRoleDefault), payModel: isPerDay(template) ? 'Shift / Daily' : template.payModel }
      : emptyForm(settings);
    setError('');
    setForm(start);
    setTaxOn(num(start.tdsAmount) > 0);
    // only when it opens: a settings reload must not wipe what is being typed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, template]);

  const draftKey = template ? `edit-salary-template-${template.id}` : 'new-salary-template';
  const set = (changes) => setForm((prev) => ({ ...prev, ...changes }));
  const field = (key) => ({ value: form[key], onChange: (e) => set({ [key]: e.target.value }) });
  const perDay = isPerDay(form);
  const total = partsTotal(form);
  const mismatch = !perDay && total > 0 && Math.abs(total - num(form.ctc)) >= 1;
  const typingRole = form.roleId === NEW_ROLE;
  const role = roles.find((r) => String(r.id) === String(form.roleId));
  // the role's default now, when it is another template (null when this one is the default or the role has none)
  const otherDefault = role?.structureId && String(role.structureId) !== String(template?.id) ? role.structureName : null;

  const problem = () => {
    if (!form.name.trim()) return 'Enter a name for the template.';
    if (typingRole && !form.roleName.trim()) return 'Type the name of the new role, or pick one from the list.';
    if (perDay) return num(form.shiftRate) > 0 ? '' : 'Enter the rate per day.';
    if (num(form.ctc) <= 0) return 'Enter the monthly CTC.';
    if (mismatch) return `The four earnings add up to ${formatCurrency(total)}, but the CTC is ${formatCurrency(num(form.ctc))}. Make them match.`;
    return '';
  };

  const save = async (e) => {
    e.preventDefault();
    const found = problem();
    setError(found);
    if (found) return;
    setSaving(true);
    try {
      await onSave({
        ...form,
        name: form.name.trim(),
        roleId: form.roleId && !typingRole ? Number(form.roleId) : null,
        roleName: typingRole ? form.roleName.trim() : '',
        // only a template with a role can be its default; a new role's first template always is
        isRoleDefault: Boolean(form.roleId) && (typingRole || form.isRoleDefault),
        ...(perDay
          ? { ctc: 0, basic: 0, hra: 0, conveyance: 0, specialAllowance: 0, pfEnabled: false, esicEnabled: false, ptEnabled: false, tdsAmount: 0 }
          : { shiftRate: 0, tdsAmount: taxOn ? num(form.tdsAmount) : 0 }),
      });
      clearDraft(draftKey);
    } catch (err) {
      setError(err?.errors?.roleId?.[0] || err?.errors?.roleName?.[0] || err?.message || 'Could not save the template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={template ? 'Edit salary template' : 'New salary template'}
      subtitle={template ? 'Used the next time a payroll run is calculated. Approved and paid runs do not change.' : undefined}
      size="half"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="salary-template-form" disabled={saving}>
            {saving ? 'Saving…' : template ? 'Save changes' : 'Create template'}
          </Button>
        </>
      }
    >
      <form id="salary-template-form" onSubmit={save} noValidate className="space-y-4 py-1">
        <FormDraft
          formKey={draftKey}
          data={{ form, taxOn }}
          onRestore={(saved) => {
            set(saved.form);
            setTaxOn(saved.taxOn);
          }}
        />
        {error && <Alert type="danger" title="Please check">{error}</Alert>}
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Select
              label="For role"
              value={String(form.roleId)}
              onChange={(e) => {
                const picked = roles.find((r) => String(r.id) === e.target.value);
                const nextDefault = picked ? !picked.structureId || String(picked.structureId) === String(template?.id) : true;
                set({
                  roleId: e.target.value,
                  isRoleDefault: nextDefault,
                  ...(picked && !form.name.trim() ? { name: picked.label } : {}),
                });
              }}
              options={[
                { value: '', label: 'No role' },
                ...roles.map((r) => ({
                  value: String(r.id),
                  label: r.templates > 0 ? `${r.label} (${r.templates} ${r.templates === 1 ? 'template' : 'templates'})` : r.label,
                })),
                { value: NEW_ROLE, label: '+ Type a new role…' },
              ]}
              helperText={
                typingRole
                  ? 'The role is created when you save. Give it permissions in Settings → Roles, then give people this role.'
                  : role
                    ? form.isRoleDefault
                      ? `Pays everyone in this role (${role.people} now, and anyone added later), except people with their own amount or another template.`
                      : `Pays only the people you choose it for in Settings → Users. The others in ${role.label} stay on "${otherDefault || 'the default'}".`
                    : 'Pays nobody until you choose it for a person in Settings → Users.'
              }
            />
            {typingRole && (
              <Input
                label="New role name"
                required
                placeholder="e.g. Carpenter"
                value={form.roleName}
                onChange={(e) => set({ roleName: e.target.value, ...(!form.name.trim() || form.name === form.roleName ? { name: e.target.value } : {}) })}
              />
            )}
            {role && (
              <Switch
                label={`Default template for ${role.label}`}
                description={
                  otherDefault && form.isRoleDefault
                    ? `Replaces "${otherDefault}" as the default when you save.`
                    : 'Everyone in the role is paid on the default, unless another template is chosen for them.'
                }
                checked={form.isRoleDefault}
                onChange={(isRoleDefault) => set({ isRoleDefault })}
              />
            )}
          </div>
          <Input label="Template name" required {...field('name')} />
        </div>
        <Input label="Note (optional)" {...field('note')} />

        <Tabs
          variant="pills"
          tabs={[{ id: 'Monthly Salary', label: 'Monthly salary' }, { id: 'Shift / Daily', label: 'Per day' }]}
          activeTab={perDay ? 'Shift / Daily' : 'Monthly Salary'}
          onChange={(payModel) => set({ payModel })}
        />

        {perDay ? (
          <MoneyInput
            label="Rate per day (₹)"
            required
            {...field('shiftRate')}
            helperText="Paid for each day worked, from attendance. A half day is paid half. No PF, ESIC or professional tax."
          />
        ) : (
          <>
            <MoneyInput
              label="CTC per month (₹)"
              required
              value={form.ctc}
              onChange={(e) => set({ ctc: e.target.value, ...splitCtc(e.target.value, template, settings) })}
            />
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Earnings</p>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {PARTS.map(([key, label]) => <MoneyInput key={key} label={label} {...field(key)} />)}
              </div>
              <p className={`mt-1.5 text-xs ${mismatch ? 'text-destructive' : 'text-muted-foreground'}`}>
                {mismatch
                  ? `These add up to ${formatCurrency(total)}. They must equal the CTC of ${formatCurrency(num(form.ctc))}.`
                  : 'Filled in from the CTC. Change them if you need to.'}
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Deductions</p>
              <Deduction label="Provident fund (PF)" checked={form.pfEnabled} onToggle={(pfEnabled) => set({ pfEnabled })}>
                <Small text="% of basic"><NumberInput min="0" max="100" step="0.01" aria-label="PF percent" {...field('pfRate')} /></Small>
              </Deduction>
              <Deduction label="ESIC" checked={form.esicEnabled} onToggle={(esicEnabled) => set({ esicEnabled })}>
                <Small text="%"><NumberInput min="0" max="100" step="0.01" aria-label="ESIC percent" {...field('esicRate')} /></Small>
                <Small text="Salary up to ₹"><MoneyInput aria-label="ESIC salary limit" {...field('esicThreshold')} /></Small>
              </Deduction>
              <Deduction label="Professional tax (PT)" checked={form.ptEnabled} onToggle={(ptEnabled) => set({ ptEnabled })}>
                <Small text="₹ a month"><MoneyInput aria-label="Professional tax amount" {...field('ptAmount')} /></Small>
              </Deduction>
              <Deduction label="Income tax (TDS)" checked={taxOn} onToggle={setTaxOn}>
                <Small text="₹ a month"><MoneyInput aria-label="TDS amount" {...field('tdsAmount')} /></Small>
              </Deduction>
            </div>
          </>
        )}
      </form>
    </Drawer>
  );
}
