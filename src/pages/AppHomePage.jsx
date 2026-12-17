import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWorkTabsOpen } from '../context/TabVisibleContext';
import { NavDot, useTabDots } from '../context/TabDotsContext';
import { getNavigationForUser } from '../config/navigation';
import { ROLE_LABELS } from '../config/roles';
import Icon from '../components/ui/Icon';
import { cn } from '../lib/utils';

/**
 * The home screen: a greeting and every screen the person may open as an app icon with its name.
 *  - Phone: a simple grid of icons, like a phone's home screen; a tap opens that screen.
 *  - Laptop (tabbed layout, managers): the same icons, larger and spread out; a click opens the screen in a new tab
 *    and Home stays as the first tab.
 * A section with several pages (Payments: Received, Pay...) gives one icon per page, named "Payments · Pay" style
 * underneath so two "Settings" are never confused. A search box finds an app by name once there are many.
 */

function useApps(hasPermission) {
  return useMemo(
    () =>
      getNavigationForUser(hasPermission).flatMap((item) =>
        item.items?.length > 1
          ? item.items.map((sub) => ({ id: `${item.id}:${sub.path}`, label: sub.label, group: item.label, path: sub.path, icon: item.icon }))
          : [{ id: item.id, label: item.label, group: '', path: item.items?.[0]?.path || item.path, icon: item.icon }]
      ),
    [hasPermission]
  );
}

/**
 * The room drawing (index.css → .room-backdrop) is painted at the bottom of the page area. This keeps the icons out of
 * it: the icon area gets the height left between its top and the drawing, and scrolls inside that space (fading out
 * at its bottom edge) when there are more icons than fit, so the drawing stays in view and is never covered.
 */
function useSpaceAboveRoom(areaRef, probeRef, deps) {
  const [maxHeight, setMaxHeight] = useState(null);
  useLayoutEffect(() => {
    const area = areaRef.current;
    const page = area?.closest('.room-backdrop');
    if (!area || !page) return undefined;
    const measure = () => {
      const room = probeRef.current?.offsetHeight || 0; // the drawing's height plus its lift above a bottom bar
      const pageBottom = page.getBoundingClientRect().bottom;
      const top = area.getBoundingClientRect().top + page.scrollTop;
      const pageTop = page.getBoundingClientRect().top;
      setMaxHeight(Math.max(160, Math.floor(pageBottom - pageTop - room - (top - pageTop) - 8)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return maxHeight;
}

export function AppHomePage() {
  const { currentUser, hasPermission } = useAuth();
  const navigate = useNavigate();
  const workTabs = useWorkTabsOpen();
  const apps = useApps(hasPermission);
  const dots = useTabDots();
  const areaRef = useRef(null);
  const probeRef = useRef(null);
  const maxHeight = useSpaceAboveRoom(areaRef, probeRef, [apps.length > 8]);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (el) setOverflows(el.scrollHeight > el.clientHeight + 1);
  });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = String(currentUser?.name || '').split(' ')[0];
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  // finding a screen by name is done with the search box in the top bar, so every icon is always shown here
  const shown = apps;
  const openApp = (app) => (workTabs ? workTabs.open(app.path) : navigate(app.path));
  // on a laptop, the apps already open in a tab get a short line under the icon; clicking one goes back to that tab
  const isOpen = (app) => Boolean(workTabs?.paths.includes(app.path.split('?')[0]));
  // a client has only a few apps (Projects, Site updates, Expenses): show those as bigger icons so the screen looks full
  const few = apps.length <= 4;

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-4 lg:space-y-6 lg:pt-2">
      <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground lg:text-sm">{today}</p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-foreground lg:text-3xl">
            {greeting}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          {currentUser?.role ? (
            <p className="text-xs text-muted-foreground lg:text-sm">{ROLE_LABELS?.[currentUser.role] || currentUser.role}</p>
          ) : null}
        </div>
      </div>

      <div
        ref={areaRef}
        className="-mx-1 overflow-y-auto px-1 [scrollbar-width:thin]"
        style={{
          maxHeight: maxHeight ?? undefined,
          ...(overflows ? { maskImage: 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)', WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)', paddingBottom: 24 } : null),
        }}
      >
      {shown.length === 0 ? null : (
        <nav
          aria-label="Apps"
          className={cn(
            'grid',
            few
              ? 'mx-auto max-w-[560px] grid-cols-3 gap-x-3 gap-y-5 pt-2 sm:gap-x-6 lg:pt-4'
              : 'grid-cols-4 gap-x-1 gap-y-2 sm:grid-cols-5 sm:gap-y-4 sm:gap-x-2 lg:grid-cols-6 lg:gap-y-3 xl:grid-cols-7'
          )}
        >
          {shown.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => openApp(app)}
              title={app.group ? `${app.group} · ${app.label}` : app.label}
              className={cn(
                'group flex min-w-0 cursor-pointer flex-col items-center rounded-2xl text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hover:bg-card/85 lg:hover:shadow-sm',
                few ? 'gap-2.5 px-1 py-2 lg:gap-3 lg:py-3' : 'gap-1.5 px-0.5 py-1 lg:gap-2.5 lg:px-1 lg:py-3'
              )}
            >
              <span
                className={cn(
                  'relative grid place-items-center border border-border bg-card text-primary shadow-sm transition-transform group-hover:-translate-y-0.5 group-active:scale-95',
                  few
                    ? 'size-[76px] rounded-[22px] lg:size-[92px] lg:rounded-[26px]'
                    : 'size-[60px] rounded-[18px] lg:size-[76px] lg:rounded-[22px]'
                )}
              >
                <Icon name={app.icon} size={few ? 34 : 27} className={few ? 'lg:size-[40px]' : 'lg:size-[32px]'} />
                {isOpen(app) && <span className="absolute inset-x-0 bottom-1.5 mx-auto h-1 w-4 rounded-full bg-muted-foreground/40" title="Open in a tab" />}
                {dots.has(app) && <NavDot className="absolute -right-1 -top-1 size-4 border-2 border-background" />}
              </span>
              <span className="min-w-0 max-w-full">
                <span className={cn('line-clamp-2 font-medium leading-tight text-foreground', few ? 'text-sm lg:text-base' : 'text-[12.5px] lg:text-sm')}>{app.label}</span>
                {app.group && app.group !== app.label && (
                  <span className="mt-0.5 block truncate text-[10px] leading-tight text-muted-foreground lg:text-[11px]">{app.group}</span>
                )}
              </span>
            </button>
          ))}
        </nav>
      )}
      </div>
      {/* invisible: as tall as the room drawing and its lift, so its size can be read */}
      <div ref={probeRef} aria-hidden className="pointer-events-none invisible absolute h-[calc(var(--room-h,0px)+var(--room-lift,0px))] w-px" />
    </div>
  );
}

export default AppHomePage;
