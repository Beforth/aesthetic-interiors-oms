import React from 'react';
import { Badge } from '../ui/Badge';
import MoneyInput from '../ui/MoneyInput';
import Select from '../ui/Select';
import { formatCurrency } from '../../utils/formatters';
import { isPerDay } from './SalaryTemplateDrawer';

const rateText = (t) => (isPerDay(t) ? `${formatCurrency(t.shiftRate)} a day` : `${formatCurrency(t.ctc)} a month`);

/** What to send: an empty amount means "use the template"; a per-day template picked for the person has no amount. */
export function salaryToSend({ amount, structureId }, templates) {
  const picked = templates.find((t) => String(t.id) === String(structureId));
  return { amount: amount === '' || isPerDay(picked) ? null : Number(amount), structureId: structureId || null };
}

/** [badge, sentence]: where this person's salary comes from. */
function explain({ picked, template, amount, roleLabel }) {
  if (isPerDay(picked)) return ['From template', `Paid ${rateText(picked)} for each day worked.`];
  if (amount !== '' && Number(amount) === 0) return ['Left out of payroll', 'Clear the amount to put them back.'];
  if (amount !== '') {
    return ['Set for this person', template ? `Used instead of the ${template.name} template (${rateText(template)}).` : 'Paid on this amount.'];
  }
  if (template) {
    return ['From template', `Paid ${rateText(template)} from the ${template.name} template. Type an amount to pay this person differently.`];
  }
  return ['Not set', `${roleLabel || 'This role'} has no template. Type an amount, or they are not on payroll.`];
}

/**
 * One person's salary: their role's default template, another template (another one of the role's, or any other), or an amount of their own (which wins).
 * `value` is { amount, structureId } with '' for "not set".
 */
export default function SalaryFields({ value, onChange, templates, roleKey, roleLabel, error }) {
  // the role's default template; the role's other templates (Junior, Senior, ...) are listed first below
  const ofRole = templates.find((t) => t.roleKey && t.roleKey === roleKey && t.isRoleDefault);
  const others = templates
    .filter((t) => t !== ofRole)
    .sort((a, b) => Number(b.roleKey === roleKey) - Number(a.roleKey === roleKey));
  const picked = templates.find((t) => String(t.id) === String(value.structureId));
  const [badge, text] = explain({ picked, template: picked || ofRole, amount: value.amount, roleLabel });
  const active = badge === 'From template' || badge === 'Set for this person';

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5 sm:col-span-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-semibold text-foreground">Salary</span>
        <Badge variant={active ? 'primary' : 'neutral'} size="sm">{badge}</Badge>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <Select
          className="min-w-0"
          label="Salary template"
          value={String(value.structureId || '')}
          onChange={(e) => onChange({ ...value, structureId: e.target.value })}
          options={[
            { value: '', label: ofRole ? `Same as role: ${ofRole.name} (${rateText(ofRole)})` : 'Same as role: none yet' },
            ...others.map((t) => ({ value: String(t.id), label: `${t.name} (${rateText(t)})` })),
          ]}
        />
        {!isPerDay(picked) && (
          <MoneyInput
            label="Own monthly salary (₹)"
            value={value.amount}
            placeholder="Empty = from the template"
            onChange={(e) => onChange({ ...value, amount: e.target.value })}
            helperText="0 leaves them out of payroll."
            error={error}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">{text}</p>
    </div>
  );
}
