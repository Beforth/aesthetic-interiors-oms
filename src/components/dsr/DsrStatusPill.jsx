import React from 'react';
import { DSR_STATUSES } from '../../data/dsr';

/**
 * The status pill of a daily report entry (Completed, In progress, Blocked). Shared by the Daily Reports page and a
 * project's Daily Reports tab, so both look the same.
 */
export function DsrStatusPill({ status }) {
  const label = DSR_STATUSES.find((x) => x.value === status)?.label || status;
  const isDone = status === 'completed';
  const isBlocked = status === 'blocked';

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap border ${
        isDone
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
          : isBlocked
          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20'
          : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20'
      }`}
    >
      {label}
    </span>
  );
}

export default DsrStatusPill;
