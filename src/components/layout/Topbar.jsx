import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Icon from '../ui/Icon';
import IconButton from '../ui/IconButton';
import Avatar from '../ui/Avatar';
import Dropdown from '../ui/Dropdown';
import { SidebarTrigger } from '../ui/sidebar';
import GlobalSearch from './GlobalSearch';
import { InstallAppButton } from '../common/InstallApp';
import TaskAllocationModal from '../common/TaskAllocationModal';
import { ChangePasswordModal } from '../domain/PasswordModals';
import { useNotifications } from '../../hooks/useNotifications';
import notificationService from '../../services/notificationService';

/**
 * Top navigation bar with live global search, Task Allocation shortcut,
 * notifications, and user avatar with logout icon.
 *
 * @param {Object} props
 * @param {function(): void} props.onToggleMobileMenu
 */
/** `userOnly`: the home screen of the tabbed layout (kept for callers; the search box now shows there too). */
export function Topbar({ onToggleMobileMenu, userOnly = false, onHome }) {
  const { currentUser, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifications, setNotifications] = useNotifications([
    {
      id: 'n1',
      title: 'Rohit Kumar punched in',
      description: 'At BeForth Nashik • 11:59 AM',
      time: '5m ago',
      unread: true,
      path: '/attendance',
      icon: 'attendance',
      iconColor: 'text-emerald-600 bg-emerald-50',
    },
    {
      id: 'n2',
      title: 'Horizon Heights Site Visit',
      description: 'Client inspection scheduled for 2:00 PM',
      time: '25m ago',
      unread: true,
      path: '/projects',
      icon: 'briefcase',
      iconColor: 'text-blue-600 bg-blue-50',
    },
    {
      id: 'n3',
      title: 'Proof Uploaded: Skyline Tower',
      description: 'Supervisor uploaded 3 quality photos',
      time: '1h ago',
      unread: true,
      path: '/tasks',
      icon: 'tasks',
      iconColor: 'text-amber-600 bg-amber-50',
    },
    {
      id: 'n4',
      title: 'Attendance Regularization',
      description: 'Amit Sharma submitted missed punch request',
      time: '2h ago',
      unread: false,
      path: '/attendance',
      icon: 'bell',
      iconColor: 'text-purple-600 bg-purple-50',
    },
  ]);

  const unreadCount = notifications.filter((n) => n.unread).length;
  const recentNotifications = notifications.slice(0, 5);

  // Notifications bell popover
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const notificationRef = useRef(null);
  const notificationPanelRef = useRef(null);
  // where the panel opens (under the bell), and which items were new when it opened (they stay highlighted)
  const [panelAt, setPanelAt] = useState(null);
  const [newIds, setNewIds] = useState(() => new Set());

  const markNotificationsRead = useCallback(() => {
    setNotifications((prev) =>
      prev.some((n) => n.unread) ? prev.map((n) => ({ ...n, unread: false })) : prev
    );
    notificationService.markAllNotificationsAsRead().catch(() => {
      // The badge is cleared locally even if the server is unavailable.
    });
  }, [setNotifications]);

  const handleBellClick = () => {
    const opening = !isNotificationsOpen;
    if (opening) {
      const r = notificationRef.current?.getBoundingClientRect();
      if (r) setPanelAt({ top: r.bottom + 8, right: Math.max(12, window.innerWidth - r.right) });
      setNewIds(new Set(notifications.filter((n) => n.unread).map((n) => n.id)));
      markNotificationsRead();
    }
    setIsNotificationsOpen(opening);
  };

  const handleSeeMore = () => {
    setIsNotificationsOpen(false);
    markNotificationsRead();
    navigate('/notifications');
  };

  // Close the bell popover on outside click / Escape
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target) &&
        !notificationPanelRef.current?.contains(event.target)
      ) {
        setIsNotificationsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') setIsNotificationsOpen(false);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Keep the badge in sync when notifications are read from the notifications page
  useEffect(() => {
    const handleNotificationsUpdated = () => {
      setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    };
    window.addEventListener(notificationService.EVENT_NAME, handleNotificationsUpdated);
    return () =>
      window.removeEventListener(notificationService.EVENT_NAME, handleNotificationsUpdated);
  }, [setNotifications]);

  // Task Allocation modal state
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  // "Change password" in the account menu
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);


  const handleSignOut = async () => {
    try {
      await logout();
      navigate('/login');
    } catch {
      // AuthContext handles state reset even on network failure
      navigate('/login');
    }
  };


  const userMenuItems = [
    {
      id: 'profile',
      label: currentUser?.name || 'User Profile',
      description: currentUser?.role || 'User',
      disabled: true,
    },
    { id: 'divider-1', divider: true },
    {
      id: 'projects',
      label: 'All Projects',
      icon: 'briefcase',
      onClick: () => navigate('/projects'),
    },
    {
      id: 'tasks',
      label: 'Tasks Board',
      icon: 'clipboard-list',
      onClick: () => navigate('/tasks'),
    },
    {
      id: 'attendance',
      label: 'Staff Attendance',
      icon: 'attendance',
      onClick: () => navigate('/attendance'),
    },
    { id: 'divider-2', divider: true },
    {
      id: 'change-password',
      label: 'Change password',
      icon: 'lock',
      onClick: () => setIsChangePasswordOpen(true),
    },
    {
      id: 'signout',
      label: 'Sign Out',
      icon: 'logout',
      danger: true,
      onClick: handleSignOut,
    },
  ];

  return (
    <>
      {/* three columns, the outer two equal, so the search box sits in the exact middle of the bar */}
      <header className="h-16 bg-background lg:bg-transparent border-b border-border lg:border-b-0 px-3 sm:px-4 lg:px-1 grid grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[1fr_minmax(0,36rem)_1fr] items-center gap-2 shrink-0 z-30">
        {/* Left Section: Mobile Sidebar Drawer Trigger (Desktop trigger is beside Aesthetic Interiors heading) */}
        <div className="flex items-center">
          <span className="lg:hidden">
            <SidebarTrigger />
          </span>
        </div>

        {/* Centre: the same search box for every role */}
        <div className="flex min-w-0 justify-center">
          <GlobalSearch className="min-w-0" />
        </div>

        {/* Right Section: Notifications, Avatar & Logout Icon */}
        <div className="flex items-center justify-end gap-1 sm:gap-2 shrink-0">
          {/* Home: back to the app icons (tabbed layout only) */}
          {onHome && <IconButton icon="home" size="md" variant="outline" ariaLabel="Home" title="Home" onClick={onHome} />}

          <InstallAppButton iconOnly />

          {/* Notifications — the bell opens a small popover with recent items */}
          <div className="relative" ref={notificationRef}>
            <IconButton
              icon="bell"
              size="md"
              variant="outline"
              ariaLabel="View notifications"
              aria-expanded={isNotificationsOpen}
              onClick={handleBellClick}
              className="cursor-pointer"
            />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-0.5 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center pointer-events-none shadow-xs border-2 border-surface">
                {unreadCount}
              </span>
            )}

            {/* The panel is drawn on top of the whole page, so no bar or tab below the header can cover it */}
            {isNotificationsOpen &&
              panelAt &&
              createPortal(
                <div
                  ref={notificationPanelRef}
                  role="dialog"
                  aria-label="Notifications"
                  style={{ top: panelAt.top, right: panelAt.right }}
                  className="fixed z-[70] flex max-h-[min(34rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl animate-in fade-in zoom-in-95 duration-150 max-sm:!left-3 max-sm:!right-3 max-sm:w-auto"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <span className="text-sm font-semibold text-foreground">Notifications</span>
                    {newIds.size > 0 && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{newIds.size} new</span>
                    )}
                  </div>

                  {recentNotifications.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                      <span className="grid size-11 place-items-center rounded-2xl bg-muted text-muted-foreground">
                        <Icon name="bell" size={20} />
                      </span>
                      <span className="text-sm font-medium text-foreground">You're all caught up</span>
                      <span className="text-xs text-muted-foreground">New updates will show here.</span>
                    </div>
                  ) : (
                    <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
                      {recentNotifications.map((notification) => {
                        const fresh = newIds.has(notification.id);
                        return (
                          <li key={notification.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setIsNotificationsOpen(false);
                                navigate(notification.path || '/notifications');
                              }}
                              className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 ${fresh ? 'bg-primary/5' : ''}`}
                            >
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                                <Icon name={notification.icon || 'bell'} size={16} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-start justify-between gap-2">
                                  <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-foreground">{notification.title}</span>
                                  {fresh && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="New" />}
                                </span>
                                {notification.description && (
                                  <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted-foreground">{notification.description}</span>
                                )}
                                {notification.time && <span className="mt-1 block text-[11px] text-muted-foreground">{notification.time}</span>}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={handleSeeMore}
                    className="w-full shrink-0 cursor-pointer border-t border-border px-4 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
                  >
                    See all notifications
                  </button>
                </div>,
                document.body
              )}
          </div>

          {/* User Profile Avatar Dropdown */}
          <Dropdown
            trigger={
              <button
                type="button"
                className="flex items-center gap-2 py-1 pl-1 pr-2 md:pr-3 rounded-full hover:bg-card transition-colors select-none focus:outline-none focus:ring-2 focus:ring-ring/20 cursor-pointer"
                aria-label="User account menu"
                data-no-tooltip
              >
                <Avatar name={currentUser?.name || 'User'} size="md" status="online" />
                <span className="hidden min-w-0 max-w-[11rem] text-left md:block">
                  <span className="block truncate text-[13px] font-semibold leading-tight text-foreground">{currentUser?.name || 'User'}</span>
                  <span className="block truncate text-[11px] leading-tight text-muted-foreground">{currentUser?.email || ''}</span>
                </span>
                <Icon name="chevron-down" size={13} className="text-muted-foreground hidden sm:block" />
              </button>
            }
            items={userMenuItems}
          />

          {/* Logout Icon Button (positioned directly after the avatar / user menu) */}
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign Out"
            aria-label="Sign Out"
            className="grid size-10 place-items-center border border-border bg-card text-text-muted hover:text-danger hover:bg-danger/10 rounded-full transition-colors focus:outline-none focus:ring-1.5 focus:ring-danger/20 shrink-0 cursor-pointer"
          >
            <Icon name="logout" size={16} />
          </button>
        </div>
      </header>

      {/* Task Allocation Modal Dialog */}
      <TaskAllocationModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
      />

      <ChangePasswordModal isOpen={isChangePasswordOpen} onClose={() => setIsChangePasswordOpen(false)} />
    </>
  );
}

export default Topbar;
