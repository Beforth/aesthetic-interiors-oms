import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { NavDot, useTabDots } from '../../context/TabDotsContext';
import { getNavigationForUser } from '../../config/navigation';
import { cn } from '../../lib/utils';
import Icon from '../ui/Icon';
import { XIcon, ChevronDownIcon } from '../ui/icons';

/**
 * The tabbed layout's two bars under the header:
 *  - TopMenu: the menu across the top (instead of the sidebar). A section with several pages (Payments, Expenses,
 *    Leave) opens a small list. Clicking opens the page in a tab; Ctrl/⌘-click or a middle click always opens a new one.
 *  - TabStrip: the open pages, like browser tabs. Click to switch, × to close; a middle click closes too.
 */

/** A readable name for an open page: its menu name, plus what is open inside it (Project #12, New project...). */
export function tabTitle(path, navItems) {
  const clean = String(path || '/').split('?')[0];
  const flat = navItems.flatMap((item) =>
    item.items?.length ? item.items.map((sub) => ({ ...sub, icon: item.icon, parent: item.label })) : [item]
  );
  const exact = flat.find((item) => item.path.split('?')[0] === clean);
  if (clean === '/home') return { label: 'Home', icon: 'home' };
  if (exact) return { label: exact.parent && exact.parent !== exact.label ? `${exact.parent} · ${exact.label}` : exact.label, icon: exact.icon };
  const parts = clean.split('/').filter(Boolean);
  const owner =
    flat.filter((item) => clean.startsWith(`${item.path.split('?')[0]}/`)).sort((a, b) => b.path.length - a.path.length)[0] ||
    navItems.find((item) => `/${parts[0]}` === item.path.split('?')[0]);
  const base = owner?.parent || owner?.label || (parts[0] ? parts[0][0].toUpperCase() + parts[0].slice(1) : 'Home');
  const rest = parts.slice(1);
  let label = base;
  if (rest[0] === 'new') label = `New ${base.replace(/s$/, '').toLowerCase()}`;
  else if (rest.length) label = `${base.replace(/s$/, '')} #${rest[rest.length - 1]}`;
  return { label, icon: owner?.icon || 'file' };
}

function MenuSection({ item, activePath, onOpen }) {
  const [open, setOpen] = useState(false);
  const dots = useTabDots();
  const [at, setAt] = useState(null); // where the list opens, on screen
  const box = useRef(null);
  const list = useRef(null);
  const closeTimer = useRef(null);
  const subs = item.items?.length > 1 ? item.items : null;
  const target = subs ? subs[0].path : item.path;
  const base = item.path.split('?')[0];
  const active = activePath === base || activePath.startsWith(`${base}/`) || (subs || []).some((s) => activePath.startsWith(s.path.split('?')[0]));

  // The menu bar scrolls sideways, which would cut off a list hanging below it, so the list is drawn on top of the
  // page (a portal) right under its button.
  const show = () => {
    clearTimeout(closeTimer.current);
    const r = box.current?.getBoundingClientRect();
    if (r) setAt({ left: Math.min(r.left, window.innerWidth - 220), top: r.bottom });
    setOpen(true);
  };
  // a short delay, so the pointer can travel from the button to the list
  const hide = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 120);
  };

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !box.current?.contains(e.target) && !list.current?.contains(e.target) && setOpen(false);
    const shut = () => setOpen(false);
    document.addEventListener('mousedown', away);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shut, true);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shut, true);
    };
  }, [open]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const go = (path, e) => {
    const newTab = Boolean(e && (e.ctrlKey || e.metaKey || e.button === 1));
    onOpen(path, { newTab });
    setOpen(false);
  };

  return (
    <div ref={box} className="relative shrink-0" onMouseLeave={() => subs && hide()}>
      <button
        type="button"
        onClick={(e) => (subs ? (open ? setOpen(false) : show()) : go(target, e))}
        onAuxClick={(e) => e.button === 1 && !subs && go(target, e)}
        onMouseEnter={() => subs && show()}
        aria-expanded={subs ? open : undefined}
        className={cn(
          'flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors',
          active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        )}
      >
        <Icon name={item.icon} size={15} className="hidden xl:block" />
        {item.label}
        {dots.has(item) && <NavDot />}
        {subs && <ChevronDownIcon className={cn('size-3.5 transition-transform', open && 'rotate-180')} />}
      </button>
      {subs && open && at && createPortal(
        <div
          ref={list}
          className="fixed z-[60] pt-1"
          style={{ left: at.left, top: at.top }}
          onMouseEnter={() => clearTimeout(closeTimer.current)}
          onMouseLeave={hide}
        >
          <ul className="min-w-48 rounded-xl border border-border bg-popover p-1 shadow-lg">
            {subs.map((sub) => (
              <li key={sub.path}>
                <button
                  type="button"
                  onClick={(e) => go(sub.path, e)}
                  onAuxClick={(e) => e.button === 1 && go(sub.path, e)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors',
                    activePath.startsWith(sub.path.split('?')[0]) ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted'
                  )}
                >
                  {sub.label}
                  {dots.has(sub) && <NavDot />}
                </button>
              </li>
            ))}
          </ul>
        </div>,
        document.body
      )}
    </div>
  );
}

