'use client';

import * as React from 'react';
import { cn } from '../../lib/utils';
import { PanelLeftIcon, ChevronDownIcon, ChevronRightIcon } from './icons';
import { useBackToClose } from '../../hooks/useBackToClose';

interface SidebarContextValue {
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isMobile: boolean;
  openMobile: boolean;
  setOpenMobile: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSidebar: () => void;
}

const SidebarContext = React.createContext<SidebarContextValue | undefined>(undefined);

export function useSidebar() {
  const context = React.useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider');
  }
  return context;
}

export interface SidebarProviderProps {
  children: React.ReactNode;
  defaultCollapsed?: boolean;
  className?: string;
}

export function SidebarProvider({
  children,
  defaultCollapsed = false,
  className,
}: SidebarProviderProps) {
  const [collapsed, setCollapsed] = React.useState<boolean>(() => {
    if (typeof window === 'undefined') return defaultCollapsed;
    try {
      const saved = localStorage.getItem('ae_sidebar_collapsed');
      return saved !== null ? saved === 'true' : defaultCollapsed;
    } catch {
      return defaultCollapsed;
    }
  });

  const [openMobile, setOpenMobile] = React.useState<boolean>(false);
  // the phone's Back button closes the slide-out menu instead of leaving the page
  useBackToClose(openMobile, () => setOpenMobile(false));
  const [isMobile, setIsMobile] = React.useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 1023px)').matches;
  });

  // Track responsive screen size (< 1024px is mobile / tablet)
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(max-width: 1023px)');
    const updateMatch = (e: MediaQueryListEvent | MediaQueryList) => {
      setIsMobile(e.matches);
      if (!e.matches) {
        setOpenMobile(false);
      }
    };
    updateMatch(media);

    const listener = (e: MediaQueryListEvent) => updateMatch(e);
    if (media.addEventListener) {
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    } else {
      media.addListener(listener);
      return () => media.removeListener(listener);
    }
  }, []);

  // Persist desktop collapsed preference
  React.useEffect(() => {
    try {
      localStorage.setItem('ae_sidebar_collapsed', String(collapsed));
    } catch {
      // Ignore localStorage errors
    }
  }, [collapsed]);

  const toggleSidebar = React.useCallback(() => {
    if (isMobile) {
      setOpenMobile((prev) => !prev);
    } else {
      setCollapsed((prev) => !prev);
    }
  }, [isMobile]);

  // Close mobile drawer on Escape key; "[" closes / opens the sidebar (never while typing in a field)
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openMobile) {
        setOpenMobile(false);
        return;
      }
      if (e.key !== '[' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
      if (typing) return;
      e.preventDefault();
      toggleSidebar();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openMobile, toggleSidebar]);

  return (
    <SidebarContext.Provider
      value={{
        collapsed,
        setCollapsed,
        isMobile,
        openMobile,
        setOpenMobile,
        toggleSidebar,
      }}
    >
      <div className={cn('flex min-h-full w-full', className)}>
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export interface SidebarProps extends React.HTMLAttributes<HTMLElement> {
  children?: React.ReactNode;
}

export function Sidebar({ className, children, ...props }: SidebarProps) {
  const { collapsed, isMobile, openMobile, setOpenMobile } = useSidebar();

  // Mobile Slide-over Drawer
  if (isMobile) {
    return (
      <>
        {/* Backdrop overlay */}
        {openMobile && (
          <div
            tabIndex={-1}
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs transition-opacity duration-200 animate-fadeIn"
            onClick={() => setOpenMobile(false)}
          />
        )}

        {/* Slide-over panel */}
        <aside
          role={openMobile ? 'dialog' : undefined}
          aria-modal={openMobile ? true : undefined}
          aria-hidden={openMobile ? undefined : true}
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex flex-col w-72 max-w-[85vw] bg-card border-r border-border shadow-2xl transition-transform duration-300 ease-in-out',
            openMobile ? 'translate-x-0' : '-translate-x-full',
            className
          )}
          {...props}
        >
          {children}
        </aside>
      </>
    );
  }

  // Desktop Rail / Collapsible Sidebar
  return (
    <aside
      className={cn(
        'relative h-full z-30 flex flex-col shrink-0 rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgb(15_23_42/0.04)] transition-[width] duration-300 ease-in-out select-none',
        collapsed ? 'w-16' : 'w-64',
        className
      )}
      {...props}
    >
      {children}
    </aside>
  );
}

