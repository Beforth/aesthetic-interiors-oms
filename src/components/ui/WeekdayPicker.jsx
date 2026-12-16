import React from 'react';
import Button from './Button';

// Monday is 0 and Sunday is 6, as the server stores weekly off days
export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const weeklyOffText = (days = []) => days.map((day) => WEEKDAY_NAMES[day]).join(', ') || 'None';

/** The seven days as buttons; the pressed ones are weekly off days. At least one day stays a working day. */
export default function WeekdayPicker({ label, value = [], onChange, disabled = false }) {
  const toggle = (day) =>
    onChange(value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort().slice(0, 6));

  return (
    <div className="space-y-1.5">
      {label && <p className="text-xs font-semibold text-foreground">{label}</p>}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label || 'Weekly off days'}>
        {WEEKDAY_NAMES.map((name, day) => (
          <Button
            key={name}
            type="button"
            size="xs"
            variant={value.includes(day) ? 'primary' : 'outline'}
            aria-pressed={value.includes(day)}
            disabled={disabled}
            onClick={() => toggle(day)}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
  );
}
