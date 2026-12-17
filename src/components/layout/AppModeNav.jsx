import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { NavDot, useTabDots } from '../../context/TabDotsContext';
import { useGoBack } from '../../hooks/useGoBack';
import { cn } from '../../lib/utils';
import Icon from '../ui/Icon';

/**
 * The phone-style app's bottom bar: on phones, Back · Home · Dashboard always at the bottom.
 */

export function AppModeBottomBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { hasPermission } = useAuth();
  const goBack = useGoBack();
  const dots = useTabDots();
  const canDashboard = ['tasks.updateOwn', 'attendance.markOwn', 'tasks.viewAll'].some((p) => hasPermission(p));

  const items = [
    { id: 'back', label: 'Back', icon: 'arrow-left', onClick: goBack, disabled: pathname === '/home' },
    { id: 'home', label: 'Home', icon: 'grid', onClick: () => navigate('/home'), active: pathname === '/home', dot: dots.any && pathname !== '/home' },
    ...(canDashboard
      ? [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard', onClick: () => navigate('/dashboard'), active: pathname.startsWith('/dashboard') }]
      : []),
  ];

  return (
    <nav
      aria-label="App navigation"
      className="fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onClick}
          disabled={item.disabled}
          className={cn(
            'relative flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors disabled:cursor-default disabled:opacity-40',
            item.active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <span className="relative">
            <Icon name={item.icon} size={20} />
            {item.dot && <NavDot className="absolute -right-2 -top-0.5" />}
          </span>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
