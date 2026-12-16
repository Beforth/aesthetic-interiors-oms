import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * The open tabs of the tabbed layout, like browser tabs.
 *
 *  - The tab on screen always shows the address bar's page: following a link inside a page changes that tab, the
 *    browser's Back and Forward work inside it as usual.
 *  - `open(path)` from the menu switches to the tab already on that page, or opens a new tab.
 *  - `close(id)` closes one; closing the last opens the home page again.
 *  - The list is kept per person in the browser, so tabs come back after a reload until they are closed.
 */

const MAX_TABS = 12;
const HOME = '/home';
const HOME_ID = 'home';
// Home (the app icons) is always the first tab and cannot be closed
const withHome = (tabs) => [{ id: HOME_ID, path: HOME, pinned: true }, ...tabs.filter((t) => t.id !== HOME_ID && t.path !== HOME)];
const keyFor = (userId) => `osm.tabs.${userId || 'me'}`;
let seq = 0;
const newId = () => `t${Date.now().toString(36)}${(seq += 1)}`;

function readSaved(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(userId)) || 'null');
    if (saved && Array.isArray(saved.tabs) && saved.tabs.length) {
      const tabs = withHome(saved.tabs.filter((t) => t && t.id && typeof t.path === 'string')).slice(0, MAX_TABS);
      return { tabs, activeId: tabs.some((t) => t.id === saved.activeId) ? saved.activeId : HOME_ID };
    }
  } catch {
    /* a broken saved list just starts fresh */
  }
  return null;
}

export function useWorkTabs(userId) {
  const location = useLocation();
  const navigate = useNavigate();
  const here = `${location.pathname}${location.search}`;

  const backTo = useRef(null);
  const [state, setState] = useState(() => {
    const saved = readSaved(userId);
    const start = saved || { tabs: withHome([]), activeId: HOME_ID };
    // a reload (or a link) lands on some page: show the tab that has it, else open it in a new tab
    const match = start.tabs.find((t) => t.path === here);
    if (match) return { ...start, activeId: match.id };
    if (here === '/') return { ...start, activeId: HOME_ID };
    const id = newId();
    return { tabs: [...start.tabs, { id, path: here }].slice(0, MAX_TABS), activeId: id };
  });

  // the tab on screen follows the address bar; Home never changes, so a page reached from it gets a tab of its own
  useEffect(() => {
    setState((prev) => {
      const active = prev.tabs.find((t) => t.id === prev.activeId);
      if (!active || active.path === here) return prev;
      if (active.pinned) {
        if (here === '/') return prev;
        const same = prev.tabs.find((t) => t.path === here);
        if (same) return { ...prev, activeId: same.id };
        const id = newId();
        return { tabs: [...prev.tabs, { id, path: here }], activeId: id };
      }
      const goingBack = backTo.current === here;
      backTo.current = null;
      return {
        ...prev,
        tabs: prev.tabs.map((t) => {
          if (t.id !== prev.activeId) return t;
          const trail = t.trail || [];
          // Back takes the last page off the tab's trail; any other move adds the page it leaves
          return { ...t, path: here, trail: goingBack ? trail.slice(0, -1) : [...trail, t.path].slice(-30) };
        }),
      };
    });
  }, [here]);

  // keep the list for the next visit
  useEffect(() => {
    try {
      localStorage.setItem(keyFor(userId), JSON.stringify(state));
    } catch {
      /* private mode: tabs just are not remembered */
    }
  }, [state, userId]);

  const stateRef = useRef(state);
  stateRef.current = state;

  const activate = useCallback(
    (id) => {
      const tab = stateRef.current.tabs.find((t) => t.id === id);
      if (!tab) return;
      setState((prev) => ({ ...prev, activeId: id }));
      if (tab.path !== here) navigate(tab.path);
    },
    [navigate, here]
  );

  /** From the menu: the tab already on that page, or a new tab. `newTab` always opens a new one. */
  const open = useCallback(
    (path, { newTab = false } = {}) => {
      const { tabs } = stateRef.current;
      // only a tab on that exact page is reused: a tab on Project 12 stays, and Projects opens the list beside it
      const existing = !newTab && tabs.find((t) => t.path.split('?')[0] === path.split('?')[0]);
      if (existing) {
        activate(existing.id);
        return;
      }
      const id = newId();
      setState((prev) => {
        let next = [...prev.tabs, { id, path }];
        // too many open: the oldest tab that is not on screen gives way
        while (next.length > MAX_TABS) {
          const drop = next.findIndex((t) => !t.pinned && t.id !== prev.activeId && t.id !== id);
          next = next.filter((_, i) => i !== (drop < 0 ? 0 : drop));
        }
        return { tabs: next, activeId: id };
      });
      if (path !== here) navigate(path);
    },
    [activate, navigate, here]
  );

  const close = useCallback(
    (id) => {
      const { tabs, activeId } = stateRef.current;
      const index = tabs.findIndex((t) => t.id === id);
      if (index < 0 || tabs[index].pinned) return;
      const rest = tabs.filter((t) => t.id !== id);
      if (rest.length === 0) {
        const fresh = newId();
        setState({ tabs: [{ id: fresh, path: HOME }], activeId: fresh });
        navigate(HOME);
        return;
      }
      if (id !== activeId) {
        setState((prev) => ({ ...prev, tabs: rest }));
        return;
      }
      // closing the tab on screen: show its neighbour, like a browser
      const next = rest[Math.min(index, rest.length - 1)];
      setState({ tabs: rest, activeId: next.id });
      navigate(next.path);
    },
    [navigate]
  );

  /** Close every tab except one. */
  const closeOthers = useCallback(
    (id) => {
      const tab = stateRef.current.tabs.find((t) => t.id === id);
      if (!tab) return;
      setState({ tabs: withHome(tab.pinned ? [] : [tab]), activeId: id });
      if (tab.path !== here) navigate(tab.path);
    },
    [navigate, here]
  );

  /** The page this tab showed before, else Home. */
  const back = useCallback(() => {
    const { tabs, activeId } = stateRef.current;
    const tab = tabs.find((t) => t.id === activeId);
    const previous = tab?.trail?.[tab.trail.length - 1];
    if (tab && !tab.pinned && previous) {
      backTo.current = previous;
      navigate(previous);
    } else {
      activate(HOME_ID);
    }
  }, [navigate, activate]);

  return { tabs: state.tabs, activeId: state.activeId, open, activate, close, closeOthers, back, goHome: () => activate(HOME_ID) };
}

export default useWorkTabs;
