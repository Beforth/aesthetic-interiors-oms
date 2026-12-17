import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isDebug } from '../config/env';
import { apiClient } from '../services/apiClient';
import { useLiveRefresh } from './useLiveRefresh';

/** '5m ago', '2h ago', '3d ago' from an ISO time. */
function ago(iso) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

const ICONS = { attendance: 'attendance', leave: 'leave', tasks: 'tasks', dsr: 'daily-reports', stages: 'projects', payments: 'payments', claims: 'receipt' };

/**
 * The bell's list. Same shape as a plain `useState([...])`: `[notifications, setNotifications]`.
 *
 * Every role gets its own notifications from the server, which also remembers what was read. The sample list passed in
 * is only used in debug mode, where there is no server.
 */
export function useNotifications(sample) {
  const { currentUser } = useAuth();
  const live = !isDebug();
  const [items, setItems] = useState(live ? [] : sample);

  const load = useCallback(async () => {
    if (!live || !currentUser) return;
    try {
      const rows = await apiClient.get('/notifications/');
      setItems(
        rows.map((n) => ({
          id: n.id,
          title: n.title,
          description: n.description,
          time: ago(n.time),
          unread: n.unread,
          path: n.path,
          icon: ICONS[n.kind] || 'bell',
          iconColor: 'text-primary bg-primary/10',
        }))
      );
    } catch {
      // keep what is on screen; the next refresh tries again
    }
  }, [live, currentUser]);

  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(load);

  return [items, setItems];
}

export default useNotifications;
