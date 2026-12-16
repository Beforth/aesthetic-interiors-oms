import React, { useState } from 'react';
import { SlidersIcon } from './icons';
import SearchInput from './SearchInput';
import { countFilters } from './MobileFilters';
import { cn } from '../../lib/utils';

/**
 * Standard data filter & action toolbar used above tables and grid views.
 *
 * variant="default" — bordered surface with a subtle shadow.
 * variant="clean"   — open toolbar with no surrounding box. The search keeps
 *                     its own outline so it stays visible, but never sits
 *                     nested inside another bordered container.
 *
 * layout="auto"     — wraps controls responsively (default).
 * layout="inline"   — keeps search and every filter on one aligned line on a laptop.
 *
 * On phones and tablets (below 1024px) both layouts show the search across the width with a "Filters" button
 * beside it; the button opens the filters as a two-column grid, so nothing needs sideways scrolling.
 * A single filter needs no button: it sits straight beside the search on every screen.
 */
export function DataToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  searchVariant,
  filters,
  actions,
  totalCount,
  variant = 'default',
  layout = 'auto',
  className = '',
}) {
  const isClean = variant === 'clean';
  const isInline = layout === 'inline';
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchMode = searchVariant || 'default';
  const filterCount = filters ? countFilters(filters) : 0;
  const singleFilter = filterCount === 1;

  return (
    <div
      className={cn(
        isInline
          ? 'flex flex-col items-stretch gap-3 lg:flex-row lg:items-center lg:overflow-x-auto lg:pb-1'
          : 'flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3',
        isClean
          ? 'bg-transparent py-2'
          : 'bg-surface border border-border rounded p-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)]',
        className
      )}
    >
      <div
        className={cn(
          isInline
            ? 'flex flex-col items-stretch gap-3 lg:flex-row lg:items-center lg:shrink-0'
            : 'flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 min-w-0'
        )}
      >
        <div className="flex items-center gap-2">
        {onSearchChange && (
          <div
            className={cn(
              'min-w-0 flex-1 lg:flex-none',
              isInline ? 'w-full lg:w-64' : 'w-full',
              !isInline && (isClean ? 'sm:max-w-sm' : 'sm:max-w-xs')
            )}
          >
            <SearchInput
              value={searchValue}
              onChange={(e) =>
                typeof onSearchChange === 'function' &&
                onSearchChange(e.target.value)
              }
              placeholder={searchPlaceholder}
              variant={searchMode}
            />
          </div>
        )}
        {/* one filter: right beside the search, nothing to unfold */}
        {singleFilter && <div className="toolbar-single flex shrink-0 items-center gap-2">{filters}</div>}
        {/* phones: two or more filters fold behind one button */}
        {filterCount > 1 && (
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className={cn(
              'inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors lg:hidden',
              filtersOpen ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-card text-foreground',
              !onSearchChange && 'w-full justify-center'
            )}
          >
            <SlidersIcon className="size-4" />
            Filters
          </button>
        )}
        </div>

        {filterCount > 1 && (
          <div
            className={cn(
              'toolbar-filters flex items-center gap-2',
              isInline ? 'lg:shrink-0 lg:flex-nowrap' : 'flex-wrap',
              !filtersOpen && 'is-closed'
            )}
          >
            {filters}
          </div>
        )}

        {totalCount !== undefined && (
          <span className="hidden lg:inline-flex text-xs text-muted-foreground font-medium whitespace-nowrap">
            ({totalCount} {totalCount === 1 ? 'record' : 'records'})
          </span>
        )}
      </div>

      {actions && (
        <div className="flex items-center gap-2 flex-wrap justify-end shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

export default DataToolbar;
