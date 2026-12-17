import React, { useMemo, useSyncExternalStore } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import BottomNav from './BottomNav';
import CommandPalette from './CommandPalette';
import { SidebarProvider } from '../ui/sidebar';
import ErrorBoundary from '../common/ErrorBoundary';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { WifiOffIcon, ArrowLeftIcon } from '../ui/icons';
import AppModeTopbar from './AppModeTopbar';
import { AppModeBottomBar } from './AppModeNav';
import { useAuth } from '../../context/AuthContext';
import { usesHomeScreen, usesTopTabs } from '../../config/appMode';
import { useEscapeBack } from '../../hooks/useEscape';
import { useWorkTabs } from '../../hooks/useWorkTabs';
import { TabVisibleContext, WorkTabsContext } from '../../context/TabVisibleContext';
import { TabDotsProvider } from '../../context/TabDotsContext';
import { DraftOffer } from '../domain/FormDraft';
import { TopMenu, TabStrip } from './WorkTabs';

// laptop and wider: where the tabbed layout is used
const WIDE = '(min-width: 1024px)';
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const media = window.matchMedia(WIDE);
      media.addEventListener('change', cb);
      return () => media.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => true
  );
}

/** One open tab's page, at that tab's own address. Mounted once opened and kept, hidden, while another tab is shown. */
function TabPage({ tab, active, location, Routes: ShellRoutes }) {
  const tabLocation = useMemo(() => {
    const [pathname, search = ''] = tab.path.split('?');
    return { pathname, search: search ? `?${search}` : '', hash: '', state: null, key: tab.id };
  }, [tab.path, tab.id]);
  const shown = active ? location : tabLocation;
  return (
    <TabVisibleContext.Provider value={active}>
      {/* each tab scrolls on its own, so coming back to a tab finds it where it was left */}
      <div className={active ? `h-full overflow-y-auto${tab.id === 'home' ? ' room-backdrop room-home' : ''}` : 'hidden'} role="tabpanel" aria-hidden={!active}>
        <main className="w-full px-5 py-5 xl:px-8">
          {active && <DraftOffer />}
          <ErrorBoundary key={shown.pathname}>
            <ShellRoutes location={shown} />
          </ErrorBoundary>
        </main>
      </div>
    </TabVisibleContext.Provider>
  );
}

/**
 * The tabbed layout (config/appMode → usesTopTabs): header, the menu across the top, the open tabs, and the pages.
 * Every opened tab stays mounted until closed, so a half-filled form or a scrolled list is still there on return.
 */