export interface SidebarHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function SidebarHeader({ className, children, ...props }: SidebarHeaderProps) {
  const { collapsed, isMobile } = useSidebar();
  const isCollapsed = !isMobile && collapsed;

  return (
    <div
      className={cn(
        'flex h-16 shrink-0 items-center gap-3 transition-all duration-200',
        isCollapsed ? 'justify-center px-2' : 'px-4',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface SidebarContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function SidebarContent({ className, children, ...props }: SidebarContentProps) {
  const { collapsed, isMobile } = useSidebar();
  const isCollapsed = !isMobile && collapsed;

  return (
    <div
      className={cn(
        'flex flex-1 flex-col py-3 space-y-4',
        isCollapsed ? 'px-2 overflow-visible' : 'px-3 overflow-y-auto overflow-x-hidden',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface SidebarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
  children?: React.ReactNode;
}

export function SidebarGroup({ label, className, children, ...props }: SidebarGroupProps) {
  const { collapsed, isMobile } = useSidebar();
  const isCollapsed = !isMobile && collapsed;

  return (
    <div className={cn('flex flex-col gap-1', className)} {...props}>
      {label && !isCollapsed && (
        <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground truncate">
          {label}
        </div>
      )}
      {label && isCollapsed && (
        <div className="my-1.5 h-px bg-border/60 mx-1" title={label} />
      )}
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

export interface SidebarSubItem {
  /** a blue dot: something new there */
  dot?: boolean;
  label: string;
  active?: boolean;
  onClick?: () => void;
  badge?: string | number;
}

export interface SidebarItemProps {
  /** a blue dot: something new inside */
  dot?: boolean;
  icon?: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: string | number;
  onClick?: () => void;
  items?: SidebarSubItem[];
  className?: string;
}

export function SidebarItem({
  icon,
  label,
  active = false,
  badge,
  dot = false,
  onClick,
  items,
  className,
}: SidebarItemProps) {
  const { collapsed, isMobile, setOpenMobile } = useSidebar();
  const isCollapsed = !isMobile && collapsed;

  const hasSubItems = items && items.length > 0;
  const isAnySubActive = hasSubItems && items.some((it) => it.active);

  // Auto-expand submenu if any sub-item is active on mount
  const [expanded, setExpanded] = React.useState<boolean>(() => Boolean(active || isAnySubActive));

  // Auto-expand when navigating into a sub-item from outside
  const prevActiveRef = React.useRef(isAnySubActive);
  React.useEffect(() => {
    if (isAnySubActive && !prevActiveRef.current) {
      setExpanded(true);
    }
    prevActiveRef.current = isAnySubActive;
  }, [isAnySubActive]);

  const handleClick = (e: React.MouseEvent) => {
    if (isCollapsed) {
      // In collapsed desktop rail mode, clicking MUST always navigate to the item's page!
      if (onClick) onClick();
      return;
    }
    if (hasSubItems) {
      const nextExpanded = !expanded;
      setExpanded(nextExpanded);
      // If opening and not already on one of its sub-routes, navigate to primary default path
      if (nextExpanded && onClick && !isAnySubActive) {
        onClick();
      }
    } else {
      if (onClick) onClick();
      if (isMobile) setOpenMobile(false);
    }
  };

  const isCurrentActive = active || (!isCollapsed && isAnySubActive && !expanded);

  return (
    <div className="relative group/sidebar-item flex flex-col">
      <button
        type="button"
        onClick={handleClick}
        aria-label={label}
                className={cn(
          'group relative flex w-full items-center gap-3 rounded-lg text-sm font-medium transition-colors select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          isCollapsed ? 'h-10 justify-center px-0' : 'min-h-[40px] px-3 py-2',
          isCurrentActive
            ? 'bg-brand-50 text-primary font-semibold before:absolute before:top-1/2 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-primary ' +
              (isCollapsed ? 'before:-left-2' : 'before:-left-3')
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          className
        )}
      >
        {/* Icon */}
        {icon && (
          <span
            className={cn(
              'shrink-0 text-base transition-colors flex items-center justify-center',
              isCurrentActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
              'relative',
              isCollapsed ? 'size-5' : 'size-4'
            )}
          >
            {icon}
            {dot && isCollapsed && <span role="img" aria-label="New" className="absolute -right-1.5 -top-1.5 size-2.5 rounded-full border-2 border-card bg-primary" />}
          </span>
        )}

        {/* Text Label */}
        {!isCollapsed && (
          <span className="truncate flex-1 text-left">{label}</span>
        )}
        {!isCollapsed && dot && <span role="img" aria-label="New" title="Something new here" className="size-2 shrink-0 rounded-full bg-primary" />}

        {/* Badge */}
        {!isCollapsed && badge !== undefined && (
          <span className="ml-auto inline-flex items-center justify-center rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
            {badge}
          </span>
        )}

        {/* Sub-item Expand Chevron */}
        {!isCollapsed && hasSubItems && (
          <span className="ml-auto text-muted-foreground transition-transform duration-200">
            {expanded ? (
              <ChevronDownIcon className="size-3.5" />
            ) : (
              <ChevronRightIcon className="size-3.5" />
            )}
          </span>
        )}
      </button>

      {/* Hover Tooltip when Collapsed on Desktop */}
      {isCollapsed && (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 ml-3 -translate-y-1/2 z-50 hidden rounded-md bg-popover text-popover-foreground border border-border px-2.5 py-1 text-xs font-medium shadow-md whitespace-nowrap group-hover/sidebar-item:flex items-center gap-1.5 animate-fadeIn"
        >
          <span>{label}</span>
          {badge !== undefined && (
            <span className="rounded-full bg-primary px-1.5 py-0.2 text-[9px] font-bold text-primary-foreground">
              {badge}
            </span>
          )}
        </div>
      )}

      {/* Accordion Submenu Items (Expanded Mode) */}
      {!isCollapsed && hasSubItems && expanded && (
        <div className="ml-6 mt-1 flex flex-col gap-0.5 border-l border-border/70 pl-2">
          {items.map((subItem, index) => (
            <button
              key={`${subItem.label}-${index}`}
              type="button"
              onClick={() => {
                if (subItem.onClick) subItem.onClick();
                if (isMobile) setOpenMobile(false);
              }}
              className={cn(
                'flex items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium transition-colors text-left select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-primary',
                subItem.active
                  ? 'bg-brand-50 text-primary font-semibold'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <span className="truncate">{subItem.label}</span>
              {subItem.dot && <span role="img" aria-label="New" className="ml-2 size-2 shrink-0 rounded-full bg-primary" />}
              {subItem.badge !== undefined && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-primary/15 px-1.5 py-0.2 text-[9px] font-bold text-primary">
                  {subItem.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export interface SidebarFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function SidebarFooter({ className, children, ...props }: SidebarFooterProps) {
  const { collapsed, isMobile } = useSidebar();
  const isCollapsed = !isMobile && collapsed;

  return (
    <div
      className={cn(
        'mt-auto shrink-0 border-t border-border flex flex-col gap-1',
        isCollapsed ? 'p-2 items-center' : 'p-3',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface SidebarTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
}

export function SidebarTrigger({ className, icon, onClick, children, ...props }: SidebarTriggerProps) {
  const { toggleSidebar } = useSidebar();

  return (
    <button
      type="button"
      onClick={(e) => {
        if (onClick) onClick(e);
        toggleSidebar();
      }}
      aria-label="Toggle sidebar"
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-2xs transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer',
        className
      )}
      {...props}
    >
      {children || icon || <PanelLeftIcon className="size-4" />}
    </button>
  );
}
