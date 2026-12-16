import React, { useState } from 'react';
import { cn } from '../../lib/utils';
import { ChevronDownIcon } from './icons';

/**
 * befui Card component conforming to https://befui.vercel.app/
 * (Radix + Tailwind CSS variables design system)
 *
 * `collapsible`: on phones and tablets (below 1024px) the card shows only its header with an arrow, and a tap opens
 * the rest, so a long dashboard stays short. On a laptop it is always open. `defaultOpen` starts it open on phones.
 */
export const Card = React.forwardRef(function Card(
  {
    title,
    subtitle,
    headerAction,
    children,
    className = '',
    bodyClassName = '',
    hoverable = false,
    collapsible = false,
    defaultOpen = false,
    ...rest
  },
  ref
) {
  const hasHeader = title || subtitle || headerAction;
  const [open, setOpen] = useState(defaultOpen);
  const folds = collapsible && hasHeader;
  const closed = folds && !open;
  // a tap on the header opens or closes it, but not a tap on a link or button inside the header
  const toggle = (event) => {
    if (event.target.closest('a, button:not([data-card-toggle]), input, select')) return;
    setOpen((value) => !value);
  };

  return (
    <div
      ref={ref}
      className={cn(
        'rounded-xl border border-border bg-card text-card-foreground soft-card overflow-hidden',
        hoverable && 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md',
        className
      )}
      {...rest}
    >
      {hasHeader && (
        <div
          className={cn(
            'px-5 py-3.5 border-b border-border/80 flex items-center justify-between gap-4 bg-muted/20',
            folds && 'max-lg:cursor-pointer max-lg:select-none max-lg:min-h-14',
            closed && 'max-lg:border-b-0'
          )}
          onClick={folds ? toggle : undefined}
        >
          <div className="min-w-0 flex-1">
            {title && <h3 className="text-sm font-semibold tracking-tight text-foreground leading-tight">{title}</h3>}
            {subtitle && <p className="text-[13px] text-muted-foreground mt-0.5">{subtitle}</p>}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
          {folds && (
            <button
              type="button"
              data-card-toggle
              onClick={(event) => {
                // handled here only: without this the header would get the same tap and close it again
                event.stopPropagation();
                setOpen((value) => !value);
              }}
              aria-expanded={open}
              aria-label={open ? `Close ${typeof title === 'string' ? title : 'section'}` : `Open ${typeof title === 'string' ? title : 'section'}`}
              className="-mr-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted lg:hidden"
            >
              <ChevronDownIcon className={cn('size-5 transition-transform duration-200', open && 'rotate-180')} />
            </button>
          )}
        </div>
      )}
      <div className={cn('p-5', bodyClassName, closed && 'max-lg:hidden')}>{children}</div>
    </div>
  );
});

Card.displayName = 'Card';
export default Card;
