import { ROLES } from './roles';
import { getNavigationForUser } from './navigation';

/**
 * "Phone home screen" mode: after logging in, the person lands on a grid of app icons (one per screen they may open)
 * and each tap opens only that screen, with a Home button to go back. No sidebar, no bottom bar.
 *
 * Every role uses it (manager, supervisor, employee, client and custom roles) except the Owner/Admin, who keeps the
 * sidebar for now. On a phone it is their whole app; on a laptop the icons are their Home tab (usesTopTabs).
 */
const SIDEBAR_ROLES = [ROLES.OWNER, 'admin'];

function roleOf(user) {
  return String(user?.role || '').toLowerCase();
}

function usesNewLayout(user) {
  const role = roleOf(user);
  return Boolean(role) && !SIDEBAR_ROLES.includes(role);
}

export function usesHomeScreen(user) {
  return usesNewLayout(user);
}

/**
 * "Browser tabs" mode (being tried out): on a laptop the menu runs across the top instead of down the left, and
 * every page opens in its own tab, like Chrome. Tabs stay open (even after a reload) until closed with ×.
 * The same roles as the home screen use it on screens 1024px and wider; phones keep the home-screen layout.
 */
export function usesTopTabs(user) {
  return usesNewLayout(user);
}

/**
 * The apps on the home screen: every screen the person may open, in menu order. A menu with several pages
 * (Expenses: claims and advances) gives one app per page, so each is a single tap away.
 */
export function getHomeApps(hasPermission) {
  return getNavigationForUser(hasPermission).flatMap((item) =>
    item.items?.length
      ? item.items.map((sub) => ({ id: `${item.id}:${sub.path}`, label: sub.label, path: sub.path, icon: item.icon }))
      : [{ id: item.id, label: item.label, path: item.path, icon: item.icon }]
  );
}

/** The app a page belongs to, for the title in the top bar: the exact page, else the same section (/projects/12). */
export function findHomeApp(apps, pathname) {
  const section = (path) => `/${String(path).split('/')[1] || ''}`;
  return (
    apps.find((app) => pathname === app.path || pathname.startsWith(`${app.path}/`)) ||
    apps.find((app) => section(app.path) === section(pathname))
  );
}
