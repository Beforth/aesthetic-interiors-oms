import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { isDebug } from '../config/env';
import { getNavigationForUser } from '../config/navigation';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { apiClient } from '../services/apiClient';
import { cn } from '../lib/utils';
import { useAuth } from './AuthContext';

/**
 * The blue dots on the navigation tabs: a tab has one while it holds a request, an answer or assigned work the person
 * has not opened yet. The server decides and remembers (GET /notifications/dots/, POST /notifications/seen/), so a dot
 * cleared on the phone is also gone on the laptop. Opening the tab clears it; reading the bell does not.
 */
const TabDotsContext = createContext({ has: () => false, any: false });

const clean = (path) => String(path || '').split('?')[0];
const under = (path, tab) => path === tab || path.startsWith(`${tab}/`);

export function TabDotsProvider({ children }) {
  const { currentUser, hasPermission } = useAuth();
  const { pathname } = useLocation();
  const [paths, setPaths] = useState([]);
  const enabled = Boolean(currentUser) && !isDebug();

  // every page of the menu, the most exact first
  const tabs = useMemo(
    () =>
      getNavigationForUser(hasPermission)
        .flatMap((item) => (item.items?.length ? item.items : [item]))
        .map((item) => clean(item.path))
        .sort((a, b) => b.length - a.length),
    [hasPermission]
  );
  const here = tabs.find((tab) => under(pathname, tab));

  const load = useCallback(() => {
    if (!enabled) return;
    apiClient
      .get('/notifications/dots/')
      .then((rows) => setPaths((Array.isArray(rows) ? rows : []).map((row) => row.path)))
      .catch(() => {}); // the next refresh tries again
  }, [enabled]);

  useEffect(load, [load, pathname]);
  useLiveRefresh(load);

  // the tab with news is the one on screen: it has been viewed
  useEffect(() => {
    if (!here || !paths.some((path) => under(path, here))) return;
    setPaths((prev) => prev.filter((path) => !under(path, here)));
    apiClient.post('/notifications/seen/', { path: here }).catch(() => {});
  }, [here, paths]);

  const value = useMemo(() => {
    // only tabs the person has in their menu count
    const lit = new Set(paths.map((path) => tabs.find((tab) => under(path, tab))).filter(Boolean));
    return { has: (path) => lit.has(clean(path)), any: lit.size > 0 };
  }, [paths, tabs]);

  return <TabDotsContext.Provider value={value}>{children}</TabDotsContext.Provider>;
}

/** `has(item)`: does this menu entry, or any page inside it, have something new? `any`: does any tab? */
export function useTabDots() {
  const { has, any } = useContext(TabDotsContext);
  return useMemo(
    () => ({ any, has: (item) => (item?.items?.length ? item.items.some((sub) => has(sub.path)) : has(item?.path)) }),
    [has, any]
  );
}

/** The dot itself. `className` places it. */
export function NavDot({ className }) {
  return <span role="img" aria-label="New" title="Something new here" className={cn('size-2 shrink-0 rounded-full bg-primary', className)} />;
}
