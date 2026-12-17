import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getBottomNavForUser, getNavigationForUser } from '../../config/navigation';
import { NavDot, useTabDots } from '../../context/TabDotsContext';
import { useEscapeToClose } from '../../hooks/useEscape';
import { useBackToClose } from '../../hooks/useBackToClose';
import Icon from '../ui/Icon';

/**
 * Android-style bottom bar for phones and tablets (< 1024px).
 * Four labelled tabs plus "More", which opens every other part of the app as big tiles, so nothing is hidden
 * behind the menu button. The phone's Back button closes "More".
 */
export function BottomNav() {
  const { hasPermission, currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const dots = useTabDots();
  const all = getNavigationForUser(hasPermission);
  const main = getBottomNavForUser(hasPermission, all.length > 5 ? 4 : 5);
  const rest = all.filter((item) => !main.some((m) => m.id === item.id));

  useBackToClose(moreOpen, () => setMoreOpen(false));
  useEscapeToClose(moreOpen, () => setMoreOpen(false));
  // a tile was tapped: the page changed, so close the sheet
  useEffect(() => setMoreOpen(false), [pathname]);

  if (main.length === 0) return null;
  const moreActive = rest.some((item) => pathname.startsWith(item.path.split('?')[0]) && item.path !== '/');

  return (
    <>
      <nav
        aria-label="Main"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 grid bg-card/95 backdrop-blur border-t border-border px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-2px_12px_rgba(15,23,42,0.06)]"
        style={{ gridTemplateColumns: `repeat(${main.length + (rest.length ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {main.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 min-h-[58px] select-none ${isActive ? 'text-primary font-semibold' : 'text-muted-foreground'}`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`relative grid h-8 w-14 place-items-center rounded-full transition-colors ${isActive ? 'bg-primary/15' : ''}`}>
                  <Icon name={item.icon} size={22} />
                  {dots.has(item) && <NavDot className="absolute right-2.5 top-0.5 size-2.5" />}
                </span>
                <span className="max-w-full truncate px-0.5 text-[12px] leading-tight">{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={`flex flex-col items-center justify-center gap-1 min-h-[58px] select-none cursor-pointer ${moreActive ? 'text-primary font-semibold' : 'text-muted-foreground'}`}
          >
            <span className={`relative grid h-8 w-14 place-items-center rounded-full ${moreActive ? 'bg-primary/15' : ''}`}>
              <Icon name="grid" size={22} />
              {rest.some((item) => dots.has(item)) && <NavDot className="absolute right-2.5 top-0.5 size-2.5" />}
            </span>
            <span className="text-[12px] leading-tight">More</span>
          </button>
        )}
      </nav>

      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Everything else">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMoreOpen(false)} aria-hidden="true" />
          <div className="relative max-h-[88dvh] overflow-y-auto rounded-t-3xl bg-background px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-8 duration-200">
            <span className="mx-auto mb-3 block h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Everything else</h2>
              <button type="button" onClick={() => setMoreOpen(false)} className="grid size-11 place-items-center rounded-full text-muted-foreground active:bg-muted cursor-pointer" aria-label="Close">
                <Icon name="close" size={22} />
              </button>
            </div>
            <ul className="grid grid-cols-2 gap-3">
              {rest.map((item) => (
                <li key={item.id} className="flex flex-col rounded-2xl border border-border bg-card shadow-2xs relative">
                  {dots.has(item) && <NavDot className="absolute right-3 top-3 size-2.5" />}
                  <button
                    type="button"
                    onClick={() => navigate(item.path)}
                    className="flex min-h-[88px] flex-col items-start justify-between gap-2 p-3.5 text-left cursor-pointer active:bg-muted/60 rounded-2xl"
                  >
                    <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                      <Icon name={item.icon} size={22} />
                    </span>
                    <span className="text-[15px] font-semibold leading-tight text-foreground">{item.label}</span>
                  </button>
                  {item.items?.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 px-3 pb-3">
                      {item.items.map((sub) => (
                        <button
                          key={sub.path}
                          type="button"
                          onClick={() => navigate(sub.path)}
                          className="inline-flex items-center gap-1.5 min-h-9 rounded-full bg-muted px-3 text-[13px] font-medium text-foreground cursor-pointer active:bg-primary/15"
                        >
                          {sub.label}
                          {dots.has(sub) && <NavDot />}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full surface-brand text-primary-foreground text-sm font-bold">
                {String(currentUser?.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-foreground">{currentUser?.name}</span>
                <span className="block truncate text-[13px] text-muted-foreground">{currentUser?.title || currentUser?.role}</span>
              </span>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
                className="min-h-11 rounded-full border border-destructive/30 px-4 text-sm font-semibold text-destructive cursor-pointer active:bg-destructive/10"
              >
                Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default BottomNav;
