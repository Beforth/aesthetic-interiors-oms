import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { navigationItems } from '../config/navigation';

/**
 * The Esc key, for the whole app. Each press does one thing, the first of these that applies:
 *  1. closes the menu or window that is open on top;
 *  2. leaves the text box being typed in, so a half-filled form is not lost by one press;
 *  3. presses the page's own back arrow: the button marked `data-page-back`;
 *  4. goes one level up: /leave/holidays/new -> Holidays, and from a main page to Home.
 *
 * It goes up, not back through the history: the arrows open the list as a new step, so history would return to the
 * page just left. A new page with its own back arrow only needs `data-page-back` on that button.
 */

const menus = []; // open menus that have no Esc handling of their own, newest last

/** For a menu or pop-up that is not a Modal, Drawer or Dropdown: Esc closes it. */
export function useEscapeToClose(isOpen, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!isOpen) return undefined;
    const close = () => closeRef.current();
    menus.push(close);
    return () => {
      menus.splice(menus.indexOf(close), 1);
    };
  }, [isOpen]);
}

// these close themselves on Esc (Modal, Drawer, Dropdown, date and select pop-ups...)
const OVERLAYS = '[role="dialog"], [role="menu"], [role="listbox"]';
const isShown = (el) => el.getClientRects().length > 0 && el.dataset.state !== 'closed' && el.getAttribute('aria-hidden') !== 'true';
const isTextBox = (el) =>
  Boolean(el?.isContentEditable) ||
  /^(TEXTAREA|SELECT)$/.test(el?.tagName || '') ||
  (el?.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|range)$/.test(el.type));

const PAGES = navigationItems
  .flatMap((item) => [item.path, ...(item.items || []).map((sub) => sub.path)])
  .map((path) => path.split('?')[0]);

/** The menu page a deeper address belongs to, or null when the address is itself a main page. */
export function parentPage(pathname) {
  return PAGES.filter((path) => pathname.startsWith(`${path}/`)).sort((a, b) => b.length - a.length)[0] || null;
}

/** Mounted once by each app layout. `home` is the page Esc ends on; `goHome` opens it. */
export function useEscapeBack(home, goHome) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { hasPermission } = useAuth();
  // a client has no list of projects: /projects sends them straight back to their own, so that page is a main page
  const ownProjectOnly = hasPermission('projects.viewOwn') && !hasPermission('projects.viewAll');
  const latest = useRef({});
  latest.current = { navigate, pathname, home, goHome, ownProjectOnly };

  useEffect(() => {
    // capture: looks at what is open before any other Esc handler closes it
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (menus.length) {
        e.preventDefault(); // a window underneath stays open
        menus[menus.length - 1]();
        return;
      }
      if ([...document.querySelectorAll(OVERLAYS)].some(isShown)) return;
      if (isTextBox(e.target)) {
        e.target.blur();
        return;
      }
      // after everyone else has seen the key: a card being dragged, for example, uses it to cancel
      setTimeout(() => {
        if (e.defaultPrevented) return;
        const arrow = [...document.querySelectorAll('[data-page-back]')].filter(isShown).pop();
        const now = latest.current;
        if (arrow) arrow.click();
        else if (now.pathname !== now.home) {
          const parent = parentPage(now.pathname);
          if (parent && !(parent === '/projects' && now.ownProjectOnly)) now.navigate(parent);
          else now.goHome();
        }
      }, 0);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
