import React from 'react';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Input from '../ui/Input';
import { validatePhone, sanitizePhone } from '../../utils/validators';

export const MAX_PROJECT_CONTACTS = 10;

const emptyContact = { name: '', designation: '', phone: '' };
const isBlank = (c) => !c.name.trim() && !c.designation.trim() && !c.phone.trim();

/** The contacts to save: rows left completely empty are dropped. */
export function cleanContacts(contacts) {
  return contacts
    .filter((c) => !isBlank(c))
    .map((c) => ({ name: c.name.trim(), designation: c.designation.trim(), phone: c.phone.trim() }));
}

/** One errors object per row ({} when the row is fine or completely empty). */
export function validateContacts(contacts) {
  return contacts.map((c) => {
    const errors = {};
    if (isBlank(c)) return errors;
    if (!c.designation.trim()) errors.designation = 'Designation is required';
    const phoneError = validatePhone(c.phone, { required: true, fieldLabel: 'Phone number' });
    if (phoneError) errors.phone = phoneError;
    return errors;
  });
}

export const hasContactErrors = (errors) => errors.some((row) => Object.keys(row).length > 0);

/** Other people to call about a project (assistant, PA, relative), each with a designation and a number. */
export function ProjectContactsFields({ contacts, onChange, errors = [] }) {
  const update = (index, field, value) =>
    onChange(contacts.map((c, i) => (i === index ? { ...c, [field]: value } : c)));

  return (
    <div className="space-y-3">
      {contacts.map((contact, index) => (
        <div key={index} className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Contact Name"
              maxLength={120}
              value={contact.name}
              onChange={(e) => update(index, 'name', e.target.value)}
            />
            <Input
              label="Designation"
              required
              maxLength={80}
              value={contact.designation}
              onChange={(e) => update(index, 'designation', e.target.value)}
              error={errors[index]?.designation}
            />
            <Input
              label="Phone Number"
              required
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={contact.phone}
              onChange={(e) => update(index, 'phone', sanitizePhone(e.target.value))}
              error={errors[index]?.phone}
            />
          </div>
          <IconButton
            icon="trash"
            ariaLabel={`Remove contact ${index + 1}`}
            onClick={() => onChange(contacts.filter((_, i) => i !== index))}
            className="mt-5"
          />
        </div>
      ))}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        leadingIcon="plus"
        disabled={contacts.length >= MAX_PROJECT_CONTACTS}
        onClick={() => onChange([...contacts, { ...emptyContact }])}
        className="-ml-2 text-primary"
      >
        {contacts.length ? 'Add another contact person' : 'Add contact person'}
      </Button>
    </div>
  );
}

export default ProjectContactsFields;
