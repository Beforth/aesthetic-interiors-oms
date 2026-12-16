import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { findHomeApp, getHomeApps } from '../../config/appMode';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';
import GlobalSearch from './GlobalSearch';
import { InstallAppButton } from '../common/InstallApp';
import { ChangePasswordModal } from '../domain/PasswordModals';
import { useEscapeToClose } from '../../hooks/useEscape';
import { useGoBack } from '../../hooks/useGoBack';

/**
 * The slim top bar of the phone-style app. On the home screen it shows the company name; inside an app it shows
 * a Home button and the app's name. The person's avatar opens Change password and Log out.
 * The search box sits in the middle of the bar on a laptop; on a phone it gets its own full-width row under the bar
 * on the home screen (inside an app the bar stays slim, so the page keeps its room).
 */
export function AppModeTopbar() {
  const { currentUser, hasPermission, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const apps = useMemo(() => getHomeApps(hasPermission), [hasPermission]);
  const onHome = pathname === '/home';
  useEscapeToClose(menuOpen, () => setMenuOpen(false));
  const goBack = useGoBack();
  const canDashboard = ['tasks.updateOwn', 'attendance.markOwn', 'tasks.viewAll'].some((p) => hasPermission(p));
  const app = onHome ? null : findHomeApp(apps, pathname);

  const signOut = async () => {
    setMenuOpen(false);
    try {
      await logout();
    } finally {
      navigate('/login');
    }
  };

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-card/95 backdrop-blur">
    <div className="grid h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 sm:px-4 lg:grid-cols-[1fr_minmax(0,36rem)_1fr]">
      <div className="flex min-w-0 items-center gap-2">
      {onHome ? (
        <span className="text-sm font-semibold tracking-tight text-foreground">Aesthetic Interiors</span>
      ) : (
        <>
          <button
            type="button"
            onClick={goBack}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
            aria-label="Go back"
          >
            <Icon name="arrow-left" size={18} />
          </button>
          <span className="min-w-0 truncate text-sm font-semibold text-foreground">{app?.label || ''}</span>
        </>
      )}
      </div>

      {/* laptop: search in the middle of the bar */}
      <div className="hidden min-w-0 justify-center lg:flex">
        <GlobalSearch />
      </div>

      <div className="flex items-center justify-end gap-1.5">

      {/* on laptops the bottom bar is hidden, so Home and Dashboard sit up here */}
      <div className="hidden items-center gap-1.5 lg:flex">
        {!onHome && (
          <button
            type="button"
            onClick={() => navigate('/home')}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <Icon name="grid" size={16} />
            Home
          </button>
        )}
        {canDashboard && !pathname.startsWith('/dashboard') && (
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <Icon name="dashboard" size={16} />
            Dashboard
          </button>
        )}
      </div>

      <InstallAppButton label="Install" />

      <div className="relative lg:ml-1.5">
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          className="cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Account"
          aria-expanded={menuOpen}
        >
          <Avatar name={currentUser?.name || 'User'} src={currentUser?.avatar} size="sm" />
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} aria-hidden="true" />
            <div className="absolute right-0 z-40 mt-2 w-52 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
              <div className="border-b border-border px-3 py-2.5">
                <p className="truncate text-sm font-semibold text-foreground">{currentUser?.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">{currentUser?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setPasswordOpen(true);
                }}
                className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-sm text-foreground hover:bg-muted"
              >
                <Icon name="lock" size={15} />
                Change password
              </button>
              <button
                type="button"
                onClick={signOut}
                className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-sm text-destructive hover:bg-destructive/10"
              >
                <Icon name="logout" size={15} />
                Log out
              </button>
            </div>
          </>
        )}
      </div>
      </div>
    </div>
      {/* phone, home screen: the search box on its own row, full width */}
      {onHome && (
        <div className="px-3 pb-3 sm:px-4 lg:hidden">
          <GlobalSearch className="max-w-none" />
        </div>
      )}
      <ChangePasswordModal isOpen={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </header>
  );
}

export default AppModeTopbar;