export function TopMenu({ activePath, onOpen }) {
  const { hasPermission } = useAuth();
  const items = getNavigationForUser(hasPermission);
  return (
    <nav aria-label="Main menu" className="flex min-w-0 items-center gap-0.5 overflow-x-auto px-3 [scrollbar-width:none]">
      {items.map((item) => (
        <MenuSection key={item.id} item={item} activePath={activePath} onOpen={onOpen} />
      ))}
    </nav>
  );
}

export function TabStrip({ tabs, activeId, onActivate, onClose, onCloseOthers }) {
  const { hasPermission } = useAuth();
  const navItems = getNavigationForUser(hasPermission);
  const activeRef = useRef(null);
  const dots = useTabDots();

  // keep the tab on screen visible in the strip
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  return (
    <div className="flex min-w-0 items-end gap-1 overflow-x-auto px-3 pt-1.5 [scrollbar-width:thin]" role="tablist" aria-label="Open pages">
      {tabs.map((tab) => {
        const { label, icon } = tabTitle(tab.path, navItems);
        const active = tab.id === activeId;
        return (
          <div
            key={tab.id}
            ref={active ? activeRef : undefined}
            role="tab"
            aria-selected={active}
            tabIndex={0}
            title={label}
            onClick={() => onActivate(tab.id)}
            onAuxClick={(e) => e.button === 1 && !tab.pinned && onClose(tab.id)}
            onDoubleClick={() => tabs.length > 1 && onCloseOthers(tab.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onActivate(tab.id);
              if (e.key === 'Delete' && !tab.pinned) onClose(tab.id);
            }}
            className={cn(
              tab.pinned ? 'w-auto min-w-0 shrink-0 pr-3' : 'w-48 min-w-28 shrink',
              'group relative flex h-9 cursor-pointer select-none items-center gap-2 rounded-t-lg border border-b-0 pl-3 pr-1.5 text-[13px] transition-colors',
              active
                ? 'z-10 -mb-px border-border bg-background font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:bg-muted/70 hover:text-foreground'
            )}
          >
            <Icon name={icon} size={14} className={cn('shrink-0', active ? 'text-primary' : '')} />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {(tab.pinned ? !active && dots.any : dots.has(tab)) && <NavDot />}
            {!tab.pinned && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
              aria-label={`Close ${label}`}
              title="Close"
              className={cn(
                'grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground',
                active ? 'opacity-100' : 'opacity-60 group-hover:opacity-100'
              )}
            >
              <XIcon className="size-3.5" />
            </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