function TabbedShell({ currentUser, offlineBar, tabRoutes }) {
  const location = useLocation();
  const { tabs, activeId, open, activate, close, closeOthers, back, goHome } = useWorkTabs(currentUser?.id);
  // a tab's page is only built once it has been opened, so a reload with many saved tabs stays quick
  const seen = React.useRef(new Set());
  seen.current.add(activeId);
  const activePath = location.pathname;
  // Home is just the app icons and, top right, the person's details: no search, menu or tabs until a page is open
  const onHome = activeId === 'home';
  useEscapeBack('/home', goHome);
  // "x" closes the open tab, one per press. Never while typing, never with Ctrl/Alt/Cmd (Ctrl+X is cut), never Home,
  // and not while a window (dialog) is open on top of the page.
  React.useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'x' && e.key !== 'X') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      const el = e.target;
      const typing = el?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName || '') || el?.closest?.('[role="combobox"], [role="listbox"]');
      if (typing || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const active = tabs.find((t) => t.id === activeId);
      if (!active || active.pinned) return;
      e.preventDefault();
      close(activeId);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tabs, activeId, close]);
  const tabsValue = useMemo(() => ({ open, paths: tabs.filter((t) => !t.pinned).map((t) => t.path.split('?')[0]) }), [open, tabs]);

  return (
    <SidebarProvider>
      <WorkTabsContext.Provider value={tabsValue}>
      <div className="app-wash flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
        <div className={`flex shrink-0 items-center gap-3 pl-4 ${onHome ? '' : 'border-b border-border bg-card/80 backdrop-blur'}`}>
          <button type="button" onClick={() => open('/home')} className="flex shrink-0 cursor-pointer items-center gap-2.5" title="Home">
            <span className="surface-brand grid size-9 place-items-center rounded-lg text-sm font-bold text-primary-foreground shadow-sm">A</span>
            <span className="hidden text-left 2xl:block">
              <span className="block text-sm font-semibold leading-tight text-foreground">Aesthetic Interiors</span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Operations System</span>
            </span>
          </button>
          {!onHome && (
            <button
              type="button"
              onClick={back}
              aria-label="Go back"
              title="Go back"
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeftIcon className="size-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <Topbar userOnly={onHome} onHome={onHome ? undefined : goHome} />
          </div>
        </div>
        {!onHome && (
          <>
            <div className="shrink-0 border-b border-border bg-card/80 py-1.5 backdrop-blur">
              <TopMenu activePath={activePath} onOpen={open} />
            </div>
            <div className="shrink-0 border-b border-border bg-muted/40">
              <TabStrip tabs={tabs} activeId={activeId} onActivate={activate} onClose={close} onCloseOthers={closeOthers} />
            </div>
          </>
        )}
        {offlineBar}
        <div className="min-h-0 flex-1">
          {tabs.map((tab) =>
            seen.current.has(tab.id) ? (
              <TabPage key={tab.id} tab={tab} active={tab.id === activeId} location={location} Routes={tabRoutes} />
            ) : null
          )}
        </div>
        <CommandPalette />
      </div>
      </WorkTabsContext.Provider>
    </SidebarProvider>
  );
}

/** Esc for the layouts without tabs: Home is the app icons, or the dashboard for the Owner. */
function EscapeBack({ home }) {
  const navigate = useNavigate();
  useEscapeBack(home, () => navigate(home));
  return null;
}

/**
 * Main application shell wrapping all authenticated screens.
 * Responsive: collapsible icon rail on desktop (>=1024px) with tooltip labels,
 * slide-over drawer on tablet/mobile (<1024px), topbar with toggle trigger,
 * and fixed bottom navigation for quick mobile actions.
 */
export function AppShell(props) {
  return (
    <TabDotsProvider>
      <Shell {...props} />
    </TabDotsProvider>
  );
}

function Shell({ tabRoutes }) {
  const isOnline = useOnlineStatus();
  const { currentUser } = useAuth();
  const wide = useWide();
  // A page starts fresh when the address changes, so a form opened inside it (Add Expense, for example) does not
  // stay on screen. Tabs that only change "?tab=" keep the page as it is.
  const { pathname } = useLocation();
  const pageKey = pathname;
  // Lock the document to the viewport while the shell is mounted, so the
  // browser window itself can never scroll (only the content pane scrolls).
  // Any absolutely positioned stray element (e.g. an `sr-only` file input)
  // must not push the sidebar/topbar off screen.
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.add('app-shell-root');
    return () => root.classList.remove('app-shell-root');
  }, []);

  const offlineBar = !isOnline && (
    <div className="bg-warning/15 border-b border-warning/30 px-3 sm:px-4 py-1.5 flex items-center justify-center gap-2 text-xs text-warning-foreground font-medium shrink-0">
      <WifiOffIcon className="size-3.5 text-warning shrink-0" />
      <span>Working offline — cached records and features remain accessible.</span>
    </div>
  );

  // Browser-style tabs with the menu across the top (see config/appMode), on laptops only
  if (tabRoutes && wide && usesTopTabs(currentUser)) {
    return <TabbedShell currentUser={currentUser} offlineBar={offlineBar} tabRoutes={tabRoutes} />;
  }

  // Phone-style app (see config/appMode): a home screen of app icons, one screen open at a time, no sidebar.
  if (usesHomeScreen(currentUser)) {
    return (
      <SidebarProvider>
        <div className="app-wash h-dvh bg-background flex flex-col text-foreground w-full overflow-hidden">
          <EscapeBack home="/home" />
          <AppModeTopbar />
          {offlineBar}
          <div className={`flex-1 min-w-0 overflow-y-auto${pathname === '/home' ? ' room-backdrop room-home' : ''}`}>
            {/* the whole width on a laptop; on a phone, room left for the bottom bar */}
            <main className="w-full px-3 pb-24 pt-4 sm:px-5 lg:px-8 lg:pb-6">
              <DraftOffer />
              <ErrorBoundary key={pageKey}>
                <Outlet />
              </ErrorBoundary>
            </main>
          </div>
          <AppModeBottomBar />
        </div>
      </SidebarProvider>
    );
  }

  return (
    <SidebarProvider>
      <div className="app-wash h-dvh bg-background flex flex-col text-foreground w-full overflow-hidden">
        <div className="flex flex-1 h-full overflow-hidden lg:gap-3 lg:p-3">
          <EscapeBack home="/dashboard" />
          {/* Responsive Sidebar (collapsible rail on desktop, slide-over drawer on mobile < 1024px) */}
          <Sidebar />

          {/* Main Content Area: Topbar permanently sticky at top, only page body scrolls */}
          <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden lg:gap-3">
            <Topbar />
            {!isOnline && (
              <div className="bg-warning/15 border-b border-warning/30 px-3 sm:px-4 py-1.5 flex items-center justify-center gap-2 text-xs text-warning-foreground font-medium shrink-0 animate-in fade-in duration-300">
                <WifiOffIcon className="size-3.5 text-warning shrink-0" />
                <span>Working offline — cached records and features remain accessible.</span>
              </div>
            )}

            <div className="flex-1 min-w-0 overflow-y-auto">
              <main className="px-3 sm:px-5 lg:px-1 py-4 sm:py-5 lg:pt-1 w-full pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-3">
                <DraftOffer />
                <ErrorBoundary key={pageKey}>
                  <Outlet />
                </ErrorBoundary>
              </main>
            </div>
          </div>
        </div>

        {/* Mobile Bottom Navigation (< 1024px) */}
        <BottomNav />
        <CommandPalette />
      </div>
    </SidebarProvider>
  );
}

export default AppShell;
