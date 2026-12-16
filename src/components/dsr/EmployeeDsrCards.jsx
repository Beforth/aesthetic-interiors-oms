import React from 'react';
import StatCard from '../ui/StatCard';
import { CheckIcon, ClockIcon, BuildingIcon } from '../ui/icons';

/**
 * The three summary figures of the Daily Report, for every role: always in one row. On a phone they are small
 * tiles (icon, figure, name); from tablet size up, the usual figure cards.
 */
const ITEMS = (completed, inProgress, sites) => [
  { label: 'Completed', long: 'Tasks completed', value: completed, Icon: CheckIcon, tone: 'text-success bg-success/10' },
  { label: 'In progress', long: 'In progress', value: inProgress, Icon: ClockIcon, tone: 'text-warning bg-warning/10' },
  { label: 'Sites', long: 'Active sites', value: sites, Icon: BuildingIcon, tone: 'text-primary bg-primary/10' },
];

export function EmployeeDsrCards({ completed, inProgress, sites }) {
  const items = ITEMS(completed, inProgress, sites);
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:hidden">
        {items.map(({ label, value, Icon, tone }) => (
          <div key={label} className="flex flex-col items-center gap-1 rounded-xl border border-border bg-card px-2 py-2.5 text-center">
            <span className={`grid size-7 place-items-center rounded-lg ${tone}`}>
              <Icon className="size-3.5" />
            </span>
            <span className="font-mono text-lg font-semibold leading-none text-foreground">{value}</span>
            <span className="text-[10px] font-medium leading-tight text-muted-foreground">{label}</span>
          </div>
        ))}
      </div>
      <div className="hidden grid-cols-3 gap-3 sm:grid">
        {items.map(({ long, value, Icon }) => (
          <StatCard key={long} label={long} value={value} icon={<Icon />} />
        ))}
      </div>
    </>
  );
}

export default EmployeeDsrCards;
