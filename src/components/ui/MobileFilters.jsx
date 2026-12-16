import React, { Fragment, useState } from 'react';
import { cn } from '../../lib/utils';
import { SlidersIcon } from './icons';

/**
 * Wrap a page's filter controls (selects, date pickers, chips...) in this, and on phones and tablets (below 1024px)
 * they fold behind one "Filters" button and open as a tidy two-column grid: no sideways scrolling, nothing cramped.
 * On a laptop it draws nothing of its own (`display: contents`), so the filters sit in the page's row exactly as before.
 *
 *   <div className="flex flex-wrap items-center gap-2">
 *     <SearchInput ... className="min-w-0 flex-1" />
 *     <MobileFilters active={filtersInUse}>
 *       <SelectField .../>
 *       <SelectField .../>
 *     </MobileFilters>
 *   </div>
 *
 * The button goes where the component is placed (beside the search, ideally); the grid takes a full line below it.
 * `active` (optional): how many filters are set, shown on the button so a hidden filter is never forgotten.
 * Layout rules: `.toolbar-filters` in index.css (shared with DataToolbar).
 *
 * With a single filter there is nothing to fold away: it shows straight beside the search, no "Filters" button.
 */

/** How many filter controls are inside `node`, looking through fragments and one plain wrapper <div>. */
export function countFilters(node) {
  const flat = [];
  const walk = (child) => {
    React.Children.forEach(child, (c) => {
      if (c === null || c === undefined || c === false || c === '') return;
      if (React.isValidElement(c) && c.type === Fragment) walk(c.props.children);
      else flat.push(c);
    });
  };
  walk(node);
  // a lone <div> wrapping several controls holds them all (`.toolbar-filters > div:only-child`)
  if (flat.length === 1 && React.isValidElement(flat[0]) && flat[0].type === 'div') {
    const inner = countFilters(flat[0].props.children);
    return inner > 1 ? inner : 1;
  }
  return flat.length;
}

export function MobileFilters({ children, active = 0, className = '', buttonClassName = '' }) {
  const [open, setOpen] = useState(false);
  if (countFilters(children) <= 1) {
    return <div className={cn('toolbar-single lg:contents', className)}>{children}</div>;
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={cn(
          'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors lg:hidden',
          open || active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-card text-foreground',
          buttonClassName
        )}
      >
        <SlidersIcon className="size-4" />
        Filters
        {active > 0 && (
          <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
            {active}
          </span>
        )}
      </button>
      <div className={cn('toolbar-filters lg:contents', !open && 'is-closed', className)}>{children}</div>
    </>
  );
}

export default MobileFilters;
